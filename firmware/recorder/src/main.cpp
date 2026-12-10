// Atom companion audio capture (AUDIO-1) - Waveshare ESP32-S3-Touch-AMOLED-1.8 V2.
// Captures the onboard ES8311 microphone as mono 16 kHz / 16-bit PCM and streams
// it to the host over USB CDC on a "rec" command. The host saves a WAV and runs
// it through the local-ai pipeline (Whisper + Ollama). Realises the capture half
// of Req 5 / task 12.7 and the flash-fit/encode spike (Spike-B), minus on-device
// Opus (the host does STT). ES8311 driver vendored from Waveshare (Apache-2.0).
#include <Arduino.h>
#include <Wire.h>
#include "ESP_I2S.h"
#include "es8311.h"

// ---- V2 pins (Waveshare arduino-v2 Mylibrary/pin_config.h) ----
#define IIC_SDA 15
#define IIC_SCL 14
#define I2S_MCK_IO 16
#define I2S_BCK_IO 9
#define I2S_WS_IO  45
#define I2S_DO_IO  8
#define I2S_DI_IO  10
#define PA_PIN     46

#define RATE      16000
#define MIC_GAIN  5          // es8311_mic_gain_t: 5 = +30 dB
#define MAX_SECONDS 60

I2SClass i2s;

static esp_err_t codec_init() {
  es8311_handle_t h = es8311_create(0, ES8311_ADDRESS_0);
  if (!h) return ESP_FAIL;
  es8311_clock_config_t clk = { false, false, true, RATE * 256, RATE };
  esp_err_t e = es8311_init(h, &clk, ES8311_RESOLUTION_16, ES8311_RESOLUTION_16);
  if (e != ESP_OK) return e;
  es8311_sample_frequency_config(h, RATE * 256, RATE);
  es8311_microphone_config(h, false);                      // analog mic
  es8311_microphone_gain_set(h, (es8311_mic_gain_t)MIC_GAIN);
  return ESP_OK;
}

static void captureAndStream(int seconds) {
  if (seconds < 1) seconds = 1;
  if (seconds > MAX_SECONDS) seconds = MAX_SECONDS;
  const size_t monoN = (size_t)RATE * (size_t)seconds;
  int16_t *mono = (int16_t *)ps_malloc(monoN * sizeof(int16_t));
  if (!mono) { Serial.println("@@ERR nomem"); return; }

  static int16_t stereo[1024];                              // 512 stereo frames
  // warm-up: drop ~150 ms so the codec/PGA settles before we keep samples
  for (int i = 0; i < 5; i++) i2s.readBytes((char *)stereo, sizeof(stereo));

  size_t got = 0;
  while (got < monoN) {
    size_t framesWanted = (monoN - got) < 512 ? (monoN - got) : 512;
    size_t bytes = i2s.readBytes((char *)stereo, framesWanted * 2 * sizeof(int16_t));
    size_t frames = bytes / (2 * sizeof(int16_t));
    if (frames == 0) break;
    for (size_t i = 0; i < frames && got < monoN; i++) mono[got++] = stereo[i * 2]; // left ch
  }

  Serial.printf("@@WAV16 %d %u\n", RATE, (unsigned)got);
  Serial.flush();
  const uint8_t *p = (const uint8_t *)mono;
  size_t total = got * sizeof(int16_t), off = 0;
  while (off < total) {
    size_t chunk = (total - off) < 4096 ? (total - off) : 4096;
    Serial.write(p + off, chunk);
    off += chunk;
  }
  Serial.flush();
  Serial.println();
  Serial.println("@@END");
  free(mono);
}

static void handleLine(char *line) {
  while (*line == ' ' || *line == '\t') line++;
  for (char *q = line; *q; q++) if (*q >= 'A' && *q <= 'Z') *q += 32;
  if (*line == 0) return;
  if (!strcmp(line, "ping")) { Serial.println("[rec] pong"); return; }
  if (!strncmp(line, "rec", 3)) {
    int sec = 8;
    const char *a = line + 3;
    while (*a == ' ') a++;
    if (*a) sec = atoi(a);
    Serial.printf("[rec] capturing %d s ...\n", sec);
    captureAndStream(sec);
    return;
  }
  Serial.printf("[rec] ? unknown: %s (try: rec <seconds> | ping)\n", line);
}

static void pollSerial() {
  static char buf[32];
  static uint8_t len = 0;
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c == '\n') { buf[len] = 0; handleLine(buf); len = 0; continue; }
    if (len < sizeof(buf) - 1) buf[len++] = c; else len = 0;
  }
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println();
  Serial.println("[rec] Atom audio capture booting");
  Serial.printf("[rec] PSRAM free=%u\n", (unsigned)ESP.getFreePsram());

  pinMode(PA_PIN, OUTPUT);
  digitalWrite(PA_PIN, LOW);                                // speaker amp off (record only)

  i2s.setPins(I2S_BCK_IO, I2S_WS_IO, I2S_DO_IO, I2S_DI_IO, I2S_MCK_IO);
  if (!i2s.begin(I2S_MODE_STD, RATE, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO, I2S_STD_SLOT_BOTH)) {
    Serial.println("[rec] FATAL: i2s.begin failed");
    return;
  }
  Wire.begin(IIC_SDA, IIC_SCL);
  if (codec_init() != ESP_OK) {
    Serial.println("[rec] FATAL: ES8311 init failed");
    return;
  }
  Serial.println("[rec] ready: send 'rec <seconds>' to capture, 'ping' to test");
}

void loop() {
  pollSerial();
  delay(5);
}