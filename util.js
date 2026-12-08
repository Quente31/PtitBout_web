/* P'tit Bout — utilitaires (dates, formats, DOM) */
(function () {
  const PB = (window.PB = window.PB || {});

  function uuid() {
    if (window.crypto && crypto.randomUUID) {
      try { return crypto.randomUUID(); } catch (e) { /* contexte non sécurisé */ }
    }
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  const MIN = 60000, HOUR = 3600000, DAY = 86400000;
  const pad = (n) => String(n).padStart(2, '0');
  const ts = (v) => (v == null ? null : typeof v === 'number' ? v : new Date(v).getTime());
  const iso = (t) => new Date(t).toISOString();

  function startOfDay(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function addDays(t, n) { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); }
  function dayKey(t) { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function fromDayKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getTime(); }

  function hm(t) { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  function dur(ms, opts) {
    if (ms == null || isNaN(ms)) return '—';
    const neg = ms < 0; ms = Math.abs(ms);
    const totalMin = Math.round(ms / MIN);
    const h = Math.floor(totalMin / 60), m = totalMin % 60;
    let s;
    if (h === 0) s = `${m} min`;
    else if (opts && opts.short) s = `${h}h${pad(m)}`;
    else s = m ? `${h} h ${pad(m)}` : `${h} h`;
    return (neg ? '-' : '') + s;
  }
  const DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  const DAYS_LONG = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  function dateLabel(t, withYear) {
    const d = new Date(t);
    const today = startOfDay(Date.now());
    const sd = startOfDay(t);
    if (sd === today) return "Aujourd'hui";
    if (sd === addDays(today, -1)) return 'Hier';
    if (sd === addDays(today, 1)) return 'Demain';
    return `${DAYS_LONG[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${withYear ? ' ' + d.getFullYear() : ''}`;
  }
  function shortDate(t) { const d = new Date(t); return `${DAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`; }
  function ago(t, now) {
    const ms = (now || Date.now()) - t;
    if (ms < MIN) return "à l'instant";
    return 'il y a ' + dur(ms);
  }
  function ageLabel(birthKey, now) {
    if (!birthKey) return '';
    const b = new Date(fromDayKey(birthKey)), n = new Date(now || Date.now());
    let months = (n.getFullYear() - b.getFullYear()) * 12 + (n.getMonth() - b.getMonth());
    let anchor = new Date(b); anchor.setMonth(b.getMonth() + months);
    if (anchor > n) { months--; anchor = new Date(b); anchor.setMonth(b.getMonth() + months); }
    const days = Math.floor((startOfDay(n) - startOfDay(anchor)) / DAY);
    const weeks = Math.floor((startOfDay(n) - startOfDay(b)) / DAY / 7);
    if (months < 1) return `${weeks} sem. ${days % 7} j`;
    if (months < 24) return `${months} mois${days ? ' ' + days + ' j' : ''}`;
    return `${Math.floor(months / 12)} ans ${months % 12} mois`;
  }
  // valeur pour <input type="datetime-local">
  function toLocalInput(t) { const d = new Date(t); return `${dayKey(t)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  function fromLocalInput(s) { if (!s) return null; const t = new Date(s).getTime(); return isNaN(t) ? null : t; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }
  function median(a) { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function sum(a) { return a.reduce((x, y) => x + (Number(y) || 0), 0); }
  function round(n, d) { const p = Math.pow(10, d || 0); return Math.round(n * p) / p; }
  function fmtNum(n, d) { return n == null || isNaN(n) ? '—' : round(n, d == null ? 1 : d).toLocaleString('fr-BE'); }
  function debounce(fn, ms) { let t; return function () { clearTimeout(t); const a = arguments; t = setTimeout(() => fn.apply(null, a), ms); }; }

  PB.u = { uuid, MIN, HOUR, DAY, pad, ts, iso, startOfDay, addDays, dayKey, fromDayKey, hm, dur, dateLabel, shortDate, ago, ageLabel,
    toLocalInput, fromLocalInput, esc, $, $$, median, sum, round, fmtNum, debounce, DAYS, DAYS_LONG, MONTHS };
})();
