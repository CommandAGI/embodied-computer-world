"""Physical keyboard & mouse transducer: MuJoCo joint positions → real OS input events.

No teleporting, no API shortcuts — the OS only receives a keypress when the robot physically
depresses a 3D keycap past its mechanical actuation point (1.8 mm), and only moves the mouse
cursor when the robot physically slides the 3D optical mouse across the mousepad!
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

import mujoco
import numpy as np

from .workstation import WorkstationLayout

EventKind = Literal["key_down", "key_up", "mouse_move", "mouse_down", "mouse_up"]


@dataclass(frozen=True)
class PeripheralEvent:
    kind: EventKind
    key: str = ""
    dx: int = 0
    dy: int = 0
    button: str = ""


class PhysicalPeripheralBridge:
    """Tracks physical switch hysteresis & optical mouse displacement from MuJoCo state."""

    def __init__(
        self,
        model: mujoco.MjModel,
        layout: WorkstationLayout,
        *,
        key_press_mm: float = 1.8,
        key_release_mm: float = 1.2,
        btn_press_mm: float = 1.4,
        btn_release_mm: float = 0.9,
        mouse_dpi: float = 420.0,
    ):
        self.model = model
        self.layout = layout
        self.key_press_m = key_press_mm / 1000.0
        self.key_release_m = key_release_mm / 1000.0
        self.btn_press_m = btn_press_mm / 1000.0
        self.btn_release_m = btn_release_mm / 1000.0
        # pixels per meter of physical mouse motion (1 inch = 0.0254 m)
        self.px_per_m = mouse_dpi / 0.0254

        self._key_ids: list[str] = list(layout.keys.keys())
        self._key_qpos_adr: dict[str, int] = {}
        for k_id, entry in layout.keys.items():
            jid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, entry.joint_name)
            if jid >= 0:
                self._key_qpos_adr[k_id] = int(model.jnt_qposadr[jid])

        def _jadr(name: str) -> int:
            jid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, name)
            return int(model.jnt_qposadr[jid]) if jid >= 0 else -1

        self._mouse_x_adr = _jadr("mouse_x")
        self._mouse_y_adr = _jadr("mouse_y")
        self._btn_left_adr = _jadr("mouse_btn_left")
        self._btn_right_adr = _jadr("mouse_btn_right")

        self._pressed_keys: set[str] = set()
        self._btn_left_down = False
        self._btn_right_down = False
        self._last_mx = 0.0
        self._last_my = 0.0
        self._accum_dx = 0.0
        self._accum_dy = 0.0
        self.total_key_presses = 0
        self.total_mouse_clicks = 0

    def reset(self, data: mujoco.MjData) -> None:
        self._pressed_keys.clear()
        self._btn_left_down = False
        self._btn_right_down = False
        self._last_mx = float(data.qpos[self._mouse_x_adr]) if self._mouse_x_adr >= 0 else 0.0
        self._last_my = float(data.qpos[self._mouse_y_adr]) if self._mouse_y_adr >= 0 else 0.0
        self._accum_dx = 0.0
        self._accum_dy = 0.0
        self.total_key_presses = 0
        self.total_mouse_clicks = 0

    def poll(self, data: mujoco.MjData) -> list[PeripheralEvent]:
        """Inspect current MuJoCo ``data.qpos`` and emit any triggered physical keyboard/mouse events."""
        events: list[PeripheralEvent] = []

        # 1. Mechanical keyboard switch matrix (with hysteresis!)
        for k_id, adr in self._key_qpos_adr.items():
            travel = float(data.qpos[adr])
            os_key = self.layout.keys[k_id].os_key
            if k_id not in self._pressed_keys:
                if travel >= self.key_press_m:
                    self._pressed_keys.add(k_id)
                    self.total_key_presses += 1
                    events.append(PeripheralEvent(kind="key_down", key=os_key))
            else:
                if travel <= self.key_release_m:
                    self._pressed_keys.remove(k_id)
                    events.append(PeripheralEvent(kind="key_up", key=os_key))

        # 2. Optical mouse sensor (physical +X right -> +dx, physical +Y forward/up -> -dy screen coords)
        if self._mouse_x_adr >= 0 and self._mouse_y_adr >= 0:
            mx = float(data.qpos[self._mouse_x_adr])
            my = float(data.qpos[self._mouse_y_adr])
            self._accum_dx += (mx - self._last_mx) * self.px_per_m
            self._accum_dy += -(my - self._last_my) * self.px_per_m
            self._last_mx = mx
            self._last_my = my
            idx = int(round(self._accum_dx))
            idy = int(round(self._accum_dy))
            if idx != 0 or idy != 0:
                self._accum_dx -= idx
                self._accum_dy -= idy
                events.append(PeripheralEvent(kind="mouse_move", dx=idx, dy=idy))

        # 3. Left & right mouse buttons
        if self._btn_left_adr >= 0:
            t_l = float(data.qpos[self._btn_left_adr])
            if not self._btn_left_down and t_l >= self.btn_press_m:
                self._btn_left_down = True
                self.total_mouse_clicks += 1
                events.append(PeripheralEvent(kind="mouse_down", button="left"))
            elif self._btn_left_down and t_l <= self.btn_release_m:
                self._btn_left_down = False
                events.append(PeripheralEvent(kind="mouse_up", button="left"))

        if self._btn_right_adr >= 0:
            t_r = float(data.qpos[self._btn_right_adr])
            if not self._btn_right_down and t_r >= self.btn_press_m:
                self._btn_right_down = True
                self.total_mouse_clicks += 1
                events.append(PeripheralEvent(kind="mouse_down", button="right"))
            elif self._btn_right_down and t_r <= self.btn_release_m:
                self._btn_right_down = False
                events.append(PeripheralEvent(kind="mouse_up", button="right"))

        return events

    def pressed_vector(self) -> np.ndarray:
        """Binary vector of currently depressed keys (same order as ``layout.keys``)."""
        return np.asarray([1.0 if k in self._pressed_keys else 0.0 for k in self._key_ids], dtype=np.float32)

    def mouse_state(self, data: mujoco.MjData) -> np.ndarray:
        """``[mouse_x_m, mouse_y_m, left_down, right_down]``."""
        mx = float(data.qpos[self._mouse_x_adr]) if self._mouse_x_adr >= 0 else 0.0
        my = float(data.qpos[self._mouse_y_adr]) if self._mouse_y_adr >= 0 else 0.0
        return np.asarray(
            [mx, my, 1.0 if self._btn_left_down else 0.0, 1.0 if self._btn_right_down else 0.0],
            dtype=np.float32,
        )

    @property
    def pressed_keys(self) -> frozenset[str]:
        return frozenset(self._pressed_keys)

    def stats(self) -> dict[str, Any]:
        return {
            "pressed_keys": sorted(self._pressed_keys),
            "left_button": self._btn_left_down,
            "right_button": self._btn_right_down,
            "total_key_presses": self.total_key_presses,
            "total_mouse_clicks": self.total_mouse_clicks,
        }
