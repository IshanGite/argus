"use strict";
/* Runs server.py, engine.py and safety.py unchanged inside the browser (Pyodide: CPython compiled to
   WebAssembly, with numpy and scipy). build_site.py puts those files under py/. */
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";
const say = (progress) => postMessage({ progress });

const ready = (async () => {
  say("Starting the city planner in your browser… step 1 of 3: Python (large download on the first visit only)");
  const { loadPyodide } = await import(PYODIDE + "pyodide.mjs");
  const py = await loadPyodide({ indexURL: PYODIDE });
  say("Step 2 of 3: maths libraries");
  await py.loadPackage(["numpy", "scipy"]);
  say("Step 3 of 3: the Pune street map");
  const files = await (await fetch("py/files.json")).json();
  for (const name of files) {
    const res = await fetch("py/" + name);
    if (!res.ok) throw new Error(`could not load ${name}`);
    const path = "/app/" + name;
    py.FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
    py.FS.writeFile(path, new Uint8Array(await res.arrayBuffer()));
  }
  py.runPython(`
import json, sys, types
sys.path.insert(0, "/app")

# A browser tab has no local photo model and no mesh phone, so outside calls report "unavailable".
requests = types.ModuleType("requests")
class RequestException(Exception):
    pass
def unavailable(*args, **kwargs):
    raise RequestException("not available in the browser")
requests.RequestException, requests.post, requests.get = RequestException, unavailable, unavailable
sys.modules["requests"] = requests

import server
app = server.App()

def handle(path, body):
    status, result = server.answer(app, path, None if body is None else json.loads(body))
    return status, json.dumps(result)
`);
  say("");
  return py.globals.get("handle");
})();
ready.catch((err) => { console.error(err); say("The city planner could not start. Check the connection and reload. The public flood page still works."); });

onmessage = async ({ data: { id, path, body } }) => {
  try {
    const handle = await ready;
    const out = handle(path, body);
    const [status, text] = out.toJs();
    out.destroy();
    postMessage({ id, status, text });
  } catch (err) {
    postMessage({ id, error: String(err) });
  }
};
