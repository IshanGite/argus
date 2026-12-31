"use strict";
/* The public screen. Everything except the live SOS runs on this device, so it works with no network. */
const WORDS = {
  en: {
    ask: "Tap your street on the map", askSub: "See whether you can still reach a hospital, and the safest way there.",
    example: "Show me an example", night: "Night: prefer main roads and lit streets", slow: "I walk slowly",
    ok: "You can still reach care", okSub: (m) => `Your way to hospital stays open until the river reaches +${m} m.`, okFar: "Your way to hospital stays open at any level modelled here.",
    soon: (t) => `Leave within ${t}`, soonSub: "After that your area is cut off. Move now, while the road is open.",
    cut: "You are cut off", cutSub: "No dry way to a hospital. Stay on high ground and call 112.",
    flooded: "Water is where you are", floodedSub: "Move to the highest floor. Do not walk into moving water. Call 112.",
    hospital: "Nearest hospital", post: "Nearest school on high ground (not a designated shelter)", none: "No dry way right now.",
    walk: (min, km, dir) => `${min} min on foot · ${km} km · set off ${dir}`,
    keeps: (m) => `This way floods when the river reaches +${m} m.`, leaveTo: (name, dir, min) => `The way to hospital may flood before you get there. Go to ${name}, a school on high ground: set off ${dir}, ${min} min on foot. Call 112.`, leave: "Leave now", leaveSub: "This way may flood before you get there. Head for higher ground and call 112.", keepsAll: "This way stays dry at any level modelled here.", lit: (p) => `Street lights: ${p}% of this way is mapped as lit${p < 30 ? "; the rest is unknown. After dark take a torch and do not go alone" : ""}.`,
    detour: (a, b) => `Your usual way (${b} min) is flooded. This way takes ${a} min.`, help: "Cannot walk out? Call 112, or ask a neighbour to stay with you.",
    read: "Read aloud", text: "Text my location", water: "I see water on this street", watered: "Marked. Routes now avoid this street.",
    need: { medical: "Medical", evacuation: "Rescue", supplies: "Food, water" }, people: "People", send: "Try SOS (demo only)", call: "For real help call 112",
    saved: "Demo: saved on this phone only", savedSub: "No rescuer receives this. To get help now, call 112, or text it.", sms: "Text it to 112",
    sent: "DEMO: nothing was sent to anyone", relayed: (n) => `${n} phones relayed it over Bluetooth`, heard: (h) => `Heard after ${h} ${h === 1 ? "hop" : "hops"}`, unheard: "Not heard yet. Phones keep it and pass it on as people move.",
    sat: "In the simulation, a high-ground school passes it to a satellite", sim: "The phones, the hops and the satellite above are a simulation.",
    calls: "Emergency numbers", tipsTitle: "In a flood", tips: ["Do not walk or drive through moving water.", "Switch off the mains before water enters your home.", "Drink only boiled or sealed water."],
    model: "This is a terrain model, not an official warning. Follow instructions from local authorities.",
    dirs: ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"], h: "h", m: "min",
  },
  hi: {
    ask: "नक्शे पर अपनी गली चुनें", askSub: "जानें कि आप अस्पताल पहुँच सकते हैं या नहीं, और सबसे सुरक्षित रास्ता कौन सा है।",
    example: "एक उदाहरण दिखाएँ", night: "रात: मुख्य सड़कें और रोशनी वाली गलियाँ चुनें", slow: "मैं धीरे चलता/चलती हूँ",
    ok: "आप अभी अस्पताल पहुँच सकते हैं", okSub: (m) => `नदी +${m} मी तक पहुँचने तक अस्पताल का रास्ता खुला रहेगा।`, okFar: "इस मॉडल के हर जलस्तर पर अस्पताल का रास्ता खुला रहता है।",
    soon: (t) => `${t} के भीतर निकलें`, soonSub: "उसके बाद आपका इलाका कट जाएगा। रास्ता खुला है, अभी निकलें।",
    cut: "आपका रास्ता कट चुका है", cutSub: "अस्पताल तक कोई सूखा रास्ता नहीं। ऊँची जगह पर रहें और 112 पर कॉल करें।",
    flooded: "आपके यहाँ पानी भर गया है", floodedSub: "सबसे ऊपरी मंज़िल पर जाएँ। बहते पानी में न उतरें। 112 पर कॉल करें।",
    hospital: "सबसे नज़दीकी अस्पताल", post: "ऊँचाई पर नज़दीकी स्कूल (घोषित आश्रय नहीं)", none: "अभी कोई सूखा रास्ता नहीं।",
    walk: (min, km, dir) => `पैदल ${min} मिनट · ${km} किमी · ${dir} की ओर निकलें`,
    keeps: (m) => `नदी +${m} मी पर पहुँचते ही यह रास्ता डूबेगा।`, leaveTo: (name, dir, min) => `आपके पहुँचने से पहले अस्पताल का रास्ता डूब सकता है। ऊँचाई पर बने ${name} जाएँ: ${dir} की ओर निकलें, पैदल ${min} मिनट। 112 पर कॉल करें।`, leave: "अभी निकलें", leaveSub: "आपके पहुँचने से पहले यह रास्ता डूब सकता है। ऊँची जगह की ओर जाएँ और 112 पर कॉल करें।", keepsAll: "इस मॉडल के हर जलस्तर पर यह रास्ता सूखा रहता है।", lit: (p) => `रोशनी: इस रास्ते का ${p}% नक्शे पर रोशनी वाला दर्ज है${p < 30 ? "; बाकी की जानकारी नहीं। अँधेरे में टॉर्च लें और अकेले न जाएँ" : ""}।`,
    detour: (a, b) => `आपका रोज़ का रास्ता (${b} मिनट) डूबा है। इस रास्ते में ${a} मिनट लगेंगे।`, help: "पैदल नहीं निकल सकते? 112 पर कॉल करें, या किसी पड़ोसी को साथ रखें।",
    read: "सुनें", text: "अपनी जगह SMS करें", water: "इस गली में पानी दिख रहा है", watered: "दर्ज हुआ। रास्ते अब इस गली से बचेंगे।",
    need: { medical: "इलाज", evacuation: "बचाव", supplies: "खाना-पानी" }, people: "लोग", send: "SOS आज़माएँ (सिर्फ़ डेमो)", call: "असली मदद के लिए 112 पर कॉल करें",
    saved: "डेमो: सिर्फ़ इसी फ़ोन में सहेजा", savedSub: "यह किसी बचाव दल तक नहीं पहुँचता। मदद के लिए अभी 112 पर कॉल या SMS करें।", sms: "112 को SMS करें",
    sent: "डेमो: किसी को कुछ नहीं भेजा गया", relayed: (n) => `${n} फ़ोनों ने ब्लूटूथ से आगे बढ़ाया`, heard: (h) => `${h} पड़ाव के बाद सुना गया`, unheard: "अभी किसी ने नहीं सुना। लोग चलेंगे तो फ़ोन इसे आगे पहुँचाते रहेंगे।",
    sat: "राहत केंद्र से उपग्रह को भेजा गया", sim: "इस प्रोटोटाइप में मेश और उपग्रह सिमुलेटेड हैं।",
    calls: "आपातकालीन नंबर", tipsTitle: "बाढ़ में", tips: ["बहते पानी में पैदल या गाड़ी से न जाएँ।", "घर में पानी घुसने से पहले मेन स्विच बंद करें।", "सिर्फ़ उबला या बंद बोतल का पानी पिएँ।"],
    model: "यह ज़मीन की ऊँचाई पर आधारित अनुमान है, सरकारी चेतावनी नहीं। स्थानीय प्रशासन के निर्देश मानें।",
    dirs: ["उत्तर", "उत्तर-पूर्व", "पूर्व", "दक्षिण-पूर्व", "दक्षिण", "दक्षिण-पश्चिम", "पश्चिम", "उत्तर-पश्चिम"], h: "घंटे", m: "मिनट",
  },
  mr: {
    ask: "नकाशावर तुमची गल्ली निवडा", askSub: "तुम्ही रुग्णालयात पोहोचू शकता का, आणि सर्वात सुरक्षित रस्ता कोणता ते पहा.",
    example: "एक उदाहरण दाखवा", night: "रात्री: मुख्य रस्ते आणि दिवे असलेल्या गल्ल्या निवडा", slow: "मी हळू चालतो/चालते",
    ok: "तुम्ही अजून रुग्णालयात पोहोचू शकता", okSub: (m) => `नदी +${m} मी पर्यंत पोहोचेपर्यंत रुग्णालयाचा रस्ता खुला राहील.`, okFar: "या मॉडेलमधील कोणत्याही पातळीवर रुग्णालयाचा रस्ता खुला राहतो.",
    soon: (t) => `${t} च्या आत निघा`, soonSub: "त्यानंतर तुमचा भाग तुटेल. रस्ता खुला आहे तोवर आत्ताच निघा.",
    cut: "तुमचा रस्ता तुटला आहे", cutSub: "रुग्णालयापर्यंत कोरडा रस्ता नाही. उंच जागी राहा आणि 112 वर कॉल करा.",
    flooded: "तुमच्या इथे पाणी आले आहे", floodedSub: "सर्वात वरच्या मजल्यावर जा. वाहत्या पाण्यात उतरू नका. 112 वर कॉल करा.",
    hospital: "जवळचे रुग्णालय", post: "उंचावरील जवळची शाळा (घोषित निवारा नाही)", none: "सध्या कोरडा रस्ता नाही.",
    walk: (min, km, dir) => `चालत ${min} मिनिटे · ${km} किमी · ${dir} दिशेने निघा`,
    keeps: (m) => `नदी +${m} मी वर पोहोचली की हा रस्ता बुडेल.`, leaveTo: (name, dir, min) => `तुम्ही पोहोचण्याआधी रुग्णालयाचा रस्ता बुडू शकतो. उंचावरील ${name} येथे जा: ${dir} दिशेने निघा, पायी ${min} मिनिटे. 112 वर कॉल करा.`, leave: "आत्ताच निघा", leaveSub: "तुम्ही पोहोचण्यापूर्वी हा रस्ता बुडू शकतो. उंच जागी जा आणि 112 वर कॉल करा.", keepsAll: "या मॉडेलमधील कोणत्याही पातळीवर हा रस्ता कोरडा राहतो.", lit: (p) => `दिवे: या रस्त्याचा ${p}% भाग नकाशावर दिवे असलेला नोंदला आहे${p < 30 ? "; बाकीची माहिती नाही. अंधारात टॉर्च घ्या आणि एकटे जाऊ नका" : ""}.`,
    detour: (a, b) => `तुमचा नेहमीचा रस्ता (${b} मिनिटे) पाण्याखाली आहे. या रस्त्याला ${a} मिनिटे लागतील.`, help: "चालत निघू शकत नाही? 112 वर कॉल करा, किंवा शेजाऱ्याला सोबत ठेवा.",
    read: "ऐका", text: "माझे ठिकाण SMS करा", water: "या गल्लीत पाणी दिसत आहे", watered: "नोंद झाली. मार्ग आता ही गल्ली टाळतील.",
    need: { medical: "वैद्यकीय", evacuation: "सुटका", supplies: "अन्न-पाणी" }, people: "माणसे", send: "SOS वापरून पहा (फक्त डेमो)", call: "खऱ्या मदतीसाठी 112 वर कॉल करा",
    saved: "डेमो: फक्त याच फोनमध्ये जतन केले", savedSub: "हे कोणत्याही बचाव पथकाकडे पोहोचत नाही. मदतीसाठी आत्ताच 112 वर कॉल किंवा SMS करा.", sms: "112 ला SMS करा",
    sent: "डेमो: कोणालाही काहीही पाठवले नाही", relayed: (n) => `${n} फोनने ब्लूटूथवरून पुढे पाठवला`, heard: (h) => `${h} टप्प्यांनंतर ऐकला गेला`, unheard: "अजून कोणी ऐकले नाही. लोक हलतील तसे फोन तो पुढे पोहोचवत राहतील.",
    sat: "मदत केंद्रातून उपग्रहाकडे पाठवला", sim: "या प्रोटोटाइपमध्ये मेश आणि उपग्रह सिम्युलेटेड आहेत.",
    calls: "आपत्कालीन क्रमांक", tipsTitle: "पुराच्या वेळी", tips: ["वाहत्या पाण्यातून चालू किंवा गाडी चालवू नका.", "घरात पाणी शिरण्याआधी मेन स्विच बंद करा.", "फक्त उकळलेले किंवा बाटलीबंद पाणी प्या."],
    model: "हा जमिनीच्या उंचीवर आधारित अंदाज आहे, सरकारी इशारा नाही. स्थानिक प्रशासनाच्या सूचना पाळा.",
    dirs: ["उत्तर", "ईशान्य", "पूर्व", "आग्नेय", "दक्षिण", "नैऋत्य", "पश्चिम", "वायव्य"], h: "तास", m: "मिनिटे",
  },
};
const VOICE = { en: "en-IN", hi: "hi-IN", mr: "mr-IN" };
const QUEUE = "argus.queue";
const stored = () => { try { return JSON.parse(localStorage.getItem(QUEUE)) || []; } catch { return []; } };
const store = (items) => localStorage.setItem(QUEUE, JSON.stringify(items));

/* ---------- on-device routing ---------- */
let adjacency;
function graph() {
  if (adjacency) return adjacency;
  const n = X.length, start = new Uint32Array(n + 1);
  for (let e = 0; e < U.length; e++) { start[U[e] + 1]++; start[V[e] + 1]++; }
  for (let i = 0; i < n; i++) start[i + 1] += start[i];
  const fill = start.slice(), edge = new Uint32Array(start[n]);
  for (let e = 0; e < U.length; e++) { edge[fill[U[e]]++] = e; edge[fill[V[e]]++] = e; }
  return (adjacency = { start, edge });
}
/* Cheapest safe way from one junction: unlit streets and low ground cost more than they measure. */
function explore(from, night, dry) {
  const { start, edge } = graph();
  const cost = new Float64Array(X.length).fill(Infinity), via = new Int32Array(X.length).fill(-1);
  const heap = [[0, [].concat(from)[0]]];
  for (const a of [].concat(from)) { cost[a] = 0; if (a !== heap[0][1]) heap.push([0, a]); }
  const push = (item) => {
    let i = heap.push(item) - 1;
    while (i && heap[(i - 1) >> 1][0] > item[0]) { heap[i] = heap[(i - 1) >> 1]; i = (i - 1) >> 1; }
    heap[i] = item;
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= last[0]) break;
        heap[i] = heap[c]; i = c;
      }
      heap[i] = last;
    }
    return top;
  };
  while (heap.length) {
    const [c, a] = pop();
    if (c > cost[a]) continue;
    for (let k = start[a]; k < start[a + 1]; k++) {
      const e = edge[k];
      if (!dry && isClosed(e)) continue;
      const b = U[e] === a ? V[e] : U[e];
      let w = LENGTH[e];
      if (night && UNLIT[e]) w *= 2;
      if (!dry && !BRIDGE[e] && THRESH[e] - S.level < 1) w *= 3;
      if (c + w < cost[b]) { cost[b] = c + w; via[b] = e; push([cost[b], b]); }
    }
  }
  return { cost, via };
}
const dryAt = (node) => !(S.level > 0 && NODE_FLOOD[node] + PASSABLE < S.level);
function pathTo(found, from, targets, kmh, dry) {
  let best = null;
  for (const t of targets) if ((dry || dryAt(t.node)) && found.cost[t.node] < (best ? found.cost[best.node] : Infinity)) best = t;
  if (!best) return null;
  const nodes = [best.node];
  let metres = 0, lit = 0, floods = Infinity, shut = false;
  for (let a = best.node; a !== from;) {
    const e = found.via[a];
    a = U[e] === a ? V[e] : U[e];
    nodes.push(a); metres += LENGTH[e]; if (LIT[e]) lit += LENGTH[e]; floods = Math.min(floods, THRESH[e]); shut ||= isClosed(e);
  }
  nodes.reverse();
  let head = nodes[0];
  for (let i = 1, run = 0; i < nodes.length && run < 200; i++) { run += Math.hypot(X[nodes[i]] - X[head], Y[nodes[i]] - Y[head]); head = nodes[i]; }
  const bearing = (Math.atan2(X[head] - X[from], Y[head] - Y[from]) * 180) / Math.PI;
  return { target: best, nodes, metres, minutes: Math.max(1, Math.round(metres / ((kmh * 1000) / 60))),
           lit: metres ? Math.round((lit / metres) * 100) : 0, floods, shut, heading: Math.round(((bearing + 360) % 360) / 45) % 8 };
}

/* A dry junction whose usual way to hospital is under water but which still has a walkable way round. */
function detourSpot(night) {
  const hospitals = base.facilities.filter((f) => f.kind === "hospital");
  const usual = explore(hospitals.map((f) => f.node), night, true);
  const open = explore(hospitals.filter((f) => dryAt(f.node)).map((f) => f.node), night);
  let best = null, extra = 150;
  for (let node = 0; node < X.length; node += 5) {
    if (!dryAt(node) || !(open.cost[node] < 3500) || open.cost[node] - usual.cost[node] <= extra) continue;
    let shut = false;
    for (let a = node; usual.via[a] >= 0 && !shut;) { const e = usual.via[a]; shut = isClosed(e); a = U[e] === a ? V[e] : U[e]; }
    if (shut) { best = node; extra = open.cost[node] - usual.cost[node]; }
  }
  return best;
}

const titled = (name) => name.replace(/\b\w/g, (c) => c.toUpperCase());

/* ---------- the screen ---------- */
desks.safe = {
  legend: [["#fff", "safest way to hospital"], [C.critical, "usual way, now flooded"], [C.ice, "way to a high-ground school"], ["#fff", "school", true], ["#1e5a86", "flood water"], ["#d5dce1", "hospital", true]],
  lang: "en", spot: null, night: false, slow: false, need: "evacuation", people: 1,
  codes: {}, routes: null, verdict: null, sos: null, note: null,
  colour(e) { return isClosed(e) ? (S.damaged.has(e) ? "#39424a" : WATER_ROAD) : quiet(e); },
  paint: () => markDamage(),
  words() { return WORDS[this.lang]; },
  key() { return this.night ? "night" : this.slow ? "reduced" : "resident"; },
  enter() {
    const key = this.key();
    if (!this.codes[key]) warningsFor(key).then((w) => { this.codes[key] = w.codes; if (S.desk === "safe") this.changed(); }).catch(() => {});
    this.changed();
  },
  reset() { this.routes = null; },
  rate() { this.changed(); },
  surge() { const now = performance.now(); if (now - (this.last || 0) > 350) { this.last = now; this.changed(); } },
  changed() { this.work(); this.render(); headline(); },
  choose(lat, lon) {
    let best = 0, far = Infinity;
    const [x, y] = toXY(lat, lon);
    for (let i = 0; i < X.length; i++) { const d = (X[i] - x) ** 2 + (Y[i] - y) ** 2; if (d < far) { far = d; best = i; } }
    this.spot = { node: best, lat: fromWorld(X[best], Y[best])[0], lon: fromWorld(X[best], Y[best])[1] };
    this.sos = null; this.note = null;
    this.enter();
  },
  example() {
    // a dry day shows nothing, so raise the river until the flood changes someone's way out
    let found = detourSpot(this.night);
    const before = S.level;
    for (const level of [4, 6, 8]) {
      if (found !== null || before >= 1) break;
      S.level = level; found = detourSpot(this.night);
    }
    if (found === null) S.level = before; else if (S.level !== before) setLevel(S.level);
    const place = found === null ? scrubPlaces.find((p) => p.cut_at !== null) || scrubPlaces[0] : null;
    if (found === null && !place) return;
    const [lat, lon] = found === null ? [place.lat, place.lon] : fromWorld(X[found], Y[found]);
    this.choose(lat, lon);
    flyTo(lat, lon, 0.3);
  },
  posts() { return base.facilities.filter((f) => f.kind === "school" && !/unnamed|pre.?school|play.?(school|group)|day.?care|nursery|kids|montessori|kindergarten|creche/i.test(f.name) && NODE_FLOOD[f.node] + PASSABLE > S.level + 3); },
  work() {
    this.routes = null; this.verdict = null;
    if (!this.spot || !base) return;
    const node = this.spot.node, kmh = this.slow ? 2.8 : 4.8;
    const found = explore(node, this.night);
    const hospital = pathTo(found, node, base.facilities.filter((f) => f.kind === "hospital"), kmh);
    const post = pathTo(found, node, this.posts(), kmh);
    const usual = pathTo(explore(node, this.night, true), node, base.facilities.filter((f) => f.kind === "hospital"), kmh, true);
    this.routes = { hospital, post, usual: usual?.shut && hospital ? usual : null };
    const code = this.codes[this.key()]?.[node];
    const hours = code !== undefined && code < 254 ? Math.max(0, (code / 10 - S.level) / S.rate) : Infinity;
    /* the way can go under before a walker gets there, long before the spot itself is cut off */
    const minutesOpen = hospital && hospital.floods < LEVEL_MAX ? ((hospital.floods - S.level) / S.rate) * 60 : Infinity;
    const state = !dryAt(node) ? "flooded" : !hospital ? "cut" : minutesOpen <= hospital.minutes + 15 ? "leave"
      : hours > 0 && hours <= 6 ? "soon" : "ok";
    this.verdict = { state, hours, until: hospital && hospital.floods < LEVEL_MAX ? hospital.floods.toFixed(1) : null };
  },
  headlineText() {
    const t = this.words(), v = this.verdict;
    if (!v) return [t.ask, t.askSub];
    const span = () => { const total = Math.max(1, Math.round(v.hours * 60)), h = Math.floor(total / 60), m = total % 60; return [h ? `${h} ${t.h}` : "", m || !h ? `${m} ${t.m}` : ""].join(" ").trim(); };
    if (v.state === "soon") return [t.soon(span()), t.soonSub];
    if (v.state === "ok") return [t.ok, v.until ? t.okSub(v.until) : t.okFar];
    /* "leave" names somewhere to go, if the way there stays open long enough to walk it */
    const post = v.state === "leave" && this.routes?.post;
    if (post && (post.floods >= LEVEL_MAX || ((post.floods - S.level) / S.rate) * 60 > post.minutes))
      return [t.leave, t.leaveTo(titled(post.target.name), t.dirs[post.heading], post.minutes)];
    return [t[v.state], t[`${v.state}Sub`]];
  },
  status() {
    const [main, sub] = this.headlineText();
    return [main, sub, this.verdict && this.verdict.state !== "ok"];
  },
  render() {
    if (!base) return;
    const t = this.words(), body = $("#safeBody");
    body.lang = this.lang;
    const [main, sub] = this.headlineText();
    const out = [el("p", main, `verdict ${this.verdict?.state || ""}`), el("p", sub, "todo")];
    const check = (key, text) => {
      const label = el("label", null, "check"), box = document.createElement("input");
      box.type = "checkbox"; box.checked = this[key];
      box.onchange = () => { this[key] = box.checked; this.enter(); };
      label.append(box, ` ${text}`); return label;
    };
    const button = (text, onClick, cls) => { const b = el("button", text, cls); b.onclick = onClick; return b; };
    const tools = (...items) => { const d = el("div", null, "tools"); d.append(...items); return d; };
    if (!this.spot) out.push(tools(button(t.example, () => this.example(), "go")));
    const toggles = el("div", null, "checks"); toggles.append(check("night", t.night), check("slow", t.slow));
    out.push(toggles);

    if (this.spot) {
      const read = button(t.read, () => this.speak());
      const sms = el("a", t.text, "box"); sms.href = `sms:?&body=${encodeURIComponent(`${main}. geo:${this.spot.lat.toFixed(5)},${this.spot.lon.toFixed(5)}`)}`;
      out.push(tools(read, sms));
      const { usual, hospital } = this.routes || {};
      if (usual && hospital.minutes > usual.minutes) out.push(el("p", t.detour(hospital.minutes, usual.minutes), "detour"));
      for (const [kind, title] of [["hospital", t.hospital], ["post", t.post]]) {
        const route = this.routes?.[kind], way = el("div", null, "way");
        way.append(el("h4", title));
        if (!route) way.append(el("p", t.none));
        else {
          way.append(el("p", titled(route.target.name), "t"));
          way.append(el("p", t.walk(route.minutes, (route.metres / 1000).toFixed(1), t.dirs[route.heading])));
          way.append(el("p", `${route.floods < LEVEL_MAX ? t.keeps(route.floods.toFixed(1)) : t.keepsAll} ${t.lit(route.lit)}`));
        }
        out.push(way);
      }
      out.push(el("p", t.help, "fine"), this.sosPanel(t, button, tools));
      out.push(tools(button(t.water, () => this.reportWater())));
      if (this.note) out.push(el("p", this.note, "fine"));
    }

    const help = el("div", null, "way");
    help.append(el("h4", t.calls));
    const numbers = tools(...["112", "108", "1077"].map((n) => { const a = el("a", n, "box"); a.href = `tel:${n}`; return a; }));
    help.append(numbers);
    const tips = document.createElement("details");
    tips.append(el("summary", t.tipsTitle), ...t.tips.map((x) => el("p", x, "fine")));
    out.push(help, tips, el("p", t.model, "fine"));
    body.replaceChildren(...out);
  },
  sosPanel(t, button, tools) {
    const bar = el("div", null, "sosbar"), seg = el("div", null, "seg");
    for (const [key, text] of Object.entries(t.need)) seg.append(button(text, () => { this.need = key; this.render(); }, this.need === key ? "on" : ""));
    const stepper = el("div", null, "tools stepper");
    const set = (d) => { this.people = Math.min(20, Math.max(1, this.people + d)); this.render(); };
    stepper.append(el("span", t.people), button("−", () => set(-1)), el("b", this.people), button("+", () => set(1)));
    bar.append(seg, stepper, tools(button(t.send, () => this.send(), "sos")));
    const s = this.sos;
    if (s) {
      const steps = el("div", null, "steps");
      const line = (bold, text, bad) => { const p = el("p", null, bad ? "bad" : ""); p.append(el("b", bold)); if (text) p.append(` ${text}`); steps.append(p); };
      if (s.queued) {
        line(t.saved, t.savedSub);
        const sms = el("a", t.sms, "box"); sms.href = `sms:112?&body=${encodeURIComponent(s.message)}`;
        bar.append(steps, el("div", s.message, "hex"), tools(sms));
      } else {
        line(t.sent, "", true); line("", s.message); line(t.relayed(s.phones_reached));
        if (s.heard) { line(t.heard(s.hops)); line(t.sat, `${s.satellite.bytes} B`); } else line(t.unheard, "", true);
        const call = el("a", t.call, "box"); call.href = "tel:112";
        bar.append(steps, el("p", t.sim, "fine"), tools(call));
      }
    }
    return bar;
  },
  async send() {
    const body = { ...payload(), lat: this.spot.lat, lon: this.spot.lon, need: this.need, people: this.people };
    const message = `🆘 ${this.need}, ${this.people} ${this.people > 1 ? "people" : "person"} geo:${this.spot.lat.toFixed(5)},${this.spot.lon.toFixed(5)}`;
    try {
      if (!S.online) throw new Error("offline");
      this.sos = { ...(await api("/api/sos", body)), born: performance.now() };
    } catch {
      store([...stored(), { path: "/api/sos", body }]);
      this.sos = { queued: true, message };
    }
    this.render();
  },
  async reportWater() {
    const { lat, lon, node } = this.spot, { start, edge } = graph();
    for (let k = start[node]; k < start[node + 1]; k++) S.damaged.add(edge[k]);
    this.note = this.words().watered;
    const body = { lat, lon, text: "Road flooded and blocked", ...{ water_level: S.level } };
    if (S.online) api("/api/report", body).catch(() => store([...stored(), { path: "/api/report", body }]));
    else store([...stored(), { path: "/api/report", body }]);
    pins.push({ lat, lon });
    if (S.online) refresh(); else { forget(); this.changed(); }
  },
  speak() {
    const t = this.words(), [main, sub] = this.headlineText(), route = this.routes?.hospital || this.routes?.post;
    const way = route ? `${route.target.name}. ${t.walk(route.minutes, (route.metres / 1000).toFixed(1), t.dirs[route.heading])}` : "";
    const say = new SpeechSynthesisUtterance([main, sub, way].join(". ").replace(/·/g, ","));
    const voices = speechSynthesis.getVoices(), find = (code) => voices.find((v) => v.lang.replace("_", "-").startsWith(code));
    const voice = find(VOICE[this.lang]) || find(this.lang) || (this.lang === "mr" ? find("hi-IN") : null);
    if (voice) say.voice = voice;
    say.lang = voice?.lang || VOICE[this.lang];
    speechSynthesis.cancel(); speechSynthesis.speak(say);
  },
  click(lat, lon) { this.choose(lat, lon); },
  draw(now) {
    drawFacilities(S.assess);
    const line = (nodes, style, width, dash = []) => {
      ctx.strokeStyle = style; ctx.lineWidth = width; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.setLineDash(dash); ctx.lineDashOffset = -now / 40;
      ctx.beginPath(); nodes.forEach((n, i) => ctx[i ? "lineTo" : "moveTo"](...toScreen(X[n], Y[n]))); ctx.stroke(); ctx.setLineDash([]);
    };
    const { hospital: h, post: p, usual } = this.routes || {};
    if (usual) line(usual.nodes, C.critical, 3, [7, 7]);
    if (p) { line(p.nodes, C.ice, 2.5, [8, 6]); const [x, y] = screenLL(p.target.lat, p.target.lon); ctx.fillStyle = "#fff"; ctx.fillRect(x - 5, y - 5, 10, 10); label("school", x, y - 11, C.ice); }
    if (h) { line(h.nodes, "#000", 7); line(h.nodes, "#fff", 3.5); const [x, y] = screenLL(h.target.lat, h.target.lon); brackets(x, y, 12, "#fff"); label(h.target.name.replace(/\b\w/g, (c) => c.toUpperCase()), x, y + 24, "#fff", 12, 700); }
    if (this.spot) {
      const [x, y] = screenLL(this.spot.lat, this.spot.lon);
      pulse(x, y, now, this.verdict?.state === "ok" ? C.ice : C.critical);
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
      label("you", x, y - 12, "#fff", 12, 700);
    }
    if (this.sos && !this.sos.queued) drawSos(this.sos, now);
  },
};

async function flushSos() {
  const items = stored();
  if (!items.length || !S.online) return;
  store([]);
  let sent = 0;
  for (const item of items) {
    try {
      const res = await api(item.path, item.body);
      sent++;
      if (item.path === "/api/sos") { desks.safe.sos = { ...res, born: performance.now() }; desks.safe.render(); }
    } catch { store([...stored(), item]); }
  }
  if (sent) toast(`Connection back. ${sent} saved ${sent > 1 ? "messages" : "message"} sent.`);
}

function bindSafe() {
  $$("#langs button").forEach((b) => (b.onclick = () => {
    desks.safe.lang = b.dataset.lang;
    $$("#langs button").forEach((x) => x.classList.toggle("on", x === b));
    desks.safe.changed();
  }));
}
