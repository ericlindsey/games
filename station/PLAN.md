# Ring Station: plan

## Goal

Help decide a ring station's dimensions by standing inside it: what the
curvature, the spin, the windows and the light feel like at a given size and
gravity, in orbit low over the Moon (default: the Moon 90° across, half lit,
with the Earth half lit too).

## v0.4.5 (this version)

- Wayfinding paint on the deck in each spoke's colour, matching the hub: two
  lines down the middle of the ring with chevrons pointing to the nearest
  spoke's lifts, changing colour halfway between spokes; at the spoke, lanes
  with chevrons out to each lift's door and a band round each shaft.
- Spoke colours now step round the colour wheel by the golden ratio, so
  neighbouring spokes never look alike (they were nearly the same hue on
  rings with many spokes).
- The hub's chevrons now point to the car doors (they pointed away).

## v0.4.4

- Lift doors turned 90°: they are at the car's two ends, along the axis, so
  you walk straight in at one end and out of the other, at the deck and in
  the hub.
- Glass over the empty shaft openings in the hub again, so you walk across
  them (instead of a rail round them).
- A minimum hub size, so the tops of neighbouring cars standing in the hub
  stay at least 3 m apart (small rings get a bigger hub, with a little more
  gravity at its wall).
- Hub details: a guide line with beacons down the axis, rails by each car's
  doors, chevrons pointing to the doors in each spoke's own colour (also on
  the collar round its shafts), garden strips under grow lights between the
  spokes, and a lamp ring and docking target on each end cap.

## v0.4.3

- Push off (and Jump) goes when you let go: hold it in the hub to see the
  orange line and dot, aim with the view, release to fly.
- Lift cars rise into the hub until their floor is flush with its wall, so
  you walk out of them through their doors (and back in) instead of
  floating out of the roof. Empty shaft openings have a rail round them.
- From outside, the side walls of the towns show the offices behind them: the
  outer row of buildings' windows, in the hull's exterior only.
- Beside each lift plaza the side walls have one tall window filling the gap
  between the buildings, with no wall posts across it.

## v0.4.2

- The orange push-off line and its landing dot show only in the hub, never
  out in the ring, however low its gravity.
- Buildings follow the ring's curve: their long walls and roofs bend with the
  floor (walls stand on it end to end; roofs are level to walk on), and the
  shadow rays and collisions use the same bent shape.
- A spoke's two lifts are now separate shafts about 50 m apart along the axis
  (near the walls on narrower rings, side by side on the narrowest), still a
  counterweighted pair.

## v0.4.1

- **The view comes back after a jump.** In flight the view holds still against
  the stars, so the floor tips under you; once you land on firm ground it eases
  back (over about half a second) to the angle along the ring you had before
  the jump. Near zero g (the hub) you keep the view you have.
- **Two cars per lift, a counterweighted pair**: side by side in a wider shaft,
  one rising while the other comes down, so there is always a car at the deck
  and one at the hub on every spoke. Lifts are named 1A, 1B, 2A, …
- Ride (E) while the car moves toggles express, so touch can go express too.
- `station.view` and `station.jump()` on the console handle.

## v0.4

- **Real motion in the rotating frame.** Jumps are flown exactly (a straight
  line in the inertial frame), so they drift with Coriolis: 4.5 cm spinward
  for a half-metre jump at the defaults, metres on small rings or at low g.
  Jump height follows the gravity you feel (0.5 m at 1 g, over 8 m at 0.1 g;
  running antispinward makes you lighter). The readout shows what you feel
  and the last jump's drift.
- **Glass lifts up every spoke** to a small hub (0.03 g at its wall). The
  ride shows felt gravity falling and the sideways Coriolis push (0.4 g
  spinward at 20 m/s on the way up); Shift for express. At the hub you leave
  by the car's open roof, float (the hub turns round you), push off with the
  orange line showing your path, and ride another lift down.
- **Towns round each lift**: offices and shops along a boulevard, a plaza at
  the lift, closed ceiling with light panels; the parks with the skylight
  lie between the towns. Lit rooms behind the windows (interior mapping),
  shop signs, building shadows and contact shading.
- **No moiré from outside**: ribs and window bays ~15 m apart, glazing bars
  ~5 m, bars dropped when sub-pixel; far spokes drawn as coverage-weighted
  lines instead of aliasing steel.
- Jump and Ride buttons for touch.

## v0.3.1

- No false shadow blotches at the Moon's limb (shadow march filtered
  consistently with the pixel's footprint).
- No pinch at the Moon's poles: map sampling by ground distance, slopes from
  steps on the sphere.

## v0.3

- The Moon is real: NASA's CGI Moon Kit colour (LROC) and elevation (LOLA),
  3.4 MB in all (4k colour only at High quality). Shadows are marched over the
  real terrain, so the terminator shows real craters and ranges; procedural
  craters fill in below the data's resolution when zoomed in.
- The orbit is polar (the orbit plane contains the Moon's axis): the default
  position, 330°, is over the north and far side; 90° is between Moon and
  Earth, over the near side.

## v0.2.1

- Default station spins at 1 rpm for 1 g: 1,790 m across, a 5.6 km ring,
  100 m wide with a 20 m deck (56 ha of floor, two rows of trees a side).
- The glass sliders take effect as you drag them (they used to wait for the
  next rebuild).

## v0.2

- Walking fixed (strafe was mirrored) and much faster: a walking-speed slider
  (1–200 m/s, default 10), Shift for 4×.
- Render quality slider (Low / Medium / High). Medium and High render in HDR
  with bloom; High adds MSAA, lamp light pools and finer foliage.
- Procedural textures with normal maps on every surface: pavers, lawn,
  deck plate, wall and ceiling panels, hull plating, bark, wood, leaves, soil.
- Station detail: steel ribs at every ceiling frame (they cast shadows), lamp
  posts with pools of light, benches, flower beds, a hedge of mixed shrubs.
- Trees in six species, each its own green (oak, poplar, pine, willow, lime, maple), varied in size
  and placed off-grid, crowns built from leafy clumps; up to three rows a side
  on wide decks. Their crowns cast ray-traced shadows.
- The Moon: rolling terrain, wrinkle ridges in the seas, up to seven crater
  octaves faded by zoom, flat floors, terraces and central peaks on big craters,
  crater shadows near the terminator, eight rayed young craters. Sun glint on
  the Earth's oceans.
- "← All games" link in the settings panel.

## v0.1

- Sliders: diameter (20 m – 4 km, log), width along the axis, floor gravity
  (0.05 – 1.5 g), deck height; ceiling and side-wall glass share; spin-axis tilt
  from the Sun and roll about the Sun line; position in orbit; Moon angular size;
  time rate (pause to 1000×), cabin lights, exposure, field of view.
- Design saved in the URL hash; "Copy link" shares it.
- Inside view at eye height (1.7 m), walking on the curved floor; outside view
  orbiting the station in its non-spinning frame, with a marker where you stand.
- Windows: a skylight running all the way round the middle of the ceiling (its
  width set by the glass slider) and a band of windows along both side walls.
- Exact, analytic sunlight and moonlight through the windows, including shadows
  of glazing bars, spokes, hub and tree crowns. The far side of the ring, the
  hub and the spokes are visible overhead through the skylight.
- Procedural Moon (seas biased to the Earth-facing side, five crater scales),
  procedural Earth, the Sun with glare, a random star field.
- Readouts: rpm and period with a rule-of-thumb comfort band, rim speed,
  eye-level gravity and the head-to-foot gradient, Coriolis while walking,
  floor area, orbit altitude/period/speed, where the Sun and Moon stand
  relative to your floor right now.
- "Look at Moon / Earth / Sun" buttons (point once; the ring keeps turning).

## Known rough edges

- Trunks, benches, lamps, shrubs and the walker cast no ray-traced shadows
  (benches, lamps and trunks darken the floor with ambient occlusion only).
- No light bounces except a single rough term from sunlight through nearby glass.
- The Moon is a broad light source but its light uses a single direction
  (the Moon's centre) for visibility, so moonlit patches have sharp edges.
- Buildings are solid boxes: you can't go inside, and their interiors are
  painted on the windows. Every town is the same layout (with its own colours).
- In a car the felt gravity can go negative near the hub as the car brakes;
  you are assumed to hold the rail rather than float up.
- Walking is kinematic (no friction limit), so you can walk at 200 m/s on a
  floor of 0.03 g. On the hub wall walking is capped at 1.5 m/s instead.
- At time rates above ~10× the spin strobes (it is drawn at the frame rate).
- The Moon's limb is a smooth sphere: mountains don't break its outline.
- Elevation is 5.3 km per texel: small craters' shadows come from procedural
  detail, not data.
- Leaves are solid clumps, not alpha-tested leaf cards, so crown edges are smooth.
- On very small rings (under ~30 m) the hub and the ceiling crowd each other.

## Open questions / ideas

- A torus (round cross-section) as an alternative to the flat-floored band?
- Mirrors and external sunshades, as on classic designs, to aim sunlight in?
- Throw or drop a ball and watch it curve (the flight code is ready for it).
- Enter the buildings; vary the towns; a docking port at the hub's axis.
- Solar arrays and radiators on the hub, docking at the axis.
- Displace the Moon's limb by the elevation map.
- Polar caps from real polar data (LOLA polar stereographic DEMs, LROC WAC
  polar mosaics), blended in above ~80° latitude, if the pole ever needs more
  than the global maps' ~5 km detail.
- Day/night cycle presets (orbit position that eclipses Earth, etc.).
