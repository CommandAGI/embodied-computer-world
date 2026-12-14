// ender3-print-shop: four Creality Ender-3 V3 SE printers on the machine bench of the library's maker space
// (../../factories/library/zones/maker-space/). A design in code: the units it places and the scene the simulator
// steps (docs/formats.md § a 3D document's units). Its runs are simulated: a printer's G-code channel opened here is
// its simulated controller, whose moves drive the printer's X, Y and Z joints in the scene (docs/devices.md § motion
// from records). No run of it is evidence of a real printer.
import { BENCH } from "../../factories/library/zones/maker-space/maker-space.3d.tsx";

const DEVICE = "../../devices/creality-ender3-v3-se/definition.tsx";
// Each printer has its material rack fitted, a spool on it (the unit's inputs). The scene's robot is the same machine in
// physics: its frame is bolted down, so the rack and the spool add nothing to what its axes carry.
// Each printer's origin: the bed's centre line on x, 280 mm in from the bench's front edge, so the bed stays over the
// work surface at both ends of Y (251 mm toward the front, 203 mm toward the wall).
const PRINTERS = [-950, -330, 290, 910].map((x, i) => ({ id: `printer-${i + 1}`, name: `Ender-3 V3 SE / ${String(i + 1).padStart(2, "0")}`, at: [x, BENCH.y[0] + 280, BENCH.top] }));
const m = (v: number) => Math.round(v) / 1000;

export default () => (
  <part name="Ender-3 print shop">
    {PRINTERS.map((p) => <unit key={p.id} id={p.id} name={p.name} device={DEVICE} domain="mechanical" position={p.at} rotation={0} inputs={{ rack_fitted: 1 }} />)}
    <externalPart id="room" name="Maker space" fileName="../../factories/library/zones/maker-space/maker-space.3d.tsx" importer="3d" placement={{ position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: 1 }} operation="new" />
    <slot name="description" value="Four Ender-3 V3 SE printers on a maker space's bench. Open a printer's G-code channel and send it a program: its simulated controller moves the head, the bed and the gantry, and the run records every position. A simulation, never a record of a real printer." />
    <slot name="view" value={{ camera: { yaw: -1.95, pitch: 0.3, distance: 2600, target: [-20, BENCH.y[0] + 280, BENCH.top + 260] }, quality: "realistic", walls: false, backdrop: "studio", selected: "printer-2" }} />
    <slot name="scene" value={{
      hz: 240,
      record_hz: 30,
      gravity: [0, 0, -9.80665],
      robots: PRINTERS.map((p) => ({ id: p.id, device: DEVICE, at: p.at.map(m), joints: { y: 0, z: 0, x: 0 } })),
      bodies: [
        { id: "floor", shape: { type: "box", hx: 2.7, hy: 2.1, hz: 0.05 }, at: [0, 0, -0.05], type: "fixed", friction: 0.8 },
        // the bench under the printers: a collider, never what is drawn (the room draws the casework)
        { id: "bench", shape: { type: "box", hx: m((BENCH.x[1] - BENCH.x[0]) / 2), hy: m((BENCH.y[1] - BENCH.y[0]) / 2), hz: m(BENCH.top / 2) }, at: [m((BENCH.x[0] + BENCH.x[1]) / 2), m((BENCH.y[0] + BENCH.y[1]) / 2), m(BENCH.top / 2)], type: "fixed", friction: 0.8 },
      ],
    }} />
  </part>
);
