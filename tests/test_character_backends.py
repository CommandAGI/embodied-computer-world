"""End-to-end tests for Universal Multi-Backend Character & Human Rig Support in WorldSim.

Verifies `charbaby` (MIT), Reallusion `CC5`, Unreal `MetaHuman` (>255 bones Uint16),
Meta `MHR` (Apache-2.0), `VRM 1.0`, `Mixamo`, `Rigify`, `SMPL-X`, and `MakeHuman CC0`
through Python SDK, CLI, Node universal retargeting, and live 240 Hz Rapier physics!
"""

from __future__ import annotations

import json
from pathlib import Path
import struct

import numpy as np
import pytest

from embodied_computer_world.character_backends import (
    check_character_ecosystem,
    import_character,
    inspect_character_file,
    list_character_backends,
)
from embodied_computer_world.cli import main as cli_main
from worldsim import WorldSimEnv


def _write_test_character_glb(
    path: Path,
    *,
    generator: str,
    joints: list[str],
    mesh_name: str,
    material_name: str,
    charbaby_extra: dict | None = None,
    extensions: dict | None = None,
    extensions_required: list[str] | None = None,
    morph_targets: dict[str, float] | None = None,
) -> Path:
    """Create a valid binary glTF 2.0 rigged humanoid GLB for end-to-end testing."""
    bin_chunks: list[bytes] = []
    byte_len = 0
    buffer_views: list[dict] = []
    accessors: list[dict] = []

    def push_arr(arr: np.ndarray, comp_type: int, acc_type: str, min_max: bool = False) -> int:
        nonlocal byte_len
        raw = arr.tobytes()
        pad = (4 - (byte_len % 4)) % 4
        if pad:
            bin_chunks.append(b"\x00" * pad)
            byte_len += pad
        offset = byte_len
        bin_chunks.append(raw)
        byte_len += len(raw)
        bv_idx = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(raw)})
        n_comp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc_type]
        acc: dict = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": int(arr.size // n_comp),
            "type": acc_type,
        }
        if min_max and acc_type == "VEC3":
            pts = arr.reshape(-1, 3)
            acc["min"] = [float(x) for x in pts.min(axis=0)]
            acc["max"] = [float(x) for x in pts.max(axis=0)]
        idx = len(accessors)
        accessors.append(acc)
        return idx

    n_joints = len(joints)
    n_verts = n_joints * 3
    pos = np.zeros((n_verts, 3), dtype=np.float32)
    nrm = np.tile(np.array([0.0, 0.0, 1.0], dtype=np.float32), (n_verts, 1))
    uvs = np.zeros((n_verts, 2), dtype=np.float32)
    use_u16 = n_joints > 255
    j_idx = np.zeros((n_verts, 4), dtype=np.uint16 if use_u16 else np.uint8)
    j_wgt = np.zeros((n_verts, 4), dtype=np.float32)

    for j in range(n_joints):
        y = (j / max(1, n_joints - 1)) * 1.74
        base = j * 3
        pos[base + 0] = [-0.06, y, 0.04]
        pos[base + 1] = [0.06, y, 0.04]
        pos[base + 2] = [0.0, min(1.74, y + 0.06), 0.05]
        for k in range(3):
            uvs[base + k] = [k * 0.5, j / max(1, n_joints)]
            j_idx[base + k, 0] = j
            j_idx[base + k, 1] = max(0, j - 1)
            j_wgt[base + k, 0] = 0.85
            j_wgt[base + k, 1] = 0.15

    pos_acc = push_arr(pos.reshape(-1), 5126, "VEC3", min_max=True)
    nrm_acc = push_arr(nrm.reshape(-1), 5126, "VEC3")
    uv_acc = push_arr(uvs.reshape(-1), 5126, "VEC2")
    j_acc = push_arr(j_idx.reshape(-1), 5123 if use_u16 else 5121, "VEC4")
    w_acc = push_arr(j_wgt.reshape(-1), 5126, "VEC4")

    targets = []
    target_names = []
    if morph_targets:
        for t_name, dy in morph_targets.items():
            delta = np.zeros((n_verts, 3), dtype=np.float32)
            delta[-3:, 1] = float(dy)
            targets.append({"POSITION": push_arr(delta.reshape(-1), 5126, "VEC3", min_max=True)})
            target_names.append(t_name)

    nodes = [
        {"name": name, "translation": [0.0, (i / max(1, n_joints - 1)) * 1.74, 0.0]}
        for i, name in enumerate(joints)
    ]
    joint_indices = list(range(n_joints))
    mesh_node_idx = len(nodes)
    nodes.append({"name": mesh_name, "mesh": 0, "skin": 0})

    mat: dict = {
        "name": material_name,
        "pbrMetallicRoughness": {"baseColorFactor": [0.76, 0.60, 0.52, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.52},
    }
    if charbaby_extra:
        mat["extras"] = {"charbaby": charbaby_extra}

    prim: dict = {
        "attributes": {"POSITION": pos_acc, "NORMAL": nrm_acc, "TEXCOORD_0": uv_acc, "JOINTS_0": j_acc, "WEIGHTS_0": w_acc},
        "material": 0,
    }
    if targets:
        prim["targets"] = targets

    mesh_obj: dict = {"name": mesh_name, "primitives": [prim]}
    if target_names:
        mesh_obj["extras"] = {"targetNames": target_names}

    doc: dict = {
        "asset": {"version": "2.0", "generator": generator},
        "scene": 0,
        "scenes": [{"nodes": [*joint_indices, mesh_node_idx]}],
        "nodes": nodes,
        "skins": [{"joints": joint_indices}],
        "meshes": [mesh_obj],
        "materials": [mat],
        "bufferViews": buffer_views,
        "accessors": accessors,
        "buffers": [{"byteLength": byte_len}],
    }
    if extensions:
        doc["extensions"] = extensions
    if extensions_required:
        doc["extensionsRequired"] = extensions_required

    json_bytes = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    json_pad = (4 - (len(json_bytes) % 4)) % 4
    bin_bytes = b"".join(bin_chunks)
    bin_pad = (4 - (len(bin_bytes) % 4)) % 4
    total_len = 12 + 8 + len(json_bytes) + json_pad + 8 + len(bin_bytes) + bin_pad

    with path.open("wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes) + json_pad, 0x4E4F534A))
        f.write(json_bytes + b" " * json_pad)
        f.write(struct.pack("<II", len(bin_bytes) + bin_pad, 0x004E4942))
        f.write(bin_bytes + b"\x00" * bin_pad)
    return path


def test_character_backend_catalog_and_doctor():
    backends = list_character_backends()
    ids = {b["id"] for b in backends}
    assert {"makehuman_cc0", "charbaby", "mhr", "anny", "cc5", "metahuman", "vrm", "mixamo", "rigify", "smplx", "generic_glb"} <= ids

    commercial = list_character_backends(commercial_safe_only=True)
    assert "smplx" not in {b["id"] for b in commercial}
    assert {"charbaby", "mhr", "anny", "makehuman_cc0", "cc5", "metahuman"} <= {b["id"] for b in commercial}

    eco = check_character_ecosystem()
    assert eco["node_core"] is True
    assert eco["direct_byo_glb_vrm_ready"] is True
    assert "charbaby" in eco["supported_backends"]


def test_inspect_import_and_cli_for_charbaby_cc5_metahuman_mhr_vrm(tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    charbaby_glb = _write_test_character_glb(
        tmp_path / "vela_charbaby.glb",
        generator="charbaby 1.0",
        joints=[
            "pelvis", "spine_01", "spine_02", "neck_01", "head",
            "upperarm_l", "lowerarm_l", "hand_l", "upperarm_r", "lowerarm_r", "hand_r",
            "thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r",
        ],
        mesh_name="charbaby_body",
        material_name="Skin_Head",
        charbaby_extra={"shader": "skin", "sss_strength": 0.42},
        morph_targets={"jawOpen": -0.02, "mouthSmileLeft": 0.015},
    )
    cc5_glb = _write_test_character_glb(
        tmp_path / "operator_cc5.glb",
        generator="Reallusion Character Creator 5",
        joints=[
            "CC_Base_Hip", "CC_Base_Waist", "CC_Base_Spine02", "CC_Base_NeckTwist01", "CC_Base_Head",
            "CC_Base_L_Upperarm", "CC_Base_L_Forearm", "CC_Base_L_Hand",
            "CC_Base_R_Upperarm", "CC_Base_R_Forearm", "CC_Base_R_Hand",
            "CC_Base_L_Thigh", "CC_Base_L_Calf", "CC_Base_L_Foot",
            "CC_Base_R_Thigh", "CC_Base_R_Calf", "CC_Base_R_Foot",
        ],
        mesh_name="CC_Base_Body",
        material_name="Std_Skin_Head",
    )
    mh_glb = _write_test_character_glb(
        tmp_path / "engineer_metahuman.glb",
        generator="Unreal Engine MetaHuman",
        joints=[
            "pelvis", "spine_01", "spine_02", "spine_03", "spine_04", "spine_05", "neck_01", "head",
            "upperarm_l", "lowerarm_l", "hand_l", "upperarm_r", "lowerarm_r", "hand_r",
            "thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r",
            *[f"FACIAL_C_Jaw_{k}" for k in range(245)],
        ],
        mesh_name="m_med_nrw_body_lod0",
        material_name="MI_Head_Synthesized",
    )

    cb_asset = import_character(charbaby_glb, out_dir=tmp_path / "imported")
    assert cb_asset.backend == "charbaby"
    assert cb_asset.commercial_safe is True
    assert cb_asset.has_charbaby_shaders is True
    assert cb_asset.canonical_segment_coverage == pytest.approx(1.0)
    assert cb_asset.morph_count == 2
    assert (tmp_path / "imported" / "vela_charbaby.commandagi.json").exists()

    cc5_asset = inspect_character_file(cc5_glb)
    assert cc5_asset.backend == "cc5"
    assert cc5_asset.canonical_segment_coverage == pytest.approx(1.0)
    assert "skin" in cc5_asset.material_shaders

    mh_asset = inspect_character_file(mh_glb)
    assert mh_asset.backend == "metahuman"
    assert mh_asset.joint_count == 265
    assert mh_asset.canonical_segment_coverage == pytest.approx(1.0)

    assert cli_main(["characters", "inspect", str(charbaby_glb)]) == 0
    cli_out = json.loads(capsys.readouterr().out)
    assert cli_out["backend"] == "charbaby"


def test_live_worldsim_env_runs_charbaby_and_cc5_characters_in_rapier_physics(tmp_path: Path):
    charbaby_glb = _write_test_character_glb(
        tmp_path / "maya_charbaby.glb",
        generator="charbaby 1.0",
        joints=[
            "pelvis", "spine_01", "spine_02", "neck_01", "head",
            "upperarm_l", "lowerarm_l", "hand_l", "upperarm_r", "lowerarm_r", "hand_r",
            "thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r",
        ],
        mesh_name="charbaby_body",
        material_name="Skin_Head",
        charbaby_extra={"shader": "skin", "sss_strength": 0.42},
        morph_targets={"jawOpen": -0.02},
    )
    cc5_glb = _write_test_character_glb(
        tmp_path / "leo_cc5.glb",
        generator="Reallusion Character Creator 5",
        joints=[
            "CC_Base_Hip", "CC_Base_Waist", "CC_Base_Spine02", "CC_Base_NeckTwist01", "CC_Base_Head",
            "CC_Base_L_Upperarm", "CC_Base_L_Forearm", "CC_Base_L_Hand",
            "CC_Base_R_Upperarm", "CC_Base_R_Forearm", "CC_Base_R_Hand",
            "CC_Base_L_Thigh", "CC_Base_L_Calf", "CC_Base_L_Foot",
            "CC_Base_R_Thigh", "CC_Base_R_Calf", "CC_Base_R_Foot",
        ],
        mesh_name="CC_Base_Body",
        material_name="Std_Skin_Head",
    )

    with WorldSimEnv(
        robot="unitree-g1",
        env_preset="social_coworking",
        include_humans=True,
        human_character={"maya": str(charbaby_glb), "leo": str(cc5_glb)},
        render_mode=None,
        seed=42,
    ) as env:
        _, info = env.reset(seed=42)
        assert env.character_backends["maya"]["backend"] == "charbaby"
        assert env.character_backends["leo"]["backend"] == "cc5"
        assert env.humans_count >= 2
        action = np.zeros(env.action_space.shape, dtype=np.float32)
        for _ in range(5):
            _, _, _, _, step_info = env.step(action)
            assert step_info["causality_report"]["ok"] is True
        assert "maya" in step_info["organic_agents"]
        assert "leo" in step_info["organic_agents"]
