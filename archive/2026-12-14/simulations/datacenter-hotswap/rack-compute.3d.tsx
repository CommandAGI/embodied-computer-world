// rack-compute: a 42U compute cabinet: 2U and 1U servers, 4U accelerator servers, its switch and patch panel, closed. Built by ./rack.tsx; placed by ./data-hall.3d.tsx.
import { rack } from "./rack.tsx";

const p = rack("compute", 0);

export default () => (
  <part name="42U cabinet (compute)">
    {p.els}
  </part>
);
