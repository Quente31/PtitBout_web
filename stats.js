/* P'tit Bout — calculs (récaps, fenêtres d'éveil, stocks, checklist) */
(function () {
  const PB = (window.PB = window.PB || {});
  const u = PB.u;
  const S = () => PB.store;

  // ---------- intervalles ----------
  function union(iv) {
    const s = iv.filter((x) => x[1] > x[0]).sort((a, b) => a[0] - b[0]);
    const out = [];
    s.forEach((x) => { const l = out[out.length - 1]; if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else out.push([x[0], x[1]]); });
    return out;
  }
  function subtract(a, b) {
    let res = union(a);
    union(b).forEach(([bs, be]) => {
      const next = [];
      res.forEach(([s, e]) => {
        if (be <= s || bs >= e) next.push([s, e]);
        else { if (bs > s) next.push([s, bs]); if (be < e) next.push([be, e]); }
      });
      res = next;
    });
    return res;
  }
  const total = (iv) => iv.reduce((t, x) => t + (x[1] - x[0]), 0);
  const clip = (iv, from, to) => iv.map(([s, e]) => [Math.max(s, from), Math.min(e, to)]).filter((x) => x[1] > x[0]);
  const span = (e, now) => [u.ts(e.start_at), e.end_at ? u.ts(e.end_at) : now || Date.now()];

  function minutesOf(hhmm) { const [h, m] = (hhmm || '0:0').split(':').map(Number); return h * 60 + (m || 0); }
  function sleepKindFor(t) {
    const d = new Date(t), m = d.getHours() * 60 + d.getMinutes();
    const nf = minutesOf(S().setting('nightFrom')), df = minutesOf(S().setting('dayFrom'));
    return m >= nf || m < df ? 'night' : 'nap';
  }
  const kindOf = (e) => e.data.kind || sleepKindFor(u.ts(e.start_at));

  // ---------- Nuit du jour D (coucher le soir de D → réveil le matin de D+1) ----------
  function night(dayStart, evs) {
    const now = Date.now();
    evs = evs || S().events();
    const from = dayStart + 12 * u.HOUR, to = dayStart + 36 * u.HOUR;
    const segs = evs.filter((e) => e.type === 'sleep' && kindOf(e) === 'night' && u.ts(e.start_at) >= from && u.ts(e.start_at) < to)
      .sort((a, b) => u.ts(a.start_at) - u.ts(b.start_at));
    if (!segs.length) return null;
    const bed = u.ts(segs[0].start_at);
    const last = segs[segs.length - 1];
    const wake = last.end_at ? Math.max.apply(null, segs.map((e) => (e.end_at ? u.ts(e.end_at) : 0))) : null;
    const end = wake || now;
    const wakings = evs.filter((e) => e.type === 'night_waking' && u.ts(e.start_at) >= bed - 5 * u.MIN && u.ts(e.start_at) <= end)
      .sort((a, b) => u.ts(a.start_at) - u.ts(b.start_at));
    const sleepIv = segs.map((e) => span(e, now));
    const wakeIv = wakings.map((e) => span(e, now));
    // un réveil = une entrée "réveil nocturne" OU une coupure entre deux segments de nuit
    const gaps = [];
    for (let i = 1; i < segs.length; i++) {
      const prevEnd = segs[i - 1].end_at ? u.ts(segs[i - 1].end_at) : null;
      if (prevEnd && u.ts(segs[i].start_at) > prevEnd) gaps.push([prevEnd, u.ts(segs[i].start_at)]);
    }
    const awake = union(wakeIv.concat(gaps));
    const net = total(subtract(sleepIv, awake));
    const wakeCount = wakings.length + gaps.filter((g) => !wakeIv.some((w) => w[0] < g[1] && w[1] > g[0])).length;
    return { bed, wake, inProgress: !wake, segs, wakings, net, inBed: end - bed, awakeTotal: total(clip(awake, bed, end)), wakeCount };
  }

  // ---------- Résumé d'une journée calendaire ----------
  function day(dayStart) {
    const now = Date.now();
    const dayEnd = u.addDays(dayStart, 1);
    const evs = S().events((e) => u.ts(e.start_at) < dayEnd && (e.end_at ? u.ts(e.end_at) : now) >= dayStart - 36 * u.HOUR);
    const inDay = (e) => u.ts(e.start_at) >= dayStart && u.ts(e.start_at) < dayEnd;
    const sleeps = evs.filter((e) => e.type === 'sleep');
    const wakes = evs.filter((e) => e.type === 'night_waking');
    const sleepIv = subtract(sleeps.map((e) => span(e, now)), wakes.map((e) => span(e, now)));
    const naps = sleeps.filter((e) => inDay(e) && kindOf(e) === 'nap');
    const bottles = evs.filter((e) => inDay(e) && e.type === 'bottle');
    const breasts = evs.filter((e) => inDay(e) && e.type === 'breast');
    const diapers = evs.filter((e) => inDay(e) && e.type === 'diaper');
    const ml = (f) => u.sum(bottles.filter(f).map((e) => Number(e.data.amount_ml) || 0));
    return {
      dayStart,
      sleepTotal: total(clip(sleepIv, dayStart, Math.min(dayEnd, now))),
      napCount: naps.length,
      napTotal: total(clip(naps.map((e) => span(e, now)), dayStart, dayEnd)),
      nightBefore: night(u.addDays(dayStart, -1), evs),
      nightAfter: night(dayStart, evs),
      bottleCount: bottles.length,
      mlTotal: ml(() => true),
      mlFormula: ml((e) => e.data.milk === 'formula'),
      mlBreast: ml((e) => e.data.milk === 'breast'),
      mlMixed: ml((e) => e.data.milk === 'mixed'),
      breastCount: breasts.length,
      breastTotal: total(breasts.map((e) => span(e, now))),
      diaperCount: diapers.length,
      pee: diapers.filter((e) => e.data.content === 'pee' || e.data.content === 'both').length,
      poo: diapers.filter((e) => e.data.content === 'poo' || e.data.content === 'both').length,
      solids: evs.filter((e) => inDay(e) && e.type === 'solid').length,
      events: evs.filter(inDay),
    };
  }

  // ---------- Fenêtre d'éveil & prochain dodo (estimation) ----------
  function wakeWindow() {
    const now = Date.now();
    const sleeps = S().events((e) => e.type === 'sleep' && u.ts(e.start_at) > now - 8 * u.DAY).sort((a, b) => u.ts(a.start_at) - u.ts(b.start_at));
    const running = sleeps.find((e) => !e.end_at);
    const done = sleeps.filter((e) => e.end_at);
    const gaps = [];
    const df = minutesOf(S().setting('dayFrom')), nf = minutesOf(S().setting('nightFrom'));
    for (let i = 1; i < done.length; i++) {
      const end = u.ts(done[i - 1].end_at), start = u.ts(done[i].start_at);
      const d = new Date(end), m = d.getHours() * 60 + d.getMinutes();
      const g = start - end;
      if (m >= df && m < nf && g >= 20 * u.MIN && g <= 6 * u.HOUR) gaps.push(g);
    }
    const recent = gaps.slice(-15);
    const fallback = (Number(S().setting('wakeWindowMin')) || 120) * u.MIN;
    const typical = recent.length >= 4 ? u.median(recent) : fallback;
    const last = done[done.length - 1];
    const lastEnd = last ? u.ts(last.end_at) : null;
    const nightNow = sleepKindFor(now) === 'night';
    let next = !running && lastEnd ? lastEnd + typical : null;
    // en pleine nuit (après un réveil nocturne), pas d'estimation de sieste
    if (next && nightNow && last && kindOf(last) === 'night') next = null;
    return {
      running,
      lastEnd,
      bedtime: next ? sleepKindFor(next) === 'night' : false,
      awakeFor: !running && lastEnd ? now - lastEnd : null,
      typical,
      fromHistory: recent.length >= 4,
      samples: recent.length,
      next,
    };
  }

  // ---------- Stocks ----------
  function stockLeft(st) {
    const since = u.ts(st.baseline_at);
    let n = 0;
    if (st.linked_type) {
      n = S().events((e) => e.type === st.linked_type && u.ts(e.start_at) >= since && (
        st.linked_type !== 'bottle' || !st.linked_filter || !st.linked_filter.milk || (st.linked_filter.milk === 'formula' ? e.data.milk === 'formula' || e.data.milk === 'mixed' : e.data.milk === st.linked_filter.milk)
      )).length;
    }
    return Number(st.baseline) - n * Number(st.per_event || 1);
  }

  // ---------- Checklist ----------
  function isDue(item, dKey) {
    if (!item.active || item.deleted) return false;
    const s = item.schedule || {};
    const t = u.fromDayKey(dKey);
    if (item.kind === 'once') return s.date === dKey;
    if (item.kind === 'weekdays') return (s.days || []).indexOf(new Date(t).getDay()) >= 0;
    if (item.kind === 'every_n_days') {
      const from = s.from ? u.fromDayKey(s.from) : u.fromDayKey(dKey);
      const n = Math.max(1, Number(s.n) || 1);
      const diff = Math.round((t - from) / u.DAY);
      return diff >= 0 && diff % n === 0;
    }
    return true; // daily
  }
  function checksFor(itemId, dKey) {
    return S().events((e) => e.type === 'check' && e.data.item_id === itemId && e.data.day === dKey);
  }
  function checklistFor(dKey) {
    const cid = S().childId;
    return S().items('checklist_items')
      .filter((it) => (!it.child_id || it.child_id === cid) && isDue(it, dKey))
      .sort((a, b) => (a.sort || 0) - (b.sort || 0))
      .map((it) => {
        const checks = checksFor(it.id, dKey);
        const times = Math.max(1, Number((it.schedule || {}).times) || 1);
        return { item: it, checks, times, done: checks.length >= times };
      });
  }
  function upcomingOnce() {
    const today = u.dayKey(Date.now());
    const cid = S().childId;
    return S().items('checklist_items')
      .filter((it) => it.kind === 'once' && it.active && (!it.child_id || it.child_id === cid))
      .map((it) => ({ item: it, date: it.schedule.date, done: checksFor(it.id, it.schedule.date).length > 0 }))
      .filter((x) => x.date && (x.date >= today || !x.done))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  // ---------- Santé ----------
  function medsLast() {
    const map = new Map();
    S().events((e) => e.type === 'medication').forEach((e) => {
      const k = (e.data.name || '').trim().toLowerCase();
      if (!k) return;
      if (!map.has(k)) map.set(k, { name: e.data.name, last: e, count7: 0 });
      if (u.ts(e.start_at) > Date.now() - 7 * u.DAY) map.get(k).count7++;
    });
    return Array.from(map.values());
  }
  function foods() {
    const map = new Map();
    S().events((e) => e.type === 'solid').slice().reverse().forEach((e) => {
      (e.data.food || '').split(/[,;+]/).map((s) => s.trim()).filter(Boolean).forEach((f) => {
        const k = f.toLowerCase();
        if (!map.has(k)) map.set(k, { name: f, first: u.ts(e.start_at), count: 0, reactions: [], last: 0 });
        const o = map.get(k);
        o.count++; o.last = u.ts(e.start_at);
        if (e.data.reaction && e.data.reaction !== 'none') o.reactions.push(e.data.reaction);
      });
    });
    return Array.from(map.values()).sort((a, b) => b.first - a.first);
  }

  // suggestions pour les champs texte (historique)
  function suggestions(type, key) {
    const seen = new Map();
    S().events((e) => e.type === type && e.data[key]).forEach((e) => {
      const v = String(e.data[key]).trim(); const k = v.toLowerCase();
      seen.set(k, { v, n: (seen.get(k) ? seen.get(k).n : 0) + 1 });
    });
    return Array.from(seen.values()).sort((a, b) => b.n - a.n).slice(0, 8).map((x) => x.v);
  }
  function lastValue(type, key) {
    const e = S().events((x) => x.type === type && x.data[key] != null && x.data[key] !== '')[0];
    return e ? e.data[key] : undefined;
  }

  PB.stats = { union, subtract, total, clip, span, night, day, wakeWindow, stockLeft, isDue, checklistFor, checksFor, upcomingOnce, medsLast, foods, suggestions, lastValue, sleepKindFor, kindOf };
})();
