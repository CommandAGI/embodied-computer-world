"""Universal computer-use task interface & benchmark task suite.

Every task — whether built-in, OSWorld-style, CommandAGI eval, or user-defined — plugs into
the exact same physical 3D robot-at-a-computer environment via :class:`ComputerTask`.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Callable, Optional

from .computer_backend import ComputerBackend


class ComputerTask(ABC):
    """Protocol for any task wrapped through :class:`EmbodiedComputerEnv`."""

    name: str = "task"
    instruction: str = ""

    def scenario(self) -> dict[str, Any]:
        """Initial desktop/OS scenario dictionary passed to ``backend.reset(scenario=...)``."""
        return {"app": "terminal", "banner": self.instruction}

    def on_reset(self, backend: ComputerBackend) -> None:
        """Optional hook called right after ``backend.reset()``."""

    @abstractmethod
    def evaluate(self, backend: ComputerBackend, info: dict[str, Any]) -> tuple[float, bool, dict[str, Any]]:
        """Evaluate current OS state. Returns ``(reward, terminated, metrics)``."""


class TypeTextTask(ComputerTask):
    """Robot must physically type ``target`` on the 3D keyboard (optionally followed by Enter)."""

    def __init__(self, target: str = "hi", *, require_enter: bool = True, app: str = "editor"):
        self.name = "type_text"
        self.target = target
        self.require_enter = require_enter
        self.app = app
        suffix = " and press Enter" if require_enter else ""
        self.instruction = f'Type "{target}"{suffix}'

    def scenario(self) -> dict[str, Any]:
        return {"app": self.app, "title": "Editor", "banner": self.instruction}

    def evaluate(self, backend: ComputerBackend, info: dict[str, Any]) -> tuple[float, bool, dict[str, Any]]:
        st = backend.state()
        typed = st.get("typed_text", "")
        expected = self.target + ("\n" if self.require_enter else "")
        # Exact prefix match shaping + completion bonus
        matched = 0
        for a, b in zip(typed, expected):
            if a == b:
                matched += 1
            else:
                break
        progress = matched / max(1, len(expected))
        done = expected in typed or (not self.require_enter and self.target in typed)
        reward = 1.0 if done else 0.1 * progress
        return reward, done, {"typed": typed, "target": expected, "progress": progress, "success": done}


class ClickButtonTask(ComputerTask):
    """Robot must physically slide the 3D mouse to a target GUI button and physically press LMB."""

    def __init__(
        self,
        button_id: str = "confirm",
        label: str = "CONFIRM",
        rect: tuple[int, int, int, int] = (180, 75, 275, 112),
    ):
        self.name = "click_button"
        self.button_id = button_id
        self.label = label
        self.rect = rect
        self.instruction = f'Move mouse and click "{label}"'

    def scenario(self) -> dict[str, Any]:
        return {
            "app": "desktop",
            "title": "Desktop",
            "banner": self.instruction,
            "cursor_x": 90,
            "cursor_y": 95,
            "buttons": [
                {"id": self.button_id, "label": self.label, "rect": self.rect, "color": (42, 128, 214)},
                {"id": "cancel", "label": "CANCEL", "rect": (20, 125, 100, 155), "color": (120, 62, 62)},
            ],
        }

    def evaluate(self, backend: ComputerBackend, info: dict[str, Any]) -> tuple[float, bool, dict[str, Any]]:
        st = backend.state()
        btns = st.get("buttons", {})
        clicked = bool((btns.get(self.button_id) or {}).get("clicked", False))
        cx, cy = st.get("cursor", (0, 0))
        bx = (self.rect[0] + self.rect[2]) / 2.0
        by = (self.rect[1] + self.rect[3]) / 2.0
        dist = ((cx - bx) ** 2 + (cy - by) ** 2) ** 0.5
        shaping = max(0.0, 1.0 - dist / 250.0) * 0.15
        reward = 1.0 if clicked else shaping
        return reward, clicked, {"clicked": clicked, "cursor_dist_px": round(dist, 2), "success": clicked}


class ShellCommandTask(ComputerTask):
    """Robot must type a shell command into the terminal and press Enter to achieve a filesystem goal."""

    def __init__(
        self,
        command: str = "touch ok",
        *,
        expected_file: str = "ok",
        expected_content: Optional[str] = None,
    ):
        self.name = "shell_command"
        self.command = command
        self.expected_file = expected_file
        self.expected_content = expected_content
        self.instruction = f"Run `{command}` in terminal"

    def scenario(self) -> dict[str, Any]:
        return {"app": "terminal", "title": "Terminal", "banner": self.instruction}

    def evaluate(self, backend: ComputerBackend, info: dict[str, Any]) -> tuple[float, bool, dict[str, Any]]:
        st = backend.state()
        files = st.get("files", {})
        exists = self.expected_file in files
        ok = exists and (self.expected_content is None or self.expected_content in files.get(self.expected_file, ""))
        return (1.0 if ok else 0.0), ok, {"file_exists": exists, "files": sorted(files.keys()), "success": ok}


class FormFillTask(ComputerTask):
    """Robot must click/focus a form field, physically type a value, and click Submit (or press Enter)."""

    def __init__(self, expected_value: str = "42", field_label: str = "Code"):
        self.name = "form_fill"
        self.expected_value = expected_value
        self.field_label = field_label
        self.instruction = f'Enter "{expected_value}" in {field_label} and Submit'

    def scenario(self) -> dict[str, Any]:
        return {
            "app": "form",
            "title": "Form",
            "banner": self.instruction,
            "autofocus": True,
            "fields": [{"id": "answer", "label": self.field_label, "rect": (40, 68, 220, 94)}],
            "buttons": [{"id": "submit", "label": "SUBMIT", "rect": (110, 114, 210, 146), "color": (38, 146, 98)}],
        }

    def evaluate(self, backend: ComputerBackend, info: dict[str, Any]) -> tuple[float, bool, dict[str, Any]]:
        st = backend.state()
        val = (st.get("fields") or {}).get("answer", "")
        submitted = bool(st.get("form_submitted", False))
        done = submitted and val.strip() == self.expected_value
        return (1.0 if done else 0.0), done, {"field_value": val, "submitted": submitted, "success": done}


class CalculatorTask(ComputerTask):
    """Robot must type or click an arithmetic expression on the desktop calculator to obtain ``expected``."""

    def __init__(self, expression: str = "6+7", expected: float = 13.0):
        self.name = "calculator"
        self.expression = expression
        self.expected = float(expected)
        self.instruction = f"Compute {expression} on calculator"

    def scenario(self) -> dict[str, Any]:
        return {
            "app": "calculator",
            "title": "Calculator",
            "banner": self.instruction,
            "buttons": [
                {"id": "calc_eq", "label": "=", "rect": (220, 95, 275, 130), "color": (214, 118, 36)},
                {"id": "calc_clr", "label": "C", "rect": (45, 95, 100, 130), "color": (125, 62, 62)},
            ],
        }

    def evaluate(self, backend: ComputerBackend, info: dict[str, Any]) -> tuple[float, bool, dict[str, Any]]:
        st = backend.state()
        res = st.get("calc_result")
        done = res is not None and abs(float(res) - self.expected) < 1e-4
        return (1.0 if done else 0.0), done, {"calc_result": res, "expected": self.expected, "success": done}


class MultiStepDesktopTask(ComputerTask):
    """Robot must type text AND click a confirmation button — combines physical keyboard + physical mouse."""

    def __init__(self, target: str = "go", button_id: str = "run"):
        self.name = "multi_step_desktop"
        self.target = target
        self.button_id = button_id
        self.instruction = f'Type "{target}" then click RUN'

    def scenario(self) -> dict[str, Any]:
        return {
            "app": "form",
            "title": "Command Runner",
            "banner": self.instruction,
            "autofocus": True,
            "cursor_x": 95,
            "cursor_y": 130,
            "fields": [{"id": "cmd", "label": "Command", "rect": (40, 68, 220, 94)}],
            "buttons": [{"id": self.button_id, "label": "RUN", "rect": (180, 114, 270, 146), "color": (42, 132, 214)}],
        }

    def evaluate(self, backend: ComputerBackend, info: dict[str, Any]) -> tuple[float, bool, dict[str, Any]]:
        st = backend.state()
        val = (st.get("fields") or {}).get("cmd", "")
        clicked = bool(((st.get("buttons") or {}).get(self.button_id) or {}).get("clicked", False))
        typed_ok = self.target in val
        done = typed_ok and clicked
        reward = 1.0 if done else (0.4 if typed_ok else 0.0)
        return reward, done, {"typed_ok": typed_ok, "clicked": clicked, "success": done}


class CallableTask(ComputerTask):
    """Wrap any user-supplied Python evaluation function ``(backend, info) -> (reward, done, metrics)``."""

    def __init__(
        self,
        instruction: str,
        evaluator: Callable[[ComputerBackend, dict[str, Any]], tuple[float, bool, dict[str, Any]]],
        *,
        name: str = "custom",
        scenario_dict: Optional[dict[str, Any]] = None,
    ):
        self.name = name
        self.instruction = instruction
        self._evaluator = evaluator
        self._scenario = scenario_dict or {"app": "terminal", "banner": instruction}

    def scenario(self) -> dict[str, Any]:
        return dict(self._scenario)

    def evaluate(self, backend: ComputerBackend, info: dict[str, Any]) -> tuple[float, bool, dict[str, Any]]:
        return self._evaluator(backend, info)


class OSWorldTaskAdapter(ComputerTask):
    """Wraps an OSWorld-format task JSON dictionary (``{id, instruction, config, evaluator}``)."""

    def __init__(self, spec: dict[str, Any], *, eval_fn: Optional[Callable[[ComputerBackend, dict[str, Any]], float]] = None):
        self.spec = dict(spec)
        self.name = str(spec.get("id", "osworld_task"))
        self.instruction = str(spec.get("instruction", ""))
        self._eval_fn = eval_fn

    def scenario(self) -> dict[str, Any]:
        return {"app": "terminal", "title": "OSWorld", "banner": self.instruction}

    def evaluate(self, backend: ComputerBackend, info: dict[str, Any]) -> tuple[float, bool, dict[str, Any]]:
        if self._eval_fn is not None:
            score = float(self._eval_fn(backend, self.spec))
            return score, score >= 1.0, {"score": score, "osworld_id": self.name, "success": score >= 1.0}
        # Default fallback evaluator over expected substring / file check from OSWorld evaluator dict
        ev = self.spec.get("evaluator") or {}
        expected_text = ev.get("expected_text")
        expected_file = ev.get("expected_file")
        st = backend.state()
        ok = False
        if expected_file:
            ok = expected_file in (st.get("files") or {})
        elif expected_text:
            ok = expected_text in st.get("typed_text", "")
        return (1.0 if ok else 0.0), ok, {"osworld_id": self.name, "success": ok}


class CommandAGIEvalTaskAdapter(ComputerTask):
    """Wraps a CommandAGI SDK eval/benchmark spec so it runs via physical robot embodiment."""

    def __init__(self, eval_spec: dict[str, Any]):
        self.eval_spec = dict(eval_spec)
        self.name = str(eval_spec.get("slug") or eval_spec.get("id") or "commandagi_eval")
        self.instruction = str(eval_spec.get("prompt") or eval_spec.get("instruction") or self.name)

    def scenario(self) -> dict[str, Any]:
        return {
            "app": str(self.eval_spec.get("app", "terminal")),
            "title": f"CommandAGI Eval: {self.name}",
            "banner": self.instruction,
            "files": dict(self.eval_spec.get("files", {})),
        }

    def evaluate(self, backend: ComputerBackend, info: dict[str, Any]) -> tuple[float, bool, dict[str, Any]]:
        st = backend.state()
        checks = self.eval_spec.get("checks") or {}
        if "file_exists" in checks:
            ok = checks["file_exists"] in (st.get("files") or {})
            return (1.0 if ok else 0.0), ok, {"eval": self.name, "success": ok}
        if "typed_contains" in checks:
            ok = checks["typed_contains"] in st.get("typed_text", "")
            return (1.0 if ok else 0.0), ok, {"eval": self.name, "success": ok}
        return 0.0, False, {"eval": self.name, "success": False}


BUILTIN_TASKS: dict[str, Callable[..., ComputerTask]] = {
    "type_text": TypeTextTask,
    "click_button": ClickButtonTask,
    "shell_command": ShellCommandTask,
    "form_fill": FormFillTask,
    "calculator": CalculatorTask,
    "multi_step_desktop": MultiStepDesktopTask,
}


def make_task(task: str | ComputerTask = "type_text", **kwargs: Any) -> ComputerTask:
    if isinstance(task, ComputerTask):
        return task
    key = task.strip().lower()
    if key not in BUILTIN_TASKS:
        raise ValueError(f"Unknown task {task!r}; built-in tasks: {', '.join(sorted(BUILTIN_TASKS))}")
    return BUILTIN_TASKS[key](**kwargs)
