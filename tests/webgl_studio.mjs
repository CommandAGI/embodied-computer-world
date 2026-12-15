// Exercise local ESM resolution, real Three scene construction and desktop
// uploads offline. Only the GPU, Canvas2D rasterizer and CDP transport are stubs.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { WebGLStudioRenderer } from '../sim_host/webgl_renderer.mjs';
import { deriveMonitorSpec } from '../sim_host/workstation_builder.mjs';
import { buildWorkplaceEnvironment, WORKPLACE_PRESETS } from '../core/packages/domain/world/workplace-suite.js';

const html = await readFile(new URL('../sim_host/webgl_studio.html', import.meta.url), 'utf8');
const { imports } = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
const module = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const ProgressEventShim = globalThis.ProgressEvent ?? class ProgressEvent { constructor(type) { this.type = type; } };
const context = { window: {}, atob, console, performance, ProgressEvent: ProgressEventShim };
for (const [, symbol, name] of module.matchAll(/^import (.*?) from '(.+?)';/gm)) {
  const alias = Object.keys(imports).find(k => k === name || (k.endsWith('/') && name.startsWith(k)));
  const url = alias ? imports[alias] + name.slice(alias.length) : name;
  assert.ok(url.startsWith('/node_modules/three/') || url==='/core/packages/domain/world/garment-drape.js' || url==='/core/packages/domain/world/digital-human-materials.js');
  const exports = await import(new URL('..'+url, import.meta.url));
  if (symbol === '* as THREE') context.THREE = { ...exports };
  else {
    const key = symbol.slice(1,-1).trim();
    assert.ok(exports[key], name);
    context[key] = exports[key];
  }
}
context.THREE.WebGLRenderer = class {
  domElement = { toDataURL: () => 'data:image/jpeg;base64,' };
  getRenderTarget() { return null; }
  setRenderTarget() {}
  getClearColor(color) { return color; }
  getClearAlpha() { return 1; }
  setClearColor() {}
  setClearAlpha() {}
  clear() {}
  render() {}
  shadowMap = {};
  setPixelRatio() {}
  getPixelRatio() { return 1; }
  getSize(v) { return v.set(this.domElement.width, this.domElement.height); }
  setSize(width, height) { Object.assign(this.domElement, {width, height}); }
};
context.THREE.PMREMGenerator = class {
  fromScene() { return { texture: new context.THREE.Texture() }; }
  dispose() {}
};
const gradient = () => ({ addColorStop() {} });
const canvas = () => {
  const surface = {};
  const ctx = new Proxy({
    createLinearGradient: gradient, createRadialGradient: gradient,
    createImageData(w, h) { return { data: new Uint8ClampedArray(w*h*4) }; },
    putImageData(image) { surface.pixels = image.data; },
    drawImage(src) { surface.pixels = src.pixels; },
  }, { get: (t, prop) => t[prop] ?? (() => {}) });
  surface.getContext = () => ctx;
  return surface;
};
context.document = { body: { appendChild() {} }, createElement: canvas };
runInNewContext(module.replace(/^import .*?;$/gm, '') + '\nwindow.screen = () => screenMesh;', context);
const studio = new WebGLStudioRenderer();
studio._eval = expression => runInNewContext(expression, context);
assert.equal(context.window.ready, true);
const image = Buffer.from([10,20,30,40,50,60]).toString('base64');
for (const preset of WORKPLACE_PRESETS) {
  const scene = buildWorkplaceEnvironment({ preset });
  const result = await studio.loadScene({
    scene, envTheme: scene.meta.theme, bodyLooks: scene.cadBodyLooks,
    keys: scene.keys, monitorSpec: deriveMonitorSpec(scene),
    hasComputer: scene.hasComputer, interactiveSpec: scene.interactiveSpec,
  });
  assert.equal(result.ok, true, preset);
  const cameraSpec = { at: [1,-1,1.5], look_at: [0,.4,.9], up: [0,0,1], fov_deg: 55 };
  const poses = Object.fromEntries(scene.bodies.map(b => [b.id, {p: b.at, q: b.rot ?? [0,0,0,1]}]));
  context.window.renderFrame({ poses, cameraSpec, width: 640, height: 480, dust: [] });
  assert.ok(studio._eval('ao.ssaoMaterial.uniforms.cameraProjectionMatrix.value.equals(camera.projectionMatrix)'));
  if (preset === 'everyday_manipulation') {
    await studio.setRoomLightIntensity(0);
    assert.ok(studio._eval('luminaires.size && [...luminaires.keys()].every(m => m.emissiveIntensity === 0)'));
    await studio.setRoomLightIntensity(1);
    assert.ok(studio._eval('[...luminaires.keys()].every(m => m.emissiveIntensity > 0)'));
  }
  const screen = context.window.screen();
  assert.equal(Boolean(screen), scene.hasComputer, preset);
  assert.equal(await studio.updateScreenRgbBase64(image, 2, 1), scene.hasComputer, preset);
  if (screen) {
    const tex = screen.material.map;
    assert.equal(tex, screen.material.emissiveMap);
    assert.deepEqual([...tex.image.pixels], [10,20,30,255,40,50,60,255]);
    assert.ok(tex.version > 1);
    await assert.rejects(studio.updateScreenRgbBase64(image, 3, 1), /Invalid RGB/);
  }
}

// The same square-metre floor sample must keep its pitch in different rooms.
for (const [map, pitch] of [['concreteFloorTex',3],['dcFloorTex',.6],['labFloorTex',.6]]) {
  const sample=studio._eval(`(()=>{
    const g=new THREE.BoxGeometry(18,7,.1);
    const mat=new THREE.MeshStandardMaterial({map:${map}});
    finish(g,mat,'floor',{},null);
    const {uv,position}=g.attributes;
    const data=mat.bumpMap.image.data;
    return [uv.getX(0)*4*${pitch}-position.getX(0),uv.getY(0)*4*${pitch}-position.getY(0),
      mat.bumpMap===mat.roughnessMap, data[0],data[(64+64*512)*4],sharedTextures.has(mat.bumpMap)];
  })()`);
  assert.ok(Math.abs(sample[0])<1e-5 && Math.abs(sample[1])<1e-5);
  assert.ok(sample[2] && sample[3]<sample[4] && sample[5]);
}
