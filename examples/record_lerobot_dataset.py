"""Collect physical keyboard-typing demonstrations as a LeRobot dataset via the CommandAGI SDK."""
from commandagi.lerobot import RecordingWrapper
from embodied_computer_world import EmbodiedComputerEnv, PhysicalDemoController


def main():
    base_env = EmbodiedComputerEnv(
        robot="wonik-allegro-hand-right",
        task="type_text",
        task_kwargs={"target": "hi", "require_enter": True},
        action_mode="joint_position",
        image_width=160,
        image_height=120,
    )
    env = RecordingWrapper(
        base_env,
        root="./datasets/embodied_typing_demo",
        fps=20.0,
        task='Physically type "hi" and press Enter on the 3D keyboard',
    )
    try:
        env.reset(seed=42)
        ctrl = PhysicalDemoController(env)
        info = ctrl.type_string("hi", press_enter=True)
        print("Typed text:", repr(info["computer_state"]["typed_text"]), "Success:", info["metrics"]["success"])
        out = env.save()
        print("Saved LeRobot dataset →", out)
    finally:
        env.close()


if __name__ == "__main__":
    main()
