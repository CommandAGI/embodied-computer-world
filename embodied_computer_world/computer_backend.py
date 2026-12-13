"""Pluggable computer backends driven solely by physical peripheral events.

Four backends share one tiny interface:
  1. :class:`BuiltInDesktopBackend` — 100% self-contained, deterministic Python/Pillow OS
     with a terminal, text editor, clickable GUI buttons, form fields, calculator, virtual FS,
     mouse cursor, and live RGB framebuffer. Zero external services required.
  2. :class:`ComputaCoSteppedBackend` — real ``unkernel`` Linux/Windows/macOS OS via
     ``computerworld.BrowserComputer(stepped=True)``, advancing virtual OS time in exact
     lockstep with the 3D physics timestep.
  3. :class:`CommandAGILocalBackend` — zero-API-key CommandAGI SDK ``LocalComputer`` talking
     to local ``desktop-vm-runtime`` (``COMMANDAGI_LOCAL_PORT``).
  4. :class:`CommandAGICloudBackend` — hosted CommandAGI SDK ``Session`` via ``commandagi.CommandAGI``.
"""
from __future__ import annotations

import ast
import operator as _op
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Optional

import numpy as np
from PIL import Image, ImageDraw

from .peripherals import PeripheralEvent


class ComputerBackend(ABC):
    """Abstract simulated/real computer attached to the 3D physical workstation."""

    width: int
    height: int

    @abstractmethod
    def reset(self, *, scenario: Optional[dict[str, Any]] = None) -> None:
        """Reset the OS/desktop state for a new episode."""

    @abstractmethod
    def apply_event(self, event: PeripheralEvent) -> None:
        """Deliver one physical keyboard or mouse event from the 3D workstation."""

    def step_clock(self, dt_ms: float) -> None:
        """Advance deterministic OS virtual time by ``dt_ms`` (lockstep with physics)."""

    @abstractmethod
    def framebuffer(self) -> np.ndarray:
        """Return the current live monitor RGB framebuffer as ``(H, W, 3)`` ``uint8``."""

    @abstractmethod
    def state(self) -> dict[str, Any]:
        """Return structured OS/UI state for task evaluators (never leaked to agent obs)."""

    def close(self) -> None:
        """Release any subprocesses/sockets."""


# ── Built-in 100% Self-Contained Interactive Desktop OS ───────────────────────────


@dataclass
class UIButton:
    id: str
    label: str
    rect: tuple[int, int, int, int]  # (x0, y0, x1, y1) in framebuffer px
    color: tuple[int, int, int] = (46, 125, 210)
    clicked: bool = False
    click_count: int = 0


@dataclass
class UITextField:
    id: str
    label: str
    rect: tuple[int, int, int, int]
    value: str = ""


_SHIFT_MAP = {
    "1": "!", "2": "@", "3": "#", "4": "$", "5": "%", "6": "^", "7": "&", "8": "*", "9": "(", "0": ")",
    "-": "_", "=": "+", "[": "{", "]": "}", "\\": "|", ";": ":", "'": '"', ",": "<", ".": ">", "/": "?",
}

_SAFE_OPS = {
    ast.Add: _op.add,
    ast.Sub: _op.sub,
    ast.Mult: _op.mul,
    ast.Div: _op.truediv,
    ast.FloorDiv: _op.floordiv,
    ast.Mod: _op.mod,
    ast.Pow: _op.pow,
    ast.USub: _op.neg,
    ast.UAdd: _op.pos,
}


def _safe_eval_math(expr: str) -> Optional[float]:
    try:
        node = ast.parse(expr.strip(), mode="eval").body
    except Exception:
        return None

    def _ev(n: ast.AST) -> float:
        if isinstance(n, ast.Constant) and isinstance(n.value, (int, float)):
            return float(n.value)
        if isinstance(n, ast.BinOp) and type(n.op) in _SAFE_OPS:
            return float(_SAFE_OPS[type(n.op)](_ev(n.left), _ev(n.right)))
        if isinstance(n, ast.UnaryOp) and type(n.op) in _SAFE_OPS:
            return float(_SAFE_OPS[type(n.op)](_ev(n.operand)))
        raise ValueError("unsupported")

    try:
        return _ev(node)
    except Exception:
        return None


class BuiltInDesktopBackend(ComputerBackend):
    """Deterministic pure-Python interactive desktop OS rendered to a live RGB framebuffer.

    Supports:
      - Terminal mode (sandboxed POSIX-like shell: ``echo``, ``ls``, ``cat``, ``touch``,
        ``mkdir``, ``rm``, ``pwd``, ``clear``, ``>`` file redirection)
      - Text editor / notepad buffer
      - Clickable GUI buttons with hover + active highlight
      - Click-to-focus form fields + Submit button
      - Interactive calculator app
      - Live mouse cursor rendered onto the screen
    """

    def __init__(self, width: int = 320, height: int = 180):
        self.width = int(width)
        self.height = int(height)
        self._dirty = True
        self._fb = np.zeros((self.height, self.width, 3), dtype=np.uint8)
        self.reset()

    def reset(self, *, scenario: Optional[dict[str, Any]] = None) -> None:
        sc = scenario or {}
        self.app: str = str(sc.get("app", "terminal"))
        self.title: str = str(sc.get("title", "CommandAGI OS"))
        self.prompt_banner: str = str(sc.get("banner", ""))
        self.cursor_x: int = int(sc.get("cursor_x", self.width // 2))
        self.cursor_y: int = int(sc.get("cursor_y", self.height // 2))
        self.mouse_down: bool = False
        self.shift_held: bool = False
        self.caps_lock: bool = False
        self.virtual_time_ms: float = 0.0

        self.typed_text: str = ""
        self.submitted_lines: list[str] = []
        self.terminal_lines: list[str] = list(sc.get("initial_lines", ["user@cagi:~$ "]))
        self.current_input: str = ""
        self.files: dict[str, str] = dict(sc.get("files", {"README.txt": "Welcome to CommandAGI OS\n"}))
        self.calc_display: str = "0"
        self.calc_result: Optional[float] = None
        self.form_submitted: bool = False
        self.focused_field: Optional[str] = sc.get("focused_field")
        self.event_log: list[str] = []

        self.buttons: list[UIButton] = []
        for b in sc.get("buttons", []):
            self.buttons.append(
                UIButton(
                    id=str(b["id"]),
                    label=str(b["label"]),
                    rect=tuple(int(v) for v in b["rect"]),  # type: ignore[arg-type]
                    color=tuple(int(v) for v in b.get("color", (46, 125, 210))),  # type: ignore[arg-type]
                )
            )
        self.fields: list[UITextField] = []
        for f in sc.get("fields", []):
            self.fields.append(
                UITextField(
                    id=str(f["id"]),
                    label=str(f["label"]),
                    rect=tuple(int(v) for v in f["rect"]),  # type: ignore[arg-type]
                    value=str(f.get("value", "")),
                )
            )
        if self.fields and self.focused_field is None and sc.get("autofocus", False):
            self.focused_field = self.fields[0].id

        self._dirty = True

    def step_clock(self, dt_ms: float) -> None:
        self.virtual_time_ms += float(dt_ms)

    def _run_shell(self, cmd: str) -> str:
        c = cmd.strip()
        if not c:
            return ""
        # Handle simple stdout redirection: `echo hello > out.txt`
        redir_file = None
        if ">" in c:
            left, right = c.split(">", 1)
            c = left.strip()
            redir_file = right.strip().strip('"').strip("'")

        parts = c.split()
        op = parts[0] if parts else ""
        args = parts[1:]
        out = ""
        if op == "echo":
            out = " ".join(args).strip('"').strip("'")
        elif op == "ls":
            out = "  ".join(sorted(self.files.keys()))
        elif op == "pwd":
            out = "/home/user"
        elif op == "cat":
            out = self.files.get(args[0], f"cat: {args[0]}: No such file") if args else ""
        elif op == "touch":
            for fn in args:
                self.files.setdefault(fn, "")
        elif op == "rm":
            for fn in args:
                self.files.pop(fn, None)
        elif op == "clear":
            self.terminal_lines = []
            return ""
        elif op == "calc":
            res = _safe_eval_math(" ".join(args))
            out = str(res) if res is not None else "error"
            self.calc_result = res
            self.calc_display = out
        else:
            val = _safe_eval_math(c)
            if val is not None:
                out = f"{val:g}"
                self.calc_result = val
                self.calc_display = out
            else:
                out = f"{op}: command executed"

        if redir_file:
            self.files[redir_file] = out + ("\n" if out and not out.endswith("\n") else "")
            return ""
        return out

    def _handle_char(self, ch: str) -> None:
        self.typed_text += ch
        if self.focused_field:
            for f in self.fields:
                if f.id == self.focused_field:
                    f.value += ch
                    return
        self.current_input += ch
        if self.app == "calculator":
            self.calc_display = self.current_input or "0"

    def _handle_backspace(self) -> None:
        if self.focused_field:
            for f in self.fields:
                if f.id == self.focused_field:
                    f.value = f.value[:-1]
                    return
        self.current_input = self.current_input[:-1]
        if self.app == "calculator":
            self.calc_display = self.current_input or "0"

    def _handle_enter(self) -> None:
        line = self.current_input
        self.submitted_lines.append(line)
        self.typed_text += "\n"
        if self.app == "terminal":
            self.terminal_lines.append(f"user@cagi:~$ {line}")
            out = self._run_shell(line)
            if out:
                for ol in out.splitlines():
                    self.terminal_lines.append(ol)
            self.terminal_lines = self.terminal_lines[-10:]
            self.current_input = ""
        elif self.app == "calculator":
            res = _safe_eval_math(line)
            if res is not None:
                self.calc_result = res
                self.calc_display = f"{res:g}"
            self.current_input = ""
        elif self.app == "form":
            self.form_submitted = True
        else:
            self.terminal_lines.append(line)
            self.current_input = ""

    def _handle_click(self, x: int, y: int) -> None:
        for f in self.fields:
            x0, y0, x1, y1 = f.rect
            if x0 <= x <= x1 and y0 <= y <= y1:
                self.focused_field = f.id
                return
        for b in self.buttons:
            x0, y0, x1, y1 = b.rect
            if x0 <= x <= x1 and y0 <= y <= y1:
                b.clicked = True
                b.click_count += 1
                if b.id == "submit":
                    self.form_submitted = True
                elif b.id.startswith("calc_"):
                    tok = b.id[5:]
                    if tok == "eq":
                        self._handle_enter()
                    elif tok == "clr":
                        self.current_input = ""
                        self.calc_display = "0"
                        self.calc_result = None
                    else:
                        self._handle_char(tok)
                return

    def apply_event(self, event: PeripheralEvent) -> None:
        self._dirty = True
        if event.kind == "key_down":
            k = event.key
            self.event_log.append(f"down:{k}")
            if k in ("Shift_L", "Shift_R"):
                self.shift_held = True
            elif k == "CapsLock":
                self.caps_lock = not self.caps_lock
            elif k == "Return":
                self._handle_enter()
            elif k == "Backspace":
                self._handle_backspace()
            elif k == "Tab":
                if self.fields:
                    ids = [f.id for f in self.fields]
                    idx = (ids.index(self.focused_field) + 1) % len(ids) if self.focused_field in ids else 0
                    self.focused_field = ids[idx]
                else:
                    self._handle_char("\t")
            elif k == "space":
                self._handle_char(" ")
            elif len(k) == 1:
                if self.shift_held:
                    ch = _SHIFT_MAP.get(k, k.upper())
                elif self.caps_lock and k.isalpha():
                    ch = k.upper()
                else:
                    ch = k
                self._handle_char(ch)
        elif event.kind == "key_up":
            if event.key in ("Shift_L", "Shift_R"):
                self.shift_held = False
        elif event.kind == "mouse_move":
            self.cursor_x = max(0, min(self.width - 1, self.cursor_x + int(event.dx)))
            self.cursor_y = max(0, min(self.height - 1, self.cursor_y + int(event.dy)))
        elif event.kind == "mouse_down":
            self.mouse_down = True
            self.event_log.append(f"click:{event.button}@{self.cursor_x},{self.cursor_y}")
            if event.button == "left":
                self._handle_click(self.cursor_x, self.cursor_y)
        elif event.kind == "mouse_up":
            self.mouse_down = False

    def _render(self) -> np.ndarray:
        img = Image.new("RGB", (self.width, self.height), (18, 24, 34))
        d = ImageDraw.Draw(img)

        # Top desktop bar
        d.rectangle([0, 0, self.width - 1, 18], fill=(28, 36, 52))
        d.text((8, 4), f"{self.title}  [{self.app}]", fill=(215, 226, 245))
        d.text((self.width - 62, 4), f"{self.virtual_time_ms/1000:5.1f}s", fill=(140, 175, 220))

        if self.prompt_banner:
            d.rectangle([6, 22, self.width - 7, 38], fill=(35, 50, 74), outline=(72, 110, 165))
            d.text((12, 25), self.prompt_banner[:44], fill=(240, 245, 255))

        top_y = 44 if self.prompt_banner else 24

        if self.app == "terminal":
            d.rectangle([8, top_y, self.width - 9, self.height - 10], fill=(10, 14, 20), outline=(60, 74, 96))
            y = top_y + 6
            for line in self.terminal_lines[-7:]:
                d.text((14, y), line[:44], fill=(130, 235, 165))
                y += 14
            d.text((14, min(y, self.height - 26)), f"user@cagi:~$ {self.current_input}_", fill=(235, 245, 255))
        elif self.app == "editor":
            d.rectangle([8, top_y, self.width - 9, self.height - 10], fill=(246, 248, 252), outline=(90, 108, 134))
            text_all = self.typed_text + "|"
            y = top_y + 8
            for line in text_all.splitlines()[-8:]:
                d.text((14, y), line[:44], fill=(20, 26, 36))
                y += 14
        elif self.app == "calculator":
            d.rectangle([28, top_y, self.width - 29, top_y + 28], fill=(14, 20, 28), outline=(90, 130, 180))
            d.text((38, top_y + 9), f"= {self.calc_display}", fill=(120, 245, 170))

        # Render form text fields
        for f in self.fields:
            x0, y0, x1, y1 = f.rect
            focused = f.id == self.focused_field
            outline = (90, 185, 255) if focused else (95, 108, 128)
            d.text((x0, max(20, y0 - 12)), f.label, fill=(195, 208, 228))
            d.rectangle([x0, y0, x1, y1], fill=(245, 248, 252), outline=outline, width=2 if focused else 1)
            cursor_bar = "|" if focused else ""
            d.text((x0 + 6, y0 + 5), (f.value + cursor_bar)[:32], fill=(18, 24, 34))

        # Render clickable GUI buttons
        for b in self.buttons:
            x0, y0, x1, y1 = b.rect
            hovered = x0 <= self.cursor_x <= x1 and y0 <= self.cursor_y <= y1
            fill = (44, 175, 92) if b.clicked else (tuple(min(255, c + 30) for c in b.color) if hovered else b.color)
            d.rectangle([x0, y0, x1, y1], fill=fill, outline=(235, 242, 255), width=2 if hovered else 1)
            d.text((x0 + 8, (y0 + y1) // 2 - 5), b.label, fill=(255, 255, 255))

        # Render crisp white/black OS cursor arrow so robot camera sees exact pointer position
        cx, cy = self.cursor_x, self.cursor_y
        arrow = [(cx, cy), (cx, cy + 12), (cx + 4, cy + 9), (cx + 9, cy + 9)]
        d.polygon(arrow, fill=(255, 255, 255), outline=(0, 0, 0))

        self._fb = np.asarray(img, dtype=np.uint8)
        self._dirty = False
        return self._fb

    def framebuffer(self) -> np.ndarray:
        if self._dirty:
            return self._render()
        return self._fb

    def state(self) -> dict[str, Any]:
        return {
            "app": self.app,
            "typed_text": self.typed_text,
            "current_input": self.current_input,
            "submitted_lines": list(self.submitted_lines),
            "terminal_lines": list(self.terminal_lines),
            "files": dict(self.files),
            "cursor": (self.cursor_x, self.cursor_y),
            "buttons": {b.id: {"clicked": b.clicked, "count": b.click_count} for b in self.buttons},
            "fields": {f.id: f.value for f in self.fields},
            "form_submitted": self.form_submitted,
            "calc_display": self.calc_display,
            "calc_result": self.calc_result,
            "virtual_time_ms": self.virtual_time_ms,
        }


# ── ComputaCo Stepped Unkernel OS Backend ─────────────────────────────────────────


class ComputaCoSteppedBackend(ComputerBackend):
    """Wraps ComputaCo ``computerworld.BrowserComputer(stepped=True)`` (real Linux/Win/macOS kernel)."""

    def __init__(
        self,
        *,
        os_name: str = "linux",
        width: int = 320,
        height: int = 180,
        seed: int = 42,
        boot_timeout: float = 30.0,
    ):
        self.os_name = os_name
        self.width = int(width)
        self.height = int(height)
        self.seed = int(seed)
        self._boot_timeout = boot_timeout
        self._bc: Any = None
        self._last_fb = np.zeros((self.height, self.width, 3), dtype=np.uint8)
        self._cursor_x = width // 2
        self._cursor_y = height // 2
        self._virtual_ms = 0.0

    def _ensure_booted(self) -> None:
        if self._bc is not None:
            return
        try:
            from computerworld.browser import BrowserComputer  # type: ignore[import-not-found]
        except ImportError as exc:
            raise ImportError(
                "ComputaCoSteppedBackend requires `computerworld` installed "
                "(pip install -e <path-to-computaco-computerworld>/python)."
            ) from exc
        self._bc = BrowserComputer(os=self.os_name, stepped=True, seed=self.seed)
        self._bc.start(timeout=self._boot_timeout)

    def reset(self, *, scenario: Optional[dict[str, Any]] = None) -> None:
        self._ensure_booted()
        self._virtual_ms = 0.0
        self._cursor_x = self.width // 2
        self._cursor_y = self.height // 2

    def apply_event(self, event: PeripheralEvent) -> None:
        self._ensure_booted()
        if event.kind == "key_down":
            self._bc.press_key(event.key)
        elif event.kind == "mouse_move":
            self._cursor_x = max(0, min(self.width - 1, self._cursor_x + event.dx))
            self._cursor_y = max(0, min(self.height - 1, self._cursor_y + event.dy))
            self._bc.move_mouse(self._cursor_x, self._cursor_y)
        elif event.kind == "mouse_down":
            self._bc.click(self._cursor_x, self._cursor_y, button=event.button or "left")

    def step_clock(self, dt_ms: float) -> None:
        self._ensure_booted()
        self._bc.step(dt_ms=float(dt_ms))
        self._virtual_ms += float(dt_ms)

    def framebuffer(self) -> np.ndarray:
        self._ensure_booted()
        raw = self._bc.screenshot()
        if isinstance(raw, (bytes, bytearray)):
            import io
            img = Image.open(io.BytesIO(raw)).convert("RGB").resize((self.width, self.height))
            self._last_fb = np.asarray(img, dtype=np.uint8)
        elif isinstance(raw, np.ndarray):
            if raw.shape[:2] != (self.height, self.width):
                img = Image.fromarray(raw[..., :3].astype(np.uint8)).resize((self.width, self.height))
                self._last_fb = np.asarray(img, dtype=np.uint8)
            else:
                self._last_fb = raw[..., :3].astype(np.uint8)
        return self._last_fb

    def state(self) -> dict[str, Any]:
        return {
            "backend": "computaco_stepped",
            "os": self.os_name,
            "cursor": (self._cursor_x, self._cursor_y),
            "virtual_time_ms": self._virtual_ms,
        }

    def close(self) -> None:
        if self._bc is not None:
            try:
                self._bc.close()
            finally:
                self._bc = None


# ── CommandAGI SDK LocalComputer & Cloud Session Backends ─────────────────────────


class CommandAGILocalBackend(ComputerBackend):
    """Wraps zero-API-key ``commandagi.LocalComputer`` (talking to local ``desktop-vm-runtime``)."""

    def __init__(
        self,
        url: str = "http://127.0.0.1:8765",
        *,
        width: int = 320,
        height: int = 180,
        client: Any = None,
    ):
        self.url = url
        self.width = int(width)
        self.height = int(height)
        self._client = client
        self._cursor_x = width // 2
        self._cursor_y = height // 2
        self._last_fb = np.zeros((self.height, self.width, 3), dtype=np.uint8)

    def _ensure_client(self) -> Any:
        if self._client is None:
            from commandagi import LocalComputer  # type: ignore[attr-defined]
            self._client = LocalComputer(self.url)
        return self._client

    def reset(self, *, scenario: Optional[dict[str, Any]] = None) -> None:
        self._ensure_client()
        self._cursor_x = self.width // 2
        self._cursor_y = self.height // 2

    def apply_event(self, event: PeripheralEvent) -> None:
        c = self._ensure_client()
        if event.kind == "key_down":
            c.press_key(event.key)
        elif event.kind == "mouse_move":
            self._cursor_x = max(0, min(self.width - 1, self._cursor_x + event.dx))
            self._cursor_y = max(0, min(self.height - 1, self._cursor_y + event.dy))
            c.move_mouse(self._cursor_x, self._cursor_y)
        elif event.kind == "mouse_down":
            c.click(self._cursor_x, self._cursor_y, button=event.button or "left")

    def framebuffer(self) -> np.ndarray:
        c = self._ensure_client()
        arr = c.observe_array()
        if arr.shape[:2] != (self.height, self.width):
            img = Image.fromarray(arr[..., :3].astype(np.uint8)).resize((self.width, self.height))
            self._last_fb = np.asarray(img, dtype=np.uint8)
        else:
            self._last_fb = arr[..., :3].astype(np.uint8)
        return self._last_fb

    def state(self) -> dict[str, Any]:
        return {"backend": "commandagi_local", "url": self.url, "cursor": (self._cursor_x, self._cursor_y)}

    def close(self) -> None:
        if self._client is not None and hasattr(self._client, "close"):
            self._client.close()


class CommandAGICloudBackend(ComputerBackend):
    """Wraps a live CommandAGI SDK ``Session`` (``commandagi.CommandAGI().launch(...)``)."""

    def __init__(self, session: Any, *, width: int = 320, height: int = 180):
        self.session = session
        self.width = int(width)
        self.height = int(height)
        self._cursor_x = width // 2
        self._cursor_y = height // 2
        self._last_fb = np.zeros((self.height, self.width, 3), dtype=np.uint8)

    def reset(self, *, scenario: Optional[dict[str, Any]] = None) -> None:
        self._cursor_x = self.width // 2
        self._cursor_y = self.height // 2

    def apply_event(self, event: PeripheralEvent) -> None:
        if event.kind == "key_down":
            self.session.computer.key(key=event.key)
        elif event.kind == "mouse_move":
            self._cursor_x = max(0, min(self.width - 1, self._cursor_x + event.dx))
            self._cursor_y = max(0, min(self.height - 1, self._cursor_y + event.dy))
            self.session.computer.move(x=self._cursor_x, y=self._cursor_y)
        elif event.kind == "mouse_down":
            self.session.computer.click(x=self._cursor_x, y=self._cursor_y, button=event.button or "left")

    def framebuffer(self) -> np.ndarray:
        arr = self.session.observe_array()
        if arr.shape[:2] != (self.height, self.width):
            img = Image.fromarray(arr[..., :3].astype(np.uint8)).resize((self.width, self.height))
            self._last_fb = np.asarray(img, dtype=np.uint8)
        else:
            self._last_fb = arr[..., :3].astype(np.uint8)
        return self._last_fb

    def state(self) -> dict[str, Any]:
        return {"backend": "commandagi_cloud", "cursor": (self._cursor_x, self._cursor_y)}


def make_computer_backend(
    backend: str | ComputerBackend = "builtin",
    *,
    width: int = 320,
    height: int = 180,
    **kwargs: Any,
) -> ComputerBackend:
    """Factory for any supported computer backend."""
    if isinstance(backend, ComputerBackend):
        return backend
    name = backend.strip().lower()
    if name in ("builtin", "desktop", "local_builtin"):
        return BuiltInDesktopBackend(width=width, height=height)
    if name in ("computaco", "computerworld", "unkernel", "stepped_linux"):
        return ComputaCoSteppedBackend(width=width, height=height, **kwargs)
    if name in ("commandagi_local", "local_computer", "desktop_vm"):
        return CommandAGILocalBackend(width=width, height=height, **kwargs)
    if name in ("commandagi_cloud", "cloud"):
        return CommandAGICloudBackend(width=width, height=height, **kwargs)
    raise ValueError(
        f"Unknown computer backend {backend!r}; expected 'builtin', 'computaco', 'commandagi_local', or 'commandagi_cloud'."
    )
