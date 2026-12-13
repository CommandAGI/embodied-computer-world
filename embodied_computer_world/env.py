"""EmbodiedComputerEnv — Gymnasium RL environment for embodied robots physically operating a 3D computer.

Compatible with:
  - ``gymnasium.make("EmbodiedComputer-v0", robot="unitree-g1", task="type_text")``
  - ALL 591 articulated robots from the CommandAGI Assets Library
  - ``commandagi.lerobot.RecordingWrapper`` (exposes ``obs["image"]`` & ``obs["qpos"]`` directly)
  - ``commandagi.LocalComputer``, ``commandagi.CommandAGI`` cloud sessions, ComputaCo stepped
    ``BrowserComputer(stepped=True)``, and the zero-dependency built-in interactive desktop OS.
"""
from __future__ import annotations

from typing import Any, Literal, Optional

import gymnasium as gym
import mujoco
import numpy as np
from gymnasium import spaces

from .catalog import RobotSpec, get_robot
from .computer_backend import ComputerBackend, make_computer_backend
from .ik import solve_ee_ik
from .peripherals import PeripheralEvent, PhysicalPeripheralBridge
from .renderer import CameraRealismConfig, WorkstationRenderer
from .robot_builder import BuiltRobotMeta, build_scene_xml
from .tasks import ComputerTask, make_task
from .workstation import WorkstationLayout

ActionMode = Literal["joint_position", "joint_delta", "ee_ik"]


class EmbodiedComputerEnv(gym.Env):
    """3D physics workstation where an embodied CommandAGI robot physically operates mouse, keyboard & monitor.

    The agent NEVER receives raw OS framebuffer pixels in its observation dictionary — it must
    read the physical 3D monitor through its own egocentric robot camera (``obs["image"]``)
    and physically depress 3D keycaps / push & click the 3D mouse.
    """

    metadata = {"render_modes": ["rgb_array"], "render_fps": 20}

    def __init__(
        self,
        *,
        robot: str | RobotSpec = "franka-emika-panda",
        task: str | ComputerTask = "type_text",
        task_kwargs: Optional[dict[str, Any]] = None,
        computer: str | ComputerBackend = "builtin",
        computer_kwargs: Optional[dict[str, Any]] = None,
        action_mode: ActionMode = "joint_position",
        control_dt: float = 0.05,
        physics_dt: float = 0.002,
        image_width: int = 320,
        image_height: int = 240,
        screen_width: int = 320,
        screen_height: int = 180,
        include_wrist_camera: bool = False,
        include_overview_camera: bool = False,
        include_tactile_keys: bool = False,
        render_images: bool = True,
        camera_realism: Optional[CameraRealismConfig] = None,
        randomize: bool = False,
        model_mode: str = "instant",
        max_steps: int = 400,
        render_mode: Optional[str] = "rgb_array",
    ):
        super().__init__()
        self.robot_spec: RobotSpec = get_robot(robot) if isinstance(robot, str) else robot
        self.task: ComputerTask = make_task(task, **(task_kwargs or {}))
        self.computer: ComputerBackend = make_computer_backend(
            computer, width=screen_width, height=screen_height, **(computer_kwargs or {})
        )
        self.action_mode: ActionMode = action_mode
        self.control_dt = float(control_dt)
        self.physics_dt = float(physics_dt)
        self.n_substeps = max(1, int(round(self.control_dt / self.physics_dt)))
        self.image_width = int(image_width)
        self.image_height = int(image_height)
        self.screen_width = int(screen_width)
        self.screen_height = int(screen_height)
        self.include_wrist_camera = bool(include_wrist_camera)
        self.include_overview_camera = bool(include_overview_camera)
        self.include_tactile_keys = bool(include_tactile_keys)
        self.render_images = bool(render_images)
        self.camera_realism = camera_realism or CameraRealismConfig(
            enabled=randomize,
            blur_radius=0.35 if randomize else 0.0,
            noise_std=3.5 if randomize else 0.0,
            glare_strength=0.14 if randomize else 0.0,
        )
        self.randomize = bool(randomize)
        self.model_mode = model_mode
        self.max_steps = int(max_steps)
        self.render_mode = render_mode

        self._rng = np.random.default_rng(0)
        self._step_count = 0
        self._renderer: Optional[WorkstationRenderer] = None
        self.model: mujoco.MjModel
        self.data: mujoco.MjData
        self.layout: WorkstationLayout
        self.robot_meta: BuiltRobotMeta
        self.peripherals: PhysicalPeripheralBridge
        self._qpos_idx: np.ndarray
        self._dof_idx: np.ndarray
        self._ctrl_idx: np.ndarray
        self._joint_low: np.ndarray
        self._joint_high: np.ndarray
        self._joint_home: np.ndarray
        self._ee_site_id: int = -1

        self._build_world(domain_params=None)
        self._define_spaces()

    def _sample_domain_params(self) -> dict[str, Any]:
        rng = self._rng
        return {
            "keyboard_offset": (float(rng.uniform(-0.015, 0.015)), float(rng.uniform(-0.012, 0.012))),
            "mouse_offset": (float(rng.uniform(-0.015, 0.015)), float(rng.uniform(-0.012, 0.012))),
            "monitor_offset": (
                float(rng.uniform(-0.02, 0.02)),
                float(rng.uniform(-0.02, 0.02)),
                float(rng.uniform(-0.015, 0.015)),
            ),
            "monitor_tilt_deg": float(rng.uniform(-12.0, 2.0)),
            "screen_specular": float(rng.uniform(0.35, 0.85)),
            "screen_shininess": float(rng.uniform(0.30, 0.75)),
            "glare_light_intensity": float(rng.uniform(0.10, 0.45)),
            "ambient_light": (
                float(rng.uniform(0.28, 0.48)),
                float(rng.uniform(0.28, 0.48)),
                float(rng.uniform(0.30, 0.50)),
            ),
            "desk_rgba": (
                float(rng.uniform(0.24, 0.48)),
                float(rng.uniform(0.18, 0.36)),
                float(rng.uniform(0.12, 0.28)),
                1.0,
            ),
        }

    def _build_world(self, domain_params: Optional[dict[str, Any]]) -> None:
        if self._renderer is not None:
            self._renderer.close()
            self._renderer = None

        self.scene_xml, self.layout, self.robot_meta = build_scene_xml(
            self.robot_spec,
            screen_width=self.screen_width,
            screen_height=self.screen_height,
            timestep=self.physics_dt,
            domain_params=domain_params,
            model_mode=self.model_mode,
        )
        self.model = mujoco.MjModel.from_xml_string(self.scene_xml)
        self.data = mujoco.MjData(self.model)
        self.peripherals = PhysicalPeripheralBridge(self.model, self.layout)

        qpos_idx: list[int] = []
        dof_idx: list[int] = []
        ctrl_idx: list[int] = []
        lo: list[float] = []
        hi: list[float] = []
        home: list[float] = []

        for jname, aname, (jlo, jhi), jhome in zip(
            self.robot_meta.joint_names,
            self.robot_meta.actuator_names,
            self.robot_meta.joint_ranges,
            self.robot_meta.joint_homes,
        ):
            jid = mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_JOINT, jname)
            aid = mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_ACTUATOR, aname)
            if jid >= 0 and aid >= 0:
                qpos_idx.append(int(self.model.jnt_qposadr[jid]))
                dof_idx.append(int(self.model.jnt_dofadr[jid]))
                ctrl_idx.append(aid)
                lo.append(float(jlo))
                hi.append(float(jhi))
                home.append(float(jhome))

        self._qpos_idx = np.asarray(qpos_idx, dtype=np.int32)
        self._dof_idx = np.asarray(dof_idx, dtype=np.int32)
        self._ctrl_idx = np.asarray(ctrl_idx, dtype=np.int32)
        self._joint_low = np.asarray(lo, dtype=np.float32)
        self._joint_high = np.asarray(hi, dtype=np.float32)
        self._joint_home = np.asarray(home, dtype=np.float32)
        self._ee_site_id = mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_SITE, self.robot_meta.ee_sites[0])

        if self.render_images:
            self._renderer = WorkstationRenderer(
                self.model,
                width=self.image_width,
                height=self.image_height,
                realism=self.camera_realism,
            )

    def _define_spaces(self) -> None:
        n_act = len(self._ctrl_idx)
        if self.action_mode == "joint_position":
            self.action_space = spaces.Box(low=self._joint_low, high=self._joint_high, dtype=np.float32)
        elif self.action_mode == "joint_delta":
            self.action_space = spaces.Box(low=-1.0, high=1.0, shape=(n_act,), dtype=np.float32)
        elif self.action_mode == "ee_ik":
            # Target end-effector delta (dx, dy, dz) in meters (clamped to ±0.08 m per step)
            self.action_space = spaces.Box(low=-0.08, high=0.08, shape=(3,), dtype=np.float32)
        else:
            raise ValueError(f"Unknown action_mode={self.action_mode!r}")

        obs: dict[str, spaces.Space] = {
            "qpos": spaces.Box(-np.inf, np.inf, shape=(n_act,), dtype=np.float32),
            "qvel": spaces.Box(-np.inf, np.inf, shape=(n_act,), dtype=np.float32),
            "ee_pos": spaces.Box(-10.0, 10.0, shape=(3,), dtype=np.float32),
            "mouse_state": spaces.Box(-1.0, 1.0, shape=(4,), dtype=np.float32),
        }
        if self.include_tactile_keys:
            obs["keys_pressed"] = spaces.Box(0.0, 1.0, shape=(len(self.layout.keys),), dtype=np.float32)
        if self.render_images:
            img_space = spaces.Box(0, 255, shape=(self.image_height, self.image_width, 3), dtype=np.uint8)
            obs["image"] = img_space
            if self.include_wrist_camera and self.robot_meta.wrist_camera:
                obs["wrist_image"] = img_space
            if self.include_overview_camera:
                obs["overview_image"] = img_space
        self.observation_space = spaces.Dict(obs)

    def ee_position(self) -> np.ndarray:
        if self._ee_site_id >= 0:
            return self.data.site_xpos[self._ee_site_id].astype(np.float32).copy()
        return np.zeros(3, dtype=np.float32)

    def key_position(self, key: str) -> np.ndarray:
        """World 3D position of the top surface of a physical keycap (by key_id or OS character)."""
        k_id = self.layout.os_key_to_id.get(key) or self.layout.os_key_to_id.get(key.lower())
        if not k_id or k_id not in self.layout.keys:
            raise KeyError(f"Key {key!r} is not on the 61-key ANSI workstation keyboard")
        return np.asarray(self.layout.keys[k_id].world_pos, dtype=np.float32)

    def mouse_button_position(self, button: str = "left") -> np.ndarray:
        """Current live 3D world position of the physical mouse's left or right button."""
        geom_name = "geom_mouse_btn_left" if button == "left" else "geom_mouse_btn_right"
        gid = mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_GEOM, geom_name)
        if gid >= 0:
            pos = self.data.geom_xpos[gid].copy()
            pos[2] += 0.004
            return pos.astype(np.float32)
        return np.asarray(
            self.layout.mouse_left_btn_pos if button == "left" else self.layout.mouse_right_btn_pos,
            dtype=np.float32,
        )

    def solve_ik_target(self, target_world_pos: np.ndarray, *, max_step_rad: float = 0.22) -> np.ndarray:
        """Compute one morphology-agnostic IK step toward ``target_world_pos`` (returns joint_position targets)."""
        return solve_ee_ik(
            self.model,
            self.data,
            site_name=self.robot_meta.ee_sites[0],
            target_pos=np.asarray(target_world_pos, dtype=np.float64),
            dof_indices=self._dof_idx,
            qpos_indices=self._qpos_idx,
            joint_low=self._joint_low,
            joint_high=self._joint_high,
            max_step_rad=max_step_rad,
        )

    def _collect_obs(self, screen_rgb: np.ndarray) -> dict[str, np.ndarray]:
        qpos = self.data.qpos[self._qpos_idx].astype(np.float32) if len(self._qpos_idx) else np.zeros(0, dtype=np.float32)
        qvel = self.data.qvel[self._dof_idx].astype(np.float32) if len(self._dof_idx) else np.zeros(0, dtype=np.float32)
        obs: dict[str, np.ndarray] = {
            "qpos": qpos,
            "qvel": qvel,
            "ee_pos": self.ee_position(),
            "mouse_state": self.peripherals.mouse_state(self.data),
        }
        if self.include_tactile_keys:
            obs["keys_pressed"] = self.peripherals.pressed_vector()
        if self.render_images and self._renderer is not None:
            self._renderer.upload_screen(screen_rgb)
            obs["image"] = self._renderer.render(self.data, camera=self.robot_meta.head_camera, apply_realism=True)
            if self.include_wrist_camera and self.robot_meta.wrist_camera:
                obs["wrist_image"] = self._renderer.render(self.data, camera=self.robot_meta.wrist_camera, apply_realism=True)
            if self.include_overview_camera:
                obs["overview_image"] = self._renderer.render(self.data, camera="desk_overview", apply_realism=False)
        return obs

    def reset(
        self,
        *,
        seed: Optional[int] = None,
        options: Optional[dict[str, Any]] = None,
    ) -> tuple[dict[str, np.ndarray], dict[str, Any]]:
        super().reset(seed=seed)
        if seed is not None:
            self._rng = np.random.default_rng(seed)

        if self.randomize:
            self._build_world(domain_params=self._sample_domain_params())
            if self._renderer is not None and seed is not None:
                self._renderer.seed(seed)

        mujoco.mj_resetData(self.model, self.data)
        if len(self._qpos_idx):
            self.data.qpos[self._qpos_idx] = self._joint_home
            self.data.ctrl[self._ctrl_idx] = self._joint_home
        mujoco.mj_forward(self.model, self.data)
        # Settle initial contact state gently for 10 substeps
        for _ in range(10):
            mujoco.mj_step(self.model, self.data)

        self.peripherals.reset(self.data)
        self.computer.reset(scenario=self.task.scenario())
        self.task.on_reset(self.computer)
        self._step_count = 0

        screen_rgb = self.computer.framebuffer()
        obs = self._collect_obs(screen_rgb)
        info = {
            "robot_id": self.robot_spec.id,
            "robot_dof": len(self._ctrl_idx),
            "task": self.task.name,
            "instruction": self.task.instruction,
            "screen_rgb": screen_rgb.copy(),
            "computer_state": self.computer.state(),
            "peripherals": self.peripherals.stats(),
            "events": [],
        }
        return obs, info

    def step(
        self,
        action: np.ndarray,
    ) -> tuple[dict[str, np.ndarray], float, bool, bool, dict[str, Any]]:
        act = np.asarray(action, dtype=np.float32).reshape(-1)
        if len(self._ctrl_idx):
            if self.action_mode == "joint_position":
                targets = np.clip(act, self._joint_low, self._joint_high)
            elif self.action_mode == "joint_delta":
                cur = self.data.qpos[self._qpos_idx].astype(np.float32)
                targets = np.clip(cur + np.clip(act, -1.0, 1.0) * 0.15, self._joint_low, self._joint_high)
            elif self.action_mode == "ee_ik":
                delta = np.clip(act[:3], -0.08, 0.08)
                target_pos = self.ee_position() + delta
                targets = self.solve_ik_target(target_pos)
            else:
                raise ValueError(f"Unsupported action_mode={self.action_mode!r}")
            self.data.ctrl[self._ctrl_idx] = targets

        step_events: list[PeripheralEvent] = []
        for _ in range(self.n_substeps):
            mujoco.mj_step(self.model, self.data)
            evts = self.peripherals.poll(self.data)
            for e in evts:
                self.computer.apply_event(e)
                step_events.append(e)

        # Lockstep deterministic OS virtual clock advancement
        self.computer.step_clock(self.control_dt * 1000.0)
        self._step_count += 1

        screen_rgb = self.computer.framebuffer()
        obs = self._collect_obs(screen_rgb)

        info: dict[str, Any] = {
            "step": self._step_count,
            "robot_id": self.robot_spec.id,
            "task": self.task.name,
            "instruction": self.task.instruction,
            "events": step_events,
            "peripherals": self.peripherals.stats(),
            "computer_state": self.computer.state(),
            "screen_rgb": screen_rgb.copy(),
        }
        reward, terminated, metrics = self.task.evaluate(self.computer, info)
        info["metrics"] = metrics
        truncated = self._step_count >= self.max_steps and not terminated
        return obs, float(reward), bool(terminated), bool(truncated), info

    def render(self) -> Optional[np.ndarray]:
        if self._renderer is None:
            self._renderer = WorkstationRenderer(
                self.model, width=self.image_width, height=self.image_height, realism=self.camera_realism
            )
        self._renderer.upload_screen(self.computer.framebuffer())
        return self._renderer.render(self.data, camera=self.robot_meta.head_camera, apply_realism=True)

    def render_camera(self, camera: str = "desk_overview") -> np.ndarray:
        """Render any named camera (``head_cam``, ``wrist_cam``, ``desk_overview``, ``peripherals_cam``)."""
        if self._renderer is None:
            self._renderer = WorkstationRenderer(
                self.model, width=self.image_width, height=self.image_height, realism=self.camera_realism
            )
        self._renderer.upload_screen(self.computer.framebuffer())
        return self._renderer.render(self.data, camera=camera, apply_realism=(camera == "head_cam"))

    def close(self) -> None:
        if self._renderer is not None:
            self._renderer.close()
            self._renderer = None
        self.computer.close()
