// bench-props: what lies about the west benches: spools, a dry box, a printed part and its scraper, the printers'
// mains cords to the power strip. In the cell's frame. Built by ./lab.tsx.
import { Parts } from "../datacenter-hotswap/dc-kit.tsx";
import { benchProps } from "./lab.tsx";

const p = new Parts();
benchProps(p);

export default () => <part name="Bench props">{p.els}</part>;
