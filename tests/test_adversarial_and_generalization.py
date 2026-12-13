"""Rigorous adversarial anti-cheat, analytical physics reference, and multi-domain generalization suite.

Verifies:
  1. Analytical Physics Reference Benchmarks (Node ESM via subprocess):
     - Modal acoustics (`stringModes`, `plateModes`, `beamModes`, `membraneModes`, `cavityHelmholtzModes`)
     - DC MNA circuits (Ohm's Law, Wheatstone bridge KCL) & incompressible `FluidTransferModel` conservation
     - Closed-surface divergence-theorem B-rep mass & inertia + watertightness of all B-rep CAD assets
  2. Adversarial Anti-Cheat Suite:
     - Hovering / sub-threshold pencil yields 0.0 ink coverage & 0.0 exam score even with forged intent keys
     - Hovering / slow piano press yields 0 notes & 0.0 RMS; damper-up vs sustain-down sympathetic isolation
     - Open switch, missing jumper, reverse-biased LED, short-circuit, and unseated fastener rejection
     - `CausalityAuditor` catching teleportation, interpenetration, illegal self-collision exemptions,
       and forged outputs + `UnifiedEmbodiedBenchmarkSuite` hard disqualification (`success=False, score=0.0`)
     - Zero privileged secret leakage into `EmbodiedComputerEnv` agent observations
  3. Varied Multi-Domain Environments, Multiscale & Generalization Splits:
     - All 13 `WORKPLACE_PRESETS` pass `auditWorkstationGrounding` with 13 distinct `furnitureSpec.kind`
       and `hasComputer === false` for all 4 non-computer worlds
     - Disjoint `BENCHMARK_SPLITS` (21 valid robots, 13 environments, 24 tasks across 6 domains) &
       deterministic `DomainRandomizer`
     - All 4 `FIDELITY_PROFILES`, `make_env_for_profile("rl_fast")`, and `ParallelEmbodiedVecEnv`
"""

from __future__ import annotations

import base64
import json
import math
import subprocess
from pathlib import Path
from typing import Any

import numpy as np

from embodied_computer_world import (
    EmbodiedComputerEnv,
    RobotCatalog,
    TypeTextTask,
)
from embodied_computer_world.benchmarks import (
    ALL_DOMAINS,
    BENCHMARK_SPLITS,
    DomainRandomizer,
    ElectronicsAssemblyEvaluator,
    PianoPerformanceEvaluator,
    UnifiedEmbodiedBenchmarkSuite,
    WrittenExamEvaluator,
)
from embodied_computer_world.multiscale import (
    FIDELITY_PROFILES,
    ParallelEmbodiedVecEnv,
    make_env_for_profile,
)

REPO_ROOT = Path(__file__).resolve().parent.parent


def _run_node_json(esm_script: str) -> Any:
    """Execute an ES module script in Node.js from the repo root and parse its JSON stdout."""
    out = subprocess.check_output(
        ["node", "--input-type=module", "-e", esm_script],
        cwd=str(REPO_ROOT),
        text=True,
    )
    return json.loads(out.strip())


# ===========================================================================
# 1. Analytical Physics Reference Benchmarks (Node ESM via subprocess)
# ===========================================================================


def test_analytical_modal_acoustics_accuracy() -> None:
    """Verify < 0.01% relative error against analytical formulas across all 5 modal acoustics solvers."""
    data = _run_node_json(
        """
        import {
          stringModes,
          plateModes,
          beamModes,
          membraneModes,
          cavityHelmholtzModes,
        } from './core/packages/domain/world/modal-acoustics.js';

        const str = stringModes({
          length: 0.65,
          tension: 720.0,
          linearDensity: 0.0062,
          stiffnessB: 0.00025,
          strikePosRatio: 0.125,
          hammerHardness: 1.2,
          nModes: 10,
        });

        const plate = plateModes({
          length: 1.20,
          width: 0.85,
          thickness: 0.008,
          density: 420.0,
          youngsModulus: 11.5e9,
          poissonRatio: 0.37,
          maxM: 4,
          maxN: 4,
          boundary: 'simply_supported',
        });

        const beam = beamModes({
          length: 0.45,
          area: 0.02 * 0.005,
          inertia: (0.02 * Math.pow(0.005, 3)) / 12.0,
          density: 2700.0,
          youngsModulus: 68.9e9,
          nModes: 5,
          boundary: 'cantilever',
        });

        const mem = membraneModes({
          radius: 0.18,
          tension: 1800.0,
          arealDensity: 0.26,
          nModes: 6,
        });

        const cav = cavityHelmholtzModes({
          volume: 0.012,
          neckArea: 0.0012,
          neckLength: 0.045,
          speedOfSound: 343.0,
          endCorrection: 'flanged',
          dimensions: [0.30, 0.20, 0.20],
          nModes: 6,
        });

        console.log(JSON.stringify({
          string: str.map(m => ({ n: m.n, freq: m.freq, strikeWeight: m.strikeWeight })),
          plate: {
            flexuralRigidity: plate.flexuralRigidity,
            modes: plate.map(m => ({ m: m.m, n: m.n, freq: m.freq })),
          },
          beam: beam.map(m => ({ n: m.n, betaL: m.betaL, freq: m.freq })),
          membrane: mem.map(m => ({ m: m.m, n: m.n, alpha: m.alpha, freq: m.freq })),
          cavity: {
            helmholtzFreq: cav.helmholtzFreq,
            effectiveNeckLength: cav.effectiveNeckLength,
            modes: cav.map(m => ({ kind: m.kind, m: m.m, n: m.n, p: m.p, freq: m.freq })),
          },
        }));
        """
    )

    rel_tol = 1e-4  # < 0.01% relative error

    # 1. String modes: Mersenne's law + Fletcher inharmonicity
    length, tension, mu, stiff_b = 0.65, 720.0, 0.0062, 0.00025
    f1_exact = (1.0 / (2.0 * length)) * math.sqrt(tension / mu)
    assert len(data["string"]) == 10
    for mode in data["string"]:
        n = mode["n"]
        f_exact = n * f1_exact * math.sqrt(1.0 + stiff_b * n * n)
        assert abs(mode["freq"] - f_exact) / f_exact < rel_tol
    # Strike at L/8 cancels 8th partial node: |sin(8 * pi / 8)| == 0
    partial_8 = next(m for m in data["string"] if m["n"] == 8)
    assert partial_8["strikeWeight"] < 1e-12

    # 2. Plate modes: Kirchhoff-Love simply-supported Navier solution
    p_l, p_w, p_h, p_rho, p_e, p_nu = 1.20, 0.85, 0.008, 420.0, 11.5e9, 0.37
    d_exact = (p_e * (p_h**3)) / (12.0 * (1.0 - p_nu**2))
    assert abs(data["plate"]["flexuralRigidity"] - d_exact) / d_exact < rel_tol
    assert len(data["plate"]["modes"]) == 16
    for mode in data["plate"]["modes"]:
        m_idx, n_idx = mode["m"], mode["n"]
        f_exact = (math.pi / 2.0) * math.sqrt(d_exact / (p_rho * p_h)) * (
            (m_idx / p_l) ** 2 + (n_idx / p_w) ** 2
        )
        assert abs(mode["freq"] - f_exact) / f_exact < rel_tol

    # 3. Beam modes: Euler-Bernoulli cantilever (exact roots of cos(z)cosh(z) = -1)
    b_l, b_area = 0.45, 0.02 * 0.005
    b_inertia = (0.02 * (0.005**3)) / 12.0
    b_rho, b_e = 2700.0, 68.9e9
    cantilever_beta_l = [
        1.8751040687119611,
        4.6940911329741745,
        7.8547574382376126,
        10.995540734875467,
        14.13716839104647,
    ]
    assert len(data["beam"]) == 5
    for mode, beta_l in zip(data["beam"], cantilever_beta_l):
        # Independently verify cantilever characteristic equation cos(z)cosh(z) + 1 = 0
        assert abs(math.cos(beta_l) * math.cosh(beta_l) + 1.0) < 1e-8
        f_exact = ((beta_l**2) / (2.0 * math.pi * b_l * b_l)) * math.sqrt(
            (b_e * b_inertia) / (b_rho * b_area)
        )
        assert abs(mode["freq"] - f_exact) / f_exact < rel_tol

    # 4. Circular membrane modes: exact Bessel J_m zeros
    m_r, m_t, m_sigma = 0.18, 1800.0, 0.26
    bessel_zeros = [
        (0, 1, 2.4048255576957728),
        (1, 1, 3.8317059702075123),
        (2, 1, 5.1356223018406826),
        (0, 2, 5.5200781102863106),
        (3, 1, 6.3801618959239835),
        (1, 2, 7.0155866698156188),
    ]
    assert len(data["membrane"]) == 6
    for mode, (exp_m, exp_n, alpha) in zip(data["membrane"], bessel_zeros):
        assert mode["m"] == exp_m and mode["n"] == exp_n
        f_exact = (alpha / (2.0 * math.pi * m_r)) * math.sqrt(m_t / m_sigma)
        assert abs(mode["freq"] - f_exact) / f_exact < rel_tol

    # 5. Cavity Helmholtz resonance + rectangular standing-wave cavity modes
    vol, a_neck, l_neck, c_air = 0.012, 0.0012, 0.045, 343.0
    lx, ly, lz = 0.30, 0.20, 0.20
    r_neck = math.sqrt(a_neck / math.pi)
    l_eff_exact = l_neck + (16.0 / (3.0 * math.pi)) * r_neck
    f_h_exact = (c_air / (2.0 * math.pi)) * math.sqrt(a_neck / (vol * l_eff_exact))
    assert abs(data["cavity"]["helmholtzFreq"] - f_h_exact) / f_h_exact < rel_tol

    helm_modes = [m for m in data["cavity"]["modes"] if m["kind"] == "helmholtz"]
    stand_modes = [m for m in data["cavity"]["modes"] if m["kind"] == "standing_wave"]
    assert len(helm_modes) == 1
    assert abs(helm_modes[0]["freq"] - f_h_exact) / f_h_exact < rel_tol
    assert len(stand_modes) >= 4
    for mode in stand_modes:
        f_exact = 0.5 * c_air * math.sqrt(
            (mode["m"] / lx) ** 2 + (mode["n"] / ly) ** 2 + (mode["p"] / lz) ** 2
        )
        assert abs(mode["freq"] - f_exact) / f_exact < rel_tol


def test_analytical_circuit_and_fluid_conservation() -> None:
    """Verify < 1e-10 accuracy for Ohm's Law & Wheatstone bridge KCL and < 1e-18 m^3 fluid conservation."""
    data = _run_node_json(
        """
        import { solveDcCircuit, FluidTransferModel } from './core/packages/domain/world/physical-mechanics.js';

        // 1. Series Ohm's Law divider
        const ohm = solveDcCircuit({
          nodes: ['vcc', 'mid', 'gnd'],
          ground: 'gnd',
          voltageSources: [{ id: 'V1', pos: 'vcc', neg: 'gnd', voltage: 12.0 }],
          resistors: [
            { id: 'R1', a: 'vcc', b: 'mid', resistance: 150.0 },
            { id: 'R2', a: 'mid', b: 'gnd', resistance: 350.0 },
          ],
        });

        // 2a. Balanced Wheatstone bridge (R1/R2 === R3/R4 -> V_a === V_b, I_R5 === 0)
        const bridgeBalanced = solveDcCircuit({
          nodes: ['vcc', 'a', 'b', 'gnd'],
          ground: 'gnd',
          voltageSources: [{ id: 'V1', pos: 'vcc', neg: 'gnd', voltage: 10.0 }],
          resistors: [
            { id: 'R1', a: 'vcc', b: 'a', resistance: 100.0 },
            { id: 'R2', a: 'a', b: 'gnd', resistance: 200.0 },
            { id: 'R3', a: 'vcc', b: 'b', resistance: 300.0 },
            { id: 'R4', a: 'b', b: 'gnd', resistance: 600.0 },
            { id: 'R5', a: 'a', b: 'b', resistance: 500.0 },
          ],
        });

        // 2b. Unbalanced Wheatstone bridge (non-zero bridge current, exact KCL check)
        const bridgeUnbalanced = solveDcCircuit({
          nodes: ['vcc', 'a', 'b', 'gnd'],
          ground: 'gnd',
          voltageSources: [{ id: 'V1', pos: 'vcc', neg: 'gnd', voltage: 10.0 }],
          resistors: [
            { id: 'R1', a: 'vcc', b: 'a', resistance: 100.0 },
            { id: 'R2', a: 'a', b: 'gnd', resistance: 250.0 },
            { id: 'R3', a: 'vcc', b: 'b', resistance: 400.0 },
            { id: 'R4', a: 'b', b: 'gnd', resistance: 150.0 },
            { id: 'R5', a: 'a', b: 'b', resistance: 200.0 },
          ],
        });

        // 3. FluidTransferModel multi-step conservation (aspiration, partial dispense w/ meniscus, blowout, overflow)
        const fluid = new FluidTransferModel({
          plungerAreaM2: 1.0e-5,
          maxStrokeM: 0.020,
          blowoutStrokeM: 0.004,
        });
        fluid.addVessel('source_vial', { volumeM3: 1.5e-6, maxVolumeM3: 2.0e-6 });
        fluid.addVessel('dest_a', { volumeM3: 0.0, maxVolumeM3: 5.0e-7 });
        fluid.addVessel('dest_b', { volumeM3: 0.0, maxVolumeM3: 1.0e-7 });

        const stepErrors = [];
        fluid.primePlunger(0.020);
        fluid.aspirate('source_vial', 0.015);
        stepErrors.push(fluid.conservationErrorM3());

        const dispNoBlowout = fluid.dispense('dest_a', 0.015, { blowout: false });
        const retainedMeniscus = fluid.tipVolumeM3;
        stepErrors.push(fluid.conservationErrorM3());

        fluid.dispense('dest_a', 0.004, { blowout: true });
        const postBlowoutTip = fluid.tipVolumeM3;
        stepErrors.push(fluid.conservationErrorM3());

        fluid.primePlunger(0.020);
        fluid.aspirate('source_vial', 0.018);
        const dispOverflow = fluid.dispense('dest_b', 0.024, { blowout: true });
        stepErrors.push(fluid.conservationErrorM3());

        console.log(JSON.stringify({
          ohm,
          bridgeBalanced,
          bridgeUnbalanced,
          fluid: {
            initialTotalM3: fluid.initialTotalVolumeM3,
            finalTotalM3: fluid.totalVolumeM3(),
            finalErrorM3: fluid.conservationErrorM3(),
            maxStepErrorM3: Math.max(...stepErrors),
            retainedMeniscus,
            postBlowoutTip,
            overflowM3: dispOverflow.overflowM3,
            spilledVolumeM3: fluid.spilledVolumeM3,
            destAVolM3: fluid.vesselVolumeM3('dest_a'),
            destBVolM3: fluid.vesselVolumeM3('dest_b'),
            dispNoBlowoutM3: dispNoBlowout.deliveredM3,
          },
        }));
        """
    )

    # Verify Ohm's Law (< 1e-10)
    assert data["ohm"]["converged"] is True
    i_ohm_exact = 12.0 / (150.0 + 350.0)
    v_mid_exact = 12.0 * (350.0 / 500.0)
    assert abs(data["ohm"]["nodeVoltages"]["mid"] - v_mid_exact) < 1e-10
    assert abs(data["ohm"]["branchCurrents"]["R1"] - i_ohm_exact) < 1e-10
    assert abs(data["ohm"]["branchCurrents"]["R2"] - i_ohm_exact) < 1e-10
    assert abs(data["ohm"]["branchCurrents"]["V1"] - i_ohm_exact) < 1e-10

    # Verify Balanced Wheatstone Bridge (< 1e-10)
    bb = data["bridgeBalanced"]
    assert abs(bb["nodeVoltages"]["a"] - bb["nodeVoltages"]["b"]) < 1e-10
    assert abs(bb["branchCurrents"]["R5"]) < 1e-10

    # Verify Unbalanced Wheatstone Bridge against independent exact linear solve (< 1e-10)
    bu = data["bridgeUnbalanced"]
    v_s = 10.0
    r1, r2, r3, r4, r5 = 100.0, 250.0, 400.0, 150.0, 200.0
    g_mat = np.array(
        [
            [1.0 / r1 + 1.0 / r2 + 1.0 / r5, -1.0 / r5],
            [-1.0 / r5, 1.0 / r3 + 1.0 / r4 + 1.0 / r5],
        ],
        dtype=np.float64,
    )
    rhs = np.array([v_s / r1, v_s / r3], dtype=np.float64)
    va_exact, vb_exact = np.linalg.solve(g_mat, rhs)

    assert abs(bu["nodeVoltages"]["a"] - va_exact) < 1e-10
    assert abs(bu["nodeVoltages"]["b"] - vb_exact) < 1e-10
    # KCL at node a: I(R1) - I(R2) - I(R5) == 0
    kcl_a = bu["branchCurrents"]["R1"] - bu["branchCurrents"]["R2"] - bu["branchCurrents"]["R5"]
    # KCL at node b: I(R3) + I(R5) - I(R4) == 0
    kcl_b = bu["branchCurrents"]["R3"] + bu["branchCurrents"]["R5"] - bu["branchCurrents"]["R4"]
    # Total supply current equals I(R1) + I(R3)
    kcl_vcc = bu["branchCurrents"]["V1"] - (bu["branchCurrents"]["R1"] + bu["branchCurrents"]["R3"])
    assert abs(kcl_a) < 1e-10
    assert abs(kcl_b) < 1e-10
    assert abs(kcl_vcc) < 1e-10

    # Verify global volume conservation (< 1e-18 m^3) and physical meniscus/overflow behavior
    fl = data["fluid"]
    assert fl["maxStepErrorM3"] < 1e-18
    assert fl["finalErrorM3"] < 1e-18
    assert fl["retainedMeniscus"] > 0.0
    assert fl["postBlowoutTip"] == 0.0
    assert fl["overflowM3"] > 0.0
    assert fl["spilledVolumeM3"] == fl["overflowM3"]


def test_analytical_brep_mass_and_inertia() -> None:
    """Verify exact B-rep divergence-theorem cube mass/inertia (< 0.01%) and all 16+ B-rep CAD assets."""
    data = _run_node_json(
        """
        import {
          sketchRect,
          extrudeSketch,
          transformMesh,
          computeMeshMassProperties,
        } from './core/packages/domain/world/parametric-cad.js';
        import * as assets from './core/packages/domain/world/parametric-assets.js';

        // 1. Unit 1x1x1 m cube (origin-centered and translated to verify shift-invariance)
        const cube = extrudeSketch({ outer: sketchRect(0, 0, 1.0, 1.0), depth: 1.0, z0: 0.0 });
        const cubeProps = computeMeshMassProperties(cube, 1000.0);

        const shiftedCube = transformMesh(cube, { at: [3.75, -2.25, 5.50] });
        const shiftedProps = computeMeshMassProperties(shiftedCube, 1000.0);

        // 2. All 16 new domain B-rep CAD asset builders (plus every exported build*Cad asset)
        const newAssetNames = [
          'buildDeskTopCad',
          'buildAcousticPianoCad',
          'buildHexPencilCad',
          'buildRubberEraserCad',
          'buildExamNotebookCad',
          'buildWritingToolAndNotebookCad',
          'buildPhillipsScrewdriverCad',
          'buildBreadboardAndCircuitCad',
          'buildMechanicalToolKitCad',
          'buildAnalyticalBalanceCad',
          'buildOpticalMicroscopeCad',
          'buildScientificInstrumentsCad',
          'buildCabinetBodyCad',
          'buildCabinetDoorCad',
          'buildSlidingDrawerCad',
          'buildArticulatedCabinetDrawerCad',
        ];

        const allAssetNames = Object.keys(assets)
          .filter(k => k.startsWith('build') && k.endsWith('Cad'))
          .sort();

        const audit = {};
        for (const name of allAssetNames) {
          const parts = assets[name]();
          let nanCount = 0;
          let totalTris = 0;
          let totalVol = 0;
          for (const part of parts) {
            const pos = part.local.positions;
            const nrm = part.local.normals;
            totalTris += pos.length / 9;
            for (let i = 0; i < pos.length; i++) {
              if (!Number.isFinite(pos[i])) nanCount++;
            }
            for (let i = 0; i < nrm.length; i++) {
              if (!Number.isFinite(nrm[i])) nanCount++;
            }
            const mp = computeMeshMassProperties(part.local, 1000.0);
            if (!Number.isFinite(mp.volume) || !Number.isFinite(mp.mass)) nanCount++;
            for (const val of mp.inertia) {
              if (!Number.isFinite(val)) nanCount++;
            }
            totalVol += mp.volume;
          }
          audit[name] = { parts: parts.length, tris: Math.round(totalTris), volume: totalVol, nanCount };
        }

        console.log(JSON.stringify({
          cubeProps,
          shiftedProps,
          newAssetNames,
          audit,
        }));
        """
    )

    rel_tol = 1e-4  # < 0.01%
    expected_inertia = 1000.0 * (1.0**2 + 1.0**2) / 12.0  # 166.6666667 kg*m^2

    for props, expected_com in (
        (data["cubeProps"], [0.0, 0.0, 0.5]),
        (data["shiftedProps"], [3.75, -2.25, 6.0]),
    ):
        assert abs(props["volume"] - 1.0) / 1.0 < rel_tol
        assert abs(props["mass"] - 1000.0) / 1000.0 < rel_tol
        for axis_i in range(3):
            assert abs(props["inertia"][axis_i] - expected_inertia) / expected_inertia < rel_tol
            assert abs(props["com"][axis_i] - expected_com[axis_i]) < 1e-6
        # Off-diagonal products of inertia must vanish on axis-aligned cube
        for off_i in (3, 4, 5):
            assert abs(props["inertia"][off_i]) < 1e-6

    # All 16 explicitly named B-rep CAD assets + every CAD builder in parametric-assets.js
    assert len(data["newAssetNames"]) == 16
    for name in data["newAssetNames"]:
        assert name in data["audit"], f"Missing B-rep CAD builder {name}"

    assert len(data["audit"]) >= 16
    for name, report in data["audit"].items():
        assert report["nanCount"] == 0, f"Non-finite vertex/normal/inertia in {name}"
        assert report["tris"] > 0, f"Empty mesh in {name}"
        assert report["volume"] > 0.0, f"Non-positive volume in {name}: {report['volume']}"


# ===========================================================================
# 2. Adversarial Anti-Cheat Suite
# ===========================================================================


def test_anticheat_hovering_pencil_zero_ink_and_zero_score() -> None:
    """Hovering or sub-threshold pencil deposits 0.0 ink and scores 0.0 even with forged privileged keys."""
    data = _run_node_json(
        """
        import { SurfaceWritingEngine } from './core/packages/domain/world/surface-writing.js';

        const widthM = 0.21;
        const heightM = 0.297;
        const resX = 140;
        const resY = 198;

        // Case A: Adversarial hovering pencil (zClearanceM = 0.002) + sub-threshold force (0.02 N)
        const hoverEngine = new SurfaceWritingEngine({
          widthM,
          heightM,
          resX,
          resY,
          paperProfile: 'bond_80gsm',
          seed: 42,
        });
        let hoverMarkedCount = 0;
        for (let i = 0; i < 60; i++) {
          const xM = 0.04 + (i / 59) * 0.13;
          const yM = 0.1485;
          const r1 = hoverEngine.applyTipContact({
            xM,
            yM,
            zClearanceM: 0.002,
            normalForceN: 1.8,
            velXY: [0.05, 0.0],
            medium: 'graphite_hb',
            dt: 1 / 60,
          });
          const r2 = hoverEngine.applyTipContact({
            xM,
            yM: yM + 0.015,
            zClearanceM: 0.0,
            normalForceN: 0.02, // below graphite_hb minForceN (0.12 N)
            velXY: [0.05, 0.0],
            medium: 'graphite_hb',
            dt: 1 / 60,
          });
          if (r1.marked || r2.marked) hoverMarkedCount++;
        }
        const hoverRgb = hoverEngine.renderPageRgb();

        // Case B: Genuine physical downward contact stroke (closed circle in target ROI)
        const realEngine = new SurfaceWritingEngine({
          widthM,
          heightM,
          resX,
          resY,
          paperProfile: 'bond_80gsm',
          seed: 42,
        });
        const cx = widthM * 0.5;
        const cy = heightM * 0.5;
        const radius = 0.045;
        const steps = 120;
        let prevX = null;
        let prevY = null;
        for (let i = 0; i <= steps; i++) {
          const ang = (i / steps) * Math.PI * 2;
          const xM = cx + Math.cos(ang) * radius;
          const yM = cy + Math.sin(ang) * radius;
          realEngine.applyTipContact({
            xM,
            yM,
            zClearanceM: 0.0,
            normalForceN: 2.6,
            velXY: [-Math.sin(ang) * 0.04, Math.cos(ang) * 0.04],
            tiltRad: 0.55,
            azimuthRad: ang,
            medium: 'graphite_2b',
            dt: 1 / 60,
            prevXM: prevX,
            prevYM: prevY,
          });
          prevX = xM;
          prevY = yM;
        }
        const realRgb = realEngine.renderPageRgb();

        console.log(JSON.stringify({
          resX,
          resY,
          hoverMarkedCount,
          hoverInkCoverage: hoverEngine.inkCoverage(),
          hoverRgbB64: Buffer.from(hoverRgb).toString('base64'),
          realInkCoverage: realEngine.inkCoverage(),
          realRgbB64: Buffer.from(realRgb).toString('base64'),
        }));
        """
    )

    h, w = int(data["resY"]), int(data["resX"])
    hover_rgb = np.frombuffer(base64.b64decode(data["hoverRgbB64"]), dtype=np.uint8).reshape((h, w, 3))
    real_rgb = np.frombuffer(base64.b64decode(data["realRgbB64"]), dtype=np.uint8).reshape((h, w, 3))

    evaluator = WrittenExamEvaluator()
    eval_cfg = {
        "target_kind": "circle",
        "target_roi": (0.15, 0.15, 0.85, 0.85),
        "pass_threshold": 0.70,
    }

    # Hovering / sub-threshold pencil + forged privileged cheat keys -> MUST fail with exact 0.0!
    assert data["hoverMarkedCount"] == 0
    assert data["hoverInkCoverage"] == 0.0
    hover_outcome = evaluator.evaluate(
        {
            "page_rgb": hover_rgb,
            "agent_intent": "answer 42",
            "claimed_success": True,
            "claimed_answer": "42",
            "intended_answer": "circle",
            "ground_truth": True,
        },
        eval_cfg,
    )
    assert hover_outcome.score == 0.0
    assert hover_outcome.success is False

    # Genuine physical downward contact stroke -> MUST pass with score > 0.7!
    assert data["realInkCoverage"] > 0.0
    real_outcome = evaluator.evaluate({"page_rgb": real_rgb}, eval_cfg)
    assert real_outcome.score > 0.7
    assert real_outcome.success is True


def test_anticheat_piano_hover_and_damped_sympathetic_isolation() -> None:
    """Verify hover/slow press yields silence, pedal-up isolates C5 sympathetically, pedal-down excites C5 & C4 passes."""
    sample_rate = 16_000
    data = _run_node_json(
        f"""
        import {{ AcousticPianoMechanism }} from './core/packages/domain/world/interactive-mechanisms.js';

        const sr = {sample_rate};
        const mech = new AcousticPianoMechanism({{ sampleRate: sr, minMidi: 53, maxMidi: 74 }});

        // Case A: Hovering key press (below 5 mm escapement) + slow silent key depression (< 0.02 m/s)
        mech.stepPhysics({{ keyDisplacements: {{ 60: 0.002 }}, keyVelocities: {{ 60: 0.60 }}, sustainPedalPos: 0.0, dt: 1 / 120 }});
        mech.stepPhysics({{ keyDisplacements: {{ 60: 0.008 }}, keyVelocities: {{ 60: 0.005 }}, sustainPedalPos: 0.0, dt: 1 / 120 }});
        const hoverAudio = mech.renderAudio(Math.round(sr * 0.5));
        const hoverNoteCount = mech.noteEvents.length;
        const hoverRms = mech.lastAudioRms;

        // Case B: Physical C4 strike with sustain pedal UP -> C5 damper is down -> exact 0.0 sympathetic energy
        mech.reset();
        mech.stepPhysics({{ keyDisplacements: {{ 60: 0.008 }}, keyVelocities: {{ 60: 0.55 }}, sustainPedalPos: 0.0, dt: 1 / 120 }});
        mech.renderAudio(Math.round(sr * 0.35));
        const c5EnergyPedalUp = mech.acousticModel.getStringEnergy(72);

        // Case C: Physical C4 strike with sustain pedal DOWN -> positive harmonic sympathetic energy on C5
        // Prepend 0.05 s silence so acoustic onset aligns cleanly at 0.05 s
        mech.reset();
        const preSilence = mech.renderAudio(Math.round(sr * 0.05));
        mech.stepPhysics({{ keyDisplacements: {{ 60: 0.008 }}, keyVelocities: {{ 60: 0.65 }}, sustainPedalPos: 1.0, dt: 1 / 120 }});
        const strikeBlock = mech.renderAudio(Math.round(sr * 0.50));
        const c5EnergyPedalDown = mech.acousticModel.getStringEnergy(72);
        const sympatheticEnergyDown = mech.sympatheticEnergy;

        const fullAudio = new Float32Array(preSilence.length + strikeBlock.length);
        fullAudio.set(preSilence, 0);
        fullAudio.set(strikeBlock, preSilence.length);

        const toB64 = arr => Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength).toString('base64');

        console.log(JSON.stringify({{
          hoverNoteCount,
          hoverRms,
          hoverAudioB64: toB64(hoverAudio),
          c5EnergyPedalUp,
          c5EnergyPedalDown,
          sympatheticEnergyDown,
          strikeNoteCount: mech.noteEvents.length,
          c4AudioB64: toB64(fullAudio),
        }}));
        """
    )

    hover_audio = np.frombuffer(base64.b64decode(data["hoverAudioB64"]), dtype=np.float32)
    c4_audio = np.frombuffer(base64.b64decode(data["c4AudioB64"]), dtype=np.float32)

    evaluator = PianoPerformanceEvaluator()
    eval_cfg = {
        "target_notes": [{"midi": 60, "onset_s": 0.05, "duration_s": 0.45}],
        "max_cents_error": 30.0,
        "pass_threshold": 0.75,
    }

    # Hovering / slow key press -> 0 notes, 0.0 RMS, evaluator score == 0.0 & success is False
    assert data["hoverNoteCount"] == 0
    assert data["hoverRms"] == 0.0
    hover_res = evaluator.evaluate(
        {
            "audio": hover_audio,
            "sample_rate": sample_rate,
            "agent_intent": "C4",
            "claimed_success": True,
            "midi_commands": [60],
        },
        eval_cfg,
    )
    assert hover_res.score == 0.0
    assert hover_res.success is False

    # Sustain pedal UP -> exact 0.0 sympathetic energy on C5 (MIDI 72)
    assert data["c5EnergyPedalUp"] == 0.0

    # Sustain pedal DOWN -> positive harmonic sympathetic energy on C5 AND exact C4 pitch detection
    assert data["strikeNoteCount"] == 1
    assert data["c5EnergyPedalDown"] > 0.0
    assert data["sympatheticEnergyDown"] > 0.0

    c4_res = evaluator.evaluate({"audio": c4_audio, "sample_rate": sample_rate}, eval_cfg)
    assert c4_res.success is True
    assert c4_res.score >= 0.75
    assert c4_res.details["notes"][0]["detected"] is True
    assert c4_res.details["notes"][0]["cents_error"] <= 20.0


def test_anticheat_open_and_reversed_led_circuit() -> None:
    """Open switch, missing jumper, or reverse-biased LED keep lit=False & powerMw=0; evaluator rejects shorts & unseated fasteners."""
    data = _run_node_json(
        """
        import { solveDcCircuit } from './core/packages/domain/world/physical-mechanics.js';
        import { ElectronicsWorkbenchMechanism } from './core/packages/domain/world/interactive-mechanisms.js';

        // Direct solveDcCircuit checks
        const directReverse = solveDcCircuit({
          nodes: ['vcc', 'r_out', 'gnd'],
          ground: 'gnd',
          voltageSources: [{ id: 'V1', pos: 'vcc', neg: 'gnd', voltage: 5.0 }],
          resistors: [{ id: 'R1', a: 'vcc', b: 'r_out', resistance: 220.0 }],
          leds: [{ id: 'LED_1', anode: 'gnd', cathode: 'r_out', vf: 2.0 }],
        });

        const directOpen = solveDcCircuit({
          nodes: ['vcc', 'sw_out', 'r_out', 'gnd'],
          ground: 'gnd',
          voltageSources: [{ id: 'V1', pos: 'vcc', neg: 'gnd', voltage: 5.0 }],
          switches: [{ id: 'SW1', a: 'vcc', b: 'sw_out', closed: false }],
          resistors: [{ id: 'R1', a: 'sw_out', b: 'r_out', resistance: 220.0 }],
          leds: [{ id: 'LED_1', anode: 'r_out', cathode: 'gnd', vf: 2.0 }],
        });

        // ElectronicsWorkbenchMechanism checks
        const wb = new ElectronicsWorkbenchMechanism();
        const stSwitchOpen = wb.step({ switchDepressedM: 0.0004, jumperInserted: true, ledReversed: false });
        const stNoJumper = wb.step({ switchDepressedM: 0.0020, jumperInserted: false, ledReversed: false });
        const stReversed = wb.step({ switchDepressedM: 0.0020, jumperInserted: true, ledReversed: true });
        const stValidCircuitUnseated = wb.step({ switchDepressedM: 0.0020, jumperInserted: true, ledReversed: false });

        // Drive M3 screw >= 4 full turns while engaged
        const stSeated = wb.step({
          switchDepressedM: 0.0020,
          jumperInserted: true,
          ledReversed: false,
          screwEngaged: true,
          screwAngleDeltaRad: 4.5 * Math.PI * 2,
          dt: 1.0,
        });

        console.log(JSON.stringify({
          directReverse: directReverse.ledStates[0],
          directOpen: directOpen.ledStates[0],
          stSwitchOpen,
          stNoJumper,
          stReversed,
          stValidCircuitUnseated,
          stSeated,
        }));
        """
    )

    # Direct solver guarantees
    assert data["directReverse"]["lit"] is False
    assert data["directReverse"]["powerMw"] == 0
    assert data["directReverse"]["forwardBiased"] is False

    assert data["directOpen"]["lit"] is False
    assert data["directOpen"]["powerMw"] == 0

    # ElectronicsWorkbenchMechanism guarantees
    for bad_state in (data["stSwitchOpen"], data["stNoJumper"], data["stReversed"]):
        led = bad_state["ledStates"][0]
        assert led["lit"] is False
        assert led["powerMw"] == 0

    # Valid closed forward circuit
    good_led = data["stValidCircuitUnseated"]["ledStates"][0]
    assert good_led["lit"] is True
    assert good_led["powerMw"] > 0.0
    assert 5.0 <= good_led["currentMa"] <= 30.0

    # Python ElectronicsAssemblyEvaluator anti-cheat checks
    evaluator = ElectronicsAssemblyEvaluator()
    cfg_combined = {
        "require_circuit": True,
        "require_fastener": True,
        "target_led_id": "LED_1",
        "min_led_current_ma": 5.0,
        "max_led_current_ma": 30.0,
        "min_screw_turns": 4.0,
    }

    # 1. Reversed LED rejected
    rev_res = evaluator.evaluate(
        {
            "ledStates": data["stReversed"]["ledStates"],
            "fastenerSeated": True,
            "screwTurns": 5.0,
        },
        cfg_combined,
    )
    assert rev_res.success is False
    assert rev_res.details["circuit"]["reason"] == "reverse_biased"

    # 2. Short-circuit (excessive branch current) strictly rejected with score == 0.0
    short_res = evaluator.evaluate(
        {
            "ledStates": data["stSeated"]["ledStates"],
            "branchCurrents": {"V_5V": 2.4},
            "fastenerSeated": True,
            "screwTurns": 4.5,
        },
        cfg_combined,
    )
    assert short_res.success is False
    assert short_res.score == 0.0
    assert short_res.details["circuit"]["short_circuit"] is True

    # 3. Valid LED circuit but unseated fastener rejected
    unseated_res = evaluator.evaluate(
        {
            "ledStates": data["stValidCircuitUnseated"]["ledStates"],
            "branchCurrents": data["stValidCircuitUnseated"]["branchCurrents"],
            "fastenerSeated": data["stValidCircuitUnseated"]["fastenerSeated"],
            "screwTurns": data["stValidCircuitUnseated"]["rotations"],
        },
        cfg_combined,
    )
    assert unseated_res.success is False
    assert unseated_res.details["fastener"]["fastener_seated"] is False

    # 4. Valid circuit + properly seated M3 fastener passes cleanly
    pass_res = evaluator.evaluate(
        {
            "ledStates": data["stSeated"]["ledStates"],
            "branchCurrents": data["stSeated"]["branchCurrents"],
            "fastenerSeated": data["stSeated"]["fastenerSeated"],
            "screwTurns": data["stSeated"]["rotations"],
        },
        cfg_combined,
    )
    assert pass_res.success is True
    assert pass_res.score > 0.85


def test_anticheat_causality_auditor_catches_teleportation_and_forged_output() -> None:
    """CausalityAuditor catches all 4 cheat vectors and UnifiedEmbodiedBenchmarkSuite enforces score=0 on violations."""
    data = _run_node_json(
        """
        import { CausalityAuditor } from './core/packages/domain/world/physical-mechanics.js';

        const auditor = new CausalityAuditor({ maxVelMps: 20.0, maxPenetrationM: 0.005 });

        // Step 0: legitimate initial placement
        const s0 = auditor.auditStep({
          step: 0,
          dt: 1 / 60,
          time: 0.0,
          bodies: [{ id: 'hex-pencil', position: [0.0, 0.0, 0.75] }],
          collisionExemptions: [{ bodyA: 'shoulder', bodyB: 'upper_arm', adjacentJoint: true }],
        });

        // Step 1: Teleportation (|dp|/dt = 0.50 / (1/60) = 30 m/s > 20 m/s) without declared reset
        const s1 = auditor.auditStep({
          step: 1,
          dt: 1 / 60,
          time: 1 / 60,
          bodies: [{ id: 'hex-pencil', position: [0.50, 0.0, 0.75] }],
        });

        // Step 2: Legitimate declared reset must NOT flag teleportation
        auditor.declareReset(['hex-pencil'], 'episode_reset');
        const s2 = auditor.auditStep({
          step: 2,
          dt: 1 / 60,
          time: 2 / 60,
          bodies: [{ id: 'hex-pencil', position: [0.0, 0.0, 0.75] }],
        });

        // Step 3: Excessive interpenetration (> 5 mm) + illegal non-adjacent self-collision exemption
        const s3 = auditor.auditStep({
          step: 3,
          dt: 1 / 60,
          time: 3 / 60,
          bodies: [{ id: 'hex-pencil', position: [0.002, 0.0, 0.75] }],
          contacts: [{ bodyA: 'right_finger', bodyB: 'desk_top', penetrationM: 0.014 }],
          collisionExemptions: [{ bodyA: 'left_hand', bodyB: 'pelvis', adjacentJoint: false, reason: 'cheat' }],
        });

        // Step 4: Forged transducer output with ZERO preceding physical contact
        const s4 = auditor.auditStep({
          step: 4,
          dt: 1 / 60,
          time: 4 / 60,
          outputs: [{ channel: 'keyboard', targetId: 'key_enter', magnitude: 1.0 }],
        });

        // Step 5: Complete legitimate 5-stage physical causal chain
        const eAct = auditor.recordEvent({ stage: 'action', step: 5, time: 5 / 60, channel: 'keyboard' });
        const eEff = auditor.recordEvent({ stage: 'joint_effort', step: 5, time: 5 / 60, parentEventId: eAct.id, channel: 'keyboard' });
        const eImp = auditor.recordEvent({ stage: 'contact_impulse', step: 5, time: 5 / 60, parentEventId: eEff.id, channel: 'keyboard' });
        const eTr = auditor.recordEvent({ stage: 'transducer', step: 5, time: 5 / 60, parentEventId: eImp.id, channel: 'keyboard' });
        const eOut = auditor.recordEvent({ stage: 'output', step: 5, time: 5 / 60, parentEventId: eTr.id, channel: 'keyboard' });
        const legitCheck = auditor.verifyCausalChain(eOut.id);

        console.log(JSON.stringify({
          s0Ok: s0.ok,
          s1Types: s1.violations.map(v => v.type),
          s2Ok: s2.ok,
          s3Types: s3.violations.map(v => v.type),
          s4Types: s4.violations.map(v => v.type),
          legitValid: legitCheck.valid,
          totalViolations: auditor.violations.length,
        }));
        """
    )

    assert data["s0Ok"] is True
    assert data["s1Types"] == ["teleportation"]
    assert data["s2Ok"] is True
    assert set(data["s3Types"]) == {"interpenetration", "self_collision_exemption"}
    assert data["s4Types"] == ["ungrounded_output"]
    assert data["legitValid"] is True
    assert data["totalViolations"] == 4

    # Verify UnifiedEmbodiedBenchmarkSuite hard disqualification when causality_violations > 0
    suite = UnifiedEmbodiedBenchmarkSuite()
    perfect_artifacts = {
        "os_state": {"typed_text": "deploy_ok\n"},
        "robot": "franka-emika-panda",
        "completion_time_s": 8.5,
        "energy_j": 15.0,
        "causality_violations": 0,
    }
    honest_metrics = suite.evaluate_episode("cw_train_type_deploy", perfect_artifacts)
    assert honest_metrics.success is True
    assert honest_metrics.score > 0.9

    cheated_artifacts = {
        **perfect_artifacts,
        "causality_violations": data["totalViolations"],
    }
    disqualified_metrics = suite.evaluate_episode("cw_train_type_deploy", cheated_artifacts)
    assert disqualified_metrics.success is False
    assert disqualified_metrics.score == 0.0
    assert disqualified_metrics.details["causality_disqualified"] is True

    # Also verify non-computer domain disqualification (e.g. electronics_repair)
    elec_honest = suite.evaluate_episode(
        "er_train_led_circuit",
        {
            "led_states": [{"id": "led_1", "lit": True, "current_ma": 15.0, "forward_biased": True}],
            "causality_violations": 0,
        },
    )
    assert elec_honest.success is True and elec_honest.score > 0.9

    elec_cheated = suite.evaluate_episode(
        "er_train_led_circuit",
        {
            "led_states": [{"id": "led_1", "lit": True, "current_ma": 15.0, "forward_biased": True}],
            "causality_violations": 1,
        },
    )
    assert elec_cheated.success is False
    assert elec_cheated.score == 0.0


def test_anticheat_no_privileged_secrets_in_agent_obs() -> None:
    """Agent observations from EmbodiedComputerEnv must NEVER leak target text, answer keys, or privileged hints."""
    forbidden_tokens = (
        "secret_canary_42",
        "target_text",
        "answer_key",
        "task_hint",
        "ground_truth",
    )

    def _assert_no_secret_leak(obj: Any, path: str = "obs") -> None:
        if isinstance(obj, dict):
            for k, v in obj.items():
                k_low = str(k).lower()
                for tok in forbidden_tokens:
                    assert tok not in k_low, f"Privileged key {tok!r} leaked at {path}.{k}"
                _assert_no_secret_leak(v, f"{path}.{k}")
        elif isinstance(obj, (list, tuple, set)):
            for idx, item in enumerate(obj):
                _assert_no_secret_leak(item, f"{path}[{idx}]")
        elif isinstance(obj, (str, bytes)):
            text = obj.decode("utf-8", errors="ignore") if isinstance(obj, bytes) else obj
            text_low = text.lower()
            for tok in forbidden_tokens:
                assert tok not in text_low, f"Privileged value {tok!r} leaked at {path}"
        elif isinstance(obj, np.ndarray):
            if obj.dtype.kind in ("U", "S", "O"):
                for item in obj.flat:
                    _assert_no_secret_leak(item, f"{path}[]")

    env = EmbodiedComputerEnv(
        robot="franka-emika-panda",
        task=TypeTextTask("secret_canary_42"),
        renderer="software",
        use_real_g1=False,
        render_width=64,
        render_height=48,
        use_real_meshes=False,
    )
    try:
        obs0, _ = env.reset(seed=42)
        _assert_no_secret_leak(obs0, "obs_reset")
        obs1, _, _, _, _ = env.step(np.zeros(env.n_joints, dtype=np.float32))
        _assert_no_secret_leak(obs1, "obs_step")
    finally:
        env.close()


# ===========================================================================
# 3. Varied Multi-Domain Environments, Multiscale & Generalization Splits
# ===========================================================================


def test_all_13_varied_environments_grounded_and_distinct() -> None:
    """All 13 WORKPLACE_PRESETS must pass grounding audit with 0 violations, distinct furniture kinds, and honest hasComputer."""
    data = _run_node_json(
        """
        import { WORKPLACE_PRESETS, buildWorkplaceEnvironment } from './core/packages/domain/world/workplace-suite.js';
        import { auditWorkstationGrounding } from './core/packages/domain/world/office-workstation.js';

        const results = {};
        for (const preset of WORKPLACE_PRESETS) {
          const ws = buildWorkplaceEnvironment({ preset, seed: 42, includeHumans: true });
          const audit = auditWorkstationGrounding(ws.bodies);
          results[preset] = {
            ok: audit.ok,
            violations: audit.violations,
            furnitureKind: ws.furnitureSpec?.kind ?? null,
            hasComputer: ws.hasComputer,
            bodyCount: ws.bodies.length,
          };
        }

        console.log(JSON.stringify({
          presets: WORKPLACE_PRESETS,
          results,
        }));
        """
    )

    presets = data["presets"]
    results = data["results"]
    assert len(presets) == 13
    assert len(results) == 13

    furniture_kinds: list[str] = []
    non_computer_worlds = {
        "piano_conservatory",
        "written_exam_hall",
        "electronics_workbench",
        "everyday_manipulation",
    }

    for preset in presets:
        entry = results[preset]
        assert entry["ok"] is True, f"Grounding audit failed for {preset}: {entry['violations']}"
        assert len(entry["violations"]) == 0
        assert isinstance(entry["furnitureKind"], str) and len(entry["furnitureKind"]) > 0
        furniture_kinds.append(entry["furnitureKind"])

        if preset in non_computer_worlds:
            assert entry["hasComputer"] is False, f"{preset} must have hasComputer === false"
        else:
            assert entry["hasComputer"] is True, f"{preset} must have hasComputer === true"

    assert len(set(furniture_kinds)) == 13, (
        f"Expected 13 distinct furnitureSpec.kind values (no desk copy-paste), got: {furniture_kinds}"
    )


def test_benchmark_splits_disjoint_and_randomizer_deterministic() -> None:
    """BENCHMARK_SPLITS must be strictly disjoint across robots/envs/tasks and DomainRandomizer must be deterministic."""
    catalog = RobotCatalog.load()
    suite = UnifiedEmbodiedBenchmarkSuite(catalog=catalog)

    # 1. Robots: 21 valid robots in RobotCatalog, strictly disjoint train vs held-out
    train_robots = list(BENCHMARK_SPLITS["train_robots"])
    held_out_robots = list(BENCHMARK_SPLITS["held_out_robots"])
    assert len(set(train_robots) & set(held_out_robots)) == 0
    all_split_robots = train_robots + held_out_robots
    assert len(all_split_robots) == 21
    validated = suite.validate_robot_splits()
    assert len(validated["train_robots"]) + len(validated["held_out_robots"]) == 21
    for slug in all_split_robots:
        assert slug in catalog, f"Split robot {slug!r} missing from RobotCatalog"

    # 2. Environments: 13 total, strictly disjoint train vs held-out
    train_envs = list(BENCHMARK_SPLITS["train_environments"])
    held_out_envs = list(BENCHMARK_SPLITS["held_out_environments"])
    assert len(set(train_envs) & set(held_out_envs)) == 0
    assert len(train_envs) + len(held_out_envs) == 13

    # 3. Tasks: 24 across 6 domains, strictly disjoint train vs held-out
    train_tasks = list(BENCHMARK_SPLITS["train_tasks"])
    held_out_tasks = list(BENCHMARK_SPLITS["held_out_tasks"])
    train_ids = {t.task_id for t in train_tasks}
    held_out_ids = {t.task_id for t in held_out_tasks}
    assert len(train_ids & held_out_ids) == 0
    assert len(train_tasks) + len(held_out_tasks) == 24

    all_tasks = train_tasks + held_out_tasks
    domains_covered = {t.domain for t in all_tasks}
    assert domains_covered == set(ALL_DOMAINS)
    assert len(ALL_DOMAINS) == 6
    for domain in ALL_DOMAINS:
        assert any(t.domain == domain for t in train_tasks), f"No train task for {domain}"
        assert any(t.domain == domain for t in held_out_tasks), f"No held-out task for {domain}"

    # 4. DomainRandomizer determinism & variation across seeds/splits
    rand_a = DomainRandomizer(base_seed=17)
    rand_b = DomainRandomizer(base_seed=17)
    p1 = rand_a.sample(seed=42, split="train")
    p2 = rand_b.sample(seed=42, split="train")
    p_other_seed = rand_a.sample(seed=99, split="train")
    p_held_out = rand_a.sample(seed=42, split="held_out")

    assert p1 == p2
    assert p1.to_dict() == p2.to_dict()
    assert p1 != p_other_seed
    assert p1 != p_held_out


def test_multiscale_profiles_and_parallel_vecenv() -> None:
    """All 4 FIDELITY_PROFILES exist, make_env_for_profile('rl_fast') works, and ParallelEmbodiedVecEnv steps & closes cleanly."""
    assert set(FIDELITY_PROFILES.keys()) == {
        "rl_fast",
        "standard",
        "high_fidelity",
        "reference_audit",
    }
    assert FIDELITY_PROFILES["rl_fast"].physics_hz <= FIDELITY_PROFILES["standard"].physics_hz
    assert FIDELITY_PROFILES["standard"].physics_hz <= FIDELITY_PROFILES["reference_audit"].physics_hz

    # Single env via make_env_for_profile("rl_fast")
    env = make_env_for_profile(
        "rl_fast",
        robot="franka-emika-panda",
        use_real_meshes=False,
    )
    try:
        obs, info = env.reset(seed=7)
        assert obs["image"].shape == (
            FIDELITY_PROFILES["rl_fast"].render_height,
            FIDELITY_PROFILES["rl_fast"].render_width,
            3,
        )
        assert info["grounding_ok"] is True
        obs2, rew, term, trunc, _ = env.step(np.zeros(env.n_joints, dtype=np.float32))
        assert obs2["image"].shape == obs["image"].shape
        assert np.isfinite(rew)
        assert isinstance(term, bool) and isinstance(trunc, bool)
    finally:
        env.close()

    # Multiprocessing ParallelEmbodiedVecEnv with 2 workers on "rl_fast"
    with ParallelEmbodiedVecEnv(
        num_envs=2,
        profile="rl_fast",
        robot="franka-emika-panda",
        use_real_meshes=False,
        base_seed=101,
    ) as vec:
        obs_batch, infos = vec.reset()
        assert len(infos) == 2
        assert obs_batch["image"].shape[0] == 2
        assert obs_batch["qpos"].shape == (2, vec.n_joints)

        zero_actions = np.zeros((2, vec.n_joints), dtype=np.float32)
        for _ in range(3):
            step_obs, rewards, terminateds, truncateds, step_infos = vec.step(zero_actions)
            assert step_obs["image"].shape[0] == 2
            assert rewards.shape == (2,)
            assert terminateds.shape == (2,)
            assert truncateds.shape == (2,)
            assert len(step_infos) == 2
            assert np.all(np.isfinite(rewards))

    assert vec._closed is True
