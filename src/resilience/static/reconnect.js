"use strict";
/* After the flood: can every village still reach a hospital? The same repair planner as build_valley.py, run on
   the phone, so that reports from the ground change the answer with no network.
   Uses the page's data (D, G), state and helpers from flood.js, which loads after this file. */

const Reconnect = (() => {
  const RIDE = 20;                                  // km/h on a road a vehicle can still reach
  const STATES = ["gone", "open", "hurt"];
  const COLUMNS = ["pBefore", "pFlood", "pNearest", "pArgus"];
  const OFF = 2, OFF_MAX = 1000;                    // km/h and longest stretch off the mapped paths

  const T = {
    en: {
      title: "Can every village still reach a hospital?",
      how: "Tap a village for its way to hospital. Tap a road to report what you see there.",
      who: "Who must travel", size: "Flood size",
      pBefore: "Before", pFlood: "Now", pNearest: "Repair nearest first", pArgus: "Repair ARGUS order",
      rRoad: "Villages that can drive to a hospital", rWalk: "Walk across the break, then ride", rNone: "Isolated: no mapped way through",
      rTime: (n) => `Average minutes to hospital (${n} villages)`, rPlaces: "Schools, police and health posts off the road",
      gain: (a, b, c, w) => `${a > Math.max(b, c)
        ? `With ${w} m of road work, ARGUS keeps <b>${a} villages</b> connected. Repairing nearest first keeps ${b}; doing the shortest jobs first keeps ${c}.`
        : `With ${w} m of road work, ARGUS keeps ${a} villages connected, nearest first ${b}, shortest jobs first ${c}: no clear winner here.`}
        <small>A new bridge counts as five times its length. The crew budget is our assumption.</small>`,
      need: "Villages that need help", allFine: "Every village can drive to a hospital in this view.",
      walkRide: (w, r) => r ? `walk ${w} min, then ride ${r} min` : `walk ${w} min`, none: "send rescue: no mapped path",
      drive: (m) => `drive ${m} min`,
      reports: "Reports from the ground", noReports: "None yet. A report is six digits that can be shouted, sent by radio or in one SMS.",
      gone: "Washed away", open: "Still open", hurt: "Someone hurt", near: (p) => `near ${p}`,
      drill: "Try it: three made-up reports", clear: "Remove all reports", remove: "Remove",
      weak: "Strengthen before the next monsoon", weakHow: "Each of these, lost on its own, leaves villages with no road to a hospital.",
      weakItem: (near, m, bridge, names) => `<b>${bridge ? "Bridge" : "Road"} near ${near}</b> (${m} m): cuts off ${names}`,
      atSize: ["floods even in a small flood", "flooded at the 26 August size", "floods only in a bigger flood", "above the modelled water"],
      transit: "A city with buses and metro? Open the city control room ↗",
      sheet: (p) => `Road ${p}`, sheetHow: "What do you see there?", sheetDone: "Pass these six digits on. Any phone with this page reads them.",
      byRadio: "Send by radio", share: "Share by SMS or app", done: "Done", sent: "Sent by radio.",
      got: (what, p) => `Report added: ${what.toLowerCase()} ${p}`, drillTag: "made-up",
      lRoad: "drives", lWalk: "walks, then rides", lNone: "isolated", lRebuilt: "rebuilt",
    },
    ne: {
      title: "के हरेक गाउँ अझै अस्पताल पुग्न सक्छ?",
      how: "अस्पताल जाने बाटो हेर्न गाउँ छुनुहोस्। देखेको कुरा खबर गर्न सडक छुनुहोस्।",
      who: "को जानुपर्छ", size: "बाढीको आकार",
      pBefore: "पहिले", pFlood: "अहिले", pNearest: "नजिकको पहिले बनाउँदा", pArgus: "ARGUS क्रममा बनाउँदा",
      rRoad: "गाडीमा अस्पताल पुग्न सक्ने गाउँ", rWalk: "भत्किएको ठाउँ हिँडेर तरी गाडी", rNone: "सम्पर्कविहीन: नक्सामा कुनै बाटो छैन",
      rTime: (n) => `अस्पताल पुग्न औसत मिनेट (${n} गाउँ)`, rPlaces: "सडकबाट टुटेका विद्यालय, प्रहरी र स्वास्थ्य चौकी",
      gain: (a, b, c, w) => `${a > Math.max(b, c)
        ? `${w} मिटर मर्मतमा ARGUS ले <b>${a} गाउँ</b> जोडिराख्छ। नजिकको पहिले बनाउँदा ${b}; साना काम पहिले गर्दा ${c}।`
        : `${w} मिटर मर्मतमा ARGUS ले ${a}, नजिकको पहिले ${b}, साना काम पहिले ${c} गाउँ जोड्छ।`}
        <small>नयाँ पुल लम्बाइको पाँच गुणा गनिन्छ। मर्मत क्षमता हाम्रो अनुमान हो।</small>`,
      need: "सहायता चाहिने गाउँ", allFine: "यस अवस्थामा हरेक गाउँ गाडीमा अस्पताल पुग्छ।",
      walkRide: (w, r) => r ? `${w} मिनेट हिँड्ने, अनि ${r} मिनेट गाडी` : `${w} मिनेट हिँड्ने`, none: "उद्धार पठाउनुहोस्: बाटो छैन",
      drive: (m) => `गाडीमा ${m} मिनेट`,
      reports: "गाउँबाट आएका खबर", noReports: "अहिलेसम्म छैन। एउटा खबर छ अंकको हुन्छ: कराएर, रेडियो वा एउटा SMS बाट पठाउन सकिन्छ।",
      gone: "बगायो", open: "अझै खुला", hurt: "घाइते छन्", near: (p) => `${p} नजिक`,
      drill: "परीक्षण: तीन काल्पनिक खबर", clear: "सबै खबर हटाउनुहोस्", remove: "हटाउनुहोस्",
      weak: "अर्को वर्षाअघि बलियो बनाउनुपर्ने", weakHow: "यीमध्ये एउटा मात्र गुम्दा पनि गाउँको अस्पताल जाने सडक टुट्छ।",
      weakItem: (near, m, bridge, names) => `<b>${near} नजिकको ${bridge ? "पुल" : "सडक"}</b> (${m} मि.): ${names} टुट्छ`,
      atSize: ["सानो बाढीमै डुब्छ", "२६ अगस्टजत्रो बाढीमा डुब्छ", "ठूलो बाढीमा मात्र डुब्छ", "अनुमानित पानीभन्दा माथि"],
      transit: "बस र मेट्रो भएको सहर? सहर नियन्त्रण कक्ष खोल्नुहोस् ↗",
      sheet: (p) => `${p}को सडक`, sheetHow: "त्यहाँ के देख्नुहुन्छ?", sheetDone: "यी छ अंक अरूलाई भन्नुहोस्। यो पेज भएको जुनसुकै फोनले पढ्छ।",
      byRadio: "रेडियोबाट पठाउनुहोस्", share: "SMS वा एपबाट पठाउनुहोस्", done: "भयो", sent: "रेडियोबाट पठाइयो।",
      got: (what, p) => `खबर थपियो: ${p} ${what}`, drillTag: "काल्पनिक",
      lRoad: "गाडीमा", lWalk: "हिँडेर अनि गाडी", lNone: "सम्पर्कविहीन", lRebuilt: "बनाइएको",
    },
  };
  const t = () => T[lang];

  let reports = [];                                 // {e: road edge, s: 0 gone | 1 open | 2 hurt, drill, mine, at}
  let selected = null;                              // the village whose journey is drawn
  const memo = new Map();

  /* ---- report codes: edge and state in five digits, then the same check digit as a warning ---- */
  const encodeReport = (e, s) => { const body = String(e * 3 + s).padStart(5, "0"); return body + check(body); };
  function decodeReport(code) {
    if (!/^\d{6}$/.test(code) || check(code) !== 0) return null;
    const value = +code.slice(0, 5), e = Math.floor(value / 3);
    return e < D.edges.u.length ? { e, s: value % 3 } : null;
  }

  /* ---- the planner ---- */
  const isRoad = (e) => D.edges.kind[e] === 2;
  const workOf = (e) => D.edges.m[e] * (D.edges.bridge[e] >= 0 ? 5 : 1);
  const sum = (list, f) => list.reduce((a, x) => a + f(x), 0);

  /* What is broken: the model's flood, corrected by what people on the ground saw. */
  function damage(size) {
    const cut = new Uint8Array(D.edges.u.length);
    for (let e = 0; e < cut.length; e++) if (lostAt(e, size)) cut[e] = 1;
    for (const r of reports) if (r.s === 0) cut[r.e] = 1; else if (r.s === 1 && (r.mine || r.drill)) cut[r.e] = 0;   // a stranger cannot declare a flooded road open
    return cut;
  }

  /* Every junction a vehicle from a hospital can still drive to. */
  function reach(cut) {
    const seen = new Uint8Array(G.n), queue = [...D.recovery.hospitals];
    queue.forEach((i) => { seen[i] = 1; });
    for (let q = 0; q < queue.length; q++)
      for (const [v, e] of G.next[queue[q]]) {
        if (seen[v] || cut[e] || !isRoad(e)) continue;
        seen[v] = 1; queue.push(v);
      }
    return seen;
  }
  const connected = (cut) => { const seen = reach(cut); return D.recovery.base.filter((i) => seen[i]).length; };

  /* Washed-out road joined into places a crew can work on. */
  function sites(cut) {
    const parent = new Map();
    const find = (x) => {
      if (!parent.has(x)) parent.set(x, x);
      while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); }
      return x;
    };
    const broken = [];
    for (let e = 0; e < cut.length; e++) if (cut[e] && isRoad(e)) { broken.push(e); parent.set(find(D.edges.u[e]), find(D.edges.v[e])); }
    const groups = new Map();
    for (const e of broken) {
      const key = find(D.edges.u[e]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(e);
    }
    return [...groups.values()];
  }

  const repaired = (cut, edges) => { const c = cut.slice(); for (const e of edges) c[e] = 0; return c; };

  /* Each step: the whole repair route that brings back the most villages per metre of work.
     Villages where someone is reported hurt are reached first, if the crew budget can still pay for their road. */
  function argusOrder(cut, all, urgent) {
    const siteOf = new Map();
    all.forEach((s, i) => s.forEach((e) => siteOf.set(e, i)));
    const state_ = cut.slice(), chosen = [];
    for (;;) {
      const seen = reach(state_), dist = new Map(), from = new Map(), heap = new Heap();
      for (let i = 0; i < G.n; i++) if (seen[i]) { dist.set(i, 0); heap.push(0, i); }
      while (heap.a.length) {
        const [d, u] = heap.pop();
        if (d > dist.get(u)) continue;
        for (const [v, e] of G.next[u]) {
          if (!isRoad(e)) continue;
          const next = d + (state_[e] ? workOf(e) : 0.001);
          if (next < (dist.get(v) ?? Infinity)) { dist.set(v, next); from.set(v, [u, e]); heap.push(next, v); }
        }
      }
      let waiting = D.recovery.base.filter((n) => !seen[n] && dist.has(n));
      if (!waiting.length) return chosen;
      const had = connected(state_), spent = sum(chosen, (s) => sum(all[s], workOf));
      let best = null;
      for (const target of new Set(waiting)) {
        const used = new Set();
        for (let x = target; from.has(x);) {
          const [u, e] = from.get(x);
          if (state_[e]) used.add(siteOf.get(e));
          x = u;
        }
        if (!used.size) continue;
        const trial = repaired(state_, [...used].flatMap((s) => all[s]));
        const gain = connected(trial) - had;
        const cost = sum([...used], (s) => sum(all[s], workOf)), value = gain / Math.max(cost, 1);
        const first = urgent.has(target) && spent + cost <= D.recovery.budget + 0.5;
        if (gain > 0 && (!best || first > best.first || (first === best.first && value > best.value))) best = { value, used, first };
      }
      if (!best) return chosen;
      for (const s of [...best.used].sort((a, b) => (dist.get(D.edges.u[all[a][0]]) ?? 0) - (dist.get(D.edges.u[all[b][0]]) ?? 0))) {
        for (const e of all[s]) state_[e] = 0;
        chosen.push(s);
      }
    }
  }

  /* Two simple rules a crew might follow without a planner: outwards from the hospitals (nearest damage
     first, measured along the road), and the shortest jobs first. */
  let roadDist = null;
  function outward(all) {
    if (!roadDist) {
      roadDist = new Float64Array(G.n).fill(Infinity);
      const heap = new Heap();
      for (const i of D.recovery.hospitals) { roadDist[i] = 0; heap.push(0, i); }
      while (heap.a.length) {
        const [d, u] = heap.pop();
        if (d > roadDist[u]) continue;
        for (const [v, e] of G.next[u])
          if (isRoad(e) && d + D.edges.m[e] < roadDist[v]) { roadDist[v] = d + D.edges.m[e]; heap.push(roadDist[v], v); }
      }
    }
    return byValue(all, (s) => Math.min(...s.map((e) => Math.min(roadDist[D.edges.u[e]], roadDist[D.edges.v[e]]))));
  }
  const byValue = (all, f) => all.map((s, i) => [f(s), i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

  /* The road work an order gets through before the crew budget is spent. */
  function spend(order, all) {
    let spent = 0;
    const edges = [];
    for (const s of order) {
      spent += sum(all[s], workOf);
      if (spent > D.recovery.budget + 0.5) break;
      edges.push(...all[s]);
    }
    return edges;
  }

  /* Quickest way to a hospital from everywhere: walk (Tobler) over whatever still stands, ride wherever a
     vehicle can drive up from a hospital. Searched outwards from the hospitals. */
  function journeys(cut, pace) {
    const seen = reach(cut), time = new Float64Array(G.n).fill(Infinity), next = new Int32Array(G.n).fill(-1);
    const heap = new Heap();
    for (const i of D.recovery.hospitals) { time[i] = 0; heap.push(0, i); }
    while (heap.a.length) {
      const [d, u] = heap.pop();
      if (d > time[u]) continue;
      for (const [v, e] of G.next[u]) {
        if (cut[e]) continue;
        const m = D.edges.m[e] || 1;
        let step;
        if (isRoad(e) && seen[u] && seen[v]) step = m / 1000 / RIDE * 60;
        else {
          const slope = Math.max(-0.7, Math.min(0.7, (G.z[u] - G.z[v]) / m));        // the person walks v -> u
          step = m / 1000 / (6 * Math.exp(-3.5 * Math.abs(slope + 0.05))) * 60 / pace;
        }
        if (d + step < time[v]) { time[v] = d + step; next[v] = u; heap.push(d + step, v); }
      }
    }
    return { seen, time, next, cut, pace };
  }

  /* Does a straight line between two junctions cross the river channel? */
  function acrossRiver(a, b) {
    const side = (py, px, qy, qx, ry, rx) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
    const [ay, ax, by, bx] = [G.lat[a], G.lon[a], G.lat[b], G.lon[b]];
    for (let i = 1; i < D.river.length; i++) {
      const [cy, cx] = D.river[i - 1], [dy, dx] = D.river[i];
      if (side(ay, ax, by, bx, cy, cx) !== side(ay, ax, by, bx, dy, dx)
        && side(cy, cx, dy, dx, ay, ax) !== side(cy, cx, dy, dx, by, bx)) return true;
    }
    return false;
  }

  /* One village's way to hospital, split into minutes walked and ridden. Where water has covered every mapped
     path out, it first cuts across open ground (slowly, never over the river) to the nearest path that works. */
  function way(j, start) {
    let from = start, off = 0;
    if (!isFinite(j.time[start])) {
      let best = OFF_MAX;
      for (let i = 0; i < G.n; i++) {
        if (!isFinite(j.time[i])) continue;
        const d = metres(G.lat[start], G.lon[start], G.lat[i], G.lon[i]);
        if (d < best && !acrossRiver(start, i)) { best = d; from = i; }
      }
      if (from === start) return null;
      off = best;
    }
    const offMinutes = off / 1000 / OFF * 60 / j.pace;
    const legs = from === start ? [] : [[start, from, false]];
    let walk = offMinutes, ride = 0;
    for (let a = from; j.next[a] >= 0; a = j.next[a]) {
      const b = j.next[a], riding = !!(j.seen[a] && j.seen[b]) && G.next[a].some(([v, e]) => v === b && !j.cut[e] && isRoad(e));
      const minutes = j.time[a] - j.time[b];
      riding ? (ride += minutes) : (walk += minutes);
      legs.push([a, b, riding]);
    }
    return { legs, off: Math.round(off), walk: Math.round(walk), ride: Math.round(ride), minutes: j.time[from] + offMinutes };
  }

  const villageAt = (node) => D.places.find((p) => p.kind === "village" && p.node === node);
  const nameOf = (p) => (lang === "ne" && p.ne) || p.name;
  const named = (node) => { const p = villageAt(node); return p ? nameOf(p) : nameNear(node); };
  const distanceTo = (node, e) => metres(G.lat[node], G.lon[node], (G.lat[D.edges.u[e]] + G.lat[D.edges.v[e]]) / 2, (G.lon[D.edges.u[e]] + G.lon[D.edges.v[e]]) / 2);
  const urgentVillages = () => new Set(reports.filter((r) => r.s === 2).map((r) =>
    D.recovery.base.reduce((best, n) => (distanceTo(n, r.e) < distanceTo(best, r.e) ? n : best))));

  const key = () => `${state.size}|${reports.map((r) => `${r.e}.${r.s}`).join(",")}`;

  /* The four views side by side. */
  function compare() {
    const id = `${key()}|${state.pace}`;
    if (memo.has(id)) return memo.get(id);
    const cut = damage(state.size), all = sites(cut), urgent = urgentVillages();
    const plans = { pBefore: [], pFlood: [], pNearest: spend(outward(all), all), pArgus: spend(argusOrder(cut, all, urgent), all) };
    const views = {};
    for (const c of COLUMNS) {
      const broken = c === "pBefore" ? new Uint8Array(cut.length) : repaired(cut, plans[c]);
      views[c] = { ...journeys(broken, state.pace), rebuilt: new Set(plans[c]) };
    }
    const base = D.recovery.base, before = views.pBefore.seen;
    for (const c of COLUMNS) views[c].ways = new Map(base.map((n) => [n, way(views[c], n)]));
    /* a flood never shortens a journey: a shortcut across open ground was there before the water too */
    for (const c of COLUMNS) for (const n of base) {
      const now = views[c].ways.get(n), was = views.pBefore.ways.get(n);
      if (now && was) now.minutes = Math.max(now.minutes, was.minutes);
    }
    const everywhere = base.filter((n) => COLUMNS.every((c) => views[c].ways.get(n)));
    for (const c of COLUMNS) {
      const v = views[c];
      v.road = base.filter((n) => v.seen[n]);
      v.walk = base.filter((n) => !v.seen[n] && v.ways.get(n));
      v.none = base.filter((n) => !v.seen[n] && !v.ways.get(n));
      v.minutes = everywhere.length ? Math.round(sum(everywhere, (n) => v.ways.get(n).minutes) / everywhere.length) : 0;
      v.places = D.places.filter((p) => p.kind !== "village" && before[p.node] && !v.seen[p.node]).length;
    }
    const short = reach(repaired(cut, spend(byValue(all, (s) => sum(s, workOf)), all)));
    const out = { cut, views, urgent, counted: everywhere.length, sites: all.length, shortest: base.filter((n) => short[n]).length };
    memo.clear(); memo.set(id, out);
    return out;
  }

  /* Roads and bridges whose loss alone would leave a village with no road to care. */
  let weakList = null;
  function weakest() {
    if (weakList) return weakList;
    const none = new Uint8Array(D.edges.u.length), whole = reach(none);
    const base = D.recovery.base.filter((n) => whole[n]);
    const flood = new Uint8Array(none.length);
    for (let e = 0; e < flood.length; e++) if (lostAt(e, 2)) flood[e] = 1;
    const candidates = sites(flood);
    for (let e = 0; e < none.length; e++) if (isRoad(e) && D.edges.bridge[e] >= 0) candidates.push([e]);
    const found = [];
    for (const edges of candidates) {
      const cut = none.slice();
      for (const e of edges) cut[e] = 1;
      const seen = reach(cut), lost = base.filter((n) => !seen[n]);
      if (!lost.length) continue;
      const mid = edges[edges.length >> 1];
      const at = [0, 1, 2].find((i) => edges.some((e) => lostAt(e, i)));
      found.push({ edges, lost, mid, at: at ?? 3, m: Math.round(sum(edges, (e) => D.edges.m[e])), bridge: edges.some((e) => D.edges.bridge[e] >= 0) });
    }
    found.sort((a, b) => b.lost.length - a.lost.length || a.at - b.at || b.bridge - a.bridge || a.m - b.m);
    weakList = [];
    for (const f of found) {
      const same = weakList.some((w) => w.lost.join() === f.lost.join() && distanceTo(D.edges.u[w.mid], f.mid) < 600);
      if (!same) weakList.push(f);
      if (weakList.length === 5) break;
    }
    return weakList;
  }

  /* ---- panel ---- */
  const reportPlace = (e) => t().near(named(D.edges.u[e]));

  function panel() {
    const s = t(), c = compare(), view = c.views[state.plan], total = D.recovery.base.length;
    const head = COLUMNS.map((k) => `<th><button data-plan="${k}" class="${k === state.plan ? "on" : ""}">${s[k]}</button></th>`).join("");
    const row = (label, f, cls = "") => `<tr class="${cls}"><td>${label}</td>${COLUMNS.map((k) => `<td class="${k === state.plan ? "on" : ""}">${f(c.views[k])}</td>`).join("")}</tr>`;
    $("#score").innerHTML = `<tr><td></td>${head}</tr>`
      + row(s.rRoad, (v) => `<b>${v.road.length}</b><small>${Math.round(v.road.length / total * 100)}%</small>`, "main")
      + row(s.rWalk, (v) => v.walk.length, "walk")
      + row(s.rNone, (v) => v.none.length, "none")
      + row(s.rTime(c.counted), (v) => v.minutes)
      + row(s.rPlaces, (v) => v.places);
    $("#gainSay").innerHTML = s.gain(c.views.pArgus.road.length, c.views.pNearest.road.length, c.shortest, D.recovery.budget);

    const need = [...view.none, ...view.walk.slice().sort((a, b) => view.ways.get(b).minutes - view.ways.get(a).minutes)];
    need.sort((a, b) => c.urgent.has(b) - c.urgent.has(a));
    $("#need").innerHTML = need.length ? need.map((n) => {
      const j = view.ways.get(n);
      return `<li><button data-village="${n}" class="${n === selected ? "on" : ""}"><span>${c.urgent.has(n) ? "✚ " : ""}${named(n)}</span><em class="${j ? "walk" : "none"}">${j ? s.walkRide(j.walk, j.ride) : s.none}</em></button></li>`;
    }).join("") : `<li class="hint">${s.allFine}</li>`;
    const picked = selected !== null && !need.includes(selected) ? view.ways.get(selected) : null;
    $("#picked").textContent = picked ? `${named(selected)}: ${picked.walk ? s.walkRide(picked.walk, picked.ride) : s.drive(picked.ride)}` : "";

    $("#reports").innerHTML = reports.length ? reports.map((r, i) =>
      `<li class="${STATES[r.s]}"><b>${s[STATES[r.s]]}</b> ${reportPlace(r.e)} <code>${encodeReport(r.e, r.s)}</code>${r.drill ? ` <small>${s.drillTag}</small>` : ""}<button data-remove="${i}" aria-label="${s.remove}">×</button></li>`).join("")
      : `<li class="hint">${s.noReports}</li>`;
    $("#clearReports").hidden = !reports.length;

    $("#weak").innerHTML = weakest().map((w, i) =>
      `<li><button data-weak="${i}">${s.weakItem(named(D.edges.u[w.mid]), w.m, w.bridge, w.lost.map(named).join(", "))}<small>${s.atSize[w.at]}</small></button></li>`).join("");
    $("#cityLink").hidden = $("#control").hidden;
  }

  /* ---- map ---- */
  function drawRoads(close) {
    const c = compare(), view = c.views[state.plan];
    if (state.plan !== "pBefore") {
      strokeEdges((e) => c.cut[e] && !view.rebuilt.has(e) && (close || isRoad(e)), "#dc3c3d", close ? 3 : 2);
      strokeEdges((e) => view.rebuilt.has(e), "#38d16a", 5);
    }
  }

  function drawPlaces() {
    const c = compare(), view = c.views[state.plan];
    const j = selected !== null ? view.ways.get(selected) : null;
    if (j) {
      for (const [width, colour] of [[9, "#000"], [4, null]]) {
        for (const [a, b, riding] of j.legs) {
          ctx.beginPath(); ctx.moveTo(...toScreen(G.lat[a], G.lon[a])); ctx.lineTo(...toScreen(G.lat[b], G.lon[b]));
          ctx.strokeStyle = colour || (riding ? "#8acbf1" : "#fbb315"); ctx.lineWidth = width;
          ctx.setLineDash(colour || riding ? [] : [6, 5]); ctx.stroke();
        }
      }
      ctx.setLineDash([]);
    }
    const names = [];
    for (const node of D.recovery.base) {
      const p = villageAt(node) || { lat: G.lat[node], lon: G.lon[node], name: nameNear(node) };
      const [x, y] = toScreen(p.lat, p.lon), ok = view.seen[node], walks = !!view.ways.get(node);
      dot(x, y, node === selected ? 9 : 6, ok ? "#38d16a" : walks ? "#fbb315" : "#dc3c3d", node === selected ? "#fff" : "#000");
      if (!ok || node === selected) names.push([nameOf(p), x + 10, y + 4, ok ? "#fff" : walks ? "#fbb315" : "#ff6b6c"]);
    }
    for (const n of names) label(...n);
    for (const r of reports) {
      const u = D.edges.u[r.e], v = D.edges.v[r.e];
      const [x, y] = toScreen((G.lat[u] + G.lat[v]) / 2, (G.lon[u] + G.lon[v]) / 2);
      dot(x, y, 9, ["#dc3c3d", "#38d16a", "#fbb315"][r.s], "#fff");
      ctx.strokeStyle = "#000"; ctx.lineWidth = 2; ctx.beginPath();
      if (r.s === 0) { ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3); ctx.moveTo(x + 3, y - 3); ctx.lineTo(x - 3, y + 3); }
      else if (r.s === 1) { ctx.moveTo(x - 4, y); ctx.lineTo(x - 1, y + 3); ctx.lineTo(x + 4, y - 3); }
      else { ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4); }
      ctx.stroke();
    }
  }

  /* ---- reports ---- */
  function save() { localStorage.setItem("reports", JSON.stringify(reports.map((r) => [r.e, r.s, r.drill ? 1 : 0, r.mine ? 1 : 0, r.at]))); }
  function load() {
    try {
      reports = JSON.parse(localStorage.getItem("reports") || "[]").map(([e, s, drill, mine, at]) => ({ e, s, drill: !!drill, mine: !!mine, at }))
        .filter((r) => r.e >= 0 && r.e < D.edges.u.length && STATES[r.s] && Date.now() - r.at < 864e5);   // a day, then it is stale
    } catch { reports = []; }
  }

  function add(e, s, drill = false, mine = false) {
    if (!mine && reports.some((r) => r.e === e && r.mine)) return;   // what this phone saw outranks what it heard
    reports = [...reports.filter((r) => r.e !== e), { e, s, drill, mine, at: Date.now() }];
    save(); refresh();
  }

  function refresh() { if (state.tab === "after") { panel(); draw(); } }

  function say(text) {
    const box = $("#toast");
    box.textContent = text; box.hidden = false;
    clearTimeout(say.timer);
    say.timer = setTimeout(() => { box.hidden = true; }, 4000);
  }

  /* A report typed in, heard on the radio or opened from a link. */
  function receive(code, show = true) {
    const got = decodeReport(code);
    if (!got) return false;
    add(got.e, got.s);
    say(t().got(t()[STATES[got.s]], reportPlace(got.e)));
    if (show) { setTab("after"); const u = D.edges.u[got.e]; fit([[G.lat[u], G.lon[u]]], 3); draw(); }
    return true;
  }

  /* ---- choosing on the map ---- */
  function tap(x, y) {
    let village = null, nearest = 16;
    for (const node of D.recovery.base) {
      const p = villageAt(node);
      const [a, b] = toScreen(p ? p.lat : G.lat[node], p ? p.lon : G.lon[node]);
      const d = Math.hypot(a - x, b - y);
      if (d < nearest) { village = node; nearest = d; }
    }
    if (village !== null) { selected = village; panel(); draw(); return; }
    let edge = -1, best = 18;
    for (let e = 0; e < D.edges.u.length; e++) {
      if (!isRoad(e)) continue;
      const u = D.edges.u[e], v = D.edges.v[e];
      const [ax, ay] = toScreen(G.lat[u], G.lon[u]), [bx, by] = toScreen(G.lat[v], G.lon[v]);
      const dx = bx - ax, dy = by - ay, along = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(ax + along * dx - x, ay + along * dy - y);
      if (d < best) { edge = e; best = d; }
    }
    if (edge >= 0) sheet(edge);
  }

  let asked = -1, made = "";
  function sheet(e) {
    const s = t();
    asked = e;
    $("#roadHead").textContent = s.sheet(reportPlace(e));
    $("#roadHow").textContent = s.sheetHow;
    $("#roadAsk").hidden = false; $("#roadMade").hidden = true;
    STATES.forEach((name, i) => { $(`#roadAsk [data-state="${i}"]`).textContent = s[name]; });
    $$("#road [data-close]").forEach((b) => { b.textContent = s.done; });
    $("#road").showModal();
  }

  function answer(state_) {
    const s = t();
    made = encodeReport(asked, state_);
    add(asked, state_, false, true);
    $("#roadDigits").innerHTML = [...made].map((d) => `<b>${d}</b>`).join("");
    $("#roadHow").textContent = s.sheetDone;
    $("#roadAsk").hidden = true; $("#roadMade").hidden = false;
    $("#roadRadio").hidden = !watch.radio; $("#roadRadio").textContent = s.byRadio;
    $("#roadShare").textContent = s.share;
  }

  function shareReport() {
    const got = decodeReport(made);
    const text = `ARGUS ROAD ${made}: ${T.ne[STATES[got.s]]} / ${T.en[STATES[got.s]]}. ${location.origin}${location.pathname}?r=${made}`;
    if (navigator.share) navigator.share({ text }).catch(() => {});
    else location.href = "sms:?&body=" + encodeURIComponent(text);
  }

  /* Three made-up reports, chosen from whatever the map looks like right now, one at a time. */
  function drill() {
    reports = reports.filter((r) => !r.drill); save(); refresh();
    const picks = [];
    const c = () => compare();
    const open = () => {                            // the model says washed out; someone sees it standing
      const now = c(), had = now.views.pFlood.road.length;
      let best = null;
      for (let e = 0; e < now.cut.length; e++) {
        if (!now.cut[e] || !isRoad(e)) continue;
        const gain = connected(repaired(now.cut, [e])) - had;
        if (gain > 0 && (!best || gain > best.gain)) best = { e, gain };
      }
      if (best) return best.e;
      const all = sites(now.cut);
      return all.length ? all.reduce((a, b) => (sum(a, workOf) < sum(b, workOf) ? a : b))[0] : -1;
    };
    const gone = () => {                            // a weak link the model thought had survived
      const now = c(), w = weakest().find((x) => x.edges.every((e) => !now.cut[e]));
      return w ? w.mid : -1;
    };
    const hurt = () => {                            // someone hurt in the village furthest from help
      const view = c().views.pFlood;
      const far = view.none[0] ?? view.walk.slice().sort((a, b) => view.ways.get(b).minutes - view.ways.get(a).minutes)[0];
      return far === undefined ? -1 : G.next[far][0][1];
    };
    picks.push([gone, 0], [open, 1], [hurt, 2]);
    picks.forEach(([choose, s], i) => setTimeout(() => {
      const e = choose();
      if (e < 0) return;
      add(e, s, true);
      say(t().got(t()[STATES[s]], reportPlace(e)));
    }, 200 + i * 1400));
  }

  function wire() {
    load();
    $("#score").onclick = (e) => { const b = e.target.closest("[data-plan]"); if (b) { state.plan = b.dataset.plan; panel(); draw(); } };
    $("#need").onclick = (e) => {
      const b = e.target.closest("[data-village]");
      if (!b) return;
      selected = +b.dataset.village;
      const j = compare().views[state.plan].ways.get(selected);
      fit([[G.lat[selected], G.lon[selected]], ...(j ? j.legs.map(([, n]) => [G.lat[n], G.lon[n]]) : [])], 1.6);
      panel(); draw();
    };
    $("#reports").onclick = (e) => { const b = e.target.closest("[data-remove]"); if (b) { reports.splice(+b.dataset.remove, 1); save(); refresh(); } };
    $("#drill").onclick = drill;
    $("#clearReports").onclick = () => { reports = []; save(); refresh(); };
    $("#weak").onclick = (e) => {
      const b = e.target.closest("[data-weak]");
      if (!b) return;
      const w = weakest()[+b.dataset.weak];
      fit([[G.lat[D.edges.u[w.mid]], G.lon[D.edges.u[w.mid]]]], 2);
      draw();
      ctx.beginPath();
      for (const e2 of w.edges) { ctx.moveTo(...toScreen(G.lat[D.edges.u[e2]], G.lon[D.edges.u[e2]])); ctx.lineTo(...toScreen(G.lat[D.edges.v[e2]], G.lon[D.edges.v[e2]])); }
      ctx.strokeStyle = "#fbb315"; ctx.lineWidth = 9; ctx.stroke();
    };
    $("#roadAsk").onclick = (e) => { if (e.target.dataset.state !== undefined) answer(+e.target.dataset.state); };
    $("#roadShare").onclick = shareReport;
    $("#roadRadio").onclick = () => { watch.radio?.send(`ARGUS ROAD ${made}`).then(() => say(t().sent)).catch(() => {}); };
    $$("#road [data-close]").forEach((b) => { b.onclick = () => $("#road").close(); });
  }

  const labels = () => {
    const s = t();
    $$("[data-r]").forEach((el) => { el.textContent = s[el.dataset.r]; });
  };

  /* Walking routes drop a road only if this phone's owner saw it gone. Anything heard or opened from a link
     only warns: a forged report must not steer someone toward the water. */
  const gone = () => new Set(reports.filter((r) => r.s === 0 && r.mine).map((r) => r.e));
  const reported = (path) => reports.some((r) => r.s === 0 && !r.mine && !r.drill && path.some((n, i) => i
    && ((n === D.edges.u[r.e] && path[i - 1] === D.edges.v[r.e]) || (n === D.edges.v[r.e] && path[i - 1] === D.edges.u[r.e]))));

  return { wire, panel, drawRoads, drawPlaces, tap, receive, labels, gone, reported, encodeReport, decodeReport, compare, weakest };
})();
