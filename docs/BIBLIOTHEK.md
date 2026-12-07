# Liedbibliothek und ChordPro-Editor

## Bibliothek einrichten

1. In **Dateien** einen Nextcloud-Ordner für die Band anlegen oder einen bestehenden gemeinsamen Ordner verwenden. Die Freigabe und ihre Rechte werden in Nextcloud Dateien verwaltet.
2. In Songbook **Bibliothekseinstellungen** öffnen, den Ordner auswählen, einen Namen vergeben und verbinden. Mitglieder mit Zugriff auf den Ordner sehen dieselbe Bibliothek.
3. Unter **Lieder** die Bibliothek auswählen. Vorhandene ChordPro-Dateien über den Import hinzufügen oder über **Neues Lied** eine Datei anlegen. Zum Importieren und Anlegen werden Anlegerechte im Zielordner benötigt. Bei einem bereits vorhandenen Dateinamen bleibt die bestehende Datei erhalten.

Songbook berücksichtigt direkt im verbundenen Ordner liegende UTF-8-Dateien mit den Endungen `.cho`, `.pro` und `.chordpro`. Den Ordner mit den tatsächlichen Lieddateien auswählen, wenn sie in einem Unterordner liegen. Pro Ordner sind bis zu 1.000 direkte Einträge möglich, pro Datei bis zu 256 KiB. Ungültige Dateien werden mit einer Warnung ausgelassen. Nach Änderungen in Nextcloud Dateien die Songbook-Liste neu laden.

## Liedblatt öffnen und bearbeiten

Ein Klick öffnet das Liedblatt. Bei Änderungsrecht öffnet ein Doppelklick oder **Quelltext bearbeiten** den Editor mit Live-Vorschau. Beim Schreiben gehört der Akkord unmittelbar vor die zugehörige Textstelle. `Mu[C]sik` zeigt C über „sik“. Ein Leerzeichen hinter der Akkordklammer zählt zum Text.

Songbook zeigt gängige ChordPro-Angaben für Titel, Interpret, Tonart, Capo, Tempo, Abschnitte, Kommentare und Tabulaturen. Unbekannte Direktiven bleiben im Quelltext und können einen Hinweis in der Vorschau auslösen. Eine Übersicht der Syntax bietet die [ChordPro-Dokumentation](https://www.chordpro.org/chordpro/chordpro-directives/).

- **Speichern** schreibt den bearbeiteten Quelltext in die Originaldatei. Bei einem Versionskonflikt bleibt der Entwurf erhalten. Mit **Entwurf herunterladen** lässt er sich sichern, bevor **Aktuellen Stand laden** den Serverstand abruft.
- **Original exportieren** lädt den aktuellen Serverstand als ChordPro-Datei. Der Download steht auch mit Leserechten zur Verfügung.
- **Transponieren** ändert das Liedblatt in der eigenen Ansicht. Die Datei behält ihre gespeicherten Akkorde. [Transposition und Akkorddarstellung](TRANSPOSITION.md)

Entwürfe bleiben im offenen Editor. Vor dem Schließen des Browsers Änderungen speichern oder den Entwurf herunterladen.
