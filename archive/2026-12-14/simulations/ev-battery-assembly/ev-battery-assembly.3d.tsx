// ev-battery-assembly: dual-arm Franka Research 3 + Unitree Z1 collaborating across a machined aluminum EV battery
// pack assembly fixture. Franka FR3 lowers blue prismatic LiFePO4 battery modules into the pack chassis while Unitree
// Z1 picks and seats vivid orange high-voltage copper busbars across the module terminals.
import { Parts, rect } from "../../factories/library/building/lib/parts.tsx";
import type { Body } from "../../factories/library/building/lib/parts.tsx";
import { M } from "../../factories/kit/materials.tsx";

const fix = new Parts();
const STEEL: Body = { material: M.anthracite!.look };
const FOOT: Body = { material: M.rubber!.look };
const ALUM: Body = { material: M.aluminium!.look };
const STAINLESS: Body = { material: M.stainless!.look };
const GRAPHITE: Body = { material: M.graphite!.look };
const CELL_BLUE: Body = { material: { preset: "custom", color: "#1559bd", metalness: 0.36, roughness: 0.32, clearcoat: 0.25 } };
const COPPER: Body = { material: M.copper!.look };
const HV_ORANGE: Body = { material: { preset: "custom", color: "#ff5a0a", metalness: 0.08, roughness: 0.34, clearcoat: 0.3 } };
const THERMAL_PINK: Body = { material: { preset: "custom", color: "#d67a98", metalness: 0, roughness: 0.6 } };
const ESD_MAT: Body = { material: M.esdMat!.look };

// Heavy-duty EV battery pack assembly table legs & under-bench shelf (strictly below z = 710 mm)
for (const [k, [lx, ly]] of ([[-1080, -250], [1080, -250], [-1080, 480], [1080, 480], [0, -250], [0, 480]] as const).entries()) {
  fix.prism(`evLeg${k}`, "Assembly fixture steel leg", { o: [lx, ly, 16], n: [0, 0, 1], x: [1, 0, 0] }, rect(-32, -32, 32, 32, 4), 694, STEEL);
  fix.prism(`evFoot${k}`, "Leveling pad", { o: [lx, ly, 0], n: [0, 0, 1], x: [1, 0, 0] }, rect(-44, -44, 44, 44, 8), 16, FOOT);
}
fix.prism("evRailF", "Bench front frame rail", { o: [-1080, -250, 648], n: [1, 0, 0], x: [0, 1, 0] }, rect(-24, 0, 24, 62), 2160, STEEL);
fix.prism("evRailB", "Bench rear frame rail", { o: [-1080, 480, 648], n: [1, 0, 0], x: [0, 1, 0] }, rect(-24, 0, 24, 62), 2160, STEEL);
fix.prism("evShelf", "Under-bench module shelf", { o: [0, 115, 190], n: [0, 0, 1], x: [1, 0, 0] }, rect(-1050, -340, 1050, 340, 8), 24, STAINLESS);
// Orange HV safety warning strip along front edge of bench
fix.prism("evBenchEdge", "Benchfront HV orange safety lip", { o: [0, -335, 712], n: [0, -1, 0], x: [1, 0, 0] }, rect(-1140, 0, 1140, 48, 3), 10, HV_ORANGE);

// Machined aluminum EV battery pack chassis housing (x = -290..+320 mm, y = -165..+95 mm, walls clear of drop slots!)
// Base cooling plate with pink thermal interface pad underneath cell slots (z = 760..762 mm, thin visual film)
fix.prism("packThermalPad", "Pink thermal gap pad liner", { o: [15, -35, 760.3], n: [0, 0, 1], x: [1, 0, 0] }, rect(-265, -92, 265, 92, 6), 1.5, THERMAL_PINK);
// Outer machined aluminum extrusion rails framing the battery pack tray (strictly outside drop zones)
fix.prism("packWallN", "EV pack aluminum wall N", { o: [15, 82, 760], n: [0, 0, 1], x: [1, 0, 0] }, rect(-295, -16, 295, 16, 4), 68, ALUM);
fix.prism("packWallS", "EV pack aluminum wall S", { o: [15, -152, 760], n: [0, 0, 1], x: [1, 0, 0] }, rect(-295, -16, 295, 16, 4), 68, ALUM);
fix.prism("packWallW", "EV pack aluminum wall W", { o: [-275, -35, 760], n: [0, 0, 1], x: [1, 0, 0] }, rect(-18, -110, 18, 110, 4), 68, ALUM);
fix.prism("packWallE", "EV pack aluminum wall E", { o: [305, -35, 760], n: [0, 0, 1], x: [1, 0, 0] }, rect(-18, -110, 18, 110, 4), 68, ALUM);
// Coolant inlet/outlet manifolds & HV orange BMS harness pigtail on the far ends of the pack frame
fix.turned("coolantPortA", "Pack glycol cooling port A", [-293, 25, 794], [-1, 0, 0], [[0, 0], [15, 0], [15, 42], [11, 52], [0, 52]], STAINLESS);
fix.turned("coolantPortB", "Pack glycol cooling port B", [-293, -95, 794], [-1, 0, 0], [[0, 0], [15, 0], [15, 42], [11, 52], [0, 52]], STAINLESS);
fix.prism("bmsHeader", "EV pack HV BMS junction box", { o: [358, -35, 760], n: [0, 0, 1], x: [1, 0, 0] }, rect(-36, -68, 36, 68, 6), 62, GRAPHITE);
fix.rod("bmsCableA", "HV orange BMS lead", [394, -55, 790], [455, -140, 772], 9, HV_ORANGE);

// Pre-installed static blue prismatic LiFePO4 battery modules on the right half of the pack (x = +100, +175, +250 mm)
// so Unitree Z1 seats the vivid orange HV copper busbars directly onto their top terminals (top at z = 812 mm)!
for (const [k, mx] of ([95, 168, 242] as const).entries()) {
  fix.prism(`staticCell${k}`, "Installed prismatic LiFePO4 module", { o: [mx, -35, 762], n: [0, 0, 1], x: [1, 0, 0] }, rect(-28, -68, 28, 68, 4), 50, CELL_BLUE);
  fix.prism(`staticCap${k}`, "Cell top insulating cap", { o: [mx, -35, 812], n: [0, 0, 1], x: [1, 0, 0] }, rect(-25, -64, 25, 64, 3), 4, GRAPHITE);
  fix.prism(`staticTermP${k}`, "Cell copper + terminal", { o: [mx, 14, 816], n: [0, 0, 1], x: [1, 0, 0] }, rect(-10, -12, 10, 12, 2), 6, COPPER);
  fix.prism(`staticTermN${k}`, "Cell aluminum - terminal", { o: [mx, -84, 816], n: [0, 0, 1], x: [1, 0, 0] }, rect(-10, -12, 10, 12, 2), 6, ALUM);
}
// Staging ESD mats on far left (cells) and far right (busbars)
fix.prism("leftStageMat", "Cell supply ESD mat", { o: [-760, -75, 760.3], n: [0, 0, 1], x: [1, 0, 0] }, rect(-165, -145, 165, 145, 10), 1.5, ESD_MAT);
fix.prism("rightStageMat", "HV busbar staging ESD mat", { o: [720, -75, 760.3], n: [0, 0, 1], x: [1, 0, 0] }, rect(-155, -145, 155, 145, 10), 1.5, ESD_MAT);
// Spare modules & busbar tools on far periphery (|x| > 940 mm, completely outside robot reach)
fix.prism("spareMod1", "Staged spare LiFePO4 module", { o: [-1020, 40, 760], n: [0, 0, 1], x: [1, 0, 0] }, rect(-28, -68, 28, 68, 4), 54, CELL_BLUE);
fix.prism("spareMod2", "Staged spare LiFePO4 module", { o: [-1020, -110, 760], n: [0, 0, 1], x: [1, 0, 0] }, rect(-28, -68, 28, 68, 4), 54, CELL_BLUE);
fix.prism("vdeTorqueBench", "Insulated 1000V torque driver", { o: [1010, -120, 761], n: [0, 0, 1], x: [0.32, 0.95, 0] }, rect(-110, -14, 110, 14, 6), 22, HV_ORANGE);

export default () => (
  <part name="EV battery pack module and HV busbar assembly">
    <externalPart
      id="bay"
      name="EV battery assembly bay"
      fileName="../../factories/library/zones/ev-battery-bay/ev-battery-bay.3d.tsx"
      importer="3d"
      placement={{ position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: 1 }}
      operation="new"
    />
    {fix.els}
    <unit
      id="franka"
      name="Franka Research 3 (FR3)"
      device="../../devices/franka-research-3/definition.tsx"
      domain="mechanical"
      position={[-520, 340, 760]}
      rotation={-1.5707963}
    />
    <unit
      id="z1"
      name="Unitree Z1 arm"
      device="../../devices/unitree-z1/definition.tsx"
      domain="mechanical"
      position={[440, 310, 760]}
      rotation={-1.5707963}
    />
    <slot
      name="dynamics"
      value={{ bindings: [{ feature: "*", solver: "rigid", fixed: true }] }}
    />
    <slot
      name="description"
      value="Dual-arm Franka Research 3 and Unitree Z1 collaborate across a machined aluminum EV battery-pack assembly fixture: Franka FR3 places blue prismatic LiFePO4 battery modules into the thermal-padded pack chassis while Unitree Z1 picks and seats vivid orange high-voltage copper busbars across the installed cell terminals."
    />
    <slot
      name="view"
      value={{ camera: { yaw: -1.72, pitch: 0.44, distance: 2600, target: [0, 20, 920] }, quality: "realistic", backdrop: "grid", walls: false }}
    />
    <slot
      name="scene"
      value={{
        hz: 240,
        record_hz: 30,
        robots: [
          {
            id: "franka",
            device: "../../devices/franka-research-3/definition.tsx",
            at: [-0.52, 0.34, 0.76],
            yaw: -1.5707963,
            joints: {
              fr3_joint1: 0.00057,
              fr3_joint2: 0.07944,
              fr3_joint3: 0,
              fr3_joint4: -2.53782,
              fr3_joint5: 0,
              fr3_joint6: 2.61781,
              fr3_joint7: 0.78643,
              fr3_finger_joint1: 0.04,
              fr3_finger_joint2: 0.04,
            },
          },
          {
            id: "z1",
            device: "../../devices/unitree-z1/definition.tsx",
            at: [0.44, 0.31, 0.76],
            yaw: -1.5707963,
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
            id: "franka-modules",
            kind: "pick-place",
            robot: "franka",
            hz: 20,
            lookahead: 0.4,
            centered: true,
            align: true,
            repeat: true,
            moves: [
              { body: "cell-mod-1", to: [-0.20, -0.035, 0.787], yaw: 0 },
              { body: "cell-mod-2", to: [-0.11, -0.035, 0.787], yaw: 0 },
              { body: "cell-mod-3", to: [-0.02, -0.035, 0.787], yaw: 0 },
              { body: "cell-mod-1", to: [-0.74, -0.04, 0.787], yaw: 0 },
              { body: "cell-mod-2", to: [-0.64, -0.04, 0.787], yaw: 0 },
              { body: "cell-mod-3", to: [-0.84, -0.04, 0.787], yaw: 0 },
            ],
          },
          {
            id: "z1-busbars",
            kind: "pick-place",
            robot: "z1",
            hz: 20,
            lookahead: 0.4,
            centered: false,
            repeat: true,
            moves: [
              { body: "hv-bus-1", to: [0.13, -0.02, 0.844] },
              { body: "hv-bus-2", to: [0.22, -0.02, 0.844] },
              { body: "hv-bus-1", to: [0.54, -0.06, 0.782] },
              { body: "hv-bus-2", to: [0.54, 0.04, 0.782] },
            ],
          },
        ],
        bodies: [
          { id: "ground", shape: { type: "box", hx: 4.5, hy: 3.5, hz: 0.1 }, at: [0, 0, -0.105], type: "fixed", friction: 0.8, color: [0.55, 0.57, 0.59] },
          { id: "bench", shape: { type: "box", hx: 1.15, hy: 0.45, hz: 0.025 }, at: [0, 0.12, 0.735], type: "fixed", friction: 0.85, color: [0.36, 0.39, 0.43] },
          // Installed right-half battery module top deck collider (supports HV busbar seating at z = 0.822 m)
          { id: "installed-deck", shape: { type: "box", hx: 0.12, hy: 0.072, hz: 0.031 }, at: [0.175, -0.035, 0.791], type: "fixed", friction: 0.85, color: [0.09, 0.35, 0.74] },
          // Dynamic blue prismatic LiFePO4 battery modules (48 × 118 × 52 mm — cleanly gripped across 48 mm width by FR3!)
          { id: "cell-mod-1", shape: { type: "box", hx: 0.024, hy: 0.059, hz: 0.026 }, at: [-0.74, -0.04, 0.787], mass: 0.14, friction: 0.9, color: [0.08, 0.38, 0.84] },
          { id: "cell-mod-2", shape: { type: "box", hx: 0.024, hy: 0.059, hz: 0.026 }, at: [-0.64, -0.04, 0.787], mass: 0.14, friction: 0.9, color: [0.12, 0.44, 0.88] },
          { id: "cell-mod-3", shape: { type: "box", hx: 0.024, hy: 0.059, hz: 0.026 }, at: [-0.84, -0.04, 0.787], mass: 0.14, friction: 0.9, color: [0.07, 0.33, 0.76] },
          // Dynamic vivid orange shrouded HV copper busbars (82 mm along X × 34 mm along Y × 42 mm tall — gripped across Y by Z1!)
          { id: "hv-bus-1", shape: { type: "box", hx: 0.041, hy: 0.017, hz: 0.021 }, at: [0.54, -0.06, 0.782], mass: 0.07, friction: 0.9, color: [0.98, 0.36, 0.04] },
          { id: "hv-bus-2", shape: { type: "box", hx: 0.041, hy: 0.017, hz: 0.021 }, at: [0.54, 0.04, 0.782], mass: 0.07, friction: 0.9, color: [0.96, 0.42, 0.06] },
        ],
      }}
    />
  </part>
);
