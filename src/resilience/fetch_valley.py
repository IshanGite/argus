"""Download the raw inputs for the Trishuli valley, Nepal (run once; output is cached).

Sources
  * OpenStreetMap via the Overpass API (ODbL): roads, paths, bridges, health posts,
    schools, settlements and rivers.
  * SRTM elevation, tiles N27E085 and N28E085, via AWS Terrain Tiles (public domain data).
"""
from __future__ import annotations

import json
import time
from concurrent.futures import ThreadPoolExecutor
from heapq import heappop, heappush
from math import hypot

from fetch_data import RAW, download, overpass

OUT = RAW / "nepal"
# south, west, north, east: Rasuwagadhi on the border down to Devighat below Bidur
BBOX = (27.82, 85.04, 28.30, 85.42)
TILES = 3
QUERIES = {
    "places": """[out:json][timeout:90];
(nwr["amenity"~"^(hospital|clinic|school|police)$"]({b});
 nwr["healthcare"]({b});
 node["place"~"^(city|town|village|hamlet)$"]({b}););
out center qt;""",
    "water": """[out:json][timeout:90];
way["waterway"="river"]({b});out geom qt;""",
}


def boxes():
    south, west, north, east = BBOX
    dlat, dlon = (north - south) / TILES, (east - west) / TILES
    for i in range(TILES):
        for j in range(TILES):
            yield f"{south + i * dlat:.4f},{west + j * dlon:.4f},{south + (i + 1) * dlat:.4f},{west + (j + 1) * dlon:.4f}"


MAINSTEM = ("Bhote Koshi", "Trishuli River", "Trishuli Ganga River", "Trisuli")
ROADS = """[out:json][timeout:80];
way["highway"~"^(trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|track|path|footway|steps|pedestrian)(_link)?$"](around:2200,{line});
(._;>;);out body qt;"""


def mainstem() -> list[tuple[float, float]]:
    """The river from the China border down to Devighat, as points running downstream."""
    graph: dict = {}
    for way in json.loads((OUT / "water.json").read_text())["elements"]:
        tags = way.get("tags", {})
        if (tags.get("name:en") or tags.get("name")) not in MAINSTEM:
            continue
        pts = [(p["lat"], p["lon"]) for p in way["geometry"]]
        for a, b in zip(pts, pts[1:]):
            d = hypot((a[0] - b[0]) * 111.3, (a[1] - b[1]) * 98.2)
            graph.setdefault(a, {})[b] = d
            graph.setdefault(b, {})[a] = d
    top, bottom = max(graph), min(graph)
    seen, back, queue = {top: 0.0}, {}, [(0.0, top)]
    while queue:
        d, a = heappop(queue)
        for b, w in graph[a].items():
            if d + w < seen.get(b, 1e9):
                seen[b], back[b] = d + w, a
                heappush(queue, (d + w, b))
    path = [bottom]
    while path[-1] != top:
        path.append(back[path[-1]])
    return path[::-1]


def fetch_roads() -> None:
    """Roads and paths within 2.2 km of the river, one cached piece at a time."""
    if (OUT / "roads.json").exists():
        return
    line, last = [], None
    for p in mainstem():
        if last is None or hypot((p[0] - last[0]) * 111.3, (p[1] - last[1]) * 98.2) > 0.9:
            line.append(p)
            last = p
    pieces = [line[i:i + 9] for i in range(0, len(line) - 1, 8)]

    def one(i: int) -> list:
        out = OUT / f"roads_{i:02d}.json"
        if not out.exists():
            text = ",".join(f"{lat:.5f},{lon:.5f}" for lat, lon in pieces[i])
            for attempt in range(4):
                try:
                    out.write_text(json.dumps(overpass(ROADS.format(line=text))["elements"]))
                    break
                except RuntimeError:
                    time.sleep(20)
        found = json.loads(out.read_text())
        print(f"roads piece {i + 1}/{len(pieces)}: {len(found)}", flush=True)
        return found

    elements = {}
    with ThreadPoolExecutor(2) as pool:
        for found in pool.map(one, range(len(pieces))):
            elements.update({(e["type"], e["id"]): e for e in found})
    (OUT / "roads.json").write_text(json.dumps({"elements": list(elements.values())}))
    print("roads done", len(elements), flush=True)


def fetch(name: str) -> None:
    out = OUT / f"{name}.json"
    if out.exists():
        return
    elements = {}
    for box in boxes():
        for e in overpass(QUERIES[name].format(b=box))["elements"]:
            elements[(e["type"], e["id"])] = e
        print(name, box, len(elements), flush=True)
    out.write_text(json.dumps({"elements": list(elements.values())}))
    print(name, "done", round(out.stat().st_size / 1e6, 2), "MB", flush=True)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for tile in ("N27/N27E085", "N28/N28E085"):
        out = OUT / f"{tile.split('/')[1]}.hgt.gz"
        if not out.exists():
            download(f"https://s3.amazonaws.com/elevation-tiles-prod/skadi/{tile}.hgt.gz", out)
            print("got", out.name, out.stat().st_size, flush=True)
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(fetch, QUERIES))
    fetch_roads()


if __name__ == "__main__":
    main()
