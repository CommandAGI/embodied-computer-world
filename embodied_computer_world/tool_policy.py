"""Franka baselines using a passive driver bushing and drafting guide.

Only the planner sees hardware telemetry. Joint targets and finger actuators
are the only controls. Positions are in metres in the workplace frame.
"""

_DOWN = [0, 0, 1]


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
