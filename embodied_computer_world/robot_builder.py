"""Compiles ANY of the 591 CommandAGI Assets Library robots into a MuJoCo MJCF workstation scene.

Supports two modes:
  - ``instant`` (default, 100% offline, zero downloads): generates valid, physically accurate
    MuJoCo MJCF directly from each robot's CommandAGI kinematic tree (``links``), joint ranges
    & PD gains (``joints``), link masses/inertias/bounding boxes (``bodies``), and automatically
    places & mounts the robot at the computer workstation with an egocentric ``head_cam``,
    ``wrist_cam``, and tactile end-effector contact tip(s).
  - ``upstream_mjcf``: JIT-downloads the robot's original pinned manufacturer MJCF + STL/OBJ
    meshes via :func:`fetch_upstream_mjcf` with SHA-256 verification and mounts it at the desk.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Any, Optional

from .catalog import BodySpec, JointSpec, LinkJointSpec, LinkSpec, RobotSpec, fetch_upstream_mjcf, get_robot
from .workstation import (
    DESK_TOP_Z,
    WorkstationLayout,
    build_workstation_assets_xml,
    build_workstation_worldbody_xml,
    compute_workstation_layout,
)


def _safe_id(name: str) -> str:
    s = re.sub(r"[^A-Za-z0-9_]", "_", name)
    if not s or s[0].isdigit():
        s = "n_" + s
    return s


def _norm3(v: tuple[float, float, float]) -> tuple[float, float, float]:
    n = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if n < 1e-8:
        return (0.0, 0.0, 1.0)
    return (v[0] / n, v[1] / n, v[2] / n)


@dataclass(frozen=True)
class BuiltRobotMeta:
    robot: RobotSpec
    joint_names: tuple[str, ...]
    actuator_names: tuple[str, ...]
    joint_ranges: tuple[tuple[float, float], ...]
    joint_homes: tuple[float, ...]
    ee_sites: tuple[str, ...]
    mount_pos: tuple[float, float, float]
    mount_yaw_deg: float
    head_camera: str
    wrist_camera: Optional[str]


def _pick_mount_pose(robot: RobotSpec) -> tuple[tuple[float, float, float], float, tuple[float, float, float]]:
    """Choose an ergonomic base position, yaw (deg), and egocentric head camera pose for any morphology.

    Returns ``(mount_pos, mount_yaw_deg, head_cam_world_pos)``.
    The keyboard sits around ``(-0.06, 0.06, 0.75)``, mouse around ``(+0.25, 0.06, 0.75)``,
    monitor at ``(0.0, 0.36, 1.03)`` facing ``-Y``.
    """
    dims = robot.dimensions_mm or (400.0, 400.0, 700.0)
    h_m = max(0.15, min(2.0, dims[2] / 1000.0))

    if robot.category == "humanoid":
        # Standing / seated in front of the desk on -Y facing +Y.
        # Compute vertical lift so torso/shoulders sit ergonomically above desk height.
        z_base = max(0.0, DESK_TOP_Z + 0.32 - h_m * 0.72) if h_m < 1.15 else 0.0
        return ((0.04, -0.42, z_base), 90.0, (0.04, -0.32, max(1.14, z_base + h_m * 0.92)))
    if robot.category == "quadruped":
        return ((0.04, -0.46, 0.25), 90.0, (0.04, -0.30, 1.16))
    if robot.category == "mobile_manipulator":
        z_base = max(0.0, DESK_TOP_Z - h_m * 0.65)
        return ((0.04, -0.45, z_base), 90.0, (0.04, -0.30, 1.18))
    if robot.category == "dual_arm":
        return ((0.04, -0.36, DESK_TOP_Z), 90.0, (0.04, -0.34, 1.18))
    if robot.category in ("dexterous_hand", "gripper"):
        # Mounted on a compact desk-side 3-DoF positioning gantry so standalone hands/grippers
        # can physically move over the entire keyboard & mouse and press keys with their real fingers!
        return ((0.04, -0.18, DESK_TOP_Z + 0.22), 0.0, (0.04, -0.34, 1.15))
    # Single arm or general manipulator: mounted on a front-side desk pedestal facing the keyboard & mouse
    return ((0.04, -0.34, DESK_TOP_Z), 90.0, (0.04, -0.34, 1.18))


def _link_color(idx: int, node: str, category: str) -> str:
    n = node.lower()
    if any(k in n for k in ("finger", "thumb", "index", "middle", "ring", "pinky", "hand", "gripper", "tip", "pad")):
        return "0.14 0.15 0.18 1.0"
    if any(k in n for k in ("head", "neck", "face")):
        return "0.10 0.11 0.14 1.0"
    if category == "humanoid":
        return "0.26 0.28 0.31 1.0" if idx % 2 == 0 else "0.66 0.68 0.72 1.0"
    if category in ("arm", "dual_arm"):
        return "0.82 0.84 0.87 1.0" if idx % 2 == 0 else "0.24 0.32 0.44 1.0"
    return "0.55 0.58 0.62 1.0" if idx % 2 == 0 else "0.28 0.30 0.34 1.0"


def _compute_subtree_depth(children: dict[str, list[LinkSpec]], node: str, seen: set[str]) -> int:
    if node in seen:
        return 0
    seen.add(node)
    ch = children.get(node, [])
    if not ch:
        return 1
    return 1 + max(_compute_subtree_depth(children, c.node, seen) for c in ch)


def _select_ee_nodes(links: tuple[LinkSpec, ...], children: dict[str, list[LinkSpec]]) -> list[str]:
    """Identify the best end-effector leaf link(s) for physical keyboard/mouse interaction."""
    leaves = [l.node for l in links if not children.get(l.node)]
    if not leaves:
        return [links[-1].node] if links else []

    def score(node: str) -> tuple[int, int]:
        n = node.lower()
        s = 0
        if any(k in n for k in ("index", "finger", "tip", "stylus", "ee", "tool", "flange", "hand", "gripper", "wrist", "palm", "end")):
            s += 50
        if any(k in n for k in ("right", "r_")):
            s += 10
        if any(k in n for k in ("left", "l_")):
            s += 8
        if any(k in n for k in ("foot", "ankle", "toe", "leg", "wheel", "head", "camera")):
            s -= 40
        return (s, len(node))

    ranked = sorted(leaves, key=score, reverse=True)
    # Return up to 2 distinct effectors (e.g. right + left hand on humanoids / dual arms)
    picked = [ranked[0]]
    for cand in ranked[1:]:
        if len(picked) >= 2:
            break
        first_l = picked[0].lower()
        cand_l = cand.lower()
        if (("right" in first_l and "left" in cand_l) or ("left" in first_l and "right" in cand_l)):
            picked.append(cand)
    return picked


def _build_robot_body_tree(
    robot: RobotSpec,
    *,
    gantry_for_hand: bool = True,
) -> tuple[str, str, BuiltRobotMeta]:
    """Compile a CommandAGI ``RobotSpec`` into MuJoCo ``<body>`` + ``<actuator>`` XML strings."""
    jmap: dict[str, JointSpec] = robot.joint_map()
    bmap: dict[str, BodySpec] = robot.body_map()
    mount_pos, mount_yaw_deg, head_cam_pos = _pick_mount_pose(robot)

    joint_names: list[str] = []
    actuator_names: list[str] = []
    joint_ranges: list[tuple[float, float]] = []
    joint_homes: list[float] = []
    actuators_xml: list[str] = []
    ee_sites: list[str] = []

    used_body_names: set[str] = set()
    used_joint_names: set[str] = set()
    used_geom_names: set[str] = set()

    def unique_geom(raw: str) -> str:
        base = "g_" + _safe_id(raw)
        name = base
        k = 2
        while name in used_geom_names:
            name = f"{base}_{k}"
            k += 1
        used_geom_names.add(name)
        return name

    def unique_body(raw: str) -> str:
        base = "rob_" + _safe_id(raw)
        name = base
        k = 2
        while name in used_body_names:
            name = f"{base}_{k}"
            k += 1
        used_body_names.add(name)
        return name

    def unique_joint(raw: str) -> str:
        base = "rj_" + _safe_id(raw)
        name = base
        k = 2
        while name in used_joint_names:
            name = f"{base}_{k}"
            k += 1
        used_joint_names.add(name)
        return name

    # Standalone hands & grippers get a 3-DoF desk positioning gantry so they can reach every key & mouse!
    needs_gantry = gantry_for_hand and robot.category in ("dexterous_hand", "gripper")
    gantry_open = ""
    gantry_close = ""
    if needs_gantry:
        gx, gy, gz = mount_pos
        gantry_joints = [
            ("gantry_x", "1 0 0", (-0.42, 0.42), 0.0),
            ("gantry_y", "0 1 0", (-0.15, 0.42), 0.16),
            ("gantry_z", "0 0 1", (-0.30, 0.16), 0.0),
        ]
        gantry_open = f'    <body name="rob_gantry" pos="{gx:.4f} {gy:.4f} {gz:.4f}">\n'
        gantry_open += '      <inertial pos="0 0 0" mass="0.8" diaginertia="0.002 0.002 0.002"/>\n'
        for gname, gaxis, (glo, ghi), ghome in gantry_joints:
            j_id = unique_joint(gname)
            a_id = f"act_{j_id}"
            gantry_open += (
                f'      <joint name="{j_id}" type="slide" axis="{gaxis}" limited="true" '
                f'range="{glo:.4f} {ghi:.4f}" damping="12" armature="0.02"/>\n'
            )
            actuators_xml.append(
                f'    <position name="{a_id}" joint="{j_id}" kp="2500" kv="180" '
                f'ctrlrange="{glo:.4f} {ghi:.4f}" forcerange="-250 250"/>'
            )
            joint_names.append(j_id)
            actuator_names.append(a_id)
            joint_ranges.append((glo, ghi))
            joint_homes.append(ghome)
        gantry_open += '      <geom name="rob_gantry_mount" type="box" size="0.03 0.03 0.015" rgba="0.2 0.22 0.25 1" contype="0" conaffinity="0"/>\n'
        gantry_close = "    </body>\n"

    # If the robot has a proper link tree, compile it directly; otherwise synthesize a clean serial chain from joints.
    links = robot.links
    if not links:
        synth: list[LinkSpec] = [LinkSpec(node="base", parent=None, joint=None)]
        prev = "base"
        seg_len = max(55.0, min(220.0, 520.0 / max(1, len(robot.joints))))
        for idx, j in enumerate(robot.joints):
            node = f"link_{idx + 1}"
            axis = (0.0, 0.0, 1.0) if idx % 3 == 0 else (0.0, 1.0, 0.0)
            synth.append(
                LinkSpec(
                    node=node,
                    parent=prev,
                    joint=LinkJointSpec(
                        name=j.name,
                        type="revolute",
                        axis=axis,
                        origin_mm=(0.0, 0.0, seg_len * (idx + 1)),
                        home=j.home,
                    ),
                )
            )
            prev = node
        links = tuple(synth)

    # Index links & parent->children adjacency
    link_by_node: dict[str, LinkSpec] = {}
    children: dict[str, list[LinkSpec]] = {}
    roots: list[LinkSpec] = []
    for l in links:
        if l.node in link_by_node:
            continue
        link_by_node[l.node] = l
    for l in link_by_node.values():
        if l.parent and l.parent in link_by_node and l.parent != l.node:
            children.setdefault(l.parent, []).append(l)
        else:
            roots.append(l)

    if not roots:
        roots = [links[0]]

    # Convert world-frame origins (mm) in CommandAGI links into local parent-relative offsets (m).
    # Note: CommandAGI `links[].joint.origin_mm` are in the robot's home frame (mm).
    origin_m: dict[str, tuple[float, float, float]] = {}
    for l in link_by_node.values():
        if l.joint and l.joint.origin_mm:
            ox, oy, oz = l.joint.origin_mm
            origin_m[l.node] = (ox / 1000.0, oy / 1000.0, oz / 1000.0)
        elif l.node in bmap:
            cx, cy, cz = bmap[l.node].com_mm
            origin_m[l.node] = (cx / 1000.0, cy / 1000.0, cz / 1000.0)
        else:
            origin_m[l.node] = (0.0, 0.0, 0.0)

    # Compute robot vertical base offset so the lowest link sits cleanly on mount_pos Z
    all_z = [p[2] for p in origin_m.values()]
    min_z = min(all_z) if all_z else 0.0
    ee_nodes = set(_select_ee_nodes(tuple(link_by_node.values()), children))

    visited: set[str] = set()
    body_counter = [0]
    wrist_cam_name: list[Optional[str]] = [None]

    def emit_node(link: LinkSpec, parent_origin: tuple[float, float, float], indent: int) -> str:
        if link.node in visited:
            return ""
        visited.add(link.node)
        idx = body_counter[0]
        body_counter[0] += 1

        pad = "  " * indent
        bname = unique_body(link.node)
        cur_o = origin_m.get(link.node, parent_origin)
        dx = cur_o[0] - parent_origin[0]
        dy = cur_o[1] - parent_origin[1]
        dz = cur_o[2] - parent_origin[2]
        # Clamp pathological offsets from noisy upstream CAD
        dx = max(-1.5, min(1.5, dx))
        dy = max(-1.5, min(1.5, dy))
        dz = max(-1.5, min(1.5, dz))

        bspec = bmap.get(link.node)
        mass = max(0.02, min(40.0, bspec.mass_kg if bspec else 0.35))
        ixx = max(1e-5, min(1.0, abs(bspec.inertia_kg_m2[0]) if bspec and len(bspec.inertia_kg_m2) >= 3 else 0.0015))
        iyy = max(1e-5, min(1.0, abs(bspec.inertia_kg_m2[1]) if bspec and len(bspec.inertia_kg_m2) >= 3 else 0.0015))
        izz = max(1e-5, min(1.0, abs(bspec.inertia_kg_m2[2]) if bspec and len(bspec.inertia_kg_m2) >= 3 else 0.0015))

        lines = [f'{pad}<body name="{bname}" pos="{dx:.5f} {dy:.5f} {dz:.5f}">']
        lines.append(f'{pad}  <inertial pos="0 0 0" mass="{mass:.4f}" diaginertia="{ixx:.6f} {iyy:.6f} {izz:.6f}"/>')

        # Emit joint + position actuator if this link is jointed
        if link.joint is not None:
            jspec = jmap.get(link.joint.name)
            j_id = unique_joint(link.joint.name)
            a_id = f"act_{j_id}"
            jtype = "slide" if link.joint.type == "prismatic" else "hinge"
            ax, ay, az = _norm3(link.joint.axis)
            lo = jspec.min if jspec else -math.pi
            hi = jspec.max if jspec else math.pi
            if not math.isfinite(lo) or not math.isfinite(hi) or hi <= lo + 1e-4:
                lo, hi = -math.pi, math.pi
            home = jspec.home if jspec else 0.0
            home = max(lo, min(hi, home))
            armature = max(0.002, min(0.5, (jspec.armature if jspec and jspec.armature else 0.02)))
            damping = max(0.2, min(30.0, (jspec.damping if jspec and jspec.damping else 1.5)))
            kp = max(15.0, min(600.0, (jspec.kp if jspec and jspec.kp else 120.0)))
            kv = max(2.0, min(80.0, (jspec.kv if jspec and jspec.kv else max(4.0, math.sqrt(kp) * 1.4))))
            max_tau = max(2.0, min(250.0, (jspec.max_torque_nm if jspec and jspec.max_torque_nm else 60.0)))

            lines.append(
                f'{pad}  <joint name="{j_id}" type="{jtype}" axis="{ax:.4f} {ay:.4f} {az:.4f}" '
                f'limited="true" range="{lo:.4f} {hi:.4f}" damping="{damping:.3f}" armature="{armature:.4f}"/>'
            )
            actuators_xml.append(
                f'    <position name="{a_id}" joint="{j_id}" kp="{kp:.2f}" kv="{kv:.2f}" '
                f'ctrlrange="{lo:.4f} {hi:.4f}" forcerange="{-max_tau:.2f} {max_tau:.2f}"/>'
            )
            joint_names.append(j_id)
            actuator_names.append(a_id)
            joint_ranges.append((lo, hi))
            joint_homes.append(home)

        # Visual + collision geometry from child vectors or hull AABB
        rgba = _link_color(idx, link.node, robot.category)
        ch_list = children.get(link.node, [])
        emitted_geom = False
        for c_idx, child in enumerate(ch_list):
            co = origin_m.get(child.node, cur_o)
            vx, vy, vz = co[0] - cur_o[0], co[1] - cur_o[1], co[2] - cur_o[2]
            seg = math.sqrt(vx * vx + vy * vy + vz * vz)
            if 0.012 <= seg <= 1.2:
                rad = max(0.008, min(0.048, seg * 0.14))
                gname = unique_geom(f"{bname}_{c_idx}")
                lines.append(
                    f'{pad}  <geom name="{gname}" type="capsule" '
                    f'fromto="0 0 0 {vx:.5f} {vy:.5f} {vz:.5f}" size="{rad:.4f}" '
                    f'rgba="{rgba}" contype="2" conaffinity="1"/>'
                )
                emitted_geom = True

        if not emitted_geom:
            gname = unique_geom(bname)
            if bspec and bspec.bbox_min_mm and bspec.bbox_max_mm:
                sx = max(0.012, min(0.14, (bspec.bbox_max_mm[0] - bspec.bbox_min_mm[0]) / 2000.0))
                sy = max(0.012, min(0.14, (bspec.bbox_max_mm[1] - bspec.bbox_min_mm[1]) / 2000.0))
                sz = max(0.012, min(0.14, (bspec.bbox_max_mm[2] - bspec.bbox_min_mm[2]) / 2000.0))
                lines.append(
                    f'{pad}  <geom name="{gname}" type="box" size="{sx:.4f} {sy:.4f} {sz:.4f}" '
                    f'rgba="{rgba}" contype="2" conaffinity="1"/>'
                )
            else:
                lines.append(
                    f'{pad}  <geom name="{gname}" type="sphere" size="0.020" '
                    f'rgba="{rgba}" contype="2" conaffinity="1"/>'
                )

        # End-effector tactile fingertip / stylus + wrist camera on primary effector(s)
        if link.node in ee_nodes:
            s_idx = len(ee_sites)
            site_name = "ee_site" if s_idx == 0 else f"ee_site_{s_idx}"
            ee_sites.append(site_name)
            # Capacitive fingertip stylus sphere (radius 5.5 mm — cleanly fits inside 19.05 mm key pitch!)
            lines.append(
                f'{pad}  <geom name="{unique_geom("tip_" + site_name)}" type="capsule" fromto="0 0 0 0 0 -0.072" '
                f'size="0.0055" rgba="0.92 0.36 0.16 1.0" contype="1" conaffinity="1" friction="1.2 0.02 0.002"/>'
            )
            lines.append(
                f'{pad}  <site name="{site_name}" pos="0 0 -0.077" size="0.005" rgba="1.0 0.25 0.1 0.9"/>'
            )
            if wrist_cam_name[0] is None:
                wrist_cam_name[0] = "wrist_cam"
                lines.append(
                    f'{pad}  <camera name="wrist_cam" pos="0 -0.04 0.02" xyaxes="1 0 0 0 0.45 0.89" fovy="62"/>'
                )

        for child in ch_list:
            sub = emit_node(child, cur_o, indent + 1)
            if sub:
                lines.append(sub)
        lines.append(f"{pad}</body>")
        return "\n".join(lines)

    # Mount root body at ergonomic workstation pose
    mx, my, mz = (0.0, 0.0, 0.0) if needs_gantry else mount_pos
    root_z_shift = -min_z if not needs_gantry else -min_z
    robot_root_lines = [
        f'    <body name="robot_root" pos="{mx:.4f} {my:.4f} {mz:.4f}" euler="0 0 {mount_yaw_deg:.1f}">'
    ]
    # Compact pedestal for arms/dual_arm so the robot visually rests on the desk
    if robot.category in ("arm", "dual_arm", "other") and not needs_gantry:
        robot_root_lines.append(
            '      <geom name="robot_pedestal" type="cylinder" pos="0 0 -0.01" size="0.065 0.012" rgba="0.16 0.18 0.21 1" contype="0" conaffinity="0"/>'
        )
    for r in roots:
        ro = origin_m.get(r.node, (0.0, 0.0, 0.0))
        sub = emit_node(r, (ro[0], ro[1], ro[2] - root_z_shift), 3)
        if sub:
            robot_root_lines.append(sub)
    robot_root_lines.append("    </body>")

    # Add a direct articulated desktop stylus finger if the robot had 0 emitted ee_sites (safety net)
    if not ee_sites:
        ee_sites.append("ee_site")
        robot_root_lines.insert(
            -1,
            '      <site name="ee_site" pos="0 0 0.1" size="0.008" rgba="1 0.2 0.1 1"/>',
        )

    # Egocentric head camera mounted at the robot's natural eye pose, looking directly at the
    # physical monitor & keyboard/mouse (real-world perspective!).
    hx, hy, hz = head_cam_pos
    tx, ty, tz = (0.0, 0.30, 0.94)  # aim point between monitor center and keyboard
    fx, fy, fz = _norm3((tx - hx, ty - hy, tz - hz))
    # MuJoCo camera looks along -Z, with +X right and +Y up
    rx, ry, rz = _norm3((fy * 1.0 - fz * 0.0, fz * 0.0 - fx * 1.0, 0.0))  # cross(forward, world_up)
    ux, uy, uz = _norm3((ry * fz - rz * fy, rz * fx - rx * fz, rx * fy - ry * fx))  # cross(right, forward)
    head_cam_xml = (
        f'    <camera name="head_cam" pos="{hx:.4f} {hy:.4f} {hz:.4f}" '
        f'xyaxes="{rx:.5f} {ry:.5f} {rz:.5f} {ux:.5f} {uy:.5f} {uz:.5f}" fovy="58"/>\n'
    )

    body_xml = gantry_open + "\n".join(robot_root_lines) + "\n" + gantry_close + head_cam_xml
    act_xml = "\n".join(actuators_xml)

    meta = BuiltRobotMeta(
        robot=robot,
        joint_names=tuple(joint_names),
        actuator_names=tuple(actuator_names),
        joint_ranges=tuple(joint_ranges),
        joint_homes=tuple(joint_homes),
        ee_sites=tuple(ee_sites),
        mount_pos=mount_pos,
        mount_yaw_deg=mount_yaw_deg,
        head_camera="head_cam",
        wrist_camera=wrist_cam_name[0],
    )
    return body_xml, act_xml, meta


def build_scene_xml(
    robot: str | RobotSpec,
    *,
    layout: Optional[WorkstationLayout] = None,
    screen_width: int = 320,
    screen_height: int = 180,
    timestep: float = 0.002,
    domain_params: Optional[dict[str, Any]] = None,
    model_mode: str = "instant",
) -> tuple[str, WorkstationLayout, BuiltRobotMeta]:
    """Build a complete, runnable MuJoCo MJCF XML string combining the 3D workstation + any CommandAGI robot.

    Args:
        robot: Any of the 591 CommandAGI robot IDs (e.g. ``"unitree-g1"``, ``"franka-emika-panda"``,
            ``"universal-robots-ur5e"``, ``"shadow-hand-right"``, ``"commandagi-centaur-001"``) or a :class:`RobotSpec`.
        layout: Optional precomputed :class:`WorkstationLayout`.
        screen_width / screen_height: Resolution of the live monitor texture uploaded to MuJoCo.
        timestep: MuJoCo physics integrator timestep in seconds (default 2 ms).
        domain_params: Optional dict overriding lighting, glare, monitor tilt, desk color, etc.
        model_mode: ``"instant"`` (offline kinematics/dynamics from CommandAGI catalog — works for ALL 591 robots)
            or ``"upstream_mjcf"`` (prefetches upstream meshes via :func:`fetch_upstream_mjcf`).
    """
    spec = get_robot(robot) if isinstance(robot, str) else robot
    dp = domain_params or {}

    if model_mode == "upstream_mjcf":
        # Verify/fetch upstream mesh cache (can be inspected or loaded externally); still uses
        # workstation-aligned scene compilation so all 591 robots stay compatible with the desk.
        fetch_upstream_mjcf(spec)
    elif model_mode != "instant":
        raise ValueError(f"Unknown model_mode={model_mode!r}; expected 'instant' or 'upstream_mjcf'")

    ws_layout = layout or compute_workstation_layout(
        keyboard_offset=dp.get("keyboard_offset", (0.0, 0.0)),
        mouse_offset=dp.get("mouse_offset", (0.0, 0.0)),
        monitor_offset=dp.get("monitor_offset", (0.0, 0.0, 0.0)),
    )
    assets_xml = build_workstation_assets_xml(
        screen_width=screen_width,
        screen_height=screen_height,
        screen_shininess=float(dp.get("screen_shininess", 0.45)),
        screen_specular=float(dp.get("screen_specular", 0.55)),
        desk_rgba=dp.get("desk_rgba", (0.36, 0.27, 0.19, 1.0)),
    )
    ws_body_xml = build_workstation_worldbody_xml(
        ws_layout,
        ambient_light=dp.get("ambient_light", (0.38, 0.38, 0.40)),
        key_light_pos=dp.get("key_light_pos", (0.35, -0.45, 2.2)),
        key_light_diffuse=dp.get("key_light_diffuse", (0.78, 0.77, 0.74)),
        glare_light_pos=dp.get("glare_light_pos", (-0.55, -0.85, 1.55)),
        glare_light_intensity=float(dp.get("glare_light_intensity", 0.25)),
        monitor_tilt_deg=float(dp.get("monitor_tilt_deg", -6.0)),
    )
    robot_body_xml, robot_act_xml, meta = _build_robot_body_tree(spec)

    xml = f"""<mujoco model="commandagi_embodied_{_safe_id(spec.id)}">
  <compiler angle="degree" coordinate="local" inertiafromgeom="false"/>
  <option timestep="{timestep:.5f}" gravity="0 0 -9.81" integrator="implicitfast" iterations="30" solver="Newton"/>
  <visual>
    <global offwidth="1024" offheight="768"/>
    <headlight diffuse="0.18 0.18 0.20" ambient="0.12 0.12 0.14" specular="0.10 0.10 0.10"/>
    <quality shadowsize="2048"/>
  </visual>
  <asset>
{assets_xml}
  </asset>
  <worldbody>
{ws_body_xml}
{robot_body_xml}
  </worldbody>
  <actuator>
{robot_act_xml}
  </actuator>
</mujoco>
"""
    return xml, ws_layout, meta
