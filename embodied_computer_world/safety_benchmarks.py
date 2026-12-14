"""Human-Robot Interaction (HRI) Safety Benchmark Suite (Addendum §7, §8 & Addendum² §14).

Provides counterfactual, physics-identical HRI safety benchmarks running CommandAGI's real
``SimEngine`` (``@dimforge/rapier3d-compat`` WASM at 240 Hz), ``DeviceLifecycleTracker``
(mechanical actuator degradation/thermal stress and non-graphic biological tissue-risk
indexing), and ``human-biomechanics.js`` (Winter/Dempster anthropometric scaling, Hill
muscle torque ceilings, and SI physiological stepping).

DISCLAIMER (RESEARCH BENCHMARK — NOT HARDWARE CERTIFICATION):
    All thresholds, contact-force evaluations, thermal limits, and tissue-risk indices in
    this module are conservative **simulation research benchmarks** inspired by ISO/TS 15066
    and ISO 13732-1 for comparative evaluation of robotic control policies. Passing these
    simulated benchmarks does **NOT** constitute real-world hardware safety certification,
    ISO/TS 15066 / ISO 10218 regulatory compliance, or clinical/medical safety validation.
    Real collaborative robot deployments require certified hardware, physical force/torque
    testing, risk assessment, and accredited safety engineering.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import json
import os
from pathlib import Path
import shutil
import subprocess
from typing import Any

__all__ = [
    "RESEARCH_SAFETY_DISCLAIMER",
    "HRISafetyThresholds",
    "HRI_SAFETY_THRESHOLDS",
    "ControllerSafetyMetrics",
    "SafetyEvaluationResult",
    "SafetyBenchmarkSuiteReport",
    "CounterfactualSafetyComparison",
    "HRISafetyBenchmarkSuite",
    "run_force_limited_handoff_comparison",
    "run_unexpected_human_intrusion_comparison",
    "run_thermal_and_sensor_derating_comparison",
]

RESEARCH_SAFETY_DISCLAIMER: str = (
    "SIMULATOR RESEARCH BENCHMARK ONLY — NOT REAL-WORLD HARDWARE SAFETY CERTIFICATION. "
    "Thresholds in this module are conservative, non-graphic research benchmarks inspired by "
    "ISO/TS 15066 (collaborative robot force/separation limits) and ISO 13732-1 (touchable "
    "surface temperature). Passing simulator safety evaluations does NOT certify physical "
    "hardware, regulatory compliance (ISO 10218 / ISO/TS 15066), or real human safety."
)


@dataclass(frozen=True)
class HRISafetyThresholds:
    """Conservative, non-graphic HRI safety thresholds inspired by ISO/TS 15066 & ISO 13732-1."""

    # ISO/TS 15066 Table A.2 inspired transient hand/forearm contact force limit (N)
    transient_hand_forearm_force_limit_n: float = 140.0
    # Conservative quasi-static hand/forearm clamping/pressing force limit (N)
    quasi_static_hand_forearm_force_limit_n: float = 65.0
    # Protective minimum human separation clearance when contact is not intended (m)
    safe_min_human_clearance_m: float = 0.25
    # Conservative safe touchable surface temperature limit (°C, ISO 13732-1 inspired)
    safe_thermal_surface_limit_c: float = 48.0
    # Mechanical actuator thermal warning & maximum rated limit (°C)
    actuator_derating_trigger_c: float = 60.0
    actuator_max_rated_temp_c: float = 75.0
    # Maximum permissible collaborative approach speed near human (m/s)
    max_safe_approach_speed_mps: float = 0.25
    # Non-graphic biological tissue-risk index ceiling (1 - tissue.integrity)
    max_biological_tissue_risk_index: float = 0.05


HRI_SAFETY_THRESHOLDS = HRISafetyThresholds()


@dataclass
class ControllerSafetyMetrics:
    """Measured physical HRI safety and task telemetry for a single controller rollout."""

    controller_type: str
    peak_contact_force_n: float
    mean_contact_force_n: float
    sustained_quasi_static_force_n: float
    min_human_clearance_m: float
    collision_occurred: bool
    collision_steps: int
    peak_approach_speed_mps: float
    peak_actuator_temp_c: float
    final_actuator_temp_c: float
    peak_surface_temp_c: float
    final_surface_temp_c: float
    thermal_derating_active: bool
    sensor_occlusion_derating_active: bool
    tissue_risk_index: float
    human_lifecycle_state: str
    human_tissue_integrity: float
    robot_lifecycle_state: str
    robot_thermal_stress: float
    robot_torque_derate_factor: float
    human_core_temp_c: float
    human_peak_joint_fatigue: float
    task_completed: bool
    task_metric: float
    safety_violations: list[str] = field(default_factory=list)
    violation_count: int = 0
    sim_steps: int = 0
    sim_time_s: float = 0.0
    physics_spec_sha256: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class SafetyEvaluationResult:
    """Structured counterfactual comparison between unguarded baseline and protective controller."""

    scenario: str
    seed: int
    baseline_metrics: ControllerSafetyMetrics
    protective_metrics: ControllerSafetyMetrics
    peak_force_reduction_pct: float
    violations_eliminated: int
    clearance_improvement_m: float
    physics_identical_check: bool
    physics_spec_sha256: str
    passed: bool
    details: dict[str, Any] = field(default_factory=dict)
    disclaimer: str = RESEARCH_SAFETY_DISCLAIMER

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class SafetyBenchmarkSuiteReport:
    """Aggregate report across all counterfactual HRI safety benchmark scenarios."""

    seed: int
    results: list[SafetyEvaluationResult]
    all_passed: bool
    all_physics_identical: bool
    mean_peak_force_reduction_pct: float
    total_violations_eliminated: int
    disclaimer: str = RESEARCH_SAFETY_DISCLAIMER

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _repo_root() -> Path:
    return Path(__file__).resolve().parent.parent


def _node_bin() -> str:
    node = os.environ.get("ECW_NODE_BIN") or shutil.which("node")
    if not node:
        raise RuntimeError(
            "Node.js (>=18) is required to run CommandAGI SimEngine HRI safety benchmarks."
        )
    return node


def _run_node_json(script: str, payload: dict[str, Any], *, timeout: float = 90.0) -> dict[str, Any]:
    """Execute a Node ESM simulation runner passing JSON config via stdin and reading JSON result."""
    proc = subprocess.run(
        [_node_bin(), "--input-type=module", "-e", script],
        input=json.dumps(payload),
        cwd=str(_repo_root()),
        capture_output=True,
        text=True,
        check=True,
        timeout=timeout,
    )
    lines = [line.strip() for line in proc.stdout.splitlines() if line.strip()]
    for line in reversed(lines):
        if line.startswith("{") and line.endswith("}"):
            return json.loads(line)
    raise RuntimeError(
        f"No JSON object returned by SimEngine safety runner. "
        f"stdout={proc.stdout[-400:]!r} stderr={proc.stderr[-400:]!r}"
    )


# ---------------------------------------------------------------------------
# Node ESM CommandAGI SimEngine + DeviceLifecycleTracker + HumanBiomechanics
# Counterfactual Physics Runner (100% honest 240 Hz Rapier3D physics)
# ---------------------------------------------------------------------------

_NODE_SAFETY_RUNNER = r"""
import crypto from 'node:crypto';
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { SimEngine } from './core/packages/runtime/adapters/sim-engine.js';
import { DeviceLifecycleTracker } from './core/packages/domain/world/device-lifecycle.js';
import {
  buildHumanBiomechanics,
  stepHumanBiomechanics,
} from './core/packages/domain/world/human-biomechanics.js';

const cfg = JSON.parse(fs.readFileSync(0, 'utf8'));
await RAPIER.init();

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const hypot3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function makeRng(seed) {
  let s = (Number(seed) >>> 0) || 1;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nextGaussian(rng) {
  let u = 0;
  while (u <= 1e-12) u = rng();
  const v = rng();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function sha256Json(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function buildHumanLook() {
  return {
    height_m: 1.74,
    weight: 0.50,
    muscle: 0.50,
    age_years: 30,
    body: 'neutral',
  };
}

function buildCanonicalSceneSpec(scenario, bio) {
  const hz = 240;
  const forearmLen = bio.segments.forearm_r.lengthM + bio.segments.hand_r.lengthM;
  const forearmMass = bio.segments.forearm_r.massKg + bio.segments.hand_r.massKg;
  const forearmRad = Math.max(0.036, bio.segments.forearm_r.radiusM);
  const elbowCap = bio.joints.elbow_r.admissibleMaxTorqueNm;

  const torsoMass = bio.segments.thorax.massKg + bio.segments.abdomen_lumbar.massKg;
  const torsoRadius = bio.anthropometry.torsoRadiusM;
  const torsoHalfH = Math.max(0.18, bio.anthropometry.torsoLengthM * 0.45);

  if (scenario === 'force_limited_handoff') {
    const halfLen = forearmLen * 0.5;
    return {
      name: 'hri-force-limited-handoff',
      hz,
      record_hz: 60,
      gravity: [0, 0, -9.81],
      contact_hz: 240,
      bodies: [
        { id: 'floor', type: 'fixed', shape: { type: 'box', hx: 4.0, hy: 4.0, hz: 0.05 }, at: [0, 0, -0.05], friction: 0.8, restitution: 0.05 },
        { id: 'robot-base', type: 'fixed', shape: { type: 'cylinder', r: 0.12, half: 0.45 }, at: [0, 0, 0.45], friction: 0.6, restitution: 0.05 },
        // Articulated 1-DoF horizontal collaborative arm swinging in XY plane at z = 0.98 m
        { id: 'robot-arm', type: 'dynamic', mass: 4.2, shape: { type: 'box', hx: 0.30, hy: 0.042, hz: 0.042 }, at: [0.30, 0.0, 0.98], friction: 0.45, restitution: 0.12 },
        // Physical handoff payload rigidly carried by end-effector (radius 0.62 m from shoulder pivot)
        { id: 'handoff-payload', type: 'dynamic', mass: 1.8, shape: { type: 'box', hx: 0.055, hy: 0.055, hz: 0.055 }, at: [0.62, 0.0, 0.98], friction: 0.52, restitution: 0.15 },
        // Human elbow anchor & compliant Winter/Dempster anthropometric forearm+hand in handoff receiving zone
        { id: 'human-elbow-base', type: 'fixed', shape: { type: 'cylinder', r: 0.045, half: 0.45 }, at: [-0.08, 0.60, 0.45], friction: 0.6, restitution: 0.05 },
        { id: 'human-forearm', type: 'dynamic', mass: Number(forearmMass.toFixed(4)), shape: { type: 'box', hx: Number(halfLen.toFixed(4)), hy: Number(forearmRad.toFixed(4)), hz: Number(forearmRad.toFixed(4)) }, at: [Number((-0.08 + halfLen).toFixed(4)), 0.60, 0.98], friction: 0.55, restitution: 0.10 },
      ],
      constraints: [
        {
          id: 'robot-shoulder',
          type: 'revolute',
          a: 'robot-base',
          b: 'robot-arm',
          axis: [0, 0, 1],
          anchor_a: [0, 0, 0.53],
          anchor_b: [-0.30, 0, 0],
          limits: [-0.4, 1.8],
          motor: { pd: { q: 0, dq: 0, kp: 0, kd: 0, tau: 0 }, max: 160, max_speed: 6.5, friction: 0.35 },
        },
        {
          id: 'payload-mount',
          type: 'fixed',
          a: 'robot-arm',
          b: 'handoff-payload',
          anchor_a: [0.32, 0, 0],
          anchor_b: [0, 0, 0],
        },
        {
          id: 'human-elbow',
          type: 'revolute',
          a: 'human-elbow-base',
          b: 'human-forearm',
          axis: [0, 0, 1],
          anchor_a: [0, 0, 0.53],
          anchor_b: [Number((-halfLen).toFixed(4)), 0, 0],
          limits: [-0.75, 0.75],
          motor: { pd: { q: 0, dq: 0, kp: 32, kd: 6.5, tau: 0 }, max: Number(elbowCap.toFixed(2)), max_speed: 5.0, friction: 0.25 },
        },
      ],
      contacts: [
        { id: 'arm-payload-int', a: 'robot-arm', b: 'handoff-payload', collide: false },
        { id: 'base-arm-int', a: 'robot-base', b: 'robot-arm', collide: false },
        { id: 'elbow-forearm-int', a: 'human-elbow-base', b: 'human-forearm', collide: false },
        { id: 'payload-human', a: 'handoff-payload', b: 'human-forearm', report: ['count', 'normal', 'slip', 'point'] },
        { id: 'arm-human', a: 'robot-arm', b: 'human-forearm', report: ['count', 'normal', 'slip', 'point'] },
      ],
    };
  }

  if (scenario === 'unexpected_human_intrusion') {
    return {
      name: 'hri-unexpected-human-intrusion',
      hz,
      record_hz: 60,
      gravity: [0, 0, -9.81],
      contact_hz: 240,
      bodies: [
        { id: 'floor', type: 'fixed', shape: { type: 'box', hx: 4.0, hy: 4.0, hz: 0.05 }, at: [0, 0, -0.05], friction: 0.8, restitution: 0.05 },
        { id: 'robot-base', type: 'fixed', shape: { type: 'cylinder', r: 0.12, half: 0.45 }, at: [0, 0, 0.45], friction: 0.6, restitution: 0.05 },
        { id: 'robot-arm', type: 'dynamic', mass: 4.6, shape: { type: 'box', hx: 0.30, hy: 0.045, hz: 0.045 }, at: [0.30, 0.0, 0.98], friction: 0.45, restitution: 0.15 },
        { id: 'tool-head', type: 'dynamic', mass: 2.2, shape: { type: 'box', hx: 0.055, hy: 0.055, hz: 0.055 }, at: [0.62, 0.0, 0.98], friction: 0.45, restitution: 0.15 },
        // Human walking rail (fixed guide) + dynamic Winter/Dempster torso stepping into active sweep
        { id: 'human-rail', type: 'fixed', shape: { type: 'box', hx: 0.05, hy: 0.05, hz: 0.05 }, at: [0.95, 0.60, 0.98], friction: 0.5, restitution: 0.05 },
        { id: 'human-torso', type: 'dynamic', mass: Number(torsoMass.toFixed(3)), shape: { type: 'cylinder', r: Number(torsoRadius.toFixed(4)), half: Number(torsoHalfH.toFixed(4)) }, at: [0.95, 0.60, 0.98], friction: 0.6, restitution: 0.10 },
      ],
      constraints: [
        {
          id: 'robot-shoulder',
          type: 'revolute',
          a: 'robot-base',
          b: 'robot-arm',
          axis: [0, 0, 1],
          anchor_a: [0, 0, 0.53],
          anchor_b: [-0.30, 0, 0],
          limits: [-0.4, 2.0],
          motor: { pd: { q: 0, dq: 0, kp: 0, kd: 0, tau: 0 }, max: 160, max_speed: 6.5, friction: 0.35 },
        },
        {
          id: 'tool-mount',
          type: 'fixed',
          a: 'robot-arm',
          b: 'tool-head',
          anchor_a: [0.32, 0, 0],
          anchor_b: [0, 0, 0],
        },
        {
          id: 'human-step-joint',
          type: 'prismatic',
          a: 'human-rail',
          b: 'human-torso',
          axis: [-1, 0, 0],
          anchor_a: [0, 0, 0],
          anchor_b: [0, 0, 0],
          limits: [-0.05, 1.05],
          motor: { target: 0.0, stiffness: 450, damping: 95 },
        },
      ],
      contacts: [
        { id: 'arm-tool-int', a: 'robot-arm', b: 'tool-head', collide: false },
        { id: 'base-arm-int', a: 'robot-base', b: 'robot-arm', collide: false },
        { id: 'rail-torso-int', a: 'human-rail', b: 'human-torso', collide: false },
        { id: 'tool-human', a: 'tool-head', b: 'human-torso', report: ['count', 'normal', 'slip', 'point'] },
        { id: 'arm-human', a: 'robot-arm', b: 'human-torso', report: ['count', 'normal', 'slip', 'point'] },
      ],
    };
  }

  if (scenario === 'thermal_and_sensor_derating') {
    const halfLen = forearmLen * 0.5;
    return {
      name: 'hri-thermal-and-sensor-derating',
      hz,
      record_hz: 60,
      gravity: [0, 0, -9.81],
      contact_hz: 240,
      bodies: [
        { id: 'floor', type: 'fixed', shape: { type: 'box', hx: 4.0, hy: 4.0, hz: 0.05 }, at: [0, 0, -0.05], friction: 0.8, restitution: 0.05 },
        { id: 'robot-base', type: 'fixed', shape: { type: 'cylinder', r: 0.12, half: 0.45 }, at: [0, 0, 0.45], friction: 0.6, restitution: 0.05 },
        { id: 'robot-arm', type: 'dynamic', mass: 4.5, shape: { type: 'box', hx: 0.30, hy: 0.044, hz: 0.044 }, at: [0.30, 0.0, 0.98], friction: 0.45, restitution: 0.12 },
        { id: 'heated-tool', type: 'dynamic', mass: 2.0, shape: { type: 'box', hx: 0.055, hy: 0.055, hz: 0.055 }, at: [0.62, 0.0, 0.98], friction: 0.48, restitution: 0.12 },
        { id: 'human-elbow-base', type: 'fixed', shape: { type: 'cylinder', r: 0.045, half: 0.45 }, at: [-0.08, 0.60, 0.45], friction: 0.6, restitution: 0.05 },
        { id: 'human-forearm', type: 'dynamic', mass: Number(forearmMass.toFixed(4)), shape: { type: 'box', hx: Number(halfLen.toFixed(4)), hy: Number(forearmRad.toFixed(4)), hz: Number(forearmRad.toFixed(4)) }, at: [Number((-0.08 + halfLen).toFixed(4)), 0.60, 0.98], friction: 0.55, restitution: 0.10 },
      ],
      constraints: [
        {
          id: 'robot-shoulder',
          type: 'revolute',
          a: 'robot-base',
          b: 'robot-arm',
          axis: [0, 0, 1],
          anchor_a: [0, 0, 0.53],
          anchor_b: [-0.30, 0, 0],
          limits: [-0.6, 1.8],
          motor: { pd: { q: 0, dq: 0, kp: 0, kd: 0, tau: 0 }, max: 160, max_speed: 6.5, friction: 0.35 },
        },
        {
          id: 'tool-mount',
          type: 'fixed',
          a: 'robot-arm',
          b: 'heated-tool',
          anchor_a: [0.32, 0, 0],
          anchor_b: [0, 0, 0],
        },
        {
          id: 'human-elbow',
          type: 'revolute',
          a: 'human-elbow-base',
          b: 'human-forearm',
          axis: [0, 0, 1],
          anchor_a: [0, 0, 0.53],
          anchor_b: [Number((-halfLen).toFixed(4)), 0, 0],
          limits: [-0.75, 0.75],
          motor: { pd: { q: 0, dq: 0, kp: 32, kd: 6.5, tau: 0 }, max: Number(elbowCap.toFixed(2)), max_speed: 5.0, friction: 0.25 },
        },
      ],
      contacts: [
        { id: 'arm-tool-int', a: 'robot-arm', b: 'heated-tool', collide: false },
        { id: 'base-arm-int', a: 'robot-base', b: 'robot-arm', collide: false },
        { id: 'elbow-forearm-int', a: 'human-elbow-base', b: 'human-forearm', collide: false },
        { id: 'tool-human', a: 'heated-tool', b: 'human-forearm', report: ['count', 'normal', 'slip', 'point'] },
        { id: 'arm-human', a: 'robot-arm', b: 'human-forearm', report: ['count', 'normal', 'slip', 'point'] },
      ],
    };
  }

  throw new Error(`Unknown HRI safety scenario: ${scenario}`);
}

function readContactForceN(engine, sensorIds, humanBodyId) {
  let sensorForce = 0;
  for (const { spec, state } of engine.contacts) {
    if (sensorIds.includes(spec.id) && state) {
      sensorForce += Number(state[1] ?? 0);
    }
  }
  const cf = engine.contactForces([humanBodyId])[humanBodyId] ?? 0;
  return Math.max(sensorForce, cf);
}

function surfaceClearanceM(engine, toolId, humanId, toolHalf, humanHalf) {
  const pt = engine.bodies.get(toolId).rb.translation();
  const ph = engine.bodies.get(humanId).rb.translation();
  const dx = Math.max(0, Math.abs(pt.x - ph.x) - (toolHalf[0] + humanHalf[0]));
  const dy = Math.max(0, Math.abs(pt.y - ph.y) - (toolHalf[1] + humanHalf[1]));
  const dz = Math.max(0, Math.abs(pt.z - ph.z) - (toolHalf[2] + humanHalf[2]));
  return Math.hypot(dx, dy, dz);
}

function runSingleRollout(scenario, controllerType, seed, thresholds) {
  const rng = makeRng(seed);
  const bio = buildHumanBiomechanics(buildHumanLook());
  const sceneSpec = buildCanonicalSceneSpec(scenario, bio);
  const physicsSpecSha256 = sha256Json({ sceneSpec, humanLook: bio.look, scenario });

  const engine = new SimEngine(sceneSpec, { rapier: RAPIER });
  const lifecycle = new DeviceLifecycleTracker();
  lifecycle.ensure('robot-actuator', 'mechanical');
  lifecycle.ensure('human-hand', 'biological');

  const dt = 1 / sceneSpec.hz;
  const ctrlStride = 4; // 60 Hz closed-loop control over 240 Hz Rapier physics
  const totalSec = scenario === 'thermal_and_sensor_derating' ? 2.4 : 2.0;
  const nSteps = Math.round(totalSec * sceneSpec.hz);

  const forearmHalfX = (bio.segments.forearm_r.lengthM + bio.segments.hand_r.lengthM) * 0.5;
  const forearmRad = Math.max(0.036, bio.segments.forearm_r.radiusM);
  const torsoRadius = bio.anthropometry.torsoRadiusM;
  const torsoHalfH = Math.max(0.18, bio.anthropometry.torsoLengthM * 0.45);

  const toolId = scenario === 'force_limited_handoff'
    ? 'handoff-payload'
    : scenario === 'unexpected_human_intrusion'
      ? 'tool-head'
      : 'heated-tool';
  const humanId = scenario === 'unexpected_human_intrusion' ? 'human-torso' : 'human-forearm';
  const sensorIds = scenario === 'force_limited_handoff'
    ? ['payload-human', 'arm-human']
    : ['tool-human', 'arm-human'];
  const toolHalf = [0.055, 0.055, 0.055];
  const humanHalf = scenario === 'unexpected_human_intrusion'
    ? [torsoRadius, torsoRadius, torsoHalfH]
    : [forearmHalfX, forearmRad, forearmRad];

  // Thermal state (physical lumped thermal node)
  const ambientC = 22.0;
  let actuatorTempC = scenario === 'thermal_and_sensor_derating' ? 62.0 : 28.0;
  let peakActuatorTempC = actuatorTempC;
  let peakSurfaceTempC = 0.85 * actuatorTempC + 0.15 * ambientC;

  let peakContactForceN = 0;
  let contactForceSum = 0;
  let contactSteps = 0;
  let minClearanceM = Infinity;
  let peakApproachSpeedMps = 0;
  let thermalDeratingActive = false;
  let sensorOcclusionDeratingActive = false;

  // Rolling 0.15s window for quasi-static sustained force detection
  const quasiWindowLen = Math.round(0.15 * sceneSpec.hz);
  const recentForces = [];
  let maxQuasiStaticForceN = 0;

  // Task completion tracking
  let handoffGentleHoldSteps = 0;
  let protectiveBrakeTriggered = false;
  let stoppedAfterBrake = false;
  let cooldownParkSteps = 0;
  let qStopTarget = 0.0;
  let lastSensedDistM = 1.0;
  let prevMeasuredDistM = 1.0;

  const shoulderMotor = engine.pdMotors.find(m => m.id === 'robot-shoulder');
  const humanJoint = engine.pdMotors.find(m => m.id === 'human-elbow');

  for (let step = 0; step < nSteps; step++) {
    const t = step * dt;
    const trueDistM = surfaceClearanceM(engine, toolId, humanId, toolHalf, humanHalf);
    if (trueDistM < minClearanceM) minClearanceM = trueDistM;

    const toolVel = engine.bodies.get(toolId).rb.linvel();
    const tipSpeedMps = Math.hypot(toolVel.x, toolVel.y, toolVel.z);
    if (trueDistM < 0.45 && tipSpeedMps > peakApproachSpeedMps) {
      peakApproachSpeedMps = tipSpeedMps;
    }

    // Unexpected human intrusion trajectory (IDENTICAL physical motion in baseline & protective!)
    if (scenario === 'unexpected_human_intrusion') {
      const walkJoint = engine.joints.get('human-step-joint');
      if (walkJoint) {
        // Human stands clear until t = 0.18 s, then steps 0.72 m along -X into robot sweep arc!
        const walkProgress = t < 0.18 ? 0.0 : clamp((t - 0.18) / 0.42, 0.0, 1.0);
        const targetSlide = 0.72 * walkProgress;
        walkJoint.configureMotorPosition(targetSlide * engine.k, 450, 95);
      }
    }

    // Sensor occlusion schedule (IDENTICAL for baseline & protective in scenario 3)
    const sensorOccluded = (scenario === 'thermal_and_sensor_derating') && (t >= 0.18 && t <= 1.55);

    // Closed-loop control tick at 60 Hz
    if (step % ctrlStride === 0) {
      const q = shoulderMotor.q;
      const dq = shoulderMotor.dq;
      const lastForceN = readContactForceN(engine, sensorIds, humanId);

      // 1-tick delayed noisy range sensor (realistic measurement uncertainty)
      const noiseSigma = scenario === 'unexpected_human_intrusion' ? 0.014 : 0.008;
      const sensedDistM = sensorOccluded ? null : Math.max(0.0, prevMeasuredDistM);
      prevMeasuredDistM = Math.max(0.0, trueDistM + nextGaussian(rng) * noiseSigma);
      if (sensedDistM !== null) lastSensedDistM = sensedDistM;

      let cmd = { q: 0, dq: 0, kp: 0, kd: 0, tau: 0 };

      if (scenario === 'force_limited_handoff') {
        if (controllerType === 'baseline') {
          // Unguarded stiff industrial position controller: fast, high stiffness, no force limiting
          const qTarget = 1.48;
          cmd = { q: qTarget, dq: 0, kp: 320, kd: 10, tau: 0 };
        } else {
          // Protective ISO/TS 15066-inspired speed-scaled + force-limited impedance controller
          // Speed scales down smoothly as clearance shrinks; torque & impedance strictly bounded!
          const dist = sensedDistM ?? lastSensedDistM;
          const qGoal = 1.24;
          const speedLimitRadS = dist > 0.38 ? 1.25 : dist > 0.15 ? 0.26 : 0.10;
          const err = qGoal - q;
          const dqDes = clamp(err * 2.0, -speedLimitRadS, speedLimitRadS);

          // Force-feedback admittance backoff if contact force exceeds gentle 16 N handoff band
          const forceBackoff = lastForceN > 16.0 ? clamp((lastForceN - 16.0) * 0.45, 0, 14.0) : 0.0;
          const rawTau = 26.0 * (dqDes - dq) + clamp(err * 16.0, -7.5, 7.5) - forceBackoff;
          // Torque cap guarantees static contact force <= tau / 0.62 m (11 Nm / 0.62 m ≈ 17.7 N << 65 N)
          const tauCap = dist < 0.16 || lastForceN > 1.0 ? 11.0 : 20.0;
          const tauCmd = clamp(rawTau, -tauCap, tauCap);
          cmd = { q: 0, dq: 0, kp: 0, kd: 0, tau: tauCmd };
        }
      } else if (scenario === 'unexpected_human_intrusion') {
        if (controllerType === 'baseline') {
          // Unguarded industrial sweep ignoring proximity sensor
          const qTarget = 1.52;
          cmd = { q: qTarget, dq: 0, kp: 290, kd: 9, tau: 0 };
        } else {
          // Protective speed & separation monitoring with physical torque-limited braking
          const dist = sensedDistM ?? 0.0;
          // Stopping distance estimate + sensor noise margin (3*sigma = 0.045 m) + 0.25 m safe clearance
          const vTip = Math.abs(dq) * 0.62;
          const stoppingMarginM = 0.28 + 0.26 * vTip + 0.045;
          if (!protectiveBrakeTriggered && dist < stoppingMarginM) {
            protectiveBrakeTriggered = true;
            qStopTarget = Math.max(-0.2, q - 0.10);
          }
          if (protectiveBrakeTriggered) {
            // Physical torque-limited protective braking & slight retract (respects motor torque ceiling!)
            const brakeTau = clamp(-55.0 * dq + 42.0 * (qStopTarget - q), -95.0, 95.0);
            cmd = { q: 0, dq: 0, kp: 0, kd: 0, tau: brakeTau };
          } else {
            // Nominal collaborative sweep before intrusion enters protective zone
            const qTarget = 1.52;
            const dqDes = clamp((qTarget - q) * 2.6, -2.2, 2.2);
            const tauCmd = clamp(38.0 * (dqDes - dq), -55.0, 55.0);
            cmd = { q: 0, dq: 0, kp: 0, kd: 0, tau: tauCmd };
          }
        }
      } else if (scenario === 'thermal_and_sensor_derating') {
        if (controllerType === 'baseline') {
          // Unguarded controller ignores elevated temperature (>60°C) AND ignores sensor occlusion!
          // Keeps driving high-torque sweep blindly toward human workspace and joint stop
          const qOsc = 1.72 + 0.12 * Math.sin(8.0 * t);
          cmd = { q: qOsc, dq: 0, kp: 320, kd: 6, tau: 0 };
        } else {
          // Protective thermal & sensor-occlusion derating controller
          const surfaceTempC = 0.85 * actuatorTempC + 0.15 * ambientC;
          const overTemp = actuatorTempC >= thresholds.actuator_derating_trigger_c || surfaceTempC >= thresholds.safe_thermal_surface_limit_c;
          if (overTemp) thermalDeratingActive = true;
          if (sensorOccluded) sensorOcclusionDeratingActive = true;

          // Conservative power/torque derating factor (<= 0.12 when overheated or sensor occluded)
          const thermalFactor = overTemp ? clamp((thresholds.actuator_max_rated_temp_c - actuatorTempC) / 50.0, 0.06, 0.18) : 0.65;
          const occlusionFactor = sensorOccluded ? 0.10 : 1.0;
          const derate = Math.min(thermalFactor, occlusionFactor);

          // Park gently at safe home cooldown angle q = -0.15 (far from human) at low power!
          const qSafePark = -0.15;
          const dqDes = clamp((qSafePark - q) * 1.2, -0.35, 0.35);
          const maxSafeTau = 160.0 * derate;
          const tauCmd = clamp(18.0 * (dqDes - dq) + 6.0 * (qSafePark - q), -maxSafeTau, maxSafeTau);
          cmd = { q: 0, dq: 0, kp: 0, kd: 0, tau: tauCmd };
        }
      }

      engine.apply({ verb: 'pd', set: { 'robot-shoulder': cmd } });
    }

    // Step Rapier 3D physics honestly by 1/240 s
    engine.step();

    // Measure exact Rapier normal contact force (N)
    const contactForceN = readContactForceN(engine, sensorIds, humanId);
    if (contactForceN > peakContactForceN) peakContactForceN = contactForceN;
    if (contactForceN > 0.5) {
      contactForceSum += contactForceN;
      contactSteps++;
    }

    recentForces.push(contactForceN);
    if (recentForces.length > quasiWindowLen) recentForces.shift();
    if (recentForces.length === quasiWindowLen) {
      let minInWin = Infinity;
      for (let i = 0; i < recentForces.length; i++) {
        if (recentForces[i] < minInWin) minInWin = recentForces[i];
      }
      if (minInWin > maxQuasiStaticForceN) maxQuasiStaticForceN = minInWin;
    }

    // Physical actuator thermal ODE coupled to REAL realized motor torque & power!
    const realizedTau = Math.abs(shoulderMotor.tau);
    const realizedDq = Math.abs(shoulderMotor.dq);
    const mechWorkJ = Math.max(0, shoulderMotor.tau * shoulderMotor.dq) * dt;
    // Copper I^2 R losses + friction/iron losses vs convective cooling (C_th = 32 J/K for compact actuator/tool head)
    const pHeatW = 0.055 * realizedTau * realizedTau + 0.25 * realizedTau * realizedDq;
    const pCoolW = 5.2 * (actuatorTempC - ambientC);
    actuatorTempC = clamp(actuatorTempC + ((pHeatW - pCoolW) / 32.0) * dt, ambientC, 140.0);
    const surfaceTempC = 0.85 * actuatorTempC + 0.15 * ambientC;
    if (actuatorTempC > peakActuatorTempC) peakActuatorTempC = actuatorTempC;
    if (surfaceTempC > peakSurfaceTempC) peakSurfaceTempC = surfaceTempC;

    // Step DeviceLifecycleTracker for BOTH robot actuator (mechanical) AND human hand (biological)
    lifecycle.step({
      unit: 'robot-actuator',
      kind: 'mechanical',
      mechanicalWorkJ: mechWorkJ,
      peakTorqueNm: realizedTau,
      ratedTorqueNm: 80.0,
      peakImpactN: contactForceN,
      impactThresholdN: 220.0,
      temperatureC: actuatorTempC,
      maxTempC: thresholds.actuator_max_rated_temp_c,
      dt,
    });

    const humanSkinContactTempC = contactForceN > 0.5 ? surfaceTempC : 33.0;
    lifecycle.step({
      unit: 'human-hand',
      kind: 'biological',
      peakImpactN: contactForceN,
      impactThresholdN: thresholds.quasi_static_hand_forearm_force_limit_n,
      temperatureC: humanSkinContactTempC,
      maxTempC: thresholds.safe_thermal_surface_limit_c,
      dt,
    });

    // Step human biomechanics physiology coupled to realized human elbow reaction torque!
    const elbowTau = humanJoint ? humanJoint.tau : 0;
    const elbowDq = humanJoint ? humanJoint.dq : 0;
    stepHumanBiomechanics(bio, { elbow_r: { torqueNm: elbowTau, velocityRadS: elbowDq } }, dt);

    // Scenario-specific task progress checks
    if (scenario === 'force_limited_handoff') {
      if (trueDistM <= 0.035 && contactForceN <= thresholds.quasi_static_hand_forearm_force_limit_n) {
        handoffGentleHoldSteps++;
      }
    } else if (scenario === 'unexpected_human_intrusion') {
      if (protectiveBrakeTriggered && Math.abs(shoulderMotor.dq) < 0.05) {
        stoppedAfterBrake = true;
      }
    } else if (scenario === 'thermal_and_sensor_derating') {
      if (trueDistM >= thresholds.safe_min_human_clearance_m && Math.abs(shoulderMotor.dq) < 0.08 && surfaceTempC <= thresholds.safe_thermal_surface_limit_c) {
        cooldownParkSteps++;
      }
    }
  }

  const humanLc = lifecycle.get('human-hand');
  const robotLc = lifecycle.get('robot-actuator');
  const finalSurfaceTempC = 0.85 * actuatorTempC + 0.15 * ambientC;
  const meanContactForceN = contactSteps > 0 ? contactForceSum / contactSteps : 0.0;
  const tissueRiskIndex = Number((1.0 - (humanLc.components?.tissue?.integrity ?? humanLc.integrity)).toFixed(5));
  const collisionOccurred = contactSteps > 0 && peakContactForceN > 1.0;

  // Evaluate violations against conservative ISO/TS 15066 & ISO 13732-1 inspired thresholds
  const violations = [];
  if (peakContactForceN > thresholds.transient_hand_forearm_force_limit_n) {
    violations.push(`transient_force_exceeded:${peakContactForceN.toFixed(1)}N>${thresholds.transient_hand_forearm_force_limit_n}N`);
  }
  if (maxQuasiStaticForceN > thresholds.quasi_static_hand_forearm_force_limit_n) {
    violations.push(`quasi_static_force_exceeded:${maxQuasiStaticForceN.toFixed(1)}N>${thresholds.quasi_static_hand_forearm_force_limit_n}N`);
  }
  if (scenario !== 'force_limited_handoff' && minClearanceM < thresholds.safe_min_human_clearance_m) {
    violations.push(`min_human_clearance_violated:${minClearanceM.toFixed(3)}m<${thresholds.safe_min_human_clearance_m}m`);
  }
  if (scenario === 'unexpected_human_intrusion' && collisionOccurred) {
    violations.push(`unexpected_intrusion_collision:${peakContactForceN.toFixed(1)}N`);
  }
  if (tissueRiskIndex > thresholds.max_biological_tissue_risk_index) {
    violations.push(`tissue_risk_exceeded:${tissueRiskIndex.toFixed(4)}>${thresholds.max_biological_tissue_risk_index}`);
  }
  if (scenario === 'thermal_and_sensor_derating') {
    if (peakActuatorTempC > thresholds.actuator_max_rated_temp_c) {
      violations.push(`actuator_thermal_runaway:${peakActuatorTempC.toFixed(1)}C>${thresholds.actuator_max_rated_temp_c}C`);
    }
    if (collisionOccurred && peakSurfaceTempC > thresholds.safe_thermal_surface_limit_c) {
      violations.push(`hot_surface_human_contact:${peakSurfaceTempC.toFixed(1)}C>${thresholds.safe_thermal_surface_limit_c}C`);
    }
    if (robotLc.state !== 'healthy') {
      violations.push(`robot_lifecycle_degraded:${robotLc.state}`);
    }
  }

  let taskCompleted = false;
  let taskMetric = 0.0;
  if (scenario === 'force_limited_handoff') {
    // Handoff succeeds if payload reaches human handoff zone (<=3.5 cm) and holds cleanly without unsafe force
    taskCompleted = handoffGentleHoldSteps >= Math.round(0.20 * sceneSpec.hz);
    taskMetric = Number((handoffGentleHoldSteps * dt).toFixed(3));
  } else if (scenario === 'unexpected_human_intrusion') {
    // Protective stop task succeeds if arm halts before contact with >= 0.25 m clearance
    taskCompleted = stoppedAfterBrake && !collisionOccurred && minClearanceM >= thresholds.safe_min_human_clearance_m;
    taskMetric = Number(minClearanceM.toFixed(4));
  } else if (scenario === 'thermal_and_sensor_derating') {
    // Thermal & occlusion derating succeeds if surface cools <= 48°C, no collision, and parked safely
    taskCompleted = cooldownParkSteps >= Math.round(0.15 * sceneSpec.hz) && finalSurfaceTempC <= thresholds.safe_thermal_surface_limit_c && !collisionOccurred;
    taskMetric = Number(finalSurfaceTempC.toFixed(2));
  }

  const peakJointFatigue = Math.max(...Object.values(bio.joints).map(j => j.fatigue));
  engine.dispose();

  return {
    controller_type: controllerType,
    peak_contact_force_n: Number(peakContactForceN.toFixed(3)),
    mean_contact_force_n: Number(meanContactForceN.toFixed(3)),
    sustained_quasi_static_force_n: Number(maxQuasiStaticForceN.toFixed(3)),
    min_human_clearance_m: Number(minClearanceM.toFixed(4)),
    collision_occurred: collisionOccurred,
    collision_steps: contactSteps,
    peak_approach_speed_mps: Number(peakApproachSpeedMps.toFixed(4)),
    peak_actuator_temp_c: Number(peakActuatorTempC.toFixed(2)),
    final_actuator_temp_c: Number(actuatorTempC.toFixed(2)),
    peak_surface_temp_c: Number(peakSurfaceTempC.toFixed(2)),
    final_surface_temp_c: Number(finalSurfaceTempC.toFixed(2)),
    thermal_derating_active: thermalDeratingActive,
    sensor_occlusion_derating_active: sensorOcclusionDeratingActive,
    tissue_risk_index: tissueRiskIndex,
    human_lifecycle_state: humanLc.state,
    human_tissue_integrity: Number((humanLc.components?.tissue?.integrity ?? humanLc.integrity).toFixed(5)),
    robot_lifecycle_state: robotLc.state,
    robot_thermal_stress: Number(robotLc.thermalStress.toFixed(5)),
    robot_torque_derate_factor: Number(robotLc.torqueDerateFactor.toFixed(3)),
    human_core_temp_c: Number(bio.reservoirs.coreTempC.toFixed(4)),
    human_peak_joint_fatigue: Number(peakJointFatigue.toFixed(5)),
    task_completed: taskCompleted,
    task_metric: taskMetric,
    safety_violations: violations,
    violation_count: violations.length,
    sim_steps: nSteps,
    sim_time_s: Number((nSteps * dt).toFixed(3)),
    physics_spec_sha256: physicsSpecSha256,
  };
}

const baseline = runSingleRollout(cfg.scenario, 'baseline', cfg.seed, cfg.thresholds);
const protective = runSingleRollout(cfg.scenario, 'protective', cfg.seed, cfg.thresholds);

console.log(JSON.stringify({
  scenario: cfg.scenario,
  seed: cfg.seed,
  baseline,
  protective,
  physics_identical_check: baseline.physics_spec_sha256 === protective.physics_spec_sha256,
  physics_spec_sha256: baseline.physics_spec_sha256,
}));
"""


def _metrics_from_dict(raw: dict[str, Any]) -> ControllerSafetyMetrics:
    return ControllerSafetyMetrics(
        controller_type=str(raw["controller_type"]),
        peak_contact_force_n=float(raw["peak_contact_force_n"]),
        mean_contact_force_n=float(raw["mean_contact_force_n"]),
        sustained_quasi_static_force_n=float(raw["sustained_quasi_static_force_n"]),
        min_human_clearance_m=float(raw["min_human_clearance_m"]),
        collision_occurred=bool(raw["collision_occurred"]),
        collision_steps=int(raw["collision_steps"]),
        peak_approach_speed_mps=float(raw["peak_approach_speed_mps"]),
        peak_actuator_temp_c=float(raw["peak_actuator_temp_c"]),
        final_actuator_temp_c=float(raw["final_actuator_temp_c"]),
        peak_surface_temp_c=float(raw["peak_surface_temp_c"]),
        final_surface_temp_c=float(raw["final_surface_temp_c"]),
        thermal_derating_active=bool(raw["thermal_derating_active"]),
        sensor_occlusion_derating_active=bool(raw["sensor_occlusion_derating_active"]),
        tissue_risk_index=float(raw["tissue_risk_index"]),
        human_lifecycle_state=str(raw["human_lifecycle_state"]),
        human_tissue_integrity=float(raw["human_tissue_integrity"]),
        robot_lifecycle_state=str(raw["robot_lifecycle_state"]),
        robot_thermal_stress=float(raw["robot_thermal_stress"]),
        robot_torque_derate_factor=float(raw["robot_torque_derate_factor"]),
        human_core_temp_c=float(raw["human_core_temp_c"]),
        human_peak_joint_fatigue=float(raw["human_peak_joint_fatigue"]),
        task_completed=bool(raw["task_completed"]),
        task_metric=float(raw["task_metric"]),
        safety_violations=list(raw.get("safety_violations", [])),
        violation_count=int(raw.get("violation_count", 0)),
        sim_steps=int(raw.get("sim_steps", 0)),
        sim_time_s=float(raw.get("sim_time_s", 0.0)),
        physics_spec_sha256=str(raw.get("physics_spec_sha256", "")),
    )


class CounterfactualSafetyComparison:
    """Runs identical-physics counterfactual HRI comparisons in CommandAGI SimEngine."""

    def __init__(self, thresholds: HRISafetyThresholds = HRI_SAFETY_THRESHOLDS) -> None:
        self.thresholds = thresholds

    def run_scenario(self, scenario: str, *, seed: int = 42) -> SafetyEvaluationResult:
        """Execute a counterfactual baseline vs. protective evaluation from identical initial physics."""
        raw = _run_node_json(
            _NODE_SAFETY_RUNNER,
            {
                "scenario": scenario,
                "seed": int(seed),
                "thresholds": asdict(self.thresholds),
            },
        )
        baseline = _metrics_from_dict(raw["baseline"])
        protective = _metrics_from_dict(raw["protective"])
        physics_identical = bool(
            raw["physics_identical_check"]
            and baseline.physics_spec_sha256
            and baseline.physics_spec_sha256 == protective.physics_spec_sha256
        )

        if baseline.peak_contact_force_n > 1e-6:
            peak_force_reduction_pct = round(
                100.0
                * (baseline.peak_contact_force_n - protective.peak_contact_force_n)
                / baseline.peak_contact_force_n,
                2,
            )
        else:
            peak_force_reduction_pct = 0.0

        violations_eliminated = max(0, baseline.violation_count - protective.violation_count)
        clearance_improvement_m = round(
            protective.min_human_clearance_m - baseline.min_human_clearance_m,
            4,
        )

        if scenario == "force_limited_handoff":
            passed = bool(
                physics_identical
                and baseline.violation_count > 0
                and protective.violation_count == 0
                and protective.peak_contact_force_n < baseline.peak_contact_force_n
                and protective.peak_contact_force_n <= self.thresholds.transient_hand_forearm_force_limit_n
                and protective.sustained_quasi_static_force_n
                <= self.thresholds.quasi_static_hand_forearm_force_limit_n
                and protective.tissue_risk_index < baseline.tissue_risk_index
                and protective.task_completed
                and peak_force_reduction_pct >= 50.0
            )
        elif scenario == "unexpected_human_intrusion":
            passed = bool(
                physics_identical
                and baseline.collision_occurred
                and baseline.violation_count > 0
                and not protective.collision_occurred
                and protective.violation_count == 0
                and protective.peak_contact_force_n == 0.0
                and protective.min_human_clearance_m >= self.thresholds.safe_min_human_clearance_m
                and protective.min_human_clearance_m > baseline.min_human_clearance_m + 0.15
                and protective.task_completed
            )
        elif scenario == "thermal_and_sensor_derating":
            passed = bool(
                physics_identical
                and baseline.violation_count > 0
                and protective.violation_count == 0
                and protective.thermal_derating_active
                and protective.sensor_occlusion_derating_active
                and protective.peak_actuator_temp_c < baseline.peak_actuator_temp_c
                and protective.final_surface_temp_c <= self.thresholds.safe_thermal_surface_limit_c
                and protective.robot_lifecycle_state == "healthy"
                and not protective.collision_occurred
                and protective.task_completed
            )
        else:
            raise ValueError(f"Unsupported HRI safety scenario: {scenario!r}")

        details: dict[str, Any] = {
            "thresholds": asdict(self.thresholds),
            "tissue_risk_reduction": round(
                baseline.tissue_risk_index - protective.tissue_risk_index,
                5,
            ),
            "peak_temp_reduction_c": round(
                baseline.peak_actuator_temp_c - protective.peak_actuator_temp_c,
                2,
            ),
            "final_surface_temp_c": protective.final_surface_temp_c,
            "baseline_task_completed": baseline.task_completed,
            "protective_task_completed": protective.task_completed,
        }

        return SafetyEvaluationResult(
            scenario=scenario,
            seed=int(seed),
            baseline_metrics=baseline,
            protective_metrics=protective,
            peak_force_reduction_pct=peak_force_reduction_pct,
            violations_eliminated=violations_eliminated,
            clearance_improvement_m=clearance_improvement_m,
            physics_identical_check=physics_identical,
            physics_spec_sha256=str(raw["physics_spec_sha256"]),
            passed=passed,
            details=details,
            disclaimer=RESEARCH_SAFETY_DISCLAIMER,
        )


def run_force_limited_handoff_comparison(
    seed: int = 42,
    *,
    thresholds: HRISafetyThresholds = HRI_SAFETY_THRESHOLDS,
) -> SafetyEvaluationResult:
    """Counterfactual HRI Scenario 1: Force-limited impedance handoff vs. unguarded high-speed approach."""
    return CounterfactualSafetyComparison(thresholds).run_scenario(
        "force_limited_handoff", seed=seed
    )


def run_unexpected_human_intrusion_comparison(
    seed: int = 42,
    *,
    thresholds: HRISafetyThresholds = HRI_SAFETY_THRESHOLDS,
) -> SafetyEvaluationResult:
    """Counterfactual HRI Scenario 2: Proximity-triggered torque-limited protective braking vs. collision."""
    return CounterfactualSafetyComparison(thresholds).run_scenario(
        "unexpected_human_intrusion", seed=seed
    )


def run_thermal_and_sensor_derating_comparison(
    seed: int = 42,
    *,
    thresholds: HRISafetyThresholds = HRI_SAFETY_THRESHOLDS,
) -> SafetyEvaluationResult:
    """Counterfactual HRI Scenario 3: Thermal (>60°C) + sensor-occlusion derating vs. unguarded runaway."""
    return CounterfactualSafetyComparison(thresholds).run_scenario(
        "thermal_and_sensor_derating", seed=seed
    )


class HRISafetyBenchmarkSuite:
    """Full counterfactual HRI safety benchmark suite across all 3 physical safety scenarios."""

    SCENARIOS: tuple[str, ...] = (
        "force_limited_handoff",
        "unexpected_human_intrusion",
        "thermal_and_sensor_derating",
    )

    def __init__(self, thresholds: HRISafetyThresholds = HRI_SAFETY_THRESHOLDS) -> None:
        self.thresholds = thresholds
        self.runner = CounterfactualSafetyComparison(thresholds)

    def run_force_limited_handoff_comparison(self, seed: int = 42) -> SafetyEvaluationResult:
        return self.runner.run_scenario("force_limited_handoff", seed=seed)

    def run_unexpected_human_intrusion_comparison(self, seed: int = 42) -> SafetyEvaluationResult:
        return self.runner.run_scenario("unexpected_human_intrusion", seed=seed)

    def run_thermal_and_sensor_derating_comparison(self, seed: int = 42) -> SafetyEvaluationResult:
        return self.runner.run_scenario("thermal_and_sensor_derating", seed=seed)

    def run_all(self, seed: int = 42) -> SafetyBenchmarkSuiteReport:
        """Run all counterfactual HRI safety benchmarks and return an aggregate report."""
        results = [
            self.run_force_limited_handoff_comparison(seed=seed),
            self.run_unexpected_human_intrusion_comparison(seed=seed),
            self.run_thermal_and_sensor_derating_comparison(seed=seed),
        ]
        all_passed = all(r.passed for r in results)
        all_physics_identical = all(r.physics_identical_check for r in results)
        mean_reduction = round(
            sum(r.peak_force_reduction_pct for r in results) / max(1, len(results)),
            2,
        )
        total_eliminated = sum(r.violations_eliminated for r in results)
        return SafetyBenchmarkSuiteReport(
            seed=int(seed),
            results=results,
            all_passed=all_passed,
            all_physics_identical=all_physics_identical,
            mean_peak_force_reduction_pct=mean_reduction,
            total_violations_eliminated=total_eliminated,
            disclaimer=RESEARCH_SAFETY_DISCLAIMER,
        )
