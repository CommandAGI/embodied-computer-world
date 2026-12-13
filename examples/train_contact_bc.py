"""Multi-seed proprioceptive BC transfer evaluation for a clean space-bar press and release.

Trains a Gaussian kernel ridge policy from LeRobot state/action pairs recorded on
`franka-emika-panda` (native `franka-research-3` GLB physics) in `modern_office`.
State is EE translation relative to the calibrated space key plus elapsed phase;
actions are Cartesian servo offsets in metres.

Evaluates across 3 distinct seeds (`[88, 101, 202]`) on:
  - In-distribution validation (`modern_office`)
  - All 5 held-out desktop environments (`BENCHMARK_SPLITS["held_out_environments"]`)
  - Held-out reduced robot models (`BENCHMARK_SPLITS["held_out_robots"]`)
  - Locally available native GLB device-backed robots (explicitly flagging
    `native_device: true` vs `native_device: false`, and separating the
    in-distribution `franka-research-3` alias control from held-out native
    cross-embodiment robots).

Scoring uses strict physical peripheral events and causality audits:
success requires exactly one `space` press and one `space` release with zero
collateral keys and `causality_report["ok"] is True`.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import numpy as np
import pyarrow.parquet as pq
from commandagi.lerobot import EpisodeRecorder

from embodied_computer_world import EmbodiedComputerEnv
from embodied_computer_world.benchmarks import BENCHMARK_SPLITS

DATA = Path("episodes/space")
OUT = Path("benchmarks/results")
N = 42
ROBOT = "franka-emika-panda"
TRAIN_ENV = "modern_office"
TRAIN_NATIVE_ALIAS = "franka-research-3"
DEMO_SEEDS = (7, 42, 103)
EVAL_SEEDS = (88, 101, 202)

# Curated locally-available native GLB device-backed robots spanning industrial
# 6/7-DoF arms, compact tabletop arms, dual-arm assistant, and floating humanoid.
NATIVE_GLB_CANDIDATES = (
    "franka-research-3",
    "universal-robots-ur5e",
    "universal-robots-ur7e",
    "ufactory-xarm6",
    "ufactory-lite6",
    "doosan-a0509",
    "so101-follower-arm",
    "unitree-z1",
    "commandagi-deskassistant-002",
    "unitree-g1",
)

DEFAULT_DEVICES_DIRS = (
    os.environ.get("ECW_COMMANDAGI_DEVICES_DIR"),
    "/Users/jacob/Code/commandagi/working/home+user-commandagi+global/devices",
)


def find_local_devices_root() -> Path | None:
    """Locate the local CommandAGI devices directory matching sim_host/device_loader.mjs."""
    for raw in DEFAULT_DEVICES_DIRS:
        if not raw:
            continue
        p = Path(raw)
        if p.is_dir():
            return p
    return None


def discover_local_native_robots(devices_root: Path | None) -> list[str]:
    """Return candidate slugs whose local CommandAGI definition.tsx + GLB exist on disk."""
    if devices_root is None:
        return []
    available: list[str] = []
    for slug in NATIVE_GLB_CANDIDATES:
        check_slugs = ("unitree-g1-dex3", "unitree-g1") if slug == "unitree-g1" else (slug,)
        found = False
        for cand in check_slugs:
            dev_dir = devices_root / cand
            assets_dir = dev_dir / "assets"
            if (dev_dir / "definition.tsx").is_file() and assets_dir.is_dir() and any(assets_dir.glob("*.glb")):
                if slug == "unitree-g1":
                    # Floating G1 requires walk.onnx locomotion policy in either g1-dex3 or g1.
                    if not (
                        (dev_dir / "policies" / "walk.onnx").is_file()
                        or (devices_root / "unitree-g1" / "policies" / "walk.onnx").is_file()
                    ):
                        continue
                found = True
                break
        if found:
            available.append(slug)
    return available


def kernel(x: np.ndarray, y: np.ndarray) -> np.ndarray:
    distances = (x[:, None, :] - y[None, :, :]) / [0.4, 0.4, 0.6, 0.021]
    return np.exp(-0.5 * np.sum(distances**2, axis=-1))


def rollout(
    robot: str,
    preset: str,
    seed: int,
    *,
    recorder: EpisodeRecorder | None = None,
    model: dict[str, np.ndarray] | None = None,
    require_native_device: bool = False,
) -> dict[str, Any]:
    held_out_envs = set(BENCHMARK_SPLITS["held_out_environments"])
    with EmbodiedComputerEnv(robot=robot, env_preset=preset, seed=seed, render_mode=None) as env:
        obs, info = env.reset(seed=seed)
        native_device = bool(env.real_body_robot)
        if require_native_device and not native_device:
            raise RuntimeError(
                f"Expected native GLB device-backed physics for {robot!r}, "
                "but environment fell back to a reduced robot model."
            )
        target = np.array(env.get_key_positions()["keys"]["space"]["center"])
        keys: list[str] = []
        released: list[str] = []
        min_ee_dist_m = float(np.linalg.norm(obs["ee_pos"] - target))
        if recorder:
            recorder.start_episode()
        for t in range(N):
            state = np.r_[obs["ee_pos"] - target, t / N]
            if model is None:
                goal = np.array([0.0, 0.0, 0.060 if t < 19 or t > 27 else -0.003])
                action = goal - state[:3]
                norm = np.linalg.norm(action)
                action *= min(1.0, 0.20 / max(norm, 1.0e-9))
            else:
                action = (kernel(state[None], model["states"]) @ model["weights"])[0] - state[:3]
            obs, _, _, _, info = env.step_ik(obs["ee_pos"] + action, tool_axis=[0, 0, 1])
            dist = float(np.linalg.norm(obs["ee_pos"] - target))
            if dist < min_ee_dist_m:
                min_ee_dist_m = dist
            for event in info["peripheral_events"]:
                if event["type"] == "key_down":
                    keys.append(event["key"])
                if event["type"] == "key_up":
                    released.append(event["key"])
            if recorder:
                recorder.add(state, action, reward=float("space" in info["pressed_keys"]))

        causality_ok = bool(info["causality_report"]["ok"])
        clean_single_press = keys == ["space"] and released == ["space"]
        success = bool(clean_single_press and causality_ok)
        return {
            "robot": robot,
            "preset": preset,
            "seed": seed,
            "real_body": native_device,
            "native_device": native_device,
            "robot_type": env.robot_type,
            "n_joints": int(env.n_joints),
            "environment_held_out": preset in held_out_envs,
            "embodiment_held_out": robot not in {ROBOT, TRAIN_NATIVE_ALIAS},
            "keys": keys,
            "released": released,
            "clean_single_press": clean_single_press,
            "audit": causality_ok,
            "causality_ok": causality_ok,
            "min_ee_dist_mm": round(min_ee_dist_m * 1000.0, 2),
            "success": success,
        }


def summarize_trials(trials: list[dict[str, Any]], *, group_key: str) -> dict[str, Any]:
    """Compute multi-seed aggregate metrics, per-seed breakdown, and per-group success."""
    total = len(trials)
    passed = sum(1 for r in trials if r["success"])
    clean_count = sum(1 for r in trials if r["clean_single_press"])
    causality_count = sum(1 for r in trials if r["causality_ok"])
    native_count = sum(1 for r in trials if r["native_device"])

    per_seed: dict[str, dict[str, Any]] = {}
    seed_rates: list[float] = []
    for seed in EVAL_SEEDS:
        st = [r for r in trials if r["seed"] == seed]
        if not st:
            continue
        sp = sum(1 for r in st if r["success"])
        sc = sum(1 for r in st if r["causality_ok"])
        rate = sp / len(st)
        seed_rates.append(rate)
        per_seed[str(seed)] = {
            "passed": sp,
            "total": len(st),
            "pass_rate": round(rate, 4),
            "causality_ok_rate": round(sc / len(st), 4),
        }

    group_names: list[str] = []
    for r in trials:
        name = str(r[group_key])
        if name not in group_names:
            group_names.append(name)

    per_group: dict[str, dict[str, Any]] = {}
    for name in group_names:
        gt = [r for r in trials if r[group_key] == name]
        gp = sum(1 for r in gt if r["success"])
        gc = sum(1 for r in gt if r["causality_ok"])
        gclean = sum(1 for r in gt if r["clean_single_press"])
        per_group[name] = {
            "passed": gp,
            "total": len(gt),
            "pass_rate": round(gp / len(gt), 4),
            "clean_single_press_rate": round(gclean / len(gt), 4),
            "causality_ok_rate": round(gc / len(gt), 4),
            "native_device": all(r["native_device"] for r in gt),
            "embodiment_held_out": all(r["embodiment_held_out"] for r in gt),
            "mean_min_ee_dist_mm": round(float(np.mean([r["min_ee_dist_mm"] for r in gt])), 2),
        }

    group_field = "per_environment" if group_key == "preset" else "per_robot"
    return {
        "total_trials": total,
        "passed_trials": passed,
        "mean_pass_rate": round(passed / total, 4) if total else 0.0,
        "std_pass_rate_across_seeds": round(float(np.std(seed_rates)), 4) if seed_rates else 0.0,
        "clean_single_press_rate": round(clean_count / total, 4) if total else 0.0,
        "causality_ok_rate": round(causality_count / total, 4) if total else 0.0,
        "native_device_trials": native_count,
        "reduced_model_trials": total - native_count,
        "per_seed": per_seed,
        group_field: per_group,
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    recorder = EpisodeRecorder(str(DATA), fps=20, task="Press and release only space")
    demos = [rollout(ROBOT, TRAIN_ENV, seed, recorder=recorder) for seed in DEMO_SEEDS]
    recorder.save()

    records = [pq.read_table(p).to_pydict() for p in sorted((DATA / "data").rglob("*.parquet"))]
    states, actions = (np.concatenate([e[col] for e in records]) for col in ("observation.state", "action"))
    if len(states) != N * len(demos):
        raise ValueError("Unexpected dataset length. Check for stale episode files.")

    k = kernel(states, states)
    weights = np.linalg.solve(k + 1e-5 * np.eye(len(states)), actions + states[:, :3])
    np.savez(OUT / "space_policy.npz", states=states, weights=weights)
    model = {"states": states, "weights": weights}
    rmse_m = float(np.sqrt(np.mean((k @ weights - actions - states[:, :3]) ** 2)))

    # 1. In-distribution validation across all eval seeds.
    validation_trials = [rollout(ROBOT, TRAIN_ENV, seed, model=model) for seed in EVAL_SEEDS]

    # 2. All held-out desktop environments across all eval seeds.
    held_out_env_names = list(BENCHMARK_SPLITS["held_out_environments"])
    held_out_environments = [
        rollout(ROBOT, preset, seed, model=model)
        for preset in held_out_env_names
        for seed in EVAL_SEEDS
    ]

    # 3. Held-out reduced robot models across all eval seeds.
    held_out_robot_names = list(BENCHMARK_SPLITS["held_out_robots"])
    held_out_robots = [
        rollout(robot, TRAIN_ENV, seed, model=model)
        for robot in held_out_robot_names
        for seed in EVAL_SEEDS
    ]

    # 4. Locally available native GLB device-backed robots across all eval seeds.
    devices_root = find_local_devices_root()
    native_robot_names = discover_local_native_robots(devices_root)
    native_device_robots = [
        rollout(robot, TRAIN_ENV, seed, model=model, require_native_device=True)
        for robot in native_robot_names
        for seed in EVAL_SEEDS
    ]
    native_control = [r for r in native_device_robots if not r["embodiment_held_out"]]
    native_held_out = [r for r in native_device_robots if r["embodiment_held_out"]]

    summary = {
        "validation": summarize_trials(validation_trials, group_key="preset"),
        "held_out_environments": summarize_trials(held_out_environments, group_key="preset"),
        "held_out_robots": summarize_trials(held_out_robots, group_key="robot"),
        "native_device_robots_all": summarize_trials(native_device_robots, group_key="robot"),
        "native_device_training_control": summarize_trials(native_control, group_key="robot"),
        "native_device_robots_held_out": summarize_trials(native_held_out, group_key="robot"),
    }

    results = {
        "metadata": {
            "task": "Press and release only space",
            "success_criteria": "keys == ['space'] and released == ['space'] and causality_report['ok'] is True",
            "train_robot": ROBOT,
            "train_robot_native_alias": TRAIN_NATIVE_ALIAS,
            "train_environment": TRAIN_ENV,
            "demo_seeds": list(DEMO_SEEDS),
            "eval_seeds": list(EVAL_SEEDS),
            "episode_steps": N,
            "dataset_rows": int(len(states)),
            "policy_path": str(OUT / "space_policy.npz"),
            "dataset_path": str(DATA),
            "devices_root": str(devices_root) if devices_root else None,
            "held_out_environments": held_out_env_names,
            "held_out_robots": held_out_robot_names,
            "native_device_robots": native_robot_names,
        },
        "demonstrations": demos,
        "validation": validation_trials,
        "rmse_m": rmse_m,
        "held_out_environments": held_out_environments,
        "held_out_robots": held_out_robots,
        "native_device_robots": native_device_robots,
        "summary": summary,
    }
    (OUT / "transfer.json").write_text(json.dumps(results, indent=2) + "\n")

    print(f"Policy fit RMSE: {rmse_m:.3e} m ({len(states)} rows across {len(demos)} demos)")
    for label, key in (
        ("In-dist validation (native FR3)", "validation"),
        ("Held-out environments (native FR3)", "held_out_environments"),
        ("Held-out robots (reduced models)", "held_out_robots"),
        ("Native GLB robots (all tested)", "native_device_robots_all"),
        ("Native GLB training control (FR3)", "native_device_training_control"),
        ("Native GLB robots (held-out only)", "native_device_robots_held_out"),
    ):
        s = summary[key]
        print(
            f"  {label:36s}  pass={s['passed_trials']:2d}/{s['total_trials']:2d} "
            f"({s['mean_pass_rate'] * 100:5.1f}% ± {s['std_pass_rate_across_seeds'] * 100:4.1f}%)  "
            f"causality={s['causality_ok_rate'] * 100:5.1f}%  "
            f"native={s['native_device_trials']}/{s['total_trials']}"
        )


if __name__ == "__main__":
    main()
