// =====================================================================
// perro.js — pantalla de detalle de perro (Fase 2, Paso 3)
//
// Trae datos del perro + datos del cliente dueño (para botón Volver).
// Tab Ejercicios: lista de activos + bottom sheet con catálogo (34 ítems)
// y toggles ON/OFF que escriben directo a Supabase. Resto de tabs son
// placeholders "Próximamente".
// =====================================================================

import { getSupabase, getSessionConTimeout } from '../js/supabase.js?v=t4p';
import { CATEGORIA_LABEL } from './catalogo-labels.js?v=t4p';
import { initSwipeTabs } from '../js/swipe-tabs.js?v=t4p';
import { initJaime } from './jaime.js?v=t4p';
const supabase = getSupabase('admin');
import {
    estadoChipFrecuencia,
    COLOR_CHIP_FRECUENCIA,
    textoChipFrecuencia,
    warningMinSupeaTope, esEntreno, pasosSuperados, calcularCumplimiento } from '../js/frecuencia.js?v=t4p';

const SCREENS = {
    loading: document.getElementById('screen-loading'),
    error: document.getElementById('screen-error'),
    perro: document.getElementById('screen-perro'),
};

const TABS = ['plan', 'ejercicios', 'progreso', 'herramientas', 'salud', 'historico', 'clases', 'notas'];
const DEFAULT_TAB = 'ejercicios';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SUBTAB_LABELS = {
    ejercicio: 'ejercicios',
    cambio_rutina: 'cambios de rutina',
    tarea: 'tareas',
};
const DEFAULT_SUBTAB = 'ejercicio';

// Etiquetas de protocolo (mismo mapeo que el cliente) para la agrupación
// de ejercicios "la llave".
const PROTOCOLOS_LABEL = {
    educacion_basica:         'Educación básica',
    educacion_cachorro:       'Educación del cachorro',
    gestion_ansiedad:         'Gestión de ansiedad',
    reactividad_impulsividad: 'Reactividad e impulsividad',
    proteccion_recursos:      'Protección de recursos',
    depresion:                'Depresión y estados depresivos',
    celos:                    'Celos y competiciones afectivas',
    conflictividad_peleas:    'Conflictividad y peleas entre perros que conviven',
    miedos_fobias:            'Miedos y fobias',
};

// Fases de un grupo/protocolo (la "llave"). Slug → etiqueta, puntitos, color.
const FASES = {
    preparatoria:        { label: 'Preparatoria', dots: 1, color: '#D91B1D', desc: 'Sentando las bases, generando seguridad' },
    abordaje:            { label: 'Abordaje', dots: 2, color: '#E8B62D', desc: 'El grueso del trabajo del protocolo' },
    final_mantenimiento: { label: 'Final y mantenimiento', dots: 3, color: '#6E9E45', desc: 'Consolidando y sosteniendo lo logrado' },
};
let _gruposFaseAdmin = {};   // { slug → fase } del perro actual

const state = {
    perroId: null,
    perro: null,
    catalogo: null,                 // 34 ejercicios (cache, lazy)
    asignados: new Map(),            // ejercicio_id → { activo, posicion_rutina }
    modalCatFilter: 'todos',
    modalSearch: '',
    subtabActiva: DEFAULT_SUBTAB,
    progresionContext: null,         // { vigenteId, posicion } cuando el modal se abre en modo progresión
    modoReordenar: false,            // true mientras se reordenan los renglones de la sub-pestaña
    reordenInicial: null,            // orden de vigente-ids al entrar al modo reordenar (para detectar cambios)
    frecuenciaContext: null,         // { asignadoId, ejercicioNombre } cuando #modal-frecuencia está abierto
    notasEjContext: null,            // { asignadoId, ejercicioNombre } cuando #modal-notas-ejercicio está abierto
    historicoCargado: false,         // true tras cargar el histórico al menos una vez para este perro
    notasCargado: false,             // idem para el tab Notas
    clasesCargado: false,            // idem para el tab Clases (solo lectura)
    progresoAdminCargado: false,     // idem para el tab Progreso
};

// Bind único del delegado de "Ver video" en el histórico (ver cargarHistorico).
let _histVideoBound = false;

// Si se llegó desde un aviso de La manada (?desde=<aviso>), se vuelve a ese aviso.
const DESDE = (/^[0-9a-f-]{36}$/i.exec(new URLSearchParams(window.location.search).get('desde') || '') || [''])[0];

document.addEventListener('DOMContentLoaded', bootstrap);

async function bootstrap() {
    showScreen('loading');
    bindTabs();
    bindSubtabs();
    bindModal();
    bindReordenar();
    bindPausados();
    bindFrecuencia();
    bindNotasEjercicio();
    bindHerramientas();
    bindCasoComplejo();
    bindProtocolo();

    // Jaime se monta YA, sin esperar los datos del perro (ver cliente.js).
    initJaime({ pantalla: 'perro' });

    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');

    if (!id) {
        window.location.replace('/clases/admin/index.html');
        return;
    }
    if (!UUID_RE.test(id)) {
        mostrarError('ID de perro inválido.');
        return;
    }

    state.perroId = id;

    try {
        const { data: { session } } = await getSessionConTimeout(8000, 'admin');
        if (!session) {
            window.location.replace('/clases/admin/index.html');
            return;
        }
        const esAdmin = await verificarAdmin(session.user.id);
        if (!esAdmin) {
            await supabase.auth.signOut();
            window.location.replace('/clases/admin/index.html');
            return;
        }

        await cargarYRenderPerro(id);
        activarTab(params.get('tab'), { updateUrl: false });
        bindBackNavigation();
        instalarNavegacionSinPila();

        // La carga de la lista de ejercicios activos no bloquea la UI:
        // el panel ya está visible con su loading propio.
        renderEjerciciosActivos();
    } catch (err) {
        console.error('[perro] bootstrap error:', err);
        mostrarError('Error inesperado al cargar el perro.');
    }
}

async function verificarAdmin(authUserId) {
    const { data, error } = await supabase
        .from('admins')
        .select('auth_user_id')
        .eq('auth_user_id', authUserId)
        .maybeSingle();
    if (error) {
        console.error('[perro] verificación admin falló:', error);
        return false;
    }
    return !!data;
}

async function cargarYRenderPerro(perroId) {
    const { data, error } = await supabase
        .from('perros')
        .select('*, clientes (id, nombre)')
        .eq('id', perroId)
        .maybeSingle();

    if (error) {
        console.error('[perro] error cargando perro:', error);
        mostrarError('No se pudo cargar el perro.');
        return;
    }
    if (!data) {
        mostrarError('Este perro no existe o no tenés acceso.');
        return;
    }

    state.perro = data;
    renderPerro(data);
    showScreen('perro');
    cargarResumenInicio(data);
    initJaime({
        pantalla: 'perro',
        perroId: state.perroId,
        clienteId: data.clientes?.id ?? data.cliente_id ?? null,
        nombre: data.nombre || '',
        onAsignar: async (ejercicioId) => {
            await toggleOn(state.perroId, ejercicioId);
            await renderEjerciciosActivos();
        },
        onDeshacer: async (ejercicioId) => {
            await toggleOff(state.perroId, ejercicioId);
            await renderEjerciciosActivos();
        },
        toast: (msg, tipo) => toast(msg, tipo),
    });
}

// ═══════════════════════════════════════════════════════════
// "Cómo empezamos esta clase" — 30/11/2026
//
// Tira entre la cabecera y las pestañas: cómo llega el cliente a la
// clase de hoy DESDE LA CLASE ANTERIOR. Entrenos hechos sobre los
// pedidos, ejercicios activos y apuntes de conducta por color.
//
// Mismo criterio que la tira de "Mis citas" de la app del cliente
// (ver PDLI_RESUMEN_INICIO_CLASE.md), para que los dos vean el mismo
// número: objetivo = mínimo semanal × días/7, contando solo desde que
// se asignó cada ejercicio.
//
// Es aditivo: si falla cualquier consulta, la tira no se muestra y la
// ficha sigue igual que siempre.
// ═══════════════════════════════════════════════════════════

const RINI_MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function riIsoLocal(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 'YYYY-MM-DD' + 'HH:MM' → ms locales. Igual que _datetimeCita en la app.
function riMsCita(c) {
    const [y, m, d] = String(c.fecha).split('-').map(Number);
    const [hh, mm] = String(c.hora || '00:00').split(':').map(Number);
    return new Date(y, m - 1, d, hh || 0, mm || 0, 0).getTime();
}

function riFechaCorta(c) {
    const [y, m, d] = String(c.fecha).split('-').map(Number);
    return (y && m && d) ? `${d} ${RINI_MESES[m - 1]}` : '';
}

async function cargarResumenInicio(perro) {
    const caja = document.getElementById('resumen-inicio');
    if (!caja || !perro) return;
    const clienteId = perro.clientes?.id || perro.cliente_id;
    if (!clienteId) return;

    try {
        // 1. La clase más reciente que YA pasó. Vale 'realizada' y también
        // 'confirmada' con fecha pasada: la clase se dio aunque no esté marcada.
        const { data: citas, error: eC } = await supabase
            .from('citas')
            .select('fecha, hora, estado, numero_clase')
            .eq('cliente_id', clienteId)
            .neq('estado', 'cancelada')
            .lte('fecha', riIsoLocal(new Date()))
            .order('fecha', { ascending: false })
            .order('hora', { ascending: false })
            .limit(10);
        if (eC) throw eC;

        const ahora = Date.now();
        const ultima = (citas || []).find((c) => riMsCita(c) <= ahora);
        if (!ultima) return;                 // todavía no hubo ninguna clase
        const desdeMs = riMsCita(ultima);
        const dias = Math.max(0, (ahora - desdeMs) / 86400000);

        // 2. Rutina activa y conductas en seguimiento.
        const [asigRes, segRes] = await Promise.all([
            supabase.from('ejercicios_asignados')
                .select('id, min_semanal, asignado_en, progresa_de, activo, ejercicios (categoria)')
                .eq('perro_id', perro.id),
            supabase.from('seguimientos_conducta')
                .select('id')
                .eq('perro_id', perro.id)
                .eq('activo', true),
        ]);
        if (asigRes.error) throw asigRes.error;
        // También los retirados: pueden ser el paso anterior de uno activo.
        const todosAsig = asigRes.data || [];
        const asignados = todosAsig.filter((a) => a.activo);
        // 30/11/2026 — Solo categoría "ejercicio": hay cambios de rutina y
        // tareas con frecuencia, y si entraban aquí el "de N" hablaba de más
        // cosas que el número de ejercicios de al lado.
        const conObjetivo = asignados.filter((a) =>
            a.min_semanal != null && a.min_semanal > 0
            && (a.ejercicios?.categoria || 'ejercicio') === 'ejercicio');
        const segIds = (segRes.data || []).map((x) => x.id);

        // 3. Lo que se ha hecho desde esa clase.
        const [regsRes, condRes] = await Promise.all([
            conObjetivo.length
                ? supabase.from('registros_ejercicio')
                    .select('ejercicio_asignado_id, registrado_en, datos_registro')
                    .in('ejercicio_asignado_id', todosAsig.map((a) => a.id))
                    .gte('registrado_en', new Date(desdeMs).toISOString())
                : Promise.resolve({ data: [] }),
            segIds.length
                ? supabase.from('registros_conducta')
                    .select('color')
                    .in('seguimiento_id', segIds)
                    .gte('fecha', riIsoLocal(new Date(desdeMs)))
                : Promise.resolve({ data: [] }),
        ]);

        // Objetivo del tramo, ejercicio a ejercicio: si uno se asignó hace
        // tres días no se le puede pedir el tramo entero.
        // Mismo cálculo que ve el cliente en su app (js/frecuencia.js).
        const esEj = (a) => (a.ejercicios?.categoria || 'ejercicio') === 'ejercicio';
        const { hecho, pedido, pct } = calcularCumplimiento(todosAsig, regsRes.data || [], { desdeMs, ahoraMs: ahora, cuenta: esEj });
        const superados = pasosSuperados(asignados);
        const ejercicios = asignados.filter((a) => esEj(a) && !superados.has(a.id)).length;

        const cond = { verde: 0, amarillo: 0, rojo: 0, total: 0 };
        (condRes.data || []).forEach((r) => {
            if (cond[r.color] === undefined) return;
            cond[r.color]++;
            cond.total++;
        });

        // ── pintar ──
        const nivel = pct == null ? '' : (pct >= 100 ? 'ok' : (pct < 50 && dias >= 7 ? 'flojo' : 'medio'));

        const items = [];
        if (pedido > 0) {
            items.push(`<span class="rini__it"><b class="rini--${nivel}">${hecho}</b><small>de ${pedido} ejercicios</small></span>`);
        } else if (hecho > 0) {
            items.push(`<span class="rini__it"><b>${hecho}</b><small>ejercicios hechos</small></span>`);
        }
        if (ejercicios > 0) {
            items.push(`<span class="rini__it"><b>${ejercicios}</b><small>en la rutina</small></span>`);
        }
        if (segIds.length > 0) {
            const dots = cond.total > 0
                ? `<span class="rini__dot rini__dot--v"></span>${cond.verde}<span class="rini__dot rini__dot--a"></span>${cond.amarillo}<span class="rini__dot rini__dot--r"></span>${cond.rojo}`
                : '';
            items.push(`<span class="rini__it"><b>${cond.total}</b><small>${cond.total === 1 ? 'apunte' : 'apuntes'}</small>${dots}</span>`);
        }
        if (items.length === 0) return;

        const desde = ultima.numero_clase != null
            ? `desde la clase ${ultima.numero_clase} · ${riFechaCorta(ultima)}`
            : `desde el ${riFechaCorta(ultima)}`;

        caja.innerHTML = `
            <span class="rini__tit"><span>Cómo empezamos esta clase</span><span class="rini__desde">${escapeHTML(desde)}</span></span>
            <span class="rini__row">${items.join('')}</span>
            ${pct != null ? `<span class="rini__bar"><i class="rini--${nivel}" style="width:${pct}%"></i></span>` : ''}`;
        caja.hidden = false;
        caja.onclick = () => activarTab('progreso', { updateUrl: true });
    } catch (e) {
        console.error('[resumen-inicio]', e);
        caja.hidden = true;
    }
}

function renderPerro(p) {
    const nombre = p.nombre || 'Sin nombre';
    setText('perro-nombre', nombre);
    setText('perro-nombre-header', nombre);
    setText('empty-perro-nombre', nombre);
    document.title = `${nombre} — Admin PDLI`;

    setText('perro-raza', p.raza || '—');
    setText('perro-edad', formatearEdadPerroAdmin(p) || '—');
    setText('perro-nacimiento', formatearFechaCortaAdmin(p.fecha_nacimiento) || '—');
    setText('perro-adopcion', formatearFechaCortaAdmin(p.fecha_adopcion) || '—');
    setText('perro-peso', formatearPesoKg(p.peso_kg) || '—');

    const ppp = document.getElementById('perro-ppp');
    if (p.es_ppp === true) ppp.removeAttribute('hidden');
    else ppp.setAttribute('hidden', '');

    const casoChk = document.getElementById('perro-caso-complejo');
    if (casoChk) casoChk.checked = p.caso_complejo === true;

    const back = document.getElementById('back-link');
    const clienteEmbed = p.clientes;
    if (clienteEmbed?.id) {
        back.href = `./cliente.html?id=${encodeURIComponent(clienteEmbed.id)}${DESDE ? `&desde=${DESDE}` : ''}`;
        back.setAttribute('aria-label', `Volver a ${clienteEmbed.nombre || 'cliente'}`);
    } else if (p.cliente_id) {
        back.href = `./cliente.html?id=${encodeURIComponent(p.cliente_id)}${DESDE ? `&desde=${DESDE}` : ''}`;
    }
    renderProtocoloUI();
}

// ===================== Formato edad / peso =====================

/* Edad viva (17/09/2026): con fecha de nacimiento es exacta; sin ella es la
   estimacion del tutor corriendo desde el dia que la dijo, y se dice "unos".
   Ver claude/PDLI_EDAD_DEL_PERRO.md. */
const EDAD_MESES_CORTO = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
function formatearFechaCortaAdmin(iso) {
    if (!iso) return null;
    const d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return null;
    return `${d.getDate()} ${EDAD_MESES_CORTO[d.getMonth()]} ${d.getFullYear()}`;
}

function formatearEdadPerroAdmin(p) {
    const texto = formatearEdadMeses(p?.edad_meses);
    if (!texto) return null;
    if (p.fecha_nacimiento) return texto;
    if (p.edad_aprox_ref) return (texto.startsWith('1 ') ? 'alrededor de ' : 'unos ') + texto;
    return texto;
}

function formatearEdadMeses(meses) {
    if (meses == null) return null;
    const n = Number(meses);
    if (!Number.isFinite(n) || n < 0) return null;
    if (n < 12) return `${n} ${n === 1 ? 'mes' : 'meses'}`;
    const anios = Math.floor(n / 12);
    const rem = n % 12;
    const parteAnios = `${anios} ${anios === 1 ? 'año' : 'años'}`;
    if (rem === 0) return parteAnios;
    return `${parteAnios} y ${rem} ${rem === 1 ? 'mes' : 'meses'}`;
}

function formatearPesoKg(kg) {
    if (kg == null) return null;
    const n = typeof kg === 'string' ? parseFloat(kg.replace(',', '.')) : Number(kg);
    if (!Number.isFinite(n) || n < 0) return null;
    if (Number.isInteger(n)) return `${n} kg`;
    const txt = n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    return `${txt.replace('.', ',')} kg`;
}

// ===================== Toggle caso_complejo =====================

function bindCasoComplejo() {
    const chk = document.getElementById('perro-caso-complejo');
    if (chk) chk.addEventListener('change', guardarCasoComplejo);
}

async function guardarCasoComplejo(e) {
    const chk = e.target;
    if (!state.perroId) return;
    const target = chk.checked;
    chk.disabled = true;

    try {
        const { error } = await supabase
            .from('perros')
            .update({ caso_complejo: target })
            .eq('id', state.perroId);
        if (error) throw error;
        if (state.perro) state.perro.caso_complejo = target;
        toast('Caso complejo actualizado');
    } catch (err) {
        console.error('[perro] error guardando caso_complejo:', err);
        chk.checked = !target;
        toast('No se pudo guardar', 'error');
    } finally {
        chk.disabled = false;
    }
}

// ===================== Protocolo =====================

function renderProtocoloUI() {
    const p = state.perro || {};
    const principal = p.protocolo_principal || '';
    const comp = Array.isArray(p.protocolos_complementarios) ? p.protocolos_complementarios : [];
    const sel = document.getElementById('protocolo-principal');
    if (sel) sel.value = principal;
    document.querySelectorAll('.protocolo-comp').forEach((chk) => {
        const slug = chk.dataset.protocolo;
        const esPrincipal = slug === principal;
        chk.checked = !esPrincipal && comp.includes(slug);
        chk.disabled = esPrincipal;
        const item = chk.closest('.protocolo-comp-item');
        if (item) item.classList.toggle('is-disabled', esPrincipal);
    });
    renderMetaClasesUI();
}

// ── Meta de clases del camino (por caso). Default educación 8 / conducta 12;
//    ampliable por perro (perros.clases_meta). 01/09/2026 · pedido de Charly.
const _CLASES_PROTOCOLO_ADMIN = {
    educacion_basica: 8, educacion_cachorro: 8,
    gestion_ansiedad: 12, reactividad_impulsividad: 12, proteccion_recursos: 12,
    depresion: 12, celos: 12, conflictividad_peleas: 12, miedos_fobias: 12,
};
const _CLASES_DEFAULT_ADMIN = 12;
function metaClasesDefault(p) {
    const protos = [p?.protocolo_principal, ...((p?.protocolos_complementarios) || [])].filter(Boolean);
    if (protos.length === 0) return _CLASES_DEFAULT_ADMIN;
    return Math.max(...protos.map((x) => _CLASES_PROTOCOLO_ADMIN[x] ?? _CLASES_DEFAULT_ADMIN));
}
function metaClasesActual(p) {
    return (p?.clases_meta != null && p.clases_meta > 0) ? p.clases_meta : metaClasesDefault(p);
}
function renderMetaClasesUI() {
    const p = state.perro || {};
    const def = metaClasesDefault(p);
    const override = (p.clases_meta != null && p.clases_meta > 0) ? p.clases_meta : null;
    const valEl = document.getElementById('meta-valor');
    if (valEl) valEl.textContent = String(override ?? def);
    const defEl = document.getElementById('meta-def');
    if (defEl) defEl.textContent = override != null
        ? `Ampliado a mano · default de este protocolo: ${def} clases`
        : `Default de este protocolo: ${def} clases`;
    const reset = document.getElementById('meta-reset');
    if (reset) reset.hidden = (override == null);
}
async function guardarMetaClases(nuevo) {
    if (!state.perroId) return;
    try {
        const { error } = await supabase.from('perros')
            .update({ clases_meta: nuevo }).eq('id', state.perroId);
        if (error) throw error;
        if (state.perro) state.perro.clases_meta = nuevo;
        renderMetaClasesUI();
        toast(nuevo == null ? 'Meta: volvió al default' : 'Meta de clases actualizada');
    } catch (err) {
        console.error('[perro] error guardando meta de clases:', err);
        toast('No se pudo guardar', 'error');
        renderMetaClasesUI();
    }
}
function bindMetaClases() {
    const menos = document.getElementById('meta-menos');
    const mas = document.getElementById('meta-mas');
    const reset = document.getElementById('meta-reset');
    if (menos) menos.addEventListener('click', () => guardarMetaClases(Math.max(1, metaClasesActual(state.perro) - 1)));
    if (mas) mas.addEventListener('click', () => guardarMetaClases(Math.min(40, metaClasesActual(state.perro) + 1)));
    if (reset) reset.addEventListener('click', () => guardarMetaClases(null));
}

function bindProtocolo() {
    const sel = document.getElementById('protocolo-principal');
    if (sel) sel.addEventListener('change', guardarProtocolo);
    document.querySelectorAll('.protocolo-comp').forEach((chk) => {
        chk.addEventListener('change', guardarProtocolo);
    });
    bindMetaClases();
}

async function guardarProtocolo() {
    if (!state.perroId) return;
    const principal = document.getElementById('protocolo-principal').value || null;
    const comp = [...document.querySelectorAll('.protocolo-comp:checked')]
        .map((c) => c.dataset.protocolo)
        .filter((slug) => slug && slug !== principal);
    try {
        const { error } = await supabase
            .from('perros')
            .update({
                protocolo_principal: principal,
                protocolos_complementarios: comp,
            })
            .eq('id', state.perroId);
        if (error) throw error;
        if (state.perro) {
            state.perro.protocolo_principal = principal;
            state.perro.protocolos_complementarios = comp;
        }
        renderProtocoloUI();
        toast('Protocolo actualizado');
    } catch (err) {
        console.error('[perro] error guardando protocolo:', err);
        toast('No se pudo guardar', 'error');
        renderProtocoloUI();
    }
}

// ===================== Tabs =====================

function bindTabs() {
    document.getElementById('tabs').addEventListener('click', (e) => {
        const btn = e.target.closest('.tab');
        if (!btn) return;
        const tab = btn.dataset.tab;
        if (!tab) return;
        activarTab(tab, { updateUrl: true });
    });

    // Swipe horizontal entre tabs principales de la ficha perro.
    // Orden HTML: plan, ejercicios, progreso, herramientas, salud, historico, clases, notas.
    initSwipeTabs({
        container: document.querySelector('.tab-content'),
        tabs: ['plan', 'ejercicios', 'progreso', 'herramientas', 'salud', 'historico', 'clases', 'notas'],
        getCurrent: () => document.querySelector('.tab-panel:not([hidden])')?.dataset.panel,
        onChange: (tab) => activarTab(tab, { updateUrl: true }),
    });
}

function activarTab(tabRaw, { updateUrl } = {}) {
    const tab = TABS.includes(tabRaw) ? tabRaw : DEFAULT_TAB;

    document.querySelectorAll('.tab').forEach((b) => {
        const active = b.dataset.tab === tab;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    document.querySelectorAll('.tab-panel').forEach((p) => {
        if (p.dataset.panel === tab) p.removeAttribute('hidden');
        else p.setAttribute('hidden', '');
    });

    const activeBtn = document.querySelector(`.tab[data-tab="${tab}"]`);
    activeBtn?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });

    if (updateUrl) {
        const url = new URL(window.location);
        if (tab === DEFAULT_TAB) url.searchParams.delete('tab');
        else url.searchParams.set('tab', tab);
        window.history.replaceState({}, '', url);
    }

    // (Antes se reseteaba la sub-pestaña al salir de Ejercicios, solo para
    // cuadrar el historial. Ya no hace falta, y así la encuentras donde la
    // dejaste al volver.)

    if (tab === 'salud') { renderSaludPerro(); cargarSaludPerro(state.perroId); }
    if (tab === 'herramientas') renderHerramientas();
    if (tab === 'historico' && !state.historicoCargado) cargarHistorico();
    if (tab === 'notas' && !state.notasCargado) cargarNotas();
    if (tab === 'clases' && !state.clasesCargado) cargarClasesPerro();
    if (tab === 'progreso' && !state.progresoAdminCargado) cargarProgresoAdmin();
    if (tab === 'progreso') cargarCharlas();
}

// ===================== Sub-pestañas (Ejercicios / Cambios / Tareas) =====================

function bindSubtabs() {
    document.querySelectorAll('.subtab').forEach((btn) => {
        btn.addEventListener('click', () => {
            const subtab = btn.dataset.subtab;
            if (!subtab || subtab === state.subtabActiva) return;
            activarSubtab(subtab);
        });
    });

    // Swipe horizontal entre sub-tabs (Ejercicios / Cambios / Tareas).
    initSwipeTabs({
        container: document.querySelector('.tab-panel--ejercicios'),
        tabs: ['ejercicio', 'cambio_rutina', 'tarea'],
        getCurrent: () => state.subtabActiva,
        onChange: (subtab) => activarSubtab(subtab),
    });
}

function activarSubtab(subtab) {
    // Mientras se reordena, las sub-pestañas quedan bloqueadas (también las
    // que dispararía el swipe horizontal).
    if (state.modoReordenar) return;
    // Las sub-pestañas ya no tocan el historial: el botón atrás del móvil
    // solo cierra lo que esté abierto o vuelve una pantalla.
    state.subtabActiva = subtab;
    document.querySelectorAll('.subtab').forEach((b) => {
        const active = b.dataset.subtab === subtab;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    renderEjerciciosActivos();
}

// ===================== Tab Ejercicios — vista principal =====================

// Token incremental para detectar render concurrente. Cada vez que arranca
// renderEjerciciosActivos se queda con un "myToken". Si entre el await y la
// pintada llegó otra llamada (que actualizó el token), la primera abandona
// sin tocar el DOM — así evitamos el flicker "Cargando + empty visibles
// a la vez" que pasaba cuando dos renders se pisaban.
let _renderEjerciciosToken = 0;

// Conteo de notas del cliente sin leer por ejercicio asignado, para el chip
// de "N notas nuevas" en cada card. Se llena en paralelo con la rutina.
const _notasNoLeidasPorEjercicio = new Map();

async function renderEjerciciosActivos() {
    const myToken = ++_renderEjerciciosToken;

    const loadingEl = document.getElementById('ejercicios-loading');
    const emptyEl = document.getElementById('ejercicios-empty');
    const listaEl = document.getElementById('ejercicios-lista');

    loadingEl.removeAttribute('hidden');
    emptyEl.setAttribute('hidden', '');
    listaEl.setAttribute('hidden', '');
    listaEl.innerHTML = '';
    // El botón "Reordenar" se vuelve a mostrar al final si corresponde.
    document.getElementById('abrir-reordenar')?.setAttribute('hidden', '');

    const [{ data, error }, , fasesRes] = await Promise.all([
        supabase
            .from('ejercicios_asignados')
            .select('id, ejercicio_id, activo, posicion_rutina, progresa_de, min_semanal, max_diario, valor_comida, dificultad, objetivo_seg, objetivo_distancia, reps_sugeridas_min, reps_sugeridas_max, parametros, grupo_protocolo, estado_cliente, estado_actualizado_en, se_entrena, se_usa, tipo_tarea, fotos_cliente, escalera_nombre, escalera_criterio_dias, escalera_reps_min, escalera_reps_max, ejercicios (id, codigo, nombre, categoria, campos, es_escalera, escalera_pasos_defecto)')
            .eq('perro_id', state.perroId)
            .eq('activo', true)
            .order('posicion_rutina', { ascending: true }),
        cargarNotasNoLeidasPorEjercicio(),
        supabase.from('grupos_fase').select('grupo_protocolo, fase').eq('perro_id', state.perroId),
    ]);
    _gruposFaseAdmin = {};
    (fasesRes?.data || []).forEach((f) => { _gruposFaseAdmin[f.grupo_protocolo] = f.fase; });

    // Si otra llamada ya tomó el control, dejamos que esa pinte.
    if (myToken !== _renderEjerciciosToken) return;

    loadingEl.setAttribute('hidden', '');

    const labelEl = document.getElementById('empty-categoria-label');
    if (labelEl) labelEl.textContent = SUBTAB_LABELS[state.subtabActiva] || 'items';

    if (error) {
        console.error('[perro] error cargando ejercicios activos:', error);
        emptyEl.removeAttribute('hidden');
        return;
    }

    // Cada renglón de la rutina es una cadena de filas (progresiones). Lo que
    // se muestra es la punta de cada cadena (el "vigente"); las filas previas
    // son historia. El filtro por sub-pestaña se aplica sobre la categoría del
    // vigente, no sobre cada fila. El modal sigue ofreciendo todas.
    // Guardamos las filas: el editor de la escalera necesita leer la plantilla
    // de peldaños del catálogo.
    state.filasActivas = data || [];

    const cadenas = construirCadenas(data || [])
        .filter((c) => c.vigente.ejercicios?.categoria === state.subtabActiva)
        .sort((a, b) => (a.vigente.posicion_rutina ?? 0) - (b.vigente.posicion_rutina ?? 0));

    if (!cadenas.length) {
        emptyEl.removeAttribute('hidden');
        return;
    }

    listaEl.removeAttribute('hidden');
    // En Ejercicios, si hay ejercicios con grupo, los agrupamos bajo cada
    // protocolo (con su fase en el encabezado), igual que lo ve el cliente —
    // así no genera confusión (pedido de Charly, 01/09/2026). En el resto de
    // sub-pestañas, o si no hay grupos, va la lista plana + panel de fases.
    const agrupar = (state.subtabActiva === 'ejercicio')
        && cadenas.some((c) => c.vigente.grupo_protocolo);
    if (agrupar) {
        listaEl.innerHTML = renderEjerciciosAgrupados(cadenas);
        document.getElementById('fases-panel')?.remove(); // la fase ya va en cada encabezado
        listaEl.querySelectorAll('.ejer-grupo__fase').forEach((b) => {
            b.addEventListener('click', () => abrirSelectorFase(b.dataset.slug));
        });
    } else {
        listaEl.innerHTML = cadenas
            .map((c) => renderEjercicioActivoCard(c.vigente, c.history))
            .join('');
        // Panel de fases: una fila por protocolo presente. Solo sub-pestaña Ejercicios.
        renderPanelFases(cadenas);
    }

    // Wire toggle inline de pausa (solo renglones simples) + acciones de progresión.
    listaEl.querySelectorAll('.toggle').forEach((btn) => {
        btn.addEventListener('click', () => onTogglePrincipal(btn));
    });
    listaEl.querySelectorAll('[data-accion="progresar"]').forEach((btn) => {
        btn.addEventListener('click', () => abrirModalProgresion(btn));
    });
    listaEl.querySelectorAll('[data-accion="ver"]').forEach((btn) => {
        btn.addEventListener('click', () => toggleHistoria(btn));
    });
    listaEl.querySelectorAll('[data-accion="borrar"]').forEach((btn) => {
        btn.addEventListener('click', () => borrarUltimoPaso(btn));
    });
    listaEl.querySelectorAll('[data-mover]').forEach((btn) => {
        btn.addEventListener('click', () => moverRenglon(btn, btn.dataset.mover));
    });
    listaEl.querySelectorAll('[data-accion="grupo"]').forEach((btn) => {
        btn.addEventListener('click', () => abrirSelectorGrupo(btn.dataset.asignadoId, btn.dataset.grupo || ''));
    });
    listaEl.querySelectorAll('[data-accion="frecuencia"]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const card = btn.closest('.ejercicio-activo-card');
            const nombre = card?.querySelector('.ejercicio-activo-nombre')?.textContent || '';
            let campos = [];
            try { campos = JSON.parse(btn.dataset.campos || '[]'); } catch (_e) { campos = []; }
            abrirModalFrecuencia({
                asignadoId: btn.dataset.asignadoId,
                ejercicioNombre: nombre,
                minSem: btn.dataset.minSem ? Number(btn.dataset.minSem) : null,
                maxDia: btn.dataset.maxDia ? Number(btn.dataset.maxDia) : null,
                valorComida: btn.dataset.valorComida ? Number(btn.dataset.valorComida) : null,
                dificultad: btn.dataset.dificultad ? Number(btn.dataset.dificultad) : null,
                objetivoSeg: btn.dataset.objetivoSeg ? Number(btn.dataset.objetivoSeg) : null,
                objetivoDistancia: btn.dataset.objetivoDistancia ? Number(btn.dataset.objetivoDistancia) : null,
                repsMin: btn.dataset.repsMin ? Number(btn.dataset.repsMin) : null,
                repsMax: btn.dataset.repsMax ? Number(btn.dataset.repsMax) : null,
                campos: Array.isArray(campos) ? campos : [],
                categoria: btn.dataset.categoria || '',
            });
        });
    });
    listaEl.querySelectorAll('[data-accion="escalera"]').forEach((btn) => {
        btn.addEventListener('click', () => abrirEditorEscalera(btn.dataset.asignadoId));
    });
    listaEl.querySelectorAll('[data-accion="registro"]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const card = btn.closest('.ejercicio-activo-card');
            const nombre = card?.querySelector('.ejercicio-activo-nombre')?.textContent || '';
            abrirSelectorRegistro({
                asignadoId: btn.dataset.asignadoId,
                nombre,
                categoria: btn.dataset.categoria || 'ejercicio',
                seEntrena: btn.dataset.seEntrena === '1',
                seUsa: btn.dataset.seUsa === '1',
                tipoTarea: btn.dataset.tipoTarea || 'practica',
            });
        });
    });
    pintarFotosClienteAdmin(listaEl);
    pintarEscalerasAdmin(listaEl);
    listaEl.querySelectorAll('[data-accion="notas"]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const card = btn.closest('.ejercicio-activo-card');
            const nombre = card?.querySelector('.ejercicio-activo-nombre')?.textContent || '';
            abrirNotasEjercicio({
                asignadoId: btn.dataset.asignadoId,
                ejercicioNombre: nombre,
            });
        });
    });

    // "Reordenar" solo tiene sentido con ≥2 renglones en la sub-pestaña.
    const btnReordenar = document.getElementById('abrir-reordenar');
    if (btnReordenar && cadenas.length >= 2 && !state.modoReordenar) {
        btnReordenar.removeAttribute('hidden');
    }
}

// Arma las cadenas de progresión a partir de las filas activas.
// vigente = fila cuyo id no aparece en progresa_de de ninguna otra fila.
// history = filas superadas, del paso más reciente (padre directo) al más viejo.
function construirCadenas(rows) {
    const byId = new Map();
    rows.forEach((r) => byId.set(r.id, r));

    const referenced = new Set();
    rows.forEach((r) => {
        if (r.progresa_de) referenced.add(r.progresa_de);
    });

    return rows
        .filter((r) => !referenced.has(r.id))
        .map((vigente) => {
            const history = [];
            const guard = new Set();   // corta loops si los datos vinieran corruptos
            let cur = vigente.progresa_de ? byId.get(vigente.progresa_de) : null;
            while (cur && !guard.has(cur.id)) {
                guard.add(cur.id);
                history.push(cur);
                cur = cur.progresa_de ? byId.get(cur.progresa_de) : null;
            }
            return { vigente, history };
        });
}

// Label compacto para el chip de frecuencia del admin. Refleja la
// nueva semántica: min_semanal (objetivo semanal) + max_diario (tope
// diario). Vacío → CTA "+ Frecuencia".
function labelFrecuencia(minSem, maxDia) {
    const partes = [];
    if (minSem != null) partes.push(`mín ${minSem}/sem`);
    if (maxDia != null) partes.push(`máx ${maxDia}/día`);
    return partes.length === 0 ? '+ Frecuencia' : partes.join(' · ');
}

// Agrupa las cadenas por grupo_protocolo bajo un encabezado por protocolo
// (nombre + fase editable), con las tarjetas debajo. Orden: principal,
// complementarios (en su orden), slugs sueltos, y "Sin grupo" al final.
// Espeja la vista del cliente. 01/09/2026.
function renderEjerciciosAgrupados(cadenas) {
    const p = state.perro || {};
    const orden = [];
    if (p.protocolo_principal) orden.push(p.protocolo_principal);
    (p.protocolos_complementarios || []).forEach((s) => { if (s && !orden.includes(s)) orden.push(s); });
    cadenas.forEach((c) => { const g = c.vigente.grupo_protocolo; if (g && !orden.includes(g)) orden.push(g); });

    const buckets = new Map();
    orden.forEach((s) => buckets.set(s, []));
    const sinGrupo = [];
    cadenas.forEach((c) => {
        const g = c.vigente.grupo_protocolo;
        if (g && buckets.has(g)) buckets.get(g).push(c);
        else sinGrupo.push(c);
    });

    const bloque = (slug, lista) => {
        if (!lista.length) return '';
        const nombre = escapeHTML(slug ? (PROTOCOLOS_LABEL[slug] || slug) : 'Sin grupo');
        const cards = lista.map((c) => renderEjercicioActivoCard(c.vigente, c.history)).join('');
        let faseHtml = '';
        if (slug) {
            const f = FASES[_gruposFaseAdmin[slug]];
            let dots = '';
            for (let i = 0; i < 3; i++) dots += `<i class="fase-dot${f && i < f.dots ? ' fase-dot--on' : ''}"></i>`;
            const label = f ? f.label : 'Sin fase';
            const color = f ? f.color : '#8A867E';
            faseHtml = `<button type="button" class="ejer-grupo__fase" data-slug="${escapeHTML(slug)}" style="--fc:${color}"><span class="fase-dots">${dots}</span>${escapeHTML(label)} ▾</button>`;
        }
        return `
            <li class="ejer-grupo">
                <div class="ejer-grupo__head">
                    <span class="ejer-grupo__nom">${nombre}<span class="ejer-grupo__cuenta">${lista.length}</span></span>
                    ${faseHtml}
                </div>
                <ul class="ejer-grupo__body">${cards}</ul>
            </li>`;
    };

    let html = '';
    orden.forEach((slug) => { html += bloque(slug, buckets.get(slug) || []); });
    html += bloque('', sinGrupo);
    return html;
}

function renderEjercicioActivoCard(row, history = []) {
    const ej = row.ejercicios;
    if (!ej) return '';
    const nombre = escapeHTML(ej.nombre || 'Sin nombre');
    const categoria = ej.categoria || 'ejercicio';
    const tieneHistoria = history.length > 0;
    const catChip = `<span class="cat-chip cat-chip--${escapeHTML(categoria)}">${escapeHTML(CATEGORIA_LABEL[categoria] || categoria)}</span>`;

    const minSem = row.min_semanal ?? null;
    const maxDia = row.max_diario ?? null;
    const vacio = (minSem == null && maxDia == null);
    const freqLabel = escapeHTML(labelFrecuencia(minSem, maxDia));
    // Las tareas-lista no usan frecuencia (no se "entrenan" semanalmente).
    // Ocultamos el chip para mantener la UI coherente con el cliente.
    const esTarea = (categoria === 'tarea');
    const camposJson = JSON.stringify(Array.isArray(ej.campos) ? ej.campos : []);

    // ── Cómo se registra (01/09/2026) ──────────────────────────────
    // Dos interruptores independientes + el tipo, para las tareas.
    const seEntrena = (row.se_entrena !== false);
    const seUsa = !!row.se_usa;
    const tipoTarea = row.tipo_tarea || (esTarea ? 'practica' : null);
    const _TIPO_LBL = { lista: 'Lista', montaje: 'Montaje', practica: 'Práctica' };
    let regTxt;
    if (!seEntrena) regTxt = 'Solo se usa';
    else if (seUsa) regTxt = 'Entrena + usa';
    else regTxt = 'Solo se entrena';
    if (esTarea) regTxt = `${_TIPO_LBL[tipoTarea] || 'Práctica'} · ${regTxt}`;
    const regChip = (categoria === 'herramienta') ? '' : `
        <button type="button"
                class="registro-chip${seUsa ? ' registro-chip--uso' : ''}"
                data-accion="registro"
                data-asignado-id="${escapeHTML(row.id)}"
                data-categoria="${escapeHTML(categoria)}"
                data-se-entrena="${seEntrena ? '1' : '0'}"
                data-se-usa="${seUsa ? '1' : '0'}"
                data-tipo-tarea="${escapeHTML(tipoTarea || '')}"
                title="Cómo se registra">${escapeHTML(regTxt)}</button>`;
    // Una escalera se configura entera desde su propio editor: los chips de
    // registro y frecuencia no le aplican.
    const esEscaleraEj = !!ej.es_escalera;
    const escChip = !esEscaleraEj ? '' : `
        <button type="button"
                class="registro-chip registro-chip--esc"
                data-accion="escalera"
                data-asignado-id="${escapeHTML(row.id)}"
                title="Montar la escalera">🪜 ${escapeHTML(row.escalera_nombre || 'Sin montar')}</button>`;
    const escEscaleraSustituye = esEscaleraEj;
    const freqChip = (esTarea || esEscaleraEj) ? '' : `
        <button type="button"
                class="frecuencia-chip${vacio ? ' frecuencia-chip--vacio' : ''}"
                data-accion="frecuencia"
                data-asignado-id="${escapeHTML(row.id)}"
                data-min-sem="${escapeHTML(minSem == null ? '' : String(minSem))}"
                data-max-dia="${escapeHTML(maxDia == null ? '' : String(maxDia))}"
                data-valor-comida="${escapeHTML(row.valor_comida == null ? '' : String(row.valor_comida))}"
                data-dificultad="${escapeHTML(row.dificultad == null ? '' : String(row.dificultad))}"
                data-objetivo-seg="${escapeHTML(row.objetivo_seg == null ? '' : String(row.objetivo_seg))}"
                data-objetivo-distancia="${escapeHTML(row.objetivo_distancia == null ? '' : String(row.objetivo_distancia))}"
                data-reps-min="${escapeHTML(row.reps_sugeridas_min == null ? '' : String(row.reps_sugeridas_min))}"
                data-reps-max="${escapeHTML(row.reps_sugeridas_max == null ? '' : String(row.reps_sugeridas_max))}"
                data-campos="${escapeHTML(camposJson)}"
                data-categoria="${escapeHTML(categoria)}"
                aria-label="Configurar frecuencia">
            ${freqLabel}
        </button>`;

    // Chip de grupo/protocolo (la "llave"): solo en ejercicios. Muestra el
    // protocolo al que pertenece o "Sin grupo". Abre el selector. NO toca
    // parametros ni frecuencia.
    const grupoChip = (categoria === 'ejercicio') ? (() => {
        const g = row.grupo_protocolo || '';
        const label = g ? (PROTOCOLOS_LABEL[g] || g) : 'Sin grupo';
        return `<button type="button"
                    class="grupo-chip${g ? '' : ' grupo-chip--vacio'}"
                    data-accion="grupo"
                    data-asignado-id="${escapeHTML(row.id)}"
                    data-grupo="${escapeHTML(g)}"
                    aria-label="Asignar a un protocolo">
                    🔑 ${escapeHTML(label)}
                </button>`;
    })() : '';

    const nNotas = _notasNoLeidasPorEjercicio.get(row.id) || 0;
    const notasChip = nNotas > 0
        ? `<button type="button"
                   class="notas-chip"
                   data-accion="notas"
                   data-asignado-id="${escapeHTML(row.id)}"
                   aria-label="Ver notas del cliente">
               <span class="notas-chip__num">${nNotas}</span>
               <span class="notas-chip__txt">${nNotas === 1 ? 'nota nueva' : 'notas nuevas'}</span>
           </button>`
        : '';

    // El interruptor pausa SOLO el paso de arriba, por su fila, no por el
    // ejercicio del catálogo. Si el renglón viene de una progresión, al
    // pausarlo vuelve al paso anterior, que queda con su propio interruptor:
    // así se baja de a un paso, sin borrar nada (04/09/2026, pedido de Charly).
    const pasoPrevio = history[0]?.ejercicios?.nombre || '';
    const toggle = `
                <button type="button" class="toggle toggle--small" role="switch" aria-checked="true" aria-label="Pausar ${nombre}" data-ejercicio-id="${escapeHTML(ej.id)}" data-asignado-id="${escapeHTML(row.id)}" data-paso-previo="${escapeHTML(pasoPrevio)}">
                    <span class="toggle-thumb"></span>
                </button>`;

    let historiaHtml = '';
    if (tieneHistoria) {
        const pasos = history.map((h) => {
            const hnombre = escapeHTML(h.ejercicios?.nombre || 'Sin nombre');
            return `<li class="progresion-paso">${hnombre}</li>`;
        }).join('');
        historiaHtml = `<ul class="progresion-historia" hidden>${pasos}</ul>`;
    }

    const accVer = tieneHistoria
        ? `<button type="button" class="progresion-link" data-accion="ver" aria-expanded="false">Ver pasos anteriores</button>`
        : '';
    const accBorrar = tieneHistoria
        ? `<button type="button" class="progresion-link progresion-link--danger" data-accion="borrar">Borrar último paso</button>`
        : '';

    // Para tareas: mostramos la lista que escribió el cliente (read-only).
    // El cliente la edita desde su app, acá solo la leemos. El cliente la
    // considera "lista" con 3+ ítems con texto (mín 3, máx 6).
    let listaClienteHtml = '';
    if (esTarea) {
        const items = (row.parametros && Array.isArray(row.parametros.items))
            ? row.parametros.items.filter((s) => typeof s === 'string' && s.trim().length > 0)
            : [];
        const n = items.length;
        let estado;
        if (n === 0) {
            estado = { clase: 'vacia', txt: 'Sin empezar' };
        } else if (n >= 3) {
            estado = { clase: 'lista', txt: `Lista lista (${n} ítems)` };
        } else {
            estado = { clase: 'pendiente', txt: `Pendiente (${n} ítem${n === 1 ? '' : 's'})` };
        }
        const estadoChip = `<span class="tarea-lista-admin__estado tarea-lista-admin__estado--${estado.clase}">${escapeHTML(estado.txt)}</span>`;
        if (n > 0) {
            const lis = items
                .map((s) => `<li class="tarea-lista-admin__item">${escapeHTML(s)}</li>`)
                .join('');
            listaClienteHtml = `
                <div class="tarea-lista-admin">
                    <div class="tarea-lista-admin__head">Lista del cliente ${estadoChip}</div>
                    <ol class="tarea-lista-admin__items">${lis}</ol>
                </div>`;
        } else {
            listaClienteHtml = `
                <div class="tarea-lista-admin tarea-lista-admin--vacia">
                    <div class="tarea-lista-admin__head">Lista del cliente ${estadoChip}</div>
                    <p class="tarea-lista-admin__empty">El cliente todavía no escribió su lista.</p>
                </div>`;
        }
    }

    // Fotos que subió el cliente (bucket privado). Se pintan con enlace
    // firmado después del render, en pintarFotosClienteAdmin().
    const fotosCli = Array.isArray(row.fotos_cliente) ? row.fotos_cliente : [];
    const fotosHtml = fotosCli.length === 0 ? '' : `
        <div class="fotos-cli">${fotosCli.map((path) => `
            <a class="fotos-cli__i" data-foto-path="${escapeHTML(path)}" target="_blank" rel="noopener" title="Abrir la foto"><img alt="Foto del cliente"></a>`).join('')}
        </div>`;

    // Para herramientas y montajes: el cliente marca si ya la tiene / la montó.
    // Solo lectura. Distinguimos "la tiene pero sin foto" para poder pedírsela.
    let herramientaEstadoHtml = '';
    const esMontajeAdmin = esTarea && tipoTarea === 'montaje';
    if (categoria === 'herramienta' || esMontajeAdmin) {
        const marcado = esMontajeAdmin
            ? (row.estado_cliente === 'hecho')
            : (row.estado_cliente === 'tiene');
        let clase, txt;
        if (marcado) {
            const desde = row.estado_actualizado_en
                ? new Date(row.estado_actualizado_en).toLocaleDateString('es-ES')
                : '';
            clase = fotosCli.length > 0 ? 'tiene' : 'sin-foto';
            const base = esMontajeAdmin ? 'Montado' : 'La tiene';
            txt = desde ? `${base} desde el ${desde}` : base;
            if (fotosCli.length === 0) txt += ' · sin foto';
        } else {
            clase = 'sin-marcar';
            txt = esMontajeAdmin ? 'Sin montar' : 'Sin confirmar';
        }
        herramientaEstadoHtml = `
            <div class="herramienta-estado herramienta-estado--${clase}">
                <span class="herramienta-estado__dot"></span>
                <span class="herramienta-estado__txt">${escapeHTML(txt)}</span>
            </div>
            ${fotosHtml}`;
    } else if (fotosCli.length > 0) {
        herramientaEstadoHtml = fotosHtml;
    }

    return `
        <li class="ejercicio-activo-card" data-vigente-id="${escapeHTML(row.id)}" data-ejercicio-id="${escapeHTML(ej.id)}" data-posicion="${escapeHTML(String(row.posicion_rutina ?? ''))}">
            <div class="ejercicio-activo-top">
                <div class="ejercicio-activo-info">
                    <span class="ejercicio-activo-nombre">${nombre}</span>
                    <div class="ejercicio-activo-chips">
                        ${catChip}
                        ${escEscaleraSustituye ? escChip : regChip}
                        ${freqChip}
                        ${grupoChip}
                        ${notasChip}
                    </div>
                </div>${toggle}
            </div>
            ${herramientaEstadoHtml}
            ${listaClienteHtml}
            ${historiaHtml}
            <div class="ejercicio-activo-acciones">
                ${accVer}
                <button type="button" class="progresion-link" data-accion="progresar">+ Agregar progresión</button>
                ${accBorrar}
            </div>
            <div class="reordenar-controles">
                <button type="button" class="reordenar-btn" data-mover="subir" aria-label="Subir renglón">▲</button>
                <button type="button" class="reordenar-btn" data-mover="bajar" aria-label="Bajar renglón">▼</button>
            </div>
        </li>
    `;
}

// ===================== Grupo / protocolo del ejercicio (la "llave") =====

// Slugs de protocolo disponibles para este perro: principal + complementarios,
// deduplicados y en orden. Salen de la ficha del perro (no se inventan).
function _gruposDelPerro() {
    const p = state.perro || {};
    const out = [];
    if (p.protocolo_principal) out.push(p.protocolo_principal);
    (p.protocolos_complementarios || []).forEach((s) => {
        if (s && !out.includes(s)) out.push(s);
    });
    return out;
}

function abrirSelectorGrupo(asignadoId, actual) {
    const slugs = _gruposDelPerro();
    let cont = document.getElementById('selector-grupo');
    if (!cont) {
        cont = document.createElement('div');
        cont.id = 'selector-grupo';
        cont.className = 'selector-grupo-bg';
        document.body.appendChild(cont);
        cont.addEventListener('click', (e) => {
            if (e.target === cont) cont.classList.remove('open');
        });
    }
    let opciones;
    if (slugs.length === 0) {
        opciones = `<p class="selector-grupo__aviso">Este perro todavía no tiene protocolos en su ficha. Definí el protocolo principal y los complementarios arriba, y después podrás agrupar los ejercicios.</p>`;
    } else {
        opciones = slugs.map((s) => {
            const sel = (s === actual) ? ' selector-grupo__opt--sel' : '';
            return `<button type="button" class="selector-grupo__opt${sel}" data-slug="${escapeHTML(s)}">${escapeHTML(PROTOCOLOS_LABEL[s] || s)}</button>`;
        }).join('');
        const selSin = (!actual) ? ' selector-grupo__opt--sel' : '';
        opciones += `<button type="button" class="selector-grupo__opt selector-grupo__opt--sin${selSin}" data-slug="">Sin grupo</button>`;
    }
    cont.innerHTML = `
        <div class="selector-grupo">
            <h3 class="selector-grupo__titulo">Agrupar en un protocolo</h3>
            <p class="selector-grupo__sub">El tutor verá los ejercicios ordenados bajo esta llave.</p>
            ${opciones}
            <button type="button" class="selector-grupo__cerrar" data-cerrar>Cerrar</button>
        </div>`;
    cont.querySelectorAll('.selector-grupo__opt').forEach((b) => {
        b.addEventListener('click', () => guardarGrupo(asignadoId, b.dataset.slug || null));
    });
    cont.querySelector('[data-cerrar]')?.addEventListener('click', () => cont.classList.remove('open'));
    requestAnimationFrame(() => cont.classList.add('open'));
}

// Panel compacto de fases: una fila por protocolo presente en los ejercicios
// del perro, con su fase actual (editable). Se inserta antes de la lista.
function renderPanelFases(cadenas) {
    const cont = document.getElementById('ejercicios-lista');
    let panel = document.getElementById('fases-panel');
    // Solo en Ejercicios; en otras sub-pestañas se oculta.
    if (state.subtabActiva !== 'ejercicio') {
        if (panel) panel.remove();
        return;
    }
    // Slugs de protocolo presentes (en orden de aparición).
    const slugs = [];
    cadenas.forEach((c) => {
        const g = c.vigente.grupo_protocolo;
        if (g && !slugs.includes(g)) slugs.push(g);
    });
    if (slugs.length === 0) { if (panel) panel.remove(); return; }

    if (!panel) {
        panel = document.createElement('div');
        panel.id = 'fases-panel';
        cont.parentNode.insertBefore(panel, cont);
    }
    panel.innerHTML = `
        <div class="fases-panel__titulo">Fase de cada protocolo</div>
        ${slugs.map((slug) => {
            const fase = _gruposFaseAdmin[slug];
            const f = FASES[fase];
            let dots = '';
            for (let i = 0; i < 3; i++) dots += `<i class="fase-dot${f && i < f.dots ? ' fase-dot--on' : ''}"></i>`;
            const label = f ? f.label : 'Sin fase';
            const color = f ? f.color : '#8A867E';
            return `
                <button type="button" class="fase-row" data-slug="${escapeHTML(slug)}" style="--fc:${color}">
                    <span class="fase-row__proto">${escapeHTML(PROTOCOLOS_LABEL[slug] || slug)}</span>
                    <span class="fase-row__fase"><span class="fase-dots">${dots}</span>${escapeHTML(label)} ▾</span>
                </button>`;
        }).join('')}`;
    panel.querySelectorAll('.fase-row').forEach((b) => {
        b.addEventListener('click', () => abrirSelectorFase(b.dataset.slug));
    });
}

function abrirSelectorFase(slug) {
    const actual = _gruposFaseAdmin[slug] || '';
    let cont = document.getElementById('selector-fase');
    if (!cont) {
        cont = document.createElement('div');
        cont.id = 'selector-fase';
        cont.className = 'selector-grupo-bg';
        document.body.appendChild(cont);
        cont.addEventListener('click', (e) => { if (e.target === cont) cont.classList.remove('open'); });
    }
    const opciones = Object.entries(FASES).map(([sl, f]) => {
        let dots = '';
        for (let i = 0; i < 3; i++) dots += `<i class="fase-dot${i < f.dots ? ' fase-dot--on' : ''}"></i>`;
        const sel = (sl === actual) ? ' selector-grupo__opt--sel' : '';
        return `<button type="button" class="selector-grupo__opt fase-opt${sel}" data-fase="${sl}" style="--fc:${f.color}">
                    <span class="fase-dots">${dots}</span>
                    <span class="fase-opt__txt"><b>${escapeHTML(f.label)}</b><small>${escapeHTML(f.desc)}</small></span>
                </button>`;
    }).join('');
    cont.innerHTML = `
        <div class="selector-grupo">
            <h3 class="selector-grupo__titulo">Fase de ${escapeHTML(PROTOCOLOS_LABEL[slug] || slug)}</h3>
            <p class="selector-grupo__sub">En qué etapa está este protocolo.</p>
            ${opciones}
            ${actual ? '<button type="button" class="selector-grupo__opt selector-grupo__opt--sin" data-fase="">Quitar fase</button>' : ''}
            <button type="button" class="selector-grupo__cerrar" data-cerrar>Cerrar</button>
        </div>`;
    cont.querySelectorAll('.selector-grupo__opt').forEach((b) => {
        b.addEventListener('click', () => guardarFase(slug, b.dataset.fase || null));
    });
    cont.querySelector('[data-cerrar]')?.addEventListener('click', () => cont.classList.remove('open'));
    requestAnimationFrame(() => cont.classList.add('open'));
}

async function guardarFase(slug, fase) {
    const cont = document.getElementById('selector-fase');
    try {
        if (fase === null) {
            const { error } = await supabase.from('grupos_fase')
                .delete().eq('perro_id', state.perroId).eq('grupo_protocolo', slug);
            if (error) throw error;
        } else {
            const { error } = await supabase.from('grupos_fase')
                .upsert({ perro_id: state.perroId, grupo_protocolo: slug, fase, actualizado_en: new Date().toISOString() },
                        { onConflict: 'perro_id,grupo_protocolo' });
            if (error) throw error;
        }
        if (cont) cont.classList.remove('open');
        await renderEjerciciosActivos();
    } catch (e) {
        console.error('[perro] error guardando fase:', e);
        alert('No se pudo guardar la fase. Inténtalo de nuevo.');
    }
}

async function guardarGrupo(asignadoId, slug) {
    const cont = document.getElementById('selector-grupo');
    try {
        const { error } = await supabase
            .from('ejercicios_asignados')
            .update({ grupo_protocolo: slug, actualizado_en: new Date().toISOString() })
            .eq('id', asignadoId);
        if (error) throw error;
        if (cont) cont.classList.remove('open');
        await renderEjerciciosActivos();
    } catch (e) {
        console.error('[perro] error guardando grupo:', e);
        alert('No se pudo guardar el grupo. Inténtalo de nuevo.');
    }
}

function toggleHistoria(btn) {
    const card = btn.closest('.ejercicio-activo-card');
    const hist = card?.querySelector('.progresion-historia');
    if (!hist) return;
    if (hist.hasAttribute('hidden')) {
        hist.removeAttribute('hidden');
        btn.textContent = 'Ocultar pasos anteriores';
        btn.setAttribute('aria-expanded', 'true');
    } else {
        hist.setAttribute('hidden', '');
        btn.textContent = 'Ver pasos anteriores';
        btn.setAttribute('aria-expanded', 'false');
    }
}

// Borra la fila vigente de un renglón con historia: la fila a la que apuntaba
// pasa a ser vigente. Solo se ofrece en renglones con ≥2 pasos.
async function borrarUltimoPaso(btn) {
    const card = btn.closest('.ejercicio-activo-card');
    const vigenteId = card?.dataset.vigenteId;
    if (!vigenteId) return;
    if (!confirm('¿Borrar este paso? El renglón vuelve al ejercicio anterior.')) return;

    btn.disabled = true;
    try {
        const { error } = await supabase
            .from('ejercicios_asignados')
            .delete()
            .eq('id', vigenteId);
        if (error) throw error;
        toast('Paso borrado');
        await renderEjerciciosActivos();
    } catch (err) {
        console.error('[perro] error borrando paso:', err);
        btn.disabled = false;
        toast('No se pudo borrar el paso', 'error');
    }
}

async function onTogglePrincipal(btn) {
    const ejercicioId = btn.dataset.ejercicioId;
    if (!ejercicioId) return;

    const asignadoId = btn.dataset.asignadoId || '';
    const pasoPrevio = btn.dataset.pasoPrevio || '';

    // Está activo → lo pausamos (off). Optimistic UI.
    btn.setAttribute('aria-checked', 'false');
    btn.disabled = true;

    try {
        if (asignadoId) await pausarAsignacion(asignadoId);
        else await toggleOff(state.perroId, ejercicioId);
        const prev = state.asignados.get(ejercicioId) || {};
        state.asignados.set(ejercicioId, { ...prev, activo: false });
        toast(pasoPrevio
            ? `Paso pausado · vuelve a "${pasoPrevio}"`
            : 'Ejercicio pausado');
        // El ítem desaparece de la lista de activos: refrescamos.
        await renderEjerciciosActivos();
    } catch (err) {
        console.error('[perro] toggle off principal falló:', err);
        btn.setAttribute('aria-checked', 'true');
        btn.disabled = false;
        toast('No se pudo pausar el ejercicio', 'error');
    }
}

// ===================== Reordenar renglones =====================

function bindReordenar() {
    document.getElementById('abrir-reordenar')
        ?.addEventListener('click', entrarModoReordenar);
    document.getElementById('btn-finalizar-reordenar')
        ?.addEventListener('click', finalizarReordenar);
}

// Lee el orden actual de renglones (vigente-ids) según el DOM.
function leerOrdenRenglones() {
    return [...document.querySelectorAll('#ejercicios-lista .ejercicio-activo-card')]
        .map((card) => card.dataset.vigenteId);
}

function entrarModoReordenar() {
    state.modoReordenar = true;
    state.reordenInicial = leerOrdenRenglones();

    document.getElementById('ejercicios-lista').classList.add('modo-reordenar');
    document.getElementById('abrir-reordenar').setAttribute('hidden', '');
    document.getElementById('abrir-pausados').setAttribute('hidden', '');
    document.getElementById('abrir-modal-ejercicios').setAttribute('hidden', '');
    document.getElementById('btn-finalizar-reordenar').removeAttribute('hidden');
    document.querySelectorAll('.subtab').forEach((b) => { b.disabled = true; });

    actualizarFlechasReordenar();
    pushHistoriaUI();
}

function salirModoReordenar() {
    state.modoReordenar = false;
    state.reordenInicial = null;

    document.getElementById('ejercicios-lista').classList.remove('modo-reordenar');
    document.getElementById('abrir-modal-ejercicios').removeAttribute('hidden');
    document.getElementById('abrir-pausados').removeAttribute('hidden');
    document.getElementById('btn-finalizar-reordenar').setAttribute('hidden', '');
    document.querySelectorAll('.subtab').forEach((b) => { b.disabled = false; });

    // "Reordenar" vuelve a estar disponible si el render no lo refresca después.
    const n = document.querySelectorAll('#ejercicios-lista .ejercicio-activo-card').length;
    document.getElementById('abrir-reordenar').toggleAttribute('hidden', n < 2);

    consumirHistoriaUI();
}

// Deshabilita ▲ en la primera tarjeta y ▼ en la última.
function actualizarFlechasReordenar() {
    // Por cada contenedor de tarjetas (lista plana, o el cuerpo de cada grupo),
    // deshabilita ▲ en la primera y ▼ en la última. Así, agrupado, se reordena
    // dentro de cada protocolo.
    const contenedores = new Set();
    document.querySelectorAll('#ejercicios-lista .ejercicio-activo-card')
        .forEach((c) => { if (c.parentNode) contenedores.add(c.parentNode); });
    contenedores.forEach((cont) => {
        const cards = [...cont.children].filter((c) => c.classList.contains('ejercicio-activo-card'));
        cards.forEach((card, i) => {
            const subir = card.querySelector('[data-mover="subir"]');
            const bajar = card.querySelector('[data-mover="bajar"]');
            if (subir) subir.disabled = i === 0;
            if (bajar) bajar.disabled = i === cards.length - 1;
        });
    });
}

// Mueve la tarjeta en el DOM. Todavía no persiste nada.
function moverRenglon(btn, dir) {
    const card = btn.closest('.ejercicio-activo-card');
    if (!card) return;
    // Solo movemos entre tarjetas hermanas (dentro del mismo grupo/cuerpo);
    // nunca cruzamos un encabezado de grupo.
    if (dir === 'subir') {
        const prev = card.previousElementSibling;
        if (prev && prev.classList.contains('ejercicio-activo-card')) card.parentNode.insertBefore(card, prev);
    } else {
        const next = card.nextElementSibling;
        if (next && next.classList.contains('ejercicio-activo-card')) card.parentNode.insertBefore(next, card);
    }
    actualizarFlechasReordenar();
}

async function finalizarReordenar() {
    const orden = leerOrdenRenglones();
    const inicial = state.reordenInicial || [];
    const sinCambios = orden.length === inicial.length
        && orden.every((id, i) => id === inicial[i]);

    if (sinCambios) {
        salirModoReordenar();
        return;
    }

    const btn = document.getElementById('btn-finalizar-reordenar');
    btn.disabled = true;
    try {
        const { error } = await supabase.rpc('reordenar_renglones', {
            p_perro_id: state.perroId,
            p_vigentes_ordenados: orden,
        });
        if (error) throw error;
        toast('Orden guardado');
        salirModoReordenar();
        await renderEjerciciosActivos();
    } catch (err) {
        console.error('[perro] error reordenando renglones:', err);
        toast('No se pudo guardar el orden', 'error');
        // Nos quedamos en modo reordenar para que se pueda reintentar.
    } finally {
        btn.disabled = false;
    }
}

// ═══════════════════════ Back navigation (botón atrás) ═══════════════════════
// Mismo patrón que admin.js: un "anchor" siempre en la historia; abrir una
// hoja/modal o entrar en modo reordenar suma una entrada. El handler de
// popstate decide, según la UI visible, qué hace el back físico.

let navegandoPorPopstate = false;
let cierreUiPendiente = false;
let saliendoDePerro = false;

function bindBackNavigation() {
    if (window.__perroBackNavBound) return;
    window.__perroBackNavBound = true;

    // Anchor inicial: el primer back físico dispara popstate en vez de salir.
    history.pushState({ pdli: 'anchor' }, '');

    window.addEventListener('popstate', () => {
        if (saliendoDePerro) return;   // ya estamos volviendo al cliente

        // Back originado por un cierre desde la UI: solo consumir y re-anclar.
        if (cierreUiPendiente) {
            cierreUiPendiente = false;
            history.pushState({ pdli: 'anchor' }, '');
            return;
        }

        // Prioridad 1: hoja/modal abierta o modo reordenar → cerrar / salir.
        if (hayUiAbierta()) {
            history.pushState({ pdli: 'anchor' }, '');
            navegandoPorPopstate = true;
            try { cerrarUiAbierta(); } finally { navegandoPorPopstate = false; }
            return;
        }

        // Prioridad 2: nada abierto → a Agenda, siempre.
        //
        // Las pestañas y sub-pestañas NO consumen el botón atrás (01/09/2026).
        // Antes lo hacían y salir desde "Ejercicios > Tareas" costaba tres
        // toques que no movían de pantalla: se sentía como un paseo. Ahora
        // atrás siempre significa lo mismo — cerrar lo que esté abierto, o
        // volver una pantalla — y para cambiar de pestaña están las pestañas.
        saliendoDePerro = true;
        irAdmin(DESDE ? `./manada.html#aviso-${DESDE}` : '/clases/admin/index.html');
    });
}

// ¿Hay una hoja/modal abierta o el modo reordenar activo?
function hayUiAbierta() {
    const cat = document.getElementById('modal-ejercicios');
    const pau = document.getElementById('modal-pausados');
    const fre = document.getElementById('modal-frecuencia');
    const not = document.getElementById('modal-notas-ejercicio');
    const reg = document.getElementById('selector-registro');
    const gru = document.getElementById('selector-grupo');
    return (cat && !cat.hasAttribute('hidden'))
        || (pau && !pau.hasAttribute('hidden'))
        || (fre && !fre.hasAttribute('hidden'))
        || (not && !not.hasAttribute('hidden'))
        || (reg && !reg.hidden)
        || (gru && !gru.hidden)
        || state.modoReordenar === true;
}

// Cierra la primera UI abierta que encuentre (solo hay una a la vez).
function cerrarUiAbierta() {
    const cat = document.getElementById('modal-ejercicios');
    const pau = document.getElementById('modal-pausados');
    const fre = document.getElementById('modal-frecuencia');
    const not = document.getElementById('modal-notas-ejercicio');
    if (cat && !cat.hasAttribute('hidden')) { cerrarModal(); return; }
    if (pau && !pau.hasAttribute('hidden')) { cerrarSheetPausados(); return; }
    if (fre && !fre.hasAttribute('hidden')) { cerrarModalFrecuencia(); return; }
    if (not && !not.hasAttribute('hidden')) { cerrarNotasEjercicio(); return; }
    const reg = document.getElementById('selector-registro');
    if (reg && !reg.hidden) { reg.hidden = true; reg.innerHTML = ''; return; }
    const gru = document.getElementById('selector-grupo');
    if (gru && !gru.hidden) { gru.hidden = true; gru.innerHTML = ''; return; }
    if (state.modoReordenar) { salirModoReordenar(); return; }
}

// Al abrir una hoja/modal o entrar en modo reordenar: sumamos una entrada al
// historial para que el back físico la consuma (salvo que el cambio venga
// de un popstate, donde el handler ya re-ancló).
function pushHistoriaUI() {
    if (!navegandoPorPopstate) {
        history.pushState({ pdli: 'perro-ui' }, '');
    }
}

// Al cerrar desde la UI (X, backdrop, swipe, botón): consumimos la entrada
// que sumamos al abrir. cierreUiPendiente evita que el handler haga de más.
function consumirHistoriaUI() {
    if (!navegandoPorPopstate) {
        cierreUiPendiente = true;
        history.back();
    }
}

// ===================== Bottom sheet =====================

function bindModal() {
    document.getElementById('abrir-modal-ejercicios').addEventListener('click', abrirModal);

    const modal = document.getElementById('modal-ejercicios');
    modal.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) cerrarModal();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !modal.hasAttribute('hidden')) cerrarModal();
    });

    document.getElementById('modal-search').addEventListener('input', (e) => {
        state.modalSearch = e.target.value.trim().toLowerCase();
        renderModalLista();
    });

    document.getElementById('modal-filtros').addEventListener('click', (e) => {
        const chip = e.target.closest('.chip');
        if (!chip) return;
        const cat = chip.dataset.cat;
        if (!cat || cat === state.modalCatFilter) return;
        state.modalCatFilter = cat;
        document.querySelectorAll('#modal-filtros .chip').forEach((c) => {
            const active = c === chip;
            c.classList.toggle('is-active', active);
            c.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        renderModalLista();
    });

    bindSwipeClose('modal-handle', 'modal-ejercicios', cerrarModal);
}

// Apertura normal: toggles ON/OFF sobre el catálogo.
async function abrirModal() {
    state.progresionContext = null;
    await abrirSheetCatalogo('Agregar ejercicios');
}

// Apertura en modo progresión: tocar un ejercicio lo inserta como nuevo
// paso del renglón sobre el que se abrió (hereda posicion_rutina, apunta
// con progresa_de al vigente actual).
async function abrirModalProgresion(btn) {
    const card = btn.closest('.ejercicio-activo-card');
    if (!card || !card.dataset.vigenteId) return;
    state.progresionContext = {
        vigenteId: card.dataset.vigenteId,
        posicion: Number(card.dataset.posicion),
    };
    await abrirSheetCatalogo('Agregar progresión');
}

async function abrirSheetCatalogo(titulo) {
    const modal = document.getElementById('modal-ejercicios');
    const lista = document.getElementById('modal-lista');
    const tituloEl = document.getElementById('modal-titulo');
    if (tituloEl) tituloEl.textContent = titulo;

    // Reset de filtros y búsqueda al abrir.
    state.modalSearch = '';
    state.modalCatFilter = 'todos';
    document.getElementById('modal-search').value = '';
    document.querySelectorAll('#modal-filtros .chip').forEach((c) => {
        const active = c.dataset.cat === 'todos';
        c.classList.toggle('is-active', active);
        c.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    lista.innerHTML = '<p class="muted modal-lista__empty">Cargando catálogo…</p>';

    modal.removeAttribute('hidden');
    modal.setAttribute('aria-hidden', 'false');
    // Forzar reflow antes de aplicar la clase para que la transición se vea.
    requestAnimationFrame(() => modal.classList.add('is-open'));
    document.body.style.overflow = 'hidden';
    pushHistoriaUI();

    try {
        await Promise.all([cargarCatalogo(), cargarAsignados()]);
        renderModalLista();
    } catch (err) {
        console.error('[perro] error cargando modal:', err);
        lista.innerHTML = '<p class="muted modal-lista__empty">Error cargando el catálogo. Cerrá y reintentá.</p>';
    }
}

function cerrarModal() {
    const modal = document.getElementById('modal-ejercicios');
    if (modal.hasAttribute('hidden')) return;
    consumirHistoriaUI();
    const panel = modal.querySelector('.bottom-sheet__panel');

    // Limpiamos cualquier transform de drag pendiente.
    panel.style.transform = '';
    panel.style.transition = '';

    modal.classList.remove('is-open');
    document.body.style.overflow = '';
    state.progresionContext = null;

    setTimeout(() => {
        modal.setAttribute('hidden', '');
        modal.setAttribute('aria-hidden', 'true');
        // Refrescamos el panel de rutina que esté activo (Ejercicios o Herramientas).
        refrescarPanelActivo();
    }, 300);
}

async function cargarCatalogo() {
    if (state.catalogo) return; // cache
    const { data, error } = await supabase
        .from('ejercicios')
        .select('id, codigo, nombre, descripcion, categoria, orden_catalogo, bases')
        .eq('activo', true)
        .order('categoria', { ascending: true })
        .order('orden_catalogo', { ascending: true });

    if (error) {
        console.error('[perro] error cargando catálogo:', error);
        throw error;
    }
    state.catalogo = data || [];
}

async function cargarAsignados() {
    const { data, error } = await supabase
        .from('ejercicios_asignados')
        .select('ejercicio_id, activo, posicion_rutina')
        .eq('perro_id', state.perroId);

    if (error) {
        console.error('[perro] error cargando asignados:', error);
        throw error;
    }

    state.asignados = new Map();
    (data || []).forEach((a) => {
        state.asignados.set(a.ejercicio_id, {
            activo: !!a.activo,
            posicion_rutina: a.posicion_rutina,
        });
    });
}

function renderModalLista() {
    const lista = document.getElementById('modal-lista');
    if (!state.catalogo) return;

    const filtrados = state.catalogo.filter((ej) => {
        if (state.modalCatFilter !== 'todos' && ej.categoria !== state.modalCatFilter) return false;
        if (state.modalSearch) {
            const haystack = `${ej.nombre || ''} ${ej.descripcion || ''}`.toLowerCase();
            if (!haystack.includes(state.modalSearch)) return false;
        }
        return true;
    });

    if (filtrados.length === 0) {
        lista.innerHTML = '<p class="muted modal-lista__empty">No hay ejercicios para este filtro.</p>';
        return;
    }

    const enProgresion = !!state.progresionContext;
    lista.innerHTML = filtrados
        .map((ej) => (enProgresion ? renderModalRowProgresion(ej) : renderModalRow(ej)))
        .join('');

    if (enProgresion) {
        lista.querySelectorAll('.modal-row--progresion').forEach((btn) => {
            btn.addEventListener('click', () => onSeleccionarProgresion(btn));
        });
    } else {
        lista.querySelectorAll('.toggle').forEach((btn) => {
            btn.addEventListener('click', () => onToggleModal(btn));
        });
    }
}

// Columnas del SC-grama que levanta la ficha (f1, e4, s3...). Uso interno de
// Charly: solo se pinta en el admin, nunca sale a la app de cliente.
function basesTag(ej) {
    return Array.isArray(ej.bases) && ej.bases.length
        ? `<span class="bases-tag" title="Columnas que levanta">${escapeHTML(ej.bases.join(' '))}</span>`
        : '';
}

function renderModalRow(ej) {
    const id = ej.id;
    const nombre = escapeHTML(ej.nombre || 'Sin nombre');
    const desc = ej.descripcion ? escapeHTML(ej.descripcion) : '';
    const categoria = ej.categoria || 'ejercicio';
    const asignado = state.asignados.get(id);
    const isOn = !!asignado?.activo;

    return `
        <article class="modal-row" role="listitem">
            <div class="modal-row__info">
                <span class="modal-row__nombre">${nombre}</span>
                <span class="cat-chip cat-chip--${escapeHTML(categoria)} cat-chip--mini">${escapeHTML(CATEGORIA_LABEL[categoria] || categoria)}</span>
                ${basesTag(ej)}
                ${desc ? `<span class="modal-row__desc">${desc}</span>` : ''}
            </div>
            <button type="button" class="toggle" role="switch" aria-checked="${isOn}" aria-label="${isOn ? 'Pausar' : 'Activar'} ${nombre}" data-ejercicio-id="${escapeHTML(id)}">
                <span class="toggle-thumb"></span>
            </button>
        </article>
    `;
}

async function onToggleModal(btn) {
    const ejercicioId = btn.dataset.ejercicioId;
    if (!ejercicioId) return;

    const wasOn = btn.getAttribute('aria-checked') === 'true';
    const target = !wasOn;

    // Optimistic UI
    btn.setAttribute('aria-checked', target ? 'true' : 'false');
    btn.disabled = true;

    try {
        if (target) {
            await toggleOn(state.perroId, ejercicioId);
            const prev = state.asignados.get(ejercicioId);
            state.asignados.set(ejercicioId, {
                activo: true,
                posicion_rutina: prev?.posicion_rutina ?? null,
            });
            toast('Ejercicio activado');
        } else {
            await toggleOff(state.perroId, ejercicioId);
            const prev = state.asignados.get(ejercicioId) || {};
            state.asignados.set(ejercicioId, { ...prev, activo: false });
            toast('Ejercicio pausado');
        }
    } catch (err) {
        console.error('[perro] toggle modal falló:', err);
        btn.setAttribute('aria-checked', wasOn ? 'true' : 'false');
        toast('No se pudo guardar el cambio', 'error');
    } finally {
        btn.disabled = false;
    }
}

// ===================== Modo progresión =====================

function renderModalRowProgresion(ej) {
    const id = ej.id;
    const nombre = escapeHTML(ej.nombre || 'Sin nombre');
    const desc = ej.descripcion ? escapeHTML(ej.descripcion) : '';
    const categoria = ej.categoria || 'ejercicio';

    // El perro ya tiene este ejercicio (activo o en pausa): no se puede volver
    // a insertar — chocaría con el UNIQUE (perro_id, ejercicio_id). Se muestra
    // apagado y no clickeable.
    const ocupado = state.asignados.has(ej.id);
    const sufijo = ocupado
        ? '<span class="modal-row__ocupada">Ya está en la rutina</span>'
        : '<span class="modal-row__add" aria-hidden="true">+</span>';

    return `
        <button type="button" class="modal-row modal-row--progresion${ocupado ? ' modal-row--ocupada' : ''}" role="listitem" data-ejercicio-id="${escapeHTML(id)}"${ocupado ? ' disabled' : ''}>
            <div class="modal-row__info">
                <span class="modal-row__nombre">${nombre}</span>
                <span class="cat-chip cat-chip--${escapeHTML(categoria)} cat-chip--mini">${escapeHTML(CATEGORIA_LABEL[categoria] || categoria)}</span>
                ${basesTag(ej)}
                ${desc ? `<span class="modal-row__desc">${desc}</span>` : ''}
            </div>
            ${sufijo}
        </button>
    `;
}

// Inserta el ejercicio elegido como nuevo paso del renglón: hereda
// posicion_rutina del vigente y lo apunta con progresa_de. El que era
// vigente queda superado solo (nadie más lo necesita marcar).
async function onSeleccionarProgresion(btn) {
    const ejercicioId = btn.dataset.ejercicioId;
    const ctx = state.progresionContext;
    if (!ejercicioId || !ctx || !ctx.vigenteId) return;

    btn.disabled = true;
    try {
        const { error } = await supabase
            .from('ejercicios_asignados')
            .insert({
                perro_id: state.perroId,
                ejercicio_id: ejercicioId,
                activo: true,
                posicion_rutina: ctx.posicion,
                progresa_de: ctx.vigenteId,
                actualizado_en: new Date().toISOString(),
            });
        if (error) throw error;
        toast('Progresión agregada');
        cerrarModal();
    } catch (err) {
        console.error('[perro] error agregando progresión:', err);
        btn.disabled = false;
        toast('No se pudo agregar la progresión', 'error');
    }
}

// ===================== Lógica DB de toggle =====================

async function toggleOn(perroId, ejercicioId) {
    // Si ya existe la fila, UPDATE activo=true (mantiene posicion_rutina);
    // si no, INSERT con posicion_rutina = MAX(perro)+1 (o 0 si no hay).
    const { data: existing, error: e1 } = await supabase
        .from('ejercicios_asignados')
        .select('perro_id, ejercicio_id, posicion_rutina')
        .eq('perro_id', perroId)
        .eq('ejercicio_id', ejercicioId)
        .maybeSingle();

    if (e1) throw e1;

    const ahora = new Date().toISOString();

    if (existing) {
        const { error } = await supabase
            .from('ejercicios_asignados')
            .update({ activo: true, actualizado_en: ahora })
            .eq('perro_id', perroId)
            .eq('ejercicio_id', ejercicioId);
        if (error) throw error;
        return;
    }

    // Calculamos siguiente posicion_rutina entre todos los del perro
    // (incluyendo pausados, para mantener un orden estable y sin colisiones).
    const { data: maxRow, error: e2 } = await supabase
        .from('ejercicios_asignados')
        .select('posicion_rutina')
        .eq('perro_id', perroId)
        .order('posicion_rutina', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (e2) throw e2;
    const nextPos = (maxRow?.posicion_rutina ?? -1) + 1;

    const { error: e3 } = await supabase
        .from('ejercicios_asignados')
        .insert({
            perro_id: perroId,
            ejercicio_id: ejercicioId,
            activo: true,
            posicion_rutina: nextPos,
            actualizado_en: ahora,
        });
    if (e3) throw e3;
}

// Pausa UNA asignación por su fila. Por fila y no por ejercicio: en una
// progresión, el mismo ejercicio podría estar en más de un paso y hay que
// apagar exactamente el que se tocó.
async function pausarAsignacion(id) {
    const { error } = await supabase
        .from('ejercicios_asignados')
        .update({ activo: false, actualizado_en: new Date().toISOString() })
        .eq('id', id);
    if (error) throw error;
}

async function toggleOff(perroId, ejercicioId) {
    const { error } = await supabase
        .from('ejercicios_asignados')
        .update({ activo: false, actualizado_en: new Date().toISOString() })
        .eq('perro_id', perroId)
        .eq('ejercicio_id', ejercicioId);
    if (error) throw error;
}

// ===================== Swipe-to-close del bottom sheet =====================

function bindSwipeClose(handleId, modalId, onClose) {
    const handle = document.getElementById(handleId);
    const modal = document.getElementById(modalId);
    if (!handle || !modal) return;
    const panel = modal.querySelector('.bottom-sheet__panel');

    let startY = 0;
    let currentY = 0;
    let dragging = false;

    handle.addEventListener('touchstart', (e) => {
        if (modal.hasAttribute('hidden')) return;
        startY = e.touches[0].clientY;
        currentY = 0;
        dragging = true;
        panel.style.transition = 'none';
    }, { passive: true });

    handle.addEventListener('touchmove', (e) => {
        if (!dragging) return;
        const dy = e.touches[0].clientY - startY;
        currentY = dy < 0 ? 0 : dy;
        panel.style.transform = `translateY(${currentY}px)`;
    }, { passive: true });

    handle.addEventListener('touchend', () => {
        if (!dragging) return;
        dragging = false;
        panel.style.transition = '';
        if (currentY > 100) {
            onClose();
        } else {
            panel.style.transform = '';
        }
        currentY = 0;
    });

    handle.addEventListener('touchcancel', () => {
        if (!dragging) return;
        dragging = false;
        panel.style.transition = '';
        panel.style.transform = '';
        currentY = 0;
    });
}

// ===================== Hoja de ejercicios pausados =====================

function bindPausados() {
    document.getElementById('abrir-pausados')
        ?.addEventListener('click', abrirSheetPausados);

    const modal = document.getElementById('modal-pausados');
    modal.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) cerrarSheetPausados();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !modal.hasAttribute('hidden')) cerrarSheetPausados();
    });

    bindSwipeClose('modal-pausados-handle', 'modal-pausados', cerrarSheetPausados);
}

function abrirSheetPausados() {
    const modal = document.getElementById('modal-pausados');
    modal.removeAttribute('hidden');
    modal.setAttribute('aria-hidden', 'false');
    // Forzar reflow antes de aplicar la clase para que la transición se vea.
    requestAnimationFrame(() => modal.classList.add('is-open'));
    document.body.style.overflow = 'hidden';
    pushHistoriaUI();
    cargarYRenderPausados();
}

function cerrarSheetPausados() {
    const modal = document.getElementById('modal-pausados');
    if (modal.hasAttribute('hidden')) return;
    consumirHistoriaUI();
    const panel = modal.querySelector('.bottom-sheet__panel');

    // Limpiamos cualquier transform de drag pendiente.
    panel.style.transform = '';
    panel.style.transition = '';

    modal.classList.remove('is-open');
    document.body.style.overflow = '';

    setTimeout(() => {
        modal.setAttribute('hidden', '');
        modal.setAttribute('aria-hidden', 'true');
    }, 300);
}

// ===================== Hoja de frecuencia semanal =====================

function bindFrecuencia() {
    const modal = document.getElementById('modal-frecuencia');
    if (!modal) return;

    modal.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) cerrarModalFrecuencia();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !modal.hasAttribute('hidden')) cerrarModalFrecuencia();
    });

    document.getElementById('frecuencia-guardar')
        ?.addEventListener('click', guardarFrecuencia);
    document.getElementById('frecuencia-quitar')
        ?.addEventListener('click', quitarFrecuencia);

    bindSwipeClose('frecuencia-handle', 'modal-frecuencia', cerrarModalFrecuencia);
}

function abrirModalFrecuencia({ asignadoId, ejercicioNombre, minSem, maxDia, valorComida, dificultad, objetivoSeg, objetivoDistancia, repsMin, repsMax, campos, categoria }) {
    const modal = document.getElementById('modal-frecuencia');
    if (!modal || !asignadoId) return;

    state.frecuenciaContext = { asignadoId, ejercicioNombre };

    const tituloEj = document.getElementById('frecuencia-ejercicio');
    if (tituloEj) tituloEj.textContent = ejercicioNombre || '';

    const setInput = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = (val == null ? '' : String(val));
    };
    setInput('frecuencia-min-sem', minSem);
    setInput('frecuencia-max-dia', maxDia);
    setInput('frecuencia-valor-comida', valorComida);
    setInput('frecuencia-dificultad', dificultad);
    // Prefijamos ambos objetivos aunque uno esté oculto: así el guardado
    // hace round-trip del valor del campo que no aplica, sin pisarlo.
    // objetivo_seg vive en segundos en la base; en la UI lo partimos en
    // minutos + segundos (la base no se toca, sigue guardando el total).
    const segTotal = (objetivoSeg == null) ? null : Number(objetivoSeg);
    setInput('frecuencia-objetivo-min', segTotal == null ? null : Math.floor(segTotal / 60));
    setInput('frecuencia-objetivo-seg', segTotal == null ? null : (segTotal % 60));
    setInput('frecuencia-objetivo-distancia', objetivoDistancia);
    setInput('frecuencia-reps-min', repsMin);
    setInput('frecuencia-reps-max', repsMax);

    // Valor de comida, dificultad y reps sugeridas solo aplican a ejercicios
    // de entrenamiento; en herramientas y tareas no se muestran.
    const esEjercicio = (categoria === 'ejercicio');
    const specsPareja = document.getElementById('frecuencia-specs-pareja');
    if (specsPareja) specsPareja.hidden = !esEjercicio;
    const repsField = document.getElementById('frecuencia-reps-field');
    if (repsField) repsField.hidden = !esEjercicio;

    // El objetivo de marca depende de los campos del ejercicio: tiempo →
    // segundos, distancia → pasos, ninguno → no se muestra.
    const cs = Array.isArray(campos) ? campos : [];
    const usaTiempo = cs.includes('tiempo_total') || cs.includes('tiempo_parcial');
    const usaDistancia = cs.includes('distancia');
    const segField = document.getElementById('frecuencia-objetivo-seg-field');
    const distField = document.getElementById('frecuencia-objetivo-distancia-field');
    if (segField) segField.hidden = !usaTiempo;
    if (distField) distField.hidden = !usaDistancia;

    // El encabezado "Specs del ejercicio" solo tiene sentido si se muestra
    // algún input de spec (valor/dificultad o algún objetivo).
    const specsTitulo = document.getElementById('frecuencia-specs-titulo');
    if (specsTitulo) specsTitulo.hidden = !(esEjercicio || usaTiempo || usaDistancia);

    const err = document.getElementById('frecuencia-error');
    if (err) { err.textContent = ''; err.hidden = true; }
    const warn = document.getElementById('frecuencia-warning');
    if (warn) { warn.textContent = ''; warn.hidden = true; }

    // Warning blando reactivo al tipear: si min > max*7, avisamos sin
    // bloquear. Lo bindeamos cada vez que se abre el modal porque los
    // inputs viven dentro del bottom-sheet.
    const inMin = document.getElementById('frecuencia-min-sem');
    const inMax = document.getElementById('frecuencia-max-dia');
    const recalc = () => {
        if (!warn) return;
        const minVal = inMin.value === '' ? null : Number(inMin.value);
        const maxVal = inMax.value === '' ? null : Number(inMax.value);
        const w = warningMinSupeaTope(minVal, maxVal);
        if (w) { warn.textContent = w; warn.hidden = false; }
        else   { warn.textContent = ''; warn.hidden = true; }
    };
    inMin?.addEventListener('input', recalc);
    inMax?.addEventListener('input', recalc);
    recalc();

    const btnQuitar = document.getElementById('frecuencia-quitar');
    if (btnQuitar) {
        const hayAlguno = (minSem != null || maxDia != null
            || valorComida != null || dificultad != null
            || objetivoSeg != null || objetivoDistancia != null);
        if (hayAlguno) btnQuitar.removeAttribute('hidden');
        else btnQuitar.setAttribute('hidden', '');
    }

    modal.removeAttribute('hidden');
    modal.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => modal.classList.add('is-open'));
    document.body.style.overflow = 'hidden';
    pushHistoriaUI();
}

function cerrarModalFrecuencia() {
    const modal = document.getElementById('modal-frecuencia');
    if (!modal || modal.hasAttribute('hidden')) return;
    consumirHistoriaUI();
    const panel = modal.querySelector('.bottom-sheet__panel');

    panel.style.transform = '';
    panel.style.transition = '';

    modal.classList.remove('is-open');
    document.body.style.overflow = '';
    state.frecuenciaContext = null;

    setTimeout(() => {
        modal.setAttribute('hidden', '');
        modal.setAttribute('aria-hidden', 'true');
    }, 300);
}

// Parsea un input numérico opcional: '' → null; resto entero ≥ 0.
function parseInputFrecuencia(raw) {
    if (raw === '') return { ok: true, value: null };
    const n = Number(raw);
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
        return { ok: false };
    }
    return { ok: true, value: n };
}

// Lee y valida los inputs del modal. Devuelve { ok, valores, error } donde
// valores = { minSem, maxDia, valorComida, dificultad, objetivoSeg,
// objetivoDistancia }. La advertencia "min > max*7" es blanda y se muestra
// inline durante el tipeo (no bloquea el guardado). Los <select> de escala
// 1-5 solo ofrecen '' o 1-5, así que no necesitan validación de rango.
function leerYValidarFrecuencia() {
    const pMinSem = parseInputFrecuencia(document.getElementById('frecuencia-min-sem').value.trim());
    const pMaxDia = parseInputFrecuencia(document.getElementById('frecuencia-max-dia').value.trim());
    const pObjDist = parseInputFrecuencia(document.getElementById('frecuencia-objetivo-distancia').value.trim());

    if (!pMinSem.ok || !pMaxDia.ok || !pObjDist.ok) {
        return { ok: false, error: 'Los valores deben ser números enteros.' };
    }

    // Objetivo de tiempo: dos inputs min + seg que se combinan al total en
    // segundos (lo que guarda la base). Vacíos los dos → NULL. Mismo criterio
    // que el reporte del cliente: enteros ≥ 0 y segundos 0-59.
    const rawObjMin = document.getElementById('frecuencia-objetivo-min').value.trim();
    const rawObjSeg = document.getElementById('frecuencia-objetivo-seg').value.trim();
    let objetivoSeg = null;
    if (rawObjMin !== '' || rawObjSeg !== '') {
        const pMin = parseInputFrecuencia(rawObjMin);
        const pSeg = parseInputFrecuencia(rawObjSeg);
        if (!pMin.ok || !pSeg.ok) {
            return { ok: false, error: 'Los valores deben ser números enteros.' };
        }
        const segPart = pSeg.value ?? 0;
        if (segPart > 59) {
            return { ok: false, error: 'Los segundos deben estar entre 0 y 59.' };
        }
        objetivoSeg = (pMin.value ?? 0) * 60 + segPart;
    }

    // Repeticiones sugeridas: dos inputs enteros 1-99. Vacío = NULL. Si están
    // los dos y max < min, error (no se guarda).
    const parseReps = (raw) => {
        if (raw === '') return { ok: true, value: null };
        const n = Number(raw);
        if (!Number.isInteger(n) || n < 1 || n > 99) return { ok: false };
        return { ok: true, value: n };
    };
    const pRepsMin = parseReps(document.getElementById('frecuencia-reps-min').value.trim());
    const pRepsMax = parseReps(document.getElementById('frecuencia-reps-max').value.trim());
    if (!pRepsMin.ok || !pRepsMax.ok) {
        return { ok: false, error: 'Las repeticiones sugeridas deben ser enteros del 1 al 99.' };
    }
    if (pRepsMin.value != null && pRepsMax.value != null && pRepsMax.value < pRepsMin.value) {
        return { ok: false, error: 'El máximo de repeticiones no puede ser menor que el mínimo.' };
    }

    const rawComida = document.getElementById('frecuencia-valor-comida').value;
    const rawDif = document.getElementById('frecuencia-dificultad').value;
    return {
        ok: true,
        valores: {
            minSem: pMinSem.value,
            maxDia: pMaxDia.value,
            valorComida: rawComida === '' ? null : Number(rawComida),
            dificultad: rawDif === '' ? null : Number(rawDif),
            objetivoSeg: objetivoSeg,
            objetivoDistancia: pObjDist.value,
            repsMin: pRepsMin.value,
            repsMax: pRepsMax.value,
        },
    };
}

async function guardarFrecuencia() {
    const ctx = state.frecuenciaContext;
    const err = document.getElementById('frecuencia-error');
    if (!ctx?.asignadoId) return;

    const v = leerYValidarFrecuencia();
    if (!v.ok) {
        if (err) { err.textContent = v.error; err.hidden = false; }
        return;
    }

    await persistirFrecuencia(ctx.asignadoId, v.valores);
}

async function quitarFrecuencia() {
    const ctx = state.frecuenciaContext;
    if (!ctx?.asignadoId) return;
    await persistirFrecuencia(ctx.asignadoId, {
        minSem: null, maxDia: null,
        valorComida: null, dificultad: null,
        objetivoSeg: null, objetivoDistancia: null,
        repsMin: null, repsMax: null,
    });
}

async function persistirFrecuencia(asignadoId, valores) {
    const err = document.getElementById('frecuencia-error');
    const btnGuardar = document.getElementById('frecuencia-guardar');
    const btnQuitar = document.getElementById('frecuencia-quitar');
    if (btnGuardar) btnGuardar.disabled = true;
    if (btnQuitar) btnQuitar.disabled = true;

    try {
        const { error } = await supabase
            .from('ejercicios_asignados')
            .update({
                min_semanal: valores.minSem,
                max_diario: valores.maxDia,
                valor_comida: valores.valorComida,
                dificultad: valores.dificultad,
                objetivo_seg: valores.objetivoSeg,
                objetivo_distancia: valores.objetivoDistancia,
                reps_sugeridas_min: valores.repsMin,
                reps_sugeridas_max: valores.repsMax,
                actualizado_en: new Date().toISOString(),
            })
            .eq('id', asignadoId);
        if (error) throw error;

        cerrarModalFrecuencia();
        // Forzar refresh de la tab Progreso la próxima vez que se abra:
        // los targets cambiaron y eso afecta resumen + chips + racha.
        state.progresoAdminCargado = false;
        await renderEjerciciosActivos();
    } catch (e) {
        console.error('[perro] error guardando frecuencia:', e);
        if (err) { err.textContent = 'No se pudo guardar. Inténtalo de nuevo.'; err.hidden = false; }
    } finally {
        if (btnGuardar) btnGuardar.disabled = false;
        if (btnQuitar) btnQuitar.disabled = false;
    }
}

// ===================== Notas por ejercicio del cliente =====================

// Conteo de notas no leídas por ejercicio asignado activo del perro actual.
// El join inner por perro_id garantiza que solo traemos notas de este perro.
async function cargarNotasNoLeidasPorEjercicio() {
    _notasNoLeidasPorEjercicio.clear();
    try {
        const { data, error } = await supabase
            .from('mensajes')
            .select('ejercicio_asignado_id, ejercicios_asignados!inner(perro_id)')
            .eq('ejercicios_asignados.perro_id', state.perroId)
            .eq('leido_por_admin', false)
            .not('ejercicio_asignado_id', 'is', null);
        if (error) throw error;
        (data || []).forEach((m) => {
            const k = m.ejercicio_asignado_id;
            _notasNoLeidasPorEjercicio.set(k, (_notasNoLeidasPorEjercicio.get(k) || 0) + 1);
        });
    } catch (err) {
        console.error('[perro] notas no leídas:', err);
        // Defensivo: dejamos el mapa vacío para no romper el render.
    }
}

function bindNotasEjercicio() {
    const modal = document.getElementById('modal-notas-ejercicio');
    if (!modal) return;

    modal.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) cerrarNotasEjercicio();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !modal.hasAttribute('hidden')) cerrarNotasEjercicio();
    });

    bindSwipeClose('notas-ej-handle', 'modal-notas-ejercicio', cerrarNotasEjercicio);
}

async function abrirNotasEjercicio({ asignadoId, ejercicioNombre }) {
    const modal = document.getElementById('modal-notas-ejercicio');
    if (!modal || !asignadoId) return;

    state.notasEjContext = { asignadoId, ejercicioNombre };

    const subt = document.getElementById('notas-ej-subtitulo');
    if (subt) subt.textContent = ejercicioNombre || '';

    const loading = document.getElementById('notas-ej-loading');
    const empty = document.getElementById('notas-ej-empty');
    const lista = document.getElementById('notas-ej-lista');
    if (loading) loading.removeAttribute('hidden');
    if (empty) empty.setAttribute('hidden', '');
    if (lista) { lista.setAttribute('hidden', ''); lista.innerHTML = ''; }

    modal.removeAttribute('hidden');
    modal.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => modal.classList.add('is-open'));
    document.body.style.overflow = 'hidden';
    pushHistoriaUI();

    try {
        const { data, error } = await supabase
            .from('mensajes')
            .select('id, contenido, leido_por_admin, created_at')
            .eq('ejercicio_asignado_id', asignadoId)
            .order('created_at', { ascending: false });
        if (error) throw error;

        if (loading) loading.setAttribute('hidden', '');

        if (!data || data.length === 0) {
            if (empty) empty.removeAttribute('hidden');
            return;
        }

        if (lista) {
            lista.innerHTML = data.map(renderNotaEjItem).join('');
            lista.removeAttribute('hidden');
        }

        // Auto-marcar como leídas las no leídas.
        const idsNoLeidas = data.filter((m) => !m.leido_por_admin).map((m) => m.id);
        if (idsNoLeidas.length > 0) {
            const { error: errUpd } = await supabase
                .from('mensajes')
                .update({ leido_por_admin: true, leido_en: new Date().toISOString() })
                .in('id', idsNoLeidas);
            if (errUpd) {
                console.error('[perro] marcar notas leídas:', errUpd);
            } else {
                _notasNoLeidasPorEjercicio.set(asignadoId, 0);
                // Re-render para que el chip "N notas nuevas" desaparezca.
                await renderEjerciciosActivos();
            }
        }
    } catch (e) {
        console.error('[perro] notas ejercicio:', e);
        if (loading) loading.setAttribute('hidden', '');
        if (empty) {
            empty.removeAttribute('hidden');
            const p = empty.querySelector('p');
            if (p) p.textContent = 'No se pudieron cargar las notas. Cerrá y reintentá.';
        }
    }
}

function cerrarNotasEjercicio() {
    const modal = document.getElementById('modal-notas-ejercicio');
    if (!modal || modal.hasAttribute('hidden')) return;
    consumirHistoriaUI();
    const panel = modal.querySelector('.bottom-sheet__panel');
    panel.style.transform = '';
    panel.style.transition = '';

    modal.classList.remove('is-open');
    document.body.style.overflow = '';
    state.notasEjContext = null;

    setTimeout(() => {
        modal.setAttribute('hidden', '');
        modal.setAttribute('aria-hidden', 'true');
    }, 300);
}

function renderNotaEjItem(m) {
    // fmtFechaDia y fmtHora viven en el bloque de Histórico (mismo archivo).
    const fecha = fmtFechaDia(m.created_at);
    const hora = fmtHora(m.created_at);
    const claseNueva = m.leido_por_admin ? '' : ' is-nueva';
    const nuevoChip = m.leido_por_admin
        ? ''
        : '<span class="notas-ej-item__nuevo">Nueva</span>';
    return `
        <li class="notas-ej-item${claseNueva}">
            <div class="notas-ej-item__cab">
                <span class="notas-ej-item__fecha">${escapeHTML(fecha)}</span>
                <span class="notas-ej-item__hora">${escapeHTML(hora)}</span>
                ${nuevoChip}
            </div>
            <p class="notas-ej-item__contenido">${escapeHTML(m.contenido || '')}</p>
        </li>
    `;
}

async function cargarYRenderPausados() {
    const lista = document.getElementById('pausados-lista');
    lista.innerHTML = '<p class="muted modal-lista__empty">Cargando…</p>';

    const { data, error } = await supabase
        .from('ejercicios_asignados')
        .select('id, ejercicio_id, ejercicios (id, nombre, categoria)')
        .eq('perro_id', state.perroId)
        .eq('activo', false);

    if (error) {
        console.error('[perro] error cargando pausados:', error);
        lista.innerHTML = '<p class="muted modal-lista__empty">Error al cargar. Cerrá y reintentá.</p>';
        return;
    }

    const filas = data || [];
    if (!filas.length) {
        lista.innerHTML = '<p class="muted modal-lista__empty">No hay ejercicios pausados.</p>';
        return;
    }

    lista.innerHTML = filas.map(renderPausadoRow).join('');

    lista.querySelectorAll('[data-accion="reactivar"]').forEach((btn) => {
        btn.addEventListener('click', () => onReactivarPausado(btn));
    });
    lista.querySelectorAll('[data-accion="eliminar"]').forEach((btn) => {
        btn.addEventListener('click', () => onEliminarPausado(btn));
    });
}

function renderPausadoRow(row) {
    const ej = row.ejercicios;
    const nombre = escapeHTML(ej?.nombre || 'Sin nombre');
    const categoria = ej?.categoria || 'ejercicio';

    return `
        <article class="modal-row" role="listitem" data-id="${escapeHTML(row.id)}" data-ejercicio-id="${escapeHTML(row.ejercicio_id)}">
            <div class="modal-row__info">
                <span class="modal-row__nombre">${nombre}</span>
                <span class="cat-chip cat-chip--${escapeHTML(categoria)} cat-chip--mini">${escapeHTML(CATEGORIA_LABEL[categoria] || categoria)}</span>
            </div>
            <div class="pausado-acciones">
                <button type="button" class="pausado-btn" data-accion="reactivar">Reactivar</button>
                <button type="button" class="pausado-btn pausado-btn--danger" data-accion="eliminar">Eliminar</button>
            </div>
        </article>
    `;
}

// Reactiva un ejercicio pausado: vuelve a activo=true en su posición original.
async function onReactivarPausado(btn) {
    const row = btn.closest('.modal-row');
    const ejercicioId = row?.dataset.ejercicioId;
    if (!ejercicioId) return;

    btn.disabled = true;
    try {
        await toggleOn(state.perroId, ejercicioId);
        toast('Ejercicio reactivado');
        await cargarYRenderPausados();
        refrescarPanelActivo();
    } catch (err) {
        console.error('[perro] error reactivando pausado:', err);
        btn.disabled = false;
        toast('No se pudo reactivar', 'error');
    }
}

// Elimina de verdad la fila pausada (DELETE por id). Mismo patrón que
// borrarUltimoPaso. Los pausados son siempre renglones simples.
async function onEliminarPausado(btn) {
    const row = btn.closest('.modal-row');
    const id = row?.dataset.id;
    if (!id) return;
    if (!confirm('¿Eliminar este ejercicio de la rutina? No se puede deshacer.')) return;

    btn.disabled = true;
    try {
        const { error } = await supabase
            .from('ejercicios_asignados')
            .delete()
            .eq('id', id);
        if (error) throw error;
        toast('Ejercicio eliminado');
        await cargarYRenderPausados();
        refrescarPanelActivo();
    } catch (err) {
        console.error('[perro] error eliminando pausado:', err);
        btn.disabled = false;
        toast('No se pudo eliminar', 'error');
    }
}

// ===================== Tab Herramientas =====================

// Mismo patrón de token que renderEjerciciosActivos: si entre el await y la
// pintada llegó otra llamada (cambio de pestaña rápido), la primera abandona
// sin tocar el DOM.
let _renderHerramientasToken = 0;

async function renderHerramientas() {
    const myToken = ++_renderHerramientasToken;

    const loadingEl = document.getElementById('herramientas-loading');
    const emptyEl = document.getElementById('herramientas-empty');
    const listaEl = document.getElementById('herramientas-lista');
    if (!loadingEl || !emptyEl || !listaEl) return;

    loadingEl.removeAttribute('hidden');
    emptyEl.setAttribute('hidden', '');
    listaEl.setAttribute('hidden', '');
    listaEl.innerHTML = '';

    const { data, error } = await supabase
        .from('ejercicios_asignados')
        .select('id, ejercicio_id, posicion_rutina, estado_cliente, estado_actualizado_en, fotos_cliente, ejercicios (id, nombre, categoria)')
        .eq('perro_id', state.perroId)
        .eq('activo', true)
        .order('posicion_rutina', { ascending: true });

    if (myToken !== _renderHerramientasToken) return;

    loadingEl.setAttribute('hidden', '');

    if (error) {
        console.error('[perro] error cargando herramientas:', error);
        emptyEl.removeAttribute('hidden');
        return;
    }

    // Las herramientas no se encadenan: una fila = una herramienta.
    const herramientas = (data || []).filter(
        (row) => row.ejercicios?.categoria === 'herramienta',
    );

    if (!herramientas.length) {
        emptyEl.removeAttribute('hidden');
        return;
    }

    listaEl.removeAttribute('hidden');
    listaEl.innerHTML = herramientas.map(renderHerramientaCard).join('');
    listaEl.querySelectorAll('.toggle').forEach((btn) => {
        btn.addEventListener('click', () => onToggleHerramienta(btn));
    });
    pintarFotosClienteAdmin(listaEl);
}

function renderHerramientaCard(row) {
    const ej = row.ejercicios;
    if (!ej) return '';
    const nombre = escapeHTML(ej.nombre || 'Sin nombre');
    const categoria = ej.categoria || 'herramienta';

    // Lo que contestó el cliente en su app y las fotos que subió (29/12/2026:
    // se guardaban desde junio y esta pestaña no las mostraba).
    const fotos = Array.isArray(row.fotos_cliente) ? row.fotos_cliente : [];
    const desde = row.estado_actualizado_en
        ? new Date(row.estado_actualizado_en).toLocaleDateString('es-ES')
        : '';
    let clase = 'sin-marcar';
    let txt = 'Sin contestar';
    if (row.estado_cliente === 'tiene') {
        clase = fotos.length ? 'tiene' : 'sin-foto';
        txt = (desde ? `La tiene desde el ${desde}` : 'La tiene') + (fotos.length ? '' : ' · sin foto');
    } else if (row.estado_cliente === 'no') {
        clase = 'no-tiene';
        txt = desde ? `Aún no la tiene (${desde})` : 'Aún no la tiene';
    }
    const fotosHtml = fotos.length === 0 ? '' : `
        <div class="fotos-cli">${fotos.map((path) => `
            <a class="fotos-cli__i" data-foto-path="${escapeHTML(path)}" target="_blank" rel="noopener" title="Abrir la foto"><img alt="Foto del cliente"></a>`).join('')}
        </div>`;

    return `
        <li class="ejercicio-activo-card" data-ejercicio-id="${escapeHTML(ej.id)}">
            <div class="ejercicio-activo-top">
                <div class="ejercicio-activo-info">
                    <span class="ejercicio-activo-nombre">${nombre}</span>
                    <span class="cat-chip cat-chip--${escapeHTML(categoria)}">${escapeHTML(CATEGORIA_LABEL[categoria] || categoria)}</span>
                </div>
                <button type="button" class="toggle toggle--small" role="switch" aria-checked="true" aria-label="Pausar ${nombre}" data-ejercicio-id="${escapeHTML(ej.id)}">
                    <span class="toggle-thumb"></span>
                </button>
            </div>
            <div class="herramienta-estado herramienta-estado--${clase}">
                <span class="herramienta-estado__dot"></span>
                <span class="herramienta-estado__txt">${escapeHTML(txt)}</span>
            </div>
            ${fotosHtml}
        </li>
    `;
}

async function onToggleHerramienta(btn) {
    const ejercicioId = btn.dataset.ejercicioId;
    if (!ejercicioId) return;

    // Está activa → la pausamos (off). Optimistic UI.
    btn.setAttribute('aria-checked', 'false');
    btn.disabled = true;

    try {
        await toggleOff(state.perroId, ejercicioId);
        toast('Herramienta pausada');
        // Desaparece de la lista de activas: refrescamos.
        await renderHerramientas();
    } catch (err) {
        console.error('[perro] toggle off herramienta falló:', err);
        btn.setAttribute('aria-checked', 'true');
        btn.disabled = false;
        toast('No se pudo pausar la herramienta', 'error');
    }
}

function bindHerramientas() {
    document.getElementById('abrir-modal-herramientas')
        ?.addEventListener('click', abrirModalHerramienta);
    document.getElementById('abrir-pausados-herr')
        ?.addEventListener('click', abrirSheetPausados);
}

// Abre el bottom-sheet de catálogo (el mismo del panel Ejercicios) y lo deja
// pre-filtrado en la categoría herramienta. No toca la lógica del modal: reusa
// su apertura normal y después ajusta el filtro.
async function abrirModalHerramienta() {
    await abrirModal();
    // abrirModal dejó el título en "Agregar ejercicios"; lo ajustamos.
    const tituloEl = document.getElementById('modal-titulo');
    if (tituloEl) tituloEl.textContent = 'Agregar herramienta';
    state.modalCatFilter = 'herramienta';
    document.querySelectorAll('#modal-filtros .chip').forEach((c) => {
        const active = c.dataset.cat === 'herramienta';
        c.classList.toggle('is-active', active);
        c.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    renderModalLista();
}

// Re-renderiza el panel de rutina que esté activo (Ejercicios o Herramientas).
function refrescarPanelActivo() {
    const panel = document.querySelector('.tab-panel:not([hidden])')?.dataset.panel;
    if (panel === 'herramientas') renderHerramientas();
    else renderEjerciciosActivos();
}

// ===================== Toast =====================

let toastTimer = null;
function toast(msg, kind = 'info') {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('toast--info', 'toast--error');
    el.classList.add(kind === 'error' ? 'toast--error' : 'toast--info');
    el.removeAttribute('hidden');

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        el.setAttribute('hidden', '');
    }, 2200);
}

// ===================== Helpers =====================

function showScreen(name) {
    Object.entries(SCREENS).forEach(([key, el]) => {
        if (!el) return;
        if (key === name) el.removeAttribute('hidden');
        else el.setAttribute('hidden', '');
    });
}

function mostrarError(msg) {
    const el = document.getElementById('error-message');
    if (el) el.textContent = msg;
    showScreen('error');
}

function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
}

function escapeHTML(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ===================== Tab Bienestar y felicidad =====================

// Token incremental — mismo patrón que _renderEjerciciosToken: si entre el
// await del RPC y la pintada llegó otra llamada (cambio de tab rápido,
// rebote), la primera abandona sin tocar el DOM y evita el flicker
// "Cargando + empty + content visibles a la vez".
let _renderSaludToken = 0;

async function renderSaludPerro() {
    const myToken = ++_renderSaludToken;

    const loadingEl = document.getElementById('admin-salud-loading');
    const emptyEl = document.getElementById('admin-salud-empty');
    const contentEl = document.getElementById('admin-salud-content');
    if (!loadingEl || !emptyEl || !contentEl) return;

    loadingEl.removeAttribute('hidden');
    emptyEl.setAttribute('hidden', '');
    contentEl.setAttribute('hidden', '');

    if (!state.perroId) {
        loadingEl.setAttribute('hidden', '');
        emptyEl.removeAttribute('hidden');
        return;
    }

    const { data, error } = await supabase.rpc('listar_evaluaciones_perro', {
        p_perro_id: state.perroId,
    });

    // Si otra llamada ya tomó el control, dejamos que esa pinte.
    if (myToken !== _renderSaludToken) return;

    loadingEl.setAttribute('hidden', '');

    if (error) {
        console.error('[admin/perro] error cargando salud:', error);
        emptyEl.removeAttribute('hidden');
        return;
    }

    if (!data || data.length === 0) {
        emptyEl.removeAttribute('hidden');
        return;
    }

    const ultima = data[0];
    setText('admin-salud-fisica', ultima.score_fisica);
    setText('admin-salud-emocional', ultima.score_emocional);
    setText('admin-salud-social', ultima.score_social);
    setText('admin-salud-cognitiva', ultima.score_cognitiva);
    setText('admin-salud-total', ultima.score_total + '/100');
    setText('admin-salud-fecha', new Date(ultima.created_at).toLocaleString('es-ES'));

    document.getElementById('admin-salud-historico').innerHTML = data.map((ev) => `
        <li class="admin-salud-historico-item">
            <span class="admin-salud-historico-fecha">${new Date(ev.created_at).toLocaleDateString('es-ES')}</span>
            <span class="admin-salud-historico-scores">
                F:${ev.score_fisica} · E:${ev.score_emocional} · S:${ev.score_social} · C:${ev.score_cognitiva}
            </span>
            <span class="admin-salud-historico-total">${ev.score_total}/100</span>
            ${ev.bandera_roja ? '<span class="bandera-roja" title="Bandera roja">🚩</span>' : ''}
        </li>
    `).join('');

    contentEl.removeAttribute('hidden');
}

// ===================== Agenda de salud física (solo lectura) =====================
//
// Lista los eventos de salud (salud_eventos) que el TUTOR gestiona desde la app
// cliente. En el admin es SOLO LECTURA: no se crea, edita ni borra nada aquí.

const SALUD_TIPO_LABEL = {
    vacuna: 'Vacuna',
    desparasitacion: 'Desparasitación',
    medicacion: 'Medicación',
    cita_vet: 'Cita veterinario',
    peluqueria: 'Peluquería',
    paseo: 'Paseo',
    otro: 'Otro',
};

function fmtFechaSaludEvento(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const fecha = d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    return `${fecha} · ${hora}`;
}

function filaSaludEvento(ev) {
    const tipo = ev.tipo || 'otro';
    const label = SALUD_TIPO_LABEL[tipo] || 'Otro';
    const detalle = ev.detalle
        ? `<div class="salud-ev__detalle">${escapeHTML(ev.detalle)}</div>`
        : '';
    return `
        <li class="salud-ev">
            <span class="salud-ev__tipo salud-ev__tipo--${tipo}">${label}</span>
            <div class="salud-ev__main">
                <div class="salud-ev__titulo">${escapeHTML(ev.titulo || label)}</div>
                ${detalle}
            </div>
            <span class="salud-ev__fecha">${fmtFechaSaludEvento(ev.fecha)}</span>
        </li>`;
}

// Token incremental, mismo patrón que _renderSaludToken: evita flicker si se
// reentra al tab antes de que resuelva la query.
let _cargarSaludPerroToken = 0;

async function cargarSaludPerro(perroId) {
    const myToken = ++_cargarSaludPerroToken;

    const loadingEl = document.getElementById('salud-perro-loading');
    const emptyEl = document.getElementById('salud-perro-empty');
    const listaEl = document.getElementById('salud-perro-lista');
    if (!loadingEl || !emptyEl || !listaEl) return;

    loadingEl.removeAttribute('hidden');
    emptyEl.setAttribute('hidden', '');
    listaEl.setAttribute('hidden', '');

    if (!perroId) {
        loadingEl.setAttribute('hidden', '');
        emptyEl.removeAttribute('hidden');
        return;
    }

    const { data, error } = await supabase
        .from('salud_eventos')
        .select('tipo, titulo, detalle, fecha, realizado')
        .eq('perro_id', perroId)
        .order('fecha', { ascending: true });

    if (myToken !== _cargarSaludPerroToken) return;

    loadingEl.setAttribute('hidden', '');

    if (error) {
        console.error('[admin/perro] error cargando salud_eventos:', error);
        emptyEl.removeAttribute('hidden');
        return;
    }

    const eventos = data || [];
    if (!eventos.length) {
        emptyEl.removeAttribute('hidden');
        return;
    }

    // Hoy a las 00:00 (hora local del equipo): un evento de hoy cuenta como próximo.
    const hoy0 = new Date();
    hoy0.setHours(0, 0, 0, 0);

    // Próximos/pendientes: no realizados y con fecha de hoy en adelante (asc).
    const proximos = eventos.filter((e) => !e.realizado && new Date(e.fecha) >= hoy0);
    // Realizados/pasados: el resto, del más reciente al más antiguo.
    const pasados = eventos
        .filter((e) => e.realizado || new Date(e.fecha) < hoy0)
        .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

    let html = '';
    if (proximos.length) {
        html += `<div class="salud-ev-grupo">
            <div class="salud-ev-grupo__tit">Próximos</div>
            <ul class="salud-ev-lista">${proximos.map(filaSaludEvento).join('')}</ul>
        </div>`;
    }
    if (pasados.length) {
        html += `<div class="salud-ev-grupo salud-ev-grupo--pasados">
            <div class="salud-ev-grupo__tit">Realizados</div>
            <ul class="salud-ev-lista">${pasados.map(filaSaludEvento).join('')}</ul>
        </div>`;
    }

    listaEl.innerHTML = html;
    listaEl.removeAttribute('hidden');
}

// Las respuestas de la charla semanal con India, las cuatro últimas. Va aparte
// del progreso: si la consulta falla, el resto de la pestaña no se entera.
const CHARLA_TXT = { casi: 'Casi todos los días', algunos: 'Algunos días', pocas: 'Pocas veces', nada: 'Esta semana no',
    u0: 'No ha hecho falta', u1: '1 o 2 veces', u3: 'De 3 a 5 veces', u6: 'Más de 5 veces',
    d0: 'Esta semana no', d2: '1 o 2 días', d4: '3 o 4 días', d6: '5 o 6 días', d7: 'Todos los días' };
async function cargarCharlas() {
    const caja = document.getElementById('charlas-admin');
    if (!caja || !state.perroId) return;
    try {
        const { data, error } = await supabase.from('charlas_semana')
            .select('fecha, motivo, respuestas').eq('perro_id', state.perroId)
            .order('fecha', { ascending: false }).limit(4);
        if (error) throw error;
        caja.hidden = !data?.length;
        if (!data?.length) return;
        caja.innerHTML = '<h3 class="charlas-admin__t">Lo que le contaron a India</h3>' + data.map((c, i) => {
            const filas = (Array.isArray(c.respuestas) ? c.respuestas : []).map((r) => {
                const falta = r.objetivo && Number(String(r.r).slice(1)) < r.objetivo;
                const meta = falta ? ` <small>(objetivo: ${r.objetivo >= 7 ? 'todos los días' : `${Number(r.objetivo)} por semana`})</small>` : '';
                return `<li><span>${escapeHTML(r.nombre || '—')}</span><b>${escapeHTML(CHARLA_TXT[r.r] || '—')}${meta}</b></li>`;
            }).join('');
            return `<details${i ? '' : ' open'}><summary>Últimos 7 días, contestado: ${escapeHTML(fmtFechaDia(`${c.fecha}T12:00:00`))}</summary><ul>${filas}</ul></details>`;
        }).join('');
    } catch (err) {
        caja.hidden = true;
        console.warn('[perro] sin charlas de la semana:', err?.message || err);
    }
}

async function cargarNotas() {
    const loadingEl = document.getElementById('notas-feed-loading');
    const emptyEl   = document.getElementById('notas-feed-empty');
    const listaEl   = document.getElementById('notas-feed-lista');
    if (!loadingEl || !emptyEl || !listaEl) return;

    loadingEl.removeAttribute('hidden');
    emptyEl.setAttribute('hidden', '');
    listaEl.setAttribute('hidden', '');
    listaEl.innerHTML = '';

    try {
        const [regs, msgs, conducta] = await Promise.all([
            supabase.from('registros_ejercicio')
                .select('nota, registrado_en, tranquilidad, ejercicios_asignados!inner(perro_id, ejercicios(nombre))')
                .eq('ejercicios_asignados.perro_id', state.perroId)
                .not('nota', 'is', null)
                .order('registrado_en', { ascending: false }),
            supabase.from('mensajes')
                .select('contenido, created_at, ejercicios_asignados!inner(perro_id, ejercicios(nombre))')
                .eq('ejercicios_asignados.perro_id', state.perroId)
                .not('ejercicio_asignado_id', 'is', null)
                .order('created_at', { ascending: false }),
            supabase.from('registros_conducta')
                .select('nota, fecha, color, seguimientos_conducta!inner(perro_id, nombre)')
                .eq('seguimientos_conducta.perro_id', state.perroId)
                .not('nota', 'is', null)
                .order('fecha', { ascending: false }),
        ]);
        if (regs.error) throw regs.error;
        if (msgs.error) throw msgs.error;
        if (conducta.error) throw conducta.error;

        const nombreEj = (row) => {
            const ea = row.ejercicios_asignados;
            const e = Array.isArray(ea) ? ea[0]?.ejercicios : ea?.ejercicios;
            const ej = Array.isArray(e) ? e[0] : e;
            return ej?.nombre || '—';
        };
        const A = (regs.data || [])
            .filter((r) => (r.nota || '').trim())
            .map((r) => ({ fecha: r.registrado_en, ejercicio: nombreEj(r), texto: r.nota, tranquilidad: r.tranquilidad, fuente: 'entreno' }));
        const B = (msgs.data || [])
            .filter((m) => (m.contenido || '').trim())
            .map((m) => ({ fecha: m.created_at, ejercicio: nombreEj(m), texto: m.contenido, tranquilidad: null, fuente: 'comentario' }));
        // Lo que el cliente escribe en el seguimiento de conductas. Solo tiene
        // fecha, sin hora.
        const C = (conducta.data || [])
            .filter((r) => (r.nota || '').trim())
            .map((r) => ({ fecha: `${r.fecha}T12:00:00`, ejercicio: `Conducta: ${r.seguimientos_conducta?.nombre || '—'}`, texto: r.nota, color: r.color, fuente: 'conducta' }));
        const todas = [...A, ...B, ...C].sort((a, b) => (Date.parse(b.fecha) || 0) - (Date.parse(a.fecha) || 0));

        loadingEl.setAttribute('hidden', '');
        if (todas.length === 0) {
            emptyEl.removeAttribute('hidden');
            state.notasCargado = true;
            return;
        }
        listaEl.innerHTML = todas.map(renderNotaFeedItem).join('');
        listaEl.removeAttribute('hidden');
        state.notasCargado = true;
    } catch (err) {
        console.error('[perro] error cargando notas:', err);
        loadingEl.setAttribute('hidden', '');
        listaEl.innerHTML = '<div class="placeholder"><p>No se pudieron cargar las notas.</p></div>';
        listaEl.removeAttribute('hidden');
    }
}

function renderNotaFeedItem(n) {
    const fecha = fmtFechaDia(n.fecha);
    const hora  = n.fuente === 'conducta' ? '' : fmtHora(n.fecha);
    const marca = { verde: '🟢', amarillo: '🟡', rojo: '🔴' }[n.color] || '';
    const tranq = (n.fuente === 'entreno' && n.tranquilidad != null)
        ? `<span class="nota-feed__tranq">${escapeHTML(textoTranquilidad(n.tranquilidad))}</span>`
        : '';
    return `
        <article class="nota-feed__item">
            <header class="nota-feed__head">
                <span class="nota-feed__fecha">${escapeHTML(fecha)}${hora ? ` · ${escapeHTML(hora)}` : ''}</span>
                <span class="nota-feed__ej">${marca ? `${marca} ` : ''}${escapeHTML(n.ejercicio)}</span>
            </header>
            <p class="nota-feed__texto">${escapeHTML(n.texto)}</p>
            ${tranq}
        </article>`;
}

// ===================== Tab Histórico — entrenos reportados =====================

async function cargarHistorico() {
    const loadingEl = document.getElementById('historico-loading');
    const emptyEl   = document.getElementById('historico-empty');
    const listaEl   = document.getElementById('historico-lista');
    if (!loadingEl || !emptyEl || !listaEl) return;

    loadingEl.removeAttribute('hidden');
    emptyEl.setAttribute('hidden', '');
    listaEl.setAttribute('hidden', '');
    listaEl.innerHTML = '';

    // Delegación para "Ver video del entreno" (una sola vez sobre el contenedor).
    if (!_histVideoBound) {
        listaEl.addEventListener('click', onHistoricoVideoClick);
        _histVideoBound = true;
    }

    try {
        const { data, error } = await supabase
            .from('practicas_rutina')
            .select(`
                id, iniciada_en, cerrada_en, estado_emocional_final, nota_cierre,
                registros_ejercicio (
                    id, registrado_en, datos_registro, tranquilidad, nota, video_path,
                    ejercicios_asignados (
                        id,
                        ejercicios ( id, nombre, categoria )
                    )
                )
            `)
            .eq('perro_id', state.perroId)
            .order('iniciada_en', { ascending: false })
            .limit(50);
        if (error) throw error;

        loadingEl.setAttribute('hidden', '');

        if (!data || data.length === 0) {
            emptyEl.removeAttribute('hidden');
            state.historicoCargado = true;
            return;
        }

        listaEl.innerHTML = data.map(renderHistoricoDia).join('');
        listaEl.removeAttribute('hidden');
        state.historicoCargado = true;
    } catch (err) {
        console.error('[perro] error cargando histórico:', err);
        loadingEl.setAttribute('hidden', '');
        listaEl.innerHTML = '<div class="placeholder"><p>No se pudo cargar el histórico.</p></div>';
        listaEl.removeAttribute('hidden');
    }
}

// ── Formato y render ──

function fmtFechaDia(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    const hoy = new Date();
    const ayer = new Date();
    ayer.setDate(hoy.getDate() - 1);

    const sameDay = (a, b) =>
        a.getFullYear() === b.getFullYear()
        && a.getMonth() === b.getMonth()
        && a.getDate() === b.getDate();

    if (sameDay(d, hoy))  return 'Hoy';
    if (sameDay(d, ayer)) return 'Ayer';
    // "Sáb 23 may"
    return d.toLocaleDateString('es-ES', {
        weekday: 'short', day: 'numeric', month: 'short',
    }).replace('.', '');
}

function fmtHora(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });
}

// Resumen compacto del registro. Lee las DOS formas de datos_registro:
// forma nueva { v: 2, ... } con una sola marca, y la vieja (lista de reps).
function fmtRepes(datos) {
    if (!datos) return '';
    // Forma NUEVA (v:2): una sola marca por entreno.
    if (datos.v === 2) {
        if (datos.reps != null) {
            const n = Number(datos.reps);
            return `${n} ${n === 1 ? 'repetición' : 'repeticiones'}`;
        }
        if (datos.mejor_seg != null) {
            const s = Math.max(0, Math.floor(Number(datos.mejor_seg) || 0));
            return `Mejor marca: ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        }
        if (datos.mejor_pasos != null) {
            const n = Number(datos.mejor_pasos);
            return `Mejor marca: ${n} ${n === 1 ? 'paso' : 'pasos'}`;
        }
        return '';
    }
    // Forma VIEJA: lista de repeticiones. No tocar.
    if (!Array.isArray(datos.repeticiones)) return '';
    const n = datos.repeticiones.length;
    if (n === 0) return '';
    const totalSeg = Number(datos.tiempo_total_seg) || 0;
    const palabra = n === 1 ? 'rep' : 'reps';
    if (totalSeg > 0) {
        const min = Math.floor(totalSeg / 60);
        const sec = totalSeg % 60;
        const dur = sec === 0 ? `${min} min` : `${min} min ${sec}s`;
        return `${n} ${palabra} · ${dur}`;
    }
    return `${n} ${palabra} · sin duración`;
}

function renderHistoricoDia(practica) {
    const registros = Array.isArray(practica.registros_ejercicio)
        ? practica.registros_ejercicio.slice().sort((a, b) =>
            (a.registrado_en || '').localeCompare(b.registrado_en || ''))
        : [];

    const fecha = fmtFechaDia(practica.iniciada_en);
    const horaIni = fmtHora(practica.iniciada_en);
    const count = registros.length;
    const nUsos = registros.filter((r) => !esEntreno(r)).length;
    const nEnt = count - nUsos;
    const countLabel = [nEnt || !nUsos ? `${nEnt} ${nEnt === 1 ? 'entreno' : 'entrenos'}` : '',
        nUsos ? `${nUsos} ${nUsos === 1 ? 'uso' : 'usos'}` : ''].filter(Boolean).join(' · ');

    const cerradaHtml = practica.cerrada_en
        ? `<p class="hist-dia__cerrada">Cerrada · ${escapeHTML(fmtHora(practica.cerrada_en))}</p>`
        : '';
    const notaCierreHtml = practica.nota_cierre
        ? `<p class="hist-dia__nota-cierre">${escapeHTML(practica.nota_cierre)}</p>`
        : '';

    const registrosHtml = count === 0
        ? '<p class="hist-dia__vacia">Sin registros.</p>'
        : `<ul class="hist-registros">${registros.map(renderHistoricoRegistro).join('')}</ul>`;

    return `
        <article class="hist-dia">
            <header class="hist-dia__head">
                <h3 class="hist-dia__fecha">${escapeHTML(fecha)}</h3>
                <span class="hist-dia__hora">${escapeHTML(horaIni)}</span>
                <span class="hist-dia__count">${escapeHTML(countLabel)}</span>
            </header>
            ${cerradaHtml}
            ${notaCierreHtml}
            ${registrosHtml}
        </article>
    `;
}

// La nota de tranquilidad del 1 al 5, con la misma carita que ve el cliente.
function textoTranquilidad(tq) {
    const cara = ['😟', '🙁', '😐', '🙂', '😄'][Number(tq) - 1] || '';
    return `Tranquilidad ${cara} ${Number(tq)}/5`;
}

function renderHistoricoRegistro(reg) {
    const ej = reg.ejercicios_asignados?.ejercicios;
    const nombre = ej?.nombre || 'Ejercicio eliminado';
    const datosTxt = fmtRepes(reg.datos_registro);
    const tq = (reg.tranquilidad != null) ? Number(reg.tranquilidad) : null;

    const tqHtml = (tq != null)
        ? `<span class="hist-tq hist-tq--${tq}">${escapeHTML(textoTranquilidad(tq))}</span>`
        : '';
    const datosHtml = datosTxt
        ? `<p class="hist-registro__datos">${escapeHTML(datosTxt)}</p>`
        : '';
    const notaHtml = reg.nota
        ? `<p class="hist-registro__nota">${escapeHTML(reg.nota)}</p>`
        : '';
    const videoHtml = reg.video_path
        ? `<div class="hist-registro__video-wrap">
                <button type="button" class="btn-secondary hist-registro__video-btn" data-video-path="${escapeHTML(reg.video_path)}">Ver video del entreno</button>
                <div class="hist-registro__video" hidden></div>
            </div>`
        : '';

    return `
        <li class="hist-registro">
            <div class="hist-registro__cab">
                <span class="hist-registro__hora">${escapeHTML(fmtHora(reg.registrado_en))}</span>
                <span class="hist-registro__nombre">${escapeHTML(nombre)}${esEntreno(reg) ? '' : ' · uso'}</span>
                ${tqHtml}
            </div>
            ${datosHtml}
            ${notaHtml}
            ${videoHtml}
        </li>
    `;
}

// Click en "Ver video del entreno": firma el URL on-demand (no al cargar la
// lista) y reproduce inline. Segundo click oculta.
async function onHistoricoVideoClick(e) {
    const btn = e.target.closest('.hist-registro__video-btn');
    if (!btn) return;
    const path = btn.dataset.videoPath;
    if (!path) return;
    const cont = btn.nextElementSibling; // .hist-registro__video

    // Toggle: si ya está abierto, lo cerramos.
    if (cont && !cont.hidden && cont.querySelector('video')) {
        cont.hidden = true;
        cont.innerHTML = '';
        btn.textContent = 'Ver video del entreno';
        return;
    }

    btn.disabled = true;
    const txtPrev = btn.textContent;
    btn.textContent = 'Cargando video…';
    try {
        const { data, error } = await supabase.storage
            .from('entrenos-videos')
            .createSignedUrl(path, 3600);
        if (error) throw error;
        if (cont) {
            cont.innerHTML = `<video class="hist-registro__video-player" controls playsinline preload="metadata" src="${escapeHTML(data.signedUrl)}"></video>`;
            cont.hidden = false;
        }
        btn.textContent = 'Ocultar video';
    } catch (err) {
        console.error('[perro] error firmando video:', err);
        toast('No se pudo cargar el video', 'error');
        btn.textContent = txtPrev;
    } finally {
        btn.disabled = false;
    }
}

// ===================== Tab Progreso — cumplimiento + racha =====================
//
// Vista operativa para el adiestrador. Reusa get_progreso_perro y
// get_racha_perro. Sin anillo, sin animación: info densa y rápida.

function inicioSemanaLocalIsoAdmin() {
    const d = new Date();
    const dia = d.getDay();                  // 0=domingo
    const offset = (dia === 0) ? 6 : (dia - 1);
    const lunes = new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset, 0, 0, 0, 0);
    return lunes.toISOString();
}

function inicioDiaLocalIsoAdmin() {
    const d = new Date();
    const inicio = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
    return inicio.toISOString();
}

// La lógica de cumplimiento ahora vive en clases/js/frecuencia.js
// (helper compartido entre admin y cliente). Esto deja un único punto
// de verdad para el color del chip y la fórmula tope_semanal = max_diario * 7.

async function cargarProgresoAdmin() {
    const loading = document.getElementById('progreso-admin-loading');
    const empty = document.getElementById('progreso-admin-empty');
    const contenido = document.getElementById('progreso-admin-contenido');
    if (!loading || !empty || !contenido) return;

    loading.removeAttribute('hidden');
    empty.setAttribute('hidden', '');
    contenido.setAttribute('hidden', '');

    try {
        const [progResp, rachaResp, asigResp] = await Promise.all([
            supabase.rpc('get_progreso_perro', {
                p_perro_id: state.perroId,
                p_inicio_semana: inicioSemanaLocalIsoAdmin(),
                p_inicio_dia: inicioDiaLocalIsoAdmin(),
            }),
            supabase.rpc('get_racha_perro', {
                p_perro_id: state.perroId,
                p_inicio_semana_actual: inicioSemanaLocalIsoAdmin(),
            }),
            supabase.from('ejercicios_asignados')
                .select('id, asignado_en, progresa_de')
                .eq('perro_id', state.perroId).eq('activo', true),
        ]);
        if (progResp.error) throw progResp.error;
        if (rachaResp.error) throw rachaResp.error;
        if (asigResp.error) throw asigResp.error;

        // Igual que la app del cliente: de lunes a domingo y sin los pasos que
        // ya tienen uno siguiente.
        const superados = pasosSuperados(asigResp.data);

        const filas = (progResp.data || [])
            .filter((r) => !superados.has(r.ejercicio_asignado_id) && (r.min_semanal != null || r.max_diario != null));

        if (filas.length === 0) {
            loading.setAttribute('hidden', '');
            empty.removeAttribute('hidden');
            state.progresoAdminCargado = true;
            return;
        }

        const rachaMap = new Map();
        (rachaResp.data || []).forEach((r) =>
            rachaMap.set(r.ejercicio_asignado_id, r.racha_semanas));

        // Resumen: solo cuentan los ejercicios con min_semanal definido.
        const conTargetSem = filas.filter((r) => r.min_semanal != null);
        const cumplidosSem = conTargetSem.filter((r) =>
            Number(r.count_semana ?? 0) >= r.min_semanal).length;
        document.getElementById('prog-admin-cumplidos').textContent = String(cumplidosSem);
        document.getElementById('prog-admin-total').textContent = `/${conTargetSem.length}`;

        // Orden: incumplidos → racha desc → nombre asc.
        filas.sort((a, b) => {
            const ea = estadoChipFrecuencia(a.min_semanal, a.max_diario, a.count_semana);
            const eb = estadoChipFrecuencia(b.min_semanal, b.max_diario, b.count_semana);
            const cumpleA = ea === 'en_zona' ? 1 : 0;
            const cumpleB = eb === 'en_zona' ? 1 : 0;
            if (cumpleA !== cumpleB) return cumpleA - cumpleB;
            const rA = rachaMap.get(a.ejercicio_asignado_id) || 0;
            const rB = rachaMap.get(b.ejercicio_asignado_id) || 0;
            if (rA !== rB) return rB - rA;
            return (a.nombre || '').localeCompare(b.nombre || '');
        });

        document.getElementById('prog-admin-lista').innerHTML =
            filas.map((f) => renderProgresoAdminItem(f, rachaMap)).join('');

        loading.setAttribute('hidden', '');
        empty.setAttribute('hidden', '');
        contenido.removeAttribute('hidden');
        state.progresoAdminCargado = true;
    } catch (err) {
        console.error('[progreso-admin]', err);
        loading.setAttribute('hidden', '');
        empty.removeAttribute('hidden');
        const p = empty.querySelector('p');
        if (p) p.textContent = 'No se pudo cargar el progreso. Volvé a entrar a la tab.';
    }
}

function renderProgresoAdminItem(row, rachaMap) {
    // Chip principal: paridad visual con el cliente. Color por
    // estadoChipFrecuencia (rojo/verde/azul/sin). Texto del helper.
    const estado = estadoChipFrecuencia(row.min_semanal, row.max_diario, row.count_semana);
    const color  = COLOR_CHIP_FRECUENCIA[estado];
    const texto  = textoChipFrecuencia(row.min_semanal, row.max_diario, row.count_semana);
    const chipPrincipal = (texto && estado !== 'sin')
        ? `<span class="prog-admin-chip prog-admin-chip--${color}">${escapeHTML(texto)}</span>`
        : '';

    // Sub-info opcional: cuántas veces se registró hoy (sólo informativa,
    // sin lógica de color). Útil para que el admin vea si el cliente
    // se está acercando o pasando del tope diario.
    let chipHoy = '';
    if (row.max_diario != null && row.max_diario > 0) {
        const hoy = Number(row.count_dia ?? 0);
        chipHoy = `<span class="prog-admin-chip prog-admin-chip--hoy">${hoy} hoy</span>`;
    }

    const racha = rachaMap.get(row.ejercicio_asignado_id) || 0;
    const rachaHTML = racha >= 2
        ? `<span class="prog-admin-racha"><strong>${racha}</strong> semanas seguidas</span>`
        : '';

    return `
        <li class="prog-admin-item">
            <div class="prog-admin-item__nombre">${escapeHTML(row.nombre || 'Ejercicio')}</div>
            <div class="prog-admin-item__meta">${chipPrincipal}${chipHoy}${rachaHTML}</div>
        </li>
    `;
}



/* ===================== Escalera de desensibilización =====================
   Una conducta que le cuesta, partida en peldaños. Los peldaños son POR PERRO
   (no del catálogo): cada caso tiene los suyos. El catálogo solo aporta la
   plantilla de arranque.
   Del caso de Layla y el horno (clase del 29/08/2026).
   ====================================================================== */

const ESCALERA_PLANTILLAS = {
    horno: ['Acercarse y tirar comida al suelo', 'Apoyar la mano en la perilla',
            'Hacer el ruido de la perilla', 'Abrir un centímetro y cerrar',
            'Abrir un cuarto', 'Abrir la mitad', 'Abrir del todo',
            'Abrir y cerrar', 'Abrir, meter algo y cerrar'],
    secador: ['Ver el secador apagado en el suelo', 'Cogerlo sin encenderlo',
              'Encenderlo en otra habitación', 'Encenderlo en la misma habitación, lejos',
              'Acercarlo encendido a un metro', 'Encenderlo cerca, sin apuntarle',
              'Aire suave en el lomo un segundo'],
    puerta: ['Acercarse a la puerta y tirar comida', 'Tocar la manija',
             'Mover la manija sin abrir', 'Abrir un centímetro',
             'Abrir la mitad', 'Abrir del todo', 'Abrir y cerrar'],
};


// Resumen de la escalera dentro de la tarjeta del ejercicio: en qué peldaño
// va, cuánto lleva y cómo lo está llevando. Se rellena tras pintar la lista.
async function pintarEscalerasAdmin(listaEl) {
    const chips = listaEl.querySelectorAll('[data-accion="escalera"]');
    for (const chip of chips) {
        const asignadoId = chip.dataset.asignadoId;
        let esc = null;
        try {
            const { data, error } = await supabase.rpc('get_escalera', { p_asignado_id: asignadoId });
            if (error) throw error;
            esc = data;
        } catch (e) { continue; }

        const card = chip.closest('.ejercicio-activo-card');
        if (!card) continue;
        card.querySelector('.esc-resumen')?.remove();

        const cont = document.createElement('div');
        cont.className = 'esc-resumen';
        if (!esc) {
            cont.innerHTML = '<p class="esc-resumen__vacio">Sin montar. Toca el chip para escribir los peldaños.</p>';
            card.appendChild(cont);
            continue;
        }
        const filas = (esc.pasos || []).map((pa) => {
            const cls = pa.superado ? 'ok' : (esc.paso_actual && pa.orden === esc.paso_actual.orden ? 'now' : 'pend');
            const mk = pa.superado ? '✓' : pa.orden;
            const fecha = pa.superado_en
                ? ` <em>superado el ${new Date(pa.superado_en).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' })}</em>`
                : (cls === 'now' ? ` <em>${esc.dias_en_paso} ${esc.dias_en_paso === 1 ? 'día' : 'días'} · ${esc.reps_hoy} hoy · ${esc.dias_tranquilos} tranquilos seguidos</em>` : '');
            return `<div class="esc-res__p esc-res__p--${cls}"><span>${mk}</span><span>${escapeHTML(pa.texto)}${fecha}</span></div>`;
        }).join('');
        const cab = esc.completa
            ? 'Completa'
            : `Paso ${esc.paso_actual.orden} de ${esc.total}`;
        cont.innerHTML = `<p class="esc-resumen__cab">${escapeHTML(cab)}</p>${filas}`;
        card.appendChild(cont);
    }
}

async function abrirEditorEscalera(asignadoId) {
    let esc = null;
    try {
        const { data, error } = await supabase.rpc('get_escalera', { p_asignado_id: asignadoId });
        if (error) throw error;
        esc = data;
    } catch (e) {
        console.error('[escalera] no se pudo leer:', e);
    }

    const fila = (state.filasActivas || []).find((r) => r.id === asignadoId);
    const plantillaCat = fila?.ejercicios?.escalera_pasos_defecto || [];
    // Peldaños de partida: los que ya tiene, o la plantilla del catálogo.
    let pasos = (esc && esc.pasos && esc.pasos.length)
        ? esc.pasos.map((p) => ({ id: p.id, texto: p.texto, superado: p.superado }))
        : plantillaCat.map((t) => ({ id: null, texto: t, superado: false }));

    let cont = document.getElementById('editor-escalera');
    if (!cont) {
        cont = document.createElement('div');
        cont.id = 'editor-escalera';
        cont.className = 'modal';
        document.body.appendChild(cont);
    }

    const nombre = (esc && esc.nombre) || '';
    const repsMin = (esc && esc.reps_min) || 4;
    const repsMax = (esc && esc.reps_max) || 8;
    // 29/09/2026: por defecto 4 días tranquilos seguidos, no 3 (criterio de Charly).
    const criterio = (esc && esc.criterio_dias) || 4;

    cont.innerHTML = `
        <div class="modal__overlay" data-cerrar="1"></div>
        <div class="modal__panel modal__panel--ancho">
            <h2>La escalera</h2>
            <p class="modal__lead">Un peldaño a la vez. Se avanza cuando el perro está tranquilo.</p>

            <label class="esc-ed__lbl" for="esc-nombre">Conducta a desensibilizar</label>
            <input class="esc-ed__input" id="esc-nombre" maxlength="60"
                   value="${escapeHTML(nombre)}" placeholder="El horno, el secador, la persiana…">

            <label class="esc-ed__lbl">Empezar desde</label>
            <div class="esc-ed__plt">
                <button type="button" data-plt="horno">Horno</button>
                <button type="button" data-plt="secador">Secador</button>
                <button type="button" data-plt="puerta">Puerta / ventana</button>
                <button type="button" data-plt="cero">Desde cero</button>
            </div>

            <label class="esc-ed__lbl">Los peldaños</label>
            <div class="esc-ed__lista" id="esc-lista"></div>
            <button type="button" class="esc-ed__add" id="esc-add">+ Añadir peldaño</button>

            <div class="esc-ed__row">
                <div>
                    <label class="esc-ed__lbl" for="esc-min">Repeticiones al día</label>
                    <div class="esc-ed__reps">
                        <input class="esc-ed__input" id="esc-min" type="number" min="1" max="50" value="${repsMin}">
                        <span>a</span>
                        <input class="esc-ed__input" id="esc-max" type="number" min="1" max="50" value="${repsMax}">
                    </div>
                </div>
                <div>
                    <label class="esc-ed__lbl" for="esc-crit">Sugerir avanzar tras</label>
                    <select class="esc-ed__input" id="esc-crit">
                        ${[2,3,4,5].map((d) => `<option value="${d}" ${d === criterio ? 'selected' : ''}>${d} días tranquilos</option>`).join('')}
                    </select>
                </div>
            </div>

            <label class="esc-ed__check">
                <input type="checkbox" id="esc-avisar" ${(esc && esc.avisar) ? 'checked' : ''}>
                <span><b>Que Jaime se lo cuente al tutor</b><small>Solo si la asignas fuera de clase. Se lo dice una vez, la próxima vez que abra la app.</small></span>
            </label>

            <p class="reg-aviso" id="esc-aviso" hidden></p>
            <div class="modal__actions">
                <button type="button" class="btn btn--ghost" data-cerrar="1">Cancelar</button>
                <button type="button" class="btn" id="esc-guardar">Guardar</button>
            </div>
        </div>`;
    cont.hidden = false;
    requestAnimationFrame(() => cont.classList.add('is-open'));

    const cerrar = () => {
        cont.classList.remove('is-open');
        cont.hidden = true;
        cont.innerHTML = '';
    };
    cont.querySelectorAll('[data-cerrar]').forEach((el) => el.addEventListener('click', cerrar));

    const listaEl = cont.querySelector('#esc-lista');
    const pintar = () => {
        listaEl.innerHTML = '';
        pasos.forEach((paso, i) => {
            const d = document.createElement('div');
            d.className = 'esc-ed__paso' + (paso.superado ? ' is-ok' : '');
            d.innerHTML = `
                <span class="esc-ed__num">${paso.superado ? '✓' : (i + 1)}</span>
                <input type="text" value="${escapeHTML(paso.texto || '')}" placeholder="Describe el peldaño…">
                <button type="button" class="esc-ed__sube" title="Subir">↑</button>
                <button type="button" class="esc-ed__x" title="Quitar">×</button>`;
            d.querySelector('input').addEventListener('input', (e) => { pasos[i].texto = e.target.value; });
            d.querySelector('.esc-ed__x').addEventListener('click', () => { pasos.splice(i, 1); pintar(); });
            d.querySelector('.esc-ed__sube').addEventListener('click', () => {
                if (i === 0) return;
                [pasos[i - 1], pasos[i]] = [pasos[i], pasos[i - 1]];
                pintar();
            });
            listaEl.appendChild(d);
        });
    };
    pintar();

    cont.querySelector('#esc-add').addEventListener('click', () => {
        pasos.push({ id: null, texto: '', superado: false });
        pintar();
        const ins = listaEl.querySelectorAll('input');
        ins[ins.length - 1]?.focus();
    });

    cont.querySelectorAll('[data-plt]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const yaSuperado = pasos.some((p) => p.superado);
            if (yaSuperado && !confirm('Ya hay peldaños superados. Cambiar de plantilla los reemplaza y se pierde ese avance. ¿Seguimos?')) return;
            const k = btn.dataset.plt;
            pasos = (ESCALERA_PLANTILLAS[k] || ['', '', '']).map((t) => ({ id: null, texto: t, superado: false }));
            const nom = { horno: 'El horno', secador: 'El secador', puerta: 'La puerta' }[k] || '';
            if (nom) cont.querySelector('#esc-nombre').value = nom;
            pintar();
        });
    });

    cont.querySelector('#esc-guardar').addEventListener('click', async () => {
        const aviso = cont.querySelector('#esc-aviso');
        const limpios = pasos.filter((p) => (p.texto || '').trim() !== '');
        const min = Number(cont.querySelector('#esc-min').value);
        const max = Number(cont.querySelector('#esc-max').value);
        const mostrar = (m) => { aviso.textContent = m; aviso.hidden = false; };
        if (limpios.length === 0) return mostrar('Hace falta al menos un peldaño.');
        if (!(min >= 1 && max >= min && max <= 50)) return mostrar('Las repeticiones no cuadran.');
        aviso.hidden = true;

        const btn = cont.querySelector('#esc-guardar');
        btn.disabled = true;
        try {
            const { error } = await supabase.rpc('escalera_guardar', {
                p_asignado_id: asignadoId,
                p_nombre: cont.querySelector('#esc-nombre').value.trim(),
                p_pasos: limpios.map((p) => ({ id: p.id, texto: p.texto.trim() })),
                p_reps_min: min,
                p_reps_max: max,
                p_criterio_dias: Number(cont.querySelector('#esc-crit').value),
                p_avisar: cont.querySelector('#esc-avisar').checked,
            });
            if (error) throw error;
            cerrar();
            await renderEjerciciosActivos();
            if (typeof toast === 'function') toast('Escalera guardada', 'ok');
        } catch (e) {
            console.error('[escalera] guardar:', e);
            mostrar('No se pudo guardar. Inténtalo de nuevo.');
            btn.disabled = false;
        }
    });
}

// ===================== Cómo se registra =====================
//
// Dos interruptores independientes por asignación:
//   se_entrena → huella + objetivo semanal + puntitos (cuenta para la isla)
//   se_usa     → "Anotar uso" con contador aparte (NO cuenta para la isla)
// Y, solo en tareas, el tipo: lista | montaje | práctica.
// Acordado con Charly el 01/09/2026.

function abrirSelectorRegistro({ asignadoId, nombre, categoria, seEntrena, seUsa, tipoTarea }) {
    let cont = document.getElementById('selector-registro');
    if (!cont) {
        cont = document.createElement('div');
        cont.id = 'selector-registro';
        cont.className = 'modal';
        document.body.appendChild(cont);
    }
    const esTarea = (categoria === 'tarea');
    const tipos = [
        ['lista', 'Lista', 'El cliente escribe la lista y la marca como enviada.'],
        ['montaje', 'Montaje', 'Lo prepara una vez, lo marca hecho y puede mandar fotos.'],
        ['practica', 'Práctica', 'Se entrena una y otra vez, con huella y objetivo semanal.'],
    ];
    const tipoHtml = !esTarea ? '' : `
        <fieldset class="reg-fs">
            <legend>Tipo de tarea</legend>
            ${tipos.map(([v, lbl, hint]) => `
                <label class="reg-op">
                    <input type="radio" name="reg-tipo" value="${v}" ${tipoTarea === v ? 'checked' : ''}>
                    <span><b>${lbl}</b><small>${hint}</small></span>
                </label>`).join('')}
        </fieldset>`;

    cont.innerHTML = `
        <div class="modal__overlay" data-cerrar="1"></div>
        <div class="modal__panel">
            <h2>Cómo se registra</h2>
            <p class="modal__lead">${escapeHTML(nombre)}</p>
            ${tipoHtml}
            <fieldset class="reg-fs">
                <legend>Registro</legend>
                <label class="reg-op">
                    <input type="checkbox" id="reg-entrena" ${seEntrena ? 'checked' : ''}>
                    <span><b>Se entrena</b><small>Huella, objetivo semanal y puntitos. Cuenta para la isla.</small></span>
                </label>
                <label class="reg-op">
                    <input type="checkbox" id="reg-usa" ${seUsa ? 'checked' : ''}>
                    <span><b>Se usa en el momento</b><small>Botón de anotar uso con contador aparte. No cuenta para la isla.</small></span>
                </label>
            </fieldset>
            <p class="reg-aviso" id="reg-aviso" hidden>Tiene que estar marcado al menos uno de los dos.</p>
            <div class="modal__actions">
                <button type="button" class="btn btn--ghost" data-cerrar="1">Cancelar</button>
                <button type="button" class="btn" id="reg-guardar">Guardar</button>
            </div>
        </div>`;
    cont.hidden = false;
    requestAnimationFrame(() => cont.classList.add('is-open'));

    const cerrar = () => {
        cont.classList.remove('is-open');
        cont.hidden = true;
        cont.innerHTML = '';
    };
    cont.querySelectorAll('[data-cerrar]').forEach((el) => el.addEventListener('click', cerrar));

    const chkE = cont.querySelector('#reg-entrena');
    const chkU = cont.querySelector('#reg-usa');
    const aviso = cont.querySelector('#reg-aviso');
    const validar = () => {
        const ok = chkE.checked || chkU.checked;
        aviso.hidden = ok;
        cont.querySelector('#reg-guardar').disabled = !ok;
        return ok;
    };
    chkE.addEventListener('change', validar);
    chkU.addEventListener('change', validar);
    // Un montaje o una lista no se entrenan: el tipo manda sobre los checks.
    const sincronizarPorTipo = () => {
        const t = cont.querySelector('input[name="reg-tipo"]:checked')?.value;
        if (t === 'lista' || t === 'montaje') {
            chkE.checked = false; chkU.checked = false;
            chkE.disabled = true; chkU.disabled = true;
            aviso.hidden = true;
            cont.querySelector('#reg-guardar').disabled = false;
        } else {
            chkE.disabled = false; chkU.disabled = false;
            if (!chkE.checked && !chkU.checked) chkE.checked = true;
            validar();
        }
    };
    cont.querySelectorAll('input[name="reg-tipo"]').forEach((r) => r.addEventListener('change', sincronizarPorTipo));
    if (esTarea) sincronizarPorTipo(); else validar();

    cont.querySelector('#reg-guardar').addEventListener('click', async () => {
        const tipo = esTarea
            ? (cont.querySelector('input[name="reg-tipo"]:checked')?.value || 'practica')
            : null;
        // En lista/montaje no hay entreno ni uso, pero el constraint de la base
        // exige al menos uno: guardamos se_entrena=true, que el cliente ignora
        // porque el tipo tiene prioridad al pintar la tarjeta.
        const esListaOMontaje = (tipo === 'lista' || tipo === 'montaje');
        const payload = {
            se_entrena: esListaOMontaje ? true : chkE.checked,
            se_usa: esListaOMontaje ? false : chkU.checked,
        };
        if (esTarea) payload.tipo_tarea = tipo;
        if (!esListaOMontaje && !payload.se_entrena && !payload.se_usa) return;
        try {
            const { error } = await supabase
                .from('ejercicios_asignados')
                .update(payload)
                .eq('id', asignadoId);
            if (error) throw error;
            cerrar();
            await renderEjerciciosActivos();
            if (typeof toast === 'function') toast('Guardado', 'ok');
        } catch (e) {
            console.error('[registro] no se pudo guardar:', e);
            if (typeof toast === 'function') toast('No se pudo guardar', 'error');
        }
    });
}

// ===================== Fotos del cliente (bucket privado) =====================

const _fotoUrlCacheAdmin = new Map();

async function pintarFotosClienteAdmin(scope) {
    const raiz = scope || document;
    const nodos = raiz.querySelectorAll('.fotos-cli__i[data-foto-path]');
    for (const a of nodos) {
        const path = a.dataset.fotoPath;
        if (!path || a.dataset.listo) continue;
        try {
            let url = _fotoUrlCacheAdmin.get(path);
            if (!url) {
                const { data, error } = await supabase.storage
                    .from('fotos-cliente')
                    .createSignedUrl(path, 3600);
                if (error || !data?.signedUrl) continue;
                url = data.signedUrl;
                _fotoUrlCacheAdmin.set(path, url);
            }
            const img = a.querySelector('img');
            if (img) img.src = url;
            a.href = url;
            a.dataset.listo = '1';
        } catch (e) {
            console.error('[fotos-cli] no se pudo firmar la URL:', e);
        }
    }
}

// ───────────────────────────────────────────────────────────
// Navegación del admin: las pantallas se REEMPLAZAN, no se apilan.
// (Pedido de Charly, 01/09/2026)
//
// Antes cada salto sumaba una entrada al historial, así que salir desde
// lo hondo obligaba a desandar el camino pantalla por pantalla. Ahora
// index ⇄ cliente ⇄ perro comparten UNA sola entrada: el botón atrás
// del móvil vuelve siempre a Agenda, y desde Agenda dos toques cierran
// la app de verdad.
//
// Para volver al cliente desde un perro está el "← Volver" de la
// pantalla, que sigue funcionando igual.
//
// Solo se interceptan clics normales sobre enlaces internos del admin:
// abrir en pestaña nueva (Ctrl/Cmd/rueda), target="_blank" y los enlaces
// externos (WhatsApp, Maps) se dejan en paz.
function instalarNavegacionSinPila() {
    if (window.__pdliNavReplace) return;
    window.__pdliNavReplace = true;
    document.addEventListener('click', (e) => {
        if (e.defaultPrevented || e.button !== 0) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const a = e.target.closest('a[href]');
        if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
        const href = a.getAttribute('href') || '';
        if (!/^\.?\/?(index|cliente|perro)\.html(\?|#|$)/.test(href)) return;
        e.preventDefault();
        location.replace(a.href);
    });
}

// Ir a una pantalla del admin sin dejar rastro en el historial.
function irAdmin(url) {
    location.replace(url);
}


// ===================== Tab Clases — resúmenes y transcripciones (SOLO LECTURA) =====================
// Muestra, por clase del cliente, el resumen que ve el tutor (citas.resumen_cliente)
// y la transcripción completa de cada escucha (escuchas_clase.transcripcion).
// Solo hace SELECT: no escribe nada. Para editar el resumen, la Agenda de siempre.

async function cargarClasesPerro() {
    const loadingEl = document.getElementById('clases-lect-loading');
    const emptyEl   = document.getElementById('clases-lect-empty');
    const listaEl   = document.getElementById('clases-lect-lista');
    if (!loadingEl || !emptyEl || !listaEl) return;

    const clienteId = state.perro?.clientes?.id || state.perro?.cliente_id;
    loadingEl.removeAttribute('hidden');
    emptyEl.setAttribute('hidden', '');
    listaEl.setAttribute('hidden', '');
    listaEl.innerHTML = '';

    try {
        if (!clienteId) throw new Error('sin cliente');
        const { data, error } = await supabase
            .from('citas')
            .select('id, fecha, hora, estado, numero_clase, resumen_cliente, resumen_creado_en, escuchas_clase (id, transcripcion, duracion_seg, creado_en)')
            .eq('cliente_id', clienteId)
            .neq('estado', 'cancelada')
            .order('fecha', { ascending: false })
            .order('hora', { ascending: false });
        if (error) throw error;

        const conContenido = (data || []).filter((c) =>
            (c.resumen_cliente || '').trim()
            || (c.escuchas_clase || []).some((e) => (e.transcripcion || '').trim()));

        loadingEl.setAttribute('hidden', '');
        state.clasesCargado = true;
        if (conContenido.length === 0) {
            emptyEl.removeAttribute('hidden');
            return;
        }
        listaEl.innerHTML = conContenido.map(renderClaseLectura).join('');
        listaEl.removeAttribute('hidden');
    } catch (err) {
        console.error('[perro] error cargando clases:', err);
        loadingEl.setAttribute('hidden', '');
        listaEl.innerHTML = '<div class="placeholder"><p>No se pudieron cargar las clases.</p></div>';
        listaEl.removeAttribute('hidden');
    }
}

function renderClaseLectura(c) {
    const fecha = c.fecha
        ? new Date(`${c.fecha}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '')
        : '—';
    const hora = (c.hora || '').substring(0, 5);
    const num = c.numero_clase != null ? `Clase ${c.numero_clase}` : 'Clase';
    const resumen = (c.resumen_cliente || '').trim();
    const escuchas = (c.escuchas_clase || [])
        .filter((e) => (e.transcripcion || '').trim())
        .sort((a, b) => (a.creado_en || '').localeCompare(b.creado_en || ''));

    const bloqueResumen = resumen
        ? `<div class="clases-lect__bloque">
               <p class="clases-lect__etiqueta">Resumen (el que ve el cliente)</p>
               <p class="clases-lect__texto">${escapeHTML(resumen)}</p>
           </div>`
        : '<p class="clases-lect__sin">Sin resumen.</p>';

    const bloqueTrans = escuchas.length
        ? escuchas.map((e, i) => {
            const dur = e.duracion_seg != null
                ? ` · ${Math.floor(e.duracion_seg / 60)}:${String(Math.round(e.duracion_seg % 60)).padStart(2, '0')}`
                : '';
            const titulo = escuchas.length > 1 ? `Transcripción completa ${i + 1} de ${escuchas.length}` : 'Transcripción completa';
            return `<details class="clases-lect__trans">
                        <summary>${titulo}${dur}</summary>
                        <p class="clases-lect__texto">${escapeHTML(e.transcripcion.trim())}</p>
                    </details>`;
        }).join('')
        : '<p class="clases-lect__sin">Sin transcripción.</p>';

    return `<article class="clases-lect__item">
                <header class="clases-lect__head">
                    <span class="clases-lect__num">${escapeHTML(num)}</span>
                    <span class="clases-lect__fecha">${escapeHTML(fecha)}${hora ? ` · ${escapeHTML(hora)}` : ''}</span>
                </header>
                ${bloqueResumen}
                ${bloqueTrans}
            </article>`;
}
