// pharmacy-fulfillment: Franka Research 3 operating inside a brushed 316L stainless ISO-5 hospital laminar-flow
// cleanroom hood. FR3 picks labeled amber & clear glass medication vials from a stainless rotary cassette, presents
// each to an illuminated optical barcode verifier, and places them neatly into color-coded patient IV-prep trays.
import { Parts, rect } from "../../factories/library/building/lib/parts.tsx";
import type { Body } from "../../factories/library/building/lib/parts.tsx";
import { M } from "../../factories/kit/materials.tsx";

const fix = new Parts();
const SS316: Body = { material: M.stainless!.look };
const WHITE_PLASTIC: Body = { material: M.whitePlastic!.look };
const GRAPHITE: Body = { material: M.graphite!.look };
const TRAY_BLUE: Body = { material: { preset: "custom", color: "#2174c7", metalness: 0, roughness: 0.46, clearcoat: 0.2 } };
const TRAY_TEAL: Body = { material: { preset: "custom", color: "#19947b", metalness: 0, roughness: 0.46, clearcoat: 0.2 } };
const SCAN_GLOW: Body = { material: { preset: "pc", color: "#5ce6ff", roughness: 0.15, emissive: "#14d8ff", emissiveIntensity: 8 } };
const LASER_RED: Body = { material: { preset: "pc", color: "#ff3344", roughness: 0.15, emissive: "#ff2030", emissiveIntensity: 10 } };
const LABEL: Body = { material: M.label!.look };

// Stainless rotary vial cassette tray frame on left side of laminar hood deck (x = -320 mm, y = -65 mm)
// Built from 4 separate perimeter rails (never a hollow ring/hole whose Rapier convex hull fills the center!)
for (const [k, [ox, oy, hx, hy]] of ([
  [-320, 78, 145, 7], [-320, -208, 145, 7], [-458, -65, 7, 136], [-182, -65, 7, 136],
] as const).entries())
  fix.prism(`cassetteRail${k}`, "Rotary cassette stainless rail", { o: [ox, oy, 760.2], n: [0, 0, 1], x: [1, 0, 0] }, rect(-hx, -hy, hx, hy, 3), 12, SS316);

// Illuminated Optical Barcode Verifier Station at center-front of hood (x = 0 mm, y = -165 mm)
// Flush cyan glass window pad strictly below z = 760 mm + optical scanner reader standing cleanly behind the pad
fix.prism("scanPad", "Optical barcode verifier glass pad", { o: [0, -165, 759.0], n: [0, 0, 1], x: [1, 0, 0] }, rect(-58, -50, 58, 50, 10), 1.0, SCAN_GLOW);
fix.prism("scanFrame", "Barcode scanner housing bezel", { o: [0, -65, 760], n: [0, 0, 1], x: [1, 0, 0] }, rect(-68, -20, 68, 20, 8), 110, WHITE_PLASTIC);
fix.prism("scanLens", "Barcode optical laser window", { o: [0, -86, 816], n: [0, -1, 0], x: [1, 0, 0] }, rect(-42, -16, 42, 16, 4), 4, LASER_RED);
fix.prism("scanScreen", "Verification status indicator", { o: [0, -86, 846], n: [0, -1, 0], x: [1, 0, 0] }, rect(-44, -10, 44, 10, 3), 4, GRAPHITE);

// Color-coded Patient IV-Prep Trays on right side of laminar hood deck — 4 separate walls each so interiors are
// 100% hollow in Rapier rigid-body collision!
for (const [tag, cy, mat] of ([["A", -145, TRAY_BLUE], ["B", 45, TRAY_TEAL]] as const)) {
  fix.prism(`tray${tag}N`, "Patient IV tray rim N", { o: [295, cy + 68, 760.2], n: [0, 0, 1], x: [1, 0, 0] }, rect(-118, -6, 118, 6, 3), 16, mat);
  fix.prism(`tray${tag}S`, "Patient IV tray rim S", { o: [295, cy - 68, 760.2], n: [0, 0, 1], x: [1, 0, 0] }, rect(-118, -6, 118, 6, 3), 16, mat);
  fix.prism(`tray${tag}W`, "Patient IV tray rim W", { o: [183, cy, 760.2], n: [0, 0, 1], x: [1, 0, 0] }, rect(-6, -62, 6, 62, 3), 16, mat);
  fix.prism(`tray${tag}E`, "Patient IV tray rim E", { o: [407, cy, 760.2], n: [0, 0, 1], x: [1, 0, 0] }, rect(-6, -62, 6, 62, 3), 16, mat);
  fix.prism(`tray${tag}Lbl`, "Patient barcode chart tag", { o: [295, cy - 75, 762], n: [0, -1, 0], x: [1, 0, 0] }, rect(-52, 0, 52, 12, 2), 1.5, LABEL);
}

export default () => (
  <part name="Hospital pharmacy sterile vial and IV-tray compounding">
    <externalPart
      id="cleanroom"
      name="ISO-5 hospital pharmacy cleanroom and laminar hood"
      fileName="../../factories/library/zones/pharmacy-hood/pharmacy-hood.3d.tsx"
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
      position={[0, 310, 760]}
      rotation={-1.5707963}
    />
    <slot
      name="dynamics"
      value={{ bindings: [{ feature: "*", solver: "rigid", fixed: true }] }}
    />
    <slot
      name="description"
      value="Inside a brushed 316L stainless ISO-5 hospital laminar-flow cleanroom hood, a Franka Research 3 robot picks amber and clear glass medication vials from a stainless rotary cassette, presents each vial to an optical barcode verifier, and places them neatly into color-coded patient IV-prep trays."
    />
    <slot
      name="view"
      value={{ camera: { yaw: -1.78, pitch: 0.34, distance: 2150, target: [0, 10, 1020] }, quality: "realistic", backdrop: "grid", walls: false }}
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
            at: [0, 0.31, 0.76],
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
        ],
        policies: [
          {
            id: "vial-compounding",
            kind: "pick-place",
            robot: "franka",
            hz: 20,
            lookahead: 0.4,
            centered: true,
            repeat: true,
            moves: [
              // Pick amber vial 1 -> optical barcode verifier -> Patient IV Tray A (blue)
              { body: "vial-amber-1", to: [0.0, -0.165, 0.788] },
              { body: "vial-amber-1", to: [0.24, -0.145, 0.788] },
              // Pick clear aqua biologic vial 1 -> optical barcode verifier -> Patient IV Tray B (teal)
              { body: "vial-clear-1", to: [0.0, -0.165, 0.788] },
              { body: "vial-clear-1", to: [0.24, 0.045, 0.788] },
              // Pick amber vial 2 -> directly into Patient IV Tray A beside vial 1
              { body: "vial-amber-2", to: [0.34, -0.145, 0.788] },
              // Pick gold-amber vial 2 -> into Patient IV Tray B beside vial 1
              { body: "vial-clear-2", to: [0.34, 0.045, 0.788] },
              // Return cycle for endless sterile compounding loop
              { body: "vial-amber-1", to: [-0.32, -0.14, 0.788] },
              { body: "vial-clear-1", to: [-0.24, -0.065, 0.788] },
              { body: "vial-amber-2", to: [-0.32, 0.01, 0.788] },
              { body: "vial-clear-2", to: [-0.40, -0.065, 0.788] },
            ],
          },
        ],
        bodies: [
          { id: "ground", shape: { type: "box", hx: 3.4, hy: 3.1, hz: 0.1 }, at: [0, 0, -0.105], type: "fixed", friction: 0.8, color: [0.83, 0.86, 0.88] },
          // Brushed 316L stainless laminar-flow hood work deck (top at z = 0.760 m)
          { id: "hood-deck", shape: { type: "box", hx: 0.77, hy: 0.44, hz: 0.02 }, at: [0, 0.06, 0.74], type: "fixed", friction: 0.85, color: [0.76, 0.79, 0.82] },
          // Stable wide-base flat-bottom glass medication vials (40 mm diameter × 54 mm tall — zero tipping!)
          { id: "vial-amber-1", shape: { type: "cylinder", r: 0.020, half: 0.027 }, at: [-0.32, -0.14, 0.788], mass: 0.06, friction: 0.9, color: [0.72, 0.34, 0.06] },
          { id: "vial-clear-1", shape: { type: "cylinder", r: 0.020, half: 0.027 }, at: [-0.24, -0.065, 0.788], mass: 0.06, friction: 0.9, color: [0.20, 0.66, 0.90] },
          { id: "vial-amber-2", shape: { type: "cylinder", r: 0.020, half: 0.027 }, at: [-0.32, 0.01, 0.788], mass: 0.06, friction: 0.9, color: [0.78, 0.38, 0.08] },
          { id: "vial-clear-2", shape: { type: "cylinder", r: 0.020, half: 0.027 }, at: [-0.40, -0.065, 0.788], mass: 0.06, friction: 0.9, color: [0.88, 0.68, 0.14] },
        ],
      }}
    />
  </part>
);
