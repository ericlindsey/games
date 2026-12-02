// Flight model and parameter checks. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Quaternion } from '../vendor/three.module.min.js';
import { rotateBody, thrustAccel, stepVelocity, applyDrag, dragAccel, interceptTime, topSpeed, coastHalfTime, timeTo90, forwardOf, QUAD_REF } from '../src/flight.js';
import { PARAMS, PRESETS, defaults, toHash, fromHash, matchingPreset } from '../src/params.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} vs ${b} (±${tol})`);
const ship = () => ({ pos: new Vector3(), vel: new Vector3(), quat: new Quaternion(), angVel: new Vector3() });
const P = (o = {}) => ({ ...defaults(), ...o });
const fly = (s, p, input, seconds, dt = 1 / 60) => {
  const a = new Vector3();
  for (let t = 0; t < seconds; t += dt) { thrustAccel(a, s, input, p, dt); stepVelocity(s, a, p, dt); }
};

test('with no drag, a coasting ship keeps its velocity exactly', () => {
  const s = ship();
  s.vel.set(30, -4, 12);
  fly(s, P({ drag: 0, sideDrag: 0 }), {}, 10);
  near(s.vel.x, 30, 1e-9); near(s.vel.y, -4, 1e-9); near(s.vel.z, 12, 1e-9);
  near(s.pos.x, 300, 1e-6);
});

test('linear drag: top speed is thrust / drag, and speed halves every ln2 / drag', () => {
  const p = P({ drag: 0.8, sideDrag: 0.8, thrust: 60 });
  near(topSpeed(p), 75, 1e-9);
  const s = ship();
  fly(s, p, { tz: 1 }, 20);
  near(s.vel.length(), 75, 0.5, 'reached top speed');
  near(-s.vel.z, s.vel.length(), 1e-6, 'straight ahead');
  const v0 = s.vel.length();
  fly(s, p, {}, coastHalfTime(p));
  near(s.vel.length(), v0 / 2, 0.3, 'half after the half time');
  near(timeTo90(p), Math.log(10) / 0.8, 1e-9);
});

test('quadratic drag: top speed is sqrt(thrust·100 / drag), equal to linear at 100 m/s', () => {
  const p = P({ drag: 0.6, sideDrag: 0.6, dragModel: 'quadratic', thrust: 60 });
  near(topSpeed(p), 100, 1e-9);
  const s = ship();
  fly(s, p, { tz: 1 }, 30);
  near(s.vel.length(), 100, 0.6);
  // at 100 m/s, one step of each law takes off the same
  const a = new Vector3(0, 0, -QUAD_REF), b = a.clone(), f = new Vector3(0, 0, -1);
  applyDrag(a, f, { ...p, dragModel: 'linear' }, 1e-3);
  applyDrag(b, f, p, 1e-3);
  near(a.length(), b.length(), 1e-4);
});

test('drag along the nose and sideways act separately', () => {
  const p = P({ drag: 0, sideDrag: 2 });
  const s = ship();
  s.vel.set(10, 0, -50);           // 50 forward, 10 sideways
  fly(s, p, {}, 3);
  near(s.vel.z, -50, 1e-9, 'forward kept');
  near(s.vel.x, 10 * Math.exp(-6), 0.01, 'sideways decayed');
});

test('a speed cap holds speed at the cap', () => {
  const p = P({ drag: 0, sideDrag: 0, speedCap: 120 });
  near(topSpeed(p), 120, 1e-9);
  const s = ship();
  fly(s, p, { tz: 1 }, 10);
  near(s.vel.length(), 120, 1e-6);
  near(timeTo90(p), 2, 1e-9);
});

test('braking stops a ship without overshooting, even with no drag', () => {
  const p = P({ drag: 0, sideDrag: 0, thrust: 60 });
  const s = ship();
  s.vel.set(40, 0, 30);
  fly(s, p, { brake: true }, 1);
  near(s.vel.length(), 0, 1e-9);
  assert.equal(dragAccel(new Vector3(), new Vector3(10, 0, 0), new Vector3(0, 0, -1), p).length(), 0);
});

test('turning: positive pitch raises the nose, positive yaw rate turns left', () => {
  const p = P({ turnLag: 0 });
  const s = ship();
  for (let i = 0; i < 30; i++) rotateBody(s, { x: Math.PI / 2, y: 0, z: 0 }, p, 1 / 60);   // 45° up over 0.5 s
  const f = forwardOf(s, new Vector3());
  near(f.y, Math.SQRT1_2, 1e-6); near(f.z, -Math.SQRT1_2, 1e-6);
  const t = ship();
  for (let i = 0; i < 60; i++) rotateBody(t, { x: 0, y: Math.PI / 2, z: 0 }, p, 1 / 60);
  const g = forwardOf(t, new Vector3());
  near(g.x, -1, 1e-6, 'facing left');
});

test('turn inertia: the rate lags the stick by the time constant', () => {
  const p = P({ turnLag: 0.5 });
  const s = ship();
  for (let i = 0; i < 30; i++) rotateBody(s, { x: 1, y: 0, z: 0 }, p, 1 / 60);
  near(s.angVel.x, 1 - Math.exp(-1), 1e-6);
});

test('intercept time: head-on, crossing and unreachable targets', () => {
  near(interceptTime(0, 0, -1000, 0, 0, 0, 500), 2, 1e-9);
  near(interceptTime(0, 0, -1000, 0, 0, 500, 500), 1, 1e-9, 'closing: ±');
  const t = interceptTime(0, 0, -300, 100, 0, 0, 400);
  near(Math.hypot(100 * t, 300), 400 * t, 1e-6, 'crossing meets');
  assert.equal(interceptTime(0, 0, -100, 0, 0, -600, 500), null, 'running away faster');
});

test('params: defaults round-trip through the hash, and the default is the Arcade preset', () => {
  assert.equal(toHash(defaults()), '');
  const p = defaults();
  p.drag = 0; p.inherit = false; p.dragModel = 'quadratic'; p.quality = 'low';
  const q = fromHash(toHash(p));
  assert.deepEqual(q, p);
  assert.equal(fromHash('#drag=99').drag, 3, 'clamped');
  assert.equal(fromHash('#dragModel=bogus').dragModel, 'linear');
  assert.equal(matchingPreset(defaults()).name, 'Arcade');
  for (const pr of PRESETS) for (const k of Object.keys(pr.set)) assert.ok(PARAMS.some((x) => x.key === k && x.flight), `${pr.name}.${k}`);
});
