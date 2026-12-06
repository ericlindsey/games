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

## Status (0.1.4)

Built:
- 60 species generated in code: herbs, flowers, ferns, shrubs, trees, weeds and
  gifts, each at six growth stages and four variants; the gallery to look at
  them (`?gallery`, `?gallery=<id>`, `?gallery=trees`).
- The wild: about 160 trees, 1200 shrubs, 4200 herbs, placed by habitat in
  drifts, plus 3200 far trees beyond the edge; impostor cards for trees and
  shrubs beyond their near distance.
- Terrain, streams, the hollow pool, sky, fog, the painted backdrop, ground
  (far land fades to the vale's green haze, not the sky's, so the low country
  west of the terrace does not read as a pale sea).
- Grass: instanced clumps round her, by habitat, swaying in the wind.
- Sound, synthesised: wind and leaves with the gusts, water near the streams
  and the spout, birds singing in phrases.
- The ruins: pool and coping, paving with gaps, walls, balustrade, steps, gate
  posts, columns, urns, the runnel. Water with duckweed that clears.
- Éowyn (built in code, in a straw hat with her hair up and long leather
  gloves; walks, kneels, pulls, reaches), third-person camera,
  WASD/arrows, drag to look, wheel/pinch to zoom, click/tap to go or to tend,
  a touch thumb-stick.
- The rules: pulling weeds (in stages), pruning the old roses, clearing the
  pool, digging up wild plants and her own, gathering seed, the basket,
  planting inside the walls or out in the land round about, the nursery bed
  outside the east gate (plants wait there small), growth over game time and a little while away, the
  herbal, gifts with letters, save and load.

Known rough:
- Triangle counts are high for phones (shrubs are 5-28k triangles each at full
  growth); `low` quality cuts distances, not detail. Low runs smoothly on an
  iPhone 17; high crashed Safari there (out of memory) before 0.1.3 cut memory
  (no multisampled atlas, no CPU copies of built cells, byte normals: at high
  the JS heap went 588 -> 286 MB and ~400 MB of GPU buffers went). Whether high
  now fits on a phone is untested; a failed load steps down by itself.
- The larch still reads a little like rows of feathers; the fir like a fern.
- The vale in the backdrop is flat bands; the river is a thin line in it.
- Thyme, stonecrop and hyacinth are rare in the wild placement.
- Planted rotation and seed variants use simple hashes; fine for now.

Fixed in polish (worth knowing):
- 0.1.4, from the owner's second play: a nursery bed for when the basket is
  full and she is not ready to plant; planting outside the walls (a cypress by
  the avenue); pictures of each plant in the basket, herbal and letters in place
  of colour dots; the mantle drapes over her bent back (it lies on her back to
  the waist and falls from there, so bending cannot push through it); leaves and
  flowers larger and fuller on her plants (a little larger in the wild); each of
  her plants grown from its own seed (16 shapes a kind) and every near plant
  stretched a few per cent in height, so no two look alike.
- 0.1.3, from the owner's first play: the crash recovery above; the mantle
  draped outside her body (it clipped her back) and hanging under its own weight
  as she bends; the basket as one button with a short scrolling list (the chips
  grew over the action button); seedlings to dig instead of whole bushes (a
  "young olive" came up two metres tall).
- Impostor frames are placed with the render target's own viewport and
  scissor. Setting them on the renderer failed twice over: the shadow pass
  re-binds the target (resetting the viewport, so every shot filled the whole
  atlas) and the renderer scales them by pixel ratio.
- Trunks looked black in the gallery only because it is lit from behind; bark
  is lifted (2.2) and trunk occlusion is lighter.

## Next

1. Play-test feedback from the owner: pacing (growth times, gift thresholds,
   basket sizes), whether actions read clearly, touch controls.
2. Performance: lower-detail plant builds for `low`, a frame-time governor.
3. Plant polish: larch and fir form; more flower detail.
4. Small pleasures: butterflies and bees at flowers, watering in dry spells,
   seasons (blossom in spring, berries in autumn), visitors (Faramir now and then).

## Open questions

- Should trees grown from seed ever grow tall within a session? (Now capped young.)
- Should wild plants she digs leave a visible hole for a while?
- Does she need a way to move plants without carrying them (a "transplant" action)?
  (The nursery bed, 0.1.4, answers the basket filling up: plant there for now.)
