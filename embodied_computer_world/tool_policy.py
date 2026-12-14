"""Franka tool manipulation baselines (guided drafting/screwdriving + freehand pencil writing).

Only the planner sees hardware telemetry. Joint targets, wrist roll, and finger
actuators are the only controls. Positions are in metres in the workplace frame.
"""

import numpy as np

_DOWN = [0, 0, 1]


def _rotq(q, v):
    x, y, z, w = q
    vx, vy, vz = v
    tx = 2.0 * (y * vz - z * vy)
    ty = 2.0 * (z * vx - x * vz)
    tz = 2.0 * (x * vy - y * vx)
    return np.array(
        [
            vx + w * tx + y * tz - z * ty,
            vy + w * ty + z * tx - x * tz,
            vz + w * tz + x * ty - y * tx,
        ],
        dtype=float,
    )


def _move_until(controller, label, goal, max_steps, *, grip, speed=0.40, axis=_DOWN, tol=0.008):
    target = np.asarray(goal, dtype=float)
    for k in range(max_steps):
        yield from controller.move(label, goal, 1, grip=grip, speed=speed, axis=axis)
        if k >= 4 and float(np.linalg.norm(controller.obs["ee_pos"] - target)) < tol:
            break


def draw_freehand(controller):
    """Grasp `hex-pencil` freehand (no drafting guide), transport to notebook, write, and release.

    Uses real Rapier3D parallel-jaw contact friction to pick the horizontal pencil off the
    maple exam table, tilts and rolls the FR3 wrist into a nose-down writing posture,
    regulates downward tip normal force closed-loop across the exam sheet, and returns the
    pencil cleanly to the table.
    """
    hardware = controller.info["hardware"]
    x, y, z = hardware["hex-pencil"]["pos"]
    paper_z = 0.752

    # 1. Approach, lower open jaws straddling the hex shaft, pinch by real jaw friction, and lift.
    yield from _move_until(controller, "Approach pencil", [x, y, z + 0.14], 45, grip=False, speed=0.48)
    yield from _move_until(controller, "Lower jaws", [x, y, z + 0.007], 40, grip=False, speed=0.36, tol=0.004)
    yield from controller.move("Pinch pencil", [x, y, z + 0.007], 18, grip=True, speed=0.25, axis=_DOWN)
    yield from _move_until(controller, "Lift pencil", [x, y, z + 0.18], 40, grip=True, speed=0.38)

    # 2. Transport over the exam notebook, tilt gripper into writing plane, and roll wrist nose-down.
    yield from _move_until(
        controller, "Transport to notebook", [-0.03, 0.38, 0.90], 50, grip=True, speed=0.36, axis=_DOWN, tol=0.010
    )
    write_axis = np.array([0.73, -0.64, 0.24], dtype=float)
    down_vec = np.array([0.0, 0.0, 1.0], dtype=float)
    for k in range(1, 36):
        u = k / 35.0
        ax = down_vec * (1.0 - u) + write_axis * u
        ax = (ax / np.linalg.norm(ax)).tolist()
        yield from controller.move("Tilt wrist", [-0.03, 0.38, 0.90], 1, grip=True, speed=0.30, axis=ax)

    # Closed-loop wrist roll (`step_wrist`) away from joint7 limit until graphite tip points down.
    sign = -1.0 if float(controller.obs["qpos"][6]) > 0.0 else 1.0
    best_dz = 1.0
    for step_w in range(70):
        hp = controller.info["hardware"]["hex-pencil"]
        d = _rotq(hp["quat"], [1.0, 0.0, 0.0])
        if d[2] < -0.95:
            break
        if step_w > 10 and d[2] > best_dz + 0.02 and best_dz < -0.90:
            break
        best_dz = min(best_dz, float(d[2]))
        controller.obs, _, _, _, controller.info = controller.env.step_wrist(sign * 0.09)
        yield "Orient pencil tip", controller.obs, controller.info

    # 3. Descend smoothly until the graphite tip makes real physical contact with `exam-notebook`.
    cur_x, cur_y = float(controller.obs["ee_pos"][0]), float(controller.obs["ee_pos"][1])
    target_z = float(controller.obs["ee_pos"][2])
    for _ in range(45):
        hp = controller.info["hardware"]["hex-pencil"]
        tip = np.asarray(hp["pos"], dtype=float) + _rotq(hp["quat"], hp["tipLocalOffset"])
        force = float(hp["normalForceN"])
        if force >= 0.12 and tip[2] <= paper_z + 0.0003:
            break
        clearance = float(tip[2]) - paper_z
        dz = -min(0.005, max(0.002, clearance * 0.45))
        target_z = max(0.805, target_z + dz)
        yield from controller.move("Touch paper", [cur_x, cur_y, target_z], 1, grip=True, speed=0.22, axis=None)

    # 4. Closed-loop force-regulated freehand graphite stroke across the exam notebook.
    for k in range(60):
        hp = controller.info["hardware"]["hex-pencil"]
        force = float(hp["normalForceN"])
        target_z = float(np.clip(target_z + 0.0018 * (force - 0.30), 0.798, 0.865))
        sx = cur_x + 0.085 * (k + 1) / 60.0
        sy = cur_y + 0.015 * float(np.sin(2.0 * np.pi * (k + 1) / 60.0))
        yield from controller.move("Freehand stroke", [sx, sy, target_z], 1, grip=True, speed=0.10, axis=None)

    # 5. Lift off the paper, return pencil cleanly to the exam table, release jaws, and retract.
    yield from _move_until(controller, "Lift off paper", [cur_x + 0.085, cur_y, 0.92], 24, grip=True, speed=0.35, axis=None)
    yield from _move_until(controller, "Return pencil", [0.14, 0.38, 0.90], 45, grip=True, speed=0.38, axis=_DOWN)
    yield from _move_until(controller, "Lower to table", [0.14, 0.38, 0.768], 35, grip=True, speed=0.30, axis=_DOWN)
    yield from controller.move("Release pencil", [0.14, 0.38, 0.768], 16, grip=False, speed=0.25, axis=_DOWN)
    yield from _move_until(controller, "Retract arm", [0.14, 0.38, 0.88], 24, grip=False, speed=0.40, axis=_DOWN)


def erase(controller):
    """Pick up the eraser by its grip and scrub the left end of the drawn line."""
    hardware = controller.info["hardware"]
    x, y, z = hardware["rubber-eraser"]["pos"]
    _, line_y, pencil_z = hardware["hex-pencil"]["pos"]
    if abs(pencil_z - 0.840) > 0.01:
        raise ValueError("Erasing requires the passive drafting guide")
    for label, point, n, closed in [
        ("Park chuck", [0.045, 0.38, 0.88], 7, True),
        ("Clear chuck", [0.042, 0.35, 0.99], 15, True),
        ("Approach eraser", [x, y, z + 0.164], 24, False),
        ("Lower jaws", [x, y, z + 0.043], 24, False),
        ("Pinch eraser", [x, y, z + 0.043], 18, True),
        ("Lift eraser", [x, y, z + 0.060], 12, True),
        ("Align with line", [-0.061, line_y, z + 0.060], 24, True),
        ("Touch paper", [-0.061, line_y, z + 0.0415], 16, True),
    ]:
        yield from controller.move(label, point, n, grip=closed, speed=0.44, axis=_DOWN)
    height = z + 0.0415
    for end_x in (-0.037, -0.061, -0.037, -0.061, -0.037):
        for _ in range(16):
            force = controller.info["hardware"]["rubber-eraser"]["normalForceN"]
            height = min(z + 0.045, max(z + 0.038, height + 0.00035 * (force - 0.7)))
            yield from controller.move(
                "Rub graphite", [end_x, line_y, height], 1, grip=True, speed=0.14, axis=_DOWN
            )
    yield from controller.move(
        "Release eraser", [-0.037, line_y, height], 17, grip=False, speed=0.25, axis=_DOWN
    )


def _roll(controller, label, increment, n):
    for _ in range(n):
        controller.obs, _, _, _, controller.info = controller.env.step_wrist(increment)
        yield label, controller.obs, controller.info
        if (
            increment > 0
            and controller.info["domain_telemetry"]["mechanisms"]["electronics"]["fastenerSeated"]
        ):
            break


def turn_screw(controller, *, seat=False):
    """Roll clockwise once or repeat until the screw seats.

    Use max_steps=1400 or more when running a full seating sequence after
    the switch press. Each regrip includes a physical release and rewind.
    """
    x, y, z = controller.info["hardware"]["phillips-screwdriver"]["pos"]
    # Compensate steady Franka tool-centre error under load, keeping the
    # midpoint of the jaws on the bushing axis as the wrist rotates.
    x -= 0.0026
    y += 0.0016
    start_x, start_y, start_z = controller.obs["ee_pos"]
    if start_z < z + 0.135:
        yield from controller.move(
            "Clear workbench", [start_x, start_y, z + 0.15], 33, grip=False, speed=0.46, axis=_DOWN
        )
    for label, height, n, closed in [
        ("Approach driver", 0.15, 70, False),
        ("Align jaws", 0.085, 24, False),
        ("Pinch driver", 0.085, 22, True),
    ]:
        yield from controller.move(label, [x, y, z + height], n, grip=closed, speed=0.46, axis=_DOWN)
    yield from _roll(controller, "Turn driver", 0.04, 32)
    if not seat:
        return

    # Open before unwinding the wrist. The bearing retains the shaft and
    # the thread holds the screw between sweeps, with no active tool motor.
    grip_point = [x, y, z + 0.085]
    for attempt in range(11):
        yield from controller.move("Release driver", grip_point, 13, grip=False, speed=0.25, axis=_DOWN)
        if controller.info["domain_telemetry"]["mechanisms"]["electronics"]["fastenerSeated"]:
            return
        if attempt == 10:
            break
        yield from _roll(controller, "Unwind wrist", -0.10, 40)
        yield from controller.move("Regrip driver", grip_point, 15, grip=True, speed=0.25, axis=_DOWN)
        yield from _roll(controller, "Turn driver", 0.10, 42)
    raise RuntimeError("Driver lost engagement before the screw seated")
