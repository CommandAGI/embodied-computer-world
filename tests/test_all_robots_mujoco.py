"""Compiles ALL 591 robots from the CommandAGI Assets Library in MuJoCo and steps them.

Zero compromises: every single robot in the catalog MUST compile into a valid MuJoCo workstation
model, initialize cleanly, expose finite joint states, and step without NaN/Inf explosions!
"""
import mujoco
import numpy as np
import pytest

from embodied_computer_world import build_scene_xml, load_catalog


def test_every_single_robot_in_commandagi_library_compiles_and_steps():
    cat = load_catalog()
    failures: list[str] = []

    for spec in cat:
        try:
            xml, layout, meta = build_scene_xml(spec)
            model = mujoco.MjModel.from_xml_string(xml)
            data = mujoco.MjData(model)
            mujoco.mj_resetData(model, data)
            # Apply home targets
            for jname, aname, home in zip(meta.joint_names, meta.actuator_names, meta.joint_homes):
                jid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, jname)
                aid = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_ACTUATOR, aname)
                if jid >= 0:
                    data.qpos[model.jnt_qposadr[jid]] = home
                if aid >= 0:
                    data.ctrl[aid] = home
            mujoco.mj_forward(model, data)
            for _ in range(5):
                mujoco.mj_step(model, data)
            if not np.all(np.isfinite(data.qpos)):
                failures.append(f"{spec.id}: non-finite qpos after 5 steps")
            if not meta.ee_sites:
                failures.append(f"{spec.id}: no ee_sites emitted")
            if mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_CAMERA, meta.head_camera) < 0:
                failures.append(f"{spec.id}: missing head_cam")
        except Exception as exc:
            failures.append(f"{spec.id}: {type(exc).__name__}: {exc}")

    assert not failures, f"{len(failures)}/{len(cat)} robots failed MuJoCo compilation/stepping:\n" + "\n".join(failures[:20])
