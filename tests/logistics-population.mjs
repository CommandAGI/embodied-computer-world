import assert from 'node:assert/strict';
import test from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildWorkplaceEnvironment } from '../sim_host/flagship.mjs';
import { CommandAGISimSession } from '../sim_host/commandagi_sim_host.mjs';
import { auditPhysicalIntegrity } from '../core/packages/domain/world/physical-integrity-audit.js';
const preset = 'logistics-hall';
test('pre-shift inspection keeps the full catalog crew, six unloaded trucks and every shelf', () => {
  const s = buildWorkplaceEnvironment({ preset, includeHumans: true });
  assert.deepEqual(auditPhysicalIntegrity(s).violations, []);
  const ids = new Set(s.bodies.map((b) => b.id));
  assert.equal(ids.size, s.bodies.length);
  assert.equal(s.humans.length, 24);
  assert.equal(s.humanAgents.length, 24);
  assert.equal(s.humanPolicies.length, 0);
  for (const a of s.humanAgents) {
    assert(!a.routine && a.goals.length);
    assert(
      a.goals.every((g) => !g.targetId || ids.has(g.targetId)),
      a.id,
    );
    assert(a.at.every(Number.isFinite));
  }
  assert.equal(s.bodies.filter((b) => /^forklift-\d+-chassis$/.test(b.id)).length, 6);
  assert(!ids.has('staged-load'));
  const totes = s.bodies.filter((b) => /^(tote|reserve)-/.test(b.id));
  assert.equal(totes.length, 64);
  for (const t of totes) {
    const deck = s.bodies.find(
      (b) =>
        b.id.startsWith('rack-') &&
        Math.abs(b.at[0] - t.at[0]) + t.shape.hy <= b.shape.hx &&
        Math.abs(b.at[1] - t.at[1]) + t.shape.hx <= b.shape.hy &&
        Math.abs(t.at[2] - t.shape.hz - b.at[2] - b.shape.hz) < 1e-6,
    );
    assert(deck, t.id);
    assert(s.cadBodyLooks.get(t.id)?.length);
  }
  const empty = buildWorkplaceEnvironment({ preset, includeHumans: false });
  assert.equal(empty.humans.length, 0);
  assert.equal(empty.humanAgents.length, 0);
});

test('all 24 floor workers step with an autonomous mind, live garments and a muscle coordinator', async () => {
  await RAPIER.init();
  const s = new CommandAGISimSession();
  try {
    await s.init({
      env_preset: preset,
      include_humans: true,
      headless: true,
      seed: 872,
      control_hz: 20,
      audio_rate: 24000,
    });
    assert(s.physicalIntegrity.ok, JSON.stringify(s.physicalIntegrity.violations.slice(0, 2)));
    assert.equal(s.liveBodies.size, 24);
    const [x, y] = s.liveBodies.get('picker-2').skin.at;
    s.organicRuntime.setTask('picker-2', { kind: 'reach', targetPos: [x - 0.14, y + 0.56, 1.12] });
    for (let i = 0; i < 5; i++) {
      const result = await s.step({ action: [], skip_render: true });
      assert(result.causality_report.ok);
      assert.deepEqual(result.causality_report.unattributed, {});
    }
    const feedback = s.liveBodies.get('picker-2').control.reach;
    assert(Number.isFinite(feedback?.centreDistanceM));
    assert(Number.isFinite(feedback.contactN));
    for (const [id, b] of s.liveBodies) {
      assert(s.massCoordinators.has(id));
      assert(s.organicRuntime.agents.get(id).mind.lastIntention.action);
      assert(b.visual.tissueStateWelded.every(Number.isFinite));
      assert(
        s.skinnedLooks.find((x) => x.unit === id).meshes.some((m) => m.name.startsWith('outfit:')),
        id,
      );
      assert(b.telemetry.supportN > 0, id);
    }
  } finally {
    await s.close();
  }
});
