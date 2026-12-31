"""Engine checks on a tiny hand-made town split by a river.

    hospital - 0 - 1 ==bridge== 2 - 3 - 4     (nodes about 200 m apart)
                   \\___ low causeway ___/
"""
import gzip
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from engine import City, Plan, Scenario  # noqa: E402


@pytest.fixture()
def city(tmp_path):
    nodes_x = [0, 200, 400, 600, 800]
    mx, my = 105_000.0, 110_540.0
    lat = [18.5] * 5
    lon = [73.8 + x / mx for x in nodes_x]
    # u, v, length, class, name, bridge flag
    edges = [(0, 1, 200, "residential", "West Road", 0),
             (1, 2, 200, "primary", "River Bridge", 1),
             (2, 3, 200, "residential", "East Road", 0),
             (3, 4, 200, "residential", "East Road", 0),
             (1, 2, 260, "residential", "Old Causeway", 2)]
    snapshot = {
        "bbox": [18.49, 73.79, 18.51, 73.82],
        "nodes": {"lat": lat, "lon": lon, "flood": [20, 0, 0, 20, 20]},
        "edges": {k: [e[i] for e in edges] for i, k in enumerate(["u", "v", "m", "cls", "name", "bridge"])}
        | {"lit": [0] * len(edges)},
        "facilities": [{"kind": "hospital", "name": "West Hospital", "node": 0, "lat": lat[0], "lon": lon[0]}],
        "places": [{"name": "West Bank", "lat": 18.5, "lon": lon[0]}, {"name": "East Bank", "lat": 18.5, "lon": lon[4]}],
        "routes": [],
        "rivers": [],
        "grid": {"mx": mx, "my": my, "lat0": 18.5, "lon0": 73.8},
    }
    path = tmp_path / "town.json.gz"
    with gzip.open(path, "wt") as handle:
        json.dump(snapshot, handle)
    return City(path)


def closed_names(city, level):
    return sorted({city.name[e] for e in city.closed_mask(Scenario(level)).nonzero()[0]})


def test_causeway_closes_before_the_bridge(city):
    assert closed_names(city, 0) == []
    assert "Old Causeway" not in closed_names(city, 1)
    assert "Old Causeway" in closed_names(city, 2)
    assert "River Bridge" not in closed_names(city, 2)
    assert "River Bridge" not in closed_names(city, 9)
    assert "River Bridge" in closed_names(city, 11)


def test_losing_the_crossing_cuts_off_the_east_bank(city):
    before = city.assess(Scenario(0))["metrics"]
    after = city.assess(Scenario(11))["metrics"]
    assert before["connected"]["hospital"] == 100
    # nodes 1 and 2 are under water, 3 and 4 are stranded
    assert after["connected"]["hospital"] == 20
    assert after["cut_off_junctions"] == 4


def test_damaged_road_and_reopening_it(city):
    bridge_and_causeway = {1, 4}
    broken = Scenario(0, closed_edges=bridge_and_causeway)
    assert city.assess(broken)["metrics"]["connected"]["hospital"] == 40
    fixed = city.assess(broken, Plan(opened={1}))["metrics"]
    assert fixed["connected"]["hospital"] == 100


def test_recovery_reconnects_within_budget(city):
    broken = Scenario(0, closed_edges={1, 4})
    result = city.recover(broken, budget=10)
    assert result["spent"] <= 10
    assert result["actions"], "a plan should be proposed"
    after = city.assess(broken, result["plan"])["metrics"]
    assert after["connected"]["hospital"] == 100


def test_route_is_blocked_then_restored(city):
    broken = Scenario(0, closed_edges={1, 4})
    lat, lon = city.point(4)
    assert city.route(Scenario(0), lat, lon)["reachable"]
    assert not city.route(broken, lat, lon)["reachable"]
    assert city.route(broken, lat, lon, Plan(opened={4}))["reachable"]


def test_critical_links_name_the_crossing(city):
    ranked = city.critical_links(Scenario(0, closed_edges={1, 4}))
    assert ranked and ranked[0]["name"] in {"River Bridge", "Old Causeway"}
