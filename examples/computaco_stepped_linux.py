"""Run an embodied CommandAGI robot against a real stepped unkernel Linux OS (ComputaCo computerworld)."""
from embodied_computer_world import EmbodiedComputerEnv


def main():
    env = EmbodiedComputerEnv(
        robot="franka-emika-panda",
        task="shell_command",
        computer="computaco",
        computer_kwargs={"os_name": "linux", "seed": 42},
        randomize=True,
    )
    try:
        obs, info = env.reset(seed=42)
        print("Booted stepped unkernel Linux on 3D monitor; robot head_cam:", obs["image"].shape)
        for _ in range(20):
            obs, reward, terminated, truncated, info = env.step(env.action_space.sample())
            if terminated or truncated:
                break
    finally:
        env.close()


if __name__ == "__main__":
    main()
