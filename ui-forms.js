/* P'tit Bout — formulaires (générés à partir du registre des types) */
(function () {
  const PB = (window.PB = window.PB || {});
  const u = PB.u, esc = u.esc;
  const S = () => PB.store;
  const UI = PB.ui;
  const F = (PB.forms = {});

  // ---------- menu "Ajouter" ----------
  F.menu = function (groups) {
    const types = PB.types.visible().filter((t) => !groups || groups.indexOf(t.group) >= 0);
    const byGroup = {};
    types.forEach((t) => (byGroup[t.group] = byGroup[t.group] || []).push(t));
    UI.sheet(`<h2>Ajouter</h2>${Object.keys(byGroup).map((g) => `<div class="grp">${esc(g)}</div><div class="menu-grid">${byGroup[g].map((t) => `<button class="qbtn" data-act="new-ev" data-type="${t.id}"><span class="i">${t.icon}</span>${esc(t.label)}</button>`).join('')}</div>`).join('')}`);
  };
  UI.actions['new-ev'] = (el) => F.event(el.dataset.type, null, el.dataset.prefill ? JSON.parse(el.dataset.prefill) : null);

  // ---------- formulaire d'événement ----------
  let cur = null; // { type, existing, start, end, running, data, note }

  F.event = function (typeId, existing, prefill) {
    const T = PB.types.get(typeId);
    const now = Date.now();
    cur = {
      type: typeId,
      existing,
      start: existing ? u.ts(existing.start_at) : now,
      end: existing && existing.end_at ? u.ts(existing.end_at) : null,
      running: existing ? !existing.end_at && !!T.timer : false,
      data: Object.assign({}, existing ? existing.data : {}, prefill || {}),
      note: existing ? existing.note || '' : '',
      err: '',
    };
    if (!existing) {
      T.fields.forEach((f) => {
        if (cur.data[f.k] != null) return;
        if (f.remember) { const v = PB.stats.lastValue(typeId, f.k); if (v != null) cur.data[f.k] = v; }
      });
      if (T.hasEnd && !T.timer) cur.end = now;
    }
    draw();
  };

  function fieldHTML(f) {
    const v = cur.data[f.k];
    if (f.showIf && !f.showIf(cur.data)) return '';
    let inner = '';
    if (f.type === 'choice') {
      let opts = f.options;
      const autoVal = f.auto === 'sleepKind' && v == null ? PB.stats.sleepKindFor(cur.start) : null;
      inner = `<div class="chips">${opts.map(([val, lab]) => `<button class="chip ${(v === val || autoVal === val) ? 'on' : ''}" data-act="f-chip" data-k="${f.k}" data-v="${esc(val)}">${esc(lab)}</button>`).join('')}</div>`;
      if (autoVal) inner += '<div class="small muted" style="margin-top:4px">Choisi automatiquement selon l\'heure.</div>';
    } else if (f.type === 'bool') {
      return `<div class="field toggle"><span>${esc(f.label)}</span><input type="checkbox" data-f="${f.k}" ${v ? 'checked' : ''}></div>`;
    } else if (f.type === 'volume') {
      const unit = S().setting('volumeUnit');
      const shown = v == null || v === '' ? '' : unit === 'cl' ? u.round(v / 10, 1) : Math.round(v);
      const recent = PB.stats.suggestions(cur.type, f.k).slice(0, 5).map(Number).filter((x) => x > 0).sort((a, b) => a - b);
      inner = `<div class="inp-unit"><input class="inp" type="number" inputmode="decimal" step="${unit === 'cl' ? 0.5 : 5}" min="0" data-f="${f.k}" data-vol="1" value="${shown}"><b>${unit}</b></div>`;
      if (recent.length) inner += `<div class="chips" style="margin-top:8px">${recent.map((ml) => `<button class="chip" data-act="f-vol" data-k="${f.k}" data-ml="${ml}">${esc(PB.fmtVolume(ml))}</button>`).join('')}</div>`;
    } else if (f.type === 'number') {
      inner = `<div class="inp-unit"><input class="inp" type="number" inputmode="decimal" step="${f.step || 1}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} data-f="${f.k}" value="${v == null ? '' : esc(v)}">${f.unit ? `<b>${esc(f.unit)}</b>` : ''}</div>`;
    } else if (f.type === 'textarea') {
      inner = `<textarea class="inp" rows="3" data-f="${f.k}">${esc(v || '')}</textarea>`;
    } else {
      inner = `<input class="inp" data-f="${f.k}" value="${esc(v || '')}" placeholder="${esc(f.placeholder || '')}">`;
      if (f.suggest) {
        const sug = PB.stats.suggestions(cur.type, f.k).filter((x) => x !== v);
        if (sug.length) inner += `<div class="chips" style="margin-top:8px">${sug.map((x) => `<button class="chip" data-act="f-sug" data-k="${f.k}" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
      }
    }
    return `<div class="field"><div class="lab">${esc(f.label)}${f.required ? '' : ''}</div>${inner}</div>`;
  }

  function draw() {
    const T = PB.types.get(cur.type);
    const ro = !S().canWrite();
    const e = cur.existing;
    const html = `
      <h2><span>${T.icon}</span>${esc(T.label)}${e ? ' <span class="badge">modifier</span>' : ''}</h2>
      <div class="field">
        <label>${T.hasEnd ? 'Début' : 'Heure'}</label>
        <input class="inp" type="datetime-local" id="f-start" value="${u.toLocalInput(cur.start)}">
        <div class="chips" style="margin-top:8px">
          <button class="chip" data-act="f-shift" data-m="0">Maintenant</button>
          <button class="chip" data-act="f-shift" data-m="-5">−5 min</button>
          <button class="chip" data-act="f-shift" data-m="-15">−15 min</button>
          <button class="chip" data-act="f-shift" data-m="-30">−30 min</button>
        </div>
      </div>
      ${T.hasEnd ? `
        <div class="field">
          ${T.timer ? `<div class="toggle"><span>En cours (chrono)</span><input type="checkbox" id="f-running" ${cur.running ? 'checked' : ''}></div>` : ''}
          <div id="f-endbox" class="${cur.running ? 'hidden' : ''}">
            <label>Fin</label>
            <input class="inp" type="datetime-local" id="f-end" value="${cur.end ? u.toLocalInput(cur.end) : ''}">
            <div class="chips" style="margin-top:8px"><button class="chip" data-act="f-endnow">Maintenant</button></div>
            ${cur.end && cur.end > cur.start ? `<div class="small muted" style="margin-top:6px">Durée : ${u.dur(cur.end - cur.start)}</div>` : ''}
          </div>
        </div>` : ''}
      ${T.fields.map(fieldHTML).join('')}
      <div class="field"><label>Note (facultatif)</label><textarea class="inp" rows="2" id="f-note" placeholder="Remarque pour les autres">${esc(cur.note)}</textarea></div>
      ${e ? `<p class="small muted">Ajouté par ${esc(e.author_name || '?')}${e.created_at ? ' · ' + u.dateLabel(u.ts(e.created_at)).toLowerCase() + ' ' + u.hm(u.ts(e.created_at)) : ''}</p>` : ''}
      ${cur.err ? `<p class="err">${esc(cur.err)}</p>` : ''}
      ${ro ? '<p class="muted">Accès en lecture seule.</p>' : `
      <div class="actions">
        ${e ? '<button class="btn danger" data-act="f-del">Supprimer</button>' : '<button class="btn" data-act="close-sheet">Annuler</button>'}
        <button class="btn primary" data-act="f-save">Enregistrer</button>
      </div>`}`;
    const existingSheet = u.$('#sheet');
    if (existingSheet && UI.sheetOpen) {
      const scroll = existingSheet.scrollTop;
      existingSheet.innerHTML = '<div class="grab"></div>' + html;
      existingSheet.scrollTop = scroll;
      bind(existingSheet);
    } else UI.sheet(html, bind);
  }

  function readInputs() {
    const sh = u.$('#sheet'); if (!sh) return;
    const st = u.$('#f-start', sh); if (st) cur.start = u.fromLocalInput(st.value) || cur.start;
    const en = u.$('#f-end', sh); if (en) cur.end = u.fromLocalInput(en.value);
    const rn = u.$('#f-running', sh); if (rn) cur.running = rn.checked;
    const no = u.$('#f-note', sh); if (no) cur.note = no.value;
    u.$$('[data-f]', sh).forEach((inp) => {
      const k = inp.dataset.f;
      if (inp.type === 'checkbox') cur.data[k] = inp.checked;
      else if (inp.dataset.vol) { const n = parseFloat(String(inp.value).replace(',', '.')); cur.data[k] = isNaN(n) ? null : S().setting('volumeUnit') === 'cl' ? Math.round(n * 10) : Math.round(n); }
      else if (inp.type === 'number') { const n = parseFloat(String(inp.value).replace(',', '.')); cur.data[k] = isNaN(n) ? null : n; }
      else cur.data[k] = inp.value.trim();
    });
  }
  function bind(sh) {
    const rn = u.$('#f-running', sh);
    if (rn) rn.addEventListener('change', () => { readInputs(); draw(); });
    ['#f-start', '#f-end'].forEach((id) => { const n = u.$(id, sh); if (n) n.addEventListener('change', () => { readInputs(); draw(); }); });
  }

  UI.actions['f-chip'] = (el) => {
    readInputs();
    const T = PB.types.get(cur.type), f = T.fields.find((x) => x.k === el.dataset.k);
    const v = el.dataset.v;
    const autoVal = f.auto === 'sleepKind' && cur.data[f.k] == null ? PB.stats.sleepKindFor(cur.start) : null;
    const curVal = cur.data[f.k] != null ? cur.data[f.k] : autoVal;
    cur.data[f.k] = curVal === v && !f.required && !f.auto ? null : v;
    draw();
  };
  UI.actions['f-sug'] = (el) => { readInputs(); cur.data[el.dataset.k] = el.dataset.v; draw(); };
  UI.actions['f-vol'] = (el) => { readInputs(); cur.data[el.dataset.k] = Number(el.dataset.ml); draw(); };
  UI.actions['f-shift'] = (el) => { readInputs(); cur.start = Date.now() + Number(el.dataset.m) * u.MIN; draw(); };
  UI.actions['f-endnow'] = () => { readInputs(); cur.end = Date.now(); cur.running = false; draw(); };

  UI.actions['f-save'] = async () => {
    readInputs();
    const T = PB.types.get(cur.type);
    const missing = T.fields.filter((f) => f.required && (!f.showIf || f.showIf(cur.data)) && (cur.data[f.k] == null || cur.data[f.k] === ''));
    if (missing.length) { cur.err = 'À compléter : ' + missing.map((f) => f.label).join(', '); draw(); return; }
    if (T.hasEnd && !cur.running && !cur.end) { cur.err = "Indiquez l'heure de fin" + (T.timer ? ' ou cochez « En cours »' : '') + '.'; draw(); return; }
    if (T.hasEnd && !cur.running && cur.end < cur.start) { cur.err = 'La fin est avant le début.'; draw(); return; }
    if (cur.start > Date.now() + 5 * u.MIN) { cur.err = "L'heure est dans le futur."; draw(); return; }
    // le type de dodo calculé automatiquement est enregistré
    T.fields.forEach((f) => { if (f.auto === 'sleepKind' && cur.data[f.k] == null) cur.data[f.k] = PB.stats.sleepKindFor(cur.start); });
    Object.keys(cur.data).forEach((k) => { if (cur.data[k] === '' || cur.data[k] == null) delete cur.data[k]; });
    const row = {
      id: cur.existing ? cur.existing.id : u.uuid(),
      child_id: S().childId,
      type: cur.type,
      start_at: u.iso(cur.start),
      end_at: T.hasEnd && !cur.running ? u.iso(cur.end) : null,
      data: cur.data,
      note: cur.note || null,
    };
    try {
      if (!cur.existing && T.timer && cur.running) await F.stopConflicting(cur.type, cur.start);
      await S().save('events', row);
      UI.closeSheet();
      UI.toast(`${T.icon} ${T.label} enregistré`);
      UI.refresh();
    } catch (e) { cur.err = e.message; draw(); }
  };
  UI.actions['f-del'] = async () => {
    if (!UI.confirm('Supprimer cette entrée pour tout le monde ?')) return;
    await S().remove('events', cur.existing.id);
    UI.closeSheet(); UI.toast('Supprimé'); UI.refresh();
  };

  // Démarrer un dodo arrête un réveil nocturne en cours (et inversement pour la tétée)
  F.stopConflicting = async function (type, at) {
    const stopTypes = type === 'sleep' ? ['sleep', 'night_waking'] : type === 'night_waking' ? ['night_waking'] : [type];
    for (const e of S().running()) {
      if (stopTypes.indexOf(e.type) >= 0) await S().save('events', { id: e.id, end_at: u.iso(Math.max(at, u.ts(e.start_at))) });
    }
  };

  // ---------- chronos (boutons rapides) ----------
  F.toggleTimer = async function (type) {
    if (!S().canWrite()) { UI.toast('Accès en lecture seule'); return; }
    const T = PB.types.get(type);
    const run = S().running(type)[0];
    const now = Date.now();
    PB.native.vibrate();
    if (run) {
      const ended = await S().save('events', { id: run.id, end_at: u.iso(now) });
      UI.toast(`${T.icon} ${T.label} terminé · ${u.dur(now - u.ts(run.start_at))}`);
      UI.refresh();
      if (type === 'night_waking') F.event('night_waking', ended); // pour noter la raison
      return;
    }
    await F.stopConflicting(type, now);
    const data = {};
    if (type === 'sleep') data.kind = PB.stats.sleepKindFor(now);
    if (type === 'breast') { const last = PB.stats.lastValue('breast', 'side'); if (last === 'L') data.side = 'R'; else if (last === 'R') data.side = 'L'; }
    await S().save('events', { id: u.uuid(), child_id: S().childId, type, start_at: u.iso(now), end_at: null, data });
    UI.toast(`${T.icon} ${T.label} démarré à ${u.hm(now)}`);
    UI.refresh();
  };

  // ---------- enfant ----------
  F.child = function (c) {
    UI.sheet(`<h2>${c ? 'Modifier' : 'Ajouter un enfant'}</h2>
      <div class="field"><label>Prénom</label><input class="inp" id="c-name" value="${esc(c ? c.name : '')}"></div>
      <div class="field"><label>Date de naissance</label><input class="inp" type="date" id="c-birth" value="${esc(c ? c.birth_date || '' : '')}"></div>
      <div class="actions">${c ? `<button class="btn danger" data-act="c-del" data-id="${c.id}">Supprimer</button>` : '<button class="btn" data-act="close-sheet">Annuler</button>'}<button class="btn primary" data-act="c-save" data-id="${c ? c.id : ''}">Enregistrer</button></div>`);
  };
  UI.actions['c-save'] = async (el) => {
    const name = u.$('#c-name').value.trim(); if (!name) return;
    const r = await S().save('children', { id: el.dataset.id || u.uuid(), name, birth_date: u.$('#c-birth').value || null, data: {} });
    if (!el.dataset.id) { await S().setChild(r.id); if (!S().items('checklist_items').length) await S().seedDefaults(r.id); }
    UI.closeSheet(); UI.render();
  };
  UI.actions['c-del'] = async (el) => {
    if (!UI.confirm('Supprimer cet enfant et masquer ses données ?')) return;
    await S().remove('children', el.dataset.id);
    const k = S().children()[0]; await S().setChild(k ? k.id : null);
    UI.closeSheet(); UI.render();
  };

  // ---------- élément de checklist ----------
  const KINDS = [['daily', 'Chaque jour'], ['weekdays', 'Certains jours'], ['every_n_days', 'Tous les N jours'], ['once', 'Une seule fois (date)']];
  const CATS = ['Santé', 'Soins', 'Vaccin', 'Rendez-vous', 'Autre'];
  let ci = null;
  F.checkItem = function (it, preset) {
    ci = it ? JSON.parse(JSON.stringify(it)) : Object.assign({ id: u.uuid(), title: '', category: 'Santé', kind: 'daily', schedule: { times: 1 }, remind_time: null, active: true, child_id: S().childId, sort: S().items('checklist_items').length }, preset || {});
    ci._new = !it;
    drawCI();
  };
  function drawCI() {
    const s = ci.schedule || {};
    const html = `<h2>${ci._new ? 'Nouvel élément' : 'Modifier'}</h2>
      <div class="field"><label>Intitulé</label><input class="inp" id="ci-title" value="${esc(ci.title)}" placeholder="ex. Vitamine D, Vaccin 6 mois"></div>
      <div class="field"><div class="lab">Catégorie</div><div class="chips">${CATS.map((c) => `<button class="chip ${ci.category === c ? 'on' : ''}" data-act="ci-set" data-k="category" data-v="${c}">${c}</button>`).join('')}</div></div>
      <div class="field"><div class="lab">Récurrence</div><div class="chips">${KINDS.map(([k, l]) => `<button class="chip ${ci.kind === k ? 'on' : ''}" data-act="ci-set" data-k="kind" data-v="${k}">${l}</button>`).join('')}</div></div>
      ${ci.kind === 'weekdays' ? `<div class="field"><div class="chips">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button class="chip ${(s.days || []).indexOf(d) >= 0 ? 'on' : ''}" data-act="ci-day" data-d="${d}">${u.DAYS[d]}</button>`).join('')}</div></div>` : ''}
      ${ci.kind === 'every_n_days' ? `<div class="field row"><div class="grow"><label class="small muted">Tous les</label><input class="inp" type="number" min="1" id="ci-n" value="${s.n || 2}"></div><div class="grow"><label class="small muted">À partir du</label><input class="inp" type="date" id="ci-from" value="${s.from || u.dayKey(Date.now())}"></div></div>` : ''}
      ${ci.kind === 'once' ? `<div class="field"><label>Date</label><input class="inp" type="date" id="ci-date" value="${s.date || u.dayKey(Date.now())}"></div>` : `<div class="field"><label>Nombre de fois par jour</label><input class="inp" type="number" min="1" max="12" id="ci-times" value="${s.times || 1}"></div>`}
      <div class="field"><label>Heure de rappel (notification, facultatif)</label><input class="inp" type="time" id="ci-time" value="${esc(ci.remind_time || '')}"></div>
      <div class="field toggle"><span>Actif</span><input type="checkbox" id="ci-active" ${ci.active ? 'checked' : ''}></div>
      <div class="actions">${ci._new ? '<button class="btn" data-act="close-sheet">Annuler</button>' : '<button class="btn danger" data-act="ci-del">Supprimer</button>'}<button class="btn primary" data-act="ci-save">Enregistrer</button></div>`;
    const sh = u.$('#sheet');
    if (sh && UI.sheetOpen) sh.innerHTML = '<div class="grab"></div>' + html; else UI.sheet(html);
  }
  function readCI() {
    const g = (id) => u.$('#' + id);
    ci.title = g('ci-title').value.trim();
    ci.remind_time = g('ci-time').value || null;
    ci.active = g('ci-active').checked;
    ci.schedule = ci.schedule || {};
    if (g('ci-n')) ci.schedule.n = Math.max(1, Number(g('ci-n').value) || 1);
    if (g('ci-from')) ci.schedule.from = g('ci-from').value;
    if (g('ci-date')) ci.schedule.date = g('ci-date').value;
    if (g('ci-times')) ci.schedule.times = Math.max(1, Number(g('ci-times').value) || 1);
  }
  UI.actions['ci-set'] = (el) => { readCI(); ci[el.dataset.k] = el.dataset.v; drawCI(); };
  UI.actions['ci-day'] = (el) => { readCI(); const d = Number(el.dataset.d); const a = ci.schedule.days || []; ci.schedule.days = a.indexOf(d) >= 0 ? a.filter((x) => x !== d) : a.concat([d]); drawCI(); };
  UI.actions['ci-save'] = async () => {
    readCI();
    if (!ci.title) return;
    const r = Object.assign({}, ci); delete r._new;
    await S().save('checklist_items', r);
    UI.closeSheet(); UI.refresh();
  };
  UI.actions['ci-del'] = async () => { if (!UI.confirm('Supprimer cet élément ?')) return; await S().remove('checklist_items', ci.id); UI.closeSheet(); UI.refresh(); };

  // ---------- stock ----------
  const LINKS = [['', 'Aucun (manuel)'], ['diaper', 'Chaque change'], ['bottle', 'Chaque biberon de lait en poudre']];
  let sk = null;
  F.stock = function (st) {
    sk = st ? JSON.parse(JSON.stringify(st)) : { id: u.uuid(), name: '', unit: 'unités', linked_type: '', linked_filter: {}, per_event: 1, baseline: 0, baseline_at: u.iso(Date.now()), threshold: 5 };
    sk._new = !st;
    const left = st ? PB.stats.stockLeft(st) : 0;
    UI.sheet(`<h2>${sk._new ? 'Nouveau stock' : esc(sk.name)}</h2>
      <div class="field"><label>Nom</label><input class="inp" id="s-name" value="${esc(sk.name)}" placeholder="ex. Couches taille 3"></div>
      <div class="field"><label>Unité</label><input class="inp" id="s-unit" value="${esc(sk.unit)}" placeholder="couches, doses, boîtes…"></div>
      <div class="field"><div class="lab">Diminue automatiquement à</div><div class="chips">${LINKS.map(([k, l]) => `<button class="chip ${(sk.linked_type || '') === k ? 'on' : ''}" data-act="s-link" data-v="${k}">${l}</button>`).join('')}</div></div>
      <div class="field row"><div class="grow"><label class="small muted">Quantité par utilisation</label><input class="inp" type="number" step="0.5" min="0" id="s-per" value="${sk.per_event}"></div>
      <div class="grow"><label class="small muted">Alerte sous</label><input class="inp" type="number" min="0" id="s-thr" value="${sk.threshold}"></div></div>
      <div class="field"><label>${sk._new ? 'Quantité actuelle' : `Recompter (actuellement ${u.fmtNum(left, 1)})`}</label><input class="inp" type="number" min="0" id="s-count" placeholder="${sk._new ? '0' : 'laisser vide pour ne pas changer'}"></div>
      ${sk._new ? '' : `<div class="field"><label>Réassort : ajouter</label><input class="inp" type="number" min="0" id="s-add" placeholder="ex. 60"></div>`}
      <div class="actions">${sk._new ? '<button class="btn" data-act="close-sheet">Annuler</button>' : '<button class="btn danger" data-act="s-del">Supprimer</button>'}<button class="btn primary" data-act="s-save">Enregistrer</button></div>`);
  };
  UI.actions['s-link'] = (el) => { sk.linked_type = el.dataset.v || null; sk.linked_filter = el.dataset.v === 'bottle' ? { milk: 'formula' } : {}; u.$$('[data-act="s-link"]').forEach((b) => b.classList.toggle('on', b === el)); };
  UI.actions['s-save'] = async () => {
    sk.name = u.$('#s-name').value.trim() || 'Stock';
    sk.unit = u.$('#s-unit').value.trim() || 'unités';
    sk.per_event = Number(u.$('#s-per').value) || 1;
    sk.threshold = Number(u.$('#s-thr').value) || 0;
    const count = u.$('#s-count').value, add = u.$('#s-add') ? u.$('#s-add').value : '';
    const current = sk._new ? 0 : PB.stats.stockLeft(sk);
    if (count !== '') { sk.baseline = Number(count); sk.baseline_at = u.iso(Date.now()); }
    else if (add !== '' && !sk._new) { sk.baseline = current + Number(add); sk.baseline_at = u.iso(Date.now()); }
    const r = Object.assign({}, sk); delete r._new;
    if (!r.linked_type) r.linked_type = null;
    await S().save('stocks', r);
    UI.closeSheet(); UI.refresh();
  };
  UI.actions['s-del'] = async () => { if (!UI.confirm('Supprimer ce stock ?')) return; await S().remove('stocks', sk.id); UI.closeSheet(); UI.refresh(); };
})();
