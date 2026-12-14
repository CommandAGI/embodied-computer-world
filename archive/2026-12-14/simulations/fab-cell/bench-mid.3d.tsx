// bench-mid: the ESD bench of two printers and the pick-and-place, 1800 × 900 mm, grey laminate under a dissipative
// mat grounded at its corner, its pegboard, shelf, task light and power strip. Built by ./lab.tsx.
import { Parts } from "../datacenter-hotswap/dc-kit.tsx";
import { bench } from "./lab.tsx";

const p = new Parts();
bench(p, { length: 1800, depth: 900, top: "esd", pegboard: true });

export default () => <part name="ESD bench">{p.els}</part>;
