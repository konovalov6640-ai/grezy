// Экран «Вы кто-то из них?» — вернуться в идущую игру за своего игрока с любого устройства.
(function () {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const css = `
  .rj { border: 1px solid rgba(255,255,255,.2); border-radius: 16px; padding: 12px; margin: 0 0 14px; background: rgba(255,255,255,.05); }
  .rj h3 { margin: 0 0 4px; font-size: 1.1em; }
  .rj p { margin: 0 0 8px; opacity: .75; font-size: .9em; }
  .rj button { display: flex; align-items: center; gap: .6em; width: 100%; text-align: left; margin: 6px 0; padding: .8em 1em; border-radius: 12px;
    background: rgba(255,255,255,.08); color: inherit; border: 1px solid rgba(255,255,255,.18); font: inherit; font-weight: 700; cursor: pointer; }
  .rj button .d { width: .85em; height: .85em; border-radius: 50%; flex: 0 0 auto; }
  .rj button .s { margin-left: auto; font-weight: 500; font-size: .8em; opacity: .7; }
  .rj button.off { border-color: rgba(255,209,102,.6); }`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  // box — куда рисовать; api — '/sub/api' и т.п.; onToken(token, room) — что делать после входа
  async function render(box, { api, room, onToken, toast }) {
    if (!box || !room) return { inGame: false };
    let data;
    try { data = await fetch(`${api}/players?room=${encodeURIComponent(room)}`, { cache: 'no-store' }).then((r) => r.json()); } catch (e) { return { inGame: false }; }
    if (!data || data.error || !data.players) { box.innerHTML = ''; return { inGame: false, noRoom: true }; }
    const inGame = data.phase && data.phase !== 'lobby';
    if (!inGame || !data.players.length) { box.innerHTML = ''; return { inGame: false }; }
    const list = data.players.slice().sort((a, b) => Number(a.online) - Number(b.online));
    box.innerHTML = `<div class="rj"><h3>Игра уже идёт</h3><p>Выпали из игры? Нажмите на своё имя, чтобы вернуться:</p>
      ${list.map((p) => `<button class="${p.online ? '' : 'off'}" data-rj="${p.id}" data-on="${p.online ? 1 : 0}" data-name="${esc(p.name)}"><span class="d" style="background:${p.color}"></span>${esc(p.name)}<span class="s">${p.online ? 'в сети' : 'нет связи'}</span></button>`).join('')}</div>`;
    box.querySelectorAll('[data-rj]').forEach((b) => (b.onclick = async () => {
      const name = b.dataset.name;
      if (b.dataset.on === '1' && !confirm(`${name} сейчас в сети. Если это вы и старое устройство потеряно или зависло — нажмите «ОК»: старое устройство отключится.`)) return;
      const r = await fetch(`${api}/rejoin`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room, id: Number(b.dataset.rj) }) }).then((x) => x.json()).catch(() => ({ error: 'Нет связи с игрой' }));
      if (r.error) { if (toast) toast(r.error); return; }
      try { localStorage.setItem('last_name', name); } catch (e) { /* */ }
      onToken(r.token, r.room, name);
    }));
    return { inGame: true };
  }
  window.Rejoin = { render };
})();
