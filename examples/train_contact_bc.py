"""Proprioceptive BC smoke test for a clean space-bar press and release.

Train a Gaussian kernel ridge policy from LeRobot state/action pairs. State
is EE translation relative to the calibrated key location plus elapsed phase.
Actions are Cartesian servo offsets in metres. Scoring uses physical events.
"""

import json
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
from commandagi.lerobot import EpisodeRecorder

from embodied_computer_world import EmbodiedComputerEnv
from embodied_computer_world.benchmarks import BENCHMARK_SPLITS

DATA = Path("episodes/space")
OUT = Path("benchmarks/results")
N = 42
ROBOT = "franka-emika-panda"


def kernel(x, y):
    distances = (x[:, None, :] - y[None, :, :]) / [0.4, 0.4, 0.6, 0.021]
    return np.exp(-0.5 * np.sum(distances**2, axis=-1))


def rollout(robot, preset, seed, *, recorder=None, model=None):
    with EmbodiedComputerEnv(robot=robot, env_preset=preset, seed=seed, render_mode=None) as env:
        obs, info = env.reset(seed=seed)
        target = np.array(env.get_key_positions()["keys"]["space"]["center"])
        keys, released = [], []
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
            for event in info["peripheral_events"]:
                if event["type"] == "key_down":
                    keys.append(event["key"])
                if event["type"] == "key_up":
                    released.append(event["key"])
            if recorder:
                recorder.add(state, action, reward=float("space" in info["pressed_keys"]))
        return {
            "robot": robot,
            "preset": preset,
            "seed": seed,
            "real_body": env.real_body_robot,
            "keys": keys,
            "released": released,
            "audit": info["causality_report"]["ok"],
            "success": keys == ["space"] and released == ["space"] and info["causality_report"]["ok"],
        }


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    recorder = EpisodeRecorder(str(DATA), fps=20, task="Press and release only space")
    demos = [rollout(ROBOT, "modern_office", seed, recorder=recorder) for seed in (7, 42, 103)]
    recorder.save()
    records = [pq.read_table(p).to_pydict() for p in sorted((DATA / "data").rglob("*.parquet"))]
    states, actions = (np.concatenate([e[col] for e in records]) for col in ("observation.state", "action"))
    if len(states) != N * len(demos):
        raise ValueError("Unexpected dataset length. Check for stale episode files.")
    k = kernel(states, states)
    weights = np.linalg.solve(k + 1e-5 * np.eye(len(states)), actions + states[:, :3])
    np.savez(OUT / "space_policy.npz", states=states, weights=weights)
    model = {"states": states, "weights": weights}
    results = {
        "demonstrations": demos,
        "validation": rollout(ROBOT, "modern_office", 88, model=model),
        "rmse_m": float(np.sqrt(np.mean((k @ weights - actions - states[:, :3]) ** 2))),
    }
    for split in ("held_out_environments", "held_out_robots"):
        results[split] = []
        for name in BENCHMARK_SPLITS[split]:
            robot, preset = (ROBOT, name) if split == "held_out_environments" else (name, "modern_office")
            results[split].append(rollout(robot, preset, 88, model=model))
    (OUT / "transfer.json").write_text(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
