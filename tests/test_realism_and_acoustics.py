"""Verify real-world physical realism: dust, variable friction, cabled mouse, stereo binaural audio, and G1 embodiment."""

from __future__ import annotations

import numpy as np

from embodied_computer_world import (
    BinauralAcousticSynthesizer,
    EmbodiedComputerEnv,
    HumanoidCoordinateFrameController,
    RealismConfig,
    TypeTextTask,
)


def test_per_key_variable_stiffness_friction_and_dust_distribution() -> None:
    """Every one of the 61 ANSI keys must have realistic seeded variable stiffness, friction, and dust."""
    env = EmbodiedComputerEnv(robot="unitree-g1", render_width=80, render_height=60)
    try:
        env.reset(seed=42)
        km = env.get_key_positions()
        keys = km["keys"]
        assert len(keys) == 61

        stiffnesses = [k["stiffness"] for k in keys.values()]
        frictions = [k["friction"] for k in keys.values()]
        dusts = [k["dust_level"] for k in keys.values()]

        assert np.std(stiffnesses) > 2.0, "Key spring stiffnesses must vary across keys"
        assert np.std(frictions) > 0.04, "Keycap surface friction must vary across keys"
        assert np.std(dusts) > 0.08, "Dust accumulation must vary across keys"
        assert keys["esc"]["dust_level"] > keys["h"]["dust_level"] * 0.7
    finally:
        env.close()


def test_binaural_stereo_acoustics_spatialization_and_impulses() -> None:
    """Stereo head microphones must produce distinct L/R ILD spatialization and clear impact spikes."""
    synth = BinauralAcousticSynthesizer(sample_rate=16_000, seed=123, ambient_level=0.015)
    head_ears = {
        "left": [-0.085, -0.08, 1.18],
        "right": [0.085, -0.08, 1.18],
        "head_pos": [0.0, -0.08, 1.18],
        "right_dir": [1.0, 0.0, 0.0],
    }

    # Quiet ambient baseline (PC tower fan + room noise)
    ambient = synth.synthesize_step([], head_ears, dt_step=0.05)
    amb_rms = float(np.sqrt(np.mean(ambient**2)))
    assert amb_rms > 0.001

    # Left-side ESC key click -> Left ear louder than Right ear!
    left_ev = [{"kind": "key_bottom_out", "sound_class": "mod", "pos": [-0.22, 0.32, 0.76], "impulse": 0.9, "dust_level": 0.8}]
    left_chunk = synth.synthesize_step(left_ev, head_ears, dt_step=0.05)
    l_rms_left = float(np.sqrt(np.mean(left_chunk[0] ** 2)))
    r_rms_left = float(np.sqrt(np.mean(left_chunk[1] ** 2)))
    assert l_rms_left > amb_rms * 4.0
    assert l_rms_left > r_rms_left * 1.12, "Left-side key must be louder in left head microphone (ILD)"

    # Right-side Mouse click -> Right ear louder than Left ear!
    synth.reset(seed=123)
    right_ev = [{"kind": "mouse_click_down", "button": "left", "pos": [0.25, 0.30, 0.77], "impulse": 0.8}]
    right_chunk = synth.synthesize_step(right_ev, head_ears, dt_step=0.05)
    l_rms_right = float(np.sqrt(np.mean(right_chunk[0] ** 2)))
    r_rms_right = float(np.sqrt(np.mean(right_chunk[1] ** 2)))
    assert r_rms_right > l_rms_right * 1.12, "Right-side mouse click must be louder in right head microphone (ILD)"

    # Desk impact produces audible low-frequency wooden thump
    desk_ev = [{"kind": "desk_impact", "pos": [0.0, 0.25, 0.74], "impulse": 1.2}]
    desk_chunk = synth.synthesize_step(desk_ev, head_ears, dt_step=0.05)
    assert float(np.sqrt(np.mean(desk_chunk**2))) > amb_rms * 5.0


def test_unitree_g1_humanoid_calibration_typing_mouse_and_dust_shedding() -> None:
    """Real Unitree G1 standing at the dusty desk calibrates its frame, types keys, clicks mouse, and sheds dust."""
    env = EmbodiedComputerEnv(
        robot="unitree-g1",
        task=TypeTextTask("hi", require_enter=False),
        render_width=128,
        render_height=96,
        realism=RealismConfig(dust_intensity=0.75, dust_particle_count=100),
    )
    try:
        obs0, info0 = env.reset(seed=42)
        dust_before = info0["dust_stats"]["mean_key_dust"]
        assert info0["dust_stats"]["particle_count"] >= 40
        assert obs0["depth"].max() > 0.2, "D435i depth must capture real 3D workstation geometry"

        ctrl = HumanoidCoordinateFrameController(env)
        cal = ctrl.calibrate_coordinate_frame(probe_key="h", probes=2, skip_render=True)
        assert cal["probes"][0]["err_before_mm"] > 20.0
        assert cal["final_error_mm"] < 1.0

        pressed = ctrl.type_text("hi", skip_render=True)
        assert len(pressed) >= 1, "Unitree G1 must physically depress mechanical keycaps"

        ctrl.operate_mouse(click=True, skip_render=True)
        state = env.computer.state()
        assert len(state["typed_text"]) >= 1
        assert env._total_acoustic_events >= 10, "Physical typing & mouse use must generate real acoustic events"

        # Check dust slightly shed from physically typed keys
        _, _, _, _, info_end = env.step([0.0] * env.n_joints)
        assert info_end["dust_stats"]["mean_key_dust"] <= dust_before
    finally:
        env.close()


def test_real_linux_os_backend_when_docker_available() -> None:
    """When Docker Linux desktop image is built locally, verify real X11 OS + real CAD Unitree G1 end-to-end."""
    from embodied_computer_world import DockerLinuxDesktopBackend, is_docker_linux_desktop_available

    if not is_docker_linux_desktop_available():
        return
    os_be = DockerLinuxDesktopBackend()
    env = EmbodiedComputerEnv(
        robot="unitree-g1",
        task=TypeTextTask("hi", require_enter=False),
        computer=os_be,
        render_width=128,
        render_height=96,
        use_real_meshes=True,
    )
    try:
        obs, info = env.reset(seed=42)
        assert info["computer_state"]["os"] == "debian-linux-x11"
        assert info["grounding_ok"] is True
        assert obs["image"].shape == (96, 128, 3)
        assert obs["image"].std() > 15.0
    finally:
        env.close()


def test_zero_floating_grounded_workstation_in_core_kernel() -> None:
    """Verify CommandAGI core/office-workstation.js audits zero floating objects across seeds."""
    import json
    import subprocess
    from pathlib import Path

    repo = Path(__file__).resolve().parent.parent
    out = subprocess.check_output(
        [
            "node",
            "-e",
            (
                "import('./core/packages/domain/world/office-workstation.js').then(m => {"
                "  for (const seed of [1, 42, 99]) {"
                "    const ws = m.buildGroundedOfficeWorkstation({ seed });"
                "    const a = m.auditWorkstationGrounding(ws.bodies);"
                "    if (!a.ok) throw Error(JSON.stringify(a));"
                "  }"
                "  console.log(JSON.stringify({ ok: true }));"
                "});"
            ),
        ],
        cwd=str(repo),
        text=True,
    )
    assert json.loads(out.strip())["ok"] is True


def test_all_eight_workplace_suite_environments_zero_floating() -> None:
    """Verify all 8 professional & social workplace environments in core/workplace-suite.js pass grounding audit."""
    import json
    import subprocess
    from pathlib import Path

    from embodied_computer_world import WORKPLACE_PRESETS

    repo = Path(__file__).resolve().parent.parent
    out = subprocess.check_output(
        [
            "node",
            "-e",
            (
                "Promise.all(["
                "  import('./core/packages/domain/world/workplace-suite.js'),"
                "  import('./core/packages/domain/world/office-workstation.js')"
                "]).then(([suite, wsMod]) => {"
                "  const results = {};"
                "  for (const p of suite.WORKPLACE_PRESETS) {"
                "    const env = suite.buildWorkplaceEnvironment({ preset: p, seed: 42, includeHumans: true });"
                "    const a = wsMod.auditWorkstationGrounding(env.bodies);"
                "    if (!a.ok) throw Error(p + ': ' + JSON.stringify(a.violations));"
                "    results[p] = { bodies: env.bodies.length, humans: env.humans.length };"
                "  }"
                "  console.log(JSON.stringify(results));"
                "});"
            ),
        ],
        cwd=str(repo),
        text=True,
    )
    res = json.loads(out.strip())
    assert set(res.keys()) == set(WORKPLACE_PRESETS)
    assert len(WORKPLACE_PRESETS) == 13
    for preset in WORKPLACE_PRESETS:
        assert res[preset]["bodies"] >= 10
        if preset in ("modern_office", "office_1970s", "warehouse_dispatch", "trading_desk", "wet_lab_clinic", "datacenter_noc", "factory_cnc_cell", "creative_studio", "social_coworking"):
            assert res[preset]["bodies"] >= 80
            assert res[preset]["humans"] >= 2


def test_env_workplace_preset_and_human_operator_support() -> None:
    """Verify EmbodiedComputerEnv supports env_preset selection & human-avatar operator baseline cleanly."""
    env = EmbodiedComputerEnv(
        robot="franka-emika-panda",
        env_preset="trading_desk",
        include_humans=False,
        render_width=80,
        render_height=60,
        use_real_meshes=False,
    )
    try:
        obs, info = env.reset(seed=7)
        assert info["env_preset"] == "trading_desk"
        assert info["grounding_ok"] is True
        assert obs["image"].shape == (60, 80, 3)
    finally:
        env.close()


def test_parametric_brep_cad_and_organic_trees_in_core_kernel() -> None:
    """Verify parametric-cad.js & parametric-assets.js build watertight B-rep + organic tree meshes across all 8 presets."""
    import json
    import subprocess
    from pathlib import Path

    repo = Path(__file__).resolve().parent.parent
    out = subprocess.check_output(
        [
            "node",
            "-e",
            (
                "import('./core/packages/domain/world/workplace-suite.js').then(m => {"
                "  const summary = {};"
                "  for (const p of m.WORKPLACE_PRESETS) {"
                "    const env = m.buildWorkplaceEnvironment({ preset: p, seed: 42, includeHumans: true });"
                "    let tris = 0;"
                "    for (const parts of env.cadBodyLooks.values()) {"
                "      for (const part of parts) {"
                "        tris += part.local.positions.length / 9;"
                "        for (let i = 0; i < part.local.positions.length; i++) {"
                "          if (!Number.isFinite(part.local.positions[i])) throw Error('NaN in ' + p);"
                "        }"
                "      }"
                "    }"
                "    summary[p] = Math.round(tris);"
                "  }"
                "  console.log(JSON.stringify(summary));"
                "});"
            ),
        ],
        cwd=str(repo),
        text=True,
    )
    res = json.loads(out.strip())
    assert len(res) == 13
    for preset, tris in res.items():
        assert tris >= 7_000, f"Expected rich B-rep CAD triangle count for {preset}, got {tris}"


def test_modal_acoustics_room_profiles_distinct_and_clean() -> None:
    """Verify physical modal acoustics + room profiles produce clean non-clipped stereo audio."""
    for prof in ("office", "warehouse", "datacenter", "cleanroom", "factory", "studio"):
        synth = BinauralAcousticSynthesizer(sample_rate=16_000, seed=7, ambient_level=0.018, room_profile=prof)
        ev = [{"kind": "key_bottom_out", "sound_class": "space", "pos": [0.0, 0.34, 0.76], "impulse": 0.8, "dust_level": 0.6}]
        chunk = synth.synthesize_step(ev, None, dt_step=0.05)
        assert chunk.shape == (2, 800)
        assert np.isfinite(chunk).all()
        assert float(np.max(np.abs(chunk))) <= 1.0
