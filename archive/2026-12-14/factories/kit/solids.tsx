// The factory machines' solids: dimensioned sketches made into features (an extrude, a revolve, a sweep, a loft), each
// body one solid of one material grade. A machine's model (global/devices/<machine>/model.3d.tsx) and its parts
// (global/factories/kit/parts/*.tsx, the machine's own parts/*.tsx) say what they draw as bodies of these leaves; the
// 3D service builds them with the exact kernel, so an arc is round and a profile's slots are cut. Millimetres; z up.
//
//   rect(cx, cy, w, h, r)          a rectangle centred on (cx, cy) in the sketch's own axes, its corners rounded r
//   corners([[x, y, r?], …])       a closed outline; a corner with r > 0 is a tangent arc, r < 0 a chamfer −r along each side
//   circle(x, y, r)                a whole circle
//   extrude(frame, outer, [w0, w1], holes, draft)
//                                  an outline (less its holes) on the plane `frame` names, from w0 to w1 along its normal
//   revolve(origin, axis, profile) [along, radius] points (a closed outline in the plane through the axis) turned once
//   tube(points, d, bend)          a round section of diameter d swept along straight lines through points, each corner
//                                  bent to radius `bend` (a cable, a hose, a handle, a rail)
//   loft(sections)                 outlines on parallel frames, in order, skinned into one solid (a tote's tapered wall)
//   solid(id, name, material, leaves)
//                                  one body: the first leaf makes it, every later leaf adds to it, or cuts it (`cut(leaf)`)
//   features(bodies)               the document's elements: each leaf's plane, sketch and feature, then each body's look
//
// A frame is { o, u, v }: the plane through o spanned by the unit axes u and v; its normal is u × v. `X(at)`, `Y(at)` and
// `Z(at)` are the planes across each axis through the point `at`, with the sketch's axes in the order (y, z), (z, x)
// and (x, y): so `extrude(Z([0, 0, 900]), rect(…), [0, 20])` is a 20 mm plate whose underside is 900 mm up.

export type V3 = [number, number, number];
export type Frame = { o: V3; u: V3; v: V3 };
export type Loop = { k: "corners"; points: number[][] } | { k: "circle"; c: [number, number]; r: number };
export type Leaf =
  | { k: "extrude"; frame: Frame; outer: Loop; holes: Loop[]; w: [number, number]; draft?: number; cut?: boolean }
  | { k: "revolve"; o: V3; axis: V3; ref: V3; profile: number[][]; cut?: boolean }
  | { k: "tube"; points: V3[]; d: number; bend?: number; cut?: boolean }
  | { k: "loft"; sections: { frame: Frame; loop: Loop }[]; ruled?: boolean; cut?: boolean }
  // A body's first leaf that writes its own elements in its frame (./sheet.tsx: a sheet's blank, forms and bends).
  | { k: "elements"; frame: Frame; emit: (fid: string, name: string, frame: Frame) => unknown[]; cut?: false };
export type Look = { color?: string; metalness?: number; roughness?: number; [k: string]: unknown };
export type Material = { name: string; look: Look; grade?: string };
export type Solid = { id: string; name: string; material: Material; leaves: Leaf[] };

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const clean = (v: number) => { const x = Math.round(v * 1e5) / 1e5; return Object.is(x, -0) ? 0 : x; };
const C = (v: V3): V3 => [clean(v[0]), clean(v[1]), clean(v[2])];
// A plane's normal and x axis are written to 1e-9: rounded to 1e-5 they are not square to each other on a plane of any
// orientation, and the kernel refuses to make a face on it.
const fine = (v: number) => { const x = Math.round(v * 1e9) / 1e9; return Object.is(x, -0) ? 0 : x; };
const D = (v: V3): V3 => [fine(v[0]), fine(v[1]), fine(v[2])];
const along = (o: V3, d: V3, s: number): V3 => [o[0] + d[0] * s, o[1] + d[1] * s, o[2] + d[2] * s];

export const X = (at: V3 = [0, 0, 0]): Frame => ({ o: at, u: [0, 1, 0], v: [0, 0, 1] });
export const Y = (at: V3 = [0, 0, 0]): Frame => ({ o: at, u: [0, 0, 1], v: [1, 0, 0] });
export const Z = (at: V3 = [0, 0, 0]): Frame => ({ o: at, u: [1, 0, 0], v: [0, 1, 0] });
/** A frame of any orientation: u and v unit and square to each other. */
export const frame = (o: V3, u: V3, v: V3): Frame => ({ o, u: unit(u), v: unit(v) });

export const corners = (points: number[][]): Loop => ({ k: "corners", points });
export const circle = (x: number, y: number, r: number): Loop => ({ k: "circle", c: [x, y], r });
/** A rectangle centred on (cx, cy), w along the sketch's x and h along its y, each corner rounded r (one or four). */
export function rect(cx: number, cy: number, w: number, h: number, r: number | number[] = 0): Loop {
  const [a, b, c, d] = Array.isArray(r) ? r : [r, r, r, r], x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
  return corners([[x0, y0, a], [x1, y0, b], [x1, y1, c], [x0, y1, d]]);
}

export const extrude = (f: Frame, outer: Loop, w: [number, number], holes: Loop[] = [], draft = 0): Leaf => ({ k: "extrude", frame: f, outer, holes, w, ...(draft ? { draft } : {}) });
export const revolve = (o: V3, axis: V3, profile: number[][], ref?: V3): Leaf => {
  const a = unit(axis), guess: V3 = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  return { k: "revolve", o, axis: a, ref: ref ?? unit(cross(cross(a, guess), a)), profile };
};
export const tube = (points: V3[], d: number, bend = 0): Leaf => ({ k: "tube", points, d, ...(bend ? { bend } : {}) });
export const loft = (sections: { frame: Frame; loop: Loop }[], ruled = true): Leaf => ({ k: "loft", sections, ruled });
export const cut = (l: Leaf): Leaf => ({ ...l, cut: true });
export const solid = (id: string, name: string, material: Material, leaves: Leaf[]): Solid => ({ id, name, material, leaves });

/** A rounded block between corner ranges: its outline across `axis` (rounded r at the four edges along it). */
export function block(x: [number, number], y: [number, number], z: [number, number], r = 0, axis: "x" | "y" | "z" = "z"): Leaf {
  const c = (a: [number, number]) => (a[0] + a[1]) / 2, s = (a: [number, number]) => a[1] - a[0];
  if (axis === "z") return extrude(Z([0, 0, z[0]]), rect(c(x), c(y), s(x), s(y), r), [0, s(z)]);
  if (axis === "x") return extrude(X([x[0], 0, 0]), rect(c(y), c(z), s(y), s(z), r), [0, s(x)]);
  return extrude(Y([0, y[0], 0]), rect(c(z), c(x), s(z), s(x), r), [0, s(y)]);
}
/** A round bar of diameter d from a to b. */
export function rod(a: V3, b: V3, d: number): Leaf {
  const dir: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...dir), n = unit(dir);
  const u = unit(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n)), v = cross(n, u);
  return extrude({ o: a, u, v }, circle(0, 0, d / 2), [0, len]);
}

// ---- the elements --------------------------------------------------------------------------------------------------
type Piece = { k: "line"; a: number[]; b: number[] } | { k: "arc"; c: number[]; r: number; a: number[]; b: number[]; ccw: boolean } | { k: "circle"; c: number[]; r: number };
const area = (p: number[][]) => p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0);
/** A loop's lines and tangent arcs, counter-clockwise. */
function pieces(loop: Loop): Piece[] {
  if (loop.k === "circle") return [{ k: "circle", c: loop.c, r: loop.r }];
  const P = area(loop.points) < 0 ? loop.points.slice().reverse() : loop.points, n = P.length, out: Piece[] = [];
  const u2 = (v: number[]) => { const l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l]; };
  const turns = P.map((p, i) => {
    const r = p[2] || 0, A = P[(i + n - 1) % n], B = P[(i + 1) % n];
    if (!r) return { a: [p[0], p[1]], b: [p[0], p[1]] } as { a: number[]; b: number[]; c?: number[]; r?: number; ccw?: boolean; cut?: boolean };
    const e1 = u2([p[0] - A[0], p[1] - A[1]]), e2 = u2([B[0] - p[0], B[1] - p[1]]);
    if (r < 0) return { a: [p[0] + e1[0] * r, p[1] + e1[1] * r], b: [p[0] - e2[0] * r, p[1] - e2[1] * r], cut: true };
    const half = Math.acos(Math.max(-1, Math.min(1, -(e1[0] * e2[0] + e1[1] * e2[1])))) / 2, t = r / Math.tan(half);
    if (t > Math.hypot(p[0] - A[0], p[1] - A[1]) + 1e-9 || t > Math.hypot(B[0] - p[0], B[1] - p[1]) + 1e-9)
      throw new Error(`solids: the corner (${p[0]}, ${p[1]}) has no room for a radius of ${r}`);
    const bis = u2([e2[0] - e1[0], e2[1] - e1[1]]), k = r / Math.sin(half);
    return { a: [p[0] - e1[0] * t, p[1] - e1[1] * t], b: [p[0] + e2[0] * t, p[1] + e2[1] * t], c: [p[0] + bis[0] * k, p[1] + bis[1] * k], r, ccw: e1[0] * e2[1] - e1[1] * e2[0] > 0 };
  });
  const apart = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6;
  turns.forEach((t, i) => {
    if (t.c) out.push({ k: "arc", c: t.c, r: t.r as number, a: t.a, b: t.b, ccw: t.ccw as boolean });
    if (t.cut) out.push({ k: "line", a: t.a, b: t.b });
    const next = turns[(i + 1) % n];
    if (apart(t.b, next.a)) out.push({ k: "line", a: t.b, b: next.a });
  });
  return out;
}
/** The sketch's points, lines, arcs and circles of loops, each id prefixed by its loop. */
export function sketchOf(loops: Loop[]) {
  const els: unknown[] = [], pt = new Map<string, string>();
  const point = ([x, y]: number[]) => {
    const key = `${clean(x)},${clean(y)}`;
    if (!pt.has(key)) { const id = `p${pt.size}`; pt.set(key, id); els.push(<point key={id} id={id} x={clean(x)} y={clean(y)} />); }
    return pt.get(key) as string;
  };
  loops.forEach((loop, j) => pieces(loop).forEach((s, i) => {
    const id = `${j ? `h${j}` : "o"}${i}`;
    if (s.k === "line") els.push(<line key={id} id={id} a={point(s.a)} b={point(s.b)} />);
    else if (s.k === "circle") els.push(<circle key={id} id={id} center={point(s.c)} radius={clean(s.r)} />);
    else { const [a, b] = s.ccw ? [s.a, s.b] : [s.b, s.a]; els.push(<arc key={id} id={id} center={point(s.c)} start={point(a)} end={point(b)} radius={clean(s.r)} />); }
  }));
  return els;
}
export const planeEl = (id: string, name: string, f: Frame, shift = 0) =>
  <plane key={id} id={id} name={name} origin={C(along(f.o, cross(f.u, f.v), shift))} normal={D(cross(f.u, f.v))} xAxis={D(f.u)} />;

/** The elements of the bodies: every leaf's plane, sketch and feature in order, then each body's name, look and grade. */
export function features(bodies: Solid[]) {
  const out: unknown[] = [], seen = new Set<string>();
  for (const b of bodies) {
    if (seen.has(b.id)) throw new Error(`solids: two bodies are named ${b.id}`);
    seen.add(b.id);
    b.leaves.forEach((leaf, i) => {
      const fid = i ? `${b.id}-${i + 1}` : b.id, op = i === 0 ? "new" : leaf.cut ? "cut" : "add";
      const common = { key: fid, id: fid, name: i ? `${b.name}: ${op === "cut" ? "cut" : "add"} ${i}` : b.name, operation: op, ...(i ? { consumes: [b.id] } : {}) };
      if (i === 0 && leaf.cut) throw new Error(`solids: ${b.id} starts with a cut`);
      if (leaf.k === "elements") {
        if (i !== 0) throw new Error(`solids: ${b.id}'s sheet is not its first leaf`);
        out.push(...leaf.emit(fid, b.name, leaf.frame));
      } else if (leaf.k === "extrude") {
        const plane = `${fid}-plane`, sketch = `${fid}-sketch`;
        out.push(planeEl(plane, `${b.name}: plane ${i + 1}`, leaf.frame, leaf.w[0]));
        out.push(<sketch key={sketch} id={sketch} name={`${b.name}: outline ${i + 1}`} plane={{ type: "datum", plane }}>{sketchOf([leaf.outer, ...leaf.holes])}</sketch>);
        out.push(<extrude {...common} profile={{ sketch }} distance={clean(leaf.w[1] - leaf.w[0])} {...(leaf.draft ? { draftAngle: leaf.draft } : {})} />);
      } else if (leaf.k === "revolve") {
        const plane = `${fid}-plane`, sketch = `${fid}-sketch`, n = leaf.profile.length;
        // The plane through the axis: its x is the axis, its y the radius (`ref`). The axis's second point is taken from the
        // same rounded numbers as the plane, so a profile edge on the axis lies on it exactly (OCCT refuses one a hair off).
        out.push(<plane key={plane} id={plane} name={`${b.name}: plane ${i + 1}`} origin={C(leaf.o)} normal={C(cross(leaf.axis, leaf.ref))} xAxis={C(leaf.axis)} />);
        out.push(<sketch key={sketch} id={sketch} name={`${b.name}: section ${i + 1}`} plane={{ type: "datum", plane }}>{sketchOf([corners(leaf.profile)])}</sketch>);
        void n;
        out.push(<revolve {...common} profile={{ sketch }} axis={{ type: "points", a: C(leaf.o), b: along(C(leaf.o), C(leaf.axis), 100) }} angle={2 * Math.PI} />);
      } else if (leaf.k === "tube") {
        const curve = `${fid}-path`, sketch = `${fid}-section`;
        out.push(<curve key={curve} id={curve} name={`${b.name}: path ${i + 1}`} kind="polyline" points={leaf.points.map(C)} {...(leaf.bend ? { bendRadius: leaf.bend } : {})} />);
        out.push(<sketch key={sketch} id={sketch} name={`${b.name}: section ${i + 1}`} plane={{ type: "datum", plane: curve }}><point key="c" id="c" x={0} y={0} /><circle key="s" id="s" center="c" radius={clean(leaf.d / 2)} /></sketch>);
        out.push(<sweep {...common} profile={{ sketch }} path={{ curve }} />);
      } else {
        const profiles = leaf.sections.map((s, j) => {
          const plane = `${fid}-plane-${j + 1}`, sketch = `${fid}-section-${j + 1}`;
          out.push(planeEl(plane, `${b.name}: plane ${i + 1}.${j + 1}`, s.frame));
          out.push(<sketch key={sketch} id={sketch} name={`${b.name}: section ${i + 1}.${j + 1}`} plane={{ type: "datum", plane }}>{sketchOf([s.loop])}</sketch>);
          return { sketch };
        });
        out.push(<loft {...common} profiles={profiles} ruled={leaf.ruled ?? true} />);
      }
    });
  }
  for (const b of bodies)
    out.push(<body key={`look-${b.id}`} id={b.id} name={b.name} material={b.material.look} {...(b.material.grade ? { engineering: { material: b.material.grade } } : {})} />);
  return out;
}

// ---- placing parts ------------------------------------------------------------------------------------------------
/** A point turned by `yaw` (radians about z) and moved by `at`: where a part's own point lands in its host's frame. */
export const place = (at: V3, yaw = 0) => (p: V3): V3 => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [at[0] + c * p[0] - s * p[1], at[1] + s * p[0] + c * p[1], at[2] + p[2]];
};
/** A direction turned by `yaw`. */
export const turnDir = (yaw = 0) => (d: V3): V3 => { const c = Math.cos(yaw), s = Math.sin(yaw); return [c * d[0] - s * d[1], s * d[0] + c * d[1], d[2]]; };
/** A leaf moved by `at` and turned by `yaw` about z (a part drawn at its own origin, placed in its host). */
export function moved(l: Leaf, at: V3, yaw = 0): Leaf {
  const P = place(at, yaw), D = turnDir(yaw), F = (f: Frame): Frame => ({ o: P(f.o), u: D(f.u), v: D(f.v) });
  if (l.k === "extrude" || l.k === "elements") return { ...l, frame: F(l.frame) };
  if (l.k === "revolve") return { ...l, o: P(l.o), axis: D(l.axis), ref: D(l.ref) };
  if (l.k === "tube") return { ...l, points: l.points.map(P) };
  return { ...l, sections: l.sections.map((s) => ({ ...s, frame: F(s.frame) })) };
}
/** Bodies moved by `at`, turned by `yaw`, each id prefixed `<prefix>_` (and its name `<label> <name>`). */
export const placed = (bodies: Solid[], prefix: string, at: V3, yaw = 0, label = ""): Solid[] =>
  bodies.map((b) => ({ ...b, id: `${prefix}_${b.id}`, name: label ? `${label} ${b.name}` : b.name, leaves: b.leaves.map((l) => moved(l, at, yaw)) }));
