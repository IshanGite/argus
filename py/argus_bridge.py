"""ARGUS field sensing: a photo or note from the ground closes a road and alerts the mesh.

The photo is read by a local Qwen2.5-VL model through Ollama (no cloud calls).
If the model is not available, the typed note is classified by keywords and the
result says so.
"""
from __future__ import annotations

import base64
import json
import os
import re
import sys
from pathlib import Path

import requests

OLLAMA = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
MODEL = os.environ.get("ARGUS_VLM_MODEL", "qwen2.5vl:3b")
PROMPT = (
    "You are a road safety camera. Look at the photo and answer with JSON only: "
    '{"flooded": true or false, "road_blocked": true or false, '
    '"severity": "none" or "shallow" or "deep", "description": "one short factual sentence about the road"}. '
    "road_blocked is true only if water, debris or damage stops people or vehicles from passing."
)
# Keyword rules for a typed note, in English, Hindi and Marathi. They never guess "open": a road counts as
# passable only when the note says so outright, and anything unclear is left for a person to check.
def words(*patterns: str) -> re.Pattern:
    return re.compile("|".join(patterns), re.I)


BROKEN = words(r"washed\s*(away|out)", r"collaps", r"broken", r"caved", r"gave way", r"swept",
               "टूट", "तुट", "तुटला", "बह गय", "बह गई", "वाहून गे", "खचल", "ढह")
BLOCKED = words(r"block", r"closed", r"impassable", r"not\s+passable", r"can\s*(no|')?t\s+(pass|cross|get through|go)",
                r"cannot\s+(pass|cross|get through|go)", r"no way through", r"submerg", r"under\s*water", r"\bdeep\b",
                r"stuck", r"not\s+(clear|open)", "बंद", "बन्द", "अडक", "अडथळा", "डूब", "बुड", "जलमग्न")
CLEAR = words(r"(?<!not )(?<!un)\b(passable|reopened)\b", r"open again", r"road (is )?(now )?(clear|open)\b",
              r"(has|have) (been )?cleared", r"water (has )?receded", r"\bno (water|flood)", r"not flooded",
              "रास्ता खुला", "पानी उतर", "रस्ता सुरू", "रस्ता मोकळा", "पाणी ओसर")
WATER = words(r"flood", r"water", r"inundat", r"overflow", "बाढ", "पानी", "पाणी", "पूर आ")


def classify_text(text: str) -> dict:
    broken, blocked_word = bool(BROKEN.search(text)), bool(BLOCKED.search(text))
    clear = bool(CLEAR.search(text)) and not broken and not re.search(r"not\s+(yet\s+)?(clear|open|passable)", text, re.I)
    blocked = broken or (blocked_word and not clear)
    flooded = bool(WATER.search(text)) and not clear
    return {"flooded": flooded, "road_blocked": blocked, "clear": clear and not blocked,
            "review": not blocked and not clear,
            "severity": "deep" if blocked else ("unknown" if not clear else "none"),
            "description": text.strip() or "No description given.", "source": "keyword rules on the typed note"}


def analyse(image: bytes | None, note: str = "") -> dict:
    if image:
        try:
            reply = requests.post(f"{OLLAMA}/api/generate", timeout=180, json={
                "model": MODEL, "prompt": PROMPT, "images": [base64.b64encode(image).decode()],
                "stream": False, "format": "json", "options": {"temperature": 0, "num_predict": 200},
            })
            reply.raise_for_status()
            found = json.loads(reply.json()["response"])
            blocked = bool(found.get("road_blocked")) or classify_text(note)["road_blocked"]
            return {"flooded": bool(found.get("flooded")), "road_blocked": blocked, "clear": not blocked, "review": False,
                    "severity": str(found.get("severity", "none")),
                    "description": str(found.get("description", ""))[:240],
                    "source": f"{MODEL} running locally"}
        except (requests.RequestException, KeyError, ValueError) as exc:
            result = classify_text(note)
            result["source"] += f" (vision model unavailable: {type(exc).__name__})"
            return result
    return classify_text(note)


_clients: dict = {}


def alert(finding: dict, lat: float, lon: float) -> str:
    """Tell responders that a road is blocked."""
    return broadcast(f"[FLOOD] Road blocked near {finding.get('road') or 'reported point'} "
                     f"({lat:.4f},{lon:.4f}). {finding['description']}")


def broadcast(message: str) -> str:
    """Send over the Bitchat mesh if a phone is configured, else report the text."""
    ip = os.environ.get("BITCHAT_IP")
    if not ip:
        return f"Not sent (no mesh phone configured). Message ready: {message}"
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ai-surveillance"))
    try:
        from core.bitchat import BitchatAlertClient
    except ImportError as exc:
        return f"Not sent (ARGUS mesh dependencies missing: {exc.name}). Message ready: {message}"
    where = (ip, int(os.environ.get("BITCHAT_PORT", 8765)))
    client = _clients.get(where)        # each client owns a sender thread, so keep one per phone
    if client is None:
        client = _clients[where] = BitchatAlertClient(ip=where[0], port=where[1])
    if not client.check_connection():
        return f"Not sent (mesh phone unreachable). Message ready: {message}"
    client.send_scene(message)
    return f"Sent to the mesh: {message}"
