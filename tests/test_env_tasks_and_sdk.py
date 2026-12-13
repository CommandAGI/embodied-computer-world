"""Tests for task wrappers, OS backends, .3d.tsx export, CLI, and CommandAGI SDK LeRobot recording."""

from __future__ import annotations

import tempfile
from pathlib import Path

import numpy as np
import pytest

from embodied_computer_world import (
    BuiltInDesktopBackend,
    CalculatorTask,
    CallableTask,
    ClickButtonTask,
    CommandAGIEvalTaskAdapter,
    EmbodiedComputerEnv,
    FormFillTask,
    MultiStepDesktopTask,
    OSWorldTaskAdapter,
    PeripheralEvent,
    ShellCommandTask,
    TypeTextTask,
    export_workstation_tsx,
)
from embodied_computer_world.cli import main as cli_main


def test_builtin_desktop_backend_and_task_suite() -> None:
    """Verify BuiltInDesktopBackend responds faithfully to physical key & mouse events across all tasks."""
    backend = BuiltInDesktopBackend()

    # 1. TypeTextTask
    t_type = TypeTextTask("hello", require_enter=True)
    backend.reset(scenario=t_type.scenario())
    for ch in "hello":
        backend.apply_event(PeripheralEvent(kind="key_down", key=ch))
    backend.apply_event(PeripheralEvent(kind="key_down", key="Return"))
    rew, done, _ = t_type.evaluate(backend, {})
    assert done and rew == 1.0

    # 2. ShellCommandTask
    t_shell = ShellCommandTask("touch done.txt", expected_file="done.txt")
    backend.reset(scenario=t_shell.scenario())
    for ch in "touch done.txt":
        backend.apply_event(PeripheralEvent(kind="key_down", key="space" if ch == " " else ch))
    backend.apply_event(PeripheralEvent(kind="key_down", key="Return"))
    rew, done, _ = t_shell.evaluate(backend, {})
    assert done and rew == 1.0

    # 3. ClickButtonTask
    t_click = ClickButtonTask(button_id="confirm")
    backend.reset(scenario=t_click.scenario())
    btn = next(b for b in backend.buttons if b.id == "confirm")
    cx = (btn.rect[0] + btn.rect[2]) // 2
    cy = (btn.rect[1] + btn.rect[3]) // 2
    backend.apply_event(PeripheralEvent(kind="mouse_move", dx=cx - backend.cursor_x, dy=cy - backend.cursor_y))
    backend.apply_event(PeripheralEvent(kind="mouse_down", button="left"))
    backend.apply_event(PeripheralEvent(kind="mouse_up", button="left"))
    rew, done, _ = t_click.evaluate(backend, {})
    assert done and rew == 1.0

    # 4. CalculatorTask
    t_calc = CalculatorTask("7*6", expected=42.0)
    backend.reset(scenario=t_calc.scenario())
    for ch in "7*6":
        if ch == "*":
            backend.apply_event(PeripheralEvent(kind="key_down", key="Shift_L"))
            backend.apply_event(PeripheralEvent(kind="key_down", key="8"))
            backend.apply_event(PeripheralEvent(kind="key_up", key="Shift_L"))
        else:
            backend.apply_event(PeripheralEvent(kind="key_down", key=ch))
    backend.apply_event(PeripheralEvent(kind="key_down", key="Return"))
    rew, done, _ = t_calc.evaluate(backend, {})
    assert done and rew == 1.0

    # 5. FormFillTask & adapters
    t_form = FormFillTask("ada", field_label="Name")
    backend.reset(scenario=t_form.scenario())
    for ch in "ada":
        backend.apply_event(PeripheralEvent(kind="key_down", key=ch))
    backend.apply_event(PeripheralEvent(kind="key_down", key="Return"))
    rew, done, _ = t_form.evaluate(backend, {})
    assert done and rew == 1.0

    t_custom = CallableTask("check", lambda b, info: (1.0, True, {}), name="custom")
    assert t_custom.evaluate(backend, {})[1] is True

    t_osw = OSWorldTaskAdapter({"id": "osw-1", "instruction": "test"}, eval_fn=lambda b, info: 1.0)
    assert t_osw.evaluate(backend, {})[1] is True

    t_cagi = CommandAGIEvalTaskAdapter({"id": "eval-1", "instruction": "test", "checks": {"typed_contains": "ada"}})
    assert t_cagi.evaluate(backend, {})[1] is True

    t_multi = MultiStepDesktopTask(target="go", button_id="run")
    backend.reset(scenario=t_multi.scenario())
    for ch in "go":
        backend.apply_event(PeripheralEvent(kind="key_down", key=ch))
    btn = next(b for b in backend.buttons if b.id == "run")
    cx, cy = (btn.rect[0] + btn.rect[2]) // 2, (btn.rect[1] + btn.rect[3]) // 2
    backend.apply_event(PeripheralEvent(kind="mouse_move", dx=cx - backend.cursor_x, dy=cy - backend.cursor_y))
    backend.apply_event(PeripheralEvent(kind="mouse_down", button="left"))
    backend.apply_event(PeripheralEvent(kind="mouse_up", button="left"))
    assert t_multi.evaluate(backend, {})[1] is True


def test_commandagi_3d_tsx_export_and_cli() -> None:
    tsx = export_workstation_tsx("unitree-g1")
    assert "Unitree G1" in tsx
    assert "granular" in tsx
    assert "dust" in tsx

    assert cli_main(["robots", "--category", "humanoid", "--limit", "5"]) == 0
    assert cli_main(["info", "--robot", "unitree-g1"]) == 0


def test_commandagi_sdk_lerobot_recording_wrapper() -> None:
    """Verify compatibility with CommandAGI Python SDK `commandagi.lerobot.RecordingWrapper`."""
    lerobot = pytest.importorskip("commandagi.lerobot")
    RecordingWrapper = lerobot.RecordingWrapper

    env = EmbodiedComputerEnv(robot="unitree-g1", render_width=96, render_height=72, max_steps=4)
    with tempfile.TemporaryDirectory() as tmp:
        wrapped = RecordingWrapper(
            env,
            root=tmp,
            task="Type hello on dusty mechanical keyboard",
            fps=20,
        )
        try:
            obs, _ = wrapped.reset(seed=11)
            assert obs["image"].shape == (72, 96, 3)
            for _ in range(4):
                obs, rew, term, trunc, info = wrapped.step(np.zeros(env.n_joints, dtype=np.float32))
                assert info["engine"] == "commandagi-sim-engine"
            wrapped.save()
        finally:
            wrapped.close()
        parquet_files = list(Path(tmp).rglob("*.parquet"))
        assert len(parquet_files) >= 1, "RecordingWrapper must save LeRobot parquet episode data"
