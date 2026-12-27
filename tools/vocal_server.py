"""Optional, loopback-only Hime audio, video and document service."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import select
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.request
from urllib.parse import urlsplit, parse_qs, quote
from xml.etree import ElementTree
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT / "tools"))
import vocal_score
import dub_video
import video_link
sys.path.insert(0, str(ROOT / "kit"))
from lancer import Handler, Server, HOST, port_number

MANIFEST = json.loads((ROOT / "tts-assets.json").read_text())
CODECS = {"mp3": ("libmp3lame", "mp3", "audio/mpeg"), "flac": ("flac", "flac", "audio/flac"),
          "ogg": ("libvorbis", "ogg", "audio/ogg"), "aac": ("aac", "adts", "audio/aac"),
          "m4a": ("aac", "ipod", "audio/mp4"), "mp4": ("aac", "mp4", "audio/mp4"),
          "wav": ("pcm_s16le", "wav", "audio/wav")}
MAX_AUDIO = 512 * 1024**2
MAX_SCORE = 18 * 1024**2
MAX_DOC = 32 * 1024**2
SLOT = threading.BoundedSemaphore(2)


def correct(path, item):
    if not path.is_file() or path.is_symlink() or path.stat().st_size != item["bytes"]:
        return False
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest() == item["sha256"]


def install(where):
    where.mkdir(parents=True, exist_ok=True)
    for name, item in MANIFEST.items():
        dest = where / name
        if correct(dest, item):
            continue
        print("Installation", name, flush=True)
        with tempfile.TemporaryDirectory(dir=where) as folder:
            temp = Path(folder) / "download"
            with urllib.request.urlopen(item["url"], timeout=180) as src, temp.open("wb") as out:
                shutil.copyfileobj(src, out)
            if not correct(temp, item):
                raise ValueError(f"Empreinte invalide pour {name}")
            temp.replace(dest)


def read_text(raw, kind):
    if kind == "docx":
        with ZipFile(io.BytesIO(raw)) as archive:
            part = archive.getinfo("word/document.xml")
            if part.file_size > MAX_DOC:
                raise ValueError("Document décompressé trop grand.")
            xml = archive.read(part)
        if b"<!DOCTYPE" in xml.upper() or b"<!ENTITY" in xml.upper():
            raise ValueError("Déclaration XML interdite.")
        tree = ElementTree.fromstring(xml)
        text = "\n".join("".join(t.text or "" for t in p.iterfind(".//{*}t")) for p in tree.iterfind(".//{*}p"))
    elif kind == "pdf":
        from pypdf import PdfReader
        pdf = PdfReader(io.BytesIO(raw))
        if pdf.is_encrypted:
            raise ValueError("PDF verrouillé.")
        text = "\n".join(page.extract_text() or "" for page in pdf.pages)
    else:
        raise ValueError("Format de document inconnu.")
    if not text.strip():
        raise ValueError("Texte introuvable. Un scan nécessite une reconnaissance de caractères.")
    return text.strip().encode("utf-8")


def convert(raw, fmt, rate, bitrate, effect):
    codec, container, mime = CODECS[fmt]
    if rate not in ("24000", "44100", "48000") or bitrate not in ("96", "160", "256"):
        raise ValueError("Réglage audio invalide.")
    if raw[:4] != b"RIFF" or raw[8:16] != b"WAVEfmt " or raw[20:22] != b"\x01\x00":
        raise ValueError("Seul le WAV PCM est accepté.")
    if effect in vocal_score.EFFECTS:
        raw = vocal_score.run(raw,effect)
        effect = "none"
    # Pass a fixed filter graph, never a user expression, URL or media pathname.
    graph = {"none": "anull", "clear": "highpass=f=75,afftdn=nr=10:nf=-35:tn=1,equalizer=f=3200:t=q:w=1:g=2,"
             "acompressor=threshold=0.125:ratio=2:attack=10:release=120:makeup=1.6,alimiter=limit=0.94:latency=1",
             "master": "loudnorm=I=-16:LRA=11:TP=-1.5",
             "trim": "silenceremove=start_periods=1:start_duration=0.06:start_threshold=-48dB:"
                     "stop_periods=-1:stop_duration=0.9:stop_threshold=-48dB:stop_silence=0.35"}
    cmd = ["ffmpeg", "-nostdin", "-v", "error", "-protocol_whitelist", "pipe", "-f", "wav", "-i", "pipe:0",
           "-map", "0:a:0", "-map_metadata", "-1", "-threads", "1"]
    if effect in ("duo", "choir", "third", "fifth"):
        shifts = {"duo": [-12], "choir": [-12, 7], "third": [4], "fifth": [7]}[effect]
        filters = ["[0:a]aresample=48000,asplit=" + str(len(shifts)+1) + "[dry]" +
                   "".join(f"[v{i}]" for i in range(len(shifts)))]
        for i, shift in enumerate(shifts):
            hz = round(48000 * 2**(shift / 12))
            filters.append(f"[v{i}]asetrate={hz},aresample=48000,atempo={48000/hz},volume=0.38[h{i}]")
        filters.append("[dry]"+"".join(f"[h{i}]" for i in range(len(shifts))) +
                       f"amix=inputs={len(shifts)+1}:duration=first:normalize=0,alimiter=limit=0.95:latency=1")
        cmd += ["-af", ";".join(filters)]
    else:
        cmd += ["-af", graph[effect]]
    cmd += ["-ar", rate, "-c:a", codec]
    if fmt == "ogg":
        cmd += ["-q:a", {"96":"2","160":"5","256":"8"}[bitrate]]
    elif fmt not in ("wav", "flac"):
        cmd += ["-b:a", bitrate+"k"]
    # Seekable output allows finalizing the WAV header and MP4 index.
    with tempfile.TemporaryDirectory() as folder:
        result = Path(folder) / ("export."+fmt)
        subprocess.run(cmd + ["-f", container, str(result)], input=raw, stdout=subprocess.DEVNULL,
                       stderr=subprocess.PIPE, timeout=600, check=True)
        if result.stat().st_size < 45:
            raise ValueError("Aucun signal après traitement.")
        return result.read_bytes(), mime


def capabilities():
    import importlib.util
    ffmpeg = shutil.which("ffmpeg")
    codecs = subprocess.check_output([ffmpeg, "-hide_banner", "-encoders"], timeout=8).decode() if ffmpeg else ""
    world = bool(ffmpeg and vocal_score.available())
    return {"service":"hime-voice-1", "score":vocal_score.EFFECTS if world else {},
            "videoLink":video_link.available(), "videoDub":dub_video.available(), "midi":vocal_score.SCORE_EFFECTS if world else {}, "formats":[k for k, v in CODECS.items() if v[0] in codecs.split()],
            "pdf": importlib.util.find_spec("pypdf") is not None, "docx":True}


class Synthesizer:
    """One bounded session per desktop. Accept token IDs, never paths or URLs."""
    def __init__(self, models):
        self.lock = threading.Lock()
        self.models = models
        self.session = None

    def run(self, body):
        import numpy as np
        import onnxruntime as ort
        data = json.loads(body)
        ids, voice, speed = data["ids"], data["voice"], float(data["speed"])
        if (type(voice) is not str or not voice.isidentifier() or
                type(ids) is not list or not 1 <= len(ids) <= 360
                or not all(type(v) is int and 0 <= v < 178 for v in ids)
                or not 0.5 <= speed <= 2):
            raise ValueError("Séquence invalide")
        with self.lock:
            style = np.fromfile(self.models["speech-model/"+voice+".bin"], dtype="<f4").reshape(-1,256)
            if self.session is None:
                ort.disable_telemetry_events()
                opts = ort.SessionOptions()
                opts.intra_op_num_threads = 2
                opts.inter_op_num_threads = 1
                opts.enable_mem_pattern = False
                opts.enable_cpu_mem_arena = False
                self.session = ort.InferenceSession(str(self.models["speech-model/model_quantized.onnx"]),
                                                     sess_options=opts, providers=["CPUExecutionProvider"])
            audio = self.session.run(None, {"input_ids":np.array([[0, *ids, 0]], dtype=np.int64),
                                            "style":style[len(ids)-1:len(ids)],
                                            "speed":np.array([speed],dtype=np.float32)})[0]
            if not np.all(np.isfinite(audio)) or np.max(np.abs(audio)) < 0.001:
                raise ValueError("Signal vide")
            return audio.astype("<f4",copy=False).tobytes()


class VoiceHandler(Handler):
    def answer(self, data, mime, status=200):
        self.reply(status, len(data), {"Content-Type": mime, "Cross-Origin-Resource-Policy":"same-origin"})
        if self.command != "HEAD":
            self.wfile.write(data)

    def do_GET(self):
        if self.path != "/voice-api/info":
            return self.serve()
        if self.headers.get("Host") != f"{HOST}:{self.server.server_port}":
            return self.reply(403)
        self.answer(json.dumps(self.server.info).encode(), "application/json")

    def send_video(self, body):
        # The client closes its connection when cancelling an in-progress request.
        def cancelled():
            return bool(select.select([self.connection], [], [], 0)[0])

        with tempfile.TemporaryDirectory(prefix="hime-link-") as directory:
            codecs = self.headers.get("X-Hime-Edit")
            video, title = video_link.download(body, Path(directory), cancelled,
                                               codecs=codecs.split(",") if codecs else None)
            with video.open("rb") as stream:
                self.reply(200, video.stat().st_size, {
                    "Content-Type": video_link.MIME[video.suffix],
                    "Cross-Origin-Resource-Policy": "same-origin",
                    "X-Hime-Title": quote(title, safe=""),
                    "X-Hime-Converted": "h264" if video.name == "edit.mp4" else "none",
                })
                shutil.copyfileobj(stream, self.wfile, length=256 * 1024)

    def do_POST(self):
        host = f"{HOST}:{self.server.server_port}"
        if (self.headers.get("Host") != host or self.headers.get("Origin") != "http://"+host
                or self.headers.get("X-Hime") != "local" or self.headers.get("Transfer-Encoding")):
            return self.reply(403)
        target = urlsplit(self.path)
        if target.path not in ("/voice-api/document", "/voice-api/encode", "/voice-api/speak",
                               "/voice-api/midi", "/voice-api/score", "/voice-api/dub", "/voice-api/video"):
            return self.reply(404)
        doc = target.path.endswith("document")
        speak = target.path.endswith("speak")
        midi = target.path.endswith("midi")
        score = target.path.endswith("score")
        dub = target.path.endswith("dub")
        limit = {"/voice-api/video": video_link.MAX_URL,
                 "/voice-api/speak":8192, "/voice-api/document":MAX_DOC,
                 "/voice-api/midi":vocal_score.MAX_MIDI_BYTES,
                 "/voice-api/score":MAX_SCORE+vocal_score.MAX_MIDI_BYTES+4,
                 "/voice-api/dub":dub_video.MAX_VIDEO+dub_video.MAX_WAV+4}.get(target.path,MAX_AUDIO)
        size = self.headers.get("Content-Length", "")
        if not size.isdecimal() or len(size)>10 or not 1<=int(size)<=limit:
            return self.reply(413)
        if not SLOT.acquire(False):
            return self.reply(503)
        try:
            q = {k:v[0] for k,v in parse_qs(target.query, max_num_fields=4).items()}
            if dub:
                if not self.server.info["videoDub"] or int(size)<4:
                    return self.reply(422)
                length = int.from_bytes(self.rfile.read(4),"big")
                remaining = int(size)-length-4
                if not 1<=length<=dub_video.MAX_VIDEO or not 44<=remaining<=dub_video.MAX_WAV:
                    return self.reply(422)
                video = self.rfile.read(length)
                wav = self.rfile.read(remaining)
                if len(video)!=length or len(wav)!=remaining:
                    return self.reply(400)
                return self.answer(dub_video.run(video,wav), "video/mp4")
            body = self.rfile.read(int(size))
            if len(body) != int(size):
                return self.reply(400)
            if target.path == "/voice-api/video":
                return self.send_video(body)
            if speak:
                if not self.server.info["native"]:
                    return self.reply(503)
                try:
                    output = self.server.synth.run(body)
                except Exception:
                    return self.reply(422)
                return self.answer(output, "application/octet-stream")
            if doc:
                # Read user documents in a short-lived process with a timeout.
                p = subprocess.run([sys.executable, __file__, "--read", q["format"]], input=body,
                                   capture_output=True, timeout=90)
                if p.returncode:
                    return self.answer(p.stderr[:300] or b"Document illisible", "text/plain", 422)
                return self.answer(p.stdout, "text/plain; charset=utf-8")
            if midi:
                return self.answer(json.dumps(vocal_score.inspect_midi(body)).encode(), "application/json")
            if score:
                # A four-byte network-order length, raw SMF, then one WAV.
                length = int.from_bytes(body[:4], "big")
                if not 1 <= length <= vocal_score.MAX_MIDI_BYTES or not 44 <= len(body)-4-length <= MAX_SCORE:
                    return self.reply(422)
                if (q["effect"] not in self.server.info["midi"]
                        or q["format"] not in self.server.info["formats"]):
                    return self.reply(422)
                body = vocal_score.run(body[4+length:], q["effect"], body[4:4+length])
                q["effect"] = "none"
            if q.get("effect") in vocal_score.EFFECTS and len(body)>MAX_SCORE:
                return self.reply(413)
            self.answer(*convert(body, q["format"], q["rate"], q["bitrate"], q["effect"]))
        except ValueError as err:
            self.answer(str(err).encode()[:300],"text/plain",422)
        except (ConnectionResetError, BrokenPipeError):
            return  # The editor cancelled the request or closed the project.
        except (KeyError, OSError, subprocess.SubprocessError):
            return self.reply(422)
        finally:
            SLOT.release()


def make_server(port, where):
    app = Server((HOST,port),VoiceHandler)
    app.base, app.assets, app.types, app.info = "/", {}, {}, capabilities()
    for entry in json.loads((ROOT / "offline-assets.json").read_text())["files"]:
        path = ROOT / entry["path"]
        if path.resolve() == path and path.is_file():
            app.assets[entry["path"]] = path
            app.types[path] = entry["mime"]
    app.assets.update({name: ROOT/name for name in ("offline-assets.json","sw.js")})
    for name, item in MANIFEST.items():
        if correct(where/name,item):
            app.assets["speech-model/"+name] = where/name
    app.info["models"] = sum(k.startswith("speech-model/") for k in app.assets)
    import importlib.util
    app.info["native"] = bool(importlib.util.find_spec("onnxruntime") and
                              "speech-model/model_quantized.onnx" in app.assets)
    app.synth = Synthesizer(app.assets)
    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--open",action="store_true",help="Open the local editor after binding to the loopback port")
    parser.add_argument("--install",action="store_true")
    parser.add_argument("--models",type=Path,default=Path.home()/".hime"/"speech")
    parser.add_argument("--port",type=port_number,default=48192)
    parser.add_argument("--read",choices=["docx","pdf"],help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.read:
        try:
            if sys.platform == "linux":
                import resource
                resource.setrlimit(resource.RLIMIT_AS, (1024**3,1024**3))
            sys.stdout.buffer.write(read_text(sys.stdin.buffer.read(MAX_DOC+1),args.read))
        except Exception as e:
            sys.exit(str(e) if type(e) is ValueError else "Document illisible ou endommagé.")
    else:
        if args.install:
            install(args.models)
        with make_server(args.port,args.models) as server:
            print(f"Hime · http://{HOST}:{server.server_port}/ · {server.info['models']} fichiers vocaux vérifiés",flush=True)
            if args.open:
                import webbrowser
                try:
                    webbrowser.open(f"http://{HOST}:{server.server_port}/")
                except (OSError, webbrowser.Error):
                    pass
            server.serve_forever()
