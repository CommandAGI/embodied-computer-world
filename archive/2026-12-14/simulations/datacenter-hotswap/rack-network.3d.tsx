// rack-network: a 42U network cabinet: patch panels patched to their switches through cable managers, a 1U PDU, closed. Built by ./rack.tsx; placed by ./data-hall.3d.tsx.
import { rack } from "./rack.tsx";

const p = rack("network", 0);

export default () => (
  <part name="42U cabinet (network)">
    {p.els}
  </part>
);
