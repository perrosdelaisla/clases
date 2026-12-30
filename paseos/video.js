// Vídeos de la procesionaria: qué es y qué hacer si el perro la toca. Contenido contrastado con fuentes veterinarias
// y visto bueno de un veterinario, según Charly (30/12/2026). Hecho con inteligencia artificial.
// Para sumar otro vídeo: dejar el mp4 y el jpg en video/ y añadir una línea en VIDEOS.
(() => {
  const VIDEOS = { que: ['que-es', '¿Qué es la procesionaria?', '43 s'], toca: ['procesionaria', 'Si tu perro la toca', '37 s'] };
  const PL = '<i><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6a.9.9 0 0 0 1.4.7l10-6.800a.9.9 0 0 0 0-1.400l-10-6.800A.9.9 0 0 0 8 5.200Z"/></svg></i>';
  const st = document.createElement('style');
  st.textContent = `.vi{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:8px 16px 22px}.vi-ficha{grid-template-columns:1fr;margin:14px 0 18px}
.vi button{display:flex;flex-direction:column;justify-content:flex-start;position:relative;width:100%;padding:0;border:1px solid var(--linea);border-radius:16px;overflow:hidden;background:var(--bg-surface-1);color:var(--text-primary);text-align:left;cursor:pointer}
.vi span.f{display:block;width:100%;flex:none;position:relative;height:150px;background:#1A1A1A center 62%/cover}.vi i{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px;display:grid;place-items:center;border-radius:50%;background:#D91B1D;color:#fff}.vi i svg{width:26px}
.vi b{display:block;padding:10px 14px 2px;font:400 20px/1.1 "Bebas Neue",sans-serif;letter-spacing:.6px}.vi small{display:block;padding:0 14px 12px;font:500 13px/1.3 Inter,sans-serif;color:var(--text-secondary)}
.vm{position:fixed;inset:0;z-index:10040;display:flex;flex-direction:column;background:#1A1A1A}.vm video{flex:1;min-height:0;width:100%;object-fit:contain}
.vm-c{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 8px 8px 16px;color:#F5EFE0;font:400 20px "Bebas Neue",sans-serif;letter-spacing:.6px}.vm-c button{width:44px;height:44px;border:0;background:none;color:#F5EFE0;font:400 30px/1 Inter,sans-serif;cursor:pointer}
.vm-p{padding:10px 16px 14px;text-align:center}.vm-p button{width:100%;min-height:48px;border:0;border-radius:14px;background:#D91B1D;color:#fff;font:400 19px "Bebas Neue",sans-serif;letter-spacing:.8px;cursor:pointer}.vm-p small{display:block;margin-top:8px;font:400 12px Inter,sans-serif;color:#BFB9A8}`;
  document.head.append(st);

  // Devuelve true si había un vídeo abierto: lo usa el botón atrás.
  window.cerrarVideo = () => { const m = document.querySelector('.vm'); if (!m) return false; m.fin(); return true; };
  window.abrirVideo = (id) => {
    window.cerrarVideo();
    const antes = document.activeElement, m = document.createElement('div'), [a, t] = VIDEOS[id];
    m.className = 'vm'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', t);
    m.innerHTML = `<div class="vm-c"><span>${t}</span><button type="button" aria-label="Cerrar">×</button></div><video src="video/${a}.mp4" poster="video/${a}.jpg" controls playsinline></video><div class="vm-p"><button type="button">${id === 'que' ? 'SI TU PERRO LA TOCA: QUÉ HACER' : 'VETERINARIOS 24 HORAS'}</button><small>Imágenes recreadas con inteligencia artificial.</small></div>`;
    const v = m.querySelector('video'), tecla = (e) => { if (e.key === 'Escape') m.fin(); };
    m.fin = () => { v.pause(); m.remove(); document.removeEventListener('keydown', tecla); antes?.focus?.({ preventScroll: true }); };
    m.querySelector('.vm-c button').onclick = m.fin;
    m.querySelector('.vm-p button').onclick = () => { m.fin(); if (id === 'que') window.abrirVideo('toca'); else showTabByName('vets'); };
    document.addEventListener('keydown', tecla);
    document.body.append(m); m.querySelector('.vm-c button').focus();
    v.play()?.catch(() => { /* queda el botón del reproductor */ });
  };
  const tarjeta = (i) => { const [a, t, d] = VIDEOS[i]; return `<button type="button" onclick="abrirVideo('${i}')"><span class="f" style="background-image:url(video/${a}.jpg)">${PL}</span><b>${t}</b><small>Vídeo · ${d}</small></button>`; };
  document.getElementById('ini-videos').innerHTML = `<div class="ini-section-label">PROCESIONARIA: MÍRALO EN VÍDEO</div><div class="vi">${Object.keys(VIDEOS).map(tarjeta).join('')}</div>`;
  for (const [f, i] of [['ficha-que', 'que'], ['ficha-video', 'toca']]) document.getElementById(f).innerHTML = `<div class="vi vi-ficha">${tarjeta(i)}</div>`;
})();
