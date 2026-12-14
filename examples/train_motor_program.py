"""Fit composable output-layer edits on the frozen human motor network.

Run from the checkout with python -m examples.train_motor_program.
All examples are simulated. The test split uses separate episodes and pushes.
"""
import hashlib
import json
from pathlib import Path

import numpy as np

from embodied_computer_world.organic_human_motor import (
    DEFAULT_WEIGHTS_PATH,
    OrganicHumanMotorMLP,
    collect_biomechanical_dataset,
)


def features(policy, obs):
    h = (obs - policy.input_mean) / policy.input_std
    for w, b in policy.layers[:-1]:
        h = h @ w.T + b
        h = h / (1 + np.exp(-h))
    return np.column_stack([h, np.ones(len(h))])


def gates(obs):
    # Match the controller's convex combination even during overlapping tasks.
    reach = np.clip(obs[:, 13] * 1.5, 0, 1)
    speech = np.clip(obs[:, 17] * 1.8, 0, 1) * (1 - reach)
    escape = np.clip(np.hypot(obs[:, 11], obs[:, 12]), 0, 1) * (1 - reach - speech)
    return np.column_stack([reach, speech, escape, 1 - reach - speech - escape])


def report(policy, vectors, obs, labels):
    # Evaluate the exported weights after rounding.
    base = policy.forward_raw(obs)[:, 6:]
    ratios = gates(obs)
    delta = np.einsum("nb,nk,kob->no", features(policy, obs), ratios, vectors, optimize=True)
    errors = {}
    for name, mask in (
        ("all", np.ones(len(obs), bool)),
        ("reach", ratios[:, 0] > .6),
        ("speech", ratios[:, 1] > .6),
        ("yield", ratios[:, 2] > .6),
        ("rest", ratios[:, 3] > .6),
    ):
        def rmse(prediction):
            return float(np.sqrt(np.mean((prediction[mask] - labels[mask, 6:]) ** 2)))
        errors[name] = dict(samples=int(mask.sum()), baseline=rmse(base), edited=rmse(base + delta))
    return errors


def train():
    policy = OrganicHumanMotorMLP.load_json()
    path = Path(DEFAULT_WEIGHTS_PATH)
    obs, labels = collect_biomechanical_dataset(
        seed=816, n_episodes=2400, episode_steps=200, rollout_policy=policy
    )
    # A joint ridge fit accounts for overlapping tasks. The last feature is
    # the bias. Keep the lower-body controller and all hidden features frozen.
    phi = features(policy, obs)
    width = 4 * phi.shape[1]
    gram, rhs = np.zeros((width, width)), np.zeros((width, 8))
    for start in range(0, len(obs), 8192):
        batch = slice(start, start + 8192)
        x = (gates(obs[batch])[:, :, None] * phi[batch, None, :]).reshape(-1, width)
        y = labels[batch, 6:] - policy.forward_raw(obs[batch])[:, 6:]
        gram += x.T @ x
        rhs += x.T @ y
    coef = np.linalg.solve(gram + 50 * np.eye(width), rhs)
    vectors = coef.T.reshape(8, 4, -1).transpose(1, 0, 2)
    val, target = collect_biomechanical_dataset(
        seed=5327, n_episodes=320, episode_steps=200, rollout_policy=policy
    )
    # Shrink any component that overfits on a different set of rollouts.
    delta = np.einsum('nb,nk,kob->nko', features(policy, val), gates(val), vectors, optimize=True)
    residual = target[:, 6:] - policy.forward_raw(val)[:, 6:]
    scale = np.zeros(len(vectors))
    for _ in range(12):
        for i in range(len(scale)):
            change = delta[:, i]
            residual += scale[i] * change
            scale[i] = np.clip(np.sum(residual * change) / np.sum(change ** 2), 0, 1)
            residual -= scale[i] * change
    vectors = (vectors * scale[:, None, None]).round(8)
    bundle = dict(
        schema="worldsim.motor-edits.v1",
        base_sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
        output_names=json.loads(path.read_text())["output_names"][6:],
        deltas=dict(zip(("reach", "speak", "yield", "rest"), vectors.tolist())),
    )
    test_obs, test_labels = collect_biomechanical_dataset(
        seed=1747, n_episodes=480, episode_steps=200, rollout_policy=policy
    )
    metrics = dict(
        target="BiomechanicalMotorTeacher upper-body commands, RMSE in radians",
        training_samples=len(obs), validation_samples=len(val), scales=scale.tolist(),
        held_out=report(policy, vectors, test_obs, test_labels),
    )
    print(json.dumps(metrics, indent=2))
    path.with_name("motor_edits.json").write_text(json.dumps(bundle, separators=(",", ":")) + "\n")
    path.with_name("motor_edits_metrics.json").write_text(json.dumps(metrics, indent=2) + "\n")


if __name__ == "__main__":
    train()
