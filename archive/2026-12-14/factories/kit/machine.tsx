// A factory machine's device definition, computed from its model at its parameters (docs/factories.md § the machine
// contract): a machine's `definition.tsx` is `export default (inputs = {}) => device(model, inputs)`, so the model, the
// collision pieces, the masses, the servo gains, the size and the ratings all follow from the same values.
//
// The model (`model.3d.tsx`) exports:
//   PARAMS              { <name>: { default, unit?, min?, max?, label? } }: the machine's parameters
//   machine(values)     { name, bodies, links, tool?, floating? }: its B-rep bodies (./solids.tsx) and its links, each
//                       { node, bodies, parent?, joint?, mass_kg, colliders, emit? }: the bodies it carries (the first is
//                       the link's node), its stated mass, and its colliders as corner ranges [[x0, x1], [y0, y1], [z0, z1]]
//                       in mm (a box is a collider, never what is drawn); a joint is { name, channel, type, axis, origin,
//                       range (mm or degrees) | belt (the pitch of a belt, mm: its value is a speed in mm/s), speed, rate?,
//                       units?, sag_mm? }: how far a slide may sag under what it lifts (3 mm unless it says: its
//                       servo's stiffness, ./dynamics.tsx servo); the units of its channel's value, m or rad unless it says (`units: "mm"`: an axis
//                       of a G-code controller, whose positions are millimetres)
//   DEVICE(values)      what the definition says beside them: notes, more channels (what it senses, its lamps),
//                       interlocks, and `machine` (ratings, tools, interfaces, service, affordances, tasks, basis);
//                       `fields` when the machine is a maker's product, not a concept: its identity and what it can
//                       make (manufacturer, model_number, fidelity, status, product_url, interface, process)
import { driveWheel, massOf, round, servo, sig, RAD } from "./dynamics.tsx";

/** The I/O image every operational machine exposes (docs/factories.md § 3): its inputs, then its outputs. */
export const SIGNAL_INPUTS = ["start", "reset", "estop", "permit"];
export const SIGNAL_OUTPUTS = ["state", "ready", "running", "blocked", "starved", "faulted", "maintenance", "estopped", "good", "scrap", "cycle_s"];

// A collider is a box, its corner ranges [[x0, x1], [y0, y1], [z0, z1]], or a wheel, { cyl: { base, axis, radius,
// height } } (a 16-sided prism from `base` along the axis "x", "y" or "z": what rolls).
const volume = (c: any) => (c.cyl ? (Math.PI * c.cyl.radius ** 2 * c.cyl.height) / 1e9 : ((c[0][1] - c[0][0]) * (c[1][1] - c[1][0]) * (c[2][1] - c[2][0])) / 1e9);
const box = (c: any, rho: number) => (c.cyl ? { kind: "cyl", ...c.cyl, rho } : { kind: "box", center: c.map((r: number[]) => (r[0] + r[1]) / 2), size: c.map((r: number[]) => r[1] - r[0]), rho });
/** A collider's two extreme corners. */
const extremes = (c: any) => {
  if (!c.cyl) return [c.map((r: number[]) => r[0]), c.map((r: number[]) => r[1])];
  const { base, axis, radius, height } = c.cyl, k = "xyz".indexOf(axis);
  const lo = base.map((v: number, i: number) => (i === k ? v : v - radius)), hi = base.map((v: number, i: number) => (i === k ? v + height : v + radius));
  return [lo, hi];
};

/** The parameters' values: each input over its default, held to its declared range (a value outside it is refused by name). */
export function valuesOf(params: Record<string, any>, inputs: Record<string, any> = {}) {
  const out: Record<string, any> = {};
  for (const k of Object.keys(inputs)) if (!(k in params)) throw new Error(`no parameter ${k} (its parameters: ${Object.keys(params).join(", ")})`);
  for (const [k, p] of Object.entries(params)) {
    const v = k in inputs ? inputs[k] : p.default;
    if (typeof v === "number" && ((p.min !== undefined && v < p.min) || (p.max !== undefined && v > p.max))) throw new Error(`${k} ${v} is outside ${p.min} to ${p.max}`);
    out[k] = v;
  }
  return out;
}

/** The definition's fields and channels at `inputs`. */
export function definitionOf(model: any, inputs: Record<string, any> = {}) {
  const values = valuesOf(model.PARAMS, inputs), m = model.machine(values), D = model.DEVICE(values);
  const drawn = new Set(m.bodies.map((b: any) => b.id)), owner = new Map<string, string>();
  for (const l of m.links)
    for (const b of l.bodies) {
      if (!drawn.has(b)) throw new Error(`link ${l.node} names ${b}, which the model does not draw`);
      if (owner.has(b)) throw new Error(`${b} is in two links (${owner.get(b)}, ${l.node})`);
      owner.set(b, l.node);
    }
  for (const b of drawn) if (!owner.has(b)) throw new Error(`the model draws ${b}, which no link carries`);
  const items = m.links.map((l: any) => {
    const total = l.colliders.reduce((t: number, c: any) => t + volume(c), 0);
    if (!(total > 0)) throw new Error(`${l.node}: its colliders have no volume`);
    return { ...l, shapes: l.colliders.map((c: any) => box(c, l.mass_kg / total)), joint: l.joint ? { ...l.joint, ...(l.joint.belt ? { rate: "mm/s", wrap: l.joint.belt } : {}) } : null };
  });
  const byNode = new Map(items.map((l: any) => [l.node, l]));
  const carrier = (l: any) => { while (l && !l.joint) l = byNode.get(l.parent); return l ?? null; };
  const under = (l: any) => items.filter((o: any) => { for (let c = o; c; c = byNode.get(c.parent)) if (c === l) return true; return false; });
  const links: any[] = [], bodies: any[] = [], joints: Record<string, any> = {};
  for (const l of items) {
    const entry: any = { node: l.node, ...(l.parent ? { parent: l.parent } : {}), ...(l.emit ? { emit: l.emit } : {}) };
    const j = l.joint;
    if (j) {
      entry.joint = { channel: j.channel, name: j.name, type: j.type, axis: round(j.axis), origin_mm: round(j.origin), home: 0, ...(j.rate ? { rate: { units: j.rate } } : { units: j.units ?? (j.type === "prismatic" ? "m" : "rad") }), ...(j.wrap ? { wrap_mm: j.wrap } : {}) };
      joints[j.name] = servo(l, under(l));
      const mass = massOf(under(l).filter((o: any) => o === l || carrier(o) === l).flatMap((o: any) => o.shapes));
      bodies.push({ node: l.node, mass_kg: sig(mass.mass), com_mm: round(mass.com), inertia_kg_m2: sig(mass.inertia), hulls_mm: round(mass.hulls) });
    }
    links.push(entry);
    for (const b of l.bodies.filter((b: string) => b !== l.node)) links.push({ node: b, parent: l.node });
  }
  const fixed = massOf(items.filter((l: any) => carrier(l) === null).flatMap((l: any) => l.shapes));
  const corners = items.flatMap((l: any) => l.colliders.flatMap(extremes));
  const low = [0, 1, 2].map((k) => Math.min(...corners.map((c: number[]) => c[k]))), high = [0, 1, 2].map((k) => Math.max(...corners.map((c: number[]) => c[k])));
  // One channel per name the joints give, each listing its joints; then what the model says it senses and shows.
  // A channel the model declares itself (a CNC's G-code channel, whose controller reports its axes) is that channel,
  // not a list of joints.
  const declared = new Set((D.channels ?? []).map((c: any) => c.id));
  const moving = items.filter((l: any) => l.joint), channels: any[] = [];
  for (const name of [...new Set(moving.map((l: any) => l.joint.channel))].filter((n: any) => !declared.has(n)))
    channels.push({
      id: name, dir: "duplex", medium: "records", format: "json-records",
      joints: moving.filter((l: any) => l.joint.channel === name).map(({ joint: j }: any) => (j.rate ? { name: j.name, continuous: true, home: 0 } : { name: j.name, min: round(j.range[0] * (j.type === "prismatic" ? 0.001 : RAD)), max: round(j.range[1] * (j.type === "prismatic" ? 0.001 : RAD)), home: 0 })),
    });
  channels.push(...(D.channels ?? []));
  // A machine that moves or senses and has tasks takes part in the operations model through its I/O image; a passive
  // thing (a pallet, a rack, a tote) is drawn and collides, and is no station.
  const mc = D.machine ?? {}, operational = !!(mc.tasks?.length) && (moving.length > 0 || (D.channels ?? []).length > 0);
  if (operational) channels.push({ id: "signals", dir: "duplex", medium: "records", format: "json-records", inputs: SIGNAL_INPUTS, outputs: SIGNAL_OUTPUTS });
  const tool = m.tool ?? (moving.at(-1) ? { node: moving.at(-1).node, at: moving.at(-1).joint.origin } : null);
  // A mobile machine (`floating`: a vehicle, a cart) stands on its wheels as free bodies: what no joint moves is its base body.
  const root = items[0], toolOf = tool ? { tool: { node: tool.node, at_mm: round(tool.at) } } : {};
  const dynamics = m.floating
    ? { floating: root.node, joints, bodies, base: { node: root.node, mass_kg: sig(fixed.mass), com_mm: round(fixed.com), inertia_kg_m2: sig(fixed.inertia), hulls_mm: round(fixed.hulls) }, ...toolOf }
    : moving.length ? { joints, bodies, base_hulls_mm: round(fixed.hulls), ...toolOf } : { base_hulls_mm: round(fixed.hulls) };
  const mass = items.reduce((t: number, l: any) => t + l.mass_kg, 0);
  // A vehicle's drive as the floor's vehicle controller takes it (sim-vehicles.js), from the model's joints: each driven
  // wheel where it stands about the chassis body's mass centre (m), its radius (its axle's height), the steered axle,
  // the reference point (the middle of the axle that does not steer), the lift's stages and the box it takes up.
  const vehicle = D.vehicle && m.floating ? vehicleOf(D.vehicle, items, fixed.com, low, high, root.node) : null;
  if (vehicle) {
    const total = items.reduce((t: number, l: any) => t + l.mass_kg, 0), n = Object.keys(vehicle.drive.wheels).length;
    for (const w of Object.keys(vehicle.drive.wheels)) joints[w] = { ...joints[w], ...driveWheel(total, vehicle.drive.radius, n) };
  }
  const machine = {
    levels: ["visual", "collision", ...(moving.length ? ["articulation"] : []), ...(operational ? ["operational"] : [])],
    ...mc,
    ratings: { mass_kg: sig(mass), ...(mc.ratings ?? {}) },
    ...(operational ? { signals: { channel: "signals" } } : {}),
    ...(vehicle ? { vehicle } : {}),
  };
  const params = Object.fromEntries(Object.entries(model.PARAMS).map(([k, p]: any) => [k, p]));
  return {
    fields: {
      name: m.name, fidelity: "concept", status: "concept", verified: "none",
      params, model: { file: "model.3d.tsx", inputs: values }, dimensions_mm: round(high.map((v, i) => v - low[i])),
      notes: D.notes, links, dynamics, machine,
      // A maker's product says who makes it and what it is; what the model computes (above) is never restated here.
      ...(D.fields ?? {}),
    },
    channels,
    interlocks: D.interlocks ?? [],
  };
}

/**
 * A model's `DEVICE().vehicle` — { class, wheels: [driven wheel joints], steer?: { joint, axle }, ref?: [two joints whose
 * axle is the reference] , lift?: { stages: [prismatic joints, lowest first] }, capacity_kg } — as the floor's vehicle
 * controller reads a vehicle (sim-vehicles.js): metres in the chassis body's frame about its mass centre.
 */
function vehicleOf(v: any, items: any[], com: number[], low: number[], high: number[], chassis: string) {
  const joint = (name: string) => {
    const l = items.find((x: any) => x.joint?.name === name);
    if (!l) throw new Error(`vehicle: no joint ${name}`);
    return l;
  };
  const rel = (o: number[]) => [round((o[0]! - com[0]!) / 1000), round((o[1]! - com[1]!) / 1000)];
  const wheels = Object.fromEntries(v.wheels.map((n: string) => [n, rel(joint(n).joint.origin)]));
  const radius = round(joint(v.wheels[0]).joint.origin[2] / 1000);
  // The reference: the axle that does not steer (the driven wheels' when they do not steer; else the one `ref` names).
  const refJoints = v.ref ?? v.wheels, ref = refJoints.map((n: string) => joint(n).joint.origin).reduce((a: number[], o: number[]) => a.map((x, i) => x + o[i]! / refJoints.length), [0, 0, 0]);
  const steer = v.steer ? joint(v.steer.joint).joint.origin : null;
  const ys = v.wheels.map((n: string) => joint(n).joint.origin[1]);
  const drive = {
    wheels, radius,
    ...(v.steer ? { steer: { joint: v.steer.joint, axle: v.steer.axle }, wheelbase: round(Math.abs(steer![0]! - ref[0]!) / 1000) } : { track: round((Math.max(...ys) - Math.min(...ys)) / 1000) }),
    ...(v.ref ? { ref: rel(ref) } : {}),
  };
  const stages = v.lift?.stages ?? [], top = stages.length ? joint(stages[stages.length - 1]) : null;
  const lift = top ? { joint: top.joint.name, stages, max: round(stages.reduce((a: number, n: string) => a + joint(n).joint.range[1] / 1000, 0)), carriage: top.node } : null;
  return {
    class: v.class, chassis, drive, ...(lift ? { lift } : {}), ...(v.capacity_kg !== undefined ? { capacity_kg: v.capacity_kg } : {}),
    footprint: { length: round((high[0]! - low[0]!) / 1000), width: round((high[1]! - low[1]!) / 1000), ahead: round(((high[0]! + low[0]!) / 2 - com[0]!) / 1000) },
  };
}

/** The `<device>` a machine's definition file returns. */
export function device(model: any, inputs: Record<string, any> = {}) {
  const { fields, channels, interlocks } = definitionOf(model, inputs);
  return (
    <device {...fields}>
      {channels.map((c: any) => <channel key={c.id} {...c} />)}
      {interlocks.map((il: any) => <interlock key={il.name} {...il} />)}
    </device>
  );
}

const UNITS = ["mm", "cm", "m", "in", "ft", "deg", "rad"];
/** The `<parameter>`s a model declares: each of PARAMS at its value. */
export const parameters = (params: Record<string, any>, values: Record<string, any>) =>
  Object.entries(params).map(([name, p]: any) => <parameter key={`param-${name}`} name={name} value={values[name]} {...(UNITS.includes(p.unit) ? { unit: p.unit } : {})} {...(p.min !== undefined ? { min: p.min } : {})} {...(p.max !== undefined ? { max: p.max } : {})} {...(p.label ? { comment: p.label } : {})} />);
