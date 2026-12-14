"""Offline & live physics verification for Zero-Shot Cross-Embodiment Native GLB Transfer.

Verifies:
  1. Pure-NumPy loading & inference of `benchmarks/results/cross_embodiment_policy.npz`
     (ZERO PyTorch dependency at inference/test time).
  2. Strict zero-shot execution (`typing_probes=False`, real joint-space actuation through
     Rapier3D physics) across multiple held-out native GLB URDF robot families (5-DoF compact,
     6-DoF bare flange, 29-DoF dual-arm) with `causality_ok == True`, `linked > 0`,
     `unattributed == 0`, beating the 0/27 baseline decisively.
  3. Adversarial hover/no-contact anti-cheat test confirming ZERO false positives
     (`keys == []`, `linked == {}`, `causality_ok == True`).
  4. Integrity & completeness of `benchmarks/results/cross_embodiment_native.json` across
     all 9 held-out native GLB robots x 3 seeds (`[88, 101, 202]`, 27 rollouts), held-out
     desktop environments, and non-computer physical domains.
"""

from __future__ import annotations

import json
from pathlib import Path
import sys

import numpy as np
import pytest

from embodied_computer_world import EmbodiedComputerEnv
from embodied_computer_world.cross_embodiment_policy import (
    ACTION_DIM,
    OBSERVATION_DIM,
    CrossEmbodimentOperationalPolicy,
    OperationalSpaceController,
    find_devices_root,
    load_robot_kinematics,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
POLICY_PATH = REPO_ROOT / "benchmarks" / "results" / "cross_embodiment_policy.npz"
RESULTS_PATH = REPO_ROOT / "benchmarks" / "results" / "cross_embodiment_native.json"

EXPECTED_HELD_OUT_NATIVE_ROBOTS = {
    "universal-robots-ur5e",
    "universal-robots-ur7e",
    "ufactory-xarm6",
    "ufactory-lite6",
    "doosan-a0509",
    "so101-follower-arm",
    "unitree-z1",
    "commandagi-deskassistant-002",
    "unitree-g1",
}


def _has_local_native_devices() -> bool:
    root = find_devices_root()
    if root is None:
        return False
    return (root / "universal-robots-ur5e" / "definition.tsx").is_file()


def test_policy_loads_pure_numpy_without_pytorch() -> None:
    """Trained operational-space neural policy must load & infer purely in NumPy (zero PyTorch)."""
    assert POLICY_PATH.is_file(), f"Missing trained policy artifact: {POLICY_PATH}"
    had_torch_before = "torch" in sys.modules

    policy = CrossEmbodimentOperationalPolicy.load(POLICY_PATH)
    assert policy.metadata["obs_dim"] == OBSERVATION_DIM
    assert policy.metadata["act_dim"] == ACTION_DIM

    # Batch and single-sample inference
    rng = np.random.default_rng(123)
    obs_single = rng.uniform(-0.3, 0.3, size=(OBSERVATION_DIM,)).astype(np.float32)
    act_single = policy.predict(obs_single)
    assert act_single.shape == (ACTION_DIM,)
    assert np.all(np.isfinite(act_single))
    assert np.all(np.abs(act_single[:3]) <= 0.05)
    assert abs(float(act_single[3])) <= 1.01

    obs_batch = rng.uniform(-0.3, 0.3, size=(16, OBSERVATION_DIM)).astype(np.float32)
    act_batch = policy.predict(obs_batch)
    assert act_batch.shape == (16, ACTION_DIM)
    assert np.all(np.isfinite(act_batch))

    # Tactile onset must switch vertical command from descent (dz < 0) to clean upward retract (dz > 0)
    descend_obs = np.zeros(OBSERVATION_DIM, dtype=np.float32)
    descend_obs[2] = 0.035   # 35mm above target
    descend_obs[6] = 0.035
    descend_obs[13] = 1.0    # hover_aligned
    descend_obs[12] = 0.0    # not yet triggered
    descend_obs[15] = 0.8
    descend_obs[17:22] = [6.0 / 7.0, 0.9, 0.08, 0.02, 0.0]

    retract_obs = descend_obs.copy()
    retract_obs[2] = -0.002
    retract_obs[6] = -0.002
    retract_obs[12] = 1.0    # tactile_triggered -> retract!

    assert float(policy.predict(descend_obs)[2]) < -0.004
    assert float(policy.predict(retract_obs)[2]) > 0.010

    if not had_torch_before:
        assert "torch" not in sys.modules, "CrossEmbodimentOperationalPolicy must not import PyTorch!"


def test_cross_embodiment_results_json_honest_and_complete() -> None:
    """Verify `benchmarks/results/cross_embodiment_native.json` covers all 9 held-out native GLB robots x 3 seeds."""
    assert RESULTS_PATH.is_file(), f"Missing benchmark results artifact: {RESULTS_PATH}"
    data = json.loads(RESULTS_PATH.read_text(encoding="utf-8"))

    meta = data["metadata"]
    assert meta["train_held_out_disjoint"] is True
    assert set(meta["train_native_robots"]).isdisjoint(EXPECTED_HELD_OUT_NATIVE_ROBOTS)
    assert set(meta["held_out_native_robots"]) == EXPECTED_HELD_OUT_NATIVE_ROBOTS
    assert meta["eval_seeds"] == [88, 101, 202]

    trials = data["native_device_robots_held_out"]
    assert len(trials) == 27, f"Expected 9 robots x 3 seeds = 27 trials, got {len(trials)}"
    assert {r["robot"] for r in trials} == EXPECTED_HELD_OUT_NATIVE_ROBOTS
    assert all(r["native_device"] is True for r in trials)
    assert all(r["embodiment_held_out"] is True for r in trials)
    assert all(r["causality_ok"] is True for r in trials)
    assert all(sum(int(v) for v in (r.get("causality_unattributed") or {}).values()) == 0 for r in trials)

    # Must beat the 0/27 baseline substantially!
    summary_nat = data["summary"]["native_device_robots_held_out"]
    passed = int(summary_nat["passed_trials"])
    assert passed >= 20, f"Expected substantial improvement over 0/27 baseline, got {passed}/27"
    assert summary_nat["total_trials"] == 27
    assert summary_nat["causality_ok_rate"] == 1.0

    # Every passing trial must show physical causality attribution (linked > 0) and clean single press
    for r in trials:
        if r["success"]:
            assert r["keys"] == ["space"]
            assert r["released"] == ["space"]
            assert sum(int(v) for v in r["causality_linked"].values()) >= 1
            assert r["max_contact_force_n"] > 0.0
            assert r["actuation_travel_mm"] > 0.0

    # Held-out desktop environments & non-computer domains must also be evaluated & pass substantially
    env_fr3 = data["summary"]["held_out_environments_fr3"]
    env_lite6 = data["summary"]["held_out_environments_held_out_robot_lite6"]
    assert env_fr3["total_trials"] == 15 and env_fr3["passed_trials"] >= 13
    assert env_lite6["total_trials"] == 15 and env_lite6["passed_trials"] >= 13

    non_comp = data["summary"]["non_computer_domains"]
    assert non_comp["passed_trials"] >= 4
    assert non_comp["causality_ok_rate"] == 1.0
    # At least 2 distinct non-computer physical domains must have passing rollouts
    passing_domains = {r["domain"] for r in data["non_computer_domains"] if r["success"]}
    assert len(passing_domains) >= 2, f"Expected >=2 passing non-computer domains, got {passing_domains}"

    # Adversarial hover audit must report zero false positives
    adv = data["summary"]["adversarial_hover_audit"]
    assert adv["all_passed"] is True
    assert adv["zero_false_positive_trials"] == adv["total_trials"] >= 3


@pytest.mark.skipif(not _has_local_native_devices(), reason="Local CommandAGI native GLB devices not available")
@pytest.mark.parametrize(
    "robot",
    [
        "universal-robots-ur5e",        # 6-DoF bare cylindrical flange (tilted rim press)
        "ufactory-lite6",               # 6-DoF compact bare flange
        "so101-follower-arm",           # 5-DoF compact gripper arm
        "commandagi-deskassistant-002", # 29-DoF dual-arm (automatic left-arm chain selection!)
    ],
)
def test_zero_shot_native_glb_held_out_execution(robot: str) -> None:
    """Live zero-shot execution on held-out native GLB URDF robots with strict causality audit."""
    policy = CrossEmbodimentOperationalPolicy.load(POLICY_PATH)
    kin = load_robot_kinematics(robot)
    assert kin is not None

    with EmbodiedComputerEnv(
        robot=robot, env_preset="modern_office", seed=88, typing_probes=False, render_mode=None
    ) as env:
        assert env.real_body_robot is True, f"{robot} must run native GLB physics, not a reduced proxy!"
        space = env.get_key_positions()["keys"]["space"]["center"]
        ctrl = OperationalSpaceController(env, policy=policy)
        diag = ctrl.execute_press_and_release(space, seed=88, domain="computer_work", target_key="space")

        assert diag.native_device is True
        assert diag.causality_ok is True
        assert sum(int(v) for v in diag.causality_unattributed.values()) == 0
        assert sum(int(v) for v in diag.causality_linked.values()) >= 1
        assert diag.keys_down == ["space"], f"{robot} pressed {diag.keys_down}"
        assert diag.keys_up == ["space"], f"{robot} released {diag.keys_up}"
        assert diag.success is True


@pytest.mark.skipif(not _has_local_native_devices(), reason="Local CommandAGI native GLB devices not available")
def test_adversarial_hover_no_contact_zero_false_positives() -> None:
    """Anti-cheat check: hovering above keys without descending MUST trigger zero key presses & zero linked events."""
    policy = CrossEmbodimentOperationalPolicy.load(POLICY_PATH)
    for robot in ("universal-robots-ur5e", "so101-follower-arm"):
        with EmbodiedComputerEnv(
            robot=robot, env_preset="modern_office", seed=88, typing_probes=False, render_mode=None
        ) as env:
            assert env.real_body_robot is True
            space = env.get_key_positions()["keys"]["space"]["center"]
            ctrl = OperationalSpaceController(env, policy=policy)
            diag = ctrl.execute_press_and_release(
                space,
                seed=88,
                domain="computer_work",
                target_key="space",
                adversarial_hover_only=True,
                max_steps=65,
            )
            assert diag.causality_ok is True
            assert diag.keys_down == [], f"False-positive key press during hover on {robot}: {diag.keys_down}"
            assert sum(int(v) for v in diag.causality_linked.values()) == 0
            assert diag.success is False
