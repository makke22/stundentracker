# Stundentracker

Zeiterfassung als Progressive Web App (PWA) für das iPhone: Beratung von Kolleginnen und Kollegen, Microsoft-365-Support, KI-Ansprechpartner, Recherche, Weiterbildung.

- Läuft komplett im Browser, keine Installation über den App Store
- Daten bleiben ausschließlich auf dem Gerät (IndexedDB), Backup als JSON-Datei
- Excel-Export mit Deckblatt und echten Diagrammen
- Offline-fähig

## Auf dem iPhone installieren
1. In **Safari** die GitHub-Pages-Adresse öffnen.
2. Teilen-Symbol → **Zum Home-Bildschirm** → Hinzufügen.
3. Ab jetzt nur noch über das Icon auf dem Home-Bildschirm starten.

## Entwicklung
Reines HTML/CSS/JavaScript ohne Build-Schritt. Bei jeder Änderung `VERSION` in `sw.js` erhöhen, damit das iPhone die neue Fassung lädt.
