// Pre-shift inspection. The CommandAGI hall owns the operating schedules.
// Recreate logistics-layout.json with scripts/workbench/cad/logistics-inspection.mjs
// in CommandAGI. No evaluation of TSX or replay of its humanoid harnesses.
import { finishAisle } from './pick-aisle.mjs';
import { readFileSync } from 'node:fs';
import { buildFlagship } from '../core/packages/domain/world/flagship.js';
import { installLift } from '../core/packages/domain/world/warehouse-equipment.js';
import { tagBodyMaterial } from '../core/packages/domain/world/physical-integrity-audit.js';
import { extrudeSketch, sketchRect, mergeMeshes } from '../core/packages/domain/world/parametric-cad.js';
const layout = JSON.parse(readFileSync(new URL('./logistics-layout.json', import.meta.url)));
// Centre the operating terminal in the hall. Elevations stay relative to the slab.
const local = ([x, y, z]) => [x - 20, y - 13, z];
const metal = { metalness: 0.56, roughness: 0.43 };
const blue = [0.11, 0.29, 0.54],
  orange = [0.89, 0.47, 0.13],
  silver = [0.43, 0.47, 0.5];
const block = (x, y, z, w, d, h) =>
  extrudeSketch({ outer: sketchRect(x, y, w, d, 0.002, 2), depth: h, z0: z, bevel: 0.0007 });
const part = (local, color, material = metal) => ({ local, color, material });

function bin() {
  // The moulded lip and reinforcing ribs meet the nominal outer dimensions.
  const ring = (w, d, h, z, t) =>
    extrudeSketch({
      outer: sketchRect(0, 0, w, d, 0.012, 3),
      holes: [sketchRect(0, 0, w - 2 * t, d - 2 * t, 0.008, 3)],
      depth: h,
      z0: z,
      bevel: 0.0008,
    });
  const mesh = [
    block(0, 0, -0.127, 0.488, 0.388, 0.009),
    ring(0.488, 0.388, 0.231, -0.118, 0.006),
    ring(0.506, 0.406, 0.014, 0.113, 0.015),
    ring(0.504, 0.404, 0.012, -0.125, 0.008),
  ];
  for (const sign of [-1, 1]) {
    for (let i = -3; i <= 3; i++) mesh.push(block(i * 0.071, sign * 0.198, -0.113, 0.005, 0.008, 0.226));
    for (const y of [-0.145, -0.093, 0.093, 0.145])
      mesh.push(block(sign * 0.248, y, -0.113, 0.008, 0.005, 0.226));
  }
  return [
    part(mergeMeshes(mesh), blue, { roughness: 0.48 }),
    part(block(-0.245, 0, 0.016, 0.002, 0.134, 0.058), [0.83, 0.84, 0.79], { roughness: 0.81 }),
  ];
}

function bench({ hx, hy, hz }) {
  const legs = [];
  for (const x of [hx - 0.05, 0.05 - hx])
    for (const y of [hy - 0.05, 0.05 - hy]) legs.push(block(x, y, -hz, 0.055, 0.055, 2 * hz - 0.045));
  return [
    part(mergeMeshes(legs), silver),
    part(block(0, 0, hz - 0.045, 2 * hx, 2 * hy, 0.045), [0.63, 0.46, 0.28], { surface: 'wood' }),
  ];
}

function crew(ws) {
  const byId = new Map(ws.bodies.map((b) => [b.id, b]));
  const nearest = (at, regex) =>
    ws.bodies
      .filter((b) => regex.test(b.id))
      .sort((a, b) => {
        const d = (p) => Math.hypot(at[0] - p.at[0], at[1] - p.at[1]);
        return d(a) - d(b);
      })[0];
  for (const worker of layout.workers) {
    const { id, role, vehicle } = worker;
    const at = local(worker.at);
    // Seat coordinates describe a mounted driver. During inspection the
    // operator stands on the slab behind the counterweight.
    if (id.startsWith('driver-')) {
      at[1] -= 1.58;
      at[2] = 0;
    }
    const look = {
      ...worker.look,
      footwear: 'boots',
      outfit: 'jacket_jeans',
      hair_style: worker.look.body === 'feminine' ? 'high_bun' : 'crop',
    };
    const pick = role === 'picker';
    if (pick && worker.look.sleeves === 'short') {
      look.outfit = 'crew_tee_jeans';
      look.top = [0.96, 0.49, 0.09];
    }
    const upper = pick && worker.look.sleeves === 'short';
    const rack = upper ? /^tote-\d+-3$/ : /^tote-\d+-2$/;
    const target =
      byId.get(vehicle + '-chassis') ??
      nearest(
        at,
        pick
          ? rack
          : role === 'packer'
            ? /^bench-/
            : at[2] < 0
              ? /^wall-south/
              : /^kit-panel|^charger-|^kit-part|^monitor$/,
      );
    const yaw = Math.atan2(target.at[1] - at[1], target.at[0] - at[0]);
    const goals = [];
    if (pick) {
      // Read labels at eye level from the aisle. The lower stock requires
      // moving up to the bay. Aim for its front label, not the bin centre.
      const [x, y, z] = target.at;
      if (!upper) {
        const stand = [x + 0.36, y - 0.3 - 0.49, z];
        goals.push({ id: id + '-approach', kind: 'approach_station', priority: 1, targetPos: stand });
        goals.push({
          id: id + '-label',
          kind: 'reach',
          priority: 0.82,
          targetPos: [x, y - 0.246, z + 0.045],
        });
      }
    }
    goals.push({
      id: id + '-inspect',
      kind: 'inspect_target',
      priority: 0.8,
      targetId: target.id,
      targetPos: [...target.at],
    });
    const h = { id, at, yaw, look };
    ws.humans.push(h);
    ws.humanAgents.push({ ...h, name: id, role, goals });
  }
}

export function buildInspection(opts, forklift) {
  const boxes = layout.boxes
    .filter((b) => b.id === 'floor')
    .map(({ id, at, shape: s }) => ({ id, at: local(at), size: [2 * s.hx, 2 * s.hy, 2 * s.hz] }));
  const ws = buildFlagship(
    { name: 'warehouse', boxes, racks: [], people: [], props: [], units: [] },
    { ...opts, includeHumans: false },
  );
  ws.preset = 'logistics-hall';
  ws.meta = {
    ...ws.meta,
    preset: ws.preset,
    flagship: { name: ws.preset, phase: 'pre-shift inspection', rackCount: layout.racks.length },
  };
  const add = (body, material, looks) => {
    tagBodyMaterial(body, material);
    ws.bodies.push(body);
    if (looks) ws.cadBodyLooks.set(body.id, looks);
  };
  const fixed = (id, at, [w, d, h], color, looks) =>
    add(
      {
        id,
        at,
        shape: { type: 'box', hx: w / 2, hy: d / 2, hz: h / 2 },
        color,
        type: 'fixed',
        friction: 0.6,
      },
      'steel_s235',
      looks,
    );
  fixed('hall-ceiling', [0, 0, 8.05], [40.6, 26.6, 0.1], [0.72, 0.74, 0.75]);
  // The emitting panels hang from paired rods which terminate at the roof.
  // Capture reads the emitter dimensions from the same panel bodies.
  for (const x of [-15, -5, 5, 15])
    for (const y of [-9, 0, 9]) {
      const id = 'high-bay-' + (x + 15) + '-' + (y + 9);
      const led = [0.94, 0.97, 1];
      fixed(id, [x, y, 6.85], [4.8, 0.76, 0.1], led, [
        part(block(0, 0, -0.026, 4.8, 0.76, 0.076), silver),
        part(block(0, 0, -0.05, 4.76, 0.72, 0.024), led, { emissive: led, emissiveIntensity: 24 }),
      ]);
      for (const side of [-1, 1])
        fixed(
          'hanger-' + id + '-' + (side > 0 ? 'r' : 'l'),
          [x + side * 2, y, 7.45],
          [0.019, 0.019, 1.1],
          silver,
        );
    }
  const tote = bin();
  for (const source of layout.boxes) {
    const { id } = source;
    if (id === 'floor') continue;
    const at = local(source.at);
    const isBin = /^(reserve-|tote-|kit-part)/.test(id);
    const table = /bench|table/.test(id);
    const color = isBin ? blue : table ? silver : [0.68, 0.69, 0.68];
    const b = { ...source, at, color };
    if (isBin) b.type = 'dynamic';
    add(b, isBin ? 'abs_plastic' : 'steel_s235', isBin ? tote : table ? bench(b.shape) : null);
    if (id.startsWith('charger-') || id === 'kit-panel') {
      const height = at[2] - b.shape.hz;
      fixed(id + '-post', [at[0], at[1], height / 2], [0.078, 0.078, height], silver);
    }
  }
  for (const rack of layout.racks) {
    const origin = local(rack.at);
    layout.rackPieces.forEach(({ at, size }, i) => {
      const [w, d, h] = size;
      const color = i < 5 ? orange : blue;
      fixed(
        rack.id + '-' + i,
        at.map((v, k) => v + origin[k]),
        size,
        color,
        [part(block(0, 0, -h / 2, w, d, h), color)],
      );
    });
  }
  finishAisle(
    ws,
    layout.racks.map((r) => local(r.at)),
    fixed,
  );
  for (const truck of layout.trucks)
    installLift(ws, forklift, { ...truck, at: local(truck.at) }, { stagedLoad: false });
  ws.humanPolicies = [];
  if (opts.includeHumans !== false) crew(ws);
  ws.cameraPresets.hall_cam = { eye: [4.41, 8.08, 1.6], target: [8.15, 11.5, 1.1], fovDeg: 60 };
  return ws;
}
