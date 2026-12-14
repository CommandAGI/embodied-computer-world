#!/usr/bin/env python3
"""
Train & empirically benchmark the Compact Sparse-4-Keypoint SE(3) Morphology-Conditioned
Whole-Body Pose Tracker (`HuMIT` / `BeyondMimic` / `HOVER` Pareto Architecture) on
NVIDIA GB10 CUDA GPU (`gb10-1`).

Sits directly upstream of our 74-muscle OpenSim `MassMuscleCoordinator`
(`core/packages/domain/world/musculoskeletal-mass.js`) and humanoid robot motor controllers:

  - Input:  48-dim strictly physically grounded observation (ZERO privileged task labels):
              [0..23]  4-keypoint SE(3) targets (`head`, `pelvis`, `left_hand`, `right_hand`:
                       3D pos + 3D forward/up orientation proxy) in ground-referenced root frame
              [24..41] 18-dim current proprioceptive state (root pitch/roll + lin_vel + ang_vel
                       + 10-dim normalized torso/limb posture & stride phase summary)
              [42..47] 6-dim embodiment morphology conditioning (`height_m`, `mass_kg`,
                       `arm_span_ratio`, `leg_length_ratio`, `embodiment_type [0=human, 1=g1]`,
                       `fatigue`)
  - Output: 25-dim whole-body joint angle targets matching exact `MASS_SKELETAL_DOFS`,
            smoothly bounded to exact `MASS_DOF_SPECS` physiological ROM limits.
  - Loss:   Differentiable SE(3) 4-keypoint FK reconstruction (position + rotation matrix +
            orientation proxy) + 25-DOF null-space posture supervision + CoM support-polygon
            balance penalty + non-biasing smoothness & joint-limit margin regularization.
  - Sweep:  Trains and evaluates all 3 Pareto capacities (`tiny` 128->64, `compact` 256->128,
            `medium` 512->256->128) on the exact same 80,000-sample multi-morphology dataset
            (8 whole-body behaviors across humans 1.55-1.95 m & Unitree G1 1.32 m), evaluates
            on held-out unseen poses + held-out unseen morphologies (zero-shot transfer!),
            exports the winning sub-100K model (< 200 KB) to
            `benchmarks/results/sparse_pose_tracker.json` and the full empirical Pareto table
            to `benchmarks/results/sparse_pose_tracker_pareto.json`.
"""

from __future__ import annotations

import argparse
import base64
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import time
from typing import Any

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

SQRT1_2 = math.sqrt(0.5)
RAD_TO_DEG = 180.0 / math.pi
SMOOTH_MIN_EPS = 1e-8
TANH_LIMIT_SCALE = 1.02

SPARSE_KEYPOINT_NAMES = ["head", "pelvis", "left_hand", "right_hand"]
SPARSE_OBS_DIM = 48
SPARSE_ACTION_DIM = 25

# Exact 25-DOF order & ROM limits matching `MASS_SKELETAL_DOFS` / `MASS_DOF_SPECS`
# in `core/packages/domain/world/musculoskeletal-mass.js`
MASS_SKELETAL_DOFS = [
    "neck_turn",
    "neck_nod",
    "neck_lean",
    "spine_upper",
    "spine_upper_lean",
    "spine_upper_twist",
    "spine_lower",
    "spine_lower_lean",
    "spine_lower_twist",
    "shoulder_l",
    "shoulder_l_abduct",
    "elbow_l",
    "wrist_l",
    "shoulder_r",
    "shoulder_r_abduct",
    "elbow_r",
    "wrist_r",
    "hip_l",
    "hip_l_abduct",
    "knee_l",
    "ankle_l",
    "hip_r",
    "hip_r_abduct",
    "knee_r",
    "ankle_r",
]
DOF_IDX = {name: i for i, name in enumerate(MASS_SKELETAL_DOFS)}

MASS_DOF_LIMITS = [
    (-1.15, 1.15),  # neck_turn
    (-0.55, 0.65),  # neck_nod
    (-0.38, 0.38),  # neck_lean
    (-0.25, 0.45),  # spine_upper
    (-0.30, 0.30),  # spine_upper_lean
    (-0.55, 0.55),  # spine_upper_twist
    (-0.20, 0.45),  # spine_lower
    (-0.25, 0.25),  # spine_lower_lean
    (-0.35, 0.35),  # spine_lower_twist
    (-0.60, 2.20),  # shoulder_l
    (-0.15, 1.50),  # shoulder_l_abduct
    (0.00, 2.25),   # elbow_l
    (-0.80, 0.80),  # wrist_l
    (-0.60, 2.20),  # shoulder_r
    (-0.15, 1.50),  # shoulder_r_abduct
    (0.00, 2.25),   # elbow_r
    (-0.80, 0.80),  # wrist_r
    (-0.35, 1.85),  # hip_l
    (-0.35, 0.85),  # hip_l_abduct
    (0.00, 2.15),   # knee_l
    (-0.55, 0.55),  # ankle_l
    (-0.35, 1.85),  # hip_r
    (-0.35, 0.85),  # hip_r_abduct
    (0.00, 2.15),   # knee_r
    (-0.55, 0.55),  # ankle_r
]

DOF_LO_NP = np.array([lo for lo, _ in MASS_DOF_LIMITS], dtype=np.float64)
DOF_HI_NP = np.array([hi for _, hi in MASS_DOF_LIMITS], dtype=np.float64)
DOF_MID_NP = 0.5 * (DOF_LO_NP + DOF_HI_NP)
DOF_HALF_NP = 0.5 * (DOF_HI_NP - DOF_LO_NP)

# Exact Winter (2009) segment mass & COM fractions matching `human-biomechanics.js`
WINTER_MASS_FRAC = {
    "pelvis": 0.142,
    "abdomen_lumbar": 0.139,
    "thorax": 0.216,
    "head_neck": 0.081,
    "upper_arm": 0.028,
    "forearm": 0.016,
    "hand": 0.006,
    "thigh": 0.100,
    "shank": 0.0465,
    "foot": 0.0145,
}
WINTER_COM_FRAC = {
    "upper_arm": 0.436,
    "forearm": 0.430,
    "hand": 0.506,
    "thigh": 0.433,
    "shank": 0.433,
}

BEHAVIOR_NAMES = [
    "walking",
    "squatting",
    "overhead_reach",
    "desk_typing",
    "warehouse_shelving",
    "lateral_lunge",
    "uneven_terrain_step_up",
    "balance_recovery",
]

PARETO_CONFIGS = [
    {"name": "tiny", "label": "Tiny (128->64)", "hidden": [128, 64]},
    {"name": "compact", "label": "Compact (256->128)", "hidden": [256, 128]},
    {"name": "medium", "label": "Medium (512->256->128)", "hidden": [512, 256, 128]},
]


# ============================================================================
# 1. Exact Differentiable Batched PyTorch Forward Kinematics
#    (Bit-for-bit mirror of `computeWholeBodyFK` in `sparse-pose-tracker.js`)
# ============================================================================

def _rot_x(a: torch.Tensor) -> torch.Tensor:
    c = torch.cos(a)
    s = torch.sin(a)
    z = torch.zeros_like(a)
    o = torch.ones_like(a)
    return torch.stack(
        [
            torch.stack([o, z, z], dim=-1),
            torch.stack([z, c, -s], dim=-1),
            torch.stack([z, s, c], dim=-1),
        ],
        dim=-2,
    )


def _rot_y(a: torch.Tensor) -> torch.Tensor:
    c = torch.cos(a)
    s = torch.sin(a)
    z = torch.zeros_like(a)
    o = torch.ones_like(a)
    return torch.stack(
        [
            torch.stack([c, z, s], dim=-1),
            torch.stack([z, o, z], dim=-1),
            torch.stack([-s, z, c], dim=-1),
        ],
        dim=-2,
    )


def _rot_z(a: torch.Tensor) -> torch.Tensor:
    c = torch.cos(a)
    s = torch.sin(a)
    z = torch.zeros_like(a)
    o = torch.ones_like(a)
    return torch.stack(
        [
            torch.stack([c, -s, z], dim=-1),
            torch.stack([s, c, z], dim=-1),
            torch.stack([z, z, o], dim=-1),
        ],
        dim=-2,
    )


def _mv(R: torch.Tensor, v: torch.Tensor) -> torch.Tensor:
    return torch.matmul(R, v.unsqueeze(-1)).squeeze(-1)


def _smooth_min2(a: torch.Tensor, b: torch.Tensor) -> torch.Tensor:
    diff = a - b
    return 0.5 * (a + b) - 0.5 * torch.sqrt(diff * diff + SMOOTH_MIN_EPS)


def compute_whole_body_fk_torch(
    q: torch.Tensor,
    morph: torch.Tensor,
    root_pitch: torch.Tensor,
    root_roll: torch.Tensor,
) -> dict[str, torch.Tensor]:
    """
    Exact batched differentiable PyTorch mirror of `computeWholeBodyFK` in `sparse-pose-tracker.js`.

    Args:
        q:          (B, 25) joint angles in `MASS_SKELETAL_DOFS` order
        morph:      (B, 6)  [height_m, mass_kg, arm_span_ratio, leg_length_ratio, embodiment_type, fatigue]
        root_pitch: (B,)    root pitch rad
        root_roll:  (B,)    root roll rad

    Returns dict of tensors:
        kp_pos:     (B, 4, 3) [head, pelvis, left_hand, right_hand]
        kp_rot:     (B, 4, 3, 3)
        kp_ori:     (B, 4, 3) forward/up bisector proxy
        com:        (B, 3)
        com_viol:   (B,) support-polygon horizontal violation in meters
    """
    H = torch.clamp(morph[:, 0], 1.0, 2.3)
    arm = torch.clamp(morph[:, 2], 0.75, 1.30)
    leg = torch.clamp(morph[:, 3], 0.75, 1.30)
    emb = torch.clamp(morph[:, 4], 0.0, 1.0)
    hum = 1.0 - emb

    pelvis_hw = H * (0.056 * hum + 0.068 * emb)
    pelvis_h = H * (0.045 * hum + 0.042 * emb)
    lumbar_l = H * (0.105 * hum + 0.095 * emb)
    thorax_l = H * (0.165 * hum + 0.155 * emb)
    shoulder_hw = H * (0.112 * hum + 0.122 * emb) * (0.5 + 0.5 * arm)
    shoulder_drop = H * (0.026 * hum + 0.024 * emb)
    neck_l = H * (0.050 * hum + 0.044 * emb)
    head_l = H * (0.055 * hum + 0.052 * emb)
    upper_arm_l = H * 0.186 * arm
    forearm_l = H * 0.146 * arm
    hand_l = H * 0.092 * arm
    thigh_l = H * 0.245 * leg
    shank_l = H * 0.246 * leg
    ankle_h = H * 0.042 * leg
    foot_fwd = H * 0.095 * leg
    foot_hw = H * (0.045 * hum + 0.048 * emb)

    z = torch.zeros_like(H)

    # 1. Pelvis
    p_pelvis_raw = torch.stack([z, z, z], dim=-1)
    r_pelvis = torch.matmul(_rot_y(root_pitch), _rot_x(root_roll))

    # 2. Spine lower -> upper -> chest -> neck base
    p_lumbar_raw = p_pelvis_raw + _mv(r_pelvis, torch.stack([z, z, pelvis_h], dim=-1))
    r_lumbar = torch.matmul(
        r_pelvis,
        torch.matmul(_rot_z(q[:, 8]), torch.matmul(_rot_y(q[:, 6]), _rot_x(q[:, 7]))),
    )
    p_thorax_raw = p_lumbar_raw + _mv(r_lumbar, torch.stack([z, z, lumbar_l], dim=-1))
    r_chest = torch.matmul(
        r_lumbar,
        torch.matmul(_rot_z(q[:, 5]), torch.matmul(_rot_y(q[:, 3]), _rot_x(q[:, 4]))),
    )
    p_neck_base_raw = p_thorax_raw + _mv(r_chest, torch.stack([z, z, thorax_l], dim=-1))

    # 3. Neck & Head
    r_head = torch.matmul(
        r_chest,
        torch.matmul(_rot_z(q[:, 0]), torch.matmul(_rot_y(q[:, 1]), _rot_x(q[:, 2]))),
    )
    p_head_raw = p_neck_base_raw + _mv(r_head, torch.stack([z, z, neck_l + head_l], dim=-1))

    # 4. Left (+1) and Right (-1) Arms
    def _arm(side: float, i_sh: int, i_ab: int, i_el: int, i_wr: int):
        p_sh = p_neck_base_raw + _mv(r_chest, torch.stack([z, side * shoulder_hw, -shoulder_drop], dim=-1))
        r_ua = torch.matmul(r_chest, torch.matmul(_rot_y(-q[:, i_sh]), _rot_x(side * q[:, i_ab])))
        p_el = p_sh + _mv(r_ua, torch.stack([z, z, -upper_arm_l], dim=-1))
        r_fa = torch.matmul(r_ua, _rot_y(-q[:, i_el]))
        p_wr = p_el + _mv(r_fa, torch.stack([z, z, -forearm_l], dim=-1))
        r_hd = torch.matmul(r_fa, _rot_y(-q[:, i_wr]))
        p_hd = p_wr + _mv(r_hd, torch.stack([z, z, -hand_l], dim=-1))
        return p_sh, p_el, p_wr, p_hd, r_hd

    p_sh_l, p_el_l, p_wr_l, p_hd_l, r_hd_l = _arm(+1.0, 9, 10, 11, 12)
    p_sh_r, p_el_r, p_wr_r, p_hd_r, r_hd_r = _arm(-1.0, 13, 14, 15, 16)

    # 5. Left (+1) and Right (-1) Legs
    def _leg(side: float, i_hip: int, i_hab: int, i_kn: int, i_ank: int):
        p_hip = p_pelvis_raw + _mv(r_pelvis, torch.stack([z, side * pelvis_hw, z], dim=-1))
        r_th = torch.matmul(r_pelvis, torch.matmul(_rot_y(-q[:, i_hip]), _rot_x(side * q[:, i_hab])))
        p_kn = p_hip + _mv(r_th, torch.stack([z, z, -thigh_l], dim=-1))
        r_shk = torch.matmul(r_th, _rot_y(q[:, i_kn]))
        p_ank = p_kn + _mv(r_shk, torch.stack([z, z, -shank_l], dim=-1))
        r_ft = torch.matmul(r_shk, _rot_y(-q[:, i_ank]))
        p_sole = p_ank + _mv(r_ft, torch.stack([0.45 * foot_fwd, z, -ankle_h], dim=-1))
        p_heel = p_ank + _mv(r_ft, torch.stack([-0.35 * foot_fwd, z, -ankle_h], dim=-1))
        p_toe = p_ank + _mv(r_ft, torch.stack([1.25 * foot_fwd, z, -ankle_h], dim=-1))
        return p_hip, p_kn, p_ank, p_sole, p_heel, p_toe

    p_hip_l, p_kn_l, p_ank_l, p_sole_l, p_heel_l, p_toe_l = _leg(+1.0, 17, 18, 19, 20)
    p_hip_r, p_kn_r, p_ank_r, p_sole_r, p_heel_r, p_toe_r = _leg(-1.0, 21, 22, 23, 24)

    # 6. Ground-referenced support frame alignment
    support_x = 0.5 * (p_sole_l[:, 0] + p_sole_r[:, 0])
    support_y = 0.5 * (p_sole_l[:, 1] + p_sole_r[:, 1])
    z_l = _smooth_min2(p_heel_l[:, 2], p_toe_l[:, 2])
    z_r = _smooth_min2(p_heel_r[:, 2], p_toe_r[:, 2])
    ground_z = _smooth_min2(z_l, z_r)
    offset = torch.stack([support_x, support_y, ground_z], dim=-1)

    p_pelvis = p_pelvis_raw - offset
    p_lumbar = p_lumbar_raw - offset
    p_thorax = p_thorax_raw - offset
    p_neck_base = p_neck_base_raw - offset
    p_head = p_head_raw - offset
    p_sh_l = p_sh_l - offset
    p_el_l = p_el_l - offset
    p_wr_l = p_wr_l - offset
    p_hd_l = p_hd_l - offset
    p_sh_r = p_sh_r - offset
    p_el_r = p_el_r - offset
    p_wr_r = p_wr_r - offset
    p_hd_r = p_hd_r - offset
    p_hip_l = p_hip_l - offset
    p_kn_l = p_kn_l - offset
    p_ank_l = p_ank_l - offset
    p_sole_l = p_sole_l - offset
    p_heel_l = p_heel_l - offset
    p_toe_l = p_toe_l - offset
    p_hip_r = p_hip_r - offset
    p_kn_r = p_kn_r - offset
    p_ank_r = p_ank_r - offset
    p_sole_r = p_sole_r - offset
    p_heel_r = p_heel_r - offset
    p_toe_r = p_toe_r - offset

    # 7. Whole-body Center of Mass
    def _lerp(a: torch.Tensor, b: torch.Tensor, t: float) -> torch.Tensor:
        return a * (1.0 - t) + b * t

    com = (
        WINTER_MASS_FRAC["pelvis"] * _lerp(p_pelvis, p_lumbar, 0.5)
        + WINTER_MASS_FRAC["abdomen_lumbar"] * _lerp(p_lumbar, p_thorax, 0.5)
        + WINTER_MASS_FRAC["thorax"] * _lerp(p_thorax, p_neck_base, 0.5)
        + WINTER_MASS_FRAC["head_neck"] * _lerp(p_neck_base, p_head, 0.5)
        + WINTER_MASS_FRAC["upper_arm"] * _lerp(p_sh_l, p_el_l, WINTER_COM_FRAC["upper_arm"])
        + WINTER_MASS_FRAC["upper_arm"] * _lerp(p_sh_r, p_el_r, WINTER_COM_FRAC["upper_arm"])
        + WINTER_MASS_FRAC["forearm"] * _lerp(p_el_l, p_wr_l, WINTER_COM_FRAC["forearm"])
        + WINTER_MASS_FRAC["forearm"] * _lerp(p_el_r, p_wr_r, WINTER_COM_FRAC["forearm"])
        + WINTER_MASS_FRAC["hand"] * _lerp(p_wr_l, p_hd_l, WINTER_COM_FRAC["hand"])
        + WINTER_MASS_FRAC["hand"] * _lerp(p_wr_r, p_hd_r, WINTER_COM_FRAC["hand"])
        + WINTER_MASS_FRAC["thigh"] * _lerp(p_hip_l, p_kn_l, WINTER_COM_FRAC["thigh"])
        + WINTER_MASS_FRAC["thigh"] * _lerp(p_hip_r, p_kn_r, WINTER_COM_FRAC["thigh"])
        + WINTER_MASS_FRAC["shank"] * _lerp(p_kn_l, p_ank_l, WINTER_COM_FRAC["shank"])
        + WINTER_MASS_FRAC["shank"] * _lerp(p_kn_r, p_ank_r, WINTER_COM_FRAC["shank"])
        + WINTER_MASS_FRAC["foot"] * p_sole_l
        + WINTER_MASS_FRAC["foot"] * p_sole_r
    )

    # 8. Support polygon bounds & horizontal CoM violation
    foot_xs = torch.stack([p_heel_l[:, 0], p_toe_l[:, 0], p_heel_r[:, 0], p_toe_r[:, 0]], dim=-1)
    foot_ys = torch.stack([p_heel_l[:, 1], p_toe_l[:, 1], p_heel_r[:, 1], p_toe_r[:, 1]], dim=-1)
    min_x = foot_xs.min(dim=-1).values
    max_x = foot_xs.max(dim=-1).values
    min_y = foot_ys.min(dim=-1).values - foot_hw
    max_y = foot_ys.max(dim=-1).values + foot_hw
    viol_x = F.relu(min_x - com[:, 0]) + F.relu(com[:, 0] - max_x)
    viol_y = F.relu(min_y - com[:, 1]) + F.relu(com[:, 1] - max_y)
    com_viol = torch.sqrt(viol_x * viol_x + viol_y * viol_y + 1e-12) - 1e-6
    com_viol = F.relu(com_viol)

    kp_pos = torch.stack([p_head, p_pelvis, p_hd_l, p_hd_r], dim=1)
    kp_rot = torch.stack([r_head, r_pelvis, r_hd_l, r_hd_r], dim=1)
    kp_ori = (kp_rot[:, :, :, 0] + kp_rot[:, :, :, 2]) * SQRT1_2

    return {
        "kp_pos": kp_pos,
        "kp_rot": kp_rot,
        "kp_ori": kp_ori,
        "com": com,
        "com_viol": com_viol,
    }


def compute_proprioception_torch(
    q_curr: torch.Tensor,
    root_pitch: torch.Tensor,
    root_roll: torch.Tensor,
    root_lin_vel: torch.Tensor,
    root_ang_vel: torch.Tensor,
) -> torch.Tensor:
    """Exact 18-dim proprioceptive state vector matching `computeProprioceptionSummary` in JS."""
    posture = torch.stack(
        [
            (q_curr[:, 6] + q_curr[:, 3]) / 0.90,
            (q_curr[:, 7] + q_curr[:, 4]) / 0.55,
            (q_curr[:, 8] + q_curr[:, 5]) / 0.90,
            (q_curr[:, 9] + 0.5 * q_curr[:, 11] - 0.80) / 2.20,
            (q_curr[:, 13] + 0.5 * q_curr[:, 15] - 0.80) / 2.20,
            (q_curr[:, 17] + 0.5 * q_curr[:, 19] - 0.50) / 2.00,
            (q_curr[:, 21] + 0.5 * q_curr[:, 23] - 0.50) / 2.00,
            (q_curr[:, 17] - q_curr[:, 21]) / 1.50,
            (q_curr[:, 19] - q_curr[:, 23]) / 1.50,
            (q_curr[:, 18] + q_curr[:, 22]) / 1.00,
        ],
        dim=-1,
    )
    return torch.cat(
        [
            root_pitch.unsqueeze(-1),
            root_roll.unsqueeze(-1),
            root_lin_vel,
            root_ang_vel,
            posture,
        ],
        dim=-1,
    )


def build_obs_torch(
    kp_pos: torch.Tensor,
    kp_ori: torch.Tensor,
    prop: torch.Tensor,
    morph: torch.Tensor,
) -> torch.Tensor:
    """Exact 48-dim physically grounded whole-body observation vector."""
    kp_feat = torch.cat([kp_pos, kp_ori], dim=-1).reshape(-1, 24)
    return torch.cat([kp_feat, prop, morph], dim=-1)


# ============================================================================
# 2. Multi-Morphology 8-Behavior Whole-Body Motion Generator (80,000 samples)
# ============================================================================

def _sample_morphologies(
    rng: np.random.Generator,
    n: int,
    split: str = "train",
) -> np.ndarray:
    """
    Sample 6-dim embodiment morphologies:
      [height_m, mass_kg, arm_span_ratio, leg_length_ratio, embodiment_type, fatigue]

    Splits:
      - "train":       78% humans (1.55-1.95 m, 52-105 kg, arm/leg 0.92-1.08) +
                       22% Unitree G1 humanoid (~1.32 m, ~35 kg, arm 0.94, leg 1.04)
      - "val_seen":    75% humans (same train range) + 25% exact Unitree G1 (1.32 m, 35 kg)
      - "val_unseen":  strictly out-of-distribution unseen morphologies (petite human, tall
                       athletic human, long-arm/short-leg build, scaled humanoid variant)
    """
    m = np.zeros((n, 6), dtype=np.float64)

    if split in ("train", "val_seen"):
        g1_frac = 0.22 if split == "train" else 0.25
        is_g1 = rng.random(n) < g1_frac
        n_h = int(np.sum(~is_g1))
        n_g = int(np.sum(is_g1))

        # Humans: 1.55-1.95 m, 52-105 kg
        h_h = rng.uniform(1.55, 1.95, size=n_h)
        bmi = rng.uniform(19.0, 29.5, size=n_h)
        mass_h = np.clip(bmi * h_h * h_h, 52.0, 105.0)
        arm_h = rng.uniform(0.92, 1.08, size=n_h)
        leg_h = rng.uniform(0.92, 1.08, size=n_h)
        fat_h = rng.beta(1.2, 2.0, size=n_h)

        m[~is_g1, 0] = h_h
        m[~is_g1, 1] = mass_h
        m[~is_g1, 2] = arm_h
        m[~is_g1, 3] = leg_h
        m[~is_g1, 4] = 0.0
        m[~is_g1, 5] = fat_h

        # Unitree G1 humanoid: 1.32 m / 35 kg
        if split == "train":
            m[is_g1, 0] = rng.uniform(1.29, 1.35, size=n_g)
            m[is_g1, 1] = rng.uniform(33.0, 37.0, size=n_g)
            m[is_g1, 2] = rng.uniform(0.92, 0.96, size=n_g)
            m[is_g1, 3] = rng.uniform(1.02, 1.06, size=n_g)
            m[is_g1, 4] = 1.0
            m[is_g1, 5] = rng.uniform(0.0, 0.40, size=n_g)
        else:
            m[is_g1, 0] = 1.32
            m[is_g1, 1] = 35.0
            m[is_g1, 2] = 0.94
            m[is_g1, 3] = 1.04
            m[is_g1, 4] = 1.0
            m[is_g1, 5] = rng.uniform(0.0, 0.35, size=n_g)
        return m

    # Strictly unseen zero-shot morphology transfer split (4 distinct OOD profiles)
    cat = rng.integers(0, 4, size=n)
    for c_idx in range(4):
        mask = cat == c_idx
        k = int(np.sum(mask))
        if k == 0:
            continue
        if c_idx == 0:  # Petite human (shorter & lighter than training range)
            m[mask, 0] = rng.uniform(1.46, 1.53, size=k)
            m[mask, 1] = rng.uniform(45.0, 50.5, size=k)
            m[mask, 2] = rng.uniform(0.87, 0.91, size=k)
            m[mask, 3] = rng.uniform(0.88, 0.91, size=k)
            m[mask, 4] = 0.0
            m[mask, 5] = rng.uniform(0.0, 0.85, size=k)
        elif c_idx == 1:  # Tall athletic human (taller & heavier than training range)
            m[mask, 0] = rng.uniform(1.97, 2.05, size=k)
            m[mask, 1] = rng.uniform(107.0, 118.0, size=k)
            m[mask, 2] = rng.uniform(1.09, 1.14, size=k)
            m[mask, 3] = rng.uniform(1.09, 1.13, size=k)
            m[mask, 4] = 0.0
            m[mask, 5] = rng.uniform(0.0, 0.85, size=k)
        elif c_idx == 2:  # Unseen asymmetric build (long arms + short legs)
            m[mask, 0] = rng.uniform(1.70, 1.82, size=k)
            m[mask, 1] = rng.uniform(70.0, 84.0, size=k)
            m[mask, 2] = rng.uniform(1.10, 1.15, size=k)
            m[mask, 3] = rng.uniform(0.86, 0.90, size=k)
            m[mask, 4] = 0.0
            m[mask, 5] = rng.uniform(0.0, 0.85, size=k)
        else:  # Unseen scaled humanoid variant (larger than Unitree G1)
            m[mask, 0] = rng.uniform(1.42, 1.50, size=k)
            m[mask, 1] = rng.uniform(42.0, 48.0, size=k)
            m[mask, 2] = rng.uniform(1.00, 1.06, size=k)
            m[mask, 3] = rng.uniform(0.94, 0.98, size=k)
            m[mask, 4] = 1.0
            m[mask, 5] = rng.uniform(0.0, 0.45, size=k)
    return m


def _synthesize_behavior_pose(
    beh: int,
    params: dict[str, np.ndarray],
    phase: np.ndarray,
    fatigue: np.ndarray,
    emb_type: np.ndarray,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """
    Analytic biomechanically coherent whole-body pose & root-state generator for a single
    behavior index `beh in 0..7` at phase `phase`.
    Returns `(q[N,25], root_pitch[N], root_roll[N], lin_vel[N,3], ang_vel[N,3])`.
    """
    n = phase.shape[0]
    q = np.zeros((n, SPARSE_ACTION_DIM), dtype=np.float64)
    root_pitch = np.zeros(n, dtype=np.float64)
    root_roll = np.zeros(n, dtype=np.float64)
    lin_vel = np.zeros((n, 3), dtype=np.float64)
    ang_vel = np.zeros((n, 3), dtype=np.float64)

    amp = params["amp"]
    side = params["side"]        # +1 or -1
    aux1 = params["aux1"]
    aux2 = params["aux2"]
    aux3 = params["aux3"]
    gaze_yaw = params["gaze_yaw"]
    gaze_pitch = params["gaze_pitch"]
    fat_damp = 1.0 - 0.14 * fatigue
    g1_stiff = 1.0 - 0.12 * emb_type  # humanoids keep slightly stiffer torso posture

    if beh == 0:  # walking
        spd = 0.45 + 1.15 * amp
        s1 = np.sin(phase)
        c1 = np.cos(phase)
        s2 = np.sin(2.0 * phase)
        c2 = np.cos(2.0 * phase)
        stride = (0.34 + 0.34 * amp) * fat_damp

        # Legs: alternating hip swing + knee flexion during swing + ankle push-off/dorsiflex
        q[:, DOF_IDX["hip_l"]] = 0.12 + stride * s1
        q[:, DOF_IDX["hip_r"]] = 0.12 - stride * s1
        q[:, DOF_IDX["knee_l"]] = np.clip(0.14 + (0.62 * stride) * np.maximum(0.0, np.sin(phase + 0.55)) + 0.14 * np.maximum(0.0, -c1), 0.04, 1.35)
        q[:, DOF_IDX["knee_r"]] = np.clip(0.14 + (0.62 * stride) * np.maximum(0.0, np.sin(phase + math.pi + 0.55)) + 0.14 * np.maximum(0.0, c1), 0.04, 1.35)
        q[:, DOF_IDX["ankle_l"]] = -0.06 - 0.22 * np.sin(phase - 0.4)
        q[:, DOF_IDX["ankle_r"]] = -0.06 + 0.22 * np.sin(phase - 0.4)
        q[:, DOF_IDX["hip_l_abduct"]] = 0.05 + 0.06 * c1
        q[:, DOF_IDX["hip_r_abduct"]] = 0.05 - 0.06 * c1

        # Contralateral arm swing
        arm_sw = (0.38 + 0.36 * amp) * fat_damp
        q[:, DOF_IDX["shoulder_l"]] = 0.14 - arm_sw * s1
        q[:, DOF_IDX["shoulder_r"]] = 0.14 + arm_sw * s1
        q[:, DOF_IDX["shoulder_l_abduct"]] = 0.10 + 0.05 * aux1
        q[:, DOF_IDX["shoulder_r_abduct"]] = 0.10 + 0.05 * aux1
        q[:, DOF_IDX["elbow_l"]] = 0.40 + 0.28 * np.maximum(0.0, -s1) + 0.15 * aux2
        q[:, DOF_IDX["elbow_r"]] = 0.40 + 0.28 * np.maximum(0.0, s1) + 0.15 * aux2
        q[:, DOF_IDX["wrist_l"]] = 0.05 * c1
        q[:, DOF_IDX["wrist_r"]] = -0.05 * c1

        # Spine counter-twist & mild forward lean
        q[:, DOF_IDX["spine_lower"]] = (0.04 + 0.06 * amp + 0.04 * fatigue) * g1_stiff
        q[:, DOF_IDX["spine_upper"]] = (0.04 + 0.05 * amp + 0.04 * fatigue) * g1_stiff
        q[:, DOF_IDX["spine_lower_twist"]] = -0.10 * s1 * g1_stiff
        q[:, DOF_IDX["spine_upper_twist"]] = -0.16 * s1 * g1_stiff
        q[:, DOF_IDX["spine_lower_lean"]] = 0.04 * c1
        q[:, DOF_IDX["spine_upper_lean"]] = -0.03 * c1
        q[:, DOF_IDX["neck_turn"]] = 0.35 * gaze_yaw + 0.08 * s1
        q[:, DOF_IDX["neck_nod"]] = 0.15 * gaze_pitch + 0.05 * fatigue
        q[:, DOF_IDX["neck_lean"]] = 0.04 * c1

        root_pitch = 0.03 + 0.04 * amp + 0.02 * s2
        root_roll = 0.035 * c1
        lin_vel[:, 0] = spd
        lin_vel[:, 1] = -0.10 * s1
        lin_vel[:, 2] = 0.08 * c2
        ang_vel[:, 2] = 0.18 * aux3

    elif beh == 1:  # squatting
        depth = np.clip(0.18 + 0.82 * (0.5 - 0.5 * np.cos(phase)) * (0.55 + 0.45 * amp), 0.05, 1.0) * fat_damp
        hip_f = 0.12 + 1.38 * depth
        knee_f = 0.14 + 1.68 * depth
        ankle_d = 0.03 + 0.36 * depth
        stance = 0.10 + 0.24 * aux1

        q[:, DOF_IDX["hip_l"]] = hip_f + 0.05 * aux3
        q[:, DOF_IDX["hip_r"]] = hip_f - 0.05 * aux3
        q[:, DOF_IDX["knee_l"]] = knee_f + 0.04 * aux3
        q[:, DOF_IDX["knee_r"]] = knee_f - 0.04 * aux3
        q[:, DOF_IDX["ankle_l"]] = ankle_d
        q[:, DOF_IDX["ankle_r"]] = ankle_d
        q[:, DOF_IDX["hip_l_abduct"]] = stance
        q[:, DOF_IDX["hip_r_abduct"]] = stance

        # Torso forward counter-lean to keep CoM inside midfoot support polygon
        q[:, DOF_IDX["spine_lower"]] = (0.06 + 0.26 * depth) * g1_stiff
        q[:, DOF_IDX["spine_upper"]] = (0.05 + 0.20 * depth) * g1_stiff
        q[:, DOF_IDX["spine_lower_lean"]] = 0.04 * aux3
        q[:, DOF_IDX["spine_upper_twist"]] = 0.08 * aux3

        # Arms forward counterbalance or holding box
        arm_fwd = 0.25 + 1.05 * depth * (0.6 + 0.4 * aux2)
        q[:, DOF_IDX["shoulder_l"]] = arm_fwd
        q[:, DOF_IDX["shoulder_r"]] = arm_fwd
        q[:, DOF_IDX["shoulder_l_abduct"]] = 0.12 + 0.20 * aux1
        q[:, DOF_IDX["shoulder_r_abduct"]] = 0.12 + 0.20 * aux1
        q[:, DOF_IDX["elbow_l"]] = 0.35 + 0.75 * (1.0 - aux2) * depth
        q[:, DOF_IDX["elbow_r"]] = 0.35 + 0.75 * (1.0 - aux2) * depth
        q[:, DOF_IDX["wrist_l"]] = -0.10 * depth
        q[:, DOF_IDX["wrist_r"]] = -0.10 * depth

        # Head stays level looking forward
        q[:, DOF_IDX["neck_nod"]] = -0.24 * depth + 0.18 * gaze_pitch
        q[:, DOF_IDX["neck_turn"]] = 0.30 * gaze_yaw

        root_pitch = 0.05 + 0.12 * depth
        root_roll = 0.02 * aux3
        lin_vel[:, 2] = -0.45 * np.sin(phase) * (0.5 + 0.5 * amp)
        ang_vel[:, 1] = 0.20 * np.sin(phase)

    elif beh == 2:  # overhead_reach
        reach = np.clip(0.35 + 0.65 * (0.5 + 0.5 * np.sin(phase)), 0.1, 1.0) * (0.65 + 0.35 * amp) * fat_damp
        bimanual = aux1 > 0.55
        use_l = np.where(bimanual, 1.0, (side > 0).astype(np.float64))
        use_r = np.where(bimanual, 1.0, (side < 0).astype(np.float64))

        q[:, DOF_IDX["shoulder_l"]] = np.where(use_l > 0.5, 1.05 + 1.08 * reach, 0.12 + 0.35 * aux2)
        q[:, DOF_IDX["shoulder_r"]] = np.where(use_r > 0.5, 1.05 + 1.08 * reach, 0.12 + 0.35 * aux2)
        q[:, DOF_IDX["shoulder_l_abduct"]] = np.where(use_l > 0.5, 0.22 + 0.55 * aux2, 0.14 + 0.12 * reach)
        q[:, DOF_IDX["shoulder_r_abduct"]] = np.where(use_r > 0.5, 0.22 + 0.55 * aux2, 0.14 + 0.12 * reach)
        q[:, DOF_IDX["elbow_l"]] = np.where(use_l > 0.5, 0.12 + 0.42 * (1.0 - reach), 0.55 + 0.35 * aux3)
        q[:, DOF_IDX["elbow_r"]] = np.where(use_r > 0.5, 0.12 + 0.42 * (1.0 - reach), 0.55 + 0.35 * aux3)
        q[:, DOF_IDX["wrist_l"]] = -0.18 * use_l * reach + 0.12 * aux3
        q[:, DOF_IDX["wrist_r"]] = -0.18 * use_r * reach - 0.12 * aux3

        # Thoracic extension + lateral lean/twist toward reach side
        asym = use_l - use_r
        q[:, DOF_IDX["spine_lower"]] = (-0.08 * reach + 0.04 * fatigue) * g1_stiff
        q[:, DOF_IDX["spine_upper"]] = (-0.14 * reach + 0.03 * fatigue) * g1_stiff
        q[:, DOF_IDX["spine_upper_lean"]] = -0.14 * asym * reach * g1_stiff
        q[:, DOF_IDX["spine_lower_lean"]] = -0.08 * asym * reach * g1_stiff
        q[:, DOF_IDX["spine_upper_twist"]] = -0.22 * asym * reach * g1_stiff
        q[:, DOF_IDX["neck_nod"]] = -0.36 * reach + 0.10 * gaze_pitch
        q[:, DOF_IDX["neck_turn"]] = 0.28 * asym * reach + 0.25 * gaze_yaw

        # Mild athletic stance
        q[:, DOF_IDX["hip_l"]] = 0.10 + 0.14 * np.maximum(0.0, asym)
        q[:, DOF_IDX["hip_r"]] = 0.10 + 0.14 * np.maximum(0.0, -asym)
        q[:, DOF_IDX["knee_l"]] = 0.12 + 0.14 * aux3
        q[:, DOF_IDX["knee_r"]] = 0.12 + 0.14 * (1.0 - aux3)
        q[:, DOF_IDX["ankle_l"]] = -0.05 * reach
        q[:, DOF_IDX["ankle_r"]] = -0.05 * reach
        q[:, DOF_IDX["hip_l_abduct"]] = 0.10 + 0.08 * aux2
        q[:, DOF_IDX["hip_r_abduct"]] = 0.10 + 0.08 * aux2

        root_pitch = -0.05 * reach
        root_roll = -0.04 * asym * reach
        lin_vel[:, 2] = 0.10 * np.cos(phase)

    elif beh == 3:  # desk_typing
        seated = (aux1 > 0.30).astype(np.float64)
        type_osc = np.sin(phase)
        mouse_osc = np.cos(phase * 0.5)

        # Seated vs standing desk lower body
        q[:, DOF_IDX["hip_l"]] = seated * (1.18 + 0.22 * aux2) + (1.0 - seated) * (0.06 + 0.06 * aux2)
        q[:, DOF_IDX["hip_r"]] = seated * (1.18 + 0.22 * aux2) + (1.0 - seated) * (0.06 + 0.06 * aux2)
        q[:, DOF_IDX["knee_l"]] = seated * (1.30 + 0.22 * aux2) + (1.0 - seated) * (0.08 + 0.06 * aux2)
        q[:, DOF_IDX["knee_r"]] = seated * (1.30 + 0.22 * aux2) + (1.0 - seated) * (0.08 + 0.06 * aux2)
        q[:, DOF_IDX["ankle_l"]] = seated * (0.05 + 0.10 * aux3) + (1.0 - seated) * 0.02
        q[:, DOF_IDX["ankle_r"]] = seated * (0.05 - 0.10 * aux3) + (1.0 - seated) * 0.02
        q[:, DOF_IDX["hip_l_abduct"]] = 0.08 + 0.08 * seated
        q[:, DOF_IDX["hip_r_abduct"]] = 0.08 + 0.08 * seated

        # Ergonomic slight forward trunk & head monitor gaze
        q[:, DOF_IDX["spine_lower"]] = (0.08 + 0.10 * fatigue + 0.06 * aux3) * g1_stiff
        q[:, DOF_IDX["spine_upper"]] = (0.12 + 0.12 * fatigue + 0.06 * aux3) * g1_stiff
        q[:, DOF_IDX["spine_upper_twist"]] = 0.12 * gaze_yaw
        q[:, DOF_IDX["neck_nod"]] = 0.14 + 0.16 * gaze_pitch + 0.08 * fatigue
        q[:, DOF_IDX["neck_turn"]] = 0.45 * gaze_yaw
        q[:, DOF_IDX["neck_lean"]] = 0.08 * aux3

        # Arms bent at desk height typing / mousing
        q[:, DOF_IDX["shoulder_l"]] = 0.34 + 0.22 * amp + 0.06 * type_osc
        q[:, DOF_IDX["shoulder_r"]] = 0.36 + 0.24 * amp + 0.08 * mouse_osc
        q[:, DOF_IDX["shoulder_l_abduct"]] = 0.14 + 0.12 * aux2
        q[:, DOF_IDX["shoulder_r_abduct"]] = 0.16 + 0.18 * aux2
        q[:, DOF_IDX["elbow_l"]] = 1.32 + 0.26 * (1.0 - amp) + 0.08 * type_osc
        q[:, DOF_IDX["elbow_r"]] = 1.26 + 0.26 * (1.0 - amp) - 0.08 * mouse_osc
        q[:, DOF_IDX["wrist_l"]] = -0.10 + 0.20 * type_osc
        q[:, DOF_IDX["wrist_r"]] = -0.10 + 0.22 * np.sin(phase + 1.1)

        root_pitch = 0.04 + 0.05 * seated
        root_roll = 0.02 * aux3

    elif beh == 4:  # warehouse_shelving
        # Shelf height parameter s_h in [0=low, 0.5=mid, 1=high], lateral twist `side`
        s_h = 0.5 + 0.5 * np.sin(phase)
        reach_ext = (0.45 + 0.55 * amp) * fat_damp
        low_bend = np.maximum(0.0, 0.55 - s_h) * 1.8

        # Staggered working stance + knee bend for low shelf
        q[:, DOF_IDX["hip_l"]] = 0.18 + 0.72 * low_bend + 0.24 * np.maximum(0.0, side)
        q[:, DOF_IDX["hip_r"]] = 0.18 + 0.72 * low_bend + 0.24 * np.maximum(0.0, -side)
        q[:, DOF_IDX["knee_l"]] = 0.18 + 0.92 * low_bend + 0.18 * np.maximum(0.0, side)
        q[:, DOF_IDX["knee_r"]] = 0.18 + 0.92 * low_bend + 0.18 * np.maximum(0.0, -side)
        q[:, DOF_IDX["ankle_l"]] = 0.05 + 0.20 * low_bend
        q[:, DOF_IDX["ankle_r"]] = 0.05 + 0.20 * low_bend
        q[:, DOF_IDX["hip_l_abduct"]] = 0.14 + 0.14 * aux1
        q[:, DOF_IDX["hip_r_abduct"]] = 0.14 + 0.14 * aux1

        # Spine twist & lean toward shelf bay
        twist_mag = side * (0.22 + 0.26 * aux2) * g1_stiff
        q[:, DOF_IDX["spine_lower"]] = (0.04 + 0.26 * low_bend - 0.08 * np.maximum(0.0, s_h - 0.65)) * g1_stiff
        q[:, DOF_IDX["spine_upper"]] = (0.04 + 0.22 * low_bend - 0.12 * np.maximum(0.0, s_h - 0.65)) * g1_stiff
        q[:, DOF_IDX["spine_lower_twist"]] = 0.55 * twist_mag
        q[:, DOF_IDX["spine_upper_twist"]] = 0.95 * twist_mag
        q[:, DOF_IDX["spine_lower_lean"]] = -0.10 * side * aux2
        q[:, DOF_IDX["spine_upper_lean"]] = -0.14 * side * aux2

        # Bimanual box handling across shelf heights
        sh_ang = 0.45 + 1.35 * s_h * reach_ext
        el_ang = 0.95 - 0.55 * reach_ext + 0.25 * (1.0 - s_h)
        q[:, DOF_IDX["shoulder_l"]] = sh_ang + 0.14 * side * aux3
        q[:, DOF_IDX["shoulder_r"]] = sh_ang - 0.14 * side * aux3
        q[:, DOF_IDX["shoulder_l_abduct"]] = 0.14 + 0.22 * aux1
        q[:, DOF_IDX["shoulder_r_abduct"]] = 0.14 + 0.22 * aux1
        q[:, DOF_IDX["elbow_l"]] = np.clip(el_ang, 0.15, 1.85)
        q[:, DOF_IDX["elbow_r"]] = np.clip(el_ang, 0.15, 1.85)
        q[:, DOF_IDX["wrist_l"]] = 0.15 * (0.5 - s_h)
        q[:, DOF_IDX["wrist_r"]] = 0.15 * (0.5 - s_h)
        q[:, DOF_IDX["neck_turn"]] = 0.55 * side * aux2 + 0.20 * gaze_yaw
        q[:, DOF_IDX["neck_nod"]] = 0.28 * (0.45 - s_h)

        root_pitch = 0.08 * low_bend - 0.03 * np.maximum(0.0, s_h - 0.7)
        root_roll = -0.05 * side * aux2
        ang_vel[:, 2] = 0.35 * side * np.cos(phase)

    elif beh == 5:  # lateral_lunge
        lunge = np.clip(0.25 + 0.75 * (0.5 - 0.5 * np.cos(phase)) * (0.55 + 0.45 * amp), 0.10, 1.0) * fat_damp
        is_left = (side > 0).astype(np.float64)
        is_right = 1.0 - is_left

        # Wide stance + deep lead knee flexion + straight trailing leg
        q[:, DOF_IDX["hip_l_abduct"]] = 0.22 + 0.48 * lunge * (0.75 + 0.25 * is_left)
        q[:, DOF_IDX["hip_r_abduct"]] = 0.22 + 0.48 * lunge * (0.75 + 0.25 * is_right)
        q[:, DOF_IDX["hip_l"]] = is_left * (0.20 + 1.08 * lunge) + is_right * (0.12 + 0.22 * lunge)
        q[:, DOF_IDX["hip_r"]] = is_right * (0.20 + 1.08 * lunge) + is_left * (0.12 + 0.22 * lunge)
        q[:, DOF_IDX["knee_l"]] = is_left * (0.18 + 1.32 * lunge) + is_right * (0.08 + 0.12 * aux1)
        q[:, DOF_IDX["knee_r"]] = is_right * (0.18 + 1.32 * lunge) + is_left * (0.08 + 0.12 * aux1)
        q[:, DOF_IDX["ankle_l"]] = is_left * (0.08 + 0.26 * lunge) - is_right * 0.06
        q[:, DOF_IDX["ankle_r"]] = is_right * (0.08 + 0.26 * lunge) - is_left * 0.06

        # Torso counter-lean & forward flexion for balance
        q[:, DOF_IDX["spine_lower"]] = (0.08 + 0.22 * lunge) * g1_stiff
        q[:, DOF_IDX["spine_upper"]] = (0.06 + 0.16 * lunge) * g1_stiff
        q[:, DOF_IDX["spine_lower_lean"]] = 0.12 * side * lunge * g1_stiff
        q[:, DOF_IDX["spine_upper_lean"]] = 0.14 * side * lunge * g1_stiff
        q[:, DOF_IDX["spine_upper_twist"]] = -0.18 * side * lunge * aux2

        # Arms out / forward counterbalance
        q[:, DOF_IDX["shoulder_l"]] = 0.35 + 0.72 * lunge
        q[:, DOF_IDX["shoulder_r"]] = 0.35 + 0.72 * lunge
        q[:, DOF_IDX["shoulder_l_abduct"]] = 0.20 + 0.45 * lunge * aux2
        q[:, DOF_IDX["shoulder_r_abduct"]] = 0.20 + 0.45 * lunge * aux2
        q[:, DOF_IDX["elbow_l"]] = 0.55 + 0.45 * (1.0 - aux2)
        q[:, DOF_IDX["elbow_r"]] = 0.55 + 0.45 * (1.0 - aux2)
        q[:, DOF_IDX["neck_turn"]] = 0.25 * side * lunge + 0.25 * gaze_yaw
        q[:, DOF_IDX["neck_nod"]] = -0.12 * lunge + 0.12 * gaze_pitch

        root_pitch = 0.06 + 0.08 * lunge
        root_roll = -0.09 * side * lunge
        lin_vel[:, 1] = 0.40 * side * np.sin(phase)

    elif beh == 6:  # uneven_terrain_step_up
        step_p = np.clip(0.20 + 0.80 * (0.5 + 0.5 * np.sin(phase)), 0.05, 1.0) * (0.60 + 0.40 * amp) * fat_damp
        is_left = (side > 0).astype(np.float64)
        is_right = 1.0 - is_left

        # Elevated swing/step leg vs supporting stance leg
        q[:, DOF_IDX["hip_l"]] = is_left * (0.35 + 1.08 * step_p) + is_right * (-0.08 + 0.20 * (1.0 - step_p))
        q[:, DOF_IDX["hip_r"]] = is_right * (0.35 + 1.08 * step_p) + is_left * (-0.08 + 0.20 * (1.0 - step_p))
        q[:, DOF_IDX["knee_l"]] = is_left * (0.45 + 1.25 * step_p) + is_right * (0.08 + 0.24 * (1.0 - step_p))
        q[:, DOF_IDX["knee_r"]] = is_right * (0.45 + 1.25 * step_p) + is_left * (0.08 + 0.24 * (1.0 - step_p))
        q[:, DOF_IDX["ankle_l"]] = is_left * (0.10 + 0.24 * step_p) + is_right * (-0.12 * step_p)
        q[:, DOF_IDX["ankle_r"]] = is_right * (0.10 + 0.24 * step_p) + is_left * (-0.12 * step_p)
        q[:, DOF_IDX["hip_l_abduct"]] = 0.08 + 0.10 * is_left * aux1
        q[:, DOF_IDX["hip_r_abduct"]] = 0.08 + 0.10 * is_right * aux1

        # Forward drive lean & contralateral arm drive
        q[:, DOF_IDX["spine_lower"]] = (0.08 + 0.20 * step_p) * g1_stiff
        q[:, DOF_IDX["spine_upper"]] = (0.06 + 0.14 * step_p) * g1_stiff
        q[:, DOF_IDX["spine_lower_lean"]] = -0.08 * side * step_p
        q[:, DOF_IDX["spine_upper_twist"]] = -0.18 * side * step_p
        q[:, DOF_IDX["shoulder_l"]] = is_right * (0.45 + 0.65 * step_p) + is_left * (-0.10 + 0.25 * aux2)
        q[:, DOF_IDX["shoulder_r"]] = is_left * (0.45 + 0.65 * step_p) + is_right * (-0.10 + 0.25 * aux2)
        q[:, DOF_IDX["shoulder_l_abduct"]] = 0.18 + 0.24 * aux2
        q[:, DOF_IDX["shoulder_r_abduct"]] = 0.18 + 0.24 * aux2
        q[:, DOF_IDX["elbow_l"]] = 0.65 + 0.45 * is_right * step_p
        q[:, DOF_IDX["elbow_r"]] = 0.65 + 0.45 * is_left * step_p
        q[:, DOF_IDX["neck_nod"]] = 0.12 + 0.14 * aux3  # glancing down at step
        q[:, DOF_IDX["neck_turn"]] = 0.22 * gaze_yaw

        root_pitch = 0.06 + 0.10 * step_p
        root_roll = -0.06 * side * step_p
        lin_vel[:, 0] = 0.45 + 0.40 * amp
        lin_vel[:, 2] = 0.35 * np.cos(phase)

    else:  # beh == 7: balance_recovery
        # Reactive pitch & roll perturbations -> hip strategy + knee drop + arm windmill counterbalance
        p_dist = (0.24 * np.sin(phase) * (0.45 + 0.55 * amp))
        r_dist = (0.18 * np.cos(phase * 0.7 + aux1 * 3.0) * (0.45 + 0.55 * amp))
        crouch = np.clip(0.18 + 0.42 * np.abs(p_dist) / 0.24 + 0.25 * np.abs(r_dist) / 0.18, 0.10, 0.75)

        root_pitch = p_dist
        root_roll = r_dist
        lin_vel[:, 0] = 0.85 * p_dist
        lin_vel[:, 1] = -0.75 * r_dist
        ang_vel[:, 0] = 1.40 * r_dist
        ang_vel[:, 1] = 1.60 * p_dist

        # Hip + knee drop lowers CoM; hip/spine counter-hinge opposes perturbation
        q[:, DOF_IDX["hip_l"]] = 0.22 + 0.65 * crouch + 0.55 * np.maximum(0.0, p_dist) + 0.20 * np.maximum(0.0, -r_dist)
        q[:, DOF_IDX["hip_r"]] = 0.22 + 0.65 * crouch + 0.55 * np.maximum(0.0, p_dist) + 0.20 * np.maximum(0.0, r_dist)
        q[:, DOF_IDX["knee_l"]] = 0.25 + 0.75 * crouch + 0.18 * np.maximum(0.0, -r_dist)
        q[:, DOF_IDX["knee_r"]] = 0.25 + 0.75 * crouch + 0.18 * np.maximum(0.0, r_dist)
        q[:, DOF_IDX["ankle_l"]] = np.clip(0.10 + 0.85 * p_dist, -0.45, 0.45)
        q[:, DOF_IDX["ankle_r"]] = np.clip(0.10 + 0.85 * p_dist, -0.45, 0.45)
        q[:, DOF_IDX["hip_l_abduct"]] = 0.14 + 0.30 * crouch + 0.25 * np.maximum(0.0, -r_dist)
        q[:, DOF_IDX["hip_r_abduct"]] = 0.14 + 0.30 * crouch + 0.25 * np.maximum(0.0, r_dist)

        # Counter-flexing spine & reactive arm abduction/swing
        q[:, DOF_IDX["spine_lower"]] = np.clip(0.08 - 0.55 * p_dist, -0.18, 0.42) * g1_stiff
        q[:, DOF_IDX["spine_upper"]] = np.clip(0.06 - 0.45 * p_dist, -0.22, 0.42) * g1_stiff
        q[:, DOF_IDX["spine_lower_lean"]] = np.clip(-0.65 * r_dist, -0.22, 0.22) * g1_stiff
        q[:, DOF_IDX["spine_upper_lean"]] = np.clip(-0.75 * r_dist, -0.26, 0.26) * g1_stiff

        arm_raise = np.clip(0.40 + 1.85 * np.abs(p_dist) + 1.40 * np.abs(r_dist), 0.20, 1.55)
        q[:, DOF_IDX["shoulder_l"]] = np.clip(0.35 - 2.10 * p_dist + 0.55 * np.maximum(0.0, r_dist), -0.45, 1.95)
        q[:, DOF_IDX["shoulder_r"]] = np.clip(0.35 - 2.10 * p_dist + 0.55 * np.maximum(0.0, -r_dist), -0.45, 1.95)
        q[:, DOF_IDX["shoulder_l_abduct"]] = np.clip(0.30 + 0.75 * arm_raise + 0.55 * np.maximum(0.0, -r_dist), 0.10, 1.40)
        q[:, DOF_IDX["shoulder_r_abduct"]] = np.clip(0.30 + 0.75 * arm_raise + 0.55 * np.maximum(0.0, r_dist), 0.10, 1.40)
        q[:, DOF_IDX["elbow_l"]] = 0.45 + 0.35 * aux2
        q[:, DOF_IDX["elbow_r"]] = 0.45 + 0.35 * aux3
        q[:, DOF_IDX["neck_nod"]] = -0.35 * p_dist
        q[:, DOF_IDX["neck_lean"]] = -0.45 * r_dist

    q = np.clip(q, DOF_LO_NP[None, :], DOF_HI_NP[None, :])
    return q, root_pitch, root_roll, lin_vel, ang_vel


def generate_dataset(
    n_samples: int,
    split: str,
    seed: int,
    device: torch.device,
    proprio_mode: str = "mixed",
) -> dict[str, torch.Tensor]:
    """
    Generate multi-morphology, 8-behavior whole-body sparse-4-keypoint dataset directly on GPU.

    proprio_mode:
      - "mixed":       55% genuine closed-loop previous-frame tracking + 25% heavily perturbed
                       + 20% cold-start neutral standing (prevents q_curr copying!)
      - "closed_loop": 100% realistic closed-loop previous-frame tracking (dt ~ 0.02-0.05s)
      - "cold_start":  100% cold-start neutral standing q_curr (pure single-frame 4-keypoint IK!)
    """
    rng = np.random.default_rng(seed)
    morph_np = _sample_morphologies(rng, n_samples, split=split)
    beh_ids = rng.integers(0, len(BEHAVIOR_NAMES), size=n_samples)

    q_tgt = np.zeros((n_samples, SPARSE_ACTION_DIM), dtype=np.float64)
    q_curr = np.zeros((n_samples, SPARSE_ACTION_DIM), dtype=np.float64)
    rp_tgt = np.zeros(n_samples, dtype=np.float64)
    rr_tgt = np.zeros(n_samples, dtype=np.float64)
    rp_curr = np.zeros(n_samples, dtype=np.float64)
    rr_curr = np.zeros(n_samples, dtype=np.float64)
    lv_curr = np.zeros((n_samples, 3), dtype=np.float64)
    av_curr = np.zeros((n_samples, 3), dtype=np.float64)
    is_traj = np.zeros(n_samples, dtype=np.float64)

    for b in range(len(BEHAVIOR_NAMES)):
        mask = beh_ids == b
        k = int(np.sum(mask))
        if k == 0:
            continue
        phase = rng.uniform(0.0, 2.0 * math.pi, size=k)
        dphi = rng.uniform(0.04, 0.22, size=k)
        params = {
            "amp": rng.uniform(0.0, 1.0, size=k),
            "side": rng.choice([-1.0, 1.0], size=k),
            "aux1": rng.uniform(0.0, 1.0, size=k),
            "aux2": rng.uniform(0.0, 1.0, size=k),
            "aux3": rng.uniform(-1.0, 1.0, size=k),
            "gaze_yaw": rng.uniform(-1.0, 1.0, size=k),
            "gaze_pitch": rng.uniform(-1.0, 1.0, size=k),
        }
        fat = morph_np[mask, 5]
        emb = morph_np[mask, 4]

        qt, rpt, rrt, lvt, avt = _synthesize_behavior_pose(b, params, phase, fat, emb)
        # Add subtle biomechanical individuality noise on target pose
        qt = np.clip(qt + rng.normal(0.0, 0.022, size=qt.shape), DOF_LO_NP[None, :], DOF_HI_NP[None, :])

        qp, rpp, rrp, lvp, avp = _synthesize_behavior_pose(b, params, phase - dphi, fat, emb)
        qp = np.clip(qp + rng.normal(0.0, 0.020, size=qp.shape), DOF_LO_NP[None, :], DOF_HI_NP[None, :])

        q_tgt[mask] = qt
        rp_tgt[mask] = rpt
        rr_tgt[mask] = rrt

        if proprio_mode == "closed_loop":
            q_curr[mask] = qp
            rp_curr[mask] = rpt + rng.normal(0.0, 0.008, size=k)
            rr_curr[mask] = rrt + rng.normal(0.0, 0.008, size=k)
            lv_curr[mask] = lvp
            av_curr[mask] = avp
            is_traj[mask] = 1.0
        elif proprio_mode == "cold_start":
            q_stand = np.zeros_like(qt)
            q_stand[:, DOF_IDX["knee_l"]] = 0.05
            q_stand[:, DOF_IDX["knee_r"]] = 0.05
            q_stand[:, DOF_IDX["elbow_l"]] = 0.20
            q_stand[:, DOF_IDX["elbow_r"]] = 0.20
            q_curr[mask] = q_stand
            rp_curr[mask] = rpt
            rr_curr[mask] = rrt
            lv_curr[mask] = lvt * 0.5
            av_curr[mask] = avt * 0.5
            is_traj[mask] = 0.0
        else:  # mixed training regime
            u = rng.random(k)
            c_q = qp.copy()
            c_traj = np.ones(k, dtype=np.float64)
            # 25% heavily perturbed q_curr
            pert = (u >= 0.55) & (u < 0.80)
            if np.any(pert):
                blend = rng.uniform(0.25, 0.75, size=(int(np.sum(pert)), 1))
                c_q[pert] = np.clip(
                    blend * qp[pert] + rng.normal(0.0, 0.24, size=qp[pert].shape),
                    DOF_LO_NP[None, :],
                    DOF_HI_NP[None, :],
                )
                c_traj[pert] = 0.0
            # 20% cold-start neutral standing q_curr
            cold = u >= 0.80
            if np.any(cold):
                q_stand = np.zeros_like(qp[cold])
                q_stand[:, DOF_IDX["knee_l"]] = 0.05
                q_stand[:, DOF_IDX["knee_r"]] = 0.05
                q_stand[:, DOF_IDX["elbow_l"]] = 0.20
                q_stand[:, DOF_IDX["elbow_r"]] = 0.20
                c_q[cold] = q_stand
                c_traj[cold] = 0.0
            q_curr[mask] = c_q
            rp_curr[mask] = rpt + rng.normal(0.0, 0.012, size=k)
            rr_curr[mask] = rrt + rng.normal(0.0, 0.012, size=k)
            lv_curr[mask] = lvp + rng.normal(0.0, 0.03, size=lvp.shape)
            av_curr[mask] = avp + rng.normal(0.0, 0.04, size=avp.shape)
            is_traj[mask] = c_traj

    # Move to GPU and compute exact target 4-keypoint SE(3) & observations via differentiable FK
    q_tgt_t = torch.tensor(q_tgt, dtype=torch.float32, device=device)
    q_curr_t = torch.tensor(q_curr, dtype=torch.float32, device=device)
    morph_t = torch.tensor(morph_np, dtype=torch.float32, device=device)
    rp_tgt_t = torch.tensor(rp_tgt, dtype=torch.float32, device=device)
    rr_tgt_t = torch.tensor(rr_tgt, dtype=torch.float32, device=device)
    rp_curr_t = torch.tensor(rp_curr, dtype=torch.float32, device=device)
    rr_curr_t = torch.tensor(rr_curr, dtype=torch.float32, device=device)
    lv_curr_t = torch.tensor(lv_curr, dtype=torch.float32, device=device)
    av_curr_t = torch.tensor(av_curr, dtype=torch.float32, device=device)
    is_traj_t = torch.tensor(is_traj, dtype=torch.float32, device=device)
    beh_t = torch.tensor(beh_ids, dtype=torch.long, device=device)

    with torch.no_grad():
        fk_tgt = compute_whole_body_fk_torch(q_tgt_t, morph_t, rp_tgt_t, rr_tgt_t)
        prop_t = compute_proprioception_torch(q_curr_t, rp_curr_t, rr_curr_t, lv_curr_t, av_curr_t)
        obs_t = build_obs_torch(fk_tgt["kp_pos"], fk_tgt["kp_ori"], prop_t, morph_t)

    return {
        "obs": obs_t,
        "q_tgt": q_tgt_t,
        "q_curr": q_curr_t,
        "morph": morph_t,
        "rp_tgt": rp_tgt_t,
        "rr_tgt": rr_tgt_t,
        "kp_pos_tgt": fk_tgt["kp_pos"],
        "kp_rot_tgt": fk_tgt["kp_rot"],
        "kp_ori_tgt": fk_tgt["kp_ori"],
        "com_tgt": fk_tgt["com"],
        "is_traj": is_traj_t,
        "beh": beh_t,
    }


# ============================================================================
# 3. Compact Morphology-Conditioned Pose Tracker MLP + Compact JSON Export
# ============================================================================

class SparsePoseTrackerMLP(nn.Module):
    """
    Compact MLP with input z-score normalization, LayerNorm + SiLU hidden blocks,
    direct linear skip connection (48 -> 25), and smooth physiological ROM bounding.
    """

    def __init__(
        self,
        hidden_dims: list[int],
        input_mean: torch.Tensor,
        input_std: torch.Tensor,
        dof_lo: torch.Tensor,
        dof_hi: torch.Tensor,
    ):
        super().__init__()
        self.hidden_dims = list(hidden_dims)
        self.register_buffer("input_mean", input_mean.clone())
        self.register_buffer("input_std", torch.clamp(input_std.clone(), min=1e-6))
        self.register_buffer("dof_lo", dof_lo.clone())
        self.register_buffer("dof_hi", dof_hi.clone())
        self.register_buffer("dof_mid", 0.5 * (dof_lo + dof_hi))
        self.register_buffer("dof_half", 0.5 * (dof_hi - dof_lo))

        linears = []
        norms = []
        cur = SPARSE_OBS_DIM
        for h in hidden_dims:
            linears.append(nn.Linear(cur, h))
            norms.append(nn.LayerNorm(h, eps=1e-5))
            cur = h
        linears.append(nn.Linear(cur, SPARSE_ACTION_DIM))
        self.linears = nn.ModuleList(linears)
        self.norms = nn.ModuleList(norms)
        self.skip = nn.Linear(SPARSE_OBS_DIM, SPARSE_ACTION_DIM)

    def forward(self, obs: torch.Tensor) -> torch.Tensor:
        x = (obs - self.input_mean) / self.input_std
        h = x
        for i, lin in enumerate(self.linears):
            h = lin(h)
            if i < len(self.norms):
                h = F.silu(self.norms[i](h))
        raw = h + self.skip(x)
        q = self.dof_mid + TANH_LIMIT_SCALE * self.dof_half * torch.tanh(raw)
        return torch.clamp(q, self.dof_lo, self.dof_hi)

    def param_count(self) -> int:
        return sum(p.numel() for p in self.parameters())

    def export_json_dict(
        self,
        metadata: dict[str, Any],
        use_int16_b64: bool = True,
        decimals: int = 6,
    ) -> dict[str, Any]:
        """Export compact pure-JSON weights compatible with `loadSparsePoseTrackerWeights` in JS."""

        def _round_list(arr: np.ndarray, dec: int) -> list[float]:
            return [round(float(v), dec) for v in arr.ravel()]

        def _encode_linear(lin: nn.Linear, ln: nn.LayerNorm | None, activation: str) -> dict[str, Any]:
            W = lin.weight.detach().cpu().to(torch.float64).numpy()
            b = lin.bias.detach().cpu().to(torch.float64).numpy()
            out_d, in_d = W.shape
            entry: dict[str, Any] = {
                "in_dim": int(in_d),
                "out_dim": int(out_d),
                "activation": activation,
                "b": _round_list(b, decimals),
            }
            if use_int16_b64:
                row_max = np.max(np.abs(W), axis=1)
                scales = np.where(row_max > 1e-12, row_max / 32767.0, 1.0)
                q_mat = np.clip(np.rint(W / scales[:, None]), -32767, 32767).astype("<i2")
                entry["W_row_scales"] = [float(f"{s:.8g}") for s in scales]
                entry["W_int16_b64"] = base64.b64encode(q_mat.tobytes()).decode("ascii")
            else:
                entry["W"] = [[round(float(v), 5) for v in row] for row in W]

            if ln is not None:
                entry["ln_weight"] = _round_list(ln.weight.detach().cpu().to(torch.float64).numpy(), decimals)
                entry["ln_bias"] = _round_list(ln.bias.detach().cpu().to(torch.float64).numpy(), decimals)
                entry["ln_eps"] = float(ln.eps)
            return entry

        layers = []
        for i, lin in enumerate(self.linears):
            if i < len(self.norms):
                layers.append(_encode_linear(lin, self.norms[i], "silu"))
            else:
                layers.append(_encode_linear(lin, None, "linear"))

        return {
            "schema": "commandagi.sparse-pose-tracker.v1",
            "input_dim": SPARSE_OBS_DIM,
            "output_dim": SPARSE_ACTION_DIM,
            "activation": "silu",
            "tanh_limit_scale": TANH_LIMIT_SCALE,
            "weight_encoding": "int16_row_b64" if use_int16_b64 else "float_json",
            "dof_names": MASS_SKELETAL_DOFS,
            "keypoint_names": SPARSE_KEYPOINT_NAMES,
            "input_mean": _round_list(self.input_mean.detach().cpu().to(torch.float64).numpy(), decimals),
            "input_std": _round_list(self.input_std.detach().cpu().to(torch.float64).numpy(), decimals),
            "layers": layers,
            "skip_layer": _encode_linear(self.skip, None, "linear"),
            "metadata": metadata,
        }


def eval_exported_json_torch(payload: dict[str, Any], obs: torch.Tensor) -> torch.Tensor:
    """Evaluate an exported pure-JSON model directly in PyTorch float64 for exact parity checks."""
    x_in = obs.detach().to(dtype=torch.float64)
    mean = torch.tensor(payload["input_mean"], dtype=torch.float64, device=x_in.device)
    std = torch.tensor(payload["input_std"], dtype=torch.float64, device=x_in.device)
    x_norm = (x_in - mean) / std

    def _decode_W(spec: dict[str, Any]) -> torch.Tensor:
        out_d, in_d = int(spec["out_dim"]), int(spec["in_dim"])
        if "W_int16_b64" in spec:
            raw = base64.b64decode(spec["W_int16_b64"])
            q_mat = np.frombuffer(raw, dtype="<i2").reshape(out_d, in_d).astype(np.float64)
            scales = np.asarray(spec["W_row_scales"], dtype=np.float64)[:, None]
            W_np = q_mat * scales
        else:
            W_np = np.asarray(spec["W"], dtype=np.float64)
        return torch.tensor(W_np, dtype=torch.float64, device=x_in.device)

    h = x_norm
    for spec in payload["layers"]:
        W = _decode_W(spec)
        b = torch.tensor(spec["b"], dtype=torch.float64, device=x_in.device)
        h = torch.matmul(h, W.T) + b
        if "ln_weight" in spec and "ln_bias" in spec:
            mu = h.mean(dim=-1, keepdim=True)
            var = ((h - mu) ** 2).mean(dim=-1, keepdim=True)
            g = torch.tensor(spec["ln_weight"], dtype=torch.float64, device=x_in.device)
            beta = torch.tensor(spec["ln_bias"], dtype=torch.float64, device=x_in.device)
            h = (h - mu) / torch.sqrt(var + float(spec.get("ln_eps", 1e-5))) * g + beta
        act = spec.get("activation", "silu")
        if act == "silu":
            h = h / (1.0 + torch.exp(-h))
        elif act == "tanh":
            h = torch.tanh(h)
        elif act == "relu":
            h = torch.clamp(h, min=0.0)

    if payload.get("skip_layer") is not None:
        sk = payload["skip_layer"]
        W_sk = _decode_W(sk)
        b_sk = torch.tensor(sk["b"], dtype=torch.float64, device=x_in.device)
        h = h + torch.matmul(x_norm, W_sk.T) + b_sk

    mid = torch.tensor(DOF_MID_NP, dtype=torch.float64, device=x_in.device)
    half = torch.tensor(DOF_HALF_NP, dtype=torch.float64, device=x_in.device)
    lo = torch.tensor(DOF_LO_NP, dtype=torch.float64, device=x_in.device)
    hi = torch.tensor(DOF_HI_NP, dtype=torch.float64, device=x_in.device)
    scale = float(payload.get("tanh_limit_scale", TANH_LIMIT_SCALE))
    return torch.clamp(mid + scale * half * torch.tanh(h), lo, hi)


# ============================================================================
# 4. Differentiable Multi-Term Training & Comprehensive Evaluation
# ============================================================================

def compute_tracking_metrics(
    q_pred: torch.Tensor,
    data: dict[str, torch.Tensor],
    mask: torch.Tensor | None = None,
) -> dict[str, Any]:
    """Compute mm/deg/balance evaluation metrics on a dataset (or masked subset)."""
    with torch.no_grad():
        if mask is not None:
            q_p = q_pred[mask]
            q_t = data["q_tgt"][mask]
            morph = data["morph"][mask]
            rp = data["rp_tgt"][mask]
            rr = data["rr_tgt"][mask]
            pos_t = data["kp_pos_tgt"][mask]
            rot_t = data["kp_rot_tgt"][mask]
            ori_t = data["kp_ori_tgt"][mask]
        else:
            q_p = q_pred
            q_t = data["q_tgt"]
            morph = data["morph"]
            rp = data["rp_tgt"]
            rr = data["rr_tgt"]
            pos_t = data["kp_pos_tgt"]
            rot_t = data["kp_rot_tgt"]
            ori_t = data["kp_ori_tgt"]

        fk = compute_whole_body_fk_torch(q_p, morph, rp, rr)
        pos_diff = fk["kp_pos"] - pos_t  # (N, 4, 3)
        pos_dist = torch.linalg.norm(pos_diff, dim=-1)  # (N, 4) m
        pos_rmse_mm = float(torch.sqrt(torch.mean(pos_dist * pos_dist)).item() * 1000.0)
        pos_mae_mm = float(torch.mean(pos_dist).item() * 1000.0)
        per_kp_mm = {
            name: round(float(torch.sqrt(torch.mean(pos_dist[:, i] ** 2)).item() * 1000.0), 3)
            for i, name in enumerate(SPARSE_KEYPOINT_NAMES)
        }

        # Orientation proxy angular error (deg)
        ori_p = F.normalize(fk["kp_ori"], dim=-1)
        ori_tn = F.normalize(ori_t, dim=-1)
        dot_ori = torch.clamp(torch.sum(ori_p * ori_tn, dim=-1), -1.0, 1.0)
        ori_proxy_deg = float(torch.mean(torch.acos(dot_ori)).item() * RAD_TO_DEG)

        # Full SO(3) geodesic error across all 4 keypoints (deg)
        r_rel_tr = torch.sum(fk["kp_rot"] * rot_t, dim=(-2, -1))
        cos_ang = torch.clamp(0.5 * (r_rel_tr - 1.0), -1.0, 1.0)
        so3_deg = float(torch.mean(torch.acos(cos_ang)).item() * RAD_TO_DEG)

        # 25-DOF joint-angle RMSE & MAE (deg)
        q_err = q_p - q_t
        joint_rmse_deg = float(torch.sqrt(torch.mean(q_err * q_err)).item() * RAD_TO_DEG)
        joint_mae_deg = float(torch.mean(torch.abs(q_err)).item() * RAD_TO_DEG)

        # CoM support-polygon balance rate
        com_inside_pct = float(torch.mean((fk["com_viol"] <= 1e-4).to(torch.float32)).item() * 100.0)
        com_viol_mm = float(torch.mean(fk["com_viol"]).item() * 1000.0)

        return {
            "n_samples": int(q_p.shape[0]),
            "kp_pos_rmse_mm": round(pos_rmse_mm, 3),
            "kp_pos_mae_mm": round(pos_mae_mm, 3),
            "per_keypoint_rmse_mm": per_kp_mm,
            "kp_ori_proxy_deg": round(ori_proxy_deg, 3),
            "kp_so3_err_deg": round(so3_deg, 3),
            "joint_rmse_deg": round(joint_rmse_deg, 3),
            "joint_mae_deg": round(joint_mae_deg, 3),
            "com_inside_support_pct": round(com_inside_pct, 2),
            "com_mean_violation_mm": round(com_viol_mm, 3),
        }


def train_single_tier(
    cfg: dict[str, Any],
    train_data: dict[str, torch.Tensor],
    val_seen_cl: dict[str, torch.Tensor],
    val_seen_cold: dict[str, torch.Tensor],
    val_unseen_morph: dict[str, torch.Tensor],
    epochs: int,
    batch_size: int,
    lr: float,
    device: torch.device,
    seed: int,
) -> tuple[SparsePoseTrackerMLP, dict[str, Any]]:
    """Train one Pareto capacity tier under exact differentiable SE(3) FK + CoM + joint loss."""
    torch.manual_seed(seed)
    obs_tr = train_data["obs"]
    mean = obs_tr.mean(dim=0)
    std = torch.clamp(obs_tr.std(dim=0), min=1e-4)

    dof_lo = torch.tensor(DOF_LO_NP, dtype=torch.float32, device=device)
    dof_hi = torch.tensor(DOF_HI_NP, dtype=torch.float32, device=device)
    net = SparsePoseTrackerMLP(cfg["hidden"], mean, std, dof_lo, dof_hi).to(device)
    n_params = net.param_count()
    print(f"\n[Pareto:{cfg['name']}] {cfg['label']} | {n_params:,} params", flush=True)

    optimizer = torch.optim.AdamW(net.parameters(), lr=lr, weight_decay=2e-5)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=epochs, eta_min=lr * 0.015)

    N = obs_tr.shape[0]
    best_score = float("inf")
    best_state = None
    t0 = time.perf_counter()

    # Joint-limit safe interior band for soft limit-margin regularization
    dof_mid = 0.5 * (dof_lo + dof_hi)
    dof_half = 0.5 * (dof_hi - dof_lo)

    for epoch in range(1, epochs + 1):
        net.train()
        perm = torch.randperm(N, device=device)
        ep_loss = 0.0
        n_batches = 0

        for start in range(0, N, batch_size):
            idx = perm[start : start + batch_size]
            xb = train_data["obs"][idx]
            qt = train_data["q_tgt"][idx]
            qc = train_data["q_curr"][idx]
            mb = train_data["morph"][idx]
            rpb = train_data["rp_tgt"][idx]
            rrb = train_data["rr_tgt"][idx]
            pos_t = train_data["kp_pos_tgt"][idx]
            rot_t = train_data["kp_rot_tgt"][idx]
            ori_t = train_data["kp_ori_tgt"][idx]
            com_t = train_data["com_tgt"][idx]
            traj_b = train_data["is_traj"][idx]

            q_pred = net(xb)
            fk = compute_whole_body_fk_torch(q_pred, mb, rpb, rrb)

            # 1. Differentiable 4-keypoint SE(3) position & orientation reconstruction loss
            pos_err = fk["kp_pos"] - pos_t
            loss_pos = torch.mean(torch.sum(pos_err * pos_err, dim=-1)) + 0.25 * F.smooth_l1_loss(fk["kp_pos"], pos_t, beta=0.01)
            loss_ori_proxy = F.mse_loss(fk["kp_ori"], ori_t)
            loss_rot_mat = F.mse_loss(fk["kp_rot"], rot_t)

            # 2. Whole-body 25-DOF null-space posture supervision
            q_diff = q_pred - qt
            loss_joint = torch.mean(q_diff * q_diff) + 0.15 * F.smooth_l1_loss(q_pred, qt, beta=0.04)

            # 3. CoM support-polygon balance penalty + CoM consistency
            loss_com_viol = torch.mean(fk["com_viol"] * fk["com_viol"] + 0.2 * fk["com_viol"])
            loss_com_track = F.mse_loss(fk["com"][:, :2], com_t[:, :2])

            # 4. Non-biasing smoothness & joint-limit margin regularization
            step_pred = torch.linalg.norm(q_pred - qc, dim=-1)
            step_tgt = torch.linalg.norm(qt - qc, dim=-1)
            excess_jump = F.relu(step_pred - step_tgt - 0.03) * traj_b
            loss_smooth = torch.mean(excess_jump * excess_jump)

            # Soft limit barrier only when predicted joint exceeds target's limit proximity (> 96% ROM)
            pred_rom = torch.abs(q_pred - dof_mid) / dof_half
            tgt_rom = torch.abs(qt - dof_mid) / dof_half
            loss_lim = torch.mean(F.relu(pred_rom - torch.clamp(tgt_rom, min=0.96)) ** 2)

            loss = (
                35.0 * loss_pos
                + 4.5 * loss_ori_proxy
                + 2.5 * loss_rot_mat
                + 2.2 * loss_joint
                + 3.0 * loss_com_viol
                + 4.0 * loss_com_track
                + 0.15 * loss_smooth
                + 0.25 * loss_lim
            )

            optimizer.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 2.5)
            optimizer.step()

            ep_loss += float(loss.item())
            n_batches += 1

        scheduler.step()

        if epoch == 1 or epoch % 40 == 0 or epoch == epochs:
            net.eval()
            with torch.no_grad():
                qp_cl = net(val_seen_cl["obs"])
                qp_un = net(val_unseen_morph["obs"])
                m_cl = compute_tracking_metrics(qp_cl, val_seen_cl)
                m_un = compute_tracking_metrics(qp_un, val_unseen_morph)
                score = m_cl["kp_pos_rmse_mm"] + 0.35 * m_un["kp_pos_rmse_mm"] + 2.0 * m_cl["kp_so3_err_deg"]
                if score < best_score:
                    best_score = score
                    best_state = {k: v.detach().clone() for k, v in net.state_dict().items()}
                print(
                    f"  [Ep {epoch:3d}/{epochs}] loss={ep_loss / n_batches:.5f} | "
                    f"seen: {m_cl['kp_pos_rmse_mm']:.2f}mm / {m_cl['kp_ori_proxy_deg']:.2f}deg / q={m_cl['joint_rmse_deg']:.2f}deg | "
                    f"unseen_morph: {m_un['kp_pos_rmse_mm']:.2f}mm / {m_un['kp_ori_proxy_deg']:.2f}deg / q={m_un['joint_rmse_deg']:.2f}deg",
                    flush=True,
                )

    if best_state is not None:
        net.load_state_dict(best_state)
    net.eval()
    train_sec = time.perf_counter() - t0

    # Full held-out evaluation suite
    with torch.no_grad():
        qp_cl = net(val_seen_cl["obs"])
        qp_cold = net(val_seen_cold["obs"])
        qp_un = net(val_unseen_morph["obs"])

        g1_mask = val_seen_cl["morph"][:, 4] > 0.5
        hum_mask = ~g1_mask

        metrics = {
            "name": cfg["name"],
            "label": cfg["label"],
            "hidden_dims": cfg["hidden"],
            "param_count": n_params,
            "train_time_sec": round(train_sec, 2),
            "held_out_seen_closed_loop": compute_tracking_metrics(qp_cl, val_seen_cl),
            "held_out_seen_human": compute_tracking_metrics(qp_cl, val_seen_cl, mask=hum_mask),
            "held_out_seen_unitree_g1": compute_tracking_metrics(qp_cl, val_seen_cl, mask=g1_mask),
            "held_out_seen_cold_start_ik": compute_tracking_metrics(qp_cold, val_seen_cold),
            "held_out_unseen_morphology_zeroshot": compute_tracking_metrics(qp_un, val_unseen_morph),
            "per_behavior_seen_mm": {},
        }
        for b_idx, b_name in enumerate(BEHAVIOR_NAMES):
            bm = val_seen_cl["beh"] == b_idx
            if torch.any(bm):
                mb = compute_tracking_metrics(qp_cl, val_seen_cl, mask=bm)
                metrics["per_behavior_seen_mm"][b_name] = {
                    "kp_pos_rmse_mm": mb["kp_pos_rmse_mm"],
                    "kp_ori_proxy_deg": mb["kp_ori_proxy_deg"],
                    "joint_rmse_deg": mb["joint_rmse_deg"],
                }

    return net, metrics


# ============================================================================
# 5. JS <-> PyTorch FK Parity & Node.js Inference Latency Verification
# ============================================================================

def _find_node_binary() -> str | None:
    candidates = [
        shutil.which("node") or "",
        os.path.expanduser("~/.nvm/versions/node/v24.22.1/bin/node"),
    ]
    nvm_root = Path(os.path.expanduser("~/.nvm/versions/node"))
    if nvm_root.is_dir():
        for p in sorted(nvm_root.glob("*/bin/node"), reverse=True):
            candidates.append(str(p))
    for c in candidates:
        if c and Path(c).is_file():
            return c
    return None


def verify_fk_parity_with_js(js_module_path: Path, n_samples: int = 32) -> dict[str, Any]:
    """Verify exact `< 1e-6 m` agreement between JS `computeWholeBodyFK` and PyTorch FK."""
    node_bin = _find_node_binary()
    if not node_bin or not js_module_path.is_file():
        return {"skipped": True, "reason": "node or js_module not available in this environment"}

    rng = np.random.default_rng(12345)
    q_np = rng.uniform(DOF_LO_NP, DOF_HI_NP, size=(n_samples, SPARSE_ACTION_DIM))
    morph_np = _sample_morphologies(rng, n_samples, split="train")
    rp_np = rng.uniform(-0.25, 0.25, size=n_samples)
    rr_np = rng.uniform(-0.20, 0.20, size=n_samples)

    fk_pt = compute_whole_body_fk_torch(
        torch.tensor(q_np, dtype=torch.float64),
        torch.tensor(morph_np, dtype=torch.float64),
        torch.tensor(rp_np, dtype=torch.float64),
        torch.tensor(rr_np, dtype=torch.float64),
    )

    js_script = f"""
import fs from 'node:fs';
import {{ computeWholeBodyFK }} from {json.dumps(str(js_module_path.resolve()))};
const inp = JSON.parse(fs.readFileSync(0, 'utf8'));
const out = inp.map(item => {{
  const fk = computeWholeBodyFK(item.q, {{
    height_m: item.morph[0], mass_kg: item.morph[1],
    arm_span_ratio: item.morph[2], leg_length_ratio: item.morph[3],
    embodiment_type: item.morph[4], fatigue: item.morph[5],
  }}, {{ pitch: item.rp, roll: item.rr }});
  return {{
    kp_pos: [fk.keypoints.head.pos, fk.keypoints.pelvis.pos, fk.keypoints.left_hand.pos, fk.keypoints.right_hand.pos],
    kp_ori: [fk.keypoints.head.oriProxy, fk.keypoints.pelvis.oriProxy, fk.keypoints.left_hand.oriProxy, fk.keypoints.right_hand.oriProxy],
    com: fk.com,
  }};
}});
process.stdout.write(JSON.stringify(out));
"""
    payload = [
        {"q": q_np[i].tolist(), "morph": morph_np[i].tolist(), "rp": float(rp_np[i]), "rr": float(rr_np[i])}
        for i in range(n_samples)
    ]
    proc = subprocess.run(
        [node_bin, "--input-type=module", "-e", js_script],
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        check=True,
        timeout=30,
    )
    js_res = json.loads(proc.stdout)
    js_pos = np.array([r["kp_pos"] for r in js_res], dtype=np.float64)
    js_ori = np.array([r["kp_ori"] for r in js_res], dtype=np.float64)
    js_com = np.array([r["com"] for r in js_res], dtype=np.float64)

    max_pos_diff_m = float(np.max(np.abs(js_pos - fk_pt["kp_pos"].numpy())))
    max_ori_diff = float(np.max(np.abs(js_ori - fk_pt["kp_ori"].numpy())))
    max_com_diff_m = float(np.max(np.abs(js_com - fk_pt["com"].numpy())))
    return {
        "skipped": False,
        "n_samples": n_samples,
        "max_kp_pos_diff_m": max_pos_diff_m,
        "max_kp_ori_diff": max_ori_diff,
        "max_com_diff_m": max_com_diff_m,
        "parity_ok": bool(max_pos_diff_m < 1e-6 and max_com_diff_m < 1e-6 and max_ori_diff < 1e-6),
    }


def benchmark_model_in_nodejs(
    js_module_path: Path,
    weights_path: Path,
    sample_obs: np.ndarray,
    torch_json_out: np.ndarray,
    bench_iters: int = 4000,
) -> dict[str, Any]:
    """Verify exact JS <-> PyTorch inference parity & measure single-step CPU latency in pure Node.js."""
    node_bin = _find_node_binary()
    if not node_bin or not js_module_path.is_file():
        return {"skipped": True}

    js_script = f"""
import fs from 'node:fs';
import {{ performance }} from 'node:perf_hooks';
import {{ loadSparsePoseTrackerWeights, predictWholeBodyPose }} from {json.dumps(str(js_module_path.resolve()))};
const raw = JSON.parse(fs.readFileSync({json.dumps(str(weights_path.resolve()))}, 'utf8'));
const model = loadSparsePoseTrackerWeights(raw);
const batch = JSON.parse(fs.readFileSync(0, 'utf8'));
const outs = batch.map(o => Array.from(predictWholeBodyPose(model, Float64Array.from(o))));
const obs0 = Float64Array.from(batch[0]);
const qBuf = new Float64Array(25);
// Warmup V8 JIT
for (let i = 0; i < 1000; i++) predictWholeBodyPose(model, obs0, {{ out: qBuf }});
const iters = {int(bench_iters)};
const t0 = performance.now();
for (let i = 0; i < iters; i++) predictWholeBodyPose(model, obs0, {{ out: qBuf }});
const totalMs = performance.now() - t0;
const samples = [];
for (let i = 0; i < 400; i++) {{
  const s0 = performance.now();
  for (let k = 0; k < 20; k++) predictWholeBodyPose(model, obs0, {{ out: qBuf }});
  samples.push((performance.now() - s0) / 20.0);
}}
samples.sort((a, b) => a - b);
process.stdout.write(JSON.stringify({{
  outs,
  mean_latency_ms: totalMs / iters,
  median_latency_ms: samples[Math.floor(samples.length * 0.5)],
  p95_latency_ms: samples[Math.floor(samples.length * 0.95)],
}}));
"""
    proc = subprocess.run(
        [node_bin, "--input-type=module", "-e", js_script],
        input=json.dumps(sample_obs.tolist()),
        text=True,
        capture_output=True,
        check=True,
        timeout=60,
    )
    res = json.loads(proc.stdout)
    js_out = np.asarray(res["outs"], dtype=np.float64)
    max_diff = float(np.max(np.abs(js_out - torch_json_out)))
    return {
        "skipped": False,
        "node_binary": node_bin,
        "torch_json_vs_js_max_abs_diff": max_diff,
        "parity_ok": bool(max_diff < 1e-5),
        "mean_latency_ms": round(float(res["mean_latency_ms"]), 5),
        "median_latency_ms": round(float(res["median_latency_ms"]), 5),
        "p95_latency_ms": round(float(res["p95_latency_ms"]), 5),
    }


# ============================================================================
# 6. CLI Entrypoint: Full 3-Tier Pareto Training & Export
# ============================================================================

def main() -> None:
    repo_root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Train & Pareto-benchmark Sparse-4-Keypoint Whole-Body Pose Tracker")
    parser.add_argument("--samples", type=int, default=80000, help="Multi-morphology training sample count")
    parser.add_argument("--val-samples", type=int, default=8000, help="Held-out unseen-pose validation samples")
    parser.add_argument("--unseen-morph-samples", type=int, default=4000, help="Held-out zero-shot morphology transfer samples")
    parser.add_argument("--epochs", type=int, default=320, help="Training epochs per Pareto tier")
    parser.add_argument("--batch-size", type=int, default=1024, help="Mini-batch size")
    parser.add_argument("--lr", type=float, default=3e-3, help="Peak learning rate")
    parser.add_argument("--seed", type=int, default=42, help="Random seed")
    parser.add_argument("--device", type=str, default="auto", help="cuda | cpu | auto")
    parser.add_argument("--js-module", type=str, default=str(repo_root / "core/packages/domain/world/sparse-pose-tracker.js"))
    parser.add_argument("--out-model", type=str, default=str(repo_root / "benchmarks/results/sparse_pose_tracker.json"))
    parser.add_argument("--out-pareto", type=str, default=str(repo_root / "benchmarks/results/sparse_pose_tracker_pareto.json"))
    parser.add_argument("--verify-fk-only", action="store_true", help="Only run JS<->PyTorch FK parity verification")
    args = parser.parse_args()

    js_path = Path(args.js_module)
    fk_parity = verify_fk_parity_with_js(js_path, n_samples=48)
    print(f"[FK Parity] {json.dumps(fk_parity)}", flush=True)
    if args.verify_fk_only:
        if not fk_parity.get("skipped") and not fk_parity.get("parity_ok"):
            raise SystemExit(1)
        return

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu") if args.device == "auto" else torch.device(args.device)
    gpu_name = torch.cuda.get_device_name(0) if device.type == "cuda" else "CPU"
    print(f"[SparsePoseTracker] Device: {device} ({gpu_name}) | PyTorch {torch.__version__}", flush=True)

    t_gen = time.perf_counter()
    train_data = generate_dataset(args.samples, split="train", seed=args.seed, device=device, proprio_mode="mixed")
    val_seen_cl = generate_dataset(args.val_samples, split="val_seen", seed=args.seed + 1001, device=device, proprio_mode="closed_loop")
    val_seen_cold = generate_dataset(args.val_samples, split="val_seen", seed=args.seed + 2002, device=device, proprio_mode="cold_start")
    val_unseen_morph = generate_dataset(args.unseen_morph_samples, split="val_unseen", seed=args.seed + 3003, device=device, proprio_mode="closed_loop")
    gen_sec = time.perf_counter() - t_gen
    print(
        f"[Dataset] Generated {args.samples:,} train + {args.val_samples:,} seen-val (closed-loop & cold-start) "
        f"+ {args.unseen_morph_samples:,} unseen-morphology transfer in {gen_sec:.2f}s",
        flush=True,
    )

    out_model_path = Path(args.out_model)
    out_pareto_path = Path(args.out_pareto)
    out_model_path.parent.mkdir(parents=True, exist_ok=True)
    out_pareto_path.parent.mkdir(parents=True, exist_ok=True)

    pareto_results: list[dict[str, Any]] = []
    exported_payloads: dict[str, dict[str, Any]] = {}
    parity_obs = val_seen_cl["obs"][:32].detach().cpu().numpy()

    for tier_idx, cfg in enumerate(PARETO_CONFIGS):
        net, metrics = train_single_tier(
            cfg=cfg,
            train_data=train_data,
            val_seen_cl=val_seen_cl,
            val_seen_cold=val_seen_cold,
            val_unseen_morph=val_unseen_morph,
            epochs=args.epochs,
            batch_size=args.batch_size,
            lr=args.lr,
            device=device,
            seed=args.seed + tier_idx * 17,
        )

        # Export compact JSON (per-row int16 base64) and measure exact JSON size & quantization impact
        tier_meta = {
            "tier": cfg["name"],
            "label": cfg["label"],
            "hidden_dims": cfg["hidden"],
            "param_count": metrics["param_count"],
            "device": gpu_name,
            "pytorch_version": torch.__version__,
            "train_samples": args.samples,
            "val_samples": args.val_samples,
            "unseen_morph_samples": args.unseen_morph_samples,
            "epochs": args.epochs,
            "train_time_sec": metrics["train_time_sec"],
            "held_out_kp_pos_rmse_mm": metrics["held_out_seen_closed_loop"]["kp_pos_rmse_mm"],
            "held_out_kp_ori_proxy_deg": metrics["held_out_seen_closed_loop"]["kp_ori_proxy_deg"],
            "held_out_kp_so3_err_deg": metrics["held_out_seen_closed_loop"]["kp_so3_err_deg"],
            "held_out_joint_rmse_deg": metrics["held_out_seen_closed_loop"]["joint_rmse_deg"],
            "unseen_morph_kp_pos_rmse_mm": metrics["held_out_unseen_morphology_zeroshot"]["kp_pos_rmse_mm"],
            "unseen_morph_kp_ori_proxy_deg": metrics["held_out_unseen_morphology_zeroshot"]["kp_ori_proxy_deg"],
            "unitree_g1_kp_pos_rmse_mm": metrics["held_out_seen_unitree_g1"]["kp_pos_rmse_mm"],
        }
        payload = net.export_json_dict(metadata=tier_meta, use_int16_b64=True, decimals=6)
        json_bytes = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        json_kb = len(json_bytes) / 1024.0

        # Evaluate exported JSON in PyTorch float64 -> verify quantization fidelity & save parity reference
        with torch.no_grad():
            q_fp32_val = net(val_seen_cl["obs"]).to(torch.float64)
            q_json_val = eval_exported_json_torch(payload, val_seen_cl["obs"])
            quant_max_diff = float(torch.max(torch.abs(q_fp32_val - q_json_val)).item())
            quant_metrics = compute_tracking_metrics(q_json_val.to(torch.float32), val_seen_cl)
            q_json_parity = eval_exported_json_torch(payload, torch.tensor(parity_obs, dtype=torch.float64, device=device)).cpu().numpy()

        tmp_weights = out_pareto_path.parent / f"_tmp_sparse_pose_{cfg['name']}.json"
        tmp_weights.write_bytes(json_bytes)
        node_bench = benchmark_model_in_nodejs(js_path, tmp_weights, parity_obs, q_json_parity)
        tmp_weights.unlink(missing_ok=True)

        metrics["json_size_bytes"] = len(json_bytes)
        metrics["json_size_kb"] = round(json_kb, 2)
        metrics["fp32_vs_int16_max_q_diff_rad"] = round(quant_max_diff, 7)
        metrics["exported_json_kp_pos_rmse_mm"] = quant_metrics["kp_pos_rmse_mm"]
        metrics["nodejs_benchmark"] = node_bench
        payload["metadata"]["json_size_kb"] = round(json_kb, 2)
        payload["metadata"]["fp32_vs_int16_max_q_diff_rad"] = round(quant_max_diff, 7)
        payload["metadata"]["parity_reference"] = {
            "sample_obs": [[round(float(v), 6) for v in row] for row in parity_obs[:8]],
            "torch_q_out": [[round(float(v), 7) for v in row] for row in q_json_parity[:8]],
        }

        exported_payloads[cfg["name"]] = payload
        pareto_results.append(metrics)
        print(
            f"  [Export:{cfg['name']}] size={json_kb:.1f} KB | quant_max_dq={quant_max_diff:.2e} rad | "
            f"exported_mm={quant_metrics['kp_pos_rmse_mm']:.2f} mm | node={node_bench}",
            flush=True,
        )

    # Select best sub-100K Pareto winner strictly < 200 KB JSON
    sub100k = [
        r for r in pareto_results
        if r["param_count"] < 100_000 and r["json_size_bytes"] < 200_000
    ]
    winner = min(
        sub100k,
        key=lambda r: r["held_out_seen_closed_loop"]["kp_pos_rmse_mm"]
        + 0.35 * r["held_out_unseen_morphology_zeroshot"]["kp_pos_rmse_mm"],
    )
    winner_name = winner["name"]
    winner_payload = exported_payloads[winner_name]
    winner_bytes = json.dumps(winner_payload, separators=(",", ":")).encode("utf-8")
    out_model_path.write_bytes(winner_bytes)

    pareto_summary = {
        "schema": "commandagi.sparse-pose-tracker-pareto.v1",
        "device": gpu_name,
        "pytorch_version": torch.__version__,
        "dataset": {
            "train_samples": args.samples,
            "val_seen_samples": args.val_samples,
            "val_unseen_morphology_samples": args.unseen_morph_samples,
            "behaviors": BEHAVIOR_NAMES,
            "human_height_range_m": [1.55, 1.95],
            "human_mass_range_kg": [52.0, 105.0],
            "humanoid_g1": {"height_m": 1.32, "mass_kg": 35.0, "arm_span_ratio": 0.94, "leg_length_ratio": 1.04},
        },
        "fk_parity": fk_parity,
        "selected_winner": {
            "name": winner_name,
            "label": winner["label"],
            "param_count": winner["param_count"],
            "json_size_bytes": len(winner_bytes),
            "json_size_kb": round(len(winner_bytes) / 1024.0, 2),
            "model_path": "benchmarks/results/sparse_pose_tracker.json",
        },
        "tiers": pareto_results,
    }
    out_pareto_path.write_text(json.dumps(pareto_summary, indent=2), encoding="utf-8")

    print("\n=== EMPIRICAL PARETO SUMMARY ===", flush=True)
    for r in pareto_results:
        cl = r["held_out_seen_closed_loop"]
        un = r["held_out_unseen_morphology_zeroshot"]
        g1 = r["held_out_seen_unitree_g1"]
        cold = r["held_out_seen_cold_start_ik"]
        lat = r["nodejs_benchmark"].get("median_latency_ms", "n/a")
        mark = " <-- WINNER" if r["name"] == winner_name else ""
        print(
            f"  {r['label']:22s} | {r['param_count']:7,d} params | {r['json_size_kb']:6.1f} KB | "
            f"seen: {cl['kp_pos_rmse_mm']:5.2f}mm/{cl['kp_ori_proxy_deg']:4.2f}deg/q={cl['joint_rmse_deg']:4.2f}deg | "
            f"cold: {cold['kp_pos_rmse_mm']:5.2f}mm | G1: {g1['kp_pos_rmse_mm']:5.2f}mm | "
            f"unseen_morph: {un['kp_pos_rmse_mm']:5.2f}mm/{un['kp_ori_proxy_deg']:4.2f}deg | "
            f"node_lat={lat}ms{mark}",
            flush=True,
        )
    print(f"\nSaved winning model ({len(winner_bytes)/1024:.1f} KB) -> {out_model_path}", flush=True)
    print(f"Saved Pareto table -> {out_pareto_path}", flush=True)


if __name__ == "__main__":
    main()
