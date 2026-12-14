// The test hall: an empty 60 × 120 m factory hall built from the building system (../library/building/), fully
// serviced (power, air, light, fire), to judge the building system and the lit interior against photographs of real
// modern halls (docs/factories.md § building). A design in code; its runs are simulated.
//
// The frame: millimetres, x along the hall (−60 m to 60 m), y across it (−30 m to 30 m), z up from the floor's top.
//
// The grid and the shell: 17 two-span portal frames 7.5 m apart (16 bays), eaves 10 m, ridge 13.1 m at 6°; insulated
// roof and wall panels; a roof light in every other roof bay; window bands high in the long walls; two 5 × 5 m
// sectional doors with personnel doors in the south wall and one in each gable.
//
// The floor: a 200 mm power-floated slab, ground and sealed, saw-cut into panels of 3.75 × 5 m (ACI 302.1R-15 and
// ACI 360R-10: contraction joints at 24 to 36 times the slab's thickness, a panel no longer than 1.5 times its width,
// cut a quarter of the slab's depth). Marked to ISO 3864 / ANSI Z535 colours as OSHA 1910.22 and 1910.176(a) ask
// (aisles kept clear and marked; lines 50 to 150 mm wide, here 100 mm): a 4 m two-way forklift aisle down the middle
// (two forklifts' widths and 0.9 m to spare, the usual 3.5 to 4 m of a counterbalanced truck's aisle), 1.2 m walkways
// beside the long walls, a zebra crossing, hatched keep-clear zones at the doors and the switchgear, and floor tape
// round a work zone.
//
// The light: 160 LED high bays (24 000 lm, 5000 K, 120°) on a 6 × 7.5 m grid, their lenses 9.5 m up: a mean of about
// 400 lx on the floor (EN 12464-1:2021: 300 lx for general industrial work, 500 for assembly; the bake says the mean it
// finds), and the daylight of a clear autumn morning through the roof lights and windows.
import { LOOK, Parts, R, rect } from "../library/building/lib/parts.tsx";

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
const south = (k: number) => (k === 3 || k === 12 ? "wall-bay-door" : k % 3 === 1 ? "wall-bay-window" : "wall-bay");
const north = (k: number) => (k % 3 === 1 ? "wall-bay-window" : "wall-bay");
for (let k = 0; k < BAYS; k++) {
  place(south(k), `South wall bay ${k + 1}`, [-L + k * BAY, -W, 0]);
  place(north(k), `North wall bay ${k + 1}`, [-L + (k + 1) * BAY, W, 0], q(0, 0, 1, Math.PI));
}
// Gables: eight 7.5 m bays across each end, turned to face in; the one in the middle of each a door.
for (let j = 0; j < 8; j++) {
  place(j === 3 ? "wall-bay-door" : "wall-bay", `West gable bay ${j + 1}`, [-L, W - j * BAY, 0], q(0, 0, 1, -Math.PI / 2));
  place(j === 4 ? "wall-bay-door" : j === 1 || j === 6 ? "wall-bay-dock" : "wall-bay", `East gable bay ${j + 1}`, [L, -W + j * BAY, 0], q(0, 0, 1, Math.PI / 2));
}
// The gables' triangles over the eaves: liner panels on the end frames, up to the roof.
const p = new Parts();
const ridge = EAVES + W * Math.tan(PITCH) + 200;
for (const [id, x, s] of [["gableW", -L, 1], ["gableE", L, -1]] as const)
  p.prism(id, "Gable panels", { o: [x - s * 300, 0, 0], n: [s, 0, 0], x: [0, s, 0] }, [[-W, EAVES], [W, EAVES], [0, ridge]], 100, LOOK.liner);

// ── the floor ───────────────────────────────────────────────────────────────────────────────────────────────────
// The slab and its panels: each saw cut is the 4 mm gap between two panels, filled to 3 mm under the top with a grey
// epoxy joint filler (what the gap shows: a thin line a little darker than the slab, as on a sealed floor).
p.prism("subslab", "Floor slab with its joint filler", { o: [0, 0, -200], n: [0, 0, 1], x: [1, 0, 0] }, rect(-L - 300, -W - 300, L + 300, W + 300), 197, LOOK.jointFiller);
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
// The forklift aisle: two yellow lines 4 m apart down the middle, broken at the frames' internal columns' islands.
paint("aisle", "Forklift aisle lines", [[-L + 2000, -2000 - LINE, L - 2000, -2000], [-L + 2000, 2000, L - 2000, 2000 + LINE]], LOOK.lineYellow);
// Walkways beside the long walls: 1.2 m, a yellow line and a white dashed edge.
paint("walkS", "Walkway line south", [[-L + 1500, -W + 2200, L - 1500, -W + 2200 + LINE]], LOOK.lineYellow);
paint("walkN", "Walkway line north", [[-L + 1500, W - 2200 - LINE, L - 1500, W - 2200]], LOOK.lineYellow);
// A zebra crossing over the aisle, opposite the south doors.
const zx = -L + 3 * BAY + 3000;
paint("zebra", "Pedestrian crossing", Array.from({ length: 7 }, (_, k) => [zx - 1500, -1900 + k * 600, zx + 1500, -1900 + k * 600 + 300] as [number, number, number, number]), LOOK.lineWhite);
// Hatched keep-clear zones inside the doors: yellow and black 45° stripes in a yellow frame.
for (const [id, x0, y0, w, d] of [["hatchS1", -L + 3 * BAY + 500, -W, 5000, 4000], ["hatchS2", -L + 12 * BAY + 500, -W, 5000, 4000]] as const) {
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
// Floor tape round a work zone (a 12 × 8 m cell to come), red and white corners.
const cell = { x0: 10000, y0: -24000, x1: 22000, y1: -16000 };
paint("tape", "Floor tape (work zone)", [[cell.x0, cell.y0, cell.x1, cell.y0 + 50], [cell.x0, cell.y1 - 50, cell.x1, cell.y1], [cell.x0, cell.y0, cell.x0 + 50, cell.y1], [cell.x1 - 50, cell.y0, cell.x1, cell.y1]], LOOK.lineYellow);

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
place("first-aid-eyewash", "First aid and eyewash, west", [-L + 3 * BAY - 2500, -W, 0]);
place("first-aid-eyewash", "First aid and eyewash, east", [-L + 12 * BAY - 2500, -W, 0]);
// Power: the main switchboard against the west gable, plug-in busways down the hall at 6 m, cable ladders at 7 m.
place("switchboard", "LV main switchboard", [-L + 700, -20000, 0], q(0, 0, 1, -Math.PI / 2));
for (const y of [-20000 + 400, -23200 - 400]) place("bollard", "Bollard", [-L + 1600, y, 0]);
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
// Protection: a guard on every internal column in the aisle, and a guarded cell round the taped work zone.
for (let k = 0; k <= BAYS; k++) place("column-guard", `Column guard ${k + 1}`, [-L + k * BAY, 0, 0]);
place("guard-fence", "Cell guarding", [cell.x0, cell.y1, 0]);

// Loading docks in the east gable: four dock positions (the machine library's dock door: leveler, door, seals, light),
// units of the hall placed in the dock bays' openings, their apron 48 in below the floor.
const docks: JSX.Element[] = [];
for (const j of [1, 6])
  for (const [k, x] of [[0, 1900], [1, 5600]] as const)
    docks.push(<unit id={`dock${j}${k}`} name={`Dock ${docks.length + 1}`} device="../../devices/dock-door/definition.tsx" position={[L + 300, -W + j * BAY + x, -1219.2]} rotation={0} />);
// A mezzanine at the west end of the north side, a station's incidentals beside the guarded cell, an andon board over
// the aisle.
place("mezzanine", "Mezzanine", [-45000, W - 2600 - 7500, 0]);
place("workstation-incidentals", "Station incidentals", [cell.x0 - 1800, cell.y1 - 2500, 0]);
place("andon-board", "Andon board", [16000, -2300, 4200]);

export default () => (
  <assembly name="Test hall, 60 × 120 m">
    {els}
    {docks}
    {p.els}
    <slot name="lighting" value={{
      floor: { z: 0, reflect: true },
      bounds: { min: [-L, -W, 0], max: [L, W, R(ridge)] },
      daylight: { sunAzimuthDeg: 160, sunElevationDeg: 28, sunLux: 60000, skyLux: 14000 },
      haze: 0.002,
      // A year of use: dust on the steel, grime at the walls' foot, a few stains, and the forklifts' two lanes worn.
      wear: { dust: 0.6, grime: 0.5, stains: 0.5, traffic: [[-L + 3000, -1000, L - 3000, -1000, 1800], [-L + 3000, 1000, L - 3000, 1000, 1800]] },
    }} />
    <slot name="description" value="An empty 60 × 120 m steel portal-frame factory hall, 10 m to the eaves, fully serviced: 160 LED high bays, roof lights, window bands, doors, a marked and jointed power-floated floor." />
  </assembly>
);
