"""Tests for the optional local pitch module. No personal recordings required."""
import io
import unittest
import wave
from unittest.mock import patch

if __package__:
    from . import vocal_score as vs
else:
    import vocal_score as vs


def _smf(*tracks, kind=0, division=100):
    def field(n, size=2):
        return n.to_bytes(size, "big")
    header = b"MThd" + field(6, 4) + field(kind) + field(len(tracks)) + field(division)
    return header + b"".join(b"MTrk" + field(len(t), 4) + t for t in tracks)


EOT = bytes([0, 0xFF, 0x2F, 0])
# Two half-second notes, 125 ms of lead-in and a quarter-second rest.
MELODY = bytes([25, 0x90, 57, 84, 100, 0x80, 57, 0, 50, 0x90, 60, 84, 100, 0x80, 60, 0])
MIDI = _smf(MELODY + EOT)


class MidiParsing(unittest.TestCase):
    def test_running_status_and_note_on_zero(self):
        track = bytes([0, 0x90, 60, 70, 0x81, 0x48, 60, 0, 0, 61, 90, 100, 61, 0]) + EOT
        notes, summary = vs._parse_midi(_smf(track))
        self.assertEqual(notes, [(0, 1, 60, 70), (1, 1.5, 61, 90)])
        self.assertEqual(summary, {"notes": 2, "duration": 1.5, "bpm": 120, "changes": 0})

    def test_conductor_changes_tempo_during_note_and_keeps_final_rest(self):
        # 50 ticks at 120 BPM + 50 ticks at 60 BPM + 20 silent ticks.
        conductor = bytes([50, 0xff, 0x51, 3, 0x0F, 0x42, 0x40]) + EOT
        voice = bytes([0, 0x90, 57, 64, 100, 0x80, 57, 0, 20]) + EOT[1:]
        notes, summary = vs._parse_midi(_smf(voice, conductor, kind=1))
        self.assertEqual(notes, [(0, 0.75, 57, 64)])
        self.assertEqual(summary, {"notes": 1, "duration": 0.95, "bpm": 120, "changes": 1})

    def test_metadata_does_not_change_pitch(self):
        extra = bytes([0, 0xC0, 12, 0, 0xB0, 1, 50, 0, 0xF0, 2, 1, 0xF7,
                       0, 0xFF, 3, 2, 72, 105, 0, 0xD0, 60])
        self.assertEqual(vs.inspect_midi(_smf(extra + MELODY + EOT)), vs.inspect_midi(MIDI))

    def test_invalid_or_unfinished_midi(self):
        for midi in (b"", b"not midi", MIDI[:-2], MIDI+b"?", _smf(EOT),
                     _smf(MELODY), _smf(MELODY+EOT, kind=2),
                     _smf(MELODY+EOT, division=0), _smf(MELODY+EOT, division=0xE701),
                     _smf(bytes([0x80]*5)+MELODY+EOT), _smf(bytes([0, 57, 80])+EOT),
                     _smf(bytes([0, 0x90, 60, 80])+EOT), _smf(MELODY[4:]+EOT),
                     _smf(bytes([0, 0xFF, 0x51, 3, 0, 0, 0])+MELODY+EOT),
                     _smf(bytes([0, 0x90, 42, 130])+EOT),
                     _smf(bytes([0, 0xFF, 0x01, 127])+EOT)):
            with self.subTest(prefix=midi[:32]), self.assertRaises(ValueError):
                vs.inspect_midi(midi)

    def test_polyphony_drums_and_range_are_rejected(self):
        for midi in (_smf(MELODY[:4]+MELODY+EOT), _smf(MELODY+EOT, MELODY+EOT, kind=1),
                     _smf(bytes([0, 0x99, 50, 100])+EOT),
                     _smf(bytes([0, 0x90, 35, 100])+EOT),
                     _smf(bytes([0, 0x90, 84, 100])+EOT)):
            with self.subTest(midi=midi), self.assertRaises(ValueError):
                vs.inspect_midi(midi)

    def test_parser_limits_precede_model_loading(self):
        for midi in (bytes(vs.MAX_MIDI_BYTES+1), _smf(MELODY*513 + EOT),
                     _smf(MELODY*70 + EOT), _smf(MELODY+EOT, division=1000), None):
            with patch.object(vs, "_libraries", side_effect=AssertionError):
                with self.assertRaises(ValueError):
                    vs.run(b"", "score", midi)


class WithoutDependencies(unittest.TestCase):
    def test_bad_effect_never_loads_world(self):
        with patch.object(vs, "_libraries", side_effect=AssertionError):
            with self.assertRaisesRegex(ValueError, "inconnu"):
                vs.run(b"", "bad")

    def test_missing_optional_dependencies(self):
        with patch.object(vs, "_libraries", side_effect=ImportError):
            self.assertFalse(vs.available())
            with self.assertRaisesRegex(ValueError, "PyWORLD"):
                vs.run(b"", "correct")


@unittest.skipUnless(vs.available(), "Install optional NumPy and PyWORLD")
class VoiceProcessing(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        global np, world
        np, world = vs._libraries()

    @staticmethod
    def signal(rate, duration, freq):
        # A periodic source containing enough harmonics for a pitch estimate.
        phase = 2 * np.pi * freq * np.arange(round(rate * duration)) / rate
        return sum(0.17 * np.sin(i * phase) / i for i in range(1, 13))

    @staticmethod
    def encode(x, rate, channels=1, width=2):
        data = io.BytesIO()
        with wave.open(data, "wb") as w:
            w.setparams((channels, width, rate, len(x), "NONE", "not compressed"))
            w.writeframes((np.repeat(x, channels) * 32768).astype("<i2").tobytes())
        return data.getvalue()

    def process(self, x, rate, effect, channels=1):
        output = vs.run(self.encode(x, rate, channels), effect)
        with wave.open(io.BytesIO(output)) as w:
            self.assertEqual(w.getparams()[:4], (1, 2, rate, len(x)))
            data = np.frombuffer(w.readframes(len(x)), "<i2").astype(float) / 32768
        self.assertEqual(len(data), len(x))
        self.assertGreater(np.max(np.abs(data)), 0.02)
        self.assertLess(np.max(np.abs(data)), 0.98)
        return data

    def test_invalid_or_unusable_audio(self):
        for raw in (b"", b"not wave", self.encode(np.zeros(4000), 16000),
                    self.encode(np.zeros(100), 16000), self.encode(np.zeros(4000), 8000),
                    self.encode(np.zeros(4000), 16000, 3), self.encode(np.zeros(4000), 16000, width=1),
                    self.encode(np.zeros(4000), 16000)[:-20]):
            with self.subTest(length=len(raw)), self.assertRaises(ValueError):
                vs.run(raw, "correct")
        with patch.object(vs, "MAX_SECONDS", 1):
            with self.assertRaisesRegex(ValueError, "voix isolée"):
                vs.run(self.encode(np.zeros(16001), 16000), "pulse")

    def test_correct_stereo_and_hold_silence(self):
        rate = 16000
        x = self.signal(rate, 1, 224)
        x[rate*3//4:] = 0
        y = self.process(x, rate, "correct", channels=2)
        f, _ = world.dio(y[:rate // 2], rate)
        self.assertLess(abs(np.median(f[f > 0]) - 220), 2)
        self.assertEqual(np.count_nonzero(y[-rate // 8:]), 0)

    def test_no_note_on_unvoiced_frames_and_more_expression(self):
        f = np.r_[np.full(60, 170.), np.zeros(35), np.full(60, 210.)]
        for effect in vs.EFFECTS:
            z, _, _ = vs._shape(np, f, effect)
            self.assertTrue(np.all(z[(f == 0)] == 0))
            if effect == "expressive":
                self.assertGreater(np.ptp(z[z > 0]), 40)
            elif effect == "correct":
                self.assertLess(np.max(np.abs(12 * np.log2(z[f > 0] / f[f > 0]))), 0.5)

    def test_melody_and_separate_instrumental_activity(self):
        rate = 24000
        x = self.signal(rate, 1.65, 196)
        x[rate//2:rate] = 0
        outputs = []
        for effect in ("ballad", "pulse"):
            y = self.process(x, rate, effect)
            # Backing continues under a pause while the voice stays unvoiced.
            self.assertGreater(np.std(y[int(rate*0.57):int(rate*0.92)]), 0.0005)
            outputs.append(y)
            f = np.full(600, 196.)
            z, _, _ = vs._shape(np, f, effect)
            midi = 69 + 12 * np.log2(z / 440)
            self.assertGreaterEqual(len(np.unique(np.rint(midi))), 3)
            self.assertGreater(np.mean(np.abs(midi - np.rint(midi)) < 0.1), 0.65)
        self.assertGreater(np.std(outputs[0] - outputs[1]), 0.01)

    def test_odd_length_and_spectral_chunk_boundary(self):
        rate = 16000
        x = self.signal(rate, 9.137, 175)
        x[7*rate:8*rate] = 0
        y = self.process(x, rate, "expressive")
        self.assertEqual(np.count_nonzero(y[int(7.2*rate):int(7.8*rate)]), 0)
        self.assertGreater(np.std(y[-rate//2:]), 0.02)

    def test_44100_and_48000(self):
        for rate in (44100, 48000):
            self.process(self.signal(rate, 0.381, 190), rate, "correct")

    def test_midi_placement_pitch_and_exact_rests(self):
        rate = 24000
        x = self.signal(rate, 1, 190)
        raw = vs.run(self.encode(x, rate), "score", MIDI)
        with wave.open(io.BytesIO(raw)) as w:
            self.assertEqual(w.getnframes(), round(1.375 * rate))
            y = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(float) / 32768
        self.assertFalse(y[:rate//8].any())
        self.assertFalse(y[5*rate//8:7*rate//8].any())
        for begin, expected in ((0.125, 220), (0.875, 261.63)):
            section = y[round((begin+.05)*rate):round((begin+.45)*rate)]
            f, _ = world.dio(section, rate)
            self.assertLess(abs(np.median(f[f > 0]) - expected), 3)

    def test_midi_keep_timing_preserves_original_pause(self):
        rate = 16000
        x = self.signal(rate, 1.5, 185)
        x[rate//3:rate//2] = 0
        raw = vs.run(self.encode(x, rate, channels=2), "score_timing", MIDI)
        with wave.open(io.BytesIO(raw)) as w:
            self.assertEqual(w.getparams()[:4], (1, 2, rate, len(x)))
            y = np.frombuffer(w.readframes(len(x)), "<i2")
        self.assertFalse(y[int(.37*rate):int(.46*rate)].any())
        self.assertTrue(y[int(.68*rate):int(.78*rate)].any())

    def test_short_note_over_a_sentence_break(self):
        # 800 ms of silence between two voiced regions inside a 250 ms note.
        f0 = np.r_[np.full(15, 195.), np.zeros(163), np.full(15, 215.)]
        energy = np.r_[np.ones(18), np.zeros(160), np.ones(15)]
        pos = vs._mapping(np, f0, np.array([0, 193]), [6000], 24000, energy)
        self.assertLessEqual(np.diff(pos).max(), 8)
        self.assertGreaterEqual((pos < 15).sum(), 7)
        self.assertGreaterEqual((pos >= 178).sum(), 7)
        with self.assertRaisesRegex(ValueError, "pause"):
            vs._mapping(np, f0, np.array([0, 193]), [1440], 24000, energy)

    def test_slide_except_across_rests(self):
        positions = np.arange(60)
        f = np.full(60, 190.)
        f[10:20] = 0
        for start in (0.25, 0.3):
            pitches = vs._midi_pitch(np, f, positions, np.array([0, 30, 60]),
                                     [(0, .25, 57, 90), (start, .5, 69, 90)])
            self.assertFalse(pitches[10:20].any())
            if start == 0.25:
                self.assertTrue(np.all(np.diff(pitches[24:36]) > 0))
            else:
                self.assertEqual(list(pitches[29:31]), [220., 440.])

    def test_timing_bounds_and_no_voicing(self):
        rate = 16000
        raw = self.encode(self.signal(rate, 0.26, 160), rate)
        with self.assertRaisesRegex(ValueError, "rythme"):
            vs.run(raw, "score", MIDI)
        with self.assertRaisesRegex(ValueError, "indétectable"):
            vs.run(self.encode(np.zeros(rate), rate), "score", MIDI)
        with self.assertRaisesRegex(ValueError, "Trop de notes"):
            vs.run(raw, "score_timing", _smf(MELODY * 12 + EOT))

    def test_midi_multiple_chunks(self):
        rate = 16000
        raw = self.encode(self.signal(rate, 7.99, 195), rate)
        midi = _smf(MELODY*8 + EOT)
        result = vs.run(raw, "score", midi)
        with wave.open(io.BytesIO(result)) as w:
            self.assertEqual(w.getnframes(), rate * 11)
            y = np.frombuffer(w.readframes(rate*11), "<i2")
        self.assertTrue(y[rate*10:].any())
        # Eight repeats of 1.375 s, each with a 125 ms lead-in.
        for start in range(0, len(y), round(rate * 1.375)):
            self.assertFalse(y[start:start+rate//8].any())


if __name__ == "__main__":
    unittest.main()
