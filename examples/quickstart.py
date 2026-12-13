"""Quickstart: Unitree G1 humanoid standing at a dusty workstation in CommandAGI SimEngine (ZERO MuJoCo!)."""

from embodied_computer_world import (
    EmbodiedComputerEnv,
    HumanoidCoordinateFrameController,
    RealismConfig,
    TypeTextTask,
)


def main() -> None:
    env = EmbodiedComputerEnv(
        robot="unitree-g1",  # Swap for ANY of the 591 CommandAGI Assets Library robots!
        task=TypeTextTask("hi", require_enter=False),
        realism=RealismConfig(
            dust_intensity=0.70,
            dust_particle_count=130,
            friction_variance=1.0,
            action_delay_steps=1,
            sensor_noise=True,
            optics_noise=True,
        ),
    )
    try:
        obs, info = env.reset(seed=42)
        print(f"Engine: {info['engine']} | Robot: {info['robot_name']} | Dust particles: {info['dust_stats']['particle_count']}")
        print(f"Obs shapes -> image={obs['image'].shape}, depth={obs['depth'].shape}, stereo_audio={obs['audio'].shape}, imu={obs['imu'].shape}")

        ctrl = HumanoidCoordinateFrameController(env)
        cal = ctrl.calibrate_coordinate_frame(probe_key="h", probes=2)
        print("Hand-eye coordinate frame calibration:", cal)
        typed = ctrl.type_text("hi")
        ctrl.operate_mouse(click=True)
        print("Keys physically depressed:", typed)
        print("Live OS text buffer:", repr(env.computer.state()["typed_text"]))
        print("Total physical acoustic events:", env._total_acoustic_events)
    finally:
        env.close()


if __name__ == "__main__":
    main()
