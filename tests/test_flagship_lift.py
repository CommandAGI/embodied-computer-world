"""Contact-only carriage motion in the indexed warehouse archive."""
import pytest

from worldsim import WorldSimEnv, FLAGSHIP_PRESETS


def test_warehouse_controls_lift_without_attaching_the_crate():
    assert "warehouse" in FLAGSHIP_PRESETS
    env = WorldSimEnv(robot="unitree-g1", env_preset="warehouse", include_humans=False,
                      render_mode=None, seed=872)
    try:
        _, info = env.reset(seed=872)
        if not info.get("domain_telemetry", {}).get("lift"):
            pytest.skip("Local CommandAGI generic-forklift device unavailable")
        initial = info["domain_telemetry"]["lift"]["load_z_m"]
        with pytest.raises(ValueError):
            env.step_lift(1.51)
        with pytest.raises(ValueError):
            env.step_lift(float("nan"))
        for goal in [.36, 0]:
            for _ in range(25):
                _, _, _, _, info = env.step_lift(goal)
                assert info["causality_report"]["ok"]
                assert not info["causality_report"]["unattributed"]
            lift = info["domain_telemetry"]["lift"]
            assert lift["load_mass_kg"] == pytest.approx(38, abs=.1)
            assert lift["target_m"] == pytest.approx(goal, abs=.01)
            assert lift["load_z_m"] == pytest.approx(initial + goal, abs=.03)
    finally:
        env.close()
