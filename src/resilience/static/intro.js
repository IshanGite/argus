"use strict";
/* Landing: the real street network in relief (height above the river, exaggerated) with the water coming up. */
let landing3d;
function landing() {
  const canvas = $("#land"), g = canvas.getContext("2d");
  if (landing3d) cancelAnimationFrame(landing3d);
  const n = X.length;
  const [s, w, north, e] = base.bbox, [x0, y0] = toXY(s, w), [x1, y1] = toXY(north, e);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, span = Math.max(x1 - x0, y1 - y0);
  const px = new Float32Array(n), py = new Float32Array(n);
  const hospitals = base.facilities.filter((f) => f.kind === "hospital").map((f) => f.node);
  const started = performance.now();
  // Single high junctions (bridges, height-model noise) drew as needles; average each with its neighbours.
  let relief = Float32Array.from(NODE_FLOOD, (v) => Math.min(v, 24));
  for (let pass = 0; pass < 4; pass++) {
    const sum = Float32Array.from(relief), count = new Float32Array(n).fill(1);
    for (let i = 0; i < U.length; i++) {
      sum[U[i]] += relief[V[i]]; count[U[i]]++;
      sum[V[i]] += relief[U[i]]; count[V[i]]++;
    }
    relief = sum.map((v, i) => v / count[i]);
  }
  let drawn = 0;
  const step = (now) => {
    if (introOpen()) landing3d = requestAnimationFrame(step); else return;
    if (now - drawn < 33) return;
    drawn = now;
    const width = canvas.clientWidth, height = canvas.clientHeight, dpr = devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = "#000"; g.fillRect(0, 0, width, height);
    const t = (now - started) / 1000, cycle = t % 16;
    const level = cycle < 2 ? 0 : cycle < 12 ? ((cycle - 2) / 10) * 9 : 9;
    const turn = -0.35 + 0.16 * Math.sin(t / 11), tilt = 0.98;
    const ca = Math.cos(turn), sa = Math.sin(turn), ct = Math.cos(tilt), st = Math.sin(tilt);
    const scale = (Math.max(width, height * 1.5) / span) * 0.82, focal = span * 1.5;
    const ox = width * 0.6, oy = height * 0.44;
    for (let i = 0; i < n; i++) {
      const dx = X[i] - cx, dy = Y[i] - cy, x = dx * ca - dy * sa, y = dx * sa + dy * ca;
      const z = relief[i] * 26;
      const k = (focal / (focal + y * st - z * ct)) * scale;
      px[i] = ox + x * k; py[i] = oy - (y * ct + z * st) * k;
    }
    const dry = [new Path2D(), new Path2D(), new Path2D()], wet = new Path2D(), edge = new Path2D();
    for (let i = 0; i < U.length; i++) {
      const a = U[i], b = V[i];
      const path = level > 0 && THRESH[i] < level ? wet : level > 0 && THRESH[i] < level + 0.7 ? edge : dry[MAJOR[i]];
      path.moveTo(px[a], py[a]); path.lineTo(px[b], py[b]);
    }
    g.lineWidth = 0.8;
    ["#1c252b", "#33424c", "#5b6e79"].forEach((c, i) => { g.strokeStyle = c; g.stroke(dry[i]); });
    g.strokeStyle = "#1d6b9e"; g.lineWidth = 2.2; g.stroke(wet);
    g.strokeStyle = "#8acbf1"; g.lineWidth = 1.1; g.stroke(edge);
    g.fillStyle = "#fff";
    for (const h of hospitals) { g.fillRect(px[h] - 3, py[h] - 0.75, 6, 1.5); g.fillRect(px[h] - 0.75, py[h] - 3, 1.5, 6); }
    g.textAlign = "right"; g.fillStyle = "#fff";
    g.font = "600 56px 'Archivo SemiCondensed','Helvetica Neue',Arial"; g.fillText(`+${level.toFixed(1)} m`, width - 36, 84);
    g.font = "12px 'Helvetica Neue',Arial"; g.fillStyle = "#6f7c87";
    const under = `${kmClosed(level).toFixed(0)} km of road under water`, from = "central Pune, OpenStreetMap + SRTM";
    (width < 560 ? [under, from] : [`${under} · ${from}`]).forEach((line, i) => g.fillText(line, width - 36, 106 + i * 16));
  };
  landing3d = requestAnimationFrame(step);
}

function introFacts() {
  const rise = 8;
  const cut = scrubPlaces.filter((p) => p.cut_at !== null && p.cut_at <= rise).length;
  const slow = scrubPlaces.filter((p) => p.delayed_at !== null && p.delayed_at <= rise && !(p.cut_at !== null && p.cut_at <= rise)).length;
  const parts = [
    "If the river rises ", el("b", `${rise} m`), ", ", el("em", `${kmClosed(rise).toFixed(0)} km of road goes under`), ", ",
    el("b", `${cut} ${cut === 1 ? "neighbourhood loses" : "neighbourhoods lose"}`), " every way to hospital and ", el("b", `${slow} more`),
    " are badly delayed. ARGUS finds them, plans what to repair first, warns people in three languages and gets their SOS out when the towers are down.",
  ];
  $("#introText").replaceChildren(...parts);
}
