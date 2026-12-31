"use strict";
/* On a static host (GitHub Pages) there is no Python server, so the same planner runs inside the
   visitor's browser: py-worker.js loads it with Pyodide and the /api/ calls are answered there. */
window.ARGUS_IN_BROWSER = /\.github\.io$/.test(location.hostname) || new URLSearchParams(location.search).has("browser");

if (window.ARGUS_IN_BROWSER) (() => {
  const network = window.fetch.bind(window), worker = new Worker("py-worker.js", { type: "module" }), waiting = new Map();
  let next = 0;

  const note = document.createElement("div");
  note.id = "booting";
  note.setAttribute("role", "status");
  note.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:100;padding:12px 20px;" +
    "border-radius:10px;background:#0b1620;color:#eaf2f8;border:1px solid #2b4a63;font:14px/1.4 system-ui,sans-serif;" +
    "box-shadow:0 8px 30px rgba(0,0,0,.45);text-align:center;max-width:90vw";
  note.textContent = "Starting the city planner in your browser…";
  document.body.append(note);

  worker.onmessage = ({ data }) => {
    if (data.progress !== undefined) {
      note.textContent = data.progress;
      note.hidden = !data.progress;
      return;
    }
    const call = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error) call.reject(new Error(data.error));
    else call.resolve(new Response(data.text, { status: data.status, headers: { "Content-Type": "application/json" } }));
  };

  window.fetch = (input, options) => {
    const url = new URL(typeof input === "string" ? input : input.url, location.href);
    const at = url.pathname.indexOf("/api/");
    if (url.origin !== location.origin || at < 0) return network(input, options);
    const path = url.pathname.slice(at);
    if (path === "/api/ping") return Promise.resolve(new Response('{"ok": true}', { status: navigator.onLine ? 200 : 503 }));
    return new Promise((resolve, reject) => {
      waiting.set(++next, { resolve, reject });
      worker.postMessage({ id: next, path, body: options?.body });
    });
  };
})();
