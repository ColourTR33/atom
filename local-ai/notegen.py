"""Note generation via a local Ollama LLM (Req 6: Note_Generator, on-device path).

Turns a meeting transcript into structured note fields (summary, decisions,
actions). Talks to the local Ollama HTTP API only (localhost:11434) using the
standard library, so no third-party client and no network egress. format=json
constrains the model to emit a single JSON object, so even a small local model
returns something parseable.
"""
from __future__ import annotations

import json
import os
import urllib.request
from typing import Any, Dict, List

OLLAMA_URL = os.environ.get("ATOM_OLLAMA_URL", "http://localhost:11434") + "/api/chat"
DEFAULT_MODEL = os.environ.get("ATOM_OLLAMA_MODEL", "gemma3:4b")

SYSTEM = (
    "You convert a meeting transcript into a concise structured note. "
    "Reply with a single JSON object and nothing else."
)

SCHEMA_HINT = (
    "Return JSON with exactly these keys:\n"
    '  "summary": a 2 to 3 sentence executive summary (plain string),\n'
    '  "decisions": array of strings, each a decision the meeting made,\n'
    '  "actions": array of objects, each {"text": string, "owner": string, "due": string or null}.\n'
    "Use [] when there are no decisions or actions. Do not invent content that is "
    "not supported by the transcript."
)


def _post(body: Dict[str, Any], timeout: float) -> Dict[str, Any]:
    req = urllib.request.Request(
        OLLAMA_URL,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.load(resp)


def _norm_actions(raw: Any) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    if not isinstance(raw, list):
        return out
    for a in raw:
        if isinstance(a, str):
            text, owner, due = a, "", None
        elif isinstance(a, dict):
            text = str(a.get("text", "")).strip()
            owner = str(a.get("owner", "") or "").strip()
            due = a.get("due")
            due = str(due).strip() if due not in (None, "", "null") else None
        else:
            continue
        if text:
            out.append({"text": text, "owner": owner, "due": due})
    return out


def generate_note(transcript: str, model: str | None = None, timeout: float = 180.0) -> Dict[str, Any]:
    model = model or DEFAULT_MODEL
    body = {
        "model": model,
        "stream": False,
        "format": "json",
        "options": {"temperature": 0.2},
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": SCHEMA_HINT + "\n\nTranscript:\n" + transcript},
        ],
    }
    resp = _post(body, timeout)
    content = resp.get("message", {}).get("content", "{}")
    data = json.loads(content)
    return {
        "summary": str(data.get("summary", "")).strip(),
        "decisions": [str(d).strip() for d in data.get("decisions", []) if str(d).strip()],
        "actions": _norm_actions(data.get("actions", [])),
        "model": model,
    }


if __name__ == "__main__":
    import sys
    text = sys.stdin.read() if len(sys.argv) < 2 else sys.argv[1]
    print(json.dumps(generate_note(text), indent=2))