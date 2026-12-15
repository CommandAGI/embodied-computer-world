"""Gymnasium RL Environment powered 100% offline by the open-source CommandAGI Simulator (`SimEngine`).

Embodies ANY of the 591 articulated robots in the CommandAGI Assets Library (defaulting to the
**Unitree G1 humanoid standing naturally at the desk** — zero gantry cheating!) inside a realistic
3D workstation featuring:
  - CommandAGI `SimEngine` + `@dimforge/rapier3d-compat` WASM physics (ZERO MuJoCo)
  - 61-key ANSI physical mechanical keyboard with variable spring stiffness, dust stickiness & hysteresis
  - Real CommandAGI granular dust particles (`kind: 'granular'`) settling & dispersing on impact
  - Dynamic 6-DoF cabled optical mouse with variable mousepad friction, braided USB cable pullback & 2.5 mm LOD
  - Elastic monitor mount that visibly wobbles on hard desk impacts + glare, smudges & z-buffer hand occlusion
  - Stereo binaural head microphones (`obs["audio"]`) with physical switch clicks, scrapes and impacts
  - RealSense D435i noisy depth (`obs["depth"]`), noisy quantized joint encoders, drifting pelvis IMU & bus latency
  - Live OS backends: BuiltInDesktopBackend, ComputaCoSteppedBackend, CommandAGILocalBackend, CommandAGICloudBackend
  - Compatible with `commandagi.lerobot.RecordingWrapper` for LeRobot dataset collection
"""

from __future__ import annotations

import base64
from dataclasses import dataclass, replace
import os
from pathlib import Path
from typing import Any

import gymnasium as gym
import numpy as np
from gymnasium import spaces

from .catalog import RobotCatalog, RobotSpec
from .computer_backend import BuiltInDesktopBackend, ComputerBackend, PeripheralEvent
from .real_os_backend import (
    DockerLinuxDesktopBackend,
    is_docker_linux_desktop_available,
)
from .robot_meshes import compile_real_robot_meshes
from .sim_client import (
    CommandAGISimClient,
    decode_depth_b64,
    decode_render_payload,
    decode_rgb_b64,
    encode_rgb_b64,
)
from .tasks import ComputerTask, TypeTextTask

_KEY_TO_KEYSYM: dict[str, str] = {
    "enter": "Return",
    "backspace": "Backspace",
    "tab": "Tab",
    "esc": "Escape",
    "lshift": "Shift_L",
    "rshift": "Shift_R",
    "capslock": "CapsLock",
    "space": "space",
    "minus": "-",
    "equal": "=",
    "lbracket": "[",
    "rbracket": "]",
    "backslash": "\\",
    "semicolon": ";",
    "apostrophe": "'",
    "comma": ",",
    "period": ".",
    "slash": "/",
}


FLAGSHIP_PRESETS: tuple[str, ...] = (
    "office-1970s", "office-1980s", "office-1990s", "office-2000s",
    "office-2010s", "office-2020s", "office-2026",
    "warehouse", "datacenter-hotswap", "fulfilment-center", "logistics-hall",
)

WORKPLACE_PRESETS: tuple[str, ...] = (
    "modern_office",
    "office_1970s",
    "warehouse_dispatch",
    "datacenter_noc",
    "trading_desk",
    "wet_lab_clinic",
    "factory_cnc_cell",
    "creative_studio",
    "social_coworking",
    "piano_conservatory",
    "written_exam_hall",
    "electronics_workbench",
    "everyday_manipulation",
)


@dataclass
class RealismConfig:
    """Real-world physical, visual, sensory, and acoustic difficulty parameters."""

    dust_intensity: float = 0.65       # 0.0 (clean lab) .. 1.0 (heavily dusty workstation)
    dust_particle_count: int = 130     # live CommandAGI granular dust particles
    friction_variance: float = 1.0     # per-key & mousepad spatial friction variability
    action_delay_steps: int = 1        # realistic actuator control bus latency (steps)
    sensor_noise: bool = True          # encoder quantization + IMU drift & noise
    optics_noise: bool = True          # CMOS noise + lens vignetting on robot head_cam
    glare_strength: float = 0.16       # diagonal window glare on monitor glass
    smudge_strength: float = 0.08      # fingerprints & surface smudges on screen
    ambient_audio_level: float = 0.018 # microphone noise floor, .018 corresponds to -86 dBFS


class EmbodiedComputerEnv(gym.Env):
    """3D Embodied Computer Use environment running 100% locally on the CommandAGI Simulator."""

    metadata = {"render_modes": ["rgb_array"], "render_fps": 20}

    def __init__(
        self,
        robot: str = "unitree-g1",
        task: ComputerTask | None = None,
        computer: ComputerBackend | str | None = None,
        action_mode: str = "joint_delta",
        camera: str = "head_cam",
        render_width: int = 320,
        render_height: int = 240,
        control_hz: int = 20,
        physics_hz: int = 240,
        audio_sample_rate: int = 16_000,
        record_video_audio_hz: int | None = None,
        max_steps: int = 400,
        seed: int = 42,
        realism: RealismConfig | None = None,
        use_real_meshes: bool = True,
        allow_mesh_download: bool = False,
        renderer: str = "software",
        use_real_g1: bool = True,
        env_preset: str = "modern_office",
        include_humans: bool = False,
        drafting_guide: bool = False,
        typing_probes: bool = False,
        lab_station: str = "balance",
        allow_asset_download: bool = False,
        render_mode: str | None = "rgb_array",
        multiphysics_config: dict[str, Any] | None = None,
        human_character: str | os.PathLike[str] | dict[str, str] | None = None,
    ) -> None:
        super().__init__()
        if lab_station not in ("balance", "lims"):
            raise ValueError("lab_station must be balance or lims")
        self.catalog = RobotCatalog.load()
        if str(robot).lower() in ("human-avatar", "human"):
            self.robot_spec = RobotSpec(
                id="human-avatar",
                name="Human Operator (MakeHuman CC0)",
                manufacturer="MakeHuman CC0",
                model_number="MakeHuman-CC0-1.0",
                category="human",
                dof=0,
                floating="humanoid",
                fidelity="skinned-glb",
                dimensions_mm=(480.0, 320.0, 1720.0),
                driver_format="humanoid",
                product_url=None,
                source={"license": "CC0-1.0"},
                upstream_mjcf=None,
                kinematics=None,
            )
        else:
            self.robot_spec = self.catalog.get(robot)
        self.env_preset = str(env_preset)
        self.include_humans = bool(include_humans)
        self.task: ComputerTask = task if task is not None else TypeTextTask("hello")
        if computer == "linux" or (computer == "auto" and is_docker_linux_desktop_available()):
            self.computer: ComputerBackend = DockerLinuxDesktopBackend()
            self._owns_computer = True
        elif isinstance(computer, ComputerBackend):
            self.computer = computer
            self._owns_computer = False
        else:
            self.computer = BuiltInDesktopBackend()
            self._owns_computer = True
        self.action_mode = action_mode
        self.camera = camera
        self.render_width = int(render_width)
        self.render_height = int(render_height)
        self.control_hz = int(control_hz)
        self.physics_hz = int(physics_hz)
        self.dt_step = 1.0 / max(1, self.control_hz)
        self.audio_sample_rate = int(audio_sample_rate)
        self.audio_samples_per_step = max(1, int(round(self.audio_sample_rate * self.dt_step)))
        self.max_steps = int(max_steps)
        self.seed_val = int(seed)
        self.realism = realism if realism is not None else RealismConfig()
        self.renderer = str(renderer)
        self.use_real_g1 = bool(use_real_g1)
        self.render_mode = render_mode
        self.multiphysics_config: dict[str, Any] | None = multiphysics_config
        if isinstance(human_character, dict):
            self.human_character: str | dict[str, str] | None = {
                str(k): str(Path(v).expanduser().resolve()) for k, v in human_character.items()
            }
        elif human_character is not None:
            self.human_character = str(Path(human_character).expanduser().resolve())
        else:
            self.human_character = None

        # Start offline CommandAGI SimEngine subprocess
        self._sim = CommandAGISimClient()
        self.record_rate = record_video_audio_hz
        self.mix_rate = max(self.audio_sample_rate, record_video_audio_hz or 0)
        self.recorded_hi_audio: list[np.ndarray] = []

        mesh_bundle_path = None
        if use_real_meshes:
            try:
                p = compile_real_robot_meshes(self.robot_spec, allow_download=allow_mesh_download)
                mesh_bundle_path = str(p) if p is not None else None
            except Exception:
                mesh_bundle_path = None
        self.mesh_bundle_path = mesh_bundle_path

        try:
            init_payload: dict[str, Any] = {
                "robot_spec": {
                    "slug": self.robot_spec.slug,
                    "name": self.robot_spec.name,
                    "manufacturer": self.robot_spec.manufacturer,
                    "category": self.robot_spec.category,
                    "dof": self.robot_spec.dof,
                    "dimensions_mm": list(self.robot_spec.dimensions_mm) if self.robot_spec.dimensions_mm else None,
                },
                "mesh_bundle_path": mesh_bundle_path,
                "seed": self.seed_val,
                "dust_intensity": self.realism.dust_intensity,
                "dust_particle_count": self.realism.dust_particle_count,
                "friction_variance": self.realism.friction_variance,
                "action_delay_steps": self.realism.action_delay_steps,
                "sensor_noise": self.realism.sensor_noise,
                "optics_noise": self.realism.optics_noise,
                "glare_strength": self.realism.glare_strength,
                "smudge_strength": self.realism.smudge_strength,
                "hz": self.physics_hz,
                "control_hz": self.control_hz,
                "render_width": self.render_width,
                "render_height": self.render_height,
                "camera_name": self.camera,
                "with_depth": render_mode is not None,
                "headless": render_mode is None,
                "audio_rate": self.mix_rate,
                "mic_floor": self.realism.ambient_audio_level,
                "lab_station": lab_station,
                "renderer": self.renderer,
                "use_real_g1": self.use_real_g1,
                "env_preset": self.env_preset,
                "include_humans": self.include_humans,
                "drafting_guide": drafting_guide,
                "typing_probes": typing_probes,
                "allow_asset_download": allow_asset_download,
            }
            if self.multiphysics_config is not None:
                init_payload["multiphysics_config"] = self.multiphysics_config
            if self.human_character is not None:
                init_payload["human_character"] = self.human_character
            init_res = self._sim.init(init_payload)
        except BaseException:
            self.close()
            raise

        self.embodiment_capabilities: dict[str, Any] | None = init_res.get("embodiment_capabilities")
        self.physical_integrity: dict[str, Any] = dict(
            init_res.get("physical_integrity") or {"ok": True, "violations": []}
        )
        cap_joints = (self.embodiment_capabilities or {}).get("joints") or []
        raw_joint_names = init_res.get("joint_names") or [
            str(j.get("name", f"joint_{i}")) for i, j in enumerate(cap_joints)
        ]
        raw_joint_limits = init_res.get("joint_limits") or [
            [float(j.get("lo", -np.pi)), float(j.get("hi", np.pi))] for j in cap_joints
        ]
        self.joint_names: list[str] = [str(n) for n in raw_joint_names]
        self.n_joints: int = int(init_res.get("n_joints") or len(self.joint_names))
        if len(raw_joint_limits) == self.n_joints and self.n_joints > 0:
            self.joint_limits: np.ndarray = np.asarray(raw_joint_limits, dtype=np.float32)
        else:
            self.joint_limits = np.tile(np.asarray([-np.pi, np.pi], dtype=np.float32), (self.n_joints, 1))
        if self.n_joints > 0 and (self.robot_spec.dof <= 0 or self.robot_spec.category == "human"):
            self.robot_spec = replace(self.robot_spec, dof=self.n_joints)
        self.robot_type: str = str(init_res.get("robot_type", self.robot_spec.category))
        self.real_body_robot: bool = bool(init_res.get("real_body_robot", False))
        self.grounding_ok: bool = bool(init_res.get("grounding_ok", True))
        self.humans_count: int = int(init_res.get("humans_count", 0))
        self.character_backends: dict[str, Any] = dict(init_res.get("character_backends") or {})
        self.acoustic_profile: str = str(init_res.get("acoustic_profile", "office"))
        self.has_computer: bool = bool(init_res.get("has_computer", True))
        self.furniture_spec: dict[str, Any] | None = init_res.get("furniture_spec")

        # Action space: normalized joint deltas/positions OR 3D target deltas for IK
        if action_mode == "ee_ik_delta":
            self.action_space = spaces.Box(low=-1.0, high=1.0, shape=(4,), dtype=np.float32)
        else:
            self.action_space = spaces.Box(low=-1.0, high=1.0, shape=(self.n_joints,), dtype=np.float32)

        # Multimodal observation space: egocentric RGB + D435i Depth + Stereo Binaural Audio + Encoders + IMU + Mouse
        self.observation_space = spaces.Dict(
            {
                "image": spaces.Box(
                    low=0, high=255, shape=(self.render_height, self.render_width, 3), dtype=np.uint8
                ),
                "depth": spaces.Box(
                    low=0.0, high=10.0, shape=(self.render_height, self.render_width), dtype=np.float32
                ),
                "audio": spaces.Box(
                    low=-1.0, high=1.0, shape=(2, self.audio_samples_per_step), dtype=np.float32
                ),
                "qpos": spaces.Box(low=-np.inf, high=np.inf, shape=(self.n_joints,), dtype=np.float32),
                "qvel": spaces.Box(low=-np.inf, high=np.inf, shape=(self.n_joints,), dtype=np.float32),
                "imu": spaces.Box(low=-np.inf, high=np.inf, shape=(10,), dtype=np.float32),
                "ee_pos": spaces.Box(low=-np.inf, high=np.inf, shape=(3,), dtype=np.float32),
                "mouse_state": spaces.Box(low=-np.inf, high=np.inf, shape=(6,), dtype=np.float32),
            }
        )

        self._step_count = 0
        self._last_res: dict[str, Any] = init_res
        self._last_screen: np.ndarray | None = None
        self._last_audio = np.zeros((2, self.audio_samples_per_step), dtype=np.float32)
        self._total_events = 0
        self._total_acoustic_events = 0
        self._episode_keys_pressed: list[str] = []

    def monitor_frame(self) -> np.ndarray | None:
        """Return the desktop RGB buffer queued for the next optical exposure."""
        return None if self._last_screen is None else self._last_screen.copy()

    def get_key_positions(self) -> dict[str, Any]:
        """Return world 3D centers & per-key dust/stiffness/friction metadata from CommandAGI SimEngine."""
        return self._sim.get_keys()

    def get_paper_rgb(self, page_index: int | None = None) -> np.ndarray | None:
        """Return raw HxWx3 uint8 RGB pixels of the physical notebook or canvas (when available)."""
        payload: dict[str, Any] = {"cmd": "get_paper_rgb"}
        if page_index is not None:
            payload["page_index"] = int(page_index)
        res = self._sim.call(payload)
        b64 = res.get("rgb_b64")
        w = int(res.get("width", 0))
        h = int(res.get("height", 0))
        if not b64 or w <= 0 or h <= 0:
            return None
        return decode_rgb_b64(b64, w, h)

    def _apply_peripheral_events(self, events: list[dict[str, Any]], sim_time: float = 0.0) -> None:
        for ev in events:
            et = ev.get("type")
            if et == "key_down":
                raw_key = str(ev["key"])
                self._episode_keys_pressed.append(raw_key)
                keysym = _KEY_TO_KEYSYM.get(raw_key, raw_key)
                self.computer.apply_event(PeripheralEvent(kind="key_down", timestamp=sim_time, key=keysym))
            elif et == "key_up":
                raw_key = str(ev["key"])
                keysym = _KEY_TO_KEYSYM.get(raw_key, raw_key)
                self.computer.apply_event(PeripheralEvent(kind="key_up", timestamp=sim_time, key=keysym))
            elif et == "mouse_move":
                self.computer.apply_event(
                    PeripheralEvent(kind="mouse_move", timestamp=sim_time, dx=int(ev["dx"]), dy=int(ev["dy"]))
                )
            elif et == "mouse_down":
                self.computer.apply_event(
                    PeripheralEvent(kind="mouse_down", timestamp=sim_time, button=str(ev.get("button", "left")))
                )
            elif et == "mouse_up":
                self.computer.apply_event(
                    PeripheralEvent(kind="mouse_up", timestamp=sim_time, button=str(ev.get("button", "left")))
                )

    def _pack_observation(self, res: dict[str, Any], audio_chunk: np.ndarray) -> dict[str, np.ndarray]:
        render_map = res.get("renders", {})
        cam_data = render_map.get(self.camera)
        if cam_data:
            rgb = decode_render_payload(cam_data)
        else:
            rgb = np.zeros((self.render_height, self.render_width, 3), dtype=np.uint8)
        depth = decode_depth_b64(res.get("depth_b64"), self.render_width, self.render_height)

        imu = res.get("imu", {})
        imu_vec = np.asarray(
            list(imu.get("gyro", [0.0, 0.0, 0.0]))
            + list(imu.get("accel", [0.0, 0.0, 9.81]))
            + list(imu.get("quat", [0.0, 0.0, 0.0, 1.0])),
            dtype=np.float32,
        )
        ms = res.get("mouse_state", {})
        mouse_vec = np.asarray(
            [
                float(ms.get("x", 0.245)),
                float(ms.get("y", 0.285)),
                float(ms.get("yaw", 0.0)),
                float(ms.get("lift_mm", 0.0)),
                1.0 if ms.get("tracking", True) else 0.0,
                float(ms.get("local_friction", 0.25)),
            ],
            dtype=np.float32,
        )

        return {
            "image": rgb,
            "depth": depth,
            "audio": audio_chunk,
            "qpos": np.asarray(res["sensed_qpos"], dtype=np.float32),
            "qvel": np.asarray(res["sensed_qvel"], dtype=np.float32),
            "imu": imu_vec,
            "ee_pos": np.asarray(res["ee_pos"], dtype=np.float32),
            "mouse_state": mouse_vec,
        }

    def reset(
        self,
        *,
        seed: int | None = None,
        options: dict[str, Any] | None = None,
    ) -> tuple[dict[str, np.ndarray], dict[str, Any]]:
        super().reset(seed=seed)
        if seed is not None:
            self.seed_val = int(seed)
        self._step_count = 0
        self._total_events = 0
        self._total_acoustic_events = 0
        self._episode_keys_pressed = []
        self.recorded_hi_audio = []

        self.computer.reset(scenario=self.task.scenario())
        self.task.on_reset(self.computer)
        self._last_screen = self.computer.framebuffer() if self.render_mode and self.has_computer else None

        reset_res = self._sim.reset(seed=self.seed_val)
        self.has_computer = bool(reset_res.get("has_computer", self.has_computer))
        self.furniture_spec = reset_res.get("furniture_spec", self.furniture_spec)
        if reset_res.get("physical_integrity") is not None:
            self.physical_integrity = dict(reset_res["physical_integrity"])
        if reset_res.get("embodiment_capabilities") is not None:
            self.embodiment_capabilities = reset_res["embodiment_capabilities"]
        # Render initial frame WITH the live OS desktop projected onto the 3D monitor (when computer is present)
        res = self._sim.step(
            action=[0.0] * self.n_joints,
            action_mode="joint_delta",
            delta_scale=0.0,
            screen_rgb=self._last_screen if self.has_computer else None,
            render_cameras=[self.camera] if self.render_mode else [],
            include_depth=bool(self.render_mode),
        )
        self._last_res = res
        audio = self._decode_audio(res, False)
        self._last_audio = audio
        obs = self._pack_observation(res, audio)
        info = self._build_info(res, reward=0.0, task_done=False)
        return obs, info

    def step(
        self,
        action: np.ndarray | list[float],
        *,
        external_sound: dict[str, Any] | list[dict[str, Any]] | None = None,
    ) -> tuple[dict[str, np.ndarray], float, bool, bool, dict[str, Any]]:
        act = np.asarray(action, dtype=np.float32).reshape(-1)
        if self.action_mode == "ee_ik_delta":
            cur = np.asarray(self._last_res["ee_pos"], dtype=np.float32)
            target = (cur + act[:3] * 0.035).tolist()
            side = "left" if (len(act) >= 4 and act[3] < -0.25) else "right"
            return self.step_ik(target_pos=target, side=side)

        if external_sound is not None:
            payload: dict[str, Any] = {
                "cmd": "step",
                "action": [float(x) for x in act.tolist()],
                "action_mode": self.action_mode,
                "delta_scale": 0.08,
                "skip_render": self.render_mode is None,
                "include_depth": bool(self.render_mode),
                "render_cameras": [self.camera] if self.render_mode else [],
                "external_sound": external_sound,
            }
            screen_rgb = self._last_screen if self.has_computer else None
            if screen_rgb is not None:
                h, w = screen_rgb.shape[:2]
                payload["screen_rgb_b64"] = encode_rgb_b64(screen_rgb)
                payload["screen_w"] = int(w)
                payload["screen_h"] = int(h)
            res = self._sim.call(payload)
            return self._finish_step(res)

        res = self._sim.step(
            action=act.tolist(),
            action_mode=self.action_mode,
            screen_rgb=self._last_screen if self.has_computer else None,
            render_cameras=[self.camera] if self.render_mode else [],
            include_depth=bool(self.render_mode),
        )
        return self._finish_step(res)

    def program_human(
        self, agent_id: str, *, strength: float = 1.0, mix: dict[str, float] | None = None,
    ) -> dict[str, Any]:
        """Set a person's motor policy without advancing time. Reset clears overrides.

        Omit mix for automatic task selection. A sparse mix weights the trained
        reach, speak, yield and rest edits. Strength zero selects the base network.
        """
        if not np.isfinite(strength) or not 0 <= strength <= 1:
            raise ValueError("Motor strength must be in [0, 1]")
        if mix is not None:
            if set(mix) - {"reach", "speak", "yield", "rest"}:
                raise ValueError("Unknown motor task")
            mix = {k: float(v) for k, v in mix.items()}
            if any(not np.isfinite(v) or v < 0 for v in mix.values()) or sum(mix.values()) > 1 + 1e-12:
                raise ValueError("Expected nonnegative weights summing to at most one")
        return self._sim.call({
            "cmd": "program_human", "agent_id": agent_id,
            "program": {"strength": float(strength), "mix": mix},
        })["program"]

    def set_human_task(
        self, agent_id: str, kind: str, *, position_m: list[float] | np.ndarray | None = None,
        seat_id: str | None = None,
    ) -> dict[str, Any] | None:
        """Replace an external goal without moving the person or advancing the clock.

        Point goals use world coordinates in metres. Reach and inspection persist
        until cleared or replaced. Seating requires a nearby, aligned seat pan.
        """
        point = None
        if kind in ("approach_station", "inspect_target", "reach"):
            xyz = np.asarray(position_m, dtype=float)
            if xyz.shape != (3,) or not np.isfinite(xyz).all() or seat_id is not None:
                raise ValueError("Expected three finite coordinates")
            point = xyz.tolist()
        elif kind == "use_seat":
            if not seat_id or position_m is not None:
                raise ValueError("Expected a seat id")
        elif kind not in ("clear", "stand") or position_m is not None or seat_id is not None:
            raise ValueError("Unsupported task or arguments")
        return self._sim.call({
            "cmd": "set_human_task", "agent_id": agent_id,
            "task": {"kind": kind, "targetPos": point, "targetId": seat_id},
        })["goal"]

    def step_lift(self, travel_m: float):
        """Advance one control interval toward the warehouse carriage target in metres."""
        if not np.isfinite(travel_m) or not 0 <= travel_m <= 1.5:
            raise ValueError("Expected travel in [0, 1.5] metres")
        return self._finish_step(self._sim.call({
            "cmd": "step", "action": [], "lift_target_m": float(travel_m),
            "skip_render": self.render_mode is None, "include_depth": bool(self.render_mode),
            "render_cameras": [self.camera] if self.render_mode else [],
        }))

    def step_wrist(self, delta_radians: float):
        """Increment the last revolute arm motor target, preserving the grip and other axes."""
        if not np.isfinite(delta_radians):
            raise ValueError("Wrist increment must be finite")
        return self._finish_step(self._sim.step(
            wrist_delta=float(delta_radians),
            screen_rgb=self._last_screen if self.has_computer else None,
            render_cameras=[self.camera] if self.render_mode else [],
            skip_render=self.render_mode is None, include_depth=bool(self.render_mode),
        ))

    def step_ik(
        self,
        target_pos: list[float] | np.ndarray,
        side: str = "right",
        max_step_rad: float = 0.09,
        use_waist: bool = True,
        skip_render: bool = False,
        grip: bool | None = None,
        tool_axis: list[float] | None = None,
    ) -> tuple[dict[str, np.ndarray], float, bool, bool, dict[str, Any]]:
        """Step the robot using closed-loop DLS Jacobian IK over its real articulated joints (NO gantry!)."""
        skip_render = skip_render or self.render_mode is None
        res = self._sim.step(
            grip=grip, tool_axis=tool_axis,
            ik_target=[float(x) for x in target_pos],
            ik_side=side,
            ik_max_step=max_step_rad,
            ik_use_waist=use_waist,
            screen_rgb=self._last_screen if self.has_computer else None,
            render_cameras=[] if skip_render else [self.camera],
            skip_render=skip_render,
            include_depth=not skip_render,
        )
        return self._finish_step(res)

    def _decode_audio(self, res, record):
        mix = np.frombuffer(base64.b64decode(res["audio_b64"]), dtype="<f4").reshape(2, -1)
        if not np.isfinite(mix).all():
            raise ValueError("Non-finite simulator audio")

        def at_rate(rate):
            n = round(rate * self.dt_step)
            if n == mix.shape[1]:
                return mix.copy()
            # Average over each destination sample interval before decimation.
            edges = np.linspace(0, mix.shape[1], n + 1)
            integral = np.pad(mix.cumsum(axis=1, dtype=np.float64), ((0, 0), (1, 0)))
            return np.array([np.diff(np.interp(edges, np.arange(len(c)), c)) / np.diff(edges)
                             for c in integral], dtype=np.float32)

        if record and self.record_rate:
            self.recorded_hi_audio.append(at_rate(self.record_rate))
        return at_rate(self.audio_sample_rate)

    def _finish_step(
        self,
        res: dict[str, Any],
    ) -> tuple[dict[str, np.ndarray], float, bool, bool, dict[str, Any]]:
        self._step_count += 1
        self._last_res = res

        # 1. Deliver real physical keyboard/mouse events from CommandAGI SimEngine to the live OS backend!
        periph_events = res.get("peripheral_events", [])
        self._total_events += len(periph_events)
        self._apply_peripheral_events(periph_events, sim_time=float(res.get("sim_time", 0.0)))
        self.computer.step_clock(self.dt_step * 1000.0)
        self._last_screen = self.computer.framebuffer() if self.render_mode and self.has_computer else None

        # Decode the simulator microphone block on the same clock as the observations.
        acoustic_events = res.get("acoustic_events", [])
        self._total_acoustic_events += len(acoustic_events)
        audio = self._decode_audio(res, True)
        self._last_audio = audio

        # 3. Evaluate wrapped task on the live computer state
        info_pre = self._build_info(res, reward=0.0, task_done=False)
        reward, terminated, task_metrics = self.task.evaluate(self.computer, info_pre)
        reward = float(reward)
        terminated = bool(terminated)
        truncated = bool(self._step_count >= self.max_steps and not terminated)

        obs = self._pack_observation(res, audio)
        info = {**info_pre, "task_reward": reward, "task_done": terminated, "task_info": task_metrics or {}}
        return obs, reward, terminated, truncated, info

    def _build_info(
        self,
        res: dict[str, Any],
        *,
        reward: float,
        task_done: bool,
        task_info: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        if res.get("physical_integrity") is not None:
            self.physical_integrity = dict(res["physical_integrity"])
        if res.get("embodiment_capabilities") is not None:
            self.embodiment_capabilities = res["embodiment_capabilities"]
        info: dict[str, Any] = {
            "engine": "commandagi-sim-engine",
            "robot": self.robot_spec.slug,
            "robot_name": self.robot_spec.name,
            "robot_category": self.robot_spec.category,
            "real_body_robot": bool(res.get("real_body_robot", self.real_body_robot)),
            "grounding_ok": bool(res.get("grounding_ok", self.grounding_ok)),
            "env_preset": str(res.get("env_preset", self.env_preset)),
            "acoustic_profile": str(res.get("acoustic_profile", self.acoustic_profile)),
            "has_computer": bool(res.get("has_computer", self.has_computer)),
            "furniture_spec": res.get("furniture_spec", self.furniture_spec),
            "hardware": res.get("hardware", {}),
            "domain_telemetry": res.get("domain_telemetry"),
            "causality_report": res.get("causality_report") or {"ok": True, "violations": []},
            "physical_integrity": self.physical_integrity,
            "vibration": dict(res.get("vibration") or {"rms_disp_um": 0.0, "peak_freq_hz": 0.0}),
            "actuator_accounting": dict(res.get("actuator_accounting") or {}),
            "embodiment_capabilities": self.embodiment_capabilities,
            "humans_count": int(res.get("humans_count", self.humans_count)),
            "self_collision_count": int(res.get("self_collision_count", 0)),
            "fat_finger_events": int(res.get("fat_finger_events", 0)),
            "step": self._step_count,
            "sim_time": float(res.get("sim_time", 0.0)),
            "ee_pos": list(res.get("ee_pos", [0.0, 0.0, 0.0])),
            "ee_left_pos": list(res.get("ee_left_pos", [0.0, 0.0, 0.0])),
            "pressed_keys": list(res.get("pressed_keys", [])),
            "mouse_state": dict(res.get("mouse_state", {})),
            "dust_stats": dict(res.get("dust_stats", {})),
            "peripheral_events": list(res.get("peripheral_events", [])),
            "acoustic_events": list(res.get("acoustic_events", [])),
            "total_events": self._total_events,
            "total_acoustic_events": self._total_acoustic_events,
            "audio_rms": float(np.sqrt(np.mean(self._last_audio**2))),
            "task_done": task_done,
            "task_reward": reward,
            "task_info": task_info or {},
            "computer_state": self.computer.state(),
        }
        if res.get("organic_agents") is not None:
            info["organic_agents"] = res["organic_agents"]
        if res.get("multiphysics") is not None:
            info["multiphysics"] = res["multiphysics"]
        return info

    def render_camera(
        self,
        camera_name: str = "desk_overview",
        width: int = 640,
        height: int = 480,
        with_depth: bool = False,
    ) -> np.ndarray | tuple[np.ndarray, np.ndarray]:
        rgb, depth = self._sim.render_camera(
            camera_name=camera_name,
            width=width,
            height=height,
            screen_rgb=self._last_screen,
            with_depth=with_depth,
        )
        if with_depth:
            assert depth is not None
            return rgb, depth
        return rgb

    def render(self) -> np.ndarray:
        return self.render_camera(self.camera, width=self.render_width, height=self.render_height)

    def close(self) -> None:
        self._sim.close()
        if getattr(self, "_owns_computer", True):
            self.computer.close()
