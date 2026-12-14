// Parts shared by the factory machines: each a function of its sizes that returns its bodies, drawn at the origin of
// its own frame (placed by `placed`, solids.tsx). Dimensions are those of the common catalogue part each draws, named
// beside it; a value not read from a catalogue says "assumed".
import { block, circle, corners, cut, extrude, placed, rect, revolve, rod, solid, tube, X, Y, Z } from "./solids.tsx";
import type { Leaf, Material, Solid, V3 } from "./solids.tsx";
import { M } from "./materials.tsx";

/**
 * The outline of a 40-series aluminium T-slot profile across its length, `s` mm square (40 by default; item's and
 * Bosch Rexroth's 40×40 L: 8 mm slot opening, about 12 mm deep, a 6.8 mm core bore for an M8 tap). The slot's
 * undercut is drawn as its opening: what is seen from outside.
 */
export function slotProfile(cx: number, cy: number, s = 40) {
  const h = s / 2, o = s * 0.1025, d = s * 0.15, r = s * 0.04;
  // Counter-clockwise from the lower left corner; each side has its slot at its middle.
  const pts: number[][] = [
    [cx - h, cy - h, r], [cx - o, cy - h], [cx - o, cy - h + d], [cx + o, cy - h + d], [cx + o, cy - h],
    [cx + h, cy - h, r], [cx + h, cy - o], [cx + h - d, cy - o], [cx + h - d, cy + o], [cx + h, cy + o],
    [cx + h, cy + h, r], [cx + o, cy + h], [cx + o, cy + h - d], [cx - o, cy + h - d], [cx - o, cy + h],
    [cx - h, cy + h, r], [cx - h, cy + o], [cx - h + d, cy + o], [cx - h + d, cy - o], [cx - h, cy - o],
  ];
  return { outer: corners(pts), bore: circle(cx, cy, s * 0.085) };
}
/** A T-slot profile from `a` to `b` along one axis (the two points differ in one coordinate). */
export function profile(id: string, name: string, a: V3, b: V3, s = 40): Solid {
  const k = [0, 1, 2].find((i) => Math.abs(a[i] - b[i]) > 1e-6) as number, lo = Math.min(a[k], b[k]), len = Math.abs(a[k] - b[k]);
  const at: V3 = [a[0], a[1], a[2]];
  at[k] = lo;
  const f = k === 0 ? X(at) : k === 1 ? Y(at) : Z(at);
  // The sketch's own axes on each frame: X (y, z), Y (z, x), Z (x, y); the profile is centred on the line.
  const { outer, bore } = slotProfile(0, 0, s);
  return solid(id, name, M.aluminium, [extrude(f, outer, [0, len], [bore])]);
}

/** A levelling foot (Ø 60 mm pad, M12 stem; item's Leveling Feet D60 M12 class), its pad on z = 0, `h` to the stem's top. */
export function foot(id: string, h = 90): Solid[] {
  return [
    solid(`${id}_pad`, "Levelling foot pad", M.blackPlastic, [revolve([0, 0, 0], [0, 0, 1], [[0, 0], [0, 30, 3], [12, 30, 3], [18, 14], [18, 0]])]),
    solid(`${id}_stem`, "Levelling foot stem", M.zinc, [rod([0, 0, 18], [0, 0, h], 12), extrude(Z([0, 0, Math.max(18, h - 30)]), corners([[-9.5, -5.5], [0, -11], [9.5, -5.5], [9.5, 5.5], [0, 11], [-9.5, 5.5]]), [0, 10])]),
  ];
}

/** A swivel castor of wheel diameter `d` (a 100 mm or 125 mm industrial castor, Tente/Blickle class: top plate, fork, polyurethane wheel), its tread on z = 0. */
export function castor(id: string, d = 100): Solid[] {
  const r = d / 2, w = d * 0.32, top = d * 1.28, fork = w / 2 + 4;
  return [
    solid(`${id}_plate`, "Castor top plate", M.zinc, [block([-d * 0.45, d * 0.45], [-d * 0.38, d * 0.38], [top - 6, top], 6)]),
    solid(`${id}_fork`, "Castor fork", M.zinc, [
      revolve([0, 0, top - 18], [0, 0, 1], [[0, 0], [0, d * 0.3], [12, d * 0.3], [12, 0]]),
      extrude(X([-r * 0.15, 0, 0]), corners([[fork, r, 0], [fork + 4, r, 0], [fork + 4, top - 18, 0], [fork, top - 18, 0]]), [-6, 6]),
      extrude(X([-r * 0.15, 0, 0]), corners([[-fork - 4, r, 0], [-fork, r, 0], [-fork, top - 18, 0], [-fork - 4, top - 18, 0]]), [-6, 6]),
      block([-r * 0.15 - 6, -r * 0.15 + 6], [-fork - 4, fork + 4], [top - 24, top - 18]),
    ]),
    // The tyre on its hub; the hub spans the fork between its side plates (its axle), so the wheel hangs on the fork.
    solid(`${id}_wheel`, "Castor wheel", M.polyurethane, [revolve([-r * 0.15, -w / 2, r], [0, 1, 0], [[0, r * 0.55], [0, r - 4, 0], [3, r, 0], [w - 3, r, 0], [w, r - 4, 0], [w, r * 0.55]], [0, 0, 1])]),
    solid(`${id}_hub`, "Castor hub", M.greyPlastic, [revolve([-r * 0.15, -fork, r], [0, 1, 0], [[0, 0], [0, r * 0.55], [2 * fork, r * 0.55], [2 * fork, 0]], [0, 0, 1])]),
  ];
}

/** A three-tier signal tower (Patlite LR6 / Werma KombiSIGN 71 class: Ø 60 mm tiers on a pole), its foot on the origin. */
export function stackLight(id: string, pole = 300, lenses: string[] = ["ledRed", "ledAmber", "ledGreen"]): Solid[] {
  const r = 30, tier = 60, out: Solid[] = [
    solid(`${id}_base`, "Signal tower base", M.graphite, [revolve([0, 0, 0], [0, 0, 1], [[0, 0], [0, 32, 4], [14, 32, 3], [24, 12], [24, 0]])]),
    solid(`${id}_pole`, "Signal tower pole", M.stainless, [rod([0, 0, 24], [0, 0, pole], 20)]),
  ];
  lenses.forEach((m, i) => {
    const z = pole + i * tier;
    out.push(solid(`${id}_tier${i + 1}`, `Signal tower tier ${i + 1}`, M[m], [revolve([0, 0, z], [0, 0, 1], [[0, 0], [0, r], [tier - 4, r], [tier - 4, 0]])]));
    out.push(solid(`${id}_ring${i + 1}`, `Signal tower ring ${i + 1}`, M.graphite, [revolve([0, 0, z + tier - 4], [0, 0, 1], [[0, 0], [0, r + 0.5], [4, r + 0.5], [4, 0]])]));
  });
  out.push(solid(`${id}_cap`, "Signal tower cap", M.graphite, [revolve([0, 0, pole + lenses.length * tier], [0, 0, 1], [[0, 0], [0, r, 3], [14, r - 4, 4], [18, 0]])]));
  return out;
}

/**
 * An operator panel on a swing arm (a 15.6 in touch panel, 400 × 260 × 60 mm, Rittal CP 120 arm class), the arm's root
 * on the origin, the panel facing −y. `reach` is how far the panel stands out from the root.
 */
export function hmi(id: string, reach = 350, rise = 250, w = 400, h = 260): Solid[] {
  return [
    solid(`${id}_arm`, "Panel arm", M.lightGrey, [tube([[0, 0, 0], [0, 0, rise], [0, -reach, rise]], 48, 60)]),
    solid(`${id}_case`, "Panel case", M.anthracite, [block([-w / 2, w / 2], [-reach - 60, -reach], [rise - h / 2 + 40, rise + h / 2 + 40], 14, "y")]),
    solid(`${id}_glass`, "Panel touch screen", M.screen, [block([-w / 2 + 22, w / 2 - 22], [-reach - 62, -reach - 60], [rise - h / 2 + 62, rise + h / 2 + 18], 4, "y")]),
  ];
}

/** An emergency stop (a 40 mm red mushroom head on a yellow enclosure, IEC 60947-5-5), facing −y, its back on the origin. */
export function estop(id: string): Solid[] {
  return [
    solid(`${id}_box`, "Emergency stop enclosure", M.trafficYellow, [block([-36, 36], [-60, 0], [-36, 36], 6, "y")]),
    solid(`${id}_head`, "Emergency stop head", M.red, [revolve([0, -60, 0], [0, -1, 0], [[0, 0], [0, 12], [10, 12], [12, 20, 2], [20, 20, 3], [24, 0]], [0, 0, 1])]),
  ];
}

/** A push button (22 mm, IEC 60947-5-1) of material `m`, its bezel on the origin facing −y. */
export function button(id: string, m: string): Solid[] {
  return [
    solid(`${id}_bezel`, "Button bezel", M.chrome, [revolve([0, 0, 0], [0, -1, 0], [[0, 0], [0, 15], [4, 15, 1], [6, 0]], [0, 0, 1])]),
    solid(`${id}_cap`, "Button cap", M[m], [revolve([0, -6, 0], [0, -1, 0], [[0, 0], [0, 11], [5, 11, 1], [6, 0]], [0, 0, 1])]),
  ];
}

/**
 * A sheet-steel enclosure: an outer box with its vertical edges rounded `r`, a door seam cut 2 mm into the front
 * (−y) face around each door, a handle per door and louvres on the sides. Lower corner at (x0, y0, z0).
 */
export function cabinet(id: string, name: string, m: Material, [x0, x1]: [number, number], [y0, y1]: [number, number], [z0, z1]: [number, number], o: { doors?: number; r?: number; louvres?: boolean; handle?: boolean } = {}): Solid[] {
  const r = o.r ?? 8, doors = o.doors ?? 0, out: Solid[] = [], leaves: Leaf[] = [block([x0, x1], [y0, y1], [z0, z1], r)];
  const W = (x1 - x0) / Math.max(1, doors);
  for (let i = 0; i < doors; i++) {
    const a = x0 + i * W + 25, b = x0 + (i + 1) * W - 25;
    // A seam: a 2 mm groove, 3 mm wide, round the door's edge.
    const outer = rect((a + b) / 2, (z0 + z1) / 2, b - a, z1 - z0 - 50, 6), inner = rect((a + b) / 2, (z0 + z1) / 2, b - a - 6, z1 - z0 - 56, 4);
    leaves.push(cut(extrude(Y([0, y0, 0]), corners((outer as { points: number[][] }).points.map(([x, z, rr]) => [z, x, rr])), [-1, 2], [corners((inner as { points: number[][] }).points.map(([x, z, rr]) => [z, x, rr]))])));
    if (o.handle !== false)
      out.push(solid(`${id}_handle${i + 1}`, `${name} handle ${i + 1}`, M.graphite, [tube([[b - 40, y0, (z0 + z1) / 2 - 90], [b - 40, y0 - 30, (z0 + z1) / 2 - 90], [b - 40, y0 - 30, (z0 + z1) / 2 + 90], [b - 40, y0, (z0 + z1) / 2 + 90]], 14, 12)]));
  }
  if (o.louvres)
    for (const x of [x0, x1])
      for (let k = 0; k < 6; k++) {
        const z = z0 + (z1 - z0) * 0.55 + k * 22;
        leaves.push(cut(extrude(X([x - 3, 0, 0]), rect((y0 + y1) / 2, z, (y1 - y0) * 0.45, 7, 3.4), [0, 6])));
      }
  out.unshift(solid(id, name, m, leaves));
  return out;
}

/** A frame of T-slot profiles round a box (four posts, top and bottom rings), its feet under the posts. */
export function profileFrame(id: string, [x0, x1]: [number, number], [y0, y1]: [number, number], [z0, z1]: [number, number], s = 40, feet = true): Solid[] {
  const h = s / 2, out: Solid[] = [];
  const posts: [number, number][] = [[x0 + h, y0 + h], [x1 - h, y0 + h], [x1 - h, y1 - h], [x0 + h, y1 - h]];
  posts.forEach(([x, y], i) => out.push(profile(`${id}_post${i + 1}`, `Frame post ${i + 1}`, [x, y, z0], [x, y, z1], s)));
  for (const [k, z] of [[0, z0 + h], [1, z1 - h]] as const) {
    out.push(profile(`${id}_rail${k}a`, "Frame rail", [x0 + s, y0 + h, z], [x1 - s, y0 + h, z], s), profile(`${id}_rail${k}b`, "Frame rail", [x0 + s, y1 - h, z], [x1 - s, y1 - h, z], s));
    out.push(profile(`${id}_rail${k}c`, "Frame rail", [x0 + h, y0 + s, z], [x0 + h, y1 - s, z], s), profile(`${id}_rail${k}d`, "Frame rail", [x1 - h, y0 + s, z], [x1 - h, y1 - s, z], s));
  }
  if (feet)
    posts.forEach(([x, y], i) => out.push(...placed(foot(`foot`, z0), `${id}_f${i + 1}`, [x, y, 0])));
  return out;
}

/** A conveyor roller (Interroll series 1700 class: Ø d steel tube, `len` between the frame's sides) along y, centred on `at`. */
export function roller(id: string, at: V3, len: number, d = 50, m = "zinc"): Solid {
  return solid(id, "Roller", M[m], [revolve([at[0], at[1] - len / 2, at[2]], [0, 1, 0], [[0, 0], [0, d / 2 - 1.5, 0], [1.5, d / 2], [len - 1.5, d / 2], [len, d / 2 - 1.5, 0], [len, 0]], [0, 0, 1])]);
}

/** A cable from point to point through `via`, Ø d, its bends `bend` (an umbilical, a sensor lead). */
export const cable = (id: string, points: V3[], d = 10, m = "cable", bend = 0): Solid => solid(id, "Cable", M[m], [tube(points, d, bend || d * 3)]);

/** A rounded label plate (a nameplate, a hazard sign) of w × h on the face at y = y0, facing −y. */
export const plate = (id: string, name: string, m: string, at: V3, w: number, h: number): Solid =>
  solid(id, name, M[m], [block([at[0] - w / 2, at[0] + w / 2], [at[1] - 1, at[1]], [at[2] - h / 2, at[2] + h / 2], 3, "y")]);
