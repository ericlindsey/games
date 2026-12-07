// GLSL for every surface of the station.
//
// Sunlight is not shadow-mapped. The station's structure is simple enough to
// ray-trace exactly in the fragment shader: from each point, a ray toward the sun
// is tested against the floor shell, the ceiling (with its window grid), the two
// side walls (with theirs), the hub, the spokes, the ceiling ribs and the nearest
// tree crowns (ellipsoids, read from a data texture). So the window patches on the
// floor are exact at any ring size, and they sweep as the ring turns. The same
// window functions cut the holes (discard), so what you see through and what
// light comes through always agree.
//
// Surfaces are textured from procedural tiles (src/textures.js): the shells by
// arc length and height or axial position, everything else triplanar. Each
// material binds up to four albedo/normal pairs (A–D); what they hold depends on
// uKind (see station.js).
//
// Station frame: spin axis is +Z, the floor is the cylinder r = uR, the ceiling
// r = uR - uH, the side walls are the planes z = ±uHW.

export const stationVertex = /* glsl */ `
varying vec3 vPos;
varying vec3 vNrm;
varying vec3 vCol;
varying vec2 vUv;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPos = wp.xyz;
  vUv = uv;
  vNrm = normalize(mat3(modelMatrix) * normal);
#ifdef USE_COLOR
  vCol = color;
#else
  vCol = vec3(1.0);
#endif
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const stationFragment = /* glsl */ `
precision highp float;
precision highp sampler2D;

#ifndef QUALITY
#define QUALITY 2
#endif

uniform float uR, uH, uHW;
uniform float uCeilN, uCeilFill, uCeilHalfZ;
uniform float uSideN, uSideFill, uSideLo, uSideHi;
uniform float uSpokeN, uSpokeR, uHubR, uHubHalfL;
uniform float uShaftHalf, uCarZ, uZoneAng, uZoneHalf, uPlaza, uStreetHW;
#define MAXB 16
uniform vec4 uBldA[MAXB];   // per building of a town: arc offset from the spoke (at the floor), z, half length, half depth
uniform vec4 uBldB[MAXB];   // height, type, seed, how far its base sinks below the floor
uniform float uBldN;
uniform float uRibN, uRibD;
uniform float uTreeN, uTreeRows, uCrownH;
uniform sampler2D uTreeTex;
uniform float uPathHW, uBedW;
uniform float uLampN, uLampZ, uLampH;
uniform vec3 uSunDir, uSunCol, uMoonDir, uMoonCol;
uniform float uCabin, uBounce;
uniform int uKind;   // 0 floor, 1 ceiling, 2 side wall, 3 hub, 4 trunk, 5 foliage, 6 rib/shaft, 7 wood, 8 dark metal, 9 lamp head, 10 building

uniform sampler2D uAlbA, uNrmA, uAlbB, uNrmB, uAlbC, uNrmC, uAlbD, uNrmD;
uniform float uSizeA, uSizeB, uSizeC, uSizeD;

varying vec3 vPos;
varying vec3 vNrm;
varying vec3 vCol;
varying vec2 vUv;

// This fragment's footprint in metres: glazing bars much thinner than a pixel
// are left out (as glass), so from afar they can't alias into moiré.
float gPx = 0.0;

const float PI = 3.14159265;
const float TAU = 6.28318531;
const float EPS = 1e-3;

float angOf(vec2 p) { float a = atan(p.y, p.x); return a < 0.0 ? a + TAU : a; }

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x),
             mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}

// ----------------------------------------------------------- spokes, towns ----

// Angle from the nearest spoke (spokes at k·2π/N); k is that spoke's index.
float spokeOff(float a, out float k) {
  float sp = TAU / uSpokeN;
  k = floor(a / sp + 0.5);
  return a - k * sp;
}
// In a town (the stretch of ring round a lift where the offices and shops are)?
bool inZoneA(float a) {
  if (uSpokeN < 0.5) return false;
  float k;
  return abs(spokeOff(a, k)) < uZoneAng;
}
// Inside one of a spoke's two square lift shafts (straight, along the spoke, at z = ±uCarZ), widened by m.
bool inShaft(vec3 q, float m) {
  if (uSpokeN < 0.5) return false;
  float k;
  float da = spokeOff(angOf(q.xy), k);
  return abs(length(q.xy) * sin(da)) < uShaftHalf + m && abs(abs(q.z) - uCarZ) < uShaftHalf + m;
}

// Each spoke's colour, the same in the hub and on the deck below it. Hues step
// round the wheel by the golden ratio, so neighbouring spokes never look alike.
vec3 spokeCode(float ks) {
  float k0 = mod(ks, uSpokeN);
  return 0.55 + 0.4 * cos(TAU * (fract(k0 * 0.618034) + vec3(0.0, 0.33, 0.67)));
}

// ---------------------------------------------------------------- windows ----

// Ceiling glass: a skylight round the ring, centred across the width, closed
// over the towns. m > 0 widens the panes and drops the mullions (used to draw
// frames). Glazing bars every ~5 m both ways.
bool ceilGlass(vec3 q, float m) {
  if (uCeilN < 0.5 || uCeilFill <= 0.0) return false;
  if (abs(q.z) > uCeilHalfZ + m) return false;
  float rc = uR - uH;
  float a = angOf(q.xy);
  float cell = TAU / uCeilN;
  float k = floor(a / cell);
  float clen = cell * rc;
  float u = (a / cell - k - 0.5) * clen;
  float hl = 0.5 * uCeilFill * clen;
  if (abs(u) > hl + m) return false;
  if (uSpokeN > 0.5) {
    float ks;
    if (abs(spokeOff((k + 0.5) * cell, ks)) < uZoneAng + 0.5 * cell) return false;
  }
  float bw = 0.08 - m;
  if (bw > 0.0 && gPx < bw * 2.5) {
    float nu = max(1.0, floor(2.0 * hl / 5.0));
    float pu = 2.0 * hl / nu;
    float xu = mod(u + hl, pu);
    if (min(xu, pu - xu) < bw && abs(u) < hl - bw) return false;
    float nz = max(1.0, floor(2.0 * uCeilHalfZ / 5.0));
    float pz = 2.0 * uCeilHalfZ / nz;
    float xz = mod(q.z + uCeilHalfZ, pz);
    if (min(xz, pz - xz) < bw && abs(q.z) < uCeilHalfZ - bw) return false;
  }
  return true;
}

// Beside the plaza round a spoke's lifts (where the side walls get one tall window)?
bool byLifts(float a, float m) {
  if (uPlaza < 0.5) return false;
  float ks;
  return abs(spokeOff(a, ks)) * uR < uPlaza - 1.0 + m;
}
// Side-wall glass: a band of windows between sill and head height, all round
// but for the towns, where there is one tall pane beside each plaza instead.
bool sideGlass(vec3 q, float m) {
  if (uSideN < 0.5 || uSideFill <= 0.0) return false;
  float h = uR - length(q.xy);
  if (h < uSideLo - m || h > uSideHi + m) return false;
  float a = angOf(q.xy);
  if (byLifts(a, m)) return true;
  float cell = TAU / uSideN;
  float k = floor(a / cell);
  float clen = cell * uR;
  float u = (a / cell - k - 0.5) * clen;
  float hl = 0.5 * uSideFill * clen;
  if (abs(u) > hl + m) return false;
  if (uSpokeN > 0.5) {
    float ks;
    if (abs(spokeOff((k + 0.5) * cell, ks)) < uZoneAng + 0.5 * cell) return false;
  }
  float bw = 0.06 - m;
  if (bw > 0.0 && gPx < bw * 2.5) {
    float nu = max(1.0, floor(2.0 * hl / 3.5));
    float pu = 2.0 * hl / nu;
    float xu = mod(u + hl, pu);
    if (min(xu, pu - xu) < bw && abs(u) < hl - bw) return false;
    float span = uSideHi - uSideLo;
    float nh = max(1.0, floor(span / 4.0));
    float ph = span / nh;
    float xh = mod(h - uSideLo, ph);
    if (min(xh, ph - xh) < bw && h > uSideLo + bw && h < uSideHi - bw) return false;
  }
  return true;
}

// The hub's end walls: a round window, a docking collar at the axis, eight
// radial bars and a ring.
bool capGlass(vec3 q, float m) {
  float r = length(q.xy);
  if (r > uHubR * 0.8 + m || r < max(1.2, uHubR * 0.16) - m) return false;
  float bw = 0.22 - m;
  if (bw > 0.0) {
    float a = mod(angOf(q.xy), TAU / 8.0);
    if (r * sin(min(a, TAU / 8.0 - a)) < bw) return false;
    if (abs(r - uHubR * 0.5) < bw) return false;
  }
  return true;
}

// Ceiling and hub barrel are open where a lift shaft passes through them.
bool ceilOpen(vec3 q) { return ceilGlass(q, 0.0) || inShaft(q, 0.0); }

// ------------------------------------------------------------ trees data ----

// Two texels per tree: (angle, z, horizontal radius, vertical radius) and
// (crown-centre height above floor, species, trunk height, trunk radius).
vec4 treeA(int k, int row) { return texelFetch(uTreeTex, ivec2(k, row * 2), 0); }
vec4 treeB(int k, int row) { return texelFetch(uTreeTex, ivec2(k, row * 2 + 1), 0); }
vec3 crownCentre(vec4 A, vec4 B) {
  return vec3((uR - B.x) * cos(A.x), (uR - B.x) * sin(A.x), A.y);
}
int wrapTree(float k) { return int(mod(k, uTreeN)); }

// ------------------------------------------------------------- buildings ----

// Building i of town k: the radial (rc2) and spinward (tc) directions at its centre.
void bldFrame(int i, float k, out vec2 rc2, out vec2 tc) {
  float ac = k * TAU / uSpokeN + uBldA[i].x / uR;
  rc2 = vec2(cos(ac), sin(ac));
  tc = vec2(-rc2.y, rc2.x);
}
// Clip [tin, tout] to where a + t b >= 0.
void clipHalf(float a, float b, inout float tin, inout float tout) {
  if (abs(b) < 1e-9) { if (a < 0.0) tout = -1.0; return; }
  float t = -a / b;
  if (b > 0.0) tin = max(tin, t); else tout = min(tout, t);
}
// Does the ray p + tL (t > 0) pass through a building of the nearest town?
// Buildings are bent to the ring: each is the set of points between two radial
// planes, two z planes, and outside the cylinder of its roof (r >= R − h).
bool hitTown(vec3 p, vec3 L) {
  if (uBldN < 0.5) return false;
  float k;
  if (abs(spokeOff(angOf(p.xy), k)) > uZoneAng * 1.5) return false;
  // where the ray leaves through the floor (beyond that the floor shell blocks it anyway)
  float a2 = dot(L.xy, L.xy), b2 = dot(p.xy, L.xy), c2 = dot(p.xy, p.xy) - uR * uR;
  float tR = a2 > 1e-12 ? (-b2 + sqrt(max(b2 * b2 - a2 * c2, 0.0))) / a2 : 1e6;
  for (int i = 0; i < MAXB; i++) {
    if (float(i) >= uBldN) break;
    vec4 A = uBldA[i], B = uBldB[i];
    float ac = k * TAU / uSpokeN + A.x / uR, da = A.z / uR;
    vec2 d0 = vec2(cos(ac - da), sin(ac - da)), d1 = vec2(cos(ac + da), sin(ac + da));
    float tin = EPS, tout = tR;
    float oz = p.z - A.y;
    clipHalf(oz + A.w, L.z, tin, tout);
    clipHalf(A.w - oz, -L.z, tin, tout);
    clipHalf(d0.x * p.y - d0.y * p.x, d0.x * L.y - d0.y * L.x, tin, tout);
    clipHalf(p.x * d1.y - p.y * d1.x, L.x * d1.y - L.y * d1.x, tin, tout);
    if (tout <= tin) continue;
    // r² along the ray is convex, so it is largest at an end of the span
    float rr = uR - B.x;
    vec2 qa = p.xy + tin * L.xy, qb = p.xy + tout * L.xy;
    if (max(dot(qa, qa), dot(qb, qb)) >= rr * rr) return true;
  }
  return false;
}
// Darkening of the floor at the foot of the town's buildings.
float townAO(vec3 p) {
  if (uBldN < 0.5) return 1.0;
  float k;
  if (abs(spokeOff(angOf(p.xy), k)) > uZoneAng * 1.2) return 1.0;
  float ao = 1.0;
  for (int i = 0; i < MAXB; i++) {
    if (float(i) >= uBldN) break;
    vec2 rc2, tc;
    bldFrame(i, k, rc2, tc);
    vec2 q = vec2(atan(dot(p.xy, tc), dot(p.xy, rc2)) * uR, p.z - uBldA[i].y);   // arc length along the floor
    float d = length(max(abs(q) - uBldA[i].zw, vec2(0.0)));
    ao *= mix(0.5, 1.0, smoothstep(0.0, 2.5, d));
  }
  return ao;
}

// Through a window into a room: o is the point on the glass in room
// coordinates (x across, y up from the room's floor), d the view ray in the
// facade's frame (z into the building). Returns the room's lit colour.
vec3 room(vec2 o, vec2 size, float depth, vec3 d, float hue) {
  d.z = max(d.z, 1e-3);
  float tx = d.x > 0.0 ? (size.x - o.x) / max(d.x, 1e-4) : o.x / max(-d.x, 1e-4);
  float ty = d.y > 0.0 ? (size.y - o.y) / max(d.y, 1e-4) : o.y / max(-d.y, 1e-4);
  float tz = depth / d.z;
  float t = min(min(tx, ty), tz);
  vec3 h = vec3(o, 0.0) + d * t;
  vec3 wall = mix(vec3(0.78, 0.74, 0.66), vec3(0.62, 0.68, 0.74), hue);
  vec3 c;
  if (t == tz) c = wall * (h.y < 0.95 ? 0.4 + 0.3 * step(0.5, fract(h.x / 1.6)) : 1.0);   // back wall, desks
  else if (t == ty) c = d.y > 0.0 ? vec3(1.6, 1.55, 1.45) : vec3(0.22, 0.21, 0.2);       // lit ceiling, floor
  else c = wall * 0.75;
  return c * mix(1.0, 0.45, clamp(h.z / depth, 0.0, 1.0));
}

// ------------------------------------------------------------- shadowing ----

// 1 if the ray p + tL (t > 0) leaves the station without hitting anything solid.
float occl(vec3 p, vec3 L) {
  float rc = uR - uH;
  float a = dot(L.xy, L.xy);
  float b = dot(p.xy, L.xy);
  float pp = dot(p.xy, p.xy);
  if (a > 1e-9) {
    float d, s, t;
    // floor shell: solid wherever |z| <= half width
    d = b * b - a * (pp - uR * uR);
    if (d > 0.0) {
      s = sqrt(d);
      t = (-b - s) / a; if (t > EPS && abs(p.z + t * L.z) <= uHW) return 0.0;
      t = (-b + s) / a; if (t > EPS && abs(p.z + t * L.z) <= uHW) return 0.0;
    }
    // ceiling: solid except glass
    d = b * b - a * (pp - rc * rc);
    if (d > 0.0) {
      s = sqrt(d);
      t = (-b - s) / a;
      if (t > EPS) { vec3 q = p + t * L; if (abs(q.z) <= uHW && !ceilOpen(q)) return 0.0; }
      t = (-b + s) / a;
      if (t > EPS) { vec3 q = p + t * L; if (abs(q.z) <= uHW && !ceilOpen(q)) return 0.0; }
    }
    // hub barrel, open only where the shafts come in
    d = b * b - a * (pp - uHubR * uHubR);
    if (d > 0.0) {
      s = sqrt(d);
      t = (-b - s) / a; if (t > EPS) { vec3 q = p + t * L; if (abs(q.z) <= uHubHalfL && !inShaft(q, 0.0)) return 0.0; }
      t = (-b + s) / a; if (t > EPS) { vec3 q = p + t * L; if (abs(q.z) <= uHubHalfL && !inShaft(q, 0.0)) return 0.0; }
    }
  }
  if (abs(L.z) > 1e-6) {
    for (int i = 0; i < 2; i++) {
      float zw = i == 0 ? uHW : -uHW;
      float t = (zw - p.z) / L.z;
      if (t > EPS) {
        vec3 q = p + t * L;
        float r = length(q.xy);
        if (r >= rc && r <= uR && !sideGlass(q, 0.0)) return 0.0;
      }
      float zh = i == 0 ? uHubHalfL : -uHubHalfL;
      t = (zh - p.z) / L.z;
      if (t > EPS) { vec3 q = p + t * L; if (length(q.xy) <= uHubR && !capGlass(q, 0.0)) return 0.0; }
    }
  }
  // the towns' buildings
  if (hitTown(p, L)) return 0.0;
  // ribs: thin radial slabs at every ceiling frame, a beam under the ceiling
  // and a post down each wall; tested near the point and where the ray leaves
  // the rib layer
  if (uRibN > 0.5) {
    float cell = TAU / uRibN;
    float rr = rc + uRibD;
    float a0 = angOf(p.xy), a1 = a0;
    if (a > 1e-9) {
      float d = b * b - a * (pp - rr * rr);
      if (d > 0.0) {
        float t = (-b - sqrt(d)) / a;
        if (t < EPS) t = (-b + sqrt(d)) / a;
        if (t > EPS) a1 = angOf((p + t * L).xy);
      }
    }
    for (int c = 0; c < 2; c++) {
      float k0 = floor((c == 0 ? a0 : a1) / cell + 0.5);
      for (int j = -1; j <= 1; j++) {
        float ang = (k0 + float(j)) * cell;
        vec2 dir = vec2(cos(ang), sin(ang));
        vec3 n = vec3(-dir.y, dir.x, 0.0);
        float den = dot(L, n);
        if (abs(den) < 1e-6) continue;
        float t = -dot(p, n) / den;
        if (t <= EPS) continue;
        vec3 q = p + t * L;
        if (dot(q.xy, dir) <= 0.0) continue;
        float rq = length(q.xy);
        if (rq < rc || rq > uR || abs(q.z) > uHW) continue;
        if (rq < rr || (abs(q.z) > uHW - uRibD && !byLifts(ang, uRibD))) return 0.0;
      }
    }
  }
  // tree crowns: ellipsoids for the trees nearest the point, and nearest where
  // the ray crosses mean crown height
  if (uTreeN > 0.5) {
    float cell = TAU / uTreeN;
    float rcr = uR - uCrownH;
    float a0 = angOf(p.xy), a1 = a0;
    if (a > 1e-9) {
      float d = b * b - a * (pp - rcr * rcr);
      if (d > 0.0) {
        float t = (-b - sqrt(d)) / a;
        if (t < EPS) t = (-b + sqrt(d)) / a;
        if (t > EPS) a1 = angOf((p + t * L).xy);
      }
    }
    for (int c = 0; c < 2; c++) {
      float ac = c == 0 ? a0 : a1;
      for (int row = 0; row < 6; row++) {
        if (float(row) >= uTreeRows) break;
        float off = mod(float(row), 2.0) * 0.5;
        float k0 = floor(ac / cell - off + 0.5);
        for (int j = -1; j <= 1; j++) {
          int k = wrapTree(k0 + float(j));
          vec4 A = treeA(k, row), B = treeB(k, row);
          vec3 C = crownCentre(A, B);
          vec3 up = -vec3(cos(A.x), sin(A.x), 0.0);
          float sc = A.z / A.w - 1.0;           // squash the ellipsoid into a sphere
          vec3 oc = p - C;
          oc += dot(oc, up) * sc * up;
          vec3 Ls = L + dot(L, up) * sc * up;
          float rad = 0.86 * A.z;
          float aq = dot(Ls, Ls), bq = dot(oc, Ls);
          float dq = bq * bq - aq * (dot(oc, oc) - rad * rad);
          if (dq > 0.0 && (-bq + sqrt(dq)) / aq > EPS) return 0.0;
        }
      }
    }
  }
  return 1.0;
}

// ----------------------------------------------------------- texturing ----

float lines(float x, float period, float hw, float px) {
  float d = abs(fract(x / period + 0.5) - 0.5) * period;
  float l = 1.0 - smoothstep(hw, hw + px, d);
  return mix(l, min(1.0, 2.0 * hw / period), smoothstep(period * 0.15, period * 0.4, px));
}
// A painted line of half-width hw at distance x; far off it fades to its share of the pixel.
float aline(float x, float hw, float px) {
  return clamp((hw - x) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * hw / px);
}
// Bands of chevrons along v, 0.9 m apart, each 0.3 m wide; faded out with distance.
float chevrons(float v, float px) {
  float f = fract(v / 0.9);
  float e = px / 0.9;
  return smoothstep(0.0, e, f) * (1.0 - smoothstep(0.33, 0.33 + e, f)) * (1.0 - smoothstep(0.15, 0.4, px));
}
// Wayfinding on the deck, in the nearest spoke's colour (the same as in the hub):
// two lines down the middle of the ring with chevrons between them every 12 m
// pointing to that spoke's lifts; at the spoke, a lane out to each lift's near
// door and a band round its shaft. The colour changes halfway between spokes,
// where the lines break. Returns the paint's colour and coverage.
vec4 wayfind(vec3 p, float px) {
  if (uSpokeN < 0.5) return vec4(0.0);
  float ks;
  float d = abs(spokeOff(angOf(p.xy), ks) * uR);   // arc to the nearest spoke
  float halfway = PI * uR / uSpokeN;
  float az = abs(p.z);
  float lw = min(1.4, uPathHW * 0.7);              // the lines' distance from the middle
  float m = 0.0;
  // down the middle
  if (d > lw - 0.08 && d < halfway - 1.0) {
    m = aline(abs(az - lw), 0.07, px);
    if (az < lw - 0.3 && d > lw + 2.0 && d < halfway - 3.0) {
      float v = d - 0.7 * az;                       // chevrons' apex nearest the spoke
      m = max(m, chevrons(v, px) * step(mod(v, 12.0), 2.6));
    }
  }
  // the lanes out to the lifts' near doors, and a band round each shaft
  float doorZ = uCarZ - uShaftHalf - 0.4;
  if (az > lw - 0.08 && az < doorZ) {
    m = max(m, aline(abs(d - lw), 0.07, px));
    if (d < lw - 0.3 && az > lw + 1.0) m = max(m, chevrons((doorZ - az) - 0.7 * d, px));
  }
  if (d < lw - 0.3 && az < lw - 0.3) m = max(m, aline(abs(length(vec2(d, az)) - lw * 0.6), 0.07, px));   // a ring where they meet
  float ring = max(d, abs(az - uCarZ));
  m = max(m, aline(abs(ring - uShaftHalf - 0.5), 0.15, px));
  // the far door: a short run of chevrons, as in the hub
  float vf = az - uCarZ - uShaftHalf - 0.35;
  if (d < 1.0 && vf > 0.2 && vf < 3.0) m = max(m, chevrons(vf - 0.7 * d, px));
  return vec4(spokeCode(ks), m * 0.9);
}
// A building's facade at (u, v) metres (along, up from its foot): shopfronts
// and signs on the ground floor, bands of office windows above, rooms seen
// through the glass (interior mapping). type 0 shops, 1 offices, 2 shops
// under offices; bh its height; rd the view ray in the facade's frame (x
// along, y up, z into the building); Ng the facade's normal, Vv toward the eye.
void facade(float u, float v, vec2 fp, float type, float seed, float bh, vec3 rd, vec3 Ng, vec3 Vv,
            inout vec3 alb, inout float rough, inout vec3 emis, inout vec3 N, inout float amb) {
  bool shops = type < 0.5 || type > 1.5;
  float glass = 0.0;
  vec3 rm = vec3(0.0);
  const float GROUND = 5.0, ST = 3.8;
  if (v < GROUND) {
    if (v > 0.15 && v < 4.0) {                     // shopfronts (or a lobby), mullions every 2 m
      glass = 1.0 - lines(u, 2.0, 0.05, fp.x);
      float unit = floor(u / 8.0);
      float hue = hash12(vec2(unit, seed * 97.0));
      rm = room(vec2(mod(u, 8.0), v - 0.15), vec2(8.0, 3.85), 9.0, rd, hue)
         * (shops ? mix(vec3(1.0, 0.82, 0.6), vec3(0.85, 0.95, 1.0), step(0.6, hue)) * 0.75 : vec3(0.5));
    } else if (shops && v > 4.15 && v < 4.85) {    // a lit sign over each shop
      float unit = floor(u / 8.0);
      float h1 = hash12(vec2(unit, seed * 51.0));
      vec3 sc = h1 < 0.2 ? vec3(0.9, 0.2, 0.15) : h1 < 0.4 ? vec3(0.2, 0.55, 0.9) : h1 < 0.6 ? vec3(0.95, 0.7, 0.2)
              : h1 < 0.8 ? vec3(0.3, 0.8, 0.45) : vec3(0.9, 0.9, 0.85);
      float lx = mod(u, 8.0);
      float letters = step(1.2, lx) * step(lx, 1.2 + 2.0 + 3.0 * h1) * step(0.35, hash12(vec2(floor(u * 3.0), unit)));
      float ly = step(4.3, v) * step(v, 4.7);
      alb = vec3(0.06); rough = 0.4;
      emis += sc * letters * ly * 0.9;
    }
  } else if (v < bh - 0.8) {
    float n = floor((v - GROUND) / ST);
    float fv = v - GROUND - n * ST;
    float lo = type < 0.5 ? 1.3 : 0.95, hi = type < 0.5 ? 2.6 : 3.5;
    float bay = type < 0.5 ? 3.0 : 1.5;
    float band = step(lo, fv) * step(fv, hi);
    glass = band * (1.0 - lines(u, bay, 0.05, fp.x));
    float roomN = floor(u / 4.5);
    float hr = hash12(vec2(roomN + n * 31.0, seed * 73.0));
    float lit = hr < 0.3 ? 0.08 : 0.4 + 0.5 * hr;
    rm = room(vec2(mod(u, 4.5), fv), vec2(4.5, ST), 6.0, rd, hash12(vec2(n, seed))) * lit * vec3(1.0, 0.96, 0.88) * 0.55;
    if (hash12(vec2(roomN * 1.7 + n, seed * 13.0)) < 0.15) rm = vec3(0.32, 0.29, 0.24) * lit * 0.6;   // blinds down
  }
  if (glass > 0.0) {
    float F = 0.04 + 0.96 * pow(1.0 - max(dot(Ng, Vv), 0.0), 5.0);
    emis += rm * (1.0 - F) * glass;
    alb = mix(alb, vec3(0.015, 0.02, 0.025), glass);
    rough = mix(rough, 0.06, glass);
    amb = mix(amb, 0.05, glass);
    N = normalize(mix(N, Ng, glass));
  }
}

// Arc length that tiles evenly round the ring (no seam at angle 0).
float arcM(vec2 xy, float r, float period) {
  float n = max(1.0, floor(TAU * r / period + 0.5));
  return angOf(xy) / TAU * n * period;
}

// Sample a tile by metre coordinates with explicit gradients, so the wrap of
// the arc coordinate at angle 0 never shows as a seam.
vec4 samp(sampler2D t, vec2 uv, vec2 dx, vec2 dy, float size) {
  return textureGrad(t, uv / size, dx / size, dy / size);
}
vec3 tnorm(sampler2D t, vec2 uv, vec2 dx, vec2 dy, float size, float k) {
  vec3 n = samp(t, uv, dx, dy, size).xyz * 2.0 - 1.0;
  n.xy *= k;
  return n;
}
// Triplanar albedo and normal (whiteout blend) for odd shapes.
void triplanar(sampler2D ta, sampler2D tn, vec3 p, vec3 N, float size, float k, out vec4 alb, out vec3 nrm) {
  vec3 w = pow(abs(N), vec3(4.0));
  w /= (w.x + w.y + w.z);
  vec2 ux = p.zy / size, uy = p.xz / size, uz = p.xy / size;
  alb = texture(ta, ux) * w.x + texture(ta, uy) * w.y + texture(ta, uz) * w.z;
  vec3 nx = texture(tn, ux).xyz * 2.0 - 1.0; nx.xy *= k;
  vec3 ny = texture(tn, uy).xyz * 2.0 - 1.0; ny.xy *= k;
  vec3 nz = texture(tn, uz).xyz * 2.0 - 1.0; nz.xy *= k;
  nx = vec3(nx.xy + N.zy, abs(nx.z) * N.x);
  ny = vec3(ny.xy + N.xz, abs(ny.z) * N.y);
  nz = vec3(nz.xy + N.xy, abs(nz.z) * N.z);
  nrm = normalize(nx.zyx * w.x + ny.xzy * w.y + nz.xyz * w.z);
}

// Flowers in the beds: a jittered dot per 11 cm cell, colours by stretch of bed.
vec4 flowers(vec2 m, float px) {
  vec2 c = m / 0.11;
  vec2 id = floor(c);
  vec2 f = fract(c) - 0.5 - (hash22(id) - 0.5) * 0.4;
  float has = step(0.35, hash12(id + 7.3));
  float ang = atan(f.y, f.x);
  float rr = 0.32 * (0.75 + 0.25 * cos(5.0 * ang + hash12(id) * 6.0));
  float d = length(f);
  float seg = floor(m.x / 5.0) + 17.0 * sign(m.y);
  float pick = hash12(vec2(seg, 3.0));
  vec3 col = pick < 0.2 ? vec3(0.55, 0.05, 0.06) : pick < 0.4 ? vec3(0.6, 0.45, 0.04) : pick < 0.6 ? vec3(0.28, 0.08, 0.45)
           : pick < 0.8 ? vec3(0.62, 0.6, 0.55) : vec3(0.65, 0.22, 0.03);
  col *= 0.8 + 0.4 * hash12(id + 1.1);
  if (d < 0.09) col = vec3(0.6, 0.45, 0.05);
  float cover = has * (1.0 - smoothstep(rr - 0.03, rr + 0.03, d));
  cover = mix(cover, has * 0.25, smoothstep(0.008, 0.03, px));   // average out far away
  return vec4(col, cover);
}

// GGX specular, scaled by π to match the diffuse convention (albedo × E × N·L).
vec3 ggx(vec3 N, vec3 V, vec3 L, float rough, vec3 F0) {
  vec3 H = normalize(V + L);
  float NoH = max(dot(N, H), 0.0), NoV = max(dot(N, V), 1e-4), NoL = max(dot(N, L), 0.0), VoH = max(dot(V, H), 0.0);
  float a = max(rough * rough, 0.006);
  float a2 = a * a;
  float dd = NoH * NoH * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * dd * dd);
  float k = a * 0.5;
  float G = (NoV / (NoV * (1.0 - k) + k)) * (NoL / (NoL * (1.0 - k) + k));
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - VoH, 5.0);
  return D * G * F / (4.0 * NoV * max(NoL, 1e-4)) * PI * NoL;
}

void main() {
  vec3 p = vPos;
  vec3 dpx = dFdx(p), dpy = dFdy(p);
  float px = length(fwidth(p));
  vec2 uvx = dFdx(vUv), uvy = dFdy(vUv);
  gPx = px;
  if (uKind == 1 && ceilOpen(p)) discard;
  if (uKind == 2 && sideGlass(p, 0.0)) discard;
  if (uKind == 6 && px > 1.2) discard;          // beams far thinner than a pixel: drawn as lines (see station.js)
  bool hubCap = uKind == 3 && abs(vNrm.z) > 0.5;
  if (uKind == 3 && (hubCap ? capGlass(p, 0.0) : inShaft(p, 0.0))) discard;

  vec3 Ng = normalize(vNrm);
  if (!gl_FrontFacing) Ng = -Ng;
  bool shell = uKind <= 2;
  bool inside = gl_FrontFacing && shell;
  bool hubIn = uKind == 3 && !gl_FrontFacing;
  float r = length(p.xy);
  float rc = uR - uH;
  vec3 rhat = vec3(p.xy / max(r, 1e-3), 0.0);
  vec3 upL = -rhat;                              // "up" for someone standing here
  vec3 T = vec3(-rhat.y, rhat.x, 0.0);           // along the ring
  vec2 dux = vec2(dot(dpx, T), dpx.z), duy = vec2(dot(dpy, T), dpy.z);
  float az = abs(p.z);

  vec3 alb = vec3(0.5);
  vec3 N = Ng;
  vec3 emis = vec3(0.0);
  float rough = 0.7, metal = 0.0;
  float amb = 0.0;        // share of the cabin lighting this surface gets
  float ao = 1.0;

  if (inside && uKind == 0) {
    // floor: paved path, a stone curb, flower beds, lawn, steel deck by the walls
    float bedOut = uPathHW + uBedW;
    float edgeIn = uHW - min(2.0, uHW * 0.2);
    vec3 tn = vec3(0.0, 0.0, 1.0);
    vec4 tx;
    bool town = inZoneA(angOf(p.xy));
    if (town) {
      // the towns: paved all over, a lighter boulevard down the middle, steel by the walls
      vec2 uv = vec2(arcM(p.xy, uR, uSizeA), p.z);
      tx = samp(uAlbA, uv * 1.25, dux * 1.25, duy * 1.25, uSizeA);
      tn = tnorm(uNrmA, uv * 1.25, dux * 1.25, duy * 1.25, uSizeA, 0.7);
      alb = tx.rgb * (az < uStreetHW ? 1.25 : 0.95); rough = tx.a;
      float kerb = 1.0 - smoothstep(0.15, 0.15 + px, abs(az - uStreetHW));
      alb = mix(alb, vec3(0.32, 0.31, 0.3), kerb);
      float ks;
      float sArc = spokeOff(angOf(p.xy), ks) * uR;
      float ring = max(abs(sArc), abs(az - uCarZ));
      alb = mix(alb, vec3(0.5, 0.48, 0.44), (1.0 - smoothstep(uShaftHalf + 2.8, uShaftHalf + 2.8 + px, ring)) * 0.6);
      if (az > edgeIn) { alb = vec3(0.2, 0.21, 0.22); metal = 0.6; rough = 0.5; }
      ao *= townAO(p);
    } else if (az < uPathHW + 0.12) {
      vec2 uv = vec2(arcM(p.xy, uR, uSizeA), p.z + uPathHW);
      tx = samp(uAlbA, uv, dux, duy, uSizeA);
      tn = tnorm(uNrmA, uv, dux, duy, uSizeA, 1.0);
      alb = tx.rgb; rough = tx.a;
      if (az > uPathHW) { alb = alb * 1.25 + 0.03; tn = vec3(0.0, 0.0, 1.0); }      // curb
      float s25 = arcM(p.xy, uR, 25.0);
      float mark = lines(s25, 25.0, 0.05, px) * step(az, uPathHW - 0.2);           // brass inlay every 25 m
      alb = mix(alb, vec3(0.55, 0.38, 0.12), mark); metal = mark; rough = mix(rough, 0.3, mark);
    } else if (az < bedOut) {
      vec2 uv = vec2(arcM(p.xy, uR, uSizeD), p.z);
      tx = samp(uAlbD, uv, dux, duy, uSizeD);
      tn = tnorm(uNrmD, uv, dux, duy, uSizeD, 1.0);
      alb = tx.rgb; rough = tx.a;
      float leafy = smoothstep(0.45, 0.6, vnoise(vec2(arcM(p.xy, uR, 1.0), p.z) * 3.0));
      alb = mix(alb, vec3(0.04, 0.09, 0.025), leafy * 0.8);
      vec4 fl = flowers(vec2(arcM(p.xy, uR, 0.11), p.z), px);
      alb = mix(alb, fl.rgb, fl.a);
      rough = mix(rough, 0.6, fl.a);
    } else if (az < edgeIn) {
      vec2 uv = vec2(arcM(p.xy, uR, uSizeB), p.z);
      tx = samp(uAlbB, uv, dux, duy, uSizeB);
      tn = tnorm(uNrmB, uv, dux, duy, uSizeB, 1.0);
      alb = tx.rgb; rough = tx.a;
      float s3 = arcM(p.xy, uR, 3.0);
      alb *= 1.0 + 0.07 * (smoothstep(0.4, 0.6, fract(s3 / 3.0)) * 2.0 - 1.0);                // mowing stripes
      alb *= 0.85 + 0.3 * vnoise(vec2(arcM(p.xy, uR, 1.0), p.z) * 0.15);
    } else {
      vec2 uv = vec2(arcM(p.xy, uR, uSizeC), p.z);
      tx = samp(uAlbC, uv, dux, duy, uSizeC);
      tn = tnorm(uNrmC, uv, dux, duy, uSizeC, 1.0);
      alb = tx.rgb; rough = tx.a; metal = 0.6;
    }
    if (az < edgeIn) {
      vec4 wf = wayfind(p, px);
      alb = mix(alb, wf.rgb * wf.rgb * 0.65, wf.a);     // deeper than in the hub, to stand out in sunlight
      rough = mix(rough, 0.45, wf.a); metal *= 1.0 - wf.a;
    }
    N = normalize(T * tn.x + vec3(0.0, 0.0, 1.0) * tn.y + Ng * tn.z);
    amb = 1.0;
    ao *= mix(0.45, 1.0, smoothstep(0.0, 1.6, uHW - az));                         // walls' corner
    // shade under the canopies
    if (uTreeN > 0.5) {
      float cell = TAU / uTreeN;
      float ap = angOf(p.xy);
      for (int row = 0; row < 6; row++) {
        if (float(row) >= uTreeRows) break;
        float k0 = floor(ap / cell - mod(float(row), 2.0) * 0.5 + 0.5);
        for (int j = -1; j <= 1; j++) {
          int k = wrapTree(k0 + float(j));
          vec4 A = treeA(k, row), B = treeB(k, row);
          vec3 base = vec3(uR * cos(A.x), uR * sin(A.x), A.y);
          float d2 = dot(p - base, p - base);
          ao *= 1.0 - 0.55 * exp(-d2 / (A.z * A.z * 1.1));
          ao *= 1.0 - 0.5 * exp(-d2 / (B.w * B.w * 6.0));                         // trunk foot
        }
      }
    }
    // benches and lamp feet
    if (uLampN > 0.5) {
      float cell = TAU / uLampN;
      float k0 = floor(angOf(p.xy) / cell);
      for (int j = -1; j <= 1; j++) {
        float k = k0 + float(j);
        float side = mod(k, 2.0) < 0.5 ? 1.0 : -1.0;
        float ang = (k + 0.5) * cell;
        if (inZoneA(ang)) continue;
        vec3 c = vec3(uR * cos(ang), uR * sin(ang), 0.0);
        vec3 dl = p - c - vec3(0.0, 0.0, side * uLampZ);
        ao *= 1.0 - 0.6 * exp(-dot(dl, dl) / 0.03);
        vec3 db = p - c - vec3(0.0, 0.0, -side * (uPathHW + 0.4));
        float along = dot(db, T), across = db.z;
        ao *= 1.0 - 0.45 * exp(-(along * along / 0.9 + across * across / 0.06));
      }
    }
  } else if (inside && uKind == 1) {
    // ceiling: acoustic tiles, dark skylight frames, light strips along it
    vec2 uv = vec2(arcM(p.xy, rc, uSizeA), p.z);
    vec4 tx = samp(uAlbA, uv, dux, duy, uSizeA);
    vec3 tn = tnorm(uNrmA, uv, dux, duy, uSizeA, 1.0);
    alb = tx.rgb; rough = tx.a;
    N = normalize(T * tn.x + vec3(0.0, 0.0, 1.0) * tn.y + Ng * tn.z);
    if (ceilGlass(p, 0.12) || inShaft(p, 0.3)) { alb = vec3(0.05, 0.055, 0.06); rough = 0.35; metal = 0.8; N = Ng; }
    float sz = uCeilFill > 0.0 && uCeilHalfZ > 0.5 ? uCeilHalfZ + 0.6 : uHW * 0.5;
    float strip = 1.0 - smoothstep(0.15, 0.15 + px, abs(az - sz));
    emis = vec3(1.0, 0.94, 0.84) * strip * uCabin * 3.0;
    if (inZoneA(angOf(p.xy))) {
      // over the towns, light panels in a grid
      vec2 g = vec2(arcM(p.xy, rc, 6.0), p.z + 3.0);
      vec2 f = abs(mod(g, 6.0) - 3.0);
      float panel = (1.0 - smoothstep(0.7, 0.7 + px, f.x)) * (1.0 - smoothstep(0.7, 0.7 + px, f.y));
      emis += vec3(1.0, 0.96, 0.9) * panel * (0.15 + uCabin * 3.0);
    }
    amb = 0.4;
    ao *= mix(0.55, 1.0, smoothstep(0.0, 1.2, uHW - az));
  } else if (inside && uKind == 2) {
    // side walls: panels, a steel skirting, dark anodised window frames
    float h = uR - r;
    vec2 uv = vec2(arcM(p.xy, uR, uSizeA), h);
    vec2 dhx = vec2(dot(dpx, T), dot(dpx, upL)), dhy = vec2(dot(dpy, T), dot(dpy, upL));
    vec4 tx = samp(uAlbA, uv, dhx, dhy, uSizeA);
    vec3 tn = tnorm(uNrmA, uv, dhx, dhy, uSizeA, 1.0);
    alb = tx.rgb; rough = tx.a;
    N = normalize(T * tn.x + upL * tn.y + Ng * tn.z);
    if (h < 0.18) { alb = vec3(0.10, 0.105, 0.11); rough = 0.4; metal = 0.7; N = Ng; }
    if (sideGlass(p, 0.1)) { alb = vec3(0.05, 0.055, 0.06); rough = 0.3; metal = 0.8; N = Ng; }
    amb = 0.75;
    ao *= mix(0.5, 1.0, smoothstep(0.0, 1.2, h)) * mix(0.6, 1.0, smoothstep(0.0, 1.0, uH - h));
  } else if (shell) {
    // outer hull of the ring, seen from outside (floor: deck plate in C; others: hull in B)
    bool wallSide = uKind == 2;
    vec2 hx = wallSide ? vec2(dot(dpx, T), dot(dpx, upL)) : dux;
    vec2 hy = wallSide ? vec2(dot(dpy, T), dot(dpy, upL)) : duy;
    vec4 tx; vec3 tn;
    if (uKind == 0) {
      vec2 uv = vec2(arcM(p.xy, r, uSizeC), p.z);
      tx = samp(uAlbC, uv, hx, hy, uSizeC); tn = tnorm(uNrmC, uv, hx, hy, uSizeC, 1.0);
      tx.rgb *= 1.6;
    } else {
      vec2 uv = wallSide ? vec2(arcM(p.xy, r, uSizeB), uR - r) : vec2(arcM(p.xy, r, uSizeB), p.z);
      tx = samp(uAlbB, uv, hx, hy, uSizeB); tn = tnorm(uNrmB, uv, hx, hy, uSizeB, 1.0);
    }
    alb = tx.rgb; rough = tx.a; metal = 0.3;
    vec3 Bv = wallSide ? upL : vec3(0.0, 0.0, 1.0);
    N = normalize(T * tn.x + Bv * tn.y + Ng * tn.z);
    if (uKind == 1 && ceilGlass(p, 0.15)) { alb = vec3(0.07); N = Ng; }
    if (uKind == 2 && sideGlass(p, 0.12)) { alb = vec3(0.07); N = Ng; }
    if (uKind == 2 && uBldN > 0.5) {
      // a town's outer buildings back onto the side walls: from outside, their
      // windows show in the hull (from inside the wall stays plain)
      float kk;
      float sA = spokeOff(angOf(p.xy), kk) * uR, hh = uR - r;
      vec2 fpw = vec2(fwidth(sA), fwidth(hh));
      vec3 Tf = normalize(cross(upL, Ng));
      vec3 Vv = normalize(cameraPosition - p);
      vec3 rd = vec3(dot(-Vv, Tf), dot(-Vv, upL), dot(Vv, Ng));
      for (int i = 0; i < MAXB; i++) {
        if (float(i) >= uBldN) break;
        vec4 A = uBldA[i], B = uBldB[i];
        if (A.y * p.z <= 0.0 || abs(A.y) + A.w < uHW - 5.0) continue;
        float x = sA - A.x;
        if (abs(x) > A.z - 0.3 || hh > B.x || hh < 0.0) continue;
        facade(x * sign(dot(Tf, T)) + A.z, hh, fpw, 1.0, B.z, B.x, rd, Ng, Vv, alb, rough, emis, N, amb);
        break;
      }
    }
  } else {
    vec4 tx; vec3 tn;
    if (hubIn) {                                        // inside the hub: panels, light strips, framed openings
      if (hubCap) {
        triplanar(uAlbB, uNrmB, p, Ng, uSizeB, 1.0, tx, N);
        alb = tx.rgb; rough = tx.a;
        if (capGlass(p, 0.25)) { alb = vec3(0.05, 0.055, 0.06); rough = 0.35; metal = 0.8; N = Ng; }
        // a ring of lamps round the window, and a painted docking target round the hatch
        float rr = length(p.xy), ring = uHubR * 0.88;
        float aa = angOf(p.xy) * ring;
        float nL = max(12.0, floor(TAU * ring / 2.0));
        float cellL = TAU * ring / nL;
        vec2 dl = vec2(mod(aa, cellL) - 0.5 * cellL, rr - ring);
        emis += vec3(1.0, 0.9, 0.75) * (1.0 - smoothstep(0.12, 0.12 + px, length(dl))) * (0.3 + uCabin * 3.0);
        float hatch = max(1.2, uHubR * 0.16);
        float tgt = (1.0 - smoothstep(0.08, 0.08 + px, abs(rr - hatch - 0.35))) * step(0.5, fract(angOf(p.xy) * 4.0 / TAU));
        alb = mix(alb, vec3(0.75, 0.55, 0.1), tgt);
      } else {
        vec2 uv = vec2(arcM(p.xy, uHubR, uSizeB), p.z);
        tx = samp(uAlbB, uv, dux, duy, uSizeB);
        vec3 tn = tnorm(uNrmB, uv, dux, duy, uSizeB, 1.0);
        alb = tx.rgb; rough = tx.a;
        N = normalize(T * tn.x + vec3(0.0, 0.0, 1.0) * tn.y + Ng * tn.z);
        float sa = arcM(p.xy, uHubR, TAU * uHubR / 4.0);
        float d4 = abs(mod(sa + TAU * uHubR / 8.0, TAU * uHubR / 4.0) - TAU * uHubR / 8.0);
        emis = vec3(1.0, 0.95, 0.88) * (1.0 - smoothstep(0.25, 0.25 + px, d4)) * (0.2 + uCabin * 3.0);
        float rail = lines(p.z, 8.0, 0.05, px);                     // handrail rings every 8 m
        alb = mix(alb, vec3(0.7, 0.45, 0.1), rail);
        if (uSpokeN > 0.5) {
          float ks;
          float sH = spokeOff(angOf(p.xy), ks) * uHubR;               // arc from the nearest spoke, at the wall
          vec3 code = spokeCode(ks);                                    // each spoke's colour
          // garden strips halfway between the spokes, under grow lights, clear of the light strips
          float spH = TAU * uHubR / uSpokeN;
          float mid = abs(abs(sH) - 0.5 * spH);
          float bedW = min(1.4, spH * 0.18);
          if (mid < bedW && abs(p.z) < uHubHalfL - 1.5 && d4 > 0.6) {
            vec2 gv = vec2(sH, p.z);
            vec4 lv = samp(uAlbC, gv * 1.6, dux * 1.6, duy * 1.6, uSizeC);
            float far = smoothstep(0.08, 0.35, px);                      // fade the fine detail out with distance
            // planting trays 1.5 m long, plants in clumps, the odd one in fruit or flower
            float row = fract(p.z / 1.5);
            float tray = mix(smoothstep(0.0, 0.07, row) * smoothstep(1.0, 0.93, row), 0.9, far);
            // a plant in each 0.45 m cell: a round head of leaves, a little off-centre, of varied size and green
            vec2 cg = gv / 0.45;
            vec2 cell = floor(cg);
            vec2 jit = vec2(hash12(cell + 3.1), hash12(cell + 7.7)) - 0.5;
            float rad = 0.28 + 0.14 * hash12(cell + 1.3);
            float dc = length(fract(cg) - 0.5 - jit * 0.25);
            float plant = mix(1.0 - smoothstep(rad, rad + px / 0.45 + 0.04, dc), 0.75, far);
            float shade = mix(0.55 + 0.45 * smoothstep(rad, 0.0, dc), 0.8, far);   // darker towards each head's rim
            vec3 leaf = mix(vec3(0.07, 0.24, 0.05), vec3(0.3, 0.55, 0.1), hash12(cell)) * (0.35 + 1.3 * lv.g) * shade;
            float fruit = step(0.9, hash12(cell + 17.0)) * (1.0 - smoothstep(0.08, 0.1, length(fract(cg * 3.0) - 0.5))) * plant * (1.0 - far);
            leaf = mix(leaf, hash12(cell + 5.0) < 0.5 ? vec3(0.75, 0.16, 0.1) : vec3(0.85, 0.7, 0.15), fruit);
            leaf = mix(vec3(0.09, 0.07, 0.05), leaf, plant);                  // between them, the dark growing medium
            float edge = smoothstep(bedW - 0.15, bedW - 0.15 + px, mid);
            alb = mix(mix(vec3(0.16, 0.13, 0.1), leaf, tray), vec3(0.55, 0.56, 0.58), edge); rough = mix(0.75, 0.4, edge); metal = 0.0;
            emis += vec3(0.45, 0.2, 0.5) * (0.015 + uCabin * 0.06) * (1.0 - edge) * tray * plant;            // grow light on the leaves
            emis += vec3(0.9, 0.35, 0.95) * (1.0 - smoothstep(0.04, 0.04 + px, abs(mid - bedW + 0.08))) * (0.2 + uCabin * 1.5);   // the light bars along each edge
          }
          // round each lift: a collar in its spoke's colour, and chevrons on the floor
          // pointing to the doors at the car's ±z ends
          float across = sH, cz = abs(p.z) - uCarZ;
          if (inShaft(p, 0.35)) { alb = code * 0.8; rough = 0.4; metal = 0.3; N = Ng; }
          float v = abs(cz) - uShaftHalf - 0.35;
          if (abs(across) < 1.0 && v > 0.2 && v < 3.0) {
            alb = mix(alb, code, chevrons(v - abs(across) * 0.7, px) * 0.9);
          }
        } else if (inShaft(p, 0.35)) { alb = vec3(0.6, 0.42, 0.08); rough = 0.4; metal = 0.5; N = Ng; }
      }
      amb = 0.9;
    } else if (uKind == 3) {                            // the hub from outside
      triplanar(uAlbA, uNrmA, p, Ng, uSizeA, 1.0, tx, N);
      alb = tx.rgb; rough = tx.a; metal = 0.3;
      if (hubCap && capGlass(p, 0.25)) { alb = vec3(0.07); N = Ng; }
    } else if (uKind == 4) {                            // bark
      triplanar(uAlbA, uNrmA, p, Ng, uSizeA, 1.2, tx, N);
      alb = tx.rgb * vCol; rough = 0.95;
      amb = 0.75;
    } else if (uKind == 5) {                            // leaves
      triplanar(uAlbA, uNrmA, p, Ng, uSizeA, 2.5, tx, N);
      alb = tx.rgb * vCol * 2.2; rough = 0.6;           // vertex colour: species tint × baked shade
      amb = 0.55 + 0.35 * max(0.0, dot(Ng, upL));
    } else if (uKind == 6) {                            // painted steel ribs
      triplanar(uAlbA, uNrmA, p, Ng, uSizeA * 0.5, 0.6, tx, N);
      alb = vec3(0.66, 0.66, 0.64) * (0.8 + 0.4 * tx.r); rough = 0.4;
      amb = 0.6;
    } else if (uKind == 7) {                            // bench slats
      triplanar(uAlbA, uNrmA, p, Ng, uSizeA, 1.0, tx, N);
      alb = tx.rgb; rough = tx.a;
      amb = 0.85;
    } else if (uKind == 8) {                            // dark powder-coated metal
      triplanar(uAlbA, uNrmA, p, Ng, uSizeA, 0.4, tx, N);
      alb = vec3(0.04, 0.045, 0.05) * (0.8 + 0.4 * tx.r); rough = 0.35; metal = 0.6;
      amb = 0.8;
    } else if (uKind == 10) {                           // the towns' buildings
      float type = vCol.r, seed = vCol.g, bh = vCol.b;
      if (type > 9.5) {                                 // flat roofs
        triplanar(uAlbA, uNrmA, p, Ng, uSizeA, 0.6, tx, N);
        alb = vec3(0.17, 0.17, 0.18) * (0.75 + 0.5 * tx.r); rough = 0.9;
        amb = 0.6;
      } else {
        vec3 clad = seed < 0.25 ? vec3(0.62, 0.56, 0.47) : seed < 0.5 ? vec3(0.72, 0.72, 0.7)
                  : seed < 0.75 ? vec3(0.56, 0.34, 0.26) : vec3(0.38, 0.43, 0.49);
        tx = samp(uAlbA, vUv, uvx, uvy, uSizeA);
        vec3 tn = tnorm(uNrmA, vUv, uvx, uvy, uSizeA, 0.6);
        vec3 Tf = normalize(cross(upL, Ng));
        alb = clad * (0.75 + 0.5 * tx.r); rough = 0.75;
        N = normalize(Tf * tn.x + upL * tn.y + Ng * tn.z);
        amb = 0.7;
        float u = vUv.x, v = vUv.y;
        vec3 Vv = normalize(cameraPosition - p);
        vec3 rd = vec3(dot(-Vv, Tf), dot(-Vv, upL), dot(Vv, Ng));
        facade(u, v, fwidth(vUv), type, seed, bh, rd, Ng, Vv, alb, rough, emis, N, amb);
        ao *= mix(0.6, 1.0, smoothstep(0.0, 1.5, v));
      }
    } else {                                            // lamp globe
      alb = vec3(0.8); rough = 0.2;
      emis = vec3(1.0, 0.85, 0.6) * uCabin * 12.0;
      amb = 0.5;
    }
  }

  vec3 V = normalize(cameraPosition - p);
  vec3 F0 = mix(vec3(0.04), alb, metal);
  vec3 dif = alb * (1.0 - metal);
  vec3 col = emis;

  // sun
  if (dot(Ng, uSunDir) > 0.0) {
    float vis = occl(p + Ng * 0.02, uSunDir);
    if (vis > 0.0) {
      float ndl = max(dot(N, uSunDir), 0.0);
      col += uSunCol * vis * (dif * ndl + ggx(N, V, uSunDir, max(rough, 0.12), F0));
    }
  }
  // moon: a broad source; wrapped falloff and visibility of its centre
  float ndm = dot(Ng, uMoonDir);
  if (ndm > -0.4) {
#if QUALITY > 0
    float vis = occl(p + Ng * 0.02, uMoonDir);
#else
    float vis = 1.0;
#endif
    col += uMoonCol * dif * clamp((dot(N, uMoonDir) + 0.4) / 1.4, 0.0, 1.0) * vis;
  }

  bool lit = inside || hubIn || uKind >= 4;
  if (lit) {
    // cabin light: mostly from above; sunlight bounced off nearby floor from below
    float hemi = 0.6 + 0.4 * dot(N, upL);
    vec3 cabin = vec3(1.0, 0.95, 0.88) * (uCabin * amb * hemi);
    vec3 bounce = vec3(0.9, 1.0, 0.85) * uBounce * (0.6 - 0.4 * dot(N, upL));
    col += (dif + F0 * 0.25) * (cabin + bounce) * ao;
#if QUALITY > 1
    // pools of light from the lamps along the path
    if (uLampN > 0.5 && uCabin > 0.0) {
      float cell = TAU / uLampN;
      float k0 = floor(angOf(p.xy) / cell);
      for (int j = -1; j <= 1; j++) {
        float k = k0 + float(j);
        float side = mod(k, 2.0) < 0.5 ? 1.0 : -1.0;
        float ang = (k + 0.5) * cell;
        if (inZoneA(ang)) continue;
        vec3 lp = vec3((uR - uLampH) * cos(ang), (uR - uLampH) * sin(ang), side * uLampZ);
        vec3 dl = lp - p;
        float d2 = dot(dl, dl);
        vec3 Ll = dl * inversesqrt(d2);
        float down = smoothstep(-0.2, 0.4, dot(-Ll, -upL));      // shade throws light down
        col += vec3(1.0, 0.82, 0.55) * uCabin * 7.0 / (d2 + 0.6) * down * (dif * max(dot(N, Ll), 0.0) + ggx(N, V, Ll, max(rough, 0.2), F0) * 0.5);
      }
    }
#endif
  } else {
    col += dif * vec3(0.002);   // earthshine and starlight: next to nothing
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
