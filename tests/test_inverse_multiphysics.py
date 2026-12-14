"""Comprehensive pytest suite for CommandAGI Inverse-Multiphysics & System Identification.

Directly exercises the downstream Python wrapper (`embodied_computer_world.inverse_physics`)
and Node ESM bridge (`sim_host/inverse_bridge.mjs`) consuming upstream CommandAGI core
modules (ZERO duplicated physics/acoustics/FEM/optimization in Python).
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from embodied_computer_world import (
    INVERSE_BENCHMARK_IDS,
    InverseBridgeClient,
    VerticalSliceSummary,
    run_full_inverse_multiphysics_suite,
    summarize_benchmark_suite,
)
from embodied_computer_world.inverse_benchmarks import format_summary_table, main as cli_main


@pytest.fixture(scope="module")
def full_suite_report() -> dict:
    """Run the entire inverse-multiphysics suite once over a single persistent bridge process."""
    return run_full_inverse_multiphysics_suite()


# ---------------------------------------------------------------------------
# 1. Section 14 Flagship Vertical Slice (Real Rapier3D WASM SimEngine)
# ---------------------------------------------------------------------------


def test_vertical_slice_real_rapier_active_sysid_and_workbench(full_suite_report: dict) -> None:
    vs = full_suite_report["vertical_slice"]
    summary = VerticalSliceSummary.from_raw(vs)

    # Provenance & zero mutation of base scene
    assert vs["evaluation_kind"] == "synthetic_recovery"
    assert "Rapier3D" in vs["physics_engine"] or "rapier3d" in vs["physics_engine"].lower()
    assert vs["scene_parameterization"]["base_scene_mutated"] is False
    assert vs["observation_store"]["raw_immutable_under_annotation"] is True

    # Zero contamination of authoritative SimEngine state (snapshot-isolated)
    iso = vs["authoritative_state_isolation"]
    assert iso["intact_after_passive"] is True
    assert iso["intact_after_active"] is True
    assert summary.authoritative_state_intact is True

    # Stage 1 passive free-release exposes exact (m, k, c) scaling degeneracy
    p_ident = vs["passive_stage"]["identifiability"]
    assert p_ident["normalized_condition_number"] > 1e5
    assert len(p_ident["degenerate_directions"]) >= 1

    # Stage 2 ActiveSysIdPlanner (computeFisherEIG) picks controlled force load over redundant release
    plan = vs["active_planning"]
    assert plan["selected_family"] == "controlled_load_stiffness"
    assert plan["selected_experiment_id"] != "redundant_free_release_2"
    ranked = {c["id"]: c for c in plan["ranked_candidates"]}
    assert ranked[plan["selected_experiment_id"]]["eig_nats"] > ranked["redundant_free_release_2"]["eig_nats"] * 3.0
    assert plan["execution_provenance"]["evidenceKind"] == "synthetic_recovery"
    assert plan["execution_provenance"]["isSynthetic"] is True
    assert plan["execution_provenance"]["isEmpirical"] is False
    assert plan["safety_gate_refused_unauthorized_physical"] is True

    # Stage 3 active posterior collapses uncertainty, condition number, parameter error, and held-out loss
    a_ident = vs["active_stage"]["identifiability"]
    assert a_ident["normalized_condition_number"] < 1e3
    assert p_ident["normalized_condition_number"] / a_ident["normalized_condition_number"] > 1e4
    assert vs["improvements"]["posterior_trace_reduction_pct"] > 95.0
    assert vs["active_stage"]["recovery"]["relative_rmse"] < 0.02
    assert vs["active_stage"]["recovery"]["relative_rmse"] < vs["passive_stage"]["recovery"]["relative_rmse"] * 0.1
    assert vs["active_stage"]["held_out_mean_loss"] < vs["passive_stage"]["held_out_mean_loss"] * 0.01

    # Registry provenance upgraded honestly to 'inferred' (never 'measured')
    for prov in vs["active_stage"]["registry_provenance"].values():
        assert prov == "inferred"

    # Stage 4 anti-leakage guard verified
    assert vs["anti_leakage_guard"]["refused"] is True

    # Stage 5 InverseWorkbenchSession approval gate, deterministic replay, and calibrated world export
    wb = vs["workbench"]
    assert wb["authoritative_unchanged_before_approval"] is True
    assert wb["unapproved_scene_still_has_prior_mass"] is True
    assert wb["run_id"] in wb["unapproved_excluded_pending_runs"]
    assert len(wb["approval_certificate_digest"]) == 64
    assert wb["approved_revision"] == 2
    assert wb["authoritative_changed_after_approval"] is True
    assert wb["replay_reproducible"] is True
    assert wb["replay_digest_match"] is True
    assert wb["replay_max_param_diff"] == 0
    assert wb["exported_validation_verified"] is True
    assert len(wb["exported_world_digest"]) == 64


# ---------------------------------------------------------------------------
# 2. All 5 Inverse-Multiphysics Benchmark Suites (Section 10 A–E)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("bench_id", INVERSE_BENCHMARK_IDS)
def test_all_five_benchmarks_clean_noisy_ablation_and_protocols(
    full_suite_report: dict,
    bench_id: str,
) -> None:
    suite = full_suite_report["benchmark_suite"]
    assert bench_id in suite["benchmarks"]
    raw = suite["benchmarks"][bench_id]

    # Required provenance & empirical protocol distinction
    assert raw["evaluation_kind"] == "synthetic_recovery"
    proto = raw["empirical_calibration_protocol"]
    assert "synthetic_recovery" in proto["distinction_note"]
    assert len(proto["sensors"]) >= 3
    assert proto["safety_envelope"]["emergency_stop_required"] is True
    assert len(proto["steps"]) >= 3
    assert len(raw["identifiability_warnings"]) >= 1
    assert len(raw["negative_results"]) >= 1

    # Clean variant: active EIG beats passive-only on recovery, held-out loss, and EIG vs redundant
    clean = raw["clean_variant"]
    assert clean["evidence_kind"] == "synthetic_recovery"
    assert clean["anti_leakage_refused"] is True
    assert clean["selected_eig_nats"] > clean["redundant_eig_nats"]
    assert clean["active_eig"]["recovery"]["relative_rmse"] < clean["passive_only"]["recovery"]["relative_rmse"]
    assert clean["active_eig"]["held_out_loss"] < clean["passive_only"]["held_out_loss"]
    assert clean["active_eig"]["recovery"]["relative_rmse"] < 0.03

    # Noisy / incomplete-modality variant: active EIG still demonstrably beats passive-only
    noisy = raw["noisy_incomplete_variant"]
    assert noisy["evidence_kind"] == "synthetic_recovery"
    assert noisy["anti_leakage_refused"] is True
    assert noisy["active_eig"]["recovery"]["relative_rmse"] < noisy["passive_only"]["recovery"]["relative_rmse"]
    assert noisy["active_eig"]["held_out_loss"] < noisy["passive_only"]["held_out_loss"]


def test_benchmark_specific_physics_invariants(full_suite_report: dict) -> None:
    benches = full_suite_report["benchmark_suite"]["benchmarks"]

    # Benchmark C includes real MCAP v0 round-trip + SE(3) drawer articulation recovery
    art = benches["articulated_cabinet_drawer"]["mcap_real_to_sim_articulation"]
    assert art["mcap_magic_valid"] is True
    assert art["mcap_messages_roundtripped"] >= 20
    assert art["inferred_joint_type"] == "prismatic"
    assert art["axis_error_deg"] < 2.0

    # Benchmark E verifies reverse-polarity LED stays OFF and exact pipette volume conservation
    ds_checks = benches["scientific_industrial"]["clean_variant"]["downstream_checks"]
    assert ds_checks["reverse_polarity_led_stays_off"] is True
    assert ds_checks["pipette_exact_volume_conservation"] is True

    # Typed summary helper covers all 5 suites A–E
    summaries = summarize_benchmark_suite(full_suite_report["benchmark_suite"])
    assert len(summaries) == 5
    assert {s.suite_letter for s in summaries} == {"A", "B", "C", "D", "E"}
    assert all(s.has_empirical_protocol for s in summaries)


# ---------------------------------------------------------------------------
# 3. Anti-Leakage / Non-Self-Referential Evaluation Refusal
# ---------------------------------------------------------------------------


def test_anti_leakage_refused_everywhere(full_suite_report: dict) -> None:
    assert full_suite_report["vertical_slice"]["anti_leakage_guard"]["refused"] is True
    assert "Self-referential evaluation refused" in full_suite_report["vertical_slice"]["anti_leakage_guard"]["message"]
    assert full_suite_report["digital_sysid_demo"]["digital_sysid"]["anti_leakage_refused"] is True
    for raw in full_suite_report["benchmark_suite"]["benchmarks"].values():
        assert raw["clean_variant"]["anti_leakage_refused"] is True
        assert raw["noisy_incomplete_variant"]["anti_leakage_refused"] is True


# ---------------------------------------------------------------------------
# 4. Real-to-Sim MCAP + LeRobot + SE(3) + Visual/Collision Separation
# ---------------------------------------------------------------------------


def test_real_to_sim_mcap_lerobot_articulation_and_splat_warning(full_suite_report: dict) -> None:
    r2s = full_suite_report["real_to_sim_demo"]

    assert r2s["mcap"]["magic_valid"] is True
    assert r2s["mcap"]["message_count"] == 24
    assert r2s["mcap"]["byte_length"] > 500

    assert r2s["lerobot"]["format"] == "lerobot-v2"
    assert r2s["lerobot"]["frame_count"] == 24
    assert r2s["lerobot"]["provenance_evidence_kind"] == "empirical_calibration"

    art = r2s["articulation_recovery"]
    assert art["inferred_type"] == "prismatic"
    assert art["axis_error_deg"] < 1.0
    assert art["travel_error_m"] < 0.005

    assert r2s["scene_validation"]["physical_integrity_passed"] is True
    assert r2s["scene_validation"]["constraint_count"] == 1

    vc = r2s["visual_collision_separation"]
    assert vc["visual_only_warning"] is True
    assert vc["splat_mechanically_validated"] is False
    assert vc["splat_collision_validated"] is False
    assert any(w["bodyId"] == "plant-splat-prop" and w["visualKind"] == "gaussian_splat" for w in vc["warnings"])
    assert r2s["active_acquisition_proposals"]["count"] >= 1


# ---------------------------------------------------------------------------
# 5. Generalized FEM Modal Accuracy (<0.5%), Passivity, and Coupling Graph Audit
# ---------------------------------------------------------------------------


def test_coupling_graph_fem_accuracy_and_modal_passivity(full_suite_report: dict) -> None:
    cf = full_suite_report["coupling_and_fem_audit"]

    # Authoritative multiphysics coupling graph audit
    audit = cf["coupling_graph_audit"]
    assert audit["valid"] is True
    assert audit["edgeCount"] >= 8
    assert audit["unitViolations"] == []
    assert audit["passivityViolations"] == []
    assert audit["unverifiedBidirectionalEdges"] == []

    # Euler-Bernoulli cantilever beam FEM (<0.5% on modes 1, 2, 3)
    beam = cf["beam_fem"]
    assert beam["converged"] is True
    assert beam["orthogonality_error_m"] < 1e-10
    assert beam["eigen_residual_max"] < 1e-9
    assert beam["max_rel_error_pct"] < 0.5
    assert all(m["rel_error_pct"] < 0.5 for m in beam["modes"])

    # 3D tetrahedral FEM (<0.5% analytical longitudinal bar + exact volume/orthogonality on 3D prism)
    tet_bar = cf["tet_3d_fem"]["longitudinal_bar"]
    assert tet_bar["rel_error_pct"] < 0.5
    assert tet_bar["orthogonality_error_m"] < 1e-10
    assert tet_bar["eigen_residual_max"] < 1e-10

    tet_prism = cf["tet_3d_fem"]["cantilever_prism_3d"]
    assert tet_prism["volume_rel_error"] < 1e-12
    assert tet_prism["orthogonality_error_m"] < 1e-10
    assert tet_prism["eigen_residual_max"] < 1e-9
    assert tet_prism["physical_bending_order_ok"] is True

    # Strict modal passivity and undamped energy conservation
    undamped = cf["modal_passivity"]["undamped_energy_conservation"]
    assert undamped["passed"] is True
    assert undamped["max_relative_energy_drift"] < 1e-10

    damped = cf["modal_passivity"]["damped_forced_newmark_passivity"]
    assert damped["passed"] is True
    assert damped["max_violation_j"] <= 1e-12
    assert damped["total_dissipated_j"] > 0.0


# ---------------------------------------------------------------------------
# 6. Unified Physical + Digital Transition SysID
# ---------------------------------------------------------------------------


def test_unified_digital_and_physical_transition_sysid(full_suite_report: dict) -> None:
    ds = full_suite_report["digital_sysid_demo"]

    dig = ds["digital_sysid"]
    assert dig["active_queries_proposed"] >= 1
    assert dig["counterexamples_found"] >= 1
    assert dig["hidden_error_discovered"] is True
    assert dig["contract_rule_count"] >= 5
    assert dig["contract_verification_passed"] is True
    assert dig["independent_validation"]["passed"] is True
    assert dig["independent_validation"]["accuracy"] == 1.0
    assert dig["independent_validation"]["leakage_checked"] is True
    assert dig["anti_leakage_refused"] is True

    phys = ds["physical_sysid"]
    assert abs(phys["posterior_mean"]["k"] - phys["truth_params"]["k"]) < 0.05
    assert phys["independent_validation_passed"] is True
    assert phys["independent_physical_rmse"] < 1e-4

    assert ds["coupled_bridge"]["domain"] == "coupled"
    assert ds["coupled_bridge"]["predicted_digital_screen"] == "error_modal"
    assert ds["domain_separation"]["digital_rejected_numeric_vector"] is True
    assert ds["domain_separation"]["physical_rejected_gui_state"] is True


# ---------------------------------------------------------------------------
# 7. Physical Safety Authorization Gate + Persistent Client + CLI Output
# ---------------------------------------------------------------------------


def test_physical_safety_authorization_gate_refusals(full_suite_report: dict) -> None:
    sg = full_suite_report["safety_gate_check"]
    assert sg["refused_missing_authorization"]["refused"] is True
    assert sg["refused_unverified_estop"]["refused"] is True
    assert sg["refused_force_exceeded"]["refused"] is True
    assert sg["refused_workspace_violation"]["refused"] is True

    assert sg["authorized_physical_execution"]["status"] == "executed"
    assert sg["authorized_physical_execution"]["evidence_kind"] == "empirical_calibration"
    assert sg["authorized_physical_execution"]["safety_verified"] is True

    assert sg["simulated_execution"]["status"] == "executed"
    assert sg["simulated_execution"]["evidence_kind"] == "synthetic_recovery"
    assert sg["simulated_execution"]["is_synthetic"] is True
    assert sg["simulated_execution"]["is_empirical"] is False


def test_persistent_bridge_client_ping_and_cli_json_export(tmp_path: Path, full_suite_report: dict) -> None:
    with InverseBridgeClient() as client:
        pong = client.call("ping")
        assert pong["pong"] is True

    table = format_summary_table(full_suite_report)
    assert "Vertical Slice" in table
    assert "A. keyboard_mouse" in table
    assert "E. scientific_industrial" in table

    out_file = tmp_path / "inverse_subset.json"
    rc = cli_main(["--out", str(out_file), "--benchmarks", "scientific_industrial"])
    assert rc == 0
    written = json.loads(out_file.read_text(encoding="utf-8"))
    assert written["evaluation_kind"] == "synthetic_recovery"
    assert "scientific_industrial" in written["benchmark_suite"]["benchmarks"]
