// Factory D: a logistics and fulfilment centre that works (docs/factories.md). A design in code; its runs are simulated.
//
// The flow, and the zones that hold it (each a reusable file of ../library, placed by ref):
//
//   inbound trucks     53 ft trailers backed to three of the six receiving docks (../library/zones/receiving-docks)
//   receiving          counterbalance forklifts unload each pallet to its dock's staging lane
//   putaway            reach trucks take each pallet to a position of the SKU's reserve aisles (reserve-storage)
//   replenishment      reach trucks let a pallet down behind its SKU's carton flow bay, where it is broken into its
//                      cases; two Unitree G1s and a person load the cases into the bay's beds from the back (forward-pick)
//   goods to person    AMRs bring a case from a bay's pick face to the pick stations (gtp-pick); pickers pick each
//                      order's units into an order tote on the put wall
//   conveying          the totes ride the takeaway rollers and belts, and a spiral lifts them to the pack mezzanine
//   packing            packers pack each order into a carton with dunnage, weigh and label it (pack-mezzanine)
//   sortation          a spiral takes the parcels down; the sliding-shoe sorter diverts each to its carrier's lane
//   outbound           loaders take each lane's parcels into its carrier's trailer (shipping-docks); trucks leave on
//                      a schedule
//
// Inventory is the operations model's entities (docs/factories.md § 2), each a body of the scene drawn as its own model:
// pallets of cases (cloud://home/user-commandagi/global/devices/pallet-load at each SKU's case size), the cases (carton), order totes (tote)
// and parcels (carton). Orders arrive on a schedule written below (a seeded Poisson stream); the operations system
// routes them; its events are the run's record, and the metrics come from them alone
// (scripts/workbench/fulfilment-run.mjs; its pictures: scripts/workbench/capture-factory.mjs).
//
// What is measured and what is configured: every machine's sizes and ratings are its definition's, with their basis.
// The cycle times, the travel times and the order mix below are configured (a planner's numbers, each with its reason
// beside it), so a run's numbers are a simulation's: synthetic, and labelled so (docs/factories.md § 4).
//
// The frame: millimetres, the hall's (./building.3d.tsx): x along it, y across it, the dock wall at y = −30 m, z up.
//
// When the scene plays, every feature of the document is held still (`dynamics`: `*` fixed), as in Factory C: the
// building, its bollards and its fittings stand. Unbound, they fell and flew about the docks at Play (2026-11-23).
import * as receiving from "../library/zones/receiving-docks/receiving-docks.3d.tsx";
import * as reserve from "../library/zones/reserve-storage/reserve-storage.3d.tsx";
import * as forward from "../library/zones/forward-pick/forward-pick.3d.tsx";
import * as gtp from "../library/zones/gtp-pick/gtp-pick.3d.tsx";
import * as packZone from "../library/zones/pack-mezzanine/pack-mezzanine.3d.tsx";
import * as shipping from "../library/zones/shipping-docks/shipping-docks.3d.tsx";
import * as dock from "../library/cells/dock-position/dock-position.3d.tsx";
import * as gtpCell from "../library/cells/gtp-station/gtp-station.3d.tsx";
import { flatUnits, placeElements, unique, unitElements, type Place, type Unit } from "../library/lib/layout.tsx";
import { definitionOf } from "../kit/machine.tsx";
import * as forkliftModel from "../../devices/counterbalance-forklift/model.3d.tsx";
import * as amrModel from "../../devices/amr/model.3d.tsx";
import { DRIVER_BEHIND, DRIVER_UP, FloorPlan } from "./floor.tsx";

type V3 = [number, number, number];
const R = (v: number) => Math.round(v * 1000) / 1000;

// ── where the zones stand ──────────────────────────────────────────────────────────────────────────────────────────
export const ZONES = {
  receiving: [-41250, -30000, 0] as V3,
  reserve: [-42790, 0, 0] as V3,
  forward: [-16000, -8000, 0] as V3,
  gtp: [2000, 9000, 0] as V3,
  pack: [32000, 5380, 0] as V3,
  shipping: [41250, -30000, 0] as V3,
};
/** A zone's point (mm) in the hall's frame, and a zone's operations zone (m) likewise. */
const at = (z: V3, p: readonly number[]): V3 => [R(z[0] + p[0]!), R(z[1] + p[1]!), R(z[2] + (p[2] ?? 0))];
const zoneIn = (z: V3, c: { center: readonly number[]; size: readonly number[] }) => ({ center: [R(c.center[0]! + z[0] / 1000), R(c.center[1]! + z[1] / 1000), R(c.center[2]! + z[2] / 1000)], size: c.size.map(R) });

// ── what is stored and moved: three SKUs, each its own case ────────────────────────────────────────────────────────
// Case sizes, what a case's contents weigh and how many units a case holds are configured: a light, a tall and a large
// case, so each SKU's pallets look like what they hold. SKU A is light goods (2 kg in a 400 × 300 × 200 mm case, about
// 2.6 kg with its board): the G1s replenish it, two palms holding at most 3.26 kg (g1-skills.js), and its pallets come
// two layers high, a pallet's worth fitting the waist-high roller table its cases are broken onto (REPLEN_TABLE).
export const SKUS = [
  { id: "a", label: "SKU A (light case)", caseMm: [400, 300, 200], contentsKg: 2, layers: 2, units: 6, aisles: [0, 1], table: true },
  { id: "b", label: "SKU B (tall case)", caseMm: [400, 330, 330], contentsKg: 6, layers: 4, units: 4, aisles: [2, 3], table: false },
  { id: "c", label: "SKU C (large case)", caseMm: [600, 400, 300], contentsKg: 6, layers: 4, units: 3, aisles: [4], table: false },
] as const;
/**
 * The light SKU's replenishment point: a gravity roller table at a G1's working height (rollers' top 650 mm, 10 ft
 * long), its cases one deep along it and up to three high, so every case is at the table's front edge within a two-palm
 * reach (0.44 m from a shoulder) of one standing at it.
 */
export const REPLEN_TABLE = { length_mm: 3048, height_mm: 650, layers: 3 };
const perLayer = (s: (typeof SKUS)[number]) => Math.floor((1219 + 3) / (s.caseMm[0] + 3)) * Math.floor((1016 + 3) / (s.caseMm[1] + 3));
/** A flow bay's slots for a SKU's case: a lane wide, the case's length (and 5 mm) deep, a bed high. */
/** How far a carton flow bed falls a metre toward its pick face. */
const FLOW_FALL = 0.042;
const flowSlots = (s: (typeof SKUS)[number]) => ({ pitch: [FORWARD[SKUS.indexOf(s)]!.flow.slots.pitch[0]!, (s.caseMm[0] + 5) / 1000, FORWARD[SKUS.indexOf(s)]!.flow.slots.pitch[2]!], yaw: Math.PI / 2 });
const flowCapacity = (s: (typeof SKUS)[number]) => { const p = flowSlots(s).pitch, z = FORWARD[0]!.flow.zone.size; return [0, 1, 2].reduce((n, i) => n * Math.floor((z[i]! + 1e-9) / p[i]!), 1); };
/** A replenishment point's slots for a SKU's broken pallets: their cases as they stood, as many layers as a pallet had. */
const replenSlots = (s: (typeof SKUS)[number]) => ({ pitch: s.caseMm.map((v, i) => (v + (i < 2 ? 12 : 3)) / 1000), yaw: 0 });
/** The light SKU's table: one deep, along the table, up to its layers (m). */
const tableZone = (i: number) => { const s = SKUS[i]!, c = FORWARD[i]!.replen.center; return { center: [c[0]!, c[1]!, R(REPLEN_TABLE.height_mm / 1000 + (REPLEN_TABLE.layers * (s.caseMm[2] + 3)) / 2000)], size: [R((REPLEN_TABLE.length_mm - 100) / 1000), R((s.caseMm[1] + 12) / 1000), R((REPLEN_TABLE.layers * (s.caseMm[2] + 3)) / 1000)] }; };
const replenZone = (i: number) => SKUS[i]!.table ? tableZone(i) : floorStack(i);
const floorStack = (i: number) => { const h = (SKUS[i]!.layers * (SKUS[i]!.caseMm[2] + 2)) / 1000; return { center: [FORWARD[i]!.replen.center[0]!, FORWARD[i]!.replen.center[1]!, R(h / 2)], size: [FORWARD[i]!.replen.size[0]!, FORWARD[i]!.replen.size[1]!, R(h)] }; };
/** How many bodies a zone's slots hold at a pitch (one layer when the pitch is taller than the zone). */
const fits = (zone: { center: number[]; size: number[] }, pitch: readonly number[]) => [0, 1, 2].reduce((n, i) => n * Math.max(1, Math.floor((zone.size[i]! + 1e-9) / pitch[i]!)), 1);
/** What a replenishment point holds: a table what its slots hold; a floor stack two pallets' cases. */
const replenCapacity = (s: (typeof SKUS)[number]) => s.table ? fits(replenZone(SKUS.indexOf(s)), replenSlots(s).pitch) : 2 * casesOf(s);
/** When a pallet is let down: when what is left and a pallet's cases fit (a layer's worth on a floor stack). */
const letdownAt = (s: (typeof SKUS)[number]) => Math.max(0, Math.min(Math.max(4, perLayer(s)), replenCapacity(s) - casesOf(s)));
/** A replenishment point's cases at the start: a broken pallet's, as many as its slots hold. */
const replenStart = (s: (typeof SKUS)[number]) => Math.min(STOCK.replenStart, fits(replenZone(SKUS.indexOf(s)), replenSlots(s).pitch));
const casesOf = (s: (typeof SKUS)[number]) => perLayer(s) * s.layers;
/** A pallet load's height and where its mass centre stands (m): what a zone's slot holds it at. */
const loadHigh = (s: (typeof SKUS)[number]) => (121 + s.layers * s.caseMm[2]) / 1000;

// ── the docks, the trailers and the reserve ────────────────────────────────────────────────────────────────────────
const RECV = receiving.DOCKS.map((d) => ({ ...d, hx: ZONES.receiving[0] + d.x }));
const SHIP = shipping.DOCKS.map((d) => ({ ...d, hx: ZONES.shipping[0] + d.x }));
/** The inbound trailers (one SKU each) and the outbound ones (one carrier each), at docks 1, 3 and 5 of each side. */
// Each inbound trailer's pallets are staged in the next dock's lane, so the way into the trailer stays clear.
const INBOUND = SKUS.map((s, i) => ({ sku: s, dock: RECV[2 * i]!, lane: RECV[2 * i + 1]! }));
export const CARRIERS = [
  { id: "ups", label: "UPS Ground", dock: SHIP[0]!, item: "ord-ups" },
  { id: "fedex", label: "FedEx Home", dock: SHIP[2]!, item: "ord-fedex" },
  { id: "usps", label: "USPS Ground Advantage", dock: SHIP[4]!, item: "ord-usps" },
];
const trailerAt = (x: number): V3 => [R(x), R(-30000 + dock.TRAILER.at[1]), dock.TRAILER.at[2]];
/** Pallets in a trailer: two across, fifteen deep from its doors (m). */
// A trailer is loaded straight: two pallets across, each with its 40 in face (its fork entry) to the door, so a
// forklift takes them from the door end. Loaded turned (48 in across, yaw 0), the forks met the stringers' sides.
const TRAILER_PITCH = [1.04, 1.25, 1.5];
const trailerPallets = (x: number) => ({ center: [R(x / 1000), R((-30000 + dock.TRAILER.at[1]) / 1000 - 8.05), 0.75], size: [2.5, 15.6, 1.5] });
/** Parcels in a trailer's back, on its floor, three high. */
const trailerParcels = (x: number) => ({ center: [R(x / 1000), R((-30000 + dock.TRAILER.at[1]) / 1000 - 2.5), 0.45], size: [2.4, 4.2, 0.9] });
const lane = (x: number) => zoneIn(ZONES.receiving, receiving.laneZone(x - ZONES.receiving[0]));
const RESERVE = reserve.POSITIONS.map((r) => ({ ...r, zone: zoneIn(ZONES.reserve, r.zone) }));
const FORWARD = forward.BAYS.map((b) => { const z = forward.zonesOf(b); return { ...b, flow: { ...z.flow, zone: zoneIn(ZONES.forward, z.flow.zone) }, replen: { ...zoneIn(ZONES.forward, z.replen), pitch: z.replen.pitch } }; });

/** The slot positions of a zone, as the bridge fills them (sim-ops-bridge.js slotsOf): x first, then y, then z (m). */
function slots(zone: { center: number[]; size: number[] }, pitch: readonly number[], high: number, n: number): V3[] {
  const c = zone.center, s = zone.size, k = [0, 1, 2].map((i) => Math.max(1, Math.floor((s[i]! + 1e-9) / pitch[i]!)));
  return Array.from({ length: n }, (_, j) => {
    const ix = j % k[0]!, iy = Math.floor(j / k[0]!) % k[1]!, iz = Math.floor(j / (k[0]! * k[1]!));
    return [c[0]! - s[0]! / 2 + pitch[0]! * (ix + 0.5), c[1]! - s[1]! / 2 + pitch[1]! * (iy + 0.5), c[2]! - s[2]! / 2 + high / 2 + pitch[2]! * iz + 0.001];
  });
}

// ── the entities' bodies: pools of units, each drawn as its own model ─────────────────────────────────────────────
// A pool holds as many as the zones that show its item can hold at once; the first stand where the plant's stock
// starts (so the design shows the plant as its run begins), the rest wait under the slab until the plant places them.
const poolUnits: Unit[] = [];
const pools: Record<string, string[]> = {};
let parked = 0;
function pool(key: string, name: string, device: string, inputs: Record<string, number>, n: number, starts: { at: V3; yaw: number }[]) {
  const ids: string[] = [];
  for (let k = 0; k < n; k++) {
    const id = `${key}-${k + 1}`, s = starts[k];
    const where: V3 = s ? [R(s.at[0] * 1000), R(s.at[1] * 1000), 0] : [R(-58000 + (parked % 100) * 1200), R(-28000 + Math.floor(parked++ / 100) * 1500), -3000];
    // The unit stands on the floor of its slot: its origin is its bottom's middle, the slot's z its mass centre.
    if (s) where[2] = R(s.at[2] * 1000);
    ids.push(id);
    poolUnits.push({ id, name: `${name} ${k + 1}`, device, at: where, turn: R(((s?.yaw ?? 0) * 180) / Math.PI), inputs });
  }
  pools[key] = ids;
  return ids;
}
/** A slot's floor: the slot's mass centre less half the body's height (the units' origins are their bottoms). */
const floorOf = (p: V3, high: number): V3 => [p[0], p[1], R(p[2] - high / 2)];

// Initial stock: each SKU's reserve units eight pallets each, its replenishment point a broken pallet's cases, its
// flow bay two thirds full. Inbound: one trailer of 22 pallets a SKU in the first half hour.
export const STOCK = { reservePerUnit: 8, inboundPerTruck: 22, flowStart: 72, replenStart: 30 };
const reserveOf = (s: (typeof SKUS)[number]) => RESERVE.filter((r) => s.aisles.some((a) => r.aisle === `aisle${a + 1}`));
for (const s of SKUS) {
  const high = loadHigh(s), ins = { case_length_mm: s.caseMm[0], case_width_mm: s.caseMm[1], case_height_mm: s.caseMm[2], layers: s.layers };
  const starts = [
    ...reserveOf(s).flatMap((r) => slots(r.zone, r.slots.pitch, high, STOCK.reservePerUnit).map((p) => ({ at: floorOf(p, high), yaw: Math.PI / 2 }))),
    ...slots(trailerPallets(INBOUND.find((x) => x.sku.id === s.id)!.dock.hx), TRAILER_PITCH, high, STOCK.inboundPerTruck).map((p) => ({ at: floorOf(p, high), yaw: Math.PI / 2 })),
  ];
  pool(`pallet-${s.id}`, `${s.label} pallet`, "pallet-load", ins, starts.length + 6, starts);
  const caseHigh = s.caseMm[2] / 1000, bay = FORWARD[SKUS.indexOf(s)]!;
  const caseStarts = [
    ...slots(bay.flow.zone, flowSlots(s).pitch, caseHigh, Math.min(STOCK.flowStart, flowCapacity(s) - 6)).map((p) => ({ at: floorOf(p, caseHigh), yaw: Math.PI / 2 })),
    ...slots(replenZone(SKUS.indexOf(s)), replenSlots(s).pitch, caseHigh, replenStart(s)).map((p) => ({ at: floorOf(p, caseHigh), yaw: 0 })),
  ];
  pool(`case-${s.id}`, `${s.label} case`, "carton", { length_mm: s.caseMm[0], width_mm: s.caseMm[1], height_mm: s.caseMm[2], contents_kg: s.contentsKg, free: 1 }, flowCapacity(s) + 2 * casesOf(s) + 4, caseStarts);
}
// Order totes and parcels: one pool each, which the three carriers' orders share.
pool("tote", "Order tote", "tote", { free: 1, contents_kg: 2 }, 64, []);
pool("parcel", "Parcel", "carton", { length_mm: 356, width_mm: 279, height_mm: 152, contents_kg: 1.5, free: 1 }, 120, []);
const TOTE_SIZE = [0.6, 0.4, 0.32], PARCEL_SIZE = [0.356, 0.279, 0.152];

// ── the people, the vehicles and the robots ───────────────────────────────────────────────────────────────────────
const crew: Unit[] = [];
const add = (id: string, name: string, device: string, p: V3, heading: number, inputs?: Record<string, number>) => crew.push({ id, name, device, at: p.map(R) as V3, turn: R((heading * 180) / Math.PI), ...(inputs ? { inputs } : {}) });
// Counterbalance forklifts unload the trailers; their drivers ride them, in their seats from the start (floor.tsx).
// Each forklift parks in a bay south of the dock aisle, facing south, its front axle 4.2 m off the aisle's middle (its
// tail clear of the westbound lane). Forklift 1's bay is east of SKU A's staging lane
// (between it and SKU B's dock), so it backs out and drives west to SKU A's trailer: in the bay west of that lane it
// had to go round the aisle's turning loop to reach a dock 1.9 m away. Forklift 2's is between SKU C's dock and lane.
const PARKS = [[INBOUND[0]!.lane.hx, INBOUND[1]!.dock.hx], [INBOUND[2]!.dock.hx, INBOUND[2]!.lane.hx]].map(([a, b]) => [R((a! + b!) / 2), -24200] as const);
add("fl-1", "Forklift 1", "counterbalance-forklift", [PARKS[0]![0], PARKS[0]![1], 0], -Math.PI / 2);
add("fl-2", "Forklift 2", "counterbalance-forklift", [PARKS[1]![0], PARKS[1]![1], 0], -Math.PI / 2);
PARKS.forEach((p, i) => add(`dr-${i + 1}`, `Forklift ${i + 1}'s driver`, "human-avatar", [p[0], p[1] + DRIVER_BEHIND * 1000, DRIVER_UP * 1000], -Math.PI / 2));
// Reach trucks put away and let down, in the reserve's east aisle and its aisles.
add("rt-1", "Reach truck 1", "reach-truck", [-25000, -12000, 0], Math.PI / 2, { lift_mm: 5025 });
add("rt-2", "Reach truck 2", "reach-truck", [-25000, -1000, 0], Math.PI / 2, { lift_mm: 5025 });
add("rt-3", "Reach truck 3", "reach-truck", [-25000, 9000, 0], -Math.PI / 2, { lift_mm: 5025 });
// An electric pallet jack takes the empty pallets to the stack.
add("pj-1", "Pallet jack", "electric-pallet-jack", [-22000, -1500, 0], 0);
// AMRs: six at their parking places, a row on the open floor south of their loop (y −15.3 m: 1.55 m off the loop's
// eastbound side, so a parked AMR leaves the loop free), each its own dead end off the loop (floor.tsx): placed at the
// stations' stops and on the lane, two started on one node and the floor refused the scene, and a parked AMR held a
// station's stop.
[0, 1600, 3200, 4800, 6400, 8000].forEach((x, i) => add(`amr-${i + 1}`, `AMR ${i + 1}`, "amr", [x, -15300, 0], Math.PI / 2));
// Two G1s and a person replenish the carton flow bays from behind.
add("g1-1", "G1 1 (replenishment)", "unitree-g1-dex3", [-19300, -6300, 0], -Math.PI / 2);
add("g1-2", "G1 2 (replenishment)", "unitree-g1-dex3", [-12700, -6300, 0], -Math.PI / 2);
add("rp-1", "Replenisher", "human-avatar", [-16000, -6300, 0], -Math.PI / 2);
// A material handler at the pick faces, on the AMRs' side: it loads each AMR with the case it carries to a station.
add("mh-1", "Material handler", "human-avatar", [-15250, -9819, 0], -Math.PI / 2);
// Pickers at the stations, packers on the mezzanine, loaders at the lanes, the receiving clerk, the drivers.
gtp.STATIONS.forEach((s, i) => add(`pk-${i + 1}`, `Picker ${i + 1}`, "human-avatar", at(ZONES.gtp, [s.x + gtpCell.PICKER[0], gtpCell.PICKER[1], 0]), Math.PI / 2));
packZone.PACKERS.forEach((p, i) => add(`pa-${i + 1}`, `Packer ${i + 1}`, "human-avatar", at(ZONES.pack, p), Math.PI / 2));
CARRIERS.forEach((c, i) => add(`ld-${i + 1}`, `Loader ${i + 1} (${c.label})`, "human-avatar", [c.dock.hx + 1200, -21000, 0], -Math.PI / 2));
add("clerk", "Receiving clerk", "human-avatar", at(ZONES.receiving, receiving.BENCH.clerk), Math.PI / 2);
// The receiving clerk checks in what comes off the trucks at the check-in bench: scans the carton on it (its label on
// the near face, 40 × 30 × 30 cm, 10 cm to the clerk's right of the bench's middle and 6 cm in: pack-station's model),
// reads it, and looks to the dock. (Holding a part up to examine it, its arms came down at the end fast enough to
// twist its feet on the floor: scripts/sim/feet-on-floor.mjs.) Standing work only: walking under its joints' torques alone is not built
// (docs/next/sim-people.md), and a person here moves by nothing else.
const CLERK_AT = at(ZONES.receiving, receiving.BENCH.clerk), BENCH_AT = at(ZONES.receiving, receiving.BENCH.at);
const label: V3 = [R((BENCH_AT[0]! + 100) / 1000), R((BENCH_AT[1]! - 60 - 150 - 50) / 1000), 0.93];
// It is a robot of the scene, as the drivers are: a unit the scene drives only by naming it was drawn twice, its model
// where it was placed and its bodies where they went.
const CLERK_ROBOT = { id: "clerk", device: "../../devices/human-avatar/definition.tsx", at: [R(CLERK_AT[0]! / 1000), R(CLERK_AT[1]! / 1000), 0], yaw: R(Math.PI / 2),
  look: { body: "masculine", height_m: 1.76, skin: [0.42, 0.28, 0.2], hair: [0.1, 0.07, 0.05], top: [0.86, 0.93, 0.12], bottom: [0.18, 0.2, 0.26], shoes: [0.12, 0.11, 0.1] } };
const CLERK = { id: "clerk-harness", kind: "humanoid", unit: "clerk", repeat: true, routine: [
  { do: "reach", at: label, hand: "right", seconds: 3 },
  { do: "idle", activity: "look", at: label, seconds: 2 },
  { do: "idle", activity: "look", at: [R(CLERK_AT[0]! / 1000 + 6), R(CLERK_AT[1]! / 1000 + 2), 1.5], seconds: 3 },
] };

// ── the plant: the operations system ──────────────────────────────────────────────────────────────────────────────
/** A deterministic stream of orders: a Poisson process of `perHour` (a seeded LCG), each a carrier's mix. */
export const ORDER_STREAM = { seed: 20261121, perHour: 240, hours: 4, mix: [["ord-ups", 0.45], ["ord-fedex", 0.35], ["ord-usps", 0.2]] as const, dueAfter_s: 4 * 3600 };
function orders() {
  let x = ORDER_STREAM.seed >>> 0, t = 0;
  const rnd = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return (x + 0.5) / 4294967296; };
  const out: { id: string; item: string; qty: number; release_s: number; due_s: number }[] = [];
  for (let n = 1; ; n++) {
    t += (-Math.log(rnd()) * 3600) / ORDER_STREAM.perHour;
    if (t > ORDER_STREAM.hours * 3600) break;
    const u = rnd();
    let acc = 0, item: string = ORDER_STREAM.mix[0][0];
    for (const [it, w] of ORDER_STREAM.mix) { acc += w; if (u < acc) { item = it; break; } }
    out.push({ id: `SO-${String(100000 + n)}`, item, qty: 1, release_s: Math.round(t * 10) / 10, due_s: Math.round(t + ORDER_STREAM.dueAfter_s) });
  }
  return out;
}

const items = [
  ...SKUS.flatMap((s) => [
    { id: `pallet-${s.id}`, label: `${s.label}, a pallet of ${casesOf(s)} cases`, body: { units: pools[`pallet-${s.id}`]!, size: [1.219, 1.016, R(loadHigh(s))] } },
    { id: `case-${s.id}`, label: `${s.label}, a case of ${s.units}`, body: { units: pools[`case-${s.id}`]!, size: s.caseMm.map((v) => v / 1000) } },
    { id: `each-${s.id}`, label: `${s.label}, one unit` },
  ]),
  { id: "pallet-empty", label: "An empty pallet" },
  { id: "shipper", label: "A shipping carton, flat" },
  ...CARRIERS.map((c) => ({ id: c.item, label: `An order for ${c.label}`, body: { units: pools.tote!, size: TOTE_SIZE } })),
];
// Along the lane a parcel's slot is 0.5 m: two palms close on a parcel's two ends, and with 4 cm between parcels (0.4 m
// slots) a loader's hands did not get between them and pushed the next parcel off the row.
const LANE_PITCH = [0.3, 0.5, 0.17];
/**
 * A sorter lane's bed (the whole roller section), and where its parcels wait: one row along the loader's side (+x).
 * A sorter's takeaway lane justifies its parcels to the picker's side (a skewed-roller section after the divert): on the
 * lane's far half one waited 0.73 m out, beyond two palms' reach from its edge, and the loader's step closer met the lane.
 */
const laneBed = (i: number) => zoneIn(ZONES.shipping, shipping.LANES[i]!.zone);
const laneRow = (i: number) => { const z = laneBed(i); return { center: [R(z.center[0]! + z.size[0]! / 2 - LANE_PITCH[0]! / 2), z.center[1]!, z.center[2]!], size: [LANE_PITCH[0]!, z.size[1]!, z.size[2]!] }; };
const LANE_BEDS = new Map(CARRIERS.map((c, i) => [`lane-${c.id}`, laneBed(i)]));
const conveyor = (id: string, label: string, capacity: number, transit_s: number, to: string, zone?: object) => ({ id, label, kind: "conveyor", capacity, transit_s, to, ...(zone ? { zone } : {}) });
const locations = [
  ...INBOUND.map((x) => ({ id: `dock-in-${x.sku.id}`, label: `Inbound trailer at receiving ${x.dock.id}`, kind: "dock", capacity: 24, zone: trailerPallets(x.dock.hx), slots: { pitch: TRAILER_PITCH, yaw: Math.PI / 2 } })),
  ...INBOUND.map((x) => ({ id: `stage-${x.sku.id}`, label: `Staging lane of receiving ${x.dock.id}`, kind: "buffer", capacity: 4, zone: lane(x.lane.hx), slots: { pitch: [1.3, 1.3, 1.5], yaw: Math.PI / 2 } })),
  ...RESERVE.map((r) => ({ id: `res-${r.id}`, label: `Reserve ${r.id}`, kind: "store", capacity: r.capacity, zone: r.zone, slots: r.slots,
    stock: SKUS.filter((s) => s.aisles.some((a) => r.aisle === `aisle${a + 1}`)).map((s) => ({ item: `pallet-${s.id}`, qty: STOCK.reservePerUnit, lot: `R-${s.id.toUpperCase()}-0` })) })),
  ...SKUS.map((s, i) => ({ id: `replen-${s.id}`, label: `Replenishment point of ${s.label}`, kind: "buffer", capacity: replenCapacity(s), zone: replenZone(i), slots: replenSlots(s), stock: [{ item: `case-${s.id}`, qty: replenStart(s), lot: `L-${s.id.toUpperCase()}-0` }] })),
  ...SKUS.map((s, i) => ({ id: `flow-${s.id}`, label: `Carton flow bay of ${s.label}`, kind: "store", capacity: flowCapacity(s), zone: FORWARD[i]!.flow.zone, slots: flowSlots(s), stock: [{ item: `case-${s.id}`, qty: Math.min(STOCK.flowStart, flowCapacity(s) - 6), lot: `L-${s.id.toUpperCase()}-0` }] })),
  { id: "pallet-stack", label: "Empty pallet stack", kind: "store", capacity: 200 },
  { id: "gtp-in", label: "Pick stations' source shelves", kind: "buffer", capacity: 600 },
  conveyor("takeaway", "Takeaway rollers", 16, 32, "transfer", { ...zoneIn(ZONES.gtp, gtp.TAKEAWAY) }),
  conveyor("transfer", "Transfer belts", 16, 56, "lift-up", { ...zoneIn(ZONES.gtp, gtp.TRANSFER) }),
  conveyor("lift-up", "Spiral up to the mezzanine", 8, 40, "pack-in"),
  { id: "pack-in", label: "Pack-in belt", kind: "buffer", capacity: 16 + 400, zone: zoneIn(ZONES.pack, packZone.PACK_IN), slots: { pitch: [0.65, 0.42, 0.33] }, stock: [{ item: "shipper", qty: 400, lot: "SHIP-0" }] },
  conveyor("pack-out", "Pack-out belt", 20, 45, "drop", zoneIn(ZONES.pack, packZone.PACK_OUT)),
  conveyor("drop", "Spiral down and drop belts", 20, 70, "sort-in", zoneIn(ZONES.pack, packZone.DROP_LINE)),
  { id: "sort-in", label: "Induct belt", kind: "buffer", capacity: 4, zone: zoneIn(ZONES.shipping, shipping.INDUCT) },
  // A sorter lane holds what stands on its rollers, one deep (`fits`): while it is full its divert waits, as the sorter's
  // interlock holds its shoes, and the sorter backs up to the pack line, so a lane never overfills.
  ...CARRIERS.map((c, i) => ({ id: `lane-${c.id}`, label: `Sorter lane, ${c.label}`, kind: "store", capacity: fits(laneRow(i), LANE_PITCH), zone: laneRow(i), slots: { pitch: LANE_PITCH, yaw: Math.PI / 2 } })),
  ...CARRIERS.map((c) => ({ id: `dock-out-${c.id}`, label: `${c.label} trailer at shipping ${c.dock.id}`, kind: "dock", capacity: 600, zone: trailerParcels(c.dock.hx), slots: { pitch: [0.3, 0.38, 0.16] } })),
];
// Who works in the engine (`physical`: the floor carries its moves; floor.tsx), each group as its blocker clears
// (docs/next/factories.md § Factory D): the forklifts with their drivers. The G1s are ready for it (their walking and
// skills policies, the scene at 500 Hz while they are in) but every move the floor compiled for them was refused (a case
// of 6.5 kg is twice what two palms hold, and the stand it planned was out of reach); the AMRs carry a case on their
// decks round their loop, a material handler at the pick faces putting it on, but a case presented at a station's stop
// is never at the plant's stations (its location has no zone the AMR's deck stands in); the replenisher waits on its
// walk; the reach trucks and the pallet jack on their lowering. The rest keep their travel times.
const IN_ENGINE: string[] = ["forklifts"];
const resources = [
  { id: "forklifts", label: "Counterbalance forklifts and their drivers", kind: "vehicle", skills: ["unload"], members: ["fl-1", "fl-2"], ...(IN_ENGINE.includes("forklifts") ? { physical: true } : {}) },
  { id: "reach-trucks", label: "Reach trucks and their drivers", kind: "vehicle", skills: ["putaway", "letdown"], members: ["rt-1", "rt-2", "rt-3"] },
  { id: "pallet-jacks", label: "Electric pallet jack", kind: "vehicle", skills: ["empties"], members: ["pj-1"] },
  { id: "amrs", label: "AMRs", kind: "robot", skills: ["feed"], members: ["amr-1", "amr-2", "amr-3", "amr-4", "amr-5", "amr-6"], ...(IN_ENGINE.includes("amrs") ? { physical: true } : {}) },
  { id: "g1s", label: "Unitree G1s", kind: "robot", skills: ["replenish-light"], members: ["g1-1", "g1-2"], ...(IN_ENGINE.includes("g1s") ? { physical: true } : {}) },
  { id: "replenishers", label: "Replenisher", kind: "person", skills: ["replenish"], members: ["rp-1"], ...(IN_ENGINE.includes("replenishers") ? { physical: true } : {}) },
  { id: "pickers", label: "Pickers", kind: "person", skills: ["pick"], members: ["pk-1", "pk-2", "pk-3", "pk-4"] },
  { id: "packers", label: "Packers", kind: "person", skills: ["pack"], members: ["pa-1", "pa-2", "pa-3", "pa-4"] },
  { id: "loaders", label: "Loaders", kind: "person", skills: ["load"], members: ["ld-1", "ld-2", "ld-3"], ...(IN_ENGINE.includes("loaders") ? { physical: true } : {}) },
];
const stations = [
  { id: "gtp", label: "Goods-to-person pick stations", units: gtp.STATIONS.map((s) => `gtp/${s.id}/station`), in: "gtp-in", out: "takeaway", zone: zoneIn(ZONES.gtp, gtp.PUT) },
  { id: "pack", label: "Pack benches", units: packZone.BENCHES.map((b) => `pack/${b.id}/bench`), in: "pack-in", out: "pack-out", zone: zoneIn(ZONES.pack, packZone.WORKTOPS) },
  ...CARRIERS.map((c, i) => ({ id: `divert-${c.id}`, label: `Sorter divert ${i + 1} (${c.label})`, machines: 1, in: "sort-in", out: `lane-${c.id}` })),
];
// Cycle times (configured): a pick is 6 s a line and 3 s to close the order at the put wall, at the pick rates
// goods-to-person stations are sold for (300 to 600 lines an hour); packing 35 s and 6 s a line; a divert 1.2 s.
const lines = { "ord-ups": ["a"], "ord-fedex": ["b", "c"], "ord-usps": ["a", "b", "c"] } as const;
const routings = CARRIERS.map((c) => ({
  item: c.item, to: `lane-${c.id}`, ops: [
    { id: "pick", station: "gtp", cycle_s: 3 + 6 * lines[c.item as keyof typeof lines].length, needs: "pick", consumes: lines[c.item as keyof typeof lines].map((s) => ({ item: `each-${s}`, qty: 1 })) },
    { id: "pack", station: "pack", cycle_s: 35 + 6 * lines[c.item as keyof typeof lines].length, needs: "pack", consumes: [{ item: "shipper", qty: 1 }], body: { units: pools.parcel!, size: PARCEL_SIZE } },
    { id: "sort", station: `divert-${c.id}`, cycle_s: 1.2 },
  ],
}));
// Travel times (configured): the distance a member goes there and back at its working speed, and its handling.
//   unload   a forklift into the trailer and to the lane, about 25 m at 2 m/s, and 15 s to fork and set a pallet
//   putaway  a reach truck from the lane to the aisle and back, 40 to 70 m at 2.5 m/s, and 40 s to lift and place
//   letdown  a reach truck from the aisle to the bay's back and back, about 30 m, and 50 s to take down and set
//   replen   a G1 or a person: a case from the pallet into a bed, 2 m, about 18 s (a G1 carrying at 0.5 m/s)
//   feed     an AMR from a pick face to a station and back, about 45 m at 1.5 m/s, and 15 s to load and present
//   load     a loader takes six parcels on a cart from a lane into the trailer, about 25 m, and 30 s to stack
// The order of the moves is their priority for a shared member: a reach truck lets a pallet down before it puts one
// away, so the pick faces never starve behind a truck's putaway.
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
const moves = [
  ...INBOUND.map((x) => ({ id: `unload-${x.sku.id}`, item: `pallet-${x.sku.id}`, from: `dock-in-${x.sku.id}`, to: `stage-${x.sku.id}`, lot: 1, reorder_at: 4, by: "unload", travel_s: 28, take: "last" })),
  ...SKUS.flatMap((s, i) => reserveOf(s).map((r) => ({ id: `letdown-${r.id}`, item: `pallet-${s.id}`, from: `res-${r.id}`, to: `replen-${s.id}`, lot: 1, reorder_at: letdownAt(s), by: "letdown",
    travel_s: Math.round(50 + (2 * (dist([-25, r.zone.center[1]!], FORWARD[i]!.replen.center) + Math.abs(r.zone.center[0]! + 25))) / 2.5), unpack: { item: `case-${s.id}`, qty: casesOf(s), container: "pallet-empty" } }))),
  ...SKUS.flatMap((s) => reserveOf(s).map((r) => ({ id: `putaway-${r.id}`, item: `pallet-${s.id}`, from: `stage-${s.id}`, to: `res-${r.id}`, lot: 1, reorder_at: r.capacity, by: "putaway",
    travel_s: Math.round(40 + (2 * (dist([INBOUND[SKUS.indexOf(s)]!.lane.hx / 1000, -25], [-25, r.zone.center[1]!]) + Math.abs(r.zone.center[0]! + 25))) / 2.5) }))),
  ...SKUS.map((s) => ({ id: `load-flow-${s.id}`, item: `case-${s.id}`, from: `replen-${s.id}`, to: `flow-${s.id}`, lot: 1, reorder_at: flowCapacity(s) - 4, by: s.table ? "replenish-light" : "replenish", travel_s: 18, take: "last" })),
  ...SKUS.map((s) => ({ id: `empties-${s.id}`, item: "pallet-empty", from: `replen-${s.id}`, to: "pallet-stack", lot: 1, reorder_at: 199, by: "empties", travel_s: 60 })),
  ...SKUS.map((s, i) => ({ id: `feed-${s.id}`, item: `case-${s.id}`, from: `flow-${s.id}`, to: "gtp-in", lot: 1, reorder_at: 2 * s.units + 2, by: "feed",
    travel_s: Math.round(15 + (2 * dist(FORWARD[i]!.flow.zone.center, [(ZONES.gtp[0]) / 1000, (ZONES.gtp[1] - 1100) / 1000])) / 1.5), unpack: { item: `each-${s.id}`, qty: s.units } })),
  ...CARRIERS.map((c) => ({ id: `load-${c.id}`, item: c.item, from: `lane-${c.id}`, to: `dock-out-${c.id}`, lot: 6, reorder_at: 599, by: "load", travel_s: 55 })),
];
// Trucks: one inbound trailer a SKU in the first half hour, then one an hour; each carrier's trailer leaves every half
// hour with what was loaded.
// The inbound trucks are at their doors as the run starts (first_s 0): their pallets stand in the trailers.
const inbound = INBOUND.map((x) => ({ id: `truck-${x.sku.id}`, item: `pallet-${x.sku.id}`, qty: STOCK.inboundPerTruck, to: `dock-in-${x.sku.id}`, first_s: 0, every_s: 3600 }));
const outbound = CARRIERS.map((c, i) => ({ id: `${c.id}-pickup`, item: c.item, from: `dock-out-${c.id}`, qty: 600, first_s: 1800 + 120 * i, every_s: 1800 }));
// ── what holds the entities up in a run with no 3D document beside it (a Node run): colliders, never drawn ──────────
// The hall's slab and the yard 48 in below it, and under every zone a support at each level its slots stand on (a
// rack's beams, a flow bed, a belt's top, a trailer's floor). The 3D app takes the document's own bodies as well.
const supports = [
  { id: "slab", shape: { type: "box", hx: 60.3, hy: 30.3, hz: 0.1 }, at: [0, 0, -0.1], type: "fixed", friction: 0.6 },
  { id: "yard", shape: { type: "box", hx: 70, hy: 12, hz: 0.1 }, at: [0, -42.3, -1.3192], type: "fixed", friction: 0.7 },
  // Each dock's leveler deck, from the slab's edge into its trailer: what a forklift and a loader drive and walk over.
  ...[...INBOUND.map((x) => x.dock), ...CARRIERS.map((c) => c.dock)].map((d) => ({ id: `leveler-${d.id}-${Math.round(d.hx)}`, shape: { type: "box", hx: 1.0, hy: 0.45, hz: 0.02 }, at: [R(d.hx / 1000), -30.65, -0.02], type: "fixed", friction: 0.7 })),
  // A carton flow bay's beds: each falls 42 mm a metre to its pick face, its wheels as a bed with no friction, a stop at
  // the face, and each lane's two guide rails 40 mm high, set 15 mm off its case's sides (as a flow lane's dividers are
  // set to its case); a case let onto the high end rolls down its lane to the case before it. With no rails, the cases
  // drifted across the frictionless beds out of their lanes (a case 0.14 m off its lane's middle, against the next one);
  // with a rail only between the lanes, a case slid 4 cm across its lane from a hand that came in beside it.
  ...FORWARD.flatMap((f, i) => {
    const z = f.flow.zone, back = z.center[2]! - z.size[2]! / 2, P = flowSlots(SKUS[i]!).pitch, pitch = P[2]!, D = z.size[1]!, fall = D * FLOW_FALL, a = Math.atan(FLOW_FALL);
    const rot = [R(Math.sin(a / 2) * 1e6) / 1e6, 0, 0, R(Math.cos(a / 2) * 1e6) / 1e6], lanes = Math.floor((z.size[0]! + 1e-9) / P[0]!);
    return [0, 1, 2].flatMap((k) => [
      { id: `bed-${f.id}-${k + 1}`, shape: { type: "box", hx: R(z.size[0]! / 2), hy: R(D / 2), hz: 0.01 }, at: [z.center[0]!, z.center[1]!, R(back + k * pitch - fall / 2 - 0.01)], rot, type: "fixed", friction: 0 },
      { id: `stop-${f.id}-${k + 1}`, shape: { type: "box", hx: R(z.size[0]! / 2), hy: 0.01, hz: 0.05 }, at: [z.center[0]!, R(z.center[1]! - D / 2 - 0.01), R(back + k * pitch - fall + 0.04)], type: "fixed", friction: 0.3 },
      ...Array.from({ length: 2 * lanes }, (_, j) => ({ id: `rail-${f.id}-${k + 1}-${j}`, shape: { type: "box", hx: 0.006, hy: R(D / 2), hz: 0.02 }, at: [R(z.center[0]! - z.size[0]! / 2 + P[0]! * (Math.floor(j / 2) + 0.5) + (j % 2 ? 1 : -1) * (SKUS[i]!.caseMm[1] / 2000 + 0.021)), z.center[1]!, R(back + k * pitch - fall / 2 + 0.02)], rot, type: "fixed", friction: 0 })),
    ]);
  }),
  ...locations.flatMap((l: any) => {
    if (!l.zone || l.id.startsWith("flow-")) return [];
    // A rack's every beam level; anything else (a lane, a table, a trailer's floor) only what its lowest layer stands on:
    // each layer stands on the one below. A plate at each layer of a trailer walled its loaders out of it.
    const z = l.zone, bottom = z.center[2] - z.size[2] / 2, pz = l.slots?.pitch?.[2] ?? z.size[2], n = l.id.startsWith("res-") ? Math.max(1, Math.floor((z.size[2] + 1e-9) / pz)) : 1;
    // An outbound trailer's side walls and nose (1.2 m of them), so a loader working at its sides stays on its floor:
    // without them two loaders stepped off its edge into the yard.
    const walls = l.id.startsWith("dock-out-") ? [-1, 1].map((sd) => ({ id: `wall-${l.id}-${sd < 0 ? "l" : "r"}`, shape: { type: "box", hx: 0.03, hy: R(z.size[1] / 2 + 0.05), hz: 0.6 }, at: [R(z.center[0] + sd * (z.size[0] / 2 + 0.08)), z.center[1], R(bottom + 0.6)], type: "fixed", friction: 0.4 }))
      .concat([{ id: `wall-${l.id}-nose`, shape: { type: "box", hx: R(z.size[0] / 2 + 0.11), hy: 0.03, hz: 0.6 }, at: [z.center[0], R(z.center[1] - z.size[1] / 2 - 0.08), R(bottom + 0.6)], type: "fixed", friction: 0.4 }]) : [];
    // A sorter's lane: its parcels are a row along the loader's side (`laneRow`), and its bed the whole lane, with a lip
    // along that side so what is pushed against it stays on the rollers.
    if (l.id.startsWith("lane-")) {
      const bed = LANE_BEDS.get(l.id)!, hx = R(bed.size[0] / 2 + 0.05);
      return [
        { id: `support-${l.id}-0`, shape: { type: "box", hx, hy: R(bed.size[1] / 2 + 0.05), hz: 0.02 }, at: [bed.center[0], bed.center[1], R(bottom - 0.02)], type: "fixed", friction: 0.6 },
        { id: `lip-${l.id}`, shape: { type: "box", hx: 0.01, hy: R(bed.size[1] / 2 + 0.05), hz: 0.03 }, at: [R(bed.center[0] + hx + 0.01), bed.center[1], R(bottom + 0.01)], type: "fixed", friction: 0.3 },
      ];
    }
    return [...Array.from({ length: n }, (_, k) => bottom + k * pz).filter((top) => top > 0.05 || z.center[1] < -30.3).map((top, k) => ({
      id: `support-${l.id}-${k}`, shape: { type: "box", hx: R(z.size[0] / 2 + 0.05), hy: R(z.size[1] / 2 + 0.05), hz: 0.02 }, at: [z.center[0], z.center[1], R(top - 0.02)], type: "fixed", friction: 0.6,
    })), ...walls];
  }),
];
// ── the floor: who moves in the engine and the places they work (floor.tsx) ─────────────────────────────────────
const FL = definitionOf(forkliftModel, {}).fields.machine.vehicle;
// Its forks, in the frame of its front axle on the floor (the point it docks by): a pallet stands on them with its middle
// half a pallet (48 in) and 3 cm past their face (the carriage).
const PALLET_HALF = 1.219 / 2;
const FL_FORKS = definitionOf(forkliftModel, {}).fields.machine.affordances.find((a: { id: string }) => a.id === "forks");
const AMR_V = definitionOf(amrModel, {}).fields.machine.vehicle, AMR_DEF = definitionOf(amrModel, {}).fields;
export const FLOOR = new FloorPlan({
  inEngine: IN_ENGINE,
  g1s: crew.filter((u) => u.device === "unitree-g1-dex3").map((u) => ({ id: u.id, at: [R(u.at[0] / 1000), R(u.at[1] / 1000)], heading: R(((u.turn ?? 0) * Math.PI) / 180) })),
  amrs: crew.filter((u) => u.device === "amr").map((u) => ({ id: u.id, at: [R(u.at[0] / 1000), R(u.at[1] / 1000)] })),
  // The deck: the lift plate's top over the chassis's mass centre.
  amr: { wheels: AMR_V.drive.wheels, radius: AMR_V.drive.radius, track: AMR_V.drive.track, footprint: AMR_V.footprint, chassis: AMR_V.chassis, deck: R((AMR_DEF.dimensions_mm[2] - AMR_DEF.dynamics.base.com_mm[2]) / 1000) },
  handovers: [
    // 1.9 m out from the pick face, so the person who loads it walks between the face and the AMR (at 0.5 m its nose
    // stood 0.1 m from the face; at 1.25 and 1.5 m the walk between them was too narrow for a person to pass the AMR)
    ...FORWARD.map((f, i) => ({ location: `flow-${SKUS[i]!.id}`, at: [f.flow.zone.center[0]!, R(f.flow.zone.center[1]! - f.flow.zone.size[1]! / 2 - 1.9)] as [number, number] })),
    // a station's stop presents: the case stays on the AMR there and the picker picks from it (goods to person)
    ...gtp.STATIONS.map((st) => ({ location: "gtp-in", present: true, at: [R((ZONES.gtp[0] + st.x + gtpCell.AMR_STOP[0]) / 1000), R((ZONES.gtp[1] + gtpCell.AMR_STOP[1]) / 1000)] as [number, number] })),
  ],
  inbound: INBOUND.map((x) => ({ sku: x.sku.id, dockX: R(x.dock.hx / 1000), laneX: R(x.lane.hx / 1000), trailer: trailerPallets(x.dock.hx), trailerPitch: TRAILER_PITCH, lane: lane(x.lane.hx), lanePitch: [1.3, 1.3, 1.5] })),
  outbound: CARRIERS.map((c, i) => ({ carrier: c.id, dockX: R(c.dock.hx / 1000), trailer: trailerParcels(c.dock.hx), trailerPitch: [0.3, 0.38, 0.16], lane: laneRow(i), lanePitch: LANE_PITCH })),
  forward: FORWARD.map((f, i) => ({ sku: SKUS[i]!.id, flow: f.flow.zone, flowPitch: flowSlots(SKUS[i]!).pitch, flowFall: FLOW_FALL, replen: replenZone(i), replenPitch: replenSlots(SKUS[i]!).pitch })),
  forklifts: [{ id: "fl-1", driver: "dr-1", at: [R(PARKS[0]![0] / 1000), R(PARKS[0]![1] / 1000)] }, { id: "fl-2", driver: "dr-2", at: [R(PARKS[1]![0] / 1000), R(PARKS[1]![1] / 1000)] }],
  replenisher: "rp-1",
  faceHandler: "mh-1",
  loaders: ["ld-1", "ld-2", "ld-3"],
  forklift: { wheels: FL.drive.wheels, radius: FL.drive.radius, steer: FL.drive.steer, wheelbase: FL.drive.wheelbase, footprint: FL.footprint, capacity_kg: FL.capacity_kg, lift: FL.lift.joint, carriage: FL.lift.carriage, chassis: FL.chassis, forks: R((FL_FORKS.at_mm[0] - FL_FORKS.size_mm[0] / 2) / 1000 + PALLET_HALF + 0.03) },
});
export const PLANT = {
  id: "fulfilment", kind: "operations", seed: 4, window_s: 1800, record: true,
  items, locations, resources, stations, routings, orders: orders(), inbound, outbound, moves,
};

// ── what the facility places: its building, its zones (each with its own table), the trailers, the crew, the pools ──
const ZONE_FILES = { receiving: [receiving, "receiving-docks"], reserve: [reserve, "reserve-storage"], forward: [forward, "forward-pick"], gtp: [gtp, "gtp-pick"], pack: [packZone, "pack-mezzanine"], shipping: [shipping, "shipping-docks"] } as const;
export const PARTS: readonly Place[] = unique([
  { id: "building", name: "Building", file: "./building.3d.tsx", at: [0, 0, 0] },
  // What the floor has been through (tyre marks, two small spills) and the pack line's supplies on it.
  { id: "floorWear", name: "Floor marks", file: "./parts/floor-wear.3d.tsx", at: [0, 0, 0] },
  { id: "packSupplies", name: "Pack supplies", file: "./parts/pack-supplies.3d.tsx", at: [0, 0, 0] },
  ...(Object.keys(ZONE_FILES) as (keyof typeof ZONES)[]).map((id): Place => { const [z, file] = ZONE_FILES[id]; return { id, name: file, file: `../library/zones/${file}/${file}.3d.tsx`, at: ZONES[id], units: z.UNITS, parts: z.PARTS }; }),
], "fulfilment-center");
export const UNITS: readonly Unit[] = unique([
  ...[...INBOUND.map((x) => x.dock), ...CARRIERS.map((c) => c.dock)].map((d, i): Unit => ({ id: `trailer-${i + 1}`, name: `Trailer ${i + 1}`, device: "trailer-53ft", at: trailerAt(d.hx), turn: dock.TRAILER.turn })),
  // The light SKU's replenishment table, a gravity roller conveyor at a G1's working height (REPLEN_TABLE).
  ...SKUS.filter((s) => s.table).map((s): Unit => { const c = FORWARD[SKUS.indexOf(s)]!.replen.center; return { id: `replen-table-${s.id}`, name: `${s.label} replenishment table`, device: "roller-conveyor", at: [R(c[0]! * 1000), R(c[1]! * 1000), 0], inputs: { length_mm: REPLEN_TABLE.length_mm, height_mm: REPLEN_TABLE.height_mm } }; }),
  ...crew,
  ...poolUnits,
], "fulfilment-center");
/** Every machine of the facility where it stands, by its placement path. */
export const FLAT = flatUnits(UNITS, PARTS);

export default () => (
  <assembly name="Fulfilment centre (Factory D)">
    {placeElements(PARTS)}
    {unitElements(UNITS, "../../")}
    <slot name="dynamics" value={{ bindings: [{ feature: "*", solver: "rigid", fixed: true }] }} />
    {/* Its people balance by their joints' torques alone, on a floor whose contact is stiff enough that a sole sinks
        about a millimetre, not three centimetres (Rapier's 30 Hz under a 75 kg person on 0.8 kg feet). */}
    <slot name="scene" value={{ hz: IN_ENGINE.includes("g1s") ? 500 : 240, iterations: 12, record_hz: 2, gravity: [0, 0, -9.80665], balance: "joints", contact_hz: 120, bodies: supports, robots: [...FLOOR.robots, CLERK_ROBOT], holds: FLOOR.holds, policies: [CLERK, ...FLOOR.policies], systems: [PLANT] }} />
    <slot name="lighting" value={{
      floor: { z: 0, reflect: true },
      bounds: { min: [-60000, -30000, 0], max: [60000, 30000, 13300] },
      daylight: { sunAzimuthDeg: 160, sunElevationDeg: 28, sunLux: 60000, skyLux: 14000 },
      haze: 0.002,
      wear: {
        dust: 0.12,
        grime: 0.26,
        stains: 0.28,
        traffic: [
          [-56000, -20000, 56000, -20000, 4200],
          [-43100, -29400, -43100, -19800, 2200],
          [-39400, -29400, -39400, -19800, 2200],
          [-35600, -29400, -35600, -19800, 2200],
          [-25000, -18000, -25000, 26000, 3200],
          [32000, -18000, 32000, 8000, 2800],
          // the pallet trucks' way from the dock aisle to the pack supplies (./parts/pack-supplies.3d.tsx)
          [19000, -17000, 25500, 1500, 1600],
        ],
      },
    }} />
    <slot name="description" value="Factory D: a fulfilment centre that works. Inbound trucks, receiving, reserve racking, replenishment by two G1s, goods-to-person picking with AMRs, a conveyor and spiral line to a pack mezzanine, a sliding-shoe sorter and three carriers' outbound trailers; orders arrive on a schedule and the operations model routes them." />
  </assembly>
);
