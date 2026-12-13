"""Render an HD 1280x720 walkthrough video WITH SYNCHRONIZED 44.1 kHz STEREO BINAURAL AUDIO!

Showcases:
  - 100% open-source, 100% offline CommandAGI Simulator (`SimEngine` + Rapier WASM + `scene-render.js`) — ZERO MuJoCo!
  - Real **Unitree G1 humanoid** standing on the floor at a realistic dusty workstation — ZERO gantry!
  - **Phase 1 — Coordinate-Frame Calibration Struggle**: G1 starts 34 mm miscalibrated, reaches out, bumps
    the dusty desk/keyboard, hits neighboring keys, observes feedback, refines its hand-eye frame, and backspaces.
  - **Phase 2 — Bimanual Humanoid Typing**: G1 reaches with its real articulated arms to depress dusty
    mechanical keycaps with variable stiffness & friction while scattering live granular dust particles.
  - **Phase 3 — Dynamic Cabled Optical Mouse**: G1 nudges the 6-DoF mouse across the variable-friction
    mousepad against braided USB cable drag and clicks the physical LMB microswitch.
  - **Live 4-Panel View + Stereo Binaural Audio**:
      Top-Left:     3/4 Studio Camera (Unitree G1 standing at the dusty desk, arms & torso moving!)
      Top-Right:    G1 Head Camera (egocentric D435i RGB with glare, smudges, CMOS noise & hand occlusion!)
      Bottom-Left:  G1 RealSense D435i Depth + Live Stereo Microphone Waveform (L/R ear channels!)
      Bottom-Right: Live OS Framebuffer + Live Physics/Dust/Acoustics Telemetry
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
    """Convert D435i depth in metres to a crisp turbo-like false-color RGB visualization."""
    valid = depth > 0.05
    norm = np.clip((depth - 0.25) / 1.45, 0.0, 1.0)
    # Near = bright cyan/yellow, mid = teal/blue, far = deep indigo, invalid = dark slate
    r = np.where(valid, np.clip(1.6 - np.abs(norm - 0.18) * 3.2, 0.0, 1.0) * 255, 18)
    g = np.where(valid, np.clip(1.2 - np.abs(norm - 0.42) * 2.4, 0.0, 1.0) * 255, 22)
    b = np.where(valid, np.clip(1.2 - np.abs(norm - 0.72) * 2.2, 0.0, 1.0) * 255, 30)
    return np.stack([r, g, b], axis=-1).astype(np.uint8)


def _draw_waveform_strip(audio_chunk: np.ndarray, width: int, height: int) -> Image.Image:
    """Render live stereo Left/Right head microphone waveform strip."""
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
    phase: str,
    status: str,
    calib_err_mm: float,
    info: dict,
    step_idx: int,
) -> np.ndarray:
    W, H = 1280, 720
    header_h = 44
    pw, ph = W // 2, (H - header_h) // 2  # 640 x 338

    canvas = Image.new("RGB", (W, H), (16, 18, 24))
    draw = ImageDraw.Draw(canvas)

    # Top title banner
    draw.rectangle([(0, 0), (W, header_h)], fill=(20, 24, 34))
    phase_colors = {"CALIBRATION": (245, 165, 55), "TYPING": (70, 215, 130), "MOUSE": (95, 185, 255)}
    pcol = phase_colors.get(phase, (160, 170, 190))
    draw.rectangle([(12, 9), (146, 35)], fill=pcol)
    draw.text((22, 16), phase, fill=(14, 16, 20))
    draw.text(
        (160, 15),
        f"CommandAGI SimEngine (100% Offline, ZERO MuJoCo) | Unitree G1 Humanoid | {status}",
        fill=(235, 240, 248),
    )
    draw.text(
        (W - 220, 15),
        f"t={info['sim_time']:.2f}s | err={calib_err_mm:.1f}mm",
        fill=(185, 205, 230),
    )

    def place(img_arr: np.ndarray, x: int, y: int, w: int, h: int, label: str) -> None:
        pil = Image.fromarray(img_arr).resize((w, h), Image.Resampling.BILINEAR)
        canvas.paste(pil, (x, y))
        draw.rectangle([(x, y), (x + w - 1, y + h - 1)], outline=(52, 60, 78), width=1)
        draw.rectangle([(x + 6, y + 6), (x + 6 + len(label) * 6 + 16, y + 26)], fill=(14, 17, 24))
        draw.text((x + 12, y + 10), label, fill=(230, 236, 245))

    # Top-left: 3/4 Studio Camera showing Unitree G1 humanoid standing at the dusty workstation!
    place(overview_rgb, 0, header_h, pw, ph, "STUDIO CAM (Unitree G1 Humanoid + Granular Dust + Cabled Mouse)")

    # Top-right: G1 Egocentric Head Camera (RealSense D435i RGB with glare, smudges & CMOS noise)
    place(head_rgb, pw, header_h, pw, ph, "G1 HEAD CAM (Egocentric D435i RGB + Glare/Smudges/Occlusion)")

    # Bottom-left: D435i Noisy Depth (top 228 px) + Live Stereo Head Mic Waveform (bottom 110 px)
    depth_h = ph - 110
    depth_rgb = _depth_to_colormap(head_depth)
    place(depth_rgb, 0, header_h + ph, pw, depth_h, "G1 D435i DEPTH (Distance-Squared Stereo Noise)")
    wave_img = _draw_waveform_strip(audio_chunk, pw, 110)
    canvas.paste(wave_img, (0, header_h + ph + depth_h))
    draw.rectangle([(0, header_h + ph + depth_h), (pw - 1, H - 1)], outline=(52, 60, 78), width=1)

    # Bottom-right: Live OS Framebuffer (top 246 px) + Live Physical Realism Telemetry (bottom 92 px)
    os_h = ph - 92
    place(screen_rgb, pw, header_h + ph, pw, os_h, "LIVE OS MONITOR (Physical Keystrokes & Mouse Only)")

    ty = header_h + ph + os_h
    draw.rectangle([(pw, ty), (W - 1, H - 1)], fill=(18, 22, 30), outline=(52, 60, 78))
    dust = info["dust_stats"]
    ms = info["mouse_state"]
    ev_kinds = sorted({e.get("kind", "") for e in info["acoustic_events"]})
    draw.text(
        (pw + 12, ty + 10),
        f"Dust Particles: {dust['particle_count']} granular | Mean Key Dust: {dust['mean_key_dust']*100:.1f}% | Acoustic Events: {info['total_acoustic_events']}",
        fill=(220, 210, 175),
    )
    draw.text(
        (pw + 12, ty + 32),
        f"Mousepad mu={ms.get('local_friction', 0.25):.2f} | Lift={ms.get('lift_mm', 0.0):.1f}mm (LOD 2.5mm) | Tracking={'ON' if ms.get('tracking', True) else 'OFF'}",
        fill=(155, 210, 250),
    )
    draw.text(
        (pw + 12, ty + 54),
        f"Pressed Keys: {info['pressed_keys'] or '[]'} | Live Sounds: {', '.join(ev_kinds) or 'pc_fan_hum'}",
        fill=(140, 235, 170),
    )

    return np.asarray(canvas, dtype=np.uint8)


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
    env = EmbodiedComputerEnv(
        robot="unitree-g1",
        task=TypeTextTask("hi", require_enter=False),
        render_width=320,
        render_height=240,
        control_hz=fps,
        record_video_audio_hz=audio_sr,
        max_steps=600,
        seed=42,
        realism=RealismConfig(
            dust_intensity=0.75,
            dust_particle_count=140,
            friction_variance=1.0,
            action_delay_steps=1,
            sensor_noise=True,
            optics_noise=True,
            glare_strength=0.18,
            smudge_strength=0.09,
            ambient_audio_level=0.022,
        ),
    )

    frames: list[np.ndarray] = []
    step_counter = [0]

    def record_frame(phase: str, status: str, calib_err_mm: float, obs: dict, info: dict) -> None:
        overview_rgb = env.render_camera("desk_overview", width=480, height=320)
        panel = _compose_panel(
            overview_rgb=overview_rgb,
            head_rgb=obs["image"],
            head_depth=obs["depth"],
            screen_rgb=env.computer.framebuffer(),
            audio_chunk=obs["audio"],
            phase=phase,
            status=status,
            calib_err_mm=calib_err_mm,
            info=info,
            step_idx=step_counter[0],
        )
        frames.append(panel)
        step_counter[0] += 1

    try:
        print("1/4 Resetting Unitree G1 humanoid in CommandAGI SimEngine...")
        obs0, info0 = env.reset(seed=42)
        ctrl = HumanoidCoordinateFrameController(env, initial_frame_bias=(0.026, -0.022, -0.005))

        # 12 frames (0.6 s) establishing shot showing Unitree G1 standing at dusty desk with fan hum
        for _ in range(12):
            obs, _r, _t, _tr, info = env.step([0.0] * env.n_joints)
            record_frame("CALIBRATION", "Standing at dusty desk (uncalibrated hand-eye frame)", ctrl.residual_bias_mm, obs, info)

        def on_step(tr) -> None:
            record_frame(tr.phase, tr.status, tr.calib_error_mm, tr.obs, tr.info)

        print("2/4 Running Phase 1: Coordinate-frame discovery & physical touch calibration...")
        cal = ctrl.calibrate_coordinate_frame(probe_key="h", probes=2, on_step=on_step)
        print("    Calibration result:", cal)

        print("3/4 Running Phase 2: Bimanual Unitree G1 typing on dusty mechanical keyboard...")
        typed = ctrl.type_text("hi ", on_step=on_step)
        print("    Typed keys:", typed)

        print("4/4 Running Phase 3: Sliding dynamic cabled mouse & clicking LMB microswitch...")
        ctrl.operate_mouse(nudge_dx=-0.025, nudge_dy=0.025, click=True, on_step=on_step)

        # Save 4 key preview PNGs for visual inspection
        idxs = [5, len(frames) // 3, (2 * len(frames)) // 3, len(frames) - 10]
        for k, idx in enumerate(idxs):
            idx = max(0, min(len(frames) - 1, idx))
            Image.fromarray(frames[idx]).save(preview_dir / f"frame_{k}.png")

        # Write synchronized 44.1 kHz stereo WAV and mux with H.264 MP4!
        with tempfile.TemporaryDirectory() as tmp:
            wav_path = write_stereo_wav(Path(tmp) / "audio.wav", env.recorded_hi_audio, sample_rate=audio_sr)
            raw_vid = Path(tmp) / "video.rgb"
            with open(raw_vid, "wb") as f:
                for fr in frames:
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

        print(f"SUCCESS! Wrote {out_mp4} ({len(frames)} frames @ {fps} fps = {len(frames)/fps:.1f}s) with 44.1 kHz stereo audio!")
        print(f"Total physical acoustic events: {env._total_acoustic_events}")
    finally:
        env.close()


if __name__ == "__main__":
    main()
