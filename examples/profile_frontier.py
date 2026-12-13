"""Collect matched state-only Pareto measurements. Run from the repository root."""

import csv
import json
from pathlib import Path

from PIL import Image, ImageDraw

from embodied_computer_world import benchmark_pareto_curve

ROOT = Path("benchmarks/results")


def plot(runs):
    image = Image.new("RGB", (1100, 460), "#102130")
    draw = ImageDraw.Draw(image)
    for col, key, xkey, title in [
        (0, "tiers", "tip_pos_rmse_mm", "Tip RMSE (mm) vs reference"),
        (1, "parallel_scaling", "num_envs", "Workers on rl_fast"),
    ]:
        x0 = 80 + col * 535
        rows = [r for run in runs for r in (run[key].values() if col == 0 else run[key])]
        xmax = max(1e-6, max(r[xkey] for r in rows))
        ymax = max(r["steps_per_sec"] for r in rows)
        draw.text((x0, 20), title, font_size=21)
        for i in range(5):
            y = 385 - i * 75
            draw.line((x0, y, x0 + 435, y), "#374559")
            draw.text((x0 - 57, y - 7), f"{ymax * i / 4:.1f}", font_size=14)
            draw.text((x0 + 108 * i, 400), f"{xmax * i / 4:.2f}", font_size=14)
        for r in rows:
            x = x0 + r[xkey] * 430 / xmax
            y = 385 - r["steps_per_sec"] * 300 / ymax
            color = {
                "rl_fast": "#ffa654",
                "standard": "#75c8fc",
                "high_fidelity": "#e188cc",
                "reference_audit": "#4addb1",
            }[r["profile"]]
            draw.ellipse((x - 5, y - 5, x + 5, y + 5), fill=color)
        draw.text((x0, 54), "Aggregate steps/s", font_size=14)
    for i, (label, color) in enumerate(zip(runs[0]["tiers"], ["#ffa654", "#75c8fc", "#e188cc", "#4addb1"])):
        draw.text((70 + i * 130, 430), label, fill=color, font_size=14)
    image.save(ROOT / "throughput.jpg", quality=96)


def main():
    ROOT.mkdir(parents=True, exist_ok=True)
    runs = []
    for seed in (7, 42, 103):
        runs.append(
            benchmark_pareto_curve(
                seed=seed,
                steps=60,
                parallel_workers=(1, 2, 4, 8),
                tiers=("rl_fast", "standard", "high_fidelity", "reference_audit"),
                headless=True,
            )
        )
        (ROOT / "pareto.json").write_text(json.dumps(runs, indent=2))
    for key in ("tiers", "parallel_scaling"):
        rows = [
            dict(seed=run["config"]["seed"], **r)
            for run in runs
            for r in (run[key].values() if key == "tiers" else run[key])
        ]
        with (ROOT / f"{key}.csv").open("w", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=rows[0], lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows)
    plot(runs)


if __name__ == "__main__":
    main()
