"use strict";
/* The planner views: flood, recover, warn, rescue. The public safety view lives in safe.js. */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const WATER_ROAD = "#16344a";
let pins = [], cams = [];

function row(title, right, rightClass, small, onClick) {
  const li = el("li");
  li.append(el("span", title), el("span", right, "r " + (rightClass || "")));
  if (small) li.append(el("small", small));
  if (onClick) { li.classList.add("act"); li.tabIndex = 0; li.onclick = onClick; li.onkeydown = (e) => e.key === "Enter" && onClick(); }
  return li;
}
function table(node, head, rows, mine) {
  const tr = (cells, tag, cls) => { const r = el("tr", null, cls); cells.forEach((c) => r.append(el(tag, c))); return r; };
  node.replaceChildren(tr(head, "th"), ...rows.map((cells, i) => tr(cells, "td", i === mine ? "us" : "")));
}
const num = (v, unit = "") => (v === null || v === undefined ? "–" : `${v}${unit}`);

/* ---------- roads ---------- */
function roadState(a, e, open = NONE) {
  if (open.has(e)) return C.ice;
  if (isClosed(e, open)) return S.damaged.has(e) ? "#39424a" : WATER_ROAD;
  if (!a) return quiet(e);
  const u = U[e], v = V[e];
  if (a.minutes[u] === 255 || a.minutes[v] === 255) return a.normal[u] === 255 || a.normal[v] === 255 ? quiet(e) : C.critical;
  const late = Math.max(a.minutes[u] - a.normal[u], a.minutes[v] - a.normal[v]);
  return late >= 5 ? C.ember : late >= 2 ? C.warning + "8c" : quiet(e);
}
function strokeEdges(g, edges, style, width, dash = []) {
  const path = new Path2D();
  for (const e of edges) segment(path, e);
  g.strokeStyle = style; g.lineWidth = width; g.lineCap = "round"; g.setLineDash(dash); g.stroke(path); g.setLineDash([]);
}
const markDamage = (layer = roadLayer) => strokeEdges(layer.getContext("2d"), S.damaged, "#fff", 2.5, [3, 4]);
const ROAD_LEGEND = [[C.critical, "no way to hospital"], [C.ember, "5+ min slower"], [C.warning, "2–5 min slower"], ["#1e5a86", "flood water"]];

/* ---------- trips: each dot walks the fastest open way to a hospital ---------- */
const TRIPS = 1400;
let nodeThresh;
function respawn(f, i) { f.at[i] = (Math.random() * X.length) | 0; f.t[i] = 0; f.life[i] = 2 + Math.random() * 6; }
function newFlow() {
  const f = { at: new Int32Array(TRIPS), t: new Float32Array(TRIPS), life: new Float32Array(TRIPS) };
  for (let i = 0; i < TRIPS; i++) respawn(f, i);
  return f;
}
function drowned(n) {
  if (!nodeThresh) {
    nodeThresh = new Float32Array(X.length).fill(1e9);
    for (let e = 0; e < U.length; e++) if (!BRIDGE[e]) for (const k of [U[e], V[e]]) nodeThresh[k] = Math.min(nodeThresh[k], THRESH[e]);
  }
  return nodeThresh[n] < S.level;
}
function drawFlow(f, st, dt) {
  const speed = 30 / view.k, tail = 7 / view.k;
  const walk = new Path2D(), ride = new Path2D(), stuck = new Path2D();
  for (let i = 0; i < TRIPS; i++) {
    const a = f.at[i], b = st.next[a];
    f.life[i] -= dt;
    const lost = (st.minutes[a] === 255 && st.normal[a] !== 255) || (surging && drowned(a));
    if (lost || b < 0) {
      if (lost) { const [x, y] = toScreen(X[a], Y[a]); stuck.moveTo(x + 2.2, y); stuck.arc(x, y, 2.2, 0, 7); }
      if (!lost || f.life[i] < -3) respawn(f, i);
      continue;
    }
    const dx = X[b] - X[a], dy = Y[b] - Y[a], d = Math.hypot(dx, dy) || 1;
    f.t[i] += (speed * dt) / d;
    if (f.t[i] >= 1) { f.at[i] = b; f.t[i] = 0; if (f.life[i] < -6) respawn(f, i); continue; }
    const t = f.t[i], back = Math.max(0, t - tail / d), path = d > 450 ? ride : walk;
    path.moveTo(...toScreen(X[a] + dx * back, Y[a] + dy * back));
    path.lineTo(...toScreen(X[a] + dx * t, Y[a] + dy * t));
  }
  ctx.save();
  ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(213,220,225,.7)"; ctx.lineWidth = 1.6; ctx.stroke(walk);
  ctx.strokeStyle = "rgba(138,203,241,.85)"; ctx.lineWidth = 2; ctx.stroke(ride);
  ctx.fillStyle = C.critical; ctx.fill(stuck);
  ctx.restore();
}

/* ---------- map marks ---------- */
function pulse(x, y, now, colour) {
  ctx.strokeStyle = colour; ctx.lineWidth = 1.5;
  for (let k = 0; k < 2; k++) {
    const p = (now / 1700 + k / 2) % 1;
    ctx.globalAlpha = 1 - p; ctx.beginPath(); ctx.arc(x, y, 8 + 32 * p, 0, 7); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function drawPlaces(places, now) {
  const order = { flooded: 0, isolated: 1, delayed: 2, ok: 3 };
  for (const p of [...places].sort((a, z) => order[a.status] - order[z.status])) {
    const [x, y] = screenLL(p.lat, p.lon);
    if (p.status === "isolated" || p.status === "flooded") pulse(x, y, now, p.status === "isolated" ? C.critical : C.ice);
    else if (p.status === "delayed") { ctx.strokeStyle = C.ember; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 17, 0, 7); ctx.stroke(); }
    if (p.status !== "ok") { if (claim(x, y + 30)) label(p.name, x, y + 30, { isolated: "#ff8d8d", flooded: C.ice }[p.status] || C.ember, 12, 700); }
    else if (view.k > 0.09 && claim(x, y, 120, 34)) label(p.name, x, y, "#6f7c87", 11, 500);
  }
}
function drawPins(now) {
  for (const p of pins) {
    const [x, y] = screenLL(p.lat, p.lon);
    ctx.strokeStyle = C.ice; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 7 + 2 * Math.sin(now / 250), 0, 7); ctx.stroke();
    label("ARGUS report", x, y - 14, C.ice);
  }
  for (const a of cams) {
    const [x, y] = screenLL(a.lat, a.lon), bad = a.kind !== "close" && !a.now.reachable;
    if (bad) pulse(x, y, now, C.critical);
    ctx.fillStyle = bad ? C.critical : C.ice; ctx.fillRect(x - 7, y - 5, 11, 10);
    ctx.beginPath(); ctx.moveTo(x + 4, y); ctx.lineTo(x + 10, y - 5); ctx.lineTo(x + 10, y + 5); ctx.fill();
    label(CAM_TAG[a.kind](a), x, y - 14, bad ? "#ff8d8d" : C.ice, 12, 700);
  }
}
function uplink(x, y, now) {
  const sx = W - 80, sy = 62;
  ctx.save(); ctx.strokeStyle = C.ice; ctx.lineWidth = 1; ctx.setLineDash([2, 7]); ctx.lineDashOffset = -now / 30;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo((x + sx) / 2, Math.max(20, Math.min(y, sy) - 70), sx, sy); ctx.stroke(); ctx.restore();
  ctx.fillStyle = "#fff"; ctx.fillRect(sx - 3, sy - 3, 6, 6);
  ctx.fillStyle = C.ice; ctx.fillRect(sx - 16, sy - 2, 10, 4); ctx.fillRect(sx + 6, sy - 2, 10, 4);
  label("satellite · simulated", sx - 14, sy + 18, C.ink2, 10, 500);
}
/* One SOS spreading phone to phone, wave by wave, then up from the post that heard it. */
function drawSos(s, now) {
  const t = (now - s.born) / 420, shown = Math.min(s.waves.length, Math.floor(t) + 1);
  for (let w = 0; w < shown; w++) {
    ctx.strokeStyle = w === shown - 1 && t < s.waves.length ? "rgba(255,255,255,.9)" : "rgba(138,203,241,.55)";
    ctx.lineWidth = 1; ctx.beginPath();
    for (const [a, b] of s.waves[w]) { ctx.moveTo(...screenLL(...a)); ctx.lineTo(...screenLL(...b)); }
    ctx.stroke();
  }
  const [x, y] = screenLL(...s.from);
  pulse(x, y, now, C.critical); brackets(x, y, 9, "#fff");
  if (s.heard && t > s.waves.length) {
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5; ctx.beginPath();
    s.path.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](...screenLL(...p))); ctx.stroke();
    const [ex, ey] = screenLL(...s.path[s.path.length - 1]);
    brackets(ex, ey, 9, C.ice); uplink(ex, ey, now);
  }
}

/* ---------- ARGUS cameras: what the detectors saw, checked against the flood and the plan ---------- */
const CAM_TAG = { check: () => "smoke", close: () => "road closed", rescue: () => "person down", waiting: (a) => `${a.people} waiting`, safety: () => "fight" };
const reach = (r) => (r.reachable ? `${r.to}, ${Math.round(r.minutes)} min` : "no open way to a hospital");
async function replayCameras() {
  const button = $("#cams"), plan = desks.recover.plan;   // taken before anything below resets it
  button.disabled = true;
  try {
    if (S.level < 8) { setLevel(8, false); toast("River set to +8 m, the level the camera replay was made for."); }
    const { alerts } = await api("/api/camera", { ...payload(), plan });
    for (const a of alerts) for (const e of a.edges) S.damaged.add(e);
    await refresh();
    cams = alerts;
    $("#camList").replaceChildren(...alerts.map((a) => {
      const after = a.after && a.kind !== "close" ? ` After the recovery plan: ${reach(a.after)}.` : "";
      const li = row(a.place, CAM_TAG[a.kind](a), a.kind !== "close" && !a.now.reachable ? "crit" : "bad",
        a.message.replace(/^\[\w+\] /, "") + after, () => flyTo(a.lat, a.lon, 0.3));
      return li;
    }));
    home(700); dirty = true;
    requestAnimationFrame(() => button.parentElement.scrollIntoView({ block: "start", behavior: "smooth" }));
  } catch (err) { toast(err.message); }
  finally { button.disabled = false; }
}

/* =================================================================== flood */
desks.flood = {
  legend: [["#d5dce1", "trips to hospital"], ...ROAD_LEGEND, ["#d5dce1", "hospital", true]],
  flow: null, last: null, aim: null,
  colour: (e, open) => roadState(S.assess, e, open),
  paint: () => markDamage(),
  reset() { cams = []; $("#camList").replaceChildren(); },   // the answers belong to one flood
  enter() { this.aim = null; $("#damage").classList.remove("on"); $("#pin").classList.remove("on"); this.changed(); },
  setAim(mode) {
    this.aim = this.aim === mode ? null : mode;
    $("#damage").classList.toggle("on", this.aim === "damage");
    $("#pin").classList.toggle("on", this.aim === "report");
    map.classList.toggle("aim", !!this.aim);
    if (this.aim) toast(this.aim === "damage" ? "Click a road to damage it." : "Click the map where the report was made.");
  },
  changed() {
    const a = S.assess;
    if (!a) return;
    this.last = a;
    const m = a.metrics, normal = a.baseline;
    $("#mConnected").replaceChildren(num(m.connected.hospital), el("small", "%"));
    $("#mConnected").classList.toggle("bad", m.connected.hospital < normal.connected.hospital);
    $("#mAffected").textContent = m.affected;
    $("#mAffected").classList.toggle("bad", m.affected > 0);
    // the streets the water slows but does not cut off: the same ones before and after
    $("#mClosed").replaceChildren(num(m.detour_now ?? m.now_minutes), el("small", `from ${num(m.detour_usual ?? m.usual_minutes)}`));
    this.who();
    const order = { flooded: 0, isolated: 1, delayed: 2 };
    const hurt = a.places.filter((p) => p.status !== "ok").sort((x, y) => order[x.status] - order[y.status] || y.hurt_share - x.hurt_share);
    const kind = {
      flooded: (p) => ["under water", "crit", `${p.under}% of its streets are flooded: send boats`],
      isolated: (p) => ["cut off", "crit", `${p.cut_share}% of its dry streets have no way to hospital`],
      delayed: (p) => ["delayed", "bad", `${p.hurt_share}% of its streets are cut or 5+ min slower`],
    };
    $("#places").replaceChildren(...hurt.map((p) => {
      const [tag, tone, detail] = kind[p.status](p);
      return row(p.name, tag, tone, detail, () => flyTo(p.lat, p.lon, 0.3));
    }));
    if (!hurt.length) $("#places").append(el("li", "None. Every area still has a quick way to hospital.", "empty"));
    const crowd = [...a.crowding.hospitals.map((h) => ({ ...h, title: h.name, say: "junctions now head here" })),
      ...a.crowding.bridges.map((b) => ({ ...b, title: `${b.name}, ${b.near}`, say: "trips now cross here" }))];
    $("#crowdBox").hidden = !crowd.length;
    $("#crowd").replaceChildren(...crowd.map((c) => row(c.title, c.before >= 50 ? `${(c.now / c.before).toFixed(1)}× usual` : "new route", "bad",
      `${c.now.toLocaleString("en-IN")} ${c.say}, usually ${c.before.toLocaleString("en-IN")}`, () => flyTo(c.lat, c.lon, 0.3))));
    const names = { hospital: ["hospital", "hospitals"], school: ["school", "schools"], market: ["market", "markets"], pharmacy: ["pharmacy", "pharmacies"] };
    const gone = Object.entries(m.inaccessible).filter(([, n]) => n);
    $("#inaccessible").replaceChildren(...(gone.length ? gone.map(([k, n]) => { const s = el("span"); s.append(el("b", n), " " + (names[k]?.[n === 1 ? 0 : 1] || k)); return s; }) : ["None"]));
  },
  async who() {
    const key = JSON.stringify([S.level, [...S.damaged], payload().closed_routes]);
    if (this.whoKey === key) return;
    this.whoKey = key;
    try {
      const { rows } = await api("/api/equity", payload());
      if (this.whoKey !== key) return;
      table($("#who"), ["", "≤ 30 min", "dry day", "areas badly affected"],
        rows.map((r) => [r.label, num(r.within30, "%"), num(r.within30_normal, "%"), num(r.affected)]), rows.findIndex((r) => r.profile === S.profile));
    } catch { this.whoKey = null; }
  },
  draw(now, dt) {
    const st = S.assess || this.last;
    if (st) { this.flow ||= newFlow(); drawFlow(this.flow, st, dt); }
    drawFacilities(st);
    if (st) drawPlaces(st.places, now);
    drawPins(now);
  },
  click(lat, lon, x, y) {
    if (this.aim === "report") { this.setAim("report"); return report(lat, lon).catch((e) => toast(e.message)); }
    if (this.aim !== "damage") return;
    let hit = 0;
    for (let e = 0; e < U.length; e++) {
      if (Math.hypot((X[U[e]] + X[V[e]]) / 2 - x, (Y[U[e]] + Y[V[e]]) / 2 - y) <= 90) { S.damaged.add(e); hit++; }
    }
    if (hit) refresh(); else toast("No road there. Click nearer a street.");
  },
};

async function report(lat, lon) {
  const file = $("#photo").files[0];
  let image;
  if (file) image = await new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result.split(",")[1]); r.readAsDataURL(file); });
  toast(image ? "ARGUS is reading the photo…" : "ARGUS is reading the note…", 90000);
  const found = await api("/api/report", { lat, lon, image, text: $("#note").value });
  pins.push({ lat, lon });
  if (found.road_blocked && found.edges.length) {
    for (const e of found.edges) S.damaged.add(e);
    await refresh();
    toast(`ARGUS (${found.source}): “${found.description}” Closed ${found.road}. ${found.alert || ""}`, 11000);
  } else toast(`ARGUS (${found.source}): “${found.description}” ` + (found.road_blocked ? "No mapped street within 90 m, so nothing was closed. Click nearer the road."
    : found.clear ? "Noted as passable." : "Cannot tell whether the road is passable. A person should check; the map is unchanged."), 11000);
}

/* =================================================================== recover */
desks.recover = {
  legend: [[C.ice, "reopened by crews / boat"], ["#fff", "medical camp", true], ["#fff", "shuttle"], ...ROAD_LEGEND],
  after: null, opened: new Set(), camps: [], shuttles: [], boats: [], bursts: [], compare: null, mark: null, flow: null,
  open() { return this.opened; },
  colour(e, open) { return roadState(this.after || S.assess, e, open); },
  paint() {
    const g = roadLayer.getContext("2d");
    markDamage();
    if (this.opened.size) strokeEdges(g, this.opened, C.ice, 3);
    if (this.compare) { const before = this.compare.before; paintRoads(beforeLayer, (e) => roadState(before, e)); markDamage(beforeLayer); }
  },
  reset() {
    Object.assign(this, { after: null, plan: null, opened: new Set(), camps: [], shuttles: [], boats: [], bursts: [], compare: null, mark: null });
    $("#actions").replaceChildren(); $("#compare").replaceChildren(); $("#links").replaceChildren();
    $("#swipe").hidden = true; $("#recover").disabled = false;
  },
  leave() { this.compare = null; },
  async run() {
    if (!broken()) return toast("Nothing is broken yet. Raise the river or damage a road first.");
    if (!S.assess) return toast("Still working out who is cut off. Try again in a moment.");
    this.reset();
    const before = S.assess, id = requestId, budget = +$("#budget").value;
    $("#recover").disabled = true;
    $("#actions").append(el("li", "Trying road repairs, medical camps, shuttles and boats…", "empty"));
    try {
      const res = await api("/api/recover", { ...payload(), budget });
      if (id !== requestId) return;
      unpack(res.after);
      comparison(res); // the payoff first; the actions then play out under it
      api("/api/compare", { ...payload(), budget }).then((more) => id === requestId &&
        comparison({ ...res, compare: { ...res.compare, ...more } }), () => {});
      $("#actions").replaceChildren();
      home(900);
      const opened = new Set(res.opened);
      for (const a of res.actions) {
        await sleep(550);
        if (id !== requestId) return;
        const gain = a.reconnected > 0 ? `reconnects ${a.reconnected} junctions` : a.gain > 0 ? "faster care" : "rejoins cut-off streets";
        const [title, detail] = a.type === "corridor" ? [`Reopen ${a.name}`, `${a.near} · ${a.metres} m · ${gain}`]
          : a.type === "camp" ? ["Set up a medical camp", `${a.near} · ${gain}`]
          : a.type === "boat" ? ["Put a rescue boat across", `${a.near} · ${a.metres} m of water · rejoins ${a.size.toLocaleString("en-IN")} junctions`]
          : ["Run a shuttle to hospital", `from ${a.near}, ${a.km} km · ${gain}`];
        $("#actions").append(row(title, `${a.cost} points`, "", detail, () => flyTo(a.lat, a.lon, 0.32)));
        if (a.type === "corridor") a.edges.forEach((e) => opened.has(e) && this.opened.add(e));
        if (a.type === "camp") this.camps.push([a.lat, a.lon]);
        if (a.type === "shuttle") this.shuttles.push(a.path);
        if (a.type === "boat") this.boats.push(a.path);
        this.bursts.push({ lat: a.lat, lon: a.lon, born: performance.now() });
        dirty = true;
      }
      if (!res.actions.length) $("#actions").append(el("li", "No action within this budget improves access.", "empty"));
      this.opened = opened; this.after = res.after; this.plan = res.plan; dirty = true;
      headline();
      this.start(before);
    } catch (err) { $("#actions").replaceChildren(); toast(err.message); }
    finally { $("#recover").disabled = false; }
  },
  status() {
    const m = this.after?.metrics;
    if (!m) return null;
    const was = this.before?.metrics;
    return [`After the plan: ${m.affected} ${m.affected === 1 ? "area" : "areas"} badly affected${was ? `, was ${was.affected}` : ""}`,
      `${m.isolated + m.submerged_areas} cut off or under water · ${m.connected.hospital}% of dry streets reach a hospital`, m.affected > 0];
  },
  start(before) {
    this.before = before;
    this.compare = { before, flow: newFlow(), born: performance.now(), x: W - 40, held: false };
    $("#swipe").hidden = false; $("#swipe").classList.add("on"); dirty = true;
  },
  split(now) {
    const c = this.compare;
    if (c.held) return c.x;
    const t = (now - c.born) / 1000, hi = W - 40, lo = W * 0.16, mid = W / 2;
    c.x = t < 1.2 ? hi : t < 4.4 ? hi + (lo - hi) * ease((t - 1.2) / 3.2) : t < 6 ? lo + (mid - lo) * ease((t - 4.4) / 1.6) : mid;
    return c.x;
  },
  grab(sx) {
    const c = this.compare;
    if (!c || Math.abs(sx - c.x) > 26) return null;
    c.held = true;
    return (x) => (c.x = Math.min(W - 20, Math.max(20, x)));
  },
  drawPlan(now) {
    ctx.save(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.setLineDash([9, 7]); ctx.lineDashOffset = -now / 40;
    for (const path of this.shuttles) { ctx.beginPath(); path.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](...screenLL(...p))); ctx.stroke(); }
    ctx.strokeStyle = C.ice; ctx.lineWidth = 3; ctx.setLineDash([3, 6]); ctx.lineCap = "round";
    for (const path of this.boats) { ctx.beginPath(); path.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](...screenLL(...p))); ctx.stroke(); }
    ctx.restore();
    for (const path of this.boats) {
      const [a, b] = path.map((p) => screenLL(...p)), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
      ctx.fillStyle = C.ice;
      for (const [px, py] of [a, b]) { ctx.beginPath(); ctx.arc(px, py, 3.5, 0, 7); ctx.fill(); }
      label("Boat", x, y - 8, C.ice, 10, 700);
    }
    for (const p of this.camps) {
      const [x, y] = screenLL(...p);
      ctx.fillStyle = "#000"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x + 10, y + 7); ctx.lineTo(x - 10, y + 7); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = C.ice; ctx.fillRect(x - 3, y, 6, 1.6); ctx.fillRect(x - 0.8, y - 2.2, 1.6, 6);
      label("Medical camp", x, y + 20, "#fff", 10);
    }
  },
  draw(now, dt) {
    const st = this.after || S.assess || desks.flood.last;
    if (!st) return;
    this.flow ||= newFlow();
    const side = (state, flow, from, to, plan) => {
      ctx.save(); ctx.beginPath(); ctx.rect(from, 0, to - from, H); ctx.clip();
      drawFlow(flow, state, dt);
      if (plan) this.drawPlan(now);
      drawFacilities(state);
      labelled = [];
      drawPlaces(state.places, now);
      ctx.restore();
    };
    if (this.compare) {
      const x = this.split(now);
      side(st, this.flow, x, W, true);
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, x, H); ctx.clip(); ctx.drawImage(beforeLayer, 0, 0, W, H); ctx.restore();
      side(this.compare.before, this.compare.flow, 0, x, false);
      ctx.fillStyle = "#fff"; ctx.fillRect(x - 1, 0, 2, H); ctx.fillRect(x - 15, H / 2 - 15, 30, 30);
      ctx.fillStyle = "#000"; ctx.font = "700 14px 'Helvetica Neue',Arial"; ctx.textAlign = "center"; ctx.fillText("↔", x, H / 2 + 5);
      if (x > 190) label("BEFORE · flood, no action", x - 100, H - 46, C.ember, 12, 700);
      if (W - x > 190) label("AFTER · ARGUS recovery", x + 96, H - 46, C.ice, 12, 700);
    } else side(st, this.flow, 0, W, true);
    for (const b of this.bursts) {
      const k = (now - b.born) / 1400;
      if (k > 1) continue;
      const [x, y] = screenLL(b.lat, b.lon);
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = C.ice; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 10 + 80 * k, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (this.mark) {
      ctx.strokeStyle = `rgba(255,255,255,${0.55 + 0.4 * Math.sin(now / 180)})`; ctx.lineWidth = 6; ctx.lineCap = "round"; ctx.beginPath();
      for (const e of this.mark) { ctx.moveTo(...toScreen(X[U[e]], Y[U[e]])); ctx.lineTo(...toScreen(X[V[e]], Y[V[e]])); }
      ctx.stroke();
    }
  },
};

function comparison(res) {
  const box = $("#compare"), c = res.compare, m = c.argus;
  box.replaceChildren(el("h3", "Before and after"));
  const facts = el("table", null, "grid");
  const all = (pick) => ["normal", "none", "argus"].map(pick);
  table(facts, ["", "dry day", "flood, no action", "with this plan"], [
    ["areas under water (boats, not repairs)", ...all((k) => num(c[k].submerged_areas))],
    ["other areas cut off", ...all((k) => num(c[k].isolated))],
    ["areas badly affected", ...all((k) => num(c[k].affected))],
    ["dry junctions with no way to hospital", ...all((k) => num(c[k].stranded))],
    ["minutes to hospital, flood-slowed streets", ...all((k) => num(res.trip[k]))],
    ["streets reaching a hospital", ...all((k) => num(c[k].connected.hospital, "%"))],
    ["streets reaching a school", ...all((k) => num(c[k].connected.school, "%"))],
    ["streets reaching a market", ...all((k) => num(c[k].connected.market, "%"))],
    ["city joined by road or boat", ...all((k) => num(c[k].network_connected, "%"))],
  ]);
  facts.classList.add("result");
  const tiles = el("div", null, "tiles");
  for (const [label, was, now] of [["junctions with no way to hospital", Math.round(c.none.stranded), Math.round(m.stranded)],
    ["minutes to hospital from streets the flood slows", res.trip.none, res.trip.argus],
    ["areas badly affected", c.none.affected, m.affected]]) {
    const tile = el("div"), big = el("b", now.toLocaleString("en-IN"));
    big.prepend(el("s", `${was.toLocaleString("en-IN")} → `));
    tile.append(big, el("span", label)); tiles.append(tile);
  }
  box.append(tiles, facts, el("p", "Every column times the same streets. A medical camp can be nearer than any hospital was, so a time with the plan can be lower than on a dry day." + (cams.length ? " The camera alerts closed more road, so the streets being timed have changed." : ""), "fine"));
  const gained = m.network_connected - c.none.network_connected;
  const say = [`${res.spent} of ${res.budget} budget points used.`];
  if (gained >= 0.5) say.push(`Network connectivity improves by ${gained.toFixed(1)} points.`);
  if (c.none.flooded) say.push(`${c.none.flooded}% of junctions are under water: no repair reopens those, their people need rescue.`);
  box.append(el("p", say.join(" "), "say"));

  const names = { argus: "ARGUS plan", biggest: "Biggest group first", roads: "Road repairs only", shortest: "Shortest first", random: "Random repairs", none: "Do nothing" };
  const keys = Object.keys(names).filter((k) => c[k]);
  box.append(el("h3", "Same budget, other strategies"));
  const t = el("table", null, "grid");
  table(t, ["", "≤ 30 min", "areas hit badly", "joined"], keys.map((k) =>
    [names[k], num(c[k].within30, "%"), num(c[k].affected), num(c[k].network_connected, "%")]), 0);
  box.append(t);
  const bars = el("div", null, "bars");
  bars.append(el("h4", "Dry junctions with no way to hospital (lower is better)"));
  const top = Math.max(1, ...keys.map((k) => c[k].stranded));
  for (const k of keys) {
    const line = el("div", null, "bar" + (k === "argus" ? " us" : "")), track = el("div"), fill = el("i");
    track.append(fill); line.append(el("span", names[k]), track, el("b", Math.round(c[k].stranded).toLocaleString("en-IN"))); bars.append(line);
    requestAnimationFrame(() => requestAnimationFrame(() => (fill.style.width = `${(c[k].stranded / top) * 100}%`)));
  }
  if (res.bench) {
    const b = res.bench, v = b.versus;
    box.append(el("p", `Tested on ${b.floods} random floods: ARGUS restored quick access to ${b.argus}% of the streets each flood cut off or made 5+ minutes slower, “biggest group first” ${b.biggest}%. ARGUS did better in ${v.better}, the same in ${v.equal}, worse in ${v.worse}: it buys the most access per crew unit, so on some floods the simple rule wins.`, "say"));
  }
  const waiting = c.biggest ? "" : " Two more baselines are still being computed.";
  box.append(bars, el("p", `“Biggest group first” has the same camps, shuttles and boats; shortest and random only repair roads. Where a simple rule does better on a row, the table shows it.${waiting}`, "fine"));
}

async function rank() {
  const button = $("#rank"), id = requestId;
  button.disabled = true; button.textContent = "Ranking…";
  try {
    /* what to strengthen is decided before the monsoon, so links are ranked on the dry network */
    const { links } = await api("/api/critical", { ...payload(), water_level: 0, closed_edges: [], closed_routes: [] });
    if (id !== requestId) return;
    const pick = (link, li) => {
      desks.recover.mark = link.edges;
      $$("#links li").forEach((x) => x.classList.toggle("on", x === li));
      flyTo(link.lat, link.lon, 0.5);
    };
    $("#links").replaceChildren(...links.map((link, i) => {
      const effect = link.junctions > 0 ? `if lost, cuts off ${link.junctions} junctions` : "if lost, trips get longer";
      const others = (link.areas || []).filter((n) => n !== link.near);
      const areas = others.length ? ` · also ${others.join(", ")}` : "";
      const li = row(`${i + 1}. ${link.name}`, link.route ? "transit" : `${link.metres} m`, "dim",
        `${link.near ? `${link.near} · ` : ""}${effect}${areas}`, () => !link.route && pick(link, li));
      return li;
    }));
    if (!links.length) $("#links").append(el("li", "No single link changes access in this scenario.", "empty"));
    else desks.recover.mark = links.find((l) => !l.route)?.edges || null;
  } catch (err) { toast(err.message); }
  finally { button.disabled = false; button.textContent = "Rank bridges, roads and routes"; }
}

/* =================================================================== warn */
const hoursLeft = (level) => (level === null || level === undefined ? Infinity : Math.max(0, (level - S.level) / S.rate));
function spell(hours) {
  if (hours <= 0) return "now";
  const total = Math.round(hours * 60), h = Math.floor(total / 60), m = total % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}
desks.warn = {
  legend: [[C.critical, "already cut off"], [C.ember, "cut within 2 h"], [C.warning, "cut within 6 h"], ["#1e5a86", "flood water"], ["#d5dce1", "hospital", true]],
  data: null, profile: null, equityFor: null,
  colour(e, open) {
    if (isClosed(e, open)) return S.damaged.has(e) ? "#39424a" : WATER_ROAD;
    const code = this.data ? Math.min(this.data.codes[U[e]], this.data.codes[V[e]]) : 255;
    if (code >= 254) return quiet(e);
    const hours = hoursLeft(code / 10);
    return hours <= 0 ? C.critical : hours <= 2 ? C.ember : hours <= 6 ? C.warning + "8c" : quiet(e);
  },
  paint: () => markDamage(),
  async load() {
    const profile = S.profile;
    try {
      const data = await warningsFor(profile);
      this.data = data; this.profile = profile; dirty = true; this.render(); headline();
    } catch (err) { toast(err.message); }
  },
  enter() { this.changed(); },
  rate() { dirty = true; this.render(); headline(); },
  changed() {
    if (this.profile !== S.profile) this.load(); else this.render();
    $("#alertBox").replaceChildren(); $("#sendAlerts").hidden = true;
    const key = scenarioKey();
    if (S.assess && this.equityFor !== key) {
      this.equityFor = key;
      api("/api/equity", payload()).then(({ rows }) => {
        table($("#equity"), ["", "≤ 30 min", "dry day", "areas badly affected"],
          rows.map((r) => [r.label, num(r.within30, "%"), num(r.within30_normal, "%"), num(r.affected)]), rows.findIndex((r) => r.profile === S.profile));
      }).catch(() => (this.equityFor = null));
    }
  },
  due() {
    return (this.data?.places || []).filter((p) => p.delayed_at !== null).map((p) => ({ ...p, hours: hoursLeft(p.delayed_at) })).sort((a, z) => a.hours - z.hours);
  },
  render() {
    if (!this.data) return;
    const due = this.due();
    $("#wNow").textContent = due.filter((p) => p.hours <= 0).length;
    $("#wSoon").textContent = due.filter((p) => p.hours > 0 && p.hours <= 2).length;
    $("#wLater").textContent = due.filter((p) => p.hours > 2).length;
    $("#countdown").replaceChildren(...due.map((p) => {
      const notes = [`quick way lost at +${p.delayed_at} m`];
      if (p.cut_at !== null) notes.push(`cut off at +${p.cut_at} m`);
      if (p.watch) notes.push(p.watch.at > S.level ? `watch ${p.watch.road}, floods at +${p.watch.at} m` : `${p.watch.road} is under water`);
      return row(p.name, spell(p.hours), p.hours <= 0 ? "crit" : p.hours <= 2 ? "bad" : "", notes.join(" · "), () => flyTo(p.lat, p.lon, 0.3));
    }));
  },
  status() {
    if (!broken()) return ["No warnings. The river is normal.", "Raise the river to see who loses care first, and when.", false];
    if (!this.data) return null;
    const due = this.due(), now = due.filter((p) => p.hours <= 0).length, next = due.find((p) => p.hours > 0);
    const main = now ? `Warn ${now} ${now > 1 ? "areas" : "area"} now` : next ? `First area loses care in ${spell(next.hours)}` : "No area loses care";
    return [main, next ? `${next.name} is next, in ${spell(next.hours)} · river +${S.level.toFixed(1)} m, rising ${S.rate} m/h (simulated)` : "", now > 0];
  },
  draw(now) {
    drawFacilities(S.assess);
    if (!this.data) return;
    let watched = 0;
    for (const p of this.due()) {
      const [x, y] = screenLL(p.lat, p.lon), colour = p.hours <= 0 ? C.critical : p.hours <= 2 ? C.ember : p.hours <= 6 ? C.warning : C.ink2;
      if (p.hours <= 0) pulse(x, y, now, colour); else brackets(x, y, 11, colour);
      if (claim(x, y + 28, 130, 30)) {
        label(p.name, x, y + 24, "#fff", 12, 700);
        label(p.hours <= 0 ? "warn now" : spell(p.hours), x, y + 38, p.hours <= 0 ? "#ff8d8d" : colour, 11);
      }
      if (p.watch && p.watch.at > S.level && watched < 3) {
        watched++;
        const [wx, wy] = screenLL(p.watch.lat, p.watch.lon);
        ctx.fillStyle = C.ice; ctx.fillRect(wx - 3, wy - 3, 6, 6);
        if (claim(wx, wy - 12, 140, 18)) label(`watch ${p.watch.road} · +${p.watch.at} m`, wx, wy - 10, C.ice, 10);
      }
    }
  },
};

async function alerts(send) {
  const box = $("#alertBox");
  try {
    const res = await api("/api/publish", { ...payload(), send });
    const posts = res.payload.shelters.length;
    box.replaceChildren(el("p", send ? res.status : res.alerts.length ? `${res.alerts.length} warnings and ${posts} relief posts ready. Preview only, nothing sent yet.` : "No area loses quick access within the next 2 m of rise.", "fine"));
    for (const a of res.alerts.slice(0, 4)) {
      const card = el("div", null, "alertcard");
      for (const lang of ["en", "hi", "mr"]) { const p = el("p", a[lang]); p.lang = lang; card.append(p); }
      box.append(card);
    }
    $("#sendAlerts").hidden = !res.alerts.length;
  } catch (err) { toast(err.message); }
}

/* =================================================================== SOS and rescue */
const NEED_NAMES = { medical: "Medical", evacuation: "Rescue", supplies: "Food and water" };
desks.rescue = {
  legend: [[C.ice, "phone whose SOS is heard", true], [C.ember, "in danger, unheard", true], ["#4b5b66", "out of reach", true], ["#fff", "relief post", true], [C.critical, "SOS call", true]],
  key: null, mesh: null, plan: null, sos: null, aim: false, replay: null,
  colour(e, open) { return isClosed(e, open) ? WATER_ROAD : ["#12181c", "#1b2228", "#27313a"][MAJOR[e]]; },
  paint() {
    markDamage();
    const m = this.mesh;
    if (!m) return;
    const g = roadLayer.getContext("2d");
    const dot = view.k > 0.2 ? 2.4 : 1.5;
    const groups = [["#3a4852", (i) => m.hop[i] === 255 && !m.danger[i]], ["rgba(138,203,241,.75)", (i) => m.hop[i] !== 255], [C.ember, (i) => m.hop[i] === 255 && m.danger[i]]];
    for (const [colour, test] of groups) {
      g.fillStyle = colour;
      for (let i = 0; i < m.lat.length; i++) {
        if (!test(i)) continue;
        const x = (m.x[i] - view.x) * view.k + W / 2, y = (view.y - m.y[i]) * view.k + H / 2;
        if (x > 0 && y > 0 && x < W && y < H) g.fillRect(x - dot / 2, y - dot / 2, dot, dot);
      }
    }
  },
  enter() { this.aim = false; $("#testSos").classList.remove("on"); this.changed(); },
  leave() { this.replay = null; },
  rate() { this.changed(); },
  reset() { this.sos = null; this.replay = null; $("#sosBox").replaceChildren(); },
  async changed() {
    if (!S.assess) return;
    const key = JSON.stringify([S.level, [...S.damaged], S.rate]);
    if (this.key === key) return;
    this.key = key; this.mesh = null; this.plan = null; dirty = true;
    for (const id of ["#rBefore", "#rAfter", "#rCarried"]) $(id).textContent = "…";
    $("#curve").replaceChildren(); $("#strategies").replaceChildren(); $("#queue").replaceChildren(); $("#replayClock").textContent = "";
    try {
      const [mesh, plan] = await Promise.all([api("/api/mesh", payload()), api("/api/dispatch", { ...payload(), rate: S.rate })]);
      if (this.key !== key) return;
      const lat = decode(mesh.lat, Float32Array), lon = decode(mesh.lon, Float32Array);
      mesh.x = new Float64Array(lat.length); mesh.y = new Float64Array(lat.length);
      for (let i = 0; i < lat.length; i++) [mesh.x[i], mesh.y[i]] = toXY(lat[i], lon[i]);
      mesh.lat = lat; mesh.hop = decode(mesh.hop, Uint8Array); mesh.danger = decode(mesh.danger, Uint8Array);
      this.mesh = mesh; this.plan = plan; dirty = true;
      this.render(); headline();
    } catch (err) { this.key = null; toast(err.message); }
  },
  status() {
    if (!broken()) return ["No flood, towers up", "Raise the river to see who needs help when the network fails.", false];
    if (!this.mesh) return [this.key ? "Modelling the phone mesh" : "SOS and rescue", S.online ? "Placing phones along every street" : "Needs the planner. The Am I safe? screen works offline.", false];
    const m = this.mesh;
    const half = m.timeline.find((t) => t.minutes === 30);
    return [`Towers down: ${num(half?.share, "%")} of SOS calls still get out in 30 min`,
      `Carried phone to phone, against ${num(m.before, "%")} from phones alone · ${m.phones.toLocaleString("en-IN")} phones, all simulated`, false];
  },
  render() {
    const m = this.mesh, plan = this.plan;
    $("#rBefore").replaceChildren(num(m.before), el("small", "%"));
    $("#rAfter").replaceChildren(num(m.after), el("small", "%"));
    const half = m.timeline.find((t) => t.minutes === 30);
    $("#rCarried").replaceChildren(num(half?.share), el("small", "%"));
    $("#meshNote").textContent = `Share of the ${m.in_danger.toLocaleString("en-IN")} phones on danger streets whose SOS is heard. One phone per ${m.spacing} m, ${m.range} m radio range, ${m.hops_limit} hops.`;
    curve(m.timeline, m.moving);
    if (!plan.calls.length) {
      $("#queue").replaceChildren(el("li", "No street is flooded or about to be. Raise the river.", "empty"));
      return;
    }
    const names = { argus: "ARGUS dispatch", nearest: "Nearest first", first_come: "First call first" };
    table($("#strategies"), ["reached in time", "all", "urgent", "medical"],
      Object.keys(names).map((k) => { const p = plan.plans[k]; return [names[k], num(p.in_time, "%"), num(p.urgent_in_time, "%"), num(p.medical_in_time, "%")]; }), 0);
    const calls = new Map(plan.calls.map((c) => [c.id, c]));
    this.order = plan.plans.argus.order.map((o, i) => ({ ...o, rank: i + 1, call: calls.get(o.id) }));
    const sat = plan.satellite;
    $("#queue").replaceChildren(...this.order.map((o) => {
      const c = o.call;
      return row(`${o.rank}. ${NEED_NAMES[c.need]} · ${c.people} ${c.people > 1 ? "people" : "person"} · ${c.place}`, `${Math.round(o.arrive)} min`,
        o.in_time ? "up" : "crit",
        `team ${o.team} · needed within ${c.deadline} min${c.frail ? " · frail person" : ""}${c.depth ? ` · ${c.depth} m of water` : ""}`,
        () => flyTo(c.lat, c.lon, 0.35));
    }), el("li", `All ${plan.calls.length} calls fit ${sat.frames} satellite frames: ${sat.bytes} bytes, ${(sat.airtime_ms / 1000).toFixed(1)} s on air.`, "empty"));
  },
  startReplay() {
    if (!this.plan?.calls.length) return toast("Raise the river first, so there is someone to rescue.");
    home(900);
    this.replay = { born: performance.now(), end: Math.max(...this.order.map((o) => o.arrive)) + 10 };
  },
  click(lat, lon) {
    if (!this.aim) return;
    api("/api/sos", { ...payload(), lat, lon, need: "evacuation", people: 3 }).then((res) => {
      this.sos = { ...res, born: performance.now() };
      sosReport($("#sosBox"), res);
    }).catch((e) => toast(e.message));
  },
  draw(now) {
    const m = this.mesh, plan = this.plan;
    drawFacilities(S.assess);
    if (!m) return;
    for (const p of m.posts) {
      const [x, y] = screenLL(p.lat, p.lon);
      ctx.fillStyle = "#fff"; ctx.fillRect(x - 5, y - 5, 10, 10);
      ctx.fillStyle = "#000"; ctx.fillRect(x - 3, y - 0.8, 6, 1.6); ctx.fillRect(x - 0.8, y - 3, 1.6, 6);
      ctx.strokeStyle = "rgba(255,255,255,.18)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, Math.max(12, m.range * view.k), 0, 7); ctx.stroke();
      if (view.k > 0.07 && claim(x, y + 16, 150, 18)) label(p.name.replace(/\b\w/g, (c) => c.toUpperCase()), x, y + 17, C.ink2, 10, 500);
    }
    if (plan?.calls.length && !this.sos) this.drawCalls(now);
    if (this.sos) drawSos(this.sos, now);
  },
  drawCalls(now) {
    const r = this.replay, clock = r ? Math.min(r.end, ((now - r.born) / 16000) * r.end) : null;
    if (r) $("#replayClock").textContent = `t + ${Math.round(clock)} min`;
    const items = $$("#queue li");
    this.order.forEach((o, i) => {
      const c = o.call, [x, y] = screenLL(c.lat, c.lon);
      if (clock !== null && c.received > clock) return;
      const done = clock !== null && o.arrive <= clock;
      const colour = done ? (o.in_time ? C.ice : C.warning) : C.critical;
      ctx.fillStyle = colour; ctx.fillRect(x - 4, y - 4, 8, 8);
      if (!done && c.need === "medical") pulse(x, y, now, C.critical);
      label(String(o.rank), x, y - 8, done ? C.ink3 : "#fff", 10, 700);
      items[i]?.classList.toggle("done", done);
    });
    if (clock === null) return;
    for (let t = 0; t < plan_teams(this.plan); t++) {
      let from = this.plan.bases[t], leave = 0, to = null, arrive = 0;
      for (const o of this.order.filter((o) => o.team === t + 1)) {
        if (o.arrive <= clock) { from = o.call; leave = o.arrive + 10; continue; }
        to = o.call; arrive = o.arrive; break;
      }
      const k = to ? Math.min(1, Math.max(0, (clock - leave) / Math.max(arrive - leave, 0.1))) : 0;
      const [ax, ay] = screenLL(from.lat, from.lon), [bx, by] = to ? screenLL(to.lat, to.lon) : [ax, ay];
      const x = ax + (bx - ax) * k, y = ay + (by - ay) * k;
      if (to) { ctx.strokeStyle = "rgba(255,255,255,.4)"; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]); }
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + 7, y + 5); ctx.lineTo(x - 7, y + 5); ctx.closePath(); ctx.fill();
      label(`team ${t + 1}`, x, y + 18, "#fff", 10, 700);
    }
    if (clock < r.end * 0.2 && m_post(this.mesh)) uplink(...screenLL(m_post(this.mesh).lat, m_post(this.mesh).lon), now);
  },
};
const plan_teams = (plan) => Math.min(plan.teams, plan.bases.length);
const m_post = (mesh) => mesh?.posts[0];

/* How many SOS messages get out as people keep walking and phones carry them. */
function curve(points, moving) {
  if (!points.length) return $("#curve").replaceChildren();
  const x = (m) => 26 + (m / 60) * 288, y = (s) => 92 - s * 0.74;
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.minutes).toFixed(1)} ${y(p.share).toFixed(1)}`).join("");
  $("#curve").innerHTML = `<svg viewBox="0 0 340 112" role="img" aria-label="Share of SOS messages heard over time">
    <path d="M26 ${y(0)}H330M26 ${y(100)}H330" stroke="#1c2227" fill="none"/>
    <path d="${line}" fill="none" stroke="#8acbf1" stroke-width="2"/>
    ${points.map((p) => `<circle cx="${x(p.minutes)}" cy="${y(p.share)}" r="3.5" fill="#8acbf1"/><text class="v" x="${x(p.minutes)}" y="${y(p.share) - 8}" text-anchor="middle">${p.share}%</text><text x="${x(p.minutes)}" y="108" text-anchor="middle">${p.minutes} min</text>`).join("")}
  </svg>`;
  $("#curve").append(el("p", `Carried messages: phones keep an SOS and pass it on, with ${Math.round(moving * 100)}% of people still walking.`, "fine"));
}

function sosReport(box, res) {
  const steps = el("div", null, "steps");
  const line = (bold, text, bad) => { const p = el("p", null, bad ? "bad" : ""); p.append(el("b", bold), ` ${text}`); steps.append(p); };
  line("SIMULATION.", "Nothing was sent to anyone. Real emergency: 112.", true);
  line("Test SOS", res.message);
  line(`${res.phones_reached} phones`, "relayed it over Bluetooth");
  if (res.heard) {
    const s = res.satellite;
    line(`Heard in ${res.hops} ${res.hops === 1 ? "hop" : "hops"}`, "by a hospital or relief post");
    line("Satellite", `${s.bytes} bytes, ${Math.round(s.airtime_ms)} ms on air, LoRa SF${s.sf} (simulated)`);
    box.replaceChildren(steps, el("div", s.hex, "hex"));
  } else {
    line("Not heard yet.", "Phones hold it and pass it on as people move.", true);
    box.replaceChildren(steps);
  }
}

/* ---------- wiring ---------- */
function bindDesks() {
  $("#profile").onchange = (e) => { S.profile = e.target.value; desks.flood.last = null; refresh(); };
  $("#metroOff").onclick = () => { toggle("metroOff", "#metroOff", !S.metroOff); refresh(); };
  $("#busOff").onclick = () => { toggle("busOff", "#busOff", !S.busOff); refresh(); };
  $("#damage").onclick = () => desks.flood.setAim("damage");
  $("#pin").onclick = () => desks.flood.setAim("report");
  $("#cams").onclick = replayCameras;
  $("#bridges").onclick = async () => {
    const button = $("#bridges");
    button.disabled = true;
    try {
      const { links } = await api("/api/critical", { water_level: 0, closed_edges: [], closed_routes: [], profile: S.profile });
      const hit = links.filter((l) => l.bridge && !l.edges.every((e) => S.damaged.has(e))).slice(0, 3);
      if (!hit.length) return toast("Those bridges are already down. Press Reset to start again.");
      for (const l of hit) for (const e of l.edges) S.damaged.add(e);
      desks.flood.last = null; refresh();
      toast(`Failed: ${hit.map((l) => l.name).join(", ")}. On a dry day these carry the most access.`);
    } catch (err) { toast(err.message); }
    finally { button.disabled = false; }
  };
  $("#loadScenario").onclick = () => $("#scenarioFile").click();
  $("#scenarioFile").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      if (file.size > 200000) throw new Error("that file is too large");
      const text = JSON.parse(await file.text()), s = await api("/api/load", text);
      S.damaged = new Set(s.closed_edges); S.routesOff = new Set(s.closed_routes);
      toggle("metroOff", "#metroOff", false); toggle("busOff", "#busOff", false);
      S.profile = s.profile; $("#profile").value = s.profile; desks.flood.last = null;
      home(700); setLevel(s.water_level);
      const many = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
      toast(`Loaded: river +${s.water_level} m, ${many(s.closed_edges.length, "road segment")} and ${many(s.closed_routes.length, "route")} closed.`);
    } catch (err) { toast(`Could not load the scenario: ${err.message}`); }
  };
  $("#reset").onclick = () => {
    S.damaged = new Set(); S.routesOff = new Set(); pins = [];
    toggle("metroOff", "#metroOff", false); toggle("busOff", "#busOff", false);
    S.profile = $("#profile").options[0].value; $("#profile").value = S.profile; desks.flood.last = null;
    home(700); setLevel(0);
  };
  $("#photo").onchange = () => {
    const file = $("#photo").files[0], img = $("#preview");
    img.hidden = !file;
    if (file) img.src = URL.createObjectURL(file);
  };
  $("#budget").oninput = (e) => ($("#budgetValue").textContent = e.target.value);
  $("#recover").onclick = () => desks.recover.run();
  $("#swipe").onclick = () => {
    const d = desks.recover;
    if (d.compare) { d.compare = null; $("#swipe").classList.remove("on"); dirty = true; } else d.start(d.before);
  };
  $("#rank").onclick = rank;
  $("#alerts").onclick = () => alerts(false);
  $("#sendAlerts").onclick = () => alerts(true);
  $("#testSos").onclick = () => {
    const d = desks.rescue;
    d.aim = !d.aim; d.sos = null; d.replay = null;
    if (!d.aim) $("#sosBox").replaceChildren();
    $("#testSos").classList.toggle("on", d.aim); map.classList.toggle("aim", d.aim);
    if (d.aim) { toast("Click a street to send an SOS from there."); flyTo(...(d.mesh?.posts[0] ? [d.mesh.posts[0].lat, d.mesh.posts[0].lon] : [18.52, 73.84]), 0.45); }
  };
  $("#replay").onclick = () => { const d = desks.rescue; d.sos = null; d.aim = false; $("#testSos").classList.remove("on"); d.startReplay(); };
}
