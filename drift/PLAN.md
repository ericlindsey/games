# Drift: plan

## Goal

Find out, by flying it, how much drag a space shooter wants. Every game we know
adds some "air resistance" though real space has none. Is that for the
dogfight (fights stay close, aim is predictable), for the controls (you stop
when you let go, velocity follows the nose), or just habit? Separate the
pieces and feel each one, on a phone first.

## v0.1 (this version)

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
- Drones with different flight models from each other (a fast Newtonian
  interceptor among arcade drones).
- Target practice mode: no return fire, moving targets on set paths, a timer.
- Rotational inertia that is real (angular momentum, torque) rather than a lag
  on the wanted rate.
- Cockpit frame or ship nose for a stronger sense of first person.

## Open questions

- Is the default (Arcade, 0.8/s) a good baseline, or should the default be
  something less floaty / more Newtonian?
- Touch layout: is the throttle lever better than a hold-to-thrust button?
  Should steering be a fixed stick instead of floating?
- Should bolts inherit velocity by default? Physically yes; many games don't.
