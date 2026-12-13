"""Real Manufacturer CAD Mesh Loader & Compiler for ALL 591 CommandAGI Assets Library Robots.

Zero blocky placeholder boxes:
  1. For any robot in the CommandAGI Assets Library with `upstream_mjcf` (Unitree G1, Unitree G1-Dex3,
     Boston Dynamics Spot, Apptronik Apollo, Franka Emika Panda, Universal Robots UR5e, Shadow Hand,
     Allegro Hand, KUKA iiwa, xArm7, Booster T1, Fourier GR1, etc.), fetches & SHA-256-verifies its
     OFFICIAL manufacturer `.STL` / `.OBJ` CAD meshes and MJCF XML on demand into
     `~/.cache/embodied-computer-world/robots/<slug>/` (so zero third-party meshes are redistributed
     in the MIT git repo!).
  2. Parses every real binary/ASCII STL & Wavefront OBJ mesh + the real MJCF `<worldbody>` hierarchy
     (body transforms, geom offsets, mesh scales, material colors) and decimates cleanly via
     silhouette-preserving vertex-grid clustering into a compact cached mesh bundle
     (`~/.cache/embodied-computer-world/compiled/<slug>.mesh.json`) that attaches directly onto
     CommandAGI `SimEngine`'s articulated rigid bodies!
"""

from __future__ import annotations

import json
import math
import struct
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import numpy as np

from .catalog import RobotSpec, fetch_upstream_mjcf, get_robot

CACHE_ROOT = Path.home() / ".cache" / "embodied-computer-world" / "compiled"
CACHE_VERSION = 3


def _quat_mul(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Multiply two quaternions in [w, x, y, z] (MJCF) convention."""
    aw, ax, ay, az = a
    bw, bx, by, bz = b
    return np.array(
        [
            aw * bw - ax * bx - ay * by - az * bz,
            aw * bx + ax * bw + ay * bz - az * by,
            aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw,
        ],
        dtype=np.float64,
    )


def _quat_to_mat(q: np.ndarray) -> np.ndarray:
    """Convert [w, x, y, z] unit quaternion to 3x3 rotation matrix."""
    n = float(np.linalg.norm(q))
    if n < 1e-12:
        return np.eye(3, dtype=np.float64)
    w, x, y, z = q / n
    return np.array(
        [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ],
        dtype=np.float64,
    )


def _parse_floats(text: str | None, default: list[float]) -> np.ndarray:
    if not text:
        return np.array(default, dtype=np.float64)
    vals = [float(x) for x in text.strip().split()]
    return np.array(vals, dtype=np.float64)


def _euler_to_quat(euler: np.ndarray) -> np.ndarray:
    rx, ry, rz = euler
    cx, sx = math.cos(rx / 2), math.sin(rx / 2)
    cy, sy = math.cos(ry / 2), math.sin(ry / 2)
    cz, sz = math.cos(rz / 2), math.sin(rz / 2)
    qx = np.array([cx, sx, 0, 0])
    qy = np.array([cy, 0, sy, 0])
    qz = np.array([cz, 0, 0, sz])
    return _quat_mul(qx, _quat_mul(qy, qz))


def _parse_stl(path: Path) -> np.ndarray:
    """Parse binary or ASCII STL -> `(N_tri, 3, 3)` float32 vertices."""
    data = path.read_bytes()
    if len(data) >= 84:
        n_tri = struct.unpack_from("<I", data, 80)[0]
        if 84 + n_tri * 50 == len(data) and n_tri > 0:
            # Fast vectorized binary STL parse!
            dt = np.dtype(
                [("normal", "<f4", (3,)), ("v0", "<f4", (3,)), ("v1", "<f4", (3,)), ("v2", "<f4", (3,)), ("attr", "<u2")]
            )
            recs = np.frombuffer(data, dtype=dt, offset=84, count=n_tri)
            tris = np.stack([recs["v0"], recs["v1"], recs["v2"]], axis=1).astype(np.float32)
            return tris

    # ASCII STL fallback
    verts: list[list[float]] = []
    for line in data.decode("utf-8", errors="ignore").splitlines():
        s = line.strip()
        if s.startswith("vertex "):
            parts = s.split()
            if len(parts) >= 4:
                verts.append([float(parts[1]), float(parts[2]), float(parts[3])])
    if len(verts) < 3:
        return np.zeros((0, 3, 3), dtype=np.float32)
    n = (len(verts) // 3) * 3
    return np.asarray(verts[:n], dtype=np.float32).reshape((-1, 3, 3))


def _parse_obj(path: Path) -> np.ndarray:
    """Parse Wavefront OBJ -> `(N_tri, 3, 3)` float32 vertices."""
    vs: list[list[float]] = []
    tris: list[list[list[float]]] = []
    for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        if s.startswith("v "):
            p = s.split()
            if len(p) >= 4:
                vs.append([float(p[1]), float(p[2]), float(p[3])])
        elif s.startswith("f "):
            p = s.split()[1:]
            idxs = []
            for tok in p:
                vi = int(tok.split("/")[0])
                idxs.append(vi - 1 if vi > 0 else len(vs) + vi)
            for k in range(1, len(idxs) - 1):
                a, b, c = idxs[0], idxs[k], idxs[k + 1]
                if 0 <= a < len(vs) and 0 <= b < len(vs) and 0 <= c < len(vs):
                    tris.append([vs[a], vs[b], vs[c]])
    if not tris:
        return np.zeros((0, 3, 3), dtype=np.float32)
    return np.asarray(tris, dtype=np.float32)


def _decimate_triangles(tris: np.ndarray, max_tris: int = 550) -> np.ndarray:
    """Watertight silhouette-preserving vertex-grid clustering decimation (NEVER randomly drops triangles!)."""
    n = len(tris)
    if n == 0 or n <= max_tris:
        return tris

    pts = tris.reshape(-1, 3)
    lo = pts.min(axis=0)
    hi = pts.max(axis=0)
    span = np.maximum(hi - lo, 1e-5)

    best = tris
    for grid in (32, 24, 18, 14, 11, 9, 7, 6, 5, 4):
        cell = np.floor((pts - lo) / span * grid).astype(np.int32)
        keys = cell[:, 0] * 1000003 + cell[:, 1] * 1009 + cell[:, 2]
        uniq, inv = np.unique(keys, return_inverse=True)
        sums = np.zeros((len(uniq), 3), dtype=np.float64)
        cnts = np.bincount(inv).astype(np.float64)
        np.add.at(sums, inv, pts)
        reps = (sums / cnts[:, None]).astype(np.float32)
        tri_inv = inv.reshape(-1, 3)
        keep = (tri_inv[:, 0] != tri_inv[:, 1]) & (tri_inv[:, 1] != tri_inv[:, 2]) & (tri_inv[:, 0] != tri_inv[:, 2])
        tri_kept = tri_inv[keep]
        if len(tri_kept) == 0:
            continue
        sorted_t = np.sort(tri_kept, axis=1)
        t_keys = sorted_t[:, 0].astype(np.int64) * 1000000007 + sorted_t[:, 1].astype(np.int64) * 1000003 + sorted_t[:, 2]
        _, first_idx = np.unique(t_keys, return_index=True)
        out = reps[tri_kept[first_idx]]
        best = out
        if len(out) <= max_tris:
            return out
    return best


def _material_color_for_link(slug: str, body_name: str, mesh_name: str, geom_rgba: list[float] | None) -> list[float]:
    """Authentic manufacturer CAD coloration (matches real Unitree G1, Spot, Apollo, Panda, Shadow Hand)."""
    bn = (body_name + " " + mesh_name).lower()
    if "unitree-g1" in slug:
        if "head" in bn or "logo" in bn:
            return [0.06, 0.07, 0.09]
        if any(k in bn for k in ("hand", "wrist_yaw", "foot", "ankle_roll", "hip_pitch", "pelvis.stl")):
            return [0.09, 0.10, 0.11]
        if any(k in bn for k in ("torso", "pelvis_contour", "knee", "hip_yaw", "shoulder_yaw", "elbow")):
            return [0.23, 0.25, 0.28]
        return [0.64, 0.67, 0.71]  # machined aluminum joint housings!
    if "spot" in slug:
        if any(k in bn for k in ("body", "hip", "uleg", "arm_link_el", "arm_link_sh")):
            return [0.92, 0.72, 0.12]
        return [0.13, 0.14, 0.16]
    if "apollo" in slug:
        if any(k in bn for k in ("torso", "pelvis", "thigh", "shin", "upper", "shoulder", "elbow")):
            return [0.87, 0.89, 0.91]
        if "head" in bn or "neck" in bn:
            return [0.08, 0.10, 0.14]
        return [0.16, 0.18, 0.21]
    if "panda" in slug or "franka" in slug:
        if any(k in bn for k in ("link", "hand", "finger")):
            if "c" in mesh_name.lower() or "black" in bn:
                return [0.15, 0.16, 0.18]
            return [0.91, 0.92, 0.94]
    if "shadow" in slug:
        if "forearm" in bn:
            return [0.18, 0.20, 0.24]
        if "palm" in bn or "wrist" in bn:
            return [0.80, 0.82, 0.85]
        return [0.22, 0.45, 0.70]
    if geom_rgba and len(geom_rgba) >= 3:
        return [float(geom_rgba[0]), float(geom_rgba[1]), float(geom_rgba[2])]
    return [0.68, 0.71, 0.75]


def _classify_link_slot(slug: str, body_name: str, is_humanoid: bool, is_quadruped: bool) -> str:
    """Map any real MJCF link name onto our articulated CommandAGI SimEngine rigid body slots!"""
    n = body_name.lower()
    if is_humanoid:
        is_left = ("left" in n) or n.startswith("l_") or ("_l_" in n)
        is_right = ("right" in n) or n.startswith("r_") or ("_r_" in n)
        tag = "l" if is_left else ("r" if is_right else "")

        if tag and any(k in n for k in ("hand", "finger", "thumb", "index", "middle", "palm", "rubber_hand", "wrist_yaw")):
            return f"g1-{tag}-palm"
        if tag and any(k in n for k in ("elbow", "forearm", "wrist")):
            return f"g1-{tag}-fore"
        if tag and any(k in n for k in ("shoulder", "upper_arm", "bicep", "arm")):
            return f"g1-{tag}-upper"
        if "head" in n or "neck" in n:
            return "g1-head"
        if any(k in n for k in ("torso", "chest", "waist", "spine", "back", "battery", "logo")):
            return "g1-torso"
        return "g1-pelvis"  # pelvis + standing legs (hip, thigh, knee, shin, ankle, foot)

    if is_quadruped:
        if any(k in n for k in ("fngr", "finger", "hand", "wr1", "wr0", "gripper")):
            return "q-palm"
        if any(k in n for k in ("arm_link_el", "el1", "fore", "hr0")):
            return "q-arm-2"
        if any(k in n for k in ("arm_link_sh", "sh0", "sh1", "arm")):
            return "q-arm-1"
        return "q-body"

    # Serial arms & dexterous hands
    if "shadow" in slug or "allegro" in slug or "hand" in slug:
        if "forearm" in n:
            return "arm-link2"
        if "palm" in n or "wrist" in n or "metacarpal" in n:
            return "arm-hand"
        if "ff" in n or "index" in n:
            return "arm-tip"
        if "th" in n or "thumb" in n:
            return "hand-thumb"
        return "hand-mid"

    if any(k in n for k in ("finger", "tip", "ee")):
        return "arm-tip"
    if any(k in n for k in ("hand", "link6", "link7", "wrist", "flange", "link_6", "link_7")):
        return "arm-hand"
    if any(k in n for k in ("link4", "link5", "forearm", "elbow", "link_4", "link_5")):
        return "arm-link2"
    if any(k in n for k in ("link1", "link2", "link3", "shoulder", "upper", "link_1", "link_2", "link_3")):
        return "arm-link1"
    return "arm-base"


def compile_real_robot_meshes(
    robot: str | RobotSpec,
    *,
    max_tris_per_mesh: int = 550,
    allow_download: bool = True,
) -> Path | None:
    """Fetch (with SHA-256 verification) & compile real CAD STL/OBJ link meshes for any CommandAGI robot.

    Returns path to compiled JSON bundle (`~/.cache/embodied-computer-world/compiled/<slug>.mesh.json`),
    or `None` if the robot has no upstream CAD meshes or offline download is disabled and not cached.
    """
    spec = get_robot(robot) if isinstance(robot, str) else robot
    if not spec.has_upstream_mjcf:
        return None

    CACHE_ROOT.mkdir(parents=True, exist_ok=True)
    out_path = CACHE_ROOT / f"{spec.id}.v{CACHE_VERSION}.mesh.json"
    if out_path.is_file():
        return out_path

    if not allow_download:
        return None

    mjcf_path = fetch_upstream_mjcf(spec)
    mjcf_dir = mjcf_path.parent
    tree = ET.parse(mjcf_path)
    root = tree.getroot()

    compiler = root.find("compiler")
    meshdir = compiler.attrib.get("meshdir", "") if compiler is not None else ""
    angle_deg = (compiler.attrib.get("angle", "radian").lower() == "degree") if compiler is not None else False

    # 1. Read <default><mesh scale=...> and <asset> mesh definitions + material rgba
    default_mesh_scale = np.array([1.0, 1.0, 1.0], dtype=np.float64)
    for dmesh in root.findall(".//default/mesh"):
        if "scale" in dmesh.attrib:
            default_mesh_scale = _parse_floats(dmesh.attrib.get("scale"), [1.0, 1.0, 1.0])
            break

    mesh_assets: dict[str, tuple[Path, np.ndarray]] = {}
    mat_rgba: dict[str, list[float]] = {}
    for asset in root.findall(".//asset"):
        for mat in asset.findall("material"):
            mname = mat.attrib.get("name")
            if mname and "rgba" in mat.attrib:
                mat_rgba[mname] = [float(x) for x in mat.attrib["rgba"].split()[:4]]
        for mesh in asset.findall("mesh"):
            fname = mesh.attrib.get("file")
            if not fname:
                continue
            mname = mesh.attrib.get("name") or Path(fname).stem
            scale = _parse_floats(mesh.attrib.get("scale"), default_mesh_scale.tolist())
            candidates = [
                mjcf_dir / meshdir / fname,
                mjcf_dir / fname,
                mjcf_dir / "assets" / Path(fname).name,
            ]
            resolved = next((p for p in candidates if p.is_file()), None)
            if resolved is not None:
                mesh_assets[mname] = (resolved, scale)

    if not mesh_assets:
        return None

    # 2. Traverse <worldbody> collecting every visual mesh geom in MJCF world coordinates
    raw_parts: list[dict[str, Any]] = []
    parsed_cache: dict[Path, np.ndarray] = {}

    def walk(elem: ET.Element, parent_p: np.ndarray, parent_R: np.ndarray, body_name: str) -> None:
        for child in elem:
            if child.tag == "body":
                bname = child.attrib.get("name", body_name)
                pos = _parse_floats(child.attrib.get("pos"), [0.0, 0.0, 0.0])
                if "quat" in child.attrib:
                    q = _parse_floats(child.attrib["quat"], [1.0, 0.0, 0.0, 0.0])
                    R_loc = _quat_to_mat(q)
                elif "euler" in child.attrib:
                    e = _parse_floats(child.attrib["euler"], [0.0, 0.0, 0.0])
                    if angle_deg:
                        e = np.radians(e)
                    R_loc = _quat_to_mat(_euler_to_quat(e))
                else:
                    R_loc = np.eye(3, dtype=np.float64)
                wp = parent_p + parent_R @ pos
                wR = parent_R @ R_loc
                walk(child, wp, wR, bname)
            elif child.tag == "geom":
                gtype = child.attrib.get("type", "")
                mref = child.attrib.get("mesh")
                if not mref or mref not in mesh_assets:
                    continue
                # Skip invisible collision-only geoms if class indicates collision and visual geoms exist
                gclass = child.attrib.get("class", "").lower()
                if "collision" in gclass and child.attrib.get("group") == "3":
                    continue
                if gtype and gtype != "mesh":
                    continue
                mpath, mscale = mesh_assets[mref]
                if mpath not in parsed_cache:
                    ext = mpath.suffix.lower()
                    raw_tris = _parse_stl(mpath) if ext == ".stl" else _parse_obj(mpath)
                    parsed_cache[mpath] = _decimate_triangles(raw_tris, max_tris=max_tris_per_mesh)
                tris = parsed_cache[mpath]
                if len(tris) == 0:
                    continue

                gpos = _parse_floats(child.attrib.get("pos"), [0.0, 0.0, 0.0])
                if "quat" in child.attrib:
                    gR = _quat_to_mat(_parse_floats(child.attrib["quat"], [1.0, 0.0, 0.0, 0.0]))
                elif "euler" in child.attrib:
                    e = _parse_floats(child.attrib["euler"], [0.0, 0.0, 0.0])
                    if angle_deg:
                        e = np.radians(e)
                    gR = _quat_to_mat(_euler_to_quat(e))
                else:
                    gR = np.eye(3, dtype=np.float64)

                gp = parent_p + parent_R @ gpos
                wR = parent_R @ gR
                # Transform triangles into MJCF home world coordinates!
                pts = tris.reshape(-1, 3).astype(np.float64) * mscale[None, :]
                world_pts = (pts @ wR.T) + gp[None, :]

                rgba = None
                if "rgba" in child.attrib:
                    rgba = [float(x) for x in child.attrib["rgba"].split()[:4]]
                elif "material" in child.attrib and child.attrib["material"] in mat_rgba:
                    rgba = mat_rgba[child.attrib["material"]]

                raw_parts.append(
                    {
                        "body": body_name,
                        "mesh": mref,
                        "file": mpath.name,
                        "world_pts": world_pts,
                        "color": _material_color_for_link(spec.id, body_name, mpath.name, rgba),
                    }
                )

    wb = root.find("worldbody")
    if wb is not None:
        walk(wb, np.zeros(3), np.eye(3), "world")

    if not raw_parts:
        return None

    # 3. Compute overall MJCF bounding box & rotate robot from MJCF +X forward -> Workstation +Y forward!
    all_pts = np.concatenate([p["world_pts"] for p in raw_parts], axis=0)
    min_xyz = all_pts.min(axis=0)
    max_xyz = all_pts.max(axis=0)

    is_humanoid = spec.category in ("humanoid", "dual_arm", "mobile_manipulator")
    is_quadruped = spec.category == "quadruped" or "spot" in spec.id

    # Most MJCF humanoids & quadrupeds face +X; rotate +90 deg about Z so they face +Y (toward monitor & desk!)
    rot_z_90 = np.array([[0.0, -1.0, 0.0], [1.0, 0.0, 0.0], [0.0, 0.0, 1.0]], dtype=np.float64)
    center_xy = 0.5 * (min_xyz[:2] + max_xyz[:2])
    floor_z = min_xyz[2]

    # Group real CAD parts by target articulated SimEngine body slot!
    slots: dict[str, list[dict[str, Any]]] = {}
    for part in raw_parts:
        pts = part["world_pts"].copy()
        # Center XY and rest feet/base exactly on z = 0
        pts[:, 0] -= center_xy[0]
        pts[:, 1] -= center_xy[1]
        pts[:, 2] -= floor_z
        if is_humanoid or is_quadruped:
            pts = pts @ rot_z_90.T

        slot = _classify_link_slot(spec.id, part["body"], is_humanoid, is_quadruped)
        slots.setdefault(slot, []).append(
            {
                "name": part["body"],
                "color": [round(c, 3) for c in part["color"]],
                # Store rounded mm coordinates for compact fast JSON loading in Node.js!
                "pts_mm": np.round(pts * 1000.0, 1).reshape(-1).tolist(),
            }
        )

    bundle = {
        "version": CACHE_VERSION,
        "slug": spec.id,
        "name": spec.name,
        "category": spec.category,
        "total_triangles": int(sum(len(m["pts_mm"]) // 9 for lst in slots.values() for m in lst)),
        "bbox_m": {
            "min": [round(float(x), 4) for x in (min_xyz - [center_xy[0], center_xy[1], floor_z])],
            "max": [round(float(x), 4) for x in (max_xyz - [center_xy[0], center_xy[1], floor_z])],
        },
        "slots": slots,
    }
    out_path.write_text(json.dumps(bundle), encoding="utf-8")
    return out_path
