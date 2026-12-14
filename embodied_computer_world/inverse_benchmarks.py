"""CLI benchmark runner for the CommandAGI Inverse-Multiphysics & System Identification suite.

Usage:
    python -m embodied_computer_world.inverse_benchmarks --out benchmarks/results/inverse_multiphysics.json
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Sequence

from .inverse_physics import (
    INVERSE_BENCHMARK_IDS,
    VerticalSliceSummary,
    run_full_inverse_multiphysics_suite,
    summarize_benchmark_suite,
)


def _fmt_cond(val: float) -> str:
    if val >= 1e14:
        return "Inf"
    if val >= 1e4:
        return f"{val:.2e}"
    return f"{val:.1f}"


def format_summary_table(report: dict) -> str:
    """Format a crisp plain-text quantitative summary table for terminal output."""
    lines: list[str] = []
    vs = VerticalSliceSummary.from_raw(report["vertical_slice"])
    benches = summarize_benchmark_suite(report["benchmark_suite"])
    r2s = report["real_to_sim_demo"]
    ds = report["digital_sysid_demo"]
    cf = report["coupling_and_fem_audit"]
    sg = report["safety_gate_check"]

    lines.append("=" * 98)
    lines.append("CommandAGI Inverse-Multiphysics & System Identification Suite (evaluation_kind=synthetic_recovery)")
    lines.append("=" * 98)
    lines.append(
        f"Vertical Slice (Rapier3D WASM SimEngine) [{vs.elapsed_ms:.0f} ms] | Selected: {vs.selected_experiment_id}"
    )
    lines.append(
        f"  Rel-RMSE: {vs.passive_rel_rmse * 100:.2f}% -> {vs.active_rel_rmse * 100:.2f}% | "
        f"Cond(F): {_fmt_cond(vs.passive_norm_cond)} -> {_fmt_cond(vs.active_norm_cond)} | "
        f"Held-out Loss: {vs.passive_held_out_loss:.2f} -> {vs.active_held_out_loss:.4f} | "
        f"Var Red: {vs.posterior_trace_reduction_pct:.2f}%"
    )
    lines.append(
        f"  Isolation intact={vs.authoritative_state_intact} | Anti-leakage={vs.anti_leakage_refused} | "
        f"Approval gate={vs.workbench_unapproved_unchanged} | Replay exact={vs.workbench_replay_reproducible} | "
        f"Export verified={vs.workbench_validation_verified}"
    )
    lines.append("-" * 98)
    lines.append(
        f"{'Suite':<30} {'EIG(nat)':>9} {'Clean RMSE (P->A)':>19} {'Noisy RMSE (P->A)':>19} {'HeldOut Loss (P->A)':>21} {'ms':>6}"
    )
    lines.append("-" * 98)
    for b in benches:
        c = b.clean
        n = b.noisy_incomplete
        label = f"{b.suite_letter}. {b.benchmark_id}"
        clean_rmse = f"{c.passive_rel_rmse * 100:5.2f}%->{c.active_rel_rmse * 100:5.2f}%"
        noisy_rmse = f"{n.passive_rel_rmse * 100:5.2f}%->{n.active_rel_rmse * 100:5.2f}%"
        ho_loss = f"{c.passive_held_out_loss:7.1f}->{c.active_held_out_loss:6.2f}"
        lines.append(
            f"{label:<30} {c.selected_eig_nats:9.2f} {clean_rmse:>19} {noisy_rmse:>19} {ho_loss:>21} {b.elapsed_ms:6.0f}"
        )
    lines.append("-" * 98)
    lines.append(
        f"Real-to-Sim: MCAP={r2s['mcap']['message_count']} msgs ({r2s['mcap']['byte_length']} B), "
        f"LeRobot={r2s['lerobot']['frame_count']} frames, "
        f"SE(3) axis err={r2s['articulation_recovery']['axis_error_deg']:.3f} deg, "
        f"visualOnlyWarning={r2s['visual_collision_separation']['visual_only_warning']}"
    )
    lines.append(
        f"Digital+Phys SysID: hidden_err={ds['digital_sysid']['hidden_error_discovered']}, "
        f"contract_ok={ds['digital_sysid']['contract_verification_passed']}, "
        f"held_out_acc={ds['digital_sysid']['independent_validation']['accuracy']:.2f}, "
        f"anti_leak={ds['digital_sysid']['anti_leakage_refused']}, "
        f"phys_rmse={ds['physical_sysid']['independent_physical_rmse']:.4f}"
    )
    lines.append(
        f"FEM & Coupling Audit: graph_valid={cf['coupling_graph_audit']['valid']} "
        f"({cf['coupling_graph_audit']['edgeCount']} edges), "
        f"beam_max_err={cf['beam_fem']['max_rel_error_pct']:.4f}%, "
        f"tet3d_err={cf['tet_3d_fem']['longitudinal_bar']['rel_error_pct']:.4f}%, "
        f"passivity_ok={cf['modal_passivity']['undamped_energy_conservation']['passed'] and cf['modal_passivity']['damped_forced_newmark_passivity']['passed']}"
    )
    lines.append(
        f"Safety Gate: no_auth_refused={sg['refused_missing_authorization']['refused']}, "
        f"no_estop_refused={sg['refused_unverified_estop']['refused']}, "
        f"over_force_refused={sg['refused_force_exceeded']['refused']}, "
        f"authorized_ok={sg['authorized_physical_execution']['status'] == 'executed'}"
    )
    lines.append("=" * 98)
    return "\n".join(lines)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Run the CommandAGI inverse-multiphysics vertical slice and A–E benchmark suites."
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=Path("benchmarks/results/inverse_multiphysics.json"),
        help="Output JSON report path (default: benchmarks/results/inverse_multiphysics.json).",
    )
    parser.add_argument(
        "--benchmarks",
        nargs="*",
        choices=list(INVERSE_BENCHMARK_IDS),
        default=None,
        help="Optional subset of benchmark IDs to run (defaults to all 5: A–E).",
    )
    args = parser.parse_args(argv)

    t0 = time.perf_counter()
    report = run_full_inverse_multiphysics_suite(benchmarks=args.benchmarks)
    report["total_wall_seconds"] = round(time.perf_counter() - t0, 4)

    out_path: Path = args.out
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    print(format_summary_table(report))
    print(f"Wrote report to {out_path.resolve()} in {report['total_wall_seconds']:.2f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
