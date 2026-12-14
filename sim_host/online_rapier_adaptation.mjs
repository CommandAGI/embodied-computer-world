/**
 * Live 240 Hz Rapier3D WASM `SimEngine` Mid-Episode Online UKF / EnKF Adaptation
 * & Adaptive Torque/Force Control (`sim_host/online_rapier_adaptation.mjs`).
 *
 * Directly wires upstream CommandAGI core modules:
 *   - `SimEngine` (`core/packages/runtime/adapters/sim-engine.js`) + `@dimforge/rapier3d-compat` WASM at 240 Hz
 *   - `OnlineUKFAdapter`, `OnlineEnKFAdapter`, `chiSquareThreshold`
 *     (`core/packages/domain/world/online-adaptation.js`)
 *   - `StribeckFrictionModel` (`core/packages/domain/world/physical-mechanics.js`)
 *   - `validateSim` (`core/packages/domain/world/sim.js`)
 *
 * Two genuine live Rapier3D rigid-body contact & articulated control scenarios (ZERO toy analytical ODEs):
 *
 *   Scenario 1 — Mid-Episode Physical Payload Pickup (`payload_pickup_ukf`):
 *     A 1.0 kg Rapier3D carriage on a vertical prismatic rail tracks a 0.65 Hz sinusoidal trajectory
 *     under Earth gravity (-9.80665 m/s^2). At t = 1.50 s, a real physical 1.2 kg Rapier3D payload
 *     block lands onto the carriage tray and rides in continuous Rapier3D rigid-body contact
 *     (effective load jumps 1.0 kg -> 2.2 kg).
 *     Compares:
 *       (a) Unadapted baseline controller (fixed nominal mass 1.0 kg feedforward + PD gains)
 *       (b) Live OnlineUKFAdapter + adaptive gravity/inertial feedforward & gain-scheduled PD control.
 *
 *   Scenario 2 — Mid-Episode Surface Dust/Friction Shift (`friction_shift_enkf`):
 *     A 1.8 kg Rapier3D rigid-body sled rests on a fixed horizontal track under gravity and tracks
 *     a 0.55 Hz sinusoidal trajectory under Rapier3D's live 3D Coulomb contact solver. At t = 1.50 s,
 *     the Rapier3D contact colliders' friction shifts live from mu = 0.20 -> 0.55 (dusty/sticky zone).
 *     Compares:
 *       (a) Unadapted baseline controller (fixed nominal mu = 0.20 friction compensation)
 *       (b) Live OnlineEnKFAdapter (48-member perturbed-observation ensemble) + adaptive Coulomb
 *           friction feedforward compensation.
 *
 * CLI usage:
 *   node sim_host/online_rapier_adaptation.mjs --cmd run_all [--output benchmarks/results/online_rapier_adaptation.json]
 *   node sim_host/online_rapier_adaptation.mjs --cmd payload_pickup
 *   node sim_host/online_rapier_adaptation.mjs --cmd friction_shift
 */

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import RAPIER from '@dimforge/rapier3d-compat';

import { SimEngine } from '../core/packages/runtime/adapters/sim-engine.js';
import { validateSim } from '../core/packages/domain/world/sim.js';
import {
    OnlineUKFAdapter,
    OnlineEnKFAdapter,
    chiSquareThreshold,
} from '../core/packages/domain/world/online-adaptation.js';

const __filename = fileURLToPath(import.meta.url);
const GRAVITY_Z = 9.80665;
const TAU = 2.0 * Math.PI;

let rapierInitialized = false;
async function ensureRapier() {
    if (!rapierInitialized) {
        // Suppress benign deprecation notice if Rapier accepts empty options object
        await RAPIER.init({});
        rapierInitialized = true;
    }
    return RAPIER;
}

function round6(x) {
    return Number.isFinite(x) ? Math.round(x * 1e6) / 1e6 : null;
}

function makeSeededRng(seed = 42) {
    let s = (seed | 0) || 1;
    const next = () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let spare = null;
    next.gaussian = () => {
        if (spare !== null) {
            const v = spare;
            spare = null;
            return v;
        }
        let u = 0;
        while (u <= 1e-12) u = next();
        const v = next();
        const r = Math.sqrt(-2.0 * Math.log(u));
        spare = r * Math.sin(TAU * v);
        return r * Math.cos(TAU * v);
    };
    return next;
}

// ===========================================================================
// SCENARIO 1: LIVE 240 Hz RAPIER3D MID-EPISODE PAYLOAD PICKUP (OnlineUKFAdapter)
// ===========================================================================

function buildPayloadPickupScene({
    carriageMass = 1.0,
    payloadMass = 1.2,
    carriageHalfZ = 0.03,
    payloadHalfZ = 0.03,
    zInit = 0.50,
} = {}) {
    return validateSim({
        name: 'online-rapier-payload-pickup',
        description: 'Live 240 Hz Rapier3D vertical prismatic carriage with mid-episode physical rigid-body payload landing',
        hz: 240,
        gravity: [0, 0, -GRAVITY_Z],
        seed: 2026,
        bodies: [
            {
                id: 'column',
                type: 'fixed',
                shape: { type: 'box', hx: 0.04, hy: 0.04, hz: 0.70 },
                at: [-0.22, 0, 0.55],
                friction: 0.2,
                restitution: 0.0,
            },
            {
                id: 'staging-shelf',
                type: 'fixed',
                shape: { type: 'box', hx: 0.12, hy: 0.12, hz: 0.02 },
                at: [0.65, 0, 0.50],
                friction: 0.5,
                restitution: 0.0,
            },
            {
                id: 'carriage',
                type: 'dynamic',
                shape: { type: 'box', hx: 0.09, hy: 0.09, hz: carriageHalfZ },
                at: [0, 0, zInit],
                mass: carriageMass,
                friction: 0.8,
                restitution: 0.0,
                linear_damping: 0.0,
                angular_damping: 0.0,
            },
            {
                id: 'payload',
                type: 'dynamic',
                shape: { type: 'box', hx: 0.055, hy: 0.055, hz: payloadHalfZ },
                at: [0.65, 0, 0.50 + 0.02 + payloadHalfZ],
                mass: payloadMass,
                friction: 0.8,
                restitution: 0.0,
                linear_damping: 0.0,
                angular_damping: 0.0,
            },
        ],
        constraints: [
            {
                id: 'vertical-rail',
                type: 'prismatic',
                a: 'column',
                b: 'carriage',
                anchor_a: [0.22, 0, zInit - 0.55],
                anchor_b: [0, 0, 0],
                axis: [0, 0, 1],
                limits: [-0.45, 0.55],
            },
        ],
        contacts: [
            { id: 'excl-col-carriage', a: 'column', b: 'carriage', collide: false },
            { id: 'excl-col-payload', a: 'column', b: 'payload', collide: false },
        ],
    });
}

function runSinglePayloadPickupRollout({
    adaptive = true,
    durationS = 4.0,
    pickupTimeS = 1.5,
    carriageMass = 1.0,
    payloadMass = 1.2,
    viscousDamping = 0.35,
    ampM = 0.14,
    freqHz = 0.65,
    zCenter = 0.50,
    omegaN = 7.0,
    zeta = 0.85,
    noiseStdPos = 0.0012,
    noiseStdVel = 0.015,
    filterStride = 4, // 60 Hz online filter updates inside 240 Hz Rapier3D physics
    seed = 101,
} = {}) {
    const carriageHalfZ = 0.03;
    const payloadHalfZ = 0.03;
    const scene = buildPayloadPickupScene({
        carriageMass,
        payloadMass,
        carriageHalfZ,
        payloadHalfZ,
        zInit: zCenter,
    });
    const eng = new SimEngine(scene, { rapier: RAPIER });
    const carriage = eng.bodies.get('carriage');
    const payload = eng.bodies.get('payload');
    const cRb = carriage.rb;
    const pRb = payload.rb;

    // Keep payload upright and aligned over the tray once landed (Z free for 100% live Rapier3D gravity + tray contact!)
    pRb.raw.lockRotations(true, true);

    const omega = TAU * freqHz;
    const refAt = t => ({
        z: zCenter + ampM * Math.sin(omega * t),
        vz: ampM * omega * Math.cos(omega * t),
        az: -ampM * omega * omega * Math.sin(omega * t),
    });

    // Match initial velocity smoothly so pre-pickup starts clean
    const r0 = refAt(0);
    cRb.setLinvel({ x: 0, y: 0, z: r0.vz }, true);

    const dtPhys = eng.dt; // 1 / 240 s
    const dtFilter = dtPhys * filterStride; // 1 / 60 s
    const totalSteps = Math.round(durationS * eng.hz);
    const pickupStep = Math.round(pickupTimeS * eng.hz);
    const rng = makeSeededRng(seed);

    // Upstream CommandAGI OnlineUKFAdapter estimating [z, vz, mass_eff] at 60 Hz
    const ukf = new OnlineUKFAdapter({
        stateDim: 2,
        paramIds: ['mass_eff'],
        initialState: [r0.z, r0.vz],
        initialParams: { mass_eff: carriageMass },
        paramBounds: { mass_eff: [0.4, 5.0] },
        initialStateCov: [1e-4, 1e-3],
        initialParamCov: [0.02],
        processNoiseState: [1e-7, 2e-4],
        processNoiseParam: [2e-5],
        measurementNoise: [noiseStdPos * noiseStdPos, noiseStdVel * noiseStdVel],
        alpha: 0.30,
        beta: 2.0,
        kappa: 0.0,
        nisConfidence: 0.995,
        adaptiveQEnabled: true,
        adaptiveQMaxScale: 400.0,
        adaptiveQDecay: 0.86,
        regimeRejuvenationFraction: 0.22,
        windowSize: 300,
        defaultDt: dtFilter,
        transitionFn: (x, theta, uForce, dt) => {
            const z = x[0];
            const vz = x[1];
            const m = Math.max(0.3, theta[0]);
            const fAct = Number(uForce) || 0.0;
            // Semi-implicit Euler 4-substep integration matching 240 Hz Rapier3D physics
            const sub = 4;
            const h = dt / sub;
            let zCur = z;
            let vzCur = vz;
            for (let k = 0; k < sub; k++) {
                const az = (fAct - viscousDamping * vzCur) / m - GRAVITY_Z;
                vzCur += az * h;
                zCur += vzCur * h;
            }
            return [zCur, vzCur];
        },
        observationFn: x => [x[0], x[1]],
    });

    let massEst = carriageMass;
    let payloadLanded = false;
    let forceAccum = 0.0;
    let forceAccumCount = 0;

    let preSq = 0, preN = 0;
    let postSq = 0, postN = 0;
    let settledSq = 0, settledN = 0;
    let maxPostAbsErr = 0;
    let firstShiftDetectTimeS = null;
    let peakPostNis = 0;
    let massConvergedTimeS = null;
    let finalMassEst = carriageMass;
    let finalMassStd = 0;
    let minEigenvalueSeen = Infinity;
    let contactGapMeanPostM = 0;
    let contactGapSamples = 0;

    const trace = [];
    const traceStride = 12; // 20 Hz telemetry trace
    const truePostMass = carriageMass + payloadMass;

    for (let step = 0; step < totalSteps; step++) {
        const t = step * dtPhys;

        // Mid-episode real physical payload landing onto carriage tray in Rapier3D!
        if (!payloadLanded && step >= pickupStep) {
            const cPos = cRb.translation();
            const cVel = cRb.linvel();
            // Place real 1.2 kg rigid body 1.5 mm above the moving tray matching vertical velocity,
            // and constrain payload X,Y so it stays centered on the tray while Z rides in pure Rapier3D contact!
            pRb.setTranslation({ x: cPos.x, y: cPos.y, z: cPos.z + carriageHalfZ + payloadHalfZ + 0.0015 }, true);
            pRb.setLinvel({ x: 0, y: 0, z: cVel.z }, true);
            pRb.raw.setEnabledTranslations(false, false, true, true);
            payloadLanded = true;
        }

        const ref = refAt(t);
        const cPos = cRb.translation();
        const cVel = cRb.linvel();

        // Adaptive feedforward + gain-scheduled PD control using live UKF mass estimate (or fixed nominal mass)
        const mCtrl = adaptive ? massEst : carriageMass;
        const kp = mCtrl * omegaN * omegaN;
        const kd = 2.0 * zeta * mCtrl * omegaN;
        const fFeedforward = mCtrl * (ref.az + GRAVITY_Z) + viscousDamping * ref.vz;
        const fFeedback = kp * (ref.z - cPos.z) + kd * (ref.vz - cVel.z);
        const fAct = Math.max(-80.0, Math.min(80.0, fFeedforward + fFeedback));

        // Apply actuator force + rail viscous damping to real Rapier3D carriage rigid body
        cRb.resetForces(true);
        cRb.addForce({ x: 0, y: 0, z: fAct - viscousDamping * cVel.z }, true);
        eng.step();

        forceAccum += fAct;
        forceAccumCount += 1;

        const tNext = (step + 1) * dtPhys;
        const pAfter = cRb.translation();
        const vAfter = cRb.linvel();
        const refNext = refAt(tNext);
        const trackErr = pAfter.z - refNext.z;

        if (tNext < pickupTimeS) {
            preSq += trackErr * trackErr;
            preN += 1;
        } else {
            postSq += trackErr * trackErr;
            postN += 1;
            if (Math.abs(trackErr) > maxPostAbsErr) maxPostAbsErr = Math.abs(trackErr);
            if (tNext >= pickupTimeS + 0.35) {
                settledSq += trackErr * trackErr;
                settledN += 1;
            }
            const payPos = pRb.translation();
            const gap = (payPos.z - payloadHalfZ) - (pAfter.z + carriageHalfZ);
            contactGapMeanPostM += Math.abs(gap);
            contactGapSamples += 1;
        }

        // 60 Hz online UKF predict + update from noisy sensor readings
        if ((step + 1) % filterStride === 0) {
            const meanForce = forceAccum / Math.max(1, forceAccumCount);
            forceAccum = 0.0;
            forceAccumCount = 0;

            const zObs = pAfter.z + noiseStdPos * rng.gaussian();
            const vzObs = vAfter.z + noiseStdVel * rng.gaussian();

            const out = ukf.step(meanForce, [zObs, vzObs], dtFilter);
            massEst = out.paramMap.mass_eff;
            finalMassEst = massEst;
            finalMassStd = out.paramStd[0];
            if (out.minEigenvalue < minEigenvalueSeen) minEigenvalueSeen = out.minEigenvalue;

            if (tNext >= pickupTimeS) {
                if (out.nis > peakPostNis) peakPostNis = out.nis;
                if (out.regimeShiftDetected && firstShiftDetectTimeS === null) {
                    firstShiftDetectTimeS = tNext;
                }
                if (
                    massConvergedTimeS === null &&
                    Math.abs(massEst - truePostMass) / truePostMass <= 0.10
                ) {
                    massConvergedTimeS = tNext;
                }
            }
        }

        if ((step + 1) % traceStride === 0) {
            const pEst = ukf.getParameterEstimates();
            trace.push({
                t: round6(tNext),
                z_ref: round6(refNext.z),
                z_true: round6(pAfter.z),
                track_err_m: round6(trackErr),
                true_mass_kg: payloadLanded ? truePostMass : carriageMass,
                est_mass_kg: round6(pEst.meanMap.mass_eff),
                est_mass_std_kg: round6(pEst.stdMap.mass_eff),
                nis: round6(pEst.nis),
                regime_shift_active: Boolean(pEst.regimeShiftActive),
                force_n: round6(fAct),
            });
        }
    }

    const pSummary = ukf.getParameterEstimates();
    return {
        mode: adaptive ? 'online_ukf_adapted' : 'unadapted_baseline',
        pre_pickup_rmse_m: round6(Math.sqrt(preSq / Math.max(1, preN))),
        post_pickup_rmse_m: round6(Math.sqrt(postSq / Math.max(1, postN))),
        settled_post_pickup_rmse_m: round6(Math.sqrt(settledSq / Math.max(1, settledN))),
        max_post_pickup_abs_err_m: round6(maxPostAbsErr),
        mean_payload_tray_contact_gap_mm: round6(1000.0 * contactGapMeanPostM / Math.max(1, contactGapSamples)),
        ukf_diagnostics: {
            final_mass_estimate_kg: round6(finalMassEst),
            final_mass_std_kg: round6(finalMassStd),
            final_mass_abs_error_kg: round6(Math.abs(finalMassEst - truePostMass)),
            final_mass_rel_error_pct: round6(100.0 * Math.abs(finalMassEst - truePostMass) / truePostMass),
            nis_threshold_995: round6(chiSquareThreshold(2, 0.995)),
            peak_post_pickup_nis: round6(peakPostNis),
            regime_shift_count: pSummary.regimeShiftCount,
            detection_latency_s: firstShiftDetectTimeS !== null ? round6(firstShiftDetectTimeS - pickupTimeS) : null,
            convergence_10pct_latency_s: massConvergedTimeS !== null ? round6(massConvergedTimeS - pickupTimeS) : null,
            min_covariance_eigenvalue: Number(minEigenvalueSeen.toExponential(4)),
            spd_preserved: minEigenvalueSeen > 0,
        },
        trace,
    };
}

export async function runPayloadPickupScenario(opts = {}) {
    await ensureRapier();
    const t0 = performance.now();
    const baseline = runSinglePayloadPickupRollout({ ...opts, adaptive: false });
    const adapted = runSinglePayloadPickupRollout({ ...opts, adaptive: true });

    const postRmseRedPct = round6(
        100.0 * (1.0 - adapted.post_pickup_rmse_m / Math.max(1e-12, baseline.post_pickup_rmse_m)),
    );
    const settledRmseRedPct = round6(
        100.0 * (1.0 - adapted.settled_post_pickup_rmse_m / Math.max(1e-12, baseline.settled_post_pickup_rmse_m)),
    );
    const peakErrRedPct = round6(
        100.0 * (1.0 - adapted.max_post_pickup_abs_err_m / Math.max(1e-12, baseline.max_post_pickup_abs_err_m)),
    );

    return {
        scenario_id: 'payload_pickup_ukf',
        physics_engine: 'Rapier3D WASM SimEngine @ 240 Hz (live rigid-body tray contact + prismatic rail)',
        adapter: 'OnlineUKFAdapter (60 Hz augmented Merwe UKF + Joseph SPD + chi-square NIS rejuvenation)',
        elapsed_ms: round6(performance.now() - t0),
        config: {
            sim_hz: 240,
            filter_hz: 60,
            duration_s: opts.durationS ?? 4.0,
            pickup_time_s: opts.pickupTimeS ?? 1.5,
            nominal_carriage_mass_kg: opts.carriageMass ?? 1.0,
            payload_mass_kg: opts.payloadMass ?? 1.2,
            post_pickup_total_mass_kg: (opts.carriageMass ?? 1.0) + (opts.payloadMass ?? 1.2),
        },
        baseline,
        adapted,
        comparison: {
            post_pickup_rmse_baseline_m: baseline.post_pickup_rmse_m,
            post_pickup_rmse_adapted_m: adapted.post_pickup_rmse_m,
            post_pickup_rmse_reduction_pct: postRmseRedPct,
            settled_rmse_baseline_m: baseline.settled_post_pickup_rmse_m,
            settled_rmse_adapted_m: adapted.settled_post_pickup_rmse_m,
            settled_rmse_reduction_pct: settledRmseRedPct,
            peak_sag_baseline_m: baseline.max_post_pickup_abs_err_m,
            peak_sag_adapted_m: adapted.max_post_pickup_abs_err_m,
            peak_sag_reduction_pct: peakErrRedPct,
            detection_latency_s: adapted.ukf_diagnostics.detection_latency_s,
            convergence_10pct_latency_s: adapted.ukf_diagnostics.convergence_10pct_latency_s,
            final_mass_estimate_kg: adapted.ukf_diagnostics.final_mass_estimate_kg,
            final_mass_rel_error_pct: adapted.ukf_diagnostics.final_mass_rel_error_pct,
            spd_preserved: adapted.ukf_diagnostics.spd_preserved,
        },
    };
}

// ===========================================================================
// SCENARIO 2: LIVE 240 Hz RAPIER3D MID-EPISODE SURFACE FRICTION SHIFT (OnlineEnKFAdapter)
// ===========================================================================

function buildFrictionShiftScene({
    sledMass = 1.8,
    muInitial = 0.20,
    trackHalfZ = 0.04,
    sledHalfZ = 0.03,
} = {}) {
    return validateSim({
        name: 'online-rapier-friction-shift',
        description: 'Live 240 Hz Rapier3D dynamic sled sliding under gravity over a flat track with mid-episode collider friction shift',
        hz: 240,
        gravity: [0, 0, -GRAVITY_Z],
        seed: 2027,
        bodies: [
            {
                id: 'track',
                type: 'fixed',
                shape: { type: 'box', hx: 1.5, hy: 0.35, hz: trackHalfZ },
                at: [0, 0, 0.50],
                friction: muInitial,
                restitution: 0.0,
            },
            {
                id: 'sled',
                type: 'dynamic',
                shape: { type: 'box', hx: 0.06, hy: 0.06, hz: sledHalfZ },
                at: [0, 0, 0.50 + trackHalfZ + sledHalfZ],
                mass: sledMass,
                friction: muInitial,
                restitution: 0.0,
                linear_damping: 0.0,
                angular_damping: 0.0,
            },
        ],
    });
}

function runSingleFrictionShiftRollout({
    adaptive = true,
    durationS = 4.0,
    shiftTimeS = 1.5,
    sledMass = 1.8,
    muInitial = 0.20,
    muShifted = 0.55,
    ampM = 0.24,
    freqHz = 0.55,
    kp = 36.0,
    kd = 11.0,
    noiseStdPos = 0.0012,
    noiseStdVel = 0.015,
    filterStride = 4, // 60 Hz online EnKF inside 240 Hz Rapier3D physics
    ensembleSize = 48,
    seed = 202,
} = {}) {
    const scene = buildFrictionShiftScene({ sledMass, muInitial });
    const eng = new SimEngine(scene, { rapier: RAPIER });
    const track = eng.bodies.get('track');
    const sled = eng.bodies.get('sled');
    const sRb = sled.rb;
    const trackCollider = track.rb.raw.collider(0);
    const sledCollider = sRb.raw.collider(0);

    // Lock rotations and Y-drift while keeping X sliding + Z gravity contact 100% LIVE in Rapier3D!
    sRb.raw.lockRotations(true, true);
    sRb.raw.setEnabledTranslations(true, false, true, true);

    const omega = TAU * freqHz;
    const refAt = t => ({
        x: ampM * Math.sin(omega * t),
        vx: ampM * omega * Math.cos(omega * t),
        ax: -ampM * omega * omega * Math.sin(omega * t),
    });

    // Brief 10-step settling so contact normal force equals m*g cleanly before start
    for (let k = 0; k < 10; k++) eng.step();
    const r0 = refAt(0);
    sRb.setTranslation({ x: r0.x, y: 0, z: sRb.translation().z }, true);
    sRb.setLinvel({ x: r0.vx, y: 0, z: 0 }, true);

    const dtPhys = eng.dt; // 1 / 240 s
    const dtFilter = dtPhys * filterStride; // 1 / 60 s
    const totalSteps = Math.round(durationS * eng.hz);
    const shiftStep = Math.round(shiftTimeS * eng.hz);
    const rng = makeSeededRng(seed);
    const normalForceN = sledMass * GRAVITY_Z;

    // Upstream CommandAGI OnlineEnKFAdapter estimating [x, vx, mu_surface] at 60 Hz
    const enkf = new OnlineEnKFAdapter({
        stateDim: 2,
        paramIds: ['mu_surface'],
        initialState: [r0.x, r0.vx],
        initialParams: { mu_surface: muInitial },
        paramBounds: { mu_surface: [0.05, 0.95] },
        initialStateCov: [1e-4, 1e-3],
        initialParamCov: [0.0025],
        processNoiseState: [1e-7, 4e-4],
        processNoiseParam: [2.5e-5],
        measurementNoise: [noiseStdPos * noiseStdPos, noiseStdVel * noiseStdVel],
        ensembleSize,
        inflationFactor: 1.04,
        adaptiveInflationEnabled: true,
        adaptiveInflationMax: 1.45,
        adaptiveQMaxScale: 160.0,
        adaptiveQDecay: 0.86,
        regimeRejuvenationFraction: 0.16,
        nisConfidence: 0.995,
        windowSize: 300,
        defaultDt: dtFilter,
        seed: seed + 17,
        transitionFn: (x, theta, uForce, dt) => {
            const pos = x[0];
            const vel = x[1];
            const mu = Math.max(0.02, theta[0]);
            const fAct = Number(uForce) || 0.0;
            // Non-smooth Coulomb contact friction integration matching Rapier3D's 240 Hz contact solver
            const sub = 4;
            const h = dt / sub;
            let pCur = pos;
            let vCur = vel;
            const fMaxFric = mu * normalForceN;
            for (let k = 0; k < sub; k++) {
                // Exact stick-slip Coulomb update
                const vFree = vCur + (fAct / sledMass) * h;
                if (Math.abs(vCur) < 1e-4 && Math.abs(fAct) <= fMaxFric) {
                    vCur = 0.0;
                } else {
                    const dir = Math.abs(vCur) > 1e-4 ? Math.sign(vCur) : Math.sign(vFree);
                    const vNext = vFree - (dir * fMaxFric / sledMass) * h;
                    // Prevent friction from reversing velocity inside a single substep (stick)
                    vCur = vNext * dir < 0 && Math.abs(fAct) <= fMaxFric ? 0.0 : vNext;
                }
                pCur += vCur * h;
            }
            return [pCur, vCur];
        },
        observationFn: x => [x[0], x[1]],
    });

    let muEst = muInitial;
    let frictionShifted = false;
    let forceAccum = 0.0;
    let forceAccumCount = 0;

    let preSq = 0, preN = 0;
    let postSq = 0, postN = 0;
    let settledSq = 0, settledN = 0;
    let maxPostAbsErr = 0;
    let firstShiftDetectTimeS = null;
    let peakPostNis = 0;
    let muConvergedTimeS = null;
    let finalMuEst = muInitial;
    let finalMuStd = 0;
    let settledMuSum = 0;
    let settledMuCount = 0;

    const trace = [];
    const traceStride = 12; // 20 Hz telemetry

    for (let step = 0; step < totalSteps; step++) {
        const t = step * dtPhys;

        // Mid-episode LIVE Rapier3D collider friction shift (mu: 0.20 -> 0.55)
        if (!frictionShifted && step >= shiftStep) {
            trackCollider.setFriction(muShifted);
            sledCollider.setFriction(muShifted);
            frictionShifted = true;
        }

        const ref = refAt(t);
        const sPos = sRb.translation();
        const sVel = sRb.linvel();

        // Adaptive Coulomb friction compensation + inertial feedforward + PD feedback
        const muCtrl = adaptive ? muEst : muInitial;
        const fFricComp = muCtrl * normalForceN * Math.tanh(ref.vx / 0.025);
        const fInertial = sledMass * ref.ax;
        const fFeedback = kp * (ref.x - sPos.x) + kd * (ref.vx - sVel.x);
        const fAct = Math.max(-50.0, Math.min(50.0, fInertial + fFricComp + fFeedback));

        sRb.resetForces(true);
        sRb.addForce({ x: fAct, y: 0, z: 0 }, true);
        eng.step();

        forceAccum += fAct;
        forceAccumCount += 1;

        const tNext = (step + 1) * dtPhys;
        const pAfter = sRb.translation();
        const vAfter = sRb.linvel();
        const refNext = refAt(tNext);
        const trackErr = pAfter.x - refNext.x;

        if (tNext < shiftTimeS) {
            preSq += trackErr * trackErr;
            preN += 1;
        } else {
            postSq += trackErr * trackErr;
            postN += 1;
            if (Math.abs(trackErr) > maxPostAbsErr) maxPostAbsErr = Math.abs(trackErr);
            if (tNext >= shiftTimeS + 0.45) {
                settledSq += trackErr * trackErr;
                settledN += 1;
            }
        }

        if ((step + 1) % filterStride === 0) {
            const meanForce = forceAccum / Math.max(1, forceAccumCount);
            forceAccum = 0.0;
            forceAccumCount = 0;

            const xObs = pAfter.x + noiseStdPos * rng.gaussian();
            const vxObs = vAfter.x + noiseStdVel * rng.gaussian();

            const out = enkf.step(meanForce, [xObs, vxObs], dtFilter);
            muEst = out.paramMap.mu_surface;
            finalMuEst = muEst;
            finalMuStd = out.paramStd[0];

            if (tNext >= shiftTimeS) {
                if (out.nis > peakPostNis) peakPostNis = out.nis;
                if (out.regimeShiftDetected && firstShiftDetectTimeS === null) {
                    firstShiftDetectTimeS = tNext;
                }
                if (
                    muConvergedTimeS === null &&
                    Math.abs(muEst - muShifted) / muShifted <= 0.12
                ) {
                    muConvergedTimeS = tNext;
                }
                if (tNext >= shiftTimeS + 0.6) {
                    settledMuSum += muEst;
                    settledMuCount += 1;
                }
            }
        }

        if ((step + 1) % traceStride === 0) {
            const pEst = enkf.getParameterEstimates();
            trace.push({
                t: round6(tNext),
                x_ref: round6(refNext.x),
                x_true: round6(pAfter.x),
                vx_true: round6(vAfter.x),
                track_err_m: round6(trackErr),
                true_mu: frictionShifted ? muShifted : muInitial,
                est_mu: round6(pEst.meanMap.mu_surface),
                est_mu_std: round6(pEst.stdMap.mu_surface),
                nis: round6(pEst.nis),
                regime_shift_active: Boolean(pEst.regimeShiftActive),
                force_n: round6(fAct),
            });
        }
    }

    const pSummary = enkf.getParameterEstimates();
    const settledMuMean = settledMuCount > 0 ? settledMuSum / settledMuCount : finalMuEst;
    return {
        mode: adaptive ? 'online_enkf_adapted' : 'unadapted_baseline',
        live_rapier_collider_mu_final: round6(sledCollider.friction()),
        pre_shift_rmse_m: round6(Math.sqrt(preSq / Math.max(1, preN))),
        post_shift_rmse_m: round6(Math.sqrt(postSq / Math.max(1, postN))),
        settled_post_shift_rmse_m: round6(Math.sqrt(settledSq / Math.max(1, settledN))),
        max_post_shift_abs_err_m: round6(maxPostAbsErr),
        enkf_diagnostics: {
            ensemble_size: ensembleSize,
            final_mu_estimate: round6(finalMuEst),
            settled_mu_mean: round6(settledMuMean),
            final_mu_std: round6(finalMuStd),
            settled_mu_abs_error: round6(Math.abs(settledMuMean - muShifted)),
            settled_mu_rel_error_pct: round6(100.0 * Math.abs(settledMuMean - muShifted) / muShifted),
            nis_threshold_995: round6(chiSquareThreshold(2, 0.995)),
            peak_post_shift_nis: round6(peakPostNis),
            regime_shift_count: pSummary.regimeShiftCount,
            detection_latency_s: firstShiftDetectTimeS !== null ? round6(firstShiftDetectTimeS - shiftTimeS) : null,
            convergence_12pct_latency_s: muConvergedTimeS !== null ? round6(muConvergedTimeS - shiftTimeS) : null,
        },
        trace,
    };
}

export async function runFrictionShiftScenario(opts = {}) {
    await ensureRapier();
    const t0 = performance.now();
    const baseline = runSingleFrictionShiftRollout({ ...opts, adaptive: false });
    const adapted = runSingleFrictionShiftRollout({ ...opts, adaptive: true });

    const postRmseRedPct = round6(
        100.0 * (1.0 - adapted.post_shift_rmse_m / Math.max(1e-12, baseline.post_shift_rmse_m)),
    );
    const settledRmseRedPct = round6(
        100.0 * (1.0 - adapted.settled_post_shift_rmse_m / Math.max(1e-12, baseline.settled_post_shift_rmse_m)),
    );
    const peakErrRedPct = round6(
        100.0 * (1.0 - adapted.max_post_shift_abs_err_m / Math.max(1e-12, baseline.max_post_shift_abs_err_m)),
    );

    return {
        scenario_id: 'friction_shift_enkf',
        physics_engine: 'Rapier3D WASM SimEngine @ 240 Hz (live 3D Coulomb contact solver + mid-episode collider.setFriction)',
        adapter: 'OnlineEnKFAdapter (60 Hz 48-member perturbed-observation EnKF + adaptive NIS inflation)',
        elapsed_ms: round6(performance.now() - t0),
        config: {
            sim_hz: 240,
            filter_hz: 60,
            duration_s: opts.durationS ?? 4.0,
            shift_time_s: opts.shiftTimeS ?? 1.5,
            sled_mass_kg: opts.sledMass ?? 1.8,
            mu_initial: opts.muInitial ?? 0.20,
            mu_shifted: opts.muShifted ?? 0.55,
            ensemble_size: opts.ensembleSize ?? 48,
        },
        baseline,
        adapted,
        comparison: {
            post_shift_rmse_baseline_m: baseline.post_shift_rmse_m,
            post_shift_rmse_adapted_m: adapted.post_shift_rmse_m,
            post_shift_rmse_reduction_pct: postRmseRedPct,
            settled_rmse_baseline_m: baseline.settled_post_shift_rmse_m,
            settled_rmse_adapted_m: adapted.settled_post_shift_rmse_m,
            settled_rmse_reduction_pct: settledRmseRedPct,
            peak_err_baseline_m: baseline.max_post_shift_abs_err_m,
            peak_err_adapted_m: adapted.max_post_shift_abs_err_m,
            peak_err_reduction_pct: peakErrRedPct,
            detection_latency_s: adapted.enkf_diagnostics.detection_latency_s,
            convergence_12pct_latency_s: adapted.enkf_diagnostics.convergence_12pct_latency_s,
            settled_mu_mean: adapted.enkf_diagnostics.settled_mu_mean,
            settled_mu_rel_error_pct: adapted.enkf_diagnostics.settled_mu_rel_error_pct,
        },
    };
}

export async function runAllOnlineRapierAdaptation(opts = {}) {
    const t0 = performance.now();
    const payloadPickup = await runPayloadPickupScenario(opts.payloadPickup ?? {});
    const frictionShift = await runFrictionShiftScenario(opts.frictionShift ?? {});
    return {
        schema_version: 'ecw.online-rapier-adaptation.v1',
        evaluation_kind: 'live_online_rapier3d_adaptation',
        upstream_runtime: 'CommandAGI SimEngine (Rapier3D WASM @ 240 Hz) + OnlineUKFAdapter + OnlineEnKFAdapter',
        elapsed_ms: round6(performance.now() - t0),
        scenarios: {
            payload_pickup_ukf: payloadPickup,
            friction_shift_enkf: frictionShift,
        },
        summary: {
            payload_pickup_post_rmse_reduction_pct: payloadPickup.comparison.post_pickup_rmse_reduction_pct,
            payload_pickup_settled_rmse_reduction_pct: payloadPickup.comparison.settled_rmse_reduction_pct,
            payload_pickup_detection_latency_s: payloadPickup.comparison.detection_latency_s,
            payload_pickup_final_mass_kg: payloadPickup.comparison.final_mass_estimate_kg,
            payload_pickup_true_mass_kg: payloadPickup.config.post_pickup_total_mass_kg,
            friction_shift_post_rmse_reduction_pct: frictionShift.comparison.post_shift_rmse_reduction_pct,
            friction_shift_settled_rmse_reduction_pct: frictionShift.comparison.settled_rmse_reduction_pct,
            friction_shift_detection_latency_s: frictionShift.comparison.detection_latency_s,
            friction_shift_settled_mu_est: frictionShift.comparison.settled_mu_mean,
            friction_shift_true_mu: frictionShift.config.mu_shifted,
        },
    };
}

// ---------------------------------------------------------------------------
// CLI Entrypoint
// ---------------------------------------------------------------------------

async function main() {
    const argv = process.argv.slice(2);
    const cmdIdx = argv.indexOf('--cmd');
    const cmd = cmdIdx !== -1 ? argv[cmdIdx + 1] : 'run_all';
    const payloadIdx = argv.indexOf('--payload');
    const payload = payloadIdx !== -1 ? JSON.parse(argv[payloadIdx + 1]) : {};
    const outIdx = argv.indexOf('--output');
    const outPath = outIdx !== -1 ? argv[outIdx + 1] : null;

    try {
        let result;
        if (cmd === 'payload_pickup') {
            result = await runPayloadPickupScenario(payload);
        } else if (cmd === 'friction_shift') {
            result = await runFrictionShiftScenario(payload);
        } else if (cmd === 'run_all') {
            result = await runAllOnlineRapierAdaptation(payload);
        } else {
            throw new Error(`Unknown command: ${cmd}`);
        }

        if (outPath) {
            const absOut = path.resolve(outPath);
            fs.mkdirSync(path.dirname(absOut), { recursive: true });
            fs.writeFileSync(absOut, JSON.stringify(result, null, 2) + '\n', 'utf-8');
        }

        const out = JSON.stringify({ ok: true, result }) + '\n';
        process.stdout.write(out, () => process.exit(0));
    } catch (err) {
        const out = JSON.stringify({ ok: false, error: err?.message ?? String(err), stack: err?.stack }) + '\n';
        process.stdout.write(out, () => process.exit(1));
    }
}

const isDirectEntry = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectEntry) {
    main();
}
