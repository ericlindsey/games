# Ring Station

A first-person simulator of a spinning ring station in a low orbit round the
Moon, for choosing the station's dimensions by standing inside it. Sliders set
the ring's diameter, axial width, floor gravity and deck height, the window
glazing, the spin axis's orientation, the position in orbit and the Moon's
angular size; the view, the sunlight through the windows and the numbers
(rpm, rim speed, Coriolis, gradient, orbit) follow. You can jump (and feel the
Coriolis drift), ride a glass lift up a spoke to the nearly weightless hub,
float across it and ride another lift down.

**Read `PLAN.md` first** for what exists, what is rough, and the open questions.

## The physics it keeps true

- **Spin** is set by floor gravity and radius: ω = √(g/R). Nothing else changes it.
- **Orbit**: the Moon's angular diameter α fixes the orbital radius
  d = R_moon / sin(α/2) (90° gives about 720 km up, a 3 h 02 min orbit).
- **Sun–Moon–Earth geometry**: the orbit lies in the plane perpendicular to the
  Sun, and the Earth lies along that plane too, so from anywhere in the orbit the
  Moon is seen exactly half lit, the Earth is half lit, and the station is never
  eclipsed. The orbit slider moves the station round that circle (and so moves
  the Earth relative to the Moon in the sky; near 270° the Earth is behind the Moon).
- **Attitude** is fixed in inertial space (a spinning station is a gyroscope).
  "Tilt" is the angle between the spin axis and the Sun; "roll" swings the axis
  round the Sun line. As the station orbits, the Moon moves across its sky.
- **Time rate** scales spin and orbit together, so they stay consistent. At high
  rates the spin strobes; pause (0) to study a moment.
- **The walker** (`src/motion.js`) lives in the rotating frame. Walking on a
  surface is kinematic; everything off a surface is real: a flight step is
  solved exactly (a straight line in the inertial frame, turned back by −ωh),
  so centrifugal and Coriolis effects are never approximated. A standing jump
  at 1 g rises 0.5 m and lands 4.5 cm spinward; on small rings or at low g the
  drift is metres. The legs push at 2.25 g over 0.4 m, so take-off speed is
  √(2·0.4·(2.25 g − g_felt)): jumps scale with the gravity you feel, which
  includes running spin- or antispinward ((ωr + v)²/r). Player physics runs
  at the real spin rate in real time (the time-rate slider is for the sky).
- **Lifts**: two square glass shafts per spoke, deck to hub, at z = ±`carZ`
  (25 m, so 50 m apart; on narrower rings 1.5 m in from the walls, and side
  by side on the narrowest), one car in each (car 2k at −z, 2k + 1 at +z;
  named 1A, 1B, …). The two cars are a counterweighted pair: riding either sends both, one up and one down, so
  every spoke always has a car at the deck and one at the hub. Cars
  accelerate at 0.15 g to ~20 m/s (Shift, or Ride again while moving:
  express, 3× the acceleration, 4× the speed); the readout gives the felt
  gravity (ω²r plus the car's acceleration) and the sideways Coriolis push
  (2ωv, spinward going up). At the top a car rises into the hub until its
  floor is flush with the hub's wall (`carUp`; liftTravel = R − hubR). Its
  doors are at its two ends (±z, along the axis, |across| < `DOOR` in
  motion.js), at the deck and at the hub, so you walk straight out of either
  end and back in; its glass sides keep you out elsewhere. An empty shaft's
  opening in the hub is covered with glass you can walk across.
  The motion code, the meshes and the shader's `inShaft()` all place the
  shafts from `shaftHalf` and `carZ` (layout.js).
- **The hub** is small: 3% of the ring's radius (0.03 g at its wall at the
  defaults), but never so small that neighbouring cars' tops come within 3 m
  of each other (`hubMin` in layout.js), so small rings get a bigger, less
  weightless hub. Inside: a guide line with beacons down the axis, rails
  either side of each car's doors, chevrons on the wall pointing to the
  doors in the spoke's colour (each spoke has its own, also on the collar
  round its shafts and on the deck below), garden strips under grow lights between the spokes,
  and a ring of lamps and a docking target on each end cap. In
  flight your body keeps its orientation against the stars, so the hub turns
  round you. Jump / Push off goes when you let go of it: while
  you hold it on a near-weightless surface in the hub (never out in the ring,
  however low its gravity) an orange line and dot show where it would carry
  you (`predictPath`, the same code as the flight), so you can aim.
- **Camera**: a quaternion in the station frame (`qCam` in main.js), so
  floating past the axis never flips it. On a surface it turns with you round
  the ring and is rolled level with the surface's up, fast in firm gravity and
  slowly near zero g; in flight it is turned by −ω per second. That turn is
  kept (`viewDebt`) and eased back out after landing on firm ground, so a
  jump doesn't leave you facing the floor or the ceiling; near zero g it is
  forgotten.

## Rendering

- Two scenes. The station (metres, its own frame: spin axis +Z, floor is the
  cylinder r = R, ceiling r = R − deck, walls z = ±width/2) is drawn first and
  marks the stencil. The sky (kilometres, inertial frame rotated into the station
  frame) is drawn after, only where the stencil is clear: windows and open space.
- **Quality** (a slider; phones start at Medium): High and Medium draw both
  scenes into a half-float HDR target (High multisampled), then `post.js` adds
  bloom and tone-maps to the screen. Low draws straight to the screen, and
  materials tone-map themselves. Quality also sets the pixel-ratio cap, the
  Moon's finest crater octaves, moonlight visibility, the lamp pools and the
  foliage mesh detail (`QUALITY` define in the shaders).
- **Sunlight is ray-traced analytically in the station's fragment shader**
  (`src/stationShader.js`, `occl()`): each point tests a ray toward the Sun
  against the floor shell, ceiling (with its window grid and the shaft holes),
  side walls (with theirs), hub (with its end windows and shaft openings), the
  ribs, the nearest town's buildings (bent boxes, from uniform arrays: every town is
  the same), and the nearest tree crowns (ellipsoids read from a float data
  texture, two texels per tree). The glass lift shafts cast no shadow. No shadow maps, so window
  light is exact at any ring size. The same `ceilGlass()` / `sideGlass()`
  functions cut the window holes (by `discard`), so what you see through and
  what light comes through always agree. If you add structure that should cast
  shadows, add it to `occl()`; if you change the window pattern, change only
  those functions and `computeLayout()`. Small things (benches, lamps, shrubs,
  trunks) cast no ray-traced shadow; they get analytic ambient occlusion on the
  floor instead.
- **Towns**: round each spoke (±18% of the spoke spacing) the skylight and side
  windows close and the park gives way to a paved boulevard, a plaza at the
  lift, and blocks of shops and offices (`layoutBuildings` in layout.js, at
  most 16 per town, mirrored). Buildings are bent to the ring: each spans an
  arc of the floor between two radial end walls, with its roof the cylinder
  r = R − h, in the mesh, the walker's collisions (`buildingLocal`) and the
  shadow rays (`hitTown`) alike. Facades are procedural in the shader (kind 10):
  storeys, mullions, shop signs, and rooms seen through the windows by
  interior mapping (`room()`, inside `facade()`). The outer row backs onto the
  side walls, and from outside the hull its windows show in the wall's
  exterior (the same `facade()`; from inside the wall stays plain). Beside
  each plaza the side walls have one tall window, sill to head height and as
  long as the plaza (`byLifts()` in `sideGlass()`; the wall posts are left
  out there, in the mesh and in `occl()`). The trees, lamps, benches and
  shrubs keep out.
- **Wayfinding paint** on the deck (`wayfind()` in the shader), in each
  spoke's colour (`spokeCode()`, shared with the hub; hues step by the golden
  ratio so neighbours differ): two lines down the middle of the ring with
  chevrons every 12 m pointing to the nearest spoke, breaking halfway where
  the colour changes; at the spoke a ring where they meet, a lane with
  chevrons out to each lift's near door, a band round each shaft and a short
  run of chevrons at the far door.
- **Aliasing from afar**: bays are ~15 m and glazing bars ~5 m apart, and a
  bar is left out (as glass) where the pixel footprint (`gPx`) is over 2.5×
  its width, for the window holes and their shadows alike. Steel beams (kind
  6) far thinner than a pixel are discarded and each spoke is drawn instead as
  a 1-pixel line as bright as the share of the pixel the shaft covers
  (`spokeLines`, using `uPxAngle`).
- **Glass** (shafts and cars) is drawn in a third pass after the sky
  (`glassScene`): an additive sheen and sun glint, only where the stencil is
  clear (over sky), with no depth test. Over station surfaces glass is
  invisible, like the windows.
- **Textures** are generated at load by `src/textures.js` (about a second):
  512² tileable albedo+roughness and normal maps for grass, pavers, deck plate,
  wall and ceiling panels, hull, bark, wood, leaves and soil. Shells are sampled
  by arc length (`arcM`, which rounds to a whole number of tiles round the ring,
  so there is no seam) with explicit gradients (`textureGrad`); everything else
  is triplanar. Each station material binds up to four texture pairs (A–D);
  what each kind binds is listed at the top of `src/station.js`.
- Lighting: GGX specular and Lambert diffuse from the sun; wrapped moonlight;
  cabin light from above (a slider), light strips, lamp pools along the path,
  and a rough bounce term from sun on nearby glass; analytic AO in corners,
  under canopies, benches and lamps.
- **The Moon is real data** (`assets/moon/`, see its CREDITS.md): NASA SVS CGI
  Moon Kit colour (LROC) and elevation (LOLA), public domain, used at the
  owner's request; credit shows in the settings panel. Colour is scaled to the
  Moon's mean albedo (`MOON_MAP_MEAN` in `sky.js`); slopes come from the
  elevation map; shadows are marched over the elevation map toward the sun
  (`terrainShadow`, soft over the sun's disc), so the terminator is real
  terrain. Map lookups work in ground distances, not map coordinates: the
  pixel footprint and mip level come from kilometres, slopes from heights a
  step east/west/north/south on the sphere, and the u gradient is shrunk by
  cos(lat), so the equirectangular maps don't smear or pinch at the poles.
  Below the maps' resolution (~2.7 km colour, ~5.3 km elevation)
  procedural craters and roughness fade in as you zoom. Local +x is 0°, 0°
  (the near side, facing Earth); +y is north. The maps load after start-up;
  until then, or if they fail, the old procedural Moon (seas, craters, rays)
  stands in. `tools/moon_maps.py` rebuilds the files from the kit's TIFFs.
  The Moon uses a Lommel-Seeliger/Lambert mix so it looks flat-lit like the real one.
- The Earth is procedural (noise continents, clouds, ocean glint); no map.
- Brightness is physical in ratio: sunlight 3.0 (shader units), moonlight from
  albedo × the Moon's projected solid angle × the half-phase factor.
  ACES tone mapping and an exposure slider.

## Code layout

```
index.html          canvas, import map (every module versioned ?v=), HUD and panel markup
css/style.css
vendor/             three.module.min.js 0.170.0 (see vendor/VERSION)
src/
  main.js           boot, wiring, frame loop, window.station console handle
  params.js         slider definitions, ranges, defaults, URL-hash save/load (pure)
  physics.js        spin, orbit, moonlight, readout numbers (pure)
  motion.js         the walker and the lift cars in the rotating frame (pure)
  layout.js         computeLayout(): windows, ribs, hub, shafts, towns, lamps, trees (pure, seeded)
  station.js        meshes and materials: shells, ribs, hub, shafts, cars, glass, buildings, lamps, trees
  stationShader.js  station GLSL: window patterns, occl(), texturing, lighting, AO
  textures.js       procedural tileable textures (albedo+roughness, normal maps)
  post.js           HDR target, bloom, tone mapping to screen
  sky.js            Moon, Earth, Sun, stars (own scene and camera)
  controls.js       thumb joystick, drag-to-look, WASD
  ui.js             settings panel built from PARAMS, readout text
assets/moon/        real Moon maps (colour 2k/4k JPEG, elevation WebP) and their CREDITS.md
tests/unit.test.mjs node --test tests/unit.test.mjs
tools/shoot.mjs     screenshots of named views + console/shader error check
tools/moon_maps.py  rebuilds assets/moon from the NASA kit (needs numpy, pillow, tifffile)
```

When adding a module, add it to the import map in `index.html` and bump `v`
on every module there when releasing, so a cached old file never mixes in.

## Conventions

- Static and build-free; Three.js is the only dependency. Ask before adding one.
- Everything is generated in code except the Moon maps, which are NASA public
  domain data the owner asked for. Keep that the only exception unless asked.
- Parameters live in `PARAMS` only; the panel, the URL hash and the defaults all
  come from it. A parameter that changes geometry has `rebuild: true`; one that
  changes only layout uniforms (the glass sliders: window sizes) has
  `relayout: true`, which recomputes the layout without rebuilding meshes.
  Any other parameter is read every frame.
- Defaults are a 1 rpm, 1 g station (1,790 m across, 100 m wide, 20 m deck):
  the comfortable end of the spin range, with room for two rows of trees a side. Keep the unit test that checks this if you change them.
- Mobile is first class: every control must work by touch (left thumb walks,
  right thumb looks, panel slides in from the right). Keep geometry budgets:
  at most ~600 trees and ~1200 shrubs however big the ring (`layout.js`,
  `station.js`); bigger rings space them out.
- Walking: forward is the view projected onto the surface; right = forward ×
  up, with up the surface's up (−r̂ on the deck, in a car and on the hub wall).
- Input: Space (or the Jump / Push off button) jumps when released (hold to
  aim in the hub); E (or Ride) runs a lift,
  and pressed again while it moves toggles express; Shift runs, and makes a
  lift go express while held.

## How to verify a change

1. `node --test tests/unit.test.mjs` (physics and parameter round-trips).
2. `node tools/shoot.mjs --out <dir>` and look at every picture. It fails on any
   console error or shader compile error. Views: default (sun streaming in),
   moon, earth (zoomed), outside, big-ring, small-ring, town, lift (in a car
   at the deck), ride (half way up, the twin car passing), hub (in a car at
   the hub, holding Push off: the aim line), hub-out (on the hub wall beside
   a car standing in the hub), town-outside (a small ring from above),
   plaza-window (the tall window by the lifts), float (drifting across the hub),
   garden (the hub's garden strips). In this container's
   software WebGL a Moon-filled frame takes tens of seconds, so the whole run
   takes several minutes; that is the CPU renderer, not the game.
3. For input or layout changes, also check a phone viewport (Playwright
   `devices['iPhone 13']`) with the panel open and closed.

Console handle (`window.station`): `set(key, value)`, `aim('moon'|'earth'|'sun')`,
`spin` (get/set), `spinForHighest(target)`, `setMode('inside'|'outside')`,
`look(yawDeg, pitchDeg)` (relative to the local floor), `view` (the same, read back), `aimShown` (is the orange push-off line up),
`jump()`, `holdJump()` / `releaseJump()`,
`goTo('town'|'lift'|'ride'|'hub'|'float')`, `params`, `player` (the walker:
`e` eye position, `v` velocity, `surf`, `felt`, `lastJump`), `cars`, `layout`,
`frameMs`.
