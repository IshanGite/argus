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
   upstream" after five silent minutes and does not wait for a high reading. In the replay that is 08:55, not 09:15.
2. **The whole warning is five digits.** Time, origin and size of the flood, plus a check digit. It can be shouted,
   read on radio or sent in one SMS. Each phone turns the same five digits into its *own* directions, offline. The
   check digit (Damm) catches every single wrong digit and every swapped neighbouring pair.
3. **Walking advice, not just a siren.** Where to go, how far, how much climb, how long, never over a bridge.
4. **Repair for people, not for proximity.** After the flood, repair crews get the order that reconnects the most
   villages to a hospital for the least work.
5. **Built for the public first.** One screen answers one question. A city control room for planners sits behind it.

| What happened | After the flood |
| --- | --- |
| ![Timeline and comparison](docs/public-story.png) | ![Villages reconnected by the repair order](docs/public-after.png) |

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

Rebuild the data from source: `fetch_data.py` then `build_snapshot.py` (Pune); `fetch_valley.py` then
`build_valley.py` (Trishuli valley).

## How it meets SC-1

| SC-1 asks for | Nepal public page | Pune control room |
| --- | --- | --- |
| Simulate several infrastructure failures on a map | 26 August replay: roads and 12 bridges lost as the wave moves; smaller and bigger floods | River-rise slider, damage any road, suspend metro or bus |
| Affected neighbourhoods and unreachable essential places | Spots in the water's path, villages cut from hospitals | Cut-off areas; unreachable hospitals, schools and markets |
| Connectivity and travel accessibility before and after recovery | Villages with a road to care: before, after the flood, after repair | Share reaching a hospital, minutes to hospital, areas affected |
| Identify critical links | The repair order, stretch by stretch | Ranked bridges and roads to strengthen |
| Restore or maintain mobility | Walking escape routes; repair order | Repairs, medical camps and shuttles under a crew budget |
| Multimodal | Walking and road vehicles | Walk, bus, metro, shuttle |
| Accessibility and women's safety (bonus) | English and Nepali, read-aloud, one-tap call and SMS | Reduced-mobility and night (unlit street) profiles |
| What-if severity (bonus) | Three flood sizes | 0 to 12 m river rise |

## Results

### Warning time, Trishuli valley (model)

"Could walk out" means a mapped spot in the water's path reaches ground 10 m above the wave before the wave
arrives, starting 5 minutes after the warning. The baseline is the 09:15 mass text message.

| | Official text, 09:15 | ARGUS alarm, 08:55 |
| --- | --- | --- |
| Time available at Betrawati | 5 min | 25 min |
| Could walk out, 376 mapped spots | 52% (197) | 87% (326) |
| Smaller flood (60%) | 53% | 94% |
| Bigger flood (140%) | 52% | 83% |

### Recovery, Trishuli valley (model)

27 mapped settlements had a road to a hospital or clinic before the flood. 5 lose it. Each order gets the same
amount of repair work (a new bridge counts five times a road).

| Repair order | Villages with a road to care |
| --- | --- |
| Before the flood | 27 |
| After the flood, no repair | 22 |
| Baseline: nearest first, working up from the Kathmandu side | 22 |
| Baseline: cheapest jobs first | 23 |
| **ARGUS** | **26** |

### Recovery, central Pune (model, crew budget 60)

| River rise | | Reach a hospital | Areas affected | Minutes to hospital |
| --- | --- | --- | --- | --- |
| +8 m | no recovery | 95.4% | 7 | 16.2 |
| +8 m | shortest road first | 95.6% | 7 | 16.2 |
| +8 m | **ARGUS** | **96.0%** | **4** | **15.9** |
| +11 m | no recovery | 91.5% | 11 | 16.3 |
| +11 m | shortest road first | 91.6% | 10 | 16.3 |
| +11 m | **ARGUS** | **92.1%** | **8** | **15.7** |

The gain in Pune is modest: a city has detours, and much of the lost access is on streets that are under water,
which no repair crew can fix. "Isolated neighbourhoods" (most junctions with no route at all) does not change at this
budget: 2 at +8 m and 3 at +11 m.

### 200 random floods, central Pune (crew budget 60)

Named scenarios can be picked to flatter a method, so `benchmark.py` scores every strategy on 200 random floods
(river rise 4 to 11 m, up to six extra broken roads, sometimes no metro, three traveller profiles). A *stranded*
street is dry, but the flood leaves it with no way to hospital or 5 or more minutes slower than on a normal day.

| Strategy | Stranded streets restored | Areas affected (mean) | Minutes to hospital from stranded streets |
| --- | --- | --- | --- |
| no recovery | 0% | 7.76 | 41.3 |
| random repairs | 0.8% | 7.71 | 41.1 |
| shortest road first | 1.7% | 7.60 | 40.6 |
| ARGUS, road repairs only | 1.8% | 7.66 | 40.0 |
| **ARGUS, repairs + medical camps + shuttles** | **68.7%** | **4.45** | **25.9** |

ARGUS restored more stranded streets than each of the other four in all 200 floods. Over 40 floods the lead holds at
every budget tried: at 20 units it restores 50.5% against 1.6% for shortest road first, and at 150 units 68.2% against
7.1%.

**Read this honestly:** the gain comes from *choosing what kind of help to send*. With road repairs alone the planner
barely beats the simple rules (1.8% against 1.7%); medical camps and shuttles do the work, and the baselines are not
allowed to use them. Road-only repair also leaves slightly fewer isolated neighbourhoods (2.01 against 2.04). Times
are capped at 60 minutes, and the cost of each action is our assumption. Run it with
`python src/resilience/benchmark.py`; results are in [snapshot/benchmark.json](snapshot/benchmark.json).

## How it works

* **Terrain.** SRTM 30 m heights. In Nepal, a place is in the water's path if its height above the nearest river
  point (within 0.6 km) is less than the wave height there. In Pune, water spreads from the river into connected
  ground (priority flood).
* **Nepal wave.** Arrival times are interpolated from the reported times (release 08:37, Syabrubesi 08:50, Betrawati
  09:20, Galchhi 10:28). Wave height is an assumption falling from 45 m in the upper gorge to 13 m at Betrawati and
  9 m at the bottom.
* **Walking.** Tobler's hiking function on the OpenStreetMap paths, bridges excluded. It runs in the browser.
* **Repair order.** Repeatedly take the whole repair route that brings back the most villages per metre of work.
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

`snapshot/pune.json.gz` and `static/data/valley.json` are derived from OpenStreetMap and are also under the ODbL.
No real personal data is used.

## Assumptions

* People start walking 5 minutes after they hear a warning. "Safe" means 10 m above the wave, because the height data
  is only good to about that.
* Walking in Pune is 4.8 km/h, or 2.8 km/h with reduced mobility. Bus 18 km/h with a 6 minute wait, metro 33 km/h
  with 4, shuttle 20 km/h with 5.
* In Pune, reopening 100 m of shallow flooded road costs 1 crew unit, more when deeper; a medical camp costs 5; a
  shuttle costs 2 plus 0.5 per km. Bridge deck clearance is 10 m on major roads, 8 m otherwise.

## Limitations

* A prototype. **Do not use it for real evacuation decisions.**
* The Nepal wave is fitted to one event's reported times, so the replay is not an independent test of the model. It
  uses terrain height, not hydraulics.
* The model loses 12 bridges and 23 km of road against reports of at least 19 and about 40 km, so it is likely to
  understate the damage.
* A silent gauge can also be a fault. The alarm should ask people to get ready and confirm upstream. False alarm rate
  is not measured.
* The 09:15 text was not the only warning that day; some people heard earlier by phone. The baseline does not count
  those.
* 26 of the 376 spots in the water's path have no mapped path out. The 30 m heights show no mapped flooding at
  Syabrubesi, which is wrong in such a narrow gorge. OpenStreetMap is incomplete in places.
* Spots are mapped path points, not a count of people.
* The five-digit code is not signed: a false code would be believed. It should only be issued on trusted channels.
* City travel times have no congestion or crowding. The night profile is a lighting proxy, not a measure of safety.
* The vision model can be wrong; a person should check a report before a road is closed.
* The Nepali text has not been checked by a native speaker.

## External tools and libraries

NumPy and SciPy (BSD), Requests (Apache 2.0), pytest (MIT). Optional: Ollama (MIT) with Qwen2.5-VL 3B (check the
model's licence terms before wider use). Hosted build only: Pyodide 314.0.8 (MPL 2.0) with its NumPy and SciPy,
from the jsDelivr CDN, and GitHub Pages. Maps are drawn with plain canvas:
no tile server and no JavaScript library. Mesh alerts use the ARGUS Bitchat client in this repository.

AI coding assistance was used to build this prototype.
