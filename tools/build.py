#!/usr/bin/env python3
"""Rebuild the derived files of Hime Lyrics Studio after editing the sources.

- Hime-Lyrics-Studio.html : single-file build (CSS, workers and studio inlined).
- offline-assets.json     : inventory (size + SHA-256) checked by the service worker.
- sw.js                   : RELEASE pinned to the inventory digest.

Run from anywhere:  python3 tools/build.py
"""
import argparse
import base64
import hashlib
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORKERS = [
    ("acousticWorker", "acoustic-worker.js"),
    ("voiceWorker", "voice-worker.js"),
    ("cloneWorker", "clone-worker.js"),
    ("vocalWorker", "vocal-worker.js"),
    ("speechWorker", "speech-worker.js"),
]
PLACEHOLDER = 'const RELEASE = "__MANIFEST_SHA256__";'


def text(name):
    return (ROOT / name).read_text(encoding="utf-8")


def single_file():
    index, css, js = text("index.html"), text("studio.css"), text("studio.js")
    cover = "exemples/pochette.webp"
    for name in ("studio.css", "studio.js", cover):
        version = hashlib.sha256((ROOT / name).read_bytes()).hexdigest()[:12]
        index = re.sub(r'\./' + re.escape(name) + r'(?:\?v=[0-9a-f]+)?(?=")', "./" + name + "?v=" + version, index)
    (ROOT / "index.html").write_text(index, encoding="utf-8")
    image = base64.b64encode((ROOT / cover).read_bytes()).decode("ascii")
    index = re.sub(r'\./' + re.escape(cover) + r'\?v=[0-9a-f]+(?=")', 'data:image/webp;base64,' + image, index)
    index = re.sub(r'(\./studio\.(?:js|css))\?v=[0-9a-f]+(?=")', r'\1', index)
    index = index.replace('<link rel="preload" href="./studio.js" as="script">\n', '')
    head, rest = index.split('<link rel="stylesheet" href="./studio.css">')
    body, tail = rest.split('<script src="./studio.js"></script>')
    sounds = text("exemples/sons-demo.json")
    json.loads(sounds)
    if "</script" in sounds.lower():
        raise SystemExit("Unsafe demo data")
    scripts = '<script id="demoSounds" type="application/json">' + sounds + '</script>\n'
    for ident, name in WORKERS:
        source = text(name)
        if "</script" in source.lower():
            raise SystemExit(name + " contains </script and cannot be inlined")
        scripts += '<script id="%s" type="text/plain">%s</script>\n' % (ident, source)
    if "</script" in js.lower():
        raise SystemExit("studio.js contains </script and cannot be inlined")
    page = head + "<style>" + css + "</style>" + body.rstrip() + "\n" + scripts + "<script>" + js + "</script>" + tail
    (ROOT / "Hime-Lyrics-Studio.html").write_text(page, encoding="utf-8")


def manifest(reuse_models=False):
    previous = json.loads(text("offline-assets.json"))
    sw = text("sw.js")
    if reuse_models:
        expected = hashlib.sha256((ROOT / "offline-assets.json").read_bytes()).hexdigest()
        if 'const RELEASE = "' + expected + '";' not in sw:
            raise SystemExit("Previous release and offline inventory do not match")
    sw = re.sub(r'const RELEASE = "[^"]*";', PLACEHOLDER, sw, count=1)
    files = []
    if not any(item["path"] == "exemples/Les-heures-bleues.hime" for item in previous["files"]):
        previous["files"].append({"path": "exemples/Les-heures-bleues.hime", "mime": "application/octet-stream"})
    if not any(item["path"] == "exemples/sons-demo.json" for item in previous["files"]):
        previous["files"].append({"path": "exemples/sons-demo.json", "mime": "application/json"})
    if not any(item["path"] == "exemples/pochette.webp" for item in previous["files"]):
        previous["files"].append({"path": "exemples/pochette.webp", "mime": "image/webp"})
    for entry in previous["files"]:
        path = ROOT / entry["path"]
        # Only for a sparse checkout at the exact same model revision. Runtime
        # verification still checks every model against the complete inventory.
        if reuse_models and not path.exists() and re.fullmatch(
            r"(?:voice-model/(?:vocals|converter)\.onnx\.\d+|recognition/ort-wasm-simd-threaded\.jsep\.wasm|"
            r"recognition/models/Xenova/whisper-base/(?:tokenizer\.json|onnx/(?:encoder_model|decoder_model_merged)_quantized\.onnx\.\d+))",
            entry["path"],
        ):
            print("Keeping pinned model", entry["path"])
            files.append(entry)
            continue
        data = path.read_bytes()
        files.append({**entry, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})
    inventory = {
        "format": 1,
        "workerTemplate": hashlib.sha256(sw.encode("utf-8")).hexdigest(),
        "bytes": sum(f["bytes"] for f in files),
        "files": files,
    }
    raw = (json.dumps(inventory, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    (ROOT / "offline-assets.json").write_bytes(raw)
    release = hashlib.sha256(raw).hexdigest()
    (ROOT / "sw.js").write_text(sw.replace(PLACEHOLDER, 'const RELEASE = "%s";' % release, 1), encoding="utf-8")
    return release


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reuse-models", action="store_true",
                        help="Use pinned sizes and hashes for absent, unchanged model binaries only.")
    args = parser.parse_args()
    single_file()
    print("offline release", manifest(args.reuse_models))
