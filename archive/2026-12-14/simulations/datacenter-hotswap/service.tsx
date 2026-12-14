// The things the humanoid handles in the hot-swap, and the furniture of the job: the hot-swap modules (an EDSFF E3.S
// 2T-class NVMe module in its carrier: a finned aluminium case, a latch with an orange touch point, a light pipe, the
// edge connector), the top-loading slots they stand in on the slide-out rack shelf, the shelf, and the two ESD
// service carts. Each is drawn
// round the scene body it is (datacenter-hotswap.3d.tsx: a placed file whose id is the body's is drawn where the body
// is), so its frame's origin is the body's centre. Generic, drawn for this scene.
import { Parts, rect, ALU_BLAST, BLACK_ABS, GREY_ABS, STAINLESS, CHROME, ZINC, RUBBER, POWDER, SGCC, INSIDE, cable, disc, LED_AMBER, LED_GREEN, LED_OFF } from "./dc-kit.tsx";
import type { Body, Corner, V3 } from "./dc-kit.tsx";
import { M } from "../../factories/kit/materials.tsx";

const XY = (z0: number) => ({ o: [0, 0, z0] as V3, n: [0, 0, 1] as V3, x: [1, 0, 0] as V3 });
const YZ = (x0: number) => ({ o: [x0, 0, 0] as V3, n: [1, 0, 0] as V3, x: [0, 1, 0] as V3 });
const ZX = (y0: number) => ({ o: [0, y0, 0] as V3, n: [0, 1, 0] as V3, x: [0, 0, 1] as V3 });

const ORANGE: Body = { material: { preset: "abs", color: "#e86a12", metalness: 0, roughness: 0.45 }, engineering: { material: "ABS" } };
const FR4: Body = { material: { preset: "custom", color: "#1f5a2c", metalness: 0, roughness: 0.4, clearcoat: 0.6 } };
const GOLD: Body = { material: { preset: "brass", color: "#d8b04a", metalness: 1, roughness: 0.22 } };
const LABEL: Body = { material: { preset: "custom", color: "#eeeeea", metalness: 0, roughness: 0.55 } };

/**
 * A hot-swap module, 44 × 88 × 110 mm (x, y, z) about its centre (the scene body's box), standing on its connector edge
 * as a top-loading slot takes it: its case's section is a finned profile, its fins running up both broad faces (±x);
 * the end cap with its latch, its orange touch point and its light pipes on top, the connector's board edge and gold
 * fingers at the bottom, 5 mm proud, where the slot's receptacle takes them. Drawn in its own frame (length along y,
 * height along z) and stood up: (x, y, z) → (x, −z, y). `faulted`: its fault light pipe lit amber.
 */
export function module(p: Parts, faulted: boolean) {
  const up = (v: V3): V3 => [v[0], -v[2], v[1]];
  const F = (f: { o: V3; n: V3; x: V3 }) => ({ o: up(f.o), n: up(f.n), x: up(f.x) });
  // The case's section in (z, x): fins 2 mm thick on 6 mm pitch down both broad faces.
  const sec: Corner[] = [];
  const zs = Array.from({ length: 12 }, (_, k) => -38 + k * 6);
  sec.push([-40, -16], [-40, 16]);
  for (const z of zs) sec.push([z, 16], [z, 21], [z + 2, 21], [z + 2, 16]);
  sec.push([32, 16], [34, 14, 1], [34, -14, 1], [32, -16]);
  for (const z of [...zs].reverse()) sec.push([z + 2, -16], [z + 2, -21], [z, -21], [z, -16]);
  p.prism("case", "Module case (finned aluminium)", F(ZX(-50)), sec, 100, ALU_BLAST);
  p.prism("label", "Module label", F(YZ(21)), rect(-34, -2, 18, 26, 1.5), 0.4, LABEL);
  p.prism("labelB", "Module label", F(YZ(-21.4)), rect(-34, -2, 18, 26, 1.5), 0.4, LABEL);
  // The latch: a black rail along the top with its lever, the orange touch point at the end.
  p.prism("latch", "Latch rail", F(XY(34)), rect(-12, -50, 12, 46, 3), 6, BLACK_ABS);
  p.prism("lever", "Latch lever", F(XY(40)), [[-7, -36, 2], [7, -36, 2], [7, 40, 3], [-7, 52, 2], [-7, 40]], 3.6, BLACK_ABS);
  p.prism("touch", "Hot-swap touch point (orange)", F(XY(40.2)), rect(-6.5, 40, 6.5, 54.5, 3), 3.6, ORANGE);
  // The end cap: black, a light pipe, a release button.
  p.prism("cap", "End cap", F(ZX(50)), rect(-42, -21.5, 34, 21.5, 3), 4.5, BLACK_ABS);
  p.prism("pipe", "Status light pipe", F(ZX(54.5)), rect(20, -8, 26, -3, 1), 0.6, faulted ? LED_AMBER : LED_GREEN);
  p.prism("pipe2", "Activity light pipe", F(ZX(54.5)), rect(20, 3, 26, 8, 1), 0.6, faulted ? { material: M.blackPlastic!.look } : LED_GREEN);
  p.prism("release", "Release button", F(ZX(54.5)), rect(-30, -6, -16, 6, 2.5), 0.5, GREY_ABS);
  // The edge connector: the board's edge and its gold fingers.
  p.prism("board", "Connector board edge", F(ZX(-55)), rect(-30, -0.8, 22, 0.8), 5, FR4);
  p.prism("fingers", "Gold contact fingers", F(ZX(-55)), rect(-28, -0.9, 20, 0.9), 3.4, GOLD);
}

/**
 * The slots the modules stand in: a top-loading hot-swap cage fixed on the shelf's tray, three slots in a row along y
 * (110 mm apart), the middle one the serviced one. Its origin is the scene body `slot-base`'s centre (world 360, 0, 930):
 * the cage's floor, 20 mm thick, its top (z + 10) the connectors' face the modules stand on. Each slot: a receptacle in
 * the floor under the module's gold fingers and two nylon card guides that take the module's ends, 40 mm tall, each a
 * channel (an end wall and a lip each side of the module's end) with a lead-in at its top. The two outer slots hold
 * modules (lit green); the guides and those modules are bodies of the scene (datacenter-hotswap.3d.tsx).
 */
export const SLOT = { pitch: 110, clear: 2, guide: 40, lip: 5, wall: 4, lipT: 3 };
export function slots(p: Parts, occupied: (y: number) => boolean) {
  const { pitch, clear, guide, lip, wall, lipT } = SLOT, W = 22 + clear + lipT + 1;
  p.prism("floor", "Cage floor (black anodised)", XY(-10), rect(-46, -168, 46, 168, 4), 20, { material: { preset: "anodized-aluminum", color: "#1c1d1f", metalness: 0.7, roughness: 0.5 }, engineering: { material: "6061-T6" } });
  p.prism("sheet", "Cage side sheet", ZX(-170), rect(-10, -46, 30, 46, 2), 2, SGCC);
  p.prism("sheetB", "Cage side sheet", ZX(168), rect(-10, -46, 30, 46, 2), 2, SGCC);
  for (const [k, yc] of [-pitch, 0, pitch].entries()) {
    // The receptacle: a dark slot in the floor, its contacts a gold line at the bottom.
    p.prism(`rcpt${k}`, "Connector receptacle", XY(4), rect(-5, yc - 32, 5, yc + 24, 1.5), 6, BLACK_ABS);
    p.prism(`rcptIn${k}`, "Receptacle opening", XY(9.5), rect(-1.6, yc - 29, 1.6, yc + 21, 0.8), 0.6, INSIDE);
    p.prism(`led${k}`, "Slot status LED", ZX(yc + 30), rect(-8, -45.5, 8, -45, 0.5), 0.1, k === 1 ? LED_OFF : LED_GREEN);
    for (const s of [1, -1]) {
      const yIn = yc + s * (44 + clear);
      // The end wall, its top leaning out over the last 10 mm; the lips each side of the module's end.
      p.prism(`wall${k}${s}`, "Card guide (nylon)", ZX(s > 0 ? yIn : yIn - wall), [[10, -W], [10, W], [10 + guide - 3, W], [10 + guide, W - 2], [10 + guide, -W + 2], [10 + guide - 3, -W]], wall, GUIDE);
      for (const t of [1, -1]) {
        const xIn = t * (22 + clear);
        p.prism(`lip${k}${s}${t}`, "Card guide lip", YZ(t > 0 ? xIn : xIn - lipT), rect(s > 0 ? yIn - lip : yIn, 10, s > 0 ? yIn : yIn + lip, 10 + guide - 4, 1), lipT, GUIDE);
      }
    }
    if (occupied(yc)) p.at(`m${k}`, [0, yc, 10 + 55], () => module(p, false));
  }
}
const GUIDE: Body = { material: { preset: "custom", color: "#202123", metalness: 0, roughness: 0.62, texture: { kind: "grain", scale: 0.2, depth: 0.003 } }, engineering: { material: "PA6" } };

/**
 * The slide-out shelf (rack unit 19 of the serviced cabinet), pulled out 320 mm on its slides: a vented steel tray
 * with down-turned flanges and a pull handle, two three-member ball-bearing slides, the ears at the front rails. Its
 * origin is the scene body's centre (world 510, 0, 908); the tray's floor is the body's top (z + 12), the cabinet's
 * front rails are at x + 80.
 */
export function shelf(p: Parts) {
  const slots: Corner[][] = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 9; j++) slots.push(rect(-200 + i * 70, -190 + j * 44, -150 + i * 70, -184 + j * 44, 3));
  p.prism("floor", "Shelf tray (vented)", XY(10.5), rect(-250, -219, 250, 219, 2), 1.5, POWDER, { holes: slots });
  p.prism("front", "Tray front flange", YZ(-251.5), [[-219, -28, 3], [219, -28, 3], [219, 12], [-219, 12]], 1.5, POWDER, { holes: [rect(-60, -20, 60, -6, 5)] });
  for (const s of [1, -1]) p.prism(`flange${s > 0 ? "L" : "R"}`, "Tray side flange", ZX(s > 0 ? 217.5 : -219), rect(-18, -250, 12, 250, 2), 1.5, POWDER);
  p.prism("rear", "Tray rear lip", YZ(248.5), rect(-219, 12, 219, 30, 2), 1.5, POWDER);
  // The slides: an outer member on the rails, an intermediate and an inner member carrying the tray.
  for (const s of [1, -1]) {
    const y = s * 226;
    const c = (w: number, h: number): Corner[] => [[y - w / 2, -h / 2], [y + w / 2, -h / 2], [y + w / 2, h / 2], [y - w / 2, h / 2]];
    p.prism(`slideOut${s}`, "Slide outer member", { o: [80, 0, -4], n: [1, 0, 0], x: [0, 1, 0] }, c(12.7, 35), 740, ZINC);
    p.prism(`slideMid${s}`, "Slide intermediate member", { o: [-90, 0, -4], n: [1, 0, 0], x: [0, 1, 0] }, c(10.4, 29), 600, { material: M.chrome!.look });
    p.prism(`slideIn${s}`, "Slide inner member", { o: [-250, 0, -4], n: [1, 0, 0], x: [0, 1, 0] }, c(8, 23), 500, ZINC);
    p.prism(`ear${s}`, "Shelf mounting ear", YZ(77.5), rect(s > 0 ? 220 : -250, -19, s > 0 ? 250 : -220, 24, 1.5), 2.5, POWDER, { holes: [{ c: [s * 232.55, 2.5], r: 3.4 }] });
  }
  cable(p, "pull", "Tray pull handle", [[-252, -70, -12], [-290, -70, -12], [-290, 70, -12], [-252, 70, -12]], 4.5, 9, STAINLESS);
}

/**
 * An ESD service cart's deck and frame, about the scene body that is its deck (its top at z + 12): a stainless tray
 * with a 6 mm rim and a dissipative mat, four tube posts, a lower shelf, four swivel castors, the push handle on its
 * outer side (`side`: +1 the +y cart, −1 the −y cart) and its drag chain to the floor.
 */
export function cart(p: Parts, side: 1 | -1) {
  const FLOOR = -848;
  p.prism("deck", "Cart deck tray", XY(4), rect(-125, -125, 125, 125, 8), 5, STAINLESS, { holes: [rect(-119, -119, 119, 119, 4)] });
  p.prism("deckSheet", "Cart deck sheet", XY(4), rect(-121, -121, 121, 121, 5), 4, STAINLESS);
  p.prism("rim", "Cart deck rim", XY(9), rect(-125, -125, 125, 125, 8), 9, STAINLESS, { holes: [rect(-120, -120, 120, 120, 5)] });
  p.prism("mat", "Dissipative rubber mat", XY(9), rect(-119.5, -119.5, 119.5, 119.5, 4), 3, { material: M.esdMatGrey!.look });
  p.prism("snap", "Mat ground snap", XY(12), rect(100, 100, 110, 110, 5), 1.5, { material: M.chrome!.look });
  const shelfZ = -600;
  p.prism("lower", "Cart lower shelf", XY(shelfZ), rect(-125, -125, 125, 125, 8), 3, STAINLESS);
  p.prism("lowerRim", "Lower shelf rim", XY(shelfZ + 3), rect(-125, -125, 125, 125, 8), 22, STAINLESS, { holes: [rect(-122, -122, 122, 122, 6)] });
  for (const [k, [x, y]] of ([[-95, -95], [95, -95], [-95, 95], [95, 95]] as const).entries()) {
    p.rod(`post${k}`, "Cart post (stainless tube)", [x, y, FLOOR + 92], [x, y, 4], 11, STAINLESS, 9.5);
    // A swivel castor: its top plate, the swivel, the fork and a polyurethane wheel.
    p.prism(`plate${k}`, "Castor top plate", XY(FLOOR + 86), rect(x - 22, y - 22, x + 22, y + 22, 4), 4, ZINC);
    p.turned(`swivel${k}`, "Castor swivel", [x, y, FLOOR + 76], [0, 0, 1], [[0, 0], [17, 0, 2], [17, 10], [0, 10]], ZINC);
    for (const [j, fy] of [y - 15, y + 12.5].entries())
      p.prism(`fork${k}${j}`, "Castor fork leg", ZX(fy), [[FLOOR + 30, x + 4, 8], [FLOOR + 76, x - 14], [FLOOR + 76, x + 14], [FLOOR + 30, x + 26, 8]], 2.5, ZINC);
    p.turned(`axle${k}`, "Castor axle", [x + 14, y - 16, FLOOR + 37.5], [0, 1, 0], [[0, 0], [5, 0], [5, 32], [0, 32]], ZINC);
    p.turned(`wheel${k}`, "Castor wheel", [x + 14, y - 12, FLOOR + 37.5], [0, 1, 0], [[0, 0], [37.5, 0, 6], [37.5, 24, 6], [0, 24]], { material: { preset: "rubber", color: "#2b2d2f", roughness: 0.75 } });
  }
  // The push handle: a bent tube from the outer posts.
  const y = side * 125;
  cable(p, "handle", "Cart push handle", [[-95, y, 0], [-95, y + side * 55, 60], [-95, y + side * 55, 240], [95, y + side * 55, 240], [95, y + side * 55, 60], [95, y, 0]], 11, 40, STAINLESS);
  // A drag chain of welded links grounds the cart.
  for (let k = 0; k < 12; k++) p.turned(`chain${k}`, "Ground chain link", [-110, -110 + (k % 2) * 0.01, shelfZ - 12 - k * 19], k % 2 ? [1, 0, 0] : [0, 1, 0], disc(9, 0, 2.2, 8), CHROME);
  void RUBBER; void BLACK_ABS;
}

/** A swivel castor under (x, y), its top plate's underside at `top` over the floor (z 0 at the floor). */
function castor(p: Parts, id: string, x: number, y: number, top: number, r = 37.5) {
  p.prism(`${id}Pl`, "Castor top plate", XY(top - 4), rect(x - 24, y - 24, x + 24, y + 24, 4), 4, ZINC);
  p.turned(`${id}Sw`, "Castor swivel", [x, y, top - 14], [0, 0, 1], [[0, 0], [18, 0, 2], [18, 10], [0, 10]], ZINC);
  for (const [j, fy] of [y - 15, y + 12.5].entries()) p.prism(`${id}F${j}`, "Castor fork leg", ZX(fy), [[r, x + 4, 8], [top - 14, x - 14], [top - 14, x + 14], [r, x + 26, 8]], 2.5, ZINC);
  p.turned(`${id}Ax`, "Castor axle", [x + 14, y - 16, r], [0, 1, 0], [[0, 0], [5, 0], [5, 32], [0, 32]], ZINC);
  p.turned(`${id}W`, "Castor wheel", [x + 14, y - 12, r], [0, 1, 0], [[0, 0], [r, 0, 6], [r, 24, 6], [0, 24]], { material: { preset: "rubber", color: "#2b2d2f", roughness: 0.75 } });
}

/**
 * A KVM crash cart, as server rooms keep one: a three-shelf steel trolley on castors, a flat monitor on a pole with its
 * keyboard tray, a laptop open on the top shelf, a coiled console cable and a pull handle. Its origin is on the floor
 * at the cart's centre, its handle toward −y.
 */
export function crashCart(p: Parts) {
  const [hx, hy] = [230, 280];
  for (const [k, z] of [180, 520, 860].entries()) {
    p.prism(`shelf${k}`, "Cart shelf", XY(z), rect(-hx, -hy, hx, hy, 10), 3, POWDER);
    p.prism(`rim${k}`, "Cart shelf rim", XY(z + 3), rect(-hx, -hy, hx, hy, 10), 30, POWDER, { holes: [rect(-hx + 3, -hy + 3, hx - 3, hy - 3, 8)] });
  }
  for (const [k, [x, y]] of ([[-hx + 18, -hy + 18], [hx - 18, -hy + 18], [-hx + 18, hy - 18], [hx - 18, hy - 18]] as const).entries()) {
    p.rod(`post${k}`, "Cart post", [x, y, 95], [x, y, 900], 13, POWDER, 11);
    castor(p, `c${k}`, x, y, 95, 40);
  }
  cable(p, "handle", "Cart push handle", [[-hx + 18, -hy + 18, 880], [-hx + 18, -hy - 40, 950], [hx - 18, -hy - 40, 950], [hx - 18, -hy + 18, 880]], 13, 40, STAINLESS);
  // The monitor's pole, its arm, the monitor (bezel, screen) and the keyboard tray under it.
  p.rod("pole", "Monitor pole", [0, hy - 30, 893], [0, hy - 30, 1500], 19, ZINC);
  p.prism("vesa", "Monitor mount", ZX(hy - 60), rect(1280, -60, 1400, 60, 6), 12, BLACK_ABS);
  p.prism("monitor", "Monitor housing", ZX(hy - 90), rect(1120, -270, 1450, 270, 8), 32, BLACK_ABS);
  p.prism("screen", "Monitor screen (lit)", ZX(hy - 92), rect(1135, -255, 1440, 255, 2), 2.5, { material: { ...M.screen!.look } });
  p.prism("kbTray", "Keyboard tray", XY(1000), rect(-240, -hy + 30, 240, hy - 120, 10), 4, POWDER);
  p.prism("kb", "Keyboard", XY(1004), rect(-215, -hy + 60, 215, -hy + 210, 8), 16, BLACK_ABS);
  p.solo("key");
  p.prism("key", "Key cap", XY(1020), rect(-205, -hy + 68, -191, -hy + 82, 2.5), 6, { material: { preset: "abs", color: "#2a2b2e", roughness: 0.6 } });
  p.pattern("keyP", "Key caps", "key", [1, 0, 0], 19, 21, { dir: [0, 1, 0], spacing: 19, count: 6 });
  p.rod("kbArm", "Tray arm", [0, 140, 893], [0, 140, 1000], 16, ZINC);
  // A laptop open on the middle shelf, its lid toward +y.
  p.prism("lapBase", "Laptop base", XY(523), rect(-170, -150, 170, 80, 8), 17, ALU_BLAST);
  p.prism("lapKeys", "Laptop keyboard", XY(540), rect(-150, -60, 150, 60, 4), 0.6, BLACK_ABS);
  p.prism("lapLid", "Laptop lid", { o: [0, 80, 538], n: [0, -0.94, 0.34], x: [1, 0, 0] }, rect(-170, 0, 170, 230, 8), 7, ALU_BLAST);
  p.prism("lapScreen", "Laptop screen (lit)", { o: [0, 72.86, 540.58], n: [0, 0.94, -0.34], x: [-1, 0, 0] }, rect(-155, 10, 155, 215, 3), 0.8, { material: { ...M.screen!.look } });
  // A coiled console cable on the bottom shelf, a box of spares, a label on the handle side.
  for (let k = 0; k < 4; k++) p.turned(`coil${k}`, "Coiled console cable", [80, 60, 186 + k * 6], [0, 0, 1], disc(70 - k * 1.5, 0, 3, 10), { material: { preset: "custom", color: "#3a6fb3", roughness: 0.5 } });
  p.prism("box", "Spare-parts box", XY(183), rect(-200, -220, -20, -60, 4), 90, { material: { preset: "custom", color: "#b28a5c", roughness: 0.85, texture: { kind: "grain", scale: 0.6, depth: 0.01 } } });
  p.prism("tag", "Asset tag", ZX(-hy - 1), rect(700, -60, 740, 60, 3), 1, LABEL);
}
