# Engineering handoff for the 13-preset rollout

## Current live rollout · 2026-12-14

Use local WorldSim `fa9dd75` and shared core `cb1331d`. The Python SDK lists 11 flagship presets in addition to the original 13. In the office scenes, the catalog provides positions and appearance. The runtime supplies goal selection, perceptual cues, live bodies, clothing and 74-muscle coordination. See [current handoff](HANDOFF.md) for validation and publication state.

### Repeat the checks

Run from the WorldSim root. The evaluation command creates its output exclusively. Use a fresh directory. For timing checks, wait until the render queues have drained.

```sh
D=$(mktemp -d preview_frames/inspection.XXXXXX)
node --test --test-concurrency=1 core/packages/domain/world/__tests__/*.test.mjs
node --test --test-concurrency=1 tests/{blender-export,webgl_studio,office-population,logistics-population}.mjs
.venv/bin/pytest -q
node examples/evaluate_live_motors.mjs "$D/industry.jsonl" 200 office-1970s office-1980s office-1990s office-2000s office-2010s office-2020s office-2026 fulfilment-center warehouse datacenter-hotswap
node examples/evaluate_live_motors.mjs "$D/logistics.jsonl" 200 logistics-hall
node ../commandagi/scripts/workbench/cad/logistics-inspection.mjs --check sim_host/logistics-layout.json
c++ -O3 -std=c++17 -pthread scripts/film/trace.cpp -o "$D/trace"
c++ -O3 -std=c++17 -pthread tests/film-materials.cpp -o "$D/materials" && "$D/materials"
node scripts/film/inspection.mjs "$D/aisle" 92
"$D/trace" "$D/aisle.bin" "$D/aisle.ppm" 1920 1080 80 6 8
ffmpeg -v error -i "$D/aisle.ppm" "$D/aisle.png"
node scripts/film/render.mjs "$D/trace" "$D" seat 1280 24 80
```

The existing local `preview_frames/astra/sweep.jsonl` covers 130 worker rollouts. Cleo loaded the chair for 160/200 ticks in both 2026 trials. The peak loads were about 576 and 579 N. The 1970s filing aisle previously trapped Eli's foot. After reserving a turning step the two trials covered 4.41 and 4.43 m without a fall. Similar average upper-body speeds with and without motor edits do not establish a perceptual improvement.

Use `preview_frames/astra/logistics-final.jsonl` for the final 48 worker rollouts. The earlier `logistics-check.jsonl` recorded a visual/collider mismatch at the north wall. The projecting conduit and brackets now have a separate contact volume. The floor tests include a static integrity assertion and a live multi-axis shoulder check. The earlier `arm.log` captures an unwanted hand switch and shelf contact. `arm3.log` shows the corrected reference, stance and measured endpoint.

The film importer in the sibling repository expects the reviewed files under `preview_frames/astra/`. Never combine old frames with a changed controller. The current inspection capture is a still. The seat capture includes a 24 kHz stereo source. Its web encodes are silent.

## Earlier rollout and API reference

Read [current status and outstanding checks](HANDOFF.md) first. Local worldsim `8b14097` pins core `b74f241`. The 13 original presets are joined by `office-1970s`, `office-2020s`, `office-2026`, `warehouse`, `datacenter-hotswap` and `fulfilment-center`. All six passed the local scene audit. The audit checks scene construction and causality. Full task completion is still open.

### Live controls

After reset, use an agent present in the selected scene. For example, in a scene with Maya, set a blend and issue a world-space goal in metres. Advance with normal environment steps.

```python
env.program_human("maya", strength=0.7, mix={"reach": 0.8, "rest": 0.2})
env.set_human_task("maya", "reach", position_m=[0.71, 0.90, 1.19])
```

Omit `mix` for automatic selection. Use `strength=0` for the frozen base. Supported edits are `reach`, `speak`, `yield` and `rest`. Other goals include `approach_station`, `inspect_target`, `use_seat` with a nearby aligned `seat_id`, `stand` and `clear`. Reset clears overrides. In `warehouse`, repeated `env.step_lift(travel_m)` calls advance one control interval each toward the carriage target (0–1.5 m).

### Reproduce from /Users/jacob/Code/worldsim

Run tests before the CPU-heavy jobs. Choose fresh output names on subsequent runs. Each search starts over. The saved local files under `preview_frames/fidelity/` contain `best.params` at generation 8200 for `gait.json`, 2138 for `seating.json` and 782 for `loading.json`. To evaluate the existing candidate immediately, skip the searches and replace `loading-next.json` with `loading.json` in the last command.

```sh
node --test core/packages/domain/world/__tests__/*.test.mjs
(cd core && PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false npm_config_manage_package_manager_versions=false pnpm --config.verify-deps-before-run=false --filter @commandagi/world test)
node --test tests/webgl_studio.mjs
.venv/bin/pytest -q

D=preview_frames/fidelity
mkdir -p "$D"
node examples/evaluate_live_motors.mjs "$D/motors-next.jsonl" 200
node examples/anatomy_cohort.mjs "$D/cohort-next.jsonl" 256
node examples/tune_walking.mjs 10000 "$D/gait-next.json"
node examples/tune_seating.mjs 3600 "$D/seating-next.json"
node examples/tune_loading.mjs "$D/loading-next.json" 1600
node examples/force_plate.mjs "$D/plate-next.json" "$D/loading-next.json" 10
```

### Film review

The local [preview](preview_frames/fidelity/worldsim_preview.mp4) has 168 frames at 20 Hz, 800 × 450, with 24 kHz stereo. It uses conversation (48), aisle (first 40), datacenter (32) and lift (48). Every selected timeline row passed its causality check with zero unattributed events. Stills and extracted keyframes were inspected. The aisle batch stopped early with 41 recorded rows. Exclude the older seat-v1 take because the jacket crossed the face. The drape fix is visible in [hand364.png](preview_frames/fidelity/hand364.png). The replacement seat sequence was interrupted. Render it first in a fresh directory, then inspect the whole transfer.

```sh
mkdir -p preview_frames
clang++ -O3 -std=c++17 -pthread scripts/film/trace.cpp -o preview_frames/trace5
node scripts/film/render.mjs preview_frames/trace5 preview_frames/review seat 800 17
```

Remaining shots include `piano`, `clinic`, `exam`, `electronics`, `office`, `warehouse` and `fulfilment`. The preview and search checkpoints are local only. Tracked benchmark summaries are in `benchmarks/results/`.

---

## Historical 13-preset rollout

Read this alongside the [measured results and reproduction instructions](IMPLEMENTATION.md) and the shared [multi-agent contribution log](CONTRIBUTIONS.md). The original local `HANDOFF.md` describes the initial pre-rollout state.

## Repository state

| Repository | Starting revision | Astra-6.3 revisions | Antigravity takeover | Status |
| --- | --- | --- | --- | --- |
| `core` (`CommandAGI/commandagi-core-public`) | `90ff9d8` | `ab05c75`, `c5a7752` | Precision G1 reach, `338 steps/s` `sim-engine.js`, per-joint `contact-trace.js`, robot extension rollouts (`workplace-extensions.js`) | Pushed & CI verified |
| `embodied-computer-world` | `98e80b2` | `4018258`, `10325b7` | Production GPU WebGL PBR + Docker Linux `walkthrough.mp4`, `48/48` tests, multi-seed native transfer, Poly Haven live fix | Pushed & CI verified |

The downstream commit pins `core` at `c5a7752`. These commits were local at handoff. Preserve the submodule checkout. A fresh clone from the remotes cannot reproduce this work until the core revisions are available there. Publish core first if publication is authorized. The private CommandAGI checkout was used read-only.

## Downstream handoff

| Priority and files | What changed and where to continue |
| --- | --- |
| P0 · `embodied_computer_world/__init__.py`, `demo_policy.py` | Import `WorkplaceController` from the package. Initialize with `WorkplaceController(env, *env.reset(seed=42))`. Consume generators yielding phase, observation and info. `computer()` drives G1. `type_and_drag()` uses FR3 with `typing_probes=True`. `keyboard_mouse()` is the space-bar baseline. Use `lab_station="lims"` for typing at the clinic and the default balance mount for `weigh()`. |
| P0 · `tool_policy.py`, `everyday_policy.py` | Run `draw()` then `erase()` in one episode with `drafting_guide=True`. Run `press_switch()` then `turn_screw(seat=True)` for full travel. The movie uses the short sweep. `cabinet()` hooks the door, flips the switch and pulls the drawer in one G1 run. Preserve the measured peaks as well as the final pose because the mechanisms can return. |
| P0–P1 · `env.py`, `sim_client.py`, `sim_host/commandagi_sim_host.mjs` | The RPC carries gripper, tool-axis and relative wrist commands, fixture options and stereo PCM. The host reads FK, joint motion, mouse lift, contact forces, slip and tool offsets. It steps mechanisms and renders sound between physics ticks. Python derives observation and recording rates from that block. `monitor_frame()` returns the queued desktop image. `get_paper_rgb()` reads the notebook or canvas. Keep hardware telemetry and causal evidence in `info`. |
| P0 · `examples/render_frontier_walkthrough.py` | The job list records 14 clips. Camera changes preserve the simulation clock. The script grades notebook RGB and composes the multirobot grid and benchmark overlays. The default production path requires Linux and WebGL. Only use `--reuse` when cached episodes still match the code, assets and settings. |
| P2 · `sim_host/webgl_renderer.mjs`, `webgl_studio.html`, `polyhaven.mjs` | Chrome receives the scene, screen buffers, skinned meshes, writing texture, MNA LED states and light level. Review PMREM, roughness and bump, SSAO, focus, printed surfaces, exposure and reset cleanup on a GPU. The opt-in asset path verifies downloads and packs glTF sidecars. The default lookup uses cache and procedural assets. |
| P2 · `sim_host/workstation_renderer.mjs` | CPU render path for skinned humans, fixture artwork, LED intensity, paper and canvas projection, room dimming and detail cameras. Check the wrist during pickup and glass occlusion at the pan when changing cameras. |
| P4 · `benchmarks.py`, `multiscale.py` | Corrected the preset partition and fixture compatibility. Check `environment_held_out` separately from the task split. Headless runs skip image and desktop work while preserving observation shapes. Keep robot morphology and action sequences matched when comparing tiers. |
| P4 · `examples/profile_frontier.py`, `examples/train_contact_bc.py` | Run the profiler and the LeRobot BC experiment before composing the movie. The policy uses calibrated key-relative position and phase. The FR3 typing probes belong to the scripted movie controller. The BC experiment trains a Panda on the space bar. |

## Upstream handoff

Paths below are under `core/packages/domain/world/` except the simulator adapter.

| Files | Responsibilities and review points |
| --- | --- |
| `workplace-suite.js`, `parametric-assets.js` | Assemble distinct furniture, room details, CRT shroud, piano keys, exam surface, cabinet pulls, open balance and LED positions. Check key return preload and contact geometry whenever a CAD origin changes. |
| `workplace-hardware.js` | Installs the pedal hinge, optional drawing guide, eraser grip, pan, weight, plunger, jumper, driver bushing, threaded fastener and cabinet colliders. `typingProbes()` copies the device definition and adjusts the tool point and finger inertias. Keep the rendered probes aligned with the jaw hulls. |
| `interactive-mechanisms.js`, `workplace-extensions.js` | Map body pose and named contact reports to the piano, paper, circuits, lab, cabinet, drums, oil painting and NVMe sleds. Keep force lookup by report ID for individual surfaces and by body ID for existing mechanisms. Test passive settling separately from robot actions. |
| `contact-audio.js`, `contact-trace.js` | Register modal sources on demand and excite them from impacts and slip. Trace measured actuator contact through transducer edges. Inspect both `linked` and `unattributed` counts. The 40 ms matching window is an attribution heuristic. |
| `sim-robots.js`, `core/packages/runtime/adapters/sim-engine.js` | Expose servo effort and optional contact-point instrumentation before aggregate reports lose pair identity. Recheck impulse units and native gripper reactions after solver changes. |
| `g1-computer-reach.js`, `sim-humanoid.js`, `scene-render.js` | Computer reaches use distal geometry and a wrist-frame conversion. The host uses a separate live Jacobian path for piano and cabinet. Human gesture amplitudes were reduced. CPU rendering supports mesh vertex colors and approximate translucent surfaces. Keep human balance joint-driven. |

## Verification and artifacts

The implementation run passed **44 tests** and grounding checks on all 13 presets. Confirm device-backed tests ran when comparing another machine. Missing manufacturer devices can cause skips.

| Coverage | Test entry points under `tests/` |
| --- | --- |
| C4 threshold, audio identity, pan placement, keyboard, drag, typing probes and split compatibility | `test_physical_rollouts.py` |
| Full screw seating, release and graphite removal | `test_tool_policy.py` |
| Cabinet motion, toggle and electrical state | `test_everyday_policy.py` |
| Drum, brush, palette and sled contacts | `test_extension_contacts.py`, `extension-contacts.mjs` |
| Offline Three.js scene setup, framebuffer uploads and simulated asset downloads | `test_webgl_studio.py`, `webgl_studio.mjs`, `polyhaven.mjs` |

The [README](README.md) gives the entry commands. Under `benchmarks/results/`, `rollouts.json` and `walkthrough.jpg` describe the preview. `pareto.json`, `tiers.csv`, `parallel_scaling.csv` and `throughput.jpg` contain timings and divergence. `space_policy.npz`, `transfer.json` and `transfer-original-split.json` preserve the policy and both evaluations.

The MP4s, frame caches and `episodes/space` are ignored by Git. The local `walkthrough.mp4` is a copy of `walkthrough-preview.mp4`. The prior slideshow is in `preview_frames/original-slideshow.mp4`. Preserve the preview report before a production render, which overwrites `rollouts.json` and `walkthrough.mp4`.

## Next work in priority order (post-takeover status)

1. **Completed (`Antigravity`):** Production GPU WebGL PBR + live Docker Linux render (`walkthrough.mp4`, `118.95 s`, `1280×720` + 24 kHz stereo, visually verified), live Poly Haven CC0 `Diffuse`/`Rough`/`nor_gl`/`glb` download fix, **48/48 `pytest` passing**, pushed & remote CI verified on both repos.
2. **Completed / Remaining Precision & Provenance:**
   - **Done:** G1 now hits `H` on **4/4 G1 desks** (100% isolated `['h']` on `datacenter_noc` & `social_coworking` in standalone checks; `['g','h']` / `['h','j']` on the other desks), isolates **C4 (`midi=60`) with `0` accidental extra notes** (`6.69 mm`, `1.037 m/s`), and `ContactTrace` records per-joint torque attribution (`topJoint`/`joints`) and separates `passive` settling from `unattributed` edges.
   - **Open:** Eliminate the remaining single adjacent key on `office_1970s`/`warehouse_dispatch`/`datacenter_noc` during full Linux runs, reduce `unattributed.exam_writing` resting-pencil counts in `written_exam_hall`, and enable lower-body/ankle locomotion commands so G1's right foot can physically reach and depress `piano-pedal-sustain` (`28.3 cm` ahead of the locked `walk.onnx` BalanceStand ankle).
3. **Completed / Remaining Physical Reach & Extensions:**
   - **Done:** G1 cabinet rollout now reaches **`76.2°` door** (target `75°`) and **`300.0 mm` drawer** (target `240 mm`) + light OFF; honest robot-driven physical rollouts now run and pass tests for **wet-lab FR3 micropipette (`174.4 µL`) + microscope focus (`0.956`)**, **drum kit**, **oil painting**, and **datacenter NVMe hot-swap sled exchange**.
   - **Open:** Freehand pencil pickup (without passive drafting guide), full 4-turn screw seating inside the main video reel (currently tested in `test_tool_policy.py`), and adding the new wet-lab pipetting/focus & drum/painting/NVMe clips into `render_frontier_walkthrough.py`.
4. **Completed / Remaining Performance & Transfer:**
   - **Done:** Single-worker state-only `rl_fast` reached **`338.1 steps/s`** mean (**`732.2 steps/s`** across 8 workers, `0 ULP` physics parity); multi-seed (3 seeds, 84 rollouts) BC evaluation now explicitly separates `native_device: true` (`15/15` held-out environments, `0/27` across 9 held-out native GLB cross-embodiment robots) from `native_device: false` (`15/33` reduced models).
   - **Open:** Train cross-embodiment / vision-based policies (e.g. Diffusion Policy / VLA / PPO) that actually transfer across held-out **native GLB** robots (`0/27` -> positive transfer) and across non-computer domains (piano, writing, circuits, lab, cabinet).
