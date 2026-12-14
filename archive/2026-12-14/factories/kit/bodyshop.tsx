// Parts of the body shop's machines (car body and assembly: docs/devices.md § the factory machine library): structural
// sections along an axis (an I-beam, a rectangular hollow section), a welded wire-mesh infill, a pneumatic cylinder and
// a toggle clamp. Each returns leaves or bodies of ./solids.tsx, drawn where it is asked (no placing needed).
// Millimetres; z up. Sizes of a section are its catalogue designation's (an HEB 200 is 200 × 200, web 9, flange 15).
import { block, circle, corners, extrude, frame, rect, revolve, rod, solid, tube, X, Y, Z } from "./solids.tsx";
import type { Leaf, Material, Solid, V3 } from "./solids.tsx";
import { M } from "./materials.tsx";

type R = [number, number];
/**
 * The frame across `axis` at `from`, and how a section's own (across, up) maps to that frame's sketch axes: along x the
 * sketch is (y, z), along y it is (z, x), along z (x, y). `up` is z for a beam along x or y, and y for a column.
 */
function across(axis: "x" | "y" | "z", from: number) {
  if (axis === "x") return { f: X([from, 0, 0]), uv: (a: number, u: number) => [a, u] };
  if (axis === "y") return { f: Y([0, from, 0]), uv: (a: number, u: number) => [u, a] };
  return { f: Z([0, 0, from]), uv: (a: number, u: number) => [a, u] };
}
/**
 * An I-beam (an H section, EN 10365) along `axis` over `range`, its web centred on `c` = [across, up] (for a beam along x:
 * [y, z]; along y: [x, z]; a column along z: [x, y]), `h` deep along up, `b` wide, web `tw`, flanges `tf`, root radius `r`.
 */
export function ibeam(axis: "x" | "y" | "z", range: R, c: [number, number], h: number, b: number, tw: number, tf: number, r = 0): Leaf {
  const { f, uv } = across(axis, range[0]), [ca, cu] = c, hh = h / 2, hb = b / 2, ht = tw / 2;
  const P = (a: number, u: number, rr = 0) => [...uv(ca + a, cu + u), rr];
  return extrude(f, corners([
    P(-hb, -hh), P(hb, -hh), P(hb, -hh + tf), P(ht, -hh + tf, r), P(ht, hh - tf, r), P(hb, hh - tf),
    P(hb, hh), P(-hb, hh), P(-hb, hh - tf), P(-ht, hh - tf, r), P(-ht, -hh + tf, r), P(-hb, -hh + tf),
  ]), [0, range[1] - range[0]]);
}
/** A rectangular hollow section (EN 10219) along `axis` over `range`, centred on `c` = [across, up], `a` across by `b` up, wall `t`. */
export function rhs(axis: "x" | "y" | "z", range: R, c: [number, number], a: number, b: number, t: number): Leaf {
  const { f, uv } = across(axis, range[0]), [ca, cu] = c, r = Math.min(2 * t, a / 4, b / 4);
  const box = (w: number, h: number, rr: number) => corners([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [...uv(ca + x, cu + y), rr]));
  return extrude(f, box(a, b, r), [0, range[1] - range[0]], [box(a - 2 * t, b - 2 * t, Math.max(0, r - t))]);
}
/**
 * A welded wire-mesh infill in the plane y = `y` (a guard panel's: 50 × 200 mm openings between 4 mm wires, Troax ST30
 * class), over x `xr` and z `zr`, `t` thick: the sheet it fills, drawn in a `weldedMesh` material whose alpha map is the
 * openings. The sheet is the barrier a collider stops on.
 */
export function mesh(y: number, xr: R, zr: R, t = 4): Leaf {
  // Y's sketch axes are (z, x).
  return extrude(Y([0, y - t / 2, 0]), corners([[zr[0], xr[0]], [zr[0], xr[1]], [zr[1], xr[1]], [zr[1], xr[0]]]), [0, t]);
}
/**
 * A welded wire mesh, 4 mm wires at 50 × 200 mm, powder-coated: the openings are its alpha map and each wire's roundness
 * its normal map (maps/welded-mesh-*.svg), on the infill's sheet (`mesh`). A mesh of hundreds of openings cut as holes
 * took the kernel 33 s for one fence, and the openings are not what a barrier's collider needs: the sheet is.
 */
export const weldedMesh = (name: string, color: string): Material => ({
  name: `${name}, welded wire mesh (4 mm wire, 50 × 200 mm openings)`,
  grade: "S235JR",
  look: { color, metalness: 0.35, roughness: 0.45, maps: { alpha: "cloud://home/user-commandagi/global/factories/kit/maps/welded-mesh-alpha.svg", normal: "cloud://home/user-commandagi/global/factories/kit/maps/welded-mesh-normal.svg", size: [50, 200] } },
} as Material);
/** A pneumatic cylinder (ISO 15552, bore `bore`) from `at` along `dir` (a unit axis), its barrel `stroke` + 50 mm long and its rod out `out`. */
export function cylinder(id: string, at: V3, dir: V3, bore: number, stroke: number, out = 0): Solid[] {
  const r = bore / 2, L = stroke + 50, cap = Math.max(18, bore * 0.4), end = (s: number): V3 => [at[0] + dir[0] * s, at[1] + dir[1] * s, at[2] + dir[2] * s];
  return [
    solid(`${id}_barrel`, "Cylinder barrel", M.aluminium, [revolve(at, dir, [[0, 0], [0, r + 6, 2], [cap, r + 6, 2], [cap, r + 1], [L - cap, r + 1], [L - cap, r + 6, 2], [L, r + 6, 2], [L, 0]])]),
    solid(`${id}_rod`, "Cylinder rod", M.chrome, [rod(end(L), end(L + 20 + out), Math.max(10, bore * 0.32))]),
  ];
}
/**
 * A pneumatic toggle clamp unit of a body fixture (a DESTACO 82M / TÜNKERS K40 class: a 40 mm cylinder under a clamp
 * arm), standing on its base plate at the origin, its arm reaching +y over the part, pivoted about x at `pivot` height.
 * Returns its fixed bodies and its arm (the arm drawn closed, level). Its pivot pin runs through the clevis's cheeks and
 * the arm's bore: a machine that places one declares those two fits (`toggleClampFits`).
 */
export function toggleClamp(id: string, pivot = 230, reach = 220, m: Material = M.gentianBlue): { base: Solid[]; arm: Solid[] } {
  return {
    base: [
      solid(`${id}_plate`, "Clamp base plate", M.zinc, [block([-70, 70], [-120, 60], [0, 15], 6)]),
      // The body: a column, and at its top a clevis of two cheeks the arm swings between (1 mm clear each side).
      solid(`${id}_body`, "Clamp body", m, [
        block([-35, 35], [-60, 20], [15, pivot - 36], 6),
        ...[-1, 1].map((s) => block(s < 0 ? [-35, -15] : [15, 35], [-60, 40], [pivot - 36, pivot + 25], 6, "x")),
      ]),
      // Its cylinder stands on the base plate behind the column.
      ...cylinder(`${id}_cyl`, [0, -95, 15], [0, 0, 1], 40, Math.max(40, pivot - 130), 15),
    ],
    arm: [
      solid(`${id}_arm`, "Clamp arm", M.red, [
        extrude(X([-14, 0, 0]), corners([[-30, pivot - 30, 18], [reach, pivot - 10, 6], [reach, pivot + 30, 6], [-30, pivot + 30, 18]]), [0, 28]),
        block([-14, 14], [reach - 50, reach], [pivot - 90, pivot - 10], 6),
      ]),
      solid(`${id}_pad`, "Clamp pressure pad", M.blackPlastic, [revolve([0, reach - 25, pivot - 90], [0, 0, -1], [[0, 0], [0, 16, 2], [12, 16, 2], [12, 0]], [1, 0, 0])]),
      solid(`${id}_pin`, "Clamp pivot pin", M.steel, [rod([-40, 0, pivot], [40, 0, pivot], 16)]),
    ],
  };
}
/** The fits of a toggle clamp whose bodies were placed with the prefixes `base` and `arm` (solids.tsx `placed`). */
export const toggleClampFits = (id: string, base: string, arm: string) => [
  [`${arm}_${id}_pin`, `${base}_${id}_body`, "the clamp's pivot pin runs through its clevis's cheeks"],
  [`${arm}_${id}_pin`, `${arm}_${id}_arm`, "the clamp's pivot pin runs through the arm's bore"],
];
/** A floor plate with its four anchor holes (M16), `w` square and `t` thick, centred on (x, y). */
export function anchorPlate(x: number, y: number, w: number, t = 20): Leaf {
  const h = w / 2 - 25;
  return extrude(Z([0, 0, 0]), rect(x, y, w, w, 10), [0, t], [circle(x - h, y - h, 9), circle(x + h, y - h, 9), circle(x + h, y + h, 9), circle(x - h, y + h, 9)]);
}

/** A hexagon `af` across flats, centred on (x, y) of a sketch: a nut's or a bolt head's outline. */
const hexagon = (x: number, y: number, af: number) => corners([0, 1, 2, 3, 4, 5].map((i) => [x + (af / Math.sqrt(3)) * Math.cos((i * Math.PI) / 3), y + (af / Math.sqrt(3)) * Math.sin((i * Math.PI) / 3)]));
/** The unit axes across a direction along x, y or z (for a hex head's sketch). */
const acrossOf = (d: V3): [V3, V3] => (Math.abs(d[2]) > 0.5 ? [[1, 0, 0], [0, 1, 0]] : Math.abs(d[1]) > 0.5 ? [[0, 0, 1], [1, 0, 0]] : [[0, 1, 0], [0, 0, 1]]);
/**
 * A hex bolt head or nut (ISO 4017 / ISO 4032 proportions: `af` across flats, 0.65 × af high) seated at `at` on a face
 * whose outward normal is `dir` (one of the axes, either sign), with its washer under it.
 */
export function hexHead(at: V3, dir: V3, af = 24): Leaf[] {
  const [u, v] = acrossOf(dir), n = dir;
  // A frame whose normal is `dir`: u × v is ±dir, so turn v round when it points the other way.
  const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], flip = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0;
  const vv: V3 = flip ? [-v[0], -v[1], -v[2]] : v, washer = Math.max(1.5, af / 10);
  return [
    extrude(frame(at, u, vv), circle(0, 0, af * 0.9), [0, washer]),
    extrude(frame(at, u, vv), hexagon(0, 0, af), [washer, washer + af * 0.65]),
  ];
}
/** The four anchor bolts of an anchorPlate (M16: a nut, its washer and the stud's end above it) on the plate's top at `t`. */
export function anchorBolts(x: number, y: number, w: number, t = 20): Leaf[] {
  const h = w / 2 - 25;
  return [[-h, -h], [h, -h], [h, h], [-h, h]].flatMap(([dx, dy]) => [...hexHead([x + dx, y + dy, t], [0, 0, 1], 24), rod([x + dx, y + dy, t], [x + dx, y + dy, t + 26], 16)]);
}
/** A pneumatic line (an 8 mm polyurethane tube) through `points`, bent at each corner. */
export const airLine = (id: string, points: V3[], d = 8): Solid => solid(id, "Air line", M.airHose, [tube(points, d, d * 4)]);
