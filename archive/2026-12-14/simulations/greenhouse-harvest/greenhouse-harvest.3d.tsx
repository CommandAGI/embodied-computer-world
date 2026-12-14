// greenhouse-harvest: Unitree Z1 mounted on a detailed industrial greenhouse pipe-rail harvest cart beside sunlit
// raised hydro-soil tomato benches. Z1 extends cleanly along a collision-free trajectory to pluck ripe crimson and
// sunset-orange calyx-crowned heirloom tomatoes from arching botanical vine trusses and deposit them gently onto
// dimpled foam liners inside vented polypropylene agricultural harvest crates alongside a stainless digital weigh scale.
import { Parts, rect, R, relief } from "../../factories/library/building/lib/parts.tsx";
import type { Body } from "../../factories/library/building/lib/parts.tsx";
import { M } from "../../factories/kit/materials.tsx";

const gltfUp = (deg: number) => {
  const a = (deg * Math.PI) / 360, s = Math.sin(a), c = Math.cos(a), h = Math.SQRT1_2;
  return [c * h, s * h, s * h, c * h].map((v) => R(v * 1e6) / 1e6);
};

const fix = new Parts();
const CART_GREEN: Body = { material: { preset: "custom", color: "#255e38", metalness: 0.34, roughness: 0.40, clearcoat: 0.28, maps: relief("metal_plate", [800, 800]) } };
const DECK_STEEL: Body = { material: { preset: "custom", color: "#cfd5da", metalness: 0.82, roughness: 0.30, clearcoat: 0.12, maps: relief("metal_plate", [900, 900]) } };
const GALV: Body = { material: M.zinc!.look };
const STEEL: Body = { material: M.anthracite!.look };
const CHROME: Body = { material: M.chrome!.look };
const RUBBER_GRIP: Body = { material: { preset: "custom", color: "#1c1e20", metalness: 0.0, roughness: 0.86 } };
const ESTOP_YELLOW: Body = { material: M.trafficYellow!.look };
const ESTOP_RED: Body = { material: { preset: "custom", color: "#cc221c", metalness: 0.0, roughness: 0.34, clearcoat: 0.35 } };
const STEM_GREEN: Body = { material: { preset: "custom", color: "#345e24", metalness: 0, roughness: 0.72 } };

// ── Industrial Greenhouse Pipe-Rail Harvest Cart riding on twin white heating pipe-rails (y = -480 & -60 mm) ──
// Machined flanged rail wheels + bolted steel wheel yokes + powder-coated dark forest-green tubular frame + gussets
for (const [k, [wx, wy]] of ([[-440, -480], [440, -480], [-440, -60], [440, -60]] as const).entries()) {
  fix.turned(`railWhl${k}`, "Flanged pipe-rail wheel", [wx, wy, 92], [0, 1, 0], [[0, -28], [46, -28], [46, -18], [38, -14], [38, 14], [46, 18], [46, 28], [0, 28]], STEEL);
  fix.prism(`wheelYoke${k}`, "Rail wheel axle yoke", { o: [wx, wy, 92], n: [0, 0, 1], x: [1, 0, 0] }, rect(-32, -34, 32, 34, 3), 52, GALV);
  fix.prism(`cartLeg${k}`, "Harvest cart corner upright", { o: [wx, wy, 140], n: [0, 0, 1], x: [1, 0, 0] }, rect(-20, -20, 20, 20, 3), 585, CART_GREEN);
  // Welded structural corner gusset plates under deck
  fix.prism(`cartGusset${k}`, "Cart corner gusset", { o: [wx + (wx < 0 ? 28 : -28), wy, 682], n: [0, 0, 1], x: [1, 0, 0] }, rect(-24, -14, 24, 14, 2), 42, CART_GREEN);
}
// Lower chassis perimeter frame & cross-braces carrying the detailed 48V LiFePO4 traction battery pack GLB
fix.prism("cartBaseFrame", "Pipe-rail cart lower chassis", { o: [0, -270, 146], n: [0, 0, 1], x: [1, 0, 0] }, rect(-482, -234, 482, 234, 10), 34, CART_GREEN);
fix.prism("cartMidBraceW", "Cart side brace W", { o: [-440, -270, 420], n: [0, 0, 1], x: [1, 0, 0] }, rect(-12, -210, 12, 210, 2), 26, CART_GREEN);
fix.prism("cartMidBraceE", "Cart side brace E", { o: [440, -270, 420], n: [0, 0, 1], x: [1, 0, 0] }, rect(-12, -210, 12, 210, 2), 26, CART_GREEN);

// Brushed stainless-steel upper work deck (matches `cart-deck` Rapier collider top at z = 760 mm!)
fix.prism("cart-deck", "Brushed stainless harvest cart deck", { o: [0, -270, 720], n: [0, 0, 1], x: [1, 0, 0] }, rect(-504, -242, 504, 242, 8), 40, DECK_STEEL);

// Tubular chrome push-handle rails with knurled black rubber grip sleeves & sealed chrome elbow caps (|x| = 510 mm!)
for (const [tag, ex] of ([["W", -510], ["E", 510]] as const)) {
  fix.rod(`pushPostA${tag}`, "Cart push bar post A", [ex, -460, 740], [ex, -460, 990], 12, CHROME);
  fix.rod(`pushPostB${tag}`, "Cart push bar post B", [ex, -80, 740], [ex, -80, 990], 12, CHROME);
  fix.rod(`pushTop${tag}`, "Cart push handle bar", [ex, -460, 990], [ex, -80, 990], 12, CHROME);
  fix.turned(`pushCapA${tag}`, "Handle elbow cap A", [ex, -460, 978], [0, 0, 1], [[0, 0], [12.5, 4], [12.5, 20], [0, 24]], CHROME);
  fix.turned(`pushCapB${tag}`, "Handle elbow cap B", [ex, -80, 978], [0, 0, 1], [[0, 0], [12.5, 4], [12.5, 20], [0, 24]], CHROME);
  fix.rod(`pushGrip${tag}`, "Knurled rubber handle grip", [ex, -390, 990], [ex, -150, 990], 15.5, RUBBER_GRIP);
}
// Industrial yellow/red E-stop mushroom switch pod mounted cleanly on the right push-bar upright
fix.prism("estopBox", "Cart E-stop enclosure", { o: [510, -478, 860], n: [0, 0, 1], x: [1, 0, 0] }, rect(-26, -24, 26, 24, 4), 56, ESTOP_YELLOW);
fix.turned("estopBtn", "E-stop mushroom button", [510, -478, 916], [0, 0, 1], [[0, 0], [11, 0], [11, 10], [19, 12], [19, 22, 3], [0, 22]], ESTOP_RED);

// Low hidden bottom-skirt Rapier containment curbs inside the solid base skirt (z = 760..774 mm) of each vented crate!
// Keeps tomatoes 100% contained inside the vented crate GLBs while leaving ALL upper ventilation slots open & see-through!
for (const [tag, cx] of ([["L", -325], ["R", 325]] as const)) {
  fix.prism(`crate${tag}N`, "Crate base skirt curb N", { o: [cx, -118, 760.2], n: [0, 0, 1], x: [1, 0, 0] }, rect(-116, -5, 116, 5), 14, STEEL);
  fix.prism(`crate${tag}S`, "Crate base skirt curb S", { o: [cx, -362, 760.2], n: [0, 0, 1], x: [1, 0, 0] }, rect(-116, -5, 116, 5), 14, STEEL);
  fix.prism(`crate${tag}W`, "Crate base skirt curb W", { o: [cx - 114, -240, 760.2], n: [0, 0, 1], x: [1, 0, 0] }, rect(-5, -116, 5, 116), 14, STEEL);
  fix.prism(`crate${tag}E`, "Crate base skirt curb E", { o: [cx + 114, -240, 760.2], n: [0, 0, 1], x: [1, 0, 0] }, rect(-5, -116, 5, 116), 14, STEEL);
}

// Microscopic 0.5 mm hidden markers named `truss-pad-1..4` so SceneShapes hides the boxy Rapier fixed collider pads
// (ZERO floating discs when a tomato is picked — only organic arching leafy pedicels from tomato-truss-hero.glb!)
for (const [k, [tx, ty, tz]] of ([
  [-170, 105, 816], [160, 105, 816], [-55, 145, 816], [55, 145, 816],
] as const).entries()) {
  fix.turned(`truss-pad-${k + 1}`, "Hidden truss rest marker", [tx, ty, tz], [0, 0, 1], [[0, 0], [0.6, 0], [0.5, 0.5], [0, 0.5]], STEM_GREEN);
}

export default () => (
  <part name="Controlled-environment greenhouse precision harvesting">
    <externalPart
      id="greenhouse"
      name="Controlled-environment sunlit glasshouse bay"
      fileName="../../factories/library/zones/greenhouse-bay/greenhouse-bay.3d.tsx"
      importer="3d"
      placement={{ position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: 1 }}
      operation="new"
    />
    <externalPart
      id="hero-truss"
      name="Organic arching leafy tomato fruiting truss"
      fileName="../../factories/library/zones/greenhouse-bay/assets/tomato-truss-hero.glb"
      importer="glb"
      placement={{ position: [0, 488, 818], quaternion: gltfUp(0), scale: 1 }}
      operation="new"
    />
    {/* High-detail vented polypropylene agricultural harvest crates with dimpled foam liners & lot labels */}
    <externalPart
      id="cart-crate-L"
      name="Vented green agricultural harvest crate with foam liner"
      fileName="../../factories/library/zones/greenhouse-bay/assets/cart-crate-green.glb"
      importer="glb"
      placement={{ position: [-325, -240, 760], quaternion: gltfUp(0), scale: 1 }}
      operation="new"
    />
    <externalPart
      id="cart-crate-R"
      name="Vented terracotta agricultural harvest crate with foam liner"
      fileName="../../factories/library/zones/greenhouse-bay/assets/cart-crate-terra.glb"
      importer="glb"
      placement={{ position: [325, -240, 760], quaternion: gltfUp(0), scale: 1 }}
      operation="new"
    />
    {/* Waterproof stainless-steel agricultural benchtop weigh scale with backlit LCD readout */}
    <externalPart
      id="cart-scale"
      name="Digital stainless-steel agricultural harvest weigh scale"
      fileName="../../factories/library/zones/greenhouse-bay/assets/harvest-scale.glb"
      importer="glb"
      placement={{ position: [128, -412, 760], quaternion: gltfUp(-14), scale: 0.92 }}
      operation="new"
    />
    {/* Industrial 48V LiFePO4 traction battery pack with corner bumpers, Anderson plug, SOC LEDs & umbilical */}
    <externalPart
      id="cart-battery-pack"
      name="Industrial 48V LiFePO4 cart traction battery module"
      fileName="../../factories/library/zones/greenhouse-bay/assets/cart-battery-pack.glb"
      importer="glb"
      placement={{ position: [0, -270, 180], quaternion: gltfUp(0), scale: 1 }}
      operation="new"
    />
    {fix.els}
    {/* Photorealistic calyx-crowned heirloom tomato meshes bound directly to the 4 dynamic Rapier scene bodies! */}
    <externalPart
      id="tomato-1"
      name="Ripe crimson heirloom tomato 1"
      fileName="../../factories/library/zones/greenhouse-bay/assets/tomato-fruit-red.glb"
      importer="glb"
      placement={{ position: [-170, 105, 844], quaternion: gltfUp(22), scale: 1 }}
      operation="new"
    />
    <externalPart
      id="tomato-2"
      name="Ripe crimson heirloom tomato 2"
      fileName="../../factories/library/zones/greenhouse-bay/assets/tomato-fruit-red.glb"
      importer="glb"
      placement={{ position: [160, 105, 844], quaternion: gltfUp(-48), scale: 1 }}
      operation="new"
    />
    <externalPart
      id="tomato-3"
      name="Sunset-orange heirloom tomato 3"
      fileName="../../factories/library/zones/greenhouse-bay/assets/tomato-fruit-orange.glb"
      importer="glb"
      placement={{ position: [-55, 145, 844], quaternion: gltfUp(115), scale: 1 }}
      operation="new"
    />
    <externalPart
      id="tomato-4"
      name="Ripe crimson heirloom tomato 4"
      fileName="../../factories/library/zones/greenhouse-bay/assets/tomato-fruit-red.glb"
      importer="glb"
      placement={{ position: [55, 145, 844], quaternion: gltfUp(-132), scale: 1 }}
      operation="new"
    />
    <unit
      id="z1"
      name="Unitree Z1 harvesting arm"
      device="../../devices/unitree-z1/definition.tsx"
      domain="mechanical"
      position={[0, -250, 760]}
      rotation={1.5707963}
    />
    <slot
      name="dynamics"
      value={{
        bindings: [
          { feature: "greenhouse/mesh_vine*", solver: "rigid", fixed: true, contacts: false },
          { feature: "greenhouse/mesh_crateTom*", solver: "rigid", fixed: true, contacts: false },
          { feature: "greenhouse/mesh_aisleCrate*", solver: "rigid", fixed: true, contacts: false },
          { feature: "greenhouse/mesh_fertTank*", solver: "rigid", fixed: true, contacts: false },
          { feature: "mesh_hero-truss*", solver: "rigid", fixed: true, contacts: false },
          { feature: "hero-truss", solver: "rigid", fixed: true, contacts: false },
          { feature: "mesh_cart-crate*", solver: "rigid", fixed: true, contacts: false },
          { feature: "cart-crate-L", solver: "rigid", fixed: true, contacts: false },
          { feature: "cart-crate-R", solver: "rigid", fixed: true, contacts: false },
          { feature: "mesh_cart-scale*", solver: "rigid", fixed: true, contacts: false },
          { feature: "cart-scale", solver: "rigid", fixed: true, contacts: false },
          { feature: "mesh_cart-battery-pack*", solver: "rigid", fixed: true, contacts: false },
          { feature: "cart-battery-pack", solver: "rigid", fixed: true, contacts: false },
          { feature: "*", solver: "rigid", fixed: true },
        ],
      }}
    />
    <slot
      name="description"
      value="Inside a warm golden-hour sunlit commercial Venlo glasshouse with galvanized roof trusses, aluminum glazing mullions, suspended LED grow-light bars, ventilation louvers, climate sensors, and raised cedar-and-galvanized hydro-soil benches, a Unitree Z1 arm on an industrial pipe-rail cart with a 48V LiFePO4 traction battery, stainless weigh scale, and foam-lined vented Euro-style harvest crates cleanly harvests ripe crimson and sunset-orange heirloom tomatoes along a collision-free path."
    />
    <slot
      name="view"
      value={{ camera: { yaw: -1.65, pitch: 0.34, distance: 2550, target: [0, 20, 1050] }, quality: "realistic", backdrop: "grid", walls: false }}
    />
    <slot
      name="scene"
      value={{
        hz: 240,
        record_hz: 30,
        robots: [
          {
            id: "z1",
            device: "../../devices/unitree-z1/definition.tsx",
            at: [0, -0.25, 0.76],
            yaw: 1.5707963,
            joints: {
              joint1: 0,
              joint2: 1.7589,
              joint3: -1.4937,
              joint4: 1.30534,
              joint5: 0,
              joint6: 0,
              jointGripper: -1.51844,
            },
          },
        ],
        policies: [
          {
            id: "tomato-harvester",
            kind: "pick-place",
            robot: "z1",
            hz: 20,
            lookahead: 0.4,
            centered: false,
            repeat: true,
            moves: [
              // Pick ripe crimson tomato 1 from vine truss -> left green foam-lined vented crate (clean clearance over rim!)
              { body: "tomato-1", to: [-0.30, -0.20, 0.788] },
              // Pick ripe crimson tomato 2 from vine truss -> right terracotta foam-lined vented crate
              { body: "tomato-2", to: [0.30, -0.20, 0.788] },
              // Pick sunset-orange heirloom tomato 3 -> left green vented crate
              { body: "tomato-3", to: [-0.35, -0.28, 0.788] },
              // Pick ripe crimson tomato 4 -> right terracotta vented crate
              { body: "tomato-4", to: [0.35, -0.28, 0.788] },
              // Cycle back for continuous loop
              { body: "tomato-1", to: [-0.17, 0.105, 0.844] },
              { body: "tomato-2", to: [0.16, 0.105, 0.844] },
              { body: "tomato-3", to: [-0.055, 0.145, 0.844] },
              { body: "tomato-4", to: [0.055, 0.145, 0.844] },
            ],
          },
        ],
        bodies: [
          { id: "ground", shape: { type: "box", hx: 4.4, hy: 3.6, hz: 0.1 }, at: [0, 0, -0.105], type: "fixed", friction: 0.85, color: [0.6, 0.59, 0.56] },
          // Rolling greenhouse pipe-rail cart deck collider (top at z = 0.760 m)
          { id: "cart-deck", shape: { type: "box", hx: 0.5, hy: 0.24, hz: 0.02 }, at: [0, -0.27, 0.74], type: "fixed", friction: 0.85, color: [0.76, 0.79, 0.81] },
          // Vine truss supports holding the 4 ripe tomatoes cleanly at pick height (top at z = 0.820 m)
          { id: "truss-pad-1", shape: { type: "box", hx: 0.024, hy: 0.024, hz: 0.004 }, at: [-0.17, 0.105, 0.816], type: "fixed", friction: 0.8, color: [0.24, 0.44, 0.17] },
          { id: "truss-pad-2", shape: { type: "box", hx: 0.024, hy: 0.024, hz: 0.004 }, at: [0.16, 0.105, 0.816], type: "fixed", friction: 0.8, color: [0.24, 0.44, 0.17] },
          { id: "truss-pad-3", shape: { type: "box", hx: 0.024, hy: 0.024, hz: 0.004 }, at: [-0.055, 0.145, 0.816], type: "fixed", friction: 0.8, color: [0.24, 0.44, 0.17] },
          { id: "truss-pad-4", shape: { type: "box", hx: 0.024, hy: 0.024, hz: 0.004 }, at: [0.055, 0.145, 0.816], type: "fixed", friction: 0.8, color: [0.24, 0.44, 0.17] },
          // Dynamic ripe hydroponic heirloom tomatoes (oblate cylinders r = 24 mm, height = 46 mm — sit steady & grip cleanly!)
          { id: "tomato-1", shape: { type: "cylinder", r: 0.024, half: 0.023 }, at: [-0.17, 0.105, 0.844], mass: 0.075, friction: 0.9, color: [0.85, 0.12, 0.09] },
          { id: "tomato-2", shape: { type: "cylinder", r: 0.024, half: 0.023 }, at: [0.16, 0.105, 0.844], mass: 0.075, friction: 0.9, color: [0.82, 0.10, 0.08] },
          { id: "tomato-3", shape: { type: "cylinder", r: 0.024, half: 0.023 }, at: [-0.055, 0.145, 0.844], mass: 0.075, friction: 0.9, color: [0.92, 0.36, 0.08] },
          { id: "tomato-4", shape: { type: "cylinder", r: 0.024, half: 0.023 }, at: [0.055, 0.145, 0.844], mass: 0.075, friction: 0.9, color: [0.86, 0.15, 0.10] },
        ],
      }}
    />
  </part>
);
