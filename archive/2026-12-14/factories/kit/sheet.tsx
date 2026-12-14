// Sheet metal for the factory kit: a part made from sheet is drawn as sheet, of a stated gauge and grade, so it has
// the sheet's silhouette, its edge thickness, a highlight along each bend and the sheet's mass. Two kinds:
//
//   sheet(id, name, material, spec)   a press-brake part: a flat blank (its outline and holes, `<sheetBase>`), beads and
//                                     louvres pressed into it (`<sheetForm>`), then edge flanges and hems bent off its
//                                     straight edges and off each other (`<sheetFlange>`, `<sheetHem>`), each with its
//                                     inside radius. The 3D kernel bends them; the 3D app's `<unfold>` develops the flat
//                                     pattern for the laser and the nesting (docs/formats.md § sheet metal).
//   section(frame, path, t, r, [w0, w1])
//                                     a roll-formed or rolled profile (a rack upright, a beam, a cladding sheet, a
//                                     mast channel): the sheet's centre line through `path` in the frame's (u, v), each
//                                     corner bent to inside radius r, thickened to t and run from w0 to w1 along the
//                                     frame's normal. A leaf of ./solids.tsx: punch it with `cut(...)` leaves.
//
// A sheet's frame is the blank's underside: its outline in (u, v), the blank t thick toward the normal (u × v). An
// edge of the outline is named by its index: edge i runs from corner i to corner i + 1, and must be straight (no
// radius at its two corners) to take a flange. A flange's `side` is 1 to bend toward the normal (off the top face),
// −1 away from it; on a flange, 1 bends on in the same sense (a channel's lips), −1 back (a Z, a hat's brim).
// Millimetres; z up.
import { corners, extrude, sketchOf, planeEl } from "./solids.tsx";
import type { Frame, Leaf, Loop, Material, Solid, V3 } from "./solids.tsx";

/** Sheet gauges (thickness mm) of the Manufacturers' Standard Gauge for steel, as the 3D core's steel table has them. */
export const GAUGE: Record<string, number> = { "7": 4.554, "8": 4.176, "10": 3.416, "11": 3.038, "12": 2.657, "13": 2.278, "14": 1.897, "16": 1.519, "18": 1.214, "20": 0.912, "22": 0.759, "24": 0.607 };
/** Densities (kg/m³) of the grades the kit draws sheet in. */
export const DENSITY: Record<string, number> = { S235JR: 7850, S355J2: 7850, DX51D: 7850, "DX51D+Z275": 7850, "304": 8000, "316": 8000, "5754": 2660, "6061": 2700 };

export type Flange = {
  /** The wall's straight length past its bend. */
  len: number;
  /** The bend, degrees (90 a square wall). */
  deg?: number;
  /** Inside bend radius; the sheet's `r`. */
  r?: number;
  /** 1 or −1 (see the top of this file). */
  side?: 1 | -1;
  /** How far the wall starts and stops short of its edge's ends. */
  inset?: [number, number];
  /** A flange bent off this wall's far edge. */
  then?: Flange | Hem;
};
/** An edge folded flat back on itself: `len` long, `gap` between the layers. */
export type Hem = { hem: number; gap?: number; side?: 1 | -1 };
/** A bead (a rib) or a louvre pressed into the blank along [a, b] (u, v), out of the top face (`side` 1) or the underside. */
export type Form = { kind: "bead" | "louvre"; a: [number, number]; b: [number, number]; width: number; depth: number; side?: 1 | -1; flip?: boolean };
export type SheetSpec = {
  /** The blank's outline, [u, v, r?] corners as ./solids.tsx `corners` takes them, and its holes. */
  outline: number[][];
  holes?: Loop[];
  /** Thickness: a gauge's name ("14") or millimetres. */
  gauge: string | number;
  /** Inside bend radius; the thickness when omitted. */
  r?: number;
  /** Flanges by the outline's edge index. */
  flanges?: Record<number, Flange | Hem>;
  forms?: Form[];
};

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const r5 = (v: number) => { const x = Math.round(v * 1e5) / 1e5; return Object.is(x, -0) ? 0 : x; };
const R5 = (v: V3): V3 => [r5(v[0]), r5(v[1]), r5(v[2])];
const isHem = (f: Flange | Hem): f is Hem => "hem" in f;
export const thicknessOf = (g: string | number) => {
  if (typeof g === "number") return g;
  const t = GAUGE[g];
  if (!t) throw new Error(`sheet: no steel gauge ${g} (the table has ${Object.keys(GAUGE).join(", ")})`);
  return t;
};
const areaOf = (pts: number[][]) => Math.abs(pts.reduce((s, [x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]!; return s + x * v - u * y; }, 0)) / 2;
const loopArea = (l: Loop) => (l.k === "circle" ? Math.PI * l.r * l.r : areaOf(l.points));
const K = 0.44;

/**
 * Every flange of a chain: the edge it is bent off (its mid-point, length and direction in the part's frame), and the
 * developed area it adds. `E` is the edge's mid-point on the face it bends toward, `w` the way the sheet runs out of
 * the edge, `m` that face's normal.
 */
function chain(f: Flange | Hem, E: V3, w: V3, m: V3, e: V3, len: number, t: number, r0: number, out: { edge: V3; len: number; e: V3; f: Flange | Hem; area: number }[]) {
  if (isHem(f)) {
    const r = (f.gap ?? t) / 2;
    out.push({ edge: E, len, e, f, area: len * (f.hem + Math.PI * (r + K * t)) });
    return;
  }
  const [a, b] = f.inset ?? [0, 0], L = len - a - b, mid = add(E, mul(e, (a - b) / 2));
  const r = f.r ?? r0, th = ((f.deg ?? 90) * Math.PI) / 180;
  out.push({ edge: mid, len: L, e, f, area: L * (f.len + th * (r + K * t)) });
  if (!f.then) return;
  // The bend's centre is r off the face; the wall runs along w' = w cos θ + m sin θ; its inner face (toward the bend's
  // centre) has the normal m' = −w sin θ + m cos θ, and its outer face is t behind it.
  const c = add(mid, mul(m, r)), s = Math.sin(th), co = Math.cos(th);
  const w2 = add(mul(w, co), mul(m, s)), m2 = add(mul(w, -s), mul(m, co));
  const inner = add(add(c, mul(add(mul(w, s), mul(m, -co)), r)), mul(w2, f.len)), outer = add(inner, mul(m2, -t));
  const on = (f.then.side ?? 1) === 1;
  chain(f.then, on ? inner : outer, w2, on ? m2 : mul(m2, -1), e, L, t, r0, out);
}

/** The sheet's flat (developed) area in mm², and its mass in kg at the grade's density. */
export function sheetMass(spec: SheetSpec, grade = "S235JR") {
  const t = thicknessOf(spec.gauge), steps = flangesOf(spec, { o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0] });
  const area = areaOf(spec.outline) - (spec.holes ?? []).reduce((s, h) => s + loopArea(h), 0) + steps.reduce((s, x) => s + x.area, 0);
  return { area, kg: (area * t * (DENSITY[grade] ?? 7850)) / 1e9 };
}

function flangesOf(spec: SheetSpec, f: Frame) {
  const t = thicknessOf(spec.gauge), r0 = spec.r ?? t, n = cross(f.u, f.v), P = spec.outline, out: Parameters<typeof chain>[8] = [];
  const at = (u: number, v: number, h: number): V3 => add(add(add(f.o, mul(f.u, u)), mul(f.v, v)), mul(n, h));
  // The outline turned counter-clockwise, so each edge's outward normal is on its right.
  const ccw = P.reduce((s, [x, y], i) => { const [u, v] = P[(i + 1) % P.length]!; return s + x * v - u * y; }, 0) > 0;
  for (const [key, fl] of Object.entries(spec.flanges ?? {})) {
    const i = Number(key), A = P[i]!, B = P[(i + 1) % P.length]!;
    if ((A[2] ?? 0) || (B[2] ?? 0)) throw new Error(`sheet: edge ${i} has a rounded corner, so it is not straight to its ends`);
    const du = B[0]! - A[0]!, dv = B[1]! - A[1]!, len = Math.hypot(du, dv), eu = du / len, ev = dv / len;
    const [ou, ov] = ccw ? [ev, -eu] : [-ev, eu];
    const up = (fl.side ?? 1) === 1, mu = (A[0]! + B[0]!) / 2, mv = (A[1]! + B[1]!) / 2;
    const e: V3 = add(mul(f.u, eu), mul(f.v, ev)), w: V3 = add(mul(f.u, ou), mul(f.v, ov));
    chain(fl, at(mu, mv, up ? t : 0), w, up ? n : mul(n, -1), e, len, t, r0, out);
  }
  return out;
}

/** The elements of one sheet leaf: its blank's plane and sketch, the base flange, its forms, its flanges and hems. */
function emit(spec: SheetSpec, fid: string, name: string, f: Frame, consumes: string) {
  const t = thicknessOf(spec.gauge), r0 = spec.r ?? t, n = cross(f.u, f.v), els: unknown[] = [];
  const plane = `${fid}-plane`, sketch = `${fid}-sketch`;
  els.push(planeEl(plane, `${name}: blank`, f));
  els.push(<sketch key={sketch} id={sketch} name={`${name}: blank`} plane={{ type: "datum", plane }}>{sketchOf([corners(spec.outline), ...(spec.holes ?? [])])}</sketch>);
  els.push(<sheetBase key={fid} id={fid} name={name} profile={{ sketch }} thickness={r5(t)} />);
  (spec.forms ?? []).forEach((fm, i) => {
    const id = `${fid}-form${i + 1}`, top = (fm.side ?? 1) === 1;
    els.push(planeEl(`${id}-plane`, `${name}: ${fm.kind} ${i + 1}`, f, top ? t : 0));
    els.push(<sketch key={`${id}-sketch`} id={`${id}-sketch`} name={`${name}: ${fm.kind} ${i + 1}`} plane={{ type: "datum", plane: `${id}-plane` }}>
      <point key="a" id="a" x={r5(fm.a[0])} y={r5(fm.a[1])} /><point key="b" id="b" x={r5(fm.b[0])} y={r5(fm.b[1])} /><line key="l" id="l" a="a" b="b" />
    </sketch>);
    els.push(<sheetForm key={id} id={id} name={`${name}: ${fm.kind} ${i + 1}`} kind={fm.kind} sketch={`${id}-sketch`} width={fm.width} depth={fm.depth} thickness={r5(t)} consumes={[consumes]} {...(top ? {} : { reverse: true })} {...(fm.flip ? { flip: true } : {})} />);
  });
  flangesOf(spec, f).forEach((s, i) => {
    const id = `${fid}-bend${i + 1}`, edge = { kind: "edge", signature: { point: R5(s.edge), length: r5(s.len), dir: R5(s.e) } };
    if (isHem(s.f)) els.push(<sheetHem key={id} id={id} name={`${name}: hem ${i + 1}`} edge={edge} length={s.f.hem} gap={s.f.gap ?? t} thickness={r5(t)} consumes={[consumes]} />);
    else els.push(<sheetFlange key={id} id={id} name={`${name}: flange ${i + 1}`} edge={edge} length={s.f.len} angle={((s.f.deg ?? 90) * Math.PI) / 180} thickness={r5(t)} bendRadius={s.f.r ?? r0} consumes={[consumes]} />);
  });
  void n;
  return els;
}

/** A body of sheet: its blank, forms and bends (`spec`, in the frame `f`), then any later leaves (cut-outs, `cut(...)`). */
export function sheet(id: string, name: string, material: Material, f: Frame, spec: SheetSpec, later: Leaf[] = []): Solid {
  return { id, name, material, leaves: [{ k: "elements", frame: f, emit: (fid: string, nm: string, fr: Frame) => emit(spec, fid, nm, fr, id) }, ...later] };
}

/**
 * A roll-formed (or rolled) profile: the centre line through `path` ((u, v) points in the frame), each inner corner bent
 * to inside radius r, the sheet t thick on it, run from w[0] to w[1] along the frame's normal. Its developed width is
 * `developed(path, t, r)`.
 */
export function section(f: Frame, path: number[][], t: number, r: number, w: [number, number]): Leaf {
  const n = path.length, h = t / 2;
  if (n < 2) throw new Error("section: a path of two points at least");
  const dir = (i: number) => { const a = path[i]!, b = path[i + 1]!, l = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!); return [(b[0]! - a[0]!) / l, (b[1]! - a[1]!) / l]; };
  // Each segment's two offset lines (left +h, right −h), and their meeting points at each corner.
  const off = (i: number, s: number) => { const [dx, dy] = dir(i), p = path[i]!; return { p: [p[0]! - dy * s, p[1]! + dx * s], d: [dx, dy] }; };
  const meet = (a: { p: number[]; d: number[] }, b: { p: number[]; d: number[] }) => {
    const den = a.d[0]! * b.d[1]! - a.d[1]! * b.d[0]!;
    if (Math.abs(den) < 1e-12) return [b.p[0]!, b.p[1]!];
    const k = ((b.p[0]! - a.p[0]!) * b.d[1]! - (b.p[1]! - a.p[1]!) * b.d[0]!) / den;
    return [a.p[0]! + a.d[0]! * k, a.p[1]! + a.d[1]! * k];
  };
  const left: number[][] = [], right: number[][] = [];
  const endPt = (i: number, s: number, last: boolean) => { const o = off(last ? n - 2 : 0, s), p = path[last ? n - 1 : 0]!, [dx, dy] = o.d; return [p[0]! - dy * s, p[1]! + dx * s]; };
  left.push(endPt(0, h, false)); right.push(endPt(0, -h, false));
  for (let i = 1; i < n - 1; i++) {
    const [ax, ay] = dir(i - 1), [bx, by] = dir(i), turn = ax * by - ay * bx;
    // Turning left, the left offset is the inside of the bend (radius r) and the right the outside (r + t).
    const [rl, rr] = turn > 0 ? [r, r + t] : [r + t, r];
    left.push([...meet(off(i - 1, h), off(i, h)), rl]);
    right.push([...meet(off(i - 1, -h), off(i, -h)), rr]);
  }
  left.push(endPt(n - 1, h, true)); right.push(endPt(n - 1, -h, true));
  return extrude(f, corners([...left, ...right.reverse()]), w);
}

/** The flat width of a roll-formed section: its straight runs between bends plus each bend's allowance θ (r + K t). */
export function developed(path: number[][], t: number, r: number) {
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) total += Math.hypot(path[i + 1]![0]! - path[i]![0]!, path[i + 1]![1]! - path[i]![1]!);
  for (let i = 1; i < path.length - 1; i++) {
    const a = path[i - 1]!, b = path[i]!, c = path[i + 1]!;
    const d1 = [b[0]! - a[0]!, b[1]! - a[1]!], d2 = [c[0]! - b[0]!, c[1]! - b[1]!];
    const th = Math.acos(Math.max(-1, Math.min(1, (d1[0]! * d2[0]! + d1[1]! * d2[1]!) / Math.hypot(d1[0]!, d1[1]!) / Math.hypot(d2[0]!, d2[1]!))));
    // Each corner's two tangent lengths (r + t/2) tan(θ/2) are in the straight runs; the arc replaces them.
    total += th * (r + K * t) - 2 * (r + t / 2) * Math.tan(th / 2);
  }
  return total;
}
