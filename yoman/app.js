// יומן גידולים בקול: דף רגיל, שומר דרך סקריפט Google
{
const SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzmvjvJJ5_qPm18bkyVmxF3caFxSst0SFivFBxc6T0sDjgn_3m3jG-8pbVV03jjFrDYtQ/exec';
const $ = id => document.getElementById(id);
const P = window.CropParse;

let KEY = '';
try {
  const m = location.hash.match(/k=([\w-]+)/);
  if (m) { localStorage.setItem('yoman_key', m[1]); history.replaceState(null, '', location.pathname); }
  KEY = localStorage.getItem('yoman_key') || '';
} catch (e) {}

let me = '', plots = [], rows = [], mazraSel = new Set(), lastRow = null, spokenPick = false, parsed = null, ready = false;

function todayLocal() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function toInput(d) { const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function fromInput(s) { const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
function msg(t, err) { $('msg').textContent = t || ''; $('msg').className = err ? 'err' : ''; }

async function api(body) {
  const r = await fetch(SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ key: KEY }, body)) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.err === 'key' ? 'קוד הגישה לא נכון' : j.err);
  return j;
}

// ---------- plots and mazra ----------
function plotLabel(p) { return p.crop + ' · ' + p.plot + (p.spoken ? '  (' + p.spoken + ')' : ''); }
function fillPlots() {
  const s = $('plot'); const keep = s.value; s.textContent = '';
  const o0 = document.createElement('option'); o0.value = ''; o0.textContent = 'בחר חלקה'; s.append(o0);
  plots.forEach((p, i) => { const o = document.createElement('option'); o.value = i; o.textContent = plotLabel(p); s.append(o); });
  s.value = keep;
}
function mazraFor(pi) {
  const p = plots[pi]; const seen = new Set();
  if (p) for (const r of rows) if (String(r[3] || '').trim() === p.plot) String(r[4] || '').split(/[,\s]+/).forEach(x => { if (/^\d+$/.test(x)) seen.add(+x); });
  return seen;
}
function chip(text, pressed, fn) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = text;
  if (pressed != null) b.setAttribute('aria-pressed', pressed);
  b.onclick = fn; return b;
}
function drawMazra() {
  const pi = $('plot').value, seen = pi === '' ? new Set() : mazraFor(+pi);
  const max = Math.max(5, ...seen, ...mazraSel);
  const box = $('mazra'); box.textContent = '';
  for (let n = 1; n <= max; n++) box.append(chip(n, mazraSel.has(n), () => { mazraSel.has(n) ? mazraSel.delete(n) : mazraSel.add(n); drawMazra(); }));
  box.append(chip('כולם', null, () => { for (let n = 1; n <= max; n++) mazraSel.add(n); drawMazra(); }));
  box.append(chip('בלי', null, () => { mazraSel.clear(); drawMazra(); }));
}

// ---------- learning a spoken name ----------
function updateLearn() {
  const pi = $('plot').value;
  const words = parsed && parsed.plotWords ? parsed.plotWords.join(' ') : '';
  const show = spokenPick && pi !== '' && words && !(plots[+pi].spoken || '').split('/').map(s => s.trim()).includes(words);
  $('learn').hidden = !show;
  if (show) { $('learnText').value = words; $('learnOn').checked = true; }
}

// ---------- fill the form from a sentence ----------
function applyParse(text) {
  if (!text.trim()) return;
  if (isFix(text)) { applyFixText(text); return; }
  const r = P.parse(text, plots, todayLocal());
  parsed = r;
  $('date').value = toInput(r.date);
  mazraSel = new Set(r.mazra);
  $('water').value = r.water ?? '';
  $('fert').value = r.fert ?? '';
  $('spray').value = r.spray;
  $('notes').value = r.notes;
  const pk = $('pickChips'); pk.textContent = '';
  spokenPick = false;
  if (r.candidates.length === 1) { $('plot').value = r.candidates[0]; $('pickBox').hidden = true; msg('בדוק את הפרטים ולחץ שמור.'); }
  else {
    $('plot').value = ''; spokenPick = true;
    r.candidates.forEach(i => pk.append(chip(plots[i].crop + ' · ' + plots[i].plot, null, () => { $('plot').value = i; $('pickBox').hidden = true; onPlot(); })));
    $('pickBox').hidden = !r.candidates.length;
    msg(r.candidates.length ? 'בחר את החלקה ולחץ שמור.' : 'לא זיהיתי חלקה. בחר אותה מהרשימה.', !r.candidates.length);
  }
  if (r.mazraAll && $('plot').value !== '') mazraFor(+$('plot').value).forEach(n => mazraSel.add(n));
  drawMazra(); updateLearn(); check(); showReview();
}
function onPlot() { drawMazra(); updateLearn(); check(); if (!$('review').hidden) renderReview(); }
function check() { $('save').disabled = !(ready && $('plot').value !== '' && fromInput($('date').value)); }

// ---------- a spray said alone joins that day's irrigation row ----------
function mergeTarget() {
  const pi = $('plot').value, d = fromInput($('date').value);
  if (pi === '' || !d || !$('spray').value.trim()) return -1;
  if ($('water').value.trim() || $('fert').value.trim() || mazraSel.size) return -1;
  const ds = P.fmtDate(d), plot = plots[+pi].plot;
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (String(r[1] || '').slice(0, 10) === ds && String(r[3] || '').trim() === plot && String(r[5] || '').trim()) return i;
  }
  return -1;
}

// ---------- review card ----------
function dl(box, pairs) {
  box.textContent = '';
  for (const [k, v, miss] of pairs) {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v; if (miss) dd.className = 'miss';
    box.append(dt, dd);
  }
}
function heDate(d) { return d ? P.fmtDate(d) + (+d === +todayLocal() ? ' (היום)' : '') : ''; }
function renderReview() {
  const pi = $('plot').value, d = fromInput($('date').value);
  const mz = [...mazraSel].sort((a, b) => a - b).join(',');
  const pairs = [
    ['תאריך', heDate(d) || 'חסר', !d],
    ['חלקה', pi === '' ? 'לא זוהתה. בחר למעלה' : plots[+pi].crop + ' · ' + plots[+pi].plot, pi === '']
  ];
  if (mz) pairs.push(['מזרע', mz]);
  if ($('water').value) pairs.push(['מים', $('water').value + ' קוב לדונם']);
  if ($('fert').value) pairs.push(['דשן', $('fert').value + ' יח\'']);
  if ($('spray').value) pairs.push(['ריסוס', $('spray').value]);
  if ($('notes').value) pairs.push(['הערות', $('notes').value]);
  const mi = mergeTarget();
  if (mi >= 0) pairs.push(['יצטרף', 'לשורת ההשקיה של אותו יום (שורה ' + (mi + 2) + ')']);
  dl($('sum'), pairs);
  const rc = $('revChips'); rc.textContent = '';
  let opts = parsed && parsed.candidates.length > 1 && pi === '' ? parsed.candidates : (pi === '' ? plots.map((_, i) => i) : []);
  opts.forEach(i => rc.append(chip(plots[i].crop + ' · ' + plots[i].plot, null, () => { $('plot').value = i; onPlot(); })));
  $('revPick').hidden = !opts.length;
  $('save2').disabled = !(ready && pi !== '' && d);
  $('msg2').textContent = ready ? '' : 'עדיין לא מחובר לטבלה…';
  $('review').hidden = false; $('done').hidden = true;
}
function showReview() { renderReview(); $('review').scrollIntoView({ behavior: 'smooth', block: 'start' }); }

// ---------- corrections: "the irrigation yesterday in X was not done because ..., moved to ..." ----------
const FIX_RE = /לא\s*(בוצע|בוצעה|התבצע|התבצעה|יתבצע|תתבצע|נעשה|נעשתה|יבוצע|תבוצע|השקינו|דישנו|ריססנו)|תיקון|לתקן|תתקן|נדח|לדחות|תדחה|לבטל|בוטל|דחינו|דחיתי|אדחה|נדחה|העבר|עביר|אעביר|נעביר|הזז|להזיז|מזיז|אזיז|נזיז/;
function isFix(t) { return FIX_RE.test(t); }
const DAYW = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const MON = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
function addD(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
// every date said in the sentence, with a past and a future reading
function dateMentions(t, today) {
  const out = [], B = '(?<![\\u05d0-\\u05ea\\d])';
  const add = (re, f) => { for (const m of t.matchAll(re)) { const r = f(m); if (r) out.push(Object.assign({ start: m.index, end: m.index + m[0].length }, r)); } };
  add(/(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,4}))?/g, m => { const y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : today.getFullYear(); const d = new Date(y, +m[2] - 1, +m[1]); return { past: d, fut: d }; });
  add(new RegExp(B + '[בל]?-?(\\d{1,2})\\s*[בל]?(' + MON.join('|') + ')', 'g'), m => { const d = new Date(today.getFullYear(), MON.indexOf(m[2]), +m[1]); return { past: d, fut: d }; });
  add(new RegExp(B + '[בהל]?(?:יום\\s+)(' + DAYW.join('|') + ')(?:\\s+הבא)?', 'g'), m => { const di = DAYW.indexOf(m[1]); const back = (today.getDay() - di + 7) % 7, fwd = (di - today.getDay() + 7) % 7 || 7; return { past: addD(today, -back), fut: addD(today, fwd) }; });
  add(new RegExp(B + '[בהל]?(מחרתיים|מחר|אתמול|שלשום|היום)(?![\\u05d0-\\u05ea])', 'g'), m => { const n = { 'מחרתיים': 2, 'מחר': 1, 'אתמול': -1, 'שלשום': -2, 'היום': 0 }[m[1]]; const d = addD(today, n); return { past: d, fut: d, future: n > 0 }; });
  add(new RegExp(B + '(?:בעוד|עוד)\\s+(\\d+|יומיים|שבוע)\\s*(?:ימים)?', 'g'), m => { const n = m[1] === 'יומיים' ? 2 : m[1] === 'שבוע' ? 7 : +m[1]; const d = addD(today, n); return { past: d, fut: d, future: true }; });
  out.sort((a, b) => a.start - b.start);
  return out.filter((m, i) => !out.some((o, j) => j !== i && o.start <= m.start && o.end >= m.end && (o.end - o.start) > (m.end - m.start)));
}
function parseFix(text) {
  const today = todayLocal();
  const ms = dateMentions(text, today);
  const marked = m => /(נדח\S*|לדחות|דחי\S*|אדחה|\S*עביר\S*|\S*עבר\S*|\S*זיז\S*|הזז\S*|אותה|אותו|אותם|(?:^|\s)ל-?|יתבצע|יבוצע|תתבצע|תבוצע|ייקבע|תאריך\s*חדש|במקום|נעשה|יהיה)\s*$/.test(text.slice(Math.max(0, m.start - 14), m.start));
  let newM = ms.find(marked) || null;
  if (!newM && ms.length > 1) newM = ms[ms.length - 1];
  if (!newM && ms.length === 1 && ms[0].future && !/של\s*$/.test(text.slice(0, ms[0].start))) newM = ms[0];
  const origM = ms.find(m => m !== newM) || null;
  if (origM && origM.future) origM.past = origM.fut;
  // reason: after כי / בגלל / עקב, cut before the new date or a postpone word
  let reason = '';
  const rm = text.match(/(?:כי|בגלל|עקב|מפני\s*ש?)\s+(.+)$/);
  if (rm) {
    reason = rm[1];
    for (const m of ms) { const seg = text.slice(m.start, m.end); const k = reason.indexOf(seg); if (k >= 0) reason = reason.slice(0, k); }
    reason = reason.split(/\s(?=ו?(?:נדח|ייקבע|יתבצע|יבוצע|תאריך|במקום|לכן))/)[0].replace(/[\s,.\-ו]+$/, '').replace(/\s+ל-?$/, '').trim();
  }
  // what the row is: plot, crop, date and kind of work
  let rest = text;
  if (newM) rest = rest.slice(0, newM.start) + ' ' + rest.slice(newM.end);
  if (rm) rest = rest.replace(rm[0], ' ');
  rest = rest.replace(FIX_RE, ' ');
  const p = P.parse(rest, plots, today);
  const origDate = origM ? origM.past : (p.dateSaid ? p.date : null);
  const kind = /השקי|מים|השקנו/.test(text) ? 5 : /דשן|דישון|דישנו/.test(text) ? 6 : /ריסוס|ריסס/.test(text) ? 7 : /זריע|זרענו/.test(text) ? 'sow' : null;
  return { cands: p.candidates, origDate, newDate: newM ? newM.fut : null, reason, kind };
}
function rowText(r) {
  const parts = [String(r[1] || '').slice(0, 10), [r[2], r[3]].filter(x => String(x || '').trim()).join(' · ')];
  if (r[4]) parts.push('מזרע ' + r[4]);
  if (r[5]) parts.push('מים ' + r[5]);
  if (r[6]) parts.push('דשן ' + r[6]);
  if (r[7]) parts.push(r[7]);
  if (r[8]) parts.push(r[8]);
  return parts.filter(Boolean).join(' · ');
}
function findRows(f) {
  const want = f.cands.map(i => plots[i]);
  const same = d => P.fmtDate(d);
  const test = (r, loose) => {
    if (!String(r[1] || '').trim()) return false;
    if (f.origDate && String(r[1]).slice(0, 10) !== same(f.origDate)) return false;
    if (want.length) {
      const pl = String(r[3] || '').trim(), cr = String(r[2] || '').trim();
      if (!want.some(w => w.plot === pl || (loose && !pl && w.crop === cr))) return false;
    }
    if (f.kind === 'sow' && !/זריע/.test(r[8] || '')) return false;
    if (typeof f.kind === 'number' && f.kind === 7 ? !(r[7] || /ריסוס/.test(r[8] || '')) : (typeof f.kind === 'number' && !String(r[f.kind] || '').trim())) return false;
    return true;
  };
  let idx = rows.map((r, i) => i).filter(i => test(rows[i], false));
  if (!idx.length) idx = rows.map((r, i) => i).filter(i => test(rows[i], true));
  if (!idx.length && f.kind) { const k = f.kind; f.kind = null; idx = rows.map((r, i) => i).filter(i => test(rows[i], true)); f.kind = k; }
  return idx.reverse().slice(0, 6);
}
let fixSel = null, fixList = [], lastFix = null;
function openFix(list, reason, newDate, note) {
  fixList = list; fixSel = list.length === 1 ? list[0] : null;
  $('fixReason').value = reason || '';
  $('fixDate').value = newDate ? toInput(newDate) : '';
  $('fixMsg').textContent = note || '';
  drawFixRows();
  $('review').hidden = true; $('done').hidden = true; $('fixCard').hidden = false;
  $('fixCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function drawFixRows() {
  const box = $('fixRows'); box.textContent = '';
  if (!fixList.length) { const p = document.createElement('p'); p.textContent = 'לא מצאתי שורה מתאימה. אפשר ללחוץ על שורה ברשימה למטה.'; box.append(p); }
  fixList.forEach(i => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'rowopt';
    b.textContent = rowText(rows[i]); b.setAttribute('aria-pressed', fixSel === i);
    b.onclick = () => { fixSel = i; drawFixRows(); };
    box.append(b);
  });
  $('fixSave').disabled = !(ready && fixSel != null);
}
function applyFixText(text) {
  const f = parseFix(text);
  const list = findRows(f);
  openFix(list, f.reason, f.newDate, list.length > 1 ? 'מצאתי כמה שורות. בחר את הנכונה.' : '');
}
async function saveFix() {
  if (fixSel == null) return;
  const r = rows[fixSel], sheetRow = fixSel + 2;
  const oldDate = String(r[1] || '').slice(0, 10), oldNotes = String(r[8] || '');
  const nd = fromInput($('fixDate').value), reason = $('fixReason').value.trim();
  const newDate = nd ? P.fmtDate(nd) : '';
  const tag = newDate ? 'הועבר מ-' + oldDate.slice(0, 5) + ' ל-' + newDate.slice(0, 5) : 'לא בוצע ב-' + oldDate.slice(0, 5);
  const note = tag + (reason ? ' כי ' + reason : '') + (me ? ' (' + me + ')' : '');
  const notes = oldNotes ? oldNotes + ' | ' + note : note;
  $('fixSave').disabled = true; $('fixSave').textContent = 'שומר…'; $('fixMsg').textContent = '';
  try {
    await api({ action: 'fix', row: sheetRow, expectPlot: String(r[3] || '').trim(), expectDate: oldDate, date: newDate, notes });
    lastFix = { row: sheetRow, plot: String(r[3] || '').trim(), oldDate, oldNotes, newDate: newDate || oldDate, notes, i: fixSel };
    lastRow = null;
    r[1] = newDate || oldDate; r[8] = notes;
    $('doneTitle').textContent = '✓ התיקון נשמר בטבלה';
    dl($('doneSum'), [['שורה בטבלה', String(sheetRow)], ['חלקה', [r[2], r[3]].filter(Boolean).join(' · ')], ['תאריך', newDate ? oldDate + ' ← ' + newDate : oldDate + ' (לא בוצע)'], ['הערות', notes]]);
    $('fixCard').hidden = true; $('done').hidden = false; drawRecent();
    $('done').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('micState').textContent = 'התיקון נשמר. לחץ דבר לשורה הבאה.';
  } catch (e) {
    $('fixMsg').textContent = e.message === 'changed' ? 'השורה השתנתה בטבלה בינתיים. טוען מחדש, נסה שוב.' : 'התיקון לא נשמר: ' + e.message;
    if (e.message === 'changed') { $('fixCard').hidden = true; load(); }
  }
  $('fixSave').textContent = 'שמור תיקון'; drawFixRows();
}
async function undoFix() {
  const f = lastFix; if (!f) return;
  try {
    const body = { action: 'fix', row: f.row, expectPlot: f.plot, expectDate: f.newDate, date: f.oldDate, notes: f.oldNotes };
    if (f.oldSpray !== undefined) body.spray = f.oldSpray;
    await api(body);
    rows[f.i][1] = f.oldDate; rows[f.i][8] = f.oldNotes; if (f.oldSpray !== undefined) rows[f.i][7] = f.oldSpray; lastFix = null;
    $('done').hidden = true; drawRecent(); $('micState').textContent = 'בוטל, השורה חזרה למה שהייתה.';
  } catch (e) { msg('לא הצלחתי לבטל את התיקון: ' + e.message, true); }
}
$('fixSave').onclick = saveFix;
$('fixCancel').onclick = () => { $('fixCard').hidden = true; };
document.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => { $('fixDate').value = b.dataset.fix ? toInput(addD(todayLocal(), +b.dataset.fix)) : ''; });

// ---------- table ----------
function drawRecent() {
  const tb = document.querySelector('#recent tbody'); tb.textContent = '';
  rows.map((r, i) => i).filter(i => String(rows[i][1] || '').trim()).slice(-6).reverse().forEach(i => {
    const r = rows[i];
    const tr = document.createElement('tr');
    tr.onclick = () => openFix([i], '', null, '');
    [1, 2, 3, 4, 5, 6, 7, 8].forEach(c => { const td = document.createElement('td'); td.textContent = c === 1 ? String(r[c] ?? '').slice(0, 10) : (r[c] ?? ''); tr.append(td); });
    tb.append(tr);
  });
}
async function load() {
  if (!KEY) { msg('חסר קוד גישה. פתח את הדף מהקישור המלא שקיבלת.', true); return; }
  msg('מתחבר לטבלה…');
  try {
    const j = await (await fetch(SCRIPT_URL + '?key=' + encodeURIComponent(KEY))).json();
    if (!j.ok) throw new Error(j.err === 'key' ? 'קוד הגישה לא נכון' : j.err);
    plots = j.plots || []; rows = j.rows || []; me = j.who || '';
    $('mode').hidden = !j.test;
    fillPlots(); drawRecent(); ready = true;
    $('src').textContent = 'מחובר לטבלה' + (j.test ? ' (עותק לבדיקה)' : '') + '. ' + plots.length + ' חלקות ברשימה.';
    msg('');
  } catch (e) { msg('לא הצלחתי להתחבר לטבלה: ' + e.message, true); }
  drawMazra(); check();
}

function monthCell(d) {
  let latest = null;
  for (const r of rows) { const x = P.parseDate(String(r[1] || '').trim()); if (x && (!latest || x > latest)) latest = x; }
  if (!latest) return String(d.getMonth() + 1);
  if (d >= latest && (d.getMonth() !== latest.getMonth() || d.getFullYear() !== latest.getFullYear())) return String(d.getMonth() + 1);
  return '';
}
function num(s) { s = String(s).trim().replace(',', '.'); if (!s) return ''; const n = Number(s); return isNaN(n) ? s : n; }

$('f').addEventListener('submit', async ev => {
  ev.preventDefault();
  const pi = $('plot').value; const d = fromInput($('date').value);
  if (pi === '' || !d) return;
  const p = plots[+pi];
  const row = [monthCell(d), P.fmtDate(d), p.crop, p.plot, [...mazraSel].sort((a, b) => a - b).join(','), num($('water').value), num($('fert').value), $('spray').value.trim(), $('notes').value.trim()];
  $('save').disabled = true; $('save2').disabled = true; $('save2').textContent = 'שומר…'; msg('שומר…');
  const mi = mergeTarget();
  if (mi >= 0) {
    const t = rows[mi], sheetRow = mi + 2, oldDate = String(t[1] || '').slice(0, 10), oldSpray = String(t[7] || ''), oldNotes = String(t[8] || '');
    const spray = oldSpray ? oldSpray + ' + ' + row[7] : row[7];
    const add = [row[8], me && me !== String(t[9] || '') ? 'ריסוס: ' + me : ''].filter(Boolean).join(' ');
    const notes = add ? (oldNotes ? oldNotes + ' | ' + add : add) : oldNotes;
    try {
      await api({ action: 'fix', row: sheetRow, expectPlot: String(t[3] || '').trim(), expectDate: oldDate, date: '', spray, notes });
      lastFix = { row: sheetRow, plot: String(t[3] || '').trim(), oldDate, oldNotes, oldSpray, newDate: oldDate, notes, i: mi };
      lastRow = null; t[7] = spray; t[8] = notes;
      $('doneTitle').textContent = '✓ הריסוס צורף לשורת ההשקיה';
      dl($('doneSum'), [['שורה בטבלה', String(sheetRow)], ['תאריך', oldDate], ['חלקה', p.crop + ' · ' + p.plot], ['מים', String(t[5]) + ' קוב לדונם'], ['ריסוס', spray]].concat(notes ? [['הערות', notes]] : []));
      resetForm(); msg(''); drawRecent();
      $('review').hidden = true; $('done').hidden = false; $('done').scrollIntoView({ behavior: 'smooth', block: 'start' });
      $('micState').textContent = 'נשמר. לחץ דבר לשורה הבאה.';
    } catch (e) {
      const m = e.message === 'changed' ? 'השורה השתנתה בטבלה בינתיים. טוען מחדש, נסה שוב.' : 'הריסוס לא נשמר: ' + e.message;
      msg(m, true); $('msg2').textContent = m; if (e.message === 'changed') load();
    }
    $('save2').textContent = 'שמור בטבלה'; check(); if (!$('review').hidden) $('save2').disabled = $('save').disabled;
    return;
  }
  try {
    const j = await api({ action: 'append', row });
    lastRow = j.row;
    if (!$('learn').hidden && $('learnOn').checked && $('learnText').value.trim()) {
      const val = p.spoken ? p.spoken + ' / ' + $('learnText').value.trim() : $('learnText').value.trim();
      try { await api({ action: 'learn', plotRow: p.row, value: val }); p.spoken = val; fillPlots(); } catch (e) { /* the row itself is saved */ }
    }
    rows.push(row.map(String));
    if (false) $('toastText').textContent = 'נשמר בשורה ' + j.row + ': ' + p.crop + ' · ' + p.plot + ', ' + row[1];
    $('doneTitle').textContent = '✓ נשמר בטבלה'; lastFix = null;
    dl($('doneSum'), [['שורה בטבלה', String(j.row)], ['תאריך', row[1]], ['חלקה', p.crop + ' · ' + p.plot]].concat(row[4] ? [['מזרע', row[4]]] : [], row[5] !== '' ? [['מים', row[5] + ' קוב לדונם']] : [], row[6] !== '' ? [['דשן', row[6] + ' יח\'']] : [], row[7] ? [['ריסוס', row[7]]] : [], row[8] ? [['הערות', row[8]]] : []));
    resetForm(); msg(''); drawRecent();
    $('review').hidden = true; $('done').hidden = false; $('done').scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (navigator.vibrate) try { navigator.vibrate(80); } catch (e) {}
    $('micState').textContent = 'נשמר. לחץ דבר לשורה הבאה.';
  } catch (e) { msg('השורה לא נשמרה: ' + e.message, true); $('msg2').textContent = 'השורה לא נשמרה: ' + e.message; }
  check(); if (!$('review').hidden) $('save2').disabled = $('save').disabled;
});

$('undo').onclick = async () => {
  if (!lastRow) return;
  $('toast').hidden = true;
  try { await api({ action: 'undo', row: lastRow }); rows.pop(); lastRow = null; drawRecent(); msg('השורה נמחקה.'); $('done').hidden = true; $('micState').textContent = 'השורה נמחקה מהטבלה.'; }
  catch (e) { msg('לא הצלחתי למחוק: ' + e.message, true); }
};

function resetForm() {
  $('save2').textContent = 'שמור בטבלה';
  $('said').value = ''; $('water').value = ''; $('fert').value = ''; $('spray').value = ''; $('notes').value = '';
  $('plot').value = ''; mazraSel.clear(); parsed = null; spokenPick = false;
  $('pickBox').hidden = true; $('learn').hidden = true; $('date').value = toInput(todayLocal());
  drawMazra(); check();
}

document.querySelectorAll('[data-days]').forEach(b => b.onclick = () => { const d = todayLocal(); d.setDate(d.getDate() + +b.dataset.days); $('date').value = toInput(d); check(); });
$('plot').onchange = onPlot;
$('date').onchange = () => { check(); if (!$('review').hidden) renderReview(); };
['water', 'fert', 'spray', 'notes'].forEach(id => $(id).addEventListener('input', () => { if (!$('review').hidden) renderReview(); }));
$('save2').onclick = () => $('f').requestSubmit();
$('edit').onclick = () => { $('formBox').open = true; $('formBox').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
$('undo2').onclick = () => { if (lastFix) undoFix(); else $('undo').click(); };
$('fill').onclick = () => applyParse($('said').value);
$('clear').onclick = () => { resetForm(); msg(''); };

// ---------- voice: one tap, Hebrew ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, listening = false, base = '';
function setMic(on, text) { listening = on; $('mic').classList.toggle('on', on); $('mic').lastChild.textContent = on ? ' עצור' : ' דבר'; if (text != null) $('micState').textContent = text; }

$('mic').onclick = () => {
  if (listening && rec) { rec.stop(); return; }
  if (!SR) { $('micState').textContent = 'הדפדפן הזה לא מקליט. פתח את הדף ב-Chrome.'; $('said').focus(); return; }
  base = $('said').value ? $('said').value.trim() + ' ' : '';
  const r = new SR(); rec = r;
  r.lang = 'he-IL'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  let fin = '';
  r.onresult = e => {
    let interim = ''; fin = '';
    for (let i = 0; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) fin += t; else interim += t; }
    $('said').value = base + fin + interim;
    clearTimeout(r._t);
    if (fin && !interim) r._t = setTimeout(() => { if (rec === r) try { r.stop(); } catch (x) {} }, 900);
  };
  r.onerror = e => {
    if (rec !== r) return; rec = null;
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setMic(false, 'אין אישור למיקרופון. אשר את המיקרופון לאתר בהגדרות של Chrome ונסה שוב.');
    else if (e.error === 'no-speech') setMic(false, 'לא שמעתי. לחץ ודבר שוב.');
    else if (e.error === 'network') setMic(false, 'אין חיבור לאינטרנט לזיהוי הדיבור. נסה שוב.');
    else if (e.error !== 'aborted') setMic(false, 'הקליטה נעצרה (' + e.error + '). לחץ ודבר שוב.');
  };
  r.onend = () => { clearTimeout(r._t); if (rec === r) { rec = null; setMic(false, 'בדוק ולחץ "שמור בטבלה".'); if ($('said').value.trim()) applyParse($('said').value); else $('micState').textContent = 'לא נקלט דיבור. לחץ ודבר שוב.'; } };
  try { r.start(); setMic(true, 'מקשיב… דבר עכשיו'); } catch (e) { rec = null; setMic(false, 'לא הצלחתי להתחיל להקליט. לחץ שוב.'); }
};

// typing, or the keyboard's own microphone: fill the form a moment after the words stop
let typeTimer = null;
$('said').addEventListener('input', () => {
  if (listening) return;
  clearTimeout(typeTimer);
  typeTimer = setTimeout(() => { if ($('said').value.trim()) applyParse($('said').value); }, 1500);
});

// ---------- start ----------
$('date').value = toInput(todayLocal());
drawMazra(); check(); load();
}
