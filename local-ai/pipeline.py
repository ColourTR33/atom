"""Local meeting-note pipeline: audio -> Whisper STT -> Ollama note fields ->
structured Meeting_Note JSON, and (if node is present) the canonical Meeting_Note
markdown via atom-core note-serializer.

This is the on-device branch of the AI orchestrator (Req 16.1): Whisper and
Ollama are the on-device "endpoints", so no content leaves the machine. It feeds
the same deterministic Note_Serializer and Review_Queue the service already uses.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
from datetime import date
from typing import Any, Dict, List

from transcribe import transcribe
from notegen import generate_note

HERE = os.path.dirname(os.path.abspath(__file__))


def _words(s: str) -> set:
    return set(re.findall(r"[a-z0-9]+", s.lower()))


def _ts_for(text: str, segments: List[Dict[str, Any]]) -> str:
    tw = _words(text)
    best, best_score = None, 0
    for seg in segments:
        score = len(tw & _words(seg["text"]))
        if score > best_score:
            best_score, best = score, seg
    if best is None:
        best = segments[0] if segments else None
    return str(best["start"]) if best else "0.0"


def run(audio_path: str, whisper_model: str | None = None,
        llm_model: str | None = None, meeting_date: str | None = None) -> Dict[str, Any]:
    stt = transcribe(audio_path, model_size=whisper_model)
    note = generate_note(stt["text"], model=llm_model)
    segs = stt["segments"]

    decisions = [{"text": d, "ts": _ts_for(d, segs)} for d in note["decisions"]]
    actions = [{
        "text": a["text"], "ts": _ts_for(a["text"], segs),
        "owner": a.get("owner", ""), "due": a.get("due"),
        "confirm": True,  # locally extracted -> needs user confirmation
    } for a in note["actions"]]

    return {
        "audio": os.path.basename(audio_path),
        "durationSec": stt["durationSec"],
        "whisperModel": stt["model"],
        "llmModel": note["model"],
        "transcript": stt["text"],
        "segments": segs,
        "meta": {
            "clientSlug": "",
            "projectorCode": "",
            "meetingDate": meeting_date or date.today().isoformat(),
            "calendarEventId": "",
        },
        "note": {
            "summary": note["summary"],
            "partial": False,
            "decisions": decisions,
            "actions": actions,
            "freeText": "",
        },
    }


def to_markdown(note_json_path: str) -> str | None:
    """Produce the canonical Meeting_Note via the atom-core serializer (needs node)."""
    bridge = os.path.join(HERE, "serialize_note.ts")
    try:
        r = subprocess.run(["node", bridge, note_json_path],
                           capture_output=True, text=True, timeout=60)
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return None
    return r.stdout if r.returncode == 0 else None


def main() -> int:
    ap = argparse.ArgumentParser(description="Local audio -> Meeting_Note pipeline")
    ap.add_argument("audio")
    ap.add_argument("--whisper", default=None, help="Whisper model (default base.en)")
    ap.add_argument("--llm", default=None, help="Ollama model (default qwen3:8b)")
    ap.add_argument("--date", default=None, help="meeting date YYYY-MM-DD (default today)")
    ap.add_argument("--out", default=None, help="write the note JSON here")
    ap.add_argument("--md", default=None, help="write the canonical Meeting_Note markdown here")
    args = ap.parse_args()

    result = run(args.audio, whisper_model=args.whisper, llm_model=args.llm, meeting_date=args.date)
    out_path = args.out or (os.path.splitext(args.audio)[0] + ".note.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
    print("note JSON  -> " + out_path)

    md = to_markdown(out_path)
    if md is not None:
        md_path = args.md or (os.path.splitext(args.audio)[0] + ".note.md")
        with open(md_path, "w", encoding="utf-8", newline="\n") as f:
            f.write(md)
        print("Meeting_Note -> " + md_path)
    else:
        print("(node/serializer unavailable - skipped the canonical markdown)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())