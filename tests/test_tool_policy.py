"""Exercise both tool sequences through public physical robot commands."""

import pytest

from embodied_computer_world import EmbodiedComputerEnv
from embodied_computer_world.demo_policy import WorkplaceController


def test_franka_seats_screw_after_switch_release():
    with EmbodiedComputerEnv(
        robot="franka-research-3", env_preset="electronics_workbench", max_steps=1400, render_mode=None
    ) as env:
        if not env.real_body_robot:
            pytest.skip("Franka device unavailable")
        controller = WorkplaceController(env, *env.reset(seed=42))
        assert controller.info["grounding_ok"]
        lit = False
        for _, _, info in controller.press_switch():
            assert info["causality_report"]["ok"]
            state = info["domain_telemetry"]["mechanisms"]["electronics"]
            lit |= state["switchClosed"] and state["ledStates"][0]["lit"]
            assert state["screwDepthM"] == 0
        assert lit and not state["ledStates"][0]["lit"]

        contacts = 0
        unwind_depth = None
        for label, _, info in controller.turn_screw(seat=True):
            assert info["causality_report"]["ok"]
            state = info["domain_telemetry"]["mechanisms"]["electronics"]
            driver = info["hardware"]["phillips-screwdriver"]
            screw = info["hardware"]["m3-fastener"]
            if label in ("Clear workbench", "Approach driver", "Align jaws"):
                assert abs(screw["restZ"] - screw["pos"][2]) < 1e-6
            if label == "Turn driver" and state["screwEngaged"]:
                assert driver["normalForceN"] > 0
                contacts += 1
            if label == "Unwind wrist":
                if unwind_depth is None:
                    unwind_depth = screw["pos"][2]
                assert abs(screw["pos"][2] - unwind_depth) < 2e-6
            else:
                unwind_depth = None
        assert contacts > 10
        assert state["screwTurns"] >= 4 and state["fastenerSeated"]
        travel = screw["restZ"] - screw["pos"][2]
        assert 0.002 <= travel < 0.0022
        assert abs(travel - state["screwTurns"] * 0.0005) < 1e-6


def test_franka_lifts_and_rubs_eraser_after_drawing():
    with EmbodiedComputerEnv(
        robot="franka-research-3", env_preset="written_exam_hall", drafting_guide=True, render_mode=None
    ) as env:
        if not env.real_body_robot:
            pytest.skip("Franka device unavailable")
        controller = WorkplaceController(env, *env.reset(seed=42))
        assert controller.info["grounding_ok"]
        for _, _, info in controller.draw():
            assert info["domain_telemetry"]["mechanisms"]["exam"]["totalErasures"] == 0
        assert info["domain_telemetry"]["mechanisms"]["exam"]["inkPixelCount"] > 0

        lifted = False
        before = None
        for label, _, info in controller.erase():
            pad = info["hardware"]["rubber-eraser"]
            assert info["causality_report"]["ok"]
            state = info["domain_telemetry"]["mechanisms"]["exam"]
            if label == "Lift eraser" and pad["pos"][2] > pad["restZ"] + 0.01:
                lifted = True
                assert pad["normalForceN"] == 0
                assert state["totalErasures"] == 0
            if label == "Touch paper":
                before = state
        assert lifted and before is not None
        assert state["totalErasures"] > before["totalErasures"]
        assert state["eraserCrumbCount"] > before["eraserCrumbCount"]
        assert state["inkPixelCount"] < before["inkPixelCount"]
        assert state["inkCoverage"] < before["inkCoverage"]
