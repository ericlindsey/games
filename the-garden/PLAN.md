# The Garden: plan

## The idea

Éowyn's garden in Ithilien, in the years of peace. A small walled garden on a
terrace of the western slopes of Emyn Arnen, round a marble pool, long gone
wild. She clears it, gathers plants and seed in the country round about, and
plants it as she likes. As it grows, friends send gifts: plants not found in
these woods (athelas, evermind, the white rose of the Citadel, alfirin, a lily
from the Anduin, niphredil and elanor from Legolas's people, and Pippin's
pipe-weed).

Inspiration: the books' description of Ithilien in spring (resinous woods of
fir, cedar and cypress; tamarisk, terebinth, olive and bay; juniper and myrtle;
thyme in bushes and over stones; sages blue, red and pale green; marjoram and
parsley; saxifrage and stonecrop; primeroles and anemones in the filbert-brakes;
asphodel and lilies; deep grass beside pools; falling streams halting in cool
hollows). All text in the game is our own.

## The place (world/layout.js)

- The garden: 34 by 28 m, walled north, east and south (fallen to varying
  heights, a breach in the north wall), open west over a broken balustrade with
  steps down the bank. The gate is in the east wall; a gap in the south wall
  opens on an avenue of old cypresses.
- The pool: 10 by 5 m, sunk in a marble court, coping broken and slipped; fed
  by a runnel from a stream coming down out of the hills to the north-east;
  overflowing west, down the bank, to a hollow pool 55 m off.
- Round about, within an ellipse about 250 by 230 m: woods (fir, cedar,
  larch, holm oak) mostly north and east, filbert brakes and thickets, open
  meadow and glades south, dry stony slopes west, stream banks, outcrops.
  Landmark trees: a great cedar, an old olive in the garden, a stone pine, the
  cypresses at the gate, a holm oak, a silver fir.
- Beyond: a painted ring, beyond the fog: the vale of the Anduin far below in
  the west with the river shining, the White Mountains and the City's glint;
  wooded hills north and south; the Ephel Dúath far in the east.

## Status (0.1.0)

Built:
- 60 species generated in code: herbs, flowers, ferns, shrubs, trees, weeds and
  gifts, each at six growth stages and four variants; the gallery to look at
  them (`?gallery`, `?gallery=<id>`, `?gallery=trees`).
- The wild: about 160 trees, 1200 shrubs, 4200 herbs, placed by habitat in
  drifts, plus 3200 far trees beyond the edge; impostor cards for trees and
  shrubs beyond their near distance.
- Terrain, streams, the hollow pool, sky, fog, the painted backdrop, ground.
- The ruins: pool and coping, paving with gaps, walls, balustrade, steps, gate
  posts, columns, urns, the runnel. Water with duckweed that clears.
- Éowyn (built in code, walks, kneels, pulls, reaches), third-person camera,
  WASD/arrows, drag to look, wheel/pinch to zoom, click/tap to go or to tend,
  a touch thumb-stick.
- The rules: pulling weeds (in stages), pruning the old roses, clearing the
  pool, digging up wild plants and her own, gathering seed, the basket,
  planting where allowed, growth over game time and a little while away, the
  herbal, gifts with letters, save and load.

Known rough:
- Triangle counts are high for phones (shrubs are 5-28k triangles each at full
  growth); `low` quality cuts distances, not detail. Measure on a real phone.
- Bark colours lean orange on pines and red on cypress boughs; firs and larches
  read thin from afar. Cypress cards are too large.
- No grass blades yet; the ground relies on herbs and its colour.
- No sound yet.
- Thyme, stonecrop and hyacinth are rare in the wild placement.
- Planted rotation and seed variants use simple hashes; fine for now.

## Next

1. Play-test feedback from the owner: pacing (growth times, gift thresholds,
   basket sizes), whether actions read clearly, touch controls.
2. Grass blades near her, tinted by habitat; wind in them.
3. Sound: birds by habitat, wind in the trees, the runnel and the fall.
4. Performance: lower-detail plant builds for `low`, a frame-time governor.
5. Plant polish: bark tints, cypress, fir and larch fullness; more flower detail.
6. Small pleasures: butterflies and bees at flowers, watering in dry spells,
   seasons (blossom in spring, berries in autumn), visitors (Faramir now and then).

## Open questions

- Should trees grown from seed ever grow tall within a session? (Now capped young.)
- Should wild plants she digs leave a visible hole for a while?
- Does she need a way to move plants without carrying them (a "transplant" action)?
