// A machine's mass properties and servo gains from the solids that stand for it: the one place they are computed, for
// the factory machines' definitions (./machine.tsx) and the generic factory devices
// (scripts/workbench/cad/factory-devices.mjs reads this file with the code runner's compile). Millimetres, kg, m.
//
// A shape is { kind: "box", center, size, rho } or { kind: "cyl", base, axis: "x" | "y" | "z", radius, height, rho,
// sides? } (rho in kg/m³); `visual: true` keeps a shape out of the collision pieces.

export const G = 9.80665;
export const RAD = Math.PI / 180;
export const AXES: Record<string, number[]> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
export const round = (v: any): any => (Array.isArray(v) ? v.map(round) : typeof v === "number" ? +v.toFixed(4) : v);
/** Inertias and armatures span many orders of magnitude: keep significant digits, not decimals. */
export const sig = (v: any): any => (Array.isArray(v) ? v.map(sig) : +v.toPrecision(6));
export const add = (a: number[], b: number[]) => a.map((x, i) => x + b[i]);
export const sub = (a: number[], b: number[]) => a.map((x, i) => x - b[i]);
export const axisVector = (a: any): number[] => (typeof a === "string" ? AXES[a] : a);

/** A shape's volume, centre, the points of its collision piece, and its inertia about its own centre per unit mass. */
export function solid(s: any) {
  if (s.kind === "box") {
    const [a, b, c] = s.size.map((v: number) => v / 1000);
    const corners = [-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [-1, 1].map((k) => add(s.center, [(i * s.size[0]) / 2, (j * s.size[1]) / 2, (k * s.size[2]) / 2]))));
    return { volume: a * b * c, center: s.center, hull: corners, unit: [(b * b + c * c) / 12, (a * a + c * c) / 12, (a * a + b * b) / 12] };
  }
  const u = AXES[s.axis], k = "xyz".indexOf(s.axis), r = s.radius / 1000, h = s.height / 1000, n = s.sides ?? 16;
  const v = AXES[k === 2 ? "x" : "z"], w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const ring = Array.from({ length: n }, (_, i) => { const t = (2 * Math.PI * i) / n; return v.map((x, j) => s.radius * (Math.cos(t) * x + Math.sin(t) * w[j])); });
  const end = s.base.map((x: number, i: number) => x + u[i] * s.height);
  const across = (3 * r * r + h * h) / 12, unit = [across, across, across];
  unit[k] = (r * r) / 2;
  return { volume: Math.PI * r * r * h, center: s.base.map((x: number, i: number) => x + (u[i] * s.height) / 2), hull: [...ring.map((p) => add(s.base, p)), ...ring.map((p) => add(end, p))], unit };
}

/** One rigid link's mass properties from its shapes, in the model's frame at its drawn pose (mm, kg, kg m²). */
export function massOf(shapes: any[]) {
  const parts = shapes.map((s) => { const g = solid(s); return { ...g, mass: g.volume * s.rho, visual: s.visual }; });
  const mass = parts.reduce((t, p) => t + p.mass, 0), com = [0, 1, 2].map((i) => parts.reduce((t, p) => t + p.mass * p.center[i], 0) / mass);
  let [xx, yy, zz, xy, xz, yz] = [0, 0, 0, 0, 0, 0];
  for (const p of parts) {
    const [dx, dy, dz] = sub(p.center, com).map((v) => v / 1000), m = p.mass;
    xx += m * (p.unit[0] + dy * dy + dz * dz); yy += m * (p.unit[1] + dx * dx + dz * dz); zz += m * (p.unit[2] + dx * dx + dy * dy);
    xy -= m * dx * dy; xz -= m * dx * dz; yz -= m * dy * dz;
  }
  return { mass, com, inertia: [xx, yy, zz, xy, xz, yz], hulls: parts.filter((p) => !p.visual).map((p) => p.hull) };
}

const FOLLOW_RAD_S = 60, SPEED_RATE = 40, ARMATURE_SHARE = 0.2;
/**
 * A vehicle's driven wheel: its speed servo moves the whole vehicle, not the wheel alone, so its gain is the vehicle's
 * share of mass at the wheel's radius (`mass_kg` over `n` driven wheels), and its torque what the tyre can put down
 * (a friction of 0.8, and half again).
 */
export const driveWheel = (mass_kg: number, radius_m: number, n: number) => {
  const effective = (mass_kg * radius_m * radius_m) / n;
  return { kv: sig(effective * SPEED_RATE), max_torque_nm: sig((1.5 * 0.8 * mass_kg * G * radius_m) / n) };
};
/**
 * What a joint moves, its servo sized for that load: the gains hold a sag of g/ω² (under 3 mm) and damp it. `anyPose`:
 * sized for the load in the pose that puts it furthest out (each solid at its distance from the joint's origin), as an
 * arm's joints need: a base turned with the arm stretched out carries far more than with it upright.
 */
export function servo(link: any, below: any[], anyPose = false) {
  const j = link.joint, slides = j.type === "prismatic", axis = axisVector(j.axis), n = Math.hypot(...axis), u = axis.map((x) => x / n);
  let effective = 0, gravity = 0;
  for (const s of below.flatMap((l) => l.shapes)) {
    const g = solid(s), m = g.volume * s.rho, d = sub(g.center, j.origin).map((v) => v / 1000), along = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
    const off = anyPose ? Math.hypot(...d) : Math.sqrt(Math.max(0, d[0] * d[0] + d[1] * d[1] + d[2] * d[2] - along * along));
    effective += slides ? m : m * (off * off + Math.max(...g.unit));
    gravity += m * G * (slides ? Math.abs(u[2]) : off * (anyPose ? 1 : Math.hypot(u[0], u[1])));
  }
  // What a slide bears besides what it moves (`bears_kg`: a trailer's landing gear carries its nose): its servo is sized
  // for that too, or it sags under it (sized for its own 120 kg of legs, a 53 ft van's landing gear sagged 44 mm under an
  // empty nose and set the van's upper coupler down on a yard tractor's tyres).
  if (slides && j.bears_kg) {
    effective += j.bears_kg;
    gravity += j.bears_kg * G * Math.abs(u[2]);
  }
  const per = (v: number) => (slides ? v / 1000 : v * RAD), speed = j.rate === "rpm" ? j.speed * 6 * RAD : per(j.speed), channel = { channel: j.channel, joint: j.name };
  // A speed joint comes up to speed, or stops, in a fifth of a second; a position joint accelerates at `accel` (3
  // units/s² unless it says) beside what gravity takes. A finger's effort is the grip it is rated for (N): it holds a
  // part by the friction that force presses out of it.
  const effort = j.force ?? 1.5 * (gravity + effective * (j.rate ? speed / 0.2 : j.accel ?? 3)), armature = effective * ARMATURE_SHARE, common = { damping: 0, friction: 0, armature: sig(armature), max_torque_nm: sig(effort) };
  // A passive wheel (a castor, a load roller: `passive`) rolls nearly free: its speed servo a hundredth of a driven one's,
  // as the machine library's trial leaves an undriven wheel.
  if (j.rate && j.passive) return { ...channel, continuous: true, drive: "velocity", kv: sig(effective * SPEED_RATE * 0.01), max_velocity_rad_s: round(speed), ...common };
  if (j.rate) return { ...channel, continuous: true, drive: "velocity", kv: sig(effective * SPEED_RATE), max_velocity_rad_s: round(speed), ...common };
  // A slide that says its sag (`sag_mm`: a lead screw holds a printer's gantry to a few hundredths of a millimetre, where
  // the library's 3 mm would be thirteen layers) is as stiff as that sag asks: ω² = g / sag.
  const follow = slides && j.sag_mm > 0 ? Math.sqrt(G / (j.sag_mm / 1000)) : FOLLOW_RAD_S;
  return { ...channel, range_rad: j.range.map((v: number) => round(per(v))), kp: sig(effective * follow ** 2), kv: sig(effective * 2 * 0.9 * follow), max_velocity_rad_s: round(speed), ...common };
}
