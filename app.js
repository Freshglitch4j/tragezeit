/* Tragezeit – Schienen-Tragezeit tracken. Alle Daten bleiben im localStorage dieses Geräts. */
'use strict';
const APP_VERSION = '1.0.3';
const KEY = 'tragezeit.v1';
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
const $ = sel => document.querySelector(sel);
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

/* ---------- Zustand ---------- */
function defaults() {
  return { v: 1, goalH: 22, theme: 'system', total: 14, interval: 7, appt: '', since: null, aligners: [], pauses: [] };
}
let S = null;
function load() {
  try { const raw = localStorage.getItem(KEY); return raw ? Object.assign(defaults(), JSON.parse(raw)) : null; } catch (e) { return null; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Speichern hat nicht funktioniert.'); }
}
function snapshot() { return JSON.stringify(S); }

/* ---------- Zeit-Helfer ---------- */
const pad = n => String(n).padStart(2, '0');
const dayStart = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const nextDay = ds => { const d = new Date(ds); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); };
const daysBetween = (a, b) => Math.round((dayStart(b) - dayStart(a)) / DAY);
const clock = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dshort = t => { const d = new Date(t); return WD[d.getDay()] + ' ' + pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.'; };
const dlong = t => { const d = new Date(t); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
const isoDate = t => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
function parseDT(date, time) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || ''); const n = /^(\d{1,2}):(\d{2})$/.exec(time || '');
  if (!m || !n) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], +n[1], +n[2]).getTime();
}
function hm(ms) { const m = Math.max(0, Math.round(ms / MIN)); return Math.floor(m / 60) + ':' + pad(m % 60); }
function dur(ms) { const m = Math.max(0, Math.round(ms / MIN)); return m < 60 ? m + ' min' : hm(ms) + ' h'; }
function timer(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return h ? h + ':' + pad(m) + ':' + pad(s % 60) : m + ':' + pad(s % 60);
}

/* ---------- Berechnungen ---------- */
const openPause = () => S.pauses.find(p => p.e == null) || null;
function merged(now) {
  const iv = S.pauses.map(p => [p.s, p.e == null ? now : p.e]).filter(x => x[1] > x[0]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const x of iv) { const l = out[out.length - 1]; if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else out.push(x.slice()); }
  return out;
}
function outIn(a, b, now, mg) {
  let sum = 0; const end = Math.min(b, now);
  for (const [s, e] of mg || merged(now)) { const x = Math.max(s, a), y = Math.min(e, end); if (y > x) sum += y - x; }
  return sum;
}
function dayStats(ds, now, mg) {
  const de = nextDay(ds), len = de - ds;
  const started = S.since != null && S.since > ds;
  const from = started ? S.since : ds;
  const out = outIn(from, de, now, mg);
  return { ds, de, len, out, wear: de - from - out, done: now >= de, partial: started, budget: len - S.goalH * HOUR,
    pauses: S.pauses.filter(p => p.s < de && (p.e == null ? now : p.e) > ds).sort((a, b) => a.s - b.s) };
}
function trackedDays(now) {
  if (S.since == null) return [];
  const mg = merged(now), days = [];
  for (let ds = dayStart(S.since); ds <= dayStart(now); ds = nextDay(ds)) days.push(dayStats(ds, now, mg));
  return days;
}
const aligners = () => S.aligners.slice().sort((a, b) => a.at - b.at);
const current = () => { const a = aligners(); return a[a.length - 1] || null; };
function sinceIn(now) {
  const ended = S.pauses.filter(p => p.e != null && p.e <= now).sort((a, b) => b.e - a.e)[0];
  const cands = [ended && ended.e, S.since].filter(x => x != null && x <= now);
  return cands.length ? Math.max(...cands) : null;
}
const wearClass = (d) => d.wear >= S.goalH * HOUR ? '' : d.wear >= (S.goalH - 1) * HOUR ? 'warn' : 'neg';

/* ---------- Aktionen ---------- */
let undoSnap = null;
function toggle(force) {
  const now = Date.now(), p = openPause();
  if (force === 'raus' && p) { toast('Schiene ist schon draußen, seit ' + clock(p.s) + '.'); return; }
  if (force === 'rein' && !p) { toast('Schiene ist schon drin.'); return; }
  undoSnap = snapshot();
  if (p) {
    p.e = now;
    if (now - p.s < 10000) { S.pauses.splice(S.pauses.indexOf(p), 1); save(); render(); toast('Schiene drin.'); return; }
    save(); render(); toast('Schiene drin · ' + dur(now - p.s) + ' draußen', true);
  } else {
    S.pauses.push({ s: now, e: null });
    save(); render(); toast('Schiene raus um ' + clock(now), true);
  }
  if (!force && navigator.vibrate) navigator.vibrate(25);
}
function undo() { if (!undoSnap) return; S = JSON.parse(undoSnap); undoSnap = null; save(); render(); toast('Rückgängig gemacht.'); }

/* ---------- Toast ---------- */
let toastT = null;
function toast(msg, withUndo) {
  const el = $('#toast');
  el.innerHTML = '';
  const span = document.createElement('span'); span.textContent = msg; el.appendChild(span);
  if (withUndo) { const b = document.createElement('button'); b.textContent = 'Rückgängig'; b.onclick = () => { el.classList.remove('show'); undo(); }; el.appendChild(b); }
  el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), withUndo ? 5000 : 2600);
}

/* ---------- Bottom-Sheet ---------- */
let sheetOpen = false;
function openSheet(html, mount) {
  const root = $('#sheet-root');
  root.innerHTML = '<div class="backdrop"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>' + html + '</div>';
  root.querySelector('.backdrop').onclick = closeSheet;
  $('#toast').classList.remove('show');
  sheetOpen = true; history.pushState({ sheet: 1 }, '');
  if (mount) mount(root.querySelector('.sheet'));
}
function closeSheet(fromPop) {
  if (!sheetOpen) return;
  $('#sheet-root').innerHTML = ''; sheetOpen = false;
  if (fromPop !== true && history.state && history.state.sheet) history.back();
}
window.addEventListener('popstate', () => { if (sheetOpen) closeSheet(true); });

/* ---------- Icons ---------- */
const IC = {
  out: '<svg viewBox="0 0 24 24"><path d="M12 19V5"/><path d="m6 11 6-6 6 6"/></svg>',
  in: '<svg viewBox="0 0 24 24"><path d="M12 5v14"/><path d="m6 13 6 6 6-6"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>'
};

/* ---------- Ansichten ---------- */
function route() { const h = location.hash.replace(/^#\/?/, ''); return ['verlauf', 'einstellungen'].includes(h) ? h : 'heute'; }
function render() {
  if (!S) { document.body.classList.add('no-tabs'); renderSetup(); return; }
  document.body.classList.remove('no-tabs');
  const r = route();
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('on', a.dataset.tab === r));
  if (r === 'verlauf') renderHistory(); else if (r === 'einstellungen') renderSettings(); else renderToday();
}

function ringSVG(frac) {
  const C = 2 * Math.PI * 42, f = Math.max(0, Math.min(1, frac));
  return '<svg viewBox="0 0 96 96" aria-hidden="true"><circle class="bg" cx="48" cy="48" r="42"/><circle class="fg" cx="48" cy="48" r="42" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + (C * (1 - f)).toFixed(1) + '"/></svg>';
}

function heroHTML(now) {
  const p = openPause(), td = dayStats(dayStart(now), now);
  const left = td.budget - td.out, over = left < 0;
  const ring = '<div class="ring' + (over ? ' over' : '') + '" id="ring">' + ringSVG(td.budget > 0 ? left / td.budget : 0) +
    '<div class="mid"><b id="rv">' + (over ? '+' + Math.round(-left / MIN) : Math.round(left / MIN)) + '</b><span>' + (over ? 'min drüber' : 'min Puffer') + '</span></div></div>';
  if (p) {
    const long = now - p.s > 90 * MIN;
    return '<section class="hero out"><small>Schiene draußen</small><div class="hero-row"><div><div class="hero-total" id="hv">' + timer(now - p.s) + '</div>' +
      '<div class="hero-sub">seit <b>' + clock(p.s) + '</b>' + (dayStart(p.s) !== dayStart(now) ? ' (' + dshort(p.s) + ')' : '') + '</div>' +
      (long ? '<span class="flag">Schon über 1,5 Stunden</span>' : '') + '</div>' + ring + '</div>' +
      '<button class="bigbtn" id="toggle">' + IC.in + 'Schiene rein</button></section>';
  }
  const si = sinceIn(now);
  return '<section class="hero"><small>Schiene drin</small><div class="hero-row"><div><div class="hero-total" id="hv">' + (si ? hm(now - si) : '–') + '</div>' +
    '<button class="hero-sub" id="sinceBtn">' + (si ? 'Stunden am Stück, seit <b>' + clock(si) + '</b>' + (dayStart(si) !== dayStart(now) ? ' (' + dshort(si) + ')' : '') : 'Seit wann drin?') + '</button></div>' + ring + '</div>' +
    '<button class="bigbtn" id="toggle">' + IC.out + 'Schiene raus</button></section>';
}

function daybarHTML(d, now) {
  const len = d.len, pct = t => ((t - d.ds) / len * 100).toFixed(2);
  let segs = '';
  for (const p of d.pauses) {
    const s = Math.max(p.s, d.ds), e = Math.min(p.e == null ? now : p.e, d.de);
    segs += '<i class="p" style="left:' + pct(s) + '%;width:' + ((e - s) / len * 100).toFixed(2) + '%"></i>';
  }
  const fut = !d.done ? '<i class="fut" style="left:' + pct(now) + '%"></i><i class="now" style="left:' + pct(now) + '%"></i>' : '';
  return '<div class="daybar">' + fut + segs + '</div><div class="dayticks"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>';
}

function pauseRows(d, now) {
  if (!d.pauses.length) return '<p class="none">Noch keine Pause.</p>';
  return d.pauses.map(p => {
    const e = p.e == null ? now : p.e, cross = dayStart(p.s) !== d.ds ? ' (' + dshort(p.s) + ')' : '';
    return '<button class="lrow" data-pause="' + S.pauses.indexOf(p) + '"><span class="dot' + (p.e == null ? ' run' : '') + '"></span><span class="grow">' +
      clock(p.s) + cross + ' – ' + (p.e == null ? 'läuft' : clock(p.e)) + '</span><span class="r">' + dur(e - p.s) + '</span></button>';
  }).join('');
}

function alignerCardHTML(now) {
  const cur = current();
  if (!cur) return '';
  const day = Math.floor((now - cur.at) / DAY) + 1, plan = cur.at + S.interval * DAY, inDays = daysBetween(now, plan);
  let next;
  if (cur.nr >= S.total) next = 'Letzte Schiene der Serie';
  else if (inDays > 1) next = 'Wechsel ' + dshort(plan) + ', in ' + inDays + ' Tagen';
  else if (inDays === 1) next = 'Wechsel morgen, ' + dshort(plan);
  else if (inDays === 0) next = 'Wechsel heute';
  else next = 'Wechsel war für ' + dshort(plan) + ' geplant';
  let dots = '';
  for (let i = 1; i <= S.total; i++) dots += '<i class="' + (i < cur.nr ? 'd' : i === cur.nr ? 'c' : '') + '"></i>';
  let appt = '';
  if (S.appt) {
    const t = parseDT(S.appt, '12:00'), n = t ? daysBetween(now, t) : -1;
    if (n >= 0) appt = '<div class="appt"><span>Nächster Termin</span><b>' + (n === 0 ? 'heute' : n === 1 ? 'morgen' : 'in ' + n + ' Tagen') + ' · ' + dshort(t) + '</b></div>';
  }
  return '<section class="card pad"><h2>Schiene<small>Tag ' + day + ' von ' + S.interval + '</small></h2>' +
    '<div class="big2">' + cur.nr + ' <span>von ' + S.total + '</span></div><div class="sub">' + next + '</div>' +
    '<div class="dots">' + dots + '</div><button class="btn ghost block" id="changeBtn">Schiene gewechselt</button>' + appt + '</section>';
}

function renderToday() {
  const now = Date.now(), td = dayStats(dayStart(now), now);
  const cls = td.wear >= S.goalH * HOUR ? 'pos' : td.wear >= (S.goalH - 1) * HOUR ? 'warn' : 'neg';
  $('#view').innerHTML =
    '<header class="titlebar"><h1>Tragezeit</h1></header>' + heroHTML(now) +
    '<section class="card"><div style="padding:16px 16px 0"><h2>Heute<small>' + dshort(now) + '</small></h2>' + daybarHTML(td, now) +
    '<div class="kv"><div><span>Draußen</span><b>' + hm(td.out) + '</b></div><div><span>Tragezeit</span><b class="' + cls + '">' + hm(td.wear) + '</b></div>' +
    '<div><span>Pausen</span><b>' + td.pauses.length + '</b></div></div></div><div style="height:12px"></div>' +
    pauseRows(td, now) + '<button class="linkbtn" id="addPause">' + IC.plus + 'Pause nachtragen</button></section>' +
    alignerCardHTML(now);
  $('#toggle').onclick = () => toggle();
  const sb = $('#sinceBtn'); if (sb) sb.onclick = sinceSheet;
  $('#addPause').onclick = () => pauseSheet(null, dayStart(now));
  document.querySelectorAll('[data-pause]').forEach(b => b.onclick = () => pauseSheet(+b.dataset.pause));
  const cb = $('#changeBtn'); if (cb) cb.onclick = changeSheet;
}

/* Sekündliche Aktualisierung von Timer und Ring */
let lastMinute = -1;
function tick() {
  if (!S || document.hidden || sheetOpen || route() !== 'heute') return;
  const now = Date.now(), minute = Math.floor(now / MIN);
  if (minute !== lastMinute) { lastMinute = minute; render(); return; }
  const p = openPause(), hv = $('#hv');
  if (p && hv) hv.textContent = timer(now - p.s);
}

/* ---------- Verlauf ---------- */
function avg(list) { return list.length ? list.reduce((a, d) => a + d.wear, 0) / list.length : null; }
function renderHistory() {
  const now = Date.now(), days = trackedDays(now);
  const full = days.filter(d => d.done && !d.partial);
  const last7 = full.slice(-7), last30 = full.slice(-30);
  const hit = last30.filter(d => d.wear >= S.goalH * HOUR).length;
  const a7 = avg(last7), a30 = avg(last30);
  const lo = Math.max(0, Math.floor(S.goalH) - 4) * HOUR;
  const scale = (ms, len) => Math.max(0, Math.min(100, (ms - lo) / (len - lo) * 100));
  const goalPct = scale(S.goalH * HOUR, DAY).toFixed(2);
  const rows = days.slice(-30).reverse().map(d => {
    const today = !d.done, w = scale(d.wear, d.len);
    const c = today || d.partial ? 'part' : wearClass(d);
    return '<button class="drow" data-day="' + d.ds + '"><span class="dl' + (today ? ' today' : '') + '">' + (today ? 'Heute' : dshort(d.ds)) + '</span>' +
      '<span class="bar"><i class="' + c + '" style="width:' + w.toFixed(2) + '%"></i><u style="left:' + goalPct + '%"></u></span>' +
      '<span class="dv">' + hm(d.wear) + '</span></button>';
  }).join('');
  const al = aligners();
  const arow = al.slice().reverse().map((a, i, arr) => {
    const next = arr[i - 1], end = next ? next.at : now;
    const ds = full.filter(d => d.ds + d.len / 2 >= a.at && d.ds + d.len / 2 < end);
    const av = avg(ds);
    return '<tr><td>' + a.nr + '</td><td>' + dshort(a.at) + '</td><td class="n">' + Math.max(1, Math.round((end - a.at) / DAY)) + '</td><td class="n">' + (av == null ? '–' : hm(av) + ' h') + '</td></tr>';
  }).join('');
  $('#view').innerHTML = '<header class="titlebar"><h1>Verlauf</h1></header>' +
    '<div class="tiles"><div class="tile"><span>Ø 7 Tage</span><b>' + (a7 == null ? '–' : hm(a7)) + '</b></div>' +
    '<div class="tile"><span>Ø 30 Tage</span><b>' + (a30 == null ? '–' : hm(a30)) + '</b></div>' +
    '<div class="tile"><span>Ziel erreicht</span><b>' + (last30.length ? hit + '/' + last30.length : '–') + '</b></div></div>' +
    '<section class="card"><div class="lhead"><h2>Tage<small>Ziel ' + fmtGoal(S.goalH) + ' h · Skala ' + Math.round(lo / HOUR) + '–24 h</small></h2></div>' + (rows || '<p class="none">Noch keine Daten.</p>') +
    '<div class="legend"><span><i style="background:var(--pos)"></i>Ziel erreicht</span><span><i style="background:var(--warn)"></i>bis 1 h darunter</span><span><i style="background:var(--neg)"></i>mehr als 1 h darunter</span></div></section>' +
    (arow ? '<section class="card"><div class="lhead"><h2>Schienen</h2></div><table class="tbl"><thead><tr><th>Nr.</th><th>Ab</th><th class="n">Tage</th><th class="n">Ø Tragezeit</th></tr></thead><tbody>' + arow + '</tbody></table></section>' : '');
  document.querySelectorAll('[data-day]').forEach(b => b.onclick = () => daySheet(+b.dataset.day));
}
const fmtGoal = g => String(g).replace('.', ',');

function daySheet(ds) {
  const now = Date.now(), d = dayStats(ds, now);
  openSheet('<h3>' + dshort(ds) + (d.partial ? ' <small class="muted">(ab ' + clock(S.since) + ')</small>' : '') + '</h3>' + daybarHTML(d, now) +
    '<div class="kv" style="margin-bottom:12px"><div><span>Draußen</span><b>' + hm(d.out) + '</b></div><div><span>Tragezeit</span><b>' + hm(d.wear) + '</b></div><div><span>Pausen</span><b>' + d.pauses.length + '</b></div></div>' +
    '<div style="margin:0 -16px">' + pauseRows(d, now) + '<button class="linkbtn" id="dAdd">' + IC.plus + 'Pause nachtragen</button></div>',
  el => {
    el.querySelector('#dAdd').onclick = () => { closeSheet(); setTimeout(() => pauseSheet(null, ds), 50); };
    el.querySelectorAll('[data-pause]').forEach(b => b.onclick = () => { const i = +b.dataset.pause; closeSheet(); setTimeout(() => pauseSheet(i), 50); });
  });
}

/* ---------- Zeitfeld ohne Android-Uhrdialog ---------- */
function timeField(id, val, placeholder) {
  return '<div class="tf"><button type="button" class="tfb" data-tf="' + id + '" data-d="-5" aria-label="5 Minuten früher">−5</button>' +
    '<input type="text" inputmode="numeric" autocomplete="off" maxlength="5" id="' + id + '" value="' + (val || '') + '" placeholder="' + (placeholder || 'hh:mm') + '">' +
    '<button type="button" class="tfb" data-tf="' + id + '" data-d="5" aria-label="5 Minuten später">+5</button></div>';
}
function normTime(v) {
  const d = String(v || '').replace(/\D/g, '').slice(0, 4);
  if (!d) return '';
  const h = d.length <= 2 ? +d : +d.slice(0, -2), m = d.length <= 2 ? 0 : +d.slice(-2);
  return h > 23 || m > 59 ? null : pad(h) + ':' + pad(m);
}
const readTime = inp => normTime(inp.value);
function setTime(inp, mins) { const t = ((mins % 1440) + 1440) % 1440; inp.value = pad(Math.floor(t / 60)) + ':' + pad(t % 60); }
const toMins = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
function bindTimeFields(el, onChange) {
  const changed = () => { if (onChange) onChange(); };
  el.querySelectorAll('.tf input').forEach(inp => {
    // Beim ersten Tippen nach dem Antippen wird die alte Zeit ersetzt
    inp.addEventListener('focus', () => { inp.dataset.fresh = '1'; setTimeout(() => inp.select(), 0); });
    inp.addEventListener('beforeinput', e => {
      if (inp.dataset.fresh === '1' && e.inputType && e.inputType.startsWith('insert')) inp.value = '';
      inp.dataset.fresh = '0';
    });
    inp.addEventListener('input', () => {
      const d = inp.value.replace(/\D/g, '').slice(-4);
      inp.value = d.length >= 3 ? d.slice(0, -2) + ':' + d.slice(-2) : d;
      changed();
    });
    inp.addEventListener('blur', () => { const n = normTime(inp.value); if (n) inp.value = n; changed(); });
  });
  el.querySelectorAll('.tfb').forEach(b => b.onclick = () => {
    const inp = el.querySelector('#' + b.dataset.tf), n = normTime(inp.value) || clock(Date.now());
    const t = toMins(n), d = +b.dataset.d;
    setTime(inp, d > 0 ? Math.floor(t / 5) * 5 + 5 : Math.ceil(t / 5) * 5 - 5);
    changed();
  });
}

/* ---------- Pause bearbeiten / nachtragen ---------- */
function pauseSheet(idx, ds) {
  const now = Date.now(), p = idx == null ? null : S.pauses[idx];
  const running = p && p.e == null;
  const base = p ? p.s : (dayStart(now) === ds ? now - 30 * MIN : ds + 12 * HOUR);
  let selDay = dayStart(base);
  const endVal = p && p.e != null ? clock(p.e) : running ? '' : clock(Math.min(now, base + 30 * MIN));
  const today = dayStart(now), yday = dayStart(today - HOUR);
  const dayChips = () => {
    const list = [[today, 'Heute'], [yday, 'Gestern']];
    if (selDay !== today && selDay !== yday) list.push([selDay, dshort(selDay)]);
    return list.map(([d, l]) => '<button type="button" class="chip' + (d === selDay ? ' on' : '') + '" data-pday="' + d + '">' + l + '</button>').join('') +
      '<span class="chip datechip">Anderer Tag<input type="date" id="pDate" max="' + isoDate(now) + '" value="' + isoDate(selDay) + '" aria-label="Anderer Tag"></span>';
  };
  openSheet('<h3>' + (p ? 'Pause bearbeiten' : 'Pause nachtragen') + '</h3>' +
    '<div class="field"><span>Tag</span><div class="chips" id="pDays">' + dayChips() + '</div></div>' +
    '<div class="field"><span>Raus um</span>' + timeField('pFrom', clock(base)) + '</div>' +
    '<div class="field"><span>Rein um</span>' + timeField('pTo', endVal, running ? 'läuft noch' : 'hh:mm') + '</div>' +
    '<div class="field"><span>Oder Dauer wählen</span><div class="chips">' + [5, 10, 15, 20, 30, 45, 60].map(m => '<button type="button" class="chip" data-dur="' + m + '">' + m + ' min</button>').join('') + '</div></div>' +
    '<p class="psum" id="pSum"></p>' +
    '<div class="sheet-actions"><button class="btn block" id="pSave">Speichern</button>' +
    (p ? '<button class="btn danger block" id="pDel">Pause löschen</button>' : '') + '</div>',
  el => {
    const from = el.querySelector('#pFrom'), to = el.querySelector('#pTo'), sum = el.querySelector('#pSum');
    const calc = () => {
      const f = readTime(from), t = readTime(to);
      if (!f) return { err: 'Bitte „Raus um“ eintragen.' };
      const s = parseDT(isoDate(selDay), f);
      let e = null;
      if (t) {
        e = parseDT(isoDate(selDay), t);
        if (e <= s) {
          if (s - e < 12 * HOUR) return { err: '„Rein um“ liegt vor „Raus um“.' };
          e += DAY;
        }
      } else if (t === null) return { err: '„Rein um“ ist keine gültige Uhrzeit.' };
      else if (!running) return { err: 'Bitte „Rein um“ eintragen.' };
      const lim = Date.now() + MIN;
      if (s > lim || (e != null && e > lim)) return { err: 'Die Zeit liegt in der Zukunft.' };
      if (e == null && S.pauses.some(q => q !== p && q.e == null)) return { err: 'Es läuft schon eine andere Pause.' };
      return { s, e };
    };
    const update = () => {
      const r = calc();
      sum.classList.toggle('bad', !!r.err);
      sum.textContent = r.err ? r.err : dshort(r.s) + ' · ' + clock(r.s) + ' – ' + (r.e == null ? 'läuft' : clock(r.e)) + ' · ' + dur((r.e == null ? Date.now() : r.e) - r.s);
    };
    const bindDays = () => {
      el.querySelectorAll('[data-pday]').forEach(b => b.onclick = () => { selDay = +b.dataset.pday; el.querySelector('#pDays').innerHTML = dayChips(); bindDays(); update(); });
      el.querySelector('#pDate').onchange = ev => { const v = parseDT(ev.target.value, '12:00'); if (v != null) { selDay = dayStart(v); el.querySelector('#pDays').innerHTML = dayChips(); bindDays(); update(); } };
    };
    bindDays();
    bindTimeFields(el, update);
    el.querySelectorAll('[data-dur]').forEach(b => b.onclick = () => {
      const f = readTime(from); if (!f) { from.focus(); return; }
      setTime(to, toMins(f) + +b.dataset.dur); update();
    });
    update();
    el.querySelector('#pSave').onclick = () => {
      const r = calc(); if (r.err) { update(); return; }
      undoSnap = snapshot();
      if (p) { p.s = r.s; p.e = r.e; } else S.pauses.push({ s: r.s, e: r.e });
      S.pauses.sort((a, b) => a.s - b.s);
      if (S.since != null && r.s < S.since) S.since = r.s;
      save(); closeSheet(); render(); toast(p ? 'Pause geändert.' : 'Pause nachgetragen.', true);
    };
    const del = el.querySelector('#pDel');
    if (del) del.onclick = () => { undoSnap = snapshot(); S.pauses.splice(S.pauses.indexOf(p), 1); save(); closeSheet(); render(); toast('Pause gelöscht.', true); };
  });
}

/* ---------- Seit wann ist die Schiene drin? ---------- */
function sinceSheet() {
  const now = Date.now(), si = sinceIn(now) || now;
  const lastEnd = Math.max(0, ...S.pauses.filter(p => p.e != null).map(p => p.e));
  openSheet('<h3>Schiene drin seit</h3>' +
    '<div class="row2"><label class="field"><span>Datum</span><input type="date" id="iDate" value="' + isoDate(si) + '" max="' + isoDate(now) + '"></label>' +
    '<div class="field"><span>Uhrzeit</span>' + timeField('iTime', clock(si)) + '</div></div>' +
    '<p class="ferr" id="iErr" hidden></p><div class="sheet-actions"><button class="btn block" id="iSave">Speichern</button></div>',
  el => {
    bindTimeFields(el);
    const err = m => { const e = el.querySelector('#iErr'); e.textContent = m; e.hidden = false; };
    el.querySelector('#iSave').onclick = () => {
      const t = parseDT(el.querySelector('#iDate').value, readTime(el.querySelector('#iTime')));
      if (t == null) return err('Bitte Datum und Uhrzeit angeben.');
      if (t > now + MIN) return err('Die Zeit liegt in der Zukunft.');
      if (t < lastEnd) return err('Nach dieser Zeit ist schon eine Pause eingetragen. Ändere stattdessen diese Pause.');
      if (t > si) return err('Für eine spätere Zeit bitte eine Pause nachtragen.');
      undoSnap = snapshot();
      S.since = t;
      save(); closeSheet(); render(); toast('Gespeichert.', true);
    };
  });
}

/* ---------- Schienenwechsel ---------- */
function changeSheet(editCurrent) {
  const cur = current(), edit = editCurrent === true && cur;
  const nr = edit ? cur.nr : cur ? (cur.nr >= S.total ? 1 : cur.nr + 1) : 1;
  const t = edit ? cur.at : Date.now();
  const newSeries = !edit && cur && cur.nr >= S.total;
  openSheet('<h3>' + (edit ? 'Aktuelle Schiene' : 'Schiene gewechselt') + '</h3>' +
    (newSeries ? '<p class="txt">Neue Serie, zum Beispiel die Feinschliff-Schienen.</p>' : '') +
    '<div class="row2"><label class="field"><span>Schiene Nr.</span><input type="number" inputmode="numeric" id="cNr" min="1" max="99" value="' + nr + '"></label>' +
    '<label class="field"><span>Schienen in der Serie</span><input type="number" inputmode="numeric" id="cTot" min="1" max="99" value="' + S.total + '"></label></div>' +
    '<div class="row2"><label class="field"><span>Eingesetzt am</span><input type="date" id="cDate" value="' + isoDate(t) + '"></label>' +
    '<div class="field"><span>Uhrzeit</span>' + timeField('cTime', clock(t)) + '</div></div>' +
    '<p class="ferr" id="cErr" hidden></p><div class="sheet-actions"><button class="btn block" id="cSave">Speichern</button>' +
    (edit && S.aligners.length > 1 ? '<button class="btn danger block" id="cDel">Letzten Wechsel löschen</button>' : '') + '</div>',
  el => {
    bindTimeFields(el);
    const err = m => { const e = el.querySelector('#cErr'); e.textContent = m; e.hidden = false; };
    el.querySelector('#cSave').onclick = () => {
      const n = parseInt(el.querySelector('#cNr').value, 10), tot = parseInt(el.querySelector('#cTot').value, 10);
      const at = parseDT(el.querySelector('#cDate').value, readTime(el.querySelector('#cTime')));
      if (!(n >= 1) || !(tot >= 1)) return err('Bitte Nummer und Anzahl angeben.');
      if (n > tot) return err('Die Nummer ist größer als die Anzahl der Schienen.');
      if (at == null) return err('Bitte Datum und Uhrzeit angeben.');
      if (at > Date.now() + MIN) return err('Der Zeitpunkt liegt in der Zukunft.');
      undoSnap = snapshot();
      if (edit) { cur.nr = n; cur.at = at; } else S.aligners.push({ nr: n, at });
      S.total = tot;
      save(); closeSheet(); render(); toast(edit ? 'Gespeichert.' : 'Schiene ' + n + ' ist drin.', true);
    };
    const del = el.querySelector('#cDel');
    if (del) del.onclick = () => { undoSnap = snapshot(); S.aligners.splice(S.aligners.indexOf(cur), 1); save(); closeSheet(); render(); toast('Wechsel gelöscht.', true); };
  });
}

/* ---------- Einstellungen ---------- */
function stepper(id, val) { return '<div class="step"><button data-step="' + id + '" data-d="-1" aria-label="weniger">−</button><b id="' + id + '">' + val + '</b><button data-step="' + id + '" data-d="1" aria-label="mehr">+</button></div>'; }
function renderSettings() {
  const cur = current();
  $('#view').innerHTML = '<header class="titlebar"><h1>Einstellungen</h1></header>' +
    '<section class="card"><div class="srow"><span class="lbl">Tagesziel</span>' + stepper('sGoal', fmtGoal(S.goalH) + ' h') + '</div></section>' +
    '<section class="card"><div class="lhead"><h2>Schienen</h2></div>' +
    '<button class="srow lrow" id="sCur" style="border-top:0"><span class="lbl">Aktuelle Schiene<small>' + (cur ? 'Nr. ' + cur.nr + ' seit ' + dshort(cur.at) + ' ' + clock(cur.at) : 'keine') + '</small></span><span class="r">Ändern</span></button>' +
    '<div class="srow"><span class="lbl">Schienen in der Serie</span>' + stepper('sTot', S.total) + '</div>' +
    '<div class="srow"><span class="lbl">Wechsel alle</span>' + stepper('sInt', S.interval + ' Tage') + '</div>' +
    '<div class="srow"><span class="lbl">Nächster Termin</span><input type="date" class="datain" id="sAppt" value="' + (S.appt || '') + '"></div></section>' +
    '<section class="card"><div class="lhead"><h2>Darstellung</h2></div><div class="segwrap"><div class="seg" id="sTheme">' +
    [['system', 'System'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([k, l]) => '<button data-t="' + k + '" class="' + (S.theme === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div></div></section>' +
    '<section class="card"><div class="lhead"><h2>Daten</h2></div>' +
    '<button class="lrow" id="sCsv"><span class="grow">Export für Excel</span><span class="r">CSV</span></button>' +
    '<button class="lrow" id="sBak"><span class="grow">Sicherung speichern</span><span class="r">JSON</span></button>' +
    '<button class="lrow" id="sRes"><span class="grow">Sicherung laden</span></button>' +
    '<button class="lrow" id="sDel" style="color:var(--neg)"><span class="grow">Alle Daten löschen</span></button>' +
    '<input type="file" id="sFile" accept="application/json,.json" hidden></section>' +
    '<p class="version">Tragezeit · Version ' + APP_VERSION + '</p>';

  document.querySelectorAll('[data-step]').forEach(b => b.onclick = () => {
    const d = +b.dataset.d;
    if (b.dataset.step === 'sGoal') S.goalH = Math.min(24, Math.max(16, S.goalH + d * 0.5));
    if (b.dataset.step === 'sTot') S.total = Math.min(99, Math.max(Math.max(1, current() ? current().nr : 1), S.total + d));
    if (b.dataset.step === 'sInt') S.interval = Math.min(30, Math.max(1, S.interval + d));
    save(); renderSettings();
  });
  $('#sCur').onclick = () => changeSheet(true);
  $('#sAppt').onchange = e => { S.appt = e.target.value || ''; save(); toast('Termin gespeichert.'); };
  document.querySelectorAll('#sTheme button').forEach(b => b.onclick = () => { S.theme = b.dataset.t; save(); applyTheme(); renderSettings(); });
  $('#sCsv').onclick = exportCSV;
  $('#sBak').onclick = exportBackup;
  $('#sRes').onclick = () => $('#sFile').click();
  $('#sFile').onchange = importBackup;
  $('#sDel').onclick = () => openSheet('<h3>Alle Daten löschen?</h3><p class="txt">Pausen, Schienenwechsel und Einstellungen werden von diesem Gerät entfernt. Speichere vorher eine Sicherung, wenn du sie behalten willst.</p>' +
    '<div class="sheet-actions"><button class="btn danger block" id="xYes">Endgültig löschen</button><button class="btn ghost block" id="xNo">Abbrechen</button></div>', el => {
    el.querySelector('#xNo').onclick = closeSheet;
    el.querySelector('#xYes').onclick = () => { try { localStorage.removeItem(KEY); } catch (e) { } S = null; closeSheet(); location.hash = ''; render(); };
  });
}
function applyTheme() {
  let t = S ? S.theme : 'system';
  if (t === 'system') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
  document.querySelectorAll('meta[name=theme-color]').forEach(m => m.content = t === 'dark' ? '#0B1120' : '#F3F4F6');
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function exportCSV() {
  const now = Date.now(), days = trackedDays(now).filter(d => d.done), al = aligners();
  const num = (x, k) => x.toFixed(k).replace('.', ',');
  const lines = ['Datum;Tragezeit (h);Draußen (min);Pausen;Schiene;Ziel erreicht'];
  for (const d of days) {
    const a = al.filter(x => x.at <= d.ds + d.len / 2).pop();
    lines.push([dlong(d.ds), num(d.wear / HOUR, 2), Math.round(d.out / MIN), d.pauses.length, a ? a.nr : '', d.wear >= S.goalH * HOUR ? 'ja' : 'nein'].join(';'));
  }
  download('tragezeit-' + isoDate(now) + '.csv', '\ufeff' + lines.join('\r\n'), 'text/csv;charset=utf-8');
}
function exportBackup() {
  download('tragezeit-sicherung-' + isoDate(Date.now()) + '.json', JSON.stringify({ app: 'tragezeit', format: 1, version: APP_VERSION, erstellt: new Date().toISOString(), daten: S }, null, 1), 'application/json');
}
function importBackup(ev) {
  const f = ev.target.files && ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  f.text().then(txt => {
    const j = JSON.parse(txt);
    if (!j || j.app !== 'tragezeit' || !j.daten || !Array.isArray(j.daten.pauses)) throw new Error();
    openSheet('<h3>Sicherung laden?</h3><p class="txt">Sicherung vom ' + dlong(Date.parse(j.erstellt)) + ' mit ' + j.daten.pauses.length + ' Pausen. Die aktuellen Daten auf diesem Gerät werden ersetzt.</p>' +
      '<div class="sheet-actions"><button class="btn block" id="iYes">Laden</button><button class="btn ghost block" id="iNo">Abbrechen</button></div>', el => {
      el.querySelector('#iNo').onclick = closeSheet;
      el.querySelector('#iYes').onclick = () => { S = Object.assign(defaults(), j.daten); save(); applyTheme(); closeSheet(); render(); toast('Sicherung geladen.'); };
    });
  }).catch(() => toast('Diese Datei ist keine Tragezeit-Sicherung.'));
}

/* ---------- Einrichtung beim ersten Start ---------- */
function readSetupHash() {
  const m = /^#setup=([A-Za-z0-9_-]+)$/.exec(location.hash);
  if (!m) return null;
  try { return JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { return null; }
}
function renderSetup() {
  const pre = readSetupHash() || {};
  const cur = pre.cur || {}, now = Date.now();
  const at = cur.at ? Date.parse(cur.at) : now;
  $('#view').innerHTML = '<div class="welcome"><img src="icon-192.png" alt=""><h1>Tragezeit</h1><p>Kurz einrichten, dann kann es losgehen.</p></div>' +
    '<section class="card pad">' +
    '<div class="row2"><label class="field"><span>Aktuelle Schiene Nr.</span><input type="number" inputmode="numeric" id="uNr" min="1" value="' + (cur.nr || 1) + '"></label>' +
    '<label class="field"><span>Schienen in der Serie</span><input type="number" inputmode="numeric" id="uTot" min="1" value="' + (pre.total || 14) + '"></label></div>' +
    '<div class="row2"><label class="field"><span>Eingesetzt am</span><input type="date" id="uDate" value="' + isoDate(at) + '"></label>' +
    '<div class="field"><span>Uhrzeit</span>' + timeField('uTime', clock(at)) + '</div></div>' +
    '<div class="row2"><label class="field"><span>Wechsel alle (Tage)</span><input type="number" inputmode="numeric" id="uInt" min="1" value="' + (pre.interval || 7) + '"></label>' +
    '<label class="field"><span>Tagesziel (Stunden)</span><input type="number" inputmode="decimal" id="uGoal" min="16" max="24" step="0.5" value="' + (pre.goalH || 22) + '"></label></div>' +
    '<div class="row2"><label class="field"><span>Ohne Pause drin seit</span><input type="date" id="uInDate" value="' + isoDate(at) + '"></label>' +
    '<div class="field"><span>Uhrzeit</span>' + timeField('uInTime', clock(at)) + '</div></div>' +
    '<label class="field"><span>Nächster Termin (optional)</span><input type="date" id="uAppt" value="' + (pre.appt || '') + '"></label>' +
    '<p class="ferr" id="uErr" hidden></p><button class="btn block" id="uGo">Los geht’s</button></section>';
  bindTimeFields($('#view'));
  $('#uGo').onclick = () => {
    const err = m => { const e = $('#uErr'); e.textContent = m; e.hidden = false; };
    const nr = parseInt($('#uNr').value, 10), tot = parseInt($('#uTot').value, 10), iv = parseInt($('#uInt').value, 10);
    const goal = Math.round(parseFloat(String($('#uGoal').value).replace(',', '.')) * 2) / 2;
    const t = parseDT($('#uDate').value, readTime($('#uTime')));
    if (!(nr >= 1 && tot >= nr)) return err('Bitte Schienennummer und Anzahl prüfen.');
    if (!(iv >= 1)) return err('Bitte das Wechselintervall angeben.');
    if (!(goal >= 16 && goal <= 24)) return err('Das Tagesziel sollte zwischen 16 und 24 Stunden liegen.');
    if (t == null || t > Date.now() + MIN) return err('Bitte ein gültiges Datum für die aktuelle Schiene angeben.');
    const inSince = parseDT($('#uInDate').value, readTime($('#uInTime')));
    if (inSince == null || inSince > Date.now() + MIN) return err('Bitte angeben, seit wann die Schiene ohne Pause drin ist.');
    S = defaults();
    Object.assign(S, { goalH: goal, total: tot, interval: iv, appt: $('#uAppt').value || '', since: inSince });
    const hist = Array.isArray(pre.hist) ? pre.hist.filter(h => Array.isArray(h) && h[0] < nr).map(h => ({ nr: +h[0], at: Date.parse(h[1]) })).filter(h => h.at < t) : [];
    S.aligners = hist.concat([{ nr, at: t }]);
    save(); history.replaceState(null, '', location.pathname); render(); toast('Eingerichtet.');
  };
}

/* ---------- Start ---------- */
function start() {
  S = load();
  applyTheme();
  const params = new URLSearchParams(location.search), a = params.get('a');
  if (a) history.replaceState(null, '', location.pathname + location.hash);
  render();
  if (S && (a === 'raus' || a === 'rein')) toggle(a);
  window.addEventListener('hashchange', () => { if (sheetOpen) closeSheet(true); render(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !sheetOpen) render(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  setInterval(tick, 1000);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then(reg => {
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => { }); });
    }).catch(() => { });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;
      if (!sheetOpen) location.reload();
      else document.addEventListener('click', function once() { if (!sheetOpen) { document.removeEventListener('click', once, true); location.reload(); } }, true);
    });
  }
}
start();
