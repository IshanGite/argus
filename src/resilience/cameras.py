"""ARGUS cameras feed the flood planner.

The surveillance pipeline in ../ai-surveillance writes every detection to a SQLite table (core/event_logger.py).
This turns those rows into things a flood control room can act on. Only the kind of event, how many people it
involves, the camera and the time are read: no track ids, faces, identities or descriptions of anyone leave
the camera.

Watch a running pipeline and send its alerts to the control room:

    python cameras.py --db ../ai-surveillance/data/events.db --camera cam_01 \
        --lat 18.5347 --lon 73.8597 --level 8 --follow

A camera can also be asked whether the road in front of it is under water: add --frame photo.jpg, which goes
to the local vision model (see argus_bridge.py).
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import argus_bridge

# What each detector's event means during a flood. PHONE, SMOKING and OBJECT_LEFT say nothing about a flood.
RULES = {"FLOOD": "close", "FIRE": "close", "SMOKE": "close", "FALL": "rescue", "GATHERING": "waiting",
         "FIGHT": "safety", "VIOLENCE": "safety"}

# Demonstration cameras. The positions are real streets in Pune; no cameras were installed or filmed.
DEMO_CAMERAS = {
    "demo-bridge": (18.500443, 73.850759),
    "demo-riverside": (18.534680, 73.859650),
    "demo-market": (18.516300, 73.856000),
    "demo-station": (18.528900, 73.874400),
}
# Simulated detections, in the pipeline's own event shape, for a river rise of about 8 m.
DEMO_FEED = [
    {"camera": "demo-bridge", "event_type": "FLOOD", "t_iso": "2026-12-31T06:10:00", "details": {}},
    {"camera": "demo-riverside", "event_type": "GATHERING", "t_iso": "2026-12-31T06:12:00", "details": {"count": 9}},
    {"camera": "demo-market", "event_type": "FALL", "t_iso": "2026-12-31T06:13:00", "details": {"track_id": 4}},
    {"camera": "demo-station", "event_type": "FIGHT", "t_iso": "2026-12-31T06:15:00", "details": {"track_ids": [2, 7]}},
    {"camera": "demo-station", "event_type": "PHONE", "t_iso": "2026-12-31T06:15:30", "details": {"track_id": 2}},
]


def alerts(events: list[dict]) -> list[dict]:
    """One alert per camera and kind: the latest time and the largest head count. Everything else is dropped."""
    found: dict[tuple, dict] = {}
    for event in events:
        name = str(event.get("event_type", "")).upper()
        kind = RULES.get(name)
        if not kind:
            continue
        details = event.get("details") or {}
        people = int(details.get("count") or len(details.get("track_ids") or []) or (1 if kind == "rescue" else 0))
        key = (str(event["camera"]), kind)
        old = found.get(key)
        alert = {"camera": key[0], "kind": kind, "event": name, "people": people, "time": str(event.get("t_iso", ""))}
        for extra in ("lat", "lon"):
            if event.get(extra) is not None:
                alert[extra] = float(event[extra])
        if old:
            alert["people"] = max(people, old["people"])
        found[key] = alert
    return list(found.values())


def message(alert: dict, route: dict) -> str:
    """The short text that goes to responders' phones over the Bitchat mesh."""
    way = (f"{route['to']} is {route['minutes']:.0f} min away." if route.get("reachable")
           else "No open way to a hospital: send a boat or rescue team.")
    if alert["kind"] == "close":
        what = "Water on the road" if alert["event"] == "FLOOD" else "Fire or smoke on the road"
        return f"[ROAD] {what}: {alert['road']}, {alert['place']}. Treat it as closed."
    if alert["kind"] == "rescue":
        return f"[FALL] Person down near {alert['place']}. {way}"
    if alert["kind"] == "waiting":
        return f"[CROWD] {alert['people']} people waiting near {alert['place']}. {way}"
    return f"[SAFETY] Fight seen near {alert['place']}. Keep people off this street and call 112."


def read_events(db: Path, after: int = 0) -> tuple[int, list[dict]]:
    """New rows from the pipeline's event database, and the id of the last one."""
    import sqlite3                      # not needed, and not loaded, in the browser build

    with sqlite3.connect(f"file:{db}?mode=ro", uri=True) as conn:
        rows = conn.execute("SELECT id, t_iso, event_type, details_json FROM events WHERE id > ? ORDER BY id",
                            (after,)).fetchall()
    events = [{"event_type": kind, "t_iso": at, "details": json.loads(details or "{}")} for _, at, kind, details in rows]
    return (rows[-1][0] if rows else after), events


def main() -> None:
    import requests

    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--db", type=Path, help="the pipeline's events.db")
    parser.add_argument("--frame", type=Path, help="a camera frame to check for water on the road")
    parser.add_argument("--note", default="", help="typed note to go with --frame")
    parser.add_argument("--camera", required=True)
    parser.add_argument("--lat", type=float, required=True)
    parser.add_argument("--lon", type=float, required=True)
    parser.add_argument("--level", type=float, default=0.0, help="current river rise in metres")
    parser.add_argument("--url", default="http://127.0.0.1:8800")
    parser.add_argument("--follow", action="store_true", help="keep watching the database")
    args = parser.parse_args()
    where = {"camera": args.camera, "lat": args.lat, "lon": args.lon}

    def send(events: list[dict]) -> None:
        if not alerts(events):
            return
        reply = requests.post(f"{args.url}/api/camera", timeout=60,
                              json={"water_level": args.level, "events": events})
        reply.raise_for_status()
        print(reply.json()["sent"])

    if args.frame:
        seen = argus_bridge.analyse(args.frame.read_bytes(), args.note)
        print(f"{seen['source']}: {seen['description']}")
        if seen["road_blocked"]:
            send([{**where, "event_type": "FLOOD", "t_iso": time.strftime("%Y-%m-%dT%H:%M:%S"), "details": {}}])
    if args.db:
        last = 0
        while True:
            last, events = read_events(args.db, last)
            send([{**where, **event} for event in events])
            if not args.follow:
                break
            time.sleep(2)


if __name__ == "__main__":
    main()
