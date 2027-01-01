# Songbook für Nextcloud

Mit Songbook verwaltet eine Band ihre ChordPro-Lieder in einem gemeinsamen Nextcloud-Ordner. Mitglieder können Lieder bearbeiten, Akkorde für die eigene Ansicht transponieren und Setlisten mit Notizen für den Auftritt zusammenstellen. Liedtexte bleiben als Dateien in Nextcloud. Für den Zugriff gelten die aktuellen Ordner- und Dateirechte.

Songbook 0.5.6 unterstützt Nextcloud 35 und PHP 8.3–8.5. Der Quellcode steht unter [AGPL-3.0-or-later](LICENSE).

## Songbook verwenden

Das [GitHub-Wiki](https://github.com/andrewiens/Songbook/wiki) enthält das vollständige Handbuch.

1. Einen Ordner in Nextcloud Dateien für die Band freigeben und ihn in den **Bibliothekseinstellungen** von Songbook verbinden.
2. Unter **Lieder** ChordPro-Dateien importieren oder neue Lieder anlegen. [Bibliothek und Liededitor](docs/BIBLIOTHEK.md)
3. Eine Setliste zusammenstellen und **Auftritt starten** wählen. [Setlisten](docs/SETLISTEN.md) · [Auftrittsmodus](docs/AUFTRITT.md) · [Transposition](docs/TRANSPOSITION.md)

Ein **Ansichtslink** öffnet die gespeicherte Setliste und ihre Liedblätter ohne Anmeldung. Ein **Bearbeitungslink** erlaubt zusätzlich, die Setliste zu ändern und weitere lesbare, teilbare Lieder aus ihrer Bibliothek hinzuzufügen. [Setlisten teilen](docs/SHARING.md) · [Installation und Administration](docs/ADMINISTRATION.md)

## Lokal entwickeln

`songbook-home` enthält den Quellcode, die Build-Werkzeuge und die Compose-Konfiguration der lokalen Instanz. Der Build benötigt Docker mit Compose und Python 3.

1. Bei einer Neuinstallation `.env.example` nach `.env` kopieren, die Passwörter setzen und mit `sh scripts/create-local-tls.sh` ein lokales TLS-Zertifikat erzeugen.
2. Abhängigkeiten installieren. Den Installationsschritt nach Änderungen an den Lockdateien wiederholen.

   ```sh
   docker compose run --rm --no-deps node ci
   docker compose run --rm --no-deps composer install --no-interaction --prefer-dist
   ```

3. `sh scripts/build-home.sh` baut das Frontend aus diesem Checkout, paketiert die App und baut das Docker-Image. Für die Erstinstallation anschließend `docker compose up -d --wait` und `docker compose exec -u www-data nextcloud php occ app:enable songbook` ausführen.
4. [Songbook öffnen](https://localhost:8443/index.php/apps/songbook/).

## Tests und Paketbau

```sh
docker compose run --rm node run lint
docker compose run --rm node run typecheck
docker compose run --rm node test
docker compose run --rm node audit
docker compose run --rm composer test
docker compose run --rm composer audit
```

Die HTTP-Tests erzeugen und löschen Testkonten. Die folgenden Befehle auf einer entbehrlichen lokalen Nextcloud-35-Instanz mit aktiviertem Songbook ausführen:

```sh
export SONGBOOK_TEST_URL=https://localhost:8443
export SSL_CERT_FILE="$PWD/.tls/localhost.crt"
python3 tests/integration/test_http.py
python3 tests/integration/test_library.py
python3 tests/integration/test_setlists.py
python3 tests/integration/test_shares.py
```

Nach dem Frontend-Build erzeugt `python3 scripts/build-dev-archive.py` ein unsigniertes App-Archiv mit SHA-256-Prüfsumme in `dist/`. Das Archiv enthält die Lizenzhinweise der gebündelten Abhängigkeiten und das [Changelog](CHANGELOG.md).

Für eine Veröffentlichung die App-ID `songbook` mit einem Nextcloud-Zertifikat registrieren. Das entpackte App-Verzeichnis mit `occ integrity:sign-app` signieren, erneut als `.tar.gz` packen und unter einer öffentlichen HTTPS-Adresse bereitstellen. Im App Store die Download-Adresse zusammen mit der SHA-512-Signatur des fertigen Archivs einreichen. [App-Store-Leitfaden](https://nextcloudappstore.readthedocs.io/en/stable/developer.html#publishing-apps-on-the-app-store) · [Nextcloud Code Signing](https://docs.nextcloud.com/server/stable/developer_manual/app_publishing_maintenance/code_signing.html)

## Beiträge und Fehler melden

Fehler und Vorschläge können im [Issue-Tracker](https://github.com/andrewiens/Songbook/issues) gemeldet werden. Bei Beiträgen zu Repositories der Nextcloud-Organisation gelten deren Vorgaben zur Offenlegung von KI-Unterstützung im Pull Request und zum `Assisted-by`-Trailer in Commits. Die Überarbeitung dieser Dokumentation wurde mit Codex unterstützt. [Nextcloud-KI-Richtlinie](https://github.com/nextcloud/.github/blob/master/AI_POLICY.md)
