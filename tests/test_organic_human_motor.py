"""Verification tests for Learned Whole-Body Human Neuromuscular Motor Policy.

Audits:
  1. Compact pure-JSON weight artifact (`benchmarks/results/organic_human_motor.json`, < 200 KB)
     and exact schema `commandagi.organic-human-motor.v1`.
  2. Pure-NumPy offline inference (zero PyTorch required) + exact bit-consistent Node.js parity
     (`max_abs_diff < 1e-5`).
  3. Zero-cheating physics invariants: unactuated ragdoll falls, ankle-only ablation fails
     `-35 N·s` backward push, and `pelvis_assist_torque == 0.0` at every simulation step.
  4. Unassisted closed-loop perturbation balance (`±15-35 N·s`, 100% upright stability).
  5. Gaze-leads-head-leads-torso latency ordering (`80-220 ms`) and Flash & Hogan minimum-jerk
     bell-shaped velocity profile correlation.
  6. Fatigue-conditioned postural adaptation (higher natural sway + softened peak actuation,
     100% upright stability).
  7. Cognitive intention responsiveness (weight-shift, proxemic yield, reaching, co-speech).
  8. GPU training telemetry & validation report (`benchmarks/results/organic_human_motor_metrics.json`).
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from embodied_computer_world.organic_human_motor import (
    ArticulatedHumanDynamics,
    BiomechanicalMotorTeacher,
    CognitiveIntention,
    DEFAULT_METRICS_PATH,
    DEFAULT_WEIGHTS_PATH,
    INPUT_DIM,
    INPUT_NAMES,
    OUTPUT_DIM,
    OUTPUT_NAMES,
    OrganicHumanMotorMLP,
    SCHEMA_VERSION,
    evaluate_fatigue_adaptation,
    evaluate_gaze_orienting_kinematics,
    evaluate_perturbation_balance,
    evaluate_unactuated_ragdoll_control,
)


@pytest.fixture(scope="module")
def loaded_policy() -> OrganicHumanMotorMLP:
    assert DEFAULT_WEIGHTS_PATH.is_file(), f"Missing trained weights: {DEFAULT_WEIGHTS_PATH}"
    return OrganicHumanMotorMLP.load_json(DEFAULT_WEIGHTS_PATH)


@pytest.fixture(scope="module")
def metrics_report() -> dict:
    assert DEFAULT_METRICS_PATH.is_file(), f"Missing metrics report: {DEFAULT_METRICS_PATH}"
    return json.loads(DEFAULT_METRICS_PATH.read_text(encoding="utf-8"))


def test_json_weights_schema_and_compact_size(loaded_policy: OrganicHumanMotorMLP) -> None:
    size_bytes = DEFAULT_WEIGHTS_PATH.stat().st_size
    assert size_bytes < 200 * 1024, f"Weights JSON too large: {size_bytes} bytes (>= 200 KB)"

    raw = json.loads(DEFAULT_WEIGHTS_PATH.read_text(encoding="utf-8"))
    assert raw["schema"] == SCHEMA_VERSION
    assert raw["input_dim"] == INPUT_DIM == 28
    assert raw["output_dim"] == OUTPUT_DIM == 14
    assert raw["activation"] == "silu"
    assert tuple(raw["input_names"]) == INPUT_NAMES
    assert tuple(raw["output_names"]) == OUTPUT_NAMES
    assert len(raw["input_mean"]) == INPUT_DIM
    assert len(raw["input_std"]) == INPUT_DIM
    assert len(raw["layers"]) == 3
    assert len(raw["layers"][0]["W"]) == 64 and len(raw["layers"][0]["W"][0]) == 28
    assert len(raw["layers"][1]["W"]) == 64 and len(raw["layers"][1]["W"][0]) == 64
    assert len(raw["layers"][2]["W"]) == 14 and len(raw["layers"][2]["W"][0]) == 64
    assert "NVIDIA GB10" in str(raw["metadata"].get("gpu", ""))
    assert float(raw["metadata"].get("pelvis_assist_torque_nm", -1.0)) == 0.0
    assert loaded_policy.param_count == 6926


def test_pure_numpy_inference_and_json_roundtrip_parity(loaded_policy: OrganicHumanMotorMLP) -> None:
    rng = np.random.default_rng(1234)
    batch = rng.normal(0.0, 0.25, size=(64, INPUT_DIM)).astype(np.float64)
    out_batch = loaded_policy.forward_raw(batch)
    assert out_batch.shape == (64, OUTPUT_DIM)
    assert np.all(np.isfinite(out_batch))

    out_single = loaded_policy.forward_raw(batch[0])
    assert out_single.shape == (OUTPUT_DIM,)
    assert float(np.max(np.abs(out_single - out_batch[0]))) < 1e-12

    named = loaded_policy.act_dict(batch[0])
    assert tuple(named.keys()) == OUTPUT_NAMES

    roundtrip = OrganicHumanMotorMLP.from_json_dict(loaded_policy.to_json_dict(precision=7))
    rt_out = roundtrip.forward_raw(batch)
    assert float(np.max(np.abs(rt_out - out_batch))) < 1e-6


def test_nodejs_10line_forward_pass_exact_parity(loaded_policy: OrganicHumanMotorMLP) -> None:
    node_bin = shutil.which("node")
    if not node_bin:
        pytest.skip("node binary not available in local PATH")

    rng = np.random.default_rng(2026)
    batch = rng.normal(0.0, 0.3, size=(32, INPUT_DIM)).astype(np.float64)
    np_out = loaded_policy.forward_raw(batch)

    js_code = r"""
const fs = require('fs');
const m = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));
const batch = JSON.parse(fs.readFileSync(0, 'utf8'));
const outs = batch.map(obs => {
  let h = obs.map((x, i) => (x - m.input_mean[i]) / m.input_std[i]);
  for (let l = 0; l < m.layers.length; l++) {
    const { W, b } = m.layers[l];
    const next = new Array(b.length);
    for (let i = 0; i < b.length; i++) {
      let s = b[i];
      const row = W[i];
      for (let j = 0; j < h.length; j++) s += row[j] * h[j];
      next[i] = l < m.layers.length - 1 ? s / (1 + Math.exp(-s)) : s;
    }
    h = next;
  }
  return h;
});
process.stdout.write(JSON.stringify(outs));
"""
    proc = subprocess.run(
        [node_bin, "-e", js_code, str(DEFAULT_WEIGHTS_PATH)],
        input=json.dumps(batch.tolist()),
        text=True,
        capture_output=True,
        check=True,
        timeout=20,
    )
    js_out = np.asarray(json.loads(proc.stdout), dtype=np.float64)
    max_abs_diff = float(np.max(np.abs(js_out - np_out)))
    assert max_abs_diff < 1e-5, f"Node.js vs Pure-NumPy parity drift: {max_abs_diff}"


def test_zero_cheating_ragdoll_and_ankle_only_ablation() -> None:
    # 1) Unactuated human MUST fall rapidly (proving ZERO hidden pelvis assist!)
    ragdoll = evaluate_unactuated_ragdoll_control()
    assert ragdoll["unactuated_falls"] is True
    assert ragdoll["fall_time_s"] is not None and ragdoll["fall_time_s"] < 2.5
    assert ragdoll["pelvis_assist_torque_nm"] == 0.0

    # 2) Ankle-only (hips disabled) MUST fail a -35 N·s backward shove (proving hip strategy is genuine!)
    teacher = BiomechanicalMotorTeacher()
    sim = ArticulatedHumanDynamics(dt=0.02)
    sim.reset()
    intent = CognitiveIntention()
    ankle_only_upright = True
    for i in range(200):
        if i == 30:
            sim.apply_external_impulse(-35.0, 0.0)
        act = teacher.compute_action(sim.observe(intent))
        act[4] = 0.0
        act[5] = 0.0
        if not sim.step(act)["upright"]:
            ankle_only_upright = False
            break
    assert ankle_only_upright is False
    assert sim.total_pelvis_assist_impulse == 0.0


def test_unassisted_perturbation_balance_100_percent_survival(
    loaded_policy: OrganicHumanMotorMLP,
) -> None:
    # Held-out unseen impulse pushes ±15-35 N·s on standard 72 kg human
    bal_std = evaluate_perturbation_balance(
        loaded_policy,
        seeds=tuple(range(300, 330)),
        impulse_range_ns=(15.0, 35.0),
        randomize_morphology=False,
    )
    assert bal_std["survival_rate"] == 1.0
    assert bal_std["max_pelvis_assist_torque_nm"] == 0.0
    assert bal_std["mean_final_com_err_m"] < 0.04

    # Held-out unseen impulse pushes ±15-35 N·s across randomized morphologies
    bal_rand = evaluate_perturbation_balance(
        loaded_policy,
        seeds=tuple(range(400, 430)),
        impulse_range_ns=(15.0, 35.0),
        randomize_morphology=True,
    )
    assert bal_rand["survival_rate"] == 1.0
    assert bal_rand["max_pelvis_assist_torque_nm"] == 0.0


def test_gaze_leads_head_leads_torso_and_minimum_jerk(
    loaded_policy: OrganicHumanMotorMLP,
) -> None:
    gaze = evaluate_gaze_orienting_kinematics(loaded_policy)
    # Neck strictly leads spine by natural human 80-220 ms latency window
    assert 80.0 <= gaze["mean_onset_lead_ms"] <= 220.0
    assert 80.0 <= gaze["mean_peak_lead_ms"] <= 220.0
    assert gaze["min_peak_lead_ms"] >= 80.0
    assert gaze["max_peak_lead_ms"] <= 220.0
    # Smooth bell-shaped minimum-jerk velocity profile correlation
    assert gaze["mean_minimum_jerk_corr_gaze"] >= 0.85
    assert gaze["mean_minimum_jerk_corr_neck"] >= 0.82
    # Accurate final gaze convergence
    assert gaze["mean_final_gaze_err_rad"] < 0.05


def test_fatigue_conditioned_postural_adaptation(
    loaded_policy: OrganicHumanMotorMLP,
) -> None:
    fat = evaluate_fatigue_adaptation(loaded_policy)
    assert fat["both_upright"] is True
    # Higher fatigue naturally increases postural micro-sway
    assert fat["sway_increase_ratio"] > 1.30
    # Higher fatigue softens peak actuation torque and orienting velocity gracefully
    assert fat["peak_torque_softening_ratio"] < 0.95
    assert fat["fatigued"]["peak_neck_speed_rad_s"] < fat["fresh"]["peak_neck_speed_rad_s"]
    # Subtle fatigue thoracic slouch
    assert fat["fatigued"]["mean_spine_pitch_rad"] > fat["fresh"]["mean_spine_pitch_rad"] + 0.02


def test_cognitive_intention_weight_shift_proxemics_reach_speech(
    loaded_policy: OrganicHumanMotorMLP,
) -> None:
    # 1) Weight shift onto left foot (+0.8) vs right foot (-0.8)
    com_ys = {}
    for side, ws in (("left", 0.8), ("right", -0.8)):
        sim = ArticulatedHumanDynamics(dt=0.02)
        sim.reset(fatigue_level=0.1)
        intent = CognitiveIntention(desired_weight_shift=ws)
        for _ in range(150):
            info = sim.step(loaded_policy.act(sim.observe(intent)))
            assert info["upright"] is True
            assert info["pelvis_assist_torque"] == 0.0
        com_ys[side] = sim.state.com_offset_y
    assert com_ys["left"] > 0.03
    assert com_ys["right"] < -0.03

    # 2) Proxemic backward yield
    sim_prox = ArticulatedHumanDynamics(dt=0.02)
    sim_prox.reset(fatigue_level=0.1)
    for _ in range(150):
        info = sim_prox.step(loaded_policy.act(sim_prox.observe(CognitiveIntention(proxemic_yield_x=-0.75))))
        assert info["upright"] is True
    assert sim_prox.state.com_offset_x < -0.015

    # 3) Reaching vs resting arms + co-speech gesture elevation
    sim_rest = ArticulatedHumanDynamics(dt=0.02)
    sim_rest.reset(fatigue_level=0.1)
    sim_reach = ArticulatedHumanDynamics(dt=0.02)
    sim_reach.reset(fatigue_level=0.1)
    sim_talk = ArticulatedHumanDynamics(dt=0.02)
    sim_talk.reset(fatigue_level=0.1)
    reach_intent = CognitiveIntention(reach_active=1.0, reach_rel_x=0.45, reach_rel_y=-0.18, reach_rel_z=0.10)
    talk_intent = CognitiveIntention(speech_rms_env=0.85)
    for _ in range(100):
        sim_rest.step(loaded_policy.act(sim_rest.observe(CognitiveIntention())))
        sim_reach.step(loaded_policy.act(sim_reach.observe(reach_intent)))
        sim_talk.step(loaded_policy.act(sim_talk.observe(talk_intent)))

    assert sim_reach.state.q_upper[4] - sim_rest.state.q_upper[4] > 0.35
    assert sim_talk.state.q_upper[5] - sim_rest.state.q_upper[5] > 0.25


def test_metrics_report_gpu_telemetry_and_parity(metrics_report: dict) -> None:
    assert metrics_report["schema"] == "commandagi.organic-human-motor-metrics.v1"
    assert metrics_report["weights_size_bytes"] < 200 * 1024
    gpu = metrics_report["gpu_telemetry"]
    assert "NVIDIA GB10" in gpu["gpu"]
    assert gpu["cuda_available"] is True
    assert metrics_report["parity"]["torch_vs_numpy_max_abs_diff"] < 1e-5
    assert metrics_report["parity"]["torch_vs_json_roundtrip_max_abs_diff"] < 1e-5
    if metrics_report["parity"]["nodejs"].get("node_available"):
        assert metrics_report["parity"]["nodejs"]["numpy_vs_nodejs_max_abs_diff"] < 1e-5
    assert metrics_report["anti_cheat_audits"]["unactuated_ragdoll"]["unactuated_falls"] is True
    assert metrics_report["anti_cheat_audits"]["ankle_only_no_hip_ablation"]["ankle_only_upright"] is False
    assert metrics_report["anti_cheat_audits"]["pelvis_assist_torque_nm"] == 0.0
    assert metrics_report["validation"]["perturbation_balance_standard_72kg"]["survival_rate"] == 1.0
    assert metrics_report["validation"]["perturbation_balance_randomized_morphology"]["survival_rate"] == 1.0
