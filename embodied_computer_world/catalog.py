"""Complete catalog of ALL 591 articulated robots from the CommandAGI Assets Library.

Loads ``data/robots_catalog.json.gz`` (MIT metadata + kinematic trees + dynamics +
pinned upstream GitHub MJCF URLs & SHA-256 digests). No third-party meshes are
redistributed in this package; high-resolution upstream meshes can be downloaded
on demand via :func:`fetch_upstream_mjcf` with full SHA-256 verification.
"""
from __future__ import annotations

import gzip
import hashlib
import json
import urllib.request
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any, Optional

_DATA_PATH = Path(__file__).parent / "data" / "robots_catalog.json.gz"


@dataclass(frozen=True)
class JointSpec:
    name: str
    min: float
    max: float
    home: float = 0.0
    channel: str = "joints"
    kp: Optional[float] = None
    kv: Optional[float] = None
    armature: Optional[float] = None
    damping: Optional[float] = None
    friction: Optional[float] = None
    max_torque_nm: Optional[float] = None
    max_velocity_rad_s: Optional[float] = None


@dataclass(frozen=True)
class LinkJointSpec:
    name: str
    type: str = "revolute"
    axis: tuple[float, float, float] = (0.0, 0.0, 1.0)
    origin_mm: tuple[float, float, float] = (0.0, 0.0, 0.0)
    home: float = 0.0
    units: str = "rad"


@dataclass(frozen=True)
class LinkSpec:
    node: str
    parent: Optional[str] = None
    joint: Optional[LinkJointSpec] = None


@dataclass(frozen=True)
class BodySpec:
    node: str
    mass_kg: float = 0.5
    com_mm: tuple[float, float, float] = (0.0, 0.0, 0.0)
    inertia_kg_m2: tuple[float, ...] = (0.002, 0.002, 0.002, 0.0, 0.0, 0.0)
    bbox_min_mm: Optional[tuple[float, float, float]] = None
    bbox_max_mm: Optional[tuple[float, float, float]] = None


@dataclass(frozen=True)
class RobotSpec:
    id: str
    name: str
    manufacturer: str
    model_number: str
    category: str
    dof: int
    floating: Optional[str]
    fidelity: str
    dimensions_mm: Optional[tuple[float, float, float]]
    driver_format: Optional[str]
    product_url: Optional[str]
    source: Optional[dict[str, Any]]
    upstream_mjcf: Optional[dict[str, Any]]
    kinematics: Optional[dict[str, Any]]
    joints: tuple[JointSpec, ...] = field(default_factory=tuple)
    links: tuple[LinkSpec, ...] = field(default_factory=tuple)
    bodies: tuple[BodySpec, ...] = field(default_factory=tuple)

    @property
    def slug(self) -> str:
        return self.id

    @property
    def vendor(self) -> str:
        return self.manufacturer

    @property
    def license(self) -> str:
        return str((self.source or {}).get("license") or "unknown")

    @property
    def source_url(self) -> Optional[str]:
        return (self.source or {}).get("url")

    @property
    def has_upstream_mjcf(self) -> bool:
        return bool(self.upstream_mjcf and self.upstream_mjcf.get("base") and self.upstream_mjcf.get("mjcf"))

    def joint_map(self) -> dict[str, JointSpec]:
        return {j.name: j for j in self.joints}

    def body_map(self) -> dict[str, BodySpec]:
        return {b.node: b for b in self.bodies}

    def summary(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "manufacturer": self.manufacturer,
            "category": self.category,
            "dof": self.dof,
            "floating": self.floating is not None,
            "license": self.license,
            "has_upstream_mjcf": self.has_upstream_mjcf,
            "dimensions_mm": list(self.dimensions_mm) if self.dimensions_mm else None,
        }


def _parse_robot(raw: dict[str, Any]) -> RobotSpec:
    joints = tuple(
        JointSpec(
            name=j["name"],
            min=float(j["min"]),
            max=float(j["max"]),
            home=float(j.get("home", 0.0)),
            channel=str(j.get("channel", "joints")),
            kp=j.get("kp"),
            kv=j.get("kv"),
            armature=j.get("armature"),
            damping=j.get("damping"),
            friction=j.get("friction"),
            max_torque_nm=j.get("max_torque_nm"),
            max_velocity_rad_s=j.get("max_velocity_rad_s"),
        )
        for j in raw.get("joints", [])
    )
    links = tuple(
        LinkSpec(
            node=l["node"],
            parent=l.get("parent"),
            joint=(
                LinkJointSpec(
                    name=l["joint"]["name"],
                    type=str(l["joint"].get("type", "revolute")),
                    axis=tuple(float(v) for v in (l["joint"].get("axis") or (0, 0, 1))[:3]),  # type: ignore[arg-type]
                    origin_mm=tuple(float(v) for v in (l["joint"].get("origin_mm") or (0, 0, 0))[:3]),  # type: ignore[arg-type]
                    home=float(l["joint"].get("home", 0.0)),
                    units=str(l["joint"].get("units", "rad")),
                )
                if l.get("joint")
                else None
            ),
        )
        for l in raw.get("links", [])
    )
    bodies = tuple(
        BodySpec(
            node=b["node"],
            mass_kg=float(b.get("mass_kg", 0.5)),
            com_mm=tuple(float(v) for v in (b.get("com_mm") or (0, 0, 0))[:3]),  # type: ignore[arg-type]
            inertia_kg_m2=tuple(float(v) for v in (b.get("inertia_kg_m2") or (0.002, 0.002, 0.002, 0, 0, 0))),
            bbox_min_mm=tuple(float(v) for v in b["bbox_mm"]["min_mm"][:3]) if b.get("bbox_mm") else None,  # type: ignore[arg-type]
            bbox_max_mm=tuple(float(v) for v in b["bbox_mm"]["max_mm"][:3]) if b.get("bbox_mm") else None,  # type: ignore[arg-type]
        )
        for b in raw.get("bodies", [])
    )
    dims = raw.get("dimensions_mm")
    return RobotSpec(
        id=raw["id"],
        name=raw["name"],
        manufacturer=raw.get("manufacturer", ""),
        model_number=raw.get("model_number", ""),
        category=raw.get("category", "other"),
        dof=int(raw.get("dof", len(joints))),
        floating=raw.get("floating"),
        fidelity=raw.get("fidelity", ""),
        dimensions_mm=tuple(float(v) for v in dims[:3]) if dims and len(dims) >= 3 else None,  # type: ignore[arg-type]
        driver_format=raw.get("driver_format"),
        product_url=raw.get("product_url"),
        source=raw.get("source"),
        upstream_mjcf=raw.get("upstream_mjcf"),
        kinematics=raw.get("kinematics"),
        joints=joints,
        links=links,
        bodies=bodies,
    )


class RobotCatalog:
    """In-memory index of all articulated robots in the CommandAGI Assets Library."""

    def __init__(self, robots: list[RobotSpec], metadata: dict[str, Any]):
        self._robots = tuple(robots)
        self._by_id = {r.id: r for r in robots}
        self.metadata = metadata

    def __len__(self) -> int:
        return len(self._robots)

    def __iter__(self):
        return iter(self._robots)

    def __contains__(self, robot_id: str) -> bool:
        return robot_id in self._by_id

    def get(self, robot_id: str) -> RobotSpec:
        if robot_id in self._by_id:
            return self._by_id[robot_id]
        # Friendly alias matching (e.g. "g1" -> "unitree-g1", "ur5e" -> "universal-robots-ur5e")
        norm = robot_id.strip().lower().replace("_", "-")
        aliases = {
            "g1": "unitree-g1",
            "g1-dex3": "unitree-g1-dex3",
            "panda": "franka-emika-panda",
            "franka": "franka-emika-panda",
            "fr3": "franka-research-3",
            "ur5e": "universal-robots-ur5e",
            "ur10e": "universal-robots-ur10e",
            "xarm7": "ufactory-xarm7",
            "spot": "boston-dynamics-spot",
            "shadow": "shadow-hand-right",
            "allegro": "wonik-allegro-hand-right",
            "apollo": "apptronik-apollo",
            "centaur": "commandagi-centaur-001",
            "deskassistant": "commandagi-deskassistant-002",
        }
        if norm in aliases and aliases[norm] in self._by_id:
            return self._by_id[aliases[norm]]
        if norm in self._by_id:
            return self._by_id[norm]
        close = [r.id for r in self._robots if norm in r.id.lower() or norm in r.name.lower()][:8]
        hint = f" Did you mean: {', '.join(close)}?" if close else ""
        raise KeyError(f"Unknown CommandAGI robot '{robot_id}'.{hint}")

    def list(
        self,
        *,
        category: Optional[str] = None,
        min_dof: Optional[int] = None,
        max_dof: Optional[int] = None,
        manufacturer: Optional[str] = None,
        has_upstream_mjcf: Optional[bool] = None,
    ) -> list[RobotSpec]:
        out = list(self._robots)
        if category is not None:
            c = category.lower()
            out = [r for r in out if r.category.lower() == c]
        if min_dof is not None:
            out = [r for r in out if r.dof >= min_dof]
        if max_dof is not None:
            out = [r for r in out if r.dof <= max_dof]
        if manufacturer is not None:
            m = manufacturer.lower()
            out = [r for r in out if m in r.manufacturer.lower()]
        if has_upstream_mjcf is not None:
            out = [r for r in out if r.has_upstream_mjcf is has_upstream_mjcf]
        return out

    @classmethod
    def load(cls, path: Optional[Path] = None) -> "RobotCatalog":
        return load_catalog(path)

    def search(self, query: Optional[str] = None, *, category: Optional[str] = None, limit: int = 100) -> list[RobotSpec]:
        pool = self.list(category=category) if category else list(self._robots)
        if not query or not query.strip():
            return pool[:limit]
        q = query.strip().lower()
        tokens = q.split()
        scored: list[tuple[int, RobotSpec]] = []
        for r in pool:
            hay = f"{r.id} {r.name} {r.manufacturer} {r.model_number} {r.category}".lower()
            if all(t in hay for t in tokens):
                score = 0
                if r.id.lower() == q:
                    score += 100
                elif r.id.lower().startswith(q):
                    score += 50
                if q in r.name.lower():
                    score += 20
                scored.append((score, r))
        scored.sort(key=lambda x: (-x[0], x[1].id))
        return [r for _, r in scored[:limit]]

    def categories(self) -> dict[str, int]:
        counts: dict[str, int] = {}
        for r in self._robots:
            counts[r.category] = counts.get(r.category, 0) + 1
        return dict(sorted(counts.items(), key=lambda kv: (-kv[1], kv[0])))


@lru_cache(maxsize=1)
def load_catalog(path: Optional[Path] = None) -> RobotCatalog:
    p = path or _DATA_PATH
    with gzip.open(p, "rt", encoding="utf-8") as f:
        raw = json.load(f)
    robots = [_parse_robot(r) for r in raw["robots"]]
    meta = {k: v for k, v in raw.items() if k != "robots"}
    return RobotCatalog(robots, meta)


def list_robots(**kwargs: Any) -> list[RobotSpec]:
    """List articulated robots from the CommandAGI Assets Library with optional filters."""
    return load_catalog().list(**kwargs)


def search_robots(query: str, *, limit: int = 25) -> list[RobotSpec]:
    """Search the CommandAGI robot library by id, name, manufacturer, or category."""
    return load_catalog().search(query, limit=limit)


def get_robot(robot_id: str) -> RobotSpec:
    """Look up a CommandAGI robot by id or friendly alias (e.g. ``'unitree-g1'``, ``'franka-emika-panda'``)."""
    return load_catalog().get(robot_id)


def fetch_upstream_mjcf(
    robot: str | RobotSpec,
    *,
    cache_dir: Optional[Path] = None,
    verify_sha256: bool = True,
    timeout: float = 30.0,
) -> Path:
    """JIT-download a robot's pinned upstream MJCF + STL/OBJ meshes directly from GitHub.

    Files are verified against the CommandAGI library's pinned SHA-256 digests and cached
    under ``~/.cache/commandagi/robots/<robot_id>/``. Returns the local path to the MJCF file.
    """
    spec = get_robot(robot) if isinstance(robot, str) else robot
    if not spec.has_upstream_mjcf or not spec.upstream_mjcf:
        raise ValueError(f"Robot '{spec.id}' has no upstream MJCF manifest; use model_mode='instant'.")
    base = spec.upstream_mjcf["base"].rstrip("/") + "/"
    mjcf_rel = spec.upstream_mjcf["mjcf"]
    files: dict[str, str] = spec.upstream_mjcf.get("files") or {mjcf_rel: ""}

    root = (cache_dir or (Path.home() / ".cache" / "commandagi" / "robots")) / spec.id
    root.mkdir(parents=True, exist_ok=True)

    for rel, expected_sha in files.items():
        dst = root / rel
        if dst.exists():
            if not verify_sha256 or not expected_sha:
                continue
            if hashlib.sha256(dst.read_bytes()).hexdigest() == expected_sha:
                continue
        dst.parent.mkdir(parents=True, exist_ok=True)
        url = base + rel.lstrip("/")
        req = urllib.request.Request(url, headers={"User-Agent": "embodied-computer-world/0.1"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = resp.read()
        if verify_sha256 and expected_sha:
            got = hashlib.sha256(data).hexdigest()
            if got != expected_sha:
                raise RuntimeError(f"SHA-256 mismatch for {url}: expected {expected_sha}, got {got}")
        dst.write_bytes(data)

    return root / mjcf_rel
