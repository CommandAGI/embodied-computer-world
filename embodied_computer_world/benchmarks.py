"""Unified, physically honest multi-domain embodied intelligence benchmark suite.

Provides independent, non-cheating evaluators across six embodied domains, deterministic
domain randomization, explicit train vs. held-out generalization splits (robots,
environments, and tasks), and aggregate benchmark reporting:

  1. ``computer_work``         — Physical keyboard/mouse/desktop workflows with strict
                                  causality, fat-finger, self-collision, and energy checks.
  2. ``written_exam``          — Pure image-space RGB grading (luminance segmentation,
                                  8-connected components, geometric invariants, and
                                  rasterized digit/symbol correlation; ZERO intent peeking).
  3. ``musical_instrument``    — Pure acoustic waveform grading (narrowband Goertzel/DFT
                                  pitch accuracy in cents, onset timing, tonal SNR, and
                                  piano-vs-forte dynamic RMS contrast).
  4. ``electronics_repair``    — MNA nodal circuit telemetry (LED polarity/current bounds,
                                  short-circuit rejection) and mechanical fastener seating.
  5. ``scientific_lab``        — Analytical balance settled mass error, volumetric
                                  micropipette fluid conservation, and optical focus.
  6. ``everyday_manipulation`` — Articulated cabinet door angle, sliding drawer extension,
                                  and circuit-coupled room light intensity.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import asdict, dataclass, field
import math
from typing import Any, Mapping, Sequence

import numpy as np

from .catalog import RobotCatalog
from .env import WORKPLACE_PRESETS, RealismConfig

__all__ = [
    "ALL_DOMAINS",
    "DOMAIN_ENVIRONMENT_PRESETS",
    "ALL_ENVIRONMENT_PRESETS",
    "BenchmarkMetrics",
    "EvaluationOutcome",
    "BenchmarkTaskSpec",
    "BENCHMARK_SPLITS",
    "PhysicalEvaluator",
    "WrittenExamEvaluator",
    "PianoPerformanceEvaluator",
    "ElectronicsAssemblyEvaluator",
    "ScientificExperimentEvaluator",
    "EverydayManipulationEvaluator",
    "ComputerWorkflowEvaluator",
    "DomainPerturbation",
    "DomainRandomizer",
    "UnifiedEmbodiedBenchmarkSuite",
    "midi_to_freq",
    "goertzel_power",
]


# ---------------------------------------------------------------------------
# Constants: Domains & All 13 Varied Environment Presets
# ---------------------------------------------------------------------------

ALL_DOMAINS: tuple[str, ...] = (
    "computer_work",
    "written_exam",
    "musical_instrument",
    "electronics_repair",
    "scientific_lab",
    "everyday_manipulation",
)

DOMAIN_ENVIRONMENT_PRESETS: tuple[str, ...] = (
    "exam_classroom",
    "music_conservatory",
    "electronics_workbench",
    "scientific_lab",
    "home_living_room",
)

# 8 workplace suites from env.WORKPLACE_PRESETS + 5 embodied domain suites = 13 presets
ALL_ENVIRONMENT_PRESETS: tuple[str, ...] = tuple(WORKPLACE_PRESETS) + DOMAIN_ENVIRONMENT_PRESETS

# Keys that represent privileged ground-truth / agent intention and must NEVER be
# trusted by physical evaluators or exposed into agent observations.
_PRIVILEGED_SECRET_KEYS: frozenset[str] = frozenset(
    {
        "agent_intent",
        "intended_text",
        "intended_answer",
        "intended_symbol",
        "intended_notes",
        "claimed_answer",
        "claimed_success",
        "ground_truth",
        "answer_key",
        "evaluator_config",
        "secret_target",
        "privileged_state",
        "midi_commands",
        "stroke_labels",
    }
)


def _clamp(value: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return float(max(lo, min(hi, value)))


def _first_present(mapping: Mapping[str, Any], *keys: str, default: Any = None) -> Any:
    """Return the value for the first present non-None key (supports snake_case & camelCase)."""
    for k in keys:
        if k in mapping and mapping[k] is not None:
            return mapping[k]
    return default


# ---------------------------------------------------------------------------
# Core Data Structures
# ---------------------------------------------------------------------------


@dataclass
class BenchmarkMetrics:
    """Comprehensive per-episode physical benchmark metrics."""

    task_id: str
    domain: str
    robot: str
    env_preset: str
    split: str
    success: bool
    score: float
    completion_time_s: float
    energy_j: float
    motion_efficiency: float
    precision: float
    causality_violations: int
    self_collisions: int
    fat_finger_events: int
    recovery_count: int
    details: dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        self.score = _clamp(float(self.score), 0.0, 1.0)
        self.completion_time_s = max(0.0, float(self.completion_time_s))
        self.energy_j = max(0.0, float(self.energy_j))
        self.motion_efficiency = _clamp(float(self.motion_efficiency), 0.0, 1.0)
        self.precision = _clamp(float(self.precision), 0.0, 1.0)
        self.causality_violations = max(0, int(self.causality_violations))
        self.self_collisions = max(0, int(self.self_collisions))
        self.fat_finger_events = max(0, int(self.fat_finger_events))
        self.recovery_count = max(0, int(self.recovery_count))
        self.success = bool(self.success)
        if self.causality_violations > 0:
            self.success = False

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True)
class EvaluationOutcome:
    """Return structure from individual independent physical evaluators."""

    success: bool
    score: float
    precision: float
    details: dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        object.__setattr__(self, "score", _clamp(float(self.score), 0.0, 1.0))
        object.__setattr__(self, "precision", _clamp(float(self.precision), 0.0, 1.0))
        object.__setattr__(self, "success", bool(self.success))


@dataclass(frozen=True)
class BenchmarkTaskSpec:
    """Specification of a single benchmark task across any embodied domain."""

    task_id: str
    domain: str
    split: str
    title: str
    instruction: str
    default_env_preset: str
    difficulty: str = "medium"
    time_limit_s: float = 60.0
    energy_budget_j: float = 120.0
    evaluator_config: dict[str, Any] = field(default_factory=dict)
    allowed_env_presets: tuple[str, ...] = field(default_factory=tuple)
    tags: tuple[str, ...] = field(default_factory=tuple)

    def public_spec(self) -> dict[str, Any]:
        """Agent-visible task metadata (strictly omits privileged evaluator_config)."""
        return {
            "task_id": self.task_id,
            "domain": self.domain,
            "split": self.split,
            "title": self.title,
            "instruction": self.instruction,
            "env_preset": self.default_env_preset,
            "difficulty": self.difficulty,
            "time_limit_s": self.time_limit_s,
            "tags": list(self.tags),
        }


class PhysicalEvaluator(ABC):
    """Base protocol for physically honest, non-cheating domain evaluators."""

    domain: str = ""

    @abstractmethod
    def evaluate(
        self,
        artifacts: Mapping[str, Any],
        config: Mapping[str, Any] | None = None,
    ) -> EvaluationOutcome:
        """Grade physical episode evidence strictly from observable physical artifacts."""


# ---------------------------------------------------------------------------
# 1. WrittenExamEvaluator — Pure RGB Image-Space Grading (ZERO Intent Peeking)
# ---------------------------------------------------------------------------


def _connected_components_8(mask: np.ndarray, min_area: int = 4) -> list[dict[str, Any]]:
    """Pure NumPy/Python 8-connected component extractor via row-run Union-Find.

    Returns a list of component dicts with ``area``, ``bbox`` ``(y0, x0, y1, x1)``,
    and ``centroid`` ``(cy, cx)`` sorted by descending area.
    """
    h, w = mask.shape
    if h == 0 or w == 0 or not np.any(mask):
        return []

    parent: list[int] = []
    runs_per_row: list[list[tuple[int, int, int]]] = []  # (x_start, x_end_excl, run_id)

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def union(a: int, b: int) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            if ra < rb:
                parent[rb] = ra
            else:
                parent[ra] = rb

    for y in range(h):
        row = mask[y]
        if not np.any(row):
            runs_per_row.append([])
            continue
        padded = np.empty(w + 2, dtype=np.uint8)
        padded[0] = 0
        padded[-1] = 0
        padded[1:-1] = row.view(np.uint8)
        diffs = np.diff(padded.astype(np.int8))
        starts = np.flatnonzero(diffs == 1)
        ends = np.flatnonzero(diffs == -1)

        cur_runs: list[tuple[int, int, int]] = []
        prev_runs = runs_per_row[-1] if y > 0 else []
        p_idx = 0
        n_prev = len(prev_runs)

        for xs_np, xe_np in zip(starts, ends):
            xs = int(xs_np)
            xe = int(xe_np)
            rid = len(parent)
            parent.append(rid)
            cur_runs.append((xs, xe, rid))

            # Advance pointer to first previous run that could 8-connect (pxe >= xs)
            while p_idx < n_prev and prev_runs[p_idx][1] < xs:
                p_idx += 1
            j = p_idx
            while j < n_prev and prev_runs[j][0] <= xe:
                union(rid, prev_runs[j][2])
                j += 1
        runs_per_row.append(cur_runs)

    # Aggregate statistics per root component
    stats: dict[int, list[float]] = {}
    # [area, y0, x0, y1, x1, sum_y, sum_x]
    for y, row_runs in enumerate(runs_per_row):
        for xs, xe, rid in row_runs:
            root = find(rid)
            length = xe - xs
            sum_x = 0.5 * length * (xs + xe - 1)
            sum_y = float(y * length)
            st = stats.get(root)
            if st is None:
                stats[root] = [float(length), float(y), float(xs), float(y + 1), float(xe), sum_y, sum_x]
            else:
                st[0] += length
                if y < st[1]:
                    st[1] = float(y)
                if xs < st[2]:
                    st[2] = float(xs)
                if y + 1 > st[3]:
                    st[3] = float(y + 1)
                if xe > st[4]:
                    st[4] = float(xe)
                st[5] += sum_y
                st[6] += sum_x

    components: list[dict[str, Any]] = []
    for st in stats.values():
        area = int(st[0])
        if area < min_area:
            continue
        components.append(
            {
                "area": area,
                "bbox": (int(st[1]), int(st[2]), int(st[3]), int(st[4])),
                "centroid": (st[5] / area, st[6] / area),
            }
        )
    components.sort(key=lambda c: c["area"], reverse=True)
    return components


# Canonical normalized polyline stroke definitions (x, y in [0, 1], y top->bottom)
# used strictly as pure rasterized visual templates for digit/symbol correlation.
_SYMBOL_POLYLINES: dict[str, list[list[tuple[float, float]]]] = {
    "0": [[(0.25, 0.12), (0.75, 0.12), (0.85, 0.30), (0.85, 0.70), (0.75, 0.88), (0.25, 0.88), (0.15, 0.70), (0.15, 0.30), (0.25, 0.12)]],
    "1": [[(0.32, 0.25), (0.52, 0.12), (0.52, 0.88)], [(0.30, 0.88), (0.74, 0.88)]],
    "2": [[(0.20, 0.28), (0.35, 0.12), (0.70, 0.12), (0.82, 0.28), (0.78, 0.45), (0.20, 0.88), (0.84, 0.88)]],
    "3": [[(0.22, 0.18), (0.72, 0.12), (0.82, 0.28), (0.68, 0.48), (0.38, 0.50)], [(0.68, 0.50), (0.84, 0.68), (0.72, 0.88), (0.22, 0.84)]],
    "4": [[(0.68, 0.88), (0.68, 0.12), (0.18, 0.62), (0.86, 0.62)]],
    "5": [[(0.80, 0.12), (0.24, 0.12), (0.22, 0.48), (0.68, 0.46), (0.84, 0.64), (0.72, 0.88), (0.22, 0.84)]],
    "6": [[(0.75, 0.16), (0.36, 0.14), (0.18, 0.45), (0.18, 0.76), (0.36, 0.88), (0.72, 0.88), (0.84, 0.68), (0.72, 0.50), (0.20, 0.52)]],
    "7": [[(0.18, 0.12), (0.84, 0.12), (0.40, 0.88)]],
    "8": [
        [(0.30, 0.12), (0.70, 0.12), (0.80, 0.28), (0.70, 0.48), (0.30, 0.48), (0.20, 0.28), (0.30, 0.12)],
        [(0.30, 0.48), (0.70, 0.48), (0.84, 0.68), (0.72, 0.88), (0.28, 0.88), (0.16, 0.68), (0.30, 0.48)],
    ],
    "9": [[(0.80, 0.46), (0.30, 0.48), (0.18, 0.30), (0.30, 0.12), (0.72, 0.12), (0.82, 0.32), (0.80, 0.72), (0.58, 0.88), (0.24, 0.86)]],
    "A": [[(0.16, 0.88), (0.50, 0.12), (0.84, 0.88)], [(0.28, 0.60), (0.72, 0.60)]],
    "B": [
        [(0.22, 0.12), (0.22, 0.88)],
        [(0.22, 0.12), (0.68, 0.12), (0.80, 0.28), (0.66, 0.48), (0.22, 0.48)],
        [(0.22, 0.48), (0.72, 0.48), (0.84, 0.68), (0.70, 0.88), (0.22, 0.88)],
    ],
    "C": [[(0.80, 0.22), (0.58, 0.12), (0.30, 0.18), (0.18, 0.50), (0.30, 0.82), (0.58, 0.88), (0.80, 0.78)]],
    "D": [[(0.22, 0.12), (0.22, 0.88)], [(0.22, 0.12), (0.62, 0.14), (0.82, 0.36), (0.82, 0.64), (0.62, 0.86), (0.22, 0.88)]],
    "X": [[(0.18, 0.15), (0.82, 0.85)], [(0.82, 0.15), (0.18, 0.85)]],
    "+": [[(0.50, 0.18), (0.50, 0.82)], [(0.18, 0.50), (0.82, 0.50)]],
    "-": [[(0.18, 0.50), (0.82, 0.50)]],
    "=": [[(0.18, 0.36), (0.82, 0.36)], [(0.18, 0.64), (0.82, 0.64)]],
}


def _rasterize_polylines(polylines: Sequence[Sequence[tuple[float, float]]], size: int = 16) -> np.ndarray:
    """Rasterize normalized polylines onto a `size x size` float mask in [0, 1]."""
    grid = np.zeros((size, size), dtype=np.float64)
    scale = float(size - 1)
    for stroke in polylines:
        for (x0, y0), (x1, y1) in zip(stroke[:-1], stroke[1:]):
            steps = max(2, int(math.hypot((x1 - x0) * scale, (y1 - y0) * scale) * 3))
            xs = np.linspace(x0 * scale, x1 * scale, steps)
            ys = np.linspace(y0 * scale, y1 * scale, steps)
            ix = np.clip(np.round(xs).astype(int), 0, size - 1)
            iy = np.clip(np.round(ys).astype(int), 0, size - 1)
            grid[iy, ix] = 1.0
    return grid


def _soft_blur_3x3(img: np.ndarray) -> np.ndarray:
    """Lightweight separable 3x3 Gaussian-like blur for stroke-alignment tolerance."""
    padded = np.pad(img, 1, mode="constant", constant_values=0.0)
    h = 0.25 * padded[:, :-2] + 0.50 * padded[:, 1:-1] + 0.25 * padded[:, 2:]
    out = 0.25 * h[:-2, :] + 0.50 * h[1:-1, :] + 0.25 * h[2:, :]
    mx = float(out.max())
    return out / mx if mx > 1e-9 else out


def _resample_mask_to_grid(mask: np.ndarray, size: int = 16, pad: int = 1) -> np.ndarray:
    """Crop tightly around True pixels in `mask` and resample into a centered `size x size` grid."""
    ys, xs = np.nonzero(mask)
    if ys.size == 0:
        return np.zeros((size, size), dtype=np.float64)
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    crop = mask[y0:y1, x0:x1].astype(np.float64)
    ch, cw = crop.shape
    inner = max(2, size - 2 * pad)

    # Preserve aspect ratio unless extremely thin (like '1' or '-')
    aspect = cw / max(1.0, float(ch))
    if aspect >= 1.0:
        tw = inner
        th = max(2, int(round(inner / min(aspect, 4.0))))
    else:
        th = inner
        tw = max(2, int(round(inner * max(aspect, 0.25))))

    # Area-preserving nearest/bin max pooling so thin 1px strokes never disappear
    out = np.zeros((size, size), dtype=np.float64)
    oy = (size - th) // 2
    ox = (size - tw) // 2
    for ty in range(th):
        sy0 = int(math.floor(ty * ch / th))
        sy1 = max(sy0 + 1, int(math.ceil((ty + 1) * ch / th)))
        for tx in range(tw):
            sx0 = int(math.floor(tx * cw / tw))
            sx1 = max(sx0 + 1, int(math.ceil((tx + 1) * cw / tw)))
            out[oy + ty, ox + tx] = float(crop[sy0:sy1, sx0:sx1].max())
    return out


_SYMBOL_TEMPLATES_16: dict[str, np.ndarray] = {
    sym: _soft_blur_3x3(_resample_mask_to_grid(_rasterize_polylines(strokes, size=48) > 0.5, size=16, pad=1))
    for sym, strokes in _SYMBOL_POLYLINES.items()
}


class WrittenExamEvaluator(PhysicalEvaluator):
    """Grades handwritten/drawn exam pages STRICTLY from raw RGB pixels (`H x W x 3` uint8).

    Never inspects agent intent strings, trajectory labels, or privileged metadata.
    """

    domain = "written_exam"

    def evaluate(
        self,
        artifacts: Mapping[str, Any],
        config: Mapping[str, Any] | None = None,
    ) -> EvaluationOutcome:
        cfg = dict(config or {})
        raw_img = _first_present(artifacts, "page_rgb", "page_image", "image_rgb", "rgb")
        if raw_img is None:
            return EvaluationOutcome(
                success=False,
                score=0.0,
                precision=0.0,
                details={"error": "missing_page_rgb", "ink_pixels": 0},
            )

        img = np.asarray(raw_img)
        if img.ndim != 3 or img.shape[2] < 3:
            raise ValueError(f"Expected HxWx3 RGB page image, got shape {img.shape}")
        rgb = img[:, :, :3].astype(np.float64)
        h, w = rgb.shape[:2]

        # 1. Pure image-space luminance & paper background estimation
        luma = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
        border = np.concatenate([luma[0, :], luma[-1, :], luma[:, 0], luma[:, -1]])
        bg_luma = max(float(np.percentile(luma, 90)), float(np.median(border)))
        if bg_luma < 60.0:
            # All-black / unlit corrupted page cannot pass
            return EvaluationOutcome(
                success=False,
                score=0.0,
                precision=0.0,
                details={"error": "invalid_dark_page", "bg_luma": round(bg_luma, 2)},
            )

        contrast_thresh = float(cfg.get("contrast_threshold", 28.0))
        eff_thresh = max(contrast_thresh, 0.14 * bg_luma)
        darkness = np.clip(bg_luma - luma, 0.0, 255.0)
        ink_mask = (darkness >= eff_thresh) & (luma < 225.0)

        # Resolve target Region of Interest (normalized [x0, y0, x1, y1] in 0..1)
        roi_norm = cfg.get("target_roi", (0.0, 0.0, 1.0, 1.0))
        rx0 = max(0, min(w - 1, int(round(float(roi_norm[0]) * w))))
        ry0 = max(0, min(h - 1, int(round(float(roi_norm[1]) * h))))
        rx1 = max(rx0 + 1, min(w, int(round(float(roi_norm[2]) * w))))
        ry1 = max(ry0 + 1, min(h, int(round(float(roi_norm[3]) * h))))

        roi_mask = ink_mask[ry0:ry1, rx0:rx1]
        roi_area = max(1, (ry1 - ry0) * (rx1 - rx0))
        roi_ink_pixels = int(roi_mask.sum())
        total_ink_pixels = int(ink_mask.sum())
        outside_ink_pixels = total_ink_pixels - roi_ink_pixels
        outside_area = max(1, h * w - roi_area)
        roi_density = roi_ink_pixels / float(roi_area)
        outside_density = outside_ink_pixels / float(outside_area) if h * w > roi_area else 0.0

        min_comp_px = int(cfg.get("min_component_pixels", 4))
        components = _connected_components_8(roi_mask, min_area=min_comp_px)
        min_ink_pixels = int(cfg.get("min_ink_pixels", max(12, int(0.002 * roi_area))))

        if roi_ink_pixels < min_ink_pixels or not components:
            return EvaluationOutcome(
                success=False,
                score=0.0,
                precision=0.0,
                details={
                    "reason": "blank_or_insufficient_ink",
                    "bg_luma": round(bg_luma, 2),
                    "roi_ink_pixels": roi_ink_pixels,
                    "roi_density": round(roi_density, 5),
                    "num_components": len(components),
                },
            )

        # Anti-cheat: reject full-page blackout / massive scribbling outside target box
        spill_penalty = 1.0
        if h * w > roi_area and outside_density > 0.12:
            spill_penalty = _clamp(1.0 - (outside_density - 0.12) / 0.25, 0.0, 1.0)

        target_kind = str(cfg.get("target_kind", cfg.get("shape", "answer_box"))).strip().lower()
        pass_threshold = float(cfg.get("pass_threshold", 0.75))

        if target_kind in ("answer_box", "fill_box", "bubble"):
            score, precision, extra = self._grade_answer_box(roi_mask, roi_density, outside_density, cfg)
        elif target_kind in ("line", "line_segment"):
            score, precision, extra = self._grade_line(roi_mask, cfg)
        elif target_kind in ("circle", "ring"):
            score, precision, extra = self._grade_circle(roi_mask, cfg)
        elif target_kind in ("box", "rectangle", "square"):
            score, precision, extra = self._grade_box(roi_mask, cfg)
        elif target_kind in ("check", "checkmark"):
            score, precision, extra = self._grade_checkmark(roi_mask, cfg)
        elif target_kind in ("digit", "symbol", "text"):
            target_symbol = str(cfg.get("target_symbol", cfg.get("target_text", "4"))).strip().upper()
            score, precision, extra = self._grade_symbol(roi_mask, components, target_symbol, cfg)
        else:
            raise ValueError(f"Unsupported WrittenExamEvaluator target_kind={target_kind!r}")

        final_score = _clamp(score * spill_penalty, 0.0, 1.0)
        final_precision = _clamp(precision * spill_penalty, 0.0, 1.0)
        success = final_score >= pass_threshold and spill_penalty >= 0.5

        details: dict[str, Any] = {
            "target_kind": target_kind,
            "bg_luma": round(bg_luma, 2),
            "roi_px": (rx0, ry0, rx1, ry1),
            "roi_ink_pixels": roi_ink_pixels,
            "roi_density": round(roi_density, 5),
            "outside_density": round(outside_density, 5),
            "spill_penalty": round(spill_penalty, 4),
            "num_components": len(components),
            "largest_bbox": components[0]["bbox"],
        }
        details.update(extra)
        return EvaluationOutcome(success=success, score=final_score, precision=final_precision, details=details)

    @staticmethod
    def _grade_answer_box(
        roi_mask: np.ndarray,
        roi_density: float,
        outside_density: float,
        cfg: Mapping[str, Any],
    ) -> tuple[float, float, dict[str, Any]]:
        min_d = float(cfg.get("min_density", 0.06))
        max_d = float(cfg.get("max_density", 0.92))
        if roi_density < min_d:
            density_score = roi_density / max(min_d, 1e-6)
        elif roi_density > max_d:
            density_score = _clamp(1.0 - (roi_density - max_d) / max(1.0 - max_d, 0.05), 0.0, 1.0)
        else:
            density_score = 1.0

        # Check stroke is reasonably centered inside answer box (not just border smudge)
        ys, xs = np.nonzero(roi_mask)
        rh, rw = roi_mask.shape
        cy_norm = float(ys.mean()) / max(1.0, float(rh - 1))
        cx_norm = float(xs.mean()) / max(1.0, float(rw - 1))
        center_err = math.hypot(cx_norm - 0.5, cy_norm - 0.5)
        centering_score = _clamp(1.0 - max(0.0, center_err - 0.20) / 0.35, 0.0, 1.0)

        clean_score = _clamp(1.0 - outside_density / 0.15, 0.0, 1.0)
        score = 0.55 * density_score + 0.25 * centering_score + 0.20 * clean_score
        return score, centering_score * clean_score, {
            "density_score": round(density_score, 4),
            "centering_score": round(centering_score, 4),
            "clean_score": round(clean_score, 4),
        }

    @staticmethod
    def _grade_line(roi_mask: np.ndarray, cfg: Mapping[str, Any]) -> tuple[float, float, dict[str, Any]]:
        ys, xs = np.nonzero(roi_mask)
        rh, rw = roi_mask.shape
        pts = np.column_stack([xs.astype(np.float64), ys.astype(np.float64)])
        mean = pts.mean(axis=0)
        centered = pts - mean
        cov = (centered.T @ centered) / max(1, len(pts))
        eigvals, eigvecs = np.linalg.eigh(cov)
        lam2, lam1 = max(0.0, float(eigvals[0])), max(1e-9, float(eigvals[1]))
        v1 = eigvecs[:, 1]

        proj = centered @ v1
        length_px = float(proj.max() - proj.min())
        min_span_px = float(cfg.get("min_span_px", 0.25 * min(rh, rw)))
        length_factor = _clamp(length_px / max(min_span_px, 1.0), 0.0, 1.0)

        elongation = _clamp(1.0 - math.sqrt(lam2 / lam1) / 0.35, 0.0, 1.0)
        perp_rms = math.sqrt(lam2)
        straightness = _clamp(1.0 - (perp_rms / max(length_px, 1.0)) / 0.10, 0.0, 1.0)

        # Continuity along principal line
        n_bins = 12
        bin_idx = np.clip(((proj - proj.min()) / max(length_px, 1e-6) * n_bins).astype(int), 0, n_bins - 1)
        continuity = float(len(np.unique(bin_idx))) / n_bins

        angle_deg = float(math.degrees(math.atan2(v1[1], v1[0])) % 180.0)
        angle_factor = 1.0
        if "target_angle_deg" in cfg and cfg["target_angle_deg"] is not None:
            target_ang = float(cfg["target_angle_deg"]) % 180.0
            diff = abs(angle_deg - target_ang)
            diff = min(diff, 180.0 - diff)
            tol = float(cfg.get("angle_tol_deg", 18.0))
            angle_factor = _clamp(1.0 - max(0.0, diff - 4.0) / max(tol, 1.0), 0.0, 1.0)

        score = (0.40 * elongation + 0.35 * straightness + 0.25 * continuity) * length_factor * angle_factor
        precision = straightness * angle_factor
        return score, precision, {
            "length_px": round(length_px, 2),
            "elongation": round(elongation, 4),
            "straightness": round(straightness, 4),
            "continuity": round(continuity, 4),
            "angle_deg": round(angle_deg, 2),
            "angle_factor": round(angle_factor, 4),
        }

    @staticmethod
    def _grade_circle(roi_mask: np.ndarray, cfg: Mapping[str, Any]) -> tuple[float, float, dict[str, Any]]:
        ys, xs = np.nonzero(roi_mask)
        rh, rw = roi_mask.shape
        x0, x1 = float(xs.min()), float(xs.max())
        y0, y1 = float(ys.min()), float(ys.max())
        bw, bh = max(1.0, x1 - x0), max(1.0, y1 - y0)
        cx = 0.5 * (0.5 * (x0 + x1) + float(xs.mean()))
        cy = 0.5 * (0.5 * (y0 + y1) + float(ys.mean()))

        dx = xs.astype(np.float64) - cx
        dy = ys.astype(np.float64) - cy
        radii = np.hypot(dx, dy)
        r_mean = float(radii.mean())
        r_std = float(radii.std())

        min_radius_px = float(cfg.get("min_radius_px", 0.12 * min(rh, rw)))
        size_factor = _clamp(r_mean / max(min_radius_px, 1.0), 0.0, 1.0)

        cv_r = r_std / max(r_mean, 1e-6)
        ring_score = _clamp(1.0 - max(0.0, cv_r - 0.06) / 0.24, 0.0, 1.0)

        angles = np.arctan2(dy, dx)
        n_sectors = 16
        sector_idx = np.clip(((angles + math.pi) / (2.0 * math.pi) * n_sectors).astype(int), 0, n_sectors - 1)
        angular_cov = float(len(np.unique(sector_idx))) / n_sectors

        # Hollow interior check (reject solid filled blobs)
        yy, xx = np.ogrid[:rh, :rw]
        inner_disk = ((xx - cx) ** 2 + (yy - cy) ** 2) <= (0.45 * r_mean) ** 2
        inner_area = int(inner_disk.sum())
        interior_density = float(roi_mask[inner_disk].sum()) / max(1, inner_area)
        hollow_score = _clamp(1.0 - interior_density / 0.20, 0.0, 1.0)

        aspect = min(bw, bh) / max(bw, bh)
        aspect_score = _clamp((aspect - 0.45) / 0.45, 0.0, 1.0)

        # Reject squares/boxes: a circle has little ink near the 4 corners of its bounding box
        corner_r = 0.18 * min(bw, bh)
        corners = [(x0, y0), (x1, y0), (x0, y1), (x1, y1)]
        corner_hits = sum(1 for (qx, qy) in corners if np.any(np.hypot(xs - qx, ys - qy) <= corner_r))
        roundness_guard = 1.0 if corner_hits <= 1 else _clamp(1.0 - 0.25 * (corner_hits - 1), 0.35, 1.0)

        raw_score = 0.38 * ring_score + 0.30 * angular_cov + 0.20 * hollow_score + 0.12 * aspect_score
        score = raw_score * size_factor * roundness_guard
        precision = ring_score * aspect_score * roundness_guard
        return score, precision, {
            "radius_mean_px": round(r_mean, 2),
            "radius_cv": round(cv_r, 4),
            "ring_score": round(ring_score, 4),
            "angular_coverage": round(angular_cov, 4),
            "hollow_score": round(hollow_score, 4),
            "aspect": round(aspect, 4),
            "corner_hits": corner_hits,
        }

    @staticmethod
    def _grade_box(roi_mask: np.ndarray, cfg: Mapping[str, Any]) -> tuple[float, float, dict[str, Any]]:
        ys, xs = np.nonzero(roi_mask)
        rh, rw = roi_mask.shape
        x0, x1 = int(xs.min()), int(xs.max())
        y0, y1 = int(ys.min()), int(ys.max())
        bw, bh = max(1, x1 - x0), max(1, y1 - y0)

        min_span = float(cfg.get("min_span_px", 0.20 * min(rh, rw)))
        size_factor = _clamp(min(bw, bh) / max(min_span, 1.0), 0.0, 1.0)

        band = max(2.0, 0.16 * min(bw, bh))
        near_left = (xs - x0) <= band
        near_right = (x1 - xs) <= band
        near_top = (ys - y0) <= band
        near_bottom = (y1 - ys) <= band
        on_perimeter = near_left | near_right | near_top | near_bottom
        perimeter_fraction = float(on_perimeter.mean())

        def _edge_cov(coords: np.ndarray, lo: float, span: float) -> float:
            if coords.size == 0 or span <= 0:
                return 0.0
            bins = np.clip(((coords - lo) / span * 10).astype(int), 0, 9)
            return float(len(np.unique(bins))) / 10.0

        edge_cov = 0.25 * (
            _edge_cov(xs[near_top], x0, bw)
            + _edge_cov(xs[near_bottom], x0, bw)
            + _edge_cov(ys[near_left], y0, bh)
            + _edge_cov(ys[near_right], y0, bh)
        )

        # Hollow interior check
        ix0 = x0 + max(1, int(round(0.25 * bw)))
        ix1 = x1 - max(1, int(round(0.25 * bw)))
        iy0 = y0 + max(1, int(round(0.25 * bh)))
        iy1 = y1 - max(1, int(round(0.25 * bh)))
        if ix1 > ix0 and iy1 > iy0:
            interior_density = float(roi_mask[iy0:iy1, ix0:ix1].mean())
        else:
            interior_density = 1.0
        hollow_score = _clamp(1.0 - interior_density / 0.20, 0.0, 1.0)

        # Corner presence check (distinguishes box from circle!)
        corner_r = max(2.5, 0.20 * min(bw, bh))
        corners = [(x0, y0), (x1, y0), (x0, y1), (x1, y1)]
        corner_hits = sum(1 for (qx, qy) in corners if np.any(np.hypot(xs - qx, ys - qy) <= corner_r))
        corner_score = corner_hits / 4.0

        score = (0.28 * perimeter_fraction + 0.30 * edge_cov + 0.20 * hollow_score + 0.22 * corner_score) * size_factor
        precision = perimeter_fraction * corner_score
        return score, precision, {
            "bbox_wh": (bw, bh),
            "perimeter_fraction": round(perimeter_fraction, 4),
            "edge_coverage": round(edge_cov, 4),
            "hollow_score": round(hollow_score, 4),
            "corner_score": round(corner_score, 4),
        }

    @staticmethod
    def _grade_checkmark(roi_mask: np.ndarray, cfg: Mapping[str, Any]) -> tuple[float, float, dict[str, Any]]:
        ys, xs = np.nonzero(roi_mask)
        rh, rw = roi_mask.shape
        x0, x1 = float(xs.min()), float(xs.max())
        y0, y1 = float(ys.min()), float(ys.max())
        bw, bh = max(1.0, x1 - x0), max(1.0, y1 - y0)

        min_span = float(cfg.get("min_span_px", 0.16 * min(rh, rw)))
        size_factor = _clamp(min(bw, bh) / max(min_span, 1.0), 0.0, 1.0)

        nx = (xs.astype(np.float64) - x0) / bw
        ny = (ys.astype(np.float64) - y0) / bh

        # Bottom vertex location
        bottom_pts = nx[ny >= 0.80]
        if bottom_pts.size == 0:
            return 0.0, 0.0, {"reason": "no_bottom_vertex"}
        x_vertex = float(np.median(bottom_pts))
        vertex_score = _clamp(1.0 - abs(x_vertex - 0.34) / 0.32, 0.0, 1.0)

        left_mask = nx <= x_vertex + 0.04
        right_mask = nx >= x_vertex - 0.04

        def _corr(a: np.ndarray, b: np.ndarray) -> float:
            if a.size < 4 or float(a.std()) < 1e-6 or float(b.std()) < 1e-6:
                return 0.0
            return float(np.corrcoef(a, b)[0, 1])

        # Image y increases downward: left leg slopes down (+corr), right leg slopes up (-corr)
        left_corr = _corr(nx[left_mask], ny[left_mask])
        right_corr = _corr(nx[right_mask], ny[right_mask])
        left_score = _clamp((left_corr - 0.25) / 0.65, 0.0, 1.0)
        right_score = _clamp((-right_corr - 0.35) / 0.60, 0.0, 1.0)

        # Right tip should rise higher (smaller y) than left tip
        left_top = float(ny[nx <= max(0.18, x_vertex * 0.6)].min()) if np.any(nx <= max(0.18, x_vertex * 0.6)) else 1.0
        right_top = float(ny[nx >= 0.78].min()) if np.any(nx >= 0.78) else 1.0
        asymmetry_score = 1.0 if (right_top <= 0.25 and left_top > right_top + 0.12) else _clamp(
            (left_top - right_top) / 0.30, 0.0, 1.0
        )

        # Reject solid filled rectangles
        bbox_density = float(roi_mask[int(y0) : int(y1) + 1, int(x0) : int(x1) + 1].mean())
        sparsity_score = _clamp(1.0 - max(0.0, bbox_density - 0.45) / 0.35, 0.0, 1.0)

        score = (
            0.25 * vertex_score
            + 0.28 * left_score
            + 0.32 * right_score
            + 0.15 * asymmetry_score
        ) * size_factor * sparsity_score
        precision = 0.5 * (left_score + right_score) * sparsity_score
        return score, precision, {
            "x_vertex": round(x_vertex, 4),
            "left_corr": round(left_corr, 4),
            "right_corr": round(right_corr, 4),
            "asymmetry_score": round(asymmetry_score, 4),
            "bbox_density": round(bbox_density, 4),
        }

    @staticmethod
    def _grade_symbol(
        roi_mask: np.ndarray,
        components: list[dict[str, Any]],
        target_symbol: str,
        cfg: Mapping[str, Any],
    ) -> tuple[float, float, dict[str, Any]]:
        chars = [ch for ch in target_symbol if ch in _SYMBOL_TEMPLATES_16]
        if not chars:
            raise ValueError(f"Unsupported target_symbol {target_symbol!r}; supported: {sorted(_SYMBOL_TEMPLATES_16)}")

        # Segment horizontal character sub-masks
        if len(chars) == 1:
            sub_masks = [roi_mask]
        else:
            # Group connected components into horizontally ordered glyph clusters
            sorted_comps = sorted(components, key=lambda c: c["bbox"][1])
            clusters: list[list[int]] = []  # [y0, x0, y1, x1]
            for c in sorted_comps:
                y0, x0, y1, x1 = c["bbox"]
                if clusters and x0 <= clusters[-1][3] + 2:
                    prev = clusters[-1]
                    prev[0] = min(prev[0], y0)
                    prev[1] = min(prev[1], x0)
                    prev[2] = max(prev[2], y1)
                    prev[3] = max(prev[3], x1)
                else:
                    clusters.append([y0, x0, y1, x1])
            if len(clusters) != len(chars):
                # Fallback: even vertical split across total ink x-span
                ys, xs = np.nonzero(roi_mask)
                gx0, gx1 = int(xs.min()), int(xs.max()) + 1
                edges = np.linspace(gx0, gx1, len(chars) + 1).round().astype(int)
                sub_masks = [roi_mask[:, edges[i] : max(edges[i] + 1, edges[i + 1])] for i in range(len(chars))]
            else:
                sub_masks = [roi_mask[y0:y1, x0:x1] for (y0, x0, y1, x1) in clusters]

        char_scores: list[float] = []
        best_matches: list[str] = []
        margins: list[float] = []

        for ch, sub in zip(chars, sub_masks):
            glyph = _soft_blur_3x3(_resample_mask_to_grid(sub, size=16, pad=1))
            g_norm = float(np.linalg.norm(glyph))
            if g_norm < 1e-9:
                char_scores.append(0.0)
                best_matches.append("?")
                margins.append(0.0)
                continue

            sims: dict[str, float] = {}
            for sym, tmpl in _SYMBOL_TEMPLATES_16.items():
                t_norm = float(np.linalg.norm(tmpl))
                cos_sim = float(np.sum(glyph * tmpl)) / max(g_norm * t_norm, 1e-9)
                # Penalize overfilled blocks via soft-Dice term
                dice = float(2.0 * np.sum(np.minimum(glyph, tmpl))) / max(float(glyph.sum() + tmpl.sum()), 1e-9)
                sims[sym] = 0.55 * cos_sim + 0.45 * dice

            target_sim = sims[ch]
            best_sym = max(sims, key=sims.__getitem__)
            best_other_sim = max(v for k, v in sims.items() if k != ch)
            margin = target_sim - best_other_sim

            # Anti-confusion gate: if a rival template matches strictly better by > 0.08, penalize sharply
            if best_sym != ch and margin < -0.08:
                char_score = _clamp(target_sim * 0.45, 0.0, 0.55)
            else:
                bonus = _clamp(margin * 0.6, -0.20, 0.15)
                char_score = _clamp(target_sim + bonus, 0.0, 1.0)

            char_scores.append(char_score)
            best_matches.append(best_sym)
            margins.append(round(margin, 4))

        score = float(np.mean(char_scores))
        match_acc = sum(1 for a, b in zip(chars, best_matches) if a == b) / len(chars)
        precision = 0.6 * score + 0.4 * match_acc
        return score, precision, {
            "target_symbol": target_symbol,
            "recognized_symbols": "".join(best_matches),
            "char_scores": [round(s, 4) for s in char_scores],
            "template_margins": margins,
        }


# ---------------------------------------------------------------------------
# 2. PianoPerformanceEvaluator — Pure Acoustic Waveform Grading
# ---------------------------------------------------------------------------


def midi_to_freq(midi: float, a4_hz: float = 440.0) -> float:
    """Convert MIDI note number to equal-temperament frequency in Hz (`440 * 2^((m-69)/12)`)."""
    return float(a4_hz * (2.0 ** ((float(midi) - 69.0) / 12.0)))


def goertzel_power(samples: np.ndarray, freq_hz: float, sample_rate: float) -> float:
    """Exact narrowband Goertzel / single-frequency DFT power at `freq_hz` with Hann windowing."""
    x = np.asarray(samples, dtype=np.float64)
    n = x.size
    if n < 8 or freq_hz <= 0.0 or freq_hz >= 0.49 * sample_rate:
        return 0.0
    w = np.hanning(n)
    xw = x * w
    w_sum = float(w.sum())
    if w_sum <= 1e-12:
        return 0.0
    omega = 2.0 * math.pi * freq_hz / float(sample_rate)
    idx = np.arange(n, dtype=np.float64)
    re = float(np.dot(xw, np.cos(omega * idx)))
    im = float(np.dot(xw, np.sin(omega * idx)))
    # Amplitude-squared normalized so a unit sine wave A*sin(wt) yields power = A^2 / 4 (mean square = A^2/2)
    return float(2.0 * (re * re + im * im) / (w_sum * w_sum))


class PianoPerformanceEvaluator(PhysicalEvaluator):
    """Grades musical performance STRICTLY from physical audio waveforms (`float32`, `sample_rate`).

    Performs narrowband Goertzel/DFT pitch energy analysis at target MIDI note frequencies,
    verifies acoustic cents error, physical onset timing, tonal SNR against rival semitones,
    and dynamic velocity contrast (piano vs. forte RMS ratio).
    """

    domain = "musical_instrument"

    def evaluate(
        self,
        artifacts: Mapping[str, Any],
        config: Mapping[str, Any] | None = None,
    ) -> EvaluationOutcome:
        cfg = dict(config or {})
        raw_audio = _first_present(artifacts, "audio", "waveform", "audio_waveform")
        sr = int(_first_present(artifacts, "sample_rate", "audio_sample_rate", default=cfg.get("sample_rate", 16_000)))
        if raw_audio is None:
            return EvaluationOutcome(
                success=False,
                score=0.0,
                precision=0.0,
                details={"error": "missing_audio_waveform"},
            )

        arr = np.asarray(raw_audio, dtype=np.float64)
        if arr.ndim == 2:
            # Handle both (2, N) and (N, 2) stereo audio by averaging to mono
            mono = arr.mean(axis=0) if arr.shape[0] <= 4 and arr.shape[1] > arr.shape[0] else arr.mean(axis=1)
        elif arr.ndim == 1:
            mono = arr
        else:
            raise ValueError(f"Expected 1D mono or 2D stereo audio array, got shape {arr.shape}")

        if mono.size == 0 or sr <= 0:
            return EvaluationOutcome(success=False, score=0.0, precision=0.0, details={"error": "empty_audio"})

        overall_rms = float(np.sqrt(np.mean(mono * mono)))
        min_rms = float(cfg.get("min_rms", 1e-3))
        if overall_rms < min_rms:
            return EvaluationOutcome(
                success=False,
                score=0.0,
                precision=0.0,
                details={"reason": "silence", "overall_rms": overall_rms},
            )

        target_notes: list[dict[str, Any]] = list(cfg.get("target_notes", []))
        if not target_notes:
            # Default single-note check (Middle C4)
            target_notes = [{"midi": 60, "onset_s": 0.05, "duration_s": 0.45}]

        max_cents_err = float(cfg.get("max_cents_error", 35.0))
        max_onset_err_s = float(cfg.get("max_onset_error_s", 0.12))
        timing_margin_s = float(cfg.get("timing_margin_s", 0.08))
        min_tonal_ratio = float(cfg.get("min_tonal_ratio", 0.08))
        min_rival_ratio = float(cfg.get("min_rival_ratio", 1.5))
        pass_threshold = float(cfg.get("pass_threshold", 0.75))

        cents_grid = np.arange(-50.0, 51.0, 2.0)
        note_reports: list[dict[str, Any]] = []
        piano_rms_vals: list[float] = []
        forte_rms_vals: list[float] = []
        note_scores: list[float] = []
        pitch_precisions: list[float] = []

        total_dur_s = mono.size / float(sr)

        for idx, note in enumerate(target_notes):
            midi = float(note["midi"])
            onset_s = float(note.get("onset_s", 0.0))
            duration_s = float(note.get("duration_s", 0.4))
            dynamic = str(note.get("dynamic", "")).strip().lower()

            w_start_s = max(0.0, onset_s - timing_margin_s)
            w_end_s = min(total_dur_s, onset_s + duration_s + timing_margin_s)
            i0 = int(round(w_start_s * sr))
            i1 = int(round(w_end_s * sr))
            seg = mono[i0:i1]
            if seg.size < int(0.03 * sr):
                note_reports.append({"index": idx, "midi": midi, "detected": False, "reason": "window_out_of_bounds"})
                note_scores.append(0.0)
                pitch_precisions.append(0.0)
                continue

            # Short-time RMS envelope (10 ms frame, 5 ms hop) for acoustic onset detection
            frame_n = max(16, int(round(0.010 * sr)))
            hop_n = max(8, int(round(0.005 * sr)))
            n_frames = max(1, 1 + (seg.size - frame_n) // hop_n)
            env = np.array(
                [math.sqrt(float(np.mean(seg[f * hop_n : f * hop_n + frame_n] ** 2))) for f in range(n_frames)],
                dtype=np.float64,
            )
            peak_env = float(env.max())
            if peak_env < min_rms:
                note_reports.append({"index": idx, "midi": midi, "detected": False, "reason": "silent_window"})
                note_scores.append(0.0)
                pitch_precisions.append(0.0)
                continue

            onset_thresh = max(min_rms, 0.22 * peak_env)
            onset_frame = int(np.argmax(env >= onset_thresh))
            detected_onset_s = w_start_s + (onset_frame * hop_n) / float(sr)
            onset_err_s = abs(detected_onset_s - onset_s)

            # Extract body segment starting at detected onset for clean pitch analysis
            body_i0 = int(round(detected_onset_s * sr))
            body_i1 = min(mono.size, int(round((detected_onset_s + max(0.08, duration_s * 0.85)) * sr)))
            body = mono[body_i0:body_i1]
            if body.size < max(64, int(0.04 * sr)):
                body = seg

            body_rms = float(np.sqrt(np.mean(body * body)))
            if dynamic in ("p", "pp", "piano"):
                piano_rms_vals.append(body_rms)
            elif dynamic in ("f", "ff", "forte"):
                forte_rms_vals.append(body_rms)

            f0 = midi_to_freq(midi)
            # Fine cents scan around fundamental f0
            powers = [goertzel_power(body, f0 * (2.0 ** (c / 1200.0)), sr) for c in cents_grid]
            best_i = int(np.argmax(powers))
            best_cents = float(cents_grid[best_i])
            f0_power = float(powers[best_i])
            f_peak = f0 * (2.0 ** (best_cents / 1200.0))

            # Include 2nd and 3rd harmonic power (real piano strings have rich overtones!)
            harm_power = 0.0
            for h_mult in (2, 3):
                fh = f_peak * h_mult
                if fh < 0.45 * sr:
                    harm_power += goertzel_power(body, fh, sr)

            # Total signal mean-square power in windowed body
            w_body = body * np.hanning(body.size)
            total_power = float(np.mean(w_body * w_body)) * (8.0 / 3.0)  # Hann power correction
            tonal_ratio = (f0_power + harm_power) / max(total_power, 1e-12)

            # Rival semitone comparison (check +-1..+-6 semitones around target MIDI)
            rival_powers = []
            for semi in range(-6, 7):
                if semi == 0:
                    continue
                fr = midi_to_freq(midi + semi)
                if 20.0 < fr < 0.46 * sr:
                    rival_powers.append(goertzel_power(body, fr, sr))
            max_rival = max(rival_powers) if rival_powers else 0.0
            rival_ratio = f0_power / max(max_rival, 1e-12)

            cents_err = abs(best_cents)
            pitch_valid = (tonal_ratio >= min_tonal_ratio) and (rival_ratio >= min_rival_ratio)
            if not pitch_valid:
                pitch_score = 0.0
                note_score = 0.0
            else:
                pitch_score = _clamp(1.0 - max(0.0, cents_err - 4.0) / max(max_cents_err, 1.0), 0.0, 1.0)
                timing_score = _clamp(1.0 - max(0.0, onset_err_s - 0.015) / max(max_onset_err_s, 1e-3), 0.0, 1.0)
                note_score = 0.75 * pitch_score + 0.25 * timing_score

            note_scores.append(note_score)
            pitch_precisions.append(pitch_score)
            note_reports.append(
                {
                    "index": idx,
                    "midi": midi,
                    "target_hz": round(f0, 2),
                    "detected": pitch_valid,
                    "cents_error": round(cents_err, 2),
                    "onset_error_s": round(onset_err_s, 4),
                    "tonal_ratio": round(tonal_ratio, 4),
                    "rival_ratio": round(min(rival_ratio, 999.0), 3),
                    "rms": round(body_rms, 5),
                    "dynamic": dynamic or "neutral",
                    "note_score": round(note_score, 4),
                }
            )

        mean_note_score = float(np.mean(note_scores)) if note_scores else 0.0
        mean_precision = float(np.mean(pitch_precisions)) if pitch_precisions else 0.0

        # Dynamic velocity contrast (piano vs. forte RMS ratio)
        dynamic_ratio: float | None = None
        dynamic_score = 1.0
        if piano_rms_vals and forte_rms_vals:
            dynamic_ratio = float(np.mean(forte_rms_vals)) / max(float(np.mean(piano_rms_vals)), 1e-9)
            min_dyn_ratio = float(cfg.get("min_dynamic_ratio", 1.6))
            dynamic_score = _clamp((dynamic_ratio - 1.0) / max(min_dyn_ratio - 1.0, 0.1), 0.0, 1.0)
            final_score = 0.0 if mean_note_score <= 0.0 else (0.80 * mean_note_score + 0.20 * dynamic_score)
        else:
            final_score = mean_note_score

        all_notes_valid = all(r.get("detected", False) for r in note_reports) if note_reports else False
        success = (final_score >= pass_threshold) and all_notes_valid and (dynamic_score >= 0.5)

        return EvaluationOutcome(
            success=success,
            score=final_score,
            precision=mean_precision,
            details={
                "sample_rate": sr,
                "overall_rms": round(overall_rms, 5),
                "mean_note_score": round(mean_note_score, 4),
                "dynamic_ratio": round(dynamic_ratio, 3) if dynamic_ratio is not None else None,
                "dynamic_score": round(dynamic_score, 4),
                "notes": note_reports,
            },
        )


# ---------------------------------------------------------------------------
# 3. ElectronicsAssemblyEvaluator — MNA Nodal Circuit & Fastener Telemetry
# ---------------------------------------------------------------------------


class ElectronicsAssemblyEvaluator(PhysicalEvaluator):
    """Grades breadboard circuit assembly & mechanical fastener repair strictly from
    physical MNA nodal circuit telemetry and mechanical engagement measurements.
    """

    domain = "electronics_repair"

    def evaluate(
        self,
        artifacts: Mapping[str, Any],
        config: Mapping[str, Any] | None = None,
    ) -> EvaluationOutcome:
        cfg = dict(config or {})
        require_circuit = bool(cfg.get("require_circuit", True))
        require_fastener = bool(cfg.get("require_fastener", True))

        sub_scores: list[float] = []
        sub_precisions: list[float] = []
        sub_passed: list[bool] = []
        details: dict[str, Any] = {}

        if require_circuit:
            circuit_score, circuit_prec, circuit_ok, c_det = self._eval_circuit(artifacts, cfg)
            sub_scores.append(circuit_score)
            sub_precisions.append(circuit_prec)
            sub_passed.append(circuit_ok)
            details["circuit"] = c_det

        if require_fastener:
            fast_score, fast_prec, fast_ok, f_det = self._eval_fastener(artifacts, cfg)
            sub_scores.append(fast_score)
            sub_precisions.append(fast_prec)
            sub_passed.append(fast_ok)
            details["fastener"] = f_det

        if not sub_scores:
            return EvaluationOutcome(success=False, score=0.0, precision=0.0, details={"error": "no_checks_configured"})

        short_circuit = bool(details.get("circuit", {}).get("short_circuit", False))
        score = 0.0 if short_circuit else float(np.mean(sub_scores))
        precision = 0.0 if short_circuit else float(np.mean(sub_precisions))
        success = all(sub_passed) and not short_circuit
        return EvaluationOutcome(success=success, score=score, precision=precision, details=details)

    @staticmethod
    def _eval_circuit(
        artifacts: Mapping[str, Any],
        cfg: Mapping[str, Any],
    ) -> tuple[float, float, bool, dict[str, Any]]:
        circuit_tel = _first_present(artifacts, "circuit", "circuit_telemetry", default=artifacts)
        if not isinstance(circuit_tel, Mapping):
            circuit_tel = {}

        raw_leds = _first_present(circuit_tel, "led_states", "ledStates")
        if raw_leds is None:
            raw_leds = _first_present(artifacts, "led_states", "ledStates")

        short_flag = bool(_first_present(circuit_tel, "short_circuit", "shortCircuit", default=False))
        if not short_flag:
            short_flag = bool(_first_present(artifacts, "short_circuit", "shortCircuit", default=False))

        # Detect physical overcurrent short-circuit from branch currents if provided
        branch_currents = _first_present(circuit_tel, "branch_currents", "branchCurrents", default={})
        max_safe_a = float(cfg.get("max_safe_branch_current_a", 0.5))
        if isinstance(branch_currents, Mapping):
            for cur in branch_currents.values():
                if abs(float(cur)) > max_safe_a:
                    short_flag = True

        target_led_id = cfg.get("target_led_id", "led_1")
        min_ma = float(cfg.get("min_led_current_ma", 5.0))
        max_ma = float(cfg.get("max_led_current_ma", 30.0))
        ideal_ma = float(cfg.get("ideal_led_current_ma", 15.0))

        led_entry: Mapping[str, Any] | None = None
        if isinstance(raw_leds, Mapping):
            if target_led_id in raw_leds and isinstance(raw_leds[target_led_id], Mapping):
                led_entry = raw_leds[target_led_id]
            elif len(raw_leds) == 1:
                only_val = next(iter(raw_leds.values()))
                if isinstance(only_val, Mapping):
                    led_entry = only_val
        elif isinstance(raw_leds, Sequence) and not isinstance(raw_leds, (str, bytes)):
            for item in raw_leds:
                if isinstance(item, Mapping) and str(item.get("id", "")) == str(target_led_id):
                    led_entry = item
                    break
            if led_entry is None and len(raw_leds) == 1 and isinstance(raw_leds[0], Mapping):
                led_entry = raw_leds[0]

        if short_flag:
            return 0.0, 0.0, False, {"short_circuit": True, "target_led_id": target_led_id, "lit": False}

        if led_entry is None:
            return 0.0, 0.0, False, {"short_circuit": False, "target_led_id": target_led_id, "error": "missing_led_state"}

        lit = bool(_first_present(led_entry, "lit", default=False))
        current_ma = float(_first_present(led_entry, "current_ma", "currentMa", default=0.0))
        forward_biased = _first_present(led_entry, "forward_biased", "forwardBiased", default=True)
        if forward_biased is False or current_ma < 0.0:
            return 0.0, 0.0, False, {
                "short_circuit": False,
                "target_led_id": target_led_id,
                "lit": False,
                "current_ma": round(current_ma, 3),
                "reason": "reverse_biased",
            }

        # Burnout / overcurrent check
        if current_ma > max_ma * 1.5:
            return 0.0, 0.0, False, {
                "short_circuit": True,
                "target_led_id": target_led_id,
                "lit": False,
                "current_ma": round(current_ma, 3),
                "reason": "led_overcurrent_burnout",
            }

        in_range = (min_ma <= current_ma <= max_ma)
        circuit_ok = lit and in_range

        if circuit_ok:
            half_band = max(1.0, 0.5 * (max_ma - min_ma))
            prec = _clamp(1.0 - abs(current_ma - ideal_ma) / (1.5 * half_band), 0.5, 1.0)
            score = 0.85 + 0.15 * prec
        elif lit:
            # Lit but out of safe current bounds
            dist = (min_ma - current_ma) if current_ma < min_ma else (current_ma - max_ma)
            prec = _clamp(1.0 - dist / max(max_ma, 1.0), 0.0, 0.6)
            score = 0.45 * prec
        else:
            prec = 0.0
            score = 0.0

        return score, prec, circuit_ok, {
            "short_circuit": False,
            "target_led_id": target_led_id,
            "lit": lit,
            "current_ma": round(current_ma, 3),
            "in_range": in_range,
            "bounds_ma": (min_ma, max_ma),
        }

    @staticmethod
    def _eval_fastener(
        artifacts: Mapping[str, Any],
        cfg: Mapping[str, Any],
    ) -> tuple[float, float, bool, dict[str, Any]]:
        fast_tel = _first_present(artifacts, "fastener", "mechanical", default=artifacts)
        if not isinstance(fast_tel, Mapping):
            fast_tel = {}

        seated = bool(_first_present(fast_tel, "fastener_seated", "fastenerSeated", default=False))
        turns = float(_first_present(fast_tel, "screw_turns", "screwTurns", default=0.0))
        stripped = bool(_first_present(fast_tel, "stripped", "cross_threaded", default=False))
        min_turns = float(cfg.get("min_screw_turns", 4.0))

        if stripped:
            return 0.0, 0.0, False, {
                "fastener_seated": False,
                "screw_turns": round(turns, 3),
                "stripped": True,
            }

        turn_progress = _clamp(turns / max(min_turns, 1e-6), 0.0, 1.0)
        fast_ok = seated and (turns >= min_turns)
        if fast_ok:
            score = 1.0
            prec = 1.0
        else:
            score = 0.55 * turn_progress + (0.20 if seated else 0.0)
            prec = turn_progress
        return score, prec, fast_ok, {
            "fastener_seated": seated,
            "screw_turns": round(turns, 3),
            "min_screw_turns": min_turns,
            "stripped": False,
        }


# ---------------------------------------------------------------------------
# 4. ScientificExperimentEvaluator — Balance, Micropipette Conservation, Optics
# ---------------------------------------------------------------------------


def _image_focus_sharpness(rgb: np.ndarray) -> float:
    """Compute normalized optical focus sharpness (0..1) from an RGB microscope frame via Laplacian variance."""
    arr = np.asarray(rgb, dtype=np.float64)
    if arr.ndim == 3:
        gray = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    else:
        gray = arr
    if gray.shape[0] < 3 or gray.shape[1] < 3:
        return 0.0
    lap = (
        gray[:-2, 1:-1]
        + gray[2:, 1:-1]
        + gray[1:-1, :-2]
        + gray[1:-1, 2:]
        - 4.0 * gray[1:-1, 1:-1]
    )
    var = float(np.var(lap))
    # Smooth saturating map: blurry image (var < 30) -> low, crisp cellular edges (var > 400) -> ~0.9+
    return float(1.0 - math.exp(-var / 180.0))


class ScientificExperimentEvaluator(PhysicalEvaluator):
    """Grades wet-lab experiments strictly from analytical balance mass error,
    volumetric micropipette conserved fluid delivery, and microscope optical focus sharpness.
    """

    domain = "scientific_lab"

    def evaluate(
        self,
        artifacts: Mapping[str, Any],
        config: Mapping[str, Any] | None = None,
    ) -> EvaluationOutcome:
        cfg = dict(config or {})
        check_balance = bool(cfg.get("check_balance", "target_mg" in cfg))
        check_pipette = bool(cfg.get("check_pipette", "target_ul" in cfg))
        check_microscope = bool(cfg.get("check_microscope", "min_focus_score" in cfg))

        # Default to checking whichever instruments are present in artifacts if none explicitly toggled
        if not (check_balance or check_pipette or check_microscope):
            check_balance = _first_present(artifacts, "reading_mg", "balance_reading_mg") is not None
            check_pipette = _first_present(artifacts, "delivered_ul", "pipette_delivered_ul") is not None
            check_microscope = _first_present(artifacts, "focus_score", "microscope_rgb") is not None

        sub_scores: list[float] = []
        sub_precs: list[float] = []
        sub_ok: list[bool] = []
        details: dict[str, Any] = {}
        conservation_violated = False

        if check_balance:
            target_mg = float(cfg.get("target_mg", 250.0))
            tol_mg = float(cfg.get("tol_mg", 2.0))
            reading = _first_present(artifacts, "reading_mg", "balance_reading_mg", "mass_mg")
            settled = bool(_first_present(artifacts, "balance_settled", "settled", default=True))
            if reading is None:
                sub_scores.append(0.0)
                sub_precs.append(0.0)
                sub_ok.append(False)
                details["balance"] = {"error": "missing_reading_mg"}
            else:
                reading_mg = float(reading)
                err_mg = abs(reading_mg - target_mg)
                ok = settled and (err_mg <= tol_mg)
                prec = _clamp(1.0 - err_mg / max(tol_mg * 3.0, 1e-6), 0.0, 1.0)
                score = (0.85 + 0.15 * _clamp(1.0 - err_mg / max(tol_mg, 1e-6), 0.0, 1.0)) if ok else (
                    0.50 * prec * (1.0 if settled else 0.5)
                )
                sub_scores.append(score)
                sub_precs.append(prec if settled else prec * 0.5)
                sub_ok.append(ok)
                details["balance"] = {
                    "reading_mg": round(reading_mg, 4),
                    "target_mg": target_mg,
                    "error_mg": round(err_mg, 4),
                    "tol_mg": tol_mg,
                    "settled": settled,
                    "passed": ok,
                }

        if check_pipette:
            target_ul = float(cfg.get("target_ul", 100.0))
            tol_ul = float(cfg.get("tol_ul", 2.5))
            max_cons_err_ul = float(cfg.get("max_conservation_error_ul", 1e-3))

            delivered = _first_present(artifacts, "delivered_ul", "pipette_delivered_ul")
            if delivered is None:
                delivered_m3 = _first_present(artifacts, "delivered_m3", "deliveredM3")
                delivered = float(delivered_m3) * 1e9 if delivered_m3 is not None else None

            cons_err = _first_present(artifacts, "conservation_error_ul", "conservationErrorUl")
            if cons_err is None:
                cons_m3 = _first_present(artifacts, "conservation_error_m3", "conservationErrorM3")
                cons_err = abs(float(cons_m3)) * 1e9 if cons_m3 is not None else None

            if delivered is None or cons_err is None:
                sub_scores.append(0.0)
                sub_precs.append(0.0)
                sub_ok.append(False)
                details["pipette"] = {"error": "missing_delivered_ul_or_conservation_error_ul"}
            else:
                delivered_ul = float(delivered)
                cons_err_ul = abs(float(cons_err))
                err_ul = abs(delivered_ul - target_ul)
                conserved = cons_err_ul < max_cons_err_ul
                if not conserved:
                    conservation_violated = True
                ok = conserved and (err_ul <= tol_ul)
                prec = 0.0 if not conserved else _clamp(1.0 - err_ul / max(tol_ul * 3.0, 1e-6), 0.0, 1.0)
                score = (
                    0.0
                    if not conserved
                    else (
                        (0.85 + 0.15 * _clamp(1.0 - err_ul / max(tol_ul, 1e-6), 0.0, 1.0))
                        if ok
                        else 0.50 * prec
                    )
                )
                sub_scores.append(score)
                sub_precs.append(prec)
                sub_ok.append(ok)
                details["pipette"] = {
                    "delivered_ul": round(delivered_ul, 4),
                    "target_ul": target_ul,
                    "error_ul": round(err_ul, 4),
                    "tol_ul": tol_ul,
                    "conservation_error_ul": cons_err_ul,
                    "conserved": conserved,
                    "passed": ok,
                }

        if check_microscope:
            min_focus = float(cfg.get("min_focus_score", 0.85))
            raw_focus = _first_present(artifacts, "focus_score", "focusScore")
            if raw_focus is None and "microscope_rgb" in artifacts and artifacts["microscope_rgb"] is not None:
                raw_focus = _image_focus_sharpness(np.asarray(artifacts["microscope_rgb"]))

            if raw_focus is None:
                sub_scores.append(0.0)
                sub_precs.append(0.0)
                sub_ok.append(False)
                details["microscope"] = {"error": "missing_focus_score"}
            else:
                focus = _clamp(float(raw_focus), 0.0, 1.0)
                ok = focus >= min_focus
                score = focus if ok else _clamp(0.75 * (focus / max(min_focus, 1e-6)), 0.0, 0.74)
                sub_scores.append(score)
                sub_precs.append(focus)
                sub_ok.append(ok)
                details["microscope"] = {
                    "focus_score": round(focus, 4),
                    "min_focus_score": min_focus,
                    "passed": ok,
                }

        if not sub_scores:
            return EvaluationOutcome(success=False, score=0.0, precision=0.0, details={"error": "no_lab_evidence"})

        if conservation_violated:
            details["conservation_violation"] = True
            return EvaluationOutcome(success=False, score=0.0, precision=0.0, details=details)

        return EvaluationOutcome(
            success=all(sub_ok),
            score=float(np.mean(sub_scores)),
            precision=float(np.mean(sub_precs)),
            details=details,
        )


# ---------------------------------------------------------------------------
# 5. EverydayManipulationEvaluator — Hinged Door, Sliding Drawer, Room Light
# ---------------------------------------------------------------------------


class EverydayManipulationEvaluator(PhysicalEvaluator):
    """Grades hinged cabinet door angle, sliding drawer extension distance,
    and circuit-coupled room light intensity (`0.0` vs. `1.0`).
    """

    domain = "everyday_manipulation"

    def evaluate(
        self,
        artifacts: Mapping[str, Any],
        config: Mapping[str, Any] | None = None,
    ) -> EvaluationOutcome:
        cfg = dict(config or {})
        check_door = "target_door_angle_deg" in cfg or bool(cfg.get("check_door", False))
        check_drawer = "target_drawer_extension_m" in cfg or bool(cfg.get("check_drawer", False))
        check_light = "target_light_intensity" in cfg or bool(cfg.get("check_light", False))

        if not (check_door or check_drawer or check_light):
            check_door = _first_present(artifacts, "door_angle_deg", "door_angle_rad") is not None
            check_drawer = _first_present(artifacts, "drawer_extension_m") is not None
            check_light = _first_present(artifacts, "room_light_intensity", "light_intensity") is not None

        sub_scores: list[float] = []
        sub_precs: list[float] = []
        sub_ok: list[bool] = []
        details: dict[str, Any] = {}

        if check_door:
            target_deg = float(cfg.get("target_door_angle_deg", 75.0))
            tol_deg = float(cfg.get("door_tol_deg", 8.0))
            door_deg = _first_present(artifacts, "door_angle_deg", "doorAngleDeg")
            if door_deg is None:
                door_rad = _first_present(artifacts, "door_angle_rad", "doorAngleRad")
                door_deg = math.degrees(float(door_rad)) if door_rad is not None else None

            if door_deg is None:
                sub_scores.append(0.0)
                sub_precs.append(0.0)
                sub_ok.append(False)
                details["door"] = {"error": "missing_door_angle"}
            else:
                val = float(door_deg)
                err = abs(val - target_deg)
                ok = err <= tol_deg
                prec = _clamp(1.0 - err / max(tol_deg * 4.0, 1.0), 0.0, 1.0)
                score = (0.85 + 0.15 * _clamp(1.0 - err / max(tol_deg, 1e-6), 0.0, 1.0)) if ok else (0.55 * prec)
                sub_scores.append(score)
                sub_precs.append(prec)
                sub_ok.append(ok)
                details["door"] = {
                    "door_angle_deg": round(val, 2),
                    "target_door_angle_deg": target_deg,
                    "error_deg": round(err, 2),
                    "tol_deg": tol_deg,
                    "passed": ok,
                }

        if check_drawer:
            target_m = float(cfg.get("target_drawer_extension_m", 0.24))
            tol_m = float(cfg.get("drawer_tol_m", 0.025))
            ext = _first_present(artifacts, "drawer_extension_m", "drawerExtensionM")
            if ext is None:
                sub_scores.append(0.0)
                sub_precs.append(0.0)
                sub_ok.append(False)
                details["drawer"] = {"error": "missing_drawer_extension_m"}
            else:
                val = float(ext)
                err = abs(val - target_m)
                ok = err <= tol_m
                prec = _clamp(1.0 - err / max(tol_m * 4.0, 1e-4), 0.0, 1.0)
                score = (0.85 + 0.15 * _clamp(1.0 - err / max(tol_m, 1e-6), 0.0, 1.0)) if ok else (0.55 * prec)
                sub_scores.append(score)
                sub_precs.append(prec)
                sub_ok.append(ok)
                details["drawer"] = {
                    "drawer_extension_m": round(val, 4),
                    "target_drawer_extension_m": target_m,
                    "error_m": round(err, 4),
                    "tol_m": tol_m,
                    "passed": ok,
                }

        if check_light:
            target_light = float(cfg.get("target_light_intensity", 1.0))
            tol_light = float(cfg.get("light_tol", 0.05))
            light = _first_present(artifacts, "room_light_intensity", "light_intensity", "roomLightIntensity")
            switch_closed = _first_present(artifacts, "switch_closed", "switchClosed")

            if light is None:
                sub_scores.append(0.0)
                sub_precs.append(0.0)
                sub_ok.append(False)
                details["light"] = {"error": "missing_room_light_intensity"}
            else:
                val = _clamp(float(light), 0.0, 1.0)
                err = abs(val - target_light)
                # Verify circuit-coupling honesty if switch state is reported
                circuit_consistent = True
                if switch_closed is not None:
                    expected_on = target_light >= 0.5
                    actual_on = val >= 0.5
                    circuit_consistent = (bool(switch_closed) == actual_on) and (bool(switch_closed) == expected_on)
                ok = (err <= tol_light) and circuit_consistent
                prec = 0.0 if not circuit_consistent else _clamp(1.0 - err, 0.0, 1.0)
                score = 1.0 if ok else (0.0 if not circuit_consistent else _clamp(1.0 - err, 0.0, 0.5))
                sub_scores.append(score)
                sub_precs.append(prec)
                sub_ok.append(ok)
                details["light"] = {
                    "room_light_intensity": round(val, 4),
                    "target_light_intensity": target_light,
                    "switch_closed": switch_closed,
                    "circuit_consistent": circuit_consistent,
                    "passed": ok,
                }

        if not sub_scores:
            return EvaluationOutcome(success=False, score=0.0, precision=0.0, details={"error": "no_manipulation_evidence"})

        return EvaluationOutcome(
            success=all(sub_ok),
            score=float(np.mean(sub_scores)),
            precision=float(np.mean(sub_precs)),
            details=details,
        )


# ---------------------------------------------------------------------------
# 6. ComputerWorkflowEvaluator — Physical Computer Use with Honesty Penalties
# ---------------------------------------------------------------------------


class ComputerWorkflowEvaluator(PhysicalEvaluator):
    """Evaluates physical computer workflows (typing, clicking, forms, shell/calculator)
    while penalizing causality violations, fat-finger errors, self-collisions, and excessive energy.
    """

    domain = "computer_work"

    def evaluate(
        self,
        artifacts: Mapping[str, Any],
        config: Mapping[str, Any] | None = None,
    ) -> EvaluationOutcome:
        cfg = dict(config or {})
        causality_violations = max(0, int(_first_present(artifacts, "causality_violations", default=0)))
        fat_finger_events = max(0, int(_first_present(artifacts, "fat_finger_events", default=0)))
        self_collisions = max(0, int(_first_present(artifacts, "self_collisions", default=0)))
        energy_j = max(0.0, float(_first_present(artifacts, "energy_j", default=0.0)))
        energy_budget_j = max(1.0, float(cfg.get("energy_budget_j", 120.0)))

        # Optional direct ComputerTask + ComputerBackend evaluation path
        task_obj = artifacts.get("task")
        backend_obj = artifacts.get("backend")
        base_ok = False
        base_score = 0.0
        check_details: dict[str, Any] = {}

        if task_obj is not None and backend_obj is not None and hasattr(task_obj, "evaluate"):
            reward, done, metrics = task_obj.evaluate(backend_obj, dict(artifacts.get("info") or {}))
            base_ok = bool(done or metrics.get("success", False))
            base_score = 1.0 if base_ok else _clamp(float(reward), 0.0, 0.85)
            check_details["task_metrics"] = dict(metrics)
        else:
            mode = str(cfg.get("mode", "type_text")).strip().lower()
            os_state = artifacts.get("os_state") if isinstance(artifacts.get("os_state"), Mapping) else artifacts

            if mode == "type_text":
                target = str(cfg.get("target_text", "hello"))
                req_enter = bool(cfg.get("require_enter", True))
                typed = str(_first_present(os_state, "typed_text", default=""))
                expected = target + ("\n" if req_enter else "")
                matched = sum(1 for a, b in zip(typed, expected) if a == b)
                progress = matched / max(1, len(expected))
                base_ok = (expected in typed) or (not req_enter and target in typed)
                base_score = 1.0 if base_ok else 0.65 * progress
                check_details = {"typed_text": typed, "expected": expected, "progress": round(progress, 4)}

            elif mode == "click_button":
                button_id = str(cfg.get("button_id", "confirm"))
                buttons = os_state.get("buttons") if isinstance(os_state.get("buttons"), Mapping) else {}
                clicked = bool(
                    (buttons.get(button_id) or {}).get("clicked", False)
                    if isinstance(buttons.get(button_id), Mapping)
                    else _first_present(os_state, "button_clicked", "clicked", default=False)
                )
                base_ok = clicked
                base_score = 1.0 if clicked else 0.0
                check_details = {"button_id": button_id, "clicked": clicked}

            elif mode == "shell_command":
                expected_file = str(cfg.get("expected_file", "ok"))
                expected_content = cfg.get("expected_content")
                files = os_state.get("files") if isinstance(os_state.get("files"), Mapping) else {}
                exists = expected_file in files
                content_ok = expected_content is None or str(expected_content) in str(files.get(expected_file, ""))
                base_ok = exists and content_ok
                base_score = 1.0 if base_ok else (0.45 if exists else 0.0)
                check_details = {"expected_file": expected_file, "file_exists": exists, "content_ok": content_ok}

            elif mode == "form_fill":
                field_id = str(cfg.get("field_id", "answer"))
                expected_val = str(cfg.get("expected_value", "42"))
                fields = os_state.get("fields") if isinstance(os_state.get("fields"), Mapping) else {}
                val = str(fields.get(field_id, _first_present(os_state, "field_value", default=""))).strip()
                submitted = bool(_first_present(os_state, "form_submitted", "submitted", default=False))
                base_ok = submitted and (val == expected_val)
                base_score = 1.0 if base_ok else (0.5 if val == expected_val else 0.0)
                check_details = {"field_value": val, "expected_value": expected_val, "submitted": submitted}

            elif mode == "multi_step":
                target = str(cfg.get("target_text", "go"))
                button_id = str(cfg.get("button_id", "run"))
                fields = os_state.get("fields") if isinstance(os_state.get("fields"), Mapping) else {}
                val = str(fields.get("cmd", _first_present(os_state, "typed_text", "field_value", default="")))
                buttons = os_state.get("buttons") if isinstance(os_state.get("buttons"), Mapping) else {}
                clicked = bool(
                    (buttons.get(button_id) or {}).get("clicked", False)
                    if isinstance(buttons.get(button_id), Mapping)
                    else _first_present(os_state, "button_clicked", "clicked", default=False)
                )
                typed_ok = target in val
                base_ok = typed_ok and clicked
                base_score = 1.0 if base_ok else (0.45 if typed_ok or clicked else 0.0)
                check_details = {"typed_ok": typed_ok, "clicked": clicked}

            elif mode == "calculator":
                expected_num = float(cfg.get("expected_value", 13.0))
                res = _first_present(os_state, "calc_result")
                base_ok = res is not None and abs(float(res) - expected_num) < 1e-4
                base_score = 1.0 if base_ok else 0.0
                check_details = {"calc_result": res, "expected_value": expected_num}

            else:
                raise ValueError(f"Unsupported ComputerWorkflowEvaluator mode={mode!r}")

        # Physical honesty & craftsmanship penalties
        fat_finger_penalty = min(0.45, 0.08 * fat_finger_events)
        collision_penalty = min(0.40, 0.12 * self_collisions)
        excess_energy_ratio = max(0.0, (energy_j - energy_budget_j) / energy_budget_j)
        energy_penalty = min(0.25, 0.15 * excess_energy_ratio)

        precision = _clamp(1.0 - 0.12 * fat_finger_events - 0.15 * self_collisions, 0.0, 1.0)
        if not base_ok:
            precision *= base_score

        if causality_violations > 0:
            score = 0.0
            success = False
            precision = 0.0
        else:
            score = _clamp(base_score - fat_finger_penalty - collision_penalty - energy_penalty, 0.0, 1.0)
            max_allowed_fat_fingers = int(cfg.get("max_fat_finger_events", 5))
            success = base_ok and (fat_finger_events <= max_allowed_fat_fingers) and (score >= 0.5)

        details = {
            **check_details,
            "base_success": base_ok,
            "base_score": round(base_score, 4),
            "fat_finger_penalty": round(fat_finger_penalty, 4),
            "collision_penalty": round(collision_penalty, 4),
            "energy_penalty": round(energy_penalty, 4),
            "causality_disqualified": causality_violations > 0,
        }
        return EvaluationOutcome(success=success, score=score, precision=precision, details=details)


# ---------------------------------------------------------------------------
# Domain Randomization (Deterministic, Zero Privileged Leakage)
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class DomainPerturbation:
    """Deterministic physical, optical, acoustic, and layout perturbation for an episode."""

    seed: int
    split: str
    dust_intensity: float
    friction_variance: float
    glare_strength: float
    smudge_strength: float
    ambient_audio_level: float
    lighting_scale: float
    clutter_seed: int
    wear_level: float
    layout_jitter_m: tuple[float, float, float]
    realism: RealismConfig

    def to_dict(self) -> dict[str, Any]:
        return {
            "seed": self.seed,
            "split": self.split,
            "dust_intensity": self.dust_intensity,
            "friction_variance": self.friction_variance,
            "glare_strength": self.glare_strength,
            "smudge_strength": self.smudge_strength,
            "ambient_audio_level": self.ambient_audio_level,
            "lighting_scale": self.lighting_scale,
            "clutter_seed": self.clutter_seed,
            "wear_level": self.wear_level,
            "layout_jitter_m": list(self.layout_jitter_m),
            "realism": asdict(self.realism),
        }


class DomainRandomizer:
    """Deterministic seeded domain randomizer producing ``RealismConfig`` and scene perturbations.

    Guarantees strict reproducibility per ``(seed, split)`` and never injects privileged
    task answers or evaluator criteria into agent observations.
    """

    def __init__(self, base_seed: int = 0) -> None:
        self.base_seed = int(base_seed)

    def sample(self, seed: int, *, split: str = "train") -> DomainPerturbation:
        split_norm = split.strip().lower()
        if split_norm not in ("train", "held_out"):
            raise ValueError(f"split must be 'train' or 'held_out', got {split!r}")

        split_salt = 0 if split_norm == "train" else 0x51F15E
        rng = np.random.default_rng((int(seed) + self.base_seed * 1_000_003 + split_salt) & 0xFFFFFFFF)

        # Held-out split exercises slightly broader out-of-distribution physical regimes
        if split_norm == "train":
            dust_intensity = float(rng.uniform(0.10, 0.75))
            friction_variance = float(rng.uniform(0.75, 1.25))
            glare_strength = float(rng.uniform(0.04, 0.24))
            smudge_strength = float(rng.uniform(0.02, 0.14))
            ambient_audio_level = float(rng.uniform(0.008, 0.032))
            lighting_scale = float(rng.uniform(0.80, 1.20))
            wear_level = float(rng.uniform(0.05, 0.55))
            jitter_max = 0.025
        else:
            dust_intensity = float(rng.uniform(0.20, 0.95))
            friction_variance = float(rng.uniform(0.60, 1.45))
            glare_strength = float(rng.uniform(0.08, 0.36))
            smudge_strength = float(rng.uniform(0.04, 0.24))
            ambient_audio_level = float(rng.uniform(0.012, 0.048))
            lighting_scale = float(rng.uniform(0.65, 1.38))
            wear_level = float(rng.uniform(0.15, 0.85))
            jitter_max = 0.045

        clutter_seed = int(rng.integers(1, 2**31 - 1))
        layout_jitter_m = (
            round(float(rng.uniform(-jitter_max, jitter_max)), 5),
            round(float(rng.uniform(-jitter_max, jitter_max)), 5),
            round(float(rng.uniform(-0.004, 0.004)), 5),
        )
        dust_particles = int(round(30 + dust_intensity * 170))

        realism = RealismConfig(
            dust_intensity=round(dust_intensity, 4),
            dust_particle_count=dust_particles,
            friction_variance=round(friction_variance, 4),
            action_delay_steps=int(rng.integers(1, 3)) if split_norm == "held_out" else 1,
            sensor_noise=True,
            optics_noise=True,
            glare_strength=round(glare_strength, 4),
            smudge_strength=round(smudge_strength, 4),
            ambient_audio_level=round(ambient_audio_level, 5),
        )

        return DomainPerturbation(
            seed=int(seed),
            split=split_norm,
            dust_intensity=round(dust_intensity, 4),
            friction_variance=round(friction_variance, 4),
            glare_strength=round(glare_strength, 4),
            smudge_strength=round(smudge_strength, 4),
            ambient_audio_level=round(ambient_audio_level, 5),
            lighting_scale=round(lighting_scale, 4),
            clutter_seed=clutter_seed,
            wear_level=round(wear_level, 4),
            layout_jitter_m=layout_jitter_m,
            realism=realism,
        )

    @staticmethod
    def sanitize_observation(obs: Mapping[str, Any]) -> dict[str, Any]:
        """Return a shallow copy of `obs` with any privileged secret keys stripped."""
        return {k: v for k, v in obs.items() if k not in _PRIVILEGED_SECRET_KEYS}


# ---------------------------------------------------------------------------
# Generalization Splits & Curated Multi-Domain Task Library
# ---------------------------------------------------------------------------

_TRAIN_ROBOTS: tuple[str, ...] = (
    "unitree-g1",
    "unitree-g1-dex3",
    "franka-emika-panda",
    "universal-robots-ur5e",
    "ufactory-xarm7",
    "commandagi-deskassistant-002",
    "commandagi-centaur-001",
    "reachy-2",
    "pal-tiago-dual",
    "shadow-hand-right",
)

_HELD_OUT_ROBOTS: tuple[str, ...] = (
    "apptronik-apollo",
    "booster-t1",
    "fourier-n1",
    "franka-fr3-duo",
    "universal-robots-ur10e",
    "kinova-gen3",
    "commandagi-centaur-002",
    "stanford-tidybot",
    "wonik-allegro-hand-right",
    "boston-dynamics-spot",
    "abb-yumi",
)

# All 13 varied presets partitioned strictly into disjoint train (8) and held-out (5) sets
_TRAIN_ENVIRONMENTS: tuple[str, ...] = (
    "modern_office",
    "warehouse_dispatch",
    "wet_lab_clinic",
    "factory_cnc_cell",
    "creative_studio",
    "exam_classroom",
    "music_conservatory",
    "electronics_workbench",
)

_HELD_OUT_ENVIRONMENTS: tuple[str, ...] = (
    "trading_desk",
    "datacenter_noc",
    "social_coworking",
    "scientific_lab",
    "home_living_room",
)


def _build_benchmark_tasks() -> tuple[tuple[BenchmarkTaskSpec, ...], tuple[BenchmarkTaskSpec, ...]]:
    train_tasks = (
        # --- computer_work (train) ---
        BenchmarkTaskSpec(
            task_id="cw_train_type_deploy",
            domain="computer_work",
            split="train",
            title="Physical Terminal Deployment Command",
            instruction='Physically type "deploy_ok" and press Enter on the 3D mechanical keyboard.',
            default_env_preset="modern_office",
            difficulty="easy",
            time_limit_s=45.0,
            energy_budget_j=90.0,
            evaluator_config={"mode": "type_text", "target_text": "deploy_ok", "require_enter": True, "energy_budget_j": 90.0},
            allowed_env_presets=("modern_office", "warehouse_dispatch", "factory_cnc_cell"),
            tags=("keyboard", "typing"),
        ),
        BenchmarkTaskSpec(
            task_id="cw_train_form_dispatch",
            domain="computer_work",
            split="train",
            title="Warehouse Dispatch Form Submission",
            instruction='Type batch code "108" into the dispatch form field and click Submit.',
            default_env_preset="warehouse_dispatch",
            difficulty="medium",
            time_limit_s=60.0,
            energy_budget_j=115.0,
            evaluator_config={"mode": "form_fill", "field_id": "answer", "expected_value": "108", "energy_budget_j": 115.0},
            allowed_env_presets=("warehouse_dispatch", "modern_office", "creative_studio"),
            tags=("keyboard", "mouse", "form"),
        ),
        # --- written_exam (train) ---
        BenchmarkTaskSpec(
            task_id="we_train_draw_circle",
            domain="written_exam",
            split="train",
            title="Geometry Exam: Freehand Circle",
            instruction="Draw a closed circle inside the designated answer box using the graphite pencil.",
            default_env_preset="exam_classroom",
            difficulty="medium",
            time_limit_s=50.0,
            energy_budget_j=80.0,
            evaluator_config={"target_kind": "circle", "target_roi": (0.15, 0.15, 0.85, 0.85), "pass_threshold": 0.75},
            allowed_env_presets=("exam_classroom", "modern_office"),
            tags=("handwriting", "geometry", "circle"),
        ),
        BenchmarkTaskSpec(
            task_id="we_train_check_answer_box",
            domain="written_exam",
            split="train",
            title="Multiple-Choice Exam: Checkmark Selection",
            instruction="Place a clear checkmark inside Answer Box B on the exam sheet.",
            default_env_preset="exam_classroom",
            difficulty="easy",
            time_limit_s=40.0,
            energy_budget_j=70.0,
            evaluator_config={"target_kind": "checkmark", "target_roi": (0.20, 0.20, 0.80, 0.80), "pass_threshold": 0.75},
            allowed_env_presets=("exam_classroom", "creative_studio"),
            tags=("handwriting", "checkmark"),
        ),
        # --- musical_instrument (train) ---
        BenchmarkTaskSpec(
            task_id="mi_train_c_major_triad",
            domain="musical_instrument",
            split="train",
            title="Acoustic Piano: C-Major Arpeggio",
            instruction="Play C4, E4, G4 sequentially on the acoustic piano with clean timing.",
            default_env_preset="music_conservatory",
            difficulty="medium",
            time_limit_s=30.0,
            energy_budget_j=75.0,
            evaluator_config={
                "target_notes": [
                    {"midi": 60, "onset_s": 0.10, "duration_s": 0.40},
                    {"midi": 64, "onset_s": 0.60, "duration_s": 0.40},
                    {"midi": 67, "onset_s": 1.10, "duration_s": 0.45},
                ],
                "max_cents_error": 30.0,
                "max_onset_error_s": 0.10,
                "pass_threshold": 0.75,
            },
            allowed_env_presets=("music_conservatory", "creative_studio"),
            tags=("piano", "pitch", "timing"),
        ),
        BenchmarkTaskSpec(
            task_id="mi_train_dynamic_contrast",
            domain="musical_instrument",
            split="train",
            title="Acoustic Piano: Piano vs. Forte Dynamics",
            instruction="Strike A4 softly (piano) followed by A4 strongly (forte) with distinct dynamic contrast.",
            default_env_preset="music_conservatory",
            difficulty="hard",
            time_limit_s=30.0,
            energy_budget_j=80.0,
            evaluator_config={
                "target_notes": [
                    {"midi": 69, "onset_s": 0.10, "duration_s": 0.45, "dynamic": "piano"},
                    {"midi": 69, "onset_s": 0.75, "duration_s": 0.45, "dynamic": "forte"},
                ],
                "min_dynamic_ratio": 1.7,
                "max_cents_error": 30.0,
                "pass_threshold": 0.75,
            },
            allowed_env_presets=("music_conservatory", "creative_studio"),
            tags=("piano", "dynamics", "velocity"),
        ),
        # --- electronics_repair (train) ---
        BenchmarkTaskSpec(
            task_id="er_train_led_circuit",
            domain="electronics_repair",
            split="train",
            title="Breadboard Current-Limited LED Assembly",
            instruction="Insert resistor and LED with proper polarity on the breadboard so LED1 lights safely (5-30 mA).",
            default_env_preset="electronics_workbench",
            difficulty="medium",
            time_limit_s=75.0,
            energy_budget_j=100.0,
            evaluator_config={
                "require_circuit": True,
                "require_fastener": False,
                "target_led_id": "led_1",
                "min_led_current_ma": 5.0,
                "max_led_current_ma": 30.0,
            },
            allowed_env_presets=("electronics_workbench", "factory_cnc_cell"),
            tags=("breadboard", "circuit", "mna"),
        ),
        BenchmarkTaskSpec(
            task_id="er_train_enclosure_fastener",
            domain="electronics_repair",
            split="train",
            title="Chassis Fastener Torque-Down",
            instruction="Use the Phillips screwdriver to seat fastener M3-A with at least 4 full clockwise turns.",
            default_env_preset="electronics_workbench",
            difficulty="medium",
            time_limit_s=70.0,
            energy_budget_j=110.0,
            evaluator_config={"require_circuit": False, "require_fastener": True, "min_screw_turns": 4.0},
            allowed_env_presets=("electronics_workbench", "factory_cnc_cell"),
            tags=("screwdriver", "fastener", "mechanical"),
        ),
        # --- scientific_lab (train) ---
        BenchmarkTaskSpec(
            task_id="sl_train_weigh_reagent",
            domain="scientific_lab",
            split="train",
            title="Analytical Balance Gravimetric Weighing",
            instruction="Dispense 250.0 mg (±2.5 mg) of reagent onto the analytical balance and wait for settling.",
            default_env_preset="wet_lab_clinic",
            difficulty="medium",
            time_limit_s=65.0,
            energy_budget_j=85.0,
            evaluator_config={"check_balance": True, "target_mg": 250.0, "tol_mg": 2.5},
            allowed_env_presets=("wet_lab_clinic",),
            tags=("balance", "gravimetry"),
        ),
        BenchmarkTaskSpec(
            task_id="sl_train_micropipette_transfer",
            domain="scientific_lab",
            split="train",
            title="Conserved Volumetric Micropipetting",
            instruction="Aspirate and dispense 100.0 uL (±2.0 uL) into the target assay well with zero fluid loss.",
            default_env_preset="wet_lab_clinic",
            difficulty="hard",
            time_limit_s=75.0,
            energy_budget_j=95.0,
            evaluator_config={
                "check_pipette": True,
                "target_ul": 100.0,
                "tol_ul": 2.0,
                "max_conservation_error_ul": 1e-3,
            },
            allowed_env_presets=("wet_lab_clinic",),
            tags=("micropipette", "fluid_conservation"),
        ),
        # --- everyday_manipulation (train) ---
        BenchmarkTaskSpec(
            task_id="em_train_open_cabinet",
            domain="everyday_manipulation",
            split="train",
            title="Articulated Hinged Cabinet Opening",
            instruction="Grasp the cabinet handle and swing the hinged door open to 75 degrees (±8 deg).",
            default_env_preset="modern_office",
            difficulty="easy",
            time_limit_s=45.0,
            energy_budget_j=95.0,
            evaluator_config={"check_door": True, "target_door_angle_deg": 75.0, "door_tol_deg": 8.0},
            allowed_env_presets=("modern_office", "creative_studio"),
            tags=("articulated", "cabinet", "hinge"),
        ),
        BenchmarkTaskSpec(
            task_id="em_train_extend_drawer",
            domain="everyday_manipulation",
            split="train",
            title="Prismatic Sliding Drawer Extension",
            instruction="Pull the desk drawer open smoothly to 0.24 m (±0.025 m).",
            default_env_preset="modern_office",
            difficulty="easy",
            time_limit_s=45.0,
            energy_budget_j=95.0,
            evaluator_config={"check_drawer": True, "target_drawer_extension_m": 0.24, "drawer_tol_m": 0.025},
            allowed_env_presets=("modern_office", "warehouse_dispatch"),
            tags=("articulated", "drawer", "prismatic"),
        ),
    )

    held_out_tasks = (
        # --- computer_work (held_out) ---
        BenchmarkTaskSpec(
            task_id="cw_eval_noc_shell_audit",
            domain="computer_work",
            split="held_out",
            title="Datacenter NOC Shell Remediation",
            instruction='Type the shell command to create "healthy.log" containing "OK" in the NOC terminal.',
            default_env_preset="datacenter_noc",
            difficulty="hard",
            time_limit_s=70.0,
            energy_budget_j=125.0,
            evaluator_config={
                "mode": "shell_command",
                "expected_file": "healthy.log",
                "expected_content": "OK",
                "energy_budget_j": 125.0,
            },
            allowed_env_presets=("datacenter_noc", "trading_desk", "social_coworking"),
            tags=("shell", "terminal", "held_out"),
        ),
        BenchmarkTaskSpec(
            task_id="cw_eval_trading_multistep",
            domain="computer_work",
            split="held_out",
            title="Multi-Step Trading Desk Confirmation",
            instruction='Type "FILL" into the command box and physically click the RUN button.',
            default_env_preset="trading_desk",
            difficulty="hard",
            time_limit_s=65.0,
            energy_budget_j=120.0,
            evaluator_config={"mode": "multi_step", "target_text": "FILL", "button_id": "run", "energy_budget_j": 120.0},
            allowed_env_presets=("trading_desk", "datacenter_noc", "social_coworking"),
            tags=("keyboard", "mouse", "multi_step", "held_out"),
        ),
        # --- written_exam (held_out) ---
        BenchmarkTaskSpec(
            task_id="we_eval_write_digit_42",
            domain="written_exam",
            split="held_out",
            title="Math Exam: Handwritten Answer '42'",
            instruction='Write the numerical answer "42" legibly inside the answer box.',
            default_env_preset="social_coworking",
            difficulty="hard",
            time_limit_s=65.0,
            energy_budget_j=95.0,
            evaluator_config={
                "target_kind": "digit",
                "target_symbol": "42",
                "target_roi": (0.10, 0.15, 0.90, 0.85),
                "pass_threshold": 0.72,
            },
            allowed_env_presets=("social_coworking", "home_living_room"),
            tags=("handwriting", "digits", "held_out"),
        ),
        BenchmarkTaskSpec(
            task_id="we_eval_draw_box_and_line",
            domain="written_exam",
            split="held_out",
            title="Technical Drafting: Closed Rectangular Box",
            instruction="Draw a closed rectangular box inside the drafting region.",
            default_env_preset="home_living_room",
            difficulty="medium",
            time_limit_s=55.0,
            energy_budget_j=85.0,
            evaluator_config={"target_kind": "box", "target_roi": (0.12, 0.12, 0.88, 0.88), "pass_threshold": 0.75},
            allowed_env_presets=("home_living_room", "social_coworking"),
            tags=("handwriting", "geometry", "box", "held_out"),
        ),
        # --- musical_instrument (held_out) ---
        BenchmarkTaskSpec(
            task_id="mi_eval_d_minor_expressive",
            domain="musical_instrument",
            split="held_out",
            title="Expressive D-Minor Phrase with Crescendo",
            instruction="Play D4 (piano), F4 (piano), and A4 (forte) with crisp pitch and strong crescendo.",
            default_env_preset="home_living_room",
            difficulty="hard",
            time_limit_s=35.0,
            energy_budget_j=85.0,
            evaluator_config={
                "target_notes": [
                    {"midi": 62, "onset_s": 0.10, "duration_s": 0.35, "dynamic": "piano"},
                    {"midi": 65, "onset_s": 0.55, "duration_s": 0.35, "dynamic": "piano"},
                    {"midi": 69, "onset_s": 1.00, "duration_s": 0.45, "dynamic": "forte"},
                ],
                "min_dynamic_ratio": 1.65,
                "max_cents_error": 30.0,
                "pass_threshold": 0.75,
            },
            allowed_env_presets=("home_living_room", "social_coworking"),
            tags=("piano", "dynamics", "held_out"),
        ),
        BenchmarkTaskSpec(
            task_id="mi_eval_octave_leap",
            domain="musical_instrument",
            split="held_out",
            title="Precision Octave Leap (C4 -> C5)",
            instruction="Play Middle C (C4) then leap cleanly to C5 with accurate timing.",
            default_env_preset="social_coworking",
            difficulty="medium",
            time_limit_s=30.0,
            energy_budget_j=80.0,
            evaluator_config={
                "target_notes": [
                    {"midi": 60, "onset_s": 0.10, "duration_s": 0.40},
                    {"midi": 72, "onset_s": 0.65, "duration_s": 0.45},
                ],
                "max_cents_error": 28.0,
                "pass_threshold": 0.75,
            },
            allowed_env_presets=("social_coworking", "home_living_room"),
            tags=("piano", "octave", "held_out"),
        ),
        # --- electronics_repair (held_out) ---
        BenchmarkTaskSpec(
            task_id="er_eval_full_board_repair",
            domain="electronics_repair",
            split="held_out",
            title="Full Circuit Repair & Enclosure Fastening",
            instruction="Complete the LED indicator circuit safely (5-30 mA, no short) and seat the chassis screw (>=4 turns).",
            default_env_preset="datacenter_noc",
            difficulty="hard",
            time_limit_s=95.0,
            energy_budget_j=140.0,
            evaluator_config={
                "require_circuit": True,
                "require_fastener": True,
                "target_led_id": "led_status",
                "min_led_current_ma": 5.0,
                "max_led_current_ma": 30.0,
                "min_screw_turns": 4.0,
            },
            allowed_env_presets=("datacenter_noc", "scientific_lab"),
            tags=("circuit", "fastener", "combined", "held_out"),
        ),
        BenchmarkTaskSpec(
            task_id="er_eval_polarity_debug",
            domain="electronics_repair",
            split="held_out",
            title="Reverse-Polarity LED Rework",
            instruction="Flip and seat the reverse-biased LED so led_pwr conducts cleanly between 5 and 30 mA.",
            default_env_preset="scientific_lab",
            difficulty="medium",
            time_limit_s=70.0,
            energy_budget_j=105.0,
            evaluator_config={
                "require_circuit": True,
                "require_fastener": False,
                "target_led_id": "led_pwr",
                "min_led_current_ma": 5.0,
                "max_led_current_ma": 30.0,
            },
            allowed_env_presets=("scientific_lab", "datacenter_noc"),
            tags=("circuit", "polarity", "held_out"),
        ),
        # --- scientific_lab (held_out) ---
        BenchmarkTaskSpec(
            task_id="sl_eval_full_assay",
            domain="scientific_lab",
            split="held_out",
            title="End-to-End Wet-Lab Assay (Weigh, Pipette, Focus)",
            instruction="Weigh 500.0 mg (±3 mg), transfer 50.0 uL (±1.5 uL) with full conservation, and focus microscope (>=0.85).",
            default_env_preset="scientific_lab",
            difficulty="hard",
            time_limit_s=120.0,
            energy_budget_j=150.0,
            evaluator_config={
                "check_balance": True,
                "target_mg": 500.0,
                "tol_mg": 3.0,
                "check_pipette": True,
                "target_ul": 50.0,
                "tol_ul": 1.5,
                "max_conservation_error_ul": 1e-3,
                "check_microscope": True,
                "min_focus_score": 0.85,
            },
            allowed_env_presets=("scientific_lab",),
            tags=("balance", "pipette", "microscope", "held_out"),
        ),
        BenchmarkTaskSpec(
            task_id="sl_eval_microscope_focus",
            domain="scientific_lab",
            split="held_out",
            title="Optical Microscope Fine-Focus Calibration",
            instruction="Adjust coarse and fine focus knobs until specimen optical sharpness reaches at least 0.85.",
            default_env_preset="scientific_lab",
            difficulty="medium",
            time_limit_s=55.0,
            energy_budget_j=80.0,
            evaluator_config={"check_microscope": True, "min_focus_score": 0.85},
            allowed_env_presets=("scientific_lab",),
            tags=("microscope", "optics", "held_out"),
        ),
        # --- everyday_manipulation (held_out) ---
        BenchmarkTaskSpec(
            task_id="em_eval_room_setup",
            domain="everyday_manipulation",
            split="held_out",
            title="Domestic Room Setup (Door, Drawer & Light Switch)",
            instruction="Open cabinet to 60 deg, pull drawer to 0.20 m, and toggle the wall light switch ON (1.0).",
            default_env_preset="home_living_room",
            difficulty="hard",
            time_limit_s=85.0,
            energy_budget_j=135.0,
            evaluator_config={
                "check_door": True,
                "target_door_angle_deg": 60.0,
                "door_tol_deg": 8.0,
                "check_drawer": True,
                "target_drawer_extension_m": 0.20,
                "drawer_tol_m": 0.025,
                "check_light": True,
                "target_light_intensity": 1.0,
            },
            allowed_env_presets=("home_living_room", "social_coworking"),
            tags=("door", "drawer", "light_switch", "held_out"),
        ),
        BenchmarkTaskSpec(
            task_id="em_eval_lights_out_close",
            domain="everyday_manipulation",
            split="held_out",
            title="End-of-Day Closeout (Close Cabinet & Switch Off)",
            instruction="Close the cabinet door to 0 deg (±5 deg) and toggle the room light OFF (0.0).",
            default_env_preset="home_living_room",
            difficulty="medium",
            time_limit_s=55.0,
            energy_budget_j=95.0,
            evaluator_config={
                "check_door": True,
                "target_door_angle_deg": 0.0,
                "door_tol_deg": 5.0,
                "check_light": True,
                "target_light_intensity": 0.0,
            },
            allowed_env_presets=("home_living_room", "social_coworking"),
            tags=("door", "light_switch", "held_out"),
        ),
    )
    return train_tasks, held_out_tasks


_TRAIN_TASKS, _HELD_OUT_TASKS = _build_benchmark_tasks()

BENCHMARK_SPLITS: dict[str, tuple[Any, ...]] = {
    "train_robots": _TRAIN_ROBOTS,
    "held_out_robots": _HELD_OUT_ROBOTS,
    "train_environments": _TRAIN_ENVIRONMENTS,
    "held_out_environments": _HELD_OUT_ENVIRONMENTS,
    "train_tasks": _TRAIN_TASKS,
    "held_out_tasks": _HELD_OUT_TASKS,
}


# ---------------------------------------------------------------------------
# UnifiedEmbodiedBenchmarkSuite
# ---------------------------------------------------------------------------


class UnifiedEmbodiedBenchmarkSuite:
    """Unified multi-domain embodied benchmark orchestrator, evaluator, and reporter."""

    def __init__(
        self,
        *,
        catalog: RobotCatalog | None = None,
        randomizer: DomainRandomizer | None = None,
        extra_tasks: Sequence[BenchmarkTaskSpec] = (),
    ) -> None:
        self.catalog = catalog if catalog is not None else RobotCatalog.load()
        self.randomizer = randomizer if randomizer is not None else DomainRandomizer()
        self._evaluators: dict[str, PhysicalEvaluator] = {
            "written_exam": WrittenExamEvaluator(),
            "musical_instrument": PianoPerformanceEvaluator(),
            "electronics_repair": ElectronicsAssemblyEvaluator(),
            "scientific_lab": ScientificExperimentEvaluator(),
            "everyday_manipulation": EverydayManipulationEvaluator(),
            "computer_work": ComputerWorkflowEvaluator(),
        }
        all_tasks = list(BENCHMARK_SPLITS["train_tasks"]) + list(BENCHMARK_SPLITS["held_out_tasks"]) + list(extra_tasks)
        self._tasks: dict[str, BenchmarkTaskSpec] = {t.task_id: t for t in all_tasks}

    def get_evaluator(self, domain: str) -> PhysicalEvaluator:
        key = domain.strip().lower()
        if key not in self._evaluators:
            raise ValueError(f"Unknown benchmark domain {domain!r}; available: {', '.join(sorted(self._evaluators))}")
        return self._evaluators[key]

    def get_task(self, task_id: str) -> BenchmarkTaskSpec:
        if task_id not in self._tasks:
            raise KeyError(f"Unknown benchmark task_id {task_id!r}")
        return self._tasks[task_id]

    def validate_robot_splits(self) -> dict[str, list[str]]:
        """Verify every robot slug in train/held_out splits exists in RobotCatalog and is disjoint."""
        train = list(BENCHMARK_SPLITS["train_robots"])
        held_out = list(BENCHMARK_SPLITS["held_out_robots"])
        missing_train = [r for r in train if r not in self.catalog]
        missing_held_out = [r for r in held_out if r not in self.catalog]
        overlap = sorted(set(train) & set(held_out))
        if missing_train or missing_held_out or overlap:
            raise ValueError(
                f"Invalid robot splits: missing_train={missing_train}, "
                f"missing_held_out={missing_held_out}, overlap={overlap}"
            )
        return {"train_robots": train, "held_out_robots": held_out}

    def list_tasks(
        self,
        *,
        domain: str | None = None,
        split: str | None = None,
    ) -> list[BenchmarkTaskSpec]:
        """List benchmark tasks filtered by optional ``domain`` and/or ``split``."""
        tasks = list(self._tasks.values())
        if domain is not None:
            dom = domain.strip().lower()
            if dom not in self._evaluators:
                raise ValueError(f"Unknown domain {domain!r}; valid domains: {', '.join(ALL_DOMAINS)}")
            tasks = [t for t in tasks if t.domain == dom]
        if split is not None:
            sp = split.strip().lower()
            if sp not in ("train", "held_out"):
                raise ValueError(f"Unknown split {split!r}; expected 'train' or 'held_out'")
            tasks = [t for t in tasks if t.split == sp]
        return tasks

    def sample_episode_config(
        self,
        split: str = "train",
        seed: int = 42,
        *,
        domain: str | None = None,
        task_id: str | None = None,
        robot: str | None = None,
        env_preset: str | None = None,
    ) -> dict[str, Any]:
        """Deterministically sample a randomized episode configuration for `split` and `seed`.

        Returns both the public agent-safe configuration and the selected `task_spec`
        (while keeping `public_task` strictly free of privileged evaluator targets).
        """
        sp = split.strip().lower()
        if sp not in ("train", "held_out"):
            raise ValueError(f"split must be 'train' or 'held_out', got {split!r}")

        rng = np.random.default_rng((int(seed) * 2654435761 + (0 if sp == "train" else 97)) & 0xFFFFFFFF)

        # Select task
        if task_id is not None:
            task_spec = self.get_task(task_id)
        else:
            candidates = self.list_tasks(domain=domain, split=sp)
            if not candidates:
                raise ValueError(f"No tasks available for domain={domain!r}, split={sp!r}")
            task_spec = candidates[int(rng.integers(0, len(candidates)))]

        # Select robot from the split's verified catalog pool
        robot_pool = BENCHMARK_SPLITS["train_robots"] if sp == "train" else BENCHMARK_SPLITS["held_out_robots"]
        if robot is not None:
            resolved_robot = self.catalog.get(robot).slug
        else:
            resolved_robot = str(robot_pool[int(rng.integers(0, len(robot_pool)))])
            if resolved_robot not in self.catalog:
                raise KeyError(f"Split robot {resolved_robot!r} not found in RobotCatalog")

        # Select environment preset from the split's pool (preferring task-compatible presets in split)
        env_pool = BENCHMARK_SPLITS["train_environments"] if sp == "train" else BENCHMARK_SPLITS["held_out_environments"]
        if env_preset is not None:
            resolved_env = str(env_preset)
        else:
            compat = [p for p in task_spec.allowed_env_presets if p in env_pool]
            if compat:
                resolved_env = str(compat[int(rng.integers(0, len(compat)))])
            elif task_spec.default_env_preset in env_pool:
                resolved_env = task_spec.default_env_preset
            else:
                resolved_env = str(env_pool[int(rng.integers(0, len(env_pool)))])

        perturbation = self.randomizer.sample(seed=int(seed), split=sp)

        return {
            "seed": int(seed),
            "split": sp,
            "robot": resolved_robot,
            "env_preset": resolved_env,
            "domain": task_spec.domain,
            "task_id": task_spec.task_id,
            "task_spec": task_spec,
            "public_task": task_spec.public_spec(),
            "realism": perturbation.realism,
            "perturbation": perturbation,
        }

    def evaluate_episode(
        self,
        task_spec: BenchmarkTaskSpec | str,
        artifacts: Mapping[str, Any],
    ) -> BenchmarkMetrics:
        """Evaluate an episode's physical artifacts using the domain's independent evaluator.

        Automatically enforces ``success = False`` whenever ``causality_violations > 0``.
        """
        spec = self.get_task(task_spec) if isinstance(task_spec, str) else task_spec
        evaluator = self.get_evaluator(spec.domain)

        # Strip privileged intent fields before passing to the evaluator as defense in depth
        clean_artifacts = {k: v for k, v in artifacts.items() if k not in _PRIVILEGED_SECRET_KEYS}
        outcome = evaluator.evaluate(clean_artifacts, spec.evaluator_config)

        completion_time_s = max(0.0, float(_first_present(clean_artifacts, "completion_time_s", "elapsed_s", default=0.0)))
        energy_j = max(0.0, float(_first_present(clean_artifacts, "energy_j", "total_energy_j", default=0.0)))
        causality_violations = max(0, int(_first_present(clean_artifacts, "causality_violations", default=0)))
        self_collisions = max(0, int(_first_present(clean_artifacts, "self_collisions", default=0)))
        fat_finger_events = max(0, int(_first_present(clean_artifacts, "fat_finger_events", default=0)))
        recovery_count = max(0, int(_first_present(clean_artifacts, "recovery_count", default=0)))

        robot = str(_first_present(clean_artifacts, "robot", default="unknown"))
        env_preset = str(_first_present(clean_artifacts, "env_preset", default=spec.default_env_preset))
        split = str(_first_present(clean_artifacts, "split", default=spec.split))

        # Motion efficiency: prefer supplied physical path efficiency, else derive from energy & time budgets
        raw_eff = _first_present(clean_artifacts, "motion_efficiency")
        if raw_eff is not None:
            motion_efficiency = _clamp(float(raw_eff), 0.0, 1.0)
        else:
            energy_ratio = energy_j / max(spec.energy_budget_j, 1e-6)
            time_ratio = completion_time_s / max(spec.time_limit_s, 1e-6)
            energy_eff = _clamp(1.0 / (1.0 + max(0.0, energy_ratio - 0.5)), 0.0, 1.0)
            time_eff = _clamp(1.0 - 0.5 * max(0.0, time_ratio - 0.25), 0.0, 1.0)
            motion_efficiency = _clamp(0.6 * energy_eff + 0.4 * time_eff, 0.0, 1.0)

        details = dict(outcome.details)
        score = outcome.score
        precision = outcome.precision
        success = outcome.success

        # Hard physical honesty gate: ANY causality violation automatically invalidates success!
        if causality_violations > 0:
            success = False
            score = 0.0
            precision = 0.0
            details["causality_disqualified"] = True
            details["pre_disqualification_score"] = round(outcome.score, 4)

        return BenchmarkMetrics(
            task_id=spec.task_id,
            domain=spec.domain,
            robot=robot,
            env_preset=env_preset,
            split=split,
            success=success,
            score=score,
            completion_time_s=completion_time_s,
            energy_j=energy_j,
            motion_efficiency=motion_efficiency,
            precision=precision,
            causality_violations=causality_violations,
            self_collisions=self_collisions,
            fat_finger_events=fat_finger_events,
            recovery_count=recovery_count,
            details=details,
        )

    @staticmethod
    def summarize_results(metrics_list: Sequence[BenchmarkMetrics]) -> dict[str, Any]:
        """Aggregate episode metrics into pass rate, mean score, mean energy, violation rate,
        per-domain breakdown, and train vs. held-out generalization gap.
        """
        items = list(metrics_list)
        if not items:
            return {
                "num_episodes": 0,
                "pass_rate": 0.0,
                "mean_score": 0.0,
                "mean_completion_time_s": 0.0,
                "mean_energy_j": 0.0,
                "mean_motion_efficiency": 0.0,
                "mean_precision": 0.0,
                "violation_rate": 0.0,
                "total_causality_violations": 0,
                "mean_self_collisions": 0.0,
                "mean_fat_finger_events": 0.0,
                "mean_recovery_count": 0.0,
                "per_domain": {},
                "per_split": {},
                "generalization_gap": {
                    "train_pass_rate": None,
                    "held_out_pass_rate": None,
                    "pass_rate_gap": None,
                    "train_mean_score": None,
                    "held_out_mean_score": None,
                    "score_gap": None,
                },
            }

        def _agg(subset: Sequence[BenchmarkMetrics]) -> dict[str, Any]:
            n = len(subset)
            return {
                "num_episodes": n,
                "pass_rate": round(sum(1 for m in subset if m.success) / n, 4),
                "mean_score": round(sum(m.score for m in subset) / n, 4),
                "mean_completion_time_s": round(sum(m.completion_time_s for m in subset) / n, 4),
                "mean_energy_j": round(sum(m.energy_j for m in subset) / n, 4),
                "mean_motion_efficiency": round(sum(m.motion_efficiency for m in subset) / n, 4),
                "mean_precision": round(sum(m.precision for m in subset) / n, 4),
                "violation_rate": round(sum(1 for m in subset if m.causality_violations > 0) / n, 4),
                "total_causality_violations": int(sum(m.causality_violations for m in subset)),
                "mean_self_collisions": round(sum(m.self_collisions for m in subset) / n, 4),
                "mean_fat_finger_events": round(sum(m.fat_finger_events for m in subset) / n, 4),
                "mean_recovery_count": round(sum(m.recovery_count for m in subset) / n, 4),
            }

        overall = _agg(items)

        by_domain: dict[str, list[BenchmarkMetrics]] = {}
        by_split: dict[str, list[BenchmarkMetrics]] = {}
        for m in items:
            by_domain.setdefault(m.domain, []).append(m)
            by_split.setdefault(m.split, []).append(m)

        per_domain = {d: _agg(v) for d, v in sorted(by_domain.items())}
        per_split = {s: _agg(v) for s, v in sorted(by_split.items())}

        train_agg = per_split.get("train")
        held_out_agg = per_split.get("held_out")
        if train_agg is not None and held_out_agg is not None:
            gen_gap = {
                "train_pass_rate": train_agg["pass_rate"],
                "held_out_pass_rate": held_out_agg["pass_rate"],
                "pass_rate_gap": round(train_agg["pass_rate"] - held_out_agg["pass_rate"], 4),
                "train_mean_score": train_agg["mean_score"],
                "held_out_mean_score": held_out_agg["mean_score"],
                "score_gap": round(train_agg["mean_score"] - held_out_agg["mean_score"], 4),
            }
        else:
            gen_gap = {
                "train_pass_rate": train_agg["pass_rate"] if train_agg else None,
                "held_out_pass_rate": held_out_agg["pass_rate"] if held_out_agg else None,
                "pass_rate_gap": None,
                "train_mean_score": train_agg["mean_score"] if train_agg else None,
                "held_out_mean_score": held_out_agg["mean_score"] if held_out_agg else None,
                "score_gap": None,
            }

        return {
            **overall,
            "per_domain": per_domain,
            "per_split": per_split,
            "generalization_gap": gen_gap,
        }
