"""Generate short test patterns and tones. No personal media or network access."""
from array import array
import io
import json
import math
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import wave

if __package__:
    from . import dub_video as dub
else:
    import dub_video as dub


def pcm(duration, channels=1, rate=24000):
    signal = array("h", (round(7200 * math.sin(2 * math.pi * 880 * i / rate))
                         for i in range(round(duration * rate)) for _ in range(channels)))
    if sys.byteorder != "little":
        signal.byteswap()
    data = io.BytesIO()
    with wave.open(data, "wb") as w:
        w.setparams((channels, 2, rate, 0, "NONE", ""))
        w.writeframes(signal.tobytes())
    return data.getvalue()


def box(kind, data=b""):
    return struct.pack(">I4s", 8 + len(data), kind) + data


HEADER = box(b"ftyp", b"isom" + bytes(4)) + box(b"moov") + box(b"mdat")


class InputLimits(unittest.TestCase):
    def test_bad_container_before_any_command(self):
        for bad in (b"", b"not mov", HEADER[:-1], box(b"moov"),
                    HEADER.replace(b"isom", b"avif"), struct.pack(">I4s", 1, b"mdat"),
                    HEADER + b"x"):
            with self.subTest(bad=bad), patch.object(dub, "_execute", side_effect=AssertionError):
                with self.assertRaises(ValueError):
                    dub.run(bad, b"wav")

    def test_bad_pcm_and_size_limits(self):
        with patch.object(dub, "_execute", side_effect=AssertionError):
            for bad in (b"", b"no sound", pcm(0), pcm(.5)[:-100], pcm(.3, channels=3)):
                with self.subTest(length=len(bad)), self.assertRaises(ValueError):
                    dub.run(HEADER, bad)
            with patch.object(dub, "MAX_VIDEO", 10), self.assertRaisesRegex(ValueError, "256 Mio"):
                dub.run(HEADER, pcm(.1))
            with patch.object(dub, "MAX_WAV", 256), self.assertRaisesRegex(ValueError, "128 Mio"):
                dub.run(HEADER, pcm(.1))
            with patch.object(dub, "MAX_SECONDS", 1), self.assertRaisesRegex(ValueError, "30 minutes"):
                dub.run(HEADER, pcm(1.05))

    def test_clock_and_track_constraints(self):
        for duration in ("nan", "inf", "N/A", "0", "-1", "1800.001", None):
            with self.subTest(value=duration), self.assertRaises(ValueError):
                dub._seconds({"duration": duration})
        self.assertEqual(dub._seconds({"duration": "1800"}), 1800)
        v = {"codec_type": "video", "codec_name": "h264", "codec_tag_string": "avc1",
             "width": 320, "height": 180, "nb_read_packets": "30", "duration": "1.5", "index": 0}
        for streams in ([], [v, v], [dict(v, codec_tag_string="encv")],
                        [dict(v, disposition={"attached_pic": 1})], [dict(v, width=0)],
                        [dict(v, nb_read_packets="0")], [dict(v, codec_name="mpeg4")]):
            reply = {"format": {"duration": "1.5"}, "streams": streams}
            with patch.object(dub, "_execute", return_value=json.dumps(reply)), self.assertRaises(ValueError):
                dub._probe(".", "source.mov")

    def test_timeout_unavailable_and_cleanup(self):
        with patch.object(dub.shutil, "which", return_value=None):
            self.assertFalse(dub.available())
            with self.assertRaisesRegex(ValueError, "ffprobe"):
                dub.run(HEADER, pcm(.1))
        with patch.object(dub.shutil, "which", return_value="/usr/bin/ffprobe"), patch.object(
            dub.subprocess, "run", side_effect=subprocess.TimeoutExpired("ffprobe", 45)
        ) as process:
            with self.assertRaisesRegex(ValueError, "Délai"):
                dub.run(HEADER, pcm(.1))
            args = process.call_args.args[0]
            self.assertEqual(args[args.index("-protocol_whitelist")+1], "file")
            self.assertEqual(args[args.index("-enable_drefs")+1], "0")
            self.assertFalse(Path(process.call_args.kwargs["cwd"]).exists())


def command(*args):
    return subprocess.check_output([args[0], "-v", "error", *map(str, args[1:])],
                                   stdin=subprocess.DEVNULL, timeout=30)


@unittest.skipUnless(dub.available(), "FFmpeg and ffprobe required")
class MuxTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.encoders = command("ffmpeg", "-encoders")
        if b"libx264 " not in cls.encoders:
            raise unittest.SkipTest("The synthetic H.264 fixture needs libx264")
        directory = tempfile.TemporaryDirectory()
        cls.addClassCleanup(directory.cleanup)
        cls.folder = Path(directory.name)
        cls.video = cls.fixture("source.mp4", "libx264", sound=True)

    @classmethod
    def fixture(cls, name, encoder, sound=False):
        extras = ["-f", "lavfi", "-i", "sine=frequency=330:sample_rate=48000:duration=1.5"] if sound else []
        if encoder == "libx265":
            extras += ["-x265-params", "pools=none:frame-threads=1:log-level=error", "-tag:v", "hvc1"]
        path = cls.folder / name
        command("ffmpeg", "-nostdin", "-f", "lavfi", "-i", "testsrc2=s=160x96:r=24:d=1.5",
                *extras, "-c:v", encoder, "-threads", "1", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-metadata", "title=Source privée", path)
        return path

    @staticmethod
    def video_packets(path):
        return command("ffprobe", "-select_streams", "v:0", "-show_packets", "-show_data_hash", "sha256",
                       "-show_entries", "packet=size,data_hash", "-of", "csv=p=0", path).splitlines()

    @staticmethod
    def samples(path):
        x = array("h")
        x.frombytes(command("ffmpeg", "-i", path, "-map", "0:a:0", "-ac", "1",
                            "-ar", "48000", "-f", "s16le", "pipe:1"))
        if sys.byteorder != "little":
            x.byteswap()
        return x

    def test_bit_exact_picture_replaced_audio_and_silent_tail(self):
        target = self.folder / "result.mp4"
        target.write_bytes(dub.run(self.video.read_bytes(), pcm(.72)))
        packets = self.video_packets(target)
        self.assertEqual(len(packets), 36)
        self.assertEqual(packets, self.video_packets(self.video))
        info = json.loads(command("ffprobe", "-show_entries",
                                  "stream=codec_name,codec_type,duration:format_tags=title",
                                  "-of", "json", target))
        self.assertEqual([s["codec_name"] for s in info["streams"]], ["h264", "aac"])
        self.assertNotIn("title", info["format"].get("tags", {}))
        y = self.samples(target)
        # 880 Hz dub instead of the original 330 Hz, then zero-valued padding.
        interval = y[4800:24000]
        cycles = sum(a <= 0 < b for a, b in zip(interval, interval[1:]))
        self.assertAlmostEqual(cycles / .4, 880, delta=5)
        self.assertGreaterEqual(len(y), 72000)
        self.assertLess(max(map(abs, y[48000:70000])), 5)

    def test_extra_voice_retained_up_to_80_ms(self):
        result = self.folder / "tolerance.mp4"
        result.write_bytes(dub.run(self.video.read_bytes(), pcm(1.58, channels=2)))
        y = self.samples(result)
        self.assertGreaterEqual(len(y), round(1.58 * 48000))
        self.assertGreater(max(map(abs, y[75000:75700])), 1000)
        with self.assertRaisesRegex(ValueError, "repères"):
            dub.run(self.video.read_bytes(), pcm(1.581))

    def test_hevc_mov_with_no_original_sound(self):
        if b"libx265 " not in self.encoders:
            self.skipTest("The synthetic HEVC fixture needs libx265")
        source = self.fixture("source.mov", "libx265")
        target = self.folder / "hevc.mp4"
        target.write_bytes(dub.run(source.read_bytes(), pcm(.9)))
        self.assertEqual(self.video_packets(target), self.video_packets(source))
        self.assertGreater(len(self.samples(target)), 70000)

    def test_reject_other_video_codecs(self):
        source = self.fixture("mpeg4.mp4", "mpeg4")
        with self.assertRaisesRegex(ValueError, "H.264"):
            dub.run(source.read_bytes(), pcm(.5))


if __name__ == "__main__":
    unittest.main()
