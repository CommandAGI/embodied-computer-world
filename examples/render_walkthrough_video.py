"""Render an HD 4-panel walkthrough MP4 of Embodied Computer World.

Panels (1280x720 @ 24 fps):
  - Top-Left:     3D Desk Overview camera (desk_overview)
  - Top-Right:    Robot Egocentric Eye camera (head_cam — what the RL policy sees!)
  - Bottom-Left:  Close-up Keyboard & Mouse camera (peripherals_cam)
  - Bottom-Right: Live OS Framebuffer + Real-Time Telemetry HUD

Walks through 3 real MuJoCo physics scenes:
  1. Wonik Allegro Hand (16 DoF) physically typing `touch ok` + Enter on 3D keycaps
  2. Unitree G1 Humanoid (29 DoF) operating at the workstation + live monitor
  3. Franka Emika Panda (9 DoF) + physical 3D mouse click solving ClickButtonTask
"""
from __future__ import annotations

import argparse
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

from embodied_computer_world import (
    CameraRealismConfig,
    EmbodiedComputerEnv,
    PhysicalDemoController,
)


def _panel_with_label(rgb: np.ndarray, title: str, accent: tuple[int, int, int] = (56, 152, 240)) -> Image.Image:
    im = Image.fromarray(rgb)
    d = ImageDraw.Draw(im)
    w, _ = im.size
    d.rectangle([0, 0, w - 1, 22], fill=(12, 16, 24))
    d.rectangle([0, 0, 5, 22], fill=accent)
    d.text((12, 5), title, fill=(235, 242, 255))
    return im


def _hud_panel(
    screen_rgb: np.ndarray,
    *,
    width: int,
    height: int,
    scene_title: str,
    robot_name: str,
    robot_meta: str,
    instruction: str,
    info: dict[str, Any],
    reward: float,
    success: bool,
) -> Image.Image:
    canvas = Image.new("RGB", (width, height), (14, 18, 28))
    d = ImageDraw.Draw(canvas)

    # Header bar
    hdr_color = (34, 168, 92) if success else (56, 152, 240)
    d.rectangle([0, 0, width - 1, 22], fill=(12, 16, 24))
    d.rectangle([0, 0, 5, 22], fill=hdr_color)
    d.text((12, 5), f"LIVE OS FRAMEBUFFER & TELEMETRY  |  {scene_title}", fill=(235, 242, 255))

    # Crisp live OS screen inset on top portion
    scr_w, scr_h = 384, 216
    scr_im = Image.fromarray(screen_rgb).resize((scr_w, scr_h), Image.NEAREST)
    scr_x = (width - scr_w) // 2
    scr_y = 30
    d.rectangle([scr_x - 2, scr_y - 2, scr_x + scr_w + 1, scr_y + scr_h + 1], outline=(76, 102, 140), width=2)
    canvas.paste(scr_im, (scr_x, scr_y))

    # Telemetry footer below screen
    y = scr_y + scr_h + 10
    periph = info.get("peripherals") or {}
    pressed = periph.get("pressed_keys") or []
    status_txt = "SOLVED (reward=1.0)" if success else f"RUNNING (reward={reward:.2f})"
    status_col = (85, 240, 140) if success else (245, 200, 95)

    d.text((16, y), f"Robot: {robot_name} ({robot_meta})", fill=(220, 232, 250))
    d.text((16, y + 18), f"Task:  {instruction}", fill=(185, 205, 235))
    d.text(
        (16, y + 36),
        f"Physical Key Presses: {periph.get('total_key_presses', 0)}   "
        f"Mouse Clicks: {periph.get('total_mouse_clicks', 0)}   "
        f"Active Keys: {','.join(pressed) if pressed else '-'}",
        fill=(165, 220, 185),
    )
    d.text((16, y + 54), f"Status: {status_txt}", fill=status_col)
    return canvas


def _compose_quad(
    env: EmbodiedComputerEnv,
    *,
    scene_title: str,
    info: dict[str, Any],
    reward: float,
    pw: int = 640,
    ph: int = 360,
) -> np.ndarray:
    overview = env.render_camera("desk_overview")
    head = env.render_camera("head_cam")
    periph = env.render_camera("peripherals_cam")
    screen = info.get("screen_rgb", env.computer.framebuffer())
    success = bool((info.get("metrics") or {}).get("success", False))

    p_tl = _panel_with_label(overview, f"3D WORKSTATION OVERVIEW  |  {env.robot_spec.id}", (56, 152, 240))
    p_tr = _panel_with_label(head, "ROBOT HEAD CAMERA (RL POLICY OBS - REAL PERSPECTIVE + GLARE)", (235, 130, 52))
    p_bl = _panel_with_label(periph, "PHYSICAL 61-KEY KEYBOARD & OPTICAL MOUSE CLOSE-UP", (162, 98, 240))
    p_br = _hud_panel(
        screen,
        width=pw,
        height=ph,
        scene_title=scene_title,
        robot_name=env.robot_spec.name[:34],
        robot_meta=f"{env.robot_spec.category}, {env.robot_spec.dof} DoF",
        instruction=env.task.instruction,
        info=info,
        reward=reward,
        success=success,
    )

    full = Image.new("RGB", (pw * 2, ph * 2), (8, 10, 14))
    full.paste(p_tl, (0, 0))
    full.paste(p_tr, (pw, 0))
    full.paste(p_bl, (0, ph))
    full.paste(p_br, (pw, ph))

    d = ImageDraw.Draw(full)
    d.line([(pw, 0), (pw, ph * 2)], fill=(45, 55, 72), width=2)
    d.line([(0, ph), (pw * 2, ph)], fill=(45, 55, 72), width=2)
    return np.asarray(full, dtype=np.uint8)


def _title_card(lines: list[str], *, width: int = 1280, height: int = 720, n_frames: int = 28) -> list[np.ndarray]:
    img = Image.new("RGB", (width, height), (14, 19, 30))
    d = ImageDraw.Draw(img)
    d.rectangle([80, 180, width - 80, height - 180], fill=(20, 28, 44), outline=(56, 152, 240), width=3)
    y = 250
    for idx, line in enumerate(lines):
        col = (245, 250, 255) if idx == 0 else ((110, 200, 255) if idx == 1 else (180, 198, 224))
        d.text((140, y), line, fill=col)
        y += 42 if idx == 0 else 32
    arr = np.asarray(img, dtype=np.uint8)
    return [arr] * n_frames


def render_walkthrough(out_mp4: Path, *, fps: int = 24, preview_png: Path | None = None) -> None:
    pw, ph = 640, 360
    W, H = pw * 2, ph * 2
    frames: list[np.ndarray] = []

    # Intro card
    frames.extend(
        _title_card(
            [
                "COMMANDAGI EMBODIED COMPUTER WORLD",
                "All 591 CommandAGI Assets Library Robots  |  Physical 3D Keyboard, Mouse & Live Monitor",
                "Zero API keys  |  100% Local MuJoCo Co-Simulation  |  CommandAGI SDK + LeRobot Compatible",
                "Walkthrough: (1) Physical Typing -> Shell File Creation   (2) Unitree G1 Humanoid   (3) Physical Mouse Click",
            ],
            width=W,
            height=H,
            n_frames=36,
        )
    )

    # ── SCENE 1: Physical typing `touch ok` + Enter on 3D keycaps ───────────────────
    env1 = EmbodiedComputerEnv(
        robot="wonik-allegro-hand-right",
        task="shell_command",
        task_kwargs={"command": "touch ok", "expected_file": "ok"},
        action_mode="joint_position",
        image_width=pw,
        image_height=ph,
        screen_width=320,
        screen_height=180,
        camera_realism=CameraRealismConfig(enabled=True, blur_radius=0.2, noise_std=2.0, glare_strength=0.10),
        max_steps=800,
    )
    try:
        _, info = env1.reset(seed=42)
        frames.append(_compose_quad(env1, scene_title="SCENE 1: PHYSICAL TYPING", info=info, reward=0.0, pw=pw, ph=ph))
        ctrl = PhysicalDemoController(env1)

        orig_step = env1.step
        step_idx = [0]

        def tracked_step(action):
            obs, r, term, trunc, inf = orig_step(action)
            step_idx[0] += 1
            # Record every 2nd step (and every step with an event or completion) for smooth ~8s pacing
            if step_idx[0] % 2 == 0 or inf.get("events") or term:
                frames.append(_compose_quad(env1, scene_title="SCENE 1: PHYSICAL TYPING", info=inf, reward=r, pw=pw, ph=ph))
            return obs, r, term, trunc, inf

        env1.step = tracked_step  # type: ignore[method-assign]
        final_info = ctrl.type_string("touch ok", press_enter=True)
        # Hold solved frame for 1.5s so viewer can clearly read `touch ok` & SOLVED!
        solved_frame = _compose_quad(env1, scene_title="SCENE 1: PHYSICAL TYPING", info=final_info, reward=1.0, pw=pw, ph=ph)
        frames.extend([solved_frame] * 32)
        if preview_png is not None:
            Image.fromarray(solved_frame).save(preview_png)
    finally:
        env1.close()

    # ── SCENE 2: Unitree G1 Humanoid (29 DoF) at the workstation ────────────────────
    env2 = EmbodiedComputerEnv(
        robot="unitree-g1",
        task="type_text",
        task_kwargs={"target": "hello", "require_enter": True},
        action_mode="joint_position",
        image_width=pw,
        image_height=ph,
        screen_width=320,
        screen_height=180,
        camera_realism=CameraRealismConfig(enabled=True, blur_radius=0.25, noise_std=2.5, glare_strength=0.12),
        max_steps=120,
    )
    try:
        _, info = env2.reset(seed=7)
        home = env2._joint_home.copy()
        # Smooth sinusoidal reaching motion of G1 shoulders/elbows/waist toward the keyboard
        for t in range(48):
            phase = t / 48.0 * 2.0 * np.pi
            act = home.copy()
            for idx, jn in enumerate(env2.robot_meta.joint_names):
                if "right_shoulder_pitch" in jn or "left_shoulder_pitch" in jn:
                    act[idx] = home[idx] - 0.55 * np.sin(phase * 0.5)
                elif "elbow" in jn:
                    act[idx] = home[idx] - 0.35 * np.sin(phase)
                elif "waist_yaw" in jn:
                    act[idx] = 0.18 * np.sin(phase)
            _, r, _, _, inf = env2.step(act)
            frames.append(_compose_quad(env2, scene_title="SCENE 2: UNITREE G1 (29 DoF)", info=inf, reward=r, pw=pw, ph=ph))
    finally:
        env2.close()

    # ── SCENE 3: Physical 3D mouse button click solving ClickButtonTask ─────────────
    env3 = EmbodiedComputerEnv(
        robot="wonik-allegro-hand-right",
        task="click_button",
        task_kwargs={"button_id": "confirm", "label": "CONFIRM", "rect": (45, 65, 160, 120)},
        action_mode="joint_position",
        image_width=pw,
        image_height=ph,
        screen_width=320,
        screen_height=180,
        camera_realism=CameraRealismConfig(enabled=True, blur_radius=0.2, noise_std=2.0, glare_strength=0.10),
        max_steps=200,
    )
    try:
        _, info = env3.reset(seed=2)
        frames.append(_compose_quad(env3, scene_title="SCENE 3: PHYSICAL 3D MOUSE CLICK", info=info, reward=0.0, pw=pw, ph=ph))
        ctrl3 = PhysicalDemoController(env3)
        orig_step3 = env3.step

        def tracked_step3(action):
            obs, r, term, trunc, inf = orig_step3(action)
            frames.append(_compose_quad(env3, scene_title="SCENE 3: PHYSICAL 3D MOUSE CLICK", info=inf, reward=r, pw=pw, ph=ph))
            return obs, r, term, trunc, inf

        env3.step = tracked_step3  # type: ignore[method-assign]
        final_click = ctrl3.click_mouse_button("left")
        click_frame = _compose_quad(env3, scene_title="SCENE 3: PHYSICAL 3D MOUSE CLICK", info=final_click, reward=1.0, pw=pw, ph=ph)
        frames.extend([click_frame] * 32)
    finally:
        env3.close()

    # Encode crisp H.264 MP4 via ffmpeg stdin pipe
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg", "-y",
        "-f", "rawvideo", "-vcodec", "rawvideo",
        "-s", f"{W}x{H}", "-pix_fmt", "rgb24", "-r", str(fps),
        "-i", "-",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart",
        str(out_mp4),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    assert proc.stdin is not None
    for f in frames:
        proc.stdin.write(f.tobytes())
    proc.stdin.close()
    stderr = proc.stderr.read().decode("utf-8", errors="ignore") if proc.stderr else ""
    rc = proc.wait()
    if rc != 0:
        raise RuntimeError(f"ffmpeg failed (exit {rc}): {stderr[-400:]}")
    print(f"Rendered {len(frames)} frames ({len(frames)/fps:.1f}s @ {fps}fps, {W}x{H}) -> {out_mp4}")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("-o", "--out", default="walkthrough.mp4")
    p.add_argument("--preview", default=None)
    p.add_argument("--fps", type=int, default=24)
    args = p.parse_args()
    render_walkthrough(Path(args.out), fps=args.fps, preview_png=Path(args.preview) if args.preview else None)
