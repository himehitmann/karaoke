#!/usr/bin/env python3
"""Stage only the verified public Hime release for Workers Static Assets."""
import hashlib
import json
from pathlib import Path
import re
import tempfile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / ".wrangler" / "hime-public"
MAX_FILE = 25 * 1024**2
MAX_FILES = 20_000
# Files loaded by workers or embedded by the offline kit, outside index.html.
RUNTIME = {
    "index.html", "Hime-Lyrics-Studio.html", "offline-ui.js", "tts-assets.json",
    "acoustic-worker.js", "clone-worker.js", "speech-worker.js",
    "tts-worker.js", "vocal-worker.js", "voice-worker.js",
}
PUBLIC = re.compile(
    r"type/[a-z-]+(?:\.ttf|-LICENSE\.txt)"
    r"|kit/(?:LIRE-MOI\.txt|Lancer-Hime\.(?:cmd|command)|LanceurWindows\.cs|lancer\.py)"
    r"|exemples/(?:Les-heures-bleues\.hime|sons-demo\.json|Afterglow\.lrc|Styles-Hime(?:-2)?\.mp4"
    r"|(?:pochette|onde|collections)\.webp|chant/(?:CREDITS\.md|(?:soprano|alto)\.wav))"
    r"|voice-model/(?:[A-Za-z_-]+\.txt|(?:converter|vocals|ref_encoder)\.onnx(?:\.\d+)?)"
    r"|recognition/(?:[A-Za-z_-]+\.txt|ort[.\w-]+\.(?:mjs|wasm)|transformers\.min\.js"
    r"|models/Xenova/whisper-base/(?:\w+\.json|onnx/(?:parts\.json|[a-z_]+\.onnx\.\d+)))"
)


def read(name):
    source = ROOT / name
    if source.resolve() != source or not source.is_file() or source.stat().st_size > MAX_FILE:
        raise SystemExit(f"Fichier absent, indirect ou supérieur à 25 Mio — {name}")
    return source.read_bytes()


def sha(data):
    return hashlib.sha256(data).hexdigest()


def stage(directory):
    raw = read("offline-assets.json")
    manifest = json.loads(raw)
    worker = read("sw.js")
    release = f'const RELEASE = "{sha(raw)}";'.encode()
    template = worker.replace(release, b'const RELEASE = "__MANIFEST_SHA256__";', 1)
    if (manifest["format"] != 1 or release not in worker or
            sha(template) != manifest["workerTemplate"]):
        raise SystemExit("Le manifeste et sw.js ne correspondent pas. Relance python3 tools/build.py.")
    if len(manifest["files"]) + 2 > MAX_FILES:
        raise SystemExit("Trop de fichiers pour Workers Free.")
    index = read("index.html").decode("utf-8")
    page_files = set(re.findall(r'(?:src|href)="\./([^"?]+)', index))
    required = RUNTIME | page_files
    names = set()
    total = 0
    for entry in manifest["files"]:
        name = entry["path"]
        if name in names or not (PUBLIC.fullmatch(name) or name in required and
                                 re.fullmatch(r"[a-zA-Z0-9-]+\.(?:html|js|css|json)", name)):
            raise SystemExit(f"Entrée non publique ou dupliquée — {name}")
        data = read(name)
        if len(data) != entry["bytes"] or sha(data) != entry["sha256"]:
            raise SystemExit(f"Version obsolète pour {name}. Relance python3 tools/build.py.")
        target = directory / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        names.add(name)
        total += len(data)
    if total != manifest["bytes"] or required - names:
        raise SystemExit(f"Inventaire incomplet — {sorted(required - names)}")
    (directory / "offline-assets.json").write_bytes(raw)
    (directory / "sw.js").write_bytes(worker)
    # Keep both / and /index.html usable without a redirect or a Worker call.
    (directory / "_redirects").write_text("/ /index.html 200\n", encoding="utf-8")
    return len(names) + 2, total + len(worker) + len(raw)


def main():
    if OUT.parent.is_symlink() or OUT.is_symlink():
        raise SystemExit("Le dossier de sortie ne doit pas être un lien symbolique.")
    OUT.parent.mkdir(exist_ok=True)
    # Never merge into a previous output. A removed file must not survive.
    with tempfile.TemporaryDirectory(dir=OUT.parent) as temp:
        fresh = Path(temp) / "assets"
        fresh.mkdir()
        count, size = stage(fresh)
        if OUT.exists():
            OUT.rename(Path(temp) / "previous")
        fresh.rename(OUT)
    print(f"Hime · {count} fichiers publics · {size / 1024**2:.2f} Mio")


if __name__ == "__main__":
    main()
