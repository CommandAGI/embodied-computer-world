// warehouse: a photorealistic industrial logistics floor with selective pallet racking, weathered concrete slab,
// tyre tracks, oil stains, roll-up dock doors, industrial lamps, rolling tool carts, crates, safety cones,
// stacked wooden pallets, a forklift, an AMR, and dynamic boxes for navigation and pick-and-place simulation.
//
// Models placed (CC0-1.0 / CC-BY-4.0):
//   cloud://home/user-commandagi/assets/polyhaven/models/rollershutter_door/1k/rollershutter_door_1k.gltf: Poly Haven, CC0-1.0
//   cloud://home/user-commandagi/assets/polyhaven/models/hanging_industrial_lamp/1k/hanging_industrial_lamp_1k.gltf: Poly Haven, CC0-1.0
//   cloud://home/user-commandagi/assets/polyhaven/models/tool_cart/1k/tool_cart_1k.gltf: Poly Haven, CC0-1.0
//   cloud://home/user-commandagi/assets/polyhaven/models/worn_metal_rack/1k/worn_metal_rack_1k.gltf: Poly Haven, CC0-1.0
//   cloud://home/user-commandagi/assets/polyhaven/models/plastic_crate_02/1k/plastic_crate_02_1k.gltf: Poly Haven, CC0-1.0
//   cloud://home/user-commandagi/assets/polyhaven/models/power_box_01/1k/power_box_01_1k.gltf: Poly Haven, CC0-1.0
//   cloud://home/user-commandagi/assets/polyhaven/models/korean_fire_extinguisher_01/1k/korean_fire_extinguisher_01_1k.gltf: Poly Haven, CC0-1.0
//   cloud://home/user-commandagi/assets/objaverse/000-015/4f38d1e992e94966b6ceb2754cc16a22.glb: "Euro-pallet" by wittybacon, CC-BY-4.0
//   cloud://home/user-commandagi/assets/objaverse/000-109/66b282e65d3b4da8a883ae8579bfb33c.glb: "Traffic Cone" by jamiemcfarlane, CC-BY-4.0
import { block, features, revolve, solid } from "../../factories/kit/solids.tsx";
import { M } from "../../factories/kit/materials.tsx";

const PH = "cloud://home/user-commandagi/assets/polyhaven/models";
const OBJ = "cloud://home/user-commandagi/assets/objaverse";
const Q = (yaw: number): [number, number, number, number] => {
  const k = Math.SQRT1_2, c = Math.cos(yaw / 2), s = Math.sin(yaw / 2);
  const raw = [c * k, s * k, s * k, c * k], n = Math.hypot(...raw) || 1;
  return raw.map((v) => +(v / n).toFixed(7)) as [number, number, number, number];
};

const envBodies = [
  // Weathered hangar concrete slab + rear & side painted block walls
  solid("slab", "Weathered concrete floor", M.concrete, [block([-10000, 10000], [-10000, 10000], [-120, 0])]),
  solid("wall_n", "North warehouse wall", M.plasterWall, [block([-10000, 10000], [6400, 6700], [0, 5200])]),
  solid("wall_w", "West warehouse wall", M.plasterWall, [block([-9800, -9500], [-6600, 6600], [0, 5200])]),
  solid("dado_n", "Concrete crash dado", M.dirtyConcrete, [block([-10000, 10000], [6340, 6400], [0, 1100])]),
  // Safety yellow aisle lane stripes & pallet staging box markings
  solid("lane_lines", "Floor aisle stripes", M.trafficYellow, [
    block([-7800, 7800], [-1350, -1250], [0, 2]),
    block([-7800, 7800], [1250, 1350], [0, 2]),
    block([-2750, -1250], [-650, -580], [0, 2]),
    block([-2750, -1250], [580, 650], [0, 2]),
    block([1250, 2750], [-650, -580], [0, 2]),
    block([1250, 2750], [580, 650], [0, 2]),
  ]),
  // Forklift tyre wear tracks & oil/coolant drips
  solid("tyre_scuffs", "Forklift tyre wear tracks", M.floorWear, [
    block([-7400, 7400], [-520, -240], [0, 1.5]),
    block([-7400, 7400], [240, 520], [0, 1.5]),
  ]),
  solid("oil_drips", "Oil and hydraulic drips", M.oilStain, [
    block([-4800, -3900], [-650, -150], [0, 2], 180),
    block([4200, 5200], [250, 820], [0, 2], 210),
    block([400, 1150], [-1050, -450], [0, 2], 160),
  ]),
  // Safety bollards flanking dock bay and rack ends
  solid("bollards", "Steel rack-end bollards", M.trafficYellow, [
    ...[-4450, 4450].flatMap((x) => [-2150, 2150].map((y) => revolve([x, y, 0], [0, 0, 1], [[0, 0], [0, 76], [980, 76], [1020, 48], [1035, 0]]))),
  ]),
  // Spill bund pallet with two 208 L oil/coolant drums in the northwest bay
  solid("bund", "Spill containment pallet", M.trafficYellow, [block([-7600, -6300], [4200, 4950], [0, 150], 18)]),
  solid("drum_blue", "208 L hydraulic drum", M.gentianBlue, [revolve([-7250, 4575, 150], [0, 0, 1], [[0, 0], [0, 285], [860, 285], [880, 265], [880, 0]])]),
  solid("drum_red", "208 L solvent drum", M.red, [revolve([-6620, 4575, 150], [0, 0, 1], [[0, 0], [0, 285], [860, 285], [880, 265], [880, 0]])]),
  // Stacked kraft shipping cartons on racks and floor staging
  solid("rack_cartons", "Staged kraft shipping cartons", M.cardboard, [
    block([-3550, -2850], [2350, 2750], [1150, 1620], 4),
    block([-2600, -1980], [2350, 2750], [1150, 1550], 4),
    block([-420, 320], [2320, 2760], [1150, 1680], 4),
    block([2450, 3150], [2340, 2740], [1150, 1600], 4),
    block([-3350, -2680], [-2750, -2340], [1150, 1580], 4),
    block([-220, 480], [-2740, -2320], [1150, 1640], 4),
    block([2380, 3120], [-2750, -2340], [1150, 1610], 4),
    block([-5800, -5220], [3200, 3680], [0, 440], 4),
    block([-5620, -5140], [3260, 3620], [440, 780], 4),
  ]),
];

export default () => (
  <part name="Warehouse">
    {features(envBodies)}
    <unit id="rack-a-0" name="Selective pallet rack A1" device="../../devices/selective-pallet-rack/definition.tsx" position={[-3000, 2500, 0]} rotation={0} />
    <unit id="rack-a-1" name="Selective pallet rack A2" device="../../devices/selective-pallet-rack/definition.tsx" position={[0, 2500, 0]} rotation={0} />
    <unit id="rack-a-2" name="Selective pallet rack A3" device="../../devices/selective-pallet-rack/definition.tsx" position={[3000, 2500, 0]} rotation={0} />
    <unit id="rack-b-0" name="Selective pallet rack B1" device="../../devices/selective-pallet-rack/definition.tsx" position={[-3000, -2500, 0]} rotation={Math.PI} />
    <unit id="rack-b-1" name="Selective pallet rack B2" device="../../devices/selective-pallet-rack/definition.tsx" position={[0, -2500, 0]} rotation={Math.PI} />
    <unit id="rack-b-2" name="Selective pallet rack B3" device="../../devices/selective-pallet-rack/definition.tsx" position={[3000, -2500, 0]} rotation={Math.PI} />
    <unit id="forklift-parked" name="Counterbalance forklift" device="../../devices/generic-forklift/definition.tsx" position={[-6200, -1400, 0]} rotation={0.35} />
    <unit id="amr-bay" name="Autonomous mobile robot" device="../../devices/amr/definition.tsx" position={[5800, 900, 0]} rotation={-2.6} />

    <externalPart id="dock-door-1" name="Roll-up loading door 1" fileName={`${PH}/rollershutter_door/1k/rollershutter_door_1k.gltf`} importer="gltf" placement={{ position: [-3600, 6360, 0], quaternion: Q(0), scale: 1.45 }} operation="new" />
    <externalPart id="dock-door-2" name="Roll-up loading door 2" fileName={`${PH}/rollershutter_door/1k/rollershutter_door_1k.gltf`} importer="gltf" placement={{ position: [3600, 6360, 0], quaternion: Q(0), scale: 1.45 }} operation="new" />
    <externalPart id="lamp-1" name="Industrial pendant lamp 1" fileName={`${PH}/hanging_industrial_lamp/1k/hanging_industrial_lamp_1k.gltf`} importer="gltf" placement={{ position: [-3200, 0, 4400], quaternion: Q(0), scale: 1.4 }} operation="new" />
    <externalPart id="lamp-2" name="Industrial pendant lamp 2" fileName={`${PH}/hanging_industrial_lamp/1k/hanging_industrial_lamp_1k.gltf`} importer="gltf" placement={{ position: [0, 0, 4400], quaternion: Q(0), scale: 1.4 }} operation="new" />
    <externalPart id="lamp-3" name="Industrial pendant lamp 3" fileName={`${PH}/hanging_industrial_lamp/1k/hanging_industrial_lamp_1k.gltf`} importer="gltf" placement={{ position: [3200, 0, 4400], quaternion: Q(0), scale: 1.4 }} operation="new" />
    <externalPart id="tool-cart" name="Rolling mechanic tool cart" fileName={`${PH}/tool_cart/1k/tool_cart_1k.gltf`} importer="gltf" placement={{ position: [5600, -2900, 0], quaternion: Q(-0.65), scale: 1 }} operation="new" />
    <externalPart id="worn-rack" name="Worn parts shelf" fileName={`${PH}/worn_metal_rack/1k/worn_metal_rack_1k.gltf`} importer="gltf" placement={{ position: [-8800, 1200, 0], quaternion: Q(Math.PI / 2), scale: 1 }} operation="new" />
    <externalPart id="power-box" name="Wall breaker cabinet" fileName={`${PH}/power_box_01/1k/power_box_01_1k.gltf`} importer="gltf" placement={{ position: [-9440, -900, 1400], quaternion: Q(Math.PI / 2), scale: 1 }} operation="new" />
    <externalPart id="extinguisher-1" name="Fire extinguisher" fileName={`${PH}/korean_fire_extinguisher_01/1k/korean_fire_extinguisher_01_1k.gltf`} importer="gltf" placement={{ position: [-9100, -1800, 0], quaternion: Q(0.4), scale: 1 }} operation="new" />
    <externalPart id="crate-1" name="Plastic logistics crate 1" fileName={`${PH}/plastic_crate_02/1k/plastic_crate_02_1k.gltf`} importer="gltf" placement={{ position: [4900, 2900, 0], quaternion: Q(0.22), scale: 1 }} operation="new" />
    <externalPart id="crate-2" name="Plastic logistics crate 2" fileName={`${PH}/plastic_crate_02/1k/plastic_crate_02_1k.gltf`} importer="gltf" placement={{ position: [4920, 2880, 310], quaternion: Q(-0.14), scale: 1 }} operation="new" />
    <externalPart id="crate-3" name="Plastic logistics crate 3" fileName={`${PH}/plastic_crate_02/1k/plastic_crate_02_1k.gltf`} importer="gltf" placement={{ position: [-5400, -3300, 0], quaternion: Q(-0.35), scale: 1 }} operation="new" />
    <externalPart id="spare-pallet-1" name="Stacked Euro-pallet 1" fileName={`${OBJ}/000-015/4f38d1e992e94966b6ceb2754cc16a22.glb`} importer="glb" placement={{ position: [6400, 4400, 0], quaternion: Q(0.1), scale: 0.01 }} operation="new" />
    <externalPart id="spare-pallet-2" name="Stacked Euro-pallet 2" fileName={`${OBJ}/000-015/4f38d1e992e94966b6ceb2754cc16a22.glb`} importer="glb" placement={{ position: [6420, 4390, 145], quaternion: Q(-0.07), scale: 0.01 }} operation="new" />
    <externalPart id="cone-1" name="Safety cone 1" fileName={`${OBJ}/000-109/66b282e65d3b4da8a883ae8579bfb33c.glb`} importer="glb" placement={{ position: [-4700, 1450, 0], quaternion: Q(0.4), scale: 0.0085 }} operation="new" />
    <externalPart id="cone-2" name="Safety cone 2" fileName={`${OBJ}/000-109/66b282e65d3b4da8a883ae8579bfb33c.glb`} importer="glb" placement={{ position: [4650, -1450, 0], quaternion: Q(1.9), scale: 0.0085 }} operation="new" />

    <slot
      name="description"
      value="A lived-in industrial logistics warehouse: two rows of selective pallet racking, weathered concrete slab with tyre tracks and oil stains, roll-up dock doors, forklift, AMR, spill bund drums, tool cart, crates, cones and pallets of cartons."
    />
    <slot
      name="scene"
      value={{
        hz: 240,
        record_hz: 30,
        bodies: [
          { id: "ground", shape: { type: "box", hx: 10, hy: 10, hz: 0.1 }, at: [0, 0, -0.1], type: "fixed", friction: 0.8, color: [0.32, 0.36, 0.34] },
          { id: "shelf-a-0", shape: { type: "box", hx: 1.2, hy: 0.3, hz: 1 }, at: [-3, 2.5, 1], type: "fixed", friction: 0.7, color: [0.45, 0.5, 0.6] },
          { id: "shelf-a-1", shape: { type: "box", hx: 1.2, hy: 0.3, hz: 1 }, at: [0, 2.5, 1], type: "fixed", friction: 0.7, color: [0.45, 0.5, 0.6] },
          { id: "shelf-a-2", shape: { type: "box", hx: 1.2, hy: 0.3, hz: 1 }, at: [3, 2.5, 1], type: "fixed", friction: 0.7, color: [0.45, 0.5, 0.6] },
          { id: "shelf-b-0", shape: { type: "box", hx: 1.2, hy: 0.3, hz: 1 }, at: [-3, -2.5, 1], type: "fixed", friction: 0.7, color: [0.45, 0.5, 0.6] },
          { id: "shelf-b-1", shape: { type: "box", hx: 1.2, hy: 0.3, hz: 1 }, at: [0, -2.5, 1], type: "fixed", friction: 0.7, color: [0.45, 0.5, 0.6] },
          { id: "shelf-b-2", shape: { type: "box", hx: 1.2, hy: 0.3, hz: 1 }, at: [3, -2.5, 1], type: "fixed", friction: 0.7, color: [0.45, 0.5, 0.6] },
          { id: "pallet-0", shape: { type: "box", hx: 0.6, hy: 0.5, hz: 0.07 }, at: [-2, 0, 0.07], mass: 20, friction: 0.7, color: [0.7, 0.55, 0.35] },
          { id: "pallet-1", shape: { type: "box", hx: 0.6, hy: 0.5, hz: 0.07 }, at: [2, 0, 0.07], mass: 20, friction: 0.7, color: [0.7, 0.55, 0.35] },
          { id: "box-0-0", shape: { type: "box", hx: 0.2, hy: 0.2, hz: 0.2 }, at: [-2.25, -0.2, 0.34], mass: 3, friction: 0.7, color: [0.74, 0.56, 0.38] },
          { id: "box-0-1", shape: { type: "box", hx: 0.2, hy: 0.2, hz: 0.2 }, at: [-1.75, -0.2, 0.34], mass: 3, friction: 0.7, color: [0.72, 0.54, 0.36] },
          { id: "box-0-2", shape: { type: "box", hx: 0.2, hy: 0.2, hz: 0.2 }, at: [-2.25, 0.2, 0.34], mass: 3, friction: 0.7, color: [0.76, 0.58, 0.4] },
          { id: "box-0-3", shape: { type: "box", hx: 0.2, hy: 0.2, hz: 0.2 }, at: [-1.75, 0.2, 0.34], mass: 3, friction: 0.7, color: [0.7, 0.52, 0.34] },
          { id: "box-1-0", shape: { type: "box", hx: 0.2, hy: 0.2, hz: 0.2 }, at: [1.75, -0.2, 0.34], mass: 3, friction: 0.7, color: [0.74, 0.56, 0.38] },
          { id: "box-1-1", shape: { type: "box", hx: 0.2, hy: 0.2, hz: 0.2 }, at: [2.25, -0.2, 0.34], mass: 3, friction: 0.7, color: [0.72, 0.54, 0.36] },
          { id: "box-1-2", shape: { type: "box", hx: 0.2, hy: 0.2, hz: 0.2 }, at: [1.75, 0.2, 0.34], mass: 3, friction: 0.7, color: [0.76, 0.58, 0.4] },
          { id: "box-1-3", shape: { type: "box", hx: 0.2, hy: 0.2, hz: 0.2 }, at: [2.25, 0.2, 0.34], mass: 3, friction: 0.7, color: [0.7, 0.52, 0.34] },
        ],
      }}
    />
  </part>
);
