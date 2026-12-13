"""Verify ZERO MuJoCo usage and validate ALL 591 CommandAGI Assets Library robots in CommandAGI SimEngine."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import pytest

from embodied_computer_world import EmbodiedComputerEnv, RobotCatalog

REPO_ROOT = Path(__file__).resolve().parent.parent


def test_zero_mujoco_anywhere_in_package() -> None:
    """Ensure the entire package & simulator host have ZERO MuJoCo imports or dependencies."""
    pkg_dir = REPO_ROOT / "embodied_computer_world"
    sim_dir = REPO_ROOT / "sim_host"
    for root in (pkg_dir, sim_dir):
        for path in root.rglob("*"):
            if path.suffix in (".py", ".mjs", ".js"):
                text = path.read_text(encoding="utf-8")
                assert "import mujoco" not in text, f"MuJoCo import found in {path}"
                assert "from mujoco" not in text, f"MuJoCo import found in {path}"
    pyproject = (REPO_ROOT / "pyproject.toml").read_text(encoding="utf-8")
    assert "mujoco" not in pyproject.lower(), "pyproject.toml must not depend on mujoco"


def test_all_591_robots_build_and_validate_in_commandagi_sim_engine() -> None:
    """Compile and validate ALL 591 CommandAGI Assets Library robots directly in CommandAGI SimEngine."""
    catalog = RobotCatalog.load()
    assert len(catalog) == 591

    # Batch-validate every single one of the 591 robots against CommandAGI's own validateSim() + spot-step Rapier!
    specs_json = json.dumps(
        [{"slug": r.id, "name": r.name, "category": r.category, "dof": r.dof} for r in catalog.list()]
    )
    js_code = """
import RAPIER from '@dimforge/rapier3d-compat';
import { SimEngine } from './core/packages/runtime/adapters/sim-engine.js';
import { validateSim } from './core/packages/domain/world/sim.js';
import { buildWorkstationScene } from './sim_host/workstation_builder.mjs';

await RAPIER.init();
const specs = JSON.parse(process.argv[1]);
let validated = 0;
let stepped = 0;
const categoriesStepped = new Set();

for (const spec of specs) {
  const built = buildWorkstationScene({ robotSpec: spec, dustParticleCount: 40 });
  validateSim(built.scene);
  validated += 1;

  // Step representative robots from every single category directly in Rapier WASM SimEngine
  if (!categoriesStepped.has(spec.category) || spec.slug === 'unitree-g1' || spec.slug === 'unitree-g1-dex3') {
    const eng = new SimEngine(built.scene, { rapier: RAPIER });
    for (let i = 0; i < 6; i++) eng.step();
    const f = eng.frame();
    if (!f || f.length === 0) throw Error('Empty frame for ' + spec.slug);
    categoriesStepped.add(spec.category);
    stepped += 1;
  }
}
console.log(JSON.stringify({ validated, stepped, categories: [...categoriesStepped].sort() }));
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js_code, specs_json],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=True,
        timeout=60,
    )
    # Last stdout line is our JSON summary
    summary = json.loads(proc.stdout.strip().splitlines()[-1])
    assert summary["validated"] == 591
    assert summary["stepped"] >= 8
    assert "humanoid" in summary["categories"]
    assert "arm" in summary["categories"]
    assert "dual_arm" in summary["categories"]


@pytest.mark.parametrize(
    "robot_slug",
    [
        "unitree-g1",
        "unitree-g1-dex3",
        "franka-emika-panda",
        "shadow-hand-right",
        "boston-dynamics-spot",
        "commandagi-deskassistant-002",
    ],
)
def test_diverse_robots_step_through_python_env(robot_slug: str) -> None:
    """Instantiate diverse CommandAGI robots in EmbodiedComputerEnv and verify multimodal obs."""
    env = EmbodiedComputerEnv(robot=robot_slug, render_width=96, render_height=72, max_steps=10)
    try:
        obs, info = env.reset(seed=7)
        assert info["engine"] == "commandagi-sim-engine"
        assert info["robot"] == robot_slug
        assert obs["image"].shape == (72, 96, 3)
        assert obs["depth"].shape == (72, 96)
        assert obs["audio"].shape[0] == 2
        assert obs["imu"].shape == (10,)
        assert obs["mouse_state"].shape == (6,)
        assert info["dust_stats"]["particle_count"] >= 20

        action = env.action_space.sample() * 0.1
        obs2, rew, term, trunc, info2 = env.step(action)
        assert obs2["image"].shape == (72, 96, 3)
        assert isinstance(rew, float)
        assert not term and not trunc
        assert info2["step"] == 1
    finally:
        env.close()
