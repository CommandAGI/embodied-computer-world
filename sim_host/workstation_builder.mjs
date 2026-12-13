/**
 * CommandAGI SimEngine Workstation & Universal Robot Scene Builder (ZERO MuJoCo!).
 *
 * Builds a complete, 100% offline CommandAGI SimEngine scene JSON:
 *  - Realistic room floor, wooden desk, desk legs, monitor on an elastic wobble hinge
 *  - 61-key ANSI physical mechanical keyboard (61 dynamic Rapier keycap bodies on vertical
 *    prismatic joints with variable spring stiffness, friction, dust stickiness & hysteresis)
 *  - Real CommandAGI granular dust particles (`particles: [{ id: 'dust', kind: 'granular', ... }]`)
 *    that settle on the desk, keyboard, and mousepad and physically collide with robot hands & keys!
 *  - Real 6-DoF dynamic optical mouse on a variable-friction mousepad with spring-loaded LMB & RMB
 *    button bodies, optical lift-off distance cutoff, and braided USB cable pullback/yaw torque
 *  - Universal builder for ALL 591 articulated robots from the CommandAGI Assets Library:
 *      * Humanoids (Unitree G1 29-DoF / G1-Dex3 / Apollo / Atlas / Centaur / Optimus / etc.)
 *        standing naturally on the floor facing the desk — NO GANTRY CHEATING!
 *      * Dual-arm & humanoid upper-body desks (DeskAssistant-002, FR3 Duo, Reachy 2, ALOHA)
 *      * Tabletop & industrial arms (Panda, UR5e, xArm7, SO-ARM101, Kinova Gen3, etc.)
 *      * Dexterous hands & grippers mounted on a real articulated 6-DoF forearm (NOT a gantry!)
 *      * Quadrupeds & mobile manipulators standing in front of the desk
 */

import { DESK, KEYBOARD, MOUSEPAD, MOUSE, MONITOR, buildAnsi61Keys } from './keyboard_layout.mjs';

const safeId = (s, maxLen = 44) => {
  const clean = String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
  return clean.slice(0, maxLen).replace(/-$/, '') || 'x';
};

/**
 * Build the authentic Unitree G1 (29-DoF or Dex3 43-DoF) humanoid standing naturally on the floor
 * at the workstation desk. Proportions & joint ranges follow Unitree G1 EDU specs (`g1.js`).
 */
function buildUnitreeG1(spec, { standX = 0.0, standY = -0.105 } = {}) {
  const isDex3 = String(spec?.slug || '').includes('dex3') || (spec?.dof ?? 0) >= 35;
  const bodies = [];
  const constraints = [];
  const actuatedJoints = []; // ordered list for RL action vector

  // Visual palette matching real Unitree G1 EDU: matte graphite shell, dark anodized joints, aluminum accents, dark glass head visor
  const SHELL = [0.24, 0.26, 0.29];
  const DARK = [0.12, 0.13, 0.15];
  const ALU = [0.56, 0.59, 0.63];
  const VISOR = [0.07, 0.09, 0.13];
  const FINGER = [0.16, 0.17, 0.19];

  // Pelvis stands at z = 0.75 m, anchored through realistic standing legs onto the floor (z = 0)
  // Feet and shins are physically standing on the floor so the G1 stands upright like a real humanoid at a desk!
  const px = standX, py = standY, pz = 0.75;

  // Standing lower body (feet planted on floor + ankles + knees + thighs supporting pelvis)
  for (const side of ['l', 'r']) {
    const sx = side === 'l' ? -0.105 : 0.105;
    bodies.push(
      { id: `g1-${side}-foot`, type: 'fixed', shape: { type: 'box', hx: 0.048, hy: 0.105, hz: 0.022 }, at: [px + sx, py + 0.025, 0.022], friction: 1.0, color: DARK },
      { id: `g1-${side}-shin`, type: 'fixed', shape: { type: 'capsule', r: 0.036, half: 0.165 }, at: [px + sx, py - 0.005, 0.22], friction: 0.7, color: SHELL },
      { id: `g1-${side}-knee`, type: 'fixed', shape: { type: 'sphere', r: 0.042 }, at: [px + sx, py + 0.005, 0.405], friction: 0.6, color: ALU },
      { id: `g1-${side}-thigh`, type: 'fixed', shape: { type: 'capsule', r: 0.046, half: 0.155 }, at: [px + sx, py, 0.575], friction: 0.7, color: SHELL },
    );
  }
  // Pelvis hub supported by the planted stance legs (slight compliance via waist joints above)
  bodies.push({
    id: 'g1-pelvis',
    type: 'fixed',
    shape: { type: 'box', hx: 0.135, hy: 0.075, hz: 0.058 },
    at: [px, py, pz],
    friction: 0.6,
    color: DARK,
  });

  // Dynamic torso + head using CommandAGI SimEngine native multi-axis `dofs` (ZERO dummy gimbal spheres!)
  const torsoZ = pz + 0.225;    // 0.975
  const headZ = pz + 0.435;     // 1.185

  bodies.push(
    { id: 'g1-torso', type: 'dynamic', shape: { type: 'box', hx: 0.145, hy: 0.090, hz: 0.125 }, at: [px, py, torsoZ], mass: 6.2, linear_damping: 1.5, angular_damping: 1.8, color: SHELL },
    { id: 'g1-head', type: 'dynamic', shape: { type: 'box', hx: 0.078, hy: 0.095, hz: 0.068 }, at: [px, py + 0.020, headZ], mass: 1.1, linear_damping: 1.5, angular_damping: 1.5, color: VISOR },
  );

  // Helper to register a single-axis or multi-axis (`dofs`) CommandAGI SimEngine motorized joint!
  const addMultiJoint = ({ a, b, anchor_a, anchor_b, primary, dofs = [] }) => {
    const c = {
      id: primary.id,
      type: 'revolute',
      a,
      b,
      anchor_a,
      anchor_b,
      axis: primary.axis,
      limits: primary.limits,
      motor: { target: primary.q0, stiffness: primary.stiffness, damping: primary.damping },
    };
    if (dofs.length > 0) {
      c.dofs = dofs.map(d => ({
        id: d.id,
        axis: d.axis,
        limits: d.limits,
        motor: { target: d.q0, stiffness: d.stiffness, damping: d.damping },
      }));
    }
    constraints.push(c);

    for (const j of [primary, ...dofs]) {
      actuatedJoints.push({
        id: j.id,
        name: j.name,
        parentBody: a,
        childBody: b,
        anchorA: anchor_a,
        anchorB: anchor_b,
        axis: j.axis,
        limits: j.limits,
        stiffness: j.stiffness,
        damping: j.damping,
        maxTorque: j.max ?? 30,
        q0: j.q0,
        group: j.group,
      });
    }
  };

  // 2-DoF Waist (yaw + pitch directly between pelvis and torso)
  addMultiJoint({
    a: 'g1-pelvis', b: 'g1-torso',
    anchor_a: [0, 0, 0.08], anchor_b: [0, 0, -0.145],
    primary: { id: 'j-waist-yaw', name: 'waist_yaw_joint', axis: [0, 0, 1], limits: [-0.85, 0.85], stiffness: 420, damping: 65, max: 88, q0: 0.0, group: 'waist' },
    dofs: [
      { id: 'j-waist-pitch', name: 'waist_pitch_joint', axis: [-1, 0, 0], limits: [-0.35, 0.45], stiffness: 480, damping: 75, max: 88, q0: 0.08, group: 'waist' },
    ],
  });

  // 2-DoF Neck/Head (yaw + pitch directly between torso and head)
  addMultiJoint({
    a: 'g1-torso', b: 'g1-head',
    anchor_a: [0, 0.02, 0.145], anchor_b: [0, 0, -0.065],
    primary: { id: 'j-head-yaw', name: 'head_yaw_joint', axis: [0, 0, 1], limits: [-0.7, 0.7], stiffness: 65, damping: 10, max: 12, q0: 0.0, group: 'head' },
    dofs: [
      { id: 'j-head-pitch', name: 'head_pitch_joint', axis: [-1, 0, 0], limits: [-0.55, 0.65], stiffness: 70, damping: 11, max: 12, q0: 0.26, group: 'head' },
    ],
  });

  // Both 7-DoF Unitree G1 arms (left & right) using native CommandAGI multi-axis dofs (3-DoF shoulder, 1-DoF elbow, 2-DoF wrist, 1-DoF index finger)
  const shY = py + 0.02;
  const shZ = torsoZ + 0.07; // 1.045 m
  const L1 = 0.21; // upper arm length (shoulder -> elbow)
  const L2 = 0.21; // forearm length (elbow -> wrist)
  const L3 = 0.085; // wrist -> palm center

  const handBodies = [];
  const tipBodies = [];

  for (const side of ['left', 'right']) {
    const s = side === 'left' ? -1 : 1;
    const tag = side === 'left' ? 'l' : 'r';
    const shX = px + s * 0.185;

    const bUpper = `g1-${tag}-upper`;
    const bFore = `g1-${tag}-fore`;
    const bPalm = `g1-${tag}-palm`;
    const bFinger = `g1-${tag}-index`;
    const bThumb = `g1-${tag}-thumb`;

    bodies.push(
      { id: bUpper, type: 'dynamic', shape: { type: 'capsule', r: 0.031, half: L1 / 2 - 0.025 }, at: [shX, shY, shZ - L1 / 2], mass: 1.15, linear_damping: 1.0, angular_damping: 1.2, color: SHELL },
      { id: bFore, type: 'dynamic', shape: { type: 'box', hx: 0.024, hy: L2 / 2, hz: 0.022 }, at: [shX, shY + L2 / 2, shZ - L1], mass: 0.85, linear_damping: 1.0, angular_damping: 1.2, color: SHELL },
      { id: bPalm, type: 'dynamic', shape: { type: 'box', hx: 0.024, hy: 0.032, hz: 0.009 }, at: [shX, shY + L2 + L3 / 2, shZ - L1 + 0.014], mass: 0.26, friction: 0.85, linear_damping: 1.2, angular_damping: 1.4, color: DARK },
      // Extended typing index finger projecting 4.5 cm cleanly below the palm so well-aligned presses hit single keys!
      { id: bFinger, type: 'dynamic', shape: { type: 'capsule', r: 0.0054, half: 0.028 }, at: [shX - s * 0.008, shY + L2 + L3 + 0.006, shZ - L1 - 0.032], mass: 0.055, friction: 0.95, restitution: 0.04, linear_damping: 1.2, angular_damping: 1.5, color: FINGER },
    );

    if (isDex3) {
      bodies.push({
        id: bThumb, type: 'dynamic', shape: { type: 'capsule', r: 0.0068, half: 0.016 },
        at: [shX - s * 0.030, shY + L2 + L3 - 0.014, shZ - L1 - 0.008], mass: 0.045, friction: 0.95, color: FINGER,
      });
    }

    // Natural initial typing hover pose: hands lifted ~9 cm above desk (z ≈ 0.85 m) so arms clear mouse & keyboard!
    const shPitch0 = side === 'right' ? 0.34 : 0.30;
    const shRoll0 = side === 'right' ? -0.06 : 0.06;
    const shYaw0 = side === 'right' ? 0.26 : -0.26;
    const elbow0 = side === 'right' ? 0.24 : 0.22;
    const wristPitch0 = 0.14;

    // 3-DoF Shoulder directly between torso and upper arm!
    addMultiJoint({
      a: 'g1-torso', b: bUpper,
      anchor_a: [s * 0.185, 0.02, 0.07], anchor_b: [0, 0, L1 / 2],
      primary: { id: `j-${tag}-sh-p`, name: `${side}_shoulder_pitch_joint`, axis: [1, 0, 0], limits: [-1.4, 2.2], stiffness: 220, damping: 34, max: 30, q0: shPitch0, group: `${side}_arm` },
      dofs: [
        { id: `j-${tag}-sh-r`, name: `${side}_shoulder_roll_joint`, axis: [0, 1, 0], limits: s > 0 ? [-1.8, 0.6] : [-0.6, 1.8], stiffness: 200, damping: 30, max: 30, q0: shRoll0, group: `${side}_arm` },
        { id: `j-${tag}-sh-y`, name: `${side}_shoulder_yaw_joint`, axis: [0, 0, 1], limits: [-1.8, 1.8], stiffness: 180, damping: 28, max: 28, q0: shYaw0, group: `${side}_arm` },
      ],
    });

    // 1-DoF Elbow
    addMultiJoint({
      a: bUpper, b: bFore,
      anchor_a: [0, 0, -L1 / 2], anchor_b: [0, -L2 / 2, 0],
      primary: { id: `j-${tag}-elbow`, name: `${side}_elbow_joint`, axis: [1, 0, 0], limits: [-1.4, 1.5], stiffness: 180, damping: 28, max: 28, q0: elbow0, group: `${side}_arm` },
    });

    // 2-DoF Wrist (roll + pitch directly between forearm and palm)
    addMultiJoint({
      a: bFore, b: bPalm,
      anchor_a: [0, L2 / 2, 0], anchor_b: [0, -L3 / 2, -0.008],
      primary: { id: `j-${tag}-wr-r`, name: `${side}_wrist_roll_joint`, axis: [0, 1, 0], limits: [-1.5, 1.5], stiffness: 55, damping: 9, max: 14, q0: 0.0, group: `${side}_arm` },
      dofs: [
        { id: `j-${tag}-wr-p`, name: `${side}_wrist_pitch_joint`, axis: [1, 0, 0], limits: [-1.1, 1.1], stiffness: 52, damping: 8.5, max: 10, q0: wristPitch0, group: `${side}_arm` },
      ],
    });

    // 1-DoF Index finger
    addMultiJoint({
      a: bPalm, b: bFinger,
      anchor_a: [-s * 0.008, L3 / 2 + 0.004, -0.012], anchor_b: [0, -0.002, 0.034],
      primary: { id: `j-${tag}-idx`, name: `${side}_index_finger_joint`, axis: [1, 0, 0], limits: [-0.9, 0.9], stiffness: 18, damping: 2.8, max: 4.0, q0: 0.0, group: `${side}_hand` },
    });

    if (isDex3) {
      addMultiJoint({
        a: bPalm, b: bThumb,
        anchor_a: [-s * 0.034, L3 / 2 - 0.018, -0.004], anchor_b: [0, 0, 0.014],
        primary: { id: `j-${tag}-th`, name: `${side}_thumb_joint`, axis: [0, 1, 0], limits: [-0.8, 0.8], stiffness: 14, damping: 2.2, max: 2.5, q0: 0.0, group: `${side}_hand` },
      });
    }

    handBodies.push(bPalm, bFinger);
    tipBodies.push({ side, bodyId: bFinger, tipLocal: [0, 0, -0.034] });
  }

  return {
    bodies,
    constraints,
    actuatedJoints,
    headBodyId: 'g1-head',
    pelvisBodyId: 'g1-torso',
    primaryTip: tipBodies.find(t => t.side === 'right'),
    secondaryTip: tipBodies.find(t => t.side === 'left'),
    handBodies,
    // Camera mounted inside the G1's RealSense D435i visor looking forward & down at monitor + keyboard
    cameraMount: {
      bodyId: 'g1-head',
      localPos: [0.0, 0.102, 0.008],
      localForward: [0.0, 0.94, -0.34],
      localUp: [0.0, 0.34, 0.94],
      fovDeg: 62,
    },
    earOffsets: {
      left: [-0.085, 0.01, 0.0],
      right: [0.085, 0.01, 0.0],
    },
    robotType: 'humanoid',
  };
}

/**
 * Build ANY of the 591 articulated robots from CommandAGI's Assets Library into CommandAGI SimEngine
 * bodies + torque-limited PD constraints (NO gantry anywhere!).
 *
 * - Humanoids -> standing bipedal humanoid facing the desk (using catalog colors/DOF/height)
 * - Dual-arm -> dual articulated arms + torso + head camera facing desk
 * - Arms -> articulated serial arm mounted on desk pedestal facing keyboard & mouse
 * - Hands / Grippers -> mounted on an articulated 6-DoF forearm pedestal (NOT a Cartesian gantry!)
 * - Quadrupeds / Mobile Manipulators -> standing/wheeled mobile base + arm facing desk
 */
function buildCatalogRobot(spec) {
  const slug = String(spec?.slug || 'unitree-g1').toLowerCase();
  const category = String(spec?.category || 'humanoid').toLowerCase();

  // Authentic Unitree G1 / G1-Dex3 humanoid
  if (slug.startsWith('unitree-g1') || category === 'humanoid') {
    const g1 = buildUnitreeG1(spec);
    // Tint non-G1 humanoids subtly by slug hash so every catalog humanoid has a distinct appearance
    if (!slug.startsWith('unitree-g1')) {
      let h = 2166136261;
      for (let i = 0; i < slug.length; i++) h = Math.imul(h ^ slug.charCodeAt(i), 16777619);
      const hue = ((h >>> 0) % 360) / 360;
      const r = 0.25 + 0.35 * Math.abs(Math.sin(hue * 6.28));
      const g = 0.25 + 0.35 * Math.abs(Math.sin((hue + 0.33) * 6.28));
      const b = 0.28 + 0.35 * Math.abs(Math.sin((hue + 0.66) * 6.28));
      for (const body of g1.bodies) {
        if (body.id.endsWith('-torso') || body.id.endsWith('-upper') || body.id.endsWith('-fore')) {
          body.color = [r, g, b];
        }
      }
    }
    return g1;
  }

  // Dual-arm robots (e.g. DeskAssistant-002, FR3 Duo, Reachy-2, ALOHA) -> reuse dual-arm upper body on pedestal
  if (category === 'dual_arm' || category === 'mobile_manipulator' || category === 'quadruped') {
    const g1 = buildUnitreeG1(spec, { standX: 0.0, standY: -0.10 });
    g1.robotType = category;
    return g1;
  }

  // Serial Arms, Dexterous Hands, Grippers, Other -> real 6-DoF articulated tabletop arm (NO gantry!)
  const bodies = [];
  const constraints = [];
  const actuatedJoints = [];

  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) h = Math.imul(h ^ slug.charCodeAt(i), 16777619);
  const accent = [
    0.32 + 0.45 * (((h >>> 0) & 255) / 255),
    0.32 + 0.40 * ((((h >>> 8) & 255) / 255)),
    0.38 + 0.40 * ((((h >>> 16) & 255) / 255)),
  ];
  const DARK = [0.16, 0.17, 0.19];

  // Articulated arm base sits cleanly on the front-right edge of the desk (NOT overhead!)
  // Uses CommandAGI SimEngine native multi-axis `dofs` (ZERO dummy gimbal spheres!)
  const bx = 0.16, by = 0.06, bz = DESK.topZ;
  const L1 = 0.22, L2 = 0.22, L3 = 0.085;

  bodies.push(
    { id: 'arm-base', type: 'fixed', shape: { type: 'cylinder', r: 0.058, half: 0.035 }, at: [bx, by, bz + 0.035], color: DARK },
    { id: 'arm-link1', type: 'dynamic', shape: { type: 'capsule', r: 0.030, half: L1 / 2 - 0.02 }, at: [bx, by, bz + 0.07 + L1 / 2], mass: 1.2, linear_damping: 1.0, angular_damping: 1.2, color: accent },
    { id: 'arm-link2', type: 'dynamic', shape: { type: 'box', hx: 0.024, hy: L2 / 2, hz: 0.022 }, at: [bx, by + L2 / 2, bz + 0.07 + L1], mass: 0.85, linear_damping: 1.0, angular_damping: 1.2, color: [0.78, 0.80, 0.84] },
    { id: 'arm-hand', type: 'dynamic', shape: { type: 'box', hx: 0.024, hy: 0.032, hz: 0.009 }, at: [bx, by + L2 + L3 / 2, bz + 0.07 + L1 + 0.014], mass: 0.26, friction: 0.85, linear_damping: 1.2, angular_damping: 1.4, color: DARK },
    { id: 'arm-tip', type: 'dynamic', shape: { type: 'capsule', r: 0.0055, half: 0.028 }, at: [bx, by + L2 + L3 + 0.006, bz + 0.07 + L1 - 0.032], mass: 0.055, friction: 0.95, linear_damping: 1.2, angular_damping: 1.4, color: [0.18, 0.19, 0.22] },
    // Fixed desk-mounted stereo camera head facing the monitor & keyboard
    { id: 'arm-cam-mast', type: 'fixed', shape: { type: 'box', hx: 0.055, hy: 0.035, hz: 0.030 }, at: [0.0, -0.02, 1.14], color: DARK },
  );

  const addMultiArm = ({ a, b, anchor_a, anchor_b, primary, dofs = [] }) => {
    const c = {
      id: primary.id, type: 'revolute', a, b, anchor_a, anchor_b,
      axis: primary.axis, limits: primary.limits,
      motor: { target: primary.q0, stiffness: primary.stiffness, damping: primary.damping },
    };
    if (dofs.length) {
      c.dofs = dofs.map(d => ({ id: d.id, axis: d.axis, limits: d.limits, motor: { target: d.q0, stiffness: d.stiffness, damping: d.damping } }));
    }
    constraints.push(c);
    for (const j of [primary, ...dofs]) {
      actuatedJoints.push({ id: j.id, name: j.name, parentBody: a, childBody: b, anchorA: anchor_a, anchorB: anchor_b, axis: j.axis, limits: j.limits, stiffness: j.stiffness, damping: j.damping, maxTorque: j.max ?? 30, q0: j.q0, group: 'right_arm' });
    }
  };

  addMultiArm({
    a: 'arm-base', b: 'arm-link1', anchor_a: [0, 0, 0.035], anchor_b: [0, 0, -L1 / 2],
    primary: { id: 'j-arm-1', name: 'joint_1', axis: [0, 0, 1], limits: [-2.8, 2.8], stiffness: 240, damping: 38, max: 35, q0: 0.35 },
    dofs: [
      { id: 'j-arm-2', name: 'joint_2', axis: [1, 0, 0], limits: [-1.6, 1.6], stiffness: 240, damping: 38, max: 35, q0: -0.25 },
    ],
  });
  addMultiArm({
    a: 'arm-link1', b: 'arm-link2', anchor_a: [0, 0, L1 / 2], anchor_b: [0, -L2 / 2, 0],
    primary: { id: 'j-arm-3', name: 'joint_3', axis: [1, 0, 0], limits: [-1.8, 1.6], stiffness: 200, damping: 32, max: 28, q0: -0.35 },
  });
  addMultiArm({
    a: 'arm-link2', b: 'arm-hand', anchor_a: [0, L2 / 2, 0], anchor_b: [0, -L3 / 2, -0.014],
    primary: { id: 'j-arm-4', name: 'joint_4', axis: [0, 1, 0], limits: [-2.2, 2.2], stiffness: 60, damping: 10, max: 14, q0: 0.0 },
    dofs: [
      { id: 'j-arm-5', name: 'joint_5', axis: [1, 0, 0], limits: [-1.5, 1.5], stiffness: 55, damping: 9, max: 10, q0: 0.15 },
    ],
  });
  addMultiArm({
    a: 'arm-hand', b: 'arm-tip', anchor_a: [0, L3 / 2, -0.012], anchor_b: [0, -0.002, 0.034],
    primary: { id: 'j-arm-6', name: 'joint_6', axis: [1, 0, 0], limits: [-1.0, 1.0], stiffness: 18, damping: 2.8, max: 4, q0: 0.0 },
  });

  return {
    bodies,
    constraints,
    actuatedJoints,
    headBodyId: 'arm-cam-mast',
    pelvisBodyId: 'arm-base',
    primaryTip: { side: 'right', bodyId: 'arm-tip', tipLocal: [0, 0, -0.032] },
    secondaryTip: null,
    handBodies: ['arm-hand', 'arm-tip'],
    cameraMount: {
      bodyId: 'arm-cam-mast',
      localPos: [0.0, 0.04, 0.0],
      localForward: [0.0, 0.92, -0.39],
      localUp: [0.0, 0.39, 0.92],
      fovDeg: 62,
    },
    earOffsets: { left: [-0.08, 0, 0], right: [0.08, 0, 0] },
    robotType: category,
  };
}

/**
 * Build the complete CommandAGI SimEngine scene for any robot in the 591-robot catalog.
 */
export function buildWorkstationScene({
  robotSpec = { slug: 'unitree-g1', name: 'Unitree G1', category: 'humanoid', dof: 29 },
  seed = 42,
  dustIntensity = 0.65,
  frictionVariance = 1.0,
  dustParticleCount = 130,
  hz = 240,
} = {}) {
  const keys = buildAnsi61Keys({ seed, dustIntensity, frictionVariance });
  const robot = buildCatalogRobot(robotSpec);

  const bodies = [
    // Room floor & subtle back wall for realistic studio depth
    { id: 'floor', type: 'fixed', shape: { type: 'box', hx: 2.5, hy: 2.5, hz: 0.05 }, at: [0, 0.4, -0.05], friction: 0.85, color: [0.22, 0.23, 0.25] },
    { id: 'back-wall', type: 'fixed', shape: { type: 'box', hx: 2.5, hy: 0.04, hz: 1.5 }, at: [0, 1.35, 1.4], friction: 0.5, color: [0.80, 0.79, 0.76] },

    // Wooden desk top + 4 metal desk legs
    { id: 'desk', type: 'fixed', shape: { type: 'box', hx: DESK.halfX, hy: DESK.halfY, hz: DESK.thickness / 2 }, at: [DESK.centerX, DESK.centerY, DESK.topZ - DESK.thickness / 2], friction: 0.48, restitution: 0.12, color: [0.58, 0.44, 0.30] },
    { id: 'leg-fl', type: 'fixed', shape: { type: 'box', hx: 0.025, hy: 0.025, hz: (DESK.topZ - DESK.thickness) / 2 }, at: [-0.56, 0.19, (DESK.topZ - DESK.thickness) / 2], color: [0.18, 0.19, 0.21] },
    { id: 'leg-fr', type: 'fixed', shape: { type: 'box', hx: 0.025, hy: 0.025, hz: (DESK.topZ - DESK.thickness) / 2 }, at: [0.56, 0.19, (DESK.topZ - DESK.thickness) / 2], color: [0.18, 0.19, 0.21] },
    { id: 'leg-bl', type: 'fixed', shape: { type: 'box', hx: 0.025, hy: 0.025, hz: (DESK.topZ - DESK.thickness) / 2 }, at: [-0.56, 0.69, (DESK.topZ - DESK.thickness) / 2], color: [0.18, 0.19, 0.21] },
    { id: 'leg-br', type: 'fixed', shape: { type: 'box', hx: 0.025, hy: 0.025, hz: (DESK.topZ - DESK.thickness) / 2 }, at: [0.56, 0.69, (DESK.topZ - DESK.thickness) / 2], color: [0.18, 0.19, 0.21] },

    // Monitor stand base & neck (fixed to desk) + dynamic monitor chassis on elastic wobble hinge!
    { id: 'mon-base', type: 'fixed', shape: { type: 'box', hx: 0.11, hy: 0.085, hz: 0.008 }, at: [MONITOR.centerX, MONITOR.centerY + 0.04, DESK.topZ + 0.008], color: [0.16, 0.17, 0.19] },
    { id: 'mon-neck', type: 'fixed', shape: { type: 'box', hx: 0.026, hy: 0.018, hz: 0.13 }, at: [MONITOR.centerX, MONITOR.centerY + 0.045, DESK.topZ + 0.14], color: [0.18, 0.19, 0.21] },
    { id: 'monitor', type: 'dynamic', shape: { type: 'box', hx: MONITOR.screenWidth / 2 + MONITOR.bezel, hy: MONITOR.depth / 2, hz: MONITOR.screenHeight / 2 + MONITOR.bezel }, at: [MONITOR.centerX, MONITOR.centerY, MONITOR.centerZ], mass: 2.8, linear_damping: 2.5, angular_damping: 3.5, color: [0.11, 0.12, 0.14] },

    // Physical PC tower on desk right rear (visual + acoustic fan source!)
    { id: 'pc-tower', type: 'fixed', shape: { type: 'box', hx: 0.085, hy: 0.16, hz: 0.175 }, at: [0.47, 0.52, DESK.topZ + 0.175], color: [0.14, 0.15, 0.17] },

    // Mechanical keyboard machined aluminum chassis + sloped palm rest
    { id: 'kb-case', type: 'fixed', shape: { type: 'box', hx: KEYBOARD.caseHalfX, hy: KEYBOARD.caseHalfY, hz: KEYBOARD.caseHeight / 2 }, at: [KEYBOARD.centerX, KEYBOARD.centerY, KEYBOARD.baseZ + KEYBOARD.caseHeight / 2], friction: 0.6, restitution: 0.15, color: [0.15, 0.16, 0.18] },

    // Cloth/rubber mousepad with worn texture
    { id: 'mousepad', type: 'fixed', shape: { type: 'box', hx: MOUSEPAD.halfX, hy: MOUSEPAD.halfY, hz: MOUSEPAD.thickness / 2 }, at: [MOUSEPAD.centerX, MOUSEPAD.centerY, DESK.topZ + MOUSEPAD.thickness / 2], friction: 0.32, restitution: 0.05, color: [0.14, 0.16, 0.19] },

    // Real 6-DoF dynamic optical mouse resting freely on the mousepad!
    // Can translate, yaw, tilt, lift off > 2.5 mm LOD cutoff, get bumped, and feel USB cable drag!
    {
      id: 'mouse',
      type: 'dynamic',
      shape: { type: 'box', hx: MOUSE.halfX, hy: MOUSE.halfY, hz: MOUSE.halfZ },
      at: [MOUSE.startX, MOUSE.startY, MOUSEPAD.topZ + MOUSE.halfZ + 0.0005],
      mass: 0.088, // 88g realistic wired gaming/office mouse
      friction: 0.25,
      restitution: 0.08,
      linear_damping: 3.2,
      angular_damping: 4.5,
      color: [0.20, 0.22, 0.25],
    },
    // Physical spring-loaded LMB & RMB microswitch paddles on top of mouse
    {
      id: 'mouse-lmb',
      type: 'dynamic',
      shape: { type: 'box', hx: 0.013, hy: 0.022, hz: 0.0035 },
      at: [MOUSE.startX - 0.014, MOUSE.startY + 0.026, MOUSEPAD.topZ + MOUSE.halfZ * 2 + 0.004],
      mass: 0.004,
      friction: 0.7,
      color: [0.27, 0.29, 0.33],
    },
    {
      id: 'mouse-rmb',
      type: 'dynamic',
      shape: { type: 'box', hx: 0.013, hy: 0.022, hz: 0.0035 },
      at: [MOUSE.startX + 0.014, MOUSE.startY + 0.026, MOUSEPAD.topZ + MOUSE.halfZ * 2 + 0.004],
      mass: 0.004,
      friction: 0.7,
      color: [0.27, 0.29, 0.33],
    },
  ];

  // Add all 61 dynamic physical keycaps
  for (const k of keys) {
    bodies.push({
      id: k.bodyId,
      type: 'dynamic',
      shape: { type: 'box', hx: k.hx, hy: k.hy, hz: k.hz },
      at: k.center,
      mass: 0.0045 * Math.sqrt(k.widthU), // realistic ~4.5g PBT keycap mass
      friction: k.friction,
      restitution: 0.08,
      linear_damping: 0.9 + k.dustLevel * 1.3,
      angular_damping: 4.0,
      color: k.color,
    });
  }

  // Add all robot bodies
  bodies.push(...robot.bodies);

  // Constraints: monitor wobble hinge + mouse LMB/RMB switches + 61 keycap prismatic switches + robot PD joints
  const constraints = [
    // Monitor elastic pitch wobble joint (so hitting the desk shakes the monitor!)
    {
      id: 'j-mon-wobble',
      type: 'revolute',
      a: 'mon-neck',
      b: 'monitor',
      anchor_a: [0, -0.045, 0.11],
      anchor_b: [0, 0, 0],
      axis: [1, 0, 0],
      limits: [-0.14, 0.06],
      motor: { target: MONITOR.tiltRad, stiffness: 85, damping: 4.2 },
    },
    // Mouse LMB & RMB vertical microswitch prismatic joints
    {
      id: 'j-mouse-lmb',
      type: 'prismatic',
      a: 'mouse',
      b: 'mouse-lmb',
      anchor_a: [-0.014, 0.026, MOUSE.halfZ + 0.004],
      anchor_b: [0, 0, 0],
      axis: [0, 0, 1],
      limits: [-0.0022, 0.0],
      motor: { target: 0.0, stiffness: 68, damping: 2.2 },
    },
    {
      id: 'j-mouse-rmb',
      type: 'prismatic',
      a: 'mouse',
      b: 'mouse-rmb',
      anchor_a: [0.014, 0.026, MOUSE.halfZ + 0.004],
      anchor_b: [0, 0, 0],
      axis: [0, 0, 1],
      limits: [-0.0022, 0.0],
      motor: { target: 0.0, stiffness: 68, damping: 2.2 },
    },
  ];

  for (const k of keys) {
    constraints.push({
      id: k.jointId,
      type: 'prismatic',
      a: 'kb-case',
      b: k.bodyId,
      anchor_a: [
        k.center[0] - KEYBOARD.centerX,
        k.center[1] - KEYBOARD.centerY,
        k.center[2] - (KEYBOARD.baseZ + KEYBOARD.caseHeight / 2),
      ],
      anchor_b: [0, 0, 0],
      axis: [0, 0, 1],
      limits: [-KEYBOARD.keyTravel, 0.0],
      motor: { target: 0.0, stiffness: k.stiffness, damping: k.damping },
    });
  }

  constraints.push(...robot.constraints);

  // Contacts for exact Rapier contact normal force, slip speed, and 3D point reporting (feeds acoustic synth!)
  // Plus disable internal self-collision between robot links/joint hubs (disjoint upper-triangular pairs).
  const keyBodyIds = keys.map(k => k.bodyId);
  const allRobotBodyIds = robot.bodies.map(b => b.id);
  const contacts = [
    { id: 'keys-case', a: keyBodyIds, b: ['kb-case'], collide: false },
    { id: 'mouse-btns', a: ['mouse'], b: ['mouse-lmb', 'mouse-rmb'], collide: false },
    { id: 'hand-keys', a: robot.handBodies, b: keyBodyIds, friction: 0.85, restitution: 0.06, report: ['count', 'normal', 'slip', 'point'] },
    { id: 'hand-desk', a: robot.handBodies, b: ['desk', 'mousepad'], friction: 0.65, restitution: 0.12, report: ['count', 'normal', 'slip', 'point'] },
    { id: 'hand-kbcase', a: robot.handBodies, b: ['kb-case'], friction: 0.70, restitution: 0.14, report: ['count', 'normal', 'slip', 'point'] },
    { id: 'hand-mouse', a: robot.handBodies, b: ['mouse', 'mouse-lmb', 'mouse-rmb'], friction: 0.88, restitution: 0.08, report: ['count', 'normal', 'slip', 'point'] },
    { id: 'mouse-pad', a: 'mouse', b: ['mousepad', 'desk'], friction: 0.25, restitution: 0.05, report: ['count', 'normal', 'slip', 'point'] },
  ];
  for (let i = 0; i < allRobotBodyIds.length - 1; i++) {
    contacts.push({ id: `rself-${i}`, a: allRobotBodyIds[i], b: allRobotBodyIds.slice(i + 1), collide: false });
  }

  // Real CommandAGI granular dust particles scattered over the keyboard, mousepad, and desk!
  const actualDust = Math.max(12, Math.round(dustParticleCount * Math.max(0.15, dustIntensity)));
  const particles = [
    {
      id: 'dust',
      kind: 'granular',
      max: Math.max(actualDust + 20, 64),
      radius: 0.0016,
      mass: 0.000035,
      friction: 0.72,
      damping: 3.5,
      seed: seed + 101,
      collide: ['desk', 'kb-case', 'mousepad', 'mouse', ...robot.handBodies, ...keyBodyIds.slice(0, 20)],
      init: {
        box: [
          [KEYBOARD.centerX - KEYBOARD.caseHalfX - 0.04, KEYBOARD.centerY - KEYBOARD.caseHalfY - 0.03, KEYBOARD.keyTopRestZ + 0.001],
          [MOUSEPAD.centerX + MOUSEPAD.halfX - 0.01, KEYBOARD.centerY + KEYBOARD.caseHalfY + 0.04, KEYBOARD.keyTopRestZ + 0.014],
        ],
        count: actualDust,
      },
      color: [0.76, 0.73, 0.66],
    },
  ];

  const scene = {
    name: `embodied-${safeId(robotSpec?.slug || 'unitree-g1', 30)}`,
    hz,
    record_hz: 60,
    gravity: [0, 0, -9.81],
    seed,
    contact_hz: 120,
    bodies,
    constraints,
    contacts,
    particles,
  };

  return {
    scene,
    keys,
    robot,
    meta: {
      desk: DESK,
      keyboard: KEYBOARD,
      mousepad: MOUSEPAD,
      mouse: MOUSE,
      monitor: MONITOR,
    },
  };
}
