"""Flood impact, multimodal accessibility, critical-link ranking and recovery.

Everything runs on the offline snapshot built by build_snapshot.py.
All travel times are model estimates from fixed speeds, not live traffic.
"""
from __future__ import annotations

import gzip
import json
import os
import math
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix, csr_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

SNAPSHOT = Path(os.environ.get("ARGUS_SNAPSHOT") or Path(__file__).resolve().parent / "snapshot" / "pune.json.gz")

KINDS = ("hospital", "school", "market")
PASSABLE_DEPTH = 0.3          # water this deep stops people and ordinary vehicles (m)
DECK_CLEARANCE = 8.0          # river bridge deck above normal water (m), assumed
MAJOR_DECK_CLEARANCE = 10.0   # same for trunk / primary bridges
CAUSEWAY_CLEARANCE = 1.5      # low causeways such as Bhide bridge
HORIZON = 60.0                # minutes after which access scores zero
ISOLATED_SHARE = 0.5          # neighbourhood is cut off if this share has no hospital
AFFECTED_SHARE = 0.25         # ...and affected if this share is cut off or clearly delayed
DELAY_MINUTES = 5.0           # extra minutes to hospital that count as clearly delayed
MIN_PLACE = 8                 # ignore neighbourhoods with fewer junctions than this
BUS_KMH, BUS_WAIT = 18.0, 6.0
METRO_KMH, METRO_WAIT = 33.0, 4.0
SHUTTLE_KMH, SHUTTLE_WAIT = 20.0, 5.0
DRIVE_KMH = {"motorway": 45, "trunk": 40, "primary": 35, "secondary": 30, "tertiary": 25,
             "unclassified": 20, "residential": 18, "living_street": 10}
MAIN_ROADS = {"motorway", "trunk", "primary", "secondary"}

PROFILES = {
    "resident": {"label": "Resident (walk + transit)", "walk_kmh": 4.8, "vehicle": False, "unlit": 1.0},
    "reduced": {"label": "Reduced mobility (slow walk + transit)", "walk_kmh": 2.8, "vehicle": False, "unlit": 1.0},
    "night": {"label": "Night (prefers main roads and streets mapped as lit)", "walk_kmh": 4.8, "vehicle": False, "unlit": 2.0},
    "ambulance": {"label": "Emergency vehicle (road only)", "walk_kmh": None, "vehicle": True, "unlit": 1.0},
}

SURGE = 1.25                  # a hospital or bridge counts as crowded at this multiple of a normal day
SURGE_MIN = 100               # ...and only if it takes at least this many more junctions

CAMP_SPACING_M = 700.0        # a new medical camp must be at least this far from the others
BOAT_KMH, BOAT_WAIT = 6.0, 10.0   # rescue boat shuttling across flood water
BOAT_REACH = 800.0            # longest crossing one boat team works (m)
BOAT_WATER = 0.4              # a boat is only proposed if this much of the straight line is under water
NETWORK_WEIGHT = 0.1          # planner objective: access score + this x % of the city still joined up

# Recovery costs in "crew units".
METRES_PER_UNIT = 100.0       # reopen 100 m of shallow flooded road (barriers + pumps)
CAMP_COST = 5.0               # temporary medical camp on dry ground
SHUTTLE_BASE, SHUTTLE_KM = 2.0, 0.5
BOAT_COST, BOAT_PER_100M = 4.0, 0.5
MAX_PUMP_DEPTH = 2.5          # deeper water cannot be held back by temporary works


@dataclass
class Scenario:
    water_level: float = 0.0
    closed_edges: set = field(default_factory=set)   # damaged road segments
    closed_routes: set = field(default_factory=set)  # suspended transit route names
    profile: str = "resident"


@dataclass
class Plan:
    opened: set = field(default_factory=set)         # edges restored by temporary works
    camps: list = field(default_factory=list)        # node ids of temporary medical camps
    shuttles: list = field(default_factory=list)     # [{"nodes": [...], "edges": [...]}]
    boats: list = field(default_factory=list)        # [{"a": node, "b": node, "m": metres}]


class City:
    def __init__(self, path: Path = SNAPSHOT):
        with gzip.open(path, "rt") as handle:
            data = json.load(handle)
        self.data = data
        n = data["nodes"]
        self.lat, self.lon = np.array(n["lat"]), np.array(n["lon"])
        self.node_flood = np.array(n["flood"])
        e = data["edges"]
        self.u, self.v = np.array(e["u"]), np.array(e["v"])
        self.length = np.array(e["m"], dtype=float)
        self.cls, self.name = e["cls"], e["name"]
        self.bridge = np.array(e["bridge"])
        lit = np.array(e["lit"])
        main = np.isin(self.cls, list(MAIN_ROADS))
        # OSM lighting tags are sparse: untagged main roads count as lit, other untagged streets do not.
        self.unlit = (lit == -1) | ((lit == 0) & ~main)
        self.tagged_lit = lit == 1
        self.drive_kmh = np.array([DRIVE_KMH.get(c, 18) for c in self.cls], dtype=float)
        self.n, self.m = len(self.lat), len(self.u)

        grid = data["grid"]
        # water level above which each ground cell floods, used to check that a boat would be on water
        self.cells = (np.array(grid["threshold_dm"]).reshape(grid["shape"]) / 10, grid["xmin"], grid["ymin"],
                      grid["cell"]) if "threshold_dm" in grid else None
        self.mx, self.my, self.lat0, self.lon0 = grid["mx"], grid["my"], grid["lat0"], grid["lon0"]
        self.x, self.y = (self.lon - self.lon0) * self.mx, (self.lat - self.lat0) * self.my
        self.tree = cKDTree(np.c_[self.x, self.y])
        self.mid_tree = cKDTree(np.c_[(self.x[self.u] + self.x[self.v]) / 2,
                                      (self.y[self.u] + self.y[self.v]) / 2])

        ground = np.minimum(self.node_flood[self.u], self.node_flood[self.v])
        clearance = np.where(self.bridge == 2, CAUSEWAY_CLEARANCE,
                             np.where(np.isin(self.cls, ["motorway", "trunk", "primary"]),
                                      MAJOR_DECK_CLEARANCE, DECK_CLEARANCE))
        # water level above which each segment is impassable
        self.threshold = np.where(self.bridge > 0, ground + clearance, ground + PASSABLE_DEPTH)

        self.facilities = data["facilities"]
        self.fac_nodes = {k: np.array(sorted({f["node"] for f in self.facilities if f["kind"] == k}), dtype=int)
                          for k in KINDS}
        self.routes = data["routes"]

        self.places = data["places"]
        px = (np.array([p["lon"] for p in self.places]) - self.lon0) * self.mx
        py = (np.array([p["lat"] for p in self.places]) - self.lat0) * self.my
        _, self.node_place = cKDTree(np.c_[px, py]).query(np.c_[self.x, self.y])
        self.place_size = np.bincount(self.node_place, minlength=len(self.places))
        self._base_cache: dict = {}
        self._normal_cache: dict = {}
        self._trips_cache: dict = {}
        self._links_cache: dict = {}
        self._crossings = None
        self._only_ways = None

    # ------------------------------------------------------------------ failures
    def nearest_node(self, lat: float, lon: float) -> int:
        return int(self.tree.query(((lon - self.lon0) * self.mx, (lat - self.lat0) * self.my))[1])

    def edges_near(self, lat: float, lon: float, radius: float = 60.0) -> list[int]:
        point = ((lon - self.lon0) * self.mx, (lat - self.lat0) * self.my)
        found = self.mid_tree.query_ball_point(point, radius)
        return found or [int(self.mid_tree.query(point)[1])]

    def closed_mask(self, sc: Scenario, plan: Plan | None = None) -> np.ndarray:
        closed = self.threshold < sc.water_level if sc.water_level > 0 else np.zeros(self.m, bool)
        if sc.closed_edges:
            closed = closed.copy()
            closed[list(sc.closed_edges)] = True
        if plan and plan.opened:
            closed = closed.copy()
            closed[list(plan.opened)] = False
        return closed

    def flooded_nodes(self, sc: Scenario, plan: Plan | None = None) -> np.ndarray:
        """Junctions under water. A junction on a restored segment counts as usable again."""
        wet = self.node_flood + PASSABLE_DEPTH < sc.water_level if sc.water_level > 0 else np.zeros(self.n, bool)
        closed = self.closed_mask(sc, plan)
        dry_edge = np.zeros(self.n, bool)
        dry_edge[self.u[~closed]] = True
        dry_edge[self.v[~closed]] = True
        return wet & ~dry_edge

    def station_closed(self, node: int, sc: Scenario) -> bool:
        return sc.water_level > 0 and self.node_flood[node] + 0.5 < sc.water_level

    # ------------------------------------------------------------------ travel graph
    def travel_graph(self, sc: Scenario, plan: Plan | None = None):
        """Directed graph of minutes: road junctions first, then one node per transit stop."""
        src, dst, cost, labels = self.links(sc, plan)
        labels, extra = list(labels), []
        size = self.n + len(labels)
        if plan:
            for k, shuttle in enumerate(plan.shuttles):
                minutes = shuttle["km"] / SHUTTLE_KMH * 60
                for direction in (1, -1):
                    stops = shuttle["stops"][::direction]
                    for i, stop in enumerate(stops):
                        extra += [(stop, size + i, SHUTTLE_WAIT), (size + i, stop, 0.05)]
                        labels.append((f"Shuttle {k + 1}", "shuttle", stop))
                    extra.append((size, size + 1, minutes))
                    size += len(stops)
            if not PROFILES[sc.profile]["vehicle"]:
                for boat in plan.boats:
                    minutes = BOAT_WAIT + boat["m"] / (BOAT_KMH * 1000 / 60)
                    extra += [(boat["a"], boat["b"], minutes), (boat["b"], boat["a"], minutes)]
        if extra:
            more = np.array(extra, float)
            src, dst = np.r_[src, more[:, 0].astype(int)], np.r_[dst, more[:, 1].astype(int)]
            cost = np.r_[cost, more[:, 2]]
        graph = csr_matrix((np.maximum(cost, 1e-4), (src, dst)), shape=(size, size))
        return graph, labels

    def links(self, sc: Scenario, plan: Plan | None = None):
        """Road and public transport links that work in this scenario (kept for reuse)."""
        opened = frozenset(plan.opened) if plan else frozenset()
        key = (sc.profile, sc.water_level, frozenset(sc.closed_edges), frozenset(sc.closed_routes), opened)
        if key in self._links_cache:
            return self._links_cache[key]
        profile = PROFILES[sc.profile]
        closed = self.closed_mask(sc, plan)
        open_edges = np.flatnonzero(~closed)
        u, v = self.u[open_edges], self.v[open_edges]
        if profile["vehicle"]:
            minutes = self.length[open_edges] / (self.drive_kmh[open_edges] * 1000 / 60)
        else:
            minutes = self.length[open_edges] / (profile["walk_kmh"] * 1000 / 60)
            minutes = minutes * np.where(self.unlit[open_edges], profile["unlit"], 1.0)
        labels = []
        extra_src, extra_dst, extra_cost = [], [], []
        size = self.n
        for route in [] if profile["vehicle"] else self.routes:
            if route["name"] in sc.closed_routes:
                continue
            metro = route["mode"] == "metro"
            speed, wait = (METRO_KMH, METRO_WAIT) if metro else (BUS_KMH, BUS_WAIT)
            wait = route.get("wait", wait)
            stops = route["stops"]
            if metro:
                ok = [not (self.station_closed(a, sc) or self.station_closed(b, sc))
                      for a, b in zip(stops, stops[1:])]
            else:
                ok = [not (hop["edges"] and closed[hop["edges"]].any()) for hop in route["hops"]]
            for i, stop in enumerate(stops):
                extra_src.extend((stop, size + i))
                extra_dst.extend((size + i, stop))
                extra_cost.extend((wait, 0.05))
                labels.append((route["name"], route["mode"], stop))
            for i, usable in enumerate(ok):
                if usable:
                    extra_src.append(size + i)
                    extra_dst.append(size + i + 1)
                    extra_cost.append(route["hops"][i]["km"] / speed * 60)
            size += len(stops)

        src = np.concatenate([u, v, np.array(extra_src, int)])
        dst = np.concatenate([v, u, np.array(extra_dst, int)])
        cost = np.concatenate([minutes, minutes, np.array(extra_cost, float)])
        # keep the fastest of any parallel links
        order = np.lexsort((cost, dst, src))
        src, dst, cost = src[order], dst[order], cost[order]
        keep = np.r_[True, (src[1:] != src[:-1]) | (dst[1:] != dst[:-1])]
        if len(self._links_cache) >= 8:
            self._links_cache.pop(next(iter(self._links_cache)))
        self._links_cache[key] = (src[keep], dst[keep], cost[keep], labels)
        return self._links_cache[key]

    def network(self, sc: Scenario, plan: Plan | None, closed: np.ndarray, wet: np.ndarray):
        """Which dry junctions are joined to each other, and the share in the biggest piece (%)."""
        a, b = self.u[~closed], self.v[~closed]
        if plan and plan.boats and not PROFILES[sc.profile]["vehicle"]:
            a = np.r_[a, [boat["a"] for boat in plan.boats]].astype(int)
            b = np.r_[b, [boat["b"] for boat in plan.boats]].astype(int)
        adj = coo_matrix((np.ones(len(a)), (a, b)), shape=(self.n, self.n))
        _, labels = connected_components(adj, directed=False)
        labels = np.where(wet, -1, labels)
        dry = labels[labels >= 0]
        main = np.bincount(dry).argmax() if len(dry) else -2
        return labels, main, float((labels == main).mean()) * 100

    def times_to(self, graph, targets: np.ndarray, wet: np.ndarray) -> np.ndarray:
        """Minutes from every junction to the nearest target (inf if unreachable)."""
        targets = targets[~wet[targets]]
        if len(targets) == 0:
            return np.full(self.n, np.inf)
        times = dijkstra(graph.T.tocsr(), indices=targets, min_only=True)[: self.n]
        times[wet] = np.inf
        return times

    def next_steps(self, graph, targets: np.ndarray, wet: np.ndarray) -> np.ndarray:
        """Next junction on each junction's fastest way to care (-1: arrived or no way)."""
        targets = targets[~wet[targets]]
        if len(targets) == 0:
            return np.full(self.n, -1, np.int32)
        _, pred, _ = dijkstra(graph.T.tocsr(), indices=targets, min_only=True, return_predecessors=True)
        step = pred[: self.n].copy()
        riding = step >= self.n
        while riding.any():  # a bus or metro ride: skip ahead to where the rider gets off
            step[riding] = pred[step[riding]]
            riding = step >= self.n
        step[(step < 0) | wet] = -1
        return step.astype(np.int32)

    # ------------------------------------------------------------------ crowding
    def trips(self, graph, targets: np.ndarray, wet: np.ndarray) -> tuple[dict, np.ndarray]:
        """Send one trip from every junction along its fastest way to care, and count
        how many arrive at each hospital and how many cross each road segment."""
        targets = targets[~wet[targets]]
        load = np.zeros(len(self.u))
        if len(targets) == 0:
            return {}, load
        dist, pred, _ = dijkstra(graph.T.tocsr(), indices=targets, min_only=True, return_predecessors=True)
        count = np.zeros(len(dist))
        count[: self.n] = np.isfinite(dist[: self.n]) & ~wet
        count, parent = count.tolist(), pred.tolist()
        order = np.argsort(dist)  # nearest first, so walk it backwards
        for node in order[np.isfinite(dist[order])][::-1].tolist():
            if parent[node] >= 0:
                count[parent[node]] += count[node]
        count = np.array(count)
        # road hops only: a hop to or from a bus or metro stop loads no road
        walker = np.flatnonzero((pred[: self.n] >= 0) & (pred[: self.n] < self.n))
        ahead = pred[walker]
        keys = np.minimum(walker, ahead) * self.n + np.maximum(walker, ahead)
        mine = np.minimum(self.u, self.v) * self.n + np.maximum(self.u, self.v)
        order = np.argsort(mine)
        at = np.minimum(np.searchsorted(mine[order], keys), len(order) - 1)
        road = mine[order][at] == keys  # a boat crossing is not a road segment
        np.add.at(load, order[at][road], count[walker][road])
        return {int(t): float(count[t]) for t in targets}, load

    def crowding(self, sc: Scenario, graph, targets: np.ndarray, wet: np.ndarray) -> dict:
        """Which hospitals and bridges take on more people than on a normal day."""
        if sc.profile not in self._trips_cache:
            dry = Scenario(profile=sc.profile)
            self._trips_cache[sc.profile] = self.trips(self.travel_graph(dry)[0], self.fac_nodes["hospital"],
                                                       self.flooded_nodes(dry))
        if self._crossings is None:
            self._crossings = self.bridge_groups(np.flatnonzero(self.bridge > 0))
        usual_arrivals, usual_load = self._trips_cache[sc.profile]
        arrivals, load = self.trips(graph, targets, wet)

        def surged(now, before):
            return now - before >= SURGE_MIN and now >= SURGE * before

        names = {}
        for f in self.facilities:
            if f["kind"] == "hospital":
                names.setdefault(f["node"], f["name"])
        hospitals = [{"name": names.get(node, "Temporary medical camp"), "lat": float(self.lat[node]),
                      "lon": float(self.lon[node]), "before": int(usual_arrivals.get(node, 0)), "now": int(now)}
                     for node, now in arrivals.items() if surged(now, usual_arrivals.get(node, 0))]
        bridges = []
        for group in self._crossings:
            now, before = load[group].max(), usual_load[group].max()
            if surged(now, before):
                bridges.append({**self.describe(group), "before": int(before), "now": int(now)})
        extra = lambda item: item["before"] - item["now"]
        unique = {}
        for item in sorted(bridges, key=extra):
            key = (item["name"], item["near"]) if item["name"].startswith("Unnamed") else item["name"]
            unique.setdefault(key, item)
        return {"hospitals": sorted(hospitals, key=extra)[:3], "bridges": list(unique.values())[:3]}

    # ------------------------------------------------------------------ assessment
    def normal_times(self, profile: str) -> np.ndarray:
        """Minutes to hospital on a normal day, the yardstick for flood damage."""
        if profile not in self._normal_cache:
            sc = Scenario(profile=profile)
            graph, _ = self.travel_graph(sc)
            self._normal_cache[profile] = self.times_to(graph, self.fac_nodes["hospital"], self.flooded_nodes(sc))
        return self._normal_cache[profile]

    def assess(self, sc: Scenario, plan: Plan | None = None, detail: bool = True) -> dict:
        closed = self.closed_mask(sc, plan)
        wet = self.flooded_nodes(sc, plan)
        graph, _ = self.travel_graph(sc, plan)
        camps = np.array(plan.camps if plan else [], dtype=int)
        targets = dict(self.fac_nodes)
        targets["hospital"] = np.unique(np.r_[targets["hospital"], camps]).astype(int)
        kinds = KINDS if detail else ("hospital",)
        times = {k: self.times_to(graph, targets[k], wet) for k in kinds}

        labels, main, joined = self.network(sc, plan, closed, wet)

        hospital = times["hospital"]
        cut = ~np.isfinite(hospital)
        # Ground under water cannot be reconnected by a road repair, so it is counted on its own.
        dry_ground = ~self.flooded_nodes(sc)
        if not dry_ground.any():
            dry_ground = np.ones(self.n, bool)
        dry_size = np.bincount(self.node_place, weights=dry_ground, minlength=len(self.places))
        cut_share = np.bincount(self.node_place, weights=cut & dry_ground,
                                minlength=len(self.places)) / np.maximum(dry_size, 1)
        under = 1 - dry_size / np.maximum(self.place_size, 1)
        reachable = np.where(cut, 0.0, hospital)
        with_access = np.bincount(self.node_place, weights=~cut, minlength=len(self.places))
        place_time = np.bincount(self.node_place, weights=reachable, minlength=len(self.places)) / np.maximum(with_access, 1)

        normal = self.normal_times(sc.profile)
        both = np.isfinite(hospital) & np.isfinite(normal)
        extra = np.where(both, np.maximum(hospital - np.where(both, normal, 0), 0), 0)
        hurt = cut | (extra >= DELAY_MINUTES)
        hurt_share = np.bincount(self.node_place, weights=hurt, minlength=len(self.places)) / np.maximum(self.place_size, 1)
        large = self.place_size >= MIN_PLACE
        slowed = both & (extra >= 1)  # streets that still get there, only slower

        metrics = {
            "slowed_streets": int(slowed.sum()),
            "detour_usual": round(float(normal[slowed].mean()), 1) if slowed.any() else None,
            "detour_now": round(float(hospital[slowed].mean()), 1) if slowed.any() else None,
            "slower": round(float((extra >= DELAY_MINUTES).mean()) * 100, 1),
            "affected": int((large & (hurt_share > AFFECTED_SHARE)).sum()),
            "extra_minutes": round(float(extra[extra >= 1].mean()), 1) if (extra >= 1).any() else 0.0,
            "connected": {k: round(float(np.isfinite(times[k][dry_ground]).mean()) * 100, 1) for k in kinds},
            "within30": round(float((hospital <= 30).mean()) * 100, 1),
            "avg_minutes": {k: (round(float(times[k][np.isfinite(times[k])].mean()), 1)
                                if np.isfinite(times[k]).any() else None) for k in kinds},
            "network_connected": round(joined, 1),
            # same people on both sides: those who can still get there, today and on a normal day
            "usual_minutes": round(float(normal[both].mean()), 1) if both.any() else None,
            "now_minutes": round(float(hospital[both].mean()), 1) if both.any() else None,
            "flooded": round(float(wet.mean()) * 100, 1),
            "stranded": int((cut & dry_ground).sum()),
            "road_open": round(float(self.length[~closed].sum() / self.length.sum()) * 100, 1),
            "closed_km": round(float(self.length[closed].sum()) / 1000, 1),
            "bridges_closed": len(self.bridge_groups(np.flatnonzero(closed & (self.bridge > 0)))),
            "isolated": int((large & (under <= 0.5) & (cut_share > ISOLATED_SHARE)).sum()),
            "submerged_areas": int((large & (under > 0.5)).sum()),
            "cut_off_junctions": int(cut.sum()),
        }
        score = {k: float(np.mean(np.where(np.isfinite(t), 1 - np.minimum(t, HORIZON) / HORIZON, 0)))
                 for k, t in times.items()}
        metrics["access_score"] = round(100 * score["hospital"], 2)
        if not detail:
            return metrics

        places = []
        for i, place in enumerate(self.places):
            if self.place_size[i] < MIN_PLACE:
                continue
            status = "flooded" if under[i] > 0.5 else "isolated" if cut_share[i] > ISOLATED_SHARE else (
                "delayed" if hurt_share[i] > AFFECTED_SHARE else "ok")
            places.append({"name": place["name"], "lat": place["lat"], "lon": place["lon"], "status": status,
                           "cut_share": round(float(cut_share[i]) * 100),
                           "under": round(float(under[i]) * 100),
                           "hurt_share": round(float(hurt_share[i]) * 100),
                           "minutes": round(float(place_time[i]), 1) if with_access[i] else None})
        # a facility is stranded if it sits in a pocket holding under a tenth of the city
        dry = labels[labels >= 0]
        pocket = np.bincount(dry, minlength=1) < 0.1 * self.n if len(dry) else np.ones(1, bool)
        facility_status, inaccessible = [], {k: 0 for k in KINDS}
        for f in self.facilities:
            node = f["node"]
            state = "flooded" if wet[node] else ("cut" if pocket[labels[node]] else "ok")
            facility_status.append(state)
            inaccessible[f["kind"]] += state != "ok"
        metrics["inaccessible"] = inaccessible
        return {"metrics": metrics, "places": places, "facilities": facility_status,
                "closed": np.flatnonzero(closed).tolist(),
                "next": self.next_steps(graph, targets["hospital"], wet),
                "crowding": self.crowding(sc, graph, targets["hospital"], wet),
                "node_minutes": compact_minutes(hospital)}

    def hospital_times(self, sc: Scenario, plan: Plan | None = None) -> np.ndarray:
        """Minutes from every junction to the nearest hospital or medical camp."""
        graph, _ = self.travel_graph(sc, plan)
        targets = np.unique(np.r_[self.fac_nodes["hospital"], np.array(plan.camps if plan else [], int)]).astype(int)
        return self.times_to(graph, targets, self.flooded_nodes(sc, plan))

    def baseline(self, profile: str) -> dict:
        if profile not in self._base_cache:
            self._base_cache[profile] = self.assess(Scenario(profile=profile))["metrics"]
        return self._base_cache[profile]

    # ------------------------------------------------------------------ routes
    def route(self, sc: Scenario, lat: float, lon: float, plan: Plan | None = None) -> dict:
        """Fastest multimodal path from a point to the nearest hospital, split into legs."""
        start = self.nearest_node(lat, lon)
        wet = self.flooded_nodes(sc, plan)
        if wet[start]:
            return {"reachable": False, "reason": "start point is under water"}
        graph, labels = self.travel_graph(sc, plan)
        targets = np.unique(np.r_[self.fac_nodes["hospital"], np.array(plan.camps if plan else [], int)]).astype(int)
        targets = targets[~wet[targets]]
        dist, pred = dijkstra(graph, indices=start, return_predecessors=True)
        if len(targets) == 0 or not np.isfinite(dist[targets]).any():
            return {"reachable": False, "reason": "no open path to any hospital"}
        goal = int(targets[np.argmin(dist[targets])])
        path = [goal]
        while path[-1] != start:
            path.append(int(pred[path[-1]]))
        path.reverse()
        legs: list[dict] = []
        walk_mode = "drive" if PROFILES[sc.profile]["vehicle"] else "walk"
        for a, b in zip(path, path[1:]):
            if a >= self.n and b >= self.n:
                label, mode, stop = labels[a - self.n]
                nxt = labels[b - self.n][2]
                points = [self.point(stop), self.point(nxt)]
            elif a < self.n and b < self.n:
                label, mode, points = "", walk_mode, [self.point(a), self.point(b)]
                if plan and any({a, b} == {boat["a"], boat["b"]} for boat in plan.boats):
                    mode = "boat"
            else:
                continue
            minutes = float(dist[b] - dist[a])
            if legs and legs[-1]["mode"] == mode and legs[-1]["label"] == label:
                legs[-1]["points"].append(points[1])
                legs[-1]["minutes"] += minutes
            else:
                legs.append({"mode": mode, "label": label, "points": points, "minutes": minutes})
        for leg in legs:
            leg["minutes"] = round(leg["minutes"], 1)
        hospital = next((f["name"] for f in self.facilities if f["node"] == goal and f["kind"] == "hospital"),
                        "Temporary medical camp")
        return {"reachable": True, "minutes": round(float(dist[goal]), 1), "to": hospital, "legs": legs}

    def point(self, node: int) -> list[float]:
        return [float(self.lat[node]), float(self.lon[node])]

    # ------------------------------------------------------------------ critical links
    def bridge_groups(self, edges: np.ndarray) -> list[list[int]]:
        """Group touching segments (of the given ones) into one crossing."""
        if len(edges) == 0:
            return []
        adj = coo_matrix((np.ones(len(edges)), (self.u[edges], self.v[edges])), shape=(self.n, self.n))
        _, labels = connected_components(adj, directed=False)
        groups: dict[int, list[int]] = {}
        for e in edges:
            groups.setdefault(int(labels[self.u[e]]), []).append(int(e))
        return list(groups.values())

    def describe(self, edges: list[int]) -> dict:
        names = [self.name[e] for e in edges if self.name[e]]
        mid = edges[len(edges) // 2]
        near = self.places[self.node_place[self.u[mid]]]["name"]
        label = max(set(names), key=names.count) if names else f"Unnamed {self.cls[mid]} road"
        return {"name": label, "near": near, "bridge": bool((self.bridge[edges] > 0).any()),
                "metres": int(self.length[edges].sum()), "edges": [int(e) for e in edges],
                "lat": float(self.lat[self.u[mid]]), "lon": float(self.lon[self.u[mid]])}

    def critical_links(self, sc: Scenario, top: int = 10) -> list[dict]:
        """Rank links by how much access improves if they stay open (or is lost if they fail).

        With closures in place: gain from strengthening each closed crossing or road.
        With nothing closed: loss from losing each bridge, each road that is the only way
        into a pocket of streets, and each bus or metro route.
        """
        stored = self.data.get("critical", {}).get(sc.profile)
        if stored is not None and top == 10 and not (sc.water_level or sc.closed_edges or sc.closed_routes):
            return stored          # the dry-day ranking, worked out once by store_critical
        closed = self.closed_mask(sc)
        base = self.assess(sc, detail=False)
        results = []
        if closed.any():
            groups = self.bridge_groups(np.flatnonzero(closed & (self.bridge > 0)))
            named: dict[str, list[int]] = {}
            for e in np.flatnonzero(closed & (self.bridge == 0)):
                if self.cls[e] in MAIN_ROADS | {"tertiary"} and self.name[e]:
                    named.setdefault(self.name[e], []).append(int(e))
            groups += sorted(named.values(), key=lambda g: -self.length[g].sum())[:40]
            for group in groups:
                after = self.assess(sc, Plan(opened=set(group)), detail=False)
                results.append((after["access_score"] - base["access_score"],
                                base["cut_off_junctions"] - after["cut_off_junctions"], group, None))
        else:
            groups = [g for g in self.bridge_groups(np.flatnonzero(self.bridge > 0)) if self.length[g].sum() >= 40]
            groups += self.only_ways_in()
            for group in groups:
                after = self.assess(Scenario(closed_edges=set(group), profile=sc.profile,
                                             closed_routes=sc.closed_routes), detail=False)
                results.append((base["access_score"] - after["access_score"],
                                after["cut_off_junctions"] - base["cut_off_junctions"], group, None))
            for name in sorted({r["name"] for r in self.routes} - set(sc.closed_routes)):
                after = self.assess(Scenario(profile=sc.profile, closed_routes=sc.closed_routes | {name}), detail=False)
                results.append((base["access_score"] - after["access_score"],
                                after["cut_off_junctions"] - base["cut_off_junctions"], [], name))
        results.sort(key=lambda r: (-r[0], -r[1]))
        now = self.hospital_times(sc)
        out, seen = [], set()
        for gain, j, group, route in results:
            if gain <= 0.0005 or len(out) == top:
                continue
            if route:
                mode = next(r["mode"] for r in self.routes if r["name"] == route)
                item = {"name": f"{mode.title()} route {route}", "route": route, "edges": [], "metres": 0, "path": []}
                other = self.hospital_times(Scenario(profile=sc.profile, closed_routes=sc.closed_routes | {route}))
            else:
                item = self.describe(group)
                changed = Plan(opened=set(group)) if closed.any() else None
                other = self.hospital_times(sc, changed) if changed else self.hospital_times(
                    Scenario(profile=sc.profile, closed_edges=set(group), closed_routes=sc.closed_routes))
            if item["name"] in seen:
                continue
            seen.add(item["name"])
            item.update(gain=round(gain, 3), junctions=int(j), areas=self.areas_changed(now, other))
            out.append(item)
        return out

    def areas_changed(self, a: np.ndarray, b: np.ndarray) -> list[str]:
        """Neighbourhoods where at least a fifth of streets gain or lose their way to hospital."""
        moved = np.isfinite(a) != np.isfinite(b)
        share = np.bincount(self.node_place, weights=moved, minlength=len(self.places)) / np.maximum(self.place_size, 1)
        order = np.argsort(-share)
        return [self.places[i]["name"] for i in order
                if share[i] >= 0.2 and self.place_size[i] >= MIN_PLACE][:4]

    def only_ways_in(self, smallest: int = 40, top: int = 15) -> list[list[int]]:
        """Road segments whose loss splits off a pocket of at least `smallest` junctions (graph cut edges)."""
        if self._only_ways is not None:
            return self._only_ways
        near = [[] for _ in range(self.n)]
        for e, (u, v) in enumerate(zip(self.u.tolist(), self.v.tolist())):
            near[u].append((v, e))
            near[v].append((u, e))
        order, low, size = [-1] * self.n, [0] * self.n, [1] * self.n
        found, clock = [], 0
        for root in range(self.n):
            if order[root] >= 0:
                continue
            order[root] = low[root] = clock
            clock += 1
            stack, here = [(root, -1, iter(near[root]))], []
            while stack:
                node, came, rest = stack[-1]
                step = next(rest, None)
                if step is None:
                    stack.pop()
                    if stack:
                        parent = stack[-1][0]
                        low[parent] = min(low[parent], low[node])
                        size[parent] += size[node]
                        if low[node] > order[parent]:
                            here.append((came, size[node]))
                    continue
                other, e = step
                if e == came:
                    continue
                if order[other] >= 0:
                    low[node] = min(low[node], order[other])
                else:
                    order[other] = low[other] = clock
                    clock += 1
                    stack.append((other, e, iter(near[other])))
            found += [(min(part, size[root] - part), e) for e, part in here if self.bridge[e] == 0]
        found.sort(reverse=True)
        picked, names = [], set()
        for part, e in found:
            if part < smallest or len(picked) == top:
                break
            key = self.name[e] or e
            if key not in names:
                names.add(key)
                picked.append([e])
        self._only_ways = picked
        return picked

    # ------------------------------------------------------------------ recovery
    def repair_cost(self, sc: Scenario, edges: np.ndarray) -> np.ndarray:
        """Crew units to restore each segment; inf where water is too deep for temporary works."""
        depth = np.maximum(sc.water_level - self.threshold[edges], 0)
        units = self.length[edges] / METRES_PER_UNIT * (1 + depth)
        return np.where(depth > MAX_PUMP_DEPTH, np.inf, units)

    def corridors(self, sc: Scenario, plan: Plan, budget: float, rejoin: bool = False) -> list[tuple[float, list[int], int]]:
        """Cheapest closed-road corridors that reconnect each cut-off cluster to a hospital,
        or with rejoin=True, to the main road network."""
        closed = self.closed_mask(sc, plan)
        idx = np.flatnonzero(closed)
        cost = np.full(self.m, 1e-6)
        cost[idx] = self.repair_cost(sc, idx)
        usable = np.isfinite(cost)
        u, v, w = self.u[usable], self.v[usable], np.maximum(cost[usable], 1e-6)
        graph = csr_matrix((np.r_[w, w], (np.r_[u, v], np.r_[v, u])), shape=(self.n, self.n))
        wet = self.flooded_nodes(sc, plan)
        if rejoin:
            net, main, _ = self.network(sc, plan, closed, wet)
            sources = np.flatnonzero(net == main)
        else:
            sources = np.unique(np.r_[self.fac_nodes["hospital"], np.array(plan.camps, int)]).astype(int)
            sources = sources[~wet[sources]]
        if len(sources) == 0 or len(idx) == 0:
            return []
        dist, pred, _ = dijkstra(graph, indices=sources, min_only=True, return_predecessors=True)
        open_adj = coo_matrix((np.ones((~closed).sum()), (self.u[~closed], self.v[~closed])), shape=(self.n, self.n))
        _, labels = connected_components(open_adj, directed=False)
        stranded = np.flatnonzero((dist > 1e-2) & (dist <= budget) & ~wet)
        if len(stranded) == 0:
            return []
        sizes = np.bincount(labels[stranded], minlength=labels.max() + 1)
        edge_of = {}
        for e in idx:
            edge_of[(int(self.u[e]), int(self.v[e]))] = edge_of[(int(self.v[e]), int(self.u[e]))] = int(e)
        out = []
        smallest = min(10, max(1, self.n // 100))  # ignore specks in a city-sized network
        for comp in np.argsort(sizes)[::-1][:12]:
            if sizes[comp] < smallest:
                break
            members = stranded[labels[stranded] == comp]
            node = int(members[np.argmin(dist[members])])
            edges = []
            while pred[node] >= 0:
                step = edge_of.get((int(pred[node]), node))
                if step is not None:
                    edges.append(step)
                node = int(pred[node])
            if edges:
                units = float(self.repair_cost(sc, np.array(edges)).sum())
                if units <= budget:
                    out.append((units, edges, int(sizes[comp])))
        return out

    def camp_candidates(self, sc: Scenario, plan: Plan, times: np.ndarray) -> list[int]:
        """Central dry junction of each of the largest clusters with no hospital access."""
        closed = self.closed_mask(sc, plan)
        wet = self.flooded_nodes(sc, plan)
        adj = coo_matrix((np.ones((~closed).sum()), (self.u[~closed], self.v[~closed])), shape=(self.n, self.n))
        _, labels = connected_components(adj, directed=False)
        stranded = np.flatnonzero((~np.isfinite(times) | (times > self.normal_times(sc.profile) + 10)) & ~wet)
        if len(stranded) == 0:
            return []
        sizes = np.bincount(labels[stranded])
        picks = []
        for comp in np.argsort(sizes)[::-1][:5]:
            if sizes[comp] < 25:
                break
            members = stranded[labels[stranded] == comp]
            centre = np.c_[self.x[members], self.y[members]].mean(0)
            pick = int(members[np.argmin(((np.c_[self.x[members], self.y[members]] - centre) ** 2).sum(1))])
            if all(math.hypot(self.x[pick] - self.x[c], self.y[pick] - self.y[c]) >= CAMP_SPACING_M
                   for c in plan.camps):
                picks.append(pick)
        return picks

    def water_share(self, sc: Scenario, a: int, b: int) -> float:
        """Share of the straight line between two junctions that is under water."""
        grid, xmin, ymin, cell = self.cells
        steps = max(2, int(math.hypot(self.x[b] - self.x[a], self.y[b] - self.y[a]) / cell))
        t = np.linspace(0, 1, steps + 1)[1:-1]
        col = np.clip(((self.x[a] + t * (self.x[b] - self.x[a]) - xmin) / cell).round().astype(int), 0, grid.shape[1] - 1)
        row = np.clip(((self.y[a] + t * (self.y[b] - self.y[a]) - ymin) / cell).round().astype(int), 0, grid.shape[0] - 1)
        return float((grid[row, col] < sc.water_level).mean())

    def boat_candidates(self, sc: Scenario, plan: Plan, times: np.ndarray) -> list[tuple[dict, int]]:
        """Short crossings over flood water that bring a cut-off pocket, or a split half of the city, back."""
        if PROFILES[sc.profile]["vehicle"] or self.cells is None or sc.water_level <= 0:
            return []
        closed, wet = self.closed_mask(sc, plan), self.flooded_nodes(sc, plan)
        labels, main, _ = self.network(sc, plan, closed, wet)
        stranded = ~np.isfinite(times) & ~wet
        groups = []  # (junctions gained, members, where a boat could land)
        served = np.flatnonzero(np.isfinite(times) & ~wet)
        for comp in np.unique(labels[stranded]):
            members = np.flatnonzero((labels == comp) & stranded)
            groups.append((len(members), members, served))
        sizes = np.bincount(labels[labels >= 0])
        for comp in np.flatnonzero(sizes >= self.n // 50):
            if comp != main:
                groups.append((int(sizes[comp]), np.flatnonzero(labels == comp), np.flatnonzero(labels == main)))
        out, seen = [], set()
        smallest = min(10, max(1, self.n // 100))
        for size, members, landing in sorted(groups, key=lambda g: -g[0]):
            if size < smallest or len(out) >= 6 or len(landing) == 0:
                continue
            tree = cKDTree(np.c_[self.x[landing], self.y[landing]])
            dist, near = tree.query(np.c_[self.x[members], self.y[members]], distance_upper_bound=BOAT_REACH)
            for i in np.argsort(dist)[:40]:
                if not np.isfinite(dist[i]):
                    break
                a, b = int(members[i]), int(landing[near[i]])
                if (a, b) not in seen and self.water_share(sc, a, b) >= BOAT_WATER:
                    seen.add((a, b))
                    out.append(({"a": a, "b": b, "m": float(dist[i])}, size))
                    break
        return out

    def shuttle_candidates(self, sc: Scenario, plan: Plan, times: np.ndarray) -> list[dict]:
        """Road shuttles from the slowest (but road-connected) neighbourhoods to a hospital."""
        if PROFILES[sc.profile]["vehicle"]:
            return []
        closed = self.closed_mask(sc, plan)
        wet = self.flooded_nodes(sc, plan)
        open_edges = np.flatnonzero(~closed)
        u, v, w = self.u[open_edges], self.v[open_edges], self.length[open_edges]
        graph = csr_matrix((np.r_[w, w], (np.r_[u, v], np.r_[v, u])), shape=(self.n, self.n))
        sources = self.fac_nodes["hospital"]
        sources = sources[~wet[sources]]
        if len(sources) == 0:
            return []
        dist, pred, _ = dijkstra(graph, indices=sources, min_only=True, return_predecessors=True)
        normal = self.normal_times(sc.profile)
        usable = np.isfinite(times) & np.isfinite(dist) & np.isfinite(normal)
        slow = np.where(usable, times - np.where(usable, normal, 0), 0)
        slow = np.where(slow >= 4, slow, 0)
        burden = np.bincount(self.node_place, weights=slow, minlength=len(self.places))
        picks = []
        for place in np.argsort(burden)[::-1][:5]:
            if burden[place] <= 0:
                break
            members = np.flatnonzero((self.node_place == place) & (slow > 0))
            members = members[np.argsort(slow[members])]
            start = int(members[int(len(members) * 0.6)])
            node, path = start, [start]
            while pred[node] >= 0:
                node = int(pred[node])
                path.append(node)
            if dist[start] > 600:
                picks.append({"stops": [start, node], "km": float(dist[start]) / 1000, "path": path,
                              "from": self.places[place]["name"]})
        return picks

    def recover(self, sc: Scenario, budget: float = 30.0, strategy: str = "argus", seed: int = 0) -> dict:
        """Spend a repair budget on restorations, medical camps and shuttles.

        argus     - best access gain per crew unit at each step
        biggest   - same tools, but always help the largest number of junctions first
        roads     - the same choice limited to reopening roads (no camps or shuttles)
        shortest  - baseline: reopen the shortest closed segments first
        random    - baseline: reopen closed segments in random order
        """
        plan, actions, spent = Plan(), [], 0.0
        normal = self.normal_times(sc.profile)

        def restored(times):  # only flood damage counts: no credit for beating a normal day
            return access_score(np.maximum(times, normal))
        def value(trial, times):
            closed, wet = self.closed_mask(sc, trial), self.flooded_nodes(sc, trial)
            return restored(times) + NETWORK_WEIGHT * self.network(sc, trial, closed, wet)[2]
        tools = strategy in ("argus", "biggest")
        if strategy not in ("argus", "biggest", "roads"):
            idx = np.flatnonzero(self.closed_mask(sc))
            costs = self.repair_cost(sc, idx)
            idx, costs = idx[np.isfinite(costs)], costs[np.isfinite(costs)]
            order = (np.argsort(self.length[idx], kind="stable") if strategy == "shortest"
                     else np.random.default_rng(seed).permutation(len(idx)))
            for i in order:
                if spent + costs[i] > budget:
                    if strategy == "shortest":
                        break
                    continue
                spent += float(costs[i])
                plan.opened.add(int(idx[i]))
            return {"plan": plan, "spent": round(spent, 1), "actions": []}

        seen_rank: dict = {}  # how good each option looked when last tried
        for _ in range(24):
            left = budget - spent
            if left < 0.5:
                break
            graph, _ = self.travel_graph(sc, plan)
            wet = self.flooded_nodes(sc, plan)
            targets = np.unique(np.r_[self.fac_nodes["hospital"], np.array(plan.camps, int)]).astype(int)
            times = self.times_to(graph, targets, wet)
            score, joined = value(plan, times), restored(times)
            options = []
            for units, edges, size in self.corridors(sc, plan, left):
                trial = Plan(plan.opened | set(edges), plan.camps, plan.shuttles, plan.boats)
                options.append((units, trial, "corridor", edges, size))
            if tools and left >= CAMP_COST:
                for node in self.camp_candidates(sc, plan, times):
                    options.append((CAMP_COST, Plan(plan.opened, plan.camps + [node], plan.shuttles, plan.boats),
                                    "camp", node, 0))
            for boat, size in self.boat_candidates(sc, plan, times) if tools else []:
                units = BOAT_COST + BOAT_PER_100M * boat["m"] / 100
                if units <= left:
                    options.append((units, Plan(plan.opened, plan.camps, plan.shuttles, plan.boats + [boat]),
                                    "boat", boat, size))
            for shuttle in self.shuttle_candidates(sc, plan, times) if tools else []:
                units = SHUTTLE_BASE + SHUTTLE_KM * shuttle["km"]
                if units <= left:
                    options.append((units, Plan(plan.opened, plan.camps, plan.shuttles + [shuttle], plan.boats),
                                    "shuttle", shuttle, 0))
            # lazy greedy: an option rarely gets better as others are done, so try the
            # most promising first and stop once none left could beat the best found
            def key(option):
                kind, item = option[2], option[3]
                return kind, (tuple(item) if kind == "corridor" else item if kind == "camp" else
                              (item["a"], item["b"]) if kind == "boat" else tuple(item["stops"]))
            never = (float("inf"),) if strategy == "biggest" else float("inf")
            options.sort(key=lambda o: seen_rank.get(key(o), never), reverse=True)
            best = None
            for option in options:
                units, trial, kind, item, size = option
                if best is not None and seen_rank.get(key(option), never) <= best[0]:
                    break
                graph_t, _ = self.travel_graph(sc, trial)
                wet_t = self.flooded_nodes(sc, trial)
                targets_t = np.unique(np.r_[self.fac_nodes["hospital"], np.array(trial.camps, int)]).astype(int)
                times_t = self.times_to(graph_t, targets_t, wet_t)
                gain = value(trial, times_t) - score
                reached = int((np.isfinite(times_t) & ~np.isfinite(times)).sum())
                rank = gain / units if strategy != "biggest" else (reached, gain)
                seen_rank[key(option)] = rank
                if gain <= 0.02:
                    continue
                if best is None or rank > best[0]:
                    best = (rank, units, trial, kind, item, restored(times_t) - joined, reached)
            if best is None:
                # nothing left shortens anyone's way to hospital much: spend the rest rejoining cut-off streets
                spare = self.corridors(sc, plan, left, rejoin=True)
                if not spare:
                    break
                units, edges, size = max(spare, key=lambda c: c[2] / max(c[0], 0.1))
                trial = Plan(plan.opened | set(edges), plan.camps, plan.shuttles, plan.boats)
                graph_t, _ = self.travel_graph(sc, trial)
                times_t = self.times_to(graph_t, targets, self.flooded_nodes(sc, trial))
                reached = int((np.isfinite(times_t) & ~np.isfinite(times)).sum())
                best = (0, units, trial, "corridor", edges, max(restored(times_t) - joined, 0), reached)
                options = []
            _, units, plan, kind, item, gain, reached = best
            size_of = {id(option[3]): option[4] for option in options if option[2] == "boat"}
            spent += units
            action = {"type": kind, "cost": round(units, 1), "gain": round(gain, 2), "reconnected": reached}
            if kind == "corridor":
                action.update(self.describe(list(item)))
            elif kind == "boat":
                action.update(name="Boat crossing", near=self.places[self.node_place[item["a"]]]["name"],
                              metres=int(item["m"]), size=size_of[id(item)],
                              path=[self.point(item["a"]), self.point(item["b"])],
                              lat=float(self.lat[item["a"]]), lon=float(self.lon[item["a"]]))
            elif kind == "camp":
                action.update(name="Temporary medical camp", near=self.places[self.node_place[item]]["name"],
                              lat=float(self.lat[item]), lon=float(self.lon[item]))
            else:
                action.update(name=f"Shuttle from {item['from']}", near=item["from"], km=round(item["km"], 1),
                              path=[self.point(p) for p in item["path"]],
                              lat=float(self.lat[item["stops"][0]]), lon=float(self.lon[item["stops"][0]]))
            actions.append(action)
        return {"plan": plan, "spent": round(spent, 1), "actions": actions}


def compact_minutes(times: np.ndarray) -> np.ndarray:
    """One byte per junction for the map: whole minutes, 255 = no way to care."""
    return np.where(np.isfinite(times), np.minimum(times, 250), 255).round().astype(np.uint8)


def access_score(times: np.ndarray) -> float:
    """0-100: everyone next to a hospital = 100, everyone cut off = 0."""
    ok = np.isfinite(times)
    return float(100 * np.mean(np.where(ok, 1 - np.minimum(np.where(ok, times, 0), HORIZON) / HORIZON, 0)))


def store_critical(path: Path) -> None:
    """Rank the dry-day key links once and keep them in the snapshot: too slow to work out during a click."""
    city = City(path)
    city.data.pop("critical", None)
    ranked = {profile: city.critical_links(Scenario(profile=profile)) for profile in PROFILES}
    with gzip.open(path, "rt") as handle:
        data = json.load(handle)
    data["critical"] = ranked
    with gzip.open(path, "wt") as handle:
        json.dump(data, handle, separators=(",", ":"))
