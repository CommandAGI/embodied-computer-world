"""G1 reach sequence for the raised cabinet and over-center wall switch."""


def cabinet(controller):
    """Exercise all three mechanisms in one uninterrupted physics rollout.

    These world-space fingertip waypoints are calibrated for the standing G1
    in everyday_manipulation. The Cartesian controller solves IK against the
    measured pose. No attachment, grasp constraint or mechanism command is used.
    A pull can slip, so use joint telemetry to score the resulting excursion.
    """
    # Enter the vertical handle from the side, draw it back, then lift clear.
    yield from controller.move("Reach for door", [0.19, 0.28, 0.64], 6)
    yield from controller.move("Hook door pull", [0.27, 0.31, 0.62], 8)
    yield from controller.move("Swing door", [0.23, 0.10, 0.64], 16)
    yield from controller.move("Release door", [0.32, 0.17, 0.84], 8)

    # Sweep the lever from below, past the spring's dead center.
    yield from controller.move("Reach below switch", [0.43, 0.32, 0.88], 8)
    yield from controller.move("Flip light switch", [0.406, 0.32, 0.999], 17)

    # Approach from above with the other hand, hook behind the bar and pull.
    yield from controller.move("Lift left hand", [-0.20, 0.18, 1.03], 15, side="left")
    yield from controller.move("Reach over drawer", [0.025, 0.295, 1.095], 15, side="left")
    yield from controller.move("Hook drawer pull", [0.01, 0.303, 0.936], 8, side="left")
    yield from controller.move("Slide drawer", [0, 0.15, 0.93], 14, side="left")
