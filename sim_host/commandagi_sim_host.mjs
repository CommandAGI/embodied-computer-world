/**
 * Persistent Offline CommandAGI Simulator Host (Node.js ESM, ZERO MuJoCo, ZERO network).
 *
 * Speaks newline-delimited JSON-RPC over stdin/stdout to Python `EmbodiedComputerEnv`.
 * Drives CommandAGI's real `SimEngine` (`core/packages/runtime/adapters/sim-engine.js`) with:
 *   - `@dimforge/rapier3d-compat` WASM physics at 240 Hz
 *   - Real CommandAGI granular dust particles (`particles: [{ kind: 'granular' }]`)
 *   - Real 6-DoF dynamic optical mouse with variable mousepad friction, USB cable drag, and 2.5 mm LOD
 *   - 61-key ANSI physical mechanical keyboard with variable stiffness, dust stickiness, hysteresis & chatter
 *   - Elastic monitor wobble coupled to desk impacts
 *   - Real robot sensing imperfections (encoder noise/quantization, IMU drift/noise, action latency)
 *   - Live 3D acoustic event telemetry + binaural head ear poses for stereo microphone synthesis
 *   - Built-in closed-loop DLS Jacobian IK for humanoid waist + left/right arms & tabletop arms
 *   - Headless rendering via CommandAGI `scene-render.js` (`sceneMeshes` + `renderScene`)
 */

import { typingProbes } from '../core/packages/domain/world/workplace-hardware.js';
import { sketchRect, extrudeSketch } from '../core/packages/domain/world/parametric-cad.js';
import { ContactTrace } from '../core/packages/domain/world/contact-trace.js';
import { ContactAudio } from '../core/packages/domain/world/contact-audio.js';
import { auditPhysicalIntegrity, tagBodyMaterial, tagContactExclusion } from '../core/packages/domain/world/physical-integrity-audit.js';
import { embodimentCapabilities } from '../core/packages/domain/world/sim-agents.js';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import RAPIER from '@dimforge/rapier3d-compat';
import { SimEngine } from '../core/packages/runtime/adapters/sim-engine.js';
import { policySteps } from '../core/packages/runtime/adapters/sim-policy-step.js';
import { bodyPose } from '../core/packages/domain/world/sim.js';
import { SparsePoseTracker, computeWholeBodyFK } from '../core/packages/domain/world/sparse-pose-tracker.js';
import { LiveBody, measuredPlacement, workspaceReference, reachFeedback, StationController } from '../core/packages/domain/world/live-body.js';
import { createHash } from 'node:crypto';
import { compileMotorProgram } from '../core/packages/domain/world/motor-program.js';
import { OrganicAgentRuntime } from '../core/packages/domain/world/organic-agent.js';
import {
  MassMuscleCoordinator,
  OPENSIM_MUSCULOTENDON_ATLAS,
  MASS_SKELETAL_DOFS,
} from '../core/packages/domain/world/musculoskeletal-mass.js';
import { UPPER_MOTORS } from '../core/packages/domain/world/g1.js';
import { createG1ComputerReach } from '../core/packages/domain/world/g1-computer-reach.js';
import { robotModel, forward } from '../core/packages/domain/world/sim-robots.js';
import { robotLook, skinnedLook } from '../core/packages/domain/world/sim-mesh.js';
import { parseGLB } from '../core/packages/domain/world/geometry.js';
import { detectCharacterBackend } from '../core/packages/domain/world/character-backends.js';
import { buildWorkstationScene, buildGuardedHandContacts, deriveMonitorSpec } from './workstation_builder.mjs';
import { renderWorkstationView, bindRealMeshBundle, boundCadToBodyLooks, resolveCamera } from './workstation_renderer.mjs';
import {
  DESK, KEYBOARD, MOUSEPAD, MOUSE, mousepadFrictionAt, mulberry32,
  buildWorkplaceEnvironment, auditWorkstationGrounding, HUMAN_LOOKS,
  createDomainMechanisms, CausalityAuditor, mechanismPreset,
} from './keyboard_layout.mjs';
import { loadLocalCommandAGIDevice } from './device_loader.mjs';
import { WebGLStudioRenderer, findChromeBinary } from './webgl_renderer.mjs';

const rotq = ([x, y, z, w], [vx, vy, vz]) => {
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [
    vx + w * tx + y * tz - z * ty,
    vy + w * ty + z * tx - x * tz,
    vz + w * tz + x * ty - y * tx,
  ];
};

const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Solve small (3×3) linear system A x = b via Gaussian elimination with partial pivoting. */
function solve3x3(A, b) {
  const M = [
    [A[0][0], A[0][1], A[0][2], b[0]],
    [A[1][0], A[1][1], A[1][2], b[1]],
    [A[2][0], A[2][1], A[2][2], b[2]],
  ];
  for (let col = 0; col < 3; col++) {
    let piv = col;
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    }
    if (piv !== col) [M[col], M[piv]] = [M[piv], M[col]];
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-10) return [0, 0, 0];
    for (let r = col + 1; r < 3; r++) {
      const f = M[r][col] / diag;
      for (let c = col; c < 4; c++) M[r][c] -= f * M[col][c];
    }
  }
  const x = [0, 0, 0];
  for (let r = 2; r >= 0; r--) {
    let s = M[r][3];
    for (let c = r + 1; c < 3; c++) s -= M[r][c] * x[c];
    x[r] = s / M[r][r];
  }
  return x;
}

const GLB_SLUG_ALIASES = Object.freeze({
  'franka-emika-panda': 'franka-research-3',
  'so-arm101': 'so101-follower-arm',
  'ufactory-xarm7': 'ufactory-xarm6',
});

const __HOST_DIR = path.dirname(fileURLToPath(import.meta.url));
const _TRAINED_WEIGHTS_CACHE = { loaded: false, motorWeights: null, massWeights: null };

/** Lazily load trained organic motor & 74-muscle MASS weights once (cwd-independent). */
function loadTrainedOrganicWeights() {
  if (_TRAINED_WEIGHTS_CACHE.loaded) return _TRAINED_WEIGHTS_CACHE;
  _TRAINED_WEIGHTS_CACHE.loaded = true;
  const motorPath = path.resolve(__HOST_DIR, '../benchmarks/results/organic_human_motor.json');
  const massPath = path.resolve(__HOST_DIR, '../benchmarks/results/mass_muscle_coordinator.json');
  if (fs.existsSync(motorPath)) {
    const data=fs.readFileSync(motorPath);
    const editPath=path.join(path.dirname(motorPath),'motor_edits.json');
    const edits=fs.existsSync(editPath) ? JSON.parse(fs.readFileSync(editPath,'utf8')) : null;
    const matched=edits?.base_sha256===createHash('sha256').update(data).digest('hex');
    _TRAINED_WEIGHTS_CACHE.motorWeights=compileMotorProgram(JSON.parse(data),matched ? edits : null);
  }
  try {
    if (fs.existsSync(massPath)) {
      _TRAINED_WEIGHTS_CACHE.massWeights = JSON.parse(fs.readFileSync(massPath, 'utf-8'));
    }
  } catch {
    _TRAINED_WEIGHTS_CACHE.massWeights = null;
  }
  const trackerPath = path.resolve(__HOST_DIR, '../benchmarks/results/sparse_pose_tracker.json');
  if (fs.existsSync(trackerPath)) _TRAINED_WEIGHTS_CACHE.tracker = JSON.parse(fs.readFileSync(trackerPath, 'utf-8'));
  return _TRAINED_WEIGHTS_CACHE;
}

export class CommandAGISimSession {
  constructor() {
    this.engine = null;
    this.built = null;
    this.boundCad = null;
    this.bodyLooks = null;
    this.robotLooks = null;
    this.skinnedLooks = null;
    this.humanDev = null;
    this.humanUnits = [];
    this.envTheme = 'modern_office';
    this.acousticProfile = 'office';
    this.hasComputer = true;
    this.interactiveSpec = {};
    this.furnitureSpec = null;
    this.cameraPresets = null;
    this.monitorSpec = null;
    this.mechanisms = null;
    this.auditor = null;
    this._prevPianoEventCount = 0;
    this._lastRoomLightIntensity = null;
    this._lastLedSig = null;
    this.selfCollisionCount = 0;
    this.fatFingerEvents = 0;
    this.realG1 = null;
    this.nativeRobot = null;
    this.humanOperator = null;
    this.policies = null;
    this.webgl = null;
    this.meshBundle = null;
    this.cache = new Map();
    this.config = {};
    this.rng = mulberry32(42);
    this.qTargets = [];
    this.actionQueue = [];
    this.pressedKeys = new Set();
    this.keyBottomed = new Set();
    this.lmbPressed = false;
    this.rmbPressed = false;
    this.prevMouseXY = [MOUSE.startX, MOUSE.startY];
    this.prevContactNormal = new Map();
    this.imuBiasGyro = [0, 0, 0];
    this.imuBiasAccel = [0, 0, 0];
    this.stepCount = 0;
    this.screenRgb = null;
    this.screenRgbB64 = null;
    this.screenW = 0;
    this.screenH = 0;
    this.screenDirtyWebgl = false;
    this.physicalIntegrity = null;
    this.embodimentCapabilities = null;
    this._lastVibration = {
      deltaPosM: [0, 0, 0],
      deltaVelMps: [0, 0, 0],
      accelMps2: [0, 0, 0],
      rmsDispUm: 0.0,
      peakFreqHz: 0.0,
    };
    this._vibrationActuatorIds = [];
    this._upperPdMotors = [];
    this._proxyActuatorAccounting = null;
    this.organicRuntime = null;
    this.massCoordinators = null;
    this._massMuscleTelemetry = null;
    this._lastOrganicStep = null;
  }

  /**
   * Re-attach non-enumerable `body.material` and `contact.reason` tags onto `this.engine.scene`
   * after `SimEngine` clones the scene specification, preserving authoritative materials for
   * `ContactAudio` and `auditPhysicalIntegrity`.
   */
  _restoreSceneIntegrityTags(sourceBodies = [], sourceContacts = []) {
    const matById = new Map();
    for (const b of sourceBodies) {
      if (b?.id && b.material) matById.set(b.id, b.material);
    }
    for (const b of this.engine.scene.bodies ?? []) {
      if (!b?.id || b.material) continue;
      if (matById.has(b.id)) {
        tagBodyMaterial(b, matById.get(b.id));
      } else if (b.id.startsWith('arm-ped-') || b.id.startsWith('ped-')) {
        tagBodyMaterial(b, 'steel_s235');
      } else if (b.id === 'arm-cam-mast') {
        tagBodyMaterial(b, 'abs_plastic');
      }
    }

    const reasonById = new Map();
    for (const c of sourceContacts) {
      if (c?.id && c.reason) reasonById.set(c.id, c.reason);
    }
    for (const c of this.engine.scene.contacts ?? []) {
      if (!c || c.collide !== false || c.reason) continue;
      if (reasonById.has(c.id)) {
        tagContactExclusion(c, reasonById.get(c.id));
      } else if (typeof c.id === 'string' && c.id.startsWith('radj-')) {
        tagContactExclusion(c, 'internal_joint_pair');
      }
    }
  }

  async init(cfg) {
    this.config = {
      robotSpec: cfg.robot_spec || { slug: 'unitree-g1', name: 'Unitree G1', category: 'humanoid', dof: 29 },
      seed: cfg.seed ?? 42,
      dustIntensity: cfg.dust_intensity ?? 0.65,
      frictionVariance: cfg.friction_variance ?? 1.0,
      dustParticleCount: cfg.dust_particle_count ?? 130,
      actionDelaySteps: cfg.action_delay_steps ?? 1,
      sensorNoise: cfg.sensor_noise ?? true,
      opticsNoise: cfg.optics_noise ?? true,
      glareStrength: cfg.glare_strength ?? 0.16,
      smudgeStrength: cfg.smudge_strength ?? 0.08,
      audioRate: cfg.audio_rate ?? 16000,
      micFloor: cfg.mic_floor ?? .018,
      headless: Boolean(cfg.headless),
      draftingGuide: Boolean(cfg.drafting_guide),
      labStation: cfg.lab_station,
      typingProbes: Boolean(cfg.typing_probes),
      hz: cfg.hz ?? 240,
      controlHz: cfg.control_hz ?? 20,
      renderWidth: cfg.render_width ?? 320,
      renderHeight: cfg.render_height ?? 240,
      cameraName: cfg.camera_name ?? 'head_cam',
      withDepth: cfg.with_depth ?? true,
      meshBundlePath: cfg.mesh_bundle_path ?? null,
      renderer: cfg.renderer || 'software',
      useRealG1: cfg.use_real_g1 !== false,
      envPreset: cfg.env_preset || 'modern_office',
      includeHumans: Boolean(cfg.include_humans),
      humanCharacter: cfg.human_character ?? null,
      multiphysicsConfig: cfg.multiphysics_config ?? cfg.multiphysics ?? null,
    };
    this._customCharacterMeshes = new Map();
    const loadCustomCharacterGLB = (filePath) => {
      if (!filePath || typeof filePath !== 'string') return null;
      const abs = path.resolve(filePath);
      if (this._customCharacterMeshes.has(abs)) return this._customCharacterMeshes.get(abs);
      if (!fs.existsSync(abs)) throw Error(`Custom human_character file not found: ${abs}`);
      const buf = fs.readFileSync(abs);
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      const meshes = parseGLB(ab, { scenes: 'all', includeCharacterData: true });
      const detected = detectCharacterBackend(meshes);
      const entry = { path: abs, meshes, detected };
      this._customCharacterMeshes.set(abs, entry);
      return entry;
    };
    this._loadCustomCharacterGLB = loadCustomCharacterGLB;
    if (typeof this.config.humanCharacter === 'string') {
      loadCustomCharacterGLB(this.config.humanCharacter);
    } else if (this.config.humanCharacter && typeof this.config.humanCharacter === 'object') {
      for (const p of Object.values(this.config.humanCharacter)) loadCustomCharacterGLB(p);
    }
    this.meshBundle = null;
    if (this.config.meshBundlePath && fs.existsSync(this.config.meshBundlePath)) {
      this.meshBundle = JSON.parse(fs.readFileSync(this.config.meshBundlePath, 'utf-8'));
    }
    if (!this.config.headless && this.config.renderer === 'webgl' && !this.webgl) {
      if (!findChromeBinary()) throw Error('WebGL renderer needs Chrome or Chromium');
      this.webgl = new WebGLStudioRenderer(cfg.allow_asset_download === true);
      await this.webgl.start();
    }
    return this.reset({ seed: this.config.seed });
  }

  async reset({ seed, multiphysics_config } = {}) {
    if (seed !== undefined && seed !== null) {
      this.config.seed = seed;
    }
    if (multiphysics_config !== undefined) {
      this.config.multiphysicsConfig = multiphysics_config;
    }
    this.rng = mulberry32(this.config.seed);
    this.realG1 = null;
    this.nativeRobot = null;
    this.humanOperator = null;
    this.policies = null;
    this.bodyLooks = null;
    this.robotLooks = null;
    this.skinnedLooks = null;
    this.humanUnits = [];
    this.boundCad = null;
    this.selfCollisionCount = 0;
    this.fatFingerEvents = 0;
    this.organicRuntime = null;
    this.massCoordinators = null;
    this._massMuscleTelemetry = null;
    this._lastOrganicStep = null;
    let wsHumanAgents = [];
    let wsStaticBodies = [];

    const mergeCadLooks = (cadMap, extraMap = null) => {
      const merged = new Map();
      if (cadMap) for (const [k, v] of cadMap.entries()) merged.set(k, v);
      if (extraMap) for (const [k, v] of extraMap.entries()) merged.set(k, v);
      return merged.size ? merged : null;
    };

    // Load local MakeHuman CC0 human-avatar device once if humans are requested or robot is human-avatar.
    // When `humanCharacter` is supplied (charbaby, MHR, CC5, MetaHuman, VRM, Mixamo, Rigify, SMPL-X GLB/VRM)
    // and local MakeHuman `human-avatar` is unavailable (e.g. standalone/CI installs), synthesize a canonical
    // 17-segment physical human skeleton definition using de Leva anthropometry so full Rapier + MASS physics runs anywhere!
    const slug = String(this.config.robotSpec?.slug || '').toLowerCase();
    const hasCustomChar = Boolean(this.config.humanCharacter);
    const wantHumanAvatar = slug === 'human-avatar' || slug === 'human' || this.config.includeHumans || hasCustomChar;
    if (wantHumanAvatar && !this.humanDev) {
      this.humanDev = loadLocalCommandAGIDevice('human-avatar');
      if (!this.humanDev && hasCustomChar) {
        const boxBody = (node, mass_kg, com_mm, hx_mm, hy_mm, hz_mm) => {
          const [cx, cy, cz] = com_mm;
          const pts = [];
          for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
            pts.push([cx + sx * hx_mm, cy + sy * hy_mm, cz + sz * hz_mm]);
          }
          return { node, mass_kg, com_mm, hulls_mm: [pts] };
        };
        const links = [
          { node: 'pelvis' },
          { node: 'abdomen', parent: 'pelvis', joint: { channel: 'joints', name: 'spine_lower', type: 'revolute', axis: [0, 1, 0], origin_mm: [0, 0, 1040], home: 0, units: 'rad', dofs: [{ name: 'spine_lower_lean', axis: [-1, 0, 0] }, { name: 'spine_lower_twist', axis: [0, 0, 1] }] } },
          { node: 'chest', parent: 'abdomen', joint: { channel: 'joints', name: 'spine_upper', type: 'revolute', axis: [0, 1, 0], origin_mm: [0, 0, 1170], home: 0, units: 'rad', dofs: [{ name: 'spine_upper_lean', axis: [-1, 0, 0] }, { name: 'spine_upper_twist', axis: [0, 0, 1] }] } },
          { node: 'neck', parent: 'chest', joint: { channel: 'joints', name: 'neck_base', type: 'revolute', axis: [0, 0, 1], origin_mm: [0, 0, 1512], home: 0, units: 'rad' } },
          { node: 'head', parent: 'neck', joint: { channel: 'joints', name: 'neck_turn', type: 'revolute', axis: [0, 0, 1], origin_mm: [0, 0, 1609], home: 0, units: 'rad', dofs: [{ name: 'neck_nod', axis: [0, 1, 0] }, { name: 'neck_lean', axis: [-1, 0, 0] }] } },
          { node: 'upper_arm_l', parent: 'chest', joint: { channel: 'joints', name: 'shoulder_l', type: 'revolute', axis: [0, -1, 0], origin_mm: [0, 186, 1408], home: 0, units: 'rad', dofs: [{ name: 'shoulder_l_abduct', axis: [1, 0, 0] }, { name: 'shoulder_l_twist', axis: [0, 0, -1] }] } },
          { node: 'forearm_l', parent: 'upper_arm_l', joint: { channel: 'joints', name: 'elbow_l', type: 'revolute', axis: [0, -1, 0], origin_mm: [0, 229, 1160], home: 0, units: 'rad' } },
          { node: 'hand_l', parent: 'forearm_l', joint: { channel: 'joints', name: 'wrist_l', type: 'revolute', axis: [0, -1, 0], origin_mm: [0, 278, 902], home: 0, units: 'rad', dofs: [{ name: 'wrist_l_deviate', axis: [1, 0, 0] }] } },
          { node: 'upper_arm_r', parent: 'chest', joint: { channel: 'joints', name: 'shoulder_r', type: 'revolute', axis: [0, -1, 0], origin_mm: [0, -186, 1408], home: 0, units: 'rad', dofs: [{ name: 'shoulder_r_abduct', axis: [-1, 0, 0] }, { name: 'shoulder_r_twist', axis: [0, 0, 1] }] } },
          { node: 'forearm_r', parent: 'upper_arm_r', joint: { channel: 'joints', name: 'elbow_r', type: 'revolute', axis: [0, -1, 0], origin_mm: [0, -229, 1160], home: 0, units: 'rad' } },
          { node: 'hand_r', parent: 'forearm_r', joint: { channel: 'joints', name: 'wrist_r', type: 'revolute', axis: [0, -1, 0], origin_mm: [0, -278, 902], home: 0, units: 'rad', dofs: [{ name: 'wrist_r_deviate', axis: [-1, 0, 0] }] } },
          { node: 'thigh_l', parent: 'pelvis', joint: { channel: 'joints', name: 'hip_l', type: 'revolute', axis: [0, -1, 0], origin_mm: [0, 108, 948], home: 0, units: 'rad', dofs: [{ name: 'hip_l_abduct', axis: [1, 0, 0] }, { name: 'hip_l_twist', axis: [0, 0, -1] }] } },
          { node: 'shin_l', parent: 'thigh_l', joint: { channel: 'joints', name: 'knee_l', type: 'revolute', axis: [0, 1, 0], origin_mm: [0, 108, 505], home: 0, units: 'rad' } },
          { node: 'foot_l', parent: 'shin_l', joint: { channel: 'joints', name: 'ankle_l', type: 'revolute', axis: [0, -1, 0], origin_mm: [0, 108, 72], home: 0, units: 'rad', dofs: [{ name: 'ankle_l_roll', axis: [1, 0, 0] }] } },
          { node: 'thigh_r', parent: 'pelvis', joint: { channel: 'joints', name: 'hip_r', type: 'revolute', axis: [0, -1, 0], origin_mm: [0, -108, 948], home: 0, units: 'rad', dofs: [{ name: 'hip_r_abduct', axis: [-1, 0, 0] }, { name: 'hip_r_twist', axis: [0, 0, 1] }] } },
          { node: 'shin_r', parent: 'thigh_r', joint: { channel: 'joints', name: 'knee_r', type: 'revolute', axis: [0, 1, 0], origin_mm: [0, -108, 505], home: 0, units: 'rad' } },
          { node: 'foot_r', parent: 'shin_r', joint: { channel: 'joints', name: 'ankle_r', type: 'revolute', axis: [0, -1, 0], origin_mm: [0, -108, 72], home: 0, units: 'rad', dofs: [{ name: 'ankle_r_roll', axis: [-1, 0, 0] }] } },
        ];
        const jointsSpec = {};
        for (const l of links) {
          if (!l.joint) continue;
          const allNames = [l.joint.name, ...(l.joint.dofs ?? []).map(d => d.name)].filter(Boolean);
          for (const jn of allNames) {
            const isLeg = /hip|knee|ankle/.test(jn);
            const isSpine = /spine/.test(jn);
            jointsSpec[jn] = {
              kp: isLeg ? 240 : isSpine ? 220 : 120,
              kv: isLeg ? 24 : isSpine ? 22 : 12,
              max_torque_nm: isLeg ? 180 : isSpine ? 140 : 75,
              range_rad: /knee/.test(jn) ? [-0.05, 2.35] : /elbow/.test(jn) ? [-0.05, 2.45] : [-1.8, 1.8],
            };
          }
        }
        this.humanDev = {
          definition: {
            id: 'universal-human-avatar',
            name: 'Universal Physical Human Skeleton (17-segment)',
            links,
            channels: [{
              id: 'joints',
              dynamics: {
                floating: 'pelvis',
                mass_kg: 75,
                assist: { node: 'pelvis', upright: { stiffness: 1200, damping: 120, max_nm: 350 }, heading: { stiffness: 400, damping: 50, max_nm: 140 } },
                look: {
                  bodies: ['feminine', 'masculine'],
                  defaults: { body: 'feminine', height_m: 1.72, muscle: 0.5, weight: 0.5, proportions: 0.5 },
                },
                joints: jointsSpec,
                bodies: [
                  boxBody('pelvis', 11.1, [0, 0, 960], 110, 160, 100),
                  boxBody('abdomen', 10.5, [0, 0, 1105], 100, 140, 80),
                  boxBody('chest', 16.5, [0, 0, 1340], 110, 170, 160),
                  boxBody('neck', 1.5, [0, 0, 1560], 55, 55, 50),
                  boxBody('head', 5.0, [0, 0, 1680], 95, 85, 105),
                  boxBody('upper_arm_l', 2.1, [0, 208, 1284], 45, 45, 125),
                  boxBody('forearm_l', 1.2, [0, 253, 1031], 38, 38, 125),
                  boxBody('hand_l', 0.45, [0, 280, 822], 40, 20, 80),
                  boxBody('upper_arm_r', 2.1, [0, -208, 1284], 45, 45, 125),
                  boxBody('forearm_r', 1.2, [0, -253, 1031], 38, 38, 125),
                  boxBody('hand_r', 0.45, [0, -280, 822], 40, 20, 80),
                  boxBody('thigh_l', 7.5, [0, 108, 726], 75, 75, 210),
                  boxBody('shin_l', 3.4, [0, 108, 288], 52, 52, 205),
                  boxBody('foot_l', 1.0, [40, 108, 36], 120, 50, 36),
                  boxBody('thigh_r', 7.5, [0, -108, 726], 75, 75, 210),
                  boxBody('shin_r', 3.4, [0, -108, 288], 52, 52, 205),
                  boxBody('foot_r', 1.0, [40, -108, 36], 120, 50, 36),
                ],
                motors: { kp: 180, kd: 18, max_torque: 160 },
              },
            }],
          },
          glbMeshes: null,
        };
      }
    }

    // Detect local real CommandAGI GLB device (either floating Unitree G1-Dex3 OR native bolted GLB arm/dual-arm!)
    let localDev = null;
    if (this.config.useRealG1 && (slug === 'unitree-g1' || slug === 'unitree-g1-dex3')) {
      localDev = loadLocalCommandAGIDevice('unitree-g1-dex3') || loadLocalCommandAGIDevice('unitree-g1');
    }

    let nativeBoltedDev = null;
    let nativeModel = null;
    if (!localDev && slug !== 'human-avatar' && slug !== 'human' && this.config.useRealG1) {
      const candidateSlug = GLB_SLUG_ALIASES[slug] || slug;
      const d = loadLocalCommandAGIDevice(candidateSlug);
      if (d && d.glbMeshes?.length) {
        try {
          const m = robotModel(d.definition, d.definition.id);
          const lk = robotLook(m, d.glbMeshes, { forward });
          if (m && lk?.length) {
            nativeBoltedDev = d;
            nativeModel = m;
          }
        } catch {
          nativeBoltedDev = null;
        }
      }
    }

    let probes = [];
    if (this.config.typingProbes) {
      if (!nativeBoltedDev) throw Error('Typing probes require the FR3 device');
      const mounted = typingProbes(nativeBoltedDev.definition);
      nativeBoltedDev = {...nativeBoltedDev,definition:mounted.definition};
      probes = mounted.parts;
    }

    const buildHumanExtras = (ws) => {
      if (!this.humanDev || !this.config.includeHumans || !ws.humans?.length) {
        return { humanRobots: [], humanPolicies: [], humanList: [] };
      }
      const humanRobots = ws.humans.map(h => ({
        id: h.id,
        device: this.humanDev.definition.id,
        at: h.at,
        yaw: h.yaw, look: h.look,
      }));
      return { humanRobots, humanPolicies: ws.humanPolicies ?? [], humanList: ws.humans };
    };

    const finishHumanSkins = (humanList) => {
      this.humanUnits = humanList || [];
      this.characterBackends = {};
      if (!this.humanDev || !this.humanUnits.length) {
        this.skinnedLooks = null;
        return;
      }
      const out = [];
      for (const h of this.humanUnits) {
        const fl = this.engine.people?.find(f => f.id === h.id);
        const person = fl
          ? { ...fl, look: h.look }
          : { id: h.id, definition: this.humanDev.definition, at: h.at, yaw: h.yaw, look: h.look, carried: new Map() };
        person.look = { ...person.look, liveSoftTissue: true };
        // Resolve per-agent or global custom character GLB/VRM (charbaby, MHR, CC5, MetaHuman, VRM, Mixamo, Rigify, SMPL-X)
        let customPath = null;
        if (typeof h.characterPath === 'string') customPath = h.characterPath;
        else if (typeof this.config.humanCharacter === 'string') customPath = this.config.humanCharacter;
        else if (this.config.humanCharacter && typeof this.config.humanCharacter === 'object') {
          customPath = this.config.humanCharacter[h.id] ?? this.config.humanCharacter.default ?? null;
        }
        const customEntry = customPath ? this._loadCustomCharacterGLB(customPath) : null;
        const sourceMeshes = customEntry ? customEntry.meshes : this.humanDev.glbMeshes;
        if (!sourceMeshes) continue;
        if (customEntry) person.look = { ...person.look, backend: customEntry.detected.backend };
        const sk = skinnedLook(person, sourceMeshes, this.engine.scene.bodies);
        if (sk) {
          out.push(sk);
          this.characterBackends[h.id] = sk.characterBackend ?? {
            backend: 'makehuman_cc0',
            license: 'CC0-1.0',
            commercialSafe: true,
          };
        }
      }
      this.skinnedLooks = out.length ? out : null;
    };

    if ((slug === 'human-avatar' || slug === 'human') && this.humanDev) {
      // REAL Skinned MakeHuman CC0 Human Operator Baseline standing & typing directly at the Linux workstation!
      const ws = buildWorkplaceEnvironment({
        preset: this.config.envPreset,
        seed: this.config.seed,
        dustIntensity: this.config.dustIntensity,
        frictionVariance: this.config.frictionVariance,
        dustParticleCount: this.config.dustParticleCount,
        includeHumans: this.config.includeHumans,
        draftingGuide: this.config.draftingGuide,
      });
      const grounding = auditWorkstationGrounding(ws.bodies);
      if (!grounding.ok) throw Error(`Workstation grounding violation: ${JSON.stringify(grounding.violations)}`);
      this.envTheme = ws.meta?.theme || 'modern_office';
      this.acousticProfile = ws.meta?.acousticProfile || 'office';
      this.hasComputer = ws.hasComputer !== false;
      this.interactiveSpec = ws.interactiveSpec || {};
      this.furnitureSpec = ws.furnitureSpec || null;
      this.cameraPresets = ws.cameraPresets || null;
      this.monitorSpec = deriveMonitorSpec(ws);

      const operator = {
        id: 'op-human',
        at: [0.0, -0.18, 0.0],
        yaw: Math.PI / 2,
        look: HUMAN_LOOKS.maya,
      };
      const opPolicy = {
        id: 'op-human-act',
        kind: 'humanoid',
        unit: 'op-human',
        repeat: true,
        routine: [{ do: 'idle', activity: 'type', at: [-0.04, 0.28, 0.80], seconds: 30 }],
      };
      const extras = buildHumanExtras(ws);
      const allHumans = [operator, ...extras.humanList.filter(h => h.id !== 'maya')];
      const extraPolicies = extras.humanPolicies.filter(p => p.unit !== 'maya').map(p => ({
        ...p,
        routine: (p.routine || []).map(r => (r.with === 'maya' ? { ...r, with: 'op-human' } : r)),
      }));

      const sceneSpec = {
        name: `embodied-human-${this.config.envPreset}`,
        hz: 240,
        record_hz: 60,
        iterations: 16,
        balance: 'joints',
        gravity: [0, 0, -9.81],
        seed: this.config.seed,
        bodies: ws.bodies,
        constraints: ws.constraints,
        contacts: ws.contacts,
        particles: ws.particles,
        robots: allHumans.map(h => ({ id: h.id, device: this.humanDev.definition.id, at: h.at, yaw: h.yaw, look: h.look })),
        policies: [opPolicy, ...extraPolicies],
        ...(this.config.multiphysicsConfig ? { multiphysics: this.config.multiphysicsConfig } : {}),
      };
      wsHumanAgents = (ws.humanAgents ?? []).filter(a => a.id !== 'maya');
      wsStaticBodies = ws.bodies;

      this.engine = new SimEngine(sceneSpec, {
        rapier: RAPIER,
        devices: { [this.humanDev.definition.id]: this.humanDev.definition },
      });
      this._restoreSceneIntegrityTags(ws.bodies, ws.contacts);
      this.policies = policySteps(this.engine, {});
      this.bodyLooks = mergeCadLooks(ws.cadBodyLooks);
      finishHumanSkins(allHumans);

      const humanCaps = embodimentCapabilities(this.engine.scene, 'op-human', {});
      const humanActuatedJoints = (humanCaps?.joints?.length ? humanCaps.joints : [
        { id: 'human-r-arm', name: 'human_right_hand', lo: -1, hi: 1 },
      ]).map(j => {
        const jv = this.engine.jointValues.get(j.id);
        const name = String(j.name ?? j.id);
        const group = name.startsWith('left_') || name.includes('_l')
          ? 'left_arm'
          : (name.startsWith('right_') || name.includes('_r'))
            ? 'right_arm'
            : 'waist';
        return {
          id: j.id ?? name,
          name,
          axis: jv?.c?.axis ?? [0, 1, 0],
          limits: [Number.isFinite(j.lo) ? j.lo : -1.57, Number.isFinite(j.hi) ? j.hi : 1.57],
          q0: 0,
          group,
        };
      });

      this.humanOperator = { unit: 'op-human' };
      this.built = {
        scene: this.engine.scene,
        keys: ws.keys,
        grounding,
        robot: {
          actuatedJoints: humanActuatedJoints,
          headBodyId: 'op-human-head',
          pelvisBodyId: 'op-human-pelvis',
          primaryTip: { side: 'right', bodyId: 'op-human-hand-r', tipLocal: [0, 0, 0] },
          secondaryTip: { side: 'left', bodyId: 'op-human-hand-l', tipLocal: [0, 0, 0] },
          handBodies: ['op-human-hand-r', 'op-human-hand-l'],
          cameraMount: {
            bodyId: 'op-human-head',
            localPos: [0.0, 0.09, 0.02],
            localForward: [0.0, 0.96, -0.28],
            localUp: [0.0, 0.28, 0.96],
            fovDeg: 62,
          },
          earOffsets: { left: [-0.085, 0.0, 0.0], right: [0.085, 0.0, 0.0] },
          robotType: 'human',
        },
      };
    } else if (localDev && localDev.walkOnnxBytes) {
      // REAL 44-body floating Unitree G1-Dex3 standing dynamically on z = 0 under full gravity via CommandAGI SimEngine!
      const ws = buildWorkplaceEnvironment({
        preset: this.config.envPreset,
        seed: this.config.seed,
        dustIntensity: this.config.dustIntensity,
        frictionVariance: this.config.frictionVariance,
        dustParticleCount: this.config.dustParticleCount,
        includeHumans: this.config.includeHumans,
        draftingGuide: this.config.draftingGuide,
      });
      const grounding = auditWorkstationGrounding(ws.bodies);
      if (!grounding.ok) throw Error(`Workstation grounding violation: ${JSON.stringify(grounding.violations)}`);
      this.envTheme = ws.meta?.theme || 'modern_office';
      this.acousticProfile = ws.meta?.acousticProfile || 'office';
      this.hasComputer = ws.hasComputer !== false;
      this.interactiveSpec = ws.interactiveSpec || {};
      this.furnitureSpec = ws.furnitureSpec || null;
      this.cameraPresets = ws.cameraPresets || null;
      this.monitorSpec = deriveMonitorSpec(ws);

      const standY = this.config.envPreset === 'piano_conservatory'
        ? -0.28
        : this.config.envPreset === 'everyday_manipulation'
          ? -0.08
          : 0.04;
      const placement = { at: [0.0, standY, 0.0], yaw: Math.PI / 2 };
      const keyBodyIds = ws.keys.map(k => k.bodyId);
      const handBodies = localDev.slug.includes('dex3')
        ? [
            'g1-right-hand-index-1-link', 'g1-right-hand-index-0-link', 'g1-right-hand-middle-1-link',
            'g1-right-hand-thumb-2-link', 'g1-right-wrist-yaw-link',
            'g1-left-hand-index-1-link', 'g1-left-hand-index-0-link', 'g1-left-hand-middle-1-link',
            'g1-left-hand-thumb-2-link', 'g1-left-wrist-yaw-link',
          ]
        : ['g1-right-wrist-yaw-link', 'g1-left-wrist-yaw-link'];

      const extras = buildHumanExtras(ws);
      const devices = { [localDev.definition.id]: localDev.definition };
      if (extras.humanRobots.length && this.humanDev) {
        devices[this.humanDev.definition.id] = this.humanDev.definition;
      }

      const sceneSpec = {
        name: `embodied-real-${localDev.slug}`,
        hz: 500,
        record_hz: 60,
        iterations: 16,
        ...(extras.humanRobots.length ? { balance: 'joints' } : {}),
        gravity: [0, 0, -9.81],
        seed: this.config.seed,
        bodies: ws.bodies,
        constraints: ws.constraints,
        contacts: [
          ...ws.contacts,
          ...buildGuardedHandContacts(ws.bodies, handBodies, keyBodyIds),
        ],
        particles: (ws.particles || []).map(p => ({ ...p, collide: [...(p.collide ?? []), ...handBodies] })),
        robots: [
          { id: 'g1', device: localDev.definition.id, at: placement.at, yaw: placement.yaw },
          ...extras.humanRobots,
        ],
        policies: [
          {
            id: 'g1-loco',
            kind: 'locomotion',
            unit: 'g1',
            model: 'walk.onnx',
            mode: 'stand',
            observation: 'ground-truth',
          },
          ...extras.humanPolicies,
        ],
        ...(this.config.multiphysicsConfig ? { multiphysics: this.config.multiphysicsConfig } : {}),
      };
      wsHumanAgents = ws.humanAgents ?? [];
      wsStaticBodies = ws.bodies;

      this.engine = new SimEngine(sceneSpec, {
        rapier: RAPIER,
        devices,
      });
      this._restoreSceneIntegrityTags(ws.bodies, sceneSpec.contacts);
      this.policies = policySteps(this.engine, {
        context: { models: { 'walk.onnx': localDev.walkOnnxBytes } },
      });
      const reach = createG1ComputerReach({ scene: this.engine.scene, definition: localDev.definition, unit: 'g1', calibrateTip:this.hasComputer });
      this.bodyLooks = mergeCadLooks(ws.cadBodyLooks, localDev.buildBodyLooks(this.engine.scene.bodies, 'g1', placement));
      finishHumanSkins(extras.humanList);

      const actuatedJoints = UPPER_MOTORS.map(name => {
        const info = reach.g1.joints.get(name);
        const joint = this.engine.jointValues.get(info.constraint).c;
        return {
          id: info.constraint, parentBody:joint.a, anchorA:joint.anchor_a, axis:joint.axis,
          name,
          limits: [info.min ?? -2.5, info.max ?? 2.5],
          q0: reach.cmdQ[name] ?? info.home ?? 0,
          group: name.startsWith('left_') ? 'left_arm' : name.startsWith('right_') ? 'right_arm' : 'waist',
        };
      });

      this.realG1 = {
        dev: localDev,
        placement,
        reach,
        person: { id: 'g1', definition: localDev.definition, at: placement.at, yaw: placement.yaw },
        activeTarget: null,
        activeSide: 'right',
      };
      this.built = {
        scene: this.engine.scene,
        keys: ws.keys,
        grounding,
        robot: {
          actuatedJoints,
          headBodyId: 'g1-torso-link',
          pelvisBodyId: 'g1-pelvis',
          primaryTip: { side: 'right', bodyId: reach.hasHands ? 'g1-right-hand-index-1-link' : 'g1-right-wrist-yaw-link', tipLocal: [0.024, 0, 0] },
          secondaryTip: { side: 'left', bodyId: reach.hasHands ? 'g1-left-hand-index-1-link' : 'g1-left-wrist-yaw-link', tipLocal: [0.024, 0, 0] },
          handBodies,
          earOffsets: { left: [-0.085, 0.0, 0.42], right: [0.085, 0.0, 0.42] },
          robotType: 'humanoid',
        },
      };
    } else if (nativeBoltedDev && nativeModel) {
      // NATIVE CommandAGI bolted GLB robot (`scene.robots` + `robotLook` + native `ik`/`ctrl` — ZERO proxy boxes, ZERO dislocation!)
      const ws = buildWorkplaceEnvironment({
        preset: this.config.envPreset,
        seed: this.config.seed,
        dustIntensity: this.config.dustIntensity,
        frictionVariance: this.config.frictionVariance,
        dustParticleCount: this.config.dustParticleCount,
        includeHumans: this.config.includeHumans,
        draftingGuide: this.config.draftingGuide,
      });
      const grounding = auditWorkstationGrounding(ws.bodies);
      if (!grounding.ok) throw Error(`Workstation grounding violation: ${JSON.stringify(grounding.violations)}`);
      this.envTheme = ws.meta?.theme || 'modern_office';
      this.acousticProfile = ws.meta?.acousticProfile || 'office';
      this.hasComputer = ws.hasComputer !== false;
      this.interactiveSpec = ws.interactiveSpec || {};
      this.furnitureSpec = ws.furnitureSpec || null;
      this.cameraPresets = ws.cameraPresets || null;
      this.monitorSpec = deriveMonitorSpec(ws);

      const isDualArm = nativeBoltedDev.slug.includes('deskassistant') || nativeModel.joints.length >= 14;
      const dims = nativeBoltedDev.definition.model?.dimensions_mm || [300, 500, 600];
      const isCompact = !isDualArm && dims[2] < 480;

      // Measure the exact base GLB mesh centroid & bottom plane so the robot's base flange bolts 0.0 mm flush to its pedestal/desk!
      const rawLook = robotLook(nativeModel, nativeBoltedDev.glbMeshes, { forward });
      const basePieces = (rawLook || []).filter(p => p.joint < 0);
      let bxMin = Infinity, bxMax = -Infinity, byMin = Infinity, byMax = -Infinity, bzMin = Infinity;
      for (const bp of basePieces) {
        const P = bp.local.positions;
        for (let i = 0; i < P.length; i += 3) {
          if (P[i] < bxMin) bxMin = P[i];
          if (P[i] > bxMax) bxMax = P[i];
          if (P[i + 1] < byMin) byMin = P[i + 1];
          if (P[i + 1] > byMax) byMax = P[i + 1];
          if (P[i + 2] < bzMin) bzMin = P[i + 2];
        }
      }
      const baseCxLocal = Number.isFinite(bxMin) ? (bxMin + bxMax) * 0.5 : 0;
      const baseCyLocal = Number.isFinite(byMin) ? (byMin + byMax) * 0.5 : 0;
      const baseMinZ = Number.isFinite(bzMin) ? bzMin : 0;

      const mountYaw = isDualArm ? Math.PI / 2 : (isCompact ? Math.PI : Math.PI / 2);
      const cs = Math.cos(mountYaw), sn = Math.sin(mountYaw);
      const baseOffX = cs * baseCxLocal - sn * baseCyLocal;
      const baseOffY = sn * baseCxLocal + cs * baseCyLocal;

      // Target world XY where the robot's physical base flange center sits
      const desiredBaseXY = isDualArm
        ? [0.0, 0.02]
        : isCompact
          ? [0.36, 0.28]
          : this.config.envPreset === 'wet_lab_clinic' ? (this.config.labStation==='lims' ? [.73,.05] : [-.30,.05]) : [0.24, 0.05];
      const supportZ = ws.furnitureSpec?.topZ ?? ws.furnitureSpec?.keybedTopZ ?? DESK.topZ;
      const mountPos = [
        desiredBaseXY[0] - baseOffX,
        desiredBaseXY[1] - baseOffY,
        supportZ - baseMinZ,
      ];

      const pedestalBodies = isCompact ? [] : [
        { id: 'arm-ped-foot', type: 'fixed', shape: { type: 'cylinder', r: 0.16, half: 0.012 }, at: [desiredBaseXY[0], desiredBaseXY[1], 0.012], color: [0.14, 0.15, 0.17] },
        { id: 'arm-ped-col', type: 'fixed', shape: { type: 'cylinder', r: 0.058, half: (supportZ - 0.024) / 2 }, at: [desiredBaseXY[0], desiredBaseXY[1], 0.024 + (supportZ - 0.024) / 2], color: [0.19, 0.21, 0.24] },
        { id: 'arm-ped-plate', type: 'fixed', shape: { type: 'cylinder', r: 0.115, half: 0.010 }, at: [desiredBaseXY[0], desiredBaseXY[1], supportZ - 0.010], color: [0.16, 0.17, 0.20] },
      ];
      // Discreet monitor-mounted USB studio webcam clipped cleanly on top of the monitor bezel (ZERO pole obstructing the view!)
      pedestalBodies.push(
        { id: 'arm-cam-mast', type: 'fixed', shape: { type: 'box', hx: 0.032, hy: 0.014, hz: 0.011 }, at: [0.0, 0.65, 1.155], color: [0.12, 0.13, 0.15] },
      );

      const jInit = {};
      nativeModel.joints.forEach((j, i) => {
        const lo = Number.isFinite(j.lo) ? j.lo : -3.14;
        const hi = Number.isFinite(j.hi) ? j.hi : 3.14;
        const h = Number.isFinite(nativeModel.drawn?.[i]) ? nativeModel.drawn[i] : (j.home ?? 0);
        jInit[j.name] = Math.max(lo + 1e-4, Math.min(hi - 1e-4, h));
      });
      // Close parallel gripper jaws tightly together so a real industrial gripper presses with a narrow digit
      // instead of waving open jaws across multiple keycaps (ZERO fake key cheating!).
      if (nativeModel.gripper) {
        const leadIdx = nativeModel.gripper.index;
        const leadJ = nativeModel.joints[leadIdx];
        const closedVal = Number.isFinite(leadJ.lo) ? leadJ.lo + 1e-4 : 0;
        jInit[leadJ.name] = closedVal;
        for (const f of nativeModel.gripper.fingers.slice(1) ?? []) {
          jInit[nativeModel.joints[f.index].name] = closedVal * f.ratio;
        }
      }

      const extras = buildHumanExtras(ws);
      const devices = { [nativeBoltedDev.definition.id]: nativeBoltedDev.definition };
      if (extras.humanRobots.length && this.humanDev) {
        devices[this.humanDev.definition.id] = this.humanDev.definition;
      }

      const sceneSpec = {
        name: `embodied-glb-${nativeBoltedDev.slug}`,
        contact_hz: this.config.draftingGuide ? 120 : 30,
        hz: this.config.hz,
        record_hz: 60,
        iterations: 16,
        ...(extras.humanRobots.length ? { balance: 'joints' } : {}),
        gravity: [0, 0, -9.81],
        seed: this.config.seed,
        bodies: [...ws.bodies, ...pedestalBodies],
        constraints: ws.constraints,
        contacts: ws.contacts,
        particles: ws.particles,
        robots: [
          { id: 'r0', device: nativeBoltedDev.definition.id, at: mountPos, yaw: mountYaw, joints: jInit },
          ...extras.humanRobots,
        ],
        policies: extras.humanPolicies,
        ...(this.config.multiphysicsConfig ? { multiphysics: this.config.multiphysicsConfig } : {}),
      };
      wsHumanAgents = ws.humanAgents ?? [];
      wsStaticBodies = ws.bodies;

      this.engine = new SimEngine(sceneSpec, {
        rapier: RAPIER,
        devices,
      });
      this._restoreSceneIntegrityTags(sceneSpec.bodies, ws.contacts);
      if (extras.humanPolicies.length) {
        this.policies = policySteps(this.engine, {});
      }
      const rObj = this.engine.robots[0];
      const lookPieces = robotLook(rObj.model, nativeBoltedDev.glbMeshes, { forward });
      for (const {name,center:[x,y,z],half:[hx,hy,hz]} of probes) {
        const joint = rObj.model.joints.findIndex(j=>j.name===name);
        const local = extrudeSketch({outer:sketchRect(x,y,hx*2,hy*2),z0:z-hz,depth:2*hz});
        lookPieces.push({joint,li:rObj.model.links.findIndex(l=>l.joint===joint),node:name+'-tip',
          local,color:[.80,.46,.16],material:{roughness:.66}});
      }
      this.robotLooks = new Map([['r0', lookPieces]]);
      this.bodyLooks = mergeCadLooks(ws.cadBodyLooks);
      finishHumanSkins(extras.humanList);

      const actuatedJoints = rObj.model.joints.map(j => {
        const lo = Number.isFinite(j.lo) ? j.lo : -3.14;
        const hi = Number.isFinite(j.hi) ? j.hi : 3.14;
        return {
          id: j.name,
          name: j.name,
          limits: [lo, hi],
          q0: jInit[j.name],
          group: 'right_arm',
        };
      });

      this.nativeRobot = {
        dev: nativeBoltedDev,
        robot: rObj,
        targets: { ...jInit },
      };
      this.built = {
        scene: this.engine.scene,
        keys: ws.keys,
        grounding,
        robot: {
          actuatedJoints,
          headBodyId: 'arm-cam-mast',
          pelvisBodyId: 'arm-cam-mast',
          primaryTip: { side: 'right', bodyId: 'arm-cam-mast', tipLocal: [0, 0, 0] },
          secondaryTip: null,
          handBodies: [],
          cameraMount: {
            bodyId: 'arm-cam-mast',
            localPos: [0.02, 0.02, 0.0],
            localForward: [0.68, 0.65, -0.34],
            localUp: [0.24, 0.22, 0.94],
            fovDeg: 62,
          },
          earOffsets: { left: [-0.08, 0, 0], right: [0.08, 0, 0] },
          robotType: isDualArm ? 'dual_arm' : 'arm',
        },
      };
    } else {
      this.built = buildWorkstationScene({
        robotSpec: this.config.robotSpec,
        envPreset: this.config.envPreset,
        includeHumans: this.config.includeHumans,
        draftingGuide: this.config.draftingGuide,
        seed: this.config.seed,
        dustIntensity: this.config.dustIntensity,
        frictionVariance: this.config.frictionVariance,
        dustParticleCount: this.config.dustParticleCount,
        hz: this.config.hz,
      });
      this.envTheme = this.built.workplaceMeta?.theme || 'modern_office';
      this.acousticProfile = this.built.workplaceMeta?.acousticProfile || 'office';
      this.hasComputer = this.built.hasComputer !== false;
      this.interactiveSpec = this.built.interactiveSpec || {};
      this.furnitureSpec = this.built.furnitureSpec || null;
      this.cameraPresets = this.built.cameraPresets || null;
      this.monitorSpec = this.built.monitorSpec ?? null;
      const extras = buildHumanExtras({ humans: this.built.humans, humanPolicies: this.built.humanPolicies });
      if (this.config.multiphysicsConfig) {
        this.built.scene.multiphysics = this.config.multiphysicsConfig;
      }
      wsStaticBodies = this.built.scene.bodies ?? [];
      if (this.config.includeHumans) {
        wsHumanAgents = this.built.humanAgents ?? (
          this.built.humans?.length
            ? (buildWorkplaceEnvironment({
                preset: this.config.envPreset,
                seed: this.config.seed,
                includeHumans: true,
              }).humanAgents ?? [])
            : []
        );
      }
      if (extras.humanRobots.length && this.humanDev) {
        this.built.scene.robots = extras.humanRobots;
        this.built.scene.policies = extras.humanPolicies;
        this.built.scene.iterations = 16;
        this.built.scene.balance = 'joints';
        this.engine = new SimEngine(this.built.scene, {
          rapier: RAPIER,
          devices: { [this.humanDev.definition.id]: this.humanDev.definition },
        });
        this._restoreSceneIntegrityTags(this.built.scene.bodies, this.built.scene.contacts);
        this.policies = policySteps(this.engine, {});
        finishHumanSkins(extras.humanList);
      } else {
        this.engine = new SimEngine(this.built.scene, { rapier: RAPIER });
        this._restoreSceneIntegrityTags(this.built.scene.bodies, this.built.scene.contacts);
      }
      const restFrame = this.engine.frame();
      this.boundCad = this.meshBundle
        ? bindRealMeshBundle({ meshBundle: this.meshBundle, robot: this.built.robot, engine: this.engine, restFrame })
        : null;
      this.bodyLooks = mergeCadLooks(
        this.built.cadBodyLooks,
        this.boundCad ? boundCadToBodyLooks(this.boundCad) : null
      );
    }

    this.liftTarget=0;
    this.cache = new Map();
    this.stepCount = 0;
    this.pressedKeys = new Set();
    this.keyBottomed = new Set();
    this.lmbPressed = false;
    this.rmbPressed = false;
    this.prevContactNormal = new Map();
    this.actionQueue = [];

    // Seed realistic IMU bias (matches real Unitree G1 BMI088 / pelvis IMU drift)
    const g = () => (this.rng() + this.rng() + this.rng() - 1.5) * 1.15;
    this.imuBiasGyro = [g() * 0.008, g() * 0.008, g() * 0.008];
    this.imuBiasAccel = [g() * 0.06, g() * 0.06, g() * 0.06];

    const pad = this.engine.scene.bodies.find(b=>b.id==='mousepad');
    this.anchor = pad ? [pad.at[0],pad.at[1]+.325,pad.at[2]+pad.shape.hz+.002] : MOUSE.cableAnchor;
    this.pad = pad;
    // Initialize joint targets & settle
    const joints = this.built.robot.actuatedJoints;
    this.qTargets = joints.map(j => j.q0);
    if (this.humanOperator) {
      for (let i = 0; i < 48; i++) {
        if (this.policies) this.policies.tick();
        this._applyMouseRealism(1 / this.engine.hz);
        this.engine.step();
      }
    } else if (this.realG1) {
      // Settle real standing G1-Dex3 for 0.16 s (80 physics substeps at 500 Hz)
      for (let t = 0; t < 8; t++) {
        const f = this.engine.frame();
        for (const c of this.realG1.reach.buildReachCommands(this.engine, f, { targetPos: null })) {
          this.engine.apply(c);
        }
        for (let s = 0; s < 10; s++) {
          this.policies.tick();
          this._applyMouseRealism(1 / this.engine.hz);
          this.engine.step();
        }
      }
    } else if (this.nativeRobot) {
      this.engine.apply({ verb: 'ctrl', robot: 'r0', targets: this.nativeRobot.targets });
      for (let i = 0; i < 24; i++) {
        if (this.policies) this.policies.tick();
        this._applyMouseRealism(1 / this.engine.hz);
        this.engine.step();
      }
    } else {
      this._applyMotorTargets(this.qTargets);
      for (let i = 0; i < 24; i++) {
        if (this.policies) this.policies.tick();
        this._applyMouseRealism(1 / this.config.hz);
        this.engine.step();
      }
    }

    // Instantiate domain mechanisms & runtime causality auditor for this episode (across ALL 4 branches!)
    this.audio = new ContactAudio(this.engine.scene.bodies,this.built.keys ?? [], {
      seed:this.config.seed, sampleRate:this.config.audioRate,
      microphone:{selfNoiseDb:this.config.micFloor > 0 ? -86+20*Math.log10(this.config.micFloor/.018) : -Infinity},
      roomDimensions:this.envTheme.includes('warehouse') ? [18,26,8] : [5.5,4.2,2.8],
    });
    // Audit static physical integrity of the assembled scene (visual/collider bounds, contact exclusions, materials)
    this.physicalIntegrity = auditPhysicalIntegrity({
      bodies: this.engine.scene.bodies,
      constraints: this.engine.scene.constraints,
      contacts: this.engine.scene.contacts,
      cadBodyLooks: this.bodyLooks,
      preset: this.config.envPreset,
    });
    // Compute unified embodiment capabilities across all robot/human embodiments
    if (this.humanOperator) {
      this.embodimentCapabilities = embodimentCapabilities(this.engine.scene, 'op-human', {});
    } else if (this.realG1) {
      this.embodimentCapabilities = embodimentCapabilities(this.engine.scene, 'g1', {
        people: { g1: this.realG1.person },
      });
    } else if (this.nativeRobot) {
      this.embodimentCapabilities = embodimentCapabilities(this.engine.scene, 'r0', {
        robots: {
          r0: {
            joints: this.nativeRobot.robot.model.joints.map(j => ({
              name: j.name,
              lo: Number.isFinite(j.lo) ? j.lo : -3.14,
              hi: Number.isFinite(j.hi) ? j.hi : 3.14,
            })),
          },
        },
      });
    } else {
      this.embodimentCapabilities = {
        id: String(this.config.robotSpec?.slug || 'robot'),
        kind: 'bodied',
        joints: this.built.robot.actuatedJoints.map(j => ({
          name: j.name,
          id: j.id,
          lo: j.limits[0],
          hi: j.limits[1],
          actuator: 'servo',
        })),
        verbs: ['motors', 'motor', 'stop', 'speak'],
        sensors: ['joints', 'lifecycle', 'pose', 'contacts', 'camera'],
        resources: {
          batteries: [],
          hasBattery: false,
          hasPdMotors: false,
          hasMuscles: false,
          hasPhysiology: false,
          lifecycle: true,
        },
        mode: 'embodied',
      };
    }

    // Register robot structural links & actuated joints in ContactAudio's StructuralVibrationEngine
    const armBasePos = this.nativeRobot
      ? [...this.nativeRobot.robot.place.p]
      : (this.realG1 ? [...this.realG1.placement.at] : [0.0, -0.1, 0.85]);
    const forearmPos = [armBasePos[0], armBasePos[1] + 0.25, armBasePos[2] + 0.25];
    this.audio.registerStructure('robot-arm-link', {
      material: 'aluminum_6061',
      lengthM: 0.34,
      widthM: 0.065,
      thicknessM: 0.042,
      massKg: 2.2,
      nModes: 4,
      position: armBasePos,
    });
    this.audio.registerStructure('robot-forearm', {
      material: 'aluminum_6061',
      lengthM: 0.32,
      widthM: 0.055,
      thicknessM: 0.036,
      massKg: 1.4,
      nModes: 4,
      position: forearmPos,
      parentId: 'robot-arm-link',
      couplingGain: 0.25,
    });
    this._vibrationActuatorIds = [];
    const vibJoints = this.built.robot.actuatedJoints;
    const splitIdx = Math.max(1, Math.floor(vibJoints.length / 2));
    for (let i = 0; i < vibJoints.length; i++) {
      const j = vibJoints[i];
      const aid = `act-${i}-${j.name}`;
      const structId = i < splitIdx ? 'robot-arm-link' : 'robot-forearm';
      const ratedTorqueNm = this.nativeRobot
        ? (this.nativeRobot.robot.model.joints[i]?.maxTorque ?? 40)
        : (j.maxTorque ?? 40);
      this.audio.registerActuator(aid, {
        structureId: structId,
        gearRatio: this.humanOperator ? 1 : 80,
        gearTeeth: 24,
        polePairs: 7,
        ratedTorqueNm: Math.max(5, ratedTorqueNm),
        backlashRad: this.humanOperator ? 0.0 : 0.0008,
        position: structId === 'robot-arm-link' ? armBasePos : forearmPos,
      });
      this._vibrationActuatorIds.push(aid);
    }
    this._lastVibration = this.audio.endEffectorPerturbation('robot-forearm');
    this._proxyActuatorAccounting = null;

    this.liveBodies = new Map();
    for (const skin of this.skinnedLooks ?? []) {
      if (skin.softTissueSolver && this.engine.bodies.has(skin.unit+'-pelvis')) {
        this.liveBodies.set(skin.unit, new LiveBody(skin, this.engine));
      }
    }
    // Initialize live bottom-up OrganicAgentRuntime + 74-muscle MassMuscleCoordinator when humans are enabled
    if (this.config.includeHumans && wsHumanAgents.length > 0) {
      const { motorWeights, massWeights, tracker } = loadTrainedOrganicWeights();
      this.organicRuntime = new OrganicAgentRuntime({
        sampleRate: this.config.audioRate,
        seed: this.config.seed,
        agents: wsHumanAgents,
        enableCloth: true,
        roomDimensions: this.envTheme.includes('warehouse') ? [18, 26, 8] : [6.5, 5.2, 3.0],
      });
      if (motorWeights) {
        this.organicRuntime.loadMotorPolicyWeights(motorWeights);
      }
      this.massCoordinators = new Map();
      this._massMuscleTelemetry = new Map();
      for (const agent of this.organicRuntime.agents.values()) {
        const coord = new MassMuscleCoordinator({ look: agent.look });
        if (massWeights) {
          coord.loadWeights(massWeights);
        }
        this.massCoordinators.set(agent.id, coord);
        const live = this.liveBodies.get(agent.id);
        if (live && tracker) {
          live.tracker = new SparsePoseTracker({weights:tracker, morphology:{height_m:agent.look?.height_m},
            smoothingAlpha:.62, maxJointVelRadS:3.8});
        }
      }
      // Register static architectural walls/partitions for visual & acoustic line-of-sight occlusion
      for (const b of wsStaticBodies) {
        if (!b?.id || b.id === 'arch-room' || b.shape?.type !== 'box') continue;
        if (/^(?:hall-)?(?:wall-|rack-|partition-|pillar-|arch-|side-wall|front-wall|back-wall)/.test(b.id)) {
          this.organicRuntime.addWall(b);
        }
      }
    } else {
      this.organicRuntime = null;
      this.massCoordinators = null;
      this._massMuscleTelemetry = null;
      this._lastOrganicStep = null;
    }

    this.hardware = this.engine.scene.bodies.filter(b =>
      /^(oil-brush|drum-head|drum-mallet|nvme-sled|pkey-|piano-pedal|hex-pencil|rubber-eraser|bb-tact|breadboard|jumper|phillips|m3-|light-switch|cabinet-|lab-|micropipette|pipette-)/.test(b.id));
    this.audioBlock = null;
    const mechSpec = {
      ...(this.interactiveSpec || {}),
      audioEngine:this.audio.engine,
      piano:{sampleRate:this.config.audioRate},
      lab:{...this.interactiveSpec?.lab,gravity:Math.abs(this.engine.scene.gravity?.[2] ?? -9.81)},
      exam: this.interactiveSpec?.exam ?? (this.interactiveSpec?.paperSheet ? { rect: this.interactiveSpec.paperSheet } : {}),
    };
    this.mechanisms = createDomainMechanisms(mechanismPreset(this.config.envPreset), mechSpec);
    if (this.mechanisms.piano) {
      this.mechanisms.piano._ensureAudioRegistered(this.audio.engine);
    }
    this.auditor = new CausalityAuditor();
    this.auditor.declareReset(null, 'episode_reset');
    this.recorders = ['piano','lab','exam','electronics','everyday'].map(k=>this.mechanisms[k]).filter(Boolean);
    this.trace = new ContactTrace(this.auditor);
    this.trace.markReset(this.engine.t);
    this.action = null;
    this.nativeContacts = new Map();
    this._headRb = this.engine.bodies.get(this.built.robot.headBodyId)?.rb ?? null;
    this._pelvisRb = this.engine.bodies.get(this.built.robot.pelvisBodyId)?.rb ?? null;
    this._mouseRb = this.hasComputer ? (this.engine.bodies.get('mouse')?.rb ?? null) : null;
    this._dynamicBodies = [];
    for (const b of this.engine.layout.bodies ?? []) {
      const entry = this.engine.bodies.get(b.id);
      if (entry && entry.spec.type !== 'fixed') {
        this._dynamicBodies.push({ id: b.id, at: b.at });
      }
    }
    this._jointValueList = this.built.robot.actuatedJoints.map(j => this.engine.jointValues.get(j.id) ?? null);
    this._audioBlockBuf = null;
    const hands = new Set(this.built.robot.handBodies);
    const state = this.nativeRobot?.robot.state;
    const nativeJointNames = this.nativeRobot ? this.nativeRobot.robot.model.joints.map(j => j.name) : null;
    const upperPdMotors = this.engine.pdMotors.filter(m => m.id.startsWith('g1-') && /shoulder|elbow|wrist|hand/.test(m.id));
    this._upperPdMotors = upperPdMotors;
    this._upperPdMotorById = new Map(upperPdMotors.map(m => [m.id, m]));
    if (state) state.servoEffort = new Float64Array(state.q.length);
    this.engine.onContactPoint = (a, b, force, speed, p) => {
      if (!this.action || (a !== 'r0' && !hands.has(a))) return;
      if (a === 'r0') {
        const hit = this.nativeContacts.get(b);
        this.nativeContacts.set(b, { force: (hit?.force ?? 0) + force, speed: Math.max(hit?.speed ?? 0, speed), p });
      }
      let effort = 0;
      const jointEfforts = [];
      if (state && nativeJointNames) {
        let sumSq = 0;
        const se = state.servoEffort;
        for (let i = 0; i < se.length; i++) {
          const val = se[i];
          if (val !== 0) {
            sumSq += val * val;
            jointEfforts.push({ joint: nativeJointNames[i], effort: val });
          }
        }
        effort = Math.sqrt(sumSq);
      } else if (upperPdMotors.length) {
        let sumSq = 0;
        for (let i = 0; i < upperPdMotors.length; i++) {
          const m = upperPdMotors[i];
          const val = m.tau;
          if (val !== 0) {
            sumSq += val * val;
            jointEfforts.push({ joint: m.id, effort: val });
          }
        }
        effort = Math.sqrt(sumSq);
      } else {
        const actJoints = this.built.robot.actuatedJoints;
        let sumSq = 0;
        for (let i = 0; i < actJoints.length; i++) {
          const j = actJoints[i];
          const v = this._jointValueList[i];
          if (!v) continue;
          const q = v.k0 ? this.engine._jointTurn(v) : this.engine.jointState(v).th;
          const wa = v.A.rb.angvel();
          const wb = v.B.rb.angvel();
          const qa = v.A.rb.rotation();
          const u = rotq([qa.x, qa.y, qa.z, qa.w], j.axis);
          const dq = (wb.x - wa.x) * u[0] + (wb.y - wa.y) * u[1] + (wb.z - wa.z) * u[2];
          const tau = (j.stiffness ?? 60) * ((this.qTargets[i] ?? j.q0) - q) - (j.damping ?? 6) * dq;
          if (Number.isFinite(tau) && Math.abs(tau) > 1e-4) {
            sumSq += tau * tau;
            jointEfforts.push({ joint: j.name, effort: tau });
          }
        }
        effort = Math.sqrt(sumSq);
      }
      this.trace.touch(this.action, b, a, effort, force * this.engine.dt, this.engine.t, jointEfforts);
    };
    this._prevPianoEventCount = 0;
    this._lastRoomLightIntensity = null;
    this._lastLedSig = null;

    // Upload scene into WebGLStudioRenderer if WebGL PBR mode is active!
    if (this.webgl) {
      const skipIds = new Set();
      if (this.boundCad) {
        for (const sid of this.boundCad.hiddenProxyIds) {
          const clean = sid.startsWith('sim:') ? sid.slice(4) : sid;
          if (!this.bodyLooks?.has(clean)) skipIds.add(clean);
        }
      }
      await this.webgl.loadScene({
        scene: this.engine.scene,
        bodyLooks: this.bodyLooks,
        robotLooks: this.robotLooks,
        skinnedLooks: this.skinnedLooks,
        keys: this.built.keys,
        skipBodyIds: skipIds.size ? skipIds : null,
        envTheme: this.envTheme,
        hasComputer: this.hasComputer,
        monitorSpec: this.monitorSpec,
        paperSheet: this.interactiveSpec?.paperSheet ?? this.interactiveSpec?.canvas ?? null,
        interactiveSpec: this.interactiveSpec, cableAnchor:this.anchor,
      });
      if (this.hasComputer && this.screenRgbB64 && this.screenW && this.screenH) {
        await this.webgl.updateScreenRgbBase64(this.screenRgbB64, this.screenW, this.screenH);
        this.screenDirtyWebgl = false;
      }
    }

    const frame = this.engine.frame();
    // Seed initial post-settle mechanism state & dynamic body positions in CausalityAuditor
    this._stepDomainMechanisms(1 / this.engine.hz, []);
    this._auditDynamicBodies(frame, 1 / this.config.controlHz);
    await this._syncDynamicVisualsToWebgl({ force: true });

    const mp = this.hasComputer ? bodyPose(this.engine.layout, frame, 'mouse') : null;
    this.prevMouseXY = mp ? [mp.p[0], mp.p[1]] : [MOUSE.startX, MOUSE.startY];

    return this._buildStepResponse({
      frame,
      peripheralEvents: [],
      acousticEvents: [],
      renderCameras: this.config.headless ? [] : [this.config.cameraName],
      includeDepth: this.config.withDepth,
    });
  }

  _applyMotorTargets(targets) {
    const set = {};
    const joints = this.built.robot.actuatedJoints;
    for (let i = 0; i < joints.length; i++) {
      const j = joints[i];
      const clamped = Math.max(j.limits[0], Math.min(j.limits[1], targets[i]));
      set[j.id] = { target: clamped, stiffness: j.stiffness, damping: j.damping };
    }
    this.engine.apply({ verb: 'motors', set });
  }

  /**
   * Read true joint positions & velocities directly from CommandAGI SimEngine's jointValues & angular velocities.
   */
  _readJointState() {
    if (this.nativeRobot) {
      const r = this.nativeRobot.robot;
      const q = r.state?.q || new Float64Array(r.model.joints.length);
      const qd = r.state?.qd || r.state?.dq || new Float64Array(q.length);
      return {
        qpos: Array.from(q),
        qvel: Array.from(qd),
      };
    }
    if (this.realG1) {
      const angles = this.realG1.reach.readAngles(this.engine);
      const joints = this.built.robot.actuatedJoints;
      const qpos = joints.map(j => {
        const info = this.realG1.reach.g1.joints.get(j.name);
        return (angles[j.id] ?? 0) + (info?.home ?? 0);
      });
      const qvel = joints.map(j => {
        const m = this.engine.pdMotors.find(x => x.id === j.id);
        return m ? m.dq : 0;
      });
      return { qpos, qvel };
    }
    const joints = this.built.robot.actuatedJoints;
    const qpos = new Array(joints.length);
    const qvel = new Array(joints.length);
    const jvList = this._jointValueList;
    for (let i = 0; i < joints.length; i++) {
      const j = joints[i];
      const v = jvList ? jvList[i] : this.engine.jointValues.get(j.id);
      if (v) {
        qpos[i] = v.k0 ? this.engine._jointTurn(v) : this.engine.jointState(v).th;
        const wa = v.A.rb.angvel();
        const wb = v.B.rb.angvel();
        const qa = v.A.rb.rotation();
        const u = rotq([qa.x, qa.y, qa.z, qa.w], j.axis || [0, 1, 0]);
        qvel[i] = (wb.x - wa.x) * u[0] + (wb.y - wa.y) * u[1] + (wb.z - wa.z) * u[2];
      } else {
        qpos[i] = j.q0;
        qvel[i] = 0;
      }
    }
    return { qpos, qvel };
  }

  /**
   * Read live actuator `{ id, torqueNm, velocityRadS }` from the active embodiment (`nativeRobot`,
   * `realG1`, or proxy joints) for `StructuralVibrationEngine` coupling. Returns exact `0.0`
   * torque/velocity when actuators are stationary and unloaded so idle servo hum is strictly 0.0.
   */
  _sampleLiveActuatorStates(activeDrive, dt = 0.05) {
    const ids = this._vibrationActuatorIds;
    const n = ids.length;
    const out = new Array(n);
    if (this.humanOperator) {
      for (let i = 0; i < n; i++) out[i] = { id: ids[i], torqueNm: 0, velocityRadS: 0 };
      return out;
    }

    if (this.nativeRobot) {
      const r = this.nativeRobot.robot;
      const se = r.state?.servoEffort;
      const qd = r.state?.qd;
      const ext = r.state?.ext;
      for (let i = 0; i < n; i++) {
        const vel = qd?.[i] ?? 0;
        const tau = se?.[i] ?? 0;
        const extLoad = ext?.[i] ?? 0;
        const active = (activeDrive && (Math.abs(vel) >= 1e-3 || Math.abs(tau) >= 0.05))
          || Math.abs(vel) >= 0.15
          || Math.abs(extLoad) >= 0.5;
        out[i] = active
          ? { id: ids[i], torqueNm: Number.isFinite(tau) ? tau : 0, velocityRadS: Number.isFinite(vel) ? vel : 0 }
          : { id: ids[i], torqueNm: 0, velocityRadS: 0 };
      }
      return out;
    }

    if (this.realG1) {
      const joints = this.built.robot.actuatedJoints;
      const byId = this._upperPdMotorById;
      for (let i = 0; i < n; i++) {
        const m = byId?.get(joints[i]?.id);
        const vel = m?.dq ?? 0;
        const tau = m?.tau ?? 0;
        const active = (activeDrive && (Math.abs(vel) >= 1e-3 || Math.abs(tau) >= 0.05))
          || Math.abs(vel) >= 0.15;
        out[i] = active
          ? { id: ids[i], torqueNm: Number.isFinite(tau) ? tau : 0, velocityRadS: Number.isFinite(vel) ? vel : 0 }
          : { id: ids[i], torqueNm: 0, velocityRadS: 0 };
      }
      return out;
    }

    // Proxy articulated robot joints: derive live torque/velocity and track actuator accounting
    const joints = this.built.robot.actuatedJoints;
    const jvList = this._jointValueList;
    let reqSq = 0, appSq = 0, mechW = 0;
    for (let i = 0; i < n; i++) {
      const j = joints[i];
      const v = jvList ? jvList[i] : this.engine.jointValues.get(j.id);
      let vel = 0, tau = 0;
      if (v) {
        const q = v.k0 ? this.engine._jointTurn(v) : this.engine.jointState(v).th;
        const wa = v.A.rb.angvel();
        const wb = v.B.rb.angvel();
        const qa = v.A.rb.rotation();
        const u = rotq([qa.x, qa.y, qa.z, qa.w], j.axis || [0, 1, 0]);
        vel = (wb.x - wa.x) * u[0] + (wb.y - wa.y) * u[1] + (wb.z - wa.z) * u[2];
        const rawTau = (j.stiffness ?? 60) * ((this.qTargets[i] ?? j.q0) - q) - (j.damping ?? 6) * vel;
        const maxT = j.maxTorque ?? 40;
        tau = Math.max(-maxT, Math.min(maxT, Number.isFinite(rawTau) ? rawTau : 0));
      }
      const active = (activeDrive && (Math.abs(vel) >= 1e-3 || Math.abs(tau) >= 0.05))
        || Math.abs(vel) >= 0.08;
      if (active) {
        reqSq += tau * tau;
        appSq += tau * tau;
        mechW += Math.abs(tau * vel);
        out[i] = { id: ids[i], torqueNm: tau, velocityRadS: vel };
      } else {
        out[i] = { id: ids[i], torqueNm: 0, velocityRadS: 0 };
      }
    }
    const unitKey = String(this.config.robotSpec?.slug || 'robot');
    const prevE = this._proxyActuatorAccounting?.[unitKey]?.energyConsumedJ ?? 0;
    const norm = Math.sqrt(appSq);
    this._proxyActuatorAccounting = {
      [unitKey]: {
        requestedEffortNorm: Math.sqrt(reqSq),
        admissibleEffortNorm: norm,
        appliedEffortNorm: norm,
        mechanicalPowerW: mechW,
        thermalLossW: 0.08 * appSq * 0.01,
        energyConsumedJ: prevE + mechW * dt,
      },
    };
    return out;
  }

  _getActuatorAccounting() {
    const engAcc = this.engine?.actuatorAccounting;
    if (engAcc && Object.keys(engAcc).length > 0) {
      return engAcc;
    }
    return this._proxyActuatorAccounting ?? {};
  }

  /**
   * Compute live 3D fingertip position in world metres for `right` or `left` hand.
   */
  _tipWorldPos(frame, side = 'right') {
    if (this.nativeRobot) {
      const r = this.nativeRobot.robot;
      const fk = forward(r.model, r.state.q, r.place);
      return [...fk.tool.p];
    }
    if (this.realG1) {
      return this.realG1.reach.tipWorldPos(this.engine, frame, side);
    }
    const tip = (side === 'left' && this.built.robot.secondaryTip)
      ? this.built.robot.secondaryTip
      : this.built.robot.primaryTip;
    const pose = bodyPose(this.engine.layout, frame, tip.bodyId);
    if (!pose) return [0, 0.3, 0.8];
    return add3(pose.p, rotq(pose.q, tip.tipLocal));
  }

  /**
   * Closed-loop Damped-Least-Squares (DLS) Jacobian IK using the LIVE Rapier body frames!
   * Moves the humanoid's waist + right (or left) arm + index finger toward `targetPos` without any gantry.
   */
  _computeIkTargets(frame, { targetPos, side = 'right', maxStepRad = 0.09, useWaist = true, damping = 0.11 }) {
    const tip = (side === 'left' && this.built.robot.secondaryTip)
      ? this.built.robot.secondaryTip
      : this.built.robot.primaryTip;
    const tipWorld = this._tipWorldPos(frame, side);
    const err = sub3(targetPos, tipWorld);
    const dist = Math.hypot(...err);
    const clampedErr = dist > 0.06 ? err.map(v => v * (0.06 / dist)) : err;

    const joints = this.built.robot.actuatedJoints;
    const allowedGroups = new Set([`${side}_arm`, `${side}_hand`]);
    if (useWaist) allowedGroups.add('waist');

    const activeIdx = [];
    const J = []; // columns of 3×k geometric Jacobian: J_i = w_i × (p_tip - p_joint_i)

    for (let i = 0; i < joints.length; i++) {
      const j = joints[i];
      if (!allowedGroups.has(j.group)) continue;
      const pPose = bodyPose(this.engine.layout, frame, j.parentBody);
      if (!pPose) continue;
      const jointOrigin = add3(pPose.p, rotq(pPose.q, j.anchorA));
      const worldAxis = rotq(pPose.q, j.axis);
      const col = cross3(worldAxis, sub3(tipWorld, jointOrigin));
      // Weight waist gently so arms do primary reach and waist leans naturally!
      const weight = j.group === 'waist' ? 0.30 : j.group.endsWith('_hand') ? 0.45 : 1.0;
      activeIdx.push({ idx: i, weight });
      J.push(col.map(v => v * weight));
    }

    if (!activeIdx.length) return [...this.qTargets];

    // Compute JJ^T + λ^2 I (3×3)
    const lam2 = damping * damping;
    const A = [
      [lam2, 0, 0],
      [0, lam2, 0],
      [0, 0, lam2],
    ];
    for (const col of J) {
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          A[r][c] += col[r] * col[c];
        }
      }
    }

    const y = solve3x3(A, clampedErr);
    const { qpos } = this._readJointState();
    const next = [...this.qTargets];
    for (let k = 0; k < activeIdx.length; k++) {
      const { idx, weight } = activeIdx[k];
      const j = joints[idx];
      let dq = dot3(J[k], y) * weight * (this.realG1 ? .23 : 1);
      // Gentle posture regularization toward comfortable elbow-bent neutral q0
      dq += 0.015 * (j.q0 - qpos[idx]);
      dq = Math.max(-maxStepRad, Math.min(maxStepRad, dq));
      next[idx] = Math.max(j.limits[0], Math.min(j.limits[1], this.qTargets[idx] + dq));
    }

    // Subtle natural head tracking toward active hand/keyboard so head_cam feels alive!
    for (let i = 0; i < joints.length; i++) {
      if (joints[i].name === 'head_yaw_joint') {
        const desiredYaw = Math.max(-0.35, Math.min(0.35, -targetPos[0] * 0.9));
        next[i] = next[i] + Math.max(-0.04, Math.min(0.04, desiredYaw - next[i]));
      }
    }

    return next;
  }

  /**
   * Apply realistic physical forces on the dynamic 6-DoF mouse every physics substep:
   *  1. Variable mousepad friction μ(x, y) (worn slick center vs dusty rough outer edges)
   *  2. Physical braided USB cable elastic pullback force & restoring yaw torque from MOUSE.cableAnchor
   */
  _applyMouseRealism(dt) {
    if (!this.hasComputer) return;
    const rb = this._mouseRb ?? this.engine.bodies.get('mouse')?.rb;
    if (!rb) return;
    const pos = rb.translation();
    const vel = rb.linvel();
    const rot = rb.rotation();
    const angvel = rb.angvel();

    const padTopZ = MOUSEPAD.topZ;
    const clearance = (pos.z - MOUSE.halfZ) - padTopZ;
    const onPad = clearance < 0.0025;

    // 1. Variable mousepad friction + dusty micro-grit drag
    if (onPad) {
      const mu = mousepadFrictionAt(pos.x, pos.y, {
        dustIntensity: this.config.dustIntensity,
        seed: this.config.seed,
      });
      const speed = Math.hypot(vel.x, vel.y);
      if (speed > 0.001) {
        const normalForce = 0.088 * 9.81; // mouse weight
        const dragMag = Math.min(rb.mass()*speed/dt,mu * normalForce * this.config.frictionVariance);
        const fx = -(vel.x / speed) * dragMag;
        const fy = -(vel.y / speed) * dragMag;
        rb.raw.applyImpulse({ x: fx*dt*rb.k, y: fy*dt*rb.k, z: 0 }, true);
      }
    }

    // 2. Physical braided USB mouse cable nonlinear pullback & yaw restoring torque
    const anchor = this.anchor;
    const dx = anchor[0] - pos.x;
    const dy = anchor[1] - pos.y;
    const cableLen = Math.hypot(dx, dy);
    const slackLen = 0.33;
    if (cableLen > slackLen) {
      const stretch = cableLen - slackLen;
      const pull = Math.min(2.2, 6.5 * stretch + 18.0 * stretch * stretch);
      rb.raw.applyImpulse({ x: dx/cableLen*pull*dt*rb.k, y: dy/cableLen*pull*dt*rb.k, z: 0 }, true);
    }
    // Slight braided cable torsional stiffness tries to align mouse nose toward anchor
    const yaw = Math.atan2(2 * (rot.w * rot.z + rot.x * rot.y), 1 - 2 * (rot.y * rot.y + rot.z * rot.z));
    const cableTorqueZ = -0.012 * yaw - 0.004 * angvel.z;
    rb.raw.applyTorqueImpulse({ x: 0, y: 0, z: cableTorqueZ*dt*rb.k**2 }, true);
  }

  /**
   * Disturb nearby granular dust particles in CommandAGI's particle solver (`particles[0].set`)
   * when a key is struck or the hand slams the desk!
   */
  _kickDustAt(pos, intensity = 0.06, radius = 0.065) {
    const pset = this.engine.particles?.[0]?.set;
    if (!pset || !pset.count) return;
    const xs = pset.x, vs = pset.v;
    const r2 = radius * radius;
    for (let i = 0; i < pset.count; i++) {
      const dx = xs[i * 3] - pos[0];
      const dy = xs[i * 3 + 1] - pos[1];
      const dz = xs[i * 3 + 2] - pos[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < r2 && d2 > 1e-8) {
        const d = Math.sqrt(d2);
        const w = (1 - d / radius) * intensity;
        vs[i * 3] += (dx / d) * w + (this.rng() - 0.5) * w * 0.6;
        vs[i * 3 + 1] += (dy / d) * w + (this.rng() - 0.5) * w * 0.6;
        vs[i * 3 + 2] += Math.abs(w) * (0.9 + 0.8 * this.rng());
      }
    }
  }

  /**
   * Read CommandAGI's reported contacts and emit real collision/scrape acoustic events + monitor shake!
   */
  _processContactsAndPeripherals(frame, peripheralEvents, acousticEvents, dtStep) {
    // 1. Keycap physical press / bottom-out / release + dusty stem rub (computer presets only)
    if (this.hasComputer && this.built.keys?.length) {
      for (const k of this.built.keys) {
        const pose = bodyPose(this.engine.layout, frame, k.bodyId);
        if (!pose) continue;
        const depression = Math.max(0, k.center[2] - pose.p[2]); // metres
        const wasDown = this.pressedKeys.has(k.name);
        const wasBottom = this.keyBottomed.has(k.name);

        if (!wasDown && depression >= k.actuateM) {
          this.pressedKeys.add(k.name);
          if (this.pressedKeys.size >= 2) this.fatFingerEvents += 1;
          peripheralEvents.push({ type: 'key_down', key: k.name });
          acousticEvents.push({
            kind: 'key_click',
            key: k.name,
            sound_class: k.soundClass,
            pos: [pose.p[0], pose.p[1], pose.p[2]],
            impulse: 0.35 + 0.45 * (depression / KEYBOARD.keyTravel),
            dust_level: k.dustLevel,
          });
          // Dust puff & tiny gradual cleaning from keystroke
          if (k.dustLevel > 0.12) {
            this._kickDustAt(pose.p, 0.055 * k.dustLevel, 0.055);
            k.dustLevel = Math.max(0.05, k.dustLevel - 0.025);
          }
        } else if (wasDown && depression <= k.releaseM) {
          this.pressedKeys.delete(k.name);
          this.keyBottomed.delete(k.name);
          peripheralEvents.push({ type: 'key_up', key: k.name });
          acousticEvents.push({
            kind: 'key_release',
            key: k.name,
            sound_class: k.soundClass,
            pos: [pose.p[0], pose.p[1], pose.p[2]],
            impulse: 0.22,
            dust_level: k.dustLevel,
          });
        }

        if (!wasBottom && depression >= KEYBOARD.keyTravel * 0.82) {
          this.keyBottomed.add(k.name);
          acousticEvents.push({
            kind: 'key_bottom_out',
            key: k.name,
            sound_class: k.soundClass,
            pos: [pose.p[0], pose.p[1], pose.p[2]],
            impulse: 0.72,
            dust_level: k.dustLevel,
          });
        }
      }
    }

    // 2. Dynamic 6-DoF optical mouse tracking with 2.5 mm LOD cutoff + tilt cutoff + LMB/RMB switches
    const mp = this.hasComputer ? bodyPose(this.engine.layout, frame, 'mouse') : null;
    let mouseState = this.hasComputer
      ? { x: MOUSE.startX, y: MOUSE.startY, yaw: 0, lift_mm: 0, tracking: true, local_friction: 0.25 }
      : { x: 0.0, y: 0.0, yaw: 0.0, lift_mm: 0.0, tracking: false, local_friction: 0.25 };
    if (mp) {
      const liftM = Math.max(0, (mp.p[2] - MOUSE.halfZ) - MOUSEPAD.topZ);
      const upVec = rotq(mp.q, [0, 0, 1]);
      const tiltCos = upVec[2];
      const onPad = this.pad && Math.abs(mp.p[0]-this.pad.at[0]) < this.pad.shape.hx &&
        Math.abs(mp.p[1]-this.pad.at[1]) < this.pad.shape.hy;
      const tracking = onPad && Math.abs(mp.p[2]-MOUSE.halfZ-MOUSEPAD.topZ) <= MOUSE.lodMaxM && (tiltCos > 0.978); // < ~12 deg tilt
      const dxM = mp.p[0] - this.prevMouseXY[0];
      const dyM = mp.p[1] - this.prevMouseXY[1];
      const slideDist = Math.hypot(dxM, dyM);
      const slideSpeed = slideDist / Math.max(1e-4, dtStep);
      const localMu = mousepadFrictionAt(mp.p[0], mp.p[1], {
        dustIntensity: this.config.dustIntensity,
        seed: this.config.seed,
      });

      if (tracking && slideDist > 0.00025) {
        // Transform world displacement into mouse body frame (rotated mouse moves cursor skewed!)
        const rightVec = rotq(mp.q, [1, 0, 0]);
        const fwdVec = rotq(mp.q, [0, 1, 0]);
        const localDx = dxM * rightVec[0] + dyM * rightVec[1];
        const localDy = dxM * fwdVec[0] + dyM * fwdVec[1];
        const pxPerM = MOUSE.dpi / 0.0254;
        const dpx = Math.round(localDx * pxPerM);
        const dpy = Math.round(-localDy * pxPerM); // screen Y down
        if (dpx !== 0 || dpy !== 0) {
          peripheralEvents.push({ type: 'mouse_move', dx: dpx, dy: dpy });
        }
        if (slideSpeed > 0.015) {
          acousticEvents.push({
            kind: 'mouse_slide',
            pos: [mp.p[0], mp.p[1], mp.p[2]],
            speed: Math.min(1.5, slideSpeed),
            friction: localMu,
            dust_level: this.config.dustIntensity,
          });
          this._kickDustAt(mp.p, 0.025 * Math.min(1.0, slideSpeed * 3), 0.05);
        }
      }
      this.prevMouseXY = [mp.p[0], mp.p[1]];

      const yaw = Math.atan2(2 * (mp.q[3] * mp.q[2] + mp.q[0] * mp.q[1]), 1 - 2 * (mp.q[1] * mp.q[1] + mp.q[2] * mp.q[2]));
      mouseState = {
        x: mp.p[0],
        y: mp.p[1],
        yaw,
        lift_mm: liftM * 1000,
        tracking,
        local_friction: localMu,
      };

      // LMB & RMB physical microswitches
      const lmbPose = bodyPose(this.engine.layout, frame, 'mouse-lmb');
      const rmbPose = bodyPose(this.engine.layout, frame, 'mouse-rmb');
      if (lmbPose) {
        const restZ = mp.p[2] + 0.015;
        const dep = Math.max(0, restZ - lmbPose.p[2]);
        if (!this.lmbPressed && dep >= 0.0009) {
          this.lmbPressed = true;
          peripheralEvents.push({ type: 'mouse_down', button: 'left' });
          acousticEvents.push({ kind: 'mouse_click_down', button: 'left', pos: [...lmbPose.p], impulse: 0.65 });
        } else if (this.lmbPressed && dep <= 0.00045) {
          this.lmbPressed = false;
          peripheralEvents.push({ type: 'mouse_up', button: 'left' });
          acousticEvents.push({ kind: 'mouse_click_up', button: 'left', pos: [...lmbPose.p], impulse: 0.35 });
        }
      }
      if (rmbPose) {
        const restZ = mp.p[2] + 0.015;
        const dep = Math.max(0, restZ - rmbPose.p[2]);
        if (!this.rmbPressed && dep >= 0.0009) {
          this.rmbPressed = true;
          peripheralEvents.push({ type: 'mouse_down', button: 'right' });
          acousticEvents.push({ kind: 'mouse_click_down', button: 'right', pos: [...rmbPose.p], impulse: 0.65 });
        } else if (this.rmbPressed && dep <= 0.00045) {
          this.rmbPressed = false;
          peripheralEvents.push({ type: 'mouse_up', button: 'right' });
          acousticEvents.push({ kind: 'mouse_click_up', button: 'right', pos: [...rmbPose.p], impulse: 0.35 });
        }
      }
    }

    // 3. CommandAGI Rapier contact sensors -> collision thuds, desk knocks & monitor wobble!
    for (const c of this.engine.layout.contacts ?? []) {
      const count = frame[c.at];
      const normal = frame[c.at + 1];
      const slip = frame[c.at + 2];
      const pt = [frame[c.at + 3], frame[c.at + 4], frame[c.at + 5]];
      const prevN = this.prevContactNormal.get(c.id) ?? 0;
      const deltaN = normal - prevN;
      this.prevContactNormal.set(c.id, normal);

      if (count > 0 && deltaN > 1.2) {
        const impulse = Math.min(2.5, deltaN * 0.08);
        if (c.id === 'hand-desk') {
          acousticEvents.push({ kind: 'desk_impact', pos: pt, impulse, slip });
          this._kickDustAt(pt, 0.09 * impulse, 0.09);
          // Transmit impact vibration to the elastic monitor stand!
          const mon = this.engine.bodies.get('monitor');
          if (mon && impulse > 0.15) {
            mon.rb.addTorque({ x: (this.rng() - 0.5) * 4.5 * impulse, y: 0, z: 0 }, true);
          }
        } else if (c.id === 'hand-kbcase') {
          acousticEvents.push({ kind: 'chassis_impact', pos: pt, impulse, slip });
          this._kickDustAt(pt, 0.07 * impulse, 0.07);
        } else if (c.id === 'hand-mouse' && deltaN > 2.5) {
          acousticEvents.push({ kind: 'mouse_bump', pos: pt, impulse: impulse * 0.6, slip });
        } else if (c.id === 'hand-piano-body' || c.id === 'hand-exam-notebook' || c.id === 'hand-breadboard' || c.id === 'hand-cabinet') {
          acousticEvents.push({ kind: 'desk_impact', pos: pt, impulse: impulse * 0.7, slip });
        } else if (c.id === 'robot-self-collision' && deltaN > 0.5) {
          this.selfCollisionCount += 1;
        }
      }
    }

    return mouseState;
  }

  /**
   * Step physically coupled domain mechanisms (`piano`, `exam`, `electronics`, `lab`, `everyday`)
   * directly from live SimEngine rigid-body poses, joint states, and contact forces!
   */
  _stepDomainMechanisms(dtStep, acousticEvents) {
    const bodyMap = new Map();
    const contactForces = new Map();
    for (const {spec,state} of this.engine.contacts) {
      if (spec.report) {
        contactForces.set(spec.id, state[1]);
        contactForces.set(spec.a, Math.max(contactForces.get(spec.a) ?? 0, state[1]));
      }
    }
    const aliases = {'bb-tact-switch':'tactile-switch','light-switch-toggle':'wall-light-switch'};
    const slide = id => this.engine.jointState(this.engine.jointValues.get(id)).slide;
    for (const b of this.hardware) {
      const rb = this.engine.bodies.get(b.id).rb;
      const p=rb.translation(), q=rb.rotation(), v=rb.linvel();
      const entry={pos:[p.x,p.y,p.z],quat:[q.x,q.y,q.z,q.w],vel:[v.x,v.y,v.z],restZ:b.at[2]};
      bodyMap.set(b.id,entry);
      if (aliases[b.id]) bodyMap.set(aliases[b.id],entry);
      if (b.id.startsWith('pkey-')) bodyMap.set('piano-key-'+b.id.slice(5),entry);
      if (b.id==='piano-pedal-sustain') entry.depressionM=2*(b.at[2]-p.z);
      if (b.id==='cabinet-drawer') entry.extensionM=slide('j-cabinet-drawer');
      if (b.id==='jumper-wire') entry.inserted=slide('j-pin')<.001;
      if (b.id==='micropipette') {
        entry.stroke=Math.max(0,-slide('j-plunger'));
        entry.tipPos=add3(entry.pos,rotq(entry.quat,[0,0,-.084]));
      }
      if (b.id==='phillips-screwdriver') {
        entry.tipPos=add3(entry.pos,rotq(entry.quat,[.108,0,0]));
        entry.slotContact=contactForces.get(b.id)>0;
      }
      if (b.id==='hex-pencil' || b.id==='rubber-eraser') {
        entry.tipLocalOffset=b.id==='hex-pencil'?(this.interactiveSpec.draftingGuide?[0,0,-.088]:[.088,0,0]):[0,0,-.0055];
        const r=rotq(entry.quat,entry.tipLocalOffset), w=rb.angvel();
        entry.tipVelWorld=add3(entry.vel,cross3([w.x,w.y,w.z],r));
      }
    }
    this.hardwareState = Object.fromEntries(this.hardware.map(({id})=>[id,{
      ...bodyMap.get(id),normalForceN:contactForces.get(id)??0,
    }]));
    const prevLight = this.mechanisms.everyday?.roomLightIntensity ?? null;
    const closed = this.mechanisms.electronics?.switchClosed;
    this.mechanisms.step({ bodyMap, contactForces }, dtStep, false);
    if (closed !== this.mechanisms.electronics?.switchClosed) {
      acousticEvents.push({kind:'tact_click',pos:bodyMap.get('bb-tact-switch').pos,impulse:.2});
    }
    const drawer = this.mechanisms.everyday?.drawerVelMps;
    if (drawer && Math.abs(drawer)>.001 && this.audio.source('cabinet-drawer',bodyMap.get('cabinet-drawer').pos))
      this.audio.engine.exciteFriction('cabinet-drawer',1.8*9.81,drawer,.2,{durationS:dtStep});

    // Emit acoustic events from piano hammer strikes, writing/erasing contact, and wall toggle switch!
    if (this.mechanisms.piano) {
      const evs = this.mechanisms.piano.noteEvents || [];
      for (let i = this._prevPianoEventCount; i < evs.length; i++) {
        const ev = evs[i];
        const kp = bodyMap.get(`pkey-${ev.midi}`);
        acousticEvents.push({
          kind: 'piano_note',
          midi: ev.midi,
          note: ev.name,
          velocity: ev.velocity, velocityMps:ev.velocityMps, displacementM:ev.displacementM,
          pos: kp ? [...kp.pos] : [0, 0.25, 0.74],
          impulse: Math.max(0.2, ev.velocity),
        });
      }
      this._prevPianoEventCount = evs.length;
    }

    if (this.mechanisms.exam?.lastContactResult) {
      const cr = this.mechanisms.exam.lastContactResult;
      if ((cr.marked || cr.erased) && cr.acousticExcitation > 0.01) {
        const ps = this.interactiveSpec?.paperSheet;
        acousticEvents.push({
          kind: cr.erased ? 'eraser_rub' : 'pencil_scrape',
          pos: ps ? [ps.centerX, ps.centerY, ps.surfaceZ] : [0, 0.38, 0.75],
          impulse: Math.min(1.0, cr.acousticExcitation),
          friction: cr.frictionForceN || 0,
        });
      }
    }

    if (
      this.mechanisms.everyday &&
      prevLight !== null &&
      this.engine.bodies.has('light-switch-toggle') &&
      this.mechanisms.everyday.roomLightIntensity !== prevLight
    ) {
      const swPos = this.interactiveSpec?.lightSwitchPos || [0.56, 0.382, 1.04];
      acousticEvents.push({
        kind: 'switch_click',
        pos: [...swPos],
        impulse: 0.55,
      });
    }
  }

  /**
   * Record all dynamic rigid-body poses in `CausalityAuditor` to verify zero teleportation / physics integrity.
   */
  _auditDynamicBodies(frame, dtStep) {
    if (!this.auditor) return;
    const dyn = this._dynamicBodies;
    const dynamicBodies = new Array(dyn ? dyn.length : 0);
    if (dyn) {
      for (let i = 0; i < dyn.length; i++) {
        const { id, at } = dyn[i];
        dynamicBodies[i] = { id, position: [frame[at], frame[at + 1], frame[at + 2]] };
      }
    } else {
      for (const b of this.engine.scene.bodies ?? []) {
        if (b.type === 'fixed') continue;
        const pose = bodyPose(this.engine.layout, frame, b.id);
        if (pose) {
          dynamicBodies.push({ id: b.id, position: pose.p });
        }
      }
    }
    this.auditor.auditStep({
      step: this.stepCount,
      dt: dtStep,
      time: this.engine.t,
      bodies: dynamicBodies,
    });
  }

  /**
   * Push live dynamic visuals (physical exam paper RGB raster, breadboard LEDs, wall-switch room lighting) to WebGL.
   */
  async _syncDynamicVisualsToWebgl({ force = false } = {}) {
    if (!this.webgl || !this.mechanisms) return;

    const surface = this.mechanisms.exam ?? this.mechanisms.painting;
    if (surface && (force || surface._dirtyVisual)) {
      const rgb = surface.renderPageRgb();
      const w = surface.writingEngine.resX;
      const h = surface.writingEngine.resY;
      const b64 = Buffer.from(rgb.buffer, rgb.byteOffset, rgb.byteLength).toString('base64');
      await this.webgl.updatePaperRgbBase64(b64, w, h);
    }

    let roomLightIntensity = null;
    if (this.mechanisms.everyday && this.engine.bodies.has('light-switch-toggle')) {
      const lvl = this.mechanisms.everyday.roomLightIntensity;
      if (force || lvl !== this._lastRoomLightIntensity) {
        roomLightIntensity = lvl;
        this._lastRoomLightIntensity = lvl;
      }
    }

    let ledStates = null;
    if (this.mechanisms.electronics) {
      const ls = this.mechanisms.electronics.getState()?.ledStates ?? null;
      const sig = ls ? JSON.stringify(ls.map(s => [Boolean(s.lit), Math.round((s.currentMa ?? 0) * 10)])) : null;
      if (ls && (force || sig !== this._lastLedSig)) {
        ledStates = ls;
        this._lastLedSig = sig;
      }
    }

    if (roomLightIntensity !== null || ledStates !== null) {
      await this.webgl.updateDynamicVisuals({ roomLightIntensity, ledStates });
    }
  }

  /**
   * Compute noisy pelvis IMU + noisy quantized joint encoders (matching CommandAGI `g1.js` sensing model).
   */
  _readSensedRobotState(frame, { stateOnly = false } = {}) {
    const { qpos, qvel } = this._readJointState();
    const g = () => (this.rng() + this.rng() + this.rng() - 1.5) * 1.15;

    let sensedQpos = qpos;
    let sensedQvel = qvel;
    if (this.config.sensorNoise) {
      sensedQpos = qpos.map(q => Math.round((q + g() * 0.0018) / 0.0005) * 0.0005);
      sensedQvel = qvel.map(v => v + g() * 0.015);
    }

    const pelvisRb = this._pelvisRb ?? this.engine.bodies.get(this.built.robot.pelvisBodyId)?.rb;
    let gyro = [0, 0, 0], accel = [0, 0, 9.81], quat = [0, 0, 0, 1];
    if (pelvisRb) {
      const av = pelvisRb.angvel();
      const q = pelvisRb.rotation();
      quat = [q.x, q.y, q.z, q.w];
      gyro = [av.x, av.y, av.z];
      // Slight IMU bias random walk + white noise
      if (this.config.sensorNoise) {
        for (let i = 0; i < 3; i++) {
          this.imuBiasGyro[i] += g() * 0.0001;
          gyro[i] += this.imuBiasGyro[i] + g() * 0.004;
          accel[i] += this.imuBiasAccel[i] + g() * 0.04;
        }
      }
    }
    // Couple physical structural link micro-vibration acceleration into sensed IMU
    const vibAccel = this._lastVibration?.accelMps2;
    if (vibAccel) {
      for (let i = 0; i < 3; i++) {
        const a = vibAccel[i];
        if (Number.isFinite(a) && a !== 0) {
          accel[i] += Math.max(-5.0, Math.min(5.0, a));
        }
      }
    }

    if (stateOnly) {
      return {
        sensed_qpos: sensedQpos,
        sensed_qvel: sensedQvel,
        imu: { gyro, accel, quat },
      };
    }

    // Live stereo binaural microphone ear poses on the robot's head!
    const headPose = bodyPose(this.engine.layout, frame, this.built.robot.headBodyId) || { p: [0, -0.08, 1.2], q: [0, 0, 0, 1] };
    const earL = add3(headPose.p, rotq(headPose.q, this.built.robot.earOffsets.left));
    const earR = add3(headPose.p, rotq(headPose.q, this.built.robot.earOffsets.right));
    const headRight = rotq(headPose.q, [1, 0, 0]);

    return {
      qpos,
      qvel,
      sensed_qpos: sensedQpos,
      sensed_qvel: sensedQvel,
      imu: { gyro, accel, quat },
      head_ears: { left: earL, right: earR, right_dir: headRight, head_pos: headPose.p },
    };
  }

  async _renderCamera(frame, { name, width, height, wantDepth = false, opticsNoise = null }) {
    if (this.webgl) {
      if (this.hasComputer && this.screenDirtyWebgl && this.screenRgbB64 && this.screenW && this.screenH) {
        await this.webgl.updateScreenRgbBase64(this.screenRgbB64, this.screenW, this.screenH);
        this.screenDirtyWebgl = false;
      }
      const { cameraM, excludeBodyId, isEgocentric } = resolveCamera({
        cameraName: name,
        engine: this.engine,
        frame,
        robot: this.built.robot,
        realG1: this.realG1,
        cameraPresets: this.cameraPresets,
      });
      const hideIds = isEgocentric && excludeBodyId ? [excludeBodyId] : [];
      for (const [id, live] of this.liveBodies) {
        if (!live.dirty || !live.visual) continue;
        if (!await this.webgl.updateHumanTissuePose(id,live.visual)) throw Error('Missing skin for '+id);
        live.dirty = false;
      }
      const jpegBuf = await this.webgl.render({
        engine: this.engine,
        frame,
        cameraSpec: cameraM,
        width,
        height,
        hideIds,
      });
      let depthB64 = null;
      let depthW = width, depthH = height;
      if (wantDepth) {
        depthW = Math.min(width, 320);
        depthH = Math.min(height, 240);
        const swOut = renderWorkstationView({
          engine: this.engine,
          frame,
          robot: this.built.robot,
          keys: this.built.keys,
          cache: this.cache,
          boundCad: this.boundCad,
          bodyLooks: this.bodyLooks,
          robotLooks: this.robotLooks,
          realG1: this.realG1,
          cameraPresets: this.cameraPresets,
          monitorSpec: this.monitorSpec,
          cameraName: name,
          width: depthW,
          height: depthH,
          withDepth: true,
          opticsNoise: false,
          stepSeed: this.stepCount + this.config.seed,
        });
        if (swOut.depth) {
          depthB64 = Buffer.from(swOut.depth.buffer, swOut.depth.byteOffset, swOut.depth.byteLength).toString('base64');
        }
      }
      return {
        render: { width, height, jpeg_b64: jpegBuf.toString('base64') },
        depthB64,
        depthW,
        depthH,
      };
    }

    const out = renderWorkstationView({
      engine: this.engine,
      frame,
      robot: this.built.robot,
      keys: this.built.keys,
      cache: this.cache,
      boundCad: this.boundCad,
      bodyLooks: this.bodyLooks,
      robotLooks: this.robotLooks,
      skinnedLooks:this.skinnedLooks,
      exam:this.mechanisms?.exam ?? this.mechanisms?.painting, canvas:this.interactiveSpec?.canvas, cableAnchor:this.anchor,
      ledPositions:this.interactiveSpec?.ledPositions, ledStates:this.mechanisms?.electronics?.getState().ledStates,
      light:this.engine.bodies.has('light-switch-toggle') ? this.mechanisms.everyday.roomLightIntensity : 1,
      realG1: this.realG1,
      cameraPresets: this.cameraPresets,
      monitorSpec: this.monitorSpec,
      cameraName: name,
      width,
      height,
      screenRgb: this.hasComputer ? this.screenRgb : null,
      screenW: this.hasComputer ? this.screenW : 0,
      screenH: this.hasComputer ? this.screenH : 0,
      pressedSet: this.pressedKeys,
      withDepth: wantDepth,
      opticsNoise: opticsNoise ?? this.config.opticsNoise,
      stepSeed: this.stepCount + this.config.seed,
      glareStrength: this.config.glareStrength,
      smudgeStrength: this.config.smudgeStrength,
    });
    return {
      render: {
        width: out.width,
        height: out.height,
        rgb_b64: Buffer.from(out.rgb.buffer, out.rgb.byteOffset, out.rgb.byteLength).toString('base64'),
      },
      depthB64: out.depth
        ? Buffer.from(out.depth.buffer, out.depth.byteOffset, out.depth.byteLength).toString('base64')
        : null,
    };
  }

  async _buildStepResponse({ frame, peripheralEvents, acousticEvents, mouseState, renderCameras, includeDepth, isStep = false }) {
    const stateOnly = Boolean(isStep && renderCameras.length === 0);
    const sensed = this._readSensedRobotState(frame, { stateOnly });
    const rawEeRight = this._tipWorldPos(frame, 'right');
    const vib = this._lastVibration ?? { deltaPosM: [0, 0, 0], accelMps2: [0, 0, 0], rmsDispUm: 0.0, peakFreqHz: 0.0 };
    const eeRight = rawEeRight;
    const eeLeft = this.built.robot.secondaryTip ? this._tipWorldPos(frame, 'left') : eeRight;
    const vibrationTelemetry = {
      rms_disp_um: Number.isFinite(vib.rmsDispUm) ? vib.rmsDispUm : 0.0,
      peak_freq_hz: Number.isFinite(vib.peakFreqHz) ? vib.peakFreqHz : 0.0,
      delta_pos_m: Array.isArray(vib.deltaPosM) ? vib.deltaPosM : [0, 0, 0],
    };
    const actuatorAccounting = this._getActuatorAccounting();

    const renders = {};
    let depthB64 = null;
    for (const cam of renderCameras) {
      const w = cam.width ?? this.config.renderWidth;
      const h = cam.height ?? this.config.renderHeight;
      const name = typeof cam === 'string' ? cam : cam.name;
      const wantDepth = includeDepth && name === 'head_cam';
      const { render, depthB64: dB64 } = await this._renderCamera(frame, { name, width: w, height: h, wantDepth });
      renders[name] = render;
      if (dB64) depthB64 = dB64;
    }

    // Dust statistics (guard zero-key non-computer environments cleanly)
    const pset = this.engine.particles?.[0]?.set;
    const meanKeyDust = this.built.keys?.length
      ? this.built.keys.reduce((a, k) => a + k.dustLevel, 0) / this.built.keys.length
      : 0;

    // Combined causality audit report (`CausalityAuditor` + `DomainMechanismSuite.auditCausality`)
    const audRep = this.auditor?.report?.() ?? { passed: true, violations: [] };
    const mechAudit = this.mechanisms?.auditCausality?.(this.auditor) ?? { ok: true, violations: [] };
    const combinedViolations = (audRep.violations?.length || mechAudit.violations?.length)
      ? [...(audRep.violations || []), ...(mechAudit.violations || [])]
      : [];
    const causalityReport = {
      ...audRep,
      linked: this.trace.linked,
      passive: this.trace.passive,
      unattributed: this.trace.unattributed,
      joint_attribution: this.trace.jointAttribution,
      ok: Boolean(audRep.passed) && Boolean(mechAudit.ok) && combinedViolations.length === 0,
      mechanism_checks: mechAudit.checks ?? {},
      violations: combinedViolations,
    };

    const resolvedMouseState = mouseState || (this.hasComputer
      ? { x: MOUSE.startX, y: MOUSE.startY, yaw: 0, lift_mm: 0, tracking: true, local_friction: 0.25 }
      : { x: 0.0, y: 0.0, yaw: 0.0, lift_mm: 0.0, tracking: false, local_friction: 0.25 });
    const audioB64 = this.audioBlock
      ? Buffer.from(this.audioBlock.buffer, this.audioBlock.byteOffset, this.audioBlock.byteLength).toString('base64')
      : null;

    const organicAgents = this._getOrganicAgentsTelemetry();
    const carriage=this.engine.bodies.get('forklift-parked-carriage');
    const load=this.engine.bodies.get('staged-load');
    const lift=carriage && load ? {
      target_m:this.liftTarget,
      carriage_z_m:carriage.rb.translation().z,
      load_z_m:load.rb.translation().z,
      load_mass_kg:load.rb.mass(),
      load_velocity_m_s:load.rb.linvel().z,
    } : null;
    const multiphysics = this._getMultiphysicsTelemetry();

    if (stateOnly) {
      const resp = {
        ok: true,
        step: this.stepCount,
        sim_time: this.engine.t,
        causality_report: causalityReport,
        self_collision_count: this.selfCollisionCount,
        fat_finger_events: this.fatFingerEvents,
        ...sensed,
        ee_pos: eeRight,
        ee_left_pos: eeLeft,
        pressed_keys: this.pressedKeys.size ? [...this.pressedKeys] : [],
        mouse_state: resolvedMouseState,
        peripheral_events: peripheralEvents,
        acoustic_events: acousticEvents,
        audio_b64: audioB64,
        dust_stats: {
          particle_count: pset?.count ?? 0,
          mean_key_dust: Number(meanKeyDust.toFixed(4)),
        },
        vibration: vibrationTelemetry,
        actuator_accounting: actuatorAccounting,
      };
      if (this.hardware?.length && this.hardwareState) resp.hardware = this.hardwareState;
      const telemetry = this.mechanisms?.getTelemetry?.() ?? null;
      if (telemetry !== null || lift) resp.domain_telemetry = lift ? {...telemetry,lift} : telemetry;
      if (organicAgents !== null) resp.organic_agents = organicAgents;
      if (multiphysics !== null) resp.multiphysics = multiphysics;
      return resp;
    }

    const fullResp = {
      ok: true,
      step: this.stepCount,
      sim_time: this.engine.t,
      n_joints: this.built.robot.actuatedJoints.length,
      joint_names: this.built.robot.actuatedJoints.map(j => j.name),
      joint_limits: this.built.robot.actuatedJoints.map(j => j.limits),
      robot_type: this.built.robot.robotType,
      real_body_robot: Boolean(this.realG1 || this.nativeRobot || this.humanOperator),
      grounding_ok: Boolean(this.built.grounding?.ok ?? true),
      env_preset: this.config.envPreset,
      acoustic_profile: this.acousticProfile,
      has_computer: this.hasComputer,
      furniture_spec: this.furnitureSpec ?? null,
      domain_telemetry: lift ? {...this.mechanisms?.getTelemetry?.(),lift} : this.mechanisms?.getTelemetry?.() ?? null,
      causality_report: causalityReport,
      physical_integrity: this.physicalIntegrity,
      embodiment_capabilities: this.embodimentCapabilities,
      vibration: vibrationTelemetry,
      actuator_accounting: actuatorAccounting,
      humans_count: Math.max(this.humanUnits.length, this.organicRuntime?.agents?.size ?? 0),
      character_backends: this.characterBackends ?? {},
      self_collision_count: this.selfCollisionCount,
      fat_finger_events: this.fatFingerEvents,
      ...sensed,
      ee_pos: eeRight,
      ee_left_pos: eeLeft,
      pressed_keys: [...this.pressedKeys],
      mouse_state: resolvedMouseState,
      peripheral_events: peripheralEvents,
      acoustic_events: acousticEvents,
      hardware: this.hardwareState,
      audio_b64: audioB64,
      dust_stats: {
        particle_count: pset?.count ?? 0,
        mean_key_dust: Number(meanKeyDust.toFixed(4)),
      },
      renders,
      depth_b64: depthB64,
    };
    if (organicAgents !== null) fullResp.organic_agents = organicAgents;
    if (multiphysics !== null) fullResp.multiphysics = multiphysics;
    return fullResp;
  }

  /** Build compact worldBodies list from live Rapier poses for OrganicAgentRuntime perception. */
  _buildOrganicWorldBodies(frame) {
    const worldBodies = [];
    const eeRight = this._tipWorldPos(frame, 'right');
    if (Array.isArray(eeRight) && eeRight.length === 3) {
      worldBodies.push({
        id: 'robot-ee-right',
        position: eeRight,
        kind: 'robot_ee',
        isRobot: true,
      });
    }
    if (this.built?.robot?.secondaryTip) {
      const eeLeft = this._tipWorldPos(frame, 'left');
      if (Array.isArray(eeLeft) && eeLeft.length === 3) {
        worldBodies.push({
          id: 'robot-ee-left',
          position: eeLeft,
          kind: 'robot_ee',
          isRobot: true,
        });
      }
    }
    const pelvisPose = this.built?.robot?.pelvisBodyId
      ? bodyPose(this.engine.layout, frame, this.built.robot.pelvisBodyId)
      : null;
    if (pelvisPose) {
      worldBodies.push({
        id: 'robot-body',
        position: [...pelvisPose.p],
        kind: 'robot',
        isRobot: true,
      });
    }
    const agentPrefixSet = new Set([...(this.organicRuntime?.agents?.keys() ?? [])]);
    for (const b of this.engine.scene.bodies ?? []) {
      const id = b?.id;
      if (!id || id === 'floor' || id === 'arch-room' || id.startsWith('key-') || id.startsWith('baseboard')) continue;
      const firstSeg = id.split('-')[0];
      if (agentPrefixSet.has(id) || agentPrefixSet.has(firstSeg)) continue;
      const isSeat = /chair|bench|stool|seat/i.test(id);
      const isSalient = isSeat || /monitor|laptop|desk|table|cabinet|piano|notebook|switch|scope|balance|hood|cnc/i.test(id);
      if (!isSalient) continue;
      const pose = bodyPose(this.engine.layout, frame, id);
      const pos = pose ? [...pose.p] : (Array.isArray(b.at) ? [...b.at] : null);
      if (!pos) continue;
      worldBodies.push({
        id,
        position: pos,
        at: pos,
        rot: pose?.q ?? b.rot ?? null,
        shape: b.shape,
        isSeat,
        kind: isSeat ? 'seat' : 'object',
      });
    }
    return worldBodies;
  }

  /** Convert live step acousticEvents + optional physical req.external_sound into OrganicAgentRuntime events. */
  _buildOrganicAcousticEvents(acousticEvents, externalSound, simTime) {
    const out = [];
    for (let i = 0; i < (acousticEvents?.length ?? 0); i++) {
      const ev = acousticEvents[i];
      const pos = ev?.pos ?? ev?.position;
      if (!Array.isArray(pos) || pos.length !== 3) continue;
      const kind = ev.kind ?? ev.sourceKind ?? 'ambient_event';
      const imp = Number.isFinite(ev.impulse) ? Math.max(0.02, ev.impulse) : 0.25;
      // Physically grounded logarithmic SPL scaling (re 0.1 N*s gentle tap ~ 48 dB; 1.0 N*s desk slam ~ 68 dB)
      const splDb = Number.isFinite(ev.splDb)
        ? ev.splDb
        : (kind.includes('impact')
          ? Math.max(42, Math.min(86, 48 + 20 * Math.log10(imp / 0.10)))
          : Math.max(40, Math.min(76, 44 + 18 * Math.log10(imp / 0.10))));
      out.push({
        id: ev.id ?? `step-ac-${this.stepCount}-${i}`,
        sourceKind: kind.includes('impact') ? 'impact' : kind,
        position: [...pos],
        splDb,
        freqHz: ev.freqHz ?? 750,
        timestamp: simTime,
      });
    }
    if (externalSound) {
      const list = Array.isArray(externalSound) ? externalSound : [externalSound];
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const pos = s?.pos ?? s?.position;
        if (!Array.isArray(pos) || pos.length !== 3) continue;
        out.push({
          id: s.id ?? `ext-sound-${this.stepCount}-${i}`,
          sourceKind: s.kind ?? s.sourceKind ?? 'impact',
          position: [Number(pos[0]), Number(pos[1]), Number(pos[2])],
          splDb: Number.isFinite(s.spl_db) ? s.spl_db : (Number.isFinite(s.splDb) ? s.splDb : 82.0),
          freqHz: Number.isFinite(s.freq_hz) ? s.freq_hz : (Number.isFinite(s.freqHz) ? s.freqHz : 880.0),
          timestamp: simTime,
        });
      }
    }
    return out;
  }

  /**
   * Step OrganicAgentRuntime + 74-muscle MassMuscleCoordinator, apply motor & facial targets cleanly
   * to SimEngine (never teleporting!), and mix live spatialized 3D human speech into `this.audioBlock`.
   */
  _stepOrganicRuntime(frame, dtControl, acousticEvents, externalSound, wantAudio, samples) {
    if (!this.organicRuntime) return;

    const worldBodies = this._buildOrganicWorldBodies(frame);
    const organicAcousticEvents = this._buildOrganicAcousticEvents(acousticEvents, externalSound, this.engine.t);

    const physicalAgents = new Map();
    for (const [id,live] of this.liveBodies) physicalAgents.set(id,measuredPlacement(live));
    this._lastOrganicStep = this.organicRuntime.step({
      physicalAgents,
      dt: dtControl,
      simTime: this.engine.t,
      worldBodies,
      acousticEvents: organicAcousticEvents,
    });

    // Step 74-muscle OpenSim MassMuscleCoordinator per agent and build motor/face commands for SimEngine
    const motorSet = {};
    for (const [agentId, agent] of this.organicRuntime.agents.entries()) {
      const coord = this.massCoordinators?.get(agentId);
      let commands=agent.motor.joints;
      let walking=false;
      if (coord) {
        const live = this.liveBodies.get(agentId);
        const { q, qd } = live?.measure(frame) ?? { q: agent.motor.joints, qd: agent.motor.jointVel };
        if (live) {
          const placement=physicalAgents.get(agentId);
          const ref=workspaceReference(agent,{...placement,q,gesture:live.control?.gesture},live.reference,dtControl);
          commands={...ref.q};
          live.reference=ref.q;
          let residual=null;
          if (live.tracker) {
            const targets=computeWholeBodyFK(ref.q,live.tracker.morphology).keypoints;
            const tracked=live.tracker.track({targets,qCurr:q,dt:dtControl,computeFk:true});
            residual=tracked.trackingError.posRmseMm;
            const blend=.65*Math.exp(-Math.pow(residual/65,2));
            for (const name of Object.keys(commands)) {
              if (!/^(shoulder|elbow|wrist|spine_upper|neck)/.test(name)) continue;
              commands[name]+=blend*Math.max(-.23,Math.min(.23,tracked.qTargetMap[name]-commands[name]));
            }
          }
          const motion=this._lastOrganicStep.locomotion[agentId];
          live.station??=new StationController();
          live.station.step({engine:this.engine,agent,measured:placement,peers:physicalAgents,motion,commands,dt:dtControl});
          const {heading,vx,vy,turn}=motion;
          walking=turn || Math.hypot(vx,vy)>.02;
          if (walking || live.walking) {
            this.engine.apply({verb:'assist',body:agentId+'-pelvis',heading,vx,vy,gait:walking?1:0,free_arms:!ref.gesture});
          }
          live.walking=walking;
          const intent=agent.mind.lastIntention;
          const reach=ref.gesture && intent.action==='reach' && !walking
            ? reachFeedback(live,ref.gesture,intent.attentionPoint,placement.position,commands,dtControl)
            : null;
          live.control={...motion,walking,gesture:ref.gesture,trackerResidualMm:residual,reach,
            motorGates:agent.motor.activeMotorGates??null};
        }
        const qDes = {};
        for (const dof of MASS_SKELETAL_DOFS)
          qDes[dof] = commands[dof] ?? q[dof] ?? 0;
        const mOut = coord.step({ q, qd, qDes, dt: live?.elapsed || dtControl });
        live?.solve(mOut, agent.bio.physiology);
        const acts = mOut.activations;
        const fats = mOut.fatigue;
        const nM = acts.length;
        let actSum = 0;
        let actMax = 0;
        let fatSum = 0;
        const ranked = new Array(nM);
        for (let i = 0; i < nM; i++) {
          const a = acts[i];
          const f = fats[i];
          actSum += a;
          if (a > actMax) actMax = a;
          fatSum += f;
          ranked[i] = { idx: i, a, f };
        }
        ranked.sort((x, y) => y.a - x.a);
        const top5Muscles = ranked.slice(0, 5).map(({ idx, a, f }) => {
          const spec = OPENSIM_MUSCULOTENDON_ATLAS[idx];
          return {
            name: spec.name,
            region: spec.region,
            activation: Number(a.toFixed(4)),
            fatigue: Number(f.toFixed(4)),
          };
        });
        const regionalRounded = {};
        for (const [rKey, rVal] of Object.entries(mOut.regional?.regions ?? {})) {
          regionalRounded[rKey] = Number(rVal.toFixed(4));
        }
        const metabolicPowerW = Number((mOut.metabolic?.totalWatts ?? 0).toFixed(3));
        this._massMuscleTelemetry.set(agentId, {
          muscleCount: nM,
          solver: mOut.solver,
          metabolicPowerW,
          totalMetabolicPowerW: metabolicPowerW,
          meanActivation: Number((actSum / Math.max(1, nM)).toFixed(4)),
          maxActivation: Number(actMax.toFixed(4)),
          meanFatigue: Number((fatSum / Math.max(1, nM)).toFixed(4)),
          torqueNrmse: Number((mOut.torqueNrmse ?? 0).toFixed(5)),
          regional: regionalRounded,
          regionalActivations: regionalRounded,
          top5Muscles,
        });
      }

      // Apply live joint targets via SimEngine's physical joint motors (NEVER teleporting bodies!)
      for (const [jKey, val] of Object.entries(commands)) {
        if (walking && /^(hip|knee|ankle|spine_lower$)/.test(jKey)) continue;
        if (!Number.isFinite(val)) continue;
        const cid = `${agentId}-${jKey.replace(/_/g, '-')}`;
        const m = this.engine.motorOf?.(cid);
        if (!m || !m.drive || !m.spec?.motor || 'torque' in m.spec.motor || 'pd' in m.spec.motor) continue;
        const lim = m.spec.limits;
        const clamped = lim ? Math.max(lim[0] + 1e-4, Math.min(lim[1] - 1e-4, val)) : val;
        motorSet[cid] = { target: clamped };
      }

      // Apply live facial blendshapes (lip-sync visemes, gaze saccades, blinks, emotion)
      const face = this.engine.faces?.get(agentId);
      if (face && agent.motor.lastFaceWeights) {
        const fSet = {};
        for (const [fn, fw] of Object.entries(agent.motor.lastFaceWeights)) {
          if (face.names.includes(fn) && Number.isFinite(fw)) {
            fSet[fn] = Math.max(0, Math.min(1, fw));
          }
        }
        if (Object.keys(fSet).length > 0) {
          this.engine.apply({ verb: 'face', unit: agentId, set: fSet });
        }
      }
    }

    if (Object.keys(motorSet).length > 0) {
      this.engine.apply({ verb: 'motors', set: motorSet });
    }

    // Mix spatialized 3D human speech audio directly into the robot's stereo microphone block!
    if (wantAudio && this.audioBlock && samples > 0) {
      const headRb = this._headRb ?? this.engine.bodies.get(this.built.robot.headBodyId)?.rb ?? null;
      const earOffsets = this.built.robot.earOffsets ?? { left: [-0.085, 0, 0], right: [0.085, 0, 0] };
      let listenerPose = { position: [0, 0, 1.25], forward: [0, 1, 0], up: [0, 0, 1] };
      if (headRb) {
        const p = headRb.translation();
        const q = headRb.rotation();
        const pv = [p.x, p.y, p.z];
        const qv = [q.x, q.y, q.z, q.w];
        const earL = add3(pv, rotq(qv, earOffsets.left));
        const earR = add3(pv, rotq(qv, earOffsets.right));
        listenerPose = {
          position: [0.5 * (earL[0] + earR[0]), 0.5 * (earL[1] + earR[1]), 0.5 * (earL[2] + earR[2])],
          forward: rotq(qv, [0, 1, 0]),
          up: rotq(qv, [0, 0, 1]),
        };
      }
      const speechOut = this.organicRuntime.renderSpeechAudio(samples, this.config.audioRate, listenerPose);
      if (speechOut?.left && speechOut?.right) {
        const n = Math.min(samples, speechOut.left.length, speechOut.right.length);
        for (let i = 0; i < n; i++) {
          const l = this.audioBlock[i] + speechOut.left[i];
          const r = this.audioBlock[samples + i] + speechOut.right[i];
          this.audioBlock[i] = l < -0.98 ? -0.98 : (l > 0.98 ? 0.98 : l);
          this.audioBlock[samples + i] = r < -0.98 ? -0.98 : (r > 0.98 ? 0.98 : r);
        }
      }
    }
  }

  /** Structured per-agent organic runtime + 74-muscle MASS telemetry (null when inactive). */
  _getOrganicAgentsTelemetry() {
    if (!this.organicRuntime) return null;
    const base = this.organicRuntime.getAgentTelemetry();
    const activeUtts = this._lastOrganicStep?.activeUtterances
      ?? this.organicRuntime.speechBus.getActiveUtterances(this.organicRuntime.simTime).map(u => ({
        id: u.id,
        speakerId: u.speakerId,
        to: u.to,
        text: u.text,
        startSec: u.startSec,
        endSec: u.endSec,
      }));
    const out = {};
    for (const [id, t] of Object.entries(base)) {
      out[id] = {
        ...t,
        movement: this.liveBodies.get(id)?.control ?? null,
        measuredJoints: this.liveBodies.get(id)?.q ?? null,
        measuredJointSpeeds: this.liveBodies.get(id)?.qd ?? null,
        tissue: this.liveBodies.get(id)?.telemetry ?? null,
        mass_muscles: this._massMuscleTelemetry?.get(id) ?? null,
        active_utterances: activeUtts.filter(u => u.speakerId === id),
      };
    }
    return out;
  }

  /** Compact JSON-safe telemetry from SimEngine's MultiphysicsCoupler (null when inactive). */
  _getMultiphysicsTelemetry() {
    const raw = this.engine?.multiphysics?.getTelemetry?.()
      ?? this.engine?.multiphysicsState?.()
      ?? this.engine?.coupler?.state?.()
      ?? null;
    if (!raw) return null;
    const softTissues = {};
    for (const [id, st] of Object.entries(raw.softTissues ?? {})) {
      const { positions, ...summary } = st;
      softTissues[id] = summary;
    }
    return {
      audit: raw.audit,
      thermal: raw.thermal,
      softTissues,
      vibrationStructures: raw.vibrationStructures,
      thermalFriction: raw.thermalFriction,
      electromechanical: raw.electromechanical,
    };
  }

  controlHuman(req) {
    const agent=this.organicRuntime?.agents.get(req.agent_id);
    if(!agent || !this.liveBodies.has(req.agent_id))throw Error('Unknown live human '+req.agent_id);
    if(req.cmd==='program_human')return {ok:true,program:agent.motor.programMotor(req.program)};
    const {kind,targetPos,targetId}=req.task;
    if(kind==='use_seat'){
      const seat=this.engine.bodies.get(targetId)?.spec;
      if(!seat || (seat.type!=='fixed' && !/^chair-hall-chair-\d+-pan$/.test(targetId)) || !/chair|bench|seat|stool/.test(targetId) ||
          !(seat.at[2]+seat.shape.hz>=.42 && seat.at[2]+seat.shape.hz<=.50))
        throw Error('Expected a supported seat pan');
    }
    if(kind==='approach_station'){
      const floor=this.engine.bodies.get('floor')?.spec;
      if(!floor || !Array.isArray(targetPos) || Math.abs(targetPos[0]-floor.at[0])>floor.shape.hx-.2 ||
          Math.abs(targetPos[1]-floor.at[1])>floor.shape.hy-.2)throw Error('Destination outside the floor');
    }
    const goal=this.organicRuntime.setTask(agent.id,req.task);
    return {ok:true,goal};
  }

  async step(req) {
    if(req.lift_target_m!=null){
      const lift=this.engine.motorOf('forklift-parked-lift');
      const goal=req.lift_target_m;
      if(!lift?.drive)throw Error('This scene has no lift carriage');
      const [lo,hi]=lift.spec.limits;
      if(!Number.isFinite(goal)||goal<lo||goal>hi)throw Error('Invalid lift travel');
      // Slew-limit the prismatic drive. The command never moves the load.
      const travel=.36/this.config.controlHz;
      this.liftTarget+=Math.max(-travel,Math.min(travel,goal-this.liftTarget));
      this.engine.apply({verb:'motors',set:{'forklift-parked-lift':{target:this.liftTarget}}});
    }
    if (req.wrist_delta != null && !this.nativeRobot) throw Error("Wrist roll requires a native arm");
    // Update live OS framebuffer if provided
    if (req.screen_rgb_b64 && req.screen_w && req.screen_h) {
      const buf = Buffer.from(req.screen_rgb_b64, 'base64');
      this.screenRgb = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      this.screenRgbB64 = req.screen_rgb_b64;
      this.screenW = req.screen_w;
      this.screenH = req.screen_h;
      this.screenDirtyWebgl = true;
    }

    const control = req.ik_target ?? req.action ?? (req.wrist_delta != null ? [req.wrist_delta] : null);
    this.action = control && {step:this.stepCount,time:this.engine.t,magnitude:Math.hypot(...control),
      detail:{target:control,side:req.ik_side,grip:req.grip}};
    const hasNonZeroAction = Array.isArray(req.action) && (req.delta_scale ?? 0.08) !== 0 && req.action.some(v => Math.abs(v) > 1e-7);
    const activeDrive = Boolean(
      req.ik_target ||
      (req.wrist_delta != null && Math.abs(req.wrist_delta) > 1e-7) ||
      req.grip != null ||
      hasNonZeroAction
    );
    const wantAudio = req.skip_audio !== true;
    const samples = Math.round(this.config.audioRate/this.config.controlHz);
    if (wantAudio) {
      if (!this._audioBlockBuf || this._audioBlockBuf.length !== samples * 2) {
        this._audioBlockBuf = new Float32Array(samples * 2);
      }
      this.audioBlock = this._audioBlockBuf;
    } else {
      this.audioBlock = null;
    }
    let cursor=0, consumed=0, observed=0;
    const headRb = this._headRb ?? this.engine.bodies.get(this.built.robot.headBodyId)?.rb ?? null;
    const earOffsets = this.built.robot.earOffsets;
    const traceCtx = { action: this.action };
    const synthesize = (s,substeps,dt) => {
      if (this.hardware.length) this._stepDomainMechanisms(dt, acousticEvents);
      for (const mech of this.recorders) {
        for (const record of mech.consumeCausalRecords?.() ?? [])
          this.trace.output(record,this.stepCount,this.engine.t,traceCtx);
      }
      while (observed < peripheralEvents.length) {
        const e = peripheralEvents[observed++];
        const id = e.type === 'key_down' ? this.audio.keys.get(e.key)
          : e.type === 'mouse_down' ? (e.button === 'left' ? 'mouse-lmb' : 'mouse-rmb') : null;
        if (id) this.trace.output({sourceId:id,targetId:'computer',channel:e.type,detail:e},this.stepCount,this.engine.t,traceCtx);
      }
      this.audio.contacts(this.engine.contacts,dt);
      if (this.nativeRobot) {
        this.audio.nativeContacts(this.nativeContacts,dt);
        this.nativeContacts.clear();
      }
      while (consumed<acousticEvents.length) this.audio.event(acousticEvents[consumed++],dt);
      // Couple live actuator torque/velocity into StructuralVibrationEngine (once at step start & end to preserve high RL throughput)
      if (s === 0) {
        this.audio.stepActuators(this._sampleLiveActuatorStates(activeDrive, dt), dt);
      } else if (s === substeps - 1) {
        const dtRem = dt * (substeps - 1);
        this.audio.stepActuators(this._sampleLiveActuatorStates(activeDrive, dtRem), dtRem);
      }
      const end=Math.round(samples*(s+1)/substeps);
      if (wantAudio && end>cursor) {
        let ears = null;
        if (headRb) {
          const p = headRb.translation(), q = headRb.rotation();
          const pv = [p.x, p.y, p.z], qv = [q.x, q.y, q.z, q.w];
          ears = {
            leftEar: add3(pv, rotq(qv, earOffsets.left)),
            rightEar: add3(pv, rotq(qv, earOffsets.right)),
          };
        }
        if (this.mechanisms.piano) {
          this.mechanisms.piano._ensureAudioRegistered(this.audio.engine);
        }
        const out = this.audio.renderBlock(end-cursor, ears);
        this.audioBlock.set(out.left,cursor);
        this.audioBlock.set(out.right,samples+cursor);
      }
      cursor=end;
    };
    const peripheralEvents = [];
    const acousticEvents = [];
    let mouseState = null;
    let lastFrame = null;

    if (this.humanOperator) {
      const dtPhys = 1 / this.engine.hz;
      const substeps = req.substeps ?? Math.max(1, Math.round(this.engine.hz / this.config.controlHz));
      for (let s = 0; s < substeps; s++) {
        if (this.policies) this.policies.tick();
        this._applyMouseRealism(dtPhys);
        this.engine.step();
        for (const live of this.liveBodies.values()) live.sample();
        if ((s + 1) % 3 === 0 || s === substeps - 1) {
          lastFrame = this.engine.frame(this.engine.tmpFrame);
          mouseState = this._processContactsAndPeripherals(lastFrame, peripheralEvents, acousticEvents, dtPhys * 3);
        }
        synthesize(s,substeps,dtPhys);
      }
    } else if (this.realG1) {
      // REAL 44-body standing Unitree G1-Dex3: 500 Hz physics with live walk.onnx BalanceStand + arm_sdk + handcmd!
      const dtPhys = 1 / this.engine.hz;
      const substeps = req.substeps ?? Math.max(10, Math.round(this.engine.hz / this.config.controlHz));
      const side = req.ik_side || 'right';
      const targetPos = req.ik_target || null;

      if (!targetPos && Array.isArray(req.action)) {
        const joints = this.built.robot.actuatedJoints;
        const mode = req.action_mode || 'joint_delta';
        const scale = req.delta_scale ?? 0.08;
        for (let i = 0; i < Math.min(joints.length, req.action.length); i++) {
          const j = joints[i];
          const [lo, hi] = j.limits;
          const prev = this.realG1.reach.cmdQ[j.name] ?? j.q0;
          const next = mode === 'joint_position'
            ? lo + (Math.max(-1, Math.min(1, req.action[i])) + 1) * 0.5 * (hi - lo)
            : Math.max(lo, Math.min(hi, prev + req.action[i] * scale));
          this.realG1.reach.cmdQ[j.name] = next;
        }
      }

      const controlInterval = 10; // 50 Hz arm_sdk ticks
      for (let s = 0; s < substeps; s++) {
        if (s % controlInterval === 0) {
          const f = this.engine.frame(this.engine.tmpFrame);
          if (targetPos && !this.hasComputer) {
            this.qTargets = this._computeIkTargets(f, {targetPos,side,useWaist:false,
              maxStepRad:Math.min(.045,req.ik_max_step ?? .045),damping:.16});
            this.built.robot.actuatedJoints.forEach((j,i) => {
              this.realG1.reach.cmdQ[j.name] = this.qTargets[i];
            });
          }
          const cmds = this.realG1.reach.buildReachCommands(this.engine, f, {
            targetPos:this.hasComputer ? targetPos : null,
            side,
            maxStepRad: req.ik_max_step ?? 0.14,
          });
          for (const c of cmds) this.engine.apply(c);
        }
        this.policies.tick();
        this._applyMouseRealism(dtPhys);
        this.engine.step();
        for (const live of this.liveBodies.values()) live.sample();
        if ((s + 1) % 6 === 0 || s === substeps - 1) {
          lastFrame = this.engine.frame(this.engine.tmpFrame);
          mouseState = this._processContactsAndPeripherals(lastFrame, peripheralEvents, acousticEvents, dtPhys * 6);
        }
        synthesize(s,substeps,dtPhys);
      }
      this.qTargets = this.built.robot.actuatedJoints.map(j => this.realG1.reach.cmdQ[j.name] ?? j.q0);
    } else if (this.nativeRobot) {
      const dtPhys = 1 / this.engine.hz;
      const substeps = req.substeps ?? Math.max(1, Math.round(this.engine.hz / this.config.controlHz));
      if (req.wrist_delta != null) {
        const {model, state} = this.nativeRobot.robot;
        const wrist = model.joints[model.chain - 1];
        const value = Math.max(wrist.lo, Math.min(wrist.hi, state.target[wrist.index] + req.wrist_delta));
        this.engine.apply({verb:'actuator',robot:'r0',name:wrist.name,value});
      }
      if (req.grip != null) this.engine.apply({verb:'grip',robot:'r0',close:req.grip});
      if (req.ik_target) {
        try {
          this.engine.apply({ verb: 'ik', robot: 'r0', target: req.ik_target, axis:req.tool_axis ? "z" : null, along:req.tool_axis, tolerance: 0.03, over: substeps * dtPhys });
        } catch (err) {
          if (!String(err).includes("out of its reach")) throw err;
        }
      } else if (Array.isArray(req.action)) {
        const joints = this.built.robot.actuatedJoints;
        const mode = req.action_mode || 'joint_delta';
        const scale = req.delta_scale ?? 0.08;
        const targets = {};
        for (let i = 0; i < Math.min(joints.length, req.action.length); i++) {
          const j = joints[i];
          const [lo, hi] = j.limits;
          const prev = this.nativeRobot.robot.state.target[i] ?? j.q0;
          const next = mode === 'joint_position'
            ? lo + (Math.max(-1, Math.min(1, req.action[i])) + 1) * 0.5 * (hi - lo)
            : Math.max(lo, Math.min(hi, prev + req.action[i] * scale));
          this.nativeRobot.targets[j.name] = next;
          targets[j.name] = next;
        }
        this.engine.apply({ verb: 'ctrl', robot: 'r0', targets });
      }
      for (let s = 0; s < substeps; s++) {
        if (this.policies) this.policies.tick();
        this._applyMouseRealism(dtPhys);
        this.engine.step();
        for (const live of this.liveBodies.values()) live.sample();
        if ((s + 1) % 3 === 0 || s === substeps - 1) {
          lastFrame = this.engine.frame(this.engine.tmpFrame);
          mouseState = this._processContactsAndPeripherals(lastFrame, peripheralEvents, acousticEvents, dtPhys * 3);
        }
        synthesize(s,substeps,dtPhys);
      }
      this.qTargets = Array.from(this.nativeRobot.robot.state.q);
    } else {
      let desiredTargets = [...this.qTargets];

      if (req.ik_target) {
        const frameBefore = this.engine.frame(this.engine.tmpFrame);
        desiredTargets = this._computeIkTargets(frameBefore, {
          targetPos: req.ik_target,
          side: req.ik_side || 'right',
          maxStepRad: req.ik_max_step ?? 0.14,
          useWaist: req.ik_use_waist !== false,
        });
      } else if (Array.isArray(req.action)) {
        const joints = this.built.robot.actuatedJoints;
        const mode = req.action_mode || 'joint_delta';
        if (mode === 'joint_position') {
          for (let i = 0; i < Math.min(joints.length, req.action.length); i++) {
            const [lo, hi] = joints[i].limits;
            const u = Math.max(-1, Math.min(1, req.action[i]));
            desiredTargets[i] = lo + (u + 1) * 0.5 * (hi - lo);
          }
        } else {
          const scale = req.delta_scale ?? 0.08;
          for (let i = 0; i < Math.min(joints.length, req.action.length); i++) {
            const [lo, hi] = joints[i].limits;
            desiredTargets[i] = Math.max(lo, Math.min(hi, desiredTargets[i] + req.action[i] * scale));
          }
        }
      }

      // Apply realistic actuator command delay (1–2 control steps of bus latency!)
      this.actionQueue.push(desiredTargets);
      const delay = Math.max(0, this.config.actionDelaySteps | 0);
      const activeTargets = this.actionQueue.length > delay ? this.actionQueue.shift() : this.qTargets;
      this.qTargets = activeTargets;
      this._applyMotorTargets(this.qTargets);

      const substeps = req.substeps ?? Math.max(1, Math.round(this.config.hz / this.config.controlHz));
      const dtPhys = 1 / this.config.hz;

      for (let s = 0; s < substeps; s++) {
        if (this.policies) this.policies.tick();
        this._applyMouseRealism(dtPhys);
        this.engine.step();
        for (const live of this.liveBodies.values()) live.sample();
        if ((s + 1) % 3 === 0 || s === substeps - 1) {
          lastFrame = this.engine.frame(this.engine.tmpFrame);
          mouseState = this._processContactsAndPeripherals(lastFrame, peripheralEvents, acousticEvents, dtPhys * 3);
        }
        synthesize(s,substeps,dtPhys);
      }
    }

    this.stepCount += 1;
    this._lastVibration = this.audio.endEffectorPerturbation('robot-forearm');
    const frameAfter = lastFrame ?? this.engine.frame(this.engine.tmpFrame);
    const dtControl = 1 / Math.max(1, this.config.controlHz);
    if (!this.hardware.length) this.mechanisms.step({}, dtControl, false);
    if (this.organicRuntime) {
      this._stepOrganicRuntime(frameAfter, dtControl, acousticEvents, req.external_sound ?? null, wantAudio, samples);
    }
    for (const live of this.liveBodies.values()) {
      if (live.elapsed) { // user-controlled operator
        live.measure(frameAfter);
        live.solve(null, null);
      }
      live.dirty = true;
    }
    this._auditDynamicBodies(frameAfter, dtControl);
    await this._syncDynamicVisualsToWebgl();

    const renderCameras = req.render_cameras ?? (req.skip_render ? [] : [this.config.cameraName]);
    return this._buildStepResponse({
      frame: frameAfter,
      peripheralEvents,
      acousticEvents,
      mouseState,
      renderCameras,
      includeDepth: req.include_depth ?? this.config.withDepth,
      isStep: true,
    });
  }

  getPaperRgb(req = {}) {
    const exam = this.mechanisms?.exam ?? this.mechanisms?.painting;
    if (!exam) {
      return { ok: true, available: false, width: 0, height: 0, rgb_b64: null };
    }
    const pageIndex = req.page_index ?? exam.activePage ?? 0;
    const rgb = exam.renderPageRgb(pageIndex);
    const width = exam.writingEngine.resX;
    const height = exam.writingEngine.resY;
    const rgb_b64 = Buffer.from(rgb.buffer, rgb.byteOffset, rgb.byteLength).toString('base64');
    return { ok: true, available: true, width, height, page_index: pageIndex, rgb_b64 };
  }

  getKeyPositions() {
    const out = {};
    for (const k of this.built.keys) {
      out[k.name] = {
        center: k.topCenter,
        dust_level: k.dustLevel,
        stiffness: k.stiffness,
        friction: k.friction,
      };
    }
    const frame = this.engine.frame();
    const mp = bodyPose(this.engine.layout, frame, 'mouse');
    const lmb = bodyPose(this.engine.layout, frame, 'mouse-lmb');
    return {
      ok: true,
      keys: out,
      mouse: mp ? { center: mp.p, lmb: lmb ? [lmb.p[0], lmb.p[1], lmb.p[2] + 0.003] : [mp.p[0] - 0.014, mp.p[1] + 0.024, mp.p[2] + 0.018] } : null,
      desk_top_z: DESK.topZ,
    };
  }

  async renderExtra(req) {
    if (req.screen_rgb_b64 && req.screen_w && req.screen_h) {
      const buf = Buffer.from(req.screen_rgb_b64, 'base64');
      this.screenRgb = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      this.screenRgbB64 = req.screen_rgb_b64;
      this.screenW = req.screen_w;
      this.screenH = req.screen_h;
      this.screenDirtyWebgl = true;
    }
    const frame = this.engine.frame();
    const name = req.camera_name || 'desk_overview';
    const { render, depthB64 } = await this._renderCamera(frame, {
      name,
      width: req.width || 640,
      height: req.height || 480,
      wantDepth: !!req.with_depth,
      opticsNoise: req.optics_noise ?? (name === 'head_cam'),
    });
    return {
      ok: true,
      ...render,
      depth_b64: depthB64,
    };
  }

  async close() {
    if (this.webgl) {
      await this.webgl.close();
      this.webgl = null;
    }
  }
}

async function main() {
  // Suppress Rapier WASM deprecation warning on stdout by initializing before RPC loop
  const origWarn = console.warn;
  console.warn = (...args) => process.stderr.write(args.join(' ') + '\n');
  await RAPIER.init();
  console.warn = origWarn;

  const session = new CommandAGISimSession();
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

  // Signal ready
  process.stdout.write(JSON.stringify({ ready: true, engine: 'commandagi-sim-engine' }) + '\n');

  for await (const line of rl) {
    if (!line.trim()) continue;
    let req;
    try {
      req = JSON.parse(line);
    } catch (e) {
      process.stdout.write(JSON.stringify({ ok: false, error: `Invalid JSON: ${e.message}` }) + '\n');
      continue;
    }
    try {
      let res;
      if (req.cmd === 'init') res = await session.init(req);
      else if (req.cmd === 'reset') res = await session.reset(req);
      else if (req.cmd === 'step') res = await session.step(req);
      else if (req.cmd === 'program_human' || req.cmd === 'set_human_task') res = session.controlHuman(req);
      else if (req.cmd === 'get_keys') res = session.getKeyPositions();
      else if (req.cmd === 'get_paper_rgb') res = session.getPaperRgb(req);
      else if (req.cmd === 'render') res = await session.renderExtra(req);
      else if (req.cmd === 'close') {
        await session.close();
        process.stdout.write(JSON.stringify({ ok: true }) + '\n');
        process.exit(0);
      } else {
        res = { ok: false, error: `Unknown cmd: ${req.cmd}` };
      }
      process.stdout.write(JSON.stringify(res) + '\n');
    } catch (err) {
      process.stdout.write(JSON.stringify({ ok: false, error: err?.stack || String(err) }) + '\n');
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(err => {
  process.stderr.write(String(err?.stack || err) + '\n');
  process.exit(1);
});
