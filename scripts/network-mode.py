#!/usr/bin/env python3
"""Persistently switch Nextcloud HTTPS between local-only and network access."""
import argparse
from pathlib import Path
import subprocess

parser = argparse.ArgumentParser(description='Nextcloud-Zugriff dauerhaft umschalten')
parser.add_argument('mode', choices=['local', 'network'], help='local: nur dieser Mac; network: alle IPv4-Netzwerke')
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
env = root / '.env'
previous = env.read_text()
bind = '127.0.0.1' if args.mode == 'local' else '0.0.0.0'
lines = [line for line in previous.splitlines() if not line.startswith('HTTPS_BIND=')]
lines.append('HTTPS_BIND=' + bind)
env.write_text('\n'.join(lines) + '\n')
env.chmod(0o600)
try:
    subprocess.run(['docker', 'compose', 'config', '--quiet'], cwd=root, check=True)
except (OSError, subprocess.CalledProcessError):
    env.write_text(previous)
    raise SystemExit('Konfiguration ungültig; vorherige .env wiederhergestellt.')
try:
    subprocess.run(['docker', 'compose', 'up', '-d', '--no-deps', '--wait', '--wait-timeout', '120', 'nextcloud'], cwd=root, check=True)
except (OSError, subprocess.CalledProcessError):
    raise SystemExit('Docker-Umschaltung fehlgeschlagen. Die .env enthält den gewünschten Modus; aktive Portfreigabe mit docker compose ps prüfen und Umschaltung erneut ausführen.')
print('Aktiv: ' + ('Zugriff vom lokalen Rechner' if args.mode == 'local' else 'Zugriff aus dem lokalen Netzwerk'))
