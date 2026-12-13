"""Mac Studio backing worker. Input and output stay in a per-request directory."""
import json
from pathlib import Path
import sys
import wave

import numpy as np
from scipy.signal import correlate, find_peaks

RATE = 44100
MODEL = 'htdemucs_6s'
STEMS = ('drums', 'bass', 'other', 'vocals', 'piano')


def beat_grid(track):
    """Estimate constant tempo and a beat (not necessarily bar one) in source seconds."""
    # 10 ms bins. Use channel energies so out-of-phase percussion survives.
    hop = RATE // 100
    frames = track.shape[1] // hop
    if frames < 150:
        return None
    blocks = track[:, :frames*hop].reshape(2, frames, hop)
    env = np.sqrt(np.mean(blocks**2, axis=(0, 2)))
    if env.max() < 1e-5:
        return None
    env = np.log1p(100 * env / env.max())
    flux = np.maximum(0, np.diff(env, prepend=0))
    peaks, _ = find_peaks(np.r_[0, flux, 0], distance=10, prominence=.12*flux.max())
    peaks = peaks - 1
    if len(peaks) < 4:
        return None

    # Score periodicity at a beat and its multiples. Penalize implausible
    # half/double tempos gently, keeping sparse slow grooves possible.
    onset = np.zeros(frames)
    onset[peaks] = np.sqrt(flux[peaks])
    smooth = np.convolve(onset, [1, 2, 3, 2, 1])
    corr = correlate(smooth, smooth, mode='full')[len(smooth)-1:]
    if corr[0] <= 0:
        return None
    corr = corr / corr[0]
    lags = np.arange(6000/210, min(6000/35, frames/3), .05)
    score = sum(np.interp(lags*k, np.arange(len(corr)), corr, right=0)/k
                for k in range(1, 6))
    score *= np.exp(-.38*np.log(6000/lags/112)**2)
    if score.max() < .32:
        return None
    period = lags[score.argmax()]
    # Coarse correlation can snap a 46.875-bin pulse to a nearby lag.
    # Refine it over longer beat intervals before folding a whole song.
    if frames > 16*period:
        candidates = np.linspace(period-1, period+1, 401)
        multiples = np.arange(1, min(65, int(frames/period/2)))
        alignment = np.interp(candidates[:,None]*multiples, np.arange(len(corr)), corr)
        period = candidates[alignment.sum(axis=1).argmax()]
    # Fit the phase over the full take. A fractional period matters for
    # long songs: rounding to a whole BPM would drift by several beats.
    weights = onset[peaks]
    for _ in range(3):
        bins = np.round(peaks % period).astype(int) % round(period)
        hist = np.bincount(bins, weights, minlength=round(period))
        phase = sum(np.roll(hist, i)*(4-abs(i)) for i in range(-3, 4)).argmax()
        index = np.round((peaks-phase)/period)
        good = np.abs(peaks-phase-index*period) < min(6, period*.16)
        if good.sum() < 4 or weights[good].sum() < .23*weights.sum():
            return None
        period, phase = np.polyfit(index[good], peaks[good], 1, w=weights[good])
    bpm = round(float(6000/period), 2)
    if not 35 <= bpm <= 210:
        return None
    offset = (phase+.5) % period
    if period-offset < 1:
        offset = 0
    return {'bpm': bpm, 'offsetMs': round(float(offset)*10)}


def rms(x):
    return float(np.sqrt(np.mean(x**2)))


def mix_backing(source, stems):
    """Sum the five named non-guitar stems, never silently substitute the source."""
    if any(stems[k].shape != source.shape or not np.isfinite(stems[k]).all()
           for k in (*STEMS, 'guitar')):
        raise ValueError('Invalid separation')
    mix = sum(stems[k] for k in STEMS)
    level = rms(source)
    warning = ''
    if rms(mix) < .1*level:
        warning = 'quiet'
    elif rms(stems['guitar']) < .04*level:
        warning = 'weak'
    grid = beat_grid(stems['drums']) if rms(stems['drums']) > .03*level else None
    grid = grid or beat_grid(source)
    # Only attenuate overloads. Do not amplify bleed from a solo guitar.
    mix *= .98/max(.98, float(np.abs(mix).max()))
    return mix, {'grid': grid, 'warning': warning}


def render(work):
    raw = np.fromfile(work/'audio.pcm', dtype='<i2')
    source = raw.reshape(-1, 2).T.astype(np.float32, order='C') / 32768
    if rms(source) < 1e-5:
        return 2
    try:
        from demucs_mlx import Separator
        import mlx.core as mx
        # A single streaming batch and a bounded Metal cache leave room for
        # the rest of Studio on Macs with 8 GB of unified memory.
        mx.set_cache_limit(256*1024*1024)
        separator = Separator(model=MODEL, seed=0, batch_size=1)
    except (ImportError, OSError, RuntimeError):
        return 3
    with separator:
        if separator.samplerate != RATE or separator.audio_channels != 2:
            raise RuntimeError('Unexpected model format')
        _, stems = separator.separate_tensor(source)
        mix, meta = mix_backing(source, stems)
    with wave.open(str(work/'backing.wav'), 'wb') as f:
        f.setparams((2, 2, RATE, 0, 'NONE', ''))
        f.writeframes(np.rint(mix.T*32767).astype('<i2').tobytes())
    (work/'beats.json').write_text(json.dumps(meta, allow_nan=False))
    return 0


if __name__ == '__main__':
    sys.exit(render(Path.cwd()))
