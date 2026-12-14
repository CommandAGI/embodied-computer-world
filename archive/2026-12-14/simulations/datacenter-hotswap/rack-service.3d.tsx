// rack-service: the cabinet being serviced: its front door swung open, unit 19 empty for the slide-out shelf the scene draws. Built by ./rack.tsx; placed by ./data-hall.3d.tsx.
import { rack } from "./rack.tsx";

const p = rack("service", 110);

export default () => (
  <part name="42U cabinet (service)">
    {p.els}
  </part>
);
