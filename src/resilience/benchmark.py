"""Does the plan actually help? Score every strategy on many random floods.

    python src/resilience/benchmark.py            # 200 floods, writes snapshot/benchmark.json

A street is "stranded" when it is dry but the flood leaves it with no way to hospital,
or 5 or more minutes slower than on a normal day. A street under water cannot be helped
by a repair crew, so it is counted separately and left to rescue teams.
"""
from __future__ import annotations

import argparse
import json
from multiprocessing import Pool
from pathlib import Path

import numpy as np

import engine

OUT = Path(__file__).parent / "snapshot" / "benchmark.json"
STRATEGIES = ("none", "random", "shortest", "roads", "biggest", "argus")   # argus stays last
BUDGET = 60.0
SWEEP = (20, 40, 60, 100, 150)
city = None


def init():
    global city
    city = engine.City()


def flood(seed: int) -> engine.Scenario:
    """A random flood: river height, a few extra broken roads, sometimes no metro."""
    rng = np.random.default_rng(seed)
    level = float(rng.integers(8, 23)) / 2                       # 4.0 to 11.0 m
    major = np.flatnonzero(np.isin(city.cls, list(engine.MAIN_ROADS)))
    broken = set()
    for e in rng.choice(major, size=int(rng.integers(0, 7)), replace=False):
        a = city.u[e]
        broken.update(city.edges_near(float(city.lat[a]), float(city.lon[a]), 90))
    metro = {r["name"] for r in city.routes if r["mode"] == "metro"} if rng.random() < 0.25 else set()
    profile = str(rng.choice(["resident", "reduced", "night"], p=[0.6, 0.2, 0.2]))
    return engine.Scenario(level, {int(e) for e in broken}, metro, profile)


def hospital_times(sc, plan=None):
    graph, _ = city.travel_graph(sc, plan)
    targets = np.unique(np.r_[city.fac_nodes["hospital"], np.array(plan.camps if plan else [], int)]).astype(int)
    return city.times_to(graph, targets, city.flooded_nodes(sc, plan))


def stranded_streets(sc):
    normal = city.normal_times(sc.profile)
    times = hospital_times(sc)
    hurt = ~np.isfinite(times) | (np.where(np.isfinite(times), times, 0) - np.where(np.isfinite(normal), normal, 0)
                                  >= engine.DELAY_MINUTES)
    return normal, times, hurt & ~city.flooded_nodes(sc) & np.isfinite(normal)


def score(sc, plan, normal, stranded):
    times = hospital_times(sc, plan)
    ok = np.isfinite(times)
    helped = ok & (np.where(ok, times, 0) - np.where(np.isfinite(normal), normal, 0) < engine.DELAY_MINUTES)
    m = city.assess(sc, plan, detail=False)
    capped = np.where(ok, np.minimum(times, engine.HORIZON), engine.HORIZON)
    return {
        "rescued": int((helped & stranded).sum()),
        "connected": m["connected"]["hospital"],
        "isolated": m["isolated"],
        "joined": m["network_connected"],
        "affected": m["affected"],
        "minutes": float(capped.mean()),
        "stranded_minutes": float(capped[stranded].mean()) if stranded.any() else 0.0,
    }


def plan_for(sc, strategy, budget, seed):
    if strategy == "none":
        return None
    if strategy == "random":
        return city.recover(sc, budget, "random", seed)["plan"]
    return city.recover(sc, budget, strategy)["plan"]


def one(seed: int) -> dict:
    sc = flood(seed)
    normal, _, stranded = stranded_streets(sc)
    return {"level": sc.water_level, "profile": sc.profile, "broken": len(sc.closed_edges),
            "stranded": int(stranded.sum()),
            **{s: score(sc, plan_for(sc, s, BUDGET, seed), normal, stranded) for s in STRATEGIES}}


def sweep(seed: int) -> dict:
    sc = flood(seed)
    normal, _, stranded = stranded_streets(sc)
    return {"stranded": int(stranded.sum()),
            **{s: [score(sc, plan_for(sc, s, b, seed), normal, stranded)["rescued"] for b in SWEEP]
               for s in ("shortest", "biggest", "argus")}}


def summarise(rows: list[dict], curve: list[dict]) -> dict:
    total = sum(r["stranded"] for r in rows)
    live = [r for r in rows if r["stranded"]]
    out = {}
    for s in STRATEGIES:
        out[s] = {k: round(float(np.mean([r[s][k] for r in rows])), 2)
                  for k in ("connected", "isolated", "affected", "minutes", "joined")}
        out[s]["stranded_minutes"] = round(float(np.mean([r[s]["stranded_minutes"] for r in live])), 1)
        out[s]["rescued_share"] = round(100 * sum(r[s]["rescued"] for r in rows) / total, 1)
    versus = {s: {"better": sum(r["argus"]["rescued"] > r[s]["rescued"] for r in live),
                  "equal": sum(r["argus"]["rescued"] == r[s]["rescued"] for r in live),
                  "worse": sum(r["argus"]["rescued"] < r[s]["rescued"] for r in live)}
              for s in STRATEGIES[:-1]}
    share = sum(r["stranded"] for r in curve)
    return {
        "floods": len(rows), "with_stranded": len(live), "budget": BUDGET, "stranded_streets": total,
        "strategies": out, "versus": versus,
        "sweep": {"budgets": list(SWEEP), "floods": len(curve),
                  **{s: [round(100 * sum(r[s][i] for r in curve) / share, 1) for i in range(len(SWEEP))]
                     for s in ("shortest", "biggest", "argus")}},
        "runs": [[r["level"], r["stranded"], r["argus"]["rescued"], r["shortest"]["rescued"]] for r in rows],
    }


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--floods", type=int, default=200)
    args.add_argument("--first-seed", type=int, default=1000)
    args.add_argument("--out", type=Path, default=OUT)
    opts = args.parse_args()
    seeds = range(opts.first_seed, opts.first_seed + opts.floods)
    with Pool(initializer=init) as pool:
        rows = pool.map(one, seeds, chunksize=1)
        curve = pool.map(sweep, seeds[:40], chunksize=1)
    result = summarise(rows, curve)
    opts.out.write_text(json.dumps(result, separators=(",", ":")))
    print(json.dumps({k: v for k, v in result.items() if k != "runs"}, indent=1))
