// Los desafíos de la Manada (tanda 4, parte 2; reglas de Charly del 26 al 30/12/2026).
// Un desafío en marcha por ejercicio; dura siete días y las subidas cierran 24 horas antes. Lo ve quien trabaja ese ejercicio.
// Los resultados no llegan aquí hasta que el equipo publica el podio: la base solo manda los de casa. Cada vídeo se guarda tres
// veces: el original con sonido, que solo ve el equipo; entero y acelerado, con el reloj; y un adelanto de cuatro segundos.
import { D, esc, rpc, falla, firma, url, sube, tira, listo } from './manada-datos.js?v=ap1';
import { hoja } from './manada-hoja.js?v=ap1';
import * as P from './manada-duelos.js?v=ap1';
import { dia, hora, nomMes, plaza, cuadro } from './manada-podio.js?v=ap1';
import { RETOS, COMIDA, COMUNES, reto, reloj, marca, plural } from './manada-retos.js?v=ap1';
const A = () => window.PdliApp, ADEL = 4, DIA = 864e5, SEMANA = 7 * DIA, MAX_SEG = 625, CARA = './img/india-cara.webp';
let R = { puede: false }, abierto = null, cuando = 0, repinta = () => {}, plegado = true, cabe = 12, modo = 'ejercicios';
export const inicia = (o) => { repinta = o.repinta; P.inicia(o); };
const conEj = () => !!(R.ejercicios?.length || R.desafios?.length || R.historico?.length);
export const hay = () => !!R.puede && (conEj() || P.hay());
export const pendientes = () => (hay() ? P.pendientes() : 0);
// Desde la campana: «te ha retado» o el resultado de un duelo.
export const duelo = (id) => { abierto = null; modo = 'preguntas'; return P.desdeAviso(id); };
export const lista = () => { abierto = null; };
export async function trae() {
    // Los duelos van aparte: si fallan, los desafíos de ejercicios siguen igual.
    if (!listo()) return; const [r] = await Promise.all([rpc('manada_retos'), P.trae().catch((e) => console.warn('[duelos]', e?.message || e))]); if (!r?.puede) { R = { puede: false }; return; }
    await firma([...r.desafios.flatMap((d) => d.videos.map((v) => v.portada)), ...r.mes.map((x) => x.foto)]);
    const h = R.desafios?.find((d) => d.vieja && d.id === abierto && r.historico.some((x) => x.id === d.id)); if (h) r.desafios.push(h); // el del histórico que se está mirando
    R = r; cuando = Date.now();
}
export const viejo = () => Date.now() - cuando > 20000;

// ── Fechas y nombres ──
const Z = { timeZone: 'Europe/Madrid' };
const hace = (t) => { const h = Math.floor((Date.now() - new Date(t)) / 36e5); return h < 1 ? 'Hace un momento' : h < 24 ? `Hace ${plural(h, 'hora', 'horas')}` : h < 48 ? 'Ayer' : `Hace ${Math.floor(h / 24)} días`; };
const juntos = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`);
const corto = (t) => String(t || '').trim().split(' ')[0];
const ej = (c) => R.ejercicios.find((e) => e.codigo === c), mios = () => juntos([...new Set(R.ejercicios.flatMap((e) => e.perros.map((p) => p.nombre)))]);
const fin = (d) => !!d.publicado, acabo = (d) => !fin(d) && Date.now() >= +new Date(d.fin), cerrado = (d) => !fin(d) && Date.now() >= +new Date(d.sube);
const enMarcha = (c) => R.desafios.find((d) => d.codigo === c && !fin(d));
const cara = (v) => v.cara || CARA, foto = (v) => url(v.portada) || cara(v), vale = (v) => v.estado !== 'mal';

// ── Piezas ──
const PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.200v13.600a.9.9 0 0 0 1.400.7l10-6.800a.9.9 0 0 0 0-1.400l-10-6.800A.9.9 0 0 0 8 5.200Z"/></svg>';
const SI = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>';
const CAN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9.500" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const RELOJ = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/></svg>';
const LIBRO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6.500C10 5 7 4.500 3 4.800v13.400c4-.3 7 .2 9 1.700 2-1.500 5-2 9-1.700V4.800c-4-.3-7 .2-9 1.700Zm0 0v13.400"/></svg>';
const CONF = Array.from({ length: 18 }, (_, i) => `<i class="ds-cf" style="left:${(i * 37 + 5) % 97}%;top:${(i * 23 + 4) % 70}%;--g:${i * 47}deg;--k:${['#D91B1D', '#E8B62D', '#6B7A3A', '#1F4FA8'][i % 4]}"></i>`).join('');
const GUIA = `<button type="button" class="ds-ca ds-ca--g" data-guia="tu-perro-te-habla"><em>${LIBRO}</em><span><small>Las señales de calma, en la guía</small><b>Tu perro te habla</b></span><strong aria-hidden="true">›</strong></button>`;
const VOLVER = '<button type="button" class="ds-vo" data-ds="lista">‹ Todos los desafíos</button>';
const nombre = (d) => esc(ej(d.codigo)?.nombre || '');
const reglas = (d) => `<ul class="ds-re">${[...reto(d).re, ...COMUNES].map((t) => `<li><i class="ds-ok">${SI}</i><span>${t}</span></li>`).join('')}</ul>`;
const portada = (d, src, de) => `<span class="ds-li2"><img src="${esc(src || CARA)}" alt=""><span><b>${nombre(d)}</b><strong>${esc(reto(d).t)}</strong><small>Propuesto por ${esc(de)}</small></span></span>`;
const pasos = (d) => { const r = reto(d); return `<dl class="ds-q"><div><dt>Qué hay que hacer</dt><dd>${esc(r.q)}</dd></div><div><dt>Cómo se gana</dt><dd>${esc(r.g)}${r.seg && r.tope ? ' Aguantar más no suma: al llegar, dale su premio y termina.' : ''} Si hay empate, comparten el puesto.</dd></div></dl>`; };

function cartel(d) {
    const cie = acabo(d), cer = cerrado(d), mal = !fin(d) && d.videos.some((v) => v.sube && v.estado === 'mal');
    return `<button type="button" class="ds-li" data-ds="abre" data-id="${d.id}">${portada(d, d.foto, d.quien)}
        <span class="ds-li3">${fin(d) ? 'Ya se sabe quién ha ganado.' : cie ? 'Ha terminado la semana. El equipo está preparando el podio.' : esc(reto(d).c)}</span>${fin(d) || cie ? '' : `<span class="ds-li3 ds-li3--g">${esc(reto(d).g)}</span>`}
        ${mal ? `<span class="ds-li3"><b>Un vídeo tuyo no cuenta.</b>${cer ? '' : ' Puedes subir otro.'}</span>` : ''}<span class="ds-li1"><small>${RELOJ}<span>${fin(d) ? 'Terminado' : cie ? 'En revisión' : cer ? `Resultado: ${dia(d.fin)}` : `Hasta el ${dia(d.sube)}`}</span></small><b>${fin(d) ? 'Ver el resultado' : 'Ver más'} ›</b></span></button>`;
}
// Los que terminaron hace más de una semana: una línea cada uno, plegados. El desafío entero se pide al abrirlo.
const fecha = (t) => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', ...Z });
function historico() {
    const l = R.historico || []; if (!l.length) return '';
    return `<details class="ds-hi"${plegado ? '' : ' open'}><summary><span>Histórico<small>${plural(l.length, 'desafío terminado', 'desafíos terminados')}</small></span></summary><ul>${l.slice(0, cabe).map((d) => `<li><button type="button" data-ds="abre" data-id="${d.id}"><span><b>${nombre(d)}</b><small>${esc(reto(d).t)}</small><small>${d.ganan.length ? `${d.ganan.length > 1 ? 'Ganaron' : 'Ganó'} ${esc(juntos(d.ganan))} · ` : ''}${fecha(d.publicado)}</small></span><i aria-hidden="true">›</i></button></li>`).join('')}</ul>${l.length > cabe ? '<button type="button" class="eg-btn eg-btn--b" data-ds="mas">Ver más</button>' : ''}</details>`;
}
document.addEventListener('toggle', (e) => { if (e.target.classList?.contains('ds-hi')) plegado = !e.target.open; }, true);
function espera() {
    const q = R.espera, no = R.rechazado; let t = '';
    if (no) t += `<section class="ds-t ds-t2 ds-es"><div><h3>Tu propuesta no puede salir</h3><p>El vídeo de <b>${nombre(no)}</b> no cumple todas las reglas${no.motivo ? `: ${esc(no.motivo)}` : ''}. Puedes proponerlo otra vez con otro vídeo, sin prisa.</p></div><button type="button" class="eg-btn eg-btn--b" data-ds="visto" data-id="${no.id}">Entendido</button></section>`;
    if (q) t += `<section class="ds-t ds-t2 ds-es"><div><h3>Tu propuesta, en espera</h3><p><b>${nombre(q)}</b>, con ${esc(q.perro)}. ${esc(reto(q).t)}</p><p>Tienes el <b>número ${q.turno}</b> en la fila. Empieza sola cuando termine ${q.turno > 1 ? 'el turno de los demás' : 'el desafío en marcha'}, hacia el ${turno(q.desde, q.turno)}, y dura una semana entera. Hasta entonces, tu vídeo solo lo ve el equipo.</p></div><button type="button" class="eg-btn eg-btn--b" data-ds="quita" data-id="${q.id}">Quitar de la lista</button></section>`;
    return t;
}
const turno = (desde, n) => dia(Math.max(Date.now(), +new Date(desde || 0)) + (n - 1) * SEMANA);

// ── Podios ──
// El orden que publicó el equipo. Si alguien ya no está, su sitio queda vacío y nadie cambia de puesto.
const orden = (d) => (d.orden || []).map((g) => g.map((id) => d.videos.find((v) => v.id === id)).filter(Boolean));
const puesto = (d, v) => orden(d).findIndex((g) => g.includes(v)) + 1;
function podio(d) {
    const r = reto(d), g = orden(d), m = (v) => marca(r, v), pon = (l) => (l?.length ? l.map((v) => ({ ...v, src: cara(v) })) : null), casa = [...new Set(g.slice(0, 3).flat().filter((v) => v.casa).map((v) => v.perro))];
    return `<section class="ds-rr ds-pd"><h3>El podio de este desafío</h3><ol>${[1, 2, 3].map((n) => plaza(n, pon(g[n - 1]), m, n === 1 && /^Elegido/.test(d.nota) ? '<small class="ds-el">Elegido por el equipo</small>' : '')).join('')}</ol>${d.nota ? `<p class="ds-eq"><b>${esc(d.nota)}.</b>${d.por ? ` ${esc(d.por)}` : ''}</p>` : ''}<p>${casa.length ? `<b>¡${esc(juntos(casa))} ${casa.length > 1 ? 'están' : 'está'} en el podio!</b> ` : ''}Primero entra el mejor vídeo de cada familia. Si sobra un puesto, lo ocupa otro vídeo de una familia que ya está.</p></section>`;
}
const mes = () => cuadro(`Podio de ejercicios · ${nomMes()}`, R.mes, '<p>Al terminar cada desafío: 4 puntos el primer puesto, 3 el segundo y 2 el tercero. Quien participa con un vídeo bien hecho y no llega al podio suma 1. El día 1 empieza de cero.</p>');
// El general suma ejercicios y preguntas, y va arriba del todo (Carlos, 28/12).
const general = () => (P.general() ? `${cuadro(`Podio general · ${nomMes()}`, P.general(), '', true)}<details class="du-d po-d"><summary>Cómo se suman los puntos</summary><dl class="ds-q du-q"><div><dt>Ejercicios</dt><dd>Al terminar cada desafío: 4 puntos el primer puesto, 3 el segundo y 2 el tercero. Quien participa con un vídeo bien hecho y no llega al podio suma 1.</dd></div>${P.hay() ? '<div><dt>Preguntas</dt><dd>1 punto por jugar un duelo. Si ganas, 3 más. Si empatáis, 1 más. Suma un duelo al día.</dd></div>' : ''}<div><dt>De quién son</dt><dd>De cada persona. El día 1 empieza de cero.</dd></div></dl><p>El podio general lo ven las familias que pueden participar en los desafíos: solo los nombres, las fotos y los puntos.</p><p><b>${R.sin_podio ? 'No apareces en los podios de puntos.' : '¿Prefieres no aparecer?'}</b> ${R.sin_podio ? 'Tus puntos se siguen guardando.' : 'Puedes salir de los podios de puntos. Sigues participando igual.'}</p><button type="button" class="eg-btn eg-btn--b" data-ds="podio">${R.sin_podio ? 'Volver a aparecer' : 'No aparecer en los podios'}</button></details>` : '');
const tipos = () => { const n = P.pendientes(); return P.hay() ? `<div class="du-ta" role="group" aria-label="Tipo de desafío">${[['ejercicios', 'Ejercicios'], ['preguntas', 'Preguntas']].map(([k, t]) => `<button type="button" data-ds="tipo" data-t="${k}" aria-pressed="${modo === k}">${t}${k === 'preguntas' && n ? `<i aria-label="${n} por jugar">${n}</i>` : ''}</button>`).join('')}</div>` : ''; };

// ── Un desafío por dentro ──
function bloque(d, p) {
    const r = reto(d), v = d.videos.find((x) => x.sube && x.perro_id === p.id), n = esc(p.nombre), mal = v?.estado === 'mal', cer = fin(d) || cerrado(d), max = v && !mal && r.seg && r.tope && v.s >= r.tope;
    const tit = !v ? `¿Y ${n}?` : r.voto ? `El juguete de ${n}${fin(d) ? `: ${marca(r, v)}` : ''}` : `${n}: ${marca(r, v)}`;
    const txt = !v ? (cer ? 'Esta vez no has participado.' : `Graba el ejercicio entero, sin cortes. ${r.voto ? 'Los demás lo verán entero, para poder votar.' : `Los demás solo verán un adelanto de ${ADEL} segundos.`}`) : mal ? 'Este vídeo ha salido del desafío.' : fin(d) ? 'Ya lo ven las familias de este desafío.' : `${r.voto ? 'Ya se puede votar. Los votos se cuentan al final.' : 'El resultado solo lo veis en casa. Las otras familias lo sabrán al final.'} ${v.estado === 'ok' ? 'El equipo ya lo ha revisado: cuenta.' : 'El equipo lo está revisando.'}`;
    return `<div><h3>${tit}</h3><p>${txt}</p></div>${mal ? `<p class="ds-no"><b>Este vídeo no cuenta.</b> ${v.motivo ? `${esc(v.motivo)}. ` : ''}${cer ? 'Puedes intentarlo en el próximo desafío.' : 'Puedes subir otro, sin prisa.'}</p>` : v?.vuelto ? `<p class="ds-no"><b>El vídeo nuevo no cuenta.</b> ${v.motivo ? `${esc(v.motivo)}. ` : ''}Sigues en el desafío con el anterior.</p>` : ''}
        ${max ? '<p><b>Ha llegado al tope.</b> Ya no se puede mejorar: no hace falta repetirlo.</p>' : ''}${cer || max ? '' : `<button type="button" class="eg-btn" data-ds="sube" data-p="${p.id}">${!v ? `Subir vídeo con ${n}` : mal ? `Subir otro con ${n}` : `${r.voto ? 'Cambiar' : 'Mejorar'} el de ${n}`}</button>`}${v?.completo || v?.adelanto ? `<button type="button" class="eg-btn eg-btn--b" data-ds="retira" data-v="${v.id}">Retirar el vídeo de ${n}</button>` : ''}`;
}
const tuyo = (d) => `<section class="ds-t ds-t2">${(ej(d.codigo)?.perros || []).map((p) => bloque(d, p)).join('')}${fin(d) || cerrado(d) ? '' : `<p>Participa cada persona con cada perro. En el podio entra primero el ${reto(d).voto ? 'vídeo más votado' : 'mejor vídeo'} de cada familia, y si sobra un puesto, lo ocupa otro de una familia que ya está. Puedes ${reto(d).voto ? 'cambiar' : 'mejorar'} tus vídeos hasta el <b>${hora(d.sube)}</b>.</p>`}<button type="button" class="eg-btn eg-btn--b" data-ds="como">Cómo se hace</button></section>`;
const fila = (d, v) => `<li class="${v.casa ? 'yo' : ''}">${fin(d) ? `<b class="ds-pu">${puesto(d, v) || '–'}</b>` : ''}<span class="fm-av"><img src="${esc(cara(v))}" alt=""></span><span class="ds-n"><b>${esc(v.quien)}</b></span><em>${fin(d) ? marca(reto(d), v) : `<span class="ds-se" role="img" aria-label="Resultado secreto hasta el final">${CAN}${reto(d).seg ? '?:??' : '¿?'}</span>`}</em></li>`;
const gus = (v) => `<button type="button" class="fm-gu${v.gusta ? ' on' : ''}" data-ds="gusta" aria-pressed="${v.gusta}" aria-label="Me gusta el vídeo de ${esc(v.perro)}">${A().huella}<b>${v.gustan || ''}</b><span>Me gusta</span></button>`;
const votar = (d, v) => { if (!reto(d).voto || fin(d) || acabo(d) || v.casa) return ''; const on = d.voto === v.id; return `<button type="button" class="fm-gu ds-vt${on ? ' si' : ''}" data-ds="vota" aria-pressed="${on}" aria-label="${on ? 'Tu voto es para' : 'Votar'} ${esc(v.perro)}">${on ? `${SI}<span>Tu voto</span>` : '<span>Votar</span>'}</button>`; };
const entero = (d, v) => fin(d) || !!reto(d).voto;
const video = (d, v) => `<article class="fm-c ds-c" data-id="${v.id}"><header><span class="fm-av"><img src="${esc(cara(v))}" alt=""></span><span class="fm-q"><b>${esc(v.quien)}</b><small>${v.desafia ? '<b class="ds-de">Quien desafía</b> · ' : ''}${hace(v.t)}</small></span><span class="ds-m${fin(d) ? ' ya' : ''}">${fin(d) ? marca(reto(d), v) : entero(d, v) ? 'Entero' : 'Adelanto'}</span></header>
    <button type="button" class="ds-v" data-ds="play" aria-label="Ver ${entero(d, v) ? 'el vídeo' : 'el adelanto'} de ${esc(v.perro)}"><img src="${esc(foto(v))}" alt="" loading="lazy"><span class="ds-p">${PLAY}</span></button><footer>${gus(v)}${votar(d, v)}</footer></article>`;
function dentro(c, d) {
    const r = reto(d), f = fin(d), cie = acabo(d), cer = cerrado(d), g = orden(d)[0] || [], l = d.videos.filter(vale), por = (a, b) => (puesto(d, a) || 99) - (puesto(d, b) || 99), t = f ? l.sort(por) : l.sort((a, b) => b.desafia - a.desafia), hay = f && orden(d).some((x) => x.length), nada = f && !hay;
    c.innerHTML = `<div class="fm">${VOLVER}${nada ? `<section class="ds-h"><span>Desafío terminado</span><h2>Esta vez no hay podio</h2><p>${d.videos.length ? 'Ningún vídeo cumplía todas las reglas.' : 'No ha participado nadie.'}</p></section>`
        : f && !g.length ? `<section class="ds-h"><span>Desafío terminado</span><h2>${esc(r.t)}</h2><p>El primer puesto está vacío: esa familia ha retirado su vídeo.</p></section>`
        : `<section class="ds-h">${f ? CONF : ''}<span>${f ? 'Desafío terminado' : cie ? 'Semana terminada' : cer ? 'Subidas cerradas' : nombre(d)}</span><div class="ds-ca2"><img src="${esc(f ? cara(g[0]) : d.foto || CARA)}" alt="${f ? `Foto de ${esc(g[0].perro)}` : `Foto del perro de ${esc(d.quien)}`}"><pdli-india solo animo="${f ? 'encantada' : 'guino'}"></pdli-india></div>${f ? '' : `<em>Propuesto por ${esc(d.quien)}</em>`}<h2>${f ? `¡${g.length > 1 ? 'Empate' : `Gana ${esc(g[0].perro)}`}!` : esc(r.t)}</h2>${f ? `<p>${g.map((v) => esc(v.quien)).join(', ')}: ${marca(r, g[0])}</p>` : pasos(d)}${f ? '' : `<small>${cie ? 'El equipo está revisando los vídeos y preparando el podio. En cuanto lo publique, se ven los resultados' : cer ? `Ya no se puede subir. El resultado sale a partir del ${dia(d.fin)}` : `Puedes subir hasta el ${dia(d.sube)}. El resultado sale a partir del ${dia(d.fin)}`}</small>`}</section>`}
        ${f && !nada ? podio(d) : ''}${tuyo(d)}${f ? '' : `<section class="ds-rr"><h3>Para que cuente</h3>${reglas(d)}<p>El equipo mira cada vídeo. Si algo de esto falla, sale del desafío y, si hay tiempo, puedes subir otro.${r.nota ? ` ${esc(r.nota)}` : ''}</p>${GUIA}</section>`}
        ${t.length ? `<h3 class="ds-x">${f ? 'Los resultados' : `${cer ? 'Han participado' : 'Ya participan'} ${t.length}`}</h3><ul class="ds-l">${t.map((v) => fila(d, v)).join('')}</ul><h3 class="ds-x">${f ? 'Los vídeos, completos' : r.voto ? 'Los vídeos' : 'Los adelantos'}</h3>${r.voto && !f ? `<p class="ds-na ds-nv">${cie ? 'La votación ha terminado.' : 'Elige el juguete que más te guste. Tienes un voto y puedes cambiarlo hasta el final. Los votos no se ven hasta que termina.'}</p>` : ''}${t.filter((v) => !f || v.completo).map((v) => video(d, v)).join('') || '<p class="ds-na">Los vídeos ya no están: se guardan tres meses. El podio y los resultados se quedan.</p>'}` : `<p class="ds-na">${cer || f ? 'No ha participado nadie.' : 'Todavía no participa nadie. Puedes ser el primero.'}</p>`}
        <p class="fm-fin">${f ? (t.some((v) => v.completo) ? 'Los vídeos completos se ven acelerados, con el tiempo real encima. Se guardan tres meses. ' : '') : r.voto ? 'Los vídeos completos se ven acelerados, con el tiempo real encima. ' : ''}Solo los ven las familias que trabajan este ejercicio.</p></div>`;
}
export function pinta(c) {
    if (!cuando) { c.innerHTML = '<div class="fm"><p class="fm-fin">Cargando…</p></div>'; return; }
    if ([...c.querySelectorAll('video')].some((v) => !v.paused)) return;
    const d = abierto && R.desafios.find((x) => x.id === abierto); if (d) return dentro(c, d); abierto = null; const cab = general() + tipos(); if (P.hay() && (modo === 'preguntas' || !conEj())) { modo = 'preguntas'; return P.pinta(c, cab); }
    const l = R.desafios.filter((d) => !d.vieja).sort((a, b) => fin(a) - fin(b));
    c.innerHTML = `<div class="fm">${cab}<section class="ds-in"><h2>Desafíos de la semana</h2><p>Una familia desafía con su vídeo y las demás suben el suyo. Cada desafío dura una semana. Aquí salen los de los ejercicios de ${esc(mios())}.</p></section>
        ${espera()}${l.map(cartel).join('') || '<p class="ds-na">Ahora no hay ningún desafío de tus ejercicios. Puedes proponer el primero.</p>'}
        ${R.ejercicios.length ? `<section class="ds-t ds-t2 ds-po"><div><h3>¿Y si lo propones tú?</h3><p>Elige un ejercicio de ${esc(mios())} y sube tu vídeo haciéndolo. Sale en el momento, con su foto y tu nombre. Si ya hay uno de ese ejercicio, el tuyo queda en la lista de espera.</p></div><button type="button" class="eg-btn" data-ds="propone">Proponer un desafío</button></section>` : ''}
        ${historico()}${mes()}<p class="fm-fin">Cada desafío solo lo ven las familias que trabajan ese ejercicio.</p></div>`;
}

// ── Proponer ── Se elige; no se escribe nada: no se inventan desafíos.
const opciones = (l) => `<ul class="ds-el">${l.map(([k, t, s, no]) => `<li><button type="button" data-h="${esc(k)}"${no ? ' disabled' : ''}><b>${esc(t)}</b>${s ? `<small>${esc(s)}</small>` : ''}</button></li>`).join('')}</ul>`;
// La hoja se cierra al elegir; la siguiente se abre justo después.
const luego = (f) => { setTimeout(f, 0); };
function propone() {
    const mia = R.espera, l = [...R.ejercicios].sort((a, b) => !!enMarcha(a.codigo) - !!enMarcha(b.codigo));
    hoja(`<h2 id="fm-ht">Proponer un desafío</h2><p class="ds-f">¿De qué ejercicio? De los que tienes asignados, estos se pueden proponer.${mia ? ' Ya tienes una propuesta en espera, y solo puede haber una por persona.' : ''}</p>${opciones(l.map((e) => { const x = !!enMarcha(e.codigo), no = x && !!mia;
        return [e.codigo, e.nombre, !x ? `Se puede proponer.${e.codigo === 'DEJALO_ESTAR' ? ' Tú eliges la comida.' : e.codigo === 'ESPACIO_JUEGO' ? ' Tú eliges el reto.' : ''}` : no ? (mia.codigo === e.codigo ? 'Tu propuesta ya está en la lista de espera.' : 'Ya hay uno en marcha.') : `Ya hay uno en marcha. El tuyo queda en espera${e.cola ? `, con el número ${e.cola + 1}` : ''}.`, no]; }))}<button type="button" class="eg-btn eg-btn--b" data-h="no">Ahora no</button>`, (cod) => luego(() => conQuien(cod)));
}
function conQuien(cod) {
    const l = ej(cod).perros, sigue = (p) => (cod === 'DEJALO_ESTAR' ? comida(p) : cod === 'ESPACIO_JUEGO' ? elige(p) : confirma({ codigo: cod, com: cod === 'PULSA_SI_SABES' ? R.palabra : null }, p)); if (l.length < 2) return sigue(l[0]);
    hoja(`<h2 id="fm-ht">¿Con qué perro?</h2>${opciones(l.map((p) => [p.id, p.nombre]))}<button type="button" class="eg-btn eg-btn--b" data-h="atras">Elegir otro ejercicio</button>`, (q) => luego(() => (q === 'atras' ? propone() : sigue(l.find((p) => p.id === q)))));
}
const elige = (p) => hoja(`<h2 id="fm-ht">¿Qué reto?</h2>${opciones([['toma', RETOS.ESPACIO_JUEGO.t, RETOS.ESPACIO_JUEGO.c], ['suelta', RETOS.SUELTA.t, RETOS.SUELTA.c]])}<button type="button" class="eg-btn eg-btn--b" data-h="atras">Elegir otro ejercicio</button>`, (k) => luego(() => (k === 'atras' ? propone() : confirma({ codigo: 'ESPACIO_JUEGO', com: k }, p))));
const comida = (p) => hoja(`<h2 id="fm-ht">¿Con qué comida?</h2><p class="ds-f">De la que menos suele gustar a la que más. Elige una con la que ${esc(p.nombre)} ya frene bien.</p>${opciones(Object.entries(COMIDA).map(([k, [n]], i) => [k, `${i + 1}. ${n}`]))}<button type="button" class="eg-btn eg-btn--b" data-h="atras">Elegir otro ejercicio</button>`, (k) => luego(() => (k === 'atras' ? propone() : confirma({ codigo: 'DEJALO_ESTAR', com: k }, p))));
// Igual que manada_nombra en la base: si el nombre ya lleva el del perro, no se repite.
const llano = (t) => ` ${String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;
const pareja = (p) => { const n = llano(D.yo.nombre), r = llano(p.nombre).trim(), u = r.split(' ')[0]; return r && (n.includes(` ${r} `) || (u.length > 2 && n.includes(` ${u} `))) ? D.yo.nombre : `${D.yo.nombre} con ${p.nombre}`; };
function confirma(d, p) {
    const x = enMarcha(d.codigo), n = (ej(d.codigo).cola || 0) + 1, r = reto(d), ya = Date.now(), yo = pareja(p);
    const h = hoja(`<h2 id="fm-ht">Así saldrá</h2><div class="ds-li ds-li--v">${portada(d, p.foto, yo)}<span class="ds-li3">${esc(r.q)}</span><span class="ds-li3 ds-li3--g">${esc(r.g)}</span><span class="ds-li1"><small>${RELOJ}<span>Una semana</span></small></span></div>
        <p class="ds-f"><b>Para proponerlo, sube tu vídeo.</b> Es el que desafía a las demás familias: tiene que verse el ejercicio bien hecho, entero y sin cortes.</p><p class="ds-f">${x ? `Ahora hay otro desafío de ${nombre(d)} en marcha. El tuyo queda en la lista de espera con el <b>número ${n}</b>: empieza solo, hacia el ${turno(x.fin, n)}, y dura una semana entera. Hasta entonces, tu vídeo solo lo ve el equipo.` : `El desafío sale en cuanto lo envíes y dura una semana. Las demás familias pueden subir el suyo hasta el ${dia(ya + 6 * DIA)} y el resultado sale a partir del ${dia(ya + SEMANA)}. ${r.voto ? 'Los vídeos se ven enteros, para poder votar.' : 'Hasta entonces, de cada vídeo solo se ve un trocito.'}`}</p>
        <button type="button" class="eg-btn" data-ds="elige">Subir mi vídeo</button><button type="button" class="eg-btn eg-btn--b" data-h="como">Cómo se hace</button><button type="button" class="eg-btn eg-btn--b" data-h="atras">Elegir otra cosa</button><input type="file" accept="video/*" hidden>`, (b) => luego(() => (b === 'como' ? como(d, () => confirma(d, p)) : propone())));
    conArchivo(h, (f) => prepara(f, { d, p, prop: true, x: !!x }));
}
const conArchivo = (h, al) => { const i = h.querySelector('input[type=file]'); h.querySelector('[data-ds=elige]').onclick = () => i.click(); i.onchange = () => { if (i.files[0]) al(i.files[0]); }; };
const como = (d, vuelve) => { const e = ej(d.codigo); hoja(`<h2 id="fm-ht">${esc(e.nombre)}</h2>${e.descripcion ? `<p><b>${esc(e.descripcion)}</b></p>` : ''}${(e.como || '').split('\n\n').map((p) => `<p class="ds-f">${esc(p).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>`).join('')}<button type="button" class="eg-btn" data-h="${vuelve ? 'ya' : 'no'}">${vuelve ? 'Volver a la propuesta' : 'Entendido'}</button>`, () => luego(vuelve)); };
function otro(d, p) {
    const h = hoja(`<h2 id="fm-ht">Tu vídeo con ${esc(p.nombre)}</h2><p class="ds-f">${esc(reto(d).q)}</p>${reglas(d)}<button type="button" class="eg-btn" data-ds="elige">Elegir el vídeo</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Ahora no</button><input type="file" accept="video/*" hidden>`);
    conArchivo(h, (f) => prepara(f, { d, p }));
}

// ── Preparar y enviar el vídeo ──
// Vuelve a grabar el vídeo en un lienzo pequeño y sin sonido. Con «adelanto», cuatro segundos del principio, iguales para todos: así
// no se puede calcular el resultado. Sin él, entero y acelerado, con el tiempo real encima.
async function graba(file, adelanto, pro) {
    const v = document.createElement('video'), u = URL.createObjectURL(file); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = u;
    const llega = (que, ms, seguir) => new Promise((ok, no) => { v.addEventListener(que, ok, { once: true }); if (!seguir) v.addEventListener('error', () => no(new Error('no se lee')), { once: true }); setTimeout(seguir ? ok : () => no(new Error('no carga')), ms); });
    try {
        await llega('loadeddata', 20000);
        if (!Number.isFinite(v.duration)) { let e = llega('seeked', 4000, true); v.currentTime = 1e7; await e; e = llega('seeked', 4000, true); v.currentTime = 0; await e; }
        const dur = v.duration; if (!Number.isFinite(dur) || !v.videoWidth) throw new Error('sin datos');
        const fin_ = adelanto ? ADEL : dur, trozo = Math.min(ADEL, dur / 2), k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)), par = (n) => Math.max(2, Math.round(n * k / 2) * 2), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = par(v.videoWidth); c.height = par(v.videoHeight);
        const z = Math.max(20, Math.round(c.width / 11)), dibuja = () => { g.drawImage(v, 0, 0, c.width, c.height); if (adelanto) return; g.font = `700 ${z}px Inter,sans-serif`; const t = reloj(v.currentTime), w = g.measureText(t).width; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(12, c.height - z * 1.7 - 12, w + z, z * 1.7); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(t, 12 + z / 2, c.height - z * .85 - 11); };
        // La portada se saca un poco después de empezar: muchos vídeos arrancan en negro.
        let poster = null; const foto_ = () => { g.drawImage(v, 0, 0, c.width, c.height); poster = new Promise((ok) => c.toBlob(ok, 'image/jpeg', .75)); }; g.drawImage(v, 0, 0, c.width, c.height);
        // El mp4 de Chrome sin decir el formato no lo abre Safari: por eso va detrás.
        const mime = window.MediaRecorder && c.captureStream && ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find((m) => MediaRecorder.isTypeSupported(m)); if (!mime) throw new Error('sin grabador');
        const st = c.captureStream(24), r = new MediaRecorder(st, { mimeType: mime, videoBitsPerSecond: adelanto ? 8e5 : 1.2e6 }), tr = []; r.ondataavailable = (e) => e.data.size && tr.push(e.data);
        const cierra = new Promise((ok) => { r.onstop = ok; }); v.playbackRate = adelanto ? 1 : Math.min(16, Math.max(1, dur / 15)); r.start(500); await v.play();
        let quieto = 0, ant = 0, va = 0;
        await new Promise((ok, no) => { const p = setInterval(() => { if (!poster && v.currentTime >= Math.min(1, dur / 3)) foto_(); dibuja(); va = adelanto ? va + Math.max(0, v.currentTime - ant) : v.currentTime; pro(Math.min(1, va / fin_)); if ((v.ended && !adelanto) || va >= fin_ - .05) { clearInterval(p); ok(); } else if (adelanto && (v.ended || v.currentTime >= trozo)) { ant = 0; v.currentTime = 0; if (v.paused) v.play().catch(() => {}); } else if (v.currentTime === ant) { if (++quieto > 240) { clearInterval(p); no(new Error('parado')); } } else { quieto = 0; ant = v.currentTime; } }, 42); });
        r.stop(); await cierra; if (!poster) foto_(); poster = await poster; st.getTracks().forEach((t) => t.stop()); const tipo = mime.split(';')[0], b = new Blob(tr, { type: tipo }); if (!b.size) throw new Error('vacío');
        return { dur, poster: poster && new File([poster], 'portada.jpg', { type: 'image/jpeg' }), file: new File([b], `video.${tipo.slice(6)}`, { type: tipo }) };
    } finally { v.pause(); v.removeAttribute('src'); URL.revokeObjectURL(u); }
}
// Lo que se manda al equipo es el original con sonido. Si pesa mucho se aligera antes, y eso tarda lo que dura el vídeo.
async function prepara(file, o) {
    const V = A().video, seg = await V.dura(file).catch(() => null), pesa = file.size > V.directo;
    if (seg > MAX_SEG) return A().toast('El vídeo dura más de 10 minutos. Recórtalo y vuelve a intentarlo.', 'error');
    if (seg && seg < 2) return A().toast('El vídeo es demasiado corto.', 'error');
    if (!V.puede() || (pesa && file.size > 2e9)) return A().toast('Este móvil no puede preparar ese vídeo. Prueba con otro más corto.', 'error');
    const tarda = Math.ceil(((pesa ? seg || 60 : 0) + Math.max(15, (seg || 60) / 16) + 8) / 60);
    // El móvil solo deja reproducir justo después de un toque: por eso se prepara con este botón.
    hoja(`<h2 id="fm-ht">Preparar el vídeo</h2><p class="ds-f">${seg ? `Dura <b>${reloj(seg)}</b>. ` : ''}Prepararlo lleva ${tarda < 2 ? 'menos de un minuto' : `unos ${tarda} minutos`}. No cierres la app ni apagues la pantalla.</p><div class="ds-g" role="progressbar" aria-label="Preparando" hidden><i></i></div><p role="status"></p><button type="button" class="eg-btn" data-h="si">Preparar</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Mejor otro vídeo</button>`, async (_b, h) => {
        // Una llamada, apagar la pantalla o cambiar de app congela la imagen: se corta ahí, para no mandar un vídeo a medias.
        let salio = false, no; const corta = new Promise((_, x) => { no = x; }), mira = () => { if (document.hidden) { salio = true; no(new Error('oculta')); } }, con = (x) => Promise.race([x, corta]); corta.catch(() => {}); document.addEventListener('visibilitychange', mira);
        const luz = navigator.wakeLock?.request('screen').catch(() => null), g = h.querySelector('.ds-g'), dice = h.querySelector('[role=status]'), pro = (a, b) => (x) => { g.firstChild.style.width = `${(a + (b - a) * x) * 100}%`; }; g.hidden = false;
        try {
            let orig = file; const k = pesa ? .7 : 0; dice.textContent = 'Preparando…';
            if (pesa) orig = await con(V.comprime(file, pro(0, k), MAX_SEG, Math.min(2e6, 330e6 / (seg || MAX_SEG))));
            if (orig.size > 60e6) throw Object.assign(new Error('Ese vídeo pesa demasiado. Prueba con uno más corto.'), { visible: true });
            const voto = !!reto(o.d).voto, ad = voto ? null : await con(graba(orig, true, pro(k, k + (1 - k) * .3))), todo = await con(graba(orig, false, pro(k + (1 - k) * .3, 1)));
            luego(() => envia({ ...o, orig, ad, todo, s: Math.max(1, Math.floor((seg || todo.dur) + .2)) }));
        } catch (e) { g.hidden = true; dice.textContent = ''; if (e.visible) throw e; console.warn('[desafíos] vídeo:', e?.message || e); throw Object.assign(new Error(salio ? 'Se ha cortado al salir de la app. Toca «Preparar» otra vez.' : 'No hemos podido preparar ese vídeo. Prueba con otro.'), { visible: true }); } finally { document.removeEventListener('visibilitychange', mira); luz?.then((l) => l?.release()).catch(() => {}); }
    });
}
function envia(o) {
    const { d, p, orig, ad, todo, s } = o, r = reto(d), ver = ad || todo, u = URL.createObjectURL(ver.file), m = r.seg && marca(r, { s });
    const h = hoja(`<h2 id="fm-ht">${r.voto ? 'Listo para la votación' : r.cu ? '¿Cómo ha ido?' : r.tope && s >= r.tope ? `${m}: ha llegado al tope` : `${m}, y nadie lo sabe`}</h2><video class="ds-pv" src="${u}" controls muted autoplay loop playsinline></video><p>Esto es lo que verán las otras familias, como <b>${esc(pareja(p))}</b>. ${r.voto ? 'Los votos se cuentan al final.' : 'El resultado queda en secreto hasta el final.'} El equipo recibe el vídeo entero con sonido, para revisarlo.</p>
        ${r.minimo > s ? `<p><b>Tu vídeo dura ${reloj(s)}.</b> La espera tiene que durar ${reloj(r.minimo)} en total. Si no llega, no cuenta.</p>` : ''}${r.cu ? `<fieldset class="ds-cu"><legend>${r.cu[0]}</legend>${r.cu[1].map(([v, n]) => `<label><input type="radio" name="ds-nos" value="${v}"><span>${n}</span></label>`).join('')}</fieldset><p>El equipo lo comprueba en el vídeo.</p>` : ''}<p><b>Antes de enviarlo, comprueba:</b></p>${reglas(d)}<p role="status"></p>
        <button type="button" class="eg-btn" data-h="si"${r.cu ? ' disabled' : ''}>Cumple todo: ${o.x ? 'ponerlo en espera' : o.prop ? 'lanzar el desafío' : 'enviar'}</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Mejor otro vídeo</button>`, async () => {
        const n = r.cu ? Number(h.querySelector('[name=ds-nos]:checked')?.value ?? NaN) : null; if (Number.isNaN(n)) { A().toast('Marca cómo ha ido', 'error'); return false; }
        const dice = h.querySelector('[role=status]'), ya = []; dice.textContent = 'Subiendo el vídeo… No cierres la app.';
        const pon = async (f) => { if (!f) return null; const x = await sube(f); ya.push(x); return x; };
        try {
            const [a, b, c, e] = [await pon(orig), await pon(todo.file), await pon(ad?.file), await pon(ver.poster)];
            const x = await rpc('manada_reto_subir', { p: { ...(o.prop ? { codigo: d.codigo, com: d.com } : { desafio: d.id }), perro_id: p.id, original: a, completo: b, adelanto: c, portada: e, s, ...(n === null ? {} : { n }) } });
            if (x.igual) tira(ya); await trae().catch(() => {}); abierto = x.espera ? null : x.id; repinta(); scrollTo({ top: 0 });
            A().toast(x.igual ? 'Nos quedamos con el anterior, que era mejor' : x.espera ? 'Tu propuesta está en la lista de espera' : o.prop ? 'Tu desafío ya está en la manada' : r.voto ? 'Tu vídeo ya está en la manada' : 'Tu adelanto ya está en la manada', 'success');
        } catch (er) { dice.textContent = ''; tira(ya); throw er; }
    });
    h.onchange = () => { h.querySelector('[data-h=si]').disabled = false; };
}

// ── Toques ──
const actual = () => R.desafios?.find((d) => d.id === abierto);
async function play(b, d, v) {
    const r = entero(d, v) || (v.casa && fin(d)) ? v.completo : v.adelanto; if (!r) return; b.disabled = true; await firma([r]); if (!b.isConnected) return; b.disabled = false; if (!url(r)) return A().toast('No hemos podido abrir el vídeo. Inténtalo de nuevo.', 'error');
    const x = document.createElement('video'); x.className = 'ds-pv'; x.controls = true; x.muted = true; x.playsInline = true; x.autoplay = true; x.poster = foto(v); x.src = url(r); b.replaceWith(x); x.play().catch(() => {});
    if (!entero(d, v)) x.onended = () => { const c = document.createElement('div'); c.innerHTML = `<button type="button" class="ds-v" data-ds="play" aria-label="Volver a ver el adelanto de ${esc(v.perro)}"><img src="${esc(foto(v))}" alt=""><span class="ds-f2">${esc(reto(d).f2 || '')}<small>Lo sabremos al final</small></span></button>`; x.replaceWith(c.firstChild); };
}
const HACER = {
    async abre(b) {
        const id = b.dataset.id; if (!R.desafios.some((d) => d.id === id)) { const d = await rpc('manada_reto_uno', { p_id: id }); if (!d) return A().toast('Este desafío ya no está.', 'error'); await firma(d.videos.map((v) => v.portada)); R.desafios.push({ ...d, vieja: true }); }
        abierto = id; repinta(); scrollTo({ top: 0 }); document.querySelector('.ds-vo')?.focus({ preventScroll: true });
    },
    tipo: (b) => { modo = b.dataset.t; repinta(); document.querySelector(`.du-ta [data-t=${modo}]`)?.focus({ preventScroll: true }); if (viejo()) return trae().then(repinta); },
    mas: () => { const n = cabe; cabe += 12; repinta(); document.querySelectorAll('.ds-hi [data-id]')[n]?.focus({ preventScroll: true }); },
    lista: () => { document.querySelectorAll('#mn-muro video').forEach((v) => v.pause()); const de = abierto; abierto = null; repinta(); const f = document.querySelector(`[data-ds=abre][data-id="${de}"]`); f?.scrollIntoView({ block: 'center' }); f?.focus({ preventScroll: true }); },
    propone, como: () => como(actual()), sube: (b) => { const d = actual(); otro(d, ej(d.codigo).perros.find((p) => p.id === b.dataset.p)); },
    async visto(b) { await rpc('manada_reto_quitar', { p_que: 'visto', p_id: b.dataset.id }); R.rechazado = null; repinta(); },
    quita: (b) => hoja('<h2 id="fm-ht">¿Quitar tu propuesta?</h2><p class="ds-f">Pierdes tu sitio en la fila y se borra el vídeo. Después puedes proponer otro desafío.</p><button type="button" class="eg-btn" data-h="si">Sí, quitarla</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Dejarla en la lista</button>', async () => { await rpc('manada_reto_quitar', { p_que: 'espera', p_id: b.dataset.id }); await trae(); repinta(); }),
    // Retirar un vídeo propio, también después del podio: su sitio queda vacío y nadie cambia de puesto.
    retira: (b, d) => hoja(`<h2 id="fm-ht">¿Retirar este vídeo?</h2><p class="ds-f">Dejan de verlo todas las familias y se borra.${fin(d) ? ' También desaparece su resultado, y si estaba en el podio, su puesto queda vacío. Tus puntos se quedan.' : acabo(d) || cerrado(d) ? ' Ya no podrás subir otro en este desafío.' : ' Puedes subir otro mientras el desafío siga abierto.'} No se puede deshacer.</p><button type="button" class="eg-btn" data-h="si">Sí, retirarlo</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Dejarlo</button>`, async () => { await rpc('manada_reto_quitar', { p_que: 'video', p_id: b.dataset.v }); const vieja = d.vieja; await trae(); if (vieja) abierto = null; repinta(); A().toast('Vídeo retirado'); }),
    // Salir de los podios de puntos: lo decide cada persona.
    async podio() { const si = !!R.sin_podio; await rpc('manada_podio', { p_aparece: si }); await trae(); repinta(); document.querySelector('[data-ds=podio]')?.focus({ preventScroll: true }); A().toast(si ? 'Vuelves a aparecer en los podios' : 'Ya no apareces en los podios de puntos'); },
    play: (b, d, v) => play(b, d, v),
    async gusta(b, _d, v) { const pon = (si) => { v.gusta = si; v.gustan += si ? 1 : -1; const n = document.querySelector(`.ds-c[data-id="${v.id}"] [data-ds=gusta]`); if (n) { n.outerHTML = gus(v); document.querySelector(`.ds-c[data-id="${v.id}"] [data-ds=gusta]`).focus({ preventScroll: true }); } }, si = !v.gusta; pon(si); try { await rpc('manada_reto_gustar', { p_video: v.id, p_si: si }); } catch (e) { pon(!si); throw e; } },
    async vota(_b, d, v) { await rpc('manada_reto_votar', { p_video: v.id }); d.voto = d.voto === v.id ? null : v.id; document.querySelectorAll('.ds-c').forEach((c) => { const y = d.videos.find((z) => z.id === c.dataset.id), n = c.querySelector('.ds-vt'); if (y && n) n.outerHTML = votar(d, y); }); document.querySelector(`.ds-c[data-id="${v.id}"] .ds-vt`)?.focus({ preventScroll: true }); },
};
let ocupado = false;
document.addEventListener('click', async (e) => {
    const b = e.target.closest('#mn-muro [data-ds]'), f = b && HACER[b.dataset.ds]; if (!f || ocupado) return; const d = actual(), v = d?.videos.find((x) => x.id === b.closest('.ds-c')?.dataset.id);
    ocupado = true; try { await f(b, d, v); } catch (er) { falla(er); } finally { ocupado = false; }
});
