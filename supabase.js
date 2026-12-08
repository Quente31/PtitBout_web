/* P'tit Bout — client Supabase minimal (sans dépendance)
 * Auth anonyme + REST (PostgREST) + RPC + temps réel (WebSocket Phoenix v1).
 */
(function () {
  const PB = (window.PB = window.PB || {});

  class ApiError extends Error {
    constructor(status, body) {
      super((body && (body.message || body.msg || body.error_description || body.error)) || `HTTP ${status}`);
      this.status = status; this.body = body;
    }
  }

  function Supa(url, key, persistSession, initialSession) {
    this.url = url.replace(/\/+$/, '');
    this.key = key;
    this.session = initialSession || null;
    this.persist = persistSession || function () {};
    this._refreshing = null;
  }

  Supa.prototype._fetch = async function (path, opts) {
    opts = opts || {};
    const headers = Object.assign({ apikey: this.key, 'Content-Type': 'application/json' }, opts.headers || {});
    if (opts.auth !== false && this.session) headers.Authorization = 'Bearer ' + this.session.access_token;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), opts.timeout || 20000) : null;
    let res;
    try {
      res = await fetch(this.url + path, { method: opts.method || 'GET', headers, body: opts.body == null ? undefined : JSON.stringify(opts.body), signal: ctrl ? ctrl.signal : undefined });
    } catch (e) {
      const err = new Error('network'); err.network = true; throw err;
    } finally { if (timer) clearTimeout(timer); }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    if (!res.ok) throw new ApiError(res.status, data);
    return data;
  };

  // ---------- Auth ----------
  Supa.prototype._setSession = function (s) {
    if (s && s.access_token) {
      if (!s.expires_at && s.expires_in) s.expires_at = Math.floor(Date.now() / 1000) + s.expires_in;
      this.session = { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, user: s.user ? { id: s.user.id } : this.session && this.session.user };
    } else this.session = null;
    this.persist(this.session);
    if (this.onToken && this.session) this.onToken(this.session.access_token);
  };

  Supa.prototype.signInAnonymously = async function () {
    const data = await this._fetch('/auth/v1/signup', { method: 'POST', body: { data: {} }, auth: false });
    if (!data || !data.access_token) throw new Error('Connexion anonyme refusée. Vérifiez que "Allow anonymous sign-ins" est activé dans Supabase.');
    this._setSession(data);
    return this.session;
  };

  Supa.prototype.refresh = async function () {
    if (!this.session || !this.session.refresh_token) throw new Error('no session');
    if (this._refreshing) return this._refreshing;
    this._refreshing = (async () => {
      try {
        const data = await this._fetch('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: this.session.refresh_token }, auth: false });
        this._setSession(data);
      } finally { this._refreshing = null; }
    })();
    return this._refreshing;
  };

  Supa.prototype.ensureSession = async function () {
    if (!this.session) return this.signInAnonymously();
    const now = Math.floor(Date.now() / 1000);
    if (!this.session.expires_at || this.session.expires_at - 90 < now) {
      try { await this.refresh(); } catch (e) {
        if (e.network) throw e;
        // jeton de rafraîchissement invalide → nouvelle identité (il faudra rejoindre à nouveau)
        this._setSession(null);
        const err = new Error('session_lost'); err.sessionLost = true; throw err;
      }
    }
    return this.session;
  };

  Supa.prototype.userId = function () { return this.session && this.session.user && this.session.user.id; };

  Supa.prototype._authed = async function (path, opts) {
    await this.ensureSession();
    try { return await this._fetch(path, opts); } catch (e) {
      if (e.status === 401) { await this.refresh(); return this._fetch(path, opts); }
      throw e;
    }
  };

  // ---------- REST ----------
  Supa.prototype.select = function (table, query) {
    return this._authed(`/rest/v1/${table}?${query || 'select=*'}`, { headers: { Accept: 'application/json' } });
  };
  Supa.prototype.upsert = function (table, rows) {
    return this._authed(`/rest/v1/${table}?on_conflict=id`, {
      method: 'POST', body: rows,
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    });
  };
  Supa.prototype.patch = function (table, query, values) {
    return this._authed(`/rest/v1/${table}?${query}`, { method: 'PATCH', body: values, headers: { Prefer: 'return=representation' } });
  };
  Supa.prototype.rpc = async function (fn, args) {
    const r = await this._authed(`/rest/v1/rpc/${fn}`, { method: 'POST', body: args || {} });
    return Array.isArray(r) && r.length === 1 && typeof r[0] === 'object' ? r[0] : r;
  };

  // ---------- Temps réel ----------
  // Sur chaque changement reçu, on appelle onChange() → l'app relance une synchro.
  Supa.prototype.realtime = function (householdId, tables, onChange, onStatus) {
    const self = this;
    let ws = null, hb = null, ref = 0, closed = false, retry = 0, reconnectTimer = null;
    const topic = 'realtime:pb-' + householdId;
    const wsUrl = this.url.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(this.key) + '&vsn=1.0.0';

    function send(event, payload, t) {
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ topic: t || topic, event, payload, ref: String(++ref), join_ref: '1' }));
    }
    function connect() {
      if (closed) return;
      try { ws = new WebSocket(wsUrl); } catch (e) { schedule(); return; }
      ws.onopen = async function () {
        retry = 0;
        try { await self.ensureSession(); } catch (e) { /* hors-ligne */ }
        const pc = tables.map((t) => ({ event: '*', schema: 'public', table: t, filter: (t === 'households' ? 'id' : 'household_id') + '=eq.' + householdId }));
        send('phx_join', { config: { broadcast: { self: false }, presence: { key: '' }, postgres_changes: pc }, access_token: self.session && self.session.access_token });
        clearInterval(hb);
        hb = setInterval(() => send('heartbeat', {}, 'phoenix'), 25000);
      };
      ws.onmessage = function (m) {
        let msg; try { msg = JSON.parse(m.data); } catch (e) { return; }
        if (msg.event === 'postgres_changes') onChange && onChange(msg.payload);
        else if (msg.event === 'phx_reply' && msg.topic === topic) onStatus && onStatus(msg.payload && msg.payload.status === 'ok' ? 'live' : 'error');
        else if (msg.event === 'system' && msg.payload && msg.payload.status === 'ok') onStatus && onStatus('live');
        else if (msg.event === 'phx_error' || msg.event === 'phx_close') onStatus && onStatus('error');
      };
      ws.onclose = function () { clearInterval(hb); onStatus && onStatus('off'); schedule(); };
      ws.onerror = function () { /* onclose suit */ };
    }
    function schedule() {
      if (closed) return;
      clearTimeout(reconnectTimer);
      retry = Math.min(retry + 1, 6);
      reconnectTimer = setTimeout(connect, 1000 * Math.pow(2, retry));
    }
    self.onToken = (tok) => send('access_token', { access_token: tok });
    connect();
    return {
      close() { closed = true; clearInterval(hb); clearTimeout(reconnectTimer); try { ws && ws.close(); } catch (e) {} },
      reconnectNow() { if (!ws || ws.readyState > 1) { retry = 0; clearTimeout(reconnectTimer); connect(); } },
    };
  };

  PB.Supa = Supa;
  PB.ApiError = ApiError;
})();
