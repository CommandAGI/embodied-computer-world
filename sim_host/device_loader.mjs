/**
 * Clean, zero-dependency loader for CommandAGI `<device>...</device>` `.tsx` definitions,
 * manufacturer CAD `assets/model.glb` (via CommandAGI `parseGLB` + `nodeLooks`), and ONNX locomotion policies.
 */

import fs from 'node:fs';
import path from 'node:path';
import { parseGLB } from '../core/packages/domain/world/geometry.js';
import { nodeLooks } from '../core/packages/domain/world/sim-mesh.js';

const DEFAULT_DEVICES_DIRS = [
  process.env.ECW_COMMANDAGI_DEVICES_DIR,
  '/Users/jacob/Code/commandagi/working/home+user-commandagi+global/devices',
].filter(Boolean);

export function findDevicesRoot() {
  if (process.env.WORLDSIM_DISABLE_LOCAL_DEVICES === '1') return null;
  for (const dir of DEFAULT_DEVICES_DIRS) {
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) return dir;
  }
  return null;
}

/**
 * Scan balanced braces `{ ... }` starting at index `i` (where `src[i] === '{'`), skipping JS string literals.
 * Returns index of matching `}`.
 */
function findMatchingBrace(src, i) {
  let depth = 0;
  let str = null;
  for (let k = i; k < src.length; k++) {
    const ch = src[k];
    if (str) {
      if (ch === '\\') { k++; continue; }
      if (ch === str) str = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { str = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return k;
    }
  }
  throw Error('Unmatched brace in definition.tsx');
}

/**
 * Parse JSX attributes from a `<tag attr="val" attr2={{ ... }}>` opening tag header string.
 * Returns `{ attrs, endIndex, selfClosing }`.
 */
function parseOpenTag(src, startIdx) {
  let i = startIdx;
  while (i < src.length && /\s/.test(src[i])) i++;
  if (src[i] !== '<') throw Error(`Expected '<' at ${i}`);
  i++;
  const tagStart = i;
  while (i < src.length && /[A-Za-z0-9_-]/.test(src[i])) i++;
  const tag = src.slice(tagStart, i);

  const props = {};
  while (i < src.length) {
    while (i < src.length && /\s/.test(src[i])) i++;
    if (src[i] === '/' && src[i + 1] === '>') {
      return { tag, props, endIndex: i + 2, selfClosing: true };
    }
    if (src[i] === '>') {
      return { tag, props, endIndex: i + 1, selfClosing: false };
    }
    // Attribute name
    const nameStart = i;
    while (i < src.length && /[A-Za-z0-9_-]/.test(src[i])) i++;
    const name = src.slice(nameStart, i);
    while (i < src.length && /\s/.test(src[i])) i++;
    if (src[i] !== '=') {
      props[name] = true;
      continue;
    }
    i++; // skip '='
    while (i < src.length && /\s/.test(src[i])) i++;
    if (src[i] === '"' || src[i] === "'") {
      const q = src[i++];
      let raw = '';
      while (i < src.length && src[i] !== q) {
        if (src[i] === '\\') { raw += src[i] + src[i + 1]; i += 2; continue; }
        raw += src[i++];
      }
      i++; // skip closing quote
      props[name] = q === '"' ? JSON.parse(`"${raw}"`) : raw;
    } else if (src[i] === '{') {
      const closeIdx = findMatchingBrace(src, i);
      const expr = src.slice(i + 1, closeIdx);
      // Safe evaluation of pure JS data literal (`{...}`, `[...]`, `null`, numbers, booleans)
      props[name] = Function(`"use strict"; return (${expr});`)();
      i = closeIdx + 1;
    } else {
      throw Error(`Unexpected attribute value char '${src[i]}' for ${name}`);
    }
  }
  throw Error(`Unterminated tag <${tag}>`);
}

/**
 * Parse a CommandAGI `<device ...><channel ... /></device>` `.tsx` file into a runtime device definition object.
 */
export function parseDeviceTsx(tsxSource, id = 'device') {
  const devIdx = tsxSource.indexOf('<device');
  if (devIdx < 0) throw Error(`No <device> tag found in ${id}`);
  const root = parseOpenTag(tsxSource, devIdx);
  const channels = [];
  if (!root.selfClosing) {
    let i = root.endIndex;
    while (i < tsxSource.length) {
      const nextLt = tsxSource.indexOf('<', i);
      if (nextLt < 0) break;
      if (tsxSource.slice(nextLt, nextLt + 9) === '</device>') break;
      const child = parseOpenTag(tsxSource, nextLt);
      if (child.tag === 'channel') channels.push(child.props);
      i = child.endIndex;
    }
  }
  return { id, ...root.props, channels };
}

/**
 * Transform parsed GLB meshes (positions in mm, unit-local rest frame) by a world placement `{ at, yaw }` (metres, rad)
 * to produce the exact input `nodeLooks(bodies, placed)` expects!
 */
export function placeGlbMeshes(glbMeshes, { at = [0, 0, 0], yaw = 0 } = {}) {
  const cs = Math.cos(yaw);
  const sn = Math.sin(yaw);
  const ax = at[0] * 1000;
  const ay = at[1] * 1000;
  const az = at[2] * 1000;
  return glbMeshes.map(m => {
    const P = m.positions;
    const N = m.normals;
    const positions = new Float32Array(P.length);
    const normals = N ? new Float32Array(N.length) : null;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      positions[i] = ax + cs * x - sn * y;
      positions[i + 1] = ay + sn * x + cs * y;
      positions[i + 2] = az + z;
      if (normals) {
        const nx = N[i], ny = N[i + 1], nz = N[i + 2];
        normals[i] = cs * nx - sn * ny;
        normals[i + 1] = sn * nx + cs * ny;
        normals[i + 2] = nz;
      }
    }
    return { ...m, positions, normals };
  });
}

/**
 * Load a full local CommandAGI device (`definition.tsx`, `assets/model.glb`, and optional `policies/walk.onnx`).
 * Returns `null` if the local device folder is not available on this machine.
 */
export function loadLocalCommandAGIDevice(deviceSlug, devicesRoot = findDevicesRoot()) {
  if (!devicesRoot) return null;
  const devDir = path.join(devicesRoot, deviceSlug);
  const defPath = path.join(devDir, 'definition.tsx');
  if (!fs.existsSync(defPath)) return null;

  const definition = parseDeviceTsx(fs.readFileSync(defPath, 'utf8'), `${deviceSlug}/definition.tsx`);
  const glbPath = path.join(devDir, 'assets', definition.model?.file || 'model.glb');
  let glbMeshes = null;
  if (fs.existsSync(glbPath)) {
    const buf = fs.readFileSync(glbPath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    glbMeshes = parseGLB(ab, deviceSlug === 'human-avatar' ? { scenes: 'all' } : undefined);
  }

  // Locate walk.onnx (unitree-g1-dex3 shares unitree-g1's locomotion policy)
  let walkOnnxBytes = null;
  const policyCandidates = [
    path.join(devDir, 'policies', 'walk.onnx'),
    deviceSlug.startsWith('unitree-g1') ? path.join(devicesRoot, 'unitree-g1', 'policies', 'walk.onnx') : null,
  ].filter(Boolean);
  for (const p of policyCandidates) {
    if (fs.existsSync(p)) {
      walkOnnxBytes = new Uint8Array(fs.readFileSync(p));
      break;
    }
  }

  return {
    slug: deviceSlug,
    dir: devDir,
    definition,
    glbMeshes,
    walkOnnxBytes,
    buildBodyLooks(bodies, unitId, placement) {
      if (!glbMeshes) return new Map();
      const placed = placeGlbMeshes(glbMeshes, placement);
      return nodeLooks(bodies, uid => (uid === unitId ? placed : null));
    },
  };
}
