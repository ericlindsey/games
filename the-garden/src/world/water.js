// Water: the pool (still, dark, mirroring the sky, and at first half covered in
// duckweed and choked with reeds that she can clear), the streams running down
// their beds, and the hollow pool where the falling stream halts. One material
// family: standard shading for sun glints and sky reflection, a rippled normal
// from noise, flow along the streams.

import * as THREE from 'three';
import { POOL, STREAM_IN, STREAM_OUT, HOLLOW, GARDEN } from './layout.js';
import { streamAt, HOLLOW_LEVEL } from './terrain.js';

const NOISE = /* glsl */`
float wh( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float wn( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( wh( i ), wh( i + vec2( 1, 0 ) ), f.x ), mix( wh( i + vec2( 0, 1 ) ), wh( i + vec2( 1, 1 ) ), f.x ), f.y );
}
float wf( vec2 p ) { return wn( p ) * 0.55 + wn( p * 2.3 + 3.1 ) * 0.3 + wn( p * 5.1 + 7.7 ) * 0.15; }
`;

/**
 * A water material. `flow` > 0 for running water (the ribbon's uv.y is metres
 * along it); `weed` true for the pool (duckweed thinned by uClear).
 */
function waterMaterial({ color = 0x23332a, opacity = 0.86, flow = 0, weed = false, rough = 0.06 }) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, transparent: true, opacity, depthWrite: true });
  const u = { uTime: { value: 0 }, uClear: { value: 1 }, uFlow: { value: flow } };
  m.userData.u = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = 'varying vec3 vWp;\nvarying vec2 vWuv;\n' + s.vertexShader
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\nvWuv = uv;');
    s.fragmentShader = 'varying vec3 vWp;\nvarying vec2 vWuv;\nuniform float uTime;\nuniform float uClear;\nuniform float uFlow;\n' + NOISE + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float weedAmt = 0.0;
        ${weed ? `{
          float n = wf( vWp.xz * 0.9 ) * 0.7 + wf( vWp.xz * 4.0 ) * 0.3;
          float edge = smoothstep( 1.6, 0.0, min( ${POOL.hx.toFixed(1)} - abs( vWp.x ), ${POOL.hz.toFixed(1)} - abs( vWp.z ) ) );
          weedAmt = smoothstep( 0.3 + uClear * 0.75, 0.36 + uClear * 0.75, n * 0.85 + edge * 0.3 ) * step( uClear, 0.999 );
          float dots = wn( vWp.xz * 38.0 );
          vec3 wc = mix( vec3( 0.07, 0.12, 0.025 ), vec3( 0.14, 0.2, 0.045 ), dots );
          diffuseColor.rgb = mix( diffuseColor.rgb, wc, weedAmt );
          diffuseColor.a = mix( diffuseColor.a, 1.0, weedAmt );
        }` : ''}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.8, weedAmt );')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec2 p = vWp.xz;
          vec2 q = uFlow > 0.0 ? vec2( vWuv.x * 3.0, vWuv.y * 1.2 - uTime * uFlow ) : p * 1.6 + vec2( uTime * 0.05, uTime * 0.03 );
          float e = 0.06;
          float h0 = wf( q ), hx = wf( q + vec2( e, 0.0 ) ), hz = wf( q + vec2( 0.0, e ) );
          float h2 = wn( p * 6.0 + uTime * 0.4 ), h2x = wn( ( p + vec2( 0.02, 0.0 ) ) * 6.0 + uTime * 0.4 ), h2z = wn( ( p + vec2( 0.0, 0.02 ) ) * 6.0 + uTime * 0.4 );
          float k = ( uFlow > 0.0 ? 0.55 : 0.12 ) * ( 1.0 - weedAmt );
          vec3 dw = vec3( -( hx - h0 ) / e * k - ( h2x - h2 ) * 0.4 * k, 0.0, -( hz - h0 ) / e * k - ( h2z - h2 ) * 0.4 * k );
          normal = normalize( normal + ( viewMatrix * vec4( dw, 0.0 ) ).xyz );
        }`);
  };
  m.customProgramCacheKey = () => 'water' + flow + weed;
  return m;
}

/** A ribbon along a polyline at the stream's surface, `w(x, z)` wide. uv: x across 0..1, y metres along. */
function ribbon(pts, w) {
  const pos = [], uv = [], idx = [];
  // resample the line every 0.6 m
  const line = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / 0.6));
    for (let k = 0; k < n; k++) line.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  line.push(pts[pts.length - 1]);
  let along = 0;
  for (let i = 0; i < line.length; i++) {
    const [x, z] = line[i], [px, pz] = line[Math.max(0, i - 1)], [nx, nz] = line[Math.min(line.length - 1, i + 1)];
    if (i) along += Math.hypot(x - px, z - pz);
    let dx = nx - px, dz = nz - pz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const half = w(x, z) / 2, y = streamAt(x, z).y;
    for (const s of [-1, 1]) {
      const vx = x - dz * half * s, vz = z + dx * half * s;
      pos.push(vx, y, vz);
      uv.push(s < 0 ? 0 : 1, along);
    }
    if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the normals should face up whatever the winding
  const N = g.attributes.normal; for (let i = 0; i < N.count; i++) N.setXYZ(i, 0, 1, 0);
  return g;
}

export function makeWater(scene) {
  const group = new THREE.Group();
  group.name = 'water';
  // the pool
  const poolMat = waterMaterial({ color: 0x1e2c24, opacity: 0.9, weed: true });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(POOL.hx * 2 + 0.2, POOL.hz * 2 + 0.2).rotateX(-Math.PI / 2), poolMat);
  pool.position.set(POOL.x, POOL.water, POOL.z);
  pool.receiveShadow = true;
  group.add(pool);
  // the streams
  const inGarden = (x, z) => Math.abs(x) < GARDEN.hx + 1 && Math.abs(z) < GARDEN.hz + 1;
  const streamMat = waterMaterial({ color: 0x2a3a30, opacity: 0.8, flow: 0.9, rough: 0.1 });
  for (const pts of [STREAM_IN, STREAM_OUT]) {
    const m = new THREE.Mesh(ribbon(pts, (x, z) => inGarden(x, z) ? 0.66 : 1.35 + 0.3 * Math.sin(x * 0.3 + z * 0.2)), streamMat);
    m.receiveShadow = true;
    group.add(m);
  }
  // the hollow pool
  const hollowMat = waterMaterial({ color: 0x1c2a26, opacity: 0.88 });
  const hollow = new THREE.Mesh(new THREE.CircleGeometry(HOLLOW.r + 0.6, 40).rotateX(-Math.PI / 2), hollowMat);
  hollow.position.set(HOLLOW.x, HOLLOW_LEVEL, HOLLOW.z);
  hollow.receiveShadow = true;
  group.add(hollow);
  scene.add(group);
  const mats = [poolMat, streamMat, hollowMat];
  return {
    group,
    /** 0 = the pool choked with duckweed, 1 = clear. */
    setClear(v) { poolMat.userData.u.uClear.value = v; },
    update(t) { for (const m of mats) m.userData.u.uTime.value = t; },
  };
}
