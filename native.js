/* P'tit Bout — pont vers Android (rappels, partage, fichiers). Sans effet dans un navigateur. */
(function () {
  const PB = (window.PB = window.PB || {});
  const u = PB.u;
  const N = () => window.PBNative;

  function hashId(s) { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h) % 2000000000; }

  // Programme les rappels de checklist des 7 prochains jours (sauf ceux déjà faits)
  function computeReminders() {
    const S = PB.store;
    if (!S.hh) return [];
    const out = [];
    const now = Date.now();
    const child = S.child();
    for (let i = 0; i < 7; i++) {
      const dKey = u.dayKey(u.addDays(u.startOfDay(now), i));
      PB.stats.checklistFor(dKey).forEach((x) => {
        const it = x.item;
        if (!it.remind_time || x.done) return;
        const [h, m] = it.remind_time.split(':').map(Number);
        const at = u.fromDayKey(dKey) + h * u.HOUR + m * u.MIN;
        if (at <= now) return;
        out.push({ id: hashId(it.id + dKey), at, title: it.title, text: (child ? child.name + ' · ' : '') + 'Rappel P\'tit Bout' });
      });
    }
    return out.slice(0, 200);
  }

  PB.native = {
    available: () => !!N(),
    syncReminders: u.debounce(function () {
      if (!N() || !N().setReminders) return;
      try { N().setReminders(JSON.stringify(computeReminders())); } catch (e) { console.warn(e); }
    }, 1500),
    share(text, subject) {
      if (N() && N().shareText) { N().shareText(subject || "P'tit Bout", text); return true; }
      if (navigator.share) { navigator.share({ title: subject, text }).catch(() => {}); return true; }
      return false;
    },
    copy(text) {
      if (N() && N().copyText) { N().copyText(text); return true; }
      if (navigator.clipboard) { navigator.clipboard.writeText(text).catch(() => {}); return true; }
      return false;
    },
    vibrate() { try { if (N() && N().vibrate) N().vibrate(30); else if (navigator.vibrate) navigator.vibrate(30); } catch (e) {} },
    computeReminders,
  };
})();
