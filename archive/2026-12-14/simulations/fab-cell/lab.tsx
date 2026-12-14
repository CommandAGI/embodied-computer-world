// The fab cell's benches and the 3018's enclosure, as a small fabrication lab builds them: a heavy-duty workbench
// (welded square-tube frame on levelling feet, a laminated top, a drawer pedestal, a lower shelf, a pegboard on
// uprights with its shelf, task light, power strip and hand tools, cords), and a 2020 aluminium-profile enclosure
// with polycarbonate panels round the desktop CNC (a hinged door, its handle and catch, a lit LED strip, a cable gland,
// the controller box and an emergency stop beside it, the dust hose). Generic, drawn for this scene; every shape a
// sketch extruded or revolved by the 3D kernel. Millimetres, z up from the floor.
import { Parts, rect, cable, disc, POWDER, ZINC, CHROME, BLACK_ABS, RUBBER, ALU, cord, CORD_BLACK, led } from "../datacenter-hotswap/dc-kit.tsx";
import type { Body, Corner, V3 } from "../datacenter-hotswap/dc-kit.tsx";
import { M, polyhaven } from "../../factories/kit/materials.tsx";

const XY = (z0: number) => ({ o: [0, 0, z0] as V3, n: [0, 0, 1] as V3, x: [1, 0, 0] as V3 });
const YZ = (x0: number) => ({ o: [x0, 0, 0] as V3, n: [1, 0, 0] as V3, x: [0, 1, 0] as V3 });
/** A plane square to y at `y0`: u is x, v is z (normal −y); extrudes toward −y (a face toward the person). */
const XZ = (y0: number) => ({ o: [0, y0, 0] as V3, n: [0, -1, 0] as V3, x: [1, 0, 0] as V3 });
const MAPS = "cloud://home/user-commandagi/global/simulations/fab-cell/maps";

// ── looks ───────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Black textured powder coat on the frame, with marks of use (the data hall's maps, ../datacenter-hotswap/maps). */
const FRAME: Body = { material: { ...(POWDER.material as Record<string, unknown>) }, engineering: { material: "S235JR" } };
/** A laminated beech worktop, oiled: Poly Haven's plywood photograph for its grain. */
const BEECH: Body = { material: { preset: "custom", metalness: 0, roughness: 0.62, clearcoat: 0.2, clearcoatRoughness: 0.5, maps: polyhaven("plywood", [900, 900]) }, engineering: { material: "PLYWOOD" } };
/** A grey ESD laminate top and its dissipative mat (the kit's mats). */
const LAMINATE: Body = { material: M.esdLaminate!.look, engineering: { material: "PLYWOOD" } };
const MAT: Body = { material: M.esdMatGrey!.look };
const LIGHT_GREY: Body = { material: M.lightGrey!.look, engineering: { material: "S235JR" } };
const PEGBOARD: Body = { material: { preset: "custom", color: "#c9ccc8", metalness: 0.1, roughness: 0.5, maps: { alpha: `${MAPS}/pegboard-alpha.svg`, size: [25.4, 25.4] } }, engineering: { material: "S235JR" } };
const POLYCARB: Body = { material: { preset: "glass", color: "#eef3f4", metalness: 0, roughness: 0.06, transmission: 0.9, opacity: 0.22, ior: 1.58, thickness: 4 }, engineering: { material: "PC" } };
const RED: Body = { material: { preset: "abs", color: "#b3221b", roughness: 0.4 }, engineering: { material: "ABS" } };
const YELLOW: Body = { material: { preset: "abs", color: "#e9b416", roughness: 0.45 }, engineering: { material: "ABS" } };
const ORANGE: Body = { material: { preset: "abs", color: "#e0641c", roughness: 0.45 }, engineering: { material: "ABS" } };
const STEEL: Body = { material: { preset: "stainless-steel", color: "#b9bdc1", metalness: 0.95, roughness: 0.32 }, engineering: { material: "304" } };
const LAMP: Body = { material: { preset: "pc", color: "#fffdf6", roughness: 0.3, emissive: "#fff6e6", emissiveIntensity: 9 }, engineering: { material: "PC" } };

// ── the workbench ───────────────────────────────────────────────────────────────────────────────────────────────────
export interface BenchOpts { length: number; depth: number; top: "beech" | "esd"; pegboard: boolean }

/** A square tube from `a` up to `b` (vertical) or along x / y: its section `w` × `h`, wall `t`, corners rounded. */
function tube(p: Parts, id: string, name: string, a: V3, b: V3, w: number, h: number, look: Body, t = 2.5) {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  const n: V3 = [d[0] / L, d[1] / L, d[2] / L];
  const x: V3 = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  p.prism(id, name, { o: a, n, x }, rect(-w / 2, -h / 2, w / 2, h / 2, 3), L, look, { holes: [rect(-w / 2 + t, -h / 2 + t, w / 2 - t, h / 2 - t, 1)] });
}

/** A hand tool's silhouette on the pegboard (its plane at y = `y`, facing −y), cut from a profile `pts` (x, z). */
function flat(p: Parts, id: string, name: string, y: number, pts: Corner[], t: number, look: Body) {
  p.prism(id, name, XZ(y), pts, t, look);
}

/**
 * The bench: its origin on the floor under its centre, its length along x, its front toward −y; the top's surface at
 * z = 752 (where the units on it stand).
 */
export function bench(p: Parts, o: BenchOpts) {
  const L = o.length, D = o.depth, x0 = -L / 2, y0 = -D / 2;
  const TOP = 752, legIn = 50;
  const legs: [number, number][] = [[x0 + legIn, y0 + legIn], [-x0 - legIn, y0 + legIn], [x0 + legIn, -y0 - legIn], [-x0 - legIn, -y0 - legIn]];
  legs.forEach(([x, y], k) => {
    tube(p, `leg${k}`, "Leg (60 × 60 square tube)", [x, y, 45], [x, y, TOP - 40], 60, 60, FRAME, 3);
    p.prism(`legCap${k}`, "Leg foot plate", XY(38), rect(x - 34, y - 34, x + 34, y + 34, 4), 7, FRAME);
    p.turned(`foot${k}`, "Levelling foot", [x, y, 0], [0, 0, 1], [[0, 0], [28, 0, 2], [28, 9, 2], [10, 11], [8, 38], [0, 38]], ZINC);
  });
  // The apron under the top, the lower stretchers and the lower shelf.
  for (const [k, y] of [y0 + legIn, -y0 - legIn].entries()) tube(p, `apronX${k}`, "Apron rail (80 × 40 tube)", [x0 + legIn + 30, y, TOP - 80], [-x0 - legIn - 30, y, TOP - 80], 80, 40, FRAME);
  for (const [k, x] of [x0 + legIn, -x0 - legIn].entries()) tube(p, `apronY${k}`, "Apron rail (80 × 40 tube)", [x, y0 + legIn + 30, TOP - 80], [x, -y0 - legIn - 30, TOP - 80], 80, 40, FRAME);
  for (const [k, y] of [y0 + legIn, -y0 - legIn].entries()) tube(p, `lowX${k}`, "Lower stretcher", [x0 + legIn + 30, y, 170], [-x0 - legIn - 30, y, 170], 40, 40, FRAME);
  p.prism("lowShelf", "Lower shelf (steel sheet)", XY(190), rect(x0 + legIn + 30, y0 + legIn - 20, -x0 - legIn - 30, -y0 - legIn + 20, 4), 2, LIGHT_GREY);
  p.prism("lowShelfLip", "Lower shelf lip", XY(192), rect(x0 + legIn + 30, y0 + legIn - 20, -x0 - legIn - 30, -y0 - legIn + 20, 4), 25, LIGHT_GREY, { holes: [rect(x0 + legIn + 33, y0 + legIn - 17, -x0 - legIn - 33, -y0 - legIn + 17, 3)] });
  // The top: laminated beech to 752, or grey ESD laminate under a mat.
  if (o.top === "beech") {
    p.prism("top", "Worktop (laminated beech, 40 mm)", XY(TOP - 40), rect(x0, y0, -x0, -y0, 3), 40, BEECH);
  } else {
    p.prism("top", "Worktop (ESD laminate, 38 mm)", XY(TOP - 40), rect(x0, y0, -x0, -y0, 3), 38, LAMINATE);
    p.prism("topEdge", "Worktop edge band", XY(TOP - 40), rect(x0 - 2, y0 - 2, -x0 + 2, -y0 + 2, 4), 38, { material: M.blackPlastic!.look }, { holes: [rect(x0, y0, -x0, -y0, 3)] });
    p.prism("mat", "Dissipative mat", XY(TOP - 2), rect(x0 + 15, y0 + 15, -x0 - 15, -y0 - 15, 6), 2, MAT);
    p.turned("matSnap", "Mat ground stud", [-x0 - 40, y0 + 40, TOP], [0, 0, 1], [[0, 0], [5, 0], [5, 2.5, 1], [0, 3]], CHROME);
    cable(p, "groundCord", "Mat ground cord", [[-x0 - 40, y0 + 40, TOP + 3], [-x0 - 10, y0 + 40, TOP + 3], [-x0 + 6, y0 + 40, TOP - 30], [-x0 + 6, y0 + 40, 260]], 2.2, 15, cord("#2a6c3a"));
  }
  // A drawer pedestal hung under the top at the right end: three drawers, their pulls and label holders.
  const px0 = -x0 - legIn - 40 - 460, px1 = -x0 - legIn - 40;
  p.prism("ped", "Drawer pedestal", XY(TOP - 80 - 470), rect(px0, y0 + 80, px1, -y0 - 90, 3), 470, LIGHT_GREY);
  for (const [k, [za, zb]] of ([[TOP - 230, TOP - 84], [TOP - 400, TOP - 234], [TOP - 548, TOP - 404]] as const).entries()) {
    p.prism(`drawer${k}`, "Drawer front", XZ(y0 + 80), rect(px0 + 4, za, px1 - 4, zb, 3), 18, LIGHT_GREY);
    p.prism(`pull${k}`, "Drawer pull (aluminium)", XZ(y0 + 62), rect((px0 + px1) / 2 - 90, zb - 32, (px0 + px1) / 2 + 90, zb - 18, 3), 12, ALU);
    p.prism(`tagHolder${k}`, "Label holder", XZ(y0 + 62), rect((px0 + px1) / 2 - 40, za + 20, (px0 + px1) / 2 + 40, za + 42, 2), 3, ZINC);
  }
  if (!o.pegboard) return;
  // The uprights, the pegboard between them, the shelf on top with its task light, the power strip.
  const yb = -y0 - 30, ZT = 1720;
  for (const [k, x] of [x0 + 40, -x0 - 40].entries()) tube(p, `upright${k}`, "Upright (40 × 40 tube)", [x, yb, TOP], [x, yb, ZT], 40, 40, FRAME);
  p.prism("pegboard", "Pegboard (perforated steel)", XZ(yb - 6), rect(x0 + 60, TOP + 140, -x0 - 60, TOP + 760), 1.2, PEGBOARD);
  p.prism("pegFrame", "Pegboard frame", XZ(yb - 4), rect(x0 + 58, TOP + 138, -x0 - 58, TOP + 762, 3), 8, FRAME, { holes: [rect(x0 + 78, TOP + 158, -x0 - 78, TOP + 742, 2)] });
  p.prism("upShelf", "Upper shelf", XY(ZT - 120), rect(x0 + 20, yb - 300, -x0 - 20, yb + 20, 4), 2.5, FRAME);
  p.prism("upShelfLip", "Upper shelf lip", XZ(yb - 302), rect(x0 + 20, ZT - 150, -x0 - 20, ZT - 117.5, 3), 2.5, FRAME);
  p.prism("lightBar", "Task light housing", XY(ZT - 160), rect(x0 + 120, yb - 260, -x0 - 120, yb - 200, 8), 38, ALU);
  p.prism("lightLens", "Task light diffuser", XY(ZT - 164), rect(x0 + 126, yb - 254, -x0 - 126, yb - 206, 6), 4, LAMP);
  p.prism("strip", "Power strip (aluminium, six sockets)", XZ(yb - 8), rect(x0 + 140, TOP + 70, x0 + 600, TOP + 118, 6), 44, ALU);
  for (let k = 0; k < 6; k++) p.prism(`socket${k}`, "Socket", XZ(yb - 52), rect(x0 + 160 + k * 72, TOP + 76, x0 + 214 + k * 72, TOP + 112, 8), 3, BLACK_ABS);
  p.prism("switch", "Strip switch", XZ(yb - 52), rect(x0 + 160 + 6 * 72, TOP + 82, x0 + 160 + 6 * 72 + 20, TOP + 106, 3), 4, { material: { preset: "pc", color: "#d22a1e", roughness: 0.3, emissive: "#ff2a10", emissiveIntensity: 1.5 } });
  // Hand tools on the pegboard: pliers, cutters, screwdrivers, a wrench, hex keys, a steel rule; each on its hook.
  const yh = yb - 7, hook = (k: number, x: number, z: number) => cable(p, `hook${k}`, "Pegboard hook", [[x, yh + 6, z], [x, yh - 2, z], [x, yh - 50, z - 6], [x, yh - 58, z + 10]], 2, 6, ZINC);
  const T = (x: number) => x0 + 140 + x;
  const pliers = (id: string, x: number, z: number, look: Body) => {
    flat(p, `${id}J`, "Pliers jaws", yh - 20, [[x - 6, z + 140], [x + 6, z + 140], [x + 11, z + 70, 4], [x - 11, z + 70, 4]], 9, STEEL);
    flat(p, `${id}A`, "Pliers handle", yh - 21, [[x - 10, z + 70], [x - 3, z + 70], [x - 22, z - 60, 5], [x - 34, z - 58, 5]], 11, look);
    flat(p, `${id}B`, "Pliers handle", yh - 21, [[x + 3, z + 70], [x + 10, z + 70], [x + 34, z - 58, 5], [x + 22, z - 60, 5]], 11, look);
  };
  pliers("pliers", T(40), TOP + 470, RED); hook(0, T(40), TOP + 620);
  pliers("cutters", T(140), TOP + 470, YELLOW); hook(1, T(140), TOP + 620);
  for (const [k, look] of [RED, ORANGE, YELLOW, RED].entries()) {
    const x = T(260 + k * 46);
    p.turned(`drvH${k}`, "Screwdriver handle", [x, yh - 16, TOP + 380], [0, 0, 1], [[0, 0], [12, 0, 3], [14, 60], [12, 105, 4], [4, 112], [0, 112]], look);
    p.rod(`drvS${k}`, "Screwdriver shaft", [x, yh - 16, TOP + 260 - k * 20], [x, yh - 16, TOP + 380], 3, STEEL);
  }
  p.prism("drvRack", "Screwdriver rack", XY(TOP + 500), rect(T(236), yh - 34, T(420), yh, 3), 6, FRAME, { holes: [0, 1, 2, 3].map((k) => ({ c: [T(260 + k * 46), yh - 16] as [number, number], r: 5 })) });
  flat(p, "wrench", "Adjustable wrench", yh - 14, [[T(480), TOP + 600], [T(520), TOP + 600, 6], [T(520), TOP + 560], [T(506), TOP + 548], [T(506), TOP + 330, 8], [T(494), TOP + 330, 8], [T(494), TOP + 548], [T(470), TOP + 560], [T(470), TOP + 600, 6]], 10, STEEL);
  hook(2, T(500), TOP + 615);
  flat(p, "rule", "Steel rule", yh - 4, rect(T(560), TOP + 200, T(590), TOP + 700, 2), 1, STEEL);
  for (let k = 0; k < 7; k++) cable(p, `hex${k}`, "Hex key", [[T(630 + k * 14), yh - 10, TOP + 520], [T(630 + k * 14), yh - 10, TOP + 380 - k * 12], [T(660 + k * 14), yh - 10, TOP + 380 - k * 12]], 1.6 + k * 0.4, 6, { material: M.blackAnodised!.look });
  p.prism("hexHolder", "Hex key holder", XY(TOP + 520), rect(T(620), yh - 22, T(730), yh, 3), 18, RED);
  // A roll of tape, a parts bin and a spool on the upper shelf.
  p.turned("tape", "Roll of tape", [x0 + 300, yb - 150, ZT - 117], [0, 0, 1], [[38, 0], [55, 0, 2], [55, 48, 2], [38, 48]], { material: { preset: "custom", color: "#d4c38f", roughness: 0.55 } });
  for (let k = 0; k < 3; k++) {
    const bx = -x0 - 380 + k * 120;
    p.prism(`bin${k}`, "Parts bin", XY(ZT - 117), [[bx - 50, yb - 280], [bx + 50, yb - 280], [bx + 50, yb - 20], [bx - 50, yb - 20]], 120, { material: { preset: "abs", color: k % 2 ? "#2d5fa5" : "#c0392b", roughness: 0.5 } }, { holes: [rect(bx - 46, yb - 250, bx + 46, yb - 24, 2)] });
  }
}

// ── the CNC's enclosure ─────────────────────────────────────────────────────────────────────────────────────────────
/** A 20 × 20 aluminium T-slot profile's section (a slot 6.2 mm wide in each face, a 4.2 mm core bore), centred. */
function slot2020(): Corner[] {
  const a = 10, s = 3.1, d = 6;
  return [[-a, -a], [-s, -a], [-s, -a + d], [s, -a + d], [s, -a], [a, -a], [a, -s], [a - d, -s], [a - d, s], [a, s], [a, a], [s, a], [s, a - d], [-s, a - d], [-s, a], [-a, a], [-a, s], [-a + d, s], [-a + d, -s], [-a, -s]];
}
function profile(p: Parts, id: string, a: V3, b: V3) {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]);
  const n: V3 = [d[0] / L, d[1] / L, d[2] / L], x: V3 = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  p.prism(id, "2020 aluminium profile", { o: a, n, x }, slot2020(), L, ALU, { holes: [{ c: [0, 0], r: 2.1 }] });
}

/**
 * The enclosure round a desktop CNC: its origin on the bench top under the machine's centre (z 0 the top), 640 × 560
 * × 620 mm over the profiles.
 */
export function enclosure(p: Parts) {
  const [hx, hy, H] = [320, 280, 620];
  const c = [[-hx + 10, -hy + 10], [hx - 10, -hy + 10], [hx - 10, hy - 10], [-hx + 10, hy - 10]] as const;
  c.forEach(([x, y], k) => profile(p, `post${k}`, [x, y, 0], [x, y, H]));
  for (const z of [10, H - 10]) {
    profile(p, `rf${z}`, [-hx + 20, -hy + 10, z], [hx - 20, -hy + 10, z]);
    profile(p, `rb${z}`, [-hx + 20, hy - 10, z], [hx - 20, hy - 10, z]);
    profile(p, `rl${z}`, [-hx + 10, -hy + 20, z], [-hx + 10, hy - 20, z]);
    profile(p, `rr${z}`, [hx - 10, -hy + 20, z], [hx - 10, hy - 20, z]);
  }
  // Panels in the slots: sides, back and top of clear polycarbonate; the door in front on its hinges.
  p.prism("panelL", "Side panel (polycarbonate)", YZ(-hx + 8), rect(-hy + 20, 20, hy - 20, H - 20), 4, POLYCARB);
  p.prism("panelR", "Side panel (polycarbonate)", YZ(hx - 12), rect(-hy + 20, 20, hy - 20, H - 20), 4, POLYCARB);
  p.prism("panelB", "Back panel (polycarbonate)", XZ(hy - 8), rect(-hx + 20, 20, hx - 20, H - 20), 4, POLYCARB, { holes: [{ c: [hx - 90, H - 90], r: 22 }] });
  p.prism("panelT", "Top panel (polycarbonate)", XY(H - 12), rect(-hx + 20, -hy + 20, hx - 20, hy - 20), 4, POLYCARB, { holes: [{ c: [-120, 120], r: 52 }] });
  p.prism("door", "Door (polycarbonate)", XZ(-hy - 1), rect(-hx + 2, 4, hx - 2, H - 4, 6), 5, POLYCARB);
  for (const [k, z] of [80, H - 80].entries()) p.prism(`hinge${k}`, "Door hinge", XZ(-hy - 3), rect(-hx - 2, z - 22, -hx + 30, z + 22, 2), 8, BLACK_ABS);
  cable(p, "handle", "Door handle", [[hx - 40, -hy - 6, 230], [hx - 40, -hy - 36, 250], [hx - 40, -hy - 36, 390], [hx - 40, -hy - 6, 410]], 6, 12, BLACK_ABS);
  p.prism("catch", "Door magnetic catch", XZ(-hy - 6), rect(hx - 30, H / 2 - 20, hx - 10, H / 2 + 20, 2), 8, BLACK_ABS);
  p.prism("ledStrip", "LED strip (lit)", XY(H - 24), rect(-hx + 30, -hy + 14, hx - 30, -hy + 22, 2), 2, LAMP);
  p.turned("gland", "Cable gland", [hx - 90, hy - 12, H - 90], [0, 1, 0], [[0, 0], [18, 0], [18, 8, 1], [12, 18], [0, 18]], BLACK_ABS);
  p.turned("hosePort", "Dust hose port", [-120, 120, H - 12], [0, 0, 1], [[48, 0], [55, 0], [55, 40, 2], [48, 40]], BLACK_ABS);
  // The dust hose out of the port, down behind the bench (a corrugated hose: its rings).
  const hose: V3[] = [[-120, 120, H + 30], [-120, 120, H + 160], [-120, 360, H + 120], [-120, 520, -200], [-120, 560, -740]];
  cable(p, "hose", "Dust extraction hose", hose, 30, 90, { material: { preset: "rubber", color: "#33363a", roughness: 0.6, texture: { kind: "brushed", scale: 0.2, depth: 0.03, direction: [0, 0, 1] } } });
  // The controller box beside it, its fan grille and LEDs, and the emergency stop on its yellow box.
  p.prism("ctrl", "Controller enclosure (black anodised)", XY(0), rect(hx + 40, -hy + 60, hx + 220, -hy + 300, 6), 90, { material: M.blackAnodised!.look });
  p.turned("ctrlFan", "Fan guard", [hx + 130, -hy + 59, 45], [0, -1, 0], [[0, 0], [32, 0], [32, 2], [0, 2]], ZINC);
  p.prism("ctrlLed", "Power LED", XZ(-hy + 60), rect(hx + 196, 70, hx + 202, 76, 1), 1.5, led("#3ef07a"));
  p.prism("estopBox", "Emergency stop box", XY(0), rect(hx + 60, -hy - 40, hx + 140, -hy + 40, 6), 75, YELLOW);
  p.turned("estop", "Emergency stop (red mushroom)", [hx + 100, -hy, 75], [0, 0, 1], [[0, 0], [14, 0], [14, 12], [26, 16, 3], [26, 30, 6], [0, 32]], RED);
  // Cords: the controller's mains cord and its USB cable away to the back.
  cable(p, "ctrlMains", "Mains cord", [[hx + 200, -hy + 300, 30], [hx + 200, hy + 40, 30], [hx + 200, hy + 140, -20], [hx + 200, hy + 160, -400]], 3.6, 30, CORD_BLACK);
  cable(p, "ctrlUsb", "USB cable", [[hx + 60, -hy + 300, 50], [hx + 60, hy - 20, 50], [hx + 30, hy + 20, 220], [hx - 90, hy + 6, H - 90]], 2.4, 40, cord("#5a5d60"));
  void RUBBER; void disc;
}

/** A 1 kg filament spool lying on its side at `o`: two flanges, the hub and the wound filament of `color`. */
function spool(p: Parts, id: string, o: V3, color: string, axis: V3 = [0, 0, 1]) {
  p.turned(`${id}F`, "Spool flanges and hub", o, axis, [[26, 0], [100, 0], [100, 4], [42, 4], [42, 60], [100, 60], [100, 64], [26, 64]], { material: { preset: "abs", color: "#1c1d1f", roughness: 0.4 } });
  p.turned(`${id}W`, "Wound filament", o, axis, [[42, 4], [86, 4, 2], [86, 60, 2], [42, 60]], { material: { preset: "abs", color, roughness: 0.3, clearcoat: 0.4, texture: { kind: "brushed", scale: 0.05, depth: 0.004, direction: [0, 0, 1] } } });
}

/**
 * What lies about the benches, in the cell's own frame: filament spools on the west bench's lower shelf and by the
 * printers, a dry box, a printed part and a scraper, and the printers' mains cords run along the bench's back to its
 * power strip.
 */
export function benchProps(p: Parts) {
  const shelf = 192;
  [["#e8e6df", -2500], ["#1e1f22", -2280], ["#c23a2b", -2060], ["#2f6db5", -1840]].forEach(([c, x], k) => spool(p, `shelfSpool${k}`, [x as number, -200, shelf], c as string));
  spool(p, "benchSpool", [-1250, 80, 752], "#f2b21c");
  p.prism("dryBox", "Filament dry box (clear lid)", XY(752), rect(-1740, -10, -1500, 190, 10), 110, POLYCARB);
  p.prism("dryBoxBase", "Dry box base", XY(752), rect(-1742, -12, -1498, 192, 10), 30, { material: { preset: "abs", color: "#2a2c2f", roughness: 0.5 } });
  spool(p, "drySpool", [-1620, 90, 782], "#6aa84f", [0, 1, 0] as V3);
  p.prism("print", "Printed bracket (PLA)", XY(752), [[-900, -560], [-820, -560, 6], [-820, -520], [-860, -520], [-860, -470, 6], [-900, -470, 6]], 24, { material: { preset: "abs", color: "#e86a12", roughness: 0.45 } });
  p.prism("scraper", "Bed scraper blade", XY(752), rect(-780, -600, -760, -520, 2), 1.5, STEEL);
  p.prism("scraperH", "Scraper handle", XY(752), rect(-784, -680, -756, -600, 6), 14, ORANGE);
  for (const [k, x] of [-1440, -1060].entries())
    cable(p, `printerMains${k}`, "Printer mains cord", [[x + 120, -80, 800], [x + 120, 170, 756], [-2300 + k * 60, 175, 756], [-2300 + k * 60, 165, 790], [-2300 + k * 60, 166, 846]], 3.4, 25, CORD_BLACK);
}
