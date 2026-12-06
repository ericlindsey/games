# Drift: plan

## Goal

Find out, by flying it, how much drag a space shooter wants. Every game we know
adds some "air resistance" though real space has none. Is that for the
dogfight (fights stay close, aim is predictable), for the controls (you stop
when you let go, velocity follows the nose), or just habit? Separate the
pieces and feel each one, on a phone first.

## v0.4 (this version)

0.4.2: **everything stays tracked.** Ring arrows were shown only below 60%
shields (by design since 0.2), the gate's only once open, and sleeping guards
had no arrow (and no box beyond 1.5 km). Now every ring, the gate and every
awake drone has a marker or an edge arrow at all times: ring arrows are faint
with full shields, bright and bigger when you need one, very faint while
recharging; the gate is grey until the sector is clear, then green. Sleeping
guards are the exception, on purpose: think of them as docked to the target
they guard, so they don't show on the scope (no box, no arrow, can't be the
selected target) until they wake.

0.4.1: **edge arrows by kind.** The arrow to where you're going looked like the
ring and gate arrows. It is now an open chevron with the ⊕ prograde symbol
beside it; ring arrows carry a +, gate arrows a small circle. Arrows also stay
below the readouts along the top of the screen instead of landing on them.


- **Markers sized by distance**, so the nearest thing stands out: HUD boxes,
  diamonds, ring and gate circles never shrink below a minimum that scales
  with distance (1× at 300 m, ~1.8× at 100 m, 0.5× at 900 m, 0.3× beyond
  2 km); edge arrows scale the same way but stop shrinking at 0.5×.
- **Healing rings spread out**: still one near the gate and one on the way to
  each relay or depot, placed anywhere from a third to most of the way there and
  up to 400 m off the line, plus one out on a flank; every pair at least 500 m
  apart (it was as close as 190 m).
- The centre message wraps to the screen width ("Sector clear: fly back out
  through the gate" ran off a phone in portrait), growing upward off the crosshair.

## v0.3

Tweaks from the first play of 0.2:

- **Bolt range** is a setting (default 900 m; it was an unstated 1500 m, but
  past ~600 m a drone moves out of the way before a bolt arrives). The target
  box is **red only when the target is in reach**, yellow otherwise; other
  drones are a paler yellow (was too dim). Aim assist only acts in reach.
- **Rocks are seen farther, by size**: each rock wraps in its own cube, 110
  radii across (at least 1900 m), so big rocks appear 1.5–3.6 km out and every
  rock grows in from nothing at an angular size of about 1.3° or less, instead
  of popping in at 950 m. The cost: big rocks are spread through a much bigger
  volume, so fewer are close. There are more of them (80 on medium, was 26) to
  make up some of that; whether the near field now feels too empty is open.
- **Throttle grab area**: an invisible zone round the lever, reaching past both
  ends, takes the touch; grabbing near the knob drags it relatively (no jump),
  so it's easy to catch at 100%. Touching elsewhere in the zone jumps there.
- **COAST** button (key C): throttle to zero, thrusters off, you drift. BRAKE
  still burns against your velocity.
- **Drones**: guards wake at 1000 m (was 650), give up beyond 2.6 km. When a
  drone starts an attack it swings wide, approaching on a curve from a random
  side for 4–8 s; in a fight it jinks sideways, harder while you point at it.

## v0.2

- **Sectors** instead of endless waves. Each starts at a gate; the player must
  destroy every stationary target and drone, then fly back out through the gate
  (it turns green) to jump to the next. Dying restarts the sector from the gate,
  as it was (even if it was already clear), with the score it started with.
- **Stationary targets** of three sizes: buoy (4 hits), relay (12), depot (30,
  with a spinning habitat ring you can fly through). Sector 1 has a relay and two
  buoys; later sectors add depots, relays and buoys, spread 250–2000 m in.
  Fixed in the world, they show your real motion: at Newtonian speeds you see
  them go by and fall behind, which the rocks (wrapping) and drones (matching
  your velocity) didn't.
- **Guards**: relays have 2, depots 3. They patrol their target and only chase
  when you come within 650 m, or shoot it or them; they give up beyond 2.2 km
  (1000 m and 2.6 km since 0.3).
  **Hunters** (sector − 1, up to 4) chase from the start. "Most drones in a
  sector" caps the total (default 10).
- **Healing rings** (green): fly through for full shields; each then takes 20 s
  to recharge. One near the gate, one on the way to each relay or depot
  (and one on a flank since 0.4).
  Passive shield regeneration is now off by default (a slider, 0–20/s).
- HUD: blue diamond brackets and edge arrows for targets with health bars, ring
  markers (edge arrows when shields are under 60%), the gate (arrow when open),
  an objective line; dormant guards are dimmed and get no edge arrows (since
  0.4.2 rings and the gate always have arrows; sleeping guards have no marker
  at all until they wake).
- `tools/bot.mjs`: a bot pilot that plays sectors in simulated time.

## v0.1

- First-person flight among an endless asteroid field, a nebula sky and a ringed
  gas giant. Drones attack in waves of 2, 3, … up to a settable maximum.
- Flight model settings: drag along the nose, drag sideways, drag law (linear or
  quadratic), thrust, speed cap, turn rate, turn inertia. Presets: Newtonian,
  Speed cap, Assisted (no forward drag, sideways drift cancelled), Arcade
  (default: 0.8/s both ways), Winged (low forward, high sideways, quadratic),
  Heavy. The panel shows top speed, time to reach it, and coast half-lives.
- Weapons settings: bolts inherit ship velocity (on/off), bolt speed, fire rate,
  aim assist cone.
- Drones fly the same model as you (or a fixed arcade model), with settable
  thrust; they can be told not to shoot.
- HUD: velocity marker (⊕, and an edge arrow when it's off screen) and
  retrograde (⊗), lead marker, slip angle (nose vs velocity), thrust, drone
  brackets and edge arrows, shields; session stats (kills, deaths, accuracy,
  time) reset whenever a flight setting changes, so they compare models.
- Touch: floating steer stick, throttle lever that holds, FIRE, BRAKE. Desktop:
  mouse flight (pointer lock, virtual stick that eases back to centre), WASD,
  R/F, Q/E, Space, X/Shift. Gamepad (standard mapping).

## First observations

A crude bot pilot (turn toward the target, fire when the lead marker is near
the crosshair, half throttle) over 90 simulated seconds: with Arcade drag it
killed 8 drones and took 54 damage; Newtonian, it hit once in 700 shots and
took 276. With no drag, naive pursuit overshoots and circles; aim depends on a
velocity you can't see without the markers. That's the hypothesis to test by
hand.

## Ideas / next

- A stats log across runs: kills per minute, accuracy, damage taken per flight
  model, kept in localStorage, shown as a small table in the panel, to compare
  models by numbers as well as feel.
- Flight assist as a mode rather than a drag: thrusters automatically null
  velocity not commanded by the stick (Elite-style FA on/off), with a toggle
  button on screen.
- Boost (short high-thrust burst) and a strafe stick for touch (second thumb
  region?), to see whether lateral moves matter on a phone.
- A sector timer and best times per flight model: the gate run back is where
  drag matters most (stopping, turning round).
- Drones with different flight models from each other (a fast Newtonian
  interceptor among arcade drones).
- Target practice mode: no return fire, moving targets on set paths, a timer.
- Rotational inertia that is real (angular momentum, torque) rather than a lag
  on the wanted rate.
- Cockpit frame or ship nose for a stronger sense of first person.

## Open questions

- Dying in a cleared sector on the way to the gate restarts it. Harsh? Could
  instead respawn at the gate with the sector kept clear.
- Should the gate also need flying *out* in a particular direction? Now either
  direction counts once the sector is clear.
- Is the default (Arcade, 0.8/s) a good baseline, or should the default be
  something less floaty / more Newtonian?
- Touch layout: is the throttle lever better than a hold-to-thrust button?
  Should steering be a fixed stick instead of floating?
- Should bolts inherit velocity by default? Physically yes; many games don't.
