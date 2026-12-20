"""Serveur Hime local. Python 3.8+ et bibliothèque standard."""
import argparse
import errno
import hashlib
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import re
import socket
import sys
import webbrowser
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent
HOST = "127.0.0.1"
DEFAULT_PORT = 48173
MIME = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
        ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm",
        ".json": "application/json", ".txt": "text/plain; charset=utf-8"}


def inventory():
    allowed = {}
    for row in (ROOT / "SHA256SUMS").read_text(encoding="utf-8").splitlines():
        digest, name = row.split("  ", 1)
        if any(c in name for c in "\\:\r\n\t") or any(x in ("", ".", "..") for x in name.split("/")):
            raise ValueError("Chemin invalide dans SHA256SUMS")
        p = ROOT / name
        if p.resolve() != p or not p.is_file():
            raise ValueError(f"Fichier absent : {name}")
        actual = hashlib.sha256()
        with p.open("rb") as stream:
            for chunk in iter(lambda: stream.read(262144), b""):
                actual.update(chunk)
        if actual.hexdigest() != digest:
            raise ValueError(f"Fichier altéré : {name}")
        if name.startswith("dist/") and name != "dist/.nojekyll":
            allowed[name[5:]] = p
    if not {"index.html", "sw.js", "offline-assets.json"} <= allowed.keys():
        raise ValueError("Inventaire de distribution incomplet")
    return allowed


def port_number(value):
    if not re.fullmatch(r"[0-9]{1,5}", str(value)) or not 1 <= int(value) <= 65535:
        raise ValueError("Le port doit être compris entre 1 et 65535.")
    return int(value)


def bounds(value, length):
    m = re.fullmatch(r"bytes=([0-9]{0,18})-([0-9]{0,18})", value, re.I)
    if not m or not length or not any(m.groups()):
        return None
    left, right = m.groups()
    start = int(left) if left else max(0, length - int(right))
    end = min(int(right), length-1) if left and right else length-1
    return (start, end) if start <= end else None


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def reply(self, status, length=0, headers=None):
        self.send_response(status)
        self.send_header("Content-Length", str(length))
        self.send_header("Connection", "close")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Robots-Tag", "noindex, nofollow")
        self.send_header("X-DNS-Prefetch-Control", "off")
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.close_connection = True

    def serve(self):
        if self.headers.get("Host") != f"{HOST}:{self.server.server_port}":
            return self.reply(403)
        raw, _, query = self.path.partition("?")
        raw = unquote(raw)
        base = self.server.base
        if base != "/" and raw == base[:-1]:
            return self.reply(308, headers={"Location": base + ("?" + query if query else "")})
        if not raw.startswith(base):
            return self.reply(404)
        path = self.server.assets.get(raw[len(base):] or "index.html")
        if path is None:
            return self.reply(404)
        try:
            stream = path.open("rb")
        except OSError:
            return self.reply(503)
        with stream:
            size = os.fstat(stream.fileno()).st_size
            start, end = 0, size-1
            header = {"Content-Type": self.server.types.get(path, MIME.get(path.suffix, "application/octet-stream")), "Accept-Ranges": "bytes"}
            # HTTP Range s'applique à GET. HEAD décrit la représentation complète.
            partial = self.command == "GET" and "Range" in self.headers
            if partial:
                interval = bounds(self.headers["Range"], size)
                if interval is None:
                    return self.reply(416, headers={"Content-Range": f"bytes */{size}"})
                start, end = interval
                header["Content-Range"] = f"bytes {start}-{end}/{size}"
            remaining = end-start+1
            self.reply(206 if partial else 200, remaining, header)
            if self.command == "HEAD":
                return
            stream.seek(start)
            try:
                while remaining:
                    data = stream.read(min(65536, remaining))
                    if not data:
                        break
                    self.wfile.write(data)
                    remaining -= len(data)
            except (BrokenPipeError, ConnectionResetError, TimeoutError):
                return

    do_GET = do_HEAD = serve

    def unsupported(self):
        self.reply(405, headers={"Allow": "GET, HEAD"})

    do_POST = do_PUT = do_DELETE = do_OPTIONS = do_PATCH = unsupported


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.allow_reuse_address = False
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    def get_request(self):
        conn, address = super().get_request()
        conn.settimeout(15)
        return conn, address


def open_server(port):
    record = ROOT / ".hime-port"
    remembered = record.read_text(encoding="ascii").strip() if port is None and record.exists() else None
    first = port is None and remembered is None
    choices = range(DEFAULT_PORT, DEFAULT_PORT + 16) if first else [port_number(port if port is not None else remembered)]
    for candidate in choices:
        try:
            server = Server((HOST, candidate), Handler)
        except OSError as err:
            if err.errno in (errno.EADDRINUSE, errno.EACCES) or getattr(err, "winerror", 0) in (10048, 10013):
                continue
            raise
        if first:
            try:
                with record.open("x", encoding="ascii") as f:
                    f.write(str(candidate) + "\n")
            except OSError as err:
                server.server_close()
                raise ValueError("Port non mémorisé. Relance le kit ou fixe HIME_PORT dans un dossier en lecture seule.") from err
        return server
    raise ValueError("Port occupé. Ferme l’autre lanceur ou fixe HIME_PORT pour une autre origine.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", default=os.environ.get("HIME_PORT"))
    parser.add_argument("--base", default=os.environ.get("HIME_BASE", "/"))
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    if not re.fullmatch(r"/(?:[a-zA-Z0-9_-]+/)*", args.base):
        raise ValueError("HIME_BASE doit ressembler à / ou /mon-depot/.")
    assets = inventory()
    with open_server(args.port) as server:
        server.assets, server.base = assets, args.base
        specs = json.loads(assets["offline-assets.json"].read_bytes())
        server.types = {assets[f["path"]]: f["mime"] for f in specs["files"]}
        url = f"http://{HOST}:{server.server_port}{args.base}"
        print(f"Hime · {url}\nGarde cette fenêtre ouverte. Ctrl+C pour arrêter.", flush=True)
        if not args.no_browser and os.environ.get("HIME_NO_BROWSER") != "1":
            try:
                webbrowser.open(url)
            except (OSError, webbrowser.Error):
                pass
        server.serve_forever()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    except (OSError, ValueError) as err:
        sys.exit(f"Hime : {err}")
