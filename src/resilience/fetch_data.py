"""Download the raw inputs for the study area (run once; output is cached).

Sources
  * OpenStreetMap via the Overpass API (ODbL) - roads, facilities, rivers,
    neighbourhood names, bus and metro route relations.
  * SRTM elevation (tile N18E073 for Pune) via AWS Terrain Tiles (public domain data).

Another city: set ARGUS_BBOX="south,west,north,east" (and ARGUS_RAW to a fresh folder) before
running this and build_snapshot.py.
"""
from __future__ import annotations

import json
import math
import os
from concurrent.futures import ThreadPoolExecutor
import sys
import time
from pathlib import Path

import requests

RAW = Path(os.environ.get("ARGUS_RAW") or Path(__file__).resolve().parent / "raw")
# south, west, north, east: central Pune along the Mutha and Mula rivers
BBOX = tuple(float(v) for v in os.environ.get("ARGUS_BBOX", "18.455,73.795,18.565,73.895").split(","))
LAT_TILE, LON_TILE = math.floor(BBOX[0]), math.floor(BBOX[1])      # south-west corner of the SRTM tile
if math.floor(BBOX[2]) != LAT_TILE or math.floor(BBOX[3]) != LON_TILE:
    raise SystemExit("ARGUS_BBOX must sit inside one 1-degree elevation tile")
TILE = f"{'N' if LAT_TILE >= 0 else 'S'}{abs(LAT_TILE):02d}{'E' if LON_TILE >= 0 else 'W'}{abs(LON_TILE):03d}"
OVERPASS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]
ELEVATION = f"https://s3.amazonaws.com/elevation-tiles-prod/skadi/{TILE[:3]}/{TILE}.hgt.gz"
AGENT = {"User-Agent": "argus-resilience-prototype/1.0"}

TILES = 3  # the area is requested as TILES x TILES boxes to keep responses small
QUERIES = {
    "roads": """[out:json][timeout:90];
way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street)(_link)?$"]({b});
(._;>;);out body qt;""",
    "places": """[out:json][timeout:90];
(nwr["amenity"~"^(hospital|school|marketplace)$"]({b});
 nwr["shop"="supermarket"]({b});
 node["place"~"^(suburb|neighbourhood|quarter)$"]({b}););
out center qt;""",
    "water": """[out:json][timeout:90];
way["waterway"="river"]({b});out geom qt;""",
    "transit": """[out:json][timeout:90];
relation["route"~"^(bus|subway|light_rail)$"]({b});
out body;node(r);out body qt;""",
}


def boxes():
    south, west, north, east = BBOX
    dlat, dlon = (north - south) / TILES, (east - west) / TILES
    for i in range(TILES):
        for j in range(TILES):
            yield f"{south + i * dlat:.4f},{west + j * dlon:.4f},{south + (i + 1) * dlat:.4f},{west + (j + 1) * dlon:.4f}"


def overpass(query: str) -> dict:
    last = None
    for attempt in range(5):
        for url in OVERPASS:
            try:
                r = requests.post(url, data={"data": query}, headers=AGENT, timeout=100)
                r.raise_for_status()
                return r.json()
            except (requests.RequestException, ValueError) as exc:
                last = exc
                print(f"  {url.split('/')[2]} failed: {exc}", file=sys.stderr)
        time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"all Overpass mirrors failed: {last}")


def piece(url: str, start: int, end: int) -> bytes:
    """One byte range, resuming where a slow or dropped connection stopped."""
    got = bytearray()
    for _ in range(40):
        try:
            headers = AGENT | {"Range": f"bytes={start + len(got)}-{end}"}
            with requests.get(url, headers=headers, timeout=20, stream=True) as r:
                if r.status_code != 206:
                    raise requests.RequestException(f"HTTP {r.status_code}")
                for block in r.iter_content(16384):
                    got += block
        except requests.RequestException:
            time.sleep(1)
        if len(got) == end - start + 1:
            return bytes(got)
    raise RuntimeError(f"could not download bytes {start}-{end} of {url}")


def download(url: str, out: Path, parts: int = 24) -> None:
    size = int(requests.head(url, headers=AGENT, timeout=30).headers["Content-Length"])
    step = size // parts + 1
    with ThreadPoolExecutor(parts) as pool:
        chunks = pool.map(lambda a: piece(url, a, min(a + step, size) - 1), range(0, size, step))
        out.write_bytes(b"".join(chunks))


def main() -> None:
    RAW.mkdir(exist_ok=True)
    for name, query in QUERIES.items():
        out = RAW / f"{name}.json"
        if out.exists():
            print(f"{name}: cached")
            continue
        # one box covers the two small queries; heavy ones are tiled and merged
        parts = boxes() if name in ("roads", "places") else [",".join(map(str, BBOX))]
        merged = {}
        for k, box in enumerate(parts):
            for element in overpass(query.replace("{b}", box))["elements"]:
                merged[(element["type"], element["id"])] = element
            print(f"  {name}: part {k + 1} done, {len(merged)} elements")
        data = {"elements": list(merged.values())}
        out.write_text(json.dumps(data))
        print(f"{name}: {len(data['elements'])} elements, {out.stat().st_size / 1e6:.1f} MB")
    tile = RAW / f"{TILE}.hgt.gz"
    if not tile.exists():
        download(ELEVATION, tile)
    print(f"elevation: {tile.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
