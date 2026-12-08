# Lieder transponieren

Die Schaltfläche **Transponieren** steht in der Bibliothek, der Editorvorschau und in Setlisten am Liedblatt. Im [Auftrittsmodus](AUFTRITT.md) befinden sich die Transposition und die Schriftgröße im Menü **Anzeige**. Auch mit einem öffentlichen Ansichtslink lässt sich die eigene Anzeige transponieren.

1. Das Liedblatt öffnen und **Transponieren** aufklappen; im Auftrittsmodus stattdessen **Anzeige** im Header wählen.
2. Wenn das Lied eine erkennbare `{key: …}`-Angabe enthält, unter **Zieltonart** eine der zwölf Tonstufen wählen. Dur oder Moll bleibt erhalten.
3. Alternativ mit **− / +** jeweils einen Halbton tiefer oder höher transponieren. Das funktioniert auch ohne Tonartangabe. „HT“ steht für Halbtonschritte; möglich sind −11 bis +11.
4. Unter **Vorzeichen** zwischen automatischer Auswahl, Kreuzen und ♭-Zeichen wählen.
5. **Originaltonart** setzt die Halbtonverschiebung auf null zurück.

**Notation der Datei** bestimmt die Bedeutung der ursprünglichen Akkordnamen. Standard ist **International (B / B♭)**: B entspricht dem deutschen H. In **Deutsch (H / B)** bedeutet H den natürlichen Ton und B dessen Erniedrigung. Bei deutschen Lieddateien diese Einstellung vor der Transposition wählen. H wird auch in der internationalen Einstellung als Alias für B erkannt. Die Notationswahl ist keine automatische Tonarterkennung.

Im Auftrittsmodus stehen **Vorzeichen** und **Notation der Datei** unter **Anzeige → Weitere Optionen**. Mit **Original** lässt sich die Halbtonverschiebung zurücksetzen.

## Akkorddarstellung im Auftrittsmodus

Unter **Anzeige** steht zwischen **Spalten** und **Transponieren** die Auswahlliste **Akkorddarstellung**:

- **Akkord Darstellung** zeigt die Akkordnamen einschließlich der gewählten Transposition. Auch Nashville-Zahlen in der Datei werden anhand der Liedtonart umgerechnet, etwa `[1]` → A und `[4/1]` → D/A in A-Dur. Fehlt die Tonart, bleiben die Zahlen mit einem Hinweis sichtbar. Die Quelldatei bleibt unverändert.
- **Nashville Number System** zeigt Grund- und Basstöne als Zahlen relativ zur Liedtonart, zum Beispiel G → 1 und D/F# → 5/7 in G-Dur. Akkorderweiterungen bleiben erhalten; ihre Ziffern werden zur Unterscheidung hochgestellt. Bei Moll wird von der parallelen Durtonart gezählt (Am → 6m in A-Moll), wie in der [Nashville-Konvention für Mollstücke](https://nnscharts.com/learn/minor-songs). Chromatische Zwischentöne werden als ♭2, ♭3, ♯4, ♭6 und ♭7 geschrieben. Fehlt eine erkennbare Tonart, bleiben die Akkordnamen mit einem Hinweis sichtbar. Bereits vorhandene Zahlen und unbekannte Zeichen bleiben unverändert.
- **Nur Text anzeigen** zeigt den Liedtext ohne Akkorde, Akkordzeilen oder Tabulaturen. Abschnittsüberschriften und Liedinformationen bleiben sichtbar.

Die Auswahl bleibt beim Liedwechsel und beim erneuten Öffnen des Auftritts auf demselben Gerät erhalten. Sie verändert weder die Quelldatei noch die gespeicherte Setliste. Bei einer Transposition bleiben Nashville-Zahlen gleich; die angezeigte Tonart wird aktualisiert.

## Verhalten

Grundtöne und Basstöne von Slash-Akkorden werden gemeinsam verschoben, zum Beispiel G → A, D/F# → E/G# und Cmaj7 → Dmaj7 bei +2 Halbtönen. Akkorderweiterungen wie maj7, sus4, add9 oder 7(b9) bleiben erhalten. Unterstützt werden außerdem Unicode-Vorzeichen sowie gebräuchliche Notennamen wie Cis, Es und As. Benachbarte Akkorde und Taktzeichen behalten ihre Reihenfolge.

Die Transposition betrifft die **Anzeige**. Originaldatei, Liedtext, Akkordanker, Notizen und Capo-Angabe bleiben erhalten. Speichern oder „Original exportieren“ im Liededitor schreibt beziehungsweise exportiert weiterhin den Originalquelltext samt echten Textänderungen; die gewählte Anzeigetonart wird nicht in die Datei übernommen. Es entstehen keine neuen Lieddateien oder Servereinstellungen.

Im geöffneten Auftritt bleibt die Auswahl je Setlistenposition im Arbeitsspeicher erhalten, auch beim Vor-/Zurückwechseln, erneuten Liedabruf und Umordnen. Dasselbe Lied kann als wiederholte Position eine andere Tonart erhalten. Beim Beenden des Auftritts wird diese Auswahl verworfen. Die normale Setlistenvorschau merkt sie je Entwurfsposition bis zum Neuladen/Speichern; sie wird ebenfalls nicht dauerhaft gespeichert oder an andere Personen übertragen.

## Unterstützte Grenzen

Unbekannte Akkordsymbole bleiben sichtbar und werden bei aktiver Transposition als unverändert genannt. Kommentare, unformatierte Angaben, Tabulaturen und römische Akkordnotation werden nicht umgerechnet. Nashville-Zahlen bleiben im Nashville-Modus relativ; im Auftrittsmodus unter **Akkord Darstellung** werden sie zuerst in Akkordnamen umgerechnet und dann transponiert. Die Anzeige weist bei unveränderten Tabulaturen/unformatierten Angaben darauf hin. Das Original wird nicht aus dem Darstellungsbaum neu erzeugt.

Grundlage für Notationssysteme und Halbtonschritte: [ChordPro-Notationen und Transposition](https://chordpro.org/chordpro/using-chordpro/). Der lokale Parser unterstützt eine bewusst begrenzte Teilmenge der [ChordPro-Akkordnotation](https://chordpro.org/chordpro/chordpro-chords/); es wird nicht die vollständige ChordPro-Referenzimplementierung eingebunden.
