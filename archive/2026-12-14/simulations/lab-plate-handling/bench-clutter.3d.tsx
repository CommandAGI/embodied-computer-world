// Lived-in scientific benchtop clutter for the PF400 plate-handling island (lab-plate-handling.3d.tsx).
// Strictly positioned in the outer corners/perimeters of bench-north (x:-60..690, y:160..710, z:900) and
// bench-south (x:0..750, y:-450..160, z:900), well outside the PF400 arm's reach & plate sweep envelope.
// Millimetres, z up, in lab-plate-handling's frame.
import { Parts, R, rect, upright } from "../../factories/library/building/lib/parts.tsx";
import type { Body, V3 } from "../../factories/library/building/lib/parts.tsx";

const p = new Parts();

const mat = (color: string, roughness = 0.45, extra: Record<string, unknown> = {}): Body => ({
  material: { preset: "custom", color, metalness: 0, roughness, ...extra },
});

const GLASS_CLEAR = mat("#e4f2f7", 0.06, { transmission: 0.85, opacity: 0.32, ior: 1.48, clearcoat: 1 });
const GLASS_AMBER = mat("#8a3e12", 0.08, { transmission: 0.72, opacity: 0.62, ior: 1.5, clearcoat: 0.9 });
const LIQ_BLUE    = mat("#1e88e5", 0.1,  { opacity: 0.78, clearcoat: 0.8 });
const LIQ_PINK    = mat("#d94a7a", 0.1,  { opacity: 0.76, clearcoat: 0.8 });
const LIQ_AMBER   = mat("#d99226", 0.12, { opacity: 0.74, clearcoat: 0.8 });
const LIQ_GREEN   = mat("#2ea66c", 0.12, { opacity: 0.74, clearcoat: 0.8 });
const CAP_BLUE    = mat("#1b5fb8", 0.35);
const CAP_RED     = mat("#c92a2a", 0.35);
const CAP_ORANGE  = mat("#e66a12", 0.35);
const CAP_YELLOW  = mat("#eab308", 0.35);
const CAP_TEAL    = mat("#0d9488", 0.35);
const CAP_VIOLET  = mat("#6d28d9", 0.35);
const BOX_WHITE   = mat("#f0efe9", 0.48);
const BOX_TRANSL  = mat("#e8eef2", 0.25, { opacity: 0.55 });
const TIP_BLUE    = mat("#2575d6", 0.38);
const TIP_YELLOW  = mat("#e8be24", 0.38);
const TIP_CLEAR   = mat("#dce8ee", 0.25, { opacity: 0.75 });
const NITRILE     = mat("#2f88d8", 0.72);
const KIM_GREEN   = mat("#1d7a4c", 0.52);
const KIM_TISSUE  = mat("#f7f6f2", 0.94);
const BIO_RED     = mat("#c82820", 0.42);
const BIO_YELLOW  = mat("#e6b800", 0.44);
const LABEL_PAPER = mat("#f6f3e6", 0.75);
const TAPE_YELLOW = mat("#e8cf58", 0.58);
const TAPE_BLUE   = mat("#3b82c4", 0.55);
const CABLE_BLACK = mat("#1c1e22", 0.55);
const STAIN_RING  = mat("#7a5c3c", 0.65, { opacity: 0.34 });
const CHROME      = mat("#d8dde2", 0.16, { metalness: 0.92 });
const DARK_GREY   = mat("#2c3036", 0.45);
const LIGHT_GREY  = mat("#c4c9ce", 0.42);

const Z0 = 900; // top surface of bench-north and bench-south

/** A 96-tip pipette tip box (125 x 86 x 58 mm) with color wafer, racked tips visible, and translucent lid. */
function tipBox(id: string, x: number, y: number, z: number, yawDeg: number, wafer: Body, tipMat: Body, lidOpen = false) {
  const a = (yawDeg * Math.PI) / 180, cx = Math.cos(a), sx = Math.sin(a);
  const f = (dz: number) => ({ o: [x, y, z + dz] as V3, n: [0, 0, 1] as V3, x: [cx, sx, 0] as V3 });
  const W = 122, D = 84, H = 48;
  // Base shell
  p.prism(`${id}_base`, "Tip box base", f(0), rect(-W / 2, -D / 2, W / 2, D / 2, 5), H, BOX_WHITE);
  // Colored tip wafer plate
  p.prism(`${id}_wafer`, "Tip rack wafer", f(H), rect(-W / 2 + 4, -D / 2 + 4, W / 2 - 4, D / 2 - 4, 3), 5, wafer);
  // Grid of visible pipette tip collars (6 x 4 representative clusters)
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 4; j++) {
      const lx = -44 + i * 17.6, ly = -25 + j * 16.6;
      const wx = x + lx * cx - ly * sx, wy = y + lx * sx + ly * cx;
      p.rod(`${id}_t${i}_${j}`, "Pipette tip", [wx, wy, z + H + 5], [wx, wy, z + H + 15], 3.2, tipMat);
    }
  }
  // Translucent lid (closed or propped open on the back edge)
  if (!lidOpen) {
    p.prism(`${id}_lid`, "Tip box lid", f(H + 5), rect(-W / 2 - 1, -D / 2 - 1, W / 2 + 1, D / 2 + 1, 5), 14, BOX_TRANSL);
  } else {
    // Open lid resting vertically behind the box
    const bx = x - (D / 2 + 5) * (-sx), by = y - (D / 2 + 5) * cx;
    p.prism(`${id}_lid`, "Tip box lid (open)", { o: [bx, by, z + H], n: [-sx, cx, 0], x: [cx, sx, 0] }, rect(-W / 2, 0, W / 2, D, 4), 10, BOX_TRANSL);
  }
  // Taped lab label strip on front face
  p.prism(`${id}_lbl`, "Sample tape label", f(22), rect(-32, -D / 2 - 1.2, 32, -D / 2, 1), 13, TAPE_YELLOW);
}

/** A glass reagent bottle (GL45 Schott Duran style) with liquid meniscus, colored cap, and paper label. */
function reagentBottle(id: string, x: number, y: number, r: number, h: number, glass: Body, liquid: Body, fillFrac: number, cap: Body) {
  const sh = h * 0.72, nh = h * 0.16, nr = r * 0.44;
  p.turned(`${id}_glass`, "Reagent bottle", [x, y, Z0], [0, 0, 1], [
    [0, 0], [r, 0, 4], [r, sh, 8], [nr, sh + nh], [nr, h - 18], [0, h - 18],
  ], glass);
  // Liquid column inside with slight meniscus
  const lh = Math.max(12, sh * fillFrac);
  p.turned(`${id}_liq`, "Reagent liquid", [x, y, Z0 + 3], [0, 0, 1], [
    [0, 0], [r - 3, 0, 2], [r - 3, lh], [0, lh - 1.5],
  ], liquid);
  // Screw cap (GL45 ribbed look)
  p.turned(`${id}_cap`, "GL45 bottle cap", [x, y, Z0 + h - 22], [0, 0, 1], [
    [0, 0], [nr + 5, 0, 2], [nr + 5, 22, 3], [0, 22],
  ], cap);
  // Wrap-around printed label band
  p.turned(`${id}_lbl`, "Reagent label", [x, y, Z0 + sh * 0.25], [0, 0, 1], [
    [r + 0.5, 0], [r + 1.2, 0], [r + 1.2, sh * 0.48], [r + 0.5, sh * 0.48],
  ], LABEL_PAPER);
}

/** An Erlenmeyer flask with colored culture liquid and aluminum foil cap. */
function erlenmeyer(id: string, x: number, y: number, rBase: number, h: number, liquid: Body) {
  const rNeck = rBase * 0.34, hCone = h * 0.68;
  p.turned(`${id}_glass`, "Erlenmeyer flask", [x, y, Z0], [0, 0, 1], [
    [0, 0], [rBase, 0, 6], [rNeck, hCone, 6], [rNeck, h - 4], [rNeck + 3, h], [0, h],
  ], GLASS_CLEAR);
  const f = 0.45, rLiq = rBase + (rNeck - rBase) * f - 3;
  p.turned(`${id}_liq`, "Flask media", [x, y, Z0 + 3], [0, 0, 1], [
    [0, 0], [rBase - 3, 0, 4], [rLiq, hCone * f], [0, hCone * f],
  ], liquid);
  // Foil cap over neck
  p.turned(`${id}_foil`, "Foil cap", [x, y, Z0 + h - 14], [0, 0, 1], [
    [0, 0], [rNeck + 6, 0, 2], [rNeck + 5, 19, 3], [0, 20],
  ], CHROME);
}

/** A micropipette carousel stand with 4 color-coded single-channel pipettes hanging around it. */
function pipetteCarousel(id: string, x: number, y: number) {
  // Weighted circular base + central chrome post + upper 4-slot carousel head
  p.turned(`${id}_base`, "Pipette stand base", [x, y, Z0], [0, 0, 1], [[0, 0], [68, 0, 5], [64, 18, 6], [22, 24], [0, 24]], LIGHT_GREY);
  p.rod(`${id}_post`, "Carousel post", [x, y, Z0 + 20], [x, y, Z0 + 275], 11, CHROME);
  p.turned(`${id}_head`, "Carousel holder", [x, y, Z0 + 248], [0, 0, 1], [[0, 0], [56, 0, 6], [62, 26, 5], [14, 34], [0, 34]], BOX_WHITE);
  const cols: [Body, number][] = [[CAP_BLUE, 20], [CAP_YELLOW, 110], [CAP_ORANGE, 200], [CAP_VIOLET, 290]];
  cols.forEach(([col, deg], k) => {
    const a = (deg * Math.PI) / 180, px = x + Math.cos(a) * 44, py = y + Math.sin(a) * 44;
    // Handle + color plunger + slender tapered shaft hanging down
    p.rod(`${id}_ph${k}`, "Micropipette handle", [px, py, Z0 + 165], [px, py, Z0 + 258], 8.5, BOX_WHITE);
    p.rod(`${id}_pc${k}`, "Pipette plunger", [px, py, Z0 + 258], [px, py, Z0 + 286], 6.5, col);
    p.turned(`${id}_ps${k}`, "Pipette shaft", [px, py, Z0 + 75], [0, 0, 1], [[0, 0], [2.4, 0], [5.8, 90], [0, 90]], LIGHT_GREY);
  });
}

/** A microcentrifuge tube rack with colorful snap-cap 1.5 mL Eppendorf tubes. */
function tubeRack(id: string, x: number, y: number, yawDeg: number, rackMat: Body) {
  const a = (yawDeg * Math.PI) / 180, cx = Math.cos(a), sx = Math.sin(a);
  const f = (dz: number) => ({ o: [x, y, Z0 + dz] as V3, n: [0, 0, 1] as V3, x: [cx, sx, 0] as V3 });
  p.prism(`${id}_bot`, "Tube rack base", f(0), rect(-64, -28, 64, 28, 4), 6, rackMat);
  p.prism(`${id}_top`, "Tube rack deck", f(22), rect(-64, -28, 64, 28, 4), 5, rackMat);
  for (const s of [-56, 56]) p.prism(`${id}_end${s}`, "Rack leg", f(6), rect(s - 4, -26, s + 4, 26, 2), 16, rackMat);
  const tubeCols = [CAP_BLUE, CAP_RED, CAP_YELLOW, CAP_TEAL, CAP_VIOLET, CAP_ORANGE];
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 2; j++) {
      const lx = -45 + i * 18, ly = -12 + j * 24;
      const wx = x + lx * cx - ly * sx, wy = y + lx * sx + ly * cx;
      p.rod(`${id}_tb${i}_${j}`, "Microcentrifuge tube", [wx, wy, Z0 + 10], [wx, wy, Z0 + 44], 4.8, TIP_CLEAR);
      p.rod(`${id}_tc${i}_${j}`, "Tube cap", [wx, wy, Z0 + 44], [wx, wy, Z0 + 48], 5.6, tubeCols[(i + j * 3) % tubeCols.length]!);
    }
  }
}

/** A crumpled blue nitrile glove cluster (organic multi-lobe folded blobs + finger stubs). */
function crumpledGlove(id: string, x: number, y: number, yawDeg: number) {
  const a = (yawDeg * Math.PI) / 180, cx = Math.cos(a), sx = Math.sin(a);
  const pt = (u: number, v: number): [number, number] => [x + u * cx - v * sx, y + u * sx + v * cx];
  const f = (u: number, v: number, dz: number, ang: number) => {
    const [wx, wy] = pt(u, v), r = a + ang;
    return { o: [wx, wy, Z0 + dz] as V3, n: [0, 0, 1] as V3, x: [Math.cos(r), Math.sin(r), 0] as V3 };
  };
  p.prism(`${id}_p1`, "Crumpled nitrile glove palm", f(0, 0, 0, 0.2), [[-34, -18, 10], [28, -24, 10], [38, 12, 12], [-8, 28, 12], [-38, 8, 10]], 14, NITRILE);
  p.prism(`${id}_p2`, "Crumpled glove fold", f(6, -4, 12, -0.45), [[-22, -14, 8], [22, -10, 8], [16, 16, 8], [-18, 12, 8]], 11, NITRILE);
  // Curled fingers sticking out naturally
  for (const [k, [u, v, ang, len]] of [[0, [26, -14, -0.35, 34]], [1, [32, 0, 0.08, 38]], [2, [28, 14, 0.42, 32]], [3, [-24, 18, 2.3, 28]]] as const) {
    const [wx, wy] = pt(u, v), r = a + ang;
    p.rod(`${id}_f${k}`, "Glove finger", [wx, wy, Z0 + 6], [wx + Math.cos(r) * len, wy + Math.sin(r) * len, Z0 + 9 + (k % 2) * 4], 5.5, NITRILE);
  }
}

/** A Kimwipes box + pulled tissue + crumpled tissue ball beside it. */
function kimwipes(id: string, x: number, y: number, yawDeg: number) {
  const a = (yawDeg * Math.PI) / 180, cx = Math.cos(a), sx = Math.sin(a);
  const f = (dz: number) => ({ o: [x, y, Z0 + dz] as V3, n: [0, 0, 1] as V3, x: [cx, sx, 0] as V3 });
  p.prism(`${id}_box`, "Kimwipes dispenser box", f(0), rect(-60, -56, 60, 56, 3), 76, KIM_GREEN);
  p.prism(`${id}_band`, "Kimwipes white band", f(46), rect(-60.6, -56.6, 60.6, 56.6, 3), 24, BOX_WHITE);
  // Tissue tuft sticking up out of top slit
  p.prism(`${id}_tuft1`, "Pulled Kimwipe", f(76), [[-18, -6, 3], [22, -4, 3], [14, 10, 3], [-12, 8, 3]], 26, KIM_TISSUE);
  p.prism(`${id}_tuft2`, "Pulled Kimwipe fold", { o: [x + 4, y + 2, Z0 + 98], n: [0, 0, 1], x: [cx, sx, 0] }, [[-18, -12, 4], [20, -8, 4], [12, 14, 4], [-14, 10, 4]], 8, KIM_TISSUE);
}

/** Benchtop biohazard tip-waste bin (red/yellow tapered bin with open hinged chute lid). */
function biohazardBin(id: string, x: number, y: number, yawDeg: number) {
  const a = (yawDeg * Math.PI) / 180, cx = Math.cos(a), sx = Math.sin(a);
  const f = (dz: number) => ({ o: [x, y, Z0 + dz] as V3, n: [0, 0, 1] as V3, x: [cx, sx, 0] as V3 });
  p.prism(`${id}_body`, "Biohazard benchtop bin", f(0), rect(-58, -50, 58, 50, 10), 148, BIO_RED, { holes: [rect(-50, -42, 50, 42, 7)] });
  p.prism(`${id}_rim`, "Biohazard bin collar", f(146), rect(-62, -54, 62, 54, 10), 18, BIO_YELLOW, { holes: [rect(-44, -36, 44, 36, 6)] });
  // Biohazard warning yellow badge on front face
  p.prism(`${id}_badge`, "Biohazard warning label", f(55), rect(-28, -51.2, 28, -50, 2), 46, BIO_YELLOW);
  // Used blue & yellow pipette tips poking slightly inside the bin
  for (const [k, [u, v, m]] of [[0, [-14, -8, TIP_BLUE]], [1, [10, 6, TIP_YELLOW]], [2, [-4, 14, TIP_BLUE]], [3, [18, -10, TIP_CLEAR]]] as const) {
    p.rod(`${id}_ut${k}`, "Used pipette tip", [x + u, y + v, Z0 + 95], [x + u + 14, y + v - 10, Z0 + 154], 3.2, m);
  }
}

/** A coiled USB/power cable resting on the benchtop. */
function coiledCable(id: string, x: number, y: number, rLoop: number) {
  const N = 16;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
    p.rod(`${id}_c${i}`, "Coiled cable", [x + Math.cos(a0) * rLoop, y + Math.sin(a0) * rLoop, Z0 + 3.5], [x + Math.cos(a1) * rLoop, y + Math.sin(a1) * rLoop, Z0 + 3.5], 3.0, CABLE_BLACK);
    p.rod(`${id}_c2_${i}`, "Coiled cable loop 2", [x + Math.cos(a0) * (rLoop - 8), y + Math.sin(a0) * (rLoop - 8), Z0 + 4.5], [x + Math.cos(a1) * (rLoop - 8), y + Math.sin(a1) * (rLoop - 8), Z0 + 4.5], 2.8, CABLE_BLACK);
  }
}

// ── 1. BENCH-NORTH FAR NORTH-EAST & NORTH PERIMETER (x: -60..690, y: 160..710, z: 900) ─────────────────────────
// Strictly outside robot reach (stations: shaker-1 at 52,496; shaker-2 at 258,382; nest at 441,235).
// Pipette carousel stand at far NE corner (610, 625)
pipetteCarousel("car1", 605, 620);

// Colorful pipette tip boxes: stacked blue 1000uL + yellow 200uL + open clear 10uL box
tipBox("tipsBlue",   470, 628, Z0,      -8, CAP_BLUE,   TIP_BLUE,   false);
tipBox("tipsYellow", 472, 625, Z0 + 67,  4, CAP_YELLOW, TIP_YELLOW, true);
tipBox("tipsTeal",   598, 495, Z0,      82, CAP_TEAL,   TIP_CLEAR,  false);

// Reagent bottles & Erlenmeyer flask along the north edge (behind shaker-2)
reagentBottle("botAmber1", 348, 642, 34, 152, GLASS_AMBER, LIQ_AMBER, 0.72, CAP_BLUE);
reagentBottle("botClear1", 268, 650, 30, 138, GLASS_CLEAR, LIQ_PINK,  0.64, CAP_RED);
erlenmeyer("flask1",       182, 648, 36, 135, LIQ_BLUE);

// Microcentrifuge tube rack (bright orange) with colorful Eppendorf tubes
tubeRack("rack1", 590, 368, 86, CAP_ORANGE);

// Subtle benchtop liquid ring stain & taped sample notes on bench-north
p.turned("stainN1", "Benchtop ring stain", [405, 558, Z0 + 0.3], [0, 0, 1], [[28, 0], [33, 0], [33, 0.6], [28, 0.6]], STAIN_RING);
p.prism("tapeN1", "Taped sample label", { o: [525, 435, Z0 + 0.4], n: [0, 0, 1], x: [0.98, 0.18, 0] }, rect(-36, -10, 36, 10, 1), 0.7, TAPE_BLUE);
coiledCable("cableN", 365, 578, 34);

// ── 2. BENCH-SOUTH FAR PERIMETER (x: 0..750, y: -450..160, z: 900) ─────────────────────────────────────────────
// Strictly outside robot reach (reader at 500,0; imaging-nest at 441,-235; microscope at 600,-319).
// South-west corner (x: 45..265, y: -425..-255): biohazard tip waste bin, Kimwipes, crumpled blue nitrile gloves & tissues!
biohazardBin("bioBin", 95, -372, 16);
kimwipes("kimBox", 232, -378, -12);
crumpledGlove("glove1", 172, -295, 32);
crumpledGlove("glove2", 82, -268, -48);
// Two crumpled white Kimwipe tissues tossed beside the biohazard bin
p.prism("tissue1", "Crumpled Kimwipe tissue", { o: [158, -365, Z0], n: [0, 0, 1], x: [0.85, 0.52, 0] }, [[-18, -12, 6], [16, -14, 6], [22, 8, 7], [-4, 18, 6], [-20, 6, 5]], 18, KIM_TISSUE);
p.prism("tissue2", "Crumpled Kimwipe tissue 2", { o: [195, -242, Z0], n: [0, 0, 1], x: [0.7, -0.71, 0] }, [[-14, -10, 5], [14, -8, 5], [10, 12, 5], [-12, 10, 5]], 13, KIM_TISSUE);

// Far East edge of bench-south behind reader (x: 645..725, y: -110..+120)
reagentBottle("botAmber2", 692, 85,  32, 145, GLASS_AMBER, LIQ_AMBER, 0.58, CAP_ORANGE);
reagentBottle("botClear2", 688, -8,  28, 126, GLASS_CLEAR, LIQ_GREEN, 0.78, CAP_BLUE);
erlenmeyer("flask2",       685, -105, 32, 122, LIQ_PINK);
// Lab Sharpie markers & taped sample barcode sheet near south edge
p.rod("pen1", "Lab marker (blue)",  [318, -388, Z0 + 6], [318 + 115, -372, Z0 + 6], 5.5, CAP_BLUE);
p.rod("pen2", "Lab marker (black)", [325, -408, Z0 + 6], [325 + 112, -418, Z0 + 6], 5.5, DARK_GREY);
p.prism("notesS", "Protocol checklist card", { o: [360, -335, Z0 + 0.4], n: [0, 0, 1], x: [0.96, -0.28, 0] }, rect(-55, -38, 55, 38, 2), 1.2, LABEL_PAPER);
p.prism("tapeS1", "Masking tape strip", { o: [360, -300, Z0 + 1.6], n: [0, 0, 1], x: [0.98, 0.14, 0] }, rect(-26, -7, 26, 7, 1), 0.6, TAPE_YELLOW);
p.turned("stainS1", "Benchtop stain ring", [625, 42, Z0 + 0.3], [0, 0, 1], [[22, 0], [26, 0], [26, 0.6], [22, 0.6]], STAIN_RING);
coiledCable("cableS", 622, 118, 28);

export default () => (
  <part name="Wet lab island benchtop clutter">
    {p.els}
    <slot name="description" value="Realistic molecular biology benchtop clutter positioned strictly outside the PF400 arm clearance: pipette tip boxes, micropipette carousel, amber and clear reagent bottles with liquid menisci, Erlenmeyer flasks, microcentrifuge tube rack, crumpled blue nitrile gloves, Kimwipes, biohazard tip bin, taped labels, markers, coiled cables, and bench ring stains." />
  </part>
);
