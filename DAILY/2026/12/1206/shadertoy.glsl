// ---------------------------------------------------------------
//  above the cloud sea
//
//  An airliner flying over a sea of clouds.
//  Flat, posterized cloud layers scroll at different speeds (parallax),
//  and the colour edges are wobbled with noise for a paper-cut look.
//  Inspired by the techniques of "up in the cloud sea" by mdb.
//
//  Drag vertically to set the plane's altitude.
//  The palette changes every few seconds.
// ---------------------------------------------------------------

// ---- Settings -------------------------------------------------
#define FLIGHT_SPEED    1.0   // overall scroll speed of the clouds
#define PALETTE_SECONDS 5.0   // seconds between palette changes
#define FADE_SECONDS    1.4   // cross-fade time between palettes
#define NEAR_SPEED      2.5   // extra speed for the nearest cloud layers (1.0 = original)
#define CRUISE_SECONDS  10.0  // how long it flies straight up close before heading off again
#define JOURNEY_SECONDS 30.0  // the trip: the plane flies off into the distance and comes back
#define DEPTH_FAR       3.5   // how far it flies (larger = smaller when farthest)
#define SUN_GROW        0.8   // how much the sun / moon grows while the plane is far
#define VANISH          vec2(0.74, 0.50)  // the point it heads for (x: fraction of width, y)
#define TILT            14.0  // how much the nose tilts up / down toward where it is heading
#define YAW_MAX         0.9   // how far the plane turns away / toward us (radians)
#define BANK            0.35  // how much it banks into the turns (radians)
#define VIEW_TILT       0.09  // we look at the plane slightly from above (radians)
#define AIR_SPEED       0.25  // how fast the contrail is left behind
// ----------------------------------------------------------------

// Values that the p5.js version passed in from JavaScript; set at the start of mainImage
#define uRes iResolution.xy
float uTime;
vec3  uPlane;    // x (fraction of width), y, pitch
float uPlaneS;   // plane size
vec3  uR0, uR1, uR2, uR3, uR4, uR5;
vec3  uSkyTop, uSkyMid, uSkyBot, uSun, uHaze, uMount;
vec3  uPlaneDark, uPlaneMid, uPlaneRim, uAccent, uWindow;
vec2  uSunPos;
float uNight;
float uPlaneK;     // apparent scale of the plane (1 = near, smaller = farther)
mat3  uRot;        // the plane's 3D orientation (yaw, pitch, bank, view)
vec2  gCap[10];    // projected end points of the round parts (fuselage, nose, tail, 2 engines)
vec2  gQuad[20];   // projected corners of the flat parts (fin, 2 tailplanes, 2 wings)
float uLayoutX;    // x of the plane when near (fraction of width)
float uDepth;      // 0 = near, 1 = farthest
float uSunScale;   // sun / moon size multiplier
float uWispY;      // height of the wisps (the near flight level, not the receding plane)
float uWispS;      // size of the plane when near

#define HORIZON 0.45
// Loops start at ZERO (always 0, but unknown to the compiler) so they are not
// unrolled; together with drawing every layer from one loop in mainImage, this
// keeps the compile time short.
#define ZERO min(iFrame, 0)

float aspect;
float px;

// ---- noise ----------------------------------------------------
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise2(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
}

const mat2 ROT2 = mat2(0.80, 0.60, -0.60, 0.80);

float fbm(vec2 p, int oct) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = ZERO; i < oct; i++) {
    s += a * noise2(p);
    w += a;
    p = ROT2 * p * 2.03;
    a *= 0.5;
  }
  return s / w;
}

// Stacking |2n-1| gives a cumulus-top outline: round crests, sharp valleys
float ridge(vec2 p, int oct) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = ZERO; i < oct; i++) {
    s += a * abs(noise2(p) * 2.0 - 1.0);
    w += a;
    p = p * 2.07 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return s / w;
}

// Noise that wobbles colour edges (the paper-cut edge)
float jitter(vec2 p, float seed) {
  return (noise2(p * 46.0 + seed) - 0.5) * 0.09 + (noise2(p * 12.0 - seed) - 0.5) * 0.08;
}

// Map a 0..1 value to one of 6 colours (no in-between shades)
vec3 ramp(float v) {
  float k = floor(clamp(v, 0.0, 0.9999) * 6.0);
  vec3 c = uR0;
  if (k > 0.5) c = uR1;
  if (k > 1.5) c = uR2;
  if (k > 2.5) c = uR3;
  if (k > 3.5) c = uR4;
  if (k > 4.5) c = uR5;
  return c;
}

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, s, -s, c);
}

// ---- Sky ------------------------------------------------------
// One layer of stars: one point per cell, each with its own brightness and size
float starLayer(vec2 p, float scale, float thr, float size, float seed) {
  vec2 g = p * scale;
  vec2 id = floor(g);
  float h = hash12(id + seed);
  if (h < thr) return 0.0;
  float b = (h - thr) / (1.0 - thr);
  vec2 o = vec2(hash12(id + seed + 3.1), hash12(id + seed + 7.7)) * 0.7 + 0.15;
  float d = length(fract(g) - o) / scale;
  float rad = max(size * (0.4 + 0.6 * b) / scale, px * 0.7);
  float tw = 0.65 + 0.35 * sin(uTime * (0.8 + h * 3.0) + h * 80.0);
  return smoothstep(rad + px, rad - px * 0.5, d) * (0.35 + 0.65 * b) * tw;
}

vec3 sky(vec2 p) {
  vec2 sp = vec2(uSunPos.x * aspect, uSunPos.y);

  // smooth gradient sky
  float s = clamp((p.y - HORIZON) / (1.0 - HORIZON), 0.0, 1.0);
  s = pow(s, 0.8);
  vec3 c = s < 0.5 ? mix(uSkyBot, uSkyMid, s * 2.0) : mix(uSkyMid, uSkyTop, s * 2.0 - 1.0);

  if (uNight > 0.5) {
    float fade = smoothstep(HORIZON + 0.01, HORIZON + 0.22, p.y);

    // Milky Way: a diagonal band of haze with dark lanes
    vec2 mc = p - vec2(0.5 * aspect, 0.75);
    float across = dot(mc, normalize(vec2(-0.55, 1.0)));
    float band = exp(-pow(across / 0.16, 2.0));
    float dust = fbm(p * 5.0 + 2.0, 5);
    float lane = fbm(p * 9.0 + 8.0, 4);
    float mw = band * (0.55 + (dust - 0.5) * 1.6) - smoothstep(0.55, 0.75, lane) * band * 0.3;
    mw += (noise2(p * 50.0) - 0.5) * 0.06;
    c = mix(c, mix(c, uR5, 0.35), smoothstep(0.25, 0.7, mw) * 0.6 * fade);

    // stars: bright / normal / faint, denser inside the Milky Way
    float st = starLayer(p, 55.0, 0.965, 0.10, 1.0) * 1.2
             + starLayer(p, 120.0, 0.93 - band * 0.05, 0.09, 2.0)
             + starLayer(p, 240.0, 0.90 - band * 0.12, 0.10, 3.0) * 0.45;
    vec3 sc = mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.9, 0.75), hash12(floor(p * 120.0)));
    c = mix(c, sc, clamp(st, 0.0, 1.0) * fade);

    // a shooting star every few seconds
    float per = 6.5;
    float k = floor(uTime / per);
    float lt = uTime - k * per;
    if (lt < 0.9) {
      vec2 st0 = vec2((0.15 + 0.7 * hash12(vec2(k, 1.0))) * aspect, 0.72 + 0.22 * hash12(vec2(k, 2.0)));
      vec2 dir = normalize(vec2(-0.8 - 0.4 * hash12(vec2(k, 3.0)), -0.45));
      vec2 head = st0 + dir * lt * 0.55;
      vec2 pa = p - head;
      float along = dot(pa, -dir);
      float side = abs(dot(pa, vec2(-dir.y, dir.x)));
      float len = 0.12 * min(lt * 4.0, 1.0);
      float tail = step(0.0, along) * step(along, len) * (1.0 - along / len);
      float life = sin(lt / 0.9 * 3.14159);
      c = mix(c, uSun, smoothstep(px * 1.5, 0.0, side) * tail * life);
    }
  }

  float d = length(p - sp);

  float R = 0.055 * uSunScale;
  vec3 disc = uSun;
  if (uNight > 0.5) {
    // lunar maria and craters, also in two tones
    vec2 lp = (p - sp) / R;
    float m = fbm(lp * 1.6 + 4.0, 4);
    disc = mix(uSun, uSun * vec3(0.78, 0.8, 0.86), step(0.56, m));
    disc = mix(disc, uSun * vec3(0.7, 0.72, 0.8), step(0.66, m));
  }
  c = mix(c, disc, smoothstep(R + px, R - px, d));
  return c;
}

// ---- Cloud layers ---------------------------------------------
// Outline of rounded bumps: one circle per cell, take the highest top
float bumps(float x, float cell, float seed) {
  float id = floor(x / cell);
  float h = -1.0;
  for (int i = ZERO - 2; i <= 2; i++) {
    float c = id + float(i);
    float r1 = hash12(vec2(c, seed));
    float r2 = hash12(vec2(c, seed + 17.0));
    float cx = (c + 0.5 + (r1 - 0.5) * 0.8) * cell;
    float rad = cell * mix(0.55, 1.15, r2);
    float cy = (r1 * r2 - 0.25) * cell * 0.9;
    float dx = x - cx;
    h = max(h, cy + sqrt(max(rad * rad - dx * dx, 0.0)) * 0.75 - rad * 0.75);
  }
  return h;
}

float layerTop(float x, float base, float amp, float freq, float seed, float tower) {
  float drift = uTime * 0.004;
  float cell = 0.55 / freq;
  float k = amp / (cell * 0.9);
  // the base is a gently undulating surface
  float swell = (fbm(vec2(x * freq * 0.35, seed + drift * 2.0), 3) - 0.5) * amp * 2.2;
  // fine ripples for surface texture
  float ripple = bumps(x + drift * 1.7, cell * 0.32, seed + 5.0) * k * 0.45;
  // puffy bumps appear in scattered clusters
  float m = smoothstep(0.45, 0.70, noise2(vec2(x * freq * 0.12, seed + 9.0)));
  float puff = max(bumps(x + drift, cell, seed), 0.0) * k * 1.5 * m;
  return base + swell + ripple + puff;
}

void cloudLayer(inout vec3 col, vec2 p, float base, float amp, float freq,
                float speed, float fog, float seed, float tower) {
  float x = p.x + uTime * speed;
  // j = 0: the outline here; j = 1, 2: just left / right of it, for the slope
  float e = 0.004;
  float top = 0.0, tl = 0.0, tr = 0.0;
  for (int j = ZERO; j < 3; j++) {
    float t = layerTop(x + (j == 1 ? -e : j == 2 ? e : 0.0), base, amp, freq, seed, tower);
    if (j == 0) {
      top = t + (noise2(vec2(x * 90.0, p.y * 90.0) + seed) - 0.5) * 0.004; // ragged edge
      if (top - p.y < -px) return;
    } else if (j == 1) tl = t;
    else tr = t;
  }
  float d = top - p.y;
  float a = smoothstep(-px, px, d);

  // brighten slopes that face the sun
  vec2 n = normalize(vec2(-(tr - tl) / (2.0 * e), 1.0));
  vec2 L = normalize(vec2(uSunPos.x * aspect, uSunPos.y) - vec2(p.x, top));
  float lit = clamp(dot(n, L) * 0.7 + 0.3, 0.0, 1.0);

  float rim = 1.0 - smoothstep(0.0, 0.015 + amp * 0.3, d);
  // horizontal streaks of shading across the surface
  float body = fbm(vec2(x * freq * 0.9, p.y * freq * 7.0) + seed * 1.7 + uTime * 0.01, 4);
  float depth = smoothstep(0.0, amp * 1.7 + 0.04, d);

  // mostly bright, with soft shadow just under the outline
  float edgeHi = 1.0 - smoothstep(0.0, 0.004 + amp * 0.07, d);   // bright rim along the crests
  float v = 0.62 + 0.32 * rim * lit + 0.12 * edgeHi * lit + (body - 0.5) * 0.6
          - 0.38 * depth * (1.0 - 0.35 * lit);
  v += jitter(vec2(x, p.y), seed) * 0.8;
  vec3 c = mix(ramp(v), uHaze, fog);
  col = mix(col, c, a);
}

// ---- Mountains ------------------------------------------------
// Sharp ridges: inverting and squaring |2n-1| gives pointed peaks
float ridged(float x, float seed) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = ZERO; i < 5; i++) {
    float n = 1.0 - abs(noise2(vec2(x, seed + float(i) * 7.1)) * 2.0 - 1.0);
    s += a * n * n;
    w += a;
    x *= 2.1;
    a *= 0.5;
  }
  return s / w;
}

float mountainEnv(float x, float freq, float seed, float occ) {
  return smoothstep(occ, occ + 0.2, noise2(vec2(x * freq * 0.12, seed)));
}

float mountainTop(float x, float base, float amp, float freq, float seed, float occ) {
  return base + amp * mountainEnv(x, freq, seed, occ) * ridged(x * freq, seed + 1.0);
}

// Mountains poking out of the cloud sea; their feet hide in nearer clouds and haze
void mountain(inout vec3 col, vec2 p, float base, float amp, float freq,
              float speed, float fog, float seed, float occ) {
  float x = p.x + uTime * speed;
  float env = mountainEnv(x, freq, seed, occ);
  if (env <= 0.0) return;
  // j = 0: the ridge line here; j = 1, 2: either side of a point near the ridge.
  // Slopes facing the sun are a little brighter (two tones); the slope direction is
  // judged at a large scale, so the lit side sits near the ridge, diagonally.
  float e = 0.012;
  float h = 0.0, d = 0.0, xs = 0.0, sl = 0.0;
  for (int j = ZERO; j < 3; j++) {
    float xx = j == 0 ? x : xs + (j == 1 ? e : -e);
    float t = mountainTop(xx, base, amp, freq, seed, occ);
    if (j == 0) {
      h = t;
      d = h - p.y;
      if (d < -px) return;
      xs = x + d * 0.6 * sign(uSunPos.x * aspect - p.x);
    } else {
      sl += (j == 1 ? t : -t) / (2.0 * e);
    }
  }
  // fade the whole silhouette where a mountain thins out (avoids vertical stripes)
  float a = smoothstep(-px, px, d) * smoothstep(0.0, 0.35, env);

  vec2 n = normalize(vec2(-sl, 1.0));
  vec2 L = normalize(vec2(uSunPos.x * aspect, uSunPos.y) - vec2(p.x, h));
  float lit = step(0.62, dot(n, L) + jitter(vec2(x, p.y), seed) * 0.5)
            * (1.0 - smoothstep(amp * 0.12, amp * 0.4, d));
  vec3 c = mix(uMount, mix(uMount, uSun, 0.22), lit);

  c = mix(c, uHaze, fog);
  // haze at the foot
  float mist = 1.0 - smoothstep(base, base + amp * 0.5, p.y);
  c = mix(c, uHaze, mist * 0.65);
  col = mix(col, c, a);
}

// ---- Plane ----------------------------------------------------
float sdCap(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}

void edge(vec2 p, vec2 a, vec2 b, inout float d, inout float s) {
  vec2 e = b - a, w = p - a;
  vec2 q = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
  d = min(d, dot(q, q));
  bool c1 = p.y >= a.y, c2 = p.y < b.y, c3 = e.x * w.y > e.y * w.x;
  if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
}

float sdQuad(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d4) {
  float d = dot(p - a, p - a), s = 1.0;
  edge(p, a, b, d, s);
  edge(p, b, c, d, s);
  edge(p, c, d4, d, s);
  edge(p, d4, a, d, s);
  return s * sqrt(d);
}

// The airliner is modelled in 3D (x = nose, y = up, z = right wing, toward us),
// about 1 unit long, then turned by uRot and drawn flat (orthographic projection).
// A projected capsule is still a capsule, and a projected flat part is still a
// quad, so the 2D distance functions above stay exact.
vec2 pj(vec3 v) { return (uRot * v).xy; }

// Project every part once per frame (called from setPlane)
void projectPlane() {
  gCap[0] = pj(vec3(-0.40, 0.0, 0.0));      gCap[1] = pj(vec3(0.36, 0.0, 0.0));       // fuselage
  gCap[2] = pj(vec3(0.36, 0.0, 0.0));       gCap[3] = pj(vec3(0.47, -0.012, 0.0));    // nose
  gCap[4] = pj(vec3(-0.40, 0.0, 0.0));      gCap[5] = pj(vec3(-0.57, 0.034, 0.0));    // tail cone
  gCap[6] = pj(vec3(-0.03, -0.068, 0.18));  gCap[7] = pj(vec3(0.12, -0.062, 0.18));   // right engine
  gCap[8] = pj(vec3(-0.03, -0.068, -0.18)); gCap[9] = pj(vec3(0.12, -0.062, -0.18));  // left engine
  // fin
  gQuad[0] = pj(vec3(-0.34, 0.04, 0.0));  gQuad[1] = pj(vec3(-0.52, 0.03, 0.0));
  gQuad[2] = pj(vec3(-0.61, 0.215, 0.0)); gQuad[3] = pj(vec3(-0.54, 0.215, 0.0));
  // tailplanes and wings, right (z > 0) then left
  for (int i = ZERO; i < 2; i++) {
    float sd = i == 0 ? 1.0 : -1.0;
    gQuad[4 + i * 4] = pj(vec3(-0.45, 0.03, 0.0));
    gQuad[5 + i * 4] = pj(vec3(-0.56, 0.03, 0.0));
    gQuad[6 + i * 4] = pj(vec3(-0.63, 0.04, 0.21 * sd));
    gQuad[7 + i * 4] = pj(vec3(-0.58, 0.04, 0.21 * sd));
    gQuad[12 + i * 4] = pj(vec3(0.12, -0.03, 0.0));
    gQuad[13 + i * 4] = pj(vec3(-0.06, -0.035, 0.0));
    gQuad[14 + i * 4] = pj(vec3(-0.30, -0.01, 0.62 * sd));
    gQuad[15 + i * 4] = pj(vec3(-0.23, -0.01, 0.62 * sd));
  }
}

float planeSDF(vec2 q) {
  float d = sdCap(q, gCap[0], gCap[1], 0.050, 0.052);
  d = min(d, sdCap(q, gCap[2], gCap[3], 0.052, 0.018));
  d = min(d, sdCap(q, gCap[4], gCap[5], 0.050, 0.010));
  d = min(d, sdCap(q, gCap[6], gCap[7], 0.028, 0.033));
  d = min(d, sdCap(q, gCap[8], gCap[9], 0.028, 0.033));
  for (int i = ZERO; i < 5; i++) {
    d = min(d, sdQuad(q, gQuad[i * 4], gQuad[i * 4 + 1], gQuad[i * 4 + 2], gQuad[i * 4 + 3]));
  }
  return d;
}

// True once the mouse has been dragged (a plain click does not count).
// iMouse.xy is the last drag position, abs(iMouse.zw) where the press started.
bool dragged() {
  return length(iMouse.xy - abs(iMouse.zw)) > 4.0;
}

// Flight level: the dragged height, otherwise a slow drift up and down
float baseY(float t) {
  if (dragged()) return mix(0.5, 0.82, clamp(iMouse.y / iResolution.y, 0.0, 1.0));
  return 0.64 + 0.07 * sin(t * 0.11) + 0.03 * sin(t * 0.27 + 1.3) + sin(t * 0.6) * 0.006;
}

// Phase of the trip at time t (0 .. 2 pi). Each loop the plane first cruises
// straight up close for CRUISE_SECONDS (phase 0), then flies off and comes back
// over JOURNEY_SECONDS. The phase eases in and out, so the turns start and end gently.
float journeyU(float t) {
  float m = mod(t, CRUISE_SECONDS + JOURNEY_SECONDS) - CRUISE_SECONDS;
  float x = clamp(m / JOURNEY_SECONDS, 0.0, 1.0);
  return x * x * (3.0 - 2.0 * x) * 6.2831853;
}

// How far the plane is at time t: 0 while cruising, DEPTH_FAR halfway through the trip
float planeDepth(float t) {
  return DEPTH_FAR * (0.5 - 0.5 * cos(journeyU(t)));
}

// Where the plane is at time t: xy = position (x as a fraction of width), z = apparent scale.
// Perspective: the farther, the smaller (1 / (1 + depth)) and the closer to VANISH.
// It drifts a little sideways while away, so it comes back along a different line.
vec3 planeAt(float t) {
  float ks = 1.0 / (1.0 + planeDepth(t));
  float side = 0.10 * sin(journeyU(t));
  vec2 near = vec2(uLayoutX + side, baseY(t));
  return vec3(VANISH + (near - VANISH) * ks, ks);
}

void drawPlane(inout vec3 col, vec2 p) {
  vec2 pos = vec2(uPlane.x * aspect, uPlane.y);
  float S = uPlaneS;
  vec2 q = (p - pos) / S;   // the parts are already turned (projectPlane)
  float pxl = px / S;
  // j = 0: distance to the body; j = 1: the same, nudged toward the sun.
  // If the nudged point is outside the body, this pixel is a lit rim.
  vec2 L = normalize(vec2(uSunPos.x * aspect, uSunPos.y) - pos);
  float d = 0.0, litEdge = 0.0;
  for (int j = ZERO; j < 2; j++) {
    float dj = planeSDF(q + L * (j == 0 ? 0.0 : 0.016));
    if (j == 0) {
      d = dj;
      if (d >= pxl * 2.0) break;   // not on the plane: skip the second one
    } else litEdge = step(0.0, dj);
  }

  // navigation lights: red beacon on the fin, white strobe on the near wingtip
  vec2 tailTip = pj(vec3(-0.585, 0.215, 0.0)) * S + pos;
  vec2 wingTip = pj(vec3(-0.265, -0.01, 0.62)) * S + pos;
  float beacon = pow(max(sin(uTime * 3.2), 0.0), 8.0);
  float strobe = step(0.93, fract(uTime * 0.8));
  vec3 glow = uAccent * beacon * (0.9 * smoothstep(0.012, 0.0, length(p - tailTip)) + 0.35 * exp(-pow(length(p - tailTip) / 0.025, 2.0)));
  glow += vec3(1.0) * strobe * (smoothstep(0.010, 0.0, length(p - wingTip)) + 0.5 * exp(-pow(length(p - wingTip) / 0.03, 2.0)));
  glow *= mix(0.3, 1.0, clamp(uPlaneK, 0.0, 1.0));

  if (d < pxl * 2.0) {
    float a = smoothstep(pxl, -pxl, d);
    // belly: below the fuselage axis as it appears on screen
    vec2 ax = normalize(gCap[1] - gCap[0]);
    vec2 up = vec2(-ax.y, ax.x);
    up *= sign(dot(up, pj(vec3(0.0, 1.0, 0.0))) + 1e-4);
    vec3 c = dot(q - gCap[0], up) < -0.024 ? uPlaneDark : uPlaneMid;
    c = mix(c, uPlaneRim, litEdge);

    // cabin windows along the side facing us (they fade out as it turns edge-on)
    float facing = smoothstep(0.1, 0.4, (uRot * vec3(0.0, 0.0, 1.0)).z);
    vec2 A = pj(vec3(1.0, 0.0, 0.0));
    vec2 O = pj(vec3(-0.31, 0.012, 0.045));
    float tw = dot(q - O, A) / dot(A, A);      // position along the cabin (body units)
    float perp = length(q - O - A * tw);
    if (tw > 0.0 && tw < 0.62 && perp < 0.012) {
      float wx = (mod(tw, 0.03) - 0.015) * length(A);
      float wd = length(vec2(wx, perp * 0.9)) - 0.0065;
      c = mix(c, uWindow, smoothstep(pxl, -pxl, wd) * 0.9 * facing);
    }
    // cockpit windows
    float ck = sdQuad(q, pj(vec3(0.395, 0.016, 0.035)), pj(vec3(0.385, 0.006, 0.04)),
                         pj(vec3(0.43, -0.004, 0.03)), pj(vec3(0.445, 0.004, 0.025)));
    c = mix(c, uPlaneDark, smoothstep(pxl, -pxl, ck) * facing);

    // farther away, the plane fades into the haze
    c = mix(c, uHaze, uDepth * 0.5);
    col = mix(col, c, a);
  }
  col += glow;
}

// Contrail: trails behind the engine, widening and breaking up with distance
void contrail(inout vec3 col, vec2 p) {
  vec2 pos = vec2(uPlane.x * aspect, uPlane.y);
  for (int k = ZERO; k < 2; k++) {
    float fk = float(k);
    vec2 off = pj(vec3(-0.05, -0.066, k == 0 ? 0.18 : -0.18));   // engine, relative to the plane
    vec2 exNow = off * uPlaneS + pos;
    float dist = exNow.x - p.x;
    if (dist < 0.0) continue;
    // The trail at this x was left some time ago (age), where the plane was then,
    // and has since drifted back with the air. So it follows the plane's path:
    // when the plane descends or flies away, the trail slants after it.
    float age = dist / AIR_SPEED;
    vec3 then = vec3(0.0);
    vec2 ex = exNow;
    for (int it = ZERO; it < 3; it++) {
      then = planeAt(uTime - age);
      ex = off * uPlaneS / uPlaneK * then.z + vec2(then.x * aspect, then.y);
      age = max(ex.x - p.x, 0.0) / AIR_SPEED;
    }
    float drift = age * AIR_SPEED;   // how far this part has drifted back
    float xa = p.x + uTime * AIR_SPEED;  // left behind in the air
    float yc = ex.y + (noise2(vec2(xa * 3.0, fk * 5.0)) - 0.5) * drift * 0.06 + drift * 0.01;
    float w = (0.004 + drift * 0.022) * mix(0.35, 1.0, clamp(then.z, 0.0, 1.0));
    float fade = 1.0 - smoothstep(0.2, 1.6, drift);
    float cov = (1.0 - abs(p.y - yc) / w) * fade;
    cov += (fbm(vec2(xa * 14.0, p.y * 40.0) + fk, 3) - 0.5) * smoothstep(0.0, 0.4, drift) * 1.2;
    float m1 = step(0.12, cov);
    float m2 = step(0.5, cov);
    vec3 cc = mix(mix(uR5, uSkyBot, 0.35), mix(uR5, uSun, 0.6), m2);
    col = mix(col, cc, m1 * (0.95 - fk * 0.35));
  }
}

// Wisps of cloud drifting past the plane
// yOff: height offset from the plane / speed: drift speed / seed: shape seed
void wisps(inout vec3 col, vec2 p, float yOff, float width, float speed, float seed, float amount) {
  float x = p.x + uTime * speed;
  // they come in sparse groups along x
  float env = smoothstep(0.45, 0.75, noise2(vec2(x * 0.45, seed)));
  if (env <= 0.0) return;
  float band = exp(-pow((p.y - uWispY - yOff) / width, 2.0));
  // thin streaks stretched horizontally
  float dns = fbm(vec2(x * 2.4, p.y * 14.0) + seed * 3.7, 5) * band;
  float th = mix(1.0, 0.5, env) - jitter(vec2(x, p.y), seed + 21.0);
  float m1 = step(th, dns);
  float m2 = step(th + 0.08, dns);
  col = mix(col, mix(uR4, uR5, m2), m1 * amount);
}

// Palettes. r[] is the 6-step cloud ramp (shadow -> light); sunPos is the sun (moon) position [x (fraction of width), y]
struct Pal {
  vec3 r[6];
  vec3 skyTop, skyMid, skyBot, sun, haze, mount;
  vec3 planeDark, planeMid, planeRim, accent, window;
  vec2 sunPos;
  float night;
};

Pal palette(int i) {
  Pal P;
  if (i == 0) {   // evening calm
    P.r[0] = vec3(0.604, 0.478, 0.573);
    P.r[1] = vec3(0.769, 0.604, 0.639);
    P.r[2] = vec3(0.886, 0.722, 0.678);
    P.r[3] = vec3(0.957, 0.824, 0.733);
    P.r[4] = vec3(0.992, 0.902, 0.820);
    P.r[5] = vec3(1.000, 0.973, 0.933);
    P.skyTop = vec3(0.200, 0.251, 0.494);
    P.skyMid = vec3(0.769, 0.404, 0.427);
    P.skyBot = vec3(0.961, 0.706, 0.486);
    P.sun = vec3(1.000, 0.949, 0.800);
    P.haze = vec3(0.969, 0.804, 0.706);
    P.mount = vec3(0.353, 0.278, 0.400);
    P.planeDark = vec3(0.165, 0.114, 0.169);
    P.planeMid = vec3(0.333, 0.208, 0.263);
    P.planeRim = vec3(1.000, 0.812, 0.604);
    P.accent = vec3(1.000, 0.290, 0.227);
    P.window = vec3(1.000, 0.851, 0.627);
    P.sunPos = vec2(0.78, 0.56);
    P.night = 0.0;
  } else if (i == 1) {   // morning calm
    P.r[0] = vec3(0.639, 0.671, 0.784);
    P.r[1] = vec3(0.761, 0.773, 0.863);
    P.r[2] = vec3(0.863, 0.851, 0.910);
    P.r[3] = vec3(0.933, 0.910, 0.941);
    P.r[4] = vec3(0.976, 0.957, 0.953);
    P.r[5] = vec3(1.000, 1.000, 1.000);
    P.skyTop = vec3(0.478, 0.643, 0.780);
    P.skyMid = vec3(0.902, 0.765, 0.788);
    P.skyBot = vec3(0.984, 0.910, 0.816);
    P.sun = vec3(1.000, 0.980, 0.941);
    P.haze = vec3(0.965, 0.902, 0.894);
    P.mount = vec3(0.467, 0.471, 0.604);
    P.planeDark = vec3(0.227, 0.263, 0.369);
    P.planeMid = vec3(0.416, 0.467, 0.584);
    P.planeRim = vec3(1.000, 0.953, 0.902);
    P.accent = vec3(1.000, 0.420, 0.420);
    P.window = vec3(0.965, 0.941, 1.000);
    P.sunPos = vec2(0.12, 0.72);
    P.night = 0.0;
  } else if (i == 2) {   // midday
    P.r[0] = vec3(0.643, 0.718, 0.796);
    P.r[1] = vec3(0.753, 0.808, 0.871);
    P.r[2] = vec3(0.851, 0.890, 0.929);
    P.r[3] = vec3(0.918, 0.945, 0.965);
    P.r[4] = vec3(0.965, 0.976, 0.988);
    P.r[5] = vec3(1.000, 1.000, 1.000);
    P.skyTop = vec3(0.173, 0.424, 0.714);
    P.skyMid = vec3(0.400, 0.643, 0.855);
    P.skyBot = vec3(0.753, 0.878, 0.949);
    P.sun = vec3(1.000, 1.000, 1.000);
    P.haze = vec3(0.886, 0.933, 0.965);
    P.mount = vec3(0.373, 0.459, 0.576);
    P.planeDark = vec3(0.200, 0.255, 0.310);
    P.planeMid = vec3(0.529, 0.588, 0.651);
    P.planeRim = vec3(1.000, 1.000, 1.000);
    P.accent = vec3(1.000, 0.231, 0.188);
    P.window = vec3(0.165, 0.212, 0.267);
    P.sunPos = vec2(0.66, 0.90);
    P.night = 0.0;
  } else if (i == 3) {   // crimson haze
    P.r[0] = vec3(0.604, 0.361, 0.471);
    P.r[1] = vec3(0.753, 0.486, 0.533);
    P.r[2] = vec3(0.871, 0.620, 0.588);
    P.r[3] = vec3(0.953, 0.749, 0.643);
    P.r[4] = vec3(1.000, 0.863, 0.737);
    P.r[5] = vec3(1.000, 0.949, 0.886);
    P.skyTop = vec3(0.165, 0.086, 0.251);
    P.skyMid = vec3(0.478, 0.165, 0.353);
    P.skyBot = vec3(0.886, 0.325, 0.353);
    P.sun = vec3(1.000, 0.878, 0.541);
    P.haze = vec3(0.941, 0.627, 0.557);
    P.mount = vec3(0.290, 0.165, 0.290);
    P.planeDark = vec3(0.102, 0.039, 0.102);
    P.planeMid = vec3(0.239, 0.102, 0.200);
    P.planeRim = vec3(1.000, 0.702, 0.420);
    P.accent = vec3(1.000, 0.878, 0.541);
    P.window = vec3(1.000, 0.812, 0.478);
    P.sunPos = vec2(0.55, 0.50);
    P.night = 0.0;
  } else {   // moonlit night
    P.r[0] = vec3(0.243, 0.282, 0.471);
    P.r[1] = vec3(0.345, 0.388, 0.604);
    P.r[2] = vec3(0.471, 0.518, 0.722);
    P.r[3] = vec3(0.608, 0.651, 0.816);
    P.r[4] = vec3(0.753, 0.788, 0.910);
    P.r[5] = vec3(0.910, 0.929, 1.000);
    P.skyTop = vec3(0.035, 0.059, 0.173);
    P.skyMid = vec3(0.094, 0.133, 0.298);
    P.skyBot = vec3(0.216, 0.251, 0.478);
    P.sun = vec3(0.953, 0.937, 0.863);
    P.haze = vec3(0.353, 0.392, 0.588);
    P.mount = vec3(0.102, 0.125, 0.267);
    P.planeDark = vec3(0.016, 0.027, 0.102);
    P.planeMid = vec3(0.086, 0.114, 0.235);
    P.planeRim = vec3(0.776, 0.816, 1.000);
    P.accent = vec3(1.000, 0.231, 0.231);
    P.window = vec3(1.000, 0.824, 0.478);
    P.sunPos = vec2(0.80, 0.80);
    P.night = 1.0;
  }
  return P;
}

// The palette cycles over time (cross-fading at the end of each period)
void setPalette(float t) {
  float k = t / PALETTE_SECONDS;
  int i0 = int(mod(floor(k), 5.0));
  int i1 = int(mod(floor(k) + 1.0, 5.0));
  float e = smoothstep(1.0 - FADE_SECONDS / PALETTE_SECONDS, 1.0, fract(k));
  Pal A, B;
  for (int j = ZERO; j < 2; j++) {
    Pal P = palette(j == 0 ? i0 : i1);
    if (j == 0) A = P; else B = P;
  }
  uR0 = mix(A.r[0], B.r[0], e);
  uR1 = mix(A.r[1], B.r[1], e);
  uR2 = mix(A.r[2], B.r[2], e);
  uR3 = mix(A.r[3], B.r[3], e);
  uR4 = mix(A.r[4], B.r[4], e);
  uR5 = mix(A.r[5], B.r[5], e);
  uSkyTop = mix(A.skyTop, B.skyTop, e);
  uSkyMid = mix(A.skyMid, B.skyMid, e);
  uSkyBot = mix(A.skyBot, B.skyBot, e);
  uSun = mix(A.sun, B.sun, e);
  uHaze = mix(A.haze, B.haze, e);
  uMount = mix(A.mount, B.mount, e);
  uPlaneDark = mix(A.planeDark, B.planeDark, e);
  uPlaneMid = mix(A.planeMid, B.planeMid, e);
  uPlaneRim = mix(A.planeRim, B.planeRim, e);
  uAccent = mix(A.accent, B.accent, e);
  uWindow = mix(A.window, B.window, e);
  uSunPos = mix(A.sunPos, B.sunPos, e);
  uNight = mix(A.night, B.night, e);
}

// Plane: size and near position follow the aspect ratio; then it follows planeAt()
void setPlane(float clock) {
  float asp = iResolution.x / iResolution.y;
  float k = clamp((asp - 0.6) / (1.5 - 0.6), 0.0, 1.0);
  uLayoutX = mix(0.56, 0.4, k);
  float S0 = min(0.36, 0.68 * asp);
  uWispY = baseY(clock);
  uWispS = S0;

  vec3 now = planeAt(clock);
  // Heading: tilt toward where the plane is going on screen (nose down while
  // descending or flying off toward the horizon, nose up while climbing or coming back)
  vec2 v = planeAt(clock + 0.5).xy - planeAt(clock - 0.5).xy;
  float pitch = clamp(v.y * TILT, -0.4, 0.4) + sin(clock * 0.45) * 0.02;
  // Turning: the nose swings away from us while the plane flies off toward the
  // horizon and back toward us while it returns, banking into each turn
  float u = journeyU(clock);
  float yaw = YAW_MAX * sin(u);
  float bank = -BANK * sin(u);   // level at the start; belly toward us while turning away
  float cy = cos(yaw), sy = sin(yaw);
  float cp = cos(pitch), sp = sin(pitch);
  float cb = cos(bank), sb = sin(bank);
  float cv = cos(VIEW_TILT), sv = sin(VIEW_TILT);
  mat3 rYaw   = mat3(cy, 0.0, -sy,  0.0, 1.0, 0.0,  sy, 0.0, cy);
  mat3 rPitch = mat3(cp, sp, 0.0,  -sp, cp, 0.0,  0.0, 0.0, 1.0);
  mat3 rBank  = mat3(1.0, 0.0, 0.0,  0.0, cb, sb,  0.0, -sb, cb);
  mat3 rView  = mat3(1.0, 0.0, 0.0,  0.0, cv, sv,  0.0, -sv, cv);
  uRot = rView * rYaw * rPitch * rBank;
  projectPlane();

  uPlaneK = now.z;
  uPlaneS = S0 * now.z;
  uPlane = vec3(now.xy, pitch);
  uDepth = planeDepth(clock) / DEPTH_FAR;
  // the sun / moon grows while the plane is far away
  uSunScale = 1.0 + SUN_GROW * uDepth;
}

// The layers, back to front.
// Mountains (kind 0): A = (base, amp, freq, speed), B = (fog, seed, occurrence, 0)
// Cloud layers (kind 1): A = (base, amp, freq, speed), B = (fog, seed, -, 1)
// Wisps (kind 2): A = (height from plane, width, speed, -), B = (amount, seed, -, 2);
//   the plane and its contrail are drawn just before the last wisps
void sceneItem(int i, out vec4 A, out vec4 B) {
  if      (i == 0)  { A = vec4(0.432, 0.070, 2.2, 0.005); B = vec4(0.36, 101.0, 0.32, 0.0); } // distant range (fairly common)
  else if (i == 1)  { A = vec4(0.452, 0.008, 22.0, 0.006); B = vec4(0.75, 17.0, 0.0, 1.0); }
  else if (i == 2)  { A = vec4(0.446, 0.016, 13.0, 0.009); B = vec4(0.60, 23.0, 0.0, 1.0); }
  else if (i == 3)  { A = vec4(0.432, 0.030, 8.0, 0.015);  B = vec4(0.45, 37.0, 0.0, 1.0); }
  else if (i == 4)  { A = vec4(0.400, 0.130, 1.6, 0.020); B = vec4(0.24, 113.0, 0.48, 0.0); } // mid-distance peaks (sometimes)
  else if (i == 5)  { A = vec4(0.405, 0.050, 5.0, 0.026);  B = vec4(0.30, 41.0, 0.0, 1.0); }
  else if (i == 6)  { A = vec4(0.330, 0.190, 1.1, 0.035); B = vec4(0.12, 127.0, 0.54, 0.0); } // near peaks (rare)
  else if (i == 7)  { A = vec4(0.355, 0.075, 3.2, 0.045);  B = vec4(0.16, 53.0, 0.0, 1.0); }
  else if (i == 8)  { A = vec4(0.275, 0.105, 2.2, 0.080 * NEAR_SPEED); B = vec4(0.06, 59.0, 0.0, 1.0); }
  else if (i == 9)  { A = vec4(0.170, 0.130, 1.6, 0.140 * NEAR_SPEED); B = vec4(0.0, 67.0, 0.0, 1.0); }
  else if (i == 10) { A = vec4(0.035, 0.05, 0.45, 0.0);   B = vec4(0.55, 2.0, 0.0, 2.0); }  // wisps behind the plane
  else if (i == 11) { A = vec4(-0.015, 0.04, 0.60, 0.0);  B = vec4(0.7, 6.0, 0.0, 2.0); }
  else if (i == 12) { A = vec4(-uWispS * 0.48, 0.035, 1.1, 0.0); B = vec4(0.95, 9.0, 0.0, 2.0); } // plane, then wisps below it
  else              { A = vec4(0.060, 0.140, 1.15, 0.240 * NEAR_SPEED); B = vec4(0.0, 79.0, 0.0, 1.0); } // big clouds up close
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  uTime = iTime * FLIGHT_SPEED;
  setPalette(iTime);
  setPlane(uTime);

  aspect = uRes.x / uRes.y;
  px = 1.0 / uRes.y;
  vec2 p = fragCoord / uRes.y;

  vec3 col = sky(p);

  // Back to front: the cloud sea at the horizon -> ... -> big clouds up close.
  // Nearer the horizon the bumps get smaller and flatter and melt into haze.
  // Every layer is drawn from this one loop (see sceneItem), so each drawing
  // function is compiled once.
  for (int i = ZERO; i < 14; i++) {
    vec4 A, B;
    sceneItem(i, A, B);
    if (B.w == 0.0) {
      mountain(col, p, A.x, A.y, A.z, A.w, B.x, B.y, B.z);
    } else if (B.w == 1.0) {
      cloudLayer(col, p, A.x, A.y, A.z, A.w, B.x, B.y, 0.0);
    } else {
      if (i == 10) {
        // haze around the horizon
        float hz = smoothstep(HORIZON - 0.12, HORIZON, p.y) * (1.0 - smoothstep(HORIZON, HORIZON + 0.06, p.y));
        col = mix(col, uHaze, hz * 0.45);
      }
      float m = 1.0;
      if (i == 12) {
        contrail(col, p);
        drawPlane(col, p);
        // the foreground wisps only go below the plane
        // (once the plane is far away, they may pass in front of it)
        m = 1.0 - smoothstep(uPlane.y - uPlaneS * 0.30, uPlane.y - uPlaneS * 0.18, p.y);
        m = mix(m, 1.0, uDepth);
      }
      vec3 w = col;
      wisps(w, p, A.x, A.y, A.z, B.y, B.x);
      col = mix(col, w, m);
    }
  }

  // paper texture and vignette
  col *= 0.965 + 0.035 * fbm(fragCoord * 0.35, 2);
  col *= 0.97 + 0.03 * hash12(fragCoord);
  col += (hash12(fragCoord + 7.0) - 0.5) / 255.0; // avoid gradient banding
  vec2 q = fragCoord / uRes;
  col *= 0.82 + 0.18 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.25);

  fragColor = vec4(col, 1.0);
}
