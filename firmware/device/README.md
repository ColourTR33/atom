# Atom companion face - on-device firmware

Target: **Waveshare ESP32-S3-Touch-AMOLED-1.8**, hardware **V2** (CO5300 AMOLED + CST820 touch).
Panel: 368x448, RGB565, QSPI. PMIC AXP2101 (display rail is on by default; not driven here).
MCU: ESP32-S3R8, 16MB flash, 8MB OPI PSRAM. Native USB CDC on COM3.

## Pins (from Waveshare Mylibrary/pin_config.h)

| Signal | GPIO |        | Signal | GPIO |
|--------|------|--------|--------|------|
| LCD_CS   | 12 |        | LCD_SDIO0 | 4 |
| LCD_SCLK | 11 |        | LCD_SDIO1 | 5 |
|          |    |        | LCD_SDIO2 | 6 |
|          |    |        | LCD_SDIO3 | 7 |

CO5300 constructor: `Arduino_CO5300(bus, GFX_NOT_DEFINED, 0, 368, 448, 16, 0, 0, 0)`
(16px column offset, no reset pin, RGB order).

## Build / flash / monitor

```
pio run                 # compile (first run downloads the ESP32-S3 toolchain)
pio run -t upload       # flash over COM3
pio device monitor      # 115200 baud serial log
```

Display driver pinned to `moononournation/GFX Library for Arduino` at **v1.7.0**.
Waveshare ship 1.6.4, which does not build on Arduino-esp32 core 3.3.9; v1.7.0 adds
the `spiFrequencyToClockDiv(spi, freq)` fix. Pinned by git tag in `platformio.ini`.

## Serial Face_State control (FACE-1)

The face reacts to the host over the USB CDC serial link (115200 baud). It boots
into the idle auto-demo; any explicit command below stops the demo so the face
reflects real events rather than the boot animation.

| Command | Effect |
|---------|--------|
| `state <name>` or bare `<name>` | Set the Face_State (case-insensitive). |
| `demo on` / `demo off` | Toggle the idle auto-cycle. |
| `list` | Print the accepted state names. |
| `ping` | Reply `pong <current-state>`. |

Accepted names: `idle`, `thinking`, `nudge`, `recording`, `working`, `quiet`,
`error`, `offline`. The Atom_Client drives this link once BUILD-1 is wired to a
transport; until then `pio device monitor` lets you type the commands by hand.

## Restore the factory demo

The Waveshare V2 factory image is kept (gitignored) at `vendor/factory_v2.bin`
(SHA-256 `4621d61def9ec75903e447668d53e0f3d6d50317193dbfe4c25308502ba66033`).

```
python -m esptool --chip esp32s3 --port COM3 write-flash 0x0 vendor/factory_v2.bin
```

## Face

Expressions, colours, and blink/breathe/gaze timings mirror the browser preview
and `firmware/face/face-model.mjs` (the shared source of truth). Eight Face_States:
idle, thinking, nudge, recording, working, quiet, error, offline (the serial tokens; send `list` to print them).

## Audio + touch (mic, tap-to-record)

The onboard ES8311 microphone (I2S) and CST816 touchscreen are folded into the
face image. A single tap toggles recording: the face shows the concentrating
recording look while capturing, and the mono 16 kHz PCM streams continuously to
the host as it records: `@@WAVSTART <rate>`, then repeated `@@C <nbytes>` + raw
int16 PCM, then `@@WAVEND`. Meeting length is bounded by host disk, not device
RAM. Capture runs on the second core so it never stalls the render, and the
stop marker is emitted from that same core so it can never interleave with a
chunk. Touch is reset at boot via the XCA9554 expander (0x20); the boot I2C scan
logs the bus.

Serial: `rec` toggles recording; `rec <seconds>` does a timed capture (for host
testing). On the host:

```
cd ../../local-ai
python capture_serial.py --seconds 6 --transcribe       # host-timed, live transcript
python capture_serial.py --listen --transcribe          # tap-driven: tap, speak, tap
python capture_serial.py --listen --transcribe --note   # also writes the Meeting_Note
```

Verified on hardware. I2C bus: 0x15 CST816 touch, 0x18 ES8311 codec, 0x20
XCA9554 expander, 0x34 AXP2101 PMIC, 0x51 PCF85063 RTC, 0x6B QMI8658 IMU.

## WiFi transport (WIFI-1)

The same audio/event protocol runs over WiFi, so the host can capture
untethered. The ESP32-S3 is **2.4 GHz only** (it will not see a 5 GHz SSID).

1. Copy the template and fill in your network. The real file is gitignored, so
   credentials never reach git:

   ```
   cp src/wifi_config.h.example src/wifi_config.h    # then edit WIFI_SSID / WIFI_PASS
   pio run -t upload
   ```

2. On boot the USB log prints the device IP and `tcp atom.local:3333`. The
   device advertises mDNS as `atom.local` and keeps the USB link working at the
   same time (whichever host connects first owns the stream).

3. Point the host at it (identical framing, just a socket instead of serial):

   ```
   cd ../../local-ai
   python capture_serial.py --wifi --listen --transcribe             # via atom.local:3333
   python capture_serial.py --wifi --host 192.168.1.42 --seconds 30 --transcribe
   ```

   Pass `--host <ip>` if `atom.local` does not resolve on your network.

**Security:** the TCP server is unauthenticated by default - anyone on the LAN
can connect and receive the mic stream or send `rec`. On a shared network, set
`ATOM_TOKEN` in `wifi_config.h` and pass the same value to the host with
`--token <secret>`. Leaving `WIFI_SSID` empty keeps the device USB-only.
