# Multi-Agent Engineering Contribution Log

Chronological ledger tracking every major contribution across **Antigravity** and **Codex Astra-6.3** in both `CommandAGI/commandagi-core-public` (`core/`) and `CommandAGI/embodied-computer-world`. Update this file on every handoff or milestone so all agents share exact provenance and verified numbers.

---

## Timeline

### 2026-12-13 — Wave 1 & 2: Generalized Multi-Domain Kernel, 13 Varied Environments, Benchmarks & Multiscale (`Antigravity`)
- **Commits:** `core` @ `90ff9d8`, `embodied-computer-world` @ `98e80b2` (both remote CI green).
- **Upstream (`core/packages/domain/world/`):**
  - `physical-mechanics.js`: 17-material SI table, Stribeck anisotropic friction + Archard wear, `ElasticTendonCable`, `ThinShellPaperSheet`, exact MNA `solveDcCircuit`, `ThermalNodeModel`, `FluidTransferModel`, `CausalityAuditor`.
  - `modal-acoustics.js`: `< 0.01%`-verified Kirchhoff-Love plates, Euler-Bernoulli beams, Mersenne+Fletcher stiff strings, Bessel membranes, Helmholtz cavities, `CoupledPianoAcousticModel` (sympathetic string resonance + spruce soundboard), `ModalAcousticEngine` (HRTF + ITD + directional mic).
  - `surface-writing.js`: strict-causality pen/pencil/eraser deposition, Archard wear, velocity starvation/pooling, wet-ink smearing, rubber abrasion erasure, pure RGB raster export & connected-component extraction.
  - `parametric-cad.js` & `parametric-assets.js`: exact divergence-theorem `computeMeshMassProperties`, `bicubicPatchMesh`, `subdivideLoop`, `convexHullPoints`, and 16 new watertight B-rep assets (piano, pencil, eraser, spiral exam notebook, Phillips screwdriver, 830-pt breadboard, analytical balance, optical microscope, articulated cabinet/door/drawer).
  - `interactive-mechanisms.js`: `AcousticPianoMechanism`, `WrittenExamMechanism`, `ElectronicsWorkbenchMechanism`, `ScientificLabMechanism`, `EverydayArticulatedMechanism`, `DomainMechanismSuite`.
  - `workplace-suite.js`: eliminated single-desk copy-paste; built 13 genuinely distinct, 0-violation grounded environments.
- **Downstream (`embodied-computer-world/`):**
  - `benchmarks.py` (6 independent non-cheating physical evaluators, `DomainRandomizer`, disjoint splits across 21 robots / 13 environments / 24 tasks), `multiscale.py` (`FidelityProfile`, `ParallelEmbodiedVecEnv`, `benchmark_pareto_curve`), `tests/test_adversarial_and_generalization.py`, and initial `sim_host/` + WebGL wiring.

### 2026-12-13 — Live 14-Clip Rollout Pipeline, Unified Sim Audio, Realism Polish & BC Transfer (`Codex Astra-6.3`)
- **Commits:** `core` @ `ab05c75` & `c5a7752`; `embodied-computer-world` @ `4018258` & `10325b7` (44/44 tests passing locally).
- **Upstream (`core/`):**
  - `workplace-hardware.js`: physical piano sustain pedal hinge, passive drafting guide, eraser grip, open balance pan & 50 g weight, pipette plunger, breadboard jumper, driver bushing, threaded fastener, cabinet pulls, and paired FR3 nylon `typingProbes()` with matching collision hulls/mass/inertia.
  - `contact-audio.js` & `contact-trace.js`: unified real-time modal/contact stereo audio synthesis inside the simulator host and actuator-to-transducer `ContactTrace` instrumentation (`linked` vs `unattributed`).
  - `workplace-extensions.js`: drum kit (`DrumKit`), oil painting (`OilPainting`), and datacenter NVMe sled bay (`NvmeBay`) mechanism bindings.
  - `sim-robots.js`, `sim-engine.js`, `sim-humanoid.js`, `scene-render.js`: servo effort exposure, per-contact-point instrumentation, calmer human gesture amplitudes, CPU translucent/vertex-color rendering.
- **Downstream (`embodied-computer-world/`):**
  - `demo_policy.py` (`WorkplaceController`), `tool_policy.py` (`erase`, `turn_screw`), `everyday_policy.py` (`cabinet`).
  - `sim_host/webgl_studio.html` & `webgl_renderer.mjs`: Three.js PMREM IBL reflections, SSAO, procedural normal/roughness bump maps, exterior architectural window depth, printed sheet music, trading charts, switch plates/outlets, live paper/LED/dimming updates.
  - `sim_host/polyhaven.mjs`: verified MD5/glTF-packing CC0 Poly Haven asset resolver.
  - `examples/render_frontier_walkthrough.py`, `examples/profile_frontier.py`, `examples/train_contact_bc.py`, `HANDOFF-ROLLOUTS.md`, `IMPLEMENTATION.md`, and 5 new test files (`test_physical_rollouts.py`, `test_tool_policy.py`, `test_everyday_policy.py`, `test_extension_contacts.py`, `test_webgl_studio.py`).
  - Recorded `walkthrough-preview.mp4` (`107.65 s` CPU preview), pushed state-only `rl_fast` to `173.0 steps/s`, and ran initial space-bar BC smoke transfer (`5/5` held-out desktops, `5/11` reduced robots).

### 2026-12-13 — Takeover Wave: G1 Precision & Cabinet Reach, `338 steps/s` Core Speed, Per-Joint Provenance, Extension Robot Rollouts, Multi-Seed Native Transfer & Production GPU WebGL + Docker Linux Video (`Antigravity`)
- **Upstream (`core/`):**
  - `packages/domain/world/g1-computer-reach.js`: tucked Dex3 non-typing fingers (`middle`, `thumb`) `+43..+88 mm` clear of key plane, fixed left-hand palm mirroring, added honest proprioceptive P+I fingertip-position closed-loop feedback and refined wrist/arm gains & IK solver (`iterations: 36`).
  - `packages/runtime/adapters/sim-engine.js`: physically exact sleep/wake gating for stationary one-way `granular` dust particle sets, integer pair-key contact filtering, fast `_jointTurn`/`_jointSlide` unwrapping, and layout-keyed `_frameCache` — cutting state-only `rl_fast` step time from `5.78 ms` -> **`3.07 ms`** (**`338.1 steps/s`** mean single-worker, **`732.2 steps/s`** across 8 workers, `0 ULP` exact joint parity).
  - `packages/domain/world/contact-trace.js`: per-joint torque/effort attribution (`joints`, `topJoint`, `topEffort`, `totalNorm`) on causal `joint_effort` events and clean separation of `passive` settling/gravity-rest edges from unexpected `unattributed` outputs.
  - `packages/domain/world/workplace-extensions.js`: added passive wet-lab pipette rail + balanced coaxial microscope focus knob (`computeMicroscopeFocus`), plus generalizable 6-DoF articulated arm + DLS IK helpers and self-contained robot rollout runners for drum kit, oil painting, and NVMe hot-swap sled exchange.
- **Downstream (`embodied-computer-world/`):**
  - `demo_policy.py` & `everyday_policy.py`:
    - **G1 `H` typing precision:** improved from **0/4 desks** (`17–30 mm` error) to **4/4 desks hitting `h`** (`0.73–3.39 mm` error; 100% isolated `['h']` on `datacenter_noc` & `social_coworking`, plus `['g','h']` on `office_1970s` and `['h','j']` on `warehouse_dispatch`).
    - **G1 Piano C4 isolation:** reduced accidental extra notes from **8 -> `0`** (pure isolated C4, `6.69 mm` travel, `1.037 m/s`, `linked = {'piano_note': 1}`); added honest `sustain_pedal_reachable()` audit documenting `walk.onnx` BalanceStand lock.
    - **G1 Everyday Cabinet:** improved peak door opening from **`13.4°` -> `76.2°`** (circular hinge-arc pull) and drawer slide from **`162.7 mm` -> `300.0 mm`** (full rail travel) while flipping the circuit-coupled wall light switch OFF (`-0.350 rad`, `intensity = 0`).
  - `extension_policies.py` & `tests/test_extension_rollouts.py`: end-to-end robot rollouts for wet-lab FR3 micropipette (`174.43 µL`, `1.48e-21 m³` conservation error) + optical microscope focus (`focusScore = 0.956`), drum kit (`188 Hz` snare / `228 Hz` tom), oil painting (`18,212` painted pixels, `score = 1.0`), and NVMe hot-swap (`3.39 mm` seat error, `score = 1.0`) — all with `0`-output hover controls and `causality_ok = True`.
  - `examples/train_contact_bc.py` & `benchmarks/results/transfer.json`: expanded to **84 rollouts across 3 seeds** (`[88, 101, 202]`, 100% causality pass): `15/15 (100%)` held-out desktop environments (native FR3), `15/33 (45.5%)` reduced models (`native_device: false`), and honest **`0/27 (0.0%)`** zero-shot cross-embodiment transfer across **9 held-out native GLB URDF robots** (`native_device: true`).
  - `sim_host/polyhaven.mjs` & `tests/webgl_studio.mjs`: fixed Poly Haven capitalized `Diffuse`/`Rough` manifest keys (verified live 1k CC0 download: `diff 1.23 MB`, `rough 878 KB`, `nor_gl 887 KB`) and `ProgressEvent` Node VM shim.
  - **Production GPU WebGL PBR + Live Docker Linux Render:** ran `examples/render_frontier_walkthrough.py --jobs 2` end-to-end (`walkthrough.mp4`: `118.95 s`, `1280×720` H.264 + 24 kHz stereo AAC, `22.36 MB`), visually inspected all key GPU PBR + live Xfce Linux desktop frames, verified **48/48 `pytest` passing**, pushed both repos, and verified remote CI green.
