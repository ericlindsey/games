// The ground: a fine grid over the walkable land, cut into tiles for culling,
// and a coarse one out to the haze. Colour per vertex by kind of country
// (turf, meadow, leaf litter, bare earth, stone, worn path), grain from a
// painted detail texture.

import * as THREE from 'three';
import { fbm, smoothstep, clamp } from '../util/noise.js';
import { SEED } from '../config.js';
import { heightAt, slopeAt } from './terrain.js';
import { habitat, outcropDist } from './wild.js';
import { GARDEN, POOL, pathDist, waterDist, onCourt } from './layout.js';
import { groundTextures } from './surface.js';

const C = (hex) => new THREE.Color(hex);
const TURF = C(0x4f6e2c), MEADOW = C(0x6e7f3a), DRY = C(0x8a8a4e), LITTER = C(0x5e4e36), EARTH = C(0x6a5a40), STONE = C(0x8a857a), PATH = C(0x8a7c60), LUSH = C(0x3e6226);
const _c = new THREE.Color();

/** The ground's colour at (x, z): linear RGB into `out`. */
export function groundColor(x, z, out = _c) {
  const h = habitat(x, z);
  const n = fbm(x * 0.08, z * 0.08, 3, SEED + 80), m = fbm(x * 0.02, z * 0.02, 2, SEED + 81);
  out.copy(TURF).lerp(MEADOW, clamp(h.meadow * 0.7 + m * 0.4 + 0.2, 0, 1));
  out.lerp(DRY, clamp(h.slope * 0.5 + n * 0.25, 0, 0.6));
  out.lerp(LITTER, clamp(h.wood * 0.85 + h.brake * 0.35 + n * 0.1, 0, 0.9));
  out.lerp(LUSH, clamp(h.water * 0.8, 0, 0.8));
  out.lerp(STONE, clamp(smoothstep(0.7, 1.3, slopeAt(x, z)) + clamp(1 - outcropDist(x, z) / 1.5, 0, 1) * 0.8, 0, 0.9));
  const p = pathDist(x, z);
  out.lerp(PATH, smoothstep(1.6, 0.6, p) * 0.75);
  // in the garden: turf gone rank over old beds
  if (Math.abs(x) < GARDEN.hx + 1 && Math.abs(z) < GARDEN.hz + 1) out.lerp(EARTH, 0.25 + n * 0.2);
  out.multiplyScalar(0.9 + n * 0.12);
  return out;
}

const LAND_HAZE = new THREE.Vector3(0x86 / 255, 0x98 / 255, 0x74 / 255); // display (sRGB) values: fog mixes after the output conversion

function material(tex) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex.map, normalMap: tex.normal, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.95, metalness: 0 });
  // world-space detail at two scales, to break up the tiling
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec2 vWxz;\n' + s.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWxz = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;');
    s.fragmentShader = 'varying vec2 vWxz;\n' + s.fragmentShader
      .replace('#include <map_fragment>', `
        vec4 g1 = texture2D( map, vWxz * 0.33 );
        vec4 g2 = texture2D( map, vWxz * 0.071 + 0.37 );
        diffuseColor.rgb *= mix( g1.rgb, g2.rgb, 0.35 ) * 1.25;`)
      .replace('texture2D( normalMap, vNormalMapUv )', 'texture2D( normalMap, vWxz * 0.33 )')
      // far land fades to the painted vale's green haze, not the sky's: the vale floor
      // far below in the west would otherwise read as a pale sea under the backdrop
      .replace('#include <fog_fragment>', `
        #ifdef USE_FOG
          float fogF = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
          gl_FragColor.rgb = mix( gl_FragColor.rgb, mix( uLandHaze, fogColor, smoothstep( 1400.0, 2400.0, vFogDepth ) ), fogF );
        #endif`);
    s.fragmentShader = 'uniform vec3 uLandHaze;\n' + s.fragmentShader;
    s.uniforms.uLandHaze = { value: LAND_HAZE };
  };
  m.customProgramCacheKey = () => 'ground';
  return m;
}

export function makeGround(scene) {
  const tex = groundTextures(512);
  const mat = material(tex);
  const group = new THREE.Group();
  // the near grid, in tiles
  const HALF = 150, TILE = 50, STEP = 1;
  for (let tx = -HALF; tx < HALF; tx += TILE) for (let tz = -HALF; tz < HALF; tz += TILE) {
    const n = TILE / STEP + 1, pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = tx + i * STEP, z = tz + j * STEP, k = j * n + i;
      pos[k * 3] = x; pos[k * 3 + 1] = heightAt(x, z); pos[k * 3 + 2] = z;
      groundColor(x, z, _c);
      col[k * 3] = _c.r; col[k * 3 + 1] = _c.g; col[k * 3 + 2] = _c.b;
      uv[k * 2] = x; uv[k * 2 + 1] = z;
    }
    const idx = [];
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      // no ground where the pool is sunk: the ruins build its floor and walls
      const cx = tx + (i + 0.5) * STEP, cz = tz + (j + 0.5) * STEP;
      if (Math.abs(cx - POOL.x) < POOL.hx && Math.abs(cz - POOL.z) < POOL.hz + 0.5) continue;
      const a = j * n + i; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  // the far grid: coarse, out to the haze, with no triangles where the near grid lies
  {
    const FAR = 900, FS = 15, n = (2 * FAR) / FS + 1, pos = [], col = [], uv = [], idx = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = -FAR + i * FS, z = -FAR + j * FS, inner = Math.abs(x) <= HALF && Math.abs(z) <= HALF;
      pos.push(x, heightAt(x, z) - (inner ? 0.6 : 0), z);
      const c = groundColor(x, z, _c);
      col.push(c.r, c.g, c.b);
      uv.push(x, z);
    }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const x0 = -FAR + i * FS, z0 = -FAR + j * FS;
      if (x0 >= -HALF && x0 + FS <= HALF && z0 >= -HALF && z0 + FS <= HALF) continue;
      const a = j * n + i; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  scene.add(group);
  return { group, mat };
}
