"""Control an actual human while the robot remains under normal Gym control."""
import numpy as np
import pytest

from worldsim import WorldSimEnv


def test_live_programs_are_local_and_resettable():
    with WorldSimEnv(robot="unitree-g1", env_preset="social_coworking",
                     include_humans=True, render_mode=None) as env:
        _, initial = env.reset(seed=872)
        if not initial.get("organic_agents", {}).get("maya", {}).get("tissue"):
            pytest.skip("Local CommandAGI human device asset unavailable")
        for mix in [{"reach": -1}, {"rest": .7, "speak": .4}, {"skip": .1}, {"yield": np.nan}]:
            with pytest.raises(ValueError):
                env.program_human("maya", mix=mix)
        with pytest.raises(ValueError):
            env.set_human_task("maya", "reach", position_m=[1, np.nan, 1])
        with pytest.raises(RuntimeError, match="outside the floor"):
            env.set_human_task("maya", "approach_station", position_m=[100, 0, 1])
        with pytest.raises(RuntimeError, match="Unknown live human"):
            env.program_human("unlisted")
        settings = env.program_human("maya", strength=.7, mix={"reach": .8, "rest": .2})
        assert settings["mix"] == {"reach": .8, "rest": .2, "yield": 0, "speak": 0}
        goal = env.set_human_task("maya", "reach", position_m=[.71, .90, 1.19])
        assert goal["status"] == "active"
        action = np.zeros(env.action_space.shape)
        # A salient sound can briefly interrupt a reach. Give Maya time to
        # orient to the cue and return to the outstanding task.
        for _ in range(45):
            _, _, _, _, info = env.step(action)
            assert info["causality_report"]["ok"]
            m = info["organic_agents"]["maya"]
            if m["intention"]["action"] == "reach" and m["movement"]["gesture"]:
                break
        agents = info["organic_agents"]
        maya = agents["maya"]
        assert maya["movement"]["motorGates"] == settings["mix"]
        assert maya["motorProgram"]["strength"] == .7
        assert agents["leo"]["motorProgram"]["mix"] is None
        assert maya["goals"][0]["id"] == goal["id"]
        assert maya["intention"]["action"] == "reach"
        assert maya["movement"]["gesture"] in ("l", "r")
        assert maya["measuredJoints"].keys() == maya["measuredJointSpeeds"].keys()
        assert np.isfinite(list(maya["measuredJoints"].values())).all()
        tissue = maya["tissue"]
        feet = tissue["plantar"]
        assert feet["leftN"] + feet["rightN"] == pytest.approx(tissue["supportN"], rel=.01)
        assert abs(feet["centerOfPressureM"][2]) < .03
        assert tissue["massKg"] > 30
        assert env.set_human_task("maya", "clear") is None
        assert env.program_human("maya", strength=0)["strength"] == 0
        _, again = env.reset(seed=872)
        assert again["organic_agents"]["maya"]["motorProgram"] == initial["organic_agents"]["maya"]["motorProgram"]
