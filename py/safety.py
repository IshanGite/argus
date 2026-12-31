"""Public safety layer: early warning, SOS over the ARGUS mesh, rescue dispatch, alerts.

Built on the same flood model as engine.py. Phone positions, shelters and relay
posts are synthetic assumptions, stated next to each constant.
"""
from __future__ import annotations

import math
import os
import re
import struct
import time

import numpy as np
import requests
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

from engine import AFFECTED_SHARE, DELAY_MINUTES, ISOLATED_SHARE, MIN_PLACE, PROFILES, City, Scenario

LEVELS = np.arange(0.5, 12.01, 0.25)      # river rise steps tried for early warning (m)
NEVER, UNKNOWN = 255, 254                 # codes in the per-junction warning map (else decimetres)

SHELTER_MARGIN_M = 3.0                         # a shelter must stay dry through this much more rise

# ARGUS mesh (7 hops is MESSAGE_TTL_HOPS in the app; the rest are assumptions).
MESH_HOPS = 7
MESH_RANGE_M = 60.0        # phone-to-phone Bluetooth range in a built-up street
PHONE_SPACING_M = 40.0     # one phone running ARGUS per this much street
POST_CAPACITY = 300        # people per relief post (school), for the app's shelter list

# Store-and-forward: the app re-syncs recent broadcast messages to phones it newly meets.
CARRY_MINUTES = (0, 10, 30, 60)
MOVING_SHARE = 0.10        # share of phones whose owners are still on the move
MOVING_M_PER_MIN = 60.0    # slow walk

# Satellite hand-off from a relief post (simulated; no radio hardware in this prototype).
LORA_SF, LORA_BW, LORA_CR, LORA_PREAMBLE = 10, 125_000, 1, 8   # IN865 band settings
LORA_MAX_BYTES = 51
NEEDS = ("medical", "evacuation", "supplies")

# Rescue dispatch.
TEAMS = 4
BOAT_KMH = 6.0             # team speed over a closed or flooded stretch
TEAM_ROAD_KMH = 20.0
ON_SCENE_MIN = 10.0
DEEP_WATER_M = 1.2         # deeper than this at the door: an adult cannot wade out


# ---------------------------------------------------------------------- early warning
def warnings(city: City, profile: str = "resident") -> dict:
    """For every junction and neighbourhood: the river rise at which it loses care."""
    cache = city.__dict__.setdefault("_warning_cache", {})
    if profile in cache:
        return cache[profile]
    normal = city.normal_times(profile)
    cut_at = np.full(city.n, np.inf)
    hurt_at = np.full(city.n, np.inf)
    hospitals = city.fac_nodes["hospital"]
    for level in LEVELS:
        sc = Scenario(water_level=float(level), profile=profile)
        graph, _ = city.travel_graph(sc)
        times = city.times_to(graph, hospitals, city.flooded_nodes(sc))
        cut = ~np.isfinite(times)
        slow = np.isfinite(times) & np.isfinite(normal)
        slow[slow] = times[slow] - normal[slow] >= DELAY_MINUTES
        cut_at = np.where(cut & np.isinf(cut_at), level, cut_at)
        hurt_at = np.where((cut | slow) & np.isinf(hurt_at), level, hurt_at)
    known = np.isfinite(normal)          # junctions with no way to hospital even on a dry day
    cut_at[~known], hurt_at[~known] = np.inf, np.inf

    codes = np.where(np.isfinite(cut_at), np.round(np.nan_to_num(cut_at, posinf=0) * 10), NEVER).astype(np.uint8)
    codes[~known] = UNKNOWN

    def crossing(values: np.ndarray, share: float):
        """Lowest rise at which more than `share` of these junctions are affected."""
        ordered = np.sort(values)
        level = ordered[min(int(np.floor(share * len(ordered))), len(ordered) - 1)]
        return float(level) if np.isfinite(level) else None

    watch = first_roads(city, profile)
    places = []
    for i, place in enumerate(city.places):
        members = np.flatnonzero((city.node_place == i) & known)
        if city.place_size[i] < MIN_PLACE or len(members) == 0:
            continue
        places.append({"name": place["name"], "lat": place["lat"], "lon": place["lon"],
                       "delayed_at": crossing(hurt_at[members], AFFECTED_SHARE),
                       "cut_at": crossing(cut_at[members], ISOLATED_SHARE),
                       "first_street_at": crossing(cut_at[members], 0.02),
                       "watch": watch.get(i)})
    order = lambda p: (p["cut_at"] or 99, p["delayed_at"] or 99, p["first_street_at"] or 99)
    places.sort(key=order)
    cache[profile] = {"places": places, "codes": codes, "cut_at": cut_at}
    return cache[profile]


def first_roads(city: City, profile: str) -> dict:
    """The road on each neighbourhood's normal way to hospital that floods first."""
    sc = Scenario(profile=profile)
    u, v = city.u, city.v
    minutes = city.length / (4.8 * 1000 / 60)
    graph = csr_matrix((np.r_[minutes, minutes], (np.r_[u, v], np.r_[v, u])), shape=(city.n, city.n))
    hospitals = city.fac_nodes["hospital"]
    _, pred, _ = dijkstra(graph, indices=hospitals[~city.flooded_nodes(sc)[hospitals]],
                          min_only=True, return_predecessors=True)
    edge_of = {}
    for e in range(city.m):
        edge_of[(int(u[e]), int(v[e]))] = edge_of[(int(v[e]), int(u[e]))] = e
    out = {}
    for i, place in enumerate(city.places):
        node = city.nearest_node(place["lat"], place["lon"])
        path = []
        while pred[node] >= 0:
            path.append(edge_of[(int(pred[node]), int(node))])
            node = int(pred[node])
        if not path:
            continue
        worst = min(path, key=lambda e: city.threshold[e])
        level = float(city.threshold[worst])
        if level <= LEVELS[-1]:
            label = city.name[worst] or ("a bridge" if city.bridge[worst] else "a low street")
            out[i] = {"road": label, "at": round(level, 1), "lat": float(city.lat[u[worst]]),
                      "lon": float(city.lon[u[worst]])}
    return out


# ---------------------------------------------------------------------- who is hit hardest
def equity(city: City, sc: Scenario) -> list[dict]:
    rows = []
    for key, profile in PROFILES.items():
        flooded = Scenario(sc.water_level, sc.closed_edges, sc.closed_routes, key)
        now, normal = city.assess(flooded, detail=False), city.baseline(key)
        rows.append({"profile": key, "label": profile["label"], "within30": now["within30"],
                     "within30_normal": normal["within30"], "affected": now["affected"],
                     "isolated": now["isolated"], "minutes": now["avg_minutes"]["hospital"],
                     "minutes_normal": normal["avg_minutes"]["hospital"]})
    return rows


# ---------------------------------------------------------------------- am I safe?
SMALL_CHILDREN = re.compile(r"pre.?school|play.?(school|group)|day.?care|nursery|kids|montessori|kindergarten|creche", re.I)


def shelters(city: City, level: float) -> list[dict]:
    """Schools on ground high enough to use as relief posts (an assumption, not an official list)."""
    return [f for f in city.facilities
            if f["kind"] == "school" and not f["name"].startswith("Unnamed")   # nobody can be sent to a school with no name
            and not SMALL_CHILDREN.search(f["name"]) and city.node_flood[f["node"]] + 0.3 > level + SHELTER_MARGIN_M]


# ---------------------------------------------------------------------- SOS over the mesh
class Mesh:
    """Phones spread along streets; a message hops between those within Bluetooth range."""

    def __init__(self, city: City, spacing: float = PHONE_SPACING_M, reach: float = MESH_RANGE_M, seed: int = 7):
        rng = np.random.default_rng(seed)
        count = int(city.length.sum() / spacing)
        edge = rng.choice(city.m, size=count, p=city.length / city.length.sum())
        along = rng.random(count)
        self.x = city.x[city.u[edge]] * (1 - along) + city.x[city.v[edge]] * along
        self.y = city.y[city.u[edge]] * (1 - along) + city.y[city.v[edge]] * along
        self.lat, self.lon = self.y / city.my + city.lat0, self.x / city.mx + city.lon0
        self.node = np.where(along < 0.5, city.u[edge], city.v[edge])
        self.tree = cKDTree(np.c_[self.x, self.y])
        self.reach, self.count = reach, count
        pairs = self.tree.query_pairs(reach, output_type="ndarray")
        rows, cols = np.r_[pairs[:, 0], pairs[:, 1]], np.r_[pairs[:, 1], pairs[:, 0]]
        self.graph = csr_matrix((np.ones(len(rows)), (rows, cols)), shape=(count, count))
        self.city = city

    def near(self, node: int) -> np.ndarray:
        """Phones that a relief post at this junction hears directly."""
        return np.array(self.tree.query_ball_point((self.city.x[node], self.city.y[node]), self.reach), dtype=int)

    def hops_from(self, sources: np.ndarray, limit: int = MESH_HOPS) -> np.ndarray:
        """Hops needed to get from each phone to the nearest post (post next to a phone = 1)."""
        if len(sources) == 0:
            return np.full(self.count, np.inf)
        return dijkstra(self.graph, indices=sources, min_only=True, unweighted=True, limit=limit - 1) + 1


def mesh_plan(city: City, mesh: Mesh, sc: Scenario, posts: int = 12) -> dict:
    """Coverage of SOS with hospitals only, then with relief posts placed where they help most."""
    warn_cut = warnings(city, "resident")["cut_at"]
    wet = city.flooded_nodes(sc)
    # streets where someone is likely to need help: flooded, or within reach of the water soon
    danger_node = wet | (warn_cut <= sc.water_level + 1.0)
    danger = danger_node[mesh.node]
    listeners = [mesh.near(f["node"]) for f in city.facilities if f["kind"] == "hospital" and not wet[f["node"]]]
    base_sources = np.unique(np.concatenate(listeners)) if listeners else np.array([], int)
    hops = mesh.hops_from(base_sources)
    covered = np.isfinite(hops)

    candidates = []
    for f in shelters(city, sc.water_level):
        heard = mesh.near(f["node"])
        if len(heard):
            candidates.append((f, heard, np.isfinite(mesh.hops_from(heard))))
    chosen, reached = [], covered.copy()
    for _ in range(posts):
        gains = [int((c[2] & ~reached & danger).sum()) for c in candidates]
        if not gains or max(gains) == 0:
            break
        best = int(np.argmax(gains))
        f, heard, mask = candidates.pop(best)
        chosen.append({"name": f["name"], "lat": f["lat"], "lon": f["lon"], "node": f["node"],
                       "added": gains[best]})
        reached |= mask
    sources = np.unique(np.concatenate([base_sources] + [mesh.near(p["node"]) for p in chosen])).astype(int)
    final = mesh.hops_from(sources)

    def share(mask):
        return round(float(mask[danger].mean()) * 100, 1) if danger.any() else None

    return {"phones": mesh.count, "in_danger": int(danger.sum()), "before": share(covered),
            "after": share(np.isfinite(final)), "posts": chosen, "timeline": timeline(mesh, sources, danger),
            "hops": final, "danger": danger, "sources": sources}


def sos(city: City, mesh: Mesh, sources: np.ndarray, lat: float, lon: float) -> dict:
    """One SOS, hop by hop, until a hospital or relief post hears it or the 7 hops run out."""
    point = ((lon - city.lon0) * city.mx, (lat - city.lat0) * city.my)
    distance, start = mesh.tree.query(point)
    start = int(start)
    listening = np.zeros(mesh.count, bool)
    listening[sources] = True
    parent = {start: -1}
    frontier, waves, found = [start], [], start if listening[start] else None
    indptr, indices = mesh.graph.indptr, mesh.graph.indices
    for _ in range(MESH_HOPS - 1):
        if found is not None or not frontier:
            break
        links, following = [], []
        for a in frontier:
            for b in indices[indptr[a]:indptr[a + 1]].tolist():
                if b not in parent:
                    parent[b] = a
                    following.append(b)
                    links.append([a, b])
                    if found is None and listening[b]:
                        found = b
        frontier = following
        if links:
            waves.append(links)

    def at(i):
        return [round(float(mesh.lat[i]), 6), round(float(mesh.lon[i]), 6)]

    path = []
    node = found
    while node is not None and node >= 0:
        path.append(node)
        node = parent[node]
    return {"from": at(start), "heard": found is not None, "hops": len(path) if found is not None else None,
            "phones_reached": len(parent), "waves": [[[at(a), at(b)] for a, b in w] for w in waves],
            "path": [at(i) for i in reversed(path)]}


# ---------------------------------------------------------------------- alerts and the ARGUS app
def alert_text(place: str, level: float, shelter: str | None, now: float = 0.0) -> dict:
    go = f"{shelter} (a school, not a declared shelter)" if shelter else "the nearest high ground"
    if level <= now:                      # already past that level: say what is true, not what might be
        return {
            "en": f"FLOOD WARNING: {place} has lost quick access to hospital. Head for {go}.",
            "hi": f"बाढ़ चेतावनी: {place} से अस्पताल तक जल्दी पहुँचना अब संभव नहीं है। "
                  f"{shelter or 'ऊँची जगह'} की ओर जाएँ।",
            "mr": f"पूर इशारा: {place} येथून रुग्णालयात लवकर पोहोचणे आता शक्य नाही. "
                  f"{shelter + ' येथे' if shelter else 'उंच जागी'} जा.",
        }
    return {
        "en": f"FLOOD WARNING: if the river rises {level:g} m, {place} loses quick access to hospital. "
              f"Move early towards {go}.",
        "hi": f"बाढ़ चेतावनी: नदी {level:g} मीटर बढ़ी तो {place} से अस्पताल तक का रास्ता टूट सकता है। "
              f"समय रहते {shelter or 'ऊँची जगह'} की ओर जाएँ।",
        "mr": f"पूर इशारा: नदी {level:g} मीटर वाढल्यास {place} येथून रुग्णालयाकडे जाणारा रस्ता बंद होऊ शकतो. "
              f"वेळेत {shelter + ' येथे' if shelter else 'उंच जागी'} जा.",
    }


def bundle(city: City, sc: Scenario, horizon: float = 2.0, posts: list[dict] | None = None) -> dict:
    """Warnings and relief posts in the JSON the ARGUS app's /ingest endpoint reads."""
    now = int(time.time() * 1000)
    table = warnings(city, sc.profile)["places"]
    refuges = shelters(city, sc.water_level + horizon)
    due = [p for p in table if (p["delayed_at"] or 99) <= sc.water_level + horizon][:8]
    chosen: dict[str, dict] = {p["name"]: p for p in (posts or [])}
    incidents, texts = [], []
    for i, place in enumerate(due):
        refuge = min(refuges, key=lambda f: (f["lat"] - place["lat"]) ** 2 + (f["lon"] - place["lon"]) ** 2,
                     default=None)
        if refuge:
            chosen.setdefault(refuge["name"], refuge)
        text = alert_text(place["name"], place["delayed_at"], refuge and refuge["name"], sc.water_level)
        texts.append(dict(text, place=place["name"], level=place["delayed_at"]))
        incidents.append({"id": f"argus-flood-{now}-{i}", "sender": "ARGUS planner (simulation)",
                          "content": f"SIMULATION, not an official warning. {text['en']} geo:{place['lat']:.5f},{place['lon']:.5f}",
                          "timestamp": now, "role": "SIMULATION"})
    shelter_list = [{"id": f"argus-post-{i}", "name": s["name"], "lat": s["lat"], "lon": s["lon"],
                     "capacity": POST_CAPACITY, "role": "SIMULATION", "status": "PROPOSED", "version": now,
                     "originPeerID": "argus-planner", "verified": False}
                    for i, s in enumerate(chosen.values())]
    return {"payload": {"incidents": incidents, "shelters": shelter_list}, "alerts": texts}


def publish(payload: dict) -> str:
    """Send the bundle to a phone running ARGUS, if one is configured."""
    ip = os.environ.get("BITCHAT_IP")
    if not ip:
        return "No phone configured (set BITCHAT_IP). This is exactly what would be sent."
    url = f"http://{ip}:{int(os.environ.get('BITCHAT_INGEST_PORT', 8420))}/ingest"
    try:
        reply = requests.post(url, json=payload, timeout=8)
        reply.raise_for_status()
    except requests.RequestException as exc:
        return f"Phone not reached ({type(exc).__name__})."
    return "Delivered to the ARGUS app."


# ---------------------------------------------------------------------- carried messages
def carried(mesh: Mesh, sources: np.ndarray, minutes: int, seed: int = 3) -> np.ndarray:
    """Which phones can get an SOS to a post within `minutes`, if some owners keep walking.

    Contacts are replayed backwards in time: a phone can deliver if it meets, now or
    later, a phone that can, within the app's 7-hop limit. Waiting costs no hops.
    """
    rng = np.random.default_rng(seed)
    where = np.c_[mesh.x, mesh.y].copy()
    moving = rng.random(mesh.count) < MOVING_SHARE
    heading = rng.random(mesh.count) * 2 * np.pi
    frames = []
    for _ in range(minutes + 1):
        frames.append(where.copy())
        heading += rng.normal(0, 0.5, mesh.count)
        where[moving] += np.c_[np.cos(heading), np.sin(heading)][moving] * MOVING_M_PER_MIN
    hops = np.full(mesh.count, np.inf)
    hops[sources] = 0
    for where in reversed(frames):
        pairs = cKDTree(where).query_pairs(mesh.reach, output_type="ndarray")
        a, b = np.r_[pairs[:, 0], pairs[:, 1]], np.r_[pairs[:, 1], pairs[:, 0]]
        for _ in range(MESH_HOPS):
            offered = hops[b] + 1
            better = offered < hops[a]
            if not better.any():
                break
            np.minimum.at(hops, a[better], offered[better])
        hops[hops > MESH_HOPS - 1] = np.inf
    return np.isfinite(hops)


def timeline(mesh: Mesh, sources: np.ndarray, danger: np.ndarray) -> list[dict]:
    return [{"minutes": m, "share": round(float(carried(mesh, sources, m)[danger].mean()) * 100, 1)}
            for m in CARRY_MINUTES] if danger.any() else []


# ---------------------------------------------------------------------- satellite hand-off
def crc16(data: bytes) -> int:
    value = 0xFFFF
    for byte in data:
        value ^= byte << 8
        for _ in range(8):
            value = ((value << 1) ^ 0x1021 if value & 0x8000 else value << 1) & 0xFFFF
    return value


def pack(records: list[dict]) -> bytes:
    """A LoRa frame: count, 12 bytes per SOS, CRC-16. Four fit in 51 bytes."""
    body = bytes([len(records)])
    for r in records:
        body += struct.pack(">iiBBH", round(r["lat"] * 1e5), round(r["lon"] * 1e5),
                            NEEDS.index(r["need"]), min(r["people"], 255), min(int(r.get("waiting", 0)), 65535))
    return body + struct.pack(">H", crc16(body))


def unpack(frame: bytes) -> list[dict]:
    body, check = frame[:-2], struct.unpack(">H", frame[-2:])[0]
    if crc16(body) != check:
        raise ValueError("damaged frame")
    out = []
    for i in range(body[0]):
        lat, lon, need, people, waiting = struct.unpack_from(">iiBBH", body, 1 + 12 * i)
        out.append({"lat": lat / 1e5, "lon": lon / 1e5, "need": NEEDS[need], "people": people, "waiting": waiting})
    return out


def airtime_ms(size: int) -> float:
    """Time on air of a LoRa packet (Semtech SX127x formula)."""
    symbol = (2 ** LORA_SF) / LORA_BW * 1000
    bits = 8 * size - 4 * LORA_SF + 28 + 16
    payload = 8 + max(math.ceil(bits / (4 * LORA_SF)) * (LORA_CR + 4), 0)
    return round((LORA_PREAMBLE + 4.25 + payload) * symbol, 1)


def satellite(records: list[dict]) -> dict:
    per_frame = (LORA_MAX_BYTES - 3) // 12
    frames = [pack(records[i:i + per_frame]) for i in range(0, len(records), per_frame)]
    return {"frames": len(frames), "bytes": sum(map(len, frames)), "per_frame": per_frame,
            "airtime_ms": round(sum(airtime_ms(len(f)) for f in frames), 1),
            "hex": frames[0].hex(" ") if frames else "", "sf": LORA_SF, "khz": LORA_BW // 1000}


# ---------------------------------------------------------------------- rescue dispatch
def cases(city: City, sc: Scenario, rate: float, count: int = 24, seed: int = 11) -> list[dict]:
    """Synthetic SOS calls on streets that are flooded or about to be. No real people."""
    rng = np.random.default_rng(seed)
    cut_at = warnings(city, "resident")["cut_at"]
    pool = np.flatnonzero(city.flooded_nodes(sc) | (cut_at <= sc.water_level + rate * 2))
    if len(pool) == 0:
        return []
    # spread the calls: every neighbourhood in trouble is equally likely to phone in
    weight = 1.0 / np.bincount(city.node_place[pool], minlength=len(city.places))[city.node_place[pool]]
    nodes = rng.choice(pool, size=min(count, len(pool)), replace=False, p=weight / weight.sum())
    out = []
    for k, node in enumerate(nodes):
        need = NEEDS[int(rng.choice(3, p=[0.25, 0.5, 0.25]))]
        frail = bool(rng.random() < 0.3)
        deep_in = max((city.node_flood[node] + DEEP_WATER_M - sc.water_level) / rate * 60, 0)
        if need == "medical":
            deadline = min(max(deep_in, 30), 60)
        elif need == "evacuation":
            deadline = max(deep_in, 45 if frail else 90)
        else:
            deadline = 360
        out.append({"id": k + 1, "node": int(node), "lat": float(city.lat[node]), "lon": float(city.lon[node]),
                    "place": city.places[city.node_place[node]]["name"], "need": need,
                    "people": int(rng.integers(1, 7)), "frail": frail,
                    "received": round(float(rng.uniform(0, 20)), 1), "deadline": int(round(deadline)),
                    "depth": round(float(max(sc.water_level - city.node_flood[node], 0)), 1)})
    return out


def team_times(city: City, sc: Scenario, starts: np.ndarray) -> np.ndarray:
    """Minutes from each start to every junction: by road where open, by boat where not."""
    closed = city.closed_mask(sc)
    speed = np.where(closed, BOAT_KMH, TEAM_ROAD_KMH)
    minutes = city.length / (speed * 1000 / 60)
    order = np.argsort(minutes)
    u, v, w = city.u[order], city.v[order], np.maximum(minutes[order], 1e-4)
    src, dst, w = np.r_[u, v], np.r_[v, u], np.r_[w, w]
    keep = np.unique(src.astype(np.int64) * city.n + dst, return_index=True)[1]
    graph = csr_matrix((w[keep], (src[keep], dst[keep])), shape=(city.n, city.n))
    return dijkstra(graph, indices=starts)


def run_dispatch(calls: list[dict], between: np.ndarray, from_base: np.ndarray, strategy: str) -> dict:
    """Send TEAMS rescue teams to the calls in the order a strategy picks them."""
    weight = {"medical": 4.0, "evacuation": 2.0, "supplies": 1.0}
    free = [0.0] * TEAMS
    at: list[int | None] = [None] * TEAMS
    waiting = set(range(len(calls)))
    order = []
    while waiting:
        team = int(np.argmin(free))
        heard = [i for i in waiting if calls[i]["received"] <= free[team]]
        if not heard:
            free[team] = min(calls[i]["received"] for i in waiting)
            continue
        travel = {i: float(from_base[team][i] if at[team] is None else between[at[team]][i]) for i in heard}
        arrive = {i: free[team] + travel[i] for i in heard}
        if strategy == "first_come":
            pick = min(heard, key=lambda i: calls[i]["received"])
        elif strategy == "nearest":
            pick = min(heard, key=lambda i: travel[i])
        else:  # argus: of those still reachable in time, most urgent per minute of travel
            in_time = [i for i in heard if arrive[i] <= calls[i]["deadline"]]
            pool = in_time or heard
            pick = min(pool, key=lambda i: (travel[i] + 0.35 * max(calls[i]["deadline"] - arrive[i], 0))
                       / weight[calls[i]["need"]] ** 2)
        waiting.remove(pick)
        order.append({"id": calls[pick]["id"], "team": team + 1, "arrive": round(arrive[pick], 1),
                      "in_time": bool(arrive[pick] <= calls[pick]["deadline"])})
        free[team] = arrive[pick] + ON_SCENE_MIN
        at[team] = pick
    by_id = {c["id"]: c for c in calls}
    medical = [o for o in order if by_id[o["id"]]["need"] == "medical"]
    urgent = [o for o in order if by_id[o["id"]]["need"] != "supplies"]
    return {"order": order,
            "in_time": round(100 * sum(o["in_time"] for o in order) / max(len(order), 1), 1),
            "urgent_in_time": round(100 * sum(o["in_time"] for o in urgent) / max(len(urgent), 1), 1),
            "medical_in_time": round(100 * sum(o["in_time"] for o in medical) / len(medical), 1) if medical else None}


def dispatch(city: City, sc: Scenario, rate: float = 0.5, seed: int = 11) -> dict:
    calls = cases(city, sc, rate, seed=seed)
    if not calls:
        return {"calls": [], "plans": {}, "teams": TEAMS}
    wet = city.flooded_nodes(sc)
    hospitals = [f for f in city.facilities if f["kind"] == "hospital" and not wet[f["node"]]]
    # teams wait at open hospitals spread from west to east
    hospitals.sort(key=lambda f: f["lon"])
    bases = [hospitals[int(i)] for i in np.linspace(0, len(hospitals) - 1, TEAMS).round()]
    nodes = np.array([c["node"] for c in calls])
    from_base = team_times(city, sc, np.array([b["node"] for b in bases]))[:, nodes]
    between = team_times(city, sc, nodes)[:, nodes]
    plans = {name: run_dispatch(calls, between, from_base, name) for name in ("argus", "first_come", "nearest")}
    ordered = [dict(next(c for c in calls if c["id"] == o["id"]), waiting=o["arrive"]) for o in plans["argus"]["order"]]
    return {"calls": calls, "plans": plans, "teams": TEAMS,
            "bases": [{"name": b["name"], "lat": b["lat"], "lon": b["lon"]} for b in bases],
            "satellite": satellite(ordered)}
