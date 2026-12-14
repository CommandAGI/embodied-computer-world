// g1-machine-tending: a Unitree G1 with Dex3-1 hands at the bench of a machining cell takes two machined gearbox
// housings off their locating nests on the bench's tooling plate and stands each in a pocket of the parts tray. A
// design in code; its runs are simulated (`commandagi bench factory <this file> --out <this folder>`): the robot is a
// free body moved only by its motors' torques and its contacts, Unitree's walking policy balancing it, each housing
// held by the friction of the fingers' pinch (docs/engineering.md § factory tasks). Its bodies (`scene`) are the
// colliders; each is drawn by a unit of its id. The cell around it is ./cell.3d.tsx, a picture only.
//
// Frame (mm): the robot's feet at the origin, facing +x; the bench's front edge at x = 150, its worktop 752 up.
export default () => (
  <part name="A G1 unloads machined housings into a tray">
    <unit id="g1" name="Unitree G1 with Dex3-1 hands" device="../../devices/unitree-g1-dex3/definition.tsx" domain="mechanical" position={[0, 0, 0]} rotation={0} />
    <unit id="bench" name="Assembly workbench" device="../../devices/assembly-workbench/definition.tsx" domain="mechanical" position={[500, -310, 0]} rotation={-1.570796} inputs={{ low_mm: 750, width_mm: 1200 }} />
    <unit id="nest-1" name="Locating nest" device="../../devices/nest-post/definition.tsx" domain="mechanical" position={[320, -290, 772]} rotation={0} inputs={{ size_mm: 50, height_mm: 20 }} />
    <unit id="nest-2" name="Locating nest" device="../../devices/nest-post/definition.tsx" domain="mechanical" position={[320, -170, 772]} rotation={0} inputs={{ size_mm: 50, height_mm: 20 }} />
    <unit id="part-1" name="Gearbox housing" device="../../devices/gear-housing/definition.tsx" domain="mechanical" position={[320, -290, 792]} rotation={0} />
    <unit id="part-2" name="Gearbox housing" device="../../devices/gear-housing/definition.tsx" domain="mechanical" position={[320, -170, 792]} rotation={0} />
    <unit id="tray" name="Parts tray" device="../../devices/kit-tray/definition.tsx" domain="mechanical" position={[320, 50, 752]} rotation={0} />
    <externalPart id="cell" name="Machining cell" fileName="./cell.3d.tsx" importer="3d" placement={{ position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: 1 }} operation="new" />
    <slot name="dynamics" value={{ bindings: [{ feature: "cell/*", solver: "rigid", fixed: true }] }} />
    <slot name="description" value="Take the two machined gearbox housings off their locating nests on the bench's tooling plate and stand each in a pocket of the parts tray." />
    <slot name="view" value={{ camera: { yaw: -1.2, pitch: 0.3, fit: true }, quality: "realistic", walls: false }} />
    <slot name="scene" value={{ hz: 240, record_hz: 30, bodies: [
      { id: "bench", shape: { type: "hulls", pieces: [[[-0.35, -0.6, -0.016], [0.35, -0.6, -0.016], [0.35, 0.6, -0.016], [-0.35, 0.6, -0.016], [-0.35, -0.6, 0.016], [0.35, -0.6, 0.016], [0.35, 0.6, 0.016], [-0.35, 0.6, 0.016]], [[-0.21, -0.2, 0.016], [0.09, -0.2, 0.016], [0.09, 0.2, 0.016], [-0.21, 0.2, 0.016], [-0.21, -0.2, 0.036], [0.09, -0.2, 0.036], [0.09, 0.2, 0.036], [-0.21, 0.2, 0.036]]] }, at: [0.5, -0.31, 0.736], type: "fixed", friction: 0.6, color: [0.55, 0.57, 0.58] },
      { id: "nest-1", shape: { type: "box", hx: 0.025, hy: 0.025, hz: 0.01 }, at: [0.32, -0.29, 0.782], type: "fixed", friction: 0.6, color: [0.25, 0.27, 0.3] },
      { id: "nest-2", shape: { type: "box", hx: 0.025, hy: 0.025, hz: 0.01 }, at: [0.32, -0.17, 0.782], type: "fixed", friction: 0.6, color: [0.25, 0.27, 0.3] },
      { id: "tray", shape: { type: "hulls", pieces: [[[-0.07, -0.155, 0], [0.07, -0.155, 0], [0.07, 0.155, 0], [-0.07, 0.155, 0], [-0.07, -0.155, 0.006], [0.07, -0.155, 0.006], [0.07, 0.155, 0.006], [-0.07, 0.155, 0.006]], [[-0.07, -0.153, 0.006], [0.07, -0.153, 0.006], [0.07, -0.147, 0.006], [-0.07, -0.147, 0.006], [-0.07, -0.153, 0.014], [0.07, -0.153, 0.014], [0.07, -0.147, 0.014], [-0.07, -0.147, 0.014]], [[-0.07, -0.053, 0.006], [0.07, -0.053, 0.006], [0.07, -0.047, 0.006], [-0.07, -0.047, 0.006], [-0.07, -0.053, 0.014], [0.07, -0.053, 0.014], [0.07, -0.047, 0.014], [-0.07, -0.047, 0.014]], [[-0.07, 0.047, 0.006], [0.07, 0.047, 0.006], [0.07, 0.053, 0.006], [-0.07, 0.053, 0.006], [-0.07, 0.047, 0.014], [0.07, 0.047, 0.014], [0.07, 0.053, 0.014], [-0.07, 0.053, 0.014]], [[-0.07, 0.147, 0.006], [0.07, 0.147, 0.006], [0.07, 0.153, 0.006], [-0.07, 0.153, 0.006], [-0.07, 0.147, 0.014], [0.07, 0.147, 0.014], [0.07, 0.153, 0.014], [-0.07, 0.153, 0.014]]] }, at: [0.32, 0.05, 0.752], type: "fixed", friction: 0.6, color: [0.36, 0.38, 0.4] },
      { id: "part-1", shape: { type: "box", hx: 0.02, hy: 0.02, hz: 0.04 }, at: [0.32, -0.29, 0.832], type: "dynamic", mass: 0.18, friction: 0.8, color: [0.72, 0.74, 0.76] },
      { id: "part-2", shape: { type: "box", hx: 0.02, hy: 0.02, hz: 0.04 }, at: [0.32, -0.17, 0.832], type: "dynamic", mass: 0.18, friction: 0.8, color: [0.72, 0.74, 0.76] },
    ] }} />
    <slot name="task" value={{ id: "g1-machine-tending", title: "Unload two machined housings from their nests into the parts tray", factory: "machine-shop", station: "bench", kind: "kitting", robot: { unit: "g1", at_m: [0, 0], heading_deg: 0 }, parts: ["part-1", "part-2"], places: { "pocket-1": [0.32, -0.05, 0.798], "pocket-2": [0.32, 0.05, 0.798] }, randomize: [{ body: "part-1", move_mm: [3, 3], turn_deg: 3 }, { body: "part-2", move_mm: [3, 3], turn_deg: 3 }], objectives: ["the first housing stands in pocket 1 of the tray", "the second housing stands in pocket 2"], allowed: ["walk", "turn", "pick", "pick_both", "place", "place_both", "push", "wait", "take", "give", "home"], work: [{ move: "part-2", to: "pocket-1" }, { move: "part-1", to: "pocket-2" }], constraints: { time_limit_s: 90, max_collision_n: 150 }, success: [{ part: "part-2", in: { centre_m: [0.32, -0.05, 0.798], half_m: [0.03, 0.03, 0.025] }}, { part: "part-1", in: { centre_m: [0.32, 0.05, 0.798], half_m: [0.03, 0.03, 0.025] }}, { part: "part-1", upright_deg: 10 }, { part: "part-2", upright_deg: 10 }, { robot: "g1", stood: true }], failure: [{ fell: true }, { part: "part-1", below_m: 0.5 }, { part: "part-2", below_m: 0.5 }] }} />
  </part>
);
