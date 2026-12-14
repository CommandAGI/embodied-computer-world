// cell: the machining cell around the G1's bench in g1-machine-tending.3d.tsx, what a person sees and nothing the
// physics needs (the task's bench, nests, parts and tray are bodies of the task's own scene). A corner of a machine
// hall: its concrete slab with saw-cut joints, worn aisle paint, tyre scuffs and a coolant stain; a precast-plinth wall
// with conduit, socket boxes, a fused switch, a fire point and a first-aid station; a vertical machining centre of the
// Haas VF-2 class behind the robot with its operator's mat; a tool cabinet, a rolling tool chest with a toolbox,
// shelving with crates, a pedestal drill, a chip drum and a hand truck. Nothing stands within the robot's reach.
//
// Frame: the task's (mm): the robot's feet at the origin, facing +x; the bench's front edge at x = 150. The cell is
// laid out for a camera at the robot's right front (−y), looking toward +y: the machine behind the robot, the wall
// behind the machine.
//
// Library models (CC0 1.0, Poly Haven, cloud://home/user-commandagi/assets/polyhaven/models/<name>/1k/<name>_1k.gltf):
// metal_tool_chest, metal_toolbox, drill_press_01, worn_metal_rack, plastic_crate_02, Barrel_02, hand_truck,
// power_box_01, industrial_wall_lamp, wall_clock, WetFloorSign_01, bench_vice_01, combination_wrench,
// adjustable_wrench, measuring_tape_01, oil_tin, lubricant_spray, clipboard. Machines and building parts are our own
// parametric B-rep: global/devices/<name>/model.3d.tsx and global/factories/library/building/<name>.3d.tsx.
import { LOOK, Parts, R, rect } from "../../factories/library/building/lib/parts.tsx";

const RAD = Math.PI / 180;
const qz = (deg: number) => [0, 0, R(Math.sin((deg * RAD) / 2) * 1e6) / 1e6, R(Math.cos((deg * RAD) / 2) * 1e6) / 1e6];
// A glTF is y up: turned up onto z, then `deg` about z.
const gltfUp = (deg: number) => {
  const a = (deg * Math.PI) / 360, s = Math.sin(a), c = Math.cos(a), h = Math.SQRT1_2;
  return [c * h, s * h, s * h, c * h].map((v) => R(v * 1e6) / 1e6);
};
const PH = (name: string) => `cloud://home/user-commandagi/assets/polyhaven/models/${name}/1k/${name}_1k.gltf`;

// The room: wall A's inner face at x = WX (to the left), wall B's at y = WY (behind the machine), and the slab.
const WX = -3600, WY = 3900, X0 = -3600, X1 = 4500, Y0 = -4200, Y1 = 3900;

const els: JSX.Element[] = [];
let n = 0;
const building = (file: string, name: string, at: number[], deg: number) =>
  els.push(<externalPart key={`b${n}`} id={`building${n++}`} name={name} fileName={`../../factories/library/building/${file}.3d.tsx`} importer="3d" placement={{ position: at.map(R), quaternion: qz(deg), scale: 1 }} operation="new" />);
const model = (name: string, label: string, at: number[], deg = 0, scale = 1) =>
  els.push(<externalPart key={`m${n}`} id={`${name.replace(/[^A-Za-z0-9]/g, "")}${n++}`} name={label} fileName={PH(name)} importer="gltf" placement={{ position: at.map(R), quaternion: gltfUp(deg), scale }} operation="new" />);
const machine = (id: string, name: string, device: string, at: number[], deg: number, inputs?: object) =>
  els.push(<unit key={id} id={id} name={name} device={`../../devices/${device}/definition.tsx`} position={at.map(R)} rotation={R(deg * RAD * 1e6) / 1e6} {...(inputs ? { inputs } : {})} />);

// ── the slab: power-floated concrete in 4.5 m panels, saw cuts filled, aisle paint worn through, scuffs, a stain ──────
const p = new Parts();
p.prism("slab", "Concrete floor slab", { o: [0, 0, -150], n: [0, 0, 1], x: [1, 0, 0] }, rect(X0, Y0, X1, Y1), 150, LOOK.floor);
// Saw cuts: 4 mm wide, every 4.5 m each way, a little off the room's lines (the slab was poured before the walls).
for (const x of [-2620, 1880])
  p.prism(`cutX${x}`, "Saw-cut joint, filled", { o: [0, 0, -2], n: [0, 0, 1], x: [1, 0, 0] }, rect(x - 2, Y0, x + 2, Y1), 2.6, LOOK.jointFiller);
for (const y of [-2410, 2090])
  p.prism(`cutY${y}`, "Saw-cut joint, filled", { o: [0, 0, -2], n: [0, 0, 1], x: [1, 0, 0] }, rect(X0, y - 2, X1, y + 2), 2.6, LOOK.jointFiller);
// The walkway's edge line in front of the machine, 75 mm traffic yellow, worn through where trucks cross it.
const WORN_YELLOW = { material: { ...LOOK.lineYellow.material, color: "#c9a23a", roughness: 0.7 } };
for (const [a, b] of [[-3500, -2350], [-2180, -820], [-640, 300], [470, 1720], [1860, 4400]])
  p.prism(`aisle${a}`, "Walkway line, worn", { o: [0, 0, 0], n: [0, 0, 1], x: [1, 0, 0] }, [[a, 655], [b, 660], [b, 733, 0], [a, 731]], 0.6, WORN_YELLOW);
// Tyre scuffs along the walkway: long smears of a pallet truck's wheels.
const SCUFF = { material: { preset: "custom", color: "#3e3c39", metalness: 0, roughness: 0.62, envIntensity: 0.8, opacity: 0.3 } };
for (const [k, [a, b, y, w]] of ([[-3400, 2600, 440, 70], [-2900, 3800, 160, 55], [-1400, 1900, 860, 40]] as const).entries())
  p.prism(`scuff${k}`, "Tyre scuff", { o: [0, 0, 0], n: [0, 0, 1], x: [1, 0, 0] }, [[a, y - w / 2], [(a + b) / 2, y - w / 2 + 18], [b, y - w / 4], [b, y + w / 4], [(a + b) / 2, y + w / 2 + 12], [a, y + w / 2]], 0.3, SCUFF);
// Coolant spread from the machine's doors, and a drip under the chip conveyor's end.
const STAIN = { material: { preset: "custom", color: "#4f4b44", metalness: 0, roughness: 0.15, envIntensity: 1, opacity: 0.4 } };
p.prism("stain0", "Coolant stain", { o: [0, 0, 0], n: [0, 0, 1], x: [1, 0, 0] }, [[-760, 1240, 120], [-260, 1190, 160], [180, 1300, 140], [90, 1470, 150], [-420, 1520, 130], [-800, 1420, 100]], 0.4, STAIN);
p.prism("stain1", "Oil drip", { o: [0, 0, 0], n: [0, 0, 1], x: [1, 0, 0] }, [[1240, 2160, 60], [1490, 2120, 70], [1540, 2300, 60], [1350, 2390, 50]], 0.4, STAIN);
// The machine operator's anti-fatigue mat: 1500 × 900, 14 mm, its edges bevelled, laid a little skew.
const MAT = { material: { preset: "rubber", color: "#1b1c1d", roughness: 0.86 } };
p.prism("mat", "Anti-fatigue mat", { o: [-420, 1000, 0], n: [0, 0, 1], x: [Math.cos(-3 * RAD), Math.sin(-3 * RAD), 0] }, rect(-750, -450, 750, 450, 30), 14, MAT);

// ── conduit on wall B: an EMT run at 2.6 m with straps, drops to socket boxes ─────────────────────────────────────────
const EMT = { material: { preset: "custom", color: "#b4b8ba", metalness: 0.85, roughness: 0.36, envIntensity: 1 } };
const BOX = { material: { preset: "custom", color: "#8f9392", metalness: 0.6, roughness: 0.48, envIntensity: 1 } };
const ay = WY - 22; // the conduit's axis, 22 mm off the wall's face
p.rod("emtRun", "EMT conduit run", [-3400, ay, 2600], [3600, ay, 2600], 12, EMT);
for (let x = -3200; x < 3600; x += 1200)
  p.prism(`strap${x}`, "Conduit strap", { o: [x, WY, 2600], n: [1, 0, 0], x: [0, -1, 0] }, [[0, -24], [10, -24], [10, -14], [36, -10, 8], [38, 0], [36, 10, 8], [10, 14], [10, 24], [0, 24]], 18, EMT, { symmetric: true });
for (const [x, z] of [[-2350, 1250], [-1250, 1250], [1500, 1250], [2700, 1500]]) {
  p.rod(`drop${x}`, "EMT conduit drop", [x, ay, 2600], [x, ay, z + 60], 10, EMT);
  // A cast socket box and its cover plate.
  p.prism(`socket${x}`, "Surface socket box", { o: [x, WY, z - 60], n: [0, -1, 0], x: [1, 0, 0] }, rect(-60, 0, 60, 120, 10), 54, BOX);
  p.prism(`plate${x}`, "Socket cover plate", { o: [x, WY - 54, z - 52], n: [0, -1, 0], x: [1, 0, 0] }, rect(-52, 0, 52, 104, 6), 4, LOOK.plasticGrey);
}

// ── building: two wall bays, a fire point, a first-aid station, overhead lights (their light is theirs) ─────────────
building("wall-bay", "Wall bay B", [X1, WY, 0], 180);
building("wall-bay", "Wall bay B, second", [X1 - 7500, WY, 0], 180);
building("wall-bay", "Wall bay A", [WX, WY, 0], -90);
building("fire-point", "Fire point", [-2900, WY, 0], 180);
building("first-aid-eyewash", "First-aid and eyewash station", [2150, WY, 0], 180);
for (const [x, y] of [[-1500, -300], [1900, -300], [-1500, 2700], [1900, 2700]])
  building("high-bay-led", "High-bay LED luminaire", [x, y, 4700], 0);

// ── machines: the VMC behind the robot, its front (−y) toward the bench; a tool cabinet beside it ─────────────────────
machine("vmc", "Vertical machining centre", "vertical-machining-center", [-350, 2550, 0], 0);
machine("tool-cabinet", "Tool cabinet", "tool-cabinet", [-2350, 3300, 0], 2);

// ── Poly Haven models: what a shop has stood about ───────────────────────────────────────────────────────────────────
model("metal_tool_chest", "Rolling tool chest", [-2050, 1650, 0], 18);
model("metal_toolbox", "Toolbox on the chest", [-2070, 1640, 652], 27);
model("drill_press_01", "Pedestal drill", [1900, 3450, 0], 176);
model("worn_metal_rack", "Shelving", [-3250, 1500, 0], 90);
model("plastic_crate_02", "Parts crate", [-3230, 1310, 380], 93);
model("plastic_crate_02", "Parts crate", [-3260, 1760, 380], 87);
model("plastic_crate_02", "Parts crate", [-3240, 1540, 1060], 91);
model("plastic_crate_02", "Parts crate, on the floor", [1150, 980, 0], 11);
model("plastic_crate_02", "Parts crate, stacked", [1170, 990, 254], 5);
model("Barrel_02", "Chip drum", [1750, 1900, 0], 20);
model("hand_truck", "Hand truck", [-2900, 400, 0], 120);
model("power_box_01", "Fused switch", [-1800, WY, 1300], 180);
model("industrial_wall_lamp", "Wall lamp", [700, WY, 2250], 180);
model("wall_clock", "Clock", [-900, WY, 2950], 180);
model("WetFloorSign_01", "Wet floor sign", [600, 1450, 0], 205);
// On the bench's far end and back, out of the robot's reach: a bench vise, a spray, a tape, spanners, an oil tin and
// the job sheet on a clipboard.
model("bench_vice_01", "Bench vise", [770, -790, 752], 180);
model("lubricant_spray", "Lubricant spray", [790, -560, 752], 0);
model("measuring_tape_01", "Tape measure", [560, -700, 752], 40);
model("combination_wrench", "Combination spanner", [700, 180, 754], 12);
model("adjustable_wrench", "Adjustable spanner", [610, 240, 754], -30);
model("oil_tin", "Oil tin", [790, 120, 752], 8);
model("clipboard", "Clipboard with the job sheet", [700, -60, 772], 100);

export default () => (
  <assembly name="Machining cell around the G1's bench">
    {p.els}
    {els}
    <slot name="lighting" value={{
      floor: { z: 0, reflect: true },
      bounds: { min: [X0, Y0, 0], max: [X1, Y1, 4900] },
      probes: [[0, -300, 1500], [-500, 1800, 1600]],
      exposure: { meterLux: 1100, whiteK: 4700 },
      haze: 0.0015,
      wear: { dust: 0.25, grime: 0.3, stains: 0.25, traffic: [[-3500, 450, 4400, 450, 900]] },
      luminaires: [
        { id: "vmc-worklight", at: [-350, 2550, 1950], aim: [0, 0, -1], lumens: 2600, cctK: 5600, size: [300, 120], shadows: false, distribution: { kind: "lambertian" } },
        { id: "window-key", at: [3600, -2600, 3000], aim: [-0.55, 0.55, -0.62], lumens: 14000, cctK: 5600, size: [1800, 1100], distribution: { kind: "lambertian" } },
      ],
    }} />
    <slot name="description" value="A corner of a machine hall around the G1's bench: a concrete slab with saw-cut joints, worn walkway paint, tyre scuffs and a coolant stain; a precast-plinth wall with conduit, socket boxes, a fused switch, a fire point and a first-aid station; a vertical machining centre with its operator's mat; a tool cabinet, a rolling tool chest, shelving with crates, a pedestal drill, a chip drum and a hand truck." />
  </assembly>
);
