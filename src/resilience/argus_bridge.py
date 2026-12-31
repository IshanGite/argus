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
FLOOD_WORDS = re.compile(r"flood|water\s*logg|waterlogg|submerg|under\s*water|inundat|overflow", re.I)
BLOCK_WORDS = re.compile(r"block|closed|collapse|submerg|under\s*water|impassable|washed|deep", re.I)
CLEAR_WORDS = re.compile(r"\b(no|not|cleared|receded|open again|reopened)\b", re.I)


def classify_text(text: str) -> dict:
    cleared = bool(CLEAR_WORDS.search(text))
    flooded = bool(FLOOD_WORDS.search(text)) and not cleared
    blocked = bool(BLOCK_WORDS.search(text)) and not cleared
    return {"flooded": flooded, "road_blocked": blocked,
            "severity": "deep" if blocked else ("shallow" if flooded else "none"),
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
            return {"flooded": bool(found.get("flooded")), "road_blocked": bool(found.get("road_blocked")),
                    "severity": str(found.get("severity", "none")),
                    "description": str(found.get("description", ""))[:240],
                    "source": f"{MODEL} running locally"}
        except (requests.RequestException, KeyError, ValueError) as exc:
            result = classify_text(note)
            result["source"] += f" (vision model unavailable: {type(exc).__name__})"
            return result
    return classify_text(note)


def alert(finding: dict, lat: float, lon: float) -> str:
    """Broadcast over the Bitchat mesh if a phone is configured, else report the text."""
    message = (f"[FLOOD] Road blocked near {finding.get('road') or 'reported point'} "
               f"({lat:.4f},{lon:.4f}). {finding['description']}")
    ip = os.environ.get("BITCHAT_IP")
    if not ip:
        return f"Not sent (no mesh phone configured). Message ready: {message}"
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ai-surveillance"))
    try:
        from core.bitchat import BitchatAlertClient
    except ImportError as exc:
        return f"Not sent (ARGUS mesh dependencies missing: {exc.name}). Message ready: {message}"
    client = BitchatAlertClient(ip=ip, port=int(os.environ.get("BITCHAT_PORT", 8765)))
    if not client.check_connection():
        return f"Not sent (mesh phone unreachable). Message ready: {message}"
    client.send_scene(message)
    return f"Sent to the mesh: {message}"
