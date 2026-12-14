# CommandAGI WorldSim

*(Formerly `embodied-computer-world`; the legacy `embodied_computer_world` Python namespace and CLI `ecw` remain supported as drop-in aliases.)*

**General-Purpose 3D Physically Grounded Embodied World Simulator — powered 100% offline by the open-source [CommandAGI Core](https://github.com/CommandAGI/commandagi-core-public) (`SimEngine` + Rapier WASM + coupled multiphysics + GPU WebGL PBR) — ZERO MuJoCo, ZERO gantry cheating, ZERO cloud API keys required.**

Train and evaluate embodied agents across **computer work, warehouses, factories, data halls, wet labs, music conservatories, written exams, electronics benches, and multi-agent social spaces** — embodying any of **591+ robots** or **6-layer biomechanical humans** under coupled rigid/soft-tissue/vibrational/thermal/acoustic physics.

### Key Capabilities (Upstream Kernel + WorldSim)
- **Unified Bidirectional Multiphysics (`MultiphysicsCoupler`)**: Iterative Gauss-Seidel coupling across Rapier3D rigid/articulated dynamics, volumetric Stable Neo-Hookean soft tissue (with live muscle stiffening), modal/FEM structural vibration compliance, frictional heating ↔ live collider $\mu(T)$ / Andrade viscosity / Archard wear, and electromechanical back-EMF with verified discrete passivity & bit-exact snapshots.
- **Bottom-Up Organic Embodied Humans (`OrganicAgentRuntime`)**: Zero hardcoded scripts/routines across all workplace presets; strictly egocentric FOV + 3D wall occlusion, spatial Klatt speech + acoustic habituation, proxemic yielding, live `NeDO` deformable clothing, `pelvisAssist = false` neuromuscular balance, and pluggable LLM/RL cognitive backends.
- **Inside-Out 6-Layer Biomechanical Anatomy & 74-Muscle OpenSim `MASS` (`anatomical-body.js`, `musculoskeletal-mass.js`, `sparse-pose-tracker.js`)**: Orthogonal multi-dimensional anthropometry (shared across mesh shape, 16-segment mass/inertia, and 74 OpenSim `maxIsometricForceN` scales), volume-preserving anisotropic muscle contraction, superficial tendon tension, gravity shift & damped inertial oscillation, Hertz/Boussinesq contact flattening + lateral Poisson bulge + pressure blanching/hyperemia, deep-squat thigh–calf self-contact, spatially varying biological skin optics, `36.8 µs` 74-muscle neural coordination (`R² = 0.9995`), and `0.026 ms` sub-100K sparse 4-keypoint SE(3) cross-morphology tracking (`2.66 mm` / `0.29°`).
- **Inverse Multiphysics & Empirical Calibration**: Parameter registry, multimodal residuals, parallel Bayesian MCMC (`R-hat <= 1.013`), active EIG SysID, live 240 Hz Rapier3D Online UKF/EnKF adaptation, and real-data calibration (`lerobot/svla_so100_pickplace`, `lerobot/aloha_static_coffee`, `SalamanderGrandPiano`).
- **Flagship Worlds Truth Archive (`archive/2026-12-14/`)**: Immutable snapshot of the 7 decade offices (`office-1970s`..`office-2026`), `warehouse`, `datacenter-hotswap`, `fulfilment-center` (Factory D), and shared realism `kit/` ready to evolve forward on the new kernel.

---

## Why Real-World Realism (Not Easy Shortcuts)?

Most benchmarks give agents clean API calls or cheat with floating Cartesian gantries over pristine keyboards. Real humanoid robots at real desks face messy physics, imperfect sensors, and noisy environments:

| Realism Dimension | What's Simulated Inside CommandAGI `SimEngine` |
|---|---|
| **Real Open-Source CommandAGI Simulator** | Runs `SimEngine` + `@dimforge/rapier3d-compat` WASM + `scene-render.js` directly from the `core/` submodule (`CommandAGI/commandagi-core-public`). Zero MuJoCo, zero OpenGL/OSMesa. |
| **No Gantry Cheating — Real Humanoid Embodiment** | Default robot is the **Unitree G1** standing on the floor (`z = 0`), leaning with its waist and reaching with articulated 7-DoF arms & fingers to type and operate the mouse — plus **all 591 CommandAGI Library robots** (humanoids, dual-arm, arms, dexterous hands on articulated forearms, quadrupeds, mobile manipulators). |
| **Granular Dust & Sticky Mechanical Switches** | Real CommandAGI granular dust particles (`particles: [{ kind: 'granular' }]`) settle on the keyboard, desk & mousepad and scatter on impact. All 61 ANSI keys have variable spring stiffness, variable friction, hysteresis, and per-key dust accumulation that causes gritty drag and gradually sheds with use. |
| **Dynamic 6-DoF Cabled Optical Mouse** | Free-standing 6-DoF mouse (can translate, yaw, tilt, and get bumped askew) with a **variable mousepad friction map** (worn smooth center vs. dusty rough edges), **braided USB cable elastic pullback & yaw torque**, **2.5 mm optical lift-off distance (LOD) cutoff**, and physical LMB/RMB microswitches. |
| **3D Stereo Binaural Microphones (`obs["audio"]`)** | The simulator renders contact impulses, sliding friction and coupled piano strings to a single stereo microphone stream for observations and recordings. |
| **Optical, Depth & Sensor Imperfections** | Wobbling monitor on an elastic stand (desk slams shake the screen!), window glare, glass fingerprints/smudges, z-buffer hand occlusion of the live OS display, Intel RealSense D435i distance-squared noisy depth (`obs["depth"]`), quantized noisy joint encoders, drifting pelvis IMU (`obs["imu"]`), and control bus latency. |

---

## Quick Install (100% Local & Offline)

```bash
git clone --recursive https://github.com/CommandAGI/worldsim.git
cd worldsim

# 1. Install CommandAGI Simulator WASM runtime (@dimforge/rapier3d-compat)
npm install

# 2. Install Python Gymnasium environment (ZERO MuJoCo, ZERO OpenGL!)
pip install -e ".[dev]"

# 3. Build the REAL Debian Linux X11 Desktop OS container (Openbox + bash + Mousepad + xdotool)
docker build -f docker/Dockerfile.linux-desktop -t commandagi/embodied-linux-desktop:latest docker/
```

## Quickstart (Real CAD Robots + Real Linux X11 OS)

```python
from embodied_computer_world import (
    EmbodiedComputerEnv,
    HumanoidCoordinateFrameController,
    RealismConfig,
    TypeTextTask,
)

env = EmbodiedComputerEnv(
    robot="unitree-g1",        # Any of the 591 CommandAGI Assets Library robots (real SHA-256 verified CAD meshes!)
    computer="auto",           # Boots REAL Debian Linux X11 OS via DockerLinuxDesktopBackend when built!
    use_real_meshes=True,      # Loads official manufacturer STL/OBJ CAD meshes per link
    allow_mesh_download=True,  # Fetches & SHA-256 verifies official CAD meshes once into ~/.cache
    task=TypeTextTask("hi", require_enter=False),
    realism=RealismConfig(dust_intensity=0.70, dust_particle_count=130),
)

obs, info = env.reset(seed=42)
# obs["image"]       -> (240, 320, 3) uint8 G1 egocentric head camera RGB
# obs["depth"]       -> (240, 320)    float32 RealSense D435i noisy depth (m)
# obs["audio"]       -> (2, 800)      float32 stereo binaural head mic PCM @ 16 kHz
# obs["qpos"/"qvel"] -> noisy quantized joint encoders
# obs["imu"]         -> (10,)         drifting pelvis IMU [gyro, accel, quat]
# obs["mouse_state"] -> (6,)          [x, y, yaw, lift_mm, tracking, local_friction]

ctrl = HumanoidCoordinateFrameController(env)
ctrl.calibrate_coordinate_frame()  # Establishes hand-eye coordinate frame via touch!
ctrl.type_text("hi")               # Bimanual physical typing on dusty switches
ctrl.operate_mouse(click=True)     # Slides cabled mouse & clicks LMB microswitch
env.close()
```

### CLI and walkthrough video

See the [rollout report](IMPLEMENTATION.md) for prerequisites, measured outcomes and remaining limitations.

```bash
# Browse all 591 CommandAGI robots
ecw robots --category humanoid

# Run a live offline Unitree G1 demo
ecw demo --robot unitree-g1 --text "hi"

# Run all 13 presets with local Chrome, Docker Linux desktops and real robot devices
python examples/render_frontier_walkthrough.py

# Run the software preview with built-in desktops
python examples/render_frontier_walkthrough.py --offline-preview
```

---

## Pluggable Real OS Backends & Task Adapters

- **`BuiltInDesktopBackend`**: 100% self-contained deterministic Python OS (terminal, editor, forms, clickable buttons, calculator, virtual FS).
- **`ComputaCoSteppedBackend`**: Real `unkernel` Linux/Windows/macOS OS via `computerworld.BrowserComputer(stepped=True)` with exact deterministic virtual-clock lockstep.
- **`CommandAGILocalBackend`**: Zero-API-key CommandAGI SDK `LocalComputer` talking to local `desktop-vm-runtime`.
- **`CommandAGICloudBackend`**: Hosted CommandAGI SDK sessions.
- **LeRobot Dataset Recording**: Compatible out of the box with `commandagi.lerobot.RecordingWrapper`.

## License

MIT — powered by the open-source [CommandAGI Core](https://github.com/CommandAGI/commandagi-core-public).
