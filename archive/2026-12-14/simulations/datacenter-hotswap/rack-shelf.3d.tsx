// rack-shelf: the serviced cabinet's slide-out shelf, pulled out on its slides. Built by ./service.tsx; drawn as the scene body of its id (./datacenter-hotswap.3d.tsx).
import { Parts } from "./dc-kit.tsx";
import { shelf } from "./service.tsx";

const p = new Parts();
shelf(p);

export default () => <part name="Slide-out rack shelf">{p.els}</part>;
