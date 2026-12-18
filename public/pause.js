'use strict';
// Общая кнопка и заставка «Пауза» для всех игр с таймерами.
(function () {
  function overlay(isTv) {
    let ov = document.getElementById('pzOv');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'pzOv';
    ov.style.cssText = 'position:fixed;inset:0;z-index:70;background:rgba(5,6,14,.82);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);display:none;flex-direction:column;align-items:center;justify-content:center;gap:2vh;text-align:center;padding:20px;color:#fff;font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif';
    ov.innerHTML = `<div style="font:900 ${isTv ? '6em' : '2.8em'} Georgia,serif;letter-spacing:.08em;color:#ffd166">⏸ ПАУЗА</div><div style="font-size:${isTv ? '1.5em' : '1.05em'};opacity:.8">${isTv ? 'Таймеры остановлены. Можно спокойно объяснить правила или ответить на вопросы.' : 'Ведущий остановил игру. Таймеры стоят — ждём…'}</div>${isTv ? '<button id="pzResume" style="font:inherit;font-size:1.5em;font-weight:800;border:0;border-radius:14px;padding:.7em 1.6em;background:#ffd166;color:#2b1d00;cursor:pointer;margin-top:1vh">▶ Продолжить</button><div style="opacity:.5;font-size:1em">клавиша P</div>' : ''}`;
    document.body.appendChild(ov);
    return ov;
  }
  let actFn = null, cur = null, wasPaused = false, stopped = [];
  document.addEventListener('keydown', (e) => {
    if (!actFn || !cur || ['lobby', 'end'].includes(cur.phase)) return;
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.key === 'p' || e.key === 'P' || e.key === 'з' || e.key === 'З') { e.preventDefault(); actFn('pause'); }
  });
  window.PauseUI = {
    tv(S, act) {
      actFn = act; cur = S;
      let b = document.getElementById('pzBtn');
      if (!b) {
        const snd = document.getElementById('sndBtn');
        b = document.createElement('button');
        b.id = 'pzBtn'; b.className = 'ghost';
        if (snd && snd.parentNode) snd.parentNode.insertBefore(b, snd);
        b.onclick = () => act('pause');
      }
      const playing = !['lobby', 'end'].includes(S.phase);
      b.style.display = playing ? '' : 'none';
      b.textContent = S.paused ? '▶ Продолжить' : '⏸ Пауза';
      const ov = overlay(true);
      ov.style.display = S.paused && playing ? 'flex' : 'none';
      // звук: на паузе глушим озвучку и записи (например, вступление «Глубины»), потом продолжаем
      if (S.paused && !wasPaused) {
        try { speechSynthesis.cancel(); } catch (e) {}
        stopped = [...document.querySelectorAll('audio')].filter((a) => !a.paused);
        stopped.forEach((a) => a.pause());
      }
      if (!S.paused && wasPaused) { stopped.forEach((a) => a.play().catch(() => {})); stopped = []; }
      wasPaused = !!S.paused;
      const r = document.getElementById('pzResume'); if (r) r.onclick = () => act('pause');
    },
    phone(S) {
      const ov = overlay(false);
      ov.style.display = S && S.paused && !['lobby', 'end'].includes(S.phase) ? 'flex' : 'none';
    },
  };
})();
