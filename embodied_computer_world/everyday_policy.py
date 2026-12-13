"""G1 reach sequence for the raised cabinet and over-center wall switch."""

import math


def cabinet(controller):
    """Exercise all three mechanisms in one uninterrupted physics rollout.

    These world-space fingertip waypoints are calibrated for the standing G1
    in everyday_manipulation. The Cartesian controller solves IK against the
    measured pose. No attachment, grasp constraint or mechanism command is used.
    A pull can slip, so use joint telemetry to score the resulting excursion.
    """
    # Left-jamb revolute Z hinge at (-0.276, 0.346); vertical handle bar center at (0.240, 0.250).
    # Enter the handle gap from the right so the curved right index finger hooks naturally behind
    # the bar, then follow the true circular swing arc around the hinge up to ~75 deg.
    hinge_x, hinge_y = -0.276, 0.346
    rx0, ry0 = 0.495, -0.065

    def door_angle_rad() -> float:
        _, _, z, w = controller.info["hardware"]["cabinet-door"]["quat"]
        return abs(2.0 * math.atan2(z, w))

    def arc_point(theta_rad: float) -> list[float]:
        return [
            hinge_x + rx0 * math.cos(theta_rad) + ry0 * math.sin(theta_rad),
            hinge_y - rx0 * math.sin(theta_rad) + ry0 * math.cos(theta_rad),
            0.62,
        ]

    yield from controller.move("Reach for door", [0.32, 0.20, 0.61], 10, max_step=0.045)
    yield from controller.move("Reach for door", [0.32, 0.285, 0.61], 10, max_step=0.045)
    yield from controller.move("Hook door pull", [0.20, 0.290, 0.61], 10, max_step=0.045)
    for k in range(38):
        theta = door_angle_rad()
        if theta >= math.radians(74.0):
            break
        lead = min(math.radians(84.0), max(theta + math.radians(22.0), math.radians(28.0 + k * 1.8)))
        yield from controller.move("Swing door", arc_point(lead), 1, max_step=0.045)

    # Lift clear above the open door before moving right toward the wall switch.
    ee = controller.obs["ee_pos"]
    yield from controller.move("Release door", [float(ee[0]) + 0.08, float(ee[1]), 0.88], 12, max_step=0.045)
    yield from controller.move("Release door", [0.32, 0.16, 0.87], 14, max_step=0.045)

    # Sweep the wall toggle lever from below past dead center, then step laterally clear
    # to the right of the lever before retracting so it stays latched off.
    yield from controller.move("Reach below switch", [0.40, 0.305, 0.86], 14, max_step=0.045)
    for _ in range(26):
        yield from controller.move("Flip light switch", [0.39, 0.32, 1.03], 1, max_step=0.045)
        st = controller.info["domain_telemetry"]["mechanisms"]["everyday"]
        if not st["lightSwitch"]["switchOn"] and st["toggleAngleRad"] < -0.33:
            break
    yield from controller.move("Clear switch", [0.50, 0.28, 1.04], 8, max_step=0.045)
    yield from controller.move("Clear switch", [0.48, 0.14, 0.96], 8, max_step=0.045)

    # Approach from above with the left hand, hook behind the horizontal drawer pull bar
    # (y = 0.250, z = 0.948, gap y = 0.256..0.330), and draw smoothly along the prismatic -Y rail.
    drawer_start_y = controller.initial["cabinet-drawer"]["pos"][1]
    for k in range(22):
        yield from controller.move("Lift left hand", [-0.18, 0.16, 1.08], 1, side="left", max_step=0.045)
        if controller.info["ee_left_pos"][2] > 1.02 and k >= 8:
            break
    for k in range(26):
        yield from controller.move("Reach over drawer", [0.00, 0.305, 1.09], 1, side="left", max_step=0.045)
        ee_l = controller.info["ee_left_pos"]
        if abs(ee_l[0]) < 0.045 and ee_l[1] > 0.275 and ee_l[2] > 1.02 and k >= 8:
            break
    for k in range(20):
        yield from controller.move("Hook drawer pull", [0.00, 0.295, 0.915], 1, side="left", max_step=0.045)
        if controller.info["ee_left_pos"][2] < 0.945 and k >= 6:
            break
    for _ in range(36):
        ext = drawer_start_y - controller.info["hardware"]["cabinet-drawer"]["pos"][1]
        if ext >= 0.275:
            break
        bar_y = 0.250 - ext
        target_y = max(-0.08, bar_y - 0.065)
        target_x = -0.10 * min(1.0, ext / 0.24)
        yield from controller.move("Slide drawer", [target_x, target_y, 0.925], 1, side="left", max_step=0.045)
