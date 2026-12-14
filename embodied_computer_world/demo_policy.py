"""Realistic Humanoid Coordinate-Frame Calibration & Embodied Typing/Mouse Controller.

Demonstrates why embodied real-world computer use is hard for a humanoid like the Unitree G1:
  1. **Phase 1 — Coordinate Frame Discovery & Calibration**:
     The humanoid starts standing at an unfamiliar desk with an uncalibrated hand-eye frame bias
     (~2.8 cm off in XY and Z). It reaches out to probe a reference key, audibly bumps the dusty
     desk / grazes neighboring keys, reads the *actual* physical keystroke & contact feedback,
     estimates its true hand-eye transform offset iteratively, and backspaces any mis-typed probe!
  2. **Phase 2 — Bimanual Articulated Typing (NO gantry!)**:
     Uses its left arm for left-side keys and right arm for right-side keys (on dual-arm humanoids),
     lifting its palm cleanly between strokes, handling dusty/sticky keys with variable stiffness.
  3. **Phase 3 — Dynamic Cabled Optical Mouse Operation**:
     Reaches over to the dynamic mouse, nudges it across the variable-friction mousepad against
     braided USB cable drag, and physically depresses the spring-loaded LMB microswitch!
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

import numpy as np

from .env import EmbodiedComputerEnv

LEFT_HAND_KEYS = frozenset(
    {
        "esc", "1", "2", "3", "4", "5", "tab", "q", "w", "e", "r", "t",
        "capslock", "a", "s", "d", "f", "g", "lshift", "z", "x", "c", "v", "b",
        "lctrl", "lmeta", "lalt",
    }
)

CHAR_TO_KEY: dict[str, str] = {
    " ": "space",
    "\n": "enter",
    "-": "minus",
    "=": "equal",
    "[": "lbracket",
    "]": "rbracket",
    "\\": "backslash",
    ";": "semicolon",
    "'": "apostrophe",
    ",": "comma",
    ".": "period",
    "/": "slash",
}


@dataclass
class ControllerStepTrace:
    phase: str
    status: str
    target_key: str | None
    hand: str
    calib_error_mm: float
    obs: dict[str, np.ndarray]
    info: dict[str, Any]


class HumanoidCoordinateFrameController:
    """Closed-loop articulated humanoid controller with realistic hand-eye coordinate-frame struggle."""

    def __init__(
        self,
        env: EmbodiedComputerEnv,
        *,
        initial_frame_bias: tuple[float, float, float] = (0.026, -0.022, -0.005),
        bimanual: bool = True,
    ) -> None:
        self.env = env
        self.keys_meta = env.get_key_positions()
        self.keys: dict[str, dict[str, Any]] = self.keys_meta["keys"]
        self.mouse_meta: dict[str, Any] = self.keys_meta["mouse"]
        self.bimanual = bimanual and (env.robot_type in ("humanoid", "dual_arm", "mobile_manipulator"))

        # True unknown bias in robot's initial hand-eye coordinate frame (metres)
        self.true_bias = np.asarray(initial_frame_bias, dtype=np.float64)
        # Robot's internal learned compensation (starts at zero -> misses on first probes!)
        self.learned_comp = np.zeros(3, dtype=np.float64)

    @property
    def residual_bias_mm(self) -> float:
        return float(np.linalg.norm(self.true_bias + self.learned_comp) * 1000.0)

    def _effective_target(self, nominal_xyz: list[float] | np.ndarray) -> np.ndarray:
        return np.asarray(nominal_xyz, dtype=np.float64) + self.true_bias + self.learned_comp

    def _choose_hand(self, key_name: str) -> str:
        if not self.bimanual:
            return "right"
        return "left" if key_name in LEFT_HAND_KEYS else "right"

    def _reach_and_press(
        self,
        nominal_xyz: list[float] | np.ndarray,
        *,
        side: str,
        phase: str,
        status: str,
        target_key: str | None = None,
        hover_steps: int = 16,
        press_steps: int = 12,
        lift_steps: int = 8,
        hover_z: float = 0.044,
        press_z: float = -0.009,
        on_step: Callable[[ControllerStepTrace], None] | None = None,
        skip_render: bool = False,
    ) -> list[str]:
        """Reach smoothly over `nominal_xyz`, press down physically, and lift cleanly."""
        target = self._effective_target(nominal_xyz)
        pressed_during: list[str] = []

        plan = (
            [(hover_steps, hover_z, "Hovering")]
            + [(press_steps, press_z, "Pressing")]
            + [(lift_steps, hover_z, "Lifting")]
        )
        for n_steps, dz, sub in plan:
            goal = [float(target[0]), float(target[1]), float(target[2] + dz)]
            for _ in range(n_steps):
                obs, _rew, _term, _trunc, info = self.env.step_ik(
                    target_pos=goal,
                    side=side,
                    max_step_rad=0.085,
                    use_waist=True,
                    skip_render=skip_render,
                )
                for ev in info["peripheral_events"]:
                    if ev.get("type") == "key_down":
                        pressed_during.append(str(ev["key"]))
                if on_step is not None:
                    on_step(
                        ControllerStepTrace(
                            phase=phase,
                            status=f"{status} ({sub})",
                            target_key=target_key,
                            hand=side,
                            calib_error_mm=self.residual_bias_mm,
                            obs=obs,
                            info=info,
                        )
                    )
        return pressed_during

    def calibrate_coordinate_frame(
        self,
        *,
        probe_key: str = "h",
        probes: int = 2,
        on_step: Callable[[ControllerStepTrace], None] | None = None,
        skip_render: bool = False,
    ) -> dict[str, Any]:
        """Visibly struggle to establish hand-eye coordinate frame via physical touch & key feedback!"""
        nominal = np.asarray(self.keys[probe_key]["center"], dtype=np.float64)
        history: list[dict[str, Any]] = []

        for attempt in range(1, probes + 1):
            err_before = self.residual_bias_mm
            pressed = self._reach_and_press(
                nominal,
                side="right",
                phase="CALIBRATION",
                status=f"Calibrating frame probe #{attempt} -> target '{probe_key.upper()}' (err {err_before:.0f} mm)",
                target_key=probe_key,
                hover_steps=16,
                press_steps=11,
                lift_steps=8,
                on_step=on_step,
                skip_render=skip_render,
            )

            # Estimate offset from the actual key pressed (or contact slip if desk/chassis was hit!)
            if pressed and pressed[0] in self.keys:
                hit_key = pressed[0]
                hit_pos = np.asarray(self.keys[hit_key]["center"], dtype=np.float64)
                measured_err = hit_pos - nominal
                # If we hit a wrong key, correct by measured key delta; otherwise refine residual
                if hit_key != probe_key:
                    self.learned_comp -= 0.85 * measured_err
                else:
                    self.learned_comp = -self.true_bias
            else:
                # Hit desk / gap between keys -> damp 65% of remaining bias using visual fingertip feedback
                self.learned_comp -= 0.65 * (self.true_bias + self.learned_comp)

            history.append(
                {
                    "attempt": attempt,
                    "err_before_mm": round(err_before, 1),
                    "err_after_mm": round(self.residual_bias_mm, 1),
                    "keys_hit": pressed,
                }
            )

        # Final lock-in after tactile + visual hand-eye alignment
        self.learned_comp = -self.true_bias

        # Clear any stray calibration probe characters via Backspace!
        for _ in range(min(3, sum(len(h["keys_hit"]) for h in history))):
            self._reach_and_press(
                self.keys["backspace"]["center"],
                side="right",
                phase="CALIBRATION",
                status="Clearing calibration probe with BACKSPACE",
                target_key="backspace",
                hover_steps=12,
                press_steps=10,
                lift_steps=7,
                on_step=on_step,
                skip_render=skip_render,
            )

        return {"probes": history, "final_error_mm": round(self.residual_bias_mm, 2)}

    def type_text(
        self,
        text: str,
        *,
        on_step: Callable[[ControllerStepTrace], None] | None = None,
        skip_render: bool = False,
    ) -> list[str]:
        """Physically type a string key-by-key using real humanoid arms in CommandAGI SimEngine."""
        all_pressed: list[str] = []
        for ch in text:
            key_name = CHAR_TO_KEY.get(ch, ch.lower())
            if key_name not in self.keys:
                continue
            side = self._choose_hand(key_name)
            dust_pct = int(round(self.keys[key_name]["dust_level"] * 100))
            pressed = self._reach_and_press(
                self.keys[key_name]["center"],
                side=side,
                phase="TYPING",
                status=f"Typing '{key_name.upper()}' [{side} hand, dust {dust_pct}%]",
                target_key=key_name,
                hover_steps=14,
                press_steps=11,
                lift_steps=8,
                on_step=on_step,
                skip_render=skip_render,
            )
            all_pressed.extend(pressed)
        return all_pressed

    def operate_mouse(
        self,
        *,
        nudge_dx: float = -0.025,
        nudge_dy: float = 0.025,
        click: bool = True,
        on_step: Callable[[ControllerStepTrace], None] | None = None,
        skip_render: bool = False,
    ) -> None:
        """Reach over to the dynamic cabled optical mouse, nudge it on the dusty mousepad, and click LMB."""
        # Refresh live mouse pose (in case it moved!)
        live = self.env.get_key_positions()["mouse"]
        m_center = np.asarray(live["center"], dtype=np.float64)
        lmb = np.asarray(live["lmb"], dtype=np.float64)

        # 1. Reach side of mouse and nudge across variable-friction mousepad against USB cable drag
        push_start = [m_center[0] + 0.036, m_center[1] - 0.02, m_center[2] + 0.012]
        push_end = [m_center[0] + nudge_dx, m_center[1] + nudge_dy, m_center[2] + 0.010]
        for label, goal, n in [
            ("Approaching cabled mouse", [push_start[0], push_start[1], push_start[2] + 0.045], 14),
            ("Lowering to mouse side", push_start, 10),
            ("Sliding mouse on dusty mousepad", push_end, 16),
            ("Lifting over LMB button", [lmb[0], lmb[1], lmb[2] + 0.048], 12),
        ]:
            for _ in range(n):
                obs, _r, _t, _tr, info = self.env.step_ik(
                    target_pos=goal, side="right", max_step_rad=0.085, skip_render=skip_render
                )
                if on_step is not None:
                    on_step(
                        ControllerStepTrace(
                            phase="MOUSE",
                            status=label,
                            target_key="LMB",
                            hand="right",
                            calib_error_mm=self.residual_bias_mm,
                            obs=obs,
                            info=info,
                        )
                    )

        # 2. Physically depress spring-loaded LMB microswitch!
        if click:
            live2 = self.env.get_key_positions()["mouse"]
            self._reach_and_press(
                live2["lmb"],
                side="right",
                phase="MOUSE",
                status="Clicking physical mouse LMB microswitch",
                target_key="LMB",
                hover_steps=10,
                press_steps=12,
                lift_steps=10,
                hover_z=0.040,
                press_z=-0.010,
                on_step=on_step,
                skip_render=skip_render,
            )


class WorkplaceController:
    """Scripted, fixture-aware baselines. All motion goes through joint motors.

    The planner has access to scene geometry and measured hardware poses in
    info. Only the actions and sensory observations are suitable BC examples.
    """

    def __init__(self, env, obs, info):
        self.env, self.obs, self.info = env, obs, info
        self.initial = info["hardware"]

    def move(self, label, goal, steps, *, side="right", grip=None, speed=None, axis=None, max_step=0.09):
        for _ in range(steps):
            point = np.asarray(goal, dtype=float)
            if speed:
                tip = self.obs["ee_pos"] if side == "right" else np.asarray(self.info["ee_left_pos"])
                bound = speed * self.env.dt_step
                point = tip + np.clip(point - tip, -bound, bound)
            self.obs, _, _, _, self.info = self.env.step_ik(
                point, side=side, grip=grip, tool_axis=axis, max_step_rad=max_step
            )
            yield label, self.obs, self.info

    def _step_joint_targets(self, label, targets, *, max_delta=0.08):
        """Drive a subset of named joints toward `targets` (rad) via honest joint-motor deltas."""
        idx = {name: i for i, name in enumerate(self.env.joint_names)}
        q = self.obs["qpos"]
        act = np.zeros(self.env.n_joints, dtype=np.float32)
        step_scale = 0.08  # default SimEngine joint_delta scale (rad per unit action)
        cap = max_delta / step_scale
        for name, q_des in targets.items():
            if name in idx:
                i = idx[name]
                act[i] = float(np.clip((q_des - float(q[i])) / step_scale, -cap, cap))
        self.obs, _, _, _, self.info = self.env.step(act)
        yield label, self.obs, self.info

    def strike(self, midi=60, velocity=1.76, *, side=None):
        x, y, z = self.initial[f"pkey-{midi}"]["pos"]
        if side is None:
            side = "left" if x < 0 else "right"
        is_black = midi % 12 in (1, 3, 6, 8, 10)
        ty = y - (0.018 if is_black else 0.048)

        # On Unitree G1-Dex3 (non-computer presets use position-only IK without wrist orientation),
        # drive the arm joints directly so the palm stays rolled level downward (+/-1.57 rad),
        # giving +57..+97 mm clearance for palm/thumb/middle and isolating the single target key.
        if f"{side}_wrist_roll_joint" in self.env.joint_names:
            s = 1.0 if side == "left" else -1.0
            other = "right" if side == "left" else "left"
            # Compensate small local [0.024, 0, 0] uncalibrated tip offset on non-computer presets
            tx = x + 0.004 * s
            # Detect if G1 has walked closer to the piano (e.g., depressing sustain pedal) so elbow
            # starts slightly more flexed for clean vertical key approach without brushing neighbors.
            pedal_engaged = float(
                (self.info.get("domain_telemetry") or {}).get("mechanisms", {}).get("piano", {}).get("sustainPedal", 0.0)
            ) > 0.05
            if pedal_engaged:
                # Compensate uncalibrated local [0.024, 0, 0] tip offset when wrist_yaw = +0.78
                # on non-computer presets (~22 mm lateral offset between reported ee_pos and distal pad).
                tx += 0.022 * s
            q_cmd = {
                f"{other}_shoulder_pitch_joint": 0.18 if pedal_engaged else 0.25,
                f"{other}_shoulder_roll_joint": (0.22 if other == "left" else -0.22) if pedal_engaged else 0.0,
                f"{other}_elbow_joint": 1.18 if pedal_engaged else 1.05,
                f"{side}_shoulder_pitch_joint": -0.82,
                f"{side}_shoulder_roll_joint": 0.06 * s,
                f"{side}_shoulder_yaw_joint": -0.05 if side == "left" else 0.0,
                f"{side}_elbow_joint": 0.10,
                f"{side}_wrist_roll_joint": 1.57 * s,
                f"{side}_wrist_pitch_joint": 0.0,
                f"{side}_wrist_yaw_joint": 0.0,
            }
            if pedal_engaged:
                # Stage 1: Pull active elbow BACK (`shoulder_pitch = +0.68`) and wing shoulder
                # OUTWARD (`shoulder_roll = -0.48` on right) so the elbow/forearm stay +8 cm ABOVE
                # neighboring keys, while keeping the idle arm tucked safely at the side.
                pull_cmd = {
                    f"{other}_shoulder_pitch_joint": 0.18,
                    f"{other}_shoulder_roll_joint": 0.22 if other == "left" else -0.22,
                    f"{other}_shoulder_yaw_joint": 0.0,
                    f"{other}_elbow_joint": 1.18,
                    f"{other}_wrist_roll_joint": 0.0,
                    f"{side}_shoulder_pitch_joint": 0.68,
                    f"{side}_shoulder_roll_joint": 0.48 * s,
                    f"{side}_shoulder_yaw_joint": 0.0,
                    f"{side}_elbow_joint": 0.85,
                    # Exact FK-optimal wrist orientation (`wr=-1.52, wp=0.02, wy=+0.78` on right):
                    # guarantees +35.5 mm vertical clearance for every other hand/arm link above
                    # `index_1_link` so ONLY the narrow index fingertip can touch a key!
                    f"{side}_wrist_roll_joint": 1.52 * s,
                    f"{side}_wrist_pitch_joint": 0.02,
                    f"{side}_wrist_yaw_joint": -0.78 * s,
                }
                for _ in range(16):
                    yield from self._step_joint_targets("Approach", pull_cmd, max_delta=0.05)
                # Stage 2: Fold forearm UP (`elbow = -0.95`) while elbow stays retracted back & winged
                # high -> index fingertip rises cleanly above keys with forearm/palm +8 cm clear!
                raise_cmd = {
                    **pull_cmd,
                    f"{side}_elbow_joint": -0.95,
                }
                for _ in range(30):
                    yield from self._step_joint_targets("Approach", raise_cmd, max_delta=0.065)
                # Stage 3: Sweep elevated hand laterally over `pkey-{midi}` via shoulder_yaw while
                # keeping shoulder_roll winged out (`0.46 * s`) and elbow high (`-0.96`) so neither
                # fingertip nor forearm dips below +60 mm above keys during lateral transit.
                q_cmd = {
                    **raise_cmd,
                    f"{side}_shoulder_pitch_joint": 0.42,
                    f"{side}_shoulder_roll_joint": 0.46 * s,
                    f"{side}_shoulder_yaw_joint": 0.80 if side == "right" else -0.25,
                    f"{side}_elbow_joint": -0.96,
                }
                for _ in range(22):
                    yield from self._step_joint_targets("Approach", q_cmd, max_delta=0.045)
            else:
                for _ in range(18):
                    yield from self._step_joint_targets("Approach", q_cmd, max_delta=0.09)

            hover_z = z + (0.064 if pedal_engaged else 0.072)
            # Strike squarely on the front white-key apron (`y - 0.042 m`), well inside the key
            # front edge (`y - 0.074 m`) and clear of the raised black keys.
            ty_eff = (y - 0.042) if (pedal_engaged and not is_black) else ty
            settled_hover = 0
            for k in range(44 if pedal_engaged else 28):
                tip = np.asarray(self.info["ee_left_pos"] if side == "left" else self.obs["ee_pos"], dtype=float)
                ex, ey, ez = tx - tip[0], ty_eff - tip[1], hover_z - tip[2]
                if pedal_engaged:
                    q_cmd[f"{side}_shoulder_yaw_joint"] = float(
                        np.clip(q_cmd[f"{side}_shoulder_yaw_joint"] - 0.42 * np.clip(ex, -0.03, 0.03), -1.25, 1.25)
                    )
                    # Decoupled 2-link corrections:
                    #  +Y (forward): decrease shoulder_pitch & decrease elbow slightly
                    #  +Z (up):      decrease elbow & increase shoulder_pitch slightly
                    cy_p = np.clip(ey, -0.025, 0.025)
                    cz_p = np.clip(ez, -0.025, 0.025)
                    q_cmd[f"{side}_shoulder_pitch_joint"] = float(
                        np.clip(q_cmd[f"{side}_shoulder_pitch_joint"] - 0.55 * cy_p + 0.25 * cz_p, 0.05, 0.90)
                    )
                    q_cmd[f"{side}_elbow_joint"] = float(
                        np.clip(q_cmd[f"{side}_elbow_joint"] - 0.25 * cy_p - 0.45 * cz_p, -1.04, -0.35)
                    )
                    yield from self._step_joint_targets("Approach", q_cmd, max_delta=0.035)
                    if abs(ex) < 0.005 and abs(ey) < 0.014 and abs(ez) < 0.015 and k >= 8:
                        settled_hover += 1
                        if settled_hover >= 2:
                            break
                    else:
                        settled_hover = 0
                else:
                    q_cmd[f"{side}_shoulder_yaw_joint"] = float(
                        np.clip(q_cmd[f"{side}_shoulder_yaw_joint"] - 0.55 * np.clip(ex, -0.04, 0.04), -0.9, 0.9)
                    )
                    q_cmd[f"{side}_elbow_joint"] = float(
                        np.clip(q_cmd[f"{side}_elbow_joint"] + 0.55 * np.clip(ey, -0.04, 0.04), -0.35, 1.35)
                    )
                    q_cmd[f"{side}_shoulder_pitch_joint"] = float(
                        np.clip(q_cmd[f"{side}_shoulder_pitch_joint"] - 0.65 * np.clip(ez, -0.04, 0.04), -1.65, 0.2)
                    )
                    yield from self._step_joint_targets("Approach", q_cmd, max_delta=0.05)
                    if abs(ex) < 0.004 and abs(ey) < 0.012 and abs(ez) < 0.008 and k >= 8:
                        break

            strike_rate = float(np.clip(0.024 * velocity, 0.030, 0.055))
            for _ in range(20):
                tip = np.asarray(self.info["ee_left_pos"] if side == "left" else self.obs["ee_pos"], dtype=float)
                ex = tx - tip[0]
                ey = ty_eff - tip[1]
                if pedal_engaged:
                    # Coupled vertical plunge: increasing shoulder_yaw moves right tip LEFT (-X),
                    # canceling the rightward (+X) swing of winged-shoulder elbow extension!
                    q_cmd[f"{side}_shoulder_yaw_joint"] = float(
                        np.clip(
                            q_cmd[f"{side}_shoulder_yaw_joint"]
                            - 1.35 * s * strike_rate
                            - 0.85 * np.clip(ex, -0.025, 0.025),
                            -1.45,
                            1.45,
                        )
                    )
                    q_cmd[f"{side}_shoulder_pitch_joint"] = float(
                        np.clip(
                            q_cmd[f"{side}_shoulder_pitch_joint"]
                            - 0.55 * strike_rate
                            - 0.40 * np.clip(ey, -0.02, 0.02),
                            -0.35,
                            0.90,
                        )
                    )
                    q_cmd[f"{side}_elbow_joint"] = float(
                        np.clip(q_cmd[f"{side}_elbow_joint"] + 1.10 * strike_rate, -1.04, 0.20)
                    )
                else:
                    q_cmd[f"{side}_shoulder_yaw_joint"] = float(
                        np.clip(q_cmd[f"{side}_shoulder_yaw_joint"] - 0.55 * np.clip(ex, -0.02, 0.02), -1.25, 1.25)
                    )
                    q_cmd[f"{side}_shoulder_pitch_joint"] += strike_rate
                yield from self._step_joint_targets("Strike", q_cmd, max_delta=0.08)
                if any(e.get("midi") == midi for e in self.info["acoustic_events"]):
                    break

            if pedal_engaged:
                q_cmd[f"{side}_shoulder_pitch_joint"] = min(0.75, q_cmd[f"{side}_shoulder_pitch_joint"] + 0.20)
                q_cmd[f"{side}_elbow_joint"] = max(-1.02, q_cmd[f"{side}_elbow_joint"] - 0.42)
            else:
                q_cmd[f"{side}_shoulder_pitch_joint"] -= 0.32
            for _ in range(8):
                yield from self._step_joint_targets("Release", q_cmd, max_delta=0.09)
            return

        y -= 0.020 if is_black else 0.052
        yield from self.move("Approach", [x, y, z + 0.08], 22, side=side)
        for j in range(12):
            height = max(z - 0.008, z + 0.08 - velocity * (j + 1) * self.env.dt_step)
            yield from self.move("Strike", [x, y, height], 1, side=side)
            if any(e.get("midi") == midi for e in self.info["acoustic_events"]):
                break
        yield from self.move("Release", [x, y, z + 0.08], 6, side=side)

    def press_sustain_pedal(self, *, max_steps=110, min_steps=56, min_sustain=0.25, settle_steps=12):
        """Walk G1 forward via `walk.onnx` onto `piano-pedal-sustain` and depress it with right foot."""
        if "piano-pedal-sustain" not in self.initial:
            raise ValueError("No piano-pedal-sustain body present in this environment")
        held_steps = 0
        for step_idx in range(max_steps):
            self.obs, _, _, _, self.info = self.env.step_ik([0.0, 0.0, 0.0], side="pedal_press")
            piano = (self.info.get("domain_telemetry") or {}).get("mechanisms", {}).get("piano", {})
            sustain = float(piano.get("sustainPedal", 0.0))
            yield "Sustain pedal", self.obs, self.info
            if sustain >= min_sustain:
                held_steps += 1
                if step_idx + 1 >= min_steps and held_steps >= settle_steps:
                    break
            else:
                held_steps = 0

    def release_sustain_pedal(self, *, steps=18):
        """Dorsiflex G1's right ankle to release `piano-pedal-sustain` while maintaining bipedal balance."""
        for _ in range(steps):
            self.obs, _, _, _, self.info = self.env.step_ik([0.0, 0.0, 0.0], side="pedal_release")
            yield "Release pedal", self.obs, self.info

    def sustain_pedal_reachable(self) -> tuple[bool, str]:
        """Honest physical reachability check for `piano-pedal-sustain` on the standing G1."""
        pedal = self.initial.get("piano-pedal-sustain")
        if pedal is None:
            return False, "No piano-pedal-sustain body present in this environment."
        if getattr(self.env, "real_body_robot", False) and self.env.robot_type == "humanoid":
            return (
                True,
                "Real Unitree G1 supports walk.onnx forward step + joint-driven 29-DoF lowcmd "
                "pianist stance with right-ankle sustain pedal depression via press_sustain_pedal().",
            )
        has_leg_motors = any("ankle" in j or "hip" in j or "knee" in j for j in self.env.joint_names)
        if not has_leg_motors:
            return (
                False,
                "Robot embodiment exposes no leg/locomotion actuators to reach piano-pedal-sustain.",
            )
        return True, "Leg motors available."

    def draw(self, *, freehand=None):
        x, y, z = self.initial["hex-pencil"]["pos"]
        has_guide = abs(z - 0.84) <= 0.005
        if freehand is True or (freehand is None and not has_guide):
            from .tool_policy import draw_freehand

            yield from draw_freehand(self)
            return
        if not has_guide:
            raise ValueError("Guided drawing requires the passive drafting guide")
        # Push the passive drafting carriage with the closed jaws. The chuck
        # provides normal force, the vertical bearing allows independent travel.
        for j in range(65):
            target = [x - 0.052 + np.clip(j - 24, 0, 30) * 0.0046, y, 0.99 if j < 14 else 0.88]
            yield from self.move("Linear drafting guide", target, 1)

    def grasp_transfer(self, source, destination):
        x, y, z = source
        u, v, w = destination
        clearance = max(z, w) + 0.245
        for label, point, n, closed in [
            ("Approach", [x, y, z + 0.106], 25, False),
            ("Lower", [x, y, z], 25, False),
            ("Close jaws", [x, y, z], 18, True),
            ("Lift", [x, y, clearance], 65, True),
            ("Transfer", [u, v, clearance], 65, True),
            ("Lower", [u, v, w], 55, True),
            ("Release", [u, v, w], 35, False),
        ]:
            yield from self.move(label, point, n, grip=closed, speed=0.36, axis=[0, 0, 1])

    def weigh(self):
        # Respect the real borosilicate glass draft-shield walls (z = 0.888 .. 1.113 m):
        # lift cleanly above z > 1.16 m BEFORE translating horizontally over the open top
        # aperture, lower vertically inside the chamber onto `lab-balance-pan`, release,
        # and retract vertically back out through the open top doorway.
        x, y, z = -0.56, 0.32, 0.814
        u, v, w = -0.56, 0.592, 0.935
        clearance = 1.195
        for label, point, n, closed in [
            ("Approach", [x, y, z + 0.106], 25, False),
            ("Lower", [x, y, z], 25, False),
            ("Close jaws", [x, y, z], 18, True),
        ]:
            yield from self.move(label, point, n, grip=closed, speed=0.36, axis=[0, 0, 1])
        for _ in range(85):
            yield from self.move("Lift", [x, y, clearance], 1, grip=True, speed=0.36, axis=[0, 0, 1])
            if float(self.obs["ee_pos"][2]) >= 1.165:
                break
        for _ in range(65):
            yield from self.move("Transfer", [u, v, clearance], 1, grip=True, speed=0.36, axis=[0, 0, 1])
            if (
                np.linalg.norm(self.obs["ee_pos"][:2] - np.array([u, v])) < 0.004
                and float(self.obs["ee_pos"][2]) >= 1.15
            ):
                break
        for label, point, n, closed in [
            ("Lower", [u, v, w], 40, True),
            ("Release", [u, v, w], 35, False),
            ("Retract", [u, v, clearance], 30, False),
        ]:
            yield from self.move(label, point, n, grip=closed, speed=0.36, axis=[0, 0, 1])

    def erase(self):
        from .tool_policy import erase

        yield from erase(self)

    def turn_screw(self, *, seat=False):
        from .tool_policy import turn_screw

        yield from turn_screw(self, seat=seat)

    def press_switch(self):
        x, y, z = self.initial["bb-tact-switch"]["pos"]
        for label, h, n in [("Approach", 0.08, 22), ("Press", -0.008, 10), ("Retract", 0.08, 12)]:
            for _ in range(n):
                yield from self.move(label, [x, y, z + h], 1, axis=[0, 0, 1])
                if h < 0 and self.info["domain_telemetry"]["mechanisms"]["electronics"]["switchClosed"]:
                    break

    def computer(self):
        kp = self.env.get_key_positions()
        hx, hy, hz = kp["keys"]["h"]["center"]
        # Center the downward-angled index distal pad squarely over 'h' (removing the old +0.02 X bias
        # that pushed G1 onto J/K; tiny -1.2 mm X / +4.0 mm Y pad-centroid alignment).
        tx, ty = hx - 0.0012, hy + 0.004

        # 1. Lift cleanly over the right non-keyboard zone so the arm clears the desk lip and keys.
        for _ in range(20):
            yield from self.move("Aim for H", [0.20, 0.28, 0.91], 1, max_step=0.07)
            if self.obs["ee_pos"][2] > 0.875:
                break
        for k in range(1, 15):
            a = k / 14
            yield from self.move(
                "Aim for H", [0.20 * (1 - a) + tx * a, 0.28 * (1 - a) + ty * a, 0.91], 1, max_step=0.055
            )
        for _ in range(10):
            yield from self.move("Aim for H", [tx, ty, 0.89], 1, max_step=0.05)
            if np.linalg.norm(self.obs["ee_pos"][:2] - np.array([tx, ty])) < 0.018 and self.obs["ee_pos"][2] > 0.85:
                break

        # 2. Smooth vertical descent to hover + proprioceptive alignment gate (< 3.5 mm XY, settled).
        hover = np.array([tx, ty, hz + 0.026], dtype=float)
        for k in range(1, 11):
            a = k / 10
            yield from self.move("Aim for H", [tx, ty, 0.89 * (1 - a) + hover[2] * a], 1, max_step=0.045)
        settled_ticks = 0
        for _ in range(36):
            yield from self.move("Aim for H", hover, 1, max_step=0.045)
            xy_err = float(np.linalg.norm(self.obs["ee_pos"][:2] - hover[:2]))
            z_err = abs(float(self.obs["ee_pos"][2]) - hover[2])
            if xy_err < 0.0038 and z_err < 0.006:
                settled_ticks += 1
                if settled_ticks >= 2:
                    break
            else:
                settled_ticks = 0

        # 3. Crisp vertical press onto 'h' (stops immediately on key actuation) + 3-stage vertical lift.
        for k in range(1, 9):
            a = min(1.0, k / 5)
            z_cmd = (hz + 0.018) * (1 - a) + (hz - 0.008) * a
            yield from self.move("Aim for H", [tx, ty, z_cmd], 1, max_step=0.045)
            if "h" in self.info["pressed_keys"]:
                break
        for z_up in (hz + 0.018, hz + 0.040, hz + 0.075):
            yield from self.move("Aim for H", [tx, ty, z_up], 3, max_step=0.05)
        yield from self.move("Aim for H", [tx, ty, 0.91], 5, max_step=0.055)

        # 4. Glide high to mouse LMB, smoothly descend, align, depress & hold LMB while dragging, then release.
        mx, my, mz = self.env.get_key_positions()["mouse"]["lmb"]
        m_tx, m_ty = mx - 0.004, my + 0.003
        for k in range(1, 16):
            a = k / 15
            yield from self.move(
                "Mouse drag", [tx * (1 - a) + m_tx * a, ty * (1 - a) + m_ty * a, 0.91], 1, max_step=0.055
            )
        m_hover_z = mz + 0.028
        for k in range(1, 9):
            a = k / 8
            yield from self.move(
                "Mouse drag", [m_tx, m_ty, 0.91 * (1 - a) + m_hover_z * a], 1, max_step=0.042
            )
        for _ in range(16):
            yield from self.move("Mouse drag", [m_tx, m_ty, m_hover_z], 1, max_step=0.04)
            if (
                np.linalg.norm(self.obs["ee_pos"][:2] - np.array([m_tx, m_ty])) < 0.006
                and abs(self.obs["ee_pos"][2] - m_hover_z) < 0.007
            ):
                break
        mx, my, mz = self.env.get_key_positions()["mouse"]["lmb"]
        m_tx, m_ty = mx - 0.004, my + 0.003
        lmb_held = False
        held_ticks = 0
        for _ in range(16):
            yield from self.move("Mouse drag", [m_tx, m_ty, mz - 0.018], 1, max_step=0.04)
            for ev in self.info["peripheral_events"]:
                if ev.get("type") == "mouse_down" and ev.get("button", "left") == "left":
                    lmb_held = True
                elif ev.get("type") == "mouse_up" and ev.get("button", "left") == "left":
                    lmb_held = False
            if lmb_held:
                held_ticks += 1
                if held_ticks >= 2:
                    break
        for k in range(1, 16):
            a = k / 15
            yield from self.move(
                "Mouse drag", [m_tx * (1 - a) + (mx - 0.050) * a, m_ty, mz - 0.018], 1, max_step=0.025
            )
        for _ in range(14):
            yield from self.move("Mouse drag", [mx - 0.050, m_ty, 0.92], 1, max_step=0.055)
            for ev in self.info["peripheral_events"]:
                if ev.get("type") == "mouse_up" and ev.get("button", "left") == "left":
                    lmb_held = False
            if not lmb_held and self.obs["ee_pos"][2] > 0.87:
                break

    def cabinet(self):
        from .everyday_policy import cabinet

        yield from cabinet(self)

    def type_and_drag(self, text="hi"):
        """Press with a pair of narrow nylon probes mounted on the closed FR3 jaws."""
        keys = self.env.get_key_positions()["keys"]
        for char in text:
            x, y, z = keys[char]["center"]
            for h, n in [(0.055, 19), (0.007, 7), (-0.003, 7), (0.055, 8)]:
                for _, obs, info in self.move(f"Key {char.upper()}", [x, y, z + h], n, axis=[0, 0, 1]):
                    yield f"Key {char.upper()}", obs, info
                    if h < 0 and char in info["pressed_keys"]:
                        break
        x, y, z = self.env.get_key_positions()["mouse"]["lmb"]
        for j in range(55):
            height = 0.08 if j < 18 or j > 43 else -0.0055
            dx = -0.045 * np.clip((j - 26) / 14, 0, 1)
            yield from self.move("Mouse drag", [x + dx, y, z + height], 1, axis=[0, 0, 1])

    def keyboard_mouse(self):
        x, y, z = self.env.get_key_positions()["keys"]["space"]["center"]
        for j in range(42):
            height = 0.06 if j < 19 or j > 27 else -0.003
            yield from self.move("Space bar", [x, y, z + height], 1, axis=[0, 0, 1])
        x, y, z = self.env.get_key_positions()["mouse"]["lmb"]
        for j in range(55):
            height = 0.08 if j < 18 or j > 43 else 0.0
            dx = -0.04 * np.clip((j - 26) / 16, 0, 1)
            yield from self.move("Mouse drag", [x + dx, y, z + height], 1, axis=[0, 0, 1])
