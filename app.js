/* P'tit Bout — démarrage */
(function () {
  const PB = window.PB;
  const S = PB.store, UI = PB.ui;

  // Toast quand quelqu'un d'autre ajoute quelque chose
  S.on((what, info) => {
    if (what === 'incoming') {
      const items = info.slice(-3);
      const txt = items.map((e) => { const T = PB.types.get(e.type); return `${e.author_name || "Quelqu'un"} : ${T.icon} ${T.label} ${PB.u.hm(PB.u.ts(e.start_at))}`; }).join('\n');
      UI.toast(txt + (info.length > 3 ? `\n+ ${info.length - 3} autre(s)` : ''), 4000);
    }
    if (what === 'status') UI.renderStatus();
    if (what === 'data' || what === 'household' || what === 'child') {
      if (!UI.sheetOpen && S.hh) UI.refresh();
      PB.native.syncReminders();
    }
    if (what === 'removed') { UI.toast("Vous avez été retiré de ce carnet."); }
    if (what === 'settings') UI.applyTheme();
  });

  // rafraîchit les chronos
  setInterval(() => { if (S.hh && !UI.sheetOpen && (UI.tab === 'today' || S.running().length)) UI.refresh(); }, 30000);
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => UI.applyTheme());

  // Actions rapides depuis le widget / raccourcis Android
  PB.quick = function (type) {
    if (!S.ready || !S.hh) { PB._pendingQuick = type; return; }
    UI.closeSheet(true);
    UI.tab = 'today'; UI.render();
    const T = PB.types.get(type);
    if (T.timer) PB.forms.toggleTimer(type); else PB.forms.event(type, null);
  };
  PB.onBack = () => UI.back();
  PB.onResume = () => { if (S.hh) S.sync(); };

  UI.render();
  S.init().then(() => {
    UI.render();
    PB.native.syncReminders();
    const q = PB._pendingQuick || window.PB_START_QUICK;
    if (q) { PB._pendingQuick = null; window.PB_START_QUICK = null; PB.quick(q); }
  }).catch((e) => {
    document.getElementById('app').innerHTML = '<main><div class="card err">Erreur au démarrage : ' + PB.u.esc(e.message || e) + '</div></main>';
    console.error(e);
  });
})();
