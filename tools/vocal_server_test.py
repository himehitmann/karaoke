"""Integration tests of the optional local service on generated non-personal material."""
import http.client
import io
import json
import math
from pathlib import Path
import struct
import subprocess
import tempfile
import threading
import unittest
import wave
from zipfile import ZipFile

import vocal_server as api


def stimulus():
    data = io.BytesIO()
    with wave.open(data, "wb") as w:
        w.setparams((1,2,24000,0,"NONE",""))
        w.writeframes(b"".join(struct.pack("<h", int(12000*math.sin(2*math.pi*220*i/24000))) for i in range(48000)))
    return data.getvalue()


class VoiceService(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.wav=stimulus()
        cls.folder=tempfile.TemporaryDirectory()
        cls.server=api.make_server(0,Path(cls.folder.name))
        cls.thread=threading.Thread(target=cls.server.serve_forever,daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.thread.join()
        cls.server.server_close()
        cls.folder.cleanup()

    def call(self,path,body=None,**extra):
        port=self.server.server_port
        client=http.client.HTTPConnection("127.0.0.1",port,timeout=40)
        headers={"Origin":f"http://127.0.0.1:{port}","X-Hime":"local",**extra}
        try:
            client.request("POST" if body is not None else "GET",path,body,headers)
            r=client.getresponse()
            return r.status,r.read()
        finally:
            client.close()

    def test_isolation(self):
        for headers in [{"Origin":"https://example.org"},{"Host":"example.org"},{"X-Hime":""}]:
            self.assertEqual(self.call("/voice-api/encode",self.wav,**headers)[0],403)
        for path in ["/.git/config","/tools/vocal_server.py","/../tts-assets.json","/speech-model/../../etc/hosts"]:
            self.assertEqual(self.call(path)[0],404)
        self.assertEqual(self.call("/voice-api/speak",b'{}')[0],503)
        self.assertEqual(self.call("/voice-api/encode?rate=24000&bitrate=96&effect=none&format=wav",b"#EXTM3U")[0],422)
        self.assertEqual(self.call("/voice-api/encode?rate=24000&bitrate=96&effect=evil&format=wav",self.wav)[0],422)

    def test_manifest(self):
        for name,expected in api.MANIFEST.items():
            self.assertEqual(Path(name).name,name)
            self.assertEqual(len(expected["sha256"]),64)
            self.assertTrue(expected["url"].startswith(("https://huggingface.co/","https://cdn.jsdelivr.net/")))
        self.assertEqual(self.call("/voice-api/info")[0],200)

    def test_document(self):
        doc=io.BytesIO()
        with ZipFile(doc,"w") as archive:
            archive.writestr("word/document.xml",'<w:document xmlns:w="urn:test"><w:p><w:r><w:t>Himé</w:t></w:r></w:p><w:p><w:t>Musique</w:t></w:p></w:document>')
        self.assertEqual(self.call("/voice-api/document?format=docx",doc.getvalue()),(200,"Himé\nMusique".encode()))
        self.assertEqual(self.call("/voice-api/document?format=docx",b"incorrect")[0],422)

    def test_pdf(self):
        from pypdf import PdfWriter
        from pypdf.generic import DecodedStreamObject, NameObject, DictionaryObject
        doc=io.BytesIO()
        writer=PdfWriter()
        page=writer.add_blank_page(450,300)
        content=DecodedStreamObject()
        content.set_data(b"BT /F1 14 Tf 50 200 Td (Un court texte) Tj ET")
        page[NameObject("/Contents")]=writer._add_object(content)
        page[NameObject("/Resources")]=DictionaryObject({NameObject("/Font"):DictionaryObject({
            NameObject("/F1"):DictionaryObject({NameObject("/Type"):NameObject("/Font"),NameObject("/Subtype"):NameObject("/Type1"),NameObject("/BaseFont"):NameObject("/Helvetica")})})})
        writer.write(doc)
        self.assertEqual(self.call("/voice-api/document?format=pdf",doc.getvalue()),(200,b"Un court texte"))

    def test_melody(self):
        # One note lasting 2 s at 120 BPM. No user files or network required.
        track = bytes.fromhex("00 90 39 5a 83 00 80 39 00 00 ff 2f 00")
        midi = b"MThd" + struct.pack(">IHHH", 6, 0, 1, 96) + b"MTrk" + struct.pack(">I", len(track)) + track
        path = "/voice-api/score?format=wav&rate=24000&bitrate=96&effect="
        packet = struct.pack(">I", len(midi)) + midi + self.wav
        status, data = self.call("/voice-api/midi", midi)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(data)["duration"], 2)
        self.assertEqual(self.call("/voice-api/midi", midi[:-3])[0], 422)
        self.assertEqual(self.call("/voice-api/midi", midi, Origin="null")[0], 403)
        self.assertEqual(self.call(path+"score", packet, Origin="null")[0], 403)
        self.assertEqual(self.call(path+"score", packet[:16])[0], 422)
        self.assertEqual(self.call(path+"none", packet)[0], 422)
        for effect in api.vocal_score.SCORE_EFFECTS:
            status, data = self.call(path+effect, packet)
            if not self.server.info["midi"]:
                self.assertEqual(status, 422)
                continue
            self.assertEqual(status, 200, data[:150])
            with wave.open(io.BytesIO(data)) as w:
                self.assertAlmostEqual(w.getnframes()/w.getframerate(), 2, delta=.01)
                self.assertTrue(any(w.readframes(48000)))

    def test_formats(self):
        self.assertEqual(set(self.server.info["formats"]),set(api.CODECS))
        for fmt,codec in zip(["mp3","ogg","wav","flac","m4a","aac","mp4"],
                             ["mp3","vorbis","pcm_s16le","flac","aac","aac","aac"]):
            with self.subTest(format=fmt):
                status,data=self.call("/voice-api/encode?format="+fmt+"&rate=44100&bitrate=160&effect=none",self.wav)
                self.assertEqual(status,200)
                meta=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json","pipe:0"],input=data))
                self.assertEqual(meta["streams"][0]["codec_name"],codec)
                self.assertEqual(meta["streams"][0]["sample_rate"],"44100")

    def test_filters(self):
        for effect in ["clear","master","duo","third","fifth","choir","trim"]:
            with self.subTest(effect=effect):
                status,data=self.call("/voice-api/encode?format=wav&rate=48000&bitrate=256&effect="+effect,self.wav)
                self.assertEqual(status,200)
                with wave.open(io.BytesIO(data)) as w:
                    self.assertAlmostEqual(w.getnframes()/w.getframerate(),2,delta=.1)
                    self.assertTrue(any(w.readframes(48000)))


if __name__=="__main__":
    unittest.main(verbosity=2)
