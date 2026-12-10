# Companion touch-gesture plan

The Atom_Companion (Waveshare ESP32-S3-Touch-AMOLED-1.8) has a single-touch
capacitive panel (CST816 family) that reports native gestures: tap, double-tap,
long-press, and swipe up/down/left/right. Plus the physical GPIO0/BOOT button.
This plan maps those to the companion controls in Requirement 19 / COMPANION-HW.
It is a proposal for review; the firmware implements the **bold** rows first.

## Principles

- One primary action per context on a single **tap** - it should always be
  obvious what a tap does right now.
- A long press is always a stop/safety action. It can never make things worse.
- The physical BOOT button is the hardware kill-switch and is never overridden
  by the touchscreen (UI_Navigator stop, per COMPANION-HW).
- Destructive or irreversible actions are never bound to touch alone.

## Gesture map by context

| Gesture | Idle | **Recording** | Nudge pending | Navigator active |
|---------|------|---------------|---------------|------------------|
| **Single tap** | **Start recording** | **Stop recording** | Acknowledge the current Nudge | (hint: use long-press to stop) |
| Double tap | Status glance (battery, link, time) | Toggle mic mute | Snooze the current Nudge | - |
| Long press (>=1s) | Toggle chime mute | Stop recording (safety) | Snooze the current Nudge | **Stop the Navigator** |
| Swipe left / right | - | - | Previous / next Nudge | - |
| Swipe up | - | - | Snooze and collapse | - |
| Swipe down | Dim / sleep the display | - | Dismiss the preview (keep the Nudge) | - |
| Physical BOOT button | - | Stop recording | - | **Stop the Navigator (hard)** |

Notes:
- "Tap to toggle record" is the primary interaction: a tap starts capture when
  idle and stops it when recording, with the consent notice on first start.
- Acknowledge / snooze / cycle are Nudge state changes only; they never carry an
  Approval (companion actions stay inside the Companion_Action_Set, Req 19).
- A full-screen long press maps to the current context stop, so the stop target
  is always the thing currently running.

## Visual feedback

Every gesture gives immediate on-face feedback within ~100 ms: a Status_Colour
wash change, the recording concentrating look, or a brief badge. Recording shows
the halo + elapsed time and the PRESS TO STOP prompt (protected overlays, Req 24).

## Implemented now

- Single tap toggles recording (idle <-> recording) and drives the recording
  Face_State. The rest of the map lands as the Nudge and Navigator features
  arrive on the companion.