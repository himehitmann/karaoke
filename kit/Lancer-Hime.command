#!/bin/sh
set -eu
cd -- "$(dirname -- "$0")"
if ! command -v python3 >/dev/null 2>&1; then
    echo "Ce lanceur utilise Python 3.8 ou plus, déjà installé sur cet ordinateur." >&2
    exit 1
fi
exec python3 ./lancer.py "$@"
