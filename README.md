# Stundentracker

Zeiterfassung als Progressive Web App (PWA) für das iPhone: Beratung von Kolleginnen und Kollegen, Microsoft-365-Support, KI-Ansprechpartner, Recherche, Weiterbildung. Ergebnis ist ein Excel-Bericht für die Schulleitung.

**App:** https://makke22.github.io/stundentracker/

- Läuft im Browser, keine Installation über den App Store
- Daten bleiben ausschließlich auf dem Gerät (IndexedDB), Backup als JSON-Datei
- Excel-Bericht mit Deckblatt und echten Diagrammen
- Offline-fähig

## Auf dem iPhone installieren
1. In **Safari** die Adresse oben öffnen.
2. Teilen-Symbol → **Zum Home-Bildschirm** → Hinzufügen.
3. Ab jetzt nur noch über das Icon starten (nur dann sind die Daten vor dem automatischen Löschen durch Safari geschützt).

## Bedienung
| Was | Wie |
|---|---|
| Zeit messen | Timer → großer Button. Läuft weiter, auch wenn die App geschlossen oder das Handy gesperrt ist. |
| Kategorie | Chip antippen – oder einfach diktieren, die App erkennt sie an Schlüsselwörtern („Erkannt: …“). |
| Diktieren | Ins Feld „Was hast du gemacht?“ tippen → 🎤 auf der Tastatur. Beginnt der Satz mit dem vollen Kategorienamen (z. B. „Recherche: …“), wird er aus der Bemerkung entfernt. |
| Vergessen zu stoppen | Läuft der Timer über 3 h, fragt die App nach der Endzeit. Sonst: Einträge → Eintrag antippen → Ende korrigieren. |
| Spontanes Gespräch ohne Timer | Timer → „Schon erledigt? Bis jetzt nachtragen“ → 10 min / 15 min / 30 min / 1 h. Kategorie und Bemerkung vorher angeben. |
| Nachtragen | Einträge → **+** |
| Laufenden Timer am Icon sehen | Einstellungen → Zahl am App-Icon (braucht die Mitteilungs-Erlaubnis, ab iOS 16.4) |
| Tägliche Erinnerung | Einstellungen → Tägliche Erinnerung: Anleitung für eine Kurzbefehle-Automation (Mo–Fr, z. B. 16 Uhr) |
| Auswertung | Übersicht → Woche / Monat / Schuljahr (1.9.–31.8.), mit ‹ › blättern |
| Bericht | Übersicht → „Excel-Bericht erstellen“ → „Teilen“ → Mail. Bericht gilt für den gewählten Zeitraum. |
| Deckblatt | Einstellungen → Name, Schule, Vorgelegt bei, Titel |
| Kategorien | Einstellungen → Kategorie antippen: Name, Farbe, Schlüsselwörter. Gelöschte Kategorien bleiben bei alten Einträgen erhalten. |
| Backup | Einstellungen → „Backup exportieren“ (z. B. in Dateien/iCloud sichern). Die App erinnert, wenn das letzte Backup älter als 30 Tage ist. |

Nachträglich erfasste oder in der Zeit korrigierte Einträge werden in App und Bericht gekennzeichnet – das macht den Nachweis nachvollziehbar. Der Bericht zeigt dazu die **Zeitnah-Quote** (Anteil live oder innerhalb von 24 h erfasst) und die **häufigsten Themen** (aus Stichwörtern wie Teams, Copilot, OneNote in den Bemerkungen).

## Entwicklung
Reines HTML/CSS/JavaScript ohne Build-Schritt.

```
index.html            Oberfläche (alle Bildschirme und Sheets)
css/app.css           Design nach Apple HIG, Richtlinien: design/DESIGN.md
js/db.js              Speicher (IndexedDB)
js/logic.js           Zeitberechnung, Zeiträume, Auswertung, Kategorie-Erkennung
js/report.js          Excel-Bericht (ExcelJS + eigene DrawingML-Diagramme per JSZip)
js/app.js             Steuerung der Oberfläche
sw.js                 Service Worker (offline)
vendor/               ExcelJS 4.4.0, JSZip 3.10.1
tests/                Tests und Testhilfen
```

- **Neue Version veröffentlichen:** `VERSION` in `sw.js` erhöhen, committen, pushen. Das iPhone lädt sie beim nächsten oder übernächsten Öffnen.
- **Tests:** `powershell -ExecutionPolicy Bypass -File tests\run-tests.ps1` (braucht Microsoft Edge).
- **Lokal ansehen:** `python -m http.server 8765` im Projektordner, dann `http://127.0.0.1:8765/tests/frame.html?view=timer` (iPhone-Breite). `tests/demo-data.html` füllt die lokale Test-Datenbank mit Beispieldaten (funktioniert nur auf 127.0.0.1).
- **Zu Hause weiterarbeiten:** `git clone https://github.com/makke22/stundentracker.git`
