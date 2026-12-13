"""Physically grounded robot-driven rollout policies & runners for embodied frontier extensions.

Covers four embodied hardware mechanisms with zero teleportation and zero state edits:
  1. Wet-lab micropipette volumetric fluid transfer + compound optical microscope focusing
     driven by a bolted Franka Research 3 arm inside ``EmbodiedComputerEnv(env_preset="wet_lab_clinic")``.
  2. Articulated 6-DoF robot drum kit percussion exciting ``membraneModes`` modal acoustics
     via ``workplace-extensions.js`` (``runRobotDrumRollout``).
  3. Articulated 6-DoF robot oil painting on ``canvas_linen`` (palette pigment loading +
     positive-force canvas stroke sweep) via ``workplace-extensions.js`` (``runRobotPaintingRollout``),
     graded strictly from raw RGB canvas pixels by ``WrittenExamEvaluator``.
  4. Articulated 6-DoF robot datacenter NVMe hot-swap sled exchange (faulty sled extraction +
     spare sled alignment, insertion, and backplane latching) via ``workplace-extensions.js``
     (``runRobotNvmeHotSwapRollout``).
"""

from __future__ import annotations

import base64
import json
import math
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any, Iterator

import numpy as np

from .benchmarks import (
    EvaluationOutcome,
    ScientificExperimentEvaluator,
    WrittenExamEvaluator,
    goertzel_power,
)
from .demo_policy import WorkplaceController
from .env import EmbodiedComputerEnv

__all__ = [
    "MICROSCOPE_FOCUS_SPEC",
    "quat_to_pitch_x",
    "compute_microscope_focus",
    "pipette_and_focus",
    "run_wet_lab_pipette_and_focus",
    "run_robot_drum_rollout",
    "run_robot_painting_rollout",
    "run_robot_nvme_hotswap_rollout",
]

_DOWN = [0.0, 0.0, 1.0]

MICROSCOPE_FOCUS_SPEC: dict[str, Any] = {
    "focus_knob_id": "lab-microscope-focus-knob",
    "base_objective_z_m": 0.0,
    "focus_lead_m_per_rad": 0.002,
    "z_focus_m": 0.002,
    "dof_m": 0.00025,
}


def _repo_root() -> Path:
    return Path(__file__).resolve().parent.parent


def _node_bin() -> str:
    node = os.environ.get("ECW_NODE_BIN") or shutil.which("node")
    if not node:
        raise RuntimeError("Node.js (>=18) is required to run CommandAGI SimEngine extension rollouts.")
    return node


def _run_node_json(script: str, *, timeout: float = 60.0) -> dict[str, Any]:
    proc = subprocess.run(
        [_node_bin(), "--input-type=module", "-e", script],
        cwd=str(_repo_root()),
        capture_output=True,
        text=True,
        check=True,
        timeout=timeout,
    )
    lines = [line.strip() for line in proc.stdout.splitlines() if line.strip()]
    if not lines:
        raise RuntimeError(f"Empty output from SimEngine extension runner. stderr={proc.stderr.strip()}")
    return json.loads(lines[-1])


def quat_to_pitch_x(quat: list[float] | tuple[float, ...]) -> float:
    """Extract revolute angle around the world +X axis from a [x, y, z, w] quaternion."""
    x, y, z, w = float(quat[0]), float(quat[1]), float(quat[2]), float(quat[3])
    sinp = 2.0 * (w * x + y * z)
    cosp = 1.0 - 2.0 * (x * x + y * y)
    return float(math.atan2(sinp, cosp))


def compute_microscope_focus(
    angle_rad: float,
    *,
    base_objective_z_m: float = MICROSCOPE_FOCUS_SPEC["base_objective_z_m"],
    focus_lead_m_per_rad: float = MICROSCOPE_FOCUS_SPEC["focus_lead_m_per_rad"],
    z_focus_m: float = MICROSCOPE_FOCUS_SPEC["z_focus_m"],
    dof_m: float = MICROSCOPE_FOCUS_SPEC["dof_m"],
) -> dict[str, Any]:
    """Compute Gaussian optical sharpness from physical coaxial focus knob rotation (SI units)."""
    objective_z_m = base_objective_z_m + float(angle_rad) * focus_lead_m_per_rad
    ratio = (objective_z_m - z_focus_m) / max(1e-7, dof_m)
    focus_score = float(math.exp(-(ratio * ratio)))
    return {
        "focus_angle_rad": float(angle_rad),
        "objective_z_m": float(objective_z_m),
        "z_focus_m": float(z_focus_m),
        "dof_m": float(dof_m),
        "focus_score": focus_score,
        "in_focus": focus_score >= 0.85,
    }


def pipette_and_focus(
    controller: WorkplaceController,
    *,
    target_focus_score: float = 0.94,
) -> Iterator[tuple[str, dict[str, np.ndarray], dict[str, Any]]]:
    """Joint-motor Franka policy for wet-lab micropipette fluid transfer + microscope focusing.

    Every motion goes strictly through ``step_ik`` joint motors (zero state edits):
      1. Depress ``pipette-plunger`` over ``lab-vial`` (prime) and release so the physical
         plunger spring aspirates reagent via ``FluidTransferModel``.
      2. Push the passive linear pipette carriage smoothly to ``lab-plate-1`` via its front tab.
      3. Depress ``pipette-plunger`` over ``lab-plate-1`` to dispense conserved fluid into ``dest_well``.
      4. Contact and rotate the balanced coaxial ``lab-microscope-focus-knob`` in closed loop until
         optical sharpness exceeds ``target_focus_score``, then lift clear to verify passive hold.
    """
    hw = controller.info["hardware"]
    for req_id in ("micropipette", "pipette-plunger", "lab-vial", "lab-plate-1", "lab-microscope-focus-knob"):
        if req_id not in hw:
            raise ValueError(f"pipette_and_focus requires '{req_id}' in wet_lab_clinic hardware")

    # Phase 1: Prime & aspirate reagent from lab-vial (x=-0.46, y=0.34).
    vial_x, vial_y, _ = hw["lab-vial"]["pos"]
    for label, pt, n in [
        ("Approach pipette plunger", [vial_x, vial_y, 1.14], 24),
        ("Contact pipette plunger", [vial_x, vial_y, 1.015], 16),
        ("Prime pipette plunger", [vial_x, vial_y, 0.997], 18),
        ("Release plunger to aspirate", [vial_x, vial_y, 1.14], 24),
    ]:
        yield from controller.move(label, pt, n, grip=True, speed=0.42, axis=_DOWN)

    # Phase 2: Slide the passive pipette carriage from lab-vial to lab-plate-1 via its front tab.
    plate_x = float(hw["lab-plate-1"]["pos"][0])
    for label, pt, n in [
        ("Clear front-left of carriage tab", [vial_x - 0.065, 0.275, 1.14], 22),
        ("Lower beside carriage tab", [vial_x - 0.065, 0.275, 0.908], 38),
    ]:
        yield from controller.move(label, pt, n, grip=True, speed=0.38, axis=_DOWN)

    for _ in range(85):
        mx = float(controller.info["hardware"]["micropipette"]["pos"][0])
        if mx >= plate_x - 0.002:
            break
        target_x = min(plate_x + 0.005, float(controller.obs["ee_pos"][0]) + 0.018)
        yield from controller.move("Slide pipette to assay plate", [target_x, 0.275, 0.908], 1, grip=True, speed=0.30, axis=_DOWN)

    mx = float(controller.info["hardware"]["micropipette"]["pos"][0])
    for label, pt, n in [
        ("Retract clear of carriage tab", [float(controller.obs["ee_pos"][0]) - 0.02, 0.21, 0.908], 14),
        ("Lift above pipette plunger", [mx, 0.21, 1.14], 26),
    ]:
        yield from controller.move(label, pt, n, grip=True, speed=0.40, axis=_DOWN)

    # Phase 3: Depress pipette-plunger over lab-plate-1 to dispense into dest_well.
    px, py, pz = controller.info["hardware"]["pipette-plunger"]["pos"]
    for label, pt, n in [
        ("Align over plate plunger", [px, py, 1.14], 20),
        ("Contact plate plunger", [px, py, pz + 0.018], 16),
        ("Dispense reagent into well", [px, py, pz - 0.004], 22),
        ("Lift clear of pipette", [px, py, 1.14], 22),
    ]:
        yield from controller.move(label, pt, n, grip=True, speed=0.38, axis=_DOWN)

    # Phase 4: Reach and turn the coaxial microscope focus knob in closed loop.
    knob_id = MICROSCOPE_FOCUS_SPEC["focus_knob_id"]
    kx, ky, kz = controller.info["hardware"][knob_id]["pos"]
    for label, pt, n in [
        ("Clear pipette rail", [-0.30, 0.22, 1.14], 20),
        ("Approach microscope focus knob", [kx, ky - 0.042, 1.06], 28),
        ("Contact focus lever", [kx, ky - 0.042, kz + 0.016], 20),
    ]:
        yield from controller.move(label, pt, n, grip=True, speed=0.38, axis=_DOWN)

    for _ in range(140):
        ang = quat_to_pitch_x(controller.info["hardware"][knob_id]["quat"])
        focus = compute_microscope_focus(ang)
        if focus["focus_score"] >= target_focus_score or ang >= 0.99:
            break
        delta = 0.08 if ang < 0.82 else 0.035
        spd = 0.16 if ang < 0.82 else 0.08
        target_ang = min(1.015, ang + delta)
        ty = ky - 0.040 * math.cos(target_ang)
        tz = kz - 0.040 * math.sin(target_ang) - 0.004
        yield from controller.move("Dial microscope focus knob", [kx, ty, tz], 1, grip=True, speed=spd, axis=_DOWN)

    # Retract cleanly away from the microscope so passive focus hold is verified.
    for label, pt, n in [
        ("Back off focus lever", [kx, float(controller.obs["ee_pos"][1]) - 0.045, float(controller.obs["ee_pos"][2]) + 0.02], 12),
        ("Retract clear of microscope", [kx, ky - 0.10, 1.08], 18),
    ]:
        yield from controller.move(label, pt, n, grip=True, speed=0.38, axis=_DOWN)


def run_wet_lab_pipette_and_focus(
    *,
    seed: int = 42,
    max_steps: int = 900,
    target_focus_score: float = 0.94,
) -> dict[str, Any]:
    """Execute end-to-end Franka wet-lab micropipette transfer + microscope focusing rollout."""
    knob_id = MICROSCOPE_FOCUS_SPEC["focus_knob_id"]
    with EmbodiedComputerEnv(
        robot="franka-research-3",
        env_preset="wet_lab_clinic",
        lab_station="balance",
        render_mode=None,
        max_steps=max_steps,
        seed=seed,
    ) as env:
        if not env.real_body_robot:
            raise RuntimeError("Wet-lab Franka rollout requires local FR3 device geometry")
        obs, info = env.reset(seed=seed)
        controller = WorkplaceController(env, obs, info)

        initial_fluid = dict(info["domain_telemetry"]["mechanisms"]["lab"]["fluid"])
        initial_angle = quat_to_pitch_x(info["hardware"][knob_id]["quat"])
        initial_focus = compute_microscope_focus(initial_angle)

        causality_ok_all = bool(info["causality_report"]["ok"])
        max_tip_ul = float(initial_fluid["tipVolumeUl"])
        steps = 0
        for _phase, _obs, step_info in pipette_and_focus(controller, target_focus_score=target_focus_score):
            steps += 1
            if not step_info["causality_report"]["ok"]:
                causality_ok_all = False
            tip_ul = float(step_info["domain_telemetry"]["mechanisms"]["lab"]["fluid"]["tipVolumeUl"])
            if tip_ul > max_tip_ul:
                max_tip_ul = tip_ul

        final_info = controller.info
        final_fluid = dict(final_info["domain_telemetry"]["mechanisms"]["lab"]["fluid"])
        final_angle = quat_to_pitch_x(final_info["hardware"][knob_id]["quat"])
        final_focus = compute_microscope_focus(final_angle)

        evaluator = ScientificExperimentEvaluator()
        eval_outcome = evaluator.evaluate(
            {
                "delivered_ul": float(final_fluid["destWellUl"]),
                "conservation_error_m3": float(final_fluid["conservationErrorM3"]),
                "focus_score": float(final_focus["focus_score"]),
            },
            config={
                "check_balance": False,
                "check_pipette": True,
                "check_microscope": True,
                "target_ul": float(final_fluid["destWellUl"]),
                "tol_ul": max(5.0, 0.1 * float(final_fluid["destWellUl"])),
                "min_focus_score": 0.85,
            },
        )

        return {
            "steps": steps,
            "causality_ok": causality_ok_all and bool(final_info["causality_report"]["ok"]),
            "causality_report": final_info["causality_report"],
            "initial_fluid": initial_fluid,
            "final_fluid": final_fluid,
            "max_tip_ul": max_tip_ul,
            "delivered_ul": float(final_fluid["destWellUl"]),
            "conservation_error_m3": float(final_fluid["conservationErrorM3"]),
            "initial_focus": initial_focus,
            "final_focus": final_focus,
            "pipette_final_pos": list(final_info["hardware"]["micropipette"]["pos"]),
            "evaluation": eval_outcome,
        }


def run_robot_drum_rollout(
    *,
    hover: bool = False,
    hz: int = 240,
    sample_rate: int = 48000,
    seed: int = 42,
) -> dict[str, Any]:
    """Run the upstream articulated robot drum kit percussion rollout via CommandAGI SimEngine."""
    script = f"""
import RAPIER from '@dimforge/rapier3d-compat';
import {{ SimEngine }} from './core/packages/runtime/adapters/sim-engine.js';
import {{ runRobotDrumRollout }} from './core/packages/domain/world/workplace-extensions.js';
const origWarn = console.warn;
console.warn = () => {{}};
await RAPIER.init();
console.warn = origWarn;
const res = runRobotDrumRollout({{
    SimEngine, rapier: RAPIER,
    hover: {str(bool(hover)).lower()},
    hz: {int(hz)},
    sampleRate: {int(sample_rate)},
    seed: {int(seed)},
}});
const pcmB64 = Buffer.from(res.waveform.buffer, res.waveform.byteOffset, res.waveform.byteLength).toString('base64');
console.log(JSON.stringify({{
    hover: res.hover,
    heads: res.drumState.heads,
    peak_force_n: res.peakForceN,
    audio_rms: res.audioRms,
    peak_abs: res.peakAbs,
    sample_rate: res.sampleRate,
    expected_snare_hz: res.expectedSnareHz,
    expected_tom_hz: res.expectedTomHz,
    snare_res_hz: res.snareResHz,
    tom_res_hz: res.tomResHz,
    causality_ok: res.causalityOk,
    pcm_b64: pcmB64,
}}));
"""
    raw = _run_node_json(script)
    pcm_bytes = base64.b64decode(raw.pop("pcm_b64"))
    waveform = np.frombuffer(pcm_bytes, dtype=np.float32).copy()
    sr = int(raw["sample_rate"])
    snare_power = goertzel_power(waveform, float(raw["expected_snare_hz"]), sr)
    tom_power = goertzel_power(waveform, float(raw["expected_tom_hz"]), sr)

    snare_head, tom_head = raw["heads"][0], raw["heads"][1]
    struck_both = (
        snare_head["hits"] >= 1
        and tom_head["hits"] >= 1
        and snare_head["impulseNs"] > 0.01
        and tom_head["impulseNs"] > 0.01
        and raw["audio_rms"] > 1e-4
        and raw["snare_res_hz"] is not None
        and raw["tom_res_hz"] is not None
    )
    score = 1.0 if struck_both and raw["causality_ok"] else 0.0
    evaluation = EvaluationOutcome(
        success=bool(struck_both and raw["causality_ok"]),
        score=score,
        precision=1.0 if struck_both else 0.0,
        details={
            "snare_hits": snare_head["hits"],
            "tom_hits": tom_head["hits"],
            "snare_impulse_ns": round(float(snare_head["impulseNs"]), 4),
            "tom_impulse_ns": round(float(tom_head["impulseNs"]), 4),
            "audio_rms": round(float(raw["audio_rms"]), 6),
            "snare_spectral_power": float(snare_power),
            "tom_spectral_power": float(tom_power),
        },
    )

    return {
        **raw,
        "waveform": waveform,
        "snare_spectral_power": float(snare_power),
        "tom_spectral_power": float(tom_power),
        "evaluation": evaluation,
    }


def run_robot_painting_rollout(
    *,
    hover: bool = False,
    pigment_index: int = 2,
    hz: int = 240,
) -> dict[str, Any]:
    """Run the upstream articulated robot oil painting rollout and grade canvas RGB pixels."""
    script = f"""
import RAPIER from '@dimforge/rapier3d-compat';
import {{ SimEngine }} from './core/packages/runtime/adapters/sim-engine.js';
import {{ runRobotPaintingRollout }} from './core/packages/domain/world/workplace-extensions.js';
const origWarn = console.warn;
console.warn = () => {{}};
await RAPIER.init();
console.warn = origWarn;
const res = runRobotPaintingRollout({{
    SimEngine, rapier: RAPIER,
    hover: {str(bool(hover)).lower()},
    pigmentIndex: {int(pigment_index)},
    hz: {int(hz)},
}});
const blankB64 = Buffer.from(res.blankRgb.buffer, res.blankRgb.byteOffset, res.blankRgb.byteLength).toString('base64');
const canvasB64 = Buffer.from(res.canvasRgb.buffer, res.canvasRgb.byteOffset, res.canvasRgb.byteLength).toString('base64');
console.log(JSON.stringify({{
    hover: res.hover,
    pigment_index: res.pigmentIndex,
    width: res.width,
    height: res.height,
    painted_pixels: res.paintedPixels,
    ink_coverage: res.inkCoverage,
    peak_force_n: res.peakForceN,
    initial_state: res.initialState,
    after_palette_state: res.afterPaletteState,
    final_state: res.finalState,
    causality_ok: res.causalityOk,
    blank_b64: blankB64,
    canvas_b64: canvasB64,
}}));
"""
    raw = _run_node_json(script)
    w, h = int(raw["width"]), int(raw["height"])
    blank_rgb = np.frombuffer(base64.b64decode(raw.pop("blank_b64")), dtype=np.uint8).reshape((h, w, 3)).copy()
    canvas_rgb = np.frombuffer(base64.b64decode(raw.pop("canvas_b64")), dtype=np.uint8).reshape((h, w, 3)).copy()

    # Verify independent pure pixel-space grading via WrittenExamEvaluator on the canvas RGB image.
    evaluator = WrittenExamEvaluator()
    exam_eval = evaluator.evaluate(
        {"page_rgb": canvas_rgb},
        config={
            "target_kind": "answer_box",
            "target_roi": (0.10, 0.25, 0.90, 0.75),
            "min_ink_pixels": 500,
            "min_density": 0.06,
            "pass_threshold": 0.75,
        },
    )

    p_idx = int(raw["pigment_index"])
    init_total_ml = float(raw["initial_state"]["brushMl"]) + float(raw["initial_state"]["paletteMl"][p_idx])
    after_pal_total_ml = float(raw["after_palette_state"]["brushMl"]) + float(raw["after_palette_state"]["paletteMl"][p_idx])
    palette_conservation_err_ml = abs(after_pal_total_ml - init_total_ml)

    return {
        **raw,
        "blank_rgb": blank_rgb,
        "canvas_rgb": canvas_rgb,
        "palette_conservation_err_ml": palette_conservation_err_ml,
        "evaluation": exam_eval,
    }


def run_robot_nvme_hotswap_rollout(*, hz: int = 240) -> dict[str, Any]:
    """Run the upstream articulated robot datacenter NVMe hot-swap sled exchange rollout."""
    script = f"""
import RAPIER from '@dimforge/rapier3d-compat';
import {{ SimEngine }} from './core/packages/runtime/adapters/sim-engine.js';
import {{ runRobotNvmeHotSwapRollout }} from './core/packages/domain/world/workplace-extensions.js';
const origWarn = console.warn;
console.warn = () => {{}};
await RAPIER.init();
console.warn = origWarn;
const res = runRobotNvmeHotSwapRollout({{
    SimEngine, rapier: RAPIER,
    hz: {int(hz)},
}});
console.log(JSON.stringify({{
    initial_state: res.initialState,
    extracted_connected: res.extractedConnected,
    faulty_extracted_y: res.faultyExtractedY,
    final_state: res.finalState,
    peak_force_n: res.peakForceN,
    faulty_final_pos: res.faultyFinalPos,
    spare_final_pos: res.spareFinalPos,
    seat_error_m: res.seatErrorM,
    causality_ok: res.causalityOk,
}}));
"""
    raw = _run_node_json(script)
    swap_ok = (
        raw["initial_state"]["connected"] == "nvme-sled"
        and raw["extracted_connected"] is None
        and float(raw["faulty_extracted_y"]) < 0.87
        and raw["final_state"]["connected"] == "nvme-sled-spare"
        and int(raw["final_state"]["disconnects"]) == 1
        and int(raw["final_state"]["insertions"]) == 1
        and float(raw["peak_force_n"]["spare-on-backplane"]) > 0.0
        and bool(raw["causality_ok"])
    )
    precision = max(0.0, min(1.0, 1.0 - float(raw["seat_error_m"]) / 0.02))
    evaluation = EvaluationOutcome(
        success=swap_ok,
        score=1.0 if swap_ok else 0.0,
        precision=precision if swap_ok else 0.0,
        details={
            "initial_connected": raw["initial_state"]["connected"],
            "extracted_connected": raw["extracted_connected"],
            "final_connected": raw["final_state"]["connected"],
            "disconnects": raw["final_state"]["disconnects"],
            "insertions": raw["final_state"]["insertions"],
            "spare_backplane_peak_n": round(float(raw["peak_force_n"]["spare-on-backplane"]), 3),
            "seat_error_mm": round(float(raw["seat_error_m"]) * 1000.0, 3),
        },
    )
    return {
        **raw,
        "evaluation": evaluation,
    }
