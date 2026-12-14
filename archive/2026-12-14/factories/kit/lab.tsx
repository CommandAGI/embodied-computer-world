// A wet lab's room and its furniture, each a function of its sizes that returns its bodies (the machine kit's solids,
// built by the exact kernel): steel casework under a cast epoxy resin work surface, glazed wall cabinets, a sink with
// its laboratory faucet and deck eyewash, a bench fume hood on its storage cabinets, an upright −80 °C freezer, a
// glass-door laboratory refrigerator, lay-in LED panels and a supply diffuser; and the room's own envelope: painted
// gypsum partitions, sheet vinyl with a flash cove, a lay-in ceiling on a T24 grid. Millimetres; z up.
//
// A piece of furniture's frame: x along the wall it stands against (0 to its width), y into the room from the wall's
// face (0), z up from the floor. Sizes and their sources:
//   casework, work surfaces   SEFA 8-M (steel casework: 900 mm work height, a 100 mm toe space recessed 75 mm,
//                             900 mm modules), SEFA 3 (epoxy resin work surfaces, 25 mm, a drip groove under the
//                             front edge, a 100 mm back splash); wall cabinets 350 deep, their underside 550 over the
//                             work surface (the usual 450 to 600)
//   fume hood                 EN 14175-2 / ANSI/ASHRAE 110 practice: a 1.8 m bench hood on two 900 mm cabinets, a
//                             vertical sash with its working opening at 450 mm (the sash stop EN 14175-3 tests at),
//                             an airfoil sill, a rear baffle with three slots, a face-velocity monitor; service
//                             outlets coloured to SEFA 7 (cold water green, gas blue, vacuum yellow)
//   storage under the hood    a flammable liquids cabinet (NFPA 30 § 9.5, EN 14470-1: yellow, signed ISO 7010 W021)
//                             and a corrosives cabinet (signed ISO 7010 W023)
//   cold storage              the class of an upright ULT freezer of about 700 L (870 × 980 × 1990 mm on casters,
//                             makers' dimension sheets) and of a 650 L glass-door laboratory refrigerator
//                             (720 × 800 × 2000 mm); sizes of the class, not one product's
//   room                      a lab module of 3.3 m (two make a 6.6 m room, the planning grid of laboratory design
//                             guides), 2.7 m to a lay-in ceiling of vinyl-faced gypsum tiles (washable, as a wet lab's
//                             ceiling must be), EN 12464-1:2021's 500 lx for laboratories from 600 × 600 LED panels
//   eyewash                   ANSI/ISEA Z358.1-2014 § 5 (a deck unit at the sink, its heads 150 mm apart)
// Signs are drawn from their shapes (a triangle, a flame, drops), never copied from a vendor's art.
import { block, circle, corners, cut, extrude, revolve, solid, tube, X, Y, Z } from "./solids.tsx";
import type { Loop, Material, Solid, V3 } from "./solids.tsx";
import { M, relief } from "./materials.tsx";

const rect = (cx: number, cy: number, w: number, h: number, r = 0): Loop => {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
  return corners([[x0, y0, r], [x1, y0, r], [x1, y1, r], [x0, y1, r]]);
};
const coat = (name: string, color: string, grade = "S235JR", size = 1200): Material => ({
  name, grade, look: { color, metalness: 0.12, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.3, maps: relief("blue_metal_plate", [size, size]) },
});

/**
 * A sheet-steel box: the block, hollowed to walls `t` thick and open on one side (`open`: the face it is open on,
 * hidden against a wall or a carcass), so its mass is a sheet's, not a solid's.
 */
function shell(x: [number, number], y: [number, number], z: [number, number], open: "-y" | "+y" | "-z" | "-x", r = 0, axis: "x" | "y" | "z" = "z", t = 1.5) {
  const i = (a: [number, number], lo: boolean, hi: boolean): [number, number] => [a[0] + (lo ? -1 : t), a[1] + (hi ? 1 : -t)];
  return [block(x, y, z, r, axis), cut(block(i(x, open === "-x", false), i(y, open === "-y", open === "+y"), i(z, open === "-z", false), Math.max(0, r - t), axis))];
}

/** The lab's materials: how each surface looks and the grade a simulation takes its density and friction from. */
export const LM: Record<string, Material> = {
  // Cast epoxy resin: black, a non-glare matte finish (American Epoxy Scientific's sheet: specific gravity 1.987).
  epoxy: { name: "Epoxy resin work surface, black, matte (SEFA 3)", grade: "EPOXY-RESIN-WORKSURFACE", look: { color: "#222426", metalness: 0, roughness: 0.6, clearcoat: 0.1, clearcoatRoughness: 0.5, maps: relief("smooth_concrete_floor", [1500, 1500]) } },
  casework: coat("Steel casework, RAL 9016 traffic white epoxy powder coat", "#edefea"),
  casegrey: coat("Steel casework, RAL 7035 light grey epoxy powder coat", "#c8cac6"),
  liner: coat("Fume hood liner, white epoxy-coated steel", "#f1f1ec", "S235JR", 600),
  yellow: coat("Flammable liquids cabinet, RAL 1003 signal yellow powder coat (double wall)", "#f1b600"),
  cabinetWhite: coat("Pre-painted galvanized steel cabinet, white", "#f2f3f0"),
  plinth: { name: "Black vinyl toe kick", grade: "PVC-FLEX", look: { color: "#1d1e20", metalness: 0, roughness: 0.65, texture: { kind: "grain", scale: 0.5, depth: 0.006 } } },
  signBlack: { name: "Sign, black (ISO 3864 safety contrast)", grade: "PVC-FLEX", look: { color: "#151515", metalness: 0, roughness: 0.5 } },
  signYellow: { name: "Sign, safety yellow (ISO 3864)", grade: "PVC-FLEX", look: { color: "#f6c400", metalness: 0, roughness: 0.45 } },
  knobGreen: { name: "Service handle index, green (cold water, SEFA 7)", grade: "ABS", look: { preset: "abs", color: "#1f7a3a", metalness: 0, roughness: 0.35 } },
  knobBlue: { name: "Service handle index, dark blue (gas, SEFA 7)", grade: "ABS", look: { preset: "abs", color: "#1b3f8a", metalness: 0, roughness: 0.35 } },
  knobYellow: { name: "Service handle index, yellow (vacuum, SEFA 7)", grade: "ABS", look: { preset: "abs", color: "#e7b416", metalness: 0, roughness: 0.35 } },
  indexRed: { name: "Handle index, red (hot)", grade: "ABS", look: { preset: "abs", color: "#b7231d", metalness: 0, roughness: 0.35 } },
  eyewash: { name: "Eyewash heads, safety yellow ABS", grade: "ABS", look: { preset: "abs", color: "#f2c200", metalness: 0, roughness: 0.4 } },
  // A lens drawn at the luminance its flux gives it, where a lighting slot names it.
  diffuser: { name: "Opal polycarbonate diffuser (lit)", grade: "PC", look: { preset: "pc", color: "#fbfbf7", roughness: 0.3, emissive: "#ffffff", emissiveIntensity: 20 } },
  cabinetLight: { name: "Interior LED strip (lit)", grade: "PC", look: { preset: "pc", color: "#fbfbf7", roughness: 0.3, emissive: "#f4f6ff", emissiveIntensity: 3 } },
  display: { name: "Controller display (lit)", grade: "PC", look: { color: "#0c0e10", metalness: 0, roughness: 0.1, clearcoat: 1, emissive: "#2fb8ff", emissiveIntensity: 0.5 } },
  panelFrame: { name: "White powder-coated aluminium frame", grade: "6061-T6", look: { color: "#f4f4f1", metalness: 0.2, roughness: 0.4 } },
  leaf: { name: "Solid-core door leaf, light grey high-pressure laminate faces (plywood core)", grade: "PLYWOOD", look: { color: "#d9dad6", metalness: 0, roughness: 0.5, clearcoat: 0.2, clearcoatRoughness: 0.4, maps: relief("painted_plaster_wall", [1200, 1200]) } },
  duct: { name: "Galvanized spiral duct", grade: "S235JR", look: { color: "#b9bdbf", metalness: 0.9, roughness: 0.32, texture: { kind: "brushed", scale: 1, depth: 0.01, direction: [0, 0, 1] } } },
  // The room.
  wall: { name: "Gypsum board partition, painted eggshell white", grade: "PLASTERBOARD", look: { color: "#ebeae4", metalness: 0, roughness: 0.78, maps: relief("painted_plaster_wall", [2000, 2000]) } },
  vinyl: { name: "Homogeneous sheet vinyl, light grey (EN ISO 10581), heat-welded seams", grade: "PVC-FLEX", look: { color: "#b6bab6", metalness: 0, roughness: 0.36, clearcoat: 0.25, clearcoatRoughness: 0.3, maps: relief("smooth_concrete_floor", [2500, 2500]) } },
  weld: { name: "Vinyl weld rod, mid grey", grade: "PVC-FLEX", look: { color: "#8e928f", metalness: 0, roughness: 0.4 } },
  tile: { name: "Vinyl-faced gypsum ceiling tile, white (washable)", grade: "PLASTERBOARD", look: { color: "#f2f1ec", metalness: 0, roughness: 0.82, maps: relief("ceiling_interior", [600, 600]) } },
  grid: { name: "Exposed T24 ceiling grid, white painted steel", grade: "S235JR", look: { color: "#f4f4f0", metalness: 0.1, roughness: 0.45 } },
};

// ── casework ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Casework's sizes (SEFA 8-M practice): the work surface's top, its depth, the carcass and the fronts, from the wall. */
export const BENCH = { top: 900, slab: 25, depth: 760, splash: 100, back: 100, carcass: 680, front: 700, toe: 100, under: 870 };

/** A wire pull: two standoffs from the front face at y and a bar 128 mm between them, along x (`vertical`: along z). */
const pull = (id: string, [x, y, z]: V3, vertical = false): Solid => {
  const a: V3 = vertical ? [x, y, z - 64] : [x - 64, y, z], b: V3 = vertical ? [x, y, z + 64] : [x + 64, y, z];
  return solid(id, "Wire pull", M.stainless, [tube([a, [a[0], y + 30, a[2]], [b[0], y + 30, b[2]], b], 10, 8)]);
};

/** A front (a door or a drawer) between x0..x1, z0..z1 on the carcass's face, 20 mm thick, its edges rolled. */
const front = (id: string, name: string, m: Material, [x0, x1]: [number, number], [z0, z1]: [number, number], y = BENCH.carcass) =>
  solid(id, name, m, shell([x0, x1], [y, y + 20], [z0, z1], "-y", 2, "y"));

/**
 * A steel base cabinet `w` wide: a recessed black toe kick, the carcass, and its fronts (`kind`): a drawer over two
 * doors, four drawers, two doors, or a sink cabinet's two doors under an open top. `depth`: the carcass's front (from
 * the wall); `m`: its finish.
 */
export function baseCabinet(id: string, w: number, kind: "door-drawer" | "drawers" | "doors" | "sink", m: Material = LM.casework, depth = BENCH.carcass, x0 = 0): Solid[] {
  const { back, toe, under } = BENCH, x1 = x0 + w, mid = x0 + w / 2, out: Solid[] = [];
  out.push(solid(`${id}_toe`, "Toe kick", LM.plinth, shell([x0 + 10, x1 - 10], [back, depth - 75], [0, toe], "-z", 0, "z", 3)));
  const carcass = shell([x0, x1], [back, depth], [toe, under], "-y");
  // A sink cabinet is open above its doors: the bowl hangs in it.
  if (kind === "sink") carcass.push(cut(block([x0 + 1.5, x1 - 1.5], [back - 1, depth - 1.5], [toe + 300, under + 1])));
  out.push(solid(`${id}_carcass`, "Cabinet carcass", m, carcass));
  const z0 = toe + 4, z1 = under - 4, gap = 3;
  const doors = (top: number) => {
    out.push(front(`${id}_doorL`, "Cabinet door", m, [x0 + gap, mid - gap / 2], [z0, top], depth), front(`${id}_doorR`, "Cabinet door", m, [mid + gap / 2, x1 - gap], [z0, top], depth));
    out.push(pull(`${id}_pullL`, [mid - 60, depth + 20, top - 120], true), pull(`${id}_pullR`, [mid + 60, depth + 20, top - 120], true));
  };
  if (kind === "door-drawer") {
    out.push(front(`${id}_drawer`, "Drawer front", m, [x0 + gap, x1 - gap], [z1 - 160, z1], depth), pull(`${id}_pullD`, [mid, depth + 20, z1 - 80]));
    doors(z1 - 160 - gap);
  } else if (kind === "drawers") {
    const h = (z1 - z0 - 3 * gap) / 4;
    for (let k = 0; k < 4; k++) {
      const a = z0 + k * (h + gap);
      out.push(front(`${id}_drawer${k}`, "Drawer front", m, [x0 + gap, x1 - gap], [a, a + h], depth), pull(`${id}_pull${k}`, [mid, depth + 20, a + h - 50]));
    }
  } else doors(z1);
  return out;
}

/** A work surface along x from x0, `len` long: 25 mm of epoxy resin, a drip groove under its front edge, a back splash. */
export function workSurface(id: string, len: number, x0 = 0): Solid[] {
  const { top, slab, depth, splash } = BENCH, b = top - slab;
  return [solid(id, "Epoxy resin work surface and back splash", LM.epoxy, [
    extrude(X([x0, 0, 0]), corners([[0, b], [depth - 18, b], [depth - 18, b + 3], [depth - 12, b + 3], [depth - 12, b], [depth, b], [depth, top, 3], [0, top]]), [0, len]),
    extrude(X([x0, 0, 0]), corners([[0, top], [19, top], [19, top + splash, 3], [0, top + splash]]), [0, len]),
  ])];
}

/**
 * A wall cabinet `w` × 350 × 750: a steel carcass open at the front, a shelf, and two glazed doors in steel frames.
 * Its frame's z is its own underside.
 */
export function wallCabinet(id: string, w = 900, d = 350, h = 750): Solid[] {
  const mid = w / 2, out: Solid[] = [];
  out.push(solid(`${id}_carcass`, "Wall cabinet carcass", LM.casework, [block([0, w], [0, d - 20], [0, h]), cut(block([1.5, w - 1.5], [1.5, d - 19], [1.5, h - 1.5]))]));
  out.push(solid(`${id}_shelf`, "Wall cabinet shelf", LM.casework, shell([1.5, w - 1.5], [10, d - 40], [h / 2 - 10, h / 2 + 10], "-z", 1, "x", 1.2)));
  for (const [k, x0, x1] of [["L", 3, mid - 1.5], ["R", mid + 1.5, w - 3]] as const) {
    const cx = (x0 + x1) / 2, cz = h / 2, wd = x1 - x0, ht = h - 6;
    // Y frame: the sketch's axes are (z, x).
    out.push(solid(`${id}_door${k}`, "Glazed door frame", LM.casework, [extrude(Y([0, d - 20, 0]), rect(cz, cx, ht, wd, 2), [0, 20], [rect(cz, cx, ht - 90, wd - 90, 3)])]));
    out.push(solid(`${id}_glass${k}`, "Door glazing", M.glass, [block([x0 + 46, x1 - 46], [d - 12, d - 8], [3 + 46, h - 3 - 46])]));
    out.push(pull(`${id}_pull${k}`, [k === "L" ? x1 - 25 : x0 + 25, d, 90], true));
  }
  return out;
}

/**
 * A sink cabinet `w` wide: a base cabinet open above its doors, a 1200 mm section of work surface with the bowl's
 * opening, an under-mounted epoxy resin bowl 500 × 400 × 300 deep with its strainer, a laboratory gooseneck faucet with
 * wrist-blade handles and a serrated hose end, and a swivel deck eyewash beside it (stowed over the work surface).
 */
export function sinkCabinet(id: string, w = 1200): Solid[] {
  const { top, slab, depth, splash } = BENCH, b = top - slab, cx = w / 2, cy = 430;
  const out = baseCabinet(id, w, "sink");
  out.push(solid(`${id}_top`, "Epoxy resin work surface with the sink's opening", LM.epoxy, [
    extrude(Z([0, 0, b]), rect(w / 2, depth / 2, w, depth), [0, slab], [rect(cx, cy, 500, 400, 25)]),
    extrude(X([0, 0, 0]), corners([[0, top], [19, top], [19, top + splash, 3], [0, top + splash]]), [0, w]),
  ]));
  out.push(solid(`${id}_bowl`, "Epoxy resin sink bowl", LM.epoxy, [block([cx - 280, cx + 280], [cy - 230, cy + 230], [b - 330, b], 12), cut(block([cx - 250, cx + 250], [cy - 200, cy + 200], [b - 300, b + 1], 25))]));
  out.push(solid(`${id}_strainer`, "Sink strainer", M.stainless, [revolve([cx, cy, b - 300], [0, 0, 1], [[0, 0], [0, 45], [3, 45], [3, 0]])]));
  // The faucet on the deck behind the bowl: its riser, a gooseneck reaching 220 mm forward, a serrated hose end.
  const fy = 110;
  out.push(solid(`${id}_faucet`, "Laboratory gooseneck faucet", M.chrome, [
    revolve([cx, fy, top], [0, 0, 1], [[0, 0], [0, 32], [6, 32], [12, 20], [40, 16], [40, 0]]),
    tube([[cx, fy, top + 30], [cx, fy, top + 350], [cx, fy + 220, top + 350], [cx, fy + 220, top + 250]], 20, 70),
    revolve([cx, fy + 220, top + 252], [0, 0, -1], [[0, 0], [0, 9], [10, 9], [12, 7], [18, 8], [20, 6], [26, 7], [28, 5], [34, 5], [34, 0]]),
  ]));
  for (const [k, s] of [["L", -1], ["R", 1]] as const) {
    const x = cx + s * 80;
    out.push(solid(`${id}_valve${k}`, "Faucet valve and wrist blade", M.chrome, [revolve([x, fy, top], [0, 0, 1], [[0, 0], [0, 22], [50, 18], [50, 0]]), block([x - 6, x + 6], [fy, fy + 110], [top + 40, top + 52], 3, "y")]));
    out.push(solid(`${id}_index${k}`, k === "L" ? "Handle index (hot)" : "Handle index (cold)", k === "L" ? LM.indexRed : LM.knobGreen, [revolve([x, fy, top + 50], [0, 0, 1], [[0, 0], [0, 10], [3, 10], [3, 0]])]));
  }
  const ex = w - 250;
  out.push(solid(`${id}_eyewashBody`, "Deck eyewash, swivel", M.chrome, [revolve([ex, fy, top], [0, 0, 1], [[0, 0], [0, 30], [8, 30], [12, 16], [100, 14], [100, 0]]), tube([[ex, fy, top + 95], [ex, fy, top + 140], [ex, fy + 150, top + 140]], 18, 25), tube([[ex - 75, fy + 150, top + 140], [ex + 75, fy + 150, top + 140]], 14)]));
  for (const [k, s] of [["L", -1], ["R", 1]] as const)
    out.push(solid(`${id}_eyewashHead${k}`, "Eyewash head", LM.eyewash, [revolve([ex + s * 75, fy + 150, top + 140], [0, 0, 1], [[0, 0], [0, 14], [25, 26], [32, 26], [32, 0]])]));
  return out;
}

// ── signs (ISO 7010, drawn from their shapes) ─────────────────────────────────────────────────────────────────────

/** A warning triangle on a front at y (facing +y), its base at z0, `s` a side: black edge, yellow field, the pictogram's loops. */
function warning(id: string, name: string, cx: number, y: number, z0: number, s: number, pictogram: number[][][]): Solid[] {
  const h = (s * Math.sqrt(3)) / 2, tri = (k: number) => corners([[z0 + k, cx - s / 2 + k * 1.73, 0], [z0 + k, cx + s / 2 - k * 1.73], [z0 + h - 2 * k, cx]]);
  // Y frame: (z, x). The pictogram's points are [x, z] from the triangle's centre line and base.
  return [
    solid(`${id}_edge`, name, LM.signBlack, [extrude(Y([0, y, 0]), tri(0), [0, 0.8])]),
    solid(`${id}_field`, name, LM.signYellow, [extrude(Y([0, y, 0]), tri(s * 0.07), [0.8, 1.4])]),
    ...pictogram.map((loop, k) => solid(`${id}_pic${k}`, name, LM.signBlack, [extrude(Y([0, y, 0]), corners(loop.map(([x, z]) => [z0 + z * s, cx + x * s])), [1.4, 1.8])])),
  ];
}
/** W021, flammable material: a flame over a bar (fractions of the side). */
const FLAME = [[[-0.18, 0.12], [0.18, 0.12], [0.18, 0.16], [-0.18, 0.16]], [[-0.12, 0.19], [0.12, 0.19], [0.13, 0.3], [0.06, 0.42], [0.04, 0.33], [0.0, 0.5], [-0.05, 0.36], [-0.1, 0.42], [-0.13, 0.3]]];
/** W023, corrosive substance: two drops falling from tubes onto a bar and a hand (fractions of the side). */
const CORROSIVE = [[[-0.2, 0.12], [0.2, 0.12], [0.2, 0.16], [-0.2, 0.16]], [[-0.17, 0.44], [-0.07, 0.44], [-0.07, 0.4], [-0.17, 0.4]], [[0.07, 0.44], [0.17, 0.44], [0.17, 0.4], [0.07, 0.4]], [[-0.12, 0.35], [-0.1, 0.27], [-0.12, 0.24], [-0.14, 0.27]], [[0.12, 0.35], [0.14, 0.27], [0.12, 0.24], [0.1, 0.27]], [[0.02, 0.19], [0.2, 0.19], [0.2, 0.22], [0.02, 0.22]]];

// ── the fume hood ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The fume hood's sizes: its width, its work surface's top, the sash's working opening, its top, its exhaust collar. */
export const HOOD = { width: 1830, surface: 902, opening: 450, top: 2400, collar: { x: 915, y: 280, d: 254 }, lamp: { lumens: 2400, cctK: 4000 } };

/**
 * A 1.8 m bench fume hood on two 900 mm cabinets: a flammable liquids cabinet and a corrosives cabinet under a dished
 * epoxy resin work surface; double-wall side posts, a white liner, a rear baffle with three slots, a vertical sash of
 * laminated glass open to 450 mm, an airfoil sill, a lamp behind a lens in the top, a face-velocity monitor, service
 * handles and outlets, and its exhaust collar. `duct`: the duct's length from the collar's top.
 */
export function fumeHood(id: string, duct = 300): Solid[] {
  const W = HOOD.width, S = HOOD.surface, T = HOOD.top, out: Solid[] = [];
  // The storage cabinets, 760 deep, under the hood's 860.
  out.push(...baseCabinet(`${id}_flam`, 900, "doors", LM.yellow, 840, 15));
  out.push(...baseCabinet(`${id}_acid`, 900, "doors", LM.casework, 840, 915));
  out.push(...warning(`${id}_w021`, "Sign W021 (flammable material)", 465, 860, 420, 150, FLAME));
  out.push(...warning(`${id}_w023`, "Sign W023 (corrosive substance)", 1365, 860, 420, 150, CORROSIVE));
  // Vent bungs high on the flammable cabinet's sides (NFPA 30: capped unless ducted).
  for (const [k, y] of [["Rear", 300], ["Front", 640]] as const) out.push(solid(`${id}_bung${k}`, "Vent bung", M.zinc, [revolve([15, y, 760], [-1, 0, 0], [[0, 0], [0, 26], [8, 26], [8, 0]])]));
  // The work surface, dished 6 mm inside a raised edge.
  out.push(solid(`${id}_surface`, "Epoxy resin work surface, dished", LM.epoxy, [block([0, W], [40, 900], [870, S], 0), cut(block([115, W - 115], [120, 860], [S - 6, S + 1], 10))]));
  // The posts and the box.
  for (const [k, x0] of [["L", 0], ["R", W - 100]] as const) out.push(solid(`${id}_post${k}`, "Side post (double wall)", LM.casework, shell([x0, x0 + 100], [40, 900], [S, T], "-y", 6)));
  out.push(solid(`${id}_back`, "Back panel", LM.casework, [block([100, W - 100], [58.5, 60], [S, T])]));
  out.push(solid(`${id}_roof`, "Top panel", LM.casework, shell([100, W - 100], [40, 900], [T - 100, T], "-z")));
  out.push(solid(`${id}_fascia`, "Fascia", LM.casework, shell([100, W - 100], [880, 900], [2020, T - 100], "-y", 0, "y")));
  // The liner: sides, back and the ceiling round the lamp's lens.
  out.push(solid(`${id}_linerL`, "Liner, left", LM.liner, [block([108, 112], [72, 880], [S, T - 110])]));
  out.push(solid(`${id}_linerR`, "Liner, right", LM.liner, [block([W - 112, W - 108], [72, 880], [S, T - 110])]));
  out.push(solid(`${id}_linerB`, "Liner, back", LM.liner, [block([112, W - 112], [68, 72], [S, T - 110])]));
  out.push(solid(`${id}_linerT`, "Liner, top", LM.liner, [extrude(Z([0, 0, T - 110]), rect(W / 2, 476, W - 224, 808), [0, 4], [rect(W / 2, 790, 1200, 140, 4)])]));
  out.push(solid(`${id}_lens`, "Lamp lens", LM.diffuser, [block([W / 2 - 600, W / 2 + 600], [720, 860], [T - 112, T - 104])]));
  // The baffle: 6 mm, three slots across, 108 mm off the liner (the plenum behind it).
  const slots = [990, 1560, 2200].map((z) => rect(z, W / 2, 25, 1400, 12));
  out.push(solid(`${id}_baffle`, "Rear baffle", LM.liner, [extrude(Y([0, 180, 0]), rect((S + T - 110) / 2, W / 2, T - 110 - S, W - 224), [0, 2], slots)]));
  // The sash: an aluminium frame round laminated glass, its bottom rail at the working opening; its pull bar.
  const z0 = S + HOOD.opening, zc = z0 + 450;
  out.push(solid(`${id}_sash`, "Sash frame", M.aluminium, [extrude(Y([0, 850, 0]), rect(zc, W / 2, 900, 1600, 6), [0, 25], [rect(zc, W / 2, 820, 1520, 4)])]));
  out.push(solid(`${id}_sashGlass`, "Sash glazing, laminated", M.glass, [block([W / 2 - 758, W / 2 + 758], [860, 866], [z0 + 42, z0 + 858])]));
  out.push(solid(`${id}_sashPull`, "Sash pull", M.stainless, [tube([[400, 875, z0 + 25], [400, 910, z0 + 25], [W - 400, 910, z0 + 25], [W - 400, 875, z0 + 25]], 22, 16)]));
  // The airfoil sill over the front edge, on a standoff at each end.
  out.push(solid(`${id}_sill`, "Airfoil sill", M.stainless, [
    extrude(X([115, 0, 0]), corners([[855, S + 13], [950, S + 13, 6], [975, S + 28, 8], [955, S + 43], [855, S + 38]]), [0, W - 230]),
    block([115, 140], [860, 940], [S, S + 14]), block([W - 140, W - 115], [860, 940], [S, S + 14]),
  ]));
  // The face-velocity monitor on the fascia, its display and its alarm lamp.
  out.push(solid(`${id}_monitor`, "Face-velocity monitor", M.greyPlastic, [block([W - 350, W - 140], [900, 925], [2120, 2240], 6, "y")]));
  out.push(solid(`${id}_monitorScreen`, "Monitor display", LM.display, [block([W - 330, W - 230], [925, 927], [2150, 2215])]));
  out.push(solid(`${id}_monitorLamp`, "Monitor lamp", M.ledGreen, [revolve([W - 180, 925, 2185], [0, 1, 0], [[0, 0], [0, 8], [4, 8], [4, 0]])]));
  // Service handles on the right post (water, gas, vacuum), their outlets inside, two receptacles on the left post.
  ([[1150, LM.knobGreen], [1300, LM.knobBlue], [1450, LM.knobYellow]] as const).forEach(([z, m], k) => {
    out.push(solid(`${id}_handle${k}`, "Service handle", M.chrome, [revolve([W - 50, 900, z], [0, 1, 0], [[0, 0], [0, 16], [20, 16], [24, 22], [36, 22], [36, 0]])]));
    out.push(solid(`${id}_handleIndex${k}`, "Service handle index", m, [revolve([W - 50, 936, z], [0, 1, 0], [[0, 0], [0, 14], [3, 14], [3, 0]])]));
    out.push(solid(`${id}_outlet${k}`, "Serrated outlet", M.chrome, [revolve([W - 112, 400, z - 100], [-1, 0, 0], [[0, 0], [0, 18], [14, 18], [16, 8], [24, 9], [26, 7], [32, 8], [34, 6], [44, 6], [44, 0]])]));
  });
  for (const [k, z] of [[0, 1150], [1, 1300]] as const) {
    out.push(solid(`${id}_socket${k}`, "Receptacle plate", M.whitePlastic, [block([20, 80], [900, 906], [z, z + 120], 4, "y")]));
    out.push(solid(`${id}_socketFace${k}`, "Receptacle", M.greyPlastic, [block([32, 68], [906, 909], [z + 20, z + 52], 3, "y"), block([32, 68], [906, 909], [z + 68, z + 100], 3, "y")]));
  }
  // The exhaust collar and the duct up through the ceiling.
  const { x, y, d } = HOOD.collar;
  out.push(solid(`${id}_collar`, "Exhaust collar", M.zinc, [revolve([x, y, T], [0, 0, 1], [[0, d / 2 - 1.5], [0, d / 2 + 13], [20, d / 2 + 13], [20, d / 2], [150, d / 2], [150, d / 2 - 1.5]])]));
  out.push(solid(`${id}_duct`, "Exhaust duct", LM.duct, [extrude(Z([x, y, T + 150]), circle(0, 0, d / 2), [0, duct], [circle(0, 0, d / 2 - 1)])]));
  return out;
}

// ── cold storage ──────────────────────────────────────────────────────────────────────────────────────────────────

/** A swivel caster at (x, y): a Ø 100 wheel in its fork under a top plate, the plate's top 120 mm up. */
const caster = (id: string, x: number, y: number): Solid[] => [
  solid(`${id}_wheel`, "Caster wheel", M.rubber, [revolve([x - 16, y, 50], [1, 0, 0], [[0, 0], [0, 50], [32, 50], [32, 0]])]),
  solid(`${id}_fork`, "Caster fork", M.zinc, [block([x - 24, x + 24], [y - 40, y + 30], [60, 112], 4), cut(block([x - 18, x + 18], [y - 41, y + 31], [59, 100]))]),
  solid(`${id}_plate`, "Caster plate", M.zinc, [block([x - 45, x + 45], [y - 45, y + 45], [112, 120], 4)]),
];

/** The ULT freezer's sizes: its width, depth (body), height, and the clearance it stands from the wall. */
export const ULT = { width: 870, depth: 980, height: 1990, behind: 100 };

/**
 * An upright −80 °C freezer: a white cabinet on four casters, an insulated outer door on three hinges with its gasket,
 * a latching handle with a lock, a controller with its display and key switch over the door, the machine
 * compartment's louvred grille, and an access port in its side.
 */
export function ultFreezer(id: string): Solid[] {
  const { width: w, depth, height: h, behind: y0 } = ULT, y1 = y0 + depth, out: Solid[] = [];
  out.push(solid(`${id}_cabinet`, "Freezer cabinet", LM.cabinetWhite, shell([0, w], [y0, y1], [120, h], "-y", 25)));
  out.push(solid(`${id}_gasket`, "Door gasket", M.rubber, [extrude(Y([0, y1, 0]), rect(1082.5, w / 2, 1515, 850, 22), [0, 5], [rect(1082.5, w / 2, 1485, 820, 18)])]));
  out.push(solid(`${id}_door`, "Outer door", LM.cabinetWhite, shell([15, w - 15], [y1 + 5, y1 + 70], [330, 1835], "-y", 20, "y")));
  out.push(solid(`${id}_handlePlate`, "Handle housing", M.blackPlastic, [block([w - 110, w - 40], [y1 + 70, y1 + 78], [900, 1300], 6, "y")]));
  out.push(solid(`${id}_handle`, "Latching handle", M.chrome, [tube([[w - 75, y1 + 78, 1000], [w - 75, y1 + 120, 1010], [w - 75, y1 + 120, 1190], [w - 75, y1 + 78, 1200]], 22, 15)]));
  out.push(solid(`${id}_lock`, "Door lock", M.chrome, [revolve([w - 75, y1 + 78, 1255], [0, 1, 0], [[0, 0], [0, 10], [12, 10], [12, 0]])]));
  for (const [k, z] of [[0, 450], [1, 1080], [2, 1700]] as const) out.push(solid(`${id}_hinge${k}`, "Door hinge", LM.casegrey, [block([-15, 15], [y1 + 10, y1 + 70], [z - 50, z + 50], 5)]));
  out.push(solid(`${id}_controller`, "Controller fascia", LM.casegrey, [block([0, w], [y1, y1 + 30], [1850, h - 5], 8, "y")]));
  out.push(solid(`${id}_screen`, "Controller display", LM.display, [block([w / 2 - 105, w / 2 + 105], [y1 + 30, y1 + 32], [1880, 1960])]));
  out.push(solid(`${id}_keySwitch`, "Key switch", M.chrome, [revolve([w - 120, y1 + 30, 1920], [0, 1, 0], [[0, 0], [0, 11], [10, 11], [10, 0]])]));
  const louvres = Array.from({ length: 8 }, (_, k) => rect(150 + 22 * k, w / 2, 10, 760, 5));
  out.push(solid(`${id}_grille`, "Machine compartment grille", LM.casegrey, [extrude(Y([0, y1, 0]), rect(222.5, w / 2, 195, 840, 4), [0, 10], louvres)]));
  out.push(solid(`${id}_port`, "Access port", LM.casegrey, [revolve([0, 600, 1500], [-1, 0, 0], [[0, 0], [0, 35], [30, 35], [30, 0]])]));
  for (const [k, x, y] of [[0, 90, y0 + 100], [1, w - 90, y0 + 100], [2, 90, y1 - 100], [3, w - 90, y1 - 100]] as const) out.push(...caster(`${id}_caster${k}`, x, y));
  return out;
}

/** The refrigerator's sizes: its width, depth (body), height, and the clearance it stands from the wall. */
export const FRIDGE = { width: 720, depth: 800, height: 2000, behind: 100 };

/**
 * A glass-door laboratory refrigerator: a white cabinet open to the front, four coated wire shelves, an LED strip in
 * its top, a door of double glazing in a steel frame with a full-height handle, a controller with its display, a
 * louvred kick grille and four levelling feet.
 */
export function labRefrigerator(id: string): Solid[] {
  const { width: w, depth, height: h, behind: y0 } = FRIDGE, y1 = y0 + depth, out: Solid[] = [];
  out.push(solid(`${id}_cabinet`, "Refrigerator cabinet", LM.cabinetWhite, [...shell([0, w], [y0, y1], [100, h], "-y", 20), cut(block([45, w - 45], [y1 - 2, y1 + 1], [200, 1860], 8, "y"))]));
  // The liner: a white box open at the door, the insulation between it and the cabinet.
  out.push(solid(`${id}_liner`, "Cabinet liner", LM.cabinetWhite, shell([45, w - 45], [y0 + 50, y1 - 1.5], [200, 1860], "+y", 8, "y")));
  for (const [k, z] of [[0, 520], [1, 860], [2, 1200], [3, 1540]] as const) {
    // A coated wire shelf's bars: a 6 mm grid of 12 mm bars between 26 mm slots, drawn as one plate with its slots cut.
    const cy = (y0 + 60 + y1 - 20) / 2, slots = Array.from({ length: 16 }, (_, j) => rect(84 + 37 * j, cy, 25, depth - 120, 6));
    out.push(solid(`${id}_shelf${k}`, "Coated wire shelf", M.whitePlastic, [extrude(Z([0, 0, z - 3]), rect(w / 2, cy, w - 90, depth - 80, 3), [0, 6], slots)]));
  }
  out.push(solid(`${id}_light`, "Interior LED strip", LM.cabinetLight, [block([200, w - 200], [y0 + 300, y0 + 600], [1852, 1860])]));
  out.push(solid(`${id}_door`, "Door frame", LM.cabinetWhite, [extrude(Y([0, y1, 0]), rect(1050, w / 2, 1700, w - 10, 10), [0, 55], [rect(1050, w / 2, 1560, w - 150, 6)])]));
  out.push(solid(`${id}_glassOuter`, "Door glazing, outer pane", M.glass, [block([76, w - 76], [y1 + 40, y1 + 46], [271, 1829])]));
  out.push(solid(`${id}_glassInner`, "Door glazing, inner pane", M.glass, [block([76, w - 76], [y1 + 15, y1 + 21], [271, 1829])]));
  out.push(solid(`${id}_handle`, "Door handle", M.stainless, [tube([[w - 40, y1 + 55, 800], [w - 40, y1 + 85, 820], [w - 40, y1 + 85, 1380], [w - 40, y1 + 55, 1400]], 25, 20)]));
  out.push(solid(`${id}_controller`, "Controller fascia", LM.casegrey, [block([0, w], [y1, y1 + 30], [h - 90, h], 6, "y")]));
  out.push(solid(`${id}_screen`, "Temperature display", LM.display, [block([w / 2 - 60, w / 2 + 60], [y1 + 30, y1 + 32], [h - 70, h - 25])]));
  const louvres = Array.from({ length: 5 }, (_, k) => rect(118 + 16 * k, w / 2, 8, w - 120, 4));
  out.push(solid(`${id}_grille`, "Kick grille", LM.casegrey, [extrude(Y([0, y1, 0]), rect(150, w / 2, 95, w - 20, 3), [0, 20], louvres)]));
  for (const [k, x, y] of [[0, 60, y0 + 60], [1, w - 60, y0 + 60], [2, 60, y1 - 60], [3, w - 60, y1 - 60]] as const)
    out.push(solid(`${id}_foot${k}`, "Levelling foot", M.blackPlastic, [revolve([x, y, 0], [0, 0, 1], [[0, 0], [0, 25], [10, 25], [14, 10], [100, 10], [100, 0]])]));
  return out;
}

// ── the ceiling's fittings ────────────────────────────────────────────────────────────────────────────────────────

/** The LED panel's photometry: a 40 W 600 × 600 panel at 100 lm/W, 4000 K, near Lambertian under its opal diffuser. */
export const PANEL = { lumens: 4000, cctK: 4000, lens: 565 };

/** A lay-in LED panel, 597 mm square, its face on z = 0 (the grid's face): a frame, an opal diffuser and a back box. */
export function ledPanel(id: string): Solid[] {
  const s = PANEL.lens / 2;
  return [
    solid(`${id}_frame`, "Panel frame", LM.panelFrame, [extrude(Z([0, 0, 0]), rect(0, 0, 597, 597, 2), [0, 12], [rect(0, 0, PANEL.lens, PANEL.lens, 1)])]),
    solid("diffuser", "Opal diffuser", LM.diffuser, [block([-s, s], [-s, s], [2, 10])]),
    solid(`${id}_box`, "Driver and back box", M.zinc, shell([-290, 290], [-290, 290], [12, 60], "-z", 4, "z", 0.8)),
  ];
}

/** A four-way square supply diffuser for a 600 grid: a face plate round three stepped cones, a Ø 250 neck. */
export function supplyDiffuser(id: string): Solid[] {
  const out: Solid[] = [solid(`${id}_face`, "Diffuser face plate", LM.panelFrame, [extrude(Z([0, 0, -6]), rect(0, 0, 597, 597, 2), [0, 6], [rect(0, 0, 460, 460, 4)])])];
  [440, 330, 220].forEach((s, k) => out.push(solid(`${id}_cone${k}`, "Diffuser cone", LM.panelFrame, [extrude(Z([0, 0, -14 - 8 * k]), rect(0, 0, s, s, 4), [0, 3], [rect(0, 0, s - 60, s - 60, 4)]), extrude(Z([0, 0, -14 - 8 * k]), rect(0, 0, s - 56, s - 56, 4), [0, 22 + 8 * k], [rect(0, 0, s - 60, s - 60, 4)])])));
  out.push(solid(`${id}_centre`, "Diffuser centre plate", LM.panelFrame, [block([-80, 80], [-80, 80], [-40, -37], 4)]));
  out.push(solid(`${id}_neck`, "Diffuser neck", M.zinc, [extrude(Z([0, 0, 0]), circle(0, 0, 125), [0, 200], [circle(0, 0, 123)])]));
  return out;
}

// ── the room ──────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * A room's envelope, its inside from (x0, y0) to (x1, y1) and `height` to its ceiling's face: a floor slab under sheet
 * vinyl in 2 m sheets with welded seams, a flash cove up every wall, 125 mm partitions (steel studs, two boards a side,
 * painted) rising 300 mm over the ceiling, with `doors` cut through them, a lay-in ceiling of 600 tiles on a T24 grid
 * square to the room's centre with `cells` left for its fittings (each a grid cell's centre) and `ducts` through it,
 * and a wall angle round it.
 */
export function roomEnvelope(o: {
  x: [number, number]; y: [number, number]; height: number;
  doors: { wall: "S" | "N" | "W" | "E"; at: number; width: number; height: number }[];
  cells: [number, number][]; ducts: { at: [number, number]; d: number }[];
}): Solid[] {
  const [x0, x1] = o.x, [y0, y1] = o.y, H = o.height, T = 125, top = H + 300, out: Solid[] = [];
  out.push(solid("slab", "Floor slab", M.concrete, [block([x0 - 300, x1 + 300], [y0 - 300, y1 + 300], [-152, -2])]));
  // The sheets run along y, 2 m wide from the west wall, a weld rod 3 mm wide in each seam.
  for (let a = x0, k = 0; a < x1 - 1; a += 2000, k++) {
    const b = Math.min(x1, a + 2000);
    out.push(solid(`vinyl${k}`, "Sheet vinyl", LM.vinyl, [block([a + (a > x0 ? 1.5 : 0), b - (b < x1 ? 1.5 : 0)], [y0, y1], [-2, 0])]));
    if (b < x1) out.push(solid(`weld${k}`, "Weld rod", LM.weld, [block([b - 1.5, b + 1.5], [y0, y1], [-2, 0])]));
  }
  // The flash cove: the vinyl turned 100 mm up the wall over a 20 mm cove former.
  const cove = (s: number) => [[0, 0], [24 * s, 0], [24 * s, 1.5], [3 * s, 1.5, 20], [3 * s, 100], [0, 100]];
  out.push(solid("coveS", "Flash cove", LM.vinyl, [extrude(X([x0, 0, 0]), corners(cove(1).map(([u, v, r]) => [y0 + u!, v!, r ?? 0])), [0, x1 - x0])]));
  out.push(solid("coveN", "Flash cove", LM.vinyl, [extrude(X([x0, 0, 0]), corners(cove(-1).map(([u, v, r]) => [y1 + u!, v!, r ?? 0])), [0, x1 - x0])]));
  out.push(solid("coveW", "Flash cove", LM.vinyl, [extrude(Y([0, y0, 0]), corners(cove(1).map(([u, v, r]) => [v!, x0 + u!, r ?? 0])), [0, y1 - y0])]));
  out.push(solid("coveE", "Flash cove", LM.vinyl, [extrude(Y([0, y0, 0]), corners(cove(-1).map(([u, v, r]) => [v!, x1 + u!, r ?? 0])), [0, y1 - y0])]));
  // The partitions: the south and north ones over the corners, the west and east ones between them.
  const holes = (wall: string) => o.doors.filter((d) => d.wall === wall).map((d) => rect(d.height / 2, d.at, d.height, d.width));
  const holesYZ = (wall: string) => o.doors.filter((d) => d.wall === wall).map((d) => rect(d.at, d.height / 2, d.width, d.height));
  out.push(solid("wallS", "Partition, south", LM.wall, [extrude(Y([0, y0 - T, 0]), rect(top / 2, (x0 + x1) / 2, top, x1 - x0 + 2 * T), [0, T], holes("S"))]));
  out.push(solid("wallN", "Partition, north", LM.wall, [extrude(Y([0, y1, 0]), rect(top / 2, (x0 + x1) / 2, top, x1 - x0 + 2 * T), [0, T], holes("N"))]));
  out.push(solid("wallW", "Partition, west", LM.wall, [extrude(X([x0 - T, 0, 0]), rect((y0 + y1) / 2, top / 2, y1 - y0, top), [0, T], holesYZ("W"))]));
  out.push(solid("wallE", "Partition, east", LM.wall, [extrude(X([x1, 0, 0]), rect((y0 + y1) / 2, top / 2, y1 - y0, top), [0, T], holesYZ("E"))]));
  // The ceiling: one layer of tiles 15 mm thick on the grid's flanges, open where a fitting takes a cell.
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, G = 600;
  out.push(solid("tiles", "Ceiling tiles", LM.tile, [extrude(Z([0, 0, H]), rect(cx, cy, x1 - x0, y1 - y0), [0, 15], [...o.cells.map(([x, y]) => rect(x, y, 598, 598)), ...o.ducts.map((d) => circle(d.at[0], d.at[1], d.d / 2 + 10))])]));
  // The grid: a T24 face 24 mm wide on every line of the 600 module that falls inside the room, broken round a duct.
  const lines = (a: number, b: number, c: number) => { const out: number[] = []; for (let v = c - Math.floor((c - a) / G) * G; v < b - 1; v += G) if (v > a + 1) out.push(v); return out; };
  const spans = (from: number, to: number, cuts: [number, number][]) => {
    const out: [number, number][] = [];
    let s = from;
    for (const [a, b] of cuts.sort((p, q) => p[0] - q[0])) { if (a > s) out.push([s, a]); s = Math.max(s, b); }
    if (s < to) out.push([s, to]);
    return out;
  };
  // Lines through the centre when the module divides the room an odd number of times, else on the centre's cell edges.
  const gx = lines(x0, x1, Math.round((x1 - x0) / G) % 2 ? cx + G / 2 : cx), gy = lines(y0, y1, Math.round((y1 - y0) / G) % 2 ? cy + G / 2 : cy);
  const grid: ReturnType<typeof block>[] = [];
  for (const x of gx) for (const [a, b] of spans(y0, y1, o.ducts.filter((d) => Math.abs(d.at[0] - x) < d.d / 2 + 12).map((d) => [d.at[1] - d.d / 2 - 12, d.at[1] + d.d / 2 + 12]))) grid.push(block([x - 12, x + 12], [a, b], [H - 1.5, H]));
  for (const y of gy) for (const [a, b] of spans(x0, x1, o.ducts.filter((d) => Math.abs(d.at[1] - y) < d.d / 2 + 12).map((d) => [d.at[0] - d.d / 2 - 12, d.at[0] + d.d / 2 + 12]))) grid.push(block([a, b], [y - 12, y + 12], [H - 1.5, H]));
  grid.forEach((leaf, k) => out.push(solid(`grid${k}`, "Ceiling grid, T24", LM.grid, [leaf])));
  out.push(solid("angle", "Wall angle", LM.grid, [extrude(Z([0, 0, H - 1.5]), rect(cx, cy, x1 - x0, y1 - y0), [0, 1.5], [rect(cx, cy, x1 - x0 - 48, y1 - y0 - 48)]), extrude(Z([0, 0, H - 1.5]), rect(cx, cy, x1 - x0, y1 - y0), [0, 24], [rect(cx, cy, x1 - x0 - 2, y1 - y0 - 2)])]));
  return out;
}

/** The lab door's sizes: the leaf (EN 14351-1; 1000 mm gives the 850 mm clear width an exit asks), its height, the wall. */
export const DOOR = { leaf: 1000, height: 2100, wall: 125 };

/**
 * A steel door set in a partition: a pressed-steel frame wrapping the wall's thickness with an architrave each side,
 * a 44 mm leaf with a vision panel of wired glass on the handle's side, a lever handle and its rose each side, a kick
 * plate, three hinges and an overhead closer. Its frame: x along the wall (the leaf from −500 to 500), y into the room
 * (0: the wall's face; the wall from 0 to −125), z up. The hole it fills in the wall: 1090 × 2145.
 */
export function labDoor(id: string): Solid[] {
  const { leaf, height: H, wall: T } = DOOR, a = leaf / 2, hole = { w: 1090, h: 2145 }, out: Solid[] = [];
  // A frame's outline: a U round the opening, open at the floor (Y frame: the sketch's axes are z, x).
  const ring = (y: number, d: number, w: number, h: number) => extrude(Y([0, y, 0]), corners([[0, -w / 2], [h, -w / 2], [h, w / 2], [0, w / 2], [0, a], [H, a], [H, -a], [0, -a]]), [0, d]);
  // The throat is a 1.5 mm lining of the opening; the architraves cover the gap between it and the wall's hole.
  out.push(solid(`${id}_frame`, "Pressed-steel door frame", LM.casegrey, [ring(-T, T, leaf + 3, H + 1.5), ring(0, 15, hole.w + 30, hole.h + 15), ring(-T - 15, 15, hole.w + 30, hole.h + 15)]));
  // The leaf sits in the frame's rebate on the corridor's side; its vision panel 150 × 800 on the handle's side.
  const vx = a - 220, vz = 1450;
  out.push(solid(`${id}_leaf`, "Door leaf", LM.leaf, [extrude(Y([0, -T + 10, 0]), rect(H / 2 + 2, 0, H - 8, leaf - 8, 2), [0, 44], [rect(vz, vx, 800, 150, 4)])]));
  out.push(solid(`${id}_vision`, "Vision panel, wired glass", M.glass, [block([vx - 75, vx + 75], [-T + 29, -T + 35], [vz - 400, vz + 400])]));
  out.push(solid(`${id}_bead`, "Glazing bead", M.stainless, [extrude(Y([0, -T + 54, 0]), rect(vz, vx, 830, 180, 6), [0, 3], [rect(vz, vx, 800, 150, 4)])]));
  out.push(solid(`${id}_kick`, "Kick plate", M.stainless, [block([-a + 30, a - 30], [-T + 54, -T + 55.5], [20, 280])]));
  for (const [k, s, y] of [["In", 1, -T + 54], ["Out", -1, -T + 10]] as const) {
    out.push(solid(`${id}_rose${k}`, "Handle rose", M.stainless, [revolve([a - 80, y, 1050], [0, s, 0], [[0, 0], [0, 28], [8, 26], [10, 0]])]));
    out.push(solid(`${id}_lever${k}`, "Lever handle", M.stainless, [tube([[a - 80, y + 8 * s, 1050], [a - 80, y + 55 * s, 1050], [a - 210, y + 60 * s, 1050]], 19, 12)]));
  }
  for (const [k, z] of [[0, 250], [1, 1050], [2, 1850]] as const) out.push(solid(`${id}_hinge${k}`, "Hinge", M.stainless, [revolve([-a - 2, -T + 8, z - 60], [0, 0, 1], [[0, 0], [0, 8], [120, 8], [120, 0]])]));
  out.push(solid(`${id}_closer`, "Overhead closer", M.aluminium, [block([-a + 60, -a + 360], [-T + 54, -T + 110], [H - 140, H - 75], 8, "x")]));
  out.push(solid(`${id}_closerArm`, "Closer arm", M.aluminium, [block([-a + 330, -a + 650], [-T + 100, -T + 112], [H - 70, H - 58], 3, "x"), block([-a + 640, -a + 680], [-T + 54, -T + 112], [H - 70, H], 3)]));
  return out;
}
