/* Abfallkalender – gemeinsame Logik für App und Service Worker */
(function (root) {
  'use strict';
  const DAY = 86400000;

  // ---------- Datum ----------
  function parseDate(s) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d, 12);
  }
  function fmt(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function addDays(s, n) { const d = parseDate(s); d.setDate(d.getDate() + n); return fmt(d); }
  function today() { return fmt(new Date()); }
  function diffDays(a, b) { return Math.round((parseDate(b) - parseDate(a)) / DAY); }
  function dateAt(dateStr, hhmm) {
    const d = parseDate(dateStr);
    const [h, m] = (hhmm || '00:00').split(':').map(Number);
    d.setHours(h || 0, m || 0, 0, 0);
    return d;
  }

  // ---------- Tonnen-Vorlagen ----------
  const PRESETS = [
    { id: 'rest', name: 'Restmüll', color: '#5b6470', icon: '🗑️', keys: ['rest', 'hausmüll', 'grau'] },
    { id: 'bio', name: 'Biotonne', color: '#8a5a2b', icon: '🍂', keys: ['bio', 'braun', 'kompost', 'grünabfall'] },
    { id: 'papier', name: 'Papier', color: '#2f6fd6', icon: '📦', keys: ['papier', 'pappe', 'ppk', 'blau', 'altpapier'] },
    { id: 'gelb', name: 'Gelber Sack', color: '#e8b923', icon: '♻️', keys: ['gelb', 'wertstoff', 'verpackung', 'lvp'] },
    { id: 'glas', name: 'Glas', color: '#2a9d8f', icon: '🍾', keys: ['glas'] },
    { id: 'sperr', name: 'Sperrmüll', color: '#9b5de5', icon: '🛋️', keys: ['sperr'] },
    { id: 'schadstoff', name: 'Schadstoffmobil', color: '#d1495b', icon: '☣️', keys: ['schadstoff', 'giftmobil', 'problemabfall'] },
    { id: 'gruen', name: 'Grünschnitt', color: '#4c9a2a', icon: '🌿', keys: ['grünschnitt', 'baum', 'weihnachtsbaum', 'laub'] }
  ];

  function defaultState() {
    return {
      version: 1,
      types: PRESETS.slice(0, 4).map(({ id, name, color, icon }) => ({ id, name, color, icon })),
      rules: [],
      dates: [],
      exceptions: {},
      settings: {
        notify: false,
        dayBefore: true,
        dayBeforeTime: '19:00',
        sameDay: false,
        sameDayTime: '06:30'
      }
    };
  }

  function normalize(s) {
    const d = defaultState();
    if (!s || !Array.isArray(s.types)) return d;
    return {
      version: 1,
      types: s.types,
      rules: Array.isArray(s.rules) ? s.rules : [],
      dates: Array.isArray(s.dates) ? s.dates : [],
      exceptions: s.exceptions && typeof s.exceptions === 'object' ? s.exceptions : {},
      settings: Object.assign(d.settings, s.settings || {})
    };
  }

  function uid() { return Math.random().toString(36).slice(2, 10); }

  // ---------- Termine berechnen ----------
  // Liefert [{typeId, date, orig, src, moved, skipped}] im Bereich [from, to]
  function occurrences(state, from, to, opts) {
    const includeSkipped = opts && opts.includeSkipped;
    const pad = 45; // Verschiebungen über Bereichsgrenzen hinweg erfassen
    const lo = addDays(from, -pad), hi = addDays(to, pad);
    const typeIds = new Set(state.types.map(t => t.id));
    const map = new Map();
    const add = (typeId, date, src) => {
      if (!typeIds.has(typeId)) return;
      const k = typeId + '|' + date;
      if (!map.has(k)) map.set(k, { typeId, date, orig: date, src, moved: false, skipped: false });
    };

    for (const r of state.rules) {
      if (!r.start || !r.typeId || !(r.every > 0)) continue;
      const step = r.every * 7;
      let d = r.start;
      if (d < lo) d = addDays(r.start, Math.ceil(diffDays(r.start, lo) / step) * step);
      let guard = 0;
      while (d <= hi && (!r.until || d <= r.until) && guard++ < 1000) {
        add(r.typeId, d, 'rule');
        d = addDays(d, step);
      }
    }
    for (const x of state.dates) {
      if (x.date >= lo && x.date <= hi) add(x.typeId, x.date, 'single');
    }

    const out = [];
    const seen = new Set();
    for (const [k, o] of map) {
      if (Object.prototype.hasOwnProperty.call(state.exceptions, k)) {
        const ex = state.exceptions[k];
        if (ex === null) { if (!includeSkipped) continue; o.skipped = true; }
        else if (typeof ex === 'string' && ex !== o.orig) { o.date = ex; o.moved = true; }
      }
      if (o.date < from || o.date > to) continue;
      const dk = o.typeId + '|' + o.date + '|' + o.skipped;
      if (seen.has(dk)) continue;
      seen.add(dk);
      out.push(o);
    }
    const order = new Map(state.types.map((t, i) => [t.id, i]));
    out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : order.get(a.typeId) - order.get(b.typeId));
    return out;
  }

  function groupByDate(occs) {
    const groups = [];
    for (const o of occs) {
      let g = groups[groups.length - 1];
      if (!g || g.date !== o.date) { g = { date: o.date, items: [] }; groups.push(g); }
      g.items.push(o);
    }
    return groups;
  }

  // ---------- Erinnerungen ----------
  const WINDOW = 12 * 3600000; // verpasste Erinnerungen bis zu 12 h nachholen

  function reminderSlots(state, now) {
    const s = state.settings;
    const t = fmt(now);
    const groups = groupByDate(occurrences(state, addDays(t, -1), addDays(t, 3)));
    const slots = [];
    for (const g of groups) {
      if (s.dayBefore) slots.push({ key: 'before|' + g.date, kind: 'before', date: g.date, items: g.items, at: dateAt(addDays(g.date, -1), s.dayBeforeTime) });
      if (s.sameDay) slots.push({ key: 'same|' + g.date, kind: 'same', date: g.date, items: g.items, at: dateAt(g.date, s.sameDayTime) });
    }
    return slots;
  }

  function dueReminders(state, notified, now) {
    return reminderSlots(state, now).filter(r => r.at <= now && now - r.at < WINDOW && !notified[r.key]);
  }

  function nextReminder(state, now) {
    const future = reminderSlots(state, now).filter(r => r.at > now).sort((a, b) => a.at - b.at);
    if (future.length) return future[0];
    // weiter in die Zukunft schauen (nur zur Anzeige)
    const t = fmt(now);
    const g = groupByDate(occurrences(state, addDays(t, 1), addDays(t, 120)))[0];
    if (!g) return null;
    const s = state.settings;
    const cands = [];
    if (s.dayBefore) cands.push({ kind: 'before', date: g.date, items: g.items, at: dateAt(addDays(g.date, -1), s.dayBeforeTime) });
    if (s.sameDay) cands.push({ kind: 'same', date: g.date, items: g.items, at: dateAt(g.date, s.sameDayTime) });
    return cands.filter(r => r.at > now).sort((a, b) => a.at - b.at)[0] || null;
  }

  function notificationContent(state, r) {
    const names = r.items.map(o => {
      const t = state.types.find(x => x.id === o.typeId);
      return t ? (t.icon ? t.icon + ' ' : '') + t.name : '';
    }).filter(Boolean).join(', ');
    if (r.kind === 'before') return { title: 'Morgen ist Abfuhr', body: names + '\nBitte heute Abend rausstellen.' };
    return { title: 'Heute ist Abfuhr', body: names + '\nSchon rausgestellt?' };
  }

  // ---------- IndexedDB (für den Service Worker) ----------
  let dbp = null;
  function idb() {
    if (!dbp) dbp = new Promise((res, rej) => {
      const r = indexedDB.open('abfallkalender', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function idbGet(k) {
    const db = await idb();
    return new Promise((res, rej) => {
      const q = db.transaction('kv').objectStore('kv').get(k);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
  }
  async function idbSet(k, v) {
    const db = await idb();
    return new Promise((res, rej) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(v, k);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  }

  async function runReminderCheck(show) {
    const raw = await idbGet('state');
    if (!raw) return 0;
    const state = normalize(raw);
    if (!state.settings.notify) return 0;
    const notified = (await idbGet('notified')) || {};
    const now = new Date();
    const due = dueReminders(state, notified, now);
    for (const r of due) {
      const c = notificationContent(state, r);
      try {
        await show(c.title, { body: c.body, tag: r.key, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: { url: './' } });
        notified[r.key] = Date.now();
      } catch (e) { /* nächster Versuch bei der nächsten Prüfung */ }
    }
    const cutoff = Date.now() - 14 * DAY;
    for (const k of Object.keys(notified)) if (notified[k] < cutoff) delete notified[k];
    await idbSet('notified', notified);
    return due.filter(r => notified[r.key]).length;
  }

  // ---------- ICS-Import ----------
  function icsUnescape(v) { return v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim(); }
  function icsDate(v) {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/.exec(v.trim());
    if (!m) return null;
    if (m[7]) return fmt(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])));
    return m[1] + '-' + m[2] + '-' + m[3];
  }

  function parseICS(text) {
    const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
    const events = [];
    let cur = null;
    for (const line of lines) {
      if (line === 'BEGIN:VEVENT') { cur = { exdates: [] }; continue; }
      if (line === 'END:VEVENT') { if (cur && cur.date) events.push(cur); cur = null; continue; }
      if (!cur) continue;
      const i = line.indexOf(':');
      if (i < 0) continue;
      const name = line.slice(0, i).split(';')[0].toUpperCase();
      const val = line.slice(i + 1);
      if (name === 'DTSTART') cur.date = icsDate(val);
      else if (name === 'SUMMARY') cur.summary = icsUnescape(val);
      else if (name === 'EXDATE') val.split(',').forEach(v => { const d = icsDate(v); if (d) cur.exdates.push(d); });
      else if (name === 'RRULE') {
        const r = {};
        val.split(';').forEach(p => { const [k, v] = p.split('='); r[k.toUpperCase()] = v; });
        cur.rrule = r;
      }
    }
    return events;
  }

  function matchType(state, summary) {
    const s = (summary || '').toLowerCase();
    for (const t of state.types) if (s.includes(t.name.toLowerCase())) return t.id;
    for (const p of PRESETS) {
      if (p.keys.some(k => s.includes(k.toLowerCase()))) {
        if (!state.types.find(t => t.id === p.id)) state.types.push({ id: p.id, name: p.name, color: p.color, icon: p.icon });
        return p.id;
      }
    }
    const name = (summary || 'Abfuhr').slice(0, 40);
    const t = { id: 'x' + uid(), name, color: '#6c757d', icon: '🚛' };
    state.types.push(t);
    return t.id;
  }

  // Übernimmt Ereignisse in den Zustand. replace: vorher importierte Termine entfernen.
  function importEvents(state, events, replace) {
    if (replace) {
      state.dates = state.dates.filter(d => d.src !== 'ics');
      state.rules = state.rules.filter(r => r.src !== 'ics');
    }
    const before = state.types.length;
    const existing = new Set(state.dates.map(d => d.typeId + '|' + d.date));
    let count = 0, skipped = 0;
    for (const ev of events) {
      const typeId = matchType(state, ev.summary);
      const rr = ev.rrule;
      if (rr) {
        const freq = (rr.FREQ || '').toUpperCase();
        const interval = parseInt(rr.INTERVAL || '1', 10);
        let weeks = 0;
        if (freq === 'WEEKLY') weeks = interval;
        else if (freq === 'DAILY' && interval % 7 === 0) weeks = interval / 7;
        if (weeks > 0) {
          let until = rr.UNTIL ? icsDate(rr.UNTIL) : '';
          if (rr.COUNT) until = addDays(ev.date, (parseInt(rr.COUNT, 10) - 1) * weeks * 7);
          state.rules.push({ id: uid(), typeId, start: ev.date, every: weeks, until: until || '', src: 'ics' });
          ev.exdates.forEach(d => { state.exceptions[typeId + '|' + d] = null; });
          count++;
          continue;
        }
        skipped++;
      }
      const k = typeId + '|' + ev.date;
      if (existing.has(k)) continue;
      existing.add(k);
      state.dates.push({ typeId, date: ev.date, src: 'ics' });
      count++;
    }
    return { count, skipped, newTypes: state.types.length - before };
  }

  // ---------- ICS-Export (mit Alarmen) ----------
  function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
  function fold(line) {
    const cps = Array.from(line);
    if (cps.length <= 60) return line;
    const parts = [];
    for (let i = 0; i < cps.length; i += 60) parts.push(cps.slice(i, i + 60).join(''));
    return parts.join('\r\n ');
  }

  function buildICS(state, from, to) {
    const s = state.settings;
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Abfallkalender//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Abfallkalender', 'X-WR-TIMEZONE:Europe/Berlin'];
    const mins = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
    for (const g of groupByDate(occurrences(state, from, to))) {
      const types = g.items.map(o => state.types.find(t => t.id === o.typeId)).filter(Boolean);
      const title = types.map(t => (t.icon ? t.icon + ' ' : '') + t.name).join(', ');
      const d = g.date.replace(/-/g, '');
      L.push('BEGIN:VEVENT', 'UID:abfall-' + d + '@abfallkalender', 'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + addDays(g.date, 1).replace(/-/g, ''),
        fold('SUMMARY:' + icsEscape('Abfuhr: ' + title)), 'TRANSP:TRANSPARENT');
      if (s.dayBefore) {
        L.push('BEGIN:VALARM', 'ACTION:DISPLAY', fold('DESCRIPTION:' + icsEscape('Morgen Abfuhr: ' + title)),
          'TRIGGER:-PT' + (24 * 60 - mins(s.dayBeforeTime)) + 'M', 'END:VALARM');
      }
      if (s.sameDay) {
        L.push('BEGIN:VALARM', 'ACTION:DISPLAY', fold('DESCRIPTION:' + icsEscape('Heute Abfuhr: ' + title)),
          'TRIGGER:PT' + mins(s.sameDayTime) + 'M', 'END:VALARM');
      }
      L.push('END:VEVENT');
    }
    L.push('END:VCALENDAR');
    return L.join('\r\n') + '\r\n';
  }

  root.AbfallCore = {
    parseDate, fmt, addDays, today, diffDays, dateAt,
    PRESETS, defaultState, normalize, uid,
    occurrences, groupByDate,
    reminderSlots, dueReminders, nextReminder, notificationContent,
    idbGet, idbSet, runReminderCheck,
    parseICS, importEvents, buildICS
  };
})(typeof self !== 'undefined' ? self : globalThis);
