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

let plots = [], rows = [], mazraSel = new Set(), lastRow = null, spokenPick = false, parsed = null, ready = false;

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
  drawMazra(); updateLearn(); check();
}
function onPlot() { drawMazra(); updateLearn(); check(); }
function check() { $('save').disabled = !(ready && $('plot').value !== '' && fromInput($('date').value)); }

// ---------- table ----------
function drawRecent() {
  const tb = document.querySelector('#recent tbody'); tb.textContent = '';
  rows.slice(-6).reverse().forEach(r => {
    const tr = document.createElement('tr');
    [1, 2, 3, 4, 5, 6, 7, 8].forEach(c => { const td = document.createElement('td'); td.textContent = r[c] ?? ''; tr.append(td); });
    tb.append(tr);
  });
}
async function load() {
  if (!KEY) { msg('חסר קוד גישה. פתח את הדף מהקישור המלא שקיבלת.', true); return; }
  msg('מתחבר לטבלה…');
  try {
    const j = await (await fetch(SCRIPT_URL + '?key=' + encodeURIComponent(KEY))).json();
    if (!j.ok) throw new Error(j.err === 'key' ? 'קוד הגישה לא נכון' : j.err);
    plots = j.plots || []; rows = j.rows || [];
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
  $('save').disabled = true; msg('שומר…');
  try {
    const j = await api({ action: 'append', row });
    lastRow = j.row;
    if (!$('learn').hidden && $('learnOn').checked && $('learnText').value.trim()) {
      const val = p.spoken ? p.spoken + ' / ' + $('learnText').value.trim() : $('learnText').value.trim();
      try { await api({ action: 'learn', plotRow: p.row, value: val }); p.spoken = val; fillPlots(); } catch (e) { /* the row itself is saved */ }
    }
    rows.push(row.map(String));
    $('toastText').textContent = 'נשמר בשורה ' + j.row + ': ' + p.crop + ' · ' + p.plot + ', ' + row[1];
    $('toast').hidden = false; setTimeout(() => { $('toast').hidden = true; }, 12000);
    resetForm(); msg(''); drawRecent();
  } catch (e) { msg('השורה לא נשמרה: ' + e.message, true); }
  check();
});

$('undo').onclick = async () => {
  if (!lastRow) return;
  $('toast').hidden = true;
  try { await api({ action: 'undo', row: lastRow }); rows.pop(); lastRow = null; drawRecent(); msg('השורה נמחקה.'); }
  catch (e) { msg('לא הצלחתי למחוק: ' + e.message, true); }
};

function resetForm() {
  $('said').value = ''; $('water').value = ''; $('fert').value = ''; $('spray').value = ''; $('notes').value = '';
  $('plot').value = ''; mazraSel.clear(); parsed = null; spokenPick = false;
  $('pickBox').hidden = true; $('learn').hidden = true; $('date').value = toInput(todayLocal());
  drawMazra(); check();
}

document.querySelectorAll('[data-days]').forEach(b => b.onclick = () => { const d = todayLocal(); d.setDate(d.getDate() + +b.dataset.days); $('date').value = toInput(d); check(); });
$('plot').onchange = onPlot;
$('date').onchange = check;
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
  };
  r.onerror = e => {
    if (rec !== r) return; rec = null;
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setMic(false, 'אין אישור למיקרופון. אשר את המיקרופון לאתר בהגדרות של Chrome ונסה שוב.');
    else if (e.error === 'no-speech') setMic(false, 'לא שמעתי. לחץ ודבר שוב.');
    else if (e.error === 'network') setMic(false, 'אין חיבור לאינטרנט לזיהוי הדיבור. נסה שוב.');
    else if (e.error !== 'aborted') setMic(false, 'הקליטה נעצרה (' + e.error + '). לחץ ודבר שוב.');
  };
  r.onend = () => { if (rec === r) { rec = null; setMic(false, 'בדוק את הטופס למטה ולחץ שמור.'); applyParse($('said').value); } };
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
