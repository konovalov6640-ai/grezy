// Маленький QR-код в углу главного экрана — чтобы выпавший игрок мог быстро вернуться.
(function () {
  'use strict';
  const css = `
  #cqr { position: fixed; right: 12px; bottom: 12px; z-index: 45; background: rgba(0,0,0,.6); backdrop-filter: blur(6px);
    border: 1px solid rgba(255,255,255,.2); border-radius: 14px; padding: 8px; color: #fff; font: 600 12px system-ui, sans-serif;
    text-align: center; display: none; cursor: pointer; user-select: none; transition: opacity .2s; }
  #cqr:hover { opacity: 1 !important; }
  #cqr .q { background: #fff; padding: 4px; border-radius: 8px; width: 12vh; height: 12vh; margin: 0 auto; }
  #cqr .q svg { width: 100%; height: 100%; display: block; }
  #cqr .c { margin-top: 4px; letter-spacing: .15em; font: 800 14px ui-monospace, Menlo, monospace; }
  #cqr .t { opacity: .75; font-size: 10px; margin-top: 2px; }
  #cqr.min { padding: 6px 10px; opacity: .7; }
  #cqr.min .q, #cqr.min .t { display: none; }
  #cqr.min .c::before { content: "🔗 "; letter-spacing: 0; }`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const el = document.createElement('div');
  el.id = 'cqr';
  el.title = 'Нажмите, чтобы свернуть или развернуть';
  el.innerHTML = '<div class="q"></div><div class="c"></div><div class="t">выпали? сканируйте</div>';
  const add = () => document.body.appendChild(el);
  if (document.body) add(); else document.addEventListener('DOMContentLoaded', add);
  let min = false;
  try { min = localStorage.getItem('cqr_min') === '1'; } catch (e) { /* */ }
  el.classList.toggle('min', min);
  el.onclick = () => { min = !min; el.classList.toggle('min', min); try { localStorage.setItem('cqr_min', min ? '1' : '0'); } catch (e) { /* */ } };
  let last = '';
  window.CornerQR = {
    update(url, code, show) {
      el.style.display = show ? 'block' : 'none';
      if (!show || url === last) return;
      last = url;
      try { const q = qrcode(0, 'M'); q.addData(url); q.make(); el.querySelector('.q').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) { /* */ }
      el.querySelector('.c').textContent = code;
    },
  };
})();
