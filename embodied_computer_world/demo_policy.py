"""Scripted physical keyboard & mouse demonstration controller for data collection & verification.

Drives ANY robot's end-effector through real MuJoCo physics (never cheating via OS APIs!)
to hover above physical 3D keycaps, press them down past the 1.8 mm mechanical switch
actuation threshold, lift back up, and physically push/click the 3D mouse on the mousepad.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal, Optional

import mujoco
import numpy as np

from .env import EmbodiedComputerEnv


@dataclass
class PhysicalOp:
    kind: Literal["press_key", "move_mouse", "click_mouse"]
    key: str = ""
    target_px: tuple[int, int] = (0, 0)
    button: str = "left"


class PhysicalDemoController:
    """Closed-loop physical demonstration controller over ``EmbodiedComputerEnv``."""

    def __init__(self, env: Any, *, hover_z: float = 0.045, press_depth: float = 0.014):
        self.env = env
        base = getattr(env, "unwrapped", env)
        while hasattr(base, "env"):
            base = base.env
        self._base: EmbodiedComputerEnv = base
        self.hover_z = float(hover_z)
        self.press_depth = float(press_depth)

    def _drive_ee_to(
        self,
        target: np.ndarray,
        *,
        tol: float = 0.004,
        max_steps: int = 35,
        stop_if: Any = None,
        record_steps: Optional[list[dict[str, Any]]] = None,
    ) -> tuple[bool, dict[str, Any]]:
        last_info: dict[str, Any] = {}
        base = self._base
        for _ in range(max_steps):
            ee = base.ee_position()
            err = target - ee
            if float(np.linalg.norm(err)) <= tol:
                return True, last_info
            if base.action_mode == "ee_ik":
                action = np.clip(err * 1.4, -0.07, 0.07).astype(np.float32)
            elif base.action_mode == "joint_position":
                action = base.solve_ik_target(target, max_step_rad=0.28)
            else:
                q_next = base.solve_ik_target(target, max_step_rad=0.15)
                q_cur = base.data.qpos[base._qpos_idx].astype(np.float32)
                action = np.clip((q_next - q_cur) / 0.15, -1.0, 1.0).astype(np.float32)
            obs, reward, terminated, truncated, info = self.env.step(action)
            last_info = info
            if record_steps is not None:
                record_steps.append({"obs": obs, "action": action, "reward": reward, "terminated": terminated})
            if stop_if is not None and stop_if(info):
                return True, info
            if terminated or truncated:
                return True, info
        return False, last_info

    def press_key(self, key: str, *, record_steps: Optional[list[dict[str, Any]]] = None) -> dict[str, Any]:
        """Physically move robot fingertip over ``key``, depress past actuation, and release."""
        base = self._base
        k_pos = base.key_position(key)
        k_id = base.layout.os_key_to_id.get(key) or base.layout.os_key_to_id.get(key.lower())
        hover = k_pos + np.array([0.0, 0.0, self.hover_z], dtype=np.float32)
        down = k_pos + np.array([0.0, 0.0, -self.press_depth], dtype=np.float32)

        # Lift safely first if currently below hover height
        cur = base.ee_position()
        if cur[2] < hover[2] - 0.01:
            self._drive_ee_to(np.array([cur[0], cur[1], hover[2]], dtype=np.float32), tol=0.008, max_steps=18, record_steps=record_steps)
        self._drive_ee_to(hover, tol=0.004, max_steps=45, record_steps=record_steps)
        _, info = self._drive_ee_to(
            down,
            tol=0.0025,
            max_steps=40,
            stop_if=lambda inf: k_id in (inf.get("peripherals", {}).get("pressed_keys") or []),
            record_steps=record_steps,
        )
        _, info = self._drive_ee_to(
            hover,
            tol=0.008,
            max_steps=25,
            stop_if=lambda inf: k_id not in (inf.get("peripherals", {}).get("pressed_keys") or []) and base.ee_position()[2] >= k_pos[2] + 0.018,
            record_steps=record_steps,
        )
        return info

    def type_string(self, text: str, *, press_enter: bool = False, record_steps: Optional[list[dict[str, Any]]] = None) -> dict[str, Any]:
        info: dict[str, Any] = {}
        for ch in text:
            info = self.press_key(ch, record_steps=record_steps)
            if info.get("metrics", {}).get("success"):
                return info
        if press_enter:
            info = self.press_key("enter", record_steps=record_steps)
        return info

    def click_mouse_button(self, button: str = "left", *, record_steps: Optional[list[dict[str, Any]]] = None) -> dict[str, Any]:
        """Physically move fingertip onto the 3D mouse button, press down, and release."""
        base = self._base
        b_pos = base.mouse_button_position(button)
        hover = b_pos + np.array([0.0, 0.0, self.hover_z], dtype=np.float32)
        down = b_pos + np.array([0.0, 0.0, -0.014], dtype=np.float32)
        btn_field = "left_button" if button == "left" else "right_button"
        self._drive_ee_to(hover, tol=0.004, max_steps=35, record_steps=record_steps)
        _, info = self._drive_ee_to(
            down,
            tol=0.003,
            max_steps=25,
            stop_if=lambda inf: bool(inf.get("peripherals", {}).get(btn_field)),
            record_steps=record_steps,
        )
        _, info = self._drive_ee_to(hover, tol=0.008, max_steps=20, record_steps=record_steps)
        return info
