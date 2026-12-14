// esd-cart-right: the ESD service cart on the humanoid's right, where the faulted module is set down. Built by ./service.tsx; drawn as the scene body of its id (./datacenter-hotswap.3d.tsx).
import { Parts } from "./dc-kit.tsx";
import { cart } from "./service.tsx";

const p = new Parts();
cart(p, -1);

export default () => <part name="ESD service cart (right)">{p.els}</part>;
