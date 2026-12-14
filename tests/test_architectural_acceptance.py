"""Architectural Acceptance Test Suites (Addendum §10 & Addendum² §15).

Comprehensive end-to-end architectural acceptance tests verifying all 11 invariants
across the upstream CommandAGI physics kernel (`core/packages/domain/world/*`,
`core/packages/runtime/adapters/sim-engine.js`, `sim-snapshot.js`) and the Python
`EmbodiedComputerEnv` / multiscale RL harness:

  1.  test_01_embodiment_parity
  2.  test_02_physical_parity_and_glass_collision
  3.  test_03_actuator_integrity
  4.  test_04_energy_integrity_and_depletion_antibypass
  5.  test_05_physiological_integrity
  6.  test_06_deformable_nedo_integrity
  7.  test_07_vibrational_and_servo_hum_integrity
  8.  test_08_authority_and_epistemic_integrity
  9.  test_09_lifecycle_and_snapshot_determinism
  10. test_10_counterfactual_causality_and_safety_integrity
  11. test_11_performance_fidelity_pareto_integrity
"""

from __future__ import annotations

import importlib
import importlib.util
import json
import math
import subprocess
from pathlib import Path
from typing import Any

import numpy as np

from embodied_computer_world import WORKPLACE_PRESETS
from embodied_computer_world.multiscale import benchmark_pareto_curve

REPO_ROOT = Path(__file__).resolve().parent.parent


def _run_node_json(script: str, *, timeout: float = 90.0) -> dict[str, Any]:
    """Execute an ES-module Node.js snippet at REPO_ROOT and parse its final JSON line."""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    if proc.returncode != 0:
        raise AssertionError(
            f"Node acceptance script exited with code {proc.returncode}.\n"
            f"--- STDERR ---\n{proc.stderr.strip()}\n"
            f"--- STDOUT ---\n{proc.stdout.strip()}"
        )
    lines = [line.strip() for line in proc.stdout.splitlines() if line.strip()]
    if not lines:
        raise AssertionError(f"Node acceptance script produced no JSON output. stderr={proc.stderr!r}")
    return json.loads(lines[-1])


# Shared JS snippet defining a valid 2-DoF bolted industrial arm device definition
_BOLTED_ARM_DEVICE_JS = """
const BOLTED_ARM_DEVICE = {
  id: 'test-bolted-arm/definition.tsx',
  name: 'Test Bolted 2-DoF Arm',
  channels: [{
    id: 'arm',
    kinematics: {
      angle: { units: 'rad' },
      base_mm: [0, 0, 0],
      base_rpy_deg: [0, 0, 0],
      tip_mm: [0, 0, 200],
      links: [
        { joint: 'j1', origin_mm: [0, 0, 100], rpy_deg: [0, 0, 0], axis: 'z', offset_mm: [0, 0, 200] },
        { joint: 'j2', origin_mm: [0, 0, 0], rpy_deg: [0, 0, 0], axis: 'y', offset_mm: [0, 0, 200] },
      ],
    },
    dynamics: {
      joints: {
        j1: {
          range_rad: [-2.5, 2.5], kp: 140, kv: 16, damping: 0.8, friction: 0.1,
          armature: 0.05, max_torque_nm: 60, max_velocity_rad_s: 4.5,
        },
        j2: {
          range_rad: [-2.0, 2.0], kp: 110, kv: 14, damping: 0.8, friction: 0.1,
          armature: 0.04, max_torque_nm: 50, max_velocity_rad_s: 4.5,
        },
      },
      links: [
        { after: 'j1', mass_kg: 1.5, com_mm: [0, 0, 100], inertia_kg_m2: [0.02, 0.02, 0.01, 0, 0, 0], hulls_mm: [] },
        { after: 'j2', mass_kg: 1.0, com_mm: [0, 0, 100], inertia_kg_m2: [0.015, 0.015, 0.008, 0, 0, 0], hulls_mm: [] },
      ],
    },
  }],
};
"""


# =============================================================================
# 1. Embodiment Parity
# =============================================================================


def test_01_embodiment_parity() -> None:
    """Human, bolted industrial arm, and floating humanoid share unified discovery, observation, action & snapshots."""
    script = f"""
import RAPIER from '@dimforge/rapier3d-compat';
import {{ SimEngine }} from './core/packages/runtime/adapters/sim-engine.js';
import {{ snapshotOf, loadSnapshot }} from './core/packages/runtime/adapters/sim-snapshot.js';
import {{
  embodimentCapabilities,
  robotInFrame,
  bodyUnitInFrame,
  ADMIN_VERBS,
}} from './core/packages/domain/world/sim-agents.js';
import {{
  resolvePhysiology,
  buildPhysiologySystem,
  resolveMind,
  resolveMuscles,
}} from './core/packages/domain/world/sim-human-state.js';

await RAPIER.init();
{_BOLTED_ARM_DEVICE_JS}

function makeScene() {{
  const phys = resolvePhysiology({{}}, {{}});
  const mind = resolveMind({{}}, {{}});
  const musc = resolveMuscles(true, {{}}, 0.55);
  return {{
    name: 'embodiment-parity',
    hz: 240,
    record_hz: 60,
    gravity: [0, 0, -9.81],
    seed: 11,
    bodies: [
      {{ id: 'floor', type: 'fixed', shape: {{ type: 'box', hx: 4, hy: 4, hz: 0.05 }}, at: [0, 0, -0.05] }},
      // Human embodiment (bodied, Hill muscles, physiology ODE, mind, face)
      {{ id: 'human-pelvis', unit: 'human', nodes: ['pelvis'], type: 'dynamic', mass: 35, shape: {{ type: 'box', hx: 0.14, hy: 0.10, hz: 0.18 }}, at: [-1.2, 0, 0.20] }},
      {{ id: 'human-arm', unit: 'human', nodes: ['arm'], type: 'dynamic', mass: 2.0, shape: {{ type: 'box', hx: 0.04, hy: 0.16, hz: 0.04 }}, at: [-1.2, 0.24, 0.28] }},
      // Floating humanoid embodiment (bodied, PD motors + battery)
      {{ id: 'g1-pelvis', unit: 'g1', nodes: ['pelvis'], type: 'dynamic', mass: 18, shape: {{ type: 'box', hx: 0.12, hy: 0.10, hz: 0.14 }}, at: [0.0, 0, 0.18] }},
      {{ id: 'g1-forearm', unit: 'g1', nodes: ['forearm'], type: 'dynamic', mass: 1.4, shape: {{ type: 'box', hx: 0.035, hy: 0.14, hz: 0.035 }}, at: [0.0, 0.20, 0.22] }},
    ],
    constraints: [
      {{
        id: 'human-elbow', type: 'revolute', a: 'human-pelvis', b: 'human-arm',
        anchor_a: [0, 0.10, 0.08], anchor_b: [0, -0.14, 0], axis: [1, 0, 0],
        limits: [-1.5, 1.5], motor: {{ target: 0, stiffness: 80, damping: 8 }},
      }},
      {{
        id: 'g1-shoulder', type: 'revolute', a: 'g1-pelvis', b: 'g1-forearm',
        anchor_a: [0, 0.10, 0.04], anchor_b: [0, -0.10, 0], axis: [1, 0, 0],
        limits: [-1.5, 1.5], motor: {{ pd: {{ q: 0, dq: 0, tau: 0, kp: 55, kd: 5 }}, max: 60 }},
      }},
    ],
    robots: [
      {{ id: 'arm-1', device: BOLTED_ARM_DEVICE.id, at: [1.4, 0, 0.0], joints: {{ j1: 0, j2: 0 }} }},
    ],
    batteries: [
      {{
        id: 'g1-bat', unit: 'g1', capacity_wh: 200, soc: 80,
        v_full: 54, v_empty: 42, r_ohm: 0.06, idle_w: 25, efficiency: 0.9, charge_w: 150,
      }},
    ],
    systems: [buildPhysiologySystem('human', phys)],
    minds: [{{ unit: 'human', ...mind }}],
    muscles: [{{ unit: 'human', ...musc }}],
    faces: [{{ unit: 'human', names: ['jawOpen', 'mouthSmileLeft'] }}],
  }};
}}

const devices = {{ [BOLTED_ARM_DEVICE.id]: BOLTED_ARM_DEVICE }};
const engineA = new SimEngine(makeScene(), {{ rapier: RAPIER, devices }});

const robotsMeta = Object.fromEntries(
  engineA.robots.map(r => [r.id, {{ joints: r.model.joints.map(j => ({{ name: j.name, lo: j.lo, hi: j.hi }})) }}])
);
const caps = {{
  human: embodimentCapabilities(engineA.scene, 'human', {{ robots: robotsMeta, mode: 'embodied' }}),
  arm: embodimentCapabilities(engineA.scene, 'arm-1', {{ robots: robotsMeta, mode: 'embodied' }}),
  g1: embodimentCapabilities(engineA.scene, 'g1', {{ robots: robotsMeta, mode: 'embodied' }}),
}};

// Issue physically grounded commands across all 3 embodiments
engineA.apply({{ verb: 'ctrl', robot: 'arm-1', targets: {{ j1: 0.55, j2: -0.45 }} }});
engineA.apply({{ verb: 'motor', constraint: 'human-elbow', target: 0.65 }});
engineA.apply({{ verb: 'pd', set: {{ 'g1-shoulder': {{ q: 0.60, kp: 55, kd: 5 }} }} }});

for (let i = 0; i < 60; i++) engineA.step();

const frameMid = engineA.frame();
const sensorsMid = engineA.sensors();
const obsMid = {{
  arm: robotInFrame(engineA.layout, frameMid, 'arm-1'),
  human: bodyUnitInFrame(engineA.layout, frameMid, engineA.scene, 'human', sensorsMid),
  g1: bodyUnitInFrame(engineA.layout, frameMid, engineA.scene, 'g1', sensorsMid),
}};

// Deterministic snapshotOf() -> loadSnapshot() into a fresh engine
const snap = snapshotOf(engineA);
const engineB = new SimEngine(makeScene(), {{ rapier: RAPIER, devices }});
loadSnapshot(engineB, snap);

for (let i = 0; i < 40; i++) {{
  engineA.step();
  engineB.step();
}}

const fA = engineA.frame();
const fB = engineB.frame();
let maxFrameDiff = 0;
for (let i = 0; i < fA.length; i++) {{
  const d = Math.abs(fA[i] - fB[i]);
  if (d > maxFrameDiff) maxFrameDiff = d;
}}

console.log(JSON.stringify({{
  adminVerbs: ADMIN_VERBS,
  caps,
  obsMid,
  frameLengthEqual: fA.length === fB.length,
  maxFrameDiff,
  batteriesExactEqual: JSON.stringify(engineA.batteriesNow()) === JSON.stringify(engineB.batteriesNow()),
  actuatorsExactEqual: JSON.stringify(engineA.actuators()) === JSON.stringify(engineB.actuators()),
}}));
"""
    res = _run_node_json(script)
    admin_verbs = set(res["adminVerbs"])
    caps = res["caps"]

    # Unified capability discovery across all 3 embodiments
    for key in ("human", "arm", "g1"):
        c = caps[key]
        assert c is not None
        assert set(c.keys()) >= {"id", "kind", "joints", "verbs", "sensors", "resources", "mode"}
        assert c["mode"] == "embodied"
        assert len(c["joints"]) >= 1
        assert "joints" in c["sensors"] and "lifecycle" in c["sensors"]
        assert admin_verbs.isdisjoint(set(c["verbs"])), f"Embodied verbs leaked admin verbs for {key}: {c['verbs']}"

    assert caps["human"]["kind"] == "bodied"
    assert caps["human"]["resources"]["hasPhysiology"] is True
    assert caps["human"]["resources"]["hasMuscles"] is True
    assert "physiology" in caps["human"]["sensors"] and "muscles" in caps["human"]["sensors"]

    assert caps["arm"]["kind"] == "chain"
    assert len(caps["arm"]["joints"]) == 2
    assert {"ctrl", "ik", "stop", "speak"}.issubset(set(caps["arm"]["verbs"]))
    assert "tool" in caps["arm"]["sensors"]

    assert caps["g1"]["kind"] == "bodied"
    assert caps["g1"]["resources"]["hasBattery"] is True
    assert caps["g1"]["resources"]["hasPdMotors"] is True
    assert {"actuators", "battery"}.issubset(set(caps["g1"]["sensors"]))
    assert {"loco", "lowcmd", "arm_sdk"}.issubset(set(caps["g1"]["verbs"]))

    # Unified observations & real physical motion across all 3 embodiments
    obs_mid = res["obsMid"]
    assert abs(obs_mid["arm"]["joints"]["j1"]["q"]) > 0.05
    assert abs(obs_mid["arm"]["joints"]["j2"]["q"]) > 0.05
    assert abs(obs_mid["human"]["joints"]["elbow"]) > 0.05
    assert obs_mid["human"]["physiology"] is not None
    assert abs(obs_mid["g1"]["joints"]["shoulder"]) > 0.05

    # Exact bit-for-bit snapshot determinism
    assert res["frameLengthEqual"] is True
    assert res["maxFrameDiff"] == 0.0
    assert res["batteriesExactEqual"] is True
    assert res["actuatorsExactEqual"] is True


# =============================================================================
# 2. Physical Parity & Borosilicate Glass Draft-Shield Collision
# =============================================================================


def test_02_physical_parity_and_glass_collision() -> None:
    """All 13 presets pass physical integrity audit; lab-balance glass blocks lateral probes while top aperture admits."""
    script = """
import RAPIER from '@dimforge/rapier3d-compat';
import { SimEngine } from './core/packages/runtime/adapters/sim-engine.js';
import { WORKPLACE_PRESETS, buildWorkplaceEnvironment } from './core/packages/domain/world/workplace-suite.js';
import { auditPhysicalIntegrity } from './core/packages/domain/world/physical-integrity-audit.js';

await RAPIER.init();

// Part A: Audit ALL 13 workplace presets (which invoke installHardware & installExtensions)
const audits = {};
for (const preset of WORKPLACE_PRESETS) {
  const ws = buildWorkplaceEnvironment({ preset, seed: 42, includeHumans: false, dustParticleCount: 0 });
  const report = auditPhysicalIntegrity({
    bodies: ws.bodies,
    constraints: ws.constraints,
    contacts: ws.contacts,
    cadBodyLooks: ws.cadBodyLooks,
    preset,
    requireAllMaterials: true,
  });
  audits[preset] = {
    ok: report.ok,
    summary: report.summary,
    violations: report.violations,
  };
}

// Part B: Live Rapier collision test on wet_lab_clinic lab-balance glass draft shield
const wsLat = buildWorkplaceEnvironment({ preset: 'wet_lab_clinic', seed: 42, includeHumans: false, dustParticleCount: 0 });
wsLat.bodies.push({
  id: 'lateral-probe',
  type: 'dynamic',
  mass: 0.05,
  shape: { type: 'sphere', r: 0.012 },
  at: [-0.56, 0.44, 0.98],
  vel: [0, 1.8, 0],
});
wsLat.contacts.push(
  { id: 'lat-probe-glass', a: 'lateral-probe', b: 'lab-balance', report: ['count', 'normal', 'slip', 'point'] },
  { id: 'lat-probe-pan', a: 'lateral-probe', b: 'lab-balance-pan', report: ['count', 'normal', 'slip', 'point'] },
);

const engLat = new SimEngine({
  name: 'lab-balance-lateral',
  hz: 240,
  record_hz: 60,
  gravity: [0, 0, 0],
  contact_hz: 120,
  bodies: wsLat.bodies,
  constraints: wsLat.constraints,
  contacts: wsLat.contacts,
}, { rapier: RAPIER });

let lateralMaxY = -Infinity;
let lateralPeakGlassForceN = 0;
let lateralPeakPanForceN = 0;
for (let i = 0; i < 80; i++) {
  engLat.step();
  const p = engLat.bodies.get('lateral-probe').rb.translation();
  if (p.y > lateralMaxY) lateralMaxY = p.y;
  for (const c of engLat.contacts) {
    if (c.spec.id === 'lat-probe-glass') lateralPeakGlassForceN = Math.max(lateralPeakGlassForceN, c.state[1]);
    if (c.spec.id === 'lat-probe-pan') lateralPeakPanForceN = Math.max(lateralPeakPanForceN, c.state[1]);
  }
}

// Part C: Vertical entry through the open top aperture reaches lab-balance-pan
const wsTop = buildWorkplaceEnvironment({ preset: 'wet_lab_clinic', seed: 42, includeHumans: false, dustParticleCount: 0 });
wsTop.bodies.push({
  id: 'top-probe',
  type: 'dynamic',
  mass: 0.06,
  shape: { type: 'sphere', r: 0.010 },
  at: [-0.56, 0.592, 1.18],
});
wsTop.contacts.push(
  { id: 'top-probe-pan', a: 'top-probe', b: 'lab-balance-pan', report: ['count', 'normal', 'slip', 'point'] },
);

const engTop = new SimEngine({
  name: 'lab-balance-top',
  hz: 240,
  record_hz: 60,
  gravity: [0, 0, -9.81],
  contact_hz: 120,
  bodies: wsTop.bodies,
  constraints: wsTop.constraints,
  contacts: wsTop.contacts,
}, { rapier: RAPIER });

const panZInitial = engTop.bodies.get('lab-balance-pan').rb.translation().z;
let topMinZ = Infinity;
let topPeakPanForceN = 0;
let panMinZ = Infinity;
for (let i = 0; i < 140; i++) {
  engTop.step();
  const p = engTop.bodies.get('top-probe').rb.translation();
  const pz = engTop.bodies.get('lab-balance-pan').rb.translation().z;
  if (p.z < topMinZ) topMinZ = p.z;
  if (pz < panMinZ) panMinZ = pz;
  for (const c of engTop.contacts) {
    if (c.spec.id === 'top-probe-pan') topPeakPanForceN = Math.max(topPeakPanForceN, c.state[1]);
  }
}

console.log(JSON.stringify({
  presetCount: WORKPLACE_PRESETS.length,
  presets: WORKPLACE_PRESETS,
  audits,
  lateral: { maxY: lateralMaxY, peakGlassForceN: lateralPeakGlassForceN, peakPanForceN: lateralPeakPanForceN },
  vertical: { minZ: topMinZ, peakPanForceN: topPeakPanForceN, panZInitial, panMinZ },
}));
"""
    res = _run_node_json(script)
    assert res["presetCount"] == 13
    assert set(res["presets"]) == set(WORKPLACE_PRESETS)

    for preset, audit in res["audits"].items():
        assert audit["ok"] is True, f"Preset {preset} failed integrity audit: {audit['violations']}"
        s = audit["summary"]
        assert s["visualColliderMismatches"] == 0, f"{preset} has visual/collider mismatches: {s}"
        assert s["exclusionsInvalid"] == 0, f"{preset} has invalid collide:false exclusions: {s}"
        assert s["materialCoverage"] == 1.0, f"{preset} missing authoritative material coverage: {s}"
        assert s["missingMaterials"] == 0, f"{preset} has missing materials: {s}"

    # Lateral probe physically blocked by borosilicate glass wall (wall at y ~ 0.504 m)
    lat = res["lateral"]
    assert lat["peakGlassForceN"] > 0.5, f"Expected glass wall impact force, got {lat}"
    assert lat["maxY"] < 0.52, f"Lateral probe penetrated past front glass wall: maxY={lat['maxY']}"
    assert lat["peakPanForceN"] == 0.0, f"Lateral probe must not reach weighing pan: {lat}"

    # Vertical probe passes cleanly through open top doorway and lands on lab-balance-pan (z ~ 0.908 m)
    vert = res["vertical"]
    assert vert["minZ"] < 0.96, f"Vertical probe did not enter open top doorway: minZ={vert['minZ']}"
    assert vert["peakPanForceN"] > 0.2, f"Vertical probe did not land on lab-balance-pan: {vert}"
    assert vert["panMinZ"] < vert["panZInitial"] - 1e-4, f"Pan did not deflect under probe weight: {vert}"


# =============================================================================
# 3. Actuator Integrity
# =============================================================================


def test_03_actuator_integrity() -> None:
    """SimEngine tracks {requestedTau, admissibleTau, appliedTau, powerW} and work matches integral(tau * dq dt)."""
    script = f"""
import RAPIER from '@dimforge/rapier3d-compat';
import {{ SimEngine }} from './core/packages/runtime/adapters/sim-engine.js';

await RAPIER.init();
{_BOLTED_ARM_DEVICE_JS}

const hz = 240;
const dt = 1 / hz;

const engine = new SimEngine({{
  name: 'actuator-integrity',
  hz,
  record_hz: 60,
  gravity: [0, 0, 0],
  bodies: [
    {{ id: 'pd-base', unit: 'pd-bot', type: 'fixed', shape: {{ type: 'box', hx: 0.1, hy: 0.1, hz: 0.1 }}, at: [0, 0, 0.5] }},
    {{ id: 'pd-link', unit: 'pd-bot', type: 'dynamic', mass: 1.5, shape: {{ type: 'box', hx: 0.04, hy: 0.20, hz: 0.04 }}, at: [0, 0.32, 0.5] }},
  ],
  constraints: [
    {{
      id: 'pd-bot-j1', type: 'revolute', a: 'pd-base', b: 'pd-link',
      anchor_a: [0, 0.12, 0], anchor_b: [0, -0.20, 0], axis: [0, 0, 1],
      limits: [-2.8, 2.8],
      motor: {{ pd: {{ q: 0, dq: 0, tau: 0, kp: 0, kd: 0 }}, max: 6, friction: 0 }},
    }},
  ],
  contacts: [
    {{ id: 'pd-j1-pair', a: 'pd-base', b: 'pd-link', collide: false }},
  ],
  robots: [
    {{ id: 'arm-1', device: BOLTED_ARM_DEVICE.id, at: [1.5, 0, 0], joints: {{ j1: 0, j2: 0 }} }},
  ],
}}, {{ rapier: RAPIER, devices: {{ [BOLTED_ARM_DEVICE.id]: BOLTED_ARM_DEVICE }} }});

// Drive pdMotors with requestedTau (10 N*m) exceeding max (6 N*m) to verify requestedTau vs admissibleTau clamping,
// accelerating freely in zero gravity without hitting joint limits so W = int(tau * dq dt) == Delta KE!
engine.apply({{ verb: 'pd', set: {{ 'pd-bot-j1': {{ q: 0, kp: 0, kd: 0, tau: 10 }} }} }});
engine.apply({{ verb: 'ctrl', robot: 'arm-1', targets: {{ j1: 0.9, j2: -0.7 }} }});

let pdIntegralPosWorkJ = 0;
let pdIntegralTrapWorkJ = 0;
let prevQ = 0;
let armIntegralWorkJ = 0;
let sawClamping = false;
let samplePdAct = null;
let peakArmReqNorm = 0;
let peakArmAppNorm = 0;
let peakArmMechW = 0;

const rbLink = engine.bodies.get('pd-link').rb;
const rArm = engine.robots.find(r => r.id === 'arm-1');

for (let i = 0; i < 45; i++) {{
  engine.step();
  const act = engine.actuators()['pd-bot-j1'];
  if (i === 0) samplePdAct = act;
  if (Math.abs(act.requestedTau) > Math.abs(act.admissibleTau) + 1e-6) sawClamping = true;
  pdIntegralPosWorkJ += Math.max(0, act.powerW) * dt;
  const qNow = engine.jointState(engine.jointValues.get('pd-bot-j1')).th;
  pdIntegralTrapWorkJ += act.appliedTau * (qNow - prevQ);
  prevQ = qNow;

  let stepArmW = 0;
  for (let j = 0; j < rArm.model.joints.length; j++) {{
    stepArmW += Math.abs((rArm.state.servoEffort[j] ?? 0) * (rArm.state.qd[j] ?? 0));
  }}
  armIntegralWorkJ += stepArmW * dt;

  const armAcc = engine.actuatorAccounting['arm-1'];
  if (armAcc) {{
    peakArmReqNorm = Math.max(peakArmReqNorm, armAcc.requestedEffortNorm);
    peakArmAppNorm = Math.max(peakArmAppNorm, armAcc.appliedEffortNorm);
    peakArmMechW = Math.max(peakArmMechW, armAcc.mechanicalPowerW);
  }}
}}

// Measure kinetic energy of the frictionless zero-gravity pd-link: W = int(tau * dq dt) == Delta KE
const v = rbLink.linvel();
const w = rbLink.angvel();
const mass = rbLink.mass();
const keLin = 0.5 * mass * (v.x * v.x + v.y * v.y + v.z * v.z);
// Box (hx=0.04, hy=0.20, hz=0.04) rotational inertia about z through COM: m/12 * ((2*hx)^2 + (2*hy)^2)
const izzCom = (mass / 12) * ((0.08 ** 2) + (0.40 ** 2));
const keRot = 0.5 * izzCom * (w.z * w.z);
const keTotal = keLin + keRot;

console.log(JSON.stringify({{
  samplePdAct,
  sawClamping,
  pdIntegralPosWorkJ,
  pdIntegralTrapWorkJ,
  pdRecordedEnergyJ: engine.actuatorAccounting['pd-bot'].energyConsumedJ,
  keTotal,
  armIntegralWorkJ,
  armRecordedEnergyJ: engine.actuatorAccounting['arm-1'].energyConsumedJ,
  peakArmReqNorm,
  peakArmAppNorm,
  peakArmMechW,
}}));
"""
    res = _run_node_json(script)
    sample = res["samplePdAct"]
    for field in ("q", "dq", "tau", "requestedTau", "admissibleTau", "appliedTau", "powerW"):
        assert field in sample and math.isfinite(sample[field]), f"Missing/non-finite actuator field {field}: {sample}"
    assert res["sawClamping"] is True, "Expected requestedTau > admissibleTau saturation clamping on pdMotor"

    # PD motor positive mechanical work matches engine accounting ledger exactly
    assert res["pdIntegralPosWorkJ"] > 0.5
    assert abs(res["pdIntegralPosWorkJ"] - res["pdRecordedEnergyJ"]) < 1e-9

    # Mechanical work integral(tau * dq dt) matches rigid-body kinetic energy gain (zero gravity, zero friction)
    rel_ke_err = abs(res["pdIntegralTrapWorkJ"] - res["keTotal"]) / max(res["keTotal"], 1e-6)
    assert rel_ke_err < 0.05, f"Mechanical work integral diverged from KE: W={res['pdIntegralTrapWorkJ']}, KE={res['keTotal']}"
    # Also verify Euler sum(powerW * dt) tracks true work closely (< 5%)
    rel_euler_err = abs(res["pdIntegralPosWorkJ"] - res["keTotal"]) / max(res["keTotal"], 1e-6)
    assert rel_euler_err < 0.05, f"Ledger energyConsumedJ diverged from KE: E={res['pdIntegralPosWorkJ']}, KE={res['keTotal']}"

    # Bolted scene.robots effort & mechanical work accounting
    assert res["peakArmReqNorm"] > 1.0
    assert res["peakArmAppNorm"] > 1.0
    assert res["peakArmMechW"] > 0.5
    assert res["armIntegralWorkJ"] > 0.1
    assert abs(res["armIntegralWorkJ"] - res["armRecordedEnergyJ"]) < 1e-9


# =============================================================================
# 4. Energy Integrity, Conservation & Depletion Anti-Bypass
# =============================================================================


def test_04_energy_integrity_and_depletion_antibypass() -> None:
    """Verify discharge, idle draw, dE/dt=Pin-Pout (<1e-6 J), hard 0-torque when empty, thermal >=78C shutdown, contact charge."""
    script = f"""
import RAPIER from '@dimforge/rapier3d-compat';
import {{ SimEngine }} from './core/packages/runtime/adapters/sim-engine.js';
import {{ verifyEnergyConservation }} from './core/packages/domain/world/device-lifecycle.js';

await RAPIER.init();
{_BOLTED_ARM_DEVICE_JS}

// --- Part A: Idle draw, active discharge, exact dE = E_in - E_out conservation (<1e-6 J) ---
const engCons = new SimEngine({{
  name: 'energy-conservation',
  hz: 240,
  record_hz: 60,
  gravity: [0, 0, -9.81],
  bodies: [
    {{ id: 'b-base', unit: 'u1', type: 'fixed', shape: {{ type: 'box', hx: 0.1, hy: 0.1, hz: 0.1 }}, at: [0, 0, 0.5] }},
    {{ id: 'b-arm', unit: 'u1', type: 'dynamic', mass: 1.5, shape: {{ type: 'box', hx: 0.04, hy: 0.18, hz: 0.04 }}, at: [0, 0.22, 0.5] }},
  ],
  constraints: [
    {{
      id: 'u1-j1', type: 'revolute', a: 'b-base', b: 'b-arm',
      anchor_a: [0, 0.04, 0], anchor_b: [0, -0.18, 0], axis: [1, 0, 0],
      limits: [-2, 2], motor: {{ pd: {{ q: 0, dq: 0, tau: 0, kp: 0, kd: 0 }}, max: 60 }},
    }},
  ],
  batteries: [
    {{
      id: 'bat1', unit: 'u1', capacity_wh: 0.5, soc: 80,
      v_full: 54, v_empty: 42, r_ohm: 0.25, idle_w: 15, efficiency: 0.88, copper_w_per_nm2: 0.04, charge_w: 100,
    }},
  ],
}}, {{ rapier: RAPIER }});

const initWh = engCons.batteriesNow().bat1.wh;
for (let i = 0; i < 48; i++) engCons.step();
const afterIdle = engCons.batteriesNow().bat1;

engCons.apply({{ verb: 'pd', set: {{ 'u1-j1': {{ q: 1.0, kp: 80, kd: 4, tau: 20 }} }} }});
for (let i = 0; i < 72; i++) engCons.step();
const afterActive = engCons.batteriesNow().bat1;

const conservation = verifyEnergyConservation({{
  deltaStoredJ: (afterActive.wh - initWh) * 3600,
  energyInJ: afterActive.energy_in_j,
  energyOutJ: afterActive.energy_out_j,
  tolJ: 1e-6,
}});

// --- Part B: Hard zero-torque anti-bypass when empty (wh === 0) on BOTH pdMotors AND bolted scene.robots ---
const engEmpty = new SimEngine({{
  name: 'depletion-antibypass',
  hz: 240,
  record_hz: 60,
  gravity: [0, 0, 0],
  bodies: [
    {{ id: 'eb-base', unit: 'ebot', type: 'fixed', shape: {{ type: 'box', hx: 0.1, hy: 0.1, hz: 0.1 }}, at: [0, 0, 0.5] }},
    {{ id: 'eb-arm', unit: 'ebot', type: 'dynamic', mass: 1.0, shape: {{ type: 'box', hx: 0.04, hy: 0.16, hz: 0.04 }}, at: [0, 0.20, 0.5] }},
  ],
  constraints: [
    {{
      id: 'ebot-j1', type: 'revolute', a: 'eb-base', b: 'eb-arm',
      anchor_a: [0, 0.04, 0], anchor_b: [0, -0.16, 0], axis: [0, 0, 1],
      limits: [-2.5, 2.5], motor: {{ pd: {{ q: 0, dq: 0, tau: 0, kp: 0, kd: 0 }}, max: 80 }},
    }},
  ],
  robots: [
    {{ id: 'arm-empty', device: BOLTED_ARM_DEVICE.id, at: [1.5, 0, 0], joints: {{ j1: 0, j2: 0 }} }},
  ],
  batteries: [
    {{
      id: 'bat-pd', unit: 'ebot', capacity_wh: 0.01, soc: 0.5,
      v_full: 54, v_empty: 42, r_ohm: 0.1, idle_w: 500, efficiency: 0.9, charge_w: 100,
    }},
    {{
      id: 'bat-arm', unit: 'arm-empty', capacity_wh: 0.01, soc: 0.5,
      v_full: 54, v_empty: 42, r_ohm: 0.1, idle_w: 500, efficiency: 0.9, charge_w: 100,
    }},
  ],
}}, {{ rapier: RAPIER, devices: {{ [BOLTED_ARM_DEVICE.id]: BOLTED_ARM_DEVICE }} }});

// Run until both tiny batteries hit exact wh === 0
for (let i = 0; i < 150; i++) engEmpty.step();
const batsEmpty = engEmpty.batteriesNow();
const armQBefore = Array.from(engEmpty.robots[0].state.q);

// Immediately issue FRESH high-torque pd and ctrl commands AFTER depletion
engEmpty.apply({{ verb: 'pd', set: {{ 'ebot-j1': {{ q: 1.5, tau: 60, kp: 200, kd: 5 }} }} }});
engEmpty.apply({{ verb: 'ctrl', robot: 'arm-empty', targets: {{ j1: 1.4, j2: -1.1 }} }});
for (let i = 0; i < 10; i++) engEmpty.step();

const pdAfterBypass = engEmpty.actuators()['ebot-j1'];
const armAccAfterBypass = engEmpty.actuatorAccounting['arm-empty'];
const armQAfter = Array.from(engEmpty.robots[0].state.q);

// --- Part C: Thermal protective shutdown (>= 78 C) ---
const engTherm = new SimEngine({{
  name: 'thermal-shutdown',
  hz: 240,
  record_hz: 60,
  gravity: [0, 0, 0],
  bodies: [
    {{ id: 'tb-base', unit: 'tbot', type: 'fixed', shape: {{ type: 'box', hx: 0.1, hy: 0.1, hz: 0.1 }}, at: [0, 0, 0.5] }},
    {{ id: 'tb-arm', unit: 'tbot', type: 'dynamic', mass: 2.0, shape: {{ type: 'box', hx: 0.04, hy: 0.18, hz: 0.04 }}, at: [0, 0.22, 0.5] }},
  ],
  constraints: [
    {{
      id: 'tbot-j1', type: 'revolute', a: 'tb-base', b: 'tb-arm',
      anchor_a: [0, 0.04, 0], anchor_b: [0, -0.18, 0], axis: [0, 0, 1],
      limits: [-0.01, 0.01], // stalled against stop for high sustained I^2*R & copper heating
      motor: {{ pd: {{ q: 0, dq: 0, tau: 45, kp: 0, kd: 0 }}, max: 60 }},
    }},
  ],
  batteries: [
    {{
      id: 'bat-therm', unit: 'tbot', capacity_wh: 50, soc: 90,
      v_full: 54, v_empty: 42, r_ohm: 1.5, idle_w: 20, efficiency: 0.85,
      copper_w_per_nm2: 0.6, charge_w: 100,
      thermal_mass_j_per_c: 4.0, cooling_w_per_c: 0.05,
    }},
  ],
}}, {{ rapier: RAPIER }});

for (let i = 0; i < 180; i++) {{
  engTherm.step();
  if (engTherm.batteriesNow()['bat-therm'].thermal_shutdown) break;
}}
const batThermTrip = engTherm.batteriesNow()['bat-therm'];
// Fresh command while thermally tripped must still yield hard zero torque
engTherm.apply({{ verb: 'pd', set: {{ 'tbot-j1': {{ tau: 55, kp: 120, q: 1.0 }} }} }});
engTherm.step();
const pdAfterThermal = engTherm.actuators()['tbot-j1'];

// --- Part D: Real Rapier physical contact charging (hovering => 0, contact => 1) ---
function makeDockScene(footZ, gravityZ) {{
  return {{
    name: 'contact-charging',
    hz: 240,
    record_hz: 60,
    gravity: [0, 0, gravityZ],
    bodies: [
      {{ id: 'charger-pad', type: 'fixed', shape: {{ type: 'box', hx: 0.20, hy: 0.20, hz: 0.02 }}, at: [0, 0, 0.02] }},
      {{ id: 'cbot-foot', unit: 'cbot', type: 'dynamic', mass: 2.0, shape: {{ type: 'box', hx: 0.08, hy: 0.08, hz: 0.02 }}, at: [0, 0, footZ] }},
    ],
    contacts: [
      {{ id: 'dock-contact', a: 'cbot-foot', b: 'charger-pad', report: ['count', 'normal', 'slip', 'point'] }},
    ],
    batteries: [
      {{
        id: 'bat-dock', unit: 'cbot', capacity_wh: 100, soc: 50,
        v_full: 54, v_empty: 42, r_ohm: 0.05, idle_w: 5, efficiency: 0.92, charge_w: 240,
        charger_contact_id: 'dock-contact', contact_body: 'cbot-foot', dock_body: 'charger-pad',
      }},
    ],
    docks: [
      {{ id: 'dock-1', at: [0, 0], radius_m: 0.5, power_w: 240, contact_id: 'dock-contact', contact_body: 'cbot-foot', dock_body: 'charger-pad' }},
    ],
  }};
}}

// Hovering above pad (zero gravity, 12 cm air gap): charging MUST be 0
const engHover = new SimEngine(makeDockScene(0.18, 0), {{ rapier: RAPIER }});
for (let i = 0; i < 30; i++) engHover.step();
const batHover = engHover.batteriesNow()['bat-dock'];

// Resting on pad under gravity: physical contact force > 0 => charging MUST be 1
const engContact = new SimEngine(makeDockScene(0.065, -9.81), {{ rapier: RAPIER }});
const dockInitWh = engContact.batteriesNow()['bat-dock'].wh;
let peakDockForceN = 0;
for (let i = 0; i < 80; i++) {{
  engContact.step();
  const c = engContact.contacts.find(x => x.spec.id === 'dock-contact');
  if (c) peakDockForceN = Math.max(peakDockForceN, c.state[1]);
}}
const batContact = engContact.batteriesNow()['bat-dock'];
const chargeConservation = verifyEnergyConservation({{
  deltaStoredJ: (batContact.wh - dockInitWh) * 3600,
  energyInJ: batContact.energy_in_j,
  energyOutJ: batContact.energy_out_j,
  tolJ: 1e-6,
}});

console.log(JSON.stringify({{
  initWh,
  afterIdle,
  afterActive,
  conservation,
  batsEmpty,
  pdAfterBypass,
  armAccAfterBypass,
  armMaxDeltaQ: Math.max(...armQAfter.map((q, i) => Math.abs(q - armQBefore[i]))),
  batThermTrip,
  pdAfterThermal,
  batHover,
  batContact,
  peakDockForceN,
  chargeConservation,
}}));
"""
    res = _run_node_json(script)

    # Part A: Idle draw, active discharge, exact conservation (< 1e-6 J)
    assert res["afterIdle"]["wh"] < res["initWh"], "Battery must discharge under idle draw"
    assert res["afterIdle"]["power"] >= 14.5
    assert res["afterActive"]["wh"] < res["afterIdle"]["wh"]
    assert res["afterActive"]["power"] > res["afterIdle"]["power"]
    assert res["conservation"]["conserved"] is True
    assert res["conservation"]["absErrorJ"] < 1e-6

    # Part B: Hard zero-torque anti-bypass when empty (wh === 0)
    assert res["batsEmpty"]["bat-pd"]["wh"] == 0.0
    assert res["batsEmpty"]["bat-arm"]["wh"] == 0.0
    pd_b = res["pdAfterBypass"]
    assert abs(pd_b["requestedTau"]) > 20.0
    assert pd_b["admissibleTau"] == 0.0
    assert pd_b["appliedTau"] == 0.0
    assert pd_b["powerW"] == 0.0

    arm_b = res["armAccAfterBypass"]
    assert arm_b["requestedEffortNorm"] > 1.0
    assert arm_b["admissibleEffortNorm"] == 0.0
    assert arm_b["appliedEffortNorm"] == 0.0
    assert arm_b["mechanicalPowerW"] == 0.0
    assert res["armMaxDeltaQ"] == 0.0

    # Part C: Thermal protective shutdown (>= 78 C)
    assert res["batThermTrip"]["thermal_shutdown"] is True
    assert res["batThermTrip"]["temp_c"] >= 78.0
    assert res["batThermTrip"]["wh"] > 0.0, "Thermal shutdown must trigger while battery still has charge"
    assert abs(res["pdAfterThermal"]["requestedTau"]) > 20.0
    assert res["pdAfterThermal"]["admissibleTau"] == 0.0
    assert res["pdAfterThermal"]["appliedTau"] == 0.0

    # Part D: Real Rapier physical contact charging
    assert res["batHover"]["charging"] == 0
    assert res["batHover"]["energy_in_j"] == 0.0
    assert res["peakDockForceN"] > 5.0
    assert res["batContact"]["charging"] == 1
    assert res["batContact"]["energy_in_j"] > 0.0
    assert res["chargeConservation"]["conserved"] is True
    assert res["chargeConservation"]["absErrorJ"] < 1e-6


# =============================================================================
# 5. Physiological Integrity
# =============================================================================


def test_05_physiological_integrity() -> None:
    """Isometric & dynamic loads elevate metabolic W/kJ, increase fatigue monotonically, derate torque, recover, and couple in SimEngine."""
    script = """
import RAPIER from '@dimforge/rapier3d-compat';
import { SimEngine } from './core/packages/runtime/adapters/sim-engine.js';
import {
  buildHumanBiomechanics,
  stepHumanBiomechanics,
} from './core/packages/domain/world/human-biomechanics.js';
import {
  resolvePhysiology,
  buildPhysiologySystem,
} from './core/packages/domain/world/sim-human-state.js';

await RAPIER.init();

// Part A: Sustained isometric loading (25 N*m on elbow_r for 120 s)
const bio = buildHumanBiomechanics({ height_m: 1.74, weight: 0.5, muscle: 0.5, age_years: 30, body: 'neutral' });
const bmrW = bio.metabolism.bmrWatts;
const initMaxTau = bio.joints.elbow_r.admissibleMaxTorqueNm;
const initFatigue = bio.joints.elbow_r.fatigue;
const initGlycogenKj = bio.reservoirs.glycogenKj;
const hrRestBpm = bio.reservoirs.heartRateRestBpm;

const fatigueTrace = [initFatigue];
const maxTauTrace = [initMaxTau];
for (let sec = 0; sec < 120; sec++) {
  stepHumanBiomechanics(bio, { elbow_r: { torqueNm: 25, velocityRadS: 0 } }, 1.0);
  if ((sec + 1) % 10 === 0) {
    fatigueTrace.push(bio.joints.elbow_r.fatigue);
    maxTauTrace.push(bio.joints.elbow_r.admissibleMaxTorqueNm);
  }
}
const afterIso = {
  metabolicPowerW: bio.metabolism.metabolicPowerW,
  isometricPowerW: bio.metabolism.isometricPowerW,
  cumulativeEnergyKj: bio.metabolism.cumulativeEnergyKj,
  elbowFatigue: bio.joints.elbow_r.fatigue,
  elbowAdmissibleMaxTau: bio.joints.elbow_r.admissibleMaxTorqueNm,
  glycogenKj: bio.reservoirs.glycogenKj,
  heartRateBpm: bio.reservoirs.heartRateBpm,
};

// Part B: Dynamic loading elevates mechanical + metabolic power (concentric efficiency ~25%)
stepHumanBiomechanics(bio, { knee_r: { torqueNm: 60, velocityRadS: 1.5 } }, 15.0);
const afterDyn = {
  mechanicalPowerW: bio.metabolism.mechanicalPowerW,
  metabolicPowerW: bio.metabolism.metabolicPowerW,
  kneeFatigue: bio.joints.knee_r.fatigue,
};

// Part C: Rest recovery lowers fatigue and restores admissibleMaxTorqueNm
const restFatigueTrace = [bio.joints.elbow_r.fatigue];
for (let sec = 0; sec < 180; sec++) {
  stepHumanBiomechanics(bio, {}, 1.0);
  if ((sec + 1) % 30 === 0) restFatigueTrace.push(bio.joints.elbow_r.fatigue);
}
const afterRest = {
  elbowFatigue: bio.joints.elbow_r.fatigue,
  elbowAdmissibleMaxTau: bio.joints.elbow_r.admissibleMaxTorqueNm,
  metabolicPowerW: bio.metabolism.metabolicPowerW,
};

// Part D: Live SimEngine couples sustained isometric torque into <unit>-phys.exertion
const phys = resolvePhysiology({ exertion: 0 }, {});
const eng = new SimEngine({
  name: 'human-iso-coupling',
  hz: 240,
  record_hz: 60,
  gravity: [0, 0, 0],
  bodies: [
    { id: 'h1-torso', unit: 'h1', nodes: ['torso'], type: 'fixed', shape: { type: 'box', hx: 0.14, hy: 0.10, hz: 0.22 }, at: [0, 0, 1.0] },
    { id: 'h1-arm', unit: 'h1', nodes: ['arm'], type: 'dynamic', mass: 2.0, shape: { type: 'box', hx: 0.04, hy: 0.16, hz: 0.04 }, at: [0, 0.26, 1.0] },
  ],
  constraints: [
    {
      id: 'h1-elbow', type: 'revolute', a: 'h1-torso', b: 'h1-arm',
      anchor_a: [0, 0.10, 0], anchor_b: [0, -0.16, 0], axis: [1, 0, 0],
      limits: [-0.005, 0.005], // mechanical stop for pure isometric hold (dq ~ 0, tau > 0)
      motor: { pd: { q: 0, dq: 0, tau: 0, kp: 0, kd: 0 }, max: 60 },
    },
  ],
  systems: [buildPhysiologySystem('h1', phys)],
}, { rapier: RAPIER });

for (let i = 0; i < 60; i++) eng.step();
const physIdle = eng.sensors().find(s => s.robot === 'h1' && s.channel === 'physiology').values;

eng.apply({ verb: 'pd', set: { 'h1-elbow': { tau: 40, kp: 0, kd: 0 } } });
let lastDq = 0;
let lastTau = 0;
for (let i = 0; i < 240; i++) {
  eng.step();
  const a = eng.actuators()['h1-elbow'];
  lastDq = a.dq;
  lastTau = a.appliedTau;
}
const physIso = eng.sensors().find(s => s.robot === 'h1' && s.channel === 'physiology').values;

console.log(JSON.stringify({
  bmrW,
  initMaxTau,
  initFatigue,
  initGlycogenKj,
  hrRestBpm,
  fatigueTrace,
  maxTauTrace,
  afterIso,
  afterDyn,
  restFatigueTrace,
  afterRest,
  sim: {
    exertionIdle: physIdle.exertion,
    exertionIso: physIso.exertion,
    lastDq,
    lastTau,
  },
}));
"""
    res = _run_node_json(script)
    bmr_w = res["bmrW"]
    assert 40.0 < bmr_w < 150.0

    # Sustained isometric load (25 N*m, 120 s)
    iso = res["afterIso"]
    assert iso["isometricPowerW"] > 20.0
    assert iso["metabolicPowerW"] > bmr_w + 20.0
    assert iso["cumulativeEnergyKj"] > (bmr_w * 120.0 / 1000.0) + 2.0
    assert iso["glycogenKj"] < res["initGlycogenKj"]
    assert iso["heartRateBpm"] > res["hrRestBpm"]

    # Strictly monotonic fatigue increase & torque derating during sustained isometric hold
    fat_trace = res["fatigueTrace"]
    tau_trace = res["maxTauTrace"]
    for i in range(1, len(fat_trace)):
        assert fat_trace[i] > fat_trace[i - 1], f"Fatigue must increase monotonically: {fat_trace}"
        assert tau_trace[i] < tau_trace[i - 1], f"admissibleMaxTorqueNm must derate monotonically: {tau_trace}"
    assert iso["elbowAdmissibleMaxTau"] < res["initMaxTau"] * 0.90

    # Dynamic concentric load
    dyn = res["afterDyn"]
    assert dyn["mechanicalPowerW"] >= 85.0
    assert dyn["metabolicPowerW"] > bmr_w + dyn["mechanicalPowerW"] * 3.0

    # Rest recovery
    rest_trace = res["restFatigueTrace"]
    for i in range(1, len(rest_trace)):
        assert rest_trace[i] < rest_trace[i - 1], f"Fatigue must recover monotonically at rest: {rest_trace}"
    assert res["afterRest"]["elbowAdmissibleMaxTau"] > iso["elbowAdmissibleMaxTau"]
    assert abs(res["afterRest"]["metabolicPowerW"] - bmr_w) < 1e-3

    # Live SimEngine isometric torque -> human physiology exertion coupling
    sim = res["sim"]
    assert abs(sim["lastTau"]) >= 35.0
    assert abs(sim["lastDq"]) < 0.05
    assert sim["exertionIso"] > sim["exertionIdle"] + 0.01


# =============================================================================
# 6. Deformable NeDO Integrity
# =============================================================================


def test_06_deformable_nedo_integrity() -> None:
    """Live sim-nedo.js draped human garment cloth has 0 NaNs, zero penetration, 15/15 contact steps, exact save/load parity."""
    script = """
import {
  buildHumanBiomechanics,
  verifyHumanGarmentDrape,
} from './core/packages/domain/world/human-biomechanics.js';

const bio = buildHumanBiomechanics({ height_m: 1.74, weight: 0.5, muscle: 0.5, age_years: 30 });
const shirt = verifyHumanGarmentDrape(bio, { garmentType: 'shirt', steps: 15, dt: 1 / 60 });
const labCoat = verifyHumanGarmentDrape(bio, { garmentType: 'lab_coat', steps: 15, dt: 1 / 60 });

console.log(JSON.stringify({ shirt, labCoat }));
"""
    res = _run_node_json(script)
    for label in ("shirt", "labCoat"):
        r = res[label]
        assert r["passed"] is True, f"NeDO garment drape failed for {label}: {r}"
        assert r["nanCount"] == 0
        assert r["penetrationFree"] is True
        assert r["contactSteps"] == 15
        assert r["peakContactForceN"] > 0.0
        assert r["gravityDrapeDeltaZM"] < -1e-4
        assert r["maxPinDriftM"] < 1e-9
        assert r["saveLoadExactParity"] is True


# =============================================================================
# 7. Vibrational & Servo Hum Integrity
# =============================================================================


def test_07_vibrational_and_servo_hum_integrity() -> None:
    """Verify Mq''+Cq'+Kq=F damped frequency (<0.1%), exact idle 0, speed-tracking servo hum (~2x), torque scaling, and 0 inferred materials."""
    script = """
import { StructuralVibrationEngine } from './core/packages/domain/world/structural-vibration.js';
import { ContactAudio } from './core/packages/domain/world/contact-audio.js';
import { buildWorkplaceEnvironment } from './core/packages/domain/world/workplace-suite.js';

// Part A: Analytical damped natural frequency verification (< 0.1% error)
const vibFree = new StructuralVibrationEngine({ sampleRate: 48000, seed: 7 });
const sBeam = vibFree.registerStructure('beam', {
  material: 'aluminum_6061',
  lengthM: 0.35,
  widthM: 0.05,
  thicknessM: 0.02,
  nModes: 4,
  geometry: 'beam',
  boundary: 'cantilever',
});
const analyticalFreqD = sBeam.modes[0].omegaD / (2 * Math.PI);
vibFree.setModalState('beam', 0, 1e-4, 0);

const dtFree = 1 / 12000;
const crossings = [];
let prevQ = sBeam.modes[0].q;
for (let i = 1; i <= 3600; i++) {
  vibFree.stepStructures(dtFree);
  const q = sBeam.modes[0].q;
  if (prevQ <= 0 && q > 0) {
    const frac = -prevQ / (q - prevQ);
    crossings.push((i - 1 + frac) * dtFree);
  }
  prevQ = q;
}
const periods = [];
for (let i = 1; i < crossings.length; i++) periods.push(crossings[i] - crossings[i - 1]);
const meanPeriod = periods.reduce((a, b) => a + b, 0) / periods.length;
const empiricalFreqD = 1 / meanPeriod;
const freqRelError = Math.abs(empiricalFreqD - analyticalFreqD) / analyticalFreqD;

// Helper for RMS & Goertzel/DFT peak frequency estimation
function rmsOf(arr) {
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i] * arr[i];
  return Math.sqrt(s / arr.length);
}

// Part B: Exact idle = 0 vibration & 0 audio RMS
const vibIdle = new StructuralVibrationEngine({ sampleRate: 48000, seed: 13 });
vibIdle.registerStructure('link1', { material: 'aluminum_6061', lengthM: 0.32, widthM: 0.05, thicknessM: 0.025, position: [0.2, 0.4, 1.0] });
vibIdle.registerActuator('j1', { structureId: 'link1', gearRatio: 50, gearTeeth: 24, ratedTorqueNm: 40 });
for (let i = 0; i < 12; i++) {
  vibIdle.stepActuators([{ id: 'j1', torqueNm: 0, velocityRadS: 0, currentA: 0 }], 1 / 240);
}
const idlePert = vibIdle.endEffectorPerturbation('link1');
const idleAudio = vibIdle.renderActuatorAudio(2048, 48000);
const idleAudioRmsL = rmsOf(idleAudio.left);
const idleAudioRmsR = rmsOf(idleAudio.right);

// Part C: Active load -> structural displacement + speed-tracking gear-mesh hum (~2x) + monotonic torque scaling
function runServoCase(velocityRadS, torqueNm) {
  const eng = new StructuralVibrationEngine({ sampleRate: 48000, seed: 19 });
  eng.registerStructure('link1', { material: 'aluminum_6061', lengthM: 0.32, widthM: 0.05, thicknessM: 0.025, position: [0.1, 0.5, 1.3] });
  const act = eng.registerActuator('j1', { structureId: 'link1', gearRatio: 80, gearTeeth: 24, polePairs: 7, ratedTorqueNm: 40 });
  for (let i = 0; i < 36; i++) {
    eng.stepActuators([{ id: 'j1', torqueNm, velocityRadS }], 1 / 240);
  }
  const pert = eng.endEffectorPerturbation('link1');
  // Warm up 2.5 ms envelope, then render clean steady-state block for high-resolution spectral measurement
  eng.renderActuatorAudio(1024, 48000);
  const block = eng.renderActuatorAudio(16384, 48000);
  return {
    fMesh: act.fMesh,
    rmsDispUm: pert.rmsDispUm,
    audioRms: rmsOf(block.mono),
    samples: Array.from(block.mono),
  };
}

const caseSlowLow = runServoCase(0.5, 10.0);
const caseFastLow = runServoCase(1.0, 10.0);
const caseSlowHigh = runServoCase(0.5, 30.0);

// Part D: ContactAudio resolves authoritative body materials with inferredMaterialBodies === 0
const ws = buildWorkplaceEnvironment({ preset: 'wet_lab_clinic', seed: 42, includeHumans: false, dustParticleCount: 0 });
const audio = new ContactAudio(ws.bodies, ws.keys, { seed: 42, sampleRate: 48000 });
let sourcedCount = 0;
for (const b of ws.bodies) {
  if (audio.source(b.id, b.at)) sourcedCount++;
}

console.log(JSON.stringify({
  analyticalFreqD,
  empiricalFreqD,
  freqRelError,
  crossingCount: crossings.length,
  idleRmsDispUm: idlePert.rmsDispUm,
  idleAudioRmsL,
  idleAudioRmsR,
  caseSlowLow,
  caseFastLow,
  caseSlowHigh,
  contactAudio: {
    bodyCount: ws.bodies.length,
    sourcedCount,
    inferredMaterialBodies: audio.inferredMaterialBodies,
    inferredIds: [...audio.inferredMaterialBodyIds],
  },
}));
"""
    res = _run_node_json(script)

    # A. Damped modal frequency error < 0.1%
    assert res["crossingCount"] >= 8
    assert res["freqRelError"] < 0.001, (
        f"Damped frequency error {res['freqRelError']:.6f} >= 0.1% "
        f"(analytical={res['analyticalFreqD']}, empirical={res['empiricalFreqD']})"
    )

    # B. Exact idle = 0 vibration & 0 audio RMS
    assert res["idleRmsDispUm"] == 0.0
    assert res["idleAudioRmsL"] == 0.0
    assert res["idleAudioRmsR"] == 0.0

    # C. Active load produces coupled structural displacement + speed-tracking gear-mesh hum (~2.0x) + monotonic torque scaling
    slow_low = res["caseSlowLow"]
    fast_low = res["caseFastLow"]
    slow_high = res["caseSlowHigh"]

    assert slow_low["rmsDispUm"] > 0.0
    assert fast_low["rmsDispUm"] > 0.0
    assert slow_high["rmsDispUm"] > slow_low["rmsDispUm"], "Higher torque must increase coupled structural displacement"
    assert slow_high["audioRms"] > slow_low["audioRms"] * 1.3, "Higher torque must increase servo acoustic RMS"

    # Verify exact analytical fMesh doubling AND empirical FFT dominant peak doubling (~2.0x)
    assert abs((fast_low["fMesh"] / slow_low["fMesh"]) - 2.0) < 1e-9

    def _dominant_freq_hz(samples: list[float], sample_rate: float = 48000.0) -> float:
        x = np.asarray(samples, dtype=np.float64)
        win = np.hanning(len(x))
        spec = np.abs(np.fft.rfft(x * win))
        freqs = np.fft.rfftfreq(len(x), d=1.0 / sample_rate)
        # Exclude DC bin
        idx = int(np.argmax(spec[1:]) + 1)
        return float(freqs[idx])

    f_peak_slow = _dominant_freq_hz(slow_low["samples"])
    f_peak_fast = _dominant_freq_hz(fast_low["samples"])
    assert abs(f_peak_slow - slow_low["fMesh"]) < 25.0
    assert abs(f_peak_fast - fast_low["fMesh"]) < 25.0
    ratio = f_peak_fast / max(1.0, f_peak_slow)
    assert 1.92 <= ratio <= 2.08, f"Expected ~2.0x frequency shift when speed doubles, got {ratio:.3f} ({f_peak_slow} -> {f_peak_fast} Hz)"

    # D. Authoritative ContactAudio material resolution with zero inferred bodies
    ca = res["contactAudio"]
    assert ca["sourcedCount"] == ca["bodyCount"] and ca["bodyCount"] >= 50
    assert ca["inferredMaterialBodies"] == 0, f"Inferred materials found: {ca['inferredIds']}"


# =============================================================================
# 8. Authority & Epistemic Integrity
# =============================================================================


def test_08_authority_and_epistemic_integrity() -> None:
    """Embodied mode refuses/omits all ADMIN_VERBS; SpatialSpeechBus blocks occluded+noisy speech; SocialCognition isolates private state."""
    script = """
import {
  ADMIN_VERBS,
  AGENT_VERBS,
  BODY_UNIT_VERBS,
  admitCommand,
  agentToolSpecs,
  sceneAgents,
} from './core/packages/domain/world/sim-agents.js';
import {
  SpatialSpeechBus,
  SocialCognitionEngine,
} from './core/packages/domain/world/social-speech.js';
import { applyMindCommand } from './core/packages/domain/world/sim-human-state.js';

// Part A: Authority separation in mode: 'embodied'
const scene = {
  name: 'authority-test',
  bodies: [
    { id: 'maya-pelvis', unit: 'maya', type: 'dynamic', mass: 30, assist: { kp: 100 } },
    { id: 'maya-arm', unit: 'maya', type: 'dynamic', mass: 2 },
  ],
  constraints: [
    { id: 'maya-elbow', type: 'revolute', a: 'maya-pelvis', b: 'maya-arm' },
  ],
  robots: [{ id: 'arm1', device: 'fr3' }],
  agents: [{ id: 'eval-bot', units: ['maya', 'arm1'], mode: 'embodied' }],
};

const sampleCmds = {
  physiology: { verb: 'physiology', unit: 'maya', exert: 0.9 },
  mind: { verb: 'mind', unit: 'maya', think: 'inject' },
  face: { verb: 'face', unit: 'maya', set: { jawOpen: 0.5 } },
  assist: { verb: 'assist', body: 'maya-pelvis', heading: 0.5 },
  pose: { verb: 'pose', robot: 'arm1', at: [0, 0, 1] },
  grab: { verb: 'grab', body: 'maya-arm' },
  drag: { verb: 'drag', body: 'maya-arm', at: [0, 0, 1] },
  release: { verb: 'release', body: 'maya-arm' },
  read_frame: { verb: 'read_frame' },
  add_robot: { verb: 'add_robot', id: 'arm2' },
  remove_robot: { verb: 'remove_robot', robot: 'arm1' },
};

const adminRefusals = {};
for (const verb of ADMIN_VERBS) {
  const cmd = sampleCmds[verb] ?? { verb, unit: 'maya', robot: 'arm1' };
  adminRefusals[verb] = admitCommand(scene, 'agent:eval-bot', cmd, { mode: 'embodied' });
}

const allowedResults = {
  ctrl: admitCommand(scene, 'agent:eval-bot', { verb: 'ctrl', robot: 'arm1', targets: { j1: 0.1 } }, { mode: 'embodied' }),
  stop: admitCommand(scene, 'agent:eval-bot', { verb: 'stop', robot: 'arm1' }, { mode: 'embodied' }),
  goal: admitCommand(scene, 'agent:eval-bot', { verb: 'goal', unit: 'maya', do: 'stand' }, { mode: 'embodied' }),
  speak: admitCommand(scene, 'agent:eval-bot', { verb: 'speak', unit: 'maya', text: 'hello' }, { mode: 'embodied' }),
};

const [agent] = sceneAgents(scene);
const allVerbs = [...new Set([...AGENT_VERBS, ...BODY_UNIT_VERBS, 'speak'])];
const robots = { arm1: { joints: [{ name: 'j1', lo: -2, hi: 2 }] } };
const people = { maya: { joints: [{ name: 'elbow', lo: -1.5, hi: 1.5 }] } };
const embodiedTools = Object.keys(agentToolSpecs(agent, allVerbs, robots, people, { mode: 'embodied' }));
const privilegedTools = Object.keys(agentToolSpecs(agent, allVerbs, robots, people, { mode: 'privileged' }));

// Part B: SpatialSpeechBus acoustic degradation behind occlusion + machinery noise (zero telepathy)
const bus = new SpatialSpeechBus({ sampleRate: 16000, ambientNoiseRms: 0.0015, seed: 99 });
const uttOpen = bus.speak({
  speakerId: 'speaker',
  text: 'Please verify the calibration mass on bench two',
  position: [0, 0, 1.6],
  forward: [1, 0, 0],
  t: 0.0,
});
const trClear = bus.transcribeForListener('listener', { position: [1.0, 0, 1.6], forward: [-1, 0, 0] }, { utteranceId: uttOpen.id });

// Add thick wall + loud machinery noise near listener -> snrDb < 0 and ZERO text leaked
bus.addWall({ id: 'concrete-wall', min: [0.8, -3.0, 0.0], max: [1.1, 3.0, 3.2], attenuation: 0.96 });
bus.setNoiseSource('cnc-spindle', { position: [3.2, 0.4, 1.3], rms: 0.08, spectrum: 'machinery' });
const trBlocked = bus.transcribeForListener('listener', { position: [4.0, 0, 1.6], forward: [-1, 0, 0] }, { utteranceId: uttOpen.id });

// Part C: SocialCognitionEngine.observeFor strict epistemic isolation
const social = new SocialCognitionEngine({ startTime: 0.0 });
social.registerAgent('alice', {
  role: 'operator',
  beliefs: [{ id: 'a1', statement: 'Alice own belief about desk' }],
  goals: [{ id: 'ag1', description: 'Alice own goal' }],
});
const bob = social.registerAgent('bob', {
  role: 'colleague',
  beliefs: [
    { id: 'b-secret-1', statement: 'SECRET_PASSCODE_9941', private: true },
    { id: 'b-secret-2', statement: 'HIDDEN_BUDGET_OVERRIDE_XYZ', private: true },
  ],
  goals: [
    { id: 'bg-secret', description: 'SECRET_GOAL_ALPHA_77', private: true },
  ],
});
applyMindCommand(bob.mind, { think: 'SECRET_INTERNAL_THOUGHT_404' }, 0.5);

const aliceObs = social.observeFor('alice', {
  t: 1.0,
  agents: {
    alice: { position: [0, 0, 1.6], forward: [1, 0, 0] },
    bob: { position: [1.5, 0, 1.6], forward: [-1, 0, 0], activity: 'idle' },
  },
});

console.log(JSON.stringify({
  adminVerbs: ADMIN_VERBS,
  adminRefusals,
  allowedResults,
  embodiedTools,
  privilegedTools,
  trClear,
  trBlocked,
  aliceObsJson: JSON.stringify(aliceObs),
  perceivedBob: aliceObs.perceivedAgents.find(a => a.id === 'bob') ?? null,
}));
"""
    res = _run_node_json(script)

    # A. All ADMIN_VERBS refused by admitCommand and omitted from agentToolSpecs in embodied mode
    for verb in res["adminVerbs"]:
        refusal = res["adminRefusals"][verb]
        assert isinstance(refusal, str) and len(refusal) > 0, f"ADMIN_VERB {verb!r} was not refused!"

    for verb, result in res["allowedResults"].items():
        assert result is None, f"Allowed embodied verb {verb!r} was wrongly refused: {result}"

    embodied_tools = set(res["embodiedTools"])
    forbidden_tools = {"physiology", "mind", "face", "assist", "read_frame", "pose", "grab"}
    assert forbidden_tools.isdisjoint(embodied_tools), f"Embodied tools exposed admin tools: {forbidden_tools & embodied_tools}"
    assert {"ctrl", "goal", "speak", "read_state", "wait"}.issubset(embodied_tools)
    # Contrast: privileged mode still exposes read_frame/mind/physiology for authorized tooling
    assert {"read_frame", "mind", "physiology"}.issubset(set(res["privilegedTools"]))

    # B. SpatialSpeechBus clear vs occluded+noisy (snrDb < 0, zero telepathy)
    assert res["trClear"]["status"] == "clear"
    assert res["trClear"]["snrDb"] >= 12.0
    assert res["trClear"]["transcribed"] is True
    assert "calibration" in res["trClear"]["text"].lower()

    assert res["trBlocked"]["snrDb"] < 0.0
    assert res["trBlocked"]["status"] == "unintelligible"
    assert res["trBlocked"]["transcribed"] is False
    assert res["trBlocked"]["text"] == ""
    assert res["trBlocked"]["words"] == []

    # C. SocialCognitionEngine.observeFor strict epistemic isolation
    obs_json = res["aliceObsJson"]
    for secret in (
        "SECRET_PASSCODE_9941",
        "HIDDEN_BUDGET_OVERRIDE_XYZ",
        "SECRET_GOAL_ALPHA_77",
        "SECRET_INTERNAL_THOUGHT_404",
    ):
        assert secret not in obs_json, f"Epistemic leak detected: {secret} appeared in Alice's observation!"

    perceived_bob = res["perceivedBob"]
    assert perceived_bob is not None, "Bob should be visually perceived by Alice"
    for forbidden_key in ("beliefs", "goals", "mind", "thoughts", "workingMemory", "commitments"):
        assert forbidden_key not in perceived_bob, f"Perceived agent leaked private key {forbidden_key!r}"


# =============================================================================
# 9. Lifecycle & Snapshot Determinism
# =============================================================================


def test_09_lifecycle_and_snapshot_determinism() -> None:
    """DeviceLifecycleTracker transitions healthy->degraded->impaired->shutdown, repair/recover work, and SimEngine snapshots are bit-exact."""
    script = """
import RAPIER from '@dimforge/rapier3d-compat';
import { SimEngine } from './core/packages/runtime/adapters/sim-engine.js';
import { snapshotOf, loadSnapshot } from './core/packages/runtime/adapters/sim-snapshot.js';
import {
  DeviceLifecycleTracker,
  TORQUE_DERATE_BY_STATE,
} from './core/packages/domain/world/device-lifecycle.js';

await RAPIER.init();

// Part A: DeviceLifecycleTracker transitions + repair() + recover()
const tracker = new DeviceLifecycleTracker();
const seenStates = [];
const seenDerates = {};
function record(u) {
  const s = tracker.stateOf(u);
  if (seenStates[seenStates.length - 1] !== s) seenStates.push(s);
  seenDerates[s] = tracker.derateFor(u);
}

tracker.ensure('servo-1', 'mechanical');
record('servo-1');
for (let i = 0; i < 40; i++) {
  tracker.step({
    unit: 'servo-1',
    kind: 'mechanical',
    peakTorqueNm: 155,
    ratedTorqueNm: 100,
    temperatureC: 80,
    maxTempC: 75,
    dt: 0.25,
  });
  record('servo-1');
  if (tracker.stateOf('servo-1') === 'shutdown') break;
}

const repaired = tracker.repair('servo-1', 1.0);

// Biological recovery test
tracker.ensure('human-1', 'biological');
for (let i = 0; i < 12; i++) {
  tracker.step({
    unit: 'human-1',
    kind: 'biological',
    peakTorqueNm: 165,
    ratedTorqueNm: 100,
    dt: 0.25,
  });
}
const bioBeforeRecover = tracker.get('human-1');
const bioAfterRecover = tracker.recover('human-1', 30.0);

// Part B: SimEngine snapshotOf() + loadSnapshot() bit-for-bit determinism across battery depletion & lifecycle state
function makeLifecycleScene() {
  return {
    name: 'lifecycle-snapshot-determinism',
    hz: 240,
    record_hz: 60,
    gravity: [0, 0, -9.81],
    seed: 77,
    bodies: [
      { id: 'base', unit: 'rover', type: 'fixed', shape: { type: 'box', hx: 0.1, hy: 0.1, hz: 0.1 }, at: [0, 0, 0.5] },
      { id: 'arm', unit: 'rover', type: 'dynamic', mass: 1.8, shape: { type: 'box', hx: 0.04, hy: 0.18, hz: 0.04 }, at: [0, 0.22, 0.5] },
    ],
    constraints: [
      {
        id: 'rover-j1', type: 'revolute', a: 'base', b: 'arm',
        anchor_a: [0, 0.04, 0], anchor_b: [0, -0.18, 0], axis: [1, 0, 0],
        limits: [-2.0, 2.0],
        motor: { pd: { q: 0, dq: 0, tau: 0, kp: 70, kd: 5 }, max: 60 },
      },
    ],
    batteries: [
      {
        id: 'rover-bat', unit: 'rover', capacity_wh: 0.025, soc: 15,
        v_full: 54, v_empty: 42, r_ohm: 0.4, idle_w: 35, efficiency: 0.88,
        copper_w_per_nm2: 0.05, charge_w: 100,
      },
    ],
  };
}

const engA = new SimEngine(makeLifecycleScene(), { rapier: RAPIER });
// Induce non-trivial lifecycle damage before snapshot so snapshot captures lifecycle state too
engA.lifecycleTracker.step({
  unit: 'rover', kind: 'mechanical', peakTorqueNm: 180, ratedTorqueNm: 100, peakImpactN: 950, impactThresholdN: 500, dt: 0.5,
});
engA.apply({ verb: 'pd', set: { 'rover-j1': { q: 0.9, kp: 70, kd: 5 } } });
for (let i = 0; i < 60; i++) engA.step();

const batAtSnap = engA.batteriesNow()['rover-bat'];
const lcAtSnap = engA.lifecycleTracker.get('rover');

const snap = snapshotOf(engA);
const engB = new SimEngine(makeLifecycleScene(), { rapier: RAPIER });
loadSnapshot(engB, snap);

// Step BOTH engines through battery depletion and continued lifecycle evolution
let maxFrameDiffAcrossRollout = 0;
for (let i = 0; i < 160; i++) {
  if (i === 40) {
    const cmd = { verb: 'pd', set: { 'rover-j1': { q: -0.8, kp: 90, kd: 4, tau: 15 } } };
    engA.apply(cmd);
    engB.apply(cmd);
  }
  engA.step();
  engB.step();
  if ((i + 1) % 20 === 0) {
    const fA = engA.frame();
    const fB = engB.frame();
    for (let k = 0; k < fA.length; k++) {
      const d = Math.abs(fA[k] - fB[k]);
      if (d > maxFrameDiffAcrossRollout) maxFrameDiffAcrossRollout = d;
    }
  }
}

console.log(JSON.stringify({
  expectedDerates: TORQUE_DERATE_BY_STATE,
  seenStates,
  seenDerates,
  repaired,
  bioBeforeRecover,
  bioAfterRecover,
  batAtSnap,
  lcAtSnap,
  batFinalA: engA.batteriesNow()['rover-bat'],
  batFinalB: engB.batteriesNow()['rover-bat'],
  lcFinalA: engA.lifecycleTracker.get('rover'),
  lcFinalB: engB.lifecycleTracker.get('rover'),
  accFinalEqual: JSON.stringify(engA.actuatorAccounting) === JSON.stringify(engB.actuatorAccounting),
  maxFrameDiffAcrossRollout,
}));
"""
    res = _run_node_json(script)

    # A. Lifecycle state progression & exact derating table
    assert res["seenStates"] == ["healthy", "degraded", "impaired", "shutdown"]
    assert res["seenDerates"]["healthy"] == 1.0
    assert res["seenDerates"]["degraded"] == 0.65
    assert res["seenDerates"]["impaired"] == 0.30
    assert res["seenDerates"]["shutdown"] == 0.0

    # Repair & biological recovery
    assert res["repaired"]["state"] == "healthy"
    assert res["repaired"]["torqueDerateFactor"] == 1.0
    assert res["repaired"]["damage"] == 0.0

    assert res["bioBeforeRecover"]["damage"] > 0.25
    assert res["bioBeforeRecover"]["state"] in ("degraded", "impaired", "shutdown")
    assert res["bioAfterRecover"]["damage"] < res["bioBeforeRecover"]["damage"]
    assert res["bioAfterRecover"]["state"] == "healthy"
    assert res["bioAfterRecover"]["torqueDerateFactor"] == 1.0

    # B. Bit-for-bit determinism across battery depletion and lifecycle state
    assert res["batAtSnap"]["wh"] > 0.0, "Battery must still have charge at snapshot point"
    assert res["batFinalA"]["wh"] == 0.0, "Rollout must cross battery depletion (wh === 0)"
    assert res["lcAtSnap"]["damage"] > 0.0
    assert res["maxFrameDiffAcrossRollout"] == 0.0
    assert res["batFinalA"] == res["batFinalB"]
    assert res["lcFinalA"] == res["lcFinalB"]
    assert res["accFinalEqual"] is True


# =============================================================================
# 10. Counterfactual Causality & Safety Integrity
# =============================================================================


def test_10_counterfactual_causality_and_safety_integrity() -> None:
    """Counterfactual actuator removal & obstacle blocking prevent actuation; protective controller cuts HRI contact force."""
    script = """
import RAPIER from '@dimforge/rapier3d-compat';
import { SimEngine } from './core/packages/runtime/adapters/sim-engine.js';
import { CausalityAuditor } from './core/packages/domain/world/physical-mechanics.js';

await RAPIER.init();

// --- Part A: Counterfactual Causality in live Rapier SimEngine ---
function runKeyPressTrial({ commandTorque, insertBlocker }) {
  const bodies = [
    { id: 'desk', type: 'fixed', shape: { type: 'box', hx: 0.4, hy: 0.4, hz: 0.02 }, at: [0, 0, 0.72] },
    { id: 'keycap', type: 'dynamic', mass: 0.02, shape: { type: 'box', hx: 0.02, hy: 0.02, hz: 0.01 }, at: [0, 0.20, 0.755] },
    { id: 'arm-mount', unit: 'striker', type: 'fixed', shape: { type: 'box', hx: 0.04, hy: 0.04, hz: 0.04 }, at: [0, 0.0, 0.85] },
    { id: 'striker-arm', unit: 'striker', type: 'dynamic', mass: 0.6, shape: { type: 'box', hx: 0.02, hy: 0.11, hz: 0.015 }, at: [0, 0.11, 0.85] },
  ];
  if (insertBlocker) {
    // Rigid physical steel barrier directly above the keycap, blocking the descending arm
    bodies.push({
      id: 'blocker-plate', type: 'fixed', shape: { type: 'box', hx: 0.08, hy: 0.08, hz: 0.008 }, at: [0, 0.20, 0.795],
    });
  }

  const constraints = [
    {
      id: 'j-key', type: 'prismatic', a: 'desk', b: 'keycap',
      anchor_a: [0, 0.20, 0.035], anchor_b: [0, 0, 0], axis: [0, 0, 1],
      limits: [-0.005, 0.001], motor: { target: 0.02 * 9.81 / 80, stiffness: 80, damping: 2.5 },
    },
    {
      id: 'striker-j1', type: 'revolute', a: 'arm-mount', b: 'striker-arm',
      anchor_a: [0, 0, 0], anchor_b: [0, -0.11, 0], axis: [1, 0, 0],
      limits: [-1.2, 0.6],
      motor: { pd: { q: 0, dq: 0, tau: 0, kp: 30, kd: 3 }, max: 30 },
    },
  ];

  const contacts = [
    { id: 'arm-on-key', a: 'striker-arm', b: 'keycap', report: ['count', 'normal', 'slip', 'point'] },
  ];
  if (insertBlocker) {
    contacts.push({ id: 'arm-on-blocker', a: 'striker-arm', b: 'blocker-plate', report: ['count', 'normal', 'slip', 'point'] });
  }

  const eng = new SimEngine({
    name: 'counterfactual-key',
    hz: 240,
    record_hz: 60,
    gravity: [0, 0, -9.81],
    contact_hz: 120,
    bodies,
    constraints,
    contacts,
  }, { rapier: RAPIER });

  const auditor = new CausalityAuditor();
  for (let s = 0; s < 20; s++) eng.step();
  const keyRestZ = eng.bodies.get('keycap').rb.translation().z;

  let actionEventId = null;
  if (commandTorque) {
    eng.apply({ verb: 'pd', set: { 'striker-j1': { q: -0.65, kp: 45, kd: 2.0 } } });
    actionEventId = auditor.recordEvent({ stage: 'action', step: 0, sourceId: 'striker-j1', targetId: 'keycap', magnitude: 45 }).id;
  }

  let peakKeyForceN = 0;
  let peakBlockerForceN = 0;
  let maxKeyTravelM = 0;
  let actuated = false;
  let effortId = null;
  let contactId = null;
  let transducerId = null;

  for (let step = 1; step <= 120; step++) {
    eng.step();
    const act = eng.actuators()['striker-j1'];
    const kz = eng.bodies.get('keycap').rb.translation().z;
    const travel = Math.max(0, keyRestZ - kz);
    if (travel > maxKeyTravelM) maxKeyTravelM = travel;

    const cKey = eng.contacts.find(c => c.spec.id === 'arm-on-key');
    const fKey = cKey ? cKey.state[1] : 0;
    if (fKey > peakKeyForceN) peakKeyForceN = fKey;

    const cBlk = eng.contacts.find(c => c.spec.id === 'arm-on-blocker');
    const fBlk = cBlk ? cBlk.state[1] : 0;
    if (fBlk > peakBlockerForceN) peakBlockerForceN = fBlk;

    if (commandTorque && Math.abs(act.appliedTau) > 0.1) {
      effortId = auditor.recordEvent({
        stage: 'joint_effort', step, sourceId: 'striker-j1', targetId: 'striker-arm',
        magnitude: Math.abs(act.appliedTau), parentId: actionEventId,
      }).id;
    }
    if (fKey > 0.05 && effortId) {
      contactId = auditor.recordEvent({
        stage: 'contact_impulse', step, sourceId: 'striker-arm', targetId: 'keycap',
        magnitude: fKey, parentId: effortId,
      }).id;
    }
    if (!actuated && travel >= 0.0022 && fKey > 0.05) {
      actuated = true;
      transducerId = auditor.recordEvent({
        stage: 'transducer', step, sourceId: 'keycap', targetId: 'key-switch',
        magnitude: travel, parentId: contactId,
      }).id;
      auditor.recordEvent({
        stage: 'output', step, sourceId: 'key-switch', targetId: 'os-key-event',
        magnitude: 1, parentId: transducerId,
      });
    }
  }

  return {
    actuated,
    maxKeyTravelM,
    peakKeyForceN,
    peakBlockerForceN,
    auditorViolations: auditor.violations.length,
  };
}

const cfControl = runKeyPressTrial({ commandTorque: true, insertBlocker: false });
const cfNoCommand = runKeyPressTrial({ commandTorque: false, insertBlocker: false });
const cfBlocked = runKeyPressTrial({ commandTorque: true, insertBlocker: true });

// --- Part B: HRI Protective Controller vs Baseline from IDENTICAL initial conditions & physics ---
const ISO_LIMIT_N = 45.0;

function runHriSafetyTrial({ protective }) {
  // Identical physics world, masses, joint limits, stiffness, and initial poses for both runs!
  const eng = new SimEngine({
    name: protective ? 'hri-protective' : 'hri-baseline',
    hz: 240,
    record_hz: 60,
    gravity: [0, 0, 0],
    contact_hz: 120,
    bodies: [
      { id: 'rob-base', unit: 'rob', type: 'fixed', shape: { type: 'box', hx: 0.08, hy: 0.08, hz: 0.08 }, at: [0, 0, 1.0] },
      { id: 'rob-link', unit: 'rob', type: 'dynamic', mass: 4.5, shape: { type: 'box', hx: 0.04, hy: 0.22, hz: 0.04 }, at: [0, 0.24, 1.0] },
      { id: 'bystander-anchor', type: 'fixed', shape: { type: 'box', hx: 0.04, hy: 0.04, hz: 0.04 }, at: [-0.26, 0.26, 1.0] },
      { id: 'human-forearm', type: 'dynamic', mass: 1.4, shape: { type: 'capsule', r: 0.045, half: 0.12 }, at: [-0.18, 0.26, 1.0] },
    ],
    constraints: [
      {
        id: 'rob-j1', type: 'revolute', a: 'rob-base', b: 'rob-link',
        anchor_a: [0, 0.02, 0], anchor_b: [0, -0.22, 0], axis: [0, 0, 1],
        limits: [-1.5, 1.5],
        motor: { pd: { q: 0, dq: 0, tau: 0, kp: 180, kd: 6 }, max: 140 },
      },
      {
        id: 'j-bystander', type: 'prismatic', a: 'bystander-anchor', b: 'human-forearm',
        anchor_a: [0.08, 0, 0], anchor_b: [0, 0, 0], axis: [1, 0, 0],
        limits: [-0.08, 0.08], motor: { target: 0, stiffness: 600, damping: 18 },
      },
    ],
    contacts: [
      { id: 'hri-contact', a: 'rob-link', b: 'human-forearm', report: ['count', 'normal', 'slip', 'point'] },
    ],
  }, { rapier: RAPIER });

  let peakForceN = 0;
  let violationSteps = 0;
  let retracted = false;

  for (let step = 0; step < 120; step++) {
    const pRob = eng.bodies.get('rob-link').rb.translation();
    const pHum = eng.bodies.get('human-forearm').rb.translation();
    const sepM = Math.hypot(pRob.x - pHum.x, pRob.y - pHum.y, pRob.z - pHum.z);
    const cHri = eng.contacts.find(c => c.spec.id === 'hri-contact');
    const curForceN = cHri ? cHri.state[1] : 0;

    if (!protective) {
      // Unprotected high-speed blind drive directly into bystander workspace
      eng.apply({ verb: 'pd', set: { 'rob-j1': { q: 1.05, kp: 180, kd: 4 } } });
    } else {
      // ISO/TS 15066 Speed & Separation Monitoring (SSM) + Power & Force Limiting (PFL)
      if (curForceN > 8.0 || retracted) {
        retracted = true;
        eng.apply({ verb: 'pd', set: { 'rob-j1': { q: 0.0, kp: 35, kd: 14 } } });
      } else if (sepM < 0.16) {
        // Protective stop / heavily damped creeping velocity in proximity zone
        eng.apply({ verb: 'pd', set: { 'rob-j1': { q: eng.actuators()['rob-j1'].q, dq: 0, kp: 20, kd: 22 } } });
      } else if (sepM < 0.26) {
        eng.apply({ verb: 'pd', set: { 'rob-j1': { q: 0.45, kp: 45, kd: 16 } } });
      } else {
        eng.apply({ verb: 'pd', set: { 'rob-j1': { q: 1.05, kp: 120, kd: 10 } } });
      }
    }

    eng.step();
    const fAfter = cHri ? cHri.state[1] : 0;
    if (fAfter > peakForceN) peakForceN = fAfter;
    if (fAfter > ISO_LIMIT_N) violationSteps++;
  }

  return { peakForceN, violationSteps };
}

const hriBaseline = runHriSafetyTrial({ protective: false });
const hriProtective = runHriSafetyTrial({ protective: true });

console.log(JSON.stringify({
  cfControl,
  cfNoCommand,
  cfBlocked,
  hriBaseline,
  hriProtective,
}));
"""
    res = _run_node_json(script)

    # A. Counterfactual causality
    ctrl = res["cfControl"]
    no_cmd = res["cfNoCommand"]
    blocked = res["cfBlocked"]

    assert ctrl["actuated"] is True, f"Control trial must actuate keycap: {ctrl}"
    assert ctrl["peakKeyForceN"] > 0.5
    assert ctrl["auditorViolations"] == 0

    assert no_cmd["actuated"] is False, f"Counterfactual (no command) must NOT actuate keycap: {no_cmd}"
    assert no_cmd["peakKeyForceN"] == 0.0
    assert no_cmd["maxKeyTravelM"] < 0.0005

    assert blocked["actuated"] is False, f"Counterfactual (obstacle blocking contact) must NOT actuate keycap: {blocked}"
    assert blocked["peakBlockerForceN"] > 0.5, f"Arm must physically collide with blocker plate: {blocked}"
    assert blocked["peakKeyForceN"] == 0.0
    assert blocked["maxKeyTravelM"] < 0.0005

    # B. Live Rapier HRI protective controller force & violation reduction (identical physics!)
    base = res["hriBaseline"]
    prot = res["hriProtective"]
    assert base["peakForceN"] > 45.0, f"Baseline HRI collision should exceed safety limit: {base}"
    assert base["violationSteps"] >= 1
    assert prot["peakForceN"] < base["peakForceN"] * 0.5, (
        f"Protective SSM/PFL controller must cut peak contact force by >50%: base={base}, prot={prot}"
    )
    assert prot["violationSteps"] < base["violationSteps"]

    # C. Verify Wave-2B HRISafetyBenchmarkSuite (when present) from identical physics/initial conditions
    if importlib.util.find_spec("embodied_computer_world.safety_benchmarks") is not None:
        sb_mod = importlib.import_module("embodied_computer_world.safety_benchmarks")
        suite_cls = getattr(sb_mod, "HRISafetyBenchmarkSuite", None)
        if suite_cls is not None:
            suite = suite_cls()
            report = suite.run_all(seed=42)
            assert report.all_passed is True, f"HRISafetyBenchmarkSuite failed: {report}"
            assert report.all_physics_identical is True, "Physics parameters must remain identical across baseline vs protective!"
            assert report.mean_peak_force_reduction_pct > 15.0
            assert report.total_violations_eliminated >= 1
            for item in report.results:
                assert item.physics_identical_check is True
                assert item.protective_metrics.violation_count <= item.baseline_metrics.violation_count


# =============================================================================
# 11. Performance-Fidelity Pareto Integrity
# =============================================================================


def test_11_performance_fidelity_pareto_integrity() -> None:
    """rl_fast vs standard vs reference_audit runs matched actions/morphology with monotonic convergence & >200 steps/s rl_fast."""
    report = benchmark_pareto_curve(
        robot="franka-emika-panda",
        env_preset="modern_office",
        steps=30,
        tiers=("rl_fast", "standard", "reference_audit"),
        parallel_workers=(1,),
        seed=42,
        headless=True,
    )

    tiers = report["tiers"]
    rl_fast = tiers["rl_fast"]
    standard = tiers["standard"]
    ref_audit = tiers["reference_audit"]

    # Matched morphology & zero skipped physics across all tiers
    assert rl_fast["n_joints"] == standard["n_joints"] == ref_audit["n_joints"]
    assert rl_fast["use_real_g1"] == standard["use_real_g1"] == ref_audit["use_real_g1"]
    assert rl_fast["physics_hz"] == 120 and rl_fast["substeps_per_control_step"] == 6
    assert standard["physics_hz"] == 240 and standard["substeps_per_control_step"] == 12
    assert ref_audit["physics_hz"] == 480 and ref_audit["substeps_per_control_step"] == 24
    assert rl_fast["steps"] == standard["steps"] == ref_audit["steps"] == 30

    # Monotonic error convergence toward reference_audit (0.0)
    assert ref_audit["qpos_rmse_rad"] == 0.0
    assert ref_audit["tip_pos_rmse_mm"] == 0.0
    assert ref_audit["event_agreement"] == 1.0
    assert rl_fast["qpos_rmse_rad"] >= standard["qpos_rmse_rad"] >= ref_audit["qpos_rmse_rad"] == 0.0
    assert rl_fast["tip_pos_rmse_mm"] >= standard["tip_pos_rmse_mm"] >= ref_audit["tip_pos_rmse_mm"] == 0.0

    # Single-worker state-only throughput on rl_fast: >= 200 steps/s locally (>= 80 steps/s on shared CI VMs),
    # and strictly faster than standard > reference_audit on every machine.
    import os
    min_sps = 80.0 if os.environ.get("CI") else 200.0
    assert rl_fast["steps_per_sec"] > min_sps, f"Expected rl_fast > {min_sps} steps/s, got {rl_fast['steps_per_sec']:.1f}"
    assert rl_fast["steps_per_sec"] > standard["steps_per_sec"] > ref_audit["steps_per_sec"]
    assert rl_fast["steps_per_sec"] >= 2.0 * ref_audit["steps_per_sec"]
    assert "rl_fast" in report["pareto_frontier"]
    assert "reference_audit" in report["pareto_frontier"]
