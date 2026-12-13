"""Record real Unitree G1 embodied computer-use demonstrations directly to LeRobot dataset format."""

from pathlib import Path
from commandagi.lerobot import RecordingWrapper

from embodied_computer_world import (
    EmbodiedComputerEnv,
    HumanoidCoordinateFrameController,
    TypeTextTask,
)


def main() -> None:
    out_dir = Path("episodes/g1_computer_use")
    env = EmbodiedComputerEnv(
        robot="unitree-g1",
        task=TypeTextTask("hi", require_enter=False),
        render_width=240,
        render_height=180,
        max_steps=200,
    )
    wrapped = RecordingWrapper(
        env,
        root=str(out_dir),
        task="Calibrate hand-eye frame and physically type on dusty mechanical keyboard",
        fps=20,
    )
    try:
        wrapped.reset(seed=42)
        ctrl = HumanoidCoordinateFrameController(env)
        ctrl.calibrate_coordinate_frame(probe_key="h", probes=1)
        ctrl.type_text("hi")
        wrapped.save()
        print(f"Saved LeRobot dataset to {out_dir.resolve()}")
    finally:
        wrapped.close()


if __name__ == "__main__":
    main()
