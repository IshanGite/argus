"""Turn the raw downloads into the compact snapshot the planner runs on.

Output (committed, so the demo runs offline):
  snapshot/pune.json.gz  - roads, facilities, neighbourhoods, transit, rivers

    python build_snapshot.py                                   # Pune, from OpenStreetMap
    python build_snapshot.py --gtfs feed.zip                   # bus and metro from a GTFS feed instead
    python build_snapshot.py --destinations places.csv         # your own hospitals, schools or markets
    ARGUS_BBOX=s,w,n,e python build_snapshot.py --name mycity  # another city (run fetch_data.py first)
"""
from __future__ import annotations

import argparse
import csv
import gzip
import heapq
import io
import json
import math
import re
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from statistics import median

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

from engine import store_critical
from fetch_data import BBOX, LAT_TILE, LON_TILE, RAW, TILE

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
    raw = gzip.decompress((RAW / f"{TILE}.hgt.gz").read_bytes())
    dem = np.frombuffer(raw, dtype=">i2").reshape(3601, 3601).astype(float)
    dem[dem < -1000] = np.nan
    return dem


def elevation(dem, lat, lon):
    row = np.clip(((LAT_TILE + 1 - np.asarray(lat)) * 3600).round().astype(int), 1, 3599)
    col = np.clip(((np.asarray(lon) - LON_TILE) * 3600).round().astype(int), 1, 3599)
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


# OSM shop=supermarket and amenity=school also catch mis-tagged places that nobody needs in a flood.
NOT_A_MARKET = re.compile(r"watch|carpet|pan shop|sweets|jewel|department|agency", re.I)
NOT_A_SCHOOL = re.compile(r"music|sangeet|ground$|yoga|ccna|enterpri|academy of development|busin?ness school", re.I)
JUNK_NAME = re.compile(r"^.{0,2}$|^(sharf|hdry)$", re.I)


def same_hospital(a, b):
    """'Sasoon Hospital' and 'B.J.Medical College and Sassoon Hospital' are one place."""
    def key(name):
        name = name.lower().replace("sasoon", "sassoon")
        found = MAJOR_HOSPITALS.search(name)
        return found.group(0) if found else re.sub(r"[^a-z]|hospital", "", name)
    return key(a) == key(b)


def major_hospital(element, name):
    if (NOT_EMERGENCY.search(name) or "maternity" in name.lower()) and not MAJOR_HOSPITALS.search(name):
        return False
    return (element["type"] != "node" or element["tags"].get("emergency") == "yes"
            or bool(MAJOR_HOSPITALS.search(name))) and bool(name)


def route_builder(x, y, pairs, length, tree):
    """Turns a named stop list [(lat, lon, name)] into a route with the road edges each hop uses."""
    n = len(x)
    graph = coo_matrix((np.r_[length, length], (np.r_[pairs[:, 0], pairs[:, 1]], np.r_[pairs[:, 1], pairs[:, 0]])),
                       shape=(n, n)).tocsr()
    edge_of = {}
    for e, (u, v) in enumerate(pairs):
        edge_of[(int(u), int(v))] = edge_of[(int(v), int(u))] = e
    seen = set()

    def build(name, mode, places):
        stops = []
        for lat, lon, label in places:
            if not (SOUTH <= lat <= NORTH and WEST <= lon <= EAST):
                continue
            d, i = tree.query(xy(lat, lon))
            if d <= (400 if mode == "metro" else 150) and (not stops or stops[-1][0] != int(i)):
                stops.append((int(i), label))
        if len(stops) < 2 or tuple(s for s, _ in stops) in seen:
            return None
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
        return {"name": name, "mode": mode,
                "stops": [s for s, _ in stops], "stop_names": [s for _, s in stops], "hops": hops}

    return build


def build_transit(x, y, pairs, length, tree):
    """OSM route relations -> routes."""
    elements = load("transit")
    nodes = {e["id"]: e for e in elements if e["type"] == "node"}
    build, routes = route_builder(x, y, pairs, length, tree), []
    for rel in (e for e in elements if e["type"] == "relation"):
        tags = rel.get("tags", {})
        mode = "bus" if tags["route"] == "bus" else "metro"
        members = [m["ref"] for m in rel.get("members", [])
                   if m["type"] == "node" and m.get("role", "").startswith("stop")]
        if len(members) < 2:
            members = [m["ref"] for m in rel.get("members", [])
                       if m["type"] == "node" and m.get("role", "").startswith("platform")]
        places = [(nodes[r]["lat"], nodes[r]["lon"],
                   nodes[r].get("tags", {}).get("name:en") or nodes[r].get("tags", {}).get("name", ""))
                  for r in members if r in nodes]
        route = build(tags.get("ref") or tags.get("name", "route"), mode, places)
        if route:
            routes.append(route)
    return routes


def gtfs_table(source: Path, name: str, required: bool = True) -> list[dict]:
    """One file of a GTFS feed, given as a zip or a folder."""
    if source.is_dir():
        path = source / name
        if not path.exists() and not required:
            return []
        text = path.read_text(encoding="utf-8-sig")
    else:
        with zipfile.ZipFile(source) as feed:
            member = next((m for m in feed.namelist() if m.rsplit("/", 1)[-1] == name), None)
            if member is None:
                if not required:
                    return []
                raise SystemExit(f"{source} has no {name}")
            text = feed.read(member).decode("utf-8-sig")
    return [{k.strip(): (v or "").strip() for k, v in row.items() if k} for row in csv.DictReader(io.StringIO(text))]


def seconds(clock: str) -> int:
    h, m, s = (int(part) for part in clock.split(":"))
    return h * 3600 + m * 60 + s


def gtfs_transit(source: Path, x, y, pairs, length, tree):
    """GTFS -> one route per line and direction (its most common stop pattern), with a wait of half the
    morning headway. Calendars are not read: the feed is taken as one ordinary day."""
    stops = {s["stop_id"]: (float(s["stop_lat"]), float(s["stop_lon"]), s.get("stop_name", ""))
             for s in gtfs_table(source, "stops.txt") if s.get("stop_lat")}
    lines = {r["route_id"]: r for r in gtfs_table(source, "routes.txt")}
    calls = defaultdict(list)
    for row in gtfs_table(source, "stop_times.txt"):
        calls[row["trip_id"]].append((int(row["stop_sequence"]), row["stop_id"], row.get("departure_time", "")))
    headways = defaultdict(list)
    for row in gtfs_table(source, "frequencies.txt", required=False):
        headways[row["trip_id"]].append(int(row["headway_secs"]) / 60)

    patterns = defaultdict(lambda: defaultdict(list))  # (line, direction) -> stop pattern -> trips
    for trip in gtfs_table(source, "trips.txt"):
        order = sorted(calls.get(trip["trip_id"], []))
        if len(order) > 1:
            pattern = tuple(stop for _, stop, _ in order)
            patterns[(trip["route_id"], trip.get("direction_id", "0"))][pattern].append(
                (trip["trip_id"], order[0][2]))

    build, routes = route_builder(x, y, pairs, length, tree), []
    for (line, _), found in patterns.items():
        pattern, trips = max(found.items(), key=lambda item: len(item[1]))
        info = lines.get(line, {})
        mode = "metro" if info.get("route_type") in ("0", "1", "2") else "bus"
        route = build(info.get("route_short_name") or info.get("route_long_name") or line, mode,
                      [stops[s] for s in pattern if s in stops])
        if not route:
            continue
        listed = [h for trip, _ in trips for h in headways.get(trip, [])]
        starts = sorted({seconds(t) for _, t in trips if t})  # a set: weekday and weekend copies count once
        peak = [t for t in starts if 7 * 3600 <= t < 10 * 3600]
        times = peak if len(peak) > 1 else starts
        headway = (Counter(listed).most_common(1)[0][0] if listed else
                   median(b - a for a, b in zip(times, times[1:])) / 60 if len(times) > 1 else None)
        if headway:
            route["wait"] = round(min(max(headway / 2, 1), 30), 1)
        routes.append(route)
    return routes


def load_destinations(source: Path, tree) -> list[dict]:
    """Your own list: CSV with name,kind,lat,lon or GeoJSON points with name and kind properties.
    Kinds are hospital, school and market; each kind in the file replaces OpenStreetMap's list."""
    if source.suffix.lower() in (".geojson", ".json"):
        rows = [{**f["properties"], "lon": f["geometry"]["coordinates"][0], "lat": f["geometry"]["coordinates"][1]}
                for f in json.loads(source.read_text())["features"]]
    else:
        rows = list(csv.DictReader(io.StringIO(source.read_text(encoding="utf-8-sig"))))
    found, far = [], 0
    for row in rows:
        kind, lat, lon = str(row["kind"]).strip().lower(), float(row["lat"]), float(row["lon"])
        if kind not in ("hospital", "school", "market"):
            raise SystemExit(f"{source}: kind must be hospital, school or market, not {kind!r}")
        d, i = tree.query(xy(lat, lon))
        if d > 250 or not (SOUTH <= lat <= NORTH and WEST <= lon <= EAST):
            far += 1
            continue
        found.append({"kind": kind, "name": str(row["name"]).strip(), "node": int(i),
                      "lat": round(lat, 6), "lon": round(lon, 6)})
    print(f"{source.name}: {len(found)} destinations used, {far} skipped (over 250 m from a mapped road)")
    return found


def main(argv=None):
    cli = argparse.ArgumentParser(description="Build the planner's snapshot of a city.")
    cli.add_argument("--name", default="pune", help="writes snapshot/<name>.json.gz")
    cli.add_argument("--gtfs", type=Path, help="GTFS zip or folder for bus and metro routes")
    cli.add_argument("--destinations", type=Path, help="CSV or GeoJSON of hospitals, schools, markets")
    opts = cli.parse_args(argv)
    out = SNAPSHOT.with_name(f"{opts.name}.json.gz")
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
        name = (tags.get("name:en") or tags.get("name") or "").replace("Sasoon", "Sassoon")
        if "place" in tags:
            if name:
                places.append({"name": name, "lat": la, "lon": lo})
            continue
        kind = {"hospital": "hospital", "school": "school"}.get(tags.get("amenity"), "market")
        if kind == "hospital" and not major_hospital(e, name):
            continue
        if name and (JUNK_NAME.search(name) or (kind == "market" and NOT_A_MARKET.search(name))
                     or (kind == "school" and NOT_A_SCHOOL.search(name))):
            continue
        d, i = tree.query(xy(la, lo))
        if d <= 250 and SOUTH <= la <= NORTH and WEST <= lo <= EAST:
            facilities.append({"kind": kind, "name": name or f"Unnamed {kind}", "node": int(i),
                               "lat": round(la, 6), "lon": round(lo, 6)})

    sites, unique = [], []
    for f in sorted(facilities, key=lambda f: f["kind"] != "hospital"):
        here = xy(f["lat"], f["lon"])
        if f["kind"] == "hospital":
            if any(math.hypot(here[0] - a, here[1] - b) < (600 if same_hospital(f["name"], n) else 150)
                   for a, b, n in sites):
                continue
            sites.append((float(here[0]), float(here[1]), f["name"]))
        unique.append(f)
    facilities = unique
    if opts.destinations:
        own = load_destinations(opts.destinations, tree)
        facilities = [f for f in facilities if f["kind"] not in {o["kind"] for o in own}] + own

    snapshot = {
        "bbox": BBOX,
        "nodes": {"lat": lat.round(6).tolist(), "lon": lon.round(6).tolist(),
                  "flood": node_flood.round(2).tolist()},
        "edges": {"u": pairs[:, 0].tolist(), "v": pairs[:, 1].tolist(), "m": length.round(1).tolist(),
                  "cls": [a[0] for a in attrs], "name": [a[1] for a in attrs],
                  "bridge": [a[2] for a in attrs], "lit": [a[3] for a in attrs]},
        "facilities": facilities,
        "places": places,
        "routes": (gtfs_transit(opts.gtfs, x, y, pairs, length, tree) if opts.gtfs
                   else build_transit(x, y, pairs, length, tree)),
        "rivers": [[[round(p["lat"], 5), round(p["lon"], 5)] for p in w.get("geometry", [])] for w in water],
        "grid": {"cell": CELL, "xmin": xmin, "ymin": ymin, "lat0": LAT0, "lon0": LON0, "mx": MX, "my": MY,
                 "shape": list(threshold.shape),
                 "threshold_dm": np.minimum(threshold * 10, 990).round().astype(int).ravel().tolist()},
    }
    out.parent.mkdir(exist_ok=True)
    with gzip.open(out, "wt") as handle:
        json.dump(snapshot, handle, separators=(",", ":"))
    store_critical(out)
    kinds = {k: sum(f["kind"] == k for f in facilities) for k in ("hospital", "school", "market")}
    print(f"{len(lat)} junctions, {len(pairs)} road segments, {len(places)} neighbourhoods, {kinds}")
    print("routes:", {m: sum(r["mode"] == m for r in snapshot["routes"]) for m in ("bus", "metro")})
    for level in (2, 4, 6, 8):
        print(f"water +{level} m: {(node_flood <= level).mean():.1%} of junctions, "
              f"{(threshold <= level).mean():.1%} of land")
    print(f"{out.name} {out.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
