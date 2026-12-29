// =====================================================================
// charla.js — La charla de la semana con India (29/12/2026, idea de Charly).
//
// En vez de marcar cada paseo y cada comida, una vez por semana India pregunta
// por los cambios de rutina: una pregunta por mensaje, un toque por respuesta.
//   · Pasa dentro del chat de India, como un mensaje más (Charly, 29/12).
//   · India trae la zapatilla desde la víspera de la clase hasta que contestan o empieza la
//     clase. Sin clase en los siete días siguientes, el domingo y el lunes. Fuera de ahí no se abre.
//   · Habla de los últimos siete días. Se guarda en charlas_semana, una por perro y día.
// Si esa tabla no responde, la charla no se ofrece y el resto de la app sigue igual.
// =====================================================================
import { supabase } from './supabase.js?v=t2e';
const App = () => window.PdliApp, DIA = 864e5;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = (d) => d.toLocaleDateString('sv'), masDias = (f, n) => iso(new Date(+new Date(f + 'T12:00') + n * DIA)), entre = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / DIA);

// [clave, texto, días, lo que contesta India]
const OPC = [['casi', 'Casi todos los días', 6, '¡Genial!'], ['algunos', 'Algunos días', 4, '¡Muy bien!'], ['pocas', 'Pocas veces', 2, 'Vale, queda apuntado.'], ['nada', 'Esta semana no', 0, 'Gracias por contármelo.']];
// Lo que se usa solo cuando hace falta (Charly, 26/12: el contra condicionamiento, si el perro ladra).
// Se pregunta cuántas veces y no se puntúa: que no haya hecho falta también es buena noticia.
const OPU = [['u0', 'No ha hecho falta', 0, '¡Qué bien!'], ['u1', '1 o 2 veces', 2, 'Vale, queda apuntado.'], ['u3', 'De 3 a 5 veces', 5, 'Vale, queda apuntado.'], ['u6', 'Más de 5 veces', 6, 'Gracias por contármelo.']];
// Lo que tiene un mínimo de días (Charly, 26/12: juguete y masticables, una vez al día).
const OPN = [['d0', 'Esta semana no', 0], ['d2', '1 o 2 días', 2], ['d4', '3 o 4 días', 4], ['d6', '5 o 6 días', 6], ['d7', 'Todos los días', 7]];
const TODAS = [...OPC, ...OPU, ...OPN], TXT = Object.fromEntries(TODAS.map((o) => [o[0], o[1]]));
const PREG = {
    'Buscar su comida diaria': (n) => `¿Ha buscado ${n} su comida esta semana?`,
    'Resuelve el juguete': (n) => `¿Cuántos días ha tenido ${n} su juguete relleno esta semana?`,
    'Masticables': (n) => `¿Cuántos días le habéis dado a ${n} algo para masticar esta semana?`,
    'Paseos en semilibertad': () => '¿Habéis dado paseos en semilibertad?',
    'Paseo tranquilo': () => '¿Habéis dado el paseo tranquilo?',
    'Pequeñas renuncias cotidianas': () => '¿Habéis practicado las pequeñas renuncias?',
};
const nomEj = (f) => f.ejercicios?.nombre || '', prog = (f) => App().progreso.get(f.id) || {};
const esUso = (f) => window.PdliEntreno.usos().includes(f);
// El objetivo que tenga puesto ese perro manda; si no tiene, una vez al día.
const meta = (f) => (['Resuelve el juguete', 'Masticables'].includes(nomEj(f)) ? Math.min(7, Number(prog(f).min_semanal) || 7) : 0);
const textoMeta = (m) => (m >= 7 ? 'todos los días' : m === 1 ? 'un día por semana' : `${m} días por semana`);
// Lo que contesta India cuando hay un objetivo: qué se busca, dicho entero, y sin reñir (Charly, 29/12).
const IDEAL = { 'Resuelve el juguete': 'tenga su juguete relleno', 'Masticables': 'tenga algo para masticar' };
function ecoMeta(n, m, d, perro) {
    if (d >= m) return `¡Genial! ${m >= 7 ? 'Todos los días es justo lo ideal' : 'Habéis llegado a lo ideal'}.`;
    const ideal = `Lo ideal es que ${perro} ${IDEAL[n]} ${m >= 7 ? '' : 'al menos '}${textoMeta(m)}.`;
    if (!d) return `Gracias por contármelo, hay semanas complicadas. ${ideal} Intentadlo la semana que viene.`;
    return d >= 5 ? `¡Muy bien, casi todos los días! ${ideal} Ya os falta muy poco.` : `¡Bien, ya es un comienzo! ${ideal} Intentad que sea algún día más la semana que viene.`;
}
const ops = (f) => (esUso(f) ? OPU : meta(f) ? OPN : OPC);
// El "No en 3 pasos" no es una rutina: se usa cuando pasa algo, así que no se pregunta.
const lista = () => { const E = window.PdliEntreno; return E?.habitos ? E.habitos().filter((f) => nomEj(f) !== 'No en 3 pasos').concat(E.masticables(), E.usos()) : []; };
const perroId = () => App().state.perroSeleccionadoId;
const nom = () => (App().state.perros.find((p) => p.id === perroId())?.nombre || 'tu perro').split(' ')[0];
const activo = () => App().state.cliente?.estado === 'activo';

// Las últimas charlas de cada perro, de la más nueva a la más vieja. null = no se han podido leer.
const memo = new Map();
async function carga(id = perroId(), fuerza = false) {
    if (!id) return null;
    const m = memo.get(id); if (m && !fuerza && Date.now() - m.t < 3e5) return m.p;
    const p = (async () => {
        try {
            const { data, error } = await supabase.from('charlas_semana').select('fecha, motivo, respuestas').eq('perro_id', id).order('fecha', { ascending: false }).limit(4);
            if (error) throw error;
            return data || [];
        } catch (e) { console.warn('[charla] sin respuestas:', e?.message || e); return null; }
    })();
    memo.set(id, { t: Date.now(), p }); const v = await p; const n = memo.get(id); if (n?.p === p) n.v = v; return v;
}
const guardadas = () => memo.get(perroId())?.v ?? null;
const reciente = () => { const u = guardadas()?.[0]; return !!u && entre(u.fecha, iso(new Date())) < 5; }; // entre dos clases hay cinco días como poco

// 'hoy' y 'clase' (mañana) miran las clases confirmadas; 'semana', el domingo y el lunes si no hay ninguna cerca.
let hechaPrueba = false;
function cuando(ahora = new Date()) {
    if (perroId() === 'dffad0ee-98da-415f-a7d0-a828c7d4ef26') return hechaPrueba || !guardadas() ? null : 'clase';
    if (!activo() || !guardadas() || reciente()) return null;
    const hoy = iso(ahora), hora = ahora.toTimeString().slice(0, 5);
    const C = (App().state.citas || []).filter((c) => c.estado === 'confirmada' && c.fecha), es = (f) => C.some((c) => c.fecha === f);
    if (C.some((c) => c.fecha === hoy && String(c.hora || '').slice(0, 5) > hora)) return 'hoy';
    if (es(masDias(hoy, 1))) return 'clase';
    const dom = { 0: hoy, 1: masDias(hoy, -1) }[ahora.getDay()]; if (!dom) return null;
    return C.some((c) => c.fecha >= dom && c.fecha <= masDias(dom, 7)) ? null : 'semana';
}
const toca = (ahora) => (lista().length ? cuando(ahora) : null);
function aviso() {
    const t = toca(); if (!t) return false;
    return App().ofreceAviso({ id: 'charla', fijo: true, texto: '', ctaAccion: () => abrir(t) });
}

// ── La conversación ──
// S: la charla en curso. Lo que se pregunta se fija al empezar: la rutina se puede repintar entre medias.
// Si cierran el chat a medias, al volver a tocar a India sigue por donde iba.
let S = null;
const ui = () => App().chatIndia, espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function dice(texto, ms = 800) {
    const yo = S; ui().escribe(); await espera(ms); ui().calla();
    if (S !== yo) return false; ui().pinta('assistant', texto); return true;
}
function botones(L) {
    ui().botones(L.map(([texto, fn]) => [texto, () => { ui().botones(null); fn(); }]));
}
// Lo que India comenta va en su mensaje y la pregunta siguiente, en otro.
async function pregunta(antes = '') {
    const f = S.L[S.i]; S.espera = false;
    if (antes && !await dice(antes, 600)) return;
    if (!await dice(f.texto)) return;
    ofrece();
}
function ofrece() { S.espera = true; botones(S.L[S.i].ops.map((o) => [o[1], () => contesta(o)])); }
function contesta(o) {
    if (!S?.espera) return;
    const f = S.L[S.i], m = f.meta; S.espera = false; S.r[S.i] = o[0]; S.i += 1;
    ui().pinta('user', o[1]);
    const eco = m ? ecoMeta(f.nombre, m, o[2], S.nom) : o[3];
    if (S.i < S.L.length) pregunta(eco); else fin(eco);
}
async function guarda() {
    const respuestas = S.L.map((f, i) => ({ ejercicio_id: f.id, nombre: f.nombre, tipo: f.uso ? 'uso' : f.meta ? 'dias' : 'habito', ...(f.meta ? { objetivo: f.meta } : {}), r: S.r[i] }));
    const { error } = await supabase.from('charlas_semana').upsert({ perro_id: S.perro, fecha: S.fecha, motivo: S.t === 'semana' ? 'semana' : 'clase', respuestas }, { onConflict: 'perro_id,fecha' });
    if (error) throw error;
    await carga(S.perro, true);
}
async function fin(eco = '') {
    const yo = S; ui().escribe(); let bien = true;
    try { await Promise.all([guarda(), espera(800)]); } catch (e) { bien = false; console.error('[charla]', e); }
    ui().calla(); if (S !== yo) return;
    if (eco) { ui().pinta('assistant', eco); if (bien) { ui().escribe(); await espera(700); ui().calla(); if (S !== yo) return; } }
    if (!bien) {
        ui().pinta('assistant', 'No he podido guardarlo. Comprueba tu conexión: tus respuestas siguen aquí.');
        return botones([['Volver a intentarlo', () => fin()]]);
    }
    S = null;
    ui().pinta('assistant', `Eso es todo, ¡gracias! ${{ hoy: 'El equipo podrá verlo antes de la clase de hoy.', clase: 'El equipo podrá verlo antes de la clase de mañana.' }[yo.t] || 'El equipo podrá verlo para la próxima clase.'} También lo tenéis en «Mi progreso».`);
    botones([['Me he equivocado, repetir', () => { S = { ...yo, i: 0, r: [], espera: false }; pregunta('Sin problema, empezamos otra vez. Lo que ya me habéis contado sigue guardado: se cambia solo cuando lleguemos al final.'); }]]);
    hechaPrueba = true; App().avisoHecho(); progreso();
}
function empieza(t, perro) {
    const L = lista().map((f) => {
        const n = nomEj(f), uso = esUso(f);
        return { id: f.ejercicio_id, nombre: n, uso, meta: uso ? 0 : meta(f), ops: ops(f), texto: uso ? `«${n}»: ¿habéis tenido que usarlo esta semana?` : (PREG[n] || (() => `¿Habéis hecho «${n}» esta semana?`))(nom()) };
    });
    S = { t, perro, nom: nom(), L, i: 0, r: [], fecha: iso(new Date()), espera: false };
}
async function abrir(t) {
    const id = perroId(); await App().chatIndia.abre();
    if (S && S.perro === id) return; // a medias: la pregunta y sus respuestas siguen en pantalla
    ui().botones(null); empieza(t, id); const yo = S;
    // Otra persona de la familia puede haberla contestado hace un momento.
    await carga(id, true); if (S !== yo) return;
    if (!cuando()) { S = null; ui().pinta('assistant', 'Ya me habéis contado la semana, ¡gracias!'); return App().avisoHecho(); }
    const n = S.L.length, hola = App().tutor() ? `¡Hola, ${App().tutor()}!` : '¡Hola!';
    if (await dice(`${hola} ${{ clase: 'Mañana tenéis clase. ', hoy: 'Hoy tenéis clase. ' }[t] || ''}¿Me contáis cómo ha ido la semana de ${nom()}? ${n === 1 ? 'Es una pregunta' : `Son ${n} preguntas`} y se contesta con un toque.`)) pregunta();
}
// Si escriben en lugar de tocar. true = era la respuesta. Lo demás sigue su camino: lo contesta
// India como siempre y después se repite la pregunta (sigue).
function escrito(t) {
    if (!S?.espera) return false;
    const llano = (x) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w?\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const x = llano(t), O = S.L[S.i].ops, corto = x.split(' ').length <= 5 && !/[?¿]/.test(t);
    let o = O.find((y) => llano(y[1]) === x);
    if (!o && corto) {
        const n = /^(?:(?:casi )?todos(?: los dias)?|siempre)$/.test(x) ? 7 : /^(?:no|nada|nunca|ningun[oa]?(?: dia| vez)?)$/.test(x) ? 0 : /^(\d+)(?: (?:dias?|veces|vez))?$/.exec(x)?.[1];
        if (n !== undefined) o = Number(n) === 0 ? O.find((y) => y[2] === 0) : [...O].filter((y) => y[2] > 0).sort((a, b) => a[2] - b[2]).find((y) => y[2] >= Number(n)) || O.reduce((a, b) => (b[2] > a[2] ? b : a));
    }
    if (o) { ui().botones(null); contesta(o); return true; }
    if (!corto) return false;
    ui().botones(null); ui().pinta('user', t); S.espera = false;
    dice('Para apuntarlo bien, toca la respuesta que más se acerque.', 600).then((si) => { if (si) ofrece(); });
    return true;
}
const enCurso = () => (S?.espera && S.perro === perroId() ? S.L[S.i].texto : null);
function sigue() { if (enCurso()) pregunta('Seguimos.'); }

// ── Mi progreso ── las cuatro últimas charlas de cada cambio de rutina (Charly, 26/12: en los gráficos, no en el podio).
const ALTO = { casi: 46, algunos: 29, pocas: 14, nada: 3, u0: 3, u1: 14, u3: 29, u6: 46, d0: 3, d2: 14, d4: 27, d6: 38, d7: 46 };
const COLOR = { casi: '--st-verde', algunos: '--st-ambar', pocas: '--st-rojo', nada: '--st-rojo' };
const dia = (f) => new Date(f + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
async function progreso() {
    const T = ['habitos', 'usos'].map((k) => document.getElementById('st-card-' + k)); if (T.some((x) => !x)) return;
    const id = perroId(), H = await carga(id); if (id !== perroId()) return;
    const L = lista(); if (!H?.length || !L.length) return T.forEach((x) => { x.hidden = true; });
    const C = [...H].reverse(), num = (v) => Number(v[1]);
    const una = (f) => {
        const m = meta(f), u = esUso(f), V = C.map((c) => { const r = (Array.isArray(c.respuestas) ? c.respuestas : []).find((x) => x.ejercicio_id === f.ejercicio_id)?.r; return ops(f).some((o) => o[0] === r) ? r : null; });
        const ult = V.at(-1), bien = ult && num(ult) >= m, pie = !ult ? 'Sin contestar' : m ? `${TXT[ult]} · ${bien ? 'justo lo ideal' : `lo ideal: ${textoMeta(m)}`}` : TXT[ult];
        const color = (v) => (u ? '--st-2' : m ? (num(v) >= m ? '--st-verde' : num(v) ? '--st-ambar' : '--st-rojo') : COLOR[v]);
        return `<div class="st-hb"><b>${esc(nomEj(f))}</b><span>${pie}</span><div${m ? ` class="st-hb--m" style="--m:${Math.round(m * 46 / 7)}px"` : ''} role="img" aria-label="${m ? `Lo ideal: ${textoMeta(m)}. ` : ''}${V.map((v, i) => `${dia(C[i].fecha)}: ${v ? TXT[v] : 'sin contestar'}`).join('. ')}">${V.map((v, i) => `<i><em style="height:${v ? ALTO[v] : 0}px;background:${v ? `var(${color(v)})` : 'none'}"></em><small>${dia(C[i].fecha)}</small></i>`).join('')}</div></div>`;
    };
    const pon = (k, F) => { document.getElementById('st-card-' + k).hidden = !F.length; document.getElementById(`st-${k}-cuerpo`).innerHTML = F.map(una).join(''); };
    const usos = L.filter(esUso), hab = L.filter((f) => !esUso(f));
    document.getElementById('st-habitos-sub').textContent = `Lo que le contasteis a India, semana a semana.${hab.some(meta) ? ' La línea de puntos marca lo ideal.' : ''}`;
    pon('habitos', hab); pon('usos', usos);
}
window.PdliCharla = { carga, aviso, progreso, cuando, toca, escrito, enCurso, sigue };
