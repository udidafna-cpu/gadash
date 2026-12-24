/* Crop log speech parser (Hebrew). Turns one spoken sentence into the
   fields of a row in the crop management table. Plain script: defines
   window.CropParse in the page, module.exports under node for tests. */
(function (root) {
  'use strict';

  const FINALS = { 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' };
  const PREFIX = 'הבלוכמש';

  // Lowercase-ish form used for comparing words.
  function base(t) {
    return String(t).replace(/[םןץףך]/g, c => FINALS[c]);
  }

  // Clean a whole sentence and split it into words.
  function tokenize(s) {
    return String(s || '')
      .replace(/[׳'"״`’‘”“]/g, '')
      .replace(/([א-ת])(\d)/g, '$1 $2')
      .replace(/(\d)([א-ת])/g, '$1 $2')
      .replace(/(\d),(\d)/g, '$1 $2')
      .replace(/[-–—,:;!?()\[\]+]/g, ' ')
      .replace(/(^|\s)\.|\.(\s|$)/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
  }
  function digitize(toks) {
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      let t = toks[i], pre = '';
      if (/^\d/.test(t) || wordNum(t) == null) {
        if (/^[בל]/.test(t) && t.length > 2 && wordNum(t.slice(1)) != null && t.slice(1) !== 'חצי') { pre = t[0]; t = t.slice(1); }
        else { out.push(toks[i]); continue; }
      }
      const n = readNum([t].concat(toks.slice(i + 1)), 0);
      if (!n) { out.push(toks[i]); continue; }
      out.push(pre + String(n.value)); i += n.len - 1;
    }
    return out;
  }

  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 1) return 2;
    const m = a.length, n = b.length;
    let prev = Array.from({ length: n + 1 }, (_, j) => j), pp = prev;
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], pp[j - 2] + 1);
      }
      pp = prev; prev = cur;
    }
    return prev[n];
  }

  function stripPrefix(t) {
    return t.length > 2 && PREFIX.includes(t[0]) ? t.slice(1) : t;
  }

  // Does spoken word a match name word b?
  function wordEq(a, b) {
    a = base(a); b = base(b);
    if (a === b) return true;
    if (/^\d+$/.test(a) || /^\d+$/.test(b)) return false;
    const sa = stripPrefix(a), sb = stripPrefix(b);
    if (sa === b || a === sb || sa === sb) return true;
    // plural / singular: עגבניה ~ עגבניות
    const stem = x => x.replace(/(ות|ים|ה|ת)$/, '');
    if (a.length >= 4 && b.length >= 4 && stem(sa) === stem(sb)) return true;
    if (a.length >= 4 && b.length >= 4 && lev(sa, sb) <= 1) return true;
    return false;
  }

  // ---------- numbers ----------
  const UNITS = {
    'אחד': 1, 'אחת': 1, 'שתיימ': 2, 'שתימ': 2, 'שניימ': 2, 'שתי': 2,
    'שלוש': 3, 'שלושה': 3, 'שלש': 3, 'ארבע': 4, 'ארבעה': 4, 'חמש': 5, 'חמישה': 5,
    'שש': 6, 'שישה': 6, 'שבע': 7, 'שבעה': 7, 'שמונה': 8, 'תשע': 9, 'תשעה': 9,
    'עשר': 10, 'עשרה': 10
  };
  const TENS = {
    'עשרימ': 20, 'שלושימ': 30, 'ארבעימ': 40, 'חמישימ': 50, 'שישימ': 60,
    'שבעימ': 70, 'שמונימ': 80, 'תשעימ': 90, 'מאה': 100, 'מאתיימ': 200
  };

  function wordNum(t) {
    let b = base(t);
    if (b in UNITS) return UNITS[b];
    if (b in TENS) return TENS[b];
    if (b === 'חצי') return 0.5;
    return null;
  }

  // Read a number starting at token i. Returns {value, len} or null.
  function readNum(toks, i) {
    const t = toks[i];
    if (t == null) return null;
    let value = null, len = 1;
    if (/^\d+(\.\d+)?$/.test(t)) value = parseFloat(t);
    else value = wordNum(t);
    if (value == null) return null;
    // "חמש עשרה" -> 15
    if (value < 10 && toks[i + 1] && /^(עשרה|עשר)$/.test(toks[i + 1])) { value += 10; len++; }
    // "עשרים וחמש" -> 25
    if (value >= 20 && value % 10 === 0 && toks[i + len] && toks[i + len][0] === 'ו') {
      const w = wordNum(toks[i + len].slice(1));
      if (w != null && w < 10) { value += w; len++; }
    }
    // "וחצי"
    if (toks[i + len] && base(toks[i + len]) === 'וחצי') { value += 0.5; len++; }
    return { value, len };
  }

  // ---------- dates ----------
  const MONTHS = ['ינואר', 'פברואר', 'מרצ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  const DAYS = ['ראשונ', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

  function monthOf(t) {
    let b = base(t);
    for (const c of [b, stripPrefix(b)]) {
      const k = c === 'מרס' ? 'מרצ' : c;
      const i = MONTHS.indexOf(k);
      if (i >= 0) return i;
    }
    return -1;
  }

  function addDays(d, n) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }

  function fixYear(day, month, year, today) {
    if (year != null) { if (year < 100) year += 2000; return new Date(year, month, day); }
    let d = new Date(today.getFullYear(), month, day);
    if (d > addDays(today, 1)) d = new Date(today.getFullYear() - 1, month, day);
    return d;
  }

  // Finds a date in the words, marks them used. Returns Date or null.
  function findDate(raw, toks, used, today) {
    // dd/mm or dd/mm/yy (dots only with three parts)
    let m = raw.match(/(^|[^\d])(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?!\d)/) ||
            raw.match(/(^|[^\d])(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?!\d)/);
    if (m) {
      const d = +m[2], mo = +m[3] - 1, y = m[4] ? +m[4] : null;
      if (d >= 1 && d <= 31 && mo >= 0 && mo < 12) return { date: fixYear(d, mo, y, today), raw: m[0] };
    }
    for (let i = 0; i < toks.length; i++) {
      if (used[i]) continue;
      const b = base(toks[i]), sb = stripPrefix(b);
      if (b === 'היומ') { used[i] = 1; return { date: today }; }
      if (b === 'אתמול' || sb === 'אתמול') { used[i] = 1; return { date: addDays(today, -1) }; }
      if (b === 'שלשומ' || sb === 'שלשומ') { used[i] = 1; return { date: addDays(today, -2) }; }
      if (b === 'לפני') {
        if (base(toks[i + 1] || '') === 'יומיימ') { used[i] = used[i + 1] = 1; return { date: addDays(today, -2) }; }
        const n = readNum(toks, i + 1);
        if (n && /^ימימ$|^יומ$/.test(base(toks[i + 1 + n.len] || ''))) {
          for (let k = i; k <= i + 1 + n.len; k++) used[k] = 1;
          return { date: addDays(today, -n.value) };
        }
      }
      if (sb === 'יומ' || b === 'יומ') {
        const w = base(toks[i + 1] || '');
        const di = DAYS.indexOf(w);
        if (di >= 0) {
          used[i] = used[i + 1] = 1;
          let back = (today.getDay() - di + 7) % 7;
          return { date: addDays(today, -back) };
        }
      }
      // "15 בדצמבר", "15 לדצמבר", "15 דצמבר"
      const n = readNum(toks, i);
      if (n && n.value >= 1 && n.value <= 31 && Number.isInteger(n.value)) {
        const mi = monthOf(toks[i + n.len] || '');
        if (mi >= 0) {
          for (let k = i; k <= i + n.len; k++) used[k] = 1;
          return { date: fixYear(n.value, mi, null, today) };
        }
      }
      // "תאריך 15 12"
      if (b === 'תאריכ') {
        const a = readNum(toks, i + 1), c = a && readNum(toks, i + 1 + a.len);
        if (a && c && a.value <= 31 && c.value <= 12) {
          for (let k = i; k < i + 1 + a.len + c.len; k++) used[k] = 1;
          return { date: fixYear(a.value, c.value - 1, null, today) };
        }
      }
    }
    return null;
  }

  // ---------- plots ----------
  function splitNames(s) {
    return String(s || '').split(/[\/|;]/).map(x => x.trim()).filter(Boolean);
  }

  function namesOf(p) {
    const out = [];
    for (const n of splitNames(p.spoken)) out.push(n);
    const plotT = tokenize(p.plot), cropT = tokenize(p.crop);
    if (plotT.some(t => /[א-ת]/.test(t))) out.push(p.plot);
    if (cropT.length && plotT.length) out.push(p.crop + ' ' + p.plot);
    return out;
  }

  // Match one name against the words; returns matched indices or null.
  function matchName(nameToks, toks, used) {
    const idx = [];
    for (const nt of nameToks) {
      let found = -1;
      for (let i = 0; i < toks.length; i++) {
        if (used[i] || idx.includes(i)) continue;
        if (base(nt) === base(toks[i]) || wordEq(toks[i], nt)) { found = i; break; }
      }
      if (found < 0) return null;
      idx.push(found);
    }
    const span = Math.max(...idx) - Math.min(...idx) + 1;
    if (span > nameToks.length + 2) return null;
    return idx;
  }

  const GENERIC = /^[בלה]?חלק(ה|ות)$/;
  function findPlot(toks, used, plots) {
    toks.forEach((t, i) => { if (!used[i] && GENERIC.test(base(t))) used[i] = 2; });
    let best = [], bestScore = 0, bestIdx = null;
    plots.forEach((p, pi) => {
      for (const name of namesOf(p)) {
        const nt = tokenize(name);
        if (!nt.length) continue;
        const idx = matchName(nt, toks, used);
        if (!idx) continue;
        const exact = nt.filter((w, k) => base(w) === base(toks[idx[k]]) || base(w) === stripPrefix(base(toks[idx[k]]))).length;
        const score = exact * 1000 + nt.length * 100 + name.length;
        if (score > bestScore) { bestScore = score; best = [pi]; bestIdx = idx; }
        else if (score === bestScore && !best.includes(pi)) best.push(pi);
      }
    });
    if (best.length) {
      bestIdx.forEach(i => (used[i] = 1));
      return { candidates: best, exact: best.length === 1, words: bestIdx.map(i => toks[i]) };
    }
    // Partial: any word of a plot's names (not a number, not a stopword).
    const hits = new Map();
    const usedHere = new Set();
    const add = (pi, i) => { if (!hits.has(pi)) hits.set(pi, new Set()); hits.get(pi).add(i); };
    plots.forEach((p, pi) => {
      for (const name of namesOf(p)) {
        for (const nt of tokenize(name)) {
          if (/^\d+$/.test(nt) || nt.length < 3) continue;
          for (let i = 0; i < toks.length; i++) {
            if (used[i]) continue;
            if (wordEq(toks[i], nt)) { add(pi, i); usedHere.add(i); }
          }
        }
      }
    });
    if (!hits.size) return { candidates: [], exact: false, words: [] };
    const max = Math.max(...[...hits.values()].map(v => v.size));
    const cands = [...hits].filter(([, v]) => v.size === max).map(([k]) => k);
    usedHere.forEach(i => (used[i] = 1));
    return { candidates: cands, exact: false, words: [...usedHere].sort((a, b) => a - b).map(i => toks[i]) };
  }

  // ---------- fields ----------
  const KW = {
    mazra: /^(מזרע|מזרעימ|מזרעות|מגופ|מגופימ)$/,
    water: /^(מימ|השקיה|השקינו|השקיתי)$/,
    fert: /^(דשנ|דישונ|דשנימ|דישנו|דישנתי)$/,
    spray: /^(ריסוס|ריסוסימ|ריססנו|ריססתי|ריסס)$/,
    note: /^(הערה|הערות)$/,
    waterUnit: /^(קוב|קובימ|מק|מעוק)$/,
    fertUnit: /^(יחידות|יחידה|יח)$/
  };
  const STOP = new Set(['תרשומ', 'רשומ', 'תכניס', 'הכנס', 'תוסיפ', 'הוספ', 'שורה', 'של', 'עמ', 'את', 'גמ', 'על', 'ב', 'ל', 'ה', 'ו', 'יש',
    'היה', 'שמנו', 'נתנו', 'עשינו', 'בחלקה', 'חלקה', 'גידול', 'כמות', 'בערכ', 'וגמ', 'לדונמ', 'דונמ', 'לדונמ', 'פר', 'אז', 'אה', 'אממ', 'כנ', 'טוב', 'בסדר',
    'תודה', 'זהו', 'כל', 'קיבל', 'קיבלו', 'קיבלה', 'היומ']);

  function kwOf(t) {
    const b = base(t);
    for (const k in KW) { if (KW[k].test(b)) return k; }
    if (b[0] === 'ו' && b.length > 2) {
      const s = b.slice(1);
      for (const k in KW) { if (KW[k].test(s)) return k; }
    }
    return null;
  }

  function parse(text, plots, today, opts) {
    today = today || new Date();
    today = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    let raw = String(text || '');
    const res = { date: today, dateSaid: false, candidates: [], plotExact: false, plotWords: [], mazra: [], mazraAll: false,
      water: null, fert: null, spray: '', notes: '', leftover: [] };
    let toks = digitize(tokenize(raw));
    let used = toks.map(() => 0);

    const d = findDate(raw, toks, used, today);
    if (d) {
      res.date = d.date; res.dateSaid = true;
      if (d.raw) { raw = raw.replace(d.raw, ' '); toks = digitize(tokenize(raw)); used = toks.map(() => 0); }
    }
    const p = findPlot(toks, used, plots || []);
    res.candidates = p.candidates; res.plotExact = p.exact; res.plotWords = p.words;

    let mode = null; const spray = [], notes = [];
    let pending = null; // {value, end}
    for (let i = 0; i < toks.length; i++) {
      if (used[i]) continue;
      const t = toks[i], b = base(t);
      const k = kwOf(t);
      if (k === 'waterUnit' || k === 'fertUnit') {
        const f = k === 'waterUnit' ? 'water' : 'fert';
        if (pending && pending.end === i && res[f] == null) { res[f] = pending.value; pending.taken = true; }
        if (mode === 'water' || mode === 'fert') mode = null;
        continue;
      }
      if (k === 'mazra' || k === 'water' || k === 'fert' || k === 'spray' || k === 'note') {
        // "15 מים", "2 דשן"
        if ((k === 'water' || k === 'fert') && pending && pending.end === i && !pending.taken && res[k] == null) {
          const next = readNum(toks, i + 1);
          if (!next) { res[k] = pending.value; pending.taken = true; mode = null; continue; }
        }
        if (k === 'mazra' && base(toks[i - 1] || '') === 'כל') { res.mazraAll = true; mode = null; continue; }
        mode = k; continue;
      }
      if (b === 'כל' && /^(המזרעימ|המזרע|המזרעות|המגופימ)$/.test(base(toks[i + 1] || ''))) { res.mazraAll = true; i++; mode = null; continue; }

      if (mode === 'spray' || mode === 'note') {
        // a later "מים 15" etc. is caught above; everything else is text
        (mode === 'spray' ? spray : notes).push(t);
        continue;
      }
      const n = readNum(toks, i);
      if (n) {
        const nk = kwOf(toks[i + n.len] || '');
        if (mode === 'mazra' && res.mazra.length && /^(waterUnit|fertUnit)$/.test(nk || '')) mode = null;
        if (mode === 'mazra') {
          if (!res.mazra.includes(n.value)) res.mazra.push(n.value);
          i += n.len - 1; continue;
        }
        if (mode === 'water' && res.water == null) { res.water = n.value; i += n.len - 1; mode = null; continue; }
        if (mode === 'fert' && res.fert == null) { res.fert = n.value; i += n.len - 1; mode = null; continue; }
        if (pending && !pending.taken) res.leftover.push(String(pending.value));
        pending = { value: n.value, end: i + n.len };
        i += n.len - 1; continue;
      }
      if (mode === 'mazra') {
        if (b === 'עד' && res.mazra.length) {
          const to = readNum(toks, i + 1);
          if (to) {
            const from = res.mazra[res.mazra.length - 1];
            for (let v = from + 1; v <= to.value; v++) if (!res.mazra.includes(v)) res.mazra.push(v);
            i += to.len; continue;
          }
        }
        if (b === 'ו' || b === 'גמ') continue;
        mode = null;
      }
      if (STOP.has(b) || STOP.has(stripPrefix(b))) continue;
      notes.push(t);
    }
    if (pending && !pending.taken) {
      // a lone number with no keyword: most often the water amount
      if (res.water == null && !res.leftover.length) res.water = pending.value;
      else res.leftover.push(String(pending.value));
    }
    res.mazra.sort((a, b) => a - b);
    res.spray = spray.join(' ');
    res.notes = notes.join(' ');
    if (res.leftover.length) res.notes = (res.notes + ' ' + res.leftover.join(' ')).trim();
    return res;
  }

  // dd/mm/yyyy, the way the table writes dates
  function fmtDate(d) {
    const p = n => String(n).padStart(2, '0');
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
  }
  function parseDate(s) {
    const m = String(s || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
  }

  const api = { parse, tokenize, fmtDate, parseDate, readNum, wordEq };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CropParse = api;
})(typeof window !== 'undefined' ? window : this);
