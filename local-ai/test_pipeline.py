"""End-to-end check for the local pipeline, fully offline and self-contained.

Synthesizes a known sentence with Windows SAPI (System.Speech) to a WAV, then:
  1. transcribes it with Whisper and asserts the key words come back,
  2. generates a structured note with the local Ollama model and asserts its shape,
  3. renders the canonical Meeting_Note via the atom-core serializer (needs node).

Run:  python test_pipeline.py        (from the local-ai directory)
First run downloads the Whisper model once; Ollama must be running for step 2.
"""
from __future__ import annotations

import json
import os
import subprocess
import tempfile
import unittest

from transcribe import transcribe
from notegen import generate_note
import pipeline

PHRASE = ("The quarterly budget review is scheduled for next Tuesday. "
          "Alice will send the finance report to the leadership team.")
TEST_LLM = os.environ.get("ATOM_OLLAMA_MODEL", "gemma3:4b")


def synth_wav(path: str, phrase: str) -> bool:
    ps = (
        "Add-Type -AssemblyName System.Speech;"
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;"
        "$s.SetOutputToWaveFile('" + path + "');"
        "$s.Speak('" + phrase + "');"
        "$s.Dispose()"
    )
    try:
        subprocess.run(["powershell", "-NoProfile", "-Command", ps],
                       check=True, capture_output=True, text=True, timeout=60)
        return os.path.exists(path) and os.path.getsize(path) > 1000
    except Exception:
        return False


class LocalPipeline(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = tempfile.mkdtemp(prefix="atom-localai-")
        cls.wav = os.path.join(cls.tmp, "sample.wav")
        if not synth_wav(cls.wav, PHRASE):
            raise unittest.SkipTest("Windows SAPI synthesis unavailable")
        cls.stt = transcribe(cls.wav)

    def test_transcription_recovers_key_words(self) -> None:
        text = self.stt["text"].lower()
        self.assertIn("budget", text, "transcript: " + self.stt["text"])
        self.assertIn("tuesday", text, "transcript: " + self.stt["text"])
        self.assertGreater(len(self.stt["segments"]), 0)

    def test_ollama_note_shape(self) -> None:
        try:
            note = generate_note(self.stt["text"], model=TEST_LLM)
        except Exception as e:  # ollama not running / model missing
            self.skipTest("Ollama unavailable: " + str(e))
        self.assertIsInstance(note["summary"], str)
        self.assertGreater(len(note["summary"].strip()), 0)
        self.assertIsInstance(note["decisions"], list)
        self.assertIsInstance(note["actions"], list)

    def test_serializer_bridge_renders_meeting_note(self) -> None:
        result = {
            "meta": {"clientSlug": "", "projectorCode": "", "meetingDate": "2024-05-01", "calendarEventId": ""},
            "note": {
                "summary": "Budget review scheduled.",
                "partial": False,
                "decisions": [{"text": "Hold the review next Tuesday", "ts": "1.2"}],
                "actions": [{"text": "Send the finance report", "ts": "3.4", "owner": "Alice", "due": None, "confirm": True}],
                "freeText": "",
            },
        }
        jpath = os.path.join(self.tmp, "note.json")
        with open(jpath, "w", encoding="utf-8") as f:
            json.dump(result, f)
        md = pipeline.to_markdown(jpath)
        if md is None:
            self.skipTest("node/serializer unavailable")
        self.assertTrue(md.startswith("---"))
        self.assertIn("<!--atom:summary-->", md)
        self.assertIn("meeting_date: 2024-05-01", md)
        self.assertIn("Send the finance report", md)


if __name__ == "__main__":
    unittest.main(verbosity=2)