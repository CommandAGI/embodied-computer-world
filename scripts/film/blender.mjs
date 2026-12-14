// Export the exact dressed and posed surfaces used by capture.mjs to
// sim-blender.py. Store static scenery once and stream poses to disk.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import RAPIER from '@dimforge/rapier3d-compat';
import { CommandAGISimSession } from '../../sim_host/commandagi_sim_host.mjs';
import { filmScene } from './capture.mjs';

function attribute(m) {
  const mat = m.material ?? {};
  const metallic = mat.metalness ?? mat.metallic ?? 0;
  const preset =
    mat.surface === 'wood'
      ? 'wood'
      : mat.surface === 'cloth'
        ? 'fabric'
        : metallic > 0.45
          ? 'brushed_steel'
          : /floor|concrete/.test(m.id)
            ? 'concrete'
            : /wall/.test(m.id)
              ? 'plaster_wall'
              : null;
  return { preset, metallic, roughness: mat.roughness ?? 0.55 };
}

function light([x, y, z, ax, ay, az, bx, by, bz, r, g, b]) {
  const width = Math.hypot(ax, ay, az),
    height = Math.hypot(bx, by, bz);
  const peak = Math.max(r, g, b);
  const target = az || bz ? [0, 0, z] : [x, y, 0];
  return {
    type: 'AREA',
    at: [x, y, z],
    target,
    size: width,
    height,
    color: [r / peak, g / peak, b / peak],
    energy: peak * width * height * 34,
  };
}

export async function exportBlender(
  prefix,
  preset = 'social_coworking',
  count = 2,
  camera = 'social_cam',
  input = () => ({}),
) {
  if (!Number.isSafeInteger(count) || count < 1) throw Error('Expected a positive frame count');
  await RAPIER.init();
  const session = new CommandAGISimSession();
  fs.mkdirSync(path.dirname(prefix), { recursive: true });
  const bin = prefix + '.sim.bin',
    json = prefix + '.sim.json';
  if (fs.existsSync(json)) throw Error('Choose a new output prefix');
  const fd = fs.openSync(bin, 'wx');
  let cursor = 0,
    done = false;
  const meta = {
    id: preset,
    width: 1920,
    height: 1080,
    fps: 20,
    frames: count,
    posEncoding: 'float32',
    world: { strength: 0.11 },
    people: [],
    environment: [],
    times: [],
  };
  function write(array, offset) {
    if (!array.every(Number.isFinite)) throw Error('Non-finite vertex stream');
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
    for (let n = 0; n < bytes.length; ) {
      const size = fs.writeSync(fd, bytes, n, bytes.length - n, offset + n);
      if (!size) throw Error('Incomplete buffer write');
      n += size;
    }
  }
  function reserve(m, fixed) {
    const n = m.positions.length;
    if (!n || n % 9 || m.normals?.length !== n) throw Error('Invalid triangle list ' + (m.id ?? m.name));
    const part = {
      name: m.monitorUV ? 'display' : (m.name ?? m.id),
      numVerts: n / 3,
      numTris: n / 9,
      fixed,
      exactSurface: true,
      ...attribute(m),
    };
    const bytes = 4 * n * (fixed ? 1 : count);
    part.frames = { offset: cursor };
    cursor += bytes;
    part.normals = { offset: cursor };
    cursor += bytes;
    if (m.monitorUV) {
      const { screenW: width, screenH: height } = session;
      part.screen = { offset: cursor, width, height, uv: m.monitorUV };
      cursor += count * width * height * 3;
      cursor = Math.ceil(cursor / 4) * 4;
    } else if (m.name && m.colors) {
      if (m.colors.length !== n) throw Error('Bad colors ' + m.name);
      part.colors = { offset: cursor };
      cursor += 4 * n;
      write(Float32Array.from(m.colors), part.colors.offset);
    } else part.rgb = Array.from(m.color ?? [0.52, 0.53, 0.55]).slice(0, 3);
    return part;
  }
  function sample(part, m, frame) {
    if (
      part.name !== (m.monitorUV ? 'display' : (m.name ?? m.id)) ||
      m.positions.length !== part.numVerts * 3
    )
      throw Error('Topology changed at ' + part.name);
    if (part.screen) {
      const { width, height, offset } = part.screen;
      if (width !== session.screenW || height !== session.screenH)
        throw Error('Display resized during capture');
      write(session.screenRgb, offset + frame * width * height * 3);
    }
    if (frame && part.fixed) return;
    const offset = frame * part.numVerts * 12;
    write(
      Float32Array.from(m.positions, (x) => x * 0.001),
      part.frames.offset + offset,
    );
    write(Float32Array.from(m.normals), part.normals.offset + offset);
  }
  try {
    await session.init({
      headless: true,
      env_preset: preset,
      include_humans: true,
      control_hz: meta.fps,
      seed: 872,
    });
    if (!session.physicalIntegrity.ok) throw Error('Scene failed integrity check');
    const fixed = new Set(session.engine.layout.fixed.map((f) => f.id));
    for (let t = 0; t < count; t++) {
      const { causality_report: r } = await session.step({
        action: [],
        ...(await input(t)),
        skip_render: true,
      });
      if (!r.ok || Object.keys(r.unattributed).length) throw Error('Unattributed activity at frame ' + t);
      const { meshes, people, view, lights } = filmScene(session, camera);
      if (!t) {
        if (!people.length || people.length !== session.liveBodies.size) throw Error('Missing live bodies');
        meta.camera = {
          p0: view.at,
          t0: view.look_at,
          lens: (36 * 9) / 32 / Math.tan((view.fov_deg * Math.PI) / 360),
          fstop: 4,
        };
        meta.lights = lights.map(light);
        meta.people = people.map(({ id, parts }) => ({ id, parts: parts.map((m) => reserve(m, false)) }));
        meta.environment = meshes.map((m) => reserve(m, !!m.id && fixed.has(m.id.split(':')[1])));
        fs.ftruncateSync(fd, cursor);
      }
      if (meta.people.length !== people.length) throw Error('Roster changed');
      people.forEach(({ id, parts }, i) => {
        const p = meta.people[i];
        if (p.id !== id || p.parts.length !== parts.length) throw Error('Appearance changed for ' + id);
        parts.forEach((m, j) => sample(p.parts[j], m, t));
      });
      const env = meshes;
      if (env.length !== meta.environment.length) throw Error('Environment changed');
      env.forEach((m, i) => sample(meta.environment[i], m, t));
      meta.times.push(session.engine.t);
    }
    fs.writeFileSync(json, JSON.stringify(meta), { flag: 'wx' });
    done = true;
    return meta;
  } finally {
    fs.closeSync(fd);
    if (!done) fs.unlinkSync(bin);
    await session.close();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [prefix, preset, n = '2', camera] = process.argv.slice(2);
  if (!prefix) throw Error('node scripts/film/blender.mjs prefix [preset] [frames] [camera]');
  const m = await exportBlender(prefix, preset, Number(n), camera);
  console.log({ people: m.people.length, environment: m.environment.length, times: m.times });
}
