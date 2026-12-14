// What years of trucks leave on the fulfilment centre's sealed slab, kept sparse (the owner, 2026-11-30: "a tad bit of
// mess like spillage but very very minimal"): the forklifts' tyre marks where they swing off the dock aisle into the
// receiving docks, a pallet truck's tracks by the pack supplies, and two small spills by the docks: a hydraulic drip and
// a few drops leading from it. Each mark is a film over the floor and its paint (0.1 mm, drawn translucent, three nested
// widths so its edge fades), never a solid. The renderer's own wear (the facility's `lighting` slot) does the slab's
// grain, joints and the lanes' polish; this file is the marks it cannot place.
//
// Frame: the hall's (./building.3d.tsx): millimetres, x along it, y across it (the dock wall at y = −30 m), z up.
import { Parts, type Body } from "../../library/building/lib/parts.tsx";

const p = new Parts();
type P2 = [number, number];
const rubber = (opacity: number): Body => ({ material: { preset: "custom", color: "#24221f", metalness: 0, roughness: 0.82, opacity, envIntensity: 0.6 } });
const OIL: Body = { material: { preset: "custom", color: "#15130f", metalness: 0, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.04, opacity: 0.62, envIntensity: 1 } };
const OIL_HALO: Body = { material: { preset: "custom", color: "#2c2822", metalness: 0, roughness: 0.25, opacity: 0.16, envIntensity: 0.8 } };
const flat = (z: number) => ({ o: [0, 0, z] as [number, number, number], n: [0, 0, 1] as [number, number, number], x: [1, 0, 0] as [number, number, number] });

/** A band `width` wide along a polyline: its outline. */
function ribbon(path: P2[], width: number): P2[] {
  const left: P2[] = [], right: P2[] = [];
  path.forEach((q, i) => {
    const a = path[Math.max(0, i - 1)]!, b = path[Math.min(path.length - 1, i + 1)]!, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l, ny = dx / l, w = (width / 2) * (0.75 + 0.25 * Math.sin(i * 1.7));
    left.push([Math.round(q[0] + nx * w), Math.round(q[1] + ny * w)]);
    right.push([Math.round(q[0] - nx * w), Math.round(q[1] - ny * w)]);
  });
  return [...left, ...right.reverse()];
}
let marks = 0;
/** A tyre's mark along a path: three nested films, so it fades at its edges. */
function tyre(path: P2[], width: number, strength = 1) {
  [[1, 0.09], [0.62, 0.11], [0.3, 0.13]].forEach(([f, o], k) => {
    const id = `tyre${marks}_${k}`;
    p.prism(id, "Tyre mark", flat(1.1 + k * 0.12), ribbon(path, width * f!), 0.1, rubber(o! * strength));
  });
  marks++;
}
/** A path: a quarter turn of radius r round (cx, cy) from angle a0 to a1, then straight on for `run` mm. */
function swing(cx: number, cy: number, r: number, a0: number, a1: number, run: number): P2[] {
  const pts: P2[] = [];
  for (let i = 0; i <= 14; i++) { const a = a0 + ((a1 - a0) * i) / 14; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  const [x, y] = pts.at(-1)!, d = Math.sign(a1 - a0), tx = -Math.sin(a1) * d, ty = Math.cos(a1) * d;
  for (let i = 1; i <= 4; i++) pts.push([x + (tx * run * i) / 4, y + (ty * run * i) / 4]);
  return pts;
}

// ── the receiving docks: a counterbalance truck's front wheels (0.95 m apart) swinging off the westbound lane (y −20.8 m)
// into docks 3 and 5, and down to the leveler. Not every wheel leaves a mark: some swings are one track only.
for (const [dockX, both, s] of [[-43100, true, 1], [-35600, true, 0.8], [-39400, false, 0.6]] as const) {
  const cx = dockX + 3000, cy = -23800;
  for (const off of both ? [-475, 475] : [475]) tyre(swing(cx, cy, 3000 + off, Math.PI / 2, Math.PI, 3200), 210, s);
}
// A straight pair down the westbound lane in front of the docks, where the trucks brake for the turns.
tyre([[-31500, -20330], [-36000, -20300], [-41000, -20340], [-46500, -20310]], 200, 0.7);
tyre([[-31800, -21280], [-37200, -21270], [-42800, -21300], [-46000, -21260]], 200, 0.55);

// ── the pack supplies: a pallet truck's two load wheels (0.52 m apart) and its steer wheel, in from the aisle.
const truck: P2[] = [[20400, -2700], [22300, -2050], [23900, -1000], [25000, 300], [25500, 1700]];
for (const off of [-260, 260]) tyre(truck.map(([x, y], i) => [x + off * 0.6, y - off * (i < 3 ? 0.8 : 0.4)] as P2), 80, 0.8);

// ── two small spills by the receiving docks: a hydraulic drip from a parked truck's mast, and its few drops.
function blob(id: string, cx: number, cy: number, r: number, seed: number) {
  const pts = (k: number): P2[] => Array.from({ length: 22 }, (_, i) => {
    const a = (2 * Math.PI * i) / 22, f = 1 + 0.22 * Math.sin(3 * a + seed) + 0.12 * Math.sin(5 * a + 2 * seed) + 0.06 * Math.sin(9 * a + seed * 3);
    return [Math.round(cx + Math.cos(a) * r * f * k), Math.round(cy + Math.sin(a) * r * f * k * 0.82)];
  });
  p.prism(`${id}h`, "Oil stain, soaked in", flat(1.5), pts(1.7), 0.1, OIL_HALO);
  p.prism(id, "Hydraulic oil drip", flat(1.65), pts(1), 0.15, OIL);
}
blob("spill1", -42160, -26350, 130, 1.3);
blob("drop1", -41890, -25820, 28, 2.1);
blob("drop2", -41760, -25460, 18, 0.7);
blob("drop3", -41700, -25050, 12, 4.2);
// and a smaller, older one in front of dock 5's staging lane, half soaked away
blob("spill2", -37350, -23950, 85, 2.7);

export default () => (
  <part name="Floor marks: tyre marks and two small spills">
    {p.els}
    <slot name="description" value="Faint tyre marks where the forklifts swing into the receiving docks, a pallet truck's tracks by the pack supplies, and one small hydraulic drip with a few drops by dock 3." />
  </part>
);
