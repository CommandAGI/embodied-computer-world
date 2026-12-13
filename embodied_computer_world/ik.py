"""Morphology-agnostic damped-least-squares Jacobian IK solver for ALL 591 CommandAGI robots.

Given any MuJoCo model built from any robot in the CommandAGI Assets Library (arm, humanoid,
dual-arm, dexterous hand on gantry, quadruped, mobile manipulator), computes smooth joint
position targets to drive any end-effector site (``ee_site``) to a 3D world point (e.g. a
specific physical keycap or mouse button!).
"""
from __future__ import annotations

import mujoco
import numpy as np


def solve_ee_ik(
    model: mujoco.MjModel,
    data: mujoco.MjData,
    *,
    site_name: str = "ee_site",
    target_pos: np.ndarray,
    dof_indices: np.ndarray,
    qpos_indices: np.ndarray,
    joint_low: np.ndarray,
    joint_high: np.ndarray,
    max_step_rad: float = 0.18,
    damping: float = 0.04,
    gain: float = 0.85,
) -> np.ndarray:
    """Compute one damped-least-squares IK step returning updated joint targets for ``qpos_indices``."""
    site_id = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_SITE, site_name)
    if site_id < 0:
        raise ValueError(f"Site {site_name!r} not found in MuJoCo model")

    cur_pos = data.site_xpos[site_id].copy()
    err = np.asarray(target_pos, dtype=np.float64) - cur_pos

    jacp = np.zeros((3, model.nv), dtype=np.float64)
    mujoco.mj_jacSite(model, data, jacp, None, site_id)
    J = jacp[:, dof_indices]  # (3, n_act)

    # Damped least squares: dq = J^T (J J^T + lambda^2 I)^-1 (gain * err)
    JJt = J @ J.T + (damping ** 2) * np.eye(3, dtype=np.float64)
    dq = J.T @ np.linalg.solve(JJt, gain * err)

    # Clamp joint delta for smooth physical motion
    dq = np.clip(dq, -max_step_rad, max_step_rad)
    q_cur = data.qpos[qpos_indices].astype(np.float64)
    q_next = np.clip(q_cur + dq, joint_low, joint_high)
    return q_next.astype(np.float32)
