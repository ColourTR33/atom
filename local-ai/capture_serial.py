"""Host listener / capture tool for the Atom companion over USB serial.

Opens the device without resetting it, surfaces the device's gesture and IMU
events (@@GESTURE / @@IMU) with the action each maps to, and turns a tap-driven
recording (@@WAV16 header, raw int16 mono 16 kHz payload, @@END trailer) into a
WAV. With --transcribe it runs the local Whisper STT so you see the actual text;
with --note it runs the full Meeting_Note pipeline.

Usage:
  # live: tap the device, speak, tap again -> transcript printed
  python capture_serial.py --listen --transcribe
  # host-timed capture + transcript
  python capture_serial.py --seconds 8 --transcribe
  # rough speech check without a human (PC speaks while the board records)
  python capture_serial.py --seconds 8 --speak "The budget review is Tuesday." --transcribe
"""
from __future__ import annotations

import argparse
import array
import os
import subprocess
import sys
import time
import wave

GESTURE_ACTION = {
    "tap": "record start/stop",
    "double-tap": "mic mute toggle",
    "long-press": "stop capture",
    "swipe-left": "previous Nudge",
    "swipe-right": "next Nudge",
    "swipe-up": "snooze Nudge",
    "swipe-down": "dim / sleep",
    "shake": "dismiss",
}
IMU_ACTION = {
    "face-down": "DND on (mic muted)",
    "face-up": "DND off",
    "pick-up": "wake",
    "shake": "dismiss",
}


def open_port(port: str):
    import serial  # pyserial (ships with esptool)
    ser = serial.Serial()
    ser.port = port
    ser.baudrate = 115200
    ser.timeout = 0.2
    ser.dtr = False   # do not toggle the ESP32-S3 reset on open
    ser.rts = False
    ser.open()
    time.sleep(0.3)
    ser.reset_input_buffer()
    return ser


def read_line(ser, deadline: float):
    buf = bytearray()
    while time.time() < deadline:
        b = ser.read(1)
        if not b:
            continue
        if b == b"\n":
            return buf.decode("ascii", "replace").rstrip("\r")
        buf += b
    return None


def dispatch_event(line: str) -> None:
    parts = line.split()
    if len(parts) < 2:
        return
    kind, name = parts[0], parts[1]
    if kind == "@@GESTURE":
        print("  [gesture] %-11s -> %s" % (name, GESTURE_ACTION.get(name, "?")))
    elif kind == "@@IMU":
        print("  [imu]     %-11s -> %s" % (name, IMU_ACTION.get(name, "?")))
    elif kind == "@@STATE":
        print("  [state]   %s" % name)
    # Nudge navigation/acknowledge is applied by the service once a live Nudge
    # queue exists; for now the mapped intent is surfaced here.


def read_wav(ser, header: str, deadline: float):
    parts = header.split()
    rate, nsamp = int(parts[1]), int(parts[2])
    need = nsamp * 2
    data = bytearray()
    while len(data) < need and time.time() < deadline:
        chunk = ser.read(need - len(data))
        if chunk:
            data += chunk
    read_line(ser, time.time() + 2)   # trailing blank line
    read_line(ser, time.time() + 2)   # @@END
    return rate, bytes(data)


def save_wav(out: str, rate: int, data: bytes):
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(data)
    a = array.array("h")
    a.frombytes(data[: (len(data) // 2) * 2])
    n = len(a)
    peak = max((abs(x) for x in a), default=0)
    rms = (sum(x * x for x in a) / n) ** 0.5 if n else 0.0
    print("wrote %s: %d samples, %.2fs, rate=%d, peak=%d, rms=%.1f"
          % (out, n, (n / rate) if rate else 0, rate, peak, rms))
    return n, peak, rms


def transcribe_and_print(path: str, make_note: bool) -> None:
    try:
        from transcribe import transcribe
    except Exception as e:  # noqa: BLE001
        print("  (transcription unavailable: %s)" % e)
        return
    print("  transcribing with Whisper (first run loads the model)...")
    r = transcribe(path)
    text = r.get("text") or ""
    print("  ---------------- TRANSCRIPT ----------------")
    print("  " + (text if text.strip() else "(empty - too quiet or no speech?)"))
    print("  --------------------------------------------")
    if make_note and text.strip():
        try:
            import json
            from pipeline import run as pipe_run, to_markdown
            res = pipe_run(path)
            jp = os.path.splitext(path)[0] + ".note.json"
            with open(jp, "w", encoding="utf-8") as f:
                json.dump(res, f, indent=2)
            md = to_markdown(jp)
            if md:
                print("  ---------------- MEETING NOTE --------------")
                print(md)
        except Exception as e:  # noqa: BLE001
            print("  (note generation failed: %s)" % e)


def do_listen(ser, out: str, do_tx: bool, do_note: bool) -> int:
    print("listening - tap the device to start, speak, tap again to stop (Ctrl-C to quit)")
    while True:
        line = read_line(ser, time.time() + 3600)
        if line is None:
            continue
        if line.startswith("@@WAV16"):
            rate, data = read_wav(ser, line, time.time() + 60)
            if not data:
                print("  (empty recording)")
                continue
            save_wav(out, rate, data)
            if do_tx:
                transcribe_and_print(out, do_note)
            print("listening - tap to record again...")
        elif line.startswith("@@"):
            dispatch_event(line)
        elif line.strip():
            print("  device: " + line)


def do_rec(ser, seconds: int, out: str, speak, do_tx: bool, do_note: bool) -> int:
    ser.write(("rec %d\n" % seconds).encode())
    ser.flush()
    if speak:
        ps = ("Add-Type -AssemblyName System.Speech;"
              "$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;"
              "$s.Rate=-1;$s.Speak('" + speak.replace("'", " ") + "')")
        subprocess.Popen(["powershell", "-NoProfile", "-Command", ps],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    deadline = time.time() + seconds + 40
    while time.time() < deadline:
        line = read_line(ser, deadline)
        if line is None:
            break
        if line.startswith("@@WAV16"):
            rate, data = read_wav(ser, line, deadline)
            save_wav(out, rate, data)
            if do_tx:
                transcribe_and_print(out, do_note)
            return 0
        if line.startswith("@@"):
            dispatch_event(line)
        elif line.strip():
            print("  device: " + line)
    print("ERROR: no @@WAV16 recording received", file=sys.stderr)
    return 2


def main() -> int:
    ap = argparse.ArgumentParser(description="Atom companion host listener / capture")
    ap.add_argument("--port", default="COM3")
    ap.add_argument("--seconds", type=int, default=8)
    ap.add_argument("--out", default="capture.wav")
    ap.add_argument("--speak", default=None, help="speak this text on the PC during a timed capture")
    ap.add_argument("--listen", action="store_true", help="wait for tap-driven recordings on the device")
    ap.add_argument("--transcribe", action="store_true", help="run Whisper STT on each capture and print the text")
    ap.add_argument("--note", action="store_true", help="also run the full Meeting_Note pipeline")
    args = ap.parse_args()

    ser = open_port(args.port)
    try:
        if args.listen:
            return do_listen(ser, args.out, args.transcribe, args.note)
        return do_rec(ser, args.seconds, args.out, args.speak, args.transcribe, args.note)
    finally:
        ser.close()


if __name__ == "__main__":
    raise SystemExit(main())