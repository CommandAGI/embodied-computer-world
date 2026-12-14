// cnc-enclosure: the 3018's enclosure on the west bench: 2020 aluminium profiles, clear polycarbonate panels, a
// hinged door, a lit LED strip, the dust hose, the controller box and the emergency stop. Built by ./lab.tsx.
import { Parts } from "../datacenter-hotswap/dc-kit.tsx";
import { enclosure } from "./lab.tsx";

const p = new Parts();
enclosure(p);

export default () => <part name="Desktop CNC enclosure">{p.els}</part>;
