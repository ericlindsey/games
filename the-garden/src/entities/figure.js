// Éowyn, as she is here: a lady of Rohan at peace in a garden of Ithilien, in a
// long pale dress with a grey-green mantle over her shoulders, her golden hair
// put up under a finely woven straw hat with a round brim and a leather band,
// and long brown leather gloves for the work. Built in code from turned and swept solids, each
// limb on its own pivot; the skirt is bent vertex by vertex as she walks.
//
// Poses: 'walk' (by speed), and for work 'kneel' (digging, planting, gathering
// seed), 'pull' (tugging at weeds) and 'reach' (pruning), blended in and out.

import * as THREE from 'three';

const V2 = (x, y) => new THREE.Vector2(x, y);
const _mA = new THREE.Matrix4(), _mR = new THREE.Matrix4(), _mI = new THREE.Matrix4(), _a = new THREE.Vector3(), _r = new THREE.Vector3(), _ha = new THREE.Vector3(), _hr = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _n = new THREE.Matrix3();
const M = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)).clone();
const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

const DRESS = lin(0xe6e2d2), DRESS_SHADE = lin(0xc8c6b0), MANTLE = lin(0x7a8a68), MANTLE_EDGE = lin(0xa8a070), SKIN = lin(0xe9c3a6), HAIR = lin(0xf0d488), HAIR_DARK = lin(0xc8a050), BELT = lin(0x9a7a3a), GLOVE = lin(0x8a5e36), GLOVE_DARK = lin(0x5e3e24), BAND = lin(0x7a5232), SHOE = lin(0x6a5038), LIPS = lin(0xc08070), EYE = lin(0x3a4a5a);

/** Accumulates geometries with vertex colours into one mesh. */
class Part {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.idx = []; }
  add(geo, color, m, shade = null) {
    if (!geo.index) geo = geo.toNonIndexed ? indexed(geo) : geo;
    const P = geo.attributes.position, N = geo.attributes.normal, base = this.pos.length / 3;
    _n.getNormalMatrix(m);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i);
      const c = shade ? shade(_v.x, _v.y, _v.z, color) : color;
      _v.applyMatrix4(m); this.pos.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(N, i).applyMatrix3(_n).normalize(); this.nor.push(_v.x, _v.y, _v.z);
      this.col.push(c.r, c.g, c.b);
    }
    for (let i = 0; i < geo.index.count; i++) this.idx.push(geo.index.getX(i) + base);
    return this;
  }
  mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
}
function indexed(g) { const n = g.attributes.position.count, idx = []; for (let i = 0; i < n; i++) idx.push(i); g.setIndex(idx); return g; }

/**
 * Straw plait sewn round and round, as a hat is made: rows running around the
 * hat (u), each a fine chevron of straws, stacked up the profile (v).
 */
function strawTexture() {
  const W = 128, Hh = 32, c = document.createElement('canvas'); c.width = W; c.height = Hh;
  const x = c.getContext('2d');
  x.fillStyle = '#d6bd86'; x.fillRect(0, 0, W, Hh);
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rows = 4, rh = Hh / rows;
  for (let j = 0; j < rows; j++) {
    const y0 = j * rh;
    for (let i = 0; i < W; i += 3) { // each straw a short slanted stroke, the two halves of the row slanting opposite ways
      for (const half of [0, 1]) {
        const t = 0.82 + r() * 0.3, g = (v) => Math.round(v * t);
        x.strokeStyle = `rgb(${g(232)},${g(212)},${g(160)})`; x.lineWidth = 1.6;
        const ya = y0 + half * rh / 2 + 0.6, yb = ya + rh / 2 - 1.2;
        x.beginPath(); x.moveTo(i + (half ? 0 : 2.5), ya); x.lineTo(i + (half ? 2.5 : 0), yb); x.stroke();
      }
    }
    x.fillStyle = 'rgba(110,80,40,0.45)'; x.fillRect(0, y0, W, 0.8); // the seam between rows
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

const lathe = (prof, seg = 18) => new THREE.LatheGeometry(prof.map(([r, y]) => V2(Math.max(r, 0.0005), y)), seg);
/** A limb hanging down from its pivot: rounded ends, tapering rTop -> rBot over len. */
const limb = (rTop, rBot, len, seg = 10) => lathe([[0, -len], [rBot * 0.7, -len + rBot * 0.3], [rBot, -len + rBot], [(rBot + rTop) / 2, -len / 2], [rTop, -rTop], [rTop * 0.7, -rTop * 0.3], [0, 0]], seg);

// the body's heights (metres): she stands 1.68
const H = { hem: 0.02, waist: 1.02, bust: 1.24, shoulder: 1.41, neck: 1.47, head: 1.575 };

export function makeEowyn() {
  const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, sheen: 0.6, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.9, 0.9, 0.85) });
  const hairMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.05 });
  const leatherMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });
  const root = new THREE.Group(); root.name = 'eowyn';
  const body = new THREE.Group(); root.add(body);    // lowers and bends as she kneels

  // ---- the skirt: from the waist to the ground, full, a soft fold pattern
  const skirtGeo = lathe([[0.0, H.hem], [0.33, H.hem], [0.32, 0.12], [0.27, 0.45], [0.2, 0.8], [0.15, H.waist], [0.0005, H.waist]], 36);
  {
    const P = skirtGeo.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = Math.atan2(x, z), k = 1 - y / H.waist;
      const fold = 1 + 0.06 * k * Math.sin(a * 9) + 0.03 * k * Math.sin(a * 5 + 1);
      P.setXYZ(i, x * fold * 1.04, y, z * fold * 0.9);
    }
    skirtGeo.computeVertexNormals();
  }
  const skirt = new Part().add(skirtGeo, DRESS, M(0, 0, 0), (x, y, z, c) => c.clone().lerp(DRESS_SHADE, 0.3 * (1 - y)))
    .mesh(mat);
  body.add(skirt);
  const skirtRest = skirt.geometry.attributes.position.array.slice();

  // ---- feet, peeping out as she walks
  const legs = [];
  for (const s of [-1, 1]) {
    const foot = new THREE.Group();
    foot.position.set(s * 0.085, 0, 0);
    foot.add(new Part().add(new THREE.SphereGeometry(1, 10, 6), SHOE, M(0, 0.035, 0.05, 0, 0, 0, 0.045, 0.035, 0.11)).mesh(mat));
    body.add(foot); legs.push(foot);
  }

  // ---- the bodice, belt, neck
  const torso = new THREE.Group(); torso.position.y = H.waist; body.add(torso); // bends at the waist
  {
    const b = new Part();
    const bod = lathe([[0.0, 0], [0.135, 0], [0.13, 0.08], [0.15, H.bust - H.waist - 0.04], [0.155, H.bust - H.waist], [0.14, 0.3], [0.17, H.shoulder - H.waist - 0.04], [0.12, H.shoulder - H.waist + 0.02], [0.05, H.neck - H.waist], [0.0005, H.neck - H.waist]], 22);
    const P = bod.attributes.position;
    for (let i = 0; i < P.count; i++) { const y = P.getY(i), z = P.getZ(i); P.setZ(i, z * (z > 0 ? 0.72 + 0.12 * Math.exp(-(((y - (H.bust - H.waist)) / 0.06) ** 2)) : 0.66)); }
    bod.computeVertexNormals();
    b.add(bod, DRESS, M(0, 0, 0));
    b.add(lathe([[0.137, -0.015], [0.142, 0.0], [0.142, 0.035], [0.137, 0.05]], 22), BELT, M(0, 0.02, 0, 0, 0, 0, 1, 1, 0.72));
    // the belt's end hanging in front
    b.add(new THREE.BoxGeometry(0.03, 0.34, 0.012), BELT, M(0.02, -0.15, 0.105, 0.05, 0, 0.04));
    // neck
    b.add(limb(0.045, 0.05, 0.12, 12), SKIN, M(0, H.neck - H.waist + 0.08, 0.005));
    torso.add(b.mesh(mat));
  }

  // ---- the head: a deformed sphere for the face, eyes, lips, hair
  const head = new THREE.Group(); head.position.set(0, H.head - H.waist, 0.01); torso.add(head);
  {
    const b = new Part();
    const hg = new THREE.SphereGeometry(1, 24, 18), P = hg.attributes.position;
    for (let i = 0; i < P.count; i++) {
      let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      const low = Math.max(0, -y);
      x *= 0.088 * (1 - 0.28 * low * low); z *= 0.1 * (1 - 0.12 * low); y *= 0.118;
      if (z > 0.06 && Math.abs(x) < 0.02 && y > -0.03 && y < 0.03) z += 0.012 * (1 - Math.abs(x) / 0.02) * (1 - Math.abs(y) / 0.03); // the nose
      P.setXYZ(i, x, y, z);
    }
    hg.computeVertexNormals();
    b.add(hg, SKIN, M(0, 0, 0), (x, y, z, c) => (z > 0.05 && Math.abs(x) > 0.035 && y < 0 && y > -0.05) ? c.clone().lerp(LIPS, 0.15) : c);
    for (const s of [-1, 1]) b.add(new THREE.SphereGeometry(0.0105, 8, 6), EYE, M(s * 0.032, 0.012, 0.087));
    b.add(new THREE.SphereGeometry(1, 10, 6), LIPS, M(0, -0.052, 0.088, 0, 0, 0, 0.017, 0.006, 0.006));
    head.add(b.mesh(mat));
    // hair: a cap over the crown and back (open at the face), put up in a knot at the nape
    const h = new Part();
    const cap = new THREE.SphereGeometry(1, 22, 14, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * 0.68);
    h.add(cap, HAIR, M(0, 0.008, -0.004, -0.12, 0, 0, 0.097, 0.13, 0.112), (x, y, z, c) => c.clone().lerp(HAIR_DARK, 0.25 * (1 - y)));
    // a fringe swept over the brow
    h.add(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.35), HAIR, M(0, 0.04, 0.025, 0.55, 0, 0, 0.09, 0.1, 0.085));
    h.add(new THREE.SphereGeometry(1, 16, 12), HAIR, M(0, -0.05, -0.098, 0.35, 0, 0, 0.052, 0.044, 0.04), (x, y, z, c) => c.clone().lerp(HAIR_DARK, 0.2 + 0.15 * Math.sin(Math.atan2(x, y) * 7)));
    h.add(new THREE.TorusGeometry(1, 0.32, 8, 18), HAIR, M(0, -0.045, -0.118, 0.35, 0, 0, 0.034, 0.03, 0.03), (x, y, z, c) => c.clone().lerp(HAIR_DARK, 0.35));
    const hair = h.mesh(hairMat);
    head.add(hair);
    // the hat: crown and round brim in one turned shell of straw plait, the brim
    // dipping a little at its edge; a leather band round the crown, tied at the back
    const straw = strawTexture(); straw.repeat.set(36, 7);
    const hatMat = new THREE.MeshStandardMaterial({ map: straw, color: 0xe2cc9a, roughness: 0.88, side: THREE.DoubleSide });
    const hatGeo = lathe([[0.238, 0.014], [0.228, 0.025], [0.2, 0.038], [0.16, 0.047], [0.125, 0.052], [0.114, 0.056], [0.113, 0.07], [0.111, 0.088], [0.105, 0.108], [0.093, 0.124], [0.072, 0.136], [0.04, 0.142], [0.0005, 0.144]], 44);
    const hat = new THREE.Group(); hat.position.set(0, 0.008, 0.002); hat.rotation.x = -0.09; head.add(hat);
    const shell = new THREE.Mesh(hatGeo, hatMat); shell.scale.set(1, 1, 1.08); shell.castShadow = true; shell.receiveShadow = true; hat.add(shell);
    const band = new Part();
    band.add(lathe([[0.1135, 0.055], [0.1158, 0.058], [0.1152, 0.075], [0.1125, 0.078]], 44), BAND, M(0, 0, 0, 0, 0, 0, 1, 1, 1.08), (x, y, z, c) => c.clone().multiplyScalar(0.9 + 0.2 * Math.sin(Math.atan2(x, z) * 23)));
    band.add(new THREE.SphereGeometry(1, 8, 6), BAND, M(0, 0.066, -0.125, 0, 0, 0, 0.012, 0.011, 0.007));
    for (const k of [-1, 1]) band.add(new THREE.BoxGeometry(0.009, 0.05, 0.003), BAND, M(k * 0.008, 0.043, -0.127, 0.08, 0, k * 0.18));
    hat.add(band.mesh(leatherMat));
  }

  // ---- the mantle: hanging from the shoulders down her back, swung by her pace
  const mantle = new THREE.Group(); mantle.position.set(0, H.shoulder - H.waist + 0.02, -0.06); torso.add(mantle);
  let mantleRest;
  {
    const W0 = 0.36, W1 = 0.62, L = 1.25, cols = 12, rows = 14, pos = [], idx = [], col = [];
    // the body's half-width and half-depth at a height: the bodice above the waist,
    // the skirt (with its folds) below; the mantle hangs just outside it
    const prof = (pts, y) => { for (let k = 1; k < pts.length; k++) if (y <= pts[k][1]) { const [r0, y0] = pts[k - 1], [r1, y1] = pts[k]; return r0 + (r1 - r0) * (y - y0) / (y1 - y0); } return pts[pts.length - 1][0]; };
    const BOD = [[0.135, 0], [0.13, 0.08], [0.15, 0.18], [0.155, 0.22], [0.14, 0.3], [0.17, 0.35], [0.12, 0.43]];
    const SKIRT = [[0.33, H.hem], [0.32, 0.12], [0.27, 0.45], [0.2, 0.8], [0.15, H.waist]];
    const bodyAt = (y) => y >= H.waist ? (([r]) => [r, r * 0.66])([prof(BOD, y - H.waist)]) : (([r]) => [r * 1.04 * 1.09, r * 0.9 * 1.09])([prof(SKIRT, y)]);
    const top = H.shoulder + 0.02, Z0 = -0.06; // where the mantle group hangs from, in the body's frame
    let hw = 0, hd = 0; // cloth hanging from what it passes over never comes back in
    for (let j = 0; j <= rows; j++) {
      const v = j / rows, y = -v * L, [bw, bd] = bodyAt(top + y);
      hw = Math.max(hw, bw + 0.04, (W0 + (W1 - W0) * v) / 2 * 1.15);
      hd = Math.max(hd, bd + 0.045 + v * 0.03);
      for (let i = 0; i <= cols; i++) {
        const u = i / cols - 0.5, a = u * (Math.PI * 0.95);
        const x = Math.sin(a) * hw, z = -Math.cos(a) * hd - Z0;
        const fold = 0.012 * Math.sin(u * 30) * v;
        pos.push(x, y, z - fold);
        const c = (j === rows || i === 0 || i === cols) ? MANTLE_EDGE : MANTLE;
        col.push(c.r, c.g, c.b);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i; idx.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.9, sheen: 0.8, sheenColor: new THREE.Color(0.7, 0.75, 0.65), side: THREE.DoubleSide }));
    m.castShadow = true; m.receiveShadow = true;
    mantle.add(m);
    // the clasp at her throat and the mantle's collar over the shoulders
    const c = new Part();
    c.add(lathe([[0.1, -0.05], [0.185, -0.02], [0.17, 0.03], [0.09, 0.07]], 18), MANTLE, M(0, 0, 0.06, 0, 0, 0, 1, 1, 0.68));
    c.add(new THREE.SphereGeometry(0.018, 8, 6), BELT, M(0, 0.0, 0.17));
    mantle.add(c.mesh(mat));
    mantleRest = g.attributes.position.array.slice();
  }

  // ---- arms: upper arm, forearm, hand, each on a pivot
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.175, H.shoulder - H.waist - 0.03, 0); torso.add(sh);
    sh.add(new Part().add(limb(0.052, 0.042, 0.29), DRESS, M(0, 0, 0)).mesh(mat));
    const el = new THREE.Group(); el.position.y = -0.28; sh.add(el);
    const fa = new Part().add(limb(0.042, 0.032, 0.24), DRESS, M(0, 0, 0));
    el.add(fa.mesh(mat));
    // a long leather glove: the gauntlet over the sleeve's end, its cuff turned out, then the hand and thumb
    const gl = new Part();
    gl.add(lathe([[0.028, -0.266], [0.031, -0.24], [0.035, -0.2], [0.039, -0.16], [0.042, -0.13], [0.049, -0.114], [0.048, -0.104], [0.041, -0.11]], 14), GLOVE, M(0, 0, 0), (x, y, z, c) => c.clone().lerp(GLOVE_DARK, y < -0.2 ? 0.25 : 0.05 + 0.08 * Math.sin(y * 160)));
    gl.add(new THREE.SphereGeometry(1, 10, 8), GLOVE, M(0, -0.3, 0.005, 0, 0, 0, 0.027, 0.05, 0.037), (x, y, z, c) => c.clone().lerp(GLOVE_DARK, 0.3 * Math.max(0, -y)));
    gl.add(new THREE.SphereGeometry(1, 8, 6), GLOVE, M(-s * 0.014, -0.29, 0.03, 0.4, 0, -s * 0.3, 0.011, 0.026, 0.012));
    el.add(gl.mesh(leatherMat));
    sh.rotation.z = s * 0.08;
    arms.push({ sh, el, s });
  }

  const st = { phase: 0, kneel: 0, pull: 0, reach: 0, speedS: 0 };
  /** Animate: `speed` m/s on the ground, `pose` null | 'kneel' | 'pull' | 'reach'. */
  function update(dt, speed, pose, time) {
    const k = Math.min(1, dt * 6);
    st.speedS += (speed - st.speedS) * Math.min(1, dt * 8);
    const sp = st.speedS;
    st.phase += dt * sp * 2.6;
    st.kneel += ((pose === 'kneel' ? 1 : 0) - st.kneel) * k;
    st.pull += ((pose === 'pull' ? 1 : 0) - st.pull) * k;
    st.reach += ((pose === 'reach' ? 1 : 0) - st.reach) * k;
    const walk = Math.min(1, sp / 1.6), sw = Math.sin(st.phase), kn = st.kneel, pu = st.pull, re = st.reach;
    const work = Math.sin(time * 6);
    // body: a bob as she walks; lowered to her knees to dig or plant; leaning back to pull
    body.position.y = -Math.abs(Math.cos(st.phase)) * 0.025 * walk - kn * 0.42 - pu * 0.12;
    body.position.z = kn * 0.05;
    torso.rotation.x = 0.05 * walk + kn * (0.55 + 0.05 * work) + pu * (0.75 - 0.25 * (0.5 + 0.5 * work)) + re * 0.15;
    torso.rotation.y = 0.06 * sw * walk;
    head.rotation.x = -kn * 0.15 - pu * 0.3 + re * -0.35;
    // arms: swing with the stride, reach to the ground, grip and tug, or lift to the bush
    for (const a of arms) {
      const swing = -a.s * sw * 0.35 * walk;
      a.sh.rotation.x = swing * (1 - kn - pu - re) - kn * (0.9 + 0.12 * work * a.s) - pu * 1.1 - re * (1.9 + 0.1 * work);
      a.sh.rotation.z = a.s * (0.08 + 0.06 * walk) - a.s * 0.18 * (kn + pu);
      a.el.rotation.x = -0.25 - 0.15 * walk * (0.5 - 0.5 * sw * a.s) - kn * 0.4 - pu * 0.3 - re * 0.25;
    }
    // feet step, hidden mostly under the hem
    legs.forEach((f, i) => { const s = i ? -1 : 1; f.position.z = s * sw * 0.16 * walk; f.position.y = Math.max(0, -s * Math.cos(st.phase)) * 0.05 * walk; f.visible = kn < 0.5; });
    // the skirt swings with the legs (the side of the forward leg pushed forward), gathered as she kneels
    const P = skirt.geometry.attributes.position, A = P.array;
    for (let i = 0; i < P.count; i++) {
      const x = skirtRest[i * 3], y = skirtRest[i * 3 + 1], z = skirtRest[i * 3 + 2];
      const kk = Math.pow(1 - y / H.waist, 1.4), r = Math.hypot(x, z) || 1;
      const push = sw * 0.11 * walk * kk * (x / r);
      const yy = y * (1 - 0.5 * kn) + (1 - 0.5 * kn) * 0 + kn * 0.42 * (1 - kk) * 0 + kn * 0.4 * (y / H.waist);
      const spread = 1 + kn * 0.35 * kk;
      A[i * 3] = x * spread; A[i * 3 + 1] = Math.max(0.02, yy) + kk * kn * 0.0; A[i * 3 + 2] = z * spread + push + kn * kk * 0.12 - 0.03 * walk * kk;
    }
    P.needsUpdate = true;
    skirt.geometry.computeVertexNormals();
    // the mantle trails behind as she walks and stirs in the breeze. Down to her
    // waist it lies on her back however she bends; below, it falls from there as
    // it hung when she stood (lifted with her back, never drawn in), so a bent back
    // can never push through it; and where it would reach the ground it gathers
    mantle.rotation.x = 0;
    torso.updateMatrix(); mantle.updateMatrix();
    _mA.multiplyMatrices(torso.matrix, mantle.matrix);                                   // mantle -> body, bent
    _mR.makeTranslation(torso.position.x, torso.position.y, torso.position.z).multiply(mantle.matrix); // as if upright
    _mI.copy(_mA).invert();
    const drop = mantle.position.y, floor = 0.03 - body.position.y; // the waist below the mantle's top; the ground, in the body's frame
    const MP = mantle.children[0].geometry.attributes.position, MA = MP.array;
    for (let i = 0; i < MP.count; i++) {
      const x = mantleRest[i * 3], y = mantleRest[i * 3 + 1], v = -y / 1.25;
      const flow = v * v * (0.18 * walk + 0.03 * Math.sin(time * 1.7 + x * 4));
      const yy = y + flow * 0.25, z = mantleRest[i * 3 + 2] - flow;
      _a.set(x, yy, z).applyMatrix4(_mA);
      const w = Math.min(1, Math.max(0, (-y - drop + 0.02) / 0.32)), fall = w * w * (3 - 2 * w);
      if (fall > 0) {
        _ha.set(x, -drop, z).applyMatrix4(_mA); _hr.set(x, -drop, z).applyMatrix4(_mR);
        _r.set(x, yy, z).applyMatrix4(_mR);
        _r.y += _ha.y - _hr.y; _r.z += Math.min(0, _ha.z - _hr.z); _r.x += _ha.x - _hr.x;
        _a.lerp(_r, fall);
      }
      if (_a.y < floor) { _a.z -= (floor - _a.y) * 0.7; _a.y = floor + (_a.y - floor) * 0.05; }
      _a.applyMatrix4(_mI);
      MA[i * 3] = _a.x; MA[i * 3 + 1] = _a.y; MA[i * 3 + 2] = _a.z;
    }
    MP.needsUpdate = true;
    mantle.children[0].geometry.computeVertexNormals();
  }
  update(0, 0, null, 0);
  return { root, update, height: 1.68 };
}
