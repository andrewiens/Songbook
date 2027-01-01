# Setlisten ohne Anmeldung teilen

Über **Setliste teilen** kann ein Bandmitglied eine gespeicherte Setliste freigeben. Empfänger können sie ohne Nextcloud-Konto öffnen. Ansichtslinks gelten für die aktuelle Setliste und ihre enthaltenen Lieder. Bearbeitungslinks erlauben zusätzlich, Lieder aus der zugehörigen Bibliothek auszuwählen und hinzuzufügen.

## Link erstellen

1. In **Setlisten** die gewünschte Liste öffnen und Änderungen speichern.
2. **Setliste teilen** wählen.
3. Die Berechtigung auswählen:
   - **Ansehen – für Tablet und Auftritt:** Liedfolge, Notizen und Liedblätter ansehen; mit **Auftritt starten** die große Leseansicht öffnen.
   - **Bearbeiten – einschließlich Lieder hinzufügen:** zusätzlich den Namen ändern, Positionen verschieben, Notizen bearbeiten, Lieder entfernen oder wiederholen und neue Positionen aus der Bibliothek ergänzen.
4. Gültigkeit wählen: 1, 7, 30 oder 90 Tage beziehungsweise ohne Ablaufdatum. Voreinstellung: 30 Tage. Nextcloud-Vorgaben können die Dauer begrenzen.
5. **Link erstellen** und **Link kopieren** wählen. Schlägt das automatische Kopieren fehl, wird das Linkfeld zum manuellen Kopieren markiert.

Der vollständige Link erscheint nur direkt nach der Erstellung. Später werden lediglich Berechtigung und Ablaufdatum angezeigt. Bei Bedarf einen neuen Link erstellen und den alten widerrufen. Ansichts- und Bearbeitungslinks sind getrennt: Ein Ansichtslink kann auch dann nicht schreiben, wenn der Empfänger im selben Browser als Eigentümer angemeldet ist.

Jeder mit einem Bearbeitungslink kann die freigegebene Setliste ändern. Über **+ Lieder hinzufügen** stehen die aktuell lesbaren und teilbaren Lieder aus der Bibliothek dieser Setliste zur Auswahl. Neue Lieder und Tonartwechsel werden in beiden Ansichten sofort gespeichert und erscheinen automatisch auf anderen Geräten. Eine geänderte Reihenfolge übernimmt der Auftrittsmodus sofort. In der Setlistenansicht gilt dafür **Setliste speichern**. Der Link erlaubt weder das Bearbeiten von Lieddateien noch das Löschen der ganzen Setliste oder das Erstellen weiterer Freigaben. Andere Bibliotheken und Setlisten bleiben privat. Ansichtslinks erhalten keine Bibliotheksauswahl. Ein Liedblatt wird über den öffentlichen Link erst lesbar, wenn das Lied in der gespeicherten Setliste enthalten ist. Gleichzeitiges Speichern erkennt Versionskonflikte; der zweite Entwurf wird nicht still überschrieben.

## Änderungen und Widerruf

Links zeigen denselben gespeicherten Stand. Geöffnete Liedblätter und Auftritte rufen neuere Setlistenstände im Vordergrund automatisch ab. Bei einem Speicherfehler erscheint **Aktuellen Stand laden** im Fehlerhinweis. Im Auftritt bleibt die gerade angezeigte Position anhand ihrer Eintrags-ID erhalten. Wurde sie entfernt, wird die nächstgelegene verbleibende Position angezeigt. Beim Liedwechsel wird die aktuelle Datei erneut angefragt.

Unter **Setliste teilen → Deine erstellten Links → Widerrufen** beendet der Ersteller den weiteren Zugriff über den jeweiligen Link. Jeder verwaltet seine eigenen Links. Bereits angezeigte oder vom Empfänger kopierte Inhalte bleiben beim Empfänger. Beim nächsten Abruf greifen Widerruf, Ablauf und aktuelle Rechte. Löschen der Setliste entfernt auch ihre Freigaben. Beim Löschen eines Benutzerkontos entfernt Songbook die von diesem Konto erstellten Links.

## Tablet-Zugriff

Den kopierten Link auf dem Tablet im Browser öffnen und **Auftritt starten** wählen. Schriftgröße, Positionsauswahl und Vor-/Zurück funktionieren auch ohne Anmeldung. Mit einem Ansichtslink kannst du den Capo für deine Anzeige einstellen. Mit einem Bearbeitungslink kannst du zusätzlich die Transposition für alle Geräte speichern. [Auftrittsmodus](AUFTRITT.md) · [Transposition](TRANSPOSITION.md)

Die Adresse muss vom Tablet erreichbar sein. `localhost`, `127.0.0.1` und `::1` verweisen immer auf das Gerät, auf dem der Browser läuft. Solche Links vom Mac funktionieren deshalb nicht auf einem Tablet. Songbook weist im Freigabedialog darauf hin. Für die Band die erreichbare, korrekt konfigurierte HTTPS-Adresse der Nextcloud verwenden und den Link dort erzeugen. Die App ändert weder Netzwerkfreigaben noch Nextclouds vertrauenswürdige Domains automatisch.

Auch bei einem Freigabelink speichert Songbook einen geöffneten Auftritt auf dem jeweiligen Gerät. Die Offline-Kopie berücksichtigt das beim Speichern bekannte Ablaufdatum des Links. Einen nachträglichen Widerruf kann Songbook beim nächsten erfolgreichen Kontakt mit Nextcloud erkennen. [Auftritt offline nutzen](AUFTRITT.md#ohne-verbindung-spielen)

## Voraussetzungen und Serverregeln

Der Ersteller braucht READ und SHARE am Bibliotheksordner, für Bearbeitungslinks zusätzlich UPDATE. Auch jede Lieddatei muss aktuell lesbar und teilbar sein. Entzogene Freigaben, deaktivierte Benutzer und fehlende Änderungsrechte eines Bearbeitungslinks sperren weitere Abrufe. Für weitergeteilte Ordner gelten Nextclouds tatsächliche Mount-Rechte einschließlich der Weiterfreigabe-Regel.

Die Freigabe-API, öffentliche Links und das Teilen für den Ersteller müssen in Nextcloud erlaubt sein. Eine globale Passwortpflicht für öffentliche Links deaktiviert diese passwortlosen Setlisten-Links. Ausnahmen von der Passwortpflicht für einzelne Gruppen werden konservativ nicht verwendet. Eine konfigurierte Standard- oder erzwungene Link-Ablaufzeit begrenzt neue und bestehende Links. Bereits vorhandene eigene Links lassen sich über die Verwaltungs-API auch nach einer Sperre widerrufen; im geöffneten Freigabedialog bleibt diese Aktion verfügbar. Maximal 100 eigene Links pro Setliste; ältere Links können vorher widerrufen werden.

Die vollständige URL gewährt Zugang zur Setliste. In öffentlichen Beiträgen und Fehlerberichten die URL weglassen. Einzelheiten zur Speicherung und Protokollierung stehen unter [Administration](ADMINISTRATION.md).
