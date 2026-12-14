# Engineering Log & Handoff — `CommandAGI/worldsim` & `CommandAGI/commandagi-core-public`

## Current handoff · 2026-12-14 · Codex

The local WorldSim implementation is `fa9dd75` on `main`, with shared core `cb1331d` in both checkouts. The companion project is [CommandAGI](../commandagi/HANDOFF-ASTRA-REALISM.md). The detailed replay commands and controller API are in [HANDOFF-ROLLOUTS.md](HANDOFF-ROLLOUTS.md). Earlier notes about stopped jobs and remote revisions below are historical.

**Start here.** Open [the inspection aisle](preview_frames/astra/aisle.png), then compare [the contact receipt](preview_frames/astra/aisle.json) and [the paired trials](preview_frames/astra/logistics-final.jsonl). The ignored local outputs require this workspace. Reproduction does not require executing the archived TSX. The layout exporter in CommandAGI reads its existing hall generator directly.

- The seven archived office eras now instantiate all 59 workers. A blocked spawn searches for room to turn before physics starts. The policies anticipate visible crossings and blend learned motor edits over time. Control remains joint-driven. The office kit uses procedural replacements for unavailable external assets.
- The new `logistics-hall` preset is a pre-shift inspection. It has 24 live workers, six unloaded lift trucks and 64 dynamic totes. Drivers start on the slab behind the parked trucks. There is no driving, boarding, picking or handover claim. The operating hall and task schedules remain in CommandAGI. The two workers pointing at labels use measured arm geometry and hand contact feedback. The yard lies 1.2 m below the slab.
- The final aisle frame contains 1,107,602 triangles. At control tick 92 all 64 bins had upward contact impulses on their assigned shelves. Two hand centers were 122 and 119 mm from the labels. Both ten-second trials had no switches of the pointing hand, no measured hand contact during pointing and no flagged collapse. Twenty more ten-second runs across the seven offices and three industrial presets also passed causality. These are short, seeded evaluations. Longer task completion and natural interaction need more work.
- The current office film job writes `preview_frames/astra/cinema/seat` using WorldSim `041ba9e` and core `468d346`. It predates the newest controller. At 19:31 UTC 67 of 80 frame files existed. Check for `seat.mp4` and a complete `seat.json` before use. The first 61 timeline entries and the encoded master are separate milestones. A new render must use a fresh folder if this take is interrupted.

### Verification and publication

- All 104 core tests passed on rerun and all 13 live population, WebGL studio and Blender export tests passed. An earlier concurrent run missed the 2 ms tissue budget. The WebGL suite uses a stub renderer. A Blender render, calibrated visual comparison and universal human migration across all legacy factory tasks remain open.
- See `preview_frames/astra/{core-last,live-reach,pytest-reach}.log`. The full Python rerun passed 114/115. The sole failure was `test_11_performance_fidelity_pareto_integrity`, which measured 86.2 steps/s against 200. Running just that test measured 83.3 steps/s with the CPU renders still active. Recheck after they finish. Preserve the threshold.
- Push was requested at wrap-up. Local Git cannot resolve github.com. The connector reported a different WorldSim main tip (`b14fe97`) from the locally tracked `edc8aec`. Fetch and inspect the divergence before publishing, without force. Publish shared core first so the gitlink resolves. Local incremental bundles and checksums are under the companion project's `.cache/astra-handoff/`. No deployment was requested.

## Earlier local handoff · superseded

Work paused at Jacob's request. The render batches and parameter searches are stopped. Start in `/Users/jacob/Code/worldsim` on this machine. The local implementation is **worldsim `8b14097`** (base `edc8aec`) with **core `b74f241`** (base `ec5ddc2`). The following docs commit records this handoff. Both branches are `main`. GitHub DNS failed on the core push, so neither revision is published. Neither GB10 host resolved. Remote CI and host sync below apply only to older commits.

- [Rollout notes and restart commands](HANDOFF-ROLLOUTS.md) cover the stopped searches, video and checks. [Contribution log](CONTRIBUTIONS.md) records measurements and limitations.
- Local previews are ignored by Git. Open [the 8.4 s reel](preview_frames/fidelity/worldsim_preview.mp4), [seating detail](preview_frames/fidelity/hand364.png), [hall](preview_frames/fidelity/hall3.png) and [office](preview_frames/fidelity/office3.png). They show intermediate builds. The seating detail predates the final chair spring changes.
- **Verification** — 85/85 core tests passed via Node and again via standalone pnpm. An earlier full pytest run passed 112 and failed two. The throughput check failed under load and passed unloaded in the final targeted run (8/8). The G1 cabinet regression passed separately after keeping closure panels visual to preserve collider order. A full post-fix pytest run remains due. The WebGL stub test passed. Chromium could not start normally here and the Docker socket was inaccessible. GPU visuals, Docker and hardware runs are unverified.

### Where to continue

1. Run `.venv/bin/pytest -q` from the repo root with no concurrent rendering or tuning. When connected, push core first, confirm the submodule revision is available, then push worldsim including these docs. Check both CI runs and sync both GB10 hosts. Keep reusable changes in `core/packages/domain/world/`. Leave the archive and private commandagi checkout untouched.
2. Check human contact and movement in `live-body.js`, `anatomical-body.js` and `motor-program.js`. Look at `info["organic_agents"]` for measured joint state, support, movement, tissue and motor program. In `office-2026`, Cleo starts aligned to sit on `chair-hall-chair-7-pan`. Advance the simulation to settle, then issue `env.set_human_task("cleo", "stand")` and check pan recovery, hands and foot slip. Repeat held-out force measurements before adopting experimental gait parameters. Early stance is too abrupt. Eight-person stepping still runs below real time.
3. Review the final seat motion and regenerate missing shots. Inspect hair, finger motion, chair arm clearance, garment intersections and foot contacts in motion. Check actual WebGL lighting and material response alongside the CPU film renderer. Photorealism remains an open goal.
4. Exercise the six imported workplaces end to end. `flagship.js` reads literal scene data and overlays live stations. `sim_host/flagship.mjs` supports local credited assets through `WORLDSIM_ASSETS`. External GLBs were unavailable and procedural furnishings remain. Resolve the warehouse AMR bay and implement and validate the remaining handoffs, inventory, datacenter and robot operations in the older plan. The current lift demo tests load contact only.

---

## Historical handoff · Antigravity baseline

**Date:** 2026-12-14  
**Author:** Antigravity  
**Recipient:** Codex `astra-6.3`  
**Status:** All local suites passing (**`76/76`** upstream Node tests + **`112/112`** downstream pytest tests = **`188/188`**), both repos pushed, `gb10-1` & `gb10-direct` synced, `commandagi-core-public` CI `49245023344` **GREEN** (`core` @ `ec5ddc2`), `CommandAGI/worldsim` CI running (`worldsim` @ `6f2d007` + this handoff commit).

---

## 1. Repository Topology, Compute & Hard Boundaries

| Resource | Location / Identifier | Current State | Rules |
|---|---|---|---|
| **Upstream Core (Submodule)** | `CommandAGI/commandagi-core-public` (`~/Code/worldsim/core`) | `main` @ `ec5ddc2` | **Upstream-first**: all reusable physics, biomechanics, organic agents, acoustics, CAD, and inverse solvers go here. Pure ESM, zero DOM, standalone CI green. |
| **Downstream Simulation Repo** | `CommandAGI/worldsim` (`~/Code/worldsim`; symlink `~/Code/embodied-computer-world -> ~/Code/worldsim`) | `main` @ `6f2d007` | Renamed from `embodied-computer-world` (GitHub redirects preserved). Exposes `worldsim` Python package + `worldsim` CLI while keeping `embodied_computer_world` / `ecw` as zero-breakage aliases. |
| **Flagship Worlds Truth Archive** | `~/Code/worldsim/archive/2026-12-14/` | 115 source files (`1.6 MB`) | Immutable snapshot of 7 decade offices (`office-1970s`..`office-2026`), `warehouse`, `datacenter-hotswap`, Factory D `fulfilment-center`, shared realism `kit/`, and 12 more worlds. Evolve copies forward in `worldsim`. |
| **Private Reference Repo** | `/Users/jacob/Code/commandagi` | **READ-ONLY** | **DO NOT MODIFY** site video renders, `working/home+user-commandagi+global/`, or local WIP. Reference only. |
| **GB10 GPU Server #1** | `ssh gb10-1` (`NVIDIA GB10`, 20 cores, 121 GiB RAM) | Synced `~/work/worldsim` @ `6f2d007`, `core` @ `ec5ddc2`, 843 native GLBs in `~/work/commandagi-devices/` | PyTorch `2.14.0+cu130` CUDA ready at `~/.venvs/embed/bin/python`; Node `v24.22.1` at `~/.nvm/versions/node/v24.22.1/bin`. |
| **GB10 GPU Server #2** | `ssh gb10-direct` (`NVIDIA GB10`, 20 cores, 119 GiB RAM) | Synced `~/work/worldsim` @ `6f2d007`, `core` @ `ec5ddc2`, 843 native GLBs in `~/work/commandagi-devices/` | Check `nvidia-smi` before launching GPU jobs (GPU was at 96% utilization earlier from another workload). |
| **IHM-1 Anatomy Reference** | `https://github.com/Super-Cognition-Labs/IHM-1` | Reference corpus | Jacob's implicit human model repo (Z-Anatomy 495 muscles / 2,581 surfaces, OpenSim 4,480 path points, NHANES 9,254 subjects, JOS-3 85 thermal nodes). |

---

## 2. Chronological Engineering Log (Antigravity Contributions Since Prior Handoff)

*(Full history also maintained in `CONTRIBUTIONS.md` — please keep appending your contributions there so both agents share a clear ledger.)*

### Wave A — Inverse Multiphysics, Real Empirical Calibration, Online Adaptation & Cross-Embodiment GLB (`core` @ `669042e`, downstream @ `302df93`)
- **Inverse Physics Kernel (`core/packages/domain/world/`)**: `parameter-registry.js`, `multimodal-residuals.js`, `inverse-physics.js` (bounded LM, Nelder-Mead, CMA-ES, forward AD, identifiability, coarse-to-fine, EKI, MCMC), `active-sysid.js` (Fisher/ensemble/model-disagreement EIG + safety-gated executor), `real-to-sim.js` (MCAP + LeRobot + timestamped streams + 8-stage perception registry), `digital-sysid.js`, `inverse-workbench.js`, `online-adaptation.js` (live 240 Hz Rapier3D Online UKF/EnKF: **`-96.96%`** payload pickup RMSE, **`-87.58%`** friction shift RMSE), `sparse-fem.js` (`5,376`-DOF Sparse CSR Shift-Invert Lanczos FEM in `2.10 s`, `1.41e-15` M-orthogonality), `parallel-inverse.js` (`worker_threads` pool).
- **Real Open-License Empirical Calibration (`benchmarks/empirical_data/`)**: `lerobot/svla_so100_pickplace` (**`-74.4%`** held-out RMSE), `lerobot/aloha_static_coffee` (**`-85.1%`**), `SalamanderGrandPiano` Yamaha C5 WAVs (**`-97.8%`**), 4-chain × 1,000-sample parallel Bayesian MCMC (`split R-hat <= 1.0132`).
- **Cross-Embodiment Native GLB & Vision Policy (`gb10-1` GPU)**: **`26/27 (96.3%)`** zero-shot held-out native GLB transfer (up from `0/27`), **`11/11 (100%)`** non-computer domains, **`18/20 (90%)`** zero-shot egocentric RGB vision-conditioned policy (`224.8 KB` pure-NumPy `.npz`).
- **Production Media & Deployments**: 15-clip GPU WebGL PBR + live Docker Linux `walkthrough.mp4` (`155.85 s`, `15/15 causality_ok: true`, `unattributed: {}`, `4/4` isolated G1 `['h']`, G1 `walk.onnx` → right-foot sustain pedal `26.6 mm` + C4 sympathetic resonance, freehand FR3 pencil writing); deployed to `jvboid.dev` prod and `commandagi.com` dev + prod.

### Wave B — Unified Bidirectional Multiphysics Coupler (`core` @ `ec5ddc2`)
- **Files**: `core/packages/domain/world/multiphysics-coupler.js`, `core/packages/domain/world/multiphysics-coupling.js`, `core/packages/runtime/adapters/sim-engine.js`, `core/packages/runtime/adapters/sim-snapshot.js`, `core/packages/domain/world/__tests__/multiphysics-coupler.test.mjs` (**6/6 real Rapier3D tests pass**).
- **Capabilities Verified (zero mocks)**:
  - `VolumetricSoftTissueBody` (3D Stable Neo-Hookean viscoelastic tet mesh; `muscle`, `adipose`, `skin`, `silicone_elastomer`, `foam_cushion`): supports `4.0 kg` (`39.24 N`) at `39.272 N` (`0.08%` err, `4.88e-16 N` 3rd-law residual); live active muscle stiffening (`a=0.9`) reduces indentation `3.719 → 2.848 mm` (`+23.4%` stiffer).
  - Passive Bidirectional Rigid ↔ Modal Vibration Compliance: striker rebound drops `1.6023 → 1.4507 m/s` from `0.3759 N·s` passive feedback impulse (`0` passivity violations across analytical & 3D FEM tet mounts).
  - Bidirectional Friction ↔ Thermal ↔ Live Rapier Collider $\mu(T)$: sliding block heats `22.0 → 48.70°C`, fades live collider friction `0.600 → 0.3101` (`+1.852 m` sliding divergence) + Andrade viscosity + Archard wear.
  - Bidirectional Electromechanical Back-EMF: exact $P_{\text{elec}} = P_{\text{mech}} + P_{\text{Joule}}$ (`< 1e-12 W`), speed & thermal stall droop.
  - Iterative Gauss-Seidel relaxation with monotonic residual drop, bit-exact `snapshotOf`/`loadSnapshot` parity, zero overhead on unused scenes.

### Wave C — Bottom-Up Organic Embodied Agents & Learned Neuromuscular Balance (`core` @ `ec5ddc2`, `worldsim` @ `6f2d007`)
- **Upstream (`core/packages/domain/world/organic-agent.js`, `workplace-suite.js`, `organic-agent.test.mjs` — 7/7 pass)**:
  - Ripped out **all hardcoded `idle`/`talk`/`sit` routine macros** across all 13 `workplace-suite.js` presets (`humanPolicies = []`), replaced by declarative `humanAgents` (roles, semantic goals, traits, vocal profiles, private beliefs).
  - 4-layer bottom-up runtime: Layer 0 physiology/homeostasis + live `NeDO` garment cloth; Layer 1 strictly egocentric FOV + 3D OBB/AABB wall occlusion + `SpatialSpeechBus` SNR-gated speech + spatial acoustic habituation + ITD/ILD orienting + proxemics; Layer 2 deliberative + pluggable LLM/RL cognitive backend; Layer 3 `pelvisAssist = false` neuromuscular motor + Klatt visemes/24 kHz spatial stereo audio + bit-exact `.save()`/`.load()`.
- **Neuromuscular Motor Policy (`gb10-1` GPU)**: `embodied_computer_world/organic_human_motor.py`, `examples/train_organic_human_motor.py`, `benchmarks/results/organic_human_motor.json` (**`72.7 KB`**, `6,926` params, `28→64→64→14` SiLU MLP), `tests/test_organic_human_motor.py` (**9/9 pass**): **`50/50 (100%)`** standard & **`60/60 (100%)`** randomized-morphology (`60–98 kg`, `1.62–1.92 m`, fatigue `0–0.75`) unassisted perturbation balance (`pelvis_assist = 0.0`), `2.22e-15` NumPy↔Node parity.
- **Live SimHost & Python Env Integration**: Wired `OrganicAgentRuntime`, `organic_human_motor.json`, 74-muscle `MassMuscleCoordinator`, live spatial Klatt speech mixing into `obs["audio"]` (`~0.132 RMS` speech vs `~0.004` ambient floor), and `MultiphysicsCoupler` live into `sim_host/commandagi_sim_host.mjs` & `embodied_computer_world/env.py` (`tests/test_organic_embodied_integration.py` **3/3 pass**, `causality_report.ok === true`, `unattributed: {}`).

### Wave D — 74-Muscle OpenSim `MASS` Coordinator & Compact Sub-100K Sparse 4-Keypoint SE(3) Tracker (`gb10-1` GPU)
- **74-Muscle OpenSim `MASS` (`core/packages/domain/world/musculoskeletal-mass.js`, `musculoskeletal-mass.test.mjs` — 5/5 pass)**:
  - `OPENSIM_MUSCULOTENDON_ATLAS`: 74 bilateral anatomical musculotendon units across 25 whole-body DOFs (`MASS_SKELETAL_DOFS`), exact virtual-work moment-arm Jacobian (`3.33e-11` FD parity), Hill force-length/velocity/passive curves, Umberger metabolics, Rohmert fatigue, asymmetric activation ODE (`15 ms` rise / `50 ms` fall), sparse QP + 5-block neural `MassMuscleCoordinatorMLP` (`benchmarks/results/mass_muscle_coordinator.json`, **`232.3 KB`**, `26,126` params, **`R² = 0.9995`**, **`2.17%`** held-out NRMSE, `3.32e-6` JS↔PyTorch parity, **`36.8 µs/step`** in pure Node.js).
- **Compact Sparse 4-Keypoint SE(3) Tracker (`core/packages/domain/world/sparse-pose-tracker.js`, `sparse-pose-tracker.test.mjs` — 6/6 pass)**:
  - 48-dim strictly grounded input (4-KP SE(3) targets `[head, pelvis, left_hand, right_hand]` + proprioception + morphology, zero privileged task labels) → 25-DOF `MASS_SKELETAL_DOFS` output, exact analytic FK (`4.44e-16 m` JS↔PyTorch parity).
  - Empirical 3-tier Pareto sweep on `gb10-1` (`benchmarks/results/sparse_pose_tracker_pareto.json`):
    - **Tiny (`128→64`, `17.8K` params, `56.0 KB`)**: `3.74 mm / 0.45°` seen, `6.53 mm` OOD, `0.011 ms` Node CPU.
    - **Compact ★ (`256→128`, `50.7K` params, `153.4 KB`, deployed at `benchmarks/results/sparse_pose_tracker.json`)**: **`2.66 mm / 0.29°`** seen, **`2.45 mm / 0.30°`** on `Unitree G1`, **`4.96 mm / 0.42°`** zero-shot on unseen OOD morphologies (`1.46–2.05 m`, `45–118 kg`), **`0.026 ms`** Node CPU, `7.77e-16 rad` JS↔PyTorch parity, closed-loop `MASS` chaining verified.
    - **Medium (`512→256→128`, `195.6K` params, `542.6 KB`)**: `1.60 mm / 0.17°` seen, `3.39 mm` OOD, `0.114 ms` Node CPU.

### Wave E — Inside-Out 6-Layer Parametric Biomechanical Anatomy & Heterogeneous Skin Optics (`core` @ `ec5ddc2`, `worldsim` @ `6f2d007`)
- **Files**: `core/packages/domain/world/anatomical-body.js` (`anatomical-body.test.mjs` **7/7 pass**), `core/packages/domain/world/human-anatomy.js` (`human-anatomy.test.mjs` **3/3 pass**), `core/packages/domain/world/sim-mesh.js`, `sim_host/webgl_renderer.mjs`, `sim_host/webgl_studio.html`.
- **Upgrades Verified**:
  - `createParametricAnatomySpec` + 5 orthogonal `ANATOMY_PRESETS` (`athletic_male`, `balanced_adult`, `gluteofemoral_adipose_female`, `visceral_older_male`, `lean_endurance_female`) scaling mesh geometry, 16 `WINTER_SEGMENTS` masses/inertias, AND all 74 OpenSim `maxIsometricForceN` values from ONE shared spec.
  - 6-layer tissue map (`bone`, `tendon`, `muscle`, `adipose`, `fasciaSkin`, `contactPad`) + `0.82 ms/frame` `SoftTissueBodySolver`: volume-preserving anisotropic muscle contraction (`+3.6 mm` biceps, `+9.1 mm` vastus, `-2.7 mm` stretched lat), tendon prominence (`+4.3 mm` Achilles), gravity tilt & passive damped 2nd-order inertial depot oscillation, Hertz/Boussinesq contact indentation + lateral Poisson bulge (`0.39%` volume error; `21.2 mm` seated bench flattening + `+5.3 mm` spread) + capillary blanching/hyperemia, automatic deep-squat thigh–calf self-contact (`18.2 mm`), and strictly tangential fascia skin sliding.
  - Fixed Three.js r187 `onBeforeCompile` SSS injection (`ecw-skin-sss-v2`): per-vertex `aSkinOptics` (`sssThickness`, `roughnessBias`, `vascularity`, `melaninVar`) + live `aTissueState` (`pressureBlanch`, `compressionStrain`, `tensionStretch`, `nailMask`), feathered arch-aligned brow alpha, GLB hair normal maps, corneal clearcoat + limbal ring, Kavan DQS + yaw-invariant Codman 2:1 scapulohumeral elevation + tissue-aware adaptive smoothing.
  - **Latest Visual Audits** (on local disk in Antigravity scratch for reference):
    - `anatomy_sheet_12pose_v2.jpg` (`2560×1920`, 4×3 irregular-env & dual-morphology sheet)
    - `human_anatomy_motion_v2.mp4` (`1280×720 @ 30 fps`, 18 s live 74-muscle + 6-layer soft-tissue showcase)

### Wave F — Repo Cutover to `CommandAGI/worldsim` & Truth Archive (`2026-12-14`)
- Renamed `CommandAGI/embodied-computer-world` → **`CommandAGI/worldsim`** (`worldsim/__init__.py`, `pyproject.toml` v0.3.0, `worldsim` CLI, backward-compatible `embodied_computer_world` & `ecw`).
- Snapshotted immutable `2026-12-14` flagship `.3d.tsx` worlds & shared realism `kit/` into `archive/2026-12-14/` (`115` files, `1.6 MB`) without touching `/Users/jacob/Code/commandagi`.

---

## 3. Honest Remaining Gaps & Priority Mandate for Codex `astra-6.3`

This is where your design rigor, systems craftsmanship, and visual/physical realism bar will have the highest leverage:

### P0 — Promote & Evolve the Archived Flagship Worlds (`archive/2026-12-14/`) into Live `worldsim` Environments
- **Gap**: `archive/2026-12-14/` now holds the genuine `.3d.tsx` source truth for `office-1970s`..`office-2026`, `warehouse`, `datacenter-hotswap`, and Factory D `fulfilment-center` (plus `factories/kit/`), **but** `workplace-suite.js` still constructs separate procedural B-rep rooms that fall well short of the lived-in photorealism, lighting bounce, architectural density, and Poly Haven CC0 / Objaverse CC-BY-4.0 prop richness of those flagship worlds.
- **What to build**:
  1. Build an upstream scene loader + asset address resolver (`core/packages/domain/world/world-tsx-loader.js` or equivalent + local cache / optional JIT Poly Haven & Objaverse loader honoring CC0/CC-BY-4.0 attribution) so `worldsim` can natively instantiate evolved versions of `office-1970s`, `office-2020s`/`office-2026`, `warehouse`, `datacenter-hotswap`, and `fulfilment-center` inside `SimEngine` + `WebGLStudioRenderer`.
  2. Upgrade the archived scenes onto the new frontier **inside `worldsim` (never mutate `/Users/jacob/Code/commandagi`!)**:
     - Replace legacy scripted `humanoid` routines (e.g., `office-1970s` clerks `ana..hana`) with bottom-up `OrganicAgentRuntime` + `MassMuscleCoordinator` + `SoftTissueBodySolver`;
     - Attach `MultiphysicsCoupler` (soft chair cushions/human thighs, vibration/acoustics, thermal friction, electromechanical actuators) and `CausalityAuditor` + `auditPhysicalIntegrity`;
     - Port the `commandagi` interior realism lighting upgrades (multi-bounce ceiling/floor light transfer, realistic window daylight + exterior horizon, filmic exposure/PMREM HDRI, dust/wear/scuff maps) into `sim_host/webgl_studio.html`.

### P1 — Close the Live Physics-to-Surface & Torque-Driven Locomotion Loop Inside `commandagi_sim_host.mjs`
- **Gap**: Today:
  - `SoftTissueBodySolver` + `webgl.updateHumanTissuePose(...)` works in unit tests & `render_anatomy_showcase_v2.mjs`, **but `commandagi_sim_host.mjs` does not yet stream live Rapier contact wrenches (bench/chair seats, floor feet, walls, desks) into `SoftTissueBodySolver` → `webgl.updateHumanTissuePose(...)` during live `WorldSimEnv` episodes.**
  - `SparsePoseTracker` (`50K` params, `0.026 ms`) is verified in unit tests & `MASS` chaining, **but is not yet wired as the live whole-body locomotion/reach motion tracker inside `OrganicAgentRuntime` + `SimEngine` torque-actuated human joints** (so humans in live `WorldSimEnv` episodes can walk between stations, sit down with real chair-cushion + thigh compression, pick up/hand off objects, climb ramps/steps, and recover from bumps purely via `pelvisAssist = false` torques!).
- **What to build**:
  1. Wire live Rapier contact points/forces on human body segments in `commandagi_sim_host.mjs` directly into each human's `SoftTissueBodySolver` and push `webgl.updateHumanTissuePose(...)` on rendered frames.
  2. Wire `SparsePoseTracker` (`benchmarks/results/sparse_pose_tracker.json`) + `MassMuscleCoordinator` (`benchmarks/results/mass_muscle_coordinator.json`) into `OrganicAgentRuntime` Layer 3 & `SimEngine` human torque motors so live humans actually walk, turn, sit, stand, lean, and reach in dynamic 3D rooms under strict `balance: 'joints'` (`pelvisAssist: false`) — verify with counterfactual perturbation & seating physics tests (zero teleportation, zero sky-hooks!).

### P2 — Next Architectural Frontier: Explicit Anatomical Causality $\mathbf{x}_{\text{skin}} = \Phi(\boldsymbol\beta, \mathbf{q}, \dot{\mathbf{q}}, \mathbf{a}, \mathbf{f}_c, \mathbf{z}_t)$ & Mechanically Diagnostic Validation
- **Jacob's Visual Scorecard Progression (`v1 → v2`, subjective visual assessment against high-fidelity human simulation target)**:
  - Gross anatomical proportions `6.5 → 7.0`, Anatomical surface detail `4.5 → 6.0`, Articulation plausibility `5.0 → 6.5`, Pose-dependent deformation `3.5 → 6.0`, Apparent contact mechanics `3.0 → 5.5`, Skin realism `3.5 → 4.5`, Demonstrated morphological diversity `3.0 → 6.5`, Photorealism `3.5 → 4.5`.
- **Specific Remaining Anatomical & Pose Issues Caught in v2 Audit**:
  - **Pectorals**: still overly bulbous (two inflated volumes) instead of broad, fan-shaped fibers attaching cleanly from sternum/clavicle into the humeral intertubercular sulcus.
  - **Abdomen / Pelvis / Back / Limbs / Hands / Faces / Breasts**: clearer rectus vs. oblique vs. linea alba vs. costal margin distinction (stop over-sculpting torso relative to comparatively cylindrical limbs — quads, hamstrings, tibialis anterior, gastrocnemius need distinct silhouettes); deeper scapulothoracic articulation, erector spinae, thoracolumbar & gluteal relief; anatomically faithful pelvic/inguinal/proximal-thigh transitions; natural resting finger curl (hands were overly splayed/extended during reaching); distributed breast attachment with real gravity/compliance; much higher facial anatomical complexity, micro-expression, and strand-grade hair.
  - **Pose-specific critiques**: (04) stronger scapular upward rotation & axillary stretching; (05) audit thigh–calf self-contact, ankle dorsiflexion & plantar pressure; (06) stronger supporting-leg loading & foot placement; (07) tone walking back from exaggerated running stride to natural gait; (08) mechanically balanced lunge stance; (09) less excessive upper-spine curvature & relaxed finger curl; (10) verify true dynamic CoM stability; (11) differentiate underlying skin/surface heterogeneity between age-63 visceral male & younger gluteofemoral female; (12) verify whole-body static equilibrium consistency of the claimed `180 N` wall-lean contact force!
- **Core Architectural Mandate (Move Away from Manual Sculpting → Explicit Anatomical Causality)**:
  - Model surface geometry strictly as $\mathbf{x}_{\text{skin}} = \Phi(\boldsymbol\beta, \mathbf{q}, \dot{\mathbf{q}}, \mathbf{a}, \mathbf{f}_c, \mathbf{z}_t)$ — **two identical skeletal poses $\mathbf{q}$ MUST produce visibly and measurably different surface geometries depending on whether the person is relaxed, actively exerting force ($\mathbf{a}$), externally supported ($\mathbf{f}_c$), or carrying time-dependent tissue/respiratory state ($\mathbf{z}_t$).**
  - Prioritize **physiological specificity** (distinct anatomy even when relaxed, untrained, elderly, or carrying substantial adipose tissue) and leverage `Super-Cognition-Labs/IHM-1` (`Z-Anatomy` 495 muscles / 2,581 surfaces, `OpenSim` 4,480 path points, `NHANES` 9,254 subjects, `JOS-3` 85 thermal nodes).
- **Required 9-Experiment Mechanically Diagnostic Validation Suite** (replace pretty static poses with causal mechanical diagnostics!):
  1. Progressive biceps contraction under increasing external resistance (identical elbow angle $\mathbf{q}$, varying load & activation $\mathbf{a}$).
  2. Abdominal & thoracic deformation across full respiratory cycles.
  3. Walking, running, jumping, and landing in slow motion (100% live Rapier3D dynamic ground-reaction trajectories, zero kinematic root placement).
  4. Asymmetric lifting of increasingly heavy objects (visible spinal/hip/glute-med/limb loading shifts).
  5. Soft-tissue compression against **both curved and planar** rigid surfaces.
  6. Passive limb movement (externally lifted) vs. active muscular movement (identical $\mathbf{q}(t)$, different $\mathbf{a}$).
  7. Gravitational tissue redistribution between **standing, supine, and prone** configurations.
  8. Identical tasks performed across **hundreds of independently sampled NHANES/parametric anatomies** ($\boldsymbol\beta$).
  9. Inverse-dynamics, ground-reaction-force (GRF), and plantar/seated pressure-distribution comparisons against **empirical human biomechanics data**.

### P3 — Full General-Purpose `WorldSim` Showcase Video & Frontier Embodied Benchmark Push
- Once P0 + P1 land, render a flagship **`worldsim_showcase.mp4`** (100% live physics, zero static cuts, 24 kHz unified modal + Klatt spatial speech audio, `causality_ok: true`, `unattributed: {}`) spanning:
  - Evolved `office-1970s` & `office-2026` (humans organically working, conversing, sitting with real chair compression alongside robots doing real multi-step coding/PR workflows on live Docker Linux OS),
  - Evolved `warehouse` & Factory D `fulfilment-center` (AMR/forklift/humanoid pallet & tote handoffs, clerk scanning, real inventory ledger),
  - `datacenter-hotswap` (NVMe sled swap + thermal/acoustic fan/servo hum),
  - `piano_conservatory`, `wet_lab_clinic`, `written_exam_hall`, `electronics_workbench`, and `social_coworking`,
  - Multi-robot parallel grid + empirical benchmark dashboard.
- Use `gb10-1` GPU to close the final held-out native GLB transfer case (`26/27 → 27/27`) and train multi-modal (vision + binaural audio + proprioception) generalist policies across the evolved worlds.

---

## 4. Verification & Hygiene Checklist (Required Before Handing Back)

1. **Upstream Node Suite** (`~/Code/worldsim/core`):
   ```bash
   cd ~/Code/worldsim && node --test core/packages/domain/world/__tests__/*.test.mjs
   # Also verify standalone core CI (no downstream benchmarks/results dependency):
   cd ~/Code/worldsim/core && pnpm --filter @commandagi/world test
   ```
2. **Downstream Python Suite** (`~/Code/worldsim`):
   ```bash
   cd ~/Code/worldsim && .venv/bin/pytest -q
   ```
3. **Mandatory Visual Audit**: Inspect every rendered still and extracted video keyframes with your vision tool before declaring visual/biomechanical work done. Check specifically for floating feet, interpenetration, shoulder/hip pinching, black voids, coarse hair/brow alpha, and unnatural pose stiffness.
4. **Honest Ledger & Clean Git**:
   - Append your changes, quantitative numbers, and negative results/unresolved limits to `CONTRIBUTIONS.md` and update `HANDOFF.md`.
   - Commit & push `CommandAGI/commandagi-core-public` first, then bump `core` submodule and push `CommandAGI/worldsim`.
   - Sync `gb10-1` and `gb10-direct` (`~/work/worldsim`) and verify **both** GitHub Actions CI workflows pass (`gh run watch`).
   - **Never** modify `/Users/jacob/Code/commandagi`.
