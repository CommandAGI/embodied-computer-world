// Parts of the car body and assembly factory (factory A, automotive; global/devices/car-body-*, jib-crane-free-standing,
// gantry-crane, door-rack, wheel-tyre-rack, seat-rack, cockpit-module-rack, gap-flush-inspection-tunnel,
// final-assembly-station): a mid-size sedan's body at its stages and the components fitted to it, the hoists of the
// cranes and the returnable racks the components arrive in. Each a function of its sizes that returns its bodies at the
// origin of its own frame (placed by `placed`, ./solids.tsx). Millimetres, z up.
//
// The sedan's frame: x forward, y to its left, z up from the ground. Its length, width, height, wheelbase, tracks and
// tyre size are a 2025 Toyota Camry's published numbers (SEDAN below); every curve between them is drawn here and is
// inferred, so the body is a sedan of that size, not that maker's surface.
import { block, circle, corners, cut, extrude, frame, loft, rect, revolve, rod, solid, tube, X, Y, Z } from "./solids.tsx";
import type { Leaf, Loop, Material, Solid, V3 } from "./solids.tsx";
import { M } from "./materials.tsx";
import { steeringWheel } from "./vehicles.tsx";
import { decal } from "./decals.tsx";

export const CAMRY = "https://toyota-cms-media.s3.amazonaws.com/wp-content/uploads/2023/11/2025_Toyota_Camry_Product_Information.pdf";
export const EDAG = "https://www.nhtsa.gov/sites/nhtsa.gov/files/3-singh-edag-nhtsa_2013.pdf";

/** The body's paint at each stage: bare galvanised steel in white, cathodic e-coat, then a basecoat and clear coat. */
export const BODY: Record<string, Material> = {
  white: { name: "Galvanised body steel, bare (body in white)", grade: "S235JR", look: { color: "#b9bdc0", metalness: 0.85, roughness: 0.34, anisotropy: 0.2 } },
  ecoat: { name: "Cathodic e-coat, grey", grade: "S235JR", look: { color: "#4b4f53", metalness: 0.1, roughness: 0.42, clearcoat: 0.2 } },
  paint: { name: "Metallic basecoat and clear coat, deep red", grade: "S235JR", look: { color: "#7a1a20", metalness: 0.55, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.04 } },
};
const fascia: Material = { ...BODY.paint, name: "Painted polypropylene fascia", grade: "ABS" };
const trimBlack: Material = { name: "Black textured polypropylene trim", grade: "ABS", look: { color: "#141516", metalness: 0, roughness: 0.6 } };
const alloy: Material = { name: "Painted cast aluminium wheel", grade: "6061-T6", look: { color: "#bfc3c7", metalness: 0.85, roughness: 0.22, clearcoat: 0.6 } };
const seatCloth: Material = { name: "Seat fabric over foam", look: { color: "#2b2d30", metalness: 0, roughness: 0.92 } };
const dash: Material = { name: "Grained instrument-panel skin", grade: "ABS", look: { color: "#2f3236", metalness: 0, roughness: 0.7 } };
export const headlampLens: Material = { name: "Headlamp lens (clear polycarbonate over a chrome reflector)", grade: "PC", look: { color: "#e9eef2", metalness: 0.4, roughness: 0.05, clearcoat: 1, emissive: "#f4f6ff", emissiveIntensity: 0.2 } };
export const tailLens: Material = { name: "Tail lamp lens (red polycarbonate)", grade: "PC", look: { color: "#a3121a", metalness: 0.1, roughness: 0.08, clearcoat: 1, emissive: "#b3121a", emissiveIntensity: 0.2, opacity: 0.92 } };

export const SEDAN = (() => {
  const L = 4915, W = 1839, H = 1445, wheelbase = 2824, front = 960, track = 1580, tyre = 669;
  const xf = L / 2 - front;
  return { L, W, H, wheelbase, track, tyre, xf, xr: xf - wheelbase, axleZ: tyre / 2, arch: 380 };
})();
const S = SEDAN;
/** A crowned skin section across y at x: half width `hw`, its top `z` at the edges and `crown` higher on the centre line, `t` thick. */
const skin = (x: number, hw: number, z: number, crown = 20, t = 22) => ({ frame: X([x, 0, 0]), loop: corners([[-hw, z - t, 6], [hw, z - t, 6], [hw, z, 10], [0, z + crown], [-hw, z, 10]]) });
/** The door openings along the body: front edge x1, rear edge x0. */
export const FRONT_DOOR = { x0: -180, x1: 1060 };
export const REAR_DOOR = { x0: -1330, x1: -230 };
const yz = (pts: number[][]) => pts.map(([x, z, r]) => [z, x, r ?? 0]);
/** A loop on a Y frame from side-view points (x, z, r?): Y frames sketch in (z, x). */
const side = (pts: number[][]) => corners(yz(pts));

/**
 * The lower body's cross-sections, front to back: [x, half width at the sill, half width at the shoulder, sill z, top z].
 * Between them the body is lofted, so its plan and its sides curve as a car's do.
 */
const STATIONS: number[][] = [
  [2440, 700, 640, 300, 560], [2330, 840, 790, 260, 700], [2050, 905, 870, 250, 780], [1500, 915, 890, 240, 850],
  [1080, 919, 900, 220, 960], [0, 919, 905, 220, 995], [-1350, 919, 900, 220, 1010], [-1900, 905, 880, 250, 1030],
  [-2280, 860, 830, 290, 1010], [-2440, 720, 680, 380, 900],
];
const section = (half: number, shoulder: number, z0: number, z1: number, inset = 0): Loop => {
  const a = half - inset, b = shoulder - inset, lo = z0 + inset, hi = z1 - inset * 0.5, r = Math.min(110, (hi - lo) / 3);
  return corners([[-a + 30, lo, 40], [a - 30, lo, 40], [a, lo + 120, 60], [b, hi, r], [-b, hi, r], [-a, lo + 120, 60]]);
};

/** The underbody: floor pan, sills, tunnel, rails, crossmembers, the front strut towers and the firewall. */
export function underbody(id: string, m: Material, tag?: string): Solid[] {
  const hw = S.W / 2 - 60;
  // The body's build tag (its bar code and body number), on the firewall's front, read at each station.
  const tags = tag ? [decal(`${id}_tag`, "Body tag", tag, [200, 100], block([1180, 1182], [0, 200], [600, 700], 0, "x"))] : [];
  return [...tags, solid(id, "Underbody", m, [
    extrude(Z([0, 0, 220]), corners([[2150, -480, 80], [2150, 480, 80], [1150, hw - 120, 60], [-1600, hw, 60], [-2300, hw - 80, 120], [-2300, -hw + 80, 120], [-1600, -hw, 60], [1150, -hw + 120, 60]]), [0, 4]),
    extrude(X([-1350, 0, 0]), corners([[-140, 222, 20], [140, 222, 20], [95, 420, 30], [-95, 420, 30]]), [0, 2450]),
    ...[-1, 1].flatMap((s): Leaf[] => [
      block([-1650, 1150], s > 0 ? [hw - 110, hw] : [-hw, -hw + 110], [220, 380], 30, "x"),
      block([1100, 2400], s > 0 ? [440, 560] : [-560, -440], [300, 460], 25, "x"),
      block([-2350, -1500], s > 0 ? [430, 560] : [-560, -430], [280, 420], 25, "x"),
      revolve([S.xf - 40, s * 620, 680], [0, 0, 1], [[0, 0], [0, 190, 10], [100, 150, 20], [140, 80, 10], [140, 0]]),
    ]),
    ...[1050, 300, -600, -1550].map((x) => block([x - 50, x + 50], [-hw + 100, hw - 100], [224, 300], 15, "y")),
    extrude(Y([0, -hw + 120, 0]), side([[1060, 224], [1180, 224], [1180, 880], [1080, 960], [1020, 960]]), [0, 2 * hw - 240]),
    block([2380, 2440], [-660, 660], [360, 500], 25, "y"),
    // The wheelhouses: the floor, its sills and crossmembers are open over each wheel.
    ...[S.xf, S.xr].flatMap((x) => [1, -1].map((s) => cut(extrude(Y([0, s > 0 ? 600 : -S.W, 0]), circle(S.axleZ, x, S.arch), [0, S.W - 600])))),
  ])];
}

/** The body's shell: its sides and ends lofted through the stations, hollow, open at the top, its door openings and arches cut. */
export function bodyShell(id: string, m: Material): Solid[] {
  const outer = STATIONS.map(([x, a, b, z0, z1]) => ({ frame: X([x, 0, 0]), loop: section(a, b, z0, z1) }));
  // The inside: 30 mm in from the skin, its top above the shell's, so the shell is a tub the hood, roof and decklid close.
  const inner = STATIONS.slice(1, -1).map(([x, a, b, z0]) => ({ frame: X([x, 0, 0]), loop: section(a - 30, b - 30, z0 + 25, 1300) }));
  const doors = [FRONT_DOOR, REAR_DOOR].map((d) => cut(extrude(Y([0, -S.W, 0]), side([[d.x1 - 12, 400, 40], [d.x1 - 12, 1100], [d.x0 + 12, 1100], [d.x0 + 12, 400, 40]]), [0, 2 * S.W])));
  const arches = [S.xf, S.xr].map((x) => cut(extrude(Y([0, -S.W, 0]), circle(S.axleZ, x, S.arch), [0, 2 * S.W])));
  return [solid(id, "Body shell", m, [loft(outer), cut(loft(inner)), ...doors, ...arches])];
}

/** The greenhouse: the roof, and the A, B and C pillars on each side; the cowl and the parcel shelf across. */
export function greenhouse(id: string, m: Material): Solid[] {
  const rw = S.W / 2 - 175;
  const pillars: Leaf[] = [-1, 1].flatMap((s): Leaf[] => [
    // The A pillar: a flat band from the cowl up to the roof, its section 70 mm in side view.
    extrude(Y([0, s > 0 ? rw - 55 : -rw - 5, 0]), side([[1060, 960], [1120, 985], [300, 1385], [240, 1370]]), [0, 60]),
    extrude(Y([0, s > 0 ? rw - 50 : -rw - 10, 0]), side([[-150, 1000], [-150, 1390], [-250, 1392], [-250, 1000]]), [0, 60]),
    extrude(Y([0, s > 0 ? rw - 60 : -rw, 0]), side([[-1030, 1385], [-1300, 1380], [-1720, 1045], [-1450, 1015]]), [0, 60]),
  ]);
  return [solid(id, "Roof and pillars", m, [
    loft([skin(280, rw - 10, 1392, 18, 26), skin(0, rw + 10, 1412, 28, 26), skin(-650, rw + 10, 1417, 28, 26), skin(-1060, rw - 20, 1380, 18, 26)]),
    ...pillars,
    extrude(Y([0, -rw, 0]), side([[1180, 900], [1080, 975], [1000, 1005], [1000, 955], [1180, 870]]), [0, 2 * rw]),
    extrude(Y([0, -rw, 0]), side([[-1380, 1010], [-1720, 1045], [-1720, 1000], [-1380, 980]]), [0, 2 * rw]),
  ])];
}

/** A side door at `y0` (its inner face), 60 mm deep: the outer panel to the beltline, its window frame above, a handle. */
export function door(id: string, which: "front" | "rear", m: Material, y0: number): Solid[] {
  const d = which === "front" ? FRONT_DOOR : REAR_DOOR, out = y0 > 0 ? 1 : -1;
  const outline = which === "front"
    ? [[d.x1, 400, 30], [d.x1, 1000], [280, 1372], [d.x0, 1386], [d.x0, 400, 30]]
    : [[d.x1, 400, 30], [d.x1, 1386], [-1030, 1380], [d.x0, 1065], [d.x0, 400, 30]];
  const glass = which === "front" ? [[1000, 1020], [300, 1345], [-130, 1356], [-130, 1020]] : [[-280, 1020], [-280, 1356], [-1020, 1350], [-1280, 1075], [-1280, 1020]];
  const face = out > 0 ? y0 + 60 : y0;
  return [
    solid(id, `${which === "front" ? "Front" : "Rear"} door`, m, [
      extrude(Y([0, y0, 0]), side(outline), [0, 60], [side(glass)]),
      ...(which === "rear" ? [cut(extrude(Y([0, y0 - 1, 0]), circle(S.axleZ, S.xr, S.arch + 10), [0, 62]))] : []),
      extrude(Y([0, out > 0 ? face : face - 4, 0]), side([[d.x1 - 20, 835], [d.x0 + 20, 848], [d.x0 + 20, 860], [d.x1 - 20, 847]]), [0, 4]),
    ]),
    solid(`${id}_handle`, "Door handle", trimBlack, [block([d.x0 + 70, d.x0 + 230], out > 0 ? [face, face + 16] : [face - 16, face], [880, 912], 12, "y")]),
  ];
}
/** The hood: a crowned skin lofted from the cowl to the nose, narrowing as the fenders do. */
export const hood = (id: string, m: Material): Solid[] =>
  [solid(id, "Hood", m, [loft([skin(1190, 845, 885, 25), skin(1500, 845, 850, 25), skin(2050, 825, 790, 22), skin(2335, 735, 712, 16)])])];
/** The decklid: a crowned skin lofted from the back light to the tail. */
export const decklid = (id: string, m: Material): Solid[] =>
  [solid(id, "Decklid", m, [loft([skin(-1730, 835, 1035, 18), skin(-2000, 825, 1030, 18), skin(-2290, 770, 1012, 14)])])];

/** The glazing: windscreen, back light and the side glass, laminated and tinted. */
export function glazing(id: string): Solid[] {
  const rw = S.W / 2 - 175, g = M.tintedWindow;
  const slope = (a: number[], b: number[], half: number): Leaf => {
    const u: V3 = [0, 1, 0], v: V3 = [b[0] - a[0], 0, b[1] - a[1]], len = Math.hypot(v[0], v[2]);
    return extrude(frame([a[0], 0, a[1]], u, v), rect(0, len / 2, 2 * half, len), [-3, 3]);
  };
  return [solid(id, "Glazing", g, [
    slope([1050, 978], [275, 1370], rw - 10), slope([-1050, 1372], [-1700, 1040], rw - 30),
    ...[-1, 1].flatMap((s): Leaf[] => [FRONT_DOOR, REAR_DOOR].map((d) => {
      const pts = d === FRONT_DOOR ? [[1000, 1020], [300, 1345], [-130, 1356], [-130, 1020]] : [[-280, 1020], [-280, 1356], [-1020, 1350], [-1280, 1075], [-1280, 1020]];
      return extrude(Y([0, s * (S.W / 2 - 32) - 2, 0]), side(pts), [0, 4]);
    })),
  ])];
}
/** The trim of a finished body: fascias, grille, lamps. */
export function trim(id: string): Solid[] {
  return [
    solid(`${id}_front_fascia`, "Front fascia", fascia, [extrude(X([2440, 0, 0]), corners([[-690, 305, 60], [690, 305, 60], [690, 555, 60], [-690, 555, 60]]), [0, 30])]),
    solid(`${id}_rear_fascia`, "Rear fascia", fascia, [extrude(X([-2470, 0, 0]), corners([[-700, 390, 60], [700, 390, 60], [700, 700, 60], [-700, 700, 60]]), [0, 30])]),
    solid(`${id}_grille`, "Grille", trimBlack, [extrude(X([2470, 0, 0]), corners([[-560, 340, 40], [560, 340, 40], [500, 540, 40], [-500, 540, 40]]), [0, 16], [corners([[-530, 360], [530, 360], [480, 525], [-480, 525]])]),
      ...[0, 1, 2, 3].map((i) => block([2472, 2482], [-520 + i * 8, 520 - i * 8], [375 + i * 40, 388 + i * 40], 4, "y"))]),
    ...[-1, 1].flatMap((s) => [
      solid(`${id}_headlamp_${s > 0 ? "left" : "right"}`, "Headlamp", headlampLens, [extrude(Y([0, s > 0 ? 470 : -870, 0]), side([[2440, 590, 30], [2390, 700, 30], [2150, 760, 40], [2190, 680, 30]]), [0, 400])]),
      solid(`${id}_tail_${s > 0 ? "left" : "right"}`, "Tail lamp", tailLens, [extrude(Y([0, s > 0 ? 450 : -880, 0]), side([[-2450, 820, 20], [-2420, 900, 20], [-2150, 1000, 30], [-2180, 900, 30]]), [0, 430])]),
    ]),
  ];
}

/** A 235/45 R18 tyre on an 18 × 8 alloy wheel, its axis along y through `at`, `side` the way its face looks (+1 left). */
export function carWheel(id: string, at: V3, side = 1): Solid[] {
  const R = S.tyre / 2, bead = 228.6, half = 117.5, o: V3 = [at[0], at[1] - half, at[2]], s = side;
  // The five spokes and the hub as one outline (one feature, so a rack of wheels builds quickly).
  const star: number[][] = [];
  for (let i = 0; i < 5; i++) {
    const a = (2 * Math.PI * i) / 5, pt = (r: number, da: number) => [at[2] + r * Math.sin(a + da), at[0] + r * Math.cos(a + da)];
    star.push(pt(85, -0.36), pt(205, -0.15), pt(205, 0.15), pt(85, 0.36));
  }
  const spokes: Leaf[] = [extrude(Y([0, at[1] + s * 40 - 15, 0]), corners(star), [0, 30])];
  return [
    solid(`${id}_tyre`, "Tyre 235/45 R18", M.tyre, [revolve(o, [0, 1, 0], [[0, bead], [12, R - 40, 30], [30, R, 20], [2 * half - 30, R, 20], [2 * half - 12, R - 40, 30], [2 * half, bead]], [0, 0, 1])]),
    solid(`${id}_rim`, "Alloy wheel 18 × 8", alloy, [
      revolve([at[0], at[1] - 101, at[2]], [0, 1, 0], [[0, bead - 22], [0, bead + 10], [14, bead + 10], [18, bead - 8], [185, bead - 8], [188, bead + 10], [202, bead + 10], [202, bead - 22]], [0, 0, 1]),
      revolve([at[0], at[1] + s * 30 - 25, at[2]], [0, 1, 0], [[0, 0], [0, 95], [50, 95], [50, 0]], [0, 0, 1]),
      ...spokes,
    ]),
    // Five lug nuts on a 114.3 mm circle, on the hub's face.
    solid(`${id}_lugs`, "Lug nuts", M.chrome, [hexHeads("y", s > 0 ? at[1] + s * 30 + 25 : at[1] + s * 30 - 25, Array.from({ length: 5 }, (_, i) => { const a = (2 * Math.PI * i) / 5 + 0.6; return [at[2] + 57.15 * Math.sin(a), at[0] + 57.15 * Math.cos(a)]; }), 19, 14, s)]),
  ];
}

/** A front seat: cushion, backrest, headrest on its posts, and its rails; facing +x, its rails on z = 0. */
export function carSeat(id: string, width = 520): Solid[] {
  return [
    solid(id, "Front seat", seatCloth, [
      extrude(Y([0, -width / 2, 0]), side([[0, 120, 40], [520, 140, 60], [540, 260, 50], [40, 250, 40]]), [0, width]),
      extrude(Y([0, -width / 2 + 15, 0]), side([[10, 230, 40], [150, 240, 30], [10, 820, 60], [-120, 800, 50]]), [0, width - 30]),
      extrude(Y([0, -130, 0]), side([[-50, 860, 40], [80, 870, 40], [50, 1050, 50], [-70, 1040, 40]]), [0, 260]),
    ]),
    solid(`${id}_frame`, "Seat frame and rails", M.graphite, [
      ...[-1, 1].map((s) => block([-60, 600], s > 0 ? [width / 2 - 60, width / 2 - 30] : [-width / 2 + 30, -width / 2 + 60], [0, 120], 10, "x")),
      ...[-80, 80].map((y) => rod([-12, y, 790], [-12, y, 870], 14)),
    ]),
  ];
}

/** A cockpit module: the instrument panel's moulding over its cross-car beam, the screen, the column and the wheel; its back on x = 0. */
export function cockpit(id: string, width = 1480): Solid[] {
  return [
    solid(id, "Instrument panel", dash, [
      extrude(Y([0, -width / 2, 0]), side([[0, 0, 40], [200, 60, 60], [520, 300, 120], [560, 420, 60], [300, 440, 60], [60, 360, 80], [-20, 160, 40]]), [0, width]),
      // The cluster's hood over the column, the centre stack, and the air vents cut into its face.
      block([160, 420], [240, 500], [400, 500], 40),
      block([120, 300], [-170, 170], [150, 420], 20, "y"),
      ...[[-560, -420], [-130, -30], [30, 130], [420, 560]].map(([a, b]) => cut(block([60, 200], [a, b], [330, 370], 6, "y"))),
      cut(block([10, 40], [-620, -180], [170, 175], 0, "y")),
    ]),
    solid(`${id}_trim`, "Instrument panel trim strip", M.aluminium, [block([280, 300], [-width / 2 + 40, width / 2 - 40], [380, 392], 4, "y")]),
    solid(`${id}_beam`, "Cross-car beam", M.steel, [rod([150, -width / 2 + 20, 200], [150, width / 2 - 20, 200], 60)]),
    solid(`${id}_screen`, "Centre screen", M.screen, [block([250, 262], [-150, 150], [422, 552], 12, "y")]),
    ...steeringWheel(`${id}_wheel`, [60, 370, 260], [-260, 370, 430], 370),
  ];
}

// ---- cranes ---------------------------------------------------------------------------------------------------------
/** An I-beam along x from x0 to x1, its bottom flange's underside at `zb`, centred on y = 0. */
export function ibeam(id: string, name: string, [x0, x1]: [number, number], zb: number, d: number, b: number, tw: number, tf: number, m: Material = M.trafficYellow): Solid {
  return solid(id, name, m, [extrude(X([x0, 0, 0]), corners([[-b / 2, zb], [b / 2, zb], [b / 2, zb + tf], [tw / 2, zb + tf], [tw / 2, zb + d - tf], [b / 2, zb + d - tf], [b / 2, zb + d], [-b / 2, zb + d], [-b / 2, zb + d - tf], [-tw / 2, zb + d - tf], [-tw / 2, zb + tf], [-b / 2, zb + tf]]), [0, x1 - x0])]);
}
/** A push trolley on a beam's bottom flange at (x, 0, z): two side plates and four flanged wheels. */
export function trolley(id: string, x: number, z: number, gap = 150): Solid[] {
  return [
    solid(id, "Beam trolley", M.anthracite, [
      ...[-1, 1].map((s) => extrude(Y([0, s > 0 ? gap / 2 : -gap / 2 - 10, 0]), side([[x - 110, z - 120, 20], [x + 110, z - 120, 20], [x + 110, z + 40, 30], [x - 110, z + 40, 30]]), [0, 10])),
      block([x - 30, x + 30], [-gap / 2, gap / 2], [z - 125, z - 85], 8, "y"),
    ]),
    solid(`${id}_wheels`, "Trolley wheels", M.steel, [-1, 1].flatMap((s) => [-70, 70].map((dx) => revolve([x + dx, s * 64 - 14, z + 22], [0, 1, 0], [[0, 0], [0, 36], [4, 40], [24, 40], [28, 32], [28, 0]], [0, 0, 1])))),
  ];
}
/** An electric chain hoist hung at (x, 0, z): its motor and gearbox, chain bag, and the pendant on its cable. */
export function hoist(id: string, x: number, z: number): Solid[] {
  return [
    solid(id, "Electric chain hoist", M.trafficYellow, [
      revolve([x - 210, 0, z - 230], [1, 0, 0], [[0, 0], [0, 95, 8], [30, 110, 10], [390, 110, 10], [420, 95, 8], [420, 0]]),
      block([x - 90, x + 90], [-80, 80], [z - 360, z - 130], 30, "x"),
      block([x - 20, x + 20], [-25, 25], [z - 140, z], 10, "y"),
    ]),
    solid(`${id}_bag`, "Chain bag", M.graphite, [revolve([x + 150, 0, z - 540], [0, 0, 1], [[0, 0], [0, 70], [200, 85], [210, 0]])]),
    solid(`${id}_pendant`, "Pendant", M.trafficYellow, [revolve([x, 60, z - 1310], [0, 0, 1], [[0, 0], [0, 38, 6], [220, 38, 10], [230, 0]]), rod([x, 60, z - 1095], [x, 60, z - 360], 10)]),
  ];
}
/** The hook block at (x, 0, z) (the block's base), a forged hook below and `chain` of load chain above it. */
export function hookBlock(id: string, x: number, z: number, chain: number): Solid[] {
  return [
    solid(id, "Hook block", M.trafficYellow, [
      revolve([x, 0, z], [0, 0, 1], [[0, 0], [0, 45], [30, 55, 6], [120, 55, 6], [140, 30], [140, 0]]),
      extrude(Y([0, -11, 0]), corners(yz([[x - 14, z + 20], [x + 14, z + 20], [x + 14, z - 60], [x + 45, z - 95], [x + 60, z - 150], [x + 42, z - 192], [x, z - 210], [x - 42, z - 192], [x - 60, z - 150], [x - 55, z - 118], [x - 30, z - 120], [x - 28, z - 150], [x - 20, z - 170], [x, z - 178], [x + 20, z - 170], [x + 28, z - 150], [x + 20, z - 128], [x - 14, z - 100]])), [0, 22]),
    ]),
    solid(`${id}_chain`, "Load chain, 6.3 mm grade 80", M.zinc, chainLinks(x, 0, z + 200 + chain, z + 120)),
  ];
}

// ---- racks ----------------------------------------------------------------------------------------------------------
/**
 * A returnable steel rack L × W × H: 60 mm square-tube posts with stacking cups, top and bottom frames, a base with
 * fork pockets across, a deck, and shelf rails at `levels`; its origin on the floor at its centre, x its length.
 */
export function rackFrame(id: string, L: number, W: number, H: number, levels: number[] = [], m: Material = M.anthracite): Solid[] {
  const post = 60, xs = [-L / 2 + post / 2, L / 2 - post / 2], ys = [-W / 2 + post / 2, W / 2 - post / 2];
  const posts: Leaf[] = xs.flatMap((x) => ys.flatMap((y): Leaf[] => [block([x - 30, x + 30], [y - 30, y + 30], [140, H], 4), cut(block([x - 26, x + 26], [y - 26, y + 26], [H - 60, H + 1], 2))]));
  const rails: Leaf[] = [170, H - 30, ...levels].flatMap((z) => ys.map((y) => block([-L / 2 + 55, L / 2 - 55], [y - 25, y + 25], [z - 25, z + 25], 3, "x")));
  const ends: Leaf[] = [170, H - 30].flatMap((z) => xs.map((x) => block([x - 25, x + 25], [-W / 2 + 55, W / 2 - 55], [z - 25, z + 25], 3, "y")));
  const pockets: Leaf[] = [-1, 1].flatMap((s): Leaf[] => [extrude(Y([0, -W / 2, 0]), rect(150, s * L / 4, 100, 220, 8), [0, W], [rect(150, s * L / 4, 80, 190, 4)])]);
  const deck: Leaf[] = [-0.3, 0, 0.3].map((k) => block([-L / 2 + 55, L / 2 - 55], [k * W - 25, k * W + 25], [205, 255], 3, "x"));
  return [
    solid(id, "Rack frame", m, [...posts, ...rails, ...ends, ...pockets, ...deck]),
    solid(`${id}_cups`, "Stacking cups and feet", M.zinc, xs.flatMap((x) => ys.flatMap((y): Leaf[] => [revolve([x, y, H - 5], [0, 0, 1], [[0, 34], [0, 42], [60, 42], [60, 34]]), revolve([x, y, 0], [0, 0, 1], [[0, 0], [0, 30], [150, 30], [150, 0]])]))),
  ];
}
/** A retainer bar across a rack's front: a 40 mm tube on two arms, hinged at (0, y, z) and lying back over the rack. */
export function retainer(id: string, L: number, y: number, z: number, arm: number): Solid[] {
  return [solid(id, "Retainer bar", M.trafficYellow, [
    block([-L / 2, L / 2], [y + arm - 20, y + arm + 20], [z - 20, z + 20], 6, "x"),
    ...[-1, 1].map((s) => block([s * (L / 2 - 20) - 18, s * (L / 2 - 20) + 18], [y, y + arm], [z - 18, z + 18], 6, "y")),
    ...[-1, 1].map((s) => revolve([s * (L / 2 - 20) - 25, y, z], [1, 0, 0], [[0, 0], [0, 25], [50, 25], [50, 0]], [0, 0, 1])),
  ])];
}
/** A rubber dunnage comb along x at (0, y, z): `n` notches `pitch` apart holding panels upright. */
export function comb(id: string, n: number, pitch: number, y: number, z: number, notch = 40): Solid {
  const pts: number[][] = [[-n * pitch / 2, z], [n * pitch / 2, z], [n * pitch / 2, z + 70]];
  for (let i = n - 1; i >= 0; i--) { const c = -n * pitch / 2 + pitch * (i + 0.5); pts.push([c + notch, z + 70], [c + notch / 2, z + 25], [c - notch / 2, z + 25], [c - notch, z + 70]); }
  pts.push([-n * pitch / 2, z + 70]);
  return solid(id, "Dunnage comb", M.rubber, [extrude(Y([0, y - 40, 0]), corners(yz(pts)), [0, 80])]);
}
/**
 * A rack's placard on its base's front, below what it holds: 100 mm high and as wide as fits a whole number of times
 * between its left post's edge and the origin (a label's corner on a whole multiple of its size, kit/decals.tsx).
 */
export function rackLabel(svg: string, L: number, W: number, decal: (id: string, name: string, svg: string, size: [number, number], leaf: Leaf) => Solid): Solid {
  const x0 = -L / 2, w = -x0 / Math.max(1, Math.round(-x0 / 380));
  return decal("label", "Rack placard", svg, [w, 100], block([x0, x0 + w], [-W / 2 - 2, -W / 2], [200, 300], 0, "y"));
}
/** A rack frame's colliders: its base, its four posts and its top frame (boxes are colliders, never what is drawn). */
export function rackColliders(L: number, W: number, H: number): number[][][] {
  const xs = [-L / 2, L / 2 - 60], ys = [-W / 2, W / 2 - 60];
  return [[[-L / 2, L / 2], [-W / 2, W / 2], [0, 255]], ...xs.flatMap((x) => ys.map((y) => [[x, x + 60], [y, y + 60], [255, H]])), ...ys.map((y) => [[-L / 2, L / 2], [y, y + 60], [H - 60, H]])];
}
/** What every returnable rack of the line says: its load, its fork pockets, its retainer and the parts it holds. */
export function rackDevice(o: { L: number; W: number; H: number; payload: number; holds: { kind: string; at: number[]; size: number[] }[]; joint: string; partBasis: Record<string, unknown>; notes: string }) {
  return {
    notes: o.notes,
    channels: [{ id: "sensors", dir: "out", medium: "records", format: "json-records", sense: [{ field: `${o.joint}_open`, joint: { name: o.joint, above: 0.1 } }] }],
    machine: {
      ratings: { payload_kg: o.payload, stack_kg: o.payload * 3 },
      service: [
        { id: "fork-access", kind: "load", center_mm: [0, -o.W / 2 - 900, 150], size_mm: [o.L, 1800, 300] },
        { id: "picking", kind: "operator", center_mm: [0, -o.W / 2 - 450, 900], size_mm: [o.L, 900, 1800] },
      ],
      affordances: [
        { id: "fork-pockets", kind: "dock", at_mm: [0, -o.W / 2, 150], facing_deg: 90, size_mm: [o.L / 2 + 220, 1, 100] },
        { id: o.joint, kind: "grasp", at_mm: [0, -o.W / 2, o.H], facing_deg: 90, size_mm: [o.L - 140, 40, 40] },
        ...o.holds.map((h, i) => ({ id: `${h.kind}-${i + 1}`, kind: "unload", at_mm: h.at, facing_deg: 90, size_mm: h.size })),
      ],
      tasks: [
        { id: "store", verb: "store", channel: "rack", inputs: [o.holds[0]?.kind ?? "part"], seconds: 2 },
        { id: "pick", verb: "pick", channel: "rack", outputs: [o.holds[0]?.kind ?? "part"], seconds: 6 },
      ],
      basis: {
        "ratings.payload_kg": { basis: "inferred", how: "the parts it holds and their dunnage, with margin; returnable racks are made to each plant's parts, so no catalogue rating applies" },
        "ratings.stack_kg": { basis: "inferred", how: "three full racks stacked on it by their cups" },
        "dimensions_mm": { basis: "inferred", how: "a frame of 60 mm square tube sized round its parts, with fork pockets across; not read from a maker's drawing" },
        "ratings.mass_kg": { basis: "inferred", how: "the frame's tube at steel's density over its length, and its parts' published masses" },
        ...o.partBasis,
      },
    },
  };
}


// ---- fasteners, chain, hose ---------------------------------------------------------------------------------------------
/** A hexagon `s` across flats centred on (u, v) of a sketch. */
const hexagon = (u: number, v: number, s: number) => corners(Array.from({ length: 6 }, (_, i) => { const a = (Math.PI / 3) * i, r = s / Math.sqrt(3); return [u + r * Math.cos(a), v + r * Math.sin(a)]; }));
/**
 * Hex heads (or nuts) on one face, one feature: `axis` the face's normal ('x', 'y' or 'z'), `at` where the face is
 * along it, `centres` the heads' (u, v) in that frame's sketch axes (X: (y, z); Y: (z, x); Z: (x, y)), `s` across flats
 * (17 mm: an M10), `h` its height, `dir` the way the heads stand out (+1 or −1).
 */
export function hexHeads(axis: "x" | "y" | "z", at: number, centres: number[][], s = 17, h = 7, dir = 1): Leaf {
  const o: V3 = axis === "x" ? [at, 0, 0] : axis === "y" ? [0, at, 0] : [0, 0, at];
  const f = axis === "x" ? X(o) : axis === "y" ? Y(o) : Z(o), [first, ...rest] = centres.map(([u, v]) => hexagon(u, v, s));
  return extrude(f, first, dir > 0 ? [0, h] : [-h, 0], rest);
}
/**
 * A hanging load chain from z0 down to z1 at (x, y): links of round steel (`d` thick, `pitch` inside length; a 6.3 mm
 * grade 80 hoist chain is 19.1 mm pitch), alternate links turned a quarter, two features in all.
 */
export function chainLinks(x: number, y: number, z0: number, z1: number, d = 6.3, pitch = 19.1): Leaf[] {
  const n = Math.max(2, Math.floor((z0 - z1) / pitch)), w = 3.4 * d, len = pitch + 2 * d;
  const loops = (k: number, u0: number) => {
    const out: Loop[] = [];
    for (let i = k; i < n; i += 2) {
      const zc = z0 - pitch * (i + 0.5);
      out.push(rect(u0, zc, w, len, w / 2 - 0.1), rect(u0, zc, w - 2 * d, pitch, (w - 2 * d) / 2 - 0.1));
    }
    return out;
  };
  const a = loops(0, y), b = loops(1, x);
  return [extrude(X([x - d / 2, 0, 0]), a[0], [0, d], a.slice(1)), extrude({ o: [0, y + d / 2, 0], u: [1, 0, 0], v: [0, 0, 1] }, b[0], [0, d], b.slice(1))];
}

// ---- the sedan at its stages, as a machine ---------------------------------------------------------------------------
export type Stage = "underbody" | "in-white" | "painted" | "trimmed";
const STAGE_NAME: Record<Stage, string> = { underbody: "Car body: underbody", "in-white": "Car body: body in white", painted: "Car body: painted body", trimmed: "Car body: trimmed body" };
const CLOSURES = (S2 = S) => [
  { id: "door_front_left", which: "front" as const, d: FRONT_DOOR, s: 1 }, { id: "door_front_right", which: "front" as const, d: FRONT_DOOR, s: -1 },
  { id: "door_rear_left", which: "rear" as const, d: REAR_DOOR, s: 1 }, { id: "door_rear_right", which: "rear" as const, d: REAR_DOOR, s: -1 },
].map((c) => ({ ...c, y0: c.s > 0 ? S2.W / 2 - 60 : -S2.W / 2 }));

/** The sedan at `stage`: its bodies and links; its closures hinged on the `closures` channel, opening `open` degrees. */
export function sedanMachine(stage: Stage, open = 68) {
  const m = stage === "in-white" ? BODY.white : stage === "underbody" ? BODY.white : BODY.paint;
  const ub = underbody("underbody", m, `cloud://home/user-commandagi/global/devices/car-body-${stage}/decals/body-tag.svg`);
  if (stage === "underbody")
    return { name: STAGE_NAME[stage], bodies: [...ub, ...bodyStands("stands")], links: [{ node: "underbody", bodies: [...ub.map((b) => b.id), "stands"], mass_kg: 150, colliders: [[[-2350, 2440], [-860, 860], [220, 500]], [[S.xf - 260, S.xf + 180], [-810, 810], [450, 880]]] }] };
  const shell = [...bodyShell("body", m), ...greenhouse("greenhouse", m)];
  const trimmed = stage === "trimmed";
  const extra = trimmed ? [...glazing("glazing"), ...trim("trim"),
    ...[S.xf, S.xr].flatMap((x, i) => [1, -1].flatMap((s) => carWheel(`wheel_${i ? "rear" : "front"}_${s > 0 ? "left" : "right"}`, [x, s * (S.track / 2), S.axleZ], s))),
    ...placedSeat("seat_driver", [-250, 410, 245]), ...placedSeat("seat_passenger", [-250, -410, 245]),
    // Each wheel turns on a spindle: the front ones on knuckles reaching the front rails, the rear on trailing arms to the sills.
    solid("suspension", "Suspension arms and spindles", M.graphite, [-1, 1].flatMap((s): Leaf[] => [tube([[S.xf, s * 820, S.axleZ], [S.xf, s * 555, S.axleZ]], 50), tube([[S.xr, s * 820, S.axleZ], [S.xr, s * 765, S.axleZ], [-900, s * 765, S.axleZ]], 50, 30)])),
    ...shift(cockpit("cockpit"), [440, 0, 560])] : [];
  // A body with no wheels stands on four stands at its jacking points, as a skid or a buck holds it.
  const stands = trimmed ? [] : bodyStands("stands");
  const fixed = [...ub, ...shell, ...extra, ...stands];
  const doors = CLOSURES().map((c) => ({ c, bodies: door(c.id, c.which, m, c.y0) }));
  const hd = hood("hood", m), dl = decklid("decklid", m);
  const doorMass = (w: string) => (trimmed ? (w === "front" ? 29.5 : 23.7) : w === "front" ? 16.4 : 13);
  return {
    name: STAGE_NAME[stage],
    bodies: [...fixed, ...doors.flatMap((d) => d.bodies), ...hd, ...dl],
    tool: { node: "hood", at: [2300, 0, 720] },
    links: [
      { node: "underbody", bodies: fixed.map((b) => b.id), mass_kg: trimmed ? 328 + 8 + 38 + 25 + 4 * 21 + 2 * 27 + 32 : stage === "painted" ? 336 : 328,
        colliders: [[[-2440, 2440], [-S.W / 2, S.W / 2], [220, 1000]], [[-1700, 1060], [-760, 760], [1000, S.H]], ...(trimmed ? [[[S.xf - 335, S.xf + 335], [-S.track / 2 - 118, S.track / 2 + 118], [0, S.tyre]], [[S.xr - 335, S.xr + 335], [-S.track / 2 - 118, S.track / 2 + 118], [0, S.tyre]]] : [])] },
      ...doors.map(({ c }) => ({ node: c.id, parent: "underbody", bodies: [c.id, `${c.id}_handle`], mass_kg: doorMass(c.which), colliders: [[[c.d.x0, c.d.x1], [c.y0, c.y0 + 60], [400, 1385]]],
        joint: { name: c.id, channel: "closures", type: "revolute", axis: [0, 0, -c.s], origin: [c.d.x1 - 10, c.s * (S.W / 2 - 30), 700], range: [0, open], speed: 45 } })),
      { node: "hood", parent: "underbody", bodies: ["hood"], mass_kg: 17.9, colliders: [[[1950, 2340], [-S.W / 2 + 70, S.W / 2 - 70], [710, 790]], [[1185, 1950], [-S.W / 2 + 70, S.W / 2 - 70], [805, 885]]],
        joint: { name: "hood", channel: "closures", type: "revolute", axis: [0, -1, 0], origin: [1185, 0, 880], range: [0, 55], speed: 30 } },
      { node: "decklid", parent: "underbody", bodies: ["decklid"], mass_kg: 10, colliders: [[[-2290, -1725], [-S.W / 2 + 90, S.W / 2 - 90], [1000, 1030]], [[-2420, -2290], [-S.W / 2 + 90, S.W / 2 - 90], [890, 1010]]],
        joint: { name: "decklid", channel: "closures", type: "revolute", axis: [0, 1, 0], origin: [-1725, 0, 1020], range: [0, 70], speed: 30 } },
    ],
  };
}
const placedSeat = (id: string, at: V3): Solid[] => shift(carSeat(id), at);
const shift = (bodies: Solid[], at: V3): Solid[] => bodies.map((b) => ({ ...b, leaves: b.leaves.map((l) => moveLeaf(l, at)) }));
/** Four stands at the body's jacking points under its sills: a foot, a column and a rubber pad. */
export const bodyStands = (id: string): Solid[] => [solid(id, "Body stands", M.anthracite, [-1300, 1000].flatMap((x) => [-1, 1].map((s) => revolve([x, s * 805, 0], [0, 0, 1], [[0, 0], [0, 120], [20, 120], [30, 30], [200, 30], [200, 50], [220, 50], [220, 0]]))))];
function moveLeaf(l: Leaf, at: V3): Leaf {
  const P = (p: V3): V3 => [p[0] + at[0], p[1] + at[1], p[2] + at[2]];
  if (l.k === "extrude") return { ...l, frame: { ...l.frame, o: P(l.frame.o) } };
  if (l.k === "revolve") return { ...l, o: P(l.o) };
  if (l.k === "tube") return { ...l, points: l.points.map(P) };
  return { ...l, sections: l.sections.map((s) => ({ ...s, frame: { ...s.frame, o: P(s.frame.o) } })) };
}

/** The parts of the sedan at `stage` that are fitted into or onto each other (docs/devices.md § structure). */
export function sedanFits(stage: Stage): string[][] {
  if (stage === "underbody") return [["underbody_tag", "underbody", "the tag is stuck to the firewall"]];
  const fits = [
    ["underbody", "body", "the body side is welded to the underbody's sills, floor and wheelhouses"],
    ["underbody", "greenhouse", "the cowl is welded to the firewall's top"],
    ["body", "greenhouse", "the roof and pillars are welded to the body side"],
    ["body", "hood", "the hood closes onto its opening's flanges"],
    ["body", "decklid", "the decklid closes onto its opening's flanges"],
  ];
  if (stage !== "trimmed") return [...fits, ["stands", "underbody", "the stands' pads seat under the sills"]];
  const wheels = ["front_left", "front_right", "rear_left", "rear_right"].flatMap((w) => [[`wheel_${w}_tyre`, `wheel_${w}_rim`, "the tyre is mounted on its rim's bead seats"], [`wheel_${w}_rim`, `wheel_${w}_lugs`, "the lug nuts are run onto the hub's studs"]]);
  return [...fits, ...wheels,
    ["trim_headlamp*", "body", "each headlamp is set into its pocket in the front corner"], ["trim_headlamp*", "hood", "the hood closes over the headlamp's top"],
    ["trim_headlamp*", "trim_front_fascia", "the fascia closes round the headlamp"], ["trim_tail*", "body", "each tail lamp is set into its pocket in the rear corner"],
    ["trim_tail*", "decklid", "the decklid's edge closes over the tail lamp"], ["trim_tail*", "trim_rear_fascia", "the fascia closes under the tail lamp"],
    ["glazing", "body", "the glass is bonded into its openings' flanges"], ["glazing", "greenhouse", "the glass is bonded to the pillars"],
    ["cockpit", "cockpit_trim", "the trim strip is clipped into its groove"], ["cockpit", "cockpit_beam", "the cross-car beam runs inside the panel's moulding"],
    ["cockpit", "cockpit_wheel_column", "the steering column passes through the panel"], ["cockpit_wheel_column", "cockpit_wheel", "the wheel is splined onto the column"],
    ["cockpit_wheel_column", "cockpit_wheel_hub", "the hub is splined onto the column"], ["cockpit_wheel", "cockpit_wheel_hub", "the hub is the wheel's centre"],
    ["cockpit_beam", "body", "the cross-car beam is bolted to the A-pillars"], ["cockpit", "body", "the panel's ends meet the A-pillars' trim"],
    ["suspension", "underbody", "the arms are bolted to the front rails and the sills"], ["suspension", "wheel_*", "each wheel's hub turns on its spindle"],
    ["seat_*", "underbody", "the seat rails are bolted down on the floor's crossmembers"],
    ["seat_driver", "seat_driver_frame", "the seat is bolted to its frame"], ["seat_passenger", "seat_passenger_frame", "the seat is bolted to its frame"],
  ];
}

/** What the sedan at `stage` says beside its model: its closures' sensing, its affordances and the basis of each value. */
export function sedanDevice(stage: Stage) {
  const closures = stage !== "underbody";
  const pub = (what: string) => ({ basis: "published", source: `2025 Toyota Camry product information: ${what}; ${CAMRY}`, date: "2026-11-21" });
  return {
    notes: `A mid-size sedan's body as it leaves ${({ underbody: "the underbody line: floor pan, sills, tunnel, rails, crossmembers, strut towers and firewall", "in-white": "the body shop: welded and bare, its doors, hood and decklid hung", painted: "the paint shop: e-coated, primed and painted, its closures hung", trimmed: "trim and final: glazed, its lamps and fascias fitted, on its wheels, its front seats and cockpit module in" } as Record<Stage, string>)[stage]}.${closures ? " Each door swings out on its front hinges, the hood lifts at its front and the decklid at its rear (the closures channel); the sensors channel reads each one open." : ""} Its outline is drawn to a 2025 Camry's published length, width, height, wheelbase, tracks and tyre size; its surfaces are this design's own, lofted through its cross-sections, not the maker's. No whole body in the Library is licensed for us (NVIDIA's SimReady holds separate panels and a frame under CC BY 4.0).`,
    channels: closures ? [{ id: "sensors", dir: "out", medium: "records", format: "json-records", sense: [...CLOSURES().map((c) => ({ field: `${c.id.replace("door_", "")}_open`, joint: { name: c.id, above: 0.1 } })), { field: "hood_open", joint: { name: "hood", above: 0.1 } }, { field: "decklid_open", joint: { name: "decklid", above: 0.1 } }] }] : [],
    machine: {
      ratings: { length_mm: S.L, width_mm: S.W, height_mm: stage === "underbody" ? 880 : S.H, wheelbase_mm: S.wheelbase },
      service: [{ id: "around", kind: "operator", center_mm: [0, 0, 900], size_mm: [S.L + 1600, S.W + 1600, 1800] }],
      affordances: [
        ...(closures ? CLOSURES().map((c) => ({ id: `${c.id.replace("door_", "").replace("_", "-")}-door-handle`, kind: "grasp", at_mm: [c.d.x0 + 150, c.s * (S.W / 2 + 10), 896], facing_deg: c.s > 0 ? -90 : 90, size_mm: [160, 16, 32] })) : []),
        ...(closures ? [{ id: "hood-edge", kind: "grasp", at_mm: [2320, 0, 715], facing_deg: 180, size_mm: [40, 1200, 30] }, { id: "decklid-edge", kind: "grasp", at_mm: [-2400, 0, 905], facing_deg: 0, size_mm: [40, 1200, 30] }] : []),
        { id: "lift-points", kind: "dock", at_mm: [0, 0, 220], size_mm: [2400, 1400, 1] },
        ...(stage === "painted" ? [{ id: "cockpit-opening", kind: "load", at_mm: [600, S.W / 2, 800], facing_deg: -90, size_mm: [1240, 1, 600] }] : []),
        ...(stage === "trimmed" ? [{ id: "driver-seat", kind: "sit", at_mm: [-50, 370, 620], facing_deg: 0, size_mm: [500, 500, 1] }] : []),
      ],
      tasks: closures ? [{ id: "open-closures", verb: "track", channel: "closures", outputs: ["body-open"], seconds: 2 }, { id: "close-closures", verb: "track", channel: "closures", inputs: ["body-open"], seconds: 2 }] : [],
      basis: {
        "ratings.length_mm": pub("length 4915 mm"), "ratings.width_mm": pub("width 1839 mm"),
        "ratings.height_mm": stage === "underbody" ? { basis: "inferred", how: "the underbody's height to the strut towers' tops" } : pub("height 1445 mm"),
        "ratings.wheelbase_mm": pub("wheelbase 2824 mm; tracks 1580 and 1595 mm; tyres P235/45 R18 on XLE and SE"),
        "model.surfaces": { basis: "inferred", how: "the cross-sections, the greenhouse and the closures' outlines are this design's, drawn between the published numbers" },
        "ratings.mass_kg": { basis: "inferred", how: `the NHTSA lightweighting study's 2011 Accord baseline: a 328 kg body in white, doors 58.99 kg (front pair) and 47.46 kg (rear pair), hood 17.89 kg, instrument panel 31.9 kg, front seats 45.7 kg the pair; ${EDAG}` },
      },
    },
  };
}
