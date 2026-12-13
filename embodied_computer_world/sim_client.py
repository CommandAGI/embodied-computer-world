"""Persistent IPC client for the offline CommandAGI Simulator Host (`sim_host/commandagi_sim_host.mjs`).

Runs CommandAGI's real `SimEngine` + `@dimforge/rapier3d-compat` WASM + `scene-render.js`
inside a local Node.js subprocess over newline-delimited JSON-RPC (zero network, zero MuJoCo).
"""

from __future__ import annotations

import base64
import io
import json
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image


def _find_sim_host_script() -> Path:
    """Locate `sim_host/commandagi_sim_host.mjs` relative to the package or repo root."""
    pkg_dir = Path(__file__).resolve().parent
    candidates = [
        pkg_dir.parent / "sim_host" / "commandagi_sim_host.mjs",
        Path.cwd() / "sim_host" / "commandagi_sim_host.mjs",
    ]
    env_override = os.environ.get("ECW_SIM_HOST_SCRIPT")
    if env_override:
        candidates.insert(0, Path(env_override))
    for path in candidates:
        if path.is_file():
            return path
    raise FileNotFoundError(
        "Could not locate sim_host/commandagi_sim_host.mjs. "
        "Ensure you have cloned the repository with submodules (`git submodule update --init --recursive`) "
        "and run `npm install`."
    )


def _find_node_binary() -> str:
    node = os.environ.get("ECW_NODE_BIN") or shutil.which("node")
    if not node:
        raise RuntimeError(
            "Node.js (>=18) is required to run the offline CommandAGI Simulator (SimEngine). "
            "Install Node.js or set ECW_NODE_BIN."
        )
    return node


def decode_rgb_b64(b64: str, width: int, height: int) -> np.ndarray:
    raw = base64.b64decode(b64)
    return np.frombuffer(raw, dtype=np.uint8).reshape((height, width, 3)).copy()


def decode_render_payload(cam_data: dict[str, Any]) -> np.ndarray:
    """Decode either `jpeg_b64` (Three.js PBR WebGL renderer) or `rgb_b64` (CommandAGI software renderer)."""
    if "jpeg_b64" in cam_data and cam_data["jpeg_b64"]:
        raw = base64.b64decode(cam_data["jpeg_b64"])
        return np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"), dtype=np.uint8)
    return decode_rgb_b64(cam_data["rgb_b64"], int(cam_data["width"]), int(cam_data["height"]))


def decode_depth_b64(b64: str | None, width: int, height: int) -> np.ndarray:
    if not b64:
        return np.zeros((height, width), dtype=np.float32)
    raw = base64.b64decode(b64)
    arr = np.frombuffer(raw, dtype=np.float32)
    if arr.size == height * width:
        return arr.reshape((height, width)).copy()
    # WebGL mode renders fast stereo depth at <=320x240 and upsamples cleanly to match RGB resolution
    sw = min(width, 320)
    sh = min(height, 240)
    if arr.size == sh * sw:
        pil = Image.fromarray(arr.reshape((sh, sw)), mode="F").resize((width, height), Image.Resampling.BILINEAR)
        return np.asarray(pil, dtype=np.float32)
    return np.zeros((height, width), dtype=np.float32)


def encode_rgb_b64(rgb: np.ndarray) -> str:
    arr = np.ascontiguousarray(rgb, dtype=np.uint8)
    return base64.b64encode(arr.tobytes()).decode("ascii")


class CommandAGISimClient:
    """Synchronous JSON-RPC bridge to the local CommandAGI Simulator (`SimEngine`)."""

    def __init__(self, script_path: Path | None = None, node_bin: str | None = None) -> None:
        self._script = script_path or _find_sim_host_script()
        self._node = node_bin or _find_node_binary()
        self._proc: subprocess.Popen[str] | None = None
        self._start()

    def _start(self) -> None:
        self._proc = subprocess.Popen(
            [self._node, str(self._script)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
            cwd=str(self._script.parent.parent),
        )
        assert self._proc.stdout is not None
        ready_line = self._proc.stdout.readline()
        if not ready_line:
            err = self._proc.stderr.read() if self._proc.stderr else ""
            raise RuntimeError(f"CommandAGI SimEngine host failed to start: {err.strip()}")
        msg = json.loads(ready_line)
        if not msg.get("ready"):
            raise RuntimeError(f"Unexpected startup banner from CommandAGI SimEngine host: {msg}")

    def call(self, payload: dict[str, Any]) -> dict[str, Any]:
        if self._proc is None or self._proc.poll() is not None:
            raise RuntimeError("CommandAGI SimEngine host process is not running.")
        assert self._proc.stdin is not None and self._proc.stdout is not None
        self._proc.stdin.write(json.dumps(payload) + "\n")
        self._proc.stdin.flush()
        line = self._proc.stdout.readline()
        if not line:
            err = self._proc.stderr.read() if self._proc.stderr else ""
            raise RuntimeError(f"CommandAGI SimEngine host exited unexpectedly: {err.strip()}")
        res = json.loads(line)
        if not res.get("ok", False):
            raise RuntimeError(f"CommandAGI SimEngine error: {res.get('error', res)}")
        return res

    def init(self, config: dict[str, Any]) -> dict[str, Any]:
        return self.call({"cmd": "init", **config})

    def reset(self, seed: int | None = None) -> dict[str, Any]:
        payload: dict[str, Any] = {"cmd": "reset"}
        if seed is not None:
            payload["seed"] = int(seed)
        return self.call(payload)

    def step(
        self,
        *,
        action: list[float] | None = None,
        action_mode: str = "joint_delta",
        delta_scale: float = 0.08,
        ik_target: list[float] | None = None,
        ik_side: str = "right",
        ik_max_step: float = 0.09,
        ik_use_waist: bool = True,
        screen_rgb: np.ndarray | None = None,
        render_cameras: list[str | dict[str, Any]] | None = None,
        skip_render: bool = False,
        wrist_delta: float | None = None,
        grip: bool | None = None,
        tool_axis: list[float] | None = None,
        include_depth: bool = True,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "cmd": "step", "wrist_delta": wrist_delta, "grip": grip, "tool_axis": tool_axis,
            "action_mode": action_mode,
            "delta_scale": float(delta_scale),
            "skip_render": bool(skip_render),
            "include_depth": bool(include_depth),
        }
        if ik_target is not None:
            payload["ik_target"] = [float(x) for x in ik_target]
            payload["ik_side"] = ik_side
            payload["ik_max_step"] = float(ik_max_step)
            payload["ik_use_waist"] = bool(ik_use_waist)
        elif action is not None:
            payload["action"] = [float(x) for x in action]
        if screen_rgb is not None:
            h, w = screen_rgb.shape[:2]
            payload["screen_rgb_b64"] = encode_rgb_b64(screen_rgb)
            payload["screen_w"] = int(w)
            payload["screen_h"] = int(h)
        if render_cameras is not None:
            payload["render_cameras"] = render_cameras
        return self.call(payload)

    def get_keys(self) -> dict[str, Any]:
        return self.call({"cmd": "get_keys"})

    def render_camera(
        self,
        camera_name: str,
        width: int = 640,
        height: int = 480,
        screen_rgb: np.ndarray | None = None,
        with_depth: bool = False,
        optics_noise: bool | None = None,
    ) -> tuple[np.ndarray, np.ndarray | None]:
        payload: dict[str, Any] = {
            "cmd": "render",
            "camera_name": camera_name,
            "width": int(width),
            "height": int(height),
            "with_depth": bool(with_depth),
        }
        if optics_noise is not None:
            payload["optics_noise"] = bool(optics_noise)
        if screen_rgb is not None:
            h, w = screen_rgb.shape[:2]
            payload["screen_rgb_b64"] = encode_rgb_b64(screen_rgb)
            payload["screen_w"] = int(w)
            payload["screen_h"] = int(h)
        res = self.call(payload)
        rgb = decode_render_payload(res)
        depth = decode_depth_b64(res.get("depth_b64"), res["width"], res["height"]) if with_depth else None
        return rgb, depth

    def close(self) -> None:
        if self._proc is None:
            return
        try:
            if self._proc.poll() is None and self._proc.stdin is not None:
                self._proc.stdin.write(json.dumps({"cmd": "close"}) + "\n")
                self._proc.stdin.flush()
                self._proc.wait(timeout=2.0)
        except Exception:
            try:
                self._proc.kill()
            except Exception:
                pass
        finally:
            self._proc = None

    def __del__(self) -> None:
        self.close()
