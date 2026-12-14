// rack-storage: a 42U storage cabinet: 4U disk enclosures and 2U servers, its switch and patch panel, closed. Built by ./rack.tsx; placed by ./data-hall.3d.tsx.
import { rack } from "./rack.tsx";

const p = rack("storage", 0);

export default () => (
  <part name="42U cabinet (storage)">
    {p.els}
  </part>
);
