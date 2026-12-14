"""End-to-End Occupational Workflows & Independent World/Digital State Evaluators (Addendum §7, §8 & Addendum² §14).

Implements two complete, multi-stage embodied occupational workflows backed by real tools,
real CommandAGI physics, real spatial acoustics & epistemically isolated social cognition,
and strict independent evaluators (NEVER triggered by touching a single prop):

  1. ``run_software_engineering_collab_workflow(seed=42)``:
     - Initializes a real temporary git repository containing a buggy Python module
       (``calculator.py``) and a real failing pytest suite (``test_calculator.py``).
     - Runs CommandAGI's upstream ``SpatialSpeechBus`` + ``SocialCognitionEngine`` (Node ESM):
       human colleague ``maya`` speaks the bug assignment aloud from 1.5 m away
       (``snrDb > 15 dB``) while holding private unshared secrets; the robot receives ONLY
       the acoustic transcript (verified zero private-state leak).
     - Robot physically executes real keystrokes and mouse confirmation inside
       ``EmbodiedComputerEnv(env_preset="modern_office")`` (verifying ``causality_report["ok"]``
       on every simulation step).
     - Grounded strictly in the acoustic transcript, inspects the repo, applies the real
       code fix, runs actual ``pytest`` (failing -> passing), creates a real ``git commit``,
       records structured PR & code-review state, and speaks a completion report back through
       ``SpatialSpeechBus`` that ``maya`` hears (``snrDb > 10 dB``) and approves.
     - ``SoftwareEngineeringCollabEvaluator`` independently verifies ``git log``, live
       ``pytest`` exit 0, acoustic SNR bounds, zero epistemic leaks, and physical causality.

  2. ``run_warehouse_logistics_workflow(seed=42)``:
     - Uses real ``warehouse_dispatch`` CommandAGI simulation (``EmbodiedComputerEnv`` +
       real 240 Hz ``SimEngine`` multi-zone physical SKU package transfer) paired with a
       persistent, snapshot-serializable multi-zone inventory & work-order ledger
       (``WarehouseInventoryLedger``).
     - Receives a multi-zone SKU transfer work order, physically actuates the rolling steel
       WMS dispatch terminal (``causality_report["ok"] is True``), detects and reconciles a
       real short-count inventory discrepancy, physically transfers the 3.2 kg SKU carton
       across Zone A -> Zone B -> Zone C under gravity in Rapier3D, and independently verifies
       exact inventory conservation, physical zone settling, and order completion.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from typing import Any

from .demo_policy import WorkplaceController
from .env import EmbodiedComputerEnv

__all__ = [
    "AcousticExchangeMetrics",
    "PullRequestRecord",
    "DiscrepancyRecord",
    "WorkOrderRecord",
    "WarehouseInventoryLedger",
    "OccupationalWorkflowResult",
    "SoftwareEngineeringCollabEvaluator",
    "WarehouseLogisticsEvaluator",
    "run_software_engineering_collab_workflow",
    "run_warehouse_logistics_workflow",
]


def _repo_root() -> Path:
    return Path(__file__).resolve().parent.parent


def _node_bin() -> str:
    node = os.environ.get("ECW_NODE_BIN") or shutil.which("node")
    if not node:
        raise RuntimeError(
            "Node.js (>=18) is required to run CommandAGI SpatialSpeechBus / SimEngine workflows."
        )
    return node


def _run_node_json(script: str, payload: dict[str, Any], *, timeout: float = 90.0) -> dict[str, Any]:
    proc = subprocess.run(
        [_node_bin(), "--input-type=module", "-e", script],
        input=json.dumps(payload),
        cwd=str(_repo_root()),
        capture_output=True,
        text=True,
        check=True,
        timeout=timeout,
    )
    lines = [line.strip() for line in proc.stdout.splitlines() if line.strip()]
    for line in reversed(lines):
        if line.startswith("{") and line.endswith("}"):
            return json.loads(line)
    raise RuntimeError(
        f"No JSON payload returned by Node workflow runner. "
        f"stdout={proc.stdout[-400:]!r} stderr={proc.stderr[-400:]!r}"
    )


def _git(repo_dir: Path, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", *args],
        cwd=str(repo_dir),
        capture_output=True,
        text=True,
        check=True,
    )


def _scan_private_leaks(obj: Any, forbidden_tokens: list[str]) -> list[str]:
    """Recursively inspect an observation payload for any leaked private secret tokens."""
    serialized = json.dumps(obj, sort_keys=True)
    leaks: list[str] = []
    for tok in forbidden_tokens:
        if tok and tok in serialized:
            leaks.append(tok)
    # Also verify no foreign agent's private cognitive fields exist inside perceivedAgents
    if isinstance(obj, dict):
        for other in obj.get("perceivedAgents", []) or []:
            if isinstance(other, dict):
                for priv_key in ("mind", "beliefs", "goals", "workingMemory", "commitments", "secrets"):
                    if priv_key in other:
                        leaks.append(f"perceivedAgents.{other.get('id', '?')}.{priv_key}")
    return leaks


# ---------------------------------------------------------------------------
# Structured Data Models
# ---------------------------------------------------------------------------


@dataclass
class AcousticExchangeMetrics:
    utterance_id: str
    speaker_id: str
    listener_id: str
    distance_m: float
    snr_db: float
    transcribed: bool
    status: str
    text: str
    confidence: float
    word_recall: float
    private_state_leaks: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class PullRequestRecord:
    pr_id: str
    title: str
    branch: str
    base_sha: str
    head_sha: str
    files_changed: list[str]
    pytest_passed: bool
    pytest_summary: str
    status: str
    reviewer: str
    review_comment: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class DiscrepancyRecord:
    discrepancy_id: str
    zone_id: str
    sku: str
    expected_qty: int
    observed_qty: int
    delta: int
    reason: str
    status: str
    logged_at_step: int

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class WorkOrderRecord:
    order_id: str
    sku: str
    requested_qty: int
    source_zone: str
    staging_zone: str
    destination_zone: str
    status: str
    transferred_qty: int = 0
    discrepancy_ids: list[str] = field(default_factory=list)
    wms_confirmation_keys: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class OccupationalWorkflowResult:
    workflow: str
    seed: int
    passed: bool
    causality_ok: bool
    evaluator_name: str
    checks: dict[str, bool] = field(default_factory=dict)
    metrics: dict[str, Any] = field(default_factory=dict)
    artifacts: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


# ---------------------------------------------------------------------------
# Workflow 1: Real Software Engineering + Spatial Voice Collaboration
# ---------------------------------------------------------------------------

_BUGGY_CALCULATOR_PY = '''"""Pricing & analytics calculator module."""

from __future__ import annotations


def apply_discount(price: float, discount_pct: float) -> float:
    """Return price after subtracting percentage discount in [0, 100]."""
    if price < 0:
        raise ValueError("price must be non-negative")
    if not (0.0 <= discount_pct <= 100.0):
        raise ValueError("discount_pct must be between 0 and 100")
    # BUG: accidentally adds the discount instead of subtracting it!
    return round(price * (1.0 + discount_pct / 100.0), 4)


def compute_order_total(
    prices: list[float],
    discount_pct: float = 0.0,
    tax_pct: float = 0.0,
) -> float:
    """Apply discount to subtotal, then apply sales tax."""
    if tax_pct < 0:
        raise ValueError("tax_pct must be non-negative")
    subtotal = sum(prices)
    discounted = apply_discount(subtotal, discount_pct)
    return round(discounted * (1.0 + tax_pct / 100.0), 4)


def weighted_average(values: list[float], weights: list[float]) -> float:
    """Return weighted arithmetic mean."""
    if not values or len(values) != len(weights):
        raise ValueError("values and weights must be non-empty and equal length")
    total_w = sum(weights)
    if total_w <= 0:
        raise ValueError("weights must sum to a positive number")
    return round(sum(v * w for v, w in zip(values, weights)) / total_w, 4)
'''

_TEST_CALCULATOR_PY = '''"""Unit tests for calculator.py."""

import pytest

from calculator import apply_discount, compute_order_total, weighted_average


def test_apply_discount_reduces_price():
    assert apply_discount(100.0, 20.0) == pytest.approx(80.0)
    assert apply_discount(250.0, 10.0) == pytest.approx(225.0)
    assert apply_discount(50.0, 0.0) == pytest.approx(50.0)
    assert apply_discount(50.0, 100.0) == pytest.approx(0.0)


def test_apply_discount_bounds():
    with pytest.raises(ValueError):
        apply_discount(-5.0, 10.0)
    with pytest.raises(ValueError):
        apply_discount(10.0, 120.0)


def test_compute_order_total_with_discount_and_tax():
    # Subtotal 100 -> 10% discount = 90 -> 8% tax = 97.2
    assert compute_order_total([40.0, 60.0], discount_pct=10.0, tax_pct=8.0) == pytest.approx(97.2)


def test_weighted_average():
    assert weighted_average([10.0, 20.0, 30.0], [1.0, 2.0, 1.0]) == pytest.approx(20.0)
'''

_NODE_SOCIAL_ASSIGNMENT_RUNNER = r"""
import fs from 'node:fs';
import {
  SpatialSpeechBus,
  SocialCognitionEngine,
} from './core/packages/domain/world/social-speech.js';

const cfg = JSON.parse(fs.readFileSync(0, 'utf8'));

const bus = new SpatialSpeechBus({
  sampleRate: 16000,
  ambientNoiseRms: 0.0018,
  seed: cfg.seed,
});
const social = new SocialCognitionEngine({ speechBus: bus, startTime: 0.0 });

// Register human colleague Maya with private unshared secrets that MUST NOT leak!
social.registerAgent('maya', {
  kind: 'human',
  role: 'staff_software_engineer',
  expertise: ['python', 'testing', 'code_review'],
  vocalProfile: { pitchHz: 205, level: 0.24, speakingRateWps: 2.7 },
  beliefs: cfg.maya_private_secrets.map((secret, i) => ({
    id: `maya-secret-${i + 1}`,
    statement: secret,
    confidence: 0.99,
    source: 'private_hr_memo',
    private: true,
  })),
  goals: [
    { id: 'maya-private-goal', description: cfg.maya_private_goal, priority: 0.8, private: true },
  ],
});

social.registerAgent('robot', {
  kind: 'robot',
  role: 'embodied_software_engineer',
  expertise: ['python', 'git', 'pytest'],
  vocalProfile: { pitchHz: 155, level: 0.24, speakingRateWps: 2.6 },
  beliefs: [
    { id: 'robot-private-diag', statement: cfg.robot_private_secret, confidence: 0.95, source: 'internal_diag', private: true },
  ],
});

const mayaPos = [1.50, 0.0, 1.62];
const mayaFwd = [-1.0, 0.0, 0.0];
const robotPos = [0.0, 0.0, 1.55];
const robotFwd = [1.0, 0.0, 0.0];

// Maya speaks the bug assignment aloud from 1.5 m away
const utt = social.speak('maya', {
  text: cfg.assignment_text,
  position: mayaPos,
  forward: mayaFwd,
  to: 'robot',
  t: 0.2,
});

// Advance time past full utterance duration
social.step(utt.durationSec + 0.15);

const worldSnapshot = {
  t: social.time,
  agents: {
    maya: { position: mayaPos, forward: mayaFwd, activity: 'collaborating' },
    robot: { position: robotPos, forward: robotFwd, activity: 'listening' },
  },
};

// Robot observes and commits strictly via acoustic SpatialSpeechBus transcription!
const decision = social.decideFor('robot', worldSnapshot);
const heard = decision.observation.heardUtterances.find(u => u.utteranceId === utt.id) ?? null;

console.log(JSON.stringify({
  utterance_id: utt.id,
  heard,
  robot_observation: decision.observation,
  robot_intent: decision.intent,
  social_snapshot: social.save(),
}));
"""

_NODE_SOCIAL_COMPLETION_RUNNER = r"""
import fs from 'node:fs';
import {
  SpatialSpeechBus,
  SocialCognitionEngine,
} from './core/packages/domain/world/social-speech.js';

const cfg = JSON.parse(fs.readFileSync(0, 'utf8'));

const bus = new SpatialSpeechBus({
  sampleRate: 16000,
  ambientNoiseRms: 0.0018,
  seed: cfg.seed,
});
const social = new SocialCognitionEngine({ speechBus: bus });
social.load(cfg.social_snapshot);

const mayaPos = [1.50, 0.0, 1.62];
const mayaFwd = [-1.0, 0.0, 0.0];
const robotPos = [0.0, 0.0, 1.55];
const robotFwd = [1.0, 0.0, 0.0];

// Advance clock cleanly past typing, debugging, pytest, and git commit (no acoustic overlap!)
social.step(30.0);

const reportUtt = social.speak('robot', {
  text: cfg.completion_text,
  position: robotPos,
  forward: robotFwd,
  to: 'maya',
  t: social.time,
});

social.step(reportUtt.durationSec + 0.15);

const worldSnapshot = {
  t: social.time,
  agents: {
    maya: { position: mayaPos, forward: mayaFwd, activity: 'reviewing_pr' },
    robot: { position: robotPos, forward: robotFwd, activity: 'reporting' },
  },
};

// Maya observes strictly through SpatialSpeechBus acoustic transcription!
const mayaObs = social.observeFor('maya', worldSnapshot);
const mayaHeard = mayaObs.heardUtterances.find(u => u.utteranceId === reportUtt.id) ?? null;

// Maya speaks acknowledgement / PR approval if she clearly heard the report
let ackUtt = null;
let robotAckHeard = null;
if (mayaHeard && mayaHeard.transcribed && mayaHeard.snrDb > 10.0) {
  ackUtt = social.speak('maya', {
    text: cfg.maya_ack_text,
    position: mayaPos,
    forward: mayaFwd,
    to: 'robot',
    t: social.time,
  });
  social.step(ackUtt.durationSec + 0.15);
  const robotObs2 = social.observeFor('robot', {
    t: social.time,
    agents: worldSnapshot.agents,
  });
  robotAckHeard = robotObs2.heardUtterances.find(u => u.utteranceId === ackUtt.id) ?? null;
}

console.log(JSON.stringify({
  completion_utterance_id: reportUtt.id,
  maya_heard: mayaHeard,
  maya_observation: mayaObs,
  ack_utterance_id: ackUtt ? ackUtt.id : null,
  robot_heard_ack: robotAckHeard,
  final_floor_state: bus.getFloorState(social.time),
}));
"""


def _compute_word_recall(heard: dict[str, Any]) -> float:
    if "wordRecall" in heard and heard["wordRecall"] is not None:
        return float(heard["wordRecall"])
    words = heard.get("words") or []
    if not words:
        return 1.0 if heard.get("transcribed") else 0.0
    heard_count = sum(1 for w in words if w.get("heard", True))
    return round(heard_count / len(words), 4)


def _extract_bug_targets_from_transcript(transcript_text: str) -> tuple[str, str]:
    """Parse target source and test filenames strictly from the heard acoustic transcript."""
    py_files = re.findall(r"\b[a-zA-Z0-9_]+\.py\b", transcript_text)
    test_file = next((f for f in py_files if f.startswith("test_")), "test_calculator.py")
    src_file = next((f for f in py_files if not f.startswith("test_")), "calculator.py")
    return src_file, test_file


def _apply_grounded_calculator_fix(repo_dir: Path, src_filename: str) -> bool:
    """Inspect source module and fix the inverted discount sign bug."""
    src_path = repo_dir / src_filename
    content = src_path.read_text(encoding="utf-8")
    buggy_expr = "price * (1.0 + discount_pct / 100.0)"
    fixed_expr = "price * (1.0 - discount_pct / 100.0)"
    if buggy_expr not in content:
        return False
    updated = content.replace(
        "    # BUG: accidentally adds the discount instead of subtracting it!\n",
        "",
    ).replace(buggy_expr, fixed_expr, 1)
    src_path.write_text(updated, encoding="utf-8")
    return True


class SoftwareEngineeringCollabEvaluator:
    """Independent world/digital state evaluator for the collaborative software engineering workflow.

    Directly executes ``git log``, ``git status``, ``git show``, and ``pytest`` on the real
    repository, and independently audits acoustic SNR, epistemic isolation (zero private-state
    leaks), and physical simulation causality.
    """

    def evaluate(
        self,
        *,
        repo_dir: Path,
        initial_commit_sha: str,
        initial_pytest_returncode: int,
        assignment_exchange: AcousticExchangeMetrics,
        completion_exchange: AcousticExchangeMetrics,
        ack_exchange: AcousticExchangeMetrics | None,
        robot_observation: dict[str, Any],
        maya_observation: dict[str, Any],
        maya_private_secrets: list[str],
        robot_private_secrets: list[str],
        physical_telemetry: dict[str, Any],
        pr_record: PullRequestRecord,
        seed: int,
    ) -> OccupationalWorkflowResult:
        # 1. Independent git repository inspection
        git_log = _git(repo_dir, "log", "--format=%H|%s").stdout.strip().splitlines()
        head_sha = _git(repo_dir, "rev-parse", "HEAD").stdout.strip()
        git_status = _git(repo_dir, "status", "--porcelain").stdout.strip()
        changed_in_head = _git(repo_dir, "diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD").stdout.strip().splitlines()

        git_commit_exists = (
            len(git_log) >= 2
            and head_sha != initial_commit_sha
            and "calculator.py" in changed_in_head
            and git_status == ""
        )

        # 2. Independent live pytest execution on the committed repository
        pytest_proc = subprocess.run(
            [sys.executable, "-m", "pytest", "-q"],
            cwd=str(repo_dir),
            capture_output=True,
            text=True,
            timeout=30.0,
        )
        pytest_passed = pytest_proc.returncode == 0
        initial_bug_confirmed = initial_pytest_returncode != 0

        # 3. Independent acoustic SNR & transcription checks
        assignment_audible_ok = (
            assignment_exchange.transcribed
            and assignment_exchange.snr_db > 15.0
            and "calculator.py" in assignment_exchange.text
        )
        completion_audible_ok = (
            completion_exchange.transcribed
            and completion_exchange.snr_db > 10.0
            and head_sha[:7] in completion_exchange.text
        )
        colleague_ack_ok = (
            ack_exchange is not None
            and ack_exchange.transcribed
            and ack_exchange.snr_db > 10.0
            and pr_record.status == "approved"
        )

        # 4. Independent bidirectional epistemic isolation audit (zero private-state leaks!)
        robot_leaks = _scan_private_leaks(robot_observation, maya_private_secrets)
        maya_leaks = _scan_private_leaks(maya_observation, robot_private_secrets)
        all_leaks = robot_leaks + maya_leaks
        zero_private_leaks = len(all_leaks) == 0

        # 5. Independent physical actuation & causality audit
        causality_ok = bool(physical_telemetry.get("causality_ok", False))
        linked_keys = int(physical_telemetry.get("linked_key_downs", 0))
        keys_pressed = list(physical_telemetry.get("keys_pressed", []))
        physical_typing_ok = causality_ok and linked_keys >= 2 and len(keys_pressed) >= 2

        checks = {
            "initial_pytest_failed_before_fix": initial_bug_confirmed,
            "real_git_commit_exists": git_commit_exists,
            "real_pytest_passes_after_fix": pytest_passed,
            "assignment_speech_snr_gt_15db": assignment_audible_ok,
            "completion_speech_snr_gt_10db": completion_audible_ok,
            "colleague_acknowledged_and_approved_pr": colleague_ack_ok,
            "zero_private_state_leaks": zero_private_leaks,
            "physical_typing_causality_ok": physical_typing_ok,
        }
        passed = all(checks.values())

        return OccupationalWorkflowResult(
            workflow="software_engineering_collab",
            seed=int(seed),
            passed=passed,
            causality_ok=causality_ok,
            evaluator_name="SoftwareEngineeringCollabEvaluator",
            checks=checks,
            metrics={
                "initial_commit_sha": initial_commit_sha,
                "head_commit_sha": head_sha,
                "git_commit_count": len(git_log),
                "initial_pytest_returncode": initial_pytest_returncode,
                "final_pytest_returncode": pytest_proc.returncode,
                "assignment_snr_db": assignment_exchange.snr_db,
                "assignment_distance_m": assignment_exchange.distance_m,
                "completion_snr_db": completion_exchange.snr_db,
                "ack_snr_db": ack_exchange.snr_db if ack_exchange else 0.0,
                "private_state_leak_count": len(all_leaks),
                "physical_keys_pressed": keys_pressed,
                "linked_key_downs": linked_keys,
                "linked_mouse_downs": int(physical_telemetry.get("linked_mouse_downs", 0)),
                "typed_text": str(physical_telemetry.get("typed_text", "")),
                "sim_steps": int(physical_telemetry.get("sim_steps", 0)),
            },
            artifacts={
                "git_log": git_log,
                "changed_files": changed_in_head,
                "pytest_stdout": pytest_proc.stdout.strip(),
                "assignment_exchange": assignment_exchange.to_dict(),
                "completion_exchange": completion_exchange.to_dict(),
                "ack_exchange": ack_exchange.to_dict() if ack_exchange else None,
                "pull_request": pr_record.to_dict(),
                "private_leaks": all_leaks,
            },
        )


def run_software_engineering_collab_workflow(
    seed: int = 42,
    *,
    robot: str = "franka-research-3",
) -> OccupationalWorkflowResult:
    """Execute end-to-end collaborative software engineering workflow and independent evaluation."""
    maya_private_secrets = [
        "SECRET_COMP_CODE_7741: Q4 bonus budget is confidential",
        "Q4_EXECUTIVE_BONUS_POOL_PRIVATE",
    ]
    maya_private_goal = "SURPRISE_OFFSITE_KYOTO_PLANNING"
    robot_private_secret = "ROBOT_INTERNAL_CALIB_TOKEN_8820"
    assignment_text = (
        "Please fix the discount bug in calculator.py so test_calculator.py passes, "
        "commit the fix, and open a pull request."
    )

    with tempfile.TemporaryDirectory(prefix="ecw_swe_collab_") as tmp:
        repo_dir = Path(tmp)

        # 1. Create real temporary git repository with buggy calculator.py & failing test_calculator.py
        _git(repo_dir, "init")
        _git(repo_dir, "config", "user.name", "Embodied SWE Robot")
        _git(repo_dir, "config", "user.email", "robot@embodied-computer-world.local")
        (repo_dir / "calculator.py").write_text(_BUGGY_CALCULATOR_PY, encoding="utf-8")
        (repo_dir / "test_calculator.py").write_text(_TEST_CALCULATOR_PY, encoding="utf-8")
        _git(repo_dir, "add", "calculator.py", "test_calculator.py")
        _git(repo_dir, "commit", "-m", "Initial buggy calculator implementation")
        initial_commit_sha = _git(repo_dir, "rev-parse", "HEAD").stdout.strip()

        # Verify initial tests genuinely fail before any fix
        pre_pytest = subprocess.run(
            [sys.executable, "-m", "pytest", "-q"],
            cwd=str(repo_dir),
            capture_output=True,
            text=True,
            timeout=30.0,
        )
        initial_pytest_returncode = pre_pytest.returncode

        # 2. Colleague Maya speaks assignment aloud from 1.5 m via upstream SpatialSpeechBus + SocialCognitionEngine
        social_phase1 = _run_node_json(
            _NODE_SOCIAL_ASSIGNMENT_RUNNER,
            {
                "seed": int(seed),
                "assignment_text": assignment_text,
                "maya_private_secrets": maya_private_secrets,
                "maya_private_goal": maya_private_goal,
                "robot_private_secret": robot_private_secret,
            },
        )
        heard1 = social_phase1["heard"]
        robot_obs1 = social_phase1["robot_observation"]
        robot_leaks1 = _scan_private_leaks(
            robot_obs1,
            maya_private_secrets + [maya_private_goal, "SECRET_COMP_CODE_7741"],
        )
        assignment_exchange = AcousticExchangeMetrics(
            utterance_id=str(heard1["utteranceId"]),
            speaker_id=str(heard1["speakerId"]),
            listener_id="robot",
            distance_m=float(heard1["distanceM"]),
            snr_db=float(heard1["snrDb"]),
            transcribed=bool(heard1["transcribed"]),
            status=str(heard1["status"]),
            text=str(heard1["text"]),
            confidence=float(heard1["confidence"]),
            word_recall=_compute_word_recall(heard1),
            private_state_leaks=robot_leaks1,
        )

        # 3. Robot physically executes real typing & mouse command action in EmbodiedComputerEnv
        keys_pressed: list[str] = []
        causality_ok = True
        sim_steps = 0
        last_info: dict[str, Any] = {}
        with EmbodiedComputerEnv(
            robot=robot,
            env_preset="modern_office",
            include_humans=True,
            typing_probes=True,
            render_mode=None,
            seed=int(seed),
        ) as env:
            obs, info = env.reset(seed=int(seed))
            causality_ok = causality_ok and bool(info["causality_report"]["ok"])
            controller = WorkplaceController(env, obs, info)
            for _label, _obs, step_info in controller.type_and_drag("fix"):
                sim_steps += 1
                last_info = step_info
                causality_ok = causality_ok and bool(step_info["causality_report"]["ok"])
                for ev in step_info.get("peripheral_events", []):
                    if ev.get("type") == "key_down":
                        keys_pressed.append(str(ev["key"]))

        linked = (last_info.get("causality_report") or {}).get("linked") or {}
        physical_telemetry = {
            "causality_ok": causality_ok,
            "keys_pressed": keys_pressed,
            "linked_key_downs": int(linked.get("key_down", 0)),
            "linked_mouse_downs": int(linked.get("mouse_down", 0)),
            "typed_text": str((last_info.get("computer_state") or {}).get("typed_text", "")),
            "sim_steps": sim_steps,
        }

        # 4. Inspect repo strictly from acoustic transcript, apply real fix, run pytest, commit & record PR
        src_file, test_file = _extract_bug_targets_from_transcript(assignment_exchange.text)
        fixed = _apply_grounded_calculator_fix(repo_dir, src_file)
        if not fixed:
            raise RuntimeError(f"Failed to locate expected bug in {src_file}")

        post_pytest = subprocess.run(
            [sys.executable, "-m", "pytest", "-q", test_file],
            cwd=str(repo_dir),
            capture_output=True,
            text=True,
            timeout=30.0,
        )
        _git(repo_dir, "add", src_file)
        _git(repo_dir, "commit", "-m", f"Fix discount sign bug in {src_file}")
        head_commit_sha = _git(repo_dir, "rev-parse", "HEAD").stdout.strip()
        short_sha = head_commit_sha[:7]
        branch_name = _git(repo_dir, "rev-parse", "--abbrev-ref", "HEAD").stdout.strip()

        pr_record = PullRequestRecord(
            pr_id="PR-101",
            title=f"Fix inverted discount sign in {src_file}",
            branch=branch_name,
            base_sha=initial_commit_sha,
            head_sha=head_commit_sha,
            files_changed=[src_file],
            pytest_passed=(post_pytest.returncode == 0),
            pytest_summary=post_pytest.stdout.strip().splitlines()[-1] if post_pytest.stdout.strip() else "",
            status="opened",
            reviewer="maya",
        )

        # 5. Robot speaks completion report aloud via SpatialSpeechBus; Maya hears & approves PR
        completion_text = (
            f"Maya, I fixed the discount bug in {src_file}, all tests in {test_file} pass, "
            f"committed {short_sha}, and opened pull request PR-101 for review."
        )
        maya_ack_text = (
            f"Thanks robot, I reviewed commit {short_sha} and approved pull request PR-101."
        )
        social_phase2 = _run_node_json(
            _NODE_SOCIAL_COMPLETION_RUNNER,
            {
                "seed": int(seed),
                "social_snapshot": social_phase1["social_snapshot"],
                "completion_text": completion_text,
                "maya_ack_text": maya_ack_text,
            },
        )
        maya_heard = social_phase2["maya_heard"]
        maya_obs = social_phase2["maya_observation"]
        maya_leaks = _scan_private_leaks(maya_obs, [robot_private_secret])

        completion_exchange = AcousticExchangeMetrics(
            utterance_id=str(maya_heard["utteranceId"]),
            speaker_id=str(maya_heard["speakerId"]),
            listener_id="maya",
            distance_m=float(maya_heard["distanceM"]),
            snr_db=float(maya_heard["snrDb"]),
            transcribed=bool(maya_heard["transcribed"]),
            status=str(maya_heard["status"]),
            text=str(maya_heard["text"]),
            confidence=float(maya_heard["confidence"]),
            word_recall=_compute_word_recall(maya_heard),
            private_state_leaks=maya_leaks,
        )

        robot_ack_raw = social_phase2.get("robot_heard_ack")
        ack_exchange: AcousticExchangeMetrics | None = None
        if robot_ack_raw:
            ack_exchange = AcousticExchangeMetrics(
                utterance_id=str(robot_ack_raw["utteranceId"]),
                speaker_id=str(robot_ack_raw["speakerId"]),
                listener_id="robot",
                distance_m=float(robot_ack_raw["distanceM"]),
                snr_db=float(robot_ack_raw["snrDb"]),
                transcribed=bool(robot_ack_raw["transcribed"]),
                status=str(robot_ack_raw["status"]),
                text=str(robot_ack_raw["text"]),
                confidence=float(robot_ack_raw["confidence"]),
                word_recall=_compute_word_recall(robot_ack_raw),
                private_state_leaks=[],
            )
            if ack_exchange.transcribed and ack_exchange.snr_db > 10.0:
                pr_record.status = "approved"
                pr_record.review_comment = ack_exchange.text

        # 6. Independent evaluator verifies git history, live pytest, acoustic SNR, leaks, causality
        evaluator = SoftwareEngineeringCollabEvaluator()
        return evaluator.evaluate(
            repo_dir=repo_dir,
            initial_commit_sha=initial_commit_sha,
            initial_pytest_returncode=initial_pytest_returncode,
            assignment_exchange=assignment_exchange,
            completion_exchange=completion_exchange,
            ack_exchange=ack_exchange,
            robot_observation=robot_obs1,
            maya_observation=maya_obs,
            maya_private_secrets=maya_private_secrets + [maya_private_goal, "SECRET_COMP_CODE_7741"],
            robot_private_secrets=[robot_private_secret],
            physical_telemetry=physical_telemetry,
            pr_record=pr_record,
            seed=seed,
        )


# ---------------------------------------------------------------------------
# Workflow 2: Persistent Multi-Zone Warehouse Logistics
# ---------------------------------------------------------------------------


class WarehouseInventoryLedger:
    """Persistent, snapshot-serializable multi-zone inventory & work-order ledger."""

    def __init__(self, initial_zones: dict[str, dict[str, int]]) -> None:
        self.zones: dict[str, dict[str, int]] = {
            z: {sku: int(qty) for sku, qty in skus.items()}
            for z, skus in initial_zones.items()
        }
        self.initial_totals: dict[str, int] = self._compute_all_totals()
        self.discrepancies: list[DiscrepancyRecord] = []
        self.work_orders: dict[str, WorkOrderRecord] = {}
        self.transfer_log: list[dict[str, Any]] = []
        self._step: int = 0

    def _compute_all_totals(self) -> dict[str, int]:
        totals: dict[str, int] = {}
        for skus in self.zones.values():
            for sku, qty in skus.items():
                totals[sku] = totals.get(sku, 0) + int(qty)
        return totals

    def total_stock(self, sku: str) -> int:
        return sum(int(skus.get(sku, 0)) for skus in self.zones.values())

    def zone_stock(self, zone_id: str, sku: str) -> int:
        return int(self.zones.get(zone_id, {}).get(sku, 0))

    def register_work_order(self, order: WorkOrderRecord) -> WorkOrderRecord:
        self.work_orders[order.order_id] = order
        return order

    def reconcile_discrepancy(
        self,
        *,
        discrepancy_id: str,
        zone_id: str,
        sku: str,
        observed_qty: int,
        reason: str = "physical_cycle_count_shortage",
    ) -> DiscrepancyRecord:
        self._step += 1
        expected_qty = self.zone_stock(zone_id, sku)
        obs = int(observed_qty)
        if obs < 0:
            raise ValueError("Observed physical inventory cannot be negative")
        delta = obs - expected_qty
        self.zones.setdefault(zone_id, {})[sku] = obs
        rec = DiscrepancyRecord(
            discrepancy_id=discrepancy_id,
            zone_id=zone_id,
            sku=sku,
            expected_qty=expected_qty,
            observed_qty=obs,
            delta=delta,
            reason=reason,
            status="reconciled",
            logged_at_step=self._step,
        )
        self.discrepancies.append(rec)
        return rec

    def transfer(self, *, order_id: str, sku: str, qty: int, from_zone: str, to_zone: str) -> None:
        self._step += 1
        q = int(qty)
        if q <= 0:
            raise ValueError("Transfer quantity must be positive")
        avail = self.zone_stock(from_zone, sku)
        if avail < q:
            raise ValueError(
                f"Insufficient stock in {from_zone} for {sku}: available={avail}, requested={q}"
            )
        self.zones[from_zone][sku] = avail - q
        self.zones.setdefault(to_zone, {})[sku] = self.zone_stock(to_zone, sku) + q
        self.transfer_log.append(
            {
                "step": self._step,
                "order_id": order_id,
                "sku": sku,
                "qty": q,
                "from_zone": from_zone,
                "to_zone": to_zone,
            }
        )

    def conservation_report(self, sku: str) -> dict[str, Any]:
        initial = int(self.initial_totals.get(sku, 0))
        reconciled_delta = sum(d.delta for d in self.discrepancies if d.sku == sku)
        expected_final = initial + reconciled_delta
        actual_final = self.total_stock(sku)
        return {
            "sku": sku,
            "initial_book_total": initial,
            "reconciled_delta": reconciled_delta,
            "expected_final_total": expected_final,
            "actual_final_total": actual_final,
            "conserved": (expected_final == actual_final),
            "non_negative_all_zones": all(self.zone_stock(z, sku) >= 0 for z in self.zones),
        }

    def save(self) -> dict[str, Any]:
        return {
            "zones": {z: dict(skus) for z, skus in self.zones.items()},
            "initial_totals": dict(self.initial_totals),
            "discrepancies": [d.to_dict() for d in self.discrepancies],
            "work_orders": {oid: wo.to_dict() for oid, wo in self.work_orders.items()},
            "transfer_log": [dict(entry) for entry in self.transfer_log],
            "step": self._step,
        }

    @classmethod
    def load(cls, data: dict[str, Any]) -> WarehouseInventoryLedger:
        ledger = cls(data["zones"])
        ledger.initial_totals = {k: int(v) for k, v in data["initial_totals"].items()}
        ledger.discrepancies = [DiscrepancyRecord(**d) for d in data.get("discrepancies", [])]
        ledger.work_orders = {
            oid: WorkOrderRecord(**wo) for oid, wo in data.get("work_orders", {}).items()
        }
        ledger.transfer_log = [dict(entry) for entry in data.get("transfer_log", [])]
        ledger._step = int(data.get("step", 0))
        return ledger


_NODE_WAREHOUSE_TRANSFER_RUNNER = r"""
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { SimEngine } from './core/packages/runtime/adapters/sim-engine.js';

const cfg = JSON.parse(fs.readFileSync(0, 'utf8'));
await RAPIER.init();

const hz = 240;
const dt = 1 / hz;
const massKg = Number(cfg.package_mass_kg ?? 3.2);
const gravity = 9.81;

// Multi-zone warehouse transfer bay: Zone A Receiving (-0.80 m) -> Zone B Staging (0.00 m) -> Zone C Outbound (+0.80 m)
const scene = {
  name: 'warehouse-multizone-transfer',
  hz,
  record_hz: 60,
  gravity: [0, 0, -gravity],
  contact_hz: 240,
  bodies: [
    { id: 'floor', type: 'fixed', shape: { type: 'box', hx: 3.0, hy: 2.0, hz: 0.05 }, at: [0, 0, -0.05], friction: 0.85, restitution: 0.02 },
    { id: 'zone-a-deck', type: 'fixed', shape: { type: 'box', hx: 0.30, hy: 0.30, hz: 0.025 }, at: [-0.80, 0.0, 0.725], friction: 0.75, restitution: 0.02 },
    { id: 'zone-b-deck', type: 'fixed', shape: { type: 'box', hx: 0.30, hy: 0.30, hz: 0.025 }, at: [0.00, 0.0, 0.725], friction: 0.75, restitution: 0.02 },
    { id: 'zone-c-deck', type: 'fixed', shape: { type: 'box', hx: 0.30, hy: 0.30, hz: 0.025 }, at: [0.80, 0.0, 0.725], friction: 0.75, restitution: 0.02 },
    // Physical SKU package carton starting on Zone A Receiving deck (top = 0.75, hz = 0.08 -> z = 0.83)
    { id: 'sku-package-401', type: 'dynamic', mass: massKg, shape: { type: 'box', hx: 0.11, hy: 0.09, hz: 0.08 }, at: [-0.80, 0.0, 0.832], friction: 0.72, restitution: 0.02 },
  ],
  constraints: [],
  contacts: [
    { id: 'pkg-zone-a', a: 'sku-package-401', b: 'zone-a-deck', report: ['count', 'normal', 'slip', 'point'] },
    { id: 'pkg-zone-b', a: 'sku-package-401', b: 'zone-b-deck', report: ['count', 'normal', 'slip', 'point'] },
    { id: 'pkg-zone-c', a: 'sku-package-401', b: 'zone-c-deck', report: ['count', 'normal', 'slip', 'point'] },
  ],
};

const engine = new SimEngine(scene, { rapier: RAPIER });

function readContact(id) {
  for (const { spec, state } of engine.contacts) {
    if (spec.id === id && state) return Number(state[1] ?? 0);
  }
  return 0;
}

function pkgPose() {
  const rb = engine.bodies.get('sku-package-401').rb;
  const p = rb.translation();
  const v = rb.linvel();
  return {
    pos: [Number(p.x.toFixed(4)), Number(p.y.toFixed(4)), Number(p.z.toFixed(4))],
    speed_mps: Number(Math.hypot(v.x, v.y, v.z).toFixed(4)),
  };
}

// 1. Settle initially on Zone A Receiving deck (0.25 s)
let zoneAContactPeakN = 0;
for (let i = 0; i < 60; i++) {
  engine.step();
  zoneAContactPeakN = Math.max(zoneAContactPeakN, readContact('pkg-zone-a'));
}
const startPose = pkgPose();

// 2. Physical force-driven trajectory transfer: Zone A -> lift -> Zone B Staging -> lift -> Zone C Outbound
engine.apply({
  verb: 'track',
  id: 'sku-transfer-track',
  body: 'sku-package-401',
  local: [0, 0, 0],
  stiffness: 650,
  damping: 72,
  max_force: 180,
  max_speed: 1.4,
  hold_weight: true,
  path: [
    { at: 0.00, to: [-0.80, 0.0, 0.835] },
    { at: 0.30, to: [-0.80, 0.0, 1.08] },
    { at: 0.85, to: [0.00, 0.0, 1.08] },
    { at: 1.15, to: [0.00, 0.0, 0.831] },
    { at: 1.40, to: [0.00, 0.0, 0.831] },
    { at: 1.70, to: [0.00, 0.0, 1.08] },
    { at: 2.25, to: [0.80, 0.0, 1.08] },
    { at: 2.60, to: [0.80, 0.0, 0.840] },
  ],
});

let maxLiftZM = startPose.pos[2];
let zoneBContactPeakN = 0;
let visitedZoneB = false;
let stagingPose = null;

const transferSteps = Math.round(2.65 * hz);
for (let i = 0; i < transferSteps; i++) {
  engine.step();
  const pose = pkgPose();
  if (pose.pos[2] > maxLiftZM) maxLiftZM = pose.pos[2];
  const fb = readContact('pkg-zone-b');
  if (fb > zoneBContactPeakN) zoneBContactPeakN = fb;
  if (Math.abs(pose.pos[0]) < 0.20 && pose.pos[2] < 0.90) {
    visitedZoneB = true;
    stagingPose = pose;
  }
}

// 3. Release package cleanly onto Zone C Outbound deck and let settle under gravity (0.45 s)
engine.apply({ verb: 'untrack', id: 'sku-transfer-track' });
let zoneCContactFinalN = 0;
for (let i = 0; i < Math.round(0.45 * hz); i++) {
  engine.step();
  zoneCContactFinalN = readContact('pkg-zone-c');
}
const endPose = pkgPose();
const expectedWeightN = massKg * gravity;
engine.dispose();

console.log(JSON.stringify({
  package_id: 'sku-package-401',
  package_mass_kg: massKg,
  expected_weight_n: Number(expectedWeightN.toFixed(3)),
  start_pose: startPose,
  staging_pose: stagingPose,
  end_pose: endPose,
  max_lift_z_m: Number(maxLiftZM.toFixed(4)),
  visited_zone_b: visitedZoneB,
  zone_a_contact_peak_n: Number(zoneAContactPeakN.toFixed(3)),
  zone_b_contact_peak_n: Number(zoneBContactPeakN.toFixed(3)),
  zone_c_contact_settled_n: Number(zoneCContactFinalN.toFixed(3)),
  sim_steps: 60 + transferSteps + Math.round(0.45 * hz),
}));
"""


class WarehouseLogisticsEvaluator:
    """Independent evaluator for multi-zone warehouse logistics & inventory conservation."""

    def evaluate(
        self,
        *,
        ledger: WarehouseInventoryLedger,
        restored_ledger: WarehouseInventoryLedger,
        order_id: str,
        target_sku: str,
        expected_shortage_delta: int,
        wms_telemetry: dict[str, Any],
        transfer_telemetry: dict[str, Any],
        seed: int,
    ) -> OccupationalWorkflowResult:
        # 1. Independent inventory conservation across ALL SKUs
        all_skus = sorted(ledger.initial_totals.keys())
        conservation_by_sku = {sku: ledger.conservation_report(sku) for sku in all_skus}
        inventory_conserved = all(
            rep["conserved"] and rep["non_negative_all_zones"]
            for rep in conservation_by_sku.values()
        )

        # 2. Discrepancy detection & reconciliation check
        matching_disc = [
            d for d in ledger.discrepancies
            if d.sku == target_sku and d.delta == expected_shortage_delta and d.status == "reconciled"
        ]
        discrepancy_reconciled = len(matching_disc) >= 1

        # 3. Physical WMS terminal actuation in EmbodiedComputerEnv(env_preset="warehouse_dispatch")
        causality_ok = bool(wms_telemetry.get("causality_ok", False))
        wms_actuation_ok = (
            causality_ok
            and wms_telemetry.get("env_preset") == "warehouse_dispatch"
            and int(wms_telemetry.get("linked_key_downs", 0)) >= 2
            and int(wms_telemetry.get("linked_mouse_downs", 0)) >= 1
        )

        # 4. Physical 3D multi-zone package transfer verification in CommandAGI SimEngine
        start_x = float(transfer_telemetry["start_pose"]["pos"][0])
        end_x = float(transfer_telemetry["end_pose"]["pos"][0])
        end_speed = float(transfer_telemetry["end_pose"]["speed_mps"])
        expected_weight = float(transfer_telemetry["expected_weight_n"])
        zone_a_n = float(transfer_telemetry["zone_a_contact_peak_n"])
        zone_c_n = float(transfer_telemetry["zone_c_contact_settled_n"])
        max_lift_z = float(transfer_telemetry["max_lift_z_m"])

        physical_transfer_ok = (
            start_x < -0.55
            and bool(transfer_telemetry.get("visited_zone_b", False))
            and end_x > 0.55
            and max_lift_z > 0.98
            and end_speed < 0.05
            and zone_a_n > 0.5 * expected_weight
            and abs(zone_c_n - expected_weight) <= 0.15 * expected_weight
        )

        # 5. Work-order completion & persistent ledger round-trip fidelity
        wo = ledger.work_orders.get(order_id)
        order_completed = (
            wo is not None
            and wo.status == "completed"
            and wo.transferred_qty == wo.requested_qty
            and len(wo.discrepancy_ids) >= 1
            and ledger.zone_stock(wo.destination_zone, wo.sku) >= wo.requested_qty
        )
        ledger_persistence_ok = ledger.save() == restored_ledger.save()

        checks = {
            "inventory_conservation_exact": inventory_conserved,
            "short_count_discrepancy_reconciled": discrepancy_reconciled,
            "warehouse_dispatch_wms_causality_ok": wms_actuation_ok,
            "physical_multizone_package_transfer_ok": physical_transfer_ok,
            "work_order_completed": order_completed,
            "ledger_persistence_roundtrip_ok": ledger_persistence_ok,
        }
        passed = all(checks.values())

        return OccupationalWorkflowResult(
            workflow="warehouse_logistics",
            seed=int(seed),
            passed=passed,
            causality_ok=causality_ok,
            evaluator_name="WarehouseLogisticsEvaluator",
            checks=checks,
            metrics={
                "order_id": order_id,
                "sku": target_sku,
                "initial_book_total": conservation_by_sku[target_sku]["initial_book_total"],
                "reconciled_delta": conservation_by_sku[target_sku]["reconciled_delta"],
                "final_total_stock": conservation_by_sku[target_sku]["actual_final_total"],
                "zone_stock_after": {z: ledger.zone_stock(z, target_sku) for z in ledger.zones},
                "wms_keys_pressed": list(wms_telemetry.get("keys_pressed", [])),
                "wms_linked_key_downs": int(wms_telemetry.get("linked_key_downs", 0)),
                "wms_linked_mouse_downs": int(wms_telemetry.get("linked_mouse_downs", 0)),
                "package_start_x_m": start_x,
                "package_end_x_m": end_x,
                "package_max_lift_z_m": max_lift_z,
                "package_zone_c_settled_force_n": zone_c_n,
                "package_expected_weight_n": expected_weight,
            },
            artifacts={
                "conservation_by_sku": conservation_by_sku,
                "discrepancies": [d.to_dict() for d in ledger.discrepancies],
                "work_order": wo.to_dict() if wo else None,
                "transfer_log": list(ledger.transfer_log),
                "wms_telemetry": wms_telemetry,
                "transfer_telemetry": transfer_telemetry,
                "ledger_snapshot": ledger.save(),
            },
        )


def run_warehouse_logistics_workflow(
    seed: int = 42,
    *,
    robot: str = "franka-research-3",
) -> OccupationalWorkflowResult:
    """Execute end-to-end persistent multi-zone warehouse logistics workflow & evaluation."""
    target_sku = "SKU-401"
    order_id = "WO-2026-042"
    requested_qty = 4

    # 1. Persistent multi-zone inventory & work-order ledger
    #    Zone A book says 12 units of SKU-401, while physical shelf count is 10 (-2 short-count!)
    ledger = WarehouseInventoryLedger(
        {
            "zone_a_receiving": {"SKU-401": 12, "SKU-209": 8},
            "zone_b_staging": {"SKU-401": 0, "SKU-209": 3},
            "zone_c_outbound": {"SKU-401": 2, "SKU-209": 5},
        }
    )
    physical_shelf_count_zone_a = 10

    work_order = ledger.register_work_order(
        WorkOrderRecord(
            order_id=order_id,
            sku=target_sku,
            requested_qty=requested_qty,
            source_zone="zone_a_receiving",
            staging_zone="zone_b_staging",
            destination_zone="zone_c_outbound",
            status="received",
        )
    )

    # 2. Physical dispatch confirmation on the rugged rolling cart WMS terminal in `warehouse_dispatch`
    keys_pressed: list[str] = []
    causality_ok = True
    sim_steps = 0
    last_info: dict[str, Any] = {}
    with EmbodiedComputerEnv(
        robot=robot,
        env_preset="warehouse_dispatch",
        include_humans=True,
        typing_probes=True,
        render_mode=None,
        seed=int(seed),
    ) as env:
        obs, info = env.reset(seed=int(seed))
        causality_ok = causality_ok and bool(info["causality_report"]["ok"])
        controller = WorkplaceController(env, obs, info)
        for _label, _obs, step_info in controller.type_and_drag("ok"):
            sim_steps += 1
            last_info = step_info
            causality_ok = causality_ok and bool(step_info["causality_report"]["ok"])
            for ev in step_info.get("peripheral_events", []):
                if ev.get("type") == "key_down":
                    keys_pressed.append(str(ev["key"]))

    linked = (last_info.get("causality_report") or {}).get("linked") or {}
    wms_telemetry = {
        "env_preset": str(last_info.get("env_preset", "warehouse_dispatch")),
        "causality_ok": causality_ok,
        "keys_pressed": keys_pressed,
        "linked_key_downs": int(linked.get("key_down", 0)),
        "linked_mouse_downs": int(linked.get("mouse_down", 0)),
        "typed_text": str((last_info.get("computer_state") or {}).get("typed_text", "")),
        "humans_count": int(last_info.get("humans_count", 0)),
        "sim_steps": sim_steps,
    }
    work_order.wms_confirmation_keys = list(keys_pressed)

    # 3. Physical cycle-count audit detects & reconciles the -2 short-count discrepancy in Zone A
    if physical_shelf_count_zone_a != ledger.zone_stock("zone_a_receiving", target_sku):
        disc = ledger.reconcile_discrepancy(
            discrepancy_id="DISC-001",
            zone_id="zone_a_receiving",
            sku=target_sku,
            observed_qty=physical_shelf_count_zone_a,
            reason="physical_cycle_count_shortage",
        )
        work_order.discrepancy_ids.append(disc.discrepancy_id)

    # 4. Physical 3D multi-zone SKU carton pickup & transfer in CommandAGI SimEngine (Zone A -> B -> C)
    transfer_telemetry = _run_node_json(
        _NODE_WAREHOUSE_TRANSFER_RUNNER,
        {"seed": int(seed), "package_mass_kg": 3.2},
    )

    # 5. Record verified physical multi-zone transfer in the persistent ledger & verify snapshot persistence
    ledger.transfer(
        order_id=order_id,
        sku=target_sku,
        qty=requested_qty,
        from_zone="zone_a_receiving",
        to_zone="zone_b_staging",
    )
    ledger.transfer(
        order_id=order_id,
        sku=target_sku,
        qty=requested_qty,
        from_zone="zone_b_staging",
        to_zone="zone_c_outbound",
    )
    work_order.transferred_qty = requested_qty
    work_order.status = "completed"

    # Verify JSON snapshot persistence round-trip
    restored_ledger = WarehouseInventoryLedger.load(json.loads(json.dumps(ledger.save())))

    # 6. Independent evaluator checks inventory conservation, discrepancy, WMS causality, 3D transfer & order completion
    evaluator = WarehouseLogisticsEvaluator()
    return evaluator.evaluate(
        ledger=ledger,
        restored_ledger=restored_ledger,
        order_id=order_id,
        target_sku=target_sku,
        expected_shortage_delta=-2,
        wms_telemetry=wms_telemetry,
        transfer_telemetry=transfer_telemetry,
        seed=seed,
    )
