// ---------------------------------------------------------------
//  whales in the sea of clouds
//
//  The sea of clouds really is a sea: whales swim in it, their backs
//  breaking the cloud tops like waves. A great blue whale, a rotund black
//  right whale crusted with pale callosities with her calf at her side, a
//  humpback (now and then she bursts out of the clouds belly up, flippers
//  spread, and falls back on her back in a plume of cloud spray), a pale sperm whale that dives
//  deep and comes back up, a mottled grey whale with a knuckled back, and a
//  small, quick minke whale with white bands on its flippers.
//
//  Drag horizontally to look at them from another side.
// ---------------------------------------------------------------

// ---- Settings -------------------------------------------------
#define HOUR            17.3  // time of day (6 = sunrise, 12 = noon, 18 = sunset)
#define DAY_CYCLE       0.0   // hours that pass per minute (0 = the time stays put)
#define MARCH_STEPS     150   // raymarch steps through the clouds; lower to ~110 if slow
#define STROKE_SECONDS  6.0   // one beat of the flukes at cruising speed (each whale varies)
#define FLUKE_AMP       0.52  // how far the tails swing up and down
#define LOOP_SECONDS    75.0  // time for a whale to swim once around its loop
#define SPEED_CHANGE    0.45  // how much they speed up and glide (0 = steady)
#define WHALE_SHADOWS   1.0   // shadows of the whales on the clouds (0 = none)
#define LEAP_HEIGHT     2.2   // how high the humpback leaps (once a lap, close by)
#define LEAP_AIR        2.5   // seconds in the air
const float uCoverage = 0.62; // amount of puffs rising above the cloud sea
const float uSpeed    = 0.30; // how fast the cloud sea drifts past
// ----------------------------------------------------------------

// Loops start at ZERO (always 0, but unknown to the compiler) so they are not
// unrolled, and the scene is evaluated from as few call sites as possible.
#define ZERO min(iFrame, 0)

#define PI  3.14159265
#define TAU 6.28318531

// Values that the p5.js cloud sea passed in from JavaScript; set by setupScene()
#define uRes iResolution.xy
float uTime;
vec3  uSunDir;
vec3  uSunDiscCol;
vec3  uMoonDir;
float uMoonVis;
float uWarm;       // warmth of the horizon on the sun's side
float uStars;
float uExposure;
vec3  sunDir;      // the light on the clouds and whales (the sun by day, the moon by night)
vec3  sunCol;
vec3  skyZenith;
vec3  skyHorizon;

#define CLOUD_BOT   0.0
#define CLOUD_TOP   5.6
#define OCEAN_Y   -14.0
#define MAX_DIST  170.0
#define EXTINCTION  3.2
#define SEA_Y       2.85  // the level of the cloud sea the whales swim in
#define PUFF_LIFT   1.1   // how far the heaped puffs rise above it

// every whale is modelled at the same size (local space: x forward, snout at
// +HALF_L) and then scaled; the species changes the proportions
#define BODY_L  6.0
#define HALF_L  3.0
#define BODY_R  0.46
#define NUM_WHALES 7

#define BLUE  0
#define FIN   1
#define SPERM 2
#define HUMP  3
#define SHARK 4
#define AURORA 5
#define RIGHT 6
#define GRAY  7
#define MINKE 8

// blue whale
const vec3 BLUE_BACK   = vec3(0.120, 0.250, 0.480);
const vec3 BLUE_BELLY  = vec3(0.520, 0.620, 0.720);
// fin whale
const vec3 FIN_BACK    = vec3(0.090, 0.130, 0.220);
const vec3 FIN_BELLY   = vec3(0.780, 0.820, 0.860);
// right whale: black all over, pale crusts (callosities) on the head
const vec3 RIGHT_SKIN   = vec3(0.030, 0.032, 0.040);
const vec3 RIGHT_CALLUS = vec3(0.780, 0.760, 0.700);
// grey whale: mottled grey, pale scars and clumps of barnacles
const vec3 GRAY_SKIN    = vec3(0.200, 0.210, 0.225);
const vec3 GRAY_PALE    = vec3(0.560, 0.570, 0.580);
const vec3 BARNACLE     = vec3(0.800, 0.740, 0.640);
// minke whale: dark back, white belly, a white band on each flipper
const vec3 MINKE_BACK   = vec3(0.090, 0.100, 0.120);
const vec3 MINKE_BELLY  = vec3(0.820, 0.830, 0.850);
// sperm whale
const vec3 SPERM_SKIN  = vec3(0.600, 0.620, 0.660);  // light grey, almost white
const vec3 SPERM_PALE  = vec3(0.860, 0.870, 0.890);
// humpback whale
const vec3 HUMP_BACK   = vec3(0.050, 0.060, 0.090);
const vec3 HUMP_BELLY  = vec3(0.780, 0.800, 0.830);
// whale shark
const vec3 SHARK_BACK  = vec3(0.080, 0.150, 0.260);
const vec3 SHARK_BELLY = vec3(0.800, 0.820, 0.850);
const vec3 SHARK_SPOT  = vec3(0.780, 0.820, 0.860);

// the whales, filled in once per pixel
vec3  wPos[NUM_WHALES];
vec3  wDir[NUM_WHALES];
float wYaw[NUM_WHALES];
float wPitch[NUM_WHALES];
float wRoll[NUM_WHALES];
float wAmp[NUM_WHALES];
float wPhase[NUM_WHALES];
float wScale[NUM_WHALES];
int   wKind[NUM_WHALES];

// the cloud sea drifts along FLOW (the clouds move, the whales stay put)
vec3 FLOW;
// cloud spray thrown up by the leaps: where (in the clouds' frame), how long ago, how big
vec3  sPos[4];
float sAge[4];
float sSize[4];
float sSeed[4];
int   nSpray;      // how many of them are live (packed at the front)

// the whale being evaluated
float gT;
float gPhase;
float gAmp;
int   gKind;

// ---- noise ----------------------------------------------------
float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i + vec3(0,0,0)), hash13(i + vec3(1,0,0)), f.x),
        mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
        mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}

float noise2(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1,0)), f.x),
             mix(hash12(i + vec2(0,1)), hash12(i + vec2(1,1)), f.x), f.y);
}

const mat3 ROT = mat3( 0.00,  0.80,  0.60,
                      -0.80,  0.36, -0.48,
                      -0.60, -0.48,  0.64);
const mat2 ROT2 = mat2(0.80, 0.60, -0.60, 0.80);

float fbm3(vec3 p, int oct) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= oct) break;
    s += a * noise3(p);
    w += a;
    p = ROT * p * 2.03;
    a *= 0.5;
  }
  return s / w;
}

float fbm2(vec2 p, int oct) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= oct) break;
    s += a * noise2(p);
    w += a;
    p = ROT2 * p * 2.07;
    a *= 0.5;
  }
  return s / w;
}

// ---- Cloud shapes ---------------------------------------------
// Clouds are built from puffs:
// large, medium and small ellipsoids scattered per cell and smoothly blended.
// Where puffs gather is decided by a large-scale clustering field.

vec4 hash42(vec2 p) {
  vec4 p4 = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}

// Cluster density (0 = sparse puffs / 1 = puffs merge into big masses)
float coverage(vec2 xz, int oct) {
  float c = fbm2(xz * 0.03 + vec2(13.1, 7.7), oct);
  return clamp((c - 0.5) * 2.6 + (uCoverage - 0.5) * 1.6 + 0.5, 0.0, 1.0);
}

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

// One layer of puffs; returns the approximate distance to the cloud surface
float puffLayer(vec3 p, float cell, float seed, float prob,
                vec2 rxR, vec2 ryR, vec2 cyR, float k) {
  // only the 2 x 2 nearest cells: the deck underneath hides any puff cut short,
  // and it is less than half the work of 3 x 3
  vec2 id = floor(p.xz / cell - 0.5);
  float d = 1e3;
  for (int j = 0; j <= 1; j++) {
    for (int i = 0; i <= 1; i++) {
      vec2 cid = id + vec2(float(i), float(j));
      vec4 h = hash42(cid + seed);
      // in thin areas, puffs shrink rather than vanish
      float s = smoothstep(h.w - 0.12, h.w + 0.12, prob);
      if (s <= 0.0) continue;
      vec2 cxz = (cid + 0.2 + 0.6 * h.xy) * cell;
      float h2 = fract(h.z * 7.13 + h.x * 3.1);
      float h3 = fract(h.y * 5.31 + h.w * 2.7);
      float sz = 0.35 + 0.65 * s;
      float rx = mix(rxR.x, rxR.y, h.z) * cell * sz;
      float ry = mix(ryR.x, ryR.y, h2) * sz;
      float cy = mix(cyR.x, cyR.y, h3 * h3);
      vec3 q = p - vec3(cxz.x, cy, cxz.y);
      // flat bottom, puffy top
      float ryy = q.y > 0.0 ? ry : ry * 0.45;
      q /= vec3(rx, ryy, rx);
      float e = (length(q) - 1.0) * min(rx, ryy);
      d = smin(d, e, k);
    }
  }
  return d;
}

// Distance field of all puffs; lod = true includes the small ones
float cloudSDF(vec3 p, float cov, bool lod) {
  // a deck underneath closes the gaps, so the clouds become one sea,
  // rolling in long slow swells
  float swell = 0.45 * (fbm2(p.xz * 0.12 + vec2(uTime * 0.02, 0.0), 2) - 0.5)
              + 0.12 * sin(p.x * 0.35 + p.z * 0.2 + uTime * 0.3);
  float deck = p.y - SEA_Y - swell;
  // deep inside the sea the cloud is solid anyway: skip the puffs (saves a lot)
  if (deck < -1.2) return deck;
  float pBig = smoothstep(0.45, 0.9, cov) * 0.85;   // big masses only where dense
  float pMid = 0.18 + 0.75 * cov;
  float pSml = 0.32 + 0.6 * cov;                     // a few small puffs everywhere
  vec3 p0 = p;
  p.y -= PUFF_LIFT;                                  // the puffs heap up on top of the sea
  float d = puffLayer(p, 11.0, 1.7, pBig, vec2(0.40, 0.65), vec2(1.6, 2.7), vec2(0.6, 1.0), 2.4);
  d = smin(d, puffLayer(p, 4.6, 7.3, pMid, vec2(0.36, 0.60), vec2(0.9, 1.6), vec2(0.4, 1.3), 1.2), 1.2);
  if (lod) {
    d = smin(d, puffLayer(p, 2.3, 3.9, pSml, vec2(0.30, 0.52), vec2(0.45, 0.85), vec2(0.35, 1.9), 0.5), 0.5);
  }
  d = smin(d, deck, 0.6);
  // spray from the leaps: a column that shoots up and collapses, a crown that
  // spreads outward, and clumps flung out on falling arcs, all torn up by noise
  // and different every time
  for (int j = ZERO; j < nSpray; j++) {
    float age = sAge[j];
    float sz = sSize[j];
    vec3 q = p0 - vec3(sPos[j].x, SEA_Y - 0.25, sPos[j].z);
    if (length(q.xz) > sz * 4.5 || q.y > sz * 3.5) continue;   // too far to matter
    float seed = sSeed[j];
    float g = 3.0 * sz;                                         // gravity, scaled to the splash
    float fade = 1.0 - smoothstep(1.6, 4.5, age);
    // the column
    float v0 = 3.0 * sz;
    float top = max(v0 * age - 0.5 * g * age * age, 0.0);
    float rc = sz * (0.18 + 0.22 * age) * fade;
    float ds = length(vec3(q.x, q.y - clamp(q.y, 0.0, top), q.z)) - rc;
    // the crown: a ring that runs outward, its rim lifted and then sinking back
    float ang = atan(q.z, q.x);
    float R = sz * (0.35 + 1.2 * (1.0 - exp(-1.8 * age))) * (1.0 + 0.18 * sin(ang * 5.0 + seed * 7.0) + 0.10 * sin(ang * 11.0 + seed * 3.0));
    float yR = sz * 1.3 * age * exp(-1.3 * age);
    float rt = sz * (0.10 + 0.15 * age) * fade;
    ds = smin(ds, length(vec2(length(q.xz) - R, q.y - yR)) - rt, 0.3 * sz);
    // clumps flung out
    for (int k = ZERO; k < 7; k++) {
      float h1 = fract(sin(seed * 12.9 + float(k) * 78.2) * 43758.5);
      float h2 = fract(sin(seed * 39.3 + float(k) * 11.7) * 24634.6);
      float a = seed * 6.283 + float(k) * 0.898 + h1 * 0.6;
      float vh = sz * (0.7 + 0.9 * h2), vv = sz * (1.8 + 1.2 * h1);
      vec3 c = vec3(cos(a) * vh * age, vv * age - 0.5 * g * age * age, sin(a) * vh * age);
      if (c.y < -0.3 * sz) continue;                          // fallen back in
      ds = smin(ds, length(q - c) - sz * (0.13 + 0.12 * age) * fade, 0.15 * sz);
    }
    // tear the edges
    ds += (noise3(p0 * (3.2 / sz) + vec3(seed * 17.0, -age * 2.0, 0.0)) - 0.5) * 0.45 * sz;
    d = smin(d, ds - 0.22 * sz * fade, 0.4 * sz);              // a dense core, so it reads as spray, not mist
  }
  return d;
}

#define NOISE_AMP 0.55

// Distance field to density: noise ripples the surface and carves rounded bumps into the edges
float densityFromSDF(vec3 p, float sdf, bool detail) {
  float y01 = (p.y - CLOUD_BOT) / (CLOUD_TOP - CLOUD_BOT);
  if (y01 < 0.0 || y01 > 1.0) return 0.0;
  // so far inside that the noise cannot thin it: full density, no noise needed
  if (sdf < -1.2) return smoothstep(0.0, 0.08, y01);
  vec3 drift = vec3(uTime * 0.02, -uTime * 0.03, 0.0);
  float n = fbm3(p * 0.34 + drift, detail ? 3 : 2);
  float d = -sdf + (n - 0.5) * 2.0 * NOISE_AMP;
  if (d <= 0.0) return 0.0;
  if (detail) {
    float dn = fbm3(p * 0.95 + vec3(0.0, uTime * 0.05, uTime * 0.03), 2);
    float bl = 1.0 - abs(dn * 2.0 - 1.0);
    d -= (1.0 - bl) * 0.38 * (1.0 - smoothstep(0.0, 0.55, d));
    if (d <= 0.0) return 0.0;
  }
  d *= smoothstep(0.0, 0.08, y01);
  return clamp(d * 1.7, 0.0, 1.0);
}

float hg(float c, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * 3.14159 * pow(1.0 + g2 - 2.0 * g * c, 1.5));
}

// Optical depth toward the light until leaving the cloud layer
float lightMarch(vec3 p, float cov) {
  float od = 0.0;
  float stepL = 0.22;
  for (int i = ZERO; i < 2; i++) {
    p += sunDir * stepL;
    if (p.y > CLOUD_TOP || p.y < CLOUD_BOT) break;
    float s = cloudSDF(p, cov, false);
    if (s < NOISE_AMP) od += densityFromSDF(p, s, false) * stepL;
    stepL *= 3.2;
  }
  return od;
}

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float sdTri(vec2 p, vec2 a, vec2 b, vec2 c) {
    vec2 e0 = b - a, e1 = c - b, e2 = a - c;
    vec2 v0 = p - a, v1 = p - b, v2 = p - c;
    vec2 pq0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
    vec2 pq1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
    vec2 pq2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
    float s = sign(e0.x * e2.y - e0.y * e2.x);
    vec2 d = min(min(vec2(dot(pq0, pq0), s * (v0.x * e0.y - v0.y * e0.x)),
                     vec2(dot(pq1, pq1), s * (v1.x * e1.y - v1.y * e1.x))),
                     vec2(dot(pq2, pq2), s * (v2.x * e2.y - v2.y * e2.x)));
    return -sqrt(d.x) * sign(d.y);
}

float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
    vec3 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h) - r;
}

// ---- Time of day (done in JavaScript in the p5.js version) -----
// smoothstep that also works when a > b
float sstep(float a, float b, float x) {
  float t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
vec3 dirFrom(float az, float el) {
  return vec3(cos(el) * sin(az), sin(el), cos(el) * cos(az));
}

// sky colours (linear): 0 night / 1 twilight / 2 golden hour / 3 day / 4 dusk
void skyKey(int k, out vec3 z, out vec3 h) {
  if (k == 0)      { z = vec3(0.003, 0.007, 0.022); h = vec3(0.012, 0.020, 0.045); }
  else if (k == 1) { z = vec3(0.030, 0.060, 0.180); h = vec3(0.450, 0.320, 0.360); }
  else if (k == 2) { z = vec3(0.090, 0.190, 0.460); h = vec3(0.980, 0.640, 0.420); }
  else if (k == 3) { z = vec3(0.110, 0.280, 0.700); h = vec3(0.660, 0.800, 0.960); }
  else             { z = vec3(0.050, 0.060, 0.220); h = vec3(0.800, 0.300, 0.220); }
}

// the sky through the day: hour of each key and which colours it uses
void skyAt(float hr, out vec3 z, out vec3 h) {
  float H[11];
  H[0] = 0.0; H[1] = 4.6; H[2] = 5.4; H[3] = 6.3; H[4] = 8.3; H[5] = 16.2;
  H[6] = 17.7; H[7] = 18.4; H[8] = 19.3; H[9] = 20.4; H[10] = 24.0;
  int K[11];
  K[0] = 0; K[1] = 0; K[2] = 1; K[3] = 2; K[4] = 3; K[5] = 3;
  K[6] = 2; K[7] = 4; K[8] = 1; K[9] = 0; K[10] = 0;
  skyKey(0, z, h);
  for (int i = ZERO; i < 10; i++) {
    if (hr >= H[i] && hr <= H[i + 1]) {
      float t = sstep(0.0, 1.0, (hr - H[i]) / (H[i + 1] - H[i]));
      vec3 z0, h0, z1, h1;
      skyKey(K[i], z0, h0);
      skyKey(K[i + 1], z1, h1);
      z = mix(z0, z1, t);
      h = mix(h0, h1, t);
    }
  }
}

void setupScene() {
  uTime = iTime;
  float hr = mod(HOUR + iTime / 60.0 * DAY_CYCLE, 24.0);

  // the sun rises at 6 and sets at 18; the moon takes a low arc through the night
  float sunEl = 1.2 * sin((hr - 6.0) / 12.0 * PI);
  float sunAz = (hr - 12.0) / 6.0 * 0.55;
  float hn = hr < 12.0 ? hr + 24.0 : hr;
  float moonEl = 0.32 * sin((hn - 18.0) / 12.0 * PI);
  float moonAz = (hn - 24.0) / 6.0 * 0.6;

  float dayK = sstep(0.02, 0.75, sunEl);
  float nightK = 1.0 - sstep(-0.3, 0.0, sunEl);

  // the lower the sun, the redder its light
  vec3 sc = mix(vec3(1.0, 0.55, 0.26), vec3(1.0, 0.94, 0.86), sstep(0.0, 0.55, sunEl));
  float sunI = sstep(-0.12, 0.04, sunEl) * (3.0 + 0.6 * dayK);
  sc *= sunI;
  float moonI = sstep(-0.02, 0.12, moonEl) * nightK * 0.55;

  uSunDir = dirFrom(sunAz, sunEl);
  uMoonDir = dirFrom(moonAz, moonEl);
  // the brighter of the two lights the scene
  bool useSun = sunI * 0.25 >= moonI;
  sunDir = useSun ? uSunDir : uMoonDir;
  sunCol = useSun ? sc : vec3(0.62, 0.70, 0.90) * moonI;
  uSunDiscCol = sc * sstep(-0.03, 0.01, sunEl);
  uMoonVis = sstep(-0.03, 0.02, moonEl) * (0.25 + 0.75 * nightK);
  skyAt(hr, skyZenith, skyHorizon);
  uWarm = (1.0 - dayK * 0.6) * (1.0 - nightK);
  uStars = sstep(-0.06, -0.3, sunEl);
  uExposure = 0.68 + (2.1 - 0.68) * nightK;
}

// ---- Sky ------------------------------------------------------
vec3 sky(vec3 rd) {
  float h = max(rd.y, 0.0);
  float sd = max(dot(rd, sunDir), 0.0);
  vec3 c = mix(skyHorizon, skyZenith, 1.0 - exp(-h * 6.5));
  // brighter, warmer horizon on the sun's side
  float sideK = pow(max(dot(normalize(vec3(rd.x, 0.0, rd.z) + 1e-5), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0), 3.0);
  c = mix(c, c * vec3(1.3, 1.05, 0.85), sideK * (1.0 - h) * uWarm);
  c += sunCol * (0.025 * pow(sd, 4.0) + 0.14 * pow(sd, 40.0) + 0.6 * pow(sd, 600.0));
  return c;
}

// thin cirrus high above
vec3 cirrus(vec3 rd, vec3 c) {
  if (rd.y <= 0.0) return c;
  vec2 uv = rd.xz / (rd.y + 0.08) * 1.6 + vec2(uTime * 0.01, uTime * 0.004);
  vec2 st = vec2(uv.x * 0.35, uv.y * 1.6);           // stretched sideways into streaks
  float n = fbm2(st + fbm2(uv * 0.7, 3) * 1.5, 5);
  float m = smoothstep(0.55, 0.8, n) * smoothstep(0.0, 0.12, rd.y);
  float sd = max(dot(rd, sunDir), 0.0);
  vec3 cc = skyHorizon * 0.9 + sunCol * (0.15 + 0.5 * pow(sd, 8.0));
  return mix(c, cc, m * 0.25);
}

vec3 sunDisc(vec3 rd) {
  float sd = dot(rd, uSunDir);
  return uSunDiscCol * smoothstep(0.99955, 0.99975, sd) * 14.0;
}

// the moon: a disc with faint maria, and a glow around it
vec3 moon(vec3 rd, vec3 c) {
  if (uMoonVis <= 0.0) return c;
  float md = dot(rd, uMoonDir);
  c += vec3(0.55, 0.65, 0.9) * (0.10 * pow(max(md, 0.0), 900.0) + 0.02 * pow(max(md, 0.0), 40.0)) * uMoonVis;
  float R = 0.024;
  if (md > cos(R * 1.1)) {
    vec3 mr = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
    vec3 mu = cross(uMoonDir, mr);
    vec2 lp = vec2(dot(rd, mr), dot(rd, mu)) / sin(R);
    float r2 = dot(lp, lp);
    float a = 1.0 - smoothstep(0.86, 1.0, sqrt(r2));
    float maria = fbm2(lp * 1.7 + vec2(3.1, 1.3), 4);
    float limb = sqrt(max(1.0 - r2, 0.0));
    vec3 ms = vec3(0.96, 0.94, 0.88) * (0.62 + 0.38 * smoothstep(0.38, 0.62, maria)) * (0.7 + 0.3 * limb);
    c = mix(c, ms * 1.6, a * uMoonVis);
  }
  return c;
}

// stars and a faint milky way
vec3 stars(vec3 rd) {
  if (uStars <= 0.0 || rd.y <= 0.0) return vec3(0.0);
  vec3 p = rd * 130.0;
  vec3 id = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash13(id);
  vec3 col = vec3(0.0);
  if (h > 0.991) {
    vec3 off = (vec3(hash13(id + 1.7), hash13(id + 3.1), hash13(id + 7.3)) - 0.5) * 0.5;
    float dd = length(f - off);
    float b = (h - 0.991) / 0.009;
    float tw = 0.65 + 0.35 * sin(uTime * (1.5 + h * 4.0) + h * 300.0);
    vec3 tint = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), hash13(id + 9.9));
    col = tint * exp(-dd * dd * 22.0) * (0.15 + b * b * 1.4) * tw;
  }
  float band = exp(-pow(dot(rd, normalize(vec3(0.55, 0.35, -0.75))) * 3.2, 2.0));
  col += vec3(0.05, 0.06, 0.09) * band * smoothstep(0.35, 0.75, fbm2(rd.xz / (rd.y + 0.3) * 3.0, 4));
  return col * uStars * smoothstep(0.0, 0.25, rd.y);
}

// haze near the horizon (where the distant cloud sea fades out)
vec3 hazeColor(vec3 rd) {
  vec3 hd = normalize(vec3(rd.x, 0.015, rd.z));
  vec3 c = sky(hd);
  float sd = max(dot(hd, sunDir), 0.0);
  // light on the far cloud tops
  c = mix(c, c * 0.85 + sunCol * 0.12, 0.5) + sunCol * 0.10 * pow(sd, 6.0);
  return c;
}

// ---- Ocean far below ------------------------------------------
vec3 ocean(vec3 ro, vec3 rd, float t) {
  vec3 p = ro + rd * t;

  // small ripples only, seen from so high up
  vec2 w = p.xz * 1.6;
  float e = 0.05;
  float h0 = fbm2(w + uTime * 0.25, 3);
  float hx = fbm2(w + vec2(e, 0.0) + uTime * 0.25, 3);
  float hz = fbm2(w + vec2(0.0, e) + uTime * 0.25, 3);
  vec3 n = normalize(vec3(-(hx - h0) / e * 0.06, 1.0, -(hz - h0) / e * 0.06));

  // shadow of the clouds above: how dense the layer is toward the sun
  vec3 pc = p + sunDir * ((CLOUD_BOT + 1.2 - p.y) / max(sunDir.y, 0.05));
  float shadow = 1.0 - 0.9 * smoothstep(0.15, 0.65, coverage(pc.xz, 3));
  // under the clouds the skylight is blocked too
  float skyOcc = 1.0 - 0.75 * smoothstep(0.1, 0.7, coverage(p.xz, 2));

  vec3 r = reflect(rd, n);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
  vec3 water = vec3(0.003, 0.03, 0.075) * (0.3 + 0.7 * shadow) * sunCol * 0.5
             + vec3(0.005, 0.04, 0.10) * skyOcc;
  vec3 refl = sky(r) * skyOcc * 0.7;
  vec3 col = mix(water, refl, fres);
  float spec = pow(max(dot(r, sunDir), 0.0), 180.0);
  col += sunCol * spec * 2.5 * shadow;

  // the air between the cloud base and the sea
  float depth = (CLOUD_BOT - OCEAN_Y) / max(-rd.y, 0.05);
  vec3 air = mix(skyZenith, skyHorizon, 0.25) * 0.35 * (0.4 + 0.6 * skyOcc);
  return mix(air, col, exp(-depth * 0.02));
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

// ---- the creatures --------------------------------------------
// u runs from the snout (0) to the tail root (1)

// the spine bends up and down for whales, side to side for the whale shark
float spineY(float u) {
    if (gKind == SHARK) return 0.02 * sin(gPhase * 0.5);
    return gAmp * pow(u, 2.6) * sin(gPhase - 3.0 * u) + 0.03 * sin(gPhase + 1.2);
}
float spineZ(float u) {
    if (gKind != SHARK) return 0.0;
    return 0.8 * gAmp * pow(u, 2.0) * sin(gPhase - 3.0 * u);
}

// half height (x) and half width (y) of the body at u
vec2 radii(float u) {
    float ry, rz;
    if (gKind == SPERM) {
        // a huge blunt box of a head, a third of the body
        float f = min(u / 0.07, 1.0);
        float front = pow(f * (2.0 - f), 0.35);
        float back = mix(1.0, 0.08, pow(smoothstep(0.40, 1.0, u), 0.75));
        float r = BODY_R * 1.05 * front * back + 0.002;
        ry = r * mix(1.18, 1.0, smoothstep(0.25, 0.42, u)) * mix(1.0, 1.4, smoothstep(0.70, 0.95, u));
        rz = r * mix(0.88, 1.0, smoothstep(0.25, 0.42, u)) * mix(1.0, 0.5, smoothstep(0.70, 0.95, u));
    } else if (gKind == SHARK) {
        // a broad, flat head and a thick body tapering to the tail
        float f = min(u / 0.10, 1.0);
        float front = pow(f * (2.0 - f), 0.5);
        float back = mix(1.0, 0.10, pow(smoothstep(0.35, 1.0, u), 0.9));
        float r = BODY_R * front * back + 0.002;
        ry = r * mix(0.62, 1.0, smoothstep(0.0, 0.35, u));
        rz = r * mix(1.25, 1.0, smoothstep(0.0, 0.40, u)) * mix(1.0, 0.85, smoothstep(0.70, 0.95, u));
    } else if (gKind == GRAY) {
        // a sturdy body behind a narrow, gently arched head
        float f = min(u / 0.22, 1.0);
        float front = pow(f * (2.0 - f), 0.62);
        float back = mix(1.0, 0.08, pow(smoothstep(0.45, 1.0, u), 0.8));
        float r = BODY_R * 1.08 * front * back + 0.002;
        ry = r * mix(0.85, 1.0, smoothstep(0.05, 0.30, u)) * mix(1.0, 1.4, smoothstep(0.70, 0.95, u));
        rz = r * mix(0.80, 1.0, smoothstep(0.05, 0.32, u)) * mix(1.0, 0.5, smoothstep(0.70, 0.95, u));
    } else if (gKind == RIGHT) {
        // a rotund barrel with a huge head, a quarter of its length
        float f = min(u / 0.26, 1.0);
        float front = pow(f * (2.0 - f), 0.55);
        float back = mix(1.0, 0.08, pow(smoothstep(0.50, 1.0, u), 0.75));
        float r = BODY_R * 1.28 * front * back + 0.002;
        ry = r * mix(1.0, 1.4, smoothstep(0.72, 0.95, u));
        rz = r * mix(0.80, 1.06, smoothstep(0.04, 0.35, u)) * mix(1.0, 0.5, smoothstep(0.72, 0.95, u));
    } else {
        // whales: long head and slender body (fin whale slimmer, humpback stockier,
        // the colourful one rounder and cuter)
        float fin = gKind == FIN ? 1.0 : 0.0;
        float hump = gKind == HUMP ? 1.0 : 0.0;
        float aur = gKind == AURORA ? 1.0 : 0.0;
        float mk = gKind == MINKE ? 1.0 : 0.0;     // minke: a sharp, pointed snout
        float f = min(u / (0.30 - 0.02 * fin - 0.04 * hump - 0.08 * aur - 0.03 * mk), 1.0);
        float front = pow(f * (2.0 - f), 0.75 + 0.15 * fin - 0.10 * hump - 0.20 * aur + 0.15 * mk);
        float back = mix(1.0, 0.07, pow(smoothstep(0.40 - 0.04 * hump - 0.05 * aur, 1.0, u), 0.8));
        float r = BODY_R * (1.0 - 0.14 * fin + 0.15 * hump + 0.06 * aur - 0.04 * mk) * front * back + 0.002;
        // flat, U-shaped head; the tail stock is tall and narrow
        ry = r * mix(0.78, 1.0, smoothstep(0.05, 0.35, u)) * mix(1.0, 1.5, smoothstep(0.68, 0.95, u));
        rz = r * mix(mix(mix(1.20, 1.05, fin), 0.80, mk), 1.0, smoothstep(0.08, 0.40, u)) * mix(1.0, 0.5, smoothstep(0.68, 0.95, u));
    }
    return vec2(ry, rz);
}

vec3 toLocal(vec3 p, int i) {
    vec3 q = p - wPos[i];
    q.xz = rot(wYaw[i]) * q.xz;
    q = vec3(-q.x, q.y, -q.z);          // they face world -x
    q.xy = rot(wPitch[i]) * q.xy;
    q.yz = rot(wRoll[i]) * q.yz;       // lean into the turns
    return q / wScale[i];
}

// one ring of the body: spine height, half height above and below, half width
vec4 ring(float u) {
    vec2 r = radii(u);
    float top = 1.0, bot = 1.0;
    if (gKind == SPERM) {
        // the hump and a row of knuckles along the back
        float knuckles = 0.05 * max(sin((u - 0.70) * 90.0), 0.0) * step(0.70, u) * step(u, 0.88);
        top = 1.0 + 0.20 * exp(-pow((u - 0.62) / 0.04, 2.0)) + knuckles;
    } else if (gKind == SHARK) {
        top = 1.0 + 0.05 * smoothstep(0.1, 0.4, u);       // a ridged back
    } else if (gKind == GRAY) {
        // no dorsal fin: a low hump, then a row of knuckles down to the tail
        float hd = 1.0 - smoothstep(0.10, 0.30, u);
        top = 1.0 - 0.18 * hd + 0.10 * exp(-pow((u - 0.62) / 0.03, 2.0))
            + 0.06 * max(sin((u - 0.66) * 85.0), 0.0) * step(0.66, u) * step(u, 0.88);
        bot = 1.0 + 0.10 * hd;
        float arch = 0.06 * pow(max(1.0 - u / 0.20, 0.0), 2.0);
        return vec4(spineY(u) - arch, r.x * top, r.x * bot, r.y);
    } else if (gKind == RIGHT) {
        // a narrow, arched upper jaw over great bowed lower lips; the snout bends down
        float hd = 1.0 - smoothstep(0.08, 0.30, u);
        top = 1.0 - 0.32 * hd;
        bot = 1.0 + 0.28 * hd * smoothstep(0.0, 0.10, u);
        float arch = 0.16 * pow(max(1.0 - u / 0.24, 0.0), 2.0);
        return vec4(spineY(u) - arch, r.x * top, r.x * bot, r.y);
    } else {
        float hd = 1.0 - smoothstep(0.15, 0.45, u);
        float soft = gKind == AURORA ? 0.4 : 1.0;
        top = 1.0 - 0.22 * hd * soft;    // flat top of the head
        bot = 1.0 + 0.12 * hd * soft;    // deep lower jaw
        if (gKind == HUMP) top += 0.10 * exp(-pow((u - 0.66) / 0.05, 2.0));   // the hump under the fin
    }
    return vec4(spineY(u), r.x * top, r.x * bot, r.y);
}

// distance to a smooth tube: an ellipse whose top and bottom halves can differ,
// squared off into a rounded box for the sperm whale's head
float tube(vec2 c, vec4 R, float u) {
    float ry = mix(R.z, R.y, smoothstep(-0.5, 0.5, c.x / (0.5 * (R.y + R.z))));
    vec2 e = abs(c / vec2(ry, R.w));
    float pn = gKind == SPERM ? mix(3.0, 2.0, smoothstep(0.22, 0.40, u)) : 2.0;
    float k = pow(pow(e.x, pn) + pow(e.y, pn), 1.0 / pn);
    return (k - 1.0) * min(ry, R.w);
}

// the body alone, without fins
float bodyDist(vec3 q) {
    float s = HALF_L - q.x;
    float u = s / BODY_L;
    float uc = clamp(u, 0.0, 1.0);
    vec4 R = ring(uc);
    vec2 c = vec2(q.y - R.x, q.z - spineZ(uc));
    float d = tube(c, R, uc);
    if (s < 0.0) d = length(vec3(s, c));
    if (u > 1.0) d = max(d, (u - 1.0) * BODY_L);
    return d;
}

// a thin triangular fin standing on the back at u
float dorsal(vec3 q, float uf, vec2 a, vec2 b, vec2 c) {
    vec4 R = ring(uf);
    vec2 fp = vec2(q.x - (HALF_L - uf * BODY_L), q.y - R.x - R.y * 0.85);
    float th = 0.028 * (1.0 - clamp(fp.y / max(c.y, 0.1), 0.0, 1.0)) + 0.006;
    return max(sdTri(fp, a, b, c), abs(q.z - spineZ(uf)) - th);
}

// a flat, tapering flipper on each side, set low on the flank behind the eye;
// knobs > 0 gives the humpback's bumpy leading edge
float flipper(vec3 q, float up, float len, float width, float taper, vec3 dir, float knobs) {
    vec4 R = ring(up);
    vec3 a = vec3(HALF_L - up * BODY_L, R.x - R.z * 0.50, R.w * 0.70);
    vec3 pa = vec3(q.x, q.y, abs(q.z - spineZ(up))) - a;
    dir = normalize(dir);
    float h = clamp(dot(pa, dir) / len, 0.0, 1.0);
    vec3 v = pa - dir * h * len;
    vec3 nf = normalize(cross(dir, vec3(1.0, 0.0, 0.0)));  // the flat side of the flipper
    float vn = dot(v, nf);
    float vo = length(v - nf * vn);
    float rw = width * (1.0 - taper * h) + 0.012;
    vec3 w = cross(nf, dir);                       // across the flipper, in its plane
    float lead = step(0.0, dot(v, w) * sign(w.x)); // the front edge
    rw += knobs * width * 0.20 * lead * (0.5 + 0.5 * sin(h * 44.0)) * smoothstep(0.08, 0.25, h);
    float rt = 0.035 * (1.0 - 0.60 * h) + 0.008;
    return (length(vec2(vo / rw, vn / rt)) - 1.0) * rt;
}

// a tail blade: b runs back from its root, 'across' along its span, 'thick' through it
float blade(float b, float across, float thick, float span, float sweep, float chord0,
            float notch, float serr) {
    float z = abs(across) / span;
    float le = sweep * span * pow(z, 1.4) - 0.03;
    float chord = chord0 * (1.0 - pow(min(z, 1.0), 1.5)) + 0.02;
    float te = le + chord - notch * (1.0 - smoothstep(0.0, 0.16, z)) - serr * abs(sin(z * 26.0));
    float d2 = max(max(le - b, b - te) * 0.8, abs(across) - span);
    float th = 0.05 * (1.0 - 0.8 * min(z, 1.0)) + 0.008;
    vec2 w = vec2(d2, abs(thick) - th);
    return length(max(w, 0.0)) + min(max(w.x, w.y), 0.0) - 0.014;
}

float creature(vec3 q) {
    int k = gKind;
    float d = bodyDist(q);
    float flap = sin(gPhase + 0.6);

    if (k == SPERM) {
        // narrow lower jaw tucked under the head
        vec2 r0 = radii(0.05), r1 = radii(0.30);
        vec3 a = vec3(HALF_L - 0.05 * BODY_L, spineY(0.05) - r0.x * 0.95, 0.0);
        vec3 b = vec3(HALF_L - 0.30 * BODY_L, spineY(0.30) - r1.x * 0.80, 0.0);
        d = smin(d, sdCapsule(q, a, b, 0.07), 0.10);
    }

    // dorsal fins: tiny on the blue whale, hooked on the fin whale, a stub on the
    // humpback's hump, two tall ones on the whale shark, none on the sperm and right whales
    int nd = (k == SPERM || k == RIGHT || k == GRAY) ? 0 : (k == SHARK ? 2 : 1);
    for (int j = ZERO; j < nd; j++) {
        float uf = 0.76;
        vec2 fa = vec2(0.24, -0.06), fb = vec2(-0.06, -0.06), fc = vec2(-0.12, 0.13);
        if (k == FIN)    { uf = 0.70; fa = vec2(0.30, -0.06); fc = vec2(-0.18, 0.22); }
        if (k == HUMP)   { uf = 0.67; fa = vec2(0.18, -0.06); fc = vec2(-0.08, 0.10); }
        if (k == AURORA) { uf = 0.72; fa = vec2(0.22, -0.06); fc = vec2(-0.14, 0.16); }
        if (k == MINKE)  { uf = 0.66; fa = vec2(0.26, -0.06); fc = vec2(-0.20, 0.24); }   // tall and hooked
        if (k == SHARK) {
            if (j == 0) { uf = 0.50; fa = vec2(0.36, -0.06); fb = vec2(-0.10, -0.06); fc = vec2(-0.24, 0.55); }
            else        { uf = 0.78; fa = vec2(0.12, -0.04); fb = vec2(-0.05, -0.04); fc = vec2(-0.09, 0.16); }
        }
        d = smin(d, dorsal(q, uf, fa, fb, fc), 0.06);
    }

    // flippers: long and slender, very long knobbly wings on the humpback, short paddles
    // on the sperm whale, broad paddles on the right whale, broad and level on the shark
    {
        float up = 0.31, len = 0.80, width = 0.10, taper = 0.75, knobs = 0.0;
        vec3 dir = vec3(-0.55, -0.50 + 0.30 * flap, 0.66);
        if (k == FIN)    len = 0.70;
        if (k == AURORA) { len = 0.95; width = 0.13; }
        if (k == SPERM)  { up = 0.34; len = 0.45; width = 0.14; taper = 0.5; }
        if (k == RIGHT)  { up = 0.33; len = 0.62; width = 0.24; taper = 0.35; }
        if (k == GRAY)   { up = 0.30; len = 0.72; width = 0.17; taper = 0.60; }
        if (k == MINKE)  { len = 0.62; }
        if (k == HUMP)   { up = 0.34; len = 1.90; width = 0.15; taper = 0.55; knobs = 1.0;
                           dir = vec3(-0.35, -0.22 + 0.45 * sin(gPhase * 0.5 + 0.6), 0.90); }
        if (k == SHARK)  { up = 0.30; len = 0.85; width = 0.17; taper = 0.7;
                           dir = vec3(-0.45, -0.28 + 0.05 * flap, 0.85); }
        d = smin(d, flipper(q, up, len, width, taper, dir, knobs), k == HUMP ? 0.10 : 0.08);
    }

    // tail: level flukes on the whales, an upright tail fin on the whale shark
    {
        float ur = 0.965;
        float b = -(q.x - (HALF_L - ur * BODY_L));
        float yy = q.y - spineY(ur), zz = q.z - spineZ(ur);
        float slope, across, span, sweep = 0.50, chord0 = 0.32, notch = 0.09, serr = 0.0;
        if (k == SHARK) {
            slope = (spineZ(1.0) - spineZ(0.9)) / (0.1 * BODY_L);
            across = yy;
            yy = zz;                     // the blade swings side to side
            span = across > 0.0 ? 0.95 : 0.55;
            sweep = 0.55; chord0 = 0.30; notch = 0.0;
        } else {
            slope = (spineY(1.0) - spineY(0.9)) / (0.1 * BODY_L);
            across = q.z;
            span = k == SPERM ? 0.95 : (k == FIN ? 0.75 : (k == HUMP ? 1.05 : (k == AURORA ? 0.95 : 0.85)));
            if (k == SPERM) { sweep = 0.40; chord0 = 0.40; }
            if (k == RIGHT) { span = 1.05; sweep = 0.45; chord0 = 0.40; notch = 0.13; }   // broad and smooth
            if (k == GRAY)  { span = 0.95; notch = 0.12; }
            if (k == MINKE) { span = 0.78; }
            if (k == HUMP) serr = 0.015;      // the ragged trailing edge
        }
        float a = atan(slope) + 0.50 * cos(gPhase - 3.4);
        float ca = cos(a), sa = sin(a);
        float b2 = b * ca + yy * sa;
        float t2 = -b * sa + yy * ca;
        d = smin(d, blade(b2, across, t2, span, sweep, chord0, notch, serr), 0.07);
    }
    return d;
}

// distance to the nearest creature (x) and which one (y)
vec2 map(vec3 p) {
    vec2 res = vec2(1e9, -1.0);
    for (int i = ZERO; i < NUM_WHALES; i++) {
        // skip the detail while far from its bounding sphere
        float ds = length(p - wPos[i]) - 4.1 * wScale[i];
        if (ds > 0.4) {
            if (ds < res.x) res = vec2(ds, float(i));
            continue;
        }
        gKind = wKind[i];
        gPhase = wPhase[i];
        gAmp = wAmp[i];
        float d = creature(toLocal(p, i)) * wScale[i];
        if (d < res.x) res = vec2(d, float(i));
    }
    return res;
}

// ---- colouring ------------------------------------------------
vec3 pastel(float x) {
    return 0.62 + 0.36 * cos(TAU * (x + vec3(0.0, 0.33, 0.67)));
}

vec3 skin(vec3 p, vec3 n, vec3 rd, int i, float shade, float ao) {
    gKind = wKind[i];
    gPhase = wPhase[i];
    gAmp = wAmp[i];
    int k = gKind;
    vec3 q = toLocal(p, i);
    float u = clamp((HALF_L - q.x) / BODY_L, 0.0, 1.0);
    vec4 R = ring(u);
    vec2 c = vec2(q.y - R.x, q.z - spineZ(u));
    float yn = c.x / (c.x > 0.0 ? R.y : R.z);   // -1 belly ... +1 back
    float ang = atan(yn, c.y / R.w);            // around the body
    float side = step(0.0, q.z);                // 1 on the right
    float fin = smoothstep(0.01, 0.04, bodyDist(q));   // 1 on fins, flippers and tail
    float tail = step(0.92, u);

    vec3 col;
    vec3 emit = vec3(0.0);
    float ue = 0.195, eyeY = -0.30, eyeR = 0.035;
    if (k == SPERM) {
        col = mix(SPERM_SKIN * 0.88, SPERM_SKIN * 1.06, smoothstep(0.35, 0.0, u));
        // the pale mouth along the lower jaw
        float jaw = smoothstep(-0.70, -0.95, yn) * (1.0 - smoothstep(0.28, 0.33, u));
        col = mix(col, SPERM_PALE, jaw * 0.8);
        ue = 0.30;
        eyeY = -0.55;
    } else if (k == GRAY) {
        // mottled grey with soft pale blotches and scars, clumps of barnacles on the head and back
        vec2 st = vec2(u * 16.0, ang * 3.0);
        st += 0.6 * vec2(noise2(st * 1.7 + 2.0), noise2(st * 1.7 + 5.0));   // warped, so no hard pattern
        float m = noise2(vec2(u * 60.0, ang * 11.0));
        col = GRAY_SKIN * (0.85 + 0.3 * m);
        col = mix(col, GRAY_PALE, smoothstep(0.55, 0.85, noise2(st)) * 0.6);
        vec2 g = vec2(u * 140.0, ang * 28.0);
        vec2 jit = vec2(hash12(floor(g) + 1.7), hash12(floor(g) + 6.1)) - 0.5;
        float cluster = smoothstep(0.58, 0.72, noise2(vec2(u * 14.0, ang * 3.5) + 4.0))
                      * (0.3 + 0.7 * (1.0 - smoothstep(0.25, 0.4, u))) * smoothstep(-0.3, 0.2, yn);
        float dot1 = (1.0 - smoothstep(0.12, 0.30, length(fract(g) - 0.5 - jit * 0.4))) * step(0.45, hash12(floor(g)));
        col = mix(col, BARNACLE * (0.8 + 0.3 * hash12(floor(g) + 3.3)), dot1 * cluster * (1.0 - fin));
        ue = 0.20;
        eyeY = -0.35;
    } else if (k == MINKE) {
        // dark back and white belly, a pale chevron on the shoulder,
        // and a bright white band across each flipper
        col = mix(MINKE_BELLY, MINKE_BACK, smoothstep(-0.40, -0.05, yn));
        float chevron = exp(-pow((u - 0.36) / 0.045, 2.0)) * smoothstep(-0.25, 0.05, yn) * (1.0 - smoothstep(0.35, 0.6, yn));
        col = mix(col, vec3(0.45, 0.47, 0.50), chevron * 0.7 * (1.0 - fin));
        vec4 rf = ring(0.31);
        vec3 root = vec3(HALF_L - 0.31 * BODY_L, rf.x - rf.z * 0.50, rf.w * 0.70);
        float along = length(vec3(q.x, q.y, abs(q.z)) - root) / 0.62;
        float band = smoothstep(0.25, 0.32, along) * (1.0 - smoothstep(0.55, 0.62, along));
        col = mix(col, MINKE_BACK, fin * (1.0 - tail) * 0.85);
        col = mix(col, vec3(0.92), fin * (1.0 - tail) * band);
        ue = 0.17;
        eyeY = -0.28;
    } else if (k == RIGHT) {
        col = RIGHT_SKIN;
        // an irregular white patch on the belly
        float bp = smoothstep(0.55, 0.7, noise2(vec2(u * 7.0, ang * 2.0) + 3.0))
                 * smoothstep(-0.5, -0.8, yn) * step(0.35, u) * step(u, 0.7);
        col = mix(col, vec3(0.75), bp * 0.8 * (1.0 - fin));
        // callosities: rough pale crusts in a broken line along the top of the snout
        // (biggest at the tip, the 'bonnet'), over the eyes, along the lower lips
        // and on the chin
        float head = (1.0 - smoothstep(0.22, 0.26, u)) * (1.0 - fin);
        float mid = exp(-pow((ang - 1.5708) / 0.22, 2.0));             // top centre line
        float snout = mid * (1.0 - smoothstep(0.15, 0.18, u)) * (0.6 + 0.4 * step(u, 0.05));
        float brow = exp(-pow((u - 0.235) / 0.010, 2.0)) * exp(-pow((yn + 0.25) / 0.15, 2.0));
        float lip = exp(-pow((yn + 0.62) / 0.06, 2.0)) * step(0.04, u) * step(u, 0.20);
        float chin = 1.0 - smoothstep(0.02, 0.035, u);
        float zone = head * max(max(snout, brow), max(lip, chin));
        float crust = smoothstep(0.50, 0.62, noise2(vec2(u * 80.0, ang * 16.0)));
        col = mix(col, RIGHT_CALLUS * (0.8 + 0.4 * noise2(vec2(u * 200.0, ang * 40.0))), zone * crust);
        ue = 0.255;
        eyeY = -0.45;
    } else if (k == FIN) {
        // dark back, white belly, and the white lower jaw on the right side only
        col = mix(FIN_BELLY, FIN_BACK, smoothstep(-0.45, -0.10, yn));
        float rightJaw = side * (1.0 - smoothstep(0.20, 0.30, u)) * smoothstep(0.15, -0.25, yn);
        col = mix(col, FIN_BELLY, rightJaw);
    } else if (k == HUMP) {
        // dark back, a mottled white throat, white flippers and flukes beneath
        float wob = 0.25 * (noise2(vec2(u * 18.0, q.z * 4.0)) - 0.5);
        col = mix(HUMP_BELLY, HUMP_BACK, smoothstep(-0.55, -0.20, yn + wob));
        // knobs on top of the head
        vec2 g = q.xz * 9.0;
        float knob = (1.0 - smoothstep(0.16, 0.26, length(fract(g) - 0.5))) * step(0.45, hash12(floor(g)));
        col = mix(col, HUMP_BACK * 2.4, knob * smoothstep(0.24, 0.16, u) * smoothstep(0.0, 0.3, yn));
        col = mix(col, HUMP_BELLY, fin * (1.0 - tail));
        col = mix(col, HUMP_BELLY, fin * tail * smoothstep(0.2, -0.3, n.y));
        ue = 0.19;
        eyeY = -0.32;
    } else if (k == SHARK) {
        // dark blue back with pale spots and a grid of stripes, white belly
        col = mix(SHARK_BELLY, SHARK_BACK, smoothstep(-0.45, -0.15, yn));
        vec2 g = fin > 0.5 ? q.xy * 7.0 : vec2(q.x * mix(9.0, 6.0, smoothstep(0.0, 0.3, u)), ang * 3.2);
        vec2 f = fract(g) - 0.5;
        vec2 jit = vec2(hash12(floor(g)), hash12(floor(g) + 4.1)) - 0.5;
        float spot = 1.0 - smoothstep(0.13, 0.21, length(f - jit * 0.25));
        float stripe = (1.0 - smoothstep(0.02, 0.06, abs(f.x))) * (1.0 - fin);
        float back = smoothstep(-0.30, 0.0, yn);
        col = mix(col, SHARK_SPOT, max(spot, stripe * 0.6) * back);
        // the wide mouth right across the front
        float mouth = (1.0 - smoothstep(0.04, 0.10, abs(yn + 0.25))) * (1.0 - smoothstep(0.02, 0.04, u));
        col *= 1.0 - 0.8 * mouth;
        ue = 0.06;
        eyeY = 0.05;
        eyeR = 0.025;
    } else if (k == AURORA) {
        // a soft rainbow running along the body, paler beneath
        col = pastel(u * 0.9 + 0.12 * yn + gT * 0.03);
        col = mix(col, vec3(0.95), 0.35 * smoothstep(-0.2, -0.7, yn));
        col = mix(col, pastel(u * 0.9 + 0.5 + gT * 0.03) * 1.1, fin);
        // two rows of glowing spots along each side, a light running down them
        float x = u * 28.0;
        float row1 = length(vec2(fract(x) - 0.5, (yn - 0.30) * 3.0));
        float row2 = length(vec2(fract(x + 0.5) - 0.5, (yn + 0.10) * 3.0));
        float dots = (1.0 - smoothstep(0.10, 0.22, min(row1, row2))) * (1.0 - fin) * step(0.08, u) * step(u, 0.85);
        float pulse = 0.55 + 0.45 * sin(gT * 2.0 - u * 14.0);
        emit = pastel(u * 0.9 + 0.25 + gT * 0.05) * dots * pulse;
        ue = 0.17;
        eyeY = -0.18;
        eyeR = 0.048;
    } else {
        col = mix(BLUE_BELLY, BLUE_BACK, smoothstep(-0.5, 0.1, yn));
    }

    // the long grooves of the throat (rorquals only), seen when they roll belly up
    if (k == BLUE || k == FIN || k == HUMP || k == MINKE) {
        float pl = abs(fract(ang * 9.0) - 0.5);
        float throat = smoothstep(-0.15, -0.45, yn) * smoothstep(0.03, 0.08, u)
                     * (1.0 - smoothstep(0.40, 0.48, u)) * (1.0 - fin);
        col *= 1.0 - 0.35 * throat * (1.0 - smoothstep(0.03, 0.10, pl));
    }
    // faint mottling and scars so the skin is not too clean
    if (k != AURORA) {
        float m = noise2(vec2(u * 40.0, ang * 6.0)) * 0.6 + noise2(vec2(u * 140.0, ang * 22.0)) * 0.4;
        col *= 0.88 + 0.24 * m;
    }

    // small eye
    vec4 re = ring(ue);
    vec3 eye = vec3(HALF_L - ue * BODY_L, re.x + re.z * eyeY, re.w * 0.93);
    float de = length(vec3(q.x, q.y, abs(q.z - spineZ(ue))) - eye);
    col = mix(col, vec3(0.02, 0.03, 0.08), 1.0 - smoothstep(eyeR, eyeR + 0.015, de));

    // sunlight, the sky above, and the glow of the bright cloud sea below
    float ndl = dot(n, sunDir);
    float dif = max(ndl, 0.0) * shade;
    float wrap = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
    vec3 skyAmb = mix(skyHorizon * 0.8, skyZenith * 1.3, clamp(n.y * 0.5 + 0.5, 0.0, 1.0));
    vec3 bounce = (sunCol * 0.09 + skyHorizon * 0.22) * max(-n.y, 0.0);
    float rim = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
    float behind = pow(max(dot(rd, sunDir), 0.0), 2.0);   // silver edges against the sun
    float spec = pow(max(dot(reflect(rd, n), sunDir), 0.0), 24.0);

    vec3 lit = col * (sunCol * (0.95 * dif + 0.05 * wrap) + (skyAmb * 0.6 + bounce) * ao)
             + sunCol * (rim * (0.05 + 0.55 * behind) * ao + spec * 0.10 * shade)
             + emit * 1.1;
    // a glint in the eye
    lit += sunCol * 0.25 * (1.0 - smoothstep(0.0, 0.012, de - eyeR * 0.35)) * step(0.0, q.y - eye.y);
    return lit;
}

// ---- where everyone swims -------------------------------------
// Each whale swims round a wide oval loop that runs from near the camera to
// far into the haze, rising and sinking as it goes (some dip into the clouds). It speeds up and glides
// along the way, beating its flukes faster when it speeds up.

// where along its loop a whale is at time t (an angle)
float loopAngle(float t, float period, float offset) {
    float w = TAU / period;
    return w * t + offset + SPEED_CHANGE * sin(w * 2.7 * t + offset * 3.1) / 2.7;
}

vec3 loopPos(vec3 cen, vec3 rad, float dir, float a) {
    return cen + vec3(rad.x * cos(a), rad.y * sin(2.0 * a + cen.x), dir * rad.z * sin(a));
}

// The leapers breach once a lap, when their loop angle passes a0 (close to the camera).
// Returns the seconds since they last left the clouds (-6 ... lap - 6); laps counts the leaps.
float leapTau(float t, float period, float offset, float a0, out float laps) {
    float w = TAU / period;
    laps = floor((loopAngle(t + 6.0, period, offset) - a0) / TAU);
    float A = a0 + TAU * laps;
    float te = (A - offset) / w;
    for (int i = ZERO; i < 3; i++) {          // solve loopAngle(te) = A
        float f = loopAngle(te, period, offset) - A;
        te -= f / (w * (1.0 + SPEED_CHANGE * cos(w * 2.7 * te + offset * 3.1)));
    }
    return t - te;
}

// height of a breach relative to the usual swimming height. H: how high, T: time in the air.
// It sinks to gather speed, shoots up, flies on a plain falling curve (gravity), then
// plunges in and slowly comes back up.
float leapY(float tau, float H, float T) {
    float v0 = 4.0 * H / T;                  // speed as it leaves the clouds
    if (tau < -2.5) return 0.0;
    if (tau < 0.0) {
        float s = tau / 2.5 + 1.0;           // dip, then rush upward
        return v0 * 2.5 * (s * s * s - s * s);
    }
    if (tau < T) return v0 * tau * (1.0 - tau / T);
    float u = tau - T;
    return -(v0 / 2.5) * (1.0 - exp(-2.5 * u)) * exp(-u / 3.0);
}

// where a whale is at time t; tau and laps describe its leap at the time asked for
vec3 whalePath(float t, vec3 cen, vec3 rad, float dir, float period, float offset,
               float jump, float tau, float laps, float T) {
    float a = loopAngle(t, period, offset);
    float y = 0.0;
    if (jump > 0.0) {
        // a burst of speed carries it forward through the leap
        a += 0.45 * (laps + smoothstep(-2.5, T + 2.5, tau));
        y = leapY(tau, jump, T);
    }
    return loopPos(cen, rad, dir, a) + vec3(0.0, y, 0.0);
}

void setWhale(int i, int kind, float scale, vec3 cen, vec3 rad, float dir,
              float period, float offset, float stroke, float jump, float a0, int sp) {
    float T = LEAP_AIR * sqrt(max(jump, 0.01) / LEAP_HEIGHT);   // smaller leaps are quicker
    float laps = 0.0;
    float tau = jump > 0.0 ? leapTau(gT, period, offset, a0, laps) : 0.0;

    // positions now, a moment later (heading and turn), and where the spray was thrown up
    vec3 P[6];
    for (int j = ZERO; j < 6; j++) {
        float dt = j == 1 ? 0.05 : (j == 2 ? 0.20 : (j == 3 ? 0.25 : 0.0));
        if (j == 4) dt = -tau;
        if (j == 5) dt = T - tau;
        P[j] = whalePath(gT + dt, cen, rad, dir, period, offset, jump, tau + dt, laps, T);
    }
    vec3 p = P[0];
    vec3 v = P[1] - p;
    vec3 v2 = P[3] - P[2];
    float a = loopAngle(gT, period, offset);
    float speed = 1.0 + SPEED_CHANGE * cos(TAU / period * 2.7 * gT + offset * 3.1);

    wKind[i] = kind;
    wScale[i] = scale;
    wPos[i] = p;
    wDir[i] = normalize(v);
    wYaw[i] = atan(-v.z, -v.x);
    float pitch = atan(v.y, length(v.xz));
    // bank: how fast the heading is turning
    float turn = v.x * v2.z - v.z * v2.x;
    float roll = clamp(-turn / (dot(v.xz, v.xz) + 1e-4) * 2.5, -0.22, 0.22);
    float amp = FLUKE_AMP * (0.55 + 0.45 * clamp(speed, 0.0, 1.4));

    if (jump > 0.0) {
        // in the air the body no longer follows its path: it stays pointing up,
        // lowering slowly, and falls back on its back
        float air = smoothstep(-0.3, 0.3, tau) * (1.0 - smoothstep(T - 0.2, T + 1.2, tau));
        float sAir = clamp(tau / T, 0.0, 1.0);
        pitch = mix(pitch, mix(1.15, 0.30, sAir * sAir), air);
        // it starts to turn while still rushing up through the clouds, so it comes
        // out already belly up (white throat and flippers toward us), then rolls
        // back the right way under the clouds
        roll = roll * (1.0 - air)
             - PI * 0.80 * smoothstep(-1.6, 0.0, tau)                // turning on the way up
             - PI * 0.15 * smoothstep(0.0, 0.9 * T, tau)             // belly to the sky
             - PI * 1.05 * smoothstep(T + 0.4, T + 5.0, tau);        // right way up again
        amp *= 1.0 - 0.85 * air;                                    // no beating in the air
        // spray where it left the clouds and, bigger, where it fell back
        // (fixed in the clouds' frame, so it drifts away with them)
        float ts = scale / 0.72;
        sPos[sp]      = P[4] + FLOW * (gT - tau);
        sAge[sp]      = tau + 0.2;
        sSize[sp]     = 0.9 * ts;
        sSeed[sp]     = fract(laps * 0.618 + 0.13);
        sPos[sp + 1]  = P[5] + FLOW * (gT - tau + T);
        sAge[sp + 1]  = tau - T + 0.1;
        sSize[sp + 1] = 1.6 * ts;
        sSeed[sp + 1] = fract(laps * 0.618 + 0.57);
    }
    wPitch[i] = pitch;
    wRoll[i] = roll;
    // the fluke beat follows the distance swum: faster when it speeds up
    wPhase[i] = a * period / (STROKE_SECONDS * stroke);
    wAmp[i] = amp;
}

void placeWhales() {
    float P = LOOP_SECONDS;
    for (int j = 0; j < 4; j++) sAge[j] = -1.0;
    // the cloud sea's surface is at about y = 2.4 (SEA_Y less the soft edge):
    // most swim just under it with their backs breaking through.
    // One call site, so the motion code is compiled once.
    for (int i = ZERO; i < NUM_WHALES; i++) {
        int kind = BLUE;
        float scale = 1.15, dir = 1.0, period = P, offset = 0.0, stroke = 1.2, jump = 0.0;
        vec3 cen = vec3(0.5, 2.45, 0.0), rad = vec3(7.0, 0.40, 5.2);
        int sp = 0;
        if (i == 1 || i == 3) {   // the right whale and her calf, side by side, broad backs awash
            kind = RIGHT; scale = 0.80; cen = vec3(-0.5, 2.5, -2.5); rad = vec3(8.0, 0.35, 4.4);
            dir = -1.0; period = P * 0.95; offset = 2.2; stroke = 0.8;
            if (i == 3) {      // the calf keeps close, just outside and a little ahead
                scale = 0.32; cen.y += 0.15; rad.xz += vec2(0.55, 0.5);
                offset -= 0.10; stroke = 0.5;
            }
        } else if (i == 2) {   // the humpback, on her own; once a lap she breaches
            kind = HUMP; scale = 0.72; cen = vec3(1.0, 2.5, 0.7); rad = vec3(6.2, 0.4, 4.6);
            dir = -1.0; period = P * 0.7; offset = 4.4; stroke = 1.0; jump = LEAP_HEIGHT;
        } else if (i == 4) {   // the minke whale: small and quick
            kind = MINKE; scale = 0.45; cen = vec3(2.0, 2.5, 1.5); rad = vec3(5.0, 0.35, 3.6);
            period = P * 0.65; offset = 5.2; stroke = 0.6;
        } else if (i == 5) {   // the grey whale, its knuckled back breaking the clouds
            kind = GRAY; scale = 0.66; cen = vec3(-1.5, 2.45, -1.5); rad = vec3(6.5, 0.30, 3.6);
            dir = -1.0; period = P * 1.1; offset = 1.0; stroke = 0.9;
        } else if (i == 6) {   // the sperm whale dives deep and comes back up to breathe
            kind = SPERM; scale = 0.62; cen = vec3(0.5, 1.6, -0.5); rad = vec3(6.0, 1.7, 4.4);
            period = P * 0.9; offset = 3.6; stroke = 0.9;
        }
        setWhale(i, kind, scale, cen, rad, dir, period, offset, stroke, jump, 1.1, sp);
    }
    // pack the live sprays at the front, so the clouds only look at those
    nSpray = 0;
    for (int j = 0; j < 4; j++) {
        if (sAge[j] >= 0.0 && sAge[j] <= 4.5) {
            sPos[nSpray] = sPos[j]; sAge[nSpray] = sAge[j];
            sSize[nSpray] = sSize[j]; sSeed[nSpray] = sSeed[j];
            nSpray++;
        }
    }
}

// how much sunlight reaches p past the whales above it (1 = none in the way):
// each whale is taken as a thick line from snout to tail, seen from the sun;
// 'self' is skipped (a whale's own shading already darkens its far side)
float whaleShadow(vec3 p, int self) {
    float s = 1.0;
    for (int i = ZERO; i < NUM_WHALES; i++) {
        if (i == self) continue;
        float L = HALF_L * 0.92 * wScale[i];
        vec3 a = wPos[i] + wDir[i] * L - p;
        vec3 b = wPos[i] - wDir[i] * L - p;
        // flatten onto the plane facing the sun
        vec3 a2 = a - sunDir * dot(a, sunDir);
        vec3 b2 = b - sunDir * dot(b, sunDir);
        vec3 ba = b2 - a2;
        float h = clamp(-dot(a2, ba) / dot(ba, ba), 0.0, 1.0);
        float d = length(a2 + ba * h);
        float up = dot(mix(a, b, h), sunDir);             // how far toward the sun the whale is
        float r = BODY_R * wScale[i] * (1.5 - 1.0 * h * h);    // a little wider for the flippers
        float soft = 0.5 * r + 0.04 * max(up, 0.0);       // softer the further it falls
        s *= 1.0 - 0.65 * step(0.0, up) * smoothstep(r + soft, r - soft, d);
    }
    return mix(1.0, s, WHALE_SHADOWS);
}

// ---------------------------------------------------------------
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    setupScene();
    gT = iTime;
    float yaw0 = (HOUR - 12.0) / 6.0 * 0.55 - 0.62;   // the sun off to the right
    FLOW = vec3(sin(yaw0), 0.0, cos(yaw0)) * uSpeed;
    placeWhales();

    vec2 uv = (2.0 * fragCoord - iResolution.xy) / iResolution.y;

    // camera: a little above the sea of clouds, looking down on the whales
    float yaw = yaw0 + (iMouse.z > 0.0 ? (iMouse.x / iResolution.x - 0.5) * 2.4 : 0.0);
    vec3 ta = vec3(0.3, 2.6, 0.0);
    vec3 ro = ta - vec3(12.0 * sin(yaw), -3.2, 12.0 * cos(yaw));
    vec3 fw = normalize(ta - ro);
    vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
    vec3 up = cross(fw, rt);
    vec3 rd = normalize(uv.x * rt + uv.y * up + 1.75 * fw);

    // the whales
    float tW = 1e9;
    float id = -1.0;
    {
        // only march where the ray passes through some whale's bounding sphere
        float t0 = 1e9, t1 = -1.0;
        for (int i = ZERO; i < NUM_WHALES; i++) {
            vec3 oc = ro - wPos[i];
            float r = 4.1 * wScale[i] + 0.4;
            float b = dot(oc, rd), c = dot(oc, oc) - r * r;
            float h = b * b - c;
            if (h > 0.0) {
                h = sqrt(h);
                t0 = min(t0, -b - h);
                t1 = max(t1, -b + h);
            }
        }
        float tt = max(t0, 0.5);
        float tEnd = min(t1, 45.0);
        for (int i = ZERO; i < 180; i++) {
            if (tt > tEnd) break;
            vec2 h = map(ro + rd * tt);
            if (h.x < 0.001 * tt) { tW = tt; id = h.y; break; }
            tt += h.x * 0.7;
            // deep in the cloud sea nothing can be seen any more
            if (ro.y + rd.y * tt < SEA_Y - 1.4) break;
        }
    }
    vec3 whale = vec3(0.0);
    if (tW < 1e8) {
        vec3 p = ro + rd * tW;
        // four taps for the normal, then four along it for soft occlusion
        vec3 n = vec3(0.0);
        float occ = 0.0;
        for (int i = ZERO; i < 8; i++) {
            vec3 e;
            float h;
            if (i < 4) {
                e = 0.5773 * (2.0 * vec3((((i + 3) >> 1) & 1), ((i >> 1) & 1), (i & 1)) - 1.0);
                h = 0.002;
            } else {
                if (i == 4) n = normalize(n);
                e = n;
                h = 0.04 + 0.09 * float(i - 4);
            }
            float d = map(p + h * e).x;
            if (i < 4) n += e * d;
            else occ += (h - d) / h * 0.25;
        }
        float ao = clamp(1.0 - occ, 0.0, 1.0);
        int wi = int(id + 0.5);
        whale = skin(p, n, rd, wi, whaleShadow(p, wi), ao);
        // a touch of air between us and them
        whale = mix(whale, hazeColor(rd), 1.0 - exp(-tW * 0.008));
    }

    // the cloud sea drifts past: move the clouds rather than the whales
    vec3 drift = FLOW * uTime;
    vec3 roC = ro + drift;

    vec3 bg = sky(rd);
    vec3 col = vec3(0.0);
    float T = 1.0;

    if (rd.y < 0.0) {
        float tEnter = (CLOUD_TOP - ro.y) / rd.y;
        float tExit  = min(min((CLOUD_BOT - ro.y) / rd.y, MAX_DIST), tW);
        vec3 haze = hazeColor(rd);

        // the sea glimpsed through gaps in the clouds
        float tOcean = (OCEAN_Y - ro.y) / rd.y;
        bg = ocean(roC, rd, tOcean);

        if (tEnter < MAX_DIST) {
            float cosT = dot(rd, sunDir);
            // forward scattering (silver linings) mixed with some back scattering
            float ph0 = mix(hg(cosT, 0.65), hg(cosT, -0.2), 0.35);
            float ph1 = mix(hg(cosT, 0.65 * 0.6), hg(cosT, -0.2 * 0.6), 0.35);
            float ph2 = mix(hg(cosT, 0.65 * 0.36), hg(cosT, -0.2 * 0.36), 0.35);

            vec3 ambTop = skyZenith * 0.95 + skyHorizon * 0.08;
            vec3 ambBot = skyZenith * 0.18 + vec3(0.01, 0.02, 0.04);

            // dither against banding
            float dither = fract(52.9829189 * fract(dot(fragCoord, vec2(0.06711056, 0.00583715))) + uTime * 7.3);
            float t = tEnter + (0.045 + tEnter * 0.010) * dither;
            float tFirst = -1.0;
            // whale shadows, taken once where the ray meets the sea's level
            float tS = (SEA_Y + 0.2 - ro.y) / rd.y;
            float shade = tS < 60.0 ? whaleShadow(ro + rd * tS, -1) : 1.0;

            for (int i = ZERO; i < MARCH_STEPS; i++) {
                if (t > tExit || T < 0.04) break;
                vec3 p = roC + rd * t;
                float dt = 0.045 + t * 0.010;
                bool lod = t < 60.0;  // skip the small puffs far away
                float cov = coverage(p.xz, 3);
                float sdf = cloudSDF(p, cov, lod);
                // far from any cloud, jump ahead using the distance field
                if (sdf > NOISE_AMP + 0.05) {
                    t += max(dt, sdf - NOISE_AMP);
                    continue;
                }
                float d = densityFromSDF(p, sdf, lod);
                // the last step stops exactly at the whale, so no bands show on it
                dt = min(dt, max(tExit - t, 0.002));

                if (d > 0.002) {
                    if (tFirst < 0.0) tFirst = t;
                    float y01 = (p.y - CLOUD_BOT) / (CLOUD_TOP - CLOUD_BOT);
                    float od = lightMarch(p, cov) * EXTINCTION;

                    // multiple scattering: weaker extinction and a flatter phase, added up
                    float ms = exp(-od) * ph0
                             + 0.45 * exp(-od * 0.25)   * ph1
                             + 0.18 * exp(-od * 0.0625) * ph2;
                    // powder effect: just inside the edges is a little darker
                    float powder = 1.0 - exp(-d * EXTINCTION * 2.2);
                    vec3 lit = sunCol * ms * 5.5 * mix(0.5, 1.0, powder) * shade;
                    vec3 amb = mix(ambBot, ambTop, smoothstep(0.0, 1.0, y01)) * (0.55 + 0.45 * powder);

                    vec3 S = lit + amb;
                    float sigma = d * EXTINCTION;
                    float Tr = exp(-sigma * dt);
                    col += T * S * (1.0 - Tr);
                    T *= Tr;
                } else {
                    dt *= 1.3;
                }
                t += dt;
            }

            // aerial perspective: distant clouds melt into the haze
            float tf = tFirst < 0.0 ? tEnter : tFirst;
            float fog = exp(-pow(tf / (MAX_DIST * 0.5), 2.0));
            col = mix(haze * (1.0 - T), col, fog);
            bg  = mix(haze, bg, fog);
            // beyond the march the cloud sea itself becomes haze
            if (tExit >= MAX_DIST) {
                // (the cloud sea has no gaps, so measure to its surface)
                float farK = smoothstep(MAX_DIST * 0.45, MAX_DIST * 0.9, (SEA_Y - ro.y) / rd.y);
                bg = mix(bg, haze, farK);
            }
        } else {
            bg = haze;
        }
    } else {
        bg += stars(rd);
        bg = cirrus(rd, bg);
        bg = moon(rd, bg);
        bg += sunDisc(rd);
        // a faint haze just above the horizon too
        bg = mix(bg, hazeColor(rd), exp(-rd.y * 40.0) * 0.6);
    }

    if (tW < 1e8) bg = whale;
    col += T * bg;

    // a soft glow around the sun over the whole picture
    float sd = max(dot(rd, sunDir), 0.0);
    col += sunCol * 0.025 * pow(sd, 12.0);

    col = aces(col * uExposure);
    col = pow(col, vec3(1.0 / 2.2));

    // vignette
    vec2 q = fragCoord / uRes;
    col *= 0.75 + 0.25 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.2);
    // very faint grain
    col += (hash12(fragCoord + fract(uTime) * 100.0) - 0.5) / 255.0;

    fragColor = vec4(col, 1.0);
}
