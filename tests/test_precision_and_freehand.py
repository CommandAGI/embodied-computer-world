"""Precision isolation, causal provenance, freehand pencil manipulation, and G1 sustain pedal tests.

All tests execute real Rapier3D physics through public robot controls with zero state edits.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np
import pytest

from embodied_computer_world import EmbodiedComputerEnv
from embodied_computer_world.demo_policy import WorkplaceController

REPO_ROOT = Path(__file__).resolve().parent.parent


def _require_real_robot(env: EmbodiedComputerEnv) -> None:
    if not env.real_body_robot:
        pytest.skip("Requires local CommandAGI robot dynamics and geometry")


@pytest.mark.parametrize(
    ("preset", "include_humans"),
    [
        ("office_1970s", False),
        ("warehouse_dispatch", False),
        ("datacenter_noc", False),
        ("social_coworking", True),
    ],
)
def test_g1_isolated_single_key_across_all_four_desks(preset: str, include_humans: bool) -> None:
    """Unitree G1 cleanly presses isolated ['h'] (0 adjacent key bleed) + drags mouse on 4/4 desks."""
    with EmbodiedComputerEnv(
        robot="unitree-g1",
        env_preset=preset,
        render_mode=None,
        include_humans=include_humans,
    ) as env:
        _require_real_robot(env)
        obs, info = env.reset(seed=42)
        assert info["grounding_ok"]
        c = WorkplaceController(env, obs, info)
        keys_down: list[str] = []
        held = False
        dragged = False
        for _, _, info in c.computer():
            assert info["causality_report"]["ok"], f"Causality failure on {preset}: {info['causality_report']}"
            for ev in info["peripheral_events"]:
                if ev["type"] == "key_down":
                    keys_down.append(str(ev["key"]))
                elif ev["type"] == "mouse_down":
                    held = True
                elif ev["type"] == "mouse_up":
                    held = False
                elif held and ev["type"] == "mouse_move":
                    dragged = True
        assert keys_down == ["h"], f"Expected isolated ['h'] on {preset}, got {keys_down}"
        assert dragged and not held, f"Expected clean mouse drag and release on {preset}"
        cr = info["causality_report"]
        assert cr["linked"].get("key_down") == 1
        assert cr["linked"].get("mouse_down", 0) >= 1
        assert not cr["unattributed"], f"Unexpected unattributed events on {preset}: {cr['unattributed']}"


def test_written_exam_resting_pencil_passive_and_adversarial_spoof_rejected() -> None:
    """Resting gravity pencil contacts are passive (0 unattributed); spoofed strokes still fail."""
    with EmbodiedComputerEnv(
        robot="franka-research-3",
        env_preset="written_exam_hall",
        drafting_guide=True,
        render_mode=None,
    ) as env:
        _require_real_robot(env)
        obs, info = env.reset(seed=42)
        c = WorkplaceController(env, obs, info)
        for _, _, info in c.draw():
            assert info["causality_report"]["ok"]
        cr_draw = info["causality_report"]
        assert cr_draw["linked"].get("exam_writing", 0) > 100
        assert cr_draw["passive"].get("exam_writing", 0) > 0
        assert cr_draw["unattributed"].get("exam_writing", 0) == 0

        for _, _, info in c.erase():
            assert info["causality_report"]["ok"]
        cr_end = info["causality_report"]
        assert cr_end["linked"].get("exam_erasure", 0) > 100
        assert cr_end["passive"].get("exam_writing", 0) > cr_draw["passive"]["exam_writing"]
        assert cr_end["unattributed"].get("exam_writing", 0) == 0

    # Adversarial check directly on ContactTrace: unactuated active/spoofed strokes MUST fail as unattributed.
    script = """
import { ContactTrace } from './core/packages/domain/world/contact-trace.js';
import { CausalityAuditor } from './core/packages/domain/world/physical-mechanics.js';

const auditor = new CausalityAuditor();
const trace = new ContactTrace(auditor);
trace.markReset(0.0);

const settleRest = trace.output(
  { channel: 'exam_writing', sourceId: 'hex-pencil', targetId: 'exam-page-0', magnitude: 0.196, detail: { depositedMassUg: 0.011 } },
  0, 0.01, { action: { step: 0, magnitude: 0 } }
);
const idleRestWhileArmMoves = trace.output(
  { channel: 'exam_writing', sourceId: 'hex-pencil', targetId: 'exam-page-0', magnitude: 0.196, detail: { depositedMassUg: 0.011 } },
  10, 0.50, { action: { step: 10, magnitude: 0.6 } }
);
const spoofActiveForce = trace.output(
  { channel: 'exam_writing', sourceId: 'hex-pencil', targetId: 'exam-page-0', magnitude: 0.65, detail: { depositedMassUg: 0.12 } },
  11, 0.55, { action: { step: 11, magnitude: 0.6 } }
);
const spoofSlidingStroke = trace.output(
  { channel: 'exam_writing', sourceId: 'hex-pencil', targetId: 'exam-page-0', magnitude: 0.196, detail: { depositedMassUg: 0.045 } },
  12, 0.60, { action: { step: 12, magnitude: 0.6 } }
);
const spoofWithVelocity = trace.output(
  { channel: 'exam_writing', sourceId: 'hex-pencil', targetId: 'exam-page-0', magnitude: 0.196, detail: { depositedMassUg: 0.011, velMps: 0.03 } },
  13, 0.65, { action: { step: 13, magnitude: 0.6 } }
);
const spoofUnbaselinedTool = trace.output(
  { channel: 'exam_writing', sourceId: 'ballpoint-pen', targetId: 'exam-page-0', magnitude: 0.196, detail: { depositedMassUg: 0.011 } },
  14, 0.70, { action: { step: 14, magnitude: 0.6 } }
);

console.log(JSON.stringify({
  settleRest,
  idleRestWhileArmMoves,
  spoofActiveForce,
  spoofSlidingStroke,
  spoofWithVelocity,
  spoofUnbaselinedTool,
  passive: trace.passive,
  unattributed: trace.unattributed,
}));
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    res = json.loads(proc.stdout.strip().splitlines()[-1])
    assert res["settleRest"] == "passive"
    assert res["idleRestWhileArmMoves"] == "passive"
    assert res["spoofActiveForce"] == "unattributed"
    assert res["spoofSlidingStroke"] == "unattributed"
    assert res["spoofWithVelocity"] == "unattributed"
    assert res["spoofUnbaselinedTool"] == "unattributed"
    assert res["passive"]["exam_writing"] == 2
    assert res["unattributed"]["exam_writing"] == 4


def test_franka_freehand_pencil_pickup_write_and_release_without_guide() -> None:
    """FR3 grasps hex-pencil freehand (drafting_guide=False), writes real graphite on notebook, and releases."""
    with EmbodiedComputerEnv(
        robot="franka-research-3",
        env_preset="written_exam_hall",
        drafting_guide=False,
        max_steps=600,
        render_mode=None,
    ) as env:
        _require_real_robot(env)
        obs, info = env.reset(seed=42)
        assert info["grounding_ok"]
        rgb_before = env.get_paper_rgb()
        assert rgb_before is not None and rgb_before.ndim == 3
        rgb_before = rgb_before.copy()

        rest_z = float(info["hardware"]["hex-pencil"]["pos"][2])
        assert rest_z < 0.76, "Expected freehand pencil resting horizontally on maple table (no drafting guide)"

        c = WorkplaceController(env, obs, info)
        max_pencil_z = rest_z
        min_pencil_x = float(info["hardware"]["hex-pencil"]["pos"][0])
        for _, _, info in c.draw():
            assert info["causality_report"]["ok"]
            pos = info["hardware"]["hex-pencil"]["pos"]
            max_pencil_z = max(max_pencil_z, float(pos[2]))
            min_pencil_x = min(min_pencil_x, float(pos[0]))

        rgb_after = env.get_paper_rgb()
        assert rgb_after is not None
        diff = np.abs(rgb_after.astype(np.int16) - rgb_before.astype(np.int16)).max(axis=-1)
        changed_px = int((diff > 10).sum())

        exam = info["domain_telemetry"]["mechanisms"]["exam"]
        cr = info["causality_report"]
        assert max_pencil_z - rest_z > 0.12, f"Expected freehand pencil lift > 12 cm, got {(max_pencil_z - rest_z)*100:.1f} cm"
        assert min_pencil_x < 0.05, f"Expected pencil transported over exam notebook, min_x={min_pencil_x:.3f}"
        assert exam["inkPixelCount"] > 20
        assert exam["totalMarks"] > 20
        assert exam["depositedMassUg"] > 0.5
        assert changed_px > 20, f"Expected verifiable graphite pixels on get_paper_rgb(), got {changed_px}"
        assert cr["ok"] is True
        assert cr["linked"].get("exam_writing", 0) > 20
        assert cr["unattributed"].get("exam_writing", 0) == 0


def test_g1_physical_sustain_pedal_and_isolated_c4_sympathetic_resonance() -> None:
    """Unitree G1 physically walks onto & depresses piano-pedal-sustain while striking isolated C4."""
    with EmbodiedComputerEnv(
        robot="unitree-g1",
        env_preset="piano_conservatory",
        render_mode=None,
        audio_sample_rate=24000,
        record_video_audio_hz=24000,
    ) as env:
        _require_real_robot(env)
        obs, info = env.reset(seed=42)
        assert info["grounding_ok"]
        c = WorkplaceController(env, obs, info)
        reachable, reason = c.sustain_pedal_reachable()
        assert reachable is True, reason

        walk_notes: list[int] = []
        for _, _, info in c.press_sustain_pedal():
            assert info["causality_report"]["ok"]
            walk_notes.extend(e["midi"] for e in info["acoustic_events"] if e["kind"] == "piano_note")
        assert walk_notes == [], f"Expected 0 accidental notes during pedal approach, got {walk_notes}"

        piano_after_pedal = info["domain_telemetry"]["mechanisms"]["piano"]
        pedal_hw = info["hardware"]["piano-pedal-sustain"]
        assert piano_after_pedal["sustainPedal"] >= 0.50
        assert pedal_hw["depressionM"] >= 0.014

        notes = []
        sustain_at_strike: list[float] = []
        max_sympathetic = 0.0
        for _, obs, info in c.strike(midi=60, side="right"):
            assert info["causality_report"]["ok"]
            piano = info["domain_telemetry"]["mechanisms"]["piano"]
            max_sympathetic = max(max_sympathetic, float(piano["sympatheticEnergy"]))
            for ev in info["acoustic_events"]:
                if ev["kind"] == "piano_note":
                    notes.append(ev)
                    sustain_at_strike.append(float(piano["sustainPedal"]))

        for _ in range(15):
            _, _, _, _, info = env.step(np.zeros(env.n_joints, dtype=np.float32))
            assert info["causality_report"]["ok"]
            piano = info["domain_telemetry"]["mechanisms"]["piano"]
            max_sympathetic = max(max_sympathetic, float(piano["sympatheticEnergy"]))

        assert [n["midi"] for n in notes] == [60], f"Expected isolated C4 ([60]), got {[n['midi'] for n in notes]}"
        assert notes[0]["displacementM"] >= 0.005
        assert notes[0]["velocityMps"] >= 0.02
        sustain_pedal_depressed = all(s >= 0.50 for s in sustain_at_strike) and (
            float(info["domain_telemetry"]["mechanisms"]["piano"]["sustainPedal"]) >= 0.50
        )
        assert sustain_pedal_depressed is True
        assert max_sympathetic > 0.0, "Expected coupled sympathetic piano resonance with sustain pedal depressed"
        assert float(np.max(np.abs(env.recorded_hi_audio))) > 1e-5
        cr = info["causality_report"]
        assert cr["ok"] is True
        assert cr["linked"] == {"piano_note": 1}
        assert not cr["unattributed"]
