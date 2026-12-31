// «Ver el tutorial»: cinco vídeos, uno por parte de la app (31/12/2026, aprobados por Charly). Reemplazan al recorrido de seis pasos.
// Si se regraba uno, se cambia el archivo en /tutorial/ y se sube V, para que los móviles no se queden con el viejo.
const V = 3, ID = 'tu-marco';
const LISTA = [
    ['rutina', 'Rutina', 'Entrenar, marcar lo hecho y ver el progreso', '2:34'],
    ['salud', 'Salud', 'El test de bienestar y los recordatorios', '1:27'],
    ['manada', 'La Manada', 'El feed, los desafíos y los paseos', '2:19'],
    ['reservar', 'Reservar, citas y mensajes', 'Tus clases y cómo escribirnos', '1:01'],
    ['cuenta', 'India y vuestra cuenta', 'Cómo os avisa India y qué hay en el menú de vuestra inicial', '2:11'],
];
const ruta = (id, ext) => `/clases/tutorial/${id}.${ext}?v=${V}`;
let antes, consume = 0, viendo = -1;
const marco = () => document.getElementById(ID);
function lista() {
    const de = viendo; viendo = -1; const s = marco().querySelector('.tu-s'); marco().classList.remove('tu-ve');
    s.innerHTML = `<h1 id="tu-t" tabindex="-1">Cómo funciona la app</h1><p>Cinco vídeos cortos, uno por cada parte. Empieza por el que quieras.</p><ul>${LISTA.map(([id, t, d, m], i) => `<li><button type="button" data-v="${i}"><img src="${ruta(id, 'jpg')}" alt="" loading="lazy"><span><b>${t}</b><small>${d}</small><i>${m} min</i></span></button></li>`).join('')}</ul>`;
    (s.querySelector(`[data-v="${de}"]`) || s.querySelector('#tu-t')).focus({ preventScroll: true });
}
function ve(i) {
    const nuevo = viendo < 0; viendo = i; const [id, t] = LISTA[i], sig = LISTA[i + 1], s = marco().querySelector('.tu-s'); marco().classList.add('tu-ve');
    s.innerHTML = `<h1 id="tu-t" tabindex="-1">${t}</h1><video controls playsinline preload="metadata" controlslist="nodownload" poster="${ruta(id, 'jpg')}" src="${ruta(id, 'mp4')}" aria-label="Vídeo: ${t}"></video><p class="tu-er" role="alert" hidden>No se ha podido cargar el vídeo. Revisa la conexión y vuelve a intentarlo.</p>${sig ? `<button type="button" class="tu-sig" data-v="${i + 1}">Siguiente: ${sig[1]}</button>` : ''}`;
    const v = s.querySelector('video'); v.onerror = () => { s.querySelector('.tu-er').hidden = false; };
    s.querySelector('#tu-t').focus({ preventScroll: true }); if (nuevo) history.pushState({ pdli: 'tutorial' }, ''); v.play().catch(() => { /* se queda con el botón de reproducir */ });
}
const quita = () => { marco()?.remove(); viendo = -1; antes?.isConnected && antes.focus({ preventScroll: true }); };
// «Volver» en la pantalla y el Atrás del móvil hacen lo mismo: del vídeo a la lista, y de la lista a la app.
function atras() { if (!marco()) return; consume++; viendo < 0 ? quita() : lista(); history.back(); }
function abre() {
    if (marco()) return;
    try { localStorage.setItem('pdli_tutorial_invitado', '1'); } catch (_e) { /* India lo invitará igual */ } // ya los conoce: India no insiste
    const app = document.getElementById('screen-app'); antes = document.getElementById('avatar-btn');
    const d = document.createElement('div'); d.id = ID; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'tu-t');
    if (app?.dataset.theme === 'oscuro') d.className = 'osc';
    d.innerHTML = '<div class="tu-b"><button type="button">Volver</button></div><div class="tu-s"></div>';
    d.querySelector('.tu-b button').onclick = atras; d.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); atras(); } };
    // El menú abre al apoyar el dedo: el clic que llega al levantarlo caería sobre un vídeo. Solo cuenta un toque que empezó aquí (o el teclado).
    let tocado = false; d.onpointerdown = () => { tocado = true; };
    d.querySelector('.tu-s').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b && (tocado || !e.detail)) ve(+b.dataset.v); };
    document.body.append(d); history.pushState({ pdli: 'tutorial' }, ''); lista();
}
// Va antes que el control de la app, para que no cambie de pestaña.
window.addEventListener('popstate', (e) => { if (consume) { consume--; e.stopImmediatePropagation(); } else if (marco()) { e.stopImmediatePropagation(); viendo < 0 ? quita() : lista(); } }, true);
window.PdliTutoriales = { abre };
