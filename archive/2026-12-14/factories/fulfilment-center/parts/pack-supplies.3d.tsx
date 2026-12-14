// The pack line's supplies, on the floor west of the pack mezzanine where a pallet truck drops them: a pallet of
// flat shipping cartons in strapped bundles, a pallet of paper void-fill rolls under stretch film, a leaning stack of
// empty pallets and a gaylord of cardboard waste. Nothing here is square to anything else, as nothing on a working floor
// is: every bundle sits a little off the one below, every pallet a few degrees off the hall's lines.
//
// Frame: the hall's (./building.3d.tsx): millimetres, x along it, y across it, z up from the floor.
import { Parts, rect, upright, type Body, type V3 } from "../../library/building/lib/parts.tsx";

const p = new Parts();
const MAPS = "cloud://home/user-commandagi/global/devices/carton/maps";
const PH = "cloud://home/user-commandagi/assets/polyhaven/textures";
const kraft = (diff: string, size = 420): Body => ({ material: { preset: "custom", color: "#ffffff", metalness: 0, roughness: 1, maps: { color: `${MAPS}/${diff}.png`, normal: `${MAPS}/kraft-nor.png`, roughness: `${MAPS}/kraft-rough.png`, size: [size, size] } } });
const KRAFT = [kraft("kraft-warm-diff"), kraft("kraft-pale-diff"), kraft("kraft-dark-diff")];
const wood = (tint: string): Body => ({ material: { preset: "custom", color: tint, metalness: 0, roughness: 0.9, maps: { color: `${PH}/hinoki_planks/1k/textures/hinoki_planks_diff_1k.jpg`, normal: `${PH}/hinoki_planks/1k/textures/hinoki_planks_nor_gl_1k.jpg`, roughness: `${PH}/hinoki_planks/1k/textures/hinoki_planks_arm_1k.jpg`, size: [1100, 1100] } } });
const PINE = wood("#e2cfae"), PINE_AGED = wood("#9c8566"), PINE_GREY = wood("#8d8579");
const STRAP: Body = { material: { preset: "custom", color: "#1c1d1f", metalness: 0, roughness: 0.5 } };
const FILM: Body = { material: { preset: "custom", color: "#8b959b", metalness: 0, roughness: 0.1, opacity: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 } };
const LABEL: Body = { material: { preset: "custom", color: "#f1efe6", metalness: 0, roughness: 0.65 } };

/** A little noise that is the same every build. */
let s = 7;
const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
const at = (x: number, y: number, z: number, deg: number) => { const a = (deg * Math.PI) / 180; return { o: [x, y, z] as V3, n: [0, 0, 1] as V3, x: [Math.cos(a), Math.sin(a), 0] as V3 }; };
const turn = (x: number, y: number, deg: number, u: number, v: number): [number, number] => { const a = (deg * Math.PI) / 180; return [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)]; };

/** A GMA pallet (1219 × 1016 × 140 mm): three stringers with their fork notches and seven deck boards, one of them split. */
function pallet(id: string, x: number, y: number, z: number, deg: number, w: Body = PINE) {
  for (const [k, v] of [[0, -470], [1, 0], [2, 470]] as const) {
    const [sx, sy] = turn(x, y, deg, 0, v);
    p.prism(`${id}s${k}`, "Pallet stringer", upright([sx, sy, z], [-Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180), 0]),
      [[-609, 0], [-380, 0], [-380, 38, 6], [-160, 38, 6], [-160, 0], [160, 0], [160, 38, 6], [380, 38, 6], [380, 0], [609, 0], [609, 118, 3], [-609, 118, 3]], 38, w, { symmetric: true });
  }
  for (let i = 0; i < 7; i++) {
    const u = -540 + i * 180 + rnd() * 10, split = i === 4;
    p.prism(`${id}d${i}`, "Pallet deck board", at(...turn(x, y, deg, u, 0), z + 118, deg + rnd() * 1.4), rect(-46, -508, split ? 20 : 46, 508, 4), 22, i % 3 === 1 ? PINE_AGED : w);
    if (split) p.prism(`${id}d${i}b`, "Pallet deck board, split", at(...turn(x, y, deg, u + 33, 30), z + 118, deg + 2.2), rect(-10, -470, 12, 470, 3), 20, PINE_AGED);
  }
}

/** Flat shipping cartons in strapped bundles of ten, five bundles high, each a little off the one below. */
function cartonPallet(id: string, x: number, y: number, deg: number) {
  pallet(`${id}p`, x, y, 0, deg, PINE_AGED);
  let z = 140;
  for (let b = 0; b < 5; b++) {
    const bd = deg + rnd() * 3, bx = x + rnd() * 30, by = y + rnd() * 30, kr = KRAFT[b % 3]!;
    for (let k = 0; k < 10; k++)
      p.prism(`${id}b${b}s${k}`, "Flat shipping carton", at(bx + rnd() * 7, by + rnd() * 7, z + k * 11, bd + rnd() * 0.8), rect(-575, -455, 575, 455, 10), 10.5, kr);
    for (const v of [-260, 260]) {
      const [sx, sy] = turn(bx, by, bd, 0, v);
      p.prism(`${id}b${b}st${v > 0 ? 1 : 0}`, "Bundle strap", at(sx, sy, z - 1.5, bd), rect(-580, -7, 580, 7, 2), 113, STRAP, { holes: [rect(-576, -8, 576, 8, 1)] });
    }
    z += 112;
  }
  p.prism(`${id}lbl`, "Pallet label", upright([...turn(x, y, deg, 0, -458), z - 220] as V3, [Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180), 0]), rect(-100, 0, 100, 150, 2), 1.5, LABEL);
}

/** Paper void-fill rolls standing on a pallet, three by two, under a skin of stretch film. */
function rollPallet(id: string, x: number, y: number, deg: number) {
  pallet(`${id}p`, x, y, 0, deg, PINE);
  [-400, 0, 400].forEach((u, i) => [-250, 250].forEach((v, j) => {
    const [cx, cy] = turn(x, y, deg, u + rnd() * 20, v + rnd() * 20);
    p.turned(`${id}r${i}${j}`, "Void-fill paper roll", [cx, cy, 140], [rnd() * 0.03, rnd() * 0.03, 1], [[0, 0], [190, 0, 6], [190, 760, 8], [40, 760], [40, 740], [0, 740]], KRAFT[(i + j) % 3]!);
  }));
  p.prism(`${id}film`, "Stretch film", at(x, y, 180, deg), rect(-615, -462, 615, 462, 120), 600, FILM, { holes: [rect(-610, -457, 610, 457, 116)] });
}

cartonPallet("cartonsA", 25200, 2600, 4);
cartonPallet("cartonsB", 26650, 2750, -3);
rollPallet("rolls", 26100, 4300, 2);
// The empty pallets, stacked as they come back: each turned and shifted on the one below.
for (let k = 0; k < 8; k++) pallet(`empty${k}`, 28700 + rnd() * 70, 1300 + rnd() * 70, k * 140, 88 + rnd() * 6, k % 3 === 0 ? PINE_GREY : k % 2 ? PINE_AGED : PINE);
// A gaylord of cardboard waste: a corrugated bin, its flaps out, flattened boxes standing in it at all angles.
pallet("gaylordP", 23700, 3900, 0, -7, PINE_GREY);
p.prism("gaylord", "Gaylord bin", at(23700, 3900, 140, -7), [[-560, -480, 30], [560, -480, 30], [560, 480, 30], [-560, 480, 30]], 900, KRAFT[2]!, { holes: [rect(-540, -460, 540, 460, 24)] });
for (let k = 0; k < 6; k++) {
  const a = rnd() * 3, [fx, fy] = turn(23700, 3900, -7, rnd() * 600, rnd() * 500);
  p.prism(`waste${k}`, "Flattened box", upright([fx, fy, 420 + rnd() * 120], [Math.cos(a), Math.sin(a), 0]), [[-300, 0, 6], [300, 0, 6], [280 + rnd() * 40, 560 + rnd() * 140, 6], [-300, 600, 6]], 6, KRAFT[k % 3]!);
}

export default () => (
  <part name="Pack supplies on the floor">
    {p.els}
    <slot name="description" value="Pack supplies by the pack mezzanine: a pallet of strapped flat cartons, a pallet of paper void-fill rolls under film, a leaning stack of empty pallets and a gaylord of cardboard waste." />
  </part>
);
