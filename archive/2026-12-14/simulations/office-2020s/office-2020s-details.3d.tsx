// Architectural acoustic baffle ceiling grid, woven area rugs, baseboards, glass whiteboard,
// coffee console, and era-authentic 2020s lived-in desk clutter for office-2020s.3d.tsx.
// Frame: millimetres, room x ∈ [-8000, 8000], y ∈ [-5500, 5500], floor z = 0, ceiling underside z = 2900.
import { Parts, rect, relief, upright } from "../../factories/library/building/lib/parts.tsx";
import type { Body, V3 } from "../../factories/library/building/lib/parts.tsx";

const p = new Parts();
const PH = "cloud://home/user-commandagi/assets/polyhaven/textures";

const mat = (color: string, roughness = 0.72, extra: Record<string, unknown> = {}): Body => ({
  material: { preset: "custom", color, metalness: 0, roughness, ...extra },
});

const fRot = (x: number, y: number, z: number, deg = 0) => {
  const a = (deg * Math.PI) / 180;
  return { o: [x, y, z] as V3, n: [0, 0, 1] as V3, x: [Math.cos(a), Math.sin(a), 0] as V3 };
};

// PBR textured materials
const RUG = (color: string, size: number): Body => ({ material: { preset: "custom", color, metalness: 0, roughness: 0.95, maps: relief("poly_wool_herringbone", [size, size]) } });
const RUG_SLATE = RUG("#5a6068", 520);

const OAK_SLAT: Body = {
  material: {
    preset: "custom", color: "#d4b48a", metalness: 0, roughness: 0.54, envIntensity: 0.9,
    maps: { color: `${PH}/white_oak_veneer/1k/textures/white_oak_veneer_diff_1k.jpg`, normal: `${PH}/white_oak_veneer/1k/textures/white_oak_veneer_nor_gl_1k.jpg`, roughness: `${PH}/white_oak_veneer/1k/textures/white_oak_veneer_arm_1k.jpg`, size: [1200, 1200] },
  },
};
const CEIL_TILE_ALT: Body = { material: { preset: "custom", color: "#f2f0ea", metalness: 0, roughness: 0.94, maps: relief("ceiling_interior", [600, 600]) } };
const CEIL_GRID = mat("#d6d8d8", 0.45, { metalness: 0.35 });
const HVAC_WHITE = mat("#ededeb", 0.52, { metalness: 0.12 });
const HVAC_DARK = mat("#2c2f33", 0.84);
const LED_GLOW = mat("#fafbfd", 0.22, { emissive: "#f4f7ff", emissiveIntensity: 3.0 });
const PENDANT_BULB = mat("#fff6e4", 0.2, { emissive: "#ffe8bf", emissiveIntensity: 4.5 });
const BASE_ALU = mat("#3c4046", 0.46, { metalness: 0.55 });
const FELT_CHAR = mat("#2e3238", 0.88, { texture: { kind: "grain", scale: 0.9, depth: 0.08 } });
const FELT_WARM = mat("#6f6a63", 0.88, { texture: { kind: "grain", scale: 0.9, depth: 0.08 } });
const KEYBOARD_BLK = mat("#1f2226", 0.44, { metalness: 0.25 });
const KEYBOARD_SLV = mat("#c6cbd0", 0.36, { metalness: 0.78 });
const KEYCAP_WHT = mat("#ecece8", 0.55);
const BOTTLE_SAGE = mat("#5e8070", 0.42, { metalness: 0.22 });
const BOTTLE_NAVY = mat("#263d5c", 0.42, { metalness: 0.22 });
const BOTTLE_TERRA = mat("#b35a3d", 0.42, { metalness: 0.22 });
const MUG_CERAMIC = mat("#e8e4dc", 0.22, { clearcoat: 0.75 });
const MUG_SLATE = mat("#3b444f", 0.26, { clearcoat: 0.65 });
const COFFEE = mat("#28170e", 0.14, { clearcoat: 0.88 });
const NOTE_BLK = mat("#1e2024", 0.68);
const NOTE_TAN = mat("#a6845c", 0.72);
const PAPER = mat("#f6f4ee", 0.86);
const STICKY_YEL = mat("#f4df64", 0.84);
const STICKY_MINT = mat("#9be0c4", 0.84);
const STICKY_CORAL = mat("#f09a8e", 0.84);
const HEADPHONE_BLK = mat("#1a1c20", 0.42, { metalness: 0.15 });
const PHONE_GLASS = mat("#10141c", 0.08, { clearcoat: 1.0, emissive: "#1f304a", emissiveIntensity: 0.4 });
const CORD_BLK = mat("#1a1c1e", 0.76);
const BAG_NAVY = mat("#2a3548", 0.88);
const BAG_OLIVE = mat("#4a5442", 0.88);
const BAG_CANVAS = mat("#d9d0be", 0.90);
const POT_WHT = mat("#edeae2", 0.35, { clearcoat: 0.45 });
const SUCCULENT = mat("#4d7c4a", 0.68);
const WHITEBOARD = mat("#f4f6f7", 0.10, { clearcoat: 0.95, clearcoatRoughness: 0.06 });
const ALU_TRIM = mat("#b8bec4", 0.32, { metalness: 0.85 });
const ART_FRAME = mat("#26282b", 0.45);

// ── 1. WOVEN AREA RUGS, FLOOR POWER BOXES & ANODIZED ALUMINUM BASEBOARDS ────────────────────────────────────
// A wool rug under the lounge, laid a little off square to the room
p.prism("rug_lounge", "Lounge wool rug", fRot(-5380, 3330, 0.8, 3.2), rect(-1950, -1700, 1950, 1700, 30), 6, RUG_SLATE);

// Flush brushed-steel floor power/ethernet boxes along the aisle & desk island
for (const [k, [fx, fy]] of [[0, [-2600, 2400]], [1, [400, 2400]], [2, [3400, 2400]], [3, [-400, -1100]]] as const) {
  p.prism(`fbox_${k}`, "Floor power box", fRot(fx, fy, 0.5, 0), rect(-135, -135, 135, 135, 6), 3.5, ALU_TRIM);
  p.prism(`fboxIn_${k}`, "Floor outlet recess", fRot(fx, fy, 3.6, 0), rect(-95, -95, 95, 95, 4), 1, BASE_ALU);
}

// Matte charcoal aluminum baseboards extending cleanly below z=0 to seal the floor-wall junction
p.prism("base_left", "Left wall baseboard", fRot(-7992, 0, -20, 0), rect(-16, -5520, 16, 5520, 0), 115, BASE_ALU);
p.prism("base_front", "Front wall baseboard", fRot(0, -5492, -20, 0), rect(-8020, -16, 8020, 16, 0), 115, BASE_ALU);
p.prism("base_back", "Back wall baseboard", fRot(0, 5492, -20, 0), rect(-8020, -16, 8020, 16, 0), 115, BASE_ALU);
p.prism("base_right", "Right wall baseboard", fRot(7992, 0, -20, 0), rect(-16, -5520, 16, 5520, 0), 115, BASE_ALU);

// ── 2. 3D ARCHITECTURAL ACOUSTIC CEILING GRID, OAK SLAT BAFFLES, HVAC DIFFUSERS & GLOWING LIGHTS ───────────
// 1200 x 1200 mm architectural ceiling reveal grid + bump-mapped alternating acoustic panels at z = 2886..2900
for (let gx = -7200; gx <= 7200; gx += 1200) {
  p.prism(`cgridX_${gx}`, "Ceiling grid runner X", fRot(gx, 0, 2886, 0), rect(-13, -5500, 13, 5500, 0), 14, CEIL_GRID);
}
for (let gy = -4800; gy <= 4800; gy += 1200) {
  p.prism(`cgridY_${gy}`, "Ceiling grid runner Y", fRot(0, gy, 2887, 0), rect(-8000, -12, 8000, 12, 0), 13, CEIL_GRID);
}
let ct = 0;
for (let cx = -6600; cx <= 6600; cx += 1200) {
  for (let cy = -4200; cy <= 4200; cy += 1200) {
    const h = Math.abs(Math.round(cx / 1200) * 5 + Math.round(cy / 1200) * 9) % 3;
    if (h === 0) {
      p.prism(`ctile_${ct++}`, "Acoustic ceiling tile", fRot(cx, cy, 2894, 0), rect(-584, -584, 584, 584, 0), 5, CEIL_TILE_ALT);
    }
  }
}
// Warm architectural oak linear acoustic ceiling baffles over the hot-desk island (x ∈ [-4600, 4800], y ∈ [1200, 3600])
for (let bx = -4400; bx <= 4600; bx += 450) {
  p.prism(`baffle_${bx}`, "Oak acoustic ceiling baffle", fRot(bx, 2400, 2775, 0), rect(-22, -1180, 22, 1180, 3), 120, OAK_SLAT);
}
// 6 Recessed 4-way louvered HVAC supply diffusers in the ceiling grid
for (const [k, [hx, hy]] of [
  [0, [-4200, -2400]], [1, [-600, -2400]], [2, [3000, -2400]],
  [3, [-4200, 600]],   [4, [-600, 600]],   [5, [3000, 600]],
] as const) {
  p.prism(`hvacR_${k}`, "HVAC diffuser frame", fRot(hx, hy, 2880, 0), rect(-288, -288, 288, 288, 4), 20, HVAC_WHITE);
  p.prism(`hvacC_${k}`, "HVAC cavity", fRot(hx, hy, 2878, 0), rect(-240, -240, 240, 240, 2), 16, HVAC_DARK);
  for (const [j, s] of [[0, 210], [1, 140], [2, 72]] as const) {
    p.prism(`hvacL_${k}_${j}`, "HVAC louver", fRot(hx, hy, 2874 - j * 3, 0), rect(-s, -s, s, s, 2), 7, HVAC_WHITE, {
      holes: [rect(-(s - 20), -(s - 20), s - 20, s - 20, 1)],
    });
  }
}
// Glowing LED panel diffusers aligned with light-1..light-10 + warm glowing inner bulbs inside pendant-1..4
for (const [k, [lx, ly]] of [
  [0, [-5928, -3615]], [1, [-2928, -3615]], [2, [72, -3615]], [3, [3072, -3615]],
  [4, [-5928, -1515]], [5, [-2928, -1515]], [6, [72, -1515]], [7, [3072, -1515]],
  [8, [-5928, 3585]],  [9, [-4128, 3585]],
] as const) {
  p.prism(`ledLens_${k}`, "LED panel glowing diffuser", fRot(lx, ly, 2862, 0), rect(-275, -275, 275, 275, 6), 14, LED_GLOW);
}
for (const [k, px] of [[0, -4800], [1, -1600], [2, 1600], [3, 4800]] as const) {
  p.turned(`pbulb_${k}`, "Pendant lamp warm diffuser", [px, 2401.5, 1985], [0, 0, 1], [[0, 0], [58, 0], [58, 22], [32, 48], [0, 52]], PENDANT_BULB);
}
// Ceiling fire sprinklers & white enterprise Wi-Fi access point
for (const [k, [sx, sy]] of [[0, [-3600, -1200]], [1, [0, -1200]], [2, [3600, -1200]], [3, [-1800, 3600]], [4, [1800, 3600]]] as const) {
  p.turned(`sprk_${k}`, "Fire sprinkler head", [sx, sy, 2858], [0, 0, 1], [[0, 0], [16, 0], [16, 8], [7, 12], [7, 38], [32, 40], [32, 42], [0, 42]], BASE_ALU);
}
p.turned("wifi_ap", "Ceiling Wi-Fi access point", [-1200, -200, 2865], [0, 0, 1], [[0, 0], [92, 0, 14], [105, 22], [105, 35], [0, 35]], HVAC_WHITE);

// ── 3. LIVED-IN 2020s HOT-DESK CLUTTER (BREAKING UP "TOO PERFECT" WHITE STANDING DESKS!) ─────────────────────
const Z = 742; // sit-stand desk top height
// Desks: A1/A2/A3 face +y (worker sits south at y~1150, desk center y~1800); B1/B2/B3 face -y (worker sits north at y~3650, desk center y~3000)
const DESKS_2020: { id: string; x: number; y: number; dir: 1 | -1; seed: number }[] = [
  { id: "A1", x: -2800, y: 1800, dir: 1, seed: 1 },
  { id: "B1", x: -2800, y: 3000, dir: -1, seed: 2 },
  { id: "A2", x:   200, y: 1800, dir: 1, seed: 3 },
  { id: "B2", x:   200, y: 3000, dir: -1, seed: 4 },
  { id: "A3", x:  3200, y: 1800, dir: 1, seed: 5 },
  { id: "B3", x:  3200, y: 3000, dir: -1, seed: 6 },
];
const BOTTLES = [BOTTLE_SAGE, BOTTLE_NAVY, BOTTLE_TERRA];

for (const d of DESKS_2020) {
  const { id, x, y, dir, seed } = d;
  const frontY = y - dir * 165; // side closer to seated worker
  const backY = y + dir * 210;  // side closer to desk spine
  const skew = ((seed * 7) % 5 - 2) * 1.6;

  // Extended felt desk mat (alternating charcoal & warm greige)
  p.prism(`mat_${id}`, "Felt desk mat", fRot(x - dir * 80, frontY + dir * 20, Z, skew), rect(-390, -165, 390, 165, 14), 3.5, seed % 2 ? FELT_CHAR : FELT_WARM);

  // Mechanical keyboard + wireless mouse slightly off-center on desk mat
  p.prism(`kb_${id}`, "Mechanical keyboard", fRot(x - dir * 110, frontY - dir * 15, Z + 3.5, skew + 2.5), rect(-168, -64, 168, 64, 6), 18, seed % 2 ? KEYBOARD_BLK : KEYBOARD_SLV);
  p.prism(`kbc_${id}`, "Keycaps", fRot(x - dir * 110, frontY - dir * 15, Z + 21, skew + 2.5), rect(-154, -52, 154, 52, 3), 5, seed % 2 ? KEYCAP_WHT : KEYBOARD_BLK);
  p.prism(`mse_${id}`, "Wireless mouse", fRot(x + dir * 135, frontY - dir * 25, Z + 3.5, skew - 8), rect(-32, -52, 32, 52, 22), 26, KEYBOARD_BLK);

  // Ceramic coffee mug or insulated stainless Hydro-Flask bottle (varied per desk!)
  if (seed % 2 === 1) {
    const mx = x + dir * 320, my = frontY + dir * 110;
    p.turned(`mug_${id}`, "Ceramic coffee mug", [mx, my, Z], [0, 0, 1], [[0, 0], [38, 0, 5], [40, 94], [34, 94], [32, 10], [0, 10]], seed === 5 ? MUG_SLATE : MUG_CERAMIC);
    p.turned(`cof_${id}`, "Coffee", [mx, my, Z + 72], [0, 0, 1], [[0, 0], [32, 0], [32, 4], [0, 4]], COFFEE);
  }
  if (seed !== 2) {
    const bx = x - dir * 485, by = backY - dir * 60;
    p.turned(`bot_${id}`, "Insulated water bottle", [bx, by, Z], [0, 0, 1], [[0, 0], [38, 0, 8], [38, 195, 16], [24, 225], [24, 248], [0, 248]], BOTTLES[seed % 3]!);
    p.turned(`bcap_${id}`, "Bottle cap", [bx, by, Z + 245], [0, 0, 1], [[0, 0], [26, 0], [26, 20], [0, 20]], HEADPHONE_BLK);
  }

  // Open notebook, pen & colorful sticky notes scattered organically on desk
  const nx = x + dir * 410, ny = frontY - dir * 15;
  p.prism(`nb_${id}`, "Hardcover notebook", fRot(nx, ny, Z, (seed * 11) % 34 - 16), rect(-85, -112, 85, 112, 4), 16, seed % 2 ? NOTE_BLK : NOTE_TAN);
  p.prism(`nbp_${id}`, "Open notebook pages", fRot(nx, ny, Z + 16, (seed * 11) % 34 - 16), rect(-78, -104, 78, 104, 1), 3, PAPER);
  p.rod(`pen_${id}`, "Ballpoint pen", [nx - 42, ny - 55, Z + 21], [nx + 58, ny + 48, Z + 21], 4.5, HEADPHONE_BLK);
  p.prism(`st1_${id}`, "Yellow sticky note", fRot(x - dir * 320, frontY - dir * 115, Z + 3.5, 14 - seed * 5), rect(-38, -38, 38, 38, 1), 2, STICKY_YEL);
  if (seed % 2 === 0) {
    p.prism(`st2_${id}`, "Mint sticky note", fRot(x - dir * 235, frontY - dir * 130, Z + 3.5, -18 + seed * 4), rect(-38, -38, 38, 38, 1), 2, seed === 4 ? STICKY_CORAL : STICKY_MINT);
  }

  // Smartphone resting on desk mat
  p.prism(`phn_${id}`, "Smartphone", fRot(x + dir * 235, frontY - dir * 65, Z + 3.5, 18 - seed * 7), rect(-36, -74, 36, 74, 10), 8, PHONE_GLASS);


  // Small potted desk succulent in white ceramic pot (desks A1, B1, A3)
  if ([1, 2, 5].includes(seed)) {
    const px = x + dir * 540, py = backY - dir * 75;
    p.turned(`spot_${id}`, "Ceramic desk planter", [px, py, Z], [0, 0, 1], [[0, 0], [42, 0, 6], [48, 86], [42, 86], [38, 10], [0, 10]], POT_WHT);
    p.turned(`succ_${id}`, "Desk succulent", [px, py, Z + 80], [0, 0, 1], [[0, 0], [44, 16], [54, 48], [26, 74], [0, 82]], SUCCULENT);
  }

  // Under-desk cable tray
  p.prism(`ctray_${id}`, "Under-desk cable tray", fRot(x, backY - dir * 35, Z - 115, 0), rect(-420, -58, 420, 58, 6), 72, BASE_ALU);

}

// ── 4. WALL GLASS WHITEBOARD, MINIMALIST FRAMED PRINTS & COFFEE CREDENZA CONSOLE (VISIBLE IN OPPOSITE VIEW!) ─
// Large frameless frosted-glass whiteboard on the left wall (x = -7965, y = 2150, z = 1120..2160) with sprint stickies
p.prism("wb_glass", "Glass dry-erase whiteboard", upright([-7975, 2150, 1120], [1, 0, 0]), rect(-950, 0, 950, 1040, 10), 14, WHITEBOARD);
p.prism("wb_tray", "Whiteboard marker tray", upright([-7962, 2150, 1105], [1, 0, 0]), rect(-420, 0, 420, 24, 3), 58, ALU_TRIM);
for (const [k, [sy, sz, col]] of [
  [0, [1520, 1860, STICKY_YEL]], [1, [1640, 1850, STICKY_YEL]], [2, [1760, 1865, STICKY_MINT]],
  [3, [1530, 1730, STICKY_CORAL]], [4, [1655, 1720, STICKY_YEL]], [5, [2120, 1840, STICKY_MINT]],
  [6, [2240, 1855, STICKY_CORAL]], [7, [2360, 1835, STICKY_YEL]], [8, [2130, 1710, STICKY_MINT]],
] as const) {
  p.prism(`wbst_${k}`, "Sprint board sticky note", upright([-7958, sy, sz], [1, 0, 0]), rect(-44, 0, 44, 88, 2), 3, col);
}

// Minimalist framed prints on front wall flanking the felt panels
for (const [k, px] of [[0, -5650], [1, 250]] as const) {
  p.prism(`artF_${k}`, "Framed architectural print", upright([px, -5495, 1140], [0, 1, 0]), rect(-360, 0, 360, 960, 6), 28, ART_FRAME);
  p.prism(`artM_${k}`, "Print matte board", upright([px, -5468, 1185], [0, 1, 0]), rect(-320, 0, 320, 870, 2), 6, PAPER);
  p.prism(`artG_${k}`, "Print geometric art", upright([px, -5461, 1340], [0, 1, 0]), rect(-210, 0, 210, 560, 4), 3, k === 0 ? BOTTLE_SAGE : BOTTLE_NAVY);
}

// The coffee cabinet against the front wall: the Library's modern wooden cabinet, mugs left on it.
const extra: JSX.Element[] = [
  <externalPart id="credenza" name="Coffee cabinet" fileName="cloud://home/user-commandagi/assets/polyhaven/models/modern_wooden_cabinet/1k/modern_wooden_cabinet_1k.gltf" importer="gltf" placement={{ position: [-560, -5200, 0], quaternion: [-0.0061706, 0.7070799, 0.7070799, -0.0061706], scale: 0.8 }} operation="new" />,
];
for (const [m, [mx, my]] of [[0, [-1180, -5080]], [1, [-1040, -5150]], [2, [-520, -5060]], [3, [-120, -5190]], [4, [210, -5090]]] as const) {
  p.turned(`cmug_${m}`, "Mug left on the cabinet", [mx, my, 544], [0, 0, 1], [[0, 0], [38, 0, 4], [40, 92], [34, 92], [32, 10], [0, 10]], m % 2 ? MUG_CERAMIC : MUG_SLATE);
}

// ── 5. THE FLOOR, THE FELT, THE SHADES AND THE WALLS AS THEY ARE AFTER A FEW YEARS ─────────────────────────────
const hash = (n: number) => Math.abs(Math.sin(n * 91.345 + 7.13) * 15731.743) % 1;
const blob = (cx: number, cy: number, r0: number, r1: number, k: number, seed: number, sx = 1, sy = 1): [number, number][] => {
  const out: [number, number][] = [];
  for (let i = 0; i < k; i++) { const a = (i / k) * Math.PI * 2, rr = r0 + (r1 - r0) * hash(seed * 7.1 + i * 3.3); out.push([cx + Math.cos(a) * rr * sx, cy + Math.sin(a) * rr * sy]); }
  return out;
};
// Polished concrete (the lit interior draws its saw-cut joints): the sealer gone duller where people walk and chairs roll.
const SEALER_DULL = mat("#9d9890", 0.75, { opacity: 0.16 });
const SEALER_DARK = mat("#6c6862", 0.4, { opacity: 0.12 });
const CASTER_SCUFF = mat("#3a3835", 0.6, { opacity: 0.14 });
[[-6400, -200, 900], [-3400, -260, 1100], [-200, -180, 1000], [2900, -230, 950], [5400, -300, 800], [-1300, 1500, 600], [1700, 1550, 650], [4500, 1450, 600], [-4100, 1900, 700]].forEach(([x, y, r], i) => {
  p.prism(`dull_${i}`, "Sealer worn dull", fRot(x, y, 0.6, hash(i) * 120), blob(0, 0, r * 0.6, r, 11, i + 3, 1.5, 0.8), 0.15, SEALER_DULL);
});
[[-6900, -4200, 1400], [2200, -4300, 1200], [6300, 2000, 1500], [-1800, 4500, 1100], [-7200, 1200, 900]].forEach(([x, y, r], i) => {
  p.prism(`dark_${i}`, "Sealer laid darker", fRot(x, y, 0.55, hash(i + 20) * 120), blob(0, 0, r * 0.7, r, 12, i + 30, 1.2, 0.9), 0.1, SEALER_DARK);
});
// Under each desk where a chair rolls: arcs of caster marks.
for (const d of DESKS_2020) {
  const cy = d.y - d.dir * 640;
  p.prism(`scuff_${d.id}`, "Caster marks", fRot(d.x + (hash(d.seed) - 0.5) * 200, cy, 0.7, hash(d.seed + 4) * 60), blob(0, 0, 380, 520, 13, d.seed + 50, 1.3, 0.8), 0.1, CASTER_SCUFF, { holes: [blob(0, 0, 180, 260, 9, d.seed + 60, 1.2, 0.8)] });
}
// Felt acoustic panels: pressed PET felt, 45 mm thick on 18 mm stand-offs, hung as a loose cluster, not a row.
const FELT = (color: string): Body => ({ material: { preset: "custom", color, metalness: 0, roughness: 0.96, maps: relief("poly_wool_herringbone", [420, 420]) } });
const FELTS = [FELT("#5f7468"), FELT("#3a3f45"), FELT("#a8694a"), FELT("#cfc6b6"), FELT("#7c8a8f")];
for (const [k, [u, z, w, h, c]] of [
  [0, [-3500, 1180, 1180, 590, 0]], [1, [-2240, 1060, 590, 1180, 1]], [2, [-3110, 1830, 590, 590, 2]], [3, [-1520, 1450, 590, 590, 3]], [4, [-2520, 2300, 1180, 290, 4]], [5, [-560, 1180, 590, 885, 0]],
] as const) {
  p.prism(`feltL_${k}`, "Felt acoustic panel", upright([-7982 + 18, u, z], [1, 0, 0]), rect(-w / 2, 0, w / 2, h, 12), 45, FELTS[c]!);
}
for (const [k, [u, z, w, h, c]] of [
  [0, [-4300, 1240, 1180, 590, 1]], [1, [-3040, 1240, 590, 1180, 0]], [2, [-4010, 1890, 590, 590, 3]], [3, [-2300, 1640, 590, 590, 2]],
  [4, [2160, 1100, 590, 1180, 4]], [5, [2920, 1420, 1180, 590, 0]], [6, [3650, 1100, 290, 590, 2]], [7, [2560, 2340, 885, 290, 3]],
] as const) {
  p.prism(`feltF_${k}`, "Felt acoustic panel", upright([u, -5482 + 18, z], [0, 1, 0]), rect(-w / 2, 0, w / 2, h, 12), 45, FELTS[c]!);
}
// Roller shades in the windows, each left at its own height: a light screen fabric, its bottom bar, its cord.
const SHADE = { material: { preset: "custom", color: "#d9d6cf", metalness: 0, roughness: 0.92, opacity: 0.88, maps: relief("poly_wool_herringbone", [300, 300]) } };
const SHADE_BAR = mat("#8e9296", 0.35, { metalness: 0.7 });
for (const [k, [x, drop]] of [[0, [-6000, 980]], [1, [-2000, 640]], [2, [2000, 1180]], [3, [6000, 820]]] as const) {
  p.prism(`shadeB_${k}`, "Roller shade", upright([x, 5440, 2330 - drop], [0, -1, 0]), rect(-1270, 0, 1270, drop), 1.5, SHADE);
  p.rod(`shadeBarB_${k}`, "Shade bottom bar", [x - 1270, 5438, 2330 - drop], [x + 1270, 5438, 2330 - drop], 9, SHADE_BAR);
  p.prism(`shadeHB_${k}`, "Shade roller cassette", upright([x, 5450, 2330], [0, -1, 0]), rect(-1290, 0, 1290, 70, 12), 70, SHADE_BAR);
  p.rod(`shadeCB_${k}`, "Shade chain", [x + 1240, 5432, 2330], [x + 1240, 5432, 1400 - k * 60], 2.5, SHADE_BAR);
}
for (const [k, [y, drop]] of [[0, [-3667, 1240]], [1, [0, 900]], [2, [3667, 1060]]] as const) {
  p.prism(`shadeR_${k}`, "Roller shade", upright([7940, y, 2330 - drop], [-1, 0, 0]), rect(-1270, 0, 1270, drop), 1.5, SHADE);
  p.rod(`shadeBarR_${k}`, "Shade bottom bar", [7938, y - 1270, 2330 - drop], [7938, y + 1270, 2330 - drop], 9, SHADE_BAR);
  p.prism(`shadeHR_${k}`, "Shade roller cassette", upright([7950, y, 2330], [-1, 0, 0]), rect(-1290, 0, 1290, 70, 12), 70, SHADE_BAR);
}
// Painted plasterboard after a few years: chair-back rubs, a patched hole, outlets with their plates.
const RUB = mat("#9c968c", 0.7, { opacity: 0.16 });
const PATCH = mat("#f7f4ee", 0.85, { opacity: 0.5 });
const PLATE = mat("#f1f0ec", 0.4);
for (const [k, [u, z, w]] of [[0, [-4600, 780, 320]], [1, [-1100, 830, 220]], [2, [3300, 760, 280]], [3, [600, 900, 160]]] as const) {
  p.prism(`rubF_${k}`, "Chair-back rub on the wall", upright([u, -5499.4, z], [0, 1, 0]), blob(0, 0, w * 0.3, w * 0.5, 10, k + 9, 1.7, 0.4), 0.2, RUB);
}
p.prism("patchF_0", "Patched hole, painted over", upright([1240, -5499.3, 1630], [0, 1, 0]), blob(0, 0, 60, 90, 9, 77, 1.4, 1), 0.2, PATCH);
for (const [k, u] of [[0, -6200], [1, -2900], [2, 400], [3, 4100]] as const) {
  p.prism(`outletF_${k}`, "Outlet plate", upright([u, -5500, 300], [0, 1, 0]), rect(-35, 0, 35, 115, 4), 6, PLATE);
}

export default () => (
  <part name="2020s office architectural details and lived-in clutter">
    {p.els}
    {extra}
    <slot name="description" value="Woven area rugs, floor power boxes, charcoal baseboards, 3D acoustic ceiling grid with warm oak baffles, HVAC diffusers, glowing LED/pendant diffusers, glass sprint whiteboard, coffee credenza, and lived-in 2020s workstation clutter." />
  </part>
);
