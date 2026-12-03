'use strict';
/*
 * Reine Logik ohne DOM und Speicher: Formatierung, Zeiträume, Auswertung,
 * Kategorie-Erkennung aus diktiertem Text. Dadurch einzeln testbar (tests/test.html).
 */
const Logic = (() => {
  const MIN = 60 * 1000;
  const HOUR = 60 * MIN;

  const DEFAULT_CATEGORIES = [
    { name: 'Beratung Lehrerkollegen', colorIndex: 0,
      keywords: ['beratung', 'beraten', 'kollegin', 'kollege', 'kollegen', 'lehrerin', 'lehrer', 'geholfen', 'hilfe', 'erklärt', 'gezeigt', 'frage'] },
    { name: 'Recherche', colorIndex: 1,
      keywords: ['recherche', 'recherchiert', 'gesucht', 'nachgelesen', 'informiert', 'ausprobiert', 'getestet', 'vergleich'] },
    { name: 'Weiterbildung', colorIndex: 2,
      keywords: ['weiterbildung', 'fortbildung', 'kurs', 'webinar', 'seminar', 'tagung', 'workshop', 'gelernt', 'zertifikat'] },
    { name: 'KI-Ansprechpartner', colorIndex: 3,
      keywords: ['ki', 'künstliche intelligenz', 'chatgpt', 'copilot', 'claude', 'gemini', 'prompt', 'prompts', 'sprachmodell', 'ki-tool'] },
    { name: 'Microsoft 365 Support', colorIndex: 4,
      keywords: ['microsoft', 'm365', '365', 'office', 'teams', 'outlook', 'onenote', 'sharepoint', 'onedrive', 'word', 'excel', 'powerpoint', 'forms', 'kalender', 'postfach', 'passwort'] }
  ];

  /* ---------- Formatierung ---------- */

  const pad = (n) => String(n).padStart(2, '0');

  /** 42 h 15 min  |  45 min  |  0 min */
  function formatDuration(ms) {
    const totalMin = Math.max(0, Math.round(ms / MIN));
    const h = Math.floor(totalMin / 60), m = totalMin % 60;
    return h > 0 ? `${h} h ${m} min` : `${m} min`;
  }

  /** 1:02:03 – für die laufende Uhr */
  function formatClock(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  }

  /** 0:45 – kompakte Dauer für Listen */
  function formatShort(ms) {
    const totalMin = Math.max(0, Math.round(ms / MIN));
    return `${Math.floor(totalMin / 60)}:${pad(totalMin % 60)}`;
  }

  const formatTime = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const formatDate = (ts) => new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const formatDayHeading = (ts) => new Date(ts).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  /** Werte für <input type="date"> und <input type="time"> */
  const toDateInput = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const toTimeInput = formatTime;
  /** Datum (YYYY-MM-DD) + Uhrzeit (HH:MM) → Zeitstempel in lokaler Zeit */
  function fromInputs(dateStr, timeStr) {
    const [y, mo, d] = dateStr.split('-').map(Number);
    const [h, mi] = timeStr.split(':').map(Number);
    return new Date(y, mo - 1, d, h, mi, 0, 0).getTime();
  }

  const duration = (e) => Math.max(0, (e.end || Date.now()) - e.start);

  /* ---------- Zeiträume ---------- */

  const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

  /** ISO-Kalenderwoche */
  function isoWeek(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  }

  /** Schuljahr beginnt am 1. September. Gibt das Startjahr zurück. */
  const schoolYearOf = (date) => (date.getMonth() >= 8 ? date.getFullYear() : date.getFullYear() - 1);

  /**
   * Zeitraum, in dem `anchor` liegt.
   * type: 'week' | 'month' | 'schoolyear'
   * → { type, start, end (exklusiv), label }
   */
  function periodRange(type, anchor = new Date()) {
    const a = new Date(anchor);
    let start, end, label;
    if (type === 'week') {
      const offset = (a.getDay() + 6) % 7; // Montag = 0
      start = new Date(a.getFullYear(), a.getMonth(), a.getDate() - offset);
      end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
      const last = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1);
      const f = (d) => `${d.getDate()}.${d.getMonth() + 1}.`;
      label = `KW ${isoWeek(start)} · ${f(start)}–${f(last)}${last.getFullYear()}`;
    } else if (type === 'month') {
      start = new Date(a.getFullYear(), a.getMonth(), 1);
      end = new Date(a.getFullYear(), a.getMonth() + 1, 1);
      label = `${MONTHS[start.getMonth()]} ${start.getFullYear()}`;
    } else if (type === 'schoolyear') {
      const y = schoolYearOf(a);
      start = new Date(y, 8, 1);
      end = new Date(y + 1, 8, 1);
      label = `Schuljahr ${y}/${String(y + 1).slice(2)}`;
    } else {
      throw new Error('Unbekannter Zeitraum: ' + type);
    }
    return { type, start: start.getTime(), end: end.getTime(), label };
  }

  /** Anker um einen Zeitraum vor (+1) oder zurück (-1) verschieben */
  function shiftAnchor(type, anchor, dir) {
    const a = new Date(anchor);
    if (type === 'week') return new Date(a.getFullYear(), a.getMonth(), a.getDate() + 7 * dir);
    if (type === 'month') return new Date(a.getFullYear(), a.getMonth() + dir, 1);
    return new Date(a.getFullYear() + dir, a.getMonth(), 1);
  }

  const inRange = (e, r) => e.start >= r.start && e.start < r.end;

  /* ---------- Auswertung ---------- */

  /**
   * Summen je Kategorie, absteigend sortiert.
   * → { total, count, rows: [{ category, ms, count, pct }] }
   */
  function summarize(entries, categories) {
    const byId = new Map(categories.map((c) => [c.id, c]));
    const acc = new Map();
    let total = 0;
    for (const e of entries) {
      if (!e.end) continue;
      const ms = duration(e);
      total += ms;
      const cur = acc.get(e.categoryId) || { ms: 0, count: 0 };
      cur.ms += ms; cur.count += 1;
      acc.set(e.categoryId, cur);
    }
    const rows = [...acc.entries()].map(([id, v]) => ({
      category: byId.get(id) || { id, name: 'Ohne Kategorie', colorIndex: 7 },
      ms: v.ms, count: v.count,
      pct: total ? Math.round((v.ms / total) * 100) : 0
    })).sort((x, y) => y.ms - x.ms);
    return { total, count: entries.filter((e) => e.end).length, rows };
  }

  /** Summen je Monat (Schlüssel 'YYYY-MM') und Kategorie – für den Excel-Bericht */
  function summarizeByMonth(entries) {
    const months = new Map();
    for (const e of entries) {
      if (!e.end) continue;
      const d = new Date(e.start);
      const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
      if (!months.has(key)) months.set(key, { key, label: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`, total: 0, byCategory: {} });
      const m = months.get(key);
      const ms = duration(e);
      m.total += ms;
      m.byCategory[e.categoryId] = (m.byCategory[e.categoryId] || 0) + ms;
    }
    return [...months.values()].sort((a, b) => a.key.localeCompare(b.key));
  }

  /* ---------- Kategorie-Erkennung ---------- */

  /** Kleinschreibung, Wörter mit Position im Original */
  function tokenize(text) {
    const out = [];
    const re = /[\p{L}\p{N}]+/gu;
    let m;
    while ((m = re.exec(text))) out.push({ word: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length });
    return out;
  }

  /** Ein Schlüsselwort passt, wenn ein Wort damit beginnt (kurze Wörter ≤ 3 Zeichen: exakt). */
  function keywordPositions(tokens, keyword) {
    const kwTokens = tokenize(keyword).map((t) => t.word);
    if (!kwTokens.length) return [];
    const hits = [];
    for (let i = 0; i + kwTokens.length <= tokens.length; i++) {
      let ok = true;
      for (let j = 0; j < kwTokens.length; j++) {
        const w = tokens[i + j].word, k = kwTokens[j];
        const last = j === kwTokens.length - 1;
        if (!(k.length <= 3 || !last ? w === k : w.startsWith(k))) { ok = false; break; }
      }
      if (ok) hits.push(i);
    }
    return hits;
  }

  /**
   * Erkennt die Kategorie aus einem diktierten Satz.
   * 1. Beginnt der Text mit dem Namen einer Kategorie (oder dessen erstem Wort,
   *    sofern eindeutig), gewinnt diese, und der Name wird aus der Bemerkung entfernt.
   * 2. Sonst zählt jedes passende Schlüsselwort; bei Gleichstand gewinnt der frühere Treffer.
   * → { categoryId|null, note, explicit: boolean }
   */
  function detectCategory(text, categories) {
    const raw = (text || '').trim();
    const active = categories.filter((c) => !c.archived);
    if (!raw) return { categoryId: null, note: '', explicit: false };
    const tokens = tokenize(raw);
    if (!tokens.length) return { categoryId: null, note: raw, explicit: false };

    // 1. Expliziter Kategoriename am Anfang
    let best = null;
    for (const c of active) {
      const nameTokens = tokenize(c.name).map((t) => t.word);
      // vollständiger Name
      let n = 0;
      while (n < nameTokens.length && n < tokens.length && tokens[n].word === nameTokens[n]) n++;
      if (n === nameTokens.length && (!best || !best.full || n > best.n)) { best = { c, n, full: true }; continue; }
      // nur erstes Wort, wenn es keine andere Kategorie mit gleichem Anfang gibt
      if (n >= 1 && nameTokens[0].length >= 2 && (!best || (!best.full && n > best.n))) {
        const ambiguous = active.some((o) => o !== c && tokenize(o.name)[0] && tokenize(o.name)[0].word === nameTokens[0]);
        if (!ambiguous) best = { c, n, full: false };
      }
    }
    if (best) {
      // Nur ein vollständig genannter Kategoriename wird aus der Bemerkung entfernt.
      const note = best.full ? capitalize(raw.slice(tokens[best.n - 1].end).replace(/^[\s:,.;–—-]+/, '').trim()) : raw;
      return { categoryId: best.c.id, note, explicit: true };
    }

    // 2. Schlüsselwörter zählen
    let winner = null;
    for (const c of active) {
      let score = 0, first = Infinity;
      for (const kw of c.keywords || []) {
        const hits = keywordPositions(tokens, kw);
        if (hits.length) { score += hits.length; first = Math.min(first, hits[0]); }
      }
      if (score && (!winner || score > winner.score || (score === winner.score && first < winner.first))) {
        winner = { c, score, first };
      }
    }
    return { categoryId: winner ? winner.c.id : null, note: raw, explicit: false };
  }

  const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

  /** Zuletzt verwendete, unterschiedliche Bemerkungen */
  function recentNotes(entries, limit = 6) {
    const seen = new Set(), out = [];
    for (const e of [...entries].sort((a, b) => b.start - a.start)) {
      const n = (e.note || '').trim();
      if (!n || seen.has(n.toLowerCase())) continue;
      seen.add(n.toLowerCase());
      out.push(n);
      if (out.length >= limit) break;
    }
    return out;
  }

  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

  return {
    MIN, HOUR, MONTHS, DEFAULT_CATEGORIES,
    formatDuration, formatClock, formatShort, formatTime, formatDate, formatDayHeading,
    toDateInput, toTimeInput, fromInputs, duration,
    isoWeek, schoolYearOf, periodRange, shiftAnchor, inRange,
    summarize, summarizeByMonth,
    tokenize, detectCategory, recentNotes, uid
  };
})();
