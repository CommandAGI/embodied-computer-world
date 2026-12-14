// crash-cart: a KVM crash cart in the cold aisle (monitor, keyboard, laptop, console cable). Built by ./service.tsx.
import { Parts } from "./dc-kit.tsx";
import { crashCart } from "./service.tsx";

const p = new Parts();
crashCart(p);

export default () => <part name="KVM crash cart">{p.els}</part>;
