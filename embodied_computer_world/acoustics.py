"""Physical Modal 3D Stereo Binaural Acoustics Synthesizer for CommandAGI Embodied Computer World.

Replaces synthetic sine-wave beeps with genuine physical-modeling acoustics driven by live
CommandAGI `SimEngine` contact impulses, mechanical keyswitch actuations, dusty switch stem
friction, Omron mouse microswitches, PTFE-on-cloth glides, and wooden desk knocks:
  - Modal resonant impact synthesis (short physical contact force pulse exciting coupled PBT
    keycap cavity, aluminum switch plate, oak desk resonance, copper tactile leaf, and dual-wire
    stabilizer modes — ZERO artificial sine tones!)
  - Frequency-dependent HRTF spatialization (ITD delay + ILD + contralateral head-shadow LPF)
  - Room-authentic early reflections & shaped broadband airflow ambient beds per workplace
    (`office`, `warehouse`, `datacenter`, `cleanroom`, `factory`, `studio`)
  - Outputs 16 kHz stereo chunks `(2, N)` for RL `obs["audio"]` and 44.1 kHz studio stereo WAV
"""

from __future__ import annotations

import math
import wave
from pathlib import Path
from typing import Any

import numpy as np

SPEED_OF_SOUND_MPS = 343.0
PC_TOWER_POS = np.array([0.47, 0.52, 0.91], dtype=np.float64)


def _one_pole_lp(x: np.ndarray, cutoff_hz: float, sr: int) -> np.ndarray:
    """Fast vectorized-friendly 1-pole low-pass filter for head-shadowing & airflow shaping."""
    if x.size == 0 or cutoff_hz >= sr * 0.45:
        return x.astype(np.float32, copy=False)
    alpha = float(1.0 - math.exp(-2.0 * math.pi * cutoff_hz / sr))
    out = np.empty_like(x, dtype=np.float32)
    y = 0.0
    for i in range(x.size):
        y += alpha * (float(x[i]) - y)
        out[i] = y
    return out


def _biquad_bp(x: np.ndarray, freq_hz: float, q: float, sr: int) -> np.ndarray:
    """2nd-order constant-skirt bandpass resonator (physical modal body response)."""
    if x.size == 0 or freq_hz <= 20.0 or freq_hz >= sr * 0.46:
        return np.zeros_like(x, dtype=np.float32)
    w0 = 2.0 * math.pi * freq_hz / sr
    cw = math.cos(w0)
    alpha = math.sin(w0) / (2.0 * max(0.5, q))
    b0 = alpha
    b2 = -alpha
    a0 = 1.0 + alpha
    a1 = -2.0 * cw
    a2 = 1.0 - alpha
    b0 /= a0
    b2 /= a0
    a1 /= a0
    a2 /= a0
    out = np.empty(x.size, dtype=np.float32)
    x1 = x2 = y1 = y2 = 0.0
    for i in range(x.size):
        x0 = float(x[i])
        y0 = b0 * x0 + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1 = x1, x0
        y2, y1 = y1, y0
        out[i] = y0
    return out


class BinauralAcousticSynthesizer:
    """Real-time physically-modeled stereo binaural microphone synthesizer."""

    def __init__(
        self,
        sample_rate: int = 16_000,
        seed: int = 42,
        ambient_level: float = 0.018,
        room_profile: str = "office",
    ) -> None:
        self.sample_rate = int(sample_rate)
        self.ambient_level = float(ambient_level)
        self.room_profile = str(room_profile)
        self._rng = np.random.default_rng(seed)
        self._phase_time = 0.0
        self._tail = np.zeros((2, int(self.sample_rate * 0.30)), dtype=np.float32)
        # Continuous stateful noise-filter memory so ambient airflow stitches with zero click seams!
        self._pink_b = np.zeros(3, dtype=np.float64)
        self._air_lp = 0.0

    def reset(self, seed: int | None = None, room_profile: str | None = None) -> None:
        if seed is not None:
            self._rng = np.random.default_rng(seed)
        if room_profile is not None:
            self.room_profile = str(room_profile)
        self._phase_time = 0.0
        self._tail.fill(0.0)
        self._pink_b.fill(0.0)
        self._air_lp = 0.0

    def _make_contact_excitation(self, n: int, attack_ms: float, decay_ms: float) -> np.ndarray:
        """Short broadband physical impact force pulse (contact friction + micro-asperity burst)."""
        sr = self.sample_rate
        t = np.arange(n, dtype=np.float32) / sr
        t_atk = max(1e-4, attack_ms * 1e-3)
        t_dec = max(2e-4, decay_ms * 1e-3)
        env = (1.0 - np.exp(-t / t_atk)) * np.exp(-t / t_dec)
        noise = self._rng.normal(0.0, 1.0, size=n).astype(np.float32)
        # Add brief physical force impulse at onset
        pulse = np.exp(-((t - t_atk * 0.8) / (t_atk * 0.9)) ** 2).astype(np.float32) * 0.8
        return (noise * env + pulse * 0.45).astype(np.float32)

    def _modal_bank(
        self,
        exc: np.ndarray,
        modes: list[tuple[float, float, float]],
    ) -> np.ndarray:
        """Excite a bank of damped physical resonant modes `[(freq_hz, Q, gain), ...]`."""
        acc = np.zeros_like(exc, dtype=np.float32)
        for freq, q, gain in modes:
            if freq < self.sample_rate * 0.45:
                acc += _biquad_bp(exc, freq, q, self.sample_rate) * gain
        return acc

    def _spatialize(
        self,
        mono: np.ndarray,
        source_pos: list[float] | np.ndarray,
        head_ears: dict[str, Any] | None,
    ) -> np.ndarray:
        """HRTF binaural spatialization: inverse-distance gain + ILD + ITD + head-shadow LPF + room reflections."""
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
        d_center = max(0.06, float(np.linalg.norm(src - head_pos)))

        atten = 0.58 / ((0.22 + d_center) ** 1.12)
        vec = (src - head_pos) / d_center
        pan = float(np.clip(np.dot(vec, right_dir), -1.0, 1.0))  # -1 left, +1 right
        gain_l = atten * (0.80 - 0.34 * pan)
        gain_r = atten * (0.80 + 0.34 * pan)

        # Frequency-dependent head shadowing: far ear loses crisp high frequencies above ~2.2-5 kHz
        sig_l = mono
        sig_r = mono
        if pan > 0.12:
            sig_l = _one_pole_lp(mono, max(1900.0, 5600.0 - pan * 3400.0), self.sample_rate)
        elif pan < -0.12:
            sig_r = _one_pole_lp(mono, max(1900.0, 5600.0 + pan * 3400.0), self.sample_rate)

        dt_sec = (dr - dl) / SPEED_OF_SOUND_MPS
        delay_samples = min(int(round(abs(dt_sec) * self.sample_rate)), max(1, int(0.001 * self.sample_rate)))

        # Room early reflections (desk bounce + side wall reflection scaled by room_profile!)
        sr = self.sample_rate
        if self.room_profile == "warehouse":
            taps = [(0.009, 0.24, 0.18), (0.023, 0.16, 0.21), (0.044, 0.11, 0.12)]
        elif self.room_profile == "studio":
            taps = [(0.0022, 0.08, 0.07)]
        elif self.room_profile in ("datacenter", "factory"):
            taps = [(0.005, 0.20, 0.17), (0.015, 0.12, 0.15)]
        else:
            taps = [(0.0028, 0.18, 0.16), (0.011, 0.09, 0.11)]

        extra = max(delay_samples, max(int(t * sr) for t, _, _ in taps) + 2)
        n = len(mono)
        out = np.zeros((2, n + extra), dtype=np.float32)

        if dt_sec >= 0:
            out[0, :n] += sig_l * gain_l
            out[1, delay_samples : delay_samples + n] += sig_r * gain_r
        else:
            out[0, delay_samples : delay_samples + n] += sig_l * gain_l
            out[1, :n] += sig_r * gain_r

        # Add subtle filtered early room reflections
        refl_src = _one_pole_lp(mono, 3200.0, sr)
        for td, gl, gr in taps:
            d = int(td * sr)
            if d + n <= out.shape[1]:
                out[0, d : d + n] += refl_src * (atten * gl)
                out[1, d : d + n] += refl_src * (atten * gr)
        return out

    def _synth_event(self, ev: dict[str, Any], dt_step: float) -> np.ndarray:
        sr = self.sample_rate
        kind = ev.get("kind", "")
        impulse = float(ev.get("impulse", 0.5))
        dust = float(ev.get("dust_level", 0.0))

        if kind == "key_click":
            # Authentic Cherry MX tactile leaf actuation: fingertip tap + copper leaf click + optional dust stem grit
            n = max(128, int(sr * 0.024))
            exc_tap = self._make_contact_excitation(n, attack_ms=0.25, decay_ms=1.8)
            f_jit = float(self._rng.uniform(0.92, 1.09))
            sig = self._modal_bank(
                exc_tap,
                [
                    (920.0 * f_jit, 3.2, 0.55),   # PBT keycap initial finger contact
                    (3650.0 * f_jit, 7.5, 0.95),  # tactile leaf snap
                    (6100.0 * f_jit, 6.0, 0.55),  # crisp housing transient
                ],
            )
            if dust > 0.18:
                # Micro-granular stem scratchiness inside dusty switch housing
                t = np.arange(n, dtype=np.float32) / sr
                grit_exc = self._rng.normal(0.0, 1.0, size=n).astype(np.float32) * np.exp(-t / 0.008)
                grit = _biquad_bp(grit_exc, 5400.0 * f_jit, 3.5, sr) * (0.52 * dust)
                sig = sig + grit
            return (sig * (0.65 + 0.55 * impulse)).astype(np.float32)

        if kind == "key_bottom_out":
            # Deep physical PBT keycap "thock": coupled keycap cavity + aluminum switch plate + oak desk resonance!
            sclass = ev.get("sound_class", "alpha")
            dur = 0.058 if sclass == "space" else 0.042
            n = max(256, int(sr * dur))
            exc = self._make_contact_excitation(n, attack_ms=0.35, decay_ms=3.2)
            f_jit = float(self._rng.uniform(0.93, 1.07))
            if sclass == "space":
                modes = [
                    (145.0 * f_jit, 4.0, 1.25),   # hollow spacebar cavity thock
                    (315.0 * f_jit, 5.0, 0.95),   # spacebar bar resonance
                    (890.0 * f_jit, 4.5, 0.55),   # aluminum plate coupling
                    (2450.0 * f_jit, 6.5, 0.45),  # stem bottom impact
                ]
            elif sclass == "enter":
                modes = [
                    (195.0 * f_jit, 4.2, 1.10),
                    (460.0 * f_jit, 5.2, 0.85),
                    (1280.0 * f_jit, 5.0, 0.55),
                    (3100.0 * f_jit, 6.0, 0.45),
                ]
            elif sclass == "mod":
                modes = [
                    (240.0 * f_jit, 4.2, 0.95),
                    (590.0 * f_jit, 5.0, 0.80),
                    (1650.0 * f_jit, 5.5, 0.50),
                ]
            else:
                modes = [
                    (280.0 * f_jit, 4.0, 0.85),   # desk + case cavity thock
                    (690.0 * f_jit, 5.2, 0.90),   # thick PBT keycap mode
                    (1950.0 * f_jit, 5.5, 0.58),  # POM stem on bottom housing
                    (3900.0 * f_jit, 6.0, 0.35),  # bright click harmonics
                ]
            sig = self._modal_bank(exc, modes)
            if sclass in ("space", "enter"):
                # Secondary delayed dual-wire stabilizer tick (~3.5 ms after impact)
                d_stab = int(0.0035 * sr)
                if d_stab + 64 < n:
                    s_exc = self._make_contact_excitation(n - d_stab, attack_ms=0.2, decay_ms=1.4)
                    sig[d_stab:] += _biquad_bp(s_exc, 4600.0 * f_jit, 7.0, sr) * 0.38
            return (sig * (0.75 + 0.50 * impulse)).astype(np.float32)

        if kind == "key_release":
            # Crisp lighter plastic upstroke top-out clack
            n = max(128, int(sr * 0.022))
            exc = self._make_contact_excitation(n, attack_ms=0.2, decay_ms=1.5)
            f_jit = float(self._rng.uniform(0.92, 1.08))
            sig = self._modal_bank(
                exc,
                [
                    (1480.0 * f_jit, 5.0, 0.65),
                    (3350.0 * f_jit, 6.5, 0.55),
                ],
            )
            return (sig * (0.42 + 0.25 * impulse)).astype(np.float32)

        if kind in ("mouse_click_down", "mouse_click_up"):
            # Authentic Omron microswitch crisp snap + subtle ABS mouse shell resonance
            n = max(128, int(sr * 0.018))
            is_down = kind == "mouse_click_down"
            exc = self._make_contact_excitation(n, attack_ms=0.12, decay_ms=0.9)
            f_jit = float(self._rng.uniform(0.96, 1.04))
            sig = self._modal_bank(
                exc,
                [
                    (780.0 * f_jit, 3.8, 0.45 if is_down else 0.25),
                    ((3950.0 if is_down else 4650.0) * f_jit, 8.5, 1.15 if is_down else 0.70),
                    ((6800.0 if is_down else 7400.0) * f_jit, 7.0, 0.70 if is_down else 0.42),
                ],
            )
            return (sig * (0.95 if is_down else 0.60)).astype(np.float32)

        if kind == "mouse_slide":
            # Velvety PTFE skates gliding over woven cloth mousepad (modulated by speed & local dust grit!)
            speed = float(ev.get("speed", 0.1))
            mu = float(ev.get("friction", 0.3))
            n = max(96, int(sr * max(0.030, dt_step)))
            noise = self._rng.normal(0.0, 1.0, size=n).astype(np.float32)
            cloth = _biquad_bp(noise, 1350.0 + 450.0 * mu, 1.4, sr) * 0.75
            if dust > 0.15:
                cloth = cloth + _biquad_bp(noise, 4800.0, 2.2, sr) * (0.35 * dust)
            win = np.hanning(n).astype(np.float32)
            amp = min(0.55, 0.22 * speed * (0.55 + 1.6 * mu))
            return (cloth * win * amp).astype(np.float32)

        if kind == "desk_impact":
            # Solid oak/steel desk physical knock (broadband impact through structural bending modes!)
            n = max(256, int(sr * 0.11))
            exc = self._make_contact_excitation(n, attack_ms=0.6, decay_ms=8.5)
            sig = self._modal_bank(
                exc,
                [
                    (108.0, 4.5, 3.2),
                    (228.0, 5.0, 2.1),
                    (490.0, 4.2, 1.1),
                    (1120.0, 3.5, 0.55),
                ],
            )
            amp = min(1.0, 1.05 * math.sqrt(max(0.05, impulse)))
            return (sig * amp).astype(np.float32)

        if kind in ("chassis_impact", "mouse_bump"):
            n = max(160, int(sr * 0.058))
            exc = self._make_contact_excitation(n, attack_ms=0.35, decay_ms=3.8)
            f0 = 310.0 if kind == "chassis_impact" else 440.0
            sig = self._modal_bank(exc, [(f0, 4.8, 1.8), (f0 * 2.3, 5.2, 1.0), (f0 * 4.5, 4.0, 0.45)])
            amp = min(0.95, 0.72 * math.sqrt(max(0.05, impulse)))
            return (sig * amp).astype(np.float32)

        return np.zeros(0, dtype=np.float32)

    def _synth_ambient_bed(self, n: int, head_ears: dict[str, Any] | None) -> np.ndarray:
        """Natural broadband airflow / HVAC / server-fan ambient bed (ZERO artificial pure sine hum!)."""
        sr = self.sample_rate
        white = self._rng.normal(0.0, 1.0, size=n).astype(np.float32)
        # Stateful 3-pole pink/brown airflow shaping so step boundaries are 100% seamless
        pink = np.empty(n, dtype=np.float32)
        b0, b1, b2 = float(self._pink_b[0]), float(self._pink_b[1]), float(self._pink_b[2])
        for i in range(n):
            w = float(white[i])
            b0 = 0.992 * b0 + w * 0.055
            b1 = 0.960 * b1 + w * 0.090
            b2 = 0.780 * b2 + w * 0.140
            pink[i] = b0 + b1 + b2
        self._pink_b[0], self._pink_b[1], self._pink_b[2] = b0, b1, b2

        prof = self.room_profile
        if prof == "datacenter":
            # Broadband 42U server cooling airflow whoosh (rich mid-high turbulent airflow, zero harsh beep)
            air = _one_pole_lp(pink * 0.8 + white * 0.12, 2200.0, sr) * (self.ambient_level * 2.1)
        elif prof == "cleanroom":
            # Smooth laminar HEPA ceiling airflow
            air = _one_pole_lp(pink * 0.7 + white * 0.08, 1600.0, sr) * (self.ambient_level * 1.4)
        elif prof in ("warehouse", "factory"):
            # Deep cavernous industrial HVAC ventilation rumble
            air = _one_pole_lp(pink, 420.0, sr) * (self.ambient_level * 1.9)
        elif prof == "studio":
            # Quiet acoustically treated production room
            air = _one_pole_lp(pink, 600.0, sr) * (self.ambient_level * 0.65)
        else:
            # Quiet natural modern office HVAC + gentle PC tower airflow
            air = _one_pole_lp(pink, 680.0, sr) * (self.ambient_level * 1.15)

        fan_st = self._spatialize(air, PC_TOWER_POS, head_ears)
        out = np.zeros((2, n), dtype=np.float32)
        m = min(fan_st.shape[1], n)
        out[:, :m] += fan_st[:, :m]
        # Subtle decorrelated stereo room air floor
        room_l = _one_pole_lp(self._rng.normal(0.0, self.ambient_level * 0.22, size=n).astype(np.float32), 950.0, sr)
        room_r = _one_pole_lp(self._rng.normal(0.0, self.ambient_level * 0.22, size=n).astype(np.float32), 950.0, sr)
        out[0] += room_l
        out[1] += room_r
        return out

    def synthesize_step(
        self,
        acoustic_events: list[dict[str, Any]],
        head_ears: dict[str, Any] | None = None,
        dt_step: float = 0.05,
    ) -> np.ndarray:
        """Synthesize one control step of stereo binaural audio -> shape `(2, N)` float32 in `[-1, 1]`."""
        n = max(1, int(round(self.sample_rate * dt_step)))
        buf_len = max(n + self._tail.shape[1], int(self.sample_rate * 0.30))
        mix = np.zeros((2, buf_len), dtype=np.float32)

        tlen = min(self._tail.shape[1], buf_len)
        mix[:, :tlen] += self._tail[:, :tlen]

        if self.ambient_level > 0:
            mix[:, :n] += self._synth_ambient_bed(n, head_ears)

        self._phase_time += n / self.sample_rate

        n_ev = len(acoustic_events)
        for idx, ev in enumerate(acoustic_events):
            mono = self._synth_event(ev, dt_step)
            if mono.size == 0:
                continue
            pos = ev.get("pos", [0.0, 0.34, 0.76])
            stereo = self._spatialize(mono, pos, head_ears)
            offset = int((idx / max(1, n_ev)) * n * 0.55)
            end = min(buf_len, offset + stereo.shape[1])
            mix[:, offset:end] += stereo[:, : end - offset]

        out = np.tanh(mix[:, :n] * 1.10).astype(np.float32)
        rem = mix[:, n:]
        self._tail.fill(0.0)
        keep = min(self._tail.shape[1], rem.shape[1])
        if keep > 0:
            self._tail[:, :keep] = rem[:, :keep]
        return out


def write_stereo_wav(path: str | Path, chunks: list[np.ndarray], sample_rate: int = 44_100) -> Path:
    """Write a list of `(2, N)` stereo float32 chunks to a 16-bit PCM WAV file."""
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    if chunks:
        audio = np.concatenate(chunks, axis=1)
    else:
        audio = np.zeros((2, sample_rate), dtype=np.float32)
    interleaved = np.empty(audio.shape[1] * 2, dtype=np.int16)
    clipped = np.clip(audio, -1.0, 1.0)
    interleaved[0::2] = (clipped[0] * 32767.0).astype(np.int16)
    interleaved[1::2] = (clipped[1] * 32767.0).astype(np.int16)
    with wave.open(str(p), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(interleaved.tobytes())
    return p
