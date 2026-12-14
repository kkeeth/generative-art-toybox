// ---------------------------------------------------------------
//  planetrise
//
//  A giant ringed planet rises from the horizon of a sea of clouds.
//  As the sun sets, Earth's shadow climbs up the planet, its edge
//  streaked by the shadows of the cloud tops and fringed with sunset red.
//  After sunset the still-sunlit planet lights the cloud sea; deep in
//  the shadow it glows a dim copper, like an eclipsed moon.
//
//  Drag horizontally to set the sun (left = before dusk, right = night).
//  The planet's colours cycle every few seconds.
// ---------------------------------------------------------------

// ---- Settings -------------------------------------------------
#define MARCH_STEPS    180    // raymarch steps through the clouds; lower to ~120 if slow
#define SWEEP_SECONDS  90.0   // seconds for one dusk <-> night cycle
#define PLANET_SECONDS 20.0   // seconds between changes of the planet's colours
#define PLANET_SIZE    0.40   // apparent radius of the planet (radians)
#define PLANETSHINE    1.0    // strength of planetshine on the clouds
const float uCoverage = 0.62; // cloud amount
const float uSpeed    = 0.6;  // flight speed over the clouds
// ----------------------------------------------------------------

// Values that the p5.js version passed in from JavaScript; set by setupScene() at the start of mainImage
#define uRes iResolution.xy
float uTime;
vec3  uSunDir;
vec3  uSunCol;     // sunlight reaching the cloud sea (0 after sunset)
vec3  uZenith;
vec3  uHorizon;
float uBelt;       // Earth's shadow band and the pink band above it
float uStars;
float uExposure;
vec3  uPlanetDir;
float uPlanetR;
vec3  uPLDir;      // direction of planetshine on the clouds
vec3  uPLCol;      // planetshine colour x strength
vec3  uB0;
vec3  uB1;
vec3  uB2;
vec3  uB3;
vec3  uAtmos;
vec3  uRingCol;

#define CLOUD_BOT   0.0
#define CLOUD_TOP   4.0
#define OCEAN_Y   -14.0
#define MAX_DIST  170.0
#define EXTINCTION  3.2
#define RE   14.0
#define PD   20.0

vec3 sunDir;   // light direction used by lightMarch (swapped per light)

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

// ---- Earth's shadow -------------------------------------------
// Is the point inside Earth's shadow (a cylinder pointing away from the sun)? 1 = lit / 0 = shadow.
// The cloud tops on the horizon make the shadow edge ragged and streaky.
// red: how much reddened sunset light a lit point near the edge receives
float earthShadow(vec3 P, out float red) {
  red = 0.0;
  vec3 ax = -uSunDir;
  vec3 q = P - vec3(0.0, -RE, 0.0);
  float al = dot(q, ax);
  if (al < 0.0) return 1.0;
  vec3 pv = q - ax * al;
  float pr = length(pv);
  vec3 u = normalize(cross(ax, vec3(0.0, 1.0, 0.0)));
  vec3 v = cross(ax, u);
  float th = atan(dot(pv, v), dot(pv, u));
  // cloud-top height variation by angle
  float n = noise2(vec2(th * 45.0, 1.3)) * 0.6 + noise2(vec2(th * 150.0, 7.1)) * 0.4;
  float rEff = RE * (1.0 + 0.04 * (n - 0.5)) + 0.12;
  // cloud-top shadow streaks reach far from the edge into the lit side
  float ray = smoothstep(0.5, 0.8, noise2(vec2(th * 90.0, 4.2)));
  float rayK = ray * (1.0 - smoothstep(rEff, rEff + 3.5, pr)) * 0.55;
  red = 1.0 - smoothstep(rEff, rEff + 2.4, pr);
  return smoothstep(rEff - 0.08, rEff + 0.3, pr) * (1.0 - rayK);
}

// ---- Planet ---------------------------------------------------
vec3 pAxis() { return normalize(vec3(-0.35, 1.0, 0.25)); }

// Ring density (r is distance in planet radii)
float ringDensity(float r) {
  if (r < 1.35 || r > 1.95) return 0.0;
  float d = smoothstep(1.35, 1.42, r) * smoothstep(1.95, 1.86, r);
  d *= 0.4 + 0.6 * noise2(vec2(r * 30.0, 0.5));
  d *= 0.75 + 0.25 * noise2(vec2(r * 70.0, 2.5));
  d *= smoothstep(0.012, 0.035, abs(r - 1.66));   // ring gap
  return d * 0.6;
}

// Sunlight on the planet (white, outside the atmosphere); red at the shadow's edge, copper inside it
vec3 planetLight(vec3 P) {
  float red;
  float lit = earthShadow(P, red);
  vec3 sunW = vec3(1.0, 0.96, 0.9) * 2.4;
  vec3 dusky = mix(sunW, vec3(1.0, 0.36, 0.16) * 2.0, red * red);
  vec3 copper = vec3(0.42, 0.10, 0.04) * 0.06;
  return mix(copper, dusky, lit);
}

vec3 bandColor(vec3 N) {
  vec3 A = pAxis();
  // slow rotation about the axis
  float a = uTime * 0.012;
  vec3 Nr = N * cos(a) + cross(A, N) * sin(a) + A * dot(A, N) * (1.0 - cos(a));
  float lat = dot(Nr, A);
  float w = (fbm3(Nr * 2.2, 4) - 0.5) * 1.5 + (fbm3(Nr * 7.0 + 3.0, 3) - 0.5) * 0.3;
  float k = lat * 6.5 + w;
  vec3 c = mix(uB0, uB1, smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(k * 2.0)));
  c = mix(c, uB2, smoothstep(0.55, 0.92, 0.5 + 0.5 * sin(k * 3.1 + 1.3)) * 0.8);
  c = mix(c, uB3, smoothstep(0.62, 0.95, 0.5 + 0.5 * sin(k * 1.3 + 2.0)) * 0.7);
  // a big storm
  vec3 sp = normalize(vec3(0.55, -0.25, -0.8));
  float sd = length((Nr - sp) * vec3(1.0, 2.2, 1.0));
  c = mix(c, uB2 * 1.05, smoothstep(0.2, 0.1, sd) * 0.8);
  c = mix(c, uB3, smoothstep(0.08, 0.0, abs(sd - 0.16)) * 0.5);
  return c;
}

// Planet and rings. rgb = colour, a = coverage
vec4 planet(vec3 rd) {
  vec3 C = uPlanetDir * PD;
  float R = PD * sin(uPlanetR);
  vec3 A = pAxis();
  float b = dot(rd, C);
  float d2 = dot(C, C) - b * b;
  float dp = sqrt(max(d2, 0.0));
  float aa = PD * 0.0018;

  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float tP = 1e9;

  // body
  float cover = smoothstep(R + aa, R - aa, dp);
  if (cover > 0.0) {
    tP = b - sqrt(max(R * R - d2, 0.0));
    vec3 P = rd * tP;
    vec3 N = normalize(P - C);
    float ndl = dot(N, uSunDir);
    float diff = smoothstep(-0.06, 0.7, ndl);
    float mu = max(dot(N, -rd), 0.0);
    // ring shadow
    float dl = dot(uSunDir, A);
    float ringSh = 1.0;
    if (abs(dl) > 1e-3) {
      float tt = dot(C - P, A) / dl;
      if (tt > 0.0) ringSh = 1.0 - 0.75 * ringDensity(length(P + uSunDir * tt - C) / R);
    }
    vec3 L = planetLight(P);
    vec3 alb = bandColor(N);
    vec3 c = alb * L * diff * ringSh * (0.55 + 0.45 * pow(mu, 0.5));
    // atmospheric rim light
    float rim = pow(1.0 - mu, 3.0);
    c += uAtmos * rim * (0.08 + 0.5 * diff) * dot(L, vec3(0.3));
    col = c;
    alpha = cover;
  }

  // atmospheric glow outside the limb
  float halo = exp(-max(dp - R, 0.0) / (R * 0.025)) * (1.0 - cover);
  vec3 Ph = C + normalize(rd * b - C) * R;
  col += uAtmos * halo * 0.25 * smoothstep(-0.2, 0.6, dot(normalize(Ph - C), uSunDir)) * dot(planetLight(Ph), vec3(0.3));
  alpha = max(alpha, halo * 0.15);

  // rings
  float rdA = dot(rd, A);
  if (abs(rdA) > 1e-4) {
    float tR = dot(C, A) / rdA;
    if (tR > 0.0) {
      vec3 X = rd * tR;
      float r = length(X - C) / R;
      float dens = ringDensity(r);
      if (dens > 0.0) {
        // planet shadow
        vec3 oc = X - C;
        float bb = dot(oc, uSunDir);
        float cc = dot(oc, oc) - R * R;
        float sh = (bb < 0.0 && bb * bb - cc > 0.0) ? 0.0 : 1.0;
        vec3 rc = uRingCol * planetLight(X) * sh * (0.35 + 0.4 * abs(dot(uSunDir, A)));
        // only the part of the ring in front hides the planet
        float front = (tR < tP) ? 1.0 : (1.0 - cover);
        col = mix(col, rc, dens * front);
        alpha = max(alpha, dens * front);
      }
    }
  }
  return vec4(col, alpha);
}

// ---- Sky ------------------------------------------------------
vec3 skyBase(vec3 rd) {
  float h = max(rd.y, 0.0);
  vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-h * 6.5));
  vec2 hz = normalize(rd.xz + 1e-5);
  // warmer horizon toward the sun (behind, to the right)
  float sideK = pow(max(dot(hz, normalize(uSunDir.xz)), 0.0), 2.0);
  c = mix(c, c * vec3(1.3, 1.0, 0.8), sideK * (1.0 - h) * 0.6);
  // opposite the sun: Earth's blue shadow band rises from the horizon, with a pink band above
  float anti = smoothstep(-0.3, 1.0, dot(hz, normalize(-uSunDir.xz)));
  float edge = clamp(-uSunDir.y * 0.9, 0.0, 0.5) + 0.015;
  c = mix(c, c * vec3(0.45, 0.55, 0.85), uBelt * anti * smoothstep(edge + 0.02, edge - 0.02, rd.y));
  c += vec3(0.55, 0.24, 0.30) * uBelt * anti * exp(-pow((rd.y - edge - 0.07) / 0.09, 2.0)) * 0.32;
  return c;
}

vec3 stars(vec3 rd) {
  if (uStars <= 0.0 || rd.y <= 0.0) return vec3(0.0);
  vec3 p = rd * 130.0;
  vec3 id = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash13(id);
  vec3 col = vec3(0.0);
  if (h > 0.990) {
    vec3 off = (vec3(hash13(id + 1.7), hash13(id + 3.1), hash13(id + 7.3)) - 0.5) * 0.5;
    float dd = length(f - off);
    float b = (h - 0.990) / 0.010;
    float tw = 0.65 + 0.35 * sin(uTime * (1.5 + h * 4.0) + h * 300.0);
    vec3 tint = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), hash13(id + 9.9));
    col = tint * exp(-dd * dd * 22.0) * (0.15 + b * b * 1.4) * tw;
  }
  return col * uStars * smoothstep(0.0, 0.2, rd.y);
}

// Haze near the horizon (where the distant cloud sea fades out)
vec3 hazeColor(vec3 rd) {
  vec3 hd = normalize(vec3(rd.x, 0.015, rd.z));
  vec3 c = skyBase(hd);
  c = mix(c, c * 0.85 + uSunCol * 0.12, 0.5);
  // distant cloud sea lit by the planet
  c += uPLCol * 0.06 * (0.4 + 0.6 * pow(max(dot(hd, normalize(vec3(uPLDir.x, 0.0, uPLDir.z))), 0.0), 4.0));
  return c;
}

// ---- Ocean ----------------------------------------------------
vec3 ocean(vec3 ro, vec3 rd, float t) {
  vec3 p = ro + rd * t;
  vec2 w = p.xz * 1.6;
  float e = 0.05;
  float h0 = fbm2(w + uTime * 0.25, 3);
  float hx = fbm2(w + vec2(e, 0.0) + uTime * 0.25, 3);
  float hz = fbm2(w + vec2(0.0, e) + uTime * 0.25, 3);
  vec3 n = normalize(vec3(-(hx - h0) / e * 0.06, 1.0, -(hz - h0) / e * 0.06));
  float skyOcc = 1.0 - 0.75 * smoothstep(0.1, 0.7, coverage(p.xz, 2));
  vec3 r = reflect(rd, n);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, -rd), 0.0), 5.0);
  vec3 water = vec3(0.003, 0.03, 0.075) * (uSunCol + uPLCol) * 0.3 + vec3(0.005, 0.04, 0.10) * skyOcc * dot(uZenith, vec3(1.5));
  vec3 col = mix(water, skyBase(r) * skyOcc * 0.7, fres);
  col += (uSunCol * pow(max(dot(r, uSunDir), 0.0), 180.0) + uPLCol * pow(max(dot(r, uPLDir), 0.0), 30.0) * 0.3) * 2.0;
  float depth = (CLOUD_BOT - OCEAN_Y) / max(-rd.y, 0.05);
  vec3 air = mix(uZenith, uHorizon, 0.25) * 0.35 * (0.4 + 0.6 * skyOcc);
  return mix(air, col, exp(-depth * 0.02));
}

// ---- Finishing ------------------------------------------------
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

// ---- Scene setup (done in JavaScript in the p5.js version) ----
// smoothstep that also works when a > b
float sstep(float a, float b, float x) {
  float t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

// Sky colours (linear): 0 night / 1 twilight / 2 sunset / 3 golden hour / 4 day
void skyKey(int k, out vec3 z, out vec3 h) {
  if (k == 0)      { z = vec3(0.003, 0.007, 0.022); h = vec3(0.012, 0.020, 0.045); }
  else if (k == 1) { z = vec3(0.030, 0.060, 0.180); h = vec3(0.300, 0.240, 0.330); }
  else if (k == 2) { z = vec3(0.060, 0.090, 0.260); h = vec3(0.700, 0.420, 0.380); }
  else if (k == 3) { z = vec3(0.090, 0.190, 0.460); h = vec3(0.900, 0.640, 0.460); }
  else             { z = vec3(0.110, 0.280, 0.700); h = vec3(0.660, 0.800, 0.960); }
}

// Blend sky colours by sun elevation e
void skyAt(float e, out vec3 z, out vec3 h) {
  float E[7];
  E[0] = -1.0; E[1] = -0.28; E[2] = -0.12; E[3] = 0.0; E[4] = 0.12; E[5] = 0.35; E[6] = 1.0;
  int K[7];
  K[0] = 0; K[1] = 0; K[2] = 1; K[3] = 2; K[4] = 3; K[5] = 4; K[6] = 4;
  skyKey(0, z, h);
  for (int i = 0; i < 6; i++) {
    if (e >= E[i] && e <= E[i + 1]) {
      float t = sstep(0.0, 1.0, (e - E[i]) / (E[i + 1] - E[i]));
      vec3 z0, h0, z1, h1;
      skyKey(K[i], z0, h0);
      skyKey(K[i + 1], z1, h1);
      z = mix(z0, z1, t);
      h = mix(h0, h1, t);
    }
  }
}

// Planet colours (linear): 4 band colours, atmosphere rim, rings
void planetPalette(int i, out vec3 b[4], out vec3 atm, out vec3 rng) {
  if (i == 0) {   // amber
    b[0] = vec3(0.701, 0.359, 0.133);
    b[1] = vec3(0.399, 0.139, 0.038);
    b[2] = vec3(0.891, 0.730, 0.476);
    b[3] = vec3(0.157, 0.046, 0.013);
    atm = vec3(1.000, 0.586, 0.284);
    rng = vec3(0.812, 0.652, 0.442);
  }
  else if (i == 1) {   // jade
    b[0] = vec3(0.160, 0.488, 0.442);
    b[1] = vec3(0.024, 0.177, 0.251);
    b[2] = vec3(0.632, 0.812, 0.723);
    b[3] = vec3(0.008, 0.051, 0.096);
    atm = vec3(0.280, 0.752, 1.000);
    rng = vec3(0.573, 0.752, 0.723);
  }
  else if (i == 2) {   // coral
    b[0] = vec3(0.875, 0.284, 0.205);
    b[1] = vec3(0.442, 0.070, 0.101);
    b[2] = vec3(0.966, 0.694, 0.560);
    b[3] = vec3(0.145, 0.019, 0.062);
    atm = vec3(1.000, 0.359, 0.359);
    rng = vec3(0.891, 0.632, 0.560);
  }
  else {   // indigo
    b[0] = vec3(0.101, 0.170, 0.694);
    b[1] = vec3(0.019, 0.038, 0.267);
    b[2] = vec3(0.560, 0.639, 0.941);
    b[3] = vec3(0.004, 0.008, 0.096);
    atm = vec3(0.284, 0.399, 1.000);
    rng = vec3(0.586, 0.639, 0.859);
  }
}

// The planet's colours cycle over time (cross-fading over the last 15%)
void planetColors(float t) {
  float k = t / PLANET_SECONDS;
  int i0 = int(mod(floor(k), 4.0));
  int i1 = int(mod(floor(k) + 1.0, 4.0));
  float e = smoothstep(0.85, 1.0, fract(k));
  vec3 a[4], c[4];
  vec3 atA, atB, rgA, rgB;
  planetPalette(i0, a, atA, rgA);
  planetPalette(i1, c, atB, rgB);
  uB0 = mix(a[0], c[0], e);
  uB1 = mix(a[1], c[1], e);
  uB2 = mix(a[2], c[2], e);
  uB3 = mix(a[3], c[3], e);
  uAtmos = mix(atA, atB, e);
  uRingCol = mix(rgA, rgB, e);
}

// Earth's shadow as in the main shader, without streaks
float earthLitSimple(vec3 P, vec3 sun) {
  vec3 ax = -sun;
  vec3 q = P + vec3(0.0, RE, 0.0);
  float al = dot(q, ax);
  if (al < 0.0) return 1.0;
  return sstep(RE - 0.1, RE + 0.4, length(q - ax * al));
}

// Planetshine on the clouds: count how much of the visible face is sunlit
void planetShine(vec3 sun, vec3 albedo) {
  vec3 pdir = uPlanetDir;
  vec3 C = pdir * PD;
  float R = PD * sin(uPlanetR);
  vec3 right = normalize(vec3(pdir.z, 0.0, -pdir.x));
  vec3 up = normalize(vec3(-pdir.x * pdir.y, 1.0 - pdir.y * pdir.y, -pdir.z * pdir.y));
  float sum = 0.0;
  float n = 0.0;
  vec3 cen = vec3(0.0);
  for (int j = -3; j <= 3; j++) {
    for (int i = -3; i <= 3; i++) {
      float x = float(i) / 3.5;
      float y = float(j) / 3.5;
      float r2 = x * x + y * y;
      if (r2 > 1.0) continue;
      n += 1.0;
      vec3 N = x * right + y * up - sqrt(1.0 - r2) * pdir;
      vec3 P = C + N * R;
      if (P.y < 0.0) continue;   // below the horizon is hidden
      float w = max(dot(N, sun), 0.0) * earthLitSimple(P, sun);
      sum += w;
      cen += P * w;
    }
  }
  vec3 dir = sum > 0.0 ? normalize(cen) : vec3(0.0, 0.2, 1.0);
  uPLDir = normalize(vec3(dir.x, max(dir.y, 0.08), dir.z));
  uPLCol = albedo * (sum / n) * 1.8 * PLANETSHINE;
}

// True once the mouse has been dragged (a plain click does not count).
// iMouse.xy is the last drag position, abs(iMouse.zw) where the press started.
bool dragged() {
  return length(iMouse.xy - abs(iMouse.zw)) > 4.0;
}

// g: 0 = before dusk / 1 = night
void setupScene(float g) {
  uPlanetDir = normalize(vec3(0.1, -0.08, 1.0));
  uPlanetR = PLANET_SIZE;

  float e = mix(0.3, -0.45, g);   // sun elevation
  float az = 3.14159265 - 0.38;   // the sun is behind, to the right
  uSunDir = vec3(sin(az) * cos(e), sin(e), cos(az) * cos(e));

  // sun on the cloud sea: redder when low, gone once it sets
  float sunI = sstep(-0.035, 0.05, e) * 3.0;
  uSunCol = mix(vec3(1.0, 0.5, 0.24), vec3(1.0, 0.94, 0.86), sstep(0.0, 0.3, e)) * sunI;

  skyAt(e, uZenith, uHorizon);
  uBelt = sstep(0.12, 0.0, e) * (1.0 - sstep(-0.12, -0.3, e));
  uStars = sstep(-0.08, -0.3, e);
  uExposure = 0.7 + (1.7 - 0.7) * sstep(-0.05, -0.3, e);

  planetColors(uTime);
  planetShine(uSunDir, (uB0 + uB1 + uB2 + uB3) * 0.25);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  uTime = iTime;
  // sun elevation: follows a horizontal drag; until then it cycles slowly between dusk and night
  float g = 0.5 - 0.5 * cos(iTime * 6.2831853 / SWEEP_SECONDS);
  if (dragged()) g = clamp(iMouse.x / iResolution.x, 0.0, 1.0);
  setupScene(g);

  vec2 uv = (fragCoord - 0.5 * uRes) / uRes.y * 2.0;

  // camera: slowly gliding over the cloud sea, planet ahead
  float tt = uTime;
  vec3 ro = vec3(sin(tt * 0.05) * 3.0, 7.2 + sin(tt * 0.13) * 0.25, tt * uSpeed);
  float yaw   = sin(tt * 0.031) * 0.04;
  float pitch = 0.02 + sin(tt * 0.07) * 0.01;
  float roll  = sin(tt * 0.043) * 0.01;
  vec3 fw = normalize(vec3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)));
  vec3 rt = normalize(cross(vec3(sin(roll), cos(roll), 0.0), fw));
  vec3 up = cross(fw, rt);
  vec3 rd = normalize(uv.x * rt + uv.y * up + 2.0 * fw);

  float dither = fract(52.9829189 * fract(dot(fragCoord, vec2(0.06711056, 0.00583715))) + uTime * 7.3);

  vec3 bg = skyBase(rd);
  vec3 col = vec3(0.0);
  float T = 1.0;

  if (rd.y < 0.0) {
    float tEnter = (CLOUD_TOP - ro.y) / rd.y;
    float tExit  = min((CLOUD_BOT - ro.y) / rd.y, MAX_DIST);
    vec3 haze = hazeColor(rd);
    bg = ocean(ro, rd, (OCEAN_Y - ro.y) / rd.y);

    if (tEnter < MAX_DIST) {
      vec3 ambTop = uZenith * 0.95 + uHorizon * 0.08;
      vec3 ambBot = uZenith * 0.18 + vec3(0.004, 0.008, 0.016);
      bool useSun = dot(uSunCol, vec3(1.0)) > 0.01;
      bool usePl  = dot(uPLCol, vec3(1.0)) > 0.01;
      float cS = dot(rd, uSunDir);
      float cP = dot(rd, uPLDir);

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
          vec3 S = mix(ambBot, ambTop, smoothstep(0.0, 1.0, y01)) * (0.55 + 0.45 * powder);

          // sun (behind, to the right)
          if (useSun) {
            sunDir = uSunDir;
            float od = lightMarch(p, cov) * EXTINCTION;
            float ms = exp(-od) * mix(hg(cS, 0.65), hg(cS, -0.2), 0.35)
                     + 0.45 * exp(-od * 0.25)   * mix(hg(cS, 0.39), hg(cS, -0.12), 0.35)
                     + 0.18 * exp(-od * 0.0625) * mix(hg(cS, 0.23), hg(cS, -0.07), 0.35);
            S += uSunCol * ms * 5.5 * mix(0.5, 1.0, powder);
          }
          // planet (ahead): silver linings on the clouds
          if (usePl) {
            sunDir = uPLDir;
            float od = lightMarch(p, cov) * EXTINCTION;
            float ms = exp(-od) * mix(hg(cP, 0.7), hg(cP, -0.15), 0.3)
                     + 0.45 * exp(-od * 0.25)   * mix(hg(cP, 0.42), hg(cP, -0.09), 0.3)
                     + 0.18 * exp(-od * 0.0625) * mix(hg(cP, 0.25), hg(cP, -0.05), 0.3);
            S += uPLCol * ms * 5.5 * mix(0.5, 1.0, powder);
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
    vec4 pl = planet(rd);
    // the planet is beyond the atmosphere, so sky light adds on top (its shadow is never pitch black)
    bg = bg * (1.0 - 0.55 * pl.a) + stars(rd) * (1.0 - pl.a) + pl.rgb * pl.a;
    // the lower part sinks into the haze over the cloud sea
    bg = mix(bg, hazeColor(rd), exp(-rd.y * 30.0) * 0.75);
  }

  col += T * bg;

  col = aces(col * uExposure);
  col = pow(col, vec3(1.0 / 2.2));

  vec2 q = fragCoord / uRes;
  col *= 0.75 + 0.25 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.2);
  col += (hash12(fragCoord + fract(uTime) * 100.0) - 0.5) / 255.0;

  fragColor = vec4(col, 1.0);
}
