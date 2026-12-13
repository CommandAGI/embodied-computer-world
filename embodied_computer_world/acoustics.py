"""Physical 3D stereo binaural acoustics synthesizer for CommandAGI Embodied Computer World.

Converts live CommandAGI `SimEngine` contact impulses, switch actuations, dusty key rubs,
mouse microswitches, mousepad friction scrapes, and desk collisions into stereo PCM waveforms
spatialized to the robot's live left/right head microphones (distance attenuation + ILD + ITD).

Outputs:
  - 16 kHz stereo float32 chunks `(2, N)` for RL `obs["audio"]`
  - Optional 44.1 kHz stereo float32 continuous recording buffer + WAV export for videos
"""

from __future__ import annotations

import math
import wave
from pathlib import Path
from typing import Any

import numpy as np

SPEED_OF_SOUND_MPS = 343.0
PC_TOWER_POS = np.array([0.47, 0.52, 0.91], dtype=np.float64)


class BinauralAcousticSynthesizer:
    """Real-time physical stereo microphone synthesizer driven by CommandAGI SimEngine events."""

    def __init__(
        self,
        sample_rate: int = 16_000,
        seed: int = 42,
        ambient_level: float = 0.018,
    ) -> None:
        self.sample_rate = int(sample_rate)
        self.ambient_level = float(ambient_level)
        self._rng = np.random.default_rng(seed)
        self._phase_time = 0.0
        # Ring tail buffer so sounds starting near the end of one step ring naturally into the next
        self._tail = np.zeros((2, int(self.sample_rate * 0.25)), dtype=np.float32)

    def reset(self, seed: int | None = None) -> None:
        if seed is not None:
            self._rng = np.random.default_rng(seed)
        self._phase_time = 0.0
        self._tail.fill(0.0)

    def _spatialize(
        self,
        mono: np.ndarray,
        source_pos: list[float] | np.ndarray,
        head_ears: dict[str, Any] | None,
    ) -> np.ndarray:
        """Spatialize a mono physical sound source to the robot's left/right head microphones."""
        src = np.asarray(source_pos, dtype=np.float64)
        if head_ears and "left" in head_ears and "right" in head_ears:
            ear_l = np.asarray(head_ears["left"], dtype=np.float64)
            ear_r = np.asarray(head_ears["right"], dtype=np.float64)
            head_pos = np.asarray(head_ears.get("head_pos", (ear_l + ear_r) * 0.5), dtype=np.float64)
            right_dir = np.asarray(head_ears.get("right_dir", [1.0, 0.0, 0.0]), dtype=np.float64)
        else:
            ear_l = np.array([-0.085, -0.08, 1.18], dtype=np.float64)
            ear_r = np.array([0.085, -0.08, 1.18], dtype=np.float64)
            head_pos = np.array([0.0, -0.08, 1.18], dtype=np.float64)
            right_dir = np.array([1.0, 0.0, 0.0], dtype=np.float64)

        dl = float(np.linalg.norm(src - ear_l))
        dr = float(np.linalg.norm(src - ear_r))
        d_center = max(0.05, float(np.linalg.norm(src - head_pos)))

        # Distance attenuation (realistic near-field microphone gain)
        atten = 0.55 / ((0.22 + d_center) ** 1.15)

        # Interaural Level Difference (ILD) from head shadow
        vec = (src - head_pos) / d_center
        pan = float(np.clip(np.dot(vec, right_dir), -1.0, 1.0))  # -1 left, +1 right
        gain_l = atten * (0.78 - 0.34 * pan)
        gain_r = atten * (0.78 + 0.34 * pan)

        # Interaural Time Difference (ITD) in samples
        dt_sec = (dr - dl) / SPEED_OF_SOUND_MPS
        delay_samples = int(round(abs(dt_sec) * self.sample_rate))
        delay_samples = min(delay_samples, max(1, int(0.001 * self.sample_rate)))

        n = len(mono)
        out = np.zeros((2, n + delay_samples), dtype=np.float32)
        if dt_sec >= 0:
            # Closer to left ear -> right ear delayed
            out[0, :n] = mono * gain_l
            out[1, delay_samples : delay_samples + n] = mono * gain_r
        else:
            # Closer to right ear -> left ear delayed
            out[0, delay_samples : delay_samples + n] = mono * gain_l
            out[1, :n] = mono * gain_r
        return out

    def _synth_event(self, ev: dict[str, Any], dt_step: float) -> np.ndarray:
        sr = self.sample_rate
        kind = ev.get("kind", "")
        impulse = float(ev.get("impulse", 0.5))
        dust = float(ev.get("dust_level", 0.0))

        if kind == "key_click":
            # Crisp mechanical switch tactile leaf snap + optional dusty gritty rub
            dur = 0.018
            t = np.arange(int(sr * dur), dtype=np.float32) / sr
            f1 = 2900.0 + float(self._rng.uniform(-350, 450))
            f2 = 4800.0 + float(self._rng.uniform(-400, 600))
            env = np.exp(-t / 0.0022)
            click = (0.55 * np.sin(2 * np.pi * f1 * t) + 0.35 * np.sin(2 * np.pi * f2 * t)) * env
            transient = self._rng.normal(0.0, 0.35, size=len(t)).astype(np.float32) * np.exp(-t / 0.0011)
            sig = click + transient
            if dust > 0.2:
                # Gritty high-frequency dust friction crunch inside switch stem
                grit = self._rng.normal(0.0, 1.0, size=len(t)).astype(np.float32)
                grit = np.diff(grit, prepend=0.0) * 0.45 * dust * np.exp(-t / 0.0065)
                sig = sig + grit
            return (sig * (0.45 + 0.45 * impulse)).astype(np.float32)

        if kind == "key_bottom_out":
            # Mechanical keycap bottom-out "thock" tailored by key size class!
            sclass = ev.get("sound_class", "alpha")
            dur = 0.048 if sclass == "space" else 0.032
            t = np.arange(int(sr * dur), dtype=np.float32) / sr
            if sclass == "space":
                f0, f1, decay = 172.0, 355.0, 0.014
            elif sclass == "enter":
                f0, f1, decay = 255.0, 540.0, 0.010
            elif sclass == "mod":
                f0, f1, decay = 340.0, 720.0, 0.008
            else:
                f0, f1, decay = 460.0 + float(self._rng.uniform(-45, 45)), 1040.0, 0.0065

            thock = (
                0.75 * np.sin(2 * np.pi * f0 * t) * np.exp(-t / decay)
                + 0.42 * np.sin(2 * np.pi * f1 * t) * np.exp(-t / (decay * 0.6))
                + self._rng.normal(0.0, 0.28, size=len(t)).astype(np.float32) * np.exp(-t / 0.0018)
            )
            if sclass in ("space", "enter"):
                # Wire stabilizer subtle rattle
                rattle = 0.20 * np.sin(2 * np.pi * 1950.0 * t) * np.exp(-np.abs(t - 0.006) / 0.004)
                thock = thock + rattle
            return (thock * (0.55 + 0.40 * impulse)).astype(np.float32)

        if kind == "key_release":
            # Higher-pitched plastic top-housing upstroke clack
            dur = 0.016
            t = np.arange(int(sr * dur), dtype=np.float32) / sr
            f = 1550.0 + float(self._rng.uniform(-220, 280))
            sig = (0.45 * np.sin(2 * np.pi * f * t) + 0.25 * self._rng.normal(0, 1, len(t))) * np.exp(-t / 0.0024)
            return (sig * (0.28 + 0.22 * impulse)).astype(np.float32)

        if kind in ("mouse_click_down", "mouse_click_up"):
            # Crisp Omron microswitch snap
            dur = 0.014
            t = np.arange(int(sr * dur), dtype=np.float32) / sr
            is_down = kind == "mouse_click_down"
            f1 = 3850.0 if is_down else 4450.0
            f2 = 6400.0 if is_down else 7100.0
            gain = 0.85 if is_down else 0.50
            sig = (
                0.65 * np.sin(2 * np.pi * f1 * t) * np.exp(-t / 0.0015)
                + 0.45 * np.sin(2 * np.pi * f2 * t) * np.exp(-t / 0.0010)
                + 0.35 * self._rng.normal(0, 1, len(t)) * np.exp(-t / 0.0009)
            )
            return (sig * gain).astype(np.float32)

        if kind == "mouse_slide":
            # Continuous fabric mousepad scraping friction noise proportional to speed * local friction
            speed = float(ev.get("speed", 0.1))
            mu = float(ev.get("friction", 0.3))
            n = max(64, int(sr * max(0.025, dt_step)))
            noise = self._rng.normal(0.0, 1.0, size=n).astype(np.float32)
            # Simple 1-pole bandpass-like cloth scrape shaping
            k = min(0.85, 0.25 + 0.35 * mu)
            shaped = np.empty_like(noise)
            acc = 0.0
            for i in range(n):
                acc = acc * (1.0 - k) + noise[i] * k
                shaped[i] = noise[i] - acc * 0.7
            # Smooth Hann-like envelope so step chunks stitch seamlessly
            win = np.hanning(n).astype(np.float32)
            amp = min(0.45, 0.14 * speed * (0.5 + 1.8 * mu) * (0.8 + 0.5 * dust))
            return (shaped * win * amp).astype(np.float32)

        if kind == "desk_impact":
            # Deep hollow wooden desk knock
            dur = 0.085
            t = np.arange(int(sr * dur), dtype=np.float32) / sr
            sig = (
                0.90 * np.sin(2 * np.pi * 118.0 * t) * np.exp(-t / 0.022)
                + 0.55 * np.sin(2 * np.pi * 242.0 * t) * np.exp(-t / 0.013)
                + 0.28 * np.sin(2 * np.pi * 510.0 * t) * np.exp(-t / 0.006)
                + 0.40 * self._rng.normal(0, 1, len(t)) * np.exp(-t / 0.003)
            )
            amp = min(1.0, 0.32 * math.sqrt(max(0.05, impulse)))
            return (sig * amp).astype(np.float32)

        if kind in ("chassis_impact", "mouse_bump"):
            # Plastic/aluminum chassis knock
            dur = 0.045
            t = np.arange(int(sr * dur), dtype=np.float32) / sr
            f0 = 330.0 if kind == "chassis_impact" else 420.0
            sig = (
                0.75 * np.sin(2 * np.pi * f0 * t) * np.exp(-t / 0.010)
                + 0.45 * np.sin(2 * np.pi * (f0 * 2.25) * t) * np.exp(-t / 0.005)
                + 0.30 * self._rng.normal(0, 1, len(t)) * np.exp(-t / 0.002)
            )
            amp = min(0.95, 0.28 * math.sqrt(max(0.05, impulse)))
            return (sig * amp).astype(np.float32)

        return np.zeros(0, dtype=np.float32)

    def synthesize_step(
        self,
        acoustic_events: list[dict[str, Any]],
        head_ears: dict[str, Any] | None = None,
        dt_step: float = 0.05,
    ) -> np.ndarray:
        """Synthesize one control step of stereo binaural audio -> shape `(2, N)` float32 in `[-1, 1]`."""
        n = max(1, int(round(self.sample_rate * dt_step)))
        buf_len = max(n + self._tail.shape[1], int(self.sample_rate * 0.25))
        mix = np.zeros((2, buf_len), dtype=np.float32)

        # Carry over acoustic reverb/decay tail from previous step
        tlen = min(self._tail.shape[1], buf_len)
        mix[:, :tlen] += self._tail[:, :tlen]

        # 1. Continuous ambient workstation PC fan hum (spatialized to right-rear PC tower) + room noise
        if self.ambient_level > 0:
            t = self._phase_time + np.arange(n, dtype=np.float64) / self.sample_rate
            fan = (
                0.55 * np.sin(2 * np.pi * 118.0 * t)
                + 0.25 * np.sin(2 * np.pi * 236.0 * t + 0.7)
                + 0.12 * np.sin(2 * np.pi * 354.0 * t + 1.3)
                + 0.30 * self._rng.normal(0.0, 1.0, size=n)
            ).astype(np.float32) * self.ambient_level
            fan_st = self._spatialize(fan, PC_TOWER_POS, head_ears)
            m = min(fan_st.shape[1], buf_len)
            mix[:, :m] += fan_st[:, :m]
            # Faint microphone electronic floor
            mix[:, :n] += self._rng.normal(0.0, self.ambient_level * 0.18, size=(2, n)).astype(np.float32)

        self._phase_time += n / self.sample_rate

        # 2. Mix each physical CommandAGI SimEngine contact/switch event with slight natural sub-step offset
        n_ev = len(acoustic_events)
        for idx, ev in enumerate(acoustic_events):
            mono = self._synth_event(ev, dt_step)
            if mono.size == 0:
                continue
            pos = ev.get("pos", [0.0, 0.28, 0.76])
            stereo = self._spatialize(mono, pos, head_ears)
            # Spread multiple events across the 50 ms step slightly so simultaneous scrapes/clicks sound natural
            offset = int((idx / max(1, n_ev)) * min(n // 2, int(self.sample_rate * 0.025)))
            end = min(buf_len, offset + stereo.shape[1])
            mix[:, offset:end] += stereo[:, : end - offset]

        # Save remaining ring tail for next step
        rem = min(self._tail.shape[1], buf_len - n)
        self._tail.fill(0.0)
        if rem > 0:
            self._tail[:, :rem] = mix[:, n : n + rem]

        # Soft-clip limiter (tanh) to prevent digital distortion on hard desk slams
        chunk = np.tanh(mix[:, :n] * 1.15).astype(np.float32)
        return chunk


def write_stereo_wav(path: str | Path, chunks: list[np.ndarray], sample_rate: int = 44_100) -> Path:
    """Write a sequence of `(2, N)` float32 stereo chunks to a standard 16-bit stereo WAV file."""
    out = Path(path)
    out.parent.mkdir(parents=True, exist_ok=True)
    if chunks:
        full = np.concatenate(chunks, axis=1)
    else:
        full = np.zeros((2, sample_rate // 10), dtype=np.float32)
    clipped = np.clip(full, -1.0, 1.0)
    interleaved = np.empty(clipped.shape[1] * 2, dtype=np.int16)
    interleaved[0::2] = (clipped[0] * 32767.0).astype(np.int16)
    interleaved[1::2] = (clipped[1] * 32767.0).astype(np.int16)

    with wave.open(str(out), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(int(sample_rate))
        wf.writeframes(interleaved.tobytes())
    return out
