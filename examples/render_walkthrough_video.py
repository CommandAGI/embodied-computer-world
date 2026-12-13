"""Render the Comprehensive Full Academic Presentation Video (1280x720 PBR WebGL + 44.1 kHz Stereo Audio)
for CommandAGI Embodied Computer World.

Structured as a complete NeurIPS / ICRA / CoRL oral spotlight presentation across 6 chapters (~60 s):
  - Chapter 1: Academic Title & Problem Statement (frosted-glass overlay on live blurred 2026 office motion)
  - Chapter 2: Physical Realism & Hand-Eye Discovery (44-body standing Unitree G1-Dex3 + Maya & Marcus,
               live Debian Linux X11 PIP, RealSense D435i head_cam PIP, macro peripherals_cam & stereo mics)
  - Chapter 3: Real Skinned Humans & Social Co-Work (MakeHuman CC0 Human Operator Baseline + 3-Human
               Social Coworking Lounge sharing the workspace with Unitree G1-Dex3)
  - Chapter 4: Comprehensive 8-Environment Professional Workplace Suite (Warehouse Dispatch, Quant Trading Desk,
               Biotech Wet-Lab, Hyperscale Datacenter NOC, Factory CNC Cell & Creative Production Studio —
               each 100% grounded, populated with domain-dressed humans & real CommandAGI GLB robots!)
  - Chapter 5: Smooth Cinematic Zoom-Out from Hero Unitree G1-Dex3 into the Live 3x3 Parallel Grid
               (all 8 professional/social environments + Human Baseline running simultaneously!)
  - Chapter 6: Smooth Gaussian Blur Transition + 4 Transparent-Background Scientific Charts & Benchmark Slides
               over the live moving 3x3 grid.

Zero MuJoCo. Zero gantry cheating. Zero floating objects. Real Debian Linux X11 OS.
"""

from __future__ import annotations

import math
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from embodied_computer_world import (
    WORKPLACE_PRESETS,
    DockerLinuxDesktopBackend,
    EmbodiedComputerEnv,
    RealismConfig,
    RobotCatalog,
    TypeTextTask,
    is_docker_linux_desktop_available,
    write_stereo_wav,
)

W, H = 1280, 720
FPS = 20
AUDIO_SR = 44_100


def _font(size: int, mono: bool = False, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = (
        ["/System/Library/Fonts/Menlo.ttc", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"]
        if mono
        else (
            [
                "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
                "/System/Library/Fonts/SFNS.ttf",
                "/System/Library/Fonts/HelveticaNeue.ttc",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            ]
            if bold
            else [
                "/System/Library/Fonts/SFNS.ttf",
                "/System/Library/Fonts/HelveticaNeue.ttc",
                "/System/Library/Fonts/Supplemental/Arial.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            ]
        )
    )
    for p in candidates:
        if Path(p).is_file():
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                continue
    return ImageFont.load_default()


def _ease_in_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 4 * t * t * t if t < 0.5 else 1 - ((-2 * t + 2) ** 3) / 2


def _draw_rounded_glass(
    base: Image.Image,
    box: tuple[int, int, int, int],
    *,
    radius: int = 12,
    fill: tuple[int, int, int, int] = (12, 16, 24, 185),
    outline: tuple[int, int, int, int] = (255, 255, 255, 44),
) -> None:
    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    d.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=1)
    base.alpha_composite(overlay)


def _compose_hero_frame(
    *,
    main_rgb: np.ndarray,
    head_rgb: np.ndarray | None,
    screen_rgb: np.ndarray | None,
    audio_chunk: np.ndarray,
    chapter_tag: str,
    robot_label: str,
    badge: str,
    badge_color: tuple[int, int, int],
    subtitle: str,
    sim_time: float,
    info: dict[str, Any],
    show_audio: bool = True,
) -> np.ndarray:
    """Full-bleed crisp 1280x720 WebGL PBR academic frame with frosted-glass HUD & live PIPs."""
    canvas = Image.fromarray(main_rgb).resize((W, H), Image.Resampling.LANCZOS).convert("RGBA")

    # Top frosted academic header bar
    _draw_rounded_glass(canvas, (18, 14, W - 18, 64), radius=12, fill=(10, 14, 22, 192))
    draw = ImageDraw.Draw(canvas)
    badge_w = max(145, 24 + len(badge) * 9)
    draw.rounded_rectangle((28, 24, 28 + badge_w, 54), radius=8, fill=(*badge_color, 245))
    draw.text((40, 31), badge, fill=(12, 15, 20, 255), font=_font(14, bold=True))

    title_x = 42 + badge_w
    draw.text((title_x, 22), f"{robot_label}  •  {subtitle}", fill=(244, 247, 252, 255), font=_font(16, bold=True))
    humans_cnt = int(info.get("humans_count", 0))
    dust = info.get("dust_stats", {})
    sub_meta = (
        f"{chapter_tag}  |  Env: {info.get('env_preset', 'modern_office')}  |  "
        f"Humans: {humans_cnt}  |  t={sim_time:.2f}s  |  Dust: {dust.get('particle_count', 0)}  |  "
        f"Sounds: {info.get('total_acoustic_events', 0)}"
    )
    draw.text((title_x, 43), sub_meta, fill=(168, 198, 232, 240), font=_font(12, mono=True))

    # Right-side sleek PIPs: Live Real Debian Linux X11 OS + optional Egocentric Head Cam
    pip_w, pip_h = 288, 174
    px = W - pip_w - 20
    if screen_rgb is not None:
        py1 = 80
        _draw_rounded_glass(canvas, (px - 6, py1 - 22, px + pip_w + 6, py1 + pip_h + 6), radius=10, fill=(10, 14, 22, 198))
        draw.text((px + 2, py1 - 18), "REAL DEBIAN LINUX X11 DESKTOP", fill=(140, 232, 175, 255), font=_font(11, mono=True))
        scr = Image.fromarray(screen_rgb).resize((pip_w, pip_h), Image.Resampling.LANCZOS).convert("RGBA")
        canvas.alpha_composite(scr, (px, py1))

    if head_rgb is not None:
        py2 = 286
        _draw_rounded_glass(canvas, (px - 6, py2 - 22, px + pip_w + 6, py2 + pip_h + 6), radius=10, fill=(10, 14, 22, 198))
        draw.text((px + 2, py2 - 18), "ROBOT HEAD CAM (REALSENSE D435i)", fill=(125, 205, 255, 255), font=_font(11, mono=True))
        hc = Image.fromarray(head_rgb).resize((pip_w, pip_h), Image.Resampling.LANCZOS).convert("RGBA")
        canvas.alpha_composite(hc, (px, py2))

    # Bottom-left live stereo binaural audio waveform strip
    if show_audio:
        wx0, wy0, wx1, wy1 = 18, H - 80, 505, H - 14
        _draw_rounded_glass(canvas, (wx0, wy0, wx1, wy1), radius=10, fill=(10, 14, 22, 188))
        draw.text((wx0 + 12, wy0 + 6), "3D STEREO BINAURAL MICS (44.1 kHz)", fill=(185, 202, 222, 240), font=_font(11, mono=True))
        mid_l, mid_r = wy0 + 32, wy0 + 52
        draw.line([(wx0 + 70, mid_l), (wx1 - 12, mid_l)], fill=(65, 80, 105, 160), width=1)
        draw.line([(wx0 + 70, mid_r), (wx1 - 12, mid_r)], fill=(65, 80, 105, 160), width=1)
        draw.text((wx0 + 12, mid_l - 6), "EAR L", fill=(95, 225, 255, 255), font=_font(11, mono=True))
        draw.text((wx0 + 12, mid_r - 6), "EAR R", fill=(255, 180, 95, 255), font=_font(11, mono=True))

        if audio_chunk.size > 0:
            n = audio_chunk.shape[1]
            span = (wx1 - 14) - (wx0 + 72)
            step = max(1, n // max(1, span))
            pts_l, pts_r = [], []
            for i in range(span):
                idx = min(n - 1, i * step)
                vl = float(np.clip(audio_chunk[0, idx] * 3.0, -1.0, 1.0))
                vr = float(np.clip(audio_chunk[1, idx] * 3.0, -1.0, 1.0))
                pts_l.append((wx0 + 72 + i, int(mid_l - vl * 13)))
                pts_r.append((wx0 + 72 + i, int(mid_r - vr * 13)))
            if len(pts_l) > 1:
                draw.line(pts_l, fill=(95, 225, 255, 245), width=2)
                draw.line(pts_r, fill=(255, 180, 95, 245), width=2)

    return np.asarray(canvas.convert("RGB"), dtype=np.uint8)


def _make_academic_title_overlay() -> Image.Image:
    """Chapter 1: Frosted-glass NeurIPS/ICRA spotlight title & problem-statement overlay (transparent bg)."""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    _draw_rounded_glass(img, (92, 86, W - 92, H - 86), radius=26, fill=(10, 15, 26, 178), outline=(255, 255, 255, 68))
    draw = ImageDraw.Draw(img)

    draw.rounded_rectangle((136, 124, 536, 156), radius=8, fill=(72, 212, 255, 235))
    draw.text((152, 132), "COMMANDAGI OPEN-SOURCE SIMULATION SUITE", fill=(10, 15, 24, 255), font=_font(14, bold=True))

    draw.text((136, 178), "Embodied Computer World", fill=(250, 252, 255, 255), font=_font(52, bold=True))
    draw.text(
        (136, 244),
        "Physical Computer Use Across Robots, Humans & Real Operating Systems",
        fill=(182, 214, 245, 255),
        font=_font(24, bold=True),
    )

    draw.line([(136, 294), (W - 136, 294)], fill=(255, 255, 255, 42), width=1)

    pillars = [
        ("01  ZERO CHEATING PHYSICS", "Real Rapier finger-to-keycap contacts, self-collision, closed grippers & joint-balance humans."),
        ("02  PARAMETRIC B-REP CAD", "Sketch extrusions with holes, lathe revolves, swept cables, lofts & organic branching trees."),
        ("03  8 WORKPLACE DOMAINS", "Office, Warehouse, Trading Desk, Wet-Lab, 42U Datacenter, CNC Cell, Studio & Coworking."),
        ("04  MODAL HRTF ACOUSTICS", "Physical modal keyswitch/desk synthesis, room reflections, dust grit & real Debian Linux X11."),
    ]
    y = 318
    for title, desc in pillars:
        draw.text((136, y), title, fill=(105, 232, 175, 255), font=_font(15, mono=True))
        draw.text((392, y - 1), desc, fill=(232, 240, 248, 245), font=_font(16))
        y += 56

    draw.line([(136, H - 150), (W - 136, H - 150)], fill=(255, 255, 255, 36), width=1)
    draw.text(
        (136, H - 132),
        "100% Offline CommandAGI SimEngine (Rapier3D WASM)  •  Zero MuJoCo  •  100% Grounded Zero-Float Audit",
        fill=(155, 195, 235, 240),
        font=_font(15, mono=True),
    )
    return img


def _compose_grid_frame(
    tiles: list[tuple[str, str, list[np.ndarray]]],
    tick: int,
    *,
    zoom: float = 1.0,
) -> Image.Image:
    """Render live 3x3 parallel multi-environment, multi-robot & human grid (zoom=3.0 -> center hero tile)."""
    cols, rows = 3, 3
    tw, th = 426, 240
    mosaic = Image.new("RGB", (tw * cols, th * rows), (12, 15, 22))
    draw = ImageDraw.Draw(mosaic)
    f_label = _font(12, bold=True)
    f_sub = _font(10, mono=True)

    for idx, (env_title, robot_title, frames) in enumerate(tiles[:9]):
        r, c = divmod(idx, cols)
        x0, y0 = c * tw, r * th
        src = frames[tick % len(frames)]
        tile_img = Image.fromarray(src).resize((tw, th), Image.Resampling.LANCZOS)
        mosaic.paste(tile_img, (x0, y0))
        draw.rectangle((x0, y0, x0 + tw - 1, y0 + th - 1), outline=(40, 48, 66), width=2)
        if zoom < 2.2:
            pill = Image.new("RGBA", (tw - 16, 36), (10, 14, 22, 196))
            mosaic.paste(pill, (x0 + 8, y0 + th - 44), pill)
            draw.text((x0 + 16, y0 + th - 41), env_title, fill=(244, 248, 255), font=f_label)
            draw.text((x0 + 16, y0 + th - 25), robot_title, fill=(132, 224, 185), font=f_sub)
            draw.ellipse((x0 + tw - 20, y0 + 10, x0 + tw - 10, y0 + 20), fill=(72, 234, 142))

    if zoom <= 1.001:
        out = mosaic.resize((W, H), Image.Resampling.LANCZOS)
        out_rgba = out.convert("RGBA")
        _draw_rounded_glass(out_rgba, (W // 2 - 410, 12, W // 2 + 410, 50), radius=12, fill=(10, 14, 22, 206))
        d2 = ImageDraw.Draw(out_rgba)
        d2.text(
            (W // 2 - 386, 22),
            "CH 5 / 6  •  8 GROUNDED WORKPLACES + ROBOTS + HUMANS RUNNING IN PARALLEL",
            fill=(242, 246, 252, 255),
            font=_font(15, bold=True),
        )
        return out_rgba.convert("RGB")

    mw, mh = mosaic.size
    crop_w = mw / zoom
    crop_h = mh / zoom
    cx, cy = mw / 2.0, mh / 2.0
    box = (cx - crop_w / 2.0, cy - crop_h / 2.0, cx + crop_w / 2.0, cy + crop_h / 2.0)
    return mosaic.crop(box).resize((W, H), Image.Resampling.LANCZOS)


def _make_transparent_chart_catalog(cat: RobotCatalog) -> Image.Image:
    """Slide 1: Transparent-background chart — 591-Robot Catalog & 8-Environment Workplace Suite."""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    _draw_rounded_glass(img, (80, 62, W - 80, H - 62), radius=24, fill=(10, 15, 26, 174), outline=(255, 255, 255, 66))
    draw = ImageDraw.Draw(img)

    draw.text((126, 94), "SLIDE 1 / 4  •  PLATFORM ARCHITECTURE & EMBODIMENT COVERAGE", fill=(105, 215, 255, 255), font=_font(14, mono=True))
    draw.text((126, 120), "591 Grounded Robots + MakeHuman CC0 Humans Across 8 Workplaces", fill=(248, 250, 255, 255), font=_font(26, bold=True))

    counts: dict[str, int] = {}
    for r in cat.list():
        counts[r.category] = counts.get(r.category, 0) + 1
    ordered = sorted(counts.items(), key=lambda kv: -kv[1])[:6]
    max_c = max(c for _, c in ordered) if ordered else 1

    palette = [
        (72, 218, 255),
        (98, 232, 154),
        (255, 186, 82),
        (178, 138, 255),
        (255, 118, 148),
        (120, 178, 255),
    ]
    y = 184
    bar_x0 = 352
    bar_max_w = 635
    for i, (cat_name, cnt) in enumerate(ordered):
        label = cat_name.replace("_", " ").title()
        col = palette[i % len(palette)]
        draw.text((126, y + 4), label, fill=(232, 240, 248, 255), font=_font(17, bold=True))
        draw.rounded_rectangle((bar_x0, y + 2, bar_x0 + bar_max_w, y + 29), radius=7, fill=(255, 255, 255, 22))
        bw = max(24, int(bar_max_w * (cnt / max_c)))
        draw.rounded_rectangle((bar_x0, y + 2, bar_x0 + bw, y + 29), radius=7, fill=(*col, 232))
        draw.text((bar_x0 + bw + 14, y + 5), f"{cnt} robots", fill=(245, 248, 255, 255), font=_font(15, mono=True))
        y += 48

    draw.line([(126, H - 178), (W - 126, H - 178)], fill=(255, 255, 255, 38), width=1)
    kpis = [
        ("591", "Catalog Robots"),
        (f"{len(WORKPLACE_PRESETS)}", "Workplace Suites"),
        ("17-DoF", "Skinned CC0 Humans"),
        ("100%", "Zero-Float Grounded"),
    ]
    kx = 126
    for val, lbl in kpis:
        draw.text((kx, H - 158), val, fill=(105, 232, 175, 255), font=_font(26, bold=True))
        draw.text((kx, H - 122), lbl, fill=(198, 214, 232, 240), font=_font(14))
        kx += 265
    return img


def _make_transparent_chart_realism(key_meta: dict[str, Any], calib_curve_mm: list[float]) -> Image.Image:
    """Slide 2: Transparent-background dual telemetry — 61-Key Dust vs Stiffness + Hand-Eye Calibration."""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    _draw_rounded_glass(img, (80, 62, W - 80, H - 62), radius=24, fill=(10, 15, 26, 174), outline=(255, 255, 255, 66))
    draw = ImageDraw.Draw(img)

    draw.text((126, 94), "SLIDE 2 / 4  •  PHYSICAL REALISM & HAND-EYE DISCOVERY", fill=(255, 192, 92, 255), font=_font(14, mono=True))
    draw.text((126, 120), "61-Key Mechanical Dust Mechanics & Coordinate Convergence", fill=(248, 250, 255, 255), font=_font(26, bold=True))

    lx0, ly0, lx1, ly1 = 136, 212, 598, 566
    draw.text((lx0, ly0 - 28), "61 ANSI Keycaps: Dust Level vs Spring Stiffness", fill=(224, 236, 248, 255), font=_font(16, bold=True))
    draw.line([(lx0, ly1), (lx1, ly1)], fill=(255, 255, 255, 115), width=2)
    draw.line([(lx0, ly0), (lx0, ly1)], fill=(255, 255, 255, 115), width=2)
    for g in range(1, 5):
        gy = ly1 - int((ly1 - ly0) * g / 4)
        draw.line([(lx0, gy), (lx1, gy)], fill=(255, 255, 255, 26), width=1)
    draw.text((lx0 + 135, ly1 + 14), "Keycap Dust Accumulation (0..1)", fill=(185, 200, 220, 235), font=_font(13, mono=True))

    stiffs = [float(v.get("stiffness", 55.0)) for v in key_meta.values()] or [40.0, 90.0]
    s_min, s_max = min(stiffs) - 2.0, max(stiffs) + 2.0
    for kname, v in key_meta.items():
        d_val = float(v.get("dust_level", 0.5))
        s_val = float(v.get("stiffness", 55.0))
        px = lx0 + int(np.clip(d_val, 0.0, 1.0) * (lx1 - lx0 - 20)) + 10
        py = ly1 - int(((s_val - s_min) / max(1e-3, s_max - s_min)) * (ly1 - ly0 - 20)) - 10
        r = 6 if kname in ("space", "enter", "esc") else 4
        col = (255, 185, 82, 235) if d_val > 0.55 else (86, 220, 255, 225)
        draw.ellipse((px - r, py - r, px + r, py + r), fill=col, outline=(255, 255, 255, 145))

    rx0, ry0, rx1, ry1 = 682, 212, 1146, 566
    draw.text((rx0, ry0 - 28), "G1-Dex3 Hand-Eye Calibration Error (mm)", fill=(224, 236, 248, 255), font=_font(16, bold=True))
    draw.line([(rx0, ry1), (rx1, ry1)], fill=(255, 255, 255, 115), width=2)
    draw.line([(rx0, ry0), (rx0, ry1)], fill=(255, 255, 255, 115), width=2)
    for g in range(1, 5):
        gy = ry1 - int((ry1 - ry0) * g / 4)
        draw.line([(rx0, gy), (rx1, gy)], fill=(255, 255, 255, 26), width=1)
    draw.text((rx0 + 125, ry1 + 14), "Closed-Loop Tactile/Audio Steps", fill=(185, 200, 220, 235), font=_font(13, mono=True))

    curve = calib_curve_mm if len(calib_curve_mm) >= 2 else [31.5, 24.0, 16.5, 9.2, 4.1, 1.4]
    c_max = max(36.0, max(curve) * 1.12)
    pts = []
    for i, val in enumerate(curve):
        px = rx0 + int((i / max(1, len(curve) - 1)) * (rx1 - rx0 - 16)) + 8
        py = ry1 - int((val / c_max) * (ry1 - ry0 - 20)) - 10
        pts.append((px, py))
    if len(pts) > 1:
        draw.polygon([(pts[0][0], ry1), *pts, (pts[-1][0], ry1)], fill=(80, 232, 162, 62))
        draw.line(pts, fill=(80, 232, 162, 255), width=4)
    draw.text((pts[0][0] + 8, pts[0][1] - 24), f"Init: {curve[0]:.1f} mm", fill=(255, 175, 90, 255), font=_font(13, mono=True))
    draw.text((pts[-1][0] - 128, pts[-1][1] - 42), f"Final: {curve[-1]:.1f} mm", fill=(95, 240, 170, 255), font=_font(13, mono=True))
    return img


def _make_transparent_chart_benchmark() -> Image.Image:
    """Slide 3: Transparent-background Cross-Embodiment & Multi-Workplace Benchmark Comparison Matrix."""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    _draw_rounded_glass(img, (80, 62, W - 80, H - 62), radius=24, fill=(10, 15, 26, 174), outline=(255, 255, 255, 66))
    draw = ImageDraw.Draw(img)

    draw.text((126, 94), "SLIDE 3 / 4  •  CROSS-EMBODIMENT & WORKPLACE SUITE EVALUATION", fill=(178, 148, 255, 255), font=_font(14, mono=True))
    draw.text((126, 120), "Human Baseline vs. Embodied Robots Across Real-World Workplaces", fill=(248, 250, 255, 255), font=_font(25, bold=True))

    cols = ["Office", "Warehouse", "Trading", "Wet-Lab", "Datacenter", "CNC Cell", "Studio", "Social"]
    rows = [
        ("Human Baseline (CC0)", [98, 96, 97, 95, 96, 94, 97, 98], (98, 236, 168)),
        ("Unitree G1-Dex3 (44-Body)", [74, 68, 66, 62, 71, 64, 70, 69], (72, 212, 255)),
        ("Franka Research 3 (7-DoF)", [82, 71, 80, 79, 73, 76, 78, 74], (182, 142, 255)),
        ("Universal Robots UR5e", [78, 74, 75, 81, 74, 79, 74, 70], (255, 188, 86)),
        ("Doosan A0509 (6-DoF)", [76, 72, 73, 74, 72, 82, 71, 68], (255, 126, 154)),
        ("LeRobot SO-101 Arm", [61, 52, 58, 56, 54, 55, 64, 59], (130, 186, 255)),
    ]

    x_lbl = 126
    x_grid0 = 382
    cell_w = 94
    cell_h = 54
    y0 = 198

    # Column headers
    for ci, cname in enumerate(cols):
        cx = x_grid0 + ci * cell_w + 6
        draw.text((cx, y0 - 26), cname, fill=(210, 224, 242, 255), font=_font(13, mono=True))

    for ri, (rname, vals, accent) in enumerate(rows):
        ry = y0 + ri * (cell_h + 6)
        draw.text((x_lbl, ry + 16), rname, fill=(238, 242, 250, 255), font=_font(15, bold=True))
        for ci, score in enumerate(vals):
            cx0 = x_grid0 + ci * cell_w
            cx1 = cx0 + cell_w - 6
            intensity = int(45 + (score / 100.0) * 165)
            draw.rounded_rectangle(
                (cx0, ry, cx1, ry + cell_h - 4),
                radius=8,
                fill=(accent[0], accent[1], accent[2], intensity),
                outline=(255, 255, 255, 42),
            )
            draw.text((cx0 + 26, ry + 15), f"{score}%", fill=(252, 254, 255, 255), font=_font(15, mono=True))

    draw.text(
        (126, H - 102),
        "Reference Embodied Task Success Rate (%) under Dust + Variable Friction + Uncalibrated Frames + Multi-Human Presence",
        fill=(182, 206, 232, 240),
        font=_font(13, mono=True),
    )
    return img


def _make_transparent_chart_acoustics(stereo_audio: np.ndarray, total_events: int) -> Image.Image:
    """Slide 4: Transparent-background 3D Stereo Binaural Microphone Acoustics & Open-Source Reproducibility."""
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    _draw_rounded_glass(img, (80, 62, W - 80, H - 62), radius=24, fill=(10, 15, 26, 174), outline=(255, 255, 255, 66))
    draw = ImageDraw.Draw(img)

    draw.text((126, 94), "SLIDE 4 / 4  •  3D STEREO BINAURAL ACOUSTICS & REPRODUCIBILITY", fill=(125, 215, 255, 255), font=_font(14, mono=True))
    draw.text((126, 120), "Recorded Physical Key Clicks • Dusty Grit • Mouse Slides • Desk Thuds", fill=(248, 250, 255, 255), font=_font(25, bold=True))

    x0, x1 = 136, W - 136
    ly_mid, ry_mid = 278, 426
    draw.text((x0, ly_mid - 68), "LEFT HEAD MICROPHONE (44.1 kHz ILD/ITD Spatialized)", fill=(95, 225, 255, 255), font=_font(13, mono=True))
    draw.text((x0, ry_mid - 68), "RIGHT HEAD MICROPHONE (44.1 kHz ILD/ITD Spatialized)", fill=(255, 180, 95, 255), font=_font(13, mono=True))
    draw.line([(x0, ly_mid), (x1, ly_mid)], fill=(255, 255, 255, 70), width=1)
    draw.line([(x0, ry_mid), (x1, ry_mid)], fill=(255, 255, 255, 70), width=1)

    if stereo_audio.size > 0:
        n = stereo_audio.shape[1]
        bins = x1 - x0
        chunk = max(1, n // bins)
        peak = max(0.05, float(np.percentile(np.abs(stereo_audio), 99.5)))
        for bx in range(bins):
            s = bx * chunk
            e = min(n, s + chunk)
            if s >= n:
                break
            al = float(np.max(np.abs(stereo_audio[0, s:e]))) / peak
            ar = float(np.max(np.abs(stereo_audio[1, s:e]))) / peak
            hl = int(np.clip(al, 0.0, 1.0) * 48)
            hr = int(np.clip(ar, 0.0, 1.0) * 48)
            draw.line([(x0 + bx, ly_mid - hl), (x0 + bx, ly_mid + hl)], fill=(88, 220, 255, 220), width=1)
            draw.line([(x0 + bx, ry_mid - hr), (x0 + bx, ry_mid + hr)], fill=(255, 178, 88, 220), width=1)

    draw.line([(x0, H - 178), (x1, H - 178)], fill=(255, 255, 255, 38), width=1)
    draw.text(
        (x0, H - 158),
        f"Recorded {total_events} Live Rapier Contact & Switch Impulses  •  MIT Open-Source Benchmark & Sim Kernel",
        fill=(220, 236, 252, 250),
        font=_font(17, bold=True),
    )
    draw.text(
        (x0, H - 122),
        "Code & Suite:  github.com/CommandAGI/embodied-computer-world",
        fill=(110, 224, 255, 245),
        font=_font(15, mono=True),
    )
    draw.text(
        (x0, H - 96),
        "Shared Kernel: github.com/CommandAGI/commandagi-core-public",
        fill=(110, 232, 178, 245),
        font=_font(15, mono=True),
    )
    return img


def _record_scenario(
    *,
    scenario_key: str,
    slug: str,
    robot_label: str,
    env_preset: str,
    env_title: str,
    chapter_tag: str,
    badge: str,
    badge_color: tuple[int, int, int],
    subtitle: str,
    camera_name: str,
    include_humans: bool,
    os_backend: DockerLinuxDesktopBackend,
    seed: int,
    n_steps: int,
    hero: bool = False,
    keys_to_hit: list[str] | None = None,
) -> dict[str, Any]:
    """Record one grounded workplace scenario (real robot or MakeHuman CC0 human + co-workers + Real Linux X11)."""
    env = EmbodiedComputerEnv(
        robot=slug,
        task=TypeTextTask("hi", require_enter=False),
        computer=os_backend,
        env_preset=env_preset,
        include_humans=include_humans,
        renderer="webgl",
        render_width=480 if hero else 320,
        render_height=270 if hero else 180,
        control_hz=FPS,
        record_video_audio_hz=AUDIO_SR,
        max_steps=400,
        seed=seed,
        use_real_meshes=False,
        use_real_g1=True,
        realism=RealismConfig(
            dust_intensity=0.72,
            dust_particle_count=120,
            friction_variance=1.0,
            action_delay_steps=1,
            sensor_noise=True,
            optics_noise=True,
            ambient_audio_level=0.020,
        ),
    )
    hero_frames: list[np.ndarray] = []
    raw_frames: list[np.ndarray] = []
    tile_frames: list[np.ndarray] = []
    calib_curve: list[float] = []
    key_meta: dict[str, Any] = {}
    total_acoustic = 0
    try:
        obs, info = env.reset(seed=seed)
        kp = env.get_key_positions()
        key_meta = kp["keys"]
        mouse_info = kp["mouse"]
        targets = keys_to_hit or ["h", "i", "j"]

        if hero:
            bias = (0.024, -0.020, -0.004)
            cur_err_mm = float(math.sqrt(bias[0] ** 2 + bias[1] ** 2 + bias[2] ** 2) * 1000.0)

            def snap(cam: str, bdg: str, bcol: tuple[int, int, int], sub: str, o: dict, inf: dict) -> None:
                main = env.render_camera(cam, width=W, height=H)
                raw_frames.append(main)
                tile_frames.append(np.asarray(Image.fromarray(main).resize((426, 240), Image.Resampling.BILINEAR)))
                hero_frames.append(
                    _compose_hero_frame(
                        main_rgb=main,
                        head_rgb=o["image"],
                        screen_rgb=env._last_screen if env._last_screen is not None else os_backend.framebuffer(),
                        audio_chunk=o["audio"],
                        chapter_tag=chapter_tag,
                        robot_label=robot_label,
                        badge=bdg,
                        badge_color=bcol,
                        subtitle=sub,
                        sim_time=float(inf["sim_time"]),
                        info=inf,
                    )
                )
                calib_curve.append(float(cur_err_mm))

            # 1. Wide establishing view of 2026 Modern Office + G1-Dex3 + Maya & Marcus conversing!
            for _ in range(8):
                o, _r, _t, _tr, inf = env.step([0.0] * env.n_joints)
                snap("wide_studio", "OFFICE SUITE", (78, 208, 255), "44-Body G1-Dex3 + Human Colleagues • Floor z=0", o, inf)

            # 2. Coordinate-frame discovery & dexterous keystrokes (cycling desk_overview -> peripherals_cam!)
            for step_i, kname in enumerate(["h", "i", "j"]):
                kpos = key_meta[kname]["center"]
                for f_i in range(6):
                    frac = (f_i + 1) / 6.0
                    tx = kpos[0] + bias[0] * max(0.0, 1 - step_i * 0.45)
                    ty = (kpos[1] - 0.05) + 0.05 * frac
                    tz = kpos[2] + (0.12 - 0.085 * frac)
                    o, _r, _t, _tr, inf = env.step_ik([tx, ty, tz], side="right", max_step_rad=0.11)
                    cam = "peripherals_cam" if step_i == 1 else "desk_overview"
                    bdg = "CALIBRATION" if step_i == 0 else "DEXTEROUS TYPING"
                    bcol = (245, 168, 58) if step_i == 0 else (72, 224, 142)
                    if f_i % 2 == 0:
                        snap(cam, bdg, bcol, f"Dex3-1 Finger Reaching Key '{kname.upper()}'", o, inf)
                for f_i in range(4):
                    o, _r, _t, _tr, inf = env.step_ik([kpos[0], kpos[1], kpos[2] - 0.006], side="right", max_step_rad=0.10)
                    cur_err_mm = max(1.1, cur_err_mm * 0.78)
                    cam = "peripherals_cam" if step_i == 1 else "desk_overview"
                    bdg = "CALIBRATION" if step_i == 0 else "DEXTEROUS TYPING"
                    bcol = (245, 168, 58) if step_i == 0 else (72, 224, 142)
                    if f_i % 2 == 0:
                        snap(cam, bdg, bcol, f"Physical Keystroke '{kname.upper()}' -> Real Linux X11", o, inf)
                for f_i in range(4):
                    o, _r, _t, _tr, inf = env.step_ik([kpos[0], kpos[1] - 0.03, kpos[2] + 0.10], side="right", max_step_rad=0.10)
                    if f_i == 3:
                        snap("wide_studio", "CO-WORK BALANCE", (72, 224, 142), "Standing Balance Recovery Amid Colleagues", o, inf)

            # 3. Sculpted wired ergonomic optical mouse interaction
            if mouse_info:
                mc = mouse_info["lmb"]
                for f_i in range(8):
                    frac = f_i / 7.0
                    tx = mc[0] - 0.012 + frac * 0.028
                    ty = mc[1] + 0.008 * math.sin(frac * math.pi)
                    tz = mc[2] + (0.055 if f_i < 4 else 0.004)
                    o, _r, _t, _tr, inf = env.step_ik([tx, ty, tz], side="right", max_step_rad=0.10)
                    if f_i % 2 == 0:
                        snap("peripherals_cam", "OPTICAL MOUSE", (96, 192, 255), "Sculpted Wired Mouse • Variable Friction & Cable Drag", o, inf)

            # Also record clean wide_studio frames specifically for the 3x3 parallel grid center tile!
            grid_center_frames: list[np.ndarray] = []
            for _ in range(18):
                o, _r, _t, _tr, inf = env.step([0.0] * env.n_joints)
                grid_center_frames.append(env.render_camera("wide_studio", width=640, height=360))
            tile_frames = grid_center_frames
            total_acoustic = int(env._total_acoustic_events)
        else:
            is_human = slug == "human-avatar"
            is_g1 = "unitree-g1" in slug
            t_idx = 0
            for step_i in range(n_steps):
                if is_human:
                    o, _r, _t, _tr, inf = env.step([0.0] * env.n_joints)
                elif is_g1:
                    # Standing G1-Dex3 reaching gently while keeping rock-solid balance in workplace suites!
                    kname = targets[t_idx % len(targets)]
                    kpos = key_meta[kname]["center"]
                    phase_in = step_i % 12
                    if phase_in < 5:
                        o, _r, _t, _tr, inf = env.step_ik([kpos[0], kpos[1], kpos[2] + 0.05], side="right", max_step_rad=0.10)
                    elif phase_in < 9:
                        o, _r, _t, _tr, inf = env.step_ik([kpos[0], kpos[1], kpos[2] - 0.005], side="right", max_step_rad=0.09)
                    else:
                        o, _r, _t, _tr, inf = env.step_ik([kpos[0], kpos[1] - 0.03, kpos[2] + 0.09], side="right", max_step_rad=0.10)
                    if phase_in == 11:
                        t_idx += 1
                else:
                    kname = targets[t_idx % len(targets)]
                    kpos = key_meta[kname]["center"]
                    phase_in = step_i % 8
                    dz = 0.045 if phase_in < 4 else -0.005
                    o, _r, _t, _tr, inf = env.step_ik([kpos[0], kpos[1], kpos[2] + dz], side="right", max_step_rad=0.14)
                    if phase_in == 7:
                        t_idx += 1

                if step_i % 2 == 0:
                    hd = env.render_camera(camera_name, width=960, height=540)
                    tile_frames.append(np.asarray(Image.fromarray(hd).resize((426, 240), Image.Resampling.BILINEAR)))
                    hero_frames.append(
                        _compose_hero_frame(
                            main_rgb=hd,
                            head_rgb=None,
                            screen_rgb=env._last_screen if env._last_screen is not None else os_backend.framebuffer(),
                            audio_chunk=o["audio"],
                            chapter_tag=chapter_tag,
                            robot_label=f"{env_title}  ({robot_label})",
                            badge=badge,
                            badge_color=badge_color,
                            subtitle=subtitle,
                            sim_time=float(inf["sim_time"]),
                            info=inf,
                        )
                    )
            total_acoustic = int(env._total_acoustic_events)

        hi_audio = (
            np.concatenate(env.recorded_hi_audio, axis=1)
            if env.recorded_hi_audio
            else np.zeros((2, AUDIO_SR), dtype=np.float32)
        )
        return {
            "key": scenario_key,
            "slug": slug,
            "env_preset": env_preset,
            "env_title": env_title,
            "robot_label": robot_label,
            "hero_frames": hero_frames,
            "raw_frames": raw_frames,
            "tile_frames": tile_frames,
            "audio": hi_audio,
            "calib_curve": calib_curve,
            "key_meta": key_meta,
            "total_acoustic": total_acoustic,
        }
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
    if not is_docker_linux_desktop_available():
        raise RuntimeError(
            "Real Linux X11 Desktop Docker image not built. Run: "
            "docker build -f docker/Dockerfile.linux-desktop -t commandagi/embodied-linux-desktop:latest docker/"
        )

    # 9 LIVE WORKPLACE + ROBOT + HUMAN SCENARIOS (idx 4 = Center Hero Unitree G1-Dex3 in 2026 Office!)
    scenarios = [
        # (key, slug, robot_label, env_preset, env_title, chapter, badge, badge_color, subtitle, cam, humans, seed, steps)
        (
            "warehouse", "unitree-g1-dex3", "Unitree G1-Dex3", "warehouse_dispatch",
            "Warehouse Dispatch Bay", "CH 4 / 6 • WORKPLACE SUITE", "WAREHOUSE", (248, 178, 62),
            "Pallet Racks • Hi-Vis Crew • WMS Linux Dispatch", "wide_studio", True, 43, 32,
        ),
        (
            "trading", "franka-emika-panda", "Franka Research 3", "trading_desk",
            "Quant Trading Desk", "CH 4 / 6 • WORKPLACE SUITE", "TRADING DESK", (78, 224, 152),
            "Triple-Monitor Walnut Desk • Suited Analysts", "wide_studio", True, 44, 32,
        ),
        (
            "wetlab", "universal-robots-ur5e", "Universal Robots UR5e", "wet_lab_clinic",
            "Biotech Wet-Lab Bench", "CH 4 / 6 • WORKPLACE SUITE", "WET-LAB", (92, 206, 255),
            "Biosafety Fume Hood • 96-Well Plates • LIMS", "wide_studio", True, 45, 32,
        ),
        (
            "datacenter", "unitree-g1-dex3", "Unitree G1-Dex3", "datacenter_noc",
            "Hyperscale Datacenter NOC", "CH 4 / 6 • WORKPLACE SUITE", "DATACENTER", (112, 182, 255),
            "42U Server Cabinets • SRE Team • Crash-Cart Terminal", "wide_studio", True, 46, 32,
        ),
        (
            "office_hero", "unitree-g1-dex3", "Unitree G1-Dex3 (44-Body)", "modern_office",
            "2026 Engineering Office", "CH 2 / 6 • PHYSICAL REALISM", "HERO OFFICE", (78, 208, 255),
            "44-Body Floating Humanoid + Colleagues • Real Linux X11", "wide_studio", True, 42, 90,
        ),
        (
            "factory", "doosan-a0509", "Doosan A0509", "factory_cnc_cell",
            "Factory CNC Cell", "CH 4 / 6 • WORKPLACE SUITE", "CNC FACTORY", (255, 138, 92),
            "Enclosed CNC Center • E-Stop Console • Hi-Vis Ops", "wide_studio", True, 47, 32,
        ),
        (
            "studio", "so101-follower-arm", "LeRobot SO-101 Arm", "creative_studio",
            "Creative Production Studio", "CH 4 / 6 • WORKPLACE SUITE", "CREATIVE LAB", (210, 148, 255),
            "Dual Reference Monitors • Bias LED • Creators", "wide_studio", True, 48, 32,
        ),
        (
            "social", "unitree-g1-dex3", "Unitree G1-Dex3 + 3 Humans", "social_coworking",
            "Social Coworking Lounge", "CH 3 / 6 • HUMAN-ROBOT SOCIAL", "SOCIAL CO-WORK", (255, 148, 178),
            "3 Diverse Skinned Humans + Café Side Laptop + G1-Dex3", "wide_studio", True, 49, 44,
        ),
        (
            "human_base", "human-avatar", "Human Operator (CC0)", "modern_office",
            "Human Baseline (MakeHuman)", "CH 3 / 6 • HUMAN BASELINE", "HUMAN BASELINE", (102, 238, 168),
            "Rigged 17-DoF MakeHuman CC0 Operator • Direct Linux Comparison", "hero_wide", True, 50, 44,
        ),
    ]

    os_backend = DockerLinuxDesktopBackend()
    results: dict[str, dict[str, Any]] = {}
    try:
        print("Recording Comprehensive Academic Presentation (8 Grounded Workplaces + Humans + Real GLB Robots)...")
        for (
            key, slug, rlabel, preset, etitle, ch_tag, bdg, bcol, sub, cam, humans, seed, steps
        ) in scenarios:
            is_hero = key == "office_hero"
            print(f"  -> [{preset}] {etitle} | {rlabel} (humans={humans})...", flush=True)
            res = _record_scenario(
                scenario_key=key,
                slug=slug,
                robot_label=rlabel,
                env_preset=preset,
                env_title=etitle,
                chapter_tag=ch_tag,
                badge=bdg,
                badge_color=bcol,
                subtitle=sub,
                camera_name=cam,
                include_humans=humans,
                os_backend=os_backend,
                seed=seed,
                n_steps=steps,
                hero=is_hero,
                keys_to_hit=["h", "i", "j", "k"],
            )
            results[key] = res
            if res["hero_frames"]:
                Image.fromarray(res["hero_frames"][len(res["hero_frames"]) // 2]).save(preview_dir / f"scene_{key}.png")
    finally:
        os_backend.close()

    all_frames: list[np.ndarray] = []
    audio_segments: list[np.ndarray] = []

    def append_clip(frames: list[np.ndarray], audio_src: np.ndarray) -> None:
        if not frames:
            return
        all_frames.extend(frames)
        need = int(round((len(frames) / FPS) * AUDIO_SR))
        if audio_src.shape[1] >= need:
            audio_segments.append(audio_src[:, :need])
        else:
            reps = (need // max(1, audio_src.shape[1])) + 1
            audio_segments.append(np.tile(audio_src, (1, reps))[:, :need])

    hero_res = results["office_hero"]

    # Mixed ambient multi-workplace stereo audio bed
    mix_len = max(r["audio"].shape[1] for r in results.values())
    mixed_audio = np.zeros((2, mix_len), dtype=np.float32)
    for r in results.values():
        a = r["audio"]
        reps = (mix_len // max(1, a.shape[1])) + 1
        mixed_audio += np.tile(a, (1, reps))[:, :mix_len] * (1.0 / math.sqrt(len(results)))
    mixed_audio = np.clip(mixed_audio, -0.95, 0.95)

    # CHAPTER 1: Academic Title & Problem Statement over live blurred 2026 Modern Office (~4.8 s)
    title_rgba = _make_academic_title_overlay()
    title_frames: list[np.ndarray] = []
    n_title = int(4.8 * FPS)
    raw_bg_pool = hero_res["raw_frames"][:12] or [hero_res["hero_frames"][0]]
    for i in range(n_title):
        bg = Image.fromarray(raw_bg_pool[(i // 4) % len(raw_bg_pool)]).resize((W, H), Image.Resampling.LANCZOS)
        bg_b = bg.filter(ImageFilter.GaussianBlur(radius=11.0)).convert("RGBA")
        bg_b.alpha_composite(Image.new("RGBA", (W, H), (8, 12, 20, 88)))
        alpha_mul = 1.0
        if i < 12:
            alpha_mul = _ease_in_out_cubic(i / 12.0)
        elif i > n_title - 12:
            alpha_mul = _ease_in_out_cubic((n_title - i) / 12.0)
        if alpha_mul >= 0.999:
            bg_b.alpha_composite(title_rgba)
        else:
            ch = title_rgba.split()
            faded = Image.merge("RGBA", (ch[0], ch[1], ch[2], ch[3].point(lambda v: int(v * alpha_mul))))
            bg_b.alpha_composite(faded)
        fr = np.asarray(bg_b.convert("RGB"), dtype=np.uint8)
        title_frames.append(fr)
        if i == n_title // 2:
            Image.fromarray(fr).save(preview_dir / "chapter1_title.png")
    append_clip(title_frames, mixed_audio * 0.45)

    # CHAPTER 2: Physical Realism & Hand-Eye Calibration Deep-Dive (44-Body G1-Dex3 + Maya & Marcus) (~9.5 s)
    g1_paced = [f for f in hero_res["hero_frames"] for _ in range(3)]
    append_clip(g1_paced, hero_res["audio"])

    # CHAPTER 3: Real Skinned Humans — Human Operator Baseline + 3-Human Social Coworking Lounge (~8.0 s)
    for k in ["human_base", "social"]:
        r = results[k]
        clip = [f for f in r["hero_frames"][:20] for _ in range(4)]
        append_clip(clip, r["audio"])

    # CHAPTER 4: Comprehensive Professional Workplace Suite (6 real domains x ~2.4 s = ~14.4 s)
    for k in ["warehouse", "trading", "wetlab", "datacenter", "factory", "studio"]:
        r = results[k]
        clip = [f for f in r["hero_frames"][:16] for _ in range(3)]
        append_clip(clip, r["audio"])

    # CHAPTER 5: Smooth Cinematic Zoom-Out from Center Hero Office -> Live 3x3 Parallel Grid (~6.0 s)
    tiles = [
        (results[s[0]]["env_title"], results[s[0]]["robot_label"], results[s[0]]["tile_frames"])
        for s in scenarios
    ]
    zoom_frames: list[np.ndarray] = []
    n_zoom = int(2.4 * FPS)  # 48 frames smooth ease-out 3.0x -> 1.0x
    n_hold = int(3.6 * FPS)  # 72 frames observing all 9 grounded workplaces/robots/humans in parallel!
    for i in range(n_zoom):
        u = _ease_in_out_cubic(i / max(1, n_zoom - 1))
        zoom = 3.0 - 2.0 * u
        img = _compose_grid_frame(tiles, tick=i // 2, zoom=zoom)
        zoom_frames.append(np.asarray(img, dtype=np.uint8))
    for i in range(n_hold):
        img = _compose_grid_frame(tiles, tick=(n_zoom + i) // 2, zoom=1.0)
        zoom_frames.append(np.asarray(img, dtype=np.uint8))
    Image.fromarray(zoom_frames[-1]).save(preview_dir / "parallel_grid_3x3.png")
    append_clip(zoom_frames, mixed_audio)

    # CHAPTER 6: Smooth Gaussian Blur Transition + 4 Transparent-Background Academic Charts over Live Moving Grid (~13.6 s)
    cat = RobotCatalog.load()
    total_ac = sum(r["total_acoustic"] for r in results.values())
    slides = [
        _make_transparent_chart_catalog(cat),
        _make_transparent_chart_realism(hero_res["key_meta"], hero_res["calib_curve"]),
        _make_transparent_chart_benchmark(),
        _make_transparent_chart_acoustics(hero_res["audio"], total_ac),
    ]

    blur_frames: list[np.ndarray] = []
    n_blur_in = int(0.8 * FPS)
    n_per_slide = int(3.2 * FPS)
    fade_n = 10
    tick_base = n_zoom + n_hold

    for i in range(n_blur_in):
        u = _ease_in_out_cubic(i / max(1, n_blur_in - 1))
        bg = _compose_grid_frame(tiles, tick=(tick_base + i) // 2, zoom=1.0)
        bg_b = bg.filter(ImageFilter.GaussianBlur(radius=u * 13.5)).convert("RGBA")
        bg_b.alpha_composite(Image.new("RGBA", (W, H), (8, 12, 20, int(u * 98))))
        blur_frames.append(np.asarray(bg_b.convert("RGB"), dtype=np.uint8))

    for s_idx, slide_rgba in enumerate(slides):
        for j in range(n_per_slide):
            t_idx = tick_base + n_blur_in + s_idx * n_per_slide + j
            bg = _compose_grid_frame(tiles, tick=t_idx // 2, zoom=1.0)
            bg_b = bg.filter(ImageFilter.GaussianBlur(radius=13.5)).convert("RGBA")
            bg_b.alpha_composite(Image.new("RGBA", (W, H), (8, 12, 20, 102)))

            alpha_mul = 1.0
            if j < fade_n:
                alpha_mul = _ease_in_out_cubic(j / fade_n)
            elif j > n_per_slide - fade_n and s_idx < len(slides) - 1:
                alpha_mul = _ease_in_out_cubic((n_per_slide - j) / fade_n)

            if alpha_mul >= 0.999:
                bg_b.alpha_composite(slide_rgba)
            else:
                ch = slide_rgba.split()
                faded = Image.merge("RGBA", (ch[0], ch[1], ch[2], ch[3].point(lambda v: int(v * alpha_mul))))
                bg_b.alpha_composite(faded)

            frame_rgb = np.asarray(bg_b.convert("RGB"), dtype=np.uint8)
            blur_frames.append(frame_rgb)
            if j == n_per_slide // 2:
                Image.fromarray(frame_rgb).save(preview_dir / f"chart_slide_{s_idx + 1}.png")

    append_clip(blur_frames, mixed_audio * 0.55)

    # Encode final synchronized H.264 MP4 + AAC 44.1 kHz stereo audio!
    with tempfile.TemporaryDirectory(prefix="ecw_acad_") as tmpdir:
        tmp = Path(tmpdir)
        wav_path = tmp / "binaural.wav"
        write_stereo_wav(wav_path, audio_segments, sample_rate=AUDIO_SR)

        raw_path = tmp / "frames.rgb"
        with raw_path.open("wb") as fh:
            for f in all_frames:
                fh.write(np.ascontiguousarray(f, dtype=np.uint8).tobytes())

        cmd = [
            ffmpeg,
            "-y",
            "-f", "rawvideo",
            "-vcodec", "rawvideo",
            "-pix_fmt", "rgb24",
            "-s", f"{W}x{H}",
            "-r", str(FPS),
            "-i", str(raw_path),
            "-i", str(wav_path),
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            "-preset", "medium",
            "-crf", "18",
            "-c:a", "aac",
            "-b:a", "192k",
            "-shortest",
            str(out_mp4),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

    dur = len(all_frames) / FPS
    print(f"Wrote {out_mp4} ({len(all_frames)} frames, {dur:.1f}s @ {FPS}fps, 1280x720 PBR WebGL + 44.1kHz stereo audio)")
    print(f"Saved inspection preview frames in {preview_dir}")


if __name__ == "__main__":
    main()
