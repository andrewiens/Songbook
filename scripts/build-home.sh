#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
docker compose run --rm --no-deps node run build
python3 scripts/build-dev-archive.py --output songbook.tar.gz
docker compose build nextcloud
