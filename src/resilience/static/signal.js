"use strict";
/* The five-digit warning as sound, so a radio or a loudspeaker can carry it to every phone that is listening.
   One tone per symbol; a repeated digit is sent as REPEAT, so neighbouring tones always differ and an echo
   cannot merge two digits into one. The code's own check digit rejects anything heard wrong. */
const Signal = (() => {
  const REPEAT = 10, MARK = 11;
  const pitch = (s) => 1100 + 150 * s;                  // 1.1 to 2.75 kHz: small speakers and radios carry it
  const TONE = 0.16, GAP = 0.04, HEAD = 0.34, TIMES = 2;

  function encode(code, rate) {
    const symbols = [];
    for (const d of code) symbols.push(symbols.length && symbols[symbols.length - 1] === +d ? REPEAT : +d);
    const tones = [];
    for (let n = 0; n < TIMES; n++) tones.push([MARK, HEAD], ...symbols.map((s) => [s, TONE]));
    const length = tones.reduce((sum, [, sec]) => sum + Math.round((sec + GAP) * rate), 0);
    const out = new Float32Array(length);
    let at = 0;
    for (const [s, sec] of tones) {
      const n = Math.round(sec * rate), fade = Math.round(0.008 * rate);
      for (let i = 0; i < n; i++)
        out[at + i] = 0.8 * Math.min(1, i / fade, (n - i) / fade) * Math.sin(2 * Math.PI * pitch(s) * i / rate);
      at += n + Math.round(GAP * rate);
    }
    return out;
  }

  /* Which symbol, if any, holds most of the energy in this short window (Goertzel filter). */
  function hear(x, from, n, coeff) {
    let total = 0;
    for (let i = from; i < from + n; i++) total += x[i] * x[i];
    if (total / n < 1e-6) return -1;
    let best = -1, share = 0.25;
    for (let s = 0; s <= MARK; s++) {
      let a = 0, b = 0;
      for (let i = from; i < from + n; i++) { const c = x[i] + coeff[s] * a - b; b = a; a = c; }
      const part = 2 * (a * a + b * b - coeff[s] * a * b) / (n * total);
      if (part > share) { best = s; share = part; }
    }
    return best;
  }

  /* The first five-digit code in the recording that passes `valid`, or null. */
  function decode(x, rate, valid) {
    const n = Math.round(0.04 * rate), hop = Math.round(0.01 * rate);
    const coeff = Array.from({ length: MARK + 1 }, (_, s) => 2 * Math.cos(2 * Math.PI * pitch(s) / rate));
    const symbols = [];
    let last = -1, run = 0;
    for (let at = 0; at + n <= x.length; at += hop) {
      const s = hear(x, at, n, coeff);
      if (s < 0) continue;                              // silence or noise between tones
      run = s === last ? run + 1 : 1;
      last = s;
      if (run === 6 && symbols[symbols.length - 1] !== s) symbols.push(s);   // held for 60 ms: a real tone
    }
    for (let i = 0; i + 5 < symbols.length; i++) {
      if (symbols[i] !== MARK) continue;
      let code = "";
      for (const s of symbols.slice(i + 1, i + 6)) code += s === REPEAT ? code.slice(-1) : s === MARK ? "x" : s;
      if (code.length === 5 && valid(code)) return code;
    }
    return null;
  }

  return { encode, decode, seconds: TIMES * (HEAD + GAP + 5 * (TONE + GAP)) };
})();
if (typeof module !== "undefined") module.exports = Signal;
