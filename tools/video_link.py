"""One public YouTube/TikTok video per request from the local Hime editor."""
import importlib.util
import json
import re
import shutil
import subprocess
import sys
import time
from urllib.error import HTTPError
from urllib.parse import parse_qs, urljoin, urlsplit
from urllib.request import build_opener, HTTPRedirectHandler

MAX_URL = 4096
MAX_BYTES = 1024**3
MIME = {".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime"}
BAD_LINK = "Colle le lien HTTPS d’une vidéo YouTube ou TikTok publique."
TOO_LARGE = "Cette vidéo dépasse la limite de 1 Gio. Importe le fichier depuis ton appareil."
UNAVAILABLE = "Vidéo inaccessible. Vérifie le lien et les autorisations de téléchargement de la plateforme."


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def _expand_short_url(url):
    # Never follow an arbitrary Location, even on a known short-link domain.
    try:
        with build_opener(NoRedirect()).open(url, timeout=10):
            pass
    except HTTPError as exc:
        with exc:
            if exc.code in (301, 302, 303, 307, 308) and exc.headers.get("Location"):
                return urljoin(url, exc.headers["Location"])
    except OSError:
        pass
    raise ValueError("Lien court indisponible. Copie l’adresse de la vidéo ouverte dans TikTok.")


def canonical(url, redirects=3):
    """Keep only a video ID and optional TikTok handle. Discard tracking and playlists."""
    if not isinstance(url, str) or not 1 <= len(url) <= MAX_URL or re.search(r"[\x00-\x20\\\x7f]", url):
        raise ValueError(BAD_LINK)
    try:
        parts = urlsplit(url)
        if parts.scheme != "https":
            raise ValueError()
        host, path = parts.netloc.lower(), parts.path
        video_id = ""
        if host in ("youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"):
            if path in ("/watch", "/watch/"):
                ids = parse_qs(parts.query, max_num_fields=50).get("v", [])
                if len(ids) == 1:
                    video_id = ids[0]
            else:
                match = re.fullmatch(r"/(?:shorts|embed|live)/([\w-]{11})/?", path)
                if match:
                    video_id = match[1]
        elif host in ("youtu.be", "www.youtu.be"):
            video_id = path[1:].removesuffix("/")
        if re.fullmatch(r"[a-zA-Z0-9_-]{11}", video_id):
            return "https://www.youtube.com/watch?v=" + video_id
        if host in ("www.tiktok.com", "m.tiktok.com", "tiktok.com"):
            if re.fullmatch(r"/@[A-Za-z0-9._]{1,48}/video/[0-9]{10,24}/?", path):
                return "https://www.tiktok.com" + path.rstrip("/")
    except ValueError:
        raise ValueError(BAD_LINK) from None
    short = (host in ("vm.tiktok.com", "vt.tiktok.com") and re.fullmatch(r"/[A-Za-z0-9_-]{4,48}/?", path)
             or host in ("www.tiktok.com", "tiktok.com") and re.fullmatch(r"/t/[A-Za-z0-9_-]{4,48}/?", path))
    if short and redirects:
        target = _expand_short_url("https://" + host + path)
        expanded = canonical(target, redirects - 1)
        if expanded.startswith("https://www.tiktok.com/@"):
            return expanded
    raise ValueError(BAD_LINK)


def downloader():
    if importlib.util.find_spec("yt_dlp") is not None:
        return [sys.executable, "-m", "yt_dlp"]
    path = shutil.which("yt-dlp")
    return [path] if path else []


def available():
    return bool(downloader() and shutil.which("ffmpeg") and shutil.which("ffprobe"))


def _command(url):
    return downloader() + [
        "--compat-options", "no-certifi",  # Use system roots, just like urllib. TLS checks remain on.
        "--ignore-config", "--no-plugin-dirs", "--no-cache-dir",
        "--no-cookies", "--no-cookies-from-browser", "--no-remote-components",
        "--use-extractors", "Youtube,TikTok", "--no-playlist", "--match-filters", "!is_live & !is_upcoming",
        "--socket-timeout", "18", "--retries", "1", "--fragment-retries", "1", "--extractor-retries", "1",
        "--abort-on-unavailable-fragments", "--max-filesize", str(MAX_BYTES),
        "--format", "bv*+ba/b/bv", "--merge-output-format", "mp4/webm",
        "--no-progress", "--no-simulate", "--print", "after_move:%(title)j",
        "--output", "video.%(ext)s", "--", url
    ]


def _run(command, directory, cancelled, *, log):
    # Keep network tools in the temporary workspace and never expose their raw logs.
    deadline = time.monotonic() + 600
    with (directory / log).open("wb") as out, subprocess.Popen(
            command, cwd=directory, stdin=subprocess.DEVNULL, stdout=out,
            stderr=subprocess.DEVNULL) as child:
        try:
            while child.poll() is None:
                if cancelled():
                    raise ConnectionResetError()
                if time.monotonic() > deadline:
                    raise ValueError("Transfert trop long. Réessaie ou importe ton fichier.")
                # Source streams can coexist with the final mux for a short time.
                try:
                    if sum(p.stat().st_size for p in directory.iterdir()) > 2 * MAX_BYTES:
                        raise ValueError(TOO_LARGE)
                except FileNotFoundError:
                    pass  # yt-dlp renames completed fragments.
                try:
                    child.wait(timeout=.25)
                except subprocess.TimeoutExpired:
                    pass
        finally:
            if child.poll() is None:
                child.kill()
    if child.returncode:
        if log == "edit":
            raise ValueError("Le navigateur ne lit pas ce codec et la conversion H.264 a échoué. Utilise Télécharger.")
        raise ValueError(UNAVAILABLE)


def download(raw, directory, cancelled=lambda: False, *, codecs=None):
    if not available():
        raise ValueError("Installe yt-dlp et FFmpeg avec ffprobe, puis relance le serveur Hime.")
    try:
        url = raw.decode("utf-8")
    except UnicodeError:
        raise ValueError(BAD_LINK) from None
    _run(_command(canonical(url)), directory, cancelled, log="name")
    files = [directory / ("video" + suffix) for suffix in MIME]
    media = next((p for p in files if p.is_file() and not p.is_symlink()), None)
    if not media or not media.stat().st_size:
        raise ValueError("Aucune vidéo publique disponible sous 1 Gio. Importe le fichier local.")
    if media.stat().st_size > MAX_BYTES:
        raise ValueError(TOO_LARGE)
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-protocol_whitelist", "file",
         "-show_entries", "stream=codec_type,codec_name,width,height:stream_disposition=attached_pic", "-of", "json", str(media)],
        capture_output=True, timeout=15)
    try:
        streams = json.loads(probe.stdout)["streams"]
        stream = next(s for s in streams if s["codec_type"] == "video" and not s["disposition"]["attached_pic"])
        audio = next((s["codec_name"] for s in streams if s["codec_type"] == "audio"), None)
        if probe.returncode or min(stream["width"], stream["height"]) <= 0:
            raise ValueError()
    except (ValueError, KeyError, TypeError, StopIteration):
        raise ValueError("La plateforme n’a pas renvoyé une vidéo lisible.") from None
    # Some platforms advertise H.264 but deliver HEVC. Only re-encode an editing
    # copy if this browser cannot play the actual codec. Save always stays native.
    if codecs is not None and stream.get("codec_name") not in codecs:
        if stream["width"] * stream["height"] > 4096 * 2304:
            raise ValueError("Cette vidéo dépasse la taille de conversion. Utilise Télécharger.")
        output = directory / "edit.mp4"
        audio_args = ["-c:a", "copy"] if audio in ("aac", None) else ["-c:a", "aac", "-b:a", "256k"]
        _run(["ffmpeg", "-nostdin", "-v", "error", "-protocol_whitelist", "file",
              "-threads", "2", "-i", str(media), "-map", "0:V:0", "-map", "0:a:0?",
              "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-crf", "17",
              "-pix_fmt", "yuv420p", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2",
              *audio_args, "-movflags", "+faststart", str(output)],
             directory, cancelled, log="edit")
        if output.stat().st_size > MAX_BYTES:
            raise ValueError(TOO_LARGE)
        media = output
    try:
        title = json.loads((directory / "name").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        title = None
    return media, title[:110] if isinstance(title, str) and title else "Video"
