"""Real Linux X11 Desktop OS Backend (`DockerLinuxDesktopBackend`) — ZERO fake rectangle GUIs!

Launches a real Debian Linux desktop container (`commandagi/embodied-linux-desktop:latest`) running:
  - Real Linux kernel + bash shell
  - Real X11 display server (`Xvfb :99`, 1024x640x24)
  - Real Openbox window manager + tint2 taskbar + GTK apps (`xfce4-terminal`, `mousepad`, `galculator`)
  - Real X11 hardware input injection via `xdotool` driven strictly by CommandAGI SimEngine's
    physical 3D keycap depressions and 6-DoF optical mouse events
  - Real live X11 framebuffer capture streamed at 20-40 fps onto the wobbling 3D monitor!
"""

from __future__ import annotations

import json
import shutil
import socket
import subprocess
import time
import urllib.request
from pathlib import Path
from typing import Any, Optional

import numpy as np

from .computer_backend import ComputerBackend, PeripheralEvent

DEFAULT_IMAGE = "commandagi/embodied-linux-desktop:latest"


def _pick_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def is_docker_linux_desktop_available(image: str = DEFAULT_IMAGE) -> bool:
    """Return True if Docker daemon is reachable and the Linux desktop image is built locally."""
    if not shutil.which("docker"):
        return False
    try:
        res = subprocess.run(
            ["docker", "image", "inspect", image],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=3.0,
            check=False,
        )
        return res.returncode == 0
    except Exception:
        return False


class DockerLinuxDesktopBackend(ComputerBackend):
    """Real Linux X11 Desktop OS inside a local Docker container (zero API keys, 100% offline once built)."""

    def __init__(
        self,
        *,
        image: str = DEFAULT_IMAGE,
        width: int = 1024,
        height: int = 640,
        auto_build: bool = False,
        startup_timeout_s: float = 25.0,
    ) -> None:
        self.image = image
        self.width = int(width)
        self.height = int(height)
        self._port = _pick_free_port()
        self._base_url = f"http://127.0.0.1:{self._port}"
        self._container_id: str | None = None
        self._last_fb = np.zeros((self.height, self.width, 3), dtype=np.uint8)
        self._virtual_time_ms = 0.0

        if auto_build and not is_docker_linux_desktop_available(self.image):
            docker_dir = Path(__file__).resolve().parent.parent / "docker"
            subprocess.run(
                ["docker", "build", "-f", str(docker_dir / "Dockerfile.linux-desktop"), "-t", self.image, str(docker_dir)],
                check=True,
            )

        self._start_container(startup_timeout_s=startup_timeout_s)

    def _start_container(self, startup_timeout_s: float) -> None:
        cmd = [
            "docker",
            "run",
            "-d",
            "--rm",
            "-p",
            f"127.0.0.1:{self._port}:8765",
            "-e",
            f"ECW_OS_WIDTH={self.width}",
            "-e",
            f"ECW_OS_HEIGHT={self.height}",
            "--shm-size=256m",
            self.image,
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, check=True)
        self._container_id = res.stdout.strip()

        deadline = time.monotonic() + startup_timeout_s
        last_err: Exception | None = None
        while time.monotonic() < deadline:
            try:
                with urllib.request.urlopen(f"{self._base_url}/health", timeout=1.5) as r:
                    if r.status == 200:
                        return
            except Exception as exc:
                last_err = exc
                time.sleep(0.25)
        self.close()
        raise RuntimeError(f"Real Linux X11 Desktop container did not become healthy within {startup_timeout_s}s: {last_err}")

    def _post_json(self, path: str, payload: dict[str, Any], timeout: float = 10.0) -> dict[str, Any]:
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            f"{self._base_url}{path}",
            data=data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def reset(self, *, scenario: Optional[dict[str, Any]] = None) -> None:
        self._virtual_time_ms = 0.0
        self._post_json("/reset", {"scenario": scenario or {"app": "editor"}}, timeout=15.0)
        self.framebuffer()

    def apply_event(self, event: PeripheralEvent) -> None:
        self._post_json(
            "/event",
            {
                "kind": event.kind,
                "key": event.key,
                "dx": int(event.dx),
                "dy": int(event.dy),
                "button": event.button,
            },
            timeout=5.0,
        )

    def step_clock(self, dt_ms: float) -> None:
        self._virtual_time_ms += float(dt_ms)

    def framebuffer(self) -> np.ndarray:
        with urllib.request.urlopen(f"{self._base_url}/framebuffer", timeout=5.0) as resp:
            w = int(resp.headers.get("X-Width", self.width))
            h = int(resp.headers.get("X-Height", self.height))
            raw = resp.read()
        arr = np.frombuffer(raw, dtype=np.uint8).reshape((h, w, 3)).copy()
        self._last_fb = arr
        return arr

    def state(self) -> dict[str, Any]:
        with urllib.request.urlopen(f"{self._base_url}/state", timeout=5.0) as resp:
            st = json.loads(resp.read().decode("utf-8"))
        st["virtual_time_ms"] = self._virtual_time_ms
        return st

    def close(self) -> None:
        cid = self._container_id
        self._container_id = None
        if cid:
            try:
                subprocess.run(
                    ["docker", "rm", "-f", cid],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=5.0,
                    check=False,
                )
            except Exception:
                pass

    def __del__(self) -> None:
        self.close()
