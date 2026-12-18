'use strict';
// Рисование гекс-карты «Альянсов» (общая для главного экрана и телефонов).
(function () {
  const SQ3 = Math.sqrt(3);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function center(g, s) { return { x: s * SQ3 * (g.q + g.r / 2), y: s * 1.5 * g.r }; }
  function corners(c, s) { let p = ''; for (let i = 0; i < 6; i++) { const a = (Math.PI / 180) * (60 * i - 30); p += `${(c.x + s * Math.cos(a)).toFixed(1)},${(c.y + s * Math.sin(a)).toFixed(1)} `; } return p; }
  const tower = (x, y, s, fill) => `<g transform="translate(${x.toFixed(1)} ${(y - s * 0.1).toFixed(1)}) scale(${(s / 30).toFixed(3)})"><path d="M-11 9 V-6 H-7 V-10 H-3 V-6 H3 V-10 H7 V-6 H11 V9 Z" fill="${fill}" stroke="rgba(0,0,0,.55)" stroke-width="1.5"/><path d="M-2.5 9 V3 A2.5 2.5 0 0 1 2.5 3 V9 Z" fill="rgba(0,0,0,.55)"/></g>`;

  // opts: { mine, sel, hl: Set, hlKind, arrows:[{type,at,to,from,owner,ok,cut}], dead:Set(at), names:true, onHex, onUnit }
  function render(el, S, opts = {}) {
    const s = 30;
    const col = (pid) => { const p = S.players.find((x) => x.id === pid); return p ? p.color : '#999'; };
    const ini = (pid) => { const p = S.players.find((x) => x.id === pid); return p ? p.name.slice(0, 1).toUpperCase() : '?'; };
    const R = S.regions || [];
    const byId = Object.fromEntries(R.map((g) => [g.id, g]));
    let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
    for (const g of R) { const c = center(g, s); minx = Math.min(minx, c.x); maxx = Math.max(maxx, c.x); miny = Math.min(miny, c.y); maxy = Math.max(maxy, c.y); }
    const pad = s * 1.15;
    const vb = `${(minx - pad).toFixed(0)} ${(miny - pad).toFixed(0)} ${(maxx - minx + pad * 2).toFixed(0)} ${(maxy - miny + pad * 2).toFixed(0)}`;
    let hexes = '', marks = '', units = '', arrows = '', labels = '';
    for (const g of R) {
      const c = center(g, s);
      const hl = opts.hl && opts.hl.has(g.id);
      let fill = (g.q * 7 + g.r * 3) % 3 === 0 ? '#2f4a2c' : (g.q * 7 + g.r * 3) % 3 === 1 ? '#34502f' : '#2b4429';
      if (g.castle && g.owner) fill = col(g.owner);
      hexes += `<polygon points="${corners(c, s * 0.97)}" fill="${fill}" fill-opacity="${g.castle && g.owner ? 0.42 : 1}" stroke="${hl ? '#ffe066' : 'rgba(0,0,0,.45)'}" stroke-width="${hl ? 3.2 : 1.2}" data-hex="${g.id}" style="cursor:${opts.onHex ? 'pointer' : 'default'}"/>`;
      if (g.castle && g.owner) hexes += `<polygon points="${corners(c, s * 0.97)}" fill="none" stroke="${col(g.owner)}" stroke-width="${g.home === g.owner ? 3 : 1.6}" stroke-opacity=".9" pointer-events="none"/>`;
      if (hl) hexes += `<polygon points="${corners(c, s * 0.97)}" fill="#ffe066" fill-opacity=".18" pointer-events="none"/>`;
      if (g.castle) marks += tower(c.x, c.y - s * 0.38, s * 0.62, g.owner ? col(g.owner) : '#d9d2bf');
      if (opts.names !== false) labels += `<text x="${c.x.toFixed(1)}" y="${(c.y + s * 0.72).toFixed(1)}" text-anchor="middle" font-size="${(s * 0.27).toFixed(1)}" fill="rgba(255,255,255,.72)" pointer-events="none" font-family="system-ui,sans-serif">${esc(g.name)}</text>`;
    }
    const cen = (id) => center(byId[id], s);
    for (const a of opts.arrows || []) {
      if (!byId[a.at]) continue;
      const c1 = cen(a.at), color = col(a.owner);
      if (a.type === 'move' && byId[a.to]) {
        const c2 = cen(a.to), dx = c2.x - c1.x, dy = c2.y - c1.y, L = Math.hypot(dx, dy);
        const x1 = c1.x + (dx / L) * s * 0.42, y1 = c1.y + (dy / L) * s * 0.42, x2 = c2.x - (dx / L) * s * 0.36, y2 = c2.y - (dy / L) * s * 0.36;
        const failed = a.ok === false;
        arrows += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#000" stroke-opacity=".6" stroke-width="7" stroke-linecap="round"/><line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="4.5" stroke-linecap="round" ${failed ? 'stroke-dasharray="6 5"' : ''} marker-end="url(#ah${a.owner})"/>`;
        if (failed) { const mx = (x1 + x2) / 2, my = (y1 + y2) / 2; arrows += `<text x="${mx.toFixed(1)}" y="${(my + 6).toFixed(1)}" text-anchor="middle" font-size="18" font-weight="900" fill="#ff4d4d" stroke="#000" stroke-width="1">✕</text>`; }
      }
      if (a.type === 'support' && byId[a.to]) {
        const c2 = cen(a.to);
        arrows += `<line x1="${c1.x.toFixed(1)}" y1="${c1.y.toFixed(1)}" x2="${c2.x.toFixed(1)}" y2="${c2.y.toFixed(1)}" stroke="${color}" stroke-width="2.6" stroke-dasharray="2 5" stroke-linecap="round" opacity="${a.cut ? 0.35 : 0.95}"/><circle cx="${c2.x.toFixed(1)}" cy="${c2.y.toFixed(1)}" r="${(s * 0.5).toFixed(1)}" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="3 4" opacity="${a.cut ? 0.35 : 0.9}"/>`;
        if (a.cut) arrows += `<text x="${((c1.x + c2.x) / 2).toFixed(1)}" y="${((c1.y + c2.y) / 2 + 5).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="900" fill="#ff4d4d">✂</text>`;
      }
    }
    for (const u of S.units || []) {
      if (!byId[u.at]) continue;
      const c = cen(u.at), sel = opts.sel === u.id, mine = opts.mine === u.owner;
      units += `<g data-unit="${u.id}" style="cursor:${opts.onUnit && mine ? 'pointer' : 'default'}"><circle cx="${c.x.toFixed(1)}" cy="${(c.y + s * 0.08).toFixed(1)}" r="${(s * 0.36).toFixed(1)}" fill="${col(u.owner)}" stroke="${sel ? '#ffe066' : '#fff'}" stroke-width="${sel ? 4 : 2}"/><text x="${c.x.toFixed(1)}" y="${(c.y + s * 0.2).toFixed(1)}" text-anchor="middle" font-size="${(s * 0.36).toFixed(1)}" font-weight="900" fill="#111" pointer-events="none" font-family="system-ui,sans-serif">${esc(ini(u.owner))}</text></g>`;
    }
    for (const at of opts.dead || []) { if (!byId[at]) continue; const c = cen(at); units += `<text x="${c.x.toFixed(1)}" y="${(c.y + 9).toFixed(1)}" text-anchor="middle" font-size="26" pointer-events="none">💥</text>`; }
    el.innerHTML = `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;display:block"><defs>${S.players.map((p) => `<marker id="ah${p.id}" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${p.color}"/></marker>`).join('')}</defs>${hexes}${marks}${labels}${arrows}${units}</svg>`;
    const svg = el.firstChild;
    svg.onclick = (e) => {
      const u = e.target.closest('[data-unit]');
      if (u && opts.onUnit) { const handled = opts.onUnit(Number(u.dataset.unit)); if (handled !== false) return; }
      const h = e.target.closest('[data-hex]') || (u ? null : null);
      let hexId = h ? h.dataset.hex : null;
      if (!hexId && u) { const un = (S.units || []).find((x) => x.id === Number(u.dataset.unit)); hexId = un && un.at; }
      if (hexId && opts.onHex) opts.onHex(hexId);
    };
  }
  window.DipMap = { render };
})();
