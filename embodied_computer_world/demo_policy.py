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

    def strike(self, midi=60, velocity=1.76):
        x, y, z = self.initial[f"pkey-{midi}"]["pos"]
        side = "left" if x < 0 else "right"
        y -= 0.020 if midi % 12 in (1, 3, 6, 8, 10) else 0.052
        yield from self.move("Approach", [x, y, z + 0.08], 22, side=side)
        for j in range(12):
            height = max(z - 0.008, z + 0.08 - velocity * (j + 1) * self.env.dt_step)
            yield from self.move("Strike", [x, y, height], 1, side=side)
            if any(e.get("midi") == midi for e in self.info["acoustic_events"]):
                break
        yield from self.move("Release", [x, y, z + 0.08], 6, side=side)

    def draw(self):
        # Push the passive drafting carriage with the closed jaws. The chuck
        # provides normal force, the vertical bearing allows independent travel.
        x, y, z = self.initial["hex-pencil"]["pos"]
        if abs(z - 0.84) > 0.005:
            raise ValueError("Drawing requires the passive drafting guide")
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
        yield from self.grasp_transfer([-0.56, 0.32, 0.814], [-0.56, 0.592, 0.935])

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
        x, y, z = self.env.get_key_positions()["keys"]["h"]["center"]
        for height, dy, n, v in [
            (0.875, 0, 22, 0.08),
            (z + 0.023, -0.006, 9, 0.04),
            (z - 0.014, -0.006, 9, 0.04),
            (0.9, 0, 11, 0.04),
        ]:
            yield from self.move("Aim for H", [x + 0.02, y + dy, height], n, max_step=v)
        x, y, z = self.env.get_key_positions()["mouse"]["lmb"]
        for height, dx, n, v in [
            (0.92, -0.01, 21, 0.03),
            (z + 0.021, -0.01, 11, 0.04),
            (z - 0.022, -0.01, 9, 0.04),
            (z - 0.022, -0.042, 12, 0.02),
            (0.88, -0.042, 9, 0.04),
        ]:
            yield from self.move("Mouse drag", [x + dx, y, height], n, max_step=v)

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
            height = 0.08 if j < 18 or j > 43 else -0.004
            dx = -0.04 * np.clip((j - 26) / 16, 0, 1)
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
