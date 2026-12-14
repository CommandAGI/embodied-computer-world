// module-faulted: the faulted hot-swap module, its fault light pipe lit amber. Built by ./service.tsx; drawn as the scene body of its id (./datacenter-hotswap.3d.tsx).
import { Parts } from "./dc-kit.tsx";
import { module } from "./service.tsx";

const p = new Parts();
module(p, true);

export default () => <part name="Hot-swap NVMe module (faulted)">{p.els}</part>;
