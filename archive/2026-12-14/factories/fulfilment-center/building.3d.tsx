// The fulfilment centre's building: a 60 × 120 m steel portal-frame hall of the building system (../library/building/,
// docs/factories.md § 7), as the test hall is built (../test-hall), with what a fulfilment centre's floor asks of it:
// twelve dock openings in the south wall (six receiving in bays 2 to 4, six shipping in bays 13 to 15), a sectional
// door and a personnel door between them, and the floor marked for its traffic. The facility places it
// (./fulfilment-center.3d.tsx); the dock doors themselves are units of its receiving and shipping zones.
//
// The frame: millimetres, x along the hall (−60 m to 60 m), y across it (−30 m to 30 m, the docks' wall at −30 m), z up
// from the floor's top, which is at the docks' height (48 in over the yard).
//
// The floor's traffic (OSHA 1910.176(a): aisles kept clear and marked; ISO 3864 colours, lines 100 mm): a 5 m two-way
// truck aisle along the dock wall's staging lanes (y −22 to −17), a 4 m reach-truck aisle down the reserve's east end
// (x −27 to −23), the AMRs' lane in front of the forward pick faces (y −10.4 to −12.4, marked blue-grey), a 1.2 m green
// walkway along the north wall, and zebra crossings where the walkways cross the truck aisles.
//
// The light and the services are the test hall's: 160 LED high bays (24 000 lm, 5000 K) on a 6 × 7.5 m grid, roof
// lights, window bands, sprinklers, busways, cable ladders, compressed air, supply ducts and eight HVLS fans.
import { LOOK, Parts, R, rect, upright } from "../library/building/lib/parts.tsx";

const L = 60000, W = 30000, BAY = 7500, BAYS = 16, EAVES = 10000;
const PITCH = (6 * Math.PI) / 180;
const LIB = "../library/building";
const q = (ax: number, ay: number, az: number, angle: number) => {
  const s = Math.sin(angle / 2);
  return [R(ax * s * 1e6) / 1e6, R(ay * s * 1e6) / 1e6, R(az * s * 1e6) / 1e6, R(Math.cos(angle / 2) * 1e6) / 1e6];
};
const mul = (a: number[], b: number[]) => [
  a[3]! * b[0]! + a[0]! * b[3]! + a[1]! * b[2]! - a[2]! * b[1]!,
  a[3]! * b[1]! - a[0]! * b[2]! + a[1]! * b[3]! + a[2]! * b[0]!,
  a[3]! * b[2]! + a[0]! * b[1]! - a[1]! * b[0]! + a[2]! * b[3]!,
  a[3]! * b[3]! - a[0]! * b[0]! - a[1]! * b[1]! - a[2]! * b[2]!,
].map((v) => R(v * 1e6) / 1e6);
const I = [0, 0, 0, 1];
const els: JSX.Element[] = [];
let n = 0;
const place = (file: string, name: string, position: number[], quaternion: number[] = I, inputs?: Record<string, number>) =>
  els.push(<externalPart id={`${file.replace(/[^a-z]/g, "")}${n++}`} name={name} fileName={`${LIB}/${file}.3d.tsx`} importer="3d" placement={{ position: position.map(R), quaternion, scale: 1 }} {...(inputs ? { inputs } : {})} operation="new" />);

// ── the structure and the envelope ──────────────────────────────────────────────────────────────────────────────
for (let k = 0; k <= BAYS; k++) place("portal-frame", `Frame ${k + 1}`, [-L + k * BAY, 0, 0]);
// Roof bays: the roof's frame (x along the hall, y up the slope from the wall line, z square to it) turned up by the
// pitch; the north side (+y) turned half a turn first. The liner's underside sits on the purlins over the rafters.
const zWall = EAVES - 300 * Math.tan(PITCH) + 200;
for (let k = 0; k < BAYS; k++) {
  const file = k % 2 === 1 ? "roof-bay-rooflight" : "roof-bay";
  place(file, `Roof bay ${k + 1} south`, [-L + k * BAY, -W, zWall], q(1, 0, 0, PITCH));
  place(file, `Roof bay ${k + 1} north`, [-L + (k + 1) * BAY, W, zWall], mul(q(0, 0, 1, Math.PI), q(1, 0, 0, PITCH)));
}
// Long walls: the wall's frame (x along it, y into the room) on the column line, the north wall turned half a turn.
const DOCK_BAYS = [1, 2, 3, 12, 13, 14];
const south = (k: number) => (DOCK_BAYS.includes(k) ? "wall-bay-dock" : k === 7 ? "wall-bay-door" : k % 3 === 1 ? "wall-bay-window" : "wall-bay");
const north = (k: number) => (k % 3 === 1 ? "wall-bay-window" : "wall-bay");
for (let k = 0; k < BAYS; k++) {
  place(south(k), `South wall bay ${k + 1}`, [-L + k * BAY, -W, 0]);
  place(north(k), `North wall bay ${k + 1}`, [-L + (k + 1) * BAY, W, 0], q(0, 0, 1, Math.PI));
}
// Gables: eight 7.5 m bays across each end, turned to face in; the one in the middle of each a door.
for (let j = 0; j < 8; j++) {
  place(j === 3 ? "wall-bay-door" : "wall-bay", `West gable bay ${j + 1}`, [-L, W - j * BAY, 0], q(0, 0, 1, -Math.PI / 2));
  place(j === 4 ? "wall-bay-door" : "wall-bay", `East gable bay ${j + 1}`, [L, -W + j * BAY, 0], q(0, 0, 1, Math.PI / 2));
}
// The gables' triangles over the eaves: liner panels on the end frames, up to the roof.
const p = new Parts();
const ridge = EAVES + W * Math.tan(PITCH) + 200;
for (const [id, x, s] of [["gableW", -L, 1], ["gableE", L, -1]] as const)
  p.prism(id, "Gable panels", { o: [x - s * 300, 0, 0], n: [s, 0, 0], x: [0, s, 0] }, [[-W, EAVES], [W, EAVES], [0, ridge]], 100, LOOK.liner);

// The dock wall's wear: a film over the liner and the plinth of the six dock bays, 2 mm in front of the liner's ribs,
// carrying what years beside the docks leave (./maps/wall-liner-film.png): the plinth's grimed foot and its rubs, each
// row of liner a coil's shade apart, grey runs from the joints. Between the door openings, and over them to 3 m.
const WALL_FILM = { material: { preset: "custom", color: "#ffffff", metalness: 0, roughness: 0.6, opacity: 0.6, envIntensity: 0.9, maps: { color: "cloud://home/user-commandagi/global/factories/fulfilment-center/maps/wall-liner-film.png", size: [3000, 3000] } } };
for (const k of DOCK_BAYS) {
  const x0 = -L + k * BAY, yf = -W - 187;
  for (const [a, b] of [[0, 650], [3150, 4350], [6850, BAY]] as const)
    p.prism(`wallFilm${k}_${a}`, "Dock wall wear", upright([0, yf, 0], [0, -1, 0]), rect(x0 + a + (a ? 0 : 160), 0, x0 + b - (b === BAY ? 160 : 0), 2800), 0.5, WALL_FILM as never);
  p.prism(`wallFilm${k}_top`, "Dock wall wear", upright([0, yf, 0], [0, -1, 0]), rect(x0 + 160, 2800, x0 + BAY - 160, 2990), 0.5, WALL_FILM as never);
}

// ── the floor ───────────────────────────────────────────────────────────────────────────────────────────────────
// The slab under the joints, and its panels over it: each saw cut is the 4 mm gap between two panels, 50 mm deep.
p.prism("subslab", "Floor slab (below the saw cuts)", { o: [0, 0, -200], n: [0, 0, 1], x: [1, 0, 0] }, rect(-L - 300, -W - 300, L + 300, W + 300), 150, LOOK.concrete);
const xs = [-L - 300, ...Array.from({ length: 31 }, (_, k) => -L + (k + 1) * 3750), L + 300];
const ys = [-W - 300, ...Array.from({ length: 11 }, (_, k) => -W + (k + 1) * 5000), W + 300];
// One feature per strip of panels across the hall: its sketch holds that strip's panels, which touch nothing.
for (let i = 0; i + 1 < xs.length; i++) {
  const [first, ...rest] = ys.slice(0, -1).map((y, j) => rect(xs[i]! + (i ? 2 : 0), y + (j ? 2 : 0), xs[i + 1]! - (i + 2 < xs.length ? 2 : 0), ys[j + 1]! - (j + 2 < ys.length ? 2 : 0)));
  p.prism(`slab${i}`, "Floor slab (power-floated, ground, sealed)", { o: [0, 0, -50], n: [0, 0, 1], x: [1, 0, 0] }, first!, 50, LOOK.floor, { holes: [] });
  rest.forEach((r, j) => p.prism(`slab${i}_${j}`, "Floor slab (power-floated, ground, sealed)", { o: [0, 0, -50], n: [0, 0, 1], x: [1, 0, 0] }, r, 50, LOOK.floor));
}

/** A convex polygon clipped to a convex one (Sutherland–Hodgman), both counter-clockwise. */
function clip(subject: [number, number][], by: [number, number][]): [number, number][] {
  let out = subject;
  for (let i = 0; i < by.length && out.length; i++) {
    const a = by[i]!, b = by[(i + 1) % by.length]!, input = out;
    out = [];
    const side = (p: [number, number]) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    for (let k = 0; k < input.length; k++) {
      const c = input[k]!, d = input[(k + 1) % input.length]!, sc = side(c), sd = side(d);
      if (sc >= 0) out.push(c);
      if ((sc >= 0) !== (sd >= 0)) {
        const t = sc / (sc - sd);
        out.push([c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t]);
      }
    }
  }
  return out.filter((p, k, all) => k === 0 || Math.hypot(p[0] - all[k - 1]![0], p[1] - all[k - 1]![1]) > 0.5);
}

// Floor markings: paint 1 mm thick, each group one body.
const paint = (id: string, name: string, rects: [number, number, number, number][], look: object) => {
  const [first, ...rest] = rects;
  p.prism(id, name, { o: [0, 0, 0], n: [0, 0, 1], x: [1, 0, 0] }, rect(...first!), 1, look as never);
  rest.forEach((r, k) => p.prism(`${id}_${k}`, name, { o: [0, 0, 0], n: [0, 0, 1], x: [1, 0, 0] }, rect(...r), 1, look as never));
};
const LINE = 100;
// The dock aisle along the staging lanes, 5 m and two-way: its two yellow lines, broken where the reserve's aisle meets it.
paint("dockAisle", "Dock aisle lines", [[-L + 1500, -22100, L - 1500, -22000], [-L + 1500, -17000, -27100, -16900], [-22900, -17000, L - 1500, -16900]], LOOK.lineYellow);
// The reserve's east aisle for the reach trucks, 4 m, from the dock aisle to the north walkway.
paint("reachAisle", "Reach-truck aisle lines", [[-27100, -16900, -27000, 27700], [-23000, -16900, -22900, 27700]], LOOK.lineYellow);
// The AMRs' lane in front of the forward pick faces and up to the pick stations: white edge lines.
paint("amrLane", "AMR lane lines", [[-22800, -12500, 9000, -12400], [-22800, -10500, -11000, -10400], [-9000, -10500, 9000, -10400], [9000, -12500, 9100, 7000], [11000, -12500, 11100, 7000]], LOOK.lineWhite);
// The walkway along the north wall: 1.2 m, a green edge (ISO 3864: a safe way).
paint("walkN", "Walkway line north", [[-L + 1500, W - 2200 - LINE, L - 1500, W - 2200]], LOOK.lineGreen);
paint("walkS", "Walkway line south", [[-22900, -29000, 28000, -28900]], LOOK.lineGreen);
// Zebra crossings where the north walkway crosses the reach-truck aisle and where the south walkway meets the dock aisle.
paint("zebraN", "Pedestrian crossing", Array.from({ length: 6 }, (_, k) => [-26900 + k * 650, 25000, -26600 + k * 650, 27600] as [number, number, number, number]), LOOK.lineWhite);
paint("zebraS", "Pedestrian crossing", Array.from({ length: 7 }, (_, k) => [24000, -21900 + k * 650, 27000, -21600 + k * 650] as [number, number, number, number]), LOOK.lineWhite);
// Hatched keep-clear zones: in front of the switchboard and the sectional door.
for (const [id, x0, y0, w, d] of [["hatchDoor", -L + 7 * BAY + 1250, -W, 5000, 3000], ["hatchSwitch", -L + 300, 20500, 2600, 3600]] as const) {
  paint(`${id}f`, "Keep-clear frame", [[x0, y0 + 300, x0 + w, y0 + 300 + LINE], [x0, y0 + d - LINE, x0 + w, y0 + d], [x0, y0 + 300, x0 + LINE, y0 + d], [x0 + w - LINE, y0 + 300, x0 + w, y0 + d]], LOOK.lineYellow);
  // Stripes at 45°, 200 mm wide every 400 mm, clipped to the frame's inside.
  const inside: [number, number][] = [[x0 + LINE, y0 + 300 + LINE], [x0 + w - LINE, y0 + 300 + LINE], [x0 + w - LINE, y0 + d - LINE], [x0 + LINE, y0 + d - LINE]];
  for (let s = 0; s * 400 < w + d; s++) {
    const u = x0 - d + s * 400;
    const band: [number, number][] = [[u, y0], [u + 200, y0], [u + 200 + d + 400, y0 + d + 400], [u + d + 400, y0 + d + 400]];
    const poly = clip(band, inside);
    if (poly.length >= 3) p.prism(`${id}s${s}`, "Keep-clear hatch", { o: [0, 0, 0], n: [0, 0, 1], x: [1, 0, 0] }, poly.map(([a, b]) => [R(a), R(b)] as [number, number]), 1, LOOK.lineYellow);
  }
}

// ── the luminaires ──────────────────────────────────────────────────────────────────────────────────────────────
const LENS = 9500;
/** The height of the purlins' underside over y (the roof's underside less a purlin's depth). */
const roofAt = (y: number) => zWall + (W - Math.abs(y)) * Math.tan(PITCH) - 200;
for (let k = 0; k < BAYS; k++)
  for (let j = 0; j < 10; j++) {
    const y = -W + 3000 + j * 6000, x = -L + k * BAY + BAY / 2;
    place("high-bay-led", `High bay ${k + 1}.${j + 1}`, [x, y, LENS], I, { hang: R(roofAt(y) - LENS - 188) });
  }

// ── the services: fire, power, air, ventilation ─────────────────────────────────────────────────────────────────
// Fire: a DN150 main along the ridge, branch lines down the slope every 3.75 m on both sides (NFPA 13 spacing, in the
// branch's file), a fire point at every other internal column and every 30 m of the long walls.
const deflector = (y: number) => roofAt(y) + 200 - 150;
p.rod("sprinklerMain", "Sprinkler main DN150", [-L + 300, 0, roofAt(0) - 100], [L - 300, 0, roofAt(0) - 100], 84, LOOK.sprinkler, 78);
for (let k = 0; k < BAYS * 2; k++) {
  const x = -L + 1875 + k * 3750;
  place("sprinkler-branch", `Sprinkler branch ${k + 1} south`, [x, -150, deflector(-150)], mul(q(1, 0, 0, PITCH), q(0, 0, 1, -Math.PI / 2)));
  place("sprinkler-branch", `Sprinkler branch ${k + 1} north`, [x, 150, deflector(150)], mul(q(1, 0, 0, -PITCH), q(0, 0, 1, Math.PI / 2)));
}
for (let k = 0; k <= BAYS; k += 2) place("fire-point", `Fire point, column ${k + 1}`, [-L + k * BAY + 400, -200, 0], q(0, 0, 1, Math.PI));
for (let k = 1; k < BAYS; k += 4) {
  place("fire-point", `Fire point, south wall ${k}`, [-L + k * BAY + 1500, -W, 0]);
  place("fire-point", `Fire point, north wall ${k}`, [-L + k * BAY + 1500, W, 0], q(0, 0, 1, Math.PI));
}
// Mount first-aid/eyewash stations on solid wall bays (bay 4 west, bay 11 east), never inside an open dock doorway.
place("first-aid-eyewash", "First aid and eyewash, west", [-L + 4 * BAY + 1400, -W, 0]);
place("first-aid-eyewash", "First aid and eyewash, east", [-L + 12 * BAY - 2500, -W, 0]);
// Power: the main switchboard against the west gable, plug-in busways down the hall at 6 m, cable ladders at 7 m.
place("switchboard", "LV main switchboard", [-L + 700, 22000, 0], q(0, 0, 1, -Math.PI / 2));
for (const y of [22000 + 400, 18800 - 400]) place("bollard", "Bollard", [-L + 1600, y, 0]);
for (let k = 0; k < BAYS; k++) {
  const x = -L + k * BAY;
  for (const y of [-18000, 18000]) place("busway", "Plug-in busway", [x, y, 6000]);
  for (const y of [-10000, 10000]) place("cable-tray", "Cable ladder", [x, y, 7200]);
  // Air: a ring main on the long walls' columns, a drop in every bay.
  place("air-header", "Compressed-air main, south", [x, -W + 900, 3800]);
  place("air-header", "Compressed-air main, north", [x + BAY, W - 900, 3800], q(0, 0, 1, Math.PI));
  // Ventilation: two supply ducts down the hall under the purlins.
  for (const y of [-14000, 14000]) place("duct-spiral", "Supply duct Ø800", [x, y, roofAt(y) - 900]);
}
for (const x of [-45000, -15000, 15000, 45000]) for (const y of [-7500, 7500]) place("hvls-fan", "HVLS fan", [x, y, roofAt(y) - 1500]);
// Protection: a guard on every internal column (the column line y = 0 runs in the reserve's flue and across the open floor):
// this hall's own, weathered and knocked about (./parts/column-guard.3d.tsx), every other one turned, so no two
// neighbours show the same dents.
for (let k = 0; k <= BAYS; k++)
  els.push(<externalPart id={`columnguard${n++}`} name={`Column guard ${k + 1}`} fileName="./parts/column-guard.3d.tsx" importer="3d" placement={{ position: [-L + k * BAY, 0, 0], quaternion: k % 2 ? q(0, 0, 1, Math.PI) : I, scale: 1 }} operation="new" />);
// The andon board over the pick stations' aisle.
place("andon-board", "Andon board", [2000, 3500, 4200]);

export default () => (
  <assembly name="Fulfilment centre building, 60 × 120 m">
    {els}
    {p.els}
    <slot name="lighting" value={{
      floor: { z: 0, reflect: true },
      bounds: { min: [-L, -W, 0], max: [L, W, R(ridge)] },
      daylight: { sunAzimuthDeg: 160, sunElevationDeg: 28, sunLux: 60000, skyLux: 14000 },
      haze: 0.002,
    }} />
    <slot name="description" value="A 60 × 120 m steel portal-frame hall for a fulfilment centre: twelve dock openings in the south wall, 160 LED high bays, roof lights, services, and a floor marked for its trucks, AMRs and walkways." />
  </assembly>
);
