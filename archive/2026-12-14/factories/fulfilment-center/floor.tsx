// The floor of Factory D, the fulfilment centre (docs/formats.md § a factory floor; docs/factories.md § 9): its route
// network, the places where pallets, cases and parcels are taken and put (each a slot of a location of the plant, with
// the height a fork or a hand works at), the people and vehicles that move in its scene and the one `floor` policy that
// dispatches them the plant's moves. It is made from the facility's layout (`new FloorPlan(site)`), so the two read one
// table.
//
// Who moves in the engine, and who waits on the floor's gaps (docs/next/factories.md § Factory D):
//   counterbalance forklifts  unload the trailers to the staging lanes, a driver seated in each
//   the replenisher           carries cases from a broken pallet into the carton flow beds' high ends
//   three loaders             carry parcels from the sorter's lanes into their carriers' trailers
//   reach trucks, AMRs, the pallet jack and the G1s stay members with travel times until the floor lifts to 5 m, an
//   AMR carries on its deck and the G1 carries by its skills.
//
// Metres in the hall's frame. Vehicle lanes run along the dock aisle (y −20), down the reserve's east aisle (x −25) and
// into each trailer; people's lanes run behind the flow bays (y −6.2) and from the sorter's lanes over the dock aisle
// to the shipping trailers, crossing it at a crossing where people go first.

type XY = [number, number];
type V3 = [number, number, number];
const r = (v: number) => Math.round(v * 1000) / 1000;
/** Where a forklift's seated driver is drawn from the truck's origin before the scene seats it (m): behind it, and up. */
export const DRIVER_BEHIND = 1.05, DRIVER_UP = 0.25;

/** What the facility hands the floor: its zones and slots as the plant has them, in the hall's frame (m). */
export interface Site {
  inbound: { sku: string; dockX: number; laneX: number; trailer: { center: number[]; size: number[] }; trailerPitch: number[]; lane: { center: number[]; size: number[] }; lanePitch: number[] }[];
  outbound: { carrier: string; dockX: number; trailer: { center: number[]; size: number[] }; trailerPitch: number[]; lane: { center: number[]; size: number[] }; lanePitch: number[] }[];
  forward: { sku: string; flow: { center: number[]; size: number[] }; flowPitch: number[]; flowFall: number; replen: { center: number[]; size: number[] }; replenPitch: number[] }[];
  /** Each forklift's parking bay (`at`: where its front axle stands in it, facing south, off the aisle). */
  forklifts: { id: string; driver: string; at: XY }[];
  replenisher: string;
  loaders: string[];
  /** `forks` (m): how far ahead of its front axle (the point it docks by) a pallet's middle stands on its forks. */
  forklift: { wheels: Record<string, number[]>; radius: number; steer: { joint: string; axle: string }; wheelbase: number; footprint: { length: number; width: number; ahead: number }; capacity_kg: number; lift: string; carriage: string; chassis: string; forks: number };
  /** The groups the facility puts in the engine (its `IN_ENGINE`): the AMRs and the G1s are in the scene only then. */
  inEngine: string[];
  /** The G1s, each where it stands between a replenishment point and its bay. */
  g1s: { id: string; at: XY; heading: number }[];
  /** The AMRs; the AMR's drive (its machine.vehicle) and its deck's top over its chassis's mass centre (m). */
  amrs: { id: string; at: XY }[];
  amr: { wheels: Record<string, number[]>; radius: number; track: number; footprint: { length: number; width: number; ahead: number }; chassis: string; deck: number };
  /** The person who loads the AMRs at the pick faces when they are in the engine. */
  faceHandler: string;
  /** Where an AMR stands to be loaded or unloaded: each flow bay's pick face (its SKU) and each pick station's stop. */
  handovers: { location: string; at: XY; present?: boolean }[];
}

/** A zone's slot positions as the bridge fills them (x first, then y, then z), each at its floor and its middle. */
function slots(zone: { center: number[]; size: number[] }, pitch: number[], n = Infinity) {
  const c = zone.center, s = zone.size, k = [0, 1, 2].map((i) => Math.max(1, Math.floor((s[i]! + 1e-9) / pitch[i]!)));
  const out: V3[] = [];
  for (let j = 0; j < Math.min(n, k[0]! * k[1]! * k[2]!); j++) {
    const ix = j % k[0]!, iy = Math.floor(j / k[0]!) % k[1]!, iz = Math.floor(j / (k[0]! * k[1]!));
    out.push([r(c[0]! - s[0]! / 2 + pitch[0]! * (ix + 0.5)), r(c[1]! - s[1]! / 2 + pitch[1]! * (iy + 0.5)), r(c[2]! - s[2]! / 2 + pitch[2]! * iz)]);
  }
  return out;
}

/**
 * A trailer's slots in the order a loader fills them: the wall at its nose (the least y) first, each wall a layer across
 * at a time from the floor up.
 */
const wallOrder = (ps: V3[]) => [...ps].sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]);

function floorOf(site: Site) {
  const nodes: { id: string; at: XY; kind?: string; priority?: string }[] = [];
  const lanes: { a: string; b: string; for?: string; oneway?: boolean; speed?: number }[] = [];
  const node = (id: string, at: XY, kind?: string, more: Record<string, string> = {}) => (nodes.push({ id, at: [r(at[0]), r(at[1])], ...(kind ? { kind } : {}), ...more }), id);
  const walk = (a: string, b: string) => lanes.push({ a, b, for: "people" });
  const drive = (a: string, b: string, speed = 1.5) => lanes.push({ a, b, for: "vehicles", speed });
  const chain = (ids: string[], link: (a: string, b: string) => void) => ids.slice(1).forEach((b, k) => link(ids[k]!, b));
  const places: { id: string; kind: string; node: string; at: V3; facing?: number; stand?: XY; location?: string }[] = [];

  // ── the dock aisle (vehicles: one lane each way, eastbound at y −19.2, westbound at y −20.8) and its spurs ─────────
  // A spur leaves from the lane on its own side: the trailers', the staging lanes' and the forklifts' parking bays from
  // the westbound lane (south), the reserve's east aisle from the eastbound lane (north). A spur's junction once stood
  // on the aisle's middle between the two lanes: a truck backing out of a spur stood across both lanes there, and the
  // two forklifts held each other for the rest of a run.
  const AISLE = -20, xs = new Set<number>([-57, -25, -22, -20]);
  for (const b of site.inbound) { xs.add(b.dockX); xs.add(b.laneX); }
  for (const f of site.forklifts) xs.add(f.at[0]);
  const aisleIds = [...xs].sort((a, b) => a - b).map((x) => `da-${Math.round(x * 10)}`);
  const xOf = new Map([...xs].map((x) => [`da-${Math.round(x * 10)}`, x]));
  const southOf = (x: number) => `da-${Math.round(x * 10)}-w`, northOf = (x: number) => `da-${Math.round(x * 10)}-e`;
  const spur = (junction: string, first: string, speed = 1.0) => lanes.push({ a: junction, b: first, for: "vehicles", speed });
  // The reserve's east aisle (the reach trucks', whose floor waits on a fork height): its spine.
  chain([node("ra-s", [-25, -14]), node("ra-m", [-25, 0]), node("ra-n", [-25, 10])], (a, b) => drive(a, b, 1.5));
  spur(northOf(-25), "ra-s", 1.5);
  // Each forklift's parking bay: a dead end south of the westbound lane between a dock and its staging lane, the truck
  // facing into it, its tail clear of the lane.
  site.forklifts.forEach((f) => {
    const bay = node(`pk-${f.id}`, [f.at[0], f.at[1]], "park");
    spur(southOf(f.at[0]), bay, 1.0);
    places.push({ id: `park-${f.id}`, kind: "park", node: bay, at: [f.at[0], f.at[1], 0], facing: -Math.PI / 2 });
  });

  for (const b of site.inbound) {
    // Into the trailer: the dock's mouth (4.6 m in front of the wall, so a truck lines up on a pallet of either row of the
    // trailer's door end before it gets there), then down the trailer's middle; its pallets two across.
    const spine = [node(`dk-${b.sku}`, [b.dockX, -26.0], "dock"), ...[0, 1, 2, 3, 4, 5, 6].map((k) => node(`tr-${b.sku}-${k}`, [b.dockX, -31.5 - 2 * k]))];
    spur(southOf(b.dockX), spine[0]!, 1.0);
    chain(spine, (a, c) => drive(a, c, 0.8));
    slots(b.trailer, b.trailerPitch).forEach((p, k) => {
      // Its node: the deepest of the trailer's middle at least 4 m short of where a forklift docks to take it (its
      // `forks` short of the pallet), so a truck has the room to come over to a pallet of either row, square to it: from
      // 2.5 m it came 0.73 m across to the trailer's left row still turning, and its forks met the pallet's side.
      const y = (id: string) => nodes.find((n) => n.id === id)!.at[1];
      const near = spine.filter((id) => y(id) >= p[1] + site.forklift.forks + 4).reduce((best, id) => (y(id) < y(best) ? id : best), spine[0]!);
      places.push({ id: `trailer-${b.sku}-${k + 1}`, kind: "trailer", node: near, at: [p[0], p[1], 0], facing: -Math.PI / 2, location: `dock-in-${b.sku}` });
    });
    // The staging lane: a dead end south of the aisle; its deepest position first. A truck stands at its node with its
    // counterweight clear of the westbound lane (2.13 m of it behind its front axle), and docks to a pallet's place from
    // there: the position nearest the aisle, which it would work with its tail over the lane, is none of the floor's
    // (the plant's lane holds four). At 22.4 m a truck that set a pallet stood with its tail over the lane, and the next
    // truck along stopped short of it.
    const laneNodes = [node(`ln-${b.sku}-0`, [b.laneX, -22.9]), node(`ln-${b.sku}-1`, [b.laneX, -23.7], "station")];
    spur(southOf(b.laneX), laneNodes[0]!, 1.0);
    drive(laneNodes[0]!, laneNodes[1]!, 0.6);
    slots(b.lane, b.lanePitch).sort((p, q) => p[1] - q[1]).filter((p) => p[1] + site.forklift.forks <= -23.7 + 1e-6).forEach((p, k) => places.push({ id: `stage-${b.sku}-${k + 1}`, kind: "pallet", node: laneNodes[1]!, at: [p[0], p[1], 0], facing: -Math.PI / 2, location: `stage-${b.sku}` }));
  }

  // ── people: behind the flow bays, and from the sorter's lanes to the shipping trailers ──────────────────────────
  const REPLEN_Y = -6.2, fxs = site.forward.map((f) => f.replen.center[0]!);
  const behind = [node("rw-w", [Math.min(...fxs) - 2, REPLEN_Y]), ...fxs.map((x, i) => node(`rw-${site.forward[i]!.sku}`, [x, REPLEN_Y])), node("rw-e", [Math.max(...fxs) + 2, REPLEN_Y])];
  chain(behind, walk);
  for (const f of site.forward) {
    // A broken pallet's cases, as they stand (taken from the top), reached from the walk between the stack and the bay.
    slots(f.replen, f.replenPitch).forEach((p, k) => places.push({ id: `replen-${f.sku}-${k + 1}`, kind: "shelf", node: `rw-${f.sku}`, at: [p[0], p[1], r(p[2] + f.replenPitch[2]! / 2)], facing: Math.PI / 2, stand: [p[0], REPLEN_Y], location: `replen-${f.sku}` }));
    // The beds' high ends, where a case is let onto its lane and rolls to the pick face: its centre 25 mm in from the
    // bed's end (its tail out over the end; its wheels have no friction and the bed falls away, so it rolls in), as
    // near as a G1's two palms reach down to bed 1 (its centre a whole case in, 0.2 m, was 0.44 m from the nearer
    // shoulder of every stand clear of the bed, and two palms reach 0.425 m with the planner's margin).
    const z0 = f.flow.center[2]! - f.flow.size[2]! / 2, lanesN = Math.floor(f.flow.size[0]! / f.flowPitch[0]!), beds = Math.floor(f.flow.size[2]! / f.flowPitch[2]!), back = f.flow.center[1]! + f.flow.size[1]! / 2 - 0.025;
    for (let bed = 0; bed < beds; bed++)
      for (let l = 0; l < lanesN; l++) {
        const x = f.flow.center[0]! - f.flow.size[0]! / 2 + f.flowPitch[0]! * (l + 0.5);
        places.push({ id: `flow-${f.sku}-${bed + 1}-${l + 1}`, kind: "shelf", node: `rw-${f.sku}`, at: [r(x), r(back), r(z0 + bed * f.flowPitch[2]! + 0.17)], facing: -Math.PI / 2, stand: [r(x), REPLEN_Y], location: `flow-${f.sku}` });
      }
    // The beds' low ends, at the pick face on the AMRs' side: where a case rolled down to stands, taken from the front
    // by the person who loads an AMR (from the back, every case an AMR was to carry was a walk round the bay away).
    // The case there stands against the stop: its middle half a slot in from the face, on the bed where it has fallen
    // (placed 0.12 m in, a case 0.6 m deep hung out over the stop and lay on it, tilted).
    const front = f.flow.center[1]! - f.flow.size[1]! / 2, face = node(`fw-${f.sku}`, [f.flow.center[0]! + 0.75, front - 0.6]), fall = f.flowFall * (f.flow.size[1]! - f.flowPitch[1]! / 2);
    for (let bed = 0; bed < beds; bed++)
      for (let l = 0; l < lanesN; l++) {
        const x = f.flow.center[0]! - f.flow.size[0]! / 2 + f.flowPitch[0]! * (l + 0.5);
        places.push({ id: `face-${f.sku}-${bed + 1}-${l + 1}`, kind: "shelf", node: face, at: [r(x), r(front + f.flowPitch[1]! / 2), r(z0 + bed * f.flowPitch[2]! - fall + 0.17)], facing: Math.PI / 2, stand: [r(x), r(front - 0.28)], location: `flow-${f.sku}` });
      }
  }
  // The walk along the pick faces, on the AMRs' side, joined to the walk behind the bays at both ends: a person who
  // loads an AMR goes round to the front.
  if (site.inEngine.includes("amrs")) {
    const fy = nodes.find((n) => n.id === `fw-${site.forward[0]!.sku}`)!.at[1];
    const ends = [node("fw-w", [nodes.find((n) => n.id === "rw-w")!.at[0], fy]), ...site.forward.map((f) => `fw-${f.sku}`), node("fw-e", [nodes.find((n) => n.id === "rw-e")!.at[0], fy])];
    chain(ends, walk);
    walk("rw-w", "fw-w");
    walk("rw-e", "fw-e");
  }
  // The sorter's lanes' ends are joined, so a loader may take any carrier's parcels.
  chain(site.outbound.map((o) => `sl-${o.carrier}`).sort((a, b) => nodes.find((n) => n.id === a)?.at[0]! - nodes.find((n) => n.id === b)?.at[0]!), walk);
  for (const o of site.outbound) {
    // From the lane's end, over the dock aisle at a crossing where people go first, to the trailer's back.
    const lx = o.lane.center[0]!, top = o.lane.center[1]! - o.lane.size[1]! / 2;
    const ids = [node(`sl-${o.carrier}`, [lx + 0.6, top + 0.8]), node(`sl-${o.carrier}-s`, [lx + 0.6, -17.6]), node(`x-${o.carrier}`, [o.dockX + 1.2, AISLE], "crossing", { priority: "people" }), node(`sd-${o.carrier}`, [o.dockX + 1.0, -28.4]), node(`st-${o.carrier}`, [o.dockX, -31.4])];
    chain(ids, walk);
    // A lane's parcels wait in a row along the loader's side (`lane`: that row); a loader stands 0.54 m from them, the
    // middle of what two palms close on (0.45 to 0.6 m; sim-floor's TAKE_AT): from the lane's edge, a parcel on its far half was 0.73 m out of
    // reach and the step closer met the lane.
    slots(o.lane, o.lanePitch).forEach((p, k) => places.push({ id: `lane-${o.carrier}-${k + 1}`, kind: "shelf", node: `sl-${o.carrier}`, at: [p[0], p[1], r(p[2] + 0.08)], facing: Math.PI, stand: [r(p[0] + 0.54), p[1]], location: `lane-${o.carrier}` }));
    // A trailer is loaded as a loader loads one: a wall at a time from its nose, each wall across and up before the next
    // (`wallOrder`), so a loader always stands on the trailer's floor in front of the wall it builds (filled a layer at a
    // time, the floor was a layer of parcels before the second layer began, and a loader walked onto them). It stands at
    // least 35 cm in from the trailer's walls (at a slot by a wall it stood against the wall, its tote in the way, and got
    // no nearer), 0.4 m from a slot it squats to (a person squatting reaches 0.45 to 0.5 m out; from 0.6 m every low put
    // was refused, and from 0.45 m a slot by the wall, 0.2 m to the side of its stand, was 0.49 m off), and 0.5 m from a
    // slot on the floor, where it half-kneels: its right knee comes down about 0.35 m ahead of where its hips stood, and
    // from 0.4 m the shortest look set the parcel on her own toes (sim-humanoid.js KNEEL_*).
    const tx = o.trailer.center[0]!, room = o.trailer.size[0]! / 2 - 0.35, floorZ = o.trailer.center[2]! - o.trailer.size[2]! / 2;
    const standAt = (p: V3): XY => [r(Math.min(tx + room, Math.max(tx - room, p[0]))), r(p[1] + (p[2] < floorZ + 1e-6 ? 0.5 : 0.4))];
    wallOrder(slots(o.trailer, o.trailerPitch)).forEach((p, k) => places.push({ id: `out-${o.carrier}-${k + 1}`, kind: "shelf", node: `st-${o.carrier}`, at: [p[0], p[1], r(p[2] + 0.08)], facing: -Math.PI / 2, stand: standAt(p), location: `dock-out-${o.carrier}` }));
  }
  // The aisle's two lanes, joined at both ends (no stretch of it is a corridor one vehicle holds whole), with a node at
  // each spur's x and at each people's crossing.
  const xAt = (id: string) => xOf.get(id) ?? nodes.find((n) => n.id === id)!.at[0];
  const aisleAll = [...new Set([...aisleIds, ...site.outbound.map((o) => `x-${o.carrier}`)])].sort((a, b) => xAt(a) - xAt(b));
  const east = aisleAll.map((id) => node(`${id}-e`, [xAt(id), AISLE + 0.8]));
  const westL = aisleAll.map((id) => node(`${id}-w`, [xAt(id), AISLE - 0.8]));
  const oneway = (a: string, b: string) => lanes.push({ a, b, for: "vehicles", oneway: true, speed: 2.0 });
  chain(east, oneway);
  chain([...westL].reverse(), oneway);
  oneway(east.at(-1)!, westL.at(-1)!);
  oneway(westL[0]!, east[0]!);
  // A turning loop east of the receiving docks, on the open floor north of the aisle: a truck going east comes back west
  // there (no turn of more than 1.6 rad at a node), not at the aisle's east end 77 m on.
  chain([northOf(-20), node("tl-1", [-18.4, -17.1]), node("tl-2", [-20.3, -15.9]), node("tl-3", [-22.2, -17.1]), southOf(-22)], oneway);
  // The people's own way between the replenishment walk and the dock aisle's south side is the hall's walkways: a person's
  // planner takes the open floor (sim-paths.js), the lanes above are where it works.

  // ── the AMRs' loop: one way round, as an AMR fleet's aisles run, so two AMRs never meet head on. West along the pick
  // faces (y −12.75), round the west end, east past the parking places (y −13.75), north at x 10, west past the pick
  // stations' stops (y 6.3), and south at x −6.5 back to the faces: a spur to each handover place (a pick face, a
  // station's stop) and each parking place, its own dead end off the loop, backed out of onto it. On one two-way lane
  // the loaded AMRs going east met the empty ones going west: they stood nose to nose for 45 s at a time, gave way into
  // the parking spurs, and met again (2026-11-24, eight minutes: 32 deadlocks). Each spur is long enough that an AMR at
  // its end is its own length and the floor's clearance (1.4 m) and a docking's few centimetres from the loop, so it
  // gives the loop's node at its mouth back: with the spurs 1.0 to 1.25 m long, an AMR docked at a pick face or parked held the loop shut behind it. At y
  // −11.4 the faces' lane ran 0.4 m into an AMR docked at a pick face (its deck 0.8 m long, its middle at the handover,
  // 1.9 m out from the face), and every AMR that drove past one struck it.
  const AMR_W = -12.75, AMR_E = -13.75, QUEUE_Y = 6.3, UP_X = 10, DOWN_X = -6.5, WEST_X = -21;
  const loop = (a: string, b: string) => lanes.push({ a, b, for: "vehicles", oneway: true, speed: 1.2 });
  const faces = site.handovers.filter((h) => h.at[1] < 0).sort((a, b) => a.at[0] - b.at[0]), stops = site.handovers.filter((h) => h.at[1] > 0).sort((a, b) => a.at[0] - b.at[0]);
  // Each AMR parks where it is placed (south of the loop), its own dead end off it: a waiting place (homed on the
  // loop's nodes in turn, six AMRs on four nodes, two started on one and the floor refused the scene).
  const parkAt = site.inEngine.includes("amrs") ? site.amrs.map((a, k) => ({ lane: node(`al-pk-${k + 1}`, [a.at[0], AMR_E]), park: node(`amr-park-${k + 1}`, [a.at[0], a.at[1]], "wait"), x: a.at[0] })) : [];
  // westbound along the faces, from the down link to the west end
  const loopW = [node("al-dn-s", [DOWN_X, AMR_W]), ...faces.map((h, k) => ({ id: node(`al-${k}`, [h.at[0], AMR_W]), x: h.at[0] })).sort((a, b) => b.x - a.x).map((n) => n.id), node("al-w-n", [WEST_X, AMR_W])];
  // eastbound past the parks, from the west end to the up link
  const loopE = [node("al-w-s", [WEST_X, AMR_E]), ...parkAt.sort((a, b) => a.x - b.x).map((p) => p.lane), node("al-up-s", [UP_X, AMR_E])];
  // westbound past the stations' stops, from the up link to the down link
  const loopN = [node("al-up-n", [UP_X, QUEUE_Y]), ...stops.map((h, k) => ({ id: node(`aq-${k}`, [h.at[0], QUEUE_Y]), x: h.at[0] })).sort((a, b) => b.x - a.x).map((n) => n.id), node("al-dn-n", [DOWN_X, QUEUE_Y])];
  chain(loopW, loop);
  // round the west end on an arc (a half circle 1 m across, 45 degrees at each node): turned on the spot through two
  // right angles 1 m apart, an AMR took 45 to 60 s to come round
  chain(["al-w-n", node("al-w-1", [WEST_X - 0.35, AMR_W - 0.15]), node("al-w-2", [WEST_X - 0.5, (AMR_W + AMR_E) / 2]), node("al-w-3", [WEST_X - 0.35, AMR_E + 0.15]), "al-w-s"], loop);
  chain(loopE, loop);
  loop("al-up-s", "al-up-n");
  chain(loopN, loop);
  loop("al-dn-n", "al-dn-s");
  parkAt.forEach((p) => drive(p.lane, p.park, 0.6));
  site.handovers.forEach((h, k) => {
    const from = h.at[1] < 0 ? `al-${faces.indexOf(h)}` : `aq-${stops.indexOf(h)}`, id = node(`ho-${k}`, [h.at[0], h.at[1] < 0 ? h.at[1] - 0.5 : h.at[1] - 0.5], "station");
    drive(from, id, 0.6);
    places.push({ id: `handover-${k}`, kind: "handover", node: id, at: [h.at[0], h.at[1], 0], facing: Math.PI / 2, location: h.location, ...(h.present ? { present: true } : {}) });
  });
  const look = (i: number) => ({ body: i % 3 === 1 ? "feminine" : "masculine", height_m: r(1.64 + ((i * 37) % 21) / 100), skin: [[0.86, 0.66, 0.53], [0.58, 0.4, 0.29], [0.3, 0.2, 0.15], [0.42, 0.28, 0.2], [0.72, 0.52, 0.38]][i % 5], hair: [[0.1, 0.07, 0.05], [0.3, 0.18, 0.1], [0.55, 0.38, 0.2], [0.2, 0.15, 0.1]][(i * 3 + 1) % 4], bottom: [[0.18, 0.2, 0.26], [0.26, 0.26, 0.28], [0.3, 0.27, 0.22]][i % 3], top: [0.86, 0.93, 0.12], shoes: [0.12, 0.11, 0.1] });
  const F = site.forklift, PERSON = "../../devices/human-avatar/definition.tsx", FORKLIFT = "../../devices/counterbalance-forklift/definition.tsx";
  const robots: Record<string, unknown>[] = [], holds: Record<string, unknown>[] = [], policies: Record<string, unknown>[] = [];
  const workers: Record<string, unknown>[] = [], vehicles: Record<string, unknown>[] = [];
  site.forklifts.forEach((f, i) => {
    robots.push({ id: f.id, device: FORKLIFT, at: [f.at[0], f.at[1], 0], yaw: r(-Math.PI / 2) });
    policies.push({ id: `${f.id}-drive`, kind: "vehicle", unit: f.id, class: "forklift", capacity_kg: F.capacity_kg, driver: f.driver, chassis: `${f.id}-${F.chassis}`, lift: { joint: F.lift }, drive: { wheels: F.wheels, radius: F.radius, steer: F.steer, wheelbase: F.wheelbase } });
    vehicles.push({ unit: f.id, class: "forklift", home: `pk-${f.id}`, footprint: F.footprint, forks: F.forks });
    // Its driver starts in its seat over the engine hood (its hips there: chassis frame, about its centre of mass; the
    // model's [-0.91, 0, 1.115]), held there as by a seat belt. It does not get on or off: a person climbs only by its
    // joints' torques, and no controller does that yet (docs/next/sim-people.md § getting on and off a vehicle).
    robots.push({ id: f.driver, device: PERSON, at: [f.at[0], r(f.at[1] + DRIVER_BEHIND), DRIVER_UP], yaw: r(-Math.PI / 2), seat: { by: `${f.id}-${F.chassis}`, at: [0.234, 0, 0.404] }, look: look(i) });
    policies.push({ id: `${f.driver}-harness`, kind: "humanoid", unit: f.driver });
    workers.push({ unit: f.driver, role: "forklift-driver", ppe: ["hi-vis-vest", "safety-shoes", "hard-hat"], home: `pk-${f.id}`, vehicle: f.id });
  });
  // With the AMRs in the engine, a material handler at the pick faces loads them (`faceHandler`).
  const faceHandlers = site.inEngine.includes("amrs") ? [{ id: site.faceHandler, home: `fw-${site.forward[1]!.sku}` }] : [];
  const people: { id: string; home: string; at?: XY }[] = [{ id: site.replenisher, home: `rw-${site.forward[1]!.sku}` }, ...site.loaders.map((id, k) => ({ id, home: `sl-${site.outbound[k]!.carrier}` })), ...faceHandlers];
  people.forEach((p, i) => {
    const at = p.at ?? nodes.find((n) => n.id === p.home)!.at;
    robots.push({ id: p.id, device: PERSON, at: [at[0], at[1], 0], yaw: 0, look: look(i + 2) });
    policies.push({ id: `${p.id}-harness`, kind: "humanoid", unit: p.id });
    workers.push({ unit: p.id, role: "material-handler", ppe: ["hi-vis-vest", "safety-shoes", "gloves"], home: p.home });
  });
  // The AMRs: on the lane by the pick faces, a deck that carries a case, a battery the fleet charges.
  if (site.inEngine.includes("amrs"))
    site.amrs.forEach((a, k) => {
      robots.push({ id: a.id, device: "../../devices/amr/definition.tsx", at: [a.at[0], a.at[1], 0], yaw: r(Math.PI / 2) });
      policies.push({ id: `${a.id}-drive`, kind: "vehicle", unit: a.id, class: "amr", chassis: `${a.id}-${site.amr.chassis}`, drive: { wheels: site.amr.wheels, radius: site.amr.radius, track: site.amr.track } });
      vehicles.push({ unit: a.id, class: "amr", home: `amr-park-${k + 1}`, footprint: site.amr.footprint, deck: [0, 0, site.amr.deck], battery: { wh: 1200, soc: [0.9, 0.8, 0.7, 0.85, 0.6, 0.95][k % 6], wh_per_m: 2.5, idle_w: 60, charge_w: 1800 } });
    });
  // The G1s: Unitree's walking policy holds each up and walks it; its skills' executor runs the programs the floor
  // compiles from the plant's moves (a case from a broken pallet onto a flow bed's high end).
  const WALK = "../../devices/unitree-g1/policies/walk.onnx";
  if (site.inEngine.includes("g1s"))
    site.g1s.forEach((g) => {
      robots.push({ id: g.id, device: "../../devices/unitree-g1-dex3/definition.tsx", at: [g.at[0], g.at[1], 0], yaw: r(g.heading) });
      policies.push({ id: `${g.id}-loco`, kind: "locomotion", unit: g.id, model: WALK, mode: "stand" }, { id: `${g.id}-skills`, kind: "skills", unit: g.id });
    });
  const floor = {
    id: "floor", kind: "floor", hz: 5, clock: "08:00",
    shifts: [{ id: "day", start: "06:00", end: "14:30", breaks: [{ at: "10:00", minutes: 15 }], label: "Day shift" }],
    network: { nodes, lanes },
    zones: [{ id: "dock-aisle", kind: "speed", area: [[-58, -21.5], [58, -21.5], [58, -18.5], [-58, -18.5]], speed: 2.0, label: "Dock aisle: 2 m/s" }],
    safety: { near_miss_m: 0.5, near_m: 3, near_speed: 1.0, react_s: 0.5, brake_m_s2: 1.5 },
    traffic: { max_wait_s: 45 },
    places,
    workers: workers.map((w) => ({ ...w, shift: "day" })),
    vehicles,
    ...(site.inEngine.includes("g1s") ? { robots: site.g1s.map((g) => ({ unit: g.id })) } : {}),
  };
  return { robots, holds, policies: [...policies, floor] };
}

/**
 * The floor of a site: its robots, its holds and its policies (the floor's last). A class, not an exported function: the
 * code sandbox runs an imported function that builds lists twice (docs/next/factories.md § the building and its light).
 */
export class FloorPlan {
  robots: Record<string, unknown>[];
  holds: Record<string, unknown>[];
  policies: Record<string, unknown>[];
  constructor(site: Site) {
    const f = floorOf(site);
    this.robots = f.robots;
    this.holds = f.holds;
    this.policies = f.policies;
  }
}
