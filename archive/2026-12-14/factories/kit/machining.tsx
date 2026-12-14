// Parts of the machine shop's machine tools (a vertical machining center, a turning center): the sheet-steel enclosure
// with its sliding glazed doors, the hinged-belt chip conveyor and its cart, the coolant tank with its pump. Each is a
// function of its sizes returning its bodies (./solids.tsx), drawn in its own frame as parts.tsx's are. Sizes are those
// of the machine-tool class the caller names; what no catalogue states is the caller's to label.
import { block, corners, cut, extrude, placed, rect, revolve, solid, tube, X, Y } from "./solids.tsx";
import type { Material, Solid } from "./solids.tsx";
import { M } from "./materials.tsx";
import { castor } from "./parts.tsx";

type R = [number, number];

/**
 * A machine tool's enclosure: two sides, a back and a roof of sheet steel, a front panel round the door opening with
 * a brow leaning back over it, door tracks above and below the opening, a darker skirt round its foot and a toe kick.
 * `window`, when given, glazes an opening in the left side ({ y, z } ranges): where a side-mount magazine is seen.
 */
export function toolEnclosure(id: string, o: { x: R; y: R; z: R; opening: { x: R; z: R }; sheet?: number; window?: { y: R; z: R }; colour?: Material }): Solid[] {
  const [x0, x1] = o.x, [y0, y1] = o.y, [z0, z1] = o.z, t = o.sheet ?? 2, op = o.opening, paint = o.colour ?? M.lightGrey;
  const W = x1 - x0, D = y1 - y0, H = z1 - z0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  const side = (x: number, holes: ReturnType<typeof rect>[] = []) => extrude(X([x, 0, 0]), rect(cy, cz, D, H), [0, t], holes);
  const out: Solid[] = [
    solid(id, "Enclosure", paint, [
      side(x0, o.window ? [rect((o.window.y[0] + o.window.y[1]) / 2, (o.window.z[0] + o.window.z[1]) / 2, o.window.y[1] - o.window.y[0], o.window.z[1] - o.window.z[0], 30)] : []),
      side(x1 - t),
      block([x0, x1], [y1 - t, y1], [z0, z1], 0, "y"),
      block([x0, x1], [y0, y1], [z1 - t, z1]),
      // Y frame: the sketch's axes are (z, x).
      extrude(Y([0, y0, 0]), rect(cz, cx, H, W), [0, t], [rect((op.z[0] + op.z[1]) / 2, (op.x[0] + op.x[1]) / 2, op.z[1] - op.z[0], op.x[1] - op.x[0], 20)]),
      // The sill folded back under the opening, and the brow over it leaning back to the roof.
      block([op.x[0], op.x[1]], [y0, y0 + 120], [op.z[0] - 40, op.z[0]], 0, "x"),
      extrude(X([x0, 0, 0]), corners([[y0, op.z[1] + 120], [y0 + 40, op.z[1] + 120], [y0 + 220, z1], [y0, z1]]), [0, W]),
    ]),
    solid(`${id}_tracks`, "Door tracks", M.anthracite, [
      block([x0 + 40, x1 - 40], [y0 - 75, y0], [op.z[1] + 30, op.z[1] + 90], 8, "x"),
      block([x0 + 40, x1 - 40], [y0 - 75, y0], [op.z[0] - 90, op.z[0] - 50], 4, "x"),
    ]),
    solid(`${id}_skirt`, "Lower skirt", M.anthracite, [
      block([x0 - 4, x1 + 4], [y0 - 4, y0], [110, Math.min(430, op.z[0] - 100)], 0, "y"),
      block([x0 - 4, x0], [y0, y1], [110, 430], 0, "x"),
      block([x1, x1 + 4], [y0, y1], [110, 430], 0, "x"),
    ]),
    solid(`${id}_toe`, "Toe kick", M.graphite, [block([x0 + 20, x1 - 20], [y0 - 140, y0], [0, 110], 40, "x")]),
  ];
  if (o.window)
    out.push(solid(`${id}_window`, "Side window", M.window, [block([x0 - 8, x0], o.window.y, o.window.z, 34, "x")]));
  return out;
}

/**
 * A sliding door of folded sheet with a glazed window, a raised bead top and bottom, a kick plate and a vertical pull
 * handle; its lower left front corner on the origin, its face toward −y, `t` deep. `handle` is the edge the pull is at.
 */
export function slidingDoor(id: string, o: { w: number; h: number; window: { w: number; h: number }; t?: number; handle?: "left" | "right" }): Solid[] {
  const { w, h } = o, t = o.t ?? 36, ww = o.window.w, wh = o.window.h, wz = h / 2 + 60, hx = o.handle === "left" ? 70 : w - 70;
  return [
    solid(id, "Door", M.lightGrey, [
      extrude(Y([0, 0, 0]), rect(h / 2, w / 2, h, w), [0, t], [rect(wz, w / 2, wh, ww, 40)]),
      block([10, w - 10], [-8, 0], [h - 50, h - 20], 6, "x"),
      block([10, w - 10], [-8, 0], [20, 50], 6, "x"),
    ]),
    solid(`${id}_kick`, "Door kick plate", M.stainless, [block([30, w - 30], [-4, 0], [70, 300], 10, "y")]),
    solid(`${id}_glass`, "Door window", M.window, [extrude(Y([0, t / 2 - 6, 0]), rect(wz, w / 2, wh, ww, 40), [0, 12])]),
    solid(`${id}_handle`, "Door handle", M.stainless, [tube([[hx, 0, wz - 260], [hx, -55, wz - 260], [hx, -55, wz + 260], [hx, 0, wz + 260]], 26, 30)]),
  ];
}

/**
 * A hinged-belt chip conveyor: a level run in the machine's trough, an incline up to the discharge head, its drive and
 * chute; drawn along +x from its origin (the run's floor end), `width` across y about it.
 */
export function chipConveyor(id: string, o: { run: number; rise: number; lift: number; width: number }): Solid[] {
  const { run, rise, lift, width: w } = o, y = -w / 2;
  // Y frame: the sketch's axes are (z, x).
  const side = (pts: number[][], [a, b]: R) => extrude(Y([0, a, 0]), corners(pts.map(([x, z, r]) => [z, x, r ?? 0])), [0, b - a]);
  return [
    solid(id, "Chip conveyor", M.lightGrey, [side([[0, 0], [run, 0], [run + lift, rise], [run + lift + 180, rise], [run + lift + 180, rise + 220, 30], [run + lift - 60, rise + 220], [run - 60, 200], [0, 200]], [y, y + w])]),
    solid(`${id}_belt`, "Hinged steel belt", M.steel, [side([[20, 190], [run - 40, 190], [run + lift - 40, rise + 210], [run + lift + 120, rise + 210], [run + lift + 120, rise + 225], [run + lift - 50, rise + 225], [run - 50, 205], [20, 205]], [y + 20, y + w - 20])]),
    solid(`${id}_chute`, "Discharge chute", M.stainless, [side([[run + lift + 60, rise - 140], [run + lift + 260, rise - 140], [run + lift + 180, rise + 10], [run + lift + 100, rise + 10]], [y + 30, y + w - 30])]),
    solid(`${id}_drive`, "Conveyor drive", M.graphite, [revolve([run + lift + 60, y - 220, rise + 120], [0, 1, 0], [[0, 0], [0, 90, 6], [220, 90, 6], [220, 0]], [0, 0, 1])]),
  ];
}

/** A tilting chip cart (a hopper on a frame and four castors), its hopper's low end toward −x, on the floor at the origin. */
export function chipCart(id: string, o: { length?: number; width?: number; height?: number } = {}): Solid[] {
  const L = o.length ?? 700, W = o.width ?? 500, H = o.height ?? 650;
  return [
    solid(id, "Chip cart hopper", M.trafficYellow, [
      extrude(Y([0, -W / 2, 0]), corners([[158, 0, 20], [158, L, 20], [H, L + 140, 10], [H, -60, 10]]), [0, W]),
      cut(extrude(Y([0, -W / 2 + 4, 0]), corners([[162, 4], [162, L - 4], [H + 1, L + 136], [H + 1, -56]]), [0, W - 8])),
    ]),
    solid(`${id}_frame`, "Chip cart frame", M.graphite, [tube([[0, -W / 2 + 20, 143], [L, -W / 2 + 20, 143], [L, W / 2 - 20, 143], [0, W / 2 - 20, 143]], 30, 40), tube([[0, -W / 2 + 20, 143], [-60, -W / 2 + 20, 143], [-60, -W / 2 + 20, 900], [-60, W / 2 - 20, 900], [-60, W / 2 - 20, 143], [0, W / 2 - 20, 143]], 30, 40)]),
    ...[[60, -W / 2 + 60], [L - 60, -W / 2 + 60], [L - 60, W / 2 - 60], [60, W / 2 - 60]].flatMap(([x, y], i) => placed(castor(`${id}c`, 100), `${id}_castor${i}`, [x, y, 0])),
  ];
}

/** A coolant tank with its lid, pump and filter bag, its back lower corner at (−w/2, 0, 0), extending +y by `d`. */
export function coolantTank(id: string, o: { w: number; d: number; h: number }): Solid[] {
  const { w, d, h } = o;
  return [
    solid(id, "Coolant tank", M.anthracite, [block([-w / 2, w / 2], [0, d], [60, h], 30, "y"), cut(block([-w / 2 + 6, w / 2 - 6], [6, d - 6], [66, h + 1], 24, "y"))]),
    solid(`${id}_lid`, "Coolant tank lid", M.lightGrey, [block([-w / 2 + 2, w / 2 - 2], [2, d - 2], [h, h + 12], 28)]),
    solid(`${id}_pump`, "Coolant pump", M.skyBlue, [revolve([w / 2 - 160, d / 2, h + 12], [0, 0, 1], [[0, 0], [0, 80], [200, 80, 10], [230, 60], [230, 0]])]),
    solid(`${id}_skid`, "Coolant tank skid", M.graphite, [block([-w / 2 + 40, w / 2 - 40], [40, d - 40], [0, 60], 6)]),
  ];
}
