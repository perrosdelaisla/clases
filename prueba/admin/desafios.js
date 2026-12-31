// Los desafíos en el panel (Charly, 30/12/2026): la app ordena los vídeos por su resultado y propone el podio; el equipo los mira,
// corrige lo que esté mal, cambia el orden si no está de acuerdo y publica. Nada se publica solo. Todo pasa por funciones de la
// base que comprueban que quien pregunta es del equipo. Las reglas son las mismas que ven las familias: ../js/manada-retos.js.
import { reto, puestos as ordena, rellena, valor, marca, plural, COMUNES } from '../js/manada-retos.js?v=t4v';
const DIA = 864e5, Z = { timeZone: 'Europe/Madrid' }, CARA = '../img/india-cara.webp', $ = (i) => document.getElementById(i);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let R = null, url = {}, H = {}, seg = 'marcha', abre = null, suyo = {}, por = {}, plegado = true; // suyo: el orden que ha cambiado el equipo, todavía sin publicar. abre: { id, q }, la caja abierta de un vídeo
export const inicia = (o) => { H = o; }; // { rpc, supabase, toast, repinta }
async function firma(l) {
    const rutas = [...new Set(l.flatMap((x) => x.videos.flatMap((v) => [v.original || v.completo, v.portada])).filter(Boolean))], u = {};
    for (let i = 0; i < rutas.length; i += 100) { const { data } = await H.supabase.storage.from('manada').createSignedUrls(rutas.slice(i, i + 100), 3600); (data || []).forEach((x) => { if (x.signedUrl) u[x.path] = x.signedUrl; }); }
    return u;
}
export async function trae() {
    const d = await H.rpc('manada_retos_admin'), m = location.hash.match(/^#desafio-([\w-]+)$/)?.[1];
    if (d.historico.some((x) => x.id === m)) { const x = await H.rpc('manada_reto_admin_uno', { p_id: m }); if (x) d.desafios.push({ ...x, vieja: true }); }
    const u = await firma(d.desafios); R = d; url = u;
}
// Uno del histórico viene sin sus vídeos: se piden al abrirlo.
async function busca(id) { if (R.desafios.some((d) => d.id === id)) return; const d = await H.rpc('manada_reto_admin_uno', { p_id: id }); if (!d) return; Object.assign(url, await firma([d])); R.desafios.push({ ...d, vieja: true }); }
// Los archivos que ya no usa nadie, los originales a la semana del podio y los vídeos a los tres meses, se borran al abrir el panel.
export async function limpia() { const l = await H.rpc('manada_reto_sobran'); for (let i = 0; i < l.length; i += 100) { const t = l.slice(i, i + 100), { error } = await H.supabase.storage.from('manada').remove(t); if (error) throw error; await H.rpc('manada_reto_borrados', { p: t }); } }

const casa = (v) => v.casa, activos = () => R.desafios.filter((d) => d.estado === 'activo'), cola = () => R.desafios.filter((d) => d.estado === 'espera'), hechos = () => R.desafios.filter((d) => d.estado === 'cerrado').sort((a, b) => new Date(b.publicado) - new Date(a.publicado));
const faltan = (d) => d.videos.filter((v) => v.estado === 'pend').length, fin = (d) => Date.now() >= +new Date(d.fin), cierra = (d) => Date.now() >= +new Date(d.sube);
const pend = () => [...activos(), ...cola(), ...hechos()].reduce((n, d) => n + faltan(d), 0), elegir = () => activos().filter((d) => fin(d) && !faltan(d));
export const cuenta = () => (R ? pend() + elegir().length : 0);
const corta = (t) => new Date(t).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', ...Z }).replace(',', ''), dia = (t) => new Date(t).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', ...Z }).replace(',', '');
const hora = (t) => new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', ...Z });
const lista = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`);

// ── El orden ── Si el equipo lo cambia, manda el suyo; si vuelve a quedar como los resultados, deja de ser suyo.
const ids = (g) => g.map((p) => p.map((v) => v.id)), igual = (a, b) => JSON.stringify(a.map((p) => [...p].sort())) === JSON.stringify(b.map((p) => [...p].sort()));
const auto = (d) => ordena(reto(d), d.videos.filter((v) => v.estado === 'ok'), casa);
const cambiado = (d) => { if (reto(d).voto) return null; if (d.id in suyo) return suyo[d.id]; if (!d.publicado || !entero(d, d.orden)) return null; const o = ajusta(d, d.orden); return igual(o, ids(auto(d))) ? null : o; };
// Un orden sirve si están todas las familias que cuentan. Una familia repite solo mientras quepa en los tres primeros puestos.
const suCasa = (d, id) => d.videos.find((v) => v.id === id).casa;
const repes = (d, o) => o.flat().filter((id, i, l) => l.findIndex((x) => suCasa(d, x) === suCasa(d, id)) < i);
const entero = (d, o) => { const ok = d.videos.filter((v) => v.estado === 'ok'), l = (o || []).flat(); return l.length && new Set(l).size === l.length && l.every((id) => ok.some((v) => v.id === id)) && ok.every((v) => l.some((id) => suCasa(d, id) === v.casa)) && (o.length <= 3 || !repes(d, o).length); };
function ajusta(d, o) {
    o = o.map((p) => [...p]); let x;
    while (o.length > 3 && (x = repes(d, o).pop())) o = o.map((p) => p.filter((id) => id !== x)).filter((p) => p.length);
    const l = o.flat(); return ids(rellena(reto(d), o.map((p) => p.map((id) => d.videos.find((v) => v.id === id))), d.videos.filter((v) => v.estado === 'ok' && !l.includes(v.id))));
}
const puestos = (d) => { const o = cambiado(d); return o ? o.map((p) => p.map((id) => d.videos.find((v) => v.id === id))) : auto(d); };
function mueve(d, v, hacia) { // -1 sube, 1 baja, 0 al primero. Quien empataba y se mueve, deja de empatar.
    guardaPor(d); let o = ids(puestos(d)); const deCasa = o.flat().includes(v.id) ? v.id : o.flat().find((id) => suCasa(d, id) === v.casa), i = o.findIndex((p) => p.includes(deCasa)), solo = o[i].length === 1;
    if (solo) o.splice(i, 1); else o[i] = o[i].filter((x) => x !== deCasa);
    o.splice(!hacia ? 0 : hacia < 0 ? (solo ? Math.max(0, i - 1) : i) : i + 1, 0, [v.id]); o = ajusta(d, o); suyo[d.id] = igual(o, ids(auto(d))) ? null : o;
}
const guardaPor = (d) => { if ($('c-por')) por[d.id] = $('c-por').value; };
const recalcula = (d) => { const h = !!cambiado(d); suyo[d.id] = null; por[d.id] = ''; return h ? '. El orden vuelve a salir de los resultados' : ''; };
const eq = (d) => { if (!cambiado(d)) return ''; const a = (auto(d)[0] || []).map((v) => v.id); return puestos(d)[0].every((v) => a.includes(v.id)) ? 'Orden decidido por el equipo' : 'Elegido por el equipo'; };

// ── Piezas ──
// El nombre es el del administrador; el que usa en la Manada, si es otro, va debajo.
const alias = (v) => (v.alias && v.alias !== v.quien ? `<small>En la Manada: ${esc(v.alias)}</small>` : '');
const img = (f) => `<img src="${esc(f || CARA)}" alt="">`;
const podio = (d, g) => { const r = reto(d); return `<ol class="pod">${[0, 1, 2].map((i) => `<li>${g[i]?.length ? `<div>${g[i].slice(0, 2).map((v) => img(v.foto)).join('')}</div><b>${lista(g[i].map((v) => esc(v.quien)))}</b><span>${esc(marca(r, g[i][0]))}</span>` : '<span>Libre</span>'}<i>${i + 1}</i></li>`).join('')}</ol>`; };
const estado = (d) => (faltan(d) ? `<span class="et r">${plural(faltan(d), 'vídeo por revisar', 'vídeos por revisar')}</span>` : fin(d) ? '<span class="et r">Publicar el podio</span>' : '<span class="et">Al día</span>');
const cabeza = (d) => `${img(d.foto)}<span><small>${esc(d.nombre)}</small><b class="t">${esc(reto(d).t)}</b><small>Propuesto por ${esc(d.quien)}</small>${alias(d)}</span>`;
const tarjeta = (d) => `<li><button type="button" class="mm-c" data-ir="${d.id}"><span class="fila">${cabeza(d)}</span><span class="pie"><span>${plural(d.videos.length, 'vídeo', 'vídeos')} · ${fin(d) ? 'terminó' : cierra(d) ? `termina el ${corta(d.fin)}` : `hasta el ${corta(d.sube)}`}</span>${estado(d)}</span></button></li>`;
function inicio() {
    const orden = activos().sort((a, b) => fin(b) - fin(a) || !!faltan(b) - !!faltan(a) || new Date(a.fin) - new Date(b.fin)), n = pend(), e = elegir().length;
    const toca = activos().filter(fin).map((d) => `<button type="button" class="toca" data-ir="${d.id}"><span><b>Hoy toca publicar el podio</b>${esc(d.nombre)}: ${esc(reto(d).t)} ${faltan(d) ? `Antes, revisa ${plural(faltan(d), 'vídeo', 'vídeos')}.` : 'Está todo revisado.'}</span><i aria-hidden="true">›</i></button>`).join('');
    const mov = R.desafios.flatMap((d) => d.videos.map((v) => [v.quien, d, v.t, v.desafia])).sort((a, b) => new Date(b[2]) - new Date(a[2])).slice(0, 6);
    return `${toca}<div class="nums"><button type="button" class="${n ? 'on' : ''}" data-n="revisar"><b>${n}</b>por revisar</button><button type="button" class="${e ? 'on' : ''}" data-n="elegir"><b>${e}</b>${e === 1 ? 'podio' : 'podios'} por publicar</button><button type="button" data-n="marcha"><b>${activos().length}</b>en marcha</button><button type="button" data-n="espera"><b>${cola().length}</b>en espera</button></div>
        <div class="seg" role="group" aria-label="Desafíos">${[['marcha', 'Activos'], ['espera', 'En espera'], ['fin', 'Terminados'], ['podio', 'Podio']].map(([k, t]) => `<button type="button" data-seg="${k}" aria-pressed="${k === seg}">${t}</button>`).join('')}</div>
        ${{ marcha: () => (orden.length ? `<ul class="mm-l">${orden.map(tarjeta).join('')}</ul>` : '<p class="mm-v">Ahora no hay ningún desafío en marcha.</p>'), espera: enEspera, fin: terminados, podio: mes }[seg]()}
        ${seg === 'marcha' && mov.length ? `<h3 class="g">Qué está pasando</h3><div class="mm-c"><ul class="mov">${mov.map(([q, d, t, x]) => `<li><b>${esc(q)} ${x ? 'propuso un desafío' : 'subió su vídeo'}</b><small>${esc(d.nombre)} · ${hora(t)}</small></li>`).join('')}</ul></div>` : ''}`;
}
function enEspera() {
    const l = cola(); if (!l.length) return '<p class="mm-v">No hay nadie en la lista de espera.</p>';
    return `<p class="sub">Cada uno empieza solo cuando publicas el podio del que está en marcha. Hasta entonces, estos vídeos solo los ves tú.</p>${[...new Set(l.map((d) => d.codigo))].map((c) => { const x = l.filter((d) => d.codigo === c), a = activos().find((d) => d.codigo === c), base = Math.max(Date.now(), +new Date(a?.fin || 0));
        return `<h3 class="g">${esc(x[0].nombre)}</h3><ul class="mm-l">${x.map((d, i) => d.videos.map((v) => ficha(d, v, `${i + 1}. ${esc(v.quien)}`, `${esc(reto(d).t)} Empieza hacia el ${corta(base + i * 7 * DIA)}.`)).join('')).join('')}</ul>`; }).join('')}`;
}
const recientes = () => hechos().filter((d) => !d.vieja);
// Una semana después de publicar el podio, pasan aquí solos.
const historico = () => (R.historico.length ? `<details class="mm-c hist"${plegado ? '' : ' open'}><summary>Histórico (${R.historico.length})</summary><ul>${R.historico.map((d) => `<li><button type="button" data-ir="${d.id}"><span><b>${esc(d.nombre)}</b><small>${esc(reto(d).t)}</small><small>${d.ganan.length ? `${d.ganan.length > 1 ? 'Ganaron' : 'Ganó'} ${esc(lista(d.ganan))}` : 'Sin podio'} · ${new Date(d.publicado).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', ...Z })}</small></span><i aria-hidden="true">›</i></button></li>`).join('')}</ul></details>` : '');
document.addEventListener('toggle', (e) => { if (e.target.classList?.contains('hist')) plegado = !e.target.open; }, true);
const terminados = () => (recientes().length ? `<ul class="mm-l">${recientes().map((d) => `<li class="mm-c"><small>${esc(d.nombre)} · publicado el ${corta(d.publicado)}</small><b class="t">${esc(reto(d).t)}</b>${d.orden?.length ? podio(d, d.orden.map((g) => g.map((id) => d.videos.find((v) => v.id === id)).filter(Boolean))) : '<p>Se cerró sin podio.</p>'}${d.nota ? `<p><b>${esc(d.nota)}.</b> ${esc(d.por)}</p>` : ''}<div class="mm-b"><button type="button" data-ir="${d.id}">Corregir este podio</button></div></li>`).join('')}</ul>` : `<p class="mm-v">${R.historico.length ? 'Esta semana no ha terminado ninguno.' : 'Todavía no ha terminado ninguno.'}</p>`) + historico();
const mes = () => `<div class="mm-c"><b class="t">Podio de ${new Date().toLocaleDateString('es-ES', { month: 'long', ...Z })}</b><small>Toda la manada ve los nombres y los puntos.</small>${R.mes.length ? `<table class="tpod"><thead><tr><th>Persona</th><th>Puntos</th></tr></thead><tbody>${R.mes.map((x) => `<tr><td>${esc(x.quien)}${alias(x)}</td><td><b>${x.puntos}</b></td></tr>`).join('')}</tbody></table>` : '<p>Este mes todavía no hay puntos.</p>'}<p class="s">4, 3 y 2 puntos por puesto, y 1 por participar. El día 1 empieza de cero.</p></div>`;

// ── Un vídeo ──
const bv = (a, v, t, c = '') => `<button type="button"${c ? ` class="${c}"` : ''} data-a="${a}" data-id="${v.id}">${t}</button>`, cancela = '<button type="button" data-a="cerrar">Cancelar</button>';
function ficha(d, v, tit, sub, extra = '') {
    const r = reto(d), src = url[v.original || v.completo], q = abre?.id === v.id && abre.q, x = r.seg ? v.s : v.n;
    const caja = q === 'corrige' ? `<div class="caja"><b class="t">¿Cuál es el resultado correcto?</b><div class="ops">${r.seg ? `<input class="num" id="c-m" type="number" min="0" inputmode="numeric" value="${Math.floor(x / 60)}" aria-label="Minutos"> min <input class="num" id="c-s" type="number" min="0" max="59" inputmode="numeric" value="${x % 60}" aria-label="Segundos"> seg` : `<input class="num" id="c-n" type="number" min="0" max="20" inputmode="numeric" value="${x}" aria-label="Resultado">`}</div><div class="mm-b">${bv('corrige-si', v, 'Guardar', 'verde')}${cancela}</div></div>`
        : q === 'mal' ? `<div class="caja"><b class="t">¿Qué ha fallado?</b><p class="s">La familia recibe este motivo${d.estado === 'espera' ? ' y puede proponerlo otra vez' : cierra(d) ? '' : ' y puede subir otro'}.</p>${[...r.re, ...COMUNES].map((t) => `<label><input type="checkbox" name="falla" value="${esc(t)}">${esc(t)}</label>`).join('')}<textarea id="c-nota" rows="2" maxlength="150" placeholder="Algo más que quieras decirle (opcional)" aria-label="Nota para la familia"></textarea><div class="mm-b">${bv('mal-si', v, 'No cuenta', 'rojo')}${cancela}</div></div>`
        : `<div class="mm-b">${v.estado === 'ok' ? '' : bv('ok', v, 'Bien hecho', 'verde')}${v.estado === 'mal' ? '' : bv('mal', v, 'No cuenta')}</div>`;
    return `<li class="mm-c vid" id="v-${v.id}"><div class="cab"><div><b class="t">${tit}</b>${alias(v)}<small>${sub}</small></div><span class="et ${{ pend: 'r', ok: 'v', mal: 'n' }[v.estado]}">${{ pend: 'Sin revisar', ok: 'Bien hecho', mal: 'No cuenta' }[v.estado]}</span></div>
        ${src ? `<video src="${esc(src)}"${url[v.portada] ? ` poster="${esc(url[v.portada])}"` : ''} controls playsinline preload="none" aria-label="Vídeo de ${esc(v.quien)}"></video>${v.original ? '' : '<small>Queda la copia acelerada: el vídeo con sonido se borra a la semana del podio.</small>'}` : `${url[v.portada] ? `<img src="${esc(url[v.portada])}" alt="">` : ''}<p>El vídeo ya no está: se guardan tres meses.</p>`}
        <div class="res"><div><strong>${esc(marca(r, v))}</strong><small>${v.corregido ? 'Corregido por el equipo' : r.voto ? 'Votos hasta ahora' : r.seg ? 'Lo que dura el vídeo' : 'Lo que dice la familia'}</small></div>${r.voto ? '' : bv('corrige', v, 'Corregir')}</div>${v.motivo && v.estado === 'mal' ? `<p class="s">Falla: ${esc(v.motivo)}</p>` : ''}${extra}${caja}</li>`;
}
function detalle(d) {
    const r = reto(d), g = puestos(d), fi = fin(d), listo = fi && !faltan(d), a1 = auto(d)[0] || [], o = !!cambiado(d), otro = eq(d) === 'Elegido por el equipo', flat = g.flat(), sig = cola().find((x) => x.codigo === d.codigo), pu = (v) => g.findIndex((x) => x.includes(v)) + 1;
    const l = [...d.videos.filter((v) => v.estado === 'pend'), ...flat, ...d.videos.filter((v) => v.estado === 'ok' && !flat.includes(v)), ...d.videos.filter((v) => v.estado === 'mal')], t0 = +new Date(d.empezo), p = Math.min(100, (Date.now() - t0) / (+new Date(d.fin) - t0) * 100);
    const rank = !r.voto && flat.length > 1 ? `<ol class="rank">${flat.map((v, i) => `<li><i>${pu(v)}</i><span><b>${esc(v.quien)}</b>${alias(v)}<small>${esc(marca(r, v))}</small></span><button type="button" data-a="sube" data-id="${v.id}" aria-label="Subir a ${esc(v.quien)}"${i ? '' : ' hidden'}>↑</button><button type="button" data-a="baja" data-id="${v.id}" aria-label="Bajar a ${esc(v.quien)}"${i < flat.length - 1 ? '' : ' hidden'}>↓</button></li>`).join('')}</ol>` : '';
    const porque = o ? `<div class="caja"><b class="t">${otro ? `${esc(lista(a1.map((v) => v.perro)))} ${a1.length > 1 ? 'tenían' : 'tenía'} mejor resultado` : 'El orden no es el de los resultados'}</b><p class="s">Las familias verán "${eq(d)}". Si quieres, explica por qué.</p><textarea id="c-por" rows="2" maxlength="300" placeholder="Por ejemplo: aguantó más tranquilo y contento" aria-label="Por qué lo has cambiado">${esc(por[d.id] ?? d.por ?? '')}</textarea></div>` : '';
    const publica = `<div class="mm-b"><button type="button" class="rojo todo" data-a="publica">${d.publicado ? 'Publicar el podio corregido' : g.length ? 'Publicar el podio' : 'Cerrar sin podio'}</button>${o ? '<button type="button" class="todo" data-a="vuelve">Volver al orden de los resultados</button>' : ''}</div>`;
    return `<div class="mm-c"><div class="fila">${cabeza(d)}</div><p>${esc(r.g)}</p><ol class="linea" style="--p:${p}%"><li><b>Empezó</b>${corta(d.empezo)}</li><li><b>Suben hasta</b>${corta(d.sube)}</li><li><b>Podio</b>${corta(d.fin)}</li></ol><details><summary>Qué tiene que cumplir el vídeo</summary><ul class="reg">${[...r.re, ...COMUNES].map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details></div>
        <h3 class="g">${listo ? 'El podio' : 'Cómo va'}</h3><div class="mm-c">${g.length ? podio(d, g) : '<p>Todavía no cuenta ningún vídeo.</p>'}
        ${listo ? `${g.length ? `<p>${otro ? `<b>Has elegido a ${esc(lista(g[0].map((v) => v.quien)))}.</b>` : o ? '<b>Has cambiado el orden.</b>' : r.voto ? 'Es lo que han votado las familias.' : 'Es el orden según los resultados. Si no estás de acuerdo, sube o baja a quien quieras.'}</p>${rank}${porque}` : ''}${publica}`
            : `<p>${faltan(d) ? `Falta${faltan(d) > 1 ? 'n' : ''} ${plural(faltan(d), 'vídeo', 'vídeos')} por revisar. ` : ''}${fi ? 'Cuando los revises, decides el orden y publicas el podio.' : `El orden lo decides cuando termine, el ${dia(d.fin)}: hasta entonces puede cambiar. Las familias todavía no ven los resultados.`}</p>`}</div>
        ${sig && d.estado === 'activo' ? `<p class="sub" style="margin:14px 0 0">Después empieza el de ${esc(sig.quien)}: ${esc(reto(sig).t)}</p>` : ''}
        <h3 class="g">Los vídeos</h3>${l.length ? `<ul class="mm-l">${l.map((v) => ficha(d, v, esc(v.quien), `${v.desafia ? 'Quien desafía · ' : ''}${hora(v.t)}${pu(v) ? ` · Puesto ${pu(v)}` : v.estado === 'ok' ? ' · Su familia ya ocupa un puesto con otro vídeo' : ''}`, listo && v.estado === 'ok' && !r.voto ? (g[0]?.length === 1 && g[0][0] === v ? '<p class="va1"><b>✓ Va primero.</b></p>' : `<div class="mm-b">${bv('gana', v, 'Elegir como ganador', 'todo')}</div>`) : '')).join('')}</ul>` : '<p class="mm-v">No ha subido nadie.</p>'}`;
}
export const actual = () => { const m = location.hash.match(/^#desafio-([\w-]+)$/); return m && R?.desafios.find((d) => d.id === m[1] && d.estado !== 'espera'); };
export const html = () => { if (!R) return '<p class="mm-v">No se han podido cargar los desafíos. Vuelve a abrir la página.</p>'; const d = actual(); return d ? detalle(d) : inicio(); };

// ── Botones ──
const deVideo = (id) => { for (const d of R.desafios) { const v = d.videos.find((x) => x.id === id); if (v) return [d, v]; } return [actual()]; };
const ACC = {
    async ok(d, v) { await H.rpc('manada_reto_revisar', { p_video: v.id, p_estado: 'ok', p_motivo: null }); const t = recalcula(d); await trae(); H.toast(`${v.perro}: bien hecho, cuenta${t}`); },
    mal(d, v) { abre = { id: v.id, q: 'mal' }; return true; }, corrige(d, v) { abre = { id: v.id, q: 'corrige' }; return true; }, cerrar() {},
    async 'corrige-si'(d, v) { const n = reto(d).seg ? Number($('c-m').value) * 60 + Number($('c-s').value) : Number($('c-n').value); if (!Number.isInteger(n) || n < 0) { H.toast('Escribe un número'); return 'queda'; } await H.rpc('manada_reto_corregir', { p_video: v.id, p_valor: n }); const t = recalcula(d); await trae(); H.toast(`Resultado corregido${t}`); },
    async 'mal-si'(d, v) { const m = [...document.querySelectorAll('[name=falla]:checked')].map((x) => x.value), nota = $('c-nota').value.trim(); if (!m.length && !nota) { H.toast('Marca qué ha fallado, para poder decírselo a la familia'); return 'queda'; }
        await H.rpc('manada_reto_revisar', { p_video: v.id, p_estado: 'mal', p_motivo: [...m, nota].filter(Boolean).join('. ') }); recalcula(d); await trae(); H.toast(d.estado === 'espera' ? 'Sale de la lista. Puede proponerlo otra vez' : 'No cuenta. La familia recibe el motivo'); },
    sube(d, v) { mueve(d, v, -1); }, baja(d, v) { mueve(d, v, 1); }, vuelve(d) { recalcula(d); },
    gana(d, v) { mueve(d, v, 0); H.toast(`Ganador: ${v.quien}`); requestAnimationFrame(() => document.querySelector('.pod')?.scrollIntoView({ block: 'center' })); },
    async publica(d) { guardaPor(d); const o = ids(puestos(d)), n = eq(d); if (!confirm(d.publicado ? '¿Publicar el podio corregido? Las familias verán el nuevo y los puntos se vuelven a repartir.' : o.length ? '¿Publicar el podio? Las familias verán los resultados.' : '¿Cerrar este desafío sin podio?')) return 'queda';
        const x = await H.rpc('manada_reto_publicar', { p_desafio: d.id, p_orden: o, p_nota: n, p_por: n ? por[d.id] ?? d.por ?? '' : '' }); delete suyo[d.id]; delete por[d.id]; await trae(); seg = 'fin'; location.hash = 'desafios'; H.toast(x?.siguiente ? `Podio publicado. Empieza el de ${x.siguiente}` : 'Podio publicado'); },
};
// Una foto que ya no está se cambia por la cara de India.
document.addEventListener('error', (e) => { const i = e.target; if (i.tagName === 'IMG' && i.closest('.fila, .pod') && !i.src.endsWith('india-cara.webp')) i.src = CARA; }, true);
let ocupado = false;
export async function toca(b) { // Devuelve true si el botón era de aquí.
    const x = b.dataset; if (x.ir) { abre = null; if (ocupado) return true; ocupado = true; try { await busca(x.ir); } catch (e) { console.error('[desafíos]', e); H.toast('No se ha podido abrir. Inténtalo de nuevo.'); return true; } finally { ocupado = false; } location.hash = `desafio-${x.ir}`; return true; } if (x.seg) { seg = x.seg; abre = null; H.repinta(); return true; }
    if (x.n) { const e = elegir()[0], f = [...activos(), ...hechos()].find(faltan); if (x.n === 'elegir' && e) location.hash = `desafio-${e.id}`; else if (x.n === 'revisar' && f) location.hash = `desafio-${f.id}`; else { seg = x.n === 'espera' || (x.n === 'revisar' && pend()) ? 'espera' : 'marcha'; H.repinta(); } return true; }
    if (!x.a) return false; if (ocupado) return true; ocupado = true; b.disabled = true;
    try { const [d, v] = x.id ? deVideo(x.id) : [actual()], q = await ACC[x.a](d, v); if (q === 'queda') { b.disabled = false; return true; } if (!q) abre = null; H.repinta(); if (x.a === 'sube' || x.a === 'baja') (document.querySelector(`.rank [data-a=${x.a}][data-id="${x.id}"]:not([hidden])`) || document.querySelector(`.rank [data-id="${x.id}"]:not([hidden])`))?.focus({ preventScroll: true }); if (abre) document.querySelector('.caja input')?.focus({ preventScroll: true }); }
    catch (e) { console.error('[desafíos]', e); H.toast(e?.code === 'P0001' ? e.message : 'No se ha podido. Inténtalo de nuevo.'); b.disabled = false; }
    finally { ocupado = false; } return true;
}
