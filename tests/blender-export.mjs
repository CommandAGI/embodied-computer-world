import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { exportBlender } from '../scripts/film/blender.mjs';

test('dressed live meshes and monitor round-trip as aligned Blender frame buffers', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'worldsim-blender-'));
  try {
    const file = join(dir, 'office');
    const rgb = (t) => Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9, t, t, t]);
    const input = (t) => ({ screen_w: 2, screen_h: 2, screen_rgb_b64: rgb(t).toString('base64') });
    const meta = await exportBlender(file, 'office-2026', 2, 'hall_cam', input);
    const bin = readFileSync(file + '.sim.bin');
    assert.deepEqual(meta, JSON.parse(readFileSync(file + '.sim.json', 'utf8')));
    assert.equal(meta.people.length, 8);
    assert(Math.abs(meta.times[1] - meta.times[0] - 0.05) < 1e-6);
    const { screen } = meta.environment.find((p) => p.screen);
    assert.deepEqual(bin.subarray(screen.offset, screen.offset + 24), Buffer.concat([rgb(0), rgb(1)]));
    for (const person of meta.people) {
      const skin = person.parts.find((p) => p.name === 'skin');
      const garment = person.parts.find((p) => p.name.startsWith('outfit:'));
      for (const part of [skin, garment]) {
        const { numVerts, numTris, frames, normals, colors } = part;
        assert.equal(numVerts, numTris * 3);
        assert.equal(normals.offset - frames.offset, 24 * numVerts);
        assert.equal(colors.offset - normals.offset, 24 * numVerts);
        const coords = new Float32Array(bin.buffer, bin.byteOffset + frames.offset, numVerts * 6);
        assert(coords.every((x) => Number.isFinite(x) && Math.abs(x) < 30));
        assert(coords.subarray(0, numVerts * 3).some((x, i) => x !== coords[i + numVerts * 3]));
      }
    }
    assert(meta.environment.some((m) => m.fixed));
    await assert.rejects(exportBlender(file), /new output prefix/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
