// fab-cell: a 20 ft multi-domain fabrication and wet-lab cell inside an enclosed architectural laboratory room
// (./fab-cell-room.3d.tsx) with grounded ESD/assembly/granite workbenches, 3D printers, desktop 3018 & compact
// vertical CNC mills, PCB pick-and-place, benchtop reflow, stereo microscope, robotic arms, and wet-bench casework.
export default () => (
  <part name="20 ft fab + wet-bench cell">
    {/* Architectural room enclosure: epoxy floor, painted walls, clerestory glazing, T24 ceiling with 12 LED troffers, cable tray, HVAC duct, fume hood, sink, casework & shop props */}
    <externalPart id="room" name="Fab & wet-lab room" fileName="./fab-cell-room.3d.tsx" importer="3d" placement={{ position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: 1 }} operation="new" />

    {/* Grounded fabrication island (y = -200, every worktop at z = 750 mm; ESD mats at z = 752 mm) */}
    <externalPart id="bench-west" name="Fabrication bench (beech top)" fileName="./bench-west.3d.tsx" importer="3d" placement={{ position: [-1850, -200, 0], quaternion: [0, 0, 0, 1], scale: 1 }} operation="new" />
    <externalPart id="bench-props" name="Bench props" fileName="./bench-props.3d.tsx" importer="3d" placement={{ position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: 1 }} operation="new" />
    <externalPart id="bench-mid" name="ESD bench" fileName="./bench-mid.3d.tsx" importer="3d" placement={{ position: [0, -200, 0], quaternion: [0, 0, 0, 1], scale: 1 }} operation="new" />
    <unit id="bench-mech-3" name="Inspection bench east" device="../../devices/granite-inspection-bench/definition.tsx" domain="ee" position={[1850, -200, 0]} rotation={0} inputs={{ length_mm: 1800, depth_mm: 850, height_mm: 750 }} />

    {/* The 3018's enclosure on the west bench, round the machine (./cnc-enclosure.3d.tsx) */}
    <externalPart id="cnc-1-enclosure" name="Desktop CNC enclosure" fileName="./cnc-enclosure.3d.tsx" importer="3d" placement={{ position: [-2380, -250, 752], quaternion: [0, 0, 0, 1], scale: 1 }} operation="new" />

    {/* Bench 1 (west): 3018 CNC milling station + Ender-3 V3 SE printers 01 & 02, clear of tooling plate, flush on ESD mat (z = 752) */}
    <unit id="cnc-1" name="3018 milling station" device="../../devices/cnc-3018-montaj/definition.tsx" domain="mechanical" support="uncommissioned" position={[-2380, -250, 752]} rotation={0} />
    <unit id="printer-1" name="ender-3 v3 se / 01" device="../../devices/creality-ender3-v3-se/definition.tsx" domain="mechanical" support="uncommissioned" position={[-1440, -260, 752]} rotation={0} inputs={{ rack_fitted: 1 }} />
    <unit id="printer-2" name="ender-3 v3 se / 02" device="../../devices/creality-ender3-v3-se/definition.tsx" domain="mechanical" support="uncommissioned" position={[-1060, -260, 752]} rotation={0} inputs={{ rack_fitted: 1 }} />

    {/* Bench 2 (mid): Ender-3 V3 SE printers 03 & 04 + Opulo LumenPnP pick-and-place, flush at z = 752 */}
    <unit id="printer-3" name="ender-3 v3 se / 03" device="../../devices/creality-ender3-v3-se/definition.tsx" domain="mechanical" support="uncommissioned" position={[-640, -260, 752]} rotation={0} inputs={{ rack_fitted: 1 }} />
    <unit id="printer-4" name="ender-3 v3 se / 04" device="../../devices/creality-ender3-v3-se/definition.tsx" domain="mechanical" support="uncommissioned" position={[-140, -260, 752]} rotation={0} inputs={{ rack_fitted: 1 }} />
    <unit id="pnp-1" name="component placement" device="../../devices/opulo-lumenpnp-v4-1-0/definition.tsx" domain="ee" support="manual" position={[470, -230, 752]} rotation={0} />

    {/* Bench 3 (east, granite inspection): benchtop reflow oven, PCB magazine, carrier, soldering station, Unitree Z1 arm, workstation */}
    <unit id="reflow-1" name="benchtop reflow station" device="../../devices/computingthebishop-reflowoven/definition.tsx" domain="ee" support="manual" position={[1160, -260, 750]} rotation={0} />
    <unit id="pcb-stack" name="accepted-board magazine" device="../../devices/thiadmer-pcb-rack-25/definition.tsx" domain="ee" support="manual" position={[1460, -250, 750]} rotation={0} />
    <unit id="carrier-1" name="interchangeable carrier" device="../../devices/board-carrier/definition.tsx" domain="mechanical" position={[1760, -250, 750]} rotation={0} />
    <unit id="solder-1" name="soldering & rework station" device="../../devices/soldering-station/definition.tsx" domain="ee" support="manual" position={[1160, -20, 750]} rotation={0} />
    <unit id="arm-2" name="transport arm B (Unitree Z1)" device="../../devices/unitree-z1/definition.tsx" domain="mechanical" support="manual" position={[2050, -220, 750]} rotation={1.57} />
    <unit id="desk-pc" name="workstation" device="../../devices/generic-computer/definition.tsx" domain="shared" support="uncommissioned" position={[2430, -180, 750]} rotation={-0.25} />

    {/* Floor-standing enclosed compact vertical CNC mill beside bench 1 */}
    <unit id="cnc-2" name="compact vertical CNC mill" device="../../devices/compact-cnc-mill/definition.tsx" domain="mechanical" support="uncommissioned" position={[-3450, -120, 0]} rotation={0.18} />

    {/* Floor-mounted steel robot pedestal + Franka Research 3 transport arm */}
    <unit id="arm-1-pedestal" name="transport arm A pedestal" device="../../devices/generic-robot-pedestal/definition.tsx" domain="mechanical" position={[850, -1120, 0]} rotation={0} />
    <unit id="arm-1" name="transport arm A (Franka FR3)" device="../../devices/franka-research-3/definition.tsx" domain="mechanical" support="manual" position={[850, -1120, 600]} rotation={1.57} />

    {/* Wet-bench & metrology zone between the fab island and north fume-hood wall */}
    <unit id="bio-bench" name="separate wet-lab bench" device="../../devices/esd-workbench/definition.tsx" domain="bio" position={[-750, 1200, 0]} rotation={0} inputs={{ length_mm: 1500, depth_mm: 700, low_mm: 750 }} />
    <unit id="bio-cold" name="dedicated tool & cold storage" device="../../devices/tool-cabinet/definition.tsx" domain="bio" support="manual" position={[-3650, 1180, 0]} rotation={0} />
    <unit id="plate-1" name="destination plate / 96 wells" device="../../devices/slas-96-well-plate/definition.tsx" domain="bio" position={[-600, 1120, 752]} rotation={0} />
    <unit id="scope-1" name="stereo inspection microscope" device="../../devices/stereo-microscope/definition.tsx" domain="bio" support="manual" position={[-1150, 1120, 752]} rotation={0} />

    <slot name="dynamics" value={{ bindings: [{ feature: "room/*", solver: "rigid", fixed: true }, { feature: "bench-*", solver: "rigid", fixed: true, contacts: false }, { feature: "cnc-1-enclosure/*", solver: "rigid", fixed: true, contacts: false }] }} />
    <slot
      name="view"
      value={{ camera: { yaw: -1.96, pitch: 0.21, distance: 3550, target: [-1750, 180, 980] }, quality: "realistic", walls: false, backdrop: "studio" }}
    />
    <slot
      name="description"
      value="Enclosed 9.0 × 6.6 m fabrication and wet-lab cell: compact vertical CNC mill, 3018 router, four Ender-3 V3 SE printers, PCB pick-and-place, benchtop reflow, Franka FR3 and Unitree Z1 arms, stereo microscope, and a north-wall wet lab with 1.8 m fume hood, epoxy sink, and cold storage."
    />
  </part>
);
