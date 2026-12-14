// physics-proving-ground: a multi-domain 240 Hz rigid-body & articulated dynamics proving hall
// combining four coupled physics bays in one unified industrial workspace (docs/formats.md § a 3D document's units):
//   1. Bay 1: 6-wheel independent-suspension rover traversing staggered obstacle bumps and a 17.5 deg ramp onto an elevated deck.
//   2. Bay 2: Conveyor belt, payload blocks, and 4-corner spring-damper compliant test deck.
//   3. Bay 3: Staggered stainless deflector pin Galton cascade with 36 dynamic spheres & slotted collection bin.
//   4. Bay 4: Coupled double compound pendulum with revolute bearing joints.

const PIN_ROWS = [
  { z: 1.72, xs: [-0.36, -0.18, 0.0, 0.18, 0.36] },
  { z: 1.54, xs: [-0.44, -0.27, -0.09, 0.09, 0.27, 0.44] },
  { z: 1.36, xs: [-0.36, -0.18, 0.0, 0.18, 0.36] },
  { z: 1.18, xs: [-0.44, -0.27, -0.09, 0.09, 0.27, 0.44] },
  { z: 1.00, xs: [-0.36, -0.18, 0.0, 0.18, 0.36] },
];

const BAY3_CX = 2.08;
const BAY3_CY = 1.26; // Z-up: +Y maps to -Z in Three.js hall

const pinBodies = PIN_ROWS.flatMap((row, r) =>
  row.xs.map((dx, c) => ({
    id: `pin-${r}-${c}`,
    shape: { type: "cylinder", r: 0.02, hh: 0.13 },
    at: [BAY3_CX + dx, BAY3_CY, row.z],
    rot: [0.7071, 0, 0, 0.7071],
    type: "fixed",
    friction: 0.18,
    restitution: 0.56,
    color: [0.82, 0.85, 0.89],
  })),
);

const PALETTE: [number, number, number][] = [
  [0.92, 0.94, 0.96], // chrome
  [0.85, 0.65, 0.28], // brass
  [0.11, 0.42, 0.88], // cobalt
  [0.98, 0.45, 0.09], // safety orange
];

const cascadeSpheres = Array.from({ length: 36 }, (_, i) => {
  const row = Math.floor(i / 6);
  const col = i % 6;
  const xOff = -0.25 + col * 0.1 + ((row % 2) * 0.03 - 0.015);
  const yOff = ((i % 3) - 1) * 0.055;
  return {
    id: `cascade-ball-${i}`,
    shape: { type: "sphere", r: 0.032 },
    at: [BAY3_CX + xOff, BAY3_CY + yOff, 2.15 + row * 0.11],
    mass: i % 4 === 3 ? 0.19 : 1.05,
    friction: 0.24,
    restitution: 0.50,
    color: PALETTE[i % 4],
  };
});

const ROVER_Y = -0.95;
const ROVER_X0 = -3.15;
const WHEEL_AXLES = [
  ["fl", 0.34, 0.265],
  ["fr", 0.34, -0.265],
  ["ml", 0.0, 0.265],
  ["mr", 0.0, -0.265],
  ["rl", -0.34, 0.265],
  ["rr", -0.34, -0.265],
] as const;

const wheelBodies = WHEEL_AXLES.map(([tag, ax, ay]) => ({
  id: `rover-wheel-${tag}`,
  shape: { type: "cylinder", r: 0.115, hh: 0.041 },
  at: [ROVER_X0 + ax, ROVER_Y + ay, 0.115],
  rot: [0.7071, 0, 0, 0.7071],
  mass: 2.2,
  friction: 1.0,
  color: [0.12, 0.13, 0.15],
}));

const wheelConstraints = WHEEL_AXLES.map(([tag, ax, ay]) => ({
  id: `axle-${tag}`,
  type: "revolute",
  a: "rover-chassis",
  b: `rover-wheel-${tag}`,
  anchor_a: [ax, ay, -0.155],
  anchor_b: [0, 0, 0],
  axis: [0, 1, 0],
  motor: { velocity: 0, stiffness: 0, damping: 12 },
}));

export default () => (
  <part name="Multi-Domain Physics Proving Ground">
    <slot
      name="description"
      value="An industrial multi-domain physics proving hall running four coupled 240 Hz dynamics experiments simultaneously: a 6-wheel independent-suspension rover climbing asymmetric obstacles and a 17.5 degree steel ramp, a conveyor and 4-corner spring-damper compliant landing deck with machined payloads, a 36-sphere Galton pin cascade into a slotted bin, and a coupled double compound pendulum."
    />
    <slot
      name="view"
      value={{
        camera: { yaw: -2.18, pitch: 0.38, distance: 7200, target: [60, 220, 880] },
        quality: "realistic",
        backdrop: "grid",
        walls: false,
      }}
    />
    <slot
      name="scene"
      value={{
        hz: 240,
        record_hz: 60,
        constraints: [
          ...wheelConstraints,
          // Compliant 4-corner spring-damper deck prismatic suspension
          {
            id: "deck-spring",
            type: "prismatic",
            a: "deck-base",
            b: "compliant-plate",
            anchor_a: [0, 0, 0.32],
            anchor_b: [0, 0, 0],
            axis: [0, 0, 1],
            limits: [-0.095, 0.04],
            motor: { position: 0, stiffness: 2080, damping: 74 },
          },
          // Coupled double compound pendulum revolute bearings
          {
            id: "pendulum-joint-1",
            type: "revolute",
            a: "pendulum-stanchion",
            b: "pendulum-link-1",
            anchor_a: [0, -0.12, 0.94],
            anchor_b: [0, 0, 0.23],
            axis: [0, 1, 0],
          },
          {
            id: "pendulum-joint-2",
            type: "revolute",
            a: "pendulum-link-1",
            b: "pendulum-link-2",
            anchor_a: [0, 0, -0.23],
            anchor_b: [0, 0, 0.19],
            axis: [0, 1, 0],
          },
        ],
        policies: [
          {
            id: "rover-driver",
            kind: "drive",
            body: "rover-chassis",
            hz: 20,
            lookahead: 0.78,
            wheels: {
              left: ["axle-fl", "axle-ml", "axle-rl"],
              right: ["axle-fr", "axle-mr", "axle-rr"],
            },
            radius: 0.115,
            track: 0.53,
            speed: 0.55,
            from: [-3.15, ROVER_Y],
            to: [2.35, ROVER_Y],
          },
        ],
        bodies: [
          // Hall concrete test floor
          {
            id: "floor",
            shape: { type: "box", hx: 7, hy: 5, hz: 0.1 },
            at: [0, 0, -0.1],
            type: "fixed",
            friction: 0.95,
            color: [0.46, 0.50, 0.54],
          },
          // Bay 1: Asymmetric obstacle bumps + 17.5 deg industrial ramp + elevated mezzanine deck
          {
            id: "bump-r1",
            shape: { type: "box", hx: 0.20, hy: 0.24, hz: 0.042 },
            at: [-1.62, ROVER_Y + 0.25, 0.042],
            type: "fixed",
            friction: 0.9,
            color: [0.30, 0.34, 0.40],
          },
          {
            id: "bump-l1",
            shape: { type: "box", hx: 0.21, hy: 0.24, hz: 0.048 },
            at: [-1.18, ROVER_Y - 0.25, 0.048],
            type: "fixed",
            friction: 0.9,
            color: [0.30, 0.34, 0.40],
          },
          {
            id: "bump-r2",
            shape: { type: "box", hx: 0.19, hy: 0.24, hz: 0.044 },
            at: [-0.76, ROVER_Y + 0.25, 0.044],
            type: "fixed",
            friction: 0.9,
            color: [0.30, 0.34, 0.40],
          },
          {
            id: "ramp-incline",
            shape: { type: "box", hx: 0.89, hy: 0.56, hz: 0.03 },
            at: [0.70, ROVER_Y, 0.245],
            rot: [0, -0.151, 0, 0.9885],
            type: "fixed",
            friction: 1.0,
            color: [0.28, 0.31, 0.36],
          },
          {
            id: "elevated-deck",
            shape: { type: "box", hx: 0.65, hy: 0.56, hz: 0.04 },
            at: [2.20, ROVER_Y, 0.48],
            type: "fixed",
            friction: 1.0,
            color: [0.24, 0.28, 0.34],
          },
          // Bay 1: 6-wheel rover chassis & wheels
          {
            id: "rover-chassis",
            shape: { type: "box", hx: 0.42, hy: 0.17, hz: 0.07 },
            at: [ROVER_X0, ROVER_Y, 0.27],
            mass: 28.8,
            friction: 0.5,
            color: [0.96, 0.38, 0.12],
          },
          ...wheelBodies,
          // Bay 2: Conveyor bed, compliant deck base + sprung top plate, and machined payload blocks
          {
            id: "conveyor-bed",
            shape: { type: "box", hx: 0.78, hy: 0.19, hz: 0.04 },
            at: [-2.26, 1.18, 0.62],
            type: "fixed",
            friction: 0.65,
            color: [0.78, 0.82, 0.86],
          },
          {
            id: "deck-base",
            shape: { type: "box", hx: 0.29, hy: 0.24, hz: 0.15 },
            at: [-0.32, 1.18, 0.15],
            type: "fixed",
            friction: 0.8,
            color: [0.16, 0.19, 0.24],
          },
          {
            id: "compliant-plate",
            shape: { type: "box", hx: 0.27, hy: 0.22, hz: 0.018 },
            at: [-0.32, 1.18, 0.60],
            mass: 9.5,
            friction: 0.8,
            color: [0.78, 0.82, 0.86],
          },
          {
            id: "payload-brass",
            shape: { type: "box", hx: 0.06, hy: 0.06, hz: 0.05 },
            at: [-0.43, 1.22, 0.78],
            mass: 3.4,
            friction: 0.65,
            color: [0.85, 0.65, 0.28],
          },
          {
            id: "payload-aluminum",
            shape: { type: "box", hx: 0.06, hy: 0.06, hz: 0.05 },
            at: [-0.21, 1.13, 0.96],
            mass: 3.4,
            friction: 0.65,
            color: [0.80, 0.84, 0.88],
          },
          // Bay 3: Rigid-body Galton pin cascade walls, hopper, chutes, pins, bin, and 36 spheres
          {
            id: "cascade-back",
            shape: { type: "box", hx: 0.60, hy: 0.02, hz: 1.25 },
            at: [BAY3_CX, BAY3_CY + 0.15, 1.25],
            type: "fixed",
            friction: 0.15,
            color: [0.12, 0.15, 0.19],
          },
          {
            id: "cascade-front",
            shape: { type: "box", hx: 0.60, hy: 0.02, hz: 1.25 },
            at: [BAY3_CX, BAY3_CY - 0.15, 1.25],
            type: "fixed",
            friction: 0.15,
            color: [0.85, 0.93, 1.0],
          },
          {
            id: "cascade-left",
            shape: { type: "box", hx: 0.02, hy: 0.16, hz: 1.25 },
            at: [BAY3_CX - 0.58, BAY3_CY, 1.25],
            type: "fixed",
            friction: 0.22,
            color: [0.16, 0.19, 0.24],
          },
          {
            id: "cascade-right",
            shape: { type: "box", hx: 0.02, hy: 0.16, hz: 1.25 },
            at: [BAY3_CX + 0.58, BAY3_CY, 1.25],
            type: "fixed",
            friction: 0.22,
            color: [0.16, 0.19, 0.24],
          },
          {
            id: "cascade-floor",
            shape: { type: "box", hx: 0.56, hy: 0.16, hz: 0.03 },
            at: [BAY3_CX, BAY3_CY, 0.03],
            type: "fixed",
            friction: 0.45,
            color: [0.18, 0.21, 0.26],
          },
          {
            id: "bin-div-l",
            shape: { type: "box", hx: 0.01, hy: 0.13, hz: 0.19 },
            at: [BAY3_CX - 0.18, BAY3_CY, 0.25],
            type: "fixed",
            friction: 0.35,
            color: [0.78, 0.82, 0.86],
          },
          {
            id: "bin-div-r",
            shape: { type: "box", hx: 0.01, hy: 0.13, hz: 0.19 },
            at: [BAY3_CX + 0.18, BAY3_CY, 0.25],
            type: "fixed",
            friction: 0.35,
            color: [0.78, 0.82, 0.86],
          },
          ...pinBodies,
          ...cascadeSpheres,
          // Bay 4: Double compound pendulum stanchion & articulated brass-weighted links
          {
            id: "pendulum-stanchion",
            shape: { type: "box", hx: 0.08, hy: 0.08, hz: 0.94 },
            at: [0.56, 2.34, 0.94],
            type: "fixed",
            color: [0.18, 0.21, 0.26],
          },
          {
            id: "pendulum-link-1",
            shape: { type: "box", hx: 0.024, hy: 0.012, hz: 0.23 },
            at: [0.56, 2.22, 1.65],
            mass: 2.6,
            color: [0.78, 0.82, 0.86],
          },
          {
            id: "pendulum-link-2",
            shape: { type: "box", hx: 0.019, hy: 0.010, hz: 0.19 },
            at: [0.92, 2.22, 1.42],
            mass: 1.5,
            color: [0.96, 0.45, 0.12],
          },
        ],
      }}
    />
  </part>
);
