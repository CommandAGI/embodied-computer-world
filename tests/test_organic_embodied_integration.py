"""End-to-end offline integration tests for OrganicAgentRuntime, 74-muscle OpenSim
MassMuscleCoordinator, and SimEngine's MultiphysicsCoupler inside EmbodiedComputerEnv.

All tests run live on CommandAGI SimEngine + Rapier3D WASM (zero mocks, zero scripts,
zero network, zero MuJoCo).
"""

from __future__ import annotations

import math

import numpy as np
import pytest

from embodied_computer_world import EmbodiedComputerEnv


def test_social_coworking_organic_humans_live_runtime() -> None:
    """Boot real Unitree G1 in social_coworking with live autonomous organic humans."""
    env = EmbodiedComputerEnv(
        robot="unitree-g1",
        env_preset="social_coworking",
        include_humans=True,
        render_mode=None,
        seed=42,
    )
    try:
        obs, info = env.reset(seed=42)
        assert "organic_agents" in info
        assert info["humans_count"] == 3
        assert info["causality_report"]["ok"] is True

        zero_action = np.zeros(env.action_space.shape, dtype=np.float32)
        saw_utterance = False
        speech_rms_samples: list[float] = []
        silent_rms_samples: list[float] = []

        for step_idx in range(40):
            obs, _reward, _terminated, _truncated, info = env.step(zero_action)
            assert info["causality_report"]["ok"] is True
            assert info["causality_report"].get("unattributed", {}) == {}

            agents = info["organic_agents"]
            step_has_speech = any(len(a.get("active_utterances") or []) > 0 for a in agents.values())
            audio = obs["audio"]
            assert audio.shape == (2, env.audio_samples_per_step)
            assert np.all(np.isfinite(audio))
            rms = float(np.sqrt(np.mean(audio.astype(np.float64) ** 2)))

            if step_has_speech:
                saw_utterance = True
                speech_rms_samples.append(rms)
            elif step_idx >= 2 and not info.get("acoustic_events"):
                silent_rms_samples.append(rms)

        agents = info["organic_agents"]
        assert {"maya", "leo", "aisha"}.issubset(set(agents.keys()))

        for aid, agent in agents.items():
            # Hard anti-cheat invariant: zero hidden pelvis assist torque
            assert agent["pelvisAssist"] is False, f"{aid} violated pelvisAssist == False"

            # Autonomous intention, gaze, perception, and physiology telemetry
            assert isinstance(agent.get("intention"), dict) and agent["intention"].get("action")
            assert isinstance(agent.get("gaze"), dict) and len(agent["gaze"].get("eyePos", [])) == 3
            assert isinstance(agent.get("perception"), dict)
            assert isinstance(agent.get("physiology"), dict)
            assert math.isfinite(agent["physiology"]["metabolicPowerW"])
            assert agent["physiology"]["metabolicPowerW"] > 0.0

            # Live 74-muscle OpenSim MassMuscleCoordinator telemetry
            mm = agent.get("mass_muscles")
            assert isinstance(mm, dict), f"{aid} missing mass_muscles telemetry"
            assert mm["muscleCount"] == 74
            assert mm["solver"] == "neural"
            assert math.isfinite(mm["metabolicPowerW"]) and mm["metabolicPowerW"] > 0.0
            assert math.isfinite(mm["totalMetabolicPowerW"]) and mm["totalMetabolicPowerW"] > 0.0
            assert 0.0 <= mm["meanActivation"] <= 1.0
            assert 0.0 <= mm["maxActivation"] <= 1.0
            assert 0.0 <= mm["meanFatigue"] <= 1.0
            assert math.isfinite(mm["torqueNrmse"])
            regional = mm.get("regional") or {}
            assert len(regional) >= 10
            assert all(0.0 <= v <= 1.0 for v in regional.values())
            assert len(mm.get("top5Muscles") or []) == 5

            # Live NeDO garment cloth simulation
            cloth = agent.get("cloth") or {}
            assert cloth.get("enabled") is True
            assert cloth.get("stepCount", 0) > 0

        # Live spatialized human speech must occur organically and mix audibly into robot stereo mic
        assert saw_utterance is True, "Expected autonomous organic speech utterance within 40 steps"
        max_speech_audio_rms = max(speech_rms_samples)
        assert max_speech_audio_rms > 0.02, (
            f"Expected audible stereo speech in obs['audio'], got max RMS={max_speech_audio_rms:.6f}"
        )
        if silent_rms_samples:
            median_silent_rms = float(np.median(silent_rms_samples))
            assert max_speech_audio_rms > median_silent_rms * 3.0, (
                f"Expected speech RMS ({max_speech_audio_rms:.5f}) >> ambient floor ({median_silent_rms:.5f})"
            )
    finally:
        env.close()


def test_counterfactual_acoustic_orienting_in_live_env() -> None:
    """Emit a physical sound to Maya's left vs right and verify opposite-sign head yaw orienting."""
    # Maya stands at [0.64, 1.38, 0.0] facing -Y (yaw = -pi/2), so her left is +X and her right is -X.
    results: dict[str, dict[str, float]] = {}

    for side, sound_pos in (
        ("left", [1.84, 1.38, 1.15]),
        ("right", [-0.56, 1.38, 1.15]),
    ):
        env = EmbodiedComputerEnv(
            robot="unitree-g1",
            env_preset="social_coworking",
            include_humans=True,
            render_mode=None,
            seed=42,
        )
        try:
            env.reset(seed=42)
            zero_action = np.zeros(env.action_space.shape, dtype=np.float32)
            info = {}
            for tick in range(18):
                ext = (
                    {
                        "id": f"wrench-drop-{side}",
                        "pos": sound_pos,
                        "spl_db": 88.0,
                        "kind": "impact",
                        "freq_hz": 920.0,
                    }
                    if tick == 2
                    else None
                )
                _obs, _r, _term, _trunc, info = env.step(zero_action, external_sound=ext)
                assert info["causality_report"]["ok"] is True

            maya = info["organic_agents"]["maya"]
            results[side] = {
                "neck_turn": float(maya["joints"]["neck_turn"]),
                "head_yaw": float(maya["gaze"]["headYaw"]),
            }
        finally:
            env.close()

    # Purely from spatial ITD/ILD localization, left sound drives positive neck_turn and right drives negative
    assert results["left"]["neck_turn"] > 0.25, f"Expected left sound neck_turn > 0.25, got {results}"
    assert results["right"]["neck_turn"] < -0.25, f"Expected right sound neck_turn < -0.25, got {results}"
    assert results["left"]["head_yaw"] > 0.0 and results["right"]["head_yaw"] < 0.0
    assert results["left"]["neck_turn"] - results["right"]["neck_turn"] > 0.8


def test_multiphysics_coupler_live_in_env() -> None:
    """Enable volumetric soft-tissue pad + thermal-friction contact live inside SimEngine."""
    mp_cfg = {
        "maxIterations": 4,
        "softTissues": [
            {
                "id": "desk-wrist-pad",
                "parentBodyId": "desk",
                "material": "silicone_elastomer",
                "dimensions": [0.18, 0.10, 0.024],
                "grid": [2, 2, 2],
                "offsetLocal": [0.245, -0.05, 0.030],
                "anchorFace": "bottom",
                "substeps": 12,
                "thermalNodeId": "pad-thermal",
            }
        ],
        "thermalNodes": [
            {"id": "pad-thermal", "capacitanceJPerK": 18.0, "ambientConductanceWPerK": 0.4},
        ],
        "thermalFrictionCouplings": [
            {
                "id": "mouse-pad-tf",
                "bodyId": "mouse",
                "counterBodyId": "mousepad",
                "thermalNodeId": "mouse-thermal",
                "mu0": 0.32,
                "tempModel": "thermal_softening",
            }
        ],
    }

    env = EmbodiedComputerEnv(
        robot="unitree-g1",
        env_preset="modern_office",
        include_humans=False,
        render_mode=None,
        seed=42,
        multiphysics_config=mp_cfg,
    )
    try:
        _obs, info = env.reset(seed=42)
        assert "organic_agents" not in info
        assert "multiphysics" in info
        assert info["causality_report"]["ok"] is True

        zero_action = np.zeros(env.action_space.shape, dtype=np.float32)
        for _ in range(20):
            _obs, _r, _term, _trunc, info = env.step(zero_action)
            assert info["causality_report"]["ok"] is True
            assert info["causality_report"].get("unattributed", {}) == {}

        mp = info["multiphysics"]
        audit = mp["audit"]
        assert audit["stepCount"] > 0
        assert audit["passivityViolations"] == 0
        assert math.isfinite(audit["elasticEnergyJ"]) and audit["elasticEnergyJ"] >= 0.0

        pad = mp["softTissues"]["desk-wrist-pad"]
        assert pad["nVerts"] == 27
        assert pad["nTets"] == 48
        assert math.isfinite(pad["elasticEnergyJ"]) and pad["elasticEnergyJ"] >= 0.0
        assert math.isfinite(pad["kineticEnergyJ"]) and pad["kineticEnergyJ"] >= 0.0

        tf = mp["thermalFriction"]["mouse-pad-tf"]
        assert math.isfinite(tf["temperatureK"]) and tf["temperatureK"] > 250.0
        assert math.isfinite(tf["muLive"]) and tf["muLive"] > 0.0
    finally:
        env.close()
