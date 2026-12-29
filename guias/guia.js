// Motor común de las guías interactivas: páginas, avance, índice, voz, preguntas y calendario.
// Cada guía aporta sus páginas (P): { t: título, h: () => html, parte, a: audio, ve: clave que se destapa, q: nº de pregunta, cal: calendario }
import { calendario } from './calendario.js';
const $ = (s, e = document) => e.querySelector(s);
// Victoria con la reserva de la llamada ya abierta.
export const RESERVA = 'https://hablemos.perrosdelaisla.es/?ir=llamada';
export const WA = 'https://wa.me/34622922173?text=Hola%2C%20quiero%20reservar%20una%20primera%20clase%20con%20Perros%20de%20la%20Isla';
const OI = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 10v4h4l5 5V5L7 10H3zm13.5 2a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>';
export const abre = (l) => l.map(([t, x]) => `<details><summary>${t}</summary><div>${x}</div></details>`).join('');
export const lista = (l, o) => `<ul class="lis${o ? ' o' : ''}">${l.map((x) => `<li>${x}</li>`).join('')}</ul>`;
export const pasos = (l) => `<ol class="pas">${l.map(([a, b]) => `<li><span><b>${a}</b>${b}</span></li>`).join('')}</ol>`;
export const toca = (l) => `<div class="pa">${l.map(([a, b]) => `<button aria-expanded="false" data-x><b>${a}</b><span hidden>${b}</span></button>`).join('')}</div>`;
export const caja = (t, x, c = '') => `<p class="cr ${c}">${t ? `<b>${t}</b>` : ''}${x}</p>`;
export const ayuda = (l) => `${l.map((x) => caja('', x)).join('')}`;
export const cierre = () => `<div class="li"><a class="b b--o" href="https://bienestar.perrosdelaisla.es/" target="_blank" rel="noopener">Evalúa gratis su bienestar</a><a class="b b--b" href="${RESERVA}" target="_blank" rel="noopener">Reserva una llamada</a></div><p class="cr"><b>Para qué es la llamada</b>Cuéntanos qué le pasa a tu perro y dónde vivís. Te diremos si es algo que trabajamos y cuál de nuestros servicios os encaja mejor: clases en vuestra zona, en Palma si podéis acercaros, u online si estáis lejos.</p><a href="https://perrosdelaisla.es/recomendados.html" target="_blank" rel="noopener" style="display:flex;align-items:center;gap:12px;min-height:56px;margin-top:22px;padding:9px 2px;border:solid var(--linea);border-width:1px 0;color:inherit;text-decoration:none;line-height:1.3"><span style="flex:1"><b style="display:block;font-size:17px">Productos que recomendamos</b><small style="display:block;font-size:15px;color:var(--texto-2)">Los que usamos en nuestro trabajo de cada día</small></span><svg viewBox="0 0 24 24" width="20" height="20" style="flex:none;color:var(--rojo)" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></a><h2 class="fin">Tu perro merece ser <span style="color:var(--rojo)">feliz hoy</span></h2><p class="fi">El equipo de Perros de la Isla</p>`;

// Controles propios de los vídeos de la guía (.vd), con pantalla completa para entrar y salir cuando se quiera (Charly, 27/12/2026).
// El botón del navegador sale en gris cuando el marco no deja usar la pantalla completa; este, en ese caso, ocupa toda la ventana.
// Donde el navegador sí la permite, usa además la de verdad (en iPhone, su reproductor).
const DIB = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const AGRANDA = DIB('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'), REDUCE = DIB('M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5'), SUENA = DIB('M4 10v4h4l5 4V6L8 10H4zM17 9a4 4 0 0 1 0 6'), CALLA = DIB('M4 10v4h4l5 4V6L8 10H4zM17 10l4 4M21 10l-4 4');
const PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>', PAUSA = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
const mmss = (n) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
let grande = null;
// En el prototipo la guía va dentro de un marco con la barra «Volver a la app»: se esconde mientras el vídeo está grande.
const barra = (no) => { try { const b = window.frameElement?.closest('#gu-marco')?.firstElementChild; if (b) b.style.display = no ? 'none' : ''; } catch (_e) { /* marco de otro sitio */ } };
const pon = (b, dib, txt) => { b.innerHTML = dib; b.title = txt; b.setAttribute('aria-label', txt); };
const rotulo = (c, si) => pon($('.vx', c), si ? REDUCE : AGRANDA, si ? 'Salir de pantalla completa' : 'Ver en pantalla completa');
function achica() {
    const c = grande; if (!c) return; grande = null; c.classList.remove('vt'); rotulo(c, false); barra(false);
    if (document.fullscreenElement === c) document.exitFullscreen().catch(() => {});
}
function agranda(c) {
    const v = $('video', c); grande = c; c.classList.add('vt'); rotulo(c, true); barra(true);
    if (c.requestFullscreen && document.fullscreenEnabled) return void c.requestFullscreen().catch(() => {});
    if (v.webkitEnterFullscreen && v.readyState > 0) try { v.webkitEnterFullscreen(); } catch (_e) { /* se queda ocupando la ventana */ }
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) achica(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') achica(); });
function controles() {
    document.querySelectorAll('main .vd').forEach((v) => {
        const c = document.createElement('div'); c.className = v.style.aspectRatio ? 'vc h' : 'vc'; v.replaceWith(c); v.controls = false;
        c.innerHTML = '<div class="vb"><input type="range" min="0" max="1000" value="0" aria-label="Avance del vídeo"><button type="button" class="vp" data-k="1"></button><span>0:00</span><button type="button" class="vs" data-k="1"></button><button type="button" class="vx" data-k="1"></button></div>'; c.prepend(v);
        const r = $('input', c), p = $('.vp', c), m = $('.vs', c), t = $('span', c); let mueve = false;
        const tiempo = () => { const d = v.duration || 0; if (!mueve) r.value = d ? v.currentTime / d * 1000 : 0; r.style.setProperty('--a', r.value / 10 + '%'); r.setAttribute('aria-valuetext', `${mmss(v.currentTime)} de ${mmss(d)}`); t.textContent = d ? `${mmss(v.currentTime)} / ${mmss(d)}` : mmss(v.currentTime); };
        const estado = () => { pon(p, v.paused ? PLAY : PAUSA, v.paused ? 'Reproducir' : 'Pausar'); pon(m, v.muted ? CALLA : SUENA, v.muted ? 'Activar el sonido' : 'Quitar el sonido'); };
        const alterna = () => { if (v.paused) v.play().catch(() => {}); else v.pause(); };
        p.onclick = v.onclick = alterna; m.onclick = () => { v.muted = !v.muted; };
        r.oninput = () => { mueve = true; if (v.duration) v.currentTime = r.value / 1000 * v.duration; tiempo(); }; r.onchange = () => { mueve = false; };
        ['play', 'pause', 'ended', 'volumechange'].forEach((e) => v.addEventListener(e, estado)); ['timeupdate', 'loadedmetadata', 'durationchange', 'seeked'].forEach((e) => v.addEventListener(e, tiempo));
        $('.vx', c).onclick = () => { if (grande === c) achica(); else agranda(c); }; v.addEventListener('webkitendfullscreen', achica);
        rotulo(c, false); estado(); tiempo();
    });
}

export function guia({ clave, hazP, vieja, video }) {
    let g; try { g = JSON.parse(localStorage.getItem(clave)); } catch (_e) { /* sin guardado */ }
    if (!g) { g = { p: 0, u: 0, max: 0, v: {}, s: {}, r: {} }; if (vieja) try { g.s = JSON.parse(localStorage.getItem(vieja))?.s || {}; } catch (_e) { /* nada anterior */ } }
    g.r = {}; // las preguntas empiezan limpias cada vez que se abre la guía
    const guarda = () => { try { localStorage.setItem(clave, JSON.stringify(g)); } catch (_e) { /* sin guardado */ } };
    const preguntas = (l) => l.map(([e, o, ok, why, pre], i) => ({ t: `¿Tú qué harías? ${i + 1}`, parte: `¿Tú qué harías? ${i + 1} de ${l.length}`, q: i, h: () => { const r = g.r[i]; return `<h2 class="preg">${e}</h2>${pre ? `<p>${pre}</p>` : ''}<div class="op">${o.map((x, j) => `<button data-r="${j}" aria-pressed="${r === j}" class="${r == null ? '' : j === ok ? 'si' : j === r ? 'mal' : 'no'}">${r === j ? '<small>Tu respuesta</small>' : ''}${x}</button>`).join('')}</div>${r != null ? `<p class="cr pop" role="status"><b>${r === ok ? 'Eso es' : 'Casi'}</b>${why}</p><p class="otra">Para volver a elegir, toca otra vez tu respuesta.</p>${i === l.length - 1 ? '<button class="b b--b" data-cero>Volver a empezar las preguntas</button>' : ''}` : ''}`; } }));
    const P = hazP({ g, preguntas }), app = new URLSearchParams(location.search).has('app');
    const au = new Audio(); let bo = null;
    const para = () => { au.pause(); if (bo) { bo.classList.remove('on'); $('span', bo).textContent = 'Escuchar'; } bo = null; }; au.onended = para;
    function suena(a, b) { if (bo) return para(); document.querySelectorAll('.vd').forEach((v) => v.pause()); bo = b; au.src = `audio/${a}.mp3`; b.classList.add('on'); $('span', b).textContent = 'Parar'; au.play().catch(para); }
    let ult = g.u > 0 && g.u < P.length - 1 ? g.u : 0, vid = false, ind = false;
    function pinta(foco = true, cambio = true) {
        const p = P[g.p], m = $('main'), y = m.scrollTop, pct = Math.round(g.p / (P.length - 1) * 100), a = typeof p.a === 'function' ? p.a() : p.a; para();
        $('.ba i').style.width = pct + '%'; $('.ba').setAttribute('aria-valuenow', pct);
        m.innerHTML = `<div class="p"${cambio ? '' : ' style="animation:none"'}>${p.parte ? `<p class="pt">${p.parte}</p>` : ''}${p.h()}</div>`;
        if (a) $('.p h2').insertAdjacentHTML('afterend', `<button class="oi" data-a="${a}">${OI}<span>Escuchar</span></button>`);
        const f = $('footer div');
        if (p.ve && !g.v[p.ve]) f.innerHTML = `<button class="b b--o" data-ver>${p.bv}</button>`;
        else if (p.po) f.innerHTML = `${video ? '<button class="b b--b" data-video>Ver el vídeo</button>' : ''}<button class="b" ${ult ? `data-i="${ult}">Seguir leyendo` : 'data-sig>Empezar a leer'}</button>`;
        else f.innerHTML = `<button class="b" data-sig ${p.q != null && g.r[p.q] == null ? 'disabled' : ''}>${g.p === P.length - 1 ? 'Ver las demás guías' : 'Siguiente'}</button>`;
        controles();
        if (p.cal) calendario($('#cal'), p.cal);
        p.al?.(); m.scrollTop = cambio ? 0 : y; const h = $('h1,h2', m); h.tabIndex = -1; if (foco) h.focus({ preventScroll: true });
    }
    // Dentro de la app no hay portada de guías: al terminar (o volver desde la primera página) se cierra y queda la lista de la app.
    const deLaApp = () => { try { return app && parent !== window && parent.PdliGuias; } catch (_e) { return null; } };
    const ir = (n) => { if (n >= P.length || n < 0) { if (deLaApp()) return deLaApp().cierra(); if (n < 0 && !app && history.length > 1) history.back(); else location.href = 'index.html' + location.search; return; } g.p = n; if (n) g.u = ult = n; g.max = Math.max(g.max, n); guarda(); pinta(); };
    const hoja = (html, pie) => { para(); $('main').innerHTML = `<div class="p">${html}</div>`; $('footer div').innerHTML = pie; controles(); $('main').scrollTop = 0; const h = $('main h2'); h.tabIndex = -1; h.focus({ preventScroll: true }); };
    const veVideo = () => { vid = true; ind = false; hoja(video, '<button class="b" data-lee>Volver a la guía</button>'); };
    const indice = () => { if (ind) { ind = false; return pinta(); } ind = true; hoja(`<h2>En esta guía</h2><ul class="in">${P.map((p, i) => `<li><button data-i="${i}">${i !== g.p && i <= g.max ? '✓ ' : ''}${p.t}</button></li>`).join('')}</ul>`, '<button class="b" data-vol>Volver a la guía</button>'); };
    $('#at').onclick = () => { if (vid) { vid = false; return pinta(); } if (ind) return indice(); ir(g.p - 1); };
    $('#ix').onclick = () => { vid = false; indice(); };
    document.addEventListener('click', (e) => {
        const b = e.target.closest('main button,footer button'); if (!b || b.dataset.k) return; const d = b.dataset;
        if (d.a) return suena(d.a, b); if ('video' in d) return veVideo(); if ('lee' in d) { vid = false; return pinta(); } if ('sig' in d) return ir(g.p + 1); if ('vol' in d) return indice(); if (d.i) { ind = false; return ir(+d.i); }
        if ('ver' in d) { g.v[P[g.p].ve] = 1; guarda(); pinta(false, false); document.querySelectorAll('.nue').forEach((x) => x.classList.add('pop')); $('.nue')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
        if ('x' in d) { const s = $('span', b); s.hidden = !s.hidden; b.setAttribute('aria-expanded', !s.hidden); return; }
        if ('cero' in d) { g.r = {}; return ir(P.findIndex((p) => p.q === 0)); }
        if (d.r != null) { const q = P[g.p].q; if (g.r[q] === +d.r) delete g.r[q]; else g.r[q] = +d.r; guarda(); pinta(false, false); $(`[data-r="${d.r}"]`).focus({ preventScroll: true }); $('.otra')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
        if (d.s) { g.s[d.s] = !g.s[d.s]; b.setAttribute('aria-pressed', g.s[d.s]); guarda(); P[g.p].al?.(); }
    });
    document.addEventListener('play', (e) => { if (e.target.classList?.contains('vd')) para(); }, true);
    addEventListener('pageshow', (e) => { if (e.persisted) { g.r = {}; if (P[g.p].q != null && !ind && !vid) pinta(false, false); } });
    g.p = 0; pinta(false);
}
