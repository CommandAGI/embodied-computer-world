// Parts of the robot-assembly benches and the cleanroom (global/devices/assembly-workbench, torque-driver-arm,
// harness-board, eol-test-stand, robot-actuator, air-shower, gowning-bench, softwall-cleanroom): each a function of its
// sizes that returns its bodies at the origin of its own frame (placed by `placed`, ./solids.tsx). Millimetres, z up,
// −y toward the person who works it. A size not read from a catalogue says "assumed".
import { block, circle, corners, cut, extrude, rect, revolve, rod, solid, tube, X, Y, Z } from "./solids.tsx";
import type { Leaf, Solid, V3 } from "./solids.tsx";
import { M } from "./materials.tsx";

/**
 * A small-parts bin of the AkroBin 30220 class (7-3/8 × 4-1/8 × 3 in: 187 long, 105 wide, 76 high; akro-mils.com), its
 * open scoop front toward −y and its back hook on y = 0, its floor on z = 0. Drawn from its side outline, cut hollow.
 */
export function bin(id: string, m = "bluePlastic", w = 105, d = 187, h = 76): Solid {
  const t = 2.2, front = h * 0.55;
  const side = (o: number) => corners([[-d + o, o, 3], [-o, o, 2], [-o, h - o, 2], [-d * 0.18, h - o], [-d + o, front - o, 3]]);
  return solid(id, "Parts bin", M[m], [
    extrude(X([-w / 2, 0, 0]), side(0), [0, w]),
    cut(extrude(X([-w / 2 + t, 0, 0]), corners([[-d + t + 6, t, 3], [-t, t, 2], [-t, h + 5], [-d + t + 6, h + 5]]), [0, w - 2 * t])),
    extrude(Y([0, 0, 0]), rect(h - 6, 0, 10, w * 0.5, 2), [0, 8]),
  ]);
}

/** A louvred rail of the bins' class (a 1.2 mm steel rail with a hanging lip), `len` long along x, its face on y = 0, top at z = 0. */
export const binRail = (id: string, len: number): Solid =>
  solid(id, "Bin rail", M.lightGrey, [extrude(X([-len / 2, 0, 0]), corners([[0, -60], [12, -60], [12, -45], [4, -45], [4, 0, 1], [0, 0]]), [0, len])]);

/** A screwdriver hanging tip down (a 6 × 100 mm blade, a Ø32 handle), its hook at the origin. */
export function screwdriver(id: string, m = "orange", blade = 100): Solid[] {
  return [
    // It hangs from the rail by a wire hook: out from the rail's face, then down to the handle's end.
    solid(`${id}_handle`, "Screwdriver handle", M[m], [revolve([0, -20, -15], [0, 0, -1], [[0, 0], [0, 12, 3], [8, 16, 4], [95, 15, 4], [105, 9], [110, 0]]), rod([0, 0, 0], [0, -22, 0], 4), rod([0, -20, 2], [0, -20, -15], 4)]),
    solid(`${id}_blade`, "Screwdriver blade", M.chrome, [rod([0, -20, -125], [0, -20, -125 - blade], 6)]),
  ];
}
/** An open-end spanner (a 13 mm, 170 mm long) hanging from its ring on the origin, in the plane y = −20. */
export const spanner = (id: string): Solid => solid(id, "Spanner", M.chrome, [
  // On a Y frame the sketch's axes are (z, x): the shank hangs from the ring down to the open jaw.
  extrude(Y([0, -23, 0]), rect(-85, 0, 120, 12, 3), [0, 5]),
  // its wire hook: out from the rail's face, then down through the ring's eye to its top
  rod([0, 0, 0], [0, -22, 0], 4), rod([0, -20, 2], [0, -20, -9], 4),
  extrude(Y([0, -23, 0]), circle(-16, 0, 13), [0, 6], [circle(-16, 0, 7)]),
  extrude(Y([0, -23, 0]), corners([[-170, -15, 4], [-145, -15, 3], [-145, 15, 3], [-170, 15, 4], [-170, 5], [-158, 5], [-158, -5], [-170, -5]]), [0, 6]),
]);

/** An LED luminaire (a 1200 mm aluminium batten with an opal diffuser), centred on the origin, its diffuser facing −z. */
export function luminaire(id: string, len = 1200): Solid[] {
  return [
    solid(`${id}_body`, "Luminaire body", M.aluminium, [extrude(X([-len / 2, 0, 0]), rect(0, 12, 70, 24, 6), [0, len])]),
    solid(`${id}_diffuser`, "Luminaire diffuser", { name: "Opal PMMA diffuser (lit)", grade: "PMMA", look: { color: "#f6f7f2", metalness: 0, roughness: 0.4, emissive: "#fff6e8", emissiveIntensity: 0.9 } }, [extrude(X([-len / 2 + 15, 0, 0]), rect(0, -3, 60, 6, 3), [0, len - 30])]),
  ];
}

/** An aluminium tooling plate (a 400 × 300 × 20 plate of M8 holes on a 50 mm grid), its top on z = 0. */
export function fixturePlate(id: string, w = 400, d = 300, t = 20): Solid {
  const holes: Leaf[] = [];
  for (let x = -w / 2 + 50; x <= w / 2 - 49; x += 50)
    for (let y = -d / 2 + 50; y <= d / 2 - 49; y += 50) holes.push(cut(extrude(Z([x, y, -12]), circle(0, 0, 4.2), [0, 13])));
  return solid(id, "Tooling plate", M.aluminium, [block([-w / 2, w / 2], [-d / 2, d / 2], [-t, 0], 4), ...holes]);
}

/**
 * A robot joint actuator of diameter `d`: a finned motor housing, a gearbox with its output flange toward +x, an encoder
 * cap at −x and its cable. The output (flange and its bolt circle) is its own body, `<id>_output`, so a joint can turn
 * it. Centred on its axis (x); its flange face at x = 0.
 */
export function actuator(id: string, d = 110, len = 120): { housing: Solid[]; output: Solid[] } {
  const r = d / 2, fins: number[][] = [[-len, 0], [-len, r * 0.72, 3]];
  // The motor's fins: steps of the revolved outline, 3 mm deep, every 8 mm along the motor.
  for (let x = -len + 8; x < -len * 0.42; x += 8) fins.push([x, r * 0.72], [x, r], [x + 4, r], [x + 4, r * 0.72]);
  fins.push([-len * 0.42, r * 0.72], [-len * 0.42, r], [-6, r, 2], [-6, r * 0.62], [0, r * 0.62], [0, 0]);
  const bolts = Array.from({ length: 8 }, (_, i) => cut(extrude(X([-1, 0, 0]), circle(Math.cos((i * Math.PI) / 4) * r * 0.42, Math.sin((i * Math.PI) / 4) * r * 0.42, 2.6), [0, 12])));
  return {
    housing: [
      solid(`${id}_housing`, "Actuator housing", M.blackAnodised, [revolve([0, 0, 0], [1, 0, 0], fins)]),
      // The gearbox ring is a band round the housing, its bore the housing's outside.
      solid(`${id}_ring`, "Gearbox ring", M.aluminium, [revolve([-len * 0.42 + 4, 0, 0], [1, 0, 0], [[0, r], [0, r + 1.5, 0.5], [10, r + 1.5, 0.5], [10, r]])]),
      solid(`${id}_encoder`, "Encoder cap", M.blackPlastic, [revolve([-len - 18, 0, 0], [1, 0, 0], [[0, 0], [0, r * 0.62, 4], [18, r * 0.66], [18, 0]])]),
      solid(`${id}_gland`, "Cable gland", M.blackPlastic, [rod([-len - 8, 0, r * 0.66 - 1], [-len - 8, 0, r * 0.55 + 18], 14)]),
      // Four M3 socket head screws hold the encoder cap to the housing.
      solid(`${id}_cap_screws`, "Encoder cap screws", M.steel, [45, 135, 225, 315].map((a) => revolve([-len - 18, Math.cos((a * Math.PI) / 180) * r * 0.42, Math.sin((a * Math.PI) / 180) * r * 0.42], [-1, 0, 0], [[0, 0], [0, 2.75], [2.6, 2.75, 0.4], [3, 2.3], [3, 0]]))),
      solid(`${id}_cable`, "Actuator cable", M.blackCable, [tube([[-len - 8, 0, r * 0.55 + 16], [-len - 8, 0, r * 0.55 + 60], [-len - 160, 0, r * 0.55 + 60], [-len - 160, 0, -r - 40]], 8, 30)]),
    ],
    output: [solid(`${id}_output`, "Output flange", M.steel, [revolve([0, 0, 0], [1, 0, 0], [[0, 0], [0, r * 0.55, 1], [8, r * 0.55, 1], [8, r * 0.2], [12, r * 0.2], [12, 0]]), ...bolts])],
  };
}
