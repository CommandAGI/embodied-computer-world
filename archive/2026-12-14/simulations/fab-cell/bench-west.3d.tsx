// bench-west: the fabrication bench the 3018 and two printers stand on, 1800 × 900 mm, laminated beech top, its
// pegboard of hand tools, shelf, task light and power strip. Built by ./lab.tsx.
import { Parts } from "../datacenter-hotswap/dc-kit.tsx";
import { bench } from "./lab.tsx";

const p = new Parts();
bench(p, { length: 1800, depth: 900, top: "beech", pegboard: true });

export default () => <part name="Fabrication bench (beech top)">{p.els}</part>;
