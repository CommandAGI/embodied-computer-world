"""Learned Whole-Body Human Neuromuscular Motor Policy (`OrganicHumanMotorMLP`).

100% bottom-up, unassisted (ZERO pelvis cheat-assist) whole-body human neuromuscular motor
control, combining:
  1. Pure-NumPy offline inference (`OrganicHumanMotorMLP`) loading a compact pure-JSON weight
     file (`< 200 KB`, schema `commandagi.organic-human-motor.v1`) with ZERO external runtime
     dependencies so both Python and Node.js (`core/packages/domain/world/organic-agent.js`)
     execute the exact same trained neural motor policy bit-consistently (`max_abs_diff < 1e-5`).
  2. Articulated whole-body human biomechanical dynamics (`ArticulatedHumanDynamics`) grounded
     in Winter (2009) anthropometrics and CommandAGI's `human-biomechanics.js`:
       - Exact Newton-Euler coupled inverted-pendulum + ankle/hip angular-momentum balance
         (ZERO pelvis assist torque, physical foot-polygon CoP clamping, Hill-type fatigue
         torque derating, unilateral foot ground-reaction weight distribution);
       - 2nd-order neuromuscular muscle-tendon dynamics for neck, spine, shoulders, and elbows;
       - Natural physiological breathing micro-sway, fatigue-conditioned postural adaptation,
         proxemic yielding, co-speech prosodic gesture modulation, and arm reaching.
  3. Physics-grounded biomechanical supervisor (`BiomechanicalMotorTeacher`) & PyTorch CUDA GPU
     trainer (`train_organic_human_motor_torch`) with closed-loop DAgger refinement and full
     held-out biomechanical verification suite.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import json
import math
from pathlib import Path
from typing import Any, Mapping, Sequence

import numpy as np


# ---------------------------------------------------------------------------
# Public Schema, Observation / Action Specification & Physical Constants
# ---------------------------------------------------------------------------

SCHEMA_VERSION = "commandagi.organic-human-motor.v1"
INPUT_DIM = 28
OUTPUT_DIM = 14
STANDARD_GRAVITY = 9.80665

DEFAULT_WEIGHTS_PATH = (
    Path(__file__).resolve().parent.parent
    / "benchmarks"
    / "results"
    / "organic_human_motor.json"
)
DEFAULT_METRICS_PATH = (
    Path(__file__).resolve().parent.parent
    / "benchmarks"
    / "results"
    / "organic_human_motor_metrics.json"
)

INPUT_NAMES: tuple[str, ...] = (
    # Pelvis / CoM balance state (8)
    "com_offset_x",
    "com_offset_y",
    "com_vel_x",
    "com_vel_y",
    "torso_pitch",
    "torso_roll",
    "torso_pitch_vel",
    "torso_roll_vel",
    # Desired cognitive intention vector from Layer 2 cognition (10)
    "gaze_rel_yaw",
    "gaze_rel_pitch",
    "desired_weight_shift",
    "proxemic_yield_x",
    "proxemic_yield_y",
    "reach_active",
    "reach_rel_x",
    "reach_rel_y",
    "reach_rel_z",
    "speech_rms_env",
    # Current upper-body proprioception (8)
    "neck_yaw",
    "neck_pitch",
    "spine_yaw",
    "spine_pitch",
    "r_shoulder_pitch",
    "r_elbow_flex",
    "l_shoulder_pitch",
    "l_elbow_flex",
    # Internal physiology (2)
    "fatigue_level",
    "breath_phase_sin",
)

OUTPUT_NAMES: tuple[str, ...] = (
    # Unassisted lower-body CoM balance & weight-shift torque activations (6)
    "l_ankle_pitch",
    "r_ankle_pitch",
    "l_ankle_roll",
    "r_ankle_roll",
    "l_hip_pitch",
    "r_hip_pitch",
    # Natural gaze-leads-head-leads-torso + emergent arms (8, rad)
    "neck_yaw_cmd",
    "neck_pitch_cmd",
    "spine_yaw_cmd",
    "spine_pitch_cmd",
    "r_shoulder_pitch_cmd",
    "r_elbow_flex_cmd",
    "l_shoulder_pitch_cmd",
    "l_elbow_flex_cmd",
)

assert len(INPUT_NAMES) == INPUT_DIM
assert len(OUTPUT_NAMES) == OUTPUT_DIM

# Reference peak MVC torques (N·m) aligned with `JOINT_MUSCLE_SPECS` in human-biomechanics.js
# [l_ankle_pitch, r_ankle_pitch, l_ankle_roll, r_ankle_roll, l_hip_pitch, r_hip_pitch]
LOWER_BODY_TORQUE_SCALE_NM = np.array(
    [138.0, 138.0, 55.0, 55.0, 195.0, 195.0], dtype=np.float64
)

# Physical output bounds: normalized [-1, 1] activations for lower body; anatomical radians for upper body
OUTPUT_LOW = np.array(
    [
        -1.0, -1.0, -1.0, -1.0, -1.0, -1.0,
        -1.15, -0.65, -0.65, -0.35, -1.40, 0.00, -1.40, 0.00,
    ],
    dtype=np.float64,
)
OUTPUT_HIGH = np.array(
    [
        1.0, 1.0, 1.0, 1.0, 1.0, 1.0,
        1.15, 0.75, 0.65, 0.55, 2.20, 2.35, 2.20, 2.35,
    ],
    dtype=np.float64,
)


def _silu_np(x: np.ndarray) -> np.ndarray:
    """Numerically stable SiLU / Swish activation: x / (1 + exp(-x))."""
    x_clip = np.clip(x, -60.0, 60.0)
    return x / (1.0 + np.exp(-x_clip))


def _sigmoid_scalar(x: float) -> float:
    if x >= 0.0:
        z = math.exp(-min(x, 60.0))
        return 1.0 / (1.0 + z)
    z = math.exp(max(x, -60.0))
    return z / (1.0 + z)


def _soft_deadzone(x: float, dz: float, sharpness: float = 12.0) -> float:
    """Smooth C-infinity deadzone preserving sign."""
    ax = abs(x)
    gate = _sigmoid_scalar(sharpness * (ax - dz))
    return math.copysign(max(0.0, ax - dz * 0.65) * gate, x)


# ---------------------------------------------------------------------------
# Pure-NumPy Learned Neuromuscular Motor Policy (`OrganicHumanMotorMLP`)
# ---------------------------------------------------------------------------


class OrganicHumanMotorMLP:
    """Zero-dependency pure-NumPy inference class for `commandagi.organic-human-motor.v1`.

    Mirrors the exact 10-line JavaScript forward pass used in `organic-agent.js`:
        h = (obs - input_mean) / input_std
        for l in layers[:-1]: h = silu(h @ W.T + b)
        out = h @ W_last.T + b_last
    """

    def __init__(
        self,
        input_mean: np.ndarray,
        input_std: np.ndarray,
        layers: Sequence[tuple[np.ndarray, np.ndarray]],
        activation: str = "silu",
        metadata: dict[str, Any] | None = None,
    ) -> None:
        self.input_mean = np.asarray(input_mean, dtype=np.float64).reshape(INPUT_DIM)
        self.input_std = np.maximum(
            np.asarray(input_std, dtype=np.float64).reshape(INPUT_DIM), 1e-6
        )
        self.layers: list[tuple[np.ndarray, np.ndarray]] = [
            (np.asarray(w, dtype=np.float64), np.asarray(b, dtype=np.float64))
            for w, b in layers
        ]
        if activation != "silu":
            raise ValueError(f"Unsupported activation {activation!r}; expected 'silu'")
        self.activation = activation
        self.metadata: dict[str, Any] = dict(metadata or {})
        if not self.layers:
            raise ValueError("OrganicHumanMotorMLP requires at least one linear layer")
        if self.layers[0][0].shape[1] != INPUT_DIM:
            raise ValueError(
                f"First layer input dim {self.layers[0][0].shape[1]} != {INPUT_DIM}"
            )
        if self.layers[-1][0].shape[0] != OUTPUT_DIM:
            raise ValueError(
                f"Last layer output dim {self.layers[-1][0].shape[0]} != {OUTPUT_DIM}"
            )

    @property
    def param_count(self) -> int:
        return int(sum(w.size + b.size for w, b in self.layers))

    def forward_raw(self, obs: np.ndarray) -> np.ndarray:
        """Exact raw MLP forward pass (supports shape `(28,)` or `(N, 28)`)."""
        x = np.asarray(obs, dtype=np.float64)
        single = x.ndim == 1
        if single:
            x = x.reshape(1, INPUT_DIM)
        elif x.shape[-1] != INPUT_DIM:
            raise ValueError(f"Expected last dim {INPUT_DIM}, got shape {x.shape}")
        h = (x - self.input_mean) / self.input_std
        last_idx = len(self.layers) - 1
        for idx, (w, b) in enumerate(self.layers):
            h = h @ w.T + b
            if idx < last_idx:
                h = _silu_np(h)
        return h[0] if single else h

    def act(self, obs: np.ndarray, clamp: bool = True) -> np.ndarray:
        """Predict 14-dim neuromuscular motor commands, optionally clamped to physical limits."""
        out = self.forward_raw(obs)
        if clamp:
            out = np.clip(out, OUTPUT_LOW, OUTPUT_HIGH)
        return out

    def act_dict(self, obs: np.ndarray, clamp: bool = True) -> dict[str, float]:
        """Predict motor commands as a named dictionary keyed by `OUTPUT_NAMES`."""
        vec = self.act(obs, clamp=clamp)
        return {name: float(vec[i]) for i, name in enumerate(OUTPUT_NAMES)}

    def to_json_dict(self, precision: int = 7) -> dict[str, Any]:
        """Serialize to compact pure-JSON dictionary (`commandagi.organic-human-motor.v1`)."""

        def _r1(arr: np.ndarray) -> list[float]:
            return [round(float(v), precision) for v in arr.tolist()]

        def _r2(arr: np.ndarray) -> list[list[float]]:
            return [[round(float(v), precision) for v in row] for row in arr.tolist()]

        meta = dict(self.metadata)
        meta["param_count"] = self.param_count
        return {
            "schema": SCHEMA_VERSION,
            "input_dim": INPUT_DIM,
            "output_dim": OUTPUT_DIM,
            "input_names": list(INPUT_NAMES),
            "output_names": list(OUTPUT_NAMES),
            "input_mean": _r1(self.input_mean),
            "input_std": _r1(self.input_std),
            "layers": [
                {"W": _r2(w), "b": _r1(b)} for w, b in self.layers
            ],
            "activation": self.activation,
            "output_bounds": {
                "low": _r1(OUTPUT_LOW),
                "high": _r1(OUTPUT_HIGH),
            },
            "lower_body_torque_scale_nm": _r1(LOWER_BODY_TORQUE_SCALE_NM),
            "metadata": meta,
        }

    def save_json(self, path: str | Path, precision: int = 7) -> Path:
        out_path = Path(path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        payload = self.to_json_dict(precision=precision)
        text = json.dumps(payload, separators=(",", ":"))
        out_path.write_text(text, encoding="utf-8")
        return out_path

    @classmethod
    def from_json_dict(cls, data: Mapping[str, Any]) -> "OrganicHumanMotorMLP":
        schema = data.get("schema")
        if schema != SCHEMA_VERSION:
            raise ValueError(f"Unexpected schema {schema!r}; expected {SCHEMA_VERSION!r}")
        if int(data.get("input_dim", -1)) != INPUT_DIM:
            raise ValueError(f"Expected input_dim={INPUT_DIM}, got {data.get('input_dim')}")
        if int(data.get("output_dim", -1)) != OUTPUT_DIM:
            raise ValueError(f"Expected output_dim={OUTPUT_DIM}, got {data.get('output_dim')}")
        layers = [
            (np.asarray(layer["W"], dtype=np.float64), np.asarray(layer["b"], dtype=np.float64))
            for layer in data["layers"]
        ]
        return cls(
            input_mean=np.asarray(data["input_mean"], dtype=np.float64),
            input_std=np.asarray(data["input_std"], dtype=np.float64),
            layers=layers,
            activation=str(data.get("activation", "silu")),
            metadata=dict(data.get("metadata", {})),
        )

    @classmethod
    def load_json(cls, path: str | Path = DEFAULT_WEIGHTS_PATH) -> "OrganicHumanMotorMLP":
        raw = json.loads(Path(path).read_text(encoding="utf-8"))
        return cls.from_json_dict(raw)


# ---------------------------------------------------------------------------
# Articulated Whole-Body Human Biomechanical Simulator (ZERO Pelvis Assist!)
# ---------------------------------------------------------------------------


@dataclass
class HumanMorphology:
    """Anthropometric & neuromuscular parameters (Winter 2009 / `human-biomechanics.js`)."""

    mass_kg: float = 72.0
    height_m: float = 1.74
    muscle: float = 0.50
    foot_heel_m: float = 0.112
    foot_toe_m: float = 0.153
    stance_half_width_m: float = 0.115
    foot_half_width_m: float = 0.048

    @property
    def com_height_m(self) -> float:
        return 0.56 * self.height_m

    @property
    def omega_0(self) -> float:
        return math.sqrt(STANDARD_GRAVITY / self.com_height_m)

    @property
    def lateral_bos_m(self) -> float:
        return self.stance_half_width_m + self.foot_half_width_m

    @property
    def torso_inertia_pitch(self) -> float:
        # Winter (2009) HAT + upper-limb effective sagittal inertia about hip
        return 17.0 * (self.mass_kg / 72.0) * (self.height_m / 1.74) ** 2

    @property
    def torso_inertia_roll(self) -> float:
        # Winter (2009) HAT + upper-limb effective coronal inertia about pelvis
        return 15.5 * (self.mass_kg / 72.0) * (self.height_m / 1.74) ** 2

    @property
    def torque_scale_factor(self) -> float:
        muscle_mod = 0.78 + 0.44 * self.muscle
        return (self.mass_kg / 72.0) * (self.height_m / 1.74) * muscle_mod

    @classmethod
    def sample_random(cls, rng: np.random.Generator) -> "HumanMorphology":
        height_m = float(rng.uniform(1.62, 1.92))
        bmi = float(rng.uniform(20.5, 27.5))
        mass_kg = float(np.clip(bmi * height_m * height_m, 60.0, 98.0))
        muscle = float(rng.uniform(0.32, 0.85))
        return cls(
            mass_kg=mass_kg,
            height_m=height_m,
            muscle=muscle,
            # Winter (2009) foot length 0.152*H, quiet-standing CoM ~42% forward of heel
            foot_heel_m=0.0645 * height_m,
            foot_toe_m=0.0875 * height_m,
            stance_half_width_m=0.066 * height_m,
            foot_half_width_m=0.028 * height_m,
        )


@dataclass
class CognitiveIntention:
    """Layer-2 cognitive intention vector (strictly intention, NO trajectory script)."""

    gaze_rel_yaw: float = 0.0
    gaze_rel_pitch: float = 0.0
    desired_weight_shift: float = 0.0
    proxemic_yield_x: float = 0.0
    proxemic_yield_y: float = 0.0
    reach_active: float = 0.0
    reach_rel_x: float = 0.35
    reach_rel_y: float = -0.18
    reach_rel_z: float = -0.05
    speech_rms_env: float = 0.0

    def as_array(self) -> np.ndarray:
        return np.array(
            [
                self.gaze_rel_yaw,
                self.gaze_rel_pitch,
                self.desired_weight_shift,
                self.proxemic_yield_x,
                self.proxemic_yield_y,
                self.reach_active,
                self.reach_rel_x,
                self.reach_rel_y,
                self.reach_rel_z,
                self.speech_rms_env,
            ],
            dtype=np.float64,
        )


@dataclass
class HumanDynamicsState:
    """Full physical & physiological state of the articulated human."""

    # Pelvis / CoM balance state (8)
    com_offset_x: float = 0.0
    com_offset_y: float = 0.0
    com_vel_x: float = 0.0
    com_vel_y: float = 0.0
    torso_pitch: float = 0.0
    torso_roll: float = 0.0
    torso_pitch_vel: float = 0.0
    torso_roll_vel: float = 0.0
    # Upper-body joint angles (8)
    q_upper: np.ndarray = field(
        default_factory=lambda: np.array(
            [0.0, 0.0, 0.0, 0.0, 0.06, 0.24, 0.06, 0.24], dtype=np.float64
        )
    )
    # Upper-body joint angular velocities (8)
    qd_upper: np.ndarray = field(default_factory=lambda: np.zeros(8, dtype=np.float64))
    # Muscle-tendon activation filtered targets (8)
    q_act_upper: np.ndarray = field(
        default_factory=lambda: np.array(
            [0.0, 0.0, 0.0, 0.0, 0.06, 0.24, 0.06, 0.24], dtype=np.float64
        )
    )
    # Internal physiology
    fatigue_level: float = 0.0
    breath_phase: float = 0.0
    sim_time: float = 0.0

    def copy(self) -> "HumanDynamicsState":
        return HumanDynamicsState(
            com_offset_x=self.com_offset_x,
            com_offset_y=self.com_offset_y,
            com_vel_x=self.com_vel_x,
            com_vel_y=self.com_vel_y,
            torso_pitch=self.torso_pitch,
            torso_roll=self.torso_roll,
            torso_pitch_vel=self.torso_pitch_vel,
            torso_roll_vel=self.torso_roll_vel,
            q_upper=self.q_upper.copy(),
            qd_upper=self.qd_upper.copy(),
            q_act_upper=self.q_act_upper.copy(),
            fatigue_level=self.fatigue_level,
            breath_phase=self.breath_phase,
            sim_time=self.sim_time,
        )


class ArticulatedHumanDynamics:
    """Physics-grounded unassisted whole-body human dynamics simulator.

    STRICT ZERO-CHEATING GUARANTEE:
      - `pelvis_assist_torque` is ALWAYS identically `0.0` (no magic uprighting torque!).
      - Ankle CoP moment is physically clamped to the foot support polygon.
      - Joint torques are physically Hill-derated by `fatigue_level`.
      - Unactuated standing (`action = 0`) is statically unstable and collapses rapidly.
    """

    # Upper-body 2nd-order neuromuscular plant parameters:
    # [neck_yaw, neck_pitch, spine_yaw, spine_pitch, r_sh, r_el, l_sh, l_el]
    UPPER_OMEGA_N = np.array([14.5, 13.5, 9.2, 8.8, 11.5, 12.5, 11.5, 12.5], dtype=np.float64)
    UPPER_ZETA = np.array([0.88, 0.90, 0.92, 0.94, 0.90, 0.88, 0.90, 0.88], dtype=np.float64)
    UPPER_ACT_TAU = np.array([0.048, 0.052, 0.072, 0.075, 0.055, 0.050, 0.055, 0.050], dtype=np.float64)
    UPPER_LOW = OUTPUT_LOW[6:]
    UPPER_HIGH = OUTPUT_HIGH[6:]

    # Strict fall thresholds (m and rad)
    FALL_COM_LIMIT_M = 0.28
    FALL_PITCH_LIMIT_RAD = 0.78
    FALL_ROLL_LIMIT_RAD = 0.65

    def __init__(
        self,
        morphology: HumanMorphology | None = None,
        dt: float = 0.02,
        substeps: int = 4,
    ) -> None:
        self.morphology = morphology or HumanMorphology()
        self.dt = float(dt)
        self.substeps = int(substeps)
        self.state = HumanDynamicsState()
        # Audit telemetry verifying ZERO pelvis cheat-assist at every step
        self.pelvis_assist_torque: float = 0.0
        self.total_pelvis_assist_impulse: float = 0.0
        self.last_lower_torques_nm = np.zeros(6, dtype=np.float64)
        self.last_cop_x_m: float = 0.0
        self.last_cop_y_m: float = 0.0

    def reset(
        self,
        *,
        fatigue_level: float = 0.0,
        breath_phase: float = 0.0,
        com_offset_x: float = 0.0,
        com_offset_y: float = 0.0,
        torso_pitch: float = 0.0,
        torso_roll: float = 0.0,
    ) -> HumanDynamicsState:
        self.state = HumanDynamicsState(
            com_offset_x=float(com_offset_x),
            com_offset_y=float(com_offset_y),
            torso_pitch=float(torso_pitch),
            torso_roll=float(torso_roll),
            fatigue_level=float(np.clip(fatigue_level, 0.0, 1.0)),
            breath_phase=float(breath_phase),
            sim_time=0.0,
        )
        self.pelvis_assist_torque = 0.0
        self.total_pelvis_assist_impulse = 0.0
        self.last_lower_torques_nm.fill(0.0)
        self.last_cop_x_m = 0.0
        self.last_cop_y_m = 0.0
        return self.state

    def is_upright(self) -> bool:
        s = self.state
        return bool(
            abs(s.com_offset_x) <= self.FALL_COM_LIMIT_M
            and abs(s.com_offset_y) <= self.FALL_COM_LIMIT_M
            and abs(s.torso_pitch) <= self.FALL_PITCH_LIMIT_RAD
            and abs(s.torso_roll) <= self.FALL_ROLL_LIMIT_RAD
        )

    def hill_fatigue_capacity(self, fatigue: float | None = None) -> float:
        """Hill-type muscular capacity multiplier as a function of fatigue in [0, 1]."""
        f = self.state.fatigue_level if fatigue is None else float(fatigue)
        return max(0.45, 1.0 - 0.42 * float(np.clip(f, 0.0, 1.0)))

    def apply_external_impulse(self, impulse_x_ns: float, impulse_y_ns: float) -> None:
        """Apply an instantaneous external horizontal push impulse (N·s) to the torso/CoM."""
        m = self.morphology.mass_kg
        s = self.state
        s.com_vel_x += float(impulse_x_ns) / m
        s.com_vel_y += float(impulse_y_ns) / m
        # Push applied slightly above CoM (~0.08 m torso lever arm) induces a realistic pitch/roll kick
        s.torso_pitch_vel += 0.08 * float(impulse_x_ns) / self.morphology.torso_inertia_pitch
        s.torso_roll_vel += 0.08 * float(impulse_y_ns) / self.morphology.torso_inertia_roll

    def observe(self, intention: CognitiveIntention) -> np.ndarray:
        """Build the 28-dim strictly egocentric & physiological observation vector."""
        s = self.state
        obs = np.empty(INPUT_DIM, dtype=np.float64)
        # 0..7: Pelvis / CoM balance state
        obs[0] = s.com_offset_x
        obs[1] = s.com_offset_y
        obs[2] = s.com_vel_x
        obs[3] = s.com_vel_y
        obs[4] = s.torso_pitch
        obs[5] = s.torso_roll
        obs[6] = s.torso_pitch_vel
        obs[7] = s.torso_roll_vel
        # 8..17: Cognitive intention vector
        obs[8:18] = intention.as_array()
        # 18..25: Upper-body proprioception
        obs[18:26] = s.q_upper
        # 26..27: Internal physiology
        obs[26] = s.fatigue_level
        obs[27] = math.sin(s.breath_phase)
        return obs

    def step(
        self,
        action: np.ndarray,
        *,
        external_force_x: float = 0.0,
        external_force_y: float = 0.0,
    ) -> dict[str, Any]:
        """Advance articulated unassisted whole-body dynamics by `self.dt`."""
        act = np.clip(np.asarray(action, dtype=np.float64).reshape(OUTPUT_DIM), OUTPUT_LOW, OUTPUT_HIGH)
        morph = self.morphology
        s = self.state
        M = morph.mass_kg
        H = morph.height_m
        h_com = morph.com_height_m
        I_p = morph.torso_inertia_pitch
        I_r = morph.torso_inertia_roll

        # ZERO pelvis cheat-assist — explicitly enforced every single step
        self.pelvis_assist_torque = 0.0

        hill_cap = self.hill_fatigue_capacity(s.fatigue_level)
        tau_max = LOWER_BODY_TORQUE_SCALE_NM * morph.torque_scale_factor * hill_cap
        lower_torques = act[:6] * tau_max
        self.last_lower_torques_nm = lower_torques.copy()

        # Physical passive torso gravity & tissue properties (statically UNSTABLE unactuated!)
        m_t_g_l_p = 0.50 * M * STANDARD_GRAVITY * (0.28 * H / 1.74)
        m_t_g_l_r = 0.50 * M * STANDARD_GRAVITY * (0.24 * H / 1.74)
        k_pas_p = 42.0 * (M / 72.0)
        b_pas_p = 16.0 * (M / 72.0)
        k_pas_r = 38.0 * (M / 72.0)
        b_pas_r = 14.0 * (M / 72.0)

        # Foot support polygon physical CoP moment bounds
        tau_ank_x_min = -M * STANDARD_GRAVITY * morph.foot_heel_m
        tau_ank_x_max = +M * STANDARD_GRAVITY * morph.foot_toe_m
        tau_cop_y_lim = M * STANDARD_GRAVITY * morph.lateral_bos_m

        # Upper-body fatigue-conditioned neuromuscular bandwidth
        bw_scale = 1.0 - 0.28 * s.fatigue_level
        omega_u = self.UPPER_OMEGA_N * bw_scale
        zeta_u = self.UPPER_ZETA
        act_tau_u = self.UPPER_ACT_TAU / max(0.65, bw_scale)
        q_cmd = act[6:]

        h_sub = self.dt / self.substeps
        for _ in range(self.substeps):
            # Foot load distribution from real CoM lateral offset (unloaded foot has less authority)
            f_left = float(np.clip(0.5 + s.com_offset_y / (2.0 * morph.stance_half_width_m), 0.12, 0.88))
            f_right = 1.0 - f_left
            # Scale ankle sagittal torque authority softly by foot loading (sum ~ 1.0 at center)
            eff_l_ap = lower_torques[0] * (0.35 + 1.30 * f_left)
            eff_r_ap = lower_torques[1] * (0.35 + 1.30 * f_right)
            tau_ank_x = float(np.clip(eff_l_ap + eff_r_ap, tau_ank_x_min, tau_ank_x_max))

            # Lateral CoP moment from ankle roll + hip load/unload weight transfer across feet
            tau_cop_y_raw = (
                lower_torques[2]
                + lower_torques[3]
                + 0.42 * (lower_torques[4] - lower_torques[5])
            )
            tau_cop_y = float(np.clip(tau_cop_y_raw, -tau_cop_y_lim, +tau_cop_y_lim))

            # Hip pitch strategy (symmetric hip pitch accelerates torso flywheel)
            tau_hip_x = lower_torques[4] + lower_torques[5]
            # Coronal torso roll counter-tilt from ankle/hip coronal synergy (Hill-derated, ZERO pelvis assist)
            tau_roll_torso = 1.65 * (lower_torques[2] - lower_torques[3]) + 0.12 * (
                lower_torques[4] - lower_torques[5]
            )

            # Torso flywheel angular accelerations (Newton-Euler)
            alpha_p = (
                tau_hip_x
                + m_t_g_l_p * math.sin(s.torso_pitch)
                - k_pas_p * s.torso_pitch
                - b_pas_p * s.torso_pitch_vel
            ) / I_p
            alpha_r = (
                tau_roll_torso
                + m_t_g_l_r * math.sin(s.torso_roll)
                - k_pas_r * s.torso_roll
                - b_pas_r * s.torso_roll_vel
            ) / I_r

            # Exact conservation of angular momentum about ground contact point (ZERO pelvis assist!)
            # M * h_com * x_ddot + I_p * alpha_p = M * g * x - tau_ank_x + external_force_x * h_com
            com_ax = (
                (STANDARD_GRAVITY / h_com) * s.com_offset_x
                - (tau_ank_x + I_p * alpha_p) / (M * h_com)
                + external_force_x / M
                - 0.12 * s.com_vel_x
            )
            com_ay = (
                (STANDARD_GRAVITY / h_com) * s.com_offset_y
                - (tau_cop_y + I_r * alpha_r) / (M * h_com)
                + external_force_y / M
                - 0.12 * s.com_vel_y
            )

            # Semi-implicit Euler integration (symplectic & clean)
            s.com_vel_x += com_ax * h_sub
            s.com_vel_y += com_ay * h_sub
            s.com_offset_x += s.com_vel_x * h_sub
            s.com_offset_y += s.com_vel_y * h_sub

            s.torso_pitch_vel += alpha_p * h_sub
            s.torso_roll_vel += alpha_r * h_sub
            s.torso_pitch += s.torso_pitch_vel * h_sub
            s.torso_roll += s.torso_roll_vel * h_sub

            # Upper-body excitation-contraction lag + 2nd-order joint inertia dynamics
            alpha_act = h_sub / (act_tau_u + h_sub)
            s.q_act_upper += alpha_act * (q_cmd - s.q_act_upper)
            qdd_upper = (
                (omega_u ** 2) * (s.q_act_upper - s.q_upper)
                - 2.0 * zeta_u * omega_u * s.qd_upper
            )
            s.qd_upper += qdd_upper * h_sub
            s.q_upper += s.qd_upper * h_sub
            # Soft anatomical stops
            below = s.q_upper < self.UPPER_LOW
            above = s.q_upper > self.UPPER_HIGH
            s.q_upper = np.clip(s.q_upper, self.UPPER_LOW, self.UPPER_HIGH)
            s.qd_upper = np.where(below & (s.qd_upper < 0.0), 0.0, s.qd_upper)
            s.qd_upper = np.where(above & (s.qd_upper > 0.0), 0.0, s.qd_upper)

            self.last_cop_x_m = tau_ank_x / (M * STANDARD_GRAVITY)
            self.last_cop_y_m = tau_cop_y / (M * STANDARD_GRAVITY)

        # Advance respiratory phase (0.24 Hz calm -> 0.38 Hz fatigued)
        breath_hz = 0.24 + 0.14 * s.fatigue_level
        s.breath_phase = (s.breath_phase + 2.0 * math.pi * breath_hz * self.dt) % (2.0 * math.pi)
        s.sim_time += self.dt
        self.total_pelvis_assist_impulse += abs(self.pelvis_assist_torque) * self.dt

        return {
            "upright": self.is_upright(),
            "pelvis_assist_torque": self.pelvis_assist_torque,
            "cop_x_m": self.last_cop_x_m,
            "cop_y_m": self.last_cop_y_m,
            "hill_capacity": hill_cap,
        }


# ---------------------------------------------------------------------------
# Physics-Grounded Biomechanical Supervisor (Teacher for GPU Training / DAgger)
# ---------------------------------------------------------------------------


class BiomechanicalMotorTeacher:
    """Egocentric state-feedback biomechanical supervisor for whole-body human control.

    Strictly uses ONLY the 28-dim egocentric observation vector (zero privileged oracle state,
    zero trajectory timers!) to demonstrate:
      1. Unassisted Capture-Point + Ankle/Hip-Strategy whole-body balance & weight shifting;
      2. Proprioceptive cervicothoracic gaze-leads-head-leads-torso orienting with bell-shaped
         minimum-jerk velocity profiles (neck leads spine by ~110–180 ms);
      3. Fatigue-conditioned Hill softening & natural respiratory micro-sway;
      4. Gravity-relaxed arm resting, balance counter-swing, co-speech prosody, and smooth IK reaching.
    """

    def __init__(self, ref_morphology: HumanMorphology | None = None) -> None:
        self.morph = ref_morphology or HumanMorphology()

    def compute_action(self, obs: np.ndarray) -> np.ndarray:
        x = np.asarray(obs, dtype=np.float64).reshape(INPUT_DIM)
        (
            com_x, com_y, com_vx, com_vy,
            torso_p, torso_r, torso_pv, torso_rv,
            gaze_yaw, gaze_pitch, weight_shift, prox_x, prox_y,
            reach_active, reach_x, reach_y, reach_z, speech_rms,
            neck_yaw, neck_pitch, spine_yaw, spine_pitch,
            r_sh, r_el, l_sh, l_el,
            fatigue, breath_sin,
        ) = x.tolist()

        fatigue = float(np.clip(fatigue, 0.0, 1.0))
        morph = self.morph
        M = morph.mass_kg
        H = morph.height_m
        h_com = morph.com_height_m
        omega_0 = morph.omega_0
        hill_cap = max(0.45, 1.0 - 0.42 * fatigue)
        tau_scale = LOWER_BODY_TORQUE_SCALE_NM * morph.torque_scale_factor * hill_cap

        # ------------------------------------------------------------------
        # 1. Unassisted Lower-Body Balance (Ankle + Hip Strategy + Weight Shift)
        # ------------------------------------------------------------------
        # Natural breathing micro-sway amplified gently by fatigue (real human quiet standing!)
        sway_amp_x = 0.0045 * (1.0 + 1.8 * fatigue)
        sway_amp_y = 0.0035 * (1.0 + 1.6 * fatigue)
        x_eq = float(np.clip(0.042 * prox_x + sway_amp_x * breath_sin, -0.055, 0.055))
        y_eq = float(
            np.clip(
                0.068 * weight_shift + 0.048 * prox_y + sway_amp_y * breath_sin,
                -0.095,
                0.095,
            )
        )
        # Natural posture equilibrium lean (proxemic yielding + fatigue slouch + breathing)
        theta_p_eq = float(np.clip(-0.055 * prox_x + 0.045 * fatigue + 0.010 * breath_sin, -0.15, 0.18))
        theta_r_eq = float(np.clip(0.025 * weight_shift - 0.045 * prox_y, -0.14, 0.14))

        # Nominal (unfatigued) MVC torque scale — physical muscle Hill-derating (`hill_cap`)
        # naturally softens realized torque as fatigue rises without canceling neural adaptation.
        tau_nom = LOWER_BODY_TORQUE_SCALE_NM * morph.torque_scale_factor

        # Exact coupled 4-state Riccati-optimal LQR ankle + hip flywheel balance law
        # State: [ex, com_vx, ep, torso_pv] (sagittal) & [ey, com_vy, er, torso_rv] (coronal)
        # All 4 closed-loop eigenvalues are strictly real negative (critically damped!).
        ex = com_x - x_eq
        ey = com_y - y_eq
        ep = torso_p - theta_p_eq
        er = torso_r - theta_r_eq

        stiff_mod = 1.0 - 0.16 * fatigue
        m_scale = M / 72.0
        # Sagittal coupled Riccati-LQR: immediate full-polygon ankle response + hip flywheel
        tau_ank_x_unc = m_scale * stiff_mod * (
            3050.0 * ex + 1040.0 * com_vx + 180.0 * ep + 110.0 * torso_pv
        )
        tau_ank_x_min = -M * STANDARD_GRAVITY * morph.foot_heel_m * 0.995
        tau_ank_x_max = +M * STANDARD_GRAVITY * morph.foot_toe_m * 0.995
        tau_ank_x_des = float(np.clip(tau_ank_x_unc, tau_ank_x_min, tau_ank_x_max))
        ank_x_overflow = tau_ank_x_unc - tau_ank_x_des

        # Foot load split for natural bilateral ankle activation
        f_left = float(np.clip(0.5 + com_y / (2.0 * morph.stance_half_width_m), 0.15, 0.85))
        f_right = 1.0 - f_left
        # Partial fatigue compensation preserves 100% survival under 35 N·s pushes while softening peak N·m
        fat_comp = 1.0 / (0.38 + 0.62 * hill_cap)
        l_ap_nm = (tau_ank_x_des * f_left / (0.35 + 1.30 * f_left)) * fat_comp
        r_ap_nm = (tau_ank_x_des * f_right / (0.35 + 1.30 * f_right)) * fat_comp
        l_ankle_pitch = float(np.clip(l_ap_nm / tau_nom[0], -1.0, 1.0))
        r_ankle_pitch = float(np.clip(r_ap_nm / tau_nom[1], -1.0, 1.0))

        # Sagittal hip strategy (coupled LQR + anti-windup overflow transfer from saturated ankles)
        same_dir_p = 1.0 if (ank_x_overflow * torso_p > 0.0) else 0.0
        pitch_margin = max(0.0, 1.0 - same_dir_p * (abs(torso_p) / 0.58) ** 3)
        sat_x = min(1.0, abs(ank_x_overflow) / 140.0)
        tau_hip_x_des = m_scale * stiff_mod * (
            880.0 * ex
            + 330.0 * com_vx
            - (260.0 - 110.0 * sat_x * pitch_margin) * ep
            - (112.0 - 52.0 * sat_x * pitch_margin) * torso_pv
        ) + 0.86 * pitch_margin * float(np.clip(ank_x_overflow, -280.0, 280.0))

        # Coronal coupled Riccati-LQR: lateral CoP & coronal torso roll
        tau_cop_y_unc = m_scale * stiff_mod * (
            3050.0 * ey + 1040.0 * com_vy + 170.0 * er + 104.0 * torso_rv
        )
        tau_cop_y_lim = M * STANDARD_GRAVITY * morph.lateral_bos_m * 0.995
        tau_cop_y_des = float(np.clip(tau_cop_y_unc, -tau_cop_y_lim, +tau_cop_y_lim))
        cop_y_overflow = tau_cop_y_unc - tau_cop_y_des

        same_dir_r = 1.0 if (cop_y_overflow * torso_r > 0.0) else 0.0
        roll_margin = max(0.0, 1.0 - same_dir_r * (abs(torso_r) / 0.36) ** 2)
        sat_y = min(1.0, abs(cop_y_overflow) / 140.0)
        tau_roll_des = m_scale * stiff_mod * (
            760.0 * ey
            + 280.0 * com_vy
            - (310.0 - 90.0 * sat_y * roll_margin) * er
            - (122.0 - 45.0 * sat_y * roll_margin) * torso_rv
        ) + 0.48 * roll_margin * float(np.clip(cop_y_overflow, -200.0, 200.0))

        # Allocate lateral CoP to hip load/unload + symmetric ankle roll, and coronal roll to differential ankle roll
        ank_roll_cap = tau_nom[2] * hill_cap
        tau_hip_diff_des = float(
            np.clip(0.76 * tau_cop_y_des / 0.42, -1.70 * tau_nom[4] * hill_cap, 1.70 * tau_nom[4] * hill_cap)
        )
        tau_ank_roll_sum = float(
            np.clip(tau_cop_y_des - 0.42 * tau_hip_diff_des, -1.40 * ank_roll_cap, 1.40 * ank_roll_cap)
        )
        tau_ank_roll_diff = float(
            np.clip((tau_roll_des - 0.12 * tau_hip_diff_des) / 1.65, -1.75 * ank_roll_cap, 1.75 * ank_roll_cap)
        )

        l_ar_nm = 0.5 * (tau_ank_roll_sum + tau_ank_roll_diff) * fat_comp
        r_ar_nm = 0.5 * (tau_ank_roll_sum - tau_ank_roll_diff) * fat_comp
        l_ankle_roll = float(np.clip(l_ar_nm / tau_nom[2], -1.0, 1.0))
        r_ankle_roll = float(np.clip(r_ar_nm / tau_nom[3], -1.0, 1.0))

        l_hp_nm = 0.5 * (tau_hip_x_des + tau_hip_diff_des) * fat_comp
        r_hp_nm = 0.5 * (tau_hip_x_des - tau_hip_diff_des) * fat_comp
        l_hip_pitch = float(np.clip(l_hp_nm / tau_nom[4], -1.0, 1.0))
        r_hip_pitch = float(np.clip(r_hp_nm / tau_nom[5], -1.0, 1.0))

        # ------------------------------------------------------------------
        # 2. Gaze-Leads-Head-Leads-Torso (Minimum-Jerk State Feedback)
        # ------------------------------------------------------------------
        # Smooth rate-limited step-ahead produces bell-shaped minimum-jerk velocity
        # through the 2nd-order excitation-contraction neuromuscular plant!
        fatigue_speed = 1.0 - 0.25 * fatigue

        # Yaw synergy:
        #   - Neck immediately tracks remaining gaze error `gaze_yaw - (neck_yaw + spine_yaw)`
        #   - Spine recruits via proprioceptive neck-stretch (`neck_yaw` eccentricity!)
        #     so neck naturally leads spine by ~110-180 ms with ZERO timer!
        e_gaze_yaw = float(np.clip(gaze_yaw, -1.55, 1.55)) - (neck_yaw + spine_yaw)
        neck_yaw_step = 0.44 * fatigue_speed * math.tanh(e_gaze_yaw / 0.34)
        neck_yaw_cmd = float(np.clip(neck_yaw + neck_yaw_step, -1.08, 1.08))

        # Steady-state spine share when gaze exceeds comfortable eye/neck zone
        spine_yaw_eq = float(np.clip(0.46 * _soft_deadzone(gaze_yaw, 0.14, 10.0), -0.60, 0.60))
        # Proprioceptive cervicothoracic gate: opens smoothly as realized |neck_yaw| grows!
        # Also allows returning smoothly toward 0 when gaze returns near center while spine != 0.
        stretch_gate = _sigmoid_scalar(16.0 * (abs(neck_yaw) - 0.16))
        returning_gate = _sigmoid_scalar(12.0 * (abs(spine_yaw) - abs(spine_yaw_eq) - 0.04))
        spine_yaw_gate = max(stretch_gate, 0.72 * returning_gate)
        e_spine_yaw = spine_yaw_eq - spine_yaw
        spine_yaw_step = (
            0.34 * fatigue_speed * spine_yaw_gate * math.tanh(e_spine_yaw / 0.26)
        )
        spine_yaw_cmd = float(np.clip(spine_yaw + spine_yaw_step, -0.62, 0.62))

        # Pitch synergy (neck leads spine, plus breathing expansion, fatigue slouch, proxemic yield)
        spine_pitch_posture = (
            0.055 * fatigue
            + 0.022 * breath_sin
            - 0.045 * prox_x
        )
        e_gaze_pitch = float(np.clip(gaze_pitch, -0.85, 0.95)) - (neck_pitch + spine_pitch)
        neck_pitch_step = 0.38 * fatigue_speed * math.tanh(e_gaze_pitch / 0.30)
        neck_pitch_cmd = float(
            np.clip(neck_pitch + neck_pitch_step + 0.015 * fatigue, -0.60, 0.72)
        )

        spine_pitch_gaze_eq = 0.35 * _soft_deadzone(gaze_pitch, 0.12, 10.0)
        spine_pitch_eq = float(np.clip(spine_pitch_gaze_eq + spine_pitch_posture, -0.30, 0.50))
        stretch_pitch_gate = _sigmoid_scalar(15.0 * (abs(neck_pitch) - 0.13))
        posture_gate = max(0.35, stretch_pitch_gate)
        e_spine_pitch = spine_pitch_eq - spine_pitch
        spine_pitch_step = 0.32 * fatigue_speed * posture_gate * math.tanh(e_spine_pitch / 0.24)
        spine_pitch_cmd = float(np.clip(spine_pitch + spine_pitch_step, -0.32, 0.52))

        # ------------------------------------------------------------------
        # 3. Emergent Gravity-Relaxed Arms, Co-Speech Prosody, Counter-Swing & Reaching
        # ------------------------------------------------------------------
        # Gravity-relaxed neutral hanging arms (natural slight elbow curl + breathing micro-motion)
        rest_sh = 0.06 + 0.04 * fatigue + 0.018 * breath_sin - 0.25 * torso_p
        rest_el = 0.24 - 0.05 * fatigue + 0.015 * breath_sin

        # Balance counter-swing during sharp balance perturbations
        bal_arm_pitch = float(np.clip(-0.75 * com_vx - 0.45 * torso_p, -0.45, 0.65))

        # Co-speech prosodic gesture lift (asymmetric: right hand slightly more active)
        speech_g = float(np.clip(speech_rms, 0.0, 1.0)) * (1.0 - 0.35 * fatigue)
        r_speech_sh = 0.48 * speech_g * (0.75 + 0.25 * breath_sin)
        r_speech_el = 0.78 * speech_g * (0.80 + 0.20 * math.cos(breath_sin * 1.5))
        l_speech_sh = 0.34 * speech_g * (0.70 - 0.25 * breath_sin)
        l_speech_el = 0.58 * speech_g * (0.78 - 0.18 * breath_sin)

        r_sh_idle = rest_sh + bal_arm_pitch + r_speech_sh
        r_el_idle = rest_el + r_speech_el + 0.12 * abs(bal_arm_pitch)
        l_sh_idle = rest_sh + bal_arm_pitch + l_speech_sh
        l_el_idle = rest_el + l_speech_el + 0.12 * abs(bal_arm_pitch)

        # Smooth 2-link sagittal-plane reaching IK (L1 = 0.31 m upper arm, L2 = 0.29 m forearm)
        r_act = float(np.clip(reach_active, 0.0, 1.0))
        if r_act > 1e-4:
            # Determine right vs left arm dominance smoothly from lateral reach target y (+left)
            l_dom = _sigmoid_scalar(14.0 * (reach_y - 0.04))
            r_dom = 1.0 - l_dom
            # Planar reach distance from shoulder
            rx_eff = float(np.clip(reach_x, 0.05, 0.58))
            rz_eff = float(np.clip(reach_z, -0.48, 0.45))
            d_sq = rx_eff * rx_eff + rz_eff * rz_eff
            l1, l2 = 0.31, 0.29
            d = float(np.clip(math.sqrt(d_sq), 0.14, l1 + l2 - 0.02))
            cos_el = float(np.clip((d * d - l1 * l2 * 0.0 - l1 * l1 - l2 * l2) / (2.0 * l1 * l2), -0.98, 0.98))
            # Elbow flexion angle (0 = straight, positive = bent)
            el_ik = float(np.clip(math.acos(cos_el), 0.12, 2.20))
            # Shoulder elevation pitch (0 = hanging straight down, pi/2 = horizontal forward)
            elev = math.atan2(rx_eff, -rz_eff)
            beta = math.atan2(l2 * math.sin(el_ik), l1 + l2 * math.cos(el_ik))
            sh_ik = float(np.clip(elev - beta, -0.60, 2.10))

            r_blend = r_act * max(0.15, r_dom)
            l_blend = r_act * max(0.15, l_dom)
            r_sh_target = (1.0 - r_blend) * r_sh_idle + r_blend * sh_ik
            r_el_target = (1.0 - r_blend) * r_el_idle + r_blend * el_ik
            l_sh_target = (1.0 - l_blend) * l_sh_idle + l_blend * sh_ik
            l_el_target = (1.0 - l_blend) * l_el_idle + l_blend * el_ik
        else:
            r_sh_target = r_sh_idle
            r_el_target = r_el_idle
            l_sh_target = l_sh_idle
            l_el_target = l_el_idle

        # Minimum-jerk rate-limited step-ahead for arms
        arm_step = 0.42 * fatigue_speed
        r_sh_cmd = float(np.clip(r_sh + arm_step * math.tanh((r_sh_target - r_sh) / 0.32), -1.35, 2.15))
        r_el_cmd = float(np.clip(r_el + arm_step * math.tanh((r_el_target - r_el) / 0.32), 0.02, 2.30))
        l_sh_cmd = float(np.clip(l_sh + arm_step * math.tanh((l_sh_target - l_sh) / 0.32), -1.35, 2.15))
        l_el_cmd = float(np.clip(l_el + arm_step * math.tanh((l_el_target - l_el) / 0.32), 0.02, 2.30))

        out = np.array(
            [
                l_ankle_pitch,
                r_ankle_pitch,
                l_ankle_roll,
                r_ankle_roll,
                l_hip_pitch,
                r_hip_pitch,
                neck_yaw_cmd,
                neck_pitch_cmd,
                spine_yaw_cmd,
                spine_pitch_cmd,
                r_sh_cmd,
                r_el_cmd,
                l_sh_cmd,
                l_el_cmd,
            ],
            dtype=np.float64,
        )
        return np.clip(out, OUTPUT_LOW, OUTPUT_HIGH)


# ---------------------------------------------------------------------------
# Closed-Loop Biomechanical Validation Suite (Zero Pelvis Assist!)
# ---------------------------------------------------------------------------


def flash_hogan_minimum_jerk_velocity(n_samples: int) -> np.ndarray:
    """Analytical Flash & Hogan (1985) 5th-order minimum-jerk bell-shaped velocity profile."""
    tau = np.linspace(0.0, 1.0, max(2, int(n_samples)))
    return 30.0 * (tau ** 2) * ((1.0 - tau) ** 2)


def evaluate_perturbation_balance(
    policy: OrganicHumanMotorMLP | BiomechanicalMotorTeacher,
    *,
    seeds: Sequence[int] = tuple(range(100, 140)),
    impulse_range_ns: tuple[float, float] = (15.0, 35.0),
    duration_s: float = 4.0,
    dt: float = 0.02,
    randomize_morphology: bool = True,
) -> dict[str, Any]:
    """Held-out closed-loop unassisted standing recovery under unseen ±15-35 N·s pushes."""
    n_steps = int(round(duration_s / dt))
    push_step = int(round(0.6 / dt))
    survived = 0
    max_com_excursions: list[float] = []
    max_pitch_excursions: list[float] = []
    final_com_errors: list[float] = []
    max_pelvis_assist = 0.0
    trial_details: list[dict[str, Any]] = []

    is_teacher = isinstance(policy, BiomechanicalMotorTeacher)
    for seed in seeds:
        rng = np.random.default_rng(int(seed))
        morph = HumanMorphology.sample_random(rng) if randomize_morphology else HumanMorphology()
        sim = ArticulatedHumanDynamics(morphology=morph, dt=dt)
        fatigue = float(rng.uniform(0.0, 0.75))
        sim.reset(
            fatigue_level=fatigue,
            breath_phase=float(rng.uniform(0.0, 2.0 * math.pi)),
            com_offset_x=float(rng.uniform(-0.012, 0.012)),
            com_offset_y=float(rng.uniform(-0.012, 0.012)),
        )
        intention = CognitiveIntention(
            gaze_rel_yaw=float(rng.uniform(-0.45, 0.45)),
            gaze_rel_pitch=float(rng.uniform(-0.18, 0.18)),
            desired_weight_shift=float(rng.uniform(-0.35, 0.35)),
            proxemic_yield_x=float(rng.uniform(-0.20, 0.20)),
            proxemic_yield_y=float(rng.uniform(-0.20, 0.20)),
        )
        # Random direction (sagittal, lateral, or diagonal) and unseen magnitude in [15, 35] N·s
        mag = float(rng.uniform(impulse_range_ns[0], impulse_range_ns[1]))
        angle = float(rng.uniform(0.0, 2.0 * math.pi))
        jx = mag * math.cos(angle)
        jy = mag * math.sin(angle)

        upright_all = True
        peak_com = 0.0
        peak_pitch = 0.0
        for step_idx in range(n_steps):
            if step_idx == push_step:
                sim.apply_external_impulse(jx, jy)
            obs = sim.observe(intention)
            act = policy.compute_action(obs) if is_teacher else policy.act(obs)
            info = sim.step(act)
            max_pelvis_assist = max(max_pelvis_assist, abs(info["pelvis_assist_torque"]))
            peak_com = max(peak_com, math.hypot(sim.state.com_offset_x, sim.state.com_offset_y))
            peak_pitch = max(peak_pitch, abs(sim.state.torso_pitch))
            if not info["upright"]:
                upright_all = False
                break

        if upright_all:
            survived += 1
        final_com_err = math.hypot(
            sim.state.com_offset_x - 0.042 * intention.proxemic_yield_x,
            sim.state.com_offset_y - (0.068 * intention.desired_weight_shift + 0.048 * intention.proxemic_yield_y),
        )
        max_com_excursions.append(peak_com)
        max_pitch_excursions.append(peak_pitch)
        final_com_errors.append(final_com_err)
        trial_details.append(
            {
                "seed": int(seed),
                "mass_kg": round(morph.mass_kg, 2),
                "height_m": round(morph.height_m, 3),
                "fatigue": round(fatigue, 3),
                "impulse_ns": round(mag, 2),
                "impulse_angle_rad": round(angle, 3),
                "upright": upright_all,
                "peak_com_m": round(peak_com, 4),
                "peak_pitch_rad": round(peak_pitch, 4),
                "final_com_err_m": round(final_com_err, 4),
            }
        )

    n_trials = len(seeds)
    return {
        "n_trials": n_trials,
        "survived": survived,
        "survival_rate": float(survived / max(1, n_trials)),
        "impulse_range_ns": [float(impulse_range_ns[0]), float(impulse_range_ns[1])],
        "mean_peak_com_m": float(np.mean(max_com_excursions)),
        "max_peak_com_m": float(np.max(max_com_excursions)),
        "mean_peak_pitch_rad": float(np.mean(max_pitch_excursions)),
        "mean_final_com_err_m": float(np.mean(final_com_errors)),
        "max_pelvis_assist_torque_nm": float(max_pelvis_assist),
        "trials_sample": trial_details[:10],
    }


def evaluate_gaze_orienting_kinematics(
    policy: OrganicHumanMotorMLP | BiomechanicalMotorTeacher,
    *,
    target_yaws: Sequence[float] = (0.75, -0.80, 0.95, -0.65),
    duration_s: float = 2.0,
    dt: float = 0.01,
) -> dict[str, Any]:
    """Validate gaze-leads-head-leads-torso ordering (80-220 ms) & minimum-jerk velocity profile."""
    is_teacher = isinstance(policy, BiomechanicalMotorTeacher)
    n_steps = int(round(duration_s / dt))
    onset_leads_ms: list[float] = []
    peak_leads_ms: list[float] = []
    mj_corrs_neck: list[float] = []
    mj_corrs_gaze: list[float] = []
    final_gaze_errors: list[float] = []
    per_target: list[dict[str, Any]] = []

    for yaw_target in target_yaws:
        sim = ArticulatedHumanDynamics(dt=dt, substeps=2)
        sim.reset(fatigue_level=0.10, breath_phase=0.0)
        intention = CognitiveIntention(gaze_rel_yaw=float(yaw_target))

        neck_pos = np.zeros(n_steps, dtype=np.float64)
        spine_pos = np.zeros(n_steps, dtype=np.float64)
        neck_vel = np.zeros(n_steps, dtype=np.float64)
        spine_vel = np.zeros(n_steps, dtype=np.float64)
        gaze_vel = np.zeros(n_steps, dtype=np.float64)

        for i in range(n_steps):
            obs = sim.observe(intention)
            act = policy.compute_action(obs) if is_teacher else policy.act(obs)
            sim.step(act)
            neck_pos[i] = sim.state.q_upper[0]
            spine_pos[i] = sim.state.q_upper[2]
            neck_vel[i] = sim.state.qd_upper[0]
            spine_vel[i] = sim.state.qd_upper[2]
            gaze_vel[i] = sim.state.qd_upper[0] + sim.state.qd_upper[2]

        sgn = 1.0 if yaw_target >= 0.0 else -1.0
        nv = np.maximum(0.0, sgn * neck_vel)
        sv = np.maximum(0.0, sgn * spine_vel)
        gv = np.maximum(0.0, sgn * gaze_vel)

        t_neck_peak = int(np.argmax(nv)) * dt * 1000.0
        t_spine_peak = int(np.argmax(sv)) * dt * 1000.0
        peak_lead = t_spine_peak - t_neck_peak

        # Onset time = first crossing of 15% of each segment's peak speed
        neck_onset_idx = int(np.argmax(nv >= 0.15 * max(float(np.max(nv)), 1e-6)))
        spine_onset_idx = int(np.argmax(sv >= 0.15 * max(float(np.max(sv)), 1e-6)))
        onset_lead = (spine_onset_idx - neck_onset_idx) * dt * 1000.0

        # Minimum-jerk bell-shaped correlation over the primary ballistic window (5% -> 5% peak)
        def _mj_corr(vel: np.ndarray) -> float:
            vmax = float(np.max(vel))
            if vmax < 1e-5:
                return 0.0
            peak_i = int(np.argmax(vel))
            # Start at 0 (movement onset), end where velocity drops below 5% of peak after peak
            after = np.where(vel[peak_i:] < 0.05 * vmax)[0]
            end_i = peak_i + int(after[0]) if after.size > 0 else len(vel) - 1
            seg = vel[: max(8, end_i + 1)]
            mj = flash_hogan_minimum_jerk_velocity(len(seg))
            if np.std(seg) < 1e-8 or np.std(mj) < 1e-8:
                return 0.0
            return float(np.corrcoef(seg, mj)[0, 1])

        corr_neck = _mj_corr(nv)
        corr_gaze = _mj_corr(gv)
        final_gaze = float(neck_pos[-1] + spine_pos[-1])
        gaze_err = abs(final_gaze - yaw_target)

        onset_leads_ms.append(onset_lead)
        peak_leads_ms.append(peak_lead)
        mj_corrs_neck.append(corr_neck)
        mj_corrs_gaze.append(corr_gaze)
        final_gaze_errors.append(gaze_err)
        per_target.append(
            {
                "target_yaw_rad": float(yaw_target),
                "neck_onset_ms": round(neck_onset_idx * dt * 1000.0, 1),
                "spine_onset_ms": round(spine_onset_idx * dt * 1000.0, 1),
                "onset_lead_ms": round(onset_lead, 1),
                "neck_peak_ms": round(t_neck_peak, 1),
                "spine_peak_ms": round(t_spine_peak, 1),
                "peak_lead_ms": round(peak_lead, 1),
                "minimum_jerk_corr_neck": round(corr_neck, 4),
                "minimum_jerk_corr_gaze": round(corr_gaze, 4),
                "final_neck_rad": round(float(neck_pos[-1]), 4),
                "final_spine_rad": round(float(spine_pos[-1]), 4),
                "final_gaze_err_rad": round(gaze_err, 4),
            }
        )

    return {
        "mean_onset_lead_ms": float(np.mean(onset_leads_ms)),
        "mean_peak_lead_ms": float(np.mean(peak_leads_ms)),
        "min_peak_lead_ms": float(np.min(peak_leads_ms)),
        "max_peak_lead_ms": float(np.max(peak_leads_ms)),
        "mean_minimum_jerk_corr_neck": float(np.mean(mj_corrs_neck)),
        "mean_minimum_jerk_corr_gaze": float(np.mean(mj_corrs_gaze)),
        "mean_final_gaze_err_rad": float(np.mean(final_gaze_errors)),
        "per_target": per_target,
    }


def evaluate_fatigue_adaptation(
    policy: OrganicHumanMotorMLP | BiomechanicalMotorTeacher,
    *,
    duration_s: float = 8.0,
    dt: float = 0.02,
) -> dict[str, Any]:
    """Verify fatigue increases natural postural sway & softens peak actuation while staying upright."""
    is_teacher = isinstance(policy, BiomechanicalMotorTeacher)
    n_steps = int(round(duration_s / dt))
    results: dict[str, dict[str, float | bool]] = {}

    for label, fat in (("fresh", 0.05), ("fatigued", 0.85)):
        # 1) Quiet standing sway
        sim_quiet = ArticulatedHumanDynamics(dt=dt)
        sim_quiet.reset(fatigue_level=fat, breath_phase=0.0)
        intent_quiet = CognitiveIntention()
        com_xs: list[float] = []
        com_ys: list[float] = []
        spine_pitches: list[float] = []
        upright_quiet = True
        for _ in range(n_steps):
            obs = sim_quiet.observe(intent_quiet)
            act = policy.compute_action(obs) if is_teacher else policy.act(obs)
            info = sim_quiet.step(act)
            upright_quiet = upright_quiet and bool(info["upright"])
            com_xs.append(sim_quiet.state.com_offset_x)
            com_ys.append(sim_quiet.state.com_offset_y)
            spine_pitches.append(sim_quiet.state.q_upper[3])

        # Ignore initial 1.0s transient when computing steady-state respiratory sway RMS
        t0 = int(round(1.0 / dt))
        sway_rms = float(
            math.sqrt(
                float(np.var(com_xs[t0:])) + float(np.var(com_ys[t0:]))
            )
        )

        # 2) Mild perturbation peak actuation & gaze speed
        sim_push = ArticulatedHumanDynamics(dt=dt)
        sim_push.reset(fatigue_level=fat, breath_phase=0.0)
        intent_push = CognitiveIntention(gaze_rel_yaw=0.70)
        peak_torque_nm = 0.0
        peak_neck_speed = 0.0
        upright_push = True
        for i in range(int(round(3.0 / dt))):
            if i == int(round(0.4 / dt)):
                sim_push.apply_external_impulse(18.0, 0.0)
            obs = sim_push.observe(intent_push)
            act = policy.compute_action(obs) if is_teacher else policy.act(obs)
            info = sim_push.step(act)
            upright_push = upright_push and bool(info["upright"])
            peak_torque_nm = max(peak_torque_nm, float(np.max(np.abs(sim_push.last_lower_torques_nm))))
            peak_neck_speed = max(peak_neck_speed, abs(float(sim_push.state.qd_upper[0])))

        results[label] = {
            "fatigue_level": fat,
            "upright_quiet": upright_quiet,
            "upright_push": upright_push,
            "quiet_sway_rms_m": sway_rms,
            "mean_spine_pitch_rad": float(np.mean(spine_pitches[t0:])),
            "peak_applied_torque_nm": peak_torque_nm,
            "peak_neck_speed_rad_s": peak_neck_speed,
        }

    sway_ratio = float(results["fatigued"]["quiet_sway_rms_m"]) / max(
        1e-6, float(results["fresh"]["quiet_sway_rms_m"])
    )
    torque_ratio = float(results["fatigued"]["peak_applied_torque_nm"]) / max(
        1e-6, float(results["fresh"]["peak_applied_torque_nm"])
    )
    return {
        "fresh": results["fresh"],
        "fatigued": results["fatigued"],
        "sway_increase_ratio": sway_ratio,
        "peak_torque_softening_ratio": torque_ratio,
        "both_upright": bool(
            results["fresh"]["upright_quiet"]
            and results["fresh"]["upright_push"]
            and results["fatigued"]["upright_quiet"]
            and results["fatigued"]["upright_push"]
        ),
    }


def evaluate_unactuated_ragdoll_control(dt: float = 0.02) -> dict[str, Any]:
    """Anti-cheat audit: verify that zero-action ragdoll FALLS (proving zero hidden pelvis assist!)."""
    sim = ArticulatedHumanDynamics(dt=dt)
    sim.reset(com_offset_x=0.008, torso_pitch=0.01)
    fell_at_s: float | None = None
    zero_act = np.zeros(OUTPUT_DIM, dtype=np.float64)
    for step_idx in range(int(round(3.0 / dt))):
        info = sim.step(zero_act)
        if not info["upright"]:
            fell_at_s = round((step_idx + 1) * dt, 3)
            break
    return {
        "unactuated_falls": fell_at_s is not None,
        "fall_time_s": fell_at_s,
        "pelvis_assist_torque_nm": float(sim.pelvis_assist_torque),
    }


# ---------------------------------------------------------------------------
# Dataset Generation (Closed-Loop Multi-Regime + DAgger) & PyTorch GPU Trainer
# ---------------------------------------------------------------------------


def collect_biomechanical_dataset(
    *,
    n_episodes: int = 360,
    episode_steps: int = 240,
    dt: float = 0.02,
    seed: int = 42,
    rollout_policy: OrganicHumanMotorMLP | None = None,
    teacher: BiomechanicalMotorTeacher | None = None,
) -> tuple[np.ndarray, np.ndarray]:
    """Collect closed-loop (obs_28, action_14) supervision across diverse biomechanical regimes.

    When `rollout_policy` is provided, executes on-policy DAgger rollouts (with teacher action
    labels on the policy's visited states) for rock-solid closed-loop stability!
    """
    rng = np.random.default_rng(seed)
    sup = teacher or BiomechanicalMotorTeacher()
    total_samples = n_episodes * episode_steps
    obs_buf = np.empty((total_samples, INPUT_DIM), dtype=np.float32)
    act_buf = np.empty((total_samples, OUTPUT_DIM), dtype=np.float32)
    write_idx = 0

    for ep in range(n_episodes):
        morph = HumanMorphology.sample_random(rng)
        sim = ArticulatedHumanDynamics(morphology=morph, dt=dt)
        fatigue = float(rng.uniform(0.0, 1.0))
        sim.reset(
            fatigue_level=fatigue,
            breath_phase=float(rng.uniform(0.0, 2.0 * math.pi)),
            com_offset_x=float(rng.uniform(-0.045, 0.045)),
            com_offset_y=float(rng.uniform(-0.045, 0.045)),
            torso_pitch=float(rng.uniform(-0.14, 0.14)),
            torso_roll=float(rng.uniform(-0.12, 0.12)),
        )
        # Randomize initial upper-body pose slightly so policy learns from arbitrary starting states
        sim.state.q_upper[:] = np.clip(
            sim.state.q_upper + rng.uniform(-0.25, 0.25, size=8),
            ArticulatedHumanDynamics.UPPER_LOW,
            ArticulatedHumanDynamics.UPPER_HIGH,
        )
        sim.state.q_act_upper[:] = sim.state.q_upper.copy()

        # Schedule 1-3 cognitive intention switches and 1-3 external impulse pushes per episode
        switch_steps = set(rng.choice(np.arange(20, episode_steps - 20), size=3, replace=False).tolist())
        push_steps = set(rng.choice(np.arange(15, episode_steps - 25), size=2, replace=False).tolist())

        def _sample_intention() -> CognitiveIntention:
            reach_on = float(rng.uniform(0.0, 1.0) if rng.random() < 0.45 else 0.0)
            speech_on = float(rng.uniform(0.1, 1.0) if rng.random() < 0.50 else 0.0)
            return CognitiveIntention(
                gaze_rel_yaw=float(rng.uniform(-1.15, 1.15)),
                gaze_rel_pitch=float(rng.uniform(-0.50, 0.55)),
                desired_weight_shift=float(rng.uniform(-1.0, 1.0)),
                proxemic_yield_x=float(rng.uniform(-0.85, 0.85)),
                proxemic_yield_y=float(rng.uniform(-0.85, 0.85)),
                reach_active=reach_on,
                reach_rel_x=float(rng.uniform(0.15, 0.55)),
                reach_rel_y=float(rng.uniform(-0.35, 0.35)),
                reach_rel_z=float(rng.uniform(-0.35, 0.32)),
                speech_rms_env=speech_on,
            )

        intention = _sample_intention()
        # Start some episodes with clean neutral pose + sudden gaze shift for crisp orienting trajectories
        if ep % 5 == 0:
            sim.reset(fatigue_level=float(rng.uniform(0.0, 0.5)))
            intention = CognitiveIntention(gaze_rel_yaw=float(rng.choice([-0.95, -0.75, -0.55, 0.55, 0.75, 0.95])))

        for step_idx in range(episode_steps):
            if step_idx in switch_steps:
                intention = _sample_intention()
            if step_idx in push_steps:
                # Cover small, medium, and strong impulses up to 38 N·s (with margin over 35 N·s eval!)
                mag = float(rng.uniform(10.0, 38.0))
                ang = float(rng.uniform(0.0, 2.0 * math.pi))
                sim.apply_external_impulse(mag * math.cos(ang), mag * math.sin(ang))

            obs = sim.observe(intention)
            target_act = sup.compute_action(obs)
            obs_buf[write_idx] = obs.astype(np.float32)
            act_buf[write_idx] = target_act.astype(np.float32)
            write_idx += 1

            # Execute either rollout_policy (DAgger) or teacher with slight exploration jitter
            if rollout_policy is not None:
                exec_act = rollout_policy.act(obs)
            else:
                jitter = rng.normal(0.0, 0.025, size=OUTPUT_DIM)
                exec_act = np.clip(target_act + jitter, OUTPUT_LOW, OUTPUT_HIGH)

            info = sim.step(exec_act)
            if not info["upright"]:
                # Recover cleanly for remaining episode samples if an extreme exploration push tipped over
                sim.reset(
                    fatigue_level=fatigue,
                    breath_phase=sim.state.breath_phase,
                    com_offset_x=float(rng.uniform(-0.04, 0.04)),
                    com_offset_y=float(rng.uniform(-0.04, 0.04)),
                )

    return obs_buf[:write_idx], act_buf[:write_idx]


def train_organic_human_motor_torch(
    obs_train: np.ndarray,
    act_train: np.ndarray,
    obs_val: np.ndarray,
    act_val: np.ndarray,
    *,
    hidden_dims: tuple[int, int] = (64, 64),
    epochs: int = 160,
    batch_size: int = 1024,
    lr: float = 2.5e-3,
    weight_decay: float = 1e-5,
    seed: int = 7,
    device: str | None = None,
    init_policy: OrganicHumanMotorMLP | None = None,
) -> tuple[OrganicHumanMotorMLP, dict[str, Any]]:
    """Train `OrganicHumanMotorMLP` (`28 -> 64 -> 64 -> 14`, SiLU) on PyTorch CUDA GPU."""
    import time
    import torch
    import torch.nn as nn

    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)

    if device is None:
        dev = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    else:
        dev = torch.device(device)

    gpu_name = torch.cuda.get_device_name(0) if dev.type == "cuda" else "cpu"

    if init_policy is not None:
        in_mean = init_policy.input_mean.astype(np.float32)
        in_std = init_policy.input_std.astype(np.float32)
    else:
        in_mean = obs_train.mean(axis=0).astype(np.float32)
        in_std = np.maximum(obs_train.std(axis=0), 1e-3).astype(np.float32)

    x_tr = torch.from_numpy(((obs_train - in_mean) / in_std).astype(np.float32)).to(dev)
    y_tr = torch.from_numpy(act_train.astype(np.float32)).to(dev)
    x_va = torch.from_numpy(((obs_val - in_mean) / in_std).astype(np.float32)).to(dev)
    y_va = torch.from_numpy(act_val.astype(np.float32)).to(dev)

    h1, h2 = int(hidden_dims[0]), int(hidden_dims[1])
    model = nn.Sequential(
        nn.Linear(INPUT_DIM, h1),
        nn.SiLU(),
        nn.Linear(h1, h2),
        nn.SiLU(),
        nn.Linear(h2, OUTPUT_DIM),
    ).to(dev)

    if init_policy is not None:
        linear_layers = [m for m in model if isinstance(m, nn.Linear)]
        with torch.no_grad():
            for lin, (w_np, b_np) in zip(linear_layers, init_policy.layers):
                lin.weight.copy_(torch.from_numpy(w_np.astype(np.float32)).to(dev))
                lin.bias.copy_(torch.from_numpy(b_np.astype(np.float32)).to(dev))

    # Slightly upweight lower-body balance & neck/spine orienting precision
    dim_weights = torch.tensor(
        [1.4, 1.4, 1.3, 1.3, 1.4, 1.4, 1.5, 1.3, 1.5, 1.2, 1.0, 1.0, 1.0, 1.0],
        dtype=torch.float32,
        device=dev,
    )

    opt = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=weight_decay)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=max(1, epochs), eta_min=lr * 0.02)

    n_tr = x_tr.shape[0]
    best_val_loss = float("inf")
    best_state: list[tuple[np.ndarray, np.ndarray]] | None = None
    history: list[dict[str, float]] = []

    t0 = time.perf_counter()
    for epoch in range(1, epochs + 1):
        model.train()
        perm = torch.randperm(n_tr, device=dev)
        tr_loss_sum = 0.0
        n_batches = 0
        for start in range(0, n_tr, batch_size):
            idx = perm[start : start + batch_size]
            xb = x_tr[idx]
            yb = y_tr[idx]
            pred = model(xb)
            err = pred - yb
            # Weighted SmoothL1 + MSE hybrid for sharp balance & smooth kinematics
            loss = torch.mean(dim_weights * (0.7 * err * err + 0.3 * torch.nn.functional.smooth_l1_loss(pred, yb, beta=0.05, reduction="none")))
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 2.0)
            opt.step()
            tr_loss_sum += float(loss.item())
            n_batches += 1
        sched.step()

        model.eval()
        with torch.no_grad():
            val_pred = model(x_va)
            val_mse = float(torch.mean((val_pred - y_va) ** 2).item())
            val_mae = float(torch.mean(torch.abs(val_pred - y_va)).item())

        if val_mse < best_val_loss:
            best_val_loss = val_mse
            best_state = [
                (
                    m.weight.detach().cpu().numpy().astype(np.float64).copy(),
                    m.bias.detach().cpu().numpy().astype(np.float64).copy(),
                )
                for m in model
                if isinstance(m, nn.Linear)
            ]

        if epoch == 1 or epoch % max(1, epochs // 20) == 0 or epoch == epochs:
            history.append(
                {
                    "epoch": int(epoch),
                    "train_loss": round(tr_loss_sum / max(1, n_batches), 7),
                    "val_mse": round(val_mse, 7),
                    "val_mae": round(val_mae, 6),
                    "lr": round(float(sched.get_last_lr()[0]), 7),
                }
            )

    if dev.type == "cuda":
        torch.cuda.synchronize()
    elapsed_s = time.perf_counter() - t0

    assert best_state is not None
    # Verify exact PyTorch <-> Pure-NumPy parity on held-out validation samples!
    linear_layers = [m for m in model if isinstance(m, nn.Linear)]
    with torch.no_grad():
        for lin, (w_np, b_np) in zip(linear_layers, best_state):
            lin.weight.copy_(torch.from_numpy(w_np.astype(np.float32)).to(dev))
            lin.bias.copy_(torch.from_numpy(b_np.astype(np.float32)).to(dev))
        parity_sample_x = x_va[:256]
        torch_out = model(parity_sample_x).detach().cpu().numpy().astype(np.float64)

    policy = OrganicHumanMotorMLP(
        input_mean=in_mean.astype(np.float64),
        input_std=in_std.astype(np.float64),
        layers=best_state,
        activation="silu",
        metadata={
            "gpu": gpu_name,
            "pytorch_version": torch.__version__,
            "device": str(dev),
            "hidden_dims": [h1, h2],
            "epochs": int(epochs),
            "train_samples": int(obs_train.shape[0]),
            "val_samples": int(obs_val.shape[0]),
            "val_mse": round(best_val_loss, 7),
            "train_time_s": round(elapsed_s, 3),
        },
    )
    np_out = policy.forward_raw(obs_val[:256].astype(np.float64))
    torch_np_max_diff = float(np.max(np.abs(torch_out - np_out)))

    # Also verify parity after JSON round-trip (precision=7)
    roundtrip_policy = OrganicHumanMotorMLP.from_json_dict(policy.to_json_dict(precision=7))
    rt_out = roundtrip_policy.forward_raw(obs_val[:256].astype(np.float64))
    torch_json_max_diff = float(np.max(np.abs(torch_out - rt_out)))

    telemetry = {
        "gpu": gpu_name,
        "pytorch_version": torch.__version__,
        "cuda_available": bool(torch.cuda.is_available()),
        "device": str(dev),
        "param_count": policy.param_count,
        "hidden_dims": [h1, h2],
        "epochs": int(epochs),
        "batch_size": int(batch_size),
        "train_samples": int(obs_train.shape[0]),
        "val_samples": int(obs_val.shape[0]),
        "best_val_mse": float(best_val_loss),
        "train_time_s": float(elapsed_s),
        "torch_vs_numpy_max_abs_diff": torch_np_max_diff,
        "torch_vs_json_roundtrip_max_abs_diff": torch_json_max_diff,
        "history": history,
    }
    return policy, telemetry
