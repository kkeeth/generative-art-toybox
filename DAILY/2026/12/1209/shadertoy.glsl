// ---------------------------------------------------------------
//  white wings over the cloud sea
//
//  An original, chubby white bird flapping over a sea of clouds.
//  It beats its wings for a while, then glides with them held out,
//  shedding sparkles from its ribbon tail.
//  Flat, posterized cloud layers scroll at different speeds (parallax),
//  and the colour edges are wobbled with noise for a paper-cut look.
//  Inspired by the techniques of "up in the cloud sea" by mdb.
//
//  Drag vertically to set the bird's height.
//  The palette changes every few seconds.
// ---------------------------------------------------------------

// ---- Settings -------------------------------------------------
#define FLIGHT_SPEED    1.0   // overall scroll speed of the clouds
#define PALETTE_SECONDS 5.0   // seconds between palette changes
#define FADE_SECONDS    1.4   // cross-fade time between palettes
#define NEAR_SPEED      2.5   // extra speed for the nearest cloud layers
#define BEAT_SECONDS    1.5   // one wingbeat
#define FLAP_SECONDS    7.0   // how long it keeps flapping
#define GLIDE_SECONDS   4.0   // how long it then glides
#define FLAP_ANGLE      0.85  // how far the wings swing up / down (radians)
#define GLIDE_ANGLE     0.18  // wing angle while gliding (radians, + = up)
#define VIEW_TILT       0.45  // we see the bird slightly from above (radians)
#define AIR_SPEED       0.25  // how fast the sparkles are left behind
// ----------------------------------------------------------------

// Values set at the start of mainImage
#define uRes iResolution.xy
float uTime;
vec2  uBird;       // bird position: x (fraction of width), y
float uBirdS;      // bird size
float uBirdPitch;  // nose up / down (radians)
vec3  uR0, uR1, uR2, uR3, uR4, uR5;
vec3  uSkyTop, uSkyMid, uSkyBot, uSun, uHaze, uMount;
vec3  uInk, uTip, uRim, uAccent;
vec2  uSunPos;
float uNight;
vec2  gWingA[12];  // wing feathers (far wing 0-5, near wing 6-11): base ...
vec2  gWingB[12];  // ... and tip, in body units
vec2  gTail[14];   // the two ribbon tail feathers, 7 points each
float uLayoutX;    // x of the bird (fraction of width)
float uSunScale;   // sun / moon size multiplier
float uWispY;      // height of the wisps
float uWispS;      // size of the bird, for the wisps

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

// ---- Bird -----------------------------------------------------
// An original, chubby white bird: a curly crest, a small golden beak, round eyes
// and two ribbon tail feathers with teardrop tips. Body units: about 1 = beak to
// the base of the tail, facing right.
float sdCap(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}

// The same, also giving how far along a -> b the nearest point is (0..1)
float sdCapH(vec2 p, vec2 a, vec2 b, float ra, float rb, out float h) {
  vec2 pa = p - a, ba = b - a;
  h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}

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

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

bool dragged() { return length(iMouse.xy - abs(iMouse.zw)) > 4.0; }

// Flight level: the dragged height, otherwise a slow drift up and down
float baseY(float t) {
  if (dragged()) return mix(0.5, 0.82, clamp(iMouse.y / iResolution.y, 0.0, 1.0));
  return 0.64 + 0.07 * sin(t * 0.11) + 0.03 * sin(t * 0.27 + 1.3);
}

// How much it is flapping at time t (1 = flapping, 0 = gliding), eased in and out
float flapAmount(float t) {
  float m = mod(t, FLAP_SECONDS + GLIDE_SECONDS);
  return smoothstep(0.0, 1.5, m) * (1.0 - smoothstep(FLAP_SECONDS - 1.5, FLAP_SECONDS, m));
}

// The wingbeat phase keeps running; flapAmount fades it in and out
float beatPhase(float t) { return t / BEAT_SECONDS * 6.2831853; }

// Body bob: the body rises on each downstroke (in body units)
float bobAt(float t) { return -0.035 * cos(beatPhase(t)) * flapAmount(t); }

// Where the bird is at time t: x (fraction of width), y
vec2 birdAt(float t) {
  return vec2(uLayoutX + 0.012 * sin(t * 0.23), baseY(t) + bobAt(t) * uBirdS);
}

// Wing feathers, from the shoulder: (u along the wing, v back toward the tail)
// base, tip, and the radius at both ends. 0 is the arm; 1-5 run from the
// wingtip feather to the innermost one.
void wingPart(int i, out vec4 ab, out vec2 r) {
  if      (i == 0) { ab = vec4(0.00, 0.03, 0.36, 0.05); r = vec2(0.062, 0.050); }
  else if (i == 1) { ab = vec4(0.34, 0.04, 0.70, 0.12); r = vec2(0.050, 0.022); }
  else if (i == 2) { ab = vec4(0.30, 0.07, 0.62, 0.25); r = vec2(0.054, 0.024); }
  else if (i == 3) { ab = vec4(0.23, 0.09, 0.49, 0.35); r = vec2(0.058, 0.026); }
  else if (i == 4) { ab = vec4(0.13, 0.09, 0.32, 0.38); r = vec2(0.062, 0.028); }
  else             { ab = vec4(0.03, 0.07, 0.12, 0.34); r = vec2(0.064, 0.030); }
}

// Fill a shape with a thin outline (a cut-paper piece)
void paint(inout vec3 col, float d, vec3 fill, vec3 line, float lw, float aa) {
  col = mix(col, line, smoothstep(aa, -aa, d));
  col = mix(col, fill, smoothstep(aa, -aa, d + lw));
}

// One wing. side = -1: the far wing (behind the body), +1: the near wing
void drawWing(inout vec3 col, vec2 q, float side, float aa, float lw) {
  vec3 light = mix(uR5, vec3(1.0), 0.35);
  vec3 shade = mix(uR3, uR2, 0.4);
  vec3 fill = side > 0.0 ? light : mix(shade, light, 0.25);
  vec3 line = side > 0.0 ? shade : mix(uR1, shade, 0.3);
  // a solid backing (all feathers blended together) so the wing reads as one
  // shape, then the feathers on it: innermost first, the arm (coverts) on top
  // backing polygon: shoulder, then each feather tip with a notch between
  // neighbouring tips (pulled toward the shoulder), then the innermost base
  int o = side > 0.0 ? 6 : 0;
  vec2 sh = gWingA[o];
  float bd = 1e9, bs = 1.0;
  vec2 prev = gWingA[o + 5];
  for (int j = ZERO; j < 11; j++) {
    vec2 v;
    if (j == 0) v = sh;
    else if (j == 10) v = gWingA[o + 5];
    else {
      int f = (j + 1) / 2;   // feather 1..5
      v = gWingB[o + f];
      if (j % 2 == 0) v = mix(sh, (gWingB[o + f - 1] + gWingB[o + f]) * 0.5, 0.95);
    }
    // polygon distance (winding test + nearest edge)
    vec2 e = prev - v, w = q - v;
    vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    bd = min(bd, dot(b, b));
    bvec3 c = bvec3(q.y >= v.y, q.y < prev.y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) bs = -bs;
    prev = v;
  }
  paint(col, bs * sqrt(bd), mix(fill, line, 0.2), line, lw, aa);
  for (int j = ZERO; j < 6; j++) {
    int i = j == 5 ? 0 : 5 - j;
    vec4 ab; vec2 r;
    wingPart(i, ab, r);
    int k = (side > 0.0 ? 6 : 0) + i;
    float h;
    float d = sdCapH(q, gWingA[k], gWingB[k], r.x, r.y, h);
    // feather tips pick up the palette tint
    float tint = i == 0 ? 0.0 : smoothstep(0.45, 1.0, h) * 0.85;
    paint(col, d, mix(fill, uTip, tint), line, lw, aa);
  }
}

// Tail: a short fan and two ribbon feathers ending in teardrops
void drawTail(inout vec3 col, vec2 q, float aa, float lw) {
  vec3 light = mix(uR5, vec3(1.0), 0.35);
  vec3 shade = mix(uR3, uR2, 0.4);
  for (int k = ZERO; k < 2; k++) {
    // ribbon
    float d = 1e9, hh = 0.0;
    for (int i = 0; i < 6; i++) {
      float h;
      float di = sdCapH(q, gTail[k * 7 + i], gTail[k * 7 + i + 1],
                        mix(0.040, 0.014, float(i) / 6.0), mix(0.040, 0.014, float(i + 1) / 6.0), h);
      if (di < d) { d = di; hh = (float(i) + h) / 6.0; }
    }
    vec3 c = mix(k == 0 ? mix(shade, light, 0.4) : light, uTip, smoothstep(0.6, 1.0, hh) * 0.6);
    paint(col, d, c, shade, lw, aa);
    // teardrop tip
    vec2 tip = gTail[k * 7 + 6];
    vec2 dir = normalize(tip - gTail[k * 7 + 5]);
    float td = sdCap(q, tip, tip + dir * 0.06, 0.012, 0.042);
    paint(col, td, uTip, mix(shade, uTip, 0.4), lw, aa);
  }
  // fan
  for (int i = ZERO; i < 3; i++) {
    float fi = float(i);
    vec2 a = vec2(-0.26, 0.0);
    vec2 b = vec2(-0.45 + fi * 0.015, 0.07 - fi * 0.075);
    paint(col, sdCap(q, a, b, 0.065, 0.048), mix(shade, light, 0.55 + fi * 0.2), shade, lw, aa);
  }
}

float bodySDF(vec2 q) {
  float d = sdCap(q, vec2(-0.20, -0.01), vec2(0.10, 0.02), 0.17, 0.15);
  return smin(d, length(q - vec2(0.24, 0.10)) - 0.125, 0.06);   // head
}

void drawBody(inout vec3 col, vec2 q, float aa, float lw) {
  vec3 light = mix(uR5, vec3(1.0), 0.35);
  vec3 shade = mix(uR3, uR2, 0.4);
  // crest: a little tuft of three feathers, behind the head
  for (int i = ZERO; i < 3; i++) {
    float fi = float(i);
    vec2 a = vec2(0.22 - fi * 0.03, 0.19);
    vec2 b = a + vec2(-0.03 - fi * 0.035, 0.12 - fi * 0.025);
    paint(col, sdCap(q, a, b, 0.034, 0.024), mix(light, uTip, 0.3 + fi * 0.2), shade, lw, aa);
  }
  float d = bodySDF(q);
  if (d < aa * 2.0) {
    // lit rim on the side facing the sun (a point nudged toward it falls outside)
    vec2 L = normalize(vec2(uSunPos.x * aspect, uSunPos.y) - vec2(uBird.x * aspect, uBird.y));
    L = rot(-uBirdPitch) * L;
    float litEdge = step(0.0, bodySDF(q + L * 0.035));
    // belly in shade
    float belly = smoothstep(0.004, -0.004, q.y + 0.055 - 0.25 * q.x - 0.5 * q.x * q.x);
    vec3 c = mix(light, mix(light, shade, 0.75), belly);
    c = mix(c, mix(c, uRim, 0.75), litEdge);
    paint(col, d, c, shade, lw, aa);
  }
  // beak
  vec3 beak = mix(vec3(1.0, 0.72, 0.32), uRim, 0.25) * mix(1.0, 0.8, uNight);
  paint(col, sdTri(q, vec2(0.345, 0.115), vec2(0.445, 0.080), vec2(0.350, 0.050)),
        beak, beak * 0.75, lw, aa);
  // blush
  float bl = length((q - vec2(0.255, 0.050)) / vec2(1.0, 0.55)) - 0.035;
  col = mix(col, mix(uAccent, vec3(1.0), 0.45), smoothstep(aa * 3.0, -aa * 3.0, bl) * 0.45);
  // eye with a highlight; it blinks now and then
  float blink = step(0.97, fract(uTime * 0.23 + 0.3));
  vec2 eo = q - vec2(0.290, 0.118);
  float eye = length(eo / vec2(1.0, mix(1.0, 0.15, blink))) - 0.027;
  col = mix(col, uInk, smoothstep(aa, -aa, eye));
  float hl = length(eo - vec2(0.008, 0.009)) - 0.009;
  col = mix(col, vec3(1.0), smoothstep(aa, -aa, hl) * (1.0 - blink));
}

void drawBird(inout vec3 col, vec2 p) {
  vec2 pos = vec2(uBird.x * aspect, uBird.y);
  float S = uBirdS;
  vec2 q = rot(-uBirdPitch) * ((p - pos) / S);
  if (length(q) > 1.3) return;   // far from the bird
  float aa = px / S;
  float lw = max(aa * 1.4, 0.007);
  // far wing -> tail -> body -> near wing
  for (int pass = ZERO; pass < 3; pass++) {
    if (pass == 1) {
      drawTail(col, q, aa, lw);
      drawBody(col, q, aa, lw);
    } else {
      drawWing(col, q, pass == 0 ? -1.0 : 1.0, aa, lw);
    }
  }
}

// Sparkles shed by the ribbon tips; they drift back with the air and fade
void sparkles(inout vec3 col, vec2 p) {
  vec2 pos = vec2(uBird.x * aspect, uBird.y);
  for (int k = ZERO; k < 2; k++) {
    vec2 tip = rot(uBirdPitch) * (gTail[k * 7 + 6] * uBirdS) + pos;
    float age = (tip.x - p.x) / AIR_SPEED;
    if (age < 0.0 || age > 3.0) continue;
    // in the air, sparkles sit on a grid that drifts back
    float xa = p.x + uTime * AIR_SPEED;
    float cell = floor(xa * 36.0) + float(k) * 91.0;
    float h1 = hash12(vec2(cell, 3.1)), h2 = hash12(vec2(cell, 7.7));
    if (h1 < 0.45) continue;
    float cx = (floor(xa * 36.0) + 0.5) / 36.0 - uTime * AIR_SPEED;
    float a = (tip.x - cx) / AIR_SPEED;   // this sparkle's age
    if (a < 0.0) continue;
    float then = birdAt(uTime - a).y + (tip.y - pos.y);
    vec2 c = vec2(cx, then - 0.02 * a + (h2 - 0.5) * 0.03 * (0.6 + a));
    vec2 d = abs(p - c);
    float sz = (0.010 + 0.008 * h2) * (1.0 - a / 3.0);
    float star = max(smoothstep(sz, 0.0, d.x + d.y * 5.0), smoothstep(sz, 0.0, d.y + d.x * 5.0));
    star = max(star, smoothstep(sz * 0.35, 0.0, length(d)));
    float tw = 0.6 + 0.4 * sin(uTime * 9.0 + h1 * 40.0);
    col = mix(col, mix(uTip, vec3(1.0), 0.6), clamp(star * tw, 0.0, 1.0) * (1.0 - a / 3.0));
  }
}

// Wisps of cloud drifting past the bird
// yOff: height offset from the bird / speed: drift speed / seed: shape seed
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
  vec3 ink, tip, rim, accent;   // eyes, feather tint, lit rim, blush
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
    P.ink = vec3(0.165, 0.114, 0.169);
    P.tip = vec3(1.000, 0.690, 0.500);
    P.rim = vec3(1.000, 0.812, 0.604);
    P.accent = vec3(1.000, 0.290, 0.227);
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
    P.ink = vec3(0.227, 0.263, 0.369);
    P.tip = vec3(0.980, 0.690, 0.780);
    P.rim = vec3(1.000, 0.953, 0.902);
    P.accent = vec3(1.000, 0.420, 0.420);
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
    P.ink = vec3(0.200, 0.255, 0.310);
    P.tip = vec3(1.000, 0.800, 0.420);
    P.rim = vec3(1.000, 1.000, 1.000);
    P.accent = vec3(1.000, 0.231, 0.188);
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
    P.ink = vec3(0.102, 0.039, 0.102);
    P.tip = vec3(1.000, 0.760, 0.420);
    P.rim = vec3(1.000, 0.702, 0.420);
    P.accent = vec3(1.000, 0.878, 0.541);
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
    P.ink = vec3(0.016, 0.027, 0.102);
    P.tip = vec3(0.780, 0.720, 1.000);
    P.rim = vec3(0.776, 0.816, 1.000);
    P.accent = vec3(1.000, 0.231, 0.231);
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
  uInk = mix(A.ink, B.ink, e);
  uTip = mix(A.tip, B.tip, e);
  uRim = mix(A.rim, B.rim, e);
  uAccent = mix(A.accent, B.accent, e);
  uSunPos = mix(A.sunPos, B.sunPos, e);
  uNight = mix(A.night, B.night, e);
}

// Bird: size and position follow the aspect ratio; the wings and tail are
// worked out once here (they only depend on time), in body units
void setBird(float clock) {
  float asp = iResolution.x / iResolution.y;
  float k = clamp((asp - 0.6) / (1.5 - 0.6), 0.0, 1.0);
  uLayoutX = mix(0.55, 0.45, k);
  uBirdS = min(0.34, 0.62 * asp);
  uWispY = baseY(clock);
  uWispS = uBirdS;
  uSunScale = 1.0;
  uBird = birdAt(clock);
  // nose up while climbing, down while descending
  uBirdPitch = clamp((baseY(clock + 0.5) - baseY(clock - 0.5)) * 6.0, -0.25, 0.25);

  // Wings: each swings about the body's long axis; seen a little from above,
  // the near wing hangs in front of the body and the far wing shows above it
  float fa = flapAmount(clock);
  float ph = beatPhase(clock);
  float ang = mix(GLIDE_ANGLE, 0.30 + FLAP_ANGLE * sin(ph + 0.45 * sin(ph)), fa); // quicker downstroke
  float fold = 1.0 - 0.25 * max(cos(ph), 0.0) * fa;   // folds a little on the upstroke
  float cv = cos(VIEW_TILT), sv = sin(VIEW_TILT);
  for (int w = ZERO; w < 2; w++) {
    float side = w == 0 ? -1.0 : 1.0;
    vec2 shoulder = vec2(0.02, 0.08 - sv * 0.08 * side);
    vec2 span = vec2(-0.12, cv * sin(ang) - sv * side * cos(ang)) * fold;
    for (int i = 0; i < 6; i++) {
      vec4 ab; vec2 r;
      wingPart(i, ab, r);
      gWingA[w * 6 + i] = shoulder + span * ab.x - vec2(ab.y, 0.0);
      gWingB[w * 6 + i] = shoulder + span * ab.z - vec2(ab.w, 0.0);
    }
  }

  // Tail ribbons: a wave runs down them, and they lag behind the body's bob
  for (int t = ZERO; t < 2; t++) {
    float ft = float(t);
    for (int i = 0; i < 7; i++) {
      float s = float(i) / 6.0;
      float y = mix(0.03, -0.02, ft) - 0.06 * s
              + 0.08 * pow(s, 1.3) * sin(clock * 2.4 - s * 4.5 + ft * 1.7)
              - (bobAt(clock) - bobAt(clock - s * 0.5));
      gTail[t * 7 + i] = vec2(-0.30 - 0.60 * s, y);
    }
  }
}

// The layers, back to front.
// Mountains (kind 0): A = (base, amp, freq, speed), B = (fog, seed, occurrence, 0)
// Cloud layers (kind 1): A = (base, amp, freq, speed), B = (fog, seed, -, 1)
// Wisps (kind 2): A = (height from plane, width, speed, -), B = (amount, seed, -, 2);
//   the bird and its sparkles are drawn just before the last wisps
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
  else if (i == 12) { A = vec4(-uWispS * 0.48, 0.035, 1.1, 0.0); B = vec4(0.95, 9.0, 0.0, 2.0); } // bird, then wisps below it
  else              { A = vec4(0.060, 0.140, 1.15, 0.240 * NEAR_SPEED); B = vec4(0.0, 79.0, 0.0, 1.0); } // big clouds up close
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  uTime = iTime * FLIGHT_SPEED;
  setPalette(iTime);
  setBird(uTime);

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
        sparkles(col, p);
        drawBird(col, p);
        // the foreground wisps only go below the bird's body
        m = 1.0 - smoothstep(uBird.y - uBirdS * 0.45, uBird.y - uBirdS * 0.30, p.y);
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
