// datacenter-hotswap: a Unitree G1 humanoid with Dex3-1 hands swaps a faulted hot-swap NVMe module in a data hall
// (./data-hall.3d.tsx, its features held in this document). Cabinet A05's door stands open and its slide-out shelf is
// pulled out, carrying a three-slot top-loading hot-swap cage (./slot-cage.3d.tsx): the two outer slots hold working
// modules (green LEDs) and the middle slot holds the faulted module (amber LED) on its edge connector between nylon
// card guides (2 mm clearance, 5 mm lead-in flare). The G1's right hand pulls the faulted module straight up clear of
// the cage and sets it upright on the right ESD cart; its left hand lifts the spare from the left ESD cart, carries it
// upright above the adjacent modules, lowers it cleanly into the middle slot guides, and seats it on the connector.
// Then the reverse, looping continuously. Every module, guide, shelf and cart is a real scene body; the G1 moves only by
// its joints' torques and real contacts. A simulation: nothing here is a record of a real hall.
import { hallElements, LIGHTING } from "./data-hall.3d.tsx";

const pl = (id: string, name: string, file: string, at: [number, number, number]) => (
  <externalPart id={id} name={name} fileName={`./${file}.3d.tsx`} importer="3d" placement={{ position: at, quaternion: [0, 0, 0, 1], scale: 1 }} operation="new" />
);

type Vec3 = [number, number, number];

// Top-loading three-slot hot-swap cage geometry (matches ./service.tsx `slots()`).
// Modules stand upright on their edge connector: 44 x 88 x 110 mm (x, y, z), half [22, 44, 55] mm.
function buildSlot() {
  const P = {
    shelfTop: 0.920,
    base: 0.020,
    seat: [0.36, 0, 0] as Vec3,
    half: [0.022, 0.044, 0.055] as Vec3,
    clear: 0.002,
    guide: 0.040,
    pad: 0.030,
    lip: 0.005,
    flare: 0.005,
    pitch: 0.110,
    rightCart: [0.28, -0.24, 0.860 + 0.055] as Vec3,
    leftCart: [0.28, 0.23, 0.860 + 0.055] as Vec3,
  };
  const z0 = P.shelfTop + P.base; // 0.940 m: connector face (module bottom when seated)
  P.seat = [P.seat[0], P.seat[1], z0 + P.half[2]]; // [0.36, 0, 0.995]
  const [hx, hy, hz] = P.half, c = P.clear, G = P.guide, f = P.flare, sx = P.seat[0], sy = P.seat[1];

  // Convex prism over [x0,x1] x [y0,y1] from z0 to z0+G whose top 10 mm flares outward by `f` on the inner face.
  const guide = (id: string, x0: number, x1: number, y0: number, y1: number, lean: [number, number]) => {
    const pts: Vec3[] = [];
    const top = z0 + G, cz = z0 + G / 2, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
      pts.push([x - cx, y - cy, z0 - cz], [x - cx, y - cy, top - 0.010 - cz]);
      const inner = (lean[0] && Math.sign(x - cx) === lean[0]) || (lean[1] && Math.sign(y - cy) === lean[1]);
      pts.push([
        x - cx - (inner && lean[0] ? lean[0] * f : 0),
        y - cy - (inner && lean[1] ? lean[1] * f : 0),
        top - cz,
      ]);
    }
    return { id, type: "fixed" as const, shape: { type: "hull" as const, points: pts }, at: [cx, cy, cz] as Vec3, friction: 0.12 };
  };

  // 8-corner convex hull for collider-only boxes drawn by ./slot-cage.3d.tsx (SceneShapes skips hulls).
  const boxHull = (a: number, b: number, d: number): Vec3[] => [
    [-a, -b, -d], [a, -b, -d], [a, b, -d], [-a, b, -d],
    [-a, -b, d], [a, -b, d], [a, b, d], [-a, b, d],
  ];

  const bodies: any[] = [
    // Cage floor, drawn by ./slot-cage.3d.tsx (id `slot-base`)
    { id: "slot-base", type: "fixed", shape: { type: "box", hx: 0.046, hy: 0.168, hz: P.base / 2 }, at: [sx, sy, P.shelfTop + P.base / 2], friction: 0.4, color: [0.11, 0.11, 0.12] },
    // Adjacent occupied modules in the two outer slots (real colliders so transit must clear them honestly; drawn by slot-cage.3d.tsx)
    { id: "slot-occ-l", type: "fixed", shape: { type: "hull", points: boxHull(hx, hy, hz) }, at: [sx, sy + P.pitch, z0 + hz], friction: 0.4 },
    { id: "slot-occ-r", type: "fixed", shape: { type: "hull", points: boxHull(hx, hy, hz) }, at: [sx, sy - P.pitch, z0 + hz], friction: 0.4 },
  ];
  for (const s of [1, -1]) {
    const e = s > 0 ? "l" : "r", yIn = sy + s * (hy + c);
    bodies.push(guide(`slot-end-${e}`, sx - hx - c - 0.004, sx + hx + c + 0.004, s > 0 ? yIn : yIn - 0.004, s > 0 ? yIn + 0.004 : yIn, [0, -s]));
    for (const t of [1, -1]) {
      const xIn = sx + t * (hx + c);
      bodies.push(guide(`slot-lip-${e}${t > 0 ? "b" : "f"}`, t > 0 ? xIn : xIn - 0.003, t > 0 ? xIn + 0.003 : xIn, Math.min(yIn, yIn - s * P.lip), Math.max(yIn, yIn - s * P.lip), [-t, 0]));
    }
  }
  return { P, bodies };
}

// Zero-shear balanced pinch: thumb_2 curls inward (-0.80 -> -1.25) while index_1/middle_1 hold fixed at 1.15 rad,
// matching thumb and fingertip contact heights ~9 mm above COM with ~15 mm palm clearance over the module top.
const OPEN = (s: number) => ({ thumb_0: 0, thumb_1: 0.35 * s, thumb_2: -0.80 * s, index_0: 0.15 * s, index_1: 1.15 * s, middle_0: 0.15 * s, middle_1: 1.15 * s });
const CLOSE = (s: number) => ({ thumb_0: 0, thumb_1: -0.55 * s, thumb_2: -1.25 * s, index_0: 1.05 * s, index_1: 1.15 * s, middle_0: 1.05 * s, middle_1: 1.15 * s });
const RELEASE = (s: number) => ({ thumb_0: 0, thumb_1: 0.72 * s, thumb_2: -1.20 * s, index_0: 0, index_1: 0, middle_0: 0, middle_1: 0 });
const J = (side: "right" | "left", o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`${side}_hand_${k}_joint`, v]));
const sh = (side: "right" | "left", f: (s: number) => Record<string, number>) => J(side, f(side === "right" ? 1 : -1));
const axesAt = (deg: number) => {
  const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
  return { right: { x: [c, 0, -s], y: [-s, 0, -c] }, left: { x: [c, 0, -s], y: [s, 0, c] } };
};
const POINT = { right: [124, 58, 0], left: [124, -58, 0] };

const SLOT = buildSlot();

function buildProgram() {
  const { P } = SLOT, steps: any[] = [], AXES = axesAt(22);
  let n = 0, k = 0;
  const step = (name: string, s: Record<string, any>) => steps.push({ id: `${String(n).padStart(2, "0")}.${String(++k).padStart(2, "0")}-${name}`, ...s });
  const next = () => { n++; k = 0; };
  const mm = (v: Vec3) => v.map(x => Math.round(x * 1000));
  const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const holds = (side: "right" | "left", part: string) => ({ holds: [{ hand: side, body: part }] });
  const above = Math.round((P.half[2] - P.pad) * 1000);

  const take = (side: "right" | "left", part: string, at: Vec3, isSlot: boolean) => {
    const s = side === "right" ? -1 : 1;
    step("open", { dur: 0.3, grip: { [side]: 0 }, [side]: { to: { by_mm: [0, 0, 0] }, point_mm: POINT[side], open: sh(side, OPEN), close: sh(side, CLOSE) } });
    step("via", { dur: 1.5, [side]: { to: { at_mm: [60, s * 270, 1120] }, axes: AXES[side] } });
    if (isSlot) step("via2", { dur: 0.9, [side]: { to: { at_mm: [280, s * 230, 1120] } } });
    step("above", { dur: 1.1, [side]: { to: { at_mm: mm([at[0], at[1], at[2] + P.half[2] - P.pad + 0.140]) } } });
    step("down", { dur: 1.1, [side]: { to: { body: part, at_mm: [isSlot ? -3 : 0, 0, above] } } });
    step("close", { dur: 0.6, grip: { [side]: 1 }, [side]: { to: { by_mm: [0, 0, 0] } } });
  };
  const letGo = (side: "right" | "left", isSlot: boolean) => {
    const s = side === "right" ? -1 : 1;
    step("release", { dur: 0.6, grip: { [side]: 0 }, [side]: { to: { by_mm: [0, 0, 0] }, open: sh(side, RELEASE) } });
    step("clear", { dur: 0.8, [side]: { to: { by_mm: [0, 0, 110] } } });
    if (isSlot) step("back", { dur: 0.9, [side]: { to: { at_mm: [280, s * 230, 1120] } } });
    step("park", { dur: 0.9, [side]: { to: { at_mm: [60, s * 270, 1120] } } });
    step("home", { dur: 1.4, [side]: { to: { home: true } } });
  };
  const out = (side: "right" | "left", part: string, cart: Vec3) => {
    next();
    take(side, part, P.seat, true);
    step("pull", { dur: 1.8, [side]: { to: { put: part, at_mm: mm(add(P.seat, [0, 0, 0.165])) } }, ...holds(side, part) });
    step("over", { dur: 1.7, [side]: { to: { put: part, at_mm: mm([cart[0], cart[1], 1.145]) } }, ...holds(side, part) });
    step("down", { dur: 1.8, [side]: { to: { put: part, at_mm: mm(add(cart, [0, 0, -0.016])) } }, ...holds(side, part) });
    letGo(side, false);
  };
  const into = (side: "right" | "left", part: string, cart: Vec3) => {
    next();
    take(side, part, cart, false);
    step("lift", { dur: 1.3, [side]: { to: { put: part, at_mm: mm([cart[0], cart[1], 1.145]) } }, ...holds(side, part) });
    step("over", { dur: 1.7, [side]: { to: { put: part, at_mm: mm(add(P.seat, [0, 0, 0.165])) } }, ...holds(side, part) });
    step("hover", { dur: 1.2, [side]: { to: { put: part, at_mm: mm(add(P.seat, [0, 0, 0.065])) } }, ...holds(side, part) });
    step("insert", { dur: 2.5, [side]: { to: { put: part, at_mm: mm(add(P.seat, [0, 0, -0.006])) } }, ...holds(side, part) });
    letGo(side, true);
  };

  out("right", "blade-faulty", P.rightCart);
  into("left", "blade-fresh", P.leftCart);
  out("left", "blade-fresh", P.leftCart);
  into("right", "blade-faulty", P.rightCart);
  next();
  step("settle", { dur: 0.8, goto: { to: steps[0].id } });

  return {
    robot: "g1",
    hz: 500,
    feet: ["left_ankle_roll_link", "right_ankle_roll_link"],
    balance: { com_mm: [20, 0] },
    stance: {
      left_hip_pitch_joint: -0.1, left_knee_joint: 0.3, left_ankle_pitch_joint: -0.2,
      right_hip_pitch_joint: -0.1, right_knee_joint: 0.3, right_ankle_pitch_joint: -0.2,
      left_shoulder_pitch_joint: 0.2, left_shoulder_roll_joint: 0.2, left_elbow_joint: 1,
      right_shoulder_pitch_joint: 0.2, right_shoulder_roll_joint: -0.2, right_elbow_joint: 1,
    },
    hands: {
      right: { link: "right_wrist_yaw_link", point_mm: POINT.right, grip_n: 12, grip_max_n: 16, guard_n: 15, open: sh("right", OPEN), close: sh("right", CLOSE) },
      left: { link: "left_wrist_yaw_link", point_mm: POINT.left, grip_n: 12, grip_max_n: 16, guard_n: 15, open: sh("left", OPEN), close: sh("left", CLOSE) },
    },
    regrasp: {
      "blade-faulty": steps.find(s => s.id.startsWith("01.") && s.id.endsWith("above")).id,
      "blade-fresh": steps.find(s => s.id.startsWith("02.") && s.id.endsWith("above")).id,
    },
    regrasp_max: 2,
    steps,
  };
}

const HOTSWAP_PROGRAM = buildProgram();

export default () => (
  <part name="Data-hall hot-swap (Unitree G1)">
    {/* The data hall (./data-hall.3d.tsx): its features and its cabinets' placements in this document, its light. */}
    {hallElements()}
    <slot name="lighting" value={LIGHTING} />
    {pl("rack-shelf", "Slide-out rack shelf", "rack-shelf", [510, 0, 908])}
    {pl("slot-base", "Top-loading hot-swap cage", "slot-cage", [360, 0, 930])}
    {pl("esd-deck-right", "ESD service cart (right)", "esd-cart-right", [280, -240, 848])}
    {pl("esd-deck-left", "ESD service cart (left)", "esd-cart-left", [280, 240, 848])}
    {pl("blade-faulty", "Faulted hot-swap module", "module-faulted", [360, 0, 995])}
    {pl("blade-fresh", "Spare hot-swap module", "module-spare", [280, 230, 915])}
    <unit
      id="g1"
      name="Unitree G1 humanoid with Dex3-1 hands"
      device="../../devices/unitree-g1-dex3/definition.tsx"
      domain="mechanical"
      position={[0, 0, 0]}
      rotation={0}
    />
    {/* The hall is scenery: drawn, no collider (the floor, the shelf, the cage, the carts and the modules are the scene's bodies). */}
    <slot
      name="dynamics"
      value={{ bindings: [{ feature: "hall_*", solver: "rigid", fixed: true, contacts: false }] }}
    />
    <slot
      name="description"
      value="A Unitree G1 humanoid in a data hall's contained cold aisle swaps a faulted hot-swap NVMe module in a top-loading slot cage on cabinet A05's slide-out shelf: its right hand pulls the faulted module (amber LED) straight up out of the nylon card guides onto the right ESD cart, then its left hand lifts the spare from the left cart and lowers it cleanly into the slot until seated on the edge connector. Simulated: the humanoid moves by joint torques and real contacts."
    />
    <slot
      name="view"
      value={{ camera: { yaw: -2.35, pitch: 0.22, distance: 2600, target: [160, 0, 980] }, quality: "realistic", backdrop: "grid", walls: false }}
    />
    <slot
      name="scene"
      value={{
        hz: 1000,
        record_hz: 50,
        iterations: 8,
        gravity: [0, 0, -9.81],
        seed: 7,
        robots: [
          {
            id: "g1",
            device: "../../devices/unitree-g1-dex3/definition.tsx",
            at: [0, 0, 0],
            yaw: 0,
          },
        ],
        policies: [
          {
            id: "g1-loco",
            kind: "locomotion",
            unit: "g1",
            model: "cloud://home/user-commandagi/global/devices/unitree-g1/policies/terrain.onnx",
            mode: "stand",
            balance_mode: 0,
          },
          {
            id: "g1-hotswap",
            kind: "skills",
            unit: "g1",
            hz: 50,
            observation: "ground-truth",
            program: HOTSWAP_PROGRAM,
          },
        ],
        bodies: [
          // The raised floor's collider (top at z = 0)
          { id: "floor", type: "fixed", shape: { type: "box", hx: 4.0, hy: 4.0, hz: 0.06 }, at: [0, 0, -0.06], friction: 1.0, color: [0.64, 0.67, 0.7] },
          // Cabinet A05's slide-out shelf (top at z = 0.920 m): drawn by ./rack-shelf.3d.tsx
          { id: "rack-shelf", type: "fixed", shape: { type: "box", hx: 0.25, hy: 0.16, hz: 0.012 }, at: [0.51, 0, 0.908], friction: 0.5, color: [0.22, 0.25, 0.29] },
          // Top-loading three-slot hot-swap cage, nylon card guides, and adjacent occupied modules: ./slot-cage.3d.tsx
          ...SLOT.bodies,
          // The right ESD cart's deck (top at z = 0.860 m), where the faulted module goes: ./esd-cart-right.3d.tsx
          { id: "esd-deck-right", type: "fixed", shape: { type: "box", hx: 0.12, hy: 0.12, hz: 0.012 }, at: [0.28, -0.24, 0.848], friction: 0.85, color: [0.74, 0.77, 0.8] },
          // The left ESD cart's deck (top at z = 0.860 m), the spare module on it: ./esd-cart-left.3d.tsx
          { id: "esd-deck-left", type: "fixed", shape: { type: "box", hx: 0.12, hy: 0.12, hz: 0.012 }, at: [0.28, 0.24, 0.848], friction: 0.85, color: [0.74, 0.77, 0.8] },
          // The faulted hot-swap module, upright 44 x 88 x 110 mm on its connector edge: ./module-faulted.3d.tsx
          { id: "blade-faulty", shape: { type: "box", hx: 0.022, hy: 0.044, hz: 0.055 }, at: SLOT.P.seat, mass: 0.25, friction: 1.0, color: [0.92, 0.42, 0.08] },
          // The spare hot-swap module, upright 44 x 88 x 110 mm: ./module-spare.3d.tsx
          { id: "blade-fresh", shape: { type: "box", hx: 0.022, hy: 0.044, hz: 0.055 }, at: SLOT.P.leftCart, mass: 0.25, friction: 1.0, color: [0.08, 0.82, 0.66] },
        ],
      }}
    />
  </part>
);
