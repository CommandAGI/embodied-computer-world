// Parts the logistics machines share (factory D: storage, conveying, sorting, stations, inventory carriers): conveyor
// side frames and stands, photo-eyes, pallet-rack uprights and step beams, and the bench-top devices a pack station
// holds (a shipping scale, a label printer, a tape dispenser), each drawn at its own origin. Millimetres, z up. A size
// read from a catalogue names it; one not read says "assumed".
import { block, circle, corners, cut, extrude, frame, placed, rect, revolve, rod, solid, tube, X, Y, Z } from "./solids.tsx";
import type { Leaf, Material, Solid, V3 } from "./solids.tsx";
import { M, relief } from "./materials.tsx";
import { foot } from "./parts.tsx";
import { section } from "./sheet.tsx";

/**
 * A conveyor side frame: a formed channel (Hytrol's 190 frames are 6-1/2 in deep 12-gauge channel; here `h` deep, a
 * 40 mm flange, 2.7 mm wall), its web at y and its flanges turned away from the bed (`side` −1 the left, +1 the right),
 * from x0 to x1, its top at `top`.
 */
export function sideChannel(id: string, name: string, m: Material, [x0, x1]: [number, number], y: number, top: number, h = 165, side = 1): Solid {
  const t = 2.7, f = 40, s = side, c = y + (s * t) / 2;
  // The channel roll-formed from 12 ga strip, in the X frame's (y, z) axes: its web's centre line at y + t/2, its
  // flanges turned outward by f, each bend of 3 mm inside radius.
  return solid(id, name, m, [section(X([x0, 0, 0]), [[c + s * (f - t / 2), top - h + t / 2], [c, top - h + t / 2], [c, top - t / 2], [c + s * (f - t / 2), top - t / 2]], t, 3, [0, x1 - x0])]);
}

/** A conveyor stand: two square-tube legs (50 mm, assumed) under the side frames at y = ±w/2, a cross tie and levelling feet. */
export function stand(id: string, x: number, w: number, top: number, m: Material = M.lightGrey): Solid[] {
  const out: Solid[] = [];
  for (const [k, y] of [[0, -w / 2], [1, w / 2]] as const) {
    // The tube stands on a welded foot plate, which the levelling foot's stem screws into.
    out.push(solid(`${id}_leg${k}`, "Stand leg", m, [block([x - 30, x + 30], [y - 30, y + 30], [70, 78], 4), extrude(Z([x, y, 78]), rect(0, 0, 50, 50, 4), [0, top - 78], [rect(0, 0, 44, 44, 2)])]));
    out.push(...placed(foot("foot", 70), `${id}_f${k}`, [x, y, 0]));
  }
  out.push(solid(`${id}_tie`, "Stand cross tie", m, [extrude(Y([x - 20, -w / 2 + 25, 0]), rect(top * 0.35, 20, 40, 40, 3), [0, w - 50], [rect(top * 0.35, 20, 35, 35, 1.5)])]));
  return out;
}

/** A retro-reflective photo-eye (an 18 mm-class sensor in a bracket, assumed) at `at`, looking along +y, and its reflector across the bed at `to`. */
export function photoEye(id: string, at: V3, to: V3, mount: number | null = null): Solid[] {
  const out = [
    solid(`${id}_eye`, "Photo-eye", M.graphite, [block([at[0] - 16, at[0] + 16], [at[1] - 50, at[1]], [at[2] - 25, at[2] + 25], 4), cut(extrude(Y([at[0], at[1] - 2, at[2]]), circle(0, 0, 7), [0, 3]))]),
    solid(`${id}_lens`, "Photo-eye lens", M.ledAmber, [extrude(Y([at[0], at[1] - 2, at[2]]), circle(0, 0, 6.5), [0, 2])]),
    solid(`${id}_reflector`, "Reflector", M.ledRed, [extrude(Y([to[0], to[1], to[2]]), circle(0, 0, 20), [0, 8])]),
  ];
  // `mount`: the height of the frame's top under them; each then stands on a bracket from it.
  if (mount !== null)
    out.push(solid(`${id}_brackets`, "Photo-eye brackets", M.zinc, [
      block([at[0] - 16, at[0] + 16], [at[1] - 50, at[1]], [mount, at[2] - 25], 2),
      block([to[0] - 16, to[0] + 16], [to[1], to[1] + 8], [mount, to[2] - 20], 2),
    ]));
  return out;
}

/**
 * A pallet-rack upright column (a teardrop column 3 × 1-5/8 in, 76 × 41 mm, 2 mm wall: Steel King SK2000's and the
 * Interlake Mecalux class), from z 0 to h, its open side facing ±y (`open`), centred on (x, y), with teardrop slots
 * punched in its face every 2 in (shown as `slots` slots up the face: the punching a person sees).
 */
export function upright(id: string, x: number, y: number, h: number, open: 1 | -1, slots = 8, m: Material = M.rackBlue): Solid {
  const w = 76, d = 41, t = 2, s = open, e = t / 2;
  // Roll-formed from 2 mm strip, in the Z frame's (x, y): a C with its lips turned in, open toward s·y, its face (toward
  // −s·y) pressed with a stiffening groove down its middle between the slots' rows; each bend 2 mm inside.
  const ys = (v: number) => y + s * v, f = -d / 2 + e;
  const path = [
    [x - w / 2 + 14, ys(d / 2 - e)], [x - w / 2 + e, ys(d / 2 - e)], [x - w / 2 + e, ys(f)], [x - 9, ys(f)], [x - 5, ys(f + 4)], [x + 5, ys(f + 4)],
    [x + 9, ys(f)], [x + w / 2 - e, ys(f)], [x + w / 2 - e, ys(d / 2 - e)], [x + w / 2 - 14, ys(d / 2 - e)],
  ];
  const leaves: Leaf[] = [section(Z([0, 0, 0]), path, t, 2, [0, h])];
  // Teardrop slots, two abreast, punched in the full face (at y − s·d/2, the face the aisle sees).
  const face = y - s * (d / 2);
  for (let k = 0; k < slots; k++) {
    const z = 300 + k * ((h - 600) / Math.max(1, slots - 1));
    for (const dx of [-20, 20])
      leaves.push(cut(extrude(Y([0, face - 3, 0]), corners([[z, x + dx - 6, 5.5], [z, x + dx + 6, 5.5], [z + 22, x + dx + 6], [z + 34, x + dx], [z + 22, x + dx - 6]]), [0, 6])));
  }
  return solid(id, "Upright column", m, leaves);
}

/**
 * A step beam (4 in face, 1-5/8 in step: Steel King SK2000's 96 in beam, 102 × 41 mm box with a 41 × 16 mm step on
 * its inside top edge where a deck sits), from x0 to x1 at y, its top at z, the step toward the rack's middle (`inward`).
 */
export function stepBeam(id: string, [x0, x1]: [number, number], y: number, z: number, inward: 1 | -1, m: Material = M.rackOrange): Solid {
  const h = 102, d = 41, st = 16, s = inward, ys = (v: number) => y + s * v, t = 1.9;
  // A hollow box roll-formed from 14 ga strip and closed by its seam: the outline's convex corners bent round r + t, its
  // step's inner corner r; the hollow its offset by the strip's thickness (r = 2). Its ends are open behind the plates.
  const R = 2 + t, r = 2;
  const pts = [[ys(-d / 2), z - h, R], [ys(d / 2), z - h, R], [ys(d / 2), z - st, R], [ys(d / 2 - 22), z - st, r], [ys(d / 2 - 22), z, R], [ys(-d / 2), z, R]];
  const hole = [[ys(-d / 2 + t), z - h + t, r], [ys(d / 2 - t), z - h + t, r], [ys(d / 2 - t), z - st - t, r], [ys(d / 2 - 22 - t), z - st - t, R], [ys(d / 2 - 22 - t), z - t, r], [ys(-d / 2 + t), z - t, r]];
  return solid(id, "Step beam", m, [
    extrude(X([x0, 0, 0]), corners(pts), [0, x1 - x0], [corners(hole)]),
    // The connector plates (four rivets' worth of plate) at each end, against the columns.
    extrude(X([x0, 0, 0]), rect(ys(0), z - h / 2 - 20, d, h + 60, 3), [0, 4]),
    extrude(X([x1 - 4, 0, 0]), rect(ys(0), z - h / 2 - 20, d, h + 60, 3), [0, 4]),
  ]);
}

// ---- the bench-top devices of a pack station ------------------------------------------------------------------------
/** A shipping scale (Mettler Toledo PS60 class: 12.3 × 14.3 × 3.2 in, 312 × 363 × 81 mm), its feet on the origin, display toward −y. */
export function scaleBodies(id: string): Solid[] {
  return [
    solid(`${id}_base`, "Scale base", M.graphite, [block([-156, 156], [-181, 181], [8, 60], 14)]),
    solid(`${id}_platter`, "Scale platter", M.stainless, [block([-150, 150], [-175, 160], [60, 79], 6), cut(extrude(Z([0, 0, 77]), rect(0, -8, 270, 300, 4), [0, 3]))]),
    // The display leans out from the base's front face, its top edge on it.
    solid(`${id}_display`, "Scale display", M.blackPlastic, [extrude(frame([0, -192.5, 30], [1, 0, 0], [0, 0.5, 0.866]), rect(0, 0, 140, 46, 6), [0, 22])]),
    solid(`${id}_screen`, "Scale readout", M.screen, [extrude(frame([0, -192.5, 30], [1, 0, 0], [0, 0.5, 0.866]), rect(0, 0, 100, 26, 2), [22, 23.5])]),
    ...[[-130, -150], [130, -150], [-130, 150], [130, 150]].map(([x, y], i) => solid(`${id}_foot${i + 1}`, "Scale foot", M.rubber, [revolve([x, y, 0], [0, 0, 1], [[0, 0], [0, 12, 2], [8, 12], [8, 0]])])),
  ];
}
/** A thermal label printer (Zebra ZT411 class: 495 × 269 × 324 mm, deep along y), its base on the origin, front toward −y, its media door hinged along its top. */
export function printerBody(id: string): Solid[] {
  return [
    solid(`${id}_case`, "Printer case", M.graphite, [block([-134, 134], [-248, 248], [0, 324], 16), cut(block([-130, 10], [-252, -230], [160, 300], 4))]),
    solid(`${id}_panel`, "Printer control panel", M.screen, [block([-120, 0], [-232, -230], [180, 290], 4, "y")]),
    solid(`${id}_slot`, "Label exit", M.blackPlastic, [block([-110, 110], [-252, -246], [110, 125], 2, "y")]),
    solid(`${id}_label`, "Label (printed)", M.label, [block([-50, 50], [-300, -248], [116, 117.5], 1, "y")]),
  ];
}
export function printerDoor(id: string): Solid[] {
  return [
    solid(`${id}_door`, "Printer media door", M.greyPlastic, [block([136, 142], [-240, 240], [20, 316], 10, "x")]),
    solid(`${id}_window`, "Media window", M.tintedWindow, [block([141, 144], [-150, 150], [140, 290], 10, "x")]),
  ];
}
const SIDE = [[-20, -40, 8], [140, -40, 8], [170, 20, 6], [150, 30, 4], [-10, 0, 6]];
/** A hand tape dispenser for 48 mm tape (3M H150 class, about 230 × 75 × 210 mm, assumed), its roll's axis along y through `hub`. */
export function dispenserFrame(id: string): Solid[] {
  return [
    solid(`${id}_frame`, "Dispenser frame", M.red, [
      ...[-36, 30].map((y) => extrude(Y([0, y, 0]), corners(SIDE.map(([x, z, r]) => [z, x, r])), [0, 6])),
    ]),
    // The roll's hub between the side plates, a cross bar under it, the handle from the bar, the blade between the plates.
    solid(`${id}_hub`, "Dispenser hub", M.zinc, [rod([0, -30, 0], [0, 30, 0], 64)]),
    solid(`${id}_bar`, "Dispenser cross bar", M.red, [block([100, 140], [-30, 30], [-40, -25], 2)]),
    solid(`${id}_handle`, "Dispenser handle", M.blackPlastic, [tube([[120, 0, -40], [120, 0, -80], [80, 0, -150], [60, 0, -180]], 32, 25)]),
    solid(`${id}_blade`, "Cutting blade", M.stainless, [block([150, 156], [-30, 30], [14, 26], 1)]),
  ];
}
export function tapeRoll(id: string, hub: V3 = [0, 0, 0], d = 150): Solid[] {
  return [
    solid(`${id}_roll`, "Tape roll", M.kraftTape, [revolve([hub[0], hub[1] - 24, hub[2]], [0, 1, 0], [[0, 38], [0, d / 2], [48, d / 2], [48, 38]], [0, 0, 1])]),
    solid(`${id}_core`, "Tape core", M.cardboard, [revolve([hub[0], hub[1] - 25, hub[2]], [0, 1, 0], [[0, 32], [0, 38], [50, 38], [50, 32]], [0, 0, 1])]),
  ];
}

/**
 * A corrugated carton (a regular slotted container): its flaps meet along the top's middle (a 2 mm seam) and the tape
 * crosses it and runs 60 mm down each end. L along x, W along y, H up, standing on z0.
 */
export function cartonBodies(id: string, L: number, W: number, H: number, at: V3 = [0, 0, 0], taped = true, m: Material = M.cardboard): Solid[] {
  const [x, y, z] = at, t = Math.min(24, W * 0.3), tab = Math.min(60, H / 2);
  const out: Solid[] = [solid(id, "Carton", m, [
    block([x - L / 2, x + L / 2], [y - W / 2, y + W / 2], [z, z + H], 2),
    cut(block([x - L / 2 - 1, x + L / 2 + 1], [y - 1, y + 1], [z + H - 2, z + H + 1])),
  ])];
  if (taped)
    // A 48 mm tape, or a narrower one on a box too small for it, down each end as far as a 60 mm tab or half its height.
    out.push(solid(`${id}_tape`, "Carton tape", M.kraftTape, [
      block([x - L / 2, x + L / 2], [y - t, y + t], [z + H, z + H + 0.6]),
      block([x - L / 2 - 0.6, x - L / 2], [y - t, y + t], [z + H - tab, z + H + 0.6]),
      block([x + L / 2, x + L / 2 + 0.6], [y - t, y + t], [z + H - tab, z + H + 0.6]),
    ]));
  return out;
}

// ---- finishes and fasteners ----------------------------------------------------------------------------------------
/** A powder coat over pressed steel: the paint's colour on the relief of a painted plate. */
const coat = (name: string, color: string, roughness = 0.45): Material => ({ name, grade: "S235JR", look: { color, metalness: 0.15, roughness, clearcoat: 0.3, clearcoatRoughness: 0.35, maps: relief("blue_metal_plate", [1200, 1200]) } });
/**
 * The finishes of the logistics machines. A colour read from a maker's catalogue names it; one read from photographs
 * says so. A finish whose map is a label-like colour map (a worn belt, a scuffed upright) takes the size it repeats
 * over, because a map repeats from the document's origin.
 */
export const LM = {
  // US conveyor makers' standard grey (the grey of Hytrol's and Ashland's frames, read from photographs).
  conveyorGrey: coat("Conveyor grey powder coat", "#8f9497", 0.5),
  // Pre-galvanized (G90) steel tube and sheet: rollers, flow-rack tracks, bed plates. Dull spangle, a little rough.
  // Its colour map is the zinc's spangle (maps/spangle.svg), low in contrast as it is on a part a few years in use.
  galvanized: { name: "Pre-galvanized steel (G90 zinc coat)", grade: "S235JR", look: { color: "#ffffff", metalness: 0.85, roughness: 0.4, maps: { color: "cloud://home/user-commandagi/global/factories/kit/maps/spangle.svg", size: [400, 400] } } } as Material,
  // Safety yellow of flow-rack wheel tracks and guards (read from UNEX photographs).
  safetyYellow: coat("Safety yellow powder coat", "#f2b900", 0.5),
  // A steel bench's legs and shelves (Uline's grey workbench class, read from photographs): a smooth, even coat, its
  // only grain the paint's own (a plate's relief at a shelf's size reads as grime).
  benchGrey: { name: "Workbench grey powder coat", grade: "S235JR", look: { color: "#7c8285", metalness: 0.2, roughness: 0.48, clearcoat: 0.3, clearcoatRoughness: 0.35 } } as Material,
  // Royal blue of carton flow racks' frames and beams (read from UNEX's photographs).
  royalBlue: coat("Royal blue powder coat (flow rack frames)", "#1f4fa8", 0.45),
  // Kraft corrugated board with its flutes and fibre (maps/kraft.svg).
  kraft: { name: "Corrugated board (kraft, C-flute)", look: { color: "#ffffff", metalness: 0, roughness: 0.9, maps: { color: "cloud://home/user-commandagi/global/factories/kit/maps/kraft.svg", size: [200, 200] } } } as Material,
  // Black polyolefin of a photo-eye's lead and a motor's cord.
  lead: { name: "Black PVC sensor lead", grade: "PVC-FLEX", look: { color: "#18191a", metalness: 0, roughness: 0.5 } } as Material,
};
/**
 * A PVC conveyor belt worn smooth along its middle, where cartons ride: a colour map of `width` across, centred on
 * y = 0 (the map's edge rows lie on the belt's centre line, its middle row on the belt's edges).
 */
export const wornBelt = (svg: string, width: number): Material => ({ name: "Black PVC conveyor belt, worn smooth in its lane", grade: "PVC-FLEX", look: { color: "#ffffff", metalness: 0, roughness: 0.62, clearcoat: 0.12, clearcoatRoughness: 0.5, maps: { color: svg, size: [1000, width] } } } as Material);
/** A painted part with its own colour map (the paint and its wear drawn in an SVG), repeating over `size`. */
export const mapped = (name: string, svg: string, size: [number, number], roughness = 0.5): Material => ({ name, grade: "S235JR", look: { color: "#ffffff", metalness: 0.15, roughness, clearcoat: 0.25, clearcoatRoughness: 0.4, maps: { color: svg, size } } } as Material);

/** A hexagon `af` across its flats, in a frame's (u, v), centred on its origin. */
const hexagon = (af: number) => corners([0, 1, 2, 3, 4, 5].map((k) => [Math.cos(k * Math.PI / 3) * af / Math.sqrt(3), Math.sin(k * Math.PI / 3) * af / Math.sqrt(3)]));
/**
 * Hex bolt heads or nuts (`af` across the flats, `h` high: an M8's are 13 and 5.5) at each point, standing on a face
 * whose normal is `axis` · `dir`: each head rises from its point along that normal.
 */
export function bolts(id: string, name: string, at: V3[], axis: "x" | "y" | "z", dir: 1 | -1, af = 13, h = 5.5, m: Material = M.zinc): Solid {
  const f = axis === "x" ? X : axis === "y" ? Y : Z;
  return solid(id, name, m, at.map((p) => extrude(f(p), hexagon(af), dir > 0 ? [0, h] : [-h, 0])));
}
/**
 * A two-bolt flange bearing (a pressed-steel housing, 1-3/16 in bore class, assumed) on a side frame's outer face at y,
 * the face looking toward `side` · y, holding a shaft of diameter `bore` on the axis through (x, z).
 */
export function flangeBearing(id: string, x: number, y: number, z: number, side: 1 | -1, bore = 30): Solid[] {
  const s = side, r = bore / 2;
  return [
    solid(id, "Flange bearing", M.zinc, [
      extrude(Y([x, y, z]), corners([[-60, 0, 20], [0, -32, 22], [60, 0, 20], [0, 32, 22]].map(([u, v, k]) => [u, v, k])), s > 0 ? [0, 4] : [-4, 0], [circle(0, 0, r)]),
      revolve([x, y + s * 4, z], [0, s, 0], [[0, r], [0, 34], [8, 34], [22, 26], [22, r]], [0, 0, 1]),
    ]),
    bolts(`${id}_bolts`, "Bearing bolts", [[x, y + s * 4, z - 40], [x, y + s * 4, z + 40]], "y", s),
  ];
}

/** A domed rivet head, 10 mm across, on a face whose normal is `dir` · x. */
const rivet = (x: number, y: number, z: number, dir: 1 | -1): Leaf => revolve([x, y, z], [dir, 0, 0], [[0, 0], [0, 5], [1.5, 4.3], [2.6, 2.6], [3, 0]], [0, 0, 1]);
/**
 * The fixings of step beams from x0 to x1 (each at a y of `ys`, its top at z) that show on their connector plates
 * (stepBeam's, 4 mm thick at each end): two hook rivets under the beam and the safety bolt between them that keeps
 * the beam from lifting off its column.
 */
export function beamFixings(id: string, [x0, x1]: [number, number], ys: number[], z: number): Solid[] {
  const ends: [number, 1 | -1][] = [[x0 + 4, 1], [x1 - 4, -1]];
  return [
    solid(`${id}_rivets`, "Connector rivets", M.steel, ys.flatMap((y) => ends.flatMap(([x, s]) => [rivet(x, y, z - 112, s), rivet(x, y, z - 142, s)]))),
    ...ends.map(([x, s], i) => bolts(`${id}_locks${i ? "_r" : ""}`, "Beam safety bolts", ys.map((y) => [x, y, z - 127] as V3), "x", s, 10, 4)),
  ];
}

export { block, rect, rod };
