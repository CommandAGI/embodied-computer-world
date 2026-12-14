# Engineering Handoff — Embodied Computer World & Generalized Embodied Simulation Frontier

**Date:** 2026-12-13  
**Repos & Current Commits (both pushed & CI-green):**
- **Downstream repo:** `/Users/jacob/Code/embodied-computer-world` (`CommandAGI/embodied-computer-world`, `main` @ `98e80b2`, CI run `49169087853` GREEN)
- **Upstream core submodule:** `/Users/jacob/Code/embodied-computer-world/core` (`CommandAGI/commandagi-core-public`, `main` @ `90ff9d8`, CI run `49169045499` GREEN)
- **Read-only private reference repo (NEVER MODIFY):** `/Users/jacob/Code/commandagi`

---

## 0. Immediate Critique & Realism Mandate (Why This Handoff Exists)

### A. Live Simulations — Never Static Scene Cuts
The latest `walkthrough.mp4` (`32.5 s`) was rendered as a **static 1-frame-per-scene slideshow** (cutting between 13 still images over synthesized piano audio) instead of showing **live, continuous physics simulations running** in each environment.

### B. Aggressive Realism & Industrial Design Bar (Push Hard Here!)
Take full design ownership to make every environment, asset, material, lighting setup, human, robot, and physical interaction look and behave **unmistakably real — never sterile, plastic, toy-like, or bare-box CAD**:
- **Photorealistic PBR Materials & Lighting (`sim_host/webgl_studio.html`)**:
  - Replace flat directional lighting with **real PMREM HDRI / studio environment reflections** (so brushed anodized aluminum, borosilicate lab glass, satin ebony piano lacquer, chrome handles, monitor bezels, and stainless benches pick up authentic specular highlights and Fresnel reflections).
  - Add real **procedural micro-surface normal/roughness maps** (wood grain bump/roughness variation, concrete trowel/oil-wear roughness, woven carpet/mousepad fibers, brushed metal anisotropy, paper tooth, slight dust/fingerprints on screens and desk edges), contact/ambient-occlusion shadows, realistic soft shadow penumbras, and balanced filmic exposure.
  - Eliminate harsh uniform flat colors, toy-bright saturated primitives, and empty white-rectangle windows — give windows real exterior architectural depth / sky gradient / daylight shafts and give walls realistic trim, outlets, conduit, signage, whiteboard equations, acoustic baffling, and baseboards.
- **Architectural & Environmental Realism (Match/Exceed CommandAGI `office-1970s..2026`, `warehouse`, `datacenter-hotswap`, `lab-plate-handling`)**:
  - Rooms should feel **lived-in and architecturally complete**, not isolated hero furniture sitting in a bare corner box: add real ceiling structures (suspended acoustic ceiling grids, industrial trusses, linear LED troffers, pendant fixtures, sprinkler pipes, yellow datacenter fiber raceways + overhead wire baskets + dropped cable bundles, cold-aisle containment glass roof & sliding doors), peripheral clutter, floor wear/scuffs, cable routing, power strips, books/binders, lab glassware/tip-boxes/pipette racks, warehouse pallets/shrink-wrap/cartons, and believable room depth beyond the immediate workstation.
  - Leverage optional cached **Poly Haven CC0 PBR textures & GLTFs** where helpful while keeping offline watertight B-rep CAD fallbacks 100% intact.
- **Authentic Human & Robot Embodiment & Kinematics**:
  - Humans (`MakeHuman CC0`, `balance: 'joints'` only!) must look natural — fix splayed idle palms/stiff poses, seat humans properly on grounded chairs/stools/benches where appropriate (matching `office-1970s.3d.tsx` / `office-2026`), and animate natural subtle breathing, typing, looking, walking, and conversing.
  - Robots must move with physically believable joint-space trajectories, real deceleration/compliance on contact, accurate finger/tool-tip targeting (no wide-jaw smearing, no hovering interactions, no interpenetration, zero teleportation).
- **Realism Over Convenience**: Never soften physics or cheat visuals to hide rough edges — every visible cable, hinge, pedal, keycap, pencil stroke, LED glow, dust plume, and acoustic resonance must be grounded in the real underlying simulation state.

*Note on workflow:* After Codex completes this handoff, we will review every change, visually inspect all rendered scenes & live simulation video frames, audit physics/causality tests, and pick the next phase back up from here.

---

### C. Specific Gaps in `walkthrough.mp4` vs `examples/render_walkthrough_video.py`

By contrast, the earlier `examples/render_walkthrough_video.py` ran actual multi-step physical rollouts (G1 typing into a live Docker Linux Xfce desktop, pushing the mouse, knocking dust, parallel multi-robot grid zoom-out, blurred-background charts) — **but** it has NOT yet been updated to:
1. Run across the **13 newly varied environments** (instead of the old repeated single-desk template),
2. Run **real physical interactive rollouts** in the non-computer domains (G1 physically striking articulated piano keys with synchronized live `CoupledPianoAcousticModel` audio; G1/Franka holding the hexagonal pencil to physically draw real graphite strokes onto the 3D exam notebook; Franka pressing the tactile breadboard switch to light the MNA-solved LED & turning the screwdriver; Franka placing weight on the analytical balance / using the wet-lab station; G1 physically sliding the cabinet drawer, swinging the hinged door, and flipping the wall toggle light switch to change real room lighting),
3. Use real Docker Linux desktop (`computer="linux"`) on the varied computer workstations (`modern_office`, `office_1970s`, `datacenter_noc`, `warehouse_dispatch`, `wet_lab_clinic`, `factory_cnc_cell`, `trading_desk`, `creative_studio`, `social_coworking`) with active typing, mouse dragging, and human coworkers visibly moving/interacting under honest `balance: 'joints'` dynamics.

---

## 1. Hard Architectural & Product Constraints (Non-Negotiable)

1. **ZERO MuJoCo anywhere** — 100% offline **CommandAGI Simulator** (`SimEngine` + `@dimforge/rapier3d-compat` WASM).
2. **Upstream-first kernel hygiene** — All generalizable physics, acoustics, surface writing, B-rep CAD, and interactive mechanisms live in `core/packages/domain/world/` (`CommandAGI/commandagi-core-public`). Environment-specific RL wrappers, evaluators, benchmarks, and video scripts stay in `embodied-computer-world`.
3. **ZERO simulation cheating** — Reject teleportation, floating actors, sky-hook balance cheating (`balance: 'joints'` only for humans!), blanket self-collision exemptions, fake keypresses, fake mouse movement above 2.5 mm LOD, privileged text insertion onto paper, direct state mutation masquerading as physical manipulation, or privileged task secrets in agent `obs`.
4. **NO repeated desk template** — Every environment must have genuinely distinct furniture geometry, room architecture, form factor, and camera framing.
5. **NEVER modify `/Users/jacob/Code/commandagi`** — Read-only reference only.
6. **Qualitatively inspect rendered visual outputs** (frames/video) with vision tools after rendering — do not trust code-only assertions for visual/physical quality.
7. **Honest scientific reporting** — Clearly distinguish implemented functionality, empirically validated behavior, reduced-order approximations, and unresolved physical limitations.

---

## 2. Current Architecture & What Already Exists

### A. Upstream CommandAGI Core (`core/packages/domain/world/`)
| File | Status | What It Provides |
|---|---|---|
| `physical-mechanics.js` | Implemented & unit-verified | 17-material SI table (`MATERIALS`), `StribeckFrictionModel` (anisotropic elliptic cone + stick-slip + Archard wear), `ElasticTendonCable` (catenary sag `< 1.5 cm`), `ThinShellPaperSheet` (Kirchhoff-Love $D$, Westergaard indentation, plastic creases, page-curl), `solveDcCircuit` (exact MNA nodal solver + strict LED polarity), `ThermalNodeModel` (implicit Backward-Euler RC), `FluidTransferModel` (`< 1e-20 m³` volume conservation), `CausalityAuditor` |
| `modal-acoustics.js` | Implemented & `< 0.01%` verified | `plateModes` (Kirchhoff-Love), `beamModes` (Euler-Bernoulli), `stringModes` (Mersenne + Fletcher inharmonicity + hammer weighting + felt LPF), `membraneModes` (Bessel zeros), `cavityHelmholtzModes`, `CoupledPianoAcousticModel` (velocity-dependent felt hardness, dampers, sustain pedal, passive bridge-coupled **sympathetic string resonance**, spruce soundboard), `ModalAcousticEngine` (impulse + stick-slip friction + 6-wall image-source + Schroeder reverb + Woodworth ITD + Brown-Duda HRTF + directional mic + soft clip) |
| `surface-writing.js` | Implemented & 8/8 verified | `WRITING_MEDIA` (7 media), `PAPER_PROFILES` (5 substrates), `SurfaceWritingEngine` (strict `zClearance <= 0.2 mm` & `normalForce >= minForce` causality, Archard graphite wear, pressure/tilt stroke width, velocity starvation & pooling, wet-ink directional smearing, rubber abrasion erasure w/ groove persistence, multi-page notebook, pure raster `renderPageRgb` & 8-connected `extractInkBoundingBoxes`) |
| `parametric-cad.js` | Implemented & `< 0.01%` verified | Pure ES B-rep CAD kernel: `sketchRect`, `sketchPolygon` (fillets/chamfers), `sketchCircle`, `triangulatePolygon` (arbitrary holes), `extrudeSketch`, `revolveProfile`, `sweepTube`, `loftSections`, `generateParametricTree`, plus exact divergence-theorem `computeMeshMassProperties`, `bicubicPatchMesh`, `subdivideLoop`, `convexHullPoints` |
| `parametric-assets.js` | Implemented & watertight-verified | 33 watertight multi-material B-rep CAD assemblies including all office/datacenter/warehouse/CNC/lab props plus 16 new multi-domain assets: `buildAcousticPianoCad`, `buildHexPencilCad`, `buildRubberEraserCad`, `buildExamNotebookCad`, `buildPhillipsScrewdriverCad`, `buildBreadboardAndCircuitCad`, `buildAnalyticalBalanceCad`, `buildOpticalMicroscopeCad`, `buildCabinetBodyCad`, `buildCabinetDoorCad`, `buildSlidingDrawerCad` |
| `interactive-mechanisms.js` | Implemented & 7/7 verified | Declarative physically coupled controllers: `AcousticPianoMechanism`, `WrittenExamMechanism`, `ElectronicsWorkbenchMechanism`, `ScientificLabMechanism`, `EverydayArticulatedMechanism`, `DomainMechanismSuite`, `createDomainMechanisms` |
| `workplace-suite.js` | Implemented, 0 grounding violations across all 13 | 13 genuinely varied, 100% grounded environments (`WORKPLACE_PRESETS`): `modern_office`, `office_1970s`, `warehouse_dispatch`, `datacenter_noc`, `trading_desk`, `wet_lab_clinic`, `factory_cnc_cell`, `creative_studio`, `social_coworking`, `piano_conservatory`, `written_exam_hall`, `electronics_workbench`, `everyday_manipulation` |
| `office-workstation.js` | Existing | `auditWorkstationGrounding`, ANSI-61 key generator, sculpted mouse/keycap helpers |

### B. Downstream Sim Host & Renderer (`sim_host/`)
- `commandagi_sim_host.mjs`: Persistent Node ESM JSON-RPC simulator host running CommandAGI `SimEngine` + Rapier3D WASM across 4 robot execution modes:
  1. `human-avatar` (skinned MakeHuman CC0 human with `balance: 'joints'`, `iterations: 16`),
  2. Real 44-body floating `unitree-g1-dex3` / `unitree-g1` (RL walk ONNX policy + `createG1ComputerReach` DLS IK),
  3. Native bolted CommandAGI GLB robots (`franka-research-3`, `so101-follower-arm`, `ufactory-xarm6`, etc. via `robotModel` + `robotLook`),
  4. Universal catalog builder (`workstation_builder.mjs`) supporting all 591 CommandAGI robots.
  - Wired with `DomainMechanismSuite`, `CausalityAuditor`, `get_paper_rgb` RPC, guarded hand contacts, and dynamic WebGL visual sync (`updatePaperRgbBase64`, `updateDynamicVisuals`).
- `webgl_renderer.mjs` & `webgl_studio.html`: Headless Chrome + Three.js PBR studio renderer with `PCFSoftShadowMap`, per-part PBR materials (`clearcoat`, `emissive`, `opacity`), procedural floor textures for all 13 themes, scaled full-screen OS monitor texture upload (`uploadRgbScaledToCanvas`), live paper canvas texture on `exam-notebook`, dynamic breadboard LED emissive glow, and circuit-coupled room light intensity (`setRoomLightIntensity`).
- `device_loader.mjs`: Loads local GLB/ONNX robot definitions from `/Users/jacob/.cache/commandagi/robots/` or `/Users/jacob/Code/commandagi/global/devices/`.

### C. Python Package & Test Suite (`embodied_computer_world/`, `tests/`)
- `env.py`: `EmbodiedComputerEnv` (Gymnasium), `WORKPLACE_PRESETS` (all 13), `RealismConfig`, `get_paper_rgb()`, strict sensory-only `obs` (`image`, `depth`, `audio`, `qpos`, `qvel`, `imu`, `ee_pos`, `mouse_state`), rich `info` (`domain_telemetry`, `causality_report`, `has_computer`, `furniture_spec`).
- `real_os_backend.py`: Live Docker Linux Xfce desktop (`commandagi/embodied-linux-desktop:latest`, OrbStack running locally).
- `acoustics.py`: Python-side modal biquad + binaural stereo synthesizer (note: still used by `env.py` for computer sound events — see Gap #3 below about unifying with `core/.../modal-acoustics.js`).
- `benchmarks.py`: 6 independent non-cheating physical evaluators (`WrittenExamEvaluator`, `PianoPerformanceEvaluator`, `ElectronicsAssemblyEvaluator`, `ScientificExperimentEvaluator`, `EverydayManipulationEvaluator`, `ComputerWorkflowEvaluator`), `DomainRandomizer`, `BENCHMARK_SPLITS` (21 disjoint verified robots, 13 environments, 24 tasks across 6 domains), `UnifiedEmbodiedBenchmarkSuite`.
- `multiscale.py`: `FidelityProfile` (`rl_fast`, `standard`, `high_fidelity`, `reference_audit`), `ParallelEmbodiedVecEnv` (`spawn` multiprocessing, 0 orphan processes), `benchmark_pareto_curve`.
- `tests/`: **34/34 passing** in ~32 s via:
  ```bash
  cd /Users/jacob/Code/embodied-computer-world && .venv/bin/pytest -v
  ```

---

## 3. Known Gaps, Limitations & Highest-Leverage Work for Codex

Prioritized in exact order of impact:

### P0 — Live Multi-Domain Simulation Showcase Video & Real Embodied Controllers
1. **Replace the static scene-cut `walkthrough.mp4` with a real live-simulation video**:
   - Update `examples/render_walkthrough_video.py` (or build a clean `examples/render_frontier_walkthrough.py`) so **every single segment is a live physics simulation rollout** at 20–30 fps (never still frames!).
   - Must visibly show real motion, real contact, and real physical outcomes across varied environments:
     - **Real Linux OS (`computer="linux"`) on varied workstations**: e.g., Unitree G1 physically typing & dragging mouse on the L-shaped `modern_office`, retro `office_1970s` CRT, narrow `datacenter_noc` crash-cart, rolling `warehouse_dispatch` cart, and `factory_cnc_cell` HMI pedestal — with the real Linux terminal/GUI updating live on the 3D monitors!
     - **Live Piano Conservatory rollout**: Unitree G1 physically depressing articulated piano keys (`pkey-53..pkey-74`) via its real hands/arms, with the **exact synchronized audio** coming directly from `AcousticPianoMechanism` / `CoupledPianoAcousticModel` (NOT decoupled background music!).
     - **Live Written Exam Hall rollout**: Robot/arm physically grasping or moving `hex-pencil` in contact with `exam-notebook` (`normalForceN > minForceN`, `zClearance <= 0.2 mm`) so **real graphite strokes visibly appear frame-by-frame on the 3D paper texture in WebGL**, followed by `WrittenExamEvaluator` grading the rendered RGB paper image live!
     - **Live Electronics Workbench rollout**: Franka arm physically depressing `bb-tact-switch` on the 830-pt breadboard so the **MNA-solved LED visibly lights up in 3D WebGL** (and turns off when released!), plus turning the Phillips screwdriver on the M3 fastener.
     - **Live Scientific Wet-Lab rollout**: Franka arm operating around the analytical microbalance / assay plates / optical microscope + LIMS station with live balance readout telemetry.
     - **Live Everyday Manipulation rollout**: Unitree G1 physically pulling the `cabinet-drawer` out along its prismatic rail, swinging `cabinet-door` open on its revolute hinge, and flipping `light-switch-toggle` so the **entire room visibly dims/brightens** via `solveDcCircuit` -> `setRoomLightIntensity`!
     - **Parallel Multi-Robot Grid Zoom-Out + Empirical Pareto & Benchmark Overlays** (keep Jacob's favorite sequence from the previous walkthrough: zoom out to a live grid of diverse robots operating in parallel across varied environments, then smoothly blur into translucent charts showing real measured `multiscale.py` Pareto throughput-vs-divergence & `benchmarks.py` metrics).

2. **Build Physical Grasping & Tool-Use Demo/Baseline Controllers (`embodied_computer_world/demo_policy.py` + `sim_host/commandagi_sim_host.mjs`)**:
   - Right now `commandagi_sim_host.mjs` has a good closed-loop DLS IK typing/mouse-pushing reach controller (`createG1ComputerReach` and `step_ik`), but **lacks closed-loop physical contact controllers** for:
     - Striking specific piano keys (`pkey-<midi>`) by target key world coordinates + strike velocity,
     - Reaching/grasping/dragging `hex-pencil` & `rubber-eraser` across `exam-notebook` under force/clearance control,
     - Pressing `bb-tact-switch`, turning `phillips-screwdriver`, and placing calibration mass onto `lab-balance`,
     - Pulling `cabinet-drawer` handle, swinging `cabinet-door` handle, and flipping `light-switch-toggle`.
   - Implement these strictly via **joint motor targets / physical forces / IK** (NEVER teleporting objects or mutating mechanism states directly — `CausalityAuditor` must pass with 0 violations!).

### P1 — Unify Real-Time Audio Pipeline (`modal-acoustics.js` <-> `sim_host` <-> Python `obs["audio"]`)
- Currently `core/packages/domain/world/modal-acoustics.js` implements the full Kirchhoff-Love / Euler-Bernoulli / Mersenne+Fletcher / `CoupledPianoAcousticModel` / `ModalAcousticEngine` in JS, **while** `embodied_computer_world/env.py` still synthesizes `obs["audio"]` in Python via `embodied_computer_world/acoustics.py` (which only knows keyboard/mouse/desk impacts, NOT piano strings, pencil-on-paper friction, breadboard click, or drawer slide!).
- **Fix:** Instantiate `ModalAcousticEngine` directly inside `sim_host/commandagi_sim_host.mjs`, register the scene's actual physical bodies (desk, keycaps, piano strings+soundboard, paper, drawer rails, switch) with their real material/geometry modal banks, feed ALL physical contact impulses + Stribeck friction slip speeds + `AcousticPianoMechanism.renderAudio(...)` directly into `ModalAcousticEngine.renderBlock(nSamples, headEars)`, and stream the resulting stereo `Float32Array` audio block straight into `obs["audio"]` (and video WAV tracks)! That eliminates duplicate audio pipelines and makes `obs["audio"]` 100% physically unified across all 13 environments.

### P2 — Real High-Fidelity Assets & CommandAGI `office-1970s..2026` / `warehouse` / `datacenter-hotswap` Parity
- **What we found in `/Users/jacob/Code/commandagi` (READ-ONLY):**
  - `working/home+user-commandagi+global/simulations/office-1970s` through `office-2026` reference Poly Haven CC0 (`cloud://home/user-commandagi/assets/polyhaven/models/...`) and Objaverse CC-BY GLTFs (not cached locally as `.glb` files in `~/.cache/commandagi`).
  - `datacenter-hotswap/data-hall.3d.tsx`, `lab-plate-handling/bench-clutter.3d.tsx`, and the racks/floor/bollards/drums/cartons in `warehouse/warehouse.3d.tsx` are pure procedural B-rep CAD.
  - `global/devices/*/model.local.glb` contains real high-detail hardware GLBs (UR7e, xArm6, Lite6, Thorlabs optical stages, BioShake, Shapeoko2, Liconic incubator, etc.).
- **High-leverage upgrades for Codex:**
  1. Add an optional **offline-cached Poly Haven CC0 GLTF + PBR texture fetcher/loader** (opt-in `allow_asset_download=True`, cached under `~/.cache/commandagi/polyhaven/`, falling back seamlessly to our watertight procedural B-rep CAD when offline!) so `office-1970s..2026` and `warehouse` can use real CC0 PBR textures (wood grain, concrete normal/roughness maps, fabric, plaster) and Poly Haven props while staying 100% reproducible & MIT/CC0-clean!
  2. Upgrade room lighting & WebGL realism in `sim_host/webgl_studio.html`: add procedural PMREM environment map / IBL reflections (so brushed aluminum, glass draft shields, ebony piano lacquer, and chrome handles have realistic specular reflections instead of flat lighting!), SSAO/contact shadows, subtle depth-of-field / exposure tuning, and real multi-room scale (wider warehouse aisles with flanking racks down the aisle, full contained datacenter cold aisle with translucent opal polycarbonate roof & overhead yellow fiber trays + dropped cable bundles, richer lived-in clutter like `lab-plate-handling/bench-clutter.3d.tsx`).
  3. Fix minor visual polish details spotted during inspection:
     - `office_1970s`: close the rear side taper seam on the CRT monitor shroud (`buildRetroCrtMonitorCad` in `workplace-suite.js`).
     - `written_exam_hall`: add visible pencil/eraser/ruler closer to the camera & verify live graphite strokes drawn by `SurfaceWritingEngine` render crisply on `paperMesh` in WebGL.
     - `electronics_workbench`: wire `bb-led-0..2` mesh positions directly onto the exact breadboard LED dome coordinates in `buildBreadboardAndCircuitCad` so the lit LEDs glow cleanly inside the translucent LED domes (and add visible solder iron + power wire leads).
     - `trading_desk`: render real financial chart / orderbook textures onto the left & right side monitors (`tr-mon-l`, `tr-mon-r`) instead of simple colored bars.
     - `piano_conservatory`: put printed musical staff/notes texture onto the sheet music pages resting on the piano music desk, and increase key contrast/lighting slightly so the 22 articulated white & black keys read unmistakably on camera.
     - Human avatars (`MakeHuman CC0`): notice idle humans standing with palms slightly splayed forward (`talk` routine); add natural seated desk/chair/bench postures (like `office-1970s.3d.tsx` seated clerks!) and natural arm-rest/typing/walking transitions so background humans look completely natural and grounded.

### P3 — Physical Mechanism Deepening & Tighter SimEngine Coupling
1. **True Closed-Loop Pencil-Paper & Eraser-Paper Rapier Contact**:
   - Currently `WrittenExamMechanism.updateFromBodies(...)` reads body poses + contact forces from SimEngine; verify that when a robot physically holds `hex-pencil` and drags its graphite tip across `exam-notebook`, the Rapier contact normal force and tip world pose (`tipLocal` in pencil frame!) reliably trigger `SurfaceWritingEngine.applyTipContact(...)` with zero manual injection, AND verify `get_paper_rgb()` reflects those exact strokes on both `SurfaceWritingEngine` and WebGL `paperMesh`.
2. **True Articulated Piano Hammer/Key Travel & Pedal Body**:
   - Add a real floor-grounded physical sustain pedal body (`piano-pedal-sustain`, revolute hinge at `z ≈ 0.06 m`) that G1's right foot can physically depress, wired directly into `AcousticPianoMechanism`!
   - Verify G1's finger/hand pressing `pkey-60` (Middle C) through Rapier contact actually exceeds `0.005 m` displacement & `0.02 m/s` velocity and triggers a real C4 note in `CoupledPianoAcousticModel`.
3. **True Physical Breadboard Jumper / Screw Thread & Lab Pipette Bodies**:
   - Add a physically graspable calibration weight cylinder (`lab-cal-weight`, dynamic 50 g stainless weight) + spring-jointed weighing pan (`lab-balance-pan`) in `wet_lab_clinic` so placing the weight onto the pan deflects the pan in Rapier and produces an honest `50000 ± 50 mg` microbalance reading!
   - Add a physical dynamic micropipette body + plunger button joint in `wet_lab_clinic` coupled to `FluidTransferModel`.
   - Ensure `everyday_manipulation` wall light switch (`light-switch-toggle`) has a visible wall switch plate & toggle lever oriented cleanly toward the robot so G1's hand can physically flip it up/down and trigger `solveDcCircuit` -> `setRoomLightIntensity`.
4. **Expanded Domain Coverage from Addendum**:
   - Musical instruments beyond piano: acoustic guitar (6 coupled `stringModes` + `cavityHelmholtzModes` soundbox) or drum kit (`membraneModes`).
   - Artistic work: brush/canvas oil-paint strokes (`oil_brush` + `canvas_linen` already exist in `surface-writing.js` — add an easel/palette/canvas environment!).
   - Extended everyday & mechanical tasks: screwdrivers + actual multi-part computer assembly/server hot-swap NVMe drive sled (referencing `datacenter-hotswap/slot-cage.3d.tsx`!).

### P4 — Performance, Sim-to-Sim Convergence & RL Training Validation
- Run full multi-seed `benchmark_pareto_curve` across 1, 2, 4, 8 `ParallelEmbodiedVecEnv` workers and save empirical CSV/JSON + plots under `benchmarks/results/`.
- Investigate WASM/substep optimization (`rl_fast` currently **32.7 steps/s** single-env, **62.3 steps/s** at 2 workers; skipping software pixel rendering when `render_mode=None` or using headless state-only observations could push `rl_fast` well above **200+ steps/s** for proprioceptive/hybrid RL!).
- Wire a concrete **LeRobot recording + real RL policy training smoke script** (e.g. SAC/PPO or BC on a non-trivial physical task like pressing a target key or flipping the light switch from pixels/proprioception) and evaluate zero-shot transfer on `BENCHMARK_SPLITS["held_out_environments"]` and `BENCHMARK_SPLITS["held_out_robots"]`.

---

## 4. Quick Verification Commands for Codex

```bash
# 1. Run full Python + Node test suite (currently 34/34 passing in ~32s)
cd /Users/jacob/Code/embodied-computer-world
.venv/bin/pytest -v

# 2. Verify all 13 environments grounding + CAD meshes in Node
node -e "
import('./core/packages/domain/world/workplace-suite.js').then(async s => {
  const { auditWorkstationGrounding } = await import('./core/packages/domain/world/office-workstation.js');
  for (const p of s.WORKPLACE_PRESETS) {
    const ws = s.buildWorkplaceEnvironment({ preset: p, seed: 42, includeHumans: true });
    const g = auditWorkstationGrounding(ws.bodies);
    console.log(p, 'ok=', g.ok, 'hasComputer=', ws.hasComputer, 'furniture=', ws.furnitureSpec?.kind);
  }
});
"

# 3. Run empirical multiscale Pareto curve benchmark
.venv/bin/python -c "
import json
from embodied_computer_world import benchmark_pareto_curve
print(json.dumps(benchmark_pareto_curve(steps=15, parallel_workers=(1, 2)), indent=2))
"

# 4. Check Docker Linux desktop availability (OrbStack)
docker images commandagi/embodied-linux-desktop:latest

# 5. Check CI status on both repos after pushing
gh run list -R CommandAGI/commandagi-core-public -L 3
gh run list -R CommandAGI/embodied-computer-world -L 3
```

---

## 5. Key Files & Reference Paths
- **Main env & exports:** `embodied_computer_world/env.py`, `embodied_computer_world/__init__.py`
- **Sim host & WebGL:** `sim_host/commandagi_sim_host.mjs`, `sim_host/workstation_builder.mjs`, `sim_host/webgl_studio.html`, `sim_host/webgl_renderer.mjs`
- **Upstream world kernel:** `core/packages/domain/world/{physical-mechanics,modal-acoustics,surface-writing,interactive-mechanisms,parametric-cad,parametric-assets,workplace-suite,office-workstation}.js`
- **Benchmarks & multiscale:** `embodied_computer_world/benchmarks.py`, `embodied_computer_world/multiscale.py`
- **Existing live video script (basis for upgraded live multi-domain reel):** `examples/render_walkthrough_video.py`
- **Adversarial & physics tests:** `tests/test_adversarial_and_generalization.py`, `tests/test_realism_and_acoustics.py`
- **Read-only CommandAGI reference scenes:** `/Users/jacob/Code/commandagi/working/home+user-commandagi+global/simulations/{office-1970s..office-2026,warehouse,datacenter-hotswap,lab-plate-handling,fab-cell}/`
