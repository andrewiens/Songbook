# Installation und Administration

Songbook ist für Nextcloud 35 und PHP 8.3–8.5 vorgesehen. Aktuelle Versionsgrenzen stehen in den [App-Metadaten](../appinfo/info.xml).

## Installation und Aktualisierung

Sobald ein signierter Release im Nextcloud App Store verfügbar ist, Songbook in der Nextcloud-App-Verwaltung suchen und aktivieren. Vor einem Update das übliche Nextcloud-Backup einschließlich Dateien und Datenbank erstellen. Die Datenbank enthält unter anderem die Setlisten und ihre Notizen.

Für Schreibzugriffe braucht Songbook einen Speicher, der die benötigten Dateisperren und Dateizugriffe unterstützt. Lokaler Speicher und Benutzerfreigaben sind die Referenzumgebung. Bei externen Speichern, Verschlüsselung oder Gruppenordner-ACLs vor dem Einsatz die benötigten Vorgänge mit Testdateien prüfen.

## Daten und öffentliche Freigaben

Liedtexte und Akkorde bleiben als ChordPro-Dateien im verbundenen Nextcloud-Ordner. In der Nextcloud-Datenbank speichert Songbook Ordnerreferenzen, Liedmetadaten für die Suche, Setlisten mit Notizen und Metadaten zu öffentlichen Freigaben. Von den Linktokens wird nur der Hash gespeichert. Browserpräferenzen für Schriftgröße, Spalten und Akkorddarstellung bleiben im Browser.

Öffentliche Setlisten-Links hängen von den Freigabeeinstellungen der Instanz ab. Eine globale Passwortpflicht sperrt diese passwortlosen Links. Nextcloud kann die Laufzeit begrenzen. Öffentliche Anfragen können mitsamt Linktoken im Zugriffsprotokoll des Webservers stehen. [Berechtigungen und Widerruf](SHARING.md)

Fehler können im [GitHub-Issue-Tracker](https://github.com/andrewiens/Songbook/issues) gemeldet werden. Für öffentliche Meldungen eignen sich Versionsangaben, reproduzierbare Schritte und selbst erstellte Beispieldaten.
