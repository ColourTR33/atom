# Atom companion audio capture (AUDIO-1)

Target: **Waveshare ESP32-S3-Touch-AMOLED-1.8 (V2)**. Captures the onboard
**ES8311** microphone as mono 16 kHz / 16-bit PCM and streams it to the host
over USB CDC. This is the capture half of Req 5 / task 12.7 (and the Spike-B
flash-fit prototype), minus on-device Opus - the host does the transcription
(see `local-ai/`). Display and touch are not used here; this is a focused spike.

## Pins (Waveshare arduino-v2 pin_config.h)

| Signal | GPIO | | Signal | GPIO |
|--------|------|-|--------|------|
| I2C SDA | 15 | | I2S MCLK | 16 |
| I2C SCL | 14 | | I2S BCLK | 9 |
| PA (spk amp) | 46 | | I2S WS/LRCK | 45 |
|  |  | | I2S DOUT | 8 |
|  |  | | I2S DIN (mic) | 10 |

The ES8311 is on the shared I2C bus at address 0x18. No AXP2101 setup is needed
for audio on this board. Uses only the Arduino core `ESP_I2S` + `Wire`; the
`es8311` driver is vendored from Waveshare (`es8311.c/.h/_reg.h`, Espressif,
Apache-2.0).

## Build / flash / monitor

```
pio run                 # compile
pio run -t upload       # flash over COM3
pio device monitor      # then type:  rec 8   or   ping
```

## Serial protocol (115200 baud)

| Command | Effect |
|---------|--------|
| `rec <seconds>` | Capture mono 16 kHz PCM for N seconds (1-60) and stream it. |
| `ping` | Reply `[rec] pong`. |

A capture streams as: a header line `@@WAV16 <rate> <numSamples>`, then exactly
`numSamples` little-endian int16 samples, then a line `@@END`.

## Host side

`local-ai/capture_serial.py` drives this and writes a WAV, which then feeds the
`local-ai` pipeline (Whisper -> Ollama -> Meeting_Note):

```
cd ../../local-ai
python capture_serial.py --port COM3 --seconds 8 --out capture.wav
python pipeline.py capture.wav --llm qwen3:8b
```

Verified on hardware: an 8 s capture produced a well-formed 16 kHz WAV with real
signal (rms ~4000), and Whisper transcribed a spoken phrase from it correctly.

## Notes / next

- Mic gain is set to +30 dB (`MIC_GAIN 5`); loud/near sources can clip. Lower it
  if needed - it did not hurt transcription in testing.
- This firmware replaces the face firmware (`firmware/device`) while flashed;
  reflash that to restore the face. Folding capture into the face firmware (one
  image that shows the face and records) is the follow-up.
- On-device Opus encoding and flash buffering (Spike-B, task 12.7) are the next
  firmware steps; today the raw PCM streams straight to the host.