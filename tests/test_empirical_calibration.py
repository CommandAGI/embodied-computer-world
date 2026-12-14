"""Offline, deterministic test suite for CommandAGI's Real Empirical Data Calibration Pipeline.

Verifies:
  1. Cached empirical data excerpts (< 250 KB per dataset, < 650 KB total) + SHA-256 integrity (offline);
  2. Real-to-sim LeRobot (`importLeRobotEpisode`) + MCAP v0 binary (`encodeMcapBuffer` /
     `parseMcapBuffer`) ingestion + immutable `ObservationStore` fingerprinting on BOTH
     real robot platforms (SO-100 Feetech STS3215 @ 30 Hz AND ALOHA ViperX-300S Dynamixel @ 50 Hz);
  3. Calibrated SO-100 and ALOHA ViperX-300S physical actuator models achieve large held-out tracking
     RMSE reductions on strictly held-out real hardware episodes (3 & 4);
  4. `IndependentEvaluator` strictly refuses training-episode / training-recording reuse
     (`anti_leakage_refused is True`) across ALL 3 real datasets;
  5. Multi-chain parallel Bayesian MCMC via upstream `ParallelInversePool` achieves exact
     split Gelman-Rubin R-hat < 1.10 (and < 1.05 on converged identified parameters) and strong
     bulk Effective Sample Size (ESS) across all 3 real datasets;
  6. Real Yamaha C5 grand piano acoustic calibration recovers physical fundamental `f0`,
     Fletcher stiff-string inharmonicity `B`, and modal damping ratio `zeta`, improving
     held-out unseen-velocity (`C4v10`) and held-out late-tail predictions;
  7. Explicit `evaluation_kind == "empirical_calibration"`, cross-platform `unmodeled_dynamics_gap`
     comparison, active next-experiment EIG proposals, and saved `empirical_calibration.json`.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest

from embodied_computer_world.empirical_calibration import (
    AlohaCalibrationSummary,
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
    """Run the full offline empirical calibration once per module (fast 4-chain x 250-sample mode)."""
    return run_full_empirical_calibration(
        run_mcmc=True,
        mcmc_chains=4,
        mcmc_samples=250,
        mcmc_burn_in=250,
    )


def test_empirical_data_integrity_and_compact_size() -> None:
    """Cached empirical excerpts exist, are < 250 KB each (< 650 KB total), and pass SHA-256 verification."""
    data_dir = default_empirical_data_dir()
    local = verify_local_manifest_sha256(data_dir)
    assert local["integrity_verified"] is True
    assert local["total_bytes"] < 650_000
    assert len(local["verified_files"]) == 5  # SO-100 JSON + ALOHA ViperX JSON + 3 Yamaha C5 WAVs
    assert all(f["matched"] for f in local["verified_files"])
    assert all(f["bytes"] < 250_000 for f in local["verified_files"])

    # Node bridge independently verifies the exact same SHA-256 digests
    node_check = verify_empirical_data_manifest(data_dir)
    assert node_check["integrity_verified"] is True
    assert len(node_check["verified_files"]) == 5
    assert all(f["matched"] for f in node_check["verified_files"])


def test_empirical_manifest_tamper_detection(tmp_path: Path) -> None:
    """Tampering with any cached empirical excerpt must fail SHA-256 integrity verification."""
    src_dir = default_empirical_data_dir()
    dst_dir = tmp_path / "empirical_data"
    shutil.copytree(src_dir, dst_dir)

    # Corrupt one byte in the ALOHA ViperX excerpt
    aloha_file = dst_dir / "aloha_viperx_real_episodes.json"
    raw = aloha_file.read_bytes()
    aloha_file.write_bytes(raw + b" ")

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
    """Calibrated SO-100 actuator model significantly reduces RMSE on held-out real episodes 3 & 4."""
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

    # Physical sanity & 4-chain parallel MCMC diagnostics
    pan_cal = so["per_joint_calibration"]["main_shoulder_pan"]["calibrated_params"]
    lift_cal = so["per_joint_calibration"]["main_shoulder_lift"]["calibrated_params"]
    assert 0.015 <= pan_cal["latency_s"] <= 0.12
    assert abs(lift_cal["load_bias_acc"]) > abs(pan_cal["load_bias_acc"])

    lift_mc = so["per_joint_calibration"]["main_shoulder_lift"]["mcmc_posterior"]
    assert lift_mc["num_chains"] == 4
    assert lift_mc["samples_per_chain"] == 250
    assert lift_mc["samples_kept"] == 1000
    assert lift_mc["max_split_rhat_identified"] < 1.10
    assert lift_mc["min_bulk_ess_identified"] > 50.0

    # ActiveSysIdPlanner ranks exciting step/chirp strictly above redundant slow teleop
    ranked = so["active_next_experiment_proposals"]["ranked_candidates"]
    by_id = {c["id"]: c for c in ranked}
    assert by_id["so100_high_speed_step_saturate"]["eig_nats"] > by_id["so100_redundant_slow_teleop"]["eig_nats"]
    assert by_id["so100_log_chirp_0p5_to_8hz"]["eig_nats"] > by_id["so100_redundant_slow_teleop"]["eig_nats"]
    assert so["physical_safety_gate_refused"] is True


def test_aloha_viperx_dynamixel_empirical_calibration(full_empirical_report: dict) -> None:
    """Dataset 3: Real Trossen ALOHA ViperX-300S (Dynamixel @ 50 Hz) improves held-out RMSE & MCMC R-hat."""
    al = full_empirical_report["datasets"]["aloha_viperx_manipulator"]
    summary = AlohaCalibrationSummary.from_raw(al)
    prov = al["dataset_provenance"]
    r2s = al["real_to_sim_ingestion"]
    m = al["metrics"]

    assert summary.evaluation_kind == "empirical_calibration"
    assert prov["dataset_id"] == "lerobot/aloha_static_coffee"
    assert prov["license"] == "MIT"
    assert prov["nominal_hz"] == 50.0
    assert len(prov["upstream_commit"]) == 40
    assert prov["integrity_verified"] is True
    assert prov["train_episodes"] == [0, 1, 2]
    assert prov["held_out_episodes"] == [3, 4]
    assert set(prov["train_episodes"]).isdisjoint(set(prov["held_out_episodes"]))

    assert r2s["lerobot_episodes_imported"] == 5
    assert r2s["lerobot_evidence_kind"] == "empirical_calibration"
    assert r2s["mcap_magic_valid"] is True
    assert r2s["mcap_messages_roundtripped"] == 640  # 320 state + 320 command frames for episode 0
    assert r2s["mcap_max_roundtrip_error_rad"] < 1e-7
    assert r2s["observation_store_immutable_fingerprint_preserved"] is True

    # Held-out tracking RMSE reduction on unseen episodes 3 & 4
    assert summary.held_out_improved is True
    assert summary.held_out_arm_6dof_rmse_reduction_pct > 60.0
    assert summary.held_out_all_7dof_rmse_reduction_pct > 45.0
    assert m["independent_evaluator_loss_reduction_pct"] > 70.0

    # Every individual held-out episode improves
    ep_before = {e["episode_index"]: e for e in m["held_out_rmse_before"]["per_episode"]}
    ep_after = {e["episode_index"]: e for e in m["held_out_rmse_after"]["per_episode"]}
    assert set(ep_before.keys()) == {3, 4}
    for ep_idx in (3, 4):
        assert ep_after[ep_idx]["arm_6dof_rmse_rad"] < ep_before[ep_idx]["arm_6dof_rmse_rad"]
        assert ep_after[ep_idx]["all_7dof_rmse_rad"] < ep_before[ep_idx]["all_7dof_rmse_rad"]

    # 4-chain parallel MCMC convergence diagnostics on waist & shoulder
    for j_name in ("right_waist", "right_shoulder"):
        mc = al["per_joint_calibration"][j_name]["mcmc_posterior"]
        assert mc["num_chains"] == 4
        assert mc["samples_kept"] == 1000
        assert mc["max_split_rhat_identified"] < 1.10
        assert mc["min_bulk_ess_identified"] > 100.0
        assert mc["parallel_pool"]["total_chains_dispatched"] == 8

    # ActiveSysIdPlanner ranks fast excitation above slow teleop + refuses physical_device
    ranked = al["active_next_experiment_proposals"]["ranked_candidates"]
    by_id = {c["id"]: c for c in ranked}
    assert by_id["aloha_high_speed_step_saturate"]["eig_nats"] > by_id["aloha_redundant_slow_teleop"]["eig_nats"]
    assert by_id["aloha_log_chirp_0p5_to_10hz"]["eig_nats"] > by_id["aloha_redundant_slow_teleop"]["eig_nats"]
    assert al["physical_safety_gate_refused"] is True


def test_anti_leakage_guard_refuses_training_reuse(full_empirical_report: dict) -> None:
    """Upstream IndependentEvaluator strictly refuses training-set reuse on ALL 3 real datasets."""
    assert full_empirical_report["anti_leakage_refused"] is True

    for key in ("so100_robot_manipulator", "aloha_viperx_manipulator", "salamander_yamaha_c5_piano"):
        ds = full_empirical_report["datasets"][key]
        assert ds["anti_leakage_refused"] is True
        assert "Self-referential evaluation refused" in (ds["anti_leakage_message"] or "")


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

    # 4-chain parallel MCMC diagnostics on real piano posterior
    mc = pi["mcmc_posterior"]
    assert mc["num_chains"] == 4
    assert mc["samples_per_chain"] == 250
    assert mc["samples_kept"] == 1000
    assert mc["max_split_rhat_identified"] < 1.10
    assert mc["min_bulk_ess_identified"] > 40.0

    # ActiveSysIdPlanner ranks informative high-velocity / contrast strikes above redundant repeat
    ranked = pi["active_next_experiment_proposals"]["ranked_candidates"]
    by_id = {c["id"]: c for c in ranked}
    assert by_id["piano_fortissimo_long_ringdown_v16"]["eig_nats"] > by_id["piano_redundant_c4_v9"]["eig_nats"]


def test_multichain_mcmc_convergence_and_cross_platform_gap_artifact(full_empirical_report: dict) -> None:
    """Verify multi-chain MCMC R-hat/ESS convergence, cross-platform gap, and saved JSON artifact."""
    summary = EmpiricalCalibrationSummary.from_raw(full_empirical_report)
    assert summary.evaluation_kind == "empirical_calibration"
    assert summary.integrity_verified is True
    assert summary.anti_leakage_refused is True

    conv = full_empirical_report["mcmc_convergence_summary"]
    assert conv["num_chains_per_model"] == 4
    assert conv["models_diagnosed"] == 5
    assert conv["all_identified_rhat_lt_1_10"] is True
    assert conv["max_split_rhat_identified_across_all_models"] < 1.10
    assert conv["min_bulk_ess_identified_across_all_models"] > 40.0

    # Honest cross-platform unmodeled dynamics gap comparison across Feetech SO-100 vs Dynamixel ALOHA vs Piano
    cross = full_empirical_report["cross_platform_unmodeled_dynamics_comparison"]
    assert len(cross["manipulator_platforms"]) == 2
    by_plat = {p["dataset_key"]: p for p in cross["manipulator_platforms"]}
    assert by_plat["so100_robot_manipulator"]["nominal_hz"] == 30
    assert by_plat["aloha_viperx_manipulator"]["nominal_hz"] == 50.0
    assert by_plat["so100_robot_manipulator"]["gripper_contact_residual_floor_rad"] > by_plat["so100_robot_manipulator"]["unloaded_yaw_roll_residual_floor_rad"]
    assert by_plat["aloha_viperx_manipulator"]["gripper_contact_residual_floor_rad"] > by_plat["aloha_viperx_manipulator"]["unloaded_yaw_roll_residual_floor_rad"]

    # Persistent JSON-RPC client works cleanly
    with EmpiricalCalibrationBridgeClient() as client:
        ver = client.call("verify_manifest")
        assert ver["integrity_verified"] is True

    # Generated benchmark JSON artifact exists and matches schema & core invariants (heavy 4x1000 sweep)
    assert RESULT_JSON_PATH.is_file()
    saved = json.loads(RESULT_JSON_PATH.read_text(encoding="utf-8"))
    saved_summary = EmpiricalCalibrationSummary.from_raw(saved)
    assert saved_summary.evaluation_kind == "empirical_calibration"
    assert saved_summary.integrity_verified is True
    assert saved_summary.anti_leakage_refused is True
    assert saved_summary.so100.held_out_improved is True
    assert saved_summary.aloha.held_out_improved is True
    assert saved_summary.piano.held_out_improved is True
    assert saved["mcmc_convergence_summary"]["all_identified_rhat_lt_1_10"] is True
    assert saved["mcmc_convergence_summary"]["num_chains_per_model"] == 4
