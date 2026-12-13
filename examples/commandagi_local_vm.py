"""Run an embodied CommandAGI robot against a local CommandAGI desktop-vm-runtime (zero API key)."""
from embodied_computer_world import EmbodiedComputerEnv


def main():
    # Start desktop-vm-runtime locally with: COMMANDAGI_LOCAL_PORT=8765 node ...
    env = EmbodiedComputerEnv(
        robot="universal-robots-ur5e",
        task="type_text",
        computer="commandagi_local",
        computer_kwargs={"url": "http://127.0.0.1:8765"},
    )
    try:
        obs, info = env.reset(seed=42)
        print("Connected to CommandAGI LocalComputer; robot head_cam:", obs["image"].shape)
        for _ in range(10):
            obs, reward, terminated, truncated, info = env.step(env.action_space.sample())
            if terminated or truncated:
                break
    finally:
        env.close()


if __name__ == "__main__":
    main()
