"""Mux one local H.264/HEVC video and a PCM16 dub without re-encoding the picture."""
import io
import json
import math
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import wave

MAX_VIDEO = 256 * 1024**2
MAX_WAV = 128 * 1024**2
MAX_SECONDS = 30 * 60
MAX_OVERRUN = 0.080
# 30 minutes at 192 kbit/s plus muxing overhead. Probe again after muxing.
MAX_OUTPUT = MAX_VIDEO + 64 * 1024**2
RATE = 48000
_MOV = [
    "-protocol_whitelist", "file", "-enable_drefs", "0", "-use_absolute_path", "0",
    "-ignore_chapters", "1", "-f", "mov", "-max_streams", "32", "-threads", "1",
    "-probesize", "8388608", "-analyzeduration", "5000000",
]
_FIELDS = ("stream=index,codec_type,codec_name,codec_tag_string,width,height,duration,"
           "nb_read_packets,start_time:stream_disposition=attached_pic:format=duration")


def available() -> bool:
    return all(shutil.which(name) for name in ("ffmpeg", "ffprobe"))


def _check_container(video):
    # Check top-level boxes before invoking a demuxer. No filename or extension
    # supplied by the browser is ever used. Legacy QuickTime can omit ftyp.
    seen = set()
    offset = boxes = 0
    while offset < len(video):
        boxes += 1
        if boxes > 100_000:
            raise ValueError("Trop de fragments vidéo. Exporte un MP4 non fragmenté.")
        if len(video) - offset < 8:
            raise ValueError("En-tête MP4 ou MOV incomplet.")
        size, kind = struct.unpack_from(">I4s", video, offset)
        header = 8
        if size == 1:
            if len(video) - offset < 16:
                raise ValueError("En-tête vidéo incomplet.")
            size = struct.unpack_from(">Q", video, offset + 8)[0]
            header = 16
        elif size == 0:
            size = len(video) - offset
        if size < header or size > len(video) - offset:
            raise ValueError("Conteneur MP4 ou MOV invalide ou tronqué.")
        if kind == b"ftyp":
            brand = video[offset+header:offset+header+4]
            if size < header+8 or brand not in (
                b"isom", b"iso2", b"iso3", b"iso4", b"iso5", b"iso6", b"iso7",
                b"iso8", b"iso9", b"mp41", b"mp42", b"avc1", b"qt  ", b"M4V ",
                b"MSNV", b"XAVC", b"dash", b"hvc1", b"hev1",
            ):
                raise ValueError("Utilise un fichier MP4 ou MOV.")
        if kind in (b"mdat", b"moov"):
            seen.add(kind)
        offset += size
    if not {b"moov", b"mdat"} <= seen:
        raise ValueError("Aucune vidéo MP4 ou MOV complète.")


def _pcm(wav, path):
    # Pass only PCM samples to FFmpeg, never arbitrary RIFF metadata.
    try:
        with wave.open(io.BytesIO(wav), "rb") as src:
            channels, width, rate, count, compression, _ = src.getparams()
            if (channels not in (1, 2) or width != 2 or compression != "NONE"
                    or not 8000 <= rate <= 96000 or count < 1):
                raise ValueError("Choisis un WAV PCM 16 bits mono ou stéréo, de 8 à 96 kHz.")
            if count > rate * MAX_SECONDS:
                raise ValueError("Le doublage dépasse 30 minutes.")
            with path.open("xb") as dest:
                remaining = count
                while remaining:
                    frames = min(remaining, 65536)
                    data = src.readframes(frames)
                    if len(data) != frames * channels * 2:
                        raise ValueError("Le WAV du doublage est incomplet.")
                    dest.write(data)
                    remaining -= frames
            return channels, rate, count / rate
    except (wave.Error, EOFError, struct.error, RuntimeError) as exc:
        raise ValueError("Le WAV du doublage est illisible. Utilise du PCM 16 bits.") from exc


def _execute(folder, program, args, timeout):
    executable = shutil.which(program)
    if not executable:
        raise ValueError("Installe FFmpeg et ffprobe pour exporter la vidéo doublée.")
    try:
        result = subprocess.run(
            [str(Path(executable).absolute()), "-v", "error", "-max_alloc", "67108864", *args],
            cwd=folder, stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            stdout=subprocess.PIPE if program == "ffprobe" else subprocess.DEVNULL,
            check=True, timeout=timeout,
        )
        return result.stdout
    except subprocess.TimeoutExpired as exc:
        raise ValueError("Délai dépassé. Choisis une vidéo plus courte.") from exc
    except subprocess.CalledProcessError as exc:
        if program == "ffprobe":
            raise ValueError("Impossible de lire la vidéo MP4 ou MOV.") from exc
        raise ValueError("Échec du doublage MP4. Vérifie la vidéo et la disponibilité de l’encodeur AAC.") from exc


def _seconds(stream):
    try:
        duration = float(stream["duration"])
    except (KeyError, TypeError, ValueError) as exc:
        raise ValueError("La durée du média est introuvable.") from exc
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError("La durée du média est invalide.")
    if duration > MAX_SECONDS:
        raise ValueError("Le média dépasse 30 minutes.")
    return duration


def _probe(folder, name):
    payload = _execute(folder, "ffprobe", [
        *_MOV, "-count_packets", "-show_entries", _FIELDS, "-of", "json", "-i", name,
    ], 45)
    try:
        info = json.loads(payload)
        streams = info["streams"]
        video = [s for s in streams if s["codec_type"] == "video"
                 and not s.get("disposition", {}).get("attached_pic")]
    except (KeyError, UnicodeError, json.JSONDecodeError, TypeError, AttributeError) as exc:
        raise ValueError("Les informations vidéo sont illisibles.") from exc
    if len(video) != 1:
        raise ValueError("Sélectionne un MP4 ou MOV avec une seule piste vidéo.")
    v = video[0]
    if (v.get("codec_name") not in ("h264", "hevc")
            or v.get("codec_tag_string") not in ("avc1", "avc3", "hvc1", "hev1")):
        raise ValueError("Choisis une vidéo en H.264 ou HEVC non chiffrée.")
    if type(v.get("index")) is not int or not 0 <= v["index"] < 32:
        raise ValueError("Numéro de piste vidéo invalide.")
    if not all(type(v.get(k)) is int and 0 < v[k] <= 8192 for k in ("width", "height")):
        raise ValueError("La taille vidéo doit être valide et limitée à 8 192 pixels par côté.")
    packets = v.get("nb_read_packets", "")
    if not str(packets).isdigit() or int(packets) == 0:
        raise ValueError("La piste vidéo est vide ou tronquée.")
    _seconds(info.get("format", {}))
    return v, _seconds(v), streams


def run(video: bytes, wav: bytes) -> bytes:
    """Replace all original sound with the user's dub. Keep every video packet."""
    if not isinstance(video, bytes) or not video or len(video) > MAX_VIDEO:
        raise ValueError("Sélectionne un MP4 ou MOV de 256 Mio maximum.")
    if not isinstance(wav, bytes) or not wav or len(wav) > MAX_WAV:
        raise ValueError("Sélectionne un doublage WAV de 128 Mio maximum.")
    _check_container(video)
    try:
        with tempfile.TemporaryDirectory(prefix="hime-dub-") as directory:
            folder = Path(directory)
            channels, rate, voice_duration = _pcm(wav, folder / "dub.pcm")
            (folder / "source.mov").write_bytes(video)
            stream, duration, _ = _probe(folder, "source.mov")
            if voice_duration - duration > MAX_OVERRUN + 1e-6:
                voice = f"{voice_duration:.3f}".replace(".", ",")
                picture = f"{duration:.3f}".replace(".", ",")
                raise ValueError(f"La voix dure {voice} s et la vidéo {picture} s. "
                                 "Ajuste les repères du doublage pour conserver toute la voix.")
            # Never use -shortest or truncate the WAV. Pad only when necessary.
            _execute(folder, "ffmpeg", [
                "-nostdin", "-n", "-xerror", *_MOV, "-i", "source.mov",
                "-protocol_whitelist", "file", "-f", "s16le", "-ar", str(rate),
                "-ac", str(channels), "-threads", "1", "-i", "dub.pcm",
                "-map", f"0:{stream['index']}", "-map", "1:a:0", "-map_metadata", "-1",
                "-map_metadata:s", "-1", "-map_chapters", "-1", "-sn", "-dn",
                "-c:v", "copy", "-c:a", "aac",
                "-threads:a", "1", "-b:a", "192k", "-ar", str(RATE),
                "-af", f"aresample={RATE},apad=whole_len={round(duration * RATE)}",
                "-movflags", "+faststart", "-fs", str(MAX_OUTPUT), "-f", "mp4", "dub.mp4",
            ], 180)
            dest = folder / "dub.mp4"
            if not 0 < dest.stat().st_size < MAX_OUTPUT:
                raise ValueError("Export MP4 incomplet ou trop volumineux.")
            actual, picture_duration, tracks = _probe(folder, "dub.mp4")
            audio = [s for s in tracks if s["codec_type"] == "audio"]
            if (len(tracks) != 2 or len(audio) != 1 or audio[0].get("codec_name") != "aac"
                    or any(actual[k] != stream[k] for k in ("codec_name", "width", "height", "nb_read_packets"))
                    or abs(picture_duration - duration) > 0.025
                    or abs(_seconds(audio[0]) - max(voice_duration, duration)) > 0.025):
                raise ValueError("Le contrôle de la durée ou des pistes du MP4 a échoué.")
            if not all(abs(float(track.get("start_time", 0))) <= MAX_OVERRUN for track in tracks):
                raise ValueError("Décalage des pistes détecté. Réexporte la vidéo à partir de zéro.")
            return dest.read_bytes()
    except OSError as exc:
        raise ValueError("Impossible de produire le MP4 local. Vérifie FFmpeg et l’espace disponible.") from exc
