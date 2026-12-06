# Drift

A first-person space dogfight built as a testbed for one design question: how
much drag ("air resistance") should a space ship have? Real space has none;
nearly every game adds some. The flight model's drag (along the nose and
sideways separately, linear or quadratic), thrust, speed cap, turn rate and
turn inertia are sliders, with presets from Newtonian to Winged. Drones fly
with the same model, so the fight changes with it.

Play is in **sectors**. You start just inside a gate. Each sector has
stationary targets (buoys, relays, depots) guarded by dormant drones that wake
when you come within 1000 m or disturb their target (asleep, they are "docked":
no HUD marker and not targetable), a few hunter drones from
sector 2 on, and green healing rings that recharge your shields when you fly
through them (then recharge themselves over 20 s). Destroy every target and
drone, then fly back out through the gate to jump to the next sector. Die and
the sector restarts from the gate, as it was, with the score it began with.

**Read `PLAN.md` first** for what exists, what is rough, and the open questions.

## The flight model (`src/flight.js`, pure, unit-tested)

- State `{ pos, vel, quat, angVel }`; body axes forward −z, right +x, up +y.
- Each step: thrust (forward full, any other direction ×0.6, brake = full thrust
  against velocity, never overshooting), then drag, then the speed cap, then move.
- Drag splits velocity into the part along the nose (`drag`) and the rest
  (`sideDrag`). Linear decays exactly (×e^(−k·dt)); quadratic uses k·|v|/100
  (so it equals linear at 100 m/s) applied implicitly. Both are stable at any dt.
- Turning: the stick sets wanted body rates; actual rates follow with time
  constant `turnLag` (rotational drag). There is no rotational momentum beyond that.
- Bolts fly `boltRange` (relative to the shooter) then vanish; the HUD box is
  red only for a target in reach, and aim assist only bends shots in reach.
- Bolts can inherit the shooter's velocity (`inherit`, on by default, as
  physics says); the lead marker and aim assist account for it.
- Shields don't regenerate by default (`shieldRegen` 0): the rings are how you heal.
- Drones thrust toward a wanted velocity with feed-forward against drag
  (`dragAccel`), so they fly any model; with `enemyDrag` off they use a fixed
  arcade model (drag 1/s).
- Panel numbers (top speed, time to 90 %, coast half-life) come from
  `topSpeed`, `timeTo90`, `coastHalfTime`. Keep them and the tests in step with
  any change to the integration.

## Rendering

- **Sky**: a nebula, dust lanes and ~30k faint stars are rendered once at load
  into a half-float cube map (512/1024/2048 a face by quality), used as the
  background and, through PMREM, as environment light. Drawn live, in a group
  that follows the camera (so at infinity): ~1400 bright stars (Points), a
  ringed gas giant (shader: bands, terminator, rim light, ring shadow on the
  planet and planet shadow on the rings) and the sun (sprites).
- **Asteroids**: generated rock shapes (displaced icosahedra with craters,
  smooth normals, vertex colours), instanced. Each rock lives in its own cube
  that wraps round the camera (110 radii across, at least 1900 m), so the field
  never ends and big rocks are seen from farther than small ones; each shrinks
  to nothing near its own wrap sphere (at ~1° or less) instead of popping.
  Collision radii are spheres.
- **Dust**: motes fixed in the world, wrapped round the camera in a 120 m cube,
  drawn as streaks along your velocity. With drag off this is the main cue to
  your motion; it can be turned off in the panel.
- **Bolts**: instanced camera-facing capsules (custom shader) stretched along
  their motion relative to the viewer, never thinner than ~3 px.
- **Particles**: one pooled Points object; each particle carries its source's
  velocity plus a spread that decays, so debris keeps the wreck's momentum.
- **Sector structures** (`src/level.js`): gate, healing rings and targets built
  from primitives, fixed in the world: the spatial reference the wrapping rocks
  and dust can't give. Layout is seeded by the sector number (`layoutFor`), so a
  restart rebuilds the same sector. The gate is at the origin with its axis +z,
  the sector lies toward −z, the player starts at `START`. Collision and bolt
  hits use world-space spheres and tori (a torus can be flown through); passing
  a ring or the gate is a segment crossing its disc. Rocks shrink to nothing
  near structures (`field.keepOut`), so none sits inside a station.
- ACES tone mapping; no post-processing (glows are additive sprites), to stay
  cheap on phones.

## Code layout

```
index.html          canvas, HUD canvas, touch controls, panel, start screen, import map (?v= on every module)
css/style.css
vendor/             three.module.min.js 0.170.0 (see vendor/VERSION)
src/
  main.js           boot, renderer, frame loop, settings wiring, window.drift handle
  params.js         every setting, presets, URL-hash save/load (pure)
  flight.js         the flight model and the panel's derived numbers (pure)
  game.js           player, sectors (start, clear, jump, restart), drones, bolts, hits, rocks, stats, lead/aim assist
  level.js          a sector: layout, gate, targets, healing rings, their meshes, colliders and crossing tests
  drones.js         drone mesh and AI (hunters, and guards that patrol a target until woken; curved approach, jinks)
  weapons.js        bolt pools and their shader
  asteroids.js      the wrapping rock field and its collision queries
  dust.js           speed streaks
  fx.js             particles: explosions, sparks, flashes
  sky.js            baked nebula cube map, bright stars, gas giant, sun, lights
  hud.js            2D-canvas HUD
  input.js          touch stick, throttle lever, buttons, mouse (pointer lock), keys, gamepad
  ui.js             settings panel built from PARAMS
  audio.js          synthesised sounds (WebAudio)
  noise.js          seeded RNG and Perlin noise (pure)
  textures.js       generated glow texture
tests/unit.test.mjs node --test tests/unit.test.mjs
tools/shoot.mjs     screenshots of named views + console/shader error check
tools/bot.mjs       a bot pilot plays in simulated time; prints progress (sectors, kills, deaths)
```

When adding a module, add it to the import map in `index.html` and bump `v`
on every module there (and the stylesheet) when releasing.

## Conventions

- Static and build-free; Three.js is the only dependency. Ask before adding one.
- Everything is generated in code: no image, model or sound files.
- Settings live in `PARAMS` only; the panel, URL hash and defaults come from it.
  `flight: true` marks settings that change how the fight plays: changing one
  resets the session stats, so the numbers on screen always belong to one model.
  `reload: true` (quality) reloads the page.
- Mobile first, both orientations. Touch: a floating stick anywhere on the open
  screen steers; the throttle lever on the right holds its setting (so the right
  thumb is free for FIRE); BRAKE above FIRE, COAST above that (both beside it on
  short screens). The lever's touch area (`#throttle-zone`) is wider and taller
  than the lever; a touch near the knob drags it relatively. Keep
  every new control reachable by touch, and check portrait and landscape.
- Quality (auto: medium on touch devices, high otherwise) sets pixel-ratio cap,
  sky cube size, rock count and tessellation, dust and particle counts.
- Pitch convention: stick up = nose up unless `invertPitch`.

## How to verify a change

1. `node --test tests/unit.test.mjs` (flight model, intercepts, params).
2. `node tools/shoot.mjs --out <dir>` and look at every picture. It fails on any
   console error or shader compile error. Views: start, default (three drones,
   frozen), newtonian (sliding sideways fast: dust streaks, velocity arrow),
   firing, drone-close, explosion, panel, relay, depot, ring, gate-open,
   overview (sector 4 from above the gate: ring spread, markers sized by
   distance), arrows (off-screen drones near and far), edge-kinds (velocity, ring and
   gate arrows all off screen: they must look different), edge-start (sector start,
   looking sideways: faint ring arrows, grey shut-gate arrow), and phone
   portrait/landscape/start/panel, plus phone-clear (the long sector-clear
   message wrapping) (iPhone 13). Software WebGL runs at a few frames a second, so time-based
   things are driven with `drift.hold()` and `drift.step()`.
3. For gameplay changes, `node tools/bot.mjs --seconds 120 --die-at 30` (and
   again with another preset via `--hash`): check sectors clear and jump, a death
   restarts the sector, and nothing throws. The bot is dumb: with no drag it
   rarely hits anything, which is a finding, not a bug.

Console handle (`window.drift`): `start()`, `set(key, value)`, `params`, `game`
(player, drones, level, stats, `startSector`, `spawnDrone`, `clearDrones`,
`killDrone`, `destroyTarget`), `sector(n)`, `view(from, at)` (place the player
at rest looking at a point; arrays), `input`
(`setThrottle`), `setPanel(open)`, `freeze(on)` (drones and waves stop),
`demo(n)` (n frozen drones in front), `hold(on)` (stop the clock, keep drawing),
`step(n, intent)` (n steps of 1/60 s with e.g. `{ fire: true, yaw: 0.3, tz: 1 }`),
`frameMs`.
