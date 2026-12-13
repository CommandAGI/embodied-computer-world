"""End-to-end tests: physical robot typing & clicking, Gymnasium, CommandAGI SDK, LeRobot recording."""
from pathlib import Path

import gymnasium as gym
import numpy as np

import embodied_computer_world  # noqa: F401 — registers EmbodiedComputer-v0
from embodied_computer_world import (
    BuiltInDesktopBackend,
    CameraRealismConfig,
    CommandAGIEvalTaskAdapter,
    CommandAGILocalBackend,
    EmbodiedComputerEnv,
    OSWorldTaskAdapter,
    PeripheralEvent,
    PhysicalDemoController,
    export_commandagi_scene_tsx,
)


def test_gym_make_and_step_multiple_morphologies():
    for robot_id in ("unitree-g1", "franka-emika-panda", "universal-robots-ur5e", "wonik-allegro-hand-right", "commandagi-centaur-001"):
        env = gym.make(
            "EmbodiedComputer-v0",
            robot=robot_id,
            task="type_text",
            image_width=128,
            image_height=96,
            max_steps=10,
        )
        try:
            obs, info = env.reset(seed=7)
            assert obs["image"].shape == (96, 128, 3)
            assert obs["image"].dtype == np.uint8
            assert "screen_rgb" not in obs  # raw OS screen must NEVER leak into agent obs!
            assert "screen_rgb" in info
            assert info["robot_id"] == robot_id
            obs2, reward, terminated, truncated, info2 = env.step(env.action_space.sample())
            assert obs2["image"].shape == (96, 128, 3)
            assert isinstance(reward, float)
            assert isinstance(terminated, bool)
            assert isinstance(truncated, bool)
        finally:
            env.close()


def test_physical_robot_literally_types_text_and_solves_task():
    """A dexterous hand on the desk gantry physically presses 'h', 'i', and Enter on 3D keycaps!"""
    env = EmbodiedComputerEnv(
        robot="wonik-allegro-hand-right",
        task="type_text",
        task_kwargs={"target": "hi", "require_enter": True},
        action_mode="joint_position",
        render_images=False,
        max_steps=300,
    )
    try:
        env.reset(seed=42)
        ctrl = PhysicalDemoController(env)
        info = ctrl.type_string("hi", press_enter=True)
        assert info["peripherals"]["total_key_presses"] >= 3
        assert "hi\n" in info["computer_state"]["typed_text"]
        assert info["metrics"]["success"] is True
    finally:
        env.close()


def test_physical_robot_runs_shell_command_and_creates_file():
    env = EmbodiedComputerEnv(
        robot="wonik-allegro-hand-right",
        task="shell_command",
        task_kwargs={"command": "touch ok", "expected_file": "ok"},
        action_mode="ee_ik",
        render_images=False,
        max_steps=600,
    )
    try:
        env.reset(seed=1)
        ctrl = PhysicalDemoController(env)
        info = ctrl.type_string("touch ok", press_enter=True)
        assert "ok" in info["computer_state"]["files"]
        assert info["metrics"]["success"] is True
    finally:
        env.close()


def test_physical_robot_clicks_3d_mouse_button():
    env = EmbodiedComputerEnv(
        robot="wonik-allegro-hand-right",
        task="click_button",
        task_kwargs={"button_id": "ok", "label": "OK", "rect": (40, 60, 160, 120)},
        action_mode="joint_position",
        render_images=False,
        max_steps=200,
    )
    try:
        env.reset(seed=2)
        ctrl = PhysicalDemoController(env)
        info = ctrl.click_mouse_button("left")
        assert info["peripherals"]["total_mouse_clicks"] >= 1
        assert info["metrics"]["success"] is True
    finally:
        env.close()


def test_commandagi_lerobot_recording_wrapper_end_to_end(tmp_path: Path):
    """Directly wraps EmbodiedComputerEnv with commandagi.lerobot.RecordingWrapper and saves dataset."""
    from commandagi.lerobot import RecordingWrapper

    ds_dir = tmp_path / "lerobot_typing"
    base_env = EmbodiedComputerEnv(
        robot="wonik-allegro-hand-right",
        task="type_text",
        task_kwargs={"target": "a", "require_enter": False},
        image_width=96,
        image_height=72,
        render_images=True,
        max_steps=60,
    )
    env = RecordingWrapper(base_env, root=str(ds_dir), fps=20.0, task="Physically press key a")
    try:
        obs, _ = env.reset(seed=3)
        assert obs["image"].shape == (72, 96, 3)
        for _ in range(5):
            env.step(env.action_space.sample())
        saved = env.save()
        assert (saved / "meta" / "info.json").exists()
        assert (saved / "data" / "chunk-000" / "episode_000000.parquet").exists()
    finally:
        env.close()


def test_domain_randomization_and_camera_realism():
    env = EmbodiedComputerEnv(
        robot="franka-emika-panda",
        task="calculator",
        randomize=True,
        camera_realism=CameraRealismConfig(enabled=True, blur_radius=0.6, noise_std=6.0, glare_strength=0.22),
        image_width=128,
        image_height=96,
    )
    try:
        obs1, _ = env.reset(seed=10)
        obs2, _ = env.reset(seed=99)
        assert obs1["image"].shape == (96, 128, 3)
        assert not np.array_equal(obs1["image"], obs2["image"])
    finally:
        env.close()


def test_osworld_and_commandagi_eval_adapters_and_local_backend():
    osw = OSWorldTaskAdapter({"id": "osw-1", "instruction": "Create done.txt", "evaluator": {"expected_file": "done.txt"}})
    cagi = CommandAGIEvalTaskAdapter({"slug": "cagi-1", "prompt": "Type ok", "checks": {"typed_contains": "ok"}})

    b = BuiltInDesktopBackend()
    b.reset(scenario=osw.scenario())
    for ch in "touch done.txt":
        b.apply_event(PeripheralEvent("key_down", key=ch if ch != " " else "space"))
    b.apply_event(PeripheralEvent("key_down", key="Return"))
    r, done, _ = osw.evaluate(b, {})
    assert r == 1.0 and done

    b.reset(scenario=cagi.scenario())
    for ch in "ok":
        b.apply_event(PeripheralEvent("key_down", key=ch))
    r2, done2, _ = cagi.evaluate(b, {})
    assert r2 == 1.0 and done2

    # Mock CommandAGI LocalComputer client integration
    calls: list[tuple] = []

    class FakeLocalComputer:
        def press_key(self, key: str): calls.append(("key", key))
        def move_mouse(self, x: int, y: int): calls.append(("move", x, y))
        def click(self, x: int, y: int, button: str = "left"): calls.append(("click", x, y, button))
        def observe_array(self): return np.zeros((180, 320, 3), dtype=np.uint8)

    lb = CommandAGILocalBackend(client=FakeLocalComputer())
    lb.reset()
    lb.apply_event(PeripheralEvent("key_down", key="a"))
    lb.apply_event(PeripheralEvent("mouse_move", dx=10, dy=-5))
    lb.apply_event(PeripheralEvent("mouse_down", button="left"))
    assert lb.framebuffer().shape == (180, 320, 3)
    assert calls[0] == ("key", "a")
    assert calls[1][0] == "move"
    assert calls[2][0] == "click"


def test_commandagi_3d_tsx_export():
    tsx = export_commandagi_scene_tsx("unitree-g1")
    assert "<unit" in tsx
    assert "devices/unitree-g1/definition.tsx" in tsx
    assert '<slot' in tsx and 'name="scene"' in tsx
