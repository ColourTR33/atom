# Atom companion firmware (ESP32-S3)

Slice F of the plan (tasks.md task 12). This directory will hold the ESP-IDF
firmware for the Atom_Companion. The firmware proper needs the ESP-IDF v6.x
toolchain and real hardware to build and flash; neither is available in the
cloud dev environment, so what lives here now is the part that needs no
hardware: the visual design of the face, locked as a runnable preview.

## What is here

- `face-model.mjs` - the single source of truth for the companion display: the
  eight Face_States, their fixed precedence order, the protected overlays (the
  recording halo and `PRESS TO STOP`, never hidden), the badge rule, and the
  LED-ring colour and lit-segment pattern per state. Pure data and pure
  functions. Realises Requirement 24 and the avatar of Requirement 17.
- `face-model.test.mjs` - Node tests for those rules, including design
  Property 21 (Face_State precedence is a total order; the recording and
  `PRESS TO STOP` indications are never hidden).
- `preview/index.html` - an interactive preview: the 1950s atom face, three
  electron orbits, and the 12-LED ring, rendered live from `face-model.mjs`.
  Toggle the conditions to see each state, the overlays, the badges, and the
  split ring when recording and UI_Navigator hold together.
- `serve.mjs` - a tiny static server so the preview's ES module loads over HTTP.

## See it

    node firmware/face/serve.mjs
    # then open the printed http://localhost:8173/ in a browser

## Test the model

    node --test firmware/face/face-model.test.mjs

## How this feeds the build

`face-model.mjs` is the reference both downstream implementations mirror: the
Rust `atom-core` Face_State logic (tasks.md task 3.20) and the C firmware
renderer on the ESP32-S3 (tasks.md task 12.4), kept in agreement by the
cross-language contract vectors (tasks.md task 12.5). Colours and segment
patterns here are a first proposal to tune on hardware; the rules (precedence,
protected overlays, distinctness) are fixed by Requirement 24.

## Not yet here (needs hardware or the ESP-IDF toolchain)

LVGL rendering on the real display, the I2S microphone path, the dual-OTA
partition layout with the encrypted audio buffer, Secure Boot v2, and BLE.
These are the rest of task 12, sequenced after the Phase 1 walking skeleton.
## The living face (new default)

`preview/companion.html` is the current device face: a glossy white face with
two dark eyes that breathe, glance around, blink on a randomised rhythm, and
wash with the Face_State colour when an event fires. `node firmware/face/serve.mjs`
now opens it. This supersedes the 1950s-atom-with-orbits concept for the device
(Requirements 17 and 24, to be reconciled); the atom version remains at
`preview/index.html`.
