"""Real Linux X11 Desktop OS bridge running inside the Embodied Computer World container.

Boots a real Xvfb X11 display + Openbox window manager + tint2 taskbar + real Linux desktop apps
(xfce4-terminal running real bash, mousepad GTK editor, galculator), accepts real physical X11
hardware key/mouse events via xdotool, and serves live raw RGB24 X11 framebuffers over HTTP!
"""

from __future__ import annotations

import json
import os
import signal
import subprocess
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import mss
import numpy as np
from PIL import Image, ImageDraw

WIDTH = int(os.environ.get("ECW_OS_WIDTH", "1024"))
HEIGHT = int(os.environ.get("ECW_OS_HEIGHT", "640"))
WORKSPACE = Path("/home/agent/workspace")
NOTES_FILE = WORKSPACE / "notes.txt"
ENV = {**os.environ, "DISPLAY": ":99", "HOME": "/home/agent", "USER": "agent"}

_app_procs: list[subprocess.Popen] = []
_cursor_x = WIDTH // 2
_cursor_y = HEIGHT // 2
_sct = None


def _draw_cursor(rgb: np.ndarray, cx: int, cy: int) -> np.ndarray:
    """Overlay crisp real X11 arrow pointer onto captured framebuffer (Xvfb hides hardware sprite)."""
    img = Image.fromarray(rgb)
    draw = ImageDraw.Draw(img)
    pts = [
        (cx, cy),
        (cx, cy + 20),
        (cx + 5, cy + 15),
        (cx + 9, cy + 23),
        (cx + 12, cy + 21),
        (cx + 8, cy + 14),
        (cx + 15, cy + 14),
    ]
    draw.polygon(pts, fill=(255, 255, 255), outline=(15, 18, 24))
    return np.asarray(img, dtype=np.uint8)


def _boot_x11() -> None:
    global _sct
    subprocess.Popen(
        ["Xvfb", ":99", "-screen", "0", f"{WIDTH}x{HEIGHT}x24", "-ac", "+extension", "GLX"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(0.7)
    # Stylish subtle slate-blue Linux desktop wallpaper
    subprocess.run(
        ["hsetroot", "-add", "#1a2538", "-add", "#0f172a", "-gradient", "135"],
        env=ENV,
        check=False,
    )
    subprocess.Popen(["openbox"], env=ENV, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.4)
    subprocess.Popen(["tint2"], env=ENV, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.4)
    _sct = mss.mss()


def _kill_apps() -> None:
    global _app_procs
    for p in _app_procs:
        try:
            p.terminate()
            p.wait(timeout=1.0)
        except Exception:
            try:
                p.kill()
            except Exception:
                pass
    _app_procs = []
    subprocess.run(["pkill", "-9", "-f", "mousepad|xfce4-terminal|galculator"], check=False)
    time.sleep(0.15)


def _reset_workspace(scenario: dict) -> None:
    global _cursor_x, _cursor_y
    _kill_apps()
    WORKSPACE.mkdir(parents=True, exist_ok=True)
    for item in WORKSPACE.iterdir():
        if item.is_file():
            item.unlink()
    (WORKSPACE / "README.txt").write_text("Welcome to CommandAGI Embodied Linux Desktop\n")
    for fname, content in (scenario.get("files") or {}).items():
        (WORKSPACE / fname).write_text(str(content))

    app = str(scenario.get("app", "terminal")).lower()
    if app in ("editor", "form"):
        NOTES_FILE.write_text("")
        # Launch real Mousepad GTK text editor + real Linux bash terminal side-by-side!
        p_term = subprocess.Popen(
            [
                "xfce4-terminal",
                "--geometry=56x24+28+28",
                "--title=agent@commandagi-linux: ~/workspace",
                "--working-directory=/home/agent/workspace",
                "--font=DejaVu Sans Mono 11",
            ],
            env=ENV,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        p_ed = subprocess.Popen(
            ["mousepad", str(NOTES_FILE)],
            env=ENV,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        _app_procs.extend([p_term, p_ed])
        time.sleep(1.1)
        # Position mousepad cleanly on the right & focus it!
        subprocess.run(
            ["xdotool", "search", "--name", "notes.txt", "windowmove", "510", "28", "windowsize", "490", "540", "windowactivate"],
            env=ENV,
            check=False,
        )
        time.sleep(0.25)
        subprocess.run(["xdotool", "mousemove", "700", "200", "click", "1"], env=ENV, check=False)
        _cursor_x, _cursor_y = 700, 200
    elif app == "calculator":
        p_calc = subprocess.Popen(["galculator"], env=ENV, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        _app_procs.append(p_calc)
        time.sleep(0.9)
        subprocess.run(["xdotool", "search", "--name", "galculator", "windowmove", "320", "80", "windowactivate"], env=ENV, check=False)
        _cursor_x, _cursor_y = 512, 320
    else:
        # Real bash terminal (full desktop Linux workstation!)
        p_term = subprocess.Popen(
            [
                "xfce4-terminal",
                "--geometry=92x28+44+32",
                "--title=agent@commandagi-linux: ~/workspace",
                "--working-directory=/home/agent/workspace",
                "--font=DejaVu Sans Mono 12",
            ],
            env=ENV,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        _app_procs.append(p_term)
        time.sleep(0.9)
        subprocess.run(["xdotool", "search", "--name", "commandagi-linux", "windowactivate"], env=ENV, check=False)
        subprocess.run(["xdotool", "mousemove", "480", "280", "click", "1"], env=ENV, check=False)
        _cursor_x, _cursor_y = 480, 280


def _capture_rgb() -> bytes:
    assert _sct is not None
    mon = {"top": 0, "left": 0, "width": WIDTH, "height": HEIGHT}
    shot = _sct.grab(mon)
    # BGRA -> RGB
    arr = np.frombuffer(shot.bgra, dtype=np.uint8).reshape((HEIGHT, WIDTH, 4))[:, :, 2::-1].copy()
    arr = _draw_cursor(arr, _cursor_x, _cursor_y)
    return arr.tobytes()


_XDO_MAP = {
    "Return": "Return",
    "Backspace": "BackSpace",
    "Tab": "Tab",
    "Escape": "Escape",
    "Shift_L": "Shift_L",
    "Shift_R": "Shift_R",
    "CapsLock": "Caps_Lock",
    "space": "space",
    "-": "minus",
    "=": "equal",
    "[": "bracketleft",
    "]": "bracketright",
    "\\": "backslash",
    ";": "semicolon",
    "'": "apostrophe",
    ",": "comma",
    ".": "period",
    "/": "slash",
}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        return

    def _read_json(self) -> dict:
        n = int(self.headers.get("Content-Length", "0"))
        return json.loads(self.rfile.read(n).decode("utf-8")) if n > 0 else {}

    def _send_json(self, obj: dict, code: int = 200) -> None:
        raw = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send_json({"ok": True, "width": WIDTH, "height": HEIGHT, "os": "debian-linux-x11"})
            return
        if self.path == "/framebuffer":
            raw = _capture_rgb()
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("X-Width", str(WIDTH))
            self.send_header("X-Height", str(HEIGHT))
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return
        if self.path == "/state":
            files = {}
            if WORKSPACE.exists():
                for f in WORKSPACE.iterdir():
                    if f.is_file() and f.stat().st_size < 65536:
                        try:
                            files[f.name] = f.read_text(errors="replace")
                        except Exception:
                            pass
            self._send_json(
                {
                    "os": "debian-linux-x11",
                    "cursor": [_cursor_x, _cursor_y],
                    "files": files,
                    "typed_text": files.get("notes.txt", ""),
                }
            )
            return
        self._send_json({"error": "not found"}, 404)

    def do_POST(self) -> None:
        global _cursor_x, _cursor_y
        body = self._read_json()
        if self.path == "/reset":
            _reset_workspace(body.get("scenario") or {})
            self._send_json({"ok": True})
            return
        if self.path == "/event":
            kind = body.get("kind")
            if kind == "key_down":
                ks = _XDO_MAP.get(str(body.get("key", "")), str(body.get("key", "")))
                if ks:
                    subprocess.run(["xdotool", "keydown", ks], env=ENV, check=False)
            elif kind == "key_up":
                ks = _XDO_MAP.get(str(body.get("key", "")), str(body.get("key", "")))
                if ks:
                    subprocess.run(["xdotool", "keyup", ks], env=ENV, check=False)
            elif kind == "mouse_move":
                dx, dy = int(body.get("dx", 0)), int(body.get("dy", 0))
                _cursor_x = max(0, min(WIDTH - 1, _cursor_x + dx))
                _cursor_y = max(0, min(HEIGHT - 1, _cursor_y + dy))
                subprocess.run(["xdotool", "mousemove", str(_cursor_x), str(_cursor_y)], env=ENV, check=False)
            elif kind == "mouse_down":
                btn = "1" if body.get("button", "left") == "left" else "3"
                subprocess.run(["xdotool", "mousedown", btn], env=ENV, check=False)
            elif kind == "mouse_up":
                btn = "1" if body.get("button", "left") == "left" else "3"
                subprocess.run(["xdotool", "mouseup", btn], env=ENV, check=False)
            self._send_json({"ok": True})
            return
        self._send_json({"error": "not found"}, 404)


def main() -> None:
    signal.signal(signal.SIGTERM, lambda *_: os._exit(0))
    _boot_x11()
    _reset_workspace({"app": "editor"})
    server = ThreadingHTTPServer(("0.0.0.0", 8765), Handler)
    server.serve_forever()


if __name__ == "__main__":
    main()
