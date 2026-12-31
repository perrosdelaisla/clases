// Los duelos de preguntas de la Manada (tanda 4, parte 2; reglas de Carlos del 27 y 28/12/2026).
// Dos personas que trabajan el mismo tema contestan las mismas cinco preguntas, cada una cuando puede. Se reta a una persona, no a una
// familia, y solo entra quien se apunta. Se enseña el tema, nunca qué ejercicios hace cada perro.
// Aquí nunca llega la respuesta buena antes de contestar, ni lo que acertó la otra persona hasta que termina el duelo: lo guarda la base,
// que también cuenta el minuto. Se contesta de memoria: salir de la pregunta o de la aplicación la da por fallada.
import { D, esc, rpc, falla, firma, caraDe, listo } from './manada-datos.js?v=t4v';
import { hoja, cierraHoja } from './manada-hoja.js?v=t4v';
import { hora, nomMes, pts, cuadro } from './manada-podio.js?v=t4v';
import * as R from './ver.js?v=t4v';
const A = () => window.PdliApp, SEG = 60, N = 5;
let Y = { puede: false }, repinta = () => {};
export const inicia = (o) => { repinta = o.repinta; };
export const hay = () => !!Y.puede;
export const general = () => Y.general;
export const pendientes = () => (Y.dentro ? Y.duelos.filter((x) => x.estado === 'toca').length : 0);
export async function trae() {
    if (!listo()) return; const r = await rpc('manada_duelos_mios'); if (!r) return;
    await firma([...(r.general || []), ...(r.mes || []), ...(r.gente || []), ...(r.duelos || []).map((x) => x.otro)].map((x) => x.foto)); Y = r;
}
const de = (id) => Y.duelos?.find((x) => x.id === id), nom = (x) => esc(x.otro.nombre);
const saldo = (x) => (x.suyo == null ? 'solo' : x.aciertos > x.suyo ? 'gana' : x.aciertos < x.suyo ? 'pierde' : 'empate');
const gana = (x) => ({ gana: '¡Has ganado!', empate: 'Empate', pierde: `Gana ${nom(x)}`, solo: 'No ha contestado' })[saldo(x)];

// ── La lista ──
const REGLAS = '<dl class="ds-q du-q"><div><dt>Cómo se juega</dt><dd>Retas a otra persona y contestáis las mismas cinco preguntas, cada una cuando pueda. Tienes un minuto para cada pregunta y, si sales, cuenta como fallada. Al terminar ves cuál era la buena y por qué.</dd></div><div><dt>Cómo se suma</dt><dd>1 punto por jugar. Si ganas, 3 más. Si empatáis, 1 más. Si pierdes, te quedas con el de jugar. Suma puntos un duelo al día.</dd></div></dl>';
const fila = (x) => {
    const t = x.estado === 'fin' ? `${gana(x)}${x.suyo == null ? '.' : ` ${x.aciertos} a ${x.suyo}.`} ${x.suma ? `+${pts(x.puntos)}` : 'Sin puntos'}` : x.estado === 'espera' ? `Has acertado ${x.aciertos} de ${N}. Tiene hasta el ${hora(x.hasta)}` : x.van ? `Vas por la pregunta ${Math.min(N, x.van + 1)} de ${N}` : x.mio ? 'Sin empezar' : `Te ha retado. Tienes hasta el ${hora(x.hasta)}`;
    const o = `<span class="ds-oc"> el duelo con ${esc(x.otro.quien)}</span>`;
    return `<li><span class="fm-av"><img src="${esc(caraDe(x.otro))}" alt=""></span><span class="ds-n"><b>${esc(x.otro.quien)}</b><small>${t}</small></span>${x.estado === 'toca' ? `<button type="button" class="du-v du-v--j" data-du="juega" data-id="${x.id}">${x.van ? 'Seguir' : 'Jugar'}${o}</button>` : `<button type="button" class="du-v" data-du="ver" data-id="${x.id}">Ver${o}</button>`}</li>`;
};
const bloque = (t, l) => (l.length ? `<h3 class="ds-x">${t}</h3><ul class="ds-l du-l">${l.map(fila).join('')}</ul>` : '');
export function pinta(c, cab) {
    const T = esc(Y.tema), portada = (x) => `<section class="ds-h du-h"><span>Duelos de preguntas</span><pdli-india solo animo="guino"></pdli-india><h2>${T}</h2>${x}</section>`;
    if (!Y.nivel) { const f = 4 - Y.clases; c.innerHTML = `<div class="fm">${cab}${portada(`<p>Los duelos de preguntas se abren al completar 4 clases. ${Y.clases ? `Llevas ${Y.clases}` : 'Aún no has empezado'}: ${f === 1 ? '¡te falta 1!' : `¡te faltan ${f}!`}</p>`)}</div>`; return; }
    if (!Y.dentro) {
        c.innerHTML = `<div class="fm">${cab}${portada(REGLAS)}<section class="ds-t ds-t2"><div><h3>¿Quieres participar?</h3><p>Lo decides tú, y cada persona de tu casa decide por su cuenta. Aquí solo entran personas que trabajan este mismo tema: si te apuntas, te van a ver y sabrán que vosotros también lo trabajáis. Verán tu nombre, el de tus perros y tus puntos. No verán qué ejercicios hacéis ni por qué.</p><p>En el podio general, el resto de la manada verá tu nombre y tus puntos, sin decir de qué tema son.</p></div><button type="button" class="eg-btn" data-du="entra">Quiero participar</button><p>Puedes salir cuando quieras.</p></section></div>`; return;
    }
    const l = Y.duelos, q = (e) => l.filter((x) => x.estado === e), fin = q('fin');
    c.innerHTML = `<div class="fm">${cab}<section class="ds-in"><h2>${T}</h2><p>Duelos de cinco preguntas con otra persona. Gana quien más acierta.</p></section>
        ${bloque('Te toca', q('toca'))}<button type="button" class="eg-btn du-r" data-du="reta">Retar a alguien</button>${bloque('Falta que conteste', q('espera'))}${bloque('Terminados', fin.slice(0, 5))}${fin.length > 5 ? `<details class="du-d"><summary>Más duelos terminados</summary><ul class="ds-l du-l">${fin.slice(5).map(fila).join('')}</ul></details>` : ''}
        <div class="du-po">${cuadro(`Podio de preguntas · ${nomMes()}`, Y.mes, '<p>Es solo de las preguntas. El día 1 empieza de cero.</p>')}</div>
        <details class="du-d"><summary>Cómo funciona</summary>${REGLAS}<p>Cada persona tiene tres días para contestar. Si no lo hace, el duelo termina y quien ha jugado suma su punto.</p><p>Las preguntas son de las clases 1 a 4. Al completar 8 clases se suman las demás, y salen cuando os retáis dos personas que ya las habéis hecho.</p><button type="button" class="du-s" data-du="sale">Dejar de participar</button></details>
        <p class="fm-fin">Solo lo ven las personas que se han apuntado.</p></div>`;
}

// ── Retar ──
function reta() {
    const l = Y.gente; if (!l.length) return hoja('<h2 id="fm-ht">Todavía no hay nadie más</h2><p class="ds-f">Ahora mismo no hay otra persona apuntada en este tema. En cuanto se apunte alguien, saldrá aquí para que puedas retarle.</p><button type="button" class="eg-btn eg-btn--b" data-h="no">Entendido</button>');
    hoja(`<h2 id="fm-ht">¿A quién retas?</h2>${Y.hoy ? '<p class="ds-f">Hoy ya has jugado el duelo que suma puntos. Puedes jugar más, pero sin puntos.</p>' : ''}<ul class="ds-el">${l.map((p) => `<li><button type="button" class="du-e" data-h="${p.id}"${p.ocupado ? ' disabled' : ''}><img src="${esc(caraDe(p))}" alt=""><span><b>${esc(p.quien)}</b><small>${p.ocupado ? 'Ya tenéis un duelo sin terminar' : `${pts(p.puntos)} este mes`}</small></span></button></li>`).join('')}</ul><button type="button" class="eg-btn eg-btn--b" data-h="no">Ahora no</button>`, (k) => { setTimeout(() => prepara(l.find((p) => p.id === k)), 0); });
}
function prepara(p, x) {
    hoja(`<h2 id="fm-ht">Duelo con ${esc(p.nombre)}</h2><p class="ds-f">Son cinco preguntas, con un minuto para cada una. Se contesta de memoria: si sales de una pregunta o de la aplicación, esa pregunta cuenta como fallada.</p><p class="ds-f">${x ? 'Ya ha contestado. En cuanto termines sabrás quién gana.' : 'Le llegará tu reto cuando termines.'}</p>${Y.hoy ? '<p class="ds-f">Hoy ya has jugado el duelo que suma puntos: este es sin puntos.</p>' : ''}<button type="button" class="eg-btn" data-h="si">Empezar</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Ahora no</button>`, async () => { await juega(x?.id || await rpc('manada_duelo_reta', { p_id: p.id })); });
}

// ── Una pregunta ── en su propia página, con el «Atrás» del móvil.
let g = null, reloj = 0;   // g: { id, i, lim, envia } mientras hay una pregunta abierta
const pg = () => document.getElementById('du-pg');
function pagina() {
    if (pg()) return pg(); const n = document.createElement('div'); n.id = 'du-pg'; n.tabIndex = -1; n.setAttribute('role', 'dialog'); n.setAttribute('aria-modal', 'true'); n.setAttribute('aria-label', 'Duelo de preguntas');
    R.pagina(n, () => { clearInterval(reloj); if (g) fuera(); else refresca(); }); return n;
}
const refresca = async () => { try { await trae(); } catch (e) { falla(e); } repinta(); };
async function juega(id) { cierraHoja(); muestra(await rpc('manada_duelo_sigue', { p_duelo: id }), id); }
function muestra(r, id) {
    clearInterval(reloj); if (r.acabado) { g = null; return ver(r, true); }
    if (r.fuera) { g = null; return refresca(); }
    g = { id, i: r.i, lim: Date.now() + r.queda * 1000 }; const yo = g, n = pagina();
    n.innerHTML = `<div class="du-c"><header><button type="button" class="du-x" data-du="cierra" aria-label="Salir del duelo">‹</button><b>Pregunta ${r.i + 1} de ${N}</b><span class="du-t" role="timer"></span></header><div class="du-b"><i></i></div><h2 tabindex="-1">${esc(r.pregunta)}</h2><div class="du-o">${r.opciones.map((t, j) => `<button type="button" data-du="elige" data-i="${j}">${esc(t)}</button>`).join('')}</div><p class="du-av" role="status">Si sales, esta pregunta cuenta como fallada.</p></div>`;
    n.scrollTop = 0; n.querySelector('h2').focus({ preventScroll: true });
    const t = n.querySelector('.du-t'), b = n.querySelector('.du-b i'), tic = () => {
        if (g !== yo) return clearInterval(reloj);
        const q = Math.max(0, g.lim - Date.now()); t.textContent = `0:${String(Math.min(59, Math.ceil(q / 1000))).padStart(2, '0')}`; b.style.width = `${Math.min(100, q / SEG / 10)}%`; n.classList.toggle('du-ya', q < 10000);
        if (!q && !g.envia) responde(-1);
    }; tic(); reloj = setInterval(tic, 250);
    if (document.hidden) R.cierra();   // salió justo mientras llegaba
}
// Si el envío falla, se puede repetir: la base sabe si ya la tenía y no la cuenta dos veces.
async function responde(r) {
    const x = g; if (!x || x.envia) return; x.envia = true; clearInterval(reloj); const n = pg();
    n.querySelectorAll('.du-o button').forEach((b, j) => { b.disabled = true; b.classList.toggle('on', j === r); });
    const av = n.querySelector('.du-av'); av.textContent = r < 0 ? 'Se acabó el tiempo.' : 'Un momento…';
    try { const y = await rpc('manada_duelo_responde', { p_duelo: x.id, p_i: x.i, p_r: r }); if (g === x) muestra(y, x.id); } catch (e) {
        if (g !== x) return; if (e.visible) { g = null; R.cierra(); return falla(e); }
        console.warn('[duelos]', e?.message || e); av.innerHTML = '<b>No hemos podido enviar tu respuesta.</b> Comprueba la conexión.<button type="button" class="eg-btn" data-du="repite">Volver a enviarla</button>'; av.querySelector('button').onclick = () => { x.envia = false; responde(r); };
    }
}
// «Si yo salgo, pierdo»: la pregunta abierta se da por fallada y, al volver, se sigue con la próxima.
function fuera() {
    const x = g; g = null; if (!x) return; let dicho = false;
    const dice = () => { if (dicho || document.hidden) return; dicho = true; document.removeEventListener('visibilitychange', dice); A().toast('Has salido: esa pregunta cuenta como fallada', 'error'); };
    if (!x.envia) { if (document.hidden) document.addEventListener('visibilitychange', dice); else dice(); }
    // Si no llega (el móvil corta la conexión al salir), la base la da por fallada igual al volver.
    rpc('manada_duelo_responde', { p_duelo: x.id, p_i: x.i, p_r: -2 }).catch(() => null).then(refresca);
}
document.addEventListener('visibilitychange', () => { if (document.hidden && g && pg()) R.cierra(); });

// ── El resultado ── falladas en rojo y acertadas en verde (Carlos, 28/12); la marca es para quien no distingue los colores.
const MARCA = (si) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${si ? 'M5 12.500l4.500 4.500L19 7.500' : 'M6.500 6.500l11 11M17.500 6.500l-11 11'}"/></svg>`;
function ver(x, nuevo) {
    const f = x.estado === 'fin', s = f && saldo(x), n = pagina(), a = `Has acertado ${x.aciertos} de ${N}`;
    const nota = !f ? `${nuevo && x.mio ? 'Le hemos enviado tu reto. ' : ''}${nom(x)} tiene hasta el ${hora(x.hasta)} para contestar.` : s === 'solo' ? 'Se han pasado los tres días.' : `${esc(x.otro.quien)} ha acertado ${x.suyo} de ${N}.`;
    n.classList.remove('du-ya'); n.innerHTML = `<div class="du-c"><header><button type="button" class="du-x" data-du="cierra" aria-label="Volver">‹</button><b>Duelo con ${nom(x)}</b></header>
        <section class="ds-h du-h"><pdli-india solo animo="${s === 'gana' ? 'encantada' : s === 'pierde' ? 'guino' : 'contenta'}"></pdli-india><h2 tabindex="-1">${f ? gana(x) : a}</h2><p>${f ? `${a}. ` : ''}${nota}</p>${f ? `<strong>${x.suma ? `+${pts(x.puntos)}` : 'Sin puntos: ese día ya habías sumado con otro duelo'}</strong>` : x.suma ? '' : '<strong>Este duelo no suma: hoy ya has jugado otro</strong>'}</section>
        <h3 class="ds-x">Las respuestas</h3>${x.respuestas.map((q, i) => { const si = q.r === q.buena; return `<article class="du-a"><h4>${i + 1}. ${esc(q.pregunta)}</h4>${si ? '' : `<p class="du-no">${MARCA(false)}<b>${q.r === -2 ? 'Fallada: has salido de la pregunta' : q.r < 0 ? 'Fallada: se acabó el tiempo' : 'Tu respuesta'}</b>${q.r < 0 ? '' : esc(q.opciones[q.r])}</p>`}<p class="du-si">${MARCA(true)}<b>${si ? 'Has acertado' : 'La buena'}</b>${esc(q.opciones[q.buena])}</p><p>${esc(q.porque)}</p></article>`; }).join('')}
        <button type="button" class="eg-btn du-r" data-du="cierra">Volver a los duelos</button></div>`;
    n.scrollTop = 0; n.querySelector('h2').focus({ preventScroll: true });
    D.duelos = (D.duelos || []).filter((y) => y.duelo !== x.id);
}
async function abreVer(id) { const r = await rpc('manada_duelo_ver', { p_duelo: id }); if (!r) { A().toast('Este duelo ya no está.', 'error'); return refresca(); } ver(r); }
// Desde un aviso de la campana.
export async function desdeAviso(id) { await trae(); repinta(); const x = de(id); if (!x) return A().toast('Este duelo ya no está.', 'error'); if (x.estado === 'toca') return x.van ? juega(id) : prepara(x.otro, x); return abreVer(id); }

const HACER = {
    async entra() { await rpc('manada_duelo_apunta', { p_si: true }); await refresca(); scrollTo({ top: 0 }); A().toast('Ya participas en los duelos', 'success'); },
    sale: () => { hoja('<h2 id="fm-ht">¿Dejas los duelos?</h2><p class="ds-f">Ya no saldrás en el podio de preguntas ni te podrán retar. Los duelos sin terminar se anulan. Si vuelves este mes, conservas tus puntos.</p><button type="button" class="eg-btn" data-h="si">Dejar de participar</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Seguir participando</button>', async () => { await rpc('manada_duelo_apunta', { p_si: false }); await refresca(); scrollTo({ top: 0 }); }); },
    async reta() { await trae(); repinta(); if (Y.dentro) reta(); },
    async juega(id) { const x = de(id); if (x) return x.van ? juega(id) : prepara(x.otro, x.mio ? null : x); },
    ver: abreVer, cierra: () => R.cierra(),
};
let ocupado = false;
document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-du]'), q = b?.dataset.du; if (!b) return; if (q === 'elige') return responde(+b.dataset.i);
    if (!HACER[q] || ocupado) return; ocupado = true; try { await HACER[q](b.dataset.id); } catch (er) { falla(er); if (er?.visible) refresca(); } finally { ocupado = false; }
});
