# Physical rollout report

See the [engineering handoff](HANDOFF-ROLLOUTS.md) for the change map, verification coverage and open work in both repositories.

The local `walkthrough.mp4` is the **software preview**. The [frame sheet](benchmarks/results/walkthrough.jpg) shows the recorded scenes, grid and benchmark overlay. The video and stereo tracks both run 107.65 seconds. All 2,153 frames decoded with zero adjacent duplicates. It uses the built-in desktop, software rasterization at 640 × 360 and a 1280 × 720 video composition. It shows 14 runs across 13 environments. The laboratory has separate LIMS and weighing stations. Each clip advances the physics clock at 20 control steps per second. A camera cut within a clip keeps the same episode running. The grid replays aligned portions of nine independent runs.

Docker access and loopback listening were denied in the development sandbox. Headless Chrome could not start. The Linux and WebGL path still needs an end-to-end run with those services available. Offline Three.js tests cover scene setup for every preset with stubbed browser, rasterizer and GPU calls. They cannot establish the image quality of the GPU path.

## Reproduction

Run from the repository root with the submodule checked out, Node 22 or newer, npm dependencies installed and the Python package installed with the dev extras. The movie requires FFmpeg and local device definitions with assets for the FR3, G1 with Dex3 hands, its locomotion policy and the human avatar. Set `ECW_COMMANDAGI_DEVICES_DIR` to the directory of device folders when using a different checkout. The movie refuses reduced robot substitutions. The BC recorder also needs the CommandAGI Python SDK with `commandagi.lerobot.EpisodeRecorder` and PyArrow.

```sh
npm ci
.venv/bin/python -m pip install -e '.[dev,sdk]'
.venv/bin/pytest -q
.venv/bin/python examples/profile_frontier.py
.venv/bin/python examples/train_contact_bc.py
.venv/bin/python examples/render_frontier_walkthrough.py --offline-preview --jobs 4
.venv/bin/python examples/render_frontier_walkthrough.py --jobs 2
```

The last command expects Chrome or Chromium and Docker with the `commandagi/embodied-linux-desktop:latest` image. It writes `walkthrough.mp4`. Preview mode writes `walkthrough-preview.mp4`. The simulator emits one stereo float block per step. The movie uses 1,200 samples per channel per step at 24 kHz and encodes AAC. The grid uses the mean of its nine synchronous tracks. No backing music is added. `--reuse` reuses completed clips in the selected mode and is intended for recomposition only. Run without it after changing scenes or controllers.

Per-step JPEGs, sound arrays and event logs are under `preview_frames/{cpu-live,linux-live}/`. These files, the movie and `episodes/space` are local outputs ignored by Git. [Rollout results](benchmarks/results/rollouts.json) include all physical key downs, mouse movements while a button was held, per-note velocity in m/s and travel in metres, and ranges of mechanism measurements. Rendering again replaces that report.

## Observed outcomes at seed 42

| Task | Observation |
| --- | --- |
| Computer | The FR3 with paired probes typed `hi` and dragged on the modern, trading, clinic, CNC and creative workstations. The G1 moved the mouse with a button held on the retro, warehouse, NOC and coworking desks. It missed the intended H and depressed neighboring keys. A held button during movement does not establish a successful GUI drop. |
| Piano | The requested C4 reached 5.006 mm and 0.0239 m/s. Eight additional note onsets occurred. The physical hinged pedal is coupled to the piano. A G1 foot operation was not demonstrated. |
| Exam | A passive guide supports the pencil while the FR3 pushes the carriage. The live RGB line score peaked at 0.854. The arm grasped a handled eraser and removed some graphite. The guide imposes a straight path and resting pressure can leave a mark. Freehand pencil pickup remains unverified. |
| Electronics | The switch lit the LED at 13.60 mA and it turned off after release. The reel shows a 0.147-turn sweep in a passive driver guide. The longer regression `turn_screw(seat=True)` achieved four turns and 2.029 mm of screw travel using repeated regrips. Set the episode budget to at least 1,400 steps for the test sequence. |
| Laboratory | The FR3 lifted and released the 50 g mass. The pan reading overshot to 55,319 mg and settled at 49,999.99 mg. The readout uses measured normal force and the balance filter. Vessel detection for the plunger uses a geometric volume approximation. Fluid transfer by a robot and microscope focusing have not been demonstrated. |
| Cabinet | The door peaked at 13.4° and the drawer at 163 mm. The MNA circuit switched the light off. The door and drawer fell short of the 75° and 240 mm targets. |
| Additional mechanisms | Separate SimEngine tests exercise the drum membranes, palette, canvas and removal and insertion of NVMe sleds. No complete robot-driven hot swap, painting session or drum performance was recorded. |

## What the checks measure

The controllers use fixture coordinates, measured hardware and joint feedback. They are scripted baselines. These fields stay in `info` and are excluded from agent observations. Native arms use the simulator's joint servos, contact loads and grasp model. The physical demonstrations use an open balance top, a drafting guide, a grip on the eraser, a driver bushing and extended cabinet pulls. Computer probes are opt-in through `typing_probes=True`. The laboratory mount is selected at reset using `lab_station="lims"` or `"balance"`.

The runtime report combines displacement and mechanism checks with a trace of commands, motor effort, contact impulses, transducers and output events. A matching contact within 40 ms provides evidence for an actuator-linked event. This is a temporal attribution rule with aggregate motor effort. It does not prove individual joint causation. Unattributed edges are reported separately, including passive switch settling, resting pencil marks and some mouse button edges. The linkage check covers instrumented edges only. A passing report cannot rule out all penetration or establish that every output was robot-driven.

The host mixes measured contact forces and slip with approximate plate modes, switch transients, rail friction, coupled piano strings and membrane modes. Material classes, housing thicknesses, room dimensions and acoustic gains are estimates. Observations and higher-rate recordings share this signal. The old Python synthesizer remains available as a standalone API. CAD dressing, glass and wires do not all have independent deformable collision geometry. Side screens use illustrative market data. The architectural view is a procedural backdrop. Cache-only Poly Haven lookup is the default. `allow_asset_download=True` opts into downloading selected CC0 assets to `~/.cache/commandagi/polyhaven`. Cache and fallback tests used local fixtures.

## Measurements and transfer

The [throughput plot](benchmarks/results/throughput.jpg), [raw runs](benchmarks/results/pareto.json), [tiers](benchmarks/results/tiers.csv) and [worker results](benchmarks/results/parallel_scaling.csv) cover seeds 7, 42 and 103, 60 steps per run. The benchmark uses matched morphology on the modern desk, state-only mode with blank image and depth arrays, and no camera or desktop rendering. The profile's renderer field is configuration metadata. The timing excludes initialization and reset.

| Profile | Mean steps/s | Mean tip RMSE vs reference |
| --- | ---: | ---: |
| rl_fast | 173.0 | 43.8 mm |
| standard | 48.5 | 15.9 mm |
| high_fidelity | 40.6 | 15.9 mm |
| reference_audit | 29.8 | 0 mm |

Mean aggregate throughput with 1, 2, 4 and 8 workers was 176.9, 332.3, 535.2 and 568.8 steps/s. The 200 steps/s single-worker target remains unmet. These are short local measurements.

The [BC policy](benchmarks/results/space_policy.npz) fits a Gaussian kernel ridge regressor to 126 rows of three recorded Panda demonstrations. It uses end-effector displacement from the calibrated space key and episode phase, with Cartesian servo offsets as actions. Success requires exactly one space press and release with a passing runtime report. At seed 88 it passed validation and all five held-out desktops, and succeeded on 5 of 11 reduced robot models. None of the 11 had native device dynamics in this run. This is a single-task, single-evaluation-seed smoke test.

The [original split results](benchmarks/results/transfer-original-split.json) retain three successful environment trials and two excluded IDs. Four obsolete scene names in the original train and held-out pools could silently select the default office. The [corrected split](benchmarks/results/transfer.json) uses the 13 actual presets, grouping the five single-purpose fixtures with the training environments and reserving five distinct computer desks. The demonstrations used only the modern office. A held-out task requiring a unique fixture may use its training scene. `environment_held_out` distinguishes these cases from environment transfer.
