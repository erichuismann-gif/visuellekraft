/* Abfallkalender – Oberfläche */
(function () {
  'use strict';
  const C = window.AbfallCore;
  const KEY = 'abfallkalender-state-v1';
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const WDL = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const MON = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
  const MONL = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const RHYTHM = [[1, 'wöchentlich'], [2, 'alle 2 Wochen'], [3, 'alle 3 Wochen'], [4, 'alle 4 Wochen'], [6, 'alle 6 Wochen'], [8, 'alle 8 Wochen']];

  let state = C.defaultState();
  let view = 'list';
  let calMonth = (() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; })();
  let swReg = null;
  let periodicOk = false;
  let timer = null;

  // ---------- Hilfen ----------
  const typeById = id => state.types.find(t => t.id === id);
  function dateLabel(ds, long) {
    const d = C.parseDate(ds);
    return long ? `${WDL[d.getDay()]}, ${d.getDate()}. ${MONL[d.getMonth()]}` : `${WD[d.getDay()]}, ${d.getDate()}. ${MON[d.getMonth()]}`;
  }
  function relLabel(ds) {
    const n = C.diffDays(C.today(), ds);
    if (n === 0) return 'Heute';
    if (n === 1) return 'Morgen';
    if (n === 2) return 'Übermorgen';
    return `in ${n} Tagen`;
  }
  function textOn(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '#fff';
    const n = parseInt(m[1], 16);
    const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#1c2420' : '#fff';
  }
  function chip(o) {
    const t = typeById(o.typeId);
    if (!t) return '';
    return `<button class="chip${o.skipped ? ' skipped' : ''}" style="--c:${esc(t.color)};--on:${textOn(t.color)}"
      data-occ="${esc(o.typeId)}|${o.orig}|${o.date}|${o.src}|${o.skipped ? 1 : 0}">
      <span aria-hidden="true">${esc(t.icon)}</span>${esc(t.name)}${o.moved ? '<small>verschoben</small>' : ''}${o.skipped ? '<small>entfällt</small>' : ''}</button>`;
  }
  function toast(msg, ms) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove('show'), ms || 3200);
  }
  function download(name, text, mime) {
    const blob = new Blob([text], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const hasSchedule = () => state.rules.length > 0 || state.dates.length > 0;

  // ---------- Speichern ----------
  async function load() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* leer */ }
    if (!raw) { try { raw = await C.idbGet('state'); } catch (e) { /* leer */ } }
    state = C.normalize(raw);
  }
  function save(opts) {
    localStorage.setItem(KEY, JSON.stringify(state));
    C.idbSet('state', state).catch(() => {});
    scheduleNext();
    render(opts);
  }

  // ---------- Rendern ----------
  function render(opts) {
    renderHero();
    renderList();
    renderCal();
    if (!(opts && opts.keepSettings)) renderSettings();
    renderBell();
  }

  function renderBell() {
    const on = state.settings.notify && 'Notification' in window && Notification.permission === 'granted';
    const b = $('#bell');
    b.textContent = on ? '🔔' : '🔕';
    b.title = on ? 'Erinnerungen aktiv' : 'Erinnerungen aus';
  }

  function renderHero() {
    const el = $('#hero');
    el.classList.remove('urgent');
    if (!hasSchedule()) {
      el.innerHTML = `<div class="rel">Willkommen</div>
        <div class="big">Wann kommt die Müllabfuhr?</div>
        <p class="note" style="margin:0 0 14px">Trag deinen Abfuhr-Rhythmus ein oder importiere den Kalender deines Entsorgers (.ics). Danach erinnert dich die App rechtzeitig.</p>
        <div class="btn-row"><button class="btn primary" data-action="goto-settings">Termine einrichten</button>
        <button class="btn" data-action="import-ics">Kalender importieren</button></div>`;
      return;
    }
    const t = C.today();
    const groups = C.groupByDate(C.occurrences(state, t, C.addDays(t, 370)));
    const g = groups[0];
    if (!g) {
      el.innerHTML = `<div class="rel">Keine Termine</div><div class="big">Nichts geplant</div><p class="note">In den nächsten 12 Monaten ist keine Abfuhr eingetragen.</p>`;
      return;
    }
    const n = C.diffDays(t, g.date);
    if (n <= 1) el.classList.add('urgent');
    let note = '';
    if (n === 0) note = 'Die Tonne muss heute draußen stehen.';
    else if (n === 1) note = 'Heute Abend rausstellen.';
    const after = groups[1] ? `Danach: ${dateLabel(groups[1].date)} · ${groups[1].items.map(o => typeById(o.typeId).name).join(', ')}` : '';
    el.innerHTML = `<div class="rel">Nächste Abfuhr · ${relLabel(g.date)}</div>
      <div class="big">${dateLabel(g.date, true)}</div>
      <div class="chips">${g.items.map(chip).join('')}</div>
      ${note ? `<p class="note"><b>${note}</b></p>` : ''}
      ${after ? `<p class="note">${esc(after)}</p>` : ''}`;
  }

  function renderList() {
    const el = $('#list');
    if (!hasSchedule()) { el.innerHTML = '<div class="empty">Noch keine Termine eingetragen.</div>'; return; }
    const t = C.today();
    const groups = C.groupByDate(C.occurrences(state, t, C.addDays(t, 120), { includeSkipped: true }));
    if (!groups.length) { el.innerHTML = '<div class="empty">Keine Termine in den nächsten vier Monaten.</div>'; return; }
    let html = '', lastMonth = -1;
    for (const g of groups) {
      const d = C.parseDate(g.date);
      if (d.getMonth() !== lastMonth) {
        if (lastMonth !== -1) html += `<div class="month-sep">${MONL[d.getMonth()]} ${d.getFullYear()}</div>`;
        lastMonth = d.getMonth();
      }
      html += `<div class="group"><div class="date"><b>${dateLabel(g.date)}</b><span>${relLabel(g.date)}</span></div>
        <div class="chips">${g.items.map(chip).join('')}</div></div>`;
    }
    el.innerHTML = html;
  }

  function renderCal() {
    const { y, m } = calMonth;
    $('#cal-title').textContent = `${MONL[m]} ${y}`;
    const first = new Date(y, m, 1, 12);
    const offset = (first.getDay() + 6) % 7; // Montag zuerst
    const start = C.addDays(C.fmt(first), -offset);
    const end = C.addDays(start, 41);
    const occ = C.occurrences(state, start, end, { includeSkipped: true });
    const byDate = {};
    occ.forEach(o => (byDate[o.date] = byDate[o.date] || []).push(o));
    const t = C.today();
    let html = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(w => `<div class="wd">${w}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const ds = C.addDays(start, i);
      const d = C.parseDate(ds);
      if (i >= 35 && d.getMonth() !== m) break;
      const items = byDate[ds] || [];
      const dots = items.map(o => { const ty = typeById(o.typeId); return `<i class="dot${o.skipped ? ' skipped' : ''}" style="--c:${esc(ty.color)}"></i>`; }).join('');
      const cls = ['day', d.getMonth() !== m ? 'out' : '', ds === t ? 'today' : ''].join(' ');
      const aria = `${dateLabel(ds, true)}${items.length ? ': ' + items.map(o => typeById(o.typeId).name).join(', ') : ''}`;
      html += `<button class="${cls}" data-day="${ds}" aria-label="${esc(aria)}"><span class="n">${d.getDate()}</span><span class="dots">${dots}</span></button>`;
    }
    $('#cal').innerHTML = html;
    $('#legend').innerHTML = state.types.map(ty => `<span><i style="--c:${esc(ty.color)}"></i>${esc(ty.name)}</span>`).join('');
  }

  function renderSettings() {
    const s = state.settings;
    const perm = 'Notification' in window ? Notification.permission : 'unsupported';
    const notifyOn = s.notify && perm === 'granted';
    const next = C.nextReminder(state, new Date());

    let status = '';
    if (perm === 'unsupported') {
      status = isIOS && !isStandalone
        ? `<div class="status warn">Auf dem iPhone funktionieren Benachrichtigungen nur, wenn die App zum Home-Bildschirm hinzugefügt ist: In Safari auf <b>Teilen</b> tippen, dann <b>„Zum Home-Bildschirm“</b>. Danach die App von dort öffnen.</div>`
        : `<div class="status warn">Dieser Browser unterstützt keine Benachrichtigungen. Nutze den <b>Kalender-Export</b> unten, dann erinnert dich die Kalender-App.</div>`;
    } else if (perm === 'denied') {
      status = `<div class="status warn">Benachrichtigungen sind im Browser blockiert. Erlaube sie in den Website-Einstellungen oder nutze den Kalender-Export.</div>`;
    } else if (notifyOn) {
      const when = next ? `${dateLabel(C.fmt(next.at))}, ${String(next.at.getHours()).padStart(2, '0')}:${String(next.at.getMinutes()).padStart(2, '0')} Uhr` : '–';
      status = `<div class="status">Nächste Erinnerung: <b>${when}</b><br>
        ${periodicOk
          ? 'Hintergrund-Prüfung ist aktiv. Es kann aber ein paar Minuten später werden.'
          : 'Erinnerungen kommen, solange die App geöffnet ist oder im Hintergrund läuft. Wenn sie ganz sicher kommen sollen, nimm zusätzlich den Kalender-Export.'}</div>`;
    }

    const typeRows = state.types.map(t => `<div class="row" data-kind="type" data-id="${esc(t.id)}">
        <input type="text" class="emoji-in" data-field="icon" value="${esc(t.icon)}" maxlength="4" aria-label="Symbol">
        <input type="text" class="grow" data-field="name" value="${esc(t.name)}" aria-label="Name">
        <input type="color" data-field="color" value="${esc(t.color)}" aria-label="Farbe">
        <button class="del" data-action="del-type" aria-label="${esc(t.name)} löschen">✕</button></div>`).join('');

    const typeOpts = sel => state.types.map(t => `<option value="${esc(t.id)}"${t.id === sel ? ' selected' : ''}>${esc(t.icon)} ${esc(t.name)}</option>`).join('');
    const ruleRows = state.rules.map(r => `<div class="rule" data-kind="rule" data-id="${esc(r.id)}">
        <div class="ruletop"><select data-field="typeId" aria-label="Tonne">${typeOpts(r.typeId)}</select>
        <button class="del" data-action="del-rule" aria-label="Rhythmus löschen">✕</button></div>
        <div class="row" style="margin:0">
          <label>Ein Abholtag<input type="date" data-field="start" value="${esc(r.start)}"></label>
          <label>Rhythmus<select data-field="every">${RHYTHM.map(([v, l]) => `<option value="${v}"${+r.every === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
          <label>Bis (optional)<input type="date" data-field="until" value="${esc(r.until || '')}"></label>
        </div></div>`).join('');

    const singleCounts = {};
    state.dates.forEach(d => { singleCounts[d.typeId] = (singleCounts[d.typeId] || 0) + 1; });
    const singleRows = Object.keys(singleCounts).map(id => {
      const t = typeById(id);
      return t ? `<div class="stat-line"><span>${esc(t.icon)} ${esc(t.name)}: ${singleCounts[id]} Termine</span>
        <button class="btn small ghost" data-action="del-singles" data-id="${esc(id)}">Löschen</button></div>` : '';
    }).join('');
    const exCount = Object.keys(state.exceptions).length;

    $('#settings').innerHTML = `
      <section class="card" id="reminders">
        <h2>Erinnerungen</h2>
        ${status}
        <div class="switch"><div class="lbl">Benachrichtigungen<small>Push-Hinweis auf diesem Gerät</small></div>
          <input type="checkbox" data-kind="setting" data-field="notify" ${notifyOn ? 'checked' : ''} ${perm === 'unsupported' ? 'disabled' : ''}></div>
        <div class="switch"><div class="lbl">Am Vorabend<small>Tonne rausstellen</small></div>
          <input type="time" data-kind="setting" data-field="dayBeforeTime" value="${esc(s.dayBeforeTime)}" aria-label="Uhrzeit Vorabend">
          <input type="checkbox" data-kind="setting" data-field="dayBefore" ${s.dayBefore ? 'checked' : ''}></div>
        <div class="switch"><div class="lbl">Am Abholtag<small>Letzte Chance am Morgen</small></div>
          <input type="time" data-kind="setting" data-field="sameDayTime" value="${esc(s.sameDayTime)}" aria-label="Uhrzeit Abholtag">
          <input type="checkbox" data-kind="setting" data-field="sameDay" ${s.sameDay ? 'checked' : ''}></div>
        <div class="btn-row" style="margin-top:10px">
          ${notifyOn ? '<button class="btn" data-action="test-notify">Test-Benachrichtigung</button>' : ''}
          <button class="btn" data-action="export-ics">📆 In Kalender-App übernehmen</button>
        </div>
        <p class="hint" style="margin:10px 0 0">Der Kalender-Export lädt eine .ics-Datei mit den Terminen der nächsten 12 Monate und den Erinnerungszeiten von oben. Am Handy öffnen und importieren, dann erinnert dich die Kalender-App, auch wenn diese App geschlossen ist.</p>
      </section>

      <section class="card">
        <h2>Abfuhr-Rhythmus</h2>
        <p class="hint">Für jede Tonne einen Abholtag eintragen, den du kennst, und wie oft sie kommt. Die weiteren Termine rechnet die App aus. Feiertags-Verschiebungen legst du per Tipp auf einen Termin fest.</p>
        ${ruleRows || '<p class="hint"><i>Noch kein Rhythmus angelegt.</i></p>'}
        <button class="btn" data-action="add-rule" ${state.types.length ? '' : 'disabled'}>+ Rhythmus hinzufügen</button>
      </section>

      <section class="card">
        <h2>Kalender vom Entsorger importieren</h2>
        <p class="hint">Viele Städte und Abfallbetriebe bieten den Abfuhrkalender für deine Adresse als <b>.ics/iCal-Datei</b> an. Die Datei hier laden: Tonnen werden automatisch erkannt.</p>
        <div class="btn-row"><button class="btn primary" data-action="import-ics">.ics-Datei importieren</button></div>
        ${singleRows || exCount ? `<div style="margin-top:12px">${singleRows}
          ${exCount ? `<div class="stat-line"><span>${exCount} Verschiebung(en)/Ausfälle</span><button class="btn small ghost" data-action="clear-exceptions">Zurücksetzen</button></div>` : ''}</div>` : ''}
      </section>

      <section class="card">
        <h2>Tonnen</h2>
        <p class="hint">Symbol, Name und Farbe kannst du ändern.</p>
        ${typeRows}
        <button class="btn" data-action="add-type">+ Tonne hinzufügen</button>
      </section>

      <section class="card">
        <h2>Daten</h2>
        <p class="hint">Alles wird nur auf diesem Gerät gespeichert. Mit einer Sicherung nimmst du deine Einstellungen auf ein anderes Gerät mit.</p>
        <div class="btn-row">
          <button class="btn" data-action="backup">Sicherung speichern</button>
          <button class="btn" data-action="restore">Sicherung laden</button>
          <button class="btn danger" data-action="reset">Alles löschen</button>
        </div>
      </section>`;
  }

  // ---------- Dialoge ----------
  const dlg = $('#dlg');
  function openDialog(html) {
    $('#dlg-body').innerHTML = html;
    if (!dlg.open) dlg.showModal();
  }
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

  function openOcc(data) {
    const [typeId, orig, date, src, skipped] = data.split('|');
    const t = typeById(typeId);
    if (!t) return;
    const key = typeId + '|' + orig;
    const moved = date !== orig;
    let body = `<h3>${esc(t.icon)} ${esc(t.name)}</h3>
      <p>${dateLabel(date, true)}${moved ? `<br><small>ursprünglich ${dateLabel(orig, true)}</small>` : ''}${skipped === '1' ? '<br><b>Entfällt</b>' : ''}</p><div class="stack">`;
    if (skipped === '1') {
      body += `<button class="btn primary" data-action="restore-occ" data-key="${esc(key)}">Termin wiederherstellen</button>`;
    } else {
      body += `<div class="field"><input type="date" id="move-to" value="${date}" aria-label="Neues Datum">
        <button class="btn primary" data-action="move-occ" data-key="${esc(key)}" data-orig="${orig}">Verschieben</button></div>
        <button class="btn" data-action="skip-occ" data-key="${esc(key)}">Termin entfällt</button>`;
      if (moved) body += `<button class="btn" data-action="restore-occ" data-key="${esc(key)}">Verschiebung aufheben</button>`;
      if (src === 'single') body += `<button class="btn danger" data-action="delete-single" data-key="${esc(key)}">Termin löschen</button>`;
    }
    body += `<button class="btn ghost" data-action="close">Schließen</button></div>`;
    openDialog(body);
  }

  function openDay(ds) {
    const items = C.occurrences(state, ds, ds, { includeSkipped: true });
    const opts = state.types.map(t => `<option value="${esc(t.id)}">${esc(t.icon)} ${esc(t.name)}</option>`).join('');
    openDialog(`<h3>${dateLabel(ds, true)}</h3>
      <p>${items.length ? 'Zum Bearbeiten auf einen Termin tippen.' : 'An diesem Tag ist keine Abfuhr.'}</p>
      ${items.length ? `<div class="chips">${items.map(chip).join('')}</div>` : ''}
      <div class="field"><select id="add-type" aria-label="Tonne">${opts}</select>
      <button class="btn primary" data-action="add-single" data-date="${ds}" ${state.types.length ? '' : 'disabled'}>+ Termin</button></div>
      <div class="stack"><button class="btn ghost" data-action="close">Schließen</button></div>`);
  }

  // ---------- Benachrichtigungen ----------
  async function show(title, opts) {
    if (swReg && swReg.showNotification) return swReg.showNotification(title, opts);
    return new Notification(title, opts);
  }
  async function checkReminders() {
    if (!state.settings.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
    try { await C.runReminderCheck(show); } catch (e) { console.warn(e); }
  }
  function scheduleNext() {
    clearTimeout(timer);
    const r = C.nextReminder(state, new Date());
    if (!r) return;
    const ms = r.at - Date.now() + 1500;
    if (ms > 0 && ms < 2147483647) timer = setTimeout(() => { checkReminders().then(scheduleNext); }, ms);
  }
  async function registerBackground() {
    periodicOk = false;
    if (!swReg || !('periodicSync' in swReg)) return;
    try {
      const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
      if (st.state !== 'granted') return;
      await swReg.periodicSync.register('abfall-check', { minInterval: 30 * 60 * 1000 });
      periodicOk = true;
    } catch (e) { /* nicht unterstützt */ }
  }
  async function setNotify(on) {
    if (!on) { state.settings.notify = false; save(); return; }
    if (!('Notification' in window)) { toast('Benachrichtigungen werden hier nicht unterstützt.'); save(); return; }
    const p = await Notification.requestPermission();
    if (p !== 'granted') {
      state.settings.notify = false;
      save();
      toast('Benachrichtigungen wurden nicht erlaubt.');
      return;
    }
    state.settings.notify = true;
    await registerBackground();
    save();
    toast('Erinnerungen sind eingeschaltet.');
    checkReminders();
  }

  // ---------- Aktionen ----------
  const actions = {
    'goto-settings': () => setView('settings'),
    'cal-prev': () => { calMonth.m--; if (calMonth.m < 0) { calMonth.m = 11; calMonth.y--; } renderCal(); },
    'cal-next': () => { calMonth.m++; if (calMonth.m > 11) { calMonth.m = 0; calMonth.y++; } renderCal(); },
    'close': () => dlg.close(),
    'add-type': () => {
      const used = new Set(state.types.map(t => t.id));
      const p = C.PRESETS.find(x => !used.has(x.id));
      state.types.push(p ? { id: p.id, name: p.name, color: p.color, icon: p.icon } : { id: 'x' + C.uid(), name: 'Neue Tonne', color: '#6c757d', icon: '🚛' });
      save();
    },
    'del-type': el => {
      const id = el.closest('[data-id]').dataset.id;
      const t = typeById(id);
      if (!confirm(`„${t.name}“ und alle zugehörigen Termine löschen?`)) return;
      state.types = state.types.filter(x => x.id !== id);
      state.rules = state.rules.filter(r => r.typeId !== id);
      state.dates = state.dates.filter(d => d.typeId !== id);
      Object.keys(state.exceptions).forEach(k => { if (k.startsWith(id + '|')) delete state.exceptions[k]; });
      save();
    },
    'add-rule': () => {
      const used = new Set(state.rules.map(r => r.typeId));
      const t = state.types.find(x => !used.has(x.id)) || state.types[0];
      state.rules.push({ id: C.uid(), typeId: t.id, start: C.today(), every: 2, until: '' });
      save();
    },
    'del-rule': el => {
      const id = el.closest('[data-id]').dataset.id;
      state.rules = state.rules.filter(r => r.id !== id);
      save();
    },
    'del-singles': el => {
      const id = el.dataset.id;
      if (!confirm('Alle Einzeltermine dieser Tonne löschen?')) return;
      state.dates = state.dates.filter(d => d.typeId !== id);
      save();
    },
    'clear-exceptions': () => {
      if (!confirm('Alle Verschiebungen und Ausfälle zurücksetzen?')) return;
      state.exceptions = {};
      save();
    },
    'move-occ': el => {
      const to = $('#move-to').value;
      if (!to) return;
      if (to === el.dataset.orig) delete state.exceptions[el.dataset.key];
      else state.exceptions[el.dataset.key] = to;
      dlg.close();
      save();
      toast(`Verschoben auf ${dateLabel(to)}`);
    },
    'skip-occ': el => { state.exceptions[el.dataset.key] = null; dlg.close(); save(); },
    'restore-occ': el => { delete state.exceptions[el.dataset.key]; dlg.close(); save(); },
    'delete-single': el => {
      const [typeId, date] = el.dataset.key.split('|');
      state.dates = state.dates.filter(d => !(d.typeId === typeId && d.date === date));
      delete state.exceptions[el.dataset.key];
      dlg.close();
      save();
    },
    'add-single': el => {
      const typeId = $('#add-type').value;
      const date = el.dataset.date;
      if (!state.dates.some(d => d.typeId === typeId && d.date === date)) state.dates.push({ typeId, date, src: 'manual' });
      delete state.exceptions[typeId + '|' + date];
      save();
      openDay(date);
    },
    'test-notify': async () => {
      try {
        await show('Test: Morgen ist Abfuhr', { body: '🗑️ Restmüll\nSo sieht deine Erinnerung aus.', tag: 'test', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png' });
      } catch (e) { toast('Benachrichtigung fehlgeschlagen: ' + e.message); }
    },
    'export-ics': () => {
      if (!hasSchedule()) { toast('Erst Termine eintragen.'); return; }
      if (!state.settings.dayBefore && !state.settings.sameDay) toast('Hinweis: Keine Erinnerungszeit aktiv. Termine werden ohne Alarm exportiert.');
      const t = C.today();
      download('abfallkalender.ics', C.buildICS(state, t, C.addDays(t, 365)), 'text/calendar;charset=utf-8');
    },
    'import-ics': () => $('#file-ics').click(),
    'backup': () => download(`abfallkalender-sicherung-${C.today()}.json`, JSON.stringify(state, null, 2), 'application/json'),
    'restore': () => $('#file-json').click(),
    'reset': () => {
      if (!confirm('Wirklich alle Tonnen, Termine und Einstellungen löschen?')) return;
      state = C.defaultState();
      C.idbSet('notified', {}).catch(() => {});
      save();
    }
  };

  document.addEventListener('click', e => {
    const occ = e.target.closest('[data-occ]');
    if (occ) { openOcc(occ.dataset.occ); return; }
    const day = e.target.closest('[data-day]');
    if (day) { openDay(day.dataset.day); return; }
    const a = e.target.closest('[data-action]');
    if (a && actions[a.dataset.action]) { e.preventDefault(); actions[a.dataset.action](a); return; }
    const tab = e.target.closest('[data-view]');
    if (tab) setView(tab.dataset.view);
  });

  $('#bell').addEventListener('click', () => {
    setView('settings');
    setTimeout(() => $('#reminders').scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  });

  $('#settings').addEventListener('change', e => {
    const el = e.target;
    const field = el.dataset.field;
    const host = el.closest('[data-kind]');
    if (!field || !host) return;
    const kind = host.dataset.kind;
    if (kind === 'setting') {
      if (field === 'notify') { setNotify(el.checked); return; }
      state.settings[field] = el.type === 'checkbox' ? el.checked : el.value;
      save();
      return;
    }
    const id = host.dataset.id;
    if (kind === 'type') {
      const t = typeById(id);
      if (field === 'name' && !el.value.trim()) { el.value = t.name; return; }
      t[field] = el.value.trim();
      save();
    } else if (kind === 'rule') {
      const r = state.rules.find(x => x.id === id);
      r[field] = field === 'every' ? parseInt(el.value, 10) : el.value;
      save();
    }
  });

  $('#file-ics').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const events = C.parseICS(await f.text());
      if (!events.length) { toast('In der Datei wurden keine Termine gefunden.'); return; }
      const hadImport = state.dates.some(d => d.src === 'ics') || state.rules.some(r => r.src === 'ics');
      const replace = hadImport && confirm('Bisher importierte Termine ersetzen?\n\nOK = ersetzen, Abbrechen = ergänzen');
      const res = C.importEvents(state, events, replace);
      save();
      toast(`${res.count} Termine importiert${res.newTypes ? `, ${res.newTypes} neue Tonne(n)` : ''}.`, 4500);
      setView('list');
    } catch (err) {
      toast('Import fehlgeschlagen: ' + err.message);
    }
  });

  $('#file-json').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data || !Array.isArray(data.types)) throw new Error('Keine gültige Sicherung');
      state = C.normalize(data);
      if (state.settings.notify && (!('Notification' in window) || Notification.permission !== 'granted')) state.settings.notify = false;
      save();
      toast('Sicherung geladen.');
    } catch (err) {
      toast('Laden fehlgeschlagen: ' + err.message);
    }
  });

  function setView(v) {
    view = v;
    ['list', 'cal', 'settings'].forEach(x => { $('#view-' + x).hidden = x !== v; });
    $('#hero').hidden = v === 'settings';
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
    if (v === 'settings') renderSettings();
    window.scrollTo(0, 0);
  }

  // ---------- Start ----------
  async function init() {
    await load();
    C.idbSet('state', state).catch(() => {});
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      try {
        await navigator.serviceWorker.register('sw.js');
        swReg = await navigator.serviceWorker.ready;
        if (state.settings.notify) await registerBackground();
      } catch (e) { console.warn('Service Worker nicht verfügbar', e); }
    }
    render();
    scheduleNext();
    checkReminders();
    setInterval(checkReminders, 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') { render({ keepSettings: view === 'settings' }); checkReminders(); scheduleNext(); }
    });
  }
  init();
})();
