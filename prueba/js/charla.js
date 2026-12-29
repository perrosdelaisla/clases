// =====================================================================
// charla.js — La charla de la semana con India (29/12/2026, idea de Charly).
//
// En vez de marcar cada paseo y cada comida, una vez por semana India pregunta
// por los cambios de rutina: una pregunta por pantalla, un toque por respuesta.
//   · Sale la víspera de la clase. Sin clase en los siete días siguientes, el domingo.
//   · Si no contestan, se ofrece un día más y nada más.
//   · Habla de los últimos siete días. Se guarda en charlas_semana, una por perro y día.
// Si esa tabla no responde, la charla no se ofrece y el resto de la app sigue igual.
// =====================================================================
import { supabase } from './supabase.js?v=t2a';
import './india.js?v=t2a';
const App = () => window.PdliApp, DIA = 864e5;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = (d) => d.toLocaleDateString('sv'), masDias = (f, n) => iso(new Date(+new Date(f + 'T12:00') + n * DIA)), entre = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / DIA);

// [clave, texto, días que pinta, gesto de India, lo que contesta]
const OPC = [['casi', 'Casi todos los días', 6, 'encantada', '¡Genial!'], ['algunos', 'Algunos días', 4, 'risa', '¡Muy bien!'], ['pocas', 'Pocas veces', 2, 'guino', 'Anotado.'], ['nada', 'Esta semana no', 0, 'escucha', 'Gracias por contármelo.']];
// Lo que se usa solo cuando hace falta (Charly, 26/12: el contra condicionamiento, si el perro ladra).
// Se pregunta cuántas veces y no se puntúa: que no haya hecho falta también es buena noticia.
const OPU = [['u0', 'No ha hecho falta', 0, 'encantada', '¡Qué bien!'], ['u1', '1 o 2 veces', 0, 'risa', 'Anotado.'], ['u3', 'De 3 a 5 veces', 0, 'risa', 'Anotado.'], ['u6', 'Más de 5 veces', 0, 'escucha', 'Gracias por contármelo.']];
// Lo que tiene un mínimo de días (Charly, 26/12: juguete y masticables, una vez al día).
const OPN = [['d0', 'Esta semana no', 0, 'escucha'], ['d2', '1 o 2 días', 2, 'risa'], ['d4', '3 o 4 días', 4, 'risa'], ['d6', '5 o 6 días', 6, 'risa'], ['d7', 'Todos los días', 7, 'encantada']];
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
const textoMeta = (m) => (m >= 7 ? 'una vez al día' : m === 1 ? 'un día por semana' : `${m} días por semana`);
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
const reciente = () => { const u = guardadas()?.[0]; return !!u && entre(u.fecha, iso(new Date())) < 6; };

// 'hoy' y 'clase' (mañana) miran las clases confirmadas; 'semana', el domingo y el lunes si no hay ninguna cerca.
function cuando(ahora = new Date()) {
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
    const cola = `¿Me contáis cómo ha ido la semana de ${nom()}?`;
    // Con el día en el nombre: si la abren y no contestan, al día siguiente se ofrece una vez más.
    return App().ofreceAviso({ id: `charla_${perroId()}_${iso(new Date())}`, unBoton: true, texto: t === 'clase' ? `Mañana tenéis clase. ${cola}` : t === 'hoy' ? `Hoy tenéis clase. ${cola}` : cola, ctaLabel: 'Contárselo a India', ctaAccion: () => abrir(t) });
}

let S = null, raiz = null, antes = null;
const puntos = (n) => `<span class="ch-p" aria-hidden="true">${Array.from({ length: 7 }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
const X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
function pinta(html) { raiz.innerHTML = `<div class="eg-in ch">${html}</div>`; raiz.querySelector('.eg-foco')?.focus({ preventScroll: true }); }
const cima = (v) => `<div class="eg-top"><button type="button" class="eg-x" data-ch="salir" aria-label="Cerrar">${X}</button><div class="eg-barra" role="progressbar" aria-label="Preguntas contestadas" aria-valuemin="0" aria-valuemax="${S.L.length}" aria-valuenow="${v}"><i style="--v:${v / S.L.length}"></i></div></div>`;
function pregunta() {
    const f = S.L[S.i], n = nomEj(f), u = esUso(f), m = meta(f), van = Number((u ? prog(f).count_usos_semana : prog(f).count_semana) ?? 0);
    pinta(`${cima(S.i)}<div class="ch-cara"><pdli-india solo animo="habla"></pdli-india></div><div class="ch-globo"><small>${esc(n)}</small><p class="eg-foco" tabindex="-1">${u ? '¿Habéis tenido que usarlo esta semana? ¿Cuántas veces?' : esc((PREG[n] || (() => `¿Habéis hecho «${n}» esta semana?`))(nom()))}</p>${m ? `<small>El objetivo: ${textoMeta(m)}.</small>` : ''}${van ? `<small>Desde el lunes habéis anotado ${van} ${van === 1 ? 'vez' : 'veces'} en la app.</small>` : ''}</div>
        <div class="ch-op">${ops(f).map((o) => `<button type="button" data-ch="op" data-v="${o[0]}">${u || m ? '' : puntos(o[2])}<b>${o[1]}</b></button>`).join('')}</div>`);
    const mia = raiz.querySelector('pdli-india'); setTimeout(() => { if (mia.getAttribute('animo') === 'habla') mia.setAttribute('animo', 'escucha'); }, 1300);
}
async function guarda() {
    const respuestas = S.L.map((f, i) => ({ ejercicio_id: f.ejercicio_id, nombre: nomEj(f), tipo: esUso(f) ? 'uso' : meta(f) ? 'dias' : 'habito', ...(meta(f) ? { objetivo: meta(f) } : {}), r: S.r[i] }));
    const { error } = await supabase.from('charlas_semana').upsert({ perro_id: S.perro, fecha: S.fecha, motivo: S.t === 'semana' ? 'semana' : 'clase', respuestas }, { onConflict: 'perro_id,fecha' });
    if (error) throw error;
    await carga(S.perro, true);
}
async function fin() {
    pinta(`${cima(S.i)}<div class="ch-cara ch-cara--g"><pdli-india solo animo="escucha"></pdli-india></div><div class="ch-fin"><p class="eg-foco" tabindex="-1" role="status">Guardando…</p></div>`);
    S.ocupada = true; let bien = true;
    try { await guarda(); } catch (e) { bien = false; console.error('[charla]', e); }
    S.ocupada = false; if (!raiz) return;
    if (!bien) return pinta(`${cima(S.i)}<div class="ch-cara ch-cara--g"><pdli-india solo animo="preocupada"></pdli-india></div><div class="ch-fin"><p class="eg-foco" tabindex="-1">No se ha podido guardar. Comprueba tu conexión: tus respuestas siguen aquí.</p></div><div class="eg-pie"><button type="button" class="eg-btn" data-ch="otra">Volver a intentarlo</button></div>`);
    S.hecho = true;
    pinta(`<div class="ch-cara ch-cara--g"><pdli-india solo animo="encantada"></pdli-india></div><div class="ch-fin"><h2 class="eg-foco" tabindex="-1">¡Gracias!</h2><p>${{ hoy: 'El equipo podrá verlo antes de la clase de hoy.', clase: 'El equipo podrá verlo antes de la clase de mañana.' }[S.t] || 'El equipo podrá verlo para la próxima clase.'} Lo tenéis en «Mi progreso».</p></div>
        <ul class="eg-res">${S.L.map((f, i) => `<li><span>${esc(nomEj(f))}</span><span class="ch-r">${TXT[S.r[i]]}</span></li>`).join('')}</ul>
        <div class="eg-pie"><button type="button" class="eg-btn" data-ch="salir">Terminar</button></div>`);
}
async function toque(e) {
    const b = e.target.closest('[data-ch]'); if (!b || S.ocupada) return;
    if (b.dataset.ch === 'salir') return cerrar();
    if (b.dataset.ch === 'otra') return fin();
    S.ocupada = true; const f = S.L[S.i], m = meta(f), o = TODAS.find((x) => x[0] === b.dataset.v), yo = raiz; S.r[S.i] = o[0]; b.classList.add('on');
    raiz.querySelector('pdli-india').setAttribute('animo', o[3]);
    raiz.querySelector('.ch-globo p').textContent = m && !esUso(f) ? (o[2] >= m ? '¡Objetivo cumplido!' : `El objetivo es ${textoMeta(m)}. ¡A por ello la semana que viene!`) : o[4];
    raiz.querySelectorAll('.ch-globo small').forEach((x) => { x.textContent = ''; });
    await new Promise((ok) => setTimeout(ok, m ? 1700 : 1000)); if (raiz !== yo) return; S.ocupada = false;
    S.i += 1; if (S.i < S.L.length) pregunta(); else fin();
}
function abrir(t = 'semana') {
    const L = lista(); if (!L.length || raiz) return; App().cierraAviso(); antes = document.activeElement;
    S = { t, L, i: 0, r: [], perro: perroId(), fecha: iso(new Date()) }; raiz = document.createElement('div'); raiz.id = 'eg'; raiz.setAttribute('role', 'dialog'); raiz.setAttribute('aria-modal', 'true'); raiz.setAttribute('aria-label', 'La semana, con India');
    raiz.addEventListener('click', toque); raiz.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !S.ocupada) cerrar(); });
    document.getElementById('screen-app').append(raiz); document.body.style.overflow = 'hidden'; pregunta();
}
function cerrar() {
    raiz?.remove(); raiz = null; document.body.style.overflow = ''; if (S?.hecho) progreso();
    if (antes?.isConnected) antes.focus({ preventScroll: true });
}

// ── Mi progreso ── las cuatro últimas charlas de cada cambio de rutina (Charly, 26/12: en los gráficos, no en el podio).
const ALTO = { casi: 46, algunos: 29, pocas: 14, nada: 3, u0: 3, u1: 14, u3: 29, u6: 46, d0: 3, d2: 14, d4: 27, d6: 38, d7: 46 };
const COLOR = { casi: '--st-verde', algunos: '--st-ambar', pocas: '--st-rojo', nada: '--st-rojo' };
const dia = (f) => new Date(f + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
async function progreso() {
    const T = ['habitos', 'usos'].map((k) => document.getElementById('st-card-' + k)); if (T.some((x) => !x)) return;
    const id = perroId(), H = await carga(id); if (id !== perroId()) return;
    const L = lista(); if (!H || !L.length || (!activo() && !H.length)) return T.forEach((x) => { x.hidden = true; });
    const C = [...H].reverse(), num = (v) => Number(v[1]);
    const una = (f) => {
        const m = meta(f), u = esUso(f), V = C.map((c) => { const r = (Array.isArray(c.respuestas) ? c.respuestas : []).find((x) => x.ejercicio_id === f.ejercicio_id)?.r; return ops(f).some((o) => o[0] === r) ? r : null; });
        const ult = V.at(-1), bien = ult && num(ult) >= m, pie = !ult ? 'Sin contestar' : m ? `${TXT[ult]} · ${bien ? 'objetivo cumplido' : `el objetivo es ${textoMeta(m)}`}` : TXT[ult];
        const color = (v) => (u ? '--st-2' : m ? (num(v) >= m ? '--st-verde' : num(v) ? '--st-ambar' : '--st-rojo') : COLOR[v]);
        return `<div class="st-hb"><b>${esc(nomEj(f))}</b><span>${C.length ? pie : ''}</span>${C.length ? `<div${m ? ` class="st-hb--m" style="--m:${Math.round(m * 46 / 7)}px"` : ''} role="img" aria-label="${m ? `Objetivo: ${textoMeta(m)}. ` : ''}${V.map((v, i) => `${dia(C[i].fecha)}: ${v ? TXT[v] : 'sin contestar'}`).join('. ')}">${V.map((v, i) => `<i><em style="height:${v ? ALTO[v] : 0}px;background:${v ? `var(${color(v)})` : 'none'}"></em><small>${dia(C[i].fecha)}</small></i>`).join('')}</div>` : ''}</div>`;
    };
    const pon = (k, F) => { document.getElementById('st-card-' + k).hidden = !F.length; document.getElementById(`st-${k}-cuerpo`).innerHTML = F.map(una).join(''); };
    const usos = L.filter(esUso), hab = L.filter((f) => !esUso(f)), puede = activo() && !reciente(), F = hab.length ? 'habitos' : 'usos';
    document.getElementById('st-habitos-sub').textContent = !C.length ? 'Una vez por semana, India os pregunta cómo ha ido. Aquí veréis vuestras respuestas.' : `Lo que le contasteis a India, semana a semana.${hab.some(meta) ? ' La línea de puntos es el objetivo.' : ''}`;
    pon('habitos', hab); pon('usos', usos);
    if (puede) { const b = document.createElement('button'); b.type = 'button'; b.className = 'eg-btn ch-cta'; b.textContent = 'Contar cómo ha ido la semana'; b.onclick = () => abrir(toca() || 'semana'); document.getElementById(`st-${F}-cuerpo`).append(b); }
}
window.PdliCharla = { carga, aviso, abrir, progreso, cuando, toca };
