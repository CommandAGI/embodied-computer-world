"""CommandAGI Embodied Computer World — Realistic 3D Embodied Computer Use RL Environment.

Powered 100% offline by the open-source CommandAGI Simulator (`SimEngine` + Rapier WASM + `scene-render.js`)
with all 591 CommandAGI Assets Library robots, granular dust physics, variable friction, cabled dynamic
mouse, elastic monitor wobble, RealSense D435i depth, and 3D stereo binaural head microphones.
"""

from .acoustics import BinauralAcousticSynthesizer, write_stereo_wav
from .benchmarks import (
    BENCHMARK_SPLITS,
    BenchmarkMetrics,
    ComputerWorkflowEvaluator,
    DomainRandomizer,
    ElectronicsAssemblyEvaluator,
    EverydayManipulationEvaluator,
    PianoPerformanceEvaluator,
    ScientificExperimentEvaluator,
    UnifiedEmbodiedBenchmarkSuite,
    WrittenExamEvaluator,
)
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
from .demo_policy import ControllerStepTrace, HumanoidCoordinateFrameController, WorkplaceController
from .env import WORKPLACE_PRESETS, EmbodiedComputerEnv, RealismConfig
from .extension_policies import (
    pipette_and_focus,
    run_robot_drum_rollout,
    run_robot_nvme_hotswap_rollout,
    run_robot_painting_rollout,
    run_wet_lab_pipette_and_focus,
)
from .multiscale import (
    FIDELITY_PROFILES,
    FidelityProfile,
    ParallelEmbodiedVecEnv,
    benchmark_pareto_curve,
    get_fidelity_profile,
    make_env_for_profile,
)
from .occupational_workflows import (
    SoftwareEngineeringCollabEvaluator,
    WarehouseInventoryLedger,
    WarehouseLogisticsEvaluator,
    run_software_engineering_collab_workflow,
    run_warehouse_logistics_workflow,
)
from .real_os_backend import DockerLinuxDesktopBackend, is_docker_linux_desktop_available
from .robot_meshes import compile_real_robot_meshes
from .safety_benchmarks import (
    HRI_SAFETY_THRESHOLDS,
    CounterfactualSafetyComparison,
    HRISafetyBenchmarkSuite,
    HRISafetyThresholds,
)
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
    "BENCHMARK_SPLITS",
    "BenchmarkMetrics",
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
    "ComputerWorkflowEvaluator",
    "ControllerStepTrace",
    "CounterfactualSafetyComparison",
    "DockerLinuxDesktopBackend",
    "DomainRandomizer",
    "ElectronicsAssemblyEvaluator",
    "EmbodiedComputerEnv",
    "EverydayManipulationEvaluator",
    "FIDELITY_PROFILES",
    "FidelityProfile",
    "FormFillTask",
    "HRI_SAFETY_THRESHOLDS",
    "HRISafetyBenchmarkSuite",
    "HRISafetyThresholds",
    "HumanoidCoordinateFrameController",
    "WorkplaceController",
    "MultiStepDesktopTask",
    "OSWorldTaskAdapter",
    "ParallelEmbodiedVecEnv",
    "PeripheralEvent",
    "PianoPerformanceEvaluator",
    "RealismConfig",
    "RobotCatalog",
    "RobotSpec",
    "ScientificExperimentEvaluator",
    "ShellCommandTask",
    "SoftwareEngineeringCollabEvaluator",
    "TypeTextTask",
    "UnifiedEmbodiedBenchmarkSuite",
    "WORKPLACE_PRESETS",
    "WarehouseInventoryLedger",
    "WarehouseLogisticsEvaluator",
    "WrittenExamEvaluator",
    "benchmark_pareto_curve",
    "compile_real_robot_meshes",
    "export_workstation_tsx",
    "fetch_upstream_mjcf",
    "get_fidelity_profile",
    "get_robot",
    "run_software_engineering_collab_workflow",
    "run_warehouse_logistics_workflow",
    "is_docker_linux_desktop_available",
    "list_robots",
    "load_catalog",
    "make_env_for_profile",
    "pipette_and_focus",
    "run_robot_drum_rollout",
    "run_robot_nvme_hotswap_rollout",
    "run_robot_painting_rollout",
    "run_wet_lab_pipette_and_focus",
    "search_robots",
    "write_stereo_wav",
]
