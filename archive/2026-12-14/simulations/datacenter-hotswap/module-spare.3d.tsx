// module-spare: the spare hot-swap module that replaces it. Built by ./service.tsx; drawn as the scene body of its id (./datacenter-hotswap.3d.tsx).
import { Parts } from "./dc-kit.tsx";
import { module } from "./service.tsx";

const p = new Parts();
module(p, false);

export default () => <part name="Hot-swap NVMe module (spare)">{p.els}</part>;
