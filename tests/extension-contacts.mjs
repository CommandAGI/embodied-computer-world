import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { SimEngine } from '../core/packages/runtime/adapters/sim-engine.js';
import { buildWorkplaceEnvironment } from '../core/packages/domain/world/workplace-suite.js';
import { createDomainMechanisms } from '../core/packages/domain/world/interactive-mechanisms.js';
import { ContactAudio } from '../core/packages/domain/world/contact-audio.js';
import { membraneModes } from '../core/packages/domain/world/modal-acoustics.js';

await RAPIER.init();
const hz = 240;

function world(preset, initialize = () => {}) {
    const ws = buildWorkplaceEnvironment({preset, dustParticleCount: 0, includeHumans: false});
    const {bodies, constraints, contacts} = ws;
    assert.ok(ws.grounding.ok);
    initialize(id => bodies.find(b => b.id === id));
    const engine = new SimEngine({
        name: preset, hz, record_hz: 60, gravity: [0,0,-9.81],
        contact_hz: 120, bodies, constraints, contacts,
    }, {rapier: RAPIER});
    const suite = createDomainMechanisms(preset, ws.interactiveSpec);
    const audio = new ContactAudio(bodies, ws.keys, {seed: 42, sampleRate: 48000});
    const peak = new Map();
    function step(count) {
        for (let i=0; i<count; i++) {
            engine.step();
            const bodyMap = new Map(), contactForces = new Map();
            for (const id of ['oil-brush','drum-mallet','nvme-sled','nvme-sled-spare']) {
                const rb = engine.bodies.get(id)?.rb;
                if (rb) bodyMap.set(id, {pos: rb.translation(), quat: rb.rotation()});
            }
            for (const {spec,state} of engine.contacts) {
                if (!spec.report) continue;
                peak.set(spec.id, Math.max(peak.get(spec.id) ?? 0, state[1]));
                contactForces.set(spec.id, state[1]);
            }
            if (suite.drum) audio.contacts(engine.contacts,1/hz);
            suite.step({bodyMap,contactForces},1/hz,false);
        }
    }
    return {suite, step, audio, peak, engine};
}

test('reset is silent and blank with one seated carrier', () => {
    for (const preset of ['piano_conservatory','creative_studio','datacenter_noc']) {
        const {step,suite} = world(preset);
        step(120);
        if (suite.drum) assert.ok(suite.drum.getState().heads.every(head => head.hits===0));
        if (suite.painting) assert.equal(suite.painting.getState().strokeSteps,0);
        if (suite.nvme) {
            assert.equal(suite.nvme.connected,'nvme-sled');
            assert.equal(suite.nvme.disconnects,0);
        }
    }
});

test('each falling mallet impact excites the corresponding membrane spectrum', () => {
    for (const suffix of ['', '-tom']) {
        const id = 'drum-head'+suffix;
        const {suite, step, audio, engine} = world('piano_conservatory', body => {
            const [x,y,z] = body(id).at;
            body('drum-mallet').at = [x,y,z+.083];
            body('mallet-grip').at = [x,y-.14,z+.083];
        });
        step(36);
        const head = suite.drum.getState().heads[Number(Boolean(suffix))];
        assert.ok(head.hits > 0 && head.impulseNs > .001);
        const expected = membraneModes({radius:engine.bodies.get(id).spec.shape.r,tension:1450,arealDensity:.32});
        const source = audio.engine.bodies.get(id);
        assert.ok(source);
        assert.equal(source.resonators[0].freq,expected[0].freq);
        const samples = audio.engine.renderBlock(2048);
        assert.ok(samples.left.some(s => Math.abs(s) > 1e-7));
    }
});

test('a brush strike marks only with canvas contact at the bristles', () => {
    for (const backwards of [false,true]) {
        const {suite, step, peak} = world('creative_studio', body => {
            const brush = body('oil-brush');
            brush.at = [.55,.47,1.05];
            brush.vel = [.15,.65,0];
            if (backwards) brush.rot = [0,0,1,0];
        });
        const blank = suite.painting.renderPageRgb();
        step(20);
        assert.ok(peak.get('oil-on-canvas') > .02);
        const state = suite.painting.getState();
        assert.equal(state.depositedMassUg > 0,!backwards);
        assert.equal(state.brushMl < .11,!backwards);
        const rgb = suite.painting.renderPageRgb();
        assert.equal(blank.some((v,i) => v!==rgb[i]),!backwards);
    }
});

test('dipping bristles into blue oil transfers finite pigment without marking the canvas', () => {
    const {suite, step, peak} = world('creative_studio', body => {
        const brush = body('oil-brush');
        brush.at = [.628,.28,.864];
        brush.rot = [-Math.SQRT1_2,0,0,Math.SQRT1_2];
    });
    step(32);
    const state = suite.painting.getState();
    assert.ok(peak.get('oil-on-palette') > .02);
    assert.ok(state.pigmentRgb[2]>34);
    assert.ok(Math.abs(state.brushMl+state.paletteMl[2]-2.11)<1e-8);
    assert.equal(state.depositedMassUg,0);
});

test('the mounted drive can slide free and a spare seats against the backplane', () => {
    const parts = ['', '-drive', '-handle'];
    const extraction = world('datacenter_noc', body => {
        for (const part of parts) body('nvme-sled'+part).vel = [0,-1.5,0];
    });
    extraction.step(25);
    assert.equal(extraction.suite.nvme.connected,null);
    assert.equal(extraction.suite.nvme.disconnects,1);
    assert.ok(extraction.engine.bodies.get('nvme-sled').rb.translation().y < .87);

    // Start an independent insertion trial with the original parked on
    // the shelf and the spare resting partway along the open rails.
    const {step,suite,peak} = world('datacenter_noc', body => {
        for (const part of parts) {
            const original = body('nvme-sled'+part);
            const spare = body('nvme-sled-spare'+part);
            [original.at[0], spare.at[0]] = [spare.at[0], original.at[0]];
            spare.at[1] -= .025;
            spare.vel = [0,.6,0];
        }
    });
    step(4);
    assert.equal(suite.nvme.connected,null);
    step(30);
    assert.equal(suite.nvme.connected,'nvme-sled-spare');
    assert.ok(peak.get('spare-on-backplane') > 0);
    assert.equal(suite.nvme.insertions,1);
});
