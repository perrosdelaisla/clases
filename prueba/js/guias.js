// Las dos guías gratuitas, en su versión interactiva, dentro de la app (Charly, 29/12/2026: «si, pone abrir»).
// Las cuatro de pago siguen en la tienda: sus textos y vídeos no pueden estar aquí, este repositorio es público.
// Quien ya compró una la abre desde aquí con su enlace personal, que va en su cuenta (mis_guias).
// El calendario de caricias se guarda en este móvil; todavía no se une al «Seguimiento de conductas» de la app.
import { supabase } from './supabase.js?v=ap2';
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
// Se mira cada vez que se abre la lista y al volver de la tienda: lo recién comprado ya sale como suyo.
// Mientras se mira, «Conseguir» espera: así nadie paga otra vez una guía que ya tiene.
const lista = document.getElementById('modal-guias');
let mirando = 0;
// Valor desde el 1 de febrero de 2027 a las 00:00 de Madrid: 9,90 €, y 4,95 € por ser de la manada. Cambia a la vez lo que
// se lee y el enlace de pago, que cobra ese valor. Hasta entonces no toca nada. Para volver atrás: cambiar SUBE (y ENTERO en manada.js).
// Lo mismo, para la web, en guias/valor.js del repositorio web.
const SUBE = Date.parse('2027-02-01T00:00:00+01:00'), NUEVOS = { '4gMeVcdGub190ux5CHdQQ00': 'dRm00i6e24CL6SVc15dQQ04', '14AfZgbym9X5dhjc15dQQ03': 'fZufZg45Ufhpgtv9SXdQQ05', 'aFaaEW8ma6KT7WZ1mrdQQ01': '8x228q8ma1qzfprc15dQQ07', '4gM9AS7i65GP1yB0indQQ02': '6oU4gyfOCd9h6SV5CHdQQ08' };
function valores() {
    if (Date.now() < SUBE) return;
    document.querySelectorAll('[data-pago]:not([data-mia])').forEach((a) => {
        const u = new URL(a.href), n = NUEVOS[u.pathname.slice(1)], v = a.closest('.guia-item').querySelector('.guia-item__precio'); if (!n) return;
        u.pathname = '/' + n; a.href = u.href; if (v) v.innerHTML = `<strong>${u.search ? '4,95 €' : '9,90 €'}</strong>`;
    });
}
async function compradas() {
    valores();
    const P = [...document.querySelectorAll('[data-pago]')]; if (!P.length) return;
    const yo = ++mirando; P.forEach((a) => { if (!a.dataset.mia) a.classList.add('is-mirando'); });
    let mias = null, prestadas = [];
    try {
        const r = await Promise.race([supabase.rpc('mis_guias'), new Promise((_ok, ko) => setTimeout(() => ko(new Error('tarda demasiado')), 5000))]);
        if (r.error) throw r.error; mias = r.data || [];
        // Quien terminó las 8 clases tiene las demás abiertas dos meses: no son suyas y no se mezclan con las compradas.
        if (window.PdliManada?.prestadas()) {
            const q = await Promise.race([supabase.rpc('manada_guias'), new Promise((_ok, ko) => setTimeout(() => ko(new Error('tarda demasiado')), 5000))]);
            if (q.error) throw q.error; prestadas = q.data || []; mias = mias.filter((g) => !prestadas.some((x) => x.enlace === g.enlace));
        }
    } catch (e) { console.warn('[guias] sin compras:', e?.message || e); }
    if (yo !== mirando) return;
    P.forEach((a) => a.classList.remove('is-mirando'));
    const t = document.getElementById('guias-otra'); if (t) t.textContent = mias ? '¿Ya compraste alguna con otro correo?' : 'No hemos podido comprobar si ya tienes alguna guía. ¿Compraste una?';
    (mias || []).forEach((g) => {
        const a = P.find((x) => x.dataset.pago === g.guia); if (!a || !g.enlace) return;
        const fila = a.closest('.guia-item'), valor = fila.querySelector('.guia-item__precio'), suyas = document.getElementById('guias-mias');
        if (suyas && !suyas.contains(fila)) { suyas.querySelector('.guias-list').append(fila); suyas.hidden = false; }
        a.href = LEE + encodeURIComponent(g.enlace); a.dataset.mia = '1'; a.textContent = 'Abrir'; a.classList.add('guia-item__cta--free');
        if (valor) { valor.className = 'guia-item__tuya'; valor.textContent = 'Ya es tuya'; }
    });
    prestadas.forEach((g) => {
        const a = P.find((x) => x.dataset.pago === g.guia); if (!a) return;
        const valor = a.closest('.guia-item').querySelector('.guia-item__precio, .guia-item__tuya');
        a.href = LEE + encodeURIComponent(g.enlace); a.dataset.mia = '1'; a.textContent = 'Abrir'; a.classList.add('guia-item__cta--free');
        if (valor) { valor.className = 'guia-item__tuya'; valor.textContent = g.fin ? `Hasta el ${window.PdliManada.dia(g.fin)}` : 'Mientras apoyéis'; }
        document.querySelector('#guias-pago .guias-seccion__titulo').textContent = 'Abiertas por ser un Perro de la Isla';
    });
    const pago = document.getElementById('guias-pago'); if (pago) pago.hidden = !pago.querySelector('.guia-item');
}
document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-pago]'); if (!a) return;
    valores();
    if (a.classList.contains('is-mirando')) return e.preventDefault();
    if (!a.dataset.mia || location.hostname !== 'app.perrosdelaisla.es') return;
    e.preventDefault(); abre(a.dataset.pago, { titulo: a.closest('.guia-item').querySelector('.guia-item__nombre').textContent.trim(), url: a.href });
});
if (lista) {
    new MutationObserver(() => { if (!lista.hidden) compradas(); }).observe(lista, { attributes: true, attributeFilter: ['hidden'] });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !lista.hidden && !document.getElementById(ID)) compradas(); });
}
// El botón atrás del móvil cierra la guía y nada más: va antes que el control de la app.
window.addEventListener('popstate', (e) => { if (consume) { consume = false; e.stopImmediatePropagation(); } else if (document.getElementById(ID)) { e.stopImmediatePropagation(); quita(); } }, true);
document.addEventListener('click', (e) => { const b = e.target.closest('[data-guia]'); if (b) { e.preventDefault(); abre(b.dataset.guia); } });
window.PdliGuias = { abre, cierra };
