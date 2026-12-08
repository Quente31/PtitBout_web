/* P'tit Bout — graphiques SVG légers (touchez une barre pour voir la valeur) */
(function () {
  const PB = (window.PB = window.PB || {});
  const u = PB.u;

  // Frise 24 h par jour : sommeil (barres), réveils nocturnes (rouge), repas (points), changes (traits)
  function timeline(days) {
    const W = 340, rowH = 26, top = 18, left = 56, right = 12;
    const H = top + days.length * rowH + 4;
    const x = (t, d0) => left + ((t - d0) / u.DAY) * (W - left - right);
    let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Frise des 24 heures">`;
    [0, 6, 12, 18, 24].forEach((h) => {
      const xx = left + (h / 24) * (W - left - right);
      s += `<line x1="${xx}" x2="${xx}" y1="${top - 4}" y2="${H - 2}" class="grid"/>`;
      s += `<text x="${xx}" y="11" class="axis" text-anchor="${h === 24 ? 'end' : 'middle'}">${h}h</text>`;
    });
    days.forEach((d, i) => {
      const y = top + i * rowH;
      const d0 = d.dayStart, d1 = u.addDays(d0, 1);
      s += `<text x="${left - 6}" y="${y + rowH / 2 + 4}" class="axis" text-anchor="end">${u.shortDate(d0)}</text>`;
      s += `<rect x="${left}" y="${y + 4}" width="${W - left - right}" height="${rowH - 8}" rx="4" class="track"/>`;
      const now = Date.now();
      const prio = (e) => (e.type === 'sleep' ? 0 : PB.types.get(e.type).hasEnd ? 1 : 2);
      d.all.slice().sort((p, q) => prio(p) - prio(q)).forEach((e) => {
        const T = PB.types.get(e.type);
        const a = u.ts(e.start_at), b = e.end_at ? u.ts(e.end_at) : Math.min(now, d1);
        if (T.hasEnd) {
          const s0 = Math.max(a, d0), s1 = Math.min(b, d1);
          if (s1 <= s0) return;
          const isWake = e.type === 'night_waking';
          const h = isWake ? rowH - 8 : rowH - 12, yy = isWake ? y + 4 : y + 6;
          const tip = `${T.label} ${u.hm(a)}–${e.end_at ? u.hm(b) : 'en cours'} (${u.dur(b - a)})`;
          s += `<rect x="${x(s0, d0).toFixed(1)}" y="${yy}" width="${Math.max(2, x(s1, d0) - x(s0, d0)).toFixed(1)}" height="${h}" rx="3" class="m-${T.color}${isWake ? ' over' : ''}" data-tip="${u.esc(tip)}"/>`;
        } else if (a >= d0 && a < d1) {
          const tip = `${T.label} ${u.hm(a)} ${T.describe(e) ? '· ' + T.describe(e) : ''}`;
          if (e.type === 'diaper') s += `<rect x="${(x(a, d0) - 1.5).toFixed(1)}" y="${y + rowH - 7}" width="3" height="6" rx="1" class="m-diaper" data-tip="${u.esc(tip)}"/>`;
          else if (e.type === 'bottle' || e.type === 'solid') s += `<circle cx="${x(a, d0).toFixed(1)}" cy="${y + 6}" r="4" class="m-${T.color} ring" data-tip="${u.esc(tip)}"/>`;
        }
      });
    });
    s += '</svg>';
    return s;
  }

  // Barres verticales, une série, valeurs affichées au-dessus
  function bars(items, opts) {
    opts = opts || {};
    const W = 340, H = 150, top = 18, bottom = 22, left = 6, right = 6;
    const max = Math.max(opts.min || 1, ...items.map((d) => d.value || 0));
    const bw = (W - left - right) / items.length;
    let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${u.esc(opts.label || '')}">`;
    s += `<line x1="${left}" x2="${W - right}" y1="${H - bottom}" y2="${H - bottom}" class="base"/>`;
    items.forEach((d, i) => {
      const h = ((d.value || 0) / max) * (H - top - bottom);
      const xx = left + i * bw + bw * 0.18, w = bw * 0.64;
      const yy = H - bottom - h;
      if (d.value) s += `<path d="M${xx},${H - bottom} v${-(h - 4)} q0,-4 4,-4 h${w - 8} q4,0 4,4 v${h - 4} z" class="m-${opts.color || 'sleep'}" data-tip="${u.esc(d.label + ' : ' + opts.fmt(d.value))}"/>`;
      if (d.value && items.length <= 14) s += `<text x="${xx + w / 2}" y="${yy - 4}" class="val" text-anchor="middle">${u.esc(opts.short ? opts.short(d.value) : opts.fmt(d.value))}</text>`;
      if (items.length <= 14 || i % Math.ceil(items.length / 8) === 0) s += `<text x="${xx + w / 2}" y="${H - 6}" class="axis" text-anchor="middle">${u.esc(d.tick)}</text>`;
      s += `<rect x="${left + i * bw}" y="${top - 10}" width="${bw}" height="${H - top - bottom + 10}" fill="transparent" data-tip="${u.esc(d.label + ' : ' + (d.value ? opts.fmt(d.value) : 'rien'))}"/>`;
    });
    s += '</svg>';
    return s;
  }

  // Courbe simple (mesures dans le temps)
  function line(points, opts) {
    const W = 340, H = 160, top = 14, bottom = 24, left = 36, right = 10;
    if (points.length === 0) return '<p class="muted">Pas encore de mesure.</p>';
    const xs = points.map((p) => p.t), ys = points.map((p) => p.v);
    let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x1 === x0) { x0 -= 15 * u.DAY; x1 += 15 * u.DAY; }
    let y0 = Math.min(...ys), y1 = Math.max(...ys);
    const raw = ((y1 - y0) || 1) / 3, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
    y0 = Math.floor(y0 / step) * step; y1 = Math.ceil(y1 / step) * step; if (y1 === y0) y1 = y0 + step;
    const nT = Math.round((y1 - y0) / step);
    const X = (t) => left + ((t - x0) / (x1 - x0)) * (W - left - right);
    const Y = (v) => top + (1 - (v - y0) / (y1 - y0)) * (H - top - bottom);
    let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${u.esc(opts.label)}">`;
    for (let i = 0; i <= nT; i++) {
      const v = y0 + step * i;
      s += `<line x1="${left}" x2="${W - right}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${left - 4}" y="${Y(v) + 3}" class="axis" text-anchor="end">${u.fmtNum(v, opts.dec)}</text>`;
    }
    s += `<text x="${left}" y="${H - 6}" class="axis">${u.esc(u.shortDate(x0))}</text><text x="${W - right}" y="${H - 6}" class="axis" text-anchor="end">${u.esc(u.shortDate(x1))}</text>`;
    s += `<polyline fill="none" class="l-${opts.color || 'sleep'}" points="${points.map((p) => X(p.t).toFixed(1) + ',' + Y(p.v).toFixed(1)).join(' ')}"/>`;
    points.forEach((p) => { s += `<circle cx="${X(p.t)}" cy="${Y(p.v)}" r="4.5" class="m-${opts.color || 'sleep'} ring" data-tip="${u.esc(u.dateLabel(p.t, true) + ' : ' + u.fmtNum(p.v, opts.dec) + ' ' + opts.unit)}"/>`; });
    const lp = points[points.length - 1];
    s += `<text x="${Math.min(X(lp.t), W - right - 2)}" y="${Y(lp.v) - 9}" class="val" text-anchor="end">${u.fmtNum(lp.v, opts.dec)} ${u.esc(opts.unit)}</text>`;
    return s + '</svg>';
  }

  // Branche l'affichage de la valeur au toucher
  function wire(root) {
    root.querySelectorAll('.chart-box').forEach((box) => {
      const tip = box.querySelector('.tip');
      box.addEventListener('click', (ev) => {
        const t = ev.target.closest('[data-tip]');
        box.querySelectorAll('.sel').forEach((n) => n.classList.remove('sel'));
        if (t && tip) { tip.textContent = t.getAttribute('data-tip'); if (t.tagName !== 'rect' || t.getAttribute('fill') !== 'transparent') t.classList.add('sel'); }
      });
    });
  }

  PB.charts = { timeline, bars, line, wire };
})();
