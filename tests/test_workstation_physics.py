"""Verifies real physical keyboard/mouse transduction and live 3D monitor texture rendering."""
import mujoco
import numpy as np

from embodied_computer_world import (
    BuiltInDesktopBackend,
    PhysicalPeripheralBridge,
    WorkstationRenderer,
    build_scene_xml,
)


def test_physical_key_and_mouse_joints_drive_os_events():
    xml, layout, _ = build_scene_xml("franka-emika-panda")
    model = mujoco.MjModel.from_xml_string(xml)
    data = mujoco.MjData(model)
    mujoco.mj_forward(model, data)

    bridge = PhysicalPeripheralBridge(model, layout)
    bridge.reset(data)
    os_backend = BuiltInDesktopBackend()
    os_backend.reset(scenario={
        "app": "desktop",
        "cursor_x": 100,
        "cursor_y": 90,
        "buttons": [{"id": "go", "label": "GO", "rect": (130, 75, 220, 110)}],
    })

    # Physically depress 'a' keycap joint past 1.8 mm threshold, then release below 1.2 mm
    jid_a = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, "key_a")
    adr_a = int(model.jnt_qposadr[jid_a])
    data.qpos[adr_a] = 0.0025  # 2.5 mm depressed
    evts = bridge.poll(data)
    assert any(e.kind == "key_down" and e.key == "a" for e in evts)
    for e in evts:
        os_backend.apply_event(e)

    # Stay at 1.5 mm (hysteresis band) -> must NOT double-fire or release yet
    data.qpos[adr_a] = 0.0015
    assert bridge.poll(data) == []

    # Release to 0.5 mm -> key_up fires
    data.qpos[adr_a] = 0.0005
    evts = bridge.poll(data)
    assert any(e.kind == "key_up" and e.key == "a" for e in evts)
    for e in evts:
        os_backend.apply_event(e)

    assert os_backend.state()["typed_text"] == "a"

    # Physically slide the 3D mouse +4 mm on X (+X -> +dx right) to land on GO button, then depress LMB
    jid_mx = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, "mouse_x")
    jid_bl = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_JOINT, "mouse_btn_left")
    data.qpos[int(model.jnt_qposadr[jid_mx])] = 0.004  # ~66 px right -> x ~ 166 inside (130..220)
    for e in bridge.poll(data):
        os_backend.apply_event(e)

    data.qpos[int(model.jnt_qposadr[jid_bl])] = 0.0022  # depress LMB 2.2 mm
    for e in bridge.poll(data):
        os_backend.apply_event(e)

    assert os_backend.state()["buttons"]["go"]["clicked"] is True


def test_live_monitor_texture_updates_are_visible_in_robot_head_camera():
    xml, _, meta = build_scene_xml("unitree-g1", screen_width=160, screen_height=90)
    model = mujoco.MjModel.from_xml_string(xml)
    data = mujoco.MjData(model)
    mujoco.mj_forward(model, data)

    renderer = WorkstationRenderer(model, width=160, height=120)
    try:
        red_screen = np.zeros((90, 160, 3), dtype=np.uint8)
        red_screen[..., 0] = 240
        renderer.upload_screen(red_screen)
        frame_red = renderer.render(data, camera=meta.head_camera)

        blue_screen = np.zeros((90, 160, 3), dtype=np.uint8)
        blue_screen[..., 2] = 240
        renderer.upload_screen(blue_screen)
        frame_blue = renderer.render(data, camera=meta.head_camera)

        # The robot's egocentric camera must literally see the monitor color change!
        diff = np.abs(frame_red.astype(np.int16) - frame_blue.astype(np.int16)).mean()
        assert diff > 5.0, f"Monitor framebuffer change was not visible in robot head_cam (diff={diff:.2f})"
    finally:
        renderer.close()
