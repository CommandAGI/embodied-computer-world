"""Quickstart: run any of the 591 CommandAGI Assets Library robots at the 3D computer workstation."""
import gymnasium as gym
import embodied_computer_world as ecw


def main():
    print(f"Loaded {len(ecw.load_catalog())} robots from the CommandAGI Assets Library:")
    print("  Categories:", ecw.load_catalog().categories())

    env = gym.make(
        "EmbodiedComputer-v0",
        robot="unitree-g1",
        task="type_text",
        task_kwargs={"target": "hello", "require_enter": True},
        randomize=True,
    )
    obs, info = env.reset(seed=42)
    print("Robot:", info["robot_id"], "DoF:", info["robot_dof"])
    print("Head camera observation:", obs["image"].shape, obs["image"].dtype)

    for step in range(25):
        obs, reward, terminated, truncated, info = env.step(env.action_space.sample())
        if terminated or truncated:
            break
    env.close()


if __name__ == "__main__":
    main()
