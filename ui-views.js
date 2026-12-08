/* P'tit Bout — écrans */
(function () {
  const PB = (window.PB = window.PB || {});
  const u = PB.u, esc = u.esc;
  const S = () => PB.store;
  const UI = PB.ui, V = UI.views, A = UI.actions;
  const ST = () => PB.stats;

  // =====================================================================
  //  AUJOURD'HUI
  // =====================================================================
  V.today = function (root) {
    const now = Date.now();
    const child = S().child();
    if (!child) { root.innerHTML = `<div class="card empty">Aucun enfant.<br><br><button class="btn primary" data-act="add-child">Ajouter un enfant</button></div>`; return; }
    const ww = ST().wakeWindow();
    const sleepRun = S().running('sleep')[0];
    const others = S().running().filter((e) => e.type !== 'sleep');
    const lastOf = (type) => S().events((e) => e.type === type)[0];
    const lb = lastOf('bottle'), ld = lastOf('diaper'), lbr = lastOf('breast');
    const ro = !S().canWrite();

    let status;
    if (sleepRun) {
      const kind = ST().kindOf(sleepRun) === 'night' ? 'Nuit' : 'Sieste';
      status = `<div class="status sleeping"><div class="emoji">😴</div><div class="grow">
          <div class="big">Dort depuis ${u.dur(now - u.ts(sleepRun.start_at))}</div>
          <div class="muted small">${kind} · endormi à ${u.hm(u.ts(sleepRun.start_at))}${sleepRun.author_name ? ' · noté par ' + esc(sleepRun.author_name) : ''}</div></div></div>
        ${ro ? '' : `<button class="btn primary block" style="margin-top:12px" data-act="timer" data-type="sleep">☀️ Réveillé</button>`}`;
    } else {
      status = `<div class="status"><div class="emoji">😊</div><div class="grow">
          <div class="big">${ww.lastEnd ? 'Éveillé depuis ' + u.dur(ww.awakeFor) : 'Éveillé'}</div>
          <div class="muted small">${ww.lastEnd ? 'Réveillé à ' + u.hm(ww.lastEnd) + (u.startOfDay(ww.lastEnd) !== u.startOfDay(now) ? ' (' + u.dateLabel(ww.lastEnd).toLowerCase() + ')' : '') : 'Aucun dodo noté pour l’instant'}</div></div></div>
        ${ww.next ? `<div class="predict">${ww.bedtime ? "Coucher estimé vers" : "Prochain dodo estimé vers"} <b>${u.hm(ww.next)}</b> ${ww.next < now ? `<span class="badge warn">dépassé de ${u.dur(now - ww.next)}</span>` : `<span class="muted">(dans ${u.dur(ww.next - now)})</span>`}
          <div class="small muted" style="margin-top:4px">${ww.fromHistory ? `Fenêtre d'éveil habituelle de ${esc(child.name)} : ${u.dur(ww.typical)} (médiane de ${ww.samples} dodos de journée récents).` : `Fenêtre par défaut : ${u.dur(ww.typical)} (réglable). L'estimation s'adapte après quelques jours de saisie.`} Indication seulement.</div></div>` : ''}
        ${ro ? '' : `<button class="btn primary block" style="margin-top:12px" data-act="timer" data-type="sleep">🌙 ${esc(child.name)} s'endort</button>`}`;
    }
    const runningHTML = others.map((e) => {
      const T = PB.types.get(e.type);
      return `<div class="running"><span style="font-size:1.4rem">${T.icon}</span><div class="grow"><b>${esc(T.label)}</b> en cours<div class="small muted">depuis ${u.hm(u.ts(e.start_at))} · ${u.dur(now - u.ts(e.start_at))}${e.author_name ? ' · ' + esc(e.author_name) : ''}</div></div>${ro ? '' : `<button class="btn sm primary" data-act="timer" data-type="${e.type}">Arrêter</button>`}</div>`;
    }).join('');
    const lasts = [
      lb && `🍼 <b>${u.ago(u.ts(lb.start_at), now)}</b> (${esc(PB.fmtVolume(lb.data.amount_ml))})`,
      lbr && lbr.end_at && `🤱 <b>${u.ago(u.ts(lbr.start_at), now)}</b>`,
      ld && `🧷 <b>${u.ago(u.ts(ld.start_at), now)}</b>`,
    ].filter(Boolean);

    // boutons rapides
    const Q = [
      ['sleep', 'Dodo', '🌙', true], ['night_waking', 'Réveil nuit', '👀', true], ['bottle', 'Biberon', '🍼'], ['diaper', 'Change', '🧷'],
      ['breast', 'Tétée', '🤱', true], ['solid', 'Repas', '🥕'], ['_health', 'Santé', '🩺'], ['_more', 'Plus…', '➕'],
    ];
    const quick = ro ? '' : `<div class="quick">${Q.map(([id, l, i, timer]) => {
      const on = timer && S().running(id).length;
      const act = timer ? `data-act="timer" data-type="${id}" data-long="manual" ` : id === '_health' ? 'data-act="menu-health"' : id === '_more' ? 'data-act="menu-all"' : `data-act="new-ev" data-type="${id}"`;
      const T = PB.types.get(id);
      return `<button class="qbtn ${on ? 'on' : ''}" ${act}><span class="i">${i}</span>${on ? 'Arrêter' : l}${T.color && id[0] !== '_' ? `<span class="bar" style="background:var(--c-${T.color})"></span>` : ''}</button>`;
    }).join('')}</div><p class="small muted" style="margin:-4px 2px 12px">Dodo, réveil, tétée : un appui lance le chrono, appui long = saisie manuelle.</p>`;

    // alertes stocks + checklist du jour
    const lowStocks = S().items('stocks').filter((s) => ST().stockLeft(s) <= Number(s.threshold || 0));
    const todayKey = u.dayKey(now);
    const cl = ST().checklistFor(todayKey);
    const todo = cl.filter((x) => !x.done);
    const checkHTML = cl.length ? `<div class="card">
        <div class="card-h"><h2>Checklist du jour</h2><span class="badge">${cl.length - todo.length}/${cl.length}</span></div>
        ${todo.length ? todo.slice(0, 5).map((x) => checkRow(x, todayKey, true)).join('') : '<p class="muted small" style="margin:0">Tout est fait ✓</p>'}
        <button class="link" data-act="tab" data-tab="checklist">Voir tout</button></div>` : '';
    const stockHTML = lowStocks.length ? `<div class="card alert"><h3>Stock bas</h3>${lowStocks.map((s) => `<div class="list-row"><span class="grow">${esc(s.name)}</span><b>${u.fmtNum(ST().stockLeft(s), 0)} ${esc(s.unit)}</b><button class="btn sm" data-act="edit-stock" data-id="${s.id}">Réassort</button></div>`).join('')}</div>` : '';

    // journal
    const d0 = UI.state.day, d1 = u.addDays(d0, 1);
    const list = S().events((e) => e.type !== 'check' && u.ts(e.start_at) >= d0 && u.ts(e.start_at) < d1);
    const journal = `<div class="card">${UI.dayNav(d0, 'day-nav')}
      ${list.length ? list.map(UI.eventRow).join('') : '<div class="empty">Rien de noté pour cette journée.</div>'}</div>`;

    root.innerHTML = `
      <div class="card">${status}${runningHTML}${lasts.length ? `<div class="chips-line">${lasts.join('<span>·</span>')}</div>` : ''}</div>
      ${quick}${stockHTML}${checkHTML}${journal}`;
  };

  function checkRow(x, dKey, compact) {
    const it = x.item, n = x.checks.length;
    const tickCls = x.done ? 'done' : n ? 'part' : '';
    const who = x.checks.map((c) => `${u.hm(u.ts(c.start_at))} ${c.created_by === S().myId() ? 'moi' : esc(c.author_name || '')}`).join(', ');
    return `<div class="chk">
      <button class="tick ${tickCls}" data-act="check" data-id="${it.id}" data-day="${dKey}" ${S().canWrite() ? '' : 'disabled'}>${x.done ? '✓' : n ? `${n}/${x.times}` : ''}</button>
      <div class="grow" ${compact ? '' : `data-act="edit-ci" data-id="${it.id}"`}><b>${esc(it.title)}</b>${x.times > 1 ? ` <span class="badge">${x.times}×/jour</span>` : ''}
        <div class="small muted">${who ? 'Fait : ' + who : it.remind_time ? 'Rappel à ' + it.remind_time : esc(it.category || '')}</div></div>
    </div>`;
  }

  A['day-nav'] = (el) => { UI.state.day = Math.min(u.addDays(UI.state.day, Number(el.dataset.d)), u.startOfDay(Date.now())); UI.refresh(); };
  A.timer = (el) => PB.forms.toggleTimer(el.dataset.type);
  A.manual = (el) => PB.forms.event(el.dataset.type, null);
  A['menu-health'] = () => PB.forms.menu(['Santé', 'Soins']);
  A['menu-all'] = () => PB.forms.menu();
  A['add-child'] = () => PB.forms.child();
  A['edit-stock'] = (el) => PB.forms.stock(S().rows.stocks.get(el.dataset.id));
  A['edit-ci'] = (el) => PB.forms.checkItem(S().rows.checklist_items.get(el.dataset.id));
  A.check = async (el) => {
    const id = el.dataset.id, day = el.dataset.day;
    const it = S().rows.checklist_items.get(id);
    const checks = ST().checksFor(id, day);
    const times = Math.max(1, Number((it.schedule || {}).times) || 1);
    PB.native.vibrate();
    if (checks.length >= times) {
      // décocher la dernière coche
      if (!UI.confirm(`Décocher « ${it.title} » ?`)) return;
      await S().remove('events', checks[0].id);
    } else {
      const at = day === u.dayKey(Date.now()) ? Date.now() : u.fromDayKey(day) + 12 * u.HOUR;
      await S().save('events', { id: u.uuid(), child_id: S().childId, type: 'check', start_at: u.iso(at), end_at: null, data: { item_id: id, day, title: it.title } });
    }
    UI.refresh();
  };

  // =====================================================================
  //  RÉCAP
  // =====================================================================
  V.recap = function (root) {
    const mode = UI.state.recapMode;
    const seg = `<div class="seg">${[['day', 'Jour'], ['week', '7 jours'], ['month', '30 jours']].map(([k, l]) => `<button class="${mode === k ? 'on' : ''}" data-act="recap-mode" data-m="${k}">${l}</button>`).join('')}</div>`;
    root.innerHTML = seg + (mode === 'day' ? recapDay() : recapPeriod(mode === 'week' ? 7 : 30));
  };
  A['recap-mode'] = (el) => { UI.state.recapMode = el.dataset.m; UI.refresh(); };
  A['recap-nav'] = (el) => { UI.state.recapDay = Math.min(u.addDays(UI.state.recapDay, Number(el.dataset.d)), u.startOfDay(Date.now())); UI.refresh(); };

  function nightTile(n, title) {
    if (!n) return UI.tile(title, '—', 'Pas de nuit notée', 'sleep', true);
    const wk = n.wakings.map((w) => `${u.hm(u.ts(w.start_at))}${w.end_at ? ' (' + u.dur(u.ts(w.end_at) - u.ts(w.start_at)) + ')' : ''}${w.data.reason ? ' ' + esc(PB.types.pick(PB.types.get('night_waking').fields[0].options, w.data.reason)).toLowerCase() : ''}`).join(' · ');
    return UI.tile(title, `${u.hm(n.bed)} → ${n.wake ? u.hm(n.wake) : '…'}`,
      `Sommeil ${u.dur(n.net)}${n.inProgress ? ' (en cours)' : ''} · ${n.wakeCount} réveil${n.wakeCount > 1 ? 's' : ''}${n.awakeTotal ? ' (' + u.dur(n.awakeTotal) + ' éveillé)' : ''}${wk ? '<br>' + wk : ''}`, 'sleep', true);
  }

  function dayRow(d0) {
    const d1 = u.addDays(d0, 1), now = Date.now();
    return { dayStart: d0, all: S().events((e) => e.type !== 'check' && u.ts(e.start_at) < d1 && (e.end_at ? u.ts(e.end_at) : now) > d0) };
  }

  function recapDay() {
    const d0 = UI.state.recapDay;
    const r = ST().day(d0);
    const milk = [r.mlFormula && `poudre ${PB.fmtVolume(r.mlFormula)}`, r.mlBreast && `maternel ${PB.fmtVolume(r.mlBreast)}`, r.mlMixed && `mélange ${PB.fmtVolume(r.mlMixed)}`].filter(Boolean).join(' · ');
    return `${UI.dayNav(d0, 'recap-nav')}
      <div class="tiles">
        ${UI.tile('Sommeil (0 h–24 h)', u.dur(r.sleepTotal, { short: true }), `${r.napCount} sieste${r.napCount > 1 ? 's' : ''} · ${u.dur(r.napTotal)}`, 'sleep')}
        ${UI.tile('Lait (biberons)', r.mlTotal ? PB.fmtVolume(r.mlTotal) : '—', `${r.bottleCount} biberon${r.bottleCount > 1 ? 's' : ''}${milk ? '<br>' + milk : ''}`, 'feed')}
        ${UI.tile('Changes', String(r.diaperCount), `${r.pee} pipi · ${r.poo} selles`, 'diaper')}
        ${UI.tile('Tétées', String(r.breastCount), r.breastCount ? u.dur(r.breastTotal) + ' au total' : '', 'breast')}
        ${nightTile(r.nightBefore, 'Nuit précédente (coucher → réveil)')}
        ${nightTile(r.nightAfter, 'Nuit suivante')}
        ${r.solids ? UI.tile('Repas solides', String(r.solids), '', 'solid') : ''}
      </div>
      <div class="card chart-box"><h3>La journée en un coup d'œil</h3>${PB.charts.timeline([dayRow(d0)])}${legend()}<div class="tip">Touchez un élément pour le détail.</div></div>`;
  }

  function legend() {
    return `<div class="legend"><span><i style="background:var(--c-sleep)"></i>Dodo</span><span><i style="background:var(--c-wake)"></i>Réveil nocturne</span><span><i style="background:var(--c-feed);border-radius:50%"></i>Biberon</span><span><i style="background:var(--c-solid);border-radius:50%"></i>Repas</span><span><i style="background:var(--c-diaper)"></i>Change</span><span><i style="background:var(--c-breast)"></i>Tétée</span></div>`;
  }

  function recapPeriod(n) {
    const today = u.startOfDay(Date.now());
    const days = [];
    for (let i = n - 1; i >= 0; i--) days.push(u.addDays(today, -i));
    const sums = days.map((d) => ST().day(d));
    const nights = days.map((d) => ST().night(d)).filter((x) => x && !x.inProgress && x.inBed >= 3 * u.HOUR);
    const complete = sums.slice(0, -1).filter((s) => s.events.length); // jours passés avec des données
    const avg = (f, arr) => (arr.length ? u.sum(arr.map(f)) / arr.length : null);
    const tick = (d) => (n <= 7 ? u.DAYS[new Date(d).getDay()].replace('.', '') : String(new Date(d).getDate()));
    const lbl = (d) => u.dateLabel(d);
    const avgClock = (ts, ref) => { if (!ts.length) return '—'; const m = ts.map((t) => { const x = new Date(t); let mm = x.getHours() * 60 + x.getMinutes(); if (ref === 'evening' && mm < 12 * 60) mm += 24 * 60; return mm; }); const a = Math.round(u.sum(m) / m.length) % (24 * 60); return `${u.pad(Math.floor(a / 60))}:${u.pad(a % 60)}`; };

    const tiles = `<div class="tiles">
      ${UI.tile('Sommeil moyen / jour', complete.length ? u.dur(avg((s) => s.sleepTotal, complete), { short: true }) : '—', `sur ${complete.length} jour${complete.length > 1 ? 's' : ''} complet${complete.length > 1 ? 's' : ''}`, 'sleep')}
      ${UI.tile('Siestes / jour', complete.length ? u.fmtNum(avg((s) => s.napCount, complete), 1) : '—', complete.length ? u.dur(avg((s) => s.napTotal, complete)) + ' en moyenne' : '', 'sleep')}
      ${UI.tile('Coucher moyen', avgClock(nights.map((x) => x.bed), 'evening'), `réveil moyen ${avgClock(nights.map((x) => x.wake))}`, 'sleep')}
      ${UI.tile('Réveils / nuit', nights.length ? u.fmtNum(avg((x) => x.wakeCount, nights), 1) : '—', nights.length ? `nuit moyenne ${u.dur(avg((x) => x.net, nights))}` : '', 'wake')}
      ${UI.tile('Lait / jour', complete.length ? PB.fmtVolume(avg((s) => s.mlTotal, complete)) : '—', complete.length ? u.fmtNum(avg((s) => s.bottleCount, complete), 1) + ' biberons' : '', 'feed')}
      ${UI.tile('Changes / jour', complete.length ? u.fmtNum(avg((s) => s.diaperCount, complete), 1) : '—', complete.length ? `selles ${u.fmtNum(avg((s) => s.poo, complete), 1)} / jour` : '', 'diaper')}
    </div>`;
    const cl = S().setting('volumeUnit') === 'cl';
    const chart = (title, items, opts) => `<div class="card chart-box"><h3>${title}</h3>${PB.charts.bars(items, opts)}<div class="tip">Touchez une barre.</div></div>`;
    return tiles +
      (n <= 7 ? `<div class="card chart-box"><h3>Les 7 derniers jours</h3>${PB.charts.timeline(days.map(dayRow))}${legend()}<div class="tip">Touchez un élément pour le détail.</div></div>` : '') +
      chart('Sommeil total par jour', sums.map((s) => ({ value: s.sleepTotal, tick: tick(s.dayStart), label: lbl(s.dayStart) })), { color: 'sleep', fmt: (v) => u.dur(v), short: (v) => u.dur(v, { short: true }).replace(' min', '′'), min: u.HOUR, label: 'Sommeil par jour' }) +
      chart('Réveils nocturnes par nuit', days.map((d) => { const x = ST().night(d); return { value: x ? x.wakeCount : 0, tick: tick(d), label: 'Nuit du ' + lbl(d).toLowerCase() }; }), { color: 'wake', fmt: (v) => v + ' réveil' + (v > 1 ? 's' : ''), short: (v) => String(v), label: 'Réveils par nuit' }) +
      chart(`Lait bu par jour (${cl ? 'cl' : 'ml'})`, sums.map((s) => ({ value: s.mlTotal, tick: tick(s.dayStart), label: lbl(s.dayStart) })), { color: 'feed', fmt: (v) => PB.fmtVolume(v), short: (v) => (cl ? u.fmtNum(v / 10, 0) : String(Math.round(v))), label: 'Lait par jour' }) +
      chart('Changes par jour', sums.map((s) => ({ value: s.diaperCount, tick: tick(s.dayStart), label: lbl(s.dayStart) })), { color: 'diaper', fmt: (v) => v + ' change' + (v > 1 ? 's' : ''), short: (v) => String(v), label: 'Changes par jour' });
  }

  // =====================================================================
  //  CHECKLIST
  // =====================================================================
  V.checklist = function (root) {
    const d0 = UI.state.checkDay, dKey = u.dayKey(d0);
    const cl = ST().checklistFor(dKey).filter((x) => x.item.kind !== 'once');
    const once = ST().checklistFor(dKey).filter((x) => x.item.kind === 'once');
    const up = ST().upcomingOnce().filter((x) => x.date !== dKey);
    const ro = !S().canWrite();
    const all = S().items('checklist_items').filter((it) => !it.child_id || it.child_id === S().childId);
    const inactive = all.filter((it) => !it.active);
    const notToday = all.filter((it) => it.active && it.kind !== 'once' && !ST().isDue(it, dKey));
    const kindTxt = (it) => ({ daily: 'chaque jour', weekdays: (it.schedule.days || []).map((d) => u.DAYS[d]).join(' '), every_n_days: `tous les ${it.schedule.n} j`, once: it.schedule.date })[it.kind] || '';
    root.innerHTML = `
      <div class="card">${UI.dayNav(d0, 'check-nav')}
        ${cl.length + once.length ? cl.concat(once).map((x) => checkRow(x, dKey)).join('') : '<div class="empty">Rien de prévu ce jour-là.</div>'}
      </div>
      <div class="card"><div class="card-h"><h2>À venir</h2>${ro ? '' : '<button class="btn sm" data-act="ci-new-once">+ Date</button>'}</div>
        ${up.length ? up.map((x) => `<div class="list-row" data-act="edit-ci" data-id="${x.item.id}"><span class="badge ${x.date < u.dayKey(Date.now()) ? 'bad' : ''}">${esc(u.dateLabel(u.fromDayKey(x.date)))}</span><span class="grow">${esc(x.item.title)}</span><span class="small muted">${esc(x.item.category || '')}</span></div>`).join('') : '<p class="small muted" style="margin:0">Ajoutez ici les vaccins et rendez-vous (pédiatre, ONE, crèche…) avec leur date.</p>'}
      </div>
      <div class="card"><div class="card-h"><h2>Éléments récurrents</h2>${ro ? '' : '<button class="btn sm" data-act="ci-new">+ Ajouter</button>'}</div>
        ${all.filter((it) => it.kind !== 'once').map((it) => `<div class="list-row" data-act="edit-ci" data-id="${it.id}"><span class="grow"><b>${esc(it.title)}</b><div class="small muted">${esc(kindTxt(it))}${it.remind_time ? ' · rappel ' + it.remind_time : ''}${!it.active ? ' · désactivé' : ''}</div></span><span class="muted">›</span></div>`).join('') || '<p class="muted small">Aucun.</p>'}
        ${notToday.length || inactive.length ? '' : ''}
      </div>
      ${PB.native.available() ? '' : '<p class="small muted">Les rappels par notification fonctionnent dans l’application Android installée.</p>'}`;
  };
  A['check-nav'] = (el) => { UI.state.checkDay = Math.min(u.addDays(UI.state.checkDay, Number(el.dataset.d)), u.startOfDay(Date.now())); UI.refresh(); };
  A['ci-new'] = () => PB.forms.checkItem(null);
  A['ci-new-once'] = () => PB.forms.checkItem(null, { kind: 'once', category: 'Vaccin', schedule: { date: u.dayKey(u.addDays(Date.now(), 7)), times: 1 } });

  // =====================================================================
  //  SANTÉ
  // =====================================================================
  V.health = function (root) {
    const now = Date.now();
    const ro = !S().canWrite();
    const temps = S().events((e) => e.type === 'temperature').slice(0, 6);
    const meds = ST().medsLast();
    const sym = S().events((e) => e.type === 'symptom' || e.type === 'nose').slice(0, 6);
    const growth = S().events((e) => e.type === 'growth').slice().reverse();
    const foods = ST().foods();
    const miles = S().events((e) => e.type === 'milestone');
    const add = (type, label, prefill) => (ro ? '' : `<button class="btn sm" data-act="new-ev" data-type="${type}" ${prefill ? `data-prefill='${esc(JSON.stringify(prefill))}'` : ''}>${label}</button>`);
    const pts = (k) => growth.filter((e) => e.data[k] != null).map((e) => ({ t: u.ts(e.start_at), v: Number(e.data[k]) }));
    const REACT = PB.types.get('solid').fields.find((f) => f.k === 'reaction').options;

    root.innerHTML = `
      <div class="card"><div class="card-h"><h2>🌡️ Température</h2>${add('temperature', '+ Noter')}</div>
        ${temps.length ? temps.map((e) => `<div class="list-row" data-act="edit-ev" data-id="${e.id}"><b style="width:70px">${u.fmtNum(e.data.celsius, 1)} °C</b><span class="grow small muted">${esc(u.dateLabel(u.ts(e.start_at)))} ${u.hm(u.ts(e.start_at))}${e.data.method ? ' · ' + esc(PB.types.pick(PB.types.get('temperature').fields[1].options, e.data.method).toLowerCase()) : ''}</span><span class="small muted">${esc(e.author_name || '')}</span></div>`).join('') : '<p class="muted small" style="margin:0">Aucune prise.</p>'}
      </div>
      <div class="card"><div class="card-h"><h2>💊 Médicaments & vitamines</h2>${add('medication', '+ Donné')}</div>
        ${meds.length ? meds.map((m) => `<div class="list-row"><span class="grow"><b>${esc(m.name)}</b><div class="small muted">Dernière prise ${u.ago(u.ts(m.last.start_at), now)} (${esc(u.dateLabel(u.ts(m.last.start_at)).toLowerCase())} ${u.hm(u.ts(m.last.start_at))})${m.last.data.dose ? ' · ' + esc(m.last.data.dose) : ''} · ${m.count7} fois sur 7 j</div></span>${add('medication', 'Donné', { name: m.name, dose: m.last.data.dose })}</div>`).join('') : '<p class="muted small" style="margin:0">Aucun médicament noté.</p>'}
        <p class="small muted" style="margin:8px 0 0">L'app note ce qui a été donné ; elle ne calcule pas de dose. Suivez la prescription ou la notice.</p>
      </div>
      <div class="card"><div class="card-h"><h2>🤧 Symptômes & soins</h2><div class="row">${add('nose', '+ 👃')}${add('symptom', '+ Symptôme')}</div></div>
        ${sym.length ? sym.map((e) => UI.eventRow(e, true)).join('') : '<p class="muted small" style="margin:0">Rien de noté.</p>'}
      </div>
      <div class="card"><div class="card-h"><h2>📏 Croissance</h2>${add('growth', '+ Mesures')}</div>
        ${growth.length ? `
          <div class="chart-box"><h3>Poids</h3>${PB.charts.line(pts('weight_kg'), { color: 'feed', unit: 'kg', dec: 2, label: 'Poids' })}<div class="tip"></div></div>
          <div class="chart-box"><h3>Taille</h3>${PB.charts.line(pts('height_cm'), { color: 'diaper', unit: 'cm', dec: 1, label: 'Taille' })}<div class="tip"></div></div>
          <div class="chart-box"><h3>Périmètre crânien</h3>${PB.charts.line(pts('head_cm'), { color: 'sleep', unit: 'cm', dec: 1, label: 'Périmètre crânien' })}<div class="tip"></div></div>
          <p class="small muted">Courbes de ${esc(S().child().name)} uniquement (pas de courbes de référence OMS dans cette version).</p>`
          : '<p class="muted small" style="margin:0">Notez les mesures du carnet de santé (poids, taille, périmètre crânien).</p>'}
      </div>
      <div class="card"><div class="card-h"><h2>🥕 Diversification</h2>${add('solid', '+ Repas')}</div>
        ${foods.length ? foods.map((f) => `<div class="list-row"><span class="grow"><b>${esc(f.name)}</b><div class="small muted">Introduit ${esc(u.dateLabel(f.first, true).toLowerCase())} · ${f.count} fois</div></span>${f.reactions.length ? f.reactions.slice(-2).map((r) => `<span class="badge ${['rash', 'vomit', 'digest'].indexOf(r) >= 0 ? 'bad' : 'warn'}">${esc(PB.types.pick(REACT, r))}</span>`).join(' ') : ''}</div>`).join('') : '<p class="muted small" style="margin:0">Les aliments apparaîtront ici au fil des repas notés, avec les réactions éventuelles.</p>'}
      </div>
      <div class="card"><div class="card-h"><h2>⭐ Premières fois</h2>${add('milestone', '+ Ajouter')}</div>
        ${miles.length ? miles.map((e) => `<div class="list-row" data-act="edit-ev" data-id="${e.id}"><span class="badge">${esc(u.dateLabel(u.ts(e.start_at), true))}</span><span class="grow"><b>${esc(e.data.title || '')}</b>${e.note ? `<div class="small muted">${esc(e.note)}</div>` : ''}</span></div>`).join('') : '<p class="muted small" style="margin:0">Premier sourire, premier rire, se retourne…</p>'}
      </div>`;
  };

  // =====================================================================
  //  PLUS (famille, enfants, stocks, réglages)
  // =====================================================================
  V.more = function (root) {
    const st = S().status, hh = S().hh;
    const isParent = S().myRole() === 'parent';
    const remote = !!S().api;
    const ROLES = { parent: 'Parent', family: 'Famille / garde', viewer: 'Lecture seule' };
    const set = (k) => S().setting(k);
    root.innerHTML = `
      <div class="card"><div class="card-h"><h2>Moi</h2></div>
        <div class="row"><input class="inp grow" id="me-name" value="${esc(S().me.name)}"><button class="btn" data-act="me-save">OK</button></div>
        <p class="small muted" style="margin:6px 0 0">Ce prénom apparaît à côté de vos saisies.</p>
      </div>
      ${remote ? `<div class="card"><div class="card-h"><h2>Inviter la famille</h2></div>
        <p class="small muted" style="margin-top:0">Papa, grands-parents, crèche… installent l'app puis saisissent ce code :</p>
        <div class="code">${esc(hh.join_code || '')}</div>
        <div class="row" style="margin-top:10px"><button class="btn grow" data-act="code-copy">Copier</button><button class="btn primary grow" data-act="code-share">Partager</button></div>
        ${isParent ? '<button class="link" data-act="code-regen">Changer le code (l’ancien ne marchera plus)</button>' : ''}
      </div>
      <div class="card"><div class="card-h"><h2>Membres (${S().members().length})</h2></div>
        ${S().members().map((m) => `<div class="list-row"><span class="grow"><b>${esc(m.display_name)}</b>${m.user_id === S().myId() ? ' <span class="badge">vous</span>' : ''}<div class="small muted">${ROLES[m.role] || m.role}</div></span>
          ${isParent && m.user_id !== S().myId() ? `<select class="inp" style="width:auto;min-height:38px;padding:6px" data-act-change="role" data-user="${m.user_id}">${Object.keys(ROLES).map((r) => `<option value="${r}" ${m.role === r ? 'selected' : ''}>${ROLES[r]}</option>`).join('')}<option value="remove">Retirer…</option></select>` : ''}</div>`).join('')}
      </div>` : ''}
      <div class="card"><div class="card-h"><h2>Enfants</h2><button class="btn sm" data-act="add-child">+ Ajouter</button></div>
        ${S().children().map((c) => `<div class="list-row" data-act="edit-child" data-id="${c.id}"><span class="grow"><b>${esc(c.name)}</b><div class="small muted">${c.birth_date ? 'né(e) le ' + esc(u.dateLabel(u.fromDayKey(c.birth_date), true)) + ' · ' + u.ageLabel(c.birth_date) : ''}</div></span>${c.id === S().childId ? '<span class="badge">affiché</span>' : ''}<span class="muted">›</span></div>`).join('')}
      </div>
      <div class="card"><div class="card-h"><h2>Stocks</h2><button class="btn sm" data-act="new-stock">+ Ajouter</button></div>
        ${S().items('stocks').map((s) => { const left = ST().stockLeft(s); const pct = Math.max(0, Math.min(100, (left / Math.max(Number(s.threshold) * 4, 1)) * 100)); return `<div class="list-row" data-act="edit-stock" data-id="${s.id}"><span class="grow"><b>${esc(s.name)}</b> <span class="${left <= s.threshold ? 'badge bad' : 'muted small'}">${u.fmtNum(left, 1)} ${esc(s.unit)}</span><div class="stock-bar"><i style="width:${pct}%;${left <= s.threshold ? 'background:var(--danger)' : ''}"></i></div></span><span class="muted">›</span></div>`; }).join('') || '<p class="muted small" style="margin:0">Aucun stock suivi.</p>'}
      </div>
      <div class="card"><h2 style="margin-bottom:10px">Réglages (ce téléphone)</h2>
        <div class="field"><div class="lab">Unité des biberons</div><div class="chips">${[['cl', 'cl'], ['ml', 'ml']].map(([k, l]) => `<button class="chip ${set('volumeUnit') === k ? 'on' : ''}" data-act="set" data-k="volumeUnit" data-v="${k}">${l}</button>`).join('')}</div></div>
        <div class="field"><div class="lab">Thème</div><div class="chips">${[['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Nuit (sombre)']].map(([k, l]) => `<button class="chip ${set('theme') === k ? 'on' : ''}" data-act="set" data-k="theme" data-v="${k}">${l}</button>`).join('')}</div></div>
        <div class="field"><label>Fenêtre d'éveil par défaut (minutes, utilisée tant qu'il y a peu d'historique)</label><input class="inp" type="number" min="30" max="360" step="5" data-setting="wakeWindowMin" value="${esc(set('wakeWindowMin'))}"></div>
        <div class="field row"><div class="grow"><label class="small muted">Un dodo commencé après… est une « nuit »</label><input class="inp" type="time" data-setting="nightFrom" value="${esc(set('nightFrom'))}"></div>
          <div class="grow"><label class="small muted">…et avant</label><input class="inp" type="time" data-setting="dayFrom" value="${esc(set('dayFrom'))}"></div></div>
      </div>
      <div class="card"><h2 style="margin-bottom:8px">Synchronisation</h2>
        <p class="small" style="margin:0">${remote ? `${st.online === false ? '🔴 Hors-ligne — les saisies sont gardées et partiront au retour du réseau.' : '🟢 Connecté'}${st.live === 'live' ? ' · temps réel actif' : ''}<br>
          En attente d'envoi : ${st.pending}<br>Dernière synchro : ${st.lastSync ? u.hm(st.lastSync) : '—'}${st.error ? `<br><span class="err">${esc(st.error)}</span>` : ''}` : 'Mode local : rien n’est partagé.'}</p>
        ${remote ? '<button class="btn block" style="margin-top:10px" data-act="sync-now">Synchroniser maintenant</button>' : ''}
      </div>
      <div class="card">
        <button class="link" data-act="switch-hh">Changer de carnet / en rejoindre un autre</button><br>
        <button class="link" style="color:var(--danger)" data-act="leave-hh">Quitter ce carnet sur ce téléphone</button>
        <p class="small muted">P'tit Bout v1.0 · Les estimations (prochain dodo, moyennes) sont indicatives et ne remplacent pas l'avis d'un professionnel de santé.</p>
      </div>`;
    u.$$('[data-setting]', root).forEach((inp) => inp.addEventListener('change', () => S().setSetting(inp.dataset.setting, inp.type === 'number' ? Number(inp.value) : inp.value)));
    u.$$('[data-act-change="role"]', root).forEach((sel) => sel.addEventListener('change', async () => {
      const role = sel.value;
      if (role === 'remove' && !UI.confirm('Retirer ce membre du carnet ?')) { UI.refresh(); return; }
      try { await S().setMemberRole(sel.dataset.user, role); UI.toast('Mis à jour'); } catch (e) { UI.toast(e.message); }
      UI.refresh();
    }));
  };
  A['me-save'] = async () => { const v = u.$('#me-name').value.trim(); if (v) { await S().setMe(v); UI.toast('Enregistré'); } };
  A['code-copy'] = () => { PB.native.copy(S().hh.join_code); UI.toast('Code copié'); };
  A['code-share'] = () => {
    const c = S().child();
    const txt = `Rejoins le carnet de ${c ? c.name : 'bébé'} sur P'tit Bout 👶\nCode d'invitation : ${S().hh.join_code}`;
    if (!PB.native.share(txt, "Invitation P'tit Bout")) { PB.native.copy(txt); UI.toast('Message copié'); }
  };
  A['code-regen'] = async () => { if (!UI.confirm("Générer un nouveau code ? Les membres actuels restent, mais l'ancien code ne servira plus.")) return; try { await S().regenerateCode(); UI.refresh(); } catch (e) { UI.toast(e.message); } };
  A['edit-child'] = (el) => PB.forms.child(S().rows.children.get(el.dataset.id));
  A['new-stock'] = () => PB.forms.stock(null);
  A.set = async (el) => { await S().setSetting(el.dataset.k, el.dataset.v); UI.refresh(); };
  A['sync-now'] = async () => { await S().sync(); UI.toast(S().status.online === false ? 'Toujours hors-ligne' : 'Synchronisé'); UI.refresh(); };
  A['leave-hh'] = async () => {
    if (!UI.confirm('Quitter ce carnet ? Les données restent sur le serveur pour les autres membres, mais seront retirées de ce téléphone.')) return;
    await S().leaveHousehold(); UI.onb = { step: 'welcome', err: '' }; UI.render();
  };
  A['switch-hh'] = async () => {
    const list = (await S().households()).filter((h) => h.id !== S().hh.id);
    UI.sheet(`<h2>Carnets</h2>
      ${list.map((h) => `<button class="btn block" style="margin-bottom:8px" data-act="goto-hh" data-id="${h.id}">${esc(h.name)}</button>`).join('')}
      ${S().api ? '<button class="btn primary block" data-act="new-hh" data-step="join">Rejoindre avec un code</button><div style="height:8px"></div><button class="btn block" data-act="new-hh" data-step="create">Créer un autre carnet</button>' : ''}`);
  };
  A['goto-hh'] = async (el) => { UI.closeSheet(); await S().switchHousehold(el.dataset.id); UI.go('today'); };
  A['new-hh'] = (el) => {
    UI.closeSheet();
    UI._prevHH = S().hh.id;
    S().hh = null;
    UI.onb = { step: el.dataset.step, err: '' };
    UI.render();
  };
})();
