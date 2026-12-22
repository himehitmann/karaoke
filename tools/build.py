#!/usr/bin/env python3
"""Rebuild the derived files of Hime Lyrics Studio after editing the sources.

- Hime-Lyrics-Studio.html : single-file build (CSS, workers and studio inlined).
- offline-assets.json     : inventory (size + SHA-256) checked by the service worker.
- sw.js                   : RELEASE pinned to the inventory digest.

Run from anywhere:  python3 tools/build.py
"""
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
    for name in ("studio.css", "studio.js"):
        version = hashlib.sha256((ROOT / name).read_bytes()).hexdigest()[:12]
        index = re.sub(r'\./' + re.escape(name) + r'(?:\?v=[0-9a-f]+)?(?=")', "./" + name + "?v=" + version, index)
    (ROOT / "index.html").write_text(index, encoding="utf-8")
    index = re.sub(r'(\./studio\.(?:js|css))\?v=[0-9a-f]+(?=")', r'\1', index)
    head, rest = index.split('<link rel="stylesheet" href="./studio.css">')
    body, tail = rest.split('<script src="./studio.js"></script>')
    scripts = ""
    for ident, name in WORKERS:
        source = text(name)
        if "</script" in source.lower():
            raise SystemExit(name + " contains </script and cannot be inlined")
        scripts += '<script id="%s" type="text/plain">%s</script>\n' % (ident, source)
    if "</script" in js.lower():
        raise SystemExit("studio.js contains </script and cannot be inlined")
    page = head + "<style>" + css + "</style>" + body.rstrip() + "\n" + scripts + "<script>" + js + "</script>" + tail
    (ROOT / "Hime-Lyrics-Studio.html").write_text(page, encoding="utf-8")


def manifest():
    previous = json.loads(text("offline-assets.json"))
    sw = text("sw.js")
    sw = re.sub(r'const RELEASE = "[^"]*";', PLACEHOLDER, sw, count=1)
    files = []
    for entry in previous["files"]:
        path = ROOT / entry["path"]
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
    single_file()
    print("offline release", manifest())
