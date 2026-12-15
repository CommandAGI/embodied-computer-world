/**
 * Crisp Anti-Aliased PBR WebGL Renderer (Three.js + Headless Chrome CDP, 100% offline!).
 *
 * Uses CommandAGI's own headless Chrome pattern (`scripts/media/scene-frames.mjs`) + local Three.js
 * (`node_modules/three`) to render ZERO-PIXELATION, shadow-mapped, PBR-shaded HD frames of the EXACT
 * `SimEngine` rigid-body & real `model.glb` (`nodeLooks`) transforms + live Debian Linux X11 desktop!
 */

import { roomAssets } from './polyhaven.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shapeMesh, framePoser } from '../core/packages/domain/world/sim-mesh.js';
import { forward, quatOf } from '../core/packages/domain/world/sim-robots.js';
import { bodyPose } from '../core/packages/domain/world/sim.js';
import { OFFICE_MONITOR, OFFICE_MOUSE } from '../core/packages/domain/world/office-workstation.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');

export function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export class WebGLStudioRenderer {
  constructor(download=false) {
    this.download=download;
    this.server = null;
    this.chrome = null;
    this.ws = null;
    this.profile = null;
    this.msgId = 0;
    this.pending = new Map();
    this.port = 0;
  }

  async start() {
    try {
      await this._start();
    } catch (err) {
      await this.close();
      throw err;
    }
  }

  async _start() {
    const chromePath = findChromeBinary();
    if (!chromePath) throw Error('Chrome not found for WebGLStudioRenderer');

    // Local static file server serving sim_host/ and node_modules/three/ (100% offline!)
    this.server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      const rel = cleanUrl === '/' ? 'sim_host/webgl_studio.html' : cleanUrl.replace(/^\/+/, '');
      const filePath = path.resolve(REPO_ROOT, rel);
      if (!(filePath.startsWith(path.join(REPO_ROOT,'node_modules/three/')) ||
            filePath===path.join(HERE,'webgl_studio.html') ||
            filePath===path.join(REPO_ROOT,'core/packages/domain/world/garment-drape.js') ||
            filePath===path.join(REPO_ROOT,'core/packages/domain/world/digital-human-materials.js')) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      const ext = path.extname(filePath);
      const mime = ext === '.html' ? 'text/html' : ext === '.js' || ext === '.mjs' ? 'application/javascript' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime });
      fs.createReadStream(filePath).pipe(res);
    });
    await new Promise((resolve,reject) => {
      this.server.once('error',reject);
      this.server.listen(0,'127.0.0.1',resolve);
    });
    this.port = this.server.address().port;

    this.profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ecw-webgl-'));
    this.chrome = spawn(
      chromePath,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu-sandbox',
        '--hide-scrollbars',
        '--remote-debugging-port=0',
        `--user-data-dir=${this.profile}`,
        '--use-gl=angle',
        '--enable-unsafe-swiftshader',
        '--window-size=1280,720',
        'about:blank',
      ],
      { stdio: 'ignore' }
    );

    let devPort = null;
    let launchError = null;
    this.chrome.once('error', err => { launchError = err; });
    for (let i = 0; i < 150 && !devPort; i++) {
      if (launchError) throw launchError;
      if (this.chrome.exitCode !== null || this.chrome.signalCode)
        throw Error(`Chrome exited before opening DevTools (${this.chrome.signalCode ?? this.chrome.exitCode})`);
      const f = path.join(this.profile, 'DevToolsActivePort');
      if (fs.existsSync(f)) devPort = fs.readFileSync(f, 'utf8').split('\n')[0].trim();
      else await new Promise(r => setTimeout(r, 100));
    }
    if (!devPort) throw Error('Headless Chrome did not open DevTools port');

    const targets = await (await fetch(`http://127.0.0.1:${devPort}/json`, {signal: AbortSignal.timeout(5000)})).json();
    const target = targets.find(t => t.type === 'page') || targets[0];
    this.ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
    this.ws.onclose = () => this._failPending('Chrome disconnected');
    this.ws.onmessage = ev => {
      const d = JSON.parse(ev.data);
      if (d.id && this.pending.has(d.id)) {
        this.pending.get(d.id)(d);
        this.pending.delete(d.id);
      }
    };

    await this._cdp('Page.navigate', { url: `http://127.0.0.1:${this.port}/sim_host/webgl_studio.html` });
    for (let i = 0; i < 100; i++) {
      const ready = await this._eval('Boolean(window.ready)').catch(err => {
        // Page.navigate can briefly tear down the previous context.
        if (/context.*(?:destroyed|not found)|Cannot find context/i.test(err.message)) return false;
        throw err;
      });
      if (ready) return;
      await new Promise(r => setTimeout(r, 80));
    }
    throw Error('webgl_studio.html failed to initialize Three.js');
  }

  _failPending(reason) {
    for (const finish of this.pending.values()) finish({ error: { message: reason } });
    this.pending.clear();
  }

  _cdp(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.msgId;
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(Error(`Chrome timed out during ${method}`));
      }, 60000);
      this.pending.set(id, response => {
        clearTimeout(timeout);
        if (response.error) reject(Error(`${method}: ${response.error.message}`));
        else resolve(response);
      });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timeout);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  async _eval(expression) {
    const r = await this._cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) {
      throw Error(`WebGL eval error: ${r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text}`);
    }
    return r.result?.result?.value;
  }

  /**
   * Upload all scene bodies (using real per-link GLB `bodyLooks` from CommandAGI `nodeLooks` whenever present!),
   * native CommandAGI `scene.robots` GLB chains (`robotLooks`), AND real skinned MakeHuman avatars (`skinnedLooks`)
   * into the Three.js PBR WebGL studio!
   */
  async loadScene({
    scene,
    bodyLooks = null,
    robotLooks = null,
    skinnedLooks = null,
    keys = [],
    skipBodyIds = null,
    envTheme = 'modern_office',
    hasComputer = true,
    monitorSpec = null,
    paperSheet = null,
    interactiveSpec = null, cableAnchor = OFFICE_MOUSE.cableAnchor,
  }) {
    const keyMeta = {};
    for (const k of keys) keyMeta[k.bodyId] = { legend: k.legend, dustLevel: k.dustLevel };

    const skip = new Set(skipBodyIds || []);
    if (bodyLooks?.has?.('mon-base')) skip.add('mon-neck');
    const skinned = [];
    this._garmentSets = new Map();
    if (skinnedLooks?.length) {
      const toB64 = ta => Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength).toString('base64');
      const drape = spec => {
        if (!spec) return null;
        this._garmentSets.set(spec.id,spec.count);
        return Object.fromEntries(Object.entries(spec).map(([key,value])=>
          [key,ArrayBuffer.isView(value)?toB64(value):value]));
      };
      const imgToDataUrl = im => (im?.bytes ? `data:${im.mimeType || 'image/jpeg'};base64,${Buffer.from(im.bytes).toString('base64')}` : null);
      for (const sk of skinnedLooks) {
        for (const sid of sk.slots) skip.add(sid);
        const topSkinSet = sk.pbr?.sets?.skin;
        const topSkinPbr = topSkinSet && sk.pbr?.images ? {
          set: topSkinSet,
          normalUrl: imgToDataUrl(sk.pbr.images[topSkinSet.normal]),
          roughnessUrl: imgToDataUrl(sk.pbr.images[topSkinSet.roughness]),
        } : null;
        const topHairSet = sk.pbr?.sets?.hair;
        const topHairPbr = topHairSet && sk.pbr?.images ? {
          set: topHairSet,
          normalUrl: imgToDataUrl(sk.pbr.images[topHairSet.normal]),
          roughnessUrl: imgToDataUrl(sk.pbr.images[topHairSet.roughness]),
        } : null;
        skinned.push({
          unit: sk.unit,
          slots: sk.slots,
          start: sk.start,
          yaw: sk.yaw || 0,
          anatomy: sk.anatomy || null,
          meshes: sk.meshes.map(m => {
            const gltfMaps = m.material?.pbrMaps && sk.pbr?.images ? {
              baseColorUrl: imgToDataUrl(sk.pbr.images[m.material.pbrMaps.baseColor]),
              normalUrl: imgToDataUrl(sk.pbr.images[m.material.pbrMaps.normal]),
              roughnessUrl: imgToDataUrl(sk.pbr.images[m.material.pbrMaps.metallicRoughness]),
              normalScale: m.material.pbrMaps.normalScale ?? 0.85,
              auxUrls: m.material.pbrMaps.aux ? Object.fromEntries(
                Object.entries(m.material.pbrMaps.aux)
                  .map(([slot, imgIdx]) => [slot, imgToDataUrl(sk.pbr.images[imgIdx])])
                  .filter(([, u]) => Boolean(u))
              ) : null,
            } : null;
            const meshSkinPbr = gltfMaps ?? (m.pbr ? {
              set: m.pbr.set || null,
              normalUrl: imgToDataUrl(m.pbr.normal),
              roughnessUrl: imgToDataUrl(m.pbr.roughness),
            } : (m.name === 'skin' ? topSkinPbr : String(m.name).startsWith('hair:') ? topHairPbr : null));
            const weld = m.weld || null;
            let v2wB64 = null;
            let v2wBits = 16;
            if (weld?.v2w) {
              if (weld.weldedCount < 65536) {
                v2wB64 = toB64(Uint16Array.from(weld.v2w));
                v2wBits = 16;
              } else {
                v2wB64 = toB64(Uint32Array.from(weld.v2w));
                v2wBits = 32;
              }
            }
            return {
              name: m.name,
              face: m.face?.map(f => ({name:f.name,idx:toB64(f.idx),d:toB64(f.d)})),
              follow: drape(m.follow),
              strands: drape(m.strands),
              binding: m.tissueBinding ? {ids:toB64(m.tissueBinding.ids), weights:toB64(m.tissueBinding.weights)} : null,
              restB64: toB64(m.rest),
              restNormalsB64: toB64(m.restNormals),
              indexB64: toB64(m.index),
              weightB64: toB64(m.weight),
              colorsB64: toB64(m.colors),
              uvsB64: m.uvs ? toB64(m.uvs) : null,
              skinOpticsB64: m.opticalChannels ? toB64(m.opticalChannels) : null,
              tissueStateB64: m.tissueState ? toB64(m.tissueState) : null,
              weldedCount: weld?.weldedCount || 0,
              v2wB64,
              v2wBits,
              anatomy: m.anatomy || null,
              pbr: meshSkinPbr,
              material: m.material || null,
            };
          }),
        });
      }
    }

    const items = [];
    for (const b of scene.bodies ?? []) {
      if (skip.has(b.id)) continue;
      const pieces = bodyLooks?.get?.(b.id);
      if (pieces?.length) {
        items.push({
          id: b.id,
          color: b.color,
          baseOffset: b.id.startsWith('plant-') ? b.shape.half ?? b.shape.hz : undefined,
          parts: pieces.map(p => ({
            positionsMm: Array.from(p.local.positions, v => Math.round(v * 10000) / 10), // m -> mm rounded to 0.1 mm
            normals: p.local.normals ? Array.from(p.local.normals, v => Math.round(v * 1000) / 1000) : null,
            color: p.color || b.color,
            material: p.material || null,
          })),
        });
      } else if (b.shape.type === 'box') {
        items.push({ id: b.id, color: b.color, parts: [{ box: [b.shape.hx, b.shape.hy, b.shape.hz], color: b.color }] });
      } else if (b.shape.type === 'cylinder') {
        items.push({ id: b.id, color: b.color, parts: [{ cyl: [b.shape.r, b.shape.half], color: b.color }] });
      } else {
        const sm = shapeMesh(b.shape);
        items.push({
          id: b.id,
          color: b.color,
          parts: [{
            positionsMm: Array.from(sm.positions, v => Math.round(v * 10000) / 10),
            normals: sm.normals ? Array.from(sm.normals, v => Math.round(v * 1000) / 1000) : null,
            color: b.color,
          }],
        });
      }
    }

    // Native CommandAGI `scene.robots` GLB pieces (`robotLook(model, glbMeshes, { forward })`)
    this._robotLooks = robotLooks || null;
    if (robotLooks) {
      for (const [robotId, pieces] of robotLooks.entries()) {
        pieces.forEach((p, idx) => {
          items.push({
            id: `robot:${robotId}:${idx}`,
            color: p.color || [0.65, 0.68, 0.72],
            parts: [{
              positionsMm: Array.from(p.local.positions, v => Math.round(v * 10000) / 10),
              normals: p.local.normals ? Array.from(p.local.normals, v => Math.round(v * 1000) / 1000) : null,
              color: p.color || [0.65, 0.68, 0.72],
              material: p.material || null,
            }],
          });
        });
      }
    }

    const isComputer = hasComputer !== false;
    const monitorScreen = isComputer
      ? {
          width: monitorSpec?.width ?? OFFICE_MONITOR.screenWidth,
          height: monitorSpec?.height ?? OFFICE_MONITOR.screenHeight,
          depth: monitorSpec?.depth ?? OFFICE_MONITOR.depth,
          style: monitorSpec?.style ?? 'studio',
        }
      : null;

    const payload = {
      rightX: (scene.bodies.find(b=>b.id==='side-wall-r')?.at[0] ?? 2.24)-.05,
      assets: await roomAssets(envTheme,this.download),
      items,
      skinned,
      envTheme,
      hasComputer: isComputer,
      keyMeta,
      cableAnchor: isComputer ? cableAnchor : null,
      maxDust: 200,
      monitorScreen,
      paperSheet: paperSheet || interactiveSpec?.paperSheet || null,
      ledPositions: interactiveSpec?.ledPositions || null,
    };
    const result = await this._eval(`window.initScene(${JSON.stringify(payload)})`);
    if (!result?.ok) throw Error('WebGL scene initialization failed');
    return result;
  }

  async updateScreenPngBase64(b64Png) {
    return this._eval(`window.updateScreenBase64(${JSON.stringify(b64Png)})`);
  }

  async updateScreenRgbBase64(b64Rgb, width, height) {
    return this._eval(`window.updateScreenRgbBase64(${JSON.stringify(b64Rgb)}, ${width | 0}, ${height | 0})`);
  }

  async updatePaperRgbBase64(b64Rgb, width, height) {
    return this._eval(`window.updatePaperRgbBase64(${JSON.stringify(b64Rgb)}, ${width | 0}, ${height | 0})`);
  }

  async setRoomLightIntensity(level) {
    return this._eval(`window.setRoomLightIntensity(${Number(level)})`);
  }

  async updateDynamicVisuals({ roomLightIntensity = null, ledStates = null } = {}) {
    return this._eval(`window.updateDynamicVisuals(${JSON.stringify({ roomLightIntensity, ledStates })})`);
  }

  /**
   * Push live 6-layer `SoftTissueBodySolver` state (`dispLocalMm` welded displacement,
   * `tissueStateWelded` [pressureBlanch, compressionStrain, tensionStretch, nailMask],
   * `opticalChannelsWelded` [sssThickness, roughnessBias, vascularity, melaninVar]) or
   * pre-posed `positionsMm`/`normals` directly into the WebGL skin buffers for `unitId`.
   */
  async updateHumanTissuePose(unitId, {
    dispLocalMm = null,
    tissueStateWelded = null,
    opticalChannelsWelded = null,
    positionsMm = null,
    normals = null,
    tissueState = null,
    opticalChannels = null,
    reset = false,
  } = {}) {
    const toB64 = ta => ta ? Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength).toString('base64') : null;
    const payload = {
      reset: Boolean(reset),
      dispLocalMmB64: toB64(dispLocalMm),
      tissueStateWeldedB64: toB64(tissueStateWelded),
      opticalChannelsWeldedB64: toB64(opticalChannelsWelded),
      positionsMmB64: toB64(positionsMm),
      normalsB64: toB64(normals),
      tissueStateB64: toB64(tissueState),
      opticalChannelsB64: toB64(opticalChannels),
    };
    return this._eval(`window.updateHumanTissuePose(${JSON.stringify(unitId)}, ${JSON.stringify(payload)})`);
  }

  async render({ engine, frame, cameraSpec, width = 960, height = 540, hideIds = [] }) {
    const poses = {};
    for (const b of engine.scene.bodies ?? []) {
      const p = bodyPose(engine.layout, frame, b.id);
      if (p) poses[b.id] = { p: p.p, q: p.q };
    }
    if (this._robotLooks && engine.robots?.length) {
      for (const r of engine.robots) {
        const pieces = this._robotLooks.get(r.id);
        if (!pieces) continue;
        const lr = engine.layout.robots?.find(x => x.id === r.id);
        if (!lr) continue;
        const q = new Float64Array(r.model.joints.length);
        const order = r.order || r.model.joints.map((_, i) => i);
        order.forEach((ji, k) => { q[ji] = frame[lr.at + 3 * k]; });
        const fk = forward(r.model, q, r.place);
        pieces.forEach((p, idx) => {
          const f = p.joint < 0 ? r.place : fk.frames[p.joint];
          poses[`robot:${r.id}:${idx}`] = { p: f.p, q: quatOf(f.R) };
        });
      }
    }
    const pset = engine.particles?.[0]?.set;
    const dust = pset && pset.count ? Array.from(pset.x.slice(0, pset.count * 3), v => Math.round(v * 10000) / 10000) : [];
    const {faceOf,clothAt} = framePoser(engine.layout,frame);
    // Send only the simulated nodes. Rest offsets and interpolation weights
    // stay resident with the mesh over the lifetime of the scene.
    const particles = {};
    for (const [id,count] of this._garmentSets ?? []) {
      if (clothAt(id,0)) particles[id]=Array.from({length:count},(_,i)=>clothAt(id,i));
    }
    const faces = Object.fromEntries((engine.layout.faces ?? []).map(f=>[f.unit,faceOf(f.unit)]));
    const jpegB64 = await this._eval(
      `window.renderFrame(${JSON.stringify({ poses, particles, faces, dust, cameraSpec, width, height, hideIds })})`
    );
    return Buffer.from(jpegB64, 'base64');
  }

  async close() {
    this._failPending('WebGL renderer closed');
    try { this.ws?.close(); } catch {}
    try { this.chrome?.kill('SIGKILL'); } catch {}
    try { this.server?.close(); } catch {}
    try { if (this.profile) fs.rmSync(this.profile, { recursive: true, force: true }); } catch {}
  }
}
