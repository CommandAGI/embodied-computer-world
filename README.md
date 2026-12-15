# CommandAGI WorldSim

Offline 3D embodied simulation environments built on [CommandAGI Core](https://github.com/CommandAGI/commandagi-core-public) (`SimEngine` + `@dimforge/rapier3d-compat` WASM).

*(Previously named `embodied-computer-world`; the `embodied_computer_world` Python package and `ecw` CLI remain available as aliases.)*

> **Scope & Honest Status.** All results and benchmarks in this repository are **in simulation** (Rapier3D WASM + CommandAGI `SimEngine` + local Linux/built-in desktop backends) — **no physical robot transfer is claimed here**. Where reduced-order models or approximations are used (e.g., modal acoustics, quasi-static tissue compression, simplified contact proxies), they are documented alongside known limitations in [IMPLEMENTATION.md](IMPLEMENTATION.md) and verified by unit/integration tests.

<p align="center">
  <img src="docs/worldsim-overview.jpg" width="100%" alt="WorldSim simulation outputs: 3-axis tri-dexel machining, developmental plant & pollinator beam coupling, conserved surface material transfer, and wet-lab plate handling" />
  <br />
  <em>Simulated outputs from CommandAGI Core &amp; WorldSim: evolving tri-dexel stock, coupled plant/pollinator beam deflection, conserved graphite/abrasive transfer, and automated wet-lab bench.</em>
</p>

---

## What It Simulates

WorldSim wraps physical robots and articulated human models in desktop, laboratory, machine-shop, warehouse, and studio tasks using only their physical sensors and actuators:

| Subsystem | Current Status | Verification |
| --- | --- | --- |
| **Rigid & articulated dynamics** (`SimEngine` + Rapier3D WASM) | Demonstrated in simulation | Unitree G1 + library robot rollouts, deterministic `.save()`/`.load()` snapshots |
| **Physical computer interaction** (61-key switch travel, friction/dust, 6-DoF cabled mouse, real Linux X11 / built-in OS) | Demonstrated in simulation | Contact-gated keypresses, lift-off distance cutoff, end-to-end typing/mouse tests |
| **Coupled vibration, modal acoustics & thermal/wear coupling** | Calibrated reduced-order models | Energy passivity tests, FEM mode comparison (`< 0.5%` on cantilever reference), stereo PCM output |
| **Biomechanical human model & cloth** (6-layer soft tissue, 74-muscle Hill/QP coordination, NeDO garments) | Calibrated reduced-order models | Volume conservation, gravity/contact deformation, respiratory/gait tests; visual realism still improving |
| **Inverse physics & system identification** (parameter registry, UKF/EnKF, MCMC, active EIG) | Demonstrated on synthetic & public datasets | Synthetic recovery + held-out trajectory checks; empirical calibration against `lerobot` & piano recordings |
| **Real-world sim-to-real transfer** | Unfinished | Not yet validated on physical hardware |

---

## Install (Offline / Local)

```bash
git clone --recursive https://github.com/CommandAGI/worldsim.git
cd worldsim

# 1. Install CommandAGI simulation WASM runtime (@dimforge/rapier3d-compat)
npm install

# 2. Install Python Gymnasium environment
pip install -e ".[dev]"

# 3. Optional: build the local Debian Linux X11 desktop container
docker build -f docker/Dockerfile.linux-desktop -t commandagi/embodied-linux-desktop:latest docker/
```

## Quickstart

```python
from embodied_computer_world import (
    EmbodiedComputerEnv,
    HumanoidCoordinateFrameController,
    RealismConfig,
    TypeTextTask,
)

env = EmbodiedComputerEnv(
    robot="unitree-g1",
    computer="auto",          # Uses local Docker Linux X11 container if built, else BuiltInDesktopBackend
    use_real_meshes=True,
    allow_mesh_download=True, # Downloads & SHA-256 checks manufacturer CAD meshes once into ~/.cache
    task=TypeTextTask("hi", require_enter=False),
    realism=RealismConfig(dust_intensity=0.70, dust_particle_count=130),
)

obs, info = env.reset(seed=42)
# obs["image"]       -> (240, 320, 3) uint8 egocentric head camera RGB
# obs["depth"]       -> (240, 320)    float32 noisy depth (m)
# obs["audio"]       -> (2, 800)      float32 stereo head mic PCM @ 16 kHz
# obs["qpos"/"qvel"] -> quantized noisy joint encoders
# obs["imu"]         -> (10,)         pelvis IMU [gyro, accel, quat]
# obs["mouse_state"] -> (6,)          [x, y, yaw, lift_mm, tracking, local_friction]

ctrl = HumanoidCoordinateFrameController(env)
ctrl.calibrate_coordinate_frame()
ctrl.type_text("hi")
ctrl.operate_mouse(click=True)
env.close()
```

## Running Tests & Demos

```bash
# Core upstream physics/biomechanics/inverse tests
node --test core/packages/domain/world/__tests__/*.test.mjs

# WorldSim Python test suite
pytest -q

# CLI inspection & local preview
ecw robots --category humanoid
ecw demo --robot unitree-g1 --text "hi"
python examples/render_frontier_walkthrough.py --offline-preview
```

## Pluggable Desktop Backends

- **`BuiltInDesktopBackend`**: Self-contained deterministic Python desktop (terminal, editor, forms, virtual FS) for fast headless RL.
- **`ComputaCoSteppedBackend`**: Stepped `unkernel` OS via `computerworld.BrowserComputer(stepped=True)` with virtual-clock lockstep.
- **`CommandAGILocalBackend`**: Local `LocalComputer` talking to `desktop-vm-runtime` without cloud keys.
- **`CommandAGICloudBackend`**: Hosted CommandAGI SDK sessions.
- **LeRobot Recording**: Compatible with `commandagi.lerobot.RecordingWrapper`.

See [IMPLEMENTATION.md](IMPLEMENTATION.md) for rollout details, measured numbers, and known limitations.

## Universal Human & Character Backends

WorldSim and `commandagi-core-public` retarget rigged human/character assets from **11 ecosystems** onto the same 17-segment Rapier physical skeleton, 74-muscle OpenSim MASS actuation, 6-layer soft-tissue solver, ARKit-52 facial morphs, and Digital Human Shaders v2 (10-zone skin SSS/roughness, cavity AO, 4-layer cornea/iris/occlusion/tearline eyes, Kajiya-Kay hair cards, live expression wrinkles):

- **Open / Commercial-Safe Defaults & Generators**: `makehuman_cc0` (CC0-1.0 built-in), [`directed-games/charbaby`](https://github.com/directed-games/charbaby) (MIT local photo-to-3D + CC0 base meshes + Digital Human Shaders v2), [`facebookresearch/MHR`](https://github.com/facebookresearch/MHR) (Meta Momentum Human Rig, Apache-2.0), `anny` (Naver Labs, Apache-2.0), `vrm` (VRM 0.x / 1.0), `rigify` (Blender Rigify / MPFB2 / HumGen3D / MB-Lab).
- **BYO User-Licensed / Research Imports** *(zero proprietary or non-commercial assets bundled)*: Reallusion `cc5` / CC4 (`CC_Base_*` + `Std_*` materials), Unreal `metahuman` (UE5 5-spine + >255-bone `Uint16` rigs), Adobe `mixamo` (`mixamorig:*`), `smplx` / SKEL (non-commercial research), and `generic_glb` (fuzzy + 3D spatial fallback).

```bash
worldsim characters list
worldsim characters doctor
worldsim characters inspect path/to/character.glb
worldsim characters charbaby path/to/reference_photos out/my_char --name my_char
```

```python
from worldsim import WorldSimEnv

env = WorldSimEnv(
    robot="unitree-g1",
    env_preset="social_coworking",
    include_humans=True,
    human_character={"maya": "out/my_char/deliver/my_char.glb", "leo": "path/to/cc5_or_metahuman.glb"},
)
```

## License

MIT — built on [CommandAGI Core](https://github.com/CommandAGI/commandagi-core-public).
