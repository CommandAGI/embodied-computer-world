"""Closed-loop transducer tests with device-backed robots and no state edits."""

import numpy as np
import pytest

from embodied_computer_world import EmbodiedComputerEnv
from embodied_computer_world.demo_policy import WorkplaceController


def controller(env):
    if not env.real_body_robot:
        pytest.skip("Requires local robot dynamics and geometry")
    return WorkplaceController(env, *env.reset(seed=42))


def test_g1_middle_c_displacement_velocity_and_pcm():
    with EmbodiedComputerEnv(
        robot="unitree-g1",
        env_preset="piano_conservatory",
        render_mode=None,
        audio_sample_rate=24000,
        record_video_audio_hz=24000,
    ) as env:
        c = controller(env)
        notes = []
        for _, obs, info in c.strike():
            assert info["causality_report"]["ok"]
            np.testing.assert_array_equal(obs["audio"], env.recorded_hi_audio[-1])
            notes.extend(e for e in info["acoustic_events"] if e["kind"] == "piano_note")
        assert any(
            e["midi"] == 60 and e["velocityMps"] >= 0.02 and e["displacementM"] >= 0.005 for e in notes
        )
        assert info["causality_report"]["linked"]["piano_note"] == len(notes)
        assert np.max(np.abs(env.recorded_hi_audio)) > 1e-5


def test_loaded_and_unloaded_pan():
    with EmbodiedComputerEnv(robot="franka-research-3", env_preset="wet_lab_clinic", render_mode=None) as env:
        c = controller(env)
        positions = []
        for _, _, info in c.weigh():
            assert info["causality_report"]["ok"]
            positions.append(info["hardware"]["lab-cal-weight"]["pos"])
        reading = info["domain_telemetry"]["mechanisms"]["lab"]
        assert reading["settled"] and abs(reading["readingMg"] - 50000) <= 50
        assert max(p[2] for p in positions) - positions[0][2] > 0.12
        assert positions[-1][1] - positions[0][1] > 0.2
        assert info["hardware"]["lab-balance-pan"]["normalForceN"] == pytest.approx(0.4905, abs=0.01)


def test_space_drag_and_release():
    with EmbodiedComputerEnv(
        robot="franka-research-3", env_preset="modern_office", render_mode=None, include_humans=True
    ) as env:
        c = controller(env)
        presses, releases = [], []
        held = dragged = False
        for _, obs, info in c.keyboard_mouse():
            assert info["causality_report"]["ok"]
            assert not obs["image"].any() and not obs["depth"].any()
            for event in info["peripheral_events"]:
                if event["type"] == "key_down":
                    presses.append(event["key"])
                if event["type"] == "key_up":
                    releases.append(event["key"])
                if event["type"] == "mouse_down":
                    held = True
                if event["type"] == "mouse_up":
                    held = False
                if held and event["type"] == "mouse_move":
                    dragged = True
        assert presses == releases == ["space"]
        assert dragged and not held
        assert info["causality_report"]["linked"]["key_down"] == 1


def test_benchmark_fixtures_are_reachable():
    from embodied_computer_world import WORKPLACE_PRESETS
    from embodied_computer_world.benchmarks import (
        BENCHMARK_SPLITS,
        UnifiedEmbodiedBenchmarkSuite,
    )

    splits = BENCHMARK_SPLITS
    held = set(splits["held_out_environments"])
    assert held | set(splits["train_environments"]) == set(WORKPLACE_PRESETS)
    suite = UnifiedEmbodiedBenchmarkSuite()
    for split in ("train", "held_out"):
        for task in splits[f"{split}_tasks"]:
            config = suite.sample_episode_config(split, task_id=task.task_id)
            assert config["env_preset"] in task.allowed_env_presets
            assert config["env_preset"] in WORKPLACE_PRESETS
            assert config["environment_held_out"] == (config["env_preset"] in held)


def test_narrow_franka_probes_type_without_adjacent_keys():
    with EmbodiedComputerEnv(robot="franka-research-3", render_mode=None) as probe:
        if not probe.real_body_robot:
            pytest.skip("Typing probes require the local FR3 device")
    with EmbodiedComputerEnv(
        robot="franka-research-3",
        env_preset="wet_lab_clinic",
        render_mode=None,
        include_humans=True,
        lab_station="lims",
        typing_probes=True,
    ) as env:
        c = controller(env)
        edges = []
        drag = False
        held = False
        for _, _, info in c.type_and_drag():
            for event in info["peripheral_events"]:
                if event["type"].startswith("key_"):
                    edges.append((event["type"], event["key"]))
                elif event["type"] == "mouse_down":
                    assert event["button"] == "left"
                    held = True
                elif event["type"] == "mouse_up":
                    held = False
                elif held and event["type"] == "mouse_move":
                    drag = True
            assert info["causality_report"]["ok"]
        assert edges == [("key_down", "h"), ("key_up", "h"), ("key_down", "i"), ("key_up", "i")]
        assert drag and not held
        assert info["causality_report"]["linked"] == {"key_down": 2, "mouse_down": 1}
