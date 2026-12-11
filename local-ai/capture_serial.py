"""Host listener / capture for the Atom companion (streaming protocol).

Wire protocol (USB serial now, WiFi later - identical framing):
  @@WAVSTART <rate>        begin a recording session
  @@C <nbytes>\\n<bytes>    one chunk of raw mono int16 LE PCM (repeated)
  @@WAVEND                 end the session
  @@GESTURE <name> / @@IMU <name>   device events (surfaced + mapped)

The session audio streams continuously, so meeting length is bounded only by
host disk - not device RAM. A dedicated reader thread bulk-drains the serial so
the device's TX buffer never overflows (which would desync the framing); the
audio is written to a growing WAV while a second thread transcribes it in
rolling windows so a 2-hour meeting is transcribed as it runs. On @@WAVEND the
transcript is finalised (and, with --note, the Meeting_Note).

Usage:
  python capture_serial.py --listen --transcribe        # tap device; live transcript
  python capture_serial.py --seconds 180 --transcribe   # host-timed 3-min capture
  python capture_serial.py --seconds 6 --speak "hello" --transcribe

Daily service (stays up, reconnects, one timestamped folder per meeting):
  python capture_serial.py --wifi --listen --transcribe --reconnect \\
         --sessions-dir "C:\\Users\\you\\Atom\\Recordings"
"""
from __future__ import annotations

import argparse
import os
import socket
import subprocess
import sys
import threading
import time
import wave

HERE = os.path.dirname(os.path.abspath(__file__))
_MODEL = None  # preloaded Whisper model, shared across sessions

GESTURE_ACTION = {
    "tap": "record start/stop", "double-tap": "mic mute toggle",
    "long-press": "stop capture", "swipe-left": "previous Nudge",
    "swipe-right": "next Nudge", "swipe-up": "snooze Nudge",
    "swipe-down": "dim / sleep", "shake": "dismiss",
}
IMU_ACTION = {
    "face-down": "DND on (mic muted)", "face-up": "DND off",
    "pick-up": "wake", "shake": "dismiss",
}


def open_port(port: str):
    import serial  # pyserial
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


class SocketTransport:
    """A minimal pyserial-lookalike over a TCP socket, so SerialReader and the
    command path work unchanged over WiFi - the device sends the identical
    @@WAVSTART / @@C / @@WAVEND framing whether on USB or TCP."""

    def __init__(self, host: str, port: int, token: str | None = None):
        self.sock = socket.create_connection((host, port), timeout=6)
        self.sock.settimeout(0.2)
        self.alive = True
        if token:
            self.sock.sendall(("auth %s\n" % token).encode())

    def read(self, n: int) -> bytes:
        try:
            d = self.sock.recv(n)
            if d == b"":            # peer closed the connection (TCP FIN)
                self.alive = False
            return d
        except socket.timeout:
            return b""
        except OSError:
            self.alive = False
            return b""

    def write(self, b: bytes) -> int:
        self.sock.sendall(b)
        return len(b)

    def flush(self) -> None:
        pass

    def reset_input_buffer(self) -> None:
        pass

    def close(self) -> None:
        try:
            self.sock.close()
        except OSError:
            pass


class SerialReader:
    """Bulk-drains the serial on its own thread so parsing/transcription never
    stalls the read (a stalled read overflows the device and desyncs framing)."""

    def __init__(self, ser):
        self.ser = ser
        self.buf = bytearray()
        self.lock = threading.Lock()
        self.alive = True
        self.dead = False            # transport closed/failed -> caller should reconnect
        self.t = threading.Thread(target=self._run, daemon=True)
        self.t.start()

    def _run(self):
        while self.alive:
            try:
                d = self.ser.read(16384)
            except Exception:
                self.dead = True
                break
            if d:
                with self.lock:
                    self.buf += d
            else:
                if getattr(self.ser, "alive", True) is False:
                    self.dead = True
                    break
                time.sleep(0.001)

    def read_line(self, deadline: float):
        while time.time() < deadline:
            with self.lock:
                i = self.buf.find(b"\n")
                if i >= 0:
                    line = bytes(self.buf[:i])
                    del self.buf[:i + 1]
                    return line.decode("ascii", "replace").rstrip("\r")
            time.sleep(0.001)
        return None

    def read_exact(self, n: int, deadline: float) -> bytes:
        while time.time() < deadline:
            with self.lock:
                if len(self.buf) >= n:
                    data = bytes(self.buf[:n])
                    del self.buf[:n]
                    return data
            time.sleep(0.001)
        with self.lock:
            data = bytes(self.buf)
            self.buf.clear()
        return data  # partial on timeout

    def stop(self):
        self.alive = False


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


class Session:
    """A growing WAV plus a rolling background transcription."""

    def __init__(self, rate, outdir, do_tx, do_note, whisper_model, window_sec):
        self.rate = rate
        self.wavpath = os.path.join(outdir, "session.wav")
        self.txpath = os.path.join(outdir, "session.transcript.txt")
        self._wav = wave.open(self.wavpath, "wb")
        self._wav.setnchannels(1)
        self._wav.setsampwidth(2)
        self._wav.setframerate(rate)
        self._pcm = bytearray()
        self._pcm_base = 0  # sample index of _pcm[0]; transcribed audio is trimmed off
        self.total_samples = 0
        self.ended = False
        self.do_tx = do_tx
        self.do_note = do_note
        self.whisper_model = whisper_model or "base.en"
        self.window = window_sec
        self.parts = []
        self._model = _MODEL
        self._tx_pos = 0
        self._lock = threading.Lock()
        self._thr = None
        if do_tx:
            self._thr = threading.Thread(target=self._loop, daemon=True)
            self._thr.start()
        print("session started (%d Hz) -> %s" % (rate, self.wavpath))

    def add_chunk(self, pcm: bytes):
        with self._lock:
            self._wav.writeframes(pcm)
            self._pcm += pcm
            self.total_samples += len(pcm) // 2

    def _ensure_model(self):
        global _MODEL
        if self._model is None:
            if _MODEL is None:
                from faster_whisper import WhisperModel
                print("  loading Whisper (%s)..." % self.whisper_model)
                _MODEL = WhisperModel(self.whisper_model, device="cpu", compute_type="int8")
            self._model = _MODEL

    def _transcribe(self, a, b) -> str:
        import numpy as np
        with self._lock:
            seg = bytes(self._pcm[(a - self._pcm_base) * 2:(b - self._pcm_base) * 2])
        audio = np.frombuffer(seg, dtype=np.int16).astype("float32") / 32768.0
        segments, _ = self._model.transcribe(audio, language="en", vad_filter=False)
        return " ".join(s.text.strip() for s in segments if s.text.strip())

    def _loop(self):
        try:
            self._ensure_model()
        except Exception as e:  # noqa: BLE001
            print("  (transcription unavailable: %s)" % e)
            return
        win = int(self.window * self.rate)
        while True:
            with self._lock:
                total = self.total_samples
                ended = self.ended
            if (total - self._tx_pos >= win) or (ended and total > self._tx_pos):
                text = self._transcribe(self._tx_pos, total)
                with self._lock:
                    del self._pcm[:(total - self._pcm_base) * 2]  # free transcribed audio
                    self._pcm_base = total
                self._tx_pos = total
                if text:
                    self.parts.append(text)
                    print("  [transcript+] " + text)
            if ended and self._tx_pos >= total:
                break
            time.sleep(0.4)

    def end(self):
        self.ended = True
        if self._thr:
            self._thr.join(timeout=3600)
        with self._lock:
            self._wav.close()
        transcript = " ".join(self.parts).strip()
        dur = self.total_samples / self.rate if self.rate else 0
        print("session ended: %.1fs audio -> %s" % (dur, self.wavpath))
        if self.do_tx:
            with open(self.txpath, "w", encoding="utf-8") as f:
                f.write(transcript + "\n")
            print("  ================= TRANSCRIPT =================")
            print("  " + (transcript if transcript else "(no speech detected)"))
            print("  =============================================")
            print("  transcript -> " + self.txpath)
            if self.do_note and transcript:
                self._note(transcript)

    def _note(self, transcript: str):
        try:
            import json
            from notegen import generate_note
            note = generate_note(transcript)
            doc = {
                "audio": os.path.basename(self.wavpath),
                "durationSec": round(self.total_samples / self.rate, 2),
                "transcript": transcript, "segments": [],
                "meta": {"clientSlug": "", "projectorCode": "", "meetingDate": "", "calendarEventId": ""},
                "note": {
                    "summary": note.get("summary", ""), "partial": False,
                    "decisions": [{"text": d, "ts": "0.0"} for d in note.get("decisions", [])],
                    "actions": [{"text": a.get("text", ""), "ts": "0.0",
                                 "owner": a.get("owner", ""), "due": a.get("due"), "confirm": True}
                                for a in note.get("actions", [])],
                    "freeText": "",
                },
            }
            jp = os.path.join(os.path.dirname(self.wavpath), "session.note.json")
            with open(jp, "w", encoding="utf-8") as f:
                json.dump(doc, f, indent=2)
            r = subprocess.run(["node", os.path.join(HERE, "serialize_note.ts"), jp],
                               capture_output=True, text=True, timeout=60)
            if r.returncode == 0:
                mdp = os.path.join(os.path.dirname(self.wavpath), "session.note.md")
                with open(mdp, "w", encoding="utf-8") as f:
                    f.write(r.stdout)
                print("  ================= MEETING NOTE ===============")
                print(r.stdout)
                print("  note -> " + mdp)
            else:
                print("  (serialize_note failed: %s)" % (r.stderr or "").strip())
        except Exception as e:  # noqa: BLE001
            print("  (note generation failed: %s)" % e)


def run_session(reader, rate, args) -> None:
    """Consume one @@WAVSTART..@@WAVEND session, streaming chunks into a Session.
    Finalises on @@WAVEND, or if the chunk stream stalls (a dropped @@WAVEND) so a
    long meeting can never hang waiting on a stop marker that never arrives."""
    sess = Session(rate, session_outdir(args), args.transcribe, args.note, args.whisper, args.window)
    got = 0
    last_chunk = time.time()
    while True:
        line = reader.read_line(time.time() + 1.0)
        if got and time.time() - last_chunk > 3.0:   # stream stalled -> assume stopped
            sess.end()
            return
        if line is None:
            if got:                                   # had audio, now fully silent
                sess.end()
                return
            continue                                  # not started yet; keep waiting
        if line.startswith("@@C "):
            try:
                nbytes = int(line.split()[1])
            except (ValueError, IndexError):          # a stray glitch line; skip it
                continue
            sess.add_chunk(reader.read_exact(nbytes, time.time() + 10))
            got += 1
            last_chunk = time.time()
        elif line.startswith("@@WAVEND"):
            sess.end()
            return
        elif line.startswith("@@"):
            dispatch_event(line)
        # any other mid-session line is stray device noise; ignore it


def do_listen(reader, ser, args) -> int:
    print("listening - tap the device to start, speak, tap again to stop (Ctrl-C to quit)")
    nm = None
    if getattr(args, "nudges", None):
        from nudges import NudgeManager

        def _send(cmd):
            try:
                ser.write((cmd + "\n").encode())
                ser.flush()
            except Exception:  # noqa: BLE001
                pass

        nm = NudgeManager(args.nudges, _send)
    while True:
        if reader.dead:                      # transport dropped -> let the caller reconnect
            if nm:
                nm.stop()
            print("connection lost")
            return 0
        line = reader.read_line(time.time() + 2.0)
        if nm:
            nm.tick()                        # fire a due reminder (never during a recording:
                                             # run_session blocks this loop while capturing)
        if line is None:
            continue
        if line.startswith("@@WAVSTART"):
            run_session(reader, int(line.split()[1]), args)
            print("listening - tap to record again...")
        elif line.startswith("@@"):
            dispatch_event(line)
            if nm and line.startswith("@@GESTURE "):
                nm.on_gesture(line.split()[1])
        elif line.strip():
            print("  device: " + line)


def do_rec(reader, ser, args) -> int:
    if args.speak:
        ps = ("Add-Type -AssemblyName System.Speech;"
              "$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;"
              "$s.Rate=-1;$s.Speak('" + args.speak.replace("'", " ") + "')")
        subprocess.Popen(["powershell", "-NoProfile", "-Command", ps],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ser.write(("rec %d\n" % args.seconds).encode())
    ser.flush()
    deadline = time.time() + args.seconds + 60
    while time.time() < deadline:
        line = reader.read_line(deadline)
        if line is None:
            break
        if line.startswith("@@WAVSTART"):
            run_session(reader, int(line.split()[1]), args)
            return 0
        if line.startswith("@@"):
            dispatch_event(line)
        elif line.strip():
            print("  device: " + line)
    print("ERROR: no @@WAVSTART received", file=sys.stderr)
    return 2


def open_transport(args):
    """Open the serial or WiFi transport (raises on unreachable)."""
    if args.wifi:
        print("connecting to %s:%d over WiFi..." % (args.host, args.tcp_port))
        return SocketTransport(args.host, args.tcp_port, args.token)
    return open_port(args.port)


def session_outdir(args) -> str:
    """Where a finished session is written. With --sessions-dir each recording
    gets its own timestamped folder, so daily meetings never overwrite."""
    if getattr(args, "sessions_dir", None):
        d = os.path.join(args.sessions_dir, time.strftime("%Y%m%d-%H%M%S"))
        os.makedirs(d, exist_ok=True)
        return d
    return HERE


def run_forever(args) -> int:
    """Daily-service mode: stay up and reconnect across device reboots, WiFi
    drops, and PC sleep. The Whisper model (preloaded in main) persists across
    reconnects, so only the socket is re-established."""
    backoff = 2
    while True:
        try:
            ser = open_transport(args)
        except Exception as e:  # noqa: BLE001
            print("device not reachable (%s); retrying in %ds" % (e, backoff))
            time.sleep(backoff)
            backoff = min(backoff * 2, 30)
            continue
        backoff = 2
        print("connected; listening")
        reader = SerialReader(ser)
        try:
            do_listen(reader, ser, args)
        except Exception as e:  # noqa: BLE001
            print("listener error: %s" % e)
        finally:
            reader.stop()
            ser.close()
        time.sleep(2)


def main() -> int:
    ap = argparse.ArgumentParser(description="Atom companion host listener / capture")
    ap.add_argument("--port", default="COM3")
    ap.add_argument("--seconds", type=int, default=8)
    ap.add_argument("--speak", default=None, help="speak this on the PC during a timed capture")
    ap.add_argument("--listen", action="store_true", help="wait for tap-driven recordings")
    ap.add_argument("--transcribe", action="store_true", help="rolling Whisper transcription")
    ap.add_argument("--note", action="store_true", help="also generate the Meeting_Note at the end")
    ap.add_argument("--whisper", default=None, help="Whisper model (default base.en)")
    ap.add_argument("--window", type=float, default=60.0, help="transcription window seconds")
    ap.add_argument("--wifi", action="store_true", help="connect over WiFi/TCP instead of USB serial")
    ap.add_argument("--host", default="atom.local", help="device host for --wifi (default atom.local)")
    ap.add_argument("--tcp-port", type=int, default=3333, help="device TCP port for --wifi")
    ap.add_argument("--token", default=None, help="auth token, if the device's ATOM_TOKEN is set")
    ap.add_argument("--reconnect", action="store_true",
                    help="stay up and reconnect on drop/reboot/sleep (daily-service mode)")
    ap.add_argument("--sessions-dir", default=None,
                    help="save each recording to <dir>/<timestamp>/ instead of overwriting session.*")
    ap.add_argument("--log", default=None,
                    help="append all output to this UTF-8 log file (for the daily service)")
    ap.add_argument("--nudges", default=None,
                    help="reminders file to drive nudges on the device (R13)")
    args = ap.parse_args()

    if args.log:
        lf = open(args.log, "a", encoding="utf-8", buffering=1)  # line-buffered; shared-read on Windows
        sys.stdout = lf
        sys.stderr = lf
        print("[%s] --- atom listener starting ---" % time.strftime("%Y-%m-%d %H:%M:%S"))

    if args.transcribe:
        global _MODEL
        from faster_whisper import WhisperModel
        print("preloading Whisper (%s)..." % (args.whisper or "base.en"))
        _MODEL = WhisperModel(args.whisper or "base.en", device="cpu", compute_type="int8")

    if args.reconnect:
        return run_forever(args)

    try:
        ser = open_transport(args)
    except OSError as e:
        print("ERROR: could not open transport (%s)" % e, file=sys.stderr)
        if args.wifi:
            print("       check the device is on WiFi (its USB log prints the IP),", file=sys.stderr)
            print("       or pass --host <device-ip> if atom.local does not resolve.", file=sys.stderr)
        return 2
    reader = SerialReader(ser)
    try:
        return do_listen(reader, ser, args) if args.listen else do_rec(reader, ser, args)
    finally:
        reader.stop()
        ser.close()


if __name__ == "__main__":
    raise SystemExit(main())
