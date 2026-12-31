"""The original ARGUS pipeline feeding the flood planner: its detector, its event log and its mesh client.

OpenCV and PyYAML are replaced by empty modules where they are missing: these paths never touch a pixel or need the
pipeline's config files.
"""
import importlib.util
import json
import sqlite3
import sys
import threading
import time
import types
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(HERE), str(HERE.parent / "ai-surveillance")]
for name in ("cv2", "yaml"):
    if importlib.util.find_spec(name) is None:
        sys.modules[name] = types.ModuleType(name)

import argus_bridge  # noqa: E402
import cameras  # noqa: E402
import server  # noqa: E402


@pytest.fixture(scope="module")
def app():
    return server.App()


def test_only_flood_relevant_events_and_no_identities():
    found = cameras.alerts([
        {"camera": "c1", "event_type": "PHONE", "details": {"track_id": 1}},
        {"camera": "c1", "event_type": "GATHERING", "details": {"count": 3, "track_ids": [1, 2, 3], "name": "someone"}},
        {"camera": "c1", "event_type": "GATHERING", "details": {"count": 5}},
        {"camera": "c2", "event_type": "FIGHT", "details": {"track_ids": [8, 9], "clip_ref": "x.mp4"}},
    ])
    assert [(a["camera"], a["kind"], a["people"]) for a in found] == [("c1", "waiting", 5), ("c2", "safety", 2)]
    assert all(set(a) == {"camera", "kind", "event", "people", "time"} for a in found)


def test_original_detector_and_event_log_reach_the_planner(tmp_path):
    from core.event_logger import EventLogger
    from core.events import GatheringDetector

    person = lambda i: types.SimpleNamespace(cls=0, track_id=i, xyxy=[100 + 30 * i, 100, 140 + 30 * i, 220])
    detector = GatheringDetector({"min_people": 3, "radius_pixels": 150, "sustained_s": 2, "cooldown_s": 10})
    tracks = [person(i) for i in range(4)]
    events = detector.detect(tracks, 0, t=100.0) + detector.detect(tracks, 90, t=103.0)
    assert [e.event_type for e in events] == ["GATHERING"]

    log = EventLogger(str(tmp_path / "events.db"), str(tmp_path / "keyframes"))
    for event in events:
        log.log_event(event, None, 90)
    last, rows = cameras.read_events(tmp_path / "events.db")
    assert last == 1 and cameras.read_events(tmp_path / "events.db", last) == (1, [])
    assert cameras.recent(rows, time.time()) == rows and cameras.recent(rows, time.time() + 3600) == []
    [alert] = cameras.alerts([{"camera": "cam_01", **row} for row in rows])
    assert (alert["kind"], alert["people"]) == ("waiting", 4)


def test_identities_stay_in_the_database_and_alerts_are_not_repeated(tmp_path):
    with sqlite3.connect(tmp_path / "events.db") as db:
        db.execute("CREATE TABLE events (id INTEGER PRIMARY KEY, t_iso TEXT, event_type TEXT, details_json TEXT)")
        for kind, details in (("IDENTITY", {"name": "A Person", "track_id": 3}),
                              ("GATHERING", {"count": 4, "track_ids": [1, 2, 3, 4], "name": "A Person"}),
                              ("PHONE", {"track_id": 9})):
            db.execute("INSERT INTO events (t_iso, event_type, details_json) VALUES (?, ?, ?)",
                       ("2026-12-31T06:00:00", kind, json.dumps(details)))
    last, rows = cameras.read_events(tmp_path / "events.db")
    assert last == 3 and rows == [{"event_type": "GATHERING", "t_iso": "2026-12-31T06:00:00", "details": {"count": 4}}]

    sent: dict = {}
    row = {"camera": "c1", **rows[0]}
    assert cameras.fresh([row], sent, 1000.0) == [row]
    assert cameras.fresh([row], sent, 1100.0) == [] and cameras.fresh([row], sent, 1700.0) == [row]


def test_smoke_alone_does_not_close_a_road(app):
    [alert] = app.camera({"water_level": 8, "events": [{"camera": "demo-bridge", "event_type": "SMOKE"}]})["alerts"]
    assert alert["kind"] == "check" and alert["edges"] == []


def test_cameras_are_checked_against_the_flood_and_the_plan(app):
    before = {a["camera"]: a for a in app.camera({"water_level": 8})["alerts"]}
    assert set(before) == set(cameras.DEMO_CAMERAS)
    assert before["demo-bridge"]["edges"] and not before["demo-market"]["edges"]
    assert not before["demo-riverside"]["now"]["reachable"]
    assert before["demo-market"]["now"]["reachable"]

    plan = app.recover({"water_level": 8, "budget": 60})["plan"]
    after = {a["camera"]: a for a in app.camera({"water_level": 8, "plan": plan})["alerts"]}
    assert after["demo-riverside"]["after"]["reachable"]


def test_alerts_reach_a_phone_over_the_mesh_api(app, monkeypatch):
    got = []

    class Phone(BaseHTTPRequestHandler):
        """Stands in for the Android app's VlmApiService: GET /status, POST /send/text."""
        def reply(self, data):
            self.send_response(200)
            self.end_headers()
            self.wfile.write(json.dumps(data).encode())

        def do_GET(self):
            self.reply({"api_enabled": True, "peers_count": 2, "mesh_running": True})

        def do_POST(self):
            got.append((self.path, json.loads(self.rfile.read(int(self.headers["Content-Length"])))["text"]))
            self.reply({"ok": True})

        def log_message(self, *args):
            pass

    phone = ThreadingHTTPServer(("127.0.0.1", 0), Phone)
    threading.Thread(target=phone.serve_forever, daemon=True).start()
    monkeypatch.setenv("BITCHAT_IP", "127.0.0.1")
    monkeypatch.setenv("BITCHAT_PORT", str(phone.server_address[1]))
    events = [{**event, "lat": cameras.DEMO_CAMERAS[event["camera"]][0], "lon": cameras.DEMO_CAMERAS[event["camera"]][1]}
              for event in cameras.DEMO_FEED]
    sent = app.camera({"water_level": 8, "events": events})["sent"]
    for _ in range(100):
        if got:
            break
        time.sleep(0.05)
    phone.shutdown()
    assert sent.startswith("Sent to the mesh")
    assert len(got) == 1 and got[0][0] == "/send/text"
    assert got[0][1].startswith("UNCONFIRMED") and "Seen 06:12" in got[0][1]
    assert "9 people waiting" in got[0][1] and "Person down" in got[0][1]
    argus_bridge._clients.clear()
