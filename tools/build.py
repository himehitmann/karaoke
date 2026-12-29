#!/usr/bin/env python3
"""Rebuild the derived files of Hime Lyrics Studio after editing the sources.

- Hime-Lyrics-Studio.html : CSS, fonts, workers, enhancement and studio inlined.
- offline-assets.json     : inventory (size + SHA-256) checked by the service worker.
- sw.js                   : RELEASE pinned to the inventory digest.
- Markdown guides         : studio and demo links keyed to the same release.

Run from anywhere:  python3 tools/build.py
"""
import argparse
import base64
import hashlib
import json
import pathlib
import re
from urllib.parse import parse_qsl, urlencode, urlsplit

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONTS = sorted((ROOT / "type").glob("*.ttf"))
LICENSES = sorted((ROOT / "type").glob("*-LICENSE.txt"))
WORKERS = [
    ("acousticWorker", "acoustic-worker.js"),
    ("voiceWorker", "voice-worker.js"),
    ("cloneWorker", "clone-worker.js"),
    ("vocalWorker", "vocal-worker.js"),
    ("speechWorker", "speech-worker.js"),
]
PLACEHOLDER = 'const RELEASE = "__MANIFEST_SHA256__";'
PAGES = "https://himehitmann.github.io/karaoke/"
STUDIO = "https://hime-lyrics-studio.formaskills-examens.workers.dev/"


def text(name):
    return (ROOT / name).read_text(encoding="utf-8")


def inline_fonts(css):
    for font in FONTS:
        url = "./type/" + font.name
        if url not in css:
            raise SystemExit("Missing @font-face URL for " + url)
        if not font.with_name(font.stem + "-LICENSE.txt").is_file():
            raise SystemExit("Missing license for " + url)
        data = base64.b64encode(font.read_bytes()).decode("ascii")
        css = css.replace(url, "data:font/ttf;base64," + data)
    for license_file in LICENSES:
        notice = license_file.read_text(encoding="utf-8")
        if "*/" in notice or "</style" in notice.lower():
            raise SystemExit("Cannot inline " + license_file.name + " in a CSS comment")
        css += "\n/* " + license_file.name + "\n" + notice + "\n*/\n"
    return css


def single_file():
    # Keep one implementation for CORS-capable browsers, standalone HTML and
    # the relay. The module has no imports and only named exports.
    web = re.sub(r"^export ", "", text("relay/twitter.mjs"), flags=re.M)
    if re.search(r"^(?:import|export) ", web, flags=re.M):
        raise SystemExit("Unexpected dependency in Twitter resolver")
    (ROOT / "video-twitter.js").write_text(
        "// Built from relay/twitter.mjs by tools/build.py\n(() => {\n" + web +
        "\nwindow.HimeTwitter=Object.freeze({resolveTwitter,isTwitterMedia,normalizeTwitter});\n})();\n", encoding="utf-8")
    index, css = text("index.html"), inline_fonts(text("studio.css"))
    scripts_to_inline = ("enhancement.js", "tracking.js", "foreground.js", "follow.js", "staging.js", "translation.js", "playlist-lyrics.js", "highlights.js", "shorts.js", "youtube-upload.js", "publish.js", "lyricsfile.js", "portrait-models.js", "portrait.js", "photo-plan.js", "photo-studio.js", "spatial.js", "projects.js", "video-final.js", "studio.js", "read-document.js", "narration-cache.js", "dub-timeline.js", "narration.js", "hub.js", "video-compat.js", "video-join.js", "video-twitter.js", "video-public.js", "video-link.js")
    pictures = ("exemples/pochette.webp", "exemples/onde.webp", "exemples/collections.webp")
    for name in ("studio.css", *scripts_to_inline, *pictures):
        version = hashlib.sha256((ROOT / name).read_bytes()).hexdigest()[:12]
        index = re.sub(r'\./' + re.escape(name) + r'(?:\?v=[0-9a-f]+)?(?=")', "./" + name + "?v=" + version, index)
    (ROOT / "index.html").write_text(index, encoding="utf-8")
    for cover in pictures:
        image = base64.b64encode((ROOT / cover).read_bytes()).decode("ascii")
        index = re.sub(r'\./' + re.escape(cover) + r'\?v=[0-9a-f]+(?=")', 'data:image/webp;base64,' + image, index)
    index = re.sub(r'(\./(?:studio\.css|studio\.js|enhancement\.js|tracking\.js|foreground\.js|follow\.js|staging\.js|translation\.js|playlist-lyrics\.js|highlights\.js|shorts\.js|youtube-upload\.js|publish\.js|lyricsfile\.js|portrait-models\.js|portrait\.js|photo-plan\.js|photo-studio\.js|spatial\.js|projects\.js|read-document\.js|narration-cache\.js|dub-timeline\.js|narration\.js|hub\.js|video-final\.js|video-compat\.js|video-join\.js|video-twitter\.js|video-public\.js|video-link\.js))\?v=[0-9a-f]+(?=")', r'\1', index)
    for name in scripts_to_inline:
        index = index.replace(f'<link rel="preload" href="./{name}" as="script">\n', '')
    head, rest = index.split('<link rel="stylesheet" href="./studio.css">')
    body, tail = rest.split('<script src="./enhancement.js"></script>')
    for name in scripts_to_inline[1:]:
        tail = tail.replace(f'<script src="./{name}"></script>', '')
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
    for name in scripts_to_inline:
        source = text(name)
        if "</script" in source.lower():
            raise SystemExit(name + " contains </script and cannot be inlined")
        scripts += "<script>" + source + "</script>\n"
    page = head + "<style>" + css + "</style>" + body.rstrip() + "\n" + scripts + tail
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
    required = {
        "exemples/Les-heures-bleues.hime": "application/octet-stream",
        "exemples/sons-demo.json": "application/json",
        "exemples/chant/soprano.wav": "audio/wav",
        "exemples/chant/alto.wav": "audio/wav",
        "exemples/chant/CREDITS.md": "text/markdown",
        "exemples/Afterglow.lrc": "text/plain",
        "exemples/Styles-Hime.mp4": "video/mp4",
        "exemples/Styles-Hime-2.mp4": "video/mp4",
        **{"exemples/"+name+".webp": "image/webp" for name in ("pochette","onde","collections")},
        "hub.js": "text/javascript",
        "video-compat.js": "text/javascript",
        "video-join.js": "text/javascript",
        "video-twitter.js": "text/javascript",
        "video-public.js": "text/javascript",
        "video-link.js": "text/javascript",
        "video-final.js": "text/javascript",
        "projects.js": "text/javascript",
        "enhancement.js": "text/javascript",
        "tracking.js": "text/javascript",
        "foreground.js": "text/javascript",
        "follow.js": "text/javascript",
        "staging.js": "text/javascript",
        "translation.js": "text/javascript",
        "playlist-lyrics.js": "text/javascript",
        "highlights.js": "text/javascript",
        "shorts.js": "text/javascript",
        "youtube-upload.js": "text/javascript",
        "publish.js": "text/javascript",
        "lyricsfile.js": "text/javascript",
        "portrait-models.js": "text/javascript",
        "portrait.js": "text/javascript",
        "photo-plan.js": "text/javascript",
        "photo-studio.js": "text/javascript",
        "spatial.js": "text/javascript",
        "read-document.js": "text/javascript",
        "narration-cache.js": "text/javascript",
        "dub-timeline.js": "text/javascript",
        "narration.js": "text/javascript",
        "tts-assets.json": "application/json",
        "tts-worker.js": "text/javascript",
        **{"type/" + f.name: "font/ttf" for f in FONTS},
        **{"type/" + f.name: "text/plain" for f in LICENSES},
    }
    known = {item["path"] for item in previous["files"]}
    for name, mime in required.items():
        if name not in known:
            previous["files"].append({"path": name, "mime": mime})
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


def version_studio_links(release):
    # Keep the guides outside the inventory so their URLs cannot change their own digest.
    links = re.compile(r"(?<=\]\()" + "(?:" + re.escape(PAGES) + "|" + re.escape(STUDIO) + ")" + r"[^\s)]*(?=\))")

    def update(match):
        url = urlsplit(match.group())
        params = [(k, v) for k, v in parse_qsl(url.query, keep_blank_values=True) if k != "v"]
        params.append(("v", release[:12]))
        return url._replace(query=urlencode(params)).geturl()

    callback = ROOT / "relay/api/connect.mjs"
    if callback.exists():
        original = callback.read_text(encoding="utf-8")
        updated = re.sub(re.escape(PAGES) + r"(?:\?v=[0-9a-f]+)?#service-video=",
                         PAGES + "?v=" + release[:12] + "#service-video=", original)
        if updated != original:
            callback.write_text(updated, encoding="utf-8")

    for guide in ROOT.glob("*.md"):
        original = guide.read_text(encoding="utf-8")
        updated = links.sub(update, original)
        if updated != original:
            guide.write_text(updated, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reuse-models", action="store_true",
                        help="Use pinned sizes and hashes for absent, unchanged model binaries only.")
    args = parser.parse_args()
    single_file()
    release = manifest(args.reuse_models)
    version_studio_links(release)
    print("offline release", release)
