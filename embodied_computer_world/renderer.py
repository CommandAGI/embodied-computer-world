"""MuJoCo offscreen renderer with live OS framebuffer texture upload & real-world camera effects.

Every time the simulated OS draws a new frame, :meth:`WorkstationRenderer.upload_screen`
copies the RGB framebuffer directly into MuJoCo's ``screen_tex`` texture buffer and uploads
it to the active OpenGL context (``mujoco.mjr_uploadTexture``). The robot's egocentric camera
literally looks at the physical 3D monitor with real perspective, lighting, glare, optical
defocus, and sensor noise!
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

import mujoco
import numpy as np
from PIL import Image, ImageFilter


@dataclass
class CameraRealismConfig:
    """Real-world optical & sensor degradation applied to robot camera observations."""

    enabled: bool = False
    blur_radius: float = 0.0        # optical defocus / motion blur (px)
    noise_std: float = 0.0          # CMOS read/shot noise (0..255 scale)
    exposure_gain: float = 1.0      # multiplicative brightness
    glare_strength: float = 0.0     # subtle screen/lens glare overlay (0..1)
    glare_center: tuple[float, float] = (0.35, 0.30)  # normalized (x, y)


class WorkstationRenderer:
    """Manages MuJoCo offscreen rendering and dynamic live-screen texture updates."""

    def __init__(
        self,
        model: mujoco.MjModel,
        *,
        width: int = 320,
        height: int = 240,
        realism: Optional[CameraRealismConfig] = None,
    ):
        self.model = model
        self.width = int(width)
        self.height = int(height)
        self.realism = realism or CameraRealismConfig()
        self._renderer = mujoco.Renderer(model, height=self.height, width=self.width)
        self._tex_id = mujoco.mj_name2id(model, mujoco.mjtObj.mjOBJ_TEXTURE, "screen_tex")
        if self._tex_id >= 0:
            self._tex_w = int(model.tex_width[self._tex_id])
            self._tex_h = int(model.tex_height[self._tex_id])
            self._tex_adr = int(model.tex_adr[self._tex_id])
            self._tex_nchan = int(model.tex_nchannel[self._tex_id])
        else:
            self._tex_w = self._tex_h = self._tex_adr = self._tex_nchan = 0
        self._rng = np.random.default_rng(0)

    def seed(self, seed: int) -> None:
        self._rng = np.random.default_rng(seed)

    def upload_screen(self, rgb: np.ndarray) -> None:
        """Upload a live OS RGB framebuffer ``(H, W, 3)`` uint8 onto the 3D monitor's ``screen_tex``."""
        if self._tex_id < 0:
            return
        if rgb.shape[0] != self._tex_h or rgb.shape[1] != self._tex_w:
            img = Image.fromarray(rgb[..., :3].astype(np.uint8)).resize((self._tex_w, self._tex_h), Image.BILINEAR)
            arr = np.asarray(img, dtype=np.uint8)
        else:
            arr = np.ascontiguousarray(rgb[..., :3], dtype=np.uint8)

        # MuJoCo 2D textures use bottom-to-top rows on box faces; flip vertically so top of screen is +Y up.
        flipped = np.ascontiguousarray(arr[::-1, :, :])
        n_px = self._tex_w * self._tex_h
        if self._tex_nchan == 4:
            rgba = np.empty((self._tex_h, self._tex_w, 4), dtype=np.uint8)
            rgba[..., :3] = flipped
            rgba[..., 3] = 255
            flat = rgba.reshape(-1)
        else:
            flat = flipped.reshape(-1)
        end = self._tex_adr + n_px * self._tex_nchan
        self.model.tex_data[self._tex_adr:end] = flat

        # Push updated pixels into MuJoCo's GPU/GL texture context
        mjr_ctx = getattr(self._renderer, "_mjr_context", None)
        gl_ctx = getattr(self._renderer, "_gl_context", None)
        if gl_ctx is not None:
            gl_ctx.make_current()
        if mjr_ctx is not None:
            mujoco.mjr_uploadTexture(self.model, mjr_ctx, self._tex_id)

    def _apply_realism(self, img: np.ndarray) -> np.ndarray:
        r = self.realism
        if not r.enabled:
            return img
        out = img
        if r.blur_radius > 0.05:
            out = np.asarray(Image.fromarray(out).filter(ImageFilter.GaussianBlur(radius=r.blur_radius)), dtype=np.uint8)
        f = out.astype(np.float32)
        if abs(r.exposure_gain - 1.0) > 1e-3:
            f *= float(r.exposure_gain)
        if r.glare_strength > 1e-3:
            h, w = f.shape[:2]
            yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
            gx = r.glare_center[0] * w
            gy = r.glare_center[1] * h
            sigma = 0.24 * max(w, h)
            spot = np.exp(-((xx - gx) ** 2 + (yy - gy) ** 2) / (2.0 * sigma * sigma))
            f += (spot[..., None] * (255.0 * float(r.glare_strength)))
        if r.noise_std > 1e-3:
            f += self._rng.normal(0.0, float(r.noise_std), size=f.shape).astype(np.float32)
        return np.clip(f, 0, 255).astype(np.uint8)

    def render(self, data: mujoco.MjData, camera: str = "head_cam", *, apply_realism: bool = True) -> np.ndarray:
        self._renderer.update_scene(data, camera=camera)
        frame = self._renderer.render()
        return self._apply_realism(frame) if apply_realism else frame

    def close(self) -> None:
        if self._renderer is not None:
            self._renderer.close()
            self._renderer = None
