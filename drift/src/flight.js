// The flight model, shared by the player and the drones.
//
// Pure: no imports. It works on any objects with three.js Vector3 / Quaternion
// methods (the game passes three's; the unit tests do too), so it runs in node.
//
// A ship state is { pos, vel, quat, angVel } (angVel in body axes, rad/s:
// x = pitch up, y = yaw left, z = roll left). Body axes: forward −z, right +x, up +y.
//
// Each step: thrust accelerates, then drag shrinks the velocity, split into its
// part along the nose (drag) and the rest (sideDrag), then the optional speed cap.
// Linear drag decays exactly (×e^(−k·dt)), quadratic implicitly, so both are
// stable at any frame rate.

export const QUAD_REF = 100;      // m/s: quadratic drag equals linear drag of the same coefficient here
export const STRAFE = 0.6;        // sideways / vertical / reverse thrust, as a fraction of main thrust

let _a, _b, _q;
function temps(s) {
  if (!_a) { _a = s.vel.clone(); _b = s.vel.clone(); _q = s.quat.clone(); }
}

export function forwardOf(s, out) { return out.set(0, 0, -1).applyQuaternion(s.quat); }
export function rightOf(s, out) { return out.set(1, 0, 0).applyQuaternion(s.quat); }
export function upOf(s, out) { return out.set(0, 1, 0).applyQuaternion(s.quat); }

/**
 * Turn the ship. `rates` are the wanted body rates (rad/s); the actual rates
 * follow them with time constant p.turnLag (0 = at once).
 */
export function rotateBody(s, rates, p, dt) {
  temps(s);
  const f = p.turnLag > 0 ? 1 - Math.exp(-dt / p.turnLag) : 1;
  const w = s.angVel;
  w.x += (rates.x - w.x) * f;
  w.y += (rates.y - w.y) * f;
  w.z += (rates.z - w.z) * f;
  const mag = Math.hypot(w.x, w.y, w.z);
  if (mag * dt > 1e-9) {
    _a.set(w.x / mag, w.y / mag, w.z / mag);
    _q.setFromAxisAngle(_a, mag * dt);
    s.quat.multiply(_q).normalize();
  }
}

/**
 * World-space thrust acceleration from pilot input
 * { tx, ty, tz: -1..1 (right, up, forward), brake } into `out`.
 * Forward gets full thrust; other directions STRAFE of it. Braking fires
 * against the velocity at full thrust, stopping exactly rather than overshooting.
 */
export function thrustAccel(out, s, input, p, dt) {
  temps(s);
  if (input.brake) {
    const sp = s.vel.length();
    if (sp < 1e-6) return out.set(0, 0, 0);
    return out.copy(s.vel).multiplyScalar(-Math.min(p.thrust, sp / dt) / sp);
  }
  const fwd = Math.max(-1, Math.min(1, input.tz || 0));
  const lx = (input.tx || 0) * STRAFE, ly = (input.ty || 0) * STRAFE;
  const lz = fwd >= 0 ? fwd : fwd * STRAFE;
  out.set(lx, ly, -lz);
  const len = out.length();
  if (len > 1) out.multiplyScalar(1 / len);
  return out.applyQuaternion(s.quat).multiplyScalar(p.thrust);
}

/** Shrink velocity `v` by drag for one step; `fwd` is the unit nose direction. */
export function applyDrag(v, fwd, p, dt) {
  let ff, fs;
  if (p.dragModel === 'quadratic') {
    const sp = v.length();
    ff = 1 / (1 + (p.drag / QUAD_REF) * sp * dt);
    fs = 1 / (1 + (p.sideDrag / QUAD_REF) * sp * dt);
  } else {
    ff = Math.exp(-p.drag * dt);
    fs = Math.exp(-p.sideDrag * dt);
  }
  // v' = along·fwd·ff + (v − along·fwd)·fs
  const along = v.dot(fwd);
  return v.multiplyScalar(fs).addScaledVector(fwd, along * (ff - fs));
}

/** Accelerate by `accel` (world, m/s²), apply drag and the speed cap, and move. */
export function stepVelocity(s, accel, p, dt) {
  temps(s);
  s.vel.addScaledVector(accel, dt);
  applyDrag(s.vel, forwardOf(s, _b), p, dt);
  if (p.speedCap > 0) {
    const sp = s.vel.length();
    if (sp > p.speedCap) s.vel.multiplyScalar(p.speedCap / sp);
  }
  s.pos.addScaledVector(s.vel, dt);
}

/** Velocity drag takes off per second at velocity `v` (world vector) and nose `fwd` (for AI feed-forward). */
export function dragAccel(out, v, fwd, p) {
  const along = v.dot(fwd);
  const sp = v.length();
  const k = p.dragModel === 'quadratic' ? sp / QUAD_REF : 1;
  // −k·(drag·along·fwd + sideDrag·(v − along·fwd))
  return out.copy(v).multiplyScalar(-k * p.sideDrag).addScaledVector(fwd, -k * along * (p.drag - p.sideDrag));
}

/**
 * Smallest t > 0 at which a shot fired now from the origin at `speed` meets a
 * target at relative position r moving with relative velocity v; null if never.
 * (Relative velocity: target velocity minus whatever velocity the shot inherits.)
 */
export function interceptTime(rx, ry, rz, vx, vy, vz, speed) {
  const a = vx * vx + vy * vy + vz * vz - speed * speed;
  const b = 2 * (rx * vx + ry * vy + rz * vz);
  const c = rx * rx + ry * ry + rz * rz;
  if (Math.abs(a) < 1e-9) return b < 0 ? -c / b : null;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  const t1 = (-b - sq) / (2 * a), t2 = (-b + sq) / (2 * a);
  const lo = Math.min(t1, t2), hi = Math.max(t1, t2);
  if (lo > 0) return lo;
  if (hi > 0) return hi;
  return null;
}

// ---- numbers for the settings panel ----

/** Top speed under steady full forward thrust (Infinity with no drag and no cap). */
export function topSpeed(p, thrust = p.thrust) {
  let v;
  if (p.drag <= 0) v = Infinity;
  else if (p.dragModel === 'quadratic') v = Math.sqrt((thrust * QUAD_REF) / p.drag);
  else v = thrust / p.drag;
  return p.speedCap > 0 ? Math.min(v, p.speedCap) : v;
}

/** Seconds for a ship coasting nose-first at speed v0 to lose half its speed (Infinity with no drag). */
export function coastHalfTime(p, v0 = topSpeed(p)) {
  if (p.drag <= 0) return Infinity;
  if (p.dragModel === 'quadratic') return QUAD_REF / (p.drag * v0);
  return Math.LN2 / p.drag;
}

/** Seconds from rest to 90% of top speed at full thrust (with a cap: time to reach it). */
export function timeTo90(p) {
  const vt = topSpeed(p);
  if (!Number.isFinite(vt)) return Infinity;
  const uncapped = topSpeed({ ...p, speedCap: 0 });
  if (p.speedCap > 0 && p.speedCap < uncapped * 0.9) {
    // Time to reach the cap itself.
    if (p.drag <= 0) return p.speedCap / p.thrust;
    if (p.dragModel === 'quadratic') return Math.atanh(p.speedCap / uncapped) * uncapped / p.thrust;
    return -Math.log(1 - p.speedCap / uncapped) / p.drag;
  }
  if (p.dragModel === 'quadratic') return Math.atanh(0.9) * vt / p.thrust;
  return Math.log(10) / p.drag;
}
