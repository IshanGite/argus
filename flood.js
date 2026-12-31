"use strict";
/* The public flood page. Everything runs on the phone from data/valley.{json,png}:
   no server, no account, no network once the page has been opened once. */

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const TEXT = {
  en: {
    radioBtn: "Long-range radio: warnings with no towers", radioHead: "Radio link and river watch",
    radioWhat: "A small LoRa radio (Meshtastic) carries text for kilometres with no phone network. This phone connects to it by Bluetooth. Put one up-river and one in the village: the watcher says \"river OK\" every minute, and if it stops, the village phone raises the alarm. On 26 August the gauge went silent and nobody was told.",
    connect: "Connect a radio", practice: "Practise without a radio",
    roleListen: "I am down-river", roleWatch: "I am the river watcher", watcherAt: "Where is this watcher? ",
    cut: "Cut the watcher's signal",
    radioNote: "Needs Chrome on Android or a computer, with the screen on. Tested against a simulated radio, not yet with real hardware. Range depends on line of sight, and valley walls can block it.",
    radioOk: (name) => `Connected to ${name}.`, radioNo: "This browser cannot use Bluetooth. Try Chrome on Android, or practise without a radio.",
    radioFail: "No radio connected.", radioLost: "The radio disconnected. Silence is no longer being watched.",
    practising: "Practice: a pretend watcher up-river, no radio.",
    waiting: "Waiting to hear the river watcher.", heardAgo: (s) => `River watcher heard ${s} s ago. All quiet.`,
    silentNow: "The river watcher went silent.", watching: (time) => `Sent "river OK" at ${time}. Keep this screen on.`,
    silenceHead: "The river watcher went silent", silenceNote: "This can be a flood or a flat battery. Stay away from the river and call 100 to check.",
    radio: "Warning received by radio", byRadio: "Send by radio", sentRadio: "Sent by radio.", drill: "practice",
    tabNext: "Prepare", nextTitle: "What to build before the next flood",
    lOut: "can walk out in time", lStuck: "cannot", lNew: "new path to survey", lHorn: "loudspeaker and its reach",
    nextWhat: "Computed from the map and the heights, for every place the water would reach.",
    gain: (a, b, n) => n ? `<b>${a}%</b> → <b>${b}%</b><span>could walk out in time, if these short paths existed: ${n} more places.</span>` : `<b>${a}%</b><span>could walk out in time. No short new path changes this for this walker and flood.</span>`,
    pathItem: (near, m, up, n) => up < 3 ? `Near ${near}: a gap of ${m} m between two paths on the map. Open it, or check it already exists. ${n} more get out.` : `Near ${near}: a path of ${m} m, ${up} m up. ${n} more get out.`,
    pathsHonest: "Every missing link up to 250 m was tried on the map. These are places to walk and survey: 30 m height data cannot see cliffs, buildings or private land.",
    hornTitle: "Where to put loudspeakers",
    hornHow: "On ground that stays dry, each chosen to reach the most places not yet covered. The hearing range is an assumption to test on site.",
    hornSay: (n, p, m, q) => `${n} loudspeakers reach ${p}% of places in the water's path. ${m} reach ${q}%.`,
    hornItem: (near, n) => `Near ${near}: reaches ${n} more places.`,
    exportBtn: "⬇ Download the survey list (map file)",
    report: "I see a flood: warn others", reportHead: "Warn the people downstream",
    reportWarn: "Only if you see or hear the flood yourself. Get to high ground first and call 100. A false alarm costs lives next time.",
    reportWhere: "Where is the water now?", reportSize: "How big is it?", make: "Make the warning", cancel: "Cancel",
    shout: "Shout these five numbers, play them as sound, or send them. Anyone who types or hears them sees their own way out.",
    share: "Send it", warnMsg: (code) => `FLOOD WARNING ${code}. Move uphill now.`,
    passOn: "After I hear a warning, play it again for the next house",
    liveTag: "Live warning, sent by a person and not checked.", endLive: "Back to the 26 August replay",
    linked: "Warning received by message", typed: "Warning code entered",
    liveNote: "Sent by a person, not checked. A code carries a time but no date. Move first, then confirm: call 100.",
    oldTag: "An old warning. Nothing is counting down.",
    leaveBy: (time) => `Leave now. The latest you could start is ${time}.`,
    who: "Who is walking?", adult: "Adult", older: "Older person", helping: "Carrying someone",
    card: "Print a village card: for people with no phone",
    send: "Send by sound", listen: "Listen for warnings", stopListen: "■ Stop listening",
    sending: "Playing the warning. Press Listen on another phone nearby.",
    listening: "Listening. No network needed. Keep this screen open.",
    noMic: "The microphone did not open. Type the five numbers instead.",
    heard: "Warning received by sound", relay: "Pass it on", stop: "Stop the siren",
    minutesTitle: "Every minute counts",
    minutesHow: "Share of mapped spots in the water's path that could walk out, by the time the alarm comes. Drag across the chart.",
    paceNote: "Assumes an older person walks at 60% of an adult's pace, and someone carrying a child or patient at 40%. Everyone starts 5 minutes after the alarm.",
    curveSay: (time, a, b, c) => `Alarm at ${time}: adults ${a}%, older people ${b}%, carrying someone ${c}% could walk out.`,
    cardTitle: "When you hear a flood warning, walk uphill at once",
    cardAbove: "The model shows no water here, and it can be wrong. Gather here, listen, and climb if you hear the river roar.",
    cardRules: "Do not cross any bridge. Do not go back for belongings. Tell your neighbours. Help children and older people first.",
    cardSigns: "Go at once for: a siren, a warning tone or five numbers on radio or loudspeaker, a roar from upstream, or a river that suddenly changes.",
    cardTimes: (a, b, c) => `Walking time: adult ${a} min · older person ${b} min · carrying someone ${c} min`,
    cardNumbers: "Today's five numbers:", cardYou: "You are here",
    cardFoot: "A model made from public map and height data. Walk this route with your ward office before you rely on it.",
    introWhen: "Worked example: 26 August 2026 · Trishuli valley, Nepal",
    introHead: "When floods cut the roads, who can still reach a hospital?",
    introBody: "ARGUS shows people their way out, and shows the city what to repair first. It runs on an ordinary phone and keeps working when the internet is gone. Two worked examples: a Nepal valley for the public, and Pune for a city team.",
    n1: "644 → 299", n1b: "junctions in central Pune with no way to hospital at +8 m, once our repair plan is carried out, in our model", cityMain: "Pune city control room (SC-1) ↗",
    n2: "87%", n2b: "of spots in the water's path could walk out instead of 52%, in our model",
    n3: "5 digits", n3b: "carry a whole warning: a sound, a shout, the radio or one SMS",
    introPlay: "▶ Watch what happened",
    introNote: "Model results from public data. Not a live warning.",
    sub: "Keeping people connected in floods · Nepal example", control: "City control room ↗",
    online: "online", offline: "offline · still working",
    replayTag: "Replay of the 26 August 2026 Nepal flood. Not a live warning.",
    tabSafe: "Am I safe?", tabStory: "What happened", tabAfter: "After the flood",
    where: "Where are you?", gps: "◎ Use my location", tap: "or tap the map",
    go: "Move uphill now", gone: "The water is here. Climb.", near: "Too close. Move higher.", ok: "No water in the model. Near the river? Climb anyway.",
    upstream: "This warning starts downstream of you",
    when: (t, n) => `Water reaches you around ${t}, in about ${n} minutes.`, whenGone: (t) => `Water reached this spot at about ${t}.`,
    walk: (dir, climb, m, min) => `Start ${dir}. ${m} m of path, ${climb} m up. About ${min} minutes.`,
    noPath: "No mapped path to higher ground. Climb straight up, away from the river.",
    late: "The path takes longer than you have. Leave the path and climb straight up.",
    ruleGo: "Do not cross any bridge. Do not go back for belongings. Shout to your neighbours.",
    ruleOk: "The model can be wrong. If you are warned, or hear a roar from upstream, climb. Do not go to the river to look.",
    notYet: (t) => `No warning yet at ${t}`, notYetSub: (t) => `In this replay the alarm is raised at ${t}.`,
    dips: "The path goes down before it climbs. Do not turn back to the river.",
    reported: "Someone reported a broken road on this way (not checked). Look before you cross; if it is gone, climb straight up.",
    oldHead: "Old warning. Check before acting.", oldRule: "This warning carries a time from hours ago or another day. Ask who sent it, or call 100.",
    silenceAct: "Get ready. Move away from the river.",
    warnAway: "Flood warning: keep away from the river", warnAwayRule: "The model shows no water at your spot, but it can be wrong. If you are near the river, climb now.",
    drillNote: "PRACTICE only. No flood, and nothing was sent.",
    poorGps: (m) => `Your phone only knows where you are to within ${m} m. Tap your exact spot on the map instead.`,
    cardSpot: "Way drawn from the red dot only:", offlineHead: "No internet? Share or hear a warning",
    ruleNear: "The height data is only good to about 10 m, so do not take the chance.",
    police: "Call police 100", ambulance: "Ambulance 102", sms: "Text my location to family", speak: "Read aloud",
    help: (lat, lon, code) => `HELP. Flood. I am at ${lat}, ${lon}. Warning code ${code}.`,
    codeTitle: "The whole warning is 5 numbers",
    codeHow: "Say it, text it, or play it as a 3-second sound. A phone that types or hears it shows its own way, with no internet.",
    codeGo: "Show my way", mapPost: "health post", codeHint: "Got 5 or 6 numbers? Type them", codeErr: "That code is not valid. Check the numbers.",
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
    silenceHonest: "Model result, not proof. A silent gauge can also be a fault, so the alarm should say “get ready and confirm upstream”. It assumes people start walking 5 minutes after they hear. It also needs a live feed from the river gauges, which ARGUS does not have: this is a replay.",
    pBefore: "Before the flood", pFlood: "After the flood", pNearest: "Same repair work, nearest road first", pArgus: "Same repair work, ARGUS order",
    aboutTitle: "Data and limits",
    about: "Heights: SRTM 30 m. Roads, paths, bridges, places: © OpenStreetMap contributors (ODbL).\nTimes: reported gauge and message times of 26 August 2026. Wave heights are estimates.\nThe model floods ground by its height above the river. It is not a hydraulic simulation, and it misses some places that were hit, including Syabrubesi village, where the height data is too coarse.\nThis is a prototype. In a real flood follow the authorities, and if in doubt go up.",
    valley: "Valley", lWater: "water", lPath: "in the water's path", lRoute: "your way up", lCut: "road washed out",
    outside: "You are outside this map. It covers the Trishuli valley. Tap the map to try a spot.",
    water: "water", safeHere: "safe ground", silent: "gauge silent",
  },
  ne: {
    radioBtn: "लामो दूरीको रेडियो: टावर बिना चेतावनी", radioHead: "रेडियो जोड र नदी पहरा",
    radioWhat: "सानो LoRa रेडियो (Meshtastic) ले फोन नेटवर्क बिना किलोमिटरसम्म सन्देश पुर्‍याउँछ। यो फोन त्यसमा ब्लुटुथबाट जोडिन्छ। एउटा नदीमाथि र एउटा गाउँमा राख्नुहोस्: पहरेदारले हरेक मिनेट \"नदी ठीक\" पठाउँछ, र त्यो रोकिए गाउँको फोनले अलार्म बजाउँछ। २६ अगस्टमा गेज चुप भयो र कसैलाई भनिएन।",
    connect: "रेडियो जोड्नुहोस्", practice: "रेडियो बिना अभ्यास",
    roleListen: "म तल छु", roleWatch: "म नदी पहरेदार हुँ", watcherAt: "पहरेदार कहाँ छ? ",
    cut: "पहरेदारको संकेत काट्नुहोस्",
    radioNote: "एन्ड्रोइड वा कम्प्युटरमा Chrome चाहिन्छ, स्क्रिन खुला राखेर। नक्कली रेडियोमा जाँचिएको, असली यन्त्रमा अझै होइन। दायरा सिधा दृष्टिमा भर पर्छ, उपत्यकाका भित्ताले रोक्न सक्छन्।",
    radioOk: (name) => `${name} सँग जोडियो।`, radioNo: "यो ब्राउजरले ब्लुटुथ चलाउन सक्दैन। एन्ड्रोइडको Chrome प्रयोग गर्नुहोस्, वा रेडियो बिना अभ्यास गर्नुहोस्।",
    radioFail: "रेडियो जोडिएन।", radioLost: "रेडियो छुट्यो। अब मौनताको पहरा छैन।",
    practising: "अभ्यास: नदीमाथि नक्कली पहरेदार, रेडियो छैन।",
    waiting: "नदी पहरेदारको संकेत पर्खँदै।", heardAgo: (s) => `${s} सेकेन्ड अघि पहरेदार सुनियो। सबै शान्त।`,
    silentNow: "नदी पहरेदार चुप भयो।", watching: (time) => `${time} मा "नदी ठीक" पठाइयो। स्क्रिन खुला राख्नुहोस्।`,
    silenceHead: "नदी पहरेदार चुप भयो", silenceNote: "यो बाढी वा सकिएको ब्याट्री हुन सक्छ। खोलाबाट टाढा रहनुहोस्, र पक्का गर्न १०० मा फोन गर्नुहोस्।",
    radio: "रेडियोबाट चेतावनी आयो", byRadio: "रेडियोबाट पठाउनुहोस्", sentRadio: "रेडियोबाट पठाइयो।", drill: "अभ्यास",
    tabNext: "तयारी", nextTitle: "अर्को बाढीअघि के बनाउने",
    lOut: "समयमै निस्कन सक्छ", lStuck: "सक्दैन", lNew: "सर्वे गर्नुपर्ने नयाँ बाटो", lHorn: "लाउडस्पिकर र पहुँच",
    nextWhat: "पानी पुग्ने हरेक ठाउँका लागि नक्सा र उचाइबाट गणना गरिएको।",
    gain: (a, b, n) => n ? `<b>${a}%</b> → <b>${b}%</b><span>यी छोटा बाटा भए समयमै निस्कन सक्थे: ${n} ठाउँ थप।</span>` : `<b>${a}%</b><span>समयमै निस्कन सक्थे। यो अवस्थामा कुनै नयाँ छोटो बाटोले फरक पार्दैन।</span>`,
    pathItem: (near, m, up, n) => up < 3 ? `${near} नजिक: नक्सामा दुई बाटोबीच ${m} मिटर खाली छ। खोल्नुहोस्, वा पहिल्यै छ कि जाँच्नुहोस्। थप ${n} निस्कन्छन्।` : `${near} नजिक: ${m} मिटरको बाटो, ${up} मिटर माथि। थप ${n} निस्कन्छन्।`,
    pathsHonest: "२५० मिटरसम्मका सबै छुटेका जोड नक्सामा जाँचिएको हो। यी हिँडेर सर्वे गर्नुपर्ने ठाउँ हुन्: ३० मिटरको उचाइ डाटाले भिर, घर वा निजी जग्गा देख्दैन।",
    hornTitle: "लाउडस्पिकर कहाँ राख्ने",
    hornHow: "पानी नपुग्ने ठाउँमा, प्रत्येक अझै नसमेटिएका धेरै ठाउँ पुग्ने गरी छानिएको। सुनिने दूरी अनुमान हो, स्थलगत जाँच गर्नुपर्छ।",
    hornSay: (n, p, m, q) => `${n} लाउडस्पिकर पानीको बाटोका ${p}% ठाउँमा पुग्छन्। ${m} वटा ${q}% मा पुग्छन्।`,
    hornItem: (near, n) => `${near} नजिक: थप ${n} ठाउँमा पुग्छ।`,
    exportBtn: "⬇ सर्वे सूची डाउनलोड (नक्सा फाइल)",
    report: "मैले बाढी देखें: अरूलाई सचेत गर्ने", reportHead: "तलका मानिसलाई सचेत गर्नुहोस्",
    reportWarn: "आफैंले बाढी देखेको वा सुनेको भए मात्र। पहिले माथि जानुहोस् र १०० मा फोन गर्नुहोस्। झुटो चेतावनीले अर्को पटक ज्यान लिन्छ।",
    reportWhere: "पानी अहिले कहाँ छ?", reportSize: "कत्रो छ?", make: "चेतावनी बनाउनुहोस्", cancel: "रद्द",
    shout: "यी ५ अंक कराएर भन्नुहोस्, धुन बजाउनुहोस् वा पठाउनुहोस्। टाइप गर्ने वा सुन्ने जोकोहीले आफ्नो बाटो देख्छ।",
    share: "पठाउनुहोस्", warnMsg: (code) => `बाढीको चेतावनी ${code}। तुरुन्त माथि जानुहोस्।`,
    passOn: "मैले चेतावनी सुनेपछि अर्को घरका लागि फेरि बजाओस्",
    liveTag: "प्रत्यक्ष चेतावनी, व्यक्तिले पठाएको, जाँच नगरिएको।", endLive: "२६ अगस्टको रिप्लेमा फर्कनुहोस्",
    linked: "सन्देशबाट चेतावनी आयो", typed: "चेतावनी कोड हालियो",
    liveNote: "व्यक्तिले पठाएको, जाँच नगरिएको। कोडमा समय हुन्छ, मिति हुँदैन। पहिले सर्नुहोस्, अनि १०० मा सोध्नुहोस्।",
    oldTag: "पुरानो चेतावनी। कुनै उल्टो गन्ती चलिरहेको छैन।",
    leaveBy: (time) => `अहिले नै निस्कनुहोस्। ढिलोमा ${time} सम्म मात्र।`,
    who: "को हिँड्दै छ?", adult: "वयस्क", older: "वृद्ध", helping: "कसैलाई बोकेर",
    card: "गाउँको पर्चा छाप्नुहोस्: फोन नहुनेका लागि",
    send: "आवाजबाट पठाउनुहोस्", listen: "चेतावनी सुन्नुहोस्", stopListen: "■ सुन्न बन्द गर्नुहोस्",
    sending: "चेतावनी बज्दैछ। नजिकको अर्को फोनमा “सुन्नुहोस्” थिच्नुहोस्।",
    listening: "सुन्दैछ। नेटवर्क चाहिँदैन। यो स्क्रिन खुला राख्नुहोस्।",
    noMic: "माइक्रोफोन खुलेन। बरु ५ अंक टाइप गर्नुहोस्।",
    heard: "आवाजबाट चेतावनी आयो", relay: "अरूलाई पठाउनुहोस्", stop: "साइरन बन्द गर्नुहोस्",
    minutesTitle: "हरेक मिनेट महत्त्वपूर्ण छ",
    minutesHow: "चेतावनी कति बजे आयो भन्ने अनुसार, पानीको बाटोका कति ठाउँबाट हिँडेर निस्कन सकिन्थ्यो। ग्राफमा तान्नुहोस्।",
    paceNote: "वृद्ध व्यक्ति वयस्कको ६०% र बच्चा वा बिरामी बोक्ने व्यक्ति ४०% गतिमा हिँड्ने मानिएको छ। सबै जना चेतावनीको ५ मिनेटपछि हिँड्न थाल्छन्।",
    curveSay: (time, a, b, c) => `${time} मा चेतावनी आए: वयस्क ${a}%, वृद्ध ${b}%, कसैलाई बोकेका ${c}% निस्कन सक्थे।`,
    cardTitle: "बाढीको चेतावनी सुन्नासाथ माथि जानुहोस्",
    cardAbove: "नमूनामा यहाँ पानी देखिँदैन, तर नमूना गलत हुन सक्छ। यहीँ भेला हुनुहोस्, कान दिनुहोस्, र खोला गर्जेको सुनेमा उकालो चढ्नुहोस्।",
    cardRules: "कुनै पुल नतर्नुहोस्। सामान लिन नफर्कनुहोस्। छिमेकीलाई भन्नुहोस्। पहिले बालबालिका र वृद्धलाई मदत गर्नुहोस्।",
    cardSigns: "तुरुन्त जानुहोस्: साइरन, रेडियो वा लाउडस्पिकरमा चेतावनी धुन वा ५ अंक, माथिबाट गर्जन, वा नदी अचानक बदलिँदा।",
    cardTimes: (a, b, c) => `हिँड्ने समय: वयस्क ${a} मिनेट · वृद्ध ${b} मिनेट · कसैलाई बोकेर ${c} मिनेट`,
    cardNumbers: "आजका ५ अंक:", cardYou: "तपाईं यहाँ",
    cardFoot: "सार्वजनिक नक्सा र उचाइ डाटाबाट बनेको मोडेल। भर पर्नुअघि वडा कार्यालयसँग यो बाटो हिँडेर जाँच्नुहोस्।",
    introWhen: "उदाहरण: २६ अगस्ट २०२६ · त्रिशूली उपत्यका, नेपाल",
    introHead: "बाढीले सडक काट्दा को अझै अस्पताल पुग्न सक्छ?",
    introBody: "ARGUS ले मान्छेलाई निस्कने बाटो र सहरलाई पहिले के मर्मत गर्ने भन्ने देखाउँछ। साधारण फोनमा चल्छ, इन्टरनेट नहुँदा पनि। दुई उदाहरण: आम मान्छेका लागि नेपालको उपत्यका, सहरको टोलीका लागि पुणे।",
    n1: "६४४ → २९९", n1b: "पुणेका चोकहरू अस्पताल पुग्ने बाटोविहीन, हाम्रो मर्मत योजना अघि र पछि (+८ मिटर बाढी, हाम्रो नमूना)", cityMain: "पुणे सहर नियन्त्रण कक्ष (SC-1) ↗",
    n2: "८७%", n2b: "पानीको बाटोमा परेका ठाउँबाट हिँडेर निस्कन सकिने, ५२% को सट्टा, हाम्रो नमूनामा",
    n3: "५ अंक", n3b: "मा पूरै चेतावनी: धुन, कराएर, रेडियो वा एउटा SMS बाट",
    introPlay: "▶ के भएको थियो हेर्नुहोस्",
    introNote: "सार्वजनिक डाटामा आधारित मोडेलको नतिजा। यो प्रत्यक्ष चेतावनी होइन।",
    sub: "बाढीमा मान्छेलाई जोडिराख्न · नेपाल उदाहरण", control: "सहर नियन्त्रण कक्ष ↗",
    online: "अनलाइन", offline: "अफलाइन · चलिरहेको छ",
    replayTag: "२६ अगस्ट २०२६ को नेपाल बाढीको पुनरावृत्ति। यो हालको चेतावनी होइन।",
    tabSafe: "म सुरक्षित छु?", tabStory: "के भयो?", tabAfter: "बाढीपछि",
    where: "तपाईं कहाँ हुनुहुन्छ?", gps: "◎ मेरो स्थान", tap: "वा नक्सामा छुनुहोस्",
    go: "अहिले नै माथि जानुहोस्", gone: "पानी आइपुग्यो। माथि चढ्नुहोस्।", near: "धेरै नजिक। अझ माथि जानुहोस्।", ok: "नमूनामा यहाँ पानी देखिँदैन",
    upstream: "यो चेतावनी तपाईंभन्दा तल्लो भागबाट सुरु हुन्छ",
    when: (t, n) => `पानी करिब ${t} बजे तपाईंकहाँ पुग्छ, करिब ${n} मिनेटमा।`, whenGone: (t) => `पानी करिब ${t} बजे यहाँ पुग्यो।`,
    walk: (dir, climb, m, min) => `${dir}तिर हिँड्न थाल्नुहोस्। ${m} मिटर बाटो, ${climb} मिटर माथि। करिब ${min} मिनेट।`,
    noPath: "माथि जाने बाटो नक्सामा छैन। खोलाबाट टाढा सिधै उकालो चढ्नुहोस्।",
    late: "बाटो हिँड्न समय पुग्दैन। बाटो छोडेर सिधै माथि चढ्नुहोस्।",
    ruleGo: "कुनै पनि पुल नतर्नुहोस्। सामान लिन नफर्कनुहोस्। छिमेकीलाई कराएर बोलाउनुहोस्।",
    ruleOk: "नमूना गलत हुन सक्छ। चेतावनी आएमा वा माथिबाट गडगडाहट सुनेमा उकालो चढ्नुहोस्। हेर्न खोलातिर नझर्नुहोस्।",
    notYet: (t) => `${t} मा अझै चेतावनी छैन`, notYetSub: (t) => `यो रिप्लेमा ${t} मा चेतावनी आउँछ।`,
    dips: "बाटो पहिले तल झर्छ, अनि उकालो लाग्छ। खोलातिर नफर्कनुहोस्।",
    reported: "यो बाटोमा सडक भत्किएको खबर छ (जाँच नगरिएको)। तर्नुअघि हेर्नुहोस्; बाटो छैन भने सिधै उकालो चढ्नुहोस्।",
    oldHead: "पुरानो चेतावनी। कदम चाल्नुअघि पक्का गर्नुहोस्।", oldRule: "यो चेतावनीको समय धेरै घण्टा अघिको वा अर्कै दिनको हो। कसले पठायो सोध्नुहोस्, वा १०० मा फोन गर्नुहोस्।",
    silenceAct: "तयार हुनुहोस्। खोलाबाट टाढा सर्नुहोस्।",
    warnAway: "बाढीको चेतावनी: खोलाबाट टाढा रहनुहोस्", warnAwayRule: "नमूनामा तपाईंको ठाउँमा पानी देखिँदैन, तर नमूना गलत हुन सक्छ। खोला नजिक हुनुहुन्छ भने अहिले नै उकालो चढ्नुहोस्।",
    drillNote: "अभ्यास मात्र। बाढी आएको होइन, केही पठाइएको छैन।",
    poorGps: (m) => `फोनले तपाईं कहाँ हुनुहुन्छ भन्ने ${m} मिटरको फरकमा मात्र जान्दछ। नक्सामा आफ्नो ठाउँ छुनुहोस्।`,
    cardSpot: "रातो थोप्लाबाट मात्रको बाटो:", offlineHead: "इन्टरनेट छैन? चेतावनी बाँड्नुहोस् वा सुन्नुहोस्",
    ruleNear: "उचाइको तथ्याङ्क करिब १० मिटरसम्म मात्र सही छ। जोखिम नलिनुहोस्।",
    police: "प्रहरी १००", ambulance: "एम्बुलेन्स १०२", sms: "परिवारलाई मेरो स्थान SMS गर्ने", speak: "पढेर सुनाउनुहोस्",
    help: (lat, lon, code) => `मदत चाहियो। बाढी। म ${lat}, ${lon} मा छु। चेतावनी कोड ${code}।`,
    codeTitle: "पूरा चेतावनी ५ अंकमा",
    codeHow: "बोलेर, SMS गरेर वा ३ सेकेन्डको धुन बजाएर पठाउनुहोस्। टाइप गर्ने वा सुन्ने फोनले इन्टरनेट बिनै आफ्नो बाटो देखाउँछ।",
    codeGo: "मेरो बाटो", mapPost: "स्वास्थ्य चौकी", codeHint: "५ वा ६ अंक पाउनुभयो? टाइप गर्नुहोस्", codeErr: "कोड मिलेन। अंक फेरि जाँच्नुहोस्।",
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
    silenceHonest: "यो मोडेलको नतिजा हो, प्रमाण होइन। यन्त्र बिग्रेर पनि मौन हुन सक्छ, त्यसैले अलार्मले “तयार हुनुहोस्, माथितिर फोन गरी पक्का गर्नुहोस्” भन्नुपर्छ। सुनेको ५ मिनेटमा हिँड्न थालिन्छ भन्ने मानिएको छ। यसका लागि नदी मापन यन्त्रको प्रत्यक्ष तथ्याङ्क पनि चाहिन्छ, जुन ARGUS सँग छैन: यो पुनरावृत्ति मात्र हो।",
    pBefore: "बाढी अघि", pFlood: "बाढी पछि", pNearest: "उही मर्मत, नजिकको सडक पहिले", pArgus: "उही मर्मत, ARGUS क्रम",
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
const state = { tab: "safe", clock: 535, size: 1, origin: 0, release: 515, spot: null, chip: "betrawati", plan: "pFlood", live: false, pace: 1, radius: 300, doubt: null };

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
function escape(start, gone) {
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
      if (D.edges.bridge[e] >= 0 || gone?.has(e)) continue;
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
  if (s.node >= 0) out.route = escape(s.node, Reconnect.gone());
  if (out.route) out.minutes = out.route.minutes / state.pace;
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
  const w = ctx.measureText(text).width, W = map.clientWidth;
  if (x + w > 0 && x < W) {                          // keep a label that is on the map wholly on it
    const right = y < 140 && W > 2 * w ? W - 62 : W - 4;   // the zoom buttons sit top right
    x = Math.max(4, Math.min(x, right - w));
  }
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

function draw() {
  const dpr = window.devicePixelRatio || 1, W = map.clientWidth, H = map.clientHeight;
  if (map.width !== Math.round(W * dpr) || map.height !== Math.round(H * dpr)) { map.width = W * dpr; map.height = H * dpr; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  const next = state.tab === "next", after = state.tab === "after" || next;
  const reach = after ? 98 : front();
  paintLand(reach);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(land, W / 2 - view.x * view.k, H / 2 - view.y * view.k, land.width * view.k, land.height * view.k);
  ctx.lineCap = "round";
  const top = ORIGIN_KM[state.origin], size = state.size;
  const gone = (e) => midKm(e) >= top && midKm(e) <= reach && lostAt(e, size);
  const close = view.k > 9;
  if (close) strokeEdges((e) => D.edges.kind[e] === 1, "rgba(150,165,175,.28)", 1);
  strokeEdges((e) => D.edges.kind[e] === 2, "rgba(170,184,194,.55)", close ? 2 : 1);

  ctx.beginPath();
  D.river.forEach(([a, b], i) => { const [x, y] = toScreen(a, b); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.strokeStyle = "rgba(138,203,241,.55)"; ctx.lineWidth = 1.5; ctx.stroke();
  if (!close && !after) { traceRiver(reach, 98); ctx.strokeStyle = "rgba(255,138,74,.45)"; ctx.lineWidth = 5; ctx.stroke(); }
  if (!close && !after && state.clock > state.release) { traceRiver(top, reach); ctx.strokeStyle = "#4aa3dd"; ctx.lineWidth = 7; ctx.stroke(); }

  if (state.tab === "after") Reconnect.drawRoads(close);
  else if (!next) strokeEdges((e) => gone(e) && (close || D.edges.kind[e] === 2), "#dc3c3d", close ? 3 : 2);

  for (const p of D.places) {
    const [x, y] = toScreen(p.lat, p.lon);
    if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
    if (p.kind === "health") {
      ctx.fillStyle = "#000"; ctx.fillRect(x - 6, y - 6, 12, 12);
      ctx.fillStyle = "#fff"; ctx.fillRect(x - 1.5, y - 5, 3, 10); ctx.fillRect(x - 5, y - 1.5, 10, 3);
    } else if (p.kind === "school" && view.k > 14) { ctx.fillStyle = "#c9b27a"; ctx.fillRect(x - 3, y - 3, 6, 6); }
  }

  if (next) drawNext();
  else if (after) {
    Reconnect.drawPlaces();
  } else {
    for (const p of PLACES) {
      const [x, y] = toScreen(...p.at);
      if (p.id !== state.chip) { dot(x, y, 3, "#d5dce1"); label(p[lang], x + 7, y + 4, "#d5dce1", 11); }
    }
    if (state.tab === "safe") { drawRoute(); drawHere(); }
    drawFront(reach);
  }
}

/* Where you are and where the nearest health post is, by name. */
function drawHere() {
  if (!state.spot) return;
  const here = PLACES.find((p) => p.id === state.chip);
  if (here) { const [x, y] = toScreen(state.spot.lat, state.spot.lon); label(here[lang], x + 13, y + 16, "#fff", 12); }
  const far = (p) => Math.hypot(p.lat - state.spot.lat, (p.lon - state.spot.lon) * 0.88);
  const post = D.places.filter((p) => p.kind === "health").sort((a, b) => far(a) - far(b))[0];
  if (!post) return;
  const [x, y] = toScreen(post.lat, post.lon);
  label(tx().mapPost, x + 10, y - 6, "#d5dce1", 11);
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

function compass(a, b, t = tx()) {
  const angle = Math.atan2((G.lon[b] - G.lon[a]) * 98.3, (G.lat[b] - G.lat[a]) * 111.32) * 180 / Math.PI;
  return t.dirs[((Math.round(angle / 45) % 8) + 8) % 8];
}

function walkText(v, t = tx()) {
  const r = v.route;
  if (!r || r.path.length < 2) return t.noPath;
  const start = r.path[0];
  const next = r.path.find((i) => metres(G.lat[start], G.lon[start], G.lat[i], G.lon[i]) > 80) ?? r.path[r.path.length - 1];
  const dips = r.path.some((i) => G.hand[i] < G.hand[start] - 3);
  return t.walk(compass(start, next, t), Math.max(0, Math.round(r.climb)), Math.round(r.length / 10) * 10, Math.max(1, Math.round(v.minutes))) + (dips ? " " + t.dips : "");
}

function panelSafe() {
  const t = tx(), v = judge(), box = $("#verdict");
  const left = Math.ceil(v.arrive - state.clock);
  box.className = v.kind === "go" ? "go" : v.kind === "near" ? "near" : "ok";
  $("#head").textContent = v.kind === "go" ? (left > 0 ? t.go : t.gone) : v.kind === "near" ? t.near : v.kind === "upstream" ? t.upstream : t.ok;
  $("#when").textContent = v.kind === "go" ? (left > 0 ? t.when(hhmm(v.arrive), left) : t.whenGone(hhmm(v.arrive))) : "";
  let walk = v.kind === "go" || v.kind === "near" ? walkText(v) : "";
  if (v.kind === "go" && v.route && left > 0 && v.minutes > left) walk = t.late;
  $("#walk").textContent = walk;
  $("#leave").textContent = v.kind === "go" && v.route && left > 0 && v.minutes <= left ? t.leaveBy(hhmm(v.arrive - v.minutes)) : "";
  $("#rule").textContent = v.kind === "go" ? t.ruleGo : v.kind === "near" ? t.ruleNear : t.ruleOk;
  if (walk && v.route && Reconnect.reported(v.route.path)) $("#walk").textContent += " " + t.reported;
  /* Before the replay's alarm, do not tell people to run. */
  if (!state.live && state.release === D.clock.release && state.clock < D.clock.argus) {
    box.className = "";
    $("#head").textContent = t.notYet(hhmm(state.clock));
    $("#when").textContent = t.notYetSub(hhmm(D.clock.argus));
    $("#walk").textContent = $("#leave").textContent = $("#rule").textContent = "";
  }
  if (state.doubt && (v.kind === "go" || v.kind === "near")) {
    box.className = "near";
    $("#head").textContent = state.doubt === "old" ? t.oldHead : t.silenceAct;
    $("#when").textContent = $("#leave").textContent = "";
    $("#walk").textContent = walkText(v);
    $("#rule").textContent = state.doubt === "old" ? t.oldRule : t.silenceNote;
  }
  const code = encode();
  $("#digits").innerHTML = [...code].map((d) => `<b>${d}</b>`).join("");
  $("#codeMeaning").textContent = t.meaning(hhmm(Math.floor(state.release / 5) * 5), t.origins[state.origin], t.sizes[state.size]);
  $("#sms").href = "sms:?&body=" + encodeURIComponent(t.help(state.spot.lat.toFixed(5), state.spot.lon.toFixed(5), code));
  $$("#places button").forEach((b) => b.classList.toggle("on", b.dataset.id === state.chip));
}

function panelStory() {
  const t = tx(), c = D.clock, betra = D.clock.release + 43;
  const times = [c.release, c.silent, c.argus, c.sms, betra, 628];
  $("#timeline").innerHTML = times.map((m, i) => `<li class="${m <= state.clock ? "past" : ""}"><b>${hhmm(m)}</b><span>${t.timeline[i]}</span></li>`).join("");
  const out = [shares(c.sms)[0], shares(c.argus)[0]];      // the same count as the chart below
  const row = (label, was, now) => `<span class="what">${label}</span><b>${was}</b><b class="new">${now}</b>`;
  $("#bars").innerHTML = `<span></span><em>${t.colSms}</em><em class="new">${t.colArgus}</em>`
    + row(t.rowTime, `${betra - c.sms} <small>${t.min}</small>`, `${betra - c.argus} <small>${t.min}</small>`)
    + row(t.rowPct(walks.length), out[0] + "%", out[1] + "%");
  drawCurve();
}

function render() {
  const t = tx();
  $("#now").textContent = hhmm(state.clock);
  $("#clock").value = state.clock;
  $("#replay").hidden = state.tab === "after" || state.tab === "next";  // those two tabs have no clock
  $("#codeIn").placeholder = t.codeHint;
  $$(".pace button").forEach((b) => b.classList.toggle("on", +b.dataset.pace === state.pace));
  $$(".sizes button").forEach((b) => b.classList.toggle("on", +b.dataset.size === state.size));
  if (state.tab === "safe") panelSafe();
  else if (state.tab === "after") Reconnect.panel();
  else if (state.tab === "story") panelStory();
  else if (state.tab === "next") panelNext();
  $("#replay").classList.toggle("live", state.live || state.doubt === "old");
  $("#legend").hidden = state.tab === "next" || state.tab === "after";
  $("#legendAfter").hidden = state.tab !== "after";
  $("#legendNext").hidden = state.tab !== "next";
  $("#replay .tag").textContent = state.doubt === "old" ? t.oldTag : state.live ? t.liveTag : t.replayTag;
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
  $("#listen").textContent = ear ? t.stopListen : t.listen;
  Reconnect.labels();
  if (D) render();
}

/* ---------------------------------------------------------------- every minute counts */

const PACES = [1, 0.6, 0.4];
let walks = null;                                   // every spot the 26 August water reached: when it arrives, the walk out

function shares(alarm) {
  if (!walks) {
    const keep = { size: state.size, origin: state.origin };
    Object.assign(state, { size: 1, origin: 0 });
    walks = [];
    for (let i = 0; i < G.n; i++) {
      if (G.over[i] || !(G.hand[i] < waveHeight(G.km[i]))) continue;
      const r = escape(i);
      walks.push({ arrive: D.clock.release + travel(G.km[i]), minutes: r ? r.minutes : Infinity });
    }
    Object.assign(state, keep);
  }
  return PACES.map((pace) => Math.round(100 * walks.filter((w) => alarm + D.clock.prepare + w.minutes / pace <= w.arrive).length / walks.length));
}

const CURVE = { left: 34, right: 382, top: 20, bottom: 172 };
const curveEnd = () => D.clock.sms + 5;
const curveX = (m) => CURVE.left + (m - D.clock.release) / (curveEnd() - D.clock.release) * (CURVE.right - CURVE.left);
const curveY = (p) => CURVE.bottom - p / 100 * (CURVE.bottom - CURVE.top);

function drawCurve() {
  const minutes = [];
  for (let m = D.clock.release; m <= curveEnd(); m++) minutes.push([m, shares(m)]);
  const chosen = PACES.indexOf(state.pace), now = Math.max(D.clock.release, Math.min(curveEnd(), state.clock));
  const line = (k) => `<polyline class="p${k}${k === chosen ? " on" : ""}" points="${minutes.map(([m, v]) => `${curveX(m).toFixed(1)},${curveY(v[k]).toFixed(1)}`).join(" ")}"/>`;
  const at = shares(now);
  $("#curve").innerHTML = [0, 50, 100].map((p) => `<path class="grid" d="M${CURVE.left} ${curveY(p)}H${CURVE.right}"/><text x="${CURVE.left - 6}" y="${curveY(p) + 4}" text-anchor="end">${p}%</text>`).join("")
    + [["ARGUS", D.clock.argus], ["SMS", D.clock.sms]].map(([name, m]) => `<path class="mark" d="M${curveX(m)} ${CURVE.top}V${CURVE.bottom}"/><text x="${curveX(m)}" y="12" text-anchor="middle">${name} ${hhmm(m)}</text>`).join("")
    + Array.from({ length: 6 }, (_, n) => Math.ceil(D.clock.release / 10) * 10 + n * 10).filter((m) => m <= curveEnd()).map((m) => `<text x="${curveX(m)}" y="190" text-anchor="middle">${hhmm(m)}</text>`).join("")
    + [0, 1, 2].filter((k) => k !== chosen).map(line).join("") + line(chosen)
    + `<path class="cursor" d="M${curveX(now)} ${CURVE.top}V${CURVE.bottom}"/><circle cx="${curveX(now)}" cy="${curveY(at[chosen])}" r="4.5"/>`;
  $("#curveSay").textContent = tx().curveSay(hhmm(now), ...at);
}

/* ---------------------------------------------------------------- what to build before the next flood */

const planned = new Map();
const once = (key, work) => planned.get(key) || planned.set(key, work()).get(key);
const pathPlan = () => once(`p${state.size}${state.pace}`, () => Prepare.paths(G, D, { size: SIZES[state.size], pace: state.pace }));
const hornPlan = () => once(`h${state.size}${state.radius}`, () => Prepare.horns(G, D, { size: SIZES[state.size], radius: state.radius, count: 16 }));

function nameNear(i) {
  let best = null, dist = Infinity;
  for (const p of D.places) {
    if (p.kind !== "village" || !p.name) continue;
    const d = metres(G.lat[i], G.lon[i], p.lat, p.lon);
    if (d < dist) { best = p; dist = d; }
  }
  return best ? (lang === "ne" && best.ne) || best.name : `${G.lat[i].toFixed(3)}, ${G.lon[i].toFixed(3)}`;
}

function panelNext() {
  const t = tx(), a = pathPlan(), h = hornPlan(), share = (n) => Math.round(100 * n / a.spots);
  $("#gain").innerHTML = t.gain(share(a.before), share(a.after), a.after - a.before);
  $("#paths").innerHTML = a.paths.map((p, n) => `<li><button data-n="${n}">${t.pathItem(nameNear(p.from), Math.round(p.metres), Math.round(p.rise), p.gain)}</button></li>`).join("");
  const horns = h.horns.slice(0, 8), reached = (n) => Math.round(100 * (h.horns[Math.min(n, h.horns.length) - 1]?.total || 0) / h.spots);
  $("#hornSay").textContent = t.hornSay(8, reached(8), 16, reached(16));
  $("#horns").innerHTML = horns.map((x, n) => `<li><button data-n="${n}">${t.hornItem(nameNear(x.at), x.gain)}</button></li>`).join("");
  $$("#radius button").forEach((b) => b.classList.toggle("on", +b.dataset.radius === state.radius));
}

const showPath = (n) => { const p = pathPlan().paths[n]; fit([[G.lat[p.from], G.lon[p.from]], [G.lat[p.to], G.lon[p.to]]], 1.6); };

function drawNext() {
  const a = pathPlan(), h = hornPlan(), node = (i) => toScreen(G.lat[i], G.lon[i]);
  const perMetre = Math.abs(toScreen(28, 85.2)[1] - toScreen(28.001, 85.2)[1]) / 111.32;
  h.horns.slice(0, 8).forEach((x, n) => {
    const [px, py] = node(x.at);
    ctx.beginPath(); ctx.arc(px, py, h.radius * perMetre, 0, 7);
    ctx.fillStyle = "rgba(251,179,21,.10)"; ctx.fill();
    ctx.strokeStyle = "rgba(251,179,21,.55)"; ctx.lineWidth = 1; ctx.stroke();
    dot(px, py, 4, "#fbb315", "#000"); label(`${n + 1}`, px + 7, py - 6, "#fbb315", 11);
  });
  for (const p of PLACES) { const [px, py] = toScreen(...p.at); dot(px, py, 3, "#d5dce1"); label(p[lang], px + 7, py + 4, "#d5dce1", 11); }
  const small = view.k < 9 ? 0.6 : 1;
  for (const i of a.saved) { const [px, py] = node(i); dot(px, py, 2.5 * small, "#38d16a"); }
  for (const i of a.trapped) { const [px, py] = node(i); dot(px, py, 3.5 * small, "#dc3c3d"); }
  a.paths.forEach((p, n) => {
    const [x0, y0] = node(p.from), [x1, y1] = node(p.to);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    ctx.strokeStyle = "#000"; ctx.lineWidth = 8; ctx.stroke();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 4; ctx.setLineDash([8, 5]); ctx.stroke(); ctx.setLineDash([]);
    dot(x1, y1, 6, "#fff", "#000");
    label(`${n + 1}`, x1 + 9, y1 - 7, "#fff", 14);
  });
}

/* The same list as a file any map program opens, for whoever walks the ground. */
function exportPlan() {
  const at = (i) => [G.lon[i], G.lat[i]];
  const features = [
    ...pathPlan().paths.map((p, n) => ({ type: "Feature", properties: { kind: "new path to survey", rank: n + 1, length_m: Math.round(p.metres), climb_m: Math.round(p.rise), more_places_out: p.gain }, geometry: { type: "LineString", coordinates: [at(p.from), at(p.to)] } })),
    ...hornPlan().horns.map((x, n) => ({ type: "Feature", properties: { kind: "loudspeaker", rank: n + 1, assumed_range_m: state.radius, more_places_reached: x.gain }, geometry: { type: "Point", coordinates: at(x.at) } })),
  ];
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify({ type: "FeatureCollection", features }, null, 1)], { type: "application/geo+json" }));
  link.download = "argus-survey.geojson";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/* ---------------------------------------------------------------- a warning from someone who sees the water */

const minuteNow = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
/* minutes since a code's time of day; a sender's clock a few minutes ahead still counts as now */
const codeAge = () => (minuteNow() - state.release + 1450) % 1440 - 10;
const report = { origin: null, size: 1 };
const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

function openReport() {
  const t = tx();
  report.origin = null; report.size = 1;
  $("#origins").innerHTML = t.origins.map((name, i) => `<button data-origin="${i}">${name}</button>`).join("");
  $$("#reportSizes button").forEach((b) => b.classList.toggle("on", b.dataset.size === "1"));
  $("#make").disabled = true; $("#ask").hidden = false; $("#made").hidden = true;
  $("#madeRadio").hidden = !watch.radio; $("#madeRadio").textContent = t.byRadio;
  $("#report").showModal();
}

function makeWarning() {
  Object.assign(state, { release: Math.floor(minuteNow() / 5) * 5, size: report.size, origin: report.origin });
  const code = encode(), t = tx();
  apply(code);
  $("#madeDigits").innerHTML = [...code].map((d) => `<b>${d}</b>`).join("");
  $("#madeMeaning").textContent = t.meaning(hhmm(state.release), t.origins[state.origin], t.sizes[state.size]);
  $("#ask").hidden = true; $("#made").hidden = false;
}

/* A message with a link that opens straight on the reader's own way out. */
function shareWarning() {
  const code = encode(), text = `${TEXT.ne.warnMsg(code)} ${TEXT.en.warnMsg(code)} ${location.origin}${location.pathname}?w=${code}&d=${dayOf(Date.now() - codeAge() * 60000)}`;
  if (navigator.share) navigator.share({ text }).catch(() => {});
  else location.href = "sms:?&body=" + encodeURIComponent(text);
}

function endLive() {
  Object.assign(state, { release: D.clock.release, origin: 0, size: 1, clock: D.clock.argus, live: false, doubt: null });
  setTab(state.tab);
}

/* A live warning counts down by the phone's clock. */
function tick() {
  if (!state.live) return;
  state.clock = state.release + Math.max(0, codeAge());
  render();
  if ($("#alarm").open) { $("#alarmWhen").textContent = $("#when").textContent; $("#alarmWalk").textContent = $("#walk").textContent; }
}

/* ---------------------------------------------------------------- long-range radio and the river watch */

/* The watcher says "river OK" every minute. Three minutes of nothing is itself the warning.
   Practice runs the same watch on a clock thirty times faster. */
const watch = { radio: null, practice: null, role: "listen", origin: 1, last: 0, sent: 0, every: 60e3, limit: 180e3 };
const stamp = () => hhmm(minuteNow()).replace(":", "");

function onRadio(text) {
  let m;
  if ((m = text.match(/ARGUS ROAD (\d{6})/))) Reconnect.receive(m[1], false);
  else if ((m = text.match(/ARGUS FLOOD (\d{5})/))) {
    const got = decode(m[1]);
    if (got && (minuteNow() - got.release + 1450) % 1440 < 190) receive(m[1], "radio");   // not an old one the radio kept
  } else if ((m = text.match(/ARGUS OK (\d) (\d\d)(\d\d)/))) {
    const age = (minuteNow() - (+m[2] * 60 + +m[3]) + 1450) % 1440 - 10;
    if (age <= 3 && watch.role === "listen") { watch.last = Date.now(); watch.origin = +m[1]; showBeat(); }
  }
}

function showBeat() {
  const t = tx(), active = watch.radio || watch.practice !== null;
  let text = "";
  if (active && watch.role === "watch") text = watch.sent ? t.watching(hhmm(minuteNow())) : "";
  else if (active) text = watch.last ? t.heardAgo(Math.round((Date.now() - watch.last) / 1000)) : t.waiting;
  else if (watch.silent) text = t.silentNow;
  $("#beat").textContent = text;
  $("#watch").hidden = !watch.radio;
  $("#whereRow").hidden = watch.role !== "watch";
  $("#cut").hidden = watch.practice === null;
  $("#madeRadio").hidden = !watch.radio;
  $$("#role button").forEach((b) => b.classList.toggle("on", b.dataset.role === watch.role));
}

/* Runs every second while a radio or a practice is on. */
function guard() {
  const now = Date.now();
  if (watch.radio && watch.role === "watch" && now - watch.sent >= watch.every) {
    watch.sent = now;
    watch.radio.send(`ARGUS OK ${watch.origin} ${stamp()}`).catch(() => {});
  }
  if (watch.role === "listen" && watch.last && now - watch.last > watch.limit) silence();
  else showBeat();
}

function silence() {
  const ago = Math.round((Date.now() - watch.last) / 60000), origin = watch.origin, drill = watch.practice !== null;
  endPractice();
  watch.last = 0; watch.silent = true;
  const before = drill ? { ...state } : null;
  Object.assign(state, { release: Math.floor(((minuteNow() - ago + 1440) % 1440) / 5) * 5, size: 1, origin });
  showBeat();
  receive(encode(), "silence", before);
}

let guarding = null;
function startGuard() {
  clearInterval(guarding);
  guarding = setInterval(guard, 1000);
  navigator.wakeLock?.request("screen").catch(() => {});
}

function endPractice() {
  clearInterval(watch.practice);
  watch.practice = null;
  watch.every = 60e3; watch.limit = 180e3;
}

function practise() {
  endPractice();
  audio();                                   // the tap that lets the siren sound later
  $("#cut").disabled = false;
  Object.assign(watch, { role: "listen", last: 0, silent: false, every: 2e3, limit: 6e3 });
  const beat = () => onRadio(`ARGUS OK 0 ${stamp()}`);
  watch.practice = setInterval(beat, 2000);
  $("#radioStatus").textContent = tx().practising;
  beat(); startGuard();
}

async function connectRadio() {
  const t = tx();
  if (!navigator.bluetooth) { $("#radioStatus").textContent = t.radioNo; return; }
  audio();
  endPractice();
  try {
    watch.radio = await Radio.connect(onRadio, () => {
      watch.radio = null; watch.last = 0; clearInterval(guarding);
      $("#radioStatus").textContent = tx().radioLost; showBeat();
    });
    $("#radioStatus").textContent = t.radioOk(watch.radio.name);
    startGuard();
  } catch {
    $("#radioStatus").textContent = t.radioFail;
  }
  showBeat();
}

function openRadio() {
  $("#where").innerHTML = tx().origins.map((name, i) => `<option value="${i}">${name}</option>`).join("");
  $("#where").value = watch.origin;
  showBeat();
  $("#radio").showModal();
}

function wireRadio() {
  $("#radioBtn").onclick = openRadio;
  $("#connect").onclick = connectRadio;
  $("#practice").onclick = practise;
  $("#cut").onclick = () => { clearInterval(watch.practice); watch.practice = 0; $("#cut").disabled = true; };
  $("#role").onclick = (e) => {
    if (!e.target.dataset.role) return;
    Object.assign(watch, { role: e.target.dataset.role, last: 0, sent: 0, origin: +$("#where").value });
    guard();
  };
  $("#where").onchange = () => { watch.origin = +$("#where").value; watch.sent = 0; };
  $("#madeRadio").onclick = () => watch.radio?.send(`ARGUS FLOOD ${encode()} move uphill now`).then(() => { $("#madeRadio").textContent = tx().sentRadio; }).catch(() => {});
  $$("#radio [data-close]").forEach((b) => { b.onclick = () => $("#radio").close(); });
}

/* ---------------------------------------------------------------- warning by sound */

let audioCtx, siren, ear = null;
function audio() {
  audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
  audioCtx.resume();
  return audioCtx;
}

function broadcast(then) {
  const ctx = audio(), samples = Signal.encode(encode(), ctx.sampleRate);
  const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
  buffer.copyToChannel(samples, 0);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.onended = () => { $("#send").disabled = false; $("#soundMsg").textContent = ""; then?.(); };
  $("#send").disabled = true;
  $("#soundMsg").textContent = tx().sending;
  source.start();
}

function stopListening() {
  if (!ear) return;
  clearInterval(ear.timer);
  ear.node.disconnect();
  ear.stream.getTracks().forEach((track) => track.stop());
  ear.lock?.release();
  ear = null;
  $("#listen").textContent = tx().listen;
  $("#soundMsg").textContent = "";
}

/* Keeps the last six seconds the microphone heard and looks for a warning in them. Nothing is sent anywhere. */
async function listen() {
  if (ear) return stopListening();
  const ctx = audio();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch {
    $("#soundMsg").textContent = tx().noMic;
    return;
  }
  const kept = new Float32Array(ctx.sampleRate * 6);
  const source = ctx.createMediaStreamSource(stream), node = ctx.createScriptProcessor(4096, 1, 1), mute = ctx.createGain();
  mute.gain.value = 0;
  node.onaudioprocess = (e) => {
    const chunk = e.inputBuffer.getChannelData(0);
    kept.copyWithin(0, chunk.length);
    kept.set(chunk, kept.length - chunk.length);
  };
  source.connect(node); node.connect(mute); mute.connect(ctx.destination);
  ear = { stream, node, source, kept };
  ear.timer = setInterval(() => {
    const code = Signal.decode(kept, ctx.sampleRate, (c) => !!decode(c));
    if (code) { stopListening(); receive(code, "heard"); }
  }, 700);
  navigator.wakeLock?.request("screen").then((lock) => { if (ear) ear.lock = lock; }, () => {});
  $("#listen").textContent = tx().stopListen;
  $("#soundMsg").textContent = tx().listening;
}

function stopSiren() {
  siren?.forEach((o) => o.stop());
  siren = null;
  navigator.vibrate?.(0);
}

function startSiren() {
  stopSiren();
  const ctx = audio(), tone = ctx.createOscillator(), sweep = ctx.createOscillator(), depth = ctx.createGain(), level = ctx.createGain();
  tone.type = "sawtooth"; tone.frequency.value = 850;
  sweep.frequency.value = 0.8; depth.gain.value = 300; level.gain.value = 0.25;
  sweep.connect(depth); depth.connect(tone.frequency); tone.connect(level); level.connect(ctx.destination);
  tone.start(); sweep.start();
  siren = [tone, sweep];
  navigator.vibrate?.([600, 300, 600, 300, 600, 300, 600]);
}

/* A warning has arrived: say what it means for this spot, and only sound the siren if the water comes here.
   A phone that heard it plays it once more for the next house, then sounds its own siren. */
const passed = new Set();
function receive(code, how, before = null, sent) {
  if (!apply(code, sent)) return;
  if (how === "silence") { state.doubt = "silent"; render(); }
  const t = tx(), v = judge(), box = $("#alarm"), danger = v.kind === "go" || v.kind === "near";
  const stale = state.doubt === "old";              // an old warning gets no siren, no countdown and is not passed on
  box.className = stale || how === "silence" || !danger ? "near" : v.kind;
  $("#alarm .from").textContent = t[how === "silence" ? "silenceHead" : how];
  $("#alarmHead").textContent = $("#head").textContent;
  $("#alarmWhen").textContent = $("#when").textContent;
  $("#alarmWalk").textContent = $("#walk").textContent || $("#rule").textContent;
  $("#alarmNote").textContent = how === "silence" ? t.silenceNote : t.liveNote;
  if (stale) {
    $("#alarmHead").textContent = t.oldHead;
    $("#alarmWhen").textContent = "";
    $("#alarmWalk").textContent = t.oldRule;
  } else if (!danger) {
    $("#alarmHead").textContent = t.warnAway;
    $("#alarmWhen").textContent = "";
    $("#alarmWalk").textContent = t.warnAwayRule;
  }
  $("#alarmRelay").hidden = !!before || stale;
  $("#alarmStop").hidden = stale;
  $("#alarmNote").hidden = stale;
  if (before) {
    $("#alarm .from").textContent += ` · ${t.drill}`;
    $("#alarmNote").textContent = t.drillNote;
  }
  if (!box.open) box.showModal();
  if (stale) stopSiren();                           // one may still be sounding, and its button is now hidden
  if (how === "heard" && !stale && !passed.has(code)) watch.radio?.send(`ARGUS FLOOD ${code} move uphill now`).catch(() => {});   // shouting distance -> kilometres
  const sound = () => { if (box.open) startSiren(); };
  if ((how === "heard" || how === "radio") && !stale && $("#pass").checked && !passed.has(code)) {
    passed.add(code);
    setTimeout(() => (box.open ? broadcast(sound) : null), 600 + Math.random() * 2400);   // so neighbours do not all speak at once
  } else if (!stale) sound();
  if (before) { Object.assign(state, before); setTab(before.tab); }
}

/* A code, typed, tapped or heard, sets the flood this phone works from. */
function apply(code, sent) {
  const got = decode(code);
  $("#codeErr").textContent = got ? "" : tx().codeErr;
  if (!got) return false;
  Object.assign(state, got);
  /* A code from the last three hours runs on the phone's clock; anything else is old and stays still.
     A code has no date, so a shared link carries it: another day's link, or one without a date, is old. */
  const age = codeAge();
  state.live = age < 180 && (sent === undefined || sent === dayOf(Date.now() - age * 60000));
  state.doubt = state.live ? null : "old";
  state.clock = state.live ? state.release + Math.max(0, age) : Math.max(state.release, Math.min(state.clock, state.release + 115));
  play(false); setTab("safe");
  return true;
}

/* ---------------------------------------------------------------- the village card */

/* A plain black-on-white map of the way up, so it can be printed and pinned where people gather. */
function cardMap(v) {
  const W = 1000, H = 640, spot = state.spot;
  const points = [[spot.lat, spot.lon], ...(v.route ? v.route.path.map((i) => [G.lat[i], G.lon[i]]) : [])];
  const lats = points.map((p) => p[0]), lons = points.map((p) => p[1]);
  const lat = (Math.min(...lats) + Math.max(...lats)) / 2, lon = (Math.min(...lons) + Math.max(...lons)) / 2;
  const px = Math.min(W / Math.max(600, (Math.max(...lons) - Math.min(...lons)) * 98300 * 1.5),
    H / Math.max(400, (Math.max(...lats) - Math.min(...lats)) * 111320 * 1.5));      // pixels per metre
  const at = (a, b) => [W / 2 + (b - lon) * 98300 * px, H / 2 - (a - lat) * 111320 * px];
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext("2d");
  c.fillStyle = "#fff"; c.fillRect(0, 0, W, H);

  const [south, west, north, east] = D.box, [w, h] = D.image;
  const mask = document.createElement("canvas");
  mask.width = w; mask.height = h;
  const water = new ImageData(w, h);
  for (let i = 0; i < w * h * 4; i += 4)
    if (pix[i + 1] !== 255 && pix[i + 2] >= ORIGIN_KM[state.origin] && pix[i + 1] < waveHeight(pix[i + 2])) water.data.set([168, 205, 236, 255], i);
  mask.getContext("2d").putImageData(water, 0, 0);
  const [x0, y0] = at(north, west), [x1, y1] = at(south, east);
  c.drawImage(mask, x0, y0, x1 - x0, y1 - y0);

  const path = (nodes, colour, width, dash = []) => {
    c.beginPath();
    nodes.forEach((i, n) => { const [x, y] = at(G.lat[i], G.lon[i]); n ? c.lineTo(x, y) : c.moveTo(x, y); });
    c.strokeStyle = colour; c.lineWidth = width; c.setLineDash(dash); c.lineCap = c.lineJoin = "round"; c.stroke(); c.setLineDash([]);
  };
  D.edges.u.forEach((u, e) => path([u, D.edges.v[e]], D.edges.bridge[e] >= 0 ? "#c0262b" : "#8a9096", D.edges.bridge[e] >= 0 ? 7 : D.edges.kind[e] === 2 ? 4 : 2));
  if (v.route) { path(v.route.path, "#000", 13); path(v.route.path, "#1fae54", 7); }

  const mark = (a, b, colour, text) => {
    const [x, y] = at(a, b);
    c.beginPath(); c.arc(x, y, 13, 0, 7); c.fillStyle = colour; c.fill(); c.lineWidth = 4; c.strokeStyle = "#000"; c.stroke();
    c.font = '700 26px "Helvetica Neue","Kohinoor Devanagari",sans-serif';
    const left = x + 22 + c.measureText(text).width > W ? x - 22 - c.measureText(text).width : x + 22;
    c.lineWidth = 6; c.strokeStyle = "#fff"; c.strokeText(text, left, y + 9); c.fillStyle = "#000"; c.fillText(text, left, y + 9);
  };
  mark(spot.lat, spot.lon, "#dc3c3d", `${TEXT.ne.cardYou} · ${TEXT.en.cardYou}`);
  if (v.route) { const end = v.route.path[v.route.path.length - 1]; mark(G.lat[end], G.lon[end], "#1fae54", `${TEXT.ne.safeHere} · ${TEXT.en.safeHere}`); }
  c.fillStyle = "#000"; c.fillRect(24, H - 28, 100 * px, 6);
  c.font = "600 20px sans-serif"; c.fillText("100 m", 24, H - 38); c.fillText("N ↑", W - 62, 34);
  return canvas.toDataURL();
}

function makeCard() {
  const v = judge(), place = PLACES.find((p) => p.id === state.chip);
  const moves = v.route && v.route.path.length > 1;
  const times = () => PACES.map((pace) => Math.max(1, Math.round(v.route.minutes / pace)));
  const block = (t, key) => `<div class="${key}"><h${key === "ne" ? 1 : 2}>${t.cardTitle}</h${key === "ne" ? 1 : 2}>
    <p class="way">${moves ? walkText({ ...v, minutes: v.route.minutes }, t) : t.cardAbove}</p>
    ${moves ? `<p>${t.cardTimes(...times())}</p>` : ""}<p>${t.cardRules}</p><p>${t.cardSigns}</p></div>`;
  $("#print").innerHTML = `<header><b>ARGUS</b><span>${place ? `${place.ne} · ${place.en}` : ""}</span><small>${TEXT.ne.cardSpot} · ${TEXT.en.cardSpot} ${state.spot.lat.toFixed(5)}, ${state.spot.lon.toFixed(5)}</small></header>
    ${block(TEXT.ne, "ne")}<img src="${cardMap(v)}" alt="">${block(TEXT.en, "en")}
    <div class="numbers"><span>${TEXT.ne.cardNumbers} · ${TEXT.en.cardNumbers}</span><i></i><i></i><i></i><i></i><i></i></div>
    <footer><b>${TEXT.en.police} · ${TEXT.en.ambulance}</b><span>${TEXT.ne.cardFoot} ${TEXT.en.cardFoot} ishangite.github.io/argus</span></footer>`;
}

async function printCard() {
  makeCard();
  await $("#print img").decode().catch(() => {});
  print();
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
  fit(pts, pts.length > 1 ? 1.5 : 3.5);      // with no way to draw, show the neighbourhood
}

function setTab(tab) {
  state.tab = tab;
  $$("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
  $$("[data-panel]").forEach((el) => { el.hidden = el.dataset.panel !== tab; });
  if (tab === "safe") focusSpot();
  else if (tab === "next" && pathPlan().paths.length) showPath(0);
  else fitValley();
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
  if (!localStorage.getItem("introSeen") && !/[?&](nointro|w=|r=)/.test(location.search)) intro.showModal();
}

function wire() {
  $("#lang").onclick = $("#introLang").onclick = (e) => { if (e.target.dataset.lang) { lang = e.target.dataset.lang; localStorage.setItem("lang", lang); language(); } };
  $("#tabs").onclick = (e) => { const b = e.target.closest("button"); if (b) setTab(b.dataset.tab); };
  $("#places").onclick = (e) => {
    const p = PLACES.find((x) => x.id === e.target.dataset.id);
    if (p) { choosePlace(p); focusSpot(); render(); }
  };
  $("#gps").onclick = () => navigator.geolocation?.getCurrentPosition(({ coords }) => {
    if (coords.accuracy > 50) return alert(tx().poorGps(Math.round(coords.accuracy)));
    const [south, west, north, east] = D.box;
    if (coords.latitude < south || coords.latitude > north || coords.longitude < west || coords.longitude > east) return alert(tx().outside);
    chooseLatLon(coords.latitude, coords.longitude); focusSpot(); render();
  }, () => alert(tx().tap), { enableHighAccuracy: true, timeout: 15000 });
  $("#size").onclick = (e) => { if (e.target.dataset.size) { state.size = +e.target.dataset.size; render(); } };
  $("#enter").onsubmit = (e) => {
    e.preventDefault();
    const code = $("#codeIn").value.replace(/\D/g, "");
    if (code.length !== 6) apply(code);
    else $("#codeErr").textContent = Reconnect.receive(code) ? "" : tx().codeErr;
  };
  $("#send").onclick = () => broadcast();
  $("#reportBtn").onclick = openReport;
  $("#origins").onclick = (e) => {
    if (e.target.dataset.origin === undefined) return;
    report.origin = +e.target.dataset.origin; $("#make").disabled = false;
    $$("#origins button").forEach((b) => b.classList.toggle("on", b === e.target));
  };
  $("#reportSizes").onclick = (e) => {
    if (e.target.dataset.size === undefined) return;
    report.size = +e.target.dataset.size;
    $$("#reportSizes button").forEach((b) => b.classList.toggle("on", b === e.target));
  };
  $("#make").onclick = makeWarning;
  $("#madePlay").onclick = () => broadcast();
  $("#madeShare").onclick = shareWarning;
  $$("#report [data-close]").forEach((b) => { b.onclick = () => $("#report").close(); });
  $("#endLive").onclick = endLive;
  $("#export").onclick = exportPlan;
  $("#radius").onclick = (e) => { if (e.target.dataset.radius) { state.radius = +e.target.dataset.radius; render(); } };
  $("#size3").onclick = $("#size2").onclick = (e) => { if (e.target.dataset.size) { state.size = +e.target.dataset.size; render(); } };
  $("#paths").onclick = (e) => { const b = e.target.closest("button"); if (b) { showPath(+b.dataset.n); draw(); } };
  $("#horns").onclick = (e) => {
    const b = e.target.closest("button");
    if (b) { const at = hornPlan().horns[+b.dataset.n].at; fit([[G.lat[at], G.lon[at]]], 1.4); draw(); }
  };
  wireRadio();
  Reconnect.wire();
  $("#alarm").onpointerdown = () => audioCtx?.resume();      // a phone only lets sound start after a touch
  setInterval(tick, 10000);
  $("#listen").onclick = listen;
  $("#cardBtn").onclick = printCard;
  $$(".pace").forEach((el) => { el.onclick = (e) => { if (e.target.dataset.pace) { state.pace = +e.target.dataset.pace; render(); } }; });
  const scrub = (e) => {
    if (!e.buttons && e.type !== "pointerdown") return;
    const box = $("#curve").getBoundingClientRect(), x = (e.clientX - box.left) / box.width * 390;
    const m = D.clock.release + (x - CURVE.left) / (CURVE.right - CURVE.left) * (curveEnd() - D.clock.release);
    play(false); state.clock = Math.round(Math.max(D.clock.release, Math.min(curveEnd(), m))); render();
  };
  $("#curve").onpointerdown = $("#curve").onpointermove = scrub;
  $("#alarmShow").onclick = () => { $("#alarm").close(); focusSpot(); render(); };
  $("#alarmStop").onclick = stopSiren;
  $("#alarmRelay").onclick = () => { stopSiren(); broadcast(); };
  $("#alarm").onclose = stopSiren;
  $("#speak").onclick = () => {
    speechSynthesis.cancel();
    const say = new SpeechSynthesisUtterance(["#head", "#when", "#walk", "#rule"].map((s) => $(s).textContent).join(" "));
    say.lang = lang === "ne" ? "ne-NP" : "en-IN";
    const voice = speechSynthesis.getVoices().find((x) => x.lang.startsWith(lang)) || (lang === "ne" && speechSynthesis.getVoices().find((x) => x.lang.startsWith("hi")));
    if (voice) say.voice = voice;
    speechSynthesis.speak(say);
  };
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
    if (tapped && state.tab === "after") return Reconnect.tap(e.offsetX, e.offsetY);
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
  const query = new URLSearchParams(location.search), linked = query.get("w");
  if (linked) receive(linked, "linked", null, query.get("d") || "");
  const reported = new URLSearchParams(location.search).get("r");
  if (reported) Reconnect.receive(reported);
  /* The city control room needs the Python planner: a local server, or the browser build. */
  if (/\.github\.io$/.test(location.hostname)) $("#control").hidden = $("#introCity").hidden = false;   // runs in the browser there (local.js)
  else fetch("api/ping").then((r) => { $("#control").hidden = $("#introCity").hidden = !r.ok; }).catch(() => {});
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}

start();
