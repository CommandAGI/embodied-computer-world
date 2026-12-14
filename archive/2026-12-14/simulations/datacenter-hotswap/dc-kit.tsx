// The data hall's parts kit: the looks of a data hall's surfaces and the few shapes its equipment is drawn with
// beyond ../../factories/library/building/lib/parts.tsx (a cable laid along a path with real bends, a circle's
// profile, a bent sheet's section). Every shape is a sketch extruded or revolved by the 3D kernel into a B-rep solid.
// Millimetres, z up. The files of this folder import it: the hall, its racks, the equipment in them, the carts.
import { Parts, R } from "../../factories/library/building/lib/parts.tsx";
import type { Body, Corner, V3 } from "../../factories/library/building/lib/parts.tsx";
import { M, polyhaven } from "../../factories/kit/materials.tsx";

export { R, rect } from "../../factories/library/building/lib/parts.tsx";
export type { Body, Corner, V3 } from "../../factories/library/building/lib/parts.tsx";

const HERE = "cloud://home/user-commandagi/global/simulations/datacenter-hotswap/maps";
const KIT = "cloud://home/user-commandagi/global/factories/kit/maps";
const PH = polyhaven("blue_metal_plate", [600, 600]);

type Box = [V3, V3];
const boxOf = (pts: V3[], pad = 0): Box => [[0, 1, 2].map((d) => Math.min(...pts.map((q) => q[d]!)) - pad) as V3, [0, 1, 2].map((d) => Math.max(...pts.map((q) => q[d]!)) + pad) as V3];
const apart = (a: Box, b: Box) => [0, 1, 2].some((d) => a[1][d]! < b[0][d]! - 0.05 || b[1][d]! < a[0][d]! - 0.05);

/**
 * Parts whose features of one look are as few bodies as they can be: a feature joins (`add`, as the kit's solids join
 * their leaves) a body of its look whose box it stays clear of, else it makes a body of its own. A rack's
 * hundreds of pieces of one steel or plastic draw as a few bodies, so the view builds and draws a hall of them; and no
 * union ever meets a face it grazes (two solids that touch do not join). Revolved solids (a turned part, a cable's
 * bend) stay bodies of their own: the kernel's union check refused them as overlapping where they were not.
 */
export class Merged extends Parts {
  private readonly groups = new Map<string, { id: string; boxes: Box[] }[]>();
  /** Each feature's group and box (a pattern of it widens its group by where its copies go). */
  private readonly of = new Map<string, { boxes: Box[]; box: Box }>();
  private readonly alone = new Set<string>();
  private readonly gid = new Map<string, string>();
  /** The body feature `fid` is part of. */
  bodyOf(fid: string): string {
    return this.gid.get(fid) ?? fid;
  }
  /**
   * Where the next features go: their ids prefixed, their places moved by `shift` (a piece of equipment built into its
   * cabinet at its rack unit, so a cabinet's servers share their looks' bodies).
   */
  prefix = "";
  shift: V3 = [0, 0, 0];
  at(prefix: string, shift: V3, build: () => void): void {
    const [p0, s0] = [this.prefix, this.shift];
    [this.prefix, this.shift] = [p0 + prefix, add(s0, shift)];
    try {
      build();
    } finally {
      [this.prefix, this.shift] = [p0, s0];
    }
  }
  /** A point of the current place, moved. */
  moved(q: V3): V3 {
    return add(q, this.shift);
  }
  /** The body a feature of look `b` within `box` joins, or none (it makes a body of its look). */
  join(id: string, b: Body | null, box: Box): string | null {
    if (!b) return null;
    const k = JSON.stringify(b), list = this.groups.get(k) ?? [];
    this.groups.set(k, list);
    // The kernel joins a solid to a body only outside the body's whole box (inside it, it reads the two as overlapping).
    const g = this.alone.has(id) ? undefined : list.find((g) => g.boxes.length < 400 && apart(boxOf(g.boxes.flat()), box));
    if (g) {
      g.boxes.push(box);
      this.of.set(id, { boxes: g.boxes, box });
      this.gid.set(id, g.id);
      return g.id;
    }
    const boxes = [box];
    list.push({ id, boxes });
    this.of.set(id, { boxes, box });
    return null;
  }
  /** A feature joined into the body of feature `to` (one that overlaps it on purpose: a cable's next run). */
  track(to: string, box: Box): void {
    this.of.get(to)?.boxes.push(box);
  }
  /** Features that make bodies of their own (a seed a pattern repeats: its copies would meet what it joined). */
  solo(...ids: string[]): void {
    for (const id of ids) this.alone.add(this.prefix + id);
  }
  override pattern(id: string, name: string, seed: string, dir: V3, spacing: number, count: number, more?: { dir: V3; spacing: number; count: number }): string {
    const m = this.of.get(this.prefix + seed);
    if (m) {
      const d = mul(unit(dir), spacing * (count - 1)), e = more ? mul(unit(more.dir), more.spacing * (more.count - 1)) : ([0, 0, 0] as V3);
      m.boxes.push(boxOf([m.box[0], m.box[1], add(add(m.box[0], d), e), add(add(m.box[1], d), e), add(m.box[0], d), add(m.box[1], d), add(m.box[0], e), add(m.box[1], e)]));
    }
    return super.pattern(this.prefix + id, name, this.prefix + seed, dir, spacing, count, more);
  }
  override prism(id: string, name: string, f: Parameters<Parts["prism"]>[2], outer: Corner[], depth: number, b: Body | null, opts: Parameters<Parts["prism"]>[6] = {}): string {
    const fid = this.prefix + id, fm = { o: add(f.o, this.shift), n: f.n, x: f.x };
    const n = unit(f.n), x = unit(f.x), y = cross(n, x);
    const flat = outer.map(([u, v]) => add(fm.o, add(mul(x, u), mul(y, v))));
    const box = boxOf([...flat, ...flat.map((q) => add(q, mul(n, depth))), ...(opts.symmetric ? flat.map((q) => add(q, mul(n, -depth))) : [])]);
    const into = (opts.op ?? "new") === "new" ? this.join(fid, b, box) : null;
    return into ? super.prism(fid, name, fm, outer, depth, null, { ...opts, op: "add", into: [into] }) : super.prism(fid, name, fm, outer, depth, b, opts);
  }
  override rod(id: string, name: string, a: V3, b: V3, r: number, body: Body | null, inner = 0, opts: { op?: "new" | "add" | "cut"; into?: string[] } = {}): string {
    const fid = this.prefix + id, [am, bm] = [add(a, this.shift), add(b, this.shift)];
    const into = (opts.op ?? "new") === "new" ? this.join(fid, body, boxOf([am, bm], r)) : null;
    return into ? super.rod(fid, name, am, bm, r, null, inner, { op: "add", into: [into] }) : super.rod(fid, name, am, bm, r, body, inner, opts);
  }
  override turned(id: string, name: string, o: V3, axis: V3, profile: Corner[], b: Body | null, opts: { op?: "new" | "add" | "cut"; into?: string[]; angle?: number } = {}): string {
    return super.turned(this.prefix + id, name, add(o, this.shift), axis, profile, b, opts);
  }
}
export { Merged as Parts };

// ── looks ───────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Textured black powder coat on sheet steel (RAL 9005, fine texture): its colour, scuffs and the glossier marks of hands
 * are maps of this folder (synthetic), its relief Poly Haven's painted plate. Not a flat black.
 */
export const POWDER: Body = {
  material: { preset: "custom", metalness: 0, roughness: 0.92, clearcoat: 0.08, clearcoatRoughness: 0.6, envIntensity: 1, maps: { color: `${HERE}/powder-coat-color.svg`, roughness: `${HERE}/powder-coat-rough.svg`, normal: PH.normal, size: [600, 600] } },
  engineering: { material: "S235JR" },
};
/**
 * A door's perforated sheet, as it reads from the aisle: the coat's dark steel over a field of 4.1 mm holes lets about
 * half the light through, so it is drawn as that, a dark sheet half seen through, not as the holes themselves (holes of
 * a few pixels shimmered as moiré across the hall). Close up the servers show through it as they do through the sheet.
 */
export const PERFORATED: Body = {
  material: { preset: "custom", color: "#202124", metalness: 0.3, roughness: 0.6, opacity: 0.5, envIntensity: 1 },
  engineering: { material: "S235JR" },
};
/** A rack's mounting rail: zinc-plated steel with EIA-310 square holes (the alpha map). */
export const RAIL: Body = {
  material: { preset: "custom", color: "#a9afb3", metalness: 0.85, roughness: 0.38, envIntensity: 1, maps: { alpha: `${HERE}/rail-holes-alpha.svg`, size: [46.51, 44.45] } },
  engineering: { material: "S235JR" },
};
export const ZINC: Body = { material: M.zinc!.look, engineering: { material: "S235JR" } };
export const STAINLESS: Body = { material: M.stainless!.look, engineering: { material: "304" } };
export const CHROME: Body = { material: M.chrome!.look };
export const ALU: Body = { material: M.aluminium!.look, engineering: { material: "6061-T6" } };
/** Bead-blasted, clear-anodised aluminium (a drive carrier's heat sink, a handle). */
export const ALU_BLAST: Body = { material: { preset: "anodized-aluminum", color: "#b9bdc0", metalness: 0.8, roughness: 0.5, texture: { kind: "bead-blast", scale: 0.05, depth: 0.004 } }, engineering: { material: "6061-T6" } };
/** A server's bezel and carriers: black glass-filled polycarbonate, satin. */
export const BEZEL: Body = { material: { preset: "abs", color: "#18191b", metalness: 0, roughness: 0.48, texture: { kind: "grain", scale: 0.25, depth: 0.004 } }, engineering: { material: "ABS" } };
/** The chassis' sheet: pre-galvanised steel (SGCC), its spangle dulled. */
export const SGCC: Body = { material: { preset: "custom", color: "#9fa5a8", metalness: 0.8, roughness: 0.42, texture: { kind: "grain", scale: 0.3, depth: 0.004 } }, engineering: { material: "S235JR" } };
/** Light grey ABS (a release button, a cable manager's fingers). */
export const GREY_ABS: Body = { material: M.greyPlastic!.look, engineering: { material: "ABS" } };
export const BLACK_ABS: Body = { material: M.blackPlastic!.look, engineering: { material: "ABS" } };
export const RUBBER: Body = { material: M.rubber!.look };
/** A server's honeycomb air grille: the bezel's plastic, its fine openings drawn as a sheet half seen through (as the door). */
export const GRILLE: Body = { material: { preset: "abs", color: "#1d1e20", metalness: 0, roughness: 0.55, opacity: 0.6 }, engineering: { material: "ABS" } };
/** The dark inside of a chassis seen through a grille. */
export const INSIDE: Body = { material: { preset: "custom", color: "#0b0c0d", metalness: 0.2, roughness: 0.8 } };
/** A wire basket tray: electro-zinc wire, the kit's welded mesh openings. */
export const BASKET: Body = { material: { preset: "custom", color: "#c3c8cb", metalness: 0.85, roughness: 0.36, envIntensity: 1, maps: { alpha: `${KIT}/welded-mesh-alpha.svg`, normal: `${KIT}/welded-mesh-normal.svg`, size: [50, 100] } }, engineering: { material: "S235JR" } };
/** A cast aluminium airflow grate of the raised floor (56 % open). */
export const GRATE: Body = { material: { preset: "custom", color: "#a3a8ab", metalness: 0.8, roughness: 0.46, envIntensity: 1, maps: { alpha: `${HERE}/grate-alpha.svg`, size: [25, 25] } }, engineering: { material: "6061-T6" } };

/** A patch cord's or a power cord's jacket. */
export const cord = (color: string): Body => ({ material: { preset: "custom", color, metalness: 0, roughness: 0.52, clearcoat: 0.15, clearcoatRoughness: 0.5 }, engineering: { material: "PVC-FLEX" } });
export const CORD_BLACK = cord("#17181a");
export const CORD_BLUE = cord("#2a5fa8");
export const CORD_AQUA = cord("#3fb7c9");
export const CORD_YELLOW = cord("#e1b91a");
export const CORD_GREY = cord("#8d9296");
export const CORD_RED = cord("#b3302a");

/**
 * A status LED behind its light pipe: a few millimetres of lit polycarbonate. Lit dimly, as an indicator is in a lit
 * room (a few hundred cd/m²), never a light bar.
 */
export const led = (color: string, on = true): Body => ({ material: { preset: "pc", color, roughness: 0.25, transmission: 0.1, thickness: 1, emissive: color, emissiveIntensity: on ? 3.5 : 0 }, engineering: { material: "PC" } });
export const LED_GREEN = led("#3ef07a");
export const LED_BLUE = led("#3a8cff");
export const LED_AMBER = led("#ffad1f");
export const LED_OFF = led("#3a3c3a", false);

// ── shapes ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => mul(a, 1 / len(a));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const r3 = (v: V3): V3 => [R(v[0]), R(v[1]), R(v[2])];

/** A circle as a profile's corners (`n` sides), centred at (u, v). */
export const disc = (u: number, v: number, r: number, n = 12): Corner[] => Array.from({ length: n }, (_, k) => [u + r * Math.cos((2 * Math.PI * k) / n), v + r * Math.sin((2 * Math.PI * k) / n)] as Corner);

/**
 * A cable of radius `r` laid through `pts`: straight runs between the points, and at each inner point a bend of
 * radius `bend` (a revolve of the cable's section about the bend's centre), as a cable lies. Each run and each bend is
 * a body of the same look. Returns the ids made.
 */
export function cable(p: Parts, id: string, name: string, pts: V3[], r: number, bend: number, look: Body): string[] {
  const made: string[] = [];
  const m = p instanceof Merged ? p : null;
  // A thin cord (`bend` 0): its runs overlap at each corner and join into its first run, one body, no revolve.
  if (bend <= 0) {
    m?.solo(`${id}s1`);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!, b = pts[i]!, d = unit(sub(b, a));
      const [a2, b2] = [i > 1 ? sub(a, mul(d, r * 0.9)) : a, i < pts.length - 1 ? add(b, mul(d, r * 0.9)) : b];
      if (i === 1) made.push(p.rod(`${id}s1`, name, r3(a2), r3(b2), r, look));
      else {
        const first = (m?.prefix ?? "") + `${id}s1`, into = m ? m.bodyOf(first) : first;
        p.rod(`${id}s${i}`, name, r3(a2), r3(b2), r, null, 0, { op: "add", into: [into] });
        m?.track(first, boxOf([add(a2, m.shift), add(b2, m.shift)], r));
      }
    }
    return made;
  }
  let from = pts[0]!;
  for (let i = 1; i < pts.length; i++) {
    const at = pts[i]!, next = pts[i + 1];
    if (!next) {
      if (len(sub(at, from)) > 0.5) made.push(p.rod(`${id}s${i}`, name, r3(from), r3(at), r, look));
      break;
    }
    const a = unit(sub(at, from)), b = unit(sub(next, at));
    const cos = Math.max(-1, Math.min(1, dot(a, b))), theta = Math.acos(cos);
    if (theta < 0.02) continue;
    const t = Math.min(bend * Math.tan(theta / 2), 0.45 * len(sub(at, from)), 0.45 * len(sub(next, at)));
    const rb = t / Math.tan(theta / 2);
    const s = sub(at, mul(a, t)), e = add(at, mul(b, t));
    if (len(sub(s, from)) > 0.5) made.push(p.rod(`${id}s${i}`, name, r3(from), r3(s), r, look));
    const mm = unit(sub(b, mul(a, dot(a, b))));
    const centre = add(add(s, mul(mm, rb)), m?.shift ?? [0, 0, 0]);
    const axis = unit(cross(a, b));
    const radial = unit(sub(add(s, m?.shift ?? [0, 0, 0]), centre));
    const bid = `${m?.prefix ?? ""}${id}b${i}`;
    p.els.push(
      <plane id={`${bid}Pl`} name={`${bid}Pl`} origin={r3(centre)} normal={r3(unit(cross(radial, axis)))} xAxis={r3(radial)} />,
      <sketch id={`${bid}Sk`} name={name} plane={{ type: "datum", plane: `${bid}Pl` }}>
        <point id={`${bid}c`} x={R(rb)} y={0} />
        <circle id={`${bid}o`} center={`${bid}c`} radius={R(r)} />
      </sketch>,
      <revolve id={bid} name={name} profile={{ sketch: `${bid}Sk` }} axis={{ type: "points", a: r3(centre), b: r3(add(centre, axis)) }} angle={R(theta)} operation="new" />,
    );
    p.body(bid, name, look);
    made.push(bid);
    from = e;
  }
  return made;
}

/**
 * A bundle of `n` cables laid side by side along one path: each offset from the path by its place in a hexagonal
 * packing across the path's first run (a loom as a tray or a cable manager carries it). Colours cycle through `looks`.
 */
export function bundle(p: Parts, id: string, name: string, pts: V3[], n: number, r: number, bend: number, looks: Body[], across: V3 = [0, 0, 1]): void {
  const d = unit(sub(pts[1]!, pts[0]!));
  const u = unit(cross(d, across)), w = unit(cross(u, d));
  const rows = Math.ceil(Math.sqrt(n));
  for (let k = 0; k < n; k++) {
    const i = k % rows, j = Math.floor(k / rows);
    const off = add(mul(u, (i - (rows - 1) / 2) * 2.05 * r + (j % 2) * r), mul(w, (j - (rows - 1) / 2) * 1.8 * r));
    cable(p, `${id}k${k}`, name, pts.map((q) => add(q, off)), r, bend > 0 ? bend + k * 0.3 * r : 0, looks[k % looks.length]!);
  }
}
