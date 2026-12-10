"""Local speech-to-text via faster-whisper (Req 5: on-device Whisper STT path).

Runs the OpenAI Whisper weights fully offline through CTranslate2 - no API key,
no audio leaving the machine. Default model is base.en on CPU int8, which is a
sensible balance on a machine without an NVIDIA GPU. The first run downloads the
model from Hugging Face and caches it; subsequent runs are offline.
"""
from __future__ import annotations

import os
from typing import Any, Dict


def transcribe(audio_path: str,
               model_size: str | None = None,
               device: str = "cpu",
               compute_type: str = "int8",
               language: str = "en") -> Dict[str, Any]:
    from faster_whisper import WhisperModel

    model_size = model_size or os.environ.get("ATOM_WHISPER_MODEL", "base.en")
    model = WhisperModel(model_size, device=device, compute_type=compute_type)
    # VAD off: the companion mic runs fairly quiet, and the Silero VAD was
    # discarding real speech as non-voice (empty transcripts). The pipeline
    # handles the whole clip instead.
    segments, info = model.transcribe(audio_path, language=language, vad_filter=False)

    segs = []
    for s in segments:
        text = s.text.strip()
        if text:
            segs.append({"start": round(s.start, 2), "end": round(s.end, 2), "text": text})
    full = " ".join(s["text"] for s in segs).strip()
    return {
        "text": full,
        "segments": segs,
        "durationSec": round(getattr(info, "duration", 0.0), 2),
        "model": model_size,
    }


if __name__ == "__main__":
    import json
    import sys
    if len(sys.argv) < 2:
        print("usage: python transcribe.py <audio-file>", file=sys.stderr)
        raise SystemExit(2)
    print(json.dumps(transcribe(sys.argv[1]), indent=2))