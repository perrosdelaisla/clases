// =====================================================================
// entreno.js — Entrenamiento guiado con India (29/12/2026).
//
// Se apoya en lo que ya existe en app.js (window.PdliApp): rutina asignada,
// progreso de la semana y el mismo registro que hace la huella. No guarda
// nada nuevo: un ejercicio hecho aquí es un registro igual a los de siempre.
//
// Dos caminos:
//   1) Vamos a entrenar  → ejercicio por ejercicio, con India.
//   2) Ya hemos entrenado → una lista, se marca lo hecho y listo.
// =====================================================================
import { supabase } from './supabase.js?v=t2h';
import { indiaHTML, PIEZAS } from './india.js?v=t2h';
const animo = (a, texto) => { raiz?.querySelector('[data-india] pdli-india')?.setAttribute('animo', a); const g = raiz?.querySelector('[data-globo], .eg-globo p'); if (g && texto) g.textContent = texto; };
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
import { mueve, celebra, presentacion as corre, DURA } from './corre.js?v=t2h';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const App = () => window.PdliApp;
const CARAS = ['😟', '🙁', '😐', '🙂', '😄'];
const OK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
let S = null, raiz = null, volverFoco = null;

const perro = () => App().state.perros.find((p) => p.id === App().state.perroSeleccionadoId);
const nombrePerro = () => (perro()?.nombre || 'tu perro').split(' ')[0];
const prog = (id) => App().progreso.get(id) || {};
const cat = (f) => f.ejercicios?.categoria || 'ejercicio';
const vigentes = () => {
    const filas = App().state.rutinaFilas || [];
    const superados = new Set(filas.map((f) => f.progresa_de).filter(Boolean));
    return filas.filter((f) => !superados.has(f.id));
};
// Lo que se entrena: ejercicios y tareas de práctica. Las escaleras se quedan
// fuera: cada paso lo decide el tutor en su propia tarjeta.
const entrenables = () => vigentes().filter((f) => !f.ejercicios?.es_escalera && prog(f.id).se_entrena !== false
    && (cat(f) === 'ejercicio' || (cat(f) === 'tarea' && (prog(f.id).tipo_tarea || 'practica') === 'practica')));
// Lo que pregunta la charla de la semana (js/charla.js).
const habitos = () => vigentes().filter((f) => cat(f) === 'cambio_rutina' && prog(f.id).se_entrena !== false);
// Se usa cuando hace falta: sin objetivo. Contra condicionamiento y Espacio de calma lo son siempre (Charly, 26/12).
const CUANDO_HACE_FALTA = ['Contra condicionamiento de estímulos externos', 'Espacio de calma'];
const usos = () => vigentes().filter((f) => cat(f) === 'tarea' && prog(f.id).se_usa && (prog(f.id).se_entrena === false || CUANDO_HACE_FALTA.includes(f.ejercicios?.nombre)));
// Solo se pregunta si ya los tienen en casa.
const masticables = () => vigentes().filter((f) => f.ejercicios?.nombre === 'Masticables' && prog(f.id).estado_cliente === 'tiene');
const topado = (f) => App().topeHoy(prog(f.id));
const cumplido = (f) => { const p = prog(f.id); return p.min_semanal > 0 && Number(p.count_semana) >= Number(p.min_semanal); };

function chips(f) {
    const c = [];
    if (f.reps_sugeridas_min != null) {
        const a = Number(f.reps_sugeridas_min), b = f.reps_sugeridas_max != null ? Number(f.reps_sugeridas_max) : a;
        c.push(a === b ? `${a} ${a === 1 ? 'repetición' : 'repeticiones'}` : `De ${a} a ${b} repeticiones`);
    }
    if (f.objetivo_seg != null) c.push(`Objetivo: ${App().fmtSeg(f.objetivo_seg)}`);
    if (f.objetivo_distancia != null) c.push(`Objetivo: ${f.objetivo_distancia} pasos`);
    if (f.valor_comida_nombre) c.push(`Comida: ${f.valor_comida_nombre}`);
    if (f.dificultad != null) c.push(`Dificultad: ${f.dificultad}`);
    return c;
}
const pestana = (f) => { const p = App().pestana(f); return `<span class="eg-tab" style="--tab:${p.color}">${esc(p.nombre)}</span>`; };
const puntos = (f) => {
    const p = prog(f.id), n = Number(p.min_semanal) || 0; if (!n) return '';
    const h = Math.min(Number(p.count_semana) || 0, n);
    return `<span class="eg-puntos" role="img" aria-label="${h} de ${n} esta semana">${Array.from({ length: n }, (_, i) => `<i class="${i < h ? 'on' : ''}"></i>`).join('')}</span>`;
};

// Una carpeta por protocolo: los ejercicios que lo comparten van juntos.
function carpetas(filas, fila) {
    const M = new Map();
    filas.forEach((f) => { const p = App().pestana(f); if (!M.has(p.nombre)) M.set(p.nombre, { p, L: [] }); M.get(p.nombre).L.push(f); });
    return [...M.values()].map(({ p, L }) => `<section class="eg-crp" style="--tab:${p.color}"><span class="eg-tab">${esc(p.nombre)}</span><ul class="eg-lista">${L.map(fila).join('')}</ul></section>`).join('');
}

// null: ya tenía el tope del día (lo apuntó otra persona desde su móvil).
async function guardar(f, trq) {
    if (await App().topeHoyEnBase(f.id)) return null;
    const perroId = App().state.perroSeleccionadoId;
    const practica_id = await App().practicaHoy(perroId);
    const { data, error } = await supabase.from('registros_ejercicio')
        .insert({ practica_id, ejercicio_asignado_id: f.id, datos_registro: { v: 2 }, tranquilidad: trq ?? null, nota: null })
        .select('id').single();
    if (error) throw error;
    return data.id;
}

// ── Pantallas ────────────────────────────────────────────────────────
function pinta(html, animo) {
    raiz.innerHTML = `<div class="eg-in" data-paso="${S.paso}">${html}</div>`;
    const sitio = $('[data-india]', raiz);
    if (sitio) sitio.innerHTML = indiaHTML(animo);
    $('.eg-foco', raiz)?.focus({ preventScroll: true });
}
const barra = () => {
    const n = S.cola.length, v = S.paso === 'fin' ? n : S.i;
    return `<div class="eg-top"><button type="button" class="eg-x" data-eg="salir" aria-label="Salir del entrenamiento"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        <div class="eg-barra" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${v}"><i style="--v:${n ? v / n : 0}"></i></div></div>`;
};
const dice = (t, sub = '') => `<div class="eg-escena"><div class="eg-india" data-india></div><div class="eg-globo"><p class="eg-foco" tabindex="-1">${t}</p>${sub ? `<small>${sub}</small>` : ''}</div></div>`;

function inicio() {
    S.paso = 'inicio';
    const E = entrenables(), n = S.sel.size;
    pinta(`<div class="eg-top"><button type="button" class="eg-x" data-eg="salir" aria-label="Cerrar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
        ${dice('¡Vamos a entrenar!', 'Quita lo que hoy no vayáis a hacer.')}
        ${carpetas(E, (f) => { const t = topado(f), on = S.sel.has(f.id);
            return `<li><button type="button" class="eg-fila${on ? ' on' : ''}" data-eg="alterna" data-id="${esc(f.id)}" aria-pressed="${on}" ${t ? 'disabled' : ''}>
                <span class="eg-caja">${OK}</span><span class="eg-fila__t"><b>${esc(f.ejercicios.nombre)}</b>${t ? '<small>Por hoy ya está</small>' : puntos(f)}</span></button></li>`; })}
        <div class="eg-pie"><button type="button" class="eg-btn" data-eg="empezar" ${n ? '' : 'disabled'}>${n ? `Empezar · ${n} ${n === 1 ? 'ejercicio' : 'ejercicios'}` : 'Elige al menos uno'}</button>
        <button type="button" class="eg-btn eg-btn--b" data-eg="marcar">Ya hemos entrenado</button></div>`, 'vamos');
}

// Presentación al empezar: India entra corriendo, salta, vuela con las orejas,
// cae, se sienta y saluda. Se quita sola o tocando la pantalla.
function presentacion() {
    const n = S.sel.size, v = document.createElement('div');
    v.className = 'pr'; v.setAttribute('role', 'button'); v.setAttribute('aria-label', 'Saltar la presentación'); v.tabIndex = 0;
    v.innerHTML = `<div class="pr-suelo"><p class="pr-t">¡Vamos allá!</p><p class="pr-s">${n} ${n === 1 ? 'ejercicio' : 'ejercicios'} para hoy</p></div><div class="pr-india"></div><span class="pr-guau">¡Guau!</span>`;
    raiz.append(v); v.focus({ preventScroll: true });
    let ido = false, reloj = 0;
    const irse = () => {
        if (ido) return; ido = true; clearTimeout(reloj);
        if (!raiz || !v.isConnected) return;
        inicio(); raiz.append(v); v.classList.add('fuera'); setTimeout(() => v.remove(), 420);
    };
    v.addEventListener('click', (e) => { e.stopPropagation(); irse(); });
    v.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); irse(); } });
    const listo = Promise.all(PIEZAS.map((k) => { const i = new Image(); i.src = `./img/ip-${k}.webp`; return i.decode().catch(() => {}); }));
    Promise.race([listo, new Promise((r) => setTimeout(r, 1200))]).then(() => {
        if (ido) return; v.classList.add('ya');
        mueve($('.pr-india', v), corre, { hasta: DURA, encuadre: (p, w, h) => { const g = h * .62, k = Math.min(Math.min(w, 480) / 1000 * .64, (g - 12) / 1760); p.encuadra(w, h, g, k); v.style.setProperty('--gx', `${w / 2 + 400 * k}px`); v.style.setProperty('--gy', `${g - 860 * k}px`); } });
        reloj = setTimeout(irse, DURA * 1000);
    });
}

function ejercicio() {
    const f = S.cola[S.i]; S.paso = 'ejercicio';
    const como = (f.ejercicios.como_se_hace || f.ejercicios.instrucciones || '').trim();
    const vid = App().videos(f.ejercicios.video_url)[0]; // el primero de la ficha es el más nuevo
    pinta(`${barra()}
        <div class="eg-carpeta" style="--tab:${App().pestana(f).color}">${pestana(f)}<div class="eg-carpeta__c">
            <h2 class="eg-foco" tabindex="-1">${esc(f.ejercicios.nombre)}</h2>
            <div class="eg-chips">${chips(f).map((c) => `<span>${esc(c)}</span>`).join('')}</div>
            ${f.nota_cliente ? `<p class="eg-nota">${esc(f.nota_cliente)}</p>` : ''}
            ${como ? `<details class="eg-como"><summary>Cómo se hace</summary><div>${esc(como).replace(/\n+/g, '<br><br>')}</div></details>` : ''}
            ${vid ? `<details class="eg-como eg-vid" data-yt="${vid}"><summary>Ver el vídeo</summary></details>` : ''}
        </div></div>
        <div class="eg-escena eg-escena--s"><div class="eg-india" data-india></div><div class="eg-globo"><p data-globo>${S.i === 0 ? 'Empezamos por este.' : 'Vamos con el siguiente.'}</p></div></div>
        <div class="eg-pie"><button type="button" class="eg-huella" data-eg="hecho" aria-label="Marcar como hecho">${App().huella}</button><p class="eg-huella__t" aria-hidden="true">Toca la huella cuando lo hayáis hecho</p>
        <button type="button" class="eg-btn eg-btn--b" data-eg="saltar">Hoy no</button></div>`, 'atenta');
    // El vídeo se pide a YouTube solo si lo abren, y al cerrarlo deja de sonar.
    $('.eg-vid', raiz)?.addEventListener('toggle', (e) => {
        const d = e.currentTarget; d.querySelector('.eg-yt')?.remove(); if (!d.open) return;
        d.insertAdjacentHTML('beforeend', `<div class="eg-yt"><iframe src="https://www.youtube-nocookie.com/embed/${d.dataset.yt}?playsinline=1&rel=0" title="Vídeo del ejercicio" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`);
    });
}

function cara() {
    S.paso = 'cara';
    pinta(`${barra()}${dice(`¿Cómo lo ha pasado ${esc(nombrePerro())}?`)}
        <div class="eg-caras">${CARAS.map((c, k) => `<button type="button" data-eg="cara" data-v="${k + 1}" aria-label="${k + 1} de 5">${c}</button>`).join('')}</div>
        <div class="eg-extremos"><span>Mal</span><span>Muy bien</span></div>
        <div class="eg-pie"><button type="button" class="eg-btn eg-btn--b" data-eg="cara" data-v="">No lo sé</button></div>`, 'piensa');
}

const hechoHoy = (f) => Number(prog(f.id).count_dia) || 0;
function marcar() {
    S.paso = 'marcar';
    const fila = (f) => { const t = topado(f), on = S.marca.has(f.id);
        return `<li><button type="button" class="eg-fila${on ? ' on' : ''}" data-eg="tilda" data-id="${esc(f.id)}" aria-pressed="${on}" ${t ? 'disabled' : ''}><span class="eg-caja">${OK}</span><span class="eg-fila__t"><b>${esc(f.ejercicios.nombre)}</b>${t ? '<small>Por hoy ya está</small>' : `${hechoHoy(f) ? '<small>Ya apuntado hoy</small>' : ''}${puntos(f)}`}</span></button></li>`; };
    const n = S.marca.size;
    pinta(`<div class="eg-top"><button type="button" class="eg-x" data-eg="atras" aria-label="Volver"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button></div>
        ${dice('¿Qué habéis hecho hoy?', 'Márcalo y listo.')}
        ${carpetas(entrenables(), fila)}
        <div class="eg-pie"><p class="eg-mini">¿Cómo ha estado ${esc(nombrePerro())}? <span>Opcional</span></p>
        <div class="eg-caras eg-caras--s">${CARAS.map((c, k) => `<button type="button" class="${S.trq === k + 1 ? 'on' : ''}" data-eg="trq" data-v="${k + 1}" aria-label="${k + 1} de 5" aria-pressed="${S.trq === k + 1}">${c}</button>`).join('')}</div>
        <button type="button" class="eg-btn" data-eg="guardar" ${n ? '' : 'disabled'}>${n ? `Guardar · ${n}` : 'Marca lo que hayáis hecho'}</button></div>`, 'hola');
}

// Lo marcado que ya estaba apuntado hoy: se pregunta antes de sumarlo otra vez.
function repite(L) {
    S.paso = 'repite';
    const uno = L.length === 1;
    pinta(`<div class="eg-top"><button type="button" class="eg-x" data-eg="marcar" aria-label="Volver"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button></div>
        ${dice(uno ? 'Este ya está apuntado hoy.' : 'Estos ya están apuntados hoy.', uno ? '¿Lo habéis vuelto a hacer?' : '¿Los habéis vuelto a hacer?')}
        <ul class="eg-res">${L.map((f) => `<li><span>${esc(f.ejercicios.nombre)}</span>${puntos(f)}</li>`).join('')}</ul>
        <div class="eg-pie"><button type="button" class="eg-btn" data-eg="otravez">Sí, apuntar otra vez</button><button type="button" class="eg-btn eg-btn--b" data-eg="noesta">No, dejarlo como está</button></div>`, 'piensa');
}
async function guardaMarcados() {
    for (const x of [...S.marca]) { const f = busca(x); const reg = await guardar(f, S.trq); S.marca.delete(x); if (reg) S.hechos.push({ f, trq: S.trq, reg, t: Date.now() }); } /* si falla a medias, al reintentar no se repite lo guardado */
    S.guiado = false; await fin();
}
// La base deja quitar lo propio durante diez minutos; el botón, un poco menos.
const sePuedeQuitar = () => S.hechos.length > 0 && S.hechos.every((h) => h.reg && Date.now() - h.t < 9 * 60000);
async function deshacer() {
    const ids = S.hechos.map((h) => h.reg);
    const { data, error } = await supabase.from('registros_ejercicio').delete().in('id', ids).select('id');
    if (error) throw error;
    const fuera = new Set((data || []).map((r) => r.id));
    S.hechos = S.hechos.filter((h) => !fuera.has(h.reg));
    await App().recarga();
    const quedan = S.hechos.length;
    S.paso = 'quitado';
    pinta(`<div class="eg-fin">${quedan ? dice('No se ha podido quitar todo.', 'Escribid al equipo y lo quitamos.') : dice('Listo, quitado.', 'Lo que habíais apuntado antes sigue igual.')}</div>
        <div class="eg-pie">${quedan ? '<button type="button" class="eg-btn eg-btn--b" data-eg="quitar-equipo">Escribir al equipo</button>' : ''}<button type="button" class="eg-btn" data-eg="salir">Terminar</button></div>`, quedan ? 'preocupada' : 'guino');
}

// Cuánto queda para completar la semana (solo lo que tiene objetivo semanal).
function cifras() {
    const L = entrenables().filter((f) => Number(prog(f.id).min_semanal) > 0), total = L.reduce((a, f) => a + Number(prog(f.id).min_semanal), 0), van = L.reduce((a, f) => a + Math.min(Number(prog(f.id).count_semana) || 0, Number(prog(f.id).min_semanal)), 0);
    return { total, van };
}
function semana() {
    const { total, van } = cifras(), faltan = total - van; if (!total) return '';
    return `<div class="eg-sem"><p>${faltan ? `Os ${faltan === 1 ? 'falta <b>1 ejercicio</b>' : `faltan <b>${faltan} ejercicios</b>`} para completar la semana` : '<b>¡Semana completa!</b> A partir de aquí, lo que os apetezca'}</p><div class="eg-barra" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${van}"><i style="--v:${van / total}"></i></div></div>`;
}

async function fin() {
    S.paso = 'fin';
    await App().recarga();
    const n = S.hechos.length, baja = S.hechos.some((h) => h.trq && h.trq <= 2);
    const nuevas = S.hechos.filter((h) => cumplido(h.f) && !S.antes.has(h.f.id));
    const t = !n ? 'Otro día será.' : baja ? 'Hoy ha costado un poco.' : nuevas.length ? '¡Objetivo de la semana!' : '¡Buen trabajo!';
    const s = !n ? 'No pasa nada. Aquí estaré.' : baja ? 'Cuéntaselo al equipo y lo vemos juntos. Ahora, a descansar.' : `${S.trq ? CARAS[S.trq - 1] + ' ' : ''}${n} ${n === 1 ? 'ejercicio apuntado' : 'ejercicios apuntados'} para ${esc(nombrePerro())}.`;
    pinta(`<div class="eg-fin">${dice(t, s)}
        ${n ? semana() : ''}${n ? `<ul class="eg-res">${S.hechos.map((h) => `<li><span>${esc(h.f.ejercicios.nombre)}</span>${puntos(h.f)}</li>`).join('')}</ul>` : ''}</div>
        <div class="eg-pie">${baja ? '<button type="button" class="eg-btn eg-btn--b" data-eg="equipo">Escribir al equipo</button>' : ''}<button type="button" class="eg-btn" data-eg="salir">Terminar</button>${sePuedeQuitar() ? '<button type="button" class="eg-quita" data-eg="deshacer">Me he equivocado, quitarlo</button>' : ''}</div>`, !n ? 'hola' : baja ? 'descansa' : 'salta');
    if (n && !baja) {
        confeti();
        const s = $('[data-india]', raiz); s.innerHTML = ''; s.classList.add('eg-celebra');
        mueve(s, celebra, { encuadre: (p, w, h) => p.encuadra(w, h, h - 14, h / 1190) });
    }
}

function confeti() {
    const c = document.createElement('div'); c.className = 'eg-confeti';
    c.innerHTML = Array.from({ length: 36 }, (_, i) => `<i style="left:${Math.random() * 100}%;--d:${(Math.random() * .6).toFixed(2)}s;--r:${Math.round(Math.random() * 720 - 360)}deg;--x:${Math.round(Math.random() * 90 - 45)}px;background:${['#D91B1D', '#6B7A3A', '#E8B62D', '#1F4FA8'][i % 4]}"></i>`).join('');
    raiz.append(c); setTimeout(() => c.remove(), 3200);
}

const siguiente = () => { S.i += 1; if (S.i < S.cola.length) ejercicio(); else if (S.hechos.length) cara(); else fin(); };
const busca = (id) => vigentes().find((f) => f.id === id);
const fallo = (e) => { console.error('[entreno]', e); App().toast('No se ha podido guardar. Inténtalo de nuevo.', 'error'); };

let ocupado = false;
async function toque(e) {
    const b = e.target.closest('[data-eg]'); if (!b || b.disabled || ocupado) return;
    const a = b.dataset.eg, id = b.dataset.id;
    const y = $('.eg-in', raiz)?.scrollTop || 0, mantener = () => { const n = $('.eg-in', raiz); if (n) { n.classList.add('quieto'); n.scrollTop = y; } };
    if (a === 'salir') return cerrar();
    if (a === 'alterna') { S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); inicio(); mantener(); $(`[data-id="${CSS.escape(id)}"]`, raiz)?.focus({ preventScroll: true }); return; }
    if (a === 'tilda') { S.marca.has(id) ? S.marca.delete(id) : S.marca.add(id); marcar(); mantener(); $(`[data-id="${CSS.escape(id)}"]`, raiz)?.focus({ preventScroll: true }); return; }
    if (a === 'trq') { const v = Number(b.dataset.v); S.trq = S.trq === v ? null : v; marcar(); mantener(); return; }
    if (a === 'atras') return inicio();
    if (a === 'quitar-equipo') { await cerrar(); return App().escribeEquipo('Hoy he apuntado un entreno por error. ¿Podéis quitarlo? '); }
    if (a === 'empezar') { S.guiado = true; { const orden = [...new Set(entrenables().map((f) => App().pestana(f).nombre))]; S.cola = entrenables().filter((f) => S.sel.has(f.id)).sort((x, z) => orden.indexOf(App().pestana(x).nombre) - orden.indexOf(App().pestana(z).nombre)); } S.i = 0; return ejercicio(); }
    if (a === 'equipo') {
        const N = S.hechos.map((h) => h.f.ejercicios.nombre), lista = N.length > 1 ? `${N.slice(0, -1).join(', ')} y ${N.at(-1)}, y` : `${N[0]} y`;
        const t = `Hoy hemos entrenado ${lista} a ${nombrePerro()} le ha costado un poco. Os cuento: `;
        await cerrar(); return App().escribeEquipo(t);
    }
    ocupado = true;
    try {
        if (a === 'saltar') { animo('guino', 'Sin problema, otro día.'); await pausa(850); if (raiz) siguiente(); }
        if (a === 'hecho') { const f = S.cola[S.i], reg = await guardar(f, null);
            if (!reg) { animo('guino', 'Este ya está por hoy.'); await pausa(1100); if (raiz) siguiente(); return; }
            S.hechos.push({ f, trq: null, reg, t: Date.now() });
            b.classList.add('on'); $('.eg-huella__t', raiz).textContent = '¡Hecho!'; $('[data-globo]', raiz).textContent = '¡Muy bien!'; { const s = $('[data-india]', raiz); s.innerHTML = ''; s.classList.add('eg-salta'); mueve(s, celebra, { hasta: .86, encuadre: (p, w, h) => p.encuadra(w, h, h - 6, w / 860) }); }
            await new Promise((ok) => setTimeout(ok, 950)); if (raiz) siguiente(); }
        if (a === 'cara') {
            S.trq = b.dataset.v ? Number(b.dataset.v) : null;
            if (S.trq) {
                const { error } = await supabase.from('registros_ejercicio').update({ tranquilidad: S.trq }).in('id', S.hechos.map((h) => h.reg));
                if (error) throw error;
                S.hechos.forEach((h) => { h.trq = S.trq; });
            }
            if (S.trq) {
                b.classList.add('on');
                animo(['', 'preocupada', 'preocupada', 'contenta', 'risa', 'encantada'][S.trq], ['', 'Vaya. Mañana será más fácil.', 'Gracias por contármelo.', '¡Bien hecho!', '¡Qué bien!', '¡Me encanta!'][S.trq]);
                await pausa(1250);
            }
            if (raiz) await fin();
        }
        if (a === 'marcar') { try { await App().recarga(); } catch (_e) { /* vale lo que ya había */ } if (raiz) marcar(); }
        if (a === 'guardar') {
            try { await App().recarga(); } catch (_e) { /* vale lo que ya había */ }
            const L = [...S.marca].map(busca).filter((f) => f && hechoHoy(f) && !topado(f));
            if (L.length) repite(L); else await guardaMarcados();
        }
        if (a === 'otravez') await guardaMarcados();
        if (a === 'noesta') {
            [...S.marca].forEach((x) => { if (hechoHoy(busca(x))) S.marca.delete(x); });
            if (S.marca.size) await guardaMarcados(); else { App().toast('No se ha apuntado nada más'); await cerrar(); }
        }
        if (a === 'deshacer') await deshacer();
    } catch (err) { fallo(err); } finally { ocupado = false; }
}

function abrir() {
    const E = entrenables(); if (!E.length) return;
    volverFoco = document.activeElement;
    S = { paso: '', i: 0, cola: [], hechos: [], trq: null, marca: new Set(), guiado: true,
        sel: new Set(E.filter((f) => !topado(f)).map((f) => f.id)), antes: new Set(vigentes().filter(cumplido).map((f) => f.id)) };
    raiz = document.createElement('div'); raiz.id = 'eg'; raiz.setAttribute('role', 'dialog'); raiz.setAttribute('aria-modal', 'true'); raiz.setAttribute('aria-label', 'Entrenamiento');
    raiz.addEventListener('click', toque); raiz.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });
    PIEZAS.forEach((k) => { new Image().src = `./img/ip-${k}.webp`; });
    $('#screen-app').append(raiz); document.body.style.overflow = 'hidden'; presentacion();
}
async function cerrar() { raiz?.remove(); raiz = null; document.body.style.overflow = ''; if (S?.hechos.length) await App().recarga(); await App().repinta(); $('#eg-abrir')?.focus({ preventScroll: true }); }

// Tarjeta de entrada, arriba de las carpetas.
function tarjeta() {
    const c = $('#eg-entrada'); if (!c || !App()?.state) return;
    const E = entrenables(); if (!E.length) { c.hidden = true; return; }
    const pend = E.filter((f) => !topado(f)), hoy = E.filter((f) => Number(prog(f.id).count_dia) > 0).length;
    c.hidden = false;
    c.innerHTML = `<div class="eg-ent"><div class="eg-ent__i">${indiaHTML(hoy ? 'hola' : 'vamos')}</div><div class="eg-ent__t"><b>${hoy ? `Hoy lleváis ${hoy} ${hoy === 1 ? 'ejercicio' : 'ejercicios'}` : '¿Vamos a entrenar?'}</b><span>${pend.length ? hoy ? 'Si os apetece, podéis hacer más.' : `${pend.length} ${pend.length === 1 ? 'ejercicio' : 'ejercicios'} para hoy` : 'Por hoy ya está. Toca descansar.'}</span></div>
        <button type="button" class="eg-btn" id="eg-abrir" ${pend.length ? '' : 'disabled'}>${hoy ? 'Seguir entrenando' : 'Empezar'}</button></div>`;
    $('#eg-abrir').onclick = abrir;
}
const EJEMPLO = [['7b3557b0-18ec-4138-b8df-4f23b78a4035', 'Buscar su comida diaria'], ['e0b3350d-7485-4c6e-a5f9-b7397f3bc9b5', 'Resuelve el juguete'], ['d059d576-c2eb-4667-b59f-60b91954e51c', 'Paseos en semilibertad'], ['2796b064-5f58-4a70-9040-86ba7a38651c', 'Masticables'], ['ff31847c-b7e0-4b65-943a-25d013427766', 'Contra condicionamiento de estímulos externos'], ['da7aa1b3-19bb-4db4-b646-8ea79e2a6b4d', 'Espacio de calma']].map(([ejercicio_id, nombre], i) => ({ id: 'ejemplo-' + i, ejercicio_id, ejercicios: { nombre } }));
const deEjemplo = () => App().state.perroSeleccionadoId === 'dffad0ee-98da-415f-a7d0-a828c7d4ef26' && !habitos().length && !usos().length && !masticables().length;
window.PdliEntreno = { entra: (id) => entrenables().some((f) => f.id === id), abrir, tarjeta, habitos: () => (deEjemplo() ? EJEMPLO.slice(0, 3) : habitos()), masticables: () => (deEjemplo() ? EJEMPLO.slice(3, 4) : masticables()), usos: () => (deEjemplo() ? EJEMPLO.slice(4) : usos()) };
if (window.PdliApp?.state.rutinaFilas?.length) tarjeta();
