"""Assemble the static site: the two web apps plus the Python planner the browser runs.

    python build_site.py [output folder, default _site]
"""
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PYTHON = ["server.py", "engine.py", "safety.py", "argus_bridge.py", "cameras.py", "snapshot/pune.json.gz", "snapshot/benchmark.json"]


def build(out: Path) -> list[str]:
    shutil.copytree(ROOT / "static", out, dirs_exist_ok=True)
    files = PYTHON + sorted(f"scenarios/{p.name}" for p in (ROOT / "scenarios").glob("*.json"))
    for name in files:
        target = out / "py" / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / name, target)
    (out / "py" / "files.json").write_text(json.dumps(files))
    (out / ".nojekyll").touch()
    return files


if __name__ == "__main__":
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "_site"
    print(f"{len(build(out))} planner files and the pages written to {out}")
