/* P'tit Bout — coque de l'interface : navigation, feuilles, toasts, accueil */
(function () {
  const PB = (window.PB = window.PB || {});
  const u = PB.u, esc = u.esc;
  const S = () => PB.store;

  const UI = (PB.ui = {
    tab: 'today',
    views: {},          // tab -> function(root)
    actions: {},        // data-act -> handler(el, ev)
    state: { day: u.startOfDay(Date.now()), recapMode: 'day', recapDay: u.startOfDay(Date.now()), checkDay: u.startOfDay(Date.now()) },
    sheetOpen: false,
  });

  const TABS = [
    ['today', '🏠', "Aujourd'hui"],
    ['recap', '📊', 'Récap'],
    ['checklist', '✅', 'Checklist'],
    ['health', '🩺', 'Santé'],
    ['more', '⚙️', 'Plus'],
  ];

  // ---------- rendu ----------
  UI.render = function () {
    const app = u.$('#app');
    const st = S();
    applyTheme();
    if (!st.ready) { app.innerHTML = '<div class="hero"><div class="logo">🍼</div><p class="muted">Chargement…</p></div>'; return; }
    if (!st.hh) { UI.renderOnboarding(app); return; }
    if (!u.$('#view')) {
      app.innerHTML = `
        <header class="top">
          <button class="who" data-act="pick-child"><b id="who-name"></b><span id="who-age"></span></button>
          <button class="sync" data-act="sync-info"><span class="dot" id="sync-dot"></span><span id="sync-txt"></span></button>
        </header>
        <main id="view"></main>
        <nav class="tabs">${TABS.map(([id, i, l]) => `<button data-act="tab" data-tab="${id}"><span class="i">${i}</span>${l}</button>`).join('')}</nav>`;
    }
    UI.renderHeader();
    UI.renderStatus();
    u.$$('nav.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === UI.tab));
    const view = u.$('#view');
    const scroll = window.scrollY;
    view.innerHTML = '';
    (UI.views[UI.tab] || UI.views.today)(view);
    PB.charts.wire(view);
    if (UI._keepScroll) window.scrollTo(0, scroll);
    UI._keepScroll = false;
  };
  UI.refresh = function () { UI._keepScroll = true; UI.render(); };

  UI.renderHeader = function () {
    const c = S().child();
    const n = u.$('#who-name'), a = u.$('#who-age');
    if (!n) return;
    n.textContent = c ? c.name : 'Ajouter un enfant';
    a.textContent = c && c.birth_date ? u.ageLabel(c.birth_date) + (S().children().length > 1 ? ' · changer ▾' : '') : S().hh.name;
  };

  UI.renderStatus = function () {
    const st = S().status, dot = u.$('#sync-dot'), txt = u.$('#sync-txt');
    if (!dot) return;
    let cls = 'ok', t = 'Synchro';
    if (!S().api) { cls = ''; t = 'Local'; }
    else if (st.online === false) { cls = 'off'; t = st.pending ? `Hors-ligne · ${st.pending}` : 'Hors-ligne'; }
    else if (st.error) { cls = 'warn'; t = 'Erreur'; }
    else if (st.pending) { cls = 'warn'; t = `Envoi ${st.pending}`; }
    else if (st.live === 'live') { t = 'En direct'; }
    dot.className = 'dot ' + cls;
    txt.textContent = t;
  };

  function applyTheme() {
    const pref = S().ready ? S().setting('theme') : 'auto';
    const dark = pref === 'dark' || (pref === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (window.PBNative && PBNative.setDark) { try { PBNative.setDark(dark); } catch (e) {} }
  }
  UI.applyTheme = applyTheme;

  // ---------- feuille (bas de l'écran) ----------
  UI.sheet = function (html, onMount) {
    UI.closeSheet(true);
    const scrim = document.createElement('div'); scrim.className = 'scrim'; scrim.dataset.act = 'close-sheet';
    const sh = document.createElement('div'); sh.className = 'sheet'; sh.id = 'sheet';
    sh.innerHTML = '<div class="grab"></div>' + html;
    document.body.append(scrim, sh);
    UI.sheetOpen = true;
    requestAnimationFrame(() => { scrim.classList.add('open'); sh.classList.add('open'); });
    if (onMount) onMount(sh);
    return sh;
  };
  UI.closeSheet = function (instant) {
    const sh = u.$('#sheet'), sc = u.$('.scrim');
    UI.sheetOpen = false;
    if (!sh) return;
    if (instant) { sh.remove(); sc && sc.remove(); return; }
    sh.classList.remove('open'); sc && sc.classList.remove('open');
    setTimeout(() => { sh.remove(); sc && sc.remove(); }, 200);
  };
  UI.back = function () {
    if (UI.sheetOpen) { UI.closeSheet(); return true; }
    if (S().hh && UI.tab !== 'today') { UI.go('today'); return true; }
    return false;
  };

  let toastTimer;
  UI.toast = function (msg, ms) {
    let t = u.$('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.append(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms || 2600);
  };

  UI.go = function (tab) { UI.tab = tab; window.scrollTo(0, 0); UI.render(); };
  UI.confirm = function (msg) { return window.confirm(msg); };

  // ---------- délégation des clics ----------
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const fn = UI.actions[el.dataset.act];
    if (fn) { ev.preventDefault(); fn(el, ev); }
  });
  // appui long (saisie manuelle sur les boutons chrono)
  let lpTimer = null, lpFired = false;
  document.addEventListener('touchstart', (ev) => {
    const el = ev.target.closest('[data-long]');
    if (!el) return;
    lpFired = false;
    lpTimer = setTimeout(() => { lpFired = true; PB.native.vibrate(); const fn = UI.actions[el.dataset.long]; fn && fn(el); }, 550);
  }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach((n) => document.addEventListener(n, () => clearTimeout(lpTimer), { passive: true }));
  document.addEventListener('click', (ev) => { if (lpFired && ev.target.closest('[data-long]')) { ev.stopPropagation(); ev.preventDefault(); lpFired = false; } }, true);
  document.addEventListener('contextmenu', (ev) => { const el = ev.target.closest('[data-long]'); if (el) { ev.preventDefault(); const fn = UI.actions[el.dataset.long]; fn && fn(el); } });

  UI.actions.tab = (el) => UI.go(el.dataset.tab);
  UI.actions['close-sheet'] = () => UI.closeSheet();
  UI.actions['sync-info'] = () => UI.go('more');
  UI.actions['pick-child'] = () => {
    const kids = S().children();
    if (kids.length === 0) { PB.forms.child(); return; }
    if (kids.length === 1) return;
    UI.sheet(`<h2>Choisir l'enfant</h2>${kids.map((c) => `<button class="btn block ${c.id === S().childId ? 'primary' : ''}" style="margin-bottom:8px" data-act="set-child" data-id="${c.id}">${esc(c.name)}</button>`).join('')}`);
  };
  UI.actions['set-child'] = async (el) => { await S().setChild(el.dataset.id); UI.closeSheet(); UI.render(); };

  // ---------- Accueil / configuration ----------
  UI.onb = { step: 'welcome', err: '' };
  UI.renderOnboarding = function (app) {
    const o = UI.onb, cfg = S().config();
    const v = (id, def) => esc(o.vals && o.vals[id] != null ? o.vals[id] : def || '');
    const head = `<div class="hero"><div class="logo">🍼</div><h1>P'tit Bout</h1><p class="muted">Le carnet partagé de bébé : dodos, repas, changes, santé — synchronisé entre toute la famille.</p></div>`;
    let body = '';
    if (o.step === 'welcome') {
      body = `
        <div class="card">
          ${cfg ? `<p class="small muted">Serveur : ${esc(cfg.url.replace(/^https?:\/\//, ''))}</p>` : '<p class="small">Aucun serveur de synchronisation configuré.</p>'}
          <button class="btn primary block" data-act="onb" data-step="create" ${cfg ? '' : 'disabled'}>Créer le carnet de mon enfant</button>
          <div style="height:10px"></div>
          <button class="btn block" data-act="onb" data-step="join" ${cfg ? '' : 'disabled'}>J'ai un code d'invitation</button>
        </div>
        ${UI._prevHH ? '<button class="btn block" style="margin-bottom:12px" data-act="onb-back-hh">← Retour à mon carnet</button>' : ''}
        <div class="card">
          <button class="link" data-act="onb" data-step="server">${cfg ? 'Changer de serveur' : 'Configurer le serveur Supabase'}</button><br>
          <button class="link" data-act="onb-local">Essayer sans synchronisation (ce téléphone uniquement)</button>
        </div>`;
    } else if (o.step === 'server') {
      body = `
        <div class="card">
          <h2>Serveur Supabase</h2>
          <p class="small muted">Supabase > Project Settings > API (ou Data API). Copiez « Project URL » et la clé « anon public » ou « publishable ».</p>
          <div class="field"><label>Project URL</label><input class="inp" id="o-url" placeholder="https://xxxx.supabase.co" value="${esc(cfg ? cfg.url : '')}"></div>
          <div class="field"><label>Clé publique (anon / publishable)</label><input class="inp" id="o-key" placeholder="eyJ… ou sb_publishable_…" value="${esc(cfg ? cfg.key : '')}"></div>
          ${o.err ? `<p class="err">${esc(o.err)}</p>` : ''}
          <div class="actions row"><button class="btn grow" data-act="onb" data-step="welcome">Retour</button><button class="btn primary grow" data-act="onb-save-server">Enregistrer</button></div>
        </div>`;
    } else if (o.step === 'create') {
      body = `
        <div class="card">
          <h2>Créer le carnet</h2><div style="height:10px"></div>
          <div class="field"><label>Votre prénom (tel que les autres le verront)</label><input class="inp" id="o-me" placeholder="ex. Maman, Julie" value="${v('o-me', S().me.name)}"></div>
          <div class="field"><label>Prénom du bébé</label><input class="inp" id="o-child" placeholder="ex. Léon" value="${v('o-child')}"></div>
          <div class="field"><label>Date de naissance</label><input class="inp" id="o-birth" type="date" value="${v('o-birth')}"></div>
          <div class="field"><label>Nom du carnet / de la famille</label><input class="inp" id="o-fam" placeholder="ex. Famille Dupont" value="${v('o-fam')}"></div>
          ${S().api ? `<div class="field"><label>Code de création</label><input class="inp" id="o-ccode" value="${v('o-ccode')}" placeholder="ex. CREA-7KQ2-M9XP" autocapitalize="characters" style="text-transform:uppercase;letter-spacing:.06em"><div class="small muted" style="margin-top:4px">Fourni par la personne qui gère le serveur. Pour rejoindre un carnet existant, utilisez plutôt le code d'invitation.</div></div>` : ''}
          ${o.err ? `<p class="err">${esc(o.err)}</p>` : ''}
          <div class="actions row"><button class="btn grow" data-act="onb" data-step="welcome">Retour</button><button class="btn primary grow" data-act="onb-create">Créer</button></div>
        </div>`;
    } else if (o.step === 'join') {
      body = `
        <div class="card">
          <h2>Rejoindre un carnet</h2><div style="height:10px"></div>
          <div class="field"><label>Code d'invitation (8 caractères)</label><input class="inp" id="o-code" value="${v('o-code')}" placeholder="ex. K7PM3QXA" autocapitalize="characters" style="text-transform:uppercase;letter-spacing:.1em"></div>
          <div class="field"><label>Votre prénom (tel que les autres le verront)</label><input class="inp" id="o-me" placeholder="ex. Papy, Sophie (crèche)" value="${v('o-me', S().me.name)}"></div>
          ${o.err ? `<p class="err">${esc(o.err)}</p>` : ''}
          <div class="actions row"><button class="btn grow" data-act="onb" data-step="welcome">Retour</button><button class="btn primary grow" data-act="onb-join">Rejoindre</button></div>
        </div>`;
    }
    app.innerHTML = `<main>${head}${body}</main>`;
  };
  UI.actions['onb-back-hh'] = async () => { const id = UI._prevHH; UI._prevHH = null; await S().switchHousehold(id); UI.go('today'); };
  UI.actions.onb = (el) => { UI.onb = { step: el.dataset.step, err: '', vals: null }; UI.render(); };
  UI.actions['onb-save-server'] = async () => {
    const url = u.$('#o-url').value.trim(), key = u.$('#o-key').value.trim();
    if (!/^https?:\/\/.+/.test(url) || key.length < 20) { UI.onb.err = 'URL ou clé incomplète.'; UI.render(); return; }
    await S().setConfig(url, key);
    await S().setMode('remote');
    UI.onb = { step: 'welcome', err: '' };
    UI.render();
  };
  UI.actions['onb-local'] = async () => {
    if (!UI.confirm('Mode local : les données restent sur ce téléphone et ne seront pas partagées. Continuer ?')) return;
    await S().setMode('local');
    UI.onb = { step: 'create', err: '' };
    UI.render();
  };
  async function busy(btn, fn) {
    btn.disabled = true; const t = btn.textContent; btn.textContent = '…';
    try { await fn(); } catch (e) {
      UI.onb.vals = {}; u.$$('#app [id^="o-"]').forEach((n) => (UI.onb.vals[n.id] = n.value));
      UI.onb.err = e.network ? 'Pas de connexion au serveur. Vérifiez Internet et l\'adresse du serveur.' : (e.message || String(e));
      UI.render();
    } finally { btn.disabled = false; btn.textContent = t; }
  }
  UI.actions['onb-create'] = (btn) => busy(btn, async () => {
    const me = u.$('#o-me').value.trim(), child = u.$('#o-child').value.trim(), birth = u.$('#o-birth').value, fam = u.$('#o-fam').value.trim();
    const ccode = u.$('#o-ccode') ? u.$('#o-ccode').value.trim() : '';
    if (!me || !child) throw new Error('Indiquez votre prénom et celui du bébé.');
    if (S().api && !ccode) throw new Error('Indiquez le code de création.');
    await S().createHousehold(fam || `Carnet de ${child}`, me, { name: child, birth_date: birth || null }, ccode);
    UI._prevHH = null; UI.tab = 'today'; UI.render();
    UI.toast('Carnet créé. Invitez la famille depuis l’onglet Plus.');
  });
  UI.actions['onb-join'] = (btn) => busy(btn, async () => {
    const code = u.$('#o-code').value.trim(), me = u.$('#o-me').value.trim();
    if (!code || !me) throw new Error('Indiquez le code et votre prénom.');
    await S().joinHousehold(code, me);
    UI._prevHH = null; UI.tab = 'today'; UI.render();
    UI.toast('Bienvenue ! Les données de la famille sont synchronisées.');
  });

  // ---------- éléments communs ----------
  UI.dayNav = function (t, act) {
    const isToday = t >= u.startOfDay(Date.now());
    return `<div class="daynav"><button data-act="${act}" data-d="-1" aria-label="Jour précédent">‹</button><b>${esc(u.dateLabel(t))}</b><button data-act="${act}" data-d="1" ${isToday ? 'disabled style="opacity:.3"' : ''} aria-label="Jour suivant">›</button></div>`;
  };

  UI.eventRow = function (e, withDate) {
    const T = PB.types.get(e.type);
    const desc = T.describe(e);
    const mine = e.created_by === S().myId();
    const time = T.hasEnd && e.end_at ? `${u.hm(u.ts(e.start_at))}` : u.hm(u.ts(e.start_at));
    const endTxt = T.hasEnd ? (e.end_at ? ` → ${u.hm(u.ts(e.end_at))}` : ' → en cours') : '';
    return `<button class="ev" data-act="edit-ev" data-id="${e.id}">
      <span class="t">${withDate && u.startOfDay(u.ts(e.start_at)) !== u.startOfDay(Date.now()) ? `<span class="small muted" style="display:block;font-weight:500">${esc(u.shortDate(u.ts(e.start_at)))}</span>` : ''}${time}</span>
      <span class="ic cb-${T.color}">${T.icon}</span>
      <span class="bd"><span class="l">${esc(T.label)}</span><span class="muted small">${esc(endTxt)}</span>
        ${desc ? `<div class="d">${esc(desc)}</div>` : ''}
        ${e.note ? `<div class="n">${esc(e.note)}</div>` : ''}</span>
      <span class="by">${mine ? 'moi' : esc(e.author_name || '')}</span>
    </button>`;
  };
  UI.actions['edit-ev'] = (el) => { const e = S().rows.events.get(el.dataset.id); if (e) PB.forms.event(e.type, e); };

  UI.tile = (k, v, s, color, wide) => `<div class="tile ${wide ? 'wide' : ''} cb-${color || 'other'}"><div class="k">${k}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
})();
