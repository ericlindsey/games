// The walker's motion in the station's rotating frame, and the lift cars.
// Pure: no Three.js, so it runs in the unit tests.
//
// Station frame (metres): spin axis +Z, floor r = R, ceiling r = R − H, hub
// barrel r = hubR. The station turns at ω about +Z, so in its frame a body in
// free flight feels the centrifugal ω²r outward and the Coriolis −2ω×v. Rather
// than integrate those, a flight step is solved exactly: in the inertial frame
// the body moves in a straight line, then the result is turned back by −ωh.
//
// The walker is a point at eye height: `e` is the eye. On a surface the eye
// sits EYE above it along the surface's up. Surfaces:
//   floor  the deck (r = R), up = toward the axis
//   roof   a building's roof (b: building index, k: town)
//   hub    the inside of the hub barrel (r = hubR), up = toward the axis
//   car    a lift car's floor (k: spoke), moving with the car
//   cap    an end wall of the hub (side ±1), up = ∓z; you cling, not walk

import { spokeOffset, spokeIndex } from './layout.js';
import { G0, EYE } from './physics.js';

const TAU = Math.PI * 2;
const clampN = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const MARGIN = 0.35;          // m, how close the eye comes to walls

/** Legs: they push at about 2.2 g over 0.4 m, so a standing jump at 1 g rises ~0.5 m. */
export const LEG = { push: 2.25 * G0, stroke: 0.4 };

/** Take-off speed (m/s) for a jump against an apparent gravity `gApp` (m/s²). */
export function pushSpeed(gApp) {
  return Math.sqrt(2 * LEG.stroke * Math.max(0, LEG.push - gApp));
}

/**
 * Lift cars: two per spoke (car 2k at −z, 2k + 1 at +z), a counterweighted
 * pair that always moves together, one up and one down. d is how far the car
 * floor has risen from the deck (0..travel); the −z car starts at the deck.
 */
export function makeCars(L) {
  const cars = [];
  for (let k = 0; k < L.spokeN; k++) {
    for (const j of [0, 1]) {
      const d = j ? L.liftTravel : 0;
      cars.push({ i: 2 * k + j, k, j, zc: (j ? 1 : -1) * L.carZ, ang: (k * TAU) / L.spokeN, d, v: 0, a: 0, dest: d, express: false, boost: false });
    }
  }
  return cars;
}

/** The other car of a pair. */
export const partner = (cars, car) => cars[car.i ^ 1];

/** Send a stopped pair on its way: this car to the other end, its partner the other way. */
export function sendPair(L, cars, car) {
  const o = partner(cars, car);
  if (car.v !== 0 || o.v !== 0) return false;
  car.dest = car.d > L.liftTravel / 2 ? 0 : L.liftTravel;
  o.dest = L.liftTravel - car.dest;
  return true;
}

export function carFloorR(L, car) { return L.R - car.d; }
export const carAtTop = (L, c) => c.v === 0 && c.d >= L.liftTravel - 1e-6;
export const carAtBottom = (c) => c.v === 0 && c.d <= 1e-6;

/** Top speed: ~20 m/s on big rings (a ride of about a minute); `express` is four times that. */
export function carVmax(L, express) { return clampN(L.liftTravel / 25, 2, 20) * (express ? 4 : 1); }
export const CAR_ACC = 1.5;   // m/s², about 0.15 g (express: three times that)

/** Move every car toward its destination (trapezoidal speed profile). */
export function stepCars(L, cars, dt) {
  for (const c of cars) {
    const v0 = c.v;
    const togo = c.dest - c.d;
    if (Math.abs(togo) < 1e-4 && Math.abs(c.v) < 1e-3) { c.d = c.dest; c.v = 0; c.a = 0; continue; }
    const dir = Math.sign(togo) || -Math.sign(c.v);
    const acc = CAR_ACC * (c.express ? 3 : 1);
    const vStop = Math.sqrt(2 * acc * Math.abs(togo));
    const want = dir * Math.min(carVmax(L, c.express), vStop);
    const dv = clampN(want - c.v, -acc * dt * 1.2, acc * dt * 1.2);
    c.v += dv;
    c.d += c.v * dt;
    if ((dir > 0 && c.d >= c.dest) || (dir < 0 && c.d <= c.dest)) { c.d = c.dest; c.v = 0; }
    c.a = clampN((c.v - v0) / Math.max(dt, 1e-6), -acc * 1.2, acc * 1.2);
  }
}

// ---------------------------------------------------------------- vectors ----

const len2 = (x, y) => Math.hypot(x, y);

/** Local frame at an angle: r̂ outward, t̂ along the spin. */
function frameAt(ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return { r: [c, s], t: [-s, c] };
}

/**
 * Where a point is relative to the nearest shaft: across (straight, along t̂ of
 * the spoke), radial, axial; which of the spoke's two shafts (and so cars) it
 * is nearer (c, by the sign of z), and cz its axial offset from that shaft's centre.
 */
function shaftLocal(L, x, y, z) {
  const ang = Math.atan2(y, x);
  const k = spokeIndex(ang, L.spokeN);
  const sa = (k * TAU) / L.spokeN;
  const c = Math.cos(sa), s = Math.sin(sa);
  const j = z >= 0 ? 1 : 0;
  return { k, across: -s * x + c * y, along: c * x + s * y, z, c: 2 * k + j, cz: z - (j ? 1 : -1) * L.carZ };
}
const inShaft = (L, q, m = 0) => Math.abs(q.across) < L.shaftHalf + m && Math.abs(q.cz) < L.shaftHalf + m;

/** A building of the nearest town in its own box frame: x along the ring, u up from the floor, z across. */
/** A point in a building's bent frame: x arc length along the floor from its centre, u height above the floor, z across. */
function buildingLocal(L, b, k, x, y, z) {
  const ac = (k * TAU) / L.spokeN + b.s / L.R;
  const c = Math.cos(ac), s = Math.sin(ac);
  return { x: Math.atan2(-s * x + c * y, c * x + s * y) * L.R, u: L.R - len2(x, y), z: z - b.z };
}

// ----------------------------------------------------------------- player ----

export function makePlayer(L, theta = 0, z = 0) {
  const P = { e: [0, 0, 0], v: [0, 0, 0], surf: { type: 'floor' }, air: false, jump: null, lastJump: null, felt: { g: 1, cor: 0, side: 0 } };
  placeOnFloor(L, P, theta, z);
  return P;
}

export function placeOnFloor(L, P, theta, z) {
  P.e = [(L.R - EYE) * Math.cos(theta), (L.R - EYE) * Math.sin(theta), z];
  P.v = [0, 0, 0];
  P.air = false;
  P.surf = { type: 'floor' };
}

/** Radius the eye rides at on a cylindrical surface (the eye is EYE toward the axis from it). */
function surfaceR(L, cars, surf) {
  switch (surf.type) {
    case 'floor': return L.R;
    case 'roof': return L.R - L.buildings[surf.b].h;
    case 'hub': return L.hubR;
    case 'car': return carFloorR(L, cars[surf.c]);
    default: return null;
  }
}

/** The surface's up (unit, station frame) at the eye. */
export function surfaceUp(P) {
  const [x, y, z] = P.e;
  if (P.surf.type === 'cap') return [0, 0, -P.surf.side];
  const r = len2(x, y) || 1;
  return [-x / r, -y / r, 0];
}

/**
 * Apparent gravity (m/s², along the surface's down) for someone on a surface,
 * moving at `vt` m/s along the spin: (ωr + vt)² / r, plus a lift car's acceleration.
 */
function apparentG(L, cars, P, w) {
  const s = P.surf;
  if (s.type === 'cap') return 0;
  const r = surfaceR(L, cars, s);
  const [x, y] = P.e;
  const rr = len2(x, y) || 1;
  const vt = (-y * P.v[0] + x * P.v[1]) / rr;
  let g = ((w * r + vt) ** 2) / r;
  if (s.type === 'car') g += cars[s.c].a;      // rising and speeding up presses you down
  return g;
}

/** What the walker feels: apparent gravity and the Coriolis push, both in g. */
function feel(L, cars, P, w) {
  const [x, y] = P.e;
  const r = len2(x, y) || 1;
  if (P.air) {
    const cor = 2 * w * len2(P.v[0], P.v[1]);
    return { g: 0, cor: cor / G0, side: 0 };
  }
  const g = apparentG(L, cars, P, w);
  let side = 0;
  if (P.surf.type === 'car') side = (2 * w * cars[P.surf.c].v) / G0;   // + spinward while rising
  const vr = (x * P.v[0] + y * P.v[1]) / r;
  return { g: g / G0, cor: Math.abs(side) || Math.abs(2 * w * vr) / G0, side };
}

/**
 * One frame for the walker.
 *   walk: desired velocity (m/s, station frame), along the surface
 *   jump: unit direction to push off along (or null): the look direction; on
 *         firm ground the push is straight up, in near-weightlessness along it
 *   run:  express lifts
 */
export function stepPlayer(L, cars, P, w, input, dt) {
  P.events = [];
  if (!P.air) groundStep(L, cars, P, w, input, dt);
  if (P.air) {
    let t = dt;
    while (t > 1e-6 && P.air) {
      const sp = len2(len2(P.v[0], P.v[1]), P.v[2]);
      const h = Math.min(t, 1 / 120, 0.25 / Math.max(sp, 1e-3));
      flight(P, w, h);
      if (P.jump) { P.jump.t += h; P.jump.peak = Math.max(P.jump.peak, P.jump.r0 - len2(P.e[0], P.e[1])); }
      collide(L, cars, P, w);
      t -= h;
    }
  }
  P.felt = feel(L, cars, P, w);
  return P;
}

/** Exact free flight for h seconds in a frame turning at w about +Z. */
export function flight(P, w, h) {
  const [x, y, z] = P.e;
  // inertial velocity at this instant (frames aligned): v + ω×r
  const vx = P.v[0] - w * y, vy = P.v[1] + w * x, vz = P.v[2];
  const X = x + vx * h, Y = y + vy * h;
  const c = Math.cos(-w * h), s = Math.sin(-w * h);
  const nx = c * X - s * Y, ny = s * X + c * Y;
  const ivx = c * vx - s * vy, ivy = s * vx + c * vy;
  P.e = [nx, ny, z + vz * h];
  P.v = [ivx + w * ny, ivy - w * nx, vz];
}

function groundStep(L, cars, P, w, input, dt) {
  const s = P.surf;
  const up = surfaceUp(P);
  if (s.type === 'car') {
    const car = cars[s.c], o = partner(cars, car);
    if (input.ride) {
      if (sendPair(L, cars, car)) P.events.push('ride');
      else car.boost = !car.boost;                     // Ride while moving: express on/off (touch has no Shift)
    }
    if (car.v === 0) car.boost = false;
    car.express = o.express = car.boost || !!input.run;
  }
  // jump / push off
  if (input.jump && !(s.type === 'car' && cars[s.c].v !== 0)) {
    const g = apparentG(L, cars, P, w);
    const v0 = pushSpeed(g);
    const look = input.jump;
    // weight on the look direction: none at a tenth of a g or more, all of it near zero g
    const k = clampN(1 - g / (0.1 * G0), 0, 1);
    let d = [up[0] * (1 - k) + look[0] * k, up[1] * (1 - k) + look[1] * k, up[2] * (1 - k) + look[2] * k];
    const away = d[0] * up[0] + d[1] * up[1] + d[2] * up[2];
    if (away < 0.25) { const f = 0.25 - away; d = [d[0] + up[0] * f, d[1] + up[1] * f, d[2] + up[2] * f]; }
    const n = len2(len2(d[0], d[1]), d[2]) || 1;
    const carV = s.type === 'car' ? cars[s.c].v : 0;
    const walk = s.type === 'cap' ? [0, 0, 0] : tangentVel(P, input.walk, s.type === 'hub' ? 1.5 : Infinity);
    P.v = [walk[0] + (v0 * d[0]) / n + up[0] * carV, walk[1] + (v0 * d[1]) / n + up[1] * carV, walk[2] + (v0 * d[2]) / n];
    P.air = true;
    const r0 = len2(P.e[0], P.e[1]);
    P.jump = { t: 0, ang0: Math.atan2(P.e[1], P.e[0]), r0, vt: (-P.e[1] * walk[0] + P.e[0] * walk[1]) / (r0 || 1), peak: 0, from: s.type, g };
    P.events.push('jump');
    return;
  }
  if (s.type === 'cap') { P.v = [0, 0, 0]; return; }

  // walk along a cylinder: move, then put the eye back at its height over the surface
  const vmax = s.type === 'hub' ? 1.5 : s.type === 'car' && cars[s.c].v !== 0 ? 0 : Infinity;
  const vel = tangentVel(P, input.walk, vmax);
  const sr = surfaceR(L, cars, s);
  let [x, y, z] = [P.e[0] + vel[0] * dt, P.e[1] + vel[1] * dt, P.e[2] + vel[2] * dt];
  let ang = Math.atan2(y, x);
  const er = sr - EYE;
  x = er * Math.cos(ang); y = er * Math.sin(ang);
  P.e = [x, y, z];

  if (s.type === 'floor') {
    P.e[2] = clampN(P.e[2], -L.HW + MARGIN, L.HW - MARGIN);
    floorObstacles(L, cars, P);
  } else if (s.type === 'roof') {
    const b = L.buildings[s.b];
    const q = buildingLocal(L, b, s.k, P.e[0], P.e[1], P.e[2]);
    if (Math.abs(q.x) > b.hs || Math.abs(q.z) > b.hz) {       // walked off the edge
      P.air = true;
      P.jump = null;
    }
  } else if (s.type === 'hub') {
    P.e[2] = clampN(P.e[2], -L.hubHalfL + EYE, L.hubHalfL - EYE);
    const q = shaftLocal(L, P.e[0], P.e[1], P.e[2]);
    if (L.carUp) {
      // a car standing in the hub: walk in through its doors, else round it;
      // an empty shaft's opening has a rail round it
      if (inShaft(L, q, MARGIN)) {
        const car = cars[q.c];
        if (carAtTop(L, car) && Math.abs(q.cz) < 1.0) {
          if (Math.abs(q.across) < L.carHalf - MARGIN) P.surf = { type: 'car', c: q.c };
          P.e[2] = car.zc + clampN(q.cz, -0.95, 0.95);
        } else pushOutOfShaft(L, P, q);
      }
    } else if (Math.abs(q.across) < L.carHalf - MARGIN && Math.abs(q.cz) < L.carHalf - MARGIN && carAtTop(L, cars[q.c])) {
      // an open car roof below: you drift down into it
      P.air = true;
      P.jump = null;
    }
  } else if (s.type === 'car') {
    const car = cars[s.c];
    const q = shaftLocal(L, P.e[0], P.e[1], P.e[2]);
    const lim = L.carHalf - MARGIN;
    const cz = P.e[2] - car.zc;
    const top = L.carUp && carAtTop(L, car);
    const door = (carAtBottom(car) || top) && Math.abs(cz) < 1.0;
    if (door && Math.abs(q.across) > L.carHalf) {
      P.surf = { type: top ? 'hub' : 'floor' };   // stepped out onto the hub's wall or the deck
    } else {
      const across = door ? q.across : clampN(q.across, -lim, lim);
      setShaftLocal(L, P, car.k, across, er, car.zc + clampN(cz, -lim, lim));
    }
  }
  const upNow = surfaceUp(P);
  const carV = s.type === 'car' ? cars[s.c].v : 0;
  P.v = [vel[0] + upNow[0] * carV, vel[1] + upNow[1] * carV, vel[2]];
}

/** Put the eye at (across, radius along the spoke, z) in a shaft's frame. */
function setShaftLocal(L, P, k, across, er, z) {
  const sa = (k * TAU) / L.spokeN;
  const c = Math.cos(sa), s = Math.sin(sa);
  const along = Math.sqrt(Math.max(0, er * er - across * across));
  P.e = [c * along - s * across, s * along + c * across, z];
}

/** The walking velocity, kept along the surface and capped. */
function tangentVel(P, walk, vmax) {
  const up = surfaceUp(P);
  const d = walk[0] * up[0] + walk[1] * up[1] + walk[2] * up[2];
  let v = [walk[0] - d * up[0], walk[1] - d * up[1], walk[2] - d * up[2]];
  const n = len2(len2(v[0], v[1]), v[2]);
  if (n > vmax) v = v.map((q) => (q * vmax) / n);
  return v;
}

/** Push the walker out of buildings and closed lift shafts; step into a car through its doors. */
function floorObstacles(L, cars, P) {
  if (!L.spokeN) return;
  const [x, y, z] = P.e;
  const ang = Math.atan2(y, x);
  const k = spokeIndex(ang, L.spokeN);
  if (Math.abs(spokeOffset(ang, L.spokeN)) * L.R > L.zoneHalf + 5) return;
  for (let i = 0; i < L.buildings.length; i++) {
    const b = L.buildings[i];
    const q = buildingLocal(L, b, k, x, y, z);
    const ox = b.hs + MARGIN - Math.abs(q.x), oz = b.hz + MARGIN - Math.abs(q.z);
    if (ox > 0 && oz > 0) {
      if (ox < oz) pushAlong(P, Math.sign(q.x) * ox);
      else P.e[2] += Math.sign(q.z) * oz;
    }
  }
  const q = shaftLocal(L, P.e[0], P.e[1], P.e[2]);
  const car = cars[q.c];
  if (inShaft(L, q, MARGIN)) {
    const door = carAtBottom(car) && Math.abs(q.cz) < 1.0;
    if (door) {
      if (Math.abs(q.across) < L.carHalf - MARGIN) P.surf = { type: 'car', c: q.c };
      P.e[2] = car.zc + clampN(q.cz, -0.95, 0.95);
    } else pushOutOfShaft(L, P, q);
  }
}

/** Move the eye dx metres along the ring. */
function pushAlong(P, dx) {
  const r = len2(P.e[0], P.e[1]);
  const a = Math.atan2(P.e[1], P.e[0]) + dx / r;
  P.e[0] = r * Math.cos(a); P.e[1] = r * Math.sin(a);
}

/** After a flight step: what did the walker hit? */
function collide(L, cars, P, w) {
  const [x, y, z] = P.e;
  const r = len2(x, y);
  const rc = L.R - L.H;

  // in a lift shaft (or a car standing in the hub): the car is the only place to be
  if (L.spokeN) {
    const q = shaftLocal(L, x, y, z);
    const car = cars[q.c];
    const hubCar = L.carUp && carAtTop(L, car) && r > L.hubR - L.carH - 0.6;
    const fr = carFloorR(L, car), top = fr - L.carH;
    // came at a car from the side (in the hub, or on the deck): its glass walls
    // keep you out, but for the doors at either end
    const door = (carAtBottom(car) || (L.carUp && carAtTop(L, car))) && Math.abs(q.cz) < 1.0;
    const side = (Math.abs(q.across) > L.carHalf && !door) || Math.abs(q.cz) > L.carHalf;
    if (inShaft(L, q) && side && r > top - 0.6 && (r < L.hubR ? hubCar : r > rc)) {
      pushOutOfShaft(L, P, q);
      if (r >= L.hubR) return;
    } else if (inShaft(L, q) && (r >= L.hubR || hubCar)) {
      if (r > top - 0.6 && r < fr + 0.6) {
        const lim = L.carHalf - MARGIN;
        let across = q.across, zz = q.cz, er = r;
        if (Math.abs(across) > lim) { across = Math.sign(across) * lim; killTangential(P); }
        if (Math.abs(zz) > lim) { zz = Math.sign(zz) * lim; P.v[2] = 0; }
        if (er >= fr - EYE) {                          // feet on the car floor
          setShaftLocal(L, P, q.k, across, fr - EYE, car.zc + zz);
          land(L, cars, P, w, { type: 'car', c: q.c });
          return;
        }
        if (!carAtTop(L, car) && er < top + 0.2) { er = top + 0.2; killInward(P); }
        if (across !== q.across || zz !== q.cz || er !== r) setShaftLocal(L, P, q.k, across, er, car.zc + zz);
        return;
      }
      if (r > rc) pushOutOfShaft(L, P, q);
      else {                                           // no car here: can't be (put back on the deck)
        placeOnFloor(L, P, Math.atan2(y, x) + (L.shaftHalf + 1) / L.R, z);
        return;
      }
    }
  }

  // the hub
  if (r < L.hubR + 0.01 && Math.abs(z) < L.hubHalfL + 0.5) {
    if (Math.abs(z) > L.hubHalfL - EYE) {
      P.e[2] = Math.sign(z) * (L.hubHalfL - EYE);
      land(L, cars, P, w, { type: 'cap', side: Math.sign(z) });
      return;
    }
    if (r > L.hubR - EYE) {
      const q = L.spokeN ? shaftLocal(L, x, y, z) : null;
      const open = q && !L.carUp && Math.abs(q.across) < L.carHalf - MARGIN && Math.abs(q.cz) < L.carHalf - MARGIN && carAtTop(L, cars[q.c]);
      if (!open) {
        const s = (L.hubR - EYE) / r;
        P.e[0] *= s; P.e[1] *= s;
        land(L, cars, P, w, { type: 'hub' });
      }
    }
    return;
  }

  // the deck
  if (r >= L.R - EYE) {
    const s = (L.R - EYE) / r;
    P.e[0] *= s; P.e[1] *= s;
    land(L, cars, P, w, { type: 'floor' });
    floorObstacles(L, cars, P);
    return;
  }
  if (r < rc + 0.25 && r > L.hubR) {
    const s = (rc + 0.25) / r;
    P.e[0] *= s; P.e[1] *= s;
    killInward(P);
  }
  if (Math.abs(P.e[2]) > L.HW - MARGIN && r > rc) {
    P.e[2] = Math.sign(P.e[2]) * (L.HW - MARGIN);
    P.v[2] = 0;
  }
  // buildings: land on a roof from above, else slide off the walls
  if (L.buildings.length && L.spokeN) {
    const ang = Math.atan2(P.e[1], P.e[0]);
    const k = spokeIndex(ang, L.spokeN);
    if (Math.abs(spokeOffset(ang, L.spokeN)) * L.R < L.zoneHalf + 5) {
      for (let i = 0; i < L.buildings.length; i++) {
        const b = L.buildings[i];
        const q = buildingLocal(L, b, k, P.e[0], P.e[1], P.e[2]);
        const feet = q.u - EYE;
        const ox = b.hs + MARGIN - Math.abs(q.x), oz = b.hz + MARGIN - Math.abs(q.z);
        if (ox > 0 && oz > 0 && feet < b.h) {
          const vu = -(P.e[0] * P.v[0] + P.e[1] * P.v[1]) / (len2(P.e[0], P.e[1]) || 1);
          if (feet > b.h - 0.6 && vu <= 0 && Math.abs(q.x) < b.hs && Math.abs(q.z) < b.hz) {
            const er = L.R - b.h - EYE, rr = len2(P.e[0], P.e[1]);
            P.e[0] *= er / rr; P.e[1] *= er / rr;
            land(L, cars, P, w, { type: 'roof', b: i, k });
            return;
          }
          if (ox < oz) { pushAlong(P, Math.sign(q.x) * ox); killTangential(P); }
          else { P.e[2] += Math.sign(q.z) * oz; P.v[2] = 0; }
        }
      }
    }
  }
  // between the hub and the ring, outside the shafts, is open space: never let the walker get there
  const rr = len2(P.e[0], P.e[1]);
  if (rr < rc - 0.5 && rr > L.hubR + 0.5 && !P.predict) placeOnFloor(L, P, Math.atan2(P.e[1], P.e[0]), clampN(P.e[2], -L.HW + 1, L.HW - 1));
}

function pushOutOfShaft(L, P, q) {
  const H = L.shaftHalf + MARGIN;
  const ox = H - Math.abs(q.across), oz = H - Math.abs(q.cz);
  if (ox < oz) { setShaftLocal(L, P, q.k, Math.sign(q.across || 1) * H, len2(P.e[0], P.e[1]), P.e[2]); killTangential(P); }
  else { P.e[2] += Math.sign(q.cz || 1) * oz; P.v[2] = 0; }
}

function killInward(P) {
  const [x, y] = P.e;
  const r = len2(x, y) || 1;
  const vr = (x * P.v[0] + y * P.v[1]) / r;
  if (vr < 0) { P.v[0] -= (vr * x) / r; P.v[1] -= (vr * y) / r; }
}

function killTangential(P) {
  const [x, y] = P.e;
  const r = len2(x, y) || 1;
  const vt = (-y * P.v[0] + x * P.v[1]) / r;
  P.v[0] -= (vt * -y) / r; P.v[1] -= (vt * x) / r;
}

function land(L, cars, P, w, surf) {
  const j = P.jump;
  if (j && !P.predict) {
    // Coriolis drift: where you came down, along the ring, against where a
    // straight-line (non-spinning) hop at your walking speed would have put you
    const ang = Math.atan2(P.e[1], P.e[0]);
    let da = ang - j.ang0;
    da = ((da + Math.PI) % TAU + TAU) % TAU - Math.PI;
    const drift = da * j.r0 - j.vt * j.t;
    P.lastJump = { t: j.t, peak: j.peak, drift, from: j.from, to: surf.type, g: j.g };
  }
  P.air = false;
  P.jump = null;
  P.surf = surf;
  P.v = [0, 0, 0];
  P.events?.push('land');
}

/**
 * Where a push-off would carry you: points (station frame) every `every`
 * seconds until you touch something or `tmax` runs out. Cars stay as they are.
 */
export function predictPath(L, cars, P, w, look, tmax = 40, every = 0.1) {
  const Q = { e: P.e.slice(), v: P.v.slice(), surf: { ...P.surf }, air: false, predict: true, jump: null };
  const frozen = cars.map((c) => ({ ...c }));
  stepPlayer(L, frozen, Q, w, { walk: [0, 0, 0], jump: look }, 0);
  const pts = [Q.e.slice()];
  let t = 0;
  while (Q.air && t < tmax) {
    stepPlayer(L, frozen, Q, w, { walk: [0, 0, 0] }, every);
    t += every;
    pts.push(Q.e.slice());
  }
  return { pts, landed: !Q.air, surf: Q.surf, t };
}
