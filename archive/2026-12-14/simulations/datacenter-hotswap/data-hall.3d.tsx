// data-hall: the data hall the hot-swap happens in (6.6 × 7.2 m, 4.2 m to the slab). Two rows of nine 42U cabinets
// face each other across a contained cold aisle: the cabinets are this folder's rack files (compute, storage, network,
// and A05, the one being serviced, its door open). Around them: a raised access floor of 600 mm tiles on pedestals
// (high-pressure laminate, cast aluminium airflow grates in front of the racks), the containment (a roof of opal
// polycarbonate on aluminium beams, sliding end doors, the north pair shut, the south pair open), wire basket trays
// and a yellow fibre runner on threaded-rod trapezes with cable bundles dropping into each cabinet's brush entries,
// linear LED luminaires, a sprinkler main, painted block walls, a KVM crash cart, and two Poly Haven models (CC0): a
// fire extinguisher and a power distribution box. Its frame is the scene's: the humanoid at the origin faces +x, the
// east row's door faces stand at x = 480.
import { Parts, rect, ZINC, ALU, GRATE, BASKET, INSIDE, CHROME, bundle, cable, CORD_BLACK, CORD_BLUE, CORD_GREY } from "./dc-kit.tsx";
import type { Body, Corner, V3 } from "./dc-kit.tsx";
import { cOutline, relief } from "../../factories/library/building/lib/parts.tsx";

export const HALL = { x: [-3720, 2880] as [number, number], y: [-3600, 3600] as [number, number], height: 4200 };
const [X0, X1] = HALL.x, [Y0, Y1] = HALL.y, H = HALL.height;
const EAST = 480, WEST = -1320, MID = (EAST + WEST) / 2, ROW_END = 2700;
const RACK_YS = [-2400, -1800, -1200, -600, 0, 600, 1200, 1800, 2400];
const EAST_KINDS = ["compute", "storage", "compute", "compute", "service", "compute", "storage", "compute", "network"];
const WEST_KINDS = ["compute", "compute", "storage", "compute", "compute", "network", "compute", "storage", "compute"];

const XY = (z0: number) => ({ o: [0, 0, z0] as V3, n: [0, 0, 1] as V3, x: [1, 0, 0] as V3 });
const YZ = (x0: number) => ({ o: [x0, 0, 0] as V3, n: [1, 0, 0] as V3, x: [0, 1, 0] as V3 });
const ZX = (y0: number) => ({ o: [0, y0, 0] as V3, n: [0, 1, 0] as V3, x: [0, 0, 1] as V3 });
const MAPS = "cloud://home/user-commandagi/global/simulations/datacenter-hotswap/maps";

// ── looks ───────────────────────────────────────────────────────────────────────────────────────────────────────────
/** High-pressure laminate on a steel-cased tile: anti-static light grey, a fine speckle; two batches a little apart. */
const HPL = (color: string): Body => ({ material: { preset: "custom", color, metalness: 0, roughness: 0.52, clearcoat: 0.12, clearcoatRoughness: 0.4, envIntensity: 1, texture: { kind: "grain", scale: 0.5, depth: 0.004 }, maps: relief("concrete_floor_02", [1800, 1800]) }, engineering: { material: "PLYWOOD" } });
const TILE_A = HPL("#9fa29f"), TILE_B = HPL("#989b98");
const TILE_EDGE: Body = { material: { preset: "custom", color: "#2c2d2e", metalness: 0, roughness: 0.6 } };
const PLENUM: Body = { material: { preset: "custom", color: "#4b4d4e", metalness: 0, roughness: 0.85, maps: relief("concrete_floor_02", [2000, 2000]) }, engineering: { material: "CONCRETE-DENSE" } };
const WALL: Body = { material: { preset: "custom", color: "#8d9092", metalness: 0, roughness: 0.82, envIntensity: 1, maps: relief("painted_plaster_wall", [2400, 2400]) }, engineering: { material: "CONCRETE-DENSE" } };
const SKIRT: Body = { material: { preset: "custom", color: "#3b3e41", metalness: 0.1, roughness: 0.55 } };
const SLAB: Body = { material: { preset: "custom", color: "#5a5d60", metalness: 0, roughness: 0.9, maps: relief("ceiling_interior", [1800, 1800]) } };
const OPAL: Body = { material: { preset: "pc", color: "#c9ced1", metalness: 0, roughness: 0.35, transmission: 0.55, thickness: 6, opacity: 0.85 }, engineering: { material: "PC" } };
const CLEAR: Body = { material: { preset: "glass", color: "#e6eef0", metalness: 0, roughness: 0.05, transmission: 0.92, opacity: 0.25, ior: 1.58, thickness: 6 }, engineering: { material: "PC" } };
const FIBER_YELLOW: Body = { material: { preset: "custom", color: "#e8b80f", metalness: 0, roughness: 0.42, clearcoat: 0.2 }, engineering: { material: "PVC-FLEX" } };
const SPRINKLER: Body = { material: { preset: "custom", color: "#a3281f", metalness: 0.2, roughness: 0.45 }, engineering: { material: "S235JR" } };
const HOUSING: Body = { material: { preset: "custom", color: "#e6e7e3", metalness: 0.2, roughness: 0.45 } };
const LENS: Body = { material: { preset: "pc", color: "#fbfbf7", roughness: 0.3, emissive: "#ffffff", emissiveIntensity: 14 }, engineering: { material: "PC" } };
const decal = (svg: string, size: [number, number]): Body => ({ material: { preset: "custom", color: "#ffffff", metalness: 0, roughness: 0.5, clearcoat: 0.2, maps: { color: `${MAPS}/${svg}`, size } } });

// Every id of the hall starts `hall_`, so a placing scene names all of it at once (its dynamics: scenery, no collider).
const p = new Parts();
p.prefix = "hall_";

// ── the raised floor ────────────────────────────────────────────────────────────────────────────────────────────────
p.prism("plenumFloor", "Sealed slab under the raised floor", XY(-470), rect(X0, Y0, X1, Y1), 20, PLENUM);
// Grates stand in front of each cabinet on both sides of the aisle (not where the humanoid stands). The tiles' grid is
// the cabinets': its lines on the rows' faces and half way between the cabinets' centres.
const GRATE_FRAME: Body = { material: { preset: "custom", color: "#a3a8ab", metalness: 0.8, roughness: 0.46 }, engineering: { material: "6061-T6" } };
const grate = (x0: number, y0: number) => (x0 === WEST || x0 === EAST - 600) && y0 >= -ROW_END && y0 < ROW_END && y0 !== -300;
const ys = [Y0, ...Array.from({ length: 12 }, (_, j) => -3300 + 600 * j)].filter((y) => y < Y1);
let n = 0;
for (let x0 = X0; x0 < X1; x0 += 600)
  ys.forEach((y0, j) => {
    const y1 = Math.min(ys[j + 1] ?? Y1, Y1), id = `tile${n++}`;
    if (grate(x0, y0)) {
      p.prism(id, "Airflow grate tile frame", XY(-32), rect(x0 + 1, y0 + 1, x0 + 599, y1 - 1, 1), 32, GRATE_FRAME, { holes: [rect(x0 + 26, y0 + 26, x0 + 574, y1 - 26, 3)] });
      p.prism(`${id}g`, "Cast aluminium airflow grate", XY(-28), rect(x0 + 26, y0 + 26, x0 + 574, y1 - 26), 26, GRATE);
      p.prism(`${id}d`, "Grate damper louvres", XY(-60), rect(x0 + 30, y0 + 30, x0 + 570, y1 - 30), 4, INSIDE);
    } else {
      p.prism(id, "Raised floor tile (HPL)", XY(-32), rect(x0 + 1.5, y0 + 1.5, x0 + 598.5, y1 - 1.5, 1), 31, (n + Math.round((x0 - X0) / 600)) % 2 ? TILE_A : TILE_B);
      p.prism(`${id}e`, "Tile edge trim", XY(-32), rect(x0 + 0.5, y0 + 0.5, x0 + 599.5, y1 - 0.5, 1.5), 31.6, TILE_EDGE, { holes: [rect(x0 + 1.5, y0 + 1.5, x0 + 598.5, y1 - 1.5, 1)] });
    }
  });
// Pedestals under the aisle (seen through its grates): a base plate, a tube, a threaded head.
for (let x = WEST; x <= EAST; x += 600)
  for (let y = -ROW_END; y <= ROW_END; y += 600) {
    const id = `ped${(x - WEST) / 600}_${(y + ROW_END) / 600}`;
    p.prism(`${id}b`, "Pedestal base plate", XY(-450), rect(x - 50, y - 50, x + 50, y + 50, 4), 3, ZINC);
    p.rod(`${id}t`, "Pedestal tube", [x, y, -447], [x, y, -55], 11, ZINC);
    p.prism(`${id}h`, "Pedestal head", XY(-55), rect(x - 45, y - 45, x + 45, y + 45, 4), 22, ZINC);
  }

// ── the walls, the slab ─────────────────────────────────────────────────────────────────────────────────────────────
p.prism("wallW", "West wall (painted blockwork)", YZ(X0 - 200), rect(Y0 - 200, -470, Y1 + 200, H), 200, WALL);
p.prism("wallE", "East wall (painted blockwork)", YZ(X1), rect(Y0 - 200, -470, Y1 + 200, H), 200, WALL);
p.prism("wallN", "North wall (painted blockwork)", ZX(Y1), rect(-470, X0, H, X1), 200, WALL);
p.prism("wallS", "South wall (painted blockwork)", ZX(Y0 - 200), rect(-470, X0, H, X1), 200, WALL);
p.prism("slab", "Soffit of the slab above", XY(H), rect(X0 - 200, Y0 - 200, X1 + 200, Y1 + 200), 200, SLAB);
p.prism("skirtW", "Skirting", YZ(X0), rect(Y0, 0, Y1, 100), 12, SKIRT);
p.prism("skirtE", "Skirting", YZ(X1 - 12), rect(Y0, 0, Y1, 100), 12, SKIRT);
p.prism("skirtN", "Skirting", ZX(Y1 - 12), rect(0, X0, 100, X1), 12, SKIRT);

// ── the cabinets ────────────────────────────────────────────────────────────────────────────────────────────────────
const racks: JSX.Element[] = [];
RACK_YS.forEach((y, k) => {
  racks.push(<externalPart id={`hall_rackA${k + 1}`} name={`Cabinet A${String(k + 1).padStart(2, "0")}`} fileName={`./rack-${EAST_KINDS[k]}.3d.tsx`} importer="3d" placement={{ position: [EAST, y, 0], quaternion: [0, 0, 0, 1], scale: 1 }} operation="new" />);
  racks.push(<externalPart id={`hall_rackB${k + 1}`} name={`Cabinet B${String(k + 1).padStart(2, "0")}`} fileName={`./rack-${WEST_KINDS[k]}.3d.tsx`} importer="3d" placement={{ position: [WEST, y, 0], quaternion: [0, 0, 1, 0], scale: 1 }} operation="new" />);
  // Their ID labels: on the door's top rail; A05's (its door open) on its base.
  const tag = (n: string) => `label-${n}${String(k + 1).padStart(2, "0")}.svg`;
  if (EAST_KINDS[k] === "service") p.prism(`labelA${k + 1}`, "Cabinet ID label", YZ(EAST + 9.2), rect(y + 100, 60, y + 200, 90), 0.6, decal(tag("A"), [100, 30]));
  else p.prism(`labelA${k + 1}`, "Cabinet ID label", YZ(EAST - 0.8), rect(y + 100, 1950, y + 200, 1980), 0.6, decal(tag("A"), [100, 30]));
  p.prism(`labelB${k + 1}`, "Cabinet ID label", YZ(WEST + 0.2), rect(y - 200, 1950, y - 100, 1980), 0.6, decal(tag("B"), [100, 30]));
});

// ── the cold-aisle containment ──────────────────────────────────────────────────────────────────────────────────────
for (const [k, x0] of [EAST, WEST - 60].entries())
  p.prism(`roofBeam${k}`, "Containment roof beam (aluminium extrusion)", XY(2000), rect(x0, -ROW_END, x0 + 60, ROW_END, 3), 60, ALU);
for (const [k, y] of [-ROW_END, -1800, -600, 600, 1800, ROW_END].entries())
  p.prism(`roofCross${k}`, "Containment roof cross beam", XY(2000), rect(WEST, y - 25, EAST, y + 25, 3), 60, ALU);
for (const [k, [ya, yb]] of ([[-ROW_END, -1800], [-1800, -600], [-600, 600], [600, 1800], [1800, ROW_END]] as const).entries())
  p.prism(`roofPanel${k}`, "Containment roof panel (opal polycarbonate)", XY(2052), rect(WEST, ya + 25, EAST, yb - 25), 6, OPAL);
// Linear LED luminaires under the roof, one to a bay.
for (const [k, y] of [-2250, -1200, 0, 1200, 2250].entries()) {
  p.prism(`aisleLum${k}`, "Linear LED luminaire housing", XY(1952), rect(MID - 45, y - 560, MID + 45, y + 560, 8), 46, HOUSING);
  p.prism(`aisleLens${k}`, "Linear LED luminaire diffuser", XY(1947), rect(MID - 36, y - 550, MID + 36, y + 550, 6), 5, LENS);
}
// The end doors: a frame of two posts and a header, two sliding leaves of clear polycarbonate in aluminium frames.
for (const [e, y] of ([["N", ROW_END], ["S", -ROW_END - 60]] as const)) {
  for (const [k, x0] of [WEST, EAST - 60].entries()) p.prism(`door${e}Post${k}`, "Door frame post", XY(0), rect(x0, y, x0 + 60, y + 60, 3), 2000, ALU);
  p.prism(`door${e}Track`, "Door track header", XY(1920), rect(WEST, y, EAST, y + 60, 3), 80, ALU);
  const leaves: [number, number][] = e === "N" ? [[WEST + 60, MID + 15], [MID - 15, EAST - 60]] : [[WEST - 840, WEST + 60], [EAST - 60, EAST + 840]];
  leaves.forEach(([xa, xb], k) => {
    const yl = e === "N" ? y + 8 + k * 22 : y - 30 - k * 22;
    p.prism(`leaf${e}${k}`, "Sliding door leaf frame", ZX(yl), rect(15, xa, 1915, xb, 4), 20, ALU, { holes: [rect(55, xa + 40, 1875, xb - 40, 3)] });
    p.prism(`leafGlass${e}${k}`, "Sliding door glazing", ZX(yl + 7), rect(50, xa + 35, 1880, xb - 35), 6, CLEAR);
    const hx = k === 0 ? xb - 70 : xa + 70;
    p.rod(`leafHandle${e}${k}`, "Door pull bar", [hx, yl - 32, 850], [hx, yl - 32, 1350], 12, { material: M_STEEL() });
    p.prism(`leafKick${e}${k}`, "Door kick plate", ZX(yl - 1), rect(15, xa + 2, 200, xb - 2, 2), 1, { material: M_STEEL() });
  });
}
p.prism("signCold", "Cold aisle sign", ZX(ROW_END - 1), rect(1440, -1200, 1600, -600), 0.8, decal("sign-cold-aisle.svg", [600, 160]));
// The row's end sign, hung on two chains above the open south door.
p.prism("signRow", "Row A sign", ZX(-ROW_END - 120), rect(2250, 400, 2400, 800), 4, decal("sign-row-a.svg", [400, 150]));
for (const [k, x] of [440, 760].entries()) p.rod(`signChain${k}`, "Sign chain", [x, -ROW_END - 118, 2400], [x, -ROW_END - 118, H], 2.5, CHROME);

// ── overhead: trapezes, basket trays, the fibre runner, the cable drops, the sprinkler main, the hall lights ─────────
const strut = cOutline(41, 41, 10, 2.5);
const trays: { x: number; z: number; w: number }[] = [{ x: EAST + 420, z: 2380, w: 300 }, { x: WEST - 420, z: 2380, w: 300 }];
for (const [k, t] of trays.entries()) {
  const [xa, xb] = [t.x - t.w / 2, t.x + t.w / 2];
  const u: Corner[] = [[t.z, xa], [t.z, xb], [t.z + 100, xb], [t.z + 100, xb - 4], [t.z + 4, xb - 4], [t.z + 4, xa + 4], [t.z + 100, xa + 4], [t.z + 100, xa]];
  p.prism(`tray${k}`, "Wire basket cable tray", ZX(Y0 + 150), u, Y1 - Y0 - 300, BASKET);
  bundle(p, `trayCab${k}`, "Cables in the tray", [[t.x - 60, Y0 + 160, t.z + 18], [t.x - 60, Y1 - 160, t.z + 18]], 9, 4.5, 30, [CORD_BLACK, CORD_GREY, CORD_BLUE], [1, 0, 0]);
  for (const [j, y] of [-3000, -1800, -600, 600, 1800, 3000].entries()) {
    p.prism(`strut${k}_${j}`, "Strut channel trapeze", YZ(xa - 80), strut.map(([a, b]) => [y + a - 20.5, t.z - 41 + b + 20.5] as Corner), t.w + 160, ZINC);
    for (const x of [xa - 50, xb + 50]) p.rod(`hanger${k}_${j}_${x}`, "Threaded hanger rod", [x, y, t.z - 41], [x, y, H], 5, ZINC);
  }
}
// The fibre runner over the east row, a yellow trough with a downspout into every other cabinet.
p.prism("runner", "Fibre runner (yellow PVC trough)", ZX(Y0 + 150), [[2700, 1160], [2700, 1460], [2800, 1460], [2800, 1456], [2704, 1456], [2704, 1164], [2800, 1164], [2800, 1160]], Y1 - Y0 - 300, FIBER_YELLOW);
for (const [j, y] of [-3000, -1800, -600, 600, 1800, 3000].entries()) for (const x of [1150, 1490]) p.rod(`runnerRod${j}_${x}`, "Threaded hanger rod", [x, y, 2690], [x, y, H], 5, ZINC);
for (const [j, y] of [-3000, -1800, -600, 600, 1800, 3000].entries()) p.prism(`runnerStrut${j}`, "Strut channel trapeze", YZ(1130), strut.map(([a, b]) => [y + a - 20.5, 2700 - 41 + b + 20.5] as Corner), 380, ZINC);
RACK_YS.forEach((y, k) => {
  // A loom of cables drops out of the east tray into each east cabinet's top brush, and out of the west tray into each west one.
  bundle(p, `dropA${k}`, "Cable drop", [[860, y - 60, 2402], [860, y + 140, 2402], [840, y + 180, 2200], [840, y + 180, 1992]], 7, 4, 0, [CORD_BLACK, CORD_BLUE, CORD_GREY], [1, 0, 0]);
  bundle(p, `dropB${k}`, "Cable drop", [[-1700, y + 60, 2402], [-1700, y - 140, 2402], [-1660, y - 180, 2200], [-1660, y - 180, 1992]], 7, 4, 0, [CORD_BLACK, CORD_BLUE, CORD_GREY], [1, 0, 0]);
  if (k % 2 === 0) cable(p, `spout${k}`, "Fibre downspout", [[1310, y - 300, 2700], [1310, y - 300, 2640], [1310, y - 180, 2420], [1310, y - 180, 1996]], 19, 90, FIBER_YELLOW);
});
// The sprinkler main and its pendant heads; the hall's linear luminaires over the trays.
p.rod("sprinklerMain", "Sprinkler main (red painted steel)", [MID, Y0 + 100, 3700], [MID, Y1 - 100, 3700], 30, SPRINKLER);
for (const [k, y] of [-2400, -800, 800, 2400].entries()) {
  p.rod(`sprDrop${k}`, "Sprinkler drop", [MID, y, 3420], [MID, y, 3700], 13, SPRINKLER);
  p.turned(`sprHead${k}`, "Pendant sprinkler head", [MID, y, 3380], [0, 0, 1], [[0, 0], [22, 0, 2], [22, 4], [7, 10], [7, 40], [0, 40]], { material: { preset: "brass", roughness: 0.35 } });
}
for (const x of [EAST + 420, WEST - 420, MID]) for (const [k, y] of [-2400, 0, 2400].entries()) {
  const id = `hallLum${Math.round(x)}_${k}`;
  p.prism(id, "Linear LED high-bay housing", XY(3400), rect(x - 60, y - 700, x + 60, y + 700, 10), 50, HOUSING);
  p.prism(`${id}L`, "High-bay diffuser", XY(3394), rect(x - 50, y - 690, x + 50, y + 690, 8), 6, LENS);
  for (const s of [-1, 1]) p.rod(`${id}w${s}`, "Luminaire suspension wire", [x, y + s * 600, 3450], [x, y + s * 600, H], 1.5, CHROME);
}

function M_STEEL() { return { preset: "stainless-steel", color: "#c4c8cc", metalness: 0.95, roughness: 0.3 }; }

const PH = (name: string) => `cloud://home/user-commandagi/assets/polyhaven/models/${name}/1k/${name}_1k.gltf`;
const gltfUp = (deg: number) => {
  const a = (deg * Math.PI) / 360, s = Math.sin(a), c = Math.cos(a), h = Math.SQRT1_2;
  return [c * h, s * h, s * h, c * h].map((v) => Math.round(v * 1e6) / 1e6);
};

/** The lit interior of the hall: its luminaires, exposure and wear (the `lighting` slot of whatever shows the hall). */
export const LIGHTING = {
        floor: { z: 0, reflect: true },
        bounds: { min: [X0, Y0, 0], max: [X1, Y1, H] },
        probes: [[MID, -1200, 1300], [MID, 1200, 1300], [EAST + 700, 0, 2600]],
        exposure: { meterLux: 1100, whiteK: 4300 },
        haze: 0.0015,
        wear: { dust: 0.05, grime: 0.05, stains: 0.03, traffic: [[MID, -2700, MID, 2700, 900]] },
        luminaires: [
          ...[-2250, -1200, 0, 1200, 2250].map((y, k) => ({ id: `aisle-${k}`, at: [MID, y, 1945], aim: [0, 0, -1], lumens: 5200, cctK: 4000, size: [72, 1100], shadows: k === 2, distribution: { kind: "lambertian" } })),
          ...[EAST + 420, WEST - 420].flatMap((x, i) => [-2400, 0, 2400].map((y, k) => ({ id: `hall-${i}-${k}`, at: [x, y, 3392], aim: [0, 0, -1], lumens: 9000, cctK: 4000, size: [100, 1380], shadows: false, distribution: { kind: "lambertian" } }))),
        ],
      };

/**
 * Everything of the hall, to be placed in a scene's own document: the scene's design holds the hall's features and its
 * cabinets' placements itself (one level of placed files, each cabinet file built once and drawn as instances). The
 * hall placed as one file inside a scene left the page's thread stuck building it (2026-11-30, three captures).
 */
export const hallElements = () => [
  ...p.els,
  ...racks,
    <externalPart id="hall_crashCart" name="KVM crash cart" fileName="./crash-cart.3d.tsx" importer="3d" placement={{ position: [-980, 1650, 0], quaternion: [0, 0, 0.130526, 0.991445], scale: 1 }} operation="new" />,
    // Poly Haven (polyhaven.com), CC0 1.0: "Korean Fire Extinguisher 01" and "Power Box 01", as the Library's mount holds them.
    <externalPart id="hall_extinguisher" name="Fire extinguisher (Poly Haven, CC0)" fileName={PH("korean_fire_extinguisher_01")} importer="gltf" placement={{ position: [-1900, Y1 - 150, 0], quaternion: gltfUp(180), scale: 1 }} operation="new" />,
    <externalPart id="hall_powerBox" name="Power distribution box (Poly Haven, CC0)" fileName={PH("power_box_01")} importer="gltf" placement={{ position: [-2500, Y1 - 40, 1300], quaternion: gltfUp(180), scale: 1 }} operation="new" />,
];

export default () => (
  <assembly name="Data hall 2: two rows of 42U cabinets, contained cold aisle">
    {hallElements()}
    <slot name="lighting" value={LIGHTING} />
    <slot
      name="description"
      value="A data hall with two facing rows of nine 42U cabinets (perforated steel doors, rails, 1U to 4U servers, storage enclosures, switches, patch panels, cable managers, blanking panels), a contained cold aisle with an opal roof and sliding end doors, a raised floor of laminate tiles and airflow grates on pedestals, wire basket trays and a fibre runner with cable drops, linear LED luminaires, a sprinkler main and a KVM crash cart."
    />
  </assembly>
);
