// Las dos guías gratuitas, en su versión interactiva, dentro de la app (Charly, 29/12/2026: «si, pone abrir»).
// Las cuatro completas siguen en la tienda: sus textos y vídeos no pueden estar aquí, este repositorio es público.
// Quien ya compró una la abre desde aquí con su enlace personal, que va en su cuenta (mis_guias).
// El calendario de caricias se guarda en este móvil; todavía no se une al «Seguimiento de conductas» de la app.
import { supabase } from './supabase.js?v=t2b';
const GRATIS = { 'tu-perro-te-habla': 'Tu perro te habla', 'educar-sin-miedo': 'Educar sin miedo' }, ID = 'gu-marco';
let antes, consume = false;
const quita = () => { document.getElementById(ID)?.remove(); antes?.isConnected && antes.focus({ preventScroll: true }); };
// Cerrar desde la pantalla gasta la entrada del historial que se añadió al abrir.
const cierra = () => { if (!document.getElementById(ID)) return; quita(); consume = true; history.back(); };
async function abre(cual, propia) {
    const titulo = GRATIS[cual] || propia?.titulo;
    if (!titulo || document.getElementById(ID)) return;
    antes = document.activeElement; document.querySelectorAll('video').forEach((v) => v.pause());
    const d = document.createElement('div'); d.id = ID; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', `Guía «${titulo}»`);
    d.innerHTML = '<div><button type="button">Volver a la app</button></div><p role="status">Abriendo la guía…</p>';
    d.querySelector('button').onclick = cierra; d.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); cierra(); } };
    document.body.append(d); history.pushState({ pdli: 'guia' }, ''); d.querySelector('button').focus({ preventScroll: true });
    const url = propia?.url || `./guias/${cual}.html?app=1`, p = d.querySelector('p');
    // Se pide antes de poner el marco: con la red lenta, el service worker contestaría con la portada de la app.
    try { const r = await fetch(url); if (!r.ok) throw new Error(r.status); await r.text(); } catch (_e) { p.textContent = 'No se ha podido abrir la guía. Comprueba tu conexión y vuelve a intentarlo.'; return; }
    if (!d.isConnected) return;
    const f = document.createElement('iframe'); f.title = titulo; f.allow = 'autoplay; fullscreen'; f.src = url; p.replaceWith(f);
}
// Guías compradas: «Abrir» en lugar de «Conseguir». Si la consulta falla, la lista queda como siempre.
// Dentro de la app solo en app.perrosdelaisla.es: desde otro dominio el navegador no recordaría el
// aparato y gastaría uno de los cinco cada vez, así que ahí se abre en una pestaña.
const LEE = 'https://perrosdelaisla.es/guias/abrir.html?p=';
let mias = null;
async function compradas() {
    if (mias || !document.querySelector('[data-pago]')) return;
    try {
        const { data, error } = await supabase.rpc('mis_guias'); if (error) throw error; mias = data || [];
    } catch (e) { return console.warn('[guias] sin compras:', e?.message || e); }
    mias.forEach((g) => {
        const a = document.querySelector(`[data-pago="${CSS.escape(g.guia)}"]`); if (!a || !g.enlace) return;
        const fila = a.closest('.guia-item'), titulo = fila.querySelector('.guia-item__nombre').textContent.trim(), valor = fila.querySelector('.guia-item__precio');
        a.href = LEE + encodeURIComponent(g.enlace); a.textContent = 'Abrir'; a.classList.add('guia-item__cta--free');
        if (valor) { valor.className = 'guia-item__tuya'; valor.textContent = 'Ya es tuya'; }
        if (location.hostname === 'app.perrosdelaisla.es') a.addEventListener('click', (e) => { e.preventDefault(); abre(g.guia, { titulo, url: a.href }); });
    });
}
const lista = document.getElementById('modal-guias');
if (lista) new MutationObserver(() => { if (!lista.hidden) compradas(); }).observe(lista, { attributes: true, attributeFilter: ['hidden'] });
// El botón atrás del móvil cierra la guía y nada más: va antes que el control de la app.
window.addEventListener('popstate', (e) => { if (consume) { consume = false; e.stopImmediatePropagation(); } else if (document.getElementById(ID)) { e.stopImmediatePropagation(); quita(); } }, true);
document.addEventListener('click', (e) => { const b = e.target.closest('[data-guia]'); if (b) { e.preventDefault(); abre(b.dataset.guia); } });
window.PdliGuias = { abre, cierra };
