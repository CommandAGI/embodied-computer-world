#!/usr/bin/env node
/**
 * Extracts ALL articulated robot device definitions from the CommandAGI Assets Library
 * (`working/home+user-commandagi+global/devices/<id>/definition.tsx`) into a compact,
 * self-contained MIT-licensed metadata + kinematics + dynamics catalog
 * (`embodied_computer_world/data/robots_catalog.json.gz`).
 *
 * Handles both single-channel (`id="joints"`) and multi-channel robots (such as
 * CommandAGI-Centaur-001 / DeskAssistant-002 with `left-arm`, `right-arm`, `neck`, `legs`),
 * converting `sts-steps` and `deg` joint limits cleanly to radians.
 *
 * No third-party meshes (STL/OBJ/GLB) are embedded — upstream mesh files are referenced
 * solely by their pinned GitHub URLs + SHA-256 digests for optional JIT download.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';

const DEVICES_DIR = process.argv[2] || process.env.COMMANDAGI_DEVICES_DIR || path.resolve('devices');
const OUT_FILE = process.argv[3] || path.resolve('embodied_computer_world/data/robots_catalog.json.gz');

function evalLiteral(expr) {
  return vm.runInNewContext(`(${expr})`, Object.create(null), { timeout: 250 });
}

function extractProp(src, propName) {
  const re = new RegExp(`(?:^|[\\s<])${propName}=`, 'm');
  const m = re.exec(src);
  if (!m) return undefined;
  let i = m.index + m[0].length;
  if (src[i] === '"') {
    let end = i + 1;
    while (end < src.length) {
      if (src[end] === '\\') { end += 2; continue; }
      if (src[end] === '"') return JSON.parse(src.slice(i, end + 1));
      end++;
    }
    return undefined;
  }
  if (src[i] !== '{') return undefined;
  let depth = 0, inStr = null, esc = false;
  const start = i + 1;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        const inner = src.slice(start, i).trim();
        try { return evalLiteral(inner); } catch { return undefined; }
      }
    }
  }
  return undefined;
}

/** Extract ALL `<channel ... />` blocks in a TSX definition file. */
function extractAllChannels(src) {
  const channels = [];
  let pos = 0;
  while (true) {
    const start = src.indexOf('<channel', pos);
    if (start < 0) break;
    let depth = 0, inStr = null, esc = false;
    let end = -1;
    for (let i = start; i < src.length; i++) {
      const ch = src[i];
      if (inStr) {
        if (esc) { esc = false; continue; }
        if (ch === '\\') { esc = true; continue; }
        if (ch === inStr) inStr = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      else if (depth === 0 && ch === '>' && i > start) { end = i + 1; break; }
    }
    if (end < 0) break;
    channels.push(src.slice(start, end));
    pos = end;
  }
  return channels;
}

function toRad(val, units) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  if (units === 'sts-steps') return ((val - 2048) * 2 * Math.PI) / 4096;
  if (units === 'deg' || units === 'degrees') return (val * Math.PI) / 180;
  return val;
}

function classifyRobot(id, name, joints, floating) {
  const s = `${id} ${name}`.toLowerCase();
  const dof = joints.length;
  const jNames = joints.map(j => (j.name || '').toLowerCase()).join(' ');
  const hasLegs = /hip|knee|ankle/.test(jNames);
  const hasArms = /shoulder|elbow|wrist/.test(jNames);
  const hasLeftAndRight = (/left/.test(jNames) && /right/.test(jNames)) || (/l_/.test(jNames) && /r_/.test(jNames));
  const hasFingers = /thumb|index|middle|ring|pinky|ffj|mfj|rfj|lfj|thj|finger|knuckle/.test(jNames);

  if (/hand|allegro|shadow|leap|inspire|dex3|ability|barrett|schunk.*svh|tesla.*hand|xhand|ability_hand/.test(s) && !hasLegs && !/shoulder/.test(jNames)) {
    return 'dexterous_hand';
  }
  if (/gripper|robotiq|2f85|2f140|3f|rg2|rg6|3fg|onrobot|wsg|ezgripper|panda.*hand|umi.*gripper/.test(s) && dof <= 8 && !hasArms) {
    return 'gripper';
  }
  if (/humanoid|centaur|deskassistant|assistant|g1|h1|apollo|optimus|atlas|digit|figure|gr1|gr2|talos|valkyrie|cassie|booster|t1|k1|adam|walker|nao|pepper|icub|jvrc|romeo|reem|hrp|berkeley.*humanoid|toddlerbot|op3|darwin|bruce|hector|biped/.test(s) || (hasLegs && hasArms)) {
    return 'humanoid';
  }
  if (/\b(quadruped|spot|go1|go2|a1|b1|b2|aliengo|anymal|barkour|mini.?cheetah|solo|hyq|laikago|littledog|opencat|bittle|pupper)\b/.test(s) || (hasLegs && !hasArms && floating)) {
    return 'quadruped';
  }
  if (/mobile|tidybot|lekiwi|xlerobot|stretch|fetch|tiago|hsr|pr2|ridgeback|husky|dingo|summit|mir\d|jackal|warthog|wheel|base.*arm|rover|agv/.test(s)) {
    return 'mobile_manipulator';
  }
  if (/dual|bimanual|aloha|duo|yumi|baxter|sawyer.*dual|reachy|openarm.*bimanual|bi.?arm|two.?arm/.test(s) || (hasArms && hasLeftAndRight && !hasLegs)) {
    return 'dual_arm';
  }
  if (hasFingers && dof >= 8 && !hasArms) {
    return 'dexterous_hand';
  }
  if (dof >= 4 && !floating) {
    return 'arm';
  }
  return 'other';
}

function summarizeHulls(hullsMm) {
  if (!Array.isArray(hullsMm) || hullsMm.length === 0) return null;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let count = 0;
  for (const hull of hullsMm) {
    if (!Array.isArray(hull)) continue;
    for (const pt of hull) {
      if (!Array.isArray(pt) || pt.length < 3) continue;
      const [x, y, z] = pt;
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      count++;
    }
  }
  if (count === 0) return null;
  return {
    min_mm: [+minX.toFixed(1), +minY.toFixed(1), +minZ.toFixed(1)],
    max_mm: [+maxX.toFixed(1), +maxY.toFixed(1), +maxZ.toFixed(1)],
  };
}

function roundArr(arr, digits = 4) {
  if (!Array.isArray(arr)) return null;
  return arr.map(v => (typeof v === 'number' && Number.isFinite(v) ? +v.toFixed(digits) : 0));
}

const dirs = readdirSync(DEVICES_DIR)
  .filter(d => statSync(path.join(DEVICES_DIR, d)).isDirectory())
  .sort();

const robots = [];
const catCounts = {};
let skippedNoJoints = 0;

for (const id of dirs) {
  const defPath = path.join(DEVICES_DIR, id, 'definition.tsx');
  if (!existsSync(defPath)) continue;
  const src = readFileSync(defPath, 'utf8');
  const chBlocks = extractAllChannels(src);

  const jointChannels = [];
  for (const chSrc of chBlocks) {
    const chJoints = extractProp(chSrc, 'joints');
    if (Array.isArray(chJoints) && chJoints.length > 0) {
      jointChannels.push({
        id: extractProp(chSrc, 'id') || 'joints',
        format: extractProp(chSrc, 'format') || null,
        units: extractProp(chSrc, 'units') || 'rad',
        joints: chJoints,
        dynamics: extractProp(chSrc, 'dynamics') || {},
        kinematics: extractProp(chSrc, 'kinematics') || null,
      });
    }
  }
  if (jointChannels.length === 0) { skippedNoJoints++; continue; }

  const name = extractProp(src, 'name') || id;
  const manufacturer = extractProp(src, 'manufacturer') || '';
  const modelNumber = extractProp(src, 'model_number') || '';
  const fidelity = extractProp(src, 'fidelity') || '';
  const productUrl = extractProp(src, 'product_url') || null;
  const source = extractProp(src, 'source') || null;
  const conversion = extractProp(src, 'conversion') || null;
  const model = extractProp(src, 'model') || null;
  const linksRaw = extractProp(src, 'links') || [];
  const topDynamics = extractProp(src.slice(0, src.indexOf('<channel') > 0 ? src.indexOf('<channel') : src.length), 'dynamics') || {};

  const multiChannel = jointChannels.length > 1;
  const seenNames = new Set();
  const joints = [];
  let floating = typeof topDynamics.floating === 'string' ? topDynamics.floating : null;
  const rawBodies = [];
  let kinematics = null;

  for (const ch of jointChannels) {
    const dynJoints = ch.dynamics.joints || {};
    if (!floating && typeof ch.dynamics.floating === 'string') floating = ch.dynamics.floating;
    if (!kinematics && ch.kinematics) kinematics = ch.kinematics;
    if (Array.isArray(ch.dynamics.bodies)) rawBodies.push(...ch.dynamics.bodies);
    if (Array.isArray(ch.dynamics.links)) rawBodies.push(...ch.dynamics.links);

    for (const j of ch.joints) {
      const dj = dynJoints[j.name] || {};
      let jName = String(j.name);
      if (multiChannel && (seenNames.has(jName) || ch.id !== 'joints')) {
        jName = `${ch.id}_${jName}`;
      }
      while (seenNames.has(jName)) jName += '_2';
      seenNames.add(jName);

      const range = Array.isArray(dj.range_rad) && dj.range_rad.length === 2
        ? dj.range_rad
        : [
            typeof j.min === 'number' ? toRad(j.min, ch.units) : -Math.PI,
            typeof j.max === 'number' ? toRad(j.max, ch.units) : Math.PI,
          ];
      const lo = Math.min(Number(range[0]), Number(range[1]));
      const hi = Math.max(Number(range[0]), Number(range[1]));
      const home = typeof j.home === 'number' && Number.isFinite(j.home)
        ? toRad(j.home, ch.units)
        : 0;
      joints.push({
        name: jName,
        raw_name: String(j.name),
        channel: ch.id,
        min: +lo.toFixed(4),
        max: +hi.toFixed(4),
        home: +Math.max(lo, Math.min(hi, home)).toFixed(4),
        kp: typeof dj.kp === 'number' && Number.isFinite(dj.kp) ? +dj.kp.toFixed(2) : null,
        kv: typeof dj.kv === 'number' && Number.isFinite(dj.kv) ? +dj.kv.toFixed(2) : null,
        armature: typeof dj.armature === 'number' && Number.isFinite(dj.armature) ? +dj.armature.toFixed(4) : null,
        damping: typeof dj.damping === 'number' && Number.isFinite(dj.damping) ? +dj.damping.toFixed(4) : null,
        friction: typeof dj.friction === 'number' && Number.isFinite(dj.friction) ? +dj.friction.toFixed(4) : null,
        max_torque_nm: typeof dj.max_torque_nm === 'number' && Number.isFinite(dj.max_torque_nm) ? +dj.max_torque_nm.toFixed(2) : null,
        max_velocity_rad_s: typeof (dj.max_velocity_rad_s ?? dj.max_speed_rad_s) === 'number' ? +(dj.max_velocity_rad_s ?? dj.max_speed_rad_s).toFixed(2) : null,
      });
    }
  }
  if (Array.isArray(topDynamics.bodies)) rawBodies.push(...topDynamics.bodies);

  // Map (channel, raw_name) -> canonical unique joint name so multi-channel links bind cleanly
  const jointNameMap = new Map();
  for (const j of joints) {
    jointNameMap.set(`${j.channel}:${j.raw_name}`, j.name);
    if (!jointNameMap.has(j.raw_name)) jointNameMap.set(j.raw_name, j.name);
  }

  const links = Array.isArray(linksRaw) ? linksRaw.map(l => {
    let joint = null;
    if (l.joint) {
      const chId = l.joint.channel || 'joints';
      const mapped = jointNameMap.get(`${chId}:${l.joint.name}`) || jointNameMap.get(l.joint.name) || String(l.joint.name);
      joint = {
        name: mapped,
        type: String(l.joint.type || 'revolute'),
        axis: roundArr(l.joint.axis || [0, 0, 1], 4),
        origin_mm: roundArr(l.joint.origin_mm || [0, 0, 0], 2),
        home: +(typeof l.joint.home === 'number' && Number.isFinite(l.joint.home) ? l.joint.home : 0).toFixed(4),
        units: l.joint.units || 'rad',
      };
    }
    return {
      node: String(l.node),
      parent: l.parent ? String(l.parent) : null,
      joint,
    };
  }) : [];

  const bodyByNode = new Map();
  for (const b of rawBodies) {
    const node = String(b.node || b.after || '');
    if (!node || bodyByNode.has(node)) continue;
    bodyByNode.set(node, {
      node,
      mass_kg: typeof b.mass_kg === 'number' && Number.isFinite(b.mass_kg) ? +b.mass_kg.toFixed(4) : 0.5,
      com_mm: roundArr(b.com_mm || [0, 0, 0], 2),
      inertia_kg_m2: roundArr(b.inertia_kg_m2 || [0.002, 0.002, 0.002, 0, 0, 0], 6),
      bbox_mm: summarizeHulls(b.hulls_mm),
    });
  }
  const bodies = [...bodyByNode.values()];

  const dimsMm = model && Array.isArray(model.dimensions_mm) ? roundArr(model.dimensions_mm, 1) : null;
  const category = classifyRobot(id, name, joints, floating);
  catCounts[category] = (catCounts[category] || 0) + 1;

  robots.push({
    id,
    name: String(name),
    manufacturer: String(manufacturer),
    model_number: String(modelNumber),
    category,
    dof: joints.length,
    floating,
    fidelity: String(fidelity),
    dimensions_mm: dimsMm,
    driver_format: jointChannels[0].format,
    product_url: productUrl,
    source: source ? {
      url: source.url || null,
      publisher: source.publisher || null,
      license: source.license || 'unknown',
      redistributable: Boolean(source.redistributable),
      format: source.format || null,
      file: source.file || null,
      sha256: source.sha256 || null,
    } : null,
    upstream_mjcf: conversion && conversion.base && conversion.mjcf ? {
      base: conversion.base,
      mjcf: conversion.mjcf,
      pose: conversion.pose || null,
      files: conversion.files || null,
    } : null,
    kinematics: kinematics ? {
      base_mm: roundArr(kinematics.base_mm || [0, 0, 0], 2),
      tip_mm: roundArr(kinematics.tip_mm || [0, 0, 0], 2),
    } : null,
    joints: joints.map(({ raw_name, ...rest }) => rest),
    links,
    bodies,
  });
}

const payload = {
  schema_version: 1,
  source_library: 'CommandAGI Assets Library',
  generated_at: new Date().toISOString().slice(0, 10),
  count: robots.length,
  categories: catCounts,
  robots,
};

mkdirSync(path.dirname(OUT_FILE), { recursive: true });
const json = JSON.stringify(payload);
const gz = gzipSync(Buffer.from(json, 'utf8'), { level: 9 });
writeFileSync(OUT_FILE, gz);
console.log(`Extracted ${robots.length} articulated robots (skipped ${skippedNoJoints} non-articulated devices)`);
console.log('Categories:', catCounts);
console.log('CommandAGI first-party:', robots.filter(r => r.id.startsWith('commandagi-')).map(r => `${r.id} (${r.dof} DoF, ${r.category})`));
console.log(`Raw JSON: ${(json.length / 1024 / 1024).toFixed(2)} MB → Gzip: ${(gz.length / 1024).toFixed(1)} KB → ${OUT_FILE}`);
