"use strict";
/* The public flood page. Everything runs on the phone from data/valley.{json,png}:
   no server, no account, no network once the page has been opened once. */

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const TEXT = {
  en: {
    introWhen: "26 August 2026 · Trishuli valley, Nepal",
    introHead: "The warning text came 5 minutes before the water.",
    introBody: "ARGUS is a flood warning for an ordinary phone. It tells you how long you have and where to walk, and it keeps working when the internet is gone.",
    n1: "25 min", n1b: "of warning at Betrawati, instead of 5",
    n2: "87%", n2b: "of spots in the water's path could walk out, instead of 52%",
    n3: "5 digits", n3b: "carry the whole warning, by shout, radio or one SMS",
    introPlay: "▶ Watch what happened",
    introNote: "Model results from public data. Not a live warning.",
    sub: "Flood warning for everyone · Trishuli valley, Nepal", control: "City control room ↗",
    online: "online", offline: "offline · still working",
    replayTag: "Replay of the 26 August 2026 Nepal flood. Not a live warning.",
    tabSafe: "Am I safe?", tabStory: "What happened", tabAfter: "After the flood",
    where: "Where are you?", gps: "◎ Use my location", tap: "or tap the map",
    go: "Move uphill now", gone: "The water is here. Climb.", near: "Too close. Move higher.", ok: "You are above the water",
    upstream: "This flood does not reach you",
    when: (t, n) => `Water reaches you at ${t}, in ${n} minutes.`, whenGone: (t) => `Water reached this spot at about ${t}.`,
    walk: (dir, climb, m, min) => `Walk ${dir}, ${m} m (${climb} m up). About ${min} minutes.`,
    noPath: "No mapped path to higher ground. Climb straight up, away from the river.",
    late: "The path takes longer than you have. Leave the path and climb straight up.",
    ruleGo: "Do not cross any bridge. Do not go back for belongings. Shout to your neighbours.",
    ruleOk: "Stay where you are. Do not go down to the river to look.",
    ruleNear: "The height data is only good to about 10 m, so do not take the chance.",
    police: "Call police 100", ambulance: "Ambulance 102", sms: "Text my location", speak: "🔊 Read aloud",
    help: (lat, lon, code) => `HELP. Flood. I am at ${lat}, ${lon}. Warning code ${code}.`,
    codeTitle: "The whole warning is 5 numbers",
    codeHow: "Say it on the radio, shout it, send it in one SMS. Anyone who types it gets their own directions, with no internet.",
    codeGo: "Show my way", codeErr: "That code is not valid. Check the numbers.",
    meaning: (t, where, size) => `Means: ${size} flood, started ${t} at ${where}.`,
    sizeQ: "What if the flood were", small: "Smaller", aug: "26 Aug", big: "Bigger",
    sizes: ["a smaller", "a 26 August sized", "a bigger"], n: "north", dirs: ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"],
    origins: ["the avalanche by the China border", "upper Bhote Koshi", "Syabrubesi", "below Syabrubesi", "Mailung", "below Mailung", "Betrawati", "Trishuli"],
    storyTitle: "26 August 2026, a dry morning",
    timeline: ["Ice and rock fall near the border. A wall of water starts down the valley. No rain.",
      "The river gauge at Syabrubesi stops sending.", "ARGUS rule: five silent minutes, raise the alarm.",
      "Official text message goes out.", "Water at Betrawati. Its gauge stops too.", "Water reported at Galchhi, far downstream."],
    toll: "More than a thousand people died. At least 19 bridges and about 40 km of road were swept away on the first day.",
    silence: "Silence is the alarm.",
    silenceHow: "A river gauge that suddenly goes quiet may have just been destroyed. ARGUS treats that as a warning, without waiting for a reading.",
    colSms: "Official text, 09:15", colArgus: "ARGUS alarm, 08:55", rowTime: "Time Betrawati had", min: "min",
    rowPct: (n) => `Of ${n} mapped spots in the water's path, how many could walk out`,
    anywhere: "It needs only free satellite heights and OpenStreetMap, which cover the whole world. A new valley needs a new data file and local gauge times, not a new app.",
    silenceHonest: "Model result, not proof. A silent gauge can also be a fault, so the alarm should say “get ready and confirm upstream”. It assumes people start walking 5 minutes after they hear.",
    afterTitle: "Which road to rebuild first?", afterWhat: "Villages that still have a road to a hospital or clinic:",
    pBefore: "Before the flood", pFlood: "After the flood", pNearest: "Same repair work, nearest road first", pArgus: "Same repair work, ARGUS order",
    planNote: (cut) => `${cut} villages are cut off. With one road per valley there is no detour: they are not delayed, they are isolated. ARGUS first mends the stretches that reconnect people, not the ones closest to the depot:`,
    topItem: (near, m, bridge) => `${near}: ${m} m of road${bridge ? " with a bridge" : ""}`,
    scSafe: "SC-1: keeping people able to reach safety and help when roads and bridges fail.",
    scStory: "SC-1: the failure is simulated on a real map, and the gain is measured against what was actually done.",
    scAfter: "SC-1: access to essential places before and after a recovery plan, against a baseline.",
    aboutTitle: "Data and limits",
    about: "Heights: SRTM 30 m. Roads, paths, bridges, places: © OpenStreetMap contributors (ODbL).\nTimes: reported gauge and message times of 26 August 2026. Wave heights are estimates.\nThe model floods ground by its height above the river. It is not a hydraulic simulation, and it misses some places that were hit, including Syabrubesi village, where the height data is too coarse.\nThis is a prototype. In a real flood follow the authorities, and if in doubt go up.",
    valley: "Valley", lWater: "water", lPath: "in the water's path", lRoute: "your way up", lCut: "road washed out",
    outside: "You are outside this map. It covers the Trishuli valley. Tap the map to try a spot.",
    water: "water", safeHere: "safe ground", silent: "gauge silent",
  },
  ne: {
    introWhen: "२६ अगस्ट २०२६ · त्रिशूली उपत्यका, नेपाल",
    introHead: "चेतावनी सन्देश पानी आउनुभन्दा ५ मिनेट अघि मात्र आयो।",
    introBody: "ARGUS साधारण फोनमा चल्ने बाढी चेतावनी हो। तपाईंसँग कति समय छ र कता हिँड्ने भनेर बताउँछ, र इन्टरनेट नहुँदा पनि चल्छ।",
    n1: "२५ मिनेट", n1b: "बेत्रावतीमा चेतावनीको समय, ५ मिनेटको सट्टा",
    n2: "८७%", n2b: "पानीको बाटोमा परेका ठाउँबाट हिँडेर निस्कन सकिने, ५२% को सट्टा",
    n3: "५ अंक", n3b: "मा पूरै चेतावनी: कराएर, रेडियोबाट वा एउटा SMS मा",
    introPlay: "▶ के भएको थियो हेर्नुहोस्",
    introNote: "सार्वजनिक डाटामा आधारित मोडेलको नतिजा। यो प्रत्यक्ष चेतावनी होइन।",
    sub: "सबैका लागि बाढी चेतावनी · त्रिशूली उपत्यका, नेपाल", control: "सहर नियन्त्रण कक्ष ↗",
    online: "अनलाइन", offline: "अफलाइन · चलिरहेको छ",
    replayTag: "२६ अगस्ट २०२६ को नेपाल बाढीको पुनरावृत्ति। यो हालको चेतावनी होइन।",
    tabSafe: "म सुरक्षित छु?", tabStory: "के भयो?", tabAfter: "बाढीपछि",
    where: "तपाईं कहाँ हुनुहुन्छ?", gps: "◎ मेरो स्थान", tap: "वा नक्सामा छुनुहोस्",
    go: "अहिले नै माथि जानुहोस्", gone: "पानी आइपुग्यो। माथि चढ्नुहोस्।", near: "धेरै नजिक। अझ माथि जानुहोस्।", ok: "तपाईं पानीभन्दा माथि हुनुहुन्छ",
    upstream: "यो बाढी तपाईंसम्म आउँदैन",
    when: (t, n) => `पानी ${t} बजे तपाईंकहाँ पुग्छ, ${n} मिनेटमा।`, whenGone: (t) => `पानी करिब ${t} बजे यहाँ पुग्यो।`,
    walk: (dir, climb, m, min) => `${dir}तिर ${m} मिटर हिँड्नुहोस् (${climb} मिटर माथि)। करिब ${min} मिनेट।`,
    noPath: "माथि जाने बाटो नक्सामा छैन। खोलाबाट टाढा सिधै उकालो चढ्नुहोस्।",
    late: "बाटो हिँड्न समय पुग्दैन। बाटो छोडेर सिधै माथि चढ्नुहोस्।",
    ruleGo: "कुनै पनि पुल नतर्नुहोस्। सामान लिन नफर्कनुहोस्। छिमेकीलाई कराएर बोलाउनुहोस्।",
    ruleOk: "जहाँ हुनुहुन्छ त्यहीँ बस्नुहोस्। हेर्न खोलातिर नझर्नुहोस्।",
    ruleNear: "उचाइको तथ्याङ्क करिब १० मिटरसम्म मात्र सही छ। जोखिम नलिनुहोस्।",
    police: "प्रहरी १००", ambulance: "एम्बुलेन्स १०२", sms: "मेरो स्थान SMS गर्ने", speak: "🔊 पढेर सुनाउनुहोस्",
    help: (lat, lon, code) => `मदत चाहियो। बाढी। म ${lat}, ${lon} मा छु। चेतावनी कोड ${code}।`,
    codeTitle: "पूरा चेतावनी ५ अंकमा",
    codeHow: "रेडियोमा भन्नुहोस्, कराउनुहोस्, एउटा SMS मा पठाउनुहोस्। कोड हाल्ने जो कोहीले इन्टरनेट बिना आफ्नै बाटो पाउँछन्।",
    codeGo: "मेरो बाटो", codeErr: "कोड मिलेन। अंक फेरि जाँच्नुहोस्।",
    meaning: (t, where, size) => `अर्थ: ${size} बाढी, ${t} बजे ${where} बाट सुरु।`,
    sizeQ: "बाढी यस्तो भए", small: "सानो", aug: "२६ अगस्ट", big: "ठूलो",
    sizes: ["सानो", "२६ अगस्ट जत्रो", "ठूलो"], dirs: ["उत्तर", "उत्तर-पूर्व", "पूर्व", "दक्षिण-पूर्व", "दक्षिण", "दक्षिण-पश्चिम", "पश्चिम", "उत्तर-पश्चिम"],
    origins: ["चीन सीमा नजिकको हिमपहिरो", "माथिल्लो भोटेकोशी", "स्याफ्रुबेसी", "स्याफ्रुबेसी तल", "मैलुङ", "मैलुङ तल", "बेत्रावती", "त्रिशूली"],
    storyTitle: "२६ अगस्ट २०२६, पानी नपरेको बिहान",
    timeline: ["सीमा नजिक हिउँ र चट्टान खस्यो। पानीको पर्खाल तलतिर बग्न थाल्यो। वर्षा थिएन।",
      "स्याफ्रुबेसीको नदी मापन केन्द्रबाट सङ्केत आउन बन्द भयो।", "ARGUS नियम: पाँच मिनेट मौन भए, अलार्म।",
      "सरकारी SMS पठाइयो।", "बेत्रावतीमा पानी पुग्यो। त्यहाँको मापन केन्द्र पनि बन्द भयो।", "धेरै तल गल्छीमा पानी पुगेको खबर आयो।"],
    toll: "एक हजारभन्दा बढीको ज्यान गयो। पहिलो दिन नै कम्तीमा १९ पुल र करिब ४० किमी सडक बगायो।",
    silence: "मौनता नै अलार्म हो।",
    silenceHow: "अचानक चुप लागेको नदी मापन केन्द्र भर्खरै बगाएको हुन सक्छ। ARGUS ले अर्को रिडिङ नपर्खी त्यसैलाई चेतावनी मान्छ।",
    colSms: "सरकारी SMS, ०९:१५", colArgus: "ARGUS अलार्म, ०८:५५", rowTime: "बेत्रावतीसँग भएको समय", min: "मिनेट",
    rowPct: (n) => `पानीको बाटोका ${n} ठाउँमध्ये हिँडेर जोगिन सक्ने`,
    anywhere: "यसलाई निःशुल्क स्याटेलाइट उचाइ र OpenStreetMap मात्र चाहिन्छ, जुन संसारभर उपलब्ध छन्। नयाँ उपत्यकाका लागि नयाँ तथ्याङ्क फाइल र मापन समय चाहिन्छ, नयाँ एप होइन।",
    silenceHonest: "यो मोडेलको नतिजा हो, प्रमाण होइन। यन्त्र बिग्रेर पनि मौन हुन सक्छ, त्यसैले अलार्मले “तयार हुनुहोस्, माथितिर फोन गरी पक्का गर्नुहोस्” भन्नुपर्छ। सुनेको ५ मिनेटमा हिँड्न थालिन्छ भन्ने मानिएको छ।",
    afterTitle: "पहिले कुन सडक बनाउने?", afterWhat: "अस्पताल वा क्लिनिकसम्म सडक भएका गाउँ:",
    pBefore: "बाढी अघि", pFlood: "बाढी पछि", pNearest: "उही मर्मत, नजिकको सडक पहिले", pArgus: "उही मर्मत, ARGUS क्रम",
    planNote: (cut) => `${cut} गाउँ सम्पर्कविहीन छन्। उपत्यकामा एउटै सडक हुँदा अर्को बाटो हुँदैन। ARGUS ले पहिले मान्छेलाई फेरि जोड्ने खण्ड मर्मत गर्छ:`,
    topItem: (near, m, bridge) => `${near}: ${m} मिटर सडक${bridge ? " र पुल" : ""}`,
    scSafe: "SC-1: सडक र पुल भत्किँदा पनि मान्छे सुरक्षित ठाउँ र मदतसम्म पुग्न सकून्।",
    scStory: "SC-1: वास्तविक नक्सामा क्षति देखाइएको छ र सुधार मापन गरिएको छ।",
    scAfter: "SC-1: पुनर्स्थापना योजना अघि र पछि अत्यावश्यक सेवामा पहुँच।",
    aboutTitle: "तथ्याङ्क र सीमा",
    about: "उचाइ: SRTM 30 m। सडक र ठाउँ: © OpenStreetMap योगदानकर्ता।\nसमय: २६ अगस्ट २०२६ का सार्वजनिक विवरण। पानीको उचाइ अनुमान हो।\nयो मोडेल जलविज्ञान सिमुलेसन होइन र क्षति भएका केही ठाउँ छुट्छन्, जस्तै स्याफ्रुबेसी गाउँ।\nयो नमुना हो। वास्तविक बाढीमा अधिकारीको निर्देशन मान्नुहोस्, शंका लागे माथि जानुहोस्।",
    valley: "पूरा", lWater: "पानी", lPath: "पानीको बाटो", lRoute: "तपाईंको बाटो", lCut: "बगेको सडक",
    outside: "तपाईं यो नक्साभन्दा बाहिर हुनुहुन्छ। नक्सामा छोएर हेर्नुहोस्।",
    water: "पानी", safeHere: "सुरक्षित", silent: "यन्त्र मौन",
  },
};

const SIZES = [0.6, 1.0, 1.4];
const ORIGIN_KM = [0, 27, 33.6, 42, 51, 58, 65, 73];
const DAMM = ["0317598642", "7092154863", "4206871359", "1750983426", "6123045978",
  "3674209581", "5869720134", "8945362017", "9438617205", "2581436790"];
const PLACES = [
  { id: "betrawati", en: "Betrawati riverside", ne: "बेत्रावती किनार", at: [27.9713, 85.1800], low: true },
  { id: "trishuli", en: "Trishuli bazar", ne: "त्रिशूली बजार", at: [27.9232, 85.1480], low: true },
  { id: "mailung", en: "Mailung", ne: "मैलुङ", at: [28.0755, 85.2085], low: true },
  { id: "dhunche", en: "Dhunche (high town)", ne: "धुन्चे", at: [28.1105, 85.2980] },
  { id: "bidur", en: "Bidur", ne: "विदुर", at: [27.8950, 85.1460] },
];

let lang = localStorage.getItem("lang") || (navigator.language.startsWith("ne") ? "ne" : "en");
let D, pix, G;                                     // data, raster pixels, walking graph
const state = { tab: "safe", clock: 535, size: 1, origin: 0, release: 515, spot: null, chip: "betrawati", plan: "pFlood", live: false };

const tx = () => TEXT[lang];
const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.floor(m % 60)).padStart(2, "0")}`;

function interp(x, xs, ys) {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++)
    if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
  return ys[ys.length - 1];
}

const waveHeight = (km, size = state.size) => interp(km, D.wave.height_km, D.wave.height_m) * SIZES[size];
const travel = (km) => interp(km, D.wave.arrive_km, D.wave.arrive_min);
const arrival = (km) => state.release + travel(km) - travel(ORIGIN_KM[state.origin]);
const front = () => {
  const since = state.clock - state.release + travel(ORIGIN_KM[state.origin]);
  return state.clock <= state.release ? ORIGIN_KM[state.origin] : interp(since, D.wave.arrive_min, D.wave.arrive_km);
};

/* ---------------------------------------------------------------- the 5-digit code */

function check(digits) {
  let c = 0;
  for (const d of digits) c = +DAMM[c][+d];
  return c;
}
function encode() {
  const value = Math.floor(state.release / 5) * 24 + state.size * 8 + state.origin;
  const body = String(value).padStart(4, "0");
  return body + check(body);
}
function decode(code) {
  if (!/^\d{5}$/.test(code) || check(code) !== 0) return null;
  const value = +code.slice(0, 4);
  if (value >= 288 * 24) return null;
  return { release: Math.floor(value / 24) * 5, size: Math.floor(value / 8) % 3, origin: value % 8 };
}

/* ---------------------------------------------------------------- walking to safety */

function buildGraph() {
  const { nodes: N, edges: E } = D, n = N.lat.length;
  const lat = N.lat.map((v) => v / 1e5), lon = N.lon.map((v) => v / 1e5), km = N.km.map((v) => v / 10);
  const next = Array.from({ length: n }, () => []);
  E.u.forEach((u, e) => { const v = E.v[e]; next[u].push([v, e]); next[v].push([u, e]); });
  const over = new Uint8Array(n);
  N.over.forEach((i) => { over[i] = 1; });
  return { n, lat, lon, km, z: N.z, hand: N.hand, next, over };
}

const metres = (a, b, c, d) => Math.hypot((a - c) * 111320, (b - d) * 98300);

function nearestNode(lat, lon, pass = () => true) {
  let best = -1, dist = Infinity;
  for (let i = 0; i < G.n; i++) {
    const d = metres(lat, lon, G.lat[i], G.lon[i]);
    if (d < dist && !G.over[i] && pass(i)) { best = i; dist = d; }
  }
  return { i: best, dist };
}

class Heap {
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

const isSafe = (i) => !G.over[i] && (G.km[i] < ORIGIN_KM[state.origin] || G.hand[i] >= waveHeight(G.km[i]) + D.wave.clear);

/* Quickest walk (Tobler's hiking speed) to ground clear of the water, never over a bridge. */
function escape(start) {
  const best = new Map([[start, 0]]), from = new Map(), heap = new Heap();
  heap.push(0, start);
  while (heap.a.length) {
    const [t, u] = heap.pop();
    if (t > best.get(u)) continue;
    if (isSafe(u)) {
      const path = [u];
      while (path[0] !== start) path.unshift(from.get(path[0]));
      let length = 0;
      for (let i = 1; i < path.length; i++) length += metres(G.lat[path[i - 1]], G.lon[path[i - 1]], G.lat[path[i]], G.lon[path[i]]);
      return { path, minutes: t, length, climb: G.z[u] - G.z[start] };
    }
    for (const [v, e] of G.next[u]) {
      if (D.edges.bridge[e] >= 0) continue;
      const m = D.edges.m[e], slope = Math.max(-0.7, Math.min(0.7, (G.z[v] - G.z[u]) / m));
      const cost = t + (m / 1000 / (6 * Math.exp(-3.5 * Math.abs(slope + 0.05)))) * 60;
      if (cost < (best.get(v) ?? Infinity)) { best.set(v, cost); from.set(v, u); heap.push(cost, v); }
    }
  }
  return null;
}

/* What to tell the person at state.spot. */
function judge() {
  const s = state.spot, km = s.km;
  const out = { kind: "ok", arrive: arrival(km), route: null };
  if (km < ORIGIN_KM[state.origin]) return { ...out, kind: "upstream" };
  const margin = s.hand - waveHeight(km);
  if (margin >= D.wave.clear) return out;
  out.kind = margin < 0 ? "go" : "near";
  if (s.node >= 0) out.route = escape(s.node);
  return out;
}

/* ---------------------------------------------------------------- choosing a spot */

function chooseNode(i) {
  state.spot = { node: i, lat: G.lat[i], lon: G.lon[i], km: G.km[i], hand: G.hand[i] };
}
/* A typical spot, not a hand-picked one: of the mapped points in the water's path near the town,
   the one whose walk out takes the middle amount of time. */
function choosePlace(p) {
  let node = nearestNode(...p.at).i;
  if (p.low) {
    const size = state.size, walks = [];
    state.size = 1;
    for (let i = 0; i < G.n; i++) {
      if (G.over[i] || !(G.hand[i] < waveHeight(G.km[i])) || metres(...p.at, G.lat[i], G.lon[i]) > 700) continue;
      const r = escape(i);
      if (r) walks.push([r.minutes, i]);
    }
    state.size = size;
    if (walks.length) node = walks.sort((a, b) => a[0] - b[0])[walks.length >> 1][1];
  }
  chooseNode(node);
  state.chip = p.id;
}
function chooseLatLon(lat, lon) {
  state.chip = null;
  const near = nearestNode(lat, lon);
  if (near.dist < 150) return chooseNode(near.i);
  const [south, west, north, east] = D.box, [w, h] = D.image;
  const x = Math.round((lon - west) / (east - west) * (w - 1)), y = Math.round((north - lat) / (north - south) * (h - 1));
  const k = 4 * (y * w + x);
  state.spot = { node: -1, lat, lon, km: pix[k + 2], hand: pix[k + 1] === 255 ? 999 : pix[k + 1] };
}

/* ---------------------------------------------------------------- map */

const map = $("#map"), ctx = map.getContext("2d");
const land = document.createElement("canvas");
const view = { x: 0, y: 0, k: 1 };                 // image pixel at the centre, screen pixels per image pixel
let landKey = "";

const toImage = (lat, lon) => {
  const [south, west, north, east] = D.box, [w, h] = D.image;
  return [(lon - west) / (east - west) * w, (north - lat) / (north - south) * h];
};
const toScreen = (lat, lon) => {
  const [x, y] = toImage(lat, lon);
  return [(x - view.x) * view.k + map.clientWidth / 2, (y - view.y) * view.k + map.clientHeight / 2];
};
const fromScreen = (sx, sy) => {
  const [south, west, north, east] = D.box, [w, h] = D.image;
  const x = (sx - map.clientWidth / 2) / view.k + view.x, y = (sy - map.clientHeight / 2) / view.k + view.y;
  return [north - y / h * (north - south), west + x / w * (east - west)];
};

function fit(points, minKm = 2.4) {
  const xy = points.map(([a, b]) => toImage(a, b));
  const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
  const [south, , north] = D.box;
  const min = minKm / ((north - south) * 111.32 / D.image[1]);
  view.x = (Math.min(...xs) + Math.max(...xs)) / 2;
  view.y = (Math.min(...ys) + Math.max(...ys)) / 2;
  view.k = Math.min(map.clientWidth / Math.max(min, (Math.max(...xs) - Math.min(...xs)) * 1.6),
    map.clientHeight / Math.max(min, (Math.max(...ys) - Math.min(...ys)) * 1.6));
}
const fitValley = () => fit([[28.2, 85.33], [27.87, 85.12]]);

function paintLand(reach) {
  const key = `${reach.toFixed(1)}|${state.size}|${state.origin}`;
  if (key === landKey) return;
  landKey = key;
  const [w, h] = D.image, out = new ImageData(w, h), a = out.data;
  const top = ORIGIN_KM[state.origin];
  const height = Array.from({ length: 256 }, (_, km) => waveHeight(km));
  for (let i = 0; i < w * h * 4; i += 4) {
    const shade = (pix[i] / 255) ** 1.6, hand = pix[i + 1], km = pix[i + 2];
    let r = 4 + shade * 38, g = 6 + shade * 46, b = 8 + shade * 52;
    if (hand !== 255 && km >= top && hand < height[km]) {
      if (km <= reach) { r = 34 + shade * 40; g = 112 + shade * 50; b = 170 + shade * 50; }
      else { r = 96 + shade * 36; g = 50 + shade * 26; b = 28 + shade * 18; }
    }
    a[i] = r; a[i + 1] = g; a[i + 2] = b; a[i + 3] = 255;
  }
  land.width = w; land.height = h;
  land.getContext("2d").putImageData(out, 0, 0);
}

function strokeEdges(pick, colour, width) {
  ctx.beginPath();
  const W = map.clientWidth, H = map.clientHeight, E = D.edges;
  for (let e = 0; e < E.u.length; e++) {
    if (!pick(e)) continue;
    const u = E.u[e], v = E.v[e];
    const [x1, y1] = toScreen(G.lat[u], G.lon[u]), [x2, y2] = toScreen(G.lat[v], G.lon[v]);
    if (Math.max(x1, x2) < 0 || Math.min(x1, x2) > W || Math.max(y1, y2) < 0 || Math.min(y1, y2) > H) continue;
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  }
  ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke();
}

function label(text, x, y, colour = "#fff", size = 12) {
  ctx.font = `600 ${size}px "Helvetica Neue","Kohinoor Devanagari",sans-serif`;
  ctx.lineWidth = 4; ctx.strokeStyle = "rgba(0,0,0,.85)"; ctx.strokeText(text, x, y);
  ctx.fillStyle = colour; ctx.fillText(text, x, y);
}
function dot(x, y, r, fill, ring) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
  ctx.fillStyle = fill; ctx.fill();
  if (ring) { ctx.lineWidth = 2; ctx.strokeStyle = ring; ctx.stroke(); }
}

const midKm = (e) => (G.km[D.edges.u[e]] + G.km[D.edges.v[e]]) / 2;
const lostAt = (e, size) => D.edges.cut[e] / 10 < waveHeight(midKm(e), size);

/* Villages that can still drive to a hospital or clinic when the flood cut the roads and `rebuilt` is repaired. */
function connectedVillages(damaged, rebuilt) {
  const fixed = new Set(rebuilt), seen = new Uint8Array(G.n), queue = [...D.recovery.hospitals];
  queue.forEach((i) => { seen[i] = 1; });
  for (let q = 0; q < queue.length; q++)
    for (const [v, e] of G.next[queue[q]]) {
      if (seen[v] || D.edges.kind[e] !== 2 || (damaged && !fixed.has(e) && lostAt(e, 1))) continue;
      seen[v] = 1; queue.push(v);
    }
  return { seen, count: D.recovery.base.filter((i) => seen[i]).length };
}

function planState(key) {
  return connectedVillages(key !== "pBefore", key === "pNearest" ? D.recovery.plans.nearest : key === "pArgus" ? D.recovery.plans.argus : []);
}

function draw() {
  const dpr = window.devicePixelRatio || 1, W = map.clientWidth, H = map.clientHeight;
  if (map.width !== Math.round(W * dpr) || map.height !== Math.round(H * dpr)) { map.width = W * dpr; map.height = H * dpr; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  const after = state.tab === "after";
  const reach = after ? 98 : front();
  paintLand(reach);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(land, W / 2 - view.x * view.k, H / 2 - view.y * view.k, land.width * view.k, land.height * view.k);
  ctx.lineCap = "round";
  const top = ORIGIN_KM[state.origin], size = after ? 1 : state.size;
  const gone = (e) => midKm(e) >= top && midKm(e) <= reach && lostAt(e, size);
  const close = view.k > 9;
  if (close) strokeEdges((e) => D.edges.kind[e] === 1, "rgba(150,165,175,.28)", 1);
  strokeEdges((e) => D.edges.kind[e] === 2, "rgba(170,184,194,.55)", close ? 2 : 1);

  ctx.beginPath();
  D.river.forEach(([a, b], i) => { const [x, y] = toScreen(a, b); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.strokeStyle = "rgba(138,203,241,.55)"; ctx.lineWidth = 1.5; ctx.stroke();
  if (!close && !after) { traceRiver(reach, 98); ctx.strokeStyle = "rgba(255,138,74,.45)"; ctx.lineWidth = 5; ctx.stroke(); }
  if (!close && !after && state.clock > state.release) { traceRiver(top, reach); ctx.strokeStyle = "#4aa3dd"; ctx.lineWidth = 7; ctx.stroke(); }

  const rebuilt = after ? new Set(state.plan === "pArgus" ? D.recovery.plans.argus : state.plan === "pNearest" ? D.recovery.plans.nearest : []) : new Set();
  if (!after || state.plan !== "pBefore") {
    strokeEdges((e) => gone(e) && !rebuilt.has(e) && (close || D.edges.kind[e] === 2), "#dc3c3d", close ? 3 : 2);
    if (after) strokeEdges((e) => rebuilt.has(e), "#38d16a", 5);
  }

  for (const p of D.places) {
    const [x, y] = toScreen(p.lat, p.lon);
    if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
    if (p.kind === "health") {
      ctx.fillStyle = "#000"; ctx.fillRect(x - 6, y - 6, 12, 12);
      ctx.fillStyle = "#fff"; ctx.fillRect(x - 1.5, y - 5, 3, 10); ctx.fillRect(x - 5, y - 1.5, 10, 3);
    } else if (p.kind === "school" && view.k > 14) { ctx.fillStyle = "#c9b27a"; ctx.fillRect(x - 3, y - 3, 6, 6); }
  }

  if (after) {
    const { seen } = planState(state.plan);
    const base = new Set(D.recovery.base);
    for (const p of D.places) {
      if (p.kind !== "village" || !base.has(p.node)) continue;
      const [x, y] = toScreen(p.lat, p.lon);
      dot(x, y, 6, seen[p.node] ? "#38d16a" : "#dc3c3d", "#000");
      if (!seen[p.node]) label((lang === "ne" && p.ne) || p.name, x + 9, y + 4, "#ff6b6c");
    }
  } else {
    for (const p of PLACES) {
      const [x, y] = toScreen(...p.at);
      if (p.id !== state.chip) { dot(x, y, 3, "#d5dce1"); label(p[lang], x + 7, y + 4, "#d5dce1", 11); }
    }
    if (state.tab === "safe") drawRoute();
    drawFront(reach);
  }
}

function traceRiver(from, to) {
  ctx.beginPath();
  let started = false;
  for (const [a, b, km] of D.river) {
    if (km < from || km > to) continue;
    const [x, y] = toScreen(a, b);
    started ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    started = true;
  }
  ctx.lineJoin = "round";
}

function drawRoute() {
  if (!state.spot) return;
  const v = judge(), s = state.spot;
  const [x, y] = toScreen(s.lat, s.lon);
  if (v.route) {
    ctx.beginPath();
    v.route.path.forEach((i, n) => { const [a, b] = toScreen(G.lat[i], G.lon[i]); n ? ctx.lineTo(a, b) : ctx.moveTo(a, b); });
    ctx.strokeStyle = "#000"; ctx.lineWidth = 8; ctx.stroke();
    ctx.strokeStyle = "#38d16a"; ctx.lineWidth = 4; ctx.setLineDash([9, 6]); ctx.stroke(); ctx.setLineDash([]);
    const end = v.route.path[v.route.path.length - 1];
    const [a, b] = toScreen(G.lat[end], G.lon[end]);
    dot(a, b, 8, "#38d16a", "#000"); label(tx().safeHere, a + 12, b - 8, "#38d16a", 13);
  }
  dot(x, y, 9, v.kind === "go" ? "#dc3c3d" : v.kind === "near" ? "#fbb315" : "#38d16a", "#fff");
}

function drawFront(reach) {
  if (state.clock <= state.release) return;
  const at = D.river.reduce((a, b) => (Math.abs(b[2] - reach) < Math.abs(a[2] - reach) ? b : a));
  const [x, y] = toScreen(at[0], at[1]);
  dot(x, y, 7, "#8acbf1", "#fff");
  label(`${tx().water} ${hhmm(state.clock)}`, x - 80, y + 4, "#8acbf1", 13);
  if (state.clock >= D.clock.silent) {
    const [a, b] = toScreen(28.164, 85.337);
    ctx.strokeStyle = "#fbb315"; ctx.lineWidth = 2; ctx.strokeRect(a - 6, b - 6, 12, 12);
    label(`${tx().silent} 08:50`, a + 11, b + 4, "#fbb315", 11);
  }
}

/* ---------------------------------------------------------------- panel */

function compass(a, b) {
  const angle = Math.atan2((G.lon[b] - G.lon[a]) * 98.3, (G.lat[b] - G.lat[a]) * 111.32) * 180 / Math.PI;
  return tx().dirs[((Math.round(angle / 45) % 8) + 8) % 8];
}

function panelSafe() {
  const t = tx(), v = judge(), box = $("#verdict");
  const left = Math.ceil(v.arrive - state.clock);
  box.className = v.kind === "go" ? "go" : v.kind === "near" ? "near" : "ok";
  $("#head").textContent = v.kind === "go" ? (left > 0 ? t.go : t.gone) : v.kind === "near" ? t.near : v.kind === "upstream" ? t.upstream : t.ok;
  $("#when").textContent = v.kind === "go" ? (left > 0 ? t.when(hhmm(v.arrive), left) : t.whenGone(hhmm(v.arrive))) : "";
  let walk = "";
  if (v.kind === "go" || v.kind === "near") {
    const r = v.route;
    walk = r && r.path.length > 1
      ? t.walk(compass(r.path[0], r.path[r.path.length - 1]), Math.max(0, Math.round(r.climb)), Math.round(r.length / 10) * 10, Math.max(1, Math.round(r.minutes)))
      : t.noPath;
    if (v.kind === "go" && r && left > 0 && r.minutes > left) walk = t.late;
  }
  $("#walk").textContent = walk;
  $("#rule").textContent = v.kind === "go" ? t.ruleGo : v.kind === "near" ? t.ruleNear : t.ruleOk;
  const code = encode();
  $("#digits").innerHTML = [...code].map((d) => `<b>${d}</b>`).join("");
  $("#codeMeaning").textContent = t.meaning(hhmm(Math.floor(state.release / 5) * 5), t.origins[state.origin], t.sizes[state.size]);
  $("#sms").href = "sms:?&body=" + encodeURIComponent(t.help(state.spot.lat.toFixed(5), state.spot.lon.toFixed(5), code));
  $$("#size button").forEach((b) => b.classList.toggle("on", +b.dataset.size === state.size));
  $$("#places button").forEach((b) => b.classList.toggle("on", b.dataset.id === state.chip));
}

function panelStory() {
  const t = tx(), c = D.clock, betra = D.clock.release + 43;
  const times = [c.release, c.silent, c.argus, c.sms, betra, 628];
  $("#timeline").innerHTML = times.map((m, i) => `<li class="${m <= state.clock ? "past" : ""}"><b>${hhmm(m)}</b><span>${t.timeline[i]}</span></li>`).join("");
  const s = D.stats;
  const row = (label, was, now) => `<span class="what">${label}</span><b>${was}</b><b class="new">${now}</b>`;
  $("#bars").innerHTML = `<span></span><em>${t.colSms}</em><em class="new">${t.colArgus}</em>`
    + row(t.rowTime, `${betra - c.sms} <small>${t.min}</small>`, `${betra - c.argus} <small>${t.min}</small>`)
    + row(t.rowPct(s.argus.spots), Math.round(s.sms.share) + "%", Math.round(s.argus.share) + "%");
}

function panelAfter() {
  const t = tx(), r = D.recovery;
  const counts = {};
  for (const key of ["pBefore", "pFlood", "pNearest", "pArgus"]) counts[key] = planState(key).count;
  $("#plans").innerHTML = Object.keys(counts).map((key) => `<button data-plan="${key}" class="${key === state.plan ? "on" : ""}"><span>${t[key]}</span><b>${counts[key]}</b></button>`).join("");
  $("#planNote").textContent = t.planNote(counts.pBefore - counts.pFlood);
  $("#top").innerHTML = r.top.filter((x) => x.villages > 0).map((x) => `<li>${t.topItem(x.near, x.metres, x.bridge)}</li>`).join("");
}

function render() {
  const t = tx();
  $("#now").textContent = hhmm(state.clock);
  $("#clock").value = state.clock;
  if (state.tab === "safe") panelSafe();
  else if (state.tab === "story") panelStory();
  draw();
  $("#net").textContent = navigator.onLine ? t.online : t.offline;
  $("#net").classList.toggle("off", !navigator.onLine);
}

function language() {
  const t = tx();
  document.documentElement.lang = lang;
  $$("[data-t]").forEach((el) => { el.textContent = t[el.dataset.t]; });
  $$("#lang button, #introLang button").forEach((b) => b.classList.toggle("on", b.dataset.lang === lang));
  $("#places").innerHTML = PLACES.map((p) => `<button data-id="${p.id}">${p[lang]}</button>`).join("");
  if (D) { panelAfter(); render(); }
}

/* ---------------------------------------------------------------- events */

let timer = 0;
function play(on) {
  clearInterval(timer);
  timer = 0;
  if (on) {
    if (state.clock >= +$("#clock").max) state.clock = +$("#clock").min;
    timer = setInterval(() => {
      state.clock += 1;
      if (state.clock >= +$("#clock").max) play(false);
      render();
    }, 130);
  }
  $("#play").textContent = timer ? "❚❚" : "▶";
}

function focusSpot() {
  const v = judge();
  const pts = [[state.spot.lat, state.spot.lon]];
  if (v.route) v.route.path.forEach((i) => pts.push([G.lat[i], G.lon[i]]));
  fit(pts, 1.4);
}

function setTab(tab) {
  state.tab = tab;
  $$("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
  $$("[data-panel]").forEach((el) => { el.hidden = el.dataset.panel !== tab; });
  if (tab === "safe") focusSpot(); else fitValley();
  if (tab === "after") panelAfter();
  $("#panel").scrollTop = 0;
  render();
}

function zoom(factor, sx = map.clientWidth / 2, sy = map.clientHeight / 2) {
  const k = Math.max(0.5, Math.min(60, view.k * factor));
  const dx = sx - map.clientWidth / 2, dy = sy - map.clientHeight / 2;
  view.x += dx / view.k - dx / k; view.y += dy / view.k - dy / k;
  view.k = k;
  draw();
}

/* The opening screen says what this is, once. The name in the header brings it back. */
function wireIntro() {
  const intro = $("#intro");
  const enter = (tab) => { intro.close(); setTab(tab); };
  $("#introSafe").onclick = () => enter("safe");
  $("#introPlay").onclick = () => { enter("story"); state.clock = +$("#clock").min; render(); play(true); };
  $("#about").onclick = () => { play(false); intro.showModal(); };
  intro.onclose = () => localStorage.setItem("introSeen", "1");
  if (!localStorage.getItem("introSeen") && !location.search.includes("nointro")) intro.showModal();
}

function wire() {
  $("#lang").onclick = $("#introLang").onclick = (e) => { if (e.target.dataset.lang) { lang = e.target.dataset.lang; localStorage.setItem("lang", lang); language(); } };
  $("#tabs").onclick = (e) => { const b = e.target.closest("button"); if (b) setTab(b.dataset.tab); };
  $("#places").onclick = (e) => {
    const p = PLACES.find((x) => x.id === e.target.dataset.id);
    if (p) { choosePlace(p); focusSpot(); render(); }
  };
  $("#gps").onclick = () => navigator.geolocation?.getCurrentPosition(({ coords }) => {
    const [south, west, north, east] = D.box;
    if (coords.latitude < south || coords.latitude > north || coords.longitude < west || coords.longitude > east) return alert(tx().outside);
    chooseLatLon(coords.latitude, coords.longitude); focusSpot(); render();
  }, () => alert(tx().tap));
  $("#size").onclick = (e) => { if (e.target.dataset.size) { state.size = +e.target.dataset.size; render(); } };
  $("#enter").onsubmit = (e) => {
    e.preventDefault();
    const got = decode($("#codeIn").value.replace(/\D/g, ""));
    $("#codeErr").textContent = got ? "" : tx().codeErr;
    if (!got) return;
    Object.assign(state, got);
    /* A code from the last three hours runs on the phone's clock; an older one stays on the replay clock. */
    const d = new Date(), now = d.getHours() * 60 + d.getMinutes();
    state.live = (now - state.release + 1440) % 1440 < 180;
    state.clock = state.live ? now : Math.max(state.release, Math.min(state.clock, state.release + 115));
    $("#replay").hidden = state.live;
    play(false); focusSpot(); render();
  };
  $("#speak").onclick = () => {
    speechSynthesis.cancel();
    const say = new SpeechSynthesisUtterance(["#head", "#when", "#walk", "#rule"].map((s) => $(s).textContent).join(" "));
    say.lang = lang === "ne" ? "ne-NP" : "en-IN";
    const voice = speechSynthesis.getVoices().find((x) => x.lang.startsWith(lang)) || (lang === "ne" && speechSynthesis.getVoices().find((x) => x.lang.startsWith("hi")));
    if (voice) say.voice = voice;
    speechSynthesis.speak(say);
  };
  $("#plans").onclick = (e) => { const b = e.target.closest("button"); if (b) { state.plan = b.dataset.plan; panelAfter(); draw(); } };
  $("#play").onclick = () => play(!timer);
  $("#clock").oninput = (e) => { play(false); state.clock = +e.target.value; render(); };
  $(".zoom").onclick = (e) => {
    const z = e.target.dataset.zoom;
    if (z === "all") { fitValley(); draw(); } else if (z) zoom(z === "in" ? 1.6 : 1 / 1.6);
  };
  map.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY); }, { passive: false });
  const down = new Map();
  let moved = 0, spread = 0;
  map.onpointerdown = (e) => { map.setPointerCapture(e.pointerId); down.set(e.pointerId, [e.offsetX, e.offsetY]); if (down.size === 1) moved = 0; spread = 0; };
  map.onpointermove = (e) => {
    const was = down.get(e.pointerId);
    if (!was) return;
    down.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (down.size === 2) {
      const [a, b] = [...down.values()], now = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (spread) zoom(now / spread, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      spread = now; moved = 99;
      return;
    }
    moved += Math.abs(e.offsetX - was[0]) + Math.abs(e.offsetY - was[1]);
    view.x -= (e.offsetX - was[0]) / view.k; view.y -= (e.offsetY - was[1]) / view.k;
    draw();
  };
  map.onpointerup = map.onpointercancel = (e) => {
    const tapped = down.delete(e.pointerId) && down.size === 0 && moved < 8 && e.type === "pointerup";
    if (!tapped || state.tab !== "safe") return;
    const [lat, lon] = fromScreen(e.offsetX, e.offsetY);
    const [south, west, north, east] = D.box;
    if (lat < south || lat > north || lon < west || lon > east) return;
    chooseLatLon(lat, lon); render();
  };
  new ResizeObserver(() => draw()).observe($("#mapwrap"));
  addEventListener("online", render);
  addEventListener("offline", render);
}

async function start() {
  language();
  const image = new Image();
  image.src = "data/valley.png";
  const [data] = await Promise.all([fetch("data/valley.json").then((r) => r.json()), image.decode()]);
  D = data;
  const scratch = document.createElement("canvas");
  scratch.width = D.image[0]; scratch.height = D.image[1];
  const sctx = scratch.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" });
  sctx.drawImage(image, 0, 0);
  pix = sctx.getImageData(0, 0, D.image[0], D.image[1]).data;
  G = buildGraph();
  state.release = D.clock.release;
  state.clock = D.clock.argus;
  const slider = $("#clock");
  slider.min = Math.floor(D.clock.release / 5) * 5; slider.max = 10 * 60 + 30;
  $("#marks").innerHTML = [["ARGUS", D.clock.argus], ["SMS", D.clock.sms]].map(([name, m]) => `<span style="left:${(m - slider.min) / (slider.max - slider.min) * 100}%"><em>${name} </em>${hhmm(m)}</span>`).join("");
  wire();
  choosePlace(PLACES[0]);
  language();
  setTab("safe");
  wireIntro();
  /* The city control room needs the Python planner: a local server, or the browser build. */
  if (/\.github\.io$/.test(location.hostname)) $("#control").hidden = false;   // runs in the browser there (local.js)
  else fetch("api/ping").then((r) => { $("#control").hidden = !r.ok; }).catch(() => {});
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}

start();
