# games
A space to experiment with game design and programming.

- **[Rangers of Ithilien](rangers-of-ithilien/)** ([testing page](rangers-of-ithilien/debug.html)): an open-world Three.js game. Explore Ithilien after the War of the Ring as one of Faramir's rangers: take tasks at Henneth Annûn, clear the enemy's camps with sword and bow, and watch the land mend.

- **[Ring Station](station/)**: a first-person simulator of a spinning ring station orbiting low over the Moon. Sliders set the diameter, width, gravity, windows and orientation; sunlight through the windows sweeps round as the ring turns.

- **[Drift](drift/)**: a first-person space dogfight for testing flight models. Drag along the nose and sideways, thrust, speed cap and turn inertia are sliders, with presets from Newtonian to Winged; works by touch in portrait or landscape.

Each game is a static folder with no build step. To play locally:

```
cd rangers-of-ithilien
python3 -m http.server 8000   # then open http://localhost:8000
```
