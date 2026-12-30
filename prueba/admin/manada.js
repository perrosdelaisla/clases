// Moderar la Manada (tanda 4): lo que avisan las familias y lo último que se publicó. Todo pasa por funciones de la
// base que comprueban que quien pregunta es del equipo. De una conversación privada solo llega lo que alguien avisó.
import { getSupabase, getSessionConTimeout } from '../js/supabase.js?v=t4r';
import * as Q from './desafios.js?v=t4r';
const supabase = getSupabase('admin'), $ = (i) => document.getElementById(i);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dia = (t) => new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
let d = null, ver = 'reportes', url = {}, reloj = 0;
const toast = (t) => { const x = $('toast'); x.textContent = t; x.hidden = false; clearTimeout(reloj); reloj = setTimeout(() => { x.hidden = true; }, 3500); };
const rpc = async (n, a) => { const { data, error } = await supabase.rpc(n, a); if (error) throw error; return data; };
const TIPO = { foto: 'Foto o vídeo', progreso: 'Entreno', cumple: 'Cumpleaños', paso: 'Paso superado', hola: 'Presentación', fin: '8 clases', consejo: 'Consejo', peligro: 'Peligro', ruta: 'Ruta' };
const QUE = { publicacion: 'una publicación', comentario: 'un comentario', anuncio: 'un regalo o intercambio', charla: 'una conversación' };

// Un vídeo sale una sola vez, con su foto de portada.
const archivo = (r, portada) => (!r ? '' : !url[r] ? '<small>(el archivo ya no está)</small>' : /\.(mp4|mov|webm)$/.test(r) ? `<video controls playsinline preload="metadata"${url[portada] ? ` poster="${esc(url[portada])}"` : ''} src="${esc(url[r])}#t=0.1"></video>` : `<img src="${esc(url[r])}" alt="" loading="lazy">`);
const medio = (x) => (x.video ? archivo(x.video, x.foto) : archivo(x.foto));
const fotos = (l) => (l?.length ? `<div class="mm-f">${l.map((x) => archivo(x)).join('')}</div>` : '');
// Se ve el nombre que tiene en el administrador y, si en la Manada usa otro, ese debajo.
const alias = (n, a) => (a && a !== n ? `En la Manada: ${esc(a)} · ` : '');
const quitar = (tipo, id, t = 'Borrar') => `<button type="button" class="rojo" data-q="borra" data-t="${tipo}" data-id="${id}">${t}</button>`;
function copia(r) {
    const c = r.copia || {};
    if (r.tipo === 'charla') return `<div class="mm-ch">${(c.mensajes || []).map((m) => `<p><b>${esc(m.quien)}</b> ${esc(m.texto)}<small>${dia(m.t)}</small></p>${medio(m)}`).join('')}</div>`;
    return `${c.titulo ? `<p><b>${esc(c.titulo)}</b></p>` : ''}${c.texto ? `<p>«${esc(c.texto)}»</p>` : ''}${medio(c)}${fotos(c.fotos)}`;
}
const FILA = {
    reportes: (r) => `<li class="mm-c"><h3>Avisan de ${QUE[r.tipo]} de ${esc(r.de || 'una familia')}</h3><small>${alias(r.de, r.de_alias)}Avisa ${esc(r.por || 'una familia')} · ${dia(r.t)}${r.tipo === 'comentario' ? ' · ya está oculto para todos' : ''}</small>${copia(r)}
        <div class="mm-b">${quitar(r.tipo, r.ref, r.tipo === 'charla' ? 'Cerrar la conversación' : 'Borrar')}<button type="button" data-q="bien" data-id="${r.id}">Está bien, dejarlo</button>${r.cliente ? `<a href="./cliente.html?id=${encodeURIComponent(r.cliente)}&desde=${r.id}">Ver su ficha</a>` : ''}</div></li>`,
    publicaciones: (b) => `<li class="mm-c"><h3>${esc(b.quien)}</h3><small>${alias(b.quien, b.alias)}${TIPO[b.tipo] || esc(b.tipo)} · ${dia(b.t)}</small>${b.texto ? `<p>${esc(b.texto)}</p>` : ''}${medio(b)}<div class="mm-b">${quitar('publicacion', b.id)}</div></li>`,
    comentarios: (k) => `<li class="mm-c"><h3>${esc(k.quien)}</h3><small>${alias(k.quien, k.alias)}${dia(k.t)}${k.oculto ? ' · oculto' : ''}</small><p>${esc(k.texto)}</p><div class="mm-b">${quitar('comentario', k.id)}</div></li>`,
    anuncios: (n) => `<li class="mm-c"><h3>${esc(n.titulo)}</h3><small>${esc(n.quien)} · ${alias(n.quien, n.alias)} ${n.trato === 'regalo' ? 'Lo regala' : 'Lo cambia'} · ${dia(n.t)}${n.entregado ? ' · entregado' : ''}</small>${n.texto ? `<p>${esc(n.texto)}</p>` : ''}${fotos(n.fotos)}<div class="mm-b">${quitar('anuncio', n.id)}</div></li>`,
};
const TABS = [['reportes', 'Por revisar'], ['publicaciones', 'Publicaciones'], ['comentarios', 'Comentarios'], ['anuncios', 'Regalos'], ['desafios', 'Desafíos']];
const VACIO = { reportes: 'No hay nada por revisar.', publicaciones: 'Todavía no hay publicaciones.', comentarios: 'Todavía no hay comentarios.', anuncios: 'Todavía no hay regalos ni intercambios.' };
function pinta() {
    const uno = ver === 'desafios' && Q.actual(); $('mm-tit').textContent = uno ? 'Desafío' : 'La manada'; $('mm-tabs').hidden = !!uno;
    $('mm-tabs').innerHTML = TABS.map(([k, t]) => `<button type="button" class="chip${k === ver ? ' is-active' : ''}" data-ver="${k}" aria-pressed="${k === ver}">${t}${k === 'reportes' && d.reportes.length ? ` (${d.reportes.length})` : ''}${k === 'desafios' && Q.cuenta() ? ` (${Q.cuenta()})` : ''}</button>`).join('');
    const a = $('mm-tabs').querySelector('.is-active'); $('mm-tabs').scrollLeft = a.offsetLeft - 20;
    if (ver === 'desafios') { $('mm').innerHTML = Q.html(); return; }
    $('mm').innerHTML = `<p class="mm-v" style="padding:0 0 12px">${d.personas} ${d.personas === 1 ? 'persona ha entrado' : 'personas han entrado'} · ${d.abierta ? 'abierta a las familias' : 'cerrada: solo cuentas de prueba'}</p>${d[ver].length ? `<ul class="mm-l">${d[ver].map(FILA[ver]).join('')}</ul>` : `<p class="mm-v">${VACIO[ver]}</p>`}`;
}
async function carga() {
    d = await rpc('manada_admin');
    const rutas = [...new Set([...d.reportes.flatMap((r) => [r.copia?.foto, r.copia?.video, ...(r.copia?.fotos || []), ...(r.copia?.mensajes || []).flatMap((m) => [m.foto, m.video])]), ...d.publicaciones.flatMap((b) => [b.foto, b.video]), ...d.anuncios.flatMap((n) => n.fotos || [])].filter(Boolean))];
    url = {};
    for (let i = 0; i < rutas.length; i += 100) { const { data } = await supabase.storage.from('manada').createSignedUrls(rutas.slice(i, i + 100), 3600); (data || []).forEach((x) => { if (x.signedUrl) url[x.path] = x.signedUrl; }); }
    // Los desafíos van aparte: si fallan, lo demás se puede moderar igual.
    try { await Q.trae(); } catch (e) { console.error('[desafíos]', e); }
    pinta();
}
Q.inicia({ rpc, supabase, toast, repinta: () => { const y = scrollY; pinta(); scrollTo(0, y); } });
// #desafio-<id> abre ese desafío: es la dirección del aviso de las 12. «Volver» sale primero a la lista.
const lee = () => { if (location.hash.startsWith('#desafio')) ver = 'desafios'; };
addEventListener('hashchange', () => { lee(); if (d) { pinta(); scrollTo(0, 0); } });
// #aviso-<id>: se vuelve de la ficha al mismo aviso. Debajo quedan pantallas viejas en el historial: desde aquí, atrás va al panel.
function alAviso() {
    if (!location.hash.startsWith('#aviso-')) return;
    const b = document.querySelector(`[data-q="bien"][data-id="${CSS.escape(location.hash.slice(7))}"]`);
    history.pushState(null, '', location.pathname);
    addEventListener('popstate', () => { if (location.hash.startsWith('#aviso-')) location.replace('/clases/admin/index.html'); });
    b?.closest('li').scrollIntoView({ block: 'center' });
}
document.querySelector('.btn-back').addEventListener('click', (e) => { if (ver === 'desafios' && Q.actual()) { e.preventDefault(); location.hash = 'desafios'; } });
document.addEventListener('click', async (e) => {
    const v = e.target.closest('[data-ver]'); if (v) { ver = v.dataset.ver; history.replaceState(null, '', ver === 'desafios' ? '#desafios' : location.pathname); pinta(); return; }
    const x = e.target.closest('#mm button'); if (ver === 'desafios' && x) { await Q.toca(x); return; }
    const b = e.target.closest('[data-q]'); if (!b || b.disabled) return;
    const { q, t, id } = b.dataset;
    if (q === 'borra' && !confirm(t === 'charla' ? '¿Cerrar esta conversación? Dejarán de poder escribirse.' : '¿Borrarlo para todas las familias? No se puede recuperar.')) return;
    b.disabled = true;
    try { await (q === 'borra' ? rpc('manada_equipo_borra', { p_tipo: t, p_id: id }) : rpc('manada_equipo_bien', { p_reporte: id })); await carga(); toast(q === 'borra' ? 'Hecho' : 'Revisado: se queda como estaba'); }
    catch (er) { console.error('[manada]', er); toast('No se ha podido. Inténtalo de nuevo.'); b.disabled = false; }
});
(async () => {
    try { const { data: { session } } = await getSessionConTimeout(8000, 'admin'); if (!session) return location.replace('/clases/admin/index.html'); lee(); await carga(); alAviso(); Q.limpia().catch((e) => console.warn('[desafíos] limpieza:', e?.message || e)); }
    catch (e) { console.error('[manada]', e); $('mm').innerHTML = `<p class="mm-v">${e?.code === 'P0001' ? esc(e.message) : 'No se ha podido cargar. Vuelve a abrir la página.'}</p>`; }
})();
