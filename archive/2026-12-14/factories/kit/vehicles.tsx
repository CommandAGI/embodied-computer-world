// Parts of the factories' vehicles (forklifts, a reach truck, a pallet truck, mobile robots, a tugger, a trailer): each a
// function of its sizes returning its bodies at the origin of its own frame (placed by `placed`, ./solids.tsx).
// Millimetres; +x the way the vehicle's forks or nose point, z up. A wheel's axle is along y.
import { block, corners, cut, extrude, revolve, rod, solid, tube, Y } from "./solids.tsx";
import type { Material, Solid, V3 } from "./solids.tsx";
import { M } from "./materials.tsx";

/**
 * A wheel of outer diameter `d` and width `w` on an axle along y through `at`: a tyre (rounded shoulders, a tread
 * groove each side) and its rim and hub. The tyre's body is `id` (its link's node: a scene names a wheel by it). The
 * rim's dish faces `outboard` (+1: +y, −1: −y), and `nuts` wheel nuts stand on its face on a ring.
 */
export function wheel(id: string, at: V3, d: number, w: number, o: { rim?: Material; tyre?: Material; rimRatio?: number; outboard?: 1 | -1; nuts?: number } = {}): Solid[] {
  const R = d / 2, r = R * (o.rimRatio ?? 0.55), s = Math.min(w * 0.22, R * 0.18), y0 = at[1] - w / 2, k = o.outboard ?? 1;
  const o0: V3 = [at[0], y0, at[2]], yi = at[1] - (k * w) / 2, ax: V3 = [0, k, 0];
  const face = yi + k * w * 0.63, nr = r * 0.22, nd = Math.max(14, r * 0.07);
  return [
    solid(id, "Tyre", o.tyre ?? M.tyre, [revolve(o0, [0, 1, 0], [[0, r], [0, R - s, 0], [s * 0.35, R - s * 0.2, 0], [s, R, 0], [w - s, R, 0], [w - s * 0.35, R - s * 0.2, 0], [w, R - s, 0], [w, r]], [0, 0, 1]),
      ...[0.3, 0.7].map((f) => cut(revolve([at[0], y0 + w * f - 4, at[2]], [0, 1, 0], [[0, R - 8], [0, R + 1], [8, R + 1], [8, R - 8]], [0, 0, 1])))]),
    solid(`${id}_rim`, "Rim", o.rim ?? M.lightGrey, [revolve([at[0], yi + k * w * 0.08, at[2]], ax, [[0, 0], [0, r], [w * 0.84, r], [w * 0.84, r * 0.45], [w * 0.55, r * 0.35], [w * 0.55, 0]], [0, 0, 1])]),
    solid(`${id}_hub`, "Hub", M.steel, [revolve([at[0], yi, at[2]], ax, [[0, 0], [0, r * 0.3, 0], [w * 0.08, r * 0.3, 0], [w * 0.08, 0]], [0, 0, 1])]),
    ...(o.nuts ? [solid(`${id}_nuts`, "Wheel nuts", M.zinc, Array.from({ length: o.nuts }, (_, i) => {
      const t = (2 * Math.PI * i) / o.nuts!, x = at[0] + nr * Math.cos(t), z = at[2] + nr * Math.sin(t);
      return rod([x, face, z], [x, face + k * nd * 0.7, z], nd);
    }))] : []),
  ];
}

/** A forklift seat with a suspension base, its cushion's front edge at x = 0, on z = 0, facing +x. */
export function seat(id: string, w = 480): Solid[] {
  return [
    solid(`${id}_base`, "Seat suspension", M.graphite, [block([-380, 20], [-w / 2 + 40, w / 2 - 40], [0, 90], 20)]),
    solid(id, "Seat cushion", M.blackPlastic, [extrude(Y([0, -w / 2, 0]), corners([[90, -420, 30], [90, 0, 30], [170, 0, 40], [170, -420, 40]]), [0, w])]),
    solid(`${id}_back`, "Seat back", M.blackPlastic, [extrude(Y([0, -w / 2 + 10, 0]), corners([[170, -400, 0], [170, -330, 0], [700, -400, 60], [700, -480, 50]]), [0, w - 20])]),
  ];
}

/** A steering wheel of diameter `d` on a column from `foot` to `hub` (the wheel square to the column). */
export function steeringWheel(id: string, foot: V3, hub: V3, d = 330): Solid[] {
  const n = [hub[0] - foot[0], hub[1] - foot[1], hub[2] - foot[2]], l = Math.hypot(...n), a: V3 = [n[0] / l, n[1] / l, n[2] / l];
  const ref: V3 = [-a[2], 0, a[0]];
  return [
    solid(`${id}_column`, "Steering column", M.graphite, [rod(foot, [hub[0] - a[0] * 20, hub[1] - a[1] * 20, hub[2] - a[2] * 20], 60)]),
    solid(id, "Steering wheel", M.blackPlastic, [
      revolve(hub, a, [[-14, d / 2 - 14, 14], [-14, d / 2 + 14, 14], [14, d / 2 + 14, 14], [14, d / 2 - 14, 14]], ref),
      // Two spokes from the hub's rim to the wheel's.
      tube([[hub[0] + ref[0] * 40, hub[1], hub[2] + ref[2] * 40], [hub[0] + ref[0] * (d / 2 - 14), hub[1], hub[2] + ref[2] * (d / 2 - 14)]], 22),
      tube([[hub[0] - ref[0] * 40, hub[1], hub[2] - ref[2] * 40], [hub[0] - ref[0] * (d / 2 - 14), hub[1], hub[2] - ref[2] * (d / 2 - 14)]], 22),
    ]),
    solid(`${id}_hub`, "Steering wheel hub", M.graphite, [revolve([hub[0] - a[0] * 20, hub[1] - a[1] * 20, hub[2] - a[2] * 20], a, [[0, 0], [0, 45], [44, 38], [44, 0]], ref)]),
  ];
}

/**
 * A fork tine (ISO 2328 class II: `section` [width, thickness]): a shank up the carriage at x 0..thickness and a blade
 * of `length` along +x on z = 0, its tip tapered, centred on y.
 */
export function forkTine(id: string, y: number, length: number, shank = 520, section: [number, number] = [125, 40]): Solid {
  const [w, t] = section;
  return solid(id, "Fork", M.graphite, [extrude(Y([0, y - w / 2, 0]), corners([[0, 0], [shank, 0], [shank, t], [t, t, 40], [t, length - 150], [8, length], [0, length]]), [0, w])]);
}

/** An overhead guard of round tubes over [x0, x1] × [-w/2, w/2] at `top`, its posts from `footF` (front) and `footR` (rear) heights up to its frame's underside (a beacon stands on the frame's side rail at y = ±(w/2 − 30)). */
export function overheadGuard(id: string, x0: number, x1: number, w: number, top: number, footF: number, footR: number, rake = 120): Solid[] {
  const y = w / 2 - 30;
  const posts = [-1, 1].flatMap((s) => [
    solid(`${id}_front${s > 0 ? "l" : "r"}`, "Guard front post", M.graphite, [tube([[x1 - rake, s * y, footF], [x1, s * y, top - 20]], 60)]),
    solid(`${id}_rear${s > 0 ? "l" : "r"}`, "Guard rear post", M.graphite, [tube([[x0, s * y, footR], [x0, s * y, top - 20]], 60)]),
  ]);
  const slats = Array.from({ length: 9 }, (_, i) => block([x0 + 60 + i * ((x1 - x0 - 120) / 9) + 14, x0 + 60 + (i + 1) * ((x1 - x0 - 120) / 9) - 14], [-y, y], [top - 12, top + 8]));
  // Operator boarding grab handle on left front post & twin convex side mirrors near upper front posts
  const gx = x1 - rake * 0.42;
  const grab = solid(`${id}_grab`, "Boarding grab handle", M.blackPlastic, [tube([[gx, y + 25, footF + 420], [gx - 25, y + 72, footF + 460], [gx + 10, y + 72, footF + 820], [gx + 30, y + 25, footF + 860]], 26, 20)]);
  const mirrors = [-1, 1].flatMap((s) => {
    const k = s > 0 ? "l" : "r";
    return [
      solid(`${id}_mirror_arm_${k}`, "Mirror arm", M.graphite, [tube([[x1 - 30, s * y, top - 220], [x1 - 50, s * (y + 115), top - 200]], 16, 12)]),
      solid(`${id}_mirror_${k}`, "Side mirror housing", M.blackPlastic, [block([x1 - 75, x1 - 35], [s * (y + 100) - 42, s * (y + 100) + 42], [top - 295, top - 135], 14)]),
    ];
  });
  return [...posts, grab, ...mirrors, solid(id, "Overhead guard", M.graphite, [block([x0 - 30, x1], [-y - 30, y + 30], [top - 20, top + 20], 30), cut(block([x0 + 90, x1 - 90], [-y + 30, y - 30], [top - 30, top + 30], 10)), ...slats])];
}

/** A propane cylinder (33 lb forklift tank, about Ø 305 × 760 mm) lying along y, centred on `at`, strapped to its cradle with brass valve, handwheel, and braided fuel hose. */
export function lpgTank(id: string, at: V3): Solid[] {
  return [
    solid(id, "Propane cylinder", M.signalWhite, [revolve([at[0], at[1] - 380, at[2]], [0, 1, 0], [[0, 0], [0, 110, 0], [30, 152, 60], [730, 152, 60], [760, 110, 0], [760, 0]], [0, 0, 1])]),
    // Valve guard collar shroud on valve end
    solid(`${id}_collar`, "Cylinder valve collar", M.lightGrey, [revolve([at[0], at[1] + 345, at[2]], [0, 1, 0], [[0, 108], [0, 118], [72, 118], [72, 108]], [0, 0, 1])]),
    // Brass shutoff valve body + handwheel + regulator hex nut
    solid(`${id}_valve`, "Cylinder brass valve", M.brass, [
      rod([at[0], at[1] + 375, at[2]], [at[0], at[1] + 448, at[2]], 28),
      revolve([at[0], at[1] + 432, at[2]], [0, 1, 0], [[0, 0], [0, 44, 4], [14, 44, 4], [14, 0]], [0, 0, 1]),
      rod([at[0], at[1] + 412, at[2]], [at[0] + 46, at[1] + 412, at[2] - 18], 22),
    ]),
    // Braided stainless/black LPG fuel hose curving from brass valve into engine cowl
    solid(`${id}_hose`, "Braided LPG fuel hose", M.steel, [tube([
      [at[0] + 42, at[1] + 412, at[2] - 18],
      [at[0] + 125, at[1] + 390, at[2] - 95],
      [at[0] + 185, at[1] + 290, at[2] - 240],
      [at[0] + 210, at[1] + 190, at[2] - 340],
    ], 18, 45)]),
    // Twin steel retention straps & zinc toggle latches around cylinder body
    solid(`${id}_straps`, "Tank retention straps", M.graphite, [-220, 220].map((dy) =>
      revolve([at[0], at[1] + dy - 18, at[2]], [0, 1, 0], [[0, 151], [0, 160], [36, 160], [36, 151]], [0, 0, 1])
    )),
    solid(`${id}_latches`, "Strap toggle latches", M.zinc, [-220, 220].map((dy) =>
      block([at[0] - 172, at[0] - 148], [at[1] + dy - 22, at[1] + dy + 22], [at[2] - 42, at[2] + 36], 4)
    )),
    solid(`${id}_cradle`, "Cylinder cradle", M.graphite, [block([at[0] - 170, at[0] + 170], [at[1] - 300, at[1] - 260], [at[2] - 200, at[2] - 152], 6), block([at[0] - 170, at[0] + 170], [at[1] + 260, at[1] + 300], [at[2] - 200, at[2] - 152], 6)]),
  ];
}

/** A safety laser scanner (SICK nanoScan3 class, 80 × 80 × 85 mm, yellow with a black window) facing `yaw` from +x, its base at `at`. */
export function laserScanner(id: string, at: V3, yaw = 0): Solid[] {
  const c = Math.cos(yaw), s = Math.sin(yaw), w: V3 = [at[0] + c * 38, at[1] + s * 38, at[2] + 40];
  return [
    // The window sits in a round seat cut in the body, so the two meet at its faces.
    solid(id, "Safety scanner", M.trafficYellow, [block([at[0] - 40, at[0] + 40], [at[1] - 40, at[1] + 40], [at[2], at[2] + 85], 10), cut(revolve([w[0], w[1], at[2] + 20], [0, 0, 1], [[0, 0], [0, 32], [45, 32], [45, 0]]))]),
    solid(`${id}_window`, "Scanner window", M.screenOff, [revolve([w[0], w[1], at[2] + 20], [0, 0, 1], [[0, 0], [0, 32], [45, 32], [45, 0]])]),
  ];
}

/** A rotating warning beacon (Ø 100 mm, blue or amber), its foot on `at`. */
export function beacon(id: string, at: V3, lens: Material = M.ledBlue): Solid[] {
  return [
    solid(`${id}_base`, "Beacon base", M.graphite, [revolve(at, [0, 0, 1], [[0, 0], [0, 50, 4], [25, 50, 0], [25, 0]])]),
    solid(id, "Beacon lens", lens, [revolve([at[0], at[1], at[2] + 25], [0, 0, 1], [[0, 0], [0, 44], [70, 40, 20], [90, 0]])]),
  ];
}

/** A tow hitch: a jaw and its pin, centred on `at`, the jaw open toward `dir` (+1: +x). */
export function hitch(id: string, at: V3, dir = -1): Solid[] {
  const x = at[0];
  return [
    // Its jaws are bored for the pin, which stands in the bore.
    solid(id, "Tow hitch", M.graphite, [block([Math.min(x, x + dir * 120), Math.max(x, x + dir * 120)], [at[1] - 60, at[1] + 60], [at[2] - 40, at[2] + 40], 10), cut(block([Math.min(x + dir * 40, x + dir * 130), Math.max(x + dir * 40, x + dir * 130)], [at[1] - 61, at[1] + 61], [at[2] - 18, at[2] + 18], 4)), cut(rod([x + dir * 80, at[1], at[2] - 41], [x + dir * 80, at[1], at[2] + 41], 24))]),
    solid(`${id}_pin`, "Hitch pin", M.zinc, [rod([x + dir * 80, at[1], at[2] - 70], [x + dir * 80, at[1], at[2] + 90], 24)]),
  ];
}

/** A battery box (a lead-acid traction battery's steel case) between corner ranges, its lid rounded. */
export const batteryBox = (id: string, x: [number, number], y: [number, number], z: [number, number]): Solid =>
  solid(id, "Traction battery", M.graphite, [block(x, y, z, 12), cut(block([x[0] + 20, x[1] - 20], [y[0] + 20, y[1] - 20], [z[1] - 6, z[1] + 1], 8))]);

/** A cylinder (a hydraulic ram: barrel and rod) from `a` to `b`, the barrel `split` of the way. */
export function ram(id: string, a: V3, b: V3, d = 80, split = 0.55): Solid[] {
  const m: V3 = [a[0] + (b[0] - a[0]) * split, a[1] + (b[1] - a[1]) * split, a[2] + (b[2] - a[2]) * split];
  return [solid(id, "Hydraulic cylinder", M.graphite, [rod(a, m, d)]), solid(`${id}_rod`, "Cylinder rod", M.chrome, [rod(m, b, d * 0.5)])];
}


/** A side profile, its points [x, z, r?], as the outline of a sketch on a Y frame (whose sketch axes are z, then x). */
export const side = (points: number[][]) => corners(points.map(([x, z, r]) => [z, x, r ?? 0]));
/**
 * A mast channel's section in plan (a sketch on a Z frame): an I of flange width `fx` along x and depth `dy` along y,
 * centred on (cx, cy), flanges `tf` and web `tw` thick.
 */
export function iSection(cx: number, cy: number, fx: number, dy: number, tf = 12, tw = 14) {
  const a = fx / 2, b = dy / 2, w = tw / 2;
  return corners([[cx - a, cy - b], [cx + a, cy - b], [cx + a, cy - b + tf], [cx + w, cy - b + tf], [cx + w, cy + b - tf], [cx + a, cy + b - tf], [cx + a, cy + b], [cx - a, cy + b], [cx - a, cy + b - tf], [cx - w, cy + b - tf], [cx - w, cy - b + tf], [cx - a, cy - b + tf]]);
}
