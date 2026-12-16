# The Greening of Dagorlad: plan

## Goal

Two things at once:

1. **Show what WebAssembly is good for**, honestly, in something worth playing:
   the same simulation in JavaScript and in WebAssembly (scalar and SIMD), run
   side by side on the same world, with the cost of each year on screen and
   proof that they agree bit for bit.
2. **A calm, slow game** in the spirit of the Garden: the Ents, having given up
   on finding the Entwives, mend the poisoned battle plain north of the Gate.
   You do not plant every tree; you start things where they will take and let
   the centuries do the rest.

Why this game suits WebAssembly: the work is a branchy cellular simulation over
up to a million cells a year, with no garbage, integer state in flat arrays,
and a need for identical results everywhere (shareable worlds, replays). The
GPU only draws it.

## v0.1 (this version)

**The simulation** (sim.c / engine-js.js, one step = one year, 4 m cells):

- Per cell: wetness (marsh, brook, channels), moisture, humus, poison, ground
  cover, one plant (species, height, age, vigour), burn scar.
- Shade: mean canopy height over 7x7 cells (two separable passes; the SIMD
  build does them eight cells at a time by hand).
- Moisture from wetness, the year's rain (held better by humus and cover), and
  the shelter of trees, less what the plant and the cover drink.
- Cover spreads from neighbours up to what water, poison and shade allow.
- A plant grows by light (from its height against the shade, and its shade
  tolerance), water and vigour; is stressed by drought, poison and shade; dies
  at zero vigour or old age, and its wood becomes humus. Living things add humus
  and draw poison out; the forest floor heals under a canopy.
- Seed: each empty cell tries three spots (one near, two far) for a seeding
  parent within that species' reach, and takes if the site suits.
- Fire in dry years: lightning (stochastically rounded, so small worlds get
  their share), spreading in sweeps by fuel and dryness. Broom and pine burn
  hot; tall pine and oak live through it.
- Five species: broom (pioneer, poison-tolerant, feeds the soil), birch (wind
  seed, short-lived), pine (dry ground, burns), alder (wet ground), oak (slow,
  needs soil, shade-tolerant, outlives all). Succession emerges: broom, then
  pine and birch, then oak under them.
- The Ents: Ent-days of labour each year (scaled with the land's area, keeping
  up to three years' worth), a seed stock (from Fangorn at first, then from
  grown trees). Plant a disc of saplings, break slag (poison down by up to 70),
  dig a channel from wet ground. "Ents choose" runs `entsPlan`.
- Healed when living ground ≥ 75%, woodland ≥ 40%, poison ≤ 60 on average.
  The Ents' own plan gets there in about 600 years on 1 and 2 km (590-630,
  seeds 1-2), so a thoughtful player has something to beat.

**The page**: a dark, blasted plain under an ashen sky that clears as the
poison falls; mountains east and south with a gap where the Gate stood; slag
heaps, shell pits, the marsh and the brook; instanced trees drawn straight
from the simulation's image; three Ent figures (Treebeard, Quickbeam, and
Barkmantle, our own) who walk to each errand; layers for poison, water and
soil; a planting tint; Treebeard's remarks as things happen.

**The lab**: engine switch (live, carrying the world over; the fingerprint
does not change), ms a year and years a second, a chart of the last 120 years
coloured by engine, the world's fingerprint, and a race from the current state.

### Measured (Node 22, this 4-core cloud machine; engines interleaved year by year)

Forest grown for 150-200 years by the Ents' plan, then timed. ms a year:

| land | JavaScript | Wasm | Wasm SIMD |
|---|---|---|---|
| 1 km (65k cells) | 5.4 (worst 54) | 3.0 (1.8×) | 2.6 (2.1×) |
| 2 km (262k cells) | 20.5 (worst 72) | 12.3 (1.7×) | 10.7 (1.9×) |
| 4 km (1M cells) | 82.7 (worst 122) | 53.7 (1.5×) | 46.3 (1.8×) |

In headless Chromium (software rendering, but the worker's timing is real),
the lab's race on 1 km gave JavaScript 7.0, Wasm 3.3 and SIMD 2.8 ms.

What this shows, and what it does not:

- **About 2× from WebAssembly**, a bit less on the biggest land (memory traffic
  starts to matter). That is the honest size of the gain for branchy integer
  code that JavaScript's JIT already handles well; it is not 10×.
- **Steadiness**: JavaScript's worst year is 5-10× its median (JIT tiers,
  collection); WebAssembly's worst is close to its median.
- **SIMD adds 10-20%** so far, because only the shade blur, the hashes and the
  moisture and cover passes are vectorised; the per-plant work is branchy and
  scalar. See the next steps.
- **Identical results**: every state byte agrees between the three engines,
  checked by the tests each run.
- Not measured on a real GPU or a phone yet.

## Next steps

Toward a stronger WebAssembly showcase:

1. **Vectorise the plant pass.** Rewrite growth, stress and death branch-free
   over a row (selects instead of branches), with divisions replaced by
   reciprocal tables (the same tables in JS, so the engines still agree). This
   is where most of the time goes; it could move SIMD from ~1.2× to ~2× over
   scalar Wasm.
2. **Threads.** Split the rows across workers sharing one WebAssembly memory.
   This needs SharedArrayBuffer, so cross-origin isolation (COOP/COEP headers),
   which GitHub Pages cannot send. Options: a service worker that adds the
   headers (the coi-serviceworker approach), or keep threads for local play.
   Seeds read neighbours in place today; banded threads need that made
   order-independent (read last year's species, as cover already does).
3. **Share a world as text.** The world is the seed plus the action log (the
   worker keeps it); a short code could replay someone's plain exactly, on any
   device. A cross-browser check (Chromium, Firefox, WebKit through Playwright)
   would prove it.
4. **Bigger lands**: 2048 (4M cells) with the ground drawn from a lower-detail
   image far off.

For the game:

- **Tuning.** Birch dies out in the Ents' own plan (it prefers pine); oak only
  arrives after ~300 years. Is the goal right? Is 600 years a good par?
- **Ent labour** is a plain counter. Ents could instead be in places: each Ent
  works where he stands, travelling takes time, so where you send them matters.
- **Things to find**: the old gardens of the Entwives in the Brown Lands (soil
  that grows anything), a spring, a ruin. Remarks from Treebeard on each.
- **Huorns**: late in the game, Ent-tended groves that spread on their own.
- **Fire breaks** (Ents clear a line), and alder belts along channels as a
  defence.
- Phone layout: the bottom bar takes four rows in portrait.

## Open questions

- Should the race and the chart stay in the game's own UI, or move to a
  separate "lab" page so the game can be calmer?
- Cell size: 4 m gives one tree per cell and a million cells at 4 km. Larger
  trees overlap neighbours' shade but not their cells; is that a problem to
  the eye at the closest zoom?
