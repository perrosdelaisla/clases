// Perfiles, comentarios, compañeros de entrenamiento y mensajes privados entre familias.
// «Compañero de entrenamiento» (Charly, 27/12): se invita a quien comparte un ejercicio asignado, para ayudarse con él,
// escribirse y mandarse vídeos. Solo se ve el ejercicio en común, nunca el protocolo ni el problema del perro.
// Reglas: el equipo puede quitar cualquier comentario, cada persona borra los suyos y los de sus publicaciones, y todas
// pueden avisar; solo se escriben quienes aceptaron la invitación; se puede bloquear. Todo va por persona, no por familia.
import * as R from './ver.js?v=ap1';
import * as T from './manada-regalos.js?v=ap1';
import { puede, apoya, invita } from './apoyo.js?v=ap1';
import { D, esc, rpc, falla, listo, firma, caraDe, url, tarjetas, pendientes, sube, prepara, tira, quita, MAX_VIDEO } from './manada-datos.js?v=ap1';
import { hoja, cierraHoja } from './manada-hoja.js?v=ap1';
import { video } from './manada-momentos.js?v=ap1';
const A = () => window.PdliApp, MIN = 6e4;
let app = {};
export function inicia(x) { app = x; T.inicia({ chat, abrirCharla, marca }); }

const cuando = (t) => { const m = Math.round((Date.now() - t) / MIN); if (m < 2) return 'ahora'; if (m < 60) return `${m} min`; const h = Math.round(m / 60); return h < 24 ? `${h} h` : `${Math.round(h / 24)} d`; };
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const CERRAR = '<button type="button" class="eg-btn eg-btn--b" data-h="no">Cerrar</button>';
const comunesDe = (p) => (p.comunes || []).map((e) => e.nombre).join(', ');

// ── Avisos y menú de arriba ──
const punto = (n) => n ? `<b class="so-n" aria-label="${n} pendientes">${n}</b>` : '';
const arriba = (attr, t, d, n = 0) => `<button type="button" class="so-menu" ${attr} aria-label="${t}">${svg(d)}${punto(n)}</button>`;
// Un solo menú para la Manada (Charly, 27/12: «no agregues botones por todos lados»). Lo que se sume, va aquí.
export const botonMenu = () => `<span class="so-top">${arriba('data-fm="sube"', 'Publicar una foto o un vídeo', 'M12 5v14M5 12h14')}${arriba('data-so="avisos"', 'Avisos', 'M18 16V11a6 6 0 0 0-12 0v5l-2 2h16ZM10 21h4', D.piden.length + D.duelos.length)}${arriba('data-so="mensajes"', 'Mensajes', 'M4 5h16v11H9l-5 4Z', D.sinLeer.length)}${arriba('data-so="menumanada"', 'Menú de la Manada', 'M4 7h16M4 12h16M4 17h16')}</span>`;
// El punto rojo en la pestaña, visible desde cualquier parte de la app, y los numeritos de arriba.
export function marca() {
    const b = document.querySelector('.bottom-nav__btn[data-tab-target="paseos"]'); if (!b) return;
    let x = b.querySelector('.bottom-nav__badge'); if (!x) { x = document.createElement('span'); x.className = 'bottom-nav__badge'; b.append(x); }
    x.hidden = !listo() || !(D.piden.length + D.duelos.length + D.sinLeer.length);
    [['avisos', D.piden.length + D.duelos.length], ['mensajes', D.sinLeer.length]].forEach(([so, n]) => { const m = document.querySelector(`.so-top [data-so="${so}"]`); if (!m) return; m.querySelector('.so-n')?.remove(); m.insertAdjacentHTML('beforeend', punto(n)); });
}
export async function mira() { if (!listo()) return; try { await pendientes(); await firma(D.piden.map((p) => p.foto)); marca(); notifica(); if (document.getElementById('so-msj')) pintaLista(); } catch (_e) { /* a la próxima */ } }

const fila = (so, t) => `<li><button type="button" data-so="${so}"><span>${t}</span><i aria-hidden="true">›</i></button></li>`;
function menumanada() {
    hoja(`<h2 id="fm-ht">La manada</h2><ul class="so-mm">
        ${fila('miperfil', 'Mi perfil')}${fila('amigos', 'Compañeros de entrenamiento')}${fila('trueque', 'Regalar o intercambiar')}${apoya() ? fila('apoyo', 'Tu apoyo a la manada') : puede() ? fila('apoyo', 'Apoyar a la manada') : ''}
        ${D.yo.equipo ? fila('consejo', 'Subir el consejo de la semana<small>Esto solo lo ves tú</small>') : ''}${fila('normas', 'Normas de la manada')}
        <li><a href="https://instagram.com/perrosdelaisla" target="_blank" rel="noopener"><span>Instagram<small>@perrosdelaisla</small></span><i aria-hidden="true">›</i></a></li></ul>${CERRAR}`);
}
const frase = (p) => `<b>${esc(p.nombre)}</b>${p.quien?.startsWith(`${p.nombre} con `) ? `, con ${esc(p.quien.slice(p.nombre.length + 5))},` : ''} te invita a entrenar en compañía: ${esc(comunesDe(p))}`;
const fraseDuelo = (x) => (x.que === 'reto' ? `<b>${esc(x.nombre)}</b> te reta a un duelo de preguntas` : `Ya se sabe quién ha ganado tu duelo con <b>${esc(x.nombre)}</b>`);
async function avisos() {
    try { await pendientes(); await firma(D.piden.map((p) => p.foto)); marca(); } catch (_e) { /* se enseña lo que ya había */ }
    let ch = []; if (D.sinLeer.length) try { ch = (await rpc('manada_mis_charlas')).filter((c) => c.nuevo); } catch (e) { return falla(e); }
    const l = [...D.piden.map((p) => `<button type="button" data-so="familia" data-k="${p.id}"><span>${frase(p)}</span><i>›</i></button>`), ...D.duelos.map((x) => `<button type="button" data-so="duelo" data-k="${x.duelo}"><span>${fraseDuelo(x)}</span><i>›</i></button>`),
        ...ch.map((c) => `<button type="button" data-so="chat" data-k="${c.id}"><span>Mensaje de <b>${esc(c.otro.quien)}</b>${c.anuncio ? `, por ${esc(c.anuncio.titulo)}` : ''}</span><i>›</i></button>`)];
    hoja(`<h2 id="fm-ht">Avisos</h2>${l.length ? `<ul class="so-mm">${l.map((x) => `<li>${x}</li>`).join('')}</ul>` : '<p>No tienes avisos nuevos.</p>'}${CERRAR}`);
}
// Como la notificación del móvil: sale una sola vez por invitación, no cada vez que se abre la app.
const VISTAS = 'pdli_manada_avisadas', vistas = () => { try { return JSON.parse(localStorage.getItem(VISTAS)) || []; } catch (_e) { return []; } };
function notifica() {
    // Nunca encima de una pregunta: taparía el reloj.
    const l = [...D.piden.map((p) => [p.id, 'familia', p.id, frase(p)]), ...D.duelos.map((x) => [x.duelo + x.que, 'duelo', x.duelo, fraseDuelo(x)])], p = l.find((x) => !vistas().includes(x[0])), z = document.getElementById('screen-app');
    if (!p || !z?.offsetHeight || document.getElementById('so-push') || document.getElementById('du-pg')) return;
    try { localStorage.setItem(VISTAS, JSON.stringify([...vistas(), p[0]].slice(-60))); } catch (_e) { /* modo privado */ }
    const n = document.createElement('div'); n.id = 'so-push'; n.setAttribute('role', 'status');
    n.innerHTML = `<button type="button" data-so="${p[1]}" data-k="${p[2]}"><img src="./img/logo.png" alt=""><span><small>Perros de la Isla · ahora</small>${p[3]}</span></button><button type="button" aria-label="Cerrar el aviso">×</button>`;
    n.onclick = () => n.remove(); z.append(n); setTimeout(() => n.remove(), 9000);
}

// ── Comentarios ──
const abiertos = new Set();
// Quién le ha dado me gusta, como en Instagram (Charly, 30/12).
export const quienes = (f) => (f.n ? `<button type="button" class="so-gu" data-so="gustan" data-k="${f.id}">Le gusta a ${f.n} ${f.n === 1 ? 'persona' : 'personas'}</button>` : '');
async function gustan(k) {
    let l; try { l = await rpc('manada_quien_gusta', { p_id: k }); await firma(l.map((p) => p.foto)); } catch (e) { return falla(e); }
    hoja(`<h2 id="fm-ht">Le gusta a</h2>${l.length ? `<ul class="so-l">${l.map((p) => persona(p, '')).join('')}</ul>` : '<p>Todavía a nadie.</p>'}${CERRAR}`);
}
const GLOBO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.500a8.400 8.400 0 0 1-12.400 7.400L3 21l2.100-5.600A8.400 8.400 0 1 1 21 11.500Z"/></svg>';
export const comentar = (f) => `<button type="button" class="so-bc" data-so="comentar" data-k="${f.id}" aria-label="Comentar">${GLOBO}<b>${f.coms.length || ''}</b></button>`;
export function bloque(f) {
    const l = f.coms;
    return `<div class="so-com${abiertos.has(f.id) ? ' ab' : ''}${l.length ? '' : ' so-0'}" data-post="${f.id}">${l.length > 3 ? `<button type="button" class="so-todos" data-so="comentar" data-k="${f.id}">Ver los ${l.length} comentarios</button>` : ''}${l.length ? `<ul>${l.map((c) => {
        const borra = c.mio || f.propia;
        return `<li data-c="${c.id}"><div class="so-t"><p><button type="button" class="so-q" data-so="familia" data-k="${c.de}">${esc(c.quien)}</button><small>${cuando(c.t)}</small></p><p class="so-tx">${esc(c.texto)}</p></div>
        <button type="button" class="so-mas" data-so="menu" aria-label="Opciones del comentario" aria-expanded="false"><i></i><i></i><i></i></button><div class="so-op" hidden>${borra ? '<button type="button" data-so="borra">Borrar</button>' : ''}${c.mio ? '' : '<button type="button" data-so="avisa">Avisar al equipo</button>'}</div></li>`; }).join('')}</ul>` : ''}
        <form class="so-f"><input name="t" maxlength="200" autocomplete="off" placeholder="Escribe un comentario" aria-label="Escribe un comentario"><button type="submit">Enviar</button></form></div>`;
}
function repinta(id) {
    const f = D.fotos.find((x) => x.id === id), z = document.querySelector(`.so-com[data-post="${id}"]`); if (!z || !f) return;
    const n = z.parentElement.querySelector('.so-bc b'); z.outerHTML = bloque(f); if (n) n.textContent = f.coms.length || '';
}

// ── Compañeros ──
const persona = (p, der) => `<li><button type="button" class="so-p" data-so="familia" data-k="${p.id}"><img src="${esc(caraDe(p))}" alt=""><span>${esc(p.quien)}</span></button>${der}</li>`;
const bt = (so, k, t, gris) => `<button type="button" class="so-b${gris ? ' so-b--g' : ''}" data-so="${so}" data-k="${k}">${t}</button>`;
async function amigos() {
    let c; try { c = await rpc('manada_companeros'); await firma([...c.gente, ...c.bloqueadas].map((p) => p.foto)); } catch (e) { return falla(e); }
    const de = (r) => c.gente.filter((p) => p.rel === r), lista = (t, l, der) => l.length ? `<h3>${t}</h3><ul class="so-l">${l.map((p) => persona(p, der(p.id))).join('')}</ul>` : '';
    const elegidos = D.yo.companero ? c.ejercicios.filter((e) => D.yo.deja?.includes(e.codigo)).length : 0;
    hoja(`<h2 id="fm-ht">Compañeros de entrenamiento</h2><p>Familias que entrenan algún ejercicio igual que vosotros, para ayudaros con él. Para hablar con el equipo, usa la pestaña <b>Mensajes</b> de abajo.</p>
        ${lista('Os han invitado', de('pide').filter((p) => p.comunes.length), (k) => bt('acepta', k, 'Aceptar') + bt('rechaza', k, 'No', 1))}
        ${lista('Vuestros compañeros', de('amigos'), (k) => bt('escribe', k, 'Escribir'))}
        ${lista('Esperando respuesta', de('enviada'), (k) => bt('rechaza', k, 'Cancelar', 1))}
        ${lista('Bloqueadas', c.bloqueadas, (k) => bt('desbloquea', k, 'Desbloquear', 1))}
        ${c.gente.length ? '' : `<p>${elegidos ? 'Todavía no tenéis compañeros. Invita desde el perfil de otra familia.' : D.yo.companero ? 'No has marcado ningún ejercicio, así que nadie puede invitarte todavía.' : 'Lo tienes apagado: nadie ve qué ejercicios hacéis.'}</p>`}${elegidos ? '' : `<button type="button" class="eg-btn" data-so="edita">${D.yo.companero ? 'Elegir ejercicios' : 'Encenderlo y elegir ejercicios'}</button>`}${CERRAR}`);
}

// ── Perfil ──
const HITO = { paso: 'Paso superado', fin: '8 clases', consejo: 'Consejo', hola: 'Presentación' };
const sel = (f) => f.aviso ? f.aviso.peligro || f.aviso.nombre : f.cumple ? 'Cumpleaños' : f.prog ? 'Entreno' : HITO[f.hito?.tipo] || '';
let viendo = null, posts = [], ejercicios = [];
async function traePerfil(k) {
    const p = await rpc('manada_perfil', { p_id: k });
    [posts] = await Promise.all([tarjetas(p.publicaciones), firma([p.foto])]);
    if (p.mio) ejercicios = (await rpc('manada_companeros')).ejercicios;
    return p;
}
function pintaPerfil(x, p) {
    const k = p.id, r = p.rel, ver = !p.bloqueada, deja = ejercicios.filter((e) => D.yo.deja?.includes(e.codigo)), puede = !p.mio && !p.casa && ver && p.comunes.length > 0;
    const acc = p.mio ? '<button type="button" class="so-b" data-so="edita">Editar mi perfil</button>' : p.bloqueada ? bt('desbloquea', k, 'Desbloquear') : r === 'amigos' ? bt('escribe', k, 'Enviar mensaje') + bt('rechaza', k, 'Dejar de ser compañeros', 1)
        : r === 'enviada' ? bt('rechaza', k, 'Cancelar invitación', 1) : r === 'pide' && puede ? bt('acepta', k, 'Aceptar') + bt('rechaza', k, 'No aceptar', 1) : puede ? bt('pide', k, 'Invitar como compañero') : '';
    x.innerHTML = `<div class="so-pg"><header><button type="button" data-so="vuelve" aria-label="Volver">‹</button><b>${p.mio ? 'Mi perfil' : 'Perfil'}</b></header>
        <div class="so-pf"><img class="so-pf-c" src="${esc(caraDe(p))}" alt="Foto de ${esc(p.nombre)}"><h2>${esc(p.nombre)}</h2>${p.frase ? `<p>${esc(p.frase)}</p>` : ''}${p.titulo ? '<p class="so-ti">Soy un Perro de la Isla</p>' : ''}</div>
        ${r === 'pide' && puede ? `<p>${frase(p)}.</p>` : ''}${r === 'enviada' ? '<p>Invitación enviada. Podréis escribiros cuando la acepten.</p>' : ''}<div class="so-acc">${acc}</div>
        ${puede ? `<h3>Ejercicios en común</h3><ul class="so-co">${p.comunes.map((e) => `<li>${esc(e.nombre)}</li>`).join('')}</ul>` : ''}
        ${p.mio ? `<h3>Compañero de entrenamiento</h3>${D.yo.companero && deja.length ? `<p>Las familias que hacen alguno de estos ejercicios lo ven aquí:</p><ul class="so-co">${deja.map((e) => `<li>${esc(e.nombre)}</li>`).join('')}</ul>` : `<p>${D.yo.companero ? 'Encendido, pero no has marcado ningún ejercicio: no se ve ninguno.' : 'Apagado: nadie ve qué ejercicios hacéis.'}</p>`}` : ''}
        ${ver ? `<h3>${p.perros.length > 1 ? 'Sus perros' : 'Su perro'}</h3><ul class="so-pe">${p.perros.map((d) => `<li><img src="${esc(d.foto || './img/india-cara.webp')}" alt=""><span>${esc(d.nombre)}</span></li>`).join('')}</ul>
        <h3>Publicaciones</h3>${posts.length ? `<div class="so-gr">${posts.map((f) => `<button type="button" data-so="post" data-k="${f.id}" aria-label="Ver publicación"><img src="${esc(f.src || f.aviso?.foto || f.cara)}" alt="" loading="lazy">${sel(f) ? `<span>${esc(sel(f))}</span>` : ''}</button>`).join('')}</div>` : '<p>Todavía no hay publicaciones.</p>'}` : ''}
        ${!p.mio && !p.casa && ver ? `<div class="so-acc">${bt('bloquea', k, 'Bloquear', 1)}</div>` : ''}</div>`;
}
export async function familia(k) {
    cierraHoja(); let p; try { p = await traePerfil(k); } catch (e) { return falla(e, 'No hemos podido abrir el perfil.'); }
    viendo = p; const x = document.getElementById('so-perfil'); if (x) { pintaPerfil(x, p); x.scrollTop = 0; return; }
    const n = document.createElement('div'); n.id = 'so-perfil'; n.setAttribute('role', 'dialog'); n.setAttribute('aria-modal', 'true'); n.setAttribute('aria-label', 'Perfil'); pintaPerfil(n, p);
    // Si hay una publicación abierta a pantalla completa, el perfil la sustituye.
    document.querySelector('.fm-c.vr-full') ? R.cambia(() => R.pagina(n)) : R.pagina(n);
}
const refresca = async (k) => { const x = document.getElementById('so-perfil'); if (x && viendo?.id === k) { try { viendo = await traePerfil(k); pintaPerfil(x, viendo); } catch (_e) { /* se queda como estaba */ } } };
async function edita() {
    try { ejercicios = (await rpc('manada_companeros')).ejercicios; } catch (e) { return falla(e); }
    const y = D.yo; let file = null;
    const h = hoja(`<h2 id="fm-ht">Editar mi perfil</h2><img id="so-fv" src="${esc(caraDe(y))}" alt="Tu foto de perfil">
        <label class="so-fi">Cambiar mi foto<input type="file" accept="image/*"></label>
        <label>Tu nombre<input id="so-no" maxlength="20" autocomplete="off" value="${esc(y.nombre)}"></label>
        <label>Una frase sobre vosotros <em>(si quieres)</em><input id="so-fr" maxlength="80" autocomplete="off" value="${esc(y.frase || '')}"></label>
        <p>Tu nombre, tu foto y tu frase los ven las otras familias. Sin apellido ni datos de contacto.</p>
        <label class="so-ck"><input type="checkbox" id="so-ap"${y.companero ? ' checked' : ''}> Ser compañero de entrenamiento</label>
        <p>Si lo enciendes, las familias que hacen un ejercicio igual verán solo los que marques y podrán invitarte.</p>
        <fieldset class="so-dj" id="so-dj"${y.companero ? '' : ' hidden'}><legend>¿Cuáles dejas ver?</legend>${ejercicios.map((e) => `<label class="so-ck"><input type="checkbox" value="${esc(e.codigo)}"${y.deja?.includes(e.codigo) ? ' checked' : ''}> ${esc(e.nombre)}</label>`).join('') || '<p>Todavía no tenéis ejercicios asignados.</p>'}</fieldset>
        <button type="button" class="eg-btn" data-h="si">Guardar</button>${CERRAR}`, async () => {
        const nombre = h.querySelector('#so-no').value.trim(); if (!nombre) { A().toast('Escribe tu nombre', 'error'); return false; }
        const companero = h.querySelector('#so-ap').checked, deja = [...h.querySelectorAll('#so-dj input:checked')].map((i) => i.value), vieja = y.foto, foto = file ? await sube(file) : null;
        try { await rpc('manada_editar_perfil', { p: { nombre, frase: h.querySelector('#so-fr').value.trim(), companero, deja, ...(foto ? { foto } : {}) } }); } catch (e) { tira(foto); throw e; }
        if (foto) tira(vieja);
        await app.recarga(); await refresca(y.id);
        A().toast(companero && !deja.length ? 'Perfil guardado. No has marcado ningún ejercicio: no se ve ninguno' : 'Perfil guardado', 'success');
    });
    h.querySelector('input[type=file]').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { file = await prepara(f); h.querySelector('#so-fv').src = URL.createObjectURL(file); } catch (_e) { A().toast('No hemos podido abrir esa foto. Prueba con otra.', 'error'); } };
    h.querySelector('#so-ap').onchange = (e) => { h.querySelector('#so-dj').hidden = !e.target.checked; };
}

// ── Mensajes ──
// El chat se usa como WhatsApp (Charly, 27/12: «formatos reconocibles»): cara y nombre arriba, burbujas con la hora y
// abajo el clip, el texto y la flecha. Lo demás, en los tres puntitos. Mientras está abierto, se mira cada pocos segundos.
const hora = (t) => { const d = new Date(t), h = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? h : `${d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} ${h}`; };
const alFinal = (u) => { u.scrollTop = u.scrollHeight; };
const burbujas = (l) => l.map((m) => `<li class="${m.mio ? 'yo' : ''}">${m.video ? video(url(m.video)) : m.foto ? `<img src="${esc(url(m.foto))}" alt="Foto" data-so="amplia">` : ''}${esc(m.texto)}<small>${hora(m.t)}</small></li>`).join('') || '<li class="so-vacio">Todavía no hay mensajes.</li>';
let ch = null, reloj = 0;
async function trae(id) { const c = await rpc('manada_charla', { p_id: id }); await firma([c.otro.foto, c.anuncio?.foto, ...c.mensajes.flatMap((m) => [m.foto, m.video])]); D.sinLeer = D.sinLeer.filter((x) => x !== id); marca(); return c; }
const pg = () => [...document.querySelectorAll('#wa-pg')].at(-1);
async function chat(id) {
    cierraHoja(); let c; try { c = await trae(id); } catch (e) { return falla(e, 'No hemos podido abrir la conversación.'); }
    const vuelve = pg() && ch?.id === id && document.getElementById('so-perfil');   // del perfil a la charla que ya estaba debajo
    ch = c; if (vuelve) return R.cierra();
    pg() ? R.cambia(monta) : monta();
    clearInterval(reloj); reloj = setInterval(async () => { if (!pg()) { clearInterval(reloj); ch = null; if (document.getElementById('so-msj')) pintaLista(); return; } if (!document.hidden) refrescaChat(); }, 8000);
}
// Solo se redibuja si hay algo nuevo, para no cortar un vídeo ni mover lo que se está leyendo.
async function refrescaChat(baja) {
    const id = ch?.id; if (!id) return; let c; try { c = await trae(id); } catch (e) { if (e.visible && pg()) { R.cierra(); falla(e); } return; }
    if (ch?.id !== id || !pg()) return; const nuevo = c.mensajes.at(-1)?.id !== ch.mensajes.at(-1)?.id, cerro = c.anuncio?.cerrada !== ch.anuncio?.cerrada; ch = c;
    if (cerro) pg().querySelector('.wa-in')?.replaceWith(Object.assign(document.createElement('p'), { className: 'wa-fin', textContent: 'Ya está entregado. La conversación está cerrada.' }));
    if (!nuevo) return; const u = pg().querySelector('.so-ch'), abajo = u.scrollHeight - u.scrollTop - u.clientHeight < 80; u.innerHTML = burbujas(c.mensajes); if (baja || abajo) alFinal(u);
}
async function manda(m) { const id = ch.id; await rpc('manada_escribir', { p_id: id, p: m }); await refrescaChat(true); }
function monta() {
    const c = ch, k = c.otro, n = c.anuncio, x = document.createElement('div'); x.id = 'wa-pg'; x.setAttribute('role', 'dialog'); x.setAttribute('aria-modal', 'true'); x.setAttribute('aria-label', `Chat con ${k.quien}`);
    const op = (so, t, v = c.id) => `<button type="button" data-so="${so}" data-k="${v}">${t}</button>`;
    x.innerHTML = `<header><button type="button" data-so="vuelve" aria-label="Volver">‹</button><button type="button" class="wa-q" data-so="familia" data-k="${k.id}"><img src="${esc(caraDe(k))}" alt=""><span>${esc(k.quien)}<small>${n ? 'Solo sobre este objeto' : 'Compañeros de entrenamiento'}</small></span></button>
            <button type="button" class="wa-m" data-so="menu" aria-label="Opciones del chat" aria-expanded="false">⋮</button><div class="so-op wa-op" hidden>${n ? '' : op('equipo', 'Preguntar al equipo')}${n?.mia && !n.cerrada ? op('entregado', 'Marcar como entregado', n.id) : ''}${op('avisachat', 'Avisar al equipo')}${op('bloquea', 'Bloquear', k.id)}</div></header>
        ${n ? `<button type="button" class="wa-obj" data-tq="anuncio" data-id="${n.id}">${n.foto ? `<img src="${esc(url(n.foto))}" alt="">` : ''}<span>${esc(n.titulo)}</span><i aria-hidden="true">›</i></button>` : c.comunes.map((e) => `<details class="wa-fc"><summary>Cómo se hace: ${esc(e.nombre)}</summary><p>${esc(e.como || 'La ficha la tienes en Rutina.')}</p></details>`).join('')}
        <ul class="so-ch">${burbujas(c.mensajes)}</ul>
        ${n?.cerrada ? '<p class="wa-fin">Ya está entregado. La conversación está cerrada.</p>' : `<form class="so-f wa-in"><label aria-label="Adjuntar foto o vídeo">${svg('M20 11.500 12 19.500a5 5 0 0 1-7-7l9-9a3.400 3.400 0 0 1 4.800 4.800l-9 9a1.700 1.700 0 0 1-2.400-2.400l7.800-7.800')}<input type="file" accept="image/*,video/*"></label>
            <input name="t" maxlength="500" autocomplete="off" placeholder="Mensaje" aria-label="Escribe un mensaje"><button type="submit" aria-label="Enviar">${svg('M4 12 20 4l-5 16-3.500-6.500ZM11.500 13.500 20 4')}</button></form>`}`;
    R.pagina(x); const u = x.querySelector('.so-ch'); alFinal(u); u.querySelectorAll('img').forEach((i) => { i.onload = () => alFinal(u); });
    if (n?.cerrada) return;
    x.querySelector('input[type=file]').onchange = async (e) => {
        const f = e.target.files[0]; e.target.value = ''; if (!f) return; let ruta = null; const v = f.type.startsWith('video/');
        if (v && f.size > MAX_VIDEO) return A().toast('Ese vídeo pesa demasiado. Graba uno más corto.', 'error');
        let listo_ = f; if (!v) try { listo_ = await prepara(f); } catch (_e) { return A().toast('No hemos podido abrir ese archivo. Prueba con otro.', 'error'); }
        const w = document.createElement('li'); w.className = 'yo'; w.setAttribute('role', 'status'); w.textContent = v ? 'Enviando el vídeo…' : 'Enviando la foto…'; u.append(w); alFinal(u);
        try { ruta = await sube(listo_); await manda(v ? { video: ruta } : { foto: ruta }); } catch (er) { tira(ruta); falla(er); } w.remove();
    };
}
// Todas las charlas de la Manada en un sitio, como la lista de WhatsApp.
async function pintaLista() {
    let l; try { l = await rpc('manada_mis_charlas'); await firma(l.map((c) => c.otro.foto)); } catch (e) { return falla(e); }
    const x = document.getElementById('so-msj'); if (!x) return;
    x.innerHTML = `<div class="so-pg"><header><button type="button" data-so="vuelve" aria-label="Volver">‹</button><b>Mensajes</b></header><ul class="wa-l">${l.map((c) => `<li><button type="button" data-so="chat" data-k="${c.id}"><img src="${esc(caraDe(c.otro))}" alt=""><span><b>${esc(c.otro.quien)}</b>${c.anuncio ? `<em>${esc(c.anuncio.titulo)}${c.anuncio.cerrada ? ' · entregado' : ''}</em>` : ''}<small>${c.ultimo ? esc(c.ultimo.texto) : 'Compañeros de entrenamiento'}</small></span><i>${c.ultimo ? hora(c.ultimo.t) : ''}${c.nuevo ? '<u aria-label="Sin leer"></u>' : ''}</i></button></li>`).join('') || '<li class="so-vacio">Todavía no tienes conversaciones.</li>'}</ul></div>`;
}
function mensajes() {
    cierraHoja(); if (document.getElementById('so-msj')) return pintaLista();
    const x = document.createElement('div'); x.id = 'so-msj'; x.className = 'so-pagina'; x.innerHTML = '<div class="so-pg"><header><button type="button" data-so="vuelve" aria-label="Volver">‹</button><b>Mensajes</b></header></div>'; R.pagina(x); pintaLista();
}
async function abrirCharla(perfil, anuncio) { try { await chat(await rpc('manada_abrir', { p_perfil: perfil, p_anuncio: anuncio })); } catch (e) { falla(e); } }

async function vinculo(k, que) {
    await rpc('manada_vinculo', { p_id: k, p_que: que }); D.piden = D.piden.filter((p) => p.id !== k); marca();
    const enHoja = document.getElementById('fm-hoja'); if (enHoja) await amigos(); await refresca(k);
}
const HACER = {
    amigos, familia, gustan, chat, edita, menumanada, avisos, mensajes,
    escribe: (k) => abrirCharla(k, null),
    normas: () => app.normas(),
    async duelo(id) { cierraHoja(); R.cierraTodo(); await app.duelo(id); },
    async entregado(id) { await T.entrega(id); await refrescaChat(); },
    miperfil: () => familia(D.yo.id),
    trueque() { cierraHoja(); T.abrir(); },
    consejo() { cierraHoja(); app.consejo(); },
    comentar(id) { abiertos.add(id); const z = document.querySelector(`.so-com[data-post="${id}"]`); z?.classList.add('ab'); z?.querySelector('input').focus(); },
    apoyo: () => invita(),
    vuelve() { history.back(); },
    equipo() { cierraHoja(); R.cierraTodo(); A().irA('mensajes'); },
    async pide(k) { await vinculo(k, 'pide'); A().toast('Invitación enviada', 'success'); },
    acepta: (k) => vinculo(k, 'acepta'),
    rechaza: (k) => vinculo(k, 'quita'),
    post(id) { const f = posts.find((x) => x.id === id); if (f) R.cambia(() => app.ver(f)); },
    async bloquea(k) {
        if (!confirm('¿Bloquear a esta familia? No podrán escribiros y dejaréis de ver lo que publican y comentan.')) return;
        await rpc('manada_vinculo', { p_id: k, p_que: 'bloquea' }); if (pg()) R.cierra();
        await app.recarga(); if (document.getElementById('so-msj')) pintaLista(); await refresca(k); A().toast('Bloqueada', 'success');
    },
    async desbloquea(k) { await vinculo(k, 'desbloquea'); await app.recarga(); },
    async avisachat(id) {
        if (!ch?.mensajes.length) return A().toast('Todavía no hay mensajes que revisar', 'error');
        if (!confirm('El equipo podrá leer los últimos mensajes de esta conversación y ver las fotos y los vídeos que haya en ellos. ¿Avisar?')) return;
        await rpc('manada_reportar', { p_tipo: 'charla', p_id: id }); A().toast('Gracias. El equipo lo revisa', 'success');
    },
};
document.addEventListener('submit', async (e) => {
    if (!e.target.classList.contains('so-f')) return; e.preventDefault();
    const fo = e.target, i = fo.t, texto = i.value.trim(), b = fo.querySelector('button'); if (!texto || b.disabled) return;
    b.disabled = true;
    try {
        if (fo.classList.contains('wa-in')) { i.value = ''; try { await manda({ texto }); } catch (er) { if (!i.value) i.value = texto; throw er; } return; }
        const id = fo.closest('.so-com').dataset.post, f = D.fotos.find((x) => x.id === id), cid = await rpc('manada_comentar', { p_id: id, p_texto: texto });
        f.coms.push({ id: cid, de: D.yo.id, quien: D.yo.quien, texto, t: Date.now(), mio: true }); abiertos.add(id); repinta(id);
    } catch (er) { falla(er); } finally { b.disabled = false; }
});
const cierraMenus = () => document.querySelectorAll('.so-op:not([hidden])').forEach((o) => { o.hidden = true; o.previousElementSibling.setAttribute('aria-expanded', 'false'); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cierraMenus(); });
let haciendo = false;   // un toque doble no hace las cosas dos veces
document.addEventListener('click', async (e) => {
    if (!e.target.closest('.so-mas, .wa-m, .so-op')) cierraMenus();
    const b = e.target.closest('[data-so]'); if (!b || !listo()) return;
    const q = b.dataset.so, post = b.closest('.so-com')?.dataset.post, cid = b.closest('[data-c]')?.dataset.c;
    if (q === 'menu') { const o = b.nextElementSibling, abrir = o.hidden; cierraMenus(); o.hidden = !abrir; b.setAttribute('aria-expanded', String(abrir)); return; }
    if (q === 'amplia') return R.galeria([b.src], 0, 'Foto');
    if (haciendo) return; haciendo = true; cierraMenus();
    try {
        if (q === 'borra' || q === 'avisa') {
            await (q === 'borra' ? rpc('manada_borrar', { p_tipo: 'comentario', p_id: cid }) : rpc('manada_reportar', { p_tipo: 'comentario', p_id: cid }));
            const f = D.fotos.find((x) => x.id === post); if (f) f.coms = f.coms.filter((c) => c.id !== cid); repinta(post);
            A().toast(q === 'borra' ? 'Comentario borrado' : 'Gracias. Queda oculto para todos hasta que lo revisemos', 'success');
        } else await HACER[q]?.(b.dataset.k);
    } catch (er) { falla(er); } finally { haciendo = false; }
});
