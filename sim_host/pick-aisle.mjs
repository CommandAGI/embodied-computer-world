// Architectural finishes registered to the actual slab, north wall and rack
// centres. Thin paint, trim and sign faces do not add collision bodies.
import {
  extrudeSketch,
  sketchRect,
  mergeMeshes,
  sweepTube,
  transformMesh,
} from '../core/packages/domain/world/parametric-cad.js';
import { shapeMesh } from '../core/packages/domain/world/sim-mesh.js';

const orange = [0.95, 0.54, 0.1],
  ink = [0.105, 0.16, 0.2],
  steel = [0.46, 0.5, 0.54];
const paint = { roughness: 0.56 },
  metal = { metalness: 0.65, roughness: 0.44 };
const tile = (x, y, z, w, d, h) =>
  extrudeSketch({ outer: sketchRect(x, y, w, d, Math.min(0.002, w / 6, d / 6), 2), z0: z, depth: h });
const group = (meshes, color, material = paint) => ({ local: mergeMeshes(meshes), color, material });
const strokes = ['abcedf', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgecd', 'abc', 'abcdefg', 'abcdfg'];
function digit(x, n) {
  const bars = {
    a: [0, 0.216, 0.094, 0.02],
    g: [0, 0.108, 0.094, 0.02],
    d: [0, 0, 0.094, 0.02],
    b: [0.057, 0.127, 0.02, 0.09],
    c: [0.057, 0.019, 0.02, 0.09],
    e: [-0.057, 0.019, 0.02, 0.09],
    f: [-0.057, 0.127, 0.02, 0.09],
  };
  return [...strokes[n]].map((s) => {
    const [dx, z, w, h] = bars[s];
    return tile(x + dx, -0.148, -1.7 + z, w, 0.002, h);
  });
}

export function finishAisle(ws, racks, fixed) {
  const body = (id) => ws.bodies.find((b) => b.id === id);
  const base = (b) => ({ local: shapeMesh(b.shape), color: b.color });
  const floor = body('floor'),
    north = body('wall-north'),
    east = body('wall-east');
  const slab = floor.shape.hz;
  const marks = [],
    panels = [],
    signs = [],
    labels = [],
    stripes = [],
    brackets = [];
  const west = racks[0][0] - 0.7,
    eastEnd = racks.at(-1)[0] + 0.7;
  const width = eastEnd - west,
    x0 = west + width / 2;
  const edge = racks[0][1] - 0.4;
  for (const y of [edge, edge - 2.17]) marks.push(tile(x0, y, slab, width, 0.065, 0.00018));
  for (const [i, [x, y]] of racks.entries()) {
    // Station numbers follow the same 1-based order as the pick addresses.
    signs.push(tile(x, -0.126, -1.765, 0.64, 0.042, 0.37));
    stripes.push(tile(x - 0.279, -0.148, -1.753, 0.058, 0.002, 0.346));
    labels.push(...digit(x - 0.069, 0), ...digit(x + 0.114, i + 1));
    marks.push(
      tile(x - 0.675, y, slab, 0.055, 0.73, 0.00018),
      tile(x + 0.675, y, slab, 0.055, 0.73, 0.00018),
    );
  }
  for (let i = 0; i < 16; i++) marks.push(tile(17.45, 8.1 + i * 0.285, slab, 1, 0.132, 0.00018));
  for (let i = 0; i < 40; i++) {
    const x = i - 19.5;
    panels.push(tile(x, -0.108, -2.79, 0.994, 0.016, 6.79));
    for (let j = -2; j <= 2; j++) panels.push(tile(x + j * 0.19, -0.123, -2.79, 0.028, 0.014, 6.79));
    if (i % 2 === 0) brackets.push(tile(x, -0.175, -1.075, 0.051, 0.116, 0.065));
  }
  const conduit = [-0.97, -0.876].map((z) =>
    sweepTube({
      points: [
        [-19.99, -0.202, z],
        [19.99, -0.202, z],
      ],
      radius: 0.034,
      sides: 12,
    }),
  );
  const trim = [tile(0, -0.118, -4, 40, 0.036, 0.135), tile(0, -0.122, -2.88, 40, 0.044, 0.083)];
  ws.cadBodyLooks.set(north.id, [
    base(north),
    group(panels, [0.8, 0.81, 0.8]),
    group([tile(0, -0.11, -4, 40, 0.02, 1.21)], [0.29, 0.38, 0.43]),
    group(trim, ink),
    group(signs, ink),
    group(labels, [0.985, 0.98, 0.93]),
    group(stripes, orange),
  ]);
  // Utilities project past the wall. Give the bracketed run a distinct
  // contact envelope, centred on its own bounds.
  const service = [0, -0.1765, -0.9585];
  const fittings = [group(brackets, steel, metal), group(conduit, [0.74, 0.17, 0.08])];
  fixed(
    'north-service-run',
    north.at.map((v, i) => v + service[i]),
    [39.98, 0.119, 0.233],
    steel,
    fittings.map((p) => ({ ...p, local: transformMesh(p.local, { at: service.map((x) => -x) }) })),
  );
  const ribs = [];
  for (let i = -12; i <= 12; i++) ribs.push(tile(-0.113, i, -2.79, 0.026, 0.038, 6.79));
  ws.cadBodyLooks.set(east.id, [
    base(east),
    group(ribs, steel, metal),
    group([tile(-0.114, 0, -4, 0.028, 26, 1.21)], [0.29, 0.38, 0.43]),
    group([tile(-0.119, 0, -2.88, 0.038, 26, 0.083)], ink),
  ]);
  ws.cadBodyLooks.set(floor.id, [
    { ...base(floor), material: { surface: 'concrete' } },
    group(marks, [0.96, 0.72, 0.15]),
  ]);
}
