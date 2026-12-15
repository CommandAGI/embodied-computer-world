"""Command-line interface for CommandAGI Embodied Computer World (`ecw`)."""

from __future__ import annotations

import argparse
import json
import sys

from .catalog import RobotCatalog
from .character_backends import (
    check_character_ecosystem,
    generate_charbaby_character,
    import_character,
    inspect_character_file,
    list_character_backends,
)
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

    p_chars = sub.add_parser("characters", help="Manage universal human/character backends (charbaby, MHR, CC5, MetaHuman, VRM, Mixamo, Rigify, MakeHuman)")
    chars_sub = p_chars.add_subparsers(dest="char_cmd", required=True)
    p_c_list = chars_sub.add_parser("list", help="List all 11 supported character backends and their licenses")
    p_c_list.add_argument("--commercial-only", action="store_true")
    chars_sub.add_parser("doctor", help="Check installed character tools (charbaby, MHR, Anny, Blender, Node core)")
    p_c_inspect = chars_sub.add_parser("inspect", help="Inspect a .glb or .vrm character file (backend, rig coverage, morphs, shaders)")
    p_c_inspect.add_argument("path")
    p_c_import = chars_sub.add_parser("import", help="Import/convert a .glb/.vrm/.fbx/.usd/.blend character for WorldSim")
    p_c_import.add_argument("path")
    p_c_import.add_argument("--out-dir", default=None)
    p_c_cb = chars_sub.add_parser("charbaby", help="Generate a rigged photorealistic character from reference photos using directed-games/charbaby")
    p_c_cb.add_argument("refs_dir", help="Folder of reference photos (front.png, profile_left.png, ...)")
    p_c_cb.add_argument("out_dir", help="Output character directory")
    p_c_cb.add_argument("--name", default="character")
    p_c_cb.add_argument("--cpu-only", action="store_true")

    args = parser.parse_args(argv)
    catalog = RobotCatalog.load()

    if args.cmd == "characters":
        if args.char_cmd == "list":
            rows = list_character_backends(commercial_safe_only=args.commercial_only)
            print(json.dumps(rows, indent=2))
            return 0
        if args.char_cmd == "doctor":
            print(json.dumps(check_character_ecosystem(), indent=2))
            return 0
        if args.char_cmd == "inspect":
            asset = inspect_character_file(args.path)
            print(json.dumps(asset.__dict__, indent=2))
            return 0
        if args.char_cmd == "import":
            asset = import_character(args.path, out_dir=args.out_dir)
            print(json.dumps(asset.__dict__, indent=2))
            return 0
        if args.char_cmd == "charbaby":
            asset = generate_charbaby_character(args.refs_dir, args.out_dir, name=args.name, cpu_only=args.cpu_only)
            print(json.dumps(asset.__dict__, indent=2))
            return 0
        return 1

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
