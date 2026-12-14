// The rack-mounted equipment of the data hall, as their front views are built: 19-inch chassis (EIA-310: 482.6 mm over
// the ears, 44.45 mm a rack unit) with their ears and handles, hot-swap drive carriers with their latches, release
// buttons and light pipes, honeycomb grilles, switch ports, patch panels, cable managers and blanking panels. Generic
// equipment of each class, drawn for this scene: no maker's design. ./rack.tsx builds each piece into its cabinet at
// its rack unit (server1u, server2u, storage4u, gpu4u, switch1u, patchPanel1u, cableManager1u, blank1u, pdu1u).
//
// A piece's frame: x = 0 is the front face of the rack's mounting rails (the ears bear on it), −x toward the aisle, y
// across (0 the rack's centre line), z = 0 the bottom of its lowest unit.
import { Parts, rect, BEZEL, SGCC, GREY_ABS, BLACK_ABS, GRILLE, INSIDE, ALU_BLAST, CHROME, POWDER, LED_GREEN, LED_BLUE, LED_OFF } from "./dc-kit.tsx";
import type { Body, Corner, V3 } from "./dc-kit.tsx";

export const U = 44.45;
/** A plane square to x at `x0`: its sketch's u is y, its v is z; extrudes toward +x (into the rack). */
const YZ = (x0: number, y = 0, z = 0) => ({ o: [x0, y, z] as V3, n: [1, 0, 0] as V3, x: [0, 1, 0] as V3 });
/** A plane square to y at `y0`: its sketch's u is z, its v is x; extrudes toward +y. */
const ZX = (y0: number) => ({ o: [0, y0, 0] as V3, n: [0, 1, 0] as V3, x: [0, 0, 1] as V3 });
/** A plane square to z at `z0`: u is x, v is y; extrudes up. */
const XY = (z0: number) => ({ o: [0, 0, z0] as V3, n: [0, 0, 1] as V3, x: [1, 0, 0] as V3 });

/** The chassis behind the face and its two ears: a box of formed steel, its ears 2.5 mm plates. */
function chassis(p: Parts, units: number, depth: number, earLook: Body = SGCC) {
  const h = units * U - 0.8;
  // Its box starts behind the face's openings: through them a person sees the dark cage, not its sheet.
  p.prism("chassis", "Chassis (pre-galvanised steel)", YZ(60), rect(-217.5, 0.4, 217.5, h, 1.2), depth - 60, SGCC);
  for (const s of [1, -1]) p.prism(`ear${s > 0 ? "L" : "R"}`, "Rack ear", YZ(-2.5), s > 0 ? rect(217.5, 0.4, 241.3, h, 1.5) : rect(-241.3, 0.4, -217.5, h, 1.5), 2.5, earLook, { holes: [{ c: [s * 233.5, units === 1 ? h / 2 : 30], r: 3.6 }] });
}

/** A captive thumbscrew in each ear: a knurled head (a revolve), at the ear's hole. */
function thumbscrews(p: Parts, z: number) {
  for (const s of [1, -1]) {
    p.rod(`screw${s > 0 ? "L" : "R"}`, "Captive thumbscrew head", [-2.5, s * 233.5, z], [-8.5, s * 233.5, z], 5.2, CHROME);
    p.rod(`screwCap${s > 0 ? "L" : "R"}`, "Thumbscrew cap", [-8.5, s * 233.5, z], [-9.8, s * 233.5, z], 3.6, CHROME);
  }
}

/** A rack handle on each ear: a bent bar seen from the side, its loop standing 30 mm proud of the face. */
function handles(p: Parts, h: number, look: Body = ALU_BLAST) {
  const z0 = 12, z1 = h - 12;
  const loop: Corner[] = [[z0, -2.5], [z0, -32, 5], [z1, -32, 5], [z1, -2.5], [z1 - 7, -2.5], [z1 - 7, -25, 2], [z0 + 7, -25, 2], [z0 + 7, -2.5]];
  p.prism("handleL", "Rack handle", ZX(233), loop, 7, look);
  p.prism("handleR", "Rack handle", ZX(-240), loop, 7, look);
}

/** A face plate across the front, with openings (holes) where carriers and grilles sit; `t` thick, its front at −t. */
function face(p: Parts, id: string, h: number, openings: Corner[][], t = 4, look: Body = BEZEL, y0 = -217.5, y1 = 217.5) {
  p.prism(id, "Front bezel", YZ(-t), rect(y0, 0.4, y1, h, 1.5), t, look, { holes: openings });
}

/** A honeycomb grille over [y0, y1] × [z0, z1], its dark inside 12 mm behind. */
function grille(p: Parts, id: string, y0: number, y1: number, z0: number, z1: number, x = -3) {
  p.prism(`${id}G`, "Honeycomb air grille", YZ(x), rect(y0, z0, y1, z1), 1.2, GRILLE);
  p.prism(`${id}I`, "Chassis interior", YZ(x + 12), rect(y0, z0, y1, z1), 2, INSIDE);
}

/**
 * Hot-swap drive carriers in a grid: each a black carrier front with its grille window, a latch lever standing proud
 * on it, the lever's release button, and its two light pipes (activity, fault). One carrier is drawn; the others are its
 * pattern, joined to its bodies. `vertical`: a 2.5-inch carrier stood on its edge (lever along z); else a 3.5-inch laid
 * flat (lever along y).
 */
function carriers(p: Parts, id: string, o: [number, number], pitch: [number, number], count: [number, number], vertical: boolean, w: number, hgt: number) {
  const [y0, z0] = o;
  p.solo(...["F", "W", "L", "B", "A", "E"].map((k) => `${id}${k}`));
  const cy = y0 + w / 2, cz = z0 + hgt / 2;
  p.prism(`${id}F`, "Drive carrier", YZ(-9.5), rect(y0 + 0.4, z0 + 0.4, y0 + w - 0.4, z0 + hgt - 0.4, 1), 9.5, BEZEL,
    { holes: [vertical ? rect(y0 + 3, z0 + hgt - 22, y0 + w - 3, z0 + hgt - 5, 0.8) : rect(y0 + 6, z0 + 4, y0 + 30, z0 + hgt - 4, 0.8)] });
  if (vertical) {
    p.prism(`${id}W`, "Carrier vent", YZ(-8), rect(y0 + 3, z0 + hgt - 22, y0 + w - 3, z0 + hgt - 5), 1, GRILLE);
    p.prism(`${id}L`, "Carrier latch lever", YZ(-12.5), [[cy - 4.2, z0 + 6, 1.6], [cy + 4.2, z0 + 6, 1.6], [cy + 4.2, z0 + hgt - 26, 1.6], [cy, z0 + hgt - 24], [cy - 4.2, z0 + hgt - 26, 1.6]], 3.2, BLACK_ABS);
    p.prism(`${id}B`, "Carrier release button", YZ(-12), rect(cy - 3, z0 + 1.6, cy + 3, z0 + 5.2, 1), 2.5, GREY_ABS);
    p.prism(`${id}A`, "Activity light pipe", YZ(-10.2), rect(y0 + 2.2, z0 + hgt - 3.8, y0 + 4.6, z0 + hgt - 2.2, 0.4), 1, LED_GREEN);
    p.prism(`${id}E`, "Fault light pipe", YZ(-10.2), rect(y0 + w - 4.6, z0 + hgt - 3.8, y0 + w - 2.2, z0 + hgt - 2.2, 0.4), 1, LED_OFF);
  } else {
    p.prism(`${id}W`, "Carrier vent", YZ(-8), rect(y0 + 6, z0 + 4, y0 + 30, z0 + hgt - 4), 1, GRILLE);
    p.prism(`${id}L`, "Carrier latch lever", YZ(-12.5), [[y0 + 34, cz - 5, 2], [y0 + w - 14, cz - 5, 2], [y0 + w - 10, cz, 0], [y0 + w - 14, cz + 5, 2], [y0 + 34, cz + 5, 2]], 3.2, BLACK_ABS);
    p.prism(`${id}B`, "Carrier release button", YZ(-12), rect(y0 + w - 9, cz - 4, y0 + w - 3, cz + 4, 1.2), 2.5, GREY_ABS);
    p.prism(`${id}A`, "Activity light pipe", YZ(-10.2), rect(y0 + 31, z0 + 2.2, y0 + 33, z0 + 4.4, 0.4), 1, LED_GREEN);
    p.prism(`${id}E`, "Fault light pipe", YZ(-10.2), rect(y0 + 31, z0 + hgt - 4.4, y0 + 33, z0 + hgt - 2.2, 0.4), 1, LED_OFF);
  }
  const more = count[1] > 1 ? { dir: [0, 0, 1] as V3, spacing: pitch[1], count: count[1] } : undefined;
  for (const k of ["F", "W", "L", "B", "A", "E"]) if (count[0] > 1 || more) p.pattern(`${id}${k}P`, "Carriers", `${id}${k}`, [0, -1, 0], pitch[0], count[0], more);
}

/** A front control panel: a power button (a lit ring round it), a unit-identify button and three small LEDs. */
function controls(p: Parts, y: number, z: number, vertical: boolean) {
  p.rod("power", "Power button", [-4, y, z], [-7, y, z], 4.2, GREY_ABS);
  p.rod("powerRing", "Power button lit ring", [-4, y, z], [-5.2, y, z], 5.4, LED_GREEN, 4.4);
  const step: V3 = vertical ? [0, 0, -9] : [0, -9, 0];
  const at = (k: number): [number, number] => [y + step[1] * (k + 1.6), z + step[2] * (k + 1.6)];
  p.rod("uid", "Unit identify button", [-4, ...at(0)] as V3, [-6, ...at(0)] as V3, 2.6, LED_BLUE);
  for (const [k, look] of ([[1, LED_GREEN], [2, LED_GREEN], [3, LED_OFF]] as const)) {
    const [yy, zz] = at(k);
    p.prism(`ind${k}`, "Status light pipe", YZ(-5), rect(yy - 1, zz - 1, yy + 1, zz + 1, 0.4), 1, look);
  }
}

// ── the pieces ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** A 1U server: three 3.5-inch hot-swap carriers in a row, a grille, its control panel beside the grille. */
export function server1u(p: Parts) {
  const h = U - 0.8;
  chassis(p, 1, 740);
  thumbscrews(p, h / 2);
  face(p, "face", h, [rect(-100, 4, 214, 40), rect(-214, 4, -160, 40)]);
  p.prism("bayBack", "Drive cage", YZ(2), rect(-100, 4, 214, 40), 2, INSIDE);
  carriers(p, "bay", [110, 6.5], [103.4, 0], [3, 1], false, 102.6, 31);
  grille(p, "vent", -214, -160, 4, 40);
  controls(p, -112, h / 2, false);
}

/** A 2U server: 24 2.5-inch carriers on their edges, rack handles, its control panel on the left ear. */
export function server2u(p: Parts) {
  const h = 2 * U - 0.8;
  chassis(p, 2, 760);
  thumbscrews(p, 30);
  face(p, "face", h, [rect(-214, 5, 214, 83)]);
  p.prism("bayBack", "Drive cage", YZ(2), rect(-214, 5, 214, 83), 2, INSIDE);
  carriers(p, "bay", [196.3, 6.2], [17.82, 0], [24, 1], true, 17.6, 76);
  handles(p, h);
  controls(p, 225.5, h - 14, true);
}

/** A 4U storage enclosure: 24 3.5-inch carriers, four across and six high, rack handles. */
export function storage4u(p: Parts) {
  const h = 4 * U - 0.8;
  chassis(p, 4, 820);
  thumbscrews(p, 30);
  face(p, "face", h, [rect(-212, 4, 212, 174)]);
  p.prism("bayBack", "Drive cage", YZ(2), rect(-212, 4, 212, 174), 2, INSIDE);
  carriers(p, "bay", [107, 5], [105.6, 28.1], [4, 6], false, 105, 27.6);
  handles(p, h);
  controls(p, 225.5, h - 14, true);
}

/** A 4U accelerator server: a field of honeycomb grille over its fans, eight E1.S bays across its foot, rack handles. */
export function gpu4u(p: Parts) {
  const h = 4 * U - 0.8;
  chassis(p, 4, 900);
  thumbscrews(p, 30);
  face(p, "face", h, [rect(-212, 40, 212, 172, 2), rect(-120, 4, 120, 36)]);
  p.prism("vent", "Honeycomb air grille", YZ(-3.4), rect(-212, 40, 212, 172), 1.2, GRILLE);
  // Its fans behind the grille: each a hub and a guard ring, in the dark.
  for (const [k, y] of [-160, -53, 53, 160].entries()) {
    p.rod(`fanHub${k}`, "Fan hub", [30, y, 106], [19, y, 106], 19, BLACK_ABS);
    p.rod(`fanRing${k}`, "Fan guard ring", [16, y, 106], [13, y, 106], 48, BLACK_ABS, 44);
  }
  p.prism("fanWall", "Fan wall", YZ(36), rect(-212, 40, 212, 172), 2, INSIDE);
  p.prism("bayBack", "Drive cage", YZ(2), rect(-120, 4, 120, 36), 2, INSIDE);
  carriers(p, "bay", [91, 5], [26, 0], [8, 1], true, 25.4, 30);
  handles(p, h);
  controls(p, 225.5, h - 14, true);
}

/** A 1U top-of-rack switch: 40 SFP cages in two rows, 12 QSFP cages, a port LED over each column. */
export function switch1u(p: Parts) {
  const h = U - 0.8;
  chassis(p, 1, 480);
  thumbscrews(p, h / 2);
  const holes: Corner[][] = [];
  for (let c = 0; c < 20; c++) for (const z of [6, 25]) holes.push(rect(-205 + c * 14.4, z, -205 + c * 14.4 + 12.6, z + 9.6, 0.4));
  for (let c = 0; c < 6; c++) for (const z of [5.5, 24.5]) holes.push(rect(92 + c * 20.2, z, 92 + c * 20.2 + 18.4, z + 11, 0.5));
  p.prism("face", "Switch front panel", YZ(-3), rect(-217.5, 0.4, 217.5, h, 1.5), 3, POWDER, { holes });
  p.prism("cages", "Port cages", YZ(6), rect(-217, 1, 217, h - 1), 2, INSIDE);
  p.solo("portLed");
  p.prism("portLed", "Port LED", YZ(-3.6), rect(-200, 18.4, -197.6, 20.4, 0.4), 0.8, LED_GREEN);
  p.pattern("portLedP", "Port LEDs", "portLed", [0, 1, 0], 14.4, 20);
  p.prism("sysLed", "System LED", YZ(-3.6), rect(-214, 3, -211, 5, 0.4), 0.8, LED_GREEN);
}

/** A 1U patch panel: 24 keystone jacks in a row, its white labelling strip, the rear lacing bar. */
export function patchPanel1u(p: Parts) {
  const h = U - 0.8;
  const holes: Corner[][] = [];
  for (let c = 0; c < 24; c++) holes.push(rect(-198 + c * 16.9, 8, -198 + c * 16.9 + 14.6, 26, 0.6));
  p.prism("face", "Patch panel", YZ(-2), rect(-241.3, 0.4, 241.3, h, 1.5), 2, POWDER, { holes: [...holes, { c: [233.5, h / 2], r: 3.4 }, { c: [-233.5, h / 2], r: 3.4 }] });
  p.prism("jacks", "Keystone jacks", YZ(-1), rect(-200, 6, 208, 28), 22, BLACK_ABS, { holes: Array.from({ length: 24 }, (_, c) => rect(-198 + c * 16.9 + 3, 11, -198 + c * 16.9 + 11.6, 21, 0.4)) });
  p.prism("jackBack", "Jack contacts", YZ(12), rect(-200, 6, 208, 28), 2, INSIDE);
  p.prism("labels", "Port label strip", YZ(-2.6), rect(-198, 30, 206, 38, 0.5), 0.6, { material: { preset: "custom", color: "#ecebe4", metalness: 0, roughness: 0.6 } });
  p.prism("lacing", "Rear lacing bar", XY(10), rect(60, -215, 72, 215, 2), 3, POWDER);
}

/** A 1U horizontal cable manager: a back plate and twelve plastic fingers standing out of it, their rounded tips. */
export function cableManager1u(p: Parts) {
  const h = U - 0.8;
  p.prism("back", "Cable manager back plate", YZ(-2), rect(-241.3, 0.4, 241.3, h, 1.5), 2, POWDER, { holes: [{ c: [233.5, h / 2], r: 3.4 }, { c: [-233.5, h / 2], r: 3.4 }] });
  p.solo("finger", "tip");
  p.prism("finger", "Cable manager finger", ZX(-206), [[2, -2], [2, -66, 4], [h - 2, -66, 4], [h - 2, -2]], 7, BLACK_ABS);
  p.pattern("fingerP", "Cable manager fingers", "finger", [0, 1, 0], 37.4, 12);
  p.prism("tip", "Finger tip", ZX(-208), [[h / 2 - 7, -60, 3], [h / 2 + 7, -60, 3], [h / 2 + 7, -70, 3], [h / 2 - 7, -70, 3]], 11, BLACK_ABS);
  p.pattern("tipP", "Finger tips", "tip", [0, 1, 0], 37.4, 12);
}

/** A 1U tool-less blanking panel: black polystyrene, two stiffening ribs, its snap clips at the ends. */
export function blank1u(p: Parts) {
  const h = U - 0.8;
  p.prism("face", "Blanking panel", YZ(-2.4), rect(-241.3, 0.4, 241.3, h, 1.5), 2.4, BLACK_ABS);
  for (const [k, z] of [13, h - 13].entries()) p.prism(`rib${k}`, "Panel rib", YZ(-3.4), rect(-205, z - 1.2, 205, z + 1.2, 1.1), 1, BLACK_ABS);
  for (const s of [1, -1]) p.prism(`clip${s > 0 ? "L" : "R"}`, "Snap clip", YZ(-4), rect(s * 222 - 5, 8, s * 222 + 5, h - 8, 2), 1.6, BLACK_ABS);
}

/** A 1U horizontal power distribution unit: eight C13 outlets, its breaker and a lit current display. */
export function pdu1u(p: Parts) {
  const h = U - 0.8;
  chassis(p, 1, 200, POWDER);
  const holes: Corner[][] = [];
  for (let c = 0; c < 8; c++) holes.push([[-150 + c * 30, 11], [-150 + c * 30 + 22, 11], [-150 + c * 30 + 22, 27, 2.5], [-150 + c * 30 + 19, 31], [-150 + c * 30 + 3, 31], [-150 + c * 30, 27, 2.5]]);
  p.prism("face", "PDU front", YZ(-3), rect(-217.5, 0.4, 217.5, h, 1.5), 3, POWDER, { holes: [...holes, rect(120, 12, 164, 30, 1)] });
  p.prism("outlets", "Outlet sockets", YZ(-1), rect(-152, 9, 92, 33), 14, BLACK_ABS);
  p.prism("display", "Current display", YZ(-1.5), rect(120, 12, 164, 30, 1), 1, { material: { preset: "custom", color: "#1a0806", metalness: 0, roughness: 0.2, emissive: "#ff3d1a", emissiveIntensity: 1.2 } });
  p.prism("breaker", "Breaker rocker", YZ(-8), rect(180, 12, 196, 31, 2), 6, BLACK_ABS);
}
