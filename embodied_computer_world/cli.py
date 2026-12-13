"""CLI for ``embodied-computer-world`` — browse all 591 CommandAGI robots, run demos, record LeRobot datasets."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .catalog import get_robot, list_robots, load_catalog, search_robots
from .commandagi_export import export_commandagi_scene_tsx


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(
        prog="embodied-computer-world",
        description="3D Embodied Computer-Use RL Environment over ALL 591 CommandAGI Assets Library robots.",
    )
    sub = p.add_subparsers(dest="cmd", required=True)

    p_list = sub.add_parser("list-robots", help="List articulated robots from the CommandAGI library")
    p_list.add_argument("--category", default=None, help="Filter by category (humanoid, arm, dual_arm, dexterous_hand, quadruped, mobile_manipulator, gripper, other)")
    p_list.add_argument("--min-dof", type=int, default=None)
    p_list.add_argument("--max-dof", type=int, default=None)
    p_list.add_argument("--limit", type=int, default=50)
    p_list.add_argument("--json", action="store_true")

    p_search = sub.add_parser("search", help="Search the CommandAGI robot library")
    p_search.add_argument("query")
    p_search.add_argument("--limit", type=int, default=25)

    p_info = sub.add_parser("info", help="Show detailed specs for one CommandAGI robot")
    p_info.add_argument("robot")

    p_demo = sub.add_parser("demo", help="Run a physical typing demo with any CommandAGI robot")
    p_demo.add_argument("--robot", default="wonik-allegro-hand-right")
    p_demo.add_argument("--text", default="hi")
    p_demo.add_argument("--computer", default="builtin")
    p_demo.add_argument("--save-frame", default=None, help="Optional PNG path to save the robot's egocentric camera frame")

    p_exp = sub.add_parser("export-tsx", help="Export workstation + robot as a CommandAGI .3d.tsx scene")
    p_exp.add_argument("robot")
    p_exp.add_argument("-o", "--out", default=None)

    args = p.parse_args(argv)

    if args.cmd == "list-robots":
        cat = load_catalog()
        robots = list_robots(category=args.category, min_dof=args.min_dof, max_dof=args.max_dof)
        if args.json:
            print(json.dumps({"total": len(robots), "categories": cat.categories(), "robots": [r.summary() for r in robots[: args.limit]]}, indent=2))
            return 0
        print(f"CommandAGI Robot Assets Library: {len(cat)} articulated robots ({len(robots)} matched)")
        print("Categories:", ", ".join(f"{k}={v}" for k, v in cat.categories().items()))
        for r in robots[: args.limit]:
            print(f"  {r.id:42s} {r.category:18s} {r.dof:2d} DoF  [{r.license}]  {r.name}")
        if len(robots) > args.limit:
            print(f"  ... ({len(robots) - args.limit} more; pass --limit {len(robots)} to see all)")
        return 0

    if args.cmd == "search":
        hits = search_robots(args.query, limit=args.limit)
        for r in hits:
            print(f"  {r.id:42s} {r.category:18s} {r.dof:2d} DoF  {r.name}")
        return 0

    if args.cmd == "info":
        r = get_robot(args.robot)
        print(json.dumps(r.summary(), indent=2))
        print(f"Joints ({len(r.joints)}): " + ", ".join(j.name for j in r.joints[:20]) + (" ..." if len(r.joints) > 20 else ""))
        return 0

    if args.cmd == "export-tsx":
        tsx = export_commandagi_scene_tsx(args.robot)
        if args.out:
            Path(args.out).write_text(tsx, encoding="utf-8")
            print(f"Wrote {args.out}")
        else:
            print(tsx)
        return 0

    if args.cmd == "demo":
        from PIL import Image
        from .demo_policy import PhysicalDemoController
        from .env import EmbodiedComputerEnv

        env = EmbodiedComputerEnv(
            robot=args.robot,
            task="type_text",
            task_kwargs={"target": args.text, "require_enter": True},
            computer=args.computer,
            action_mode="joint_position",
            render_images=bool(args.save_frame),
        )
        try:
            env.reset(seed=42)
            ctrl = PhysicalDemoController(env)
            info = ctrl.type_string(args.text, press_enter=True)
            print(f"Robot: {env.robot_spec.id} ({env.robot_spec.dof} DoF)")
            print(f"Physical key presses: {info.get('peripherals', {}).get('total_key_presses', 0)}")
            print(f"OS typed_text: {info.get('computer_state', {}).get('typed_text', '')!r}")
            print(f"Task success: {info.get('metrics', {}).get('success', False)}")
            if args.save_frame:
                frame = env.render()
                if frame is not None:
                    Image.fromarray(frame).save(args.save_frame)
                    print(f"Saved robot head_cam view → {args.save_frame}")
        finally:
            env.close()
        return 0

    return 1


if __name__ == "__main__":
    sys.exit(main())
