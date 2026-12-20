// ---------------------------------------------------------------
//  giants of the deep
//
//  Whales glide together through a calm, glowing blue sea: a great blue
//  whale, a slender fin whale with its pale right jaw, a humpback with her
//  calf on long white flippers, a pale sperm whale with its great square
//  head, a spotted whale shark sweeping its tail side to side, and a
//  colourful whale whose rainbow skin glows with running lights.
//  Light falls from the surface far above as soft shafts and now and
//  then as bright beams, while glowing specks stream past.
//
//  Drag horizontally to look at them from another side.
// ---------------------------------------------------------------

// ---- Settings -------------------------------------------------
#define STROKE_SECONDS  6.0   // one beat of the flukes at cruising speed (each whale varies)
#define FLUKE_AMP       0.52  // how far the tails swing up and down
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
#define NUM_WHALES 7

#define BLUE  0
#define FIN   1
#define SPERM 2
#define HUMP  3
#define SHARK 4
#define AURORA 5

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
const vec3 SPERM_SKIN  = vec3(0.640, 0.680, 0.740);  // light grey, almost white
const vec3 SPERM_PALE  = vec3(0.900, 0.920, 0.950);
// humpback whale
const vec3 HUMP_BACK   = vec3(0.070, 0.090, 0.150);
const vec3 HUMP_BELLY  = vec3(0.800, 0.850, 0.900);
// whale shark
const vec3 SHARK_BACK  = vec3(0.100, 0.220, 0.400);
const vec3 SHARK_BELLY = vec3(0.850, 0.880, 0.920);
const vec3 SHARK_SPOT  = vec3(0.820, 0.880, 0.940);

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
    } else {
        // whales: long head and slender body (fin whale slimmer, humpback stockier,
        // the colourful one rounder and cuter)
        float fin = gKind == FIN ? 1.0 : 0.0;
        float hump = gKind == HUMP ? 1.0 : 0.0;
        float aur = gKind == AURORA ? 1.0 : 0.0;
        float f = min(u / (0.30 - 0.02 * fin - 0.04 * hump - 0.08 * aur), 1.0);
        float front = pow(f * (2.0 - f), 0.75 + 0.15 * fin - 0.10 * hump - 0.20 * aur);
        float back = mix(1.0, 0.07, pow(smoothstep(0.40 - 0.04 * hump - 0.05 * aur, 1.0, u), 0.8));
        float r = BODY_R * (1.0 - 0.14 * fin + 0.15 * hump + 0.06 * aur) * front * back + 0.002;
        // flat, U-shaped head; the tail stock is tall and narrow
        ry = r * mix(0.78, 1.0, smoothstep(0.05, 0.35, u)) * mix(1.0, 1.5, smoothstep(0.68, 0.95, u));
        rz = r * mix(mix(1.20, 1.05, fin), 1.0, smoothstep(0.08, 0.40, u)) * mix(1.0, 0.5, smoothstep(0.68, 0.95, u));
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

// a flat, tapering flipper on each side
float flipper(vec3 q, float up, float len, float width, float taper, vec3 dir) {
    vec4 R = ring(up);
    vec3 a = vec3(HALF_L - up * BODY_L, R.x - R.z * 0.45, R.w * 0.72);
    vec3 pa = vec3(q.x, q.y, abs(q.z - spineZ(up))) - a;
    dir = normalize(dir);
    float h = clamp(dot(pa, dir) / len, 0.0, 1.0);
    vec3 v = pa - dir * h * len;
    vec3 nf = normalize(cross(dir, vec3(1.0, 0.0, 0.0)));  // the flat side of the flipper
    float vn = dot(v, nf);
    float vo = length(v - nf * vn);
    float rw = width * (1.0 - taper * h) + 0.012;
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
    // humpback's hump, two tall ones on the whale shark, none on the sperm whale
    int nd = k == SPERM ? 0 : (k == SHARK ? 2 : 1);
    for (int j = ZERO; j < nd; j++) {
        float uf = 0.76;
        vec2 fa = vec2(0.24, -0.06), fb = vec2(-0.06, -0.06), fc = vec2(-0.12, 0.13);
        if (k == FIN)    { uf = 0.70; fa = vec2(0.30, -0.06); fc = vec2(-0.18, 0.22); }
        if (k == HUMP)   { uf = 0.67; fa = vec2(0.18, -0.06); fc = vec2(-0.08, 0.10); }
        if (k == AURORA) { uf = 0.72; fa = vec2(0.22, -0.06); fc = vec2(-0.14, 0.16); }
        if (k == SHARK) {
            if (j == 0) { uf = 0.50; fa = vec2(0.36, -0.06); fb = vec2(-0.10, -0.06); fc = vec2(-0.24, 0.55); }
            else        { uf = 0.78; fa = vec2(0.12, -0.04); fb = vec2(-0.05, -0.04); fc = vec2(-0.09, 0.16); }
        }
        d = smin(d, dorsal(q, uf, fa, fb, fc), 0.06);
    }

    // flippers: long and slender, very long wings on the humpback, short paddles on
    // the sperm whale, broad and level on the whale shark
    {
        float up = 0.25, len = 0.80, width = 0.10, taper = 0.75;
        vec3 dir = vec3(-0.55, -0.50 + 0.30 * flap, 0.66);
        if (k == FIN)    len = 0.70;
        if (k == AURORA) { len = 0.95; width = 0.13; }
        if (k == SPERM)  { up = 0.34; len = 0.45; width = 0.14; taper = 0.5; }
        if (k == HUMP)   { up = 0.26; len = 1.90; width = 0.16; taper = 0.6;
                           dir = vec3(-0.35, -0.22 + 0.45 * sin(gPhase * 0.5 + 0.6), 0.90); }
        if (k == SHARK)  { up = 0.30; len = 0.85; width = 0.17; taper = 0.7;
                           dir = vec3(-0.45, -0.28 + 0.05 * flap, 0.85); }
        d = smin(d, flipper(q, up, len, width, taper, dir), k == HUMP ? 0.10 : 0.08);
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
        float rad = 0.0015 + 0.003 * hash12(id + 5.3);
        float blur = 0.003 + 0.008 / D;
        float a = 1.0 - smoothstep(rad, rad + blur, d);
        col += a * (0.15 + 0.35 * h) * exp(-D * 0.12) * vec3(0.60, 0.90, 1.00);
    }
    return col;
}

// ---- colouring ------------------------------------------------
vec3 pastel(float x) {
    return 0.62 + 0.36 * cos(TAU * (x + vec3(0.0, 0.33, 0.67)));
}

vec3 skin(vec3 p, vec3 n, vec3 rd, int i) {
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

    // small eye
    vec4 re = ring(ue);
    vec3 eye = vec3(HALF_L - ue * BODY_L, re.x + re.z * eyeY, re.w * 0.93);
    float de = length(vec3(q.x, q.y, abs(q.z - spineZ(ue))) - eye);
    col = mix(col, vec3(0.02, 0.03, 0.08), 1.0 - smoothstep(eyeR, eyeR + 0.015, de));

    // flat light from above, soft caustics, and a glowing rim
    float depth = exp(-max(SURFACE_Y - p.y, 0.0) * 0.08);
    float dif = clamp(dot(n, SUN) * 0.65 + 0.35, 0.0, 1.0);
    float ca = caustic(p.xz * 1.1 + vec2(gT * DRIFT * 1.1, 0.0), gT * 0.5) * CAUSTICS;
    vec3 light = SUNCOL * (0.10 + 1.00 * dif + 1.2 * ca * smoothstep(0.2, 0.9, n.y)) * depth;
    vec3 amb = mix(DEEP * 2.0, MID * 1.5, n.y * 0.5 + 0.5);
    float rim = pow(1.0 - max(dot(n, -rd), 0.0), 2.5);

    vec3 lit = col * (light * 0.60 + amb) + rim * GLOW * 0.20 + emit * 0.9;
    // a glint in the eye
    lit += vec3(0.8, 0.95, 1.0) * (1.0 - smoothstep(0.0, 0.012, de - eyeR * 0.35)) * step(0.0, q.y - eye.y) * 0.4;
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
    // each keeps to its own depth band so they pass above and below each other
    // the blue whale: the biggest, on the widest loop through the middle
    setWhale(0, BLUE, 1.15, vec3(0.5, 0.3, -4.5), vec3(7.0, 0.4, 5.2), 1.0, P, 0.0, 1.2);
    // the fin whale: high up, the other way round
    setWhale(1, FIN, 0.85, vec3(-0.5, 4.3, -6.5), vec3(8.0, 0.4, 4.4), -1.0, P * 0.85, 2.2, 1.0);
    // the humpback and her calf, side by side, with their long white flippers
    vec3 cen = vec3(1.0, 2.4, -3.8), rad = vec3(6.2, 0.3, 4.6);
    setWhale(2, HUMP, 0.72, cen, rad, -1.0, P * 1.05, 4.4, 1.0);
    setWhale(3, HUMP, 0.32, cen + vec3(0.0, 0.6, 0.0), rad + vec3(0.45, 0.0, 0.4), -1.0, P * 1.05, 4.4 - 0.10, 0.55);
    // the colourful whale, a little below the blue whale
    setWhale(4, AURORA, 0.60, vec3(2.0, -1.5, -3.0), vec3(5.0, 0.3, 3.6), 1.0, P * 0.8, 5.2, 0.8);
    // the whale shark, slow and low, its tail sweeping side to side
    setWhale(5, SHARK, 0.55, vec3(-1.5, -2.8, -6.0), vec3(6.5, 0.25, 3.6), -1.0, P * 1.3, 1.0, 0.5);
    // the sperm whale, deepest of all
    setWhale(6, SPERM, 0.62, vec3(0.5, -4.2, -4.5), vec3(6.0, 0.3, 4.4), 1.0, P * 0.9, 3.6, 0.9);
}

// ---------------------------------------------------------------
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = (2.0 * fragCoord - iResolution.xy) / iResolution.y;
    gT = iTime;
    placeWhales();

    // camera: a little above, far enough back to take in the whole group
    float orbit = iMouse.z > 0.0 ? (iMouse.x / iResolution.x - 0.5) * 2.4 : 0.0;
    vec3 ta = vec3(0.3, 0.0, -4.0);
    vec3 ro = ta + vec3(11.0 * sin(orbit + 0.10), 1.2, 11.0 * cos(orbit + 0.10));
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
