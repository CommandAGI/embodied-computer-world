// Parts shared by the machine shop's measuring, tooling and workholding machines (the bridge CMM, the presetter, the
// tool cabinet, the vise and the zero-point pallet): each a function of its sizes that returns its bodies at the origin
// of its own frame (placed by `placed`, solids.tsx). A size not read from a catalogue says "assumed".
import { block, corners, cut, extrude, revolve, solid, X, Y, Z } from "./solids.tsx";
import type { Leaf, Material, Solid, V3 } from "./solids.tsx";
import { M, relief } from "./materials.tsx";

/** A vise's or a fixture's blue-grey enamel on a casting. */
export const viseBlue: Material = { name: "Machine-tool blue enamel on cast iron", grade: "IRON-CAST-GREY", look: { color: "#2f5e8e", metalness: 0.2, roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.25, maps: relief("blue_metal_plate", [600, 600]) } };
/** Tool steel, black-oxided (tool holders, pins, jaw plates' screws). */
export const toolSteel: Material = { name: "Tool steel, black oxide", grade: "42CrMo4+QT", look: { preset: "steel", color: "#4b4f54", metalness: 1, roughness: 0.32 } };
/** Ground steel, bright (jaw plates, spindle noses, ways). */
export const ground: Material = { name: "Ground steel", grade: "42CrMo4+QT", look: { preset: "steel", color: "#b0b5ba", metalness: 1, roughness: 0.2, anisotropy: 0.4 } };
/** A ruby stylus ball. */
export const ruby: Material = { name: "Synthetic ruby", look: { color: "#b0122a", metalness: 0, roughness: 0.05, clearcoat: 1, transmission: 0.3 } };
/** Hot-rolled steel bar and plate in its mill scale. */
export const millScale: Material = { name: "Hot-rolled steel, mill scale", grade: "S235JR", look: { color: "#4a4f55", metalness: 0.75, roughness: 0.55, maps: relief("metal_plate_02", [600, 600]) } };
/** Cold-drawn bright steel bar. */
export const brightBar: Material = { name: "Cold-drawn bright steel bar", grade: "C45", look: { preset: "steel", color: "#b6babe", metalness: 1, roughness: 0.28, anisotropy: 0.5 } };

/** A ball of radius r centred c: a half-disc of 12 sides turned about z. */
export function ball(c: V3, r: number): Leaf {
  const prof: number[][] = [[-r, 0]];
  for (let i = 1; i < 12; i++) { const t = -Math.PI / 2 + (Math.PI * i) / 12; prof.push([+(r * Math.sin(t)).toFixed(4), +(r * Math.cos(t)).toFixed(4)]); }
  prof.push([r, 0]);
  return revolve([c[0], c[1], c[2]], [0, 0, 1], prof);
}

/**
 * A CAT40 (ANSI B5.50) tool holder, its gauge line at the origin, its taper up (+z) or down (`down`): the 7:24 taper to
 * the retention knob, the 63.5 mm V-flange, and a collet body 100 mm long (assumed).
 */
export function holder(id: string, at: V3, down = false): Solid {
  const s = down ? -1 : 1;
  const prof = [[60, 0], [60, 7], [52, 7], [50, 11], [40, 11], [0, 22.2], [0, 31.75], [-6, 31.75], [-9, 26.75], [-12, 31.75], [-16, 31.75], [-20, 24], [-100, 20], [-100, 0]].map(([a, r]) => [s * a, r]);
  return solid(id, "CAT40 tool holder", toolSteel, [revolve(at, [0, 0, 1], s < 0 ? prof.slice().reverse() : prof)]);
}

/**
 * A 6-inch machine vise of the Kurt D688 class at the origin (its base on z = 0, its screw toward −y): the body and
 * fixed jaw, and, apart, the movable jaw at its home (wide open) and the jaw plates, so a model can make the jaw a link.
 * `jaw` is the jaw width (152.4), `bed` the bed height (73), `depth` the jaws' depth (44.1), `length` the body (427).
 */
export function vise(id: string, { jaw = 152.4, bed = 73, depth = 44.1, length = 427, opening = 223.5 } = {}) {
  const w = jaw + 30, top = bed + depth, fixedY = length / 2 - 70, home = fixedY - 12 - opening; // the movable plate's face at home
  const body = solid(`${id}_body`, "Vise body and fixed jaw", viseBlue, [
    // In section across y: a wide base with its ways, the narrow bed the jaw slides on.
    extrude(Y([0, -length / 2, 0]), corners([[0, -w / 2, 4], [0, w / 2, 4], [24, w / 2, 3], [30, w / 2 - 12], [bed, w / 2 - 12, 3], [bed, -w / 2 + 12, 3], [30, -w / 2 + 12], [24, -w / 2, 3]]), [0, length]),
    // The fixed jaw rising at the back, its top's back edge rounded.
    extrude(X([-w / 2 + 6, 0, 0]), corners([[fixedY, bed - 1], [length / 2, bed - 1], [length / 2, top - 8, 8], [fixedY + 8, top, 4], [fixedY, top]]), [0, w - 12]),
    // The screw's bearing at the front, and the clamping ears at each side.
    block([-45, 45], [-length / 2 - 22, -length / 2], [18, bed - 8], 10, "y"),
    block([w / 2, w / 2 + 22], [-60, 60], [0, 18], 6),
    block([-w / 2 - 22, -w / 2], [-60, 60], [0, 18], 6),
  ]);
  const plate = (pid: string, y0: number, name: string) => solid(pid, name, ground, [block([-jaw / 2, jaw / 2], [y0, y0 + 12], [bed, top], 1, "y")]);
  const fixedPlate = plate(`${id}_fixed_plate`, fixedY - 12, "Fixed jaw plate");
  const jawY = home - 95;
  const movable = solid(`${id}_jaw`, "Movable jaw", viseBlue, [
    extrude(X([-jaw / 2, 0, 0]), corners([[jawY, bed - 34], [home, bed - 34], [home, top], [jawY + 30, top, 10], [jawY, bed + 8, 8]]), [0, jaw]),
  ]);
  const movablePlate = plate(`${id}_jaw_plate`, home, "Movable jaw plate");
  // The screw's hex end and a crank on it lying along x, as a crank left on a vise hangs.
  const hex = Array.from({ length: 6 }, (_, i) => [+(14 * Math.cos((Math.PI / 3) * i + Math.PI / 6)).toFixed(4), +(bed / 2 + 8 + 14 * Math.sin((Math.PI / 3) * i + Math.PI / 6)).toFixed(4)]);
  const crank = solid(`${id}_crank`, "Vise screw end and crank", toolSteel, [
    extrude(Y([0, -length / 2 - 62, 0]), corners(hex.map(([x, z]) => [z, x])), [0, 40]),
    revolve([0, -length / 2 - 62, bed / 2 + 8], [0, -1, 0], [[0, 0], [0, 20], [45, 20], [45, 0]]),
    block([-12, 200], [-length / 2 - 123, -length / 2 - 107], [bed / 2 - 4, bed / 2 + 20], 10, "y"),
    revolve([185, -length / 2 - 123, bed / 2 + 8], [0, -1, 0], [[0, 0], [0, 12], [10, 15], [60, 15], [75, 13], [75, 0]]),
  ]);
  // Each jaw plate is held by two M8 cap screws (as a 6-inch vise's plates are), their heads on its working face.
  const fixedScrews = capScrews(`${id}_fixed_screws`, "Fixed jaw plate screws", [[-48, fixedY - 12, bed + depth / 2], [48, fixedY - 12, bed + depth / 2]], "-y", 8);
  const jawScrews = capScrews(`${id}_jaw_screws`, "Movable jaw plate screws", [[-48, home + 12, bed + depth / 2], [48, home + 12, bed + depth / 2]], "+y", 8);
  return { body, fixedPlate, movable, movablePlate, crank, fixedScrews, jawScrews, width: w, top, fixedY, home, length };
}

/** Where a fastener's head faces: the outward normal of the face it sits on. */
export type Facing = "+x" | "-x" | "+y" | "-y" | "+z" | "-z";
const dirOf = (f: Facing): V3 => ({ "+x": [1, 0, 0], "-x": [-1, 0, 0], "+y": [0, 1, 0], "-y": [0, -1, 0], "+z": [0, 0, 1], "-z": [0, 0, -1] } as Record<Facing, V3>)[f];
/**
 * ISO 4762 socket head cap screws' heads standing on a face (`at` each head's foot, on the face): an M`m` head is 1.5 m
 * across and m high, its hex socket 0.5 m across cut 0.6 m deep. Black oxide unless `material` says otherwise.
 */
export function capScrews(id: string, name: string, at: V3[], facing: Facing, m = 8, material: Material = toolSteel): Solid {
  const n = dirOf(facing), d = 1.5 * m, k = m, s = 0.5 * m;
  return solid(id, name, material, at.flatMap((p): Leaf[] => {
    const hex = Array.from({ length: 6 }, (_, i) => [+(s / Math.sqrt(3) * Math.cos((Math.PI / 3) * i)).toFixed(4), +(s / Math.sqrt(3) * Math.sin((Math.PI / 3) * i)).toFixed(4)]);
    const top: V3 = [p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k], u: V3 = Math.abs(n[2]) > 0.5 ? [1, 0, 0] : [0, 0, 1];
    const v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    return [
      revolve(p, n, [[0, 0], [0, d / 2 - 0.5], [0.5, d / 2], [k - 0.6, d / 2], [k, d / 2 - 0.6], [k, 0]]),
      cut(extrude({ o: top, u, v }, corners(hex), [-0.6 * m, 0.1])),
    ];
  }));
}
/** ISO 4017 hex head bolts (or anchor bolts' nuts) on a face: an M`m` head is 1.6 m across flats and 0.65 m high, zinc plated. */
export function hexBolts(id: string, name: string, at: V3[], facing: Facing, m = 12, material: Material = M.zinc): Solid {
  const n = dirOf(facing), af = 1.6 * m, r = af / Math.sqrt(3), k = 0.65 * m;
  const u: V3 = Math.abs(n[2]) > 0.5 ? [1, 0, 0] : [0, 0, 1], v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const hex = Array.from({ length: 6 }, (_, i) => [+(r * Math.cos((Math.PI / 3) * i)).toFixed(4), +(r * Math.sin((Math.PI / 3) * i)).toFixed(4), 0.4]);
  return solid(id, name, material, at.flatMap((p): Leaf[] => [extrude({ o: p, u, v }, corners(hex), [0, k]), revolve(p, n, [[k, 0], [k, m / 2], [k + m * 0.4, m / 2], [k + m * 0.4, 0]])]));
}
