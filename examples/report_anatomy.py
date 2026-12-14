"""Summarize paired anatomy_cohort.mjs runs, checking that the skin stays passive."""

import argparse
import json
from pathlib import Path

import numpy as np


def read(path):
    return [json.loads(line) for line in Path(path).read_text().splitlines()]


def quantiles(values):
    return dict(zip(("min", "p05", "median", "p95", "max"),
                    np.quantile(values, (0, .05, .5, .95, 1)).round(5).tolist()))


def summarize(before, after):
    if not after or len(before) != len(after):
        raise ValueError("Incomplete pair")
    for i, (a, b) in enumerate(zip(before, after)):
        if a["index"] != i or a["look"] != b["look"] or b["index"] != i:
            raise ValueError(f"Different anatomy at {i}")
        for key in ("mass", "groundReactionBodyWeights", "minHeadM", "distanceM"):
            if a[key] != b[key]:
                raise ValueError(f"Mechanical divergence in {key} at {i}")
    return {
        "generator": "examples/anatomy_cohort.mjs",
        "population": "Synthetic independent adult parameters, uniform draws, seed 4527",
        "protocol": "6 s apiece at 240 Hz. Last 90 control intervals at 20 Hz for walking metrics.",
        "subjects": len(after),
        "groundReactionSamplesMatchedAt5Decimals": sum(len(b["groundReactionBodyWeights"]) for b in after),
        "formerPeakIndentMm": quantiles([a["maxIndentMm"] for a in before]),
        **{key: quantiles([b[key] for b in after]) for key in (
            "mass", "meanGroundReaction", "peakGroundReaction", "minGroundReaction",
            "maxIndentMm", "peakContactKPa", "minHeadM", "distanceM",
            "activePassiveMm", "breathRmsMm")},
        "increasingElbowResponseCount": sum(all(x < y for x, y in zip(b["elbowMm"], b["elbowMm"][1:]))
                                             for b in after),
        "opposedGravityResponseCount": sum(b["gravity"][1][0] > 0 > b["gravity"][2][0] for b in after),
        "limitations": "Sensitivity tests only. GRF in body weights is averaged per interval. "
                       "Pressure and indentation are model estimates. No force plate or motion capture reference.",
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before")
    parser.add_argument("after")
    args = parser.parse_args()
    print(json.dumps(summarize(read(args.before), read(args.after)), indent=2, allow_nan=False))
