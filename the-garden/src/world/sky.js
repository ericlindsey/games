// Sky, sun and haze: a dome painted in its shader (warm haze at the horizon,
// clear blue overhead, soft clouds, the sun's glow), the sun and sky lights,
// fog that matches the horizon, and an environment map for stone and water.

import * as THREE from 'three';

/** Where the sun stands: south-west, a spring afternoon. Unit vector toward it. */
export const SUN_DIR = new THREE.Vector3(-0.62, 0.52, 0.58).normalize();
export const HAZE = new THREE.Color(0xc4cccb);
export const SUN_COLOR = new THREE.Color(1.0, 0.9, 0.76);

const skyVert = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize( position );
  vec4 p = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  gl_Position = p.xyww;
}`;
const skyFrag = /* glsl */`
uniform vec3 uSun;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform float uTime;
varying vec3 vDir;
float h21( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float vnoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( h21( i ), h21( i + vec2( 1, 0 ) ), f.x ), mix( h21( i + vec2( 0, 1 ) ), h21( i + vec2( 1, 1 ) ), f.x ), f.y );
}
float fbm( vec2 p ) { float s = 0.0, a = 0.5; for ( int i = 0; i < 5; i++ ) { s += vnoise( p ) * a; p = p * 2.03 + 7.1; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize( vDir );
  float h = max( d.y, 0.0 );
  vec3 col = mix( uHorizon, uZenith, pow( h, 0.45 ) );
  // below the horizon: the haze thickens to the colour of the far land's air
  if ( d.y < 0.0 ) col = mix( uHorizon, uHorizon * vec3( 0.86, 0.88, 0.84 ), smoothstep( 0.0, -0.25, d.y ) );
  float sd = max( dot( d, uSun ), 0.0 );
  col += uGlow * ( pow( sd, 6.0 ) * 0.35 + pow( sd, 60.0 ) * 0.5 ) ;
  col += vec3( 1.0, 0.95, 0.85 ) * smoothstep( 0.9994, 0.99975, sd ) * 6.0; // the sun's disc
  // clouds: soft fair-weather heaps drifting, thinning toward the horizon
  if ( d.y > 0.0 ) {
    vec2 uv = d.xz / ( d.y + 0.12 ) * 1.4 + vec2( uTime * 0.004, uTime * 0.0015 );
    float c = fbm( uv * 1.3 );
    c = smoothstep( 0.58, 0.88, c ) * smoothstep( 0.0, 0.2, d.y );
    float lit = 0.75 + 0.35 * pow( sd, 2.0 );
    vec3 cc = mix( vec3( 0.86, 0.85, 0.84 ), vec3( 1.06, 1.0, 0.92 ), lit - 0.6 );
    col = mix( col, cc, c * 0.75 );
  }
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeSky(scene, renderer, q) {
  const uniforms = {
    uSun: { value: SUN_DIR.clone() },
    uZenith: { value: new THREE.Color(0x4a7cc0) },
    uHorizon: { value: HAZE.clone().multiplyScalar(1.02) },
    uGlow: { value: new THREE.Color(1.0, 0.82, 0.6) },
    uTime: { value: 0 },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(4000, 48, 24),
    new THREE.ShaderMaterial({ uniforms, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false }),
  );
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  scene.add(dome);

  scene.fog = new THREE.FogExp2(HAZE.getHex(), 0.0024);

  const sun = new THREE.DirectionalLight(SUN_COLOR, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(q.shadow, q.shadow);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const r = q.shadowRange;
  Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 260 });
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbcd2ec, 0x6a6a48, 0.9);
  scene.add(hemi);

  // environment for reflections: the dome alone, rendered once
  const envScene = new THREE.Scene();
  envScene.add(dome.clone());
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(envScene, 0.02, 1, 5000).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  /** Keep the shadow box on the player (snapped to texels, so shadows do not shimmer). */
  const follow = (p) => {
    const cam = sun.shadow.camera, texel = (2 * r) / q.shadow;
    const fx = Math.round(p.x / texel) * texel, fz = Math.round(p.z / texel) * texel;
    sun.target.position.set(fx, p.y, fz);
    sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 120);
    cam.updateProjectionMatrix();
  };
  return { dome, sun, hemi, uniforms, follow, env };
}
