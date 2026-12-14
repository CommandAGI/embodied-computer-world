"""The live controller and offline model must agree on actual checkpoint features."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess

import numpy as np
import pytest

from embodied_computer_world.organic_human_motor import DEFAULT_WEIGHTS_PATH, OrganicHumanMotorMLP
from examples.train_motor_program import features, gates


@pytest.mark.skipif(not shutil.which("node"), reason="Node.js unavailable")
def test_live_task_vectors_match_numpy():
    path = Path(DEFAULT_WEIGHTS_PATH)
    bundle = json.loads(path.with_name("motor_edits.json").read_text())
    assert bundle["base_sha256"] == hashlib.sha256(path.read_bytes()).hexdigest()
    net = OrganicHumanMotorMLP.load_json()
    rng = np.random.default_rng(902)
    obs = net.input_mean + rng.normal(size=(128, 28)) * net.input_std
    obs[:4, [11, 12, 13, 17]] = 0
    obs[0, 13], obs[1, 17], obs[2, 11] = 1, 1, 1
    program = """
import fs from 'node:fs';
import {evaluateMlpPolicy} from './core/packages/domain/world/organic-agent.js';
import {compileMotorProgram,motorGates,blendMotorHead} from './core/packages/domain/world/motor-program.js';
const observations = JSON.parse(fs.readFileSync(0, 'utf8'));
const load=name=>JSON.parse(fs.readFileSync('benchmarks/results/'+name+'.json'));
const net = compileMotorProgram(load('organic_human_motor'),load('motor_edits'));
const before = JSON.stringify(net);
const results = observations.map(v=>{
  const g=motorGates(v);
  return [evaluateMlpPolicy(net,v),evaluateMlpPolicy(net,v,blendMotorHead(net,g)),
          evaluateMlpPolicy(net,v,blendMotorHead(net,g,0))];
});
if(JSON.stringify(net)!==before)throw Error('Motor edit mutated the base policy');
console.log(JSON.stringify(results));
"""
    result = subprocess.run(
        ["node", "--input-type=module", "-e", program],
        cwd=Path(__file__).resolve().parents[1], input=json.dumps(obs.tolist()),
        text=True, capture_output=True, check=True,
    )
    live = np.array(json.loads(result.stdout))
    base = net.forward_raw(obs)
    expected = base.copy()
    delta = np.array([bundle["deltas"][k] for k in ("reach", "speak", "yield", "rest")])
    expected[:, 6:] += np.einsum("nb,nk,kob->no", features(net, obs), gates(obs), delta)
    np.testing.assert_allclose(live[:, 0], base, atol=1e-10)
    np.testing.assert_allclose(live[:, 1], expected, atol=1e-10)
    np.testing.assert_array_equal(live[:, 2], live[:, 0])
    np.testing.assert_array_equal(live[:, 1, :6], live[:, 0, :6])
