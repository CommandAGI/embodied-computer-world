"""CommandAGI Embodied Computer World — Realistic 3D Embodied Computer Use RL Environment.

Powered 100% offline by the open-source CommandAGI Simulator (`SimEngine` + Rapier WASM + `scene-render.js`)
with all 591 CommandAGI Assets Library robots, granular dust physics, variable friction, cabled dynamic
mouse, elastic monitor wobble, RealSense D435i depth, and 3D stereo binaural head microphones.
"""

from .acoustics import BinauralAcousticSynthesizer, write_stereo_wav
from .catalog import (
    RobotCatalog,
    RobotSpec,
    fetch_upstream_mjcf,
    get_robot,
    list_robots,
    load_catalog,
    search_robots,
)
from .commandagi_export import export_workstation_tsx
from .computer_backend import (
    BuiltInDesktopBackend,
    CommandAGICloudBackend,
    CommandAGILocalBackend,
    ComputaCoSteppedBackend,
    ComputerBackend,
    PeripheralEvent,
)
from .demo_policy import ControllerStepTrace, HumanoidCoordinateFrameController
from .env import WORKPLACE_PRESETS, EmbodiedComputerEnv, RealismConfig
from .real_os_backend import DockerLinuxDesktopBackend, is_docker_linux_desktop_available
from .robot_meshes import compile_real_robot_meshes
from .sim_client import CommandAGISimClient
from .tasks import (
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
)

__version__ = "0.2.0"

__all__ = [
    "BinauralAcousticSynthesizer",
    "BuiltInDesktopBackend",
    "CalculatorTask",
    "CallableTask",
    "ClickButtonTask",
    "CommandAGICloudBackend",
    "CommandAGIEvalTaskAdapter",
    "CommandAGILocalBackend",
    "CommandAGISimClient",
    "ComputaCoSteppedBackend",
    "ComputerBackend",
    "ComputerTask",
    "ControllerStepTrace",
    "DockerLinuxDesktopBackend",
    "EmbodiedComputerEnv",
    "FormFillTask",
    "HumanoidCoordinateFrameController",
    "MultiStepDesktopTask",
    "OSWorldTaskAdapter",
    "PeripheralEvent",
    "RealismConfig",
    "RobotCatalog",
    "RobotSpec",
    "ShellCommandTask",
    "TypeTextTask",
    "WORKPLACE_PRESETS",
    "compile_real_robot_meshes",
    "export_workstation_tsx",
    "fetch_upstream_mjcf",
    "get_robot",
    "is_docker_linux_desktop_available",
    "list_robots",
    "load_catalog",
    "search_robots",
    "write_stereo_wav",
]
