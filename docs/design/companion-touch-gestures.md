# Companion interaction gestures

How you drive the Atom_Companion by hand. Inputs available on the Waveshare
ESP32-S3-Touch-AMOLED-1.8: a single-touch capacitive panel (CST816 family:
tap, double-tap, long-press, swipe up/down/left/right), a QMI8658 6-axis IMU
(tilt, shake, orientation, wake-on-motion), and the physical GPIO0/BOOT button.
This maps them to the Requirement 19 / COMPANION-HW controls.

Principles: one obvious primary tap per context; a long press is always a
stop/safety action; nothing destructive is bound to touch alone; the physical
button is the hard kill-switch and is never overridden by the screen.

## Agreed set

### Touch

| Gesture | Action |
|---------|--------|
| Single tap | **Toggle recording** - start capture when idle, stop it when recording. |
| Single tap *while a Nudge is showing* | Acknowledge that Nudge (tap only toggles recording when no Nudge is on screen). |
| Long press (~1s) | Stop whatever is running (recording or the UI_Navigator) - the safe "halt". |
| Swipe left / right | Previous / next pending Nudge. |
| Swipe up | Snooze the shown Nudge. |
| Swipe down | Dim / sleep the display (any touch wakes it). |
| Double tap | Mic mute on/off while recording. |

### Motion (QMI8658 IMU)

| Motion | Action |
|--------|--------|
| Pick it up (wake-on-motion) | Wake + brighten from a dimmed idle. |
| Turn it face-down | Mute chime / do-not-disturb; face-up resumes. |
| Tilt | Parallax lean of the face (ambient life, not an action). |
| Shake | Dismiss the current Nudge. |

### Always on (safety)

| Input | Action |
|-------|--------|
| Physical BOOT button | Hard-stop the UI_Navigator. Never overridden by the touchscreen. |

## Implementation order

1. **Single tap -> toggle recording** (first; folded into the face firmware with
   the mic capture).
2. Long-press stop, then the Nudge gestures (swipes, acknowledge) as Nudges land.
3. Motion gestures as the IMU is wired in (tilt lean is already prototyped).

Every gesture gives immediate on-face feedback within ~100 ms: a backlight colour
change, the recording concentrating look, or a brief badge.
