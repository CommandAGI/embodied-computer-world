# CommandAGI — Generalized Inverse Multiphysics, Active Real-to-Sim Reconstruction & Empirical Fidelity Optimization

**Engineering Report & Quantitative Verification Ledger**  
**Date:** 2026-12-13 / 2026-12-14  
**Repositories:**
- Upstream Open Core: `CommandAGI/commandagi-core-public` (`core/packages/domain/world/`, `core/packages/runtime/adapters/`)
- Downstream Benchmark & Rollout Suite: `CommandAGI/embodied-computer-world`

---

## 1. Architectural Overview & Upstream-First Split

CommandAGI has been extended from a forward multiphysics simulator into a **bidirectional physical inference, active system identification, and real-to-sim reconstruction platform**. All generalizable physical inference primitives, multimodal residuals, optimizers, EIG experiment planners, real-to-sim codecs/adapters, FEM modal solvers, subsystem coupling audits, unified physical/digital transition SysID, and workbench session governance live **upstream in `CommandAGI/commandagi-core-public`** (pure ESM JavaScript, zero external npm dependencies, offline Node >=22 & browser compatible). Downstream `embodied-computer-world` consumes those APIs through `sim_host/inverse_bridge.mjs` and `embodied_computer_world/inverse_physics.py` with **zero duplicated physics, acoustics, FEM, or optimization code in Python**.

| Layer | Upstream Module (`core/`) | Responsibility |
| --- | --- | --- |
| **Typed Parameter Registry** | `packages/domain/world/parameter-registry.js` | Explicit separation of $x(t), u(t), \theta, G, M, w(t), \psi, \hat y(t)$; 8 inverse problem types; 13 SI physical & sensor domains; bounds, priors (`gaussian`, `lognormal`, `uniform`, `truncated_normal`), `sharedGroup` + bounded `instanceDelta` overrides, provenance guards (refuses silent `unknown -> measured`), pure scene extraction/application (`extractParametersFromScene`, `applyParametersToScene`). |
| **Immutable Multimodal Residuals** | `packages/domain/world/observation-residuals.js` | Deep-frozen `ObservationStore` with FIPS 180-4 SHA-256 fingerprints; isolated `AnnotationLayer` with model version & provenance; asynchronous time-series alignment with clock offset/drift, `maxGap`, occlusion & confidence masks; 8 dimensionally normalized modality residuals (SE(3) geodesic, trajectory, pinhole reprojection/depth, IoU+Chamfer silhouette, joint tracking, contact events, radix-2 FFT spectral/decay acoustics, Levenshtein/LCS discrete event order); robust losses (`l2`, `huber`, `cauchy`, `tukey`); `MultimodalObjective`. |
| **Reusable Inverse Engine** | `packages/domain/world/inverse-physics.js` | Snapshot-isolated execution (`snapshotOf`/`loadSnapshot`) with SHA-256 authoritative-state integrity check; `DualNumber` + `forwardAD` where smooth constitutive models genuinely support exact AD; explicit `selectOptimizerForDynamics` (never assumes Rapier is differentiable); 7 bounded deterministic optimizers (`bounded_lm`, `nelder_mead`, `cma_es`, `coarse_to_fine`, `multi_start`, `bayesian_mcmc`, `ensemble_kalman`); Fisher/SVD `analyzeIdentifiability` (raw & scale-normalized conditioning, collinearity, degenerate directions); SHA-256 leakage-guarded `IndependentEvaluator`. |
| **Active System Identification** | `packages/domain/world/active-sysid.js` | $a^* = \arg\max_a \text{EIG}(\theta; y \mid a, \mathcal{D}) / \text{cost}(a)$ via linearized Gaussian Fisher EIG, ensemble mutual information, model-structure disagreement (e.g. Coulomb vs Stribeck), and RBF state-action coverage; 8 standard experiment families; `ExperimentExecutor` tagging `synthetic_recovery` vs `empirical_calibration` and strictly enforcing safety-envelope + human authorization gates for `physical_device` execution. |
| **Real-to-Sim Pipeline** | `packages/domain/world/real-to-sim.js` | Zero-dep MCAP v0 binary codec (`\x89MCAP0\r\n`), LeRobot v2/v3 episode importer, generic timestamped stream importer, 8-stage offline-capable `PerceptionRegistry`, geometric SE(3) articulation inference (`fixed`/`prismatic`/`revolute` via SVD + Rodrigues/pivot fitting), contact inference, and 9-stage `RealToSimPipeline` strictly separating `visualGeometry`, `collisionGeometry`, `inferredSemantics`, and `materialMetadata` (flagging uncalibrated meshes/Gaussian splats with `visualOnlyWarning`). |
| **Coupling Audit & Generalized FEM** | `packages/domain/world/multiphysics-coupling.js`, `packages/domain/world/structural-vibration.js` | Machine-readable 8-edge `SUBSYSTEM_COUPLING_GRAPH` & `auditCouplingGraph`; 3D 4-node constant-strain tetrahedral FEM (`buildTetMeshMatrices`) & Euler-Bernoulli Hermitian cubic beam FEM (`buildBeamMeshMatrices`); exact Cholesky + cyclic Jacobi generalized eigensolver $K\phi_i = \omega_i^2 M\phi_i$ (`solveGeneralizedEigenmodes`); `GeneralizedModalElastodynamics` (exact exponential & Newmark-trapezoidal integrators) + `verifyModalPassivity`; wired directly into `StructuralVibrationEngine.registerGeneralizedMeshStructure`. |
| **Physical & Digital Transition SysID** | `packages/domain/world/digital-sysid.js` | Shared `TransitionSystemIdentifier` over strictly separated representations: `DigitalAppTransitionModel` (ComputaCo GUI/DOM/CLI state graphs), `PhysicalTransitionAdapter` (continuous SI physical state ensembles), and `CoupledPhysicalDigitalBridge`; active query planning, L*-style minimal counterexample discovery & refinement, executable behavioral contract synthesis, and SHA-256 anti-leakage held-out validation. |
| **Inverse-Simulation Workbench** | `packages/runtime/adapters/inverse-workbench.js` | `InverseWorkbenchSession` integrated with versioned scene documents, `sim-snapshot.js`, hash-chained `runStream`, and JSON-RPC 2.0: observation import, scene/visual-collision inspection, parameter selection, rollout residual comparison, isolated calibration, active EIG measurement proposals, **explicit human/operator approval gate** (`approveParameterUpdate` with SHA-256 certificate), fidelity-profile comparison, deterministic calibration replay, and calibrated executable world export. |

---

## 2. Mathematical Formulations

1. **Forward & Observation Model**
   $$x(t+1) = F\bigl(x(t),\, u(t),\, \theta,\, G,\, M,\, w(t)\bigr), \qquad \hat y(t) = H\bigl(x(t),\, \theta,\, \psi\bigr)$$
2. **Dimensionally Normalized Multimodal Objective**
   $$L(\theta) = \sum_{t,m} w_m\, \rho_m\!\Bigl(d_m\bigl(H_m(x_t(\theta)),\, y_{t,m}\bigr)\Bigr) + \lambda R(\theta)$$
   where each residual $d_m$ is normalized by its modality uncertainty $\sigma_m$, $SO(3)$ orientation errors use exact geodesic angle $\Delta\alpha = 2\arccos(\min(1, |q_{\text{sim}} \cdot q_{\text{obs}}|))$, acoustic residuals combine radix-2 FFT log-magnitude spectra, parabolic sub-bin peak frequency error, and exponential envelope decay error, and $R(\theta) = -\log p(\theta)$ encodes typed priors.
3. **Identifiability, Posterior Uncertainty & Active EIG**
   $$F = J^\top W J, \qquad \Sigma_{\text{post}} = (F + \Sigma_0^{-1})^{-1}, \qquad \text{EIG}(a) = \tfrac{1}{2}\log\det\!\bigl(I + \Sigma_{\text{post}} J_a^\top R_a^{-1} J_a\bigr)$$
   $$a^* = \arg\max_a \frac{\text{EIG}(\theta; y \mid a, \mathcal{D})}{\text{cost}(a)}$$
4. **Generalized Elastic Mesh Modal Dynamics & Discrete Passivity**
   $$M\ddot u + C\dot u + Ku = f(t), \qquad K\phi_i = \omega_i^2 M\phi_i, \qquad \Phi^\top M\Phi = I,\; \Phi^\top K\Phi = \Omega^2$$
   $$\ddot q_i + 2\zeta_i\omega_i \dot q_i + \omega_i^2 q_i = \phi_i^\top f(t), \qquad E(t_{k+1}) - E(t_k) \le W_{\text{ext},k} + \epsilon$$

---

## 3. Subsystem Coupling Topology Audit

`auditCouplingGraph(SUBSYSTEM_COUPLING_GRAPH)` passes with **`valid: true`**, **8 audited edges**, **12 subsystems**, **0 SI unit violations**, **0 passivity violations**, and **0 unverified bidirectional edges**:

| Edge | From → To | Coupling Mode | Cadence | Conservation / Passivity |
| --- | --- | --- | --- | --- |
| `rapier_vibration` | `rapier_rigid_articulated` ↔ `structural_vibration` | `staggered_bidirectional` | 240–480 Hz | Modal ODE discrete passivity verified (`max_violation = 0 J`); micro-displacement feedback bounded |
| `vibration_acoustics` | `structural_vibration` → `modal_acoustics` | `one_way_observation` | 240 Hz / 24 kHz | Radiated acoustic power bounded by modal damping dissipation |
| `rapier_nedo_cloth` | `rapier_rigid_articulated` ↔ `nedo_deformable_cloth` | `staggered_bidirectional` | 240 Hz | `pushBodies`/`unpushBodies` impulse reaction transfer; penetration-free cloth contact |
| `rapier_mechanics` | `rapier_rigid_articulated` ↔ `physical_mechanics` | `staggered_bidirectional` | 240 Hz | Stribeck friction dissipative; fluid volume conservation $<10^{-18}\,\text{m}^3$; MNA KCL exact |
| `rapier_writing` | `rapier_rigid_articulated` → `surface_writing` | `one_way_observation` | 240 Hz | Contact-force & velocity driven pigment deposition + Archard tip wear |
| `battery_lifecycle_actuators` | `device_lifecycle_batteries` ↔ `sim_engine_actuators` | `monolithic` | 240 Hz | Exact actuation-time torque gate (`powerScaleFor`); energy conservation residual $0\,\text{J}$ |
| `human_biomechanics_muscles` | `sim_engine_actuators` ↔ `human_biomechanics` | `staggered_bidirectional` | 240 Hz | Dynamic + isometric joint power → SI metabolic expenditure & fatigue torque derating |
| `speech_social_cognition` | `spatial_speech_bus` → `social_cognition` | `one_way_observation` | event / 60 Hz | SNR-gated acoustic propagation; strict epistemic isolation (zero telepathy) |

---

## 4. Quantitative Verification & Benchmark Results

All results below are reproducible via:
- Upstream unit tests (`37/37` passed in `133 ms` under Node 24.22.1): `pnpm --filter @commandagi/world test`
- Downstream CLI benchmark (`3.29 s` total, writes `benchmarks/results/inverse_multiphysics.json`): `.venv/bin/python -m embodied_computer_world.inverse_benchmarks --out benchmarks/results/inverse_multiphysics.json`
- Full downstream pytest suite (`72/72` tests): `.venv/bin/pytest -q`

### 4.1 Section 14 Flagship Vertical Slice (Real Rapier3D WASM `SimEngine`, 240 Hz)
Mechanism: prismatic articulated carriage with unknown `(mass=1.65 kg, stiffness=88.0 N/m, damping=2.15 N·s/m, friction=0.24)`.

| Stage | Normalized Fisher $\kappa(F)$ | Posterior $\operatorname{tr}(\Sigma)$ Reduction | Param Recovery Rel-RMSE | Independent Held-Out Loss | Authoritative State Hash |
| --- | ---: | ---: | ---: | ---: | --- |
| **Passive-Only** (free release) | $6.82 \times 10^8$ *(degenerate $(m,k,c)$ scaling)* | baseline | `26.60%` | `2269.44` | Intact (`true`) |
| **Active EIG Acquisition** (`controlled_load_step_18N`, `EIG = 9.90 nats` vs `1.00 nats` redundant) | **`398.9`** (`1,710,300×` drop) | **`99.993%`** | **`0.334%`** (`98.74%` drop) | **`0.1657`** (`99.993%` drop) | Intact (`true`) |

Workbench & governance invariants verified on the vertical slice:
- `IndependentEvaluator` strictly refused training-set SHA-256 reuse (`refused: true`).
- Unapproved calibration did **not** mutate the authoritative scene (`unapproved_scene_still_has_prior_mass: true`).
- Explicit approval (`approveParameterUpdate`) emitted a 64-char SHA-256 certificate, bumped revision `1 → 2`, replayed deterministically (`maxParameterDiff = 0`, `digestMatch = true`), and exported an executable calibrated CommandAGI scene.

### 4.2 All 5 Mandated Inverse-Multiphysics Benchmarks (Section 10 A–E)
> **Important Provenance Distinction:** Every benchmark below is explicitly tagged `evaluation_kind: "synthetic_recovery"` (known-ground-truth simulated observations). Synthetic recovery validates identifiability, optimization convergence, and active experiment design; it is **not** a substitute for real-world empirical calibration, for which each suite embeds a concrete `empirical_calibration_protocol` (sensor requirements, safety envelope, and measurement steps).

| Suite | Selected Active Experiment | EIG (Active vs Redundant) | Clean Rel-RMSE (Passive → Active) | Noisy/Incomplete Rel-RMSE (Passive → Active) | Clean Held-Out Loss (Passive → Active) | Noisy Held-Out Loss (Passive → Active) | Anti-Leakage Guard |
| --- | --- | ---: | ---: | ---: | ---: | ---: | :---: |
| **A. Keyboard & Mouse** | `kb_active_fast_stribeck` | 6.46 vs 0.70 nats | 2.44% → **0.04%** | 34.57% → **0.44%** | 6.89 → **0.00** | 1403.35 → **2.51** | Refused |
| **B. Piano Acoustics** | `piano_active_sympathetic_octave` | 2.68 vs 0.67 nats | 67.82% → **1.06%** | 34.90% → **10.20%** | 10969.9 → **4.58** | 69.15 → **26.25** | Refused |
| **C. Articulated Cabinet/Drawer** | `drawer_active_dynamic_pull_release` | 8.63 vs 2.73 nats | 4.16% → **0.04%** | 12.29% → **0.97%** | 619.1 → **0.0018** | 1325.1 → **6.09** | Refused |
| **D. Robot Dynamics & Vibration** | `robot_active_chirp_saturate_impact` | 7.05 vs 0.49 nats | 29.30% → **0.04%** | 29.30% → **1.48%** | 5939.9 → **0.08** | 6135.8 → **229.81** | Refused |
| **E. Scientific & Industrial** | `sci_active_multi_voltage_meniscus_calweight` | 10.75 vs 1.38 nats | 26.23% → **0.0008%** | 30.47% → **15.49%** | 12331.3 → **0.00** | 12429.9 → **387.24** | Refused |

### 4.3 Generalized FEM Modal Accuracy, Passivity, Real-to-Sim & Digital SysID
- **Euler-Bernoulli Cantilever Steel Beam FEM (12 elements vs analytical $\beta_n L$):** Mode 1 error **`0.00004%`**, Mode 2 **`0.00161%`**, Mode 3 **`0.01242%`**; $M$-orthogonality $5.5 \times 10^{-16}$.
- **3D Tetrahedral FEM Elastic Bar:** Mode 1 error **`0.0671%`** (cantilever box axial bar `0.149%`), volume conservation $1.9 \times 10^{-15}$, $M$-orthogonality $2.2 \times 10^{-16}$.
- **Modal Passivity:** Undamped free-oscillation energy drift $4.0 \times 10^{-15}$; damped forced Newmark-trapezoidal excitation `max_violation = 0 J`.
- **Real-to-Sim (`real_to_sim_demo`):** MCAP v0 binary round-trip (`3527 B`, `24` messages, exact `\x89MCAP0\r\n` magic); LeRobot v2 episode import (`24` frames, `state_dim=6`); SE(3) prismatic drawer recovery (`axis_error = 0.078°`, `travel_error = 0.217 mm`); `visualOnlyWarning = true` on uncalibrated Gaussian splat prop.
- **Physical + Digital Transition SysID (`digital_sysid_demo`):** L* counterexample discovery exposed hidden `error_modal` on dirty-export (`counterexamples_found = 2`), synthesized 7-rule executable behavioral contract (`accuracy = 1.0`, `coverage = 1.0`, anti-leakage guard verified), and coupled physical keystroke mechanics → digital OS transition cleanly with strict domain separation.
- **Physical-Device Safety Gate (`safety_gate_check`):** `ExperimentExecutor` refused missing authorization, unverified e-stop, force-limit excess (`45 N > 25 N`), and workspace-bounds violation while passing authorized in-envelope execution.

---

## 5. Honest Limitations, Negative Results & Next Research Directions

### Recorded Negative Results & Failure Cases
1. **Unidentifiable fluid resistance under missing pressure modality (Benchmark E):** Dropping the inline pipette pressure transducer in the noisy/incomplete variant leaves `pipette.fluid_resistance` structurally unidentifiable from delivered volume alone (active rel-RMSE plateaus at `15.49%` vs `0.0008%` clean).
2. **Band-limited noisy acoustic damping & sympathetic coupling (Benchmark B):** A single dry key strike supplies zero Fisher information for `piano.sympathetic_coupling`; under 1.2 kHz band-limiting + microphone noise, active recovery remains at `10.20%` rel-RMSE (vs `1.06%` clean).
3. **Time-domain phase local minima in high-frequency lightly damped ringdown (Benchmark D):** Direct time-domain L2 matching on ~65 Hz lightly damped structural IMU ringdown creates oscillatory local minima; switching to frequency/envelope residuals (`spectralAcousticResidual`) is necessary for reliable convergence, and dropping microphone audio increases noisy rel-RMSE from `0.04%` to `1.48%`.
4. **Synthetic vs empirical gap:** No real physical laboratory robot or instrumented keyboard/piano dataset was collected in this offline software pass; all empirical protocols are declared and ready for real hardware adapters once authorized physical measurements are imported.

### Next Highest-Leverage Research Directions
1. **Real Hardware Empirical Calibration Runs:** Import real MCAP / LeRobot recordings from an instrumented SO-101 / FR3 / G1 and real acoustic piano / mechanical keyboard microphone streams to replace `synthetic_recovery` with true `empirical_calibration` and measure sim-to-real transfer gain.
2. **GPU-Batched Parallel Candidate Evaluation on GB10:** Port the `InversePhysicsEngine.evaluateBatch` and CMA-ES / EKI ensemble loops onto parallel workers across `gb10-direct` / `gb10-1` (20-core + NVIDIA GB10) for large-scale contact-rich parameter posteriors and multi-body real-to-sim scene calibration.
3. **Sparse Lanczos / Shift-Invert FEM Eigensolver:** Extend `solveGeneralizedEigenmodes` beyond dense Cholesky + Jacobi ($N \lesssim 300$ DOFs) to sparse shift-invert Lanczos / ARPACK-style subspace iteration for high-resolution 3D B-rep meshes ($N > 10^4$ DOFs).
4. **Online Recursive State-Parameter Filtering:** Extend `InversePhysicsEngine` to sliding-window UKF/EnKF online adaptation during live embodied rollouts (e.g., adapting to changing tool wear, payload mass, or thermal actuator derating mid-episode).
