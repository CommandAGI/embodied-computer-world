"""Typed Python bridge to CommandAGI's upstream inverse-multiphysics & SysID modules.

Wraps `sim_host/inverse_bridge.mjs` over local Node.js subprocess JSON-RPC (same pattern as
`sim_client.py`), directly executing upstream CommandAGI core modules (`SimEngine`,
`PhysicalParameterRegistry`, `ObservationStore`, `InversePhysicsEngine`, `IndependentEvaluator`,
`ActiveSysIdPlanner`, `ExperimentExecutor`, `RealToSimPipeline`, `multiphysics-coupling.js`,
`StructuralVibrationEngine`, `CoupledPianoAcousticModel`, `digital-sysid.js`,
`InverseWorkbenchSession`) with ZERO duplicated physics, acoustics, FEM, or optimization
implementations in Python.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any


INVERSE_BENCHMARK_IDS: tuple[str, ...] = (
    "keyboard_mouse",
    "piano_acoustics",
    "articulated_cabinet_drawer",
    "robot_dynamics_vibration",
    "scientific_industrial",
)


def _find_inverse_bridge_script() -> Path:
    """Locate `sim_host/inverse_bridge.mjs` relative to the package or working directory."""
    pkg_dir = Path(__file__).resolve().parent
    candidates = [
        pkg_dir.parent / "sim_host" / "inverse_bridge.mjs",
        Path.cwd() / "sim_host" / "inverse_bridge.mjs",
    ]
    env_override = os.environ.get("ECW_INVERSE_BRIDGE_SCRIPT")
    if env_override:
        candidates.insert(0, Path(env_override))
    for path in candidates:
        if path.is_file():
            return path
    raise FileNotFoundError(
        "Could not locate sim_host/inverse_bridge.mjs. "
        "Ensure you are inside the embodied-computer-world repository with submodules initialized."
    )


def _find_node_binary() -> str:
    node = os.environ.get("ECW_NODE_BIN") or shutil.which("node")
    if not node:
        raise RuntimeError(
            "Node.js (>=18) is required to run CommandAGI inverse-multiphysics bridge. "
            "Install Node.js or set ECW_NODE_BIN."
        )
    return node


@dataclass(frozen=True)
class BenchmarkVariantMetrics:
    """Compact typed summary extracted from a single benchmark variant (clean or noisy/incomplete)."""

    selected_experiment: str
    selected_eig_nats: float
    redundant_eig_nats: float
    evidence_kind: str
    anti_leakage_refused: bool
    passive_rel_rmse: float
    active_rel_rmse: float
    passive_held_out_loss: float
    active_held_out_loss: float
    passive_norm_cond: float
    active_norm_cond: float

    @property
    def recovery_improved(self) -> bool:
        return self.active_rel_rmse < self.passive_rel_rmse

    @property
    def held_out_improved(self) -> bool:
        return self.active_held_out_loss < self.passive_held_out_loss

    @classmethod
    def from_raw(cls, raw: dict[str, Any]) -> BenchmarkVariantMetrics:
        p = raw["passive_only"]
        a = raw["active_eig"]
        return cls(
            selected_experiment=str(raw["selected_experiment"]),
            selected_eig_nats=float(raw["selected_eig_nats"]),
            redundant_eig_nats=float(raw["redundant_eig_nats"]),
            evidence_kind=str(raw["evidence_kind"]),
            anti_leakage_refused=bool(raw["anti_leakage_refused"]),
            passive_rel_rmse=float(p["recovery"]["relative_rmse"]),
            active_rel_rmse=float(a["recovery"]["relative_rmse"]),
            passive_held_out_loss=float(p["held_out_loss"]),
            active_held_out_loss=float(a["held_out_loss"]),
            passive_norm_cond=float(p["identifiability"]["normalized_condition_number"]),
            active_norm_cond=float(a["identifiability"]["normalized_condition_number"]),
        )


@dataclass(frozen=True)
class InverseBenchmarkSummary:
    """Typed summary for one of the five mandated inverse-multiphysics benchmarks (A–E)."""

    benchmark_id: str
    suite_letter: str
    name: str
    evaluation_kind: str
    elapsed_ms: float
    clean: BenchmarkVariantMetrics
    noisy_incomplete: BenchmarkVariantMetrics
    has_empirical_protocol: bool
    negative_result_count: int
    identifiability_warning_count: int

    @classmethod
    def from_raw(cls, raw: dict[str, Any]) -> InverseBenchmarkSummary:
        proto = raw.get("empirical_calibration_protocol") or {}
        has_proto = bool(proto.get("sensors") and proto.get("safety_envelope") and proto.get("steps"))
        return cls(
            benchmark_id=str(raw["benchmark_id"]),
            suite_letter=str(raw["suite_letter"]),
            name=str(raw["name"]),
            evaluation_kind=str(raw["evaluation_kind"]),
            elapsed_ms=float(raw["elapsed_ms"]),
            clean=BenchmarkVariantMetrics.from_raw(raw["clean_variant"]),
            noisy_incomplete=BenchmarkVariantMetrics.from_raw(raw["noisy_incomplete_variant"]),
            has_empirical_protocol=has_proto,
            negative_result_count=len(raw.get("negative_results") or []),
            identifiability_warning_count=len(raw.get("identifiability_warnings") or []),
        )


@dataclass(frozen=True)
class VerticalSliceSummary:
    """Typed summary for the Section 14 flagship vertical slice."""

    evaluation_kind: str
    elapsed_ms: float
    selected_experiment_id: str
    passive_rel_rmse: float
    active_rel_rmse: float
    passive_norm_cond: float
    active_norm_cond: float
    passive_held_out_loss: float
    active_held_out_loss: float
    posterior_trace_reduction_pct: float
    authoritative_state_intact: bool
    anti_leakage_refused: bool
    workbench_unapproved_unchanged: bool
    workbench_replay_reproducible: bool
    workbench_validation_verified: bool

    @classmethod
    def from_raw(cls, raw: dict[str, Any]) -> VerticalSliceSummary:
        p = raw["passive_stage"]
        a = raw["active_stage"]
        iso = raw["authoritative_state_isolation"]
        wb = raw["workbench"]
        return cls(
            evaluation_kind=str(raw["evaluation_kind"]),
            elapsed_ms=float(raw["elapsed_ms"]),
            selected_experiment_id=str(raw["active_planning"]["selected_experiment_id"]),
            passive_rel_rmse=float(p["recovery"]["relative_rmse"]),
            active_rel_rmse=float(a["recovery"]["relative_rmse"]),
            passive_norm_cond=float(p["identifiability"]["normalized_condition_number"]),
            active_norm_cond=float(a["identifiability"]["normalized_condition_number"]),
            passive_held_out_loss=float(p["held_out_mean_loss"]),
            active_held_out_loss=float(a["held_out_mean_loss"]),
            posterior_trace_reduction_pct=float(raw["improvements"]["posterior_trace_reduction_pct"]),
            authoritative_state_intact=bool(iso["intact_after_passive"] and iso["intact_after_active"]),
            anti_leakage_refused=bool(raw["anti_leakage_guard"]["refused"]),
            workbench_unapproved_unchanged=bool(
                wb["authoritative_unchanged_before_approval"] and wb["unapproved_scene_still_has_prior_mass"]
            ),
            workbench_replay_reproducible=bool(wb["replay_reproducible"] and wb["replay_digest_match"]),
            workbench_validation_verified=bool(wb["exported_validation_verified"]),
        )


class InverseBridgeClient:
    """Persistent newline-delimited JSON-RPC client for `sim_host/inverse_bridge.mjs`."""

    def __init__(self, script_path: Path | None = None, node_bin: str | None = None) -> None:
        self._script = script_path or _find_inverse_bridge_script()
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
            raise RuntimeError(f"CommandAGI inverse_bridge failed to start: {err.strip()}")
        msg = json.loads(ready_line)
        if not msg.get("ready"):
            raise RuntimeError(f"Unexpected startup banner from inverse_bridge: {msg}")

    def call(self, command: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
        if self._proc is None or self._proc.poll() is not None:
            raise RuntimeError("CommandAGI inverse_bridge process is not running.")
        assert self._proc.stdin is not None and self._proc.stdout is not None
        req: dict[str, Any] = {"cmd": command}
        if payload is not None:
            req["payload"] = payload
        self._proc.stdin.write(json.dumps(req) + "\n")
        self._proc.stdin.flush()
        line = self._proc.stdout.readline()
        if not line:
            err = self._proc.stderr.read() if self._proc.stderr else ""
            raise RuntimeError(f"CommandAGI inverse_bridge exited unexpectedly: {err.strip()}")
        res = json.loads(line)
        if not res.get("ok", False):
            raise RuntimeError(f"CommandAGI inverse_bridge error ({command}): {res.get('error', res)}")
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

    def __enter__(self) -> InverseBridgeClient:
        return self

    def __exit__(self, *_exc: object) -> None:
        self.close()

    def __del__(self) -> None:
        self.close()


def run_inverse_bridge(
    command: str,
    payload: dict[str, Any] | None = None,
    *,
    timeout: float = 120.0,
    script_path: Path | None = None,
    node_bin: str | None = None,
) -> dict[str, Any]:
    """Invoke a single `sim_host/inverse_bridge.mjs` command in a fresh Node subprocess."""
    script = script_path or _find_inverse_bridge_script()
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
            f"inverse_bridge command '{command}' produced no output (rc={proc.returncode}): {proc.stderr.strip()}"
        )
    # Use last JSON line in case Node emits startup notices on stderr/stdout
    last_line = stdout.splitlines()[-1]
    res = json.loads(last_line)
    if not res.get("ok", False):
        raise RuntimeError(f"inverse_bridge command '{command}' failed: {res.get('error', res)}")
    return dict(res["result"])


def run_vertical_slice(payload: dict[str, Any] | None = None) -> dict[str, Any]:
    """Run the Section 14 flagship vertical slice on real Rapier3D WASM `SimEngine`."""
    return run_inverse_bridge("vertical_slice", payload)


def run_inverse_benchmarks(benchmarks: list[str] | tuple[str, ...] | None = None) -> dict[str, Any]:
    """Run all 5 inverse-multiphysics benchmark suites (A–E), or a requested subset."""
    payload = {"benchmarks": list(benchmarks)} if benchmarks is not None else None
    return run_inverse_bridge("benchmark_suite", payload)


def run_real_to_sim_demo() -> dict[str, Any]:
    """Run the MCAP binary + LeRobot import + RealToSimPipeline demo."""
    return run_inverse_bridge("real_to_sim_demo")


def run_digital_sysid_demo() -> dict[str, Any]:
    """Run the unified physical + digital transition SysID demo (L*, contracts, anti-leakage)."""
    return run_inverse_bridge("digital_sysid_demo")


def run_coupling_and_fem_audit() -> dict[str, Any]:
    """Run the multiphysics coupling graph audit, beam + 3D tet FEM eigenmodes, and modal passivity check."""
    return run_inverse_bridge("coupling_and_fem_audit")


def run_safety_gate_check() -> dict[str, Any]:
    """Verify `ExperimentExecutor` safety-envelope and authorization refusal gates."""
    return run_inverse_bridge("safety_gate_check")


def run_full_inverse_multiphysics_suite(
    benchmarks: list[str] | tuple[str, ...] | None = None,
) -> dict[str, Any]:
    """Execute the complete inverse-multiphysics verification & benchmark suite over one bridge session."""
    bench_payload = {"benchmarks": list(benchmarks)} if benchmarks is not None else {}
    with InverseBridgeClient() as client:
        vertical_slice = client.call("vertical_slice")
        benchmark_suite = client.call("benchmark_suite", bench_payload)
        real_to_sim = client.call("real_to_sim_demo")
        digital_sysid = client.call("digital_sysid_demo")
        coupling_fem = client.call("coupling_and_fem_audit")
        safety_gate = client.call("safety_gate_check")
    return {
        "schema_version": "ecw.inverse-multiphysics-report.v1",
        "evaluation_kind": "synthetic_recovery",
        "upstream_runtime": "CommandAGI core (Node.js ESM + Rapier3D WASM)",
        "vertical_slice": vertical_slice,
        "benchmark_suite": benchmark_suite,
        "real_to_sim_demo": real_to_sim,
        "digital_sysid_demo": digital_sysid,
        "coupling_and_fem_audit": coupling_fem,
        "safety_gate_check": safety_gate,
    }


def summarize_benchmark_suite(suite_result: dict[str, Any]) -> list[InverseBenchmarkSummary]:
    """Convert raw `benchmark_suite` result into typed `InverseBenchmarkSummary` objects."""
    benches = suite_result.get("benchmarks") or {}
    return [InverseBenchmarkSummary.from_raw(raw) for raw in benches.values()]
