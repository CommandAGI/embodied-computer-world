// fab-cell-room: pure B-rep architectural enclosure, wet-bench casework, 1.8 m fume hood, overhead LED troffers,
// HVAC ducting, cable tray, and lived-in shop props for the 9.0 × 6.6 × 3.0 m fabrication & wet-bench laboratory.
// Kept as a pure <part> (zero nested <externalPart>s, zero heavy boolean cuts) so every body tessellates in ~1–2 s
// in the browser's 3D kernel when fab-cell.3d.tsx opens in the workbench world view.
import { Parts, rect, relief } from "../../factories/library/building/lib/parts.tsx";
import type { Body } from "../../factories/library/building/lib/parts.tsx";
import { M } from "../../factories/kit/materials.tsx";

export const ROOM = { x: [-4500, 4500] as [number, number], y: [-3600, 3000] as [number, number], height: 3000 };
const [X0, X1] = ROOM.x, [Y0, Y1] = ROOM.y, H = ROOM.height;

const p = new Parts();

// ── architectural & lab materials (real PBR + Polyhaven relief maps) ──────────────────────────────────────────
// A worn two-part epoxy floor with a colour-flake broadcast (./maps/epoxy-floor-color.svg, synthetic), its relief and
// roughness Poly Haven's concrete under it.
const FLOOR: Body = { material: { preset: "custom", metalness: 0, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.4, maps: { ...relief("smooth_concrete_floor", [2000, 2000]), color: "cloud://home/user-commandagi/global/simulations/fab-cell/maps/epoxy-floor-color.svg" } }, engineering: { material: "CONCRETE-DENSE" } };
const FLOOR_SEAM: Body = { material: { preset: "custom", color: "#989c9a", metalness: 0, roughness: 0.5 } };
const COVE: Body = { material: { preset: "custom", color: "#767b7e", metalness: 0, roughness: 0.55 } };
const DADO: Body = { material: { preset: "custom", color: "#d4d6d2", metalness: 0, roughness: 0.72, maps: relief("painted_plaster_wall", [2000, 2000]) } };
const WALL: Body = { material: { preset: "custom", color: "#ecebe6", metalness: 0, roughness: 0.80, maps: relief("painted_plaster_wall", [2400, 2400]) } };
const ACCENT_BAND: Body = { material: { preset: "custom", color: "#2d5a7b", metalness: 0.08, roughness: 0.45 } };
const CEILING: Body = { material: { preset: "custom", color: "#f2f1ec", metalness: 0, roughness: 0.85, maps: relief("ceiling_interior", [1200, 1200]) } };
const GRID_WHITE: Body = { material: { preset: "custom", color: "#e4e5e2", metalness: 0.15, roughness: 0.45 } };
const LED_LENS: Body = { material: { preset: "custom", color: "#ffffff", roughness: 0.25, emissive: "#fffdf7", emissiveIntensity: 18 } };
const HOOD_LENS: Body = { material: { preset: "custom", color: "#ffffff", roughness: 0.25, emissive: "#f4f8ff", emissiveIntensity: 8 } };
const GLASS: Body = { material: { preset: "custom", color: "#c8dce8", metalness: 0.05, roughness: 0.08, opacity: 0.32, clearcoat: 1, clearcoatRoughness: 0.06 } };
const WINDOW_LIGHT: Body = { material: { preset: "custom", color: "#eef6ff", roughness: 0.2, emissive: "#dcebff", emissiveIntensity: 2.2 } };
const MULLION: Body = { material: M.anthracite!.look };
const GALV: Body = { material: M.zinc!.look };
const STAINLESS: Body = { material: M.stainless!.look };
const CHROME: Body = { material: M.chrome!.look };
const EPOXY_TOP: Body = { material: { preset: "custom", color: "#222528", metalness: 0.04, roughness: 0.52, clearcoat: 0.15, clearcoatRoughness: 0.45, maps: relief("smooth_concrete_floor", [1500, 1500]) } };
const CASE_WHITE: Body = { material: { preset: "custom", color: "#eceee9", metalness: 0.12, roughness: 0.40, clearcoat: 0.25, clearcoatRoughness: 0.32 } };
const CASE_GREY: Body = { material: { preset: "custom", color: "#c7cbc8", metalness: 0.14, roughness: 0.44 } };
const PLINTH: Body = { material: { preset: "custom", color: "#1f2225", metalness: 0.05, roughness: 0.65 } };
const FLAMMABLE_YELLOW: Body = { material: { preset: "custom", color: "#e6b000", metalness: 0.15, roughness: 0.38, clearcoat: 0.3 } };
const CORROSIVE_BLUE: Body = { material: { preset: "custom", color: "#24578a", metalness: 0.15, roughness: 0.40, clearcoat: 0.25 } };
const RED_CHEST: Body = { material: M.red!.look };
const RUBBER_MAT: Body = { material: M.rubberMat!.look };
const GRAPHITE: Body = { material: M.graphite!.look };
const AMBER_GLASS: Body = { material: { preset: "custom", color: "#8a4b14", metalness: 0.05, roughness: 0.12, clearcoat: 1, opacity: 0.85 } };
const CLEAR_BOTTLE: Body = { material: { preset: "custom", color: "#d4e6f2", metalness: 0.02, roughness: 0.10, clearcoat: 1, opacity: 0.72 } };
const CAP_BLUE: Body = { material: { preset: "custom", color: "#1d63b8", metalness: 0, roughness: 0.38 } };
const CAP_RED: Body = { material: { preset: "custom", color: "#c22b22", metalness: 0, roughness: 0.38 } };
const CABLE_BLACK: Body = { material: M.blackCable!.look };
const CABLE_BLUE: Body = { material: { preset: "custom", color: "#2960a6", metalness: 0, roughness: 0.55 } };
const BIN_BLUE: Body = { material: { preset: "custom", color: "#1e5aa8", metalness: 0, roughness: 0.42 } };

// ── 1. Epoxy/sheet-vinyl lab floor with welded 2 m sheet seams, flash cove baseboards & anti-fatigue mats ─────
p.prism("floorSlab", "Epoxy laboratory floor", { o: [0, 0, -100], n: [0, 0, 1], x: [1, 0, 0] }, rect(X0, Y0, X1, Y1), 100, FLOOR);
for (let x = X0 + 2000; x < X1; x += 2000)
  p.prism(`seam_${x}`, "Floor sheet weld seam", { o: [0, 0, 0.2], n: [0, 0, 1], x: [1, 0, 0] }, rect(x - 3, Y0, x + 3, Y1), 0.6, FLOOR_SEAM);

// Anti-fatigue ESD rubber operator mats along the front of the fabrication benches
p.prism("matWest", "Operator anti-fatigue mat west", { o: [-1850, -920, 0], n: [0, 0, 1], x: [1, 0, 0] }, rect(-820, -280, 820, 280, 18), 3, RUBBER_MAT);
p.prism("matMid", "Operator anti-fatigue mat mid", { o: [0, -920, 0], n: [0, 0, 1], x: [1, 0, 0] }, rect(-820, -280, 820, 280, 18), 3, RUBBER_MAT);
p.prism("matEast", "Operator anti-fatigue mat east", { o: [1850, -920, 0], n: [0, 0, 1], x: [1, 0, 0] }, rect(-760, -280, 760, 280, 18), 3, RUBBER_MAT);

// 100 mm architectural flash cove baseboards
p.prism("coveN", "North flash cove baseboard", { o: [0, Y1 - 14, 0], n: [0, 0, 1], x: [1, 0, 0] }, rect(X0, 0, X1, 14), 105, COVE);
p.prism("coveW", "West flash cove baseboard", { o: [X0, 0, 0], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, Y0, 14, Y1), 105, COVE);
p.prism("coveE", "East flash cove baseboard", { o: [X1 - 14, 0, 0], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, Y0, 14, Y1), 105, COVE);

// ── 2. Paneled gypsum lab walls (North, West, East) with architectural dado, accent trim & clerestory glazing ─
// North wall (y = Y1 = 3000) with clerestory lab window band (z = 2250..2780)
p.prism("wallNDado", "North wall lower dado", { o: [0, Y1, 0], n: [0, -1, 0], x: [1, 0, 0] }, rect(X0, 0, X1, 1100), 140, DADO);
p.prism("wallNBand", "North wall lab accent trim", { o: [0, Y1 - 140, 0], n: [0, -1, 0], x: [1, 0, 0] }, rect(X0, 1100, X1, 1155), 8, ACCENT_BAND);
p.prism("wallNMid", "North wall upper plaster", { o: [0, Y1, 0], n: [0, -1, 0], x: [1, 0, 0] }, rect(X0, 1100, X1, 2240), 125, WALL);
p.prism("wallNHeader", "North wall ceiling fascia", { o: [0, Y1, 0], n: [0, -1, 0], x: [1, 0, 0] }, rect(X0, 2790, X1, H), 125, WALL);
p.prism("wallNWinBack", "North clerestory daylight pane", { o: [0, Y1 - 10, 0], n: [0, -1, 0], x: [1, 0, 0] }, rect(X0 + 200, 2260, X1 - 200, 2770), 16, WINDOW_LIGHT);
p.prism("wallNGlass", "North clerestory glazing", { o: [0, Y1 - 65, 0], n: [0, -1, 0], x: [1, 0, 0] }, rect(X0 + 200, 2260, X1 - 200, 2770), 14, GLASS);
p.prism("wallNSill", "North window sill", { o: [0, Y1 - 135, 2230], n: [0, 0, 1], x: [1, 0, 0] }, rect(X0 + 180, 0, X1 - 180, 135), 28, MULLION);
p.prism("wallNHead", "North window head", { o: [0, Y1 - 135, 2770], n: [0, 0, 1], x: [1, 0, 0] }, rect(X0 + 180, 0, X1 - 180, 135), 28, MULLION);
for (const mx of [-4300, -2800, -1300, 200, 1700, 3200, 4300])
  p.prism(`nMullion_${mx}`, "North window mullion", { o: [mx, Y1 - 125, 2240], n: [0, 0, 1], x: [1, 0, 0] }, rect(-26, 0, 26, 125), 550, MULLION);

// West wall (x = X0 = -4500) with acoustic panel trim
p.prism("wallWDado", "West wall dado", { o: [X0, 0, 0], n: [1, 0, 0], x: [0, 1, 0] }, rect(Y0, 0, Y1, 1100), 140, DADO);
p.prism("wallWBand", "West wall accent trim", { o: [X0 + 140, 0, 0], n: [1, 0, 0], x: [0, 1, 0] }, rect(Y0, 1100, Y1, 1155), 8, ACCENT_BAND);
p.prism("wallWUpper", "West wall plaster", { o: [X0, 0, 0], n: [1, 0, 0], x: [0, 1, 0] }, rect(Y0, 1100, Y1, H), 125, WALL);

// East wall (x = X1 = 4500) with interior observation window into corridor
p.prism("wallEDado", "East wall dado", { o: [X1, 0, 0], n: [-1, 0, 0], x: [0, -1, 0] }, rect(-Y1, 0, -Y0, 1100), 140, DADO);
p.prism("wallEBand", "East wall accent trim", { o: [X1 - 140, 0, 0], n: [-1, 0, 0], x: [0, -1, 0] }, rect(-Y1, 1100, -Y0, 1155), 8, ACCENT_BAND);
p.prism("wallEUpper", "East wall plaster", { o: [X1, 0, 0], n: [-1, 0, 0], x: [0, -1, 0] }, rect(-Y1, 1100, -Y0, H), 125, WALL);
// Interior glass partition window framed on east wall
p.prism("eastWinFrameB", "East window bottom frame", { o: [X1 - 165, -200, 1160], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, -1200, 40, 1200), 42, MULLION);
p.prism("eastWinFrameT", "East window top frame", { o: [X1 - 165, -200, 2320], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, -1200, 40, 1200), 42, MULLION);
for (const my of [-1400, -600, 200, 1000])
  p.prism(`eMullion_${my}`, "East window mullion", { o: [X1 - 165, my, 1160], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, -22, 40, 22), 1200, MULLION);
p.prism("eastWinBack", "East corridor window daylight", { o: [X1 - 135, -200, 1200], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, -1180, 10, 1180), 1120, WINDOW_LIGHT);
p.prism("eastWinGlass", "East corridor window glass", { o: [X1 - 150, -200, 1200], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, -1180, 12, 1180), 1120, GLASS);

// ── 3. Drop ceiling, T24 grid, 12 glowing overhead LED troffer fixtures, cable ladder & spiral HVAC duct ──────
p.prism("ceilingDeck", "Acoustic lab ceiling", { o: [0, 0, H], n: [0, 0, 1], x: [1, 0, 0] }, rect(X0, Y0, X1, Y1), 40, CEILING);
for (let x = X0 + 1200; x < X1; x += 1200)
  p.prism(`tgridX_${x}`, "Ceiling T-grid X", { o: [x, 0, H - 18], n: [0, 0, 1], x: [1, 0, 0] }, rect(-14, Y0, 14, Y1), 18, GRID_WHITE);
for (let y = Y0 + 1200; y < Y1; y += 1200)
  p.prism(`tgridY_${y}`, "Ceiling T-grid Y", { o: [0, y, H - 18], n: [0, 0, 1], x: [1, 0, 0] }, rect(X0, -14, X1, 14), 18, GRID_WHITE);

// 12 recessed LED troffer fixtures (1200 × 600 mm glowing diffusers — picked up by SceneView glowLamps!)
const lightCoords: [number, number][] = [];
for (const lx of [-3000, -1000, 1000, 3000])
  for (const ly of [-1800, -100, 1600])
    lightCoords.push([lx, ly]);
lightCoords.forEach(([lx, ly], i) => {
  p.prism(`ledFrame_${i}`, "LED troffer frame", { o: [lx, ly, H - 30], n: [0, 0, 1], x: [1, 0, 0] }, rect(-615, -315, 615, 315, 6), 30, GRID_WHITE);
  p.prism(`ledLens_${i}`, "LED troffer diffuser", { o: [lx, ly, H - 34], n: [0, 0, 1], x: [1, 0, 0] }, rect(-580, -280, 580, 280, 4), 14, LED_LENS);
});

// Overhead galvanized cable ladder & bundled power/data drops over the fabrication island
p.prism("cableRailN", "Overhead cable tray rail N", { o: [0, 140, 2580], n: [0, 0, 1], x: [1, 0, 0] }, rect(-4100, -10, 4100, 10), 68, GALV);
p.prism("cableRailS", "Overhead cable tray rail S", { o: [0, -140, 2580], n: [0, 0, 1], x: [1, 0, 0] }, rect(-4100, -10, 4100, 10), 68, GALV);
for (let x = -3900; x <= 3900; x += 650)
  p.prism(`cableRung_${x}`, "Cable tray rung", { o: [x, 0, 2582], n: [0, 0, 1], x: [1, 0, 0] }, rect(-14, -140, 14, 140), 14, GALV);
for (const hx of [-3400, -1100, 1100, 3400]) {
  p.rod(`trayRodN_${hx}`, "Cable tray hanger N", [hx, 140, 2648], [hx, 140, H], 5, GALV);
  p.rod(`trayRodS_${hx}`, "Cable tray hanger S", [hx, -140, 2648], [hx, -140, H], 5, GALV);
}
p.rod("powerBus1", "Overhead power bundle", [-4050, -55, 2608], [4050, -55, 2608], 13, CABLE_BLACK);
p.rod("powerBus2", "Overhead power bundle 2", [-4050, -18, 2608], [4050, -18, 2608], 13, CABLE_BLACK);
p.rod("dataBus1", "Overhead ethernet bundle", [-4050, 45, 2605], [4050, 45, 2605], 10, CABLE_BLUE);

// Overhead galvanized spiral HVAC supply duct running along north aisle
p.rod("hvacMain", "Spiral HVAC supply duct", [-4200, 1950, 2720], [4200, 1950, 2720], 175, GALV);
for (const dx of [-3200, -1100, 1100, 3200])
  p.rod(`hvacBand_${dx}`, "HVAC hanger band", [dx, 1950, 2895], [dx, 1950, H], 8, GALV);

// ── 4. North Wall Wet-Bench Casework, 1.8 m Lab Fume Hood, Sink, Glazed Wall Cabinets & Cold Storage ──────────
const NW = Y1 - 140; // inner north wall face = 2860

// Helper: 900 mm SEFA base cabinet against north wall (depth 720 -> front at NW - 720 = 2140)
function labCabinet(id: string, x0: number, w: number, style: "doors" | "drawers" | "flammable" | "corrosive") {
  const bodyMat = style === "flammable" ? FLAMMABLE_YELLOW : style === "corrosive" ? CORROSIVE_BLUE : CASE_WHITE;
  p.prism(`${id}_toe`, "Cabinet toe kick", { o: [x0, NW - 650, 0], n: [0, 0, 1], x: [1, 0, 0] }, rect(10, 0, w - 10, 650), 100, PLINTH);
  p.prism(`${id}_box`, "Cabinet carcass", { o: [x0, NW - 700, 100], n: [0, 0, 1], x: [1, 0, 0] }, rect(4, 0, w - 4, 700, 4), 775, bodyMat);
  if (style === "drawers") {
    for (let k = 0; k < 4; k++) {
      const z0 = 112 + k * 190;
      p.prism(`${id}_drw${k}`, "Drawer front", { o: [x0, NW - 722, z0], n: [0, 0, 1], x: [1, 0, 0] }, rect(14, 0, w - 14, 22, 3), 178, bodyMat);
      p.prism(`${id}_pull${k}`, "Drawer pull", { o: [x0 + w / 2, NW - 744, z0 + 128], n: [0, 0, 1], x: [1, 0, 0] }, rect(-72, 0, 72, 22, 3), 12, STAINLESS);
    }
  } else {
    const mid = w / 2;
    p.prism(`${id}_dL`, "Cabinet door L", { o: [x0, NW - 722, 112], n: [0, 0, 1], x: [1, 0, 0] }, rect(12, 0, mid - 4, 22, 3), 750, bodyMat);
    p.prism(`${id}_dR`, "Cabinet door R", { o: [x0, NW - 722, 112], n: [0, 0, 1], x: [1, 0, 0] }, rect(mid + 4, 0, w - 12, 22, 3), 750, bodyMat);
    p.prism(`${id}_pL`, "Door pull L", { o: [x0 + mid - 42, NW - 744, 650], n: [0, 0, 1], x: [1, 0, 0] }, rect(-6, 0, 6, 22, 2), 120, STAINLESS);
    p.prism(`${id}_pR`, "Door pull R", { o: [x0 + mid + 42, NW - 744, 650], n: [0, 0, 1], x: [1, 0, 0] }, rect(-6, 0, 6, 22, 2), 120, STAINLESS);
  }
}

// Helper: 900 mm overhead glazed wall cabinet (bottom at z = 1480, top at z = 2180)
function wallCab(id: string, x0: number, w = 900) {
  p.prism(`${id}_box`, "Wall cabinet carcass", { o: [x0, NW - 340, 1480], n: [0, 0, 1], x: [1, 0, 0] }, rect(4, 0, w - 4, 340, 4), 700, CASE_WHITE);
  const mid = w / 2;
  for (const [k, ax, bx] of [["L", 16, mid - 6], ["R", mid + 6, w - 16]] as const) {
    p.prism(`${id}_f${k}`, "Wall cabinet door frame", { o: [x0, NW - 362, 1492], n: [0, 0, 1], x: [1, 0, 0] }, rect(ax, 0, bx, 22, 3), 676, CASE_GREY);
    p.prism(`${id}_g${k}`, "Wall cabinet glass", { o: [x0, NW - 368, 1545], n: [0, 0, 1], x: [1, 0, 0] }, rect(ax + 38, 0, bx - 38, 10, 2), 570, GLASS);
  }
}

// West-north bench cabinet (x = -4320 .. -3420)
labCabinet("cabNW", -4320, 900, "drawers");
p.prism("topNW", "Epoxy bench worktop NW", { o: [-4320, NW - 760, 875], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 900, 760, 4), 28, EPOXY_TOP);
p.prism("splashNW", "Epoxy backsplash NW", { o: [-4320, NW - 26, 903], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 900, 26, 2), 100, EPOXY_TOP);
wallCab("wcNW", -4320, 900);

// 1.8 m Lab Fume Hood (x = -3420 .. -1620) on Yellow Flammable + Blue Corrosives cabinets
const hx0 = -3420, hw = 1800;
labCabinet("hoodFlamm", hx0, 900, "flammable");
labCabinet("hoodCorr", hx0 + 900, 900, "corrosive");
p.prism("hoodDeck", "Fume hood epoxy deck", { o: [hx0, NW - 840, 875], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, hw, 840, 4), 32, EPOXY_TOP);
// Fume hood double-wall side posts, back baffle, top header & canopy
p.prism("hoodPostL", "Fume hood side post L", { o: [hx0, NW - 820, 907], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 130, 820, 4), 1490, CASE_WHITE);
p.prism("hoodPostR", "Fume hood side post R", { o: [hx0 + hw - 130, NW - 820, 907], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 130, 820, 4), 1490, CASE_WHITE);
p.prism("hoodBack", "Fume hood rear baffle", { o: [hx0 + 130, NW - 120, 907], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, hw - 260, 120), 1490, CASE_WHITE);
p.prism("hoodHeader", "Fume hood upper fascia", { o: [hx0, NW - 820, 1890], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, hw, 820, 4), 510, CASE_WHITE);
p.prism("hoodAccent", "Fume hood control trim", { o: [hx0 + 130, NW - 826, 2040], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, hw - 260, 10), 75, ACCENT_BAND);
// Glowing interior hood work light
p.prism("hoodLamp", "Fume hood interior LED", { o: [hx0 + 300, NW - 640, 1875], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, hw - 600, 150, 4), 18, HOOD_LENS);
// Vertical glass sash open to 450 mm working height (z = 1357 .. 1890) + stainless airfoil handle
p.prism("hoodSash", "Fume hood glass sash", { o: [hx0 + 132, NW - 800, 1357], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, hw - 264, 14), 535, GLASS);
p.prism("hoodSashBar", "Fume hood sash handle", { o: [hx0 + 132, NW - 814, 1345], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, hw - 264, 34, 4), 24, STAINLESS);
p.prism("hoodAirfoil", "Fume hood airfoil sill", { o: [hx0 + 130, NW - 850, 907], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, hw - 260, 56, 6), 24, STAINLESS);
// Exhaust riser duct from hood top (z = 2400) straight into ceiling (z = 3000)
p.rod("hoodDuct", "Fume hood exhaust duct", [hx0 + hw / 2, NW - 340, 2390], [hx0 + hw / 2, NW - 340, H], 130, GALV);
// Inside fume hood: glassware bottles on deck
p.turned("hoodFlask1", "Reagent flask 1", [hx0 + 540, NW - 460, 907], [0, 0, 1], [[0, 0], [52, 0], [52, 135], [22, 175], [22, 220], [0, 220]], AMBER_GLASS);
p.turned("hoodCap1", "Reagent cap 1", [hx0 + 540, NW - 460, 1127], [0, 0, 1], [[0, 0], [26, 0], [26, 26], [0, 26]], CAP_RED);
p.turned("hoodFlask2", "Reagent bottle 2", [hx0 + 720, NW - 430, 907], [0, 0, 1], [[0, 0], [44, 0], [44, 155], [20, 190], [20, 230], [0, 230]], CLEAR_BOTTLE);
p.turned("hoodCap2", "Reagent cap 2", [hx0 + 720, NW - 430, 1137], [0, 0, 1], [[0, 0], [24, 0], [24, 24], [0, 24]], CAP_BLUE);

// Wet-bench sink unit + epoxy bench run (x = -1620 .. +1680)
labCabinet("cabSink", -1620, 1200, "doors");
p.prism("topSink", "Sink epoxy worktop", { o: [-1620, NW - 760, 875], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 1200, 760, 4), 28, EPOXY_TOP);
p.prism("sinkBasin", "Stainless sink rim", { o: [-1340, NW - 620, 901], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 640, 460, 24), 6, STAINLESS);
p.prism("sinkWell", "Sink bowl interior", { o: [-1315, NW - 595, 905], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 590, 410, 18), 4, GRAPHITE);
p.rod("faucetStem", "Gooseneck lab faucet stem", [-1020, NW - 125, 903], [-1020, NW - 125, 1190], 14, CHROME);
p.rod("faucetArm", "Gooseneck lab faucet spout", [-1020, NW - 125, 1190], [-1020, NW - 295, 1190], 11, CHROME);
p.rod("faucetTip", "Gooseneck lab faucet nozzle", [-1020, NW - 295, 1190], [-1020, NW - 295, 1110], 10, CHROME);

labCabinet("cabN1", -420, 900, "drawers");
labCabinet("cabN2", 480, 900, "doors");
p.prism("topNRun", "North epoxy worktop", { o: [-420, NW - 760, 875], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 1800, 760, 4), 28, EPOXY_TOP);
p.prism("splashNRun", "North epoxy backsplash", { o: [-1620, NW - 26, 903], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 3000, 26, 2), 100, EPOXY_TOP);
wallCab("wcN1", -420, 900);
wallCab("wcN2", 480, 900);

// Reagent bottles & labware on north wet-bench
for (const [k, bx, by, mat, cap] of [
  [0, -180, NW - 260, AMBER_GLASS, CAP_RED],
  [1, -40, NW - 240, CLEAR_BOTTLE, CAP_BLUE],
  [2, 95, NW - 280, AMBER_GLASS, CAP_BLUE],
  [3, 860, NW - 260, CLEAR_BOTTLE, CAP_RED],
  [4, 990, NW - 230, AMBER_GLASS, CAP_BLUE],
] as const) {
  p.turned(`reagent_${k}`, "Lab reagent bottle", [bx, by, 903], [0, 0, 1], [[0, 0], [42, 0], [42, 130], [18, 165], [18, 200], [0, 200]], mat);
  p.turned(`reagentCap_${k}`, "Lab reagent cap", [bx, by, 1103], [0, 0, 1], [[0, 0], [22, 0], [22, 22], [0, 22]], cap);
}

// Upright −80 °C lab freezer & glass-door laboratory refrigerator (north-east wall)
p.prism("freezerBody", "Upright −80 °C lab freezer", { o: [1620, NW - 860, 60], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 860, 860, 10), 1920, CASE_WHITE);
p.prism("freezerDoor", "Freezer insulated door", { o: [1632, NW - 910, 180], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 836, 52, 8), 1680, CASE_GREY);
p.prism("freezerHandle", "Freezer latch handle", { o: [1685, NW - 950, 1050], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 32, 42, 4), 260, STAINLESS);
p.prism("fridgeBody", "Glass-door lab refrigerator", { o: [2640, NW - 780, 60], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 760, 780, 10), 1920, CASE_WHITE);
p.prism("fridgeGlass", "Lab refrigerator glass door", { o: [2720, NW - 802, 280], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 600, 26, 6), 1480, GLASS);
p.prism("fridgeHandle", "Refrigerator door handle", { o: [2675, NW - 835, 980], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, 0, 24, 38, 4), 320, STAINLESS);

// ── 5. West Wall Shop Storage Rack, Parts Totes, Electrical Panel & Rolling Red Machinist Tool Chest ─────────
// Heavy steel storage shelving along west wall (x = X0 + 160 .. X0 + 740, y = -2250 .. -1050)
const rx = X0 + 440, ry = -1650;
for (const [k, sx, sy] of [[0, -260, -560], [1, 260, -560], [2, -260, 560], [3, 260, 560]] as const)
  p.prism(`rackPost_${k}`, "Shelving upright", { o: [rx + sx, ry + sy, 0], n: [0, 0, 1], x: [1, 0, 0] }, rect(-24, -24, 24, 24, 3), 1960, MULLION);
for (const [k, sz] of ([160, 640, 1120, 1600, 1940] as const).entries())
  p.prism(`rackShelf_${k}`, "Shelving deck", { o: [rx, ry, sz], n: [0, 0, 1], x: [1, 0, 0] }, rect(-275, -580, 275, 580, 4), 30, CASE_GREY);
for (const [k, by, bz] of [[0, -340, 670], [1, 0, 670], [2, 340, 670], [3, -240, 1150], [4, 220, 1150]] as const)
  p.prism(`rackBin_${k}`, "Parts storage bin", { o: [rx, ry + by, bz], n: [0, 0, 1], x: [1, 0, 0] }, rect(-200, -145, 200, 145, 8), 210, BIN_BLUE);

// Wall-mounted electrical distribution panel on west wall
p.prism("elecPanel", "Electrical distribution panel", { o: [X0 + 135, 380, 1280], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, -260, 150, 260, 6), 680, CASE_GREY);
p.prism("elecTrim", "Electrical panel bezel", { o: [X0 + 280, 380, 1340], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, -210, 16, 210, 4), 560, MULLION);

// Rolling red machinist tool chest beside the CNC bay (x = -3720, y = -1120)
{
  const cx = -3620, cy = -1120;
  p.prism("toolChestBody", "Rolling red machinist tool chest", { o: [cx, cy, 105], n: [0, 0, 1], x: [1, 0, 0] }, rect(-260, -480, 260, 480, 10), 820, RED_CHEST);
  p.prism("toolChestMat", "Tool chest rubber top mat", { o: [cx, cy, 925], n: [0, 0, 1], x: [1, 0, 0] }, rect(-245, -460, 245, 460, 6), 8, GRAPHITE);
  for (const [k, dz, dh] of [[0, 135, 190], [1, 340, 160], [2, 515, 135], [3, 665, 115], [4, 795, 105]] as const) {
    p.prism(`chestDrw_${k}`, `Tool chest drawer ${k + 1}`, { o: [cx + 258, cy, dz], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, -445, 18, 445, 3), dh, RED_CHEST);
    p.prism(`chestPull_${k}`, `Tool chest pull ${k + 1}`, { o: [cx + 274, cy, dz + dh - 26], n: [0, 0, 1], x: [1, 0, 0] }, rect(0, -420, 16, 420, 2), 14, STAINLESS);
  }
}

export default () => (
  <part name="Fab & wet-lab room, 9.0 × 6.6 m">
    {p.els}
    <slot name="lighting" value={{
      floor: { z: 0, reflect: true },
      bounds: { min: [X0, Y0, 0], max: [X1, Y1, H] },
      probes: [[-2200, -1800, 1650], [0, -1800, 1650], [2200, -1800, 1650], [-800, 1600, 1650]],
      exposure: { meterLux: 850, whiteK: 4300 },
      haze: 0,
      wear: { dust: 0.14, grime: 0.10, stains: 0.08, traffic: [[-2800, -1450, 0, 5600, 950]] },
      luminaires: [
        { id: "lab-fill-w", at: [-2400, -500, 2850], aim: [0.1, 0.05, -0.99], lumens: 16000, cctK: 4200, size: [1200, 600], shadows: true, distribution: { kind: "lambertian" } },
        { id: "lab-fill-c", at: [0, -500, 2850], aim: [0, 0.05, -0.99], lumens: 16000, cctK: 4200, size: [1200, 600], shadows: true, distribution: { kind: "lambertian" } },
        { id: "lab-fill-e", at: [2400, -500, 2850], aim: [-0.1, 0.05, -0.99], lumens: 16000, cctK: 4200, size: [1200, 600], shadows: false, distribution: { kind: "lambertian" } },
        { id: "lab-wet-n", at: [-1000, 1800, 2850], aim: [0, 0, -1], lumens: 14000, cctK: 4200, size: [1200, 600], shadows: false, distribution: { kind: "lambertian" } },
      ],
    }} />
    <slot
      name="description"
      value="An enclosed 9.0 × 6.6 × 3.0 m fabrication and wet-bench laboratory: epoxy floor with welded seams and anti-fatigue mats, painted gypsum walls with clerestory windows, T24 acoustic ceiling with 12 glowing LED troffers, overhead cable tray and spiral HVAC duct, north-wall wet-bench casework with a 1.8 m fume hood, sink, glazed wall cabinets, cold storage, and rolling machinist tool chest."
    />
  </part>
);
