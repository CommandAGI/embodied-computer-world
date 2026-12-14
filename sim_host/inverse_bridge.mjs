/**
 * CommandAGI Inverse-Multiphysics & System Identification Bridge (`sim_host/inverse_bridge.mjs`).
 *
 * Pure Node.js ESM bridge directly consuming upstream CommandAGI core modules:
 *   - `SimEngine` + `snapshotOf`/`loadSnapshot` (real Rapier3D WASM physics)
 *   - `PhysicalParameterRegistry`, `extractParametersFromScene`, `applyParametersToScene`
 *   - `ObservationStore`, `AnnotationLayer`, `MultimodalObjective`, modality residuals
 *   - `InversePhysicsEngine`, `IndependentEvaluator`, `analyzeIdentifiability`, `selectOptimizerForDynamics`
 *   - `ActiveSysIdPlanner`, `ExperimentExecutor`, `computeFisherEIG`, `proposeStandardExperiments`
 *   - `RealToSimPipeline`, `encodeMcapBuffer`, `parseMcapBuffer`, `importLeRobotEpisode`, `inferArticulationFromTrajectory`
 *   - `auditCouplingGraph`, `buildTetMeshMatrices`, `buildBeamMeshMatrices`, `generateBoxTetMesh`,
 *     `solveGeneralizedEigenmodes`, `GeneralizedModalElastodynamics`, `verifyModalPassivity`
 *   - `StructuralVibrationEngine`, `CoupledPianoAcousticModel`, `StribeckFrictionModel`,
 *     `FluidTransferModel`, `solveDcCircuit`
 *   - `TransitionSystemIdentifier`, `DigitalAppTransitionModel`, `PhysicalTransitionAdapter`,
 *     `CoupledPhysicalDigitalBridge`, `verifyBehavioralContract`
 *   - `InverseWorkbenchSession`
 *
 * ZERO duplicated physics, acoustics, FEM, or optimization logic in Python.
 *
 * Modes:
 *   1. Persistent newline-delimited JSON-RPC over stdin/stdout (default when no `--cmd` arg)
 *   2. One-shot CLI: `node sim_host/inverse_bridge.mjs --cmd <command> [--payload '<json>']`
 */

import readline from 'node:readline';
import { performance } from 'node:perf_hooks';
import RAPIER from '@dimforge/rapier3d-compat';

import { SimEngine } from '../core/packages/runtime/adapters/sim-engine.js';
import { snapshotOf, loadSnapshot } from '../core/packages/runtime/adapters/sim-snapshot.js';
import { InverseWorkbenchSession } from '../core/packages/runtime/adapters/inverse-workbench.js';

import {
    PhysicalParameterRegistry,
    ParameterSpec,
    PROVENANCE_KINDS,
    PARAMETER_DOMAINS,
    IDENTIFIABILITY_STATUS,
    extractParametersFromScene,
    applyParametersToScene,
} from '../core/packages/domain/world/parameter-registry.js';

import {
    MODALITIES,
    LOSS_KINDS,
    ObservationStore,
    AnnotationLayer,
    MultimodalObjective,
    trajectoryResidual,
    jointTrackingResidual,
    spectralAcousticResidual,
    discreteEventOrderResidual,
    computePowerSpectrum,
    sha256Hex,
} from '../core/packages/domain/world/observation-residuals.js';

import {
    InversePhysicsEngine,
    IndependentEvaluator,
    analyzeIdentifiability,
    selectOptimizerForDynamics,
    makeSeededRng,
} from '../core/packages/domain/world/inverse-physics.js';

import {
    ActiveSysIdPlanner,
    ExperimentExecutor,
    computeFisherEIG,
    proposeStandardExperiments,
} from '../core/packages/domain/world/active-sysid.js';

import {
    RealToSimPipeline,
    encodeMcapBuffer,
    parseMcapBuffer,
    importLeRobotEpisode,
    inferArticulationFromTrajectory,
} from '../core/packages/domain/world/real-to-sim.js';

import {
    SUBSYSTEM_COUPLING_GRAPH,
    auditCouplingGraph,
    generateBoxTetMesh,
    buildTetMeshMatrices,
    buildBeamMeshMatrices,
    solveGeneralizedEigenmodes,
    GeneralizedModalElastodynamics,
    verifyModalPassivity,
} from '../core/packages/domain/world/multiphysics-coupling.js';

import { StructuralVibrationEngine } from '../core/packages/domain/world/structural-vibration.js';
import { CoupledPianoAcousticModel, beamModes } from '../core/packages/domain/world/modal-acoustics.js';
import {
    StribeckFrictionModel,
    FluidTransferModel,
    solveDcCircuit,
    MATERIALS,
} from '../core/packages/domain/world/physical-mechanics.js';

import {
    TRANSITION_DOMAINS,
    DigitalAppTransitionModel,
    PhysicalTransitionAdapter,
    CoupledPhysicalDigitalBridge,
    TransitionSystemIdentifier,
    verifyBehavioralContract,
} from '../core/packages/domain/world/digital-sysid.js';

import { validateSim } from '../core/packages/domain/world/sim.js';

// ---------------------------------------------------------------------------
// Shared Initialization & JSON Safety Utilities
// ---------------------------------------------------------------------------

let rapierReady = false;
async function ensureRapier() {
    if (!rapierReady) {
        await RAPIER.init();
        rapierReady = true;
    }
    return RAPIER;
}

function sanitizeJson(val) {
    if (val === null || val === undefined) return null;
    if (typeof val === 'bigint') return val.toString();
    if (typeof val === 'number') {
        if (Number.isNaN(val)) return null;
        if (!Number.isFinite(val)) return val > 0 ? 1e15 : -1e15;
        return val;
    }
    if (typeof val === 'string' || typeof val === 'boolean') return val;
    if (ArrayBuffer.isView(val)) return Array.from(val, x => sanitizeJson(x));
    if (Array.isArray(val)) return val.map(sanitizeJson);
    if (val instanceof Set) return Array.from(val, sanitizeJson);
    if (val instanceof Map) {
        const obj = {};
        for (const [k, v] of val.entries()) obj[String(k)] = sanitizeJson(v);
        return obj;
    }
    if (typeof val === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(val)) {
            if (typeof v === 'function' || v === undefined) continue;
            out[k] = sanitizeJson(v);
        }
        return out;
    }
    return String(val);
}

function round6(x) {
    return Number.isFinite(x) ? Math.round(x * 1e6) / 1e6 : null;
}

function matrixTrace(M) {
    let s = 0;
    for (let i = 0; i < M.length; i++) s += Number(M[i][i]) || 0;
    return s;
}

function computeFiniteDiffJacobian(residualFn, xVec, bounds, fdStep = 1e-4) {
    const r0 = residualFn(xVec);
    const m = r0.length;
    const p = xVec.length;
    const J = Array.from({ length: m }, () => new Array(p).fill(0));
    for (let j = 0; j < p; j++) {
        const [lo, hi] = bounds[j];
        const span = hi - lo;
        if (span <= 0) continue;
        const h = Math.min(0.1 * span, Math.max(1e-6, fdStep * Math.max(1.0, Math.abs(xVec[j]))));
        const canPlus = xVec[j] + h <= hi;
        const canMinus = xVec[j] - h >= lo;
        if (canPlus && canMinus) {
            const xp = xVec.slice(); xp[j] += h;
            const xm = xVec.slice(); xm[j] -= h;
            const rp = residualFn(xp);
            const rm = residualFn(xm);
            const inv2h = 0.5 / h;
            for (let i = 0; i < m; i++) J[i][j] = (rp[i] - rm[i]) * inv2h;
        } else if (canPlus) {
            const xp = xVec.slice(); xp[j] += h;
            const rp = residualFn(xp);
            const invh = 1.0 / h;
            for (let i = 0; i < m; i++) J[i][j] = (rp[i] - r0[i]) * invh;
        } else if (canMinus) {
            const xm = xVec.slice(); xm[j] -= h;
            const rm = residualFn(xm);
            const invh = 1.0 / h;
            for (let i = 0; i < m; i++) J[i][j] = (r0[i] - rm[i]) * invh;
        }
    }
    return J;
}

function relativeErrorSummary(estimated, truth) {
    const perParam = {};
    let sqRel = 0;
    let maxRel = 0;
    let count = 0;
    for (const [k, tv] of Object.entries(truth)) {
        const ev = estimated[k];
        if (!Number.isFinite(tv) || !Number.isFinite(ev)) continue;
        const absErr = Math.abs(ev - tv);
        const relErr = absErr / Math.max(1e-12, Math.abs(tv));
        perParam[k] = {
            truth: tv,
            estimated: round6(ev),
            abs_error: round6(absErr),
            rel_error: round6(relErr),
        };
        sqRel += relErr * relErr;
        if (relErr > maxRel) maxRel = relErr;
        count++;
    }
    return {
        relative_rmse: count > 0 ? round6(Math.sqrt(sqRel / count)) : 0,
        max_relative_error: round6(maxRel),
        per_parameter: perParam,
    };
}

function summarizeIdentifiability(idReport) {
    const condRaw = idReport.conditionNumber;
    const normCondRaw = idReport.normalizedConditionNumber;
    return {
        is_full_rank: Boolean(idReport.isFullRank),
        numerical_rank: idReport.numericalRank,
        param_count: idReport.paramIds.length,
        condition_number: Number.isFinite(condRaw) ? Number(condRaw.toPrecision(6)) : 1e15,
        condition_number_is_infinite: !Number.isFinite(condRaw),
        normalized_condition_number: Number.isFinite(normCondRaw) ? Number(normCondRaw.toPrecision(6)) : 1e15,
        posterior_cov_trace: Number(matrixTrace(idReport.covariance).toPrecision(6)),
        posterior_std: Object.fromEntries(idReport.paramIds.map((id, i) => [id, Number(idReport.std[i].toPrecision(5))])),
        status_by_param: { ...idReport.statusByParam },
        degenerate_directions: (idReport.degenerateDirections ?? []).map(d => ({
            eigenvalue: Number(d.eigenvalue.toPrecision(4)),
            relative_eigenvalue: Number(d.relativeEigenvalue.toPrecision(4)),
            scale_normalized: Boolean(d.scaleNormalized),
            involved_params: d.involvedParams,
        })),
    };
}

/**
 * Helper to verify IndependentEvaluator strictly refuses training-set reuse.
 */
function verifyAntiLeakageGuard(evaluator, estimatedParams, trainingCase, forwardModel, objectiveFactory) {
    let refused = false;
    let refusalMessage = null;
    try {
        evaluator.evaluate({
            estimatedParams,
            validationCases: [trainingCase],
            forwardModel,
            objectiveFactory,
        });
    } catch (err) {
        refused = /Self-referential evaluation refused/i.test(err.message);
        refusalMessage = err.message;
    }
    return { refused, message: refusalMessage };
}

// ===========================================================================
// 1. SECTION 14 VERTICAL SLICE (Real Rapier3D WASM SimEngine)
// ===========================================================================

function buildVerticalSliceScene({
    mass = 1.65,
    stiffness = 88.0,
    damping = 2.15,
    friction = 0.24,
} = {}) {
    return validateSim({
        name: 'vertical-slice-prismatic-carriage',
        description: 'Canonical CommandAGI articulated prismatic carriage with return spring, damper, and rail friction',
        hz: 240,
        gravity: [0, 0, -9.80665],
        seed: 42,
        bodies: [
            {
                id: 'rail',
                type: 'fixed',
                shape: { type: 'box', hx: 0.55, hy: 0.08, hz: 0.04 },
                at: [0, 0, 0.5],
                friction: 0.30,
                restitution: 0.2,
            },
            {
                id: 'carriage',
                type: 'dynamic',
                shape: { type: 'box', hx: 0.06, hy: 0.06, hz: 0.06 },
                at: [0, 0, 0.5],
                mass,
                friction,
                restitution: 0.2,
                linear_damping: 0.0,
            },
        ],
        constraints: [
            {
                id: 'rail-joint',
                type: 'prismatic',
                a: 'rail',
                b: 'carriage',
                anchor_a: [0, 0, 0],
                anchor_b: [0, 0, 0],
                axis: [1, 0, 0],
                limits: [-0.42, 0.42],
            },
            {
                id: 'return-spring',
                type: 'spring',
                a: 'rail',
                b: 'carriage',
                anchor_a: [-0.30, 0, 0],
                anchor_b: [0, 0, 0],
                spring: { rest: 0.30, stiffness, damping },
            },
        ],
        contacts: [
            { id: 'excl-rail-carriage', a: 'rail', b: 'carriage', collide: false },
        ],
    });
}

function simulateVerticalSliceRollout(scene, protocol, { noiseStdPos = 0, noiseStdVel = 0, seed = 101 } = {}) {
    const eng = new SimEngine(scene, { rapier: RAPIER });
    const carriage = eng.bodies.get('carriage');
    const rb = carriage.rb;
    const stribeck = new StribeckFrictionModel({ stribeckExponent: 2.0 });

    const mass = carriage.spec.mass;
    const muDyn = carriage.spec.friction;
    const muStat = muDyn * 1.25;
    const vStribeck = 0.03;
    const g = 9.80665;
    const fn = mass * g;

    const x0 = protocol.x0 ?? 0.0;
    const v0 = protocol.v0 ?? 0.0;
    if (x0 !== 0) {
        rb.setTranslation({ x: x0, y: 0, z: 0.5 }, true);
    }
    if (v0 !== 0) {
        rb.setLinvel({ x: v0, y: 0, z: 0 }, true);
    }

    const durationS = protocol.durationS ?? 1.0;
    const totalSteps = Math.max(1, Math.round(durationS * eng.hz));
    const sampleStride = protocol.sampleStride ?? 6; // 40 Hz telemetry
    const rng = makeSeededRng(seed);

    const posSeries = [];
    const velSeries = [];
    const frames = [];

    for (let step = 0; step < totalSteps; step++) {
        const t = step * eng.dt;
        const vx = rb.linvel().x;

        // Applied external force profile (0 N for free release, step/harmonic for controlled load)
        let fExt = 0.0;
        if (protocol.kind === 'step_force') {
            fExt = protocol.forceN ?? 0.0;
        } else if (protocol.kind === 'harmonic_force') {
            fExt = (protocol.forceAmpN ?? 0.0) * Math.sin(2.0 * Math.PI * (protocol.freqHz ?? 1.5) * t);
        }

        // Smooth Stribeck rail friction opposing motion: F_f = -mu(v) * m * g * tanh(v / v_reg)
        const muEff = stribeck.coefficient(Math.abs(vx), muStat, muDyn, vStribeck);
        const fFric = -muEff * fn * Math.tanh(vx / 0.008);

        rb.resetForces(true);
        rb.addForce({ x: fExt + fFric, y: 0, z: 0 }, true);
        eng.step();

        if ((step + 1) % sampleStride === 0) {
            const p = rb.translation().x;
            const v = rb.linvel().x;
            const pObs = noiseStdPos > 0 ? p + noiseStdPos * rng.gaussian() : p;
            const vObs = noiseStdVel > 0 ? v + noiseStdVel * rng.gaussian() : v;
            const tSample = (step + 1) * eng.dt;
            posSeries.push({ t: tSample, value: pObs });
            velSeries.push({ t: tSample, value: vObs });
            frames.push({ t: tSample, x: [pObs], vx: [vObs] });
        }
    }

    return { posSeries, velSeries, frames };
}

export async function runVerticalSlice(opts = {}) {
    await ensureRapier();
    const t0 = performance.now();

    const PARAM_IDS = [
        'bodies.carriage.mass',
        'constraints.return-spring.spring.stiffness',
        'constraints.return-spring.spring.damping',
        'bodies.carriage.friction',
    ];

    const truthParams = {
        'bodies.carriage.mass': 1.65,
        'constraints.return-spring.spring.stiffness': 88.0,
        'constraints.return-spring.spring.damping': 2.15,
        'bodies.carriage.friction': 0.24,
    };
    const priorParams = {
        'bodies.carriage.mass': 1.15,
        'constraints.return-spring.spring.stiffness': 60.0,
        'constraints.return-spring.spring.damping': 1.35,
        'bodies.carriage.friction': 0.14,
    };
    const paramBounds = [
        [0.4, 4.0],
        [20.0, 200.0],
        [0.2, 8.0],
        [0.02, 0.70],
    ];
    const priorStd = {
        'bodies.carriage.mass': 0.85,
        'constraints.return-spring.spring.stiffness': 45.0,
        'constraints.return-spring.spring.damping': 1.5,
        'bodies.carriage.friction': 0.18,
    };

    // 1. Canonical scene + PhysicalParameterRegistry via extractParametersFromScene / applyParametersToScene
    const baseScene = buildVerticalSliceScene({
        mass: priorParams['bodies.carriage.mass'],
        stiffness: priorParams['constraints.return-spring.spring.stiffness'],
        damping: priorParams['constraints.return-spring.spring.damping'],
        friction: priorParams['bodies.carriage.friction'],
    });
    const baseSceneHash = sha256Hex(baseScene);

    const extractedRegistry = extractParametersFromScene(baseScene, {
        defaultProvenance: PROVENANCE_KINDS.ASSUMED,
    });
    const registry = new PhysicalParameterRegistry(
        PARAM_IDS.map((id, i) => {
            const ex = extractedRegistry.get(id);
            return new ParameterSpec({
                id,
                path: ex.path,
                domain: ex.domain,
                units: ex.units,
                value: priorParams[id],
                bounds: paramBounds[i],
                provenance: PROVENANCE_KINDS.ASSUMED,
                prior: { type: 'gaussian', mean: priorParams[id], std: priorStd[id] },
            });
        }),
    );

    const truthScene = applyParametersToScene(baseScene, truthParams, registry);
    const baseSceneMutated = sha256Hex(baseScene) !== baseSceneHash;

    // 2. Ground-truth passive free-release observation stored in immutable ObservationStore
    const passiveProtocol = {
        id: 'passive_free_release',
        kind: 'free_release',
        x0: 0.16,
        v0: 0.0,
        durationS: 0.9,
        sampleStride: 6,
    };
    const SIGMA_POS = 0.0015;
    const SIGMA_VEL = 0.012;

    const passiveObs = simulateVerticalSliceRollout(truthScene, passiveProtocol, {
        noiseStdPos: SIGMA_POS * 0.5,
        noiseStdVel: SIGMA_VEL * 0.5,
        seed: 2025,
    });

    const obsStore = new ObservationStore();
    obsStore.addStream({
        id: 'passive_carriage_pos',
        modality: MODALITIES.OBJECT_POSE,
        nominalSampleRateHz: 40,
        sigma: SIGMA_POS,
        samples: passiveObs.posSeries,
        metadata: { protocol: passiveProtocol.id, evaluationKind: 'synthetic_recovery' },
    });
    obsStore.addStream({
        id: 'passive_carriage_vel',
        modality: MODALITIES.JOINT_STATE,
        nominalSampleRateHz: 40,
        sigma: SIGMA_VEL,
        samples: passiveObs.velSeries,
        metadata: { protocol: passiveProtocol.id, evaluationKind: 'synthetic_recovery' },
    });
    const rawFingerprintBeforeAnnot = obsStore.contentFingerprint();
    obsStore.addAnnotationLayer(new AnnotationLayer({
        id: 'passive_ringdown_notes',
        streamId: 'passive_carriage_pos',
        modality: MODALITIES.OBJECT_POSE,
        modelVersion: 'ecw-vertical-slice-v1',
        source: 'synthetic_ground_truth_sim',
        confidence: 0.99,
        provenance: 'synthetic_recovery',
        annotations: [{ kind: 'excitation', label: 'unforced_free_release' }],
    }));
    const rawFingerprintAfterAnnot = obsStore.contentFingerprint();

    // 3. Authoritative SimEngine instance (snapshot-isolated verification!)
    const authoritativeEngine = new SimEngine(baseScene, { rapier: RAPIER });
    const authSnapBefore = snapshotOf(authoritativeEngine);
    const authHashBefore = sha256Hex(authSnapBefore);

    const snapshotAdapter = {
        snapshotOf,
        loadSnapshot,
        engine: authoritativeEngine,
        createEngine: () => new SimEngine(baseScene, { rapier: RAPIER }),
    };

    const optRecommendation = selectOptimizerForDynamics({
        hasDiscontinuousContact: false,
        smoothConstitutive: true,
        autodiffSupported: false,
        paramCount: PARAM_IDS.length,
    });

    const engine = new InversePhysicsEngine({
        registry,
        snapshotAdapter,
        seed: 42,
    });

    const makeObjectiveForProtocols = (protocols, obsList, priorLambda = 0.002) => {
        const terms = [];
        for (let i = 0; i < protocols.length; i++) {
            const pId = protocols[i].id;
            const obs = obsList[i];
            terms.push({
                id: `${pId}_pos`,
                modality: MODALITIES.OBJECT_POSE,
                weight: 1.0,
                evaluator: simOut => trajectoryResidual(simOut[pId].posSeries, obs.posSeries, {
                    sigma: SIGMA_POS,
                    lossKind: LOSS_KINDS.L2,
                }),
            });
            terms.push({
                id: `${pId}_vel`,
                modality: MODALITIES.JOINT_STATE,
                weight: 0.4,
                evaluator: simOut => trajectoryResidual(simOut[pId].velSeries, obs.velSeries, {
                    sigma: SIGMA_VEL,
                    lossKind: LOSS_KINDS.L2,
                }),
            });
        }
        return new MultimodalObjective({
            terms,
            registry,
            priorLambda,
            normalizeByCount: false,
        });
    };

    const simulateProtocols = (thetaMap, protocols) => {
        const sc = applyParametersToScene(baseScene, thetaMap, registry);
        const out = {};
        for (const p of protocols) {
            out[p.id] = simulateVerticalSliceRollout(sc, p);
        }
        return out;
    };

    // Stage 1: Passive-only inverse optimization
    const passiveObj = makeObjectiveForProtocols([passiveProtocol], [passiveObs], 0.002);
    const passiveFit = engine.runBoundedLM({
        residualFn: (_vec, thetaMap) => passiveObj.evaluate(simulateProtocols(thetaMap, [passiveProtocol]), thetaMap).residualVector,
        paramIds: PARAM_IDS,
        initial: PARAM_IDS.map(id => priorParams[id]),
        bounds: paramBounds,
        maxIterations: 25,
        fdStep: 2e-3,
    });

    // Verify authoritative SimEngine was completely untouched
    const authIntegrityPassive = engine.verifyStateIntegrity(authSnapBefore, snapshotOf(authoritativeEngine));

    // Identifiability analysis on PURE data Jacobian of passive free-release (exposes exact (m,k,c) scaling degeneracy!)
    const passiveDataObj = makeObjectiveForProtocols([passiveProtocol], [passiveObs], 0.0);
    const passiveDataJ = computeFiniteDiffJacobian(
        vec => {
            const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, vec[i]]));
            return passiveDataObj.evaluate(simulateProtocols(tMap, [passiveProtocol]), tMap).residualVector;
        },
        passiveFit.bestVector,
        paramBounds,
        2e-3,
    );
    const priorPrecisions = registry.priorPrecisions(PARAM_IDS, passiveFit.bestParams);
    const passiveIdent = analyzeIdentifiability({
        jacobian: passiveDataJ,
        priorPrecisions,
        paramIds: PARAM_IDS,
        conditionThreshold: 1e6,
    });

    // 4. Stage 2: ActiveSysIdPlanner (computeFisherEIG) chooses complementary controlled-load experiment
    const candidateSpecs = [
        {
            id: 'redundant_free_release_2',
            family: 'impact_modal_excitation',
            label: 'Redundant unforced free release (x0=-0.15 m, F=0 N)',
            protocol: { id: 'redundant_free_release_2', kind: 'free_release', x0: -0.15, v0: 0.0, durationS: 0.9, sampleStride: 6 },
            cost: { timeS: 3.0, energyJ: 0.5, wearScore: 0.05, acquisitionCost: 1.0 },
            safetyMetrics: { peakForceN: 0.0, peakVelocityMs: 1.1, targetPosition: [0, 0, 0.5] },
            features: [0.0, -0.15, 0.0],
        },
        {
            id: 'controlled_load_step_18N',
            family: 'controlled_load_stiffness',
            label: 'Controlled static/step force load (F=18 N)',
            protocol: { id: 'controlled_load_step_18N', kind: 'step_force', x0: 0.0, v0: 0.0, forceN: 18.0, durationS: 0.9, sampleStride: 6 },
            cost: { timeS: 3.5, energyJ: 2.5, wearScore: 0.06, acquisitionCost: 1.1 },
            safetyMetrics: { peakForceN: 18.0, peakVelocityMs: 0.9, targetPosition: [0.2, 0, 0.5] },
            features: [18.0, 0.0, 1.0],
        },
        {
            id: 'controlled_load_harmonic_14N',
            family: 'controlled_load_stiffness',
            label: 'Controlled harmonic load (F=14 sin(2pi*1.5t) N)',
            protocol: { id: 'controlled_load_harmonic_14N', kind: 'harmonic_force', x0: 0.0, v0: 0.0, forceAmpN: 14.0, freqHz: 1.5, durationS: 0.9, sampleStride: 6 },
            cost: { timeS: 4.5, energyJ: 3.5, wearScore: 0.09, acquisitionCost: 1.3 },
            safetyMetrics: { peakForceN: 14.0, peakVelocityMs: 1.0, targetPosition: [0.16, 0, 0.5] },
            features: [14.0, 1.5, 1.0],
        },
    ];

    const plannerCandidates = candidateSpecs.map(c => {
        const yFn = vec => {
            const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, vec[i]]));
            const roll = simulateVerticalSliceRollout(applyParametersToScene(baseScene, tMap, registry), c.protocol);
            return roll.posSeries.map(s => s.value);
        };
        const Jcand = computeFiniteDiffJacobian(yFn, passiveFit.bestVector, paramBounds, 2e-3);
        const mObs = Jcand.length;
        const noiseCov = Array.from({ length: mObs }, () => SIGMA_POS * SIGMA_POS);
        return {
            ...c,
            posteriorCov: passiveIdent.covariance,
            jacobian: Jcand,
            noiseCov,
            parameterNames: PARAM_IDS,
        };
    });

    const planner = new ActiveSysIdPlanner({ coverageWeight: 0.0 });
    const planResult = planner.rankCandidates(plannerCandidates);
    const chosenCandidate = planResult.best.candidate;

    // 5. Stage 3: Execute winning complementary experiment via ExperimentExecutor (provenance = synthetic_recovery)
    const executor = new ExperimentExecutor();
    executor.registerRunner('simulated', exp => {
        return simulateVerticalSliceRollout(truthScene, exp.protocol, {
            noiseStdPos: SIGMA_POS * 0.5,
            noiseStdVel: SIGMA_VEL * 0.5,
            seed: 4049,
        });
    });

    const execRecord = executor.execute({
        mode: 'simulated',
        experiment: chosenCandidate,
    });
    const activeObs = execRecord.result;

    // Verify physical-device safety authorization gate refusal on unauthorized execution
    let safetyGateRefused = false;
    try {
        executor.execute({ mode: 'physical_device', experiment: chosenCandidate });
    } catch {
        safetyGateRefused = true;
    }

    obsStore.addStream({
        id: `${chosenCandidate.id}_pos`,
        modality: MODALITIES.OBJECT_POSE,
        nominalSampleRateHz: 40,
        sigma: SIGMA_POS,
        samples: activeObs.posSeries,
        metadata: { protocol: chosenCandidate.id, evaluationKind: execRecord.evidenceKind },
    });
    obsStore.addStream({
        id: `${chosenCandidate.id}_vel`,
        modality: MODALITIES.JOINT_STATE,
        nominalSampleRateHz: 40,
        sigma: SIGMA_VEL,
        samples: activeObs.velSeries,
        metadata: { protocol: chosenCandidate.id, evaluationKind: execRecord.evidenceKind },
    });

    // Re-run inverse inference with passive + active observations
    const combinedProtocols = [passiveProtocol, chosenCandidate.protocol];
    const combinedObs = [passiveObs, activeObs];
    const activeObj = makeObjectiveForProtocols(combinedProtocols, combinedObs, 0.002);

    const activeFit = engine.runBoundedLM({
        residualFn: (_vec, thetaMap) => activeObj.evaluate(simulateProtocols(thetaMap, combinedProtocols), thetaMap).residualVector,
        paramIds: PARAM_IDS,
        initial: passiveFit.bestVector,
        bounds: paramBounds,
        maxIterations: 30,
        fdStep: 2e-3,
    });

    const activeDataObj = makeObjectiveForProtocols(combinedProtocols, combinedObs, 0.0);
    const activeDataJ = computeFiniteDiffJacobian(
        vec => {
            const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, vec[i]]));
            return activeDataObj.evaluate(simulateProtocols(tMap, combinedProtocols), tMap).residualVector;
        },
        activeFit.bestVector,
        paramBounds,
        2e-3,
    );
    const activeIdent = analyzeIdentifiability({
        jacobian: activeDataJ,
        priorPrecisions,
        paramIds: PARAM_IDS,
        conditionThreshold: 1e6,
    });

    registry.updatePosterior({
        ids: PARAM_IDS,
        mean: activeFit.bestVector,
        covariance: activeIdent.covariance,
        identifiability: activeIdent,
        provenance: PROVENANCE_KINDS.INFERRED,
        calibrationRunId: 'vertical-slice-active-01',
    });

    const authIntegrityAfterAll = engine.verifyStateIntegrity(authSnapBefore, snapshotOf(authoritativeEngine));

    // 6. Stage 4: Independent held-out validation (with SHA-256 anti-leakage guard!)
    const heldOutProtocols = [
        { id: 'heldout_step_24N', kind: 'step_force', x0: -0.05, v0: 0.0, forceN: 24.0, durationS: 0.9, sampleStride: 6 },
        { id: 'heldout_harmonic_16N', kind: 'harmonic_force', x0: 0.03, v0: 0.25, forceAmpN: 16.0, freqHz: 1.8, durationS: 0.9, sampleStride: 6 },
    ];
    const trainingCasePassive = {
        id: passiveProtocol.id,
        excitation: passiveProtocol,
        observations: passiveObs.posSeries,
    };
    const trainingCaseActive = {
        id: chosenCandidate.id,
        excitation: chosenCandidate.protocol,
        observations: activeObs.posSeries,
    };
    const validationCases = heldOutProtocols.map((p, idx) => {
        const obs = simulateVerticalSliceRollout(truthScene, p, {
            noiseStdPos: SIGMA_POS * 0.5,
            noiseStdVel: SIGMA_VEL * 0.5,
            seed: 9001 + idx,
        });
        return {
            id: p.id,
            excitation: p,
            observations: obs,
        };
    });

    const evaluator = new IndependentEvaluator({
        trainingCases: [trainingCasePassive, trainingCaseActive],
        registry,
    });
    const evalForward = (params, vc) => ({
        [vc.id]: simulateVerticalSliceRollout(applyParametersToScene(baseScene, params, registry), vc.excitation),
    });
    const evalObjFactory = vc => new MultimodalObjective({
        terms: [
            {
                id: `${vc.id}_pos`,
                modality: MODALITIES.OBJECT_POSE,
                weight: 1.0,
                evaluator: simOut => trajectoryResidual(simOut[vc.id].posSeries, vc.observations.posSeries, { sigma: SIGMA_POS }),
            },
            {
                id: `${vc.id}_vel`,
                modality: MODALITIES.JOINT_STATE,
                weight: 0.4,
                evaluator: simOut => trajectoryResidual(simOut[vc.id].velSeries, vc.observations.velSeries, { sigma: SIGMA_VEL }),
            },
        ],
        normalizeByCount: true,
    });

    const antiLeakage = verifyAntiLeakageGuard(evaluator, activeFit.bestParams, trainingCasePassive, evalForward, evalObjFactory);

    const passiveEval = evaluator.evaluate({
        estimatedParams: passiveFit.bestParams,
        validationCases,
        forwardModel: evalForward,
        objectiveFactory: evalObjFactory,
        groundTruthParams: truthParams,
        posteriorStd: Object.fromEntries(PARAM_IDS.map((id, i) => [id, passiveIdent.std[i]])),
        identifiabilityReport: passiveIdent,
    });
    const activeEval = evaluator.evaluate({
        estimatedParams: activeFit.bestParams,
        validationCases,
        forwardModel: evalForward,
        objectiveFactory: evalObjFactory,
        groundTruthParams: truthParams,
        posteriorStd: Object.fromEntries(PARAM_IDS.map((id, i) => [id, activeIdent.std[i]])),
        identifiabilityReport: activeIdent,
    });

    // 7. Stage 5: InverseWorkbenchSession governance (approval gate, deterministic replay, world export)
    let fakeClockTick = 0;
    const wbSession = new InverseWorkbenchSession({
        sceneId: 'vertical-slice-carriage-world',
        scene: baseScene,
        engine: authoritativeEngine,
        clock: () => `2026-12-14T04:00:${String(fakeClockTick++).padStart(2, '0')}Z`,
        parameters: Object.fromEntries(PARAM_IDS.map((id, i) => [id, {
            id,
            value: priorParams[id],
            priorMean: priorParams[id],
            priorStd: priorStd[id],
            bounds: paramBounds[i],
            unit: registry.get(id).units,
            provenance: 'assumed',
            targetPath: id,
        }])),
    });

    const importedTrain = wbSession.importObservations(
        { frames: [...passiveObs.frames, ...activeObs.frames] },
        { format: 'ecw-sim-trajectory-v1', metadata: { evaluationKind: 'synthetic_recovery' } },
    );
    const importedVal = wbSession.importObservations(
        { frames: validationCases[0].observations.frames },
        { format: 'ecw-sim-trajectory-v1', metadata: { split: 'held_out_validation' } },
    );
    wbSession.selectParameters(PARAM_IDS);

    const wbHashBeforeCal = wbSession.computeAuthoritativeHash();

    const deterministicRapierOptimizer = ({ paramIds, seed }) => {
        const engIso = new InversePhysicsEngine({ registry, seed });
        const fit = engIso.runBoundedLM({
            residualFn: (_v, tMap) => activeObj.evaluate(simulateProtocols(tMap, combinedProtocols), tMap).residualVector,
            paramIds,
            initial: paramIds.map(id => priorParams[id]),
            bounds: paramBounds,
            maxIterations: 25,
            fdStep: 2e-3,
        });
        const jData = computeFiniteDiffJacobian(
            v => {
                const tMap = Object.fromEntries(paramIds.map((id, i) => [id, v[i]]));
                return activeDataObj.evaluate(simulateProtocols(tMap, combinedProtocols), tMap).residualVector;
            },
            fit.bestVector,
            paramBounds,
            2e-3,
        );
        const idRep = analyzeIdentifiability({ jacobian: jData, priorPrecisions, paramIds });
        return {
            posterior: {
                mean: Object.fromEntries(paramIds.map((id, i) => [id, round6(fit.bestVector[i])])),
                std: Object.fromEntries(paramIds.map((id, i) => [id, round6(idRep.std[i])])),
                covariance: idRep.covariance,
                correlationMatrix: idRep.correlation,
            },
            identifiability: {
                fullRank: idRep.isFullRank,
                numericalRank: idRep.numericalRank,
                conditionNumber: Number.isFinite(idRep.conditionNumber) ? idRep.conditionNumber : null,
            },
            initialLoss: fit.history[0]?.loss ?? fit.bestLoss,
            finalLoss: fit.bestLoss,
            lossHistory: fit.history.map(h => h.loss),
        };
    };

    const wbCalRun = await wbSession.runCalibration({
        optimizer: deterministicRapierOptimizer,
        observations: importedTrain.bundleId,
        independentValidation: {
            observations: importedVal.bundleId,
            rolloutFn: ({ params }) => simulateVerticalSliceRollout(
                applyParametersToScene(baseScene, params, registry),
                validationCases[0].excitation,
            ).frames,
        },
        fidelityProfile: 'reference_audit',
        seed: 777,
    });

    const wbHashAfterUnapproved = wbSession.computeAuthoritativeHash();
    const unapprovedExport = wbSession.exportCalibratedWorld({ includeRunStream: false });

    // Explicit approval with SHA-256 provenance certificate
    const approvalCert = wbSession.approveParameterUpdate({
        runId: wbCalRun.runId,
        approvedBy: 'person:sysid-reviewer',
        note: 'Approved after active EIG controlled-load experiment collapsed (m,k,c) degeneracy and passed held-out validation.',
    });
    const wbHashAfterApproved = wbSession.computeAuthoritativeHash();

    // Deterministic replay verification
    const replayReport = await wbSession.replayCalibrationRun(wbCalRun.runId);

    // Export calibrated executable CommandAGI world
    const exportedWorld = wbSession.exportCalibratedWorld({ includeRunStream: true });

    const elapsedMs = performance.now() - t0;

    return sanitizeJson({
        evaluation_kind: 'synthetic_recovery',
        elapsed_ms: round6(elapsedMs),
        physics_engine: 'CommandAGI SimEngine + @dimforge/rapier3d-compat WASM (240 Hz)',
        optimizer_selection: optRecommendation,
        scene_parameterization: {
            param_ids: PARAM_IDS,
            base_scene_mutated: baseSceneMutated,
            extracted_total_params: extractedRegistry.size,
            truth_params: truthParams,
            prior_params: priorParams,
        },
        observation_store: {
            raw_fingerprint_before_annotation: rawFingerprintBeforeAnnot,
            raw_fingerprint_after_annotation: rawFingerprintAfterAnnot,
            raw_immutable_under_annotation: rawFingerprintBeforeAnnot === rawFingerprintAfterAnnot,
            final_fingerprint: obsStore.contentFingerprint(),
            stream_count: obsStore.streamIds().length,
        },
        authoritative_state_isolation: {
            hash_before: authHashBefore,
            intact_after_passive: authIntegrityPassive.intact,
            intact_after_active: authIntegrityAfterAll.intact,
        },
        passive_stage: {
            protocol: passiveProtocol.id,
            estimated_params: passiveFit.bestParams,
            recovery: relativeErrorSummary(passiveFit.bestParams, truthParams),
            identifiability: summarizeIdentifiability(passiveIdent),
            held_out_mean_loss: round6(passiveEval.heldOutPredictiveError.meanLoss),
            held_out_max_loss: round6(passiveEval.heldOutPredictiveError.maxLoss),
            negative_results: passiveEval.negativeResults,
        },
        active_planning: {
            selected_experiment_id: planResult.best.candidateId,
            selected_family: planResult.best.family,
            selected_eig_nats: round6(planResult.best.eigNats),
            selected_eig_per_cost: round6(planResult.best.eigPerCost),
            ranked_candidates: planResult.ranked.map(r => ({
                rank: r.rank,
                id: r.candidateId,
                family: r.family,
                eig_nats: round6(r.eigNats),
                eig_per_cost: round6(r.eigPerCost),
                cost: round6(r.cost),
                variance_reduction: round6(r.varianceReduction),
            })),
            execution_provenance: execRecord.provenance,
            safety_gate_refused_unauthorized_physical: safetyGateRefused,
        },
        active_stage: {
            protocols: combinedProtocols.map(p => p.id),
            estimated_params: activeFit.bestParams,
            recovery: relativeErrorSummary(activeFit.bestParams, truthParams),
            identifiability: summarizeIdentifiability(activeIdent),
            held_out_mean_loss: round6(activeEval.heldOutPredictiveError.meanLoss),
            held_out_max_loss: round6(activeEval.heldOutPredictiveError.maxLoss),
            negative_results: activeEval.negativeResults,
            registry_provenance: Object.fromEntries(PARAM_IDS.map(id => [id, registry.get(id).provenance])),
        },
        improvements: {
            condition_number_ratio: Number(
                ((Number.isFinite(passiveIdent.normalizedConditionNumber) ? passiveIdent.normalizedConditionNumber : 1e12) /
                    Math.max(1e-9, activeIdent.normalizedConditionNumber)).toPrecision(5)
            ),
            posterior_trace_reduction_pct: round6(
                100 * (1 - matrixTrace(activeIdent.covariance) / Math.max(1e-12, matrixTrace(passiveIdent.covariance)))
            ),
            recovery_rel_rmse_reduction_pct: round6(
                100 * (1 - activeEval.parameterRecoveryError.relativeRmse / Math.max(1e-12, passiveEval.parameterRecoveryError.relativeRmse))
            ),
            held_out_loss_reduction_pct: round6(
                100 * (1 - activeEval.heldOutPredictiveError.meanLoss / Math.max(1e-12, passiveEval.heldOutPredictiveError.meanLoss))
            ),
        },
        anti_leakage_guard: antiLeakage,
        workbench: {
            run_id: wbCalRun.runId,
            authoritative_unchanged_before_approval: wbHashBeforeCal === wbHashAfterUnapproved && wbCalRun.authoritativeUnchanged,
            unapproved_excluded_pending_runs: unapprovedExport.calibrationProvenance.excludedPendingRunIds,
            unapproved_scene_still_has_prior_mass: unapprovedExport.parameters['bodies.carriage.mass'].value === priorParams['bodies.carriage.mass'],
            approval_certificate_digest: approvalCert.certificateDigest,
            approved_revision: approvalCert.revision,
            authoritative_changed_after_approval: wbHashAfterApproved !== wbHashBeforeCal,
            replay_reproducible: replayReport.reproducible,
            replay_digest_match: replayReport.digestMatch,
            replay_max_param_diff: replayReport.maxParameterDiff,
            exported_world_digest: exportedWorld.exportDigest,
            exported_validation_verified: exportedWorld.independentValidationCertificate.verified,
            exported_approved_params: exportedWorld.executable.values,
            run_stream_length: exportedWorld.runStream.length,
        },
    });
}

// ===========================================================================
// 2. ALL 5 INVERSE-MULTIPHYSICS BENCHMARK SUITES (Section 10 A–E)
// ===========================================================================

// ---- Benchmark A: Keyboard & Mouse ----
function simulateKeyboardMouse(params, protocol, { noiseScale = 0, dropVelFraction = 0, seed = 10 } = {}) {
    const stribeck = new StribeckFrictionModel({ stribeckExponent: 2.0 });
    const k = params['key.stiffness'];
    const c = params['key.damping'];
    const dAct = params['key.actuation_travel'];
    const muS = params['mouse.mu_static'];
    const muD = params['mouse.mu_dynamic'];
    const vStribeck = 0.025;
    const rng = makeSeededRng(seed);

    // 1. Key switch dynamic trajectory + electrical OS actuation events
    const mKey = 0.008; // 8 g keycap+stem
    const dt = 0.001;
    const steps = Math.round((protocol.keyDurationS ?? 0.16) / dt);
    const fPeak = protocol.keyForceN ?? 0.65;
    const freq = protocol.keyFreqHz ?? 4.0;
    const maxTravel = 0.004;

    let z = 0;
    let vz = 0;
    let pressed = false;
    const forceSeries = [];
    const travelSeries = [];
    const digitalEvents = [];

    for (let i = 0; i < steps; i++) {
        const t = i * dt;
        const fDrive = Math.max(0, fPeak * Math.sin(Math.PI * Math.min(1, t * freq)));
        // Key return force + viscous damping + smooth bottom-out stop
        const fBottom = z > maxTravel ? 4000 * (z - maxTravel) : 0;
        const az = (fDrive - k * z - c * vz - fBottom) / mKey;
        vz += az * dt;
        z = Math.max(0, z + vz * dt);

        if (!pressed && z >= dAct) {
            pressed = true;
            digitalEvents.push({ type: 'key_down', t });
        } else if (pressed && z < dAct * 0.85) {
            pressed = false;
            digitalEvents.push({ type: 'key_up', t });
        }

        if (i % 4 === 0) {
            const zMeas = z + (noiseScale > 0 ? 4e-5 * noiseScale * rng.gaussian() : 0);
            const fMeas = (k * z + c * vz) + (noiseScale > 0 ? 0.008 * noiseScale * rng.gaussian() : 0);
            const occluded = dropVelFraction > 0 && rng() < dropVelFraction;
            travelSeries.push({ t, value: zMeas, occluded });
            forceSeries.push({ t, value: fMeas });
        }
    }

    // 2. Mouse sliding Stribeck friction force across velocities
    const fnMouse = protocol.mouseNormalN ?? 1.8;
    const mouseVels = protocol.mouseVelocities ?? [0.004];
    const slideSeries = mouseVels.map((v, idx) => {
        const mu = stribeck.coefficient(v, muS, muD, vStribeck);
        const fTang = mu * fnMouse + (noiseScale > 0 ? 0.006 * noiseScale * rng.gaussian() : 0);
        return { t: idx * 0.05, value: fTang };
    });

    return { travelSeries, forceSeries, slideSeries, digitalEvents };
}

function runBenchmarkA() {
    const t0 = performance.now();
    const PARAM_IDS = ['key.stiffness', 'key.damping', 'key.actuation_travel', 'mouse.mu_static', 'mouse.mu_dynamic'];
    const truth = {
        'key.stiffness': 145.0,
        'key.damping': 0.85,
        'key.actuation_travel': 0.0021,
        'mouse.mu_static': 0.36,
        'mouse.mu_dynamic': 0.22,
    };
    const prior = {
        'key.stiffness': 105.0,
        'key.damping': 0.45,
        'key.actuation_travel': 0.0015,
        'mouse.mu_static': 0.28,
        'mouse.mu_dynamic': 0.14,
    };
    const bounds = [
        [50, 300],
        [0.05, 3.0],
        [0.0008, 0.0035],
        [0.10, 0.80],
        [0.05, 0.60],
    ];
    const priorStds = [45.0, 0.6, 0.0007, 0.15, 0.15];

    const registry = new PhysicalParameterRegistry(PARAM_IDS.map((id, i) => new ParameterSpec({
        id,
        path: id,
        domain: id.startsWith('mouse') ? PARAMETER_DOMAINS.CONTACT_TRIBOLOGY : PARAMETER_DOMAINS.STRUCTURAL_ELASTICITY,
        units: id.includes('travel') ? 'm' : (id.includes('stiffness') ? 'N/m' : (id.includes('damping') ? 'N*s/m' : '1')),
        value: prior[id],
        bounds: bounds[i],
        provenance: PROVENANCE_KINDS.ASSUMED,
        prior: { type: 'gaussian', mean: prior[id], std: priorStds[i] },
    })));

    // Passive: slow quasi-static press + single ultra-low-speed mouse slide (confounds damping & mu_dynamic!)
    const passiveProto = { id: 'kb_passive_slow', keyForceN: 0.62, keyFreqHz: 2.0, keyDurationS: 0.25, mouseNormalN: 1.8, mouseVelocities: [0.002, 0.003] };
    // Candidate complementary experiments
    const activeCandidates = [
        {
            id: 'kb_redundant_slow',
            family: 'key_velocity_probe',
            protocol: { id: 'kb_redundant_slow', keyForceN: 0.60, keyFreqHz: 2.2, keyDurationS: 0.25, mouseNormalN: 1.8, mouseVelocities: [0.0025, 0.0035] },
            cost: { timeS: 2.5, energyJ: 0.3, wearScore: 0.04, acquisitionCost: 1.0 },
        },
        {
            id: 'kb_active_fast_stribeck',
            family: 'stribeck_sliding_sweep',
            protocol: { id: 'kb_active_fast_stribeck', keyForceN: 0.95, keyFreqHz: 14.0, keyDurationS: 0.14, mouseNormalN: 2.2, mouseVelocities: [0.003, 0.025, 0.08, 0.18] },
            cost: { timeS: 3.0, energyJ: 0.5, wearScore: 0.06, acquisitionCost: 1.1 },
        },
    ];
    const heldOutProtos = [
        { id: 'kb_val_doubletap', keyForceN: 0.80, keyFreqHz: 9.0, keyDurationS: 0.16, mouseNormalN: 2.5, mouseVelocities: [0.01, 0.05, 0.15] },
        { id: 'kb_val_precision', keyForceN: 0.72, keyFreqHz: 6.5, keyDurationS: 0.18, mouseNormalN: 1.5, mouseVelocities: [0.005, 0.03, 0.12] },
    ];

    const makeObj = (protos, obsList, priorLam = 0.001) => {
        const terms = [];
        for (let i = 0; i < protos.length; i++) {
            const pid = protos[i].id;
            const obs = obsList[i];
            terms.push({
                id: `${pid}_travel`,
                modality: MODALITIES.OBJECT_POSE,
                weight: 1.0,
                evaluator: s => trajectoryResidual(s[pid].travelSeries, obs.travelSeries, { sigma: 1e-4 }),
            });
            terms.push({
                id: `${pid}_force`,
                modality: MODALITIES.FORCE_TORQUE,
                weight: 1.0,
                evaluator: s => trajectoryResidual(s[pid].forceSeries, obs.forceSeries, { sigma: 0.015 }),
            });
            terms.push({
                id: `${pid}_slide`,
                modality: MODALITIES.TACTILE,
                weight: 1.2,
                evaluator: s => trajectoryResidual(s[pid].slideSeries, obs.slideSeries, { sigma: 0.01 }),
            });
            terms.push({
                id: `${pid}_events`,
                modality: MODALITIES.DIGITAL_EVENT,
                weight: 0.8,
                evaluator: s => discreteEventOrderResidual(s[pid].digitalEvents, obs.digitalEvents, { sigmaTime: 0.005 }),
            });
        }
        return new MultimodalObjective({ terms, registry, priorLambda: priorLam, normalizeByCount: false });
    };

    const runVariant = (noiseScale, dropVelFraction, seedBase) => {
        const obsPassive = simulateKeyboardMouse(truth, passiveProto, { noiseScale, dropVelFraction, seed: seedBase });
        const simSet = (tMap, protos) => Object.fromEntries(protos.map(p => [p.id, simulateKeyboardMouse(tMap, p)]));

        const eng = new InversePhysicsEngine({ registry, seed: seedBase });
        const objP = makeObj([passiveProto], [obsPassive], 0.005);
        const fitP = eng.runBoundedLM({
            residualFn: (_v, tMap) => objP.evaluate(simSet(tMap, [passiveProto]), tMap).residualVector,
            paramIds: PARAM_IDS,
            initial: PARAM_IDS.map(id => prior[id]),
            bounds,
            maxIterations: 35,
            fdStep: 2e-3,
        });
        const objPData = makeObj([passiveProto], [obsPassive], 0.0);
        const JP = computeFiniteDiffJacobian(
            v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                return objPData.evaluate(simSet(tMap, [passiveProto]), tMap).residualVector;
            },
            fitP.bestVector,
            bounds,
            2e-3,
        );
        const priorPrec = registry.priorPrecisions(PARAM_IDS, fitP.bestParams);
        const identP = analyzeIdentifiability({ jacobian: JP, priorPrecisions: priorPrec, paramIds: PARAM_IDS, conditionThreshold: 1e4 });

        // Active EIG selection
        const planner = new ActiveSysIdPlanner({ coverageWeight: 0.0 });
        const cands = activeCandidates.map(c => {
            const yFn = v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                const r = simulateKeyboardMouse(tMap, c.protocol);
                return [...r.forceSeries.map(s => s.value / 0.015), ...r.slideSeries.map(s => s.value / 0.01)];
            };
            const Jc = computeFiniteDiffJacobian(yFn, fitP.bestVector, bounds, 2e-3);
            return { ...c, posteriorCov: identP.covariance, jacobian: Jc, noiseCov: new Array(Jc.length).fill(1.0), parameterNames: PARAM_IDS };
        });
        const plan = planner.rankCandidates(cands);
        const chosen = plan.best.candidate;

        const executor = new ExperimentExecutor();
        executor.registerRunner('simulated', exp => simulateKeyboardMouse(truth, exp.protocol, { noiseScale, dropVelFraction, seed: seedBase + 77 }));
        const execRec = executor.execute({ mode: 'simulated', experiment: chosen });
        const obsActive = execRec.result;

        const combProtos = [passiveProto, chosen.protocol];
        const combObs = [obsPassive, obsActive];
        const objA = makeObj(combProtos, combObs, 0.005);
        const fitA = eng.runBoundedLM({
            residualFn: (_v, tMap) => objA.evaluate(simSet(tMap, combProtos), tMap).residualVector,
            paramIds: PARAM_IDS,
            initial: fitP.bestVector,
            bounds,
            maxIterations: 40,
            fdStep: 2e-3,
        });
        const objAData = makeObj(combProtos, combObs, 0.0);
        const JA = computeFiniteDiffJacobian(
            v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                return objAData.evaluate(simSet(tMap, combProtos), tMap).residualVector;
            },
            fitA.bestVector,
            bounds,
            2e-3,
        );
        const identA = analyzeIdentifiability({ jacobian: JA, priorPrecisions: priorPrec, paramIds: PARAM_IDS, conditionThreshold: 1e4 });

        // Independent held-out evaluation
        const valCases = heldOutProtos.map((p, idx) => ({
            id: p.id,
            excitation: p,
            observations: simulateKeyboardMouse(truth, p, { noiseScale: noiseScale * 0.5, seed: seedBase + 500 + idx }),
        }));
        const trainCase = { id: passiveProto.id, excitation: passiveProto, observations: obsPassive };
        const evaluator = new IndependentEvaluator({
            trainingCases: [trainCase, { id: chosen.id, excitation: chosen.protocol, observations: obsActive }],
            registry,
        });
        const evalFwd = (params, vc) => ({ [vc.id]: simulateKeyboardMouse(params, vc.excitation) });
        const evalObj = vc => makeObj([vc.excitation], [vc.observations], 0.0);

        const antiLeak = verifyAntiLeakageGuard(evaluator, fitA.bestParams, trainCase, evalFwd, evalObj);
        const evalP = evaluator.evaluate({
            estimatedParams: fitP.bestParams,
            validationCases: valCases,
            forwardModel: evalFwd,
            objectiveFactory: evalObj,
            groundTruthParams: truth,
            identifiabilityReport: identP,
        });
        const evalA = evaluator.evaluate({
            estimatedParams: fitA.bestParams,
            validationCases: valCases,
            forwardModel: evalFwd,
            objectiveFactory: evalObj,
            groundTruthParams: truth,
            identifiabilityReport: identA,
        });

        return {
            selected_experiment: plan.best.candidateId,
            selected_eig_nats: round6(plan.best.eigNats),
            redundant_eig_nats: round6(plan.ranked[plan.ranked.length - 1].eigNats),
            evidence_kind: execRec.evidenceKind,
            anti_leakage_refused: antiLeak.refused,
            passive_only: {
                recovery: relativeErrorSummary(fitP.bestParams, truth),
                identifiability: summarizeIdentifiability(identP),
                held_out_loss: round6(evalP.heldOutPredictiveError.meanLoss),
            },
            active_eig: {
                recovery: relativeErrorSummary(fitA.bestParams, truth),
                identifiability: summarizeIdentifiability(identA),
                held_out_loss: round6(evalA.heldOutPredictiveError.meanLoss),
            },
            negative_results: [...evalP.negativeResults, ...evalA.negativeResults],
        };
    };

    const clean = runVariant(0.0, 0.0, 100);
    const noisyIncomplete = runVariant(1.0, 0.30, 200);

    return {
        benchmark_id: 'keyboard_mouse',
        suite_letter: 'A',
        name: 'Keyboard Switch & Mouse Stribeck Tribology + OS Events',
        evaluation_kind: 'synthetic_recovery',
        elapsed_ms: round6(performance.now() - t0),
        clean_variant: clean,
        noisy_incomplete_variant: noisyIncomplete,
        identifiability_warnings: [
            'Slow quasi-static single-velocity key/mouse observation confounds key damping and dynamic sliding friction (mouse.mu_dynamic) with static stiffness/friction.',
            'Discrete actuation travel (key.actuation_travel) is observed through discrete OS event timestamps and therefore has finite temporal quantization sensitivity.',
        ],
        negative_results: [
            ...clean.negative_results,
            {
                kind: 'noisy_missing_modality_degradation',
                message: `30% occluded travel samples + sensor noise shifted active recovery rel-RMSE from ${clean.active_eig.recovery.relative_rmse} to ${noisyIncomplete.active_eig.recovery.relative_rmse}.`,
            },
        ],
        empirical_calibration_protocol: {
            distinction_note: 'Results above are synthetic_recovery on simulated physics; empirical calibration requires real hardware measurements below.',
            sensors: ['1 kHz miniature load cell (0-5 N, +/-0.005 N)', 'Laser displacement micrometer (10 um resolution)', 'USB HID/evdev timestamped key-event logger', '2-axis force plate for mouse Stribeck sweep'],
            safety_envelope: { max_force_n: 5.0, max_velocity_ms: 0.25, emergency_stop_required: true },
            steps: ['Run slow 5 mm/s and fast 120 mm/s key press sweeps while logging HID timestamps', 'Execute 4-velocity mouse Stribeck slides (2, 20, 80, 180 mm/s) under calibrated normal loads', 'Validate on unseen human typing + mouse drag trace'],
        },
    };
}

// ---- Benchmark B: Piano Acoustics ----
function simulatePianoAcoustic(params, protocol, { noiseStd = 0, bandLimitHz = null, seed = 10 } = {}) {
    const sampleRate = 8000;
    const piano = new CoupledPianoAcousticModel({
        sampleRate,
        minMidi: 60,
        maxMidi: 72,
        nPartials: 5,
        a4Hz: params['piano.a4_hz'],
        sympatheticCouplingGain: params['piano.sympathetic_coupling'],
        soundboardWet: 0.35,
    });
    // Scale string modal loss factor by loss_scale
    const lossScale = params['piano.loss_scale'];
    for (const str of piano.strings.values()) {
        for (const p of str.partials) {
            p.decayRateFree *= lossScale;
            p.rFree = Math.exp(-p.decayRateFree * piano.dt);
        }
    }

    const vScale = params['piano.hammer_velocity_scale'];
    const rng = makeSeededRng(seed);

    if (protocol.kind === 'dry_single') {
        piano.setSustainPedal(0.0);
        piano.strikeKey(protocol.midi ?? 60, Math.min(1.4, (protocol.velocity ?? 0.7) * vScale));
        const buf = piano.renderBlock(Math.round(sampleRate * 0.25));
        return finalizePianoObs(buf, sampleRate, noiseStd, bandLimitHz, rng, piano.getStringEnergy(72));
    }

    if (protocol.kind === 'sympathetic_octave') {
        // Silently raise C5 (MIDI 72) damper, strike C4 (MIDI 60), damp C4 after 0.12 s, listen to C5 sympathetic ring!
        piano.setSustainPedal(0.0);
        piano.setDamper(72, true);
        piano.strikeKey(60, Math.min(1.4, (protocol.velocity ?? 0.85) * vScale));
        const b1 = piano.renderBlock(Math.round(sampleRate * 0.12));
        piano.releaseKey(60); // damp struck C4 so sympathetic C5 dominates tail!
        const b2 = piano.renderBlock(Math.round(sampleRate * 0.18));
        const combined = new Float32Array(b1.length + b2.length);
        combined.set(b1, 0);
        combined.set(b2, b1.length);
        return finalizePianoObs(combined, sampleRate, noiseStd, bandLimitHz, rng, piano.getStringEnergy(72));
    }

    // Held-out chord with half-pedaling
    piano.setSustainPedal(protocol.sustain ?? 0.6);
    piano.strikeKey(60, Math.min(1.4, 0.75 * vScale));
    piano.strikeKey(67, Math.min(1.4, 0.65 * vScale));
    const buf = piano.renderBlock(Math.round(sampleRate * 0.25));
    return finalizePianoObs(buf, sampleRate, noiseStd, bandLimitHz, rng, piano.getStringEnergy(72));
}

function finalizePianoObs(buf, sampleRate, noiseStd, bandLimitHz, rng, sympEnergy) {
    const out = new Float64Array(buf.length);
    let sq = 0;
    for (let i = 0; i < buf.length; i++) {
        const v = buf[i] + (noiseStd > 0 ? noiseStd * rng.gaussian() : 0);
        out[i] = v;
        sq += v * v;
    }
    const rms = Math.sqrt(sq / Math.max(1, out.length));
    // Extract tail spectrum (for sympathetic ring measurement)
    const tailStart = Math.floor(out.length * 0.55);
    const tail = out.subarray(tailStart);
    let tailSq = 0;
    for (let i = 0; i < tail.length; i++) tailSq += tail[i] * tail[i];
    const tailRms = Math.sqrt(tailSq / Math.max(1, tail.length));
    const maxFreqHz = bandLimitHz ?? 2400;
    const spec = computePowerSpectrum(out, sampleRate, { minFreqHz: 150, maxFreqHz, numPeaks: 3 });
    return {
        waveform: out,
        sampleRate,
        rms,
        tailRms,
        sympEnergy,
        spec,
        maxFreqHz,
    };
}

function runBenchmarkB() {
    const t0 = performance.now();
    const PARAM_IDS = ['piano.a4_hz', 'piano.loss_scale', 'piano.hammer_velocity_scale', 'piano.sympathetic_coupling'];
    const truth = {
        'piano.a4_hz': 443.0,
        'piano.loss_scale': 1.45,
        'piano.hammer_velocity_scale': 0.90,
        'piano.sympathetic_coupling': 7.5,
    };
    const prior = {
        'piano.a4_hz': 435.0,
        'piano.loss_scale': 0.90,
        'piano.hammer_velocity_scale': 0.65,
        'piano.sympathetic_coupling': 2.5,
    };
    const bounds = [
        [420.0, 465.0],
        [0.4, 3.0],
        [0.35, 1.35],
        [0.5, 16.0],
    ];
    const priorStds = [12.0, 0.7, 0.3, 4.5];

    const registry = new PhysicalParameterRegistry(PARAM_IDS.map((id, i) => new ParameterSpec({
        id,
        path: id,
        domain: PARAMETER_DOMAINS.VIBRATION_MODES,
        units: id.includes('hz') ? 'Hz' : '1',
        value: prior[id],
        bounds: bounds[i],
        provenance: PROVENANCE_KINDS.ASSUMED,
        prior: { type: 'gaussian', mean: prior[id], std: priorStds[i] },
    })));

    const passiveProto = { id: 'piano_dry_c4', kind: 'dry_single', midi: 60, velocity: 0.72 };
    const candidateSpecs = [
        {
            id: 'piano_redundant_dry_e4',
            family: 'piano_strike_decay',
            protocol: { id: 'piano_redundant_dry_e4', kind: 'dry_single', midi: 64, velocity: 0.68 },
            cost: { timeS: 3.0, energyJ: 0.6, wearScore: 0.04, acquisitionCost: 1.0 },
        },
        {
            id: 'piano_active_sympathetic_octave',
            family: 'piano_strike_decay',
            protocol: { id: 'piano_active_sympathetic_octave', kind: 'sympathetic_octave', velocity: 0.88 },
            cost: { timeS: 3.5, energyJ: 0.7, wearScore: 0.05, acquisitionCost: 1.1 },
        },
    ];
    const heldOutProtos = [
        { id: 'piano_val_chord_halfpedal', kind: 'chord_halfpedal', sustain: 0.65 },
        { id: 'piano_val_sympathetic_soft', kind: 'sympathetic_octave', velocity: 0.62 },
    ];

    const makeObj = (protos, obsList, priorLam = 0.002) => {
        const terms = [];
        for (let i = 0; i < protos.length; i++) {
            const pid = protos[i].id;
            const obs = obsList[i];
            terms.push({
                id: `${pid}_audio_spec`,
                modality: MODALITIES.AUDIO,
                weight: 1.0,
                evaluator: s => spectralAcousticResidual(s[pid].waveform, obs.waveform, {
                    sampleRate: obs.sampleRate,
                    sigmaFreqHz: 2.0,
                    sigmaDb: 2.5,
                    sigmaDecay: 0.4,
                    minFreqHz: 180,
                    maxFreqHz: obs.maxFreqHz,
                    numPeaks: 3,
                }),
            });
            terms.push({
                id: `${pid}_envelope`,
                modality: MODALITIES.VIBRATION,
                weight: 1.0,
                evaluator: s => trajectoryResidual(
                    [{ t: 0, value: [s[pid].rms, s[pid].tailRms] }],
                    [{ t: 0, value: [obs.rms, obs.tailRms] }],
                    { sigma: [0.005, 0.002] },
                ),
            });
        }
        return new MultimodalObjective({ terms, registry, priorLambda: priorLam, normalizeByCount: false });
    };

    const runVariant = (noiseStd, bandLimitHz, seedBase) => {
        const obsP = simulatePianoAcoustic(truth, passiveProto, { noiseStd, bandLimitHz, seed: seedBase });
        const simSet = (tMap, protos) => Object.fromEntries(protos.map(p => [p.id, simulatePianoAcoustic(tMap, p, { bandLimitHz })]));

        const eng = new InversePhysicsEngine({ registry, seed: seedBase });
        const objP = makeObj([passiveProto], [obsP], 0.005);
        const fitP = eng.runBoundedLM({
            residualFn: (_v, tMap) => objP.evaluate(simSet(tMap, [passiveProto]), tMap).residualVector,
            paramIds: PARAM_IDS,
            initial: PARAM_IDS.map(id => prior[id]),
            bounds,
            maxIterations: 25,
            fdStep: 4e-3,
        });
        const objPData = makeObj([passiveProto], [obsP], 0.0);
        const JP = computeFiniteDiffJacobian(
            v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                return objPData.evaluate(simSet(tMap, [passiveProto]), tMap).residualVector;
            },
            fitP.bestVector,
            bounds,
            4e-3,
        );
        const priorPrec = registry.priorPrecisions(PARAM_IDS, fitP.bestParams);
        const identP = analyzeIdentifiability({ jacobian: JP, priorPrecisions: priorPrec, paramIds: PARAM_IDS, conditionThreshold: 1e4 });

        // Active EIG selection
        const planner = new ActiveSysIdPlanner({ coverageWeight: 0.0 });
        const cands = candidateSpecs.map(c => {
            const yFn = v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                const r = simulatePianoAcoustic(tMap, c.protocol, { bandLimitHz });
                const f0 = r.spec.peaks[0]?.freq ?? 261.6;
                return [f0 / 2.0, r.spec.decayRate / 0.4, r.rms / 0.005, r.tailRms / 0.0015];
            };
            const Jc = computeFiniteDiffJacobian(yFn, fitP.bestVector, bounds, 4e-3);
            return { ...c, posteriorCov: identP.covariance, jacobian: Jc, noiseCov: new Array(Jc.length).fill(1.0), parameterNames: PARAM_IDS };
        });
        const plan = planner.rankCandidates(cands);
        const chosen = plan.best.candidate;

        const executor = new ExperimentExecutor();
        executor.registerRunner('simulated', exp => simulatePianoAcoustic(truth, exp.protocol, { noiseStd, bandLimitHz, seed: seedBase + 55 }));
        const execRec = executor.execute({ mode: 'simulated', experiment: chosen });
        const obsA = execRec.result;

        const combProtos = [passiveProto, chosen.protocol];
        const combObs = [obsP, obsA];
        const objA = makeObj(combProtos, combObs, 0.005);
        const fitA = eng.runBoundedLM({
            residualFn: (_v, tMap) => objA.evaluate(simSet(tMap, combProtos), tMap).residualVector,
            paramIds: PARAM_IDS,
            initial: fitP.bestVector,
            bounds,
            maxIterations: 30,
            fdStep: 4e-3,
        });
        const objAData = makeObj(combProtos, combObs, 0.0);
        const JA = computeFiniteDiffJacobian(
            v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                return objAData.evaluate(simSet(tMap, combProtos), tMap).residualVector;
            },
            fitA.bestVector,
            bounds,
            4e-3,
        );
        const identA = analyzeIdentifiability({ jacobian: JA, priorPrecisions: priorPrec, paramIds: PARAM_IDS, conditionThreshold: 1e4 });

        const valCases = heldOutProtos.map((p, idx) => ({
            id: p.id,
            excitation: p,
            observations: simulatePianoAcoustic(truth, p, { noiseStd: noiseStd * 0.5, bandLimitHz, seed: seedBase + 400 + idx }),
        }));
        const trainCase = { id: passiveProto.id, excitation: passiveProto, observations: { rms: obsP.rms, tailRms: obsP.tailRms } };
        const evaluator = new IndependentEvaluator({
            trainingCases: [trainCase, { id: chosen.id, excitation: chosen.protocol, observations: { rms: obsA.rms, tailRms: obsA.tailRms } }],
            registry,
        });
        const evalFwd = (params, vc) => ({ [vc.id]: simulatePianoAcoustic(params, vc.excitation, { bandLimitHz }) });
        const evalObj = vc => makeObj([vc.excitation], [vc.observations], 0.0);

        const antiLeak = verifyAntiLeakageGuard(evaluator, fitA.bestParams, trainCase, evalFwd, evalObj);
        const evalP = evaluator.evaluate({
            estimatedParams: fitP.bestParams,
            validationCases: valCases,
            forwardModel: evalFwd,
            objectiveFactory: evalObj,
            groundTruthParams: truth,
            identifiabilityReport: identP,
        });
        const evalA = evaluator.evaluate({
            estimatedParams: fitA.bestParams,
            validationCases: valCases,
            forwardModel: evalFwd,
            objectiveFactory: evalObj,
            groundTruthParams: truth,
            identifiabilityReport: identA,
        });

        return {
            selected_experiment: plan.best.candidateId,
            selected_eig_nats: round6(plan.best.eigNats),
            redundant_eig_nats: round6(plan.ranked[plan.ranked.length - 1].eigNats),
            evidence_kind: execRec.evidenceKind,
            anti_leakage_refused: antiLeak.refused,
            passive_only: {
                recovery: relativeErrorSummary(fitP.bestParams, truth),
                identifiability: summarizeIdentifiability(identP),
                held_out_loss: round6(evalP.heldOutPredictiveError.meanLoss),
            },
            active_eig: {
                recovery: relativeErrorSummary(fitA.bestParams, truth),
                identifiability: summarizeIdentifiability(identA),
                held_out_loss: round6(evalA.heldOutPredictiveError.meanLoss),
            },
            negative_results: [...evalP.negativeResults, ...evalA.negativeResults],
        };
    };

    const clean = runVariant(0.0, null, 300);
    const noisyIncomplete = runVariant(0.0025, 1200, 400);

    return {
        benchmark_id: 'piano_acoustics',
        suite_letter: 'B',
        name: 'Coupled Acoustic Piano (Tuning, Damping, Hammer Felt, Sympathetic Bridge)',
        evaluation_kind: 'synthetic_recovery',
        elapsed_ms: round6(performance.now() - t0),
        clean_variant: clean,
        noisy_incomplete_variant: noisyIncomplete,
        identifiability_warnings: [
            'A single dry key strike with all neighboring dampers down yields EXACT zero Fisher information for piano.sympathetic_coupling (strictly unidentified without undamped neighbor excitation).',
            'Band-limited microphone capture (<1.2 kHz) reduces upper-partial visibility needed for hammer-felt hardness separation.',
        ],
        negative_results: [
            ...clean.negative_results,
            {
                kind: 'noisy_bandlimited_degradation',
                message: `Noisy band-limited capture (1.2 kHz cutoff + mic noise) shifted active rel-RMSE from ${clean.active_eig.recovery.relative_rmse} to ${noisyIncomplete.active_eig.recovery.relative_rmse}.`,
            },
        ],
        empirical_calibration_protocol: {
            distinction_note: 'Results above are synthetic_recovery using CoupledPianoAcousticModel; empirical calibration requires physical acoustic recording below.',
            sensors: ['Calibrated measurement microphone (48 kHz, flat 20 Hz-20 kHz, 0.5 m above soundboard)', 'Optical hammer-velocity sensor / MIDI velocity logger', 'Sustain pedal potentiometer'],
            safety_envelope: { max_force_n: 8.0, max_velocity_ms: 2.0, emergency_stop_required: true },
            steps: ['Record dry single-note strikes at 3 velocities (p, mf, f) across octaves', 'Hold C5 silently while striking and releasing C4 to isolate sympathetic bridge transfer', 'Validate spectral & decay match on held-out half-pedal chord'],
        },
    };
}

// ---- Benchmark C: Articulated Manipulation (Real Rapier3D WASM Drawer + RealToSim SE(3) + MCAP) ----
function buildDrawerScene({ mass = 2.4, friction = 0.18, stiffness = 32.0, damping = 4.8 } = {}) {
    return validateSim({
        name: 'articulated-cabinet-drawer',
        description: 'Rapier3D prismatic cabinet drawer with rail friction, viscous damping, and soft-close detent spring',
        hz: 240,
        gravity: [0, 0, -9.80665],
        seed: 7,
        bodies: [
            { id: 'cabinet', type: 'fixed', shape: { type: 'box', hx: 0.30, hy: 0.25, hz: 0.35 }, at: [0, 0, 0.35], friction: 0.3 },
            { id: 'drawer', type: 'dynamic', shape: { type: 'box', hx: 0.22, hy: 0.20, hz: 0.08 }, at: [0, 0, 0.45], mass, friction, linear_damping: 0.0 },
        ],
        constraints: [
            { id: 'drawer-rail', type: 'prismatic', a: 'cabinet', b: 'drawer', anchor_a: [0, 0, 0.1], anchor_b: [0, 0, 0], axis: [1, 0, 0], limits: [-0.02, 0.38] },
            { id: 'drawer-detent', type: 'spring', a: 'cabinet', b: 'drawer', anchor_a: [-0.25, 0, 0.1], anchor_b: [0, 0, 0], spring: { rest: 0.25, stiffness, damping } },
        ],
        contacts: [{ id: 'excl-cab-drawer', a: 'cabinet', b: 'drawer', collide: false }],
    });
}

function simulateDrawerRollout(scene, protocol, { noisePos = 0, occludeFrac = 0, seed = 10 } = {}) {
    const eng = new SimEngine(scene, { rapier: RAPIER });
    const drawer = eng.bodies.get('drawer');
    const rb = drawer.rb;
    const stribeck = new StribeckFrictionModel({ stribeckExponent: 2.0 });
    const mass = drawer.spec.mass;
    const muDyn = drawer.spec.friction;
    const muStat = muDyn * 1.25;
    const fn = mass * 9.80665;

    const x0 = protocol.x0 ?? 0.0;
    if (x0 !== 0) rb.setTranslation({ x: x0, y: 0, z: 0.45 }, true);

    const steps = Math.round((protocol.durationS ?? 0.8) * eng.hz);
    const stride = 6;
    const rng = makeSeededRng(seed);
    const posSeries = [];
    const velSeries = [];
    const poses6Dof = [];

    for (let s = 0; s < steps; s++) {
        const t = s * eng.dt;
        const vx = rb.linvel().x;
        let fPull = protocol.pullForceN ?? 0;
        if (protocol.releaseAtS && t >= protocol.releaseAtS) fPull = 0;
        const muEff = stribeck.coefficient(Math.abs(vx), muStat, muDyn, 0.025);
        const fFric = -muEff * fn * Math.tanh(vx / 0.006);
        rb.resetForces(true);
        rb.addForce({ x: fPull + fFric, y: 0, z: 0 }, true);
        eng.step();

        if ((s + 1) % stride === 0) {
            const p = rb.translation();
            const v = rb.linvel().x;
            const px = p.x + (noisePos > 0 ? noisePos * rng.gaussian() : 0);
            const occluded = occludeFrac > 0 && rng() < occludeFrac;
            const tS = (s + 1) * eng.dt;
            posSeries.push({ t: tS, value: px, occluded });
            velSeries.push({ t: tS, value: v + (noisePos > 0 ? noisePos * 4 * rng.gaussian() : 0) });
            poses6Dof.push({
                t: tS,
                position: [px, p.y + (noisePos > 0 ? noisePos * 0.3 * rng.gaussian() : 0), p.z + (noisePos > 0 ? noisePos * 0.3 * rng.gaussian() : 0)],
                rotation: [0, 0, 0, 1],
            });
        }
    }
    return { posSeries, velSeries, poses6Dof };
}

function runBenchmarkC() {
    const t0 = performance.now();
    const PARAM_IDS = [
        'bodies.drawer.mass',
        'bodies.drawer.friction',
        'constraints.drawer-detent.spring.stiffness',
        'constraints.drawer-detent.spring.damping',
    ];
    const truth = {
        'bodies.drawer.mass': 2.4,
        'bodies.drawer.friction': 0.18,
        'constraints.drawer-detent.spring.stiffness': 32.0,
        'constraints.drawer-detent.spring.damping': 4.8,
    };
    const prior = {
        'bodies.drawer.mass': 1.6,
        'bodies.drawer.friction': 0.11,
        'constraints.drawer-detent.spring.stiffness': 22.0,
        'constraints.drawer-detent.spring.damping': 2.5,
    };
    const bounds = [
        [0.6, 6.0],
        [0.03, 0.55],
        [5.0, 90.0],
        [0.5, 15.0],
    ];
    const priorStds = [1.2, 0.14, 20.0, 3.5];

    const baseScene = buildDrawerScene({
        mass: prior['bodies.drawer.mass'],
        friction: prior['bodies.drawer.friction'],
        stiffness: prior['constraints.drawer-detent.spring.stiffness'],
        damping: prior['constraints.drawer-detent.spring.damping'],
    });
    const registry = new PhysicalParameterRegistry(PARAM_IDS.map((id, i) => new ParameterSpec({
        id,
        path: id,
        domain: id.includes('mass') ? PARAMETER_DOMAINS.MASS_INERTIA : (id.includes('friction') ? PARAMETER_DOMAINS.CONTACT_TRIBOLOGY : PARAMETER_DOMAINS.STRUCTURAL_ELASTICITY),
        units: id.includes('mass') ? 'kg' : (id.includes('friction') ? '1' : (id.includes('stiffness') ? 'N/m' : 'N*s/m')),
        value: prior[id],
        bounds: bounds[i],
        provenance: PROVENANCE_KINDS.ASSUMED,
        prior: { type: 'gaussian', mean: prior[id], std: priorStds[i] },
    })));
    const truthScene = applyParametersToScene(baseScene, truth, registry);

    // Real-to-Sim SE(3) articulation inference from noisy 6-DoF drawer trajectory + MCAP v0 binary round-trip!
    const artRollout = simulateDrawerRollout(truthScene, { id: 'mcap_sweep', pullForceN: 18.0, durationS: 0.7 }, { noisePos: 0.0012, seed: 515 });
    const mcapBuf = encodeMcapBuffer({
        header: { profile: 'commandagi-drawer-sysid', library: 'ecw-inverse-bridge' },
        schemas: [{ id: 1, name: 'Pose6DoF', encoding: 'jsonschema', data: '{}' }],
        channels: [{ id: 1, schemaId: 1, topic: '/drawer/pose', messageEncoding: 'json' }],
        messages: artRollout.poses6Dof.map((p, idx) => ({
            channelId: 1,
            sequence: idx,
            logTime: BigInt(Math.round(p.t * 1e9)),
            data: p,
        })),
    });
    const mcapParsed = parseMcapBuffer(mcapBuf);
    const decodedPoses = mcapParsed.messages.map(m => m.decoded);
    const inferredArt = inferArticulationFromTrajectory(decodedPoses);
    const axisCos = Math.abs(inferredArt.axis[0]);
    const axisErrDeg = (Math.acos(Math.min(1, axisCos)) * 180) / Math.PI;

    // Passive: weak quasi-static pull (barely moves, low velocity -> damping & mass weakly constrained!)
    const passiveProto = { id: 'drawer_passive_slow', pullForceN: 6.5, durationS: 0.8 };
    const candidateSpecs = [
        {
            id: 'drawer_redundant_slow',
            family: 'articulated_travel_sweep',
            protocol: { id: 'drawer_redundant_slow', pullForceN: 6.8, durationS: 0.8 },
            cost: { timeS: 3.0, energyJ: 1.5, wearScore: 0.08, acquisitionCost: 1.0 },
        },
        {
            id: 'drawer_active_dynamic_pull_release',
            family: 'articulated_travel_sweep',
            protocol: { id: 'drawer_active_dynamic_pull_release', pullForceN: 22.0, releaseAtS: 0.35, durationS: 0.8 },
            cost: { timeS: 3.5, energyJ: 3.0, wearScore: 0.10, acquisitionCost: 1.1 },
        },
    ];
    const heldOutProtos = [
        { id: 'drawer_val_pull15', pullForceN: 15.0, durationS: 0.8 },
        { id: 'drawer_val_release', x0: 0.25, pullForceN: -5.0, durationS: 0.8 },
    ];

    const makeObj = (protos, obsList, priorLam = 0.002) => {
        const terms = [];
        for (let i = 0; i < protos.length; i++) {
            const pid = protos[i].id;
            const obs = obsList[i];
            terms.push({
                id: `${pid}_pos`,
                modality: MODALITIES.OBJECT_POSE,
                weight: 1.0,
                evaluator: s => trajectoryResidual(s[pid].posSeries, obs.posSeries, { sigma: 0.0015 }),
            });
            terms.push({
                id: `${pid}_vel`,
                modality: MODALITIES.JOINT_STATE,
                weight: 0.5,
                evaluator: s => trajectoryResidual(s[pid].velSeries, obs.velSeries, { sigma: 0.01 }),
            });
        }
        return new MultimodalObjective({ terms, registry, priorLambda: priorLam, normalizeByCount: false });
    };

    const runVariant = (noisePos, occludeFrac, seedBase) => {
        const obsP = simulateDrawerRollout(truthScene, passiveProto, { noisePos, occludeFrac, seed: seedBase });
        const simSet = (tMap, protos) => {
            const sc = applyParametersToScene(baseScene, tMap, registry);
            return Object.fromEntries(protos.map(p => [p.id, simulateDrawerRollout(sc, p)]));
        };

        const eng = new InversePhysicsEngine({ registry, seed: seedBase });
        const objP = makeObj([passiveProto], [obsP], 0.005);
        const fitP = eng.runBoundedLM({
            residualFn: (_v, tMap) => objP.evaluate(simSet(tMap, [passiveProto]), tMap).residualVector,
            paramIds: PARAM_IDS,
            initial: PARAM_IDS.map(id => prior[id]),
            bounds,
            maxIterations: 25,
            fdStep: 2e-3,
        });
        const objPData = makeObj([passiveProto], [obsP], 0.0);
        const JP = computeFiniteDiffJacobian(
            v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                return objPData.evaluate(simSet(tMap, [passiveProto]), tMap).residualVector;
            },
            fitP.bestVector,
            bounds,
            2e-3,
        );
        const priorPrec = registry.priorPrecisions(PARAM_IDS, fitP.bestParams);
        const identP = analyzeIdentifiability({ jacobian: JP, priorPrecisions: priorPrec, paramIds: PARAM_IDS, conditionThreshold: 1e4 });

        const planner = new ActiveSysIdPlanner({ coverageWeight: 0.0 });
        const cands = candidateSpecs.map(c => {
            const yFn = v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                const r = simulateDrawerRollout(applyParametersToScene(baseScene, tMap, registry), c.protocol);
                return r.posSeries.map(s => s.value / 0.0015);
            };
            const Jc = computeFiniteDiffJacobian(yFn, fitP.bestVector, bounds, 2e-3);
            return { ...c, posteriorCov: identP.covariance, jacobian: Jc, noiseCov: new Array(Jc.length).fill(1.0), parameterNames: PARAM_IDS };
        });
        const plan = planner.rankCandidates(cands);
        const chosen = plan.best.candidate;

        const executor = new ExperimentExecutor();
        executor.registerRunner('simulated', exp => simulateDrawerRollout(truthScene, exp.protocol, { noisePos, occludeFrac, seed: seedBase + 88 }));
        const execRec = executor.execute({ mode: 'simulated', experiment: chosen });
        const obsA = execRec.result;

        const combProtos = [passiveProto, chosen.protocol];
        const combObs = [obsP, obsA];
        const objA = makeObj(combProtos, combObs, 0.005);
        const fitA = eng.runBoundedLM({
            residualFn: (_v, tMap) => objA.evaluate(simSet(tMap, combProtos), tMap).residualVector,
            paramIds: PARAM_IDS,
            initial: fitP.bestVector,
            bounds,
            maxIterations: 30,
            fdStep: 2e-3,
        });
        const objAData = makeObj(combProtos, combObs, 0.0);
        const JA = computeFiniteDiffJacobian(
            v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                return objAData.evaluate(simSet(tMap, combProtos), tMap).residualVector;
            },
            fitA.bestVector,
            bounds,
            2e-3,
        );
        const identA = analyzeIdentifiability({ jacobian: JA, priorPrecisions: priorPrec, paramIds: PARAM_IDS, conditionThreshold: 1e4 });

        const valCases = heldOutProtos.map((p, idx) => ({
            id: p.id,
            excitation: p,
            observations: simulateDrawerRollout(truthScene, p, { noisePos: noisePos * 0.5, seed: seedBase + 600 + idx }),
        }));
        const trainCase = { id: passiveProto.id, excitation: passiveProto, observations: obsP };
        const evaluator = new IndependentEvaluator({
            trainingCases: [trainCase, { id: chosen.id, excitation: chosen.protocol, observations: obsA }],
            registry,
        });
        const evalFwd = (params, vc) => ({
            [vc.id]: simulateDrawerRollout(applyParametersToScene(baseScene, params, registry), vc.excitation),
        });
        const evalObj = vc => makeObj([vc.excitation], [vc.observations], 0.0);

        const antiLeak = verifyAntiLeakageGuard(evaluator, fitA.bestParams, trainCase, evalFwd, evalObj);
        const evalP = evaluator.evaluate({
            estimatedParams: fitP.bestParams,
            validationCases: valCases,
            forwardModel: evalFwd,
            objectiveFactory: evalObj,
            groundTruthParams: truth,
            identifiabilityReport: identP,
        });
        const evalA = evaluator.evaluate({
            estimatedParams: fitA.bestParams,
            validationCases: valCases,
            forwardModel: evalFwd,
            objectiveFactory: evalObj,
            groundTruthParams: truth,
            identifiabilityReport: identA,
        });

        return {
            selected_experiment: plan.best.candidateId,
            selected_eig_nats: round6(plan.best.eigNats),
            redundant_eig_nats: round6(plan.ranked[plan.ranked.length - 1].eigNats),
            evidence_kind: execRec.evidenceKind,
            anti_leakage_refused: antiLeak.refused,
            passive_only: {
                recovery: relativeErrorSummary(fitP.bestParams, truth),
                identifiability: summarizeIdentifiability(identP),
                held_out_loss: round6(evalP.heldOutPredictiveError.meanLoss),
            },
            active_eig: {
                recovery: relativeErrorSummary(fitA.bestParams, truth),
                identifiability: summarizeIdentifiability(identA),
                held_out_loss: round6(evalA.heldOutPredictiveError.meanLoss),
            },
            negative_results: [...evalP.negativeResults, ...evalA.negativeResults],
        };
    };

    const clean = runVariant(0.0, 0.0, 500);
    const noisyIncomplete = runVariant(0.0015, 0.25, 600);

    return {
        benchmark_id: 'articulated_cabinet_drawer',
        suite_letter: 'C',
        name: 'Articulated Rapier3D Drawer (Mass, Friction, Damping, Detent + SE(3) MCAP)',
        evaluation_kind: 'synthetic_recovery',
        elapsed_ms: round6(performance.now() - t0),
        mcap_real_to_sim_articulation: {
            mcap_bytes: mcapBuf.length,
            mcap_magic_valid: mcapParsed.magicValid,
            mcap_messages_roundtripped: mcapParsed.messages.length,
            inferred_joint_type: inferredArt.type,
            inferred_axis: inferredArt.axis.map(round6),
            axis_error_deg: round6(axisErrDeg),
            inferred_travel_m: round6(inferredArt.travel),
        },
        clean_variant: clean,
        noisy_incomplete_variant: noisyIncomplete,
        identifiability_warnings: [
            'Slow low-force drawer pulling operates near stiction/quasi-static balance where inertial mass and rail viscous damping are strongly confounded with static friction.',
            '25% camera pose occlusion tests asynchronous masked time-series alignment (alignTimeSeries).',
        ],
        negative_results: [
            ...clean.negative_results,
            {
                kind: 'noisy_occluded_degradation',
                message: `1.5 mm pose noise + 25% occluded frames shifted active rel-RMSE from ${clean.active_eig.recovery.relative_rmse} to ${noisyIncomplete.active_eig.recovery.relative_rmse}.`,
            },
        ],
        empirical_calibration_protocol: {
            distinction_note: 'Results above are synthetic_recovery on Rapier3D SimEngine; empirical calibration requires physical drawer pull trials below.',
            sensors: ['Wrist 6-axis F/T sensor (250 Hz, +/-0.1 N)', 'RGB-D + AprilTag 6-DoF drawer pose tracker (60 Hz, +/-1 mm)', 'MCAP v0 synchronized logger'],
            safety_envelope: { max_force_n: 35.0, max_velocity_ms: 0.40, emergency_stop_required: true },
            steps: ['Execute slow 0.03 m/s pull to isolate Coulomb rail friction', 'Execute brisk 0.20 m/s pull-and-release sweep to excite inertia, viscous damping, and soft-close detent', 'Validate on unseen open/close velocity profiles'],
        },
    };
}

// ---- Benchmark D: Robot Dynamics (Coupled StructuralVibrationEngine + FEM Beam + Joint PD Actuator) ----
function simulateRobotDynamics(params, protocol, { noiseScale = 0, dropAudio = false, seed = 10 } = {}) {
    const kp = params['actuator.kp'];
    const latencyS = params['actuator.latency_s'];
    const tauMax = params['actuator.torque_limit_nm'];
    const E = params['structure.youngs_modulus_gpa'] * 1e9;
    const zeta = params['structure.modal_damping'];

    const vib = new StructuralVibrationEngine({ sampleRate: 8000, seed: 42 });
    const link = vib.registerGeneralizedMeshStructure('arm-link', {
        meshType: 'beam',
        lengthM: 0.45,
        widthM: 0.04,
        thicknessM: 0.015,
        segments: 6,
        boundary: 'cantilever',
        youngsModulus: E,
        density: 2700,
        modalDampingRatio: zeta,
        nModes: 3,
    });
    vib.registerActuator('shoulder-servo', {
        structureId: 'arm-link',
        gearRatio: 50,
        gearTeeth: 24,
        ratedTorqueNm: 30,
        backlashRad: 0.001,
    });

    const dt = 0.002; // 500 Hz servo loop
    const steps = Math.round((protocol.durationS ?? 0.5) / dt);
    const delaySteps = Math.max(0, Math.round(latencyS / dt));
    const J = 0.085; // kg*m^2
    const kd = 2.8;
    const bJoint = 0.35;

    let q = 0;
    let qd = 0;
    const qRefBuf = new Array(delaySteps + 1).fill(0);
    const rng = makeSeededRng(seed);

    const jointSeries = [];
    const imuSeries = [];

    // Apply initial structural impulse if chirp/impact enabled so beam eigenmode rings cleanly
    if (protocol.impulseNs) {
        vib.exciteMeshNode('arm-link', 6, protocol.impulseNs);
    }

    for (let s = 0; s < steps; s++) {
        const t = s * dt;
        let qRef = 0;
        if (protocol.kind === 'small_step') {
            qRef = t >= 0.02 ? (protocol.ampRad ?? 0.12) : 0;
        } else if (protocol.kind === 'chirp_saturate') {
            const stepPart = t < 0.22 ? (protocol.stepRad ?? 0.45) : 0.15;
            const chirpFreq = 2.0 + 18.0 * t;
            qRef = stepPart + 0.14 * Math.sin(2.0 * Math.PI * chirpFreq * t);
        } else {
            // Held-out multisine + reversal
            qRef = 0.35 * Math.sin(2.0 * Math.PI * 2.2 * t) + 0.18 * Math.sin(2.0 * Math.PI * 5.5 * t);
        }

        // Exact fractional command latency interpolation
        qRefBuf.push(qRef);
        const exactDelay = latencyS / dt;
        const dLo = Math.floor(exactDelay);
        const dFrac = exactDelay - dLo;
        const idxHi = Math.max(0, qRefBuf.length - 1 - dLo);
        const idxLo = Math.max(0, idxHi - 1);
        const qRefDelayed = qRefBuf[idxHi] * (1 - dFrac) + qRefBuf[idxLo] * dFrac;

        const tauRaw = kp * (qRefDelayed - q) - kd * qd;
        const tau = Math.max(-tauMax, Math.min(tauMax, tauRaw));
        const qdd = (tau - bJoint * qd) / J;
        qd += qdd * dt;
        q += qd * dt;

        // Couple actuator torque/velocity into real StructuralVibrationEngine
        vib.stepActuators([{ id: 'shoulder-servo', torqueNm: tau, velocityRadS: qd }], dt);

        const nodal = vib.getMeshNodalState('arm-link');
        imuSeries.push(nodal.senseNode.acceleration[0] + (noiseScale > 0 ? 0.08 * noiseScale * rng.gaussian() : 0));

        if (s % 4 === 0) {
            jointSeries.push({
                t,
                q: [q + (noiseScale > 0 ? 0.0015 * noiseScale * rng.gaussian() : 0)],
                qd: [qd + (noiseScale > 0 ? 0.015 * noiseScale * rng.gaussian() : 0)],
                current: [tau / 2.5 + (noiseScale > 0 ? 0.03 * noiseScale * rng.gaussian() : 0)],
            });
        }
    }

    // Structural modal ringdown audio/vibration feature from real FEM modes (fundamental freq & decay)
    const mode0 = link.modes[0];
    const audioSamples = new Float64Array(512);
    const fsAudio = 1000;
    const amp0 = protocol.impulseNs ? 0.5 : (protocol.kind === 'small_step' ? 0.02 : 0.35);
    for (let i = 0; i < audioSamples.length; i++) {
        const t = i / fsAudio;
        audioSamples[i] = amp0 * Math.exp(-mode0.decayRate * t) * Math.sin(2.0 * Math.PI * mode0.freq * t)
            + (noiseScale > 0 ? 0.004 * noiseScale * rng.gaussian() : 0);
    }

    const imuWave = Float64Array.from(imuSeries);
    return {
        jointSeries,
        imuWave: { samples: imuWave, sampleRate: 1 / dt },
        audio: dropAudio ? null : { samples: audioSamples, sampleRate: fsAudio },
        femMode0FreqHz: mode0.freq,
        femMode0Decay: mode0.decayRate,
    };
}

function runBenchmarkD() {
    const t0 = performance.now();
    const PARAM_IDS = [
        'actuator.kp',
        'actuator.latency_s',
        'actuator.torque_limit_nm',
        'structure.youngs_modulus_gpa',
        'structure.modal_damping',
    ];
    const truth = {
        'actuator.kp': 65.0,
        'actuator.latency_s': 0.018,
        'actuator.torque_limit_nm': 14.5,
        'structure.youngs_modulus_gpa': 70.0,
        'structure.modal_damping': 0.025,
    };
    const prior = {
        'actuator.kp': 45.0,
        'actuator.latency_s': 0.008,
        'actuator.torque_limit_nm': 24.0,
        'structure.youngs_modulus_gpa': 54.0,
        'structure.modal_damping': 0.055,
    };
    const bounds = [
        [15.0, 140.0],
        [0.002, 0.050],
        [5.0, 35.0],
        [25.0, 140.0],
        [0.005, 0.15],
    ];
    const priorStds = [25.0, 0.015, 10.0, 22.0, 0.04];

    const registry = new PhysicalParameterRegistry(PARAM_IDS.map((id, i) => new ParameterSpec({
        id,
        path: id,
        domain: id.startsWith('actuator') ? PARAMETER_DOMAINS.ACTUATOR_DYNAMICS : PARAMETER_DOMAINS.VIBRATION_MODES,
        units: id.includes('kp') ? 'N*m/rad' : (id.includes('latency') ? 's' : (id.includes('torque') ? 'N*m' : (id.includes('gpa') ? 'Pa' : '1'))),
        value: prior[id],
        bounds: bounds[i],
        provenance: PROVENANCE_KINDS.ASSUMED,
        prior: { type: 'gaussian', mean: prior[id], std: priorStds[i] },
    })));

    // Passive: small step (peak torque ~7.8 Nm < 14.5 Nm -> torque_limit_nm is COMPLETELY UNIDENTIFIED!)
    const passiveProto = { id: 'robot_passive_small_step', kind: 'small_step', ampRad: 0.12, durationS: 0.45 };
    const candidateSpecs = [
        {
            id: 'robot_redundant_small_step',
            family: 'joint_excitation_chirp',
            protocol: { id: 'robot_redundant_small_step', kind: 'small_step', ampRad: 0.14, durationS: 0.45 },
            cost: { timeS: 3.0, energyJ: 2.0, wearScore: 0.08, acquisitionCost: 1.0 },
        },
        {
            id: 'robot_active_chirp_saturate_impact',
            family: 'joint_excitation_chirp',
            protocol: { id: 'robot_active_chirp_saturate_impact', kind: 'chirp_saturate', stepRad: 0.48, impulseNs: 0.06, durationS: 0.50 },
            cost: { timeS: 3.5, energyJ: 6.0, wearScore: 0.14, acquisitionCost: 1.2 },
        },
    ];
    const heldOutProtos = [
        { id: 'robot_val_multisine', kind: 'multisine', impulseNs: 0.04, durationS: 0.50 },
        { id: 'robot_val_large_step', kind: 'chirp_saturate', stepRad: 0.52, impulseNs: 0.03, durationS: 0.45 },
    ];

    const makeObj = (protos, obsList, priorLam = 0.002) => {
        const terms = [];
        for (let i = 0; i < protos.length; i++) {
            const pid = protos[i].id;
            const obs = obsList[i];
            terms.push({
                id: `${pid}_joints`,
                modality: MODALITIES.JOINT_STATE,
                weight: 1.0,
                evaluator: s => jointTrackingResidual(s[pid].jointSeries, obs.jointSeries, {
                    sigmaQ: 0.004,
                    sigmaQd: 0.04,
                    sigmaI: 0.08,
                }),
            });
            terms.push({
                id: `${pid}_imu_spec`,
                modality: MODALITIES.IMU,
                weight: 0.8,
                evaluator: s => spectralAcousticResidual(s[pid].imuWave, obs.imuWave, {
                    sampleRate: obs.imuWave.sampleRate,
                    sigmaFreqHz: 2.0,
                    sigmaDb: 4.0,
                    sigmaDecay: 1.0,
                    minFreqHz: 25,
                    maxFreqHz: 220,
                    numPeaks: 1,
                }),
            });
            if (obs.audio) {
                terms.push({
                    id: `${pid}_audio`,
                    modality: MODALITIES.AUDIO,
                    weight: 1.5,
                    evaluator: s => spectralAcousticResidual(s[pid].audio, obs.audio, {
                        sampleRate: obs.audio.sampleRate,
                        sigmaFreqHz: 1.2,
                        sigmaDb: 2.5,
                        sigmaDecay: 0.5,
                        minFreqHz: 25,
                        maxFreqHz: 250,
                        numPeaks: 1,
                    }),
                });
            }
        }
        return new MultimodalObjective({ terms, registry, priorLambda: priorLam, normalizeByCount: false });
    };

    const runVariant = (noiseScale, dropAudio, seedBase) => {
        const obsP = simulateRobotDynamics(truth, passiveProto, { noiseScale, dropAudio, seed: seedBase });
        const simSet = (tMap, protos) => Object.fromEntries(protos.map(p => [p.id, simulateRobotDynamics(tMap, p, { dropAudio })]));

        const eng = new InversePhysicsEngine({ registry, seed: seedBase });
        const objP = makeObj([passiveProto], [obsP], 0.005);
        const fitP = eng.runBoundedLM({
            residualFn: (_v, tMap) => objP.evaluate(simSet(tMap, [passiveProto]), tMap).residualVector,
            paramIds: PARAM_IDS,
            initial: PARAM_IDS.map(id => prior[id]),
            bounds,
            maxIterations: 25,
            fdStep: 4e-3,
        });
        const objPData = makeObj([passiveProto], [obsP], 0.0);
        const JP = computeFiniteDiffJacobian(
            v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                return objPData.evaluate(simSet(tMap, [passiveProto]), tMap).residualVector;
            },
            fitP.bestVector,
            bounds,
            4e-3,
        );
        const priorPrec = registry.priorPrecisions(PARAM_IDS, fitP.bestParams);
        const identP = analyzeIdentifiability({ jacobian: JP, priorPrecisions: priorPrec, paramIds: PARAM_IDS, conditionThreshold: 1e4 });

        // Active EIG selection (evaluate around midpoint torque limit so saturating candidate sees sensitivity)
        const planner = new ActiveSysIdPlanner({ coverageWeight: 0.0 });
        const probeVec = fitP.bestVector.slice();
        probeVec[2] = Math.min(probeVec[2], 16.0); // evaluate Jacobian where saturation can activate
        const cands = candidateSpecs.map(c => {
            const yFn = v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                const r = simulateRobotDynamics(tMap, c.protocol, { dropAudio });
                return [
                    ...r.jointSeries.filter((_, k) => k % 3 === 0).map(s => s.q[0] / 0.004),
                    ...r.jointSeries.filter((_, k) => k % 3 === 0).map(s => s.current[0] / 0.08),
                    r.femMode0FreqHz / 1.5,
                    r.femMode0Decay / 0.6,
                ];
            };
            const Jc = computeFiniteDiffJacobian(yFn, probeVec, bounds, 4e-3);
            return { ...c, posteriorCov: identP.covariance, jacobian: Jc, noiseCov: new Array(Jc.length).fill(1.0), parameterNames: PARAM_IDS };
        });
        const plan = planner.rankCandidates(cands);
        const chosen = plan.best.candidate;

        const executor = new ExperimentExecutor();
        executor.registerRunner('simulated', exp => simulateRobotDynamics(truth, exp.protocol, { noiseScale, dropAudio, seed: seedBase + 66 }));
        const execRec = executor.execute({ mode: 'simulated', experiment: chosen });
        const obsA = execRec.result;

        const combProtos = [passiveProto, chosen.protocol];
        const combObs = [obsP, obsA];
        const objA = makeObj(combProtos, combObs, 0.005);
        const initA = fitP.bestVector.slice();
        initA[2] = 16.0;
        const fitA = eng.runBoundedLM({
            residualFn: (_v, tMap) => objA.evaluate(simSet(tMap, combProtos), tMap).residualVector,
            paramIds: PARAM_IDS,
            initial: initA,
            bounds,
            maxIterations: 35,
            fdStep: 4e-3,
        });
        const objAData = makeObj(combProtos, combObs, 0.0);
        const JA = computeFiniteDiffJacobian(
            v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                return objAData.evaluate(simSet(tMap, combProtos), tMap).residualVector;
            },
            fitA.bestVector,
            bounds,
            4e-3,
        );
        const identA = analyzeIdentifiability({ jacobian: JA, priorPrecisions: priorPrec, paramIds: PARAM_IDS, conditionThreshold: 1e4 });

        const valCases = heldOutProtos.map((p, idx) => ({
            id: p.id,
            excitation: p,
            observations: simulateRobotDynamics(truth, p, { noiseScale: noiseScale * 0.5, dropAudio: false, seed: seedBase + 700 + idx }),
        }));
        const trainCase = { id: passiveProto.id, excitation: passiveProto, observations: { q: obsP.jointSeries.map(s => s.q) } };
        const evaluator = new IndependentEvaluator({
            trainingCases: [trainCase, { id: chosen.id, excitation: chosen.protocol, observations: { q: obsA.jointSeries.map(s => s.q) } }],
            registry,
        });
        const evalFwd = (params, vc) => ({ [vc.id]: simulateRobotDynamics(params, vc.excitation, { dropAudio: false }) });
        const evalObj = vc => makeObj([vc.excitation], [vc.observations], 0.0);

        const antiLeak = verifyAntiLeakageGuard(evaluator, fitA.bestParams, trainCase, evalFwd, evalObj);
        const evalP = evaluator.evaluate({
            estimatedParams: fitP.bestParams,
            validationCases: valCases,
            forwardModel: evalFwd,
            objectiveFactory: evalObj,
            groundTruthParams: truth,
            identifiabilityReport: identP,
        });
        const evalA = evaluator.evaluate({
            estimatedParams: fitA.bestParams,
            validationCases: valCases,
            forwardModel: evalFwd,
            objectiveFactory: evalObj,
            groundTruthParams: truth,
            identifiabilityReport: identA,
        });

        return {
            selected_experiment: plan.best.candidateId,
            selected_eig_nats: round6(plan.best.eigNats),
            redundant_eig_nats: round6(plan.ranked[plan.ranked.length - 1].eigNats),
            evidence_kind: execRec.evidenceKind,
            anti_leakage_refused: antiLeak.refused,
            passive_only: {
                recovery: relativeErrorSummary(fitP.bestParams, truth),
                identifiability: summarizeIdentifiability(identP),
                held_out_loss: round6(evalP.heldOutPredictiveError.meanLoss),
            },
            active_eig: {
                recovery: relativeErrorSummary(fitA.bestParams, truth),
                identifiability: summarizeIdentifiability(identA),
                held_out_loss: round6(evalA.heldOutPredictiveError.meanLoss),
            },
            negative_results: [...evalP.negativeResults, ...evalA.negativeResults],
        };
    };

    const clean = runVariant(0.0, false, 700);
    const noisyIncomplete = runVariant(1.0, true, 800);

    return {
        benchmark_id: 'robot_dynamics_vibration',
        suite_letter: 'D',
        name: 'Coupled Robot Actuator PD/Latency/Torque-Limit & FEM Structural Vibration',
        evaluation_kind: 'synthetic_recovery',
        elapsed_ms: round6(performance.now() - t0),
        clean_variant: clean,
        noisy_incomplete_variant: noisyIncomplete,
        identifiability_warnings: [
            'Small-amplitude low-torque step excitation never reaches actuator torque saturation, leaving actuator.torque_limit_nm strictly unidentified.',
            'Dropping the acoustic modality in the noisy/incomplete variant degrades structural damping recovery (relies solely on noisy tip IMU).',
        ],
        negative_results: [
            ...clean.negative_results,
            {
                kind: 'missing_acoustic_modality_degradation',
                message: `Dropping acoustic sensing + adding encoder/IMU noise shifted active rel-RMSE from ${clean.active_eig.recovery.relative_rmse} to ${noisyIncomplete.active_eig.recovery.relative_rmse}.`,
            },
        ],
        empirical_calibration_protocol: {
            distinction_note: 'Results above are synthetic_recovery using StructuralVibrationEngine + FEM beam; empirical calibration requires physical robot identification below.',
            sensors: ['Joint optical encoder (1 kHz, 16-bit)', 'Phase current / torque sensor (1 kHz)', 'End-effector 3-axis MEMS IMU (1 kHz)', 'Near-field condenser mic (48 kHz)'],
            safety_envelope: { max_force_n: 40.0, max_velocity_ms: 1.2, emergency_stop_required: true },
            steps: ['Run low-amplitude step to estimate baseline kp and latency safely', 'Run bounded chirp + torque-limited ramp inside cleared workspace envelope', 'Apply soft rubber modal tap to arm link for structural frequency/damping verification'],
        },
    };
}

// ---- Benchmark E: Scientific & Industrial Equipment (Pipette FluidTransferModel + Breadboard MNA + Balance) ----
function simulateScientificEquipment(params, protocol, { noiseScale = 0, dropPressure = false, seed = 10 } = {}) {
    const rSeries = params['circuit.series_r_ohm'];
    const ledVf = params['circuit.led_vf_v'];
    const meniscusUl = params['pipette.meniscus_ul'];
    const fluidResist = params['pipette.fluid_resistance'];
    const kBal = params['balance.stiffness_n_m'];
    const tareG = params['balance.tare_mass_g'];
    const rng = makeSeededRng(seed);

    // 1. Breadboard LED circuit via real upstream solveDcCircuit (MNA!)
    const voltages = protocol.supplyVoltages ?? [5.0];
    const circuitSeries = voltages.map((vs, idx) => {
        const sol = solveDcCircuit({
            nodes: ['vcc', 'n1', 'gnd'],
            ground: 'gnd',
            voltageSources: [{ id: 'V1', pos: 'vcc', neg: 'gnd', voltage: vs }],
            resistors: [{ id: 'R1', a: 'vcc', b: 'n1', resistance: rSeries }],
            leds: [{ id: 'LED1', anode: 'n1', cathode: 'gnd', vf: ledVf, onResistance: 10.0 }],
        });
        const iMa = sol.branchCurrents.R1 * 1000.0;
        const vLed = sol.nodeVoltages.n1;
        return {
            t: idx * 0.1,
            value: [
                iMa + (noiseScale > 0 ? 0.08 * noiseScale * rng.gaussian() : 0),
                vLed + (noiseScale > 0 ? 0.01 * noiseScale * rng.gaussian() : 0),
            ],
            lit: sol.ledStates[0].lit,
        };
    });

    // 2. Micropipette aspiration/dispense via real upstream FluidTransferModel!
    const pipetteOps = protocol.pipetteRuns ?? [{ strokeMm: 10, blowout: false, rateUlS: 50 }];
    const pipetteSeries = [];
    let maxConservationErr = 0;
    for (let idx = 0; idx < pipetteOps.length; idx++) {
        const op = pipetteOps[idx];
        const ft = new FluidTransferModel({
            plungerAreaM2: 1.0e-5, // 10 mm^2 => 10 mm = 100 uL
            maxStrokeM: 0.020,
            blowoutStrokeM: 0.004,
            meniscusRetentionM3: meniscusUl * 1e-9,
        });
        ft.addVessel('source', { volumeM3: 500e-9, maxVolumeM3: 1000e-9 });
        ft.addVessel('dest', { volumeM3: 0, maxVolumeM3: 1000e-9 });
        ft.primePlunger(op.strokeMm * 1e-3);
        ft.aspirate('source', op.strokeMm * 1e-3);
        const disp = ft.dispense('dest', op.strokeMm * 1e-3 + (op.blowout ? 0.004 : 0), { blowout: op.blowout });
        const deliveredUl = disp.deliveredM3 * 1e9;
        const pressureKpa = fluidResist * (op.rateUlS / 50.0); // Poiseuille dP = R_hyd * Q
        maxConservationErr = Math.max(maxConservationErr, ft.conservationErrorM3());
        pipetteSeries.push({
            t: idx * 0.1,
            value: dropPressure
                ? [deliveredUl + (noiseScale > 0 ? 0.15 * noiseScale * rng.gaussian() : 0)]
                : [
                    deliveredUl + (noiseScale > 0 ? 0.15 * noiseScale * rng.gaussian() : 0),
                    pressureKpa + (noiseScale > 0 ? 0.03 * noiseScale * rng.gaussian() : 0),
                ],
        });
    }

    // 3. Analytical balance deflection x = (m_tare + m_load) * g / k_bal
    const loadsG = protocol.balanceLoadsG ?? [0.0];
    const balanceSeries = loadsG.map((mG, idx) => {
        const deflMm = (((tareG + mG) * 1e-3) * 9.80665 / kBal) * 1000.0;
        return {
            t: idx * 0.1,
            value: deflMm + (noiseScale > 0 ? 0.004 * noiseScale * rng.gaussian() : 0),
        };
    });

    return { circuitSeries, pipetteSeries, balanceSeries, maxConservationErr };
}

function runBenchmarkE() {
    const t0 = performance.now();
    const PARAM_IDS = [
        'circuit.series_r_ohm',
        'circuit.led_vf_v',
        'pipette.meniscus_ul',
        'pipette.fluid_resistance',
        'balance.stiffness_n_m',
        'balance.tare_mass_g',
    ];
    const truth = {
        'circuit.series_r_ohm': 330.0,
        'circuit.led_vf_v': 2.05,
        'pipette.meniscus_ul': 3.4,
        'pipette.fluid_resistance': 1.85,
        'balance.stiffness_n_m': 420.0,
        'balance.tare_mass_g': 12.5,
    };
    const prior = {
        'circuit.series_r_ohm': 240.0,
        'circuit.led_vf_v': 1.65,
        'pipette.meniscus_ul': 1.8,
        'pipette.fluid_resistance': 1.15,
        'balance.stiffness_n_m': 300.0,
        'balance.tare_mass_g': 8.0,
    };
    const bounds = [
        [100.0, 1000.0],
        [1.1, 3.4],
        [0.2, 8.0],
        [0.3, 5.0],
        [150.0, 900.0],
        [2.0, 30.0],
    ];
    const priorStds = [140.0, 0.5, 2.0, 1.2, 160.0, 7.0];

    const registry = new PhysicalParameterRegistry(PARAM_IDS.map((id, i) => new ParameterSpec({
        id,
        path: id,
        domain: id.startsWith('circuit')
            ? PARAMETER_DOMAINS.ELECTRICAL
            : (id.startsWith('pipette') ? PARAMETER_DOMAINS.FLUID : PARAMETER_DOMAINS.STRUCTURAL_ELASTICITY),
        units: id.includes('ohm') ? 'Ohm' : (id.includes('vf') ? 'V' : (id.includes('stiffness') ? 'N/m' : '1')),
        value: prior[id],
        bounds: bounds[i],
        provenance: PROVENANCE_KINDS.ASSUMED,
        prior: { type: 'gaussian', mean: prior[id], std: priorStds[i] },
    })));

    // Passive: single supply voltage (5V), single blowout pipette run (hides meniscus!), empty balance pan (confounds k_bal & tare_g!)
    const passiveProto = {
        id: 'sci_passive_single_point',
        supplyVoltages: [5.0],
        pipetteRuns: [{ strokeMm: 10, blowout: true, rateUlS: 50 }],
        balanceLoadsG: [0.0],
    };
    const candidateSpecs = [
        {
            id: 'sci_redundant_single_point',
            family: 'controlled_load_stiffness',
            protocol: {
                id: 'sci_redundant_single_point',
                supplyVoltages: [5.0],
                pipetteRuns: [{ strokeMm: 12, blowout: true, rateUlS: 50 }],
                balanceLoadsG: [0.0],
            },
            cost: { timeS: 4.0, energyJ: 0.4, wearScore: 0.03, acquisitionCost: 1.0 },
        },
        {
            id: 'sci_active_multi_voltage_meniscus_calweight',
            family: 'controlled_load_stiffness',
            protocol: {
                id: 'sci_active_multi_voltage_meniscus_calweight',
                supplyVoltages: [3.3, 7.5, 9.0],
                pipetteRuns: [
                    { strokeMm: 10, blowout: false, rateUlS: 40 },
                    { strokeMm: 10, blowout: false, rateUlS: 120 },
                ],
                balanceLoadsG: [50.0, 100.0],
            },
            cost: { timeS: 5.0, energyJ: 0.6, wearScore: 0.04, acquisitionCost: 1.2 },
        },
    ];
    const heldOutProtos = [
        {
            id: 'sci_val_downstream_assay',
            supplyVoltages: [-5.0, 6.0, 12.0], // includes reverse polarity check!
            pipetteRuns: [{ strokeMm: 15, blowout: false, rateUlS: 80 }, { strokeMm: 8, blowout: true, rateUlS: 100 }],
            balanceLoadsG: [25.0, 75.0],
        },
        {
            id: 'sci_val_precision_check',
            supplyVoltages: [4.2, 8.4],
            pipetteRuns: [{ strokeMm: 12, blowout: false, rateUlS: 60 }],
            balanceLoadsG: [10.0, 150.0],
        },
    ];

    const makeObj = (protos, obsList, priorLam = 0.002) => {
        const terms = [];
        for (let i = 0; i < protos.length; i++) {
            const pid = protos[i].id;
            const obs = obsList[i];
            terms.push({
                id: `${pid}_circuit`,
                modality: MODALITIES.ELECTRICAL,
                weight: 1.0,
                evaluator: s => trajectoryResidual(s[pid].circuitSeries, obs.circuitSeries, { sigma: [0.15, 0.02] }),
            });
            terms.push({
                id: `${pid}_pipette`,
                modality: MODALITIES.FORCE_TORQUE,
                weight: 1.0,
                evaluator: s => trajectoryResidual(s[pid].pipetteSeries, obs.pipetteSeries, {
                    sigma: obs.pipetteSeries[0].value.length === 2 ? [0.25, 0.05] : 0.25,
                }),
            });
            terms.push({
                id: `${pid}_balance`,
                modality: MODALITIES.OBJECT_POSE,
                weight: 1.0,
                evaluator: s => trajectoryResidual(s[pid].balanceSeries, obs.balanceSeries, { sigma: 0.008 }),
            });
        }
        return new MultimodalObjective({ terms, registry, priorLambda: priorLam, normalizeByCount: false });
    };

    const runVariant = (noiseScale, dropPressure, seedBase) => {
        const obsP = simulateScientificEquipment(truth, passiveProto, { noiseScale, dropPressure, seed: seedBase });
        const simSet = (tMap, protos) => Object.fromEntries(protos.map(p => [p.id, simulateScientificEquipment(tMap, p, { dropPressure })]));

        const eng = new InversePhysicsEngine({ registry, seed: seedBase });
        const objP = makeObj([passiveProto], [obsP], 0.005);
        const fitP = eng.runBoundedLM({
            residualFn: (_v, tMap) => objP.evaluate(simSet(tMap, [passiveProto]), tMap).residualVector,
            paramIds: PARAM_IDS,
            initial: PARAM_IDS.map(id => prior[id]),
            bounds,
            maxIterations: 35,
            fdStep: 2e-3,
        });
        const objPData = makeObj([passiveProto], [obsP], 0.0);
        const JP = computeFiniteDiffJacobian(
            v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                return objPData.evaluate(simSet(tMap, [passiveProto]), tMap).residualVector;
            },
            fitP.bestVector,
            bounds,
            2e-3,
        );
        const priorPrec = registry.priorPrecisions(PARAM_IDS, fitP.bestParams);
        const identP = analyzeIdentifiability({ jacobian: JP, priorPrecisions: priorPrec, paramIds: PARAM_IDS, conditionThreshold: 1e4 });

        const planner = new ActiveSysIdPlanner({ coverageWeight: 0.0 });
        const cands = candidateSpecs.map(c => {
            const yFn = v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                const r = simulateScientificEquipment(tMap, c.protocol, { dropPressure });
                return [
                    ...r.circuitSeries.flatMap(s => [s.value[0] / 0.15, s.value[1] / 0.02]),
                    ...r.pipetteSeries.flatMap(s => s.value.length === 2 ? [s.value[0] / 0.25, s.value[1] / 0.05] : [s.value[0] / 0.25]),
                    ...r.balanceSeries.map(s => s.value / 0.008),
                ];
            };
            const Jc = computeFiniteDiffJacobian(yFn, fitP.bestVector, bounds, 2e-3);
            return { ...c, posteriorCov: identP.covariance, jacobian: Jc, noiseCov: new Array(Jc.length).fill(1.0), parameterNames: PARAM_IDS };
        });
        const plan = planner.rankCandidates(cands);
        const chosen = plan.best.candidate;

        const executor = new ExperimentExecutor();
        executor.registerRunner('simulated', exp => simulateScientificEquipment(truth, exp.protocol, { noiseScale, dropPressure, seed: seedBase + 99 }));
        const execRec = executor.execute({ mode: 'simulated', experiment: chosen });
        const obsA = execRec.result;

        const combProtos = [passiveProto, chosen.protocol];
        const combObs = [obsP, obsA];
        const objA = makeObj(combProtos, combObs, 0.005);
        const fitA = eng.runBoundedLM({
            residualFn: (_v, tMap) => objA.evaluate(simSet(tMap, combProtos), tMap).residualVector,
            paramIds: PARAM_IDS,
            initial: fitP.bestVector,
            bounds,
            maxIterations: 45,
            fdStep: 2e-3,
        });
        const objAData = makeObj(combProtos, combObs, 0.0);
        const JA = computeFiniteDiffJacobian(
            v => {
                const tMap = Object.fromEntries(PARAM_IDS.map((id, i) => [id, v[i]]));
                return objAData.evaluate(simSet(tMap, combProtos), tMap).residualVector;
            },
            fitA.bestVector,
            bounds,
            2e-3,
        );
        const identA = analyzeIdentifiability({ jacobian: JA, priorPrecisions: priorPrec, paramIds: PARAM_IDS, conditionThreshold: 1e4 });

        const valCases = heldOutProtos.map((p, idx) => ({
            id: p.id,
            excitation: p,
            observations: simulateScientificEquipment(truth, p, { noiseScale: noiseScale * 0.5, dropPressure: false, seed: seedBase + 800 + idx }),
        }));
        const trainCase = { id: passiveProto.id, excitation: passiveProto, observations: obsP };
        const evaluator = new IndependentEvaluator({
            trainingCases: [trainCase, { id: chosen.id, excitation: chosen.protocol, observations: obsA }],
            registry,
        });
        const evalFwd = (params, vc) => ({ [vc.id]: simulateScientificEquipment(params, vc.excitation, { dropPressure: false }) });
        const evalObj = vc => makeObj([vc.excitation], [vc.observations], 0.0);

        const antiLeak = verifyAntiLeakageGuard(evaluator, fitA.bestParams, trainCase, evalFwd, evalObj);
        const evalP = evaluator.evaluate({
            estimatedParams: fitP.bestParams,
            validationCases: valCases,
            forwardModel: evalFwd,
            objectiveFactory: evalObj,
            groundTruthParams: truth,
            identifiabilityReport: identP,
        });
        const evalA = evaluator.evaluate({
            estimatedParams: fitA.bestParams,
            validationCases: valCases,
            forwardModel: evalFwd,
            objectiveFactory: evalObj,
            groundTruthParams: truth,
            identifiabilityReport: identA,
        });

        const reverseLedOff = valCases[0].observations.circuitSeries[0].lit === false;
        const fluidVolConserved = valCases[0].observations.maxConservationErr < 1e-18;

        return {
            selected_experiment: plan.best.candidateId,
            selected_eig_nats: round6(plan.best.eigNats),
            redundant_eig_nats: round6(plan.ranked[plan.ranked.length - 1].eigNats),
            evidence_kind: execRec.evidenceKind,
            anti_leakage_refused: antiLeak.refused,
            downstream_checks: {
                reverse_polarity_led_stays_off: reverseLedOff,
                pipette_exact_volume_conservation: fluidVolConserved,
            },
            passive_only: {
                recovery: relativeErrorSummary(fitP.bestParams, truth),
                identifiability: summarizeIdentifiability(identP),
                held_out_loss: round6(evalP.heldOutPredictiveError.meanLoss),
            },
            active_eig: {
                recovery: relativeErrorSummary(fitA.bestParams, truth),
                identifiability: summarizeIdentifiability(identA),
                held_out_loss: round6(evalA.heldOutPredictiveError.meanLoss),
            },
            negative_results: [...evalP.negativeResults, ...evalA.negativeResults],
        };
    };

    const clean = runVariant(0.0, false, 900);
    const noisyIncomplete = runVariant(1.0, true, 1000);

    return {
        benchmark_id: 'scientific_industrial',
        suite_letter: 'E',
        name: 'Scientific Lab Equipment (Pipette FluidTransfer + Breadboard MNA + Balance)',
        evaluation_kind: 'synthetic_recovery',
        elapsed_ms: round6(performance.now() - t0),
        clean_variant: clean,
        noisy_incomplete_variant: noisyIncomplete,
        identifiability_warnings: [
            'Passive single-point blowout dispense leaves pipette.meniscus_ul strictly unidentified (blowout expels meniscus), and empty-pan balance reading confounds balance.stiffness_n_m with balance.tare_mass_g.',
            'Dropping the pipette differential pressure sensor in the noisy/incomplete variant leaves pipette.fluid_resistance strictly unidentifiable from volume readings alone (honest negative result).',
        ],
        negative_results: [
            ...clean.negative_results,
            {
                kind: 'missing_pressure_modality_non_identifiability',
                parameter: 'pipette.fluid_resistance',
                message: `Without pressure sensing, pipette.fluid_resistance is unidentifiable from delivered volume alone (active noisy/incomplete rel-RMSE=${noisyIncomplete.active_eig.recovery.relative_rmse} vs clean=${clean.active_eig.recovery.relative_rmse}).`,
            },
        ],
        empirical_calibration_protocol: {
            distinction_note: 'Results above are synthetic_recovery using FluidTransferModel & solveDcCircuit; empirical calibration requires physical bench measurements below.',
            sensors: ['4.5-digit bench DMM (current & node voltage)', '0.1 mg gravimetric analytical balance + NIST Class E2 calibration weights', 'Inline differential pressure transducer (0-10 kPa)'],
            safety_envelope: { max_force_n: 15.0, max_velocity_ms: 0.15, emergency_stop_required: true },
            steps: ['Sweep breadboard supply at 3.3, 5.0, 7.5, 9.0 V (current-limited < 30 mA)', 'Run gravimetric blowout and non-blowout pipette dispenses at 40 and 120 uL/s', 'Place 50 g and 100 g calibration weights on analytical balance and validate on unseen 25 g / 75 g assay'],
        },
    };
}

export async function runBenchmarkSuite(opts = {}) {
    await ensureRapier();
    const t0 = performance.now();
    const requested = Array.isArray(opts.benchmarks) && opts.benchmarks.length > 0
        ? new Set(opts.benchmarks)
        : null;

    const allRunners = [
        ['keyboard_mouse', runBenchmarkA],
        ['piano_acoustics', runBenchmarkB],
        ['articulated_cabinet_drawer', runBenchmarkC],
        ['robot_dynamics_vibration', runBenchmarkD],
        ['scientific_industrial', runBenchmarkE],
    ];

    const benchmarks = {};
    for (const [key, fn] of allRunners) {
        if (requested && !requested.has(key)) continue;
        benchmarks[key] = fn();
    }

    return sanitizeJson({
        evaluation_kind: 'synthetic_recovery',
        elapsed_ms: round6(performance.now() - t0),
        benchmark_count: Object.keys(benchmarks).length,
        benchmarks,
    });
}

// ===========================================================================
// 3. REAL-TO-SIM DEMO (MCAP Binary + LeRobot Episode + Visual/Collision Separation)
// ===========================================================================

export function runRealToSimDemo() {
    const t0 = performance.now();
    const rng = makeSeededRng(2026);

    // 1. Generate noisy 6-DoF drawer poses along [0, 1, 0] + MCAP binary round-trip
    const trueAxis = [0, 1, 0];
    const drawerPoses = [];
    for (let i = 0; i < 24; i++) {
        const s = (i / 23) * 0.28;
        drawerPoses.push({
            t: i * 0.05,
            position: [
                0.40 + 0.0008 * rng.gaussian(),
                0.10 + s + 0.0008 * rng.gaussian(),
                0.62 + 0.0008 * rng.gaussian(),
            ],
            rotation: [0, 0, 0, 1],
        });
    }

    const mcapBytes = encodeMcapBuffer({
        header: { profile: 'commandagi-real-to-sim-demo', library: 'ecw-bridge' },
        schemas: [{ id: 1, name: 'DrawerPose6DoF', encoding: 'jsonschema', data: '{"type":"object"}' }],
        channels: [{ id: 1, schemaId: 1, topic: '/objects/desk_drawer/pose', messageEncoding: 'json', metadata: { frame: 'world' } }],
        messages: drawerPoses.map((p, idx) => ({
            channelId: 1,
            sequence: idx,
            logTime: BigInt(Math.round(p.t * 1e9)),
            data: p,
        })),
    });
    const mcapParsed = parseMcapBuffer(mcapBytes);

    // 2. Import LeRobot v2 episode
    const lerobotRaw = {
        schema_version: 'lerobot-v2',
        episode_index: 7,
        task: 'open_desk_drawer_and_inspect_workspace',
        fps: 20,
        frames: drawerPoses.map((p, i) => ({
            frame_index: i,
            timestamp: p.t,
            'observation.state': [p.position[0], p.position[1], p.position[2], 0, 0, 0],
            action: [0, 0.012, 0, 0, 0, 0],
            camera_frames: { wrist_rgb: `frame_${String(i).padStart(4, '0')}.png` },
        })),
    };
    const lerobotImported = importLeRobotEpisode(lerobotRaw, { sourceUri: 'file://episodes/drawer_ep07.json' });

    // 3. Run 9-stage RealToSimPipeline with BOTH an articulated drawer AND an uncalibrated Gaussian splat prop
    const pipeline = new RealToSimPipeline({ defaultHz: 240 });
    const reconstructed = pipeline.reconstruct({
        sceneName: 'reconstructed-lab-desk',
        description: 'Reconstructed desk drawer + uncalibrated visual Gaussian splat prop',
        mcapBuffer: mcapBytes,
        lerobotEpisode: lerobotImported,
        cameraPoses: [
            { t: 0, position: [0.9, -0.5, 1.2], rotation: [0, 0, 0, 1] },
            { t: 0.5, position: [0.85, -0.45, 1.18], rotation: [0, 0, 0, 1] },
        ],
        objects: [
            {
                id: 'desk-cabinet',
                category: 'wood_cabinet',
                bodyType: 'fixed',
                at: [0.40, 0.0, 0.45],
                collisionGeometry: { shape: { type: 'box', hx: 0.25, hy: 0.22, hz: 0.30 }, isValidated: true },
                visualGeometry: { kind: 'mesh', assetRef: 'meshes/cabinet.glb', mechanicallyValidated: true },
                materialId: 'oak_wood',
                materialProvenance: 'measured',
            },
            {
                id: 'desk-drawer',
                category: 'wood_drawer',
                parentId: 'desk-cabinet',
                trajectory: mcapParsed.messages.map(m => m.decoded),
                collisionGeometry: { shape: { type: 'box', hx: 0.20, hy: 0.18, hz: 0.07 }, isValidated: true },
                visualGeometry: { kind: 'mesh', assetRef: 'meshes/drawer.glb', mechanicallyValidated: false },
                materialId: 'oak_wood',
                materialProvenance: 'assumed',
            },
            {
                id: 'plant-splat-prop',
                category: 'decorative_prop',
                bodyType: 'fixed',
                at: [-0.35, 0.25, 0.78],
                visualGeometry: {
                    kind: 'gaussian_splat',
                    assetRef: 'splats/desk_plant.ply',
                    splatCount: 145000,
                    bounds: { min: [-0.45, 0.15, 0.68], max: [-0.25, 0.35, 0.92] },
                    mechanicallyValidated: false,
                },
            },
        ],
    });

    const drawerObj = reconstructed.objects.find(o => o.id === 'desk-drawer');
    const splatObj = reconstructed.objects.find(o => o.id === 'plant-splat-prop');
    const infAxis = drawerObj.inferredSemantics.articulation.axis;
    const dotAxis = Math.abs(infAxis[0] * trueAxis[0] + infAxis[1] * trueAxis[1] + infAxis[2] * trueAxis[2]);
    const axisErrorDeg = (Math.acos(Math.min(1, dotAxis)) * 180) / Math.PI;

    return sanitizeJson({
        elapsed_ms: round6(performance.now() - t0),
        mcap: {
            byte_length: mcapBytes.length,
            magic_valid: mcapParsed.magicValid,
            schema_count: mcapParsed.schemas.length,
            channel_count: mcapParsed.channels.length,
            message_count: mcapParsed.messages.length,
        },
        lerobot: {
            format: lerobotImported.format,
            episode_index: lerobotImported.episodeIndex,
            frame_count: lerobotImported.frameCount,
            state_dim: lerobotImported.streams.state.dim,
            provenance_evidence_kind: lerobotImported.provenance.evidenceKind,
        },
        articulation_recovery: {
            inferred_type: drawerObj.inferredSemantics.articulation.type,
            inferred_axis: infAxis.map(round6),
            true_axis: trueAxis,
            axis_error_deg: round6(axisErrorDeg),
            inferred_travel_m: round6(drawerObj.inferredSemantics.articulation.travel),
            true_travel_m: 0.28,
            travel_error_m: round6(Math.abs(drawerObj.inferredSemantics.articulation.travel - 0.28)),
        },
        scene_validation: {
            scene_name: reconstructed.scene.name,
            body_count: reconstructed.scene.bodies.length,
            constraint_count: reconstructed.scene.constraints.length,
            physical_integrity_passed: Boolean(reconstructed.uncertaintyAudit.physicalIntegrityAudit.ok),
        },
        visual_collision_separation: {
            visual_only_warning: reconstructed.visualOnlyWarning,
            warning_count: reconstructed.uncertaintyAudit.visualCollisionIntegrityWarnings.length,
            warnings: reconstructed.uncertaintyAudit.visualCollisionIntegrityWarnings,
            splat_mechanically_validated: splatObj.visualGeometry.mechanicallyValidated,
            splat_collision_proxy_kind: splatObj.collisionGeometry.proxyKind,
            splat_collision_validated: splatObj.collisionGeometry.isValidated,
        },
        active_acquisition_proposals: {
            count: reconstructed.activeAcquisitionProposals.ranked.length,
            top_proposal: reconstructed.activeAcquisitionProposals.best
                ? {
                    id: reconstructed.activeAcquisitionProposals.best.candidateId,
                    family: reconstructed.activeAcquisitionProposals.best.family,
                    eig_nats: round6(reconstructed.activeAcquisitionProposals.best.eigNats),
                    eig_per_cost: round6(reconstructed.activeAcquisitionProposals.best.eigPerCost),
                }
                : null,
        },
    });
}

// ===========================================================================
// 4. UNIFIED PHYSICAL & DIGITAL TRANSITION SYSID DEMO
// ===========================================================================

export function runDigitalSysIdDemo() {
    const t0 = performance.now();
    const identifier = new TransitionSystemIdentifier({ physicalTolerance: 0.08 });

    // ---- A. ComputaCo-style Desktop GUI Oracle with Hidden Unsaved-Changes Error State ----
    const S_LOGIN = { screen: 'login', route: '/login', appFlags: { auth: false, dirty: false } };
    const S_DASH = { screen: 'dashboard', route: '/dashboard', appFlags: { auth: true, dirty: false } };
    const S_SETTINGS = { screen: 'settings', route: '/settings', appFlags: { auth: true, dirty: false } };
    const S_SETTINGS_DIRTY = { screen: 'settings', route: '/settings', appFlags: { auth: true, dirty: true } };
    const S_EXPORT_OK = { screen: 'export_done', route: '/export', appFlags: { auth: true, dirty: false } };
    const S_ERROR_MODAL = { screen: 'error_modal', route: '/settings#unsaved-error', appFlags: { auth: true, dirty: true, error: 'UNSAVED_CHANGES' } };

    const A_LOGIN = { type: 'submit', target: 'login_form' };
    const A_OPEN_SETTINGS = { type: 'click', target: 'btn_settings' };
    const A_EDIT_FIELD = { type: 'type', target: 'input_gain', text: '1.5' };
    const A_SAVE = { type: 'click', target: 'btn_save' };
    const A_EXPORT = { type: 'click', target: 'btn_export' };
    const A_DISMISS = { type: 'click', target: 'btn_dismiss_error' };

    const guiOracle = {
        _state: S_LOGIN,
        reset(init = S_LOGIN) {
            this._state = init ?? S_LOGIN;
            return this._state;
        },
        step(action) {
            const s = this._state;
            let next = s;
            if (s.screen === 'login' && action.target === 'login_form') next = S_DASH;
            else if (s.screen === 'dashboard' && action.target === 'btn_settings') next = S_SETTINGS;
            else if (s.screen === 'settings' && !s.appFlags.dirty && action.target === 'input_gain') next = S_SETTINGS_DIRTY;
            else if (s.screen === 'settings' && !s.appFlags.dirty && action.target === 'btn_export') next = S_EXPORT_OK;
            else if (s.screen === 'settings' && s.appFlags.dirty && action.target === 'btn_save') next = S_SETTINGS;
            else if (s.screen === 'settings' && s.appFlags.dirty && action.target === 'btn_export') next = S_ERROR_MODAL; // HIDDEN ERROR!
            else if (s.screen === 'error_modal' && action.target === 'btn_dismiss_error') next = S_SETTINGS_DIRTY;
            this._state = next;
            return { state: next, latencyMs: 12 };
        },
    };

    // Initial hypothesis model trained ONLY on clean happy-path traces (misses hidden dirty-export error!)
    const digitalModel = new DigitalAppTransitionModel({ name: 'computaco-workbench-app' });
    const trainTrace1 = [
        { fromState: S_LOGIN, action: A_LOGIN, toState: S_DASH, latencyMs: 15 },
        { fromState: S_DASH, action: A_OPEN_SETTINGS, toState: S_SETTINGS, latencyMs: 10 },
        { fromState: S_SETTINGS, action: A_EXPORT, toState: S_EXPORT_OK, latencyMs: 18 },
    ];
    const trainTrace2 = [
        { fromState: S_LOGIN, action: A_LOGIN, toState: S_DASH, latencyMs: 14 },
        { fromState: S_DASH, action: A_OPEN_SETTINGS, toState: S_SETTINGS, latencyMs: 11 },
        { fromState: S_SETTINGS, action: A_EDIT_FIELD, toState: S_SETTINGS_DIRTY, latencyMs: 8 },
        { fromState: S_SETTINGS_DIRTY, action: A_SAVE, toState: S_SETTINGS, latencyMs: 12 },
    ];
    digitalModel.observeTrace(trainTrace1);
    digitalModel.observeTrace(trainTrace2);

    // Explicitly register A_EXPORT as available on S_SETTINGS_DIRTY so active querying spots the unexplored edge
    digitalModel.registerState(S_SETTINGS_DIRTY, [A_SAVE, A_EXPORT]);

    const uncertaintyBefore = identifier.quantifyUncertainty(digitalModel);
    const activeQueries = identifier.proposeActiveQueries(digitalModel, [A_SAVE, A_EXPORT, A_EDIT_FIELD], {
        budget: 3,
        probeStates: [S_SETTINGS, S_SETTINGS_DIRTY],
    });

    // L*-style counterexample discovery against interactive GUI oracle -> discovers hidden S_ERROR_MODAL!
    const ceSearch = identifier.discoverCounterexamples(
        digitalModel,
        guiOracle,
        [
            { initialState: S_LOGIN, actions: [A_LOGIN, A_OPEN_SETTINGS, A_EDIT_FIELD, A_EXPORT] },
            { initialState: S_ERROR_MODAL, actions: [A_DISMISS] },
        ],
        { refine: true, minimize: true },
    );

    const uncertaintyAfter = identifier.quantifyUncertainty(digitalModel);

    // Synthesize executable behavioral contract
    const digitalContract = identifier.synthesizeBehavioralContract(digitalModel, {
        minObservations: 1,
        maxEntropy: 0.25,
        contractId: 'computaco-app-contract-v1',
    });

    // Held-out validation trace (distinct sequence not in training traces!)
    const heldOutDigitalTrace = [
        { fromState: S_DASH, action: A_OPEN_SETTINGS, toState: S_SETTINGS },
        { fromState: S_SETTINGS, action: A_EDIT_FIELD, toState: S_SETTINGS_DIRTY },
        { fromState: S_SETTINGS_DIRTY, action: A_EXPORT, toState: S_ERROR_MODAL },
        { fromState: S_ERROR_MODAL, action: A_DISMISS, toState: S_SETTINGS_DIRTY },
        { fromState: S_SETTINGS_DIRTY, action: A_SAVE, toState: S_SETTINGS },
        { fromState: S_SETTINGS, action: A_EXPORT, toState: S_EXPORT_OK },
    ];
    const contractCheck = verifyBehavioralContract(digitalContract, heldOutDigitalTrace);
    const digitalValidation = identifier.validateIndependently(digitalContract, [heldOutDigitalTrace]);

    // Verify anti-leakage refusal when re-submitting training trace!
    let digitalLeakageRefused = false;
    try {
        identifier.validateIndependently(digitalContract, [trainTrace1]);
    } catch (err) {
        digitalLeakageRefused = err.code === 'DATA_LEAKAGE_TRAINING_TRACE_REUSE';
    }

    // ---- B. Continuous Physical Transition Adapter & Strict Domain Separation ----
    const physStep = (state, action, params, dt) => {
        const [x, v] = state;
        const [u] = action;
        const a = (u - params.k * x - params.c * v) / params.m;
        const vNext = v + a * dt;
        return [x + vNext * dt, vNext];
    };
    const physAdapter = new PhysicalTransitionAdapter({
        name: 'linear-key-plunger',
        dt: 0.02,
        stateNames: ['x', 'v'],
        stateUnits: ['m', 'm/s'],
        actionNames: ['force'],
        actionUnits: ['N'],
        parameterUnits: { m: 'kg', k: 'N/m', c: 'N*s/m' },
        stepFn: physStep,
        ensemble: [
            { id: 'h0', params: { m: 0.1, k: 25.0, c: 0.8 }, weight: 0.25 },
            { id: 'h1', params: { m: 0.1, k: 40.0, c: 1.2 }, weight: 0.25 },
            { id: 'h2', params: { m: 0.1, k: 55.0, c: 1.6 }, weight: 0.25 },
            { id: 'h3', params: { m: 0.1, k: 70.0, c: 2.0 }, weight: 0.25 },
        ],
    });
    const truePhysParams = { m: 0.1, k: 40.0, c: 1.2 };
    const physTrainTrace = [];
    let sCur = [0.0, 0.0];
    for (let i = 0; i < 6; i++) {
        const act = [1.5];
        const sNext = physStep(sCur, act, truePhysParams, 0.02);
        physTrainTrace.push({ fromState: sCur, action: act, toState: sNext });
        sCur = sNext;
    }
    physAdapter.observeTrace(physTrainTrace);
    const physPosterior = physAdapter.getPosteriorSummary();

    const physHeldOutTrace = [];
    let sVal = [0.01, 0.0];
    for (let i = 0; i < 4; i++) {
        const act = [2.0];
        const sNext = physStep(sVal, act, truePhysParams, 0.02);
        physHeldOutTrace.push({ fromState: sVal, action: act, toState: sNext });
        sVal = sNext;
    }
    const physValidation = identifier.validateIndependently(physAdapter, [physHeldOutTrace]);

    // Verify strict domain separation (reject cross-domain states!)
    let digitalRejectedVector = false;
    try { digitalModel.stateKey([0.1, 0.2]); } catch { digitalRejectedVector = true; }
    let physicalRejectedGui = false;
    try { physAdapter.stateKey(S_LOGIN); } catch { physicalRejectedGui = true; }

    // ---- C. Coupled Physical-Digital Bridge ----
    const coupled = new CoupledPhysicalDigitalBridge({
        physical: physAdapter,
        digital: digitalModel,
        bridgeFn: (physOut, digState) => {
            const xEnd = Array.isArray(physOut.toState) ? physOut.toState[0] : 0;
            if (xEnd >= 0.005 && digState.screen === 'settings' && digState.appFlags?.dirty) {
                return A_EXPORT;
            }
            return null;
        },
    });
    const coupledPred = coupled.predict(
        { physical: [0.004, 0.2], digital: S_SETTINGS_DIRTY },
        { physical: [2.0] },
    );

    return sanitizeJson({
        elapsed_ms: round6(performance.now() - t0),
        digital_sysid: {
            uncertainty_before: {
                mean_epistemic: uncertaintyBefore.meanEpistemicUncertainty,
                unexplored_edges: uncertaintyBefore.unexploredEdgeCount,
            },
            active_queries_proposed: activeQueries.proposals.length,
            top_query_rationale: activeQueries.proposals[0]?.rationale ?? null,
            counterexamples_found: ceSearch.counterexamples.length,
            hidden_error_discovered: ceSearch.counterexamples.some(c => c.observed?.screen === 'error_modal'),
            uncertainty_after: {
                mean_epistemic: uncertaintyAfter.meanEpistemicUncertainty,
                unexplored_edges: uncertaintyAfter.unexploredEdgeCount,
            },
            contract_id: digitalContract.contractId,
            contract_rule_count: digitalContract.rules.length,
            contract_digest: digitalContract.contractDigest,
            contract_verification_passed: contractCheck.passed,
            independent_validation: {
                passed: digitalValidation.passed,
                accuracy: digitalValidation.accuracy,
                coverage: digitalValidation.coverage,
                calibration_error: digitalValidation.calibrationError,
                leakage_checked: digitalValidation.leakageChecked,
            },
            anti_leakage_refused: digitalLeakageRefused,
        },
        physical_sysid: {
            posterior_mean: physPosterior.mean,
            posterior_std: physPosterior.std,
            truth_params: truePhysParams,
            independent_validation_passed: physValidation.passed,
            independent_physical_rmse: physValidation.physicalRmse,
        },
        coupled_bridge: {
            domain: coupled.domain,
            induced_digital_action: coupledPred.inducedDigitalAction,
            predicted_digital_screen: coupledPred.mostLikely?.toState?.digital?.screen ?? null,
        },
        domain_separation: {
            digital_rejected_numeric_vector: digitalRejectedVector,
            physical_rejected_gui_state: physicalRejectedGui,
        },
    });
}

// ===========================================================================
// 5. COUPLING GRAPH AUDIT, GENERALIZED FEM EIGENMODES & MODAL PASSIVITY
// ===========================================================================

export function runCouplingAndFemAudit() {
    const t0 = performance.now();

    // 1. Authoritative multiphysics coupling graph audit
    const graphAudit = auditCouplingGraph(SUBSYSTEM_COUPLING_GRAPH);

    // 2. Euler-Bernoulli steel cantilever beam FEM vs exact analytical beamModes (< 0.5%)
    const L = 0.50;
    const W = 0.04;
    const H = 0.01;
    const E = 200e9;
    const rho = 7850;
    const beamFem = buildBeamMeshMatrices({
        length: L,
        width: W,
        height: H,
        segments: 12,
        youngsModulus: E,
        density: rho,
        boundary: 'cantilever',
    });
    const beamEig = solveGeneralizedEigenmodes({
        K: beamFem.K,
        M: beamFem.M,
        numModes: 4,
        dampingAlpha: 1.0,
        dampingBeta: 2e-6,
    });
    const exactBeam = beamModes({
        length: L,
        area: W * H,
        inertia: (W * Math.pow(H, 3)) / 12.0,
        density: rho,
        youngsModulus: E,
        nModes: 4,
        boundary: 'cantilever',
    });
    const beamModeComparisons = [];
    let beamMaxRelErr = 0;
    for (let i = 0; i < 3; i++) {
        const fFem = beamEig.frequenciesHz[i];
        const fExact = exactBeam[i].freq;
        const relErr = Math.abs(fFem - fExact) / fExact;
        if (relErr > beamMaxRelErr) beamMaxRelErr = relErr;
        beamModeComparisons.push({
            mode: i + 1,
            fem_hz: round6(fFem),
            analytical_hz: round6(fExact),
            rel_error_pct: round6(relErr * 100),
        });
    }

    // 3a. 3D Tetrahedral FEM longitudinal bar analytical accuracy (< 0.5%)
    const tetBarMesh = generateBoxTetMesh({ length: 0.5, width: 0.04, height: 0.04, nx: 12, ny: 1, nz: 1 });
    const fixedBarDofs = [];
    for (let v = 0; v < tetBarMesh.vertices.length; v++) {
        if (tetBarMesh.vertices[v][0] === 0) fixedBarDofs.push(3 * v, 3 * v + 1, 3 * v + 2);
        else fixedBarDofs.push(3 * v + 1, 3 * v + 2);
    }
    const tetBarFem = buildTetMeshMatrices({
        vertices: tetBarMesh.vertices,
        tets: tetBarMesh.tets,
        youngsModulus: E,
        poissonRatio: 0.0,
        density: rho,
        fixedDofs: fixedBarDofs,
    });
    const tetBarEig = solveGeneralizedEigenmodes({ K: tetBarFem.K, M: tetBarFem.M, numModes: 3 });
    const fTetExact1 = (1.0 / (4.0 * 0.5)) * Math.sqrt(E / rho);
    const tetBarRelErr = Math.abs(tetBarEig.frequenciesHz[0] - fTetExact1) / fTetExact1;

    // 3b. 3D Tetrahedral clamped cantilever prism (full 3D elasticity nu=0.3)
    const tetBoxMesh = generateBoxTetMesh({ length: 0.4, width: 0.06, height: 0.04, nx: 5, ny: 2, nz: 2 });
    const tetBoxFem = buildTetMeshMatrices({
        vertices: tetBoxMesh.vertices,
        tets: tetBoxMesh.tets,
        youngsModulus: E,
        poissonRatio: 0.3,
        density: rho,
        fixedVertexIndices: tetBoxMesh.fixedRootIndices,
    });
    const tetBoxEig = solveGeneralizedEigenmodes({ K: tetBoxFem.K, M: tetBoxFem.M, numModes: 6, modalDampingRatio: 0.004 });

    // 4. Modal passivity & energy conservation verification
    const undampedModel = new GeneralizedModalElastodynamics({
        omegas: beamEig.omegas,
        modeShapes: beamEig.modeShapes,
        dampingRatios: new Float64Array(beamEig.nModes),
        freeDofs: beamFem.freeDofs,
        totalDofs: beamFem.totalDofs,
        dofsPerNode: 2,
        integrator: 'exact_exponential',
    });
    undampedModel.setModalState(0, 1e-4, 0.05);
    const undampedPassivity = verifyModalPassivity(undampedModel, { dt: 1 / 240, steps: 300 });

    const dampedModel = new GeneralizedModalElastodynamics({
        omegas: tetBoxEig.omegas,
        modeShapes: tetBoxEig.modeShapes,
        dampingRatios: tetBoxEig.dampingRatios,
        freeDofs: tetBoxFem.freeDofs,
        totalDofs: tetBoxFem.totalDofs,
        dofsPerNode: 3,
        integrator: 'newmark_trapezoidal',
    });
    const dampedPassivity = verifyModalPassivity(dampedModel, {
        forceSchedule: (_k, t) => {
            const f = new Float64Array(tetBoxFem.nFree);
            f[tetBoxFem.nFree - 1] = 25.0 * Math.sin(2.0 * Math.PI * 180.0 * t);
            return f;
        },
        dt: 1 / 240,
        steps: 240,
    });

    return sanitizeJson({
        elapsed_ms: round6(performance.now() - t0),
        coupling_graph_audit: graphAudit,
        beam_fem: {
            segments: 12,
            n_free_dofs: beamFem.nFree,
            converged: beamEig.converged,
            orthogonality_error_m: beamEig.orthogonalityErrorM,
            eigen_residual_max: beamEig.eigenResidualMax,
            max_rel_error_pct: round6(beamMaxRelErr * 100),
            modes: beamModeComparisons,
        },
        tet_3d_fem: {
            longitudinal_bar: {
                n_tets: tetBarFem.nTets,
                fem_mode1_hz: round6(tetBarEig.frequenciesHz[0]),
                analytical_mode1_hz: round6(fTetExact1),
                rel_error_pct: round6(tetBarRelErr * 100),
                orthogonality_error_m: tetBarEig.orthogonalityErrorM,
                eigen_residual_max: tetBarEig.eigenResidualMax,
            },
            cantilever_prism_3d: {
                n_tets: tetBoxFem.nTets,
                n_free_dofs: tetBoxFem.nFree,
                volume_rel_error: Math.abs(tetBoxFem.totalVolume - 0.4 * 0.06 * 0.04) / (0.4 * 0.06 * 0.04),
                orthogonality_error_m: tetBoxEig.orthogonalityErrorM,
                eigen_residual_max: tetBoxEig.eigenResidualMax,
                mode_frequencies_hz: Array.from(tetBoxEig.frequenciesHz, round6),
                physical_bending_order_ok: tetBoxEig.frequenciesHz[1] > tetBoxEig.frequenciesHz[0] * 1.1,
            },
        },
        modal_passivity: {
            undamped_energy_conservation: {
                passed: undampedPassivity.passed,
                max_relative_energy_drift: undampedPassivity.maxRelativeEnergyDrift,
                max_violation_j: undampedPassivity.maxViolationJ,
            },
            damped_forced_newmark_passivity: {
                passed: dampedPassivity.passed,
                total_external_work_j: dampedPassivity.totalExternalWorkJ,
                total_dissipated_j: dampedPassivity.totalDissipatedJ,
                max_violation_j: dampedPassivity.maxViolationJ,
                net_balance_error_j: dampedPassivity.netEnergyBalanceErrorJ,
            },
        },
    });
}

// ===========================================================================
// 6. PHYSICAL SAFETY AUTHORIZATION GATE VERIFICATION
// ===========================================================================

export function runSafetyGateCheck() {
    const executor = new ExperimentExecutor();
    const candidates = proposeStandardExperiments('controlled_load_stiffness', {
        targetId: 'carriage',
        targetPosition: [0.2, 0.0, 0.5],
        loadLevelsN: [12.0, 45.0],
    });
    const safeExp = candidates.find(c => c.parameters.loadN === 12.0);
    const overForceExp = candidates.find(c => c.parameters.loadN === 45.0);

    const expectRefused = fn => {
        try {
            fn();
            return { refused: false, error: null };
        } catch (err) {
            return { refused: true, error: err.message };
        }
    };

    const validEnvelope = {
        emergencyStopVerified: true,
        maxForceN: 25.0,
        maxVelocityMs: 0.5,
        workspaceBounds: { min: [-0.5, -0.5, 0.0], max: [0.5, 0.5, 1.0] },
    };

    const noAuth = expectRefused(() => executor.execute({ mode: 'physical_device', experiment: safeExp }));
    const noEstop = expectRefused(() => executor.execute({
        mode: 'physical_device',
        experiment: safeExp,
        authorization: {
            authorizationToken: 'op-token-123',
            authorizedBy: 'person:safety-officer',
            safetyEnvelope: { ...validEnvelope, emergencyStopVerified: false },
        },
    }));
    const overForce = expectRefused(() => executor.execute({
        mode: 'physical_device',
        experiment: overForceExp,
        authorization: {
            authorizationToken: 'op-token-123',
            authorizedBy: 'person:safety-officer',
            safetyEnvelope: validEnvelope,
        },
    }));
    const outOfWorkspace = expectRefused(() => executor.execute({
        mode: 'physical_device',
        experiment: { ...safeExp, safetyMetrics: { ...safeExp.safetyMetrics, targetPosition: [2.0, 0.0, 0.5] } },
        authorization: {
            authorizationToken: 'op-token-123',
            authorizedBy: 'person:safety-officer',
            safetyEnvelope: validEnvelope,
        },
    }));

    const authorizedExec = executor.execute({
        mode: 'physical_device',
        experiment: safeExp,
        authorization: {
            authorizationToken: 'op-token-verified-2026',
            authorizedBy: 'person:safety-officer',
            safetyEnvelope: validEnvelope,
        },
    });
    const simulatedExec = executor.execute({ mode: 'simulated', experiment: safeExp });

    return sanitizeJson({
        refused_missing_authorization: noAuth,
        refused_unverified_estop: noEstop,
        refused_force_exceeded: overForce,
        refused_workspace_violation: outOfWorkspace,
        authorized_physical_execution: {
            status: authorizedExec.status,
            evidence_kind: authorizedExec.evidenceKind,
            safety_verified: authorizedExec.provenance.safetyVerified,
            authorized_by: authorizedExec.provenance.authorizedBy,
        },
        simulated_execution: {
            status: simulatedExec.status,
            evidence_kind: simulatedExec.evidenceKind,
            is_synthetic: simulatedExec.provenance.isSynthetic,
            is_empirical: simulatedExec.provenance.isEmpirical,
        },
    });
}

// ===========================================================================
// Dispatcher & CLI / JSON-RPC Entrypoint
// ===========================================================================

async function dispatchCommand(cmd, payload = {}) {
    switch (cmd) {
        case 'ping':
            return { pong: true, protocol: 'commandagi-inverse-bridge-v1' };
        case 'vertical_slice':
            return await runVerticalSlice(payload);
        case 'benchmark_suite':
            return await runBenchmarkSuite(payload);
        case 'real_to_sim_demo':
            return runRealToSimDemo(payload);
        case 'digital_sysid_demo':
            return runDigitalSysIdDemo(payload);
        case 'coupling_and_fem_audit':
            return runCouplingAndFemAudit(payload);
        case 'safety_gate_check':
            return runSafetyGateCheck(payload);
        default:
            throw new Error(`Unknown inverse_bridge command "${cmd}"`);
    }
}

async function main() {
    const argv = process.argv.slice(2);
    const cmdIdx = argv.indexOf('--cmd');

    // One-shot CLI mode
    if (cmdIdx !== -1) {
        const cmd = argv[cmdIdx + 1];
        const payIdx = argv.indexOf('--payload');
        const payload = payIdx !== -1 && argv[payIdx + 1] ? JSON.parse(argv[payIdx + 1]) : {};
        try {
            const result = await dispatchCommand(cmd, payload);
            process.stdout.write(JSON.stringify({ ok: true, result }) + '\n');
            process.exit(0);
        } catch (err) {
            process.stdout.write(JSON.stringify({ ok: false, error: err?.message ?? String(err) }) + '\n');
            process.exit(1);
        }
    }

    // Persistent newline-delimited JSON-RPC mode (matches sim_client.py conventions)
    await ensureRapier();
    process.stdout.write(JSON.stringify({ ready: true, protocol: 'commandagi-inverse-bridge-v1' }) + '\n');

    const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
    for await (const line of rl) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        let req;
        try {
            req = JSON.parse(trimmed);
        } catch (err) {
            process.stdout.write(JSON.stringify({ ok: false, error: `Invalid JSON: ${err.message}` }) + '\n');
            continue;
        }
        if (req.cmd === 'close') {
            process.stdout.write(JSON.stringify({ ok: true, closed: true }) + '\n');
            process.exit(0);
        }
        try {
            const result = await dispatchCommand(req.cmd, req.payload ?? req);
            process.stdout.write(JSON.stringify({ ok: true, result }) + '\n');
        } catch (err) {
            process.stdout.write(JSON.stringify({ ok: false, error: err?.message ?? String(err) }) + '\n');
        }
    }
}

const isDirectRun = process.argv[1] && new URL(`file://${process.argv[1]}`).href === import.meta.url;
if (isDirectRun) {
    main();
}
