# Stundentracker – Design-Richtlinien

Grundlage sind die Apple Human Interface Guidelines (iOS). Ziel: Die PWA soll sich anfühlen wie eine
native iOS-App (Einstellungen, Uhr, Erinnerungen). Alles steckt in `css/app.css`, die Vorschau aller
Bildschirme liegt in `design/preview.html` (Light und Dark nebeneinander).

## Farben
Nur semantische Tokens verwenden, nie Hex-Werte in Komponenten. Light ist Standard, Dark kommt über
`prefers-color-scheme: dark` (und `.theme-dark` für die Vorschau; beide Blöcke synchron halten).

| Token | iOS-Name | Verwendung |
|---|---|---|
| `--bg-grouped` | systemGroupedBackground | Seitenhintergrund |
| `--bg-grouped-2` | secondarySystemGroupedBackground | Listen, Karten |
| `--bg-grouped(-2)-elevated` | elevated | in Sheets (setzt `.sheet` automatisch) |
| `--label`, `--label-2`, `--label-3` | label / secondary / tertiary | Text, Nebentext, Chevrons, Platzhalter |
| `--separator` | separator | Haarlinien (0,5 px) |
| `--fill`, `--fill-2`, `--fill-3` | systemFill … | Chips, Segmented Control, Pillen |
| `--blue` = `--tint` | systemBlue | Aktionen, aktiver Tab, Links |
| `--green`, `--red`, `--orange` … | Systemfarben | Status, Kategorien |
| `--green-strong`, `--red-strong` | „Kontrast erhöhen“-Varianten | Flächen mit weißer Schrift (Start/Stopp, destruktiv) |
| `--orange-text` | | Text auf orange getöntem Badge |

**Kategorien:** `--cat-0` … `--cat-7` = blue, green, orange, purple, pink, teal, indigo, yellow.
Ein Element bekommt per Inline-Style `--c: var(--cat-N)`, das CSS nutzt nur `var(--c)`.
Kategoriefarbe nie als Textfarbe oder Fläche hinter weißer Schrift (Gelb/Grün hätten zu wenig Kontrast):
nur als Punkt, Balken, Ring oder als 20-%-Tönung (`color-mix`).

Abgeleitete Tokens (`--tint`, `--cat-*`) stehen in einem eigenen Block, der auf `:root`, `.theme-light`
und `.theme-dark` neu berechnet wird. Neue abgeleitete Tokens gehören dorthin.

## Typografie
Systemschrift `-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif`.
Jede Stufe hat Größe, Zeilenhöhe und SF-Laufweite als Variable (`--fs-*`, `--lh-*`, `--ls-*`).

| Stufe | Größe / Gewicht | Einsatz |
|---|---|---|
| Large Title | 34 / 700 | Bildschirmtitel, Gesamtsumme |
| Title 2 | 22 / 700 (600 im Button) | Bestätigungs-Titel, Start/Stopp |
| Headline | 17 / 600 | Sheet-Titel, Buttons, Zeitraum |
| Body | 17 / 400 | Listenzeilen, Eingaben |
| Subheadline | 15 | Untertitel, Chips, Toast |
| Footnote | 13 | Gruppenköpfe (VERSALIEN), Fußtexte |
| Caption | 12 / 500 | Badges |
| Tab | 10 / 500 | Tab-Beschriftung |

Timer-Anzeige: 68 px / 300. Alle Zeiten und Summen mit `font-variant-numeric: tabular-nums`.
Eingaben immer mindestens 16 px (sonst zoomt iOS beim Fokus).

## Abstände und Maße
- 8-pt-Raster: `--sp-2` 8, `--sp-4` 16, `--sp-6` 24, `--sp-8` 32; 4 und 12 nur als halbe Schritte.
- Seitenrand 16 pt (`--page-margin`), Text in Listen nochmals 16 pt eingerückt.
- Abstand zwischen Gruppen 24 pt (`.section`, `.list-group`), Gruppenkopf 6 pt über der Liste.
- Radien: Listen 10, Karten/Buttons/Sheets 12, Pillen voll rund.
- Touch-Fläche ≥ 44 × 44 pt (`--tap`). Kleinere sichtbare Elemente (Chips, Segmente 32–36 pt)
  bekommen eine unsichtbare Trefferfläche über `::after { inset: -4px 0 }`.
- Safe Areas nur über `--safe-top/right/bottom/left` ansprechen (die Vorschau setzt sie auf iPhone-13-Werte).

## Komponenten
- **Large-Title-Kopf** `.view-header` > `h1.large-title` (+ optional `.header-action`, 44 pt, Icon in `--tint`).
  Kein fester Header; der Titel scrollt mit. Die Statusleiste bekommt bei Bedarf einen Blur-Streifen (`body::before`).
- **Inset-Grouped-Liste** `.list-group` > `.list-header` + `.list` + `.list-footer`.
  Zeilen: `.list-row` (Button oder div), `.row-dot`, `.row-main` (`.row-title`, `.row-subtitle`),
  `.row-detail`, `.badge`, `.chevron`. Trennlinien entstehen automatisch oben an jeder Zeile außer der
  ersten; mit `.row-dot` beginnen sie bündig mit dem Text (40 pt). Varianten: `.list-row--action` (blau),
  `.list-row--destructive` (rot, zentriert, eigene Gruppe ganz unten). Leer: `.list-empty`.
- **Formularzeile** `.form-row` mit `<label>` links und Eingabe rechts. Datum/Uhrzeit erscheinen als graue
  Pille (kompakter iOS-Picker), `select` mit Doppelpfeil. Freitext: `textarea.field-textarea` in eigener `.list`.
- **Gruppenkopf außerhalb von Listen** `.section-title`, mit Wert rechts: `.section-head` + `.section-aside`.
- **Buttons** `.btn` (gefüllt, 50 pt hoch), `--secondary` (getönt), `--destructive` (rot gefüllt),
  `--plain` (nur Text), `--block` (volle Breite). Gedrückt: Deckkraft 0,7. Pro Bildschirm nur ein Primär-Button.
- **Chips** `.chip` + `.chip-dot`, Auswahl über `aria-pressed="true"` (getönt + 2-pt-Ring in `--c`).
- **Vorschläge** `.suggestions` > `.suggestion`: horizontale Leiste bis an den Bildschirmrand.
- **Segmented Control** `.segmented` > `button.is-active`.
- **Kennzahl** `.stat-card`; Kategorie-Verteilung `.stat-row` mit `.bar` / `.bar-fill`.
- **Tab-Leiste** `.tabbar` > `.tab` (Icon 28 × 26, Linien 1,8 pt, runde Enden; `.fill-on-active` füllt bei Aktivität).
- **Sheet** `dialog.sheet` (+ `.sheet--large` für Formulare, `.sheet--compact` für Rückfragen):
  `.grabber`, `.sheet-header` (Abbrechen | Titel | **Sichern**), `.sheet-body`. Rückfragen nutzen
  `.confirm-title/-text/-body/-actions` mit gestapelten Buttons (Primär oben, „Abbrechen“ als `--plain`).
- **Toast** `.toast` + `.is-visible`, sitzt 16 pt über der Tab-Leiste.

## Bewegung
Dezent und kurz: Sheet 0,45 s mit iOS-Kurve `--ease-ios`, Ansichtswechsel 0,2 s Überblendung, Puls am
laufenden Timer 2,4 s. `prefers-reduced-motion` schaltet alle Animationen ab (der Puls wird ein statischer Ring).

## Barrierefreiheit
- Icon-Buttons brauchen `aria-label`; Gruppen von Toggle-Buttons `role="group"` + `aria-pressed`.
- Farbmuster (`.swatch`) brauchen ein `aria-label` mit dem Farbnamen.
- Fokus: sichtbarer 3-pt-Ring in `--tint` (`:focus-visible`), in Formularzeilen färbt sich das Label blau.
- Bewegliche Inhalte mit `aria-live="polite"` (Toast, Erkennung, Zeitraum, Exportstatus).

## Neue Komponente ergänzen – Checkliste
1. Bestehende Bausteine zuerst kombinieren (Liste, Formularzeile, Button), bevor neues CSS entsteht.
2. Nur Tokens verwenden (Farbe, Schrift, Abstand, Radius); keine festen Hex- oder px-Farben.
3. Klassen nach dem Muster `.komponente`, `.komponente-teil`, `.komponente--variante`; Zustand mit
   `.is-…` oder ARIA-Attribut (`aria-pressed`, `aria-current`, `[hidden]`).
4. Styles an Klassen hängen, nicht an IDs (IDs sind für JS reserviert).
5. Touch-Fläche 44 pt, `touch-action: manipulation`, keine Textauswahl auf Bedienelementen.
6. In Light **und** Dark prüfen und in `design/preview.html` aufnehmen; Kontrast für Text ≥ 4,5 : 1.
7. Animation nur mit Zweck, kurz, und unter `prefers-reduced-motion` neutral.
