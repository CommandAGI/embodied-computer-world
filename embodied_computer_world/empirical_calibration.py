"""Typed Python bridge to CommandAGI's Real Empirical Data Calibration Pipeline.

Wraps `sim_host/empirical_calibration_bridge.mjs` over Node.js subprocess JSON-RPC,
directly executing upstream CommandAGI core modules (`importLeRobotEpisode`,
`encodeMcapBuffer`, `parseMcapBuffer`, `ObservationStore`, `AnnotationLayer`,
`MultimodalObjective`, `jointTrackingResidual`, `spectralAcousticResidual`,
`InversePhysicsEngine`, `IndependentEvaluator`, `analyzeIdentifiability`,
`ActiveSysIdPlanner`, `ExperimentExecutor`, `CoupledPianoAcousticModel`,
`stringModes`, `StribeckFrictionModel`) against genuine cached open-license
real-world empirical datasets:

  1. Real SO-100 6-DoF Physical Robot Manipulator (`lerobot/svla_so100_pickplace`, Apache-2.0)
  2. Real Trossen ALOHA ViperX-300S 7-DoF Dynamixel Manipulator (`lerobot/aloha_static_coffee`, MIT)
  3. Real Recorded Acoustic Yamaha C5 Grand Piano (`sfzinstruments/SalamanderGrandPiano`, CC-BY-3.0)

All outputs carry `evaluation_kind: "empirical_calibration"` (distinct from synthetic recovery),
explicit SHA-256 dataset provenance verification, anti-leakage guard verification, multi-chain
parallel Bayesian MCMC diagnostics (split Gelman-Rubin R-hat & bulk ESS via `ParallelInversePool`),
and honest cross-platform `unmodeled_dynamics_gap` residual floors.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any


EMPIRICAL_DATASET_KEYS: tuple[str, ...] = (
    "so100_robot_manipulator",
    "aloha_viperx_manipulator",
    "salamander_yamaha_c5_piano",
)


def _find_empirical_bridge_script() -> Path:
    """Locate `sim_host/empirical_calibration_bridge.mjs`."""
    pkg_dir = Path(__file__).resolve().parent
    candidates = [
        pkg_dir.parent / "sim_host" / "empirical_calibration_bridge.mjs",
        Path.cwd() / "sim_host" / "empirical_calibration_bridge.mjs",
    ]
    env_override = os.environ.get("ECW_EMPIRICAL_BRIDGE_SCRIPT")
    if env_override:
        candidates.insert(0, Path(env_override))
    for path in candidates:
        if path.is_file():
            return path
    raise FileNotFoundError(
        "Could not locate sim_host/empirical_calibration_bridge.mjs. "
        "Ensure you are inside the embodied-computer-world repository."
    )


def default_empirical_data_dir() -> Path:
    """Return the default `benchmarks/empirical_data` directory."""
    pkg_dir = Path(__file__).resolve().parent
    candidates = [
        pkg_dir.parent / "benchmarks" / "empirical_data",
        Path.cwd() / "benchmarks" / "empirical_data",
    ]
    env_override = os.environ.get("ECW_EMPIRICAL_DATA_DIR")
    if env_override:
        candidates.insert(0, Path(env_override))
    for path in candidates:
        if path.is_dir():
            return path
    return pkg_dir.parent / "benchmarks" / "empirical_data"


def _find_node_binary() -> str:
    node = os.environ.get("ECW_NODE_BIN") or shutil.which("node")
    if not node:
        raise RuntimeError(
            "Node.js (>=18) is required to run CommandAGI empirical calibration bridge. "
            "Install Node.js or set ECW_NODE_BIN."
        )
    return node


def verify_local_manifest_sha256(data_dir: Path | str | None = None) -> dict[str, Any]:
    """Verify SHA-256 checksums of all cached empirical data files in Python (100% offline)."""
    root = Path(data_dir) if data_dir is not None else default_empirical_data_dir()
    manifest_path = root / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    checks: list[dict[str, Any]] = []

    so100 = manifest["datasets"]["so100_robot_manipulator"]
    so100_path = root / so100["local_file"]
    actual_so100 = hashlib.sha256(so100_path.read_bytes()).hexdigest()
    checks.append(
        {
            "file": so100["local_file"],
            "expected_sha256": so100["local_sha256"],
            "actual_sha256": actual_so100,
            "matched": actual_so100 == so100["local_sha256"],
            "bytes": so100_path.stat().st_size,
        }
    )

    if "aloha_viperx_manipulator" in manifest["datasets"]:
        aloha = manifest["datasets"]["aloha_viperx_manipulator"]
        aloha_path = root / aloha["local_file"]
        actual_aloha = hashlib.sha256(aloha_path.read_bytes()).hexdigest()
        checks.append(
            {
                "file": aloha["local_file"],
                "expected_sha256": aloha["local_sha256"],
                "actual_sha256": actual_aloha,
                "matched": actual_aloha == aloha["local_sha256"],
                "bytes": aloha_path.stat().st_size,
            }
        )

    piano = manifest["datasets"]["salamander_yamaha_c5_piano"]
    for sample in piano["samples"]:
        sp = root / sample["local_file"]
        actual = hashlib.sha256(sp.read_bytes()).hexdigest()
        checks.append(
            {
                "file": sample["local_file"],
                "expected_sha256": sample["local_sha256"],
                "actual_sha256": actual,
                "matched": actual == sample["local_sha256"],
                "bytes": sp.stat().st_size,
            }
        )

    all_matched = all(c["matched"] for c in checks)
    return {
        "data_dir": str(root),
        "integrity_verified": all_matched,
        "total_bytes": sum(c["bytes"] for c in checks),
        "verified_files": checks,
        "manifest": manifest,
    }


@dataclass(frozen=True)
class So100CalibrationSummary:
    """Compact typed summary for the real SO-100 6-DoF physical robot empirical calibration."""

    evaluation_kind: str
    dataset_id: str
    license: str
    elapsed_ms: float
    mcap_magic_valid: bool
    mcap_messages_roundtripped: int
    anti_leakage_refused: bool
    held_out_arm_5dof_rmse_before_rad: float
    held_out_arm_5dof_rmse_after_rad: float
    held_out_arm_5dof_rmse_reduction_pct: float
    held_out_all_6dof_rmse_before_rad: float
    held_out_all_6dof_rmse_after_rad: float
    held_out_all_6dof_rmse_reduction_pct: float
    independent_evaluator_loss_before: float
    independent_evaluator_loss_after: float
    selected_next_experiment: str
    selected_next_eig_nats: float
    gripper_contact_residual_floor_rad: float
    mcmc_max_split_rhat_identified: float | None = None
    mcmc_min_bulk_ess_identified: float | None = None

    @property
    def held_out_improved(self) -> bool:
        return (
            self.held_out_arm_5dof_rmse_after_rad < self.held_out_arm_5dof_rmse_before_rad
            and self.held_out_all_6dof_rmse_after_rad < self.held_out_all_6dof_rmse_before_rad
            and self.independent_evaluator_loss_after < self.independent_evaluator_loss_before
        )

    @classmethod
    def from_raw(cls, raw: dict[str, Any]) -> So100CalibrationSummary:
        prov = raw["dataset_provenance"]
        r2s = raw["real_to_sim_ingestion"]
        m = raw["metrics"]
        act = raw["active_next_experiment_proposals"]
        gap = raw["unmodeled_dynamics_gap"]
        pjc = raw.get("per_joint_calibration", {})
        mcs = [
            pjc[j]["mcmc_posterior"]
            for j in ("main_shoulder_pan", "main_shoulder_lift")
            if j in pjc and pjc[j].get("mcmc_posterior") and "max_split_rhat_identified" in pjc[j]["mcmc_posterior"]
        ]
        max_rhat = max(float(mc["max_split_rhat_identified"]) for mc in mcs) if mcs else None
        min_ess = min(float(mc["min_bulk_ess_identified"]) for mc in mcs) if mcs else None
        return cls(
            evaluation_kind=str(raw["evaluation_kind"]),
            dataset_id=str(prov["dataset_id"]),
            license=str(prov["license"]),
            elapsed_ms=float(raw["elapsed_ms"]),
            mcap_magic_valid=bool(r2s["mcap_magic_valid"]),
            mcap_messages_roundtripped=int(r2s["mcap_messages_roundtripped"]),
            anti_leakage_refused=bool(raw["anti_leakage_refused"]),
            held_out_arm_5dof_rmse_before_rad=float(m["held_out_arm_5dof_rmse_before_rad"]),
            held_out_arm_5dof_rmse_after_rad=float(m["held_out_arm_5dof_rmse_after_rad"]),
            held_out_arm_5dof_rmse_reduction_pct=float(m["held_out_arm_5dof_rmse_reduction_pct"]),
            held_out_all_6dof_rmse_before_rad=float(m["held_out_all_6dof_rmse_before_rad"]),
            held_out_all_6dof_rmse_after_rad=float(m["held_out_all_6dof_rmse_after_rad"]),
            held_out_all_6dof_rmse_reduction_pct=float(m["held_out_all_6dof_rmse_reduction_pct"]),
            independent_evaluator_loss_before=float(m["independent_evaluator_loss_before"]),
            independent_evaluator_loss_after=float(m["independent_evaluator_loss_after"]),
            selected_next_experiment=str(act["selected_experiment_id"]),
            selected_next_eig_nats=float(act["selected_eig_nats"]),
            gripper_contact_residual_floor_rad=float(gap["gripper_contact_residual_floor_rad"]),
            mcmc_max_split_rhat_identified=max_rhat,
            mcmc_min_bulk_ess_identified=min_ess,
        )


@dataclass(frozen=True)
class AlohaCalibrationSummary:
    """Compact typed summary for the real Trossen ALOHA ViperX-300S 7-DoF Dynamixel calibration."""

    evaluation_kind: str
    dataset_id: str
    license: str
    elapsed_ms: float
    mcap_magic_valid: bool
    mcap_messages_roundtripped: int
    anti_leakage_refused: bool
    held_out_arm_6dof_rmse_before_rad: float
    held_out_arm_6dof_rmse_after_rad: float
    held_out_arm_6dof_rmse_reduction_pct: float
    held_out_all_7dof_rmse_before_rad: float
    held_out_all_7dof_rmse_after_rad: float
    held_out_all_7dof_rmse_reduction_pct: float
    independent_evaluator_loss_before: float
    independent_evaluator_loss_after: float
    selected_next_experiment: str
    selected_next_eig_nats: float
    gripper_contact_residual_floor_rad: float
    mcmc_max_split_rhat_identified: float | None = None
    mcmc_min_bulk_ess_identified: float | None = None

    @property
    def held_out_improved(self) -> bool:
        return (
            self.held_out_arm_6dof_rmse_after_rad < self.held_out_arm_6dof_rmse_before_rad
            and self.held_out_all_7dof_rmse_after_rad < self.held_out_all_7dof_rmse_before_rad
            and self.independent_evaluator_loss_after < self.independent_evaluator_loss_before
        )

    @classmethod
    def from_raw(cls, raw: dict[str, Any]) -> AlohaCalibrationSummary:
        prov = raw["dataset_provenance"]
        r2s = raw["real_to_sim_ingestion"]
        m = raw["metrics"]
        act = raw["active_next_experiment_proposals"]
        gap = raw["unmodeled_dynamics_gap"]
        pjc = raw.get("per_joint_calibration", {})
        mcs = [
            pjc[j]["mcmc_posterior"]
            for j in ("right_waist", "right_shoulder")
            if j in pjc and pjc[j].get("mcmc_posterior") and "max_split_rhat_identified" in pjc[j]["mcmc_posterior"]
        ]
        max_rhat = max(float(mc["max_split_rhat_identified"]) for mc in mcs) if mcs else None
        min_ess = min(float(mc["min_bulk_ess_identified"]) for mc in mcs) if mcs else None
        return cls(
            evaluation_kind=str(raw["evaluation_kind"]),
            dataset_id=str(prov["dataset_id"]),
            license=str(prov["license"]),
            elapsed_ms=float(raw["elapsed_ms"]),
            mcap_magic_valid=bool(r2s["mcap_magic_valid"]),
            mcap_messages_roundtripped=int(r2s["mcap_messages_roundtripped"]),
            anti_leakage_refused=bool(raw["anti_leakage_refused"]),
            held_out_arm_6dof_rmse_before_rad=float(m["held_out_arm_6dof_rmse_before_rad"]),
            held_out_arm_6dof_rmse_after_rad=float(m["held_out_arm_6dof_rmse_after_rad"]),
            held_out_arm_6dof_rmse_reduction_pct=float(m["held_out_arm_6dof_rmse_reduction_pct"]),
            held_out_all_7dof_rmse_before_rad=float(m["held_out_all_7dof_rmse_before_rad"]),
            held_out_all_7dof_rmse_after_rad=float(m["held_out_all_7dof_rmse_after_rad"]),
            held_out_all_7dof_rmse_reduction_pct=float(m["held_out_all_7dof_rmse_reduction_pct"]),
            independent_evaluator_loss_before=float(m["independent_evaluator_loss_before"]),
            independent_evaluator_loss_after=float(m["independent_evaluator_loss_after"]),
            selected_next_experiment=str(act["selected_experiment_id"]),
            selected_next_eig_nats=float(act["selected_eig_nats"]),
            gripper_contact_residual_floor_rad=float(gap["gripper_contact_residual_floor_rad"]),
            mcmc_max_split_rhat_identified=max_rhat,
            mcmc_min_bulk_ess_identified=min_ess,
        )


@dataclass(frozen=True)
class PianoCalibrationSummary:
    """Compact typed summary for the real Yamaha C5 grand piano acoustic calibration."""

    evaluation_kind: str
    dataset_id: str
    license: str
    elapsed_ms: float
    anti_leakage_refused: bool
    recovered_f0_hz: float
    implied_a4_tuning_hz: float
    recovered_inharmonicity_B: float
    recovered_fundamental_damping_ratio_zeta: float
    held_out_partial_freq_rmse_before_hz: float
    held_out_partial_freq_rmse_after_hz: float
    held_out_partial_freq_rmse_reduction_pct: float
    held_out_spectral_db_rms_before: float
    held_out_spectral_db_rms_after: float
    held_out_decay_abs_error_before_s_inv: float
    held_out_decay_abs_error_after_s_inv: float
    independent_evaluator_loss_before: float
    independent_evaluator_loss_after: float
    selected_next_experiment: str
    selected_next_eig_nats: float
    mcmc_max_split_rhat_identified: float | None = None
    mcmc_min_bulk_ess_identified: float | None = None

    @property
    def held_out_improved(self) -> bool:
        return (
            self.held_out_partial_freq_rmse_after_hz < self.held_out_partial_freq_rmse_before_hz
            and self.held_out_spectral_db_rms_after < self.held_out_spectral_db_rms_before
            and self.held_out_decay_abs_error_after_s_inv < self.held_out_decay_abs_error_before_s_inv
            and self.independent_evaluator_loss_after < self.independent_evaluator_loss_before
        )

    @classmethod
    def from_raw(cls, raw: dict[str, Any]) -> PianoCalibrationSummary:
        prov = raw["dataset_provenance"]
        dp = raw["derived_physical_quantities"]
        m = raw["metrics"]
        act = raw["active_next_experiment_proposals"]
        mc = raw.get("mcmc_posterior") or {}
        max_rhat = float(mc["max_split_rhat_identified"]) if "max_split_rhat_identified" in mc else None
        min_ess = float(mc["min_bulk_ess_identified"]) if "min_bulk_ess_identified" in mc else None
        return cls(
            evaluation_kind=str(raw["evaluation_kind"]),
            dataset_id=str(prov["dataset_id"]),
            license=str(prov["license"]),
            elapsed_ms=float(raw["elapsed_ms"]),
            anti_leakage_refused=bool(raw["anti_leakage_refused"]),
            recovered_f0_hz=float(dp["recovered_f0_hz"]),
            implied_a4_tuning_hz=float(dp["implied_a4_tuning_hz"]),
            recovered_inharmonicity_B=float(dp["recovered_inharmonicity_B"]),
            recovered_fundamental_damping_ratio_zeta=float(dp["recovered_fundamental_damping_ratio_zeta"]),
            held_out_partial_freq_rmse_before_hz=float(m["held_out_partial_freq_rmse_before_hz"]),
            held_out_partial_freq_rmse_after_hz=float(m["held_out_partial_freq_rmse_after_hz"]),
            held_out_partial_freq_rmse_reduction_pct=float(m["held_out_partial_freq_rmse_reduction_pct"]),
            held_out_spectral_db_rms_before=float(m["held_out_spectral_db_rms_before"]),
            held_out_spectral_db_rms_after=float(m["held_out_spectral_db_rms_after"]),
            held_out_decay_abs_error_before_s_inv=float(m["held_out_decay_abs_error_before_s_inv"]),
            held_out_decay_abs_error_after_s_inv=float(m["held_out_decay_abs_error_after_s_inv"]),
            independent_evaluator_loss_before=float(m["independent_evaluator_loss_before"]),
            independent_evaluator_loss_after=float(m["independent_evaluator_loss_after"]),
            selected_next_experiment=str(act["selected_experiment_id"]),
            selected_next_eig_nats=float(act["selected_eig_nats"]),
            mcmc_max_split_rhat_identified=max_rhat,
            mcmc_min_bulk_ess_identified=min_ess,
        )


@dataclass(frozen=True)
class EmpiricalCalibrationSummary:
    """Combined summary across all 3 real-world empirical calibration datasets."""

    evaluation_kind: str
    integrity_verified: bool
    anti_leakage_refused: bool
    elapsed_ms: float
    so100: So100CalibrationSummary
    aloha: AlohaCalibrationSummary
    piano: PianoCalibrationSummary
    mcmc_max_split_rhat_identified: float | None = None
    mcmc_min_bulk_ess_identified: float | None = None

    @classmethod
    def from_raw(cls, raw: dict[str, Any]) -> EmpiricalCalibrationSummary:
        ds = raw["datasets"]
        conv = raw.get("mcmc_convergence_summary") or {}
        max_rhat = (
            float(conv["max_split_rhat_identified_across_all_models"])
            if "max_split_rhat_identified_across_all_models" in conv
            else None
        )
        min_ess = (
            float(conv["min_bulk_ess_identified_across_all_models"])
            if "min_bulk_ess_identified_across_all_models" in conv
            else None
        )
        return cls(
            evaluation_kind=str(raw["evaluation_kind"]),
            integrity_verified=bool(raw["integrity_verified"]),
            anti_leakage_refused=bool(raw["anti_leakage_refused"]),
            elapsed_ms=float(raw["elapsed_ms"]),
            so100=So100CalibrationSummary.from_raw(ds["so100_robot_manipulator"]),
            aloha=AlohaCalibrationSummary.from_raw(ds["aloha_viperx_manipulator"]),
            piano=PianoCalibrationSummary.from_raw(ds["salamander_yamaha_c5_piano"]),
            mcmc_max_split_rhat_identified=max_rhat,
            mcmc_min_bulk_ess_identified=min_ess,
        )


class EmpiricalCalibrationBridgeClient:
    """Persistent newline-delimited JSON-RPC client for `sim_host/empirical_calibration_bridge.mjs`."""

    def __init__(self, script_path: Path | None = None, node_bin: str | None = None) -> None:
        self._script = script_path or _find_empirical_bridge_script()
        self._node = node_bin or _find_node_binary()
        self._proc: subprocess.Popen[str] | None = None
        self._start()

    def _start(self) -> None:
        self._proc = subprocess.Popen(
            [self._node, str(self._script)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
            cwd=str(self._script.parent.parent),
        )
        assert self._proc.stdout is not None
        ready_line = self._proc.stdout.readline()
        if not ready_line:
            err = self._proc.stderr.read() if self._proc.stderr else ""
            raise RuntimeError(f"CommandAGI empirical_calibration_bridge failed to start: {err.strip()}")
        msg = json.loads(ready_line)
        if not msg.get("ready"):
            raise RuntimeError(f"Unexpected startup banner from empirical_calibration_bridge: {msg}")

    def call(self, command: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
        if self._proc is None or self._proc.poll() is not None:
            raise RuntimeError("CommandAGI empirical_calibration_bridge process is not running.")
        assert self._proc.stdin is not None and self._proc.stdout is not None
        req: dict[str, Any] = {"cmd": command}
        if payload is not None:
            req["payload"] = payload
        self._proc.stdin.write(json.dumps(req) + "\n")
        self._proc.stdin.flush()
        line = self._proc.stdout.readline()
        if not line:
            err = self._proc.stderr.read() if self._proc.stderr else ""
            raise RuntimeError(f"CommandAGI empirical_calibration_bridge exited unexpectedly: {err.strip()}")
        res = json.loads(line)
        if not res.get("ok", False):
            raise RuntimeError(f"CommandAGI empirical_calibration_bridge error ({command}): {res.get('error', res)}")
        return dict(res["result"])

    def close(self) -> None:
        if self._proc is None:
            return
        try:
            if self._proc.poll() is None and self._proc.stdin is not None:
                self._proc.stdin.write(json.dumps({"cmd": "close"}) + "\n")
                self._proc.stdin.flush()
                self._proc.wait(timeout=2.0)
        except Exception:
            try:
                self._proc.kill()
            except Exception:
                pass
        finally:
            self._proc = None

    def __enter__(self) -> EmpiricalCalibrationBridgeClient:
        return self

    def __exit__(self, *_exc: object) -> None:
        self.close()

    def __del__(self) -> None:
        self.close()


def run_empirical_bridge(
    command: str,
    payload: dict[str, Any] | None = None,
    *,
    timeout: float = 120.0,
    script_path: Path | None = None,
    node_bin: str | None = None,
) -> dict[str, Any]:
    """Invoke a single `sim_host/empirical_calibration_bridge.mjs` command in a fresh Node subprocess."""
    script = script_path or _find_empirical_bridge_script()
    node = node_bin or _find_node_binary()
    argv = [node, str(script), "--cmd", command]
    if payload is not None:
        argv.extend(["--payload", json.dumps(payload)])
    proc = subprocess.run(
        argv,
        capture_output=True,
        text=True,
        timeout=timeout,
        cwd=str(script.parent.parent),
        check=False,
    )
    stdout = proc.stdout.strip()
    if not stdout:
        raise RuntimeError(
            f"empirical_calibration_bridge command '{command}' produced no output "
            f"(rc={proc.returncode}): {proc.stderr.strip()}"
        )
    last_line = stdout.splitlines()[-1]
    res = json.loads(last_line)
    if not res.get("ok", False):
        raise RuntimeError(f"empirical_calibration_bridge command '{command}' failed: {res.get('error', res)}")
    return dict(res["result"])


def verify_empirical_data_manifest(data_dir: Path | str | None = None) -> dict[str, Any]:
    """Verify empirical data manifest SHA-256 integrity via the Node bridge."""
    payload = {"dataDir": str(data_dir)} if data_dir is not None else {}
    return run_empirical_bridge("verify_manifest", payload)


def run_so100_empirical_calibration(
    *,
    data_dir: Path | str | None = None,
    run_mcmc: bool = True,
    mcmc_chains: int = 4,
    mcmc_samples: int = 250,
    mcmc_burn_in: int = 250,
    num_workers: int | None = None,
    timeout: float = 300.0,
) -> dict[str, Any]:
    """Run empirical calibration on real SO-100 6-DoF physical manipulator telemetry."""
    payload: dict[str, Any] = {
        "runMcmc": run_mcmc,
        "mcmcChains": mcmc_chains,
        "mcmcSamples": mcmc_samples,
        "mcmcBurnIn": mcmc_burn_in,
    }
    if data_dir is not None:
        payload["dataDir"] = str(data_dir)
    if num_workers is not None:
        payload["numWorkers"] = int(num_workers)
    return run_empirical_bridge("so100_calibration", payload, timeout=timeout)


def run_aloha_empirical_calibration(
    *,
    data_dir: Path | str | None = None,
    run_mcmc: bool = True,
    mcmc_chains: int = 4,
    mcmc_samples: int = 250,
    mcmc_burn_in: int = 250,
    num_workers: int | None = None,
    timeout: float = 300.0,
) -> dict[str, Any]:
    """Run empirical calibration on real Trossen ALOHA ViperX-300S 7-DoF Dynamixel telemetry."""
    payload: dict[str, Any] = {
        "runMcmc": run_mcmc,
        "mcmcChains": mcmc_chains,
        "mcmcSamples": mcmc_samples,
        "mcmcBurnIn": mcmc_burn_in,
    }
    if data_dir is not None:
        payload["dataDir"] = str(data_dir)
    if num_workers is not None:
        payload["numWorkers"] = int(num_workers)
    return run_empirical_bridge("aloha_calibration", payload, timeout=timeout)


def run_piano_empirical_calibration(
    *,
    data_dir: Path | str | None = None,
    run_mcmc: bool = True,
    mcmc_chains: int = 4,
    mcmc_samples: int = 250,
    mcmc_burn_in: int = 250,
    num_workers: int | None = None,
    timeout: float = 300.0,
) -> dict[str, Any]:
    """Run empirical calibration on real Yamaha C5 grand piano acoustic recordings."""
    payload: dict[str, Any] = {
        "runMcmc": run_mcmc,
        "mcmcChains": mcmc_chains,
        "mcmcSamples": mcmc_samples,
        "mcmcBurnIn": mcmc_burn_in,
    }
    if data_dir is not None:
        payload["dataDir"] = str(data_dir)
    if num_workers is not None:
        payload["numWorkers"] = int(num_workers)
    return run_empirical_bridge("piano_calibration", payload, timeout=timeout)


def run_full_empirical_calibration(
    *,
    data_dir: Path | str | None = None,
    run_mcmc: bool = True,
    mcmc_chains: int = 4,
    mcmc_samples: int = 250,
    mcmc_burn_in: int = 250,
    num_workers: int | None = None,
    timeout: float = 600.0,
) -> dict[str, Any]:
    """Run the complete offline-reproducible empirical calibration pipeline across all 3 real datasets."""
    payload: dict[str, Any] = {
        "runMcmc": run_mcmc,
        "mcmcChains": mcmc_chains,
        "mcmcSamples": mcmc_samples,
        "mcmcBurnIn": mcmc_burn_in,
    }
    if data_dir is not None:
        payload["dataDir"] = str(data_dir)
    if num_workers is not None:
        payload["numWorkers"] = int(num_workers)
    return run_empirical_bridge("full_empirical_calibration", payload, timeout=timeout)
