// India, la asistente. Los gestos están en expresiva.js (<pdli-india animo="…">).
import './expresiva.js?v=t4b';
export const PIEZAS = ['cola', 'pata', 'cuerpo', 'oi', 'od', 'lisa'];
export const indiaHTML = (animo = 'contenta') => `<pdli-india class="india-d" animo="${animo}"></pdli-india>`;

const pon = (el, a) => el?.setAttribute('animo', a);
const espera = new WeakMap();
// Gesto pasajero: lo hace y vuelve al que tenía.
export function gesto(el, animo, ms = 1600, vuelta) {
    if (!el) return; const e = espera.get(el), base = vuelta || e?.base || el.getAttribute('animo') || 'contenta'; clearTimeout(e?.id);
    pon(el, animo); espera.set(el, { base, id: setTimeout(() => { espera.delete(el); pon(el, base); }, ms) });
}
const fijo = (el, a) => { if (!el) return; clearTimeout(espera.get(el)?.id); espera.delete(el); pon(el, a); };

// Si la tocan le hace gracia; si insisten mucho, se enfada un momento.
let toques = [];
document.addEventListener('click', (e) => {
    const el = e.target.closest('pdli-india'); if (!el || el.closest('.jaime-fab, #ix')) return;
    const n = Date.now(); toques = [...toques.filter((t) => n - t < 3500), n];
    if (toques.length >= 5) { toques = []; gesto(el, 'enfadada', 2600); } else gesto(el, toques.length % 2 ? 'risa' : 'encantada', 1500);
});

// ── El chat y el rincón ──
const enChat = () => document.querySelector('.jaime-chat__cara'), rincon = () => document.querySelector('#jaime-fab pdli-india');
let antes = 'normal', hablaHasta = 0, lleva = null;
const quieta = () => (lleva ? `trae-${lleva}` : 'contenta'); // a lo que vuelve en el rincón
window.PdliIndia = { estado(e) {
    if (e === 'pensando') fijo(enChat(), 'piensa');
    else if (e === 'normal' && antes === 'pensando') {
        const m = [...document.querySelectorAll('.jaime-chat__fila--jaime')].pop()?.textContent || '';
        if (m.includes('no puedo responder')) gesto(enChat(), 'duda', 4000, 'contenta');
        else { const ms = Math.min(6500, Math.max(1800, m.length * 45)); hablaHasta = Date.now() + ms; gesto(enChat(), 'habla', ms, 'contenta'); }
    }
    // Con un aviso en la boca no se duerme.
    if (lleva) { /* sigue esperando */ }
    else if (e === 'durmiendo') fijo(rincon(), 'dormida'); else if (antes === 'durmiendo') gesto(rincon(), 'escucha', 1100, 'contenta');
    antes = e;
},
// Con un aviso sin leer trae algo en la boca: zapatilla si hay algo pendiente,
// hueso si es una buena noticia. null = ya no hay aviso: lo suelta.
trae(que) {
    if ((que || null) === lleva) return;
    lleva = que || null; fijo(rincon(), quieta());
} };
if (window.PdliIndiaTrae) window.PdliIndia.trae(window.PdliIndiaTrae); // el aviso llegó antes que este archivo
// Mientras el tutor escribe, escucha. Si borra todo y se queda parado, duda.
document.addEventListener('input', (e) => { if (e.target.id === 'jaime-chat__input') gesto(enChat(), e.target.value.trim() ? 'escucha' : 'duda', 3000, 'contenta'); });
document.addEventListener('focusin', (e) => { if (e.target.id === 'jaime-chat__input' && antes !== 'pensando' && Date.now() > hablaHasta) gesto(enChat(), 'escucha', 2600, 'contenta'); });
// Mientras lee en voz alta, mueve la boca.
setInterval(() => { if (document.querySelector('.jaime-speak--playing')) gesto(document.querySelector('#jaime-chat:not([hidden])') ? enChat() : rincon(), 'habla', 700, document.querySelector('#jaime-chat:not([hidden])') ? 'contenta' : quieta()); }, 350);
// Cuando se abre su aviso, lo dice ella.
const burbuja = document.getElementById('jaime-burbuja');
if (burbuja) new MutationObserver(() => { if (!burbuja.hidden) setTimeout(() => { if (!burbuja.hidden) gesto(rincon(), 'habla', 3200, quieta()); }, 600); }).observe(burbuja, { attributes: true, attributeFilter: ['hidden'] });
// En el rincón no se queda quieta: de vez en cuando hace algo. Sin «sorprendida»:
// su «!» rojo parecía un aviso, y el aviso es lo que trae en la boca (29/12/2026).
setInterval(() => { const r = rincon(); if (r && r.getAttribute('animo') === 'contenta' && !document.hidden) gesto(r, ['guino', 'escucha', 'risa', 'piensa', 'orgullosa', 'duda'][Math.floor(Math.random() * 6)], 1900); }, 7500);
