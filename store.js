/* P'tit Bout — données locales + synchronisation
 *
 * Principe "hors-ligne d'abord" :
 *  1. toute saisie est enregistrée immédiatement sur le téléphone (IndexedDB)
 *  2. elle est placée dans une file d'envoi (outbox)
 *  3. la file est envoyée à Supabase dès que le réseau le permet
 *  4. les changements des autres arrivent par le temps réel (WebSocket)
 *     + une synchro de secours toutes les 30 s quand l'app est ouverte
 */
(function () {
  const PB = (window.PB = window.PB || {});
  const u = PB.u;

  const TABLES = ['children', 'events', 'checklist_items', 'stocks'];
  const COLUMNS = {
    children: ['id', 'household_id', 'name', 'birth_date', 'data', 'deleted'],
    events: ['id', 'household_id', 'child_id', 'type', 'start_at', 'end_at', 'data', 'note', 'author_name', 'deleted'],
    checklist_items: ['id', 'household_id', 'child_id', 'title', 'category', 'kind', 'schedule', 'remind_time', 'active', 'sort', 'deleted'],
    stocks: ['id', 'household_id', 'name', 'unit', 'linked_type', 'linked_filter', 'per_event', 'baseline', 'baseline_at', 'threshold', 'deleted'],
  };
  const DEFAULTS = { volumeUnit: 'cl', theme: 'auto', wakeWindowMin: 120, nightFrom: '18:30', dayFrom: '06:00' };

  // ---------------- Stockage (IndexedDB, repli localStorage) ----------------
  const STORES = ['meta', 'households', 'members'].concat(TABLES);
  const DB = {
    db: null,
    async open() {
      if (!window.indexedDB) return;
      this.db = await new Promise((resolve) => {
        let req;
        try { req = indexedDB.open('ptitbout', 1); } catch (e) { return resolve(null); }
        req.onupgradeneeded = () => {
          const db = req.result;
          STORES.forEach((s) => {
            if (!db.objectStoreNames.contains(s)) {
              const os = db.createObjectStore(s, { keyPath: s === 'meta' ? 'k' : 'id' });
              if (s !== 'meta' && s !== 'households') os.createIndex('hh', 'household_id');
            }
          });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      });
    },
    _tx(store, mode, fn) {
      return new Promise((resolve, reject) => {
        const tx = this.db.transaction(store, mode);
        const os = tx.objectStore(store);
        let out;
        Promise.resolve(fn(os)).then((v) => (out = v));
        tx.oncomplete = () => resolve(out);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    },
    _ls(store) { try { return JSON.parse(localStorage.getItem('pb.' + store) || '{}'); } catch (e) { return {}; } },
    _lsSave(store, obj) { try { localStorage.setItem('pb.' + store, JSON.stringify(obj)); } catch (e) { console.warn('stockage plein', e); } },
    async getMeta(k) {
      if (!this.db) { const o = this._ls('meta'); return o[k]; }
      return this._tx('meta', 'readonly', (os) => new Promise((r) => { const q = os.get(k); q.onsuccess = () => r(q.result ? q.result.v : undefined); q.onerror = () => r(undefined); }));
    },
    async setMeta(k, v) {
      if (!this.db) { const o = this._ls('meta'); o[k] = v; this._lsSave('meta', o); return; }
      return this._tx('meta', 'readwrite', (os) => { os.put({ k, v }); });
    },
    async putMany(store, rows) {
      if (!rows.length) return;
      if (!this.db) { const o = this._ls(store); rows.forEach((r) => (o[r.id] = r)); this._lsSave(store, o); return; }
      return this._tx(store, 'readwrite', (os) => { rows.forEach((r) => os.put(r)); });
    },
    async delMany(store, ids) {
      if (!ids.length) return;
      if (!this.db) { const o = this._ls(store); ids.forEach((id) => delete o[id]); this._lsSave(store, o); return; }
      return this._tx(store, 'readwrite', (os) => { ids.forEach((id) => os.delete(id)); });
    },
    async all(store, hh) {
      if (!this.db) { return Object.values(this._ls(store)).filter((r) => !hh || r.household_id === hh || r.id === hh); }
      return this._tx(store, 'readonly', (os) => new Promise((r) => {
        const q = hh && store !== 'households' ? os.index('hh').getAll(hh) : os.getAll();
        q.onsuccess = () => r(q.result || []); q.onerror = () => r([]);
      }));
    },
  };

  // ---------------- Store ----------------
  const listeners = new Set();
  const S = {
    ready: false,
    api: null,          // client Supabase (null = mode local)
    hh: null,           // foyer courant
    me: { name: '' },
    settings: Object.assign({}, DEFAULTS),
    rows: { children: new Map(), events: new Map(), checklist_items: new Map(), stocks: new Map(), members: new Map() },
    outbox: [],         // [{table, id}]
    cursors: {},
    status: { online: null, live: 'off', syncing: false, lastSync: null, error: null, pending: 0 },
    childId: null,
    _lv: 0,
  };

  function emit(what, info) { listeners.forEach((fn) => { try { fn(what, info); } catch (e) { console.error(e); } }); }
  S.on = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
  S.setting = (k) => (S.settings[k] != null ? S.settings[k] : DEFAULTS[k]);
  S.setSetting = async (k, v) => { S.settings[k] = v; await DB.setMeta('settings', S.settings); emit('settings'); };

  S.config = function () {
    const c = window.PB_CONFIG || {};
    return S._cfg && S._cfg.url ? S._cfg : (c.SUPABASE_URL && c.SUPABASE_KEY ? { url: c.SUPABASE_URL, key: c.SUPABASE_KEY } : null);
  };

  S.init = async function () {
    await DB.open();
    S._cfg = (await DB.getMeta('config')) || null;
    S.settings = Object.assign({}, DEFAULTS, (await DB.getMeta('settings')) || {});
    S.me = (await DB.getMeta('me')) || { name: '' };
    S.mode = (await DB.getMeta('mode')) || null; // 'remote' | 'local'
    const cfg = S.config();
    if (cfg && S.mode !== 'local') {
      const session = await DB.getMeta('session');
      S.api = new PB.Supa(cfg.url, cfg.key, (s) => DB.setMeta('session', s), session);
    }
    const hhId = await DB.getMeta('hh');
    if (hhId) await S._loadHousehold(hhId);
    S.ready = true;
    S._startLoops();
    emit('ready');
  };

  S._loadHousehold = async function (hhId) {
    const hhs = await DB.all('households');
    S.hh = hhs.find((h) => h.id === hhId) || null;
    if (!S.hh) return;
    for (const t of TABLES.concat(['members'])) {
      S.rows[t] = new Map();
      (await DB.all(t, hhId)).forEach((r) => S.rows[t].set(r.id, r));
    }
    S.outbox = (await DB.getMeta('outbox:' + hhId)) || [];
    S.cursors = (await DB.getMeta('cursors:' + hhId)) || {};
    S.status.pending = S.outbox.length;
    S.childId = (await DB.getMeta('child:' + hhId)) || null;
    if (!S.child()) { const c = S.children()[0]; S.childId = c ? c.id : null; }
    if (S.api) S._startRealtime();
  };

  S.households = () => DB.all('households');

  S.switchHousehold = async function (id) {
    await DB.setMeta('hh', id);
    if (S._rt) { S._rt.close(); S._rt = null; }
    await S._loadHousehold(id);
    emit('household');
    S.sync();
  };

  // ---------------- Accès ----------------
  S.children = () => Array.from(S.rows.children.values()).filter((c) => !c.deleted).sort((a, b) => (a.birth_date || '').localeCompare(b.birth_date || ''));
  S.child = () => (S.childId && S.rows.children.get(S.childId) && !S.rows.children.get(S.childId).deleted ? S.rows.children.get(S.childId) : null);
  S.setChild = async (id) => { S.childId = id; await DB.setMeta('child:' + S.hh.id, id); emit('child'); };
  S.members = () => Array.from(S.rows.members.values()).sort((a, b) => (a.joined_at || '').localeCompare(b.joined_at || ''));
  S.myId = () => (S.api ? S.api.userId() : 'local');
  S.myRole = () => { const m = S.rows.members.get(S.hh.id + ':' + S.myId()); return m ? m.role : S.api ? 'family' : 'parent'; };
  S.canWrite = () => S.myRole() !== 'viewer';

  // événements de l'enfant courant (non supprimés), filtrables
  S.events = function (filter) {
    const cid = S.childId;
    const out = [];
    S.rows.events.forEach((e) => {
      if (e.deleted) return;
      if (e.child_id && cid && e.child_id !== cid) return;
      if (filter && !filter(e)) return;
      out.push(e);
    });
    return out.sort((a, b) => u.ts(b.start_at) - u.ts(a.start_at));
  };
  S.running = (type) => S.events((e) => !e.end_at && PB.types.get(e.type).timer && (!type || e.type === type));
  S.items = (table) => Array.from(S.rows[table].values()).filter((r) => !r.deleted);

  // ---------------- Écriture ----------------
  S.save = async function (table, row) {
    if (!S.canWrite()) throw new Error('Lecture seule');
    const prev = S.rows[table].get(row.id);
    const r = Object.assign({}, prev || {}, row, { household_id: S.hh.id, _lv: ++S._lv });
    if (!r.id) r.id = u.uuid();
    if (table === 'events') {
      if (!prev) { r.created_by = S.myId(); r.author_name = S.me.name; r.created_at = u.iso(Date.now()); }
      r.data = r.data || {};
    }
    if (r.deleted == null) r.deleted = false;
    r.updated_at = r.updated_at || u.iso(Date.now());
    S.rows[table].set(r.id, r);
    await DB.putMany(table, [r]);
    if (!S.outbox.find((o) => o.table === table && o.id === r.id)) S.outbox.push({ table, id: r.id });
    await DB.setMeta('outbox:' + S.hh.id, S.outbox);
    S.status.pending = S.outbox.length;
    emit('data', { table, row: r, local: true });
    S._flushSoon();
    return r;
  };
  S.remove = (table, id) => { const r = S.rows[table].get(id); return r ? S.save(table, { id, deleted: true }) : null; };

  // ---------------- Foyer ----------------
  S.setMe = async (name) => {
    S.me = { name };
    await DB.setMeta('me', S.me);
    if (S.api && S.hh) {
      try { await S.api.patch('members', `household_id=eq.${S.hh.id}&user_id=eq.${S.myId()}`, { display_name: name }); S.sync(); } catch (e) { console.warn(e); }
    }
    emit('settings');
  };

  S.setConfig = async function (url, key) {
    S._cfg = url ? { url: url.trim(), key: key.trim() } : null;
    await DB.setMeta('config', S._cfg);
    await DB.setMeta('session', null);
    S.api = S._cfg ? new PB.Supa(S._cfg.url, S._cfg.key, (s) => DB.setMeta('session', s), null) : null;
  };
  S.setMode = async (m) => { S.mode = m; await DB.setMeta('mode', m); if (m === 'local') S.api = null; };

  async function adoptHousehold(h, meRow) {
    await DB.putMany('households', [h]);
    if (meRow) await DB.putMany('members', [meRow]);
    await DB.setMeta('hh', h.id);
    if (S._rt) { S._rt.close(); S._rt = null; }
    await S._loadHousehold(h.id);
  }

  S.createHousehold = async function (familyName, myName, child, creationCode) {
    await S.setMe(myName);
    let h;
    if (S.api) {
      await S.api.ensureSession();
      h = await S.api.rpc('create_household', { p_name: familyName, p_display_name: myName, p_code: creationCode || '' });
    } else {
      h = { id: u.uuid(), name: familyName || 'Notre famille', join_code: '(local)', settings: {}, created_at: u.iso(Date.now()) };
    }
    await adoptHousehold(h, { id: h.id + ':' + S.myId(), household_id: h.id, user_id: S.myId(), display_name: myName, role: 'parent', joined_at: u.iso(Date.now()) });
    if (child && child.name) {
      const c = await S.save('children', { id: u.uuid(), name: child.name, birth_date: child.birth_date || null, data: {} });
      await S.setChild(c.id);
      await S.seedDefaults(c.id);
    }
    emit('household');
    await S.sync();
    return h;
  };

  S.joinHousehold = async function (code, myName) {
    if (!S.api) throw new Error('Synchronisation non configurée');
    await S.setMe(myName);
    await S.api.ensureSession();
    const h = await S.api.rpc('join_household', { p_code: code, p_display_name: myName });
    if (!h || !h.id) throw new Error('Code invalide');
    await adoptHousehold(h, null);
    emit('household');
    await S.sync();
    if (!S.child()) { const c = S.children()[0]; if (c) await S.setChild(c.id); }
    return h;
  };

  S.leaveHousehold = async function () {
    const id = S.hh.id;
    if (S.api) { try { await S.api.rpc('leave_household', { p_household: id }); } catch (e) { console.warn(e); } }
    if (S._rt) { S._rt.close(); S._rt = null; }
    for (const t of TABLES.concat(['members'])) await DB.delMany(t, Array.from(S.rows[t].keys()));
    await DB.delMany('households', [id]);
    await DB.setMeta('hh', null);
    S.hh = null;
    TABLES.concat(['members']).forEach((t) => (S.rows[t] = new Map()));
    S.outbox = [];
    emit('household');
  };

  S.regenerateCode = async function () {
    const c = await S.api.rpc('regenerate_join_code', { p_household: S.hh.id });
    S.hh.join_code = typeof c === 'string' ? c : c && c.regenerate_join_code;
    await DB.putMany('households', [S.hh]);
    emit('household');
  };
  S.setMemberRole = async function (userId, role) {
    await S.api.rpc('set_member_role', { p_household: S.hh.id, p_user: userId, p_role: role });
    await S.sync();
  };

  // Checklist par défaut (modifiable ensuite)
  S.seedDefaults = async function (childId) {
    const defs = [
      { title: 'Vitamine D', category: 'Santé', kind: 'daily', remind_time: '09:00' },
      { title: 'Mouche-nez', category: 'Soins', kind: 'daily', remind_time: null },
      { title: 'Prise de température', category: 'Santé', kind: 'daily', remind_time: null, active: false },
    ];
    let i = 0;
    for (const d of defs) {
      await S.save('checklist_items', Object.assign({ id: u.uuid(), child_id: childId, schedule: { times: 1 }, active: true, sort: i++ }, d));
    }
    await S.save('stocks', { id: u.uuid(), name: 'Couches', unit: 'couches', linked_type: 'diaper', linked_filter: {}, per_event: 1, baseline: 0, baseline_at: u.iso(Date.now()), threshold: 10 });
  };

  // ---------------- Synchronisation ----------------
  function clean(table, r) {
    const o = {};
    COLUMNS[table].forEach((c) => (o[c] = r[c] === undefined ? null : r[c]));
    if (o.data === null && 'data' in o) o.data = {};
    if (o.schedule === null && 'schedule' in o) o.schedule = {};
    if (o.linked_filter === null && 'linked_filter' in o) o.linked_filter = {};
    if (o.deleted === null) o.deleted = false;
    if ('active' in o && o.active === null) o.active = true;
    if ('sort' in o && o.sort === null) o.sort = 0;
    if ('per_event' in o && o.per_event === null) o.per_event = 1;
    if ('baseline' in o && o.baseline === null) o.baseline = 0;
    if ('threshold' in o && o.threshold === null) o.threshold = 0;
    if ('kind' in o && o.kind === null) o.kind = 'daily';
    if ('unit' in o && o.unit === null) o.unit = 'unités';
    if ('baseline_at' in o && o.baseline_at === null) o.baseline_at = u.iso(Date.now());
    return o;
  }

  S._flushSoon = u.debounce(() => S.sync({ pushOnly: true }), 300);

  async function push() {
    if (!S.outbox.length) return;
    // enfants d'abord (clé étrangère), puis le reste
    for (const table of ['children', 'checklist_items', 'stocks', 'events']) {
      const items = S.outbox.filter((o) => o.table === table);
      for (let i = 0; i < items.length; i += 200) {
        const chunk = items.slice(i, i + 200);
        const rows = chunk.map((o) => S.rows[table].get(o.id)).filter(Boolean);
        const versions = new Map(rows.map((r) => [r.id, r._lv]));
        let result;
        try {
          result = await S.api.upsert(table, rows.map((r) => clean(table, r)));
        } catch (e) {
          if (e.network || !e.status || e.status >= 500 || e.status === 401) throw e;
          // refus définitif (droits, données invalides) : on retire de la file
          console.error('Refus serveur', table, e);
          S.status.error = 'Une saisie a été refusée par le serveur : ' + e.message;
          result = [];
        }
        const merged = [];
        (result || []).forEach((sr) => {
          const local = S.rows[table].get(sr.id);
          if (local && local._lv !== versions.get(sr.id)) return; // modifié entre-temps
          merged.push(sr);
          S.rows[table].set(sr.id, sr);
        });
        await DB.putMany(table, merged);
        S.outbox = S.outbox.filter((o) => !(o.table === table && versions.has(o.id) && (!S.rows[table].get(o.id) || S.rows[table].get(o.id)._lv === undefined || S.rows[table].get(o.id)._lv === versions.get(o.id))));
        await DB.setMeta('outbox:' + S.hh.id, S.outbox);
        S.status.pending = S.outbox.length;
      }
    }
  }

  async function pull() {
    const hh = S.hh.id;
    const firstSync = !S.cursors.events;
    const incoming = [];
    for (const table of TABLES) {
      let cursor = S.cursors[table] || '1970-01-01T00:00:00Z';
      const since = u.iso(u.ts(cursor) - 2 * u.MIN);
      let after = since;
      for (let guard = 0; guard < 50; guard++) {
        const rows = await S.api.select(table, `household_id=eq.${hh}&updated_at=gt.${encodeURIComponent(after)}&order=updated_at.asc&limit=1000`);
        const toPut = [];
        rows.forEach((r) => {
          if (S.outbox.find((o) => o.table === table && o.id === r.id)) return;
          const prev = S.rows[table].get(r.id);
          if (prev && prev.updated_at === r.updated_at) return;
          if (table === 'events' && !prev && !firstSync && r.created_by !== S.myId() && !r.deleted && r.type !== 'check') incoming.push(r);
          S.rows[table].set(r.id, r);
          toPut.push(r);
        });
        await DB.putMany(table, toPut);
        if (rows.length) {
          const last = rows[rows.length - 1].updated_at;
          if (u.ts(last) > u.ts(cursor)) cursor = last;
          after = last;
        }
        if (rows.length < 1000) break;
      }
      S.cursors[table] = cursor;
    }
    await DB.setMeta('cursors:' + hh, S.cursors);

    // membres (petite table : rechargée entièrement)
    const members = await S.api.select('members', `household_id=eq.${hh}`);
    const newMap = new Map();
    members.forEach((m) => newMap.set(m.household_id + ':' + m.user_id, Object.assign({ id: m.household_id + ':' + m.user_id }, m)));
    await DB.delMany('members', Array.from(S.rows.members.keys()).filter((k) => !newMap.has(k)));
    await DB.putMany('members', Array.from(newMap.values()));
    S.rows.members = newMap;

    const hs = await S.api.select('households', `id=eq.${hh}`);
    if (!hs.length) { S.status.error = "Vous ne faites plus partie de ce foyer."; emit('removed'); return; }
    S.hh = hs[0];
    await DB.putMany('households', [S.hh]);
    return incoming;
  }

  let syncing = null, again = false;
  S.sync = async function (opts) {
    if (!S.hh || !S.api) { emit('status'); return; }
    if (syncing) { again = true; return syncing; }
    S.status.syncing = true; emit('status');
    syncing = (async () => {
      try {
        try { await S.api.ensureSession(); } catch (e) {
          if (e.sessionLost && S.hh.join_code) {
            await S.api.signInAnonymously();
            await S.api.rpc('join_household', { p_code: S.hh.join_code, p_display_name: S.me.name || 'Moi' });
          } else throw e;
        }
        await push();
        if (!opts || !opts.pushOnly || !S.status.lastSync) {
          const incoming = await pull();
          if (incoming && incoming.length) emit('incoming', incoming);
        }
        S.status.online = true;
        S.status.lastSync = Date.now();
        if (S.status.error && S.status.error.indexOf('refusée') < 0) S.status.error = null;
      } catch (e) {
        if (e.network) S.status.online = false;
        else { S.status.error = e.message; console.error(e); }
      } finally {
        S.status.syncing = false;
        syncing = null;
        emit('data', { remote: true });
        emit('status');
        if (again) { again = false; setTimeout(() => S.sync(), 50); }
      }
    })();
    return syncing;
  };

  S._startRealtime = function () {
    if (!S.api || !S.hh || S._rt) return;
    const hh = S.hh.id;
    const trigger = u.debounce(() => S.sync(), 400);
    S._rt = S.api.realtime(hh, ['households', 'members'].concat(TABLES), trigger, (st) => { S.status.live = st; emit('status'); });
  };

  S._startLoops = function () {
    setInterval(() => { if (document.visibilityState === 'visible') S.sync(); }, 30000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') { S.sync(); if (S._rt) S._rt.reconnectNow(); }
    });
    window.addEventListener('online', () => S.sync());
    if (S.hh) S.sync();
  };

  // Export brut (sauvegarde)
  S.exportJSON = function () {
    const out = { household: S.hh, exported_at: u.iso(Date.now()) };
    TABLES.forEach((t) => (out[t] = Array.from(S.rows[t].values()).filter((r) => !r.deleted).map((r) => clean(t, r))));
    return JSON.stringify(out, null, 1);
  };

  PB.store = S;
})();
