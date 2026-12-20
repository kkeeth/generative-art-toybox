// ---------------------------------------------------------------
//  giants of the deep
//
//  Low-poly whales glide together through a calm, glowing blue sea: a
//  blue whale, a slender fin whale with its pale right jaw, and a sperm
//  whale with its great square head, followed by her calf. Light falls
//  from the surface far above as soft shafts and drifts over their
//  faceted backs, while glowing specks stream past.
//
//  Drag horizontally to look at them from another side.
// ---------------------------------------------------------------

// ---- Settings -------------------------------------------------
#define STROKE_SECONDS  6.0   // one beat of the flukes at cruising speed (each whale varies)
#define FLUKE_AMP       0.34  // how far the tails swing up and down
#define LOOP_SECONDS    75.0  // time for a whale to swim once around its loop
#define SPEED_CHANGE    0.45  // how much they speed up and glide (0 = steady)
#define DRIFT           0.12  // how fast the water itself drifts
#define LIGHT_SHAFTS    1.0   // strength of the faint light columns (0 = none)
#define SUN_BEAMS       1.0   // bright beams from the surface that come and go (0 = none)
#define BEAM_EVERY      14.0  // roughly how often a beam comes (seconds)
#define CAUSTICS        1.0   // light ripples on the whales' backs (0 = none)
#define SNOW            1.0   // marine snow amount (0 = none)
// ----------------------------------------------------------------

// Loops start at ZERO (always 0, but unknown to the compiler) so they are not
// unrolled, and the scene is evaluated from as few call sites as possible.
#define ZERO min(iFrame, 0)

#define PI  3.14159265
#define TAU 6.28318531

// every whale is modelled at the same size (local space: x forward, snout at
// +HALF_L) and then scaled; the species changes the proportions
#define BODY_L  6.0
#define HALF_L  3.0
#define BODY_R  0.46
#define SURFACE_Y 7.0
#define NUM_WHALES 4
#define RINGS 14.0     // rings along the body (fewer = chunkier facets)
#define SIDES 10.0     // faces around the body

#define BLUE  0
#define FIN   1
#define SPERM 2

// palette (linear): calm, glowing aquarium blues
const vec3 DEEP    = vec3(0.004, 0.022, 0.070);
const vec3 MID     = vec3(0.012, 0.085, 0.200);
const vec3 SHALLOW = vec3(0.080, 0.380, 0.560);
const vec3 SUNCOL  = vec3(0.550, 0.900, 1.000);
const vec3 GLOW    = vec3(0.300, 0.850, 1.000);  // soft rim light around the whales
const vec3 SUN     = vec3(0.258, 0.927, 0.272);  // normalized, light from above

// blue whale
const vec3 BLUE_BACK   = vec3(0.180, 0.420, 0.800);
const vec3 BLUE_BELLY  = vec3(0.600, 0.780, 0.920);
// fin whale
const vec3 FIN_BACK    = vec3(0.140, 0.230, 0.420);
const vec3 FIN_BELLY   = vec3(0.820, 0.900, 0.950);
// sperm whale
const vec3 SPERM_SKIN  = vec3(0.250, 0.290, 0.420);
const vec3 SPERM_PALE  = vec3(0.700, 0.760, 0.860);

// the whales, filled in once per pixel
vec3  wPos[NUM_WHALES];
float wYaw[NUM_WHALES];
float wPitch[NUM_WHALES];
float wRoll[NUM_WHALES];
float wAmp[NUM_WHALES];
float wPhase[NUM_WHALES];
float wScale[NUM_WHALES];
int   wKind[NUM_WHALES];

// the whale being evaluated
float gT;
float gPhase;
float gAmp;
int   gKind;

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
}
float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x),
               mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}
float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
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

float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
    vec3 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h) - r;
}

// ---- the whales -----------------------------------------------
// u runs from the snout (0) to the fluke root (1)

// height of the spine: the rear of the body swings up and down
float spineY(float u) {
    return gAmp * pow(u, 2.6) * sin(gPhase - 3.0 * u) + 0.03 * sin(gPhase + 1.2);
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
    } else {
        // rorquals: long head, long slender body; the fin whale is slimmer and sharper
        float fin = gKind == FIN ? 1.0 : 0.0;
        float f = min(u / mix(0.30, 0.28, fin), 1.0);
        float front = pow(f * (2.0 - f), mix(0.75, 0.90, fin));
        float back = mix(1.0, 0.07, pow(smoothstep(0.40, 1.0, u), 0.8));
        float r = BODY_R * mix(1.0, 0.86, fin) * front * back + 0.002;
        // flat, U-shaped head; the tail stock is tall and narrow
        ry = r * mix(0.78, 1.0, smoothstep(0.05, 0.35, u)) * mix(1.0, 1.5, smoothstep(0.68, 0.95, u));
        rz = r * mix(mix(1.20, 1.05, fin), 1.0, smoothstep(0.08, 0.40, u)) * mix(1.0, 0.5, smoothstep(0.68, 0.95, u));
    }
    return vec2(ry, rz);
}

vec3 toLocal(vec3 p, int i) {
    vec3 q = p - wPos[i];
    q.xz = rot(wYaw[i]) * q.xz;
    q = vec3(-q.x, q.y, -q.z);          // the whales face world -x
    q.xy = rot(wPitch[i]) * q.xy;
    q.yz = rot(wRoll[i]) * q.yz;       // lean into the turns
    return q / wScale[i];
}

// one ring of the body: spine height, half height above and below, half width
vec4 ring(float u) {
    vec2 r = radii(u);
    float top, bot;
    if (gKind == SPERM) {
        top = 1.0 + 0.22 * exp(-pow((u - 0.62) / 0.06, 2.0));   // the hump
        bot = 1.0;
    } else {
        float hd = 1.0 - smoothstep(0.15, 0.45, u);
        top = 1.0 - 0.22 * hd;    // flat top of the head
        bot = 1.0 + 0.12 * hd;    // deep lower jaw
    }
    return vec4(spineY(u), r.x * top, r.x * bot, r.y);
}

// angle around the body (0 at the side, PI/2 on the back) and the polygon "radius"
float polyAngle(vec2 c, vec4 R) {
    vec2 e = c / vec2(c.x > 0.0 ? R.y : R.z, R.w);
    return atan(e.x, e.y);
}
float polyTube(vec2 c, vec4 R) {
    float ry = c.x > 0.0 ? R.y : R.z;
    vec2 e = c / vec2(ry, R.w);
    float sector = TAU / SIDES;
    float a2 = mod(atan(e.x, e.y), sector) - 0.5 * sector;   // a flat face on the back and belly
    float k = length(e) * cos(a2) / cos(0.5 * sector);
    return (k - 1.0) * min(ry, R.w);
}

float whale(vec3 q) {
    bool sperm = gKind == SPERM;

    // body: a polygon tube. Its rings are spaced along the spine and joined by
    // straight faces, which gives the faceted, low-poly look
    float s = HALF_L - q.x;
    float u = s / BODY_L;
    float uc = clamp(u, 0.0, 1.0);
    float fu = uc * RINGS;
    float u0 = min(floor(fu), RINGS - 1.0) / RINGS;
    vec4 R = mix(ring(u0), ring(u0 + 1.0 / RINGS), fu - u0 * RINGS);
    vec2 c = vec2(q.y - R.x, q.z);
    float d = polyTube(c, R);
    if (s < 0.0) d = length(vec3(s, c));
    if (u > 1.0) d = max(d, (u - 1.0) * BODY_L);

    if (sperm) {
        // narrow lower jaw tucked under the head
        vec2 r0 = radii(0.05), r1 = radii(0.30);
        vec3 a = vec3(HALF_L - 0.05 * BODY_L, spineY(0.05) - r0.x * 0.95, 0.0);
        vec3 b = vec3(HALF_L - 0.30 * BODY_L, spineY(0.30) - r1.x * 0.80, 0.0);
        d = smin(d, sdCapsule(q, a, b, 0.07), 0.10);
    } else {
        // dorsal fin: tiny on the blue whale, tall and hooked on the fin whale
        float fw = gKind == FIN ? 1.0 : 0.0;
        float uf = mix(0.76, 0.70, fw);
        vec2 rf = radii(uf);
        vec2 fp = vec2(q.x - (HALF_L - uf * BODY_L), q.y - spineY(uf) - rf.x * 0.85);
        float tri = gKind == FIN
            ? sdTri(fp, vec2(0.30, -0.06), vec2(-0.06, -0.06), vec2(-0.18, 0.22))
            : sdTri(fp, vec2(0.24, -0.06), vec2(-0.06, -0.06), vec2(-0.12, 0.13));
        float th = 0.028 * (1.0 - clamp(fp.y / 0.2, 0.0, 1.0)) + 0.006;
        d = smin(d, max(tri, abs(q.z) - th), 0.06);
    }

    // flippers: long and slender on the rorquals, short paddles on the sperm whale
    {
        float up = sperm ? 0.34 : 0.25;
        vec2 rp = radii(up);
        vec3 a = vec3(HALF_L - up * BODY_L, spineY(up) - rp.x * 0.45, rp.y * 0.72);
        vec3 dir = normalize(vec3(-0.55, -0.50 + 0.10 * sin(gPhase + 0.6), 0.66));
        vec3 pa = vec3(q.x, q.y, abs(q.z)) - a;
        float len = sperm ? 0.45 : (gKind == FIN ? 0.70 : 0.80);
        float h = clamp(dot(pa, dir) / len, 0.0, 1.0);
        vec3 v = pa - dir * h * len;
        vec3 nf = normalize(cross(dir, vec3(1.0, 0.0, 0.0)));  // the flat side of the flipper
        float vn = dot(v, nf);
        float vo = length(v - nf * vn);
        float rw = (sperm ? 0.14 * (1.0 - 0.5 * h) : 0.10 * (1.0 - 0.75 * h)) + 0.012;
        float rt = 0.035 * (1.0 - 0.60 * h) + 0.008;
        d = smin(d, (length(vec2(vo / rw, vn / rt)) - 1.0) * rt, 0.08);
    }

    // flukes: a wide swept-back blade with a notch, pitching with the stroke
    {
        float ur = 0.965;
        float yr = spineY(ur);
        float slope = (spineY(1.0) - spineY(0.9)) / (0.1 * BODY_L);
        float a = atan(slope) + 0.28 * cos(gPhase - 3.4);
        float b = -(q.x - (HALF_L - ur * BODY_L));
        float yy = q.y - yr;
        float ca = cos(a), sa = sin(a);
        float b2 = b * ca + yy * sa;
        float y2 = -b * sa + yy * ca;
        float span = sperm ? 0.95 : (gKind == FIN ? 0.75 : 0.85);
        float z = abs(q.z) / span;
        float le = (sperm ? 0.40 : 0.50) * span * pow(z, 1.4) - 0.03;
        float chord = (sperm ? 0.40 : 0.32) * (1.0 - pow(min(z, 1.0), 1.5)) + 0.02;
        float te = le + chord - 0.09 * (1.0 - smoothstep(0.0, 0.16, z));
        float d2 = max(max(le - b2, b2 - te) * 0.8, abs(q.z) - span);
        float th = 0.05 * (1.0 - 0.8 * min(z, 1.0)) + 0.008;
        vec2 w = vec2(d2, abs(y2) - th);
        float fk = length(max(w, 0.0)) + min(max(w.x, w.y), 0.0) - 0.014;
        d = smin(d, fk, 0.07);
    }
    return d;
}

// distance to the nearest whale (x) and which one (y)
vec2 map(vec3 p) {
    vec2 res = vec2(1e9, -1.0);
    for (int i = ZERO; i < NUM_WHALES; i++) {
        // skip the detail while far from a whale's bounding sphere
        float ds = length(p - wPos[i]) - 4.1 * wScale[i];
        if (ds > 0.4) {
            if (ds < res.x) res = vec2(ds, float(i));
            continue;
        }
        gKind = wKind[i];
        gPhase = wPhase[i];
        gAmp = wAmp[i];
        float d = whale(toLocal(p, i)) * wScale[i];
        if (d < res.x) res = vec2(d, float(i));
    }
    return res;
}

// ---- the water ------------------------------------------------
vec3 water(vec3 rd) {
    float up = rd.y;
    vec3 c = mix(DEEP, MID, smoothstep(-0.5, 0.35, up));
    c = mix(c, SHALLOW * 0.6, smoothstep(0.25, 0.9, up));
    c += SUNCOL * 0.35 * pow(max(dot(rd, SUN), 0.0), 10.0);
    return c;
}

float caustic(vec2 p, float t) {
    p = mod(p, TAU) - 250.0;
    vec2 i = p;
    float c = 1.0;
    float inten = 0.005;
    for (int n = ZERO; n < 4; n++) {
        float tt = t * (1.0 - 3.5 / float(n + 1));
        i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
        c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
    }
    c /= 4.0;
    c = 1.17 - pow(c, 1.4);
    return pow(abs(c), 8.0);
}

// light columns: a pattern on the surface, projected down along the light
float shafts(vec3 ro, vec3 rd, float tmax, float jitter) {
    const int N = 28;
    float acc = 0.0;
    float len = min(tmax, 26.0);
    for (int i = ZERO; i < N; i++) {
        float ts = (float(i) + jitter) / float(N) * len;
        vec3 p = ro + rd * ts;
        vec2 uv = p.xz - SUN.xz / SUN.y * p.y;
        uv.x += gT * DRIFT * 0.3;
        float s = noise2(uv * 0.55 + vec2(0.0, gT * 0.04)) * 0.65 + noise2(uv * 1.3 - gT * 0.05) * 0.35;
        s = smoothstep(0.52, 0.85, s);
        acc += s * exp(-max(SURFACE_Y - p.y, 0.0) * 0.16);
    }
    return acc / float(N) * len / 22.0;
}

// Bright beams of sunlight that now and then reach down from the surface.
// Each beam is a line along the light; we take the point of the view ray
// closest to it, so a beam costs almost nothing.
vec3 sunBeams(vec3 ro, vec3 rd, float tmax) {
    vec3 D = -SUN;
    vec3 acc = vec3(0.0);
    for (int i = ZERO; i < 3; i++) {
        float fi = float(i);
        float period = BEAM_EVERY * (1.0 + 0.37 * fi);
        float k = gT / period + fi * 0.61;
        float cyc = floor(k), x = fract(k);
        float fade = smoothstep(0.0, 0.3, x) * smoothstep(0.75, 0.45, x);
        if (fade <= 0.0) continue;
        // where it falls this time, drifting a little while it lasts
        float h1 = hash12(vec2(cyc, fi * 7.1)), h2 = hash12(vec2(fi * 3.3, cyc + 1.7));
        vec3 P0 = vec3(mix(-8.0, 8.0, h1) + (x - 0.4) * 1.5, SURFACE_Y, mix(-11.0, -1.0, h2));
        vec3 w0 = ro - P0;
        float b = dot(rd, D), d = dot(rd, w0), e = dot(D, w0);
        float den = max(1.0 - b * b, 1e-4);
        float s = (b * e - d) / den;           // along the view ray
        float a = (e - b * d) / den;           // down the beam
        if (s < 0.0 || s > tmax || a < 0.0) continue;
        float dist = length(ro + rd * s - (P0 + D * a));
        float width = 0.18 + 0.05 * a;         // it spreads as it sinks
        float core = exp(-pow(dist / width, 2.0));
        float halo = exp(-pow(dist / (width * 4.0), 2.0)) * 0.25;
        float shimmer = 0.75 + 0.25 * sin(a * 1.3 - gT * 1.4 + fi * 2.0);
        acc += SUNCOL * (core + halo) * fade * shimmer * exp(-a * 0.09) * smoothstep(0.0, 3.0, a);
    }
    return acc;
}

// drifting specks at several depths in front of the camera
vec3 marineSnow(vec2 uv, float hitT) {
    vec3 col = vec3(0.0);
    for (int i = ZERO; i < 4; i++) {
        float fi = float(i);
        float D = 1.6 + fi * 2.8;                      // distance of this layer
        if (D > hitT) break;
        vec2 g = uv * D * 0.62 + vec2(gT * DRIFT, gT * 0.03 + fi * 7.3);
        g += 0.08 * vec2(sin(gT * 0.3 + g.y), cos(gT * 0.25 + g.x));
        vec2 id = floor(g * 2.0);
        vec2 f = fract(g * 2.0) - 0.5;
        float h = hash12(id + fi * 13.1);
        if (h < 0.55) continue;
        vec2 o = vec2(hash12(id + 3.7), hash12(id + 9.1)) - 0.5;
        float d = length(f - o * 0.7) / 2.0;            // in world units
        float rad = 0.003 + 0.005 * hash12(id + 5.3);
        float blur = 0.006 + 0.03 / D;
        float a = 1.0 - smoothstep(rad, rad + blur, d);
        col += a * (0.10 + 0.25 * h) * exp(-D * 0.12) * vec3(0.60, 0.90, 1.00);
    }
    return col;
}

// ---- shading of the skin --------------------------------------
vec3 skin(vec3 p, vec3 n, vec3 rd, int i) {
    gKind = wKind[i];
    gPhase = wPhase[i];
    gAmp = wAmp[i];
    vec3 q = toLocal(p, i);
    float u = clamp((HALF_L - q.x) / BODY_L, 0.0, 1.0);
    vec4 R = ring(u);
    vec2 c = vec2(q.y - R.x, q.z);
    float yn = c.x / (c.x > 0.0 ? R.y : R.z);   // -1 belly ... +1 back
    float side = step(0.0, q.z);                // 1 on the whale's right

    // which facet we are on, for a gentle per-facet tint
    float sector = TAU / SIDES;
    vec2 facet = vec2(floor(u * RINGS), floor(mod(polyAngle(c, R), TAU) / sector));
    float tint = hash12(facet + float(i) * 17.0 + side * 5.0) - 0.5;

    vec3 col;
    float ue, eyeY;
    if (gKind == SPERM) {
        col = mix(SPERM_SKIN * 0.8, SPERM_SKIN * 1.2, smoothstep(0.35, 0.0, u));
        // the pale mouth along the lower jaw
        float jaw = smoothstep(-0.70, -0.95, yn) * (1.0 - smoothstep(0.28, 0.33, u));
        col = mix(col, SPERM_PALE, jaw * 0.8);
        ue = 0.30;
        eyeY = -0.55;
    } else if (gKind == FIN) {
        // dark back, white belly, and the white lower jaw on the right side only
        col = mix(FIN_BELLY, FIN_BACK, smoothstep(-0.45, -0.10, yn));
        float rightJaw = side * (1.0 - smoothstep(0.20, 0.30, u)) * smoothstep(0.15, -0.25, yn);
        col = mix(col, FIN_BELLY, rightJaw);
        ue = 0.195;
        eyeY = -0.30;
    } else {
        col = mix(BLUE_BELLY, BLUE_BACK, smoothstep(-0.5, 0.1, yn));
        ue = 0.195;
        eyeY = -0.30;
    }
    col *= 1.0 + 0.07 * tint;

    // small eye
    vec4 re = ring(ue);
    vec3 eye = vec3(HALF_L - ue * BODY_L, re.x + re.z * eyeY, re.w * 0.93);
    float de = length(vec3(q.x, q.y, abs(q.z)) - eye);
    col = mix(col, vec3(0.02, 0.03, 0.08), 1.0 - smoothstep(0.035, 0.05, de));

    // flat light from above, soft caustics, and a glowing rim
    float depth = exp(-max(SURFACE_Y - p.y, 0.0) * 0.08);
    float dif = clamp(dot(n, SUN) * 0.65 + 0.35, 0.0, 1.0);
    float ca = caustic(p.xz * 1.1 + vec2(gT * DRIFT * 1.1, 0.0), gT * 0.5) * CAUSTICS;
    vec3 light = SUNCOL * (0.10 + 1.00 * dif + 1.2 * ca * smoothstep(0.2, 0.9, n.y)) * depth;
    vec3 amb = mix(DEEP * 2.0, MID * 1.5, n.y * 0.5 + 0.5);
    float rim = pow(1.0 - max(dot(n, -rd), 0.0), 2.5);

    vec3 lit = col * (light * 0.60 + amb) + rim * GLOW * 0.20;
    // a glint in the eye
    lit += vec3(0.8, 0.95, 1.0) * (1.0 - smoothstep(0.0, 0.012, de - 0.012)) * step(0.0, q.y - eye.y) * 0.4;
    return lit;
}

// ---- where everyone swims -------------------------------------
// Each whale swims round a wide oval loop that runs from near the camera to
// far into the haze, rising and sinking as it goes. It speeds up and glides
// along the way, beating its flukes faster when it speeds up.

// where along its loop a whale is at time t (an angle)
float loopAngle(float t, float period, float offset) {
    float w = TAU / period;
    return w * t + offset + SPEED_CHANGE * sin(w * 2.7 * t + offset * 3.1) / 2.7;
}

vec3 loopPos(vec3 cen, vec3 rad, float dir, float a) {
    return cen + vec3(rad.x * cos(a), rad.y * sin(2.0 * a + cen.x), dir * rad.z * sin(a));
}

void setWhale(int i, int kind, float scale, vec3 cen, vec3 rad, float dir,
              float period, float offset, float stroke) {
    float a = loopAngle(gT, period, offset);
    vec3 p = loopPos(cen, rad, dir, a);
    vec3 v = loopPos(cen, rad, dir, a + 0.02) - p;          // heading
    vec3 v2 = loopPos(cen, rad, dir, a + 0.06) - loopPos(cen, rad, dir, a + 0.04);
    float speed = 1.0 + SPEED_CHANGE * cos(TAU / period * 2.7 * gT + offset * 3.1);

    wKind[i] = kind;
    wScale[i] = scale;
    wPos[i] = p;
    wYaw[i] = atan(-v.z, -v.x);
    wPitch[i] = atan(v.y, length(v.xz));
    // bank: how fast the heading is turning
    float turn = v.x * v2.z - v.z * v2.x;
    wRoll[i] = clamp(-turn / (dot(v.xz, v.xz) + 1e-4) * 2.5, -0.22, 0.22);
    // the fluke beat follows the distance swum: faster when it speeds up
    wPhase[i] = a * period / (STROKE_SECONDS * stroke);
    wAmp[i] = FLUKE_AMP * (0.55 + 0.45 * clamp(speed, 0.0, 1.4));
}

void placeWhales() {
    float P = LOOP_SECONDS;
    // the blue whale: the widest loop, through the middle
    setWhale(0, BLUE, 1.0, vec3(0.5, 0.3, -4.5), vec3(7.0, 0.5, 5.2), 1.0, P, 0.0, 1.15);
    // the fin whale: higher up, the other way round
    setWhale(1, FIN, 0.92, vec3(-0.5, 2.3, -6.0), vec3(8.0, 0.8, 4.4), -1.0, P * 0.85, 2.2, 1.0);
    // the sperm whale: down low
    vec3 cen = vec3(0.0, -1.8, -3.5), rad = vec3(5.8, 0.4, 4.2);
    setWhale(2, SPERM, 0.68, cen, rad, 1.0, P * 0.9, 3.6, 0.9);
    // her calf follows close behind, a little above
    setWhale(3, SPERM, 0.27, cen + vec3(0.0, 0.85, 0.0), rad + vec3(0.5, 0.0, 0.4), 1.0, P * 0.9, 3.6 - 0.26, 0.5);
}

// ---------------------------------------------------------------
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = (2.0 * fragCoord - iResolution.xy) / iResolution.y;
    gT = iTime;
    placeWhales();

    // camera: a little above, far enough back to take in the whole group
    float orbit = iMouse.z > 0.0 ? (iMouse.x / iResolution.x - 0.5) * 2.4 : 0.0;
    vec3 ta = vec3(0.3, 0.3, -3.8);
    vec3 ro = ta + vec3(10.2 * sin(orbit + 0.10), 1.4, 10.2 * cos(orbit + 0.10));
    vec3 fw = normalize(ta - ro);
    vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
    vec3 up = cross(rt, fw);
    vec3 rd = normalize(uv.x * rt + uv.y * up + 1.75 * fw);

    // march
    float t = 1e9;
    float id = -1.0;
    float tt = 0.5;
    for (int i = ZERO; i < 180; i++) {
        vec2 h = map(ro + rd * tt);
        if (h.x < 0.001 * tt) { t = tt; id = h.y; break; }
        tt += h.x * 0.7;
        if (tt > 45.0) break;
    }

    vec3 col = water(rd);
    if (t < 1e8) {
        vec3 p = ro + rd * t;
        vec3 n = vec3(0.0);
        for (int i = ZERO; i < 4; i++) {
            vec3 e = 0.5773 * (2.0 * vec3((((i + 3) >> 1) & 1), ((i >> 1) & 1), (i & 1)) - 1.0);
            n += e * map(p + 0.002 * e).x;
        }
        n = normalize(n);
        vec3 s = skin(p, n, rd, int(id + 0.5));
        col = mix(s, col, 1.0 - exp(-t * 0.045));
    }

    // light columns hanging in the water, cut off by the whales
    float jit = hash12(fragCoord + fract(gT) * 37.0);
    col += SUNCOL * 0.09 * LIGHT_SHAFTS * shafts(ro, rd, t, jit);

    col += sunBeams(ro, rd, t) * 0.22 * SUN_BEAMS;

    col += marineSnow(uv, t) * SNOW;

    // grade
    col *= 1.0 - 0.45 * dot(uv * 0.6, uv * 0.6);
    col = 1.0 - exp(-col * 1.5);
    col = pow(col, vec3(0.4545));
    col += (hash12(fragCoord + gT) - 0.5) / 255.0;
    fragColor = vec4(col, 1.0);
}
