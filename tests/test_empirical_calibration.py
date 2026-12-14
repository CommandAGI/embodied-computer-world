"""Offline, deterministic test suite for CommandAGI's Real Empirical Data Calibration Pipeline.

Verifies:
  1. Cached empirical data excerpts (< 500 KB total) + SHA-256 integrity verification (offline);
  2. Real-to-sim LeRobot (`importLeRobotEpisode`) + MCAP v0 binary (`encodeMcapBuffer` /
     `parseMcapBuffer`) ingestion + immutable `ObservationStore` fingerprinting;
  3. Calibrated SO-100 physical actuator model achieves significant held-out tracking RMSE
     reduction over uncalibrated prior on strictly held-out real hardware episodes (3 & 4);
  4. `IndependentEvaluator` strictly refuses training-episode / training-recording reuse
     (`anti_leakage_refused is True`) on both real datasets;
  5. Real Yamaha C5 grand piano acoustic calibration recovers physical fundamental `f0`,
     Fletcher stiff-string inharmonicity `B`, and modal damping ratio `zeta`, improving
     held-out unseen-velocity (`C4v10`) and held-out late-tail predictions;
  6. Explicit `evaluation_kind == "empirical_calibration"`, full provenance, identifiability,
     active next-experiment EIG proposals, and honest `unmodeled_dynamics_gap` reporting,
     plus consistency of `benchmarks/results/empirical_calibration.json`.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest

from embodied_computer_world.empirical_calibration import (
    EmpiricalCalibrationBridgeClient,
    EmpiricalCalibrationSummary,
    PianoCalibrationSummary,
    So100CalibrationSummary,
    default_empirical_data_dir,
    run_full_empirical_calibration,
    verify_empirical_data_manifest,
    verify_local_manifest_sha256,
)


REPO_ROOT = Path(__file__).resolve().parent.parent
RESULT_JSON_PATH = REPO_ROOT / "benchmarks" / "results" / "empirical_calibration.json"


@pytest.fixture(scope="module")
def full_empirical_report() -> dict:
    """Run the full offline empirical calibration once per module (fast deterministic run)."""
    return run_full_empirical_calibration(run_mcmc=True, mcmc_samples=120, mcmc_burn_in=50)


def test_empirical_data_integrity_and_compact_size() -> None:
    """Cached empirical excerpts exist, are < 500 KB, and pass SHA-256 verification offline."""
    data_dir = default_empirical_data_dir()
    local = verify_local_manifest_sha256(data_dir)
    assert local["integrity_verified"] is True
    assert local["total_bytes"] < 500_000
    assert len(local["verified_files"]) == 4  # 1 SO-100 JSON + 3 Yamaha C5 WAVs
    assert all(f["matched"] for f in local["verified_files"])

    # Node bridge independently verifies the exact same SHA-256 digests
    node_check = verify_empirical_data_manifest(data_dir)
    assert node_check["integrity_verified"] is True
    assert all(f["matched"] for f in node_check["verified_files"])


def test_empirical_manifest_tamper_detection(tmp_path: Path) -> None:
    """Tampering with a cached empirical excerpt must fail SHA-256 integrity verification."""
    src_dir = default_empirical_data_dir()
    dst_dir = tmp_path / "empirical_data"
    shutil.copytree(src_dir, dst_dir)

    # Corrupt one byte in the SO-100 excerpt
    so100_file = dst_dir / "so100_real_episodes.json"
    raw = so100_file.read_bytes()
    so100_file.write_bytes(raw + b" ")

    local_tampered = verify_local_manifest_sha256(dst_dir)
    assert local_tampered["integrity_verified"] is False

    with pytest.raises(RuntimeError, match="SHA-256 integrity verification FAILED"):
        verify_empirical_data_manifest(dst_dir)


def test_so100_real_to_sim_lerobot_and_mcap_ingestion(full_empirical_report: dict) -> None:
    """Real SO-100 episodes ingest through upstream importLeRobotEpisode + binary MCAP v0 round-trip."""
    so = full_empirical_report["datasets"]["so100_robot_manipulator"]
    r2s = so["real_to_sim_ingestion"]
    prov = so["dataset_provenance"]

    assert prov["dataset_id"] == "lerobot/svla_so100_pickplace"
    assert prov["license"] == "Apache-2.0"
    assert prov["source_url"].startswith("https://huggingface.co/datasets/lerobot/svla_so100_pickplace")
    assert len(prov["upstream_commit"]) == 40
    assert prov["integrity_verified"] is True
    assert prov["train_episodes"] == [0, 1, 2]
    assert prov["held_out_episodes"] == [3, 4]
    assert set(prov["train_episodes"]).isdisjoint(set(prov["held_out_episodes"]))

    assert r2s["lerobot_episodes_imported"] == 5
    assert r2s["lerobot_evidence_kind"] == "empirical_calibration"
    assert r2s["mcap_magic_valid"] is True
    assert r2s["mcap_binary_bytes"] > 10_000
    assert set(r2s["mcap_channels"]) == {"/so100/joint_states", "/so100/joint_commands"}
    assert r2s["mcap_messages_roundtripped"] == 908  # 454 state + 454 command frames for episode 0
    assert r2s["mcap_max_roundtrip_error_rad"] < 1e-7
    assert r2s["observation_store_immutable_fingerprint_preserved"] is True


def test_so100_held_out_real_robot_error_reduction(full_empirical_report: dict) -> None:
    """Calibrated actuator model significantly reduces RMSE on strictly held-out real episodes 3 & 4."""
    so = full_empirical_report["datasets"]["so100_robot_manipulator"]
    summary = So100CalibrationSummary.from_raw(so)
    m = so["metrics"]

    assert summary.evaluation_kind == "empirical_calibration"
    assert summary.held_out_improved is True

    # Significant error reduction on 5-DoF arm (unloaded/lightly loaded kinematic chain)
    assert summary.held_out_arm_5dof_rmse_after_rad < summary.held_out_arm_5dof_rmse_before_rad
    assert summary.held_out_arm_5dof_rmse_reduction_pct > 50.0

    # Overall 6-DoF RMSE (including object-contacting gripper) and IndependentEvaluator loss also improve
    assert summary.held_out_all_6dof_rmse_after_rad < summary.held_out_all_6dof_rmse_before_rad
    assert summary.independent_evaluator_loss_after < summary.independent_evaluator_loss_before
    assert m["independent_evaluator_loss_reduction_pct"] > 30.0

    # Every individual held-out episode improves in both 5-DoF arm and 6-DoF total RMSE
    ep_before = {e["episode_index"]: e for e in m["held_out_rmse_before"]["per_episode"]}
    ep_after = {e["episode_index"]: e for e in m["held_out_rmse_after"]["per_episode"]}
    assert set(ep_before.keys()) == {3, 4}
    for ep_idx in (3, 4):
        assert ep_after[ep_idx]["arm_5dof_rmse_rad"] < ep_before[ep_idx]["arm_5dof_rmse_rad"]
        assert ep_after[ep_idx]["all_6dof_rmse_rad"] < ep_before[ep_idx]["all_6dof_rmse_rad"]

    # Physical sanity: gravity-loaded shoulder_lift & elbow_flex recover positive gravity torque bias,
    # while gravity-free shoulder_pan has near-zero bias and lowest tracking error
    pan_cal = so["per_joint_calibration"]["main_shoulder_pan"]["calibrated_params"]
    lift_cal = so["per_joint_calibration"]["main_shoulder_lift"]["calibrated_params"]
    assert 0.015 <= pan_cal["latency_s"] <= 0.12
    assert abs(lift_cal["load_bias_acc"]) > abs(pan_cal["load_bias_acc"])
    assert so["per_joint_calibration"]["main_shoulder_lift"]["mcmc_posterior"]["samples_kept"] == 120

    # ActiveSysIdPlanner ranks exciting step/chirp strictly above redundant slow teleop
    ranked = so["active_next_experiment_proposals"]["ranked_candidates"]
    by_id = {c["id"]: c for c in ranked}
    assert by_id["so100_high_speed_step_saturate"]["eig_nats"] > by_id["so100_redundant_slow_teleop"]["eig_nats"]
    assert by_id["so100_log_chirp_0p5_to_8hz"]["eig_nats"] > by_id["so100_redundant_slow_teleop"]["eig_nats"]
    assert so["physical_safety_gate_refused"] is True


def test_anti_leakage_guard_refuses_training_reuse(full_empirical_report: dict) -> None:
    """Upstream IndependentEvaluator strictly refuses training-set reuse on BOTH real datasets."""
    assert full_empirical_report["anti_leakage_refused"] is True

    so = full_empirical_report["datasets"]["so100_robot_manipulator"]
    pi = full_empirical_report["datasets"]["salamander_yamaha_c5_piano"]
    assert so["anti_leakage_refused"] is True
    assert "Self-referential evaluation refused" in (so["anti_leakage_message"] or "")
    assert pi["anti_leakage_refused"] is True
    assert "Self-referential evaluation refused" in (pi["anti_leakage_message"] or "")


def test_piano_real_recording_acoustic_calibration(full_empirical_report: dict) -> None:
    """Real Yamaha C5 acoustic calibration recovers f0, Fletcher B, and modal damping zeta."""
    pi = full_empirical_report["datasets"]["salamander_yamaha_c5_piano"]
    summary = PianoCalibrationSummary.from_raw(pi)
    prov = pi["dataset_provenance"]
    dp = pi["derived_physical_quantities"]

    assert summary.evaluation_kind == "empirical_calibration"
    assert prov["dataset_id"] == "sfzinstruments/SalamanderGrandPiano"
    assert prov["license"] == "CC-BY-3.0"
    assert prov["integrity_verified"] is True
    assert pi["observation_store_immutable_fingerprint_preserved"] is True

    # Physically accurate Yamaha C5 Middle-C (C4) parameter recovery
    assert 260.5 <= dp["recovered_f0_hz"] <= 262.5
    assert 438.0 <= dp["implied_a4_tuning_hz"] <= 442.0
    assert 1.5e-4 <= dp["recovered_inharmonicity_B"] <= 4.5e-4  # Real grand piano C4 Fletcher B
    assert 3.0e-4 <= dp["recovered_fundamental_damping_ratio_zeta"] <= 3.0e-3

    # Held-out validation (unseen velocity C4v10 + held-out late decay tail) improves across all metrics
    assert summary.held_out_improved is True
    assert summary.held_out_partial_freq_rmse_after_hz < 1.0  # sub-Hz across partials 1..8!
    assert summary.held_out_partial_freq_rmse_reduction_pct > 90.0
    assert summary.held_out_spectral_db_rms_after < summary.held_out_spectral_db_rms_before
    assert summary.held_out_decay_abs_error_after_s_inv < summary.held_out_decay_abs_error_before_s_inv
    assert summary.independent_evaluator_loss_after < summary.independent_evaluator_loss_before
    assert pi["mcmc_posterior"]["samples_kept"] == 120

    # ActiveSysIdPlanner ranks informative high-velocity / contrast strikes above redundant repeat
    ranked = pi["active_next_experiment_proposals"]["ranked_candidates"]
    by_id = {c["id"]: c for c in ranked}
    assert by_id["piano_fortissimo_long_ringdown_v16"]["eig_nats"] > by_id["piano_redundant_c4_v9"]["eig_nats"]


def test_empirical_calibration_provenance_honest_gap_and_artifact(full_empirical_report: dict) -> None:
    """Explicit empirical_calibration labeling, honest unmodeled_dynamics_gap, and saved JSON artifact."""
    summary = EmpiricalCalibrationSummary.from_raw(full_empirical_report)
    assert summary.evaluation_kind == "empirical_calibration"
    assert summary.integrity_verified is True
    assert summary.anti_leakage_refused is True

    # Honest unmodeled dynamics gap reported for BOTH real systems
    so_gap = full_empirical_report["datasets"]["so100_robot_manipulator"]["unmodeled_dynamics_gap"]
    assert so_gap["arm_5dof_residual_floor_rad"] > 0.0
    assert so_gap["gripper_contact_residual_floor_rad"] > so_gap["shoulder_pan_residual_floor_rad"]
    assert len(so_gap["physical_sources"]) >= 3

    pi_gap = full_empirical_report["datasets"]["salamander_yamaha_c5_piano"]["unmodeled_dynamics_gap"]
    assert pi_gap["held_out_partial_freq_residual_floor_hz"] > 0.0
    assert pi_gap["held_out_spectral_db_residual_floor"] > 0.0
    assert len(pi_gap["physical_sources"]) >= 3

    # Persistent JSON-RPC client works cleanly
    with EmpiricalCalibrationBridgeClient() as client:
        ver = client.call("verify_manifest")
        assert ver["integrity_verified"] is True

    # Generated benchmark JSON artifact exists and matches schema & core invariants
    assert RESULT_JSON_PATH.is_file()
    saved = json.loads(RESULT_JSON_PATH.read_text(encoding="utf-8"))
    saved_summary = EmpiricalCalibrationSummary.from_raw(saved)
    assert saved_summary.evaluation_kind == "empirical_calibration"
    assert saved_summary.integrity_verified is True
    assert saved_summary.anti_leakage_refused is True
    assert saved_summary.so100.held_out_improved is True
    assert saved_summary.piano.held_out_improved is True
