// Resolve CC0 assets once on the host. The renderer receives local bytes only.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

const assetLimit = 32 * 2 ** 20;
const root = path.join(os.homedir(), '.cache/commandagi/polyhaven');

async function bytes(url, limit) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || !['api.polyhaven.com','dl.polyhaven.org'].includes(parsed.hostname))
    throw Error('Untrusted asset host');
  const response = await fetch(parsed, { signal: AbortSignal.timeout(12000), redirect: 'error' });
  if (!response.ok) throw Error(String(response.status));
  const parts = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw Error('Asset too large');
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

async function verified(item, limit = assetLimit) {
  if (!item?.md5) throw Error('Missing Poly Haven file digest');
  const data = await bytes(item.url, limit);
  if (createHash('md5').update(data).digest('hex') !== item.md5) throw Error('Asset checksum mismatch');
  return data;
}

// When the catalogue provides glTF with sidecars, embed only resources
// explicitly listed in its file manifest. Never resolve arbitrary
// URLs from inside a model. A JSON-only GLB can contain these data URIs.
async function packModel(item) {
  const document = JSON.parse(await verified(item));
  let remaining = assetLimit;
  for (const part of [...(document.buffers ?? []), ...(document.images ?? [])]) {
    if (!part.uri || part.uri.startsWith('data:')) continue;
    const key = part.uri.replace(/^\.\//, '');
    const sidecar = item.include?.[key] ?? item.include?.[part.uri];
    const data = await verified(sidecar, remaining);
    remaining -= data.length;
    const mime = /\.png$/i.test(key) ? 'image/png' : /\.jpe?g$/i.test(key) ? 'image/jpeg' : 'application/octet-stream';
    part.uri = 'data:' + mime + ';base64,' + data.toString('base64');
  }
  const json = Buffer.from(JSON.stringify(document));
  const length = Math.ceil(json.length / 4) * 4;
  if (length + 20 > assetLimit) throw Error('Embedded model too large');
  const out = Buffer.alloc(length + 20, 0x20);
  out.write('glTF');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(length, 12);
  out.write('JSON', 16);
  json.copy(out, 20);
  return out;
}

function valid(data, model) {
  if (!data || data.length > assetLimit) return false;
  if (model) return data.length >= 20 && data.toString('ascii', 0, 4) === 'glTF' &&
    data.readUInt32LE(4) === 2 && data.readUInt32LE(8) === data.length;
  return data.length >= 4 && data.readUInt16BE(0) === 0xffd8 && data.readUInt16BE(data.length - 2) === 0xffd9;
}

export async function polyHaven(id, kind, download = false, cache = root) {
  if (!/^[a-zA-Z0-9_]+$/.test(id) || !['diff','rough','nor_gl','glb'].includes(kind)) return null;
  const model = kind === 'glb';
  const ext = model ? 'glb' : 'jpg';
  const file = path.join(cache, id + '_' + kind + '_1k.' + ext);
  try {
    const info = await fs.stat(file).catch(() => null);
    let data = info?.isFile() && info.size <= assetLimit ? await fs.readFile(file) : null;
    if (!valid(data, model)) {
      if (!download) return null;
      const files = JSON.parse(await bytes('https://api.polyhaven.com/files/' + id, 2 ** 20));
      const aliases = { diff: ['diff', 'Diffuse'], rough: ['rough', 'Rough'], nor_gl: ['nor_gl', 'nor_dx'], glb: ['glb', 'gltf'] };
      const group = (aliases[kind] ?? [kind]).map(k => files[k]).find(Boolean);
      const item = group?.['1k']?.[ext] ?? (model ? files.gltf?.['1k']?.glb : null);
      data = model && !item ? await packModel(files.gltf?.['1k']?.gltf) : await verified(item);
      if (!valid(data, model)) return null;
      await fs.mkdir(cache, { recursive: true });
      const temp = file + '.' + randomUUID();
      try {
        await fs.writeFile(temp, data);
        await fs.rename(temp, file);
      } finally {
        await fs.rm(temp, { force: true });
      }
    }
    const mime = model ? 'model/gltf-binary' : 'image/jpeg';
    return 'data:' + mime + ';base64,' + data.toString('base64');
  } catch { return null; }
}

export async function roomAssets(theme, download) {
  const concrete = ['warehouse','factory'].includes(theme);
  const wood = ['modern_office','creative_studio','social_coworking','everyday_manipulation'].includes(theme);
  const id = concrete ? 'concrete_floor_02' : wood ? 'wood_floor_deck' : null;
  const [diff, rough, normal, prop] = await Promise.all([
    ...['diff','rough','nor_gl'].map(k => id ? polyHaven(id, k, download) : null),
    polyHaven('potted_plant_01', 'glb', download),
  ]);
  return { diff, rough, normal, prop };
}
