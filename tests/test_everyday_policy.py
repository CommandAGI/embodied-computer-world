"""Regression test of a continuous floating-base G1 manipulation sequence."""

import math

import pytest

from embodied_computer_world import EmbodiedComputerEnv
from embodied_computer_world.demo_policy import WorkplaceController


def test_g1_cabinet_and_bistable_switch():
    with EmbodiedComputerEnv(robot="unitree-g1", env_preset="everyday_manipulation", render_mode=None) as env:
        if not env.real_body_robot:
            pytest.skip("G1 device unavailable")
        controller = WorkplaceController(env, *env.reset(seed=42))
        assert controller.info["grounding_ok"]
        start_y = controller.initial["cabinet-drawer"]["pos"][1]
        door_peak = drawer_peak = clicks = 0
        switched = False
        for phase, _, info in controller.cabinet():
            assert info["causality_report"]["ok"]
            hardware = info["hardware"]
            state = info["domain_telemetry"]["mechanisms"]["everyday"]
            # Cross-check the measured joint travel against independent body poses.
            _, _, z, w = hardware["cabinet-door"]["quat"]
            angle = abs(2 * math.atan2(z, w))
            extension = start_y - hardware["cabinet-drawer"]["pos"][1]
            assert state["doorAngleRad"] == pytest.approx(angle, abs=0.002)
            assert state["drawerExtensionM"] == pytest.approx(extension, abs=0.002)
            door_peak = max(door_peak, angle)
            drawer_peak = max(drawer_peak, extension)
            clicks += sum(e["kind"] == "switch_click" for e in info["acoustic_events"])
            lamp = state["lightSwitch"]
            if not switched and not lamp["switchOn"]:
                assert phase == "Flip light switch"
                assert door_peak > 0.15
                switched = True
            if switched:
                assert lamp["luminaireCurrentA"] < 1e-6
                assert lamp["roomLightIntensity"] == 0
            else:
                assert lamp["luminairePowerW"] > 23
                assert lamp["roomLightIntensity"] == 1
        assert switched and clicks == 1
        assert info["causality_report"]["linked"]["wall_light_switch"] == 1
        assert drawer_peak > 0.10
        assert state["toggleAngleRad"] < -0.3  # Still latched after the hand leaves.
