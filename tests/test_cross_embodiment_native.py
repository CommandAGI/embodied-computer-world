"""Offline & live physics verification for Zero-Shot Cross-Embodiment Native GLB Transfer
(both 3D Task-Frame Proprioceptive Operational-Space Policy and Egocentric RGB Vision-Conditioned Policy).

Verifies:
  1. Pure-NumPy loading & inference of BOTH `CrossEmbodimentOperationalPolicy` AND
     `VisualTargetLocalizerCNN` / `VisionProprioCrossEmbodimentPolicy` from
     `benchmarks/results/cross_embodiment_policy.npz` (< 2 MB, ZERO PyTorch at test/inference time).
  2. General 3D SE(3) `TaskFrame` transforms (downward press and lateral/upward directional sweep).
  3. Integrity & completeness of `benchmarks/results/cross_embodiment_native.json` across:
       - All 9 held-out native GLB robots x 3 seeds (`[88, 101, 202]`, 27 rollouts, incl. `ur7e`),
       - Held-out desktop environments (FR3 and held-out Lite6),
       - All 3 non-computer physical domains (`piano_conservatory`, `electronics_workbench`,
         `everyday_manipulation` wall switch),
       - Egocentric RGB vision-conditioned policy live rollouts (ZERO privileged target coords!),
       - Adversarial hover/no-contact anti-cheat audit (0% false positives).
  4. Live zero-shot execution (`typing_probes=False`, real joint-space actuation through
     Rapier3D physics) across held-out native GLB URDF robot families — both proprioceptive and
     egocentric vision-conditioned — with strict `causality_ok == True`.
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
    VISION_CAMERA_DEFAULT,
    VISION_IMG_H,
    VISION_IMG_W,
    CrossEmbodimentOperationalPolicy,
    OperationalSpaceController,
    TaskFrame,
    VisionProprioCrossEmbodimentPolicy,
    VisualTargetLocalizerCNN,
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
    """Trained operational-space MLP + Vision CNN must load & infer purely in NumPy (zero PyTorch)."""
    assert POLICY_PATH.is_file(), f"Missing trained policy artifact: {POLICY_PATH}"
    assert POLICY_PATH.stat().st_size < 2 * 1024 * 1024, "Combined .npz weights must stay under 2 MB"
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

    # Pure-NumPy Vision CNN + VisionProprioCrossEmbodimentPolicy inference
    assert VisualTargetLocalizerCNN.has_weights(POLICY_PATH)
    vpol = VisionProprioCrossEmbodimentPolicy.load(POLICY_PATH)
    assert vpol.vision.img_h == VISION_IMG_H and vpol.vision.img_w == VISION_IMG_W

    # Single native resolution, arbitrary resized resolution, and batch RGB inference
    rgb_a = rng.integers(0, 255, size=(VISION_IMG_H, VISION_IMG_W, 3), dtype=np.uint8)
    rgb_b = np.zeros((VISION_IMG_H, VISION_IMG_W, 3), dtype=np.uint8)
    rgb_b[16:36, 12:48, :] = 220
    rgb_hi = rng.integers(0, 255, size=(120, 160, 3), dtype=np.uint8)

    pred_a = vpol.localize_target(rgb_a)
    pred_b = vpol.localize_target(rgb_b)
    pred_hi = vpol.localize_target(rgb_hi)
    pred_batch = vpol.vision.predict_target(np.stack([rgb_a, rgb_b], axis=0))

    assert pred_a.shape == (3,) and np.all(np.isfinite(pred_a))
    assert pred_hi.shape == (3,) and np.all(np.isfinite(pred_hi))
    assert pred_batch.shape == (2, 3) and np.allclose(pred_batch[0], pred_a, atol=1e-5)
    # Predictions must genuinely depend on input pixels (not a hardcoded constant!)
    assert float(np.linalg.norm(pred_a - pred_b)) > 1e-3

    # End-to-end RGB + proprioception forward pass
    op_act, p_hat = vpol.predict_from_rgb_and_proprio(
        rgb_b,
        contact_pos=np.array([0.0, 0.30, 0.82]),
        prev_contact_pos=np.array([0.0, 0.30, 0.82]),
        dt=0.05,
        audio_rms=0.0,
        prev_audio_rms=0.0,
        commanded_dz=0.0,
        tactile_triggered=False,
        hover_aligned=False,
        steps_since_trigger=0,
        joint_limit_margin=0.8,
        step_idx=5,
        max_steps=135,
        morph_features=(6.0 / 7.0, 1.0, 0.06, 0.04, 1.0),
    )
    assert op_act.shape == (ACTION_DIM,) and np.all(np.isfinite(op_act))
    assert np.allclose(p_hat, pred_b, atol=1e-6)

    if not had_torch_before:
        assert "torch" not in sys.modules, "CrossEmbodiment policies must not import PyTorch!"


def test_task_frame_se3_transforms_generalize() -> None:
    """TaskFrame must produce proper right-handed SE(3) orthonormal bases for vertical & wall-sweep tasks."""
    tf_down = TaskFrame.from_directions(actuate_dir=[0, 0, -1], approach_dir=[0, 0, -1])
    assert tf_down.is_vertical_downward is True
    assert np.allclose(tf_down.R_task, np.eye(3), atol=1e-6)

    tf_wall = TaskFrame.from_directions(
        actuate_dir=[0, 0, 1],
        approach_dir=[0, 1, 0],
        retract_dir=[0.65, -0.72, 0.24],
        rear_wall_y=0.305,
    )
    assert tf_wall.is_vertical_downward is False
    assert np.allclose(tf_wall.R_task @ tf_wall.R_task.T, np.eye(3), atol=1e-6)
    assert abs(float(np.linalg.det(tf_wall.R_task)) - 1.0) < 1e-6
    # Moving along -actuate_dir ([0, 0, -1]) increases canonical clearance (+task_z)
    rel = tf_wall.to_task_rel(np.array([0.38, 0.29, 0.89]), np.array([0.38, 0.29, 0.94]))
    assert abs(float(rel[2]) - 0.05) < 1e-6
    # Canonical descent (-task_z) maps to upward world motion (+Z)!
    world_delta = tf_wall.to_world_delta(np.array([0.0, 0.0, -0.02]))
    assert np.allclose(world_delta, np.array([0.0, 0.0, +0.02]), atol=1e-6)


def test_cross_embodiment_results_json_honest_and_complete() -> None:
    """Verify `benchmarks/results/cross_embodiment_native.json` covers all 9 native GLB robots,
    held-out envs, all 3 non-computer domains, and egocentric vision-conditioned evaluation."""
    assert RESULTS_PATH.is_file(), f"Missing benchmark results artifact: {RESULTS_PATH}"
    data = json.loads(RESULTS_PATH.read_text(encoding="utf-8"))

    meta = data["metadata"]
    assert meta["train_held_out_disjoint"] is True
    assert meta["train_vision_envs_disjoint"] is True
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

    summary_nat = data["summary"]["native_device_robots_held_out"]
    passed = int(summary_nat["passed_trials"])
    assert passed >= 24, f"Expected >=24/27 held-out native GLB passes, got {passed}/27"
    assert summary_nat["total_trials"] == 27
    assert summary_nat["causality_ok_rate"] == 1.0
    assert summary_nat["per_robot"]["universal-robots-ur7e"]["passed"] == 3

    for r in trials:
        if r["success"]:
            assert r["keys"] == ["space"]
            assert r["released"] == ["space"]
            assert sum(int(v) for v in r["causality_linked"].values()) >= 1
            assert r["max_contact_force_n"] > 0.0
            assert r["actuation_travel_mm"] > 0.0

    # Held-out desktop environments
    env_fr3 = data["summary"]["held_out_environments_fr3"]
    env_lite6 = data["summary"]["held_out_environments_held_out_robot_lite6"]
    assert env_fr3["total_trials"] == 15 and env_fr3["passed_trials"] >= 13
    assert env_lite6["total_trials"] == 15 and env_lite6["passed_trials"] >= 14

    # All 3 non-computer physical domains must pass (including piano UR5e and wall switch!)
    non_comp = data["summary"]["non_computer_domains"]
    assert non_comp["passed_trials"] >= 10
    assert non_comp["causality_ok_rate"] == 1.0
    passing_domains = {r["domain"] for r in data["non_computer_domains"] if r["success"]}
    assert {"musical_instrument", "electronics_repair", "everyday_manipulation"}.issubset(passing_domains)

    # Egocentric vision-conditioned evaluation (ZERO privileged target coordinates!)
    vis_rob_trials = data["vision_conditioned_held_out_robots"]
    vis_env_trials = data["vision_conditioned_held_out_environments"]
    assert len(vis_rob_trials) >= 10
    assert len(vis_env_trials) >= 10
    for r in vis_rob_trials + vis_env_trials:
        assert r["vision_conditioned"] is True
        assert r["privileged_target_used"] is False
        assert r["native_device"] is True
        assert r["causality_ok"] is True
        assert r["vision_localization_error_mm"] >= 0.0
    sv_all = data["summary"]["vision_conditioned_overall"]
    assert sv_all["passed_trials"] >= 15
    assert sv_all["causality_ok_rate"] == 1.0

    # Adversarial hover audit must report zero false positives
    adv = data["summary"]["adversarial_hover_audit"]
    assert adv["all_passed"] is True
    assert adv["zero_false_positive_trials"] == adv["total_trials"] >= 3


@pytest.mark.skipif(not _has_local_native_devices(), reason="Local CommandAGI native GLB devices not available")
@pytest.mark.parametrize(
    "robot",
    [
        "universal-robots-ur5e",        # 6-DoF bare cylindrical flange (tilted rim press)
        "universal-robots-ur7e",        # 6-DoF long-reach bare flange (proximal wrist clearance!)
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
def test_zero_shot_vision_conditioned_live_execution() -> None:
    """Live pixel-to-joint execution on a held-out native GLB robot with ZERO privileged target coords."""
    vpol = VisionProprioCrossEmbodimentPolicy.load(POLICY_PATH, camera_name=VISION_CAMERA_DEFAULT)
    with EmbodiedComputerEnv(
        robot="ufactory-lite6",
        env_preset="datacenter_noc",
        seed=88,
        typing_probes=False,
        camera=VISION_CAMERA_DEFAULT,
        render_mode="rgb_array",
        render_width=VISION_IMG_W,
        render_height=VISION_IMG_H,
    ) as env:
        assert env.real_body_robot is True
        true_space = env.get_key_positions()["keys"]["space"]["center"]
        ctrl = OperationalSpaceController(env, policy=vpol.operational)
        diag = ctrl.execute_vision_press_and_release(
            vpol,
            seed=88,
            domain="computer_work",
            target_key="space",
            eval_true_target_for_logging_only=true_space,
        )
        assert diag.native_device is True
        assert diag.causality_ok is True
        assert sum(int(v) for v in diag.causality_linked.values()) >= 1
        assert diag.domain_details["vision_localization_error_mm"] < 25.0
        assert diag.keys_down == ["space"]
        assert diag.keys_up == ["space"]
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
