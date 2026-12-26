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
SCORE_EFFECTS = {
    "score": "Partition MIDI · caler la voix et les silences",
    "score_timing": "Partition MIDI · garder le rythme de la voix",
}
MAX_MIDI_BYTES = 256 * 1024
MAX_NOTES = 1024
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


class _MidiReader:
    """Bounded Standard MIDI File reader. Never invoke a synthesizer or execute events."""

    def __init__(self, data):
        self.data = data
        self.pos = 0

    def read(self, length):
        end = self.pos + length
        if end > len(self.data):
            raise ValueError("Fichier MIDI tronqué.")
        start, self.pos = self.pos, end
        return self.data[start:end]

    def number(self, length):
        return int.from_bytes(self.read(length), "big")

    def variable(self):
        value = 0
        for _ in range(4):
            byte = self.number(1)
            value = (value << 7) | (byte & 127)
            if byte < 128:
                return value
        raise ValueError("Durée ou taille MIDI invalide.")


def _track(data, tempos):
    track = _MidiReader(data)
    ticks = running = 0
    active = None
    notes = []
    while track.pos < len(data):
        ticks += track.variable()
        status = track.number(1)
        if status < 0x80:
            if not running:
                raise ValueError("Événement MIDI sans statut.")
            track.pos -= 1
            status = running
        running = status if status < 0xF0 else 0
        if status == 0xFF:
            meta = track.number(1)
            payload = track.read(track.variable())
            if meta == 0x51:
                tempo = int.from_bytes(payload, "big") if len(payload) == 3 else 0
                if not tempo or (ticks in tempos and tempos[ticks] != tempo):
                    raise ValueError("Tempo MIDI invalide ou contradictoire.")
                tempos[ticks] = tempo
            if meta == 0x2F:
                if payload or active or track.pos != len(data):
                    raise ValueError("Fin de piste MIDI invalide ou note inachevée.")
                return notes, ticks
        elif status in (0xF0, 0xF7):
            track.read(track.variable())  # Skip SysEx entirely.
        elif status < 0xF0:
            kind, channel = status >> 4, status & 15
            args = track.read(1 if kind in (12, 13) else 2)
            if max(args) > 127:
                raise ValueError("Données de canal MIDI invalides.")
            if kind not in (8, 9):
                continue
            key, velocity = args
            if kind == 9 and velocity:
                if channel == 9:
                    raise ValueError("Choisis une piste mélodique sans percussions MIDI.")
                if not 36 <= key <= 83:
                    raise ValueError("Garde les notes entre do 2 et si 5 (MIDI 36 à 83).")
                if active:
                    raise ValueError("Deux notes se chevauchent. Exporte une seule mélodie sans accords.")
                if len(notes) >= MAX_NOTES:
                    raise ValueError(f"Limite la partition à {MAX_NOTES} notes.")
                active = (channel, key, ticks, velocity)
            else:
                if not active or active[:2] != (channel, key):
                    raise ValueError("Fin de note MIDI sans début correspondant.")
                notes.append((active[2], ticks, key, active[3]))
                active = None
        else:
            raise ValueError("Événement MIDI non pris en charge.")
    raise ValueError("La piste MIDI est incomplète.")


def _parse_midi(midi):
    if not isinstance(midi, bytes) or not midi:
        raise ValueError("Importe une partition MIDI monophonique.")
    if len(midi) > MAX_MIDI_BYTES:
        raise ValueError("Le fichier MIDI dépasse 256 Kio.")
    smf = _MidiReader(midi)
    if smf.read(4) != b"MThd" or smf.number(4) != 6:
        raise ValueError("Choisis un fichier MIDI standard au format 0 ou 1.")
    kind, count, division = smf.number(2), smf.number(2), smf.number(2)
    if kind not in (0, 1) or not 1 <= count <= 64 or (kind == 0 and count != 1):
        raise ValueError("Utilise un MIDI de type 0 ou 1 avec 64 pistes au maximum.")
    if division == 0 or division >= 0x8000:
        raise ValueError("Utilise un MIDI en pulsations par noire, sans horloge SMPTE.")
    tempos = {}
    notes = []
    end_tick = 0
    for _ in range(count):
        if smf.read(4) != b"MTrk":
            raise ValueError("Piste MIDI manquante.")
        events, stop = _track(smf.read(smf.number(4)), tempos)
        if events:
            if notes:
                raise ValueError("Exporte une seule piste de notes, sans accompagnement.")
            notes, end_tick = events, stop
    if smf.pos != len(midi):
        raise ValueError("Données inattendues après la dernière piste MIDI.")
    if not notes:
        raise ValueError("Cette partition MIDI ne contient aucune note.")
    # Integrate tempo changes once in integer microseconds × PPQ. In format 1
    # a separate conductor track can change tempo even in the middle of a note.
    points = {tick for note in notes for tick in note[:2]}
    points.update(tick for tick in tempos if tick <= end_tick)
    points.add(end_tick)
    previous = elapsed = changes = 0
    first = tempo = tempos.get(0, 500000)
    times = {}
    for tick in sorted(points):
        elapsed += (tick - previous) * tempo
        times[tick] = elapsed / (division * 1_000_000)
        previous = tick
        if tick in tempos and tempos[tick] != tempo and tick < end_tick:
            tempo = tempos[tick]
            changes += 1
    seconds = times[end_tick]
    if seconds > MAX_SECONDS:
        raise ValueError(f"Limite la partition à {MAX_SECONDS} s, silences compris.")
    melody = [(times[a], times[b], note, vel) for a, b, note, vel in notes]
    if any(b - a < 0.06 - 1e-8 for a, b, _, _ in melody):
        raise ValueError("Chaque note MIDI doit durer au moins 60 ms.")
    return melody, {"notes": len(notes), "duration": seconds,
                    "bpm": round(60_000_000 / first, 2), "changes": changes}


def inspect_midi(midi: bytes) -> dict:
    """Return the number of notes, total seconds, initial BPM and tempo changes."""
    return _parse_midi(midi)[1]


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


def _landmarks(np, energy, f0, lengths):
    """Match note boundaries to phonation, snapping to nearby low-energy gaps."""
    voiced = np.flatnonzero(f0 > 0)
    if len(voiced) < 20:
        raise ValueError("Hauteur indétectable. Choisis une voix isolée.")
    allocation = np.rint(np.cumsum(lengths) * len(voiced) / sum(lengths)).astype(int)
    if np.min(np.diff(np.r_[0, allocation])) < 3:
        raise ValueError("Trop de notes pour cette voix. Simplifie la partition ou allonge la phrase.")
    active = np.flatnonzero(energy > energy.max() * 0.006)
    if active.size == 0:
        raise ValueError("Aucune voix audible dans la piste.")
    # Include consonants before and after the vowels, omitting only quiet margins.
    cuts = [max(0, min(voiced[0], active[0]) - 3)]
    previous = 0
    for pos, following in zip(allocation, allocation[1:]):
        margin = min(16, (pos - previous) // 4, (following - pos) // 4)
        lo, hi = voiced[pos - 1 - margin] + 1, voiced[pos + margin]
        center = (voiced[pos - 1] + 1 + voiced[pos]) / 2
        candidates = np.arange(lo, hi + 1)
        cost = (energy[candidates] / energy.max() + 0.18 * (f0[candidates] > 0)
                + 0.23 * np.abs(candidates - center) / max(1, hi - lo))
        cuts.append(int(candidates[np.argmin(cost)]))
        previous = pos
    cuts.append(min(len(f0), max(voiced[-1], active[-1]) + 4))
    return np.array(cuts)


def _mapping(np, f0, cuts, lengths, rate, energy):
    """Map packed note times to source WORLD frames, stretching vowels first."""
    spans = []
    for first, last, length in zip(cuts, cuts[1:], lengths):
        voiced = f0[first:last] > 0
        # Compress the interior of quiet pauses before shortening consonants.
        # Reserve at least half the normal allocation for phonated frames.
        quiet = (~voiced) & (energy[first:last] < 0.018)
        weights = np.where(quiet, 0.30, 1.0)
        budget = length / (rate * STEP)
        stretch = (budget - weights[~voiced].sum()) / voiced.sum()
        weights[voiced] = max(0.5 * budget / len(voiced), stretch)
        # A sentence boundary can occupy most of a short note. In this case
        # reserve a minimum turn for each voiced frame. Spend the remaining
        # budget on near-silent frames before squeezing a consonant.
        if weights.min() * budget < weights.sum() / 8 and quiet.any():
            consonants = int((~voiced & ~quiet).sum())
            silence = (budget - consonants - voiced.sum() * .5) / quiet.sum()
            weights[quiet] = max(.13, min(.30, silence))
            weights[voiced] = max(.5, (budget - weights[~voiced].sum()) / voiced.sum())
        spans.append(weights * (length / weights.sum()))
    clock = np.r_[0., np.cumsum(np.concatenate(spans))]
    grid = np.arange(int(sum(lengths) / (rate * STEP)) + 1) * rate * STEP
    positions = np.interp(grid, clock, np.arange(cuts[0], cuts[-1] + 1)).clip(0, len(f0)-1)
    # A long recording pause squeezed into one short note would both discard
    # consonants and defeat the source-window bound during synthesis.
    if np.max(np.diff(positions)) > 8:
        raise ValueError("Une pause est trop longue pour ce rythme. Raccourcis-la ou garde le rythme de la voix.")
    return positions


def _midi_pitch(np, f0, positions, cuts, notes):
    """Equal temperament. A short eased slide connects only adjacent notes."""
    index = np.searchsorted(cuts[1:-1], positions, side="right")
    semitones = np.array([note[2] for note in notes], dtype=float)[index]
    boundaries = np.searchsorted(index, np.arange(len(notes) + 1))
    for k in range(1, len(notes)):
        if notes[k][0] > notes[k-1][1]:
            continue
        a, b, c = boundaries[k-1:k+2]
        n = min(6, (b-a)//3, (c-b)//3)
        if n:
            phase = np.linspace(0, np.pi, 2*n)
            semitones[b-n:b+n] = notes[k-1][2] + (
                notes[k][2] - notes[k-1][2]) * (1 - np.cos(phase)) / 2
    source = np.rint(positions).astype(int)
    return np.where(f0[source] > 0, 440 * np.exp2((semitones - 69) / 12), 0.0)


def _warp_voice(np, world, x, rate, f0, positions, target, total):
    """Resample WORLD spectral parameters, not the waveform of each vowel."""
    out = np.empty(total)
    hop = rate * STEP
    transition = round(0.015 * rate)
    left = 0
    while left < total:
        # Keep both the source and destination spectral buffers bounded.
        start = int(left / hop)
        limit = min(start + 1400, np.searchsorted(positions, positions[start] + 1400))
        right = total if limit >= len(target) - 20 else round(limit * hop)
        a, b = max(0, start - 20), min(len(target), int(right / hop) + 22)
        source = positions[a:b]
        i, j = max(0, int(source[0]) - 24), min(len(f0), int(source[-1]) + 26)
        offset = round(i * hop)
        frames = np.arange(j - i) * STEP
        samples = x[offset:round(j * hop)]
        origin = np.floor(source).astype(int)
        frac = (source - origin)[:, None]
        upper = np.minimum(origin + 1, j - 1)
        sp = world.cheaptrick(samples, f0[i:j], frames, rate)
        sp = sp[origin-i] * (1-frac) + sp[upper-i] * frac
        ap = world.d4c(samples, f0[i:j], frames, rate)
        ap = ap[origin-i] * (1-frac) + ap[upper-i] * frac
        rendered = world.synthesize(target[a:b], sp, ap, rate, frame_period=STEP * 1000)
        del sp, ap
        shift = left - round(a * hop)
        voice = rendered[shift:shift + right-left]
        if len(voice) < right-left:
            voice = np.pad(voice, (0, right-left-len(voice)))

        # Bypass the vocoder on unvoiced material. The time map assigns close
        # to one source frame per output frame to unvoiced consonants.
        clock = np.arange(a, b) * hop
        grid = np.arange(left, right)
        original = np.interp(grid, clock, source * hop)
        dry = np.interp(original, np.arange(offset, offset + len(samples)), samples)
        voiced = (target[a:b] > 0).astype(float)
        mix = voiced * np.convolve(voiced, np.ones(5) / 5, mode="same")
        block = dry + np.interp(grid, clock, mix) * (voice - dry)
        if left:
            fade = np.linspace(0, 1, transition)
            block[:transition] = out[left:left+transition] * (1-fade) + block[:transition] * fade
        out[left:right] = block
        if right == total:
            break
        left = right - transition
    return out


def _place_notes(np, packed, intervals, notes, rate, duration):
    """Insert exact MIDI rests without discarding words from the source."""
    audio = np.zeros(round(duration * rate))
    offset = 0
    gain = np.ones(len(intervals))
    for k, (_, _, _, velocity) in enumerate(notes):
        gain[k] = 1 + (velocity - 80) / 480
    for k, (start, end) in enumerate(intervals):
        part = packed[offset:offset+end-start] * gain[k]
        offset += len(part)
        n = min(round(0.008 * rate), len(part)//3)
        fade = np.linspace(0, 1, n)
        if k == 0 or start > intervals[k-1][1]:
            part[:n] *= fade
        else:
            part[:n] *= np.linspace(gain[k-1] / gain[k], 1, n)
        if k == len(intervals)-1 or end < intervals[k+1][0]:
            part[-n:] *= 1 - fade
        audio[start:end] = part
    return audio


def _from_midi(np, world, x, rate, ts, f0, score, keep_timing):
    notes, info = score
    intervals = [(round(a*rate), round(b*rate)) for a, b, _, _ in notes]
    lengths = [b-a for a, b in intervals]
    idx = np.minimum(np.rint(ts * rate).astype(int), len(x)-1)
    energy = np.sqrt(np.add.reduceat(x * x, idx) / (rate * STEP))
    energy /= max(1e-10, energy.max())
    cuts = _landmarks(np, energy, f0, lengths)
    if keep_timing:
        target = _midi_pitch(np, f0, np.arange(len(f0)), cuts, notes)
        return _synthesize(np, world, x, rate, ts, f0, target)
    seconds = (cuts[-1] - cuts[0]) * STEP
    minimum, maximum = seconds * 0.5, seconds * 2.5
    if not minimum <= sum(lengths) / rate <= maximum:
        raise ValueError(f"Vise entre {minimum:.1f} et {min(MAX_SECONDS, maximum):.1f} s de notes "
                         "hors silences, ou garde le rythme de la voix.")
    positions = _mapping(np, f0, cuts, lengths, rate, energy)
    target = _midi_pitch(np, f0, positions, cuts, notes)
    packed = _warp_voice(np, world, x, rate, f0, positions, target, sum(lengths))
    return _place_notes(np, packed, intervals, notes, rate, info["duration"])


def run(raw: bytes, effect: str, midi: bytes | None = None) -> bytes:
    """Return mono PCM16 at the original rate. Only 'score' changes duration."""
    score = _parse_midi(midi) if effect in SCORE_EFFECTS else None
    if score is None and effect not in EFFECTS:
        raise ValueError("Effet vocal inconnu.")
    if not available():
        raise ValueError("Le traitement mélodique local requiert NumPy et PyWORLD.")
    np, world = _libraries()
    x, rate = _read(raw, np)
    initial, ts = world.dio(x, rate, f0_floor=65, f0_ceil=980, frame_period=STEP * 1000)
    f0 = world.stonemask(x, initial, ts, rate)
    if score is not None:
        audio = _from_midi(np, world, x, rate, ts, f0, score, effect == "score_timing")
    else:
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
