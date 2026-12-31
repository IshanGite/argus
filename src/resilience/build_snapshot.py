"""Turn the raw downloads into the compact snapshot the planner runs on.

Output (committed, so the demo runs offline):
  snapshot/pune.json.gz  - roads, facilities, neighbourhoods, transit, rivers
"""
from __future__ import annotations

import gzip
import heapq
import json
import math
import re
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

from fetch_data import BBOX, RAW

SNAPSHOT = Path(__file__).resolve().parent / "snapshot" / "pune.json.gz"
SOUTH, WEST, NORTH, EAST = BBOX
LAT0, LON0 = (SOUTH + NORTH) / 2, (WEST + EAST) / 2
MX, MY = 111_320 * math.cos(math.radians(LAT0)), 110_540
CELL = 30.0  # flood grid, metres (about the SRTM resolution)
NEVER = 99.0  # flood threshold of ground the model never floods


def xy(lat, lon):
    return (np.asarray(lon) - LON0) * MX, (np.asarray(lat) - LAT0) * MY


def load(name):
    return json.loads((RAW / f"{name}.json").read_text())["elements"]


def load_dem():
    raw = gzip.decompress((RAW / "N18E073.hgt.gz").read_bytes())
    dem = np.frombuffer(raw, dtype=">i2").reshape(3601, 3601).astype(float)
    dem[dem < -1000] = np.nan
    return dem


def elevation(dem, lat, lon):
    row = np.clip(((19 - np.asarray(lat)) * 3600).round().astype(int), 1, 3599)
    col = np.clip(((np.asarray(lon) - 73) * 3600).round().astype(int), 1, 3599)
    return dem[row, col]


def flood_grid(dem, water):
    """Water level (metres above normal river) at which each grid cell floods.

    Priority flood outward from the river: a cell floods once the water is above
    its height over the nearest river point AND a flooded path links it to the
    river.
    """
    river = []
    for way in water:
        pts = [(p["lat"], p["lon"]) for p in way.get("geometry", [])]
        for (a, b), (c, d) in zip(pts, pts[1:]):
            steps = max(1, int(math.hypot((c - a) * MY, (d - b) * MX) // CELL))
            river += [(a + (c - a) * i / steps, b + (d - b) * i / steps) for i in range(steps)]
    river = np.array(river)
    rx, ry = xy(river[:, 0], river[:, 1])
    tree = cKDTree(np.c_[rx, ry])
    # Water surface: lowest ground within ~60 m, then a median along the river.
    offs = np.arange(-2, 3) / 3600
    low = np.min([elevation(dem, river[:, 0] + i, river[:, 1] + j) for i in offs for j in offs], axis=0)
    _, near = tree.query(np.c_[rx, ry], k=25)
    stage = np.median(low[near], axis=1)

    xmin, ymin = xy(SOUTH, WEST)
    xmax, ymax = xy(NORTH, EAST)
    nx, ny = int((xmax - xmin) // CELL) + 1, int((ymax - ymin) // CELL) + 1
    gx, gy = np.meshgrid(xmin + CELL * np.arange(nx), ymin + CELL * np.arange(ny))
    lat, lon = gy / MY + LAT0, gx / MX + LON0
    # SRTM sees rooftops; take the lower of the 3x3 neighbourhood as ground.
    one = 1 / 3600
    ground = np.min([elevation(dem, lat + i * one, lon + j * one) for i in (-1, 0, 1) for j in (-1, 0, 1)], axis=0)
    dist, idx = tree.query(np.c_[gx.ravel(), gy.ravel()])
    hand = ground - stage[idx].reshape(ny, nx)

    threshold = np.full((ny, nx), NEVER)
    heap = []
    for k in np.flatnonzero(dist <= CELL):
        j, i = divmod(int(k), nx)
        threshold[j, i] = 0.0
        heap.append((0.0, j, i))
    heapq.heapify(heap)
    while heap:
        level, j, i = heapq.heappop(heap)
        for dj, di in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            b, a = j + dj, i + di
            if 0 <= b < ny and 0 <= a < nx:
                new = max(level, hand[b, a], 0.0)
                if new < threshold[b, a] and new <= 15:
                    threshold[b, a] = new
                    heapq.heappush(heap, (new, b, a))
    return threshold, (float(xmin), float(ymin))


def build_roads():
    elements = load("roads")
    coords = {e["id"]: (e["lat"], e["lon"]) for e in elements if e["type"] == "node"}
    edges = {}
    for way in (e for e in elements if e["type"] == "way"):
        tags = way.get("tags", {})
        bridge = tags.get("bridge", "no") != "no"
        name = tags.get("name:en") or tags.get("name") or ""
        low = bridge and (any(s in name.lower() for s in ("causeway", "bhide", "z bridge"))
                          or tags.get("bridge") == "low_water_crossing" or "ford" in tags)
        attrs = (tags["highway"].replace("_link", ""), name, int(bridge) + int(low),
                 {"yes": 1, "no": -1}.get(tags.get("lit"), 0))
        for u, v in zip(way["nodes"], way["nodes"][1:]):
            if u != v and u in coords and v in coords:
                edges[(min(u, v), max(u, v))] = attrs
    ids = sorted({n for pair in edges for n in pair})
    index = {n: i for i, n in enumerate(ids)}
    lat = np.array([coords[n][0] for n in ids])
    lon = np.array([coords[n][1] for n in ids])
    pairs = np.array([(index[u], index[v]) for u, v in edges])
    attrs = list(edges.values())
    # keep the largest connected network
    n = len(ids)
    graph = coo_matrix((np.ones(len(pairs)), (pairs[:, 0], pairs[:, 1])), shape=(n, n))
    _, labels = connected_components(graph, directed=False)
    keep = labels == np.bincount(labels).argmax()
    remap = np.cumsum(keep) - 1
    mask = keep[pairs[:, 0]]
    pairs = remap[pairs[mask]]
    attrs = [a for a, m in zip(attrs, mask) if m]
    return lat[keep], lon[keep], pairs, attrs


# OSM's amenity=hospital also covers clinics, physiotherapy rooms and labs. In a flood
# the destination that matters is a hospital that can take an emergency: one mapped as
# a building, tagged with emergency services, or a well-known Pune hospital.
MAJOR_HOSPITALS = re.compile(
    r"sass?oon|ruby hall|jehangir|\bkem\b|command hospital|sahyadri|mangeshkar hospital|poona hospital|"
    r"sancheti|joshi hospital|bharati hospital|kamla nehru|budhrani|hardikar|ratna memorial|naidu|naydu", re.I)
NOT_EMERGENCY = re.compile(r"clinic|physio|skin|diagnostic|dental|\beye|netr|veterinary|pet |path ?lab|ayurved|homoeo|homeo", re.I)


def major_hospital(element, name):
    if NOT_EMERGENCY.search(name) and not MAJOR_HOSPITALS.search(name):
        return False
    return (element["type"] != "node" or element["tags"].get("emergency") == "yes"
            or bool(MAJOR_HOSPITALS.search(name))) and bool(name)


def build_transit(x, y, pairs, length, tree):
    """OSM route relations -> stop sequences with the road edges each hop uses."""
    elements = load("transit")
    nodes = {e["id"]: e for e in elements if e["type"] == "node"}
    n = len(x)
    graph = coo_matrix((np.r_[length, length], (np.r_[pairs[:, 0], pairs[:, 1]], np.r_[pairs[:, 1], pairs[:, 0]])),
                       shape=(n, n)).tocsr()
    edge_of = {}
    for e, (u, v) in enumerate(pairs):
        edge_of[(int(u), int(v))] = edge_of[(int(v), int(u))] = e
    routes, seen = [], set()
    for rel in (e for e in elements if e["type"] == "relation"):
        tags = rel.get("tags", {})
        mode = "bus" if tags["route"] == "bus" else "metro"
        members = [m["ref"] for m in rel.get("members", [])
                   if m["type"] == "node" and m.get("role", "").startswith("stop")]
        if len(members) < 2:
            members = [m["ref"] for m in rel.get("members", [])
                       if m["type"] == "node" and m.get("role", "").startswith("platform")]
        stops = []
        for ref in members:
            node = nodes.get(ref)
            if not node or not (SOUTH <= node["lat"] <= NORTH and WEST <= node["lon"] <= EAST):
                continue
            d, i = tree.query(xy(node["lat"], node["lon"]))
            if d <= (400 if mode == "metro" else 150) and (not stops or stops[-1][0] != int(i)):
                stops.append((int(i), node.get("tags", {}).get("name:en") or node.get("tags", {}).get("name", "")))
        if len(stops) < 2 or tuple(s for s, _ in stops) in seen:
            continue
        seen.add(tuple(s for s, _ in stops))
        hops = []
        for (a, _), (b, _) in zip(stops, stops[1:]):
            straight = math.hypot(x[a] - x[b], y[a] - y[b])
            if mode == "metro":
                hops.append({"km": straight / 1000, "edges": []})
                continue
            dist, pred = dijkstra(graph, indices=a, return_predecessors=True, limit=straight * 3 + 800)
            path, node = [], b
            if np.isfinite(dist[b]):
                while node != a:
                    path.append(edge_of[(int(pred[node]), node)])
                    node = int(pred[node])
            hops.append({"km": (dist[b] if np.isfinite(dist[b]) else straight * 1.4) / 1000, "edges": path[::-1]})
        routes.append({"name": tags.get("ref") or tags.get("name", "route"), "mode": mode,
                       "stops": [s for s, _ in stops], "stop_names": [s for _, s in stops], "hops": hops})
    return routes


def main():
    lat, lon, pairs, attrs = build_roads()
    x, y = xy(lat, lon)
    length = np.hypot(x[pairs[:, 0]] - x[pairs[:, 1]], y[pairs[:, 0]] - y[pairs[:, 1]])
    tree = cKDTree(np.c_[x, y])

    water = load("water")
    threshold, (xmin, ymin) = flood_grid(load_dem(), water)
    col = np.clip(((x - xmin) / CELL).round().astype(int), 0, threshold.shape[1] - 1)
    row = np.clip(((y - ymin) / CELL).round().astype(int), 0, threshold.shape[0] - 1)
    node_flood = threshold[row, col]

    facilities, places = [], []
    for e in load("places"):
        tags = e.get("tags", {})
        la, lo = e.get("lat") or e.get("center", {}).get("lat"), e.get("lon") or e.get("center", {}).get("lon")
        if la is None:
            continue
        name = tags.get("name:en") or tags.get("name") or ""
        if "place" in tags:
            if name:
                places.append({"name": name, "lat": la, "lon": lo})
            continue
        kind = {"hospital": "hospital", "school": "school"}.get(tags.get("amenity"), "market")
        if kind == "hospital" and not major_hospital(e, name):
            continue
        d, i = tree.query(xy(la, lo))
        if d <= 250 and SOUTH <= la <= NORTH and WEST <= lo <= EAST:
            facilities.append({"kind": kind, "name": name or f"Unnamed {kind}", "node": int(i),
                               "lat": round(la, 6), "lon": round(lo, 6)})

    sites, unique = [], []
    for f in sorted(facilities, key=lambda f: f["kind"] != "hospital"):
        here = xy(f["lat"], f["lon"])
        if f["kind"] == "hospital":
            if any(math.hypot(here[0] - a, here[1] - b) < 150 for a, b in sites):
                continue
            sites.append((float(here[0]), float(here[1])))
        unique.append(f)
    facilities = unique

    snapshot = {
        "bbox": BBOX,
        "nodes": {"lat": lat.round(6).tolist(), "lon": lon.round(6).tolist(),
                  "flood": node_flood.round(2).tolist()},
        "edges": {"u": pairs[:, 0].tolist(), "v": pairs[:, 1].tolist(), "m": length.round(1).tolist(),
                  "cls": [a[0] for a in attrs], "name": [a[1] for a in attrs],
                  "bridge": [a[2] for a in attrs], "lit": [a[3] for a in attrs]},
        "facilities": facilities,
        "places": places,
        "routes": build_transit(x, y, pairs, length, tree),
        "rivers": [[[round(p["lat"], 5), round(p["lon"], 5)] for p in w.get("geometry", [])] for w in water],
        "grid": {"cell": CELL, "xmin": xmin, "ymin": ymin, "lat0": LAT0, "lon0": LON0, "mx": MX, "my": MY,
                 "shape": list(threshold.shape),
                 "threshold_dm": np.minimum(threshold * 10, 990).round().astype(int).ravel().tolist()},
    }
    SNAPSHOT.parent.mkdir(exist_ok=True)
    with gzip.open(SNAPSHOT, "wt") as handle:
        json.dump(snapshot, handle, separators=(",", ":"))
    kinds = {k: sum(f["kind"] == k for f in facilities) for k in ("hospital", "school", "market")}
    print(f"{len(lat)} junctions, {len(pairs)} road segments, {len(places)} neighbourhoods, {kinds}")
    print("routes:", {m: sum(r["mode"] == m for r in snapshot["routes"]) for m in ("bus", "metro")})
    for level in (2, 4, 6, 8):
        print(f"water +{level} m: {(node_flood <= level).mean():.1%} of junctions, "
              f"{(threshold <= level).mean():.1%} of land")
    print(f"snapshot {SNAPSHOT.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
