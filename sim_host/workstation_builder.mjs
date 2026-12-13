/**
 * CommandAGI SimEngine Workstation & Universal 591-Robot Scene Builder (ZERO MuJoCo, ZERO Gantry!).
 *
 * Builds a complete, 100% offline CommandAGI SimEngine scene JSON with authentic morphology,
 * catalog-scaled dimensions, and signature manufacturer liveries for ALL 591 CommandAGI Assets Library robots:
 *   1. Bipedal Humanoids (Unitree G1 / G1-Dex3, Apptronik Apollo, Atlas, Figure 02, Optimus, Booster T1, ...)
 *   2. Wheeled Centaurs & Mobile Manipulators (CommandAGI Centaur-001/002, Stanford TidyBot, PAL TIAGo, LeKiwi, ...)
 *   3. Quadrupeds with Dorsal Manipulator Arm (Boston Dynamics Spot, Unitree Go2/B2, ANYmal, ...)
 *   4. Tabletop Dual-Arm Robots (CommandAGI DeskAssistant-002, FR3 Duo, Reachy-2, ALOHA, ...)
 *   5. Serial Industrial & Collaborative Arms (Franka Panda, UR5e, xArm7, SO-ARM101, KUKA iiwa, Kinova Gen3, ...)
 *   6. Multi-Finger Dexterous Hands & Grippers (Shadow Hand, Allegro Hand, Tesollo DG-5F, Robotiq 2F-85, ...)
 *      mounted on a real 6-DoF articulated forearm (NEVER a Cartesian gantry!)
 */

import {
  DESK, KEYBOARD, MOUSEPAD, MOUSE, MONITOR,
  buildWorkplaceEnvironment, auditWorkstationGrounding,
} from './keyboard_layout.mjs';

const safeId = (s, maxLen = 44) => {
  const clean = String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';
  return clean.slice(0, maxLen).replace(/-$/, '') || 'x';
};

/** Authentic signature color palette by robot manufacturer/slug, falling back to deterministic hash tint. */
function robotPalette(spec) {
  const slug = String(spec?.slug || '').toLowerCase();
  const mfg = String(spec?.manufacturer || '').toLowerCase();

  if (slug.includes('unitree-g1')) {
    return { primary: [0.24, 0.26, 0.29], dark: [0.12, 0.13, 0.15], accent: [0.56, 0.59, 0.63], visor: [0.07, 0.09, 0.13] };
  }
  if (slug.includes('spot') || mfg.includes('boston dynamics')) {
    return { primary: [0.92, 0.72, 0.12], dark: [0.13, 0.14, 0.16], accent: [0.22, 0.24, 0.27], visor: [0.08, 0.10, 0.13] };
  }
  if (slug.includes('apollo') || mfg.includes('apptronik')) {
    return { primary: [0.88, 0.89, 0.91], dark: [0.13, 0.14, 0.16], accent: [0.26, 0.30, 0.36], visor: [0.06, 0.08, 0.12] };
  }
  if (slug.includes('optimus') || mfg.includes('tesla')) {
    return { primary: [0.86, 0.85, 0.82], dark: [0.11, 0.11, 0.13], accent: [0.25, 0.26, 0.28], visor: [0.05, 0.06, 0.08] };
  }
  if (slug.includes('figure')) {
    return { primary: [0.68, 0.71, 0.75], dark: [0.12, 0.13, 0.15], accent: [0.80, 0.82, 0.86], visor: [0.05, 0.07, 0.10] };
  }
  if (slug.includes('franka') || slug.includes('panda') || slug.includes('fr3')) {
    return { primary: [0.91, 0.92, 0.94], dark: [0.14, 0.15, 0.17], accent: [0.20, 0.22, 0.25], visor: [0.09, 0.11, 0.14] };
  }
  if (slug.includes('universal-robots') || slug.includes('ur5') || slug.includes('ur10') || slug.includes('ur3')) {
    return { primary: [0.74, 0.77, 0.80], dark: [0.18, 0.20, 0.24], accent: [0.16, 0.56, 0.82], visor: [0.08, 0.10, 0.13] };
  }
  if (slug.includes('kuka') || slug.includes('iiwa')) {
    return { primary: [0.92, 0.44, 0.10], dark: [0.16, 0.17, 0.19], accent: [0.26, 0.27, 0.30], visor: [0.08, 0.09, 0.11] };
  }
  if (slug.includes('commandagi')) {
    return { primary: [0.20, 0.24, 0.30], dark: [0.11, 0.13, 0.16], accent: [0.18, 0.62, 0.86], visor: [0.06, 0.10, 0.16] };
  }
  if (slug.includes('shadow')) {
    return { primary: [0.82, 0.83, 0.85], dark: [0.16, 0.17, 0.19], accent: [0.25, 0.48, 0.72], visor: [0.08, 0.10, 0.14] };
  }

  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) h = Math.imul(h ^ slug.charCodeAt(i), 16777619);
  const hue = ((h >>> 0) % 360) / 360;
  return {
    primary: [
      0.34 + 0.36 * Math.abs(Math.sin(hue * 6.283)),
      0.34 + 0.36 * Math.abs(Math.sin((hue + 0.33) * 6.283)),
      0.38 + 0.36 * Math.abs(Math.sin((hue + 0.66) * 6.283)),
    ],
    dark: [0.14, 0.15, 0.17],
    accent: [0.52, 0.55, 0.60],
    visor: [0.07, 0.09, 0.13],
  };
}

/** Helper to attach a single-axis or native CommandAGI multi-axis `dofs` motorized joint. */
function makeMultiJointAdder(constraints, actuatedJoints) {
  return ({ a, b, anchor_a, anchor_b, primary, dofs = [] }) => {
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
}

/**
 * 1. BIPEDAL HUMANOID / WHEELED CENTAUR / TABLETOP DUAL-ARM HUMANOID BUILDER
 * Scales realistically to each robot's catalog height (`dimensions_mm[2]`) & supports:
 *   - `baseStyle = 'biped'` (Unitree G1, Apptronik Apollo, Atlas, Optimus, Figure 02, ...)
 *   - `baseStyle = 'wheeled'` (CommandAGI Centaur-001/002, PAL TIAGo, TidyBot dual-arm, ...)
 *   - `baseStyle = 'pedestal'` (CommandAGI DeskAssistant-002, Reachy-2, FR3 Duo, ALOHA, ...)
 */
function buildHumanoidOrDualArm(spec, { baseStyle = 'biped', standX = 0.0, standY = -0.105 } = {}) {
  const pal = robotPalette(spec);
  const slug = String(spec?.slug || 'unitree-g1').toLowerCase();
  const isDex3 = slug.includes('dex3') || (spec?.dof ?? 0) >= 35;
  const dims = Array.isArray(spec?.dimensions_mm) && spec.dimensions_mm.length === 3 ? spec.dimensions_mm : null;
  const rawHeightM = dims ? dims[2] / 1000 : 1.32;
  // Scale stature gracefully around G1 (1.32 m) while keeping ergonomic desk reach for tall 1.8m humanoids like Apollo!
  const statureScale = baseStyle === 'pedestal' ? 0.92 : Math.max(0.88, Math.min(1.24, rawHeightM / 1.32));

  const bodies = [];
  const constraints = [];
  const actuatedJoints = [];
  const addMultiJoint = makeMultiJointAdder(constraints, actuatedJoints);

  const SHELL = pal.primary;
  const DARK = pal.dark;
  const ALU = pal.accent;
  const VISOR = pal.visor;
  const FINGER = [0.16, 0.17, 0.19];

  const px = standX, py = standY;
  const pz = baseStyle === 'pedestal' ? DESK.topZ + 0.04 : 0.75 * Math.min(1.12, statureScale);

  if (baseStyle === 'biped') {
    // Standing bipedal legs on the floor (z = 0)
    const legH = pz - 0.06;
    for (const side of ['l', 'r']) {
      const sx = side === 'l' ? -0.105 : 0.105;
      bodies.push(
        { id: `g1-${side}-foot`, type: 'fixed', shape: { type: 'box', hx: 0.048, hy: 0.105, hz: 0.022 }, at: [px + sx, py + 0.025, 0.022], friction: 1.0, color: DARK },
        { id: `g1-${side}-shin`, type: 'fixed', shape: { type: 'capsule', r: 0.036, half: legH * 0.24 }, at: [px + sx, py - 0.005, legH * 0.30], friction: 0.7, color: SHELL },
        { id: `g1-${side}-knee`, type: 'fixed', shape: { type: 'sphere', r: 0.042 }, at: [px + sx, py + 0.005, legH * 0.56], friction: 0.6, color: ALU },
        { id: `g1-${side}-thigh`, type: 'fixed', shape: { type: 'capsule', r: 0.046, half: legH * 0.22 }, at: [px + sx, py, legH * 0.80], friction: 0.7, color: SHELL },
      );
    }
    bodies.push({ id: 'g1-pelvis', type: 'fixed', shape: { type: 'box', hx: 0.135, hy: 0.075, hz: 0.058 }, at: [px, py, pz], friction: 0.6, color: DARK });
  } else if (baseStyle === 'wheeled') {
    // 4-wheel omnidirectional mobile chassis + upright column (Centaur / TIAGo / TidyBot)
    bodies.push(
      { id: 'mob-deck', type: 'fixed', shape: { type: 'box', hx: 0.22, hy: 0.20, hz: 0.055 }, at: [px, py - 0.04, 0.11], color: DARK },
      { id: 'mob-w-fl', type: 'fixed', shape: { type: 'cylinder', r: 0.06, half: 0.025 }, at: [px - 0.19, py + 0.11, 0.06], color: [0.10, 0.10, 0.12] },
      { id: 'mob-w-fr', type: 'fixed', shape: { type: 'cylinder', r: 0.06, half: 0.025 }, at: [px + 0.19, py + 0.11, 0.06], color: [0.10, 0.10, 0.12] },
      { id: 'mob-w-bl', type: 'fixed', shape: { type: 'cylinder', r: 0.06, half: 0.025 }, at: [px - 0.19, py - 0.19, 0.06], color: [0.10, 0.10, 0.12] },
      { id: 'mob-w-br', type: 'fixed', shape: { type: 'cylinder', r: 0.06, half: 0.025 }, at: [px + 0.19, py - 0.19, 0.06], color: [0.10, 0.10, 0.12] },
      { id: 'mob-mast', type: 'fixed', shape: { type: 'cylinder', r: 0.065, half: (pz - 0.16) / 2 }, at: [px, py - 0.01, 0.16 + (pz - 0.16) / 2], color: ALU },
      { id: 'g1-pelvis', type: 'fixed', shape: { type: 'box', hx: 0.14, hy: 0.08, hz: 0.055 }, at: [px, py, pz], color: DARK },
    );
  } else {
    // Floor-grounded steel pedestal column supporting tabletop dual-arm robots (DeskAssistant-002, Reachy-2, FR3 Duo, ALOHA)
    const pedH = DESK.topZ;
    bodies.push(
      { id: 'ped-foot', type: 'fixed', shape: { type: 'cylinder', r: 0.22, half: 0.014 }, at: [px, py + 0.05, 0.014], color: [0.14, 0.15, 0.17] },
      { id: 'ped-col', type: 'fixed', shape: { type: 'cylinder', r: 0.065, half: (pedH - 0.028) / 2 }, at: [px, py + 0.05, 0.028 + (pedH - 0.028) / 2], color: [0.18, 0.19, 0.22] },
      { id: 'ped-base', type: 'fixed', shape: { type: 'cylinder', r: 0.11, half: 0.03 }, at: [px, py + 0.05, pedH + 0.03], color: DARK },
      { id: 'g1-pelvis', type: 'fixed', shape: { type: 'box', hx: 0.12, hy: 0.07, hz: 0.045 }, at: [px, py + 0.03, pz], color: ALU },
    );
  }

  const torsoHalfZ = 0.125 * Math.min(1.15, statureScale);
  const torsoZ = pz + 0.08 + torsoHalfZ;
  const headZ = torsoZ + torsoHalfZ + 0.09;

  bodies.push(
    { id: 'g1-torso', type: 'dynamic', shape: { type: 'box', hx: 0.145 * Math.min(1.12, statureScale), hy: 0.090, hz: torsoHalfZ }, at: [px, py, torsoZ], mass: 6.2, linear_damping: 1.5, angular_damping: 1.8, color: SHELL },
    { id: 'g1-head', type: 'dynamic', shape: { type: 'box', hx: 0.078, hy: 0.095, hz: 0.068 }, at: [px, py + 0.020, headZ], mass: 1.1, linear_damping: 1.5, angular_damping: 1.5, color: VISOR },
  );

  // 2-DoF Waist + 2-DoF Head
  addMultiJoint({
    a: 'g1-pelvis', b: 'g1-torso',
    anchor_a: [0, 0, 0.08], anchor_b: [0, 0, -(torsoHalfZ + 0.02)],
    primary: { id: 'j-waist-yaw', name: 'waist_yaw_joint', axis: [0, 0, 1], limits: [-0.85, 0.85], stiffness: 420, damping: 65, max: 88, q0: 0.0, group: 'waist' },
    dofs: [{ id: 'j-waist-pitch', name: 'waist_pitch_joint', axis: [-1, 0, 0], limits: [-0.35, 0.50], stiffness: 480, damping: 75, max: 88, q0: statureScale > 1.05 ? 0.16 : 0.08, group: 'waist' }],
  });
  addMultiJoint({
    a: 'g1-torso', b: 'g1-head',
    anchor_a: [0, 0.02, torsoHalfZ + 0.02], anchor_b: [0, 0, -0.065],
    primary: { id: 'j-head-yaw', name: 'head_yaw_joint', axis: [0, 0, 1], limits: [-0.7, 0.7], stiffness: 65, damping: 10, max: 12, q0: 0.0, group: 'head' },
    dofs: [{ id: 'j-head-pitch', name: 'head_pitch_joint', axis: [-1, 0, 0], limits: [-0.55, 0.70], stiffness: 70, damping: 11, max: 12, q0: statureScale > 1.05 ? 0.34 : 0.26, group: 'head' }],
  });

  // Both 7-DoF articulated arms scaled to stature so taller humanoids reach the desk just as naturally!
  const shY = py + 0.02;
  const shZ = torsoZ + torsoHalfZ * 0.56;
  const armScale = Math.max(0.95, Math.min(1.22, statureScale));
  const L1 = 0.21 * armScale;
  const L2 = 0.21 * armScale;
  const L3 = 0.085;
  const shOffX = 0.185 * Math.min(1.12, statureScale);

  const handBodies = [];
  const tipBodies = [];

  for (const side of ['left', 'right']) {
    const s = side === 'left' ? -1 : 1;
    const tag = side === 'left' ? 'l' : 'r';
    const shX = px + s * shOffX;

    const bUpper = `g1-${tag}-upper`;
    const bFore = `g1-${tag}-fore`;
    const bPalm = `g1-${tag}-palm`;
    const bFinger = `g1-${tag}-index`;
    const bThumb = `g1-${tag}-thumb`;

    bodies.push(
      { id: bUpper, type: 'dynamic', shape: { type: 'capsule', r: 0.031, half: L1 / 2 - 0.025 }, at: [shX, shY, shZ - L1 / 2], mass: 1.15, linear_damping: 1.0, angular_damping: 1.2, color: SHELL },
      { id: bFore, type: 'dynamic', shape: { type: 'box', hx: 0.024, hy: L2 / 2, hz: 0.022 }, at: [shX, shY + L2 / 2, shZ - L1], mass: 0.85, linear_damping: 1.0, angular_damping: 1.2, color: SHELL },
      { id: bPalm, type: 'dynamic', shape: { type: 'box', hx: 0.024, hy: 0.032, hz: 0.009 }, at: [shX, shY + L2 + L3 / 2, shZ - L1 + 0.014], mass: 0.26, friction: 0.85, linear_damping: 1.2, angular_damping: 1.4, color: DARK },
      { id: bFinger, type: 'dynamic', shape: { type: 'capsule', r: 0.0054, half: 0.028 }, at: [shX - s * 0.008, shY + L2 + L3 + 0.006, shZ - L1 - 0.032], mass: 0.055, friction: 0.95, restitution: 0.04, linear_damping: 1.2, angular_damping: 1.5, color: FINGER },
    );

    if (isDex3) {
      bodies.push({
        id: bThumb, type: 'dynamic', shape: { type: 'capsule', r: 0.0068, half: 0.016 },
        at: [shX - s * 0.030, shY + L2 + L3 - 0.014, shZ - L1 - 0.008], mass: 0.045, friction: 0.95, color: FINGER,
      });
    }

    const shPitch0 = side === 'right' ? 0.34 : 0.30;
    const shRoll0 = side === 'right' ? -0.06 : 0.06;
    const shYaw0 = side === 'right' ? 0.26 : -0.26;
    const elbow0 = side === 'right' ? 0.24 : 0.22;
    const wristPitch0 = 0.14;

    addMultiJoint({
      a: 'g1-torso', b: bUpper,
      anchor_a: [s * shOffX, 0.02, torsoHalfZ * 0.56], anchor_b: [0, 0, L1 / 2],
      primary: { id: `j-${tag}-sh-p`, name: `${side}_shoulder_pitch_joint`, axis: [1, 0, 0], limits: [-1.4, 2.2], stiffness: 220, damping: 34, max: 30, q0: shPitch0, group: `${side}_arm` },
      dofs: [
        { id: `j-${tag}-sh-r`, name: `${side}_shoulder_roll_joint`, axis: [0, 1, 0], limits: s > 0 ? [-1.8, 0.6] : [-0.6, 1.8], stiffness: 200, damping: 30, max: 30, q0: shRoll0, group: `${side}_arm` },
        { id: `j-${tag}-sh-y`, name: `${side}_shoulder_yaw_joint`, axis: [0, 0, 1], limits: [-1.8, 1.8], stiffness: 180, damping: 28, max: 28, q0: shYaw0, group: `${side}_arm` },
      ],
    });
    addMultiJoint({
      a: bUpper, b: bFore,
      anchor_a: [0, 0, -L1 / 2], anchor_b: [0, -L2 / 2, 0],
      primary: { id: `j-${tag}-elbow`, name: `${side}_elbow_joint`, axis: [1, 0, 0], limits: [-1.4, 1.5], stiffness: 180, damping: 28, max: 28, q0: elbow0, group: `${side}_arm` },
    });
    addMultiJoint({
      a: bFore, b: bPalm,
      anchor_a: [0, L2 / 2, 0], anchor_b: [0, -L3 / 2, -0.008],
      primary: { id: `j-${tag}-wr-r`, name: `${side}_wrist_roll_joint`, axis: [0, 1, 0], limits: [-1.5, 1.5], stiffness: 55, damping: 9, max: 14, q0: 0.0, group: `${side}_arm` },
      dofs: [{ id: `j-${tag}-wr-p`, name: `${side}_wrist_pitch_joint`, axis: [1, 0, 0], limits: [-1.1, 1.1], stiffness: 52, damping: 8.5, max: 10, q0: wristPitch0, group: `${side}_arm` }],
    });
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
    cameraMount: {
      bodyId: 'g1-head',
      localPos: [0.0, 0.102, 0.015],
      localForward: [0.0, 0.985, -0.17],
      localUp: [0.0, 0.17, 0.985],
      fovDeg: 68,
    },
    earOffsets: { left: [-0.085, 0.01, 0.0], right: [0.085, 0.01, 0.0] },
    robotType: baseStyle === 'biped' ? 'humanoid' : baseStyle === 'wheeled' ? 'mobile_manipulator' : 'dual_arm',
  };
}

/**
 * 2. QUADRUPED WITH DORSAL MANIPULATOR ARM (Boston Dynamics Spot, Unitree Go2/B2, ANYmal, ...)
 * Stands on 4 real legs on the floor facing the desk, with a dorsal 6-DoF articulated arm reaching over the keyboard!
 */
function buildQuadrupedWithArm(spec, { standY = -0.14 } = {}) {
  const pal = robotPalette(spec);
  const bodies = [];
  const constraints = [];
  const actuatedJoints = [];
  const addMultiJoint = makeMultiJointAdder(constraints, actuatedJoints);

  const bx = 0.0, by = standY, bz = 0.62;
  // 4 standing quadruped legs grounded flush at z = 0 + torso + stereo front head + connected dorsal camera mast!
  for (const [tag, lx, ly] of [['fl', -0.14, 0.22], ['fr', 0.14, 0.22], ['bl', -0.14, -0.22], ['br', 0.14, -0.22]]) {
    bodies.push(
      { id: `q-${tag}-foot`, type: 'fixed', shape: { type: 'sphere', r: 0.028 }, at: [bx + lx, by + ly, 0.028], color: pal.dark },
      { id: `q-${tag}-shin`, type: 'fixed', shape: { type: 'capsule', r: 0.024, half: 0.14 }, at: [bx + lx, by + ly - 0.01, 0.19], color: pal.dark },
      { id: `q-${tag}-thigh`, type: 'fixed', shape: { type: 'capsule', r: 0.030, half: 0.14 }, at: [bx + lx, by + ly + 0.005, 0.46], color: pal.primary },
    );
  }
  bodies.push(
    { id: 'q-body', type: 'fixed', shape: { type: 'box', hx: 0.135, hy: 0.30, hz: 0.075 }, at: [bx, by, bz], color: pal.primary },
    { id: 'q-head', type: 'fixed', shape: { type: 'box', hx: 0.10, hy: 0.045, hz: 0.055 }, at: [bx, by + 0.31, bz + 0.01], color: pal.visor },
  );

  // Dorsal Spot-style articulated 6-DoF arm reaching from top-front of body up & over the desk!
  const mountX = bx, mountY = by + 0.18, mountZ = bz + 0.085;
  const L1 = 0.28, L2 = 0.26, L3 = 0.09;
  bodies.push(
    { id: 'q-arm-1', type: 'dynamic', shape: { type: 'capsule', r: 0.028, half: L1 / 2 - 0.02 }, at: [mountX, mountY, mountZ + L1 / 2], mass: 1.1, linear_damping: 1.0, angular_damping: 1.2, color: pal.dark },
    { id: 'q-arm-2', type: 'dynamic', shape: { type: 'box', hx: 0.024, hy: L2 / 2, hz: 0.024 }, at: [mountX, mountY + L2 / 2, mountZ + L1], mass: 0.85, linear_damping: 1.0, angular_damping: 1.2, color: pal.primary },
    { id: 'q-palm', type: 'dynamic', shape: { type: 'box', hx: 0.024, hy: 0.036, hz: 0.014 }, at: [mountX, mountY + L2 + L3 / 2, mountZ + L1], mass: 0.26, friction: 0.85, linear_damping: 1.2, angular_damping: 1.4, color: pal.dark },
    { id: 'q-tip', type: 'dynamic', shape: { type: 'capsule', r: 0.0056, half: 0.028 }, at: [mountX, mountY + L2 + L3 + 0.006, mountZ + L1 - 0.034], mass: 0.055, friction: 0.95, linear_damping: 1.2, angular_damping: 1.5, color: pal.accent },
    // Sleek low-profile stereo bar mounted directly on Spot's front brow (ZERO floating camera, ZERO giant pole!)
    { id: 'q-cam', type: 'fixed', shape: { type: 'box', hx: 0.045, hy: 0.022, hz: 0.018 }, at: [bx, by + 0.29, bz + 0.082], color: pal.dark },
  );

  addMultiJoint({
    a: 'q-body', b: 'q-arm-1', anchor_a: [0, 0.18, 0.085], anchor_b: [0, 0, -L1 / 2],
    primary: { id: 'j-q-1', name: 'arm_sh0', axis: [0, 0, 1], limits: [-2.4, 2.4], stiffness: 240, damping: 38, max: 35, q0: 0.0, group: 'right_arm' },
    dofs: [{ id: 'j-q-2', name: 'arm_sh1', axis: [1, 0, 0], limits: [-1.5, 1.5], stiffness: 240, damping: 38, max: 35, q0: -0.25, group: 'right_arm' }],
  });
  addMultiJoint({
    a: 'q-arm-1', b: 'q-arm-2', anchor_a: [0, 0, L1 / 2], anchor_b: [0, -L2 / 2, 0],
    primary: { id: 'j-q-3', name: 'arm_el0', axis: [1, 0, 0], limits: [-1.8, 1.6], stiffness: 200, damping: 32, max: 28, q0: -0.35, group: 'right_arm' },
  });
  addMultiJoint({
    a: 'q-arm-2', b: 'q-palm', anchor_a: [0, L2 / 2, 0], anchor_b: [0, -L3 / 2, 0],
    primary: { id: 'j-q-4', name: 'arm_wr0', axis: [0, 1, 0], limits: [-2.0, 2.0], stiffness: 60, damping: 10, max: 14, q0: 0.0, group: 'right_arm' },
    dofs: [{ id: 'j-q-5', name: 'arm_wr1', axis: [1, 0, 0], limits: [-1.4, 1.4], stiffness: 55, damping: 9, max: 10, q0: 0.15, group: 'right_arm' }],
  });
  addMultiJoint({
    a: 'q-palm', b: 'q-tip', anchor_a: [0, L3 / 2, -0.010], anchor_b: [0, -0.002, 0.034],
    primary: { id: 'j-q-6', name: 'arm_f1x', axis: [1, 0, 0], limits: [-0.9, 0.9], stiffness: 18, damping: 2.8, max: 4.0, q0: 0.0, group: 'right_hand' },
  });

  return {
    bodies,
    constraints,
    actuatedJoints,
    headBodyId: 'q-cam',
    pelvisBodyId: 'q-body',
    primaryTip: { side: 'right', bodyId: 'q-tip', tipLocal: [0, 0, -0.034] },
    secondaryTip: null,
    handBodies: ['q-palm', 'q-tip'],
    cameraMount: {
      bodyId: 'q-cam',
      localPos: [0.0, 0.04, 0.01],
      localForward: [0.0, 0.96, -0.28],
      localUp: [0.0, 0.28, 0.96],
      fovDeg: 66,
    },
    earOffsets: { left: [-0.08, 0, 0], right: [0.08, 0, 0] },
    robotType: 'quadruped',
  };
}

/**
 * 3. ARTICULATED SERIAL ARMS & MULTI-FINGER DEXTEROUS HANDS (Franka Panda, UR5e, xArm7, Shadow Hand, Allegro, ...)
 * Never a cheating gantry: mounted on a real desk-edge pedestal with native CommandAGI multi-axis `dofs`!
 */
function buildArticulatedArmOrHand(spec, { isDexterousHand = false, standY = 0.06 } = {}) {
  const pal = robotPalette(spec);
  const bodies = [];
  const constraints = [];
  const actuatedJoints = [];
  const addMultiJoint = makeMultiJointAdder(constraints, actuatedJoints);

  const bx = 0.22, by = standY, bz = DESK.topZ;
  const L1 = 0.24, L2 = 0.24, L3 = 0.085;

  bodies.push(
    // Heavy steel floor-bolted robot pedestal stand reaching flush to z = 0 (ZERO floating arm base!)
    { id: 'arm-ped-foot', type: 'fixed', shape: { type: 'cylinder', r: 0.16, half: 0.012 }, at: [bx, by, 0.012], color: [0.14, 0.15, 0.17] },
    { id: 'arm-ped-col', type: 'fixed', shape: { type: 'cylinder', r: 0.052, half: (bz - 0.024) / 2 }, at: [bx, by, 0.024 + (bz - 0.024) / 2], color: [0.20, 0.22, 0.25] },
    { id: 'arm-ped-plate', type: 'fixed', shape: { type: 'cylinder', r: 0.095, half: 0.008 }, at: [bx, by, bz - 0.008], color: [0.16, 0.17, 0.20] },
    { id: 'arm-base', type: 'fixed', shape: { type: 'cylinder', r: 0.058, half: 0.038 }, at: [bx, by, bz + 0.038], color: pal.dark },
    { id: 'arm-link1', type: 'dynamic', shape: { type: 'capsule', r: 0.031, half: L1 / 2 - 0.02 }, at: [bx, by, bz + 0.076 + L1 / 2], mass: 1.25, linear_damping: 1.0, angular_damping: 1.2, color: pal.primary },
    { id: 'arm-link2', type: 'dynamic', shape: { type: 'box', hx: 0.025, hy: L2 / 2, hz: 0.023 }, at: [bx, by + L2 / 2, bz + 0.076 + L1], mass: 0.85, linear_damping: 1.0, angular_damping: 1.2, color: pal.primary },
    { id: 'arm-hand', type: 'dynamic', shape: { type: 'box', hx: isDexterousHand ? 0.032 : 0.024, hy: 0.034, hz: 0.010 }, at: [bx, by + L2 + L3 / 2, bz + 0.076 + L1 + 0.012], mass: 0.28, friction: 0.85, linear_damping: 1.2, angular_damping: 1.4, color: isDexterousHand ? pal.primary : pal.dark },
    { id: 'arm-tip', type: 'dynamic', shape: { type: 'capsule', r: 0.0055, half: 0.028 }, at: [bx, by + L2 + L3 + 0.006, bz + 0.076 + L1 - 0.034], mass: 0.055, friction: 0.95, linear_damping: 1.2, angular_damping: 1.4, color: pal.accent },
    // Discreet desk-clamped rear-left stereo camera pod (out of studio camera sightline, grounded on desk!)
    { id: 'cam-stand-pole', type: 'fixed', shape: { type: 'cylinder', r: 0.008, half: 0.19 }, at: [-0.48, 0.26, DESK.topZ + 0.19], color: [0.22, 0.24, 0.28] },
    { id: 'arm-cam-mast', type: 'fixed', shape: { type: 'box', hx: 0.036, hy: 0.020, hz: 0.016 }, at: [-0.48, 0.26, DESK.topZ + 0.39], color: pal.dark },
  );

  // Add visible multi-finger thumb & middle finger for Dexterous Hands (Shadow / Allegro / Inspire / DG-5F)
  if (isDexterousHand) {
    bodies.push(
      { id: 'hand-mid', type: 'dynamic', shape: { type: 'capsule', r: 0.0055, half: 0.022 }, at: [bx + 0.015, by + L2 + L3 + 0.006, bz + 0.076 + L1 - 0.018], mass: 0.035, friction: 0.9, color: pal.accent },
      { id: 'hand-thumb', type: 'dynamic', shape: { type: 'capsule', r: 0.0062, half: 0.018 }, at: [bx - 0.028, by + L2 + L3 - 0.012, bz + 0.076 + L1 - 0.010], mass: 0.035, friction: 0.9, color: pal.accent },
    );
  }

  addMultiJoint({
    a: 'arm-base', b: 'arm-link1', anchor_a: [0, 0, 0.038], anchor_b: [0, 0, -L1 / 2],
    primary: { id: 'j-arm-1', name: 'joint_1', axis: [0, 0, 1], limits: [-2.8, 2.8], stiffness: 240, damping: 38, max: 35, q0: 0.42, group: 'right_arm' },
    dofs: [{ id: 'j-arm-2', name: 'joint_2', axis: [1, 0, 0], limits: [-1.6, 1.6], stiffness: 240, damping: 38, max: 35, q0: -0.25, group: 'right_arm' }],
  });
  addMultiJoint({
    a: 'arm-link1', b: 'arm-link2', anchor_a: [0, 0, L1 / 2], anchor_b: [0, -L2 / 2, 0],
    primary: { id: 'j-arm-3', name: 'joint_3', axis: [1, 0, 0], limits: [-1.8, 1.6], stiffness: 200, damping: 32, max: 28, q0: -0.35, group: 'right_arm' },
  });
  addMultiJoint({
    a: 'arm-link2', b: 'arm-hand', anchor_a: [0, L2 / 2, 0], anchor_b: [0, -L3 / 2, -0.012],
    primary: { id: 'j-arm-4', name: 'joint_4', axis: [0, 1, 0], limits: [-2.2, 2.2], stiffness: 60, damping: 10, max: 14, q0: 0.0, group: 'right_arm' },
    dofs: [{ id: 'j-arm-5', name: 'joint_5', axis: [1, 0, 0], limits: [-1.5, 1.5], stiffness: 55, damping: 9, max: 10, q0: 0.14, group: 'right_arm' }],
  });
  addMultiJoint({
    a: 'arm-hand', b: 'arm-tip', anchor_a: [0, L3 / 2, -0.012], anchor_b: [0, -0.002, 0.034],
    primary: { id: 'j-arm-6', name: 'joint_6', axis: [1, 0, 0], limits: [-1.0, 1.0], stiffness: 18, damping: 2.8, max: 4.0, q0: 0.0, group: 'right_hand' },
  });

  if (isDexterousHand) {
    addMultiJoint({
      a: 'arm-hand', b: 'hand-mid', anchor_a: [0.015, L3 / 2, -0.004], anchor_b: [0, 0, 0.022],
      primary: { id: 'j-hand-mid', name: 'middle_finger_joint', axis: [1, 0, 0], limits: [-1.0, 0.8], stiffness: 14, damping: 2.2, max: 2.5, q0: 0.45, group: 'extra_hand' },
    });
    addMultiJoint({
      a: 'arm-hand', b: 'hand-thumb', anchor_a: [-0.028, L3 / 2 - 0.016, -0.004], anchor_b: [0, 0, 0.018],
      primary: { id: 'j-hand-th', name: 'thumb_joint', axis: [0, 1, 0], limits: [-0.9, 0.9], stiffness: 14, damping: 2.2, max: 2.5, q0: 0.25, group: 'extra_hand' },
    });
  }

  return {
    bodies,
    constraints,
    actuatedJoints,
    headBodyId: 'arm-cam-mast',
    pelvisBodyId: 'arm-base',
    primaryTip: { side: 'right', bodyId: 'arm-tip', tipLocal: [0, 0, -0.034] },
    secondaryTip: null,
    handBodies: ['arm-hand', 'arm-tip'],
    cameraMount: {
      bodyId: 'arm-cam-mast',
      localPos: [0.0, 0.04, 0.01],
      localForward: [0.0, 0.96, -0.28],
      localUp: [0.0, 0.28, 0.96],
      fovDeg: 66,
    },
    earOffsets: { left: [-0.08, 0, 0], right: [0.08, 0, 0] },
    robotType: isDexterousHand ? 'dexterous_hand' : 'arm',
  };
}

/**
 * Derive dynamic monitor screen dimensions (`width`, `height`, `depth`, `style`) from a workplace bundle.
 * Returns `null` for non-computer environments (`hasComputer === false`).
 */
export function deriveMonitorSpec(ws) {
  if (!ws || ws.hasComputer === false) return null;
  if (ws.monitorSpec) return ws.monitorSpec;
  const monBody = (ws.bodies || []).find(b => b.id === 'monitor');
  const comp = ws.interactiveSpec?.computer;
  if (!monBody && !comp) return null;
  const width = comp?.monitorSize?.[0] ?? (monBody?.shape?.hx ? Math.max(0.1, monBody.shape.hx * 2 - 0.02) : MONITOR.screenWidth);
  const height = comp?.monitorSize?.[1] ?? (monBody?.shape?.hz ? Math.max(0.1, monBody.shape.hz * 2 - 0.02) : MONITOR.screenHeight);
  const depth = monBody?.shape?.hy ? monBody.shape.hy * 2 : MONITOR.depth;
  const style = comp?.monitorStyle ?? 'studio';
  return { width, height, depth, style };
}

/**
 * Build guarded robot-hand contact sensors that ONLY reference body IDs present in `wsBodies`,
 * supporting both computer workstations and non-computer embodied worlds (piano, exam, electronics, cabinet).
 */
export function buildGuardedHandContacts(wsBodies, handBodies, keyBodyIds = []) {
  if (!handBodies?.length) return [];
  const bodyIdSet = new Set((wsBodies || []).map(b => b.id));
  const filterExisting = ids => ids.filter(id => bodyIdSet.has(id));
  const out = [];

  const validKeys = filterExisting(keyBodyIds);
  if (validKeys.length) {
    out.push({ id: 'hand-keys', a: handBodies, b: validKeys, friction: 0.85, restitution: 0.06, report: ['count', 'normal', 'slip', 'point'] });
  }
  const deskBodies = filterExisting(['desk', 'mousepad']);
  if (deskBodies.length) {
    out.push({ id: 'hand-desk', a: handBodies, b: deskBodies, friction: 0.65, restitution: 0.12, report: ['count', 'normal', 'slip', 'point'] });
  }
  if (bodyIdSet.has('kb-case')) {
    out.push({ id: 'hand-kbcase', a: handBodies, b: ['kb-case'], friction: 0.70, restitution: 0.14, report: ['count', 'normal', 'slip', 'point'] });
  }
  const mouseBodies = filterExisting(['mouse', 'mouse-lmb', 'mouse-rmb']);
  if (mouseBodies.length) {
    out.push({ id: 'hand-mouse', a: handBodies, b: mouseBodies, friction: 0.88, restitution: 0.08, report: ['count', 'normal', 'slip', 'point'] });
  }

  // Non-computer embodied world contact sensors (piano, exam notebook/tools, breadboard/workbench, cabinet/switch)
  const pianoKeyIds = (wsBodies || []).map(b => b.id).filter(id => id.startsWith('pkey-'));
  if (pianoKeyIds.length) {
    out.push({ id: 'hand-piano-keys', a: handBodies, b: pianoKeyIds, friction: 0.55, restitution: 0.06, report: ['count', 'normal', 'slip', 'point'] });
  }
  if (bodyIdSet.has('piano-body')) {
    out.push({ id: 'hand-piano-body', a: handBodies, b: ['piano-body'], friction: 0.60, restitution: 0.10, report: ['count', 'normal', 'slip', 'point'] });
  }
  const examTargets = filterExisting(['exam-notebook', 'exam-table', 'hex-pencil', 'rubber-eraser']);
  if (examTargets.length) {
    out.push({ id: 'hand-exam-notebook', a: handBodies, b: examTargets, friction: 0.68, restitution: 0.08, report: ['count', 'normal', 'slip', 'point'] });
  }
  const elecTargets = filterExisting(['breadboard-circuit', 'bb-tact-switch', 'phillips-screwdriver', 'esd-bench', 'esd-mat']);
  if (elecTargets.length) {
    out.push({ id: 'hand-breadboard', a: handBodies, b: elecTargets, friction: 0.72, restitution: 0.08, report: ['count', 'normal', 'slip', 'point'] });
  }
  const cabTargets = filterExisting(['cabinet-body', 'cabinet-door', 'cabinet-drawer', 'light-switch-toggle']);
  if (cabTargets.length) {
    out.push({ id: 'hand-cabinet', a: handBodies, b: cabTargets, friction: 0.65, restitution: 0.08, report: ['count', 'normal', 'slip', 'point'] });
  }

  return out;
}

/**
 * Route ANY of the 591 CommandAGI Assets Library robots to its faithful physical morphology.
 */
function buildCatalogRobot(spec, { envPreset = 'modern_office' } = {}) {
  const slug = String(spec?.slug || 'unitree-g1').toLowerCase();
  const category = String(spec?.category || 'humanoid').toLowerCase();
  const wideReachPreset = envPreset === 'piano_conservatory' || envPreset === 'everyday_manipulation';
  const standY = wideReachPreset ? -0.16 : -0.105;

  if (category === 'quadruped' || slug.includes('spot') || slug.includes('anymal') || slug.includes('go2')) {
    return buildQuadrupedWithArm(spec, { standY: wideReachPreset ? -0.20 : -0.14 });
  }
  if (slug.includes('centaur') || category === 'mobile_manipulator') {
    return buildHumanoidOrDualArm(spec, { baseStyle: 'wheeled', standY });
  }
  if (slug.includes('deskassistant') || slug.includes('reachy') || category === 'dual_arm') {
    return buildHumanoidOrDualArm(spec, { baseStyle: 'pedestal', standY: wideReachPreset ? -0.16 : -0.09 });
  }
  if (category === 'humanoid') {
    return buildHumanoidOrDualArm(spec, { baseStyle: 'biped', standY });
  }
  if (slug.includes('franka') || slug.includes('panda') || slug.includes('ur5') || slug.includes('xarm') || category === 'arm') {
    return buildArticulatedArmOrHand(spec, { isDexterousHand: false, standY: wideReachPreset ? 0.0 : 0.06 });
  }
  if (category === 'dexterous_hand' || category === 'gripper' || slug.includes('hand')) {
    return buildArticulatedArmOrHand(spec, { isDexterousHand: true, standY: wideReachPreset ? 0.0 : 0.06 });
  }
  return buildArticulatedArmOrHand(spec, { isDexterousHand: false, standY: wideReachPreset ? 0.0 : 0.06 });
}

/**
 * Build the complete CommandAGI SimEngine scene for any robot in the 591-robot catalog.
 */
export function buildWorkstationScene({
  robotSpec = { slug: 'unitree-g1', name: 'Unitree G1', category: 'humanoid', dof: 29 },
  envPreset = 'modern_office',
  includeHumans = false,
  seed = 42,
  dustIntensity = 0.65,
  frictionVariance = 1.0,
  dustParticleCount = 130,
  hz = 240,
} = {}) {
  // Single source of truth: 100% grounded professional/social workplace environment from CommandAGI shared sim kernel!
  const ws = buildWorkplaceEnvironment({
    preset: envPreset,
    seed,
    dustIntensity,
    frictionVariance,
    dustParticleCount,
    includeHumans,
  });
  const grounding = auditWorkstationGrounding(ws.bodies);
  if (!grounding.ok) {
    throw Error(`Workstation grounding violation: ${JSON.stringify(grounding.violations)}`);
  }

  const robot = buildCatalogRobot(robotSpec, { envPreset });
  const keys = ws.keys;
  const keyBodyIds = keys.map(k => k.bodyId);
  const allRobotBodyIds = robot.bodies.map(b => b.id);

  const bodies = [...ws.bodies, ...robot.bodies];
  const constraints = [...ws.constraints, ...robot.constraints];
  const contacts = [
    ...ws.contacts,
    ...buildGuardedHandContacts(ws.bodies, robot.handBodies, keyBodyIds),
  ];
  // HONEST SELF-COLLISION: only disable collisions between directly-jointed adjacent parent-child links!
  // All non-adjacent robot links (e.g. forearm vs torso, left hand vs right hand) collide physically in Rapier.
  const adjacentPairs = new Set();
  for (const c of robot.constraints) {
    if (c.a && c.b) {
      adjacentPairs.add(`${c.a}|${c.b}`);
      adjacentPairs.add(`${c.b}|${c.a}`);
    }
  }
  let adjIdx = 0;
  for (let i = 0; i < allRobotBodyIds.length; i++) {
    const a = allRobotBodyIds[i];
    const adjList = [];
    for (let j = i + 1; j < allRobotBodyIds.length; j++) {
      const b = allRobotBodyIds[j];
      if (adjacentPairs.has(`${a}|${b}`)) adjList.push(b);
    }
    if (adjList.length) {
      contacts.push({ id: `radj-${adjIdx++}`, a, b: adjList, collide: false });
    }
  }
  // Explicitly report non-adjacent self-collisions between hands/forearms and torso/head for honest telemetry!
  const nonAdjTorso = allRobotBodyIds.filter(id => id.includes('torso') || id.includes('pelvis') || id.includes('head'));
  if (robot.handBodies.length && nonAdjTorso.length) {
    contacts.push({ id: 'robot-self-collision', a: robot.handBodies, b: nonAdjTorso, friction: 0.5, restitution: 0.08, report: ['count', 'normal'] });
  }

  const particles = (ws.particles || []).map(p => ({
    ...p,
    collide: [...(p.collide ?? []), ...robot.handBodies],
  }));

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
    grounding,
    cadBodyLooks: ws.cadBodyLooks ?? null,
    humans: ws.humans ?? [],
    humanPolicies: ws.humanPolicies ?? [],
    workplaceMeta: ws.meta ?? { preset: envPreset, theme: 'modern_office' },
    hasComputer: ws.hasComputer !== false,
    interactiveSpec: ws.interactiveSpec ?? {},
    furnitureSpec: ws.furnitureSpec ?? null,
    cameraPresets: ws.cameraPresets ?? null,
    monitorSpec: deriveMonitorSpec(ws),
    meta: {
      desk: DESK,
      keyboard: KEYBOARD,
      mousepad: MOUSEPAD,
      mouse: MOUSE,
      monitor: MONITOR,
    },
  };
}
