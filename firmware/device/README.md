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

Display driver pinned to `moononournation/GFX Library for Arduino@1.6.4` (the
version Waveshare ships for this board).

## Restore the factory demo

The Waveshare V2 factory image is kept (gitignored) at `vendor/factory_v2.bin`
(SHA-256 `4621d61def9ec75903e447668d53e0f3d6d50317193dbfe4c25308502ba66033`).

```
python -m esptool --chip esp32s3 --port COM3 write-flash 0x0 vendor/factory_v2.bin
```

## Face

Expressions, colours, and blink/breathe/gaze timings mirror the browser preview
and `firmware/face/face-model.mjs` (the shared source of truth). Eight Face_States:
idle, thinking, nudge_pending, recording, ui_navigator, quiet_hours, error, offline.