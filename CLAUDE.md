# CLAUDE.md – Stundentracker

Projektgedächtnis für Claude. Zuerst lesen, dann weiterarbeiten. Stand: 03.12.2026, Version **v1.1.0**.

## Ziel und Zweck
iPhone-App (iPhone 13) für einen Berufsschullehrer, der KI-Ansprechpartner und Microsoft-365-Experte ist. Er erfasst damit schnell die Zeit, die er für Kolleginnen und Kollegen aufwendet (Beratung, Support, Recherche, Weiterbildung), und legt sie der **Direktorin als Excel-Bericht** vor, damit sie honoriert wird. Glaubwürdigkeit des Nachweises und minimaler Erfassungsaufwand sind die beiden Leitlinien.

## Zusammenarbeit (Wünsche des Nutzers)
- Oberfläche und Kommunikation **auf Deutsch**. Der Nutzer arbeitet unter **Windows, ohne Mac**.
- **Vor größeren Entscheidungen nachfragen.** Offene Fragen zuerst stellen, dann einen kurzen Plan zeigen und auf das OK warten.
- In kleinen Schritten bauen und **nach jedem Schritt erklären, wie man es am iPhone testet**.
- Regelmäßig committen und pushen (er arbeitet auch zu Hause).
- Agenten: Projektmanager (Recherche) und Design (Apple HIG) wurden eingesetzt. **Bevor ein Ideen-Agent oder ein anderer zusätzlicher Agent startet, den Nutzer fragen.**

## Technik und Aufbau
- **PWA** in reinem HTML/CSS/JS, **kein Build-Schritt, kein Framework**. Installation über Safari → „Zum Home-Bildschirm“. Funktioniert offline (Service Worker).
- **Hosting:** GitHub Pages aus `main` / root. Repo: https://github.com/makke22/stundentracker, App: https://makke22.github.io/stundentracker/
- **Daten nur lokal** in IndexedDB, keine Cloud, kein Server. Backup und Wiederherstellung über eine JSON-Datei.

```
index.html          alle Bildschirme (Timer, Einträge, Übersicht, Einstellungen) + Dialoge (sheet-entry, sheet-category, sheet-confirm)
css/app.css         Design nach Apple HIG (vom Design-Agenten), Richtlinien in design/DESIGN.md
design/             DESIGN.md (Regeln für neue Komponenten), preview.html (statische Komponenten-Vorschau)
js/db.js            IndexedDB: Stores entries, categories, kv (settings, running, lastBackup, badge, seeded …)
js/logic.js         reine Logik: Formatierung, Zeiträume, Auswertung, Kategorie-Erkennung, Erfassungsart, Themen
js/report.js        Excel-Bericht: ExcelJS + eigene DrawingML-Diagramme, eingefügt per JSZip
js/app.js           UI-Steuerung; IDs aus index.html sind der Vertrag zwischen HTML und JS
sw.js               Service Worker, VERSION-Konstante = App-Version
vendor/             exceljs.min.js 4.4.0, jszip.min.js 3.10.1 (werden erst beim Export nachgeladen)
icons/              App-Icons (PNG, mit PowerShell/System.Drawing erzeugt)
tests/              test.html + run-tests.ps1 (Logik-Tests), frame.html (iPhone-Rahmen 390 px),
                    demo-data.html (Beispieldaten, nur auf 127.0.0.1), report-test.html (erzeugt Testberichte)
tests/tools/        testserver.py (statisch + POST /upload), check-xlsx.ps1 (Excel-COM-Prüfung), pdf2png.ps1
```

Datenmodell Eintrag: `{ id, start, end, categoryId, note, source: 'live'|'manual'|'quick', edited, createdAt, updatedAt }` (Zeiten in ms).

## Entscheidungen bisher
- **Kategorien** (vorbelegt, anlegen, umbenennen und löschen möglich): Beratung Lehrerkollegen, Recherche, Weiterbildung, KI-Ansprechpartner, Microsoft 365 Support. Jede hat Farbe und Schlüsselwörter. Gelöschte Kategorien mit vorhandenen Einträgen werden nur archiviert (`archived: true`).
- **Schuljahr** fest vom 1.9. bis 31.8. Wochen beginnen am Montag (ISO-KW).
- **Kategorie wählen:** vor, während und nach der Messung möglich. Fehlen beim Stopp Kategorie oder Bemerkung, öffnet sich das Bearbeiten-Sheet.
- **Spracheingabe:** Die Web Speech API funktioniert in iOS-Home-Screen-PWAs nicht. Deshalb wird in ein Textfeld mit dem iOS-Tastaturmikrofon diktiert, danach erkennen Schlüsselwörter die Kategorie. Ein vollständiger Kategoriename am Satzanfang wird aus der Bemerkung entfernt. Der Nutzer ist mit der Erkennung „momentan zufrieden“.
- **Excel-Diagramme:** Keine freie Bibliothek kann echte Diagramme erzeugen. Deshalb baut ExcelJS die Tabellen, und die Chart-XML (Kreis- und gestapeltes Säulendiagramm) wird selbst geschrieben, **mit numCache/strCache**, damit die iOS-Vorschau und Outlook sie anzeigen.
- **Teilen:** „Bericht erstellen“ und „Teilen“ sind zwei getrennte Tipps, weil `navigator.share` eine frische Nutzergeste braucht. Ohne Share-Unterstützung wird die Datei heruntergeladen.
- **Design:** Apple HIG (SF-Systemschrift, Dark Mode, Safe Areas, 44-pt-Touchflächen, Tab-Leiste). Neue Komponenten folgen `design/DESIGN.md`.
- **Glaubwürdigkeit:** Nachgetragene und korrigierte Einträge werden gekennzeichnet. Der Bericht zeigt die Zeitnah-Quote (live oder ≤ 24 h erfasst). Ab 3 h Laufzeit fragt die App, ob der Timer vergessen wurde.
- **Datenschutz:** keine Namen von Kolleginnen und Kollegen in den Bericht. Daten bleiben auf dem Gerät.
- **Repo öffentlich** (GitHub Pages im kostenlosen Plan). Commit-Identität `makke22 <makke22@users.noreply.github.com>`, lokal im Repo gesetzt.

## Was fertig ist
- **v1.0.0:**
  - Timer, der das Schließen und Sperren übersteht (gespeichert wird nur der Startzeitpunkt)
  - Kategorien mit Erkennung, Bemerkung per Diktat, zuletzt genutzte Bemerkungen als Vorschläge
  - Einträge bearbeiten, nachtragen und löschen
  - Übersicht nach Woche, Monat und Schuljahr
  - Excel-Bericht: Deckblatt mit Kennzahlen, Kategorietabelle und Kreisdiagramm, Monat × Kategorie mit Säulendiagramm, Unterschriftszeile, Blatt „Einträge“
  - Teilen per Share-Sheet, JSON-Backup und -Import, Backup-Erinnerung nach 30 Tagen
- **v1.1.0** (nach Auswahl aus den Vorschlägen des Ideen-Agenten):
  - Schnellnachtrag (10/15/30/60 min bis jetzt)
  - Zahl am App-Icon bei laufendem Timer
  - Anleitung für eine tägliche Erinnerung per Kurzbefehle-Automation
  - Zeitnah-Quote in App und Bericht
  - Themen-Hitliste im Bericht

## Was als Nächstes kommt
1. Der Nutzer testet v1.1.0 am iPhone (Schnellnachtrag, Badge, Kurzbefehle-Anleitung, neuer Bericht). Rückmeldungen abarbeiten.
2. Weitere Ideen des Ideen-Agenten, die **noch nicht beauftragt** sind. Erst nach Rückfrage umsetzen:
   - Soll/Ist-Vergleich (anerkannte Stunden pro Woche)
   - Reichweite (Anzahl Personen und Format, ohne Namen)
   - Namens-Warnung bei „Frau/Herr Xy“
   - Monatsabschluss mit SHA-256-Prüfsumme
3. **Nicht bauen:** Timer-Start per Kurzbefehl-URL, Back-Tap oder Manifest-Shortcuts. Auf iOS öffnet das Safari statt der Home-Screen-App, und Safari hat einen getrennten Speicher. Web-Push bräuchte einen Server.

## Offene Punkte und bekannte Probleme
- **Am iPhone noch nicht bestätigt:** alle Funktionen aus v1.1.0, Excel-Export und Mail-Versand am Gerät, Diagramme in der iOS-Mail-Vorschau. Bestätigt sind Timer und Diktat (v0.2).
- Der Nutzer meldete einmal eine falsch erkannte Kategorie, ohne Details. Aktuell siegt bei Gleichstand „Werkzeug“ (z. B. Outlook) über „Zweck“ (Beratung). Bei erneuter Rückmeldung den Satz erfragen.
- `navigator.storage.persist()` liefert auf iOS teils `false`, deshalb sind Backups wichtig. Daten nur über das Home-Screen-Icon nutzen, nicht in Safari.
- Schul-PC: Die **GitHub CLI (`gh`) ist durch eine Organisationsrichtlinie blockiert**, nicht umgehen. Git (per winget installiert) authentifiziert sich über den Git Credential Manager. Den ersten Push muss der Nutzer in einem eigenen PowerShell-Fenster machen, weil die Claude-Sitzung keine Login-Fenster öffnen kann.
- Das Projekt liegt auf dem **Netzlaufwerk H:** (UNC `//145800S04/Data$/TeachersHome/...`). Dafür gibt es einen global eingetragenen Git-`safe.directory`-Eintrag. Auf einem neuen PC ist der eventuell wieder nötig.
- In der PowerShell-Sitzung muss nach der Installation von Git der PATH neu geladen werden: `$env:Path = [Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [Environment]::GetEnvironmentVariable("Path","User")`
- Headless-Edge-Fallen: Mindestbreite etwa 500 px, deshalb `tests/frame.html` nutzen. `--virtual-time-budget` blockiert IndexedDB, deshalb `--timeout=4000` mit `--screenshot` verwenden. `--dump-dom` wartet nicht auf asynchronen Code.

## Testen und veröffentlichen
**Logik-Tests:** `powershell -ExecutionPolicy Bypass -File tests\run-tests.ps1` (Edge headless, aktuell 31/31).

**Oberfläche ansehen:**
```
python -m http.server 8765 --bind 127.0.0.1          # im Projektordner
msedge --headless=new --user-data-dir=%TEMP%\st --window-size=500,1300 --timeout=4000 ^
  --screenshot=out.png "http://127.0.0.1:8765/tests/frame.html?view=timer&h=1300"
```
Ansichten: `timer|entries|stats|settings`. Beispieldaten: zuerst `tests/demo-data.html` im selben Profil aufrufen.

**Excel-Bericht prüfen** (Excel muss installiert sein):
```
python -I tests\tools\testserver.py <Projektordner> <Ausgabeordner> 8766
msedge --headless=new --user-data-dir=%TEMP%\st-rep --timeout=10000 --screenshot=x.png http://127.0.0.1:8766/tests/report-test.html
powershell -File tests\tools\check-xlsx.ps1 -Dir <Ausgabeordner>     # öffnet in Excel, zählt Diagramme, exportiert PDF
powershell -File tests\tools\pdf2png.ps1 -Pdf <Ausgabeordner>\bericht-schuljahr.pdf
```

**Veröffentlichen:**
1. `VERSION` in `sw.js` erhöhen (sonst lädt das iPhone die neue Fassung nicht). Neue Dateien in `ASSETS` aufnehmen.
2. Commit, `git push` (bei einer Version zusätzlich `git tag vX.Y.Z` und `git push --tags`).
3. GitHub Pages baut automatisch, nach 1–2 Minuten ist die neue Fassung online.
4. Am iPhone die App über das Home-Screen-Icon 1–2× öffnen und schließen, bis unter Einstellungen ganz unten die neue Version steht.

**Auf einem anderen PC:** `git clone https://github.com/makke22/stundentracker.git`, dann im Repo `git config user.name makke22` und `git config user.email makke22@users.noreply.github.com` setzen.
