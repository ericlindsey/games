# The Greening of Dagorlad

A slow forest-restoration game and a testbed for WebAssembly. After the fall of
the Dark Tower, Treebeard and a few Ents cross the Great River to look for the
Entwives; not finding them, they set out to reclaim Dagorlad, the poisoned
battle plain north of the broken Gate. The player plants, breaks up slag and
digs channels; the years run in seconds; a cellular forest simulation (every
4 m cell of a 1, 2 or 4 km plain, up to a million cells) does the rest.

The simulation is written twice, in C compiled to WebAssembly (a scalar and a
SIMD build) and in JavaScript, and **the three must give the same world bit for
bit**. The lab panel switches engine while the world runs, charts each year's
cost, shows a fingerprint of the whole state, and races the engines.

**Read `PLAN.md` first** for what exists, what was measured, and open questions.

## The one exception to "build-free"

`sim/sim.c` is compiled by `sim/build.sh` (clang and wasm-ld with the wasm32
target, LLVM 15 or later: no Emscripten, no libc) into `sim/sim.wasm` and
`sim/sim-simd.wasm`, which are **committed**. Playing needs only a static server,
as for every game here. Changing `sim.c` needs the compiler; `sim/sim.stamp`
holds the source's hash and the unit test fails if the committed `.wasm` is stale.

## Code layout

```
index.html, css/style.css       page, HUD, lab, start card; import map with ?v= on every module
vendor/                         three.module.min.js 0.170.0 (see vendor/VERSION)
sim/                            pure: runs in the worker and in Node, never imports three.js or the DOM
  model.js      the state's fields, globals, species table, hash3, the Ents' actions (sow,
                cleanse, channel), entsPlan (the Ents choosing for themselves), stateHash,
                copyState, computeStats, summary, GOAL
  world.js      the starting land from a seed: marsh, brook, Brown Lands, heaps, pits, poison
  sim.c         one year, in C (scalar and SIMD paths)       -> sim.wasm, sim-simd.wasm
  engine-js.js  one year, in JavaScript: the same rules line for line
  engine-wasm.js wraps a compiled module so it looks like the JS engine (views into its memory)
  worker.js     the simulation thread: holds the live engine, steps years, applies actions,
                packs frames for the page, races the engines
  build.sh      compiles sim.c; writes sim.stamp
src/
  main.js       boot, scene, worker messages, tools, narration, frame loop, window.dag
  config.js     VERSION, quality levels, the sun, sky colours (pure)
  land.js       terrain mesh, the ground shader (paints the sim's state), sky dome, surrounding land
  trees.js      instanced trees read straight from the packed image (no per-tree JS)
  ents.js       the three Ent figures: walk to an errand, work, report back
  camera.js     map camera (pan, orbit, zoom, touch) and picking by ray-marching the heightfield
  ui.js         HUD: goals, the lab (engine switch, chart, fingerprint, race), tools, info, toasts
tests/unit.test.mjs   node --test tests/unit.test.mjs  (engines agree, actions, land, versions)
tests/smoke.mjs       the page in headless Chromium: plants, digs, switches engine, races
tools/bench.mjs       races the engines in Node on a grown forest
tools/shoot.mjs       screenshots of named views + console/shader error check
```

When adding a module to `src/`, add it to the import map. **Bump `VERSION`
(config.js), every `?v=` in index.html and the stylesheet's together** on
release; the unit test checks. The worker cannot use the import map, so it is
loaded as `sim/worker.js?v=VERSION` and imports everything dynamically with the
same `?v=`; sim modules therefore take their dependencies as arguments (the
model is passed in) rather than importing each other.

## Rules for the simulation (sim.c, engine-js.js)

- **Integers only.** Integer arithmetic is exact in both languages; floats are
  not safe to compare across them. Every division is of non-negative values (C
  truncation and JS `| 0` agree); every 32-bit multiply that can overflow uses
  `Math.imul` in JS and `u32` in C. Hashes use `hash3` (both files and model.js).
- **Change both files, the same way, in the same commit**, then run the unit
  test: it compares every state byte of all three engines over 120-160 years of
  planting, channels, fires and engine switches.
- **Randomness is a hash of position, year and seed** (never a running RNG),
  so the order cells are visited in does not matter. Seeds landing read their
  neighbours in place; fire spreads in sweeps with a scratch state.
- The SIMD build may be restructured for SIMD (precomputing a row's hashes,
  branch-free row passes, intrinsics in `shade_blur`) as long as the results are
  the same; the scalar build and the JS keep the plain form.
- Fields marked `state` in model.js `FIELDS`, the first 32 globals and the
  species table are the world; everything else is scratch rebuilt each year.
  `copyState` moves a world between engines (it must copy all three).
- The Ents' actions live once, in model.js, and write the live engine's arrays
  between years, so every engine sees the same change.
- Sizes must be multiples of 16 (the SIMD loops step 8 at a time).

## Rendering

- The worker sends two RGBA8 images per frame (at most ~30 a second):
  `view0` = species, height/12 cm, vigour, burn×4; `view1` = cover, blight,
  water, soil. The page uploads them as textures and returns the buffers.
- The ground shader colours the land from them (palette picked in sRGB and made
  linear), draws fake tree shadows by sampling heights toward the sun, the
  layers (poison, water, soil), the planting tint (green where the chosen tree
  will take, by the same test as the sim), the tool ring and the channel line.
- Trees: two instanced draws (broadleaf, conifer), one instance per cell of a
  window round the camera (`treeWindow` by quality); the vertex shader folds
  empty cells away. Beyond the window the ground shows the canopy colour.
  Crowns are capped at about a cell and a half across (one tree to a 4 m cell).
- three.js's ACES tone mapping multiplies by exposure/0.6 first; the exposure
  is 0.68 to keep the blasted plain dark.

## How to verify a change

1. `node --test tests/unit.test.mjs` (about 10 s). After any change to `sim.c`,
   run `sim/build.sh` first.
2. `node tests/smoke.mjs` (a few minutes in software WebGL).
3. `node tools/shoot.mjs --out <dir>` and look at every picture. Views: start,
   year0, overview, plant-tool (the planting tint), century and century-near
   (the Ents' own plan after 150 years), poison (the layer), race (the lab after
   a race), phone, phone-lab. URL flags: `autostart`, `size=256|512|1024`,
   `auto` (the Ents choose), `hold` (do not start the clock), `seed=`,
   `engine=js|wasm|simd`, `quality=low|medium|high`.
4. For a change to the rules or speed, `node tools/bench.mjs --size 512` (and
   1024): the engines must agree, and note the timings in PLAN.md.

Software WebGL draws a frame in a second or more: it proves the game works, not
how fast. Say so rather than claiming a frame rate. The engine timings in the
lab and the bench are real (the worker is not slowed by software rendering).

Console handle `window.dag`: `summary`, `hash`, `recent` ([engine, ms] per
year), `speed(yps)` (0 pauses, Infinity is flat out), `until(year)`,
`engine('js'|'wasm'|'simd')`, `race()` then `lastRace`, `auto(on)`, `tool(name)`,
`species(i)`, `mode(i)`, `tap(cx, cy)`, `hover(cx, cy)`, `look(x, z, dist, yaw,
pitch)`, `start(n)`, `state()` (a promise of the worker's summary, hash and
action log), `world`, `info()` (draw calls, triangles).
