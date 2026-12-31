"""ARGUS cameras feed the flood planner.

The surveillance pipeline in ../ai-surveillance writes every detection to a SQLite table (core/event_logger.py).
This turns those rows into things a flood control room can act on. Only the kind of event, how many people it
involves, the camera and the time are sent: rows about identities, phones or objects are never selected, and
the rest are cut down to a head count, so no track ids, names, faces or descriptions of anyone leave the camera.
Nobody has checked a camera alert, and every message says so.

Watch a running pipeline and send its alerts to the control room:

    python cameras.py --db ../ai-surveillance/data/events.db --camera cam_01 \
        --lat 18.5347 --lon 73.8597 --level 8 --follow

Only events from the last ten minutes are sent, and the same kind from the same camera at most once in ten
minutes, so an old database cannot raise a new alarm.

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
RULES = {"FLOOD": "close", "FIRE": "close", "SMOKE": "check", "FALL": "rescue", "GATHERING": "waiting",
         "FIGHT": "safety", "VIOLENCE": "safety"}
FRESH_S = 600        # how old an event may be, and how soon the same alert may be sent again
HEADER = "UNCONFIRMED camera alerts. Check before acting."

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


def head_count(details: dict, kind: str) -> int:
    return int(details.get("count") or len(details.get("track_ids") or []) or (1 if kind == "rescue" else 0))


def fresh(events: list[dict], sent: dict, now: float) -> list[dict]:
    """Drop what was already sent in the last ten minutes for the same camera and kind."""
    keep = [e for e in events
            if now - sent.get((e.get("camera"), RULES.get(e["event_type"])), -FRESH_S) >= FRESH_S]
    sent.update({(e.get("camera"), RULES.get(e["event_type"])): now for e in keep})
    return keep


def alerts(events: list[dict]) -> list[dict]:
    """One alert per camera and kind: the latest time and the largest head count. Everything else is dropped."""
    found: dict[tuple, dict] = {}
    for event in events:
        name = str(event.get("event_type", "")).upper()
        kind = RULES.get(name)
        if not kind:
            continue
        people = head_count(event.get("details") or {}, kind)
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
    seen = f" Seen {alert['time'][11:16]}." if len(alert.get("time", "")) >= 16 else ""
    if alert["kind"] == "close":
        what = "Water on the road" if alert["event"] == "FLOOD" else "Fire on the road"
        return f"[ROAD] {what}: {alert['road']}, {alert['place']}. Treat it as closed until checked.{seen}"
    if alert["kind"] == "check":
        return f"[SMOKE] Smoke seen near {alert['place']}. Check before sending anyone that way.{seen}"
    if alert["kind"] == "rescue":
        return f"[FALL] Person down near {alert['place']}. {way}{seen}"
    if alert["kind"] == "waiting":
        return f"[CROWD] {alert['people']} people waiting near {alert['place']}. {way}{seen}"
    return f"[SAFETY] Fight seen near {alert['place']}. Keep people off this street and call 112.{seen}"


def read_events(db: Path, after: int = 0) -> tuple[int, list[dict]]:
    """New rows the flood planner has a use for, and the id of the last one. Each is cut down to a head count."""
    import sqlite3                      # not needed, and not loaded, in the browser build

    with sqlite3.connect(f"file:{db}?mode=ro", uri=True) as conn:
        newest = conn.execute("SELECT MAX(id) FROM events").fetchone()[0] or after
        rows = conn.execute(f"SELECT t_iso, event_type, details_json FROM events WHERE id > ? AND id <= ? "
                            f"AND event_type IN ({','.join('?' * len(RULES))}) ORDER BY id",
                            (after, newest, *RULES)).fetchall()
    events = [{"event_type": kind, "t_iso": at,
               "details": {"count": head_count(json.loads(details or "{}"), RULES[kind])}} for at, kind, details in rows]
    return max(newest, after), events


def recent(events: list[dict], now: float) -> list[dict]:
    """The events from the last ten minutes, by the pipeline's local-time stamp."""
    since = time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(now - FRESH_S))
    return [e for e in events if e["t_iso"] >= since]


def main() -> None:
    import requests

    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--db", type=Path, help="the pipeline's events.db")
    parser.add_argument("--frame", type=Path, help="a camera frame to check for water on the road")
    parser.add_argument("--note", default="", help="typed note to go with --frame")
    parser.add_argument("--camera", required=True)
    parser.add_argument("--lat", type=float, required=True)
    parser.add_argument("--lon", type=float, required=True)
    parser.add_argument("--level", type=float, required=True, help="current river rise in metres")
    parser.add_argument("--url", default="http://127.0.0.1:8800")
    parser.add_argument("--follow", action="store_true", help="keep watching the database")
    args = parser.parse_args()
    where = {"camera": args.camera, "lat": args.lat, "lon": args.lon}

    sent: dict = {}

    def send(events: list[dict]) -> None:
        events = fresh(events, sent, time.time())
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
            send([{**where, **event} for event in recent(events, time.time())])
            if not args.follow:
                break
            time.sleep(2)


if __name__ == "__main__":
    main()
