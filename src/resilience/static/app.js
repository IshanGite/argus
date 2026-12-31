"use strict";
/* Core: data, scenario, map rendering, river clock. Each view is a "desk" (desks.js, safe.js). */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined && text !== null) n.textContent = text; if (cls) n.className = cls; return n; };
const C = { ice: "#8acbf1", ember: "#ff8a4a", critical: "#dc3c3d", warning: "#fbb315", ink: "#d5dce1", ink2: "#93a0aa", ink3: "#6f7c87", white: "#ffffff" };
const NONE = new Set();
const PASSABLE = 0.3;           // metres of water a junction tolerates (same as the planner)
const LEVEL_MAX = 12;

const map = $("#map"), fx = $("#fx"), ctx = map.getContext("2d"), fxc = fx.getContext("2d");
const roadLayer = document.createElement("canvas"), beforeLayer = document.createElement("canvas"), waterLayer = document.createElement("canvas");

let base, X, Y, U, V, MAJOR, BRIDGE, UNLIT, LIT, THRESH, NODE_FLOOD, GRID, LENGTH, KM_AT;
let W = 800, H = 600, DPR = 1, dirty = true, paintedLevel = -1, lastFrame = 0;
const view = { x: 0, y: 0, k: 0.1 };
const S = { desk: "flood", level: 0, rate: 0.5, profile: "resident", damaged: new Set(), routesOff: new Set(), metroOff: false, busOff: false,
            assess: null, online: true, warnings: {} };
const desks = {};                // name -> { enter, leave, changed, reset, colour, paint, draw, click, legend }

/* ---------- small helpers ---------- */
const decode = (s, Type) => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return new Type(a.buffer); };
const toXY = (lat, lon) => [(lon - base.grid.lon0) * base.grid.mx, (lat - base.grid.lat0) * base.grid.my];
const toScreen = (x, y) => [(x - view.x) * view.k + W / 2, (view.y - y) * view.k + H / 2];
const toWorld = (sx, sy) => [(sx - W / 2) / view.k + view.x, view.y - (sy - H / 2) / view.k];
const screenLL = (lat, lon) => toScreen(...toXY(lat, lon));
const fromWorld = (x, y) => [y / base.grid.my + base.grid.lat0, x / base.grid.mx + base.grid.lon0];
const introOpen = () => !$("#intro").classList.contains("gone");

let toastTimer;
function toast(text, ms = 5000) { const t = $("#toast"); t.textContent = text; t.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), ms); }

function setOnline(on) {
  if (S.online === on) return;
  S.online = on;
  $("#net").classList.toggle("off", !on);
  $("#net").textContent = on ? "planner online" : "offline · safety screen still works";
  desks[S.desk]?.changed?.();
}
async function request(path, options) {
  let res;
  try { res = await fetch(path, options); } catch { setOnline(false); throw new Error("No connection to the planner. The Am I safe? screen still works."); }
  if (res.status === 503) { setOnline(false); throw new Error("Offline. The Am I safe? screen still works."); }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}
const api = (path, body) => request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function warningsFor(profile) {
  if (!S.warnings[profile]) {
    S.warnings[profile] = request(`/api/warnings/${profile}`).then((r) => ({ places: r.places, codes: decode(r.codes, Uint8Array) }))
      .catch((e) => { delete S.warnings[profile]; throw e; });
  }
  return S.warnings[profile];
}

/* ---------- scenario ---------- */
function payload() {
  const closed_routes = base.routes.filter((r) => (S.metroOff && r.mode === "metro") || (S.busOff && r.mode === "bus") || S.routesOff.has(r.name)).map((r) => r.name);
  return { water_level: S.level, closed_edges: [...S.damaged], closed_routes, profile: S.profile };
}
const scenarioKey = () => JSON.stringify(payload());
const broken = () => S.level > 0 || S.damaged.size > 0 || S.metroOff || S.busOff || S.routesOff.size > 0;
function unpack(result) {
  result.minutes = decode(result.node_minutes, Uint8Array);
  result.normal = decode(result.normal_minutes, Uint8Array);
  result.next = decode(result.next, Int32Array);
  return result;
}
let requestId = 0;
function forget() {
  requestId++;
  S.assess = null;
  for (const d of Object.values(desks)) d.reset?.();
  dirty = true;
}
async function refresh() {
  forget();
  const id = requestId;
  headline();
  desks[S.desk].changed?.();
  try {
    const result = unpack(await api("/api/assess", payload()));
    if (id !== requestId) return;
    setOnline(true);
    S.assess = result; dirty = true;
    headline(); desks[S.desk].changed?.();
  } catch (err) { if (id === requestId) { toast(err.message); headline(); } }
}

function headline(main, sub) {
  let bad = false;
  if (main === undefined) {
    const own = desks[S.desk]?.status?.();
    const m = S.assess?.metrics;
    if (own) [main, sub, bad] = own;
    else if (!broken()) { main = "A dry day"; sub = "Tap Severe above to flood the city."; }
    else if (!m) { main = S.level ? `River ${S.level.toFixed(1)} m above normal` : "Network damaged"; sub = S.online ? "Working out who is cut off" : "Offline: water and closed roads are drawn on this device."; }
    else {
      main = m.affected ? `${m.affected} ${m.affected > 1 ? "areas" : "area"} badly affected` : "Every area can still reach care";
      bad = m.affected > 0;
      const out = ["hospital", "school", "market"].filter((k) => m.inaccessible?.[k])
        .map((k) => `${m.inaccessible[k]} ${k}${m.inaccessible[k] > 1 ? "s" : ""}`).join(", ");
      sub = [m.isolated && `${m.isolated} cut off`, m.submerged_areas && `${m.submerged_areas} under water`, out && `out of reach: ${out}`,
        `${m.connected.hospital}% of dry streets still reach a hospital`, `${m.closed_km} km of road closed`].filter(Boolean).join(" · ");
    }
  }
  $("#statusMain").textContent = main; $("#statusSub").textContent = sub || "";
  $("#statusMain").classList.toggle("bad", !!bad);
}

function showLevel() { $("#levelValue").textContent = S.level.toFixed(1); drawScrub(); }
function setLevel(value, commit = true) {
  S.level = Math.min(LEVEL_MAX, Math.max(0, Math.round(value * 10) / 10));
  showLevel(); dirty = true;
  if (commit) refresh(); else { forget(); headline(); desks[S.desk].changed?.(); }
}

let surging = false;
function surge() {
  if (surging || !base) return;
  const target = S.level > 0 ? S.level : 8, start = performance.now(), ms = 5500;
  surging = true; S.level = 0; forget(); desks[S.desk].changed?.();
  const step = (now) => {
    const t = Math.min(1, (now - start) / ms);
    S.level = target * t; showLevel(); dirty = true;
    desks[S.desk].surge?.();
    headline("River rising", `${kmClosed(S.level).toFixed(1)} km of road under water`);
    if (t < 1) requestAnimationFrame(step); else { surging = false; setLevel(target); }
  };
  requestAnimationFrame(step);
}
function kmClosed(level) {
  if (level <= 0 || !KM_AT) return 0;
  let lo = 0, hi = KM_AT.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (KM_AT[mid][0] < level) lo = mid + 1; else hi = mid; }
  return lo ? KM_AT[lo - 1][1] / 1000 : 0;
}
const isClosed = (e, open = NONE) => !open.has(e) && ((S.level > 0 && THRESH[e] < S.level) || S.damaged.has(e));

/* ---------- river clock: road lost, and the level at which each area is cut off ---------- */
const scrub = $("#scrub"), sc = scrub.getContext("2d");
let scrubPlaces = [];
function drawScrub() {
  if (!base) return;
  const w = scrub.clientWidth, h = scrub.clientHeight;
  if (!w || !h) return;
  if (scrub.width !== Math.round(w * DPR)) { scrub.width = Math.round(w * DPR); scrub.height = Math.round(h * DPR); }
  sc.setTransform(DPR, 0, 0, DPR, 0, 0); sc.clearRect(0, 0, w, h);
  const pad = 14, x = (m) => pad + (m / LEVEL_MAX) * (w - 2 * pad), floor = h - 18;
  const top = Math.max(1, kmClosed(LEVEL_MAX));
  sc.beginPath(); sc.moveTo(x(0), floor);
  for (let m = 0; m <= LEVEL_MAX + 0.01; m += 0.2) sc.lineTo(x(m), floor - (kmClosed(m) / top) * (floor - 30));
  sc.lineTo(x(LEVEL_MAX), floor); sc.closePath();
  sc.fillStyle = "rgba(138,203,241,.13)"; sc.fill();
  sc.strokeStyle = "rgba(138,203,241,.5)"; sc.lineWidth = 1; sc.stroke();
  sc.fillStyle = "#39424a"; sc.fillRect(x(0), floor, w - 2 * pad, 1);
  sc.font = "10px 'Helvetica Neue',Arial"; sc.textAlign = "center";
  for (let m = 0; m <= LEVEL_MAX; m += 1) {
    sc.fillStyle = "#39424a"; sc.fillRect(x(m), floor, 1, m % 2 ? 3 : 5);
    if (m % 2 === 0) { sc.fillStyle = "#6f7c87"; sc.fillText(`${m} m`, x(m), h - 3); }
  }
  let lastLabel = -200;
  for (const p of [...scrubPlaces].sort((a, z) => (a.cut_at ?? a.delayed_at ?? 99) - (z.cut_at ?? z.delayed_at ?? 99))) {
    const at = p.cut_at ?? p.delayed_at;
    if (at === null) continue;
    const passed = S.level >= at, colour = p.cut_at !== null ? C.critical : C.ember;
    sc.fillStyle = colour; sc.globalAlpha = passed ? 1 : 0.55; sc.fillRect(x(at) - 0.5, 20, 1.5, floor - 20); sc.globalAlpha = 1;
    if (p.cut_at !== null && x(at) - lastLabel > 110) {
      sc.textAlign = "left"; sc.fillStyle = passed ? "#fff" : "#93a0aa"; if (w > 500) sc.fillText(`${p.name} cut off`, Math.min(x(at) + 4, w - 130), 14); lastLabel = x(at);
    }
  }
  sc.textAlign = "right"; sc.fillStyle = "#93a0aa"; if (w > 500) sc.fillText(`${kmClosed(S.level).toFixed(0)} km of road under water`, w - pad, floor - 6);
  sc.fillStyle = "#fff"; sc.fillRect(x(S.level) - 1, 4, 2, floor - 4);
  sc.fillRect(x(S.level) - 4, 4, 8, 3);
  scrub.setAttribute("aria-valuenow", S.level);
}
function bindScrub() {
  let held = false;
  const at = (e) => Math.round((((e.offsetX - 14) / (scrub.clientWidth - 28)) * LEVEL_MAX) * 2) / 2;
  scrub.addEventListener("pointerdown", (e) => { if (surging) return; held = true; scrub.setPointerCapture(e.pointerId); setLevel(at(e), false); });
  scrub.addEventListener("pointermove", (e) => held && setLevel(at(e), false));
  const release = () => { if (held) { held = false; refresh(); } };
  scrub.addEventListener("pointerup", release);
  scrub.addEventListener("pointercancel", release);
  scrub.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -0.5, ArrowRight: 0.5 }[e.key];
    if (step) { e.preventDefault(); setLevel(S.level + step); }
  });
}

/* ---------- map drawing ---------- */
function resize() {
  const box = $("#stage").getBoundingClientRect();
  W = Math.max(1, Math.round(box.width)); H = Math.max(1, Math.round(box.height)); DPR = devicePixelRatio || 1;
  for (const c of [map, fx, roadLayer, beforeLayer]) { c.width = W * DPR; c.height = H * DPR; }
  dirty = true; drawScrub();
}
function paintWater() {
  const [ny, nx] = base.grid.shape;
  waterLayer.width = nx; waterLayer.height = ny;
  const g = waterLayer.getContext("2d"), img = g.createImageData(nx, ny), dm = S.level * 10;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const t = GRID[j * nx + i], o = ((ny - 1 - j) * nx + i) * 4;
    if (t === 0) { img.data.set([30, 92, 134, 255], o); continue; }
    if (dm <= 0 || t > dm) continue;
    const depth = Math.min(1, (dm - t) / 50);
    img.data.set([34 - 16 * depth, 96 - 40 * depth, 140 - 44 * depth, 140 + 95 * depth], o);
  }
  g.putImageData(img, 0, 0);
  paintedLevel = S.level;
}
function segment(path, e) {
  const [ax, ay] = toScreen(X[U[e]], Y[U[e]]), [bx, by] = toScreen(X[V[e]], Y[V[e]]);
  path.moveTo(ax, ay); path.lineTo(bx, by);
}
const quiet = (e) => ["#232d34", "#3a4852", "#53656f"][MAJOR[e]];
function baseColour(e, open) {
  return isClosed(e, open) ? (S.damaged.has(e) ? "#39424a" : "#16344a") : quiet(e);
}
function paintRoads(layer, colour, open = NONE) {
  const g = layer.getContext("2d");
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, W, H);
  if (paintedLevel !== S.level) paintWater();
  const { cell, xmin, ymin, shape: [ny, nx] } = base.grid;
  const [wx, wy] = toScreen(xmin - cell / 2, ymin + (ny - 0.5) * cell);
  g.imageSmoothingEnabled = true;
  g.drawImage(waterLayer, wx, wy, nx * cell * view.k, ny * cell * view.k);
  const groups = new Map(), zoom = Math.min(3, Math.max(0.6, view.k / 0.11));
  for (let e = 0; e < U.length; e++) {
    const style = colour ? colour(e, open) : baseColour(e, open);
    const key = style + "|" + ([0.7, 1.3, 2.1][MAJOR[e]] * zoom).toFixed(2);
    let path = groups.get(key);
    if (!path) groups.set(key, (path = new Path2D()));
    segment(path, e);
  }
  g.lineCap = "round";
  // quiet roads first, so trouble is always drawn on top of them
  const rank = (k) => (k.startsWith(C.critical) ? 3 : k.startsWith(C.ember) ? 2 : k.startsWith(C.warning) ? 1 : 0);
  for (const [key, path] of [...groups].sort((a, z) => rank(a[0]) - rank(z[0]))) {
    const [style, width] = key.split("|"); g.strokeStyle = style; g.lineWidth = +width; g.stroke(path);
  }
  for (const r of base.routes) {
    if (r.mode !== "metro") continue;
    g.strokeStyle = S.metroOff ? "#39424a" : "#d5dce1"; g.lineWidth = 1.4; g.setLineDash(S.metroOff ? [3, 6] : []);
    g.beginPath(); r.points.forEach((p, i) => g[i ? "lineTo" : "moveTo"](...screenLL(...p))); g.stroke();
    g.setLineDash([]); g.fillStyle = "#000";
    for (const p of r.points) { const [x, y] = screenLL(...p); g.fillRect(x - 2.5, y - 2.5, 5, 5); g.strokeRect(x - 2.5, y - 2.5, 5, 5); }
  }
}

function label(text, x, y, colour, size = 11, weight = 600) {
  ctx.font = `${weight} ${size}px 'Archivo SemiCondensed','Helvetica Neue',Arial`; ctx.textAlign = "center";
  ctx.lineWidth = 3.5; ctx.strokeStyle = "rgba(0,0,0,.94)"; ctx.lineJoin = "round"; ctx.strokeText(text, x, y); ctx.fillStyle = colour; ctx.fillText(text, x, y);
}
/* Skip labels that would sit on one already drawn. Call with the most important first. */
let labelled = [];
function claim(x, y, w = 90, h = 24) {
  if (x < 40 || x > W - 40 || y < 70 || y > H - 40 || labelled.some(([a, b]) => Math.abs(a - x) < w && Math.abs(b - y) < h)) return false;
  labelled.push([x, y]); return true;
}
function brackets(x, y, r, colour, width = 1.5) {
  ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.beginPath();
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.moveTo(x + sx * r, y + sy * r * 0.5); ctx.lineTo(x + sx * r, y + sy * r); ctx.lineTo(x + sx * r * 0.5, y + sy * r);
  }
  ctx.stroke();
}
function hospital(x, y, size, ok) {
  ctx.fillStyle = "#000"; ctx.fillRect(x - size, y - size, size * 2, size * 2);
  ctx.strokeStyle = ok ? "#d5dce1" : C.critical; ctx.lineWidth = 1.2; ctx.strokeRect(x - size, y - size, size * 2, size * 2);
  ctx.fillStyle = ok ? "#ffffff" : C.critical;
  ctx.fillRect(x - size * 0.58, y - 0.8, size * 1.16, 1.6); ctx.fillRect(x - 0.8, y - size * 0.58, 1.6, size * 1.16);
}
function drawFacilities(assess = S.assess) {
  base.facilities.forEach((f, i) => {
    const [x, y] = screenLL(f.lat, f.lon), state = assess ? assess.facilities[i] : "ok";
    if (f.kind === "hospital") hospital(x, y, Math.max(3.5, Math.min(7, view.k * 34)), state === "ok");
    else if (state !== "ok" && view.k > 0.14) { ctx.fillStyle = C.critical; ctx.fillRect(x - 1.5, y - 1.5, 3, 3); }
    else if (view.k > 0.34) { ctx.fillStyle = "#6f7c87"; ctx.fillRect(x - 1.5, y - 1.5, 3, 3); }
  });
}

const drops = Array.from({ length: 300 }, () => [Math.random(), Math.random(), 0.6 + Math.random()]);
function rain() {
  fxc.setTransform(DPR, 0, 0, DPR, 0, 0); fxc.clearRect(0, 0, W, H);
  const calm = S.desk === "safe" || S.desk === "rescue";
  const n = calm ? 0 : Math.round(Math.min(1, S.level / 9) * drops.length * (surging ? 1 : 0.4));
  if (!n) return;
  fxc.strokeStyle = "rgba(147,160,170,.2)"; fxc.lineWidth = 1; fxc.beginPath();
  for (let i = 0; i < n; i++) {
    const p = drops[i];
    p[1] += 0.012 * p[2]; p[0] -= 0.0016 * p[2];
    if (p[1] > 1 || p[0] < 0) { p[0] = Math.random() * 1.15; p[1] = -0.05; }
    fxc.moveTo(p[0] * W, p[1] * H); fxc.lineTo(p[0] * W - 2.5 * p[2], p[1] * H + 13 * p[2]);
  }
  fxc.stroke();
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!base || introOpen()) return;
  const dt = Math.min(0.05, (now - lastFrame) / 1000 || 0.016);
  lastFrame = now;
  const desk = desks[S.desk];
  if (dirty) { paintRoads(roadLayer, (e, open) => desk.colour(e, open), desk.open?.()); desk.paint?.(); dirty = false; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, map.width, map.height);
  ctx.drawImage(roadLayer, 0, 0);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  labelled = [];
  desk.draw?.(now, dt);
  rain();
}

/* ---------- camera ---------- */
let flight;
function flyTo(lat, lon, k, ms = 900) {
  const [x, y] = toXY(lat, lon), from = { ...view }, start = performance.now();
  cancelAnimationFrame(flight);
  const step = (now) => {
    const t = Math.min(1, (now - start) / ms), e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
    view.x = from.x + (x - from.x) * e; view.y = from.y + (y - from.y) * e; view.k = from.k + (k - from.k) * e;
    dirty = true;
    if (t < 1) flight = requestAnimationFrame(step);
  };
  flight = requestAnimationFrame(step);
}
function home(ms) {
  const [s, w, n, e] = base.bbox;
  const [x0, y0] = toXY(s, w), [x1, y1] = toXY(n, e);
  const k = Math.min(W / (x1 - x0), H / (y1 - y0)) * 1.2;
  if (ms) flyTo((s + n) / 2, (w + e) / 2, k, ms); else { [view.x, view.y] = toXY((s + n) / 2, (w + e) / 2); view.k = k; dirty = true; }
}
function zoomAt(sx, sy, factor) {
  cancelAnimationFrame(flight);
  const [x, y] = toWorld(sx, sy), k = Math.min(1.6, Math.max(0.03, view.k * factor));
  view.x = x - (sx - W / 2) / k; view.y = y + (sy - H / 2) / k; view.k = k; dirty = true;
}
function bindMap() {
  const pointers = new Map();
  let drag = null, pinch = 0;
  map.addEventListener("pointerdown", (e) => {
    map.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
    drag = { x: e.offsetX, y: e.offsetY, vx: view.x, vy: view.y, moved: false, handle: desks[S.desk].grab?.(e.offsetX, e.offsetY) };
    pinch = 0;
  });
  map.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch);
      pinch = d; if (drag) drag.moved = true; return;
    }
    if (!drag) return;
    if (drag.handle) return drag.handle(e.offsetX);
    const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
    if (Math.hypot(dx, dy) > 4) { drag.moved = true; cancelAnimationFrame(flight); }
    if (drag.moved) { view.x = drag.vx - dx / view.k; view.y = drag.vy + dy / view.k; dirty = true; }
  });
  const end = (e) => {
    pointers.delete(e.pointerId);
    if (e.type === "pointerup" && drag && !drag.moved && !drag.handle) {
      const [x, y] = toWorld(e.offsetX, e.offsetY);
      desks[S.desk].click?.(...fromWorld(x, y), x, y);
    }
    if (!pointers.size) drag = null;
  };
  map.addEventListener("pointerup", end);
  map.addEventListener("pointercancel", end);
  map.addEventListener("wheel", (e) => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
}

/* ---------- desks ---------- */
function legend() {
  $("#legend").replaceChildren(...(desks[S.desk].legend || []).map(([colour, text, square]) => {
    const s = el("span"), i = el("i", null, square ? "sq" : ""); i.style.background = colour; s.append(i, text); return s;
  }));
}
function show(name) {
  desks[S.desk]?.leave?.();
  S.desk = name;
  $$("#desks button").forEach((b) => b.classList.toggle("on", b.dataset.desk === name));
  $$(".desk").forEach((d) => (d.hidden = d.dataset.desk !== name));
  map.classList.remove("aim");
  dirty = true;
  desks[name].enter?.();
  legend();
  headline();
}
function enter(desk) {
  if (!introOpen()) return;
  $("#intro").classList.add("gone");
  resize(); home(); view.k *= 1.4;
  if (desk) show(desk);
  home(1600);
}

/* ---------- ticker: every line is computed from the model ---------- */
function tape() {
  const items = scrubPlaces.filter((p) => p.cut_at !== null || p.delayed_at !== null)
    .map((p) => [p.cut_at ?? p.delayed_at, p.cut_at !== null ? `${p.name} has no way to hospital` : `${p.name} slows down`, p.cut_at !== null])
    .sort((a, z) => a[0] - z[0]).map(([at, text, bad]) => [`+${at} m`, text, bad]);
  const c = base.counts;
  items.push([c.junctions.toLocaleString("en-IN"), "street junctions", false], [`${c.facilities.hospital}`, "hospitals", false],
    [`${c.bus_routes + c.metro_routes}`, "bus and metro routes", false]);
  const make = () => items.map(([a, b, bad]) => { const s = el("span"); s.append(el("b", a), bad ? el("em", b) : document.createTextNode(b)); return s; });
  $("#tapeRun")?.replaceChildren(...make(), ...make());
}

/* ---------- start ---------- */
function toggle(key, sel, value) { S[key] = value; $(sel).classList.toggle("on", value); }
async function start() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  requestAnimationFrame(frame);
  try { base = await request("/api/base"); }
  catch (err) { $("#intro").classList.add("gone"); $("#statusMain").textContent = "Could not load"; $("#statusSub").textContent = err.message; return; }
  const lat = decode(base.lat, Float32Array), lon = decode(base.lon, Float32Array);
  X = new Float64Array(lat.length); Y = new Float64Array(lat.length);
  for (let i = 0; i < lat.length; i++) [X[i], Y[i]] = toXY(lat[i], lon[i]);
  U = decode(base.u, Uint32Array); V = decode(base.v, Uint32Array);
  MAJOR = decode(base.major, Uint8Array); BRIDGE = decode(base.bridge, Uint8Array); UNLIT = decode(base.unlit, Uint8Array); LIT = decode(base.lit, Uint8Array);
  THRESH = decode(base.threshold, Float32Array); NODE_FLOOD = decode(base.node_flood, Float32Array);
  GRID = decode(base.flood_grid, Uint16Array);
  LENGTH = new Float32Array(U.length);
  for (let e = 0; e < U.length; e++) LENGTH[e] = Math.hypot(X[U[e]] - X[V[e]], Y[U[e]] - Y[V[e]]);
  let total = 0;
  KM_AT = Array.from(THRESH.keys()).filter((e) => THRESH[e] < LEVEL_MAX + 1).sort((a, z) => THRESH[a] - THRESH[z])
    .map((e) => [THRESH[e], (total += LENGTH[e])]);

  for (const [key, text] of Object.entries(base.profiles)) $("#profile").append(new Option(text, key));
  for (const s of Object.values(base.scenarios).sort((a, z) => a.water_level - z.water_level)) {
    const b = el("button", s.label.replace(/\s*\(.*\)/, ""));
    b.title = s.note || s.label;
    b.onclick = () => { S.damaged = new Set(); S.routesOff = new Set(); toggle("metroOff", "#metroOff", !!s.metro_suspended); setLevel(s.water_level); };
    $("#presets").append(b);
  }
  $$("#desks button").forEach((b) => (b.onclick = () => show(b.dataset.desk)));
  $$("[data-open]").forEach((b) => (b.onclick = () => enter(b.dataset.open)));
  $("#enter").onclick = () => enter();
  $("#brand").onclick = () => { $("#intro").classList.remove("gone"); landing(); };
  $("#play").onclick = surge;
  $$("#rate button").forEach((b) => (b.onclick = () => {
    S.rate = +b.dataset.rate; $$("#rate button").forEach((x) => x.classList.toggle("on", x === b)); desks[S.desk].rate?.();
  }));
  addEventListener("keydown", (e) => {
    if (e.target.matches("input,select,textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
    const name = ["flood", "recover", "warn", "safe", "rescue"][+e.key - 1];
    if (name) return introOpen() ? enter(name) : show(name);
    if (e.key === "Enter" && introOpen()) return enter();
    if (e.key === " " && !introOpen() && !e.target.matches("button,summary")) { e.preventDefault(); surge(); }
  });
  new ResizeObserver(resize).observe($("#stage"));
  new ResizeObserver(drawScrub).observe(scrub);
  bindMap(); bindScrub(); bindDesks(); bindSafe();
  resize(); home(); show("flood"); showLevel();
  if (new URLSearchParams(location.search).has("nointro")) $("#intro").classList.add("gone");
  landing();
  await refresh();
  $("#enter").disabled = false; $("#enter").textContent = "Open the map ↵";
  flushSos();
  try {
    scrubPlaces = (await warningsFor("resident")).places;
    drawScrub(); tape(); introFacts();
    // held in memory for offline use; the in-browser build computes offline anyway, so it skips this
    if (!window.ARGUS_IN_BROWSER) { await warningsFor("reduced"); await warningsFor("night"); }
  } catch (err) { toast(err.message); }
  setInterval(async () => {
    const was = S.online;
    try { const r = await fetch("/api/ping", { cache: "no-store" }); setOnline(r.ok); } catch { setOnline(false); }
    if (!was && S.online) { refresh(); flushSos(); }
  }, 3000);
  window.ready = true;
}
