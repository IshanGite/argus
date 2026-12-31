# ARGUS: when the flood takes the road

**INCURSION 2027 · SC-1 Resilient Urban Mobility**

**Try it now, nothing to install:** [public flood page](https://ishangite.github.io/argus/) ·
[city control room](https://ishangite.github.io/argus/control.html) (the first visit downloads Python to your browser;
allow about half a minute)

When a flood removes roads and bridges, can you still get to safe ground, and can your village still reach a
hospital? ARGUS answers both on an ordinary phone, in English or Nepali, **with no internet once the page has been
opened**.

![The public page at 08:55 on the day of the flood: move uphill now, with the walking route](docs/public-safe.png)

## The case: Nepal, 26 August 2026

A rock and ice avalanche near the China border sent a flood down the Trishuli valley on a morning without rain. The
monsoon warning system did not catch it in time. The river gauge at Syabrubesi stopped sending at 08:50, the official
mass text message went out at 09:15, and water reached Betrawati around 09:20. More than a thousand people died, and
at least 19 bridges and about 40 km of road were lost on the first day.
([Wikipedia](https://en.wikipedia.org/wiki/2026_Nepal_floods),
[AP / PBS](https://www.pbs.org/newshour/world/at-least-22-killed-and-hundreds-missing-after-avalanche-triggers-deadly-flash-floods-in-nepal),
[arXiv 2612.48382, preprint](https://arxiv.org/abs/2612.48382))

This replay is a model built from public data. It is **not** a live warning system and it is not a claim that anyone
would certainly have survived.

## What is different about the approach

1. **Silence is the alarm.** A gauge that goes quiet may have just been destroyed. ARGUS raises "get ready, confirm
   upstream" after a few silent minutes and does not wait for a high reading. In the replay that is 08:55, not 09:15.
   With two radios, a phone by the river sends "river OK" every minute and three minutes of nothing raises the alarm.
2. **The whole warning is five digits.** Time, origin and size of the flood, plus a check digit. Each phone turns the
   same five digits into its *own* directions, offline. The check digit (Damm) catches every single wrong digit and
   every swapped neighbouring pair.
3. **It travels when the network does not.** The digits can be shouted, read on radio, sent in one SMS or link, played
   as tones that another phone hears, or passed over a Meshtastic LoRa radio. A printed village card covers people with
   no phone. A shared link also carries the date: an old warning is shown as old, with no siren and no countdown.
4. **Walking advice, not just a siren.** Where to go, how far, how much climb, how long, never over a bridge.
5. **Repair for people, not for proximity.** After the flood, repair crews get the order that reconnects the most
   villages to a hospital for the least work. People on the ground report a road with six digits.
6. **Prepare before the next one.** Short footpaths worth surveying and places for loudspeakers, ranked by how many
   spots in the water's path they help.
7. **Built for the public first.** One screen answers one question. A city control room for planners sits behind it.

| What happened | After the flood |
| --- | --- |
| ![Timeline and comparison](docs/public-story.png) | ![Villages reconnected by the repair order](docs/public-after.png) |

## Built on ARGUS: cameras and mesh

ARGUS began as a camera safety system: detectors, a local vision model, an event log and alerts over a Bitchat mesh to
an Android app (see the [main README](../../README.md)). The flood planner uses those pieces:

```text
camera -> detectors (../ai-surveillance) -> events.db -> cameras.py -> flood planner -> Bitchat mesh -> Android app
```

| The camera pipeline reports | In a flood, the planner |
| --- | --- |
| A fire alarm | Closes the nearest road and routes around it, until someone checks |
| Smoke | Flags the place for a person to check. No road is closed |
| A fall | Asks for help, with the time to the nearest hospital or "send a boat" |
| People gathered and waiting | Says how many, and whether they can reach care now and after the recovery plan |
| A fight or violence | Sends responders a message to keep people off the street. No road is closed and no route changes |
| (no flood detector exists) | Water comes from a photo read by a local vision model (`--frame`), or is simulated |
| Phone use, smoking, an object left behind | Ignores it |

Only the kind of event, the head count, the camera and the time are sent. Rows about identities, phones or objects are
never selected from the event log, and the others are cut down to a head count, so no names, faces or track ids reach
the planner or the mesh. Every message is marked **unconfirmed** and carries the time seen. Only events from the last
ten minutes are sent, and the same kind from the same camera at most once in ten minutes.

```bash
python cameras.py --db ../ai-surveillance/data/events.db --camera cam_01 --lat 18.5347 --lon 73.8597 --level 8 --follow
python cameras.py --frame photo.jpg --camera cam_02 --lat 18.5004 --lon 73.8508 --level 8
```

**What has been tested:** the original gathering detector writing through the original event logger into this adapter,
and a camera alert sent by the original Bitchat client to a stand-in for the Android app's API. **What has not:** the
full video pipeline on a live camera (it needs its model weights and a camera) and a real phone. The control room's
"Replay camera alerts" button plays four simulated detections at real Pune locations.

## Run it

Python 3.11 or newer. All map data is committed, so it runs offline.

```bash
python -m venv .venv
.venv/bin/pip install -r src/resilience/requirements.txt
.venv/bin/python src/resilience/server.py
```

* Public flood page (Nepal): http://127.0.0.1:8800
* City control room (Pune): http://127.0.0.1:8800/control.html

The public page is plain static files (`static/index.html`, `flood.js`, `flood.css`, `data/`). It needs no server
logic and can be hosted on any static host.

The control room can run without a server too. `python src/resilience/build_site.py` writes a static copy to `_site/`
in which the same Python planner runs inside the browser ([Pyodide](https://pyodide.org), loaded from the jsDelivr
CDN). That is what the public link above serves. Open a locally served control room with `?browser` to try it. Photo
reading and mesh alerts need the local server.

Optional, for reading field photos in the control room: install [Ollama](https://ollama.com) and run
`ollama pull qwen2.5vl:3b`. Without it, reports are classified from the typed note with keyword rules, and the app
says so. Optional, for mesh alerts: set `BITCHAT_IP` to a phone running the ARGUS Bitchat app.

Tests: `.venv/bin/python -m pytest src/resilience/tests`

### Another city

The control room is not tied to Pune. From `src/resilience`, with a bounding box inside one 1-degree elevation tile:

```bash
ARGUS_BBOX="south,west,north,east" ARGUS_RAW=raw-mycity python fetch_data.py
ARGUS_BBOX="south,west,north,east" ARGUS_RAW=raw-mycity python build_snapshot.py --name mycity
ARGUS_SNAPSHOT=snapshot/mycity.json.gz python server.py
```

`build_snapshot.py` also takes `--gtfs feed.zip` for bus and metro routes, and `--destinations list.csv` (or GeoJSON)
with `name,kind,lat,lon` to replace OpenStreetMap's hospitals, schools or markets. **Only Pune has been tested.** The
list of well-known hospitals used to filter OpenStreetMap clinics is Pune's, so elsewhere supply your own list.
A failure scenario (river rise, closed points, road or bridge names, suspended routes) can be loaded into the control
room from a small JSON file: see [static/scenario-example.json](static/scenario-example.json).

Rebuild the data from source: `fetch_data.py` then `build_snapshot.py` (Pune); `fetch_valley.py` then
`build_valley.py` (Trishuli valley).

## How it meets SC-1

| SC-1 asks for | Nepal public page | Pune control room |
| --- | --- | --- |
| Simulate several infrastructure failures on a map | 26 August replay: roads and 12 bridges lost as the wave moves; smaller and bigger floods | River-rise slider, damage any road, fail 3 key bridges, suspend metro or bus, load a scenario file |
| Affected neighbourhoods and unreachable essential places | Spots in the water's path, villages cut from hospitals, schools, police and health posts off the road | Areas hit and under water; unreachable hospitals, schools and markets |
| Connectivity and accessibility before and after recovery | Before, after the flood, after repair, against simple repair orders | Before, after, and the same budget spent by other strategies |
| Critical infrastructure | Stretches and bridges to strengthen before the next monsoon | Ranked bridges and roads to strengthen |
| Restore or maintain mobility | Walking escape routes, repair order, missing footpaths, loudspeaker sites | Repairs, medical camps, shuttles and boats under a crew budget |
| Finding out what failed | Road reports passed between phones | Camera events and field photos close roads and ask for rescue |
| Multimodal | Walking, road vehicles, walk-then-ride across a break | Walk, bus, metro, shuttle, boat |
| Crowding | | Hospitals and bridges that take on extra traffic (share of street corners, not passengers) |
| Accessibility and women's safety (bonus) | English and Nepali, read-aloud, slower walking for older people and people carrying someone, one-tap call and SMS | Reduced-mobility profile; night profile that prefers main roads and streets mapped as lit |
| What-if severity (bonus) | Three flood sizes | 0 to 12 m river rise |

The four measures SC-1 names:

| Measure | Where to see it |
| --- | --- |
| Share of locations still connected to essential facilities | Control room, "Before and after": streets reaching a hospital, school and market |
| Number of isolated neighbourhoods | "Other areas cut off" (dry but unable to reach a hospital) and "areas under water" (boats needed), both in "Before and after" |
| Average travel time before and after | "Minutes to hospital, slowed streets" |
| Improvement in network connectivity | "City joined by road or boat", for example 57.1% to 91.8% at +11 m in central Pune |

What it does **not** do: step-free routes. The map extract has no footpaths or steps, and most Pune streets carry no
lighting information in OpenStreetMap, so we do not claim either.

## Results

All numbers below are model results from the committed data.

### Warning time, Trishuli valley

"Could walk out" means a mapped spot in the water's path reaches ground 10 m above the wave before the wave
arrives, starting 5 minutes after the warning. The baseline is the 09:15 mass text message.

| | Official text, 09:15 | ARGUS alarm, 08:55 |
| --- | --- | --- |
| Time available at Betrawati | 5 min | 25 min |
| Could walk out, 379 mapped spots | 52% (197) | 87% (329) |
| Smaller flood (60%) | 53% | 94% |
| Bigger flood (140%) | 52% | 83% |

### Recovery, Trishuli valley

27 mapped settlements could drive to a hospital or clinic before the flood. 5 lose it. Each repair order gets the same
1500 m of road work (a new bridge counts five times its length; the crew budget is our assumption).

| | Before | After, no repair | Baseline: nearest first | **ARGUS order** |
| --- | --- | --- | --- | --- |
| Villages that can drive to a hospital | 27 | 22 | 22 | **25** |
| Villages where people must walk across a break | 0 | 4 | 4 | **1** |
| Average minutes to hospital | 17 | 20 | 20 | **17** |
| Schools, police and health posts off the road | 0 | 8 | 8 | **4** |

"Nearest first" restores nothing here. The stronger simple rule, shortest jobs first, keeps 23 villages against 25.

### Recovery, central Pune (crew budget 60)

The figures the control room shows for its two presets; the +11 m preset also suspends the metro. "Slowed streets" are
the junctions that can still reach a hospital in the flood but take at least a minute longer. Cut-off junctions are
counted in their own column, and every row times the same set.

| River rise | | Dry streets reaching a hospital | Junctions with no way to hospital | Areas badly affected | Minutes to hospital, slowed streets |
| --- | --- | --- | --- | --- | --- |
| +8 m | no recovery | 98.7% | 644 | 7 | 22.3 |
| +8 m | shortest road first | 98.8% | 634 | 7 | |
| +8 m | road repairs only | 98.9% | 554 | 7 | |
| +8 m | biggest group first | 99.4% | 324 | 4 | |
| +8 m | **ARGUS** | **99.4%** | **299** | **4** | **16.4** |
| +11 m, no metro | no recovery | 98.4% | 786 | 11 | 29.3 |
| +11 m, no metro | shortest road first | 98.4% | 781 | 10 | |
| +11 m, no metro | road repairs only | 98.9% | 553 | 10 | |
| +11 m, no metro | biggest group first | 99.1% | **435** | 9 | |
| +11 m, no metro | **ARGUS** | **98.9%** | 550 | **8** | **19.6** |

On a normal day the same streets are 16.3 minutes (+8 m) and 21.2 minutes (+11 m, no metro) from hospital. Against "biggest group
first" these two scenarios are mixed: ARGUS does slightly better at +8 m and leaves more junctions stranded at +11 m,
which is why the test below runs 200 floods. No neighbourhood is dry and cut off in either scenario; 2 are under water
at +8 m and 3 at +11 m, which no repair can fix. They need boats.

### 200 random floods, central Pune (crew budget 60)

Named scenarios can be picked to flatter a method, so `benchmark.py` scores every strategy on 200 random floods
(river rise 4 to 11 m, up to six extra broken roads, sometimes no metro, three traveller profiles). A *stranded*
street is dry, but the flood leaves it with no way to hospital or 5 or more minutes slower than on a normal day.

| Strategy | Stranded streets restored | Areas affected (mean) | Minutes to hospital from stranded streets |
| --- | --- | --- | --- |
| no recovery | 0% | 7.78 | 41.3 |
| random repairs | 0.8% | 7.72 | 41.0 |
| shortest road first | 1.7% | 7.61 | 40.6 |
| ARGUS, road repairs only | 3.6% | 7.64 | 39.7 |
| biggest group first (same tools as ARGUS) | 57.5% | 5.09 | 26.9 |
| **ARGUS, repairs + medical camps + shuttles + boats** | **69.7%** | **4.45** | **25.8** |

The fair rival is "biggest group first": the same repairs, camps, shuttles and boats, always helping the largest group
first. ARGUS, which takes the most access per crew unit, restored more stranded streets in 135 of the 200 floods, the
same in 5 and fewer in 60. It beat the other four in all 200. Its advantage is largest when crews are scarce (over 40
floods):

| Crew budget | 20 | 40 | 60 | 100 | 150 |
| --- | --- | --- | --- | --- | --- |
| shortest road first | 1.6% | 1.8% | 2.1% | 3.6% | 7.1% |
| biggest group first | 12.1% | 36.8% | 57.9% | 72.1% | 72.5% |
| **ARGUS** | **48.8%** | **63.6%** | **69.2%** | **72.2%** | **72.3%** |

**Read this honestly:** most of the gain comes from *choosing what kind of help to send*. With road repairs alone the
planner restores 3.6%. With plenty of crews, the simpler "biggest group first" rule does as well. Times are capped at
60 minutes and the cost of each action is our assumption. Run it with `python src/resilience/benchmark.py`; results are
in [snapshot/benchmark.json](snapshot/benchmark.json).

## How it works

* **Terrain.** SRTM 30 m heights. In Nepal, a place is in the water's path if its height above the nearest river
  point (within 0.6 km) is less than the wave height there. In Pune, water spreads from the river into connected
  ground (priority flood).
* **Nepal wave.** Arrival times are interpolated from the reported times (release 08:37, Syabrubesi 08:50, Betrawati
  09:20, Galchhi 10:28). Wave height is an assumption falling from 45 m in the upper gorge to 13 m at Betrawati and
  9 m at the bottom.
* **Walking.** Tobler's hiking function on the OpenStreetMap paths, bridges excluded. It runs in the browser.
* **Repair order.** Repeatedly take the whole repair route that brings back the most villages per metre of work.
* **Missing paths and loudspeakers.** Try each short new link (up to 250 m, not too steep) or speaker site and keep
  the one that helps the most spots, one at a time. Candidates for a survey on foot, not designs.
* **Radio and sound.** A hand-written subset of the Meshtastic protocol over Web Bluetooth; the five digits as audio
  tones with the Web Audio API.
* **City travel.** Dijkstra shortest times over walking, bus and metro links; emergency vehicles drive on open roads.
* **Offline.** A service worker caches the page and its data.

The control room also carries earlier ARGUS features, all simulated: warning lead time per neighbourhood, message
spread over a phone mesh, SOS with rescue team dispatch, compact LoRa frames for a satellite hand-off (no radio
hardware), alerts in several languages and photo reports read by a vision model.

## Data sources and licences

| Data | Source | Licence |
| --- | --- | --- |
| Roads, paths, bridges, hospitals, clinics, schools, settlements, rivers, bus and metro routes | [OpenStreetMap](https://www.openstreetmap.org/copyright) via the Overpass API | ODbL 1.0, © OpenStreetMap contributors |
| Elevation, tiles N18E073, N27E085, N28E085 | SRTM via [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) | Public domain (NASA / USGS) |
| Times and reported damage of the 26 August 2026 flood | The sources linked above | Cited facts |
| Pune flood scenarios, mesh phone positions, shelters | Made by us | Synthetic |
| Optional: your own GTFS feed or destination list | Supplied by the user | Check the feed's licence |

No road snapshot, destination list or failure set from the organisers was used: the network is from OpenStreetMap and
the flood scenarios are ours. There is no official GTFS feed in the data; bus and metro routes are the ones mapped in
OpenStreetMap, without timetables. `--gtfs` loads a feed, and has not been tried on a real one.

`snapshot/pune.json.gz` and `static/data/valley.json` are derived from OpenStreetMap and are also under the ODbL.
No real personal data is used.

## Assumptions

* People start walking 5 minutes after they hear a warning. "Safe" means 10 m above the wave, because the height data
  is only good to about that.
* Walking in Pune is 4.8 km/h, or 2.8 km/h with reduced mobility. Bus 18 km/h with a 6 minute wait, metro 33 km/h
  with 4, shuttle 20 km/h with 5.
* In Pune, reopening 100 m of shallow flooded road costs 1 crew unit, more when deeper; a medical camp costs 5; a
  shuttle costs 2 plus 0.5 per km; a boat team costs 4 plus 0.5 per 100 m of crossing. Bridge deck clearance is 10 m on major roads, 8 m otherwise.

## Limitations

* A prototype. **Do not use it for real evacuation decisions.**
* The Nepal wave is fitted to one event's reported times, so the replay is not an independent test of the model. It
  uses terrain height, not hydraulics.
* The model loses 12 bridges and 23 km of road against reports of at least 19 and about 40 km, so it is likely to
  understate the damage.
* A silent gauge can also be a fault. The alarm should ask people to get ready and confirm upstream. False alarm rate
  is not measured. ARGUS has no live feed from any river gauge; the alarm on the page is a replay or a practice.
* The radio link has been tested against a simulated radio only, not real hardware. Range depends on line of sight.
* Proposed footpaths and loudspeaker sites come from 30 m heights, which cannot see cliffs or buildings.
* The 09:15 text was not the only warning that day; some people heard earlier by phone. The baseline does not count
  those.
* 26 of the 379 spots in the water's path have no mapped path out. The 30 m heights show no mapped flooding at
  Syabrubesi, which is wrong in such a narrow gorge. OpenStreetMap is incomplete in places.
* Spots are mapped path points, not a count of people.
* The five-digit code is not signed: a false code would be believed. It should only be issued on trusted channels.
* City travel times have no congestion, and crowding is counted in junctions, not people. The night profile is a
  lighting proxy, not a measure of safety: 96.9% of street length has no lighting tag in OpenStreetMap.
* Another city can be built but only Pune has been tested.
* The vision model can be wrong; a person should check a report before a road is closed.
* Camera detectors can be wrong too, and a flooded street may lose power and network before its camera reports. Their
  alerts are unconfirmed, and there is no flood detector among them. The camera replay is simulated; no cameras are
  installed.
* The Nepali text has not been checked by a native speaker.

## External tools and libraries

NumPy and SciPy (BSD), Requests (Apache 2.0), pytest (MIT). Optional: Ollama (MIT) with Qwen2.5-VL 3B (check the
model's licence terms before wider use). Hosted build only: Pyodide 314.0.8 (MPL 2.0) with its NumPy and SciPy,
from the jsDelivr CDN, and GitHub Pages. Browser features: service worker, Web Bluetooth, Web Audio and speech
synthesis. The radio link follows the [Meshtastic protobuf definitions](https://github.com/meshtastic/protobufs)
with our own small encoder; no Meshtastic code is included. Maps are drawn with plain canvas:
no tile server and no JavaScript library. Mesh alerts use the ARGUS Bitchat client in this repository.

AI coding assistance was used to build this prototype.
