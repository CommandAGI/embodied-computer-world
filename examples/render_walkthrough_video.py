"""Render an HD 1280x720 MULTI-ROBOT walkthrough video WITH SYNCHRONIZED 44.1 kHz STEREO BINAURAL AUDIO!

Showcases 100% offline CommandAGI Simulator (`SimEngine` + Rapier WASM + `scene-render.js`, ZERO MuJoCo, ZERO gantry)
across ALL major robot morphologies from the 591-robot CommandAGI Assets Library:
  1. Unitree G1 Humanoid (29 DoF) — uncalibrated coordinate-frame discovery & struggle -> bimanual typing -> cabled mouse click
  2. Boston Dynamics Spot (19 DoF Quadruped + Dorsal Arm) — 4 legs standing at desk, dorsal arm typing on dusty keys
  3. Apptronik Apollo (32 DoF, 1.80 m Tall Humanoid) — scaled tall humanoid reaching over the workstation
  4. CommandAGI Centaur-001 (29 DoF Wheeled Mobile Humanoid) — 4-wheel omnidirectional base + dual arms
  5. Franka Emika Panda (7-DoF Collaborative Arm) — desk-mounted articulated arm typing
  6. Shadow Dexterous Hand (24-DoF Multi-Finger Hand) — articulated forearm + multi-finger hand typing
"""

from __future__ import annotations

import shutil
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from embodied_computer_world import (
    EmbodiedComputerEnv,
    HumanoidCoordinateFrameController,
    RealismConfig,
    TypeTextTask,
    write_stereo_wav,
)


def _depth_to_colormap(depth: np.ndarray) -> np.ndarray:
    valid = depth > 0.05
    norm = np.clip((depth - 0.25) / 1.45, 0.0, 1.0)
    r = np.where(valid, np.clip(1.6 - np.abs(norm - 0.18) * 3.2, 0.0, 1.0) * 255, 18)
    g = np.where(valid, np.clip(1.2 - np.abs(norm - 0.42) * 2.4, 0.0, 1.0) * 255, 22)
    b = np.where(valid, np.clip(1.2 - np.abs(norm - 0.72) * 2.2, 0.0, 1.0) * 255, 30)
    return np.stack([r, g, b], axis=-1).astype(np.uint8)


def _draw_waveform_strip(audio_chunk: np.ndarray, width: int, height: int) -> Image.Image:
    img = Image.new("RGB", (width, height), (14, 17, 23))
    draw = ImageDraw.Draw(img)
    mid_l = height // 3
    mid_r = (2 * height) // 3
    draw.line([(0, mid_l), (width, mid_l)], fill=(38, 44, 58), width=1)
    draw.line([(0, mid_r), (width, mid_r)], fill=(38, 44, 58), width=1)

    n = audio_chunk.shape[1]
    step = max(1, n // max(1, width - 80))
    pts_l, pts_r = [], []
    for x in range(width - 80):
        idx = min(n - 1, x * step)
        vl = float(np.clip(audio_chunk[0, idx] * 2.8, -1.0, 1.0))
        vr = float(np.clip(audio_chunk[1, idx] * 2.8, -1.0, 1.0))
        pts_l.append((76 + x, int(mid_l - vl * (height * 0.26))))
        pts_r.append((76 + x, int(mid_r - vr * (height * 0.26))))

    if len(pts_l) > 1:
        draw.line(pts_l, fill=(95, 225, 255), width=2)
        draw.line(pts_r, fill=(255, 175, 90), width=2)

    rms_l = float(np.sqrt(np.mean(audio_chunk[0] ** 2)))
    rms_r = float(np.sqrt(np.mean(audio_chunk[1] ** 2)))
    draw.text((8, mid_l - 6), f"MIC L {rms_l:.2f}", fill=(95, 225, 255))
    draw.text((8, mid_r - 6), f"MIC R {rms_r:.2f}", fill=(255, 175, 90))
    return img


def _compose_panel(
    *,
    overview_rgb: np.ndarray,
    head_rgb: np.ndarray,
    head_depth: np.ndarray,
    screen_rgb: np.ndarray,
    audio_chunk: np.ndarray,
    robot_label: str,
    phase: str,
    status: str,
    calib_err_mm: float,
    info: dict,
) -> np.ndarray:
    W, H = 1280, 720
    header_h = 44
    pw, ph = W // 2, (H - header_h) // 2

    canvas = Image.new("RGB", (W, H), (16, 18, 24))
    draw = ImageDraw.Draw(canvas)

    draw.rectangle([(0, 0), (W, header_h)], fill=(20, 24, 34))
    phase_colors = {
        "CALIBRATION": (245, 165, 55),
        "TYPING": (70, 215, 130),
        "MOUSE": (95, 185, 255),
        "591 ROBOTS": (195, 125, 255),
    }
    pcol = phase_colors.get(phase, (160, 170, 190))
    draw.rectangle([(12, 9), (146, 35)], fill=pcol)
    draw.text((20, 16), phase, fill=(14, 16, 20))
    draw.text(
        (160, 15),
        f"CommandAGI SimEngine (ZERO MuJoCo) | {robot_label} | {status}",
        fill=(235, 240, 248),
    )
    draw.text(
        (W - 210, 15),
        f"t={info['sim_time']:.2f}s | err={calib_err_mm:.1f}mm",
        fill=(185, 205, 230),
    )

    def place(img_arr: np.ndarray, x: int, y: int, w: int, h: int, label: str) -> None:
        pil = Image.fromarray(img_arr).resize((w, h), Image.Resampling.BILINEAR)
        canvas.paste(pil, (x, y))
        draw.rectangle([(x, y), (x + w - 1, y + h - 1)], outline=(52, 60, 78), width=1)
        draw.rectangle([(x + 6, y + 6), (x + 6 + len(label) * 6 + 16, y + 26)], fill=(14, 17, 24))
        draw.text((x + 12, y + 10), label, fill=(230, 236, 245))

    place(overview_rgb, 0, header_h, pw, ph, f"STUDIO CAM ({robot_label} + Granular Dust + Cabled Mouse)")
    place(head_rgb, pw, header_h, pw, ph, "EGOCENTRIC CAM (Glare / Smudges / Z-Buffer Hand Occlusion)")

    depth_h = ph - 110
    place(_depth_to_colormap(head_depth), 0, header_h + ph, pw, depth_h, "REALSENSE D435i DEPTH (Distance-Squared Noise)")
    canvas.paste(_draw_waveform_strip(audio_chunk, pw, 110), (0, header_h + ph + depth_h))
    draw.rectangle([(0, header_h + ph + depth_h), (pw - 1, H - 1)], outline=(52, 60, 78), width=1)

    os_h = ph - 92
    place(screen_rgb, pw, header_h + ph, pw, os_h, "LIVE OS MONITOR (Physical Keystrokes & Mouse Only)")

    ty = header_h + ph + os_h
    draw.rectangle([(pw, ty), (W - 1, H - 1)], fill=(18, 22, 30), outline=(52, 60, 78))
    dust = info["dust_stats"]
    ms = info["mouse_state"]
    ev_kinds = sorted({e.get("kind", "") for e in info["acoustic_events"]})
    draw.text(
        (pw + 12, ty + 10),
        f"Dust: {dust['particle_count']} granular | Key Dust: {dust['mean_key_dust']*100:.1f}% | Sounds: {info['total_acoustic_events']}",
        fill=(220, 210, 175),
    )
    draw.text(
        (pw + 12, ty + 32),
        f"Mousepad mu={ms.get('local_friction', 0.25):.2f} | Lift={ms.get('lift_mm', 0.0):.1f}mm (LOD 2.5mm) | Track={'ON' if ms.get('tracking', True) else 'OFF'}",
        fill=(155, 210, 250),
    )
    draw.text(
        (pw + 12, ty + 54),
        f"Pressed: {info['pressed_keys'] or '[]'} | Live Audio: {', '.join(ev_kinds) or 'pc_fan_hum'}",
        fill=(140, 235, 170),
    )
    return np.asarray(canvas, dtype=np.uint8)


def _run_segment(
    *,
    robot_slug: str,
    robot_label: str,
    text: str,
    do_calibrate: bool,
    do_mouse: bool,
    seed: int,
    fps: int,
    audio_sr: int,
    all_frames: list[np.ndarray],
    all_audio: list[np.ndarray],
    preview_capture: dict[str, np.ndarray],
) -> None:
    env = EmbodiedComputerEnv(
        robot=robot_slug,
        task=TypeTextTask(text.strip() or "hi", require_enter=False),
        render_width=320,
        render_height=240,
        control_hz=fps,
        record_video_audio_hz=audio_sr,
        max_steps=600,
        seed=seed,
        realism=RealismConfig(
            dust_intensity=0.75,
            dust_particle_count=135,
            friction_variance=1.0,
            action_delay_steps=1,
            sensor_noise=True,
            optics_noise=True,
            glare_strength=0.18,
            smudge_strength=0.09,
            ambient_audio_level=0.022,
        ),
    )
    try:
        env.reset(seed=seed)
        bias = (0.026, -0.022, -0.005) if do_calibrate else (0.0, 0.0, 0.0)
        ctrl = HumanoidCoordinateFrameController(env, initial_frame_bias=bias)

        def record(phase: str, status: str, err: float, obs: dict, info: dict) -> None:
            overview = env.render_camera("desk_overview", width=480, height=320)
            panel = _compose_panel(
                overview_rgb=overview,
                head_rgb=obs["image"],
                head_depth=obs["depth"],
                screen_rgb=env.computer.framebuffer(),
                audio_chunk=obs["audio"],
                robot_label=robot_label,
                phase=phase,
                status=status,
                calib_err_mm=err,
                info=info,
            )
            all_frames.append(panel)
            preview_capture[robot_slug] = panel

        # Brief 6-frame establishing shot
        for _ in range(6):
            obs, _r, _t, _tr, info = env.step([0.0] * env.n_joints)
            record(
                "CALIBRATION" if do_calibrate else "591 ROBOTS",
                "Uncalibrated hand-eye frame" if do_calibrate else "Standing at dusty workstation",
                ctrl.residual_bias_mm,
                obs,
                info,
            )

        def on_step(tr) -> None:
            record(tr.phase if do_calibrate else "591 ROBOTS", tr.status, tr.calib_error_mm, tr.obs, tr.info)

        if do_calibrate:
            ctrl.calibrate_coordinate_frame(probe_key="h", probes=2, on_step=on_step)
        ctrl.type_text(text, on_step=on_step)
        if do_mouse:
            ctrl.operate_mouse(nudge_dx=-0.025, nudge_dy=0.025, click=True, on_step=on_step)

        all_audio.extend(env.recorded_hi_audio)
        print(f"  [OK] {robot_label}: {len(env.recorded_hi_audio)} steps, {env._total_acoustic_events} acoustic events")
    finally:
        env.close()


def main() -> None:
    repo_root = Path(__file__).resolve().parent.parent
    out_mp4 = repo_root / "walkthrough.mp4"
    preview_dir = repo_root / "preview_frames"
    preview_dir.mkdir(exist_ok=True)

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg is required to encode walkthrough.mp4 with synchronized stereo audio.")

    fps = 20
    audio_sr = 44_100
    all_frames: list[np.ndarray] = []
    all_audio: list[np.ndarray] = []
    previews: dict[str, np.ndarray] = {}

    # Showcase Unitree G1 full workflow + 5 more distinct CommandAGI Assets Library robot morphologies!
    roster = [
        ("unitree-g1", "Unitree G1 Humanoid (29 DoF)", "hi ", True, True, 42),
        ("boston-dynamics-spot", "Boston Dynamics Spot Quadruped + Arm (19 DoF)", "k", False, False, 43),
        ("apptronik-apollo", "Apptronik Apollo 1.8m Humanoid (32 DoF)", "ok", False, False, 44),
        ("commandagi-centaur-001", "CommandAGI Centaur-001 Wheeled Humanoid (29 DoF)", "go", False, False, 45),
        ("franka-emika-panda", "Franka Emika Panda Arm (7 DoF)", "j", False, False, 46),
        ("shadow-hand-right", "Shadow Dexterous Hand on Forearm (24 DoF)", "h", False, False, 47),
    ]

    print("Rendering 6-Robot CommandAGI SimEngine Walkthrough (all 591 catalog robots supported)...")
    for slug, label, text, do_cal, do_mouse, seed in roster:
        _run_segment(
            robot_slug=slug,
            robot_label=label,
            text=text,
            do_calibrate=do_cal,
            do_mouse=do_mouse,
            seed=seed,
            fps=fps,
            audio_sr=audio_sr,
            all_frames=all_frames,
            all_audio=all_audio,
            preview_capture=previews,
        )

    # Save one preview PNG per robot for visual inspection!
    for slug, frame in previews.items():
        Image.fromarray(frame).save(preview_dir / f"robot_{slug}.png")

    with tempfile.TemporaryDirectory() as tmp:
        wav_path = write_stereo_wav(Path(tmp) / "audio.wav", all_audio, sample_rate=audio_sr)
        raw_vid = Path(tmp) / "video.rgb"
        with open(raw_vid, "wb") as f:
            for fr in all_frames:
                f.write(fr.tobytes())

        subprocess.run(
            [
                ffmpeg,
                "-y",
                "-f", "rawvideo",
                "-vcodec", "rawvideo",
                "-s", "1280x720",
                "-pix_fmt", "rgb24",
                "-r", str(fps),
                "-i", str(raw_vid),
                "-i", str(wav_path),
                "-c:v", "libx264",
                "-pix_fmt", "yuv420p",
                "-crf", "20",
                "-preset", "fast",
                "-c:a", "aac",
                "-b:a", "192k",
                "-shortest",
                str(out_mp4),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )

    print(f"SUCCESS! Wrote {out_mp4} ({len(all_frames)} frames @ {fps} fps = {len(all_frames)/fps:.1f}s) with 44.1 kHz stereo audio!")


if __name__ == "__main__":
    main()
