"""Multiscale simulation fidelity tiers, parallel headless VecEnv, and Pareto profiling.

Provides a unified policy/task/scene interface across four simulation fidelity tiers—from
high-throughput headless RL (`rl_fast`) to high-substep convergence auditing
(`reference_audit`)—plus true `multiprocessing` (`spawn`) vectorized rollouts where each
worker owns an independent offline CommandAGI `SimEngine` subprocess, and empirical
fidelity-versus-throughput Pareto curve benchmarking.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
import multiprocessing
from multiprocessing.connection import Connection
from multiprocessing.process import BaseProcess
import os
import signal
import time
import traceback
from typing import Any, Sequence
import weakref

from gymnasium import spaces
from gymnasium.vector.utils import batch_space
import numpy as np

from .env import EmbodiedComputerEnv, RealismConfig

__all__ = [
    "FidelityProfile",
    "FIDELITY_PROFILES",
    "get_fidelity_profile",
    "make_env_for_profile",
    "ParallelEmbodiedVecEnv",
    "benchmark_pareto_curve",
]


@dataclass(frozen=True)
class FidelityProfile:
    """Immutable simulation fidelity specification for `EmbodiedComputerEnv`."""

    name: str
    physics_hz: int
    control_hz: int
    render_width: int
    render_height: int
    renderer: str
    dust_particle_count: int
    audio_sample_rate: int
    use_real_g1: bool
    description: str

    @property
    def substeps_per_control_step(self) -> int:
        """Number of Rapier physics substeps executed per control step."""
        return max(1, int(round(self.physics_hz / max(1, self.control_hz))))

    def to_env_kwargs(self) -> dict[str, Any]:
        """Convert this profile into default keyword arguments for `EmbodiedComputerEnv`."""
        return {
            "physics_hz": self.physics_hz,
            "control_hz": self.control_hz,
            "render_width": self.render_width,
            "render_height": self.render_height,
            "renderer": self.renderer,
            "audio_sample_rate": self.audio_sample_rate,
            "use_real_g1": self.use_real_g1,
            "realism": RealismConfig(dust_particle_count=self.dust_particle_count),
        }

    def to_dict(self) -> dict[str, Any]:
        """Serialize profile metadata as a plain dictionary."""
        data = asdict(self)
        data["substeps_per_control_step"] = self.substeps_per_control_step
        return data


FIDELITY_PROFILES: dict[str, FidelityProfile] = {
    "rl_fast": FidelityProfile(
        name="rl_fast",
        physics_hz=120,
        control_hz=20,
        render_width=128,
        render_height=96,
        renderer="software",
        dust_particle_count=24,
        audio_sample_rate=8000,
        use_real_g1=False,
        description=(
            "High-throughput headless RL tier; preserves all contact, key actuation, "
            "mouse LOD, self-collision, and causality checks while reducing "
            "render/audio/substep overhead."
        ),
    ),
    "standard": FidelityProfile(
        name="standard",
        physics_hz=240,
        control_hz=20,
        render_width=320,
        render_height=240,
        renderer="software",
        dust_particle_count=130,
        audio_sample_rate=16000,
        use_real_g1=True,
        description="Balanced default offline evaluation & data-collection tier.",
    ),
    "high_fidelity": FidelityProfile(
        name="high_fidelity",
        physics_hz=240,
        control_hz=20,
        render_width=640,
        render_height=480,
        renderer="webgl",
        dust_particle_count=160,
        audio_sample_rate=44100,
        use_real_g1=True,
        description="High-resolution PBR WebGL rendering and studio-rate stereo acoustics.",
    ),
    "reference_audit": FidelityProfile(
        name="reference_audit",
        physics_hz=480,
        control_hz=20,
        render_width=320,
        render_height=240,
        renderer="software",
        dust_particle_count=200,
        audio_sample_rate=44100,
        use_real_g1=True,
        description=(
            "High-substep (480 Hz) reference dynamics tier for convergence & "
            "sim-to-sim transfer auditing."
        ),
    ),
}


def get_fidelity_profile(name: str | FidelityProfile) -> FidelityProfile:
    """Resolve a fidelity tier name or pass through a `FidelityProfile` instance."""
    if isinstance(name, FidelityProfile):
        return name
    if not isinstance(name, str):
        raise TypeError(f"Expected str or FidelityProfile, got {type(name).__name__}")
    key = name.strip().lower()
    if key not in FIDELITY_PROFILES:
        available = ", ".join(FIDELITY_PROFILES.keys())
        raise ValueError(f"Unknown fidelity profile {name!r}. Available profiles: {available}")
    return FIDELITY_PROFILES[key]


def make_env_for_profile(
    profile: str | FidelityProfile,
    **kwargs: Any,
) -> EmbodiedComputerEnv:
    """Instantiate an `EmbodiedComputerEnv` configured for `profile`.

    Caller keyword arguments (such as `robot`, `env_preset`, `task`, `seed`,
    `action_mode`, `computer`, `realism`, `use_real_g1`, etc.) override profile
    defaults while keeping identical task, robot, and workstation definitions
    across fidelity tiers.
    """
    prof = get_fidelity_profile(profile)
    env_kwargs = prof.to_env_kwargs()

    overrides = dict(kwargs)
    if "realism" in overrides and overrides["realism"] is None:
        overrides.pop("realism")
    env_kwargs.update(overrides)

    env = EmbodiedComputerEnv(**env_kwargs)
    setattr(env, "fidelity_profile", prof)
    return env


def _stack_observations(
    obs_list: list[dict[str, np.ndarray]],
    *,
    zero_image_shape: tuple[int, ...] | None = None,
    zero_depth_shape: tuple[int, ...] | None = None,
) -> dict[str, np.ndarray]:
    keys = obs_list[0].keys()
    out = {k: np.stack([obs[k] for obs in obs_list], axis=0) for k in keys}
    n = len(obs_list)
    if zero_image_shape is not None and "image" not in out:
        out["image"] = np.zeros((n, *zero_image_shape), dtype=np.uint8)
    if zero_depth_shape is not None and "depth" not in out:
        out["depth"] = np.zeros((n, *zero_depth_shape), dtype=np.float32)
    return out


def _strip_zero_visuals(obs: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
    return {k: v for k, v in obs.items() if k not in ("image", "depth")}


def _vec_worker_main(
    worker_id: int,
    conn: Connection,
    profile: FidelityProfile,
    env_kwargs: dict[str, Any],
    auto_reset: bool,
) -> None:
    """Isolated multiprocessing worker owning one `EmbodiedComputerEnv` + Node SimHost."""
    # Let the parent coordinate graceful shutdown on Ctrl-C so env.close() kills Node cleanly.
    try:
        signal.signal(signal.SIGINT, signal.SIG_IGN)
    except Exception:
        pass

    env: EmbodiedComputerEnv | None = None
    episode_index = 0
    base_seed = int(env_kwargs.get("seed", 42))

    try:
        env = make_env_for_profile(profile, **env_kwargs)
        sim_proc = getattr(getattr(env, "_sim", None), "_proc", None)
        sim_pid = int(sim_proc.pid) if sim_proc is not None and sim_proc.pid is not None else None
        strip_visuals = env.render_mode is None
        conn.send(
            (
                "ready",
                {
                    "worker_id": worker_id,
                    "observation_space": env.observation_space,
                    "action_space": env.action_space,
                    "n_joints": env.n_joints,
                    "joint_names": list(env.joint_names),
                    "robot": env.robot_spec.slug,
                    "sim_pid": sim_pid,
                    "strip_zero_visuals": strip_visuals,
                },
            )
        )

        while True:
            try:
                msg = conn.recv()
            except (EOFError, BrokenPipeError, OSError):
                break

            cmd, payload = msg
            if cmd == "close":
                break
            elif cmd == "reset":
                try:
                    seed, options = payload
                    if seed is not None:
                        base_seed = int(seed)
                    episode_index = 0
                    obs, info = env.reset(seed=seed, options=options)
                    if strip_visuals:
                        obs = _strip_zero_visuals(obs)
                    conn.send(("ok", (obs, info)))
                except Exception:
                    conn.send(("error", traceback.format_exc()))
            elif cmd == "step":
                try:
                    obs, reward, terminated, truncated, info = env.step(payload)
                    if auto_reset and (terminated or truncated):
                        episode_index += 1
                        info = dict(info)
                        info["final_observation"] = _strip_zero_visuals(obs) if strip_visuals else obs
                        info["final_info"] = dict(info)
                        info["auto_reset"] = True
                        next_seed = base_seed + episode_index * 10_007
                        obs, reset_info = env.reset(seed=next_seed)
                        info["reset_info"] = reset_info
                    if strip_visuals:
                        obs = _strip_zero_visuals(obs)
                    conn.send(("ok", (obs, float(reward), bool(terminated), bool(truncated), info)))
                except Exception:
                    conn.send(("error", traceback.format_exc()))
            elif cmd == "step_ik":
                try:
                    target_pos, side, max_step_rad, use_waist, skip_render = payload
                    obs, reward, terminated, truncated, info = env.step_ik(
                        target_pos=target_pos,
                        side=side,
                        max_step_rad=max_step_rad,
                        use_waist=use_waist,
                        skip_render=skip_render,
                    )
                    if auto_reset and (terminated or truncated):
                        episode_index += 1
                        info = dict(info)
                        info["final_observation"] = _strip_zero_visuals(obs) if strip_visuals else obs
                        info["final_info"] = dict(info)
                        info["auto_reset"] = True
                        next_seed = base_seed + episode_index * 10_007
                        obs, reset_info = env.reset(seed=next_seed)
                        info["reset_info"] = reset_info
                    if strip_visuals:
                        obs = _strip_zero_visuals(obs)
                    conn.send(("ok", (obs, float(reward), bool(terminated), bool(truncated), info)))
                except Exception:
                    conn.send(("error", traceback.format_exc()))
            else:
                conn.send(("error", f"Unknown worker command: {cmd!r}"))
    except Exception:
        try:
            conn.send(("error", traceback.format_exc()))
        except Exception:
            pass
    finally:
        if env is not None:
            try:
                env.close()
            except Exception:
                pass
        try:
            conn.close()
        except Exception:
            pass


def _terminate_pid_if_alive(pid: int | None) -> None:
    """Best-effort cleanup for a worker's child Node SimHost PID after forced kill."""
    if pid is None or pid <= 0:
        return
    try:
        os.kill(pid, signal.SIGTERM)
    except ProcessLookupError:
        return
    except Exception:
        return
    time.sleep(0.05)
    try:
        os.kill(pid, signal.SIGKILL)
    except Exception:
        pass


def _shutdown_workers(
    procs: list[BaseProcess],
    conns: list[Connection],
    sim_pids: list[int | None],
    join_timeout: float = 5.0,
) -> None:
    """Gracefully stop all worker processes and ensure zero orphan/zombie children."""
    for conn in conns:
        try:
            if not conn.closed:
                conn.send(("close", None))
        except Exception:
            pass

    deadline = time.perf_counter() + join_timeout
    for proc in procs:
        if proc.is_alive():
            remaining = max(0.05, deadline - time.perf_counter())
            proc.join(timeout=remaining)

    forced_indices: list[int] = []
    for idx, proc in enumerate(procs):
        if proc.is_alive():
            forced_indices.append(idx)
            try:
                proc.terminate()
            except Exception:
                pass

    for idx in forced_indices:
        proc = procs[idx]
        if proc.is_alive():
            proc.join(timeout=2.0)
        if proc.is_alive():
            try:
                proc.kill()
            except Exception:
                pass
            proc.join(timeout=1.0)
        if idx < len(sim_pids):
            _terminate_pid_if_alive(sim_pids[idx])

    for conn in conns:
        try:
            if not conn.closed:
                conn.close()
        except Exception:
            pass


class ParallelEmbodiedVecEnv:
    """True multiprocessing (`spawn`) vectorized `EmbodiedComputerEnv`.

    Manages `num_envs` independent worker processes in parallel, each owning its
    own offline CommandAGI `SimEngine` Node.js subprocess. Workers step and reset
    concurrently and clean up all child processes reliably on `close()`, context
    exit, or startup failure.
    """

    def __init__(
        self,
        num_envs: int,
        profile: str | FidelityProfile = "rl_fast",
        *,
        auto_reset: bool = True,
        base_seed: int | None = None,
        start_method: str = "spawn",
        **env_kwargs: Any,
    ) -> None:
        if int(num_envs) < 1:
            raise ValueError(f"num_envs must be >= 1, got {num_envs}")

        self.num_envs: int = int(num_envs)
        self.profile: FidelityProfile = get_fidelity_profile(profile)
        self.auto_reset: bool = bool(auto_reset)

        worker_base_kwargs = dict(env_kwargs)
        seed_kw = worker_base_kwargs.pop("seed", None)
        if base_seed is not None:
            self._base_seed = int(base_seed)
        elif seed_kw is not None:
            self._base_seed = int(seed_kw)
        else:
            self._base_seed = 42

        self._ctx = multiprocessing.get_context(start_method)
        self._procs: list[BaseProcess] = []
        self._conns: list[Connection] = []
        self._sim_pids: list[int | None] = []
        self._closed: bool = False

        try:
            for worker_id in range(self.num_envs):
                parent_conn, child_conn = self._ctx.Pipe(duplex=True)
                w_kwargs = dict(worker_base_kwargs)
                w_kwargs["seed"] = self._base_seed + worker_id
                proc = self._ctx.Process(
                    target=_vec_worker_main,
                    args=(worker_id, child_conn, self.profile, w_kwargs, self.auto_reset),
                    name=f"ecw-worker-{worker_id}",
                    daemon=False,
                )
                proc.start()
                child_conn.close()
                self._procs.append(proc)
                self._conns.append(parent_conn)
                self._sim_pids.append(None)

            worker_meta: list[dict[str, Any]] = []
            for worker_id, conn in enumerate(self._conns):
                try:
                    status, payload = conn.recv()
                except EOFError as exc:
                    exitcode = self._procs[worker_id].exitcode
                    raise RuntimeError(
                        f"ParallelEmbodiedVecEnv worker {worker_id} exited prematurely "
                        f"during initialization (exitcode={exitcode})."
                    ) from exc
                if status != "ready":
                    raise RuntimeError(
                        f"ParallelEmbodiedVecEnv worker {worker_id} failed to initialize:\n{payload}"
                    )
                self._sim_pids[worker_id] = payload.get("sim_pid")
                worker_meta.append(payload)

            meta0 = worker_meta[0]
            self.single_observation_space: spaces.Dict = meta0["observation_space"]
            self.single_action_space: spaces.Box = meta0["action_space"]
            self.observation_space: spaces.Dict = batch_space(
                self.single_observation_space, self.num_envs
            )
            self.action_space: spaces.Box = batch_space(
                self.single_action_space, self.num_envs
            )
            self.n_joints: int = int(meta0["n_joints"])
            self.joint_names: list[str] = list(meta0["joint_names"])
            self.robot: str = str(meta0["robot"])
            self._strip_zero_visuals: bool = bool(meta0.get("strip_zero_visuals", False))
            self._zero_image_shape: tuple[int, ...] | None = (
                tuple(self.single_observation_space["image"].shape)
                if self._strip_zero_visuals and "image" in self.single_observation_space.spaces
                else None
            )
            self._zero_depth_shape: tuple[int, ...] | None = (
                tuple(self.single_observation_space["depth"].shape)
                if self._strip_zero_visuals and "depth" in self.single_observation_space.spaces
                else None
            )
        except Exception:
            self._closed = True
            _shutdown_workers(self._procs, self._conns, self._sim_pids)
            self._procs.clear()
            self._conns.clear()
            self._sim_pids.clear()
            raise

        self._finalizer = weakref.finalize(
            self,
            _shutdown_workers,
            list(self._procs),
            list(self._conns),
            list(self._sim_pids),
        )

    def _ensure_open(self) -> None:
        if self._closed:
            raise RuntimeError("ParallelEmbodiedVecEnv is already closed.")

    def reset(
        self,
        seeds: Sequence[int] | int | None = None,
        options: dict[str, Any] | None = None,
    ) -> tuple[dict[str, np.ndarray], list[dict[str, Any]]]:
        """Reset all workers in parallel and return batched observations and per-worker infos."""
        self._ensure_open()

        if seeds is None:
            seed_list: list[int | None] = [self._base_seed + i for i in range(self.num_envs)]
        elif isinstance(seeds, (int, np.integer)):
            seed_list = [int(seeds) + i for i in range(self.num_envs)]
        else:
            seed_list = [int(s) for s in seeds]
            if len(seed_list) != self.num_envs:
                raise ValueError(
                    f"Expected {self.num_envs} seeds, got {len(seed_list)}"
                )

        for conn, seed in zip(self._conns, seed_list):
            conn.send(("reset", (seed, options)))

        obs_list: list[dict[str, np.ndarray]] = []
        infos: list[dict[str, Any]] = []
        for worker_id, conn in enumerate(self._conns):
            status, payload = conn.recv()
            if status != "ok":
                raise RuntimeError(f"Worker {worker_id} failed during reset:\n{payload}")
            obs, info = payload
            obs_list.append(obs)
            infos.append(info)

        return _stack_observations(
            obs_list,
            zero_image_shape=self._zero_image_shape,
            zero_depth_shape=self._zero_depth_shape,
        ), infos

    def step(
        self,
        actions: np.ndarray | Sequence[np.ndarray | Sequence[float]],
    ) -> tuple[dict[str, np.ndarray], np.ndarray, np.ndarray, np.ndarray, list[dict[str, Any]]]:
        """Step all workers in parallel and return `(obs, rewards, terminateds, truncateds, infos)`."""
        self._ensure_open()

        if len(actions) != self.num_envs:
            raise ValueError(f"Expected {self.num_envs} actions, got {len(actions)}")

        for conn, action in zip(self._conns, actions):
            conn.send(("step", np.asarray(action, dtype=np.float32)))

        obs_list: list[dict[str, np.ndarray]] = []
        rewards = np.empty((self.num_envs,), dtype=np.float32)
        terminateds = np.empty((self.num_envs,), dtype=bool)
        truncateds = np.empty((self.num_envs,), dtype=bool)
        infos: list[dict[str, Any]] = []

        for worker_id, conn in enumerate(self._conns):
            status, payload = conn.recv()
            if status != "ok":
                raise RuntimeError(f"Worker {worker_id} failed during step:\n{payload}")
            obs, reward, terminated, truncated, info = payload
            if self._strip_zero_visuals and "final_observation" in info:
                fo = dict(info["final_observation"])
                if self._zero_image_shape is not None and "image" not in fo:
                    fo["image"] = np.zeros(self._zero_image_shape, dtype=np.uint8)
                if self._zero_depth_shape is not None and "depth" not in fo:
                    fo["depth"] = np.zeros(self._zero_depth_shape, dtype=np.float32)
                info["final_observation"] = fo
            obs_list.append(obs)
            rewards[worker_id] = reward
            terminateds[worker_id] = terminated
            truncateds[worker_id] = truncated
            infos.append(info)

        return (
            _stack_observations(
                obs_list,
                zero_image_shape=self._zero_image_shape,
                zero_depth_shape=self._zero_depth_shape,
            ),
            rewards,
            terminateds,
            truncateds,
            infos,
        )

    def close(self) -> None:
        """Gracefully shut down all worker processes and their CommandAGI SimHost subprocesses."""
        if self._closed:
            return
        self._closed = True
        if getattr(self, "_finalizer", None) is not None:
            self._finalizer.detach()
        _shutdown_workers(self._procs, self._conns, self._sim_pids)
        self._procs.clear()
        self._conns.clear()
        self._sim_pids.clear()

    def __enter__(self) -> ParallelEmbodiedVecEnv:
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.close()


def _scripted_actions(steps: int, n_joints: int, seed: int) -> np.ndarray:
    """Generate a smooth, deterministic joint-delta action sequence exercising articulation."""
    rng = np.random.default_rng(seed)
    t = np.linspace(0.0, 2.0 * np.pi, steps, endpoint=False, dtype=np.float32)
    phases = rng.uniform(0.0, 2.0 * np.pi, size=(1, n_joints)).astype(np.float32)
    freqs = rng.uniform(0.6, 1.8, size=(1, n_joints)).astype(np.float32)
    amps = rng.uniform(0.15, 0.35, size=(1, n_joints)).astype(np.float32)
    actions = amps * np.sin(t[:, None] * freqs + phases)
    return np.clip(actions, -1.0, 1.0).astype(np.float32)


def _event_signature(info: dict[str, Any]) -> set[tuple[str, str]]:
    """Extract canonical peripheral & key actuation event set for a single step."""
    sig: set[tuple[str, str]] = set()
    for key in info.get("pressed_keys", ()):
        sig.add(("pressed_key", str(key)))
    for ev in info.get("peripheral_events", ()):
        ev_type = str(ev.get("type", ""))
        detail = str(ev.get("key") or ev.get("button") or "")
        sig.add((ev_type, detail))
    return sig


def _compute_event_agreement(
    tier_events: list[set[tuple[str, str]]],
    ref_events: list[set[tuple[str, str]]],
) -> float:
    """Mean per-step Jaccard agreement in [0, 1] between two event streams."""
    if not tier_events:
        return 1.0
    scores: list[float] = []
    for ev_a, ev_b in zip(tier_events, ref_events):
        union = ev_a | ev_b
        if not union:
            scores.append(1.0)
        else:
            scores.append(len(ev_a & ev_b) / len(union))
    return float(np.mean(scores))


def _compute_pareto_frontier(tier_metrics: dict[str, dict[str, Any]]) -> list[str]:
    """Identify Pareto-optimal tiers maximizing `steps_per_sec` and minimizing `tip_pos_rmse_mm`."""
    names = list(tier_metrics.keys())
    frontier: list[str] = []
    for name in names:
        m = tier_metrics[name]
        dominated = False
        for other_name in names:
            if other_name == name:
                continue
            o = tier_metrics[other_name]
            no_worse = (
                o["steps_per_sec"] >= m["steps_per_sec"]
                and o["tip_pos_rmse_mm"] <= m["tip_pos_rmse_mm"]
            )
            strictly_better = (
                o["steps_per_sec"] > m["steps_per_sec"]
                or o["tip_pos_rmse_mm"] < m["tip_pos_rmse_mm"]
            )
            if no_worse and strictly_better:
                dominated = True
                break
        if not dominated:
            frontier.append(name)
    frontier.sort(key=lambda n: tier_metrics[n]["steps_per_sec"], reverse=True)
    return frontier


def benchmark_pareto_curve(
    robot: str = "franka-emika-panda",
    env_preset: str = "modern_office",
    steps: int = 20,
    tiers: Sequence[str | FidelityProfile] = ("rl_fast", "standard", "reference_audit"),
    parallel_workers: Sequence[int] = (1, 2),
    seed: int = 42,
    headless: bool = False,
) -> dict[str, Any]:
    """Profile throughput vs. trajectory fidelity across multiscale tiers and parallel workers.

    Executes an identical deterministic scripted action sequence across `tiers` using
    matched robot morphology so joint and end-effector trajectories are directly
    comparable, measures wall-clock stepping throughput and real-time factor, computes
    `qpos_rmse_rad`, `tip_pos_rmse_mm`, and `event_agreement` against the highest-substep
    reference tier (`reference_audit` when included), and measures aggregate parallel
    `steps_per_sec` scaling with `ParallelEmbodiedVecEnv` on `"rl_fast"`.
    """
    if int(steps) < 1:
        raise ValueError(f"steps must be >= 1, got {steps}")
    steps = int(steps)

    profiles = [get_fidelity_profile(t) for t in tiers]
    if not profiles:
        raise ValueError("tiers must contain at least one fidelity profile.")

    # Ensure identical robot DOF/morphology across compared tiers when tiers mix `use_real_g1`
    # (in CommandAGI SimHost, `use_real_g1` toggles native GLB device loading for both G1 and
    # bolted GLB arms like Franka, changing `n_joints`).
    has_mixed_morphology = len({p.use_real_g1 for p in profiles}) > 1
    equalized_use_real_g1: bool | None = False if has_mixed_morphology else None

    # Execute tiers in descending physics_hz order or requested order; choose reference tier.
    ref_profile = next(
        (p for p in profiles if p.name == "reference_audit"),
        max(profiles, key=lambda p: p.physics_hz),
    )

    actions: np.ndarray | None = None
    trajectories: dict[str, dict[str, Any]] = {}
    tier_metrics: dict[str, dict[str, Any]] = {}

    for prof in profiles:
        override_kwargs: dict[str, Any] = {
            "robot": robot,
            "env_preset": env_preset,
            "seed": int(seed),
            "max_steps": max(steps + 10, 100),
            "render_mode": None if headless else "rgb_array",
        }
        if equalized_use_real_g1 is not None:
            override_kwargs["use_real_g1"] = equalized_use_real_g1

        t_init0 = time.perf_counter()
        env = make_env_for_profile(prof, **override_kwargs)
        try:
            obs0, _ = env.reset(seed=int(seed))
            init_and_reset_sec = time.perf_counter() - t_init0

            if actions is None:
                actions = _scripted_actions(steps=steps, n_joints=env.n_joints, seed=int(seed))
            elif actions.shape[1] != env.n_joints:
                raise RuntimeError(
                    f"DOF mismatch across tiers for robot {robot!r}: "
                    f"expected {actions.shape[1]}, got {env.n_joints} in tier {prof.name!r}."
                )

            qpos_hist = np.empty((steps, env.n_joints), dtype=np.float64)
            ee_hist = np.empty((steps, 3), dtype=np.float64)
            event_hist: list[set[tuple[str, str]]] = []
            last_info: dict[str, Any] = {}

            t0 = time.perf_counter()
            for step_idx in range(steps):
                obs, _rew, _term, _trunc, info = env.step(actions[step_idx])
                qpos_hist[step_idx] = np.asarray(obs["qpos"], dtype=np.float64)
                ee_vec = info.get("ee_pos", obs["ee_pos"])
                ee_hist[step_idx] = np.asarray(ee_vec, dtype=np.float64)
                event_hist.append(_event_signature(info))
                last_info = info
            elapsed_sec = max(1e-9, time.perf_counter() - t0)

            steps_per_sec = steps / elapsed_sec
            mean_step_ms = 1000.0 * elapsed_sec / steps
            sim_realtime_factor = steps_per_sec / float(prof.control_hz)

            trajectories[prof.name] = {
                "qpos": qpos_hist,
                "ee_pos": ee_hist,
                "events": event_hist,
            }
            tier_metrics[prof.name] = {
                "profile": prof.name,
                "physics_hz": prof.physics_hz,
                "control_hz": prof.control_hz,
                "substeps_per_control_step": prof.substeps_per_control_step,
                "render_width": prof.render_width,
                "render_height": prof.render_height,
                "renderer": prof.renderer,
                "dust_particle_count": prof.dust_particle_count,
                "audio_sample_rate": prof.audio_sample_rate,
                "use_real_g1": (
                    equalized_use_real_g1
                    if equalized_use_real_g1 is not None
                    else prof.use_real_g1
                ),
                "n_joints": int(env.n_joints),
                "steps": steps,
                "init_and_reset_sec": float(init_and_reset_sec),
                "elapsed_sec": float(elapsed_sec),
                "steps_per_sec": float(steps_per_sec),
                "mean_step_ms": float(mean_step_ms),
                "sim_realtime_factor": float(sim_realtime_factor),
                "self_collision_count": int(last_info.get("self_collision_count", 0)),
                "total_events": int(last_info.get("total_events", 0)),
                "total_acoustic_events": int(last_info.get("total_acoustic_events", 0)),
            }
        finally:
            env.close()

    # Compute fidelity convergence metrics relative to reference_audit (or max physics_hz tier)
    ref_traj = trajectories[ref_profile.name]
    ref_qpos = ref_traj["qpos"]
    ref_ee = ref_traj["ee_pos"]
    ref_events = ref_traj["events"]

    for name, metrics in tier_metrics.items():
        if name == ref_profile.name:
            metrics["qpos_rmse_rad"] = 0.0
            metrics["tip_pos_rmse_mm"] = 0.0
            metrics["event_agreement"] = 1.0
        else:
            traj = trajectories[name]
            qpos_diff = traj["qpos"] - ref_qpos
            ee_diff = traj["ee_pos"] - ref_ee
            metrics["qpos_rmse_rad"] = float(np.sqrt(np.mean(qpos_diff ** 2)))
            metrics["tip_pos_rmse_mm"] = float(
                np.sqrt(np.mean(np.sum(ee_diff ** 2, axis=-1))) * 1000.0
            )
            metrics["event_agreement"] = _compute_event_agreement(traj["events"], ref_events)

    pareto_frontier = _compute_pareto_frontier(tier_metrics)

    # Benchmark ParallelEmbodiedVecEnv scaling on "rl_fast"
    parallel_profile = get_fidelity_profile("rl_fast")
    parallel_scaling: list[dict[str, Any]] = []
    assert actions is not None

    for raw_w in parallel_workers:
        n_workers = int(raw_w)
        if n_workers < 1:
            raise ValueError(f"parallel_workers entries must be >= 1, got {n_workers}")

        vec_kwargs: dict[str, Any] = {
            "robot": robot,
            "env_preset": env_preset,
            "base_seed": int(seed),
            "max_steps": max(steps + 10, 100),
            "render_mode": None if headless else "rgb_array",
        }
        if equalized_use_real_g1 is not None:
            vec_kwargs["use_real_g1"] = equalized_use_real_g1

        t_init0 = time.perf_counter()
        with ParallelEmbodiedVecEnv(
            num_envs=n_workers,
            profile=parallel_profile,
            **vec_kwargs,
        ) as vec:
            vec.reset()
            init_and_reset_sec = time.perf_counter() - t_init0

            t0 = time.perf_counter()
            for step_idx in range(steps):
                batch_act = np.broadcast_to(
                    actions[step_idx][None, :], (n_workers, actions.shape[1])
                )
                vec.step(batch_act)
            elapsed_sec = max(1e-9, time.perf_counter() - t0)

        total_env_steps = steps * n_workers
        agg_sps = total_env_steps / elapsed_sec
        parallel_scaling.append(
            {
                "num_envs": n_workers,
                "profile": parallel_profile.name,
                "vec_steps": steps,
                "total_env_steps": total_env_steps,
                "init_and_reset_sec": float(init_and_reset_sec),
                "elapsed_sec": float(elapsed_sec),
                "steps_per_sec": float(agg_sps),
                "mean_vec_step_ms": float(1000.0 * elapsed_sec / steps),
                "effective_step_ms": float(1000.0 * elapsed_sec / total_env_steps),
                "sim_realtime_factor": float(agg_sps / float(parallel_profile.control_hz)),
            }
        )

    if parallel_scaling:
        baseline = next(
            (row["steps_per_sec"] for row in parallel_scaling if row["num_envs"] == 1),
            parallel_scaling[0]["steps_per_sec"],
        )
        for row in parallel_scaling:
            row["speedup_vs_baseline"] = float(row["steps_per_sec"] / max(1e-9, baseline))

    return {
        "config": {
            "robot": robot,
            "env_preset": env_preset,
            "steps": steps,
            "tiers": [p.name for p in profiles],
            "reference_tier": ref_profile.name,
            "parallel_profile": parallel_profile.name,
            "headless": headless,
            "parallel_workers": [int(w) for w in parallel_workers],
            "seed": int(seed),
            "equalized_use_real_g1": equalized_use_real_g1,
        },
        "tiers": tier_metrics,
        "pareto_frontier": pareto_frontier,
        "parallel_scaling": parallel_scaling,
    }
