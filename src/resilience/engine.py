"""Flood impact, multimodal accessibility, critical-link ranking and recovery.

Everything runs on the offline snapshot built by build_snapshot.py.
All travel times are model estimates from fixed speeds, not live traffic.
"""
from __future__ import annotations

import gzip
import json
import math
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix, csr_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

SNAPSHOT = Path(__file__).resolve().parent / "snapshot" / "pune.json.gz"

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
    "night": {"label": "Night safety (avoids unlit streets)", "walk_kmh": 4.8, "vehicle": False, "unlit": 2.0},
    "ambulance": {"label": "Emergency vehicle (road only)", "walk_kmh": None, "vehicle": True, "unlit": 1.0},
}

CAMP_SPACING_M = 700.0        # a new medical camp must be at least this far from the others

# Recovery costs in "crew units".
METRES_PER_UNIT = 100.0       # reopen 100 m of shallow flooded road (barriers + pumps)
CAMP_COST = 5.0               # temporary medical camp on dry ground
SHUTTLE_BASE, SHUTTLE_KM = 2.0, 0.5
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
        self.drive_kmh = np.array([DRIVE_KMH.get(c, 18) for c in self.cls], dtype=float)
        self.n, self.m = len(self.lat), len(self.u)

        grid = data["grid"]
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
        profile = PROFILES[sc.profile]
        closed = self.closed_mask(sc, plan)
        open_edges = np.flatnonzero(~closed)
        u, v = self.u[open_edges], self.v[open_edges]
        if profile["vehicle"]:
            minutes = self.length[open_edges] / (self.drive_kmh[open_edges] * 1000 / 60)
        else:
            minutes = self.length[open_edges] / (profile["walk_kmh"] * 1000 / 60)
            minutes = minutes * np.where(self.unlit[open_edges], profile["unlit"], 1.0)
        src, dst, cost = [u, v], [v, u], [minutes, minutes]
        labels = []
        extra_src, extra_dst, extra_cost = [], [], []
        size = self.n

        def add_route(label, mode, stops, hop_ok, hop_min, wait):
            nonlocal size
            first = size
            for i, stop in enumerate(stops):
                extra_src.extend((stop, first + i))
                extra_dst.extend((first + i, stop))
                extra_cost.extend((wait, 0.05))
                labels.append((label, mode, stop))
            for i, ok in enumerate(hop_ok):
                if ok:
                    extra_src.append(first + i)
                    extra_dst.append(first + i + 1)
                    extra_cost.append(hop_min[i])
            size += len(stops)

        if not profile["vehicle"]:
            for route in self.routes:
                if route["name"] in sc.closed_routes:
                    continue
                metro = route["mode"] == "metro"
                speed, wait = (METRO_KMH, METRO_WAIT) if metro else (BUS_KMH, BUS_WAIT)
                stops = route["stops"]
                if metro:
                    ok = [not (self.station_closed(a, sc) or self.station_closed(b, sc))
                          for a, b in zip(stops, stops[1:])]
                else:
                    ok = [not (hop["edges"] and closed[hop["edges"]].any()) for hop in route["hops"]]
                add_route(route["name"], route["mode"], stops, ok,
                          [hop["km"] / speed * 60 for hop in route["hops"]], wait)
        if plan:
            for k, shuttle in enumerate(plan.shuttles):
                minutes_ = shuttle["km"] / SHUTTLE_KMH * 60
                for direction in (1, -1):
                    stops = shuttle["stops"][::direction]
                    add_route(f"Shuttle {k + 1}", "shuttle", stops, [True], [minutes_], SHUTTLE_WAIT)

        src = np.concatenate(src + [np.array(extra_src, int)])
        dst = np.concatenate(dst + [np.array(extra_dst, int)])
        cost = np.concatenate(cost + [np.array(extra_cost, float)])
        # keep the fastest of any parallel links
        order = np.lexsort((cost, dst, src))
        src, dst, cost = src[order], dst[order], cost[order]
        keep = np.r_[True, (src[1:] != src[:-1]) | (dst[1:] != dst[:-1])]
        graph = csr_matrix((np.maximum(cost[keep], 1e-4), (src[keep], dst[keep])), shape=(size, size))
        return graph, labels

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

        open_edges = np.flatnonzero(~closed)
        adj = coo_matrix((np.ones(len(open_edges)), (self.u[open_edges], self.v[open_edges])),
                         shape=(self.n, self.n))
        _, labels = connected_components(adj, directed=False)
        labels = np.where(wet, -1, labels)
        dry = labels[labels >= 0]
        main = np.bincount(dry).argmax() if len(dry) else -2

        hospital = times["hospital"]
        cut = ~np.isfinite(hospital)
        cut_share = np.bincount(self.node_place, weights=cut, minlength=len(self.places)) / np.maximum(self.place_size, 1)
        reachable = np.where(cut, 0.0, hospital)
        with_access = np.bincount(self.node_place, weights=~cut, minlength=len(self.places))
        place_time = np.bincount(self.node_place, weights=reachable, minlength=len(self.places)) / np.maximum(with_access, 1)

        normal = self.normal_times(sc.profile)
        both = np.isfinite(hospital) & np.isfinite(normal)
        extra = np.where(both, np.maximum(hospital - np.where(both, normal, 0), 0), 0)
        hurt = cut | (extra >= DELAY_MINUTES)
        hurt_share = np.bincount(self.node_place, weights=hurt, minlength=len(self.places)) / np.maximum(self.place_size, 1)
        large = self.place_size >= MIN_PLACE

        metrics = {
            "slower": round(float((extra >= DELAY_MINUTES).mean()) * 100, 1),
            "affected": int((large & (hurt_share > AFFECTED_SHARE)).sum()),
            "extra_minutes": round(float(extra[extra >= 1].mean()), 1) if (extra >= 1).any() else 0.0,
            "connected": {k: round(float(np.isfinite(times[k]).mean()) * 100, 1) for k in kinds},
            "within30": round(float((hospital <= 30).mean()) * 100, 1),
            "avg_minutes": {k: (round(float(times[k][np.isfinite(times[k])].mean()), 1)
                                if np.isfinite(times[k]).any() else None) for k in kinds},
            "network_connected": round(float((labels == main).mean()) * 100, 1),
            "road_open": round(float(self.length[~closed].sum() / self.length.sum()) * 100, 1),
            "closed_km": round(float(self.length[closed].sum()) / 1000, 1),
            "bridges_closed": len(self.bridge_groups(np.flatnonzero(closed & (self.bridge > 0)))),
            "isolated": int((large & (cut_share > ISOLATED_SHARE)).sum()),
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
            status = "isolated" if cut_share[i] > ISOLATED_SHARE else (
                "delayed" if hurt_share[i] > AFFECTED_SHARE else "ok")
            places.append({"name": place["name"], "lat": place["lat"], "lon": place["lon"], "status": status,
                           "cut_share": round(float(cut_share[i]) * 100),
                           "hurt_share": round(float(hurt_share[i]) * 100),
                           "minutes": round(float(place_time[i]), 1) if with_access[i] else None})
        # a facility is stranded if it sits in a pocket holding under a tenth of the city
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
                "node_minutes": compact_minutes(hospital)}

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
        With nothing closed: loss from losing each bridge.
        """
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
                                base["cut_off_junctions"] - after["cut_off_junctions"], group))
        else:
            for group in self.bridge_groups(np.flatnonzero(self.bridge > 0)):
                if self.length[group].sum() < 40:
                    continue
                after = self.assess(Scenario(closed_edges=set(group), profile=sc.profile,
                                             closed_routes=sc.closed_routes), detail=False)
                results.append((base["access_score"] - after["access_score"],
                                after["cut_off_junctions"] - base["cut_off_junctions"], group))
        results.sort(key=lambda r: (-r[0], -r[1]))
        return [dict(self.describe(g), gain=round(gain, 3), junctions=int(j))
                for gain, j, g in results[:top] if gain > 0.0005]

    # ------------------------------------------------------------------ recovery
    def repair_cost(self, sc: Scenario, edges: np.ndarray) -> np.ndarray:
        """Crew units to restore each segment; inf where water is too deep for temporary works."""
        depth = np.maximum(sc.water_level - self.threshold[edges], 0)
        units = self.length[edges] / METRES_PER_UNIT * (1 + depth)
        return np.where(depth > MAX_PUMP_DEPTH, np.inf, units)

    def corridors(self, sc: Scenario, plan: Plan, budget: float) -> list[tuple[float, list[int], int]]:
        """Cheapest closed-road corridors that reconnect each cut-off cluster to a hospital."""
        closed = self.closed_mask(sc, plan)
        idx = np.flatnonzero(closed)
        cost = np.full(self.m, 1e-6)
        cost[idx] = self.repair_cost(sc, idx)
        usable = np.isfinite(cost)
        u, v, w = self.u[usable], self.v[usable], np.maximum(cost[usable], 1e-6)
        graph = csr_matrix((np.r_[w, w], (np.r_[u, v], np.r_[v, u])), shape=(self.n, self.n))
        wet = self.flooded_nodes(sc, plan)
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
        roads     - the same choice limited to reopening roads (no camps or shuttles)
        shortest  - baseline: reopen the shortest closed segments first
        random    - baseline: reopen closed segments in random order
        """
        plan, actions, spent = Plan(), [], 0.0
        normal = self.normal_times(sc.profile)

        def restored(times):  # only flood damage counts: no credit for beating a normal day
            return access_score(np.maximum(times, normal))
        if strategy not in ("argus", "roads"):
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

        for _ in range(16):
            left = budget - spent
            if left < 0.5:
                break
            graph, _ = self.travel_graph(sc, plan)
            wet = self.flooded_nodes(sc, plan)
            targets = np.unique(np.r_[self.fac_nodes["hospital"], np.array(plan.camps, int)]).astype(int)
            times = self.times_to(graph, targets, wet)
            score = restored(times)
            options = []
            for units, edges, size in self.corridors(sc, plan, left):
                trial = Plan(plan.opened | set(edges), plan.camps, plan.shuttles)
                options.append((units, trial, "corridor", edges, size))
            if strategy == "argus" and left >= CAMP_COST:
                for node in self.camp_candidates(sc, plan, times):
                    options.append((CAMP_COST, Plan(plan.opened, plan.camps + [node], plan.shuttles),
                                    "camp", node, 0))
            for shuttle in self.shuttle_candidates(sc, plan, times) if strategy == "argus" else []:
                units = SHUTTLE_BASE + SHUTTLE_KM * shuttle["km"]
                if units <= left:
                    options.append((units, Plan(plan.opened, plan.camps, plan.shuttles + [shuttle]),
                                    "shuttle", shuttle, 0))
            best = None
            for units, trial, kind, item, size in options:
                graph_t, _ = self.travel_graph(sc, trial)
                wet_t = self.flooded_nodes(sc, trial)
                targets_t = np.unique(np.r_[self.fac_nodes["hospital"], np.array(trial.camps, int)]).astype(int)
                times_t = self.times_to(graph_t, targets_t, wet_t)
                gain = restored(times_t) - score
                if gain > 0.02 and (best is None or gain / units > best[0]):
                    reached = int((np.isfinite(times_t) & ~np.isfinite(times)).sum())
                    best = (gain / units, units, trial, kind, item, gain, reached)
            if best is None:
                break
            _, units, plan, kind, item, gain, reached = best
            spent += units
            action = {"type": kind, "cost": round(units, 1), "gain": round(gain, 2), "reconnected": reached}
            if kind == "corridor":
                action.update(self.describe(list(item)))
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
