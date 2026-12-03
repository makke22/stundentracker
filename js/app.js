'use strict';
/* Stundentracker – Oberfläche. Daten: js/db.js, Logik: js/logic.js */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const catStyle = (c) => `--c: var(--cat-${c ? c.colorIndex % 8 : 7})`;

const LONG_RUNNING = 3 * Logic.HOUR; // ab hier nachfragen, ob der Timer vergessen wurde

const state = {
  categories: [],
  entries: [],
  running: null,        // { start, categoryId, note, askedLong }
  settings: { name: '', school: '', recipient: 'Direktorin', title: 'Nachweis Beratungs- und Supporttätigkeit' },
  selectedCategory: null,
  manualPick: false,     // Kategorie wurde von Hand gewählt → Erkennung überschreibt nicht
  period: 'month',
  anchor: new Date(),
  editing: null,         // Eintrag im Bearbeiten-Sheet
  editingCategory: null
};

/* ================= Start ================= */

async function init() {
  await DB.open();
  await seedIfEmpty();
  await loadAll();
  bindTabs();
  bindTimer();
  bindEntries();
  bindStats();
  bindSettings();
  bindSheets();
  renderAll();
  const startView = location.hash.slice(1);
  if (['timer', 'entries', 'stats', 'settings'].includes(startView)) showView(startView);
  startTicker();
  checkLongRunning();
  remindBackup();
  DB.requestPersistence();
  registerServiceWorker();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { renderTimer(); renderToday(); checkLongRunning(); }
  });
}

async function seedIfEmpty() {
  await DB.seedCategories(Logic.DEFAULT_CATEGORIES.map((c, i) => ({
    id: Logic.uid(), name: c.name, colorIndex: c.colorIndex, keywords: [...c.keywords], order: i, archived: false
  })));
}

async function loadAll() {
  state.categories = (await DB.getAll('categories')).sort((a, b) => a.order - b.order);
  state.entries = await DB.getAll('entries');
  state.running = await DB.getKV('running');
  state.settings = { ...state.settings, ...(await DB.getKV('settings', {})) };
  state.badge = await DB.getKV('badge', false);
  if (state.running) {
    state.selectedCategory = state.running.categoryId;
    state.manualPick = !!state.running.categoryId;
  }
}

const activeCategories = () => state.categories.filter((c) => !c.archived);
const categoryById = (id) => state.categories.find((c) => c.id === id);

function renderAll() {
  renderTimer();
  renderChips();
  renderRecent();
  renderToday();
  renderEntries();
  renderStats();
  renderSettings();
}

/* ================= Tabs ================= */

function bindTabs() {
  $$('.tabbar .tab').forEach((tab) => tab.addEventListener('click', () => showView(tab.dataset.view)));
}

function showView(name) {
  $$('.view').forEach((v) => v.classList.toggle('is-active', v.id === 'view-' + name));
  $$('.tabbar .tab').forEach((t) => {
    const on = t.dataset.view === name;
    t.classList.toggle('is-active', on);
    if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  if (name === 'stats') renderStats();
  window.scrollTo(0, 0);
}

/* ================= Timer ================= */

function bindTimer() {
  $('#btn-toggle').addEventListener('click', toggleTimer);

  const note = $('#note-input');
  let t;
  note.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(onNoteChanged, 250);
  });
  note.addEventListener('blur', onNoteChanged);

  $('#category-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    const id = chip.dataset.id;
    state.selectedCategory = state.selectedCategory === id ? null : id;
    state.manualPick = !!state.selectedCategory;
    renderChips();
    $('#detected-category').classList.remove('is-visible');
    persistRunning();
  });

  $('#quick-add').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-min]');
    if (b) quickAdd(Number(b.dataset.min));
  });

  $('#recent-notes').addEventListener('click', (e) => {
    const s = e.target.closest('.suggestion');
    if (!s) return;
    note.value = s.dataset.note;
    state.manualPick = false;
    onNoteChanged();
  });
}

function onNoteChanged() {
  const text = $('#note-input').value;
  const hint = $('#detected-category');
  const r = Logic.detectCategory(text, state.categories);
  if (r.categoryId && !state.manualPick) {
    state.selectedCategory = r.categoryId;
    hint.textContent = 'Erkannt: ' + categoryById(r.categoryId).name;
    hint.classList.add('is-visible');
    renderChips();
  } else if (!r.categoryId) {
    hint.classList.remove('is-visible');
  }
  persistRunning();
}

async function persistRunning() {
  if (!state.running) return;
  state.running.categoryId = state.selectedCategory;
  state.running.note = $('#note-input').value;
  await DB.setKV('running', state.running);
}

async function toggleTimer() {
  if (state.running) {
    await stopTimer(Date.now());
  } else {
    state.running = { start: Date.now(), categoryId: state.selectedCategory, note: $('#note-input').value, askedLong: false };
    await DB.setKV('running', state.running);
    renderTimer();
    renderToday();
  }
}

/** Beendet den laufenden Timer und legt den Eintrag an. Fehlt etwas, öffnet sich das Bearbeiten-Sheet. */
async function stopTimer(end) {
  const r = state.running;
  if (!r) return;
  const text = $('#note-input').value.trim();
  const det = Logic.detectCategory(text, state.categories);
  const categoryId = state.selectedCategory || det.categoryId || null;
  // Ein vollständig gesagter Kategoriename am Anfang wird aus der Bemerkung entfernt
  const note = det.explicit && det.categoryId === categoryId ? det.note : text;
  const now = Date.now();
  const entry = {
    id: Logic.uid(), start: r.start, end: Math.max(end, r.start + 1000),
    categoryId, note, source: 'live', edited: end < now - Logic.MIN, createdAt: now, updatedAt: now
  };
  await DB.put('entries', entry);
  await DB.delKV('running');
  state.entries.push(entry);
  state.running = null;
  state.selectedCategory = null;
  state.manualPick = false;
  $('#note-input').value = '';
  $('#detected-category').classList.remove('is-visible');
  renderAll();
  if (!entry.categoryId || !entry.note) {
    openEntrySheet(entry, 'Eintrag ergänzen');
  } else {
    toast(`Gespeichert: ${Logic.formatDuration(Logic.duration(entry))} · ${categoryById(categoryId).name}`);
  }
}

/** Schnellnachtrag: Eintrag über die letzten `minutes` Minuten bis jetzt. */
async function quickAdd(minutes) {
  const end = new Date(); end.setSeconds(0, 0);
  const text = $('#note-input').value.trim();
  const det = Logic.detectCategory(text, state.categories);
  const categoryId = state.selectedCategory || det.categoryId || null;
  const now = Date.now();
  const entry = {
    id: Logic.uid(), start: end.getTime() - minutes * Logic.MIN, end: end.getTime(), categoryId,
    note: det.explicit && det.categoryId === categoryId ? det.note : text,
    source: 'quick', edited: false, createdAt: now, updatedAt: now
  };
  await DB.put('entries', entry);
  state.entries.push(entry);
  state.selectedCategory = null;
  state.manualPick = false;
  $('#note-input').value = '';
  $('#detected-category').classList.remove('is-visible');
  renderAll();
  if (!entry.categoryId || !entry.note) openEntrySheet(entry, 'Eintrag ergänzen');
  else toast(`Nachgetragen: ${Logic.formatDuration(minutes * Logic.MIN)} · ${categoryById(categoryId).name}`);
}

let tickTimer = null;
function startTicker() {
  clearInterval(tickTimer);
  let n = 0;
  tickTimer = setInterval(() => {
    if (!state.running) return;
    renderTimer();
    if (++n % 30 === 0) { renderToday(); checkLongRunning(); }
  }, 1000);
}

let badgeWasRunning = null;
function renderTimer() {
  const btn = $('#btn-toggle');
  const running = !!state.running;
  if (running !== badgeWasRunning) { badgeWasRunning = running; updateBadge(); }
  btn.classList.toggle('is-running', running);
  $('#btn-toggle-label').textContent = running ? 'Stopp' : 'Start';
  btn.setAttribute('aria-label', running ? 'Zeitmessung stoppen' : 'Zeitmessung starten');
  $('#timer-display').textContent = Logic.formatClock(running ? Date.now() - state.running.start : 0);
  $('#timer-since').textContent = running ? `seit ${Logic.formatTime(state.running.start)} Uhr` : '';
  $('#quick-section').hidden = running;
  if (running && document.activeElement !== $('#note-input') && !$('#note-input').value && state.running.note) {
    $('#note-input').value = state.running.note;
  }
}

function renderChips() {
  $('#category-chips').innerHTML = activeCategories().map((c) =>
    `<button type="button" class="chip" data-id="${esc(c.id)}" style="${catStyle(c)}" aria-pressed="${c.id === state.selectedCategory}"><span class="chip-dot"></span>${esc(c.name)}</button>`
  ).join('');
}

function renderRecent() {
  const notes = Logic.recentNotes(state.entries, 6);
  $('#recent-notes').innerHTML = notes.map((n) => `<button type="button" class="suggestion" data-note="${esc(n)}">${esc(n)}</button>`).join('');
  $('#recent-notes').hidden = notes.length === 0;
}

function renderToday() {
  const d = new Date();
  const todayKey = Logic.toDateInput(d);
  const list = state.entries.filter((e) => Logic.toDateInput(e.start) === todayKey).sort((a, b) => b.start - a.start);
  let total = list.reduce((s, e) => s + Logic.duration(e), 0);
  let rows = list.map(entryRow).join('');
  if (state.running && Logic.toDateInput(state.running.start) === todayKey) {
    total += Date.now() - state.running.start;
    const c = categoryById(state.running.categoryId);
    rows = `<div class="list-row" aria-label="Laufende Messung"><span class="row-dot" style="${catStyle(c)}"></span>
      <span class="row-main"><span class="row-title">${esc(c ? c.name : 'Läuft …')}</span><span class="row-subtitle">seit ${Logic.formatTime(state.running.start)} Uhr</span></span>
      <span class="row-detail">läuft</span></div>` + rows;
  }
  $('#today-total').textContent = Logic.formatDuration(total);
  $('#today-list').innerHTML = rows || '<div class="list-empty">Heute noch nichts erfasst.</div>';
}

function entryRow(e) {
  const c = categoryById(e.categoryId);
  const sub = [`${Logic.formatTime(e.start)}–${Logic.formatTime(e.end)}`, e.note].filter(Boolean).join(' · ');
  const badge = e.source !== 'live' ? '<span class="badge">nachgetragen</span>' : e.edited ? '<span class="badge">bearbeitet</span>' : '';
  return `<button type="button" class="list-row" data-id="${esc(e.id)}">
    <span class="row-dot" style="${catStyle(c)}"></span>
    <span class="row-main"><span class="row-title">${esc(c ? c.name : 'Ohne Kategorie')}</span><span class="row-subtitle">${esc(sub)}</span></span>
    <span class="row-detail">${Logic.formatShort(Logic.duration(e))}</span>${badge}<span class="chevron"></span></button>`;
}

/** Fragt nach, wenn der Timer sehr lange läuft (vergessen zu stoppen?). */
async function checkLongRunning() {
  const r = state.running;
  if (!r || r.askedLong || Date.now() - r.start < LONG_RUNNING) return;
  if ($('dialog[open]')) return;
  r.askedLong = true;
  await DB.setKV('running', r);

  const startDay = Logic.toDateInput(r.start);
  const body = document.createElement('div');
  body.className = 'list';
  body.innerHTML = `<label class="form-row"><span>Ende</span><input type="time" id="long-end" value="${Logic.formatTime(Math.min(Date.now(), r.start + Logic.HOUR))}"></label>`;
  const ok = await confirmSheet({
    title: 'Timer noch aktiv?',
    text: `Die Messung läuft seit ${Logic.formatDuration(Date.now() - r.start)} (Start ${Logic.formatTime(r.start)} Uhr${startDay !== Logic.toDateInput(Date.now()) ? ', ' + Logic.formatDate(r.start) : ''}). Hast du vergessen zu stoppen?`,
    body, okLabel: 'Beenden um diese Zeit', cancelLabel: 'Läuft noch'
  });
  if (ok) {
    let end = Logic.fromInputs(startDay, $('#long-end', body).value || Logic.formatTime(Date.now()));
    if (end <= r.start) end += 24 * Logic.HOUR;
    await stopTimer(Math.min(end, Date.now()));
  }
}

/* ================= Einträge ================= */

function bindEntries() {
  $('#btn-add-entry').addEventListener('click', () => {
    const end = new Date(); end.setSeconds(0, 0);
    openEntrySheet({ id: null, start: end.getTime() - Logic.HOUR, end: end.getTime(), categoryId: activeCategories()[0]?.id, note: '', source: 'manual' }, 'Eintrag nachtragen');
  });
  const open = (e) => {
    const row = e.target.closest('.list-row[data-id]');
    if (!row) return;
    const entry = state.entries.find((x) => x.id === row.dataset.id);
    if (entry) openEntrySheet(entry, 'Eintrag bearbeiten');
  };
  $('#entries-list').addEventListener('click', open);
  $('#today-list').addEventListener('click', open);
}

function renderEntries() {
  const sorted = [...state.entries].sort((a, b) => b.start - a.start);
  if (!sorted.length) {
    $('#entries-list').innerHTML = '<div class="list-empty">Noch keine Einträge. Starte den Timer oder trage mit + nach.</div>';
    return;
  }
  const groups = new Map();
  for (const e of sorted) {
    const k = Logic.toDateInput(e.start);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  $('#entries-list').innerHTML = [...groups.values()].map((list) => {
    const sum = list.reduce((s, e) => s + Logic.duration(e), 0);
    return `<div class="list-group"><div class="list-header">${esc(Logic.formatDayHeading(list[0].start))}</div>
      <div class="list">${list.map(entryRow).join('')}</div>
      <div class="list-footer">Summe: ${Logic.formatDuration(sum)}</div></div>`;
  }).join('');
}

function openEntrySheet(entry, title) {
  state.editing = entry;
  $('#entry-sheet-title').textContent = title;
  $('#entry-date').value = Logic.toDateInput(entry.start);
  $('#entry-start').value = Logic.toTimeInput(entry.start);
  $('#entry-end').value = Logic.toTimeInput(entry.end);
  const cats = state.categories.filter((c) => !c.archived || c.id === entry.categoryId);
  $('#entry-category').innerHTML = (entry.categoryId ? '' : '<option value="">Bitte wählen …</option>') +
    cats.map((c) => `<option value="${esc(c.id)}"${c.id === entry.categoryId ? ' selected' : ''}>${esc(c.name)}${c.archived ? ' (gelöscht)' : ''}</option>`).join('');
  $('#entry-note').value = entry.note || '';
  $('#entry-delete').hidden = !entry.id;
  updateEntryDuration();
  $('#sheet-entry').showModal();
}

function readEntrySheet() {
  const date = $('#entry-date').value, s = $('#entry-start').value, e = $('#entry-end').value;
  if (!date || !s || !e) return null;
  const start = Logic.fromInputs(date, s);
  let end = Logic.fromInputs(date, e);
  if (end <= start) end += 24 * Logic.HOUR; // über Mitternacht
  return { start, end };
}

function updateEntryDuration() {
  const t = readEntrySheet();
  $('#entry-duration').textContent = t ? 'Dauer: ' + Logic.formatDuration(t.end - t.start) : 'Dauer: –';
}

async function saveEntrySheet() {
  const t = readEntrySheet();
  if (!t) return toast('Bitte Datum, Beginn und Ende angeben.');
  if (t.end - t.start > 16 * Logic.HOUR) return toast('Ein Eintrag darf höchstens 16 Stunden lang sein.');
  const categoryId = $('#entry-category').value || null;
  if (!categoryId) return toast('Bitte eine Kategorie wählen.');
  const old = state.editing;
  const now = Date.now();
  const entry = { ...old, ...t, categoryId, note: $('#entry-note').value.trim(), updatedAt: now };
  if (!old.id) {
    entry.id = Logic.uid(); entry.createdAt = now; entry.source = 'manual'; entry.edited = false;
  } else if (old.start !== entry.start || old.end !== entry.end) {
    entry.edited = true; // Zeiten nachträglich geändert → im Bericht sichtbar
  }
  await DB.put('entries', entry);
  const i = state.entries.findIndex((x) => x.id === entry.id);
  if (i >= 0) state.entries[i] = entry; else state.entries.push(entry);
  $('#sheet-entry').close();
  renderAll();
  toast('Gespeichert');
}

async function deleteEntry() {
  const entry = state.editing;
  $('#sheet-entry').close();
  const ok = await confirmSheet({ title: 'Eintrag löschen?', text: 'Das kann nicht rückgängig gemacht werden.', okLabel: 'Löschen', destructive: true });
  if (!ok) { $('#sheet-entry').showModal(); return; }
  await DB.del('entries', entry.id);
  state.entries = state.entries.filter((x) => x.id !== entry.id);
  renderAll();
  toast('Eintrag gelöscht');
}

/* ================= Übersicht ================= */

function bindStats() {
  $('#period-segment').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-period]');
    if (!b) return;
    state.period = b.dataset.period;
    state.anchor = new Date();
    renderStats();
  });
  $('#period-prev').addEventListener('click', () => { state.anchor = Logic.shiftAnchor(state.period, state.anchor, -1); renderStats(); });
  $('#period-next').addEventListener('click', () => { state.anchor = Logic.shiftAnchor(state.period, state.anchor, 1); renderStats(); });
  $('#btn-export-xlsx').addEventListener('click', createReport);
  // Teilen in einem eigenen Tipp: iOS erlaubt das Teilen-Menü nur direkt nach einer Berührung,
  // nicht erst nach der (asynchronen) Erzeugung der Datei.
  $('#btn-share-xlsx').addEventListener('click', async () => {
    if (state.reportFile) await shareOrDownload(state.reportFile, state.reportFile.name.replace(/\.xlsx$/, ''));
  });
}

async function createReport() {
  const btn = $('#btn-export-xlsx'), status = $('#export-status');
  const range = currentRange();
  btn.disabled = true;
  $('#btn-share-xlsx').hidden = true;
  status.textContent = 'Bericht wird erstellt …';
  try {
    state.reportFile = await Report.build({ range, entries: state.entries, categories: state.categories, settings: state.settings });
    state.reportKey = `${state.period}|${range.start}`;
    $('#btn-share-xlsx').hidden = false;
    $('#btn-share-xlsx').textContent = navigator.canShare && navigator.canShare({ files: [state.reportFile] }) ? 'Teilen (Mail, Dateien …)' : 'Herunterladen';
    status.textContent = `Fertig: ${state.reportFile.name}`;
    if (!state.settings.name) status.textContent += ' · Tipp: Trage in den Einstellungen deinen Namen fürs Deckblatt ein.';
  } catch (err) {
    console.error(err);
    status.textContent = 'Fehler beim Erstellen: ' + err.message;
  } finally {
    btn.disabled = false;
  }
}

function currentRange() { return Logic.periodRange(state.period, state.anchor); }

function renderStats() {
  $$('#period-segment button').forEach((b) => {
    const on = b.dataset.period === state.period;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on);
  });
  const range = currentRange();
  $('#period-label').textContent = range.label;
  if (state.reportKey !== `${state.period}|${range.start}`) {
    // Anderer Zeitraum gewählt → alter Bericht passt nicht mehr
    state.reportFile = null;
    $('#btn-share-xlsx').hidden = true;
    $('#export-status').textContent = `Bericht für ${range.label}: Deckblatt, alle Einträge, Diagramme.`;
  }
  $('#period-next').disabled = range.end > Date.now();
  const inRange = state.entries.filter((e) => Logic.inRange(e, range));
  const s = Logic.summarize(inRange, state.categories);
  const cap = Logic.captureStats(inRange);
  $('#stats-total').textContent = Logic.formatDuration(s.total);
  $('#stats-count').textContent = `${s.count} ${s.count === 1 ? 'Eintrag' : 'Einträge'}` + (cap.total ? ` · ${cap.pct} % zeitnah erfasst` : '');
  $('#stats-categories').innerHTML = s.rows.length ? s.rows.map((r) => `
    <div class="stat-row" style="${catStyle(r.category)}">
      <div class="stat-head"><span class="row-dot"></span><span class="stat-name">${esc(r.category.name)}</span>
        <span class="stat-value">${Logic.formatDuration(r.ms)}</span><span class="stat-pct">${r.pct} %</span></div>
      <div class="bar"><div class="bar-fill" style="width:${r.pct}%"></div></div>
    </div>`).join('') : '<div class="list-empty">Keine Einträge in diesem Zeitraum.</div>';
}

/* ================= Einstellungen ================= */

const SETTING_FIELDS = { name: '#set-name', school: '#set-school', recipient: '#set-recipient', title: '#set-title' };

function bindSettings() {
  for (const [key, sel] of Object.entries(SETTING_FIELDS)) {
    $(sel).addEventListener('change', async () => {
      state.settings[key] = $(sel).value.trim();
      await DB.setKV('settings', state.settings);
      toast('Gespeichert');
    });
  }
  $('#category-list').addEventListener('click', (e) => {
    const row = e.target.closest('.list-row[data-id]');
    if (row) openCategorySheet(categoryById(row.dataset.id));
  });
  $('#btn-add-category').addEventListener('click', () => {
    const used = activeCategories().map((c) => c.colorIndex);
    const free = [0, 1, 2, 3, 4, 5, 6, 7].find((i) => !used.includes(i)) ?? 0;
    openCategorySheet({ id: null, name: '', keywords: [], colorIndex: free, archived: false });
  });
  $('#btn-badge').addEventListener('click', toggleBadge);
  $('#btn-shortcut-help').addEventListener('click', showShortcutHelp);
  $('#btn-backup-export').addEventListener('click', exportBackup);
  $('#btn-backup-import').addEventListener('click', () => $('#backup-file').click());
  $('#backup-file').addEventListener('change', importBackup);
}

async function renderSettings() {
  for (const [key, sel] of Object.entries(SETTING_FIELDS)) if (document.activeElement !== $(sel)) $(sel).value = state.settings[key] || '';
  $('#category-list').innerHTML = activeCategories().map((c) => `
    <button type="button" class="list-row" data-id="${esc(c.id)}"><span class="row-dot" style="${catStyle(c)}"></span>
      <span class="row-main"><span class="row-title">${esc(c.name)}</span><span class="row-subtitle">${esc((c.keywords || []).slice(0, 6).join(', '))}</span></span>
      <span class="chevron"></span></button>`).join('');
  $('#badge-state').textContent = state.badge ? 'Ein' : 'Aus';
  const last = await DB.getKV('lastBackup');
  $('#backup-info').textContent = last ? `Letztes Backup: ${Logic.formatDate(last)}, ${Logic.formatTime(last)} Uhr` : 'Letztes Backup: noch keines. Bitte regelmäßig sichern.';
}

/* ---------- Zahl am App-Icon ---------- */

const badgeSupported = () => 'setAppBadge' in navigator;

/** Zeigt „1“ am Icon, solange der Timer läuft (nur wenn eingeschaltet und erlaubt). */
function updateBadge() {
  if (!badgeSupported()) return;
  const on = state.badge && state.running && (!('Notification' in window) || Notification.permission === 'granted');
  (on ? navigator.setAppBadge(1) : navigator.clearAppBadge()).catch(() => {});
}

async function toggleBadge() {
  if (state.badge) {
    state.badge = false;
  } else {
    if (!badgeSupported()) {
      return toast('Nur möglich, wenn die App vom Home-Bildschirm gestartet wird (ab iOS 16.4).');
    }
    if ('Notification' in window && Notification.permission !== 'granted') {
      // iOS verlangt dafür die Mitteilungs-Erlaubnis; Mitteilungen selbst sendet die App keine.
      const p = await Notification.requestPermission();
      if (p !== 'granted') return toast('Ohne Mitteilungs-Erlaubnis kann iOS keine Zahl am Icon anzeigen.');
    }
    state.badge = true;
  }
  await DB.setKV('badge', state.badge);
  updateBadge();
  renderSettings();
  toast(state.badge ? 'Zahl am App-Icon eingeschaltet' : 'Zahl am App-Icon ausgeschaltet');
}

/* ---------- Tägliche Erinnerung über Kurzbefehle ---------- */

async function showShortcutHelp() {
  const body = document.createElement('ol');
  body.className = 'help-steps';
  body.innerHTML = `
    <li>App <b>Kurzbefehle</b> öffnen → unten <b>Automation</b> → <b>+</b> (bzw. „Neue Automation“).</li>
    <li><b>Tageszeit</b> wählen, z. B. 16:00, <b>Wöchentlich</b>, Mo–Fr ankreuzen.</li>
    <li><b>Sofort ausführen</b> wählen und „Bei Ausführung mitteilen“ ausschalten → <b>Weiter</b>.</li>
    <li>Neue leere Automation → Aktion <b>Mitteilung anzeigen</b> hinzufügen, Text z. B. „Beratungen von heute erfassen?“.</li>
    <li><b>Fertig</b>. Die Mitteilung erscheint ab jetzt an Schultagen um 16 Uhr. Danach den Stundentracker öffnen und mit „Bis jetzt nachtragen“ oder <b>+</b> erfassen.</li>`;
  const open = await confirmSheet({
    title: 'Tägliche Erinnerung',
    text: 'iOS erlaubt Web-Apps keine eigenen Erinnerungen ohne Server. Die Kurzbefehle-App übernimmt das zuverlässig:',
    body, okLabel: 'Kurzbefehle öffnen', cancelLabel: 'Schließen'
  });
  if (open) location.href = 'shortcuts://';
}

function openCategorySheet(cat) {
  state.editingCategory = { ...cat, keywords: [...(cat.keywords || [])] };
  $('#category-sheet-title').textContent = cat.id ? 'Kategorie bearbeiten' : 'Neue Kategorie';
  $('#cat-name').value = cat.name;
  $('#cat-keywords').value = (cat.keywords || []).join(', ');
  $('#cat-delete').hidden = !cat.id;
  renderSwatches();
  $('#sheet-category').showModal();
}

function renderSwatches() {
  $('#cat-colors').innerHTML = [0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
    `<button type="button" class="swatch" data-index="${i}" style="--c: var(--cat-${i})" aria-label="Farbe ${i + 1}" aria-pressed="${state.editingCategory.colorIndex === i}"></button>`).join('');
}

async function saveCategorySheet() {
  const c = state.editingCategory;
  const name = $('#cat-name').value.trim();
  if (!name) return toast('Bitte einen Namen eingeben.');
  if (activeCategories().some((o) => o.id !== c.id && o.name.toLowerCase() === name.toLowerCase())) return toast('Diese Kategorie gibt es schon.');
  c.name = name;
  c.keywords = $('#cat-keywords').value.split(',').map((k) => k.trim().toLowerCase()).filter(Boolean);
  if (!c.id) { c.id = Logic.uid(); c.order = Math.max(-1, ...state.categories.map((x) => x.order)) + 1; }
  await DB.put('categories', c);
  const i = state.categories.findIndex((x) => x.id === c.id);
  if (i >= 0) state.categories[i] = c; else state.categories.push(c);
  $('#sheet-category').close();
  renderAll();
  toast('Kategorie gespeichert');
}

async function deleteCategory() {
  const c = state.editingCategory;
  const used = state.entries.filter((e) => e.categoryId === c.id).length;
  $('#sheet-category').close();
  const ok = await confirmSheet({
    title: `„${c.name}“ löschen?`,
    text: used ? `${used} Einträge behalten diese Kategorie und bleiben im Bericht. Für neue Einträge steht sie nicht mehr zur Auswahl.` : 'Die Kategorie wird entfernt.',
    okLabel: 'Löschen', destructive: true
  });
  if (!ok) { $('#sheet-category').showModal(); return; }
  if (used) {
    c.archived = true;
    await DB.put('categories', c);
    state.categories[state.categories.findIndex((x) => x.id === c.id)] = c;
  } else {
    await DB.del('categories', c.id);
    state.categories = state.categories.filter((x) => x.id !== c.id);
  }
  if (state.selectedCategory === c.id) state.selectedCategory = null;
  renderAll();
  toast('Kategorie gelöscht');
}

/* ================= Backup ================= */

async function exportBackup() {
  const data = {
    app: 'stundentracker', format: 1, exportedAt: new Date().toISOString(),
    entries: state.entries, categories: state.categories,
    kv: [{ key: 'settings', value: state.settings }, { key: 'seeded', value: true }].concat(state.running ? [{ key: 'running', value: state.running }] : [])
  };
  const name = `stundentracker-backup-${Logic.toDateInput(Date.now())}.json`;
  const file = new File([JSON.stringify(data, null, 1)], name, { type: 'application/json' });
  const shared = await shareOrDownload(file, 'Stundentracker-Backup');
  if (shared) {
    await DB.setKV('lastBackup', Date.now());
    renderSettings();
  }
}

/** Höchstens einmal am Tag erinnern, wenn das letzte Backup älter als 30 Tage ist. */
async function remindBackup() {
  if (state.entries.length < 5) return;
  const today = Logic.toDateInput(Date.now());
  if ((await DB.getKV('backupNag')) === today) return;
  const last = await DB.getKV('lastBackup');
  const days = last ? Math.floor((Date.now() - last) / (24 * Logic.HOUR)) : null;
  if (days !== null && days < 30) return;
  await DB.setKV('backupNag', today);
  setTimeout(() => toast(days === null
    ? 'Tipp: Sichere deine Daten – Einstellungen → Backup exportieren.'
    : `Letztes Backup vor ${days} Tagen – Einstellungen → Backup exportieren.`), 1200);
}

async function importBackup(ev) {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
    if (data.app !== 'stundentracker' || !Array.isArray(data.entries) || !Array.isArray(data.categories)) throw new Error();
  } catch (_) {
    return toast('Das ist keine gültige Stundentracker-Sicherung.');
  }
  const ok = await confirmSheet({
    title: 'Backup importieren?',
    text: `Die Sicherung vom ${Logic.formatDate(data.exportedAt)} enthält ${data.entries.length} Einträge. Alle aktuellen Daten auf diesem Gerät werden dadurch ersetzt.`,
    okLabel: 'Ersetzen', destructive: true
  });
  if (!ok) return;
  await DB.replaceAll({ entries: data.entries, categories: data.categories, kv: (data.kv || []).filter((k) => k.key !== 'lastBackup') });
  await loadAll();
  renderAll();
  toast(`${data.entries.length} Einträge wiederhergestellt`);
}

/* ================= Teilen ================= */

/** Teilt eine Datei über das iOS-Teilen-Menü; sonst Download. true = erfolgreich übergeben. */
async function shareOrDownload(file, title) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return true;
    } catch (err) {
      if (err.name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

/* ================= Sheets, Bestätigung, Toast ================= */

function bindSheets() {
  $('#entry-cancel').addEventListener('click', () => $('#sheet-entry').close());
  $('#entry-save').addEventListener('click', saveEntrySheet);
  $('#entry-delete').addEventListener('click', deleteEntry);
  ['#entry-date', '#entry-start', '#entry-end'].forEach((s) => $(s).addEventListener('input', updateEntryDuration));

  $('#category-cancel').addEventListener('click', () => $('#sheet-category').close());
  $('#category-save').addEventListener('click', saveCategorySheet);
  $('#cat-delete').addEventListener('click', deleteCategory);
  $('#cat-colors').addEventListener('click', (e) => {
    const s = e.target.closest('.swatch');
    if (!s) return;
    state.editingCategory.colorIndex = Number(s.dataset.index);
    renderSwatches();
  });

  // Tippen auf den abgedunkelten Hintergrund schließt ein Sheet
  $$('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close('cancel'); }));
  // Formulare in Sheets nicht abschicken (Enter-Taste)
  $$('dialog form').forEach((f) => f.addEventListener('submit', (e) => e.preventDefault()));
}

/** Bestätigungs-Sheet. → Promise<boolean> */
function confirmSheet({ title, text = '', body = null, okLabel = 'OK', cancelLabel = 'Abbrechen', destructive = false }) {
  const d = $('#sheet-confirm');
  $('#confirm-title').textContent = title;
  $('#confirm-text').textContent = text;
  const holder = $('#confirm-body');
  holder.innerHTML = '';
  if (body) holder.appendChild(body);
  holder.hidden = !body;
  const ok = $('#confirm-ok'), cancel = $('#confirm-cancel');
  ok.textContent = okLabel;
  cancel.textContent = cancelLabel;
  ok.classList.toggle('btn--destructive', destructive);
  return new Promise((resolve) => {
    let result = false;
    const done = (v) => { result = v; d.close(); };
    ok.onclick = () => done(true);
    cancel.onclick = () => done(false);
    d.addEventListener('close', () => resolve(result), { once: true });
    d.showModal();
  });
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-visible'), 2600);
}

/* ================= Service Worker / Version ================= */

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const showVersion = (v) => { $('#app-version').textContent = `Stundentracker ${v}`; };
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.version) showVersion(e.data.version); });
  navigator.serviceWorker.register('sw.js').then(async (reg) => {
    const ready = await navigator.serviceWorker.ready;
    ready.active && ready.active.postMessage('version');
    reg.update();
  });
  // Neue Version aktiv → einmal neu laden (Daten liegen sicher in IndexedDB)
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded || $('dialog[open]')) return;
    reloaded = true;
    location.reload();
  });
}

init().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('afterbegin', `<p style="padding:60px 20px;color:red">Fehler beim Start: ${esc(err.message)}</p>`);
});
