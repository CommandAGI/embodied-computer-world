// esd-cart-left: the ESD service cart on the humanoid's left, the spare module on it. Built by ./service.tsx; drawn as the scene body of its id (./datacenter-hotswap.3d.tsx).
import { Parts } from "./dc-kit.tsx";
import { cart } from "./service.tsx";

const p = new Parts();
cart(p, 1);

export default () => <part name="ESD service cart (left)">{p.els}</part>;
