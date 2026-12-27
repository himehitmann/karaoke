"""Loopback-only link tests. Real files and ffprobe, no platform account or network."""
import http.client
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import video_link as link
import vocal_server

YT = "https://www.youtube.com/watch?v=BaW_jenozKc"
TT = "https://www.tiktok.com/@studio.example/video/7777777777777777777"


class Validate(unittest.TestCase):
    def test_strip_tracking_and_playlists(self):
        for url in (YT + "&list=thing", "https://youtu.be/BaW_jenozKc?si=x",
                    "https://m.youtube.com/shorts/BaW_jenozKc/", "https://music.youtube.com/watch?v=BaW_jenozKc"):
            self.assertEqual(link.canonical(url), YT)
        self.assertEqual(link.canonical(TT + "?q=tracking"), TT)

    def test_disallow_other_destinations(self):
        for url in ("file:///etc/hosts", "http://127.0.0.1/", "https://www.youtube.com@127.0.0.1/watch?v=BaW_jenozKc",
                    "https://youtube.com.evil.example/watch?v=BaW_jenozKc", "https://youtube.com:90/watch?v=BaW_jenozKc",
                    "https://youtube.com/playlist?list=12345", "https://www.tiktok.com/@user", "https://youtu.be/abcd",
                    YT + "&v=BaW_jenozKc", YT + "\n", TT + "/../../evil", "http://youtu.be/BaW_jenozKc"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                link.canonical(url)

    def test_short_link_revalidates_location(self):
        short = "https://vm.tiktok.com/someCode/"
        with patch.object(link, "_expand_short_url", return_value=TT + "?foo=bar") as redirect:
            self.assertEqual(link.canonical(short + "?cookie=hidden"), TT)
            redirect.assert_called_once_with(short)
        for location in ("https://127.0.0.1/", "https://example.org", YT, short):
            with patch.object(link, "_expand_short_url", return_value=location), self.assertRaises(ValueError):
                link.canonical(short)

    def test_command_is_one_public_item(self):
        args = link._command(YT)
        self.assertEqual(args[-2:], ["--", YT])
        self.assertEqual(args[args.index("--use-extractors")+1], "Youtube,TikTok")
        for flag in ("--ignore-config", "--no-cookies", "--no-playlist", "--no-plugin-dirs", "--no-remote-components"):
            self.assertIn(flag, args)
        self.assertNotIn("--recode-video", args)
        self.assertNotIn("--allow-unplayable-formats", args)


class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.TemporaryDirectory()
        cls.server = vocal_server.make_server(0, Path(cls.folder.name))
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.thread.join()
        cls.server.server_close()
        cls.folder.cleanup()

    def post(self, url, **headers):
        port = self.server.server_port
        client = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
        try:
            opts = {"Origin": f"http://127.0.0.1:{port}", "X-Hime": "local", **headers}
            client.request("POST", "/voice-api/video", url.encode("utf8"), opts)
            response = client.getresponse()
            return response.status, response.headers, response.read()
        finally:
            client.close()

    def test_reject_invalid_request_before_process(self):
        with patch.object(link, "_run") as process, patch.object(link, "available", return_value=True):
            for headers in ({"Host": "example.org"}, {"Origin": "https://example.org"}, {"X-Hime": ""}):
                self.assertEqual(self.post(YT, **headers)[0], 403)
            self.assertEqual(self.post("a" * 4097)[0], 413)
            self.assertEqual(self.post("https://127.0.0.1/media.mp4")[0], 422)
            process.assert_not_called()
        with patch.object(link, "available", return_value=False):
            self.assertIn(b"yt-dlp", self.post(YT)[2])

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg needed")
    def test_original_and_editor_copy(self):
        folder = Path(self.folder.name)
        raw = folder / "test.webm"
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=red:s=64x48:d=0.3",
                        "-c:v", "libvpx", "-threads", "1", str(raw)], check=True)
        run = link._run
        paths = []

        def serve(command, directory, cancelled, *, log):
            if log == "edit":
                return run(command, directory, cancelled, log=log)
            self.assertIn(command[-1], [YT, TT])
            paths.append(directory)
            shutil.copyfile(raw, directory / "video.webm")
            (directory / "name").write_text(json.dumps("Étoile\r\n!"))

        with patch.object(link, "_run", side_effect=serve), patch.object(link, "available", return_value=True):
            status, headers, body = self.post(YT)
            self.assertEqual(status, 200)
            self.assertEqual(headers["X-Hime-Title"], "%C3%89toile%0D%0A%21")
            self.assertEqual(body, raw.read_bytes())
            self.assertEqual(self.post(TT, **{"X-Hime-Edit": "vp8,h264"})[2], body)
            status, headers, body = self.post(TT, **{"X-Hime-Edit": "h264"})
            self.assertEqual(status, 200)
            self.assertEqual(headers["X-Hime-Converted"], "h264")
            self.assertEqual(headers["Content-Type"], "video/mp4")
            self.assertEqual(body[4:8], b"ftyp")
            # A response can arrive before the serving thread leaves its context.
            deadline = time.monotonic() + 2
            while any(path.exists() for path in paths) and time.monotonic() < deadline:
                time.sleep(.01)
            self.assertFalse(any(path.exists() for path in paths))


if __name__ == "__main__":
    unittest.main()
