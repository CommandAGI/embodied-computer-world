#!/usr/bin/env python3
"""Run CommandAGI's Real Empirical Data Calibration Pipeline and write benchmark JSON.

Executes offline-reproducible empirical calibration against cached excerpts of genuine
open-license real-world datasets (verified via SHA-256):
  1. SO-100 6-DoF Physical Robot Manipulator (`lerobot/svla_so100_pickplace`, Apache-2.0)
  2. Yamaha C5 Acoustic Grand Piano (`sfzinstruments/SalamanderGrandPiano`, CC-BY-3.0)

Writes `benchmarks/results/empirical_calibration.json` by default.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from embodied_computer_world.empirical_calibration import (
    EmpiricalCalibrationSummary,
    run_full_empirical_calibration,
    verify_local_manifest_sha256,
)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run CommandAGI real empirical data calibration pipeline."
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("benchmarks/results/empirical_calibration.json"),
        help="Path to write empirical calibration benchmark JSON.",
    )
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=None,
        help="Optional override path for benchmarks/empirical_data directory.",
    )
    parser.add_argument(
        "--no-mcmc",
        action="store_true",
        help="Skip Bayesian MCMC posterior sampling (faster smoke run).",
    )
    parser.add_argument(
        "--mcmc-samples",
        type=int,
        default=180,
        help="Number of retained MCMC posterior samples per calibrated model.",
    )
    parser.add_argument(
        "--mcmc-burn-in",
        type=int,
        default=80,
        help="Number of MCMC burn-in steps.",
    )
    args = parser.parse_args()

    # 1. Verify offline SHA-256 integrity of empirical data excerpts
    local_check = verify_local_manifest_sha256(args.data_dir)
    if not local_check["integrity_verified"]:
        raise SystemExit("ERROR: Empirical data SHA-256 verification failed!")

    # 2. Run full empirical calibration via upstream CommandAGI Node core
    report = run_full_empirical_calibration(
        data_dir=args.data_dir,
        run_mcmc=not args.no_mcmc,
        mcmc_samples=args.mcmc_samples,
        mcmc_burn_in=args.mcmc_burn_in,
    )

    # 3. Write structured JSON output
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    # 4. Print concise human-readable summary
    summary = EmpiricalCalibrationSummary.from_raw(report)
    so = summary.so100
    pi = summary.piano

    print("=" * 78)
    print("CommandAGI Real Empirical Data Calibration Pipeline")
    print("=" * 78)
    print(f"evaluation_kind       : {summary.evaluation_kind}")
    print(f"integrity_verified    : {summary.integrity_verified} ({local_check['total_bytes']:,} bytes cached)")
    print(f"anti_leakage_refused  : {summary.anti_leakage_refused}")
    print(f"total_elapsed_ms      : {summary.elapsed_ms:.1f} ms")
    print()
    print(f"[Dataset 1] Real Physical Robot — {so.dataset_id} ({so.license})")
    print(f"  MCAP v0 roundtrip   : valid={so.mcap_magic_valid}, messages={so.mcap_messages_roundtripped}")
    print(
        f"  Held-out 5-DoF arm  : {so.held_out_arm_5dof_rmse_before_rad:.5f} -> "
        f"{so.held_out_arm_5dof_rmse_after_rad:.5f} rad "
        f"({so.held_out_arm_5dof_rmse_reduction_pct:.1f}% reduction)"
    )
    print(
        f"  Held-out 6-DoF all  : {so.held_out_all_6dof_rmse_before_rad:.5f} -> "
        f"{so.held_out_all_6dof_rmse_after_rad:.5f} rad "
        f"({so.held_out_all_6dof_rmse_reduction_pct:.1f}% reduction)"
    )
    print(
        f"  IndepEval loss      : {so.independent_evaluator_loss_before:.4f} -> "
        f"{so.independent_evaluator_loss_after:.4f}"
    )
    print(f"  Gripper contact gap : {so.gripper_contact_residual_floor_rad:.5f} rad (unmeasured grasped object)")
    print(f"  ActiveSysId next    : {so.selected_next_experiment} (EIG={so.selected_next_eig_nats:.3f} nats)")
    print()
    print(f"[Dataset 2] Real Acoustic Grand Piano — {pi.dataset_id} ({pi.license})")
    print(
        f"  Recovered physics   : f0={pi.recovered_f0_hz:.3f} Hz (A4={pi.implied_a4_tuning_hz:.2f} Hz), "
        f"B={pi.recovered_inharmonicity_B:.6f}, zeta={pi.recovered_fundamental_damping_ratio_zeta:.6f}"
    )
    print(
        f"  Held-out partial f  : {pi.held_out_partial_freq_rmse_before_hz:.4f} -> "
        f"{pi.held_out_partial_freq_rmse_after_hz:.4f} Hz "
        f"({pi.held_out_partial_freq_rmse_reduction_pct:.1f}% reduction)"
    )
    print(
        f"  Held-out spectrum   : {pi.held_out_spectral_db_rms_before:.2f} -> "
        f"{pi.held_out_spectral_db_rms_after:.2f} dB RMS"
    )
    print(
        f"  Held-out decay err  : {pi.held_out_decay_abs_error_before_s_inv:.4f} -> "
        f"{pi.held_out_decay_abs_error_after_s_inv:.4f} s^-1"
    )
    print(
        f"  IndepEval loss      : {pi.independent_evaluator_loss_before:.2f} -> "
        f"{pi.independent_evaluator_loss_after:.2f}"
    )
    print(f"  ActiveSysId next    : {pi.selected_next_experiment} (EIG={pi.selected_next_eig_nats:.3f} nats)")
    print()
    print(f"Saved report -> {args.output}")


if __name__ == "__main__":
    main()
