// Parts the SMT line's machines share (global/devices/smt-*): SMEMA conveyor rails, an enclosure's hood with its
// windows and tunnel slots, a monitor, the EIA-481 component reel, an 8 mm tape feeder, and the machines' common body
// (a base cabinet, a hood over the work area, the rails through both). Millimetres; +x the way boards travel, +y to the
// rear, z up; the transport plane is SMEMA's 950 mm (IPC-SMEMA-9851). Each function returns bodies at its host's frame.
import { block, corners, cut, extrude, placed, rect, revolve, rod, solid, X, Y, Z } from "./solids.tsx";
import type { Leaf, Material, Solid, V3 } from "./solids.tsx";
import { M } from "./materials.tsx";
import { cabinet, foot, stackLight } from "./parts.tsx";

type R = [number, number];

/**
 * A pair of SMEMA conveyor rails from x0 to x1 at transport height T, `b` mm apart inside: an aluminium side rail each
 * (40 × 50 mm), its flat belt on the inside lip. The front rail is fixed; the rear rail moves to set the width.
 */
export function rails(prefix: string, [x0, x1]: R, T: number, b: number) {
  const side = (id: string, name: string, y0: number, y1: number) => solid(id, name, M.aluminium, [
    block([x0, x1], [y0, y1], [T - 45, T + 5], 3, "x"),
    // The rail's outer groove: a slot along its length, as an extrusion's.
    cut(extrude(X([x0 - 1, 0, 0]), rect(y0 < 0 ? y0 + 2 : y1 - 2, T - 20, 6, 10, 1), [0, x1 - x0 + 2])),
  ]);
  return {
    front: [side(`${prefix}_rail_front`, "Front conveyor rail", -b / 2 - 40, -b / 2)],
    rear: [side(`${prefix}_rail_rear`, "Rear conveyor rail", b / 2, b / 2 + 40), solid(`${prefix}_belt_rear`, "Rear conveyor belt", M.belt, [block([x0 + 5, x1 - 5], [b / 2 - 6, b / 2], [T - 8, T], 2, "x")])],
    belt: solid(`${prefix}_belt_front`, "Front conveyor belt", M.belt, [block([x0 + 5, x1 - 5], [-b / 2, -b / 2 + 6], [T - 8, T], 2, "x")]),
  };
}

/**
 * A hood: a shell of `wall` over the box, open at its bottom, its vertical edges rounded r; `front` and `top` cut a
 * window there (inset `inset`), each glazed with its own body; `slot` cuts the conveyor's tunnel through both x ends.
 */
export function hood(id: string, name: string, m: Material, [x0, x1]: R, [y0, y1]: R, [z0, z1]: R, o: { r?: number; wall?: number; front?: boolean; top?: boolean; inset?: number; slot?: { T: number; w: number }; glass?: Material } = {}): Solid[] {
  const r = o.r ?? 30, w = o.wall ?? 4, inset = o.inset ?? 70, glass = o.glass ?? M.window;
  const leaves: Leaf[] = [block([x0, x1], [y0, y1], [z0, z1], r), cut(block([x0 + w, x1 - w], [y0 + w, y1 - w], [z0 - 1, z1 - w], Math.max(1, r - w)))];
  const out: Solid[] = [];
  if (o.front) {
    const zc = (z0 + z1) / 2, xc = (x0 + x1) / 2, hz = z1 - z0 - 2 * inset, wx = x1 - x0 - 2 * inset;
    leaves.push(cut(extrude(Y([0, y0 - 1, 0]), rect(zc, xc, hz, wx, 12), [0, w + 2])));
    out.push(solid(`${id}_window`, `${name} window`, glass, [extrude(Y([0, y0 + w, 0]), rect(zc, xc, hz + 8, wx + 8, 14), [0, 3])]));
  }
  if (o.top) {
    const xc = (x0 + x1) / 2, yc = (y0 + y1) / 2, wx = x1 - x0 - 2 * inset, hy = y1 - y0 - 2 * inset;
    leaves.push(cut(extrude(Z([0, 0, z1 - w - 1]), rect(xc, yc, wx, hy, 12), [0, w + 2])));
    out.push(solid(`${id}_skylight`, `${name} top window`, glass, [extrude(Z([0, 0, z1 - w - 3]), rect(xc, yc, wx + 8, hy + 8, 14), [0, 3])]));
  }
  if (o.slot)
    for (const x of [x0 - 1, x1 - w - 1]) leaves.push(cut(extrude(X([x, 0, 0]), rect(0, o.slot.T - 10, o.slot.w, 100, 6), [0, w + 2])));
  return [solid(id, name, m, leaves), ...out];
}

/** A flat monitor (a 19 in panel, 440 × 290 × 50 mm) on a post, facing −y; the post's foot on the origin. */
export function monitor(id: string, rise = 200, tilt = 0): Solid[] {
  return [
    solid(`${id}_post`, "Monitor post", M.anthracite, [rod([0, 0, 0], [0, 0, rise], 40), block([-50, 50], [-20, 20], [rise - 20, rise + 60], 6, "y")]),
    solid(`${id}_case`, "Monitor", M.graphite, [block([-220, 220], [-60 - tilt, -20], [rise - 120, rise + 170], 10, "y")]),
    solid(`${id}_screen`, "Monitor screen", M.screen, [block([-205, 205], [-62 - tilt, -58 - tilt], [rise - 105, rise + 155], 3, "y")]),
  ];
}

/**
 * A 7-inch component reel (EIA-481: Ø 178 mm, 13 mm arbor hole) of tape `w` mm wide, wound with its carrier tape: one
 * revolved body about x through `at`, its flange facing ±x.
 */
export function reel(id: string, at: V3, w = 8, d = 178): Solid[] {
  const R = d / 2, f = 1.4, hub = 30;
  return [
    solid(`${id}_reel`, "Component reel", M.bluePlastic, [revolve([at[0] - w / 2 - f, at[1], at[2]], [1, 0, 0], [[0, 6.5], [0, R], [f, R], [f, hub + 2], [f + w + 0.6, hub + 2], [f + w + 0.6, R], [2 * f + w + 0.6, R], [2 * f + w + 0.6, 6.5]], [0, 0, 1])]),
    solid(`${id}_tape`, "Wound carrier tape", M.blackPlastic, [revolve([at[0] - w / 2, at[1], at[2]], [1, 0, 0], [[0, hub + 2], [0, R * 0.82], [w, R * 0.82], [w, hub + 2]], [0, 0, 1])]),
  ];
}

/**
 * A loaded reel drawn as one body (the reel and the tape wound on it): what a feeder bank shows. Axis along x through
 * `at`, tape `w` mm wide, Ø `d`.
 */
export function loadedReel(id: string, at: V3, w = 8, d = 178, m: Material = M.bluePlastic): Solid {
  const R = d / 2, f = 1.4;
  return solid(id, "Component reel", m, [revolve([at[0] - w / 2 - f, at[1], at[2]], [1, 0, 0], [[0, 6.5], [0, R], [f, R], [f, R * 0.82], [f + w + 0.6, R * 0.82], [f + w + 0.6, R], [2 * f + w + 0.6, R], [2 * f + w + 0.6, 6.5]], [0, 0, 1])]);
}

/**
 * An 8 mm tape feeder (a YSM/SIPLACE-class feeder: 12 mm wide, `L` mm long, its pick window at its inner end, its
 * handle at its outer end) lying along y, its pick end at y = y0, its base on z = z0, its outer end toward −y·`dir`
 * (`dir` 1: a front-bank feeder, pointing +y into the machine); and its loaded reel, hanging below its outer end.
 */
export function feeder(id: string, x: number, y0: number, z0: number, dir = 1, L = 360, reelMaterial: Material = M.bluePlastic): Solid[] {
  const y = (v: number) => y0 - dir * v;
  const side: number[][] = [[0, 0], [L, 0], [L, 55], [L - 40, 95, 10], [L - 110, 95, 10], [L - 130, 70], [60, 70, 6], [20, 45], [0, 45]];
  // The side outline in the plane x = const, from the pick end outwards; drawn on an X frame (its axes y, z).
  const pts = side.map(([u, v, r]) => [y(u), z0 + v, r ?? 0]);
  return [
    solid(`${id}_body`, "Tape feeder", M.anthracite, [extrude(X([x - 6, 0, 0]), corners(pts), [0, 12])]),
    loadedReel(`${id}_reel`, [x, y(L - 70), z0 - 150], 8, 178, reelMaterial),
  ];
}

/**
 * The common body of an SMT machine: a base cabinet from z 100 to `deck` on six levelling feet, its doors and an
 * accent band, the deck plate, and the conveyor rails through it. Returns the fixed bodies, the rear rail and belt
 * (the width link) and the front belt (the conveyor link).
 */
export function smtBase(prefix: string, [x0, x1]: R, [y0, y1]: R, deck: number, T: number, b: number, ext = 0, o: { doors?: number; body?: Material } = {}) {
  const r = rails(prefix, [x0 - ext, x1 + ext], T, b);
  const fixed: Solid[] = [
    ...cabinet(`${prefix}_cabinet`, "Base cabinet", o.body ?? M.signalWhite, [x0, x1], [y0, y1], [110, deck], { doors: o.doors ?? 2, louvres: true }),
    solid(`${prefix}_deck`, "Deck plate", M.anthracite, [block([x0 - 5, x1 + 5], [y0 - 5, y1 + 5], [deck, deck + 20], 8)]),
    solid(`${prefix}_plinth`, "Plinth", M.graphite, [block([x0 + 25, x1 - 25], [y0 + 25, y1 - 25], [50, 110])]),
    ...[[x0 + 90, y0 + 90], [x1 - 90, y0 + 90], [x0 + 90, y1 - 90], [x1 - 90, y1 - 90]].flatMap(([x, y], i) => placed(foot("foot", 50), `${prefix}_foot${i}`, [x, y, 0])),
    ...r.front,
    // Posts under the fixed rail, from the deck plate to the rail: what holds it at the transport height.
    ...(T - 45 > deck + 20 ? [solid(`${prefix}_rail_posts`, "Rail posts", M.aluminium, [x0 + 100, (x0 + x1) / 2, x1 - 100].map((x) => block([x - 20, x + 20], [-b / 2 - 40, -b / 2], [deck + 20, T - 45], 2)))] : []),
  ];
  return { fixed, rear: r.rear, belt: r.belt };
}

/** A signal tower on a host's top at `at`. */
export const tower = (prefix: string, at: V3, pole = 120) => placed(stackLight("tower", pole), prefix, at);
