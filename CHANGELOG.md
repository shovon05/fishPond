# Changelog

All notable changes to **Living Pond** are documented in this file.

## [1.2.1] - Simulation Fidelity, Procedural Koi Rendering & Interactive Polish

### Fixed
- **Simulation Loop Freeze (`SimClock` / `usePond`):** Made `SimClock.resume()` idempotent and stopped calling `pause()`/`resume()` every animation frame so fixed-step integration runs smoothly at 60 Hz across focus and visibility changes.
- **Target Expiration Mismatch (`steering`):** Updated `computeSteering` to evaluate target expiry against deterministic simulation time (`simTime`) instead of `performance.now() / 1000`, restoring reliable Attract, Feed, and Scatter responses.
- **Broken Koi Silhouettes & Black Shadow Boxes (`fishFactory` / `PondRenderer`):** Initialized all 16 spine joints spaced cleanly along `-heading`, enforced anatomical joint-bend constraints in `updateSpine` for smooth S-curves without kinks, normalized `ShapeGeometry` UVs so pectoral/pelvic/tail fins render with feathered rays facing outward, recomputed dynamic vertex normals during turns, and replaced flat black shadow quads with soft Gaussian shadows.
- **WebGL Fallback & Audio Unlock:** Surfaced reactive `webglAvailable` state to `PondCanvas` and wired first-gesture audio resumption when sound is enabled on load.

### Improved
- **Procedural Koi Markings & Pond Atmosphere:** Added per-fish 128×256 procedural UV textures (Kohaku, Showa, Yamabuki gold sheen, Shiro Utsuri, Asagi diamond reticulation, Tancho crimson crown), organic radial-veined lily pads, domain-warped water caustics, and sleek teardrop minnow schools.
- **Interactive Controls & Live Telemetry:** Mode actions (`Feed`, `Scatter`, `Blossom`) now apply cleanly anywhere on the pond, pointer drag leaves gentle water wakes, hovering koi shows a `pointer` cursor in `Attract` mode, and `KoiInspector` updates speed/depth/state live (~10 Hz) with a variety color swatch and a **Beckon** button.
- **Settings Enforcement:** Wired `reducedMotion` scaling and `visualQuality` DPR caps into the live simulation and render loops.

## [1.2.0] - Sculpted 3D Koi, Koi Inspector, Floating Blossoms & Procedural Synthesizer

### Added
- **Sculpted 3D Volumetric Koi:**
  - 3-strip cross-section per spine segment with elevated dorsal ridge geometry and smoothed cylindrical surface normals.
  - Realistic glossy black spherical eyes with specular cornea reflections.
  - Delicate translucent dorsal ridge fin and double-lobed fan tail.
  - Fluttering pectoral fins banking during directional turns.
  - Specular wet-skin sheen reflecting sunlight and caustics.
  - Dynamic depth-attenuated ground shadows that scale and blur as fish dive deeper.
- **Interactive Koi Inspector:**
  - Click on any koi fish to focus and inspect its specimen card.
  - Displays authentic Japanese variety Kanji (紅白, 昭和三色, 山吹黄金, 白写り, 浅黄, 丹頂) and Romaji.
  - Live biometric telemetry: length in cm, swimming velocity in cm/s, swimming depth zone, and motion intention description.
  - Subtle glowing celadon water aura tracking the selected fish.
- **Floating Cherry Blossom Petals (*Sakura* / *Momiji*):**
  - New Blossom interaction mode (`B`) to drop delicate floating petals.
  - Petals drift naturally along organic water currents and scatter gently when fish swim beneath them.
- **Zero-Dependency Procedural Audio Synthesizer:**
  - Resonant water droplet/bubble frequency sweep synthesizer on water touches and feeding.
  - Filtered water disturbance splash on fish scatter.
  - Gentle surface pop/nibble sound when koi consume food pellets.
  - Quick-access sound toggle directly in the control dock.
- **Atmosphere Quick Bar:**
  - One-tap atmosphere badges in the top HUD: Dawn (曙), Noon (昼), Dusk (夕), Night (夜), Rain (雨) with keyboard shortcuts `1`–`5`.
- **Zero-Allocation Ripple Performance:**
  - Replaced per-frame geometry creation with transformed unit ring geometry, eliminating GC overhead.

## [1.1.0] - Frontend Design & Aesthetic Polish

### Refined
- **Bespoke Japanese Aesthetic:** Replaced standard icons with bespoke inline SVG vector icons and introduced a traditional Japanese seal mark ("和" - Harmony) in the HUD.
- **Design Token Hierarchy:** Transitioned from generic dark styling to a restrained 5-color Japanese garden palette: Pond Abyss (`#031118`), Pond Deep (`#072530`), Pond Mid (`#0d4653`), Celadon (`#78a89f`), and Vermilion (`#e0533c`).
- **Control Dock Craftsmanship:** Redesigned into an ultra-clean frosted glass pill (`backdrop-filter: blur(20px)`) with tactile micro-interactions, subtle active glow, and keyboard hotkey hints.
- **Settings Drawer Typography:** Polished modal drawer with clean segmented controls, refined slider track styling, and legible parameter hierarchies.

## [1.0.0] - Initial Autonomous Release

### Added
- **Procedural Koi Fish Simulation:**
  - 16-joint spine articulation with trailing spring physics and speed-proportional travelling body waves.
  - Multi-intent steering behaviour combining boundary avoidance, neighbour separation, gentle cohesion, alignment, and wandering.
  - 6 distinct Japanese koi varieties (Kohaku, Showa, Yamabuki, Shiro Utsuri, Asagi, Tancho) with procedural spot shaders.
  - Schooling minnows with boid dynamics that dart away from disturbances and koi.
  - Gradual depth migration affecting translucency, water tint attenuation, and soft shadow offset.
- **Atmospheric Water Rendering:**
  - Dual custom GLSL shaders: procedural pond-bed gradient with organic currents and surface shimmer caustics.
  - Dynamic expanding ripple effects triggered by user clicks, food drops, rain, and fish movements.
  - Floating water lily pads with procedural blooming lotus flowers drifting gently with water currents.
  - 5 switchable lighting & atmosphere presets: Dawn, Noon, Dusk, Night, and Rain with smooth transitions.
- **Tactile Pond Interactions:**
  - **Attract Mode (`A`):** Calls nearby koi toward the pointer with natural orbiting.
  - **Scatter Mode (`Space`):** Creates a disturbance causing fish to burst away in retreat.
  - **Feed Mode (`F`):** Drops food pellets that drift slowly and attract feeding koi.
  - **Spine Debug (`D`):** Visualizes the procedural kinematic spine skeleton.
- **Controls & Ambient Mode:**
  - Minimal translucent control dock with 44px touch targets.
  - Ambient mode (`H` / `Tab`) hiding all controls for distraction-free passive viewing.
  - Settings drawer for adjusting fish count (1–40), motion intensity, atmosphere, visual quality, and audio.
  - Persistent settings via localStorage with schema validation and fallback defaults.
- **Web Audio Sound:**
  - Procedural pink-noise ambient water lap generator running on Web Audio API after user gesture.
- **Quality & Performance:**
  - Zero allocation in simulation hot loop; buffer geometries updated in place.
  - Decoupled fixed-timestep clock (60 Hz) preventing simulation explosions across tab suspension.
  - 55 comprehensive unit tests covering math, steering, factory, clock, and persistence logic.
