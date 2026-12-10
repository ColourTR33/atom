# local-ai: on-device STT + note generation

The **on-device branch** of the AI orchestrator (Req 16.1): a fully local,
offline realisation of meeting transcription (Req 5) and the Note_Generator
(Req 6) that needs no cloud, no Google, and no Deepgram. It is the part of the
pipeline that is *not* blocked in this environment.

```
audio (WAV)
   -> faster-whisper   (Whisper STT, offline)         transcribe.py
   -> Ollama LLM        (summary / decisions / actions) notegen.py
   -> Meeting_Note      (atom-core Note_Serializer)     serialize_note.ts
   -> (next) service Review_Queue / approval gate
```

Whisper does the speech-to-text; Ollama does the understanding. Ollama cannot
transcribe audio on stock builds, so the two are used together, not instead of
each other.

## Pieces

| File | Role |
|------|------|
| `transcribe.py` | faster-whisper wrapper: audio -> `{text, segments, durationSec}`. CPU int8, `base.en` by default. |
| `notegen.py` | Ollama HTTP (stdlib only): transcript -> `{summary, decisions[], actions[]}` with `format=json`. |
| `pipeline.py` | Orchestrates both, maps each decision/action to its transcript segment timestamp, writes the note JSON, and renders the canonical Meeting_Note. |
| `serialize_note.ts` | Node bridge to `../core/note-serializer.ts` - the same deterministic format (Properties 1-5) the service and shells use. |
| `test_pipeline.py` | Self-contained offline check: Windows SAPI speaks a known phrase -> Whisper -> assert words -> Ollama note -> serializer. |
| `capture_serial.py` | Pulls audio from the companion (AUDIO-1) over USB serial to a WAV, ready for the pipeline. |

## Prerequisites

- Python 3.9+ and `pip install -r requirements.txt` (faster-whisper; already present here).
- Ollama running locally with a model pulled, e.g. `ollama pull qwen3:8b`.
- Node 23.6+ for the serializer bridge (optional; the JSON note is produced either way).

No NVIDIA GPU here, so Whisper runs on CPU - use `base.en` or `small.en`. For the
LLM, `qwen3:8b` gives the best notes; `gemma3:4b` is faster.

## Use

```
python pipeline.py meeting.wav --llm qwen3:8b --whisper base.en
#   -> meeting.note.json  (transcript, segments, structured note)
#   -> meeting.note.md    (canonical Meeting_Note, if node is available)

python test_pipeline.py        # end-to-end self-check, fully offline
python capture_serial.py --port COM3 --seconds 8   # record from the companion (AUDIO-1) -> capture.wav
```

Environment overrides: `ATOM_WHISPER_MODEL`, `ATOM_OLLAMA_MODEL`, `ATOM_OLLAMA_URL`.

## Scope and next

This is the **host** side and it works today. The companion firmware captures
the audio and streams it here (AUDIO-1: ES8311 mic over USB); general speech-to-
text does not run on the ESP32-S3, so transcription stays on the host. Wiring the
produced Meeting_Note into the service Review_Queue over mTLS is the step after.