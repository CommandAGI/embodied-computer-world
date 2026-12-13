# Embodied Computer World

A **100% local, zero-API-key, MIT-licensed 3D embodied computer-use RL environment** built on the **CommandAGI SDK** — offering **all 591 articulated robots from the CommandAGI Assets Library**.

Agents embody real physical robots (humanoids, robot arms, dual arms, dexterous hands, quadrupeds, mobile manipulators) at a 3D computer workstation and must **literally press physical 3D keycaps, slide and click a physical 3D optical mouse, and read a live monitor framebuffer through their own egocentric robot cameras** under real-world optical conditions (perspective, lighting, glare, defocus, noise).

## Highlights

- **All 591 CommandAGI Library Robots Out of the Box**:
  - **330 Arms** (`franka-emika-panda`, `franka-research-3`, `universal-robots-ur5e`, `ufactory-xarm7`, `so101`, `unitree-z1`, `openarm-v2-right-arm`, …)
  - **56 Humanoids** (`unitree-g1`, `unitree-g1-dex3`, `apptronik-apollo`, `booster-t1`, `agility-cassie`, `commandagi-centaur-001`, `commandagi-deskassistant-002`, …)
  - **56 Dexterous Hands** (`shadow-hand-right`, `wonik-allegro-hand-right`, …)
  - **32 Dual-Arm / Bimanual Robots** (`picknikrobotics-fr3-duo`, `reachy-2`, …)
  - **21 Quadrupeds** (`boston-dynamics-spot`, `google-barkour-vb`, …)
  - **30 Mobile Manipulators** (`stanford-tidybot`, `sigrobotics-lekiwi`, …)
  - **22 Grippers** & **44 Other Articulated Mechanisms**
  - Every robot works **instantly offline** from its CommandAGI kinematic/dynamic definition (`model_mode="instant"`), with optional **SHA-256-verified JIT download** of pinned upstream STL/OBJ/MJCF meshes (`model_mode="upstream_mjcf"`).
- **Physical Peripherals — Zero Shortcuts**:
  - **61-key ANSI mechanical keyboard**: every keycap is a real spring-loaded rigid body on a vertical prismatic joint (4 mm travel, 1.8 mm press / 1.2 mm release switch hysteresis).
  - **Physical optical mouse**: 2D sliding body on a mousepad with DPI translation + physical spring-loaded left & right button joints.
  - **Live 24" 16:9 monitor**: the OS framebuffer is uploaded live onto the 3D monitor's MuJoCo texture every step. Raw OS pixels are **never leaked** in `obs`.
- **Pluggable Computer Backends (Lockstep Time)**:
  - `computer="builtin"` — zero-dependency interactive Python desktop OS (terminal + shell + editor + calculator + clickable GUI buttons + forms).
  - `computer="computaco"` — real stepped `unkernel` Linux/Windows/macOS (`computerworld.BrowserComputer(stepped=True)`), advancing OS virtual clock in lockstep with MuJoCo physics.
  - `computer="commandagi_local"` — zero-API-key CommandAGI SDK `LocalComputer` (`commandagi-core-public` `desktop-vm-runtime`).
  - `computer="commandagi_cloud"` — hosted CommandAGI SDK `Session`.
- **Universal Task Wrapper + LeRobot Dataset Recording**:
  - Built-in tasks: `type_text`, `click_button`, `shell_command`, `form_fill`, `calculator`, `multi_step_desktop`.
  - Generic adapters: `CallableTask`, `OSWorldTaskAdapter`, `CommandAGIEvalTaskAdapter`.
  - Direct drop-in compatibility with `commandagi.lerobot.RecordingWrapper` to record LeRobot datasets.

## Quickstart

```bash
pip install -e .
# List all 591 CommandAGI robots
embodied-computer-world list-robots --category humanoid
# Run a live physical typing demo
embodied-computer-world demo --robot wonik-allegro-hand-right --text "hi"
```

```python
import gymnasium as gym
import embodied_computer_world

env = gym.make(
    "EmbodiedComputer-v0",
    robot="unitree-g1",          # or any of the 591 CommandAGI library robots!
    task="shell_command",
    computer="builtin",          # or "computaco" | "commandagi_local" | "commandagi_cloud"
    randomize=True,              # real-world lighting, glare, monitor tilt, camera noise
)
obs, info = env.reset(seed=42)
print(obs["image"].shape)        # (240, 320, 3) robot egocentric head camera looking at monitor
for _ in range(50):
    obs, reward, terminated, truncated, info = env.step(env.action_space.sample())
    if terminated or truncated:
        break
env.close()
```

### Recording LeRobot Datasets via CommandAGI SDK

```python
from commandagi.lerobot import RecordingWrapper
from embodied_computer_world import EmbodiedComputerEnv, PhysicalDemoController

env = RecordingWrapper(
    EmbodiedComputerEnv(robot="wonik-allegro-hand-right", task="type_text", task_kwargs={"target": "hi"}),
    root="./datasets/embodied_typing",
    fps=20.0,
    task='Type "hi" and press Enter on the physical keyboard',
)
env.reset(seed=42)
PhysicalDemoController(env.env).type_string("hi", press_enter=True)
env.save()
env.close()
```

## License

MIT (`Copyright (c) 2026 COMMANDAGI INC.`). See [ATTRIBUTION.md](ATTRIBUTION.md) for upstream robot catalog provenance and JIT mesh download licensing.
