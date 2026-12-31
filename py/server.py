"""Local web app for the flood resilience planner.

    python src/resilience/server.py            # http://127.0.0.1:8800
"""
from __future__ import annotations

import argparse
import base64
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import numpy as np

import argus_bridge
import cameras
import safety
from engine import KINDS, PROFILES, City, Plan, Scenario, compact_minutes

STATIC = Path(__file__).resolve().parent / "static"
SCENARIOS = Path(__file__).resolve().parent / "scenarios"
BENCHMARK = Path(__file__).resolve().parent / "snapshot" / "benchmark.json"
TYPES = {".json": "application/json", ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".jpg": "image/jpeg", ".png": "image/png",
         ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json"}


def b64(array: np.ndarray) -> str:
    return base64.b64encode(array.tobytes()).decode()


class App:
    def __init__(self):
        self.city = City()
        self._recovered: dict = {}
        self.lock = threading.Lock()
        self._mesh: safety.Mesh | None = None
        self._plans: dict = {}

    def base(self) -> dict:
        c, d = self.city, self.city.data
        return {
            "bbox": d["bbox"], "grid": {k: v for k, v in d["grid"].items() if k != "threshold_dm"},
            "flood_grid": b64(np.array(d["grid"]["threshold_dm"], dtype="<u2")),
            "lat": b64(c.lat.astype("<f4")), "lon": b64(c.lon.astype("<f4")),
            "u": b64(c.u.astype("<u4")), "v": b64(c.v.astype("<u4")),
            "major": b64(np.array([2 if k in ("motorway", "trunk", "primary") else
                                   1 if k in ("secondary", "tertiary") else 0 for k in c.cls], dtype="u1")),
            "bridge": b64(c.bridge.astype("u1")), "unlit": b64(c.unlit.astype("u1")),
            "lit": b64(c.tagged_lit.astype("u1")), "lit_share": round(100 * float(c.length[c.tagged_lit].sum() / c.length.sum()), 1),
            "threshold": b64(c.threshold.astype("<f4")), "node_flood": b64(c.node_flood.astype("<f4")),
            "facilities": c.facilities, "rivers": d["rivers"],
            "routes": [{"name": r["name"], "mode": r["mode"], "points": [c.point(s) for s in r["stops"]]}
                       for r in c.routes],
            "profiles": {k: v["label"] for k, v in PROFILES.items()},
            "scenarios": {p.stem: json.loads(p.read_text()) for p in sorted(SCENARIOS.glob("*.json"))},
            "counts": {"junctions": c.n, "segments": c.m, "neighbourhoods": len(c.places),
                       "facilities": {k: sum(f["kind"] == k for f in c.facilities) for k in KINDS},
                       "bus_routes": sum(r["mode"] == "bus" for r in c.routes),
                       "metro_routes": sum(r["mode"] == "metro" for r in c.routes)},
        }

    def scenario(self, body: dict) -> Scenario:
        closed = {int(e) for e in body.get("closed_edges", [])}
        if any(not 0 <= e < self.city.m for e in closed):
            raise ValueError("closed_edges contains a segment that is not on this map")
        wanted = {str(n).strip().lower() for n in body.get("closed_names", [])}
        if wanted:
            found = {e for e, n in enumerate(self.city.name) if n.strip().lower() in wanted}
            missing = wanted - {self.city.name[e].strip().lower() for e in found}
            if missing:
                raise ValueError("no road or bridge on this map is called: " + ", ".join(sorted(missing)))
            closed.update(found)
        for point in body.get("closed_points", []):
            closed.update(self.city.edges_near(point["lat"], point["lon"], point.get("radius_m", 60)))
        profile = body.get("profile", "resident")
        if profile not in PROFILES:
            raise ValueError(f"unknown profile {profile!r}")
        level = float(body.get("water_level", 0))
        if not 0 <= level <= 15:
            raise ValueError("water_level must be between 0 and 15 metres")
        routes = {str(r) for r in body.get("closed_routes", [])}
        unknown = routes - {r["name"] for r in self.city.routes}
        if unknown:
            raise ValueError("no bus or metro route on this map is called: " + ", ".join(sorted(unknown)))
        return Scenario(level, closed, routes, profile)

    def view(self, sc: Scenario, plan: Plan | None = None) -> dict:
        """An assessment packed for the browser."""
        result = self.city.assess(sc, plan)
        result["node_minutes"] = b64(result["node_minutes"])
        result["next"] = b64(result["next"].astype("<i4"))
        result["normal_minutes"] = b64(compact_minutes(self.city.normal_times(sc.profile)))
        result["baseline"] = self.city.baseline(sc.profile)
        return result

    def assess(self, body: dict) -> dict:
        return self.view(self.scenario(body))

    def load(self, body: dict) -> dict:
        """Turn a failure scenario file (names and points) into this map's segments."""
        sc = self.scenario(body)
        return {"water_level": sc.water_level, "closed_edges": sorted(int(e) for e in sc.closed_edges),
                "closed_routes": sorted(sc.closed_routes), "profile": sc.profile}

    def recover(self, body: dict) -> dict:
        sc = self.scenario(body)
        budget = min(max(float(body.get("budget", 40)), 1), 200)
        key = (sc.water_level, frozenset(sc.closed_edges), frozenset(sc.closed_routes), sc.profile, budget)
        if key in self._recovered:
            return self._recovered[key]
        before = self.city.assess(sc)["metrics"]
        ours = self.city.recover(sc, budget)
        after = self.view(sc, ours["plan"])
        plan = ours["plan"]
        compare = {"normal": self.city.baseline(sc.profile), "none": before}
        compare["argus"] = after["metrics"]
        short = self.city.recover(sc, budget, "shortest")
        compare["shortest"] = self.city.assess(sc, short["plan"], detail=False)
        runs = [self.city.assess(sc, self.city.recover(sc, budget, "random", seed)["plan"], detail=False)
                for seed in range(3)]
        compare["random"] = average(runs)
        # travel time before and after for the same places: those that could still reach care in the flood
        times = {"normal": self.city.normal_times(sc.profile), "none": self.city.hospital_times(sc),
                 "argus": self.city.hospital_times(sc, plan)}
        same = np.isfinite(times["normal"]) & np.isfinite(times["none"])
        # streets the flood makes slower, the same set in all three columns (all streets if it slows none)
        slowed = same & (np.where(same, times["none"], 0) - np.where(same, times["normal"], 0) >= 1)
        group = slowed if slowed.any() else same
        trip = {k: round(float(t[group].mean()), 1) if group.any() else None for k, t in times.items()}
        result = {"actions": ours["actions"], "spent": ours["spent"], "budget": budget, "after": after,
                "compare": compare, "trip": trip, "opened": sorted(plan.opened),
                "camps": [self.city.point(n) for n in plan.camps],
                "shuttles": [[self.city.point(n) for n in s["path"]] for s in plan.shuttles],
                "plan": {"opened": sorted(plan.opened), "camps": plan.camps, "shuttles": plan.shuttles,
                         "boats": plan.boats}}
        if len(self._recovered) >= 24:
            self._recovered.clear()
        if BENCHMARK.exists():
            bench = json.loads(BENCHMARK.read_text())
            result["bench"] = {"floods": bench["floods"], "versus": bench["versus"]["biggest"],
                               **{k: bench["strategies"][k]["rescued_share"] for k in ("argus", "biggest")}}
        self._recovered[key] = result
        return result

    def compare(self, body: dict) -> dict:
        """The slower baselines, fetched after the plan is already on screen."""
        sc = self.scenario(body)
        budget = min(max(float(body.get("budget", 40)), 1), 200)
        return {s: self.city.assess(sc, self.city.recover(sc, budget, s)["plan"], detail=False)
                for s in ("biggest", "roads")}

    def route(self, body: dict) -> dict:
        sc = self.scenario(body)
        lat, lon = float(body["lat"]), float(body["lon"])
        out = {"before": self.city.route(Scenario(profile=sc.profile), lat, lon),
               "during": self.city.route(sc, lat, lon)}
        if body.get("plan"):
            p = body["plan"]
            out["after"] = self.city.route(sc, lat, lon, Plan(set(p["opened"]), p["camps"], p["shuttles"],
                                                                p.get("boats", [])))
        return out

    def critical(self, body: dict) -> dict:
        return {"links": self.city.critical_links(self.scenario(body))}

    def report(self, body: dict) -> dict:
        lat, lon = float(body["lat"]), float(body["lon"])
        image = base64.b64decode(body["image"]) if body.get("image") else None
        finding = argus_bridge.analyse(image, body.get("text", ""))
        finding["edges"] = self.city.edges_near(lat, lon, 90) if finding["road_blocked"] else []
        finding["road"] = self.city.describe(finding["edges"])["name"] if finding["edges"] else None
        finding["alert"] = argus_bridge.alert(finding, lat, lon) if finding["road_blocked"] else None
        return finding

    def camera(self, body: dict) -> dict:
        """What the cameras see, placed on the map and checked against the current flood and plan."""
        sc = self.scenario(body)
        plan = None
        if body.get("plan"):
            p = body["plan"]
            plan = Plan(set(p["opened"]), p["camps"], p["shuttles"], p.get("boats", []))
        found = []
        for alert in cameras.alerts(body.get("events") or cameras.DEMO_FEED):
            where = (alert.get("lat"), alert.get("lon"))
            if where[0] is None or where[1] is None:
                where = cameras.DEMO_CAMERAS[alert["camera"]]
            alert["lat"], alert["lon"] = where
            alert["edges"] = self.city.edges_near(*where, 60)
            road = self.city.describe(alert["edges"])
            alert["road"], alert["place"] = road["name"], road["near"]
            if alert["kind"] != "close":
                alert["edges"] = []
            found.append(alert)
        # roads the cameras see under water or on fire are closed before anyone is routed
        sc.closed_edges = set(sc.closed_edges) | {e for alert in found for e in alert["edges"]}
        for alert in found:
            now = self.city.route(sc, alert["lat"], alert["lon"])
            alert["now"] = {k: now[k] for k in ("reachable", "minutes", "to", "reason") if k in now}
            if plan:
                later = self.city.route(sc, alert["lat"], alert["lon"], plan)
                alert["after"] = {k: later[k] for k in ("reachable", "minutes", "to", "reason") if k in later}
            alert["message"] = cameras.message(alert, now)
        # one message for the whole batch: the phone drops texts that arrive within 5 s of each other
        sent = argus_bridge.broadcast("\n".join([cameras.HEADER, *(a["message"] for a in found)])) if found and body.get("events") \
            else "Demo: not sent."
        return {"alerts": found, "sent": sent}

    # ------------------------------------------------------------------ public safety
    def warnings(self, profile: str) -> dict:
        if profile not in PROFILES:
            raise ValueError(f"unknown profile {profile!r}")
        found = safety.warnings(self.city, profile)
        return {"places": found["places"], "codes": b64(found["codes"])}

    def equity(self, body: dict) -> dict:
        return {"rows": safety.equity(self.city, self.scenario(body))}

    def mesh_plan(self, sc: Scenario) -> dict:
        self._mesh = self._mesh or safety.Mesh(self.city)
        key = (sc.water_level, frozenset(sc.closed_edges))
        if key not in self._plans:
            self._plans[key] = safety.mesh_plan(self.city, self._mesh, sc)
        return self._plans[key]

    def mesh(self, body: dict) -> dict:
        plan = self.mesh_plan(self.scenario(body))
        mesh = self._mesh
        hops = plan["hops"]
        return {"phones": plan["phones"], "in_danger": plan["in_danger"], "before": plan["before"],
                "after": plan["after"], "posts": plan["posts"], "timeline": plan["timeline"],
                "range": safety.MESH_RANGE_M, "spacing": safety.PHONE_SPACING_M, "hops_limit": safety.MESH_HOPS,
                "moving": safety.MOVING_SHARE, "lat": b64(mesh.lat.astype("<f4")), "lon": b64(mesh.lon.astype("<f4")),
                "hop": b64(np.where(np.isfinite(hops), hops, 255).astype("u1")),
                "danger": b64(plan["danger"].astype("u1"))}

    def sos(self, body: dict) -> dict:
        plan = self.mesh_plan(self.scenario(body))
        lat, lon = float(body["lat"]), float(body["lon"])
        out = safety.sos(self.city, self._mesh, plan["sources"], lat, lon)
        need = body.get("need", "evacuation")
        if need not in safety.NEEDS:
            raise ValueError(f"unknown need {need!r}")
        record = {"lat": lat, "lon": lon, "need": need, "people": max(int(body.get("people", 1)), 1), "waiting": 0}
        out["satellite"] = safety.satellite([record])
        out["message"] = f"\U0001F198 {need}, {record['people']} people geo:{lat:.5f},{lon:.5f}"
        return out

    def dispatch(self, body: dict) -> dict:
        rate = float(body.get("rate", 0.5))
        if not 0.05 <= rate <= 3:
            raise ValueError("rate must be between 0.05 and 3 metres an hour")
        return safety.dispatch(self.city, self.scenario(body), rate, int(body.get("seed", 11)))

    def publish(self, body: dict) -> dict:
        built = safety.bundle(self.city, self.scenario(body))
        status = safety.publish(built["payload"]) if body.get("send") else "Preview"
        return dict(built, status=status)


def average(metrics: list[dict]) -> dict:
    first = metrics[0]
    out = {}
    for key, value in first.items():
        values = [m[key] for m in metrics]
        if isinstance(value, dict):
            out[key] = average(values)
        else:
            usable = [v for v in values if v is not None]
            out[key] = round(float(np.mean(usable)), 1) if usable else None
    return out


POSTS = ("load", "assess", "recover", "compare", "route", "critical", "report", "camera", "equity", "mesh", "sos", "dispatch", "publish")


def answer(app: App, path: str, body: dict | None = None) -> tuple[int, dict]:
    """One API call, shared by the HTTP server and the in-browser build (static/py-worker.js)."""
    try:
        if path == "/api/ping":            # the page uses this to notice it has gone offline
            return 200, {"ok": True}
        if path == "/api/base":
            return 200, app.base()
        if path.startswith("/api/warnings/"):
            return 200, app.warnings(path.rsplit("/", 1)[1])
        if path.startswith("/api/") and path[5:] in POSTS and body is not None:
            return 200, getattr(app, path[5:])(body)
        return 404, {"error": "not found"}
    except (ValueError, KeyError, TypeError, IndexError) as exc:
        return 400, {"error": str(exc)}


def make_handler(app: App):
    base_body = json.dumps(app.base()).encode()

    class Handler(BaseHTTPRequestHandler):
        def send(self, status: int, body: bytes, kind: str):
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def reply(self, status: int, result: dict):
            self.send(status, json.dumps(result).encode(), "application/json")

        def do_GET(self):
            path = self.path.split("?")[0]
            if path == "/api/base":
                return self.send(200, base_body, "application/json")
            if path == "/api/ping":
                return self.reply(*answer(app, path))
            if path.startswith("/api/warnings/"):
                with app.lock:
                    status, result = answer(app, path)
                return self.reply(status, result)
            file = (STATIC / (path.lstrip("/") or "index.html")).resolve()
            if not file.is_relative_to(STATIC) or not file.is_file():
                return self.send(404, b"not found", "text/plain")
            self.send(200, file.read_bytes(), TYPES.get(file.suffix, "application/octet-stream"))

        def do_POST(self):
            if not self.path.startswith("/api/") or self.path[5:] not in POSTS:
                return self.send(404, b"not found", "text/plain")
            # Only this page may call the API (blocks other sites posting to localhost).
            if not self.headers.get("Content-Type", "").startswith("application/json"):
                return self.send(415, b"expected application/json", "text/plain")
            try:
                length = int(self.headers.get("Content-Length", 0))
                if length > 12_000_000:
                    raise ValueError("request too large")
                body = json.loads(self.rfile.read(length) or b"{}")
            except ValueError as exc:
                return self.reply(400, {"error": str(exc)})
            with app.lock:
                status, result = answer(app, self.path, body)
            self.reply(status, result)

        def log_message(self, *args):
            pass

    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8800)
    args = parser.parse_args()
    app = App()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), make_handler(app))
    print(f"ARGUS flood resilience planner on http://127.0.0.1:{args.port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
