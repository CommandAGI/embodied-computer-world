// deskassistant-desk: a design in code: the units it places and the scene the simulator steps (docs/formats.md § a 3D document's units). Its runs are simulated.
export default () => (
  <part name="DeskAssistant desk">
    <unit
      id="desk-assistant"
      name="DeskAssistant-002"
      device="../../devices/commandagi-deskassistant-002/definition.tsx"
      domain="mechanical"
      position={[0, 60, 760]}
      rotation={0}
    />
    <unit
      id="cam"
      name="Desk camera"
      device="../../devices/cell-camera/definition.tsx"
      position={[0, -700, 1750]}
      rotation={1.5708}
    />
    <slot
      name="description"
      value="CommandAGI-DeskAssistant-002 on a desk with two cubes before its hands: its two arms, hands and neck stepped from the dynamics its CAD gives."
    />
    <slot
      name="view"
      value={{ camera: { yaw: -1.2, pitch: 0.35, distance: 1700, target: [0, -60, 1000] }, walls: false, backdrop: "studio", selected: "desk-assistant" }}
    />
    <slot
      name="scene"
      value={{
        hz: 240,
        record_hz: 30,
        robots: [
          {
            id: "desk-assistant",
            device: "../../devices/commandagi-deskassistant-002/definition.tsx",
            at: [0, 0.06, 0.76],
            joints: {
              neck_yaw: 0,
              left_shoulder_pitch: 0,
              right_shoulder_pitch: 0,
              neck_pitch: 0,
              left_shoulder_roll: 0,
              right_shoulder_roll: 0,
              neck_extend: 0,
              left_upper_arm_yaw: 0,
              right_upper_arm_yaw: 0,
              head_roll: 0,
              left_elbow_pitch: 1.5707963267948966,
              right_elbow_pitch: 1.5707963267948966,
              head_pitch: 0,
              left_wrist_pitch: 0,
              right_wrist_pitch: 0,
              left_wrist_roll: 0,
              right_wrist_roll: 0,
              left_thumb_base: 0,
              left_index_base: 0,
              left_middle_base: 0,
              right_thumb_base: 0,
              right_index_base: 0,
              right_middle_base: 0,
              left_thumb_tip: 0,
              left_index_tip: 0,
              left_middle_tip: 0,
              right_thumb_tip: 0,
              right_index_tip: 0,
              right_middle_tip: 0,
            },
          },
        ],
        bodies: [
          {
            id: "ground",
            shape: { type: "box", hx: 3, hy: 3, hz: 0.1 },
            at: [0, 0, -0.1],
            type: "fixed",
            friction: 0.8,
            color: [0.32, 0.36, 0.34],
          },
          {
            id: "desk",
            shape: { type: "box", hx: 0.7, hy: 0.4, hz: 0.02 },
            at: [0, -0.05, 0.74],
            type: "fixed",
            friction: 0.7,
            color: [0.55, 0.45, 0.35],
          },
          {
            id: "cube-left",
            shape: { type: "box", hx: 0.015, hy: 0.015, hz: 0.015 },
            at: [0.16, -0.2, 0.775],
            mass: 0.03,
            friction: 0.7,
            color: [0.85, 0.2, 0.2],
          },
          {
            id: "cube-right",
            shape: { type: "box", hx: 0.015, hy: 0.015, hz: 0.015 },
            at: [-0.16, -0.2, 0.775],
            mass: 0.03,
            friction: 0.7,
            color: [0.2, 0.4, 0.85],
          },
        ],
      }}
    />
  </part>
);
