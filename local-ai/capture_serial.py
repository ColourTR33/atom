"""Capture audio from the Atom companion (AUDIO-1) over USB serial to a WAV.

Sends "rec <seconds>" to the recorder firmware, reads the framed mono 16 kHz PCM
stream (@@WAV16 header, raw int16 payload, @@END trailer), and writes a WAV ready
for the local-ai pipeline. With --speak, the PC speaks a phrase through its
speakers while the board records (a rough end-to-end speech check without a human).

Usage:
  python capture_serial.py --port COM3 --seconds 8 --out capture.wav
  python capture_serial.py --speak "The budget review is on Tuesday."
"""
from __future__ import annotations

import argparse
import array
import subprocess
import sys
import time
import wave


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


def capture(port: str, seconds: int, out: str, speak: str | None, listen: bool = False) -> int:
    import serial  # pyserial (ships with esptool)

    ser = serial.Serial(port, 115200, timeout=1)
    time.sleep(0.4)
    ser.reset_input_buffer()
    if listen:
        print("listening - tap the device to start recording, tap again to stop...")
    else:
        ser.write(("rec %d\n" % seconds).encode())
        ser.flush()

    if speak and not listen:
        ps = ("Add-Type -AssemblyName System.Speech;"
              "$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;"
              "$s.Rate=-1;$s.Speak('" + speak.replace("'", " ") + "')")
        subprocess.Popen(["powershell", "-NoProfile", "-Command", ps],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    deadline = time.time() + (900 if listen else seconds + 40)
    rate = nsamp = None
    while time.time() < deadline:
        line = read_line(ser, deadline)
        if line is None:
            break
        if line.startswith("@@WAV16"):
            parts = line.split()
            rate, nsamp = int(parts[1]), int(parts[2])
            break
        print("  device: " + line)
    if rate is None:
        print("ERROR: no @@WAV16 header received", file=sys.stderr)
        ser.close()
        return 2

    need = nsamp * 2
    data = bytearray()
    while len(data) < need and time.time() < deadline:
        chunk = ser.read(need - len(data))
        if chunk:
            data += chunk
    read_line(ser, time.time() + 2)  # blank
    read_line(ser, time.time() + 2)  # @@END
    ser.close()

    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(bytes(data))

    a = array.array("h")
    a.frombytes(bytes(data[: (len(data) // 2) * 2]))
    n = len(a)
    peak = max((abs(x) for x in a), default=0)
    rms = (sum(x * x for x in a) / n) ** 0.5 if n else 0.0
    print("wrote %s: %d samples, %.2fs, rate=%d, peak=%d, rms=%.1f"
          % (out, n, (n / rate) if rate else 0, rate, peak, rms))
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Capture companion audio to a WAV")
    ap.add_argument("--port", default="COM3")
    ap.add_argument("--seconds", type=int, default=8)
    ap.add_argument("--out", default="capture.wav")
    ap.add_argument("--speak", default=None, help="speak this text on the PC during capture")
    ap.add_argument("--listen", action="store_true", help="wait for a tap-driven recording on the device instead of sending rec")
    args = ap.parse_args()
    return capture(args.port, args.seconds, args.out, args.speak, args.listen)


if __name__ == "__main__":
    raise SystemExit(main())