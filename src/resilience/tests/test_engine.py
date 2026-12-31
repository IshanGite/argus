"""Engine checks on a tiny hand-made town split by a river.

    hospital - 0 - 1 ==bridge== 2 - 3 - 4     (nodes about 200 m apart)
                   \\___ low causeway ___/
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import pytest

import argus_bridge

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
    # nodes 1 and 2 are under water; of the three still dry, 3 and 4 are stranded
    assert after["connected"]["hospital"] == 33.3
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


@pytest.mark.parametrize("note, blocked, clear", [
    ("Road flooded, cannot pass", True, False),
    ("Bridge washed away, water has receded", True, False),
    ("रास्ता बंद है, पानी भरा है", True, False),
    ("पूल वाहून गेला", True, False),
    ("Road is not clear yet", True, False),
    ("Water receded, road open", False, True),
    ("रस्ता सुरू, पाणी ओसरले", False, True),
    ("Some water near the temple", False, False),
    ("please come", False, False),
])
def test_report_note_never_guesses_open(note, blocked, clear):
    found = argus_bridge.classify_text(note)
    assert (found["road_blocked"], found["clear"], found["review"]) == (blocked, clear, not blocked and not clear)


def test_boat_reaches_the_cut_off_bank(city):
    flood = Scenario(water_level=4)  # both crossings are under water
    before = city.assess(flood)["metrics"]
    after = city.assess(flood, Plan(boats=[{"a": 0, "b": 3, "m": 600}]))["metrics"]  # landings on dry ground
    assert after["network_connected"] > before["network_connected"]


def test_load_turns_names_into_segments(city):
    from server import App

    app = App.__new__(App)
    app.city = city
    loaded = app.load({"water_level": 2, "closed_names": ["river bridge"]})
    assert loaded == {"water_level": 2.0, "closed_edges": [1], "closed_routes": [], "profile": "resident"}
    with pytest.raises(ValueError):
        app.load({"closed_names": ["No Such Bridge"]})


def planner_inputs(city):
    from scipy.spatial import cKDTree

    pairs = np.c_[city.u, city.v]
    return city.x, city.y, pairs, city.length, cKDTree(np.c_[city.x, city.y])


def test_gtfs_feed_becomes_a_route(city, tmp_path, monkeypatch):
    import build_snapshot as build

    west, south, east, north = 73.79, 18.49, 73.82, 18.51
    for name, value in (("WEST", west), ("SOUTH", south), ("EAST", east), ("NORTH", north),
                        ("LAT0", city.lat0), ("LON0", city.lon0), ("MX", city.mx), ("MY", city.my)):
        monkeypatch.setattr(build, name, value)
    stops = "stop_id,stop_name,stop_lat,stop_lon\n" + "".join(
        f"s{i},Stop {i},{city.lat[i]},{city.lon[i]}\n" for i in (0, 2, 4))
    calls = "trip_id,arrival_time,departure_time,stop_id,stop_sequence\n" + "".join(
        f"t{k},07:{k}0:00,07:{k}0:00,s0,1\nt{k},07:{k}5:00,07:{k}5:00,s2,2\nt{k},07:{k}9:00,07:{k}9:00,s4,3\n"
        for k in range(4))
    (tmp_path / "stops.txt").write_text(stops)
    (tmp_path / "stop_times.txt").write_text(calls)
    (tmp_path / "trips.txt").write_text("route_id,trip_id\n" + "".join(f"r1,t{k}\n" for k in range(4)))
    (tmp_path / "routes.txt").write_text("route_id,route_short_name,route_type\nr1,7,3\n")
    [route] = build.gtfs_transit(tmp_path, *planner_inputs(city))
    assert (route["name"], route["mode"], route["stops"]) == ("7", "bus", [0, 2, 4])
    assert route["wait"] == 5  # a bus every 10 minutes
    assert all(hop["edges"] for hop in route["hops"])

    (tmp_path / "places.csv").write_text(
        f"name,kind,lat,lon\nEast Clinic,hospital,{city.lat[4]},{city.lon[4]}\nFar Away,hospital,18.6,73.9\n")
    found = build.load_destinations(tmp_path / "places.csv", planner_inputs(city)[-1])
    assert [(f["name"], f["node"]) for f in found] == [("East Clinic", 4)]


def test_stored_bridge_ranking_matches_a_fresh_one():
    pune = City()
    stored = pune.data.pop("critical")["resident"]
    assert json.loads(json.dumps(pune.critical_links(Scenario()))) == stored
