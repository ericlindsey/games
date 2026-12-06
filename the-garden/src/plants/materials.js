// The two plant materials (foliage, bark) and their shadow-casting twins. Both
// sway in the wind from the `wind` attribute; foliage glows when the sun is
// behind it, and keeps its normals facing out on both sides.

import * as THREE from 'three';
import { makeAtlas, makeBark } from './atlas.js';

/** Uniforms shared by everything that sways or catches the sun. */
export const plantUniforms = {
  uTime: { value: 0 },
  uWindDir: { value: new THREE.Vector2(0.8, 0.35) },
  uGust: { value: 0 },
  uSunView: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color(1, 0.95, 0.85) },
  uTrans: { value: 0.55 },
};

const WIND_VERT_HEAD = /* glsl */`
attribute vec3 wind;
uniform float uTime;
uniform vec2 uWindDir;
uniform float uGust;
varying float vBark;
`;
/** Sway (and, with normals, flutter) after begin_vertex. */
const windVert = (flutter) => /* glsl */`
vBark = wind.z;
{
  vec4 wp = modelMatrix * vec4( transformed, 1.0 );
  float ph = dot( wp.xz, vec2( 0.21, 0.17 ) );
  float sw = sin( uTime * 1.05 + ph ) * 0.55 + sin( uTime * 1.83 + ph * 1.31 ) * 0.25 + uGust * ( 0.7 + 0.3 * sin( uTime * 0.7 + ph * 0.5 ) );
  transformed.xz += uWindDir * wind.x * sw;
  transformed.y -= wind.x * wind.x * 0.4 * abs( sw );
  ${flutter ? 'transformed += objectNormal * wind.y * sin( uTime * 7.3 + ph * 9.0 + position.y * 4.0 + position.x * 3.0 ) * ( 0.6 + 0.6 * uGust );' : ''}
}
`;

function patchWind(shader, flutter) {
  Object.assign(shader.uniforms, plantUniforms);
  shader.vertexShader = WIND_VERT_HEAD + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + windVert(flutter));
}

let shared = null;

/** Build the textures and materials once. `q` = { atlasCell, anisotropy }. */
export function plantMaterials(q = {}) {
  if (shared) return shared;
  const atlas = makeAtlas(q.atlasCell ?? 256, q.anisotropy ?? 4);
  const bark = makeBark(q.barkSize ?? 256);
  const dummy = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  dummy.needsUpdate = true;
  const dummyN = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  dummyN.needsUpdate = true;

  const leaf = new THREE.MeshStandardMaterial({
    map: atlas, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.62, metalness: 0,
  });
  leaf.alphaToCoverage = !!q.alphaToCoverage;
  leaf.onBeforeCompile = (shader) => {
    patchWind(shader, true);
    shader.fragmentShader = 'uniform vec3 uSunView;\nuniform vec3 uSunColor;\nuniform float uTrans;\nvarying float vBark;\n' + shader.fragmentShader
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n\tnormal = normalize( vNormal );\n\tnonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          float back = pow( max( dot( normalize( -vViewPosition ), uSunView ), 0.0 ), 4.0 );
          float wrap = max( dot( -normal, uSunView ), 0.0 );
          reflectedLight.directDiffuse += diffuseColor.rgb * uSunColor * uTrans * ( back * 0.9 + wrap * 0.18 );
        }`);
  };
  leaf.customProgramCacheKey = () => 'plant-leaf';

  const wood = new THREE.MeshStandardMaterial({
    map: dummy, normalMap: dummyN, normalScale: new THREE.Vector2(1.2, 1.2), vertexColors: true, roughness: 0.92, metalness: 0,
  });
  wood.onBeforeCompile = (shader) => {
    patchWind(shader, false);
    shader.uniforms.uBarkTex = { value: bark.color };
    shader.uniforms.uBarkNor = { value: bark.normal };
    shader.fragmentShader = 'uniform highp sampler2DArray uBarkTex;\nuniform highp sampler2DArray uBarkNor;\nvarying float vBark;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', 'diffuseColor *= texture( uBarkTex, vec3( vMapUv, vBark ) );')
      .replace('texture2D( normalMap, vNormalMapUv )', 'texture( uBarkNor, vec3( vNormalMapUv, vBark ) )');
  };
  wood.customProgramCacheKey = () => 'plant-wood';

  const depthLeaf = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas, alphaTest: 0.5, side: THREE.DoubleSide });
  depthLeaf.onBeforeCompile = (shader) => patchWind(shader, false);
  depthLeaf.customProgramCacheKey = () => 'plant-depth-leaf';
  const depthWood = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depthWood.onBeforeCompile = (shader) => patchWind(shader, false);
  depthWood.customProgramCacheKey = () => 'plant-depth-wood';

  shared = { leaf, wood, depthLeaf, depthWood, atlas, bark };
  return shared;
}

/** Meshes for a pair of plant geometries ({ wood, leaf }), sharing the materials. */
export function plantMeshes(geo, mats, shadows = true) {
  const out = [];
  if (geo.wood) {
    const m = new THREE.Mesh(geo.wood, mats.wood);
    m.customDepthMaterial = mats.depthWood;
    m.castShadow = shadows; m.receiveShadow = true;
    out.push(m);
  }
  if (geo.leaf) {
    const m = new THREE.Mesh(geo.leaf, mats.leaf);
    m.customDepthMaterial = mats.depthLeaf;
    m.castShadow = shadows; m.receiveShadow = true;
    out.push(m);
  }
  return out;
}
