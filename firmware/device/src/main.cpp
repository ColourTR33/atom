// Atom companion face - Waveshare ESP32-S3-Touch-AMOLED-1.8 (V2, CO5300 QSPI).
// Stage B (optimised): living face in a PSRAM framebuffer, pushed in one QSPI
// transfer (no seams/tearing). Glossy squircle + two expressive tilted oval
// eyes, randomised blink, idle gaze, per-Face_State colour wash. Expressions
// and colours mirror firmware/face/preview/companion.html + face-model.mjs.
//
// Perf approach: the squircle shading and the aura falloff are precomputed once
// at boot. Background+aura+face are baked into a cache that is rebuilt only when
// the colour changes (or in the pulsing states); every frame just copies the
// cache and redraws the eyes, which are the only fast-moving element.
#include <Arduino.h>
#include <Arduino_GFX_Library.h>
#include <math.h>
#include <string.h>
#include <Wire.h>
#include <WiFi.h>
#include <ESPmDNS.h>
#include "ESP_I2S.h"
#include "es8311.h"
#include "wifi_config.h"   // WIFI_SSID / WIFI_PASS / ATOM_TOKEN (gitignored; see wifi_config.h.example)

// ---- QSPI pins (Waveshare Mylibrary/pin_config.h) ----
#define PIN_LCD_CS    12
#define PIN_LCD_SCLK  11
#define PIN_LCD_SDIO0  4
#define PIN_LCD_SDIO1  5
#define PIN_LCD_SDIO2  6
#define PIN_LCD_SDIO3  7
#ifndef LCD_WIDTH
#define LCD_WIDTH  368
#endif
#ifndef LCD_HEIGHT
#define LCD_HEIGHT 448
#endif

Arduino_DataBus *bus = new Arduino_ESP32QSPI(
    PIN_LCD_CS, PIN_LCD_SCLK, PIN_LCD_SDIO0, PIN_LCD_SDIO1, PIN_LCD_SDIO2, PIN_LCD_SDIO3);
Arduino_CO5300 *gfx = new Arduino_CO5300(
    bus, GFX_NOT_DEFINED, 0, LCD_WIDTH, LCD_HEIGHT, 16, 0, 0, 0);

static const int   W = LCD_WIDTH, H = LCD_HEIGHT;
static const float CXf = W * 0.5f, CYf = H * 0.5f;

// face geometry (soft squircle) and eyes
static const float FACE_HW = 152, FACE_HH = 150, FACE_R = 120;
static const float EYE_HW = 20, EYE_HH = 46, EYE_R = 20, EYE_DX = 50, EYE_DY = -34;
static const float EYE_CURVE = 4.0f;    // faint lens curvature (px rise at the outer corner)

// ---- buffers (all PSRAM) ----
static uint16_t *fb = nullptr;        // frame pushed to the panel
static uint16_t *bgCache = nullptr;   // baked bg + aura + face
static uint16_t *dst = nullptr;       // current blend target (fb or bgCache)

static uint8_t  *faceCov = nullptr;   // precomputed squircle coverage (0..255)
static uint16_t *faceBase = nullptr;  // precomputed squircle shaded colour (RGB565)
static int FX0, FY0, FBW, FBH;        // face map placement + size

static uint8_t  *auraA = nullptr;     // precomputed aura falloff (0..255)
static int AX0, AY0, ABS_;            // aura box origin + size (square)
static const float AURA_R = 176.0f;

static const uint16_t BG565 = (uint16_t)(((0x0c & 0xF8) << 8) | ((0x0c & 0xFC) << 3) | (0x0f >> 3));

static inline uint16_t pack565(int r, int g, int b) {
  return (uint16_t)(((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3));
}
// alpha is 0..256 (fixed point); dst is the active buffer
static inline void blendPx(int x, int y, int r, int g, int b, int a) {
  if ((unsigned)x >= (unsigned)W || (unsigned)y >= (unsigned)H) return;
  if (a <= 0) return; if (a > 256) a = 256;
  uint16_t *p = &dst[y * W + x];
  int dr = ((*p >> 11) & 0x1F) << 3, dg = ((*p >> 5) & 0x3F) << 2, db = (*p & 0x1F) << 3;
  int ia = 256 - a;
  *p = pack565((r * a + dr * ia) >> 8, (g * a + dg * ia) >> 8, (b * a + db * ia) >> 8);
}
static inline void addPx(int x, int y, int r, int g, int b, int a) {   // a 0..256
  if ((unsigned)x >= (unsigned)W || (unsigned)y >= (unsigned)H) return;
  if (a <= 0) return;
  uint16_t *p = &dst[y * W + x];
  int dr = ((*p >> 11) & 0x1F) << 3, dg = ((*p >> 5) & 0x3F) << 2, db = (*p & 0x1F) << 3;
  int nr = dr + ((r * a) >> 8), ng = dg + ((g * a) >> 8), nb = db + ((b * a) >> 8);
  if (nr > 255) nr = 255; if (ng > 255) ng = 255; if (nb > 255) nb = 255;
  *p = pack565(nr, ng, nb);
}
static inline float clamp01(float v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

static void fillBg(uint16_t *buf) {
  uint32_t two = ((uint32_t)BG565 << 16) | BG565;
  uint32_t *p = (uint32_t *)buf; int n = (W * H) >> 1;
  for (int i = 0; i < n; i++) p[i] = two;
}

// ---- one-time precompute ----
static void buildFaceMap() {
  FX0 = (int)(CXf - FACE_HW) - 1; FY0 = (int)(CYf - FACE_HH) - 1;
  FBW = (int)(2 * FACE_HW) + 3;   FBH = (int)(2 * FACE_HH) + 3;
  float lcx = CXf - FX0, lcy = CYf - FY0;
  float bx = FACE_HW - FACE_R, by = FACE_HH - FACE_R;
  for (int py = 0; py < FBH; py++) {
    for (int px = 0; px < FBW; px++) {
      float qx = fabsf(px - lcx) - bx, qy = fabsf(py - lcy) - by;
      float mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0;
      float inside = fmaxf(qx, qy); if (inside > 0) inside = 0;
      float d = sqrtf(mx * mx + my * my) + inside - FACE_R;
      float cov = 0.5f - d; cov = clamp01(cov);
      int i = py * FBW + px;
      faceCov[i] = (uint8_t)(cov * 255.0f);
      // shaded base: graduated shadow (vertical gradient + a radial vignette
      // from an upper-left light), then a crisp gloss - gives the blob depth.
      float t = (float)py / FBH;                      // 0 top .. 1 bottom
      int base = 248 - (int)(t * 40.0f);              // brighter crown, darker foot
      float lxp = lcx * 0.60f, lyp = lcy * 0.52f;     // virtual light position
      float ddx = px - lxp, ddy = py - lyp;
      float rad = sqrtf(ddx * ddx + ddy * ddy) / (FACE_HW * 1.22f);
      float shade = 1.0f - rad * rad * 0.42f; if (shade < 0.5f) shade = 0.5f;
      int v = (int)(base * shade);
      int r = v, g = v, b = v + 7; if (b > 255) b = 255;
      float gx = px - lcx * 0.58f, gy = py - lcy * 0.50f;
      float gloss = 1.0f - (gx * gx + gy * gy) / (FACE_HW * FACE_HW * 0.34f);
      if (gloss > 0) { int ga = (int)(gloss * gloss * 72); r += ga; g += ga; b += ga;
        if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255; }
      faceBase[i] = pack565(r, g, b);
    }
  }
}
static void buildAura() {
  ABS_ = (int)(2 * AURA_R) + 1;
  AX0 = (int)(CXf - AURA_R); AY0 = (int)(CYf - AURA_R);
  float R2 = AURA_R * AURA_R;
  for (int py = 0; py < ABS_; py++) {
    for (int px = 0; px < ABS_; px++) {
      float dx = px - AURA_R, dy = py - AURA_R, d2 = dx * dx + dy * dy;
      float a = 0;
      if (d2 < R2) { float f = 1.0f - d2 / R2; f *= f; a = f * 255.0f; }
      auraA[py * ABS_ + px] = (uint8_t)a;
    }
  }
}

// ---- eyes (small, so SDF per frame is cheap); draw into dst (= fb) ----
static const int EYE_R_COL = 22, EYE_G_COL = 22, EYE_B_COL = 28;

static void drawEyePill(float cx, float cy, float hw, float hh, float rad, float tilt) {
  if (hh < 0.6f) hh = 0.6f;
  if (rad > hw) rad = hw; if (rad > hh) rad = hh;
  float ct = cosf(tilt), st = sinf(tilt);
  float ext = sqrtf(hw * hw + hh * hh) + 2;
  int x0 = (int)(cx - ext); if (x0 < 0) x0 = 0;
  int x1 = (int)(cx + ext); if (x1 > W - 1) x1 = W - 1;
  int y0 = (int)(cy - ext); if (y0 < 0) y0 = 0;
  int y1 = (int)(cy + ext); if (y1 > H - 1) y1 = H - 1;
  float bx = hw - rad, by = hh - rad; if (bx < 0) bx = 0; if (by < 0) by = 0;
  for (int y = y0; y <= y1; y++) {
    for (int x = x0; x <= x1; x++) {
      float dx = x - cx, dy = y - cy;
      float lx = dx * ct + dy * st, ly = -dx * st + dy * ct;
      ly -= EYE_CURVE * (lx * lx) / (hw * hw);   // faint lens curvature
      float px = fabsf(lx) - bx, py = fabsf(ly) - by;
      float mx = px > 0 ? px : 0, my = py > 0 ? py : 0;
      float inside = fmaxf(px, py); if (inside > 0) inside = 0;
      float d = sqrtf(mx * mx + my * my) + inside - rad;
      float cov = 0.5f - d; if (cov <= 0) continue; if (cov > 1) cov = 1;
      float topf = clamp01(0.5f - ly / (hh * 2.0f));          // 1 near the top of the eye
      int hl = (int)(topf * topf * 26.0f);                    // soft upper gloss
      blendPx(x, y, EYE_R_COL + hl, EYE_G_COL + hl, EYE_B_COL + hl + 2, (int)(cov * 256));
    }
  }
}
static void drawEyeHappy(float cx, float cy, float R) {
  float cy2 = cy - 0.55f * R;
  int x0 = (int)(cx - R - 1); if (x0 < 0) x0 = 0;
  int x1 = (int)(cx + R + 1); if (x1 > W - 1) x1 = W - 1;
  int y0 = (int)(cy - R - 1); if (y0 < 0) y0 = 0;
  int y1 = (int)(cy + R + 1); if (y1 > H - 1) y1 = H - 1;
  for (int y = y0; y <= y1; y++) {
    for (int x = x0; x <= x1; x++) {
      float d1 = sqrtf((x - cx) * (x - cx) + (y - cy) * (y - cy)) - R;
      float d2 = sqrtf((x - cx) * (x - cx) + (y - cy2) * (y - cy2)) - R;
      float covIn = 0.5f - d1; if (covIn > 1) covIn = 1;
      float covOut = 0.5f + d2; if (covOut > 1) covOut = 1;
      float cov = covIn < covOut ? covIn : covOut; if (cov <= 0) continue;
      blendPx(x, y, EYE_R_COL, EYE_G_COL, EYE_B_COL, (int)(cov * 256));
    }
  }
}

// ---- Face_State expression table (companion.html EX + face-model colours) ----
enum { SH_PILL = 0, SH_HAPPY = 1, SH_CLOSED = 2 };
struct Expr {
  const char *name; uint8_t cr, cg, cb;
  float open, tiltL, tiltR, gx, gy, glowA, tintA;
  uint8_t shape; bool pulse, shake;
};
static const Expr EXPR[] = {
  {"idle",      138,144,160, 0.92f, -8,  8,   0,  0, 0.12f, 0.00f, SH_PILL,  false,false},
  {"thinking",   46,134,222, 0.55f, -4, -4,  -7, -8, 0.85f, 0.12f, SH_PILL,  false, false},
  {"nudge",     245,166, 35, 1.00f,  0,  0,   0,  0, 0.90f, 0.14f, SH_HAPPY, false,false},
  {"recording", 222, 44, 62, 0.50f, -5,  5,   0,  3, 1.00f, 0.22f, SH_PILL,  false, false},
  {"working",   108, 74,182, 0.50f,  6, -6,   0,  0, 0.90f, 0.14f, SH_PILL,  false,false},
  {"quiet",      59, 53, 97, 1.00f,  0,  0,   0,  0, 0.30f, 0.14f, SH_CLOSED,false,false},
  {"error",     244, 96, 54, 0.60f, 16,-16,   0,  0, 0.95f, 0.16f, SH_PILL,  false,true },
  {"offline",   154,160,166, 1.00f,  0,  0,   0,  0, 0.28f, 0.20f, SH_CLOSED,false,false},
};
static const int N_EXPR = sizeof(EXPR) / sizeof(EXPR[0]);
#define IDX_IDLE 0
#define IDX_REC  3    // recording expression (concentrating look + halo)

static int   curState = IDX_IDLE;
static float aOpen = 0.92f, aTiltL = -8, aTiltR = 8, aGx = 0, aGy = 0;
static float tiltGx = 0, tiltGy = 0;   // IMU tilt-lean eye offset
static float faceOX = 0, faceOY = 0;   // idle corner-peek layout offset (eased; see updateAnim/renderFrame)
static float aGlow = 0.12f, aTint = 0, aR = 138, aG = 144, aB = 160;
static uint8_t curShape = SH_PILL; static bool curPulse = false;
static float blinkF = 1.0f, gazeTx = 0, gazeTy = 0, shakeEnv = 0;
// last baked params (to decide when a rebake is needed)
static float bR = -1, bG = 0, bB = 0, bTint = -1, bGlow = -1;
static float bOX = 1e9f, bOY = 1e9f;        // last-baked layout offset (sentinel forces first bake)
static bool fullDirty = true;               // whole frame changed this frame?
static const int EYB0 = 100, EYB1 = 276;    // base eye band rows (only these move frame-to-frame)
static int curEyb0 = EYB0, curEyb1 = EYB1;  // active eye band, shifted by the layout offset

static void approach(float &v, float t, float k) { v += (t - v) * k; }
static void setState(int s) {
  if (s < 0 || s >= N_EXPR) s = IDX_IDLE;
  curState = s; curShape = EXPR[s].shape; curPulse = EXPR[s].pulse;
  // Snap the bake-affecting colour/glow so a state change triggers one rebake
  // frame rather than several across the fade (the eyes still animate smoothly).
  aR = EXPR[s].cr; aG = EXPR[s].cg; aB = EXPR[s].cb;
  aGlow = EXPR[s].glowA; aTint = EXPR[s].tintA;
  if (EXPR[s].shake) shakeEnv = 1.0f;
}
static void updateAnim(float dt) {
  const Expr &e = EXPR[curState];
  float k = clamp01(dt * 8.0f);
  approach(aOpen, e.open, k); approach(aTiltL, e.tiltL, k); approach(aTiltR, e.tiltR, k);
  approach(aGx, e.gx + gazeTx, k); approach(aGy, e.gy + gazeTy, k);
  approach(aGlow, e.glowA, k); approach(aTint, e.tintA, k);
  approach(aR, e.cr, k); approach(aG, e.cg, k); approach(aB, e.cb, k);
  if (shakeEnv > 0) { shakeEnv -= dt * 1.6f; if (shakeEnv < 0) shakeEnv = 0; }
  // Idle "corner-peek": the face rests tucked into the lower-left, partly off
  // screen (mirrors companion.html); any active state slides it back to centre.
  float tOX = (curState == IDX_IDLE) ? -110.0f : 0.0f;
  float tOY = (curState == IDX_IDLE) ?  148.0f : 0.0f;
  approach(faceOX, tOX, clamp01(dt * 7.0f));
  approach(faceOY, tOY, clamp01(dt * 7.0f));
}

// bake bg + aura + face into bgCache using the current colour and given glow
static void bakeScene(float glow) {
  dst = bgCache;
  int ir = (int)aR, ig = (int)aG, ib = (int)aB;
  // Tint the whole background by the state colour (scaled by glow). The bright
  // aura core is hidden behind the opaque white face, so on the panel the colour
  // is otherwise nearly invisible; flooding the background makes it read.
  {
    float tf = clamp01(glow * 0.6f);
    uint16_t bgcol = pack565((int)(12 + (ir - 12) * tf), (int)(12 + (ig - 12) * tf), (int)(15 + (ib - 15) * tf));
    uint32_t two = ((uint32_t)bgcol << 16) | bgcol;
    uint32_t *bp = (uint32_t *)bgCache; int bn = (W * H) >> 1;
    for (int i = 0; i < bn; i++) bp[i] = two;
  }
  int intenI = (int)(glow * 256.0f); if (intenI < 0) intenI = 0; if (intenI > 256) intenI = 256;
  int aw = (int)(intenI * 205 / 256);   // peak aura alpha scale
  int odx = (int)lroundf(faceOX), ody = (int)lroundf(faceOY);   // layout offset (idle corner-peek)
  for (int py = 0; py < ABS_; py++) {
    int sy = AY0 + py + ody; if ((unsigned)sy >= (unsigned)H) continue;
    const uint8_t *row = &auraA[py * ABS_];
    for (int px = 0; px < ABS_; px++) {
      int a = row[px]; if (!a) continue;
      addPx(AX0 + px + odx, sy, ir, ig, ib, (a * aw) >> 8);
    }
  }
  for (int py = 0; py < FBH; py++) {               // white 3D face; all colour is the aura behind it
    int sy = FY0 + py + ody; if ((unsigned)sy >= (unsigned)H) continue;
    const uint8_t *cr = &faceCov[py * FBW];
    const uint16_t *cb = &faceBase[py * FBW];
    uint16_t *drow = &dst[sy * W];
    for (int px = 0; px < FBW; px++) {
      int cov = cr[px]; if (!cov) continue;
      int sx = FX0 + px + odx; if ((unsigned)sx >= (unsigned)W) continue;
      if (cov >= 255) { drow[sx] = cb[px]; continue; }   // opaque interior: straight copy
      uint16_t base = cb[px];
      int br = ((base >> 11) & 0x1F) << 3, bg = ((base >> 5) & 0x3F) << 2, bb = (base & 0x1F) << 3;
      blendPx(sx, sy, br, bg, bb, cov);
    }
  }
  bR = aR; bG = aG; bB = aB; bTint = aTint; bGlow = glow; bOX = faceOX; bOY = faceOY;
}

static void renderFrame() {
  float t = millis() / 1000.0f;
  float glow = aGlow;
  bool rebake = false;
  if (curPulse) { glow *= 0.72f + 0.28f * sinf(t * (2 * PI / 1.4f)); rebake = true; }
  float delta = fabsf(aR - bR) + fabsf(aG - bG) + fabsf(aB - bB)
              + fabsf(aTint - bTint) * 300.0f + fabsf(glow - bGlow) * 300.0f;
  if (delta > 1.5f) rebake = true;
  if ((int)lroundf(faceOX) != (int)lroundf(bOX) ||
      (int)lroundf(faceOY) != (int)lroundf(bOY)) rebake = true;   // layout moved -> re-bake
  // the eye band follows the layout offset so the fast path still covers the eyes
  int ody = (int)lroundf(faceOY);
  curEyb0 = EYB0 + ody; if (curEyb0 < 0) curEyb0 = 0; if (curEyb0 > H) curEyb0 = H;
  curEyb1 = EYB1 + ody; if (curEyb1 < 0) curEyb1 = 0; if (curEyb1 > H) curEyb1 = H;
  if (rebake) {
    bakeScene(glow);
    memcpy(fb, bgCache, (size_t)W * H * 2);
    fullDirty = true;
  } else {
    // only the eye band changes frame-to-frame; restore just that strip
    memcpy(&fb[curEyb0 * W], &bgCache[curEyb0 * W], (size_t)(curEyb1 - curEyb0) * W * 2);
    fullDirty = false;
  }
  dst = fb;

  float breathe = sinf(t * (2 * PI / 5.2f)) * 2.0f;             // subtle eye bob
  float shakeX = shakeEnv > 0 ? sinf(t * 40.0f) * 13.0f * shakeEnv : 0;
  float ex = CXf + faceOX + aGx + tiltGx + shakeX, ey = CYf + faceOY + EYE_DY + aGy + tiltGy + breathe;
  if (curShape == SH_CLOSED) {
    drawEyePill(ex - EYE_DX, ey, EYE_HW, 4.0f, 4.0f, 0);
    drawEyePill(ex + EYE_DX, ey, EYE_HW, 4.0f, 4.0f, 0);
  } else if (curShape == SH_HAPPY) {
    drawEyeHappy(ex - EYE_DX, ey, EYE_HW + 2);
    drawEyeHappy(ex + EYE_DX, ey, EYE_HW + 2);
  } else {
    float hh = EYE_HH * aOpen * blinkF;
    float exr = ex;
    if (curState == IDX_REC) {                 // concentrating: focus breathing + a slow scan
      float foc = sinf(t * (2 * PI / 2.4f));
      hh *= 0.88f + 0.12f * (0.5f + 0.5f * foc);
      exr += foc * 3.0f;
    }
    drawEyePill(exr - EYE_DX, ey, EYE_HW, hh, EYE_R, aTiltL * (float)(PI / 180.0));
    drawEyePill(exr + EYE_DX, ey, EYE_HW, hh, EYE_R, aTiltR * (float)(PI / 180.0));
  }
}

// ---- schedulers ----
static unsigned long nextBlinkAt = 0, blinkT0 = 0;
static int  blinkStage = 0;
static bool pendingDouble = false;
static unsigned long nextGazeAt = 0, gazeUntil = 0;
static bool gazing = false;
static unsigned long nextAutoAt = 0;
static bool demoActive = false;
static bool accDbg = false;            // stream @@ACC for IMU calibration (serial 'acc')
static unsigned long lastFrame = 0, fpsT0 = 0;
static int frames = 0; static unsigned long accR = 0, accP = 0;

static long rnd(long a, long b) { return a + (long)random(b - a); }

static void updateBlink(unsigned long now) {
  if (blinkStage == 0) { if (now >= nextBlinkAt) { blinkStage = 1; blinkT0 = now; } else { blinkF = 1.0f; return; } }
  if (blinkStage == 1) { float p = (now - blinkT0) / 90.0f; if (p >= 1) { p = 1; blinkStage = 2; blinkT0 = now; } blinkF = 1.0f - 0.92f * p; }
  else if (blinkStage == 2) {
    float p = (now - blinkT0) / 110.0f;
    if (p >= 1) { blinkStage = 0; blinkF = 1.0f;
      if (pendingDouble) { pendingDouble = false; nextBlinkAt = now + rnd(2600, 7200); }
      else if (random(100) < 22) { pendingDouble = true; nextBlinkAt = now + 150; }
      else nextBlinkAt = now + rnd(2600, 7200);
      return;
    }
    blinkF = 0.08f + 0.92f * p;
  }
}
static void updateGaze(unsigned long now) {
  const Expr &e = EXPR[curState];
  bool fixed = (e.gx != 0 || e.gy != 0);
  if (now >= nextGazeAt) {
    if (fixed) { gazeTx = 0; gazeTy = 0; }
    else if (random(4) == 0) { gazeTx = 0; gazeTy = 0; }
    else { gazeTx = rnd(-24, 25); gazeTy = rnd(-16, 11); }
    nextGazeAt = now + rnd(900, 2200);
  }
}
static void updateAuto(unsigned long now) {
  if (!demoActive || now < nextAutoAt) return;
  if (curState == IDX_IDLE) { setState((int)rnd(1, N_EXPR)); nextAutoAt = now + rnd(1800, 3600); }
  else { setState(IDX_IDLE); nextAutoAt = now + rnd(2600, 5200); }
}

static volatile bool knockReq = false;   // 'knock' command -> played by captureTask (core 0)

// ---- serial Face_State control (FACE-1): drive the face from the host ----
// Line protocol at 115200 baud: "state <name>" (or a bare "<name>") sets the
// Face_State; "demo on|off" toggles the idle auto-cycle; "list" prints the
// names; "ping" replies with the current state. Any explicit state command
// stops the demo so the face reflects real events, not the boot animation.
static int stateIndexByName(const char *name) {
  for (int i = 0; i < N_EXPR; i++) if (!strcmp(name, EXPR[i].name)) return i;
  return -1;
}
static void printStates() {
  Serial.print("[atom] states:");
  for (int i = 0; i < N_EXPR; i++) { Serial.print(' '); Serial.print(EXPR[i].name); }
  Serial.println();
}
static void recCmd(int sec);   // defined with the audio block below
static void handleSerialLine(char *line) {
  while (*line == ' ' || *line == '\t') line++;
  for (char *q = line; *q; q++) if (*q >= 'A' && *q <= 'Z') *q += 32;  // lowercase
  if (*line == 0) return;
  if (!strcmp(line, "list")) { printStates(); return; }
  if (!strcmp(line, "ping")) { Serial.printf("[atom] pong %s\n", EXPR[curState].name); return; }
  if (!strcmp(line, "ip")) {
    if (WiFi.status() == WL_CONNECTED) Serial.printf("[atom] ip %s  tcp :3333  (atom.local)\n", WiFi.localIP().toString().c_str());
    else Serial.println("[atom] wifi: not connected (USB only)");
    return;
  }
  if (!strcmp(line, "scan")) {                         // diagnostic: list visible 2.4GHz APs
    WiFi.disconnect();                                 // stop the connect attempt so the scan can run
    delay(80);
    int n = WiFi.scanNetworks();
    Serial.printf("[atom] scan: %d networks (2.4GHz only)\n", n);
    for (int i = 0; i < n; i++)
      Serial.printf("[atom]   %-28s ch%-3d %ddBm\n", WiFi.SSID(i).c_str(), WiFi.channel(i), WiFi.RSSI(i));
    WiFi.scanDelete();
    WiFi.begin(WIFI_SSID, WIFI_PASS);                  // resume connecting
    return;
  }
  if (!strcmp(line, "demo on"))  { demoActive = true;  nextAutoAt = millis() + 800; Serial.println("[atom] demo on"); return; }
  if (!strcmp(line, "demo off")) { demoActive = false; Serial.println("[atom] demo off"); return; }
  if (!strcmp(line, "acc")) { accDbg = !accDbg; Serial.printf("[atom] acc stream %s\n", accDbg ? "on" : "off"); return; }
  if (!strcmp(line, "knock")) { knockReq = true; Serial.println("[atom] knock"); return; }   // nudge knock
  if (!strncmp(line, "rec", 3)) { const char *a = line + 3; while (*a == 0x20) a++; recCmd(*a ? atoi(a) : 0); return; }
  const char *arg = line;
  if (!strncmp(line, "state ", 6)) { arg = line + 6; while (*arg == ' ') arg++; }
  int idx = stateIndexByName(arg);
  if (idx < 0) { Serial.printf("[atom] ? unknown: %s\n", line); return; }
  demoActive = false;
  setState(idx);
  Serial.printf("[atom] state -> %s\n", EXPR[idx].name);
}
static void pollSerial() {
  static char buf[48];
  static uint8_t len = 0;
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c == '\n') { buf[len] = 0; handleSerialLine(buf); len = 0; continue; }
    if (len < sizeof(buf) - 1) buf[len++] = c; else len = 0;
  }
}

// ---- audio capture (ES8311 mic / I2S) + touch (CST816) + tap-to-record ----
// Mic capture runs on the other core so recording never stalls the render.
// Touch is reset via the XCA9554 expander (0x20) then polled at 0x15 (CST816).
#define IIC_SDA 15
#define IIC_SCL 14
#define I2S_MCK_IO 16
#define I2S_BCK_IO 9
#define I2S_WS_IO  45
#define I2S_DO_IO  8
#define I2S_DI_IO  10
#define PA_PIN     46
#define RATE       16000
#define MIC_GAIN   3

static I2SClass i2s;
static es8311_handle_t g_codec = nullptr;   // kept so playback can set output volume
static volatile bool recording = false;
static volatile bool streaming = false;
static volatile bool micMuted = false;
static volatile bool faceDown = false;  // QMI8658: screen facing down -> DND
static unsigned long recStopAt = 0;
static uint8_t touchAddr = 0;

// ---- protocol sink + WiFi transport (WIFI-1) ----
// All @@ protocol output (audio chunks + events) goes to `out`: the USB serial
// by default, or a connected WiFi TCP client. [atom] console logs always stay on
// Serial, so the USB console keeps working alongside WiFi. With WIFI_SSID empty
// the device never touches the radio and behaves exactly as the USB-only build.
#define ATOM_TCP_PORT 3333
static WiFiServer atomServer(ATOM_TCP_PORT);
static WiFiClient netClient;
static Stream* out = &Serial;
static bool serverUp = false, netAuthed = false;

// Non-blocking WiFi bring-up: never blocks the render loop. Starts the TCP
// server + mDNS (atom.local) once connected, and retries if the link drops.
static void wifiTick(unsigned long now) {
  static bool begun = false;
  static bool announced = false;
  static unsigned long retryAt = 0;
  if (WIFI_SSID[0] == 0) return;                       // no creds -> USB only
  if (!begun) {                                        // begin() exactly once; re-calling it
    begun = true;                                      // mid-attempt throws ESP_ERR_WIFI_STATE
    WiFi.persistent(false);
    WiFi.mode(WIFI_STA);
    WiFi.onEvent([](arduino_event_id_t ev, arduino_event_info_t info) {
      if (ev == ARDUINO_EVENT_WIFI_STA_DISCONNECTED)   // reason 15=bad password, 201=AP not found (e.g. 5GHz)
        Serial.printf("[atom] wifi disconnected reason=%d\n", info.wifi_sta_disconnected.reason);
    });
    WiFi.setAutoReconnect(true);
    WiFi.begin(WIFI_SSID, WIFI_PASS);
    retryAt = now + 20000;
    Serial.printf("[atom] wifi connecting to %s...\n", WIFI_SSID);
    return;
  }
  if (WiFi.status() == WL_CONNECTED) {
    if (!serverUp) {
      atomServer.begin(); atomServer.setNoDelay(true);
      if (MDNS.begin("atom")) MDNS.addService("atom", "tcp", ATOM_TCP_PORT);
      serverUp = true;
    }
    if (!announced) {
      announced = true;
      Serial.printf("[atom] wifi up: ip %s  tcp atom.local:%d\n",
                    WiFi.localIP().toString().c_str(), ATOM_TCP_PORT);
    }
    retryAt = 0;
    return;
  }
  serverUp = false; announced = false;
  if (retryAt && now >= retryAt) {                     // clean retry only, never mid-attempt
    retryAt = now + 20000;
    WiFi.disconnect();
    WiFi.begin(WIFI_SSID, WIFI_PASS);
    Serial.println("[atom] wifi still trying...");
  }
}

// Accept one TCP client (only while idle, so the audio sink can't change
// mid-stream), optionally require "auth <token>" first, then feed its lines to
// the same command parser the USB console uses.
static void pollNet() {
  if (!serverUp) return;
  if (!recording && !streaming) {
    if (!netClient.connected()) {
      WiFiClient c = atomServer.accept();
      if (c) {
        netClient = c; netClient.setNoDelay(true);
        netAuthed = (ATOM_TOKEN[0] == 0);              // no token configured -> open
        Serial.println("[atom] tcp client connected");
      }
    }
    out = (netClient.connected() && netAuthed) ? (Stream*)&netClient : (Stream*)&Serial;
  }
  static char nb[48]; static uint8_t nl = 0;
  while (netClient.connected() && netClient.available()) {
    char ch = (char)netClient.read();
    if (ch == '\r') continue;
    if (ch != '\n') { if (nl < sizeof(nb) - 1) nb[nl++] = ch; else nl = 0; continue; }
    nb[nl] = 0; nl = 0;
    if (!netAuthed) {                                  // first line must be: auth <token>
      if (!strncmp(nb, "auth ", 5) && ATOM_TOKEN[0] && !strcmp(nb + 5, ATOM_TOKEN)) {
        netAuthed = true; out = (Stream*)&netClient; Serial.println("[atom] tcp authed");
      } else { Serial.println("[atom] tcp auth rejected"); netClient.stop(); out = &Serial; }
      continue;
    }
    handleSerialLine(nb);
  }
}

static esp_err_t codecInit() {
  es8311_handle_t h = es8311_create(0, ES8311_ADDRESS_0);
  if (!h) return ESP_FAIL;
  es8311_clock_config_t clk = { false, false, true, RATE * 256, RATE };
  if (es8311_init(h, &clk, ES8311_RESOLUTION_16, ES8311_RESOLUTION_16) != ESP_OK) return ESP_FAIL;
  es8311_sample_frequency_config(h, RATE * 256, RATE);
  es8311_microphone_config(h, false);
  es8311_microphone_gain_set(h, (es8311_mic_gain_t)MIC_GAIN);
  g_codec = h;
  return ESP_OK;
}
static void audioInit() {
  pinMode(PA_PIN, OUTPUT); digitalWrite(PA_PIN, LOW);
  i2s.setPins(I2S_BCK_IO, I2S_WS_IO, I2S_DO_IO, I2S_DI_IO, I2S_MCK_IO);
  if (!i2s.begin(I2S_MODE_STD, RATE, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO, I2S_STD_SLOT_BOTH))
    Serial.println("[atom] i2s begin FAILED");
  if (codecInit() != ESP_OK) Serial.println("[atom] ES8311 init FAILED");
  else Serial.println("[atom] audio (ES8311 mic) ready");
}
// ---- nudge knock: three soft taps on the speaker (ES8311 DAC via I2S TX) ----
// A "knock on a window": three short damped tones with a tiny noise transient on
// the attack. Baked once at boot into a stereo buffer and replayed on demand.
#define KNOCK_FRAMES 8640            // ~0.54s: 60 ms lead-in + 3 taps, 160 ms apart
static int16_t *knockBuf = nullptr;  // interleaved stereo (L=R), KNOCK_FRAMES*2 samples
static void buildKnock() {
  knockBuf = (int16_t *)ps_malloc((size_t)KNOCK_FRAMES * 2 * sizeof(int16_t));
  if (!knockBuf) { Serial.println("[atom] knock buffer alloc failed"); return; }
  const float sr = RATE;
  const int lead = (int)(0.060f * sr);                  // silence so the amp/I2S settle before tap 1
  const int period = (int)(0.160f * sr), dur = (int)(0.050f * sr), atk = (int)(0.0025f * sr);
  for (int i = 0; i < KNOCK_FRAMES; i++) {
    float s = 0.0f;
    if (i >= lead) {
      int j = i - lead, k = j / period, t = j - k * period;
      if (k < 3 && t < dur) {
        float tt = t / sr;
        float env = expf(-tt / 0.014f);                 // ~14 ms decay: a dry "tok"
        float body = 0.80f * sinf(2.0f * (float)PI * 300.0f * tt)      // low body
                   + 0.45f * sinf(2.0f * (float)PI * 620.0f * tt)      // mid
                   + 0.20f * sinf(2.0f * (float)PI * 1150.0f * tt);    // a little glassy edge
        float click = (t < atk) ? ((float)random(-1000, 1000) / 1000.0f) : 0.0f;  // brief attack only
        s = env * (body + 0.6f * click);
        if (s > 1.0f) s = 1.0f; else if (s < -1.0f) s = -1.0f;
      }
    }
    int16_t v = (int16_t)(s * 18000.0f);
    knockBuf[2 * i] = v; knockBuf[2 * i + 1] = v;
  }
  Serial.println("[atom] knock ready");
}
// Plays on core 0 (captureTask) only when not recording, so the mic path and the
// render loop are never disturbed. Enables the PA just for the sound.
static void playKnock() {
  if (!knockBuf || !g_codec) return;
  int vset;
  es8311_voice_volume_set(g_codec, 90, &vset);
  es8311_voice_mute(g_codec, false);
  digitalWrite(PA_PIN, HIGH);        // enable the speaker amplifier
  delay(2);
  size_t total = (size_t)KNOCK_FRAMES * 2 * sizeof(int16_t), off = 0;
  int stuck = 0;
  while (off < total) {               // feed the ENTIRE buffer to the I2S DMA (write() is partial)
    size_t w = i2s.write((uint8_t *)knockBuf + off, total - off);
    if (w > 0) { off += w; stuck = 0; }
    else if (++stuck > 500) break;
    else delay(2);
  }
  delay((KNOCK_FRAMES * 1000) / RATE + 60);   // let the DMA drain fully before the amp cuts
  digitalWrite(PA_PIN, LOW);         // amp off again (no idle hiss)
  es8311_voice_mute(g_codec, true);
}

// Stream one audio chunk: "@@C <nbytes>\n" then raw mono int16 PCM. TX is
// non-blocking (setTxTimeoutMs 0) so honour the short-write count and retry.
static void streamChunk(const uint8_t *buf, size_t nbytes) {
  out->printf("@@C %u\n", (unsigned)nbytes);
  size_t off = 0; int stuck = 0;
  while (off < nbytes) {
    size_t c = (nbytes - off) < 4096 ? (nbytes - off) : 4096;
    size_t w = out->write(buf + off, c);
    if (w > 0) { off += w; stuck = 0; }
    else if (++stuck > 1000) break;  // ~2s with no reader -> drop (absorbs host hiccups)
    else delay(2);
  }
}
// Continuous capture: read the mic and stream it in chunks while recording, so
// meeting length is bounded only by the host disk, not device RAM.
static void captureTask(void *) {
  static int16_t stereo[512];
  static int16_t mono[256];
  for (;;) {
    if (recording) {
      streaming = true;                 // we own the shared serial while this is set
      int avail = i2s.available();
      if (avail > 0) {
        int want = avail < (int)sizeof(stereo) ? avail : (int)sizeof(stereo);
        int got = i2s.readBytes((char *)stereo, want);
        int fr = got / 4; if (fr > 256) fr = 256;
        for (int i = 0; i < fr; i++) mono[i] = micMuted ? 0 : stereo[i * 2];
        if (fr > 0) streamChunk((const uint8_t *)mono, (size_t)fr * 2);
      } else vTaskDelay(1);
    } else {
      if (streaming) {                 // just stopped: close the stream from THIS core so
        out->flush();                  // @@WAVEND can never interleave with an in-flight chunk
        out->println("@@WAVEND");
        out->flush();
        streaming = false;
      }
      if (knockReq) { knockReq = false; playKnock(); }
      vTaskDelay(5);
    }
  }
}
static void startRec() {
  if (recording) return;
  static int16_t tmp[256];
  for (int i = 0; i < 8 && i2s.available() > 0; i++) i2s.readBytes((char *)tmp, sizeof(tmp));
  micMuted = false; demoActive = false; setState(IDX_REC);
  out->printf("@@WAVSTART %d\n", RATE); out->flush(); delay(30);     // let the header drain first
  recording = true;                                                     // captureTask (core 0) now owns the stream
}
static void stopRec() {
  if (!recording) return;
  recording = false; recStopAt = 0;   // captureTask (core 0) emits @@WAVEND as it exits the
  setState(IDX_IDLE);                  // stream, so the wire is only ever written by one core
}
static void toggleRec() { if (recording) stopRec(); else startRec(); }
static void recCmd(int sec) {
  if (sec > 0) { if (recording) stopRec(); startRec(); recStopAt = millis() + (unsigned long)sec * 1000; }
  else toggleRec();
}
static void expWrite(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(0x20); Wire.write(reg); Wire.write(val); Wire.endTransmission();
}
static void expanderReset() {
  Wire.beginTransmission(0x20);
  if (Wire.endTransmission() != 0) { Serial.println("[atom] no XCA9554 (0x20)"); return; }
  expWrite(0x03, 0xF8);
  expWrite(0x01, 0x00); delay(20);
  expWrite(0x01, 0x07); delay(50);
  Serial.println("[atom] expander reset done");
}
static void i2cScan() {
  Serial.print("[atom] i2c:");
  for (uint8_t a = 8; a < 0x78; a++) { Wire.beginTransmission(a); if (Wire.endTransmission() == 0) Serial.printf(" 0x%02X", a); }
  Serial.println();
}
static void touchProbe() {
  uint8_t cand[2] = { 0x15, 0x38 };
  for (int i = 0; i < 2; i++) { Wire.beginTransmission(cand[i]); if (Wire.endTransmission() == 0) { touchAddr = cand[i]; break; } }
  Serial.printf("[atom] touch addr: 0x%02X\n", touchAddr);
}
// CST816 needs its interrupt/report mode register (0xFA) written once after the
// expander reset. Without it the chip ACKs on I2C but never populates its touch
// registers. Mirrors Waveshare Arduino_CST816x begin() (0xFA=0x10 then 0x40).
static void touchWr(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(touchAddr); Wire.write(reg); Wire.write(val); Wire.endTransmission();
}
static void touchInit() {
  if (!touchAddr) { Serial.println("[atom] touchInit skipped (no addr)"); return; }
  touchWr(0xFA, 0x10); delay(20);
  touchWr(0xFA, 0x40); delay(20);
  uint8_t id = 0;
  Wire.beginTransmission(touchAddr); Wire.write((uint8_t)0xA7);
  if (Wire.endTransmission(false) == 0 && Wire.requestFrom((int)touchAddr, 1) == 1) id = Wire.read();
  Serial.printf("[atom] touchInit done (reg 0xFA set), chipID=0x%02X\n", id);
}
// ---- touch gestures (CST816): tap / double-tap / long-press / 4-way swipe ----
// Classified from the finger track (regs 0x01..0x06). Each gesture drives a local
// effect where it makes sense on-device and emits "@@GESTURE <name>" so the host
// can map it to a Nudge action (prev/next/snooze/acknowledge live in the service).
static bool touchDown = false;
static unsigned long touchT0 = 0;
static int tx0 = 0, ty0 = 0, txl = 0, tyl = 0, tmax = 0;
static bool longFired = false;
static unsigned long pendingTapAt = 0, lastTapAt = 0;
static bool dimmed = false;
static const int G_MOVE_TAP = 28;     // px: stay within this for a tap / long-press
static const int G_SWIPE    = 55;     // px: travel at least this for a swipe
static const unsigned long G_LONG_MS = 650, G_DOUBLE_MS = 300;

static void onGesture(const char *name) { if (!recording && !streaming) out->printf("@@GESTURE %s\n", name); }
static void wakeIfDimmed() {
  if (!dimmed) return;
  dimmed = false; gfx->setBrightness(255); setState(IDX_IDLE); if (!recording && !streaming) out->println("@@STATE wake");
}
static void ackBlink() { if (blinkStage == 0) { blinkStage = 1; blinkT0 = millis(); } }
static void eyeGlance(int dx, int dy) { gazeTx = dx * 42; gazeTy = dy * 30; nextGazeAt = millis() + 750; ackBlink(); }

static void fireTap() {
  if (dimmed) { onGesture("tap"); wakeIfDimmed(); return; }   // a touch on a dimmed screen just wakes it
  onGesture("tap");
  toggleRec();
}
static void fireDoubleTap() {
  if (dimmed) { wakeIfDimmed(); return; }
  onGesture("double-tap");
  micMuted = !micMuted;
  if (!recording) Serial.printf("[atom] mic %s\n", micMuted ? "muted" : "live");
  ackBlink();
}
static void fireLongPress() {
  if (dimmed) { wakeIfDimmed(); return; }
  onGesture("long-press");
  if (recording) stopRec();                 // long-press = stop capture
  ackBlink();
}
static void fireSwipe(int dx, int dy) {
  if (dimmed) { wakeIfDimmed(); return; }   // wake on any swipe too
  if (dx < 0)      { onGesture("swipe-left");  eyeGlance(-1, 0); }
  else if (dx > 0) { onGesture("swipe-right"); eyeGlance(1, 0); }
  else if (dy < 0) { onGesture("swipe-up");    eyeGlance(0, -1); }
  else             { onGesture("swipe-down"); dimmed = true; gfx->setBrightness(18); if (!recording && !streaming) out->println("@@STATE sleep"); }
}

static void pollTouch() {
  if (!touchAddr) return;
  Wire.beginTransmission(touchAddr); Wire.write((uint8_t)0x01);
  if (Wire.endTransmission(false) != 0) return;
  if (Wire.requestFrom((int)touchAddr, 6) != 6) return;
  Wire.read();                               // 0x01 gesture id (we classify ourselves)
  uint8_t fn = Wire.read();                  // 0x02 finger count
  uint8_t xh = Wire.read(), xl = Wire.read(), yh = Wire.read(), yl = Wire.read();
  int x = ((xh & 0x0F) << 8) | xl;
  int y = ((yh & 0x0F) << 8) | yl;
  bool down = (fn & 0x0F) > 0;
  unsigned long now = millis();

  if (down) {
    if (!touchDown) { touchDown = true; touchT0 = now; tx0 = txl = x; ty0 = tyl = y; tmax = 0; longFired = false; }
    else {
      txl = x; tyl = y;
      int mv = abs(x - tx0); if (abs(y - ty0) > mv) mv = abs(y - ty0);
      if (mv > tmax) tmax = mv;
      if (!longFired && (now - touchT0) >= G_LONG_MS && tmax < G_MOVE_TAP) { longFired = true; fireLongPress(); }
    }
  } else if (touchDown) {
    touchDown = false;
    int dx = txl - tx0, dy = tyl - ty0, adx = abs(dx), ady = abs(dy);
    if (longFired) { /* long-press already fired */ }
    else if (adx >= G_SWIPE || ady >= G_SWIPE) {
      if (adx > ady) fireSwipe(dx > 0 ? 1 : -1, 0);
      else           fireSwipe(0, dy > 0 ? 1 : -1);
    } else if ((now - touchT0) < G_LONG_MS && tmax < G_MOVE_TAP) {
      if (pendingTapAt && (now - lastTapAt) < G_DOUBLE_MS) { pendingTapAt = 0; fireDoubleTap(); }
      else { pendingTapAt = now + G_DOUBLE_MS; lastTapAt = now; }
    }
  }
  if (pendingTapAt && now >= pendingTapAt) { pendingTapAt = 0; fireTap(); }
}

// ---- IMU (QMI8658 @ 0x6B): shake, face-down (DND mute), pick-up, tilt-lean ----
static bool imuOk = false;
static float accPrevMag = 1.0f;
static unsigned long nextImuAt = 0, lastAccPrint = 0, shakeCoolAt = 0, pickupCoolAt = 0;
static void qmiWr(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(0x6B); Wire.write(reg); Wire.write(val); Wire.endTransmission();
}
static bool qmiRd(uint8_t reg, uint8_t *buf, int n) {
  Wire.beginTransmission(0x6B); Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(0x6B, n) != n) return false;
  for (int i = 0; i < n; i++) buf[i] = Wire.read();
  return true;
}
static void imuInit() {
  uint8_t who = 0;
  if (!qmiRd(0x00, &who, 1) || who != 0x05) { Serial.printf("[atom] QMI8658 not found (who=0x%02X)\n", who); return; }
  qmiWr(0x60, 0xB0); delay(15);      // soft reset
  qmiWr(0x02, 0x40);                 // CTRL1: address auto-increment on reads
  qmiWr(0x03, 0x13);                 // CTRL2: accel +/-4g, ODR 1000 Hz
  qmiWr(0x06, 0x01);                 // CTRL5: accel low-pass filter on (mode 0)
  qmiWr(0x08, 0x01);                 // CTRL7: enable accelerometer
  imuOk = true;
  Serial.println("[atom] QMI8658 accel ready");
}
static void pollImu(unsigned long now) {
  if (!imuOk || now < nextImuAt) return;
  nextImuAt = now + 60;
  uint8_t b[6];
  if (!qmiRd(0x35, b, 6)) return;
  float ax = (int16_t)(b[1] << 8 | b[0]) / 8192.0f;   // g (+/-4g full scale)
  float ay = (int16_t)(b[3] << 8 | b[2]) / 8192.0f;
  float az = (int16_t)(b[5] << 8 | b[4]) / 8192.0f;
  float mag = sqrtf(ax * ax + ay * ay + az * az);
  float jerk = fabsf(mag - accPrevMag); accPrevMag = mag;

  if (accDbg && now - lastAccPrint > 300) { lastAccPrint = now; out->printf("@@ACC %.2f %.2f %.2f\n", ax, ay, az); }

  // tilt-lean: rolling the device tips gravity onto the Y axis; ease the eyes across.
  // (At rest gravity sits on X, so leaning must track ay, not ax, or the eyes pin to one side.)
  float tgx = -ay * 34.0f; if (tgx > 26) tgx = 26; if (tgx < -26) tgx = -26;
  tiltGx += (tgx - tiltGx) * 0.15f;
  tiltGy += (0.0f - tiltGy) * 0.15f;

  // shake -> dismiss
  if (jerk > 0.5f && now > shakeCoolAt) { shakeCoolAt = now + 1000; shakeEnv = 1.0f; ackBlink(); out->println("@@GESTURE shake"); }

  // face-down -> DND / mute. Only re-evaluate when fairly still so a shake (which
  // swings az wildly) can't flap DND; hysteresis keeps it from chattering at the edge.
  if (jerk < 0.15f) {
    if (!faceDown && az < -0.85f) { faceDown = true; out->println("@@IMU face-down"); Serial.println("[atom] DND: mic muted"); }
    else if (faceDown && az > -0.55f) { faceDown = false; out->println("@@IMU face-up"); }
  }

  // pick-up -> wake a dimmed screen
  if (dimmed && jerk > 0.22f && now > pickupCoolAt) { pickupCoolAt = now + 1500; out->println("@@IMU pick-up"); wakeIfDimmed(); }
}

void setup() {
  Serial.begin(115200);
  Serial.setTxTimeoutMs(0);   // never block the loop when no USB host is reading the port
  delay(300);
  Serial.println();
  Serial.println("[atom] Stage B (optimised) booting");
  Serial.printf("[atom] PSRAM total=%u free=%u\n", (unsigned)ESP.getPsramSize(), (unsigned)ESP.getFreePsram());

  Wire.begin(IIC_SDA, IIC_SCL);
  expanderReset();
  if (!gfx->begin()) Serial.println("[atom] gfx->begin() FAILED");
  else Serial.println("[atom] gfx->begin(default speed) ok");
  gfx->setBrightness(255);
  gfx->fillScreen(RGB565_BLACK);

  FBW = (int)(2 * FACE_HW) + 3; FBH = (int)(2 * FACE_HH) + 3;
  ABS_ = (int)(2 * AURA_R) + 1;
  fb       = (uint16_t *)ps_malloc((size_t)W * H * 2);
  bgCache  = (uint16_t *)ps_malloc((size_t)W * H * 2);
  faceCov  = (uint8_t  *)ps_malloc((size_t)FBW * FBH);
  faceBase = (uint16_t *)ps_malloc((size_t)FBW * FBH * 2);
  auraA    = (uint8_t  *)ps_malloc((size_t)ABS_ * ABS_);
  if (!fb || !bgCache || !faceCov || !faceBase || !auraA) {
    Serial.println("[atom] FATAL: PSRAM allocation failed"); return;
  }
  Serial.println("[atom] buffers allocated; precomputing...");
  buildFaceMap();
  buildAura();

  randomSeed(esp_random());
  setState(IDX_IDLE);

  unsigned long now = millis();
  nextBlinkAt = now + rnd(1500, 3500);
  nextGazeAt  = now + rnd(2500, 6000);
  nextAutoAt  = now + 2500;
  lastFrame = fpsT0 = now;
  audioInit();
  buildKnock();
  i2cScan();
  touchProbe();
  touchInit();
  imuInit();
  xTaskCreatePinnedToCore(captureTask, "cap", 4096, nullptr, 1, nullptr, 0);
  Serial.println("[atom] setup done");
  printStates();
  Serial.println("[atom] control: 'state <name>' | 'demo on|off' | 'list' | 'ping' | 'ip' | 'rec [n]'");
}

void loop() {
  if (!fb) { Serial.println("[atom] no framebuffer"); delay(2000); return; }
  unsigned long now = millis();
  float dt = (now - lastFrame) / 1000.0f; if (dt > 0.1f) dt = 0.1f; lastFrame = now;

  pollSerial();
  pollNet();
  wifiTick(now);
  pollTouch();
  if (!recording && !streaming) pollImu(now);
  if ((recording || streaming) && out == (Stream*)&netClient && !netClient.connected()) stopRec();  // WiFi client dropped mid-record
  if (recording && recStopAt && now >= recStopAt) stopRec();
  updateBlink(now); updateGaze(now); updateAuto(now); updateAnim(dt);
  unsigned long r0 = micros(); renderFrame(); accR += micros() - r0;
  unsigned long p0 = micros();
  if (fullDirty) gfx->draw16bitRGBBitmap(0, 0, fb, W, H);
  else if (curEyb1 > curEyb0) gfx->draw16bitRGBBitmap(0, curEyb0, &fb[curEyb0 * W], W, curEyb1 - curEyb0);
  accP += micros() - p0;

  frames++;
  if (now - fpsT0 >= 2000 && (recording || streaming)) { frames = 0; accR = 0; accP = 0; fpsT0 = now; }
  else if (now - fpsT0 >= 2000) {
    int f = frames ? frames : 1;
    Serial.printf("[atom] %s ~%d fps  render=%luus push=%luus\n", EXPR[curState].name, frames / 2, accR / f, accP / f);
    frames = 0; accR = 0; accP = 0; fpsT0 = now;
  }
  long spare = 30 - (long)(millis() - now);
  if (spare > 0) delay(spare);
}
