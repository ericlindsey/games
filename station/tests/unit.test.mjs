// Physics and parameter checks. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { spinFor, orbitFor, derive, comfortFor, G0, MOON_R } from '../src/physics.js';
import { PARAMS, BY_KEY, defaults, toSlider, fromSlider, fromHash, toHash, format } from '../src/params.js';
import { computeLayout, SPECIES } from '../src/layout.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b} (±${tol})`);

test('spin for 1 g on a 100 m radius ring is about 3 rpm', () => {
  const s = spinFor(100, 1);
  near(s.rpm, 2.99, 0.01);
  near(s.omega * s.omega * 100, G0, 1e-9, 'centripetal = g');
  near(s.rimSpeed, 31.3, 0.1);
});

test('a 90 degree Moon means orbiting about 720 km up, every ~3 h', () => {
  const o = orbitFor(90);
  near(o.radius, MOON_R * Math.SQRT2, 1e-6);
  near(o.altitude, 719.7, 0.5);
  near(o.period / 3600, 3.04, 0.02);
  // and the angle really is 90: 2·asin(R/d)
  near((2 * Math.asin(MOON_R / o.radius) * 180) / Math.PI, 90, 1e-9);
});

test('defaults spin at 1 rpm, a comfortable rate', () => {
  const d = derive(defaults());
  near(d.rpm, 1.0, 0.005);
  assert.equal(comfortFor(d.rpm).level, 0);
});

test('derive: eye-level gravity and the Earth\'s size', () => {
  const d = derive(defaults());
  near(d.gHead, (d.R - 1.7) / d.R, 1e-9);
  near(d.earthAngDeg, 1.9, 0.01);
});

test('comfort bands', () => {
  assert.equal(comfortFor(1.5).level, 0);
  assert.equal(comfortFor(3).level, 1);
  assert.equal(comfortFor(10).level, 3);
});

test('every slider round-trips its default', () => {
  for (const def of PARAMS) {
    const v = fromSlider(def, toSlider(def, def.def));
    const tol = def.kind === 'log' ? def.def * 0.01 : (def.step ?? 0) + 1e-9;
    near(v, def.def, tol, def.key);
  }
});

test('hash round-trip keeps changed values and the view', () => {
  const p = defaults();
  p.diameter = 500; p.gravity = 0.5;
  const { params, view } = fromHash(toHash(p, 'outside'));
  assert.equal(params.diameter, 500);
  assert.equal(params.gravity, 0.5);
  assert.equal(params.width, defaults().width);
  assert.equal(view.mode, 'outside');
  assert.equal(fromHash('#diameter=999999').params.diameter, 4000, 'clamped');
});

test('quality slider shows names', () => {
  assert.equal(format(BY_KEY.quality, 0), 'Low');
  assert.equal(format(BY_KEY.quality, 2), 'High');
});

for (const [name, over] of [['default', {}], ['big', { diameter: 1800, width: 120, deck: 25 }], ['huge', { diameter: 4000, width: 300, deck: 60 }], ['tiny', { diameter: 40, width: 10, deck: 4 }]]) {
  test(`layout (${name}): ribs on piers, trees fit, counts bounded`, () => {
    const L = computeLayout({ ...defaults(), ...over });
    assert.equal(L.sideN, 2 * L.ceilN, 'two side windows per rib bay');
    assert.equal(L.ribN, L.ceilN);
    assert.equal(L.lampN % 2, 0, 'lamps alternate sides evenly round the ring');
    assert.ok(L.trees.length <= 600, `${L.trees.length} trees`);
    assert.equal(L.trees.length, L.treeN * L.treeRows);
    for (const t of L.trees) {
      assert.ok(t.hc + t.ry <= L.H - 0.3 + 1e-9, 'crown below the ceiling');
      assert.ok(t.hc - t.ry >= 0.5, 'crown above the ground');
      assert.ok(Math.abs(t.z) + t.rx <= L.HW, 'crown inside the walls');
      assert.ok(t.species >= 0 && t.species < SPECIES.length);
    }
    // deterministic
    assert.deepEqual(computeLayout({ ...defaults(), ...over }).trees[0], L.trees[0]);
  });
}

// ------------------------------------------------------------------ motion ----
import { makePlayer, makeCars, stepPlayer, stepCars, predictPath, pushSpeed, flight } from '../src/motion.js';
import { EYE } from '../src/physics.js';

function hop(over, look = [0, 0, 1]) {
  const p = { ...defaults(), ...over };
  const L = computeLayout(p);
  const w = spinFor(L.R, p.gravity).omega;
  const cars = makeCars(L);
  const P = makePlayer(L, 0.13, 30);
  stepPlayer(L, cars, P, w, { walk: [0, 0, 0], jump: look }, 1 / 60);
  for (let i = 0; i < 6000 && P.air; i++) stepPlayer(L, cars, P, w, { walk: [0, 0, 0] }, 1 / 60);
  return { L, w, P, v0: pushSpeed(p.gravity * G0) };
}

test('a standing jump at 1 g rises about half a metre', () => {
  const { P } = hop({});
  near(P.lastJump.peak, 0.5, 0.02);
  near(P.lastJump.t, 0.64, 0.02);
  assert.equal(P.surf.type, 'floor');
});

test('jumps scale with gravity: at 0.1 g the same legs carry you over 8 m up', () => {
  const { P } = hop({ gravity: 0.1 });
  assert.ok(P.lastJump.peak > 8, `${P.lastJump.peak}`);
  assert.ok(pushSpeed(0.1 * G0) > pushSpeed(G0), 'less weight to push against');
});

test('Coriolis: a straight-up jump lands spinward, as a straight line in the inertial frame says', () => {
  for (const over of [{}, { diameter: 40, width: 10, deck: 8, gravity: 0.3 }]) {
    const { P, w, L, v0 } = hop(over);
    const r = L.R - EYE;                       // the eye's radius: the drift is measured there
    // inertial: leave (r, 0) at (−v0, ωr), come back to radius r at t; the floor has turned ωt
    const t = (2 * r * v0) / (v0 * v0 + w * w * r * r);
    const exact = (Math.atan2(w * r * t, r - v0 * t) - w * t) * r;
    assert.ok(P.lastJump.drift > 0, 'spinward');
    near(P.lastJump.drift, exact, exact * 0.03 + 0.002, JSON.stringify(over));
    if (!over.diameter) near(exact, (4 / 3) * v0 ** 3 / (w ** 3 * r * r), 0.002, 'small-jump formula');
  }
});

test('free flight is a straight line in the inertial frame', () => {
  const w = 0.2, P = { e: [50, 0, 0], v: [0, 0, 0] };   // released at rest in the rotating frame
  let t = 0;
  while (t < 3) { flight(P, w, 0.01); t += 0.01; }
  // inertial: started at (50, 0) moving at ω·50 along +y; turn back by −ωt
  const X = 50, Y = w * 50 * t, c = Math.cos(-w * t), s = Math.sin(-w * t);
  near(P.e[0], c * X - s * Y, 1e-6); near(P.e[1], s * X + c * Y, 1e-6);
});

test('the hub is nearly weightless (on small rings it keeps a minimum size for the lifts)', () => {
  for (const [over, most] of [[{}, 0.031], [{ diameter: 4000, width: 300, deck: 60 }, 0.031], [{ diameter: 1000 }, 0.031], [{ diameter: 200, width: 30, deck: 6 }, 0.08]]) {
    const L = computeLayout({ ...defaults(), ...over });
    assert.ok(L.spokeN > 0);
    assert.ok(L.hubR / L.R <= most, `hub at ${(L.hubR / L.R).toFixed(3)} g per g`);
  }
});

test('a lift ride to the hub: Coriolis pushes you spinward on the way up', () => {
  const p = defaults(), L = computeLayout(p), w = spinFor(L.R, 1).omega, cars = makeCars(L);
  // two cars a spoke, a counterweighted pair: 1A starts at the deck, 1B at the hub
  assert.equal(cars.length, 2 * L.spokeN);
  assert.ok(cars[0].d === 0 && cars[1].d === L.liftTravel && cars[0].zc < 0 && cars[1].zc > 0);
  const P = makePlayer(L, 0, cars[0].zc);
  P.surf = { type: 'car', c: 0 };
  stepPlayer(L, cars, P, w, { walk: [0, 0, 0], ride: true }, 1 / 60);
  let side = 0, t = 0;
  for (; t < 300; t += 1 / 60) {
    stepCars(L, cars, 1 / 60); stepPlayer(L, cars, P, w, { walk: [0, 0, 0] }, 1 / 60);
    side = Math.max(side, P.felt.side);
    near(cars[0].d + cars[1].d, L.liftTravel, 1e-6, 'the twin moves opposite');
    if (cars[0].v === 0 && cars[0].d > 1) break;
  }
  near(cars[0].d, L.liftTravel, 1e-6, 'at the top');
  near(cars[1].d, 0, 1e-6, 'twin at the deck');
  near(Math.hypot(P.e[0], P.e[1]), L.R - L.liftTravel - EYE, 1e-6, 'standing in the car');
  near(P.e[2], cars[0].zc, 0.3, 'still in its half of the shaft');
  near(side, (2 * w * 20) / G0, 0.01, 'spinward 2ωv at top speed');
  assert.ok(t < 70, `ride took ${t.toFixed(0)} s`);
  // the other spokes' lifts did not move
  assert.ok(cars.slice(2).every((c) => c.v === 0 && c.d === c.dest));
});

test('Ride while the lift moves toggles express; both cars of the pair go express', () => {
  const p = defaults(), L = computeLayout(p), w = spinFor(L.R, 1).omega, cars = makeCars(L);
  const P = makePlayer(L, 0, cars[0].zc);
  P.surf = { type: 'car', c: 0 };
  stepPlayer(L, cars, P, w, { walk: [0, 0, 0], ride: true }, 1 / 60);
  for (let i = 0; i < 60; i++) { stepCars(L, cars, 1 / 60); stepPlayer(L, cars, P, w, { walk: [0, 0, 0] }, 1 / 60); }
  assert.ok(!cars[0].express);
  stepPlayer(L, cars, P, w, { walk: [0, 0, 0], ride: true }, 1 / 60);
  assert.ok(cars[0].express && cars[1].express);
  let t = 0;
  for (; t < 300 && cars[0].v !== 0; t += 1 / 60) { stepCars(L, cars, 1 / 60); stepPlayer(L, cars, P, w, { walk: [0, 0, 0] }, 1 / 60); }
  assert.ok(t < 30, `express ride took ${t.toFixed(0)} s`);
  near(cars[0].d, L.liftTravel, 1e-6);
  assert.ok(!cars[0].boost, 'express resets when the car stops');
});

test('walking from the deck into either car of a pair', () => {
  const p = defaults(), L = computeLayout(p), w = spinFor(L.R, 1).omega, cars = makeCars(L);
  // the doors are at the cars' ±z ends: walk up to one along the axis, from the boulevard side
  const walkIn = (j) => {
    const toward = -Math.sign(cars[j].zc);
    const P = makePlayer(L, 0, cars[j].zc - toward * (L.shaftHalf + 1.5));
    for (let i = 0; i < 240 && P.surf.type !== 'car'; i++) stepPlayer(L, cars, P, w, { walk: [0, 0, 1.4 * toward] }, 1 / 60);
    return P.surf;
  };
  assert.deepEqual(walkIn(0), { type: 'car', c: 0 });
  assert.equal(walkIn(1).type, 'floor', 'the shaft wall keeps you out while 1B is at the hub');
  cars[0].d = cars[0].dest = L.liftTravel; cars[1].d = cars[1].dest = 0;   // the pair swapped ends
  assert.deepEqual(walkIn(1), { type: 'car', c: 1 });
  assert.equal(walkIn(0).type, 'floor');
});

test('pushing off in the hub: the predicted path is the path flown', () => {
  const p = defaults(), L = computeLayout(p), w = spinFor(L.R, 1).omega, cars = makeCars(L);
  const P = makePlayer(L, 0, 0);
  P.e = [L.R - L.liftTravel - EYE, 0, cars[1].zc]; P.surf = { type: 'car', c: 1 };
  const look = [-1, 0.2, 0.1];
  const pred = predictPath(L, cars, P, w, look, 60, 0.1);
  assert.ok(pred.landed, 'lands somewhere');
  stepPlayer(L, cars, P, w, { walk: [0, 0, 0], jump: look }, 0);
  for (let i = 0; i < 6000 && P.air; i++) stepPlayer(L, cars, P, w, { walk: [0, 0, 0] }, 0.1);
  const end = pred.pts.at(-1);
  near(Math.hypot(P.e[0] - end[0], P.e[1] - end[1], P.e[2] - end[2]), 0, 1e-6);
  assert.ok(['hub', 'cap', 'car'].includes(P.surf.type), P.surf.type);
});

test('at the hub a car stands flush with its wall: walk out through its doors and back in', () => {
  const p = defaults(), L = computeLayout(p), w = spinFor(L.R, 1).omega, cars = makeCars(L);
  assert.ok(L.carUp);
  near(L.R - L.liftTravel, L.hubR, 1e-9, 'car floor at the hub wall');
  const P = makePlayer(L, 0, 0);
  P.e = [L.hubR - EYE, 0, cars[1].zc]; P.surf = { type: 'car', c: 1 };
  const walk = (vy, vz, secs) => { for (let t = 0; t < secs; t += 1 / 60) stepPlayer(L, cars, P, w, { walk: [0, vy, vz] }, 1 / 60); };
  // the doors are at either end along the axis: out of one, back in, out of the other
  walk(0, 1.2, 3);
  assert.equal(P.surf.type, 'hub', 'out through the +z door');
  near(Math.hypot(P.e[0], P.e[1]), L.hubR - EYE, 1e-6);
  walk(0, -1.2, 2.2);
  assert.deepEqual(P.surf, { type: 'car', c: 1 }, 'and back in');
  walk(0, -1.2, 3);
  assert.equal(P.surf.type, 'hub', 'out through the −z door');
  // its glass sides keep you out: from the hub beside the car, walking at it round the hub
  P.e = [L.hubR - EYE, -(L.shaftHalf + 1), cars[1].zc]; P.surf = { type: 'hub' };
  walk(1.2, 0, 3);
  assert.equal(P.surf.type, 'hub');
  assert.ok(P.e[1] <= -L.shaftHalf, 'stopped at the car');
  // the other shaft's opening (its car is down at the deck) is glazed over: walk across it
  P.e = [L.hubR - EYE, -(L.shaftHalf + 1), cars[0].zc]; P.surf = { type: 'hub' };
  walk(1.2, 0, 4);
  assert.equal(P.surf.type, 'hub');
  assert.ok(P.e[1] >= L.shaftHalf, 'across the glass');
  near(Math.hypot(P.e[0], P.e[1]), L.hubR - EYE, 1e-6);
});

test('the hub is big enough that cars standing in it keep clear of each other', () => {
  for (const over of [{}, { diameter: 40, width: 10, deck: 4, gravity: 0.3 }, { diameter: 200, width: 30, deck: 6 }, { diameter: 334, width: 60, deck: 15 }, { diameter: 1000 }]) {
    const L = computeLayout({ ...defaults(), ...over });
    assert.ok(L.spokeN > 0);
    const gap = 2 * (L.hubR - L.carH) * Math.sin(Math.PI / L.spokeN) - 2 * L.carHalf;   // between neighbouring cars' tops
    assert.ok(gap >= 3 - 1e-9, `${gap.toFixed(2)} m between the cars' tops`);
  }
});

test('floating into a car in the hub from the side: its glass stops you', () => {
  const p = defaults(), L = computeLayout(p), w = spinFor(L.R, 1).omega, cars = makeCars(L);
  const P = makePlayer(L, 0, 0);
  P.e = [L.hubR - 1.5, -6, cars[1].zc]; P.v = [0, 1, 0]; P.air = true;   // drifting round the hub at the car's middle height, at its side
  for (let i = 0; i < 600 && P.air; i++) stepPlayer(L, cars, P, w, { walk: [0, 0, 0] }, 1 / 60);
  assert.notEqual(P.surf.type, 'car');
  const q = Math.abs(P.e[1]);
  assert.ok(q >= L.carHalf || Math.abs(P.e[2] - cars[1].zc) >= L.carHalf, 'still outside it');
});

test('towns: buildings fit between boulevard and walls, under the ceiling, and no trees grow in them', () => {
  for (const over of [{}, { diameter: 4000, width: 300, deck: 60 }, { diameter: 200, width: 30, deck: 6 }]) {
    const L = computeLayout({ ...defaults(), ...over });
    assert.ok(L.buildings.length > 0 && L.buildings.length <= 16);
    for (const b of L.buildings) {
      assert.ok(b.h <= L.H - 1.5 + 1e-9, 'below the ceiling');
      assert.ok(Math.abs(b.z) + b.hz <= L.HW - 1, 'inside the walls');
      assert.ok(Math.abs(b.z) - b.hz >= L.streetHW - 1e-9, 'off the boulevard');
      assert.ok(Math.abs(b.s) + b.hs <= L.zoneHalf + 1e-9, 'inside the town');
      assert.ok(Math.abs(b.s) - b.hs >= L.shaftHalf + 4, 'clear of the lifts');
    }
    for (const t of L.trees) if (!t.gone) assert.ok(!L.inZone(t.angle), 'tree in a town');
  }
});

test("a spoke's two shafts stand ~50 m apart, or near the walls on narrower rings", () => {
  near(2 * computeLayout(defaults()).carZ, 50, 1e-9);
  for (const over of [{ diameter: 400, width: 30, deck: 8 }, { diameter: 200, width: 20, deck: 6 }]) {
    const L = computeLayout({ ...defaults(), ...over });
    assert.ok(L.spokeN > 0);
    const gap = L.HW - (L.carZ + L.shaftHalf);
    assert.ok(gap >= 1 && gap <= 2, `${gap.toFixed(2)} m from the wall`);
  }
  const L = computeLayout({ ...defaults(), diameter: 40, width: 10, deck: 4, gravity: 0.3 });
  assert.ok(L.spokeN > 0 && L.carZ >= L.shaftHalf + 0.3 - 1e-9, 'the narrowest: side by side, not overlapping');
});

test('buildings follow the curve: a roof is level from end to end', () => {
  const p = { ...defaults(), diameter: 400, width: 60, deck: 15 }, L = computeLayout(p), w = spinFor(L.R, 1).omega, cars = makeCars(L);
  const i = L.buildings.findIndex((b) => b.s > 0 && b.z > 0), b = L.buildings[i];
  const ang = (b.s - b.hs + 1) / L.R, er = L.R - b.h - EYE;
  const P = makePlayer(L, 0, 0);
  P.e = [er * Math.cos(ang), er * Math.sin(ang), b.z]; P.surf = { type: 'roof', b: i, k: 0 };
  let rMin = Infinity, rMax = 0;
  while (Math.atan2(P.e[1], P.e[0]) * L.R < b.s + b.hs - 1) {
    stepPlayer(L, cars, P, w, { walk: [-Math.sin(Math.atan2(P.e[1], P.e[0])) * 1.4, Math.cos(Math.atan2(P.e[1], P.e[0])) * 1.4, 0] }, 1 / 60);
    const r = Math.hypot(P.e[0], P.e[1]); rMin = Math.min(rMin, r); rMax = Math.max(rMax, r);
  }
  assert.equal(P.surf.type, 'roof', 'still on the roof at the far end');
  near(rMax - rMin, 0, 1e-6, 'the roof is the cylinder r = R − h');
  // and its walls stand on the floor at both ends: a walker is stopped at either end
  for (const end of [-1, 1]) {
    const Q = makePlayer(L, (b.s + end * (b.hs + 2)) / L.R, b.z);
    for (let t = 0; t < 4; t += 1 / 60) {
      const a = Math.atan2(Q.e[1], Q.e[0]);
      stepPlayer(L, cars, Q, w, { walk: [Math.sin(a) * end * 1.4, -Math.cos(a) * end * 1.4, 0] }, 1 / 60);
    }
    near(Math.abs(Math.atan2(Q.e[1], Q.e[0]) * L.R - b.s), b.hs + 0.3, 0.35, 'stopped at the wall');
  }
});

test('beams are widely spaced (no moiré from outside): ribs ≥ 6 m apart, 15 m on big decks', () => {
  const L = computeLayout(defaults());
  near((2 * Math.PI * L.rc) / L.ribN, 15, 0.5);
});
