// The factory machines' materials: how each surface looks (physically based: colour, metalness, roughness, clear coat,
// transmission, a photographed map set where Poly Haven has one) and what it is (its grade, a row of
// global/materials/*.csv, from which a simulation takes density and friction). Colours are the RAL shades these
// machines are sold in (RAL 7035 light grey, 7016 anthracite, 5015 sky blue, 1023 traffic yellow, 2004 pure orange), as
// their makers' photographs show; each RAL value is its published sRGB approximation (ral-farben.de).
import type { Material } from "./solids.tsx";

const PH = "cloud://home/user-commandagi/assets/polyhaven/textures";
/**
 * The texture sets whose roughness is a map of its own (`<set>_rough_1k.jpg`), not the packed occlusion-roughness-metal
 * map (`<set>_arm_1k.jpg`): the Library's Poly Haven mount holds what each set's 1k glTF includes, and these sets'
 * glTFs include `rough` (tests/workbench/fixtures/polyhaven-1k-maps.json). A set named here or not, the map named must
 * be one the mount holds, or every person's view draws the surface without its grain (the console says so).
 */
const SEPARATE_ROUGH = new Set(["concrete_floor_02", "metal_plate", "painted_metal_shutter", "plywood", "white_plaster_02"]);
/** Poly Haven's CC0 texture set `name` at 1k: its colour, OpenGL normal and roughness maps (the packed arm map, or the set's own rough map). */
export const polyhaven = (name: string, size: [number, number]) => ({
  color: `${PH}/${name}/1k/textures/${name}_diff_1k.jpg`,
  normal: `${PH}/${name}/1k/textures/${name}_nor_gl_1k.jpg`,
  roughness: `${PH}/${name}/1k/textures/${name}_${SEPARATE_ROUGH.has(name) ? "rough" : "arm"}_1k.jpg`,
  size,
});
const maps = polyhaven;
/** The same set without its colour photograph: the surface's relief and roughness under the material's own colour. */
export const relief = (name: string, size: [number, number]) => { const { color: _photo, ...rest } = polyhaven(name, size); return rest; };
const paint = (name: string, color: string, grade = "S235JR"): Material => ({ name, grade, look: { color, metalness: 0.15, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3, maps: relief("blue_metal_plate", [1200, 1200]) } });

export const M: Record<string, Material> = {
  // Powder-coated sheet steel: enclosures, frames, guards.
  lightGrey: paint("RAL 7035 light grey powder coat", "#c5c7c4"),
  signalWhite: paint("RAL 9003 signal white powder coat", "#ecece7"),
  cream: paint("RAL 9001 cream powder coat (machine tools of the VF class)", "#e4ddcb"),
  anthracite: paint("RAL 7016 anthracite powder coat", "#383e42"),
  graphite: paint("RAL 9011 graphite black powder coat", "#27292b"),
  skyBlue: paint("RAL 5015 sky blue powder coat", "#2874a6"),
  gentianBlue: paint("RAL 5010 gentian blue powder coat", "#13447c"),
  trafficYellow: paint("RAL 1023 traffic yellow powder coat", "#f0ca00"),
  orange: paint("RAL 2004 pure orange powder coat", "#e75b12"),
  rackOrange: paint("RAL 2001 red orange powder coat (pallet rack beams)", "#c04f25"),
  rackBlue: paint("RAL 5005 signal blue powder coat (pallet rack frames)", "#1e4f8f"),
  green: paint("RAL 6018 yellow green powder coat", "#57a639"),
  red: paint("RAL 3020 traffic red powder coat", "#c1121c"),
  // Machine-tool castings and metrology stone.
  // Machined cast iron is smooth and grey with the grinder's fine marks along the travel, never a tread pattern: a
  // brushed finish along x (the table's long axis) and its highlight drawn out along it, with no photographed map.
  castIron: { name: "Grey cast iron, ground (a table's top, a vise's bed)", grade: "IRON-CAST-GREY", look: { color: "#7a7e81", metalness: 0.85, roughness: 0.32, anisotropy: 0.35, texture: { kind: "brushed", scale: 0.04, depth: 0.003, direction: [1, 0, 0] } } },
  // A surface plate or a machine's table is one block of black granite: lapped to a soft gloss with the stone's own
  // fine grain, never the joints of a tiled floor (Poly Haven's granite_tile is tiles).
  granite: { name: "Black granite, lapped (a surface plate, a measuring machine's table)", grade: "GRANITE-BLACK", look: { color: "#2a2b2d", metalness: 0, roughness: 0.2, clearcoat: 0.5, clearcoatRoughness: 0.12, texture: { kind: "grain", scale: 0.08, depth: 0.004 } } },
  // Bare and coated metals.
  aluminium: { name: "Anodised aluminium extrusion (6061 T6 grade read for its density)", grade: "6061-T6", look: { preset: "anodized-aluminum", color: "#c9ced3", metalness: 0.85, roughness: 0.38, texture: { kind: "brushed", scale: 0.08, depth: 0.004, direction: [1, 0, 0] } } },
  stainless: { name: "Brushed stainless steel 304", grade: "304", look: { preset: "stainless-steel", color: "#c4c8cc", metalness: 0.95, roughness: 0.28, texture: { kind: "brushed", scale: 0.05, depth: 0.003, direction: [1, 0, 0] } } },
  blackAnodised: { name: "Black anodised aluminium (a joint actuator's housing)", grade: "6061-T6", look: { preset: "anodized-aluminum", color: "#2b2d30", metalness: 0.7, roughness: 0.45, texture: { kind: "bead-blast", scale: 0.05, depth: 0.004 } } },
  zinc: { name: "Zinc-plated steel", grade: "S235JR", look: { color: "#b9bfc4", metalness: 0.9, roughness: 0.35 } },
  steel: { name: "Bright steel", grade: "C45", look: { preset: "steel", color: "#a9afb5", metalness: 0.95, roughness: 0.3 } },
  chrome: { name: "Hard chrome", grade: "C45", look: { preset: "chrome", color: "#e3e6e8", metalness: 1, roughness: 0.08 } },
  treadPlate: { name: "Steel tread plate", grade: "S235JR", look: { color: "#8c9399", metalness: 0.85, roughness: 0.42, maps: maps("metal_plate_02", [750, 750]) } },
  weatheredSteel: { name: "Hot-rolled plate steel, weathered", grade: "S235JR", look: { color: "#686e74", metalness: 0.82, roughness: 0.48, maps: relief("metal_plate_02", [900, 900]) } },
  brass: { name: "Brass", grade: "CW614N", look: { preset: "brass", color: "#c9a54a", metalness: 1, roughness: 0.3 } },
  copper: { name: "Copper", grade: "Cu-ETP", look: { preset: "copper", color: "#c27a4a", metalness: 1, roughness: 0.32 } },
  bronze: { name: "Phosphor bronze", grade: "CW614N", look: { color: "#a57943", metalness: 0.94, roughness: 0.34, texture: { kind: "brushed", scale: 0.05, depth: 0.003 } } },
  titanium: { name: "Machined titanium Ti-6Al-4V", grade: "C45", look: { color: "#9ba0a6", metalness: 0.92, roughness: 0.28, anisotropy: 0.4, texture: { kind: "brushed", scale: 0.04, depth: 0.002 } } },
  carbonFibre: { name: "Carbon-fibre composite weave", grade: "ABS", look: { color: "#1c1f22", metalness: 0.15, roughness: 0.36, clearcoat: 0.45, clearcoatRoughness: 0.22, texture: { kind: "grain", scale: 0.12, depth: 0.008 } } },
  silicone: { name: "Translucent high-grip silicone elastomer", grade: "PVC-FLEX", look: { color: "#4e7a9e", metalness: 0, roughness: 0.65, clearcoat: 0.2 } },
  rust: { name: "Oxidised steel patina", grade: "S235JR", look: { color: "#6c432e", metalness: 0.25, roughness: 0.86, maps: relief("concrete_floor_02", [600, 600]) } },
  oilStain: { name: "Shop oil and coolant film", look: { color: "#1e1c19", metalness: 0.05, roughness: 0.14, clearcoat: 0.8, opacity: 0.68 } },
  floorWear: { name: "Shop dust and tyre scuff track", look: { color: "#585650", metalness: 0, roughness: 0.92, opacity: 0.42 } },
  swarf: { name: "Machined aluminium chip swarf", grade: "6061-T6", look: { color: "#b6bcc2", metalness: 0.9, roughness: 0.32, texture: { kind: "grain", scale: 0.2, depth: 0.015 } } },
  rags: { name: "Woven industrial shop towel", look: { color: "#a63a3a", metalness: 0, roughness: 0.95, texture: { kind: "grain", scale: 0.25, depth: 0.008 } } },
  rubberMat: { name: "Anti-fatigue textured rubber mat", look: { color: "#252729", metalness: 0, roughness: 0.88, maps: maps("rubber_tiles", [900, 900]) } },
  // Plastics, rubber, glass, glazing.
  blackPlastic: { name: "Black ABS", grade: "ABS", look: { preset: "abs", color: "#1d1f21", metalness: 0, roughness: 0.55 } },
  greyPlastic: { name: "Grey ABS", grade: "ABS", look: { preset: "abs", color: "#8b9094", metalness: 0, roughness: 0.5 } },
  whitePlastic: { name: "White ABS", grade: "ABS", look: { preset: "abs", color: "#e8e8e3", metalness: 0, roughness: 0.45 } },
  bluePlastic: { name: "Blue polyethylene (totes, bins)", grade: "HDPE", look: { color: "#2a5ea8", metalness: 0, roughness: 0.6 } },
  greyTote: { name: "Grey polyethylene (totes)", grade: "HDPE", look: { color: "#6f767b", metalness: 0, roughness: 0.62 } },
  // The moulded grain of a conductive bin and the calendered grain of a dissipative mat: both read matte, never glossy.
  esdBlack: { name: "Conductive black polypropylene (ESD trays and bins)", grade: "HDPE", look: { color: "#18191a", metalness: 0, roughness: 0.74, texture: { kind: "grain", scale: 0.3, depth: 0.01 } } },
  esdMat: { name: "Two-layer dissipative rubber mat (blue top)", look: { preset: "rubber", color: "#46729f", metalness: 0, roughness: 0.88, texture: { kind: "grain", scale: 0.6, depth: 0.006 } } },
  esdMatGrey: { name: "Two-layer dissipative rubber mat (grey top)", look: { preset: "rubber", color: "#7d8589", metalness: 0, roughness: 0.88, texture: { kind: "grain", scale: 0.6, depth: 0.006 } } },
  esdLaminate: { name: "ESD high-pressure laminate worktop, light grey", grade: "PLYWOOD", look: { color: "#cfd0cb", metalness: 0, roughness: 0.55, clearcoat: 0.15, texture: { kind: "grain", scale: 0.4, depth: 0.004 } } },
  edgeBand: { name: "Black PVC edge band", grade: "PVC-FLEX", look: { color: "#202122", metalness: 0, roughness: 0.45 } },
  rubber: { name: "Black rubber", look: { preset: "rubber", color: "#1b1b1c", metalness: 0, roughness: 0.9 } },
  belt: { name: "Black PVC conveyor belt", grade: "PVC-FLEX", look: { color: "#202224", metalness: 0, roughness: 0.75 } },
  greenBelt: { name: "Green PVC conveyor belt", grade: "PVC-FLEX", look: { color: "#2f6b43", metalness: 0, roughness: 0.7 } },
  polyurethane: { name: "Polyurethane tread", look: { preset: "rubber", color: "#d9a41c", metalness: 0, roughness: 0.6 } },
  window: { name: "Clear polycarbonate glazing", grade: "PC", look: { preset: "pc", color: "#dfe9ef", metalness: 0, roughness: 0.05, transmission: 0.88, opacity: 0.35, ior: 1.58, thickness: 6 } },
  tintedWindow: { name: "Smoked polycarbonate glazing", grade: "PC", look: { preset: "pc", color: "#55606a", metalness: 0, roughness: 0.06, transmission: 0.6, opacity: 0.55, ior: 1.58, thickness: 6 } },
  glass: { name: "Float glass", grade: "GLASS-COMMON", look: { preset: "glass", color: "#e8f0f2", metalness: 0, roughness: 0.02, transmission: 0.92, opacity: 0.3, ior: 1.52, thickness: 4 } },
  // A lit screen shows an HMI's status rows (maps/hmi-screen.svg: synthetic and static, no machine's state), one map
  // every screen shares, so it costs one texture; without it a screen in the 3D view was a black pane.
  screen: { name: "Touch screen (lit, synthetic HMI)", look: { color: "#ffffff", metalness: 0, roughness: 0.15, clearcoat: 1, emissive: "#0e2233", emissiveIntensity: 0.4, maps: { color: "cloud://home/user-commandagi/global/factories/kit/maps/hmi-screen.svg", size: [410, 130] } } },
  screenOff: { name: "Display glass (dark)", look: { color: "#0b0d0f", metalness: 0.3, roughness: 0.08, clearcoat: 1 } },
  ledGreen: { name: "Green lens", grade: "PC", look: { color: "#2ecc40", metalness: 0, roughness: 0.2, emissive: "#2ecc40", emissiveIntensity: 0.4, opacity: 0.85 } },
  ledAmber: { name: "Amber lens", grade: "PC", look: { color: "#ffb300", metalness: 0, roughness: 0.2, emissive: "#ffb300", emissiveIntensity: 0.15, opacity: 0.85 } },
  ledRed: { name: "Red lens", grade: "PC", look: { color: "#e2231a", metalness: 0, roughness: 0.2, emissive: "#e2231a", emissiveIntensity: 0.1, opacity: 0.85 } },
  ledBlue: { name: "Blue lens", grade: "PC", look: { color: "#1f6fe0", metalness: 0, roughness: 0.2, emissive: "#1f6fe0", emissiveIntensity: 0.1, opacity: 0.85 } },
  heaterGlow: { name: "Heater panel (hot)", look: { color: "#3a2418", metalness: 0.4, roughness: 0.6, emissive: "#ff5a1f", emissiveIntensity: 0.35 } },
  // Boards, parts, wood, paper.
  pcbGreen: { name: "FR-4 board, green solder mask", look: { preset: "pcb", color: "#1f6b3a", metalness: 0.1, roughness: 0.35, clearcoat: 0.6 } },
  pcbBlack: { name: "FR-4 board, black solder mask", look: { preset: "pcb", color: "#16181a", metalness: 0.1, roughness: 0.35, clearcoat: 0.6 } },
  // A pallet's fresh pine is pale and knotty: Poly Haven's hinoki planks are that colour, their boards about a pallet
  // board's width at this size; a tint only darkens a photograph, so the plywood photograph read as stained wood.
  pine: { name: "Kiln-dried pine (pallet timber)", grade: "PINE-SCOTS", look: { color: "#fff8ee", metalness: 0, roughness: 0.85, maps: maps("hinoki_planks", [1200, 1200]) } },
  plywood: { name: "Birch plywood", grade: "PLYWOOD", look: { color: "#d8c09a", metalness: 0, roughness: 0.75, maps: maps("plywood", [1200, 1200]) } },
  cardboard: { name: "Corrugated board (kraft)", look: { color: "#bf9163", metalness: 0, roughness: 0.88, maps: { color: "cloud://home/user-commandagi/global/factories/kit/maps/kraft.svg", size: [420, 420] } } },
  stretchWrap: { name: "Cast LLDPE stretch film, 80 gauge (a unit load's wrap)", look: { color: "#e6ecef", metalness: 0, roughness: 0.2, opacity: 0.38, clearcoat: 0.7 } },
  kraftTape: { name: "Brown packing tape", look: { color: "#9a6a3a", metalness: 0, roughness: 0.35, clearcoat: 0.5 } },
  label: { name: "Thermal label stock", look: { color: "#f4f2ea", metalness: 0, roughness: 0.6 } },
  hazard: { name: "Yellow and black hazard tape", look: { color: "#e8c100", metalness: 0, roughness: 0.5 } },
  concrete: { name: "Weathered factory slab concrete", grade: "CONCRETE-DENSE", look: { color: "#a4a199", metalness: 0, roughness: 0.84, maps: maps("hangar_concrete_floor", [3000, 3000]) } },
  dirtyConcrete: { name: "Aged poured concrete slab", grade: "CONCRETE-DENSE", look: { color: "#928f88", metalness: 0, roughness: 0.92, maps: maps("concrete_floor_02", [2200, 2200]) } },
  plasterWall: { name: "Painted concrete block wall", grade: "CONCRETE-DENSE", look: { color: "#d6d5cf", metalness: 0, roughness: 0.85, maps: maps("painted_plaster_wall", [2400, 2400]) } },
  dockDoor: { name: "Painted steel sectional door", grade: "S235JR", look: { color: "#c9ccc8", metalness: 0.3, roughness: 0.45, maps: maps("painted_metal_shutter", [1000, 1000]) } },
  dockSeal: { name: "Black vinyl-coated dock seal", look: { color: "#1c1d1f", metalness: 0, roughness: 0.7 } },
  trailerSkin: { name: "Aluminium trailer skin, white", grade: "5052-H32", look: { color: "#eef0ee", metalness: 0.35, roughness: 0.35, clearcoat: 0.4 } },
  tyre: { name: "Tyre rubber", look: { preset: "rubber", color: "#151516", metalness: 0, roughness: 0.95 } },
  cable: { name: "Grey PVC cable jacket", grade: "PVC-FLEX", look: { color: "#5b6064", metalness: 0, roughness: 0.6 } },
  blackCable: { name: "Black PVC cable jacket", grade: "PVC-FLEX", look: { color: "#1c1d1f", metalness: 0, roughness: 0.5 } },
  greenCord: { name: "Green PVC coiled ground cord", grade: "PVC-FLEX", look: { color: "#2b7a3b", metalness: 0, roughness: 0.45, clearcoat: 0.2 } },
  orangeCable: { name: "Orange PUR cable jacket", grade: "PVC-FLEX", look: { color: "#e36a17", metalness: 0, roughness: 0.55 } },
  airHose: { name: "Blue polyurethane air hose", look: { color: "#2a6fd0", metalness: 0, roughness: 0.4, opacity: 0.9 } },
  solder: { name: "Solder paste and tin", look: { color: "#9aa0a4", metalness: 0.9, roughness: 0.35 } },
  gown: { name: "Polyester cleanroom fabric, white", look: { color: "#f1f3f4", metalness: 0, roughness: 0.8 } },
};
