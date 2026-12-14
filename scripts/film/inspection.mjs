// Capture a measured pick-aisle inspection, including a contact receipt.
// node scripts/film/inspection.mjs preview_frames/astra/inspection [control_ticks]
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { CommandAGISimSession } from '../../sim_host/commandagi_sim_host.mjs';
import { capture } from './capture.mjs';

const [out, steps = '80'] = process.argv.slice(2);
assert(out && Number.isInteger(+steps) && +steps > 0);
await RAPIER.init();
const session = new CommandAGISimSession();
try {
  await session.init({
    headless: true,
    env_preset: 'logistics-hall',
    seed: 872,
    control_hz: 20,
    audio_rate: 24000,
    include_humans: true,
  });
  const { engine, liveBodies, organicRuntime } = session;
  assert(session.physicalIntegrity.ok, JSON.stringify(session.physicalIntegrity.violations.slice(0, 3)));
  assert.equal(liveBodies.size, 24);
  for (let i = 0; i < +steps; i++) {
    const { causality_report: r } = await session.step({ action: [], skip_render: true });
    assert(r.ok && !Object.keys(r.unattributed).length);
  }
  const workers = {};
  for (const [id, b] of liveBodies) {
    const { action, attentionPoint } = organicRuntime.agents.get(id).mind.lastIntention;
    const hands = b.segments.filter((s) => s.id.includes('-hand-'));
    const distance = hands.map(({ rb }) => {
      const { x, y, z } = rb.translation();
      return attentionPoint
        ? Math.hypot(x - attentionPoint[0], y - attentionPoint[1], z - attentionPoint[2])
        : null;
    });
    workers[id] = {
      action,
      handCentreDistancesM: distance,
      footN: b.telemetry.supportN,
      contacts: b.telemetry.contactWrenches.filter((w) => w.body.includes('-hand-')).map((w) => w.other),
    };
  }
  // Count actual solver impulses on the matching rack rather than inferring
  // support from the positions of the tote or its parent mesh.
  const stock = {};
  for (const [id, { rb }] of engine.bodies) {
    const m = /^(?:tote|reserve)-(\d+)-(\d+)/.exec(id);
    if (!m) continue;
    const shelf = engine.bodies.get('rack-' + m[1] + '-' + m[2]).rb;
    let points = 0;
    engine.world.contactPair(shelf.raw.collider(0), rb.raw.collider(0), (manifold) => {
      if (Math.abs(manifold.normal().z) < 0.9) return;
      for (let i = 0; i < manifold.numContacts(); i++) if (manifold.contactImpulse(i) > 0) points++;
    });
    stock[id] = { points, heightM: rb.translation().z };
  }
  const loaded = Object.values(stock).filter((s) => s.points > 0).length;
  assert.equal(Object.keys(stock).length, 64);
  assert.equal(loaded, 64);
  const view = capture(session, out + '.bin', 'hall_cam');
  const report = { steps: +steps, seed: 872, view, workers, loaded, stock };
  writeFileSync(out + '.json', JSON.stringify(report, null, 2) + '\n');
  console.log({ loaded, triangles: view.triangles, workers: Object.keys(workers).length });
  for (const [id, s] of Object.entries(workers)) if (id.startsWith('picker-')) console.log(id, s);
} finally {
  await session.close();
}
