"""Command-line interface for CommandAGI Embodied Computer World (`ecw`)."""

from __future__ import annotations

import argparse
import json
import sys

from .catalog import RobotCatalog
from .demo_policy import HumanoidCoordinateFrameController
from .env import EmbodiedComputerEnv
from .tasks import TypeTextTask


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="ecw",
        description="CommandAGI Embodied Computer World — 100% offline CommandAGI SimEngine RL environment",
    )
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_robots = sub.add_parser("robots", help="List or search all 591 CommandAGI Assets Library robots")
    p_robots.add_argument("--category", default=None, help="Filter by category (humanoid, arm, dual_arm, ...)")
    p_robots.add_argument("--search", default=None, help="Search by slug/name/vendor")
    p_robots.add_argument("--limit", type=int, default=30)

    p_demo = sub.add_parser("demo", help="Run a live Unitree G1 humanoid calibration + typing + mouse demo")
    p_demo.add_argument("--robot", default="unitree-g1", help="Robot slug (default: unitree-g1)")
    p_demo.add_argument("--text", default="hi", help="Text to physically type")
    p_demo.add_argument("--no-calibrate", action="store_true", help="Skip uncalibrated frame probe phase")

    p_info = sub.add_parser("info", help="Inspect a robot and print environment metadata")
    p_info.add_argument("--robot", default="unitree-g1")

    args = parser.parse_args(argv)
    catalog = RobotCatalog.load()

    if args.cmd == "robots":
        rows = catalog.search(query=args.search, category=args.category)
        print(f"Found {len(rows)} / {len(catalog)} CommandAGI Assets Library robots:")
        for spec in rows[: args.limit]:
            print(f"  {spec.slug:40s} | {spec.category:18s} | {spec.dof:2d} DoF | {spec.vendor}")
        if len(rows) > args.limit:
            print(f"  ... ({len(rows) - args.limit} more; pass --limit to show more)")
        return 0

    if args.cmd == "info":
        spec = catalog.get(args.robot)
        print(
            json.dumps(
                {
                    "engine": "commandagi-sim-engine",
                    "slug": spec.slug,
                    "name": spec.name,
                    "vendor": spec.vendor,
                    "category": spec.category,
                    "dof": spec.dof,
                    "catalog_total": len(catalog),
                },
                indent=2,
            )
        )
        return 0

    if args.cmd == "demo":
        env = EmbodiedComputerEnv(robot=args.robot, task=TypeTextTask(args.text), render_width=160, render_height=120)
        try:
            env.reset(seed=42)
            ctrl = HumanoidCoordinateFrameController(env)
            if not args.no_calibrate:
                cal = ctrl.calibrate_coordinate_frame(skip_render=True)
                print("Coordinate frame calibration:", json.dumps(cal))
            typed = ctrl.type_text(args.text, skip_render=True)
            ctrl.operate_mouse(skip_render=True)
            state = env.computer.state()
            print(
                json.dumps(
                    {
                        "engine": "commandagi-sim-engine",
                        "robot": env.robot_spec.slug,
                        "keys_pressed": typed,
                        "computer_state": state,
                        "total_acoustic_events": env._total_acoustic_events,
                    },
                    indent=2,
                )
            )
        finally:
            env.close()
        return 0

    return 1


if __name__ == "__main__":
    sys.exit(main())
