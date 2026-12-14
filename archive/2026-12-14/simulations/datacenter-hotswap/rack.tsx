// A 42U server cabinet, 600 mm wide, 1200 mm deep, 2000 mm tall, as data halls stand them in rows: a welded frame of
// formed posts, split side panels with recessed handles, a top cover with brush-sealed cable entries, a base on
// levelling feet and castors, two pairs of EIA-310 rails (square holes), a perforated front door on three hinges with
// a swing handle and lock, perforated split rear doors, two vertical power distribution units at the back, and the
// equipment it holds (./equipment.tsx's 1U to 4U pieces, built in at their rack units). Generic, drawn for this scene: no maker's
// design. Its files: rack-compute, rack-storage, rack-network, rack-service (the one being serviced: front door open).
//
// Its frame: x = 0 is the front face of the closed front door, +x into the cabinet; y across (0 its centre line); z up
// from the floor. A row facing −x places it as it is; a row facing +x turns it half a turn about z.
import { Parts, rect, POWDER, PERFORATED, RAIL, CHROME, ZINC, BLACK_ABS, RUBBER, INSIDE, cable, CORD_BLUE, CORD_AQUA, CORD_YELLOW, CORD_GREY, LED_GREEN } from "./dc-kit.tsx";
import type { Body, Corner, V3 } from "./dc-kit.tsx";
import { U, server1u, server2u, storage4u, gpu4u, switch1u, patchPanel1u, cableManager1u, blank1u, pdu1u } from "./equipment.tsx";

export const RACK = { width: 600, depth: 1200, height: 2000, rails: 110, firstU: 2 * U };
const W2 = RACK.width / 2;

const XY = (z0: number) => ({ o: [0, 0, z0] as V3, n: [0, 0, 1] as V3, x: [1, 0, 0] as V3 });
const YZ = (x0: number) => ({ o: [x0, 0, 0] as V3, n: [1, 0, 0] as V3, x: [0, 1, 0] as V3 });
const ZX = (y0: number) => ({ o: [0, y0, 0] as V3, n: [0, 1, 0] as V3, x: [0, 0, 1] as V3 });

/** A turn of `deg` about the vertical line through (hx, hy), applied to a frame, a point or a direction. */
function swing(hx: number, hy: number, deg: number) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const dir = (v: V3): V3 => [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]];
  const pt = (v: V3): V3 => { const [x, y] = [v[0] - hx, v[1] - hy]; return [hx + c * x - s * y, hy + s * x + c * y, v[2]]; };
  return { pt, dir, frame: (f: { o: V3; n: V3; x: V3 }) => ({ o: pt(f.o), n: dir(f.n), x: dir(f.x) }) };
}

/**
 * The front door: a formed frame round a perforated sheet, three hinge knuckles on its +y edge, a swing handle in a
 * housing and a lock cylinder on its −y edge. `open`: degrees it stands open (0 shut), swung toward the aisle.
 */
function frontDoor(p: Parts, open: number) {
  const t = swing(11, W2, -open);
  p.prism("doorFrame", "Front door frame", t.frame(YZ(0)), rect(-W2 + 2, 62, W2 - 2, 1994, 5), 22, POWDER, { holes: [rect(-W2 + 36, 104, W2 - 36, 1952, 4)] });
  p.prism("doorMesh", "Perforated door sheet", t.frame(YZ(5)), rect(-W2 + 34, 102, W2 - 34, 1954), 1.5, PERFORATED);
  p.prism("doorStiffener", "Door stiffener", t.frame(YZ(8)), rect(-W2 + 34, 1010, W2 - 34, 1050, 3), 14, POWDER);
  p.prism("handleHousing", "Swing handle housing", t.frame(YZ(-5)), rect(-W2 + 9, 980, -W2 + 31, 1210, 8), 5, BLACK_ABS);
  p.prism("handle", "Swing handle", t.frame(YZ(-13)), [[-W2 + 13, 1000, 5], [-W2 + 27, 1000, 5], [-W2 + 27, 1150, 3], [-W2 + 20, 1162, 0], [-W2 + 13, 1150, 3]], 8, ZINC);
  p.rod("lock", "Lock cylinder", t.pt([0, -W2 + 20, 1185]), t.pt([-3.4, -W2 + 20, 1185]), 7, CHROME);
  for (const [k, z] of [260, 1000, 1740].entries()) p.rod(`hinge${k}`, "Door hinge knuckle", t.pt([11, W2 - 3, z]), t.pt([11, W2 - 3, z + 80]), 8, ZINC);
}

/** The rear doors: two perforated leaves meeting at the centre, each with its own handle. */
function rearDoors(p: Parts) {
  for (const [k, [y0, y1]] of ([[-W2 + 2, -1.5], [1.5, W2 - 2]] as const).entries()) {
    p.prism(`rearFrame${k}`, "Rear door frame", YZ(RACK.depth - 22), rect(y0, 62, y1, 1994, 4), 22, POWDER, { holes: [rect(y0 + 30, 104, y1 - 30, 1952, 3)] });
    p.prism(`rearMesh${k}`, "Perforated rear door sheet", YZ(RACK.depth - 8), rect(y0 + 28, 102, y1 - 28, 1954), 1.5, PERFORATED);
    const hy = k === 0 ? -16 : 16;
    p.prism(`rearHandle${k}`, "Rear door handle", YZ(RACK.depth), rect(hy - 6, 980, hy + 6, 1120, 4), 10, ZINC);
  }
}

/** The frame, panels, top, base, rails and power distribution: everything of a cabinet but its doors and equipment. */
function carcass(p: Parts) {
  // Four posts of formed steel (a closed box section), the frame's top and base rings.
  for (const [k, [x0, y0]] of ([[30, W2 - 44], [30, -W2 + 4], [RACK.depth - 82, W2 - 44], [RACK.depth - 82, -W2 + 4]] as const).entries())
    p.prism(`post${k}`, "Frame post", XY(40), rect(x0, y0, x0 + 52, y0 + 40, 3), 1945, POWDER, { holes: [rect(x0 + 3, y0 + 3, x0 + 49, y0 + 37, 1)] });
  p.prism("top", "Top cover", XY(1985), rect(0, -W2, RACK.depth, W2, 4), 15, POWDER, {
    holes: [rect(160, -230, 520, -130, 30), rect(160, 130, 520, 230, 30), rect(680, -230, 1040, -130, 30), rect(680, 130, 1040, 230, 30)],
  });
  for (const [k, [x0, y0]] of ([[160, -230], [160, 130], [680, -230], [680, 130]] as const).entries())
    p.prism(`brush${k}`, "Cable entry brush seal", XY(1990), rect(x0 + 2, y0 + 2, x0 + 358, y0 + 98, 28), 6, { material: { preset: "rubber", color: "#141415", roughness: 0.95, texture: { kind: "brushed", scale: 0.3, depth: 0.02, direction: [0, 1, 0] } } });
  p.prism("base", "Base frame", XY(40), rect(10, -W2 + 4, RACK.depth - 10, W2 - 4, 3), 60, POWDER, { holes: [rect(80, -W2 + 60, RACK.depth - 80, W2 - 60, 2)] });
  // Levelling feet at the corners and castors set in from them.
  for (const [k, [x, y]] of ([[60, W2 - 40], [60, -W2 + 40], [RACK.depth - 60, W2 - 40], [RACK.depth - 60, -W2 + 40]] as const).entries())
  {
    p.rod(`foot${k}`, "Levelling foot pad", [x, y, 0], [x, y, 8], 24, RUBBER);
    p.rod(`footStem${k}`, "Levelling foot stem", [x, y, 8], [x, y, 42], 8, ZINC);
  }
  for (const [k, [x, y]] of ([[190, W2 - 70], [190, -W2 + 70], [RACK.depth - 190, W2 - 70], [RACK.depth - 190, -W2 + 70]] as const).entries()) {
    p.rod(`wheel${k}`, "Castor wheel", [x, y - 12, 20], [x, y + 12, 20], 17, RUBBER);
    p.prism(`fork${k}`, "Castor fork", XY(14), rect(x - 22, y - 17, x + 26, y + 17, 6), 26, ZINC, { holes: [rect(x - 19, y - 13, x + 22, y + 13, 2)] });
  }
  // Split side panels: two leaves a side, each a formed tray, a recessed handle and a lock in each.
  for (const s of [1, -1]) for (const [k, [x0, x1]] of ([[22, 598], [602, RACK.depth - 22]] as const).entries()) {
    const tag = `${s > 0 ? "L" : "R"}${k}`;
    p.prism(`side${tag}`, "Side panel", ZX(s > 0 ? W2 - 16 : -W2), rect(100, x0, 1980, x1, 6), 16, POWDER);
    const hx = (x0 + x1) / 2;
    p.prism(`sideHandle${tag}`, "Side panel recessed handle", ZX(s > 0 ? W2 : -W2 - 3), rect(1020, hx - 14, 1180, hx + 14, 10), 3, BLACK_ABS);
    p.rod(`sideLock${tag}`, "Side panel lock", [hx, s * W2, 1215], [hx, s * (W2 + 2.8), 1215], 6, CHROME);
  }
  // EIA-310 mounting rails, front and rear: angle section, square holes (the alpha map), 42U from the second unit.
  const z0 = RACK.firstU - 10, z1 = RACK.firstU + 42 * U + 10;
  for (const s of [1, -1]) for (const [k, xf] of [RACK.rails, RACK.rails + 760].entries()) {
    const a: Corner[] = [[xf, 225], [xf + 2.5, 225], [xf + 2.5, 249.5], [xf + 62, 249.5], [xf + 62, 252], [xf, 252]];
    p.prism(`rail${s > 0 ? "L" : "R"}${k}`, "Mounting rail", XY(z0), s > 0 ? a : a.map(([x, y]) => [x, -y] as Corner).reverse(), z1 - z0, RAIL);
  }
  // Two zero-U power distribution units at the back, their outlets' strip and a lit meter.
  for (const s of [1, -1]) {
    p.prism(`pdu${s > 0 ? "L" : "R"}`, "Vertical PDU", XY(240), rect(RACK.depth - 150, s * 262 - 28, RACK.depth - 98, s * 262 + 28, 4), 1600, { material: { preset: "custom", color: "#1d1e20", metalness: 0.1, roughness: 0.55 } });
    p.prism(`pduMeter${s > 0 ? "L" : "R"}`, "PDU meter", YZ(RACK.depth - 152), rect(s * 262 - 12, 1760, s * 262 + 12, 1776, 1), 2, { material: { preset: "custom", color: "#1a0806", roughness: 0.2, emissive: "#ff3d1a", emissiveIntensity: 1 } });
  }
  // Rear blanking of the cabinet's dark interior behind the equipment (what a person sees through a gap).
  p.prism("back", "Cabinet interior shadow", YZ(RACK.depth - 40), rect(-W2 + 20, 100, W2 - 20, 1980), 2, INSIDE);
}

/** The pieces of equipment, by name (./equipment.tsx). */
const PIECES: Record<string, (p: Parts) => void> = {
  "server-1u": server1u, "server-2u": server2u, "storage-4u": storage4u, "gpu-4u": gpu4u, "switch-1u": switch1u,
  "patch-panel-1u": patchPanel1u, "cable-manager-1u": cableManager1u, "blank-1u": blank1u, "pdu-1u": pdu1u,
};

/** Patch cords from a patch panel at unit `pu` down to the switch at unit `su`, through the manager between them. */
function patchCords(p: Parts, id: string, pu: number, su: number, n: number) {
  const looks: Body[] = [CORD_BLUE, CORD_BLUE, CORD_AQUA, CORD_BLUE, CORD_YELLOW, CORD_GREY];
  const zp = RACK.firstU + (pu - 1) * U + 17, zs = RACK.firstU + (su - 1) * U + 11;
  for (let c = 0; c < n; c++) {
    const yp = -198 + c * 16.9 + 7.3, ys = -205 + c * 14.4 + 6.3;
    const x = RACK.rails - 4;
    // The cord dressed in front of the manager (one body: its runs join), the plug's moulded boot on each end.
    const look = looks[c % looks.length]!, sag = 14 + (c % 5) * 3, cid = `${id}c${c}`;
    p.solo(`${cid}s1`);
    cable(p, cid, "Patch cord", [[x - 30, yp, zp], [x - 62 - sag, yp, zp - 6], [x - 70 - sag, (yp + ys) / 2, (zp + zs) / 2], [x - 62 - sag, ys, zs + 6], [x - 30, ys, zs]], 2.4, 0, look);
    p.prism(`${id}bp${c}`, "Patch cord boot", YZ(x - 30), rect(yp - 4.5, zp - 4, yp + 4.5, zp + 4, 1.5), 30, null, { op: "add", into: [`${cid}s1`] });
    p.prism(`${id}bs${c}`, "Patch cord boot", YZ(x - 30), rect(ys - 4, zs - 3.5, ys + 4, zs + 3.5, 1.5), 30, null, { op: "add", into: [`${cid}s1`] });
  }
}

export type Layout = [number, string][];
/** The equipment of each kind of cabinet, by rack unit. */
export const LAYOUTS: Record<string, Layout> = {
  compute: [[1, "blank-1u"], [2, "blank-1u"], [3, "server-2u"], [5, "server-2u"], [7, "server-2u"], [9, "server-2u"], [11, "gpu-4u"], [15, "gpu-4u"], [19, "server-1u"], [20, "server-1u"], [21, "server-1u"], [22, "gpu-4u"], [26, "gpu-4u"], [30, "server-2u"], [32, "server-2u"], [34, "server-2u"], [36, "server-2u"], [38, "blank-1u"], [39, "cable-manager-1u"], [40, "switch-1u"], [41, "cable-manager-1u"], [42, "patch-panel-1u"]],
  storage: [[1, "blank-1u"], [2, "blank-1u"], [3, "storage-4u"], [7, "storage-4u"], [11, "storage-4u"], [15, "storage-4u"], [19, "blank-1u"], [20, "blank-1u"], [21, "server-2u"], [23, "server-2u"], [25, "storage-4u"], [29, "storage-4u"], [33, "storage-4u"], [37, "blank-1u"], [38, "blank-1u"], [39, "cable-manager-1u"], [40, "switch-1u"], [41, "cable-manager-1u"], [42, "patch-panel-1u"]],
  // The one being serviced: unit 19 is empty, its slide-out shelf drawn by the simulation (it is a body of the scene).
  service: [[1, "blank-1u"], [2, "blank-1u"], [3, "server-2u"], [5, "server-2u"], [7, "server-2u"], [9, "server-2u"], [11, "gpu-4u"], [15, "gpu-4u"], [20, "blank-1u"], [21, "server-1u"], [22, "gpu-4u"], [26, "gpu-4u"], [30, "server-2u"], [32, "server-2u"], [34, "server-2u"], [36, "server-2u"], [38, "blank-1u"], [39, "cable-manager-1u"], [40, "switch-1u"], [41, "cable-manager-1u"], [42, "patch-panel-1u"]],
  network: [[1, "blank-1u"], [2, "blank-1u"], [3, "blank-1u"], [4, "pdu-1u"], [5, "blank-1u"], [6, "blank-1u"], [7, "blank-1u"],
    ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((g): Layout => [[8 + 4 * g, "patch-panel-1u"], [9 + 4 * g, "cable-manager-1u"], [10 + 4 * g, "switch-1u"], [11 + 4 * g, "blank-1u"]]).filter(([u]) => u <= 42)],
};

/** A cabinet of `kind`, its front door `open` degrees. */
export function rack(kind: keyof typeof LAYOUTS, open = 0) {
  const p = new Parts();
  carcass(p);
  frontDoor(p, open);
  rearDoors(p);
  const layout = LAYOUTS[kind]!;
  // Each piece built into the cabinet at its unit: the cabinet's pieces of one look are a few bodies (./dc-kit.tsx Merged).
  for (const [u, file] of layout) p.at(`u${u}_`, [RACK.rails, 0, Math.round((RACK.firstU + (u - 1) * U) * 1000) / 1000], () => PIECES[file]!(p));
  if (kind === "network") for (const [u, f] of layout) if (f === "patch-panel-1u" && u + 2 <= 42) patchCords(p, `cords${u}`, u, u + 2, 14);
  // The top of the rack: an ID and alarm beacon by the front, as monitored cabinets have.
  p.prism("beacon", "Cabinet status beacon", YZ(-2), rect(-W2 + 50, 1996, -W2 + 56, 1999, 0.8), 2, LED_GREEN);
  return p;
}
