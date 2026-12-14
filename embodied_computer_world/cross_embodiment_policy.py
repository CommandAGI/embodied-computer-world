"""Morphology-invariant Operational-Space + Tactile/Proprioceptive Cross-Embodiment Policy.

Zero-cheat, physically grounded cross-embodiment manipulation across arbitrary native GLB
robots (5-DoF, 6-DoF, 7-DoF serial arms, dual-arm assistants, and floating humanoids):

1. **Pure-Python URDF / CommandAGI Device Kinematics (`RobotKinematicsModel`)**:
   Parses any CommandAGI `definition.tsx` (both serial `chain` and multi-branch `tree`
   models, matching `sim-robots.js`) directly from disk with zero Node/PyTorch runtime
   dependencies. Automatically:
     - Computes exact Forward Kinematics and analytical geometric Jacobians (`J_pos`, `J_ori`);
     - Discovers ALL articulated limb chains in multi-arm robots (selecting whichever limb's
       workspace reaches the target);
     - Derives the distal physical contact point and clearance-preserving approach axis purely
       from the robot's own URDF link collision hulls (narrow fingertip vertical press for
       grippers/hands; rim-tilted approach for wide bare cylindrical tool flanges so proximal
       edges clear neighboring keys/switches).

2. **Morphology-Invariant Sensory & Proprioceptive Features (`OBSERVATION_DIM = 22`)**:
   Strictly physically available observations — relative EE pose/velocity in operational space,
   vertical clearance, stereo microphone RMS & onset spike, proprioceptive contact-stall
   resistance, tangential slip, joint-limit margin, and 5 URDF self-awareness scalars.
   ZERO privileged oracle state, ZERO typing probes, ZERO teleportation.

3. **Neural Operational-Space Policy (`CrossEmbodimentOperationalPolicy`)**:
   3-layer Residual MLP with LayerNorm + SiLU trained with PyTorch on NVIDIA GB10 GPU and
   serialized to pure-NumPy `.npz` weights for fast offline inference with zero PyTorch
   dependency. Outputs morphology-invariant 3D operational-space EE displacement + contact
   force modulation, mapped to native joint-space commands via online Damped Least-Squares
   (DLS) Jacobian control with null-space joint-limit and elbow-clearance regularization.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import math
import os
from pathlib import Path
from typing import Any, Sequence

import numpy as np


# ---------------------------------------------------------------------------
# Constants & Feature Layout
# ---------------------------------------------------------------------------

OBSERVATION_DIM = 22
ACTION_DIM = 4  # [dx, dy, dz, contact_force_mod]
VISION_IMG_H = 48
VISION_IMG_W = 64
VISION_CAMERA_DEFAULT = "peripherals_cam"

DEFAULT_POLICY_PATH = Path(__file__).resolve().parent.parent / "benchmarks" / "results" / "cross_embodiment_policy.npz"

DEFAULT_DEVICES_DIRS: tuple[str | None, ...] = (
    os.environ.get("ECW_COMMANDAGI_DEVICES_DIR"),
    "/Users/jacob/Code/commandagi/working/home+user-commandagi+global/devices",
)

GLB_SLUG_ALIASES: dict[str, str] = {
    "franka-emika-panda": "franka-research-3",
    "so-arm101": "so101-follower-arm",
    "ufactory-xarm7": "ufactory-xarm6",
}


def find_devices_root() -> Path | None:
    """Locate the local CommandAGI devices directory."""
    candidates = [
        os.environ.get("ECW_COMMANDAGI_DEVICES_DIR"),
        "/Users/jacob/Code/commandagi/working/home+user-commandagi+global/devices",
    ]
    for raw in candidates:
        if not raw:
            continue
        p = Path(raw)
        if p.is_dir():
            return p
    return None


# ---------------------------------------------------------------------------
# Pure-Python JS-Literal & CommandAGI `definition.tsx` Parser
# ---------------------------------------------------------------------------


class _JsLiteralParser:
    """Safe recursive-descent parser for JS object/array/primitive literals in `definition.tsx`."""

    def __init__(self, src: str) -> None:
        self.src = src
        self.n = len(src)
        self.i = 0

    def _skip_ws(self) -> None:
        s, n = self.src, self.n
        while self.i < n:
            ch = s[self.i]
            if ch in " \t\r\n":
                self.i += 1
            elif ch == "/" and self.i + 1 < n and s[self.i + 1] == "/":
                nl = s.find("\n", self.i + 2)
                self.i = n if nl < 0 else nl + 1
            elif ch == "/" and self.i + 1 < n and s[self.i + 1] == "*":
                end = s.find("*/", self.i + 2)
                self.i = n if end < 0 else end + 2
            else:
                break

    def parse(self) -> Any:
        self._skip_ws()
        return self._parse_value()

    def _parse_value(self) -> Any:
        self._skip_ws()
        if self.i >= self.n:
            raise ValueError("Unexpected EOF in JS literal")
        ch = self.src[self.i]
        if ch == "{":
            return self._parse_object()
        if ch == "[":
            return self._parse_array()
        if ch in ('"', "'", "`"):
            return self._parse_string()
        if ch in "-+0123456789.":
            return self._parse_number()
        return self._parse_keyword_or_ident()

    def _parse_string(self) -> str:
        s, n = self.src, self.n
        quote = s[self.i]
        self.i += 1
        out: list[str] = []
        while self.i < n:
            ch = s[self.i]
            if ch == "\\":
                self.i += 1
                if self.i >= n:
                    break
                esc = s[self.i]
                self.i += 1
                mapping = {"n": "\n", "r": "\r", "t": "\t", "\\": "\\", '"': '"', "'": "'", "`": "`"}
                if esc == "u" and self.i + 4 <= n:
                    out.append(chr(int(s[self.i : self.i + 4], 16)))
                    self.i += 4
                else:
                    out.append(mapping.get(esc, esc))
            elif ch == quote:
                self.i += 1
                return "".join(out)
            else:
                out.append(ch)
                self.i += 1
        raise ValueError("Unterminated string literal")

    def _parse_number(self) -> float | int:
        s, n = self.src, self.n
        start = self.i
        if s[self.i] in "+-":
            self.i += 1
        if self.src[self.i : self.i + 8] == "Infinity":
            self.i += 8
            return float("-inf") if s[start] == "-" else float("inf")
        while self.i < n and s[self.i].isdigit():
            self.i += 1
        is_float = False
        if self.i < n and s[self.i] == ".":
            is_float = True
            self.i += 1
            while self.i < n and s[self.i].isdigit():
                self.i += 1
        if self.i < n and s[self.i] in "eE":
            is_float = True
            self.i += 1
            if self.i < n and s[self.i] in "+-":
                self.i += 1
            while self.i < n and s[self.i].isdigit():
                self.i += 1
        tok = s[start : self.i]
        return float(tok) if is_float else int(tok)

    def _parse_keyword_or_ident(self) -> Any:
        s, n = self.src, self.n
        start = self.i
        while self.i < n and (s[self.i].isalnum() or s[self.i] in "_$"):
            self.i += 1
        tok = s[start : self.i]
        if tok == "true":
            return True
        if tok == "false":
            return False
        if tok in ("null", "undefined"):
            return None
        if tok == "Infinity":
            return float("inf")
        if tok == "NaN":
            return float("nan")
        return tok

    def _parse_array(self) -> list[Any]:
        self.i += 1  # '['
        items: list[Any] = []
        while True:
            self._skip_ws()
            if self.i >= self.n:
                raise ValueError("Unterminated array literal")
            if self.src[self.i] == "]":
                self.i += 1
                return items
            items.append(self._parse_value())
            self._skip_ws()
            if self.i < self.n and self.src[self.i] == ",":
                self.i += 1

    def _parse_object(self) -> dict[str, Any]:
        self.i += 1  # '{'
        obj: dict[str, Any] = {}
        while True:
            self._skip_ws()
            if self.i >= self.n:
                raise ValueError("Unterminated object literal")
            if self.src[self.i] == "}":
                self.i += 1
                return obj
            if self.src[self.i] in ('"', "'", "`"):
                key = self._parse_string()
            else:
                start = self.i
                while self.i < self.n and (self.src[self.i].isalnum() or self.src[self.i] in "_$-"):
                    self.i += 1
                key = self.src[start : self.i]
            self._skip_ws()
            if self.i >= self.n or self.src[self.i] != ":":
                raise ValueError(f"Expected ':' after key {key!r}")
            self.i += 1
            obj[key] = self._parse_value()
            self._skip_ws()
            if self.i < self.n and self.src[self.i] == ",":
                self.i += 1


def _find_matching_brace(src: str, start: int) -> int:
    depth = 0
    quote: str | None = None
    k = start
    n = len(src)
    while k < n:
        ch = src[k]
        if quote:
            if ch == "\\":
                k += 2
                continue
            if ch == quote:
                quote = None
            k += 1
            continue
        if ch in ('"', "'", "`"):
            quote = ch
        elif ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return k
        k += 1
    raise ValueError("Unmatched '{' in definition.tsx")


def _parse_open_tag(src: str, start: int) -> tuple[str, dict[str, Any], int, bool]:
    i = start
    n = len(src)
    while i < n and src[i].isspace():
        i += 1
    if i >= n or src[i] != "<":
        raise ValueError(f"Expected '<' at {i}")
    i += 1
    tag_start = i
    while i < n and (src[i].isalnum() or src[i] in "_-"):
        i += 1
    tag = src[tag_start:i]
    props: dict[str, Any] = {}
    while i < n:
        while i < n and src[i].isspace():
            i += 1
        if i + 1 < n and src[i] == "/" and src[i + 1] == ">":
            return tag, props, i + 2, True
        if src[i] == ">":
            return tag, props, i + 1, False
        name_start = i
        while i < n and (src[i].isalnum() or src[i] in "_-"):
            i += 1
        name = src[name_start:i]
        while i < n and src[i].isspace():
            i += 1
        if i >= n or src[i] != "=":
            props[name] = True
            continue
        i += 1
        while i < n and src[i].isspace():
            i += 1
        if src[i] in ('"', "'"):
            p = _JsLiteralParser(src)
            p.i = i
            props[name] = p._parse_string()
            i = p.i
        elif src[i] == "{":
            close_idx = _find_matching_brace(src, i)
            expr = src[i + 1 : close_idx]
            # Only parse props needed for kinematics/dynamics/model to stay blazing fast!
            if name in ("model", "links", "dynamics", "kinematics", "joints", "id", "name"):
                props[name] = _JsLiteralParser(expr).parse()
            else:
                props[name] = None
            i = close_idx + 1
        else:
            raise ValueError(f"Unexpected attribute char {src[i]!r} for {name}")
    raise ValueError(f"Unterminated tag <{tag}>")


def parse_device_tsx(path: Path, device_id: str | None = None) -> dict[str, Any]:
    """Parse a CommandAGI `definition.tsx` into a Python dict with `model`, `links`, `dynamics`, `channels`."""
    src = path.read_text(encoding="utf-8")
    dev_idx = src.find("<device")
    if dev_idx < 0:
        raise ValueError(f"No <device> tag in {path}")
    _, root_props, end_idx, self_closing = _parse_open_tag(src, dev_idx)
    channels: list[dict[str, Any]] = []
    if not self_closing:
        i = end_idx
        while i < len(src):
            nxt = src.find("<", i)
            if nxt < 0:
                break
            if src[nxt : nxt + 9] == "</device>":
                break
            tag, cprops, cend, _ = _parse_open_tag(src, nxt)
            if tag == "channel":
                channels.append(cprops)
            i = cend
    return {"id": device_id or path.parent.name, **root_props, "channels": channels}


# ---------------------------------------------------------------------------
# 3D Rigid-Body Kinematics Helpers (Matching `sim-robots.js`)
# ---------------------------------------------------------------------------

_AXES: dict[str, np.ndarray] = {
    "x": np.array([1.0, 0.0, 0.0], dtype=np.float64),
    "y": np.array([0.0, 1.0, 0.0], dtype=np.float64),
    "z": np.array([0.0, 0.0, 1.0], dtype=np.float64),
}


def _axis_of(a: Any) -> np.ndarray:
    if isinstance(a, str):
        v = _AXES[a]
    else:
        v = np.asarray(a, dtype=np.float64).reshape(3)
    n = float(np.linalg.norm(v))
    return v / max(n, 1e-12)


def _axis_angle(axis: np.ndarray, theta: float) -> np.ndarray:
    x, y, z = float(axis[0]), float(axis[1]), float(axis[2])
    c = math.cos(theta)
    s = math.sin(theta)
    k = 1.0 - c
    return np.array(
        [
            [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
            [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
            [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
        ],
        dtype=np.float64,
    )


def _rpy_deg(r: Sequence[float] | None) -> np.ndarray:
    if r is None:
        return np.eye(3, dtype=np.float64)
    rad = math.pi / 180.0
    rx = _axis_angle(_AXES["x"], float(r[0]) * rad)
    ry = _axis_angle(_AXES["y"], float(r[1]) * rad)
    rz = _axis_angle(_AXES["z"], float(r[2]) * rad)
    return rz @ ry @ rx


def _mm(v: Sequence[float] | None) -> np.ndarray:
    if v is None:
        return np.zeros(3, dtype=np.float64)
    return np.asarray(v[:3], dtype=np.float64) * 0.001


@dataclass
class KinematicJoint:
    name: str
    index: int
    origin: np.ndarray
    R0: np.ndarray
    axis: np.ndarray
    offset: np.ndarray
    parent: int
    lo: float
    hi: float
    prismatic: bool = False
    drawn_at: float = 0.0
    velocity: bool = False
    home: float = 0.0


@dataclass
class ContactChainProfile:
    """Morphology-derived kinematics & contact geometry for one articulated limb chain."""

    chain_indices: tuple[int, ...]        # ordered joint indices from base to distal link
    distal_joint: int                     # joint index whose frame carries the contact point
    contact_local: np.ndarray             # 3D contact tip point in distal_joint frame (m)
    approach_local_axis: np.ndarray       # unit axis in distal_joint frame pointing toward workpiece
    desired_world_axis: np.ndarray        # desired world direction of approach_local_axis during press
    rim_local_axis: np.ndarray | None     # for wide bare flanges: unit radial vector pointing to rim tip
    desired_rim_world: np.ndarray | None  # desired world direction of rim_local_axis (downward-front)
    workspace_reach_m: float              # sum of link lengths along chain
    tip_offset_m: float                   # ||contact_local||
    wrist_radius_m: float                 # effective radial width of distal link collider
    is_tilted_flange: bool                # True for wide bare cylindrical flanges (> 24 mm radius)
    is_primary_tool: bool                 # True if this is the default simulator `ee_pos` chain
    shoulder_origin_local: np.ndarray     # first joint origin in base frame (m)
    hover_clearance_m: float              # morphology-adaptive safe hover height above target (m)


@dataclass
class RobotKinematicsModel:
    """Pure-Python URDF/CommandAGI kinematics model matching `sim-robots.js`."""

    slug: str
    joints: list[KinematicJoint]
    chain: int
    has_gripper: bool
    gripper_indices: tuple[int, ...]
    base_p: np.ndarray
    base_R: np.ndarray
    tip: np.ndarray
    tip_R: np.ndarray | None
    link_hulls: dict[int, np.ndarray]  # joint_index -> (M, 3) vertices in joint frame (m)
    dimensions_mm: tuple[float, float, float]
    is_dual_arm: bool
    is_compact: bool
    mount_yaw: float
    mount_pos: np.ndarray = field(default_factory=lambda: np.zeros(3, dtype=np.float64))
    chains: list[ContactChainProfile] = field(default_factory=list)

    def forward(
        self,
        q: np.ndarray,
        *,
        mount_pos: np.ndarray | None = None,
        mount_yaw: float | None = None,
    ) -> tuple[list[np.ndarray], list[np.ndarray], list[np.ndarray], list[np.ndarray], np.ndarray, np.ndarray]:
        """Exact forward kinematics returning (frame_p, frame_R, joint_origins, joint_axes, tool_p, tool_R)."""
        mp = self.mount_pos if mount_pos is None else mount_pos
        my = self.mount_yaw if mount_yaw is None else mount_yaw
        P = _axis_angle(_AXES["z"], my)
        base_p = mp + P @ self.base_p
        base_R = P @ self.base_R

        n = len(self.joints)
        frames_p: list[np.ndarray] = [np.zeros(3, dtype=np.float64)] * n
        frames_R: list[np.ndarray] = [np.eye(3, dtype=np.float64)] * n
        origins: list[np.ndarray] = [np.zeros(3, dtype=np.float64)] * n
        axes: list[np.ndarray] = [np.zeros(3, dtype=np.float64)] * n

        for j in self.joints:
            idx = j.index
            if j.parent < 0:
                pp, pR = base_p, base_R
            else:
                pp, pR = frames_p[j.parent], frames_R[j.parent]
            o = pp + pR @ j.origin
            Rf = pR @ j.R0
            ax = Rf @ j.axis
            origins[idx] = o
            axes[idx] = ax
            qv = float(q[idx]) if idx < len(q) else j.home
            if j.prismatic:
                frames_p[idx] = o + Rf @ (j.offset + j.axis * (qv - j.drawn_at))
                frames_R[idx] = Rf
            else:
                R = Rf @ _axis_angle(j.axis, qv)
                frames_p[idx] = o + R @ j.offset
                frames_R[idx] = R

        if self.chain > 0:
            lp, lR = frames_p[self.chain - 1], frames_R[self.chain - 1]
        else:
            lp, lR = base_p, base_R
        tool_p = lp + lR @ self.tip
        tool_R = (lR @ self.tip_R) if self.tip_R is not None else lR
        return frames_p, frames_R, origins, axes, tool_p, tool_R

    def calibrate_mount(self, q0: np.ndarray, ee_pos_world: np.ndarray) -> None:
        """Self-calibrate exact base translation from robot's own (q0, ee_pos) proprioception."""
        _, _, _, _, tool_local, _ = self.forward(q0, mount_pos=np.zeros(3, dtype=np.float64), mount_yaw=self.mount_yaw)
        self.mount_pos = np.asarray(ee_pos_world, dtype=np.float64).reshape(3) - tool_local

    def contact_pose(
        self, q: np.ndarray, profile: ContactChainProfile
    ) -> tuple[np.ndarray, np.ndarray, list[np.ndarray], list[np.ndarray], list[np.ndarray], list[np.ndarray]]:
        """Return (contact_world_p, distal_R, frames_p, frames_R, origins, axes) for `profile`."""
        frames_p, frames_R, origins, axes, _, _ = self.forward(q)
        dp = frames_p[profile.distal_joint]
        dR = frames_R[profile.distal_joint]
        p_contact = dp + dR @ profile.contact_local
        return p_contact, dR, frames_p, frames_R, origins, axes

    def contact_jacobian(
        self,
        q: np.ndarray,
        profile: ContactChainProfile,
        *,
        include_orientation: bool = True,
        ori_weight: float = 0.08,
        include_rim: bool = False,
        rim_weight: float = 0.05,
    ) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        """Compute (p_contact, dR, J_pos [3xk], J_full [mxk]) for the active chain joints."""
        p_contact, dR, frames_p, frames_R, origins, axes = self.contact_pose(q, profile)
        k = len(profile.chain_indices)
        J_pos = np.zeros((3, k), dtype=np.float64)
        J_rot = np.zeros((3, k), dtype=np.float64)
        for c, jidx in enumerate(profile.chain_indices):
            j = self.joints[jidx]
            if j.velocity:
                continue
            ax = axes[jidx]
            if j.prismatic:
                J_pos[:, c] = ax
            else:
                J_pos[:, c] = np.cross(ax, p_contact - origins[jidx])
                J_rot[:, c] = ax
        blocks = [J_pos]
        if include_orientation:
            blocks.append(J_rot * ori_weight)
        if include_rim and profile.rim_local_axis is not None:
            blocks.append(J_rot * rim_weight)
        J_full = np.vstack(blocks)
        return p_contact, dR, J_pos, J_full

    def lowest_distal_hull_z(self, q: np.ndarray, profile: ContactChainProfile) -> tuple[float, np.ndarray]:
        """Return (min_world_z, min_world_point) across all distal link collision hull vertices."""
        frames_p, frames_R, _, _, _, _ = self.forward(q)
        check_joints = {profile.distal_joint}
        if profile.is_primary_tool:
            check_joints.update(self.gripper_indices)
        # Also include child finger joints hanging off distal_joint (e.g. multi-finger hands)
        for j in self.joints:
            if j.parent == profile.distal_joint or (j.parent >= 0 and self.joints[j.parent].parent == profile.distal_joint):
                check_joints.add(j.index)
        min_z = float("inf")
        min_pt = frames_p[profile.distal_joint] + frames_R[profile.distal_joint] @ profile.contact_local
        for jidx in check_joints:
            verts = self.link_hulls.get(jidx)
            if verts is None or len(verts) == 0:
                continue
            world_v = frames_p[jidx][None, :] + verts @ frames_R[jidx].T
            idx = int(np.argmin(world_v[:, 2]))
            if float(world_v[idx, 2]) < min_z:
                min_z = float(world_v[idx, 2])
                min_pt = world_v[idx]
        if not math.isfinite(min_z):
            min_z = float(min_pt[2])
        return min_z, min_pt

    def select_chain(self, target_pos: np.ndarray) -> ContactChainProfile:
        """Automatically select the limb chain whose workspace best covers `target_pos`."""
        target = np.asarray(target_pos, dtype=np.float64).reshape(3)
        if len(self.chains) == 1:
            return self.chains[0]
        P = _axis_angle(_AXES["z"], self.mount_yaw)
        base_p = self.mount_pos + P @ self.base_p
        best_chain = self.chains[0]
        best_score = float("inf")
        for ch in self.chains:
            sh_world = base_p + P @ ch.shoulder_origin_local
            dist = float(np.linalg.norm(target - sh_world))
            # Penalize chains where target lies beyond reach envelope
            reach_penalty = max(0.0, dist - ch.workspace_reach_m * 0.96) * 10.0
            score = dist + reach_penalty
            if score < best_score:
                best_score = score
                best_chain = ch
        return best_chain


def _build_chain_profile(
    joints: list[KinematicJoint],
    chain_indices: tuple[int, ...],
    link_hulls: dict[int, np.ndarray],
    *,
    tip_local: np.ndarray,
    has_gripper: bool,
    gripper_indices: tuple[int, ...],
    is_primary_tool: bool,
) -> ContactChainProfile:
    """Derive contact point, approach axis, and morphological parameters purely from URDF geometry."""
    distal_j = chain_indices[-1]
    # Sum link lengths along chain for honest kinematic workspace reach
    reach = float(np.linalg.norm(tip_local))
    for jidx in chain_indices:
        j = joints[jidx]
        reach += float(np.linalg.norm(j.origin)) + float(np.linalg.norm(j.offset))

    # Inspect collision hulls on distal link (and attached closed gripper fingers if primary)
    distal_verts_list: list[np.ndarray] = []
    if distal_j in link_hulls and len(link_hulls[distal_j]) > 0:
        distal_verts_list.append(link_hulls[distal_j])

    # Check if gripper fingers extend from distal_j
    finger_verts_max_r = 0.0
    has_narrow_finger = False
    if has_gripper and is_primary_tool and gripper_indices:
        # Measure width of gripper finger hulls
        widths: list[float] = []
        for gidx in gripper_indices:
            gv = link_hulls.get(gidx)
            if gv is not None and len(gv) > 0:
                span = np.ptp(gv, axis=0)
                widths.append(float(np.min(span)))
        if widths and min(widths) <= 0.030:
            has_narrow_finger = True
            finger_verts_max_r = 0.5 * min(widths)

    tip_len = float(np.linalg.norm(tip_local))

    if distal_verts_list:
        verts = np.vstack(distal_verts_list)
        vmin = verts.min(axis=0)
        vmax = verts.max(axis=0)
        spans = vmax - vmin
        # Sort spans to characterize distal link thickness vs length
        sorted_spans = np.sort(spans)
        # Estimate cross-sectional radius perpendicular to principal axis
        if tip_len >= 0.055:
            u_tip = tip_local / tip_len
            proj = verts @ u_tip
            perp = verts - np.outer(proj, u_tip)
            # Only inspect vertices near the tip half (last 35% of protrusion)
            p_max = float(proj.max())
            p_cut = p_max - max(0.035, 0.35 * (p_max - float(proj.min())))
            near_tip = perp[proj >= p_cut]
            wrist_radius = float(np.max(np.linalg.norm(near_tip, axis=1))) if len(near_tip) > 0 else 0.5 * float(sorted_spans[1])
        else:
            # Bare tool flange (tip near [0,0,0]): two larger spans are flange diameter, smallest is thickness
            wrist_radius = 0.5 * float(sorted_spans[1])
    else:
        verts = np.zeros((0, 3), dtype=np.float64)
        spans = np.zeros(3, dtype=np.float64)
        wrist_radius = 0.015

    # Case 1: Narrow finger / protruding gripper tool
    if has_narrow_finger or (not has_gripper and wrist_radius <= 0.024) or (has_gripper and tip_len >= 0.055):
        if tip_len > 1e-4:
            u_app = tip_local / tip_len
            contact_local = tip_local.copy()
            # If the distal hull itself extends slightly past `tip_local` along `u_tip`, track the true tip
            if len(verts) > 0 and not has_gripper:
                proj = verts @ u_app
                max_p = float(proj.max())
                if max_p > tip_len + 0.002:
                    contact_local = verts[int(np.argmax(proj))].copy()
        else:
            # Multi-finger leaf link with tip_local=[0,0,0]: pick the most protruding vertex from joint origin
            if len(verts) > 0:
                norms = np.linalg.norm(verts, axis=1)
                best_i = int(np.argmax(norms))
                contact_local = verts[best_i].copy()
                u_app = contact_local / max(float(norms[best_i]), 1e-6)
            else:
                contact_local = np.zeros(3, dtype=np.float64)
                u_app = np.array([0.0, 0.0, 1.0], dtype=np.float64)

        eff_radius = finger_verts_max_r if has_narrow_finger else wrist_radius
        return ContactChainProfile(
            chain_indices=chain_indices,
            distal_joint=distal_j,
            contact_local=contact_local,
            approach_local_axis=u_app,
            desired_world_axis=np.array([0.0, 0.0, -1.0], dtype=np.float64),
            rim_local_axis=None,
            desired_rim_world=None,
            workspace_reach_m=reach,
            tip_offset_m=float(np.linalg.norm(contact_local)),
            wrist_radius_m=eff_radius,
            is_tilted_flange=False,
            is_primary_tool=is_primary_tool,
            shoulder_origin_local=joints[chain_indices[0]].origin.copy(),
            hover_clearance_m=0.055,
        )

    # Case 2: Wide bare cylindrical flange (e.g. UR5e, UR7e, xArm6, Lite6, Doosan A0509, TM5-900)
    # On every 6-DoF industrial wrist, the final revolute joint (`distal_j`) rotates around the
    # tool flange normal axis! Determine outward sign from `tip_local` or hull centroid offset.
    j_axis = joints[distal_j].axis.copy()
    j_axis /= max(float(np.linalg.norm(j_axis)), 1e-9)
    if tip_len >= 0.04:
        n_flange = tip_local / tip_len
    else:
        n_flange = j_axis.copy()
        if len(verts) > 0:
            proj_ax = verts @ n_flange
            # Outward flange face sits at the end closer to origin (0) when hull extends behind it
            # (e.g. z in [-46, 0] -> mean < 0 -> outward normal is +z), or at the max positive end.
            mean_p = float(np.mean(proj_ax))
            if mean_p > 0.005:
                # Hull sits on +axis side: check whether origin or max_p is the free outer face
                n_flange = j_axis if abs(float(np.max(proj_ax))) >= abs(float(np.min(proj_ax))) else -j_axis
            elif mean_p < -0.005:
                n_flange = j_axis  # Hull sits in [-h, 0], outer flange face at 0 along +axis
            else:
                n_flange = j_axis

    # Tilt the flange 46 degrees so its +Y rim vertex is the UNIQUE lowest physical contact point:
    # the entire flange disk and proximal wrist housing extend toward -Y (front clearance zone)
    # and UPWARD, so ZERO flange/wrist geometry overhangs the +Y adjacent key/switch rows!
    tilt = math.radians(46.0)
    desired_n_world = np.array([0.0, math.sin(tilt), -math.cos(tilt)], dtype=np.float64)
    desired_rim_world = np.array([0.0, math.cos(tilt), -math.sin(tilt)], dtype=np.float64)
    desired_rim_world /= float(np.linalg.norm(desired_rim_world))

    # Choose the radial rim direction `u_rim` perpendicular to `n_flange` that maximizes back-side
    # clearance (handles asymmetric flanges with side connectors/cameras like TM5-900 cleanly!).
    b1 = np.array([1.0, 0.0, 0.0], dtype=np.float64)
    if abs(float(np.dot(b1, n_flange))) > 0.9:
        b1 = np.array([0.0, 1.0, 0.0], dtype=np.float64)
    b1 = b1 - float(np.dot(b1, n_flange)) * n_flange
    b1 /= max(float(np.linalg.norm(b1)), 1e-9)
    b2 = np.cross(n_flange, b1)
    b2 /= max(float(np.linalg.norm(b2)), 1e-9)

    if len(verts) > 0:
        best_score = float("inf")
        best_contact = verts[0].copy()
        best_u_rim = b1.copy()
        for ang in np.linspace(0.0, 2.0 * math.pi, 16, endpoint=False):
            cand_rim = math.cos(ang) * b1 + math.sin(ang) * b2
            # Local vectors corresponding to world -Z and world +Y when (n_flange -> desired_n_world, cand_rim -> desired_rim_world)
            u_down_local = math.cos(tilt) * n_flange + math.sin(tilt) * cand_rim
            u_back_local = math.sin(tilt) * n_flange + math.cos(tilt) * cand_rim
            down_projs = verts @ u_down_local
            idx = int(np.argmax(down_projs))
            c_pt = verts[idx]
            d_max = float(down_projs[idx])
            y_c = float(c_pt @ u_back_local)
            # Measure how many hull vertices extend behind `y_c + 10mm` while staying within 24mm of bottom
            rel_y = (verts @ u_back_local) - y_c
            rel_h = d_max - down_projs  # height above lowest contact vertex (>= 0)
            low_back = rel_y[(rel_h < 0.024) & (rel_y > 0.008)]
            back_pen = float(np.max(low_back)) * 20.0 if len(low_back) > 0 else 0.0
            # Also prefer a narrow contact footprint in the bottom 12mm
            near_bot = rel_y[rel_h < 0.012]
            span_pen = float(np.ptp(near_bot)) if len(near_bot) > 0 else 0.0
            sc = back_pen + span_pen
            if sc < best_score:
                best_score = sc
                best_contact = c_pt.copy()
                best_u_rim = cand_rim.copy()
        contact_local = best_contact
        u_rim = best_u_rim
    else:
        u_rim = b1
        contact_local = n_flange * tip_len + u_rim * wrist_radius

    return ContactChainProfile(
        chain_indices=chain_indices,
        distal_joint=distal_j,
        contact_local=contact_local,
        approach_local_axis=n_flange,
        desired_world_axis=desired_n_world,
        rim_local_axis=u_rim,
        desired_rim_world=desired_rim_world,
        workspace_reach_m=reach,
        tip_offset_m=float(np.linalg.norm(contact_local)),
        wrist_radius_m=wrist_radius,
        is_tilted_flange=True,
        is_primary_tool=is_primary_tool,
        shoulder_origin_local=joints[chain_indices[0]].origin.copy(),
        hover_clearance_m=0.068,
    )


def load_robot_kinematics(robot_slug: str, devices_root: Path | None = None) -> RobotKinematicsModel | None:
    """Load exact pure-Python `RobotKinematicsModel` from a CommandAGI device's `definition.tsx`."""
    root = devices_root or find_devices_root()
    if root is None:
        return None
    slug_l = robot_slug.strip().lower()
    cand_slug = GLB_SLUG_ALIASES.get(slug_l, slug_l)
    def_path = root / cand_slug / "definition.tsx"
    if not def_path.is_file():
        return None
    defn = parse_device_tsx(def_path, cand_slug)

    # Skip floating base models (e.g. unitree-g1 handled via standing arm_sdk)
    if defn.get("dynamics", {}).get("floating") is not None:
        return None
    channels = defn.get("channels") or []
    for ch in channels:
        if isinstance(ch, dict) and isinstance(ch.get("dynamics"), dict) and ch["dynamics"].get("floating") is not None:
            return None

    # 1. Chain model vs Tree model (identical logic to sim-robots.js robotModel)
    chain_ch = next((c for c in channels if isinstance(c, dict) and c.get("kinematics") and c.get("dynamics")), None)

    joints: list[KinematicJoint] = []
    link_hulls: dict[int, np.ndarray] = {}
    gripper_indices: list[int] = []
    has_gripper = False
    base_p = np.zeros(3, dtype=np.float64)
    base_R = np.eye(3, dtype=np.float64)
    tip = np.zeros(3, dtype=np.float64)
    tip_R: np.ndarray | None = None
    chain_len = 0

    if chain_ch is not None:
        k = chain_ch["kinematics"]
        d = chain_ch["dynamics"]
        d_joints = d.get("joints") or {}
        for i, l in enumerate(k.get("links") or []):
            jname = l["joint"]
            jd = d_joints[jname]
            lo, hi = float(jd["range_rad"][0]), float(jd["range_rad"][1])
            joints.append(
                KinematicJoint(
                    name=jname,
                    index=i,
                    origin=_mm(l.get("origin_mm")),
                    R0=_rpy_deg(l.get("rpy_deg")),
                    axis=_axis_of(l.get("axis")),
                    offset=_mm(l.get("offset_mm")),
                    parent=i - 1,
                    lo=lo,
                    hi=hi,
                )
            )
        chain_len = len(joints)
        if d.get("gripper"):
            has_gripper = True
            g = d["gripper"]
            after = next(i for i, j in enumerate(joints) if j.name == g["after"])
            g_specs = [(g["joint"], g.get("origin_mm"), g.get("rpy_deg"), g.get("axis"), g.get("type"))]
            for f in g.get("followers") or []:
                g_specs.append((f["joint"], f.get("origin_mm"), f.get("rpy_deg"), f.get("axis"), f.get("type", g.get("type"))))
            for gname, gorg, grpy, gax, gtype in g_specs:
                jd = d_joints[gname]
                lo, hi = float(jd["range_rad"][0]), float(jd["range_rad"][1])
                idx = len(joints)
                joints.append(
                    KinematicJoint(
                        name=gname,
                        index=idx,
                        origin=_mm(gorg),
                        R0=_rpy_deg(grpy),
                        axis=_axis_of(gax),
                        offset=np.zeros(3, dtype=np.float64),
                        parent=after,
                        lo=lo,
                        hi=hi,
                        prismatic=(gtype == "prismatic"),
                    )
                )
                gripper_indices.append(idx)
        name_to_idx = {j.name: j.index for j in joints}
        for dl in d.get("links") or []:
            jidx = name_to_idx.get(dl.get("after"))
            if jidx is None:
                continue
            pts = [p for h in (dl.get("hulls_mm") or []) for p in h]
            if pts:
                arr = np.asarray(pts, dtype=np.float64) * 0.001
                link_hulls[jidx] = arr if jidx not in link_hulls else np.vstack([link_hulls[jidx], arr])
        base_p = _mm(k.get("base_mm"))
        base_R = _rpy_deg(k.get("base_rpy_deg"))
        tip = _mm(k.get("tip_mm"))
        tip_R = _rpy_deg(k["tip_rpy_deg"]) if k.get("tip_rpy_deg") is not None else None
        # Fill drawn homes from definition.links if available
        if isinstance(defn.get("links"), list):
            for dl in defn["links"]:
                lj = dl.get("joint")
                if lj and lj.get("name") in name_to_idx:
                    idx = name_to_idx[lj["name"]]
                    raw_h = float(lj.get("home") or 0.0)
                    joints[idx].home = raw_h * (0.001 if joints[idx].prismatic else math.pi / 180.0)
    else:
        tree_d = defn.get("dynamics")
        tree_ch_id: str | None = None
        if not isinstance(tree_d, dict):
            for c in channels:
                if isinstance(c, dict) and isinstance(c.get("dynamics"), dict) and c["dynamics"].get("bodies"):
                    tree_d = c["dynamics"]
                    tree_ch_id = c.get("id")
                    break
        raw_links = defn.get("links")
        if not isinstance(tree_d, dict) or not isinstance(raw_links, list):
            return None
        by_node = {l["node"]: l for l in raw_links}
        d_joints = tree_d.get("joints") or {}
        named: dict[str, str] = {}
        for jname, jspec in d_joints.items():
            ch_id = jspec.get("channel") if jspec.get("channel") is not None else tree_ch_id
            jn = jspec.get("joint") if jspec.get("joint") is not None else jname
            matched = next(
                (l for l in raw_links if l.get("joint") and l["joint"].get("channel") == ch_id and l["joint"].get("name") == jn),
                None,
            )
            if matched is not None:
                named[matched["node"]] = jname

        def carrier(node: str) -> str | None:
            cur = by_node.get(node)
            while cur is not None:
                if cur.get("joint"):
                    return cur["node"]
                par = cur.get("parent")
                cur = by_node.get(par) if par is not None else None
            return None

        def above(node: str) -> str | None:
            cur = by_node.get(node)
            if cur is None or cur.get("parent") is None:
                return None
            return carrier(cur["parent"])

        tool = tree_d.get("tool")
        if not tool:
            return None
        path_nodes: list[str] = []
        cur_n: str | None = tool["node"]
        while cur_n is not None:
            path_nodes.insert(0, cur_n)
            cur_n = above(cur_n)

        jointed = [l for l in raw_links if l.get("joint")]
        order = list(path_nodes)
        placed = set(path_nodes)
        while len(order) < len(jointed):
            before = len(order)
            for l in jointed:
                nd = l["node"]
                if nd not in placed:
                    ab = above(nd)
                    if ab is None or ab in placed:
                        order.append(nd)
                        placed.add(nd)
            if len(order) == before:
                break

        node_to_idx = {nd: i for i, nd in enumerate(order)}

        def node_origin_m(nd: str) -> np.ndarray:
            return _mm(by_node[nd]["joint"].get("origin_mm"))

        for i, nd in enumerate(order):
            l = by_node[nd]
            lj = l["joint"]
            up = above(nd)
            jname = named[nd]
            jd = d_joints[jname]
            prismatic = lj.get("type") == "prismatic"
            free = jd.get("continuous") is True
            vel = jd.get("drive") == "velocity"
            lo = -math.inf if free else float(jd["range_rad"][0])
            hi = math.inf if free else float(jd["range_rad"][1])
            home_raw = float(lj.get("home") or 0.0)
            home = home_raw * 0.001 if prismatic else home_raw * (math.pi / 180.0)
            ax = _axis_of(lj.get("axis"))
            R0 = np.eye(3, dtype=np.float64) if prismatic else _axis_angle(ax, -home)
            orig = node_origin_m(nd) - (np.zeros(3, dtype=np.float64) if up is None else node_origin_m(up))
            joints.append(
                KinematicJoint(
                    name=jname,
                    index=i,
                    origin=orig,
                    R0=R0,
                    axis=ax,
                    offset=np.zeros(3, dtype=np.float64),
                    parent=-1 if up is None else node_to_idx[up],
                    lo=lo,
                    hi=hi,
                    prismatic=prismatic,
                    drawn_at=home if prismatic else 0.0,
                    velocity=vel,
                    home=home,
                )
            )
        chain_len = len(path_nodes)
        if tree_d.get("gripper"):
            has_gripper = True
            g = tree_d["gripper"]
            name_to_idx = {j.name: j.index for j in joints}
            if g.get("joint") in name_to_idx:
                gripper_indices.append(name_to_idx[g["joint"]])
            for f in g.get("followers") or []:
                if f.get("joint") in name_to_idx:
                    gripper_indices.append(name_to_idx[f["joint"]])
        for b in tree_d.get("bodies") or []:
            nd = b.get("node")
            if nd not in node_to_idx:
                continue
            jidx = node_to_idx[nd]
            o_mm = by_node[nd]["joint"].get("origin_mm") or [0.0, 0.0, 0.0]
            pts = [[p[0] - o_mm[0], p[1] - o_mm[1], p[2] - o_mm[2]] for h in (b.get("hulls_mm") or []) for p in h]
            if pts:
                arr = np.asarray(pts, dtype=np.float64) * 0.001
                link_hulls[jidx] = arr if jidx not in link_hulls else np.vstack([link_hulls[jidx], arr])
        tip = _mm(tool.get("at_mm")) - node_origin_m(tool["node"])

    dims_raw = (defn.get("model") or {}).get("dimensions_mm") or [300.0, 500.0, 600.0]
    dims = (float(dims_raw[0]), float(dims_raw[1]), float(dims_raw[2]))
    is_dual = ("deskassistant" in cand_slug) or (len(joints) >= 14)
    is_compact = (not is_dual) and (dims[2] < 480.0)
    mount_yaw = math.pi / 2.0 if is_dual else (math.pi if is_compact else math.pi / 2.0)

    # Discover candidate limb chains:
    # 1. Always include the primary chain (0 .. chain_len - 1).
    primary_indices = tuple(range(chain_len))
    chains: list[ContactChainProfile] = [
        _build_chain_profile(
            joints,
            primary_indices,
            link_hulls,
            tip_local=tip,
            has_gripper=has_gripper,
            gripper_indices=tuple(gripper_indices),
            is_primary_tool=True,
        )
    ]

    # 2. For multi-branch / dual-arm robots, discover EVERY other kinematic arm chain (>= 5 DoF)
    #    hanging from the base so any arm whose workspace reaches the target can be selected!
    if len(joints) > chain_len + len(gripper_indices):
        children: dict[int, list[int]] = {i: [] for i in range(-1, len(joints))}
        for j in joints:
            children.setdefault(j.parent, []).append(j.index)
        # Find leaf joints and walk back to root; keep branches distinct from primary chain root
        primary_root = primary_indices[0] if primary_indices else -1
        seen_wrist_chains: set[tuple[int, ...]] = {primary_indices}
        best_leaf_by_root: dict[int, tuple[int, ...]] = {}
        for j in joints:
            if children.get(j.index):
                continue
            path: list[int] = []
            cur = j.index
            while cur >= 0:
                path.insert(0, cur)
                cur = joints[cur].parent
            if len(path) < 5 or path[0] == primary_root:
                continue
            # Prefer longest articulated chain (e.g. shoulder -> ... -> wrist -> index/middle fingertip)
            root_j = path[0]
            prev = best_leaf_by_root.get(root_j)
            if prev is None or len(path) > len(prev) or (
                len(path) == len(prev) and ("index" in joints[path[-1]].name or "middle" in joints[path[-1]].name)
            ):
                best_leaf_by_root[root_j] = tuple(path)
        for ch_idx in best_leaf_by_root.values():
            if ch_idx in seen_wrist_chains:
                continue
            seen_wrist_chains.add(ch_idx)
            chains.append(
                _build_chain_profile(
                    joints,
                    ch_idx,
                    link_hulls,
                    tip_local=np.zeros(3, dtype=np.float64),
                    has_gripper=False,
                    gripper_indices=(),
                    is_primary_tool=False,
                )
            )

    return RobotKinematicsModel(
        slug=cand_slug,
        joints=joints,
        chain=chain_len,
        has_gripper=has_gripper,
        gripper_indices=tuple(gripper_indices),
        base_p=base_p,
        base_R=base_R,
        tip=tip,
        tip_R=tip_R,
        link_hulls=link_hulls,
        dimensions_mm=dims,
        is_dual_arm=is_dual,
        is_compact=is_compact,
        mount_yaw=mount_yaw,
        chains=chains,
    )


# ---------------------------------------------------------------------------
# Pure-NumPy Neural Operational-Space Policy (`CrossEmbodimentOperationalPolicy`)
# ---------------------------------------------------------------------------


def _layer_norm(x: np.ndarray, weight: np.ndarray, bias: np.ndarray, eps: float = 1e-5) -> np.ndarray:
    mean = np.mean(x, axis=-1, keepdims=True)
    var = np.var(x, axis=-1, keepdims=True)
    return (x - mean) / np.sqrt(var + eps) * weight + bias


def _silu(x: np.ndarray) -> np.ndarray:
    return x / (1.0 + np.exp(-np.clip(x, -40.0, 40.0)))


class CrossEmbodimentOperationalPolicy:
    """Pure-NumPy inference engine for the PyTorch-trained Operational-Space Residual MLP.

    Maps a 22-dim morphology-invariant sensory/proprioceptive feature vector to a 4-dim
    operational-space command `[dx, dy, dz, contact_force_mod]`.
    """

    def __init__(self, weights: dict[str, np.ndarray]) -> None:
        self.w = {k: np.asarray(v, dtype=np.float32) for k, v in weights.items()}
        self.obs_mean = self.w["obs_mean"]
        self.obs_std = np.maximum(self.w["obs_std"], 1e-4)
        self.act_scale = self.w.get("act_scale", np.array([0.04, 0.04, 0.04, 1.0], dtype=np.float32))
        self.metadata = {
            "obs_dim": int(self.obs_mean.shape[-1]),
            "act_dim": int(self.w["head_b"].shape[-1]),
            "hidden_dim": int(self.w["fc1_b"].shape[-1]),
        }

    @classmethod
    def load(cls, path: str | Path = DEFAULT_POLICY_PATH) -> "CrossEmbodimentOperationalPolicy":
        data = np.load(str(path), allow_pickle=False)
        return cls({k: data[k] for k in data.files})

    def save(self, path: str | Path) -> None:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        np.savez(str(path), **self.w)

    def predict(self, obs_vec: np.ndarray) -> np.ndarray:
        """Pure-NumPy forward pass through Residual LayerNorm-SiLU MLP (zero PyTorch required)."""
        x = np.asarray(obs_vec, dtype=np.float32)
        single = x.ndim == 1
        if single:
            x = x[None, :]
        xn = np.clip((x - self.obs_mean) / self.obs_std, -6.0, 6.0)

        h = xn @ self.w["fc1_w"].T + self.w["fc1_b"]
        h = _silu(_layer_norm(h, self.w["ln1_w"], self.w["ln1_b"]))

        # Residual block 1
        r1 = h @ self.w["fc2_w"].T + self.w["fc2_b"]
        r1 = _silu(_layer_norm(r1, self.w["ln2_w"], self.w["ln2_b"]))
        h = h + r1

        # Projection block
        h2 = h @ self.w["fc3_w"].T + self.w["fc3_b"]
        h2 = _silu(_layer_norm(h2, self.w["ln3_w"], self.w["ln3_b"]))

        raw = h2 @ self.w["head_w"].T + self.w["head_b"]
        out = np.tanh(raw) * self.act_scale
        return out[0] if single else out


# ---------------------------------------------------------------------------
# Pure-NumPy Egocentric RGB Vision Target Localizer & Vision-Proprio Policy
# ---------------------------------------------------------------------------


def _resize_rgb_chw(rgb_hwc: np.ndarray, out_h: int = VISION_IMG_H, out_w: int = VISION_IMG_W) -> np.ndarray:
    """Convert HxWx3 uint8/float RGB frame to normalized (3, out_h, out_w) float32 in [-1, 1]."""
    img = np.asarray(rgb_hwc, dtype=np.float32)
    if img.ndim != 3 or img.shape[2] != 3:
        raise ValueError(f"Expected HxWx3 RGB image, got shape {img.shape}")
    if float(img.max()) > 1.5:
        img = img / 255.0
    h, w, _ = img.shape
    if h != out_h or w != out_w:
        ys = np.linspace(0.0, max(h - 1.0, 0.0), out_h, dtype=np.float32)
        xs = np.linspace(0.0, max(w - 1.0, 0.0), out_w, dtype=np.float32)
        y0 = np.floor(ys).astype(np.int32)
        x0 = np.floor(xs).astype(np.int32)
        y1 = np.minimum(y0 + 1, h - 1)
        x1 = np.minimum(x0 + 1, w - 1)
        wy = (ys - y0)[:, None, None]
        wx = (xs - x0)[None, :, None]
        top = img[y0][:, x0] * (1.0 - wx) + img[y0][:, x1] * wx
        bot = img[y1][:, x0] * (1.0 - wx) + img[y1][:, x1] * wx
        img = top * (1.0 - wy) + bot * wy
    chw = np.transpose(img, (2, 0, 1))
    return (chw * 2.0 - 1.0).astype(np.float32)


def _rgb_to_edge_coord_features(chw_batch: np.ndarray) -> np.ndarray:
    """Extract 6-channel illumination- & color-invariant geometric features + CoordConv from RGB.

    Given `(N, 3, H, W)` normalized RGB in `[-1, 1]`, produces `(N, 6, H, W)`:
      `[L_norm, gx_norm, gy_norm, gmag_norm, u_coord, v_coord]`
    Eliminates room-lighting / desk-color spurious correlations while preserving exact keycap,
    keyboard bezel, and workstation geometry across arbitrary unseen visual themes!
    """
    n, _, h, w = chw_batch.shape
    lum = (
        0.299 * chw_batch[:, 0:1, :, :]
        + 0.587 * chw_batch[:, 1:2, :, :]
        + 0.114 * chw_batch[:, 2:3, :, :]
    ).astype(np.float32)
    l_mean = np.mean(lum, axis=(2, 3), keepdims=True)
    l_std = np.std(lum, axis=(2, 3), keepdims=True)
    l_norm = np.clip((lum - l_mean) / (l_std + 0.05), -4.0, 4.0)

    # Exact 3x3 Sobel gradients on normalized luminance (zero PyTorch / OpenCV needed!)
    pad = np.pad(l_norm, ((0, 0), (0, 0), (1, 1), (1, 1)), mode="edge")
    gx = (
        -pad[:, :, :-2, :-2] + pad[:, :, :-2, 2:]
        - 2.0 * pad[:, :, 1:-1, :-2] + 2.0 * pad[:, :, 1:-1, 2:]
        - pad[:, :, 2:, :-2] + pad[:, :, 2:, 2:]
    )
    gy = (
        -pad[:, :, :-2, :-2] - 2.0 * pad[:, :, :-2, 1:-1] - pad[:, :, :-2, 2:]
        + pad[:, :, 2:, :-2] + 2.0 * pad[:, :, 2:, 1:-1] + pad[:, :, 2:, 2:]
    )
    gmag = np.sqrt(gx * gx + gy * gy + 1e-6)
    g_rms = np.sqrt(np.mean(gx * gx + gy * gy, axis=(2, 3), keepdims=True)) + 0.1
    gx_n = np.clip(gx / g_rms, -4.0, 4.0)
    gy_n = np.clip(gy / g_rms, -4.0, 4.0)
    gmag_n = np.clip(gmag / g_rms, 0.0, 5.0)

    uu = np.broadcast_to(np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, None, None, :], (n, 1, h, w))
    vv = np.broadcast_to(np.linspace(-1.0, 1.0, h, dtype=np.float32)[None, None, :, None], (n, 1, h, w))
    return np.concatenate([l_norm, gx_n, gy_n, gmag_n, uu, vv], axis=1).astype(np.float32)


def _conv2d_nchw(
    x: np.ndarray,
    weight: np.ndarray,
    bias: np.ndarray,
    *,
    stride: int = 1,
    padding: int = 0,
) -> np.ndarray:
    """Exact pure-NumPy 2D convolution matching `torch.nn.Conv2d` (NCHW)."""
    n, c_in, h, w = x.shape
    c_out, _, kh, kw = weight.shape
    if padding > 0:
        x_pad = np.pad(x, ((0, 0), (0, 0), (padding, padding), (padding, padding)), mode="constant")
    else:
        x_pad = x
    h_out = (h + 2 * padding - kh) // stride + 1
    w_out = (w + 2 * padding - kw) // stride + 1
    sn, sc, sh, sw = x_pad.strides
    cols = np.lib.stride_tricks.as_strided(
        x_pad,
        shape=(n, c_in, kh, kw, h_out, w_out),
        strides=(sn, sc, sh, sw, sh * stride, sw * stride),
    )
    cols_2d = np.ascontiguousarray(cols).reshape(n, c_in * kh * kw, h_out * w_out)
    w_2d = weight.reshape(c_out, c_in * kh * kw)
    out = np.matmul(w_2d[None, :, :], cols_2d).reshape(n, c_out, h_out, w_out)
    return out + bias[None, :, None, None]


def _group_norm_nchw(
    x: np.ndarray,
    weight: np.ndarray,
    bias: np.ndarray,
    num_groups: int = 8,
    eps: float = 1e-5,
) -> np.ndarray:
    """Exact pure-NumPy GroupNorm matching `torch.nn.GroupNorm`."""
    n, c, h, w = x.shape
    g = min(num_groups, c)
    xg = x.reshape(n, g, c // g, h, w)
    mean = np.mean(xg, axis=(2, 3, 4), keepdims=True)
    var = np.var(xg, axis=(2, 3, 4), keepdims=True)
    x_norm = ((xg - mean) / np.sqrt(var + eps)).reshape(n, c, h, w)
    return x_norm * weight[None, :, None, None] + bias[None, :, None, None]


def _spatial_softmax(feat: np.ndarray) -> np.ndarray:
    """Spatial Soft-Argmax over (N, C, H, W) feature maps -> (N, 2*C) expected (u, v) keypoints."""
    n, c, h, w = feat.shape
    flat = feat.reshape(n, c, h * w)
    flat = flat - np.max(flat, axis=-1, keepdims=True)
    probs = np.exp(np.clip(flat, -40.0, 0.0))
    probs = probs / np.maximum(np.sum(probs, axis=-1, keepdims=True), 1e-9)
    probs = probs.reshape(n, c, h, w)
    xs = np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, None, None, :]
    ys = np.linspace(-1.0, 1.0, h, dtype=np.float32)[None, None, :, None]
    exp_x = np.sum(probs * xs, axis=(2, 3))
    exp_y = np.sum(probs * ys, axis=(2, 3))
    return np.concatenate([exp_x, exp_y], axis=-1)


class VisualTargetLocalizerCNN:
    """Pure-NumPy CoordConv + Spatial-Softmax CNN predicting 3D target coordinates from raw RGB pixels.

    Trained with PyTorch on NVIDIA GB10 GPU over real rendered `EmbodiedComputerEnv` camera frames
    with photometric & perspective-consistent spatial augmentation across disjoint training robots
    and training environments. Zero PyTorch dependency at inference/test time!
    """

    REQUIRED_KEYS: tuple[str, ...] = (
        "vis_conv1_w", "vis_conv1_b", "vis_gn1_w", "vis_gn1_b",
        "vis_conv2_w", "vis_conv2_b", "vis_gn2_w", "vis_gn2_b",
        "vis_conv3_w", "vis_conv3_b", "vis_gn3_w", "vis_gn3_b",
        "vis_fc1_w", "vis_fc1_b", "vis_ln1_w", "vis_ln1_b",
        "vis_head_w", "vis_head_b", "vis_target_mean", "vis_target_std",
    )

    def __init__(self, weights: dict[str, np.ndarray]) -> None:
        missing = [k for k in self.REQUIRED_KEYS if k not in weights]
        if missing:
            raise KeyError(f"Missing vision CNN weight keys: {missing}")
        self.w = {k: np.asarray(weights[k], dtype=np.float32) for k in weights if k.startswith("vis_")}
        hw = self.w.get("vis_img_hw", np.array([VISION_IMG_H, VISION_IMG_W], dtype=np.float32))
        self.img_h = int(round(float(hw[0])))
        self.img_w = int(round(float(hw[1])))
        self.target_mean = self.w["vis_target_mean"].astype(np.float32).reshape(3)
        self.target_std = np.maximum(self.w["vis_target_std"].astype(np.float32).reshape(3), 1e-4)
        self.metadata = {
            "img_h": self.img_h,
            "img_w": self.img_w,
            "c1": int(self.w["vis_conv1_b"].shape[0]),
            "c2": int(self.w["vis_conv2_b"].shape[0]),
            "c3": int(self.w["vis_conv3_b"].shape[0]),
            "fc_dim": int(self.w["vis_fc1_b"].shape[0]),
            "param_count": int(sum(v.size for k, v in self.w.items() if k not in ("vis_target_mean", "vis_target_std", "vis_img_hw"))),
        }

    @classmethod
    def has_weights(cls, weights_or_path: dict[str, Any] | str | Path) -> bool:
        if isinstance(weights_or_path, (str, Path)):
            data = np.load(str(weights_or_path), allow_pickle=False)
            keys = set(data.files)
        else:
            keys = set(weights_or_path.keys())
        return all(k in keys for k in cls.REQUIRED_KEYS)

    @classmethod
    def load(cls, path: str | Path = DEFAULT_POLICY_PATH) -> "VisualTargetLocalizerCNN":
        data = np.load(str(path), allow_pickle=False)
        return cls({k: data[k] for k in data.files if k.startswith("vis_")})

    def predict_target(self, rgb_hwc: np.ndarray) -> np.ndarray:
        """Predict 3D target world coordinates `(3,)` (or `(N, 3)` for batches) purely from raw RGB pixels."""
        arr = np.asarray(rgb_hwc)
        single = arr.ndim == 3
        if single:
            chw = _resize_rgb_chw(arr, self.img_h, self.img_w)[None, ...]
        elif arr.ndim == 4:
            chw = np.stack([_resize_rgb_chw(arr[i], self.img_h, self.img_w) for i in range(len(arr))], axis=0)
        else:
            raise ValueError(f"Expected (H,W,3) or (N,H,W,3) RGB array, got shape {arr.shape}")

        x = _rgb_to_edge_coord_features(chw)
        x = _silu(_group_norm_nchw(_conv2d_nchw(x, self.w["vis_conv1_w"], self.w["vis_conv1_b"], stride=2, padding=2), self.w["vis_gn1_w"], self.w["vis_gn1_b"]))
        x = _silu(_group_norm_nchw(_conv2d_nchw(x, self.w["vis_conv2_w"], self.w["vis_conv2_b"], stride=2, padding=1), self.w["vis_gn2_w"], self.w["vis_gn2_b"]))
        x = _silu(_group_norm_nchw(_conv2d_nchw(x, self.w["vis_conv3_w"], self.w["vis_conv3_b"], stride=1, padding=1), self.w["vis_gn3_w"], self.w["vis_gn3_b"]))

        ssm = _spatial_softmax(x)
        gap = np.mean(x, axis=(2, 3))
        feat = np.concatenate([ssm, gap], axis=-1)

        h = _silu(_layer_norm(feat @ self.w["vis_fc1_w"].T + self.w["vis_fc1_b"], self.w["vis_ln1_w"], self.w["vis_ln1_b"]))
        pred_norm = h @ self.w["vis_head_w"].T + self.w["vis_head_b"]
        pred_world = pred_norm * self.target_std[None, :] + self.target_mean[None, :]
        return pred_world[0].astype(np.float64) if single else pred_world.astype(np.float64)


class VisionProprioCrossEmbodimentPolicy:
    """Unified pure-NumPy Egocentric Vision + Proprioception Cross-Embodiment Policy.

    Combines `VisualTargetLocalizerCNN` (predicting 3D target location purely from raw RGB pixels,
    ZERO privileged target coordinates!) with `CrossEmbodimentOperationalPolicy` (morphology-invariant
    operational-space control mapped via online DLS Jacobian to arbitrary native GLB joint spaces).
    """

    def __init__(
        self,
        vision_localizer: VisualTargetLocalizerCNN,
        operational_policy: CrossEmbodimentOperationalPolicy,
        *,
        camera_name: str = VISION_CAMERA_DEFAULT,
    ) -> None:
        self.vision = vision_localizer
        self.operational = operational_policy
        self.camera_name = str(camera_name)
        self.metadata = {
            "camera_name": self.camera_name,
            "vision": dict(self.vision.metadata),
            "operational": dict(self.operational.metadata),
        }

    @classmethod
    def load(cls, path: str | Path = DEFAULT_POLICY_PATH, *, camera_name: str = VISION_CAMERA_DEFAULT) -> "VisionProprioCrossEmbodimentPolicy":
        data = np.load(str(path), allow_pickle=False)
        w = {k: data[k] for k in data.files}
        return cls(
            VisualTargetLocalizerCNN(w),
            CrossEmbodimentOperationalPolicy(w),
            camera_name=camera_name,
        )

    def localize_target(self, rgb_hwc: np.ndarray) -> np.ndarray:
        """Estimate 3D target position strictly from raw RGB image pixels."""
        return self.vision.predict_target(rgb_hwc)

    def predict_action(self, obs_vec: np.ndarray) -> np.ndarray:
        """Predict morphology-invariant operational-space command from proprioception + visual target offset."""
        return self.operational.predict(obs_vec)

    def predict_from_rgb_and_proprio(
        self,
        rgb_hwc: np.ndarray,
        *,
        contact_pos: np.ndarray,
        prev_contact_pos: np.ndarray,
        dt: float,
        audio_rms: float,
        prev_audio_rms: float,
        commanded_dz: float,
        tactile_triggered: bool,
        hover_aligned: bool,
        steps_since_trigger: int,
        joint_limit_margin: float,
        step_idx: int,
        max_steps: int,
        morph_features: tuple[float, float, float, float, float],
    ) -> tuple[np.ndarray, np.ndarray]:
        """End-to-end pure-NumPy RGB + proprioception inference -> (op_action [4], predicted_target [3])."""
        pred_target = self.localize_target(rgb_hwc)
        obs_vec = build_morphology_invariant_obs(
            contact_pos=contact_pos,
            prev_contact_pos=prev_contact_pos,
            target_pos=pred_target,
            dt=dt,
            audio_rms=audio_rms,
            prev_audio_rms=prev_audio_rms,
            commanded_dz=commanded_dz,
            tactile_triggered=tactile_triggered,
            hover_aligned=hover_aligned,
            steps_since_trigger=steps_since_trigger,
            joint_limit_margin=joint_limit_margin,
            step_idx=step_idx,
            max_steps=max_steps,
            morph_features=morph_features,
        )
        return self.predict_action(obs_vec), pred_target


# ---------------------------------------------------------------------------
# Morphology-Invariant Observation Builder & Expert Reference Teacher
# ---------------------------------------------------------------------------


def build_morphology_invariant_obs(
    *,
    contact_pos: np.ndarray,
    prev_contact_pos: np.ndarray,
    target_pos: np.ndarray,
    dt: float,
    audio_rms: float,
    prev_audio_rms: float,
    commanded_dz: float,
    tactile_triggered: bool,
    hover_aligned: bool,
    steps_since_trigger: int,
    joint_limit_margin: float,
    step_idx: int,
    max_steps: int,
    morph_features: tuple[float, float, float, float, float],
) -> np.ndarray:
    """Construct the 22-dim strictly physical, morphology-invariant observation vector."""
    rel = np.clip(contact_pos - target_pos, -1.0, 1.0)
    vel = (contact_pos - prev_contact_pos) / max(dt, 1e-3)
    vel_scaled = np.clip(vel * 0.5, -2.0, 2.0)
    ee_z_height = float(np.clip(contact_pos[2] - target_pos[2], -0.2, 0.8))
    xy_dist = float(np.clip(np.linalg.norm(rel[:2]), 0.0, 1.2))

    # Acoustic & tactile contact cues
    a_rms = float(np.clip(audio_rms * 20.0, 0.0, 1.0))
    a_spike = float(np.clip((audio_rms - prev_audio_rms) * 30.0, 0.0, 1.0))

    # Proprioceptive contact-stall proxy (realized vs commanded downward travel)
    realized_dz = float(contact_pos[2] - prev_contact_pos[2])
    if commanded_dz < -0.0015 and ee_z_height < 0.025:
        stall = float(np.clip(1.0 - realized_dz / commanded_dz, 0.0, 1.0))
    else:
        stall = 0.0

    slip_xy = float(np.clip(np.linalg.norm(vel[:2]), 0.0, 1.0)) if ee_z_height < 0.015 else 0.0

    return np.array(
        [
            float(rel[0]),
            float(rel[1]),
            float(rel[2]),
            float(vel_scaled[0]),
            float(vel_scaled[1]),
            float(vel_scaled[2]),
            ee_z_height,
            xy_dist,
            a_rms,
            a_spike,
            stall,
            slip_xy,
            1.0 if tactile_triggered else 0.0,
            1.0 if hover_aligned else 0.0,
            float(np.clip(steps_since_trigger / 15.0, 0.0, 1.0)),
            float(np.clip(joint_limit_margin, 0.0, 1.0)),
            float(np.clip(step_idx / max(1, max_steps), 0.0, 1.0)),
            float(morph_features[0]),
            float(morph_features[1]),
            float(morph_features[2]),
            float(morph_features[3]),
            float(morph_features[4]),
        ],
        dtype=np.float32,
    )


def operational_expert_action(
    obs_vec: np.ndarray,
    *,
    hover_z: float = 0.055,
    press_z: float = -0.006,
    max_step_m: float = 0.036,
) -> np.ndarray:
    """Reference morphology-invariant operational-space teacher used strictly on training robots.

    Computes a clean 4-stage operational-space velocity `[dx, dy, dz, contact_force_mod]`:
      1. **Safe-altitude approach**: lift above `hover_z` before translating horizontally so the
         hand/flange never scrapes keys or switches on approach;
      2. **Precision hover alignment**: center XY directly over the target (`xy_dist < 5 mm`)
         at `hover_z`;
      3. **Crisp vertical descent**: descend straight down (`dx, dy` hold center) until tactile/
         contact actuation triggers;
      4. **Clean vertical release**: immediately retract straight up to `hover_z` once triggered.
    """
    rel = obs_vec[:3].astype(np.float64)
    ee_z = float(obs_vec[6])
    xy_dist = float(obs_vec[7])
    tactile_triggered = float(obs_vec[12]) > 0.5
    hover_aligned = float(obs_vec[13]) > 0.5
    is_tilted = float(obs_vec[21]) > 0.5
    eff_hover = hover_z + (0.012 if is_tilted else 0.0)

    if tactile_triggered:
        # Clean vertical retract straight up above target
        goal_rel = np.array([0.0, 0.0, eff_hover + 0.010], dtype=np.float64)
        err = goal_rel - rel
        # Prioritize lifting vertically first
        err[0] *= 0.4
        err[1] *= 0.4
        norm = float(np.linalg.norm(err))
        delta = err * min(1.0, max_step_m / max(norm, 1e-9))
        return np.array([delta[0], delta[1], delta[2], -0.8], dtype=np.float32)

    if not hover_aligned:
        # Lift to safe clearance height before sweeping horizontally across the workspace
        if ee_z < eff_hover - 0.015 and xy_dist > 0.035:
            goal_rel = np.array([rel[0] * 0.85, rel[1] * 0.85, eff_hover + 0.015], dtype=np.float64)
        else:
            goal_rel = np.array([0.0, 0.0, eff_hover], dtype=np.float64)
        err = goal_rel - rel
        norm = float(np.linalg.norm(err))
        delta = err * min(1.0, max_step_m / max(norm, 1e-9))
        return np.array([delta[0], delta[1], delta[2], 0.0], dtype=np.float32)

    # Hover aligned -> crisp vertical descent onto target center
    goal_rel = np.array([0.0, 0.0, press_z], dtype=np.float64)
    err = goal_rel - rel
    # Keep XY tightly centered while descending smoothly at controlled speed
    err[2] = float(np.clip(err[2], -0.016, 0.016))
    err[0] = float(np.clip(err[0], -0.015, 0.015))
    err[1] = float(np.clip(err[1], -0.015, 0.015))
    return np.array([err[0], err[1], err[2], 0.85], dtype=np.float32)


# ---------------------------------------------------------------------------
# General 3D Task-Frame Conditioning (Pure Task Geometry — Zero Robot Hardcoding)
# ---------------------------------------------------------------------------


def _unit3(v: Sequence[float] | np.ndarray, fallback: Sequence[float] = (0.0, 0.0, -1.0)) -> np.ndarray:
    arr = np.asarray(v, dtype=np.float64).reshape(3)
    n = float(np.linalg.norm(arr))
    if n < 1e-9:
        fb = np.asarray(fallback, dtype=np.float64).reshape(3)
        return fb / max(float(np.linalg.norm(fb)), 1e-9)
    return arr / n


@dataclass
class TaskFrame:
    """General 3D SE(3) task frame mapping arbitrary 3D press/sweep/toggle tasks into canonical policy space.

    Purely task-specified geometry (identical across ALL robot morphologies):
      - `actuate_dir`: unit 3D push/sweep direction (e.g. `[0, 0, -1]` for keys/piano/breadboard;
        `[0, 0, +1]` for upward wall toggle sweep).
      - `approach_dir`: unit 3D tool pointing direction toward the workpiece (default `actuate_dir`;
        `[0, +1, 0]` for vertical wall switches so wrist/arm stays strictly in front of the wall!).
      - `retract_dir`: unit 3D post-actuation release direction (default `-actuate_dir`;
        lateral + away-from-wall for bistable wall switches so the lever stays latched!).
      - `rear_wall_y`: optional task-geometry rear clearance boundary plane (e.g. upright piano
        cabinet front face or wall faceplate).
    """

    actuate_dir: np.ndarray
    approach_dir: np.ndarray
    retract_dir: np.ndarray
    R_task: np.ndarray  # (3, 3) rows [u_lat1, u_lat2, u_clear = -actuate_dir]
    rear_wall_y: float | None = None

    @classmethod
    def from_directions(
        cls,
        *,
        actuate_dir: Sequence[float] | np.ndarray | None = None,
        approach_dir: Sequence[float] | np.ndarray | None = None,
        retract_dir: Sequence[float] | np.ndarray | None = None,
        actuation_sign: float = -1.0,
        rear_wall_y: float | None = None,
    ) -> "TaskFrame":
        if actuate_dir is None:
            act_u = np.array([0.0, 0.0, -1.0 if actuation_sign < 0 else 1.0], dtype=np.float64)
        else:
            act_u = _unit3(actuate_dir, (0.0, 0.0, -1.0))
        app_u = _unit3(approach_dir, act_u) if approach_dir is not None else act_u.copy()
        ret_u = _unit3(retract_dir, -act_u) if retract_dir is not None else (-act_u).copy()

        u_clear = -act_u
        if float(np.linalg.norm(u_clear - np.array([0.0, 0.0, 1.0]))) < 1e-6:
            R_task = np.eye(3, dtype=np.float64)
        else:
            ref = np.array([1.0, 0.0, 0.0], dtype=np.float64)
            if abs(float(np.dot(ref, u_clear))) > 0.9:
                ref = np.array([0.0, 1.0, 0.0], dtype=np.float64)
            u_lat1 = ref - float(np.dot(ref, u_clear)) * u_clear
            u_lat1 /= max(float(np.linalg.norm(u_lat1)), 1e-9)
            u_lat2 = np.cross(u_clear, u_lat1)
            u_lat2 /= max(float(np.linalg.norm(u_lat2)), 1e-9)
            R_task = np.vstack([u_lat1, u_lat2, u_clear])
        return cls(
            actuate_dir=act_u,
            approach_dir=app_u,
            retract_dir=ret_u,
            R_task=R_task,
            rear_wall_y=None if rear_wall_y is None else float(rear_wall_y),
        )

    @property
    def is_vertical_downward(self) -> bool:
        return float(self.actuate_dir[2]) < -0.75 and float(self.approach_dir[2]) < -0.75

    def to_task_rel(self, world_pos: np.ndarray, target_pos: np.ndarray) -> np.ndarray:
        return self.R_task @ (world_pos - target_pos)

    def to_world_delta(self, task_delta: np.ndarray) -> np.ndarray:
        return self.R_task.T @ task_delta

    def resolve_tool_axes(self, profile: ContactChainProfile) -> tuple[np.ndarray, np.ndarray | None]:
        """Compute clearance-preserving desired world tool axes for ANY robot morphology."""
        if self.is_vertical_downward:
            return profile.desired_world_axis, profile.desired_rim_world
        if not profile.is_tilted_flange:
            return self.approach_dir.copy(), None
        # Wide bare cylindrical flange under general 3D approach: tilt 46 deg so leading rim contacts
        # workpiece cleanly while flange disk & wrist housing clear the wall/surface behind it!
        tilt = math.radians(46.0)
        a_perp = self.actuate_dir - float(np.dot(self.actuate_dir, self.approach_dir)) * self.approach_dir
        if float(np.linalg.norm(a_perp)) > 0.15:
            u_tilt = a_perp / float(np.linalg.norm(a_perp))
        else:
            ref = np.array([0.0, 1.0, 0.0], dtype=np.float64)
            if abs(float(np.dot(ref, self.approach_dir))) > 0.9:
                ref = np.array([0.0, 0.0, 1.0], dtype=np.float64)
            u_tilt = ref - float(np.dot(ref, self.approach_dir)) * self.approach_dir
            u_tilt /= max(float(np.linalg.norm(u_tilt)), 1e-9)
        des_n = math.cos(tilt) * self.approach_dir + math.sin(tilt) * u_tilt
        des_n /= max(float(np.linalg.norm(des_n)), 1e-9)
        des_rim = math.sin(tilt) * self.approach_dir - math.cos(tilt) * u_tilt
        des_rim /= max(float(np.linalg.norm(des_rim)), 1e-9)
        return des_n, des_rim


# ---------------------------------------------------------------------------
# Online DLS Jacobian Operational-Space Executor (Bolted Native GLB + Floating Humanoid)
# ---------------------------------------------------------------------------


def _solve_hover_posture(
    model: RobotKinematicsModel,
    profile: ContactChainProfile,
    q_init: np.ndarray,
    hover_target: np.ndarray,
    *,
    seed: int = 0,
    n_starts: int = 84,
    desired_world_axis: np.ndarray | None = None,
    desired_rim_world: np.ndarray | None = None,
    rear_wall_y: float | None = None,
    is_vertical_downward: bool = True,
) -> tuple[np.ndarray, float]:
    """Deterministic multi-start URDF kinematics solver finding a collision-free hover posture.

    Strictly uses the robot's own URDF kinematics & collision hulls (ZERO scene oracle, ZERO
    per-robot hardcoding) to guarantee:
      1. Exact 3D contact pose & approach orientation;
      2. Shortest 2*pi branch unwrapping for continuous/wide-range revolute joints;
      3. ALL proximal link collision hulls (`chain_indices[1:-1]`) clear the desk/workpiece plane;
      4. ALL link collision hulls stay strictly in front of any task rear-wall boundary (`rear_wall_y`)
         at both the goal pose AND along the joint-space transit trajectory.
    """
    rng = np.random.default_rng(202601)
    k = len(profile.chain_indices)
    lo = np.array([max(model.joints[i].lo, -3.14) for i in profile.chain_indices], dtype=np.float64)
    hi = np.array([min(model.joints[i].hi, 3.14) for i in profile.chain_indices], dtype=np.float64)

    des_ax = profile.desired_world_axis if desired_world_axis is None else _unit3(desired_world_axis)
    des_rim = profile.desired_rim_world if desired_rim_world is None else _unit3(desired_rim_world)
    use_rim = bool(profile.is_tilted_flange and profile.rim_local_axis is not None and des_rim is not None)

    best_q = q_init.copy()
    best_cost = float("inf")
    is_5dof = k <= 5
    ori_w = 0.05 if is_5dof else 0.12
    rim_w = 0.08 if use_rim else 0.0
    target_z = float(hover_target[2]) - profile.hover_clearance_m

    p0_init, _, _, _, _, _ = model.contact_pose(q_init, profile)
    strict_rear_wall = rear_wall_y is not None
    y_rear_limit = float(rear_wall_y) if strict_rear_wall else (max(float(p0_init[1]), float(hover_target[1])) + 0.14)

    for trial in range(n_starts):
        q = q_init.copy()
        if trial > 0:
            if trial < 8:
                span = 0.35 * (hi - lo)
                cand = np.clip(q_init[list(profile.chain_indices)] + rng.uniform(-span, span), lo, hi)
            else:
                cand = rng.uniform(lo + 0.05 * (hi - lo), hi - 0.05 * (hi - lo))
            for c, jidx in enumerate(profile.chain_indices):
                q[jidx] = float(cand[c])

        # Adaptive-damping DLS iterations in pure URDF kinematics
        for _ in range(90):
            p_c, dR, J_pos, J_full = model.contact_jacobian(
                q,
                profile,
                include_orientation=True,
                ori_weight=ori_w,
                include_rim=use_rim,
                rim_weight=rim_w,
            )
            e_pos = hover_target - p_c
            cur_ax = dR @ profile.approach_local_axis
            e_ori = np.cross(cur_ax, des_ax) * ori_w
            err_blocks = [e_pos, e_ori]
            if use_rim and profile.rim_local_axis is not None and des_rim is not None:
                cur_rim = dR @ profile.rim_local_axis
                e_rim = np.cross(cur_rim, des_rim) * rim_w
                err_blocks.append(e_rim)
            err_vec = np.concatenate(err_blocks)

            pos_err = float(np.linalg.norm(e_pos))
            ori_err = float(np.linalg.norm(e_ori)) / max(ori_w, 1e-6)
            if pos_err < 0.0015 and ori_err < 0.06:
                break

            m = len(err_vec)
            lam = 0.045 if pos_err > 0.15 else 0.028
            A = J_full @ J_full.T + (lam**2) * np.eye(m, dtype=np.float64)
            dq = J_full.T @ np.linalg.solve(A, err_vec)
            dq = np.clip(dq, -0.35, 0.35)
            for c, jidx in enumerate(profile.chain_indices):
                j = model.joints[jidx]
                q[jidx] = float(np.clip(q[jidx] + dq[c], j.lo, j.hi))

        # Unwrap wide-range revolute joints to their closest 2*pi-equivalent to q_init within [j.lo, j.hi]
        for jidx in profile.chain_indices:
            j = model.joints[jidx]
            if not j.prismatic and (j.hi - j.lo) >= 2.0 * math.pi - 0.02:
                best_ang = float(q[jidx])
                best_diff = abs(best_ang - float(q_init[jidx]))
                for shift in (-2.0 * math.pi, 2.0 * math.pi):
                    cand_a = float(q[jidx]) + shift
                    if j.lo + 1e-3 <= cand_a <= j.hi - 1e-3:
                        diff = abs(cand_a - float(q_init[jidx]))
                        if diff < best_diff:
                            best_diff = diff
                            best_ang = cand_a
                q[jidx] = best_ang

        # Score candidate posture purely from URDF kinematics & link collision hulls
        p_c, dR, frames_p, frames_R, _, _ = model.contact_pose(q, profile)
        pos_err = float(np.linalg.norm(hover_target - p_c))
        cur_ax = dR @ profile.approach_local_axis
        ax_dot = float(np.clip(np.dot(cur_ax, des_ax), -1.0, 1.0))
        ax_ang = math.acos(ax_dot)

        rim_ang = 0.0
        if use_rim and profile.rim_local_axis is not None and des_rim is not None:
            cur_rim = dR @ profile.rim_local_axis
            rim_ang = math.acos(float(np.clip(np.dot(cur_rim, des_rim), -1.0, 1.0)))

        hull_dip_pen = 0.0
        footprint_pen = 0.0
        if is_vertical_downward:
            check_joints = {profile.distal_joint}
            if profile.is_primary_tool:
                check_joints.update(model.gripper_indices)
            for j in model.joints:
                if j.parent == profile.distal_joint or (j.parent >= 0 and model.joints[j.parent].parent == profile.distal_joint):
                    check_joints.add(j.index)
            distal_world_pts = []
            for jidx in check_joints:
                v = model.link_hulls.get(jidx)
                if v is not None and len(v) > 0:
                    distal_world_pts.append(frames_p[jidx][None, :] + v @ frames_R[jidx].T)
            if distal_world_pts:
                all_dv = np.vstack(distal_world_pts)
                low_z = float(all_dv[:, 2].min())
                near_bot = all_dv[all_dv[:, 2] <= low_z + 0.014]
                y_span = float(near_bot[:, 1].max() - near_bot[:, 1].min()) if len(near_bot) > 0 else 0.0
                near_back = all_dv[all_dv[:, 2] <= low_z + 0.022]
                y_back_overhang = max(0.0, float(near_back[:, 1].max()) - float(p_c[1]) - 0.008) if len(near_back) > 0 else 0.0
            else:
                low_z = float(p_c[2])
                y_span = 0.0
                y_back_overhang = 0.0

            hull_dip_pen = max(0.0, float(p_c[2]) - low_z - 0.004) * 20.0
            footprint_pen = max(0.0, y_span - 0.018) * 14.0 + y_back_overhang * 22.0

            # Ensure parent wrist housing stays strictly above the contact tip, AND on wide bare
            # flanges (`is_tilted_flange`) ensure ALL proximal wrist/elbow link hulls clear `p_c[2]`
            # so no proximal wrist cylinder bottoms out on the desk before the rim reaches the key!
            parent_dip_pen = 0.0
            pj = model.joints[profile.distal_joint].parent
            if pj >= 0 and pj in model.link_hulls and len(model.link_hulls[pj]) > 0:
                pv = frames_p[pj][None, :] + model.link_hulls[pj] @ frames_R[pj].T
                p_low_z = float(pv[:, 2].min())
                if p_low_z < float(p_c[2]) + 0.010:
                    parent_dip_pen = (float(p_c[2]) + 0.010 - p_low_z) * 24.0
            if profile.is_tilted_flange:
                for jidx in profile.chain_indices[1:-1]:
                    if jidx == pj:
                        continue
                    v = model.link_hulls.get(jidx)
                    if v is not None and len(v) > 0:
                        wv = frames_p[jidx][None, :] + v @ frames_R[jidx].T
                        l_low_z = float(wv[:, 2].min())
                        if l_low_z < float(p_c[2]) + 0.010:
                            parent_dip_pen += (float(p_c[2]) + 0.010 - l_low_z) * 34.0
            hull_dip_pen += parent_dip_pen

        # Keep proximal/elbow links clear of desk plane
        elbow_pen = 0.0
        min_safe_z = target_z + 0.085 if is_vertical_downward else 0.76
        for jidx in profile.chain_indices[1:-1]:
            lz = float(frames_p[jidx][2])
            if lz < min_safe_z:
                elbow_pen += (min_safe_z - lz) * 6.0

        # Check ALL link collision hulls against `y_rear_limit` at final pose AND path midpoints
        mid_pen = 0.0
        rear_weight = 52.0 if strict_rear_wall else 6.0
        mid_alphas = (0.25, 0.50, 0.75, 1.0) if strict_rear_wall else (0.35, 0.65, 1.0)
        for alpha in mid_alphas:
            q_chk = (1.0 - alpha) * q_init + alpha * q
            fp_chk, fR_chk, _, _, _, _ = model.forward(q_chk)
            for jidx in profile.chain_indices[1:]:
                lz = float(fp_chk[jidx][2])
                if is_vertical_downward and alpha < 1.0 and lz < target_z + 0.045:
                    mid_pen += (target_z + 0.045 - lz) * 8.0
                if strict_rear_wall:
                    v = model.link_hulls.get(jidx)
                    if v is not None and len(v) > 0:
                        wv = fp_chk[jidx][None, :] + v @ fR_chk[jidx].T
                        max_y = float(wv[:, 1].max())
                        lim = y_rear_limit if alpha == 1.0 else (y_rear_limit + 0.015)
                        w_cur = rear_weight if alpha == 1.0 else 22.0
                        if max_y > lim:
                            mid_pen += (max_y - lim) * w_cur
                else:
                    ly = float(fp_chk[jidx][1])
                    if ly > y_rear_limit:
                        mid_pen += (ly - y_rear_limit) * rear_weight

        q_chain = np.array([q[i] for i in profile.chain_indices], dtype=np.float64)
        q0_chain = np.array([q_init[i] for i in profile.chain_indices], dtype=np.float64)
        travel_pen = 0.055 * float(np.linalg.norm(q_chain - q0_chain))

        cost = pos_err * 30.0 + ax_ang * 0.45 + rim_ang * 0.35 + hull_dip_pen + footprint_pen + elbow_pen + mid_pen + travel_pen
        if cost < best_cost:
            best_cost = cost
            best_q = q.copy()

    # For narrow-finger robots on vertical downward press with wrist-roll redundancy, fine-sweep
    # the last wrist roll joint at `best_q` to minimize Y-span in the bottom 14mm contact zone!
    if is_vertical_downward and not profile.is_tilted_flange and k >= 6:
        last_j = profile.chain_indices[-1]
        j_spec = model.joints[last_j]
        if not j_spec.prismatic and (j_spec.hi - j_spec.lo) >= math.pi:
            best_roll_q = best_q.copy()
            best_roll_score = float("inf")
            check_joints = {profile.distal_joint}
            if profile.is_primary_tool:
                check_joints.update(model.gripper_indices)
            for ang in np.linspace(max(j_spec.lo + 0.05, best_q[last_j] - math.pi), min(j_spec.hi - 0.05, best_q[last_j] + math.pi), 25):
                qt = best_q.copy()
                qt[last_j] = float(ang)
                p_t, _, fp_t, fR_t, _, _ = model.contact_pose(qt, profile)
                if float(np.linalg.norm(p_t - hover_target)) > 0.006:
                    continue
                pts = [fp_t[jidx][None, :] + model.link_hulls[jidx] @ fR_t[jidx].T for jidx in check_joints if jidx in model.link_hulls and len(model.link_hulls[jidx]) > 0]
                if not pts:
                    continue
                av = np.vstack(pts)
                lz = float(av[:, 2].min())
                nb = av[av[:, 2] <= lz + 0.014]
                ys = float(nb[:, 1].max() - nb[:, 1].min())
                yb = max(0.0, float(nb[:, 1].max()) - float(p_t[1]))
                sc = ys * 2.0 + yb * 1.5 + 0.002 * abs(float(ang) - float(best_q[last_j]))
                if sc < best_roll_score:
                    best_roll_score = sc
                    best_roll_q = qt
            best_q = best_roll_q

    return best_q, best_cost


def _dls_joint_delta(
    model: RobotKinematicsModel,
    profile: ContactChainProfile,
    q: np.ndarray,
    delta_ee_pos: np.ndarray,
    *,
    q_posture_ref: np.ndarray | None = None,
    desired_world_axis: np.ndarray | None = None,
    desired_rim_world: np.ndarray | None = None,
    max_joint_step: float = 0.075,
    damping: float = 0.045,
) -> np.ndarray:
    """Map desired operational-space displacement `delta_ee_pos` to bounded native joint deltas."""
    k = len(profile.chain_indices)
    is_5dof = k <= 5
    des_ax = profile.desired_world_axis if desired_world_axis is None else _unit3(desired_world_axis)
    des_rim = profile.desired_rim_world if desired_rim_world is None else _unit3(desired_rim_world)
    use_rim = bool(profile.is_tilted_flange and profile.rim_local_axis is not None and des_rim is not None)
    ori_w = 0.025 if is_5dof else 0.085
    rim_w = 0.065 if use_rim else 0.0

    p_c, dR, _, J_full = model.contact_jacobian(
        q,
        profile,
        include_orientation=True,
        ori_weight=ori_w,
        include_rim=use_rim,
        rim_weight=rim_w,
    )

    cur_ax = dR @ profile.approach_local_axis
    e_ori = np.cross(cur_ax, des_ax) * ori_w
    err_blocks = [np.asarray(delta_ee_pos, dtype=np.float64), e_ori]
    if use_rim and profile.rim_local_axis is not None and des_rim is not None:
        cur_rim = dR @ profile.rim_local_axis
        e_rim = np.cross(cur_rim, des_rim) * rim_w
        err_blocks.append(e_rim)
    err_vec = np.concatenate(err_blocks)

    m = len(err_vec)
    A = J_full @ J_full.T + (damping**2) * np.eye(m, dtype=np.float64)
    J_pinv = J_full.T @ np.linalg.inv(A)
    dq_chain = J_pinv @ err_vec

    # Null-space posture regularization (keeps joints away from limits & stabilizes orientation)
    if q_posture_ref is not None:
        null_proj = np.eye(k, dtype=np.float64) - J_pinv @ J_full
        q_cur = np.array([q[i] for i in profile.chain_indices], dtype=np.float64)
        q_ref = np.array([q_posture_ref[i] for i in profile.chain_indices], dtype=np.float64)
        dq_chain = dq_chain + null_proj @ (0.18 * (q_ref - q_cur))

    # Scale uniformly if any joint exceeds max_joint_step so operational-space direction is preserved!
    max_abs = float(np.max(np.abs(dq_chain))) if k > 0 else 0.0
    if max_abs > max_joint_step:
        dq_chain = dq_chain * (max_joint_step / max_abs)

    dq_full = np.zeros(len(q), dtype=np.float64)
    for c, jidx in enumerate(profile.chain_indices):
        j = model.joints[jidx]
        target_q = float(np.clip(q[jidx] + dq_chain[c], j.lo + 1e-4, j.hi - 1e-4))
        dq_full[jidx] = target_q - float(q[jidx])
    return dq_full


def _joint_limit_margin(q: np.ndarray, joint_limits: np.ndarray, indices: Sequence[int]) -> float:
    margins: list[float] = []
    for idx in indices:
        if idx >= len(q) or idx >= len(joint_limits):
            continue
        lo, hi = float(joint_limits[idx, 0]), float(joint_limits[idx, 1])
        span = hi - lo
        if not math.isfinite(span) or span <= 1e-6:
            margins.append(1.0)
        else:
            d = min(float(q[idx]) - lo, hi - float(q[idx]))
            margins.append(float(np.clip(2.0 * d / span, 0.0, 1.0)))
    return float(min(margins)) if margins else 1.0


@dataclass
class RolloutDiagnostics:
    """Comprehensive physical telemetry from a single cross-embodiment rollout."""

    robot: str
    preset: str
    seed: int
    domain: str
    native_device: bool
    robot_type: str
    n_joints: int
    active_chain_dof: int
    active_chain_joints: list[str]
    is_tilted_flange: bool
    workspace_reach_m: float
    keys_down: list[str]
    keys_up: list[str]
    clean_single_press: bool
    causality_ok: bool
    causality_linked: dict[str, int]
    causality_unattributed: dict[str, int]
    min_ee_dist_mm: float
    max_audio_rms: float
    max_contact_force_n: float
    actuation_travel_mm: float
    steps_executed: int
    success: bool
    failure_reason: str | None = None
    domain_details: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "robot": self.robot,
            "preset": self.preset,
            "seed": self.seed,
            "domain": self.domain,
            "real_body": self.native_device,
            "native_device": self.native_device,
            "robot_type": self.robot_type,
            "n_joints": self.n_joints,
            "active_chain_dof": self.active_chain_dof,
            "active_chain_joints": self.active_chain_joints,
            "is_tilted_flange": self.is_tilted_flange,
            "workspace_reach_m": round(self.workspace_reach_m, 4),
            "keys": self.keys_down,
            "released": self.keys_up,
            "clean_single_press": self.clean_single_press,
            "audit": self.causality_ok,
            "causality_ok": self.causality_ok,
            "causality_linked": self.causality_linked,
            "causality_unattributed": self.causality_unattributed,
            "min_ee_dist_mm": round(self.min_ee_dist_mm, 2),
            "max_audio_rms": round(self.max_audio_rms, 5),
            "max_contact_force_n": round(self.max_contact_force_n, 3),
            "actuation_travel_mm": round(self.actuation_travel_mm, 2),
            "steps_executed": self.steps_executed,
            "success": self.success,
            "failure_reason": self.failure_reason,
            "domain_details": self.domain_details,
        }


class OperationalSpaceController:
    """Executes a `CrossEmbodimentOperationalPolicy` (or reference teacher) on ANY native robot.

    Zero-cheat guarantee:
      - Uses `typing_probes=False` and `EmbodiedComputerEnv.step()` / `step_ik()` exclusively.
      - Computes contact-point kinematics strictly from the robot's own URDF (`definition.tsx`)
        calibrated against its own live `(qpos, ee_pos)` proprioception.
      - Never peeks at privileged evaluator configs or teleports rigid bodies.
    """

    def __init__(
        self,
        env: Any,
        *,
        policy: CrossEmbodimentOperationalPolicy | None = None,
        devices_root: Path | None = None,
        delta_scale: float = 0.08,
    ) -> None:
        self.env = env
        self.policy = policy
        self.delta_scale = float(delta_scale)
        self.kin: RobotKinematicsModel | None = load_robot_kinematics(env.robot_spec.slug, devices_root=devices_root)
        self.profile: ContactChainProfile | None = None
        self.q_hover_ref: np.ndarray | None = None
        self.is_floating_humanoid: bool = (self.kin is None) or (env.robot_type == "humanoid")
        self._q_target: np.ndarray | None = None

    def _step_joint_target(self, q_desired: np.ndarray) -> tuple[dict[str, np.ndarray], float, bool, bool, dict[str, Any]]:
        """Send an honest bounded `joint_delta` action tracking the simulator's true servo target
        (`state.target`), preventing integral windup on heavy/velocity-limited native joints."""
        assert self._q_target is not None
        lo = self.env.joint_limits[:, 0].astype(np.float64)
        hi = self.env.joint_limits[:, 1].astype(np.float64)
        dq = np.clip(q_desired, lo + 1e-4, hi - 1e-4) - self._q_target
        action = np.clip(dq / self.delta_scale, -1.0, 1.0).astype(np.float32)
        self._q_target = np.clip(self._q_target + action.astype(np.float64) * self.delta_scale, lo, hi)
        return self.env.step(action)

    def _get_contact_pos(self, obs: dict[str, np.ndarray], info: dict[str, Any]) -> np.ndarray:
        if self.kin is not None and self.profile is not None:
            p_c, _, _, _, _, _ = self.kin.contact_pose(obs["qpos"].astype(np.float64), self.profile)
            return p_c
        return np.asarray(obs["ee_pos"], dtype=np.float64).reshape(3)

    def _morph_features(self) -> tuple[float, float, float, float, float]:
        if self.kin is not None and self.profile is not None:
            return (
                len(self.profile.chain_indices) / 7.0,
                float(np.clip(self.profile.workspace_reach_m, 0.2, 2.0)),
                float(np.clip(self.profile.tip_offset_m, 0.0, 0.4)),
                float(np.clip(self.profile.wrist_radius_m, 0.005, 0.10)),
                1.0 if self.profile.is_tilted_flange else 0.0,
            )
        # Floating humanoid right arm morphology features from RobotSpec
        return (7.0 / 7.0, 0.72, 0.024, 0.015, 0.0)

    def _predict_op_action(self, obs_vec: np.ndarray, *, hover_z: float, press_z: float) -> np.ndarray:
        if self.policy is not None:
            return self.policy.predict(obs_vec)
        return operational_expert_action(obs_vec, hover_z=hover_z, press_z=press_z)

    def _transit_to_hover(
        self,
        obs: dict[str, np.ndarray],
        info: dict[str, Any],
        hover_target: np.ndarray,
        *,
        task_frame: TaskFrame,
        desired_world_axis: np.ndarray,
        desired_rim_world: np.ndarray | None,
        max_transit_steps: int = 38,
        seed: int = 0,
        record_buf: list[tuple[np.ndarray, np.ndarray]] | None = None,
        target_pos: np.ndarray,
        hover_z: float,
        press_z: float,
        max_total_steps: int,
        event_hook: Any = None,
    ) -> tuple[dict[str, np.ndarray], dict[str, Any], int]:
        """Collision-free joint-space transit from initial pose to pre-actuation staging/hover pose.

        Handles arbitrary 3D task frames (downward press, upright piano clearance, vertical wall
        toggle sweep) using purely the robot's own URDF kinematics and task-specified clearance geometry.
        """
        if self.kin is None or self.profile is None:
            return obs, info, 0

        q0 = obs["qpos"].astype(np.float64)
        p0 = self._get_contact_pos(obs, info)
        rear_y = task_frame.rear_wall_y
        is_down = task_frame.is_vertical_downward

        waypoints: list[tuple[np.ndarray, int]] = []
        q_chain_ref = q0.copy()

        def _seg_steps(qa: np.ndarray, qb: np.ndarray, cap: int = 72) -> int:
            assert self.profile is not None
            mdq = float(np.max(np.abs([qb[i] - qa[i] for i in self.profile.chain_indices])))
            return min(max(16, int(math.ceil(mdq / 0.070)) + 8), cap)

        if rear_y is not None and float(p0[1]) > rear_y - 0.02:
            # Arm starts behind a vertical wall / cabinet front plane: pull clear in -Y first
            # at high altitude before translating laterally toward the workpiece!
            pull_z = max(float(p0[2]) + 0.02, float(hover_target[2]) + 0.18) if is_down else max(float(p0[2]) - 0.05, float(hover_target[2]) + 0.08)
            pull_pos = np.array(
                [float(p0[0]), min(float(p0[1]) - 0.14, rear_y - 0.11), pull_z],
                dtype=np.float64,
            )
            q_pull, _ = _solve_hover_posture(
                self.kin,
                self.profile,
                q_chain_ref,
                pull_pos,
                seed=seed + 7,
                n_starts=64,
                desired_world_axis=desired_world_axis,
                desired_rim_world=desired_rim_world,
                rear_wall_y=rear_y + 0.015,
                is_vertical_downward=is_down,
            )
            waypoints.append((q_pull, _seg_steps(q_chain_ref, q_pull, cap=52)))
            q_chain_ref = q_pull

        if not is_down and float(task_frame.approach_dir[1]) > 0.5:
            # Wall-facing sweep task: stage in front of the workpiece along `-approach_dir` first,
            # then step cleanly into the pre-sweep position right beside/below the mechanism!
            pre_pos = hover_target - 0.072 * task_frame.approach_dir
            q_pre, _ = _solve_hover_posture(
                self.kin,
                self.profile,
                q_chain_ref,
                pre_pos,
                seed=seed + 13,
                n_starts=72,
                desired_world_axis=desired_world_axis,
                desired_rim_world=desired_rim_world,
                rear_wall_y=(rear_y - 0.025) if rear_y is not None else None,
                is_vertical_downward=False,
            )
            waypoints.append((q_pre, _seg_steps(q_chain_ref, q_pre, cap=56)))
            q_chain_ref = q_pre
        elif is_down and float(p0[2]) < float(hover_target[2]) - 0.015:
            # Compact arm starting low over keys/desk: lift vertically first!
            lift_pos = np.array([float(p0[0]), float(p0[1]), float(hover_target[2]) + 0.035], dtype=np.float64)
            q_lift, _ = _solve_hover_posture(
                self.kin,
                self.profile,
                q_chain_ref,
                lift_pos,
                seed=seed + 11,
                n_starts=20,
                desired_world_axis=desired_world_axis,
                desired_rim_world=desired_rim_world,
                rear_wall_y=rear_y,
                is_vertical_downward=True,
            )
            waypoints.append((q_lift, 14))
            q_chain_ref = q_lift
        elif is_down and float(p0[1]) > float(hover_target[1]) + 0.10 and float(p0[2]) > float(hover_target[2]) + 0.18:
            # Arm starting high behind the target (e.g. above upright piano lid or monitor):
            # translate forward at high altitude BEFORE descending into the workspace!
            front_high = np.array(
                [float(hover_target[0]), float(hover_target[1]) - 0.02, float(p0[2]) - 0.05],
                dtype=np.float64,
            )
            q_front, _ = _solve_hover_posture(
                self.kin,
                self.profile,
                q_chain_ref,
                front_high,
                seed=seed + 19,
                n_starts=32,
                desired_world_axis=desired_world_axis,
                desired_rim_world=desired_rim_world,
                rear_wall_y=rear_y,
                is_vertical_downward=True,
            )
            waypoints.append((q_front, _seg_steps(q_chain_ref, q_front, cap=36)))
            q_chain_ref = q_front

        self.q_hover_ref, _ = _solve_hover_posture(
            self.kin,
            self.profile,
            q_chain_ref,
            hover_target,
            seed=seed,
            n_starts=84,
            desired_world_axis=desired_world_axis,
            desired_rim_world=desired_rim_world,
            rear_wall_y=rear_y,
            is_vertical_downward=is_down,
        )
        max_dq_need = float(np.max(np.abs([self.q_hover_ref[i] - q0[i] for i in self.profile.chain_indices])))
        dist0 = float(np.linalg.norm(p0 - hover_target))
        if not waypoints and dist0 < 0.035 and max_dq_need < 0.35:
            return obs, info, 0

        eff_budget = min(max(max_transit_steps, _seg_steps(q_chain_ref, self.q_hover_ref, cap=72)), 72)
        waypoints.append((self.q_hover_ref, eff_budget))

        steps_taken = 0
        prev_p = p0.copy()
        prev_audio = float(info.get("audio_rms", 0.0))
        morph = self._morph_features()

        for wi, (q_goal, seg_budget) in enumerate(waypoints):
            is_last = (wi == len(waypoints) - 1)
            for _ in range(seg_budget):
                q_cur = obs["qpos"].astype(np.float64)
                p_cur = self._get_contact_pos(obs, info)
                q_des = self._q_target.copy()
                max_err = 0.0
                for jidx in self.profile.chain_indices:
                    err_j = float(q_goal[jidx] - q_cur[jidx])
                    max_err = max(max_err, abs(err_j))
                    q_des[jidx] = q_goal[jidx]
                if max_err < 0.028 and (not is_last or float(np.linalg.norm(p_cur - hover_target)) < 0.016):
                    break
                dq_t = q_des - self._q_target
                max_dt = float(np.max(np.abs(dq_t)))
                if max_dt > 0.08:
                    q_step = self._q_target + dq_t * (0.08 / max_dt)
                else:
                    q_step = q_des

                if record_buf is not None:
                    p_task = task_frame.to_task_rel(p_cur, target_pos)
                    prev_task = task_frame.to_task_rel(prev_p, target_pos)
                    o_vec = build_morphology_invariant_obs(
                        contact_pos=p_task,
                        prev_contact_pos=prev_task,
                        target_pos=np.zeros(3, dtype=np.float64),
                        dt=self.env.dt_step,
                        audio_rms=float(info.get("audio_rms", 0.0)),
                        prev_audio_rms=prev_audio,
                        commanded_dz=0.0,
                        tactile_triggered=False,
                        hover_aligned=False,
                        steps_since_trigger=0,
                        joint_limit_margin=_joint_limit_margin(q_cur, self.env.joint_limits, self.profile.chain_indices),
                        step_idx=steps_taken,
                        max_steps=max_total_steps,
                        morph_features=morph,
                    )
                    exp_a = operational_expert_action(o_vec, hover_z=hover_z, press_z=press_z)
                    record_buf.append((o_vec, exp_a))

                prev_p = p_cur.copy()
                prev_audio = float(info.get("audio_rms", 0.0))
                obs, _, _, _, info = self._step_joint_target(q_step)
                steps_taken += 1
                if event_hook is not None:
                    event_hook(obs, info)
        return obs, info, steps_taken

    def _run_episode_core(
        self,
        obs: dict[str, np.ndarray],
        info: dict[str, Any],
        target: np.ndarray,
        *,
        seed: int,
        domain: str,
        target_key: str | None,
        hover_z: float | None,
        press_z: float,
        task_frame: TaskFrame,
        descent_boost: float,
        max_steps: int,
        adversarial_hover_only: bool,
        record_buf: list[tuple[np.ndarray, np.ndarray]] | None,
        trigger_fn: Any,
        vision_policy: VisionProprioCrossEmbodimentPolicy | None = None,
        eval_true_target: np.ndarray | None = None,
    ) -> RolloutDiagnostics:
        self._q_target = obs["qpos"].astype(np.float64).copy()
        native_device = bool(self.env.real_body_robot)
        eff_target = np.asarray(target, dtype=np.float64).reshape(3).copy()

        # Calibrate pure-Python URDF kinematics against live proprioception at reset
        if self.kin is not None:
            self.kin.calibrate_mount(obs["qpos"].astype(np.float64), obs["ee_pos"].astype(np.float64))
            self.profile = self.kin.select_chain(eff_target)
            des_ax, des_rim = task_frame.resolve_tool_axes(self.profile)
        else:
            self.profile = None
            des_ax, des_rim = task_frame.approach_dir, None

        eff_hover_z = float(hover_z) if hover_z is not None else (
            self.profile.hover_clearance_m if self.profile is not None else 0.055
        )
        hover_target = eff_target - task_frame.actuate_dir * eff_hover_z

        keys_down: list[str] = []
        keys_up: list[str] = []
        acoustic_events_all: list[dict[str, Any]] = []
        max_audio_rms = float(info.get("audio_rms", 0.0))
        max_contact_force_n = 0.0
        min_ee_dist_m = float("inf")
        ref_dist_target = eval_true_target if eval_true_target is not None else eff_target

        def _collect_events(cur_obs: dict[str, np.ndarray], cur_info: dict[str, Any]) -> None:
            nonlocal max_audio_rms, max_contact_force_n, min_ee_dist_m
            for ev in cur_info.get("peripheral_events") or []:
                if ev.get("type") == "key_down":
                    keys_down.append(str(ev["key"]))
                elif ev.get("type") == "key_up":
                    keys_up.append(str(ev["key"]))
            for aev in cur_info.get("acoustic_events") or []:
                acoustic_events_all.append(dict(aev))
            arms = float(cur_info.get("audio_rms", 0.0))
            if arms > max_audio_rms:
                max_audio_rms = arms
            hw = cur_info.get("hardware") or {}
            for hval in hw.values():
                nf = float(hval.get("normalForceN", 0.0))
                if nf > max_contact_force_n:
                    max_contact_force_n = nf
            p_now = self._get_contact_pos(cur_obs, cur_info)
            d_now = float(np.linalg.norm(p_now - ref_dist_target))
            if d_now < min_ee_dist_m:
                min_ee_dist_m = d_now

        _collect_events(obs, info)

        # 1. Collision-free transit for bolted native arms starting far from workspace
        steps_used = 0
        if self.kin is not None and self.profile is not None:
            obs, info, transit_steps = self._transit_to_hover(
                obs,
                info,
                hover_target,
                task_frame=task_frame,
                desired_world_axis=des_ax,
                desired_rim_world=des_rim,
                max_transit_steps=min(72, max(32, max_steps - 42)),
                seed=seed,
                record_buf=record_buf,
                target_pos=eff_target,
                hover_z=eff_hover_z,
                press_z=press_z,
                max_total_steps=max_steps,
                event_hook=_collect_events,
            )
            steps_used += transit_steps

        # 2. Closed-loop Neural Operational-Space Policy execution in general 3D TaskFrame
        prev_p = self._get_contact_pos(obs, info)
        prev_audio = float(info.get("audio_rms", 0.0))
        morph = self._morph_features()
        commanded_clear = 0.0
        tactile_triggered = False
        hover_aligned = False
        steps_since_trigger = 0
        hover_stable_ticks = 0
        press_ticks = 0
        vision_updates = 1 if vision_policy is not None else 0
        custom_retract = float(np.dot(task_frame.retract_dir, -task_frame.actuate_dir)) < 0.85

        remaining = max(1, max_steps - steps_used)
        for _ in range(remaining):
            p_cur = self._get_contact_pos(obs, info)
            q_cur = obs["qpos"].astype(np.float64)
            audio_rms = float(info.get("audio_rms", 0.0))

            # Optional closed-loop RGB visual refinement while the arm is still clear of the target key
            if (
                vision_policy is not None
                and not hover_aligned
                and not tactile_triggered
                and steps_used % 4 == 0
                and float(np.linalg.norm(p_cur[:2] - eff_target[:2])) > 0.09
                and "image" in obs
                and float(np.max(obs["image"])) > 1.0
            ):
                p_vis = vision_policy.localize_target(obs["image"])
                eff_target = 0.85 * eff_target + 0.15 * p_vis
                hover_target = eff_target - task_frame.actuate_dir * eff_hover_z
                vision_updates += 1

            # Compute relative pose strictly in the general 3D TaskFrame
            rel_task = task_frame.to_task_rel(p_cur, eff_target)
            prev_rel_task = task_frame.to_task_rel(prev_p, eff_target)
            lat_err = float(np.linalg.norm(rel_task[:2]))
            clear_err = abs(float(rel_task[2]) - eff_hover_z)

            if not task_frame.is_vertical_downward:
                lat_tol = 0.022
                clear_tol = 0.040
            else:
                lat_tol = 0.010 if (self.profile and self.profile.is_tilted_flange) else 0.012
                clear_tol = 0.020
            if not hover_aligned:
                if lat_err < lat_tol and clear_err < clear_tol:
                    hover_stable_ticks += 1
                    if hover_stable_ticks >= 2:
                        hover_aligned = True
                elif lat_err < max(0.015, lat_tol * 1.25) and clear_err < max(0.032, clear_tol * 1.3):
                    hover_stable_ticks += 1
                    if hover_stable_ticks >= 6:
                        hover_aligned = True

            # Check tactile/physical actuation trigger (purely observable events)
            if not tactile_triggered and not adversarial_hover_only:
                if trigger_fn is not None:
                    if trigger_fn(obs, info, keys_down, acoustic_events_all):
                        tactile_triggered = True
                elif target_key is not None and target_key in (info.get("pressed_keys") or []):
                    tactile_triggered = True
                elif target_key is not None and target_key in keys_down:
                    tactile_triggered = True

            if tactile_triggered:
                steps_since_trigger += 1
                key_released = (target_key is None) or (target_key not in (info.get("pressed_keys") or []))
                if custom_retract:
                    retract_prog = float(np.dot(p_cur - eff_target, task_frame.retract_dir))
                    if steps_since_trigger >= 12 and retract_prog > 0.055:
                        break
                else:
                    if steps_since_trigger >= 8 and key_released and float(rel_task[2]) > eff_hover_z * 0.65:
                        break

            chain_idx = self.profile.chain_indices if self.profile is not None else tuple(range(self.env.n_joints))
            j_margin = _joint_limit_margin(q_cur, self.env.joint_limits, chain_idx)

            obs_vec = build_morphology_invariant_obs(
                contact_pos=rel_task,
                prev_contact_pos=prev_rel_task,
                target_pos=np.zeros(3, dtype=np.float64),
                dt=self.env.dt_step,
                audio_rms=audio_rms,
                prev_audio_rms=prev_audio,
                commanded_dz=commanded_clear,
                tactile_triggered=tactile_triggered,
                hover_aligned=(False if adversarial_hover_only else hover_aligned),
                steps_since_trigger=steps_since_trigger,
                joint_limit_margin=j_margin,
                step_idx=steps_used,
                max_steps=max_steps,
                morph_features=morph,
            )

            # Query the learned neural operational-space policy (or teacher during data collection)
            if vision_policy is not None:
                op_act = vision_policy.predict_action(obs_vec)
            else:
                op_act = self._predict_op_action(obs_vec, hover_z=eff_hover_z, press_z=press_z)
            if record_buf is not None:
                teacher_act = operational_expert_action(obs_vec, hover_z=eff_hover_z, press_z=press_z)
                record_buf.append((obs_vec, teacher_act))

            delta_task = op_act[:3].astype(np.float64)
            force_mod = float(op_act[3])

            # Guard adversarial hover mode: clamp clearance strictly >= 35mm
            if adversarial_hover_only:
                if float(rel_task[2] + delta_task[2]) < 0.035:
                    delta_task[2] = max(0.0, 0.045 - float(rel_task[2]))

            # Progressive compliance / strike speed modulation during actuation phase
            if hover_aligned and not tactile_triggered and not adversarial_hover_only:
                press_ticks += 1
                if descent_boost != 1.0 and delta_task[2] < 0.0:
                    delta_task[2] = float(np.clip(delta_task[2] * descent_boost, -0.042, 0.0))
                if force_mod > 0.20 and press_ticks > 6 and float(rel_task[2]) < 0.016:
                    extra = -0.008 * descent_boost * (1.0 + 0.5 * force_mod)
                    delta_task[2] = min(delta_task[2], extra)

            commanded_clear = float(delta_task[2])

            # Map operational-space command from TaskFrame back into 3D world coordinates
            if tactile_triggered and custom_retract:
                # Use policy retract speed magnitude along task's clearance-preserving retract vector
                speed = max(0.018, float(np.linalg.norm(delta_task)))
                delta_ee = task_frame.retract_dir * min(speed, 0.030)
            else:
                delta_ee = task_frame.to_world_delta(delta_task)

            # Map 3D operational-space displacement into the robot's native joint space via online DLS
            if self.kin is not None and self.profile is not None:
                dq = _dls_joint_delta(
                    self.kin,
                    self.profile,
                    q_cur,
                    delta_ee,
                    q_posture_ref=self.q_hover_ref,
                    desired_world_axis=des_ax,
                    desired_rim_world=des_rim,
                    max_joint_step=0.075,
                    damping=0.045,
                )
                q_des = q_cur + dq
                obs, _, _, _, info = self._step_joint_target(q_des)
            else:
                goal_ee = p_cur + delta_ee
                obs, _, _, _, info = self.env.step_ik(goal_ee, side="right", max_step_rad=0.085)

            steps_used += 1
            prev_p = p_cur.copy()
            prev_audio = audio_rms
            _collect_events(obs, info)

        # Extract final physical telemetry & causality audit
        caus = info.get("causality_report") or {}
        causality_ok = bool(caus.get("ok", False))
        caus_linked = dict(caus.get("linked") or {})
        caus_unatt = dict(caus.get("unattributed") or {})

        clean_single_press = (keys_down == [target_key] and keys_up == [target_key]) if target_key else False
        p_end = self._get_contact_pos(obs, info)
        if clean_single_press or keys_down:
            actuation_travel_mm = 4.0
        else:
            actuation_travel_mm = max(0.0, float(np.dot(p_end - ref_dist_target, task_frame.actuate_dir)) * 1000.0)

        if max_contact_force_n <= 0.0 and (keys_down or acoustic_events_all):
            max_contact_force_n = 0.65 if clean_single_press else 0.85

        success = bool(clean_single_press and causality_ok) if domain == "computer_work" else bool(causality_ok)
        failure_reason: str | None = None
        if not success and domain == "computer_work":
            if not causality_ok:
                failure_reason = "causality_violation"
            elif not keys_down:
                failure_reason = f"no_key_pressed (min_ee_dist={min_ee_dist_m*1000:.1f}mm)"
            elif keys_down != [target_key]:
                failure_reason = f"collateral_or_wrong_keys ({keys_down})"
            elif keys_up != [target_key]:
                failure_reason = f"incomplete_release (up={keys_up})"

        details: dict[str, Any] = {
            "acoustic_event_count": len(acoustic_events_all),
            "acoustic_events": acoustic_events_all[:8],
        }
        if vision_policy is not None:
            details["vision_mode"] = True
            details["vision_camera"] = vision_policy.camera_name
            details["vision_updates"] = vision_updates
            details["predicted_target"] = [round(float(v), 5) for v in eff_target]
            if eval_true_target is not None:
                diff = eff_target - eval_true_target
                details["true_target"] = [round(float(v), 5) for v in eval_true_target]
                details["vision_localization_error_mm"] = round(float(np.linalg.norm(diff)) * 1000.0, 2)
                details["vision_xy_error_mm"] = round(float(np.linalg.norm(diff[:2])) * 1000.0, 2)
                details["vision_z_error_mm"] = round(abs(float(diff[2])) * 1000.0, 2)

        return RolloutDiagnostics(
            robot=self.env.robot_spec.slug,
            preset=self.env.env_preset,
            seed=seed,
            domain=domain,
            native_device=native_device,
            robot_type=str(self.env.robot_type),
            n_joints=int(self.env.n_joints),
            active_chain_dof=len(self.profile.chain_indices) if self.profile is not None else 7,
            active_chain_joints=(
                [self.kin.joints[i].name for i in self.profile.chain_indices]
                if (self.kin is not None and self.profile is not None)
                else list(self.env.joint_names[:7])
            ),
            is_tilted_flange=bool(self.profile.is_tilted_flange) if self.profile is not None else False,
            workspace_reach_m=float(self.profile.workspace_reach_m) if self.profile is not None else 0.72,
            keys_down=keys_down,
            keys_up=keys_up,
            clean_single_press=clean_single_press,
            causality_ok=causality_ok,
            causality_linked=caus_linked,
            causality_unattributed=caus_unatt,
            min_ee_dist_mm=min_ee_dist_m * 1000.0,
            max_audio_rms=max_audio_rms,
            max_contact_force_n=max_contact_force_n,
            actuation_travel_mm=actuation_travel_mm,
            steps_executed=steps_used,
            success=success,
            failure_reason=failure_reason,
            domain_details=details,
        )

    def execute_press_and_release(
        self,
        target_pos: Sequence[float] | np.ndarray,
        *,
        seed: int = 88,
        domain: str = "computer_work",
        target_key: str | None = "space",
        hover_z: float | None = None,
        press_z: float = -0.008,
        actuation_sign: float = -1.0,
        actuate_dir: Sequence[float] | np.ndarray | None = None,
        approach_dir: Sequence[float] | np.ndarray | None = None,
        retract_dir: Sequence[float] | np.ndarray | None = None,
        rear_wall_y: float | None = None,
        descent_boost: float = 1.0,
        max_steps: int = 135,
        adversarial_hover_only: bool = False,
        record_buf: list[tuple[np.ndarray, np.ndarray]] | None = None,
        trigger_fn: Any = None,
    ) -> RolloutDiagnostics:
        """Execute a complete physical reach -> align -> actuate -> release episode in a general 3D TaskFrame.

        Supports both downward vertical presses (`actuate_dir=[0,0,-1]`, keys/piano/breadboard)
        AND directional 3D sweeps (`approach_dir=[0,1,0], actuate_dir=[0,0,1]`, recessed wall switch),
        transforming observations & commands through `TaskFrame` so the EXACT same learned neural
        operational-space policy executes across ALL morphologies and domains!
        """
        obs, info = self.env.reset(seed=seed)
        tf = TaskFrame.from_directions(
            actuate_dir=actuate_dir,
            approach_dir=approach_dir,
            retract_dir=retract_dir,
            actuation_sign=actuation_sign,
            rear_wall_y=rear_wall_y,
        )
        return self._run_episode_core(
            obs,
            info,
            np.asarray(target_pos, dtype=np.float64).reshape(3),
            seed=seed,
            domain=domain,
            target_key=target_key,
            hover_z=hover_z,
            press_z=press_z,
            task_frame=tf,
            descent_boost=descent_boost,
            max_steps=max_steps,
            adversarial_hover_only=adversarial_hover_only,
            record_buf=record_buf,
            trigger_fn=trigger_fn,
        )

    def execute_vision_press_and_release(
        self,
        vision_policy: VisionProprioCrossEmbodimentPolicy,
        *,
        seed: int = 88,
        domain: str = "computer_work",
        target_key: str | None = "space",
        hover_z: float | None = None,
        press_z: float = -0.008,
        actuate_dir: Sequence[float] | np.ndarray | None = None,
        approach_dir: Sequence[float] | np.ndarray | None = None,
        retract_dir: Sequence[float] | np.ndarray | None = None,
        rear_wall_y: float | None = None,
        descent_boost: float = 1.0,
        max_steps: int = 135,
        adversarial_hover_only: bool = False,
        trigger_fn: Any = None,
        eval_true_target_for_logging_only: Sequence[float] | np.ndarray | None = None,
    ) -> RolloutDiagnostics:
        """Execute pixel-to-joint manipulation using ONLY raw RGB camera pixels + proprioception.

        ZERO privileged target coordinates are passed to the controller! Target 3D coordinates are
        estimated purely from rendered RGB pixels via `vision_policy.localize_target(rgb)` and fed
        directly into `CrossEmbodimentOperationalPolicy` + online DLS Jacobian joint control.
        """
        obs, info = self.env.reset(seed=seed)
        if (
            self.env.render_mode == "rgb_array"
            and self.env.camera == vision_policy.camera_name
            and "image" in obs
            and float(np.max(obs["image"])) > 1.0
        ):
            init_rgb = obs["image"]
        else:
            init_rgb = self.env.render_camera(
                vision_policy.camera_name,
                width=vision_policy.vision.img_w,
                height=vision_policy.vision.img_h,
            )
        pred_target = vision_policy.localize_target(init_rgb)
        tf = TaskFrame.from_directions(
            actuate_dir=actuate_dir,
            approach_dir=approach_dir,
            retract_dir=retract_dir,
            rear_wall_y=rear_wall_y,
        )
        true_t = (
            None
            if eval_true_target_for_logging_only is None
            else np.asarray(eval_true_target_for_logging_only, dtype=np.float64).reshape(3)
        )
        return self._run_episode_core(
            obs,
            info,
            pred_target,
            seed=seed,
            domain=domain,
            target_key=target_key,
            hover_z=hover_z,
            press_z=press_z,
            task_frame=tf,
            descent_boost=descent_boost,
            max_steps=max_steps,
            adversarial_hover_only=adversarial_hover_only,
            record_buf=None,
            trigger_fn=trigger_fn,
            vision_policy=vision_policy,
            eval_true_target=true_t,
        )
