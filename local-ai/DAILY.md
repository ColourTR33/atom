# Atom companion — daily listener service

An always-on host listener so you can just tap the device and talk. It connects
to the companion over WiFi, waits for tap-driven recordings, transcribes each
one, and saves it — reconnecting by itself across device reboots, WiFi drops,
and PC sleep. Nothing records until you tap the device; the service only waits.

## What runs

`tools/atom-listener.ps1` launches:

```
python capture_serial.py --wifi --listen --transcribe --note --reconnect \
       --sessions-dir "%USERPROFILE%\Atom\Recordings" --log "%USERPROFILE%\Atom\atom-listener.log"
```

- **Recordings:** `%USERPROFILE%\Atom\Recordings\<YYYYMMDD-HHMMSS>\` — one folder per
  meeting, with `session.wav`, `session.transcript.txt`, and the structured
  Meeting_Note as `session.note.json` + `session.note.md` (these live outside the
  repo, so meeting audio never nears git).
- **Log:** `%USERPROFILE%\Atom\atom-listener.log` (UTF-8, tail-able while running).

## Autostart

Installed to run hidden at every logon:

```
powershell -ExecutionPolicy Bypass -File tools\install-daily-task.ps1    # install
powershell -ExecutionPolicy Bypass -File tools\uninstall-daily-task.ps1  # remove
```

Run from an elevated shell it registers a scheduled task (adds restart-on-failure);
otherwise it drops a hidden shortcut in your Startup folder (no admin needed).

## Day to day

```powershell
# watch what the service is doing (live)
Get-Content "$env:USERPROFILE\Atom\atom-listener.log" -Wait

# start it now without waiting for a logon
powershell -WindowStyle Hidden -File tools\atom-listener.ps1

# stop it
Stop-Process -Name python
```

To record: tap the device, speak, tap again (or long-press) to stop. The
transcript appears in a new timestamped folder and in the log.

## Reminders (nudges)

Edit `%USERPROFILE%\Atom\reminders.txt` — one reminder per line, `<when> | <text>`:

```
2026-12-24 09:00 | Wrap the presents     one-off (specific date + time)
daily 09:00      | Stand-up prep          every day
weekly Mon 10:00 | Weekly review          every Monday (Mon/Tue/.../Sun)
```

When one comes due, the companion face shows the amber nudge look and a toast
pops with the text (the device is the cue; the toast carries the words). On the
device: **long-press to acknowledge**, **swipe up to snooze** (10 min). Tap is
left for recording. Edits are picked up live (no restart). A reminder never
interrupts a meeting in progress — it surfaces once the meeting ends — and only
reminders whose time is after the service started will fire, so starting the
service mid-afternoon won't replay the morning's.

## Security

The device's TCP server is **unauthenticated by default** — anyone on your LAN
could connect. To lock it down, set a shared secret in both places and restart:

1. Device: set `ATOM_TOKEN "your-secret"` in `firmware/device/src/wifi_config.h`,
   then `pio run -t upload`.
2. Host: `setx ATOM_TOKEN "your-secret"` (a user env var the launcher picks up),
   then restart the listener.

## Notes

- The PC must be on and the device on 2.4 GHz WiFi. The service reaches the device
  at `atom.local`; if that ever stops resolving, type `ip` on the device's USB
  serial console and set `--host <ip>` in the launcher.
- Meeting notes are generated per meeting via a local Ollama model (`gemma3:4b`
  by default — fast and accurate; override with the `ATOM_OLLAMA_MODEL` env var).
  Keep Ollama running. If it is down the transcript is still saved; only the note
  is skipped.
- Recordings accumulate under `~/Atom/Recordings`; prune them yourself as needed.
