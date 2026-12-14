// Labels on the factory machines: a model plate, a warning, a hazard sign, each an SVG file drawn on a thin plate. The
// plate's colour map is the SVG, by its address (so a placement anywhere reads it), and the 3D app decodes an SVG map
// through an image element (3d-design ui/ui/surfaceMaps.ts).
//
// A map repeats from the document's origin along the two axes across the face's normal (world/surface-maps.js), so a
// label is drawn once over its plate when the plate's corner sits on a whole multiple of the label's size on both axes
// (a 300 × 160 mm plate from x = −900, z = 1600). A map's first row lies at the face's lower edge: draw the SVG upside
// down (`<g transform="translate(0 H) scale(1 -1)">`). On a face toward −y or +x the label reads as drawn; on one toward
// +y or −x, mirror it across as well.
import type { Leaf, Material, Solid } from "./solids.tsx";
import { solid } from "./solids.tsx";

/** One label: `svg` the SVG's address (cloud://home/user-commandagi/global/devices/<machine>/decals/<name>.svg), `size` [u, v] mm, `leaf` its plate. */
export const decal = (id: string, name: string, svg: string, size: [number, number], leaf: Leaf): Solid =>
  solid(id, name, { name: `Printed vinyl label: ${name}`, grade: "PVC-FLEX", look: { color: "#ffffff", metalness: 0, roughness: 0.55, clearcoat: 0.3, maps: { color: svg, size } } } as Material, [leaf]);
