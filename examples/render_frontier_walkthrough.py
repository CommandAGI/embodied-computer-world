"""20 Hz simulator reel. Use --offline-preview to explicitly select the built-in desktop and CPU rasterizer."""

import argparse
import json
import subprocess
import wave
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from embodied_computer_world import WORKPLACE_PRESETS, EmbodiedComputerEnv
from embodied_computer_world.benchmarks import WrittenExamEvaluator
from embodied_computer_world.demo_policy import WorkplaceController
from embodied_computer_world.tasks import TypeTextTask

FPS, RATE = 20, 24000
PLANS = {
    "trading_desk": "type_and_drag",
    "creative_studio": "type_and_drag",
    "wet_lab_clinic": "type_and_drag",
    "modern_office": "type_and_drag",
    "factory_cnc_cell": "type_and_drag",
    "piano_conservatory": "strike",
    "written_exam_hall": "draw",
    "electronics_workbench": "press_switch",
    "everyday_manipulation": "cabinet",
}
JOBS = [(p, PLANS.get(p, "computer")) for p in WORKPLACE_PRESETS]
JOBS.insert(6, ("wet_lab_clinic", "weigh"))


def capture(args):
    root, preview, (preset, method) = args
    folder = root / (preset + "-" + method)
    folder.mkdir(exist_ok=True, parents=True)
    (folder / "steps.json").unlink(missing_ok=True)
    arm = method in ("type_and_drag", "draw", "weigh", "press_switch")
    robot = "franka-research-3" if arm else "unitree-g1"
    width = 640 if preview else 1280
    timeline, audio = [], []
    with EmbodiedComputerEnv(
        robot=robot,
        task=TypeTextTask("hi" if arm else "h", require_enter=False),
        typing_probes=method == "type_and_drag",
        env_preset=preset,
        include_humans=method in ("computer", "type_and_drag"),
        computer="linux"
        if (method in ("computer", "type_and_drag") or preset == "wet_lab_clinic") and not preview
        else None,
        lab_station="lims" if method == "type_and_drag" else "balance",
        drafting_guide=method == "draw",
        renderer="software" if preview else "webgl",
        camera="hero_cam",
        render_width=width,
        render_height=width * 9 // 16,
        max_steps=600,
        audio_sample_rate=RATE,
    ) as env:
        if not env.real_body_robot:
            raise RuntimeError(f"Missing robot device for {robot}")
        controller = WorkplaceController(env, *env.reset(seed=42))

        screen = env.monitor_frame()

        def sequence():
            yield from getattr(controller, method)()
            if method == "draw":
                yield from controller.erase()
            if method == "press_switch":
                env.camera = "hero_cam"
                yield from controller.turn_screw()

        for index, (phase, obs, info) in enumerate(sequence()):
            # Cuts occur between consecutive simulation ticks.
            if method == "draw" and index == 15:
                env.camera = "draft_detail"
            if method == "draw" and phase == "Approach eraser":
                env.camera = "erase_detail"
            if method == "draw" and phase == "Touch paper":
                env.camera = "draft_detail"
            if method == "press_switch" and index == 14:
                env.camera = "switch_detail"
            if method == "press_switch" and phase == "Align jaws":
                env.camera = "driver_detail"
            if method == "weigh" and index == 38:
                env.camera = "balance_detail"
            if method == "strike" and index == 12:
                env.camera = "piano_detail"
            if not info["causality_report"]["ok"]:
                raise RuntimeError((preset, index, info["causality_report"]["violations"][:1]))
            m = info["domain_telemetry"]["mechanisms"]
            frame = Image.fromarray(obs["image"])
            if method in ("type_and_drag", "computer"):
                # Magnify a crop of the exact monitor input for this tick.
                display = Image.fromarray(screen)
                if preview:
                    patch = display.crop((7, 22, 110, 76)).resize((154, 81), Image.Resampling.LANCZOS)
                else:
                    patch = display.copy()
                    patch.thumbnail((384, 216))
                frame.paste(patch, (10, 10))
                screen = env.monitor_frame()
            row = {
                "time": info["sim_time"],
                "phase": phase,
                "robot": robot,
                "events": info["peripheral_events"],
                "ee": info["ee_pos"],
                "linked": info["causality_report"]["linked"],
                "unattributed": info["causality_report"]["unattributed"],
            }
            if method == "draw":
                page = env.get_paper_rgb()
                result = WrittenExamEvaluator().evaluate(
                    {"page_rgb": page}, {"target_kind": "line", "target_angle_deg": 0, "min_ink_pixels": 20}
                )
                row.update(
                    erasures=m["exam"]["totalErasures"],
                    score=result.score,
                    ink=result.details.get("roi_ink_pixels", 0),
                )
                patch = Image.fromarray(page).crop((0, 142, 280, 229))
                frame.paste(patch, (width - 290, 10))
            if method == "weigh":
                row.update(mg=m["lab"]["readingMg"], settled=m["lab"]["settled"])
            if method == "strike":
                row.update(
                    strikes=[
                        (e["midi"], e["velocityMps"], e["displacementM"])
                        for e in info["acoustic_events"]
                        if e["kind"] == "piano_note"
                    ],
                    notes=[e["midi"] for e in info["acoustic_events"] if e["kind"] == "piano_note"],
                    pressed=m["piano"]["pressedNotes"],
                )
            if method == "press_switch":
                row.update(
                    turns=m["electronics"]["rotations"], current=m["electronics"]["ledStates"][0]["currentMa"]
                )
            if method == "cabinet":
                d = m["everyday"]
                row.update(
                    door=d["doorAngleRad"], drawer=d["drawerExtensionM"], light=d["roomLightIntensity"]
                )
            frame.save(folder / f"{index:04}.jpg", quality=94)
            timeline.append(row)
            audio.append(obs["audio"].T)
    if not np.allclose(np.diff([r["time"] for r in timeline]), 1 / FPS, atol=0.0001):
        raise ValueError("Simulation and movie clocks disagree")
    np.save(folder / "audio.npy", np.concatenate(audio))
    (folder / "steps.json").write_text(json.dumps(timeline))
    print(folder, len(timeline), flush=True)
    return folder


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--offline-preview", action="store_true")
    parser.add_argument("--jobs", type=int, default=3)
    parser.add_argument("--reuse", action="store_true")
    args = parser.parse_args()
    preview = args.offline_preview
    root = Path("preview_frames") / ("cpu-live" if preview else "linux-live")
    folders = [root / (p + "-" + m) for p, m in JOBS]
    todo = [
        (root, preview, job)
        for job, f in zip(JOBS, folders)
        if not args.reuse or not (f / "steps.json").exists()
    ]
    with ProcessPoolExecutor(args.jobs) as pool:
        list(pool.map(capture, todo))
    compose(root, folders, preview)


def font(size):
    for path in (
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default(size=size)


def caption(row):
    if "pressed" in row:
        return "Keys down   " + ("  ".join(map(str, row["pressed"])) or "none")
    if "current" in row:
        return f"LED   {row['current']:.2f} mA     Screw   {row['turns']:.2f} turns"
    if "mg" in row:
        return f"{row['mg']:,.1f} mg    " + ("settled" if row["settled"] else "settling")
    if "ink" in row:
        if row["erasures"]:
            return f"Rub contacts removing graphite    {row['erasures']}    Line score {row['score']:.2f}"
        return f"Paper RGB    {row['ink']} ink pixels    Line score {row['score']:.2f}"
    if "door" in row:
        return f"Drawer {row['drawer'] * 1000:.0f} mm    Door {np.degrees(row['door']):.1f}°    Light {'on' if row['light'] else 'off'}"
    return "   ".join(e.get("key", e["type"]) for e in row["events"][:4]) or row["phase"]


def compose(root, folders, preview):
    timelines = [json.loads((f / "steps.json").read_text()) for f in folders]
    runs = json.loads(Path("benchmarks/results/pareto.json").read_text())
    results = json.loads(Path("benchmarks/results/transfer.json").read_text())
    report = []
    for job, rows, clip in zip(JOBS, timelines, folders):
        events = [e for row in rows for e in row["events"]]
        buttons, drag = set(), 0
        for e in events:
            if e["type"] == "mouse_down":
                buttons.add(e["button"])
            elif e["type"] == "mouse_up":
                buttons.discard(e["button"])
            elif buttons and e["type"] == "mouse_move":
                drag += 1
        audio = np.load(clip / "audio.npy")
        assert audio.shape == (len(rows) * RATE // FPS, 2) and np.isfinite(audio).all()
        report.append(
            {
                "preset": job[0],
                "method": job[1],
                "robot": rows[0]["robot"],
                "frames": len(rows),
                "audio_peak": float(np.max(np.abs(audio))),
                "keys": [e["key"] for e in events if e["type"] == "key_down"],
                "drag_events": drag,
                "strikes": [s for row in rows for s in row.get("strikes", [])],
                "notes": [note for row in rows for note in row.get("notes", [])],
                "ranges": {
                    k: [min(row[k] for row in rows), max(row[k] for row in rows)]
                    for k in ("erasures", "score", "ink", "turns", "current", "light", "door", "drawer", "mg")
                    if k in rows[0]
                },
                "final": rows[-1],
            }
        )
    Path("benchmarks/results/rollouts.json").write_text(
        json.dumps({"preview": preview, "seed": 42, "fps": FPS, "rate": RATE, "clips": report}, indent=2)
        + "\n"
    )
    title = font(31)
    small = font(21)
    size = (1280, 720)
    wav = root / "mix.wav"
    movie = root / "silent.mp4"
    clips = [np.load(f / "audio.npy") for f in folders]
    label = "CPU PREVIEW    /    BUILT-IN DESKTOP" if preview else "WEBGL    /    LINUX"

    def source(i, j):
        with Image.open(folders[i] / f"{j:04}.jpg") as im:
            return im.resize(size, Image.Resampling.LANCZOS)

    with subprocess.Popen(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            "1280x720",
            "-r",
            str(FPS),
            "-i",
            "-",
            "-vcodec",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "17",
            "-pix_fmt",
            "yuv420p",
            str(movie),
        ],
        stdin=subprocess.PIPE,
    ) as process:
        for i, rows in enumerate(timelines):
            for j, row in enumerate(rows):
                im = source(i, j)
                d = ImageDraw.Draw(im, "RGBA")
                d.rectangle((0, 630, 1280, 720), (9, 24, 36, 235))
                d.rectangle((0, 716, 1280 * (j + 1) / len(rows), 720), "#71d8be")
                name = JOBS[i][0].replace("_", " ").title()
                d.text((30, 640), f"{i + 1:02}    {name}", font=title)
                d.text((30, 681), f"{row['robot']}   /   {row['phase']}", font=small, fill="#9cc3db")
                d.text((1250, 644), label, font=small, anchor="ra", fill="#a4b7c6")
                d.text((1250, 680), caption(row), font=small, anchor="ra", fill="#80e0bf")
                process.stdin.write(im.tobytes())
        # Simultaneous, equal-time samples of nine independent runs.
        indices = [0, 1, 2, 3, 13, 7, 8, 6, 11]
        count = min(95, min(len(timelines[i]) for i in indices))
        clips.append(np.mean([clips[i][-count * RATE // FPS :] for i in indices], axis=0))
        for j in range(count):
            grid = Image.new("RGB", size)
            for k, i in enumerate(indices):
                tile = source(i, len(timelines[i]) - count + j).resize((424, 238))
                grid.paste(tile, (k % 3 * 427 + 1, k // 3 * 240 + 1))
            t = min(1, j / 16)
            w = int(426 + 854 * t * t * (3 - 2 * t))
            h = int(w * 9 / 16)
            im = grid.crop(((1280 - w) // 2, (720 - h) // 2, (1280 + w) // 2, (720 + h) // 2)).resize(size)
            if j >= 19:
                im = im.filter(ImageFilter.GaussianBlur(min(9, j - 19)))
                d = ImageDraw.Draw(im, "RGBA")
                d.rounded_rectangle((62, 65, 1218, 650), radius=24, fill=(6, 22, 35, 227))
                d.text((110, 105), "State-only throughput and trajectory error", font=title)
                for n, name in enumerate(runs[0]["tiers"]):
                    sps, mm = [
                        np.mean([r["tiers"][name][metric] for r in runs])
                        for metric in ("steps_per_sec", "tip_pos_rmse_mm")
                    ]
                    y = 195 + n * 61
                    d.text((110, y), name, font=small)
                    d.rectangle((320, y, 320 + sps * 2, y + 22), fill="#68c9b7")
                    d.text((770, y), f"{sps:.1f} steps/s      {mm:.1f} mm tip RMSE", font=small)
                d.text(
                    (110, 449),
                    "Three seeds   /   60 steps per tier   /   reference_audit baseline",
                    font=small,
                    fill="#97b8cb",
                )
                d.text((110, 507), "Space bar transfer    /    clean press and release", font=title)
                for n, key in enumerate(("held_out_environments", "held_out_robots")):
                    trials = [r for r in results[key] if "success" in r]
                    d.text(
                        (110 + 510 * n, 568),
                        f"{key.replace('_', ' ') if n == 0 else 'reduced robot models'}     {sum(r['success'] for r in trials)} / {len(trials)} tested",
                        font=small,
                        fill="#84e6c7",
                    )
            process.stdin.write(im.tobytes())
        process.stdin.close()
        if process.wait():
            raise RuntimeError("Video encode failed")
    with wave.open(str(wav), "wb") as out:
        out.setparams((2, 2, RATE, 0, "NONE", "NONE"))
        out.writeframes((np.concatenate(clips) * 32767).astype("<i2").tobytes())
    destination = Path("walkthrough-preview.mp4" if preview else "walkthrough.mp4")
    subprocess.run(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-i",
            str(movie),
            "-i",
            str(wav),
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            str(destination),
        ],
        check=True,
    )


if __name__ == "__main__":
    main()
