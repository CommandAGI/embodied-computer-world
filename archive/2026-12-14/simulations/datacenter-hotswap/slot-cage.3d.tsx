// slot-cage: the top-loading hot-swap cage on the serviced cabinet's shelf, its middle slot the serviced one, the two
// beside it holding modules. Built by ./service.tsx; drawn as the scene body of its id, `slot-base` (./datacenter-hotswap.3d.tsx).
import { Parts } from "./dc-kit.tsx";
import { slots } from "./service.tsx";

const p = new Parts();
slots(p, (y) => y !== 0);

export default () => <part name="Top-loading hot-swap cage">{p.els}</part>;
