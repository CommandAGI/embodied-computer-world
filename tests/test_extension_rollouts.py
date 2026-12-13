"""End-to-end physically grounded robot-driven rollouts for embodied frontier extensions.

Verifies all four mechanisms with strict zero-cheating physical causality:
  1. Wet-lab Franka micropipette fluid transfer (conserved volume < 1e-18 m^3) +
     coaxial microscope focus knob rotation (focusScore >= 0.85, causality_report ok).
  2. Articulated robot drum kit strike -> physical contact impulse + non-zero membraneModes
     audio RMS (and exact 0.0 hits/impulse/RMS when hovering).
  3. Articulated robot oil painting -> palette pigment load (conserved volume) + canvas sweep
     -> non-zero painted RGB pixels graded by WrittenExamEvaluator (and 0 pixels when hovering).
  4. Articulated robot datacenter NVMe hot-swap -> physical extraction of faulty drive 0 +
     physical alignment, insertion, and latching of spare replacement drive.
"""

from __future__ import annotations

import numpy as np
import pytest

from embodied_computer_world import EmbodiedComputerEnv
from embodied_computer_world.extension_policies import (
    run_robot_drum_rollout,
    run_robot_nvme_hotswap_rollout,
    run_robot_painting_rollout,
    run_wet_lab_pipette_and_focus,
)


def test_wet_lab_franka_micropipette_transfer_and_microscope_focus():
    with EmbodiedComputerEnv(robot="franka-research-3", env_preset="wet_lab_clinic", render_mode=None) as probe:
        if not probe.real_body_robot:
            pytest.skip("Requires local Franka Research 3 device dynamics and geometry")

    res = run_wet_lab_pipette_and_focus(seed=42)

    assert res["causality_ok"] is True
    assert res["causality_report"]["ok"] is True

    # Micropipette physical fluid transfer & strict conservation
    assert res["max_tip_ul"] > 100.0
    assert res["delivered_ul"] > 100.0
    assert res["final_fluid"]["sourceVialUl"] < res["initial_fluid"]["sourceVialUl"] - 100.0
    assert res["conservation_error_m3"] < 1e-18

    # Optical microscope coaxial focus knob turned from out-of-focus to sharp focus (>= 0.85)
    assert res["initial_focus"]["focus_score"] < 0.05
    assert res["final_focus"]["focus_angle_rad"] > 0.85
    assert res["final_focus"]["focus_score"] >= 0.85
    assert res["final_focus"]["in_focus"] is True

    # Independent physical evaluator passes
    assert res["evaluation"].success is True
    assert res["evaluation"].score >= 0.85


def test_robot_drum_kit_strike_and_hover_silence():
    strike = run_robot_drum_rollout(hover=False)
    hover = run_robot_drum_rollout(hover=True)

    assert strike["causality_ok"] is True
    snare, tom = strike["heads"]
    assert snare["hits"] >= 1
    assert tom["hits"] >= 1
    assert snare["impulseNs"] > 0.1
    assert tom["impulseNs"] > 0.1
    assert strike["peak_force_n"]["mallet-on-drum"] > 1.0
    assert strike["peak_force_n"]["mallet-on-tom"] > 1.0
    assert strike["snare_res_hz"] == pytest.approx(strike["expected_snare_hz"], rel=1e-6)
    assert strike["tom_res_hz"] == pytest.approx(strike["expected_tom_hz"], rel=1e-6)
    assert strike["tom_res_hz"] > strike["snare_res_hz"]
    assert strike["audio_rms"] > 1e-3
    assert strike["snare_spectral_power"] > 0.0
    assert strike["tom_spectral_power"] > 0.0
    assert strike["evaluation"].success is True

    # Strict contact causality: hovering produces ZERO hits, ZERO impulse, and exact 0.0 audio RMS
    assert hover["causality_ok"] is True
    assert all(h["hits"] == 0 and h["impulseNs"] == 0.0 for h in hover["heads"])
    assert hover["peak_force_n"]["mallet-on-drum"] == 0.0
    assert hover["peak_force_n"]["mallet-on-tom"] == 0.0
    assert hover["audio_rms"] == 0.0
    assert float(np.max(np.abs(hover["waveform"]))) == 0.0
    assert hover["evaluation"].success is False


def test_robot_oil_painting_palette_load_canvas_sweep_and_hover_blank():
    paint = run_robot_painting_rollout(hover=False, pigment_index=2)
    hover = run_robot_painting_rollout(hover=True, pigment_index=2)

    assert paint["causality_ok"] is True

    # Phase 1: Palette contact physically loaded blue pigment onto brush toolState with conserved volume
    assert paint["peak_force_n"]["oil-on-palette"] > 0.5
    assert paint["after_palette_state"]["brushMl"] > paint["initial_state"]["brushMl"]
    assert paint["after_palette_state"]["paletteMl"][2] < paint["initial_state"]["paletteMl"][2]
    assert paint["after_palette_state"]["pigmentRgb"][2] > paint["initial_state"]["pigmentRgb"][2] + 15.0
    assert paint["after_palette_state"]["depositedMassUg"] == 0.0
    assert paint["palette_conservation_err_ml"] < 1e-12

    # Phase 2: Positive-force sweep deposited real oil strokes onto canvas_linen RGB raster
    assert paint["peak_force_n"]["oil-on-canvas"] > 0.5
    assert paint["final_state"]["depositedMassUg"] > 0.0
    assert paint["final_state"]["strokeSteps"] > 10
    assert paint["final_state"]["brushMl"] < paint["after_palette_state"]["brushMl"]
    assert paint["painted_pixels"] > 1000
    assert paint["ink_coverage"] > 0.01
    assert not np.array_equal(paint["canvas_rgb"], paint["blank_rgb"])

    # Independent pixel-space WrittenExamEvaluator grades the painted stroke
    assert paint["evaluation"].success is True
    assert paint["evaluation"].details["roi_ink_pixels"] > 500

    # Strict contact causality: hovering produces ZERO palette load, ZERO strokes, and 0 painted pixels
    assert hover["causality_ok"] is True
    assert hover["peak_force_n"]["oil-on-palette"] == 0.0
    assert hover["peak_force_n"]["oil-on-canvas"] == 0.0
    assert hover["painted_pixels"] == 0
    assert hover["ink_coverage"] == 0.0
    assert hover["final_state"]["depositedMassUg"] == 0.0
    assert hover["final_state"]["strokeSteps"] == 0
    np.testing.assert_array_equal(hover["canvas_rgb"], hover["blank_rgb"])
    assert hover["evaluation"].success is False


def test_robot_datacenter_nvme_hotswap_extract_and_latch():
    res = run_robot_nvme_hotswap_rollout()

    assert res["causality_ok"] is True
    assert res["initial_state"]["connected"] == "nvme-sled"
    assert res["initial_state"]["disconnects"] == 0
    assert res["initial_state"]["insertions"] == 0

    # Faulty drive 0 physically extracted past extraction threshold
    assert res["extracted_connected"] is None
    assert res["faulty_extracted_y"] < 0.87
    assert res["faulty_final_pos"][0] > 0.58  # Parked on staging zone clear of bay 0

    # Spare replacement drive physically inserted, seated against backplane, and latched after release
    assert res["final_state"]["connected"] == "nvme-sled-spare"
    assert res["final_state"]["disconnects"] == 1
    assert res["final_state"]["insertions"] == 1
    assert res["peak_force_n"]["spare-on-backplane"] > 1.0
    assert res["seat_error_m"] < 0.005
    assert res["evaluation"].success is True
