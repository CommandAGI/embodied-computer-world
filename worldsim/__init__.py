"""CommandAGI WorldSim — General-Purpose Physically Grounded Embodied World Simulation.

Powered 100% offline by the open-source CommandAGI kernel (`commandagi-core-public`),
combining coupled bidirectional multiphysics (rigid/articulated, FEM/modal vibration,
volumetric Neo-Hookean soft tissue, thermal friction, electromechanical back-EMF),
6-layer parametric biomechanical humans, 74-muscle OpenSim MASS coordination,
compact sub-100K sparse SE(3) pose tracking, bottom-up organic agents with spatial
Klatt speech & acoustic habituation, inverse multiphysics, and real Linux desktops.

All symbols from the legacy `embodied_computer_world` namespace remain available here
(with `WorldSimEnv` as the primary alias for `EmbodiedComputerEnv`).
"""

from embodied_computer_world import *  # noqa: F401, F403
from embodied_computer_world import __all__ as _ecw_all
from embodied_computer_world.env import EmbodiedComputerEnv as WorldSimEnv
from embodied_computer_world.organic_human_motor import (
    DEFAULT_WEIGHTS_PATH as ORGANIC_MOTOR_WEIGHTS_PATH,
    ArticulatedHumanDynamics,
    HumanMorphology,
    OrganicHumanMotorMLP,
)

__all__ = sorted(
    set(_ecw_all)
    | {
        "WorldSimEnv",
        "ArticulatedHumanDynamics",
        "HumanMorphology",
        "OrganicHumanMotorMLP",
        "ORGANIC_MOTOR_WEIGHTS_PATH",
    }
)
