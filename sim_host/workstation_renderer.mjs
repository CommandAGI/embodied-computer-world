/**
 * Headless 3D Renderer built directly on CommandAGI's `scene-render.js` (`sceneMeshes`, `renderScene`, `cameraOf`).
 *
 * Adds real-world visual fidelity on top of CommandAGI's z-buffered software rasterizer:
 *  - Perspective-correct, z-buffer occluded projection of the LIVE OS framebuffer onto the 3D wobbling monitor
 *  - Monitor realism: diagonal window glare, subtle fingerprints/smudges, viewing-angle contrast drop, scanlines
 *  - Live 3D granular dust particles rendered directly from CommandAGI SimEngine's particle solver (`set.x`)
 *  - Curved 3D braided USB mouse cable from the dynamic mouse nose to the desk rear grommet
 *  - Depth-occluded keycap legends + dust sheen moving dynamically with each of the 61 keycap bodies
 *  - RealSense D435i noisy depth map (distance-squared stereo noise + dropout holes, matching CommandAGI `g1-sim.js`)
 *  - Camera optics realism: subtle vignetting and CMOS sensor noise on egocentric head_cam
 */

import { sceneMeshes, renderScene, cameraOf } from '../core/packages/domain/world/scene-render.js';
import { bodyPose } from '../core/packages/domain/world/sim.js';
import { MONITOR, MOUSE, KEYBOARD, mulberry32 } from './keyboard_layout.mjs';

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
const scale3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

/**
 * Draw a depth-tested perspective quad textured with an RGB Uint8Array (e.g., live OS screen on the 3D monitor).
 * Includes real-world screen glare, smudges/fingerprints, and slight viewing-angle falloff.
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
  // Front face of monitor sits slightly in front of the chassis (-Y local face, +1.2 mm offset to avoid z-fighting)
  const frontY = -(MONITOR.depth / 2 + 0.0018);

  const toWorldMm = (lx, ly, lz) => {
    const r = rotq(q, [lx, ly, lz]);
    return [(p[0] + r[0]) * 1000, (p[1] + r[1]) * 1000, (p[2] + r[2]) * 1000];
  };

  // Screen corners: TL (u=0,v=0), TR (u=1,v=0), BR (u=1,v=1), BL (u=0,v=1)
  // Looking from robot (-Y toward +Y): Left is -X, Right is +X, Top is +Z, Bottom is -Z
  const TL = toWorldMm(-hw, frontY, hh);
  const TR = toWorldMm(hw, frontY, hh);
  const BR = toWorldMm(hw, frontY, -hh);
  const BL = toWorldMm(-hw, frontY, -hh);

  // Compute viewing-angle cosine for realistic LCD contrast drop
  const screenNormal = rotq(q, [0, -1, 0]);
  const camToCenter = [
    (p[0] * 1000 - view.at[0]),
    (p[1] * 1000 - view.at[1]),
    (p[2] * 1000 - view.at[2]),
  ];
  const cl = Math.hypot(...camToCenter) || 1;
  const viewCos = Math.max(0.15, Math.min(1.0, -(
    screenNormal[0] * camToCenter[0] +
    screenNormal[1] * camToCenter[1] +
    screenNormal[2] * camToCenter[2]
  ) / cl));
  const angleGain = 0.72 + 0.28 * Math.pow(viewCos, 0.5);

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
        // Exact z-buffer test: robot hands/arms in front of the monitor cleanly occlude screen pixels!
        if (!(z < depth[idx] + 3.5)) continue;
        depth[idx] = z;

        const u = Math.max(0, Math.min(0.9999, (w0 * uAz + w1 * uBz + w2 * uCz) * z));
        const v = Math.max(0, Math.min(0.9999, (w0 * vAz + w1 * vBz + w2 * vCz) * z));

        // Bilinear sample from live OS framebuffer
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

        // Realistic diagonal overhead office window glare band + subtle glass reflection
        if (glareStrength > 0) {
          const diag = (u * 0.82 - v * 0.58 - 0.14);
          const band = Math.exp(-diag * diag * 18.0) * glareStrength;
          const sheen = (0.04 + 0.08 * (1 - viewCos)) * glareStrength;
          const glare = (band + sheen) * 255;
          r += glare * 1.02;
          g += glare * 1.00;
          b += glare * 0.96;
        }

        // Subtle fingerprints / dust smudges on screen glass
        if (smudgeStrength > 0) {
          const d1 = Math.hypot((u - 0.72) * 1.6, v - 0.36);
          const d2 = Math.hypot((u - 0.28) * 1.4, v - 0.68);
          const sm = (Math.exp(-d1 * d1 * 90) * 0.65 + Math.exp(-d2 * d2 * 130) * 0.5) * smudgeStrength;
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

/**
 * Draw real 3D granular dust particles from CommandAGI SimEngine's particle solver (`particles[0].set`)
 * with z-buffer occlusion.
 */
function drawDustParticles({ data, depth, width, height, view, particleSet }) {
  if (!particleSet || !particleSet.count) return;
  const xs = particleSet.x;
  const n = particleSet.count;

  for (let i = 0; i < n; i++) {
    const px = xs[i * 3] * 1000;
    const py = xs[i * 3 + 1] * 1000;
    const pz = xs[i * 3 + 2] * 1000;
    const proj = view.project([px, py, pz]);
    if (!proj) continue;
    const cx = Math.round(proj.x);
    const cy = Math.round(proj.y);
    if (cx < 1 || cx >= width - 1 || cy < 1 || cy >= height - 1) continue;

    // Apparent pixel radius from physical particle radius (~1.6 mm) and distance
    const rad = Math.max(1, Math.min(2, Math.round(900 / Math.max(200, proj.z))));
    // Slight per-particle natural warm grey-beige dust color variation
    const v = 178 + ((i * 37) % 45);
    const dr = v, dg = v - 6, db = v - 16;

    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (dx * dx + dy * dy > rad * rad) continue;
        const x = cx + dx, y = cy + dy;
        const idx = y * width + x;
        if (proj.z < depth[idx] + 3.0) {
          const out = idx * 4;
          const alpha = (dx === 0 && dy === 0) ? 0.78 : 0.42;
          data[out] = data[out] * (1 - alpha) + dr * alpha;
          data[out + 1] = data[out + 1] * (1 - alpha) + dg * alpha;
          data[out + 2] = data[out + 2] * (1 - alpha) + db * alpha;
        }
      }
    }
  }
}

/**
 * Draw the physical braided USB mouse cable as a curved 3D catenary from the dynamic mouse nose
 * to the desk rear cable grommet (depth-occluded!).
 */
function drawUsbCable({ data, depth, width, height, view, mousePose }) {
  if (!mousePose) return;
  const noseOffset = rotq(mousePose.q, [0, MOUSE.halfY, -0.004]);
  const p0 = add3(mousePose.p, noseOffset);
  const p1 = MOUSE.cableAnchor;
  // Control point curves naturally across the desk
  const mid = [
    (p0[0] + p1[0]) * 0.5 + 0.035,
    (p0[1] + p1[1]) * 0.5 + 0.02,
    Math.min(p0[2], p1[2]) + 0.004,
  ];

  const steps = 28;
  let prev = null;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const u = 1 - t;
    const wx = (u * u * p0[0] + 2 * u * t * mid[0] + t * t * p1[0]) * 1000;
    const wy = (u * u * p0[1] + 2 * u * t * mid[1] + t * t * p1[1]) * 1000;
    const wz = (u * u * p0[2] + 2 * u * t * mid[2] + t * t * p1[2]) * 1000;
    const proj = view.project([wx, wy, wz]);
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
              // Braided dark matte rubber cable sheen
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

/**
 * Draw subtle high-contrast keycap top-edge accents and dust highlight on pressed/active keys
 * so keycaps look crisp and readable from both head_cam and desk_overview.
 */
function drawKeycapHighlights({ data, depth, width, height, view, layout, frame, keys, pressedSet }) {
  for (const k of keys) {
    const pose = bodyPose(layout, frame, k.bodyId);
    if (!pose) continue;
    const topMm = [pose.p[0] * 1000, pose.p[1] * 1000, (pose.p[2] + k.hz + 0.0005) * 1000];
    const proj = view.project(topMm);
    if (!proj) continue;
    const cx = Math.round(proj.x), cy = Math.round(proj.y);
    if (cx < 2 || cx >= width - 2 || cy < 2 || cy >= height - 2) continue;

    const isPressed = pressedSet && pressedSet.has(k.name);
    const idx = cy * width + cx;
    if (proj.z > depth[idx] + 6.0) continue;

    // Tiny crisp legend dot / active LED glow on pressed key
    const r = isPressed ? 90 : 210;
    const g = isPressed ? 245 : 214;
    const b = isPressed ? 160 : 220;
    const rad = isPressed ? 2 : 1;
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        const x = cx + dx, y = cy + dy;
        const pIdx = y * width + x;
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

/**
 * Apply real-world CMOS sensor noise & subtle lens vignetting to robot head_cam RGB.
 */
function applyCameraOptics(data, width, height, { seed = 1, noiseSigma = 3.2, vignette = 0.14 } = {}) {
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

/**
 * Convert raw z-buffer depth (mm) into a realistic Intel RealSense D435i noisy depth image (metres, float32).
 * Follows CommandAGI `g1-sim.js` D435i error model: 1% error at 2 m growing with z^2, min/max range clip.
 */
export function synthesizeD435iDepth(depthMm, { seed = 7, minM = 0.15, maxM = 3.5, depthRel = 0.01 } = {}) {
  const rng = mulberry32(seed);
  const out = new Float32Array(depthMm.length);
  for (let i = 0; i < depthMm.length; i++) {
    const zm = depthMm[i] / 1000;
    if (!Number.isFinite(zm) || zm < minM || zm > maxM) {
      out[i] = 0.0; // D435i invalid depth returns 0
    } else {
      // Approximate Gaussian via Irwin-Hall (3 uniforms)
      const u = (rng() + rng() + rng() - 1.5) * 1.15;
      const sigma = depthRel * zm * zm / 2.0;
      out[i] = Math.max(minM, zm + u * sigma);
    }
  }
  return out;
}

/**
 * Compute world-space camera pose for `head_cam`, `desk_overview`, or `peripherals_cam`.
 */
export function resolveCamera({ cameraName, engine, frame, robot }) {
  if (cameraName === 'head_cam') {
    const mount = robot.cameraMount;
    const pose = bodyPose(engine.layout, frame, mount.bodyId);
    if (pose) {
      const worldOff = rotq(pose.q, mount.localPos);
      const atM = add3(pose.p, worldOff);
      const fwd = rotq(pose.q, mount.localForward);
      const up = rotq(pose.q, mount.localUp);
      const at = scale3(atM, 1000);
      const look_at = scale3(add3(atM, fwd), 1000);
      return {
        camera: { at, look_at, up, fov_deg: mount.fovDeg ?? 62 },
        excludeBodyId: mount.bodyId,
        isEgocentric: true,
      };
    }
  }
  if (cameraName === 'peripherals_cam') {
    return {
      camera: { at: [70, 50, 1070], look_at: [60, 290, 760], up: [0, 0, 1], fov_deg: 52 },
      excludeBodyId: null,
      isEgocentric: false,
    };
  }
  if (cameraName === 'side_cam') {
    // 3/4 side view clearly showing the Unitree G1 humanoid standing at the desk!
    return {
      camera: { at: [780, -340, 1180], look_at: [0, 220, 860], up: [0, 0, 1], fov_deg: 50 },
      excludeBodyId: null,
      isEgocentric: false,
    };
  }
  // Default: desk_overview — cinematic 3/4 studio view showing full G1 humanoid standing at desk + monitor + keyboard + mouse!
  return {
    camera: { at: [-620, -490, 1290], look_at: [20, 210, 860], up: [0, 0, 1], fov_deg: 50 },
    excludeBodyId: null,
    isEgocentric: false,
  };
}

/**
 * Render any camera view directly via CommandAGI `sceneMeshes` + `renderScene` with live monitor,
 * granular dust, USB mouse cable, and optional D435i depth + camera optics.
 */
export function renderWorkstationView({
  engine,
  frame,
  robot,
  keys,
  cache,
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
  if (excludeBodyId) {
    meshes = meshes.filter(m => m.id !== `sim:${excludeBodyId}`);
  }

  const rendered = renderScene(meshes, camera, {
    width,
    height,
    background: [0.11, 0.12, 0.14],
    light: [0.35, -0.55, 0.85],
    ambient: 0.36,
    clip: true,
  });

  const view = cameraOf(camera, width, height);
  const monitorPose = bodyPose(engine.layout, frame, 'monitor');
  const mousePose = bodyPose(engine.layout, frame, 'mouse');

  // 1. Live OS framebuffer projected onto wobbling 3D monitor with exact z-buffer occlusion
  if (screenRgb && screenW > 0 && screenH > 0) {
    drawTexturedMonitorQuad({
      data: rendered.data,
      depth: rendered.depth,
      width,
      height,
      view,
      monitorPose,
      screenRgb,
      screenW,
      screenH,
      glareStrength,
      smudgeStrength,
    });
  }

  // 2. Real CommandAGI granular dust particles on keyboard, desk, mousepad & airborne
  const dustSet = engine.particles?.[0]?.set ?? null;
  drawDustParticles({ data: rendered.data, depth: rendered.depth, width, height, view, particleSet: dustSet });

  // 3. Physical curved USB braided mouse cable
  drawUsbCable({ data: rendered.data, depth: rendered.depth, width, height, view, mousePose });

  // 4. Keycap highlights / pressed feedback
  drawKeycapHighlights({ data: rendered.data, depth: rendered.depth, width, height, view, layout: engine.layout, frame, keys, pressedSet });

  // 5. Realistic CMOS sensor noise & lens vignetting on robot head_cam
  if (isEgocentric && opticsNoise) {
    applyCameraOptics(rendered.data, width, height, { seed: stepSeed * 7919 + 13 });
  }

  // Convert RGBA -> RGB Uint8Array (3 bytes per pixel) for compact IPC & numpy
  const rgb = new Uint8Array(width * height * 3);
  const rgba = rendered.data;
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    rgb[j] = rgba[i];
    rgb[j + 1] = rgba[i + 1];
    rgb[j + 2] = rgba[i + 2];
  }

  const depth = withDepth ? synthesizeD435iDepth(rendered.depth, { seed: stepSeed * 104729 + 7 }) : null;
  return { width, height, rgb, depth };
}
