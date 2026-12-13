import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { polyHaven } from '../sim_host/polyhaven.mjs';

test('opt-in asset download, checksum, sidecar packing, and offline cache reuse', async t => {
  const cache = await mkdtemp(path.join(tmpdir(), 'ecw-asset-test-'));
  t.after(() => rm(cache, { recursive: true, force: true }));
  const responses = new Map();
  function fixture(name, data) {
    const url = 'https://dl.polyhaven.org/' + name;
    responses.set(url, data);
    return { url, md5: createHash('md5').update(data).digest('hex') };
  }
  const jpg = fixture('surface.jpg', Buffer.from([255,216,255,217]));
  const gltf = fixture('plant.gltf', JSON.stringify({
    asset: { version: '2.0' }, buffers: [{ byteLength: 3, uri: 'plant.bin' }],
  }));
  gltf.include = { 'plant.bin': fixture('plant.bin', Buffer.from([0,1,2])) };
  responses.set('https://api.polyhaven.com/files/sample', JSON.stringify({
    diff: { '1k': { jpg } }, rough: { '1k': { jpg: {...jpg, md5: 'invalid'} } },
    gltf: { '1k': { gltf } },
  }));
  const fetch = t.mock.method(globalThis, 'fetch', async url => new Response(responses.get(url.href)));
  assert.equal(await polyHaven('sample','diff',false,cache), null);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(await polyHaven('sample','rough',true,cache), null);
  await writeFile(path.join(cache, 'sample_diff_1k.jpg'), 'truncated');
  assert.equal(await polyHaven('sample','diff',false,cache), null);
  const image = await polyHaven('sample','diff',true,cache);
  assert.match(image, /^data:image\/jpeg;base64,/);
  const model = await polyHaven('sample','glb',true,cache);
  const data = Buffer.from(model.split(',')[1], 'base64');
  assert.equal(data.readUInt32LE(8), data.length);
  assert.equal(JSON.parse(data.subarray(20)).buffers[0].uri, 'data:application/octet-stream;base64,AAEC');
  const calls = fetch.mock.callCount();
  assert.equal(await polyHaven('sample','glb',false,cache), model);
  assert.equal(await polyHaven('sample','diff',true,cache), image);
  assert.equal(fetch.mock.callCount(), calls);
});
