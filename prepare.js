"use strict";
/* What to build before the next flood, worked out from the map and the heights alone.
   paths():  the new short footpaths that would let the most trapped places walk out in time.
   horns():  where to stand loudspeakers, on ground that stays dry, to be heard by the most places.
   Candidates for a survey on foot, not designs: 30 m height data cannot see cliffs or buildings. */
const Prepare = (() => {
  const REACH = 250;          // longest new footpath, metres in a straight line
  const STEEP = 0.6;          // steepest rise over run we would propose
  const WINDING = 1.25;       // a real path is longer than the straight line

  const metres = (G, a, b) => Math.hypot((G.lat[a] - G.lat[b]) * 111320, (G.lon[a] - G.lon[b]) * 98300);
  const tobler = (m, rise) => m / 1000 / (6 * Math.exp(-3.5 * Math.abs(Math.max(-0.7, Math.min(0.7, rise / m)) + 0.05))) * 60;

  function interp(x, xs, ys) {
    if (x <= xs[0]) return ys[0];
    for (let i = 1; i < xs.length; i++)
      if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
    return ys[ys.length - 1];
  }

  class Queue {
    constructor() { this.a = []; }
    push(k, v) {
      const a = this.a; a.push([k, v]);
      for (let i = a.length - 1; i > 0;) {
        const p = (i - 1) >> 1;
        if (a[p][0] <= a[i][0]) break;
        [a[p], a[i]] = [a[i], a[p]]; i = p;
      }
    }
    pop() {
      const a = this.a, top = a[0], last = a.pop();
      if (a.length) {
        a[0] = last;
        for (let i = 0; ;) {
          let c = 2 * i + 1;
          if (c >= a.length) break;
          if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++;
          if (a[i][0] <= a[c][0]) break;
          [a[c], a[i]] = [a[i], a[c]]; i = c;
        }
      }
      return top;
    }
  }

  /* The places the water reaches, and those it never does. */
  function water(G, D, size) {
    const wet = [], dry = new Uint8Array(G.n);
    for (let i = 0; i < G.n; i++) {
      if (G.over[i]) continue;
      const height = interp(G.km[i], D.wave.height_km, D.wave.height_m) * size;
      if (G.hand[i] < height) wet.push(i);
      if (G.hand[i] >= height + D.wave.clear) dry[i] = 1;
    }
    return { wet, dry };
  }

  /* Shortens walking times outward from the queued nodes. `time[i]` is the walk from i to dry ground. */
  function spread(G, D, time, next, queue, changed) {
    while (queue.a.length) {
      const [t, x] = queue.pop();
      if (t > time[x]) continue;
      for (const [n, e] of G.next[x]) {
        if (D.edges.bridge[e] >= 0) continue;                  // never send anyone over a bridge
        const cost = t + tobler(D.edges.m[e], G.z[x] - G.z[n]);
        if (cost < time[n]) {
          if (changed && !changed.has(n)) changed.set(n, time[n]);
          time[n] = cost; next[n] = x; queue.push(cost, n);
        }
      }
    }
  }

  function walks(G, D, dry) {
    const time = new Float64Array(G.n).fill(Infinity), next = new Int32Array(G.n).fill(-1), queue = new Queue();
    for (let i = 0; i < G.n; i++) if (dry[i]) { time[i] = 0; queue.push(0, i); }
    spread(G, D, time, next, queue);
    return { time, next };
  }

  /* Does the straight line between two nodes cross the river? */
  function crosses(D, G, a, b) {
    const side = (py, px, qy, qx, ry, rx) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
    const ay = G.lat[a], ax = G.lon[a], by = G.lat[b], bx = G.lon[b];
    for (let i = 1; i < D.river.length; i++) {
      const [cy, cx] = D.river[i - 1], [dy, dx] = D.river[i];
      if (Math.abs(cy - ay) > 0.02 || Math.abs(cx - ax) > 0.02) continue;
      if (side(ay, ax, by, bx, cy, cx) !== side(ay, ax, by, bx, dy, dx)
        && side(cy, cx, dy, dx, ay, ax) !== side(cy, cx, dy, dx, by, bx)) return true;
    }
    return false;
  }

  function buckets(G, metresWide) {
    const map = new Map(), dy = metresWide / 111320, dx = metresWide / 98300;
    const key = (y, x) => y * 100000 + x;
    for (let i = 0; i < G.n; i++) {
      if (G.over[i]) continue;
      const k = key(Math.floor(G.lat[i] / dy), Math.floor(G.lon[i] / dx));
      (map.get(k) || map.set(k, []).get(k)).push(i);
    }
    return (i, visit) => {
      const y = Math.floor(G.lat[i] / dy), x = Math.floor(G.lon[i] / dx);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of map.get(key(y + a, x + b)) || []) visit(j);
    };
  }

  /* opts: size (flood height factor), alarm (minute of day), pace (1 = adult), count (paths wanted) */
  function paths(G, D, { size = 1, alarm = D.clock.argus, pace = 1, count = 5 } = {}) {
    const { wet, dry } = water(G, D, size);
    const { time, next } = walks(G, D, dry);
    const spare = new Float64Array(G.n);       // adult-pace minutes each place has for walking
    for (const i of wet) spare[i] = (D.clock.release + interp(G.km[i], D.wave.arrive_km, D.wave.arrive_min) - alarm - D.clock.prepare) * pace;
    const isWet = new Uint8Array(G.n);
    for (const i of wet) isWet[i] = 1;
    const safe = (i) => time[i] <= spare[i];
    const before = wet.filter(safe).length;
    const near = buckets(G, REACH);
    const chosen = [], crossing = new Map();

    /* What one new path would save: apply it, count, and undo. */
    const trial = (u, v, cost, keep) => {
      const changed = new Map([[u, time[u]]]), queue = new Queue(), was = new Map([[u, next[u]]]);
      time[u] = cost; next[u] = v; queue.push(cost, u);
      spread(G, D, time, next, queue, changed);
      let gain = 0;
      for (const [n, old] of changed) if (isWet[n] && old > spare[n] && time[n] <= spare[n]) gain++;
      if (!keep) {
        for (const [n, old] of changed) time[n] = old;
        next[u] = was.get(u);
      }
      return gain;
    };

    while (chosen.length < count) {
      const starts = new Set();
      for (const i of wet) {
        if (safe(i) || spare[i] <= 0) continue;
        for (let j = i, hops = 0; j >= 0 && hops < 60 && !dry[j]; j = next[j], hops++) starts.add(j);
        starts.add(i);
      }
      let best = null;
      for (const u of starts) {
        near(u, (v) => {
          const flat = metres(G, u, v), rise = G.z[v] - G.z[u];
          if (flat < 30 || flat > REACH || rise < 0 || rise / flat > STEEP || !isFinite(time[v])) return;
          const cost = time[v] + tobler(flat * WINDING, rise);
          if (cost >= time[u] - 1 || G.next[u].some(([n]) => n === v)) return;
          const gain = trial(u, v, cost, false);
          if (!gain || (best && (gain < best.gain || (gain === best.gain && flat >= best.metres)))) return;
          const k = u * G.n + v;
          if (!crossing.has(k)) crossing.set(k, crosses(D, G, u, v));
          if (!crossing.get(k)) best = { from: u, to: v, metres: flat, rise, cost, gain };
        });
      }
      if (!best) break;
      trial(best.from, best.to, best.cost, true);
      chosen.push(best);
    }
    const after = wet.filter(safe).length;
    return { spots: wet.length, before, after, paths: chosen, trapped: wet.filter((i) => !safe(i)), saved: wet.filter(safe) };
  }

  /* opts: size, radius (metres a horn is heard), count */
  function horns(G, D, { size = 1, radius = 300, count = 8 } = {}) {
    const { wet, dry } = water(G, D, size);
    const near = buckets(G, radius), heard = new Map();
    for (const w of wet) near(w, (j) => {
      if (dry[j] && metres(G, w, j) <= radius) (heard.get(j) || heard.set(j, []).get(j)).push(w);
    });
    const covered = new Set(), chosen = [];
    while (chosen.length < count) {
      let best = -1, gain = 0;
      for (const [j, list] of heard) {
        let n = 0;
        for (const w of list) if (!covered.has(w)) n++;
        if (n > gain) { best = j; gain = n; }
      }
      if (best < 0) break;
      for (const w of heard.get(best)) covered.add(w);
      chosen.push({ at: best, gain, total: covered.size });
    }
    return { spots: wet.length, covered: covered.size, radius, horns: chosen };
  }

  return { paths, horns, walks, water, REACH };
})();
if (typeof module !== "undefined") module.exports = Prepare;
