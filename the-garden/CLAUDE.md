# The Garden

A small, quiet gardening game in Three.js. Éowyn, after the war, at peace in
Ithilien: a walled garden on a terrace of the hills, gone wild round a pool of
broken marble. She clears the overgrowth, gathers plants and seed from the woods,
meadows and stream banks round about, and plants them where she likes. As the
garden grows, friends send gifts of plants that cannot be found in the woods.

**Read `PLAN.md` first** for what exists, what is rough and what comes next.

## Design pillars

1. **Calm.** No danger, no timers that punish, nothing to lose. Growth is slow
   enough to come back to, quick enough to see in a sitting.
2. **Real plants.** Every plant is generated in code and should read as its
   species close up: leaf shape, habit, flower. Spend effort there first.
3. **A small place, rich.** The walkable land is an ellipse about 250 by 230 m
   round the garden; beyond it a painted backdrop (the vale of the Anduin, the
   White Mountains, the Ephel Dúath). Variety comes from habitats, not distance.
4. **Faithful to the books' Ithilien** (the herbs and trees named there), with
   all text our own.

## Tech rules

- Three.js 0.170 vendored in `vendor/`, ES modules, no build step, no other
  dependencies. Everything (geometry, textures, the backdrop) is made in code.
- **Deterministic world**: placement comes from `SEED` and position through the
  seeded RNG in `util/noise.js`. Never `Math.random()` in world generation. Wild
  plants carry a stable index `i`; the save names them by it, so **the wild
  placement must not change** once released without a save migration.
- Files marked pure (below) import neither Three.js nor the DOM, so they run in
  Node tests.
- Every module is in `index.html`'s import map with `?v=<VERSION>`, as is the
  stylesheet. **Bump `VERSION` (config.js) and every `?v=` together** on release;
  the unit test fails if a module is missing or out of step.
- One save key, versioned (`systems/save.js` is the only code that touches
  `localStorage`); a bad save falls back to a new garden. Any change to the save's
  shape needs `SAVE_VERSION` bumped and a step in `migrate()`.
- Coordinates: 1 unit = 1 m, +X east, +Z south, Y up. The pool is at the origin.
  Yaw: forward = (sin yaw, cos yaw).

## Code layout

```
index.html, css/style.css, manifest.json, icon.svg
src/
  main.js            boot, the garden kept in step with the state, actions, planting, gifts, the loop
  gallery.js         ?gallery: every species side by side; ?gallery=<id> its stages; ?gallery=trees
  config.js          VERSION, SEED, player, basket, quality levels, time (pure)
  data/species.js    every plant: name, kind, form, habitats, growth time, size, what can be taken, note, look (pure)
  data/gifts.js      the gifts, when they come, their letters (pure)
  world/layout.js    WHERE THINGS ARE: pool, court, walls, gate, nursery, streams, paths, landmarks, bounds (pure)
  world/terrain.js   heightAt(x, z), the stream beds (never rising downstream), the hollow pool (pure)
  world/wild.js      habitats, the wild plants (stable indices), far trees, the overgrowth, survivors (pure)
  world/sky.js       sky dome, sun, fog, environment map
  world/backdrop.js  the painted panorama on a ring beyond the fog
  world/ground.js    ground grid coloured by habitat; a hole where the pool is sunk
  world/surface.js   generated textures: ground grain, marble, limestone
  world/nursery.js   the nursery bed outside the gate: turned earth in a stone kerb
  world/ruins.js     pool, coping, paving, walls, balustrade, steps, gate posts, columns, urns, runnel;
                     solids (boxes she cannot pass) and the paving's height
  world/water.js     the pool (duckweed cleared by uClear), streams, the hollow pool
  plants/atlas.js    the painted leaf/flower atlas (8x8 cells), bark array texture
  plants/builder.js  Builder: tubes, leaf strips, cards, ambient occlusion, crown normals
  plants/flowers.js  flower heads and buds
  plants/forms.js    the growth forms (rosette, herb, bulb, ..., shrub, tree, conifer)
  plants/library.js  geometry per species|variant|stage|wild, cached; merging placed plants
  plants/materials.js leaf and bark materials (wind, translucency) and their shadow twins
  plants/field.js    PlantLayer: plants merged cell by cell, built near, impostors far
  plants/impostors.js photographs of each tree and shrub kind from 8 sides, drawn as cards far off
  plants/icons.js    little pictures of each plant for the basket, herbal and letters (drawn on demand)
  systems/growth.js  stages, growth over time, weeds (pure)
  systems/garden.js  the rules on the saved state: plants, wild, weeds, pool, basket, herbal, worth (pure)
  systems/save.js    localStorage: the save and the preferences
  entities/figure.js Éowyn: built in code, walk, kneel, pull and reach poses
  entities/player.js movement, tap-to-go, collision (Collider), the camera rig
  input/input.js     keyboard, mouse, touch -> one input state
  ui/hud.js          prompt, basket, notices, letter, herbal, menu (HTML over the canvas)
tests/unit.test.js   pure logic (node --test)
tests/smoke.mjs      the game in headless Chromium: loads, plays, no console errors
tools/shoot.mjs      screenshots of views: node tools/shoot.mjs "query|code" ...
```

## How plants are drawn

- A species' look is `p` in species.js, read by its form in forms.js. Forms
  build into a `Builder` with two groups: `wood` (bark array texture, layer per
  vertex) and `leaf` (the atlas, alpha-tested, double-sided). Every vertex carries
  `wind` (sway, flutter, bark layer).
- Geometry is cached per species, variant, stage (0-5) and wild/garden. The
  wild uses variants 0-3; her plants each take one of 16 (the basket's variant
  plus four times a hash of the plant's number), so no two look the same.
  Garden trees are scaled to `SAPLING_CAP` (they stay young).
- Her plants are grown fuller than the wild: the Builder's `leafK` (leaf
  blades), `flowerK` (whole flowers, applied by the wrapper round `FLOWER` in
  flowers.js) and `dense` (multiplies the forms' leaf and shoot counts) are set
  in `buildPlant` (library.js). Wild herbs and shrubs get a little of the size;
  wild trees none (their impostors and cost depend on them).
- Plants not drawn far off as impostors are each stretched a few per cent in
  height by where they stand (`stretch` in field.js), so drifts of one kind vary.
- Icons (`plants/icons.js`): `iconHTML(id)` gives an `<img>`; a picture not yet
  made is queued and one is drawn a frame (`updateIcons` in the loop) with the
  game's renderer into a small sRGB target, read back and kept as a data URL.
  Herbs are framed by their top (the flowers), trees and shrubs whole.
- `PlantLayer` merges a cell's plants into one mesh per material. Cells within
  `near` are built (a few ms a frame), farther ones hidden; trees and shrubs
  beyond are drawn as impostor cards (`ImpostorSet`), one draw call each set.
- Check a species in the gallery (`?gallery=<id>`) before and after changing it.

## Game rules worth knowing

- Game time (`state.t`) runs while she plays; time away is credited at half
  rate up to 30 minutes (`TIME`).
- Weeds are `overgrowth()` items, cleared by pulls (`clear`); the old roses are
  pruned into `gardenRose` instead. Their state is stored by overgrowth index.
- A wild plant dug up is hidden for `REGROW` seconds; seed comes again after
  `RESEED`. Grown shrubs are too big to lift: seedlings (`young` in wild.js)
  stand round shrubs and trees, knee-high, and are what she digs. They are
  indexed from `YOUNG_BASE`, after every other wild plant, with their own random
  stream, so adding them moved nothing. New wild plants must be added the same way.
- The growth forms keep a least size at their first stages, so young shrubs and
  trees (hers and the seedlings) are scaled to the height their growth implies,
  measured from the built geometry (`plantHeight`, `youngScale` in main.js).
- Quality: a load marks itself in the preferences (`booting`) and clears the
  mark once it has run 12 s; a mark left over means the last load died (a phone
  out of memory), so the next steps down a quality. `?quality=` in the URL is
  saved as the choice, and the title links to the other levels.
- She may plant within the walls, in the nursery bed, or out in the land round
  about; not on paving (gaps are fine), paths, water or steep ground, not in the
  pool (except water plants, which must be), not in the runnel, not crowding
  another plant, a weed or a wild plant (`canPlant` in main.js).
- The nursery bed (`NURSERY` in layout.js, drawn by world/nursery.js) lies just
  outside the east gate, as overflow for the basket: plants there are held at
  `NURSERY_CAP` growth (or what they came in at, if more), sit close together,
  count nothing to the garden's worth, and can all be dug up again, trees too.
  Wild plants inside it are not drawn (their indices are untouched).
- Gifts come in order as the garden's `worth` passes each threshold (the water
  lily when the pool is clear), with a letter, straight into the basket.
- All text is our own: notes, letters, notices. Voice: plain, warm, unhurried.

## Running and checking

```
python3 -m http.server 8000       # in this folder; open http://localhost:8000
node --test tests/unit.test.js
node tests/smoke.mjs [shots-dir]  # headless Chromium, software rendering: slow
node tools/shoot.mjs "autostart&fresh|garden.look(16,7,12,0,0,0)"
```

URL flags: `?autostart` skips the title, `?fresh` starts a new garden without
touching the save, `?quality=low|medium|high`, `?gallery[=id|trees]` (add
`&garden` to see plants as she grows them).
In the console `garden.teleport(x, z, yaw)`, `garden.look(x, y, z, tx, ty, tz)`
(no arguments gives the camera back), `garden.target()`, `garden.act(0|1)`,
`garden.advance(secs)`, `garden.state()`, `garden.info()` (draw calls, triangles).

Software rendering under Playwright draws a frame in seconds, not
milliseconds: it proves the game works, not how fast. Say so rather than
claiming a frame rate.
