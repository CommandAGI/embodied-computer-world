// The room's surfaces and the lived-in clutter of office-1970s.3d.tsx: a broadloom carpet laid in 12 ft rolls with its
// seams, patches cut in later and the paths worn into it; random-groove walnut paneling; a suspended ceiling of fissured
// mineral tiles, some stained by a leak, one sagging and one pushed up out of its grid, with its recessed fluorescent
// troffers (the luminaires of its lighting slot); venetian blinds let down to uneven heights; and on each steel desk
// what a clerk leaves there. Nothing is laid on a perfect grid: each desk is turned and shifted as the scene places it
// (DESK below is the same table as the scene's), and what stands on a desk turns with it.
// Frame: millimetres, room x ∈ [-8000, 8000], y ∈ [-5500, 5500], floor z = 0, ceiling underside z = 2700.
// Models placed here (each by its address; credits as in the scene's header):
//   assets/polyhaven/models/cigarette_pack: "Cigarette Pack" by Ulrich Büch, CC0-1.0, https://polyhaven.com/a/cigarette_pack
//   assets/polyhaven/models/cardboard_box_01: "Cardboard Box 01" by Rahul Chaudhary, CC0-1.0, https://polyhaven.com/a/cardboard_box_01
// Textures: Poly Haven's CC0 sets dirty_carpet (Rohit Seervi), ceiling_interior (Dimitrios Savva), walnut_veneer (Jenelle van Heerden).
import { Parts, rect, relief, upright } from "../../factories/library/building/lib/parts.tsx";
import type { Body, Corner, Frame, V3 } from "../../factories/library/building/lib/parts.tsx";

const p = new Parts();
const PH = "cloud://home/user-commandagi/assets";

const mat = (color: string, roughness = 0.72, extra: Record<string, unknown> = {}): Body => ({
  material: { preset: "custom", color, metalness: 0, roughness, ...extra },
});

const fRot = (x: number, y: number, z: number, deg = 0): Frame => {
  const a = (deg * Math.PI) / 180;
  return { o: [x, y, z], n: [0, 0, 1], x: [Math.cos(a), Math.sin(a), 0] };
};
/** A frame tipped off level: its normal leans `tx` toward +x and `ty` toward +y (radians, small). */
const tipped = (o: V3, tx: number, ty: number, deg = 0): Frame => {
  const n: V3 = [Math.sin(tx), Math.sin(ty), 1];
  const a = (deg * Math.PI) / 180, x0: V3 = [Math.cos(a), Math.sin(a), 0];
  const l = Math.hypot(...n), nn: V3 = [n[0] / l, n[1] / l, n[2] / l];
  const d = x0[0] * nn[0] + x0[1] * nn[1] + x0[2] * nn[2];
  return { o, n: nn, x: [x0[0] - d * nn[0], x0[1] - d * nn[1], x0[2] - d * nn[2]] };
};
/** A ragged closed outline round (cx, cy): `k` corners at radii between `r0` and `r1`, from a seed (a stain, a worn patch). */
const blob = (cx: number, cy: number, r0: number, r1: number, k: number, seed: number, sx = 1, sy = 1): Corner[] => {
  const out: Corner[] = [];
  for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2;
    const h = Math.abs(Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453) % 1;
    const rr = r0 + (r1 - r0) * h;
    out.push([cx + Math.cos(a) * rr * sx, cy + Math.sin(a) * rr * sy]);
  }
  return out;
};
const hash = (n: number) => Math.abs(Math.sin(n * 91.345 + 7.13) * 15731.743) % 1;

// ── materials ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Carpet patches cut in after the first roll: the same loop pile, a dye lot a little off.
// The floor's own carpet (its colour map and relief, as the scene's floor body draws them), tinted a dye lot off.
const CARPET_PATCH = (color: string): Body => ({ material: { preset: "custom", color, metalness: 0, roughness: 0.97, maps: { color: `${PH}/polyhaven/textures/caban/1k/textures/caban_diff_1k.jpg`, normal: `${PH}/polyhaven/textures/dirty_carpet/1k/textures/dirty_carpet_nor_gl_1k.jpg`, roughness: `${PH}/polyhaven/textures/dirty_carpet/1k/textures/dirty_carpet_arm_1k.jpg`, size: [760, 760] } } });
/** A patch's outline as it was cut by hand with a knife: its corners a little off square, its sides not quite straight. */
const cutOutline = (w: number, h: number, seed: number, grow = 0): Corner[] => {
  const c: [number, number][] = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y], i) => [x + (hash(seed + i) - 0.5) * 30, y + (hash(seed + i + 7) - 0.5) * 30]);
  const out: Corner[] = [];
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = c[i]!, [bx, by] = c[(i + 1) % 4]!;
    for (let k = 0; k < 4; k++) {
      const t = k / 4, nx = -(by - ay), ny = bx - ax, l = Math.hypot(nx, ny) || 1;
      const wob = k === 0 ? 0 : (hash(seed * 3 + i * 5 + k) - 0.5) * 8;
      out.push([ax + (bx - ax) * t + (nx / l) * (wob - grow), ay + (by - ay) * t + (ny / l) * (wob - grow)]);
    }
  }
  return out;
};
const CARPET_SEAM = mat("#3a1a0c", 0.98, { opacity: 0.55 });
const STAIN_COFFEE = mat("#2b1608", 0.6, { opacity: 0.32 });
const BURN = mat("#120b06", 0.9, { opacity: 0.7 });
const GROOVE = mat("#140b06", 0.9);
const TBAR = mat("#e6e3da", 0.5, { metalness: 0.2 });
// Fissured mineral tile: the photographed relief only (its normal map), fully matte so its fissures shade and never glint.
const TILE = (color: string, size: number): Body => ({ material: { preset: "custom", color, metalness: 0, roughness: 1, maps: { normal: relief("ceiling_interior", [size, size]).normal, size: [size, size] } } });
const LEAK = mat("#8a6a3c", 0.95, { opacity: 0.42 });
const LEAK_RING = mat("#6a4a26", 0.95, { opacity: 0.3 });
const PLENUM = mat("#1a1918", 0.95);
const HVAC_WHITE = mat("#dcd9d0", 0.56, { metalness: 0.15 });
const HVAC_DARK = mat("#36383a", 0.82);
const BRASS = mat("#b59246", 0.34, { metalness: 0.88 });
const CHROME = mat("#cfd3d8", 0.24, { metalness: 0.92 });
const STEEL_DARK = mat("#34383d", 0.48, { metalness: 0.65 });
const WIRE_TRAY = mat("#5a6066", 0.44, { metalness: 0.72 });
const SCUFF = mat("#1e1d1b", 0.7, { opacity: 0.22 });
const BLOTTER_GRN = mat("#274434", 0.82);
const BLOTTER_BRN = mat("#4a3324", 0.80);
const BLOTTER_CHR = mat("#2e3134", 0.84);
const PAPER_WHT = mat("#f3efe3", 0.86);
const PAPER_YEL = mat("#ecd88a", 0.86);
const PAPER_BLU = mat("#b8cde0", 0.86);
const PAPER_PNK = mat("#e9c3bf", 0.86);
const MANILA = mat("#d9b97e", 0.84);
const FOLDER_GRN = mat("#6c8c68", 0.82);
const FOLDER_RED = mat("#a84c42", 0.82);
const MUG_MUSTARD = mat("#d49b24", 0.24, { clearcoat: 0.75 });
const MUG_AVOCADO = mat("#5f7842", 0.24, { clearcoat: 0.75 });
const MUG_CREAM = mat("#eae3cf", 0.24, { clearcoat: 0.75 });
const MUG_ORANGE = mat("#cc5824", 0.24, { clearcoat: 0.75 });
const COFFEE = mat("#26160c", 0.12, { clearcoat: 0.9 });
const CORK: Body = { material: { preset: "custom", color: "#9e7147", metalness: 0, roughness: 0.92, texture: { kind: "grain", scale: 1.4, depth: 0.16 } } };
const BOOK_COLORS = [mat("#6e2a24", 0.76), mat("#264459", 0.76), mat("#35523b", 0.76), mat("#7a5c32", 0.76), mat("#4e3b52", 0.76), mat("#9c7e4c", 0.76)];

// ── the desks as the scene places them: [centre x, y, turn deg] (the scene's desk-1 … desk-12, after their turn) ──
const DESK: Record<string, [number, number, number]> = {
  A1: [-5215, -2615.5, -1.8], A2: [-1740, -2590.5, 0.6], A3: [1742, -2589.5, -0.5], A4: [5210, -2565.5, 2.4],
  B1: [-5225, 344.5, 1.2], B2: [-1780, 289.5, -2.6], B3: [1756, 296.5, 0.4], B4: [5300, 314.5, -1.1],
  C1: [-5270, 3239.5, 2.0], C2: [-1710, 3174.5, -0.9], C3: [1735, 3224.5, 3.1], M: [5310, 3164.5, -4.5],
};
/** A point (ox, oy) of a desk's own frame (x along it, +y toward its back, the modesty panel) in the room. */
const L = (k: string, ox: number, oy: number): [number, number] => {
  const [cx, cy, th] = DESK[k]!, a = (th * Math.PI) / 180;
  return [cx + ox * Math.cos(a) - oy * Math.sin(a), cy + ox * Math.sin(a) + oy * Math.cos(a)];
};
const Z = 787.5; // metal_office_desk: its top

// ── 1. THE CARPET ───────────────────────────────────────────────────────────────────────────────────────────────
// Broadloom in 12 ft (3660 mm) rolls along x: the seams, never quite straight, each a dark line where the pile parts.
for (const [k, y0] of [[0, -3810], [1, -150], [2, 3510]] as const) {
  let x = -8000, i = 0;
  while (x < 8000) {
    const run = 1700 + hash(k * 31 + i) * 1500, x1 = Math.min(8000, x + run);
    const ya = y0 + (hash(k * 7 + i) - 0.5) * 22, yb = y0 + (hash(k * 7 + i + 1) - 0.5) * 22;
    p.prism(`seam_${k}_${i}`, "Carpet roll seam", fRot(0, 0, 0.6), [[x, ya - 2.5], [x1, yb - 2.5], [x1, yb + 2.5], [x, ya + 2.5]], 0.3, CARPET_SEAM);
    x = x1; i++;
  }
}
// Patches cut in where a burn or a spill was, each a dye lot off and its outline not square to the room.
for (const [k, [x, y, w, h, deg, col]] of [
  [0, [-3480, -1250, 1420, 980, 3.5, "#a26a50"]],
  [1, [2560, 1870, 1180, 1660, -2.2, "#ae7458"]],
  [2, [-6300, 1480, 1600, 1100, 1.4, "#9e6750"]],
  [3, [6450, -1210, 980, 1320, -4.1, "#b27a5c"]],
  [4, [4420, 1660, 1240, 900, 2.6, "#9a6048"]],
  [5, [6620, 2380, 860, 1180, -1.7, "#ab7056"]],
  [6, [2980, -2240, 1060, 760, 5.2, "#9f654c"]],
] as const) {
  // Its seam: the cut's dark edge round it, under the patch.
  p.prism(`cpseam_${k}`, "Carpet patch seam", fRot(x, y, 0.3, deg), cutOutline(w, h, k * 11 + 3, 3), 0.25, CARPET_SEAM);
  p.prism(`cpatch_${k}`, "Carpet patch, a later dye lot", fRot(x, y, 0.5, deg), cutOutline(w, h, k * 11 + 3), 0.4, CARPET_PATCH(col));
}
// Coffee spilt by the desks and the cooler; a cigarette burn or two.
for (const [k, [x, y, r]] of [[0, [-2310, -3300, 120]], [1, [1210, -720, 90]], [2, [-5620, 2140, 150]], [3, [-7350, -3480, 210]], [4, [4630, 2380, 110]], [5, [-1240, 1210, 80]], [6, [2460, -3810, 70]]] as const) {
  p.prism(`stain_${k}`, "Coffee stain", fRot(x, y, 1.05, k * 33), blob(0, 0, r * 0.6, r, 11, k + 70, 1.2, 0.85), 0.1, STAIN_COFFEE);
}
for (const [k, [x, y]] of [[0, [4920, 2610]], [1, [-1610, -3010]], [2, [1980, 1160]]] as const) {
  p.prism(`burn_${k}`, "Cigarette burn", fRot(x, y, 1.15, k * 50), blob(0, 0, 9, 16, 7, k + 90), 0.1, BURN);
}

// ── 2. WALLS: random-groove walnut paneling, 4 × 8 ft sheets ─────────────────────────────────────────────────────
// Each sheet's grooves at its joint and at its own uneven spacing (the pattern the 1970s sold as "random groove").
const GROOVES = [0, 203, 356, 610, 813, 965];
function panel(wall: "left" | "front", from: number, to: number) {
  let s = 0;
  for (let u = from; u < to; u += 1220, s++) {
    for (const [g, off] of GROOVES.entries()) {
      if ((g + s) % 3 === 2 && g) continue; // a sheet leaves a groove out: no two sheets alike
      const at = u + off + (hash(s * 11 + g) - 0.5) * 6;
      if (at > to) break;
      const w = g ? 3 : 4.5;
      if (wall === "left") p.prism(`grv_l_${s}_${g}`, "Paneling groove", upright([-7999.2, at, 125], [1, 0, 0]), rect(-w / 2, 0, w / 2, 2510), 0.8, GROOVE);
      else p.prism(`grv_f_${s}_${g}`, "Paneling groove", upright([at, -5499.2, 125], [0, 1, 0]), rect(-w / 2, 0, w / 2, 2510), 0.8, GROOVE);
    }
  }
}
panel("left", -5480, 5480);
panel("front", -7980, 7980);
// Baseboards (vinyl cove, dark brown, scuffed by mops) and the ceiling's edge trim on the paneled walls.
const COVE = mat("#2c211a", 0.6);
p.prism("base_left", "Left wall vinyl cove base", fRot(-7994, 0, 0), rect(-6, -5500, 6, 5500), 102, COVE);
p.prism("base_front", "Front wall vinyl cove base", fRot(0, -5494, 0), rect(-8000, -6, 8000, 6), 102, COVE);
p.prism("base_back", "Back wall vinyl cove base", fRot(0, 5494, 0), rect(-8000, -6, 8000, 6), 102, COVE);
p.prism("base_right", "Right wall vinyl cove base", fRot(7994, 0, 0), rect(-6, -5500, 6, 5500), 102, COVE);
p.prism("angle_left", "Left wall ceiling angle", fRot(-7990, 0, 2680), rect(-10, -5500, 10, 5500), 20, TBAR);
p.prism("angle_front", "Front wall ceiling angle", fRot(0, -5490, 2680), rect(-8000, -10, 8000, 10), 20, TBAR);
// Where chairs and the cleaner's cart met the paneling at seat and knee height.
for (const [k, [y, z, w]] of [[0, [-3120, 560, 260]], [1, [-1940, 620, 180]], [2, [610, 540, 320]], [3, [2790, 600, 210]]] as const) {
  p.prism(`wscuff_${k}`, "Scuff on the paneling", upright([-7998.6, y, z], [1, 0, 0]), blob(0, 0, w * 0.3, w * 0.5, 9, k + 120, 1.6, 0.45), 0.2, SCUFF);
}

// ── 3. THE SUSPENDED CEILING: 2 × 4 ft fissured mineral tiles in an off-white grid ──────────────────────────────────
// Mains along y every 1220 mm, cross tees every 610 mm; the grid's paint gone a little yellow.
for (let gx = -7320; gx <= 7320; gx += 1220) p.prism(`tbarX_${gx}`, "Ceiling main runner", fRot(gx, 0, 2684), rect(-12, -5500, 12, 5500), 16, TBAR);
for (let gy = -4880; gy <= 4880; gy += 610) p.prism(`tbarY_${gy}`, "Ceiling cross tee", fRot(0, gy, 2686), rect(-8000, -12, 8000, 12), 14, TBAR);
// Tiles replaced over the years: each lot a shade apart, fresher white beside yellowed. A tile lies loose on its grid:
// a millimetre or two off square, a fraction of a degree turned, each at its own height in the grid.
const LOTS = [TILE("#f0eee8", 610), TILE("#e6e2d8", 610), TILE("#ddd7c9", 610), TILE("#ebe8e1", 610)];
// The recessed troffers: a 2 × 4 ft cell each, over the desks' rows (x = the cell's centre, y = the cell's centre).
const TROFFERS: [number, number][] = [-5490, -1830, 1830, 5490].flatMap((x) => [-3355, -305, 2745].map((y) => [x, y] as [number, number]));
const isTroffer = (cx: number, cy: number) => TROFFERS.some(([x, y]) => x === cx && y === cy);
let ct = 0;
for (let cx = -6710; cx <= 6710; cx += 1220) {
  for (let cy = -4575; cy <= 4575; cy += 610) {
    const h = hash(cx * 0.013 + cy * 0.007);
    if ((cx === -4270 && cy === 1525) || (cx === 1830 && cy === -1525) || (cx === 6710 && cy === 3355) || isTroffer(cx, cy)) continue;
    const j = hash(cx * 0.031 - cy * 0.017) - 0.5, k = hash(cx * 0.007 + cy * 0.029) - 0.5;
    if (h < 0.62) p.prism(`act_${ct++}`, "Mineral fibre ceiling tile", fRot(cx + j * 3, cy + k * 3, 2693 + h * 2, j * 0.35), rect(-597, -292, 597, 292, 2), 5, LOTS[Math.floor(h * 10) % 4]!);
  }
}
// A leak: tiles stained in rings where water stood on them.
for (const [k, [x, y, r]] of [[0, [-4270, 1500, 260]], [1, [-3880, 1640, 150]], [2, [3050, -3900, 210]], [3, [6100, 610, 300]], [4, [-610, -2440, 120]], [5, [4880, 2135, 240]], [6, [6300, -915, 180]], [7, [3660, 3660, 200]]] as const) {
  p.prism(`leak_${k}`, "Water stain on a ceiling tile", fRot(x, y, 2692, k * 40), blob(0, 0, r * 0.75, r, 28, k + 200, 1.3, 0.8), 0.3, LEAK);
  p.prism(`leakr_${k}`, "Water stain tide line", fRot(x, y, 2691.6, k * 40), blob(0, 0, r * 1.0, r * 1.06, 28, k + 200, 1.3, 0.8), 0.25, LEAK_RING, { holes: [blob(0, 0, r * 0.95, r * 0.99, 28, k + 200, 1.3, 0.8)] });
}
// A tile gone soft with the leak, sagging out of the grid at one end.
p.prism("sag_0", "Sagging ceiling tile", tipped([-4270, 1220, 2692], 0.0, 0.028), rect(-596, 4, 596, 606), 6, TILE("#d9cfb9", 600));
p.prism("sag_1", "Sagging ceiling tile", tipped([6710, 3050, 2692], 0.012, 0.034, 0), rect(-596, 4, 596, 606), 6, TILE("#d2c5a6", 600));
// A tile someone pushed up to reach the plenum and set back askew: the dark above shows along one edge.
p.prism("gap_0", "The plenum showing past a lifted tile", fRot(1830, -1525, 2691.5), rect(-598, -293, 598, -230), 0.5, PLENUM);
p.prism("lift_0", "Lifted ceiling tile", tipped([1830 + 20, -1525 + 30, 2694], 0.006, -0.01, 1.4), rect(-598, -290, 598, 293), 5, TILE("#eae6dc", 610));
// Supply diffusers.
for (const [k, [hx, hy]] of [[0, [-3050, -1525]], [1, [610, -1525]], [2, [4270, -1525]], [3, [-3050, 1525]], [4, [610, 1525]], [5, [4270, 1525]]] as const) {
  p.prism(`hvacRim_${k}`, "Air diffuser face", fRot(hx, hy, 2678), rect(-290, -290, 290, 290, 6), 22, HVAC_WHITE);
  p.prism(`hvacCav_${k}`, "Air diffuser throat", fRot(hx, hy, 2676), rect(-240, -240, 240, 240, 4), 18, HVAC_DARK);
  for (const [j, s] of [[0, 210], [1, 145], [2, 80]] as const) {
    p.prism(`hvacLv_${k}_${j}`, "Air diffuser cone", fRot(hx, hy, 2672 - j * 3), rect(-s, -s, s, s, 4), 8, HVAC_WHITE, { holes: [rect(-(s - 22), -(s - 22), s - 22, s - 22, 2)] });
  }
}
// The recessed fluorescent troffers: a 2 × 4 ft lay-in fitting in its grid cell, four F40 tubes behind a prismatic
// acrylic lens in a hinged steel door frame. The frame's enamel has gone a little cream; two lenses have yellowed;
// one fitting has a tube out (its luminaire gives three quarters). Each lens is its luminaire's lens (the lighting slot
// below), drawn at the luminance its flux gives it.
const DOOR = mat("#e9e5da", 0.42, { metalness: 0.12 });
const LENS = (color: string): Body => ({ material: { preset: "custom", color, metalness: 0, roughness: 0.3 } });
const TUBE_OUT = 4;
TROFFERS.forEach(([cx, cy], k) => {
  const j = hash(cx * 0.019 + cy * 0.011) - 0.5;
  p.prism(`trofDoor_${k}`, "Troffer door frame", fRot(cx + j * 2, cy, 2687, j * 0.25), rect(-604, -299, 604, 299, 3), 9, DOOR, { holes: [rect(-578, -273, 578, 273, 2)] });
  p.prism(`troffer_lens_${k}`, "Troffer prismatic lens", fRot(cx + j * 2, cy, 2690.5, j * 0.25), rect(-580, -275, 580, 275, 2), 3, LENS(k === 2 || k === 9 ? "#f1e6c8" : "#f4f1e8"));
  // The door's latches, at the long side.
  for (const s of [-1, 1]) p.prism(`trofLatch_${k}_${s}`, "Troffer door latch", fRot(cx + s * 380, cy - 292, 2685.5), rect(-14, -6, 14, 6, 2), 2, DOOR);
});
const TROFFER_LIGHTS = TROFFERS.map(([x, y], k) => ({
  id: `troffer-${k}`, at: [x, y, 2688], aim: [0, 0, -1], lumens: k === TUBE_OUT ? 4200 : 5600, cctK: 3800,
  size: [1160, 550], lens: [`troffer_lens_${k}`], shadows: true, distribution: { kind: "lambertian" as const },
}));
for (const [k, [sx, sy]] of [[0, [-4270, -1830]], [1, [-610, -1830]], [2, [3050, -1830]], [3, [6710, -1830]], [4, [-4270, 1830]], [5, [-610, 1830]], [6, [3050, 1830]], [7, [6710, 1830]]] as const) {
  p.turned(`sprk_${k}`, "Sprinkler head", [sx, sy, 2655], [0, 0, 1], [[0, 0], [18, 0], [18, 8], [8, 12], [8, 40], [34, 42], [34, 45], [0, 45]], BRASS);
}

// ── 4. WHAT A CLERK LEAVES ON A DESK, turned with the desk ─────────────────────────────────────────────────────
function paperStack(id: string, k: string, ox: number, oy: number, z: number, deg: number, sheets = 4, folder: Body = MANILA) {
  const [x, y] = L(k, ox, oy), th = DESK[k]![2] + deg;
  p.prism(`${id}_fld`, "File folder", fRot(x, y, z, th), rect(-158, -116, 158, 116, 3), 4, folder);
  for (let i = 0; i < sheets; i++) {
    const a = th + (hash(i * 13 + ox) - 0.5) * 16;
    const col = i === sheets - 1 && sheets > 3 ? PAPER_YEL : i === 2 ? PAPER_BLU : i === 1 && sheets > 4 ? PAPER_PNK : PAPER_WHT;
    p.prism(`${id}_p${i}`, "Loose sheet", fRot(x + (hash(i + oy) - 0.5) * 40, y + (hash(i * 3 + ox) - 0.5) * 30, z + 4 + i * 2.2, a), rect(-140, -108, 140, 108), 1.2, col);
  }
}
function inOutTray(id: string, k: string, ox: number, oy: number, deg: number) {
  const [x, y] = L(k, ox, oy), th = DESK[k]![2] + deg, a = (th * Math.PI) / 180;
  p.prism(`${id}_b1`, "Desk tray, lower", fRot(x, y, Z, th), rect(-165, -125, 165, 125, 8), 44, WIRE_TRAY, { holes: [rect(-155, -115, 155, 115, 5)] });
  for (let i = 0; i < 3 + (hash(ox) * 4 | 0); i++) p.prism(`${id}_pl${i}`, "Papers in the tray", fRot(x + (hash(i + 1) - 0.5) * 30, y + (hash(i + 2) - 0.5) * 24, Z + 4 + i * 3, th + (hash(i + ox) - 0.5) * 14), rect(-146, -104, 146, 104), 2, i % 2 ? MANILA : PAPER_WHT);
  for (const [j, [lx, ly]] of [[0, [-155, -115]], [1, [155, -115]], [2, [-155, 115]], [3, [155, 115]]] as const) {
    const wx = x + lx * Math.cos(a) - ly * Math.sin(a), wy = y + lx * Math.sin(a) + ly * Math.cos(a);
    p.rod(`${id}_r${j}`, "Tray post", [wx, wy, Z + 42], [wx, wy, Z + 128], 5, CHROME);
  }
  p.prism(`${id}_b2`, "Desk tray, upper", fRot(x, y, Z + 125, th), rect(-165, -125, 165, 125, 8), 44, WIRE_TRAY, { holes: [rect(-155, -115, 155, 115, 5)] });
  p.prism(`${id}_p2`, "Papers in the upper tray", fRot(x + 8, y - 4, Z + 129, th - 6), rect(-146, -104, 146, 104), 9, MANILA);
}
function mug(id: string, k: string, ox: number, oy: number, body: Body) {
  const [x, y] = L(k, ox, oy);
  p.turned(`${id}_c`, "Coffee mug", [x, y, Z], [0, 0, 1], [[0, 0], [38, 0, 4], [40, 96], [33, 96], [32, 10], [0, 10]], body);
  p.turned(`${id}_f`, "Coffee", [x, y, Z + 60 + hash(ox) * 22], [0, 0, 1], [[0, 0], [32, 0], [32, 3], [0, 3]], COFFEE);
  p.prism(`${id}_ring`, "Coffee ring", fRot(x + 55, y - 30, Z + 0.2), blob(0, 0, 36, 40, 14, ox), 0.2, STAIN_COFFEE, { holes: [blob(0, 0, 31, 34, 14, ox)] });
}
function penCup(id: string, k: string, ox: number, oy: number) {
  const [x, y] = L(k, ox, oy);
  p.turned(`${id}_cup`, "Pen cup", [x, y, Z], [0, 0, 1], [[0, 0], [36, 0, 4], [38, 98], [33, 98], [32, 8], [0, 8]], STEEL_DARK);
  p.rod(`${id}_p1`, "Pencil", [x - 10, y - 6, Z + 10], [x - 24, y - 16, Z + 158], 4, MUG_MUSTARD);
  p.rod(`${id}_p2`, "Ballpoint pen", [x + 8, y + 6, Z + 10], [x + 22, y + 18, Z + 146], 4, PAPER_BLU);
  p.rod(`${id}_p3`, "Red pen", [x + 4, y - 10, Z + 10], [x + 14, y - 26, Z + 152], 4, FOLDER_RED);
}
function smokes(id: string, k: string, ox: number, oy: number, deg: number) {
  const [x, y] = L(k, ox, oy);
  const q = Math.sin(((DESK[k]![2] + deg) * Math.PI) / 360), w = Math.cos(((DESK[k]![2] + deg) * Math.PI) / 360);
  return <externalPart id={id} name="Cigarette pack" fileName={`${PH}/polyhaven/models/cigarette_pack/1k/cigarette_pack_1k.gltf`} importer="gltf" placement={{ position: [Math.round(x), Math.round(y), Z + 6], quaternion: [0, 0, q, w], scale: 1 }} operation="new" />;
}
// The modesty panel's back (+y, 470 mm out from the desk's middle): kicked black at shoe height.
function panelWear(k: string) {
  const [cx, cy, th] = DESK[k]!, a = (th * Math.PI) / 180, n: V3 = [-Math.sin(a), Math.cos(a), 0];
  for (let i = 0; i < 3; i++) {
    const ox = (hash(cx * 0.01 + i) - 0.5) * 1500, [x, y] = L(k, ox, 471.5);
    p.prism(`pscuff_${k}_${i}`, "Shoe scuff on the modesty panel", upright([x, y, 90 + hash(i + cy) * 160], n), blob(0, 0, 40, 90, 9, i + cx, 1.8, 0.5), 0.2, SCUFF);
  }}
const extra: JSX.Element[] = [];
const MUGS = [MUG_AVOCADO, MUG_CREAM, MUG_ORANGE, MUG_MUSTARD];
const BLOTTERS = [BLOTTER_BRN, BLOTTER_CHR, BLOTTER_GRN];
const KEYS = ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4", "C1", "C2", "C3"];
KEYS.forEach((k, i) => {
  const id = i + 1, s = (id * 17) % 11;
  if (id % 3 !== 0) {
    const [x, y] = L(k, -20, -60);
    p.prism(`blot_${k}`, "Desk blotter", fRot(x, y, Z, DESK[k]![2] + ((s % 5) - 2) * 2.1), rect(-320, -200, 320, 200, 6), 4, BLOTTERS[id % 3]!);
  }
  paperStack(`stkA_${k}`, k, 220 + ((s % 3) - 1) * 35, -90 + (s % 4) * 20, Z + 4, (s * 9 - 22) % 28, 3 + (id % 4), id % 2 ? MANILA : FOLDER_RED);
  if (id % 2 === 1) paperStack(`stkB_${k}`, k, -440, 90, Z, -14 + (s % 16), 2 + (id % 3), FOLDER_GRN);
  if (id % 4 !== 1) inOutTray(`tray_${k}`, k, 460, 130, ((s % 7) - 3) * 4);
  if (id % 3 !== 2) mug(`mug_${k}`, k, 310 - (s % 3) * 40, -180, MUGS[id % MUGS.length]!);
  if (id % 2 === 0) penCup(`pen_${k}`, k, -520, 160);
  if (id % 3 === 1) extra.push(smokes(`smokes_${k}`, k, 120, -220, (s * 13) % 45 - 20));
  panelWear(k);
});
// The manager's desk, angled to the room: blotter, two stacks, a full tray, the cold coffee, the nameplate.
p.prism("mgr_blotter", "Manager's leather desk blotter", fRot(...L("M", -80, -70), Z, DESK.M![2] + 1.8), rect(-360, -225, 360, 225, 10), 5, BLOTTER_GRN);
paperStack("mgr_stk1", "M", -140, -85, Z + 5, -9, 6, MANILA);
paperStack("mgr_stk2", "M", 160, -15, Z + 5, 14, 3, FOLDER_GRN);
inOutTray("mgr_tray", "M", -420, 145, 7);
mug("mgr_mug", "M", 235, -195, MUG_MUSTARD);
penCup("mgr_pens", "M", -260, 190);
extra.push(smokes("mgr_smokes", "M", 60, -215, -24));
p.prism("mgr_plaque", "Nameplate", fRot(...L("M", 80, 300), Z, DESK.M![2] - 4), rect(-135, -24, 135, 24, 6), 48, mat("#3b2316", 0.5));
panelWear("M");

// ── 4b. FOUR-DRAWER STEEL FILING CABINETS along the left wall, drawn as what they are: a carcass on a recessed kick, four
// drawer fronts proud of it with their gaps, a pull and a card-holder on each, one drawer
// left open. Fronts face the room (+x).
const PUTTY = mat("#a9a38d", 0.48, { metalness: 0.25, clearcoat: 0.2 });
const PUTTY_DARK = mat("#2a2826", 0.8);
const CARD = mat("#efe8d2", 0.85);
for (const [k, [cy, dx, open]] of [[0, [-2400, 6, 0]], [1, [-1680, -4, 0]], [2, [-960, 9, 2]], [3, [-240, 2, 0]], [4, [480, -6, 0]], [5, [1200, 11, 0]]] as const) {
  const front = -7275 + dx, back = -7985;
  p.prism(`fcKick_${k}`, "Filing cabinet kick", fRot((front + back) / 2 - 20, cy, 0), rect(back - (front + back) / 2 + 30, -215, front - (front + back) / 2 - 40, 215, 4), 14, PUTTY_DARK);
  p.prism(`fcBody_${k}`, "Filing cabinet carcass", fRot((front + back) / 2, cy, 14), rect(back - (front + back) / 2, -230, front - (front + back) / 2, 230, 8), 1306, PUTTY);
  for (let d = 0; d < 4; d++) {
    const z0 = 40 + d * 318, out = d === open && open ? 240 : 0, fx = front + out;
    if (out) p.prism(`fcSide_${k}_${d}`, "Open drawer", fRot(front + out / 2 - 4, cy, z0 + 20), rect(-out / 2, -205, out / 2, 205, 3), 250, PUTTY);
    p.prism(`fcFront_${k}_${d}`, "Drawer front", upright([fx, cy, z0], [1, 0, 0]), rect(-222, 0, 222, 306, 6), 16, PUTTY);
    p.rod(`fcPull_${k}_${d}`, "Drawer pull", [fx + 30, cy - 70, z0 + 190], [fx + 30, cy + 70, z0 + 190], 8, CHROME);
    p.rod(`fcPullA_${k}_${d}`, "Pull post", [fx + 14, cy - 64, z0 + 190], [fx + 32, cy - 64, z0 + 190], 6, CHROME);
    p.rod(`fcPullB_${k}_${d}`, "Pull post", [fx + 14, cy + 64, z0 + 190], [fx + 32, cy + 64, z0 + 190], 6, CHROME);
    p.prism(`fcHold_${k}_${d}`, "Card holder", upright([fx + 16, cy, z0 + 232], [1, 0, 0]), rect(-48, 0, 48, 34, 2), 3, CHROME, { holes: [rect(-42, 4, 42, 30)] });
    if ((k + d) % 3 !== 2) p.prism(`fcCard_${k}_${d}`, "Index card", upright([fx + 17, cy, z0 + 236], [1, 0, 0]), rect(-41, 0, 41, 26), 1, CARD);
  }
}

// ── 5. ON THE CABINETS, THE SHELVES AND THE WALLS ────────────────────────────────────────────────────────────────
// Boxes of old files on top of the filing cabinets, none of them square to the wall.
for (const [k, [bx, by, bz, deg]] of [[0, [-7630, -2380, 1320, 4]], [1, [-7610, -1660, 1320, -6]], [2, [-7600, -1640, 1660, 11]], [3, [-7625, -220, 1320, -3]], [4, [-7615, 490, 1320, 7]], [5, [-7590, -3040, 0, 8]], [6, [-7620, -3020, 345, -14]]] as const) {
  const a = ((90 + deg) * Math.PI) / 360;
  // cardboard_box_01 stands on its own base with its y up: a turn about the room's z after the model's x turn
  const qz = [0, 0, Math.sin(a - Math.PI / 4), Math.cos(a - Math.PI / 4)];
  const qx = [Math.SQRT1_2, 0, 0, Math.SQRT1_2];
  const q = [qz[3]! * qx[0]!, qz[2]! * qx[0]!, qz[2]! * qx[3]!, qz[3]! * qx[3]!];
  extra.push(<externalPart id={`fbox_${k}`} name="Box of old files" fileName={`${PH}/polyhaven/models/cardboard_box_01/1k/cardboard_box_01_1k.gltf`} importer="gltf" placement={{ position: [bx, by, bz + 6], quaternion: q, scale: 1 }} operation="new" />);
}
// Binders and ledgers on the bookcase at [-7680, 3600], leaning where a gap is.
for (const shelfZ of [360, 780, 1210]) {
  let yCur = 3040, bi = 0;
  while (yCur < 4140) {
    const thick = 34 + ((bi * 13 + shelfZ) % 28), height = 250 + ((bi * 29 + shelfZ) % 65), depth = 210 + ((bi * 17) % 40);
    if (bi % 7 !== 4) {
      const lean = bi % 7 === 5 ? 9 : 0;
      p.prism(`bk_${shelfZ}_${bi}`, "Ledger binder", { o: [-7680, yCur + thick / 2, shelfZ], n: [0, Math.sin((lean * Math.PI) / 180), Math.cos((lean * Math.PI) / 180)], x: [1, 0, 0] }, rect(-depth / 2, -thick / 2, depth / 2, thick / 2, 3), height, BOOK_COLORS[(bi + shelfZ) % BOOK_COLORS.length]!);
    }
    yCur += thick + 3 + (bi % 5 === 2 ? 30 : 0);
    bi++;
  }
}
// ── VENETIAN BLINDS: one to each lite of every window, 2 in aluminium slats on cotton ladder tapes ──────────────────
// Each hangs from its headrail on the room's face of the reveal, let down to its own height, its slats tilted half
// open (a crowned slat, its section a shallow arc), a heavier bottom rail, its tilt cord hanging at one end. Two are
// down to the sill.
const SLAT = mat("#ddd6c6", 0.4, { metalness: 0.35 });
const RAIL = mat("#d4ccba", 0.38, { metalness: 0.4 });
const TAPE = mat("#cdc4ae", 0.96);
const CORD = mat("#e4ddcc", 0.9);
const PITCH = 42, HEAD = 2290;
/** A slat's section, tilted `t` (rad) about its long axis: 50 mm across, crowned 3 mm, 1.2 mm thick (u across, v up). */
const slatSection = (t: number, half = 25, crown = 3, th = 0.6): Corner[] => {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 8; i++) { const u = -half + (2 * half * i) / 8; pts.push([u, crown * (1 - (u / half) ** 2) + th]); }
  for (let i = 8; i >= 0; i--) { const u = -half + (2 * half * i) / 8; pts.push([u, crown * (1 - (u / half) ** 2) - th]); }
  return pts.map(([u, v]) => [u * Math.cos(t) - v * Math.sin(t), u * Math.sin(t) + v * Math.cos(t)] as Corner);
};
type Lite = { id: string; wall: "back" | "right"; along: number; width: number; bottom: number; tilt: number };
const LITES: Lite[] = [];
const backX = [-6000, -2000, 2000, 6000], rightY = [-3667, 0, 3667];
const drops = [1720, 1460, 1880, 900, 1590, 1350, 2010, 1240, 1780, 900, 1520, 1690, 1410, 1960];
let li = 0;
for (const [w, list] of [["back", backX], ["right", rightY]] as const)
  for (const c of list)
    for (const side of [-1, 1]) {
      const n = li++;
      LITES.push({ id: `bl${n}`, wall: w, along: c + side * 637, width: 1190, bottom: drops[n % drops.length]!, tilt: 0.5 + 0.35 * hash(n + 40) });
    }
for (const L of LITES) {
  // The blind's frame: `a` along its width (the slats' length), `i` into the room, z up.
  const back = L.wall === "back";
  const face = back ? 5470 : 7970;
  const at = (a: number, i: number, z: number): V3 => (back ? [L.along + a, face - i, z] : [face - i, L.along + a, z]);
  const lenDir: V3 = back ? [1, 0, 0] : [0, 1, 0];
  // The section's u across the slat, its v up (the sketch's v is the normal × its x).
  const secX: V3 = back ? [0, 1, 0] : [-1, 0, 0];
  const half = L.width / 2;
  // Headrail: a rolled steel channel.
  p.prism(`${L.id}_head`, "Blind headrail", { o: at(-half, 0, HEAD), n: lenDir, x: secX }, rect(-16, -12, 16, 14, 3), L.width, RAIL);
  const count = Math.max(2, Math.floor((HEAD - 30 - L.bottom) / PITCH));
  // The slats, one body: the first slat repeated down the tapes.
  const z0 = HEAD - 34;
  p.prism(`${L.id}_slat`, "Blind slats", { o: at(-half + 6, 0, z0), n: lenDir, x: secX }, slatSection(L.tilt), L.width - 12, SLAT);
  p.pattern(`${L.id}_slats`, "Blind slats", `${L.id}_slat`, [0, 0, -1], PITCH, count);
  const zb = z0 - count * PITCH;
  p.prism(`${L.id}_bottom`, "Blind bottom rail", { o: at(-half + 4, 0, zb), n: lenDir, x: secX }, rect(-26, -5, 26, 5, 3), L.width - 8, RAIL);
  // The ladder tapes, front and back of the slats, at a sixth in from each end.
  for (const [k, a] of [[0, -half + L.width / 6], [1, half - L.width / 6]] as const)
    for (const [m, i] of [[0, -27], [1, 27]] as const)
      p.prism(`${L.id}_tape${k}${m}`, "Blind ladder tape", { o: at(a - 7, i, zb), n: [0, 0, 1], x: lenDir }, rect(0, -0.4, 14, 0.4), HEAD - zb - 10, TAPE);
  // The tilt cords at the cord end, and their acorns.
  const cz = Math.max(980, zb - 380);
  for (const d of [0, 9]) {
    p.rod(`${L.id}_cord${d}`, "Blind tilt cord", at(half - 40 + d, 40, HEAD - 14), at(half - 40 + d, 40, cz + d * 3), 1.2, CORD);
    p.turned(`${L.id}_acorn${d}`, "Blind cord acorn", at(half - 40 + d, 40, cz + d * 3 - 34), [0, 0, 1], [[0, 0], [6, 2], [8, 14], [6, 28], [2, 34], [0, 34]], RAIL);
  }
}

// Cork boards with what is pinned to them, each sheet at its own angle.
p.prism("corkL_frm", "Corkboard frame", upright([-7995, 2150, 1180], [1, 0, 0]), rect(-680, 0, 680, 840, 8), 28, mat("#3b2316", 0.55));
p.prism("corkL_pad", "Corkboard", upright([-7975, 2150, 1215], [1, 0, 0]), rect(-640, 0, 640, 770, 4), 14, CORK);
for (const [k, [py, pz, w, h, deg, col]] of [[0, [1720, 1720, 210, 280, 4, PAPER_WHT]], [1, [2020, 1680, 180, 220, -7, PAPER_YEL]], [2, [2320, 1740, 220, 240, 2, PAPER_BLU]], [3, [2580, 1660, 160, 200, -3, PAPER_WHT]], [4, [1810, 1360, 240, 190, 6, MANILA]], [5, [2150, 1340, 195, 210, -2, PAPER_WHT]], [6, [2460, 1380, 175, 180, 9, PAPER_YEL]]] as const) {
  const a = (deg * Math.PI) / 180;
  p.prism(`memoL_${k}`, "Pinned memo", { o: [-7960, py, pz], n: [1, 0, 0], x: [0, Math.cos(a), Math.sin(a)] }, rect(-w / 2, 0, w / 2, h), 1, col);
}
p.prism("corkF_frm", "Front notice board frame", upright([-1800, -5495, 1220], [0, 1, 0]), rect(-740, 0, 740, 800, 8), 28, mat("#3b2316", 0.55));
p.prism("corkF_pad", "Front notice board", upright([-1800, -5475, 1255], [0, 1, 0]), rect(-700, 0, 700, 730, 4), 14, CORK);
for (const [k, [px, pz, w, h, deg, col]] of [[0, [-2280, 1680, 230, 250, -5, PAPER_WHT]], [1, [-1960, 1710, 210, 220, 3, PAPER_YEL]], [2, [-1610, 1660, 250, 290, -1, PAPER_BLU]], [3, [-1280, 1700, 190, 220, 8, PAPER_WHT]], [4, [-2100, 1340, 260, 210, 2, MANILA]], [5, [-1460, 1360, 220, 195, -6, PAPER_PNK]]] as const) {
  const a = (deg * Math.PI) / 180;
  p.prism(`memoF_${k}`, "Pinned schedule", { o: [px, -5460, pz], n: [0, 1, 0], x: [-Math.cos(a), 0, Math.sin(a)] }, rect(-w / 2, 0, w / 2, h), 1, col);
}

export default () => (
  <part name="1970s office: surfaces and lived-in clutter">
    {p.els}
    {extra}
    <slot name="lighting" value={{ luminaires: TROFFER_LIGHTS }} />
    <slot name="description" value="Broadloom carpet with its roll seams, later patches, worn paths, spills and burns; random-groove walnut paneling; a suspended ceiling of fissured mineral tiles in mismatched lots, water-stained, one sagging and one lifted; and on every steel desk, turned with it, a clerk's papers, trays, mugs, pens, cigarettes and cords." />
  </part>
);
