// ---------------------------------------------------------------
//  blue giant
//
//  A blue whale glides through the dark sea. Faint light falls from a
//  surface far above: it drifts across the whale's mottled back as
//  caustics and hangs in the water as shafts. Marine snow streams past
//  while the long body slowly beats its flukes up and down.
//
//  Drag horizontally to look at the whale from another side.
// ---------------------------------------------------------------

// ---- Settings -------------------------------------------------
#define STROKE_SECONDS  7.0   // one slow beat of the flukes
#define FLUKE_AMP       0.34  // how far the tail swings up and down
#define SWIM_SPEED      0.45  // how fast the marine snow streams past
#define LIGHT_SHAFTS    1.0   // strength of the light columns (0 = none)
#define CAUSTICS        1.0   // light ripples on the whale's back (0 = none)
#define SNOW            1.0   // marine snow amount (0 = none)
// ----------------------------------------------------------------

// Loops start at ZERO (always 0, but unknown to the compiler) so they are not
// unrolled, and the scene is evaluated from as few call sites as possible.
#define ZERO min(iFrame, 0)

#define PI  3.14159265
#define TAU 6.28318531

// whale proportions (local space: x forward, snout at +HALF_L)
#define BODY_L  6.0
#define HALF_L  3.0
#define BODY_R  0.46
#define SURFACE_Y 7.0

// palette (linear)
const vec3 DEEP    = vec3(0.0004, 0.0012, 0.003);
const vec3 MID     = vec3(0.001, 0.005, 0.011);
const vec3 SHALLOW = vec3(0.020, 0.065, 0.095);
const vec3 SUNCOL  = vec3(0.420, 0.780, 0.900);
const vec3 SKIN    = vec3(0.180, 0.260, 0.360);  // blue-grey back
const vec3 MOTTLE  = vec3(0.420, 0.500, 0.580);  // pale mottling
const vec3 BELLY   = vec3(0.300, 0.350, 0.400);
const vec3 SUN     = vec3(0.258, 0.927, 0.272);  // normalized, light from above

// set once per pixel in mainImage
float gT;        // time
float gPhase;    // fluke stroke phase
vec3  gPos;      // whale centre in world space
float gYaw;
float gPitch;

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
float noise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x),
                   mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x),
                   mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
}

// ---- the whale ------------------------------------------------
// u runs from the snout (0) to the fluke root (1)

// height of the spine: the rear of the body swings up and down
float spineY(float u) {
    return FLUKE_AMP * pow(u, 2.6) * sin(gPhase - 3.0 * u) + 0.03 * sin(gPhase + 1.2);
}

// half height (x) and half width (y) of the body at u
vec2 radii(float u) {
    float f = min(u / 0.30, 1.0);
    float front = pow(f * (2.0 - f), 0.75);                            // long, gently pointed head
    float back = mix(1.0, 0.07, pow(smoothstep(0.40, 1.0, u), 0.8)); // long slender taper
    float r = BODY_R * front * back + 0.002;
    // flat, U-shaped head; the tail stock is tall and narrow
    float ry = r * mix(0.78, 1.0, smoothstep(0.05, 0.35, u)) * mix(1.0, 1.5, smoothstep(0.68, 0.95, u));
    float rz = r * mix(1.20, 1.0, smoothstep(0.08, 0.40, u)) * mix(1.0, 0.5, smoothstep(0.68, 0.95, u));
    return vec2(ry, rz);
}

vec3 toLocal(vec3 p) {
    vec3 q = p - gPos;
    q.xz = rot(gYaw) * q.xz;
    q = vec3(-q.x, q.y, -q.z);          // the whale faces world -x
    q.xy = rot(gPitch) * q.xy;
    return q;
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

float whale(vec3 q) {
    // body: an ellipse swept along the bending spine
    float s = HALF_L - q.x;
    float u = s / BODY_L;
    float uc = clamp(u, 0.0, 1.0);
    float yc = spineY(uc);
    vec2 r = radii(uc);
    vec2 c = vec2(q.y - yc, q.z);
    float hd = 1.0 - smoothstep(0.15, 0.45, uc);
    r.x *= mix(1.0 + 0.12 * hd, 1.0 - 0.22 * hd, smoothstep(-0.5, 0.5, c.x / r.x));  // flat top of the head, deep lower jaw
    float d = (length(c / r) - 1.0) * min(r.x, r.y);
    if (s < 0.0) d = length(vec3(s, c));
    if (u > 1.0) d = max(d, (u - 1.0) * BODY_L);

    // tiny dorsal fin, far back
    {
        float uf = 0.76;
        vec2 rf = radii(uf);
        vec2 fp = vec2(q.x - (HALF_L - uf * BODY_L), q.y - spineY(uf) - rf.x * 0.85);
        float tri = sdTri(fp, vec2(0.24, -0.06), vec2(-0.06, -0.06), vec2(-0.12, 0.13));
        float th = 0.028 * (1.0 - clamp(fp.y / 0.14, 0.0, 1.0)) + 0.006;
        float fin = max(tri, abs(q.z) - th);
        d = smin(d, fin, 0.06);
    }

    // long slender flippers
    {
        float up = 0.25;
        vec2 rp = radii(up);
        vec3 a = vec3(HALF_L - up * BODY_L, spineY(up) - rp.x * 0.45, rp.y * 0.72);
        vec3 dir = normalize(vec3(-0.55, -0.50 + 0.10 * sin(gPhase + 0.6), 0.66));
        vec3 pa = vec3(q.x, q.y, abs(q.z)) - a;
        float len = 0.80;
        float h = clamp(dot(pa, dir) / len, 0.0, 1.0);
        vec3 v = pa - dir * h * len;
        vec3 nf = normalize(cross(dir, vec3(1.0, 0.0, 0.0)));  // the flat side of the flipper
        float vn = dot(v, nf);
        float vo = length(v - nf * vn);
        float rw = 0.10 * (1.0 - 0.75 * h) + 0.012;
        float rt = 0.035 * (1.0 - 0.60 * h) + 0.008;
        float fl = (length(vec2(vo / rw, vn / rt)) - 1.0) * rt;
        d = smin(d, fl, 0.08);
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
        float span = 0.85;
        float z = abs(q.z) / span;
        float le = 0.50 * span * pow(z, 1.4) - 0.03;
        float chord = 0.32 * (1.0 - pow(min(z, 1.0), 1.5)) + 0.02;
        float te = le + chord - 0.09 * (1.0 - smoothstep(0.0, 0.16, z));
        float d2 = max(max(le - b2, b2 - te) * 0.8, abs(q.z) - span);
        float th = 0.05 * (1.0 - 0.8 * min(z, 1.0)) + 0.008;
        vec2 w = vec2(d2, abs(y2) - th);
        float fk = length(max(w, 0.0)) + min(max(w.x, w.y), 0.0) - 0.014;
        d = smin(d, fk, 0.07);
    }
    return d;
}

float map(vec3 p) {
    return whale(toLocal(p));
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
    float len = min(tmax, 22.0);
    for (int i = ZERO; i < N; i++) {
        float ts = (float(i) + jitter) / float(N) * len;
        vec3 p = ro + rd * ts;
        vec2 uv = p.xz - SUN.xz / SUN.y * p.y;
        uv.x += gT * SWIM_SPEED * 0.3;
        float s = noise2(uv * 0.55 + vec2(0.0, gT * 0.04)) * 0.65 + noise2(uv * 1.3 - gT * 0.05) * 0.35;
        s = smoothstep(0.52, 0.85, s);
        acc += s * exp(-max(SURFACE_Y - p.y, 0.0) * 0.16);
    }
    return acc / float(N) * len / 22.0;
}

// drifting specks at several depths in front of the camera
vec3 marineSnow(vec2 uv, float hitT) {
    vec3 col = vec3(0.0);
    for (int i = ZERO; i < 4; i++) {
        float fi = float(i);
        float D = 1.6 + fi * 2.4;                      // distance of this layer
        if (D > hitT) break;
        vec2 g = uv * D * 0.62 + vec2(gT * SWIM_SPEED, gT * 0.03 + fi * 7.3);
        g += 0.08 * vec2(sin(gT * 0.3 + g.y), cos(gT * 0.25 + g.x));
        vec2 id = floor(g * 2.0);
        vec2 f = fract(g * 2.0) - 0.5;
        float h = hash12(id + fi * 13.1);
        if (h < 0.55) continue;
        vec2 o = vec2(hash12(id + 3.7), hash12(id + 9.1)) - 0.5;
        float d = length(f - o * 0.7) / 2.0;            // in world units
        float rad = 0.003 + 0.005 * hash12(id + 5.3);
        float blur = 0.004 + 0.012 / D;
        float a = 1.0 - smoothstep(rad, rad + blur, d);
        col += a * (0.05 + 0.14 * h) * exp(-D * 0.18) * vec3(0.55, 0.75, 0.80);
    }
    return col;
}

// ---- shading of the skin --------------------------------------
vec3 skin(vec3 p, vec3 n, vec3 rd) {
    vec3 q = toLocal(p);
    float u = clamp((HALF_L - q.x) / BODY_L, 0.0, 1.0);
    vec2 r = radii(u);
    vec2 c = vec2(q.y - spineY(u), q.z);
    float yn = c.x / r.x;                 // -1 belly ... +1 back
    float zn = abs(c.y) / r.y;            // 0 midline ... 1 side

    // mottled blue-grey back, paler grey belly
    float m = noise3(q * vec3(2.2, 5.0, 5.0)) * 0.6 + noise3(q * vec3(6.0, 12.0, 12.0)) * 0.4;
    vec3 col = mix(SKIN, MOTTLE, smoothstep(0.50, 0.78, m) * 0.85);
    col = mix(col, BELLY, smoothstep(0.1, -0.5, yn));

    // throat grooves running along the underside of the front half
    float ang = atan(yn, c.y / r.y);
    float grooves = pow(abs(sin(ang * 34.0)), 5.0);
    float gmask = smoothstep(-0.35, -0.65, yn) * smoothstep(0.02, 0.06, u) * smoothstep(0.50, 0.36, u);
    col *= 1.0 - 0.45 * grooves * gmask;

    // mouth line curving down toward the back of the head
    float mouthY = -0.05 - 0.38 * smoothstep(0.0, 0.18, u);
    float mouth = (1.0 - smoothstep(0.03, 0.08, abs(yn - mouthY))) * step(u, 0.185) * smoothstep(0.25, 0.5, zn);
    col *= 1.0 - 0.7 * mouth;

    // small eye just above the corner of the mouth
    float ue = 0.195;
    vec2 re = radii(ue);
    vec3 eye = vec3(HALF_L - ue * BODY_L, spineY(ue) - re.x * 0.30, re.y * 0.93);
    float de = length(vec3(q.x, q.y, abs(q.z)) - eye);
    col = mix(col, vec3(0.01), 1.0 - smoothstep(0.035, 0.05, de));

    // light from far above, rippling through the water
    float depth = exp(-max(SURFACE_Y - p.y, 0.0) * 0.13);
    float dif = clamp(dot(n, SUN) * 0.65 + 0.35, 0.0, 1.0);
    float ca = caustic(p.xz * 1.1 + vec2(gT * SWIM_SPEED * 1.1, 0.0), gT * 0.5) * CAUSTICS;
    vec3 light = SUNCOL * dif * dif * (0.55 + 3.2 * ca * smoothstep(0.0, 0.8, n.y)) * depth;
    vec3 amb = mix(vec3(0.002, 0.005, 0.009), vec3(0.03, 0.07, 0.10), n.y * 0.5 + 0.5);
    float rim = pow(1.0 - max(dot(n, -rd), 0.0), 3.0) * smoothstep(-0.2, 0.6, n.y);

    vec3 lit = col * (light + amb) + rim * SHALLOW * 0.25 * depth;
    // a glint in the eye
    lit += vec3(0.5, 0.7, 0.8) * (1.0 - smoothstep(0.0, 0.012, de - 0.012)) * step(0.0, q.y - eye.y) * 0.3;
    return lit;
}

// ---------------------------------------------------------------
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = (2.0 * fragCoord - iResolution.xy) / iResolution.y;
    gT = iTime;
    gPhase = gT * TAU / STROKE_SECONDS;

    // the whale glides with a slow bob and gentle turns
    gPos = vec3(0.4, 0.20 * sin(gT * 0.11), 0.0);
    gYaw = -0.38 + 0.10 * sin(gT * 0.07);
    gPitch = 0.05 * cos(gT * 0.11);

    // camera: a little above the whale, so its back and flukes show
    float orbit = iMouse.z > 0.0 ? (iMouse.x / iResolution.x - 0.5) * 2.4 : 0.0;
    vec3 ta = vec3(0.55, 0.55, 0.0);
    vec3 ro = ta + vec3(4.6 * sin(orbit + 0.10), 0.85, 4.6 * cos(orbit + 0.10));
    vec3 fw = normalize(ta - ro);
    vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
    vec3 up = cross(rt, fw);
    vec3 rd = normalize(uv.x * rt + uv.y * up + 1.75 * fw);

    // march, only inside a sphere around the whale
    float t = 1e9;
    vec3 oc = ro - (gPos + vec3(-0.3, 0.0, 0.0));
    float bb = dot(oc, rd);
    float disc = bb * bb - (dot(oc, oc) - 4.3 * 4.3);
    if (disc > 0.0) {
        float tn = max(-bb - sqrt(disc), 0.0);
        float tf = -bb + sqrt(disc);
        float tt = tn;
        for (int i = ZERO; i < 140; i++) {
            float d = map(ro + rd * tt);
            if (d < 0.001 * tt) { t = tt; break; }
            tt += d * 0.7;
            if (tt > tf) break;
        }
    }

    vec3 col = water(rd);
    if (t < 1e8) {
        vec3 p = ro + rd * t;
        vec3 n = vec3(0.0);
        for (int i = ZERO; i < 4; i++) {
            vec3 e = 0.5773 * (2.0 * vec3((((i + 3) >> 1) & 1), ((i >> 1) & 1), (i & 1)) - 1.0);
            n += e * map(p + 0.002 * e);
        }
        n = normalize(n);
        vec3 s = skin(p, n, rd);
        col = mix(s, col, 1.0 - exp(-t * 0.075));
    }

    // light columns hanging in the water, cut off by the whale
    float jit = hash12(fragCoord + fract(gT) * 37.0);
    col += SUNCOL * 0.06 * LIGHT_SHAFTS * shafts(ro, rd, t, jit);

    col += marineSnow(uv, t) * SNOW;

    // grade
    col *= 1.0 - 0.35 * dot(uv * 0.6, uv * 0.6);
    col = 1.0 - exp(-col * 1.7);
    col = pow(col, vec3(0.4545));
    col += (hash12(fragCoord + gT) - 0.5) / 255.0;
    fragColor = vec4(col, 1.0);
}
