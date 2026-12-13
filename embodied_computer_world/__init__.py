"""Embodied Computer World — 3D RL environment over ALL 591 robots in the CommandAGI Assets Library.

Agents embody real robots (humanoids, arms, dual arms, dexterous hands, quadrupeds, mobile
manipulators) and physically press a 61-key mechanical keyboard, push/click a 3D optical mouse,
and read a live monitor framebuffer through their egocentric robot cameras.
"""
from __future__ import annotations

import gymnasium as gym

from .catalog import (
    BodySpec,
    JointSpec,
    LinkJointSpec,
    LinkSpec,
    RobotCatalog,
    RobotSpec,
    fetch_upstream_mjcf,
    get_robot,
    list_robots,
    load_catalog,
    search_robots,
)
from .commandagi_export import export_commandagi_scene_tsx
from .computer_backend import (
    BuiltInDesktopBackend,
    CommandAGICloudBackend,
    CommandAGILocalBackend,
    ComputaCoSteppedBackend,
    ComputerBackend,
    make_computer_backend,
)
from .demo_policy import PhysicalDemoController
from .env import EmbodiedComputerEnv
from .peripherals import PeripheralEvent, PhysicalPeripheralBridge
from .renderer import CameraRealismConfig, WorkstationRenderer
from .robot_builder import BuiltRobotMeta, build_scene_xml
from .tasks import (
    BUILTIN_TASKS,
    CalculatorTask,
    CallableTask,
    ClickButtonTask,
    CommandAGIEvalTaskAdapter,
    ComputerTask,
    FormFillTask,
    MultiStepDesktopTask,
    OSWorldTaskAdapter,
    ShellCommandTask,
    TypeTextTask,
    make_task,
)
from .workstation import WorkstationLayout, compute_workstation_layout

__version__ = "0.1.0"

# Register standard Gymnasium environment ID
try:
    gym.register(
        id="EmbodiedComputer-v0",
        entry_point="embodied_computer_world.env:EmbodiedComputerEnv",
    )
except gym.error.Error:
    pass

__all__ = [
    "__version__",
    "EmbodiedComputerEnv",
    "RobotCatalog",
    "RobotSpec",
    "JointSpec",
    "LinkSpec",
    "LinkJointSpec",
    "BodySpec",
    "load_catalog",
    "list_robots",
    "search_robots",
    "get_robot",
    "fetch_upstream_mjcf",
    "build_scene_xml",
    "BuiltRobotMeta",
    "WorkstationLayout",
    "compute_workstation_layout",
    "PeripheralEvent",
    "PhysicalPeripheralBridge",
    "ComputerBackend",
    "BuiltInDesktopBackend",
    "ComputaCoSteppedBackend",
    "CommandAGILocalBackend",
    "CommandAGICloudBackend",
    "make_computer_backend",
    "CameraRealismConfig",
    "WorkstationRenderer",
    "ComputerTask",
    "TypeTextTask",
    "ClickButtonTask",
    "ShellCommandTask",
    "FormFillTask",
    "CalculatorTask",
    "MultiStepDesktopTask",
    "CallableTask",
    "OSWorldTaskAdapter",
    "CommandAGIEvalTaskAdapter",
    "BUILTIN_TASKS",
    "make_task",
    "PhysicalDemoController",
    "export_commandagi_scene_tsx",
]
