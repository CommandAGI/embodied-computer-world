// A column guard as the fulfilment centre's have been for years: two halves of 5 mm steel plate, each bent on a press
// brake into a U round the column's foot (inside radius 8 mm), its top edge hemmed inward, bolted to the other through
// the flanges turned out along the column's middle; 1 m high, safety-yellow powder coat. The knocks of the docks are in
// the sheet: dents pressed in where forks and pallet corners struck it (each a hollow dished into the plate, so its far
// side stands proud), and on the paint black tyre rubs and scratches to the primer (../maps/guard-hdpe-*.png). Sized for
// an IPE 600 or HEA 400 column. Its frame: the column's axis, the floor at z = 0.
import { features, frame, rod, solid } from "../../kit/solids.tsx";
import type { Material } from "../../kit/solids.tsx";
import { M } from "../../kit/materials.tsx";
import { sheet, sheetMass } from "../../kit/sheet.tsx";
import type { SheetSpec } from "../../kit/sheet.tsx";

const MAPS = "cloud://home/user-commandagi/global/factories/fulfilment-center/maps";
const PAINT: Material = { name: "Safety-yellow powder coat on 5 mm S235 plate, rubbed and scratched", grade: "S235JR", look: { color: "#ffffff", metalness: 0.3, roughness: 0.55, maps: { color: `${MAPS}/guard-hdpe-diff.png`, roughness: `${MAPS}/guard-hdpe-rough.png`, size: [900, 900] } } };

// Each half's face 720 wide and 255 mm off the column's axis, its returns 250 deep to the bolting flanges at y = 0.
const T = 5, R = 8, HALF = 360, OFF = 255, H = 1000;
// The dents of each half, on its face from outside: [x, z, length along x, width, depth]. A fork tip's is short and
// deep, a pallet's wide and shallow; none of the two halves alike.
const DENTS: [number, number, number, number, number][][] = [
  [[-180, 210, 40, 70, 12], [120, 330, 110, 120, 9], [-250, 560, 30, 90, 8]],
  [[-40, 160, 60, 90, 11], [250, 420, 20, 60, 10], [60, 700, 140, 110, 7]],
];

/** One half: its face plate in (x, z), the sheet inboard of it, toward the column. `s` 1 the half on +y, −1 on −y. */
function half(s: 1 | -1) {
  // u along −x on the −y half and +x on the +y half, v up: the normal points at the column, and the sheet lies inboard of
  // its outer face.
  const f = s < 0 ? frame([0, -OFF, 0], [-1, 0, 0], [0, 0, 1]) : frame([0, OFF, 0], [1, 0, 0], [0, 0, 1]);
  const spec: SheetSpec = {
    outline: [[-HALF, 0], [HALF, 0], [HALF, H], [-HALF, H]], gauge: T, r: R,
    // The returns run back to the column's middle, their flanges turned out for the bolts; the top hemmed inward.
    flanges: { 1: { len: OFF - R - 2 * T - 18, side: 1, then: { len: 45, side: -1 } }, 3: { len: OFF - R - 2 * T - 18, side: 1, then: { len: 45, side: -1 } }, 2: { hem: 30, gap: 6, side: 1 } },
    forms: DENTS[s < 0 ? 0 : 1]!.map(([x, z, l, w, d]) => ({ kind: "bead" as const, a: [x - l / 2, z] as [number, number], b: [x + l / 2, z] as [number, number], width: w, depth: d })),
  };
  return { body: sheet(`guard${s < 0 ? "_a" : "_b"}`, "Column guard half", PAINT, f, spec), kg: sheetMass(spec).kg };
}
const halves = [half(-1), half(1)];
// The bolts through the flanges: three a side, M16, their heads and nuts proud of the flanges.
const bolts = solid("bolts", "Guard bolts M16", M.zinc, [-1, 1].flatMap((sx) => [180, 500, 820].map((z) => rod([sx * (HALF + R + T + 22), -24, z], [sx * (HALF + R + T + 22), 24, z], 24))));

/** The guard's mass: its two halves by their flat area at 5 mm, the bolts aside. */
export const MASS_KG = Math.round(halves.reduce((s, h) => s + h.kg, 0));

export default () => (
  <part name="Column guard, bent steel">
    {features([...halves.map((h) => h.body), bolts])}
    <slot name="description" value="A two-piece column guard of 5 mm steel plate bent round a column's foot, its top hemmed, bolted through its flanges; painted safety yellow, dented by forks and pallets, rubbed black by tyres and scratched." />
  </part>
);
