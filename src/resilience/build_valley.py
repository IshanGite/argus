"""Turn the Trishuli valley downloads into the one file the public page needs.

    python src/resilience/fetch_valley.py     # once
    python src/resilience/build_valley.py     # writes static/data/valley.{json,png}

The page is fully client side: with these two files cached, a phone needs no network and
no server to say whether a spot is in the water's path and where to walk.
"""
from __future__ import annotations

import gzip
import json
import struct
import zlib
from pathlib import Path

import numpy as np
from scipy.ndimage import median_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

from fetch_valley import OUT as RAW, mainstem

DATA = Path(__file__).parent / "static" / "data"
KY, KX = 111.32, 98.3                 # km per degree of latitude / longitude at 28 N
CORRIDOR_KM = 3.0                     # map kept either side of the river
FLOOD_REACH_KM = 0.6                  # nothing farther than this from the river floods
ROAD = {"trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street",
        "service", "track"}

# Where and when the 26 August 2026 flood was (sources in README):
#   release 08:37; Syabrubesi gauge silent 08:50; official mass SMS 09:15;
#   Betrawati (65 km from source) gauge silent 09:20; reported at Galchhi (~98 km) 10:28.
RELEASE = 8 * 60 + 37
BETRAWATI = (27.9713, 85.1800)
SYABRUBESI = (28.1640, 85.3370)
BETRAWATI_KM = 65.0
SMS_AT = 9 * 60 + 15
SILENT_AT = 8 * 60 + 50
ARGUS_AT = SILENT_AT + 5              # five minutes without a reading raises the alarm
PREPARE = 5.0                          # minutes between hearing a warning and leaving
CLEAR_M = 10.0                         # "safe" means this far above the water: the height data is only good to about 10 m


class Dem:
    def __init__(self):
        self.tiles = {}
        for south in (27, 28):
            with gzip.open(RAW / f"N{south}E085.hgt.gz", "rb") as handle:
                grid = np.frombuffer(handle.read(), dtype=">i2").reshape(3601, 3601).astype(float)
            grid[grid < 0] = np.nan
            self.tiles[south] = grid

    def __call__(self, lat, lon):
        lat, lon = np.atleast_1d(lat).astype(float), np.atleast_1d(lon).astype(float)
        out = np.zeros(lat.shape)
        for south, grid in self.tiles.items():
            here = np.floor(lat).astype(int) == south
            r = (south + 1 - lat[here]) * 3600
            c = (lon[here] - 85) * 3600
            r0, c0 = np.clip(r.astype(int), 0, 3599), np.clip(c.astype(int), 0, 3599)
            fr, fc = r - r0, c - c0
            out[here] = (grid[r0, c0] * (1 - fr) * (1 - fc) + grid[r0 + 1, c0] * fr * (1 - fc)
                         + grid[r0, c0 + 1] * (1 - fr) * fc + grid[r0 + 1, c0 + 1] * fr * fc)
        return np.where(np.isfinite(out), out, np.nanmean(out))


def km_xy(lat, lon):
    return np.c_[np.asarray(lon) * KX, np.asarray(lat) * KY]


class River:
    """The main channel, sampled every 50 m, with its water level and distance from source."""

    def __init__(self, dem: Dem):
        line = np.array(mainstem())
        step = np.r_[0, np.cumsum(np.hypot(*np.diff(km_xy(line[:, 0], line[:, 1]), axis=0).T))]
        at = np.arange(0, step[-1], 0.05)
        lat, lon = np.interp(at, step, line[:, 0]), np.interp(at, step, line[:, 1])
        # The mapped line cuts bends by a few hundred metres in places, so move each sample
        # across the valley to the lowest ground, then smooth so it cannot jump into a side stream.
        dy, dx = np.gradient(median_filter(lat, 9) * KY), np.gradient(median_filter(lon, 9) * KX)
        norm = np.maximum(np.hypot(dx, dy), 1e-9)
        ny, nx = dx / norm, -dy / norm                      # unit normal to the flow, km
        offsets = np.arange(-0.35, 0.3501, 0.015)
        across = np.array([dem(lat + o * ny / KY, lon + o * nx / KX) + abs(o) * 4 for o in offsets])
        shift = median_filter(offsets[np.argmin(across, axis=0)], 9)
        self.lat, self.lon = lat + shift * ny / KY, lon + shift * nx / KX
        offs = np.arange(-1, 2) / 3600
        low = np.min([dem(self.lat + i, self.lon + j) for i in offs for j in offs], axis=0)
        self.z = np.minimum.accumulate(median_filter(low, 21))   # water only runs downhill
        self.tree = cKDTree(km_xy(self.lat, self.lon))
        betrawati = at[self.tree.query(km_xy(*[[v] for v in BETRAWATI]))[1][0]]
        self.km = at - betrawati + BETRAWATI_KM

    def nearest(self, lat, lon):
        dist, i = self.tree.query(km_xy(lat, lon))
        return dist, i

    def km_of(self, point) -> float:
        return float(self.km[self.nearest([point[0]], [point[1]])[1][0]])


class Wave:
    """Arrival time and height of the flood along the river."""

    def __init__(self, river: River):
        syabru = river.km_of(SYABRUBESI)
        # minutes after release at km from source; the last pair sets the slower lower-valley pace
        self.arrive_km = [0.0, syabru, BETRAWATI_KM, 98.0]
        self.arrive_min = [0.0, SILENT_AT - RELEASE, 9 * 60 + 20 - RELEASE, 10 * 60 + 28 - RELEASE]
        # metres above normal river level: deep in the upper gorge, about 10 m around Bidur
        self.height_km = [0.0, 25.0, syabru, BETRAWATI_KM, 73.0, 90.0]
        self.height_m = [45.0, 35.0, 22.0, 13.0, 11.0, 9.0]

    def minutes(self, km):
        return np.interp(km, self.arrive_km, self.arrive_min)

    def height(self, km, size: float = 1.0):
        return np.interp(km, self.height_km, self.height_m) * size


def tobler(length_m, rise_m):
    """Walking minutes on a slope (Tobler's hiking function)."""
    slope = np.clip(rise_m / np.maximum(length_m, 1), -0.7, 0.7)
    kmh = 6 * np.exp(-3.5 * np.abs(slope + 0.05))
    return length_m / 1000 / kmh * 60


def graph_from(raw: list, dem: Dem, river: River):
    at = {e["id"]: (e["lat"], e["lon"]) for e in raw if e["type"] == "node"}
    ways = [e for e in raw if e["type"] == "way"]
    ids = np.array(list(at))
    pts = np.array([at[i] for i in ids])
    near = dict(zip(ids.tolist(), river.nearest(pts[:, 0], pts[:, 1])[0] <= CORRIDOR_KM))
    uses: dict = {}
    for way in ways:
        for n in way["nodes"]:
            uses[n] = uses.get(n, 0) + 1
    index, nodes, edges, bridges = {}, [], [], []

    def node(n):
        if n not in index:
            index[n] = len(nodes)
            nodes.append(at[n])
        return index[n]

    for way in ways:
        tags = way.get("tags", {})
        refs = [n for n in way["nodes"] if n in at]
        if len(refs) < 2 or not all(near[n] for n in refs):
            continue
        kind = 2 if tags.get("highway", "").removesuffix("_link") in ROAD else 1
        bridge = -1
        if tags.get("bridge", "no") != "no":
            bridge = len(bridges)
            ends = np.array([at[refs[0]], at[refs[-1]]])
            dist, i = river.nearest(ends[:, 0], ends[:, 1])
            deck = dem(ends[:, 0], ends[:, 1]) - river.z[i]
            bridges.append({"name": tags.get("name:en") or tags.get("name") or "",
                            "deck": float(deck.min()), "river": bool(dist.min() <= 0.4),
                            "km": float(river.km[i].mean()),
                            "lat": float(ends[:, 0].mean()), "lon": float(ends[:, 1].mean())})
        start, length = refs[0], 0.0
        for a, b in zip(refs, refs[1:]):
            length += float(np.hypot((at[a][0] - at[b][0]) * KY, (at[a][1] - at[b][1]) * KX)) * 1000
            # keep junctions, ends and a point every 60 m; drop the rest of the geometry
            if uses[b] > 1 or length >= 60 or b == refs[-1]:
                if b != start:
                    edges.append((node(start), node(b), max(length, 1.0), kind, bridge))
                start, length = b, 0.0
    return np.array(nodes), edges, bridges


def png(path: Path, rgb: np.ndarray) -> None:
    h, w, _ = rgb.shape
    rows = b"".join(b"\x00" + rgb[y].tobytes() for y in range(h))

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))


def raster(dem: Dem, river: River, box) -> tuple[int, int]:
    """One picture holding terrain shade (red), height above river (green), river km (blue)."""
    south, west, north, east = box
    w = 700
    h = int(round(w * (north - south) * KY / ((east - west) * KX)))
    lon, lat = np.meshgrid(np.linspace(west, east, w), np.linspace(north, south, h))
    z = dem(lat.ravel(), lon.ravel()).reshape(h, w)
    gy, gx = np.gradient(z, (north - south) * KY * 1000 / h, (east - west) * KX * 1000 / w)
    slope = np.arctan(np.hypot(gx, gy) * 1.4)
    aspect = np.arctan2(gy, -gx)
    az, alt = np.radians(315), np.radians(42)
    shade = np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect - np.pi / 2)
    shade = np.clip(shade, 0, 1)
    dist, i = river.nearest(lat.ravel(), lon.ravel())
    hand = np.clip(z.ravel() - river.z[i], 0, 254)
    hand = np.where(dist <= FLOOD_REACH_KM, hand, 255).reshape(h, w)
    km = np.clip(river.km[i], 0, 255).reshape(h, w)
    png(DATA / "valley.png", np.dstack([shade * 255, hand, km]).round().astype(np.uint8))
    return w, h


class Valley:
    def __init__(self):
        dem = self.dem = Dem()
        river = self.river = River(dem)
        self.wave = Wave(river)
        raw = json.loads((RAW / "roads.json").read_text())["elements"]
        pts, edges, self.bridges = graph_from(raw, dem, river)
        self.lat, self.lon = pts[:, 0], pts[:, 1]
        self.n = len(pts)
        self.u, self.v = (np.array([e[i] for e in edges]) for i in (0, 1))
        self.length = np.array([e[2] for e in edges])
        self.kind = np.array([e[3] for e in edges])
        self.bridge = np.array([e[4] for e in edges])
        self.z = dem(self.lat, self.lon)
        dist, i = river.nearest(self.lat, self.lon)
        self.km = river.km[i]
        self.hand = np.where(dist <= FLOOD_REACH_KM, np.maximum(self.z - river.z[i], 0), 999.0)
        # wave height (m) at which each edge is lost
        cut = np.minimum(self.hand[self.u], self.hand[self.v])
        for b, bridge in enumerate(self.bridges):
            cut[self.bridge == b] = bridge["deck"] if bridge["river"] else 999.0
        self.cut = cut
        on_bridge = np.zeros(self.n, bool)
        inner = np.bincount(np.r_[self.u[self.bridge >= 0], self.v[self.bridge >= 0]], minlength=self.n)
        degree = np.bincount(np.r_[self.u, self.v], minlength=self.n)
        on_bridge[(inner > 0) & (inner == degree)] = True
        self.on_bridge = on_bridge
        self.walk_ab = tobler(self.length, self.z[self.v] - self.z[self.u])
        self.walk_ba = tobler(self.length, self.z[self.u] - self.z[self.v])

    def flooded(self, size=1.0):
        return (self.hand < self.wave.height(self.km, size)) & ~self.on_bridge

    def lost(self, size=1.0):
        return self.cut < self.wave.height((self.km[self.u] + self.km[self.v]) / 2, size)

    # ------------------------------------------------------------------ escape

    def walk_out(self, size=1.0):
        """Minutes from every point to ground safely above the water, following the paths."""
        safe = np.flatnonzero((self.hand >= self.wave.height(self.km, size) + CLEAR_M) & ~self.on_bridge)
        keep = self.bridge < 0                      # never send anyone over a bridge
        # edges are reversed because the search runs outward from safety
        g = coo_matrix((np.r_[self.walk_ba[keep], self.walk_ab[keep]],
                        (np.r_[self.u[keep], self.v[keep]], np.r_[self.v[keep], self.u[keep]])),
                       shape=(self.n, self.n)).tocsr()
        return dijkstra(g, indices=safe, min_only=True)

    def escape(self, warned_at: float, size=1.0) -> dict:
        wet = self.flooded(size)
        out = self.walk_out(size)
        arrive = RELEASE + self.wave.minutes(self.km)
        made = warned_at + PREPARE + out <= arrive
        return {"spots": int(wet.sum()), "made": int((made & wet).sum()),
                "share": round(float((made & wet).sum()) * 100 / max(int(wet.sum()), 1), 1)}

    # ------------------------------------------------------------------ recovery

    def vehicle_reach(self, cut, hospitals):
        keep = (self.kind == 2) & ~cut
        g = coo_matrix((self.length[keep] / 1000 / 20 * 60, (self.u[keep], self.v[keep])),
                       shape=(self.n, self.n)).tocsr()
        return dijkstra(g, directed=False, indices=hospitals, min_only=True)

    def sites(self, cut):
        """Damaged road edges grouped into connected places a crew can work on."""
        idx = np.flatnonzero(cut & (self.kind == 2))
        g = coo_matrix((np.ones(len(idx)), (self.u[idx], self.v[idx])), shape=(self.n, self.n))
        _, label = connected_components(g, directed=False)
        groups: dict = {}
        for e in idx:
            groups.setdefault(int(label[self.u[e]]), []).append(int(e))
        return list(groups.values())

    def repair_cost(self, edges) -> float:
        """Metres of work: a new bridge is counted as five times a washed-out road."""
        e = np.array(edges)
        return float((self.length[e] * np.where(self.bridge[e] >= 0, 5, 1)).sum())


BUDGET_M = 1500      # metres of road work one crew gets through; chosen before, not from, any plan


def recovery(v: Valley, settlements: list, hospitals: np.ndarray) -> dict:
    """Which washed-out stretches to rebuild first, against two common orders."""
    cut = v.lost()
    nodes = np.array([s["node"] for s in settlements])
    before = v.vehicle_reach(np.zeros_like(cut), hospitals)
    base = np.isfinite(before[nodes])                      # had a road to care before the flood
    after = v.vehicle_reach(cut, hospitals)
    broken = base & ~np.isfinite(after[nodes])

    def connected(c):
        return int((np.isfinite(v.vehicle_reach(c, hospitals)[nodes]) & base).sum())

    sites = v.sites(cut)
    site_of = np.full(len(cut), -1)
    for i, s in enumerate(sites):
        site_of[s] = i
    costs = np.array([v.repair_cost(s) for s in sites])

    def argus_order():
        """Each step: the whole repair route that brings back the most villages per metre."""
        state, chosen = cut.copy(), []
        work = v.length * np.where(v.bridge >= 0, 5, 1)
        while True:
            road = v.kind == 2
            weight = np.where(state[road], work[road], 0.001)
            g = coo_matrix((np.r_[weight, weight], (np.r_[v.u[road], v.v[road]], np.r_[v.v[road], v.u[road]])),
                           shape=(v.n, v.n)).tocsr()
            reach = v.vehicle_reach(state, hospitals)
            connected_nodes = np.flatnonzero(np.isfinite(reach))
            dist, pred, _ = dijkstra(g, indices=connected_nodes, min_only=True, return_predecessors=True)
            waiting = [n for n in nodes[base] if not np.isfinite(reach[n]) and np.isfinite(dist[n])]
            if not waiting:
                return chosen
            edge_at = {}
            for e in np.flatnonzero(road & state):
                edge_at[(int(v.u[e]), int(v.v[e]))] = edge_at[(int(v.v[e]), int(v.u[e]))] = e
            best = None
            for target in set(int(n) for n in waiting):
                used, x = set(), target
                while pred[x] >= 0:
                    e = edge_at.get((int(pred[x]), x))
                    if e is not None:
                        used.add(int(site_of[e]))
                    x = int(pred[x])
                if not used:
                    continue
                trial = state.copy()
                for s in used:
                    trial[sites[s]] = False
                gain = connected(trial) - connected(state)
                value = gain / max(costs[list(used)].sum(), 1)
                if gain > 0 and (best is None or value > best[0]):
                    best = (value, used)
            if best is None:
                return chosen
            for s in sorted(best[1], key=lambda s: dist[v.u[sites[s][0]]]):
                state[sites[s]] = False
                chosen.append(s)

    def curve(order):
        state, spent, points = cut.copy(), 0.0, [(0.0, connected(cut))]
        for s in order:
            state[sites[s]] = False
            spent += costs[s]
            points.append((round(spent), connected(state)))
        return points

    # How a crew works without a planner: outwards from the hospitals, nearest damage first (by road).
    road = v.kind == 2
    g = coo_matrix((np.r_[v.length[road], v.length[road]], (np.r_[v.u[road], v.v[road]], np.r_[v.v[road], v.u[road]])),
                   shape=(v.n, v.n)).tocsr()
    by_road = dijkstra(g, indices=hospitals, min_only=True)
    outward = np.argsort([min(min(by_road[v.u[e]], by_road[v.v[e]]) for e in s) for s in sites], kind="stable")
    argus = argus_order()
    orders = {"argus": argus, "nearest": [int(i) for i in outward],
              "smallest": [int(i) for i in np.argsort(costs)]}
    curves = {k: curve(o) for k, o in orders.items()}
    total = int(base.sum())

    def at(points, budget):
        return max((n for c, n in points if c <= budget), default=points[0][1])

    budget = BUDGET_M
    top = []
    state = cut.copy()
    for s in argus[:6]:
        had = connected(state)
        state[sites[s]] = False
        e = np.array(sites[s])
        mid = int(v.u[e[len(e) // 2]])
        near = min(settlements, key=lambda p: (v.lat[p["node"]] - v.lat[mid]) ** 2 + (v.lon[p["node"]] - v.lon[mid]) ** 2)
        top.append({"near": near["name"], "lat": round(float(v.lat[mid]), 5), "lon": round(float(v.lon[mid]), 5),
                    "metres": round(float(v.length[e].sum())), "bridge": bool((v.bridge[e] >= 0).any()),
                    "villages": connected(state) - had, "edges": sites[s]})
    def plan(order):
        """Road edges rebuilt when this order has spent the budget."""
        spent, edges = 0.0, []
        for s in order:
            spent += costs[s]
            if spent > budget + 0.5:
                break
            edges += sites[s]
        return edges

    plans = {k: plan(o) for k, o in orders.items()}
    same = nodes[base & np.isfinite(after[nodes])]          # villages still connected: compare like with like

    def minutes(c):
        return round(float(np.mean(v.vehicle_reach(c, hospitals)[same])), 1)

    def repaired(edges):
        state = cut.copy()
        state[np.array(edges, dtype=int)] = False
        return state

    return {"villages": total, "cut_off": int(broken.sum()), "sites": len(sites), "budget": budget,
            "after": {k: at(c, budget) for k, c in curves.items()}, "flooded_left": at(curves["argus"], 0),
            "minutes": {"before": minutes(np.zeros_like(cut)), "flood": minutes(cut),
                        "argus": minutes(repaired(plans["argus"]))},
            "hospitals": hospitals.tolist(), "base": np.array(nodes)[base].tolist(),
            "plans": {k: [int(e) for e in plans[k]] for k in ("argus", "nearest")}, "top": top}


def places(v: Valley) -> list:
    found, seen = [], set()
    tree = cKDTree(km_xy(v.lat, v.lon))
    for e in json.loads((RAW / "places.json").read_text())["elements"]:
        tags = e.get("tags", {})
        lat, lon = e.get("lat") or e["center"]["lat"], e.get("lon") or e["center"]["lon"]
        amenity = tags.get("amenity")
        kind = ("health" if amenity in ("hospital", "clinic") or "healthcare" in tags else
                "school" if amenity == "school" else "police" if amenity == "police" else
                "village" if tags.get("place") else None)
        if not kind:
            continue
        dist, node = tree.query(km_xy([lat], [lon])[0])
        if dist > 0.5:
            continue
        name = tags.get("name:en") or tags.get("name") or ""
        ne = tags.get("name:ne") or (tags.get("name") if any("ऀ" <= c <= "ॿ" for c in tags.get("name", "")) else "")
        if kind == "village" and not (name or ne):
            continue
        key = (kind, int(node))
        if key in seen:
            continue
        seen.add(key)
        found.append({"kind": kind, "name": name, "ne": ne or "", "node": int(node),
                      "lat": round(lat, 5), "lon": round(lon, 5)})
    return found


def main() -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    v = Valley()
    found = places(v)
    wet = v.flooded()
    lost = v.lost()
    villages = [p for p in found if p["kind"] == "village"]
    hospitals = np.unique([p["node"] for p in found if p["kind"] == "health" and not wet[p["node"]]])
    box = (float(v.lat.min()), float(v.lon.min()), float(v.lat.max()), float(v.lon.max()))
    w, h = raster(v.dem, v.river, box)
    lost_bridges = sorted({int(b) for b in v.bridge[lost & (v.bridge >= 0)]})
    stats = {
        "spots_under": int(wet.sum()), "bridges_lost": len(lost_bridges),
        "road_km_lost": round(float(v.length[lost & (v.kind == 2)].sum()) / 1000, 1),
        "places_under": {k: sum(bool(wet[p["node"]]) for p in found if p["kind"] == k)
                         for k in ("school", "health", "police", "village")},
        "sms": v.escape(SMS_AT), "argus": v.escape(ARGUS_AT), "no_warning": v.escape(24 * 60),
    }
    out = {
        "box": box, "image": [w, h],
        "clock": {"release": RELEASE, "silent": SILENT_AT, "argus": ARGUS_AT, "sms": SMS_AT, "prepare": PREPARE},
        "wave": {"arrive_km": v.wave.arrive_km, "arrive_min": v.wave.arrive_min,
                 "height_km": v.wave.height_km, "height_m": v.wave.height_m, "clear": CLEAR_M},
        "river": [[round(float(a), 5), round(float(b), 5), round(float(k), 2)]
                  for a, b, k in zip(v.river.lat[::4], v.river.lon[::4], v.river.km[::4])],
        "nodes": {"lat": np.round(v.lat * 1e5).astype(int).tolist(), "lon": np.round(v.lon * 1e5).astype(int).tolist(),
                  "z": np.round(v.z).astype(int).tolist(),
                  "hand": np.minimum(np.round(v.hand), 999).astype(int).tolist(),
                  "km": np.round(v.km * 10).astype(int).tolist(),
                  "over": np.flatnonzero(v.on_bridge).tolist()},
        "edges": {"u": v.u.tolist(), "v": v.v.tolist(), "m": np.round(v.length).astype(int).tolist(),
                  "kind": v.kind.tolist(), "cut": np.clip(np.round(v.cut * 10), -9999, 9999).astype(int).tolist(),
                  "bridge": v.bridge.tolist()},
        "bridges": [{"lat": round(b["lat"], 5), "lon": round(b["lon"], 5), "name": b["name"]} for b in v.bridges],
        "places": found, "stats": stats,
        "recovery": recovery(v, villages, hospitals),
    }
    path = DATA / "valley.json"
    path.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print(f"{v.n} points, {len(v.u)} segments, {len(found)} places, {path.stat().st_size / 1e6:.1f} MB")
    print(json.dumps(stats))
    r = out["recovery"]
    print({k: r[k] for k in ("villages", "cut_off", "sites", "budget", "after", "flooded_left")})
    print("top", [(t["near"], t["metres"], t["bridge"], t["villages"]) for t in r["top"]])
    print("river km: Syabrubesi", round(v.river.km_of(SYABRUBESI), 1), "Bidur", round(v.river.km_of((27.895, 85.146)), 1),
          "Devighat", round(v.river.km_of((27.858, 85.12)), 1), "top", round(float(v.river.km[0]), 1))


if __name__ == "__main__":
    main()
