// Pantalla completa de la Manada: al tocar una foto se ve entera; al tocar
// un aviso, un logro o un cumpleaños se abre la publicación con sus botones y comentarios.
// Se cierra con la equis o con el botón Atrás del móvil.
const pila = []; let consumir = 0;
let misma = false;
function abre(cierra) { if (!misma) history.pushState({ pdli: 'ver' }, ''); pila.push(cierra); }
export function pagina(el, al) { document.getElementById('screen-app').append(el); abre(() => { el.remove(); al?.(); }); }
// Pasa de una pantalla completa a otra sin sumar otro paso al "Atrás".
export function cambia(abrir) { if (!pila.length) return abrir(); pila.pop()(); misma = true; abrir(); misma = false; if (!pila.length) { consumir++; history.back(); } }
export function cierraTodo() { const n = pila.length; if (!n) return; while (pila.length) pila.pop()(); consumir++; history.go(-n); }
// Va antes que el "Atrás" de la app (captura), para que no cambie de pestaña.
addEventListener('popstate', (e) => {
    if (consumir) { consumir--; return e.stopImmediatePropagation(); }
    if (!pila.length) {
        // Una hoja abierta sobre la pestaña: el «Atrás» la cierra y no cambia de sitio (misma ancla que usa app.js).
        const h = document.getElementById('fm-hoja') || document.getElementById('mv'); if (!h) return;
        e.stopImmediatePropagation(); h.fuera ? h.fuera() : h.remove(); return history.pushState({ pdli: 'anchor' }, '');
    }
    e.stopImmediatePropagation();
    const hoja = document.getElementById('fm-hoja');
    if (hoja && !document.getElementById('vr-foto')) { hoja.fuera ? hoja.fuera() : hoja.remove(); return history.pushState({ pdli: 'ver' }, ''); }
    pila.pop()();
}, true);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && pila.length && (!document.getElementById('fm-hoja') || document.getElementById('vr-foto'))) { e.stopImmediatePropagation(); history.back(); } });

function equis() {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'vr-x'; b.setAttribute('aria-label', 'Cerrar'); b.textContent = '×';
    b.onclick = (e) => { e.stopPropagation(); history.back(); }; return b;
}
// Una o varias fotos: se pasan con el dedo.
export function galeria(srcs, i = 0, alt = '') {
    const v = document.createElement('div'); v.id = 'vr-foto'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-label', 'Foto a pantalla completa');
    const tira = document.createElement('div'); tira.className = 'vr-tira';
    for (const s of srcs) { const m = document.createElement('img'); m.src = s; m.alt = alt; tira.append(m); }
    v.append(tira, equis()); document.body.append(v); tira.scrollLeft = i * tira.clientWidth; abre(() => v.remove());
    if (srcs.length < 2) return;
    const n = document.createElement('span'); n.className = 'vr-n'; const pon = () => { n.textContent = `${Math.round(tira.scrollLeft / tira.clientWidth) + 1}/${srcs.length}`; }; pon(); tira.onscroll = pon; v.append(n);
}
const foto = (img) => galeria([img.src], 0, img.alt);
let abierta = null;
const quita = () => { const c = document.querySelector('.fm-c.vr-full'); c?.classList.remove('vr-full'); c?.querySelector(':scope > .vr-x')?.remove(); document.body.classList.remove('vr'); };
function pon(c) { c.classList.add('vr-full'); c.prepend(equis()); c.scrollTop = 0; document.body.classList.add('vr'); }
function publicacion(c) { abierta = c.dataset.id; pon(c); abre(() => { abierta = null; quita(); }); }
// Si el muro se vuelve a dibujar, la publicación sigue abierta; si ya no está (borrada o avisada), se cierra.
export function repone() {
    if (!abierta) return;
    const c = document.querySelector(`#tab-paseos .fm-c[data-id="${abierta}"]`);
    if (c) { if (!c.classList.contains('vr-full')) pon(c); } else cierra();
}
export function cierra() { if (!pila.length) return; pila.pop()(); consumir++; history.back(); }
// Toque en la parte de arriba de una tarjeta. "entera" = no es una foto suelta.
export function toca(c, entera, img) {
    if (!c.isConnected) return;
    if (entera && !c.classList.contains('vr-full')) return publicacion(c);
    if (img) foto(img);
}
export const hayAbiertas = () => pila.length > 0;
