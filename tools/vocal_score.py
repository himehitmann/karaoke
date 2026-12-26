"""Optional local WORLD pitch processing for one isolated voice, never a full mix."""
import io
import wave
from functools import lru_cache

EFFECTS = {
    "correct": "Justesse douce · demi-ton le plus proche",
    "expressive": "Parole · accentuer l’intonation",
    "ballad": "Esquisse · ballade et arpèges",
    "pulse": "Esquisse · électro et basse",
}
MAX_SECONDS = 90
STEP = 0.005  # WORLD frame duration in seconds
# Original four-bar patterns. Intervals in semitones, one slot per eighth note.
# Each row contains an upper melody and the supporting chord, bottom note first.
SCORES = {
    "ballad": (82, (
        ((4, 4, 7, 7, 4, 2, 0, 0), (0, 4, 7)),
        ((0, 0, 4, 4, 7, 4, 0, 0), (-3, 0, 4)),
        ((5, 5, 4, 5, 9, 9, 5, 5), (-7, 0, 5)),
        ((7, 7, 5, 5, 2, 2, 2, 0), (-5, -1, 2)),
    )),
    "pulse": (124, (
        ((0, 3, 3, 7, 7, 3, 5, 3), (0, 3, 7)),
        ((7, 7, 5, 2, 2, 5, 2, 2), (-5, -2, 2)),
        ((3, 3, 0, 3, 8, 8, 7, 3), (-4, 0, 3)),
        ((5, 2, 2, 5, 7, 5, 2, 0), (-2, 2, 5)),
    )),
}


@lru_cache(maxsize=1)
def _libraries():
    import numpy as np
    import pyworld as world
    return np, world


def available() -> bool:
    try:
        _, w = _libraries()
        return all(callable(getattr(w, fn, None)) for fn in
                   ("dio", "stonemask", "cheaptrick", "d4c", "synthesize"))
    except (ImportError, OSError, ValueError, AttributeError):
        return False


def _read(raw, np):
    try:
        with wave.open(io.BytesIO(raw), "rb") as wav:
            channels, width, rate, count, compression, _ = wav.getparams()
            if (channels not in (1, 2) or width != 2 or compression != "NONE"
                    or not 16000 <= rate <= 48000):
                raise ValueError("Utilise un WAV PCM 16 bits mono ou stéréo, de 16 à 48 kHz.")
            if not rate // 4 <= count <= rate * MAX_SECONDS:
                raise ValueError(f"Sélectionne de 0,25 à {MAX_SECONDS} s de voix isolée.")
            data = wav.readframes(count)
    except (wave.Error, EOFError) as exc:
        raise ValueError("Fichier WAV illisible.") from exc
    if len(data) != count * channels * width:
        raise ValueError("Fichier WAV incomplet.")
    samples = np.frombuffer(data, dtype="<i2").reshape(count, channels)
    return samples.mean(axis=1, dtype=np.float64) / 32768, rate


def _shape(np, f0, effect):
    """Build a pitch curve without turning breaths and consonants into notes."""
    voiced = f0 > 0
    frames = np.flatnonzero(voiced)
    if frames.size < 20:
        raise ValueError("Voix trop courte ou hauteur indétectable. Choisis une voix isolée.")
    midi = 69 + 12 * np.log2(f0[voiced] / 440)
    # Interpolate for smoothing only. Unvoiced target frames stay exactly zero.
    grid = np.arange(len(f0))
    line = np.interp(grid, frames, midi)
    median = float(np.median(midi))

    def smooth(values, radius):
        kernel = np.hanning(2 * radius + 1)
        return np.convolve(np.pad(values, radius, mode="edge"), kernel / kernel.sum(), "valid")

    start = int(frames[0])
    tonic = round(median) - 4
    if effect == "correct":
        center = smooth(line, 12)
        # Limit the movement to less than half a semitone. Leave vibrato intact.
        contour = line + 0.83 * smooth(np.rint(center) - center, 5)
    elif effect == "expressive":
        contour = line + np.clip(0.35 * (smooth(line, 8) - median), -2, 2)
    else:
        bpm, bars = SCORES[effect]
        notes = np.array([note for phrase, _ in bars for note in phrase])
        steps = np.floor(np.maximum(0, grid - start) * STEP * bpm / 30).astype(int)
        score = tonic + notes[steps % len(notes)]
        # Short portamento between notes and a trace of the original inflection.
        contour = smooth(score, 7) + 0.12 * np.clip(line - smooth(line, 16), -1, 1)
    target = np.zeros_like(f0)
    target[voiced] = 440 * np.exp2((np.clip(contour[voiced], 34, 96) - 69) / 12)
    return target, start * STEP, tonic


def _synthesize(np, world, x, rate, ts, f0, target):
    # Bound the large double-precision spectral matrices. Locate seams in
    # breaths where possible, with context on both sides and a short crossfade.
    out = np.empty_like(x)
    overlap = max(1, round(0.015 * rate))
    left = 0
    while left < len(x):
        right = len(x)
        if right - left > 9 * rate:
            lo, hi = np.searchsorted(ts, [(left / rate) + 6, (left / rate) + 8])
            silence = np.flatnonzero(f0[lo:hi] == 0)
            cut = lo + int(silence[-1]) if silence.size else hi
            right = round(ts[cut] * rate)

        begin = max(0, left - rate // 8)
        end = min(len(x), right + rate // 8)
        i, j = np.searchsorted(ts, [begin / rate, end / rate], side="left")
        # Anchor the local synthesis grid on exactly the same sample as frame i.
        begin = round(ts[i] * rate)
        t = ts[i:j] - ts[i]
        audio = x[begin:end]
        sp = world.cheaptrick(audio, f0[i:j], t, rate)
        ap = world.d4c(audio, f0[i:j], t, rate)
        wet = world.synthesize(target[i:j], sp, ap, rate, frame_period=STEP * 1000)
        del sp, ap
        wet = wet[left - begin:right - begin]
        if len(wet) < right - left:
            wet = np.pad(wet, (0, right - left - len(wet)))
        # Retain exact dry speech on unvoiced frames. Ramp in on voiced frames.
        voiced = (f0[i:j] > 0).astype(float)
        envelope = voiced * np.convolve(voiced, np.ones(5) / 5, mode="same")
        mix = np.interp(np.arange(left, right) / rate, ts[i:j], envelope)
        rendered = x[left:right] + mix * (wet - x[left:right])
        if left:
            fade = np.linspace(0, 1, overlap)
            rendered[:overlap] = out[left:left+overlap] * (1 - fade) + rendered[:overlap] * fade
        out[left:right] = rendered
        if right == len(x):
            break
        left = right - overlap
    return out


def _accompany(np, voice, rate, start, tonic, effect):
    bpm, bars = SCORES[effect]
    step = 30 / bpm
    # Match the backing to the singer's pitch class in a comfortable bass range.
    key = 48 + (tonic - 48) % 12
    bed = np.zeros_like(voice)
    for slot in range(int((len(voice) / rate - start) / step) + 1):
        _, chord = bars[(slot // 8) % len(bars)]
        begin = round((start + slot * step) * rate)
        n = min(len(voice) - begin, round(rate * step * (4 if effect == "ballad" else 1)))
        if n <= 0:
            break
        t = np.arange(n) / rate
        window = np.minimum(1, (n - np.arange(n)) / (0.014 * rate))
        if effect == "ballad":
            degree = (0, 1, 2, 1, 0, 2, 1, 2)[slot % 8]
            note = key + chord[degree] + (12 if degree else 0)
            phase = 2 * np.pi * 440 * 2 ** ((note - 69) / 12) * t
            tone = np.sin(phase) + 0.33 * np.sin(2.002 * phase) * np.exp(-5 * t)
            sound = tone * (1 - np.exp(-85 * t)) * np.exp(-3.7 * t)
        else:
            note = key + chord[0] - (12 if slot % 2 == 0 else 0)
            phase = 2 * np.pi * 440 * 2 ** ((note - 69) / 12) * t
            sound = 0.65 * np.tanh(1.7 * np.sin(phase)) * np.exp(-6 * t)
            if slot % 2 == 0:
                kick = 2 * np.pi * (54 * t + 2.4 * (1 - np.exp(-45 * t)))
                sound += 1.2 * np.sin(kick) * np.exp(-18 * t)
            else:
                sound += 0.36 * np.sin(2.5 * phase) * np.exp(-16 * t)
            sound *= 1 - np.exp(-450 * t)
        bed[begin:begin+n] += sound * window
    # Avoid an abrupt stop even when the last bar is incomplete.
    tail = min(len(bed), rate // 5)
    bed[-tail:] *= np.linspace(1, 0, tail)
    rms = np.sqrt(np.mean(voice * voice))
    voice += bed * (0.6 * rms)


def run(raw: bytes, effect: str) -> bytes:
    """Return mono PCM16 at the original rate and duration. No I/O or model downloads."""
    if effect not in EFFECTS:
        raise ValueError("Effet vocal inconnu.")
    if not available():
        raise ValueError("Le traitement mélodique local requiert NumPy et PyWORLD.")
    np, world = _libraries()
    x, rate = _read(raw, np)
    initial, ts = world.dio(x, rate, f0_floor=65, f0_ceil=980, frame_period=STEP * 1000)
    f0 = world.stonemask(x, initial, ts, rate)
    target, start, tonic = _shape(np, f0, effect)
    audio = _synthesize(np, world, x, rate, ts, f0, target)
    if effect in SCORES:
        _accompany(np, audio, rate, start, tonic, effect)
    peak = float(np.max(np.abs(audio)))
    if not np.isfinite(peak) or peak == 0:
        raise ValueError("Le traitement vocal a échoué. Vérifie la piste isolée.")
    audio *= min(1, 0.975 / peak)
    result = io.BytesIO()
    with wave.open(result, "wb") as w:
        w.setparams((1, 2, rate, len(x), "NONE", "not compressed"))
        w.writeframes(np.rint(audio * 32768).astype("<i2").tobytes())
    return result.getvalue()
