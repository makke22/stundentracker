'use strict';
/*
 * Excel-Bericht (.xlsx)
 *
 * Weg: ExcelJS erzeugt Tabellenblätter und Formatierung. Danach werden mit JSZip
 * echte Excel-Diagramme (DrawingML) eingefügt: Kreisdiagramm nach Kategorie und
 * gestapeltes Säulendiagramm pro Monat. Die Werte stehen zusätzlich als Cache im
 * Diagramm, damit auch die iOS-Vorschau/Outlook die Diagramme ohne Neuberechnung zeigt.
 *
 * Die Bibliotheken (vendor/) werden erst beim ersten Export geladen.
 */
const Report = (() => {
  const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  // Kategoriefarben = iOS-Systemfarben (wie in der App, helle Variante)
  const CAT_HEX = ['007AFF', '34C759', 'FF9500', 'AF52DE', 'FF2D55', '30B0C7', '5856D6', 'FFCC00'];
  const BLUE = '007AFF', DARK = '1C1C1E', GREY = '6E6E73', LIGHT = 'F2F2F7', LINE = 'D1D1D6';
  const SHEET1 = 'Übersicht', SHEET2 = 'Einträge';

  /* ---------- Bibliotheken nachladen ---------- */

  const loaded = {};
  function loadScript(src) {
    if (!loaded[src]) {
      loaded[src] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src; s.onload = resolve;
        s.onerror = () => { delete loaded[src]; reject(new Error('Bibliothek konnte nicht geladen werden: ' + src)); };
        document.head.appendChild(s);
      });
    }
    return loaded[src];
  }
  const ensureLibs = () => Promise.all([loadScript('vendor/exceljs.min.js'), loadScript('vendor/jszip.min.js')]);

  /* ---------- Hilfen ---------- */

  const MS_DAY = 86400000;
  /** Lokale Zeit → Excel-Seriennummer (Tage seit 30.12.1899), unabhängig von Zeitzonen */
  function excelSerial(ts) {
    const d = new Date(ts);
    return (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) - Date.UTC(1899, 11, 30)) / MS_DAY;
  }
  // Genau speichern (Anzeige über Zahlenformat 0,00), damit Summen in allen Tabellen übereinstimmen
  const hours = (ms) => Math.round((ms / Logic.HOUR) * 1e6) / 1e6;
  const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const colLetter = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const ref = (col, row) => `$${colLetter(col)}$${row}`;
  const sheetRef = (c1, r1, c2, r2) => `'${SHEET1}'!${ref(c1, r1)}:${ref(c2, r2)}`;
  const catColor = (c) => CAT_HEX[(c && c.colorIndex != null ? c.colorIndex : 7) % 8];
  const fill = (hex) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + hex } });
  const thin = (hex = LINE) => ({ style: 'thin', color: { argb: 'FF' + hex } });

  /** Alle Monate, die der Zeitraum berührt (bis heute) */
  function monthsInRange(range) {
    const out = [];
    const last = Math.min(range.end - 1, Math.max(Date.now(), range.start));
    let d = new Date(range.start); d = new Date(d.getFullYear(), d.getMonth(), 1);
    while (d.getTime() <= last) {
      out.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: `${Logic.MONTHS[d.getMonth()]} ${d.getFullYear()}` });
      d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    }
    return out;
  }

  /* ---------- Daten aufbereiten ---------- */

  function prepare({ range, entries, categories, settings }) {
    const list = entries.filter((e) => e.end && Logic.inRange(e, range)).sort((a, b) => a.start - b.start);
    const summary = Logic.summarize(list, categories);
    const months = monthsInRange(range);
    const byMonth = new Map(Logic.summarizeByMonth(list).map((m) => [m.key, m]));
    // Kategorien im Bericht: alle mit Zeit, in der Reihenfolge der Summen
    const cats = summary.rows.map((r) => r.category);
    const days = new Set(list.map((e) => Logic.toDateInput(e.start))).size;
    const spanEnd = Math.min(range.end, Math.max(Date.now(), range.start + MS_DAY));
    const weeks = Math.max(1, (spanEnd - range.start) / (7 * MS_DAY));
    const lastDay = new Date(range.end - 1);
    return {
      range, settings, list, summary, cats, months, byMonth, days,
      perWeek: summary.total / weeks,
      capture: Logic.captureStats(list),
      topics: Logic.topTopics(list, 10),
      periodText: `${Logic.formatDate(range.start)} – ${Logic.formatDate(lastDay.getTime())}`,
      categoryById: new Map(categories.map((c) => [c.id, c]))
    };
  }

  /* ---------- Arbeitsmappe ---------- */

  async function build(input) {
    await ensureLibs();
    const d = prepare(input);
    const wb = new ExcelJS.Workbook();
    wb.creator = d.settings.name || 'Stundentracker';
    wb.created = new Date();
    wb.title = d.settings.title;

    const layout = buildOverview(wb, d);
    buildEntries(wb, d);

    const buffer = await wb.xlsx.writeBuffer();
    const blob = await addCharts(buffer, d, layout);
    const who = (d.settings.name || '').trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
    const period = d.range.label.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
    const name = ['Stundennachweis', who, period].filter(Boolean).join('_') + '.xlsx';
    return new File([blob], name, { type: XLSX_MIME });
  }

  function buildOverview(wb, d) {
    const ws = wb.addWorksheet(SHEET1, {
      properties: { defaultRowHeight: 18 },
      views: [{ showGridLines: false }],
      pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
        margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 } },
      headerFooter: { oddFooter: '&L&8' + 'Stundentracker' + '&R&8Seite &P von &N' }
    });
    const nCats = Math.max(1, d.cats.length);
    // Spaltenbreite so, dass das längste Wort eines Kategorienamens in den Tabellenkopf passt
    const longest = Math.max(0, ...d.cats.flatMap((c) => c.name.split(/[\s-]+/)).map((w) => w.length));
    const valueWidth = Math.min(20, Math.max(13, longest + 3));
    // Spalten: A Rand | B Bezeichnung | C.. Werte
    ws.columns = [{ width: 2 }, { width: 28 }, ...Array.from({ length: Math.max(7, nCats + 2) }, () => ({ width: valueWidth }))];
    const lastCol = Math.max(8, nCats + 3);

    const font = (opts = {}) => ({ name: 'Calibri', size: 11, color: { argb: 'FF' + DARK }, ...opts });

    // Titel
    ws.mergeCells(1, 2, 1, lastCol);
    Object.assign(ws.getCell('B1'), { value: d.settings.title || 'Stundennachweis' });
    ws.getCell('B1').font = font({ size: 20, bold: true, color: { argb: 'FF' + BLUE } });
    ws.getRow(1).height = 34;
    ws.mergeCells(2, 2, 2, lastCol);
    ws.getCell('B2').value = `${d.range.label} · ${d.periodText}`;
    ws.getCell('B2').font = font({ size: 12, color: { argb: 'FF' + GREY } });
    ws.getRow(2).height = 20;
    for (let c = 2; c <= lastCol; c++) ws.getCell(2, c).border = { bottom: { style: 'medium', color: { argb: 'FF' + BLUE } } };

    // Angaben
    const info = [
      ['Name', d.settings.name || '—'],
      ['Schule', d.settings.school || '—'],
      ['Vorgelegt bei', d.settings.recipient || '—'],
      ['Zeitraum', d.periodText],
      ['Erstellt am', `${Logic.formatDate(Date.now())}, ${Logic.formatTime(Date.now())} Uhr`]
    ];
    let r = 4;
    for (const [k, v] of info) {
      ws.getCell(r, 2).value = k;
      ws.getCell(r, 2).font = font({ color: { argb: 'FF' + GREY } });
      ws.mergeCells(r, 3, r, lastCol);
      ws.getCell(r, 3).value = v;
      ws.getCell(r, 3).font = font({ bold: true });
      r++;
    }

    // Kennzahlen
    r += 1;
    const kpis = [
      ['Gesamtzeit', Logic.formatDuration(d.summary.total)],
      ['Einträge', String(d.summary.count)],
      ['Tage mit Einsatz', String(d.days)],
      ['Ø pro Woche', Logic.formatDuration(d.perWeek)]
    ];
    const kpiCols = [[2, 2], [3, 4], [5, 6], [7, 8]];
    kpis.forEach(([label, value], i) => {
      const [c1, c2] = kpiCols[i];
      if (c2 > c1) { ws.mergeCells(r, c1, r, c2); ws.mergeCells(r + 1, c1, r + 1, c2); }
      const l = ws.getCell(r, c1), v = ws.getCell(r + 1, c1);
      l.value = label.toUpperCase(); l.font = font({ size: 9, bold: true, color: { argb: 'FF' + GREY } });
      v.value = value; v.font = font({ size: i === 0 ? 20 : 16, bold: true, color: { argb: 'FF' + (i === 0 ? BLUE : DARK) } });
      for (let c = c1; c <= c2; c++) { ws.getCell(r, c).fill = fill(LIGHT); ws.getCell(r + 1, c).fill = fill(LIGHT); }
      l.alignment = v.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    });
    ws.getRow(r).height = 20; ws.getRow(r + 1).height = 32;
    r += 2;
    if (d.capture.total) {
      // Zeitnah-Quote: wie viel wurde live bzw. innerhalb von 24 h erfasst?
      const c = d.capture;
      ws.mergeCells(r, 2, r, lastCol);
      ws.getCell(r, 2).value = {
        richText: [
          { text: `Erfassung: ${c.pct} % live oder innerhalb von 24 h erfasst`, font: font({ size: 10, bold: true, color: { argb: 'FF' + DARK } }) },
          { text: '  ·  ' + [
              `${c.live} live per Timer`,
              c.corrected ? `${c.corrected} live mit korrigierter Zeit` : null,
              `${c.timely} zeitnah nachgetragen`,
              `${c.late} später nachgetragen`
            ].filter(Boolean).join(', ') + ` (Details im Blatt „${SHEET2}“).`,
            font: font({ size: 9, color: { argb: 'FF' + GREY } }) }
        ]
      };
      ws.getCell(r, 2).alignment = { wrapText: true, vertical: 'top' };
      ws.getRow(r).height = 28;
      r++;
    }

    // Tabelle nach Kategorie
    r += 1;
    const section = (row, text) => {
      ws.getCell(row, 2).value = text;
      ws.getCell(row, 2).font = font({ size: 13, bold: true });
      ws.getRow(row).height = 22;
    };
    const header = (row, labels, startCol = 2) => {
      labels.forEach((t, i) => {
        const c = ws.getCell(row, startCol + i);
        c.value = t;
        c.font = font({ bold: true, color: { argb: 'FFFFFFFF' } });
        c.fill = fill(BLUE);
        c.alignment = { horizontal: i === 0 ? 'left' : 'right', vertical: 'middle', indent: i === 0 ? 1 : 0 };
      });
      ws.getRow(row).height = 20;
    };
    section(r, 'Zeit nach Kategorie');
    r++;
    header(r, ['Kategorie', 'Einträge', 'Stunden', 'Zeit', 'Anteil']);
    const catFirst = r + 1;
    d.summary.rows.forEach((row, i) => {
      r++;
      const cells = [row.category.name, row.count, hours(row.ms), Logic.formatDuration(row.ms), d.summary.total ? row.ms / d.summary.total : 0];
      cells.forEach((v, j) => {
        const c = ws.getCell(r, 2 + j);
        c.value = v;
        c.font = font();
        c.border = { bottom: thin() };
        if (i % 2) c.fill = fill('FAFAFC');
        c.alignment = { horizontal: j === 0 ? 'left' : 'right', vertical: 'middle', indent: j === 0 ? 1 : 0 };
      });
      ws.getCell(r, 2).border = { left: { style: 'thick', color: { argb: 'FF' + catColor(row.category) } }, bottom: thin() };
      ws.getCell(r, 4).numFmt = '0.00';
      ws.getCell(r, 6).numFmt = '0%';
    });
    const catLast = Math.max(r, catFirst);
    if (!d.summary.rows.length) { r++; ws.getCell(r, 2).value = 'Keine Einträge im Zeitraum.'; ws.getCell(r, 2).font = font({ italic: true, color: { argb: 'FF' + GREY } }); }
    r++;
    const tot = [['Gesamt', 'left'], [{ formula: `SUM(C${catFirst}:C${catLast})`, result: d.summary.count }, 'right'],
      [{ formula: `SUM(D${catFirst}:D${catLast})`, result: hours(d.summary.total) }, 'right'], [Logic.formatDuration(d.summary.total), 'right'],
      [d.summary.total ? 1 : 0, 'right']];
    tot.forEach(([v, h], j) => {
      const c = ws.getCell(r, 2 + j);
      c.value = v; c.font = font({ bold: true });
      c.border = { top: { style: 'thin', color: { argb: 'FF' + DARK } }, bottom: { style: 'double', color: { argb: 'FF' + DARK } } };
      c.alignment = { horizontal: h, indent: j === 0 ? 1 : 0 };
    });
    ws.getCell(r, 4).numFmt = '0.00'; ws.getCell(r, 6).numFmt = '0%';

    // Kreisdiagramm unter der Tabelle, über die volle Breite des Druckbereichs.
    // Anker-Spalten/-Zeilen sind 0-basiert: col 1 = B, toCol lastCol = erste Spalte NACH dem Druckbereich.
    r += 1;
    const pieAnchor = { col: 1, row: r, toCol: lastCol, toRow: r + 17 };
    r = pieAnchor.toRow + 1;

    // Seite 2: Monat × Kategorie
    ws.getRow(r).addPageBreak();
    r += 1;
    section(r, 'Zeit pro Monat (Stunden)');
    r++;
    header(r, ['Monat', ...d.cats.map((c) => c.name), 'Gesamt']);
    ws.getRow(r).height = 34;
    for (let j = 0; j < d.cats.length + 2; j++) ws.getCell(r, 2 + j).alignment = { ...ws.getCell(r, 2 + j).alignment, wrapText: true };
    const monthHeaderRow = r;
    const mFirst = r + 1;
    d.months.forEach((m, i) => {
      r++;
      const data = d.byMonth.get(m.key);
      ws.getCell(r, 2).value = m.label;
      d.cats.forEach((c, j) => { ws.getCell(r, 3 + j).value = data ? hours(data.byCategory[c.id] || 0) : 0; });
      const totalCol = 3 + d.cats.length;
      ws.getCell(r, totalCol).value = { formula: `SUM(${colLetter(3)}${r}:${colLetter(totalCol - 1)}${r})`, result: data ? hours(data.total) : 0 };
      for (let j = 0; j < d.cats.length + 2; j++) {
        const c = ws.getCell(r, 2 + j);
        c.font = font({ bold: j === d.cats.length + 1 });
        c.border = { bottom: thin() };
        if (i % 2) c.fill = fill('FAFAFC');
        if (j > 0) { c.numFmt = '0.00'; c.alignment = { horizontal: 'right' }; } else c.alignment = { indent: 1 };
      }
    });
    const mLast = Math.max(r, mFirst);
    r++;
    ws.getCell(r, 2).value = 'Gesamt';
    for (let j = 0; j < d.cats.length + 1; j++) {
      const col = 3 + j;
      const result = j < d.cats.length ? hours(d.summary.rows[j].ms) : hours(d.summary.total);
      ws.getCell(r, col).value = { formula: `SUM(${colLetter(col)}${mFirst}:${colLetter(col)}${mLast})`, result };
      ws.getCell(r, col).numFmt = '0.00';
    }
    for (let j = 0; j < d.cats.length + 2; j++) {
      const c = ws.getCell(r, 2 + j);
      c.font = font({ bold: true });
      c.border = { top: { style: 'thin', color: { argb: 'FF' + DARK } }, bottom: { style: 'double', color: { argb: 'FF' + DARK } } };
      c.alignment = j ? { horizontal: 'right' } : { indent: 1 };
    }

    // Säulendiagramm darunter
    r += 2;
    const barAnchor = { col: 1, row: r - 1, toCol: lastCol, toRow: r + 19 };
    r = barAnchor.toRow + 2;

    // Häufigste Themen
    if (d.topics.length) {
      section(r, 'Häufigste Themen');
      r++;
      header(r, ['Thema', 'Einträge', 'Stunden']);
      d.topics.forEach((t, i) => {
        r++;
        [t.topic, t.count, hours(t.ms)].forEach((v, j) => {
          const c = ws.getCell(r, 2 + j);
          c.value = v;
          c.font = font();
          c.border = { bottom: thin() };
          if (i % 2) c.fill = fill('FAFAFC');
          c.alignment = j ? { horizontal: 'right' } : { indent: 1 };
        });
        ws.getCell(r, 4).numFmt = '0.00';
      });
      r++;
      ws.mergeCells(r, 2, r, lastCol);
      ws.getCell(r, 2).value = 'Ermittelt aus Stichwörtern in den Bemerkungen; ein Eintrag kann mehrere Themen haben.';
      ws.getCell(r, 2).font = font({ size: 8, italic: true, color: { argb: 'FF' + GREY } });
      r += 3;
    }

    // Unterschrift
    ws.getCell(r, 2).value = 'Ort, Datum';
    ws.getCell(r, 5).value = 'Unterschrift';
    [2, 5].forEach((c) => { ws.getCell(r, c).font = font({ size: 9, color: { argb: 'FF' + GREY } }); });
    for (let c = 2; c <= 3; c++) ws.getCell(r, c).border = { top: thin(DARK) };
    for (let c = 5; c <= lastCol; c++) ws.getCell(r, c).border = { top: thin(DARK) };
    ws.getRow(r - 1).height = 36;
    r += 2;
    ws.mergeCells(r, 2, r, lastCol);
    ws.getCell(r, 2).value = 'Die Zeiten wurden mit dem Stundentracker erfasst (Start/Stopp in Echtzeit). Nachgetragene oder korrigierte Einträge sind im Blatt „Einträge“ gekennzeichnet.';
    ws.getCell(r, 2).font = font({ size: 8, italic: true, color: { argb: 'FF' + GREY } });
    ws.getCell(r, 2).alignment = { wrapText: true };
    ws.getRow(r).height = 24;

    ws.pageSetup.printArea = `A1:${colLetter(lastCol)}${r}`;

    return {
      pie: { anchor: pieAnchor, cat: sheetRef(2, catFirst, 2, catLast), val: sheetRef(4, catFirst, 4, catLast) },
      bar: { anchor: barAnchor, catRef: sheetRef(2, mFirst, 2, mLast), headerRow: monthHeaderRow, first: mFirst, last: mLast },
      hasData: d.summary.rows.length > 0
    };
  }

  function buildEntries(wb, d) {
    const ws = wb.addWorksheet(SHEET2, {
      views: [{ state: 'frozen', ySplit: 1, showGridLines: false }],
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:1',
        margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 } },
      headerFooter: { oddFooter: '&L&8' + (d.settings.name || '') + ' · ' + d.range.label + '&R&8Seite &P von &N' }
    });
    ws.columns = [
      { header: 'Datum', key: 'date', width: 12 },
      { header: 'Tag', key: 'wd', width: 6 },
      { header: 'Beginn', key: 'start', width: 9 },
      { header: 'Ende', key: 'end', width: 9 },
      { header: 'Dauer', key: 'dur', width: 9 },
      { header: 'Minuten', key: 'min', width: 9 },
      { header: 'Kategorie', key: 'cat', width: 26 },
      { header: 'Bemerkung', key: 'note', width: 60 },
      { header: 'Erfassung', key: 'src', width: 24 }
    ];
    const head = ws.getRow(1);
    head.height = 22;
    head.eachCell((c, col) => {
      c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = fill(BLUE);
      c.alignment = { vertical: 'middle', horizontal: col >= 3 && col <= 6 ? 'right' : 'left', indent: col === 7 ? 1 : 0 };
    });
    d.list.forEach((e, i) => {
      const c = d.categoryById.get(e.categoryId);
      const startSerial = excelSerial(e.start), endSerial = excelSerial(e.end);
      const row = ws.addRow({
        date: Math.floor(startSerial),
        wd: new Date(e.start).toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', ''),
        start: startSerial % 1,
        end: endSerial % 1,
        dur: (e.end - e.start) / MS_DAY,
        min: Math.round((e.end - e.start) / Logic.MIN),
        cat: c ? c.name : 'Ohne Kategorie',
        note: e.note || '',
        src: Logic.CAPTURE_LABEL[Logic.captureClass(e)]
      });
      row.getCell('date').numFmt = 'dd.mm.yyyy';
      row.getCell('start').numFmt = 'hh:mm';
      row.getCell('end').numFmt = 'hh:mm';
      row.getCell('dur').numFmt = '[h]:mm';
      row.getCell('note').alignment = { wrapText: true, vertical: 'top' };
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.font = { name: 'Calibri', size: 11, color: { argb: 'FF' + DARK } };
        cell.border = { bottom: thin() };
        if (!cell.alignment) cell.alignment = { vertical: 'top' };
        if (i % 2) cell.fill = fill('FAFAFC');
      });
      row.getCell('cat').border = { left: { style: 'thick', color: { argb: 'FF' + catColor(c) } }, bottom: thin() };
      row.getCell('cat').alignment = { vertical: 'top', indent: 1 };
      if (Logic.captureClass(e) !== 'live') row.getCell('src').font = { name: 'Calibri', size: 11, color: { argb: 'FFC93400' } };
    });
    const last = ws.rowCount;
    const sum = ws.addRow({});
    sum.getCell('date').value = 'Gesamt';
    sum.getCell('dur').value = { formula: `SUM(E2:E${Math.max(2, last)})`, result: d.summary.total / MS_DAY };
    sum.getCell('dur').numFmt = '[h]:mm';
    sum.getCell('min').value = { formula: `SUM(F2:F${Math.max(2, last)})`, result: Math.round(d.summary.total / Logic.MIN) };
    sum.getCell('cat').value = Logic.formatDuration(d.summary.total);
    sum.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { name: 'Calibri', size: 11, bold: true };
      cell.border = { top: { style: 'thin' }, bottom: { style: 'double' } };
    });
    ws.autoFilter = { from: 'A1', to: `I${Math.max(1, last)}` };
  }

  /* ---------- Diagramme (DrawingML) ---------- */

  const NS_C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
  const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  const txPr = (sz, color = '3A3A3C', bold = false) =>
    `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="${bold ? 1 : 0}"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="de-DE"/></a:p></c:txPr>`;
  const title = (text) =>
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1400" b="1"/></a:pPr><a:r><a:rPr lang="de-DE" sz="1400" b="1"><a:solidFill><a:srgbClr val="${DARK}"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>${xml(text)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>`;
  const strCache = (vals) => `<c:strCache><c:ptCount val="${vals.length}"/>${vals.map((v, i) => `<c:pt idx="${i}"><c:v>${xml(v)}</c:v></c:pt>`).join('')}</c:strCache>`;
  const numCache = (vals, fmt = '0.00') => `<c:numCache><c:formatCode>${fmt}</c:formatCode><c:ptCount val="${vals.length}"/>${vals.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache>`;
  const solid = (hex) => `<a:solidFill><a:srgbClr val="${hex}"/></a:solidFill>`;
  const chartSpace = (inner) =>
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}"><c:lang val="de-DE"/><c:roundedCorners val="0"/>` +
    `<c:chart>${inner}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>` +
    `<c:spPr>${solid('FFFFFF')}<a:ln><a:noFill/></a:ln></c:spPr>${txPr(1000)}</c:chartSpace>`;

  function pieXml(d, l) {
    const names = d.summary.rows.map((r) => r.category.name);
    const vals = d.summary.rows.map((r) => hours(r.ms));
    const dPts = d.summary.rows.map((r, i) =>
      `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr>${solid(catColor(r.category))}<a:ln w="19050">${solid('FFFFFF')}</a:ln></c:spPr></c:dPt>`).join('');
    return chartSpace(
      title('Anteil nach Kategorie') +
      `<c:plotArea><c:layout/><c:pieChart><c:varyColors val="1"/>` +
      `<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>Stunden</c:v></c:tx>${dPts}` +
      `<c:dLbls><c:numFmt formatCode="0%" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txPr(1000, 'FFFFFF', true)}` +
      `<c:dLblPos val="inEnd"/><c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:showLeaderLines val="0"/></c:dLbls>` +
      `<c:cat><c:strRef><c:f>${xml(l.cat)}</c:f>${strCache(names)}</c:strRef></c:cat>` +
      `<c:val><c:numRef><c:f>${xml(l.val)}</c:f>${numCache(vals)}</c:numRef></c:val></c:ser>` +
      `<c:firstSliceAng val="0"/></c:pieChart><c:spPr><a:noFill/></c:spPr></c:plotArea>` +
      `<c:legend><c:legendPos val="r"/><c:overlay val="0"/>${txPr(1000)}</c:legend>`
    );
  }

  function barXml(d, l) {
    const months = d.months.map((m) => m.label.replace(/^(\S{3})\S*\s(\d{4})$/, (_, mo, y) => `${mo} ${y.slice(2)}`));
    const series = d.cats.map((c, i) => {
      const col = 3 + i;
      const vals = d.months.map((m) => { const x = d.byMonth.get(m.key); return x ? hours(x.byCategory[c.id] || 0) : 0; });
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>` +
        `<c:tx><c:strRef><c:f>${xml(`'${SHEET1}'!${ref(col, l.headerRow)}`)}</c:f>${strCache([c.name])}</c:strRef></c:tx>` +
        `<c:spPr>${solid(catColor(c))}</c:spPr><c:invertIfNegative val="0"/>` +
        `<c:cat><c:strRef><c:f>${xml(l.catRef)}</c:f>${strCache(months)}</c:strRef></c:cat>` +
        `<c:val><c:numRef><c:f>${xml(sheetRef(col, l.first, col, l.last))}</c:f>${numCache(vals)}</c:numRef></c:val></c:ser>`;
    }).join('');
    const axLine = `<c:spPr><a:ln w="9525">${solid(LINE)}</a:ln></c:spPr>`;
    return chartSpace(
      title('Stunden pro Monat') +
      `<c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="stacked"/><c:varyColors val="0"/>${series}` +
      `<c:gapWidth val="60"/><c:overlap val="100"/><c:axId val="50010"/><c:axId val="50020"/></c:barChart>` +
      `<c:catAx><c:axId val="50010"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/>` +
      `<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${axLine}${txPr(900)}` +
      `<c:crossAx val="50020"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>` +
      `<c:valAx><c:axId val="50020"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>` +
      `<c:majorGridlines><c:spPr><a:ln w="6350">${solid('E5E5EA')}</a:ln></c:spPr></c:majorGridlines>` +
      `<c:title><c:tx><c:rich><a:bodyPr rot="-5400000" vert="horz"/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900" b="0"/></a:pPr><a:r><a:rPr lang="de-DE" sz="900" b="0"/><a:t>Stunden</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` +
      `<c:numFmt formatCode="0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${txPr(900)}` +
      `<c:crossAx val="50010"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>` +
      `<c:spPr><a:noFill/></c:spPr></c:plotArea>` +
      `<c:legend><c:legendPos val="b"/><c:overlay val="0"/>${txPr(900)}</c:legend>`
    );
  }

  function anchorXml(a, id, rId, name) {
    return `<xdr:twoCellAnchor editAs="oneCell">` +
      `<xdr:from><xdr:col>${a.col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${a.row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
      `<xdr:to><xdr:col>${a.toCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${a.toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>` +
      `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="${xml(name)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>` +
      `<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>` +
      `<a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" r:id="${rId}"/></a:graphicData></a:graphic>` +
      `</xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
  }

  async function addCharts(buffer, d, layout) {
    const zip = await JSZip.loadAsync(buffer);
    if (layout.hasData) {
      const sheetPath = await findSheetPath(zip, SHEET1);
      const sheetFile = sheetPath.split('/').pop();
      const relsPath = `xl/worksheets/_rels/${sheetFile}.rels`;

      zip.file('xl/charts/chart1.xml', pieXml(d, layout.pie));
      zip.file('xl/charts/chart2.xml', barXml(d, layout.bar));
      zip.file('xl/drawings/drawing1.xml',
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="${NS_A}" xmlns:r="${NS_R}">` +
        anchorXml(layout.pie.anchor, 2, 'rId1', 'Kreisdiagramm Kategorien') +
        anchorXml(layout.bar.anchor, 3, 'rId2', 'Säulendiagramm Monate') + `</xdr:wsDr>`);
      zip.file('xl/drawings/_rels/drawing1.xml.rels',
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${NS_R}/chart" Target="../charts/chart1.xml"/>` +
        `<Relationship Id="rId2" Type="${NS_R}/chart" Target="../charts/chart2.xml"/></Relationships>`);

      // Beziehung Blatt → Zeichnung
      let rels = zip.file(relsPath) ? await zip.file(relsPath).async('string')
        : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;
      const drawRid = 'rIdStDrawing1';
      rels = rels.replace('</Relationships>', `<Relationship Id="${drawRid}" Type="${NS_R}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`);
      zip.file(relsPath, rels);

      // <drawing> an der laut Schema richtigen Stelle ins Blatt einfügen
      let sheet = await zip.file(sheetPath).async('string');
      if (!/xmlns:r=/.test(sheet.slice(0, 600))) sheet = sheet.replace('<worksheet ', `<worksheet xmlns:r="${NS_R}" `);
      const tag = `<drawing r:id="${drawRid}"/>`;
      const after = ['<legacyDrawing', '<legacyDrawingHF', '<picture', '<oleObjects', '<controls', '<webPublishItems', '<tableParts', '<extLst', '</worksheet>'];
      const pos = Math.min(...after.map((t) => sheet.indexOf(t)).filter((i) => i >= 0));
      sheet = sheet.slice(0, pos) + tag + sheet.slice(pos);
      zip.file(sheetPath, sheet);

      // Inhaltstypen
      let ct = await zip.file('[Content_Types].xml').async('string');
      const over = (part, type) => (ct.includes(`PartName="${part}"`) ? '' : `<Override PartName="${part}" ContentType="${type}"/>`);
      ct = ct.replace('</Types>',
        over('/xl/drawings/drawing1.xml', 'application/vnd.openxmlformats-officedocument.drawing+xml') +
        over('/xl/charts/chart1.xml', 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml') +
        over('/xl/charts/chart2.xml', 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml') + '</Types>');
      zip.file('[Content_Types].xml', ct);
    }
    return zip.generateAsync({ type: 'blob', mimeType: XLSX_MIME, compression: 'DEFLATE' });
  }

  /** Pfad des Blatts mit diesem Namen (über workbook.xml und dessen Beziehungen) */
  async function findSheetPath(zip, name) {
    const wbXml = await zip.file('xl/workbook.xml').async('string');
    const relsXml = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
    const sheetTag = [...wbXml.matchAll(/<sheet\b[^>]*>/g)].map((m) => m[0]).find((t) => decode((t.match(/name="([^"]*)"/) || [])[1] || '') === name);
    const rid = sheetTag && (sheetTag.match(/r:id="([^"]+)"/) || [])[1];
    const relTag = rid && [...relsXml.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(`Id="${rid}"`));
    const target = relTag && (relTag.match(/Target="([^"]+)"/) || [])[1];
    if (!target) return 'xl/worksheets/sheet1.xml';
    return target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
  }

  return { build, XLSX_MIME, _prepare: prepare };
})();
