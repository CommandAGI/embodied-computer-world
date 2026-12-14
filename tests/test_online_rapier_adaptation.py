"""Tests for Live 240 Hz Rapier3D WASM SimEngine Mid-Episode Online UKF/EnKF Adaptation.

Verifies `sim_host/online_rapier_adaptation.mjs` directly wiring upstream CommandAGI
`SimEngine` (`@dimforge/rapier3d-compat` @ 240 Hz) + `OnlineUKFAdapter` + `OnlineEnKFAdapter`:

  1. Scenario 1 (`payload_pickup_ukf`): Real 1.2 kg physical rigid body lands on a moving
     1.0 kg Rapier3D vertical prismatic carriage at t = 1.50 s and rides in continuous
     Rapier3D contact. Online UKF detects the load jump via chi-square NIS in < 0.25 s,
     converges to ~2.20 kg, preserves SPD covariance, and dramatically reduces post-pickup
     closed-loop tracking RMSE vs an unadapted baseline controller.
  2. Scenario 2 (`friction_shift_enkf`): Real 1.8 kg Rapier3D dynamic sled slides under
     gravity over a fixed track whose live Rapier3D collider friction shifts 0.20 -> 0.55
     at t = 1.50 s. Online 48-member EnKF detects the contact friction shift, tracks mu -> 0.55,
     and substantially reduces closed-loop tracking RMSE vs an unadapted baseline controller.
  3. Determinism across repeated runs and consistency of `benchmarks/results/online_rapier_adaptation.json`.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest


REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPT_PATH = REPO_ROOT / "sim_host" / "online_rapier_adaptation.mjs"
RESULT_JSON_PATH = REPO_ROOT / "benchmarks" / "results" / "online_rapier_adaptation.json"


def _node_bin() -> str:
    node = os.environ.get("ECW_NODE_BIN") or shutil.which("node")
    if not node:
        raise RuntimeError("Node.js (>=18) is required to run online_rapier_adaptation.mjs")
    return node


def _run_online_adaptation(cmd: str = "run_all", payload: dict[str, Any] | None = None) -> dict[str, Any]:
    argv = [_node_bin(), str(SCRIPT_PATH), "--cmd", cmd]
    if payload is not None:
        argv.extend(["--payload", json.dumps(payload)])
    proc = subprocess.run(
        argv,
        capture_output=True,
        text=True,
        timeout=60.0,
        cwd=str(REPO_ROOT),
        check=False,
    )
    stdout = proc.stdout.strip()
    assert stdout, f"online_rapier_adaptation.mjs produced no output (rc={proc.returncode}): {proc.stderr}"
    res = json.loads(stdout.splitlines()[-1])
    assert res.get("ok") is True, f"online_rapier_adaptation.mjs error: {res}"
    return dict(res["result"])


@pytest.fixture(scope="module")
def online_adaptation_report() -> dict[str, Any]:
    return _run_online_adaptation("run_all")


def test_scenario1_live_rapier_payload_pickup_ukf(online_adaptation_report: dict[str, Any]) -> None:
    """Mid-episode +1.2 kg Rapier3D rigid-body payload pickup detected & adapted live by OnlineUKFAdapter."""
    s1 = online_adaptation_report["scenarios"]["payload_pickup_ukf"]
    cfg = s1["config"]
    base = s1["baseline"]
    adap = s1["adapted"]
    comp = s1["comparison"]
    diag = adap["ukf_diagnostics"]

    assert cfg["sim_hz"] == 240
    assert cfg["filter_hz"] == 60
    assert cfg["post_pickup_total_mass_kg"] == pytest.approx(2.2, abs=1e-6)

    # Real Rapier3D payload rides physically on top of the carriage tray in continuous contact
    assert base["mean_payload_tray_contact_gap_mm"] < 2.0
    assert adap["mean_payload_tray_contact_gap_mm"] < 2.0

    # Pre-pickup tracking is already accurate for both controllers
    assert base["pre_pickup_rmse_m"] < 0.02
    assert adap["pre_pickup_rmse_m"] < 0.02

    # NIS detects payload pickup in < 0.25 s and UKF converges accurately near 2.2 kg with SPD preserved
    assert diag["detection_latency_s"] is not None
    assert diag["detection_latency_s"] < 0.25
    assert diag["peak_post_pickup_nis"] > diag["nis_threshold_995"]
    assert diag["regime_shift_count"] >= 1
    assert diag["convergence_10pct_latency_s"] is not None
    assert diag["convergence_10pct_latency_s"] < 0.30
    assert diag["final_mass_rel_error_pct"] < 5.0
    assert diag["spd_preserved"] is True

    # Massive post-pickup closed-loop tracking RMSE and peak sag reduction vs unadapted baseline
    assert comp["post_pickup_rmse_adapted_m"] < comp["post_pickup_rmse_baseline_m"]
    assert comp["post_pickup_rmse_reduction_pct"] > 80.0
    assert comp["settled_rmse_reduction_pct"] > 90.0
    assert comp["peak_sag_reduction_pct"] > 75.0

    # Telemetry trace reflects nominal 1.0 kg before pickup and ~2.2 kg after pickup
    pre_pts = [p for p in adap["trace"] if 0.5 <= p["t"] < 1.45]
    post_pts = [p for p in adap["trace"] if p["t"] >= 2.2]
    assert len(pre_pts) >= 10 and len(post_pts) >= 15
    assert sum(p["est_mass_kg"] for p in pre_pts) / len(pre_pts) == pytest.approx(1.0, abs=0.12)
    assert sum(p["est_mass_kg"] for p in post_pts) / len(post_pts) == pytest.approx(2.2, abs=0.12)


def test_scenario2_live_rapier_friction_shift_enkf(online_adaptation_report: dict[str, Any]) -> None:
    """Mid-episode Rapier3D collider friction shift (0.20 -> 0.55) tracked & compensated live by OnlineEnKFAdapter."""
    s2 = online_adaptation_report["scenarios"]["friction_shift_enkf"]
    cfg = s2["config"]
    base = s2["baseline"]
    adap = s2["adapted"]
    comp = s2["comparison"]
    diag = adap["enkf_diagnostics"]

    assert cfg["sim_hz"] == 240
    assert cfg["mu_initial"] == pytest.approx(0.20, abs=1e-6)
    assert cfg["mu_shifted"] == pytest.approx(0.55, abs=1e-6)
    assert adap["live_rapier_collider_mu_final"] == pytest.approx(0.55, abs=1e-3)
    assert base["live_rapier_collider_mu_final"] == pytest.approx(0.55, abs=1e-3)

    # EnKF detects mid-episode Rapier3D friction jump and converges accurately near 0.55
    assert diag["detection_latency_s"] is not None
    assert diag["detection_latency_s"] < 0.30
    assert diag["regime_shift_count"] >= 1
    assert diag["convergence_12pct_latency_s"] is not None
    assert diag["convergence_12pct_latency_s"] < 0.45
    assert diag["settled_mu_rel_error_pct"] < 8.0

    # Closed-loop tracking RMSE improves dramatically after friction shift vs unadapted baseline
    assert comp["post_shift_rmse_adapted_m"] < comp["post_shift_rmse_baseline_m"]
    assert comp["post_shift_rmse_reduction_pct"] > 60.0
    assert comp["settled_rmse_reduction_pct"] > 75.0
    assert comp["peak_err_reduction_pct"] > 50.0

    # Telemetry trace reflects ~0.20 before shift and ~0.55 after shift
    pre_pts = [p for p in adap["trace"] if 0.5 <= p["t"] < 1.45]
    post_pts = [p for p in adap["trace"] if p["t"] >= 2.2]
    assert len(pre_pts) >= 10 and len(post_pts) >= 15
    assert sum(p["est_mu"] for p in pre_pts) / len(pre_pts) == pytest.approx(0.20, abs=0.05)
    assert sum(p["est_mu"] for p in post_pts) / len(post_pts) == pytest.approx(0.55, abs=0.05)


def test_online_rapier_adaptation_determinism_and_saved_artifact(
    online_adaptation_report: dict[str, Any],
) -> None:
    """Repeated seeded runs produce identical metrics and saved JSON artifact matches schema."""
    repeat = _run_online_adaptation("run_all")
    assert repeat["summary"] == online_adaptation_report["summary"]

    assert RESULT_JSON_PATH.is_file()
    saved = json.loads(RESULT_JSON_PATH.read_text(encoding="utf-8"))
    assert saved["evaluation_kind"] == "live_online_rapier3d_adaptation"
    assert saved["summary"]["payload_pickup_post_rmse_reduction_pct"] > 80.0
    assert saved["summary"]["friction_shift_post_rmse_reduction_pct"] > 60.0
    assert saved["scenarios"]["payload_pickup_ukf"]["adapted"]["ukf_diagnostics"]["spd_preserved"] is True
    assert saved["scenarios"]["friction_shift_enkf"]["adapted"]["live_rapier_collider_mu_final"] == pytest.approx(
        0.55, abs=1e-3
    )
