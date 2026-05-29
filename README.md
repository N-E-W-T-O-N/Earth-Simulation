# If Earth Stopped — WebGPU Simulation

An interactive thought-experiment that visualises what happens when Earth's
rotation and/or revolution are halted (or kicked) for a few seconds. Built
with **Three.js** and the experimental **WebGPURenderer**, with a clean
**WebGL2 fallback** so it runs on every modern browser.

The simulation surfaces real SI-unit telemetry (angular velocity, tangential
velocity at the equator, rotational and orbital kinetic energy, atmospheric
shear), and exposes a four-tier GPU complexity slider so the user can match
the workload to their hardware.

---

## Quick start

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually `http://localhost:5173`).

Build for production:

```bash
npm run build
npm run preview
```

The build emits a static `dist/` you can deploy anywhere (Vercel, Netlify,
GitHub Pages, S3 + CloudFront).

---

## Controls

| Control            | What it does                                                                  |
| ------------------ | ----------------------------------------------------------------------------- |
| Stop rotation      | Decelerates the planet to ω = 0. Atmosphere + debris keep tangential v.       |
| Stop revolution    | Halts orbital velocity. Earth begins falling toward the Sun.                  |
| Stop both          | Both effects compound.                                                        |
| Momentum kick      | Instantaneous angular-velocity multiplier (factor configurable in the panel). |
| Reset              | Restore initial state.                                                        |
| GPU complexity     | Switch tier — rebuilds Earth + particle systems.                              |
| Decel time         | How many sim-seconds the stop takes to complete.                              |
| Momentum factor    | Multiplier applied to ω when you press *Momentum kick*.                       |
| Auto-rotate        | Whether Earth keeps spinning while idle.                                      |

Use the mouse to orbit, scroll to zoom.

---

## GPU complexity tiers

Every tier touches the same set of parameters at the same time, so changes
are predictable. Use the table to match the tier to your hardware.

| Tier   | Pixel ratio | Earth segments | Atmosphere particles | Debris | Atmosphere shader | Bloom | Stars  |
| ------ | ----------- | -------------- | -------------------- | ------ | ----------------- | ----- | ------ |
| Low    | 0.75×       | 64             | 4 000                | 200    | off               | off   | 2 000  |
| Medium | 1.0×        | 128            | 25 000               | 800    | on                | off   | 8 000  |
| High   | ≤1.5×       | 256            | 120 000              | 2 500  | on                | on    | 18 000 |
| Ultra  | full DPR    | 512            | 400 000              | 8 000  | on                | on    | 40 000 |

Tier swaps rebuild the Earth meshes and particle buffers; they don't reload
textures.

---

## Earth asset sourcing — tradeoffs

The simulation needs five Earth textures (day colour, normal, specular,
night lights, clouds) and one starfield. We picked the **three.js examples
CDN** as the default because:

| Source                                  | License           | Quality   | Size       | Pros                                       | Cons                                            |
| --------------------------------------- | ----------------- | --------- | ---------- | ------------------------------------------ | ----------------------------------------------- |
| **three.js examples** *(default)*       | BSD-friendly      | 2 048 px  | ~1.5 MB    | CDN-hosted, fast cold load, no attribution | Lower resolution; not strictly photorealistic   |
| NASA Visible Earth (Blue Marble)        | Public domain     | up to 21K | 4–60 MB    | Photorealistic, highest fidelity available | Bandwidth-heavy; you self-host                  |
| Solar System Scope                      | CC-BY-4.0         | 8K        | 6–12 MB    | Stylised but very pretty                   | Requires attribution screen                     |
| Procedural (heightmap + displacement)   | n/a               | n/a       | shader-only | Most "3D"; nice for closeups              | GPU-heavy; mismatches familiar Earth appearance |

To switch to NASA Blue Marble, drop the JPEGs in `public/textures/nasa/` and
edit the URLs in `src/config.js → TEXTURES`. The renderer code makes no
assumption about the source.

If you want a **proper 3D mesh scan** (with elevation) rather than a
displaced sphere, you can swap the ground sphere for the
[`KhronosGroup/glTF-Sample-Models/Earth`](https://github.com/KhronosGroup/glTF-Sample-Assets)
GLB and point a `GLTFLoader` at it. The current shape of the code keeps that
trivial — replace the ground mesh creation in `src/modules/earth.js`.

---

## Project layout

```
.
├── index.html              # Boot UI, HUD scaffolding, canvas
├── vite.config.js
├── package.json
├── src/
│   ├── main.js             # Orchestrator + RAF loop
│   ├── renderer.js         # WebGPU init w/ WebGL2 fallback
│   ├── scene.js            # Scene, camera, lights, OrbitControls
│   ├── config.js           # Constants, tier presets, texture URLs
│   ├── styles.css
│   └── modules/
│       ├── earth.js        # Ground / clouds / atmosphere shader shell
│       ├── sun.js          # Sun sphere + halo
│       ├── stars.js        # Starfield Points
│       ├── particles.js    # Atmosphere & debris particle systems
│       ├── physics.js      # Scenario state machine, telemetry
│       └── ui.js           # HUD + lil-gui + scenario buttons
└── public/
    └── textures/           # (empty by default — CDN textures are used)
```

---

## How the physics is wired

The simulation maintains two motion budgets:

1. **Rotational** — an angular velocity vector `ω` about the tilted spin
   axis, applied to the Earth pivot each frame. Cloud and ground meshes can
   carry independent ω so clouds keep drifting after the planet stops.
2. **Orbital** — Earth circles the Sun at a tunable display angular speed
   until the *stop revolution* scenario fires, at which point a
   gravity-driven fall toward the Sun takes over.

When *Stop rotation* fires:

* Earth ω ramps to zero with an ease-out cubic over `decelTime` seconds.
* Around 25% into the deceleration, the atmosphere and debris particle
  systems are *released*: their per-particle velocity is set to
  **v = ω × r** at their current world position — the same tangential
  velocity they had while attached. The rest of the deceleration leaves
  them flying free, dragged gently by an exponential decay.
* The HUD shows real-world atmospheric shear (~465 m/s at the equator
  when fully stopped) so the user sees the magnitude even if the visuals
  are stylised.

When *Stop revolution* fires, orbital ω ramps to zero, then a Newtonian
acceleration pulls Earth toward the Sun mesh. The visual gravity constant
is tuned so the fall takes ~30 sim seconds — the *real* free-fall would be
~65 days, which is annotated in the explainer.

*Momentum kick* skips the ramp and applies an instantaneous multiplier to
ω; the magnitude of `|ω_new − ω_old|` drives a one-shot particle release
proportional to the discrepancy.

---

## Browser support

| Browser              | WebGPU      | WebGL2 fallback |
| -------------------- | ----------- | --------------- |
| Chrome 113+          | ✅          | ✅              |
| Edge 113+            | ✅          | ✅              |
| Firefox 141+ (dev)   | partial     | ✅              |
| Safari 17+           | partial     | ✅              |
| Mobile Chrome (Android) | mostly  | ✅              |
| Mobile Safari (iOS) 17+ | partial | ✅              |

If WebGPU initialisation fails for any reason (adapter denied, blocklisted
GPU, etc.) the renderer transparently falls back to WebGL2 — the tier label
in the HUD shows which backend is active.

---

## Extending the simulation

A few directions that would be straightforward to add:

* **Compute-pass particles.** Replace `particles.js` with a TSL compute pass
  (`three/tsl`) for true GPU integration — required to take the ultra tier
  beyond ~400k particles.
* **Real heightmap displacement.** Add a displacement map sampler in the
  ground material — use NASA's `gebco_08_rev_elev_21600x10800.png` for
  high-fidelity terrain relief.
* **Ocean displacement on stop.** Add a normal-map perturbation to the
  ocean specular contribution when shear exceeds a threshold — fluids
  visually pile up at the equator on stop.
* **Heat redistribution.** When *Stop revolution* fires, modulate the
  emissive intensity on the sun-facing hemisphere over sim time to show the
  thermal runaway.
* **Sound design.** A `Tone.js` layer that pitches engines / wind to the
  current shear value would dramatically up the impact.

---

## License

Code: MIT.  Textures: see the *Earth asset sourcing* table above — your
choice of source determines the attribution obligations.
