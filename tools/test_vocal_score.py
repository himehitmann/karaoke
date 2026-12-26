"""Tests for the optional local pitch module. No personal recordings required."""
import io
import unittest
import wave
from unittest.mock import patch

if __package__:
    from . import vocal_score as vs
else:
    import vocal_score as vs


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


if __name__ == "__main__":
    unittest.main()
