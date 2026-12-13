/**
 * Headless 3D Renderer built directly on CommandAGI's `scene-render.js` (`sceneMeshes`, `renderScene`, `cameraOf`)
 * WITH REAL MANUFACTURER CAD MESHES (STL/OBJ/GLB) + REAL LINUX OS FRAMEBUFFER PROJECTION!
 *
 * Features:
 *  - Renders REAL manufacturer CAD triangle meshes (Unitree G1, Boston Dynamics Spot, Apptronik Apollo,
 *    Franka Panda, UR5e, Shadow Hand, etc.) rigidly articulated on CommandAGI SimEngine's live rigid bodies
 *    — ZERO blocky placeholder boxes when real CAD meshes are loaded!
 *  - Perspective-correct, z-buffer occluded projection of the LIVE REAL LINUX OS framebuffer onto the wobbling 3D monitor
 *  - Monitor realism: diagonal window glare, subtle fingerprints/smudges, viewing-angle contrast drop
 *  - Live 3D granular dust particles rendered directly from CommandAGI SimEngine's particle solver (`set.x`)
 *  - Curved 3D braided USB mouse cable from the dynamic mouse nose to the desk rear grommet
 *  - RealSense D435i noisy depth map (distance-squared stereo noise, matching CommandAGI `g1-sim.js`)
 *  - Camera optics realism: subtle vignetting and CMOS sensor noise on egocentric head_cam
 */

import { sceneMeshes, renderScene, cameraOf } from '../core/packages/domain/world/scene-render.js';
import { bodyPose } from '../core/packages/domain/world/sim.js';
import { MONITOR, MOUSE, mulberry32 } from './keyboard_layout.mjs';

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

const invq = ([x, y, z, w]) => [-x, -y, -z, w];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

/**
 * Prepare compiled real manufacturer CAD meshes (`meshBundle` from `robot_meshes.py`) into each
 * articulated CommandAGI SimEngine body's local frame so they move smoothly with the real physics joints!
 */
export function bindRealMeshBundle({ meshBundle, robot, engine, restFrame }) {
  if (!meshBundle || !meshBundle.slots) return null;

  const isHumanoid = robot.robotType === 'humanoid' || robot.robotType === 'mobile_manipulator' || robot.robotType === 'dual_arm';
  const isQuadruped = robot.robotType === 'quadruped';

  // Anchor offset placing the canonical MJCF robot (centered at x=0,y=0, bottom at z=0) cleanly at the desk!
  let baseOffsetMm;
  if (isHumanoid) {
    baseOffsetMm = [0, -105, 0];
  } else if (isQuadruped) {
    baseOffsetMm = [0, -180, 0];
  } else {
    // Desk-mounted serial arms & dexterous hands rest cleanly on the front-right edge of the desk
    baseOffsetMm = [180, 40, 740];
  }

  // Compute each slot's CAD bounding-box center vs SimEngine body's rest pose so articulated arm/hand meshes
  // align directly with the live SimEngine bodies (and swing cleanly as the robot types!).
  const boundSlots = [];
  const hiddenProxyIds = new Set();

  for (const [slotId, parts] of Object.entries(meshBundle.slots)) {
    const restPose = bodyPose(engine.layout, restFrame, slotId);
    if (!restPose) continue;

    // Collect bounding center of this CAD slot in world mm
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    for (const part of parts) {
      const a = part.pts_mm;
      for (let i = 0; i < a.length; i += 3) {
        sx += a[i] + baseOffsetMm[0];
        sy += a[i + 1] + baseOffsetMm[1];
        sz += a[i + 2] + baseOffsetMm[2];
        cnt++;
      }
    }
    if (!cnt) continue;
    const cadCenterMm = [sx / cnt, sy / cnt, sz / cnt];
    const bodyRestMm = [restPose.p[0] * 1000, restPose.p[1] * 1000, restPose.p[2] * 1000];

    // Static lower body / torso / head keep exact world alignment (feet flush on floor z = 0!);
    // Articulated arm & hand links align their mesh center cleanly onto the SimEngine arm link pose so IK moves them!
    const keepWorldPlacement = (
      slotId === 'g1-pelvis' || slotId === 'g1-torso' || slotId === 'g1-head' ||
      slotId === 'q-body' || slotId === 'arm-base'
    );
    const shiftMm = keepWorldPlacement
      ? [0, 0, 0]
      : [
          bodyRestMm[0] - cadCenterMm[0],
          bodyRestMm[1] - cadCenterMm[1],
          bodyRestMm[2] - cadCenterMm[2],
        ];

    const invQ0 = invq(restPose.q);
    const localParts = [];
    for (const part of parts) {
      const src = part.pts_mm;
      const localPts = new Float32Array(src.length);
      for (let i = 0; i < src.length; i += 3) {
        const wx = src[i] + baseOffsetMm[0] + shiftMm[0] - bodyRestMm[0];
        const wy = src[i + 1] + baseOffsetMm[1] + shiftMm[1] - bodyRestMm[1];
        const wz = src[i + 2] + baseOffsetMm[2] + shiftMm[2] - bodyRestMm[2];
        const lp = rotq(invQ0, [wx, wy, wz]);
        localPts[i] = lp[0];
        localPts[i + 1] = lp[1];
        localPts[i + 2] = lp[2];
      }
      localParts.push({
        id: `cad:${slotId}:${part.name}`,
        localPts,
        placedPts: new Float32Array(src.length),
        color: part.color,
      });
    }

    boundSlots.push({ slotId, localParts });
    hiddenProxyIds.add(`sim:${slotId}`);
  }

  // Hide blocky standing leg proxies when real CAD lower-body meshes are loaded!
  if (hiddenProxyIds.has('sim:g1-pelvis')) {
    for (const s of ['l', 'r']) {
      for (const p of ['foot', 'shin', 'knee', 'thigh']) {
        hiddenProxyIds.add(`sim:g1-${s}-${p}`);
      }
    }
  }
  if (hiddenProxyIds.has('sim:q-body')) {
    for (const s of ['fl', 'fr', 'bl', 'br']) {
      for (const p of ['foot', 'shin', 'thigh']) {
        hiddenProxyIds.add(`sim:q-${s}-${p}`);
      }
    }
    hiddenProxyIds.add('sim:q-head');
  }
  if (hiddenProxyIds.has('sim:g1-torso') && !hiddenProxyIds.has('sim:g1-head')) {
    // Some MJCFs (like G1) bundle head_link.STL inside torso_link -> hide blocky head box too!
    hiddenProxyIds.add('sim:g1-head');
  }

  return { boundSlots, hiddenProxyIds, totalTriangles: meshBundle.total_triangles || 0 };
}

/** Place all bound real manufacturer CAD link meshes at their live SimEngine rigid-body transforms. */
function placeBoundCadMeshes(boundCad, engine, frame, excludeBodyId) {
  if (!boundCad) return [];
  const out = [];
  for (const { slotId, localParts } of boundCad.boundSlots) {
    if (excludeBodyId && slotId === excludeBodyId) continue;
    // In head_cam, also hide torso-attached head visor if torso holds head_link.STL so lens sees unobstructed!
    const pose = bodyPose(engine.layout, frame, slotId);
    if (!pose) continue;
    const px = pose.p[0] * 1000, py = pose.p[1] * 1000, pz = pose.p[2] * 1000;
    const q = pose.q;
    for (const part of localParts) {
      const src = part.localPts;
      const dst = part.placedPts;
      for (let i = 0; i < src.length; i += 3) {
        const v = rotq(q, [src[i], src[i + 1], src[i + 2]]);
        dst[i] = v[0] + px;
        dst[i + 1] = v[1] + py;
        dst[i + 2] = v[2] + pz;
      }
      out.push({ id: part.id, positions: dst, normals: null, color: part.color });
    }
  }
  return out;
}

/**
 * Draw a depth-tested perspective quad textured with the live REAL OS RGB framebuffer onto the 3D monitor.
 */
function drawTexturedMonitorQuad({
  data, depth, width, height, view,
  monitorPose, screenRgb, screenW, screenH,
  glareStrength = 0.16, smudgeStrength = 0.08,
}) {
  if (!screenRgb || !monitorPose) return;

  const { p, q } = monitorPose;
  const hw = MONITOR.screenWidth / 2;
  const hh = MONITOR.screenHeight / 2;
  const frontY = -(MONITOR.depth / 2 + 0.0018);

  const toWorldMm = (lx, ly, lz) => {
    const r = rotq(q, [lx, ly, lz]);
    return [(p[0] + r[0]) * 1000, (p[1] + r[1]) * 1000, (p[2] + r[2]) * 1000];
  };

  const TL = toWorldMm(-hw, frontY, hh);
  const TR = toWorldMm(hw, frontY, hh);
  const BR = toWorldMm(hw, frontY, -hh);
  const BL = toWorldMm(-hw, frontY, -hh);

  const screenNormal = rotq(q, [0, -1, 0]);
  const camToCenter = [
    p[0] * 1000 - view.at[0],
    p[1] * 1000 - view.at[1],
    p[2] * 1000 - view.at[2],
  ];
  const cl = Math.hypot(...camToCenter) || 1;
  const viewCos = Math.max(0.15, Math.min(1.0, -(
    screenNormal[0] * camToCenter[0] +
    screenNormal[1] * camToCenter[1] +
    screenNormal[2] * camToCenter[2]
  ) / cl));
  const angleGain = 0.78 + 0.22 * Math.pow(viewCos, 0.5);

  const pTL = view.project(TL), pTR = view.project(TR), pBR = view.project(BR), pBL = view.project(BL);
  if (!pTL || !pTR || !pBR || !pBL) return;

  const drawTri = (A, uA, vA, B, uB, vB, C, uC, vC) => {
    const edge = (a, b, x, y) => (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
    const area = edge(A, B, C.x, C.y);
    if (!(Math.abs(area) > 1e-6)) return;

    const x0 = Math.max(0, Math.floor(Math.min(A.x, B.x, C.x)));
    const x1 = Math.min(width - 1, Math.ceil(Math.max(A.x, B.x, C.x)));
    const y0 = Math.max(0, Math.floor(Math.min(A.y, B.y, C.y)));
    const y1 = Math.min(height - 1, Math.ceil(Math.max(A.y, B.y, C.y)));

    const invAz = 1 / A.z, invBz = 1 / B.z, invCz = 1 / C.z;
    const uAz = uA * invAz, uBz = uB * invBz, uCz = uC * invCz;
    const vAz = vA * invAz, vBz = vB * invBz, vCz = vC * invCz;

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const cx = x + 0.5, cy = y + 0.5;
        const w0 = edge(B, C, cx, cy) / area;
        const w1 = edge(C, A, cx, cy) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;

        const iw = w0 * invAz + w1 * invBz + w2 * invCz;
        if (!(iw > 0)) continue;
        const z = 1 / iw;
        const idx = y * width + x;
        if (!(z < depth[idx] + 3.5)) continue;
        depth[idx] = z;

        const u = Math.max(0, Math.min(0.9999, (w0 * uAz + w1 * uBz + w2 * uCz) * z));
        const v = Math.max(0, Math.min(0.9999, (w0 * vAz + w1 * vBz + w2 * vCz) * z));

        const fx = u * (screenW - 1);
        const fy = v * (screenH - 1);
        const ix = fx | 0, iy = fy | 0;
        const tx = fx - ix, ty = fy - iy;
        const ix1 = Math.min(screenW - 1, ix + 1);
        const iy1 = Math.min(screenH - 1, iy + 1);

        const o00 = (iy * screenW + ix) * 3;
        const o10 = (iy * screenW + ix1) * 3;
        const o01 = (iy1 * screenW + ix) * 3;
        const o11 = (iy1 * screenW + ix1) * 3;

        let r = ((1 - tx) * (1 - ty) * screenRgb[o00] + tx * (1 - ty) * screenRgb[o10] +
                 (1 - tx) * ty * screenRgb[o01] + tx * ty * screenRgb[o11]) * angleGain;
        let g = ((1 - tx) * (1 - ty) * screenRgb[o00 + 1] + tx * (1 - ty) * screenRgb[o10 + 1] +
                 (1 - tx) * ty * screenRgb[o01 + 1] + tx * ty * screenRgb[o11 + 1]) * angleGain;
        let b = ((1 - tx) * (1 - ty) * screenRgb[o00 + 2] + tx * (1 - ty) * screenRgb[o10 + 2] +
                 (1 - tx) * ty * screenRgb[o01 + 2] + tx * ty * screenRgb[o11 + 2]) * angleGain;

        if (glareStrength > 0) {
          const diag = (u * 0.82 - v * 0.58 - 0.14);
          const band = Math.exp(-diag * diag * 18.0) * glareStrength;
          const sheen = (0.03 + 0.07 * (1 - viewCos)) * glareStrength;
          const glare = (band + sheen) * 255;
          r += glare * 1.02; g += glare * 1.00; b += glare * 0.96;
        }
        if (smudgeStrength > 0) {
          const d1 = Math.hypot((u - 0.72) * 1.6, v - 0.36);
          const d2 = Math.hypot((u - 0.28) * 1.4, v - 0.68);
          const sm = (Math.exp(-d1 * d1 * 90) * 0.60 + Math.exp(-d2 * d2 * 130) * 0.45) * smudgeStrength;
          if (sm > 0.002) {
            r = r * (1 - sm) + 185 * sm;
            g = g * (1 - sm) + 182 * sm;
            b = b * (1 - sm) + 175 * sm;
          }
        }

        const out = idx * 4;
        data[out] = r > 255 ? 255 : r < 0 ? 0 : r;
        data[out + 1] = g > 255 ? 255 : g < 0 ? 0 : g;
        data[out + 2] = b > 255 ? 255 : b < 0 ? 0 : b;
        data[out + 3] = 255;
      }
    }
  };

  drawTri(pTL, 0, 0, pTR, 1, 0, pBR, 1, 1);
  drawTri(pTL, 0, 0, pBR, 1, 1, pBL, 0, 1);
}

function drawDustParticles({ data, depth, width, height, view, particleSet }) {
  if (!particleSet || !particleSet.count) return;
  const xs = particleSet.x;
  const n = particleSet.count;
  for (let i = 0; i < n; i++) {
    const proj = view.project([xs[i * 3] * 1000, xs[i * 3 + 1] * 1000, xs[i * 3 + 2] * 1000]);
    if (!proj) continue;
    const cx = Math.round(proj.x), cy = Math.round(proj.y);
    if (cx < 1 || cx >= width - 1 || cy < 1 || cy >= height - 1) continue;
    const rad = Math.max(1, Math.min(2, Math.round(850 / Math.max(200, proj.z))));
    const v = 178 + ((i * 37) % 45);
    const dr = v, dg = v - 6, db = v - 16;
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (dx * dx + dy * dy > rad * rad) continue;
        const idx = (cy + dy) * width + (cx + dx);
        if (proj.z < depth[idx] + 3.0) {
          const out = idx * 4;
          const alpha = (dx === 0 && dy === 0) ? 0.78 : 0.40;
          data[out] = data[out] * (1 - alpha) + dr * alpha;
          data[out + 1] = data[out + 1] * (1 - alpha) + dg * alpha;
          data[out + 2] = data[out + 2] * (1 - alpha) + db * alpha;
        }
      }
    }
  }
}

function drawUsbCable({ data, depth, width, height, view, mousePose }) {
  if (!mousePose) return;
  const p0 = add3(mousePose.p, rotq(mousePose.q, [0, MOUSE.halfY, -0.004]));
  const p1 = MOUSE.cableAnchor;
  const mid = [(p0[0] + p1[0]) * 0.5 + 0.035, (p0[1] + p1[1]) * 0.5 + 0.02, Math.min(p0[2], p1[2]) + 0.004];
  let prev = null;
  for (let s = 0; s <= 28; s++) {
    const t = s / 28, u = 1 - t;
    const proj = view.project([
      (u * u * p0[0] + 2 * u * t * mid[0] + t * t * p1[0]) * 1000,
      (u * u * p0[1] + 2 * u * t * mid[1] + t * t * p1[1]) * 1000,
      (u * u * p0[2] + 2 * u * t * mid[2] + t * t * p1[2]) * 1000,
    ]);
    if (proj && prev) {
      const nPix = Math.max(1, Math.ceil(Math.hypot(proj.x - prev.x, proj.y - prev.y)));
      for (let k = 0; k <= nPix; k++) {
        const a = k / nPix;
        const x = Math.round(prev.x + (proj.x - prev.x) * a);
        const y = Math.round(prev.y + (proj.y - prev.y) * a);
        const z = prev.z + (proj.z - prev.z) * a;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const px = x + ox, py = y + oy;
            if (px < 0 || px >= width || py < 0 || py >= height) continue;
            const idx = py * width + px;
            if (z < depth[idx] + 4.0) {
              const out = idx * 4;
              const c = (ox === 0 && oy === 0) ? 46 : 30;
              data[out] = c; data[out + 1] = c; data[out + 2] = c + 4;
            }
          }
        }
      }
    }
    prev = proj;
  }
}

function drawKeycapHighlights({ data, depth, width, height, view, layout, frame, keys, pressedSet }) {
  for (const k of keys) {
    const pose = bodyPose(layout, frame, k.bodyId);
    if (!pose) continue;
    const proj = view.project([pose.p[0] * 1000, pose.p[1] * 1000, (pose.p[2] + k.hz + 0.0005) * 1000]);
    if (!proj) continue;
    const cx = Math.round(proj.x), cy = Math.round(proj.y);
    if (cx < 2 || cx >= width - 2 || cy < 2 || cy >= height - 2) continue;
    const isPressed = pressedSet && pressedSet.has(k.name);
    if (proj.z > depth[cy * width + cx] + 6.0) continue;
    const r = isPressed ? 90 : 210, g = isPressed ? 245 : 214, b = isPressed ? 160 : 220;
    const rad = isPressed ? 2 : 1;
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        const pIdx = (cy + dy) * width + (cx + dx);
        if (proj.z < depth[pIdx] + 6.0) {
          const o = pIdx * 4;
          const a = isPressed ? 0.75 : 0.35;
          data[o] = data[o] * (1 - a) + r * a;
          data[o + 1] = data[o + 1] * (1 - a) + g * a;
          data[o + 2] = data[o + 2] * (1 - a) + b * a;
        }
      }
    }
  }
}

function applyCameraOptics(data, width, height, { seed = 1, noiseSigma = 3.0, vignette = 0.14 } = {}) {
  const rng = mulberry32(seed);
  const cx = width / 2, cy = height / 2;
  const maxR2 = cx * cx + cy * cy;
  for (let y = 0; y < height; y++) {
    const dy = y - cy;
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const vig = 1.0 - vignette * ((dx * dx + dy * dy) / maxR2);
      const o = (y * width + x) * 4;
      const n = (rng() + rng() - 1.0) * noiseSigma;
      const r = data[o] * vig + n;
      const g = data[o + 1] * vig + n;
      const b = data[o + 2] * vig + n;
      data[o] = r > 255 ? 255 : r < 0 ? 0 : r;
      data[o + 1] = g > 255 ? 255 : g < 0 ? 0 : g;
      data[o + 2] = b > 255 ? 255 : b < 0 ? 0 : b;
    }
  }
}

export function synthesizeD435iDepth(depthMm, { seed = 7, minM = 0.15, maxM = 3.5, depthRel = 0.01 } = {}) {
  const rng = mulberry32(seed);
  const out = new Float32Array(depthMm.length);
  for (let i = 0; i < depthMm.length; i++) {
    const zm = depthMm[i] / 1000;
    if (!Number.isFinite(zm) || zm < minM || zm > maxM) {
      out[i] = 0.0;
    } else {
      const u = (rng() + rng() + rng() - 1.5) * 1.15;
      const sigma = depthRel * zm * zm / 2.0;
      out[i] = Math.max(minM, zm + u * sigma);
    }
  }
  return out;
}

export function resolveCamera({ cameraName, engine, frame, robot }) {
  if (cameraName === 'head_cam') {
    const mount = robot.cameraMount;
    const pose = bodyPose(engine.layout, frame, mount.bodyId);
    if (pose) {
      const worldOff = rotq(pose.q, mount.localPos);
      const atM = add3(pose.p, worldOff);
      const fwd = rotq(pose.q, mount.localForward);
      const up = rotq(pose.q, mount.localUp);
      return {
        camera: { at: scale3(atM, 1000), look_at: scale3(add3(atM, fwd), 1000), up, fov_deg: mount.fovDeg ?? 66 },
        excludeBodyId: mount.bodyId,
        isEgocentric: true,
      };
    }
  }
  if (cameraName === 'peripherals_cam') {
    return { camera: { at: [70, 50, 1070], look_at: [60, 290, 760], up: [0, 0, 1], fov_deg: 52 }, excludeBodyId: null, isEgocentric: false };
  }
  // Default: desk_overview — cinematic 3/4 studio view showing the full REAL CAD robot at the desk!
  return {
    camera: { at: [-680, -520, 1340], look_at: [10, 190, 860], up: [0, 0, 1], fov_deg: 52 },
    excludeBodyId: null,
    isEgocentric: false,
  };
}

export function renderWorkstationView({
  engine,
  frame,
  robot,
  keys,
  cache,
  boundCad = null,
  cameraName = 'head_cam',
  width = 320,
  height = 240,
  screenRgb = null,
  screenW = 0,
  screenH = 0,
  pressedSet = null,
  withDepth = false,
  opticsNoise = true,
  stepSeed = 1,
  glareStrength = 0.16,
  smudgeStrength = 0.08,
}) {
  const { camera, excludeBodyId, isEgocentric } = resolveCamera({ cameraName, engine, frame, robot });
  let meshes = sceneMeshes({ scene: engine.scene, layout: engine.layout, frame, cache });

  if (boundCad) {
    // Replace primitive proxy boxes/capsules with REAL manufacturer CAD triangle meshes!
    // Also hide invisible virtual camera mount blocks (q-cam, arm-cam-mast) so studio view stays realistic!
    meshes = meshes.filter(m => !boundCad.hiddenProxyIds.has(m.id) && m.id !== 'sim:q-cam' && m.id !== 'sim:arm-cam-mast');
    const cadMeshes = placeBoundCadMeshes(boundCad, engine, frame, isEgocentric ? excludeBodyId : null);
    // In egocentric head_cam, also hide head visor meshes so the D435i lens looks cleanly out!
    meshes.push(...(isEgocentric ? cadMeshes.filter(m => !m.id.includes('head_link') && !m.id.includes(':g1-head:')) : cadMeshes));
  } else {
    meshes = meshes.filter(m => m.id !== 'sim:q-cam' && m.id !== 'sim:arm-cam-mast' && (!excludeBodyId || m.id !== `sim:${excludeBodyId}`));
  }

  const rendered = renderScene(meshes, camera, {
    width,
    height,
    background: [0.11, 0.12, 0.14],
    light: [0.35, -0.55, 0.85],
    ambient: 0.34,
    clip: true,
  });

  const view = cameraOf(camera, width, height);
  const monitorPose = bodyPose(engine.layout, frame, 'monitor');
  const mousePose = bodyPose(engine.layout, frame, 'mouse');

  if (screenRgb && screenW > 0 && screenH > 0) {
    drawTexturedMonitorQuad({
      data: rendered.data, depth: rendered.depth, width, height, view,
      monitorPose, screenRgb, screenW, screenH, glareStrength, smudgeStrength,
    });
  }

  const dustSet = engine.particles?.[0]?.set ?? null;
  drawDustParticles({ data: rendered.data, depth: rendered.depth, width, height, view, particleSet: dustSet });
  drawUsbCable({ data: rendered.data, depth: rendered.depth, width, height, view, mousePose });
  drawKeycapHighlights({ data: rendered.data, depth: rendered.depth, width, height, view, layout: engine.layout, frame, keys, pressedSet });

  if (isEgocentric && opticsNoise) {
    applyCameraOptics(rendered.data, width, height, { seed: stepSeed * 7919 + 13 });
  }

  const rgb = new Uint8Array(width * height * 3);
  const rgba = rendered.data;
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    rgb[j] = rgba[i]; rgb[j + 1] = rgba[i + 1]; rgb[j + 2] = rgba[i + 2];
  }
  const depth = withDepth ? synthesizeD435iDepth(rendered.depth, { seed: stepSeed * 104729 + 7 }) : null;
  return { width, height, rgb, depth };
}
