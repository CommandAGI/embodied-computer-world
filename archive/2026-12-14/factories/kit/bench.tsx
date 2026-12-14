// Parts shared by the electronics test and bench machines (flying-probe tester, ICT, fixture, coater, ESD bench, reel
// cart): each a function of its sizes that returns its bodies. Millimetres; z up. Sizes not read from a catalogue say
// "assumed" beside them.
import { block, circle, corners, extrude, revolve, solid, X, Y, Z } from "./solids.tsx";
import type { Frame, Loop, Material, Solid, V3 } from "./solids.tsx";
import { M } from "./materials.tsx";

const frameOn = (axis: "x" | "y" | "z", at: V3): Frame => (axis === "x" ? X(at) : axis === "y" ? Y(at) : Z(at));

/** The `n` windows of a spoked reel flange between radii r0 and r1: rounded sectors, as EIA-481 reels are moulded. */
function windows(n: number, r0: number, r1: number): Loop[] {
  const out: Loop[] = [], half = Math.PI / n - 0.22;
  for (let k = 0; k < n; k++) {
    const a = (2 * Math.PI * k) / n, p = (r: number, t: number) => [r * Math.cos(t), r * Math.sin(t)];
    const [a0, a1] = [a - half, a + half], rr = Math.min(6, (r1 - r0) / 4);
    out.push(corners([[...p(r0, a0), rr], [...p(r1, a0), rr], [...p(r1, (a0 + a1) / 2), 0], [...p(r1, a1), rr], [...p(r0, a1), rr]]));
  }
  return out;
}

/**
 * A component reel to EIA-481-D: flanges of diameter `A` (178 mm for a 7-inch reel, 330 mm for a 13-inch), a hub of
 * 60 mm (7-inch) or 100 mm (13-inch), a 13.0 mm arbor hole, the flanges `tape + 2.4` mm apart (EIA-481's W1 for 8 to
 * 24 mm tape), 1.6 mm thick (assumed), and the carrier tape wound on it to 78 % of the flange (assumed). Its axis is
 * along `axis`, its lower flange's outer face at `at`. Two bodies: the reel, and the wound tape.
 */
export function reel(id: string, A: number, tape: number, at: V3, axis: "x" | "y" | "z" = "z", m: Material = M.bluePlastic): Solid[] {
  const r = A / 2, hub = A > 250 ? 50 : 30, t = 1.6, W = tape + 2.4, f = frameOn(axis, at), arbor = circle(0, 0, 6.5);
  return [
    solid(id, `Reel ${Math.round(A / 25.4)} in`, m, [
      extrude(f, circle(0, 0, r), [0, t], [arbor, ...windows(A > 250 ? 6 : 3, hub + 6, r - 10)]),
      extrude(f, circle(0, 0, hub), [t, t + W], [arbor]),
      extrude(f, circle(0, 0, r), [t + W, 2 * t + W], [arbor, ...windows(A > 250 ? 6 : 3, hub + 6, r - 10)]),
    ]),
    solid(`${id}_tape`, "Carrier tape, wound", M.esdBlack, [extrude(f, circle(0, 0, r * 0.78), [t + 0.4, t + W - 0.4], [circle(0, 0, hub + 0.3)])]),
  ];
}

/** A window panel: a sheet-steel frame of width `rim` round a glazed opening, in the plane y = y0 facing −y, `d` thick. */
export function windowPanel(id: string, name: string, frameMat: Material, [x0, x1]: [number, number], y0: number, [z0, z1]: [number, number], rim = 60, d = 20, glass: Material = M.tintedWindow): Solid[] {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, h = z1 - z0;
  // Y frame: the sketch's axes are (z, x).
  return [
    solid(id, name, frameMat, [extrude(Y([0, y0, 0]), corners([[z0, x0, 8], [z0, x1, 8], [z1, x1, 8], [z1, x0, 8]]), [0, d], [corners([[z0 + rim, x0 + rim, 6], [z0 + rim, x1 - rim, 6], [z1 - rim, x1 - rim, 6], [z1 - rim, x0 + rim, 6]])])]),
    solid(`${id}_glass`, `${name} glazing`, glass, [block([cx - w / 2 + rim - 4, cx + w / 2 - rim + 4], [y0 + d / 2 - 3, y0 + d / 2 + 3], [cz - h / 2 + rim - 4, cz + h / 2 - rim + 4], 4, "y")]),
  ];
}

/** A test probe: a spring-loaded pogo pin, its tip at `at`, pointing down, `len` long (a 1.0 mm plunger in a barrel). */
export const probePin = (len = 40) => [[0, 0], [0, 0.4], [2, 0.5], [6, 0.5], [7, 0.75], [len - 6, 0.75], [len - 6, 1.1], [len, 1.1], [len, 0]];

/** A probe head: a carriage with its motor and a pogo pin under it, the pin's tip at the origin. */
export function probeHead(id: string, name: string, m: Material = M.anthracite): Solid[] {
  return [
    solid(id, name, m, [block([-22, 22], [-30, 30], [62, 150], 6)]),
    solid(`${id}_motor`, `${name} motor`, M.graphite, [revolve([0, 0, 150], [0, 0, 1], [[0, 0], [0, 16, 2], [40, 16, 2], [40, 0]])]),
    solid(`${id}_quill`, `${name} quill`, M.steel, [revolve([0, 0, 62], [0, 0, -1], [[0, 0], [0, 5], [18, 5], [22, 2.5], [22, 0]])]),
    solid(`${id}_pin`, `${name} probe`, M.brass, [revolve([0, 0, 40], [0, 0, -1], probePin(40))]),
  ];
}

/** A row of conveyor rails along x at transport height T, the board `width` between them: two anodised rails, each with its belt. */
export function railPair(id: string, [x0, x1]: [number, number], width: number, T: number): Solid[] {
  return [-1, 1].flatMap((s, i) => [
    solid(`${id}${i}`, `Conveyor rail ${i + 1}`, M.aluminium, [block([x0, x1], s < 0 ? [-width / 2 - 30, -width / 2] : [width / 2, width / 2 + 30], [T - 50, T + 4], 3, "x")]),
  ]);
}
