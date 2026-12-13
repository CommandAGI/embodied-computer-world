"""Export any Embodied Computer World workstation + CommandAGI robot as a CommandAGI `.3d.tsx` document."""

from __future__ import annotations

from .catalog import RobotCatalog, RobotSpec


def export_workstation_tsx(
    robot: str | RobotSpec = "unitree-g1",
    *,
    device_base_path: str = "../../devices",
) -> str:
    """Return a CommandAGI declarative `.3d.tsx` scene placing `robot` at the realistic dusty workstation."""
    spec = RobotCatalog.load().get(robot) if isinstance(robot, str) else robot
    is_humanoid = spec.category in ("humanoid", "dual_arm", "mobile_manipulator", "quadruped")
    mount_m = (0.0, -0.105, 0.0) if is_humanoid else (0.16, 0.06, 0.74)
    mx, my, mz = [round(v * 1000.0, 1) for v in mount_m]
    home_joints = ", ".join(f'"{j.name}": {j.home}' for j in spec.joints[:32])

    return f'''// CommandAGI Embodied Computer World — {spec.name} ({spec.id}, {spec.dof} DoF)
// Powered 100% offline by CommandAGI SimEngine (https://github.com/CommandAGI/embodied-computer-world)
export default () => (
  <part name="Embodied Computer World: {spec.name}">
    <box id="deskTop" name="Workstation desk top" size={{[1240, 600, 36]}} position={{[0, 440, 722]}} />
    <box id="monitorPanel" name="24-inch live display monitor" size={{[548, 22, 323]}} position={{[0, 590, 990]}} />
    <box id="keyboardCase" name="61-key ANSI mechanical keyboard" size={{[312, 116, 15]}} position={{[-50, 285, 747.5]}} />
    <box id="mousepad" name="Variable-friction mousepad" size={{[250, 210, 3]}} position={{[245, 290, 741.5]}} />
    <unit
      id="operator"
      name="{spec.name}"
      device="{device_base_path}/{spec.id}/definition.tsx"
      domain="mechanical"
      position={{[{mx}, {my}, {mz}]}}
      rotation={{0}}
    />
    <slot
      name="description"
      value="Realistic 3D embodied computer-use RL workstation with {spec.name} ({spec.dof} DoF), granular dust, variable friction, cabled dynamic mouse, and stereo binaural microphones."
    />
    <slot
      name="scene"
      value={{{{
        hz: 240,
        record_hz: 60,
        particles: [
          {{
            id: "dust",
            kind: "granular",
            max: 150,
            radius: 0.0016,
            mass: 0.000035,
            init: {{ box: [[-0.24, 0.20, 0.766], [0.36, 0.38, 0.780]], count: 130 }},
          }},
        ],
        robots: [
          {{
            id: "operator",
            device: "{device_base_path}/{spec.id}/definition.tsx",
            at: [{mount_m[0]:.4f}, {mount_m[1]:.4f}, {mount_m[2]:.4f}],
            yaw: 0,
            joints: {{ {home_joints} }},
          }},
        ],
      }}}}
    />
  </part>
);
'''
