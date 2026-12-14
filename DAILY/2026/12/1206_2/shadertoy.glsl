// ---------------------------------------------------------------
//  terminator
//
//  A day/night border lies across a sea of clouds.
//  On the day side the sun is in the sky, sinking lower and redder
//  toward the border. On the night side the sun is BENEATH the cloud
//  sea: the clouds glow from below and shafts of light rise through
//  the gaps into the night sky.
//
//  Drag horizontally to move the border (left = day, right = night).
//  The colour of the sun below cycles every few seconds.
// ---------------------------------------------------------------

// ---- Settings -------------------------------------------------
#define MARCH_STEPS   180    // raymarch steps through the clouds; lower to ~120 if slow
#define SWEEP_SECONDS 70.0   // seconds for one back-and-forth sweep of the border
#define COLOR_SECONDS 16.0   // seconds between colour changes of the sun below
#define UNDER_POWER   2.6    // brightness of the sun below
const float uCoverage = 0.6; // cloud amount; lower it for more gaps (and more light shafts)
const float uSpeed    = 0.9; // flight speed over the clouds
// ----------------------------------------------------------------

// Values that the p5.js version passed in from JavaScript; set at the start of mainImage
#define uRes iResolution.xy
float uTime;
float uBorder;     // border direction (radians)
vec3  uUnderCol;   // colour x brightness of the sun below

#define CLOUD_BOT   0.0
#define CLOUD_TOP   4.0
#define OCEAN_Y   -14.0
#define MAX_DIST  170.0
#define EXTINCTION  3.2

vec3 sunDir;      // light direction used by lightMarch (swapped per light)
vec3 underSrc;    // direction to the sun below (pointing down)
vec2 pivot;       // a point on the border
vec2 bNormal;     // border normal (pointing to the night side)
vec2 bDir;        // border direction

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
  vec2 id = floor(p.xz / cell);
  float d = 1e3;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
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
  float pBig = smoothstep(0.45, 0.9, cov) * 0.85;   // big masses only where dense
  float pMid = 0.18 + 0.75 * cov;
  float pSml = 0.32 + 0.6 * cov;                     // a few small puffs everywhere
  float d = puffLayer(p, 11.0, 1.7, pBig, vec2(0.40, 0.65), vec2(1.6, 2.7), vec2(0.6, 1.0), 2.4);
  d = smin(d, puffLayer(p, 4.6, 7.3, pMid, vec2(0.36, 0.60), vec2(0.9, 1.6), vec2(0.4, 1.3), 1.2), 1.2);
  if (lod) {
    d = smin(d, puffLayer(p, 2.3, 3.9, pSml, vec2(0.30, 0.52), vec2(0.45, 0.85), vec2(0.35, 1.9), 0.5), 0.5);
  }
  return d;
}

#define NOISE_AMP 0.55

// Distance field to density: noise ripples the surface and carves rounded bumps into the edges
float densityFromSDF(vec3 p, float sdf, bool detail) {
  float y01 = (p.y - CLOUD_BOT) / (CLOUD_TOP - CLOUD_BOT);
  if (y01 < 0.0 || y01 > 1.0) return 0.0;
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
  float stepL = 0.14;
  for (int i = 0; i < 6; i++) {
    p += sunDir * stepL;
    if (p.y > CLOUD_TOP || p.y < CLOUD_BOT) break;
    float s = cloudSDF(p, cov, false);
    if (s < NOISE_AMP) od += densityFromSDF(p, s, false) * stepL;
    stepL *= 1.55;
  }
  return od;
}

// ---- Day and night --------------------------------------------
// How much a point on the cloud sea is on the day side (1 = day / 0 = night)
float dayAt(vec2 xz) {
  float s = dot(xz - pivot, bNormal);
  return smoothstep(6.0, -6.0, s);
}

// A wider day factor for sun height: the farther from the border, the higher the sun
float sunK(vec2 xz) {
  float s = dot(xz - pivot, bNormal);
  return smoothstep(2.0, -45.0, s);
}

// How much a sky direction is on the day side; the border rises straight up from its vanishing point
float daySky(vec3 rd) {
  vec2 h = normalize(rd.xz + 1e-5);
  float s = dot(h, bNormal);
  float w = 0.05 + max(rd.y, 0.0) * 0.9;   // sharp at the horizon, softer overhead
  return smoothstep(w, -w, s);
}

// Near the border (the sunset band)
float twilight(float dk) {
  return 1.0 - abs(dk * 2.0 - 1.0);
}

// Day-side sun: lower and redder near the border
vec3 daySunDir(float dk) {
  float el = mix(0.02, 0.42, smoothstep(0.0, 1.0, dk));
  float az = atan(bDir.x, bDir.y) - 0.65;
  return normalize(vec3(cos(el) * sin(az), sin(el), cos(el) * cos(az)));
}
vec3 daySunCol(float dk) {
  return mix(vec3(1.0, 0.42, 0.18) * 2.6, vec3(1.0, 0.94, 0.86) * 3.3, smoothstep(0.2, 0.95, dk));
}

// ---- Sky ------------------------------------------------------
vec3 stars(vec3 rd) {
  if (rd.y <= 0.0) return vec3(0.0);
  vec3 p = rd * 130.0;
  vec3 id = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash13(id);
  vec3 col = vec3(0.0);
  if (h > 0.989) {
    vec3 off = (vec3(hash13(id + 1.7), hash13(id + 3.1), hash13(id + 7.3)) - 0.5) * 0.5;
    float dd = length(f - off);
    float b = (h - 0.989) / 0.011;
    float tw = 0.65 + 0.35 * sin(uTime * (1.5 + h * 4.0) + h * 300.0);
    vec3 tint = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), hash13(id + 9.9));
    col = tint * exp(-dd * dd * 22.0) * (0.15 + b * b * 1.6) * tw;
  }
  float band = exp(-pow(dot(rd, normalize(vec3(-0.55, 0.45, -0.7))) * 3.0, 2.0));
  col += vec3(0.04, 0.05, 0.08) * band * smoothstep(0.35, 0.75, fbm2(rd.xz / (rd.y + 0.3) * 3.0, 4));
  return col * smoothstep(0.0, 0.2, rd.y);
}

vec3 sky(vec3 rd) {
  float dk = daySky(rd);
  float tw = twilight(dk);
  float h = max(rd.y, 0.0);

  vec3 zen = mix(vec3(0.004, 0.006, 0.02), vec3(0.11, 0.28, 0.70), dk);
  vec3 hor = mix(vec3(0.02, 0.025, 0.06), vec3(0.66, 0.80, 0.96), dk);
  // sunset colours along the border
  zen = mix(zen, vec3(0.10, 0.07, 0.20), tw * 0.6);
  hor = mix(hor, vec3(1.0, 0.45, 0.25), tw * 0.9);
  // the night-side horizon is faintly tinted by the sun below
  hor += uUnderCol * 0.05 * (1.0 - dk);

  vec3 c = mix(hor, zen, 1.0 - exp(-h * mix(9.0, 5.0, dk)));
  c += stars(rd) * (1.0 - dk);

  // the day sun
  vec3 sd = daySunDir(1.0);
  float s = max(dot(rd, sd), 0.0);
  c += daySunCol(1.0) * dk * (0.025 * pow(s, 4.0) + 0.14 * pow(s, 40.0) + 0.6 * pow(s, 600.0));
  c += daySunCol(1.0) * dk * smoothstep(0.99955, 0.99975, s) * 14.0;
  return c;
}

vec3 hazeColor(vec3 rd) {
  vec3 hd = normalize(vec3(rd.x, 0.015, rd.z));
  float dk = daySky(hd);
  vec3 c = sky(hd);
  // distant cloud sea: sunlit by day, glowing from below by night
  c = mix(c, c * 0.85 + daySunCol(dk) * 0.12, 0.5 * dk);
  c += uUnderCol * 0.035 * (1.0 - dk);
  return c;
}

// ---- Below the clouds -----------------------------------------
// Ocean on the day side; on the night side, the sun itself shining below the clouds
vec3 below(vec3 ro, vec3 rd, float t) {
  vec3 p = ro + rd * t;
  float dk = dayAt(p.xz);

  // ocean (day)
  vec2 w = p.xz * 1.6;
  float e = 0.05;
  float h0 = fbm2(w + uTime * 0.25, 3);
  float hx = fbm2(w + vec2(e, 0.0) + uTime * 0.25, 3);
  float hz = fbm2(w + vec2(0.0, e) + uTime * 0.25, 3);
  vec3 n = normalize(vec3(-(hx - h0) / e * 0.06, 1.0, -(hz - h0) / e * 0.06));
  float sk = sunK(p.xz);
  vec3 sd = daySunDir(sk);
  vec3 r = reflect(rd, n);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
  vec3 water = vec3(0.003, 0.03, 0.075) * daySunCol(sk) * 0.4 + vec3(0.005, 0.04, 0.10) * 0.5;
  vec3 sea = mix(water, sky(r) * 0.4, fres) + daySunCol(sk) * pow(max(dot(r, sd), 0.0), 180.0) * 2.0;
  float depth = (CLOUD_BOT - OCEAN_Y) / max(-rd.y, 0.05);
  sea = mix(vec3(0.05, 0.09, 0.16), sea, exp(-depth * 0.02));

  // sun below (night): brighter the closer we look toward it
  float g = max(dot(rd, underSrc), 0.0);
  vec3 glow = uUnderCol * (0.28 + 0.9 * pow(g, 3.0) + 5.0 * pow(g, 40.0));

  return mix(glow, sea, dk);
}

// Light shafts rising into the night air:
// a point is lit if the path from it toward the sun below is not blocked by cloud
vec3 lightShafts(vec3 ro, vec3 rd, float tEnd, float dither) {
  vec3 acc = vec3(0.0);
  float t = 0.4 + dither * 0.8;
  for (int i = 0; i < 44; i++) {
    if (t > tEnd) break;
    vec3 q = ro + rd * t;
    float dt = 0.3 + t * 0.045;
    float nk = 1.0 - dayAt(q.xz);
    if (nk > 0.01 && q.y > CLOUD_TOP - 0.5) {
      vec3 pc = q + underSrc * ((1.2 - q.y) / underSrc.y);
      float sdf = cloudSDF(pc, coverage(pc.xz, 2), false);
      float lit = smoothstep(0.0, 1.4, sdf);
      float fall = exp(-max(q.y - CLOUD_TOP, 0.0) * 0.32);   // fades with height
      acc += uUnderCol * lit * nk * fall * dt * 0.05;
    }
    t += dt;
  }
  return acc;
}

// ---- Finishing ------------------------------------------------
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

// True once the mouse has been dragged (a plain click does not count).
// iMouse.xy is the last drag position, abs(iMouse.zw) where the press started.
bool dragged() {
  return length(iMouse.xy - abs(iMouse.zw)) > 4.0;
}

// Colour of the sun below: gold -> red -> blue -> violet
vec3 underPalette(int i) {
  if (i == 0) return vec3(1.0, 0.62, 0.24);
  if (i == 1) return vec3(1.0, 0.28, 0.16);
  if (i == 2) return vec3(0.25, 0.75, 1.0);
  return vec3(0.72, 0.38, 1.0);
}

vec3 underColor(float t) {
  float k = t / COLOR_SECONDS;
  int i0 = int(mod(floor(k), 4.0));
  int i1 = int(mod(floor(k) + 1.0, 4.0));
  float e = smoothstep(0.85, 1.0, fract(k));   // cross-fade over the last 15% of each period
  return mix(underPalette(i0), underPalette(i1), e) * UNDER_POWER;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  uTime = iTime;
  // border: follows a horizontal drag; until then it sweeps slowly back and forth
  float g = 0.5 + 0.5 * sin(iTime * 6.2831853 / SWEEP_SECONDS);
  if (dragged()) g = clamp(iMouse.x / iResolution.x, 0.0, 1.0);
  uBorder = mix(0.75, -0.75, g);
  uUnderCol = underColor(iTime);

  vec2 uv = (fragCoord - 0.5 * uRes) / uRes.y * 2.0;

  // camera: slowly gliding over the cloud sea
  float tt = uTime;
  vec3 ro = vec3(sin(tt * 0.05) * 3.0, 7.2 + sin(tt * 0.13) * 0.25, tt * uSpeed);
  float yaw   = sin(tt * 0.031) * 0.05;
  float pitch = -0.08 + sin(tt * 0.07) * 0.01;
  vec3 fw = normalize(vec3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)));
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(uv.x * rt + uv.y * up + 2.0 * fw);

  // border: passes a little ahead of the camera and runs to the horizon along uBorder
  pivot = vec2(ro.x, ro.z + 35.0);
  bDir = vec2(sin(uBorder), cos(uBorder));
  bNormal = vec2(bDir.y, -bDir.x);
  underSrc = normalize(vec3(0.25, -1.0, 0.35));

  float dither = fract(52.9829189 * fract(dot(fragCoord, vec2(0.06711056, 0.00583715))) + uTime * 7.3);

  vec3 bg = sky(rd);
  vec3 col = vec3(0.0);
  float T = 1.0;
  float tAir = 60.0;   // how far to look for light shafts

  if (rd.y < 0.0) {
    float tEnter = (CLOUD_TOP - ro.y) / rd.y;
    float tExit  = min((CLOUD_BOT - ro.y) / rd.y, MAX_DIST);
    tAir = min(tEnter, 60.0);
    vec3 haze = hazeColor(rd);
    bg = below(ro, rd, (OCEAN_Y - ro.y) / rd.y);

    if (tEnter < MAX_DIST) {
      vec3 ambDay   = vec3(0.11, 0.28, 0.70) * 0.95 + vec3(0.66, 0.80, 0.96) * 0.08;
      vec3 ambNight = vec3(0.01, 0.015, 0.035);

      float t = tEnter + (0.035 + tEnter * 0.008) * dither;
      float tFirst = -1.0;

      for (int i = 0; i < MARCH_STEPS; i++) {
        if (t > tExit || T < 0.015) break;
        vec3 p = ro + rd * t;
        float dt = 0.035 + t * 0.008;
        bool lod = t < 85.0;
        float cov = coverage(p.xz, 3);
        float sdf = cloudSDF(p, cov, lod);
        if (sdf > NOISE_AMP + 0.05) {
          t += max(dt, sdf - NOISE_AMP);
          continue;
        }
        float d = densityFromSDF(p, sdf, lod);

        if (d > 0.002) {
          if (tFirst < 0.0) tFirst = t;
          float y01 = (p.y - CLOUD_BOT) / (CLOUD_TOP - CLOUD_BOT);
          float powder = 1.0 - exp(-d * EXTINCTION * 2.2);
          float dk = dayAt(p.xz);
          vec3 S = vec3(0.0);

          // day: sun from above
          if (dk > 0.01) {
            float sk = sunK(p.xz);
            sunDir = daySunDir(sk);
            float od = lightMarch(p, cov) * EXTINCTION;
            float c0 = dot(rd, sunDir);
            float ms = exp(-od) * mix(hg(c0, 0.65), hg(c0, -0.2), 0.35)
                     + 0.45 * exp(-od * 0.25)   * mix(hg(c0, 0.39), hg(c0, -0.12), 0.35)
                     + 0.18 * exp(-od * 0.0625) * mix(hg(c0, 0.23), hg(c0, -0.07), 0.35);
            vec3 amb = mix(ambDay * 0.2, ambDay, y01) * (0.55 + 0.45 * powder);
            S += dk * (daySunCol(sk) * ms * 5.5 * mix(0.5, 1.0, powder) + amb * mix(0.55, 1.0, sk));
          }
          // night: sun from below; clouds glow from inside, stronger toward the bottom
          if (dk < 0.99) {
            sunDir = underSrc;
            float od = lightMarch(p, cov) * EXTINCTION;
            float ms = exp(-od) * 0.45
                     + 0.10 * exp(-od * 0.3)
                     + 0.02 * exp(-od * 0.08);
            float rim = (1.0 - powder) * (1.0 - y01) * 0.8;          // thin edges let more light through
            S += (1.0 - dk) * (uUnderCol * ms * (2.6 + rim * 4.0) + ambNight * (0.4 + 0.6 * y01));
          }

          float sigma = d * EXTINCTION;
          float Tr = exp(-sigma * dt);
          col += T * S * (1.0 - Tr);
          T *= Tr;
        } else {
          dt *= 1.3;
        }
        t += dt;
      }

      // aerial perspective
      float tf = tFirst < 0.0 ? tEnter : tFirst;
      float fog = exp(-pow(tf / (MAX_DIST * 0.5), 2.0));
      col = mix(haze * (1.0 - T), col, fog);
      bg  = mix(haze, bg, fog);
      if (tExit >= MAX_DIST) {
        bg = mix(bg, haze, smoothstep(MAX_DIST * 0.55, MAX_DIST, tEnter));
      }
    } else {
      bg = haze;
    }
  } else {
    bg = mix(bg, hazeColor(rd), exp(-rd.y * 40.0) * 0.6);
  }

  col += T * bg;
  col += lightShafts(ro, rd, tAir, dither);

  col = aces(col * 0.7);
  col = pow(col, vec3(1.0 / 2.2));

  vec2 q = fragCoord / uRes;
  col *= 0.75 + 0.25 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.2);
  col += (hash12(fragCoord + fract(uTime) * 100.0) - 0.5) / 255.0;

  fragColor = vec4(col, 1.0);
}
