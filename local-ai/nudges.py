"""Reminder nudges (R13): a small scheduler that drives the companion face.

Reads a human-editable reminders file and, when one comes due, shows the `nudge`
Face_State on the device and pops a host toast. The device is the cue (its face
renders no text); the toast carries the words. Gestures drive it:
  - long-press  -> acknowledge / dismiss   (tap is NOT used: the device hardwires
                                             tap to start/stop recording)
  - swipe-up    -> snooze
Nudges are checked from the listener loop, so they never fire mid-recording;
a reminder due during a meeting simply surfaces once the meeting ends.

Reminders file (default ~/Atom/reminders.txt), one per line, `|` splits time and text:
  2026-12-24 09:00 | Wrap the presents     # one-off: specific date and time
  daily 09:00      | Stand-up prep          # every day at that time
  weekly Mon 10:00 | Weekly review          # every <weekday> at that time
  # lines starting with # are comments; blank lines are ignored

Only reminders whose time falls after the service started will fire, so starting
the service in the afternoon never backfires the morning's reminders.
"""
from __future__ import annotations

import datetime as _dt
import os
import subprocess

_DOW = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}
_TOAST_PS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                         "tools", "toast.ps1")


def _hm(s: str):
    hh, mm = s.split(":")
    return int(hh), int(mm)


class Reminder:
    def __init__(self, kind, text, hh, mm, date=None, dow=None):
        self.kind = kind          # "once" | "daily" | "weekly"
        self.text = text
        self.hh, self.mm = hh, mm
        self.date = date          # date for "once"
        self.dow = dow            # 0-6 for "weekly"
        self.fired = False        # "once": already fired
        self.last_date = None     # recurring: date it last fired
        self.snooze_until = None  # datetime to re-fire after a snooze

    def key(self):
        return (self.kind, self.hh, self.mm, self.text, self.date, self.dow)

    def _target(self, now):
        if self.kind == "once":
            return _dt.datetime.combine(self.date, _dt.time(self.hh, self.mm))
        if self.kind == "weekly" and now.weekday() != self.dow:
            return None
        return _dt.datetime.combine(now.date(), _dt.time(self.hh, self.mm))

    def should_fire(self, now, start):
        if self.snooze_until is not None:
            return now >= self.snooze_until
        t = self._target(now)
        if t is None or t < start or now < t:
            return False
        if self.kind == "once":
            return not self.fired
        return self.last_date != now.date()

    def mark_fired(self, now):
        self.snooze_until = None
        if self.kind == "once":
            self.fired = True
        else:
            self.last_date = now.date()

    def snooze(self, minutes):
        self.snooze_until = _dt.datetime.now() + _dt.timedelta(minutes=minutes)


def parse_file(path):
    out = []
    try:
        lines = open(path, encoding="utf-8").read().splitlines()
    except OSError:
        return out
    for ln in lines:
        s = ln.strip()
        if not s or s.startswith("#") or "|" not in s:
            continue
        when, text = (p.strip() for p in s.split("|", 1))
        parts = when.split()
        try:
            kw = parts[0].lower()
            if kw == "daily":
                hh, mm = _hm(parts[1]); out.append(Reminder("daily", text, hh, mm))
            elif kw == "weekly":
                dow = _DOW[parts[1][:3].lower()]; hh, mm = _hm(parts[2])
                out.append(Reminder("weekly", text, hh, mm, dow=dow))
            else:
                d = _dt.date.fromisoformat(parts[0]); hh, mm = _hm(parts[1])
                out.append(Reminder("once", text, hh, mm, date=d))
        except (IndexError, KeyError, ValueError):
            continue  # skip malformed lines rather than crash the service
    return out


def _toast(title, msg):
    try:
        subprocess.Popen(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
             _TOAST_PS, "-Title", title, "-Message", msg],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception:  # noqa: BLE001 - toast is best-effort
        pass


class NudgeManager:
    """Loads reminders, fires the due one to the device, handles ack/snooze."""

    def __init__(self, path, send_cmd, toast=True, snooze_min=10, log=print):
        self.path = path
        self.send_cmd = send_cmd      # fn(str): write a device command line
        self.toast = toast
        self.snooze_min = snooze_min
        self.log = log
        self.start = _dt.datetime.now()
        self.reminders = []
        self._mtime = None
        self.active = None            # the Reminder currently shown
        self._reload()

    def _reload(self):
        try:
            m = os.path.getmtime(self.path)
        except OSError:
            if self.reminders:
                self.reminders = []
            return
        if m == self._mtime:
            return
        self._mtime = m
        old = {r.key(): r for r in self.reminders}
        new = parse_file(self.path)
        for r in new:                 # carry fired/snooze state across edits
            o = old.get(r.key())
            if o:
                r.fired, r.last_date, r.snooze_until = o.fired, o.last_date, o.snooze_until
        self.reminders = new
        self.log("nudges: loaded %d reminder(s)" % len(new))

    def tick(self, now=None):
        now = now or _dt.datetime.now()
        self._reload()
        if self.active:               # one on screen already; wait for a gesture
            return
        for r in self.reminders:
            if r.should_fire(now, self.start):
                r.mark_fired(now)
                self.active = r
                self.send_cmd("state nudge")
                self.send_cmd("knock")        # soft triple tap on the device speaker
                self.log("NUDGE: " + r.text)
                if self.toast:
                    _toast("Atom reminder", r.text)
                break

    def on_gesture(self, name):
        if not self.active:
            return False
        if name == "long-press":
            self.log("nudge acknowledged: " + self.active.text)
            self.active = None
            self.send_cmd("state idle")
        elif name == "swipe-up":
            self.active.snooze(self.snooze_min)
            self.log("nudge snoozed %dm: %s" % (self.snooze_min, self.active.text))
            self.active = None
            self.send_cmd("state idle")
        else:
            return False
        return True

    def stop(self):
        if self.active:
            self.send_cmd("state idle")
            self.active = None
