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

import fs from 'node:fs';
import readline from 'node:readline';
import RAPIER from '@dimforge/rapier3d-compat';
import { SimEngine } from '../core/packages/runtime/adapters/sim-engine.js';
import { bodyPose } from '../core/packages/domain/world/sim.js';
import { buildWorkstationScene } from './workstation_builder.mjs';
import { renderWorkstationView, bindRealMeshBundle } from './workstation_renderer.mjs';
import { DESK, KEYBOARD, MOUSEPAD, MOUSE, mousepadFrictionAt, mulberry32 } from './keyboard_layout.mjs';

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

class CommandAGISimSession {
  constructor() {
    this.engine = null;
    this.built = null;
    this.boundCad = null;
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
    this.screenW = 0;
    this.screenH = 0;
  }

  init(cfg) {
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
      hz: cfg.hz ?? 240,
      controlHz: cfg.control_hz ?? 20,
      renderWidth: cfg.render_width ?? 320,
      renderHeight: cfg.render_height ?? 240,
      cameraName: cfg.camera_name ?? 'head_cam',
      withDepth: cfg.with_depth ?? true,
      meshBundlePath: cfg.mesh_bundle_path ?? null,
    };
    this.meshBundle = null;
    if (this.config.meshBundlePath && fs.existsSync(this.config.meshBundlePath)) {
      this.meshBundle = JSON.parse(fs.readFileSync(this.config.meshBundlePath, 'utf-8'));
    }
    return this.reset({ seed: this.config.seed });
  }

  reset({ seed } = {}) {
    if (seed !== undefined && seed !== null) {
      this.config.seed = seed;
    }
    this.rng = mulberry32(this.config.seed);
    this.built = buildWorkstationScene({
      robotSpec: this.config.robotSpec,
      seed: this.config.seed,
      dustIntensity: this.config.dustIntensity,
      frictionVariance: this.config.frictionVariance,
      dustParticleCount: this.config.dustParticleCount,
      hz: this.config.hz,
    });
    this.engine = new SimEngine(this.built.scene, { rapier: RAPIER });
    this.cache = new Map();
    const restFrame = this.engine.frame();
    this.boundCad = this.meshBundle
      ? bindRealMeshBundle({ meshBundle: this.meshBundle, robot: this.built.robot, engine: this.engine, restFrame })
      : null;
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

    // Initialize joint targets to robot's natural standing/ready pose and settle 24 substeps (0.1 s)
    const joints = this.built.robot.actuatedJoints;
    this.qTargets = joints.map(j => j.q0);
    this._applyMotorTargets(this.qTargets);
    for (let i = 0; i < 24; i++) {
      this._applyMouseRealism(1 / this.config.hz);
      this.engine.step();
    }

    const frame = this.engine.frame();
    const mp = bodyPose(this.engine.layout, frame, 'mouse');
    this.prevMouseXY = mp ? [mp.p[0], mp.p[1]] : [MOUSE.startX, MOUSE.startY];

    return this._buildStepResponse({
      frame,
      peripheralEvents: [],
      acousticEvents: [],
      renderCameras: [this.config.cameraName],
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
    const joints = this.built.robot.actuatedJoints;
    const qpos = new Array(joints.length);
    const qvel = new Array(joints.length);
    for (let i = 0; i < joints.length; i++) {
      const j = joints[i];
      const v = this.engine.jointValues.get(j.id);
      if (v) {
        qpos[i] = this.engine.jointState(v).th;
        const wa = v.A.rb.angvel();
        const wb = v.B.rb.angvel();
        const qa = v.A.rb.rotation();
        const u = rotq([qa.x, qa.y, qa.z, qa.w], j.axis);
        qvel[i] = (wb.x - wa.x) * u[0] + (wb.y - wa.y) * u[1] + (wb.z - wa.z) * u[2];
      } else {
        qpos[i] = j.q0;
        qvel[i] = 0;
      }
    }
    return { qpos, qvel };
  }

  /**
   * Compute live 3D fingertip position in world metres for `right` or `left` hand.
   */
  _tipWorldPos(frame, side = 'right') {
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
      let dq = dot3(J[k], y) * weight;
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
    const mouseEntry = this.engine.bodies.get('mouse');
    if (!mouseEntry) return;
    const rb = mouseEntry.rb;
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
        const dragMag = mu * normalForce * this.config.frictionVariance;
        const fx = -(vel.x / speed) * dragMag;
        const fy = -(vel.y / speed) * dragMag;
        rb.addForce({ x: fx, y: fy, z: 0 }, true);
      }
    }

    // 2. Physical braided USB mouse cable nonlinear pullback & yaw restoring torque
    const anchor = MOUSE.cableAnchor;
    const dx = anchor[0] - pos.x;
    const dy = anchor[1] - pos.y;
    const cableLen = Math.hypot(dx, dy);
    const slackLen = 0.285;
    if (cableLen > slackLen) {
      const stretch = cableLen - slackLen;
      const pull = Math.min(2.2, 6.5 * stretch + 18.0 * stretch * stretch);
      rb.addForce({ x: (dx / cableLen) * pull, y: (dy / cableLen) * pull, z: 0 }, true);
    }
    // Slight braided cable torsional stiffness tries to align mouse nose toward anchor
    const yaw = Math.atan2(2 * (rot.w * rot.z + rot.x * rot.y), 1 - 2 * (rot.y * rot.y + rot.z * rot.z));
    const cableTorqueZ = -0.012 * yaw - 0.004 * angvel.z;
    rb.addTorque({ x: 0, y: 0, z: cableTorqueZ }, true);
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
    // 1. Keycap physical press / bottom-out / release + dusty stem rub
    for (const k of this.built.keys) {
      const pose = bodyPose(this.engine.layout, frame, k.bodyId);
      if (!pose) continue;
      const depression = Math.max(0, k.center[2] - pose.p[2]); // metres
      const wasDown = this.pressedKeys.has(k.name);
      const wasBottom = this.keyBottomed.has(k.name);

      if (!wasDown && depression >= k.actuateM) {
        this.pressedKeys.add(k.name);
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

    // 2. Dynamic 6-DoF optical mouse tracking with 2.5 mm LOD cutoff + tilt cutoff + LMB/RMB switches
    const mp = bodyPose(this.engine.layout, frame, 'mouse');
    let mouseState = { x: MOUSE.startX, y: MOUSE.startY, yaw: 0, lift_mm: 0, tracking: true, local_friction: 0.25 };
    if (mp) {
      const liftM = Math.max(0, (mp.p[2] - MOUSE.halfZ) - MOUSEPAD.topZ);
      const upVec = rotq(mp.q, [0, 0, 1]);
      const tiltCos = upVec[2];
      const tracking = (liftM <= MOUSE.lodMaxM) && (tiltCos > 0.978); // < ~12 deg tilt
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
        const restZ = mp.p[2] + MOUSE.halfZ + 0.004;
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
        const restZ = mp.p[2] + MOUSE.halfZ + 0.004;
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
        }
      }
    }

    return mouseState;
  }

  /**
   * Compute noisy pelvis IMU + noisy quantized joint encoders (matching CommandAGI `g1.js` sensing model).
   */
  _readSensedRobotState(frame) {
    const { qpos, qvel } = this._readJointState();
    const g = () => (this.rng() + this.rng() + this.rng() - 1.5) * 1.15;

    let sensedQpos = qpos;
    let sensedQvel = qvel;
    if (this.config.sensorNoise) {
      sensedQpos = qpos.map(q => Math.round((q + g() * 0.0018) / 0.0005) * 0.0005);
      sensedQvel = qvel.map(v => v + g() * 0.015);
    }

    const torsoEntry = this.engine.bodies.get(this.built.robot.pelvisBodyId);
    let gyro = [0, 0, 0], accel = [0, 0, 9.81], quat = [0, 0, 0, 1];
    if (torsoEntry) {
      const av = torsoEntry.rb.angvel();
      const q = torsoEntry.rb.rotation();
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

  _buildStepResponse({ frame, peripheralEvents, acousticEvents, mouseState, renderCameras, includeDepth }) {
    const sensed = this._readSensedRobotState(frame);
    const eeRight = this._tipWorldPos(frame, 'right');
    const eeLeft = this.built.robot.secondaryTip ? this._tipWorldPos(frame, 'left') : eeRight;

    const renders = {};
    let depthB64 = null;
    for (const cam of renderCameras) {
      const w = cam.width ?? this.config.renderWidth;
      const h = cam.height ?? this.config.renderHeight;
      const name = typeof cam === 'string' ? cam : cam.name;
      const wantDepth = includeDepth && name === 'head_cam';
      const out = renderWorkstationView({
        engine: this.engine,
        frame,
        robot: this.built.robot,
        keys: this.built.keys,
        cache: this.cache,
        boundCad: this.boundCad,
        cameraName: name,
        width: w,
        height: h,
        screenRgb: this.screenRgb,
        screenW: this.screenW,
        screenH: this.screenH,
        pressedSet: this.pressedKeys,
        withDepth: wantDepth,
        opticsNoise: this.config.opticsNoise,
        stepSeed: this.stepCount + this.config.seed,
        glareStrength: this.config.glareStrength,
        smudgeStrength: this.config.smudgeStrength,
      });
      renders[name] = {
        width: out.width,
        height: out.height,
        rgb_b64: Buffer.from(out.rgb.buffer, out.rgb.byteOffset, out.rgb.byteLength).toString('base64'),
      };
      if (out.depth) {
        depthB64 = Buffer.from(out.depth.buffer, out.depth.byteOffset, out.depth.byteLength).toString('base64');
      }
    }

    // Dust statistics
    const pset = this.engine.particles?.[0]?.set;
    const meanKeyDust = this.built.keys.reduce((a, k) => a + k.dustLevel, 0) / this.built.keys.length;

    return {
      ok: true,
      step: this.stepCount,
      sim_time: this.engine.t,
      n_joints: this.built.robot.actuatedJoints.length,
      joint_names: this.built.robot.actuatedJoints.map(j => j.name),
      joint_limits: this.built.robot.actuatedJoints.map(j => j.limits),
      robot_type: this.built.robot.robotType,
      ...sensed,
      ee_pos: eeRight,
      ee_left_pos: eeLeft,
      pressed_keys: [...this.pressedKeys],
      mouse_state: mouseState || { x: MOUSE.startX, y: MOUSE.startY, yaw: 0, lift_mm: 0, tracking: true, local_friction: 0.25 },
      peripheral_events: peripheralEvents,
      acoustic_events: acousticEvents,
      dust_stats: {
        particle_count: pset?.count ?? 0,
        mean_key_dust: Number(meanKeyDust.toFixed(4)),
      },
      renders,
      depth_b64: depthB64,
    };
  }

  step(req) {
    // Update live OS framebuffer if provided
    if (req.screen_rgb_b64 && req.screen_w && req.screen_h) {
      const buf = Buffer.from(req.screen_rgb_b64, 'base64');
      this.screenRgb = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      this.screenW = req.screen_w;
      this.screenH = req.screen_h;
    }

    const frameBefore = this.engine.frame();
    let desiredTargets = [...this.qTargets];

    if (req.ik_target) {
      // Closed-loop DLS Jacobian IK inside the simulator for natural humanoid arm/waist reaching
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
    const peripheralEvents = [];
    const acousticEvents = [];
    let mouseState = null;

    for (let s = 0; s < substeps; s++) {
      this._applyMouseRealism(dtPhys);
      this.engine.step();
      // Sample contacts & peripherals every 3 substeps (80 Hz) for crisp click timing
      if ((s + 1) % 3 === 0 || s === substeps - 1) {
        const f = this.engine.frame();
        mouseState = this._processContactsAndPeripherals(f, peripheralEvents, acousticEvents, dtPhys * 3);
      }
    }

    this.stepCount += 1;
    const frameAfter = this.engine.frame();
    const renderCameras = req.render_cameras ?? (req.skip_render ? [] : [this.config.cameraName]);
    return this._buildStepResponse({
      frame: frameAfter,
      peripheralEvents,
      acousticEvents,
      mouseState,
      renderCameras,
      includeDepth: req.include_depth ?? this.config.withDepth,
    });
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
      mouse: mp ? { center: mp.p, lmb: lmb ? [lmb.p[0], lmb.p[1], lmb.p[2] + 0.0035] : [mp.p[0] - 0.014, mp.p[1] + 0.026, mp.p[2] + 0.02] } : null,
      desk_top_z: DESK.topZ,
    };
  }

  renderExtra(req) {
    if (req.screen_rgb_b64 && req.screen_w && req.screen_h) {
      const buf = Buffer.from(req.screen_rgb_b64, 'base64');
      this.screenRgb = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      this.screenW = req.screen_w;
      this.screenH = req.screen_h;
    }
    const frame = this.engine.frame();
    const out = renderWorkstationView({
      engine: this.engine,
      frame,
      robot: this.built.robot,
      keys: this.built.keys,
      cache: this.cache,
      boundCad: this.boundCad,
      cameraName: req.camera_name || 'desk_overview',
      width: req.width || 640,
      height: req.height || 480,
      screenRgb: this.screenRgb,
      screenW: this.screenW,
      screenH: this.screenH,
      pressedSet: this.pressedKeys,
      withDepth: !!req.with_depth,
      opticsNoise: req.optics_noise ?? (req.camera_name === 'head_cam'),
      stepSeed: this.stepCount + this.config.seed,
      glareStrength: this.config.glareStrength,
      smudgeStrength: this.config.smudgeStrength,
    });
    return {
      ok: true,
      width: out.width,
      height: out.height,
      rgb_b64: Buffer.from(out.rgb.buffer, out.rgb.byteOffset, out.rgb.byteLength).toString('base64'),
      depth_b64: out.depth ? Buffer.from(out.depth.buffer, out.depth.byteOffset, out.depth.byteLength).toString('base64') : null,
    };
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
      if (req.cmd === 'init') res = session.init(req);
      else if (req.cmd === 'reset') res = session.reset(req);
      else if (req.cmd === 'step') res = session.step(req);
      else if (req.cmd === 'get_keys') res = session.getKeyPositions();
      else if (req.cmd === 'render') res = session.renderExtra(req);
      else if (req.cmd === 'close') {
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

main().catch(err => {
  process.stderr.write(String(err?.stack || err) + '\n');
  process.exit(1);
});
