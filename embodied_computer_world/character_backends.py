"""Universal Multi-Backend Character & Human Rig SDK for CommandAGI WorldSim.

Supports EVERY major human/character modeling ecosystem through CommandAGI's
open-source MIT universal rig retargeting & Digital Human Shaders v2 kernel
(`core/packages/domain/world/character-backends.js` + `digital-human-materials.js`):

  - `makehuman_cc0` — Built-in CC0-1.0 MakeHuman hm08 / MPFB2 default
  - `charbaby`      — MIT local headless photo-to-3D engine (`directed-games/charbaby`)
  - `mhr`           — Meta Momentum Human Rig (`facebookresearch/MHR`, Apache-2.0)
  - `anny`          — Naver Labs Anny (Apache-2.0 over MakeHuman/MPFB2)
  - `cc5`           — Reallusion Character Creator 4/5 (BYO GLB/FBX export)
  - `metahuman`     — Unreal Engine MetaHuman (BYO GLB/USD/FBX export)
  - `vrm`           — VRM 0.x / 1.0 open humanoid avatar standard
  - `mixamo`        — Adobe Mixamo (`mixamorig:*` humanoid rigs)
  - `rigify`        — Blender Rigify / MPFB2 / HumGen3D / MB-Lab
  - `smplx`         — SMPL / SMPL-H / SMPL-X / SKEL (BYO research meshes)
  - `generic_glb`   — Fuzzy bone-name + 3D spatial fallback for any rigged humanoid GLB
"""

from __future__ import annotations

from dataclasses import dataclass, field
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
from typing import Any


REPO_ROOT = Path(__file__).resolve().parent.parent
CORE_WORLD_DIR = REPO_ROOT / "core" / "packages" / "domain" / "world"


@dataclass(frozen=True)
class CharacterAsset:
    """Verified character GLB/VRM asset ready to pass into `WorldSimEnv(human_character=...)`."""

    path: str
    backend: str
    name: str
    license: str
    commercial_safe: bool
    confidence: float
    joint_count: int
    canonical_segment_coverage: float
    morph_count: int
    has_charbaby_shaders: bool
    material_shaders: list[str] = field(default_factory=list)
    evidence: list[str] = field(default_factory=list)


def _run_node_json(js_code: str, stdin_payload: dict[str, Any] | None = None, timeout: float = 60.0) -> Any:
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node.js is required to inspect or retarget character GLBs via CommandAGI core.")
    proc = subprocess.run(
        [node, "--input-type=module", "-e", js_code],
        cwd=str(REPO_ROOT),
        input=json.dumps(stdin_payload) if stdin_payload is not None else None,
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"CommandAGI core character bridge failed:\n{proc.stderr.strip() or proc.stdout.strip()}")
    return json.loads(proc.stdout)


def list_character_backends(*, commercial_safe_only: bool = False) -> list[dict[str, Any]]:
    """Return the full catalog of supported human/character backends directly from CommandAGI core."""
    return _run_node_json(
        """
import { listCharacterBackends } from './core/packages/domain/world/character-backends.js';
const opts = JSON.parse(await new Promise(r => { let s=''; process.stdin.on('data', d => s+=d); process.stdin.on('end', () => r(s || '{}')); }));
console.log(JSON.stringify(listCharacterBackends(opts)));
""",
        {"commercialSafeOnly": bool(commercial_safe_only)},
    )


def _find_blender() -> str | None:
    for env_key in ("CHARBABY_BLENDER", "BLENDER_BIN"):
        val = os.environ.get(env_key)
        if val and Path(val).exists():
            return val
    found = shutil.which("blender")
    if found:
        return found
    for candidate in (
        "/Applications/Blender.app/Contents/MacOS/Blender",
        "/usr/bin/blender",
        "/usr/local/bin/blender",
    ):
        if Path(candidate).exists():
            return candidate
    return None


def _find_charbaby() -> dict[str, Any]:
    cli = shutil.which("charbaby")
    mcp = shutil.which("charbaby-mcp")
    mod = importlib.util.find_spec("charbaby") is not None
    repo_env = os.environ.get("CHARBABY_REPO")
    repo_candidates = [
        Path(repo_env) if repo_env else None,
        Path.home() / "Code" / "charbaby",
        REPO_ROOT.parent / "charbaby",
    ]
    repo_dir = next((str(p) for p in repo_candidates if p and (p / "pyproject.toml").exists()), None)
    return {
        "available": bool(cli or mod or repo_dir),
        "cli": cli,
        "mcp_cli": mcp,
        "python_module": mod,
        "local_repo": repo_dir,
        "install_hint": "git clone https://github.com/directed-games/charbaby.git && pip install -e 'charbaby[dev,gpu]'",
    }


def check_character_ecosystem() -> dict[str, Any]:
    """Check which external character generators, converters, and runtimes are available on this machine."""
    blender = _find_blender()
    charbaby = _find_charbaby()
    mhr_mod = importlib.util.find_spec("mhr") is not None
    anny_mod = importlib.util.find_spec("anny") is not None
    smplx_mod = importlib.util.find_spec("smplx") is not None
    trimesh_mod = importlib.util.find_spec("trimesh") is not None
    torch_mod = importlib.util.find_spec("torch") is not None
    local_human = Path.home() / "Code" / "commandagi" / "working" / "home+user-commandagi+global" / "devices" / "human-avatar" / "assets" / "model.glb"

    return {
        "node_core": bool(shutil.which("node")) and (CORE_WORLD_DIR / "character-backends.js").exists(),
        "makehuman_cc0_local": local_human.exists(),
        "charbaby": charbaby,
        "mhr": {
            "available": mhr_mod,
            "install_hint": "pip install git+https://github.com/facebookresearch/MHR.git",
        },
        "anny": {
            "available": anny_mod,
            "install_hint": "pip install git+https://github.com/naver/anny.git",
        },
        "smplx": {
            "available": smplx_mod,
            "commercial_safe": False,
            "install_hint": "pip install smplx (requires research license weights from smpl-x.is.tue.mpg.de)",
        },
        "blender": {
            "available": bool(blender),
            "path": blender,
            "enables": ["charbaby (MPFB2 HD)", "FBX/USD/Blend -> GLB conversion for CC5 & MetaHuman & Rigify"],
        },
        "python_libs": {"torch": torch_mod, "trimesh": trimesh_mod},
        "direct_byo_glb_vrm_ready": True,
        "supported_backends": [b["id"] for b in list_character_backends()],
    }


def inspect_character_file(path: str | os.PathLike[str]) -> CharacterAsset:
    """Parse and inspect any `.glb` or `.vrm` character file through CommandAGI's universal retargeter."""
    file_path = Path(path).expanduser().resolve()
    if not file_path.exists():
        raise FileNotFoundError(f"Character file not found: {file_path}")
    info = _run_node_json(
        """
import fs from 'node:fs';
import { parseGLB } from './core/packages/domain/world/geometry.js';
import {
  detectCharacterBackend,
  retargetRigToCommandAGI,
  classifyCharacterMaterial,
} from './core/packages/domain/world/character-backends.js';

const { filePath } = JSON.parse(await new Promise(r => { let s=''; process.stdin.on('data', d => s+=d); process.stdin.on('end', () => r(s)); }));
const buf = fs.readFileSync(filePath);
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
const meshes = parseGLB(ab, { scenes: 'all', includeCharacterData: true });
const detected = detectCharacterBackend(meshes);
const skinned = meshes.filter(m => m.skin?.joints?.length);
let bestCoverage = 0;
for (const m of skinned) {
  const r = retargetRigToCommandAGI(m.skin.joints, {
    vrmHumanBones: meshes[0]?.characterMeta?.vrmHumanBones ?? null,
    jointWorldPositions: m.skin.jointWorldPositions ?? null,
  });
  if (r.coverage > bestCoverage) bestCoverage = r.coverage;
}
const shaders = [...new Set(meshes.map(m => classifyCharacterMaterial(m, detected.backend).shader))];
console.log(JSON.stringify({
  path: filePath,
  detected,
  canonical_segment_coverage: bestCoverage,
  material_shaders: shaders,
}));
""",
        {"filePath": str(file_path)},
    )
    det = info["detected"]
    return CharacterAsset(
        path=info["path"],
        backend=det["backend"],
        name=det["name"],
        license=det["license"],
        commercial_safe=bool(det["commercialSafe"]),
        confidence=float(det["confidence"]),
        joint_count=int(det["jointCount"]),
        canonical_segment_coverage=float(info["canonical_segment_coverage"]),
        morph_count=int(det["morphCount"]),
        has_charbaby_shaders=bool(det["hasCharbabyShaders"]),
        material_shaders=list(info["material_shaders"]),
        evidence=list(det.get("evidence") or []),
    )


def convert_to_glb_with_blender(source_path: str | os.PathLike[str], out_glb: str | os.PathLike[str]) -> Path:
    """Convert FBX / USD / Blend character exports (CC5, MetaHuman, Mixamo, Rigify) to glTF 2.0 GLB via headless Blender."""
    blender = _find_blender()
    if not blender:
        raise RuntimeError(
            "Blender is required to convert FBX/USD/Blend files to GLB. "
            "Export directly as glTF Binary (.glb) from CC5/Unreal/Blender, or install Blender and set BLENDER_BIN."
        )
    src = Path(source_path).expanduser().resolve()
    dst = Path(out_glb).expanduser().resolve()
    dst.parent.mkdir(parents=True, exist_ok=True)
    ext = src.suffix.lower()
    if ext == ".fbx":
        import_stmt = f"bpy.ops.import_scene.fbx(filepath={str(src)!r})"
    elif ext in (".usd", ".usda", ".usdc", ".usdz"):
        import_stmt = f"bpy.ops.wm.usd_import(filepath={str(src)!r})"
    elif ext == ".blend":
        import_stmt = f"bpy.ops.wm.open_mainfile(filepath={str(src)!r})"
    else:
        raise ValueError(f"Unsupported conversion format: {ext} (expected .fbx, .usd*, or .blend)")

    py_expr = (
        "import bpy; "
        "bpy.ops.wm.read_factory_settings(use_empty=True); "
        f"{import_stmt}; "
        f"bpy.ops.export_scene.gltf(filepath={str(dst)!r}, export_format='GLB', "
        "export_skins=True, export_morph=True, export_texcoords=True, export_normals=True, export_extras=True)"
    )
    proc = subprocess.run([blender, "--background", "--python-expr", py_expr], capture_output=True, text=True, timeout=300)
    if proc.returncode != 0 or not dst.exists():
        raise RuntimeError(f"Blender GLB conversion failed:\n{proc.stderr[-1000:] or proc.stdout[-1000:]}")
    return dst


def import_character(
    source_path: str | os.PathLike[str],
    out_dir: str | os.PathLike[str] | None = None,
    *,
    write_manifest: bool = True,
) -> CharacterAsset:
    """Import ANY character file (.glb, .vrm, .fbx, .usd, .blend) into WorldSim and verify its rig & materials."""
    src = Path(source_path).expanduser().resolve()
    if not src.exists():
        raise FileNotFoundError(f"Character source not found: {src}")
    ext = src.suffix.lower()
    if ext in (".glb", ".vrm"):
        if out_dir is not None:
            dst_dir = Path(out_dir).expanduser().resolve()
            dst_dir.mkdir(parents=True, exist_ok=True)
            target = dst_dir / src.name
            if target != src:
                shutil.copy2(src, target)
        else:
            target = src
    elif ext in (".fbx", ".usd", ".usda", ".usdc", ".usdz", ".blend"):
        dst_dir = Path(out_dir).expanduser().resolve() if out_dir else src.parent
        target = convert_to_glb_with_blender(src, dst_dir / f"{src.stem}.glb")
    else:
        raise ValueError(f"Unsupported character format: {ext}. Supported: .glb, .vrm, .fbx, .usd/.usdz, .blend")

    asset = inspect_character_file(target)
    if write_manifest:
        manifest_path = target.with_suffix(".commandagi.json")
        manifest_path.write_text(json.dumps(asset.__dict__, indent=2) + "\n")
    return asset


def generate_charbaby_character(
    refs_dir: str | os.PathLike[str],
    out_dir: str | os.PathLike[str],
    *,
    name: str = "character",
    pipe: str = "deterministic",
    cpu_only: bool = False,
    charbaby_bin: str | None = None,
) -> CharacterAsset:
    """Run `directed-games/charbaby` locally & headlessly from reference photos and import the delivered GLB.

    Invokes:
      1. `charbaby init <out_dir> <refs_dir> --name <name>`
      2. `charbaby build <out_dir> --from ingest --to eval --pipe <pipe> [--cpu-only]`
      3. `charbaby deliver <out_dir>`
    Then inspects the delivered Three.js/WebGPU GLB through CommandAGI's universal retargeter.
    """
    exe = charbaby_bin or shutil.which("charbaby")
    if not exe:
        raise RuntimeError(
            "`charbaby` CLI not found in PATH. Install directed-games/charbaby (MIT):\n"
            "  git clone https://github.com/directed-games/charbaby.git\n"
            "  cd charbaby && pip install -e '.[dev,gpu]'"
        )
    refs = Path(refs_dir).expanduser().resolve()
    out = Path(out_dir).expanduser().resolve()
    out.mkdir(parents=True, exist_ok=True)

    subprocess.run([exe, "init", str(out), str(refs), "--name", name], check=True)
    build_cmd = [exe, "build", str(out), "--from", "ingest", "--to", "eval", "--pipe", pipe]
    if cpu_only:
        build_cmd.append("--cpu-only")
    subprocess.run(build_cmd, check=True)
    subprocess.run([exe, "deliver", str(out)], check=True)

    # Locate the delivered GLB (prefers delivery/ or web/ GLB over intermediate stage GLBs)
    glbs = sorted(out.rglob("*.glb"), key=lambda p: (0 if "deliver" in str(p).lower() else 1, -p.stat().st_mtime))
    if not glbs:
        raise FileNotFoundError(f"charbaby build completed in {out} but no delivered .glb was found.")
    return import_character(glbs[0], write_manifest=True)
