"""Physical 3D computer workstation MJCF builder.

Constructs a realistic desk with:
  1. A **61-key ANSI physical mechanical keyboard** where EVERY keycap is a real rigid
     body on a spring-loaded vertical ``slide`` joint (4 mm travel, realistic return spring).
  2. A **physical optical mouse** on a mousepad with X/Y ``slide`` joints plus physical
     spring-loaded left and right mouse button bodies on vertical ``slide`` joints.
  3. A **24-inch 16:9 monitor** whose screen geom is bound to a live RGB texture
     (``screen_tex``) updated directly from the running OS framebuffer each step.
  4. Realistic ambient lighting, specular screen glare, and workstation geometry.

Coordinate convention (right-handed, meters, +Z up):
  - Floor at ``z = 0.0``
  - Desk surface top at ``z = 0.75`` (desk spans ``x ∈ [-0.65, +0.65]``, ``y ∈ [-0.15, +0.65]``)
  - Robot stands / mounts on the ``-Y`` side facing ``+Y`` toward the keyboard, mouse, and monitor!
  - Keyboard center at ``(x=-0.06, y=0.06, z=0.75)``
  - Mousepad center at ``(x=+0.24, y=0.06, z=0.75)``
  - Monitor screen center at ``(x=0.0, y=0.38, z=1.02)``, facing ``-Y`` toward the robot.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

DESK_TOP_Z = 0.75
DESK_WIDTH = 1.30
DESK_DEPTH = 0.80
DESK_CENTER_Y = 0.25

KEYBOARD_CENTER = (-0.06, 0.06, DESK_TOP_Z)
MOUSEPAD_CENTER = (0.25, 0.06, DESK_TOP_Z)
MONITOR_SCREEN_CENTER = (0.0, 0.36, 1.03)
MONITOR_WIDTH = 0.52
MONITOR_HEIGHT = 0.2925  # 16:9

KEY_PITCH = 0.01905  # standard 19.05 mm MX key pitch
KEY_GAP = 0.0022
KEY_HEIGHT = 0.010
KEY_BASE_H = 0.012
KEY_TRAVEL = 0.0040  # 4 mm total mechanical travel

# Full 61-key ANSI 60% keyboard layout: list of rows from top (row 0) to bottom (row 4).
# Each tuple is (key_id, label, width_units, evdev_key_name).
KEYBOARD_ROWS: list[list[tuple[str, str, float, str]]] = [
    [
        ("esc", "ESC", 1.0, "Escape"),
        ("1", "1", 1.0, "1"),
        ("2", "2", 1.0, "2"),
        ("3", "3", 1.0, "3"),
        ("4", "4", 1.0, "4"),
        ("5", "5", 1.0, "5"),
        ("6", "6", 1.0, "6"),
        ("7", "7", 1.0, "7"),
        ("8", "8", 1.0, "8"),
        ("9", "9", 1.0, "9"),
        ("0", "0", 1.0, "0"),
        ("minus", "-", 1.0, "-"),
        ("equal", "=", 1.0, "="),
        ("backspace", "BKSP", 2.0, "Backspace"),
    ],
    [
        ("tab", "TAB", 1.5, "Tab"),
        ("q", "Q", 1.0, "q"),
        ("w", "W", 1.0, "w"),
        ("e", "E", 1.0, "e"),
        ("r", "R", 1.0, "r"),
        ("t", "T", 1.0, "t"),
        ("y", "Y", 1.0, "y"),
        ("u", "U", 1.0, "u"),
        ("i", "I", 1.0, "i"),
        ("o", "O", 1.0, "o"),
        ("p", "P", 1.0, "p"),
        ("lbracket", "[", 1.0, "["),
        ("rbracket", "]", 1.0, "]"),
        ("backslash", "\\", 1.5, "\\"),
    ],
    [
        ("caps", "CAPS", 1.75, "CapsLock"),
        ("a", "A", 1.0, "a"),
        ("s", "S", 1.0, "s"),
        ("d", "D", 1.0, "d"),
        ("f", "F", 1.0, "f"),
        ("g", "G", 1.0, "g"),
        ("h", "H", 1.0, "h"),
        ("j", "J", 1.0, "j"),
        ("k", "K", 1.0, "k"),
        ("l", "L", 1.0, "l"),
        ("semicolon", ";", 1.0, ";"),
        ("quote", "'", 1.0, "'"),
        ("enter", "ENTER", 2.25, "Return"),
    ],
    [
        ("lshift", "SHIFT", 2.25, "Shift_L"),
        ("z", "Z", 1.0, "z"),
        ("x", "X", 1.0, "x"),
        ("c", "C", 1.0, "c"),
        ("v", "V", 1.0, "v"),
        ("b", "B", 1.0, "b"),
        ("n", "N", 1.0, "n"),
        ("m", "M", 1.0, "m"),
        ("comma", ",", 1.0, ","),
        ("period", ".", 1.0, "."),
        ("slash", "/", 1.0, "/"),
        ("rshift", "RSHFT", 2.75, "Shift_R"),
    ],
    [
        ("lctrl", "CTRL", 1.25, "Control_L"),
        ("super", "SYS", 1.25, "Super_L"),
        ("lalt", "ALT", 1.25, "Alt_L"),
        ("space", "SPACE", 6.25, "space"),
        ("ralt", "ALT", 1.25, "Alt_R"),
        ("left", "LT", 1.25, "Left"),
        ("down", "DN", 1.25, "Down"),
        ("right", "RT", 1.25, "Right"),
    ],
]


@dataclass(frozen=True)
class KeyLayoutEntry:
    key_id: str
    joint_name: str
    os_key: str
    label: str
    world_pos: tuple[float, float, float]  # top surface center of keycap
    size_xyz: tuple[float, float, float]


@dataclass(frozen=True)
class WorkstationLayout:
    keys: dict[str, KeyLayoutEntry]
    os_key_to_id: dict[str, str]
    mouse_home: tuple[float, float, float]
    mouse_left_btn_pos: tuple[float, float, float]
    mouse_right_btn_pos: tuple[float, float, float]
    monitor_center: tuple[float, float, float]
    desk_top_z: float


def compute_workstation_layout(
    *,
    keyboard_offset: tuple[float, float] = (0.0, 0.0),
    mouse_offset: tuple[float, float] = (0.0, 0.0),
    monitor_offset: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> WorkstationLayout:
    """Compute exact 3D world coordinates of every physical keycap, mouse button, and monitor."""
    kb_x = KEYBOARD_CENTER[0] + keyboard_offset[0]
    kb_y = KEYBOARD_CENTER[1] + keyboard_offset[1]
    kb_z = DESK_TOP_Z

    total_cols = 15.0  # standard 60% width in key units
    total_rows = len(KEYBOARD_ROWS)
    kb_w = total_cols * KEY_PITCH
    kb_d = total_rows * KEY_PITCH

    keys: dict[str, KeyLayoutEntry] = {}
    os_key_to_id: dict[str, str] = {}

    for r_idx, row in enumerate(KEYBOARD_ROWS):
        # Row 0 (number row) is at the back (+Y), Row 4 (spacebar) is closest to the robot (-Y).
        y_local = (total_rows / 2.0 - r_idx - 0.5) * KEY_PITCH
        x_cursor = -kb_w / 2.0
        for key_id, label, width_u, os_key in row:
            w_m = width_u * KEY_PITCH - KEY_GAP
            d_m = KEY_PITCH - KEY_GAP
            cx = kb_x + x_cursor + (width_u * KEY_PITCH) / 2.0
            cy = kb_y + y_local
            cz_top = kb_z + KEY_BASE_H + KEY_HEIGHT
            jname = f"key_{key_id}"
            entry = KeyLayoutEntry(
                key_id=key_id,
                joint_name=jname,
                os_key=os_key,
                label=label,
                world_pos=(round(cx, 5), round(cy, 5), round(cz_top, 5)),
                size_xyz=(round(w_m, 5), round(d_m, 5), KEY_HEIGHT),
            )
            keys[key_id] = entry
            os_key_to_id[os_key] = key_id
            os_key_to_id[os_key.lower()] = key_id
            os_key_to_id[key_id] = key_id
            x_cursor += width_u * KEY_PITCH

    # Extra character aliases
    os_key_to_id[" "] = "space"
    os_key_to_id["\n"] = "enter"
    os_key_to_id["\t"] = "tab"
    os_key_to_id["\b"] = "backspace"

    mx = MOUSEPAD_CENTER[0] + mouse_offset[0]
    my = MOUSEPAD_CENTER[1] + mouse_offset[1]
    mz = DESK_TOP_Z + 0.003  # mousepad thickness

    mon = (
        MONITOR_SCREEN_CENTER[0] + monitor_offset[0],
        MONITOR_SCREEN_CENTER[1] + monitor_offset[1],
        MONITOR_SCREEN_CENTER[2] + monitor_offset[2],
    )

    return WorkstationLayout(
        keys=keys,
        os_key_to_id=os_key_to_id,
        mouse_home=(mx, my, mz + 0.032),
        mouse_left_btn_pos=(mx - 0.015, my + 0.025, mz + 0.035),
        mouse_right_btn_pos=(mx + 0.015, my + 0.025, mz + 0.035),
        monitor_center=mon,
        desk_top_z=DESK_TOP_Z,
    )


def build_workstation_assets_xml(
    *,
    screen_width: int = 320,
    screen_height: int = 180,
    screen_shininess: float = 0.45,
    screen_specular: float = 0.55,
    desk_rgba: tuple[float, float, float, float] = (0.36, 0.27, 0.19, 1.0),
) -> str:
    """Return ``<asset>`` children for the workstation (including the live monitor RGB texture)."""
    dr, dg, db, da = desk_rgba
    return f"""
    <texture name="floor_tex" type="2d" builtin="checker" rgb1="0.22 0.24 0.27" rgb2="0.18 0.20 0.23" width="256" height="256"/>
    <material name="floor_mat" texture="floor_tex" texrepeat="12 12" reflectance="0.08"/>
    <material name="desk_mat" rgba="{dr:.3f} {dg:.3f} {db:.3f} {da:.3f}" specular="0.15" shininess="0.2"/>
    <material name="desk_leg_mat" rgba="0.15 0.16 0.18 1.0" specular="0.3" shininess="0.4"/>
    <material name="kb_chassis_mat" rgba="0.12 0.13 0.15 1.0" specular="0.2" shininess="0.3"/>
    <material name="keycap_alpha_mat" rgba="0.86 0.87 0.89 1.0" specular="0.12" shininess="0.15"/>
    <material name="keycap_mod_mat" rgba="0.24 0.27 0.32 1.0" specular="0.12" shininess="0.15"/>
    <material name="keycap_accent_mat" rgba="0.85 0.34 0.18 1.0" specular="0.15" shininess="0.2"/>
    <material name="mousepad_mat" rgba="0.09 0.10 0.12 1.0" specular="0.05" shininess="0.05"/>
    <material name="mouse_body_mat" rgba="0.18 0.19 0.22 1.0" specular="0.35" shininess="0.4"/>
    <material name="mouse_btn_mat" rgba="0.26 0.28 0.32 1.0" specular="0.35" shininess="0.4"/>
    <material name="monitor_bezel_mat" rgba="0.08 0.09 0.10 1.0" specular="0.25" shininess="0.3"/>
    <texture name="screen_tex" type="2d" builtin="flat" rgb1="0.07 0.10 0.16" width="{screen_width}" height="{screen_height}"/>
    <material name="screen_mat" texture="screen_tex" emission="0.85" specular="{screen_specular:.3f}" shininess="{screen_shininess:.3f}" reflectance="0.08"/>
    """


def build_workstation_worldbody_xml(
    layout: WorkstationLayout,
    *,
    ambient_light: tuple[float, float, float] = (0.38, 0.38, 0.40),
    key_light_pos: tuple[float, float, float] = (0.35, -0.45, 2.2),
    key_light_diffuse: tuple[float, float, float] = (0.78, 0.77, 0.74),
    glare_light_pos: tuple[float, float, float] = (-0.55, -0.85, 1.55),
    glare_light_intensity: float = 0.25,
    monitor_tilt_deg: float = -6.0,
) -> str:
    """Return ``<worldbody>`` XML for floor, desk, 61-key physical keyboard, physical mouse, and live monitor."""
    kb_x = sum(k.world_pos[0] for k in layout.keys.values()) / len(layout.keys)
    kb_y = sum(k.world_pos[1] for k in layout.keys.values()) / len(layout.keys)
    kb_w = 15.0 * KEY_PITCH + 0.016
    kb_d = len(KEYBOARD_ROWS) * KEY_PITCH + 0.014

    key_bodies: list[str] = []
    for k in layout.keys.values():
        w, d, h = k.size_xyz
        cx, cy, cz_top = k.world_pos
        cz = cz_top - h / 2.0
        if k.key_id in ("esc", "enter"):
            mat = "keycap_accent_mat"
        elif k.key_id in ("backspace", "tab", "caps", "lshift", "rshift", "lctrl", "super", "lalt", "ralt", "left", "down", "right"):
            mat = "keycap_mod_mat"
        else:
            mat = "keycap_alpha_mat"
        # Slide joint along -Z: qpos = 0 is resting up, qpos = +0.004 is fully bottomed out!
        key_bodies.append(
            f'      <body name="body_{k.joint_name}" pos="{cx:.5f} {cy:.5f} {cz:.5f}">\n'
            f'        <inertial pos="0 0 0" mass="0.0015" diaginertia="1e-6 1e-6 1e-6"/>\n'
            f'        <joint name="{k.joint_name}" type="slide" axis="0 0 -1" limited="true" range="0 {KEY_TRAVEL:.4f}" stiffness="55" springref="0" damping="0.35" armature="0.0002"/>\n'
            f'        <geom name="geom_{k.joint_name}" type="box" size="{w/2:.5f} {d/2:.5f} {h/2:.5f}" material="{mat}" contype="1" conaffinity="1" friction="0.7 0.01 0.001"/>\n'
            f'      </body>'
        )

    mx, my, _ = layout.mouse_home
    mp_z = DESK_TOP_Z + 0.0015
    mouse_base_z = DESK_TOP_Z + 0.003

    mon_x, mon_y, mon_z = layout.monitor_center
    stand_h = mon_z - MONITOR_HEIGHT / 2.0 - DESK_TOP_Z
    ar, ag, ab = ambient_light
    klx, kly, klz = key_light_pos
    kdr, kdg, kdb = key_light_diffuse
    gx, gy, gz = glare_light_pos
    gi = max(0.0, float(glare_light_intensity))

    # Monitor screen quad: oriented facing -Y (toward the robot) with slight ergonomic tilt.
    # In MuJoCo, a box face on -Y maps UV cleanly when the body is rotated +90 deg around X
    # so the box's +Z face points toward -Y (with +X right and +Y up on the screen!).
    tilt_rad_deg = 90.0 + monitor_tilt_deg

    return f"""
    <!-- Lighting (ambient + overhead key light + optional specular glare light) -->
    <light name="overhead_light" pos="{klx:.3f} {kly:.3f} {klz:.3f}" dir="0 0.25 -1" diffuse="{kdr:.3f} {kdg:.3f} {kdb:.3f}" ambient="{ar:.3f} {ag:.3f} {ab:.3f}" specular="0.35 0.35 0.35" castshadow="true"/>
    <light name="glare_light" pos="{gx:.3f} {gy:.3f} {gz:.3f}" dir="0.3 0.9 -0.35" diffuse="{gi:.3f} {gi:.3f} {gi:.3f}" specular="{min(1.0, gi*1.8):.3f} {min(1.0, gi*1.8):.3f} {min(1.0, gi*1.8):.3f}" castshadow="false"/>

    <!-- Room floor -->
    <geom name="floor" type="plane" size="4 4 0.1" material="floor_mat" contype="1" conaffinity="1"/>

    <!-- Workstation Desk (top surface at z = {DESK_TOP_Z:.3f} m) -->
    <body name="workstation_desk" pos="0 {DESK_CENTER_Y:.3f} 0">
      <geom name="desk_top" type="box" pos="0 0 {DESK_TOP_Z - 0.02:.4f}" size="{DESK_WIDTH/2:.3f} {DESK_DEPTH/2:.3f} 0.02" material="desk_mat" contype="1" conaffinity="1"/>
      <geom name="desk_leg_fl" type="box" pos="{-DESK_WIDTH/2 + 0.05:.3f} {-DESK_DEPTH/2 + 0.05:.3f} {(DESK_TOP_Z - 0.04)/2:.4f}" size="0.025 0.025 {(DESK_TOP_Z - 0.04)/2:.4f}" material="desk_leg_mat"/>
      <geom name="desk_leg_fr" type="box" pos="{DESK_WIDTH/2 - 0.05:.3f} {-DESK_DEPTH/2 + 0.05:.3f} {(DESK_TOP_Z - 0.04)/2:.4f}" size="0.025 0.025 {(DESK_TOP_Z - 0.04)/2:.4f}" material="desk_leg_mat"/>
      <geom name="desk_leg_bl" type="box" pos="{-DESK_WIDTH/2 + 0.05:.3f} {DESK_DEPTH/2 - 0.05:.3f} {(DESK_TOP_Z - 0.04)/2:.4f}" size="0.025 0.025 {(DESK_TOP_Z - 0.04)/2:.4f}" material="desk_leg_mat"/>
      <geom name="desk_leg_br" type="box" pos="{DESK_WIDTH/2 - 0.05:.3f} {DESK_DEPTH/2 - 0.05:.3f} {(DESK_TOP_Z - 0.04)/2:.4f}" size="0.025 0.025 {(DESK_TOP_Z - 0.04)/2:.4f}" material="desk_leg_mat"/>
    </body>

    <!-- Physical 61-key Mechanical Keyboard (chassis doesn't block keycap travel into switch well) -->
    <body name="keyboard_chassis" pos="{kb_x:.5f} {kb_y:.5f} {DESK_TOP_Z + KEY_BASE_H/2:.5f}">
      <geom name="kb_case" type="box" size="{kb_w/2:.5f} {kb_d/2:.5f} {KEY_BASE_H/2:.5f}" material="kb_chassis_mat" contype="4" conaffinity="2"/>
    </body>
    <body name="keyboard_keys" pos="0 0 0">
{chr(10).join(key_bodies)}
    </body>

    <!-- Mousepad + Physical Optical Mouse with X/Y slide & spring-loaded L/R buttons -->
    <geom name="mousepad" type="box" pos="{mx:.5f} {my:.5f} {mp_z:.5f}" size="0.14 0.11 0.0015" material="mousepad_mat" contype="4" conaffinity="2"/>
    <body name="physical_mouse" pos="{mx:.5f} {my:.5f} {mouse_base_z + 0.015:.5f}">
      <inertial pos="0 0 0" mass="0.085" diaginertia="5e-5 8e-5 8e-5"/>
      <joint name="mouse_x" type="slide" axis="1 0 0" limited="true" range="-0.11 0.11" damping="1.8" frictionloss="0.15"/>
      <joint name="mouse_y" type="slide" axis="0 1 0" limited="true" range="-0.08 0.08" damping="1.8" frictionloss="0.15"/>
      <geom name="mouse_shell" type="box" pos="0 -0.005 0" size="0.030 0.050 0.014" material="mouse_body_mat" contype="4" conaffinity="2" friction="0.9 0.02 0.002"/>
      <geom name="mouse_scroll_wheel" type="cylinder" pos="0 0.024 0.015" size="0.004 0.008" euler="0 90 0" rgba="0.1 0.1 0.12 1" contype="0" conaffinity="0"/>
      <site name="mouse_center_site" pos="0 0 0.016" size="0.004" rgba="0.2 0.8 0.2 0.4"/>
      <body name="mouse_left_button" pos="-0.015 0.025 0.017">
        <inertial pos="0 0 0" mass="0.0015" diaginertia="1e-6 1e-6 1e-6"/>
        <joint name="mouse_btn_left" type="slide" axis="0 0 -1" limited="true" range="0 0.003" stiffness="55" springref="0" damping="0.35" armature="0.0002"/>
        <geom name="geom_mouse_btn_left" type="box" size="0.013 0.020 0.0035" material="mouse_btn_mat" contype="1" conaffinity="1"/>
      </body>
      <body name="mouse_right_button" pos="0.015 0.025 0.017">
        <inertial pos="0 0 0" mass="0.0015" diaginertia="1e-6 1e-6 1e-6"/>
        <joint name="mouse_btn_right" type="slide" axis="0 0 -1" limited="true" range="0 0.003" stiffness="55" springref="0" damping="0.35" armature="0.0002"/>
        <geom name="geom_mouse_btn_right" type="box" size="0.013 0.020 0.0035" material="mouse_btn_mat" contype="1" conaffinity="1"/>
      </body>
    </body>

    <!-- Physical 24-inch 16:9 Live-Framebuffer Monitor -->
    <body name="monitor_assembly" pos="{mon_x:.4f} {mon_y:.4f} {DESK_TOP_Z:.4f}">
      <geom name="monitor_stand_base" type="box" pos="0 0.04 0.008" size="0.11 0.09 0.008" material="monitor_bezel_mat"/>
      <geom name="monitor_stand_neck" type="box" pos="0 0.06 {stand_h/2 + 0.04:.4f}" size="0.022 0.018 {stand_h/2 + 0.04:.4f}" material="monitor_bezel_mat"/>
      <body name="monitor_panel" pos="0 0 {mon_z - DESK_TOP_Z:.4f}" euler="{tilt_rad_deg:.2f} 0 0">
        <!-- Back casing -->
        <geom name="monitor_back" type="box" pos="0 0 -0.012" size="{MONITOR_WIDTH/2 + 0.012:.4f} {MONITOR_HEIGHT/2 + 0.012:.4f} 0.010" material="monitor_bezel_mat"/>
        <!-- Live RGB display surface (plane facing +Z in local frame -> facing -Y toward robot!) -->
        <geom name="monitor_screen" type="box" pos="0 0 0.0" size="{MONITOR_WIDTH/2:.4f} {MONITOR_HEIGHT/2:.4f} 0.001" material="screen_mat" contype="0" conaffinity="0"/>
      </body>
    </body>

    <!-- Diagnostic / recording cameras -->
    <camera name="desk_overview" pos="0.62 -0.68 1.38" xyaxes="0.74 0.67 0.0 -0.32 0.35 0.88" fovy="52"/>
    <camera name="peripherals_cam" pos="0.05 -0.32 1.12" xyaxes="1 0 0 0 0.72 0.69" fovy="48"/>
    """
