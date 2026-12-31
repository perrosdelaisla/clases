// =====================================================================
// app.js — App del cliente Perros de la Isla.
//
// Pantallas externas (selector por id):
//   loading → login → (login-sent) → app
//   loading → app                                  (sesión activa)
//   loading → error-vinculo                        (sin usuarios_cliente)
//   loading → error-carga                          (fallo transitorio de red)
//
// Dentro de #screen-app hay 3 tabs:
//   rutina (default) — perro + ejercicios asignados
//   reservar         — calendario de slots libres + RPC puede_cliente_reservar
//   mis-citas        — próxima clase, próximas, historial
//
// Las RLS de Supabase filtran por mi_cliente_id() — el cliente solo ve
// lo suyo en perros, planes_caso, ejercicios_asignados, citas, etc.
// =====================================================================

import { supabase, getSessionConTimeout, recuperarSesionDeStorage } from './supabase.js?v=ap1';
import { initSwipeTabs } from './swipe-tabs.js?v=ap1';
import {
    estadoChipFrecuencia,
    COLOR_CHIP_FRECUENCIA,
    textoChipFrecuencia,
    textoObjetivoBajoNombre, esEntreno, pasosSuperados, calcularCumplimiento, lunesDe } from './frecuencia.js?v=ap1';
import { activarNotificaciones, desactivarNotificaciones, estadoNotificaciones } from './push-cliente.js?v=ap1';

// Intro UCM: duración mínima del telón de arranque para que la animación se
// vea entera aunque los datos carguen rápido.
//
// 09/10/2026 — La intro se ve al ABRIR la app, no al volver de echar un ojo a
// otra. El problema: Android mata el proceso en segundo plano (un Redmi con
// MIUI, en segundos), así que al volver de WhatsApp la app nace de cero
// exactamente igual que si la hubieras abierto desde el icono. Desde dentro no
// hay forma de distinguir las dos cosas: no existe ninguna señal en la web que
// diga "me han relanzado" frente a "me han reanudado".
//
// Lo único observable es el tiempo. Así que la app va dejando su huella
// mientras está en pantalla, y al arrancar mira cuánto hace de la última:
//   · hace poco  → estabas en otra app y volviste: nada de intro (suelo corto
//                   para que no dé un tirón)
//   · hace rato / nunca → estás abriendo la app: intro entera, con su
//                   "Bienvenido al UCM"
const APP_ARRANQUE = Date.now();
const INTRO_LARGA_MS = 4500;
const INTRO_CORTA_MS = 600;
const VIVO_KEY   = 'pdli_app_vivo';
const VUELTA_MS  = 60 * 60 * 1000;   // menos de una hora fuera = una vuelta
const LATIDO_MS  = 20 * 1000;        // cada cuánto se refresca la huella

function marcarAppViva() {
    try { localStorage.setItem(VIVO_KEY, String(Date.now())); } catch (_e) {}
}

// Se lee ANTES de pisarla: este valor es el de la vida anterior de la app.
// Sin storage (modo privado) sale 0 → intro entera, como hacía siempre.
const ES_VUELTA = (() => {
    let ultima = 0;
    try { ultima = Number(localStorage.getItem(VIVO_KEY)) || 0; } catch (_e) {}
    return ultima > 0 && (Date.now() - ultima) < VUELTA_MS;
})();

marcarAppViva();
// La huella se refresca mientras la app está delante, y se sella justo al
// pasar a segundo plano — que es el último momento en que corre código antes
// de que el sistema se la lleve por delante.
setInterval(() => { if (document.visibilityState === 'visible') marcarAppViva(); }, LATIDO_MS);
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') marcarAppViva();
});
window.addEventListener('pagehide', marcarAppViva);

function esperarIntro() {
    const minimo = ES_VUELTA ? INTRO_CORTA_MS : INTRO_LARGA_MS;
    const falta = minimo - (Date.now() - APP_ARRANQUE);
    return falta > 0 ? new Promise((r) => setTimeout(r, falta)) : Promise.resolve();
}

const SCREENS = {
    loading: document.getElementById('screen-loading'),
    login: document.getElementById('screen-login'),
    'login-sent': document.getElementById('screen-login-sent'),
    'instalar-ios': document.getElementById('screen-instalar-ios'),
    'error-vinculo': document.getElementById('screen-error-vinculo'),
    'error-carga': document.getElementById('screen-error-carga'),
    welcome: document.getElementById('screen-welcome'),
    'ex-cliente': document.getElementById('screen-ex-cliente'),
    app: document.getElementById('screen-app'),
};

// Nivel del cliente (clientes.estado). La app solo cambia de verdad para el
// veterano (pantalla Manada) y el ex cliente (bloqueo). Consulta e inactivo ven
// la app igual que un activo, salvo el acceso al modal de categorías.
function esVeterano() { return state.cliente?.estado === 'veterano'; }
function esExCliente() { return state.cliente?.estado === 'ex_cliente'; }

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STORAGE_PERRO_KEY = 'pdli.perroSeleccionadoId';
const TELEFONO_PUBLICO = '622 922 173';

// Paleta determinística para fallback de foto (cuando el perro no tiene foto)
const PERRO_COLOR_PALETTE = [
    '#D91B1D', '#6B7A3A', '#1f6f8b', '#a05a2c', '#8e3b8e',
    '#3a7d3e', '#b8732a', '#3f5fa3',
];

const state = {
    session: null,
    usuarioCliente: null,    // { id, auth_user_id, cliente_id, nombre, ... }
    cliente: null,           // { id, pack_actual, ... } — datos del cliente dueño
    perros: [],              // ordenados por created_at asc
    perroSeleccionadoId: null,
    citas: [],               // todas las citas del cliente (cualquier estado)
    currentTab: 'rutina',
    rutinaCategoriaActiva: 'ejercicio',  // sub-pestaña activa dentro de Rutina
    rutinaFilas: [],
    reservandoSlot: null,    // { fecha, hora, label } cuando se abre modal
    citaACancelar: null,     // cita object cuando se abre modal
    fotoSeleccionada: null,  // { file, dataUrl } cuando hay preview en modal foto
    calMes: {
        anchorIso: null,           // 1er día del mes mostrado (ISO)
        diaSeleccionadoIso: null,  // día seleccionado, ISO
        slotsPorFecha: {},         // { '2026-05-26': ['10:00','11:00'] }
        sugerencia: null,          // { fecha, hora, label } o null
        numeroProxima: null,       // número de clase de la próxima reserva
    },
    sugerenciaActiva: null,  // sugerencia activa en el modo sugerencia del modal
    modificando: null,       // cita en proceso de modificación: { id, fecha_vieja, hora_vieja, numero_clase }
    rutinaModo: 'rutina',    // 'rutina' | 'progreso' — toggle dentro del tab Rutina
    saludModo: 'bienestar',  // 'bienestar' | 'susalud' — toggle dentro del tab Salud
};

// Token incremental para detectar renders concurrentes de la rutina.
// Cada llamada incrementa el token y, después del await de Supabase, vuelve
// a chequear que sigue siendo el render activo antes de pintar el DOM —
// así evitamos "Cargando…" + lista + empty visibles a la vez cuando dos
// renders se pisan (cambio rápido de sub-pestañas, foco/blur, etc.).
let _renderRutinaToken = 0;

// Email en proceso de verificación por código OTP. Lo fija enviarCodigo()
// y lo usan verificarCodigo() y reenviarCodigo(): el código de 6 dígitos se
// confirma con verifyOtp({ email, token }), así que hay que recordar a qué
// email pertenece el código que la persona está escribiendo.
let emailEnVerificacion = null;

// Mapeo de citas.protocolo (técnico) a label cliente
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

document.addEventListener('DOMContentLoaded', () => {
    bindEventos();
    registrarServiceWorker();
    bootstrapPwaBanner();
    arrancarVigilanteDeCarga();
    bootstrap();

    supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
            if (session) onSesionLista(session);
        } else if (event === 'SIGNED_OUT') {
            state.session = null;
            state.usuarioCliente = null;
            state.cliente = null;
            state.perros = [];
            state.perroSeleccionadoId = null;
            state.citas = [];
            showScreen('login');
        }
    });
});

async function bootstrap() {
    showScreen('loading');

    // ¿La URL trae ?invite=<email>? Es el enlace del correo de invitación.
    // Lo leemos una vez y lo limpiamos de la URL para que no quede pegado.
    const inviteEmail = leerYlimpiarInvite();

    // Timeout tolerante (25s): en iOS, con red lenta, getSession() puede
    // tardar mientras renueva el token. No queremos mandar al login por
    // impaciencia y descartar una sesión que sí existe.
    let session = null;
    try {
        const { data } = await getSessionConTimeout(25000);
        session = data?.session || null;
    } catch (err) {
        // getSession() venció: NO descartamos la sesión. La rescatamos
        // leyéndola directamente del storage resistente.
        console.warn('[app] getSession lento, recuperando del storage:', err);
        try {
            session = await recuperarSesionDeStorage();
        } catch (_e) {
            session = null;
        }
    }

    if (!session) {
        // Cliente invitado: el código ya se lo mandó la edge function.
        // Lo llevamos directo a la pantalla de código con el email cargado,
        // sin pedir otro código (eso invalidaría el de la invitación).
        if (inviteEmail) {
            // iPhone en el navegador: primero instala, y el código lo pega
            // una sola vez ya dentro de la app (ver mostrarInstalarPrimeroIOS).
            if (isIOS() && !isStandalone()) mostrarInstalarPrimeroIOS(inviteEmail);
            else mostrarPantallaCodigoInvitacion(inviteEmail);
        } else {
            // iPhone, app recién instalada: si la invitación viajó con la
            // instalación, vamos directo al código con el correo ya puesto.
            const invitePendiente = (isIOS() && isStandalone()) ? leerInviteCookie() : null;
            if (invitePendiente) {
                mostrarPantallaCodigoInvitacion(invitePendiente);
            } else {
                await esperarIntro();
                showScreen('login');
            }
        }
        return;
    }

    await onSesionLista(session);
}

// bootstrap() y onAuthStateChange('INITIAL_SESSION') llaman los dos aquí, y
// Supabase dispara el evento inicial justo cuando bootstrap ya está en marcha.
// Sin cerrojo el arranque entero corría 2 o 3 veces EN PARALELO: triple
// consulta de usuarios_cliente / clientes / citas y tres procesos escribiendo
// el mismo `state`. Ahora el segundo que llega se engancha al primero en vez
// de duplicarlo. Se libera al terminar, así que un login posterior arranca
// normal. (24/09/2026, auditoría del arranque.)
let _arranqueEnCurso = null;

function onSesionLista(session) {
    if (_arranqueEnCurso) return _arranqueEnCurso;
    _arranqueEnCurso = arrancarSesion(session).finally(() => {
        _arranqueEnCurso = null;
    });
    return _arranqueEnCurso;
}

async function arrancarSesion(session) {
    state.session = session;
    borrarInviteCookie();   // ya entró: la invitación pendiente no hace falta
    showScreen('loading');

    try {
        // Token vencido al abrir la app tras horas: refrescamos ANTES de
        // consultar, si no la primera query se va en 401 y caemos en error-vinculo.
        const expEnSeg = (session?.expires_at || 0) - Math.floor(Date.now() / 1000);
        if (expEnSeg < 60) {
            const { data } = await supabase.auth.refreshSession().catch(() => ({ data: null }));
            if (data?.session) state.session = session = data.session;
        }
        const usuarioCliente = await cargarUsuarioCliente(session.user.id);
        if (!usuarioCliente) {
            showScreen('error-vinculo');
            return;
        }
        state.usuarioCliente = usuarioCliente;

        // Primero el cliente: necesitamos su ESTADO antes de decidir qué cargar.
        state.cliente = await cargarCliente(usuarioCliente.cliente_id);

        // EX CLIENTE: portada mínima de bloqueo. No se carga la app ni se hace
        // ninguna consulta de datos más allá del estado.
        if (esExCliente()) {
            await esperarIntro();
            showScreen('ex-cliente');
            return;
        }

        // Resto de datos en paralelo: perros + citas
        const [perros, citas] = await Promise.all([
            cargarPerros(),
            cargarCitasCliente(),
        ]);
        state.perros = perros;
        state.citas = citas;
        window.PdliFotos?.arranca(); // qué tiene esta cuenta en la Manada; si no contesta, la app sigue igual

        // Recuperar perro seleccionado de sesión previa si sigue siendo válido
        const guardado = sessionStorage.getItem(STORAGE_PERRO_KEY);
        if (guardado && perros.some((p) => p.id === guardado)) {
            state.perroSeleccionadoId = guardado;
        } else {
            state.perroSeleccionadoId = perros[0]?.id || null;
        }

        renderHeader();
        renderSelectorPerros();
        renderCategoriaAcceso();
        renderEnCamino();
        actualizarAvisoPushInicio();
        pintarEntradaAvisos();
        await renderRutinaPerroSeleccionado();
        aplicarModoManada();
        actualizarBadgeMensajes();

        // Tras la intro, el cliente entra directo al perfil. El mensaje
        // editorial ("No buscamos trucos") ya vive dentro del perfil, en
        // la sección "Nuestro enfoque", así que ya no desviamos al welcome.
        await esperarIntro();
        showScreen('app');
        showTab(tabRecordada() || state.currentTab);
        _edadLista = Promise.resolve(window.PdliPrivacidad?.edad(supabase)); // solo mayores de 18: se confirma una vez
    } catch (err) {
        // Error transitorio (red, timeout, un 401 que no llego a recuperarse):
        // NO es un problema de la cuenta, asi que no mandamos a error-vinculo.
        // Esa pantalla queda SOLO para el caso real: sin fila en usuarios_cliente.
        console.error('[app] error cargando datos:', err);
        showScreen('error-carga');
    }
}

function mostrarWelcomeEditorial() {
    const nombrePerro = state.perros[0]?.nombre || 'tu perro';
    setText('welcome-perro-nombre', nombrePerro);
    showScreen('welcome');
}

async function confirmarWelcomeVisto() {
    const btn = document.getElementById('welcome-empezar');
    if (btn) btn.disabled = true;

    try {
        const ahora = new Date().toISOString();
        const { error } = await supabase
            .from('usuarios_cliente')
            .update({ welcome_visto_en: ahora })
            .eq('id', state.usuarioCliente.id);
        if (error) throw error;
        state.usuarioCliente.welcome_visto_en = ahora;
    } catch (err) {
        console.error('[app] no se pudo marcar welcome_visto_en:', err);
        // Aunque falle el UPDATE, dejamos pasar al usuario — la próxima
        // vez le volverá a aparecer, pero al menos no se queda trabado.
    } finally {
        if (btn) btn.disabled = false;
    }

    showScreen('app');
    showTab(state.currentTab);

    // Una vez cerrado el welcome, el banner PWA puede volver a evaluarse.
    if (puedeMostrarseBanner()) intentarMostrarBanner();
}

// ===================== Bindings =====================

const PDLI_THEME_KEY = 'pdli-home-theme';
function aplicarTemaHome(t) {
    const home = document.getElementById('screen-app');
    if (!home) return;
    home.setAttribute('data-theme', t);
    const tg = document.getElementById('theme-toggle');
    if (tg) {
        const moon = tg.querySelector('.theme-toggle__moon');
        const sun = tg.querySelector('.theme-toggle__sun');
        if (moon) moon.hidden = (t === 'oscuro');
        if (sun) sun.hidden = (t !== 'oscuro');
    }
    try { localStorage.setItem(PDLI_THEME_KEY, t); } catch (e) {}
}
function initTemaHome() {
    let t = 'claro';
    try { t = localStorage.getItem(PDLI_THEME_KEY) || 'claro'; } catch (e) {}
    aplicarTemaHome(t);
    // El toggle de tema ahora es un ítem del menú del avatar: su click lo maneja
    // ejecutarItemAvatar('theme-toggle'). No lo enganchamos acá para no duplicar.
    const wd = document.getElementById('work-day');
    if (wd) {
        let s = new Date().toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
        wd.textContent = s.charAt(0).toUpperCase() + s.slice(1);
    }
}

function bindEventos() {
    bindAvisoPushInicio();

    // Al volver a la app (tocaron el push, o vuelve de segundo plano) puede
    // haber un "voy en camino" nuevo que llegó con la app cerrada.
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && state.usuarioCliente?.cliente_id) {
            refrescarEnCamino();
        }
    });

    // Login
    const form = document.getElementById('login-form');
    if (form) form.addEventListener('submit', enviarCodigo);

    const codigoForm = document.getElementById('codigo-form');
    if (codigoForm) codigoForm.addEventListener('submit', verificarCodigo);

    const reenviar = document.getElementById('codigo-reenviar');
    if (reenviar) reenviar.addEventListener('click', reenviarCodigo);

    const pegar = document.getElementById('codigo-pegar');
    if (pegar) pegar.addEventListener('click', pegarCodigo);

    // Si la app corre como PWA instalada, mostramos el aviso de iniciar
    // sesión aquí dentro: en iOS el storage de Safari y el de la PWA están
    // separados, la sesión no pasa de uno al otro.
    if (isStandalone()) {
        const pwaHint = document.getElementById('login-pwa-hint');
        if (pwaHint) pwaHint.hidden = false;
    }

    // iPhone con la app instalada: quien viene del correo de invitación ya
    // tiene su código. Este enlace lo lleva a pegarlo sin pedir otro (pedir
    // otro invalidaría el de la invitación y le haría volver al correo).
    const yaTengo = document.getElementById('login-ya-tengo-codigo');
    if (yaTengo) {
        if (isIOS() && isStandalone()) yaTengo.hidden = false;
        yaTengo.addEventListener('click', irACodigoQueYaTengo);
    }

    bindInstalarPrimeroIOS();

    const otraVez = document.getElementById('login-otra-vez');
    if (otraVez) otraVez.addEventListener('click', () => {
        borrarInviteCookie();
        document.getElementById('login-email').value = '';
        showScreen('login');
    });

    const errorLogout = document.getElementById('error-logout');
    if (errorLogout) errorLogout.addEventListener('click', cerrarSesion);

    // Los dos botones de Reintentar (el de la pantalla de carga y el de la de
    // error) los maneja la SALIDA DE EMERGENCIA de index.html, con un listener
    // delegado. A proposito no se bindean aqui: si este modulo no se parsea, el
    // boton tiene que seguir funcionando. Ver el comentario de ese <script>.

    // Welcome editorial (primer login)
    const welcomeBtn = document.getElementById('welcome-empezar');
    if (welcomeBtn) welcomeBtn.addEventListener('click', confirmarWelcomeVisto);

    // Avatar / logout
    const avatarBtn = document.getElementById('avatar-btn');
    if (avatarBtn) avatarBtn.addEventListener('click', toggleMenuAvatar);

    // Ítems del menú del avatar (Mi familia / Cerrar sesión): se resuelven en
    // POINTERDOWN con handler delegado — mismo endurecimiento que los chips de
    // perro (518ce26) contra la carrera táctil (pointerdown/up en distinto
    // elemento → click re-dirigido al ancestro). El flag deja el click en no-op.
    const avatarMenu = document.getElementById('avatar-menu');
    let avatarItemPointer = false;
    if (avatarMenu) {
        avatarMenu.addEventListener('pointerdown', (e) => {
            const item = e.target.closest('.avatar-menu__item');
            if (!item) return;
            e.preventDefault();
            avatarItemPointer = true;
            ejecutarItemAvatar(item.id);
        });
        avatarMenu.addEventListener('click', (e) => {
            if (avatarItemPointer) { avatarItemPointer = false; return; }
            const item = e.target.closest('.avatar-menu__item');
            if (item) ejecutarItemAvatar(item.id);
        });
    }

    const familiaInvitar = document.getElementById('familia-invitar');
    if (familiaInvitar) familiaInvitar.addEventListener('click', enviarInvitacionFamiliar);

    const familiaLista = document.getElementById('familia-lista');
    if (familiaLista) familiaLista.addEventListener('click', (e) => {
        const btn = e.target.closest('.familia-fila__quitar');
        if (btn) quitarFamiliar(btn.dataset.id, btn.dataset.nombre);
    });

    document.addEventListener('click', (e) => {
        const menu = document.getElementById('avatar-menu');
        const btn = document.getElementById('avatar-btn');
        if (!menu || menu.hasAttribute('hidden')) return;
        if (e.target === btn || btn?.contains(e.target)) return;
        if (menu.contains(e.target)) return;
        cerrarMenuAvatar();
    });

    // Bottom nav
    document.querySelectorAll('.bottom-nav__btn').forEach((btn) => {
        btn.addEventListener('click', () => showTab(btn.dataset.tabTarget));
    });

    // (El CTA "Reservar próxima clase" se eliminó porque ya está la tab
    // "Reservar" en el bottom-nav — quitado en este PR.)

    // CTA "Empezar →" de la card de evaluación de bienestar y felicidad.
    // Abre La Isla en pestaña nueva con perro_id, cliente_id y origen.
    document.getElementById('btn-iniciar-evaluacion')?.addEventListener('click', abrirLaIsla);
    document.getElementById('btn-iniciar-evaluacion-empty')?.addEventListener('click', abrirLaIsla);
    document.getElementById('btn-nueva-evaluacion')?.addEventListener('click', abrirLaIsla);
    document.getElementById('btn-compartir-mejora')?.addEventListener('click', () => _evsSalud && window.PdliFotos?.mejora(_evsSalud.evs));

    // Foto del perro
    const fotoBtn = document.getElementById('perro-foto-btn');
    if (fotoBtn) fotoBtn.addEventListener('click', abrirModalFoto);

    const vermasBtn = document.getElementById('perro-protocolo-vermas');
    if (vermasBtn) vermasBtn.addEventListener('click', abrirModalFichaProtocolo);

    // Manada: acceso al modal de categorías (chip del hero para no-veteranos y
    // badge VETERANO en la barra Manada), edición de mis datos discreta en esa
    // barra, y vuelta a la Manada desde la rutina clásica del veterano.
    document.getElementById('hero-categoria-chip')?.addEventListener('click', abrirModalCategoria);
    document.getElementById('hero-cats')?.addEventListener('click', (e) => { if (e.target.closest('[data-cat]')) abrirModalCategoria(); });
    document.getElementById('hero-badge-veterano')?.addEventListener('click', abrirModalCategoria);
    // #hero-editar-manada ahora es ítem del menú del avatar → lo maneja
    // ejecutarItemAvatar('hero-editar-manada'). Sin binding directo (evita doble).
    document.getElementById('rutina-volver-manada')?.addEventListener('click', volverAManada);

    // Manada: un ÚNICO handler DELEGADO para tarjetas, chips de perro y sus
    // desplegables (bound una sola vez; sobrevive a los re-render de renderManada
    // sin acumular listeners). El cierre al tocar fuera va aparte, calcando el
    // menú del avatar: ignora el toggle (el chip) y el propio menú, así el mismo
    // toque que abre no lo cierra.
    const manadaHome = document.getElementById('manada-home');
    // La SELECCIÓN de un ítem se resuelve en POINTERDOWN, no en click: el
    // pointerdown se dispara ANTES del scale:active de la tarjeta y de cualquier
    // re-render, así que es inmune al re-targeting que redirigía el click al
    // ancestro común (por eso antes "no seleccionaba"). El flag evita el doble
    // proceso con el click sintético posterior.
    let itemSelPointer = false;
    if (manadaHome) manadaHome.addEventListener('pointerdown', (e) => {
        const item = e.target.closest('.mn-chip-menu__it');
        if (!item) return;
        e.preventDefault();
        itemSelPointer = true;
        seleccionarPerroManada(item.dataset.perroId);
    });
    if (manadaHome) manadaHome.addEventListener('click', (e) => {
        // Ítem del desplegable: ya procesado en pointerdown → no-op.
        if (itemSelPointer) { itemSelPointer = false; return; }
        if (e.target.closest('.mn-chip-menu__it')) return;
        // Guard anti-navegación fantasma: un click re-dirigido u originado dentro
        // del menú jamás debe disparar la acción de la tarjeta que lo contiene.
        if (e.target.closest('.mn-chip-menu')) return;
        const chip = e.target.closest('[data-mn-chip]');
        if (chip) {
            if (chip.dataset.single) return;   // un solo perro: chip sin desplegable
            const abierto = chip.parentElement.querySelector('.mn-chip-menu');
            cerrarMenusManada();
            if (!abierto) abrirDropdownPerroManada(chip);
            return;
        }
        const card = e.target.closest('[data-mn-card]');
        if (card) onManadaCard(card.dataset.mnCard);
    });
    // Cierre al tocar fuera (patrón del menú avatar): ignora el toggle y el menú.
    document.addEventListener('click', (e) => {
        if (!document.querySelector('.mn-chip-menu')) return;
        if (e.target.closest('.mn-chip-menu') || e.target.closest('[data-mn-chip]')) return;
        cerrarMenusManada();
    });

    const fotoInput = document.getElementById('foto-input');
    if (fotoInput) fotoInput.addEventListener('change', onFotoSeleccionada);

    const fotoGuardar = document.getElementById('foto-guardar');
    if (fotoGuardar) fotoGuardar.addEventListener('click', guardarFotoPerro);

    // Form "añadir perro" (Bloque 4: solo UI)
    bindFormAgregarPerro();
    bindFormEditarMisDatos();
    bindFormEditarPerro();

    // Mensajes y notas (Bloque A.2)
    bindComposerMensaje();
    bindNotasEjercicio();
    bindRapidoSheet();
    bindTareaLista();
    bindJaimeChat();
    bindGrabacionCliente();

    // Back navigation Android — atrapar el botón atrás físico para cerrar
    // modales / volver a Rutina antes de salir. Idempotente.
    bindBackNavigation();

    // Dictado por voz en notas y reporte (Web Speech API).
    bindBotonesDictado();

    // Toggle Rutina / Mi progreso dentro del tab Rutina.
    bindRutinaModo();
    bindStatsPeriodo();

    // Toggle Bienestar / Su salud + CRUD de eventos de salud.
    bindSaludModo();
    bindSuSalud();

    // Seguimiento de conductas (calendario-semáforo dentro del perfil).
    bindSeguimiento();

    // Entrada "Guías" de la rutina clásica → abre el modal existente.
    document.getElementById('btn-guias-clasica')?.addEventListener('click',
        () => abrirModal('modal-guias'));

    // Modales: cierres genéricos por data-close
    document.querySelectorAll('.modal-pdli').forEach((modal) => {
        modal.addEventListener('click', (e) => {
            if (e.target.closest('[data-close]')) cerrarModal(modal.id);
        });
    });
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        document.querySelectorAll('.modal-pdli:not([hidden])').forEach((m) => cerrarModal(m.id));
    });

    // Reservar cita (botón confirmar dentro del modal)
    const btnReservarConfirmar = document.getElementById('modal-reservar-confirmar');
    if (btnReservarConfirmar) btnReservarConfirmar.addEventListener('click', confirmarReserva);

    // Cancelar cita (botón confirmar dentro del modal)
    const btnCancelarConfirmar = document.getElementById('modal-cancelar-confirmar');
    if (btnCancelarConfirmar) btnCancelarConfirmar.addEventListener('click', confirmarCancelacion);

    // Sub-pestañas dentro de Rutina
    document.querySelectorAll('.rutina-subtab').forEach((btn) => {
        btn.addEventListener('click', () => {
            const cat = btn.dataset.cat;
            if (!cat || cat === state.rutinaCategoriaActiva) return;

            // Actualizar estado visual
            document.querySelectorAll('.rutina-subtab').forEach((b) => {
                const isActive = b.dataset.cat === cat;
                b.classList.toggle('is-active', isActive);
                b.setAttribute('aria-selected', isActive ? 'true' : 'false');
            });

            // Re-render con nueva categoría
            state.rutinaCategoriaActiva = cat;
            renderRutinaPerroSeleccionado();
        });
    });

    // Tarjeta de rutina → abre el detalle del ejercicio
    const rutinaLista = document.getElementById('rutina-lista');
    if (rutinaLista) {
        const abrirDesdeCard = (card) => {
            if (!card) return;
            const fila = (state.rutinaFilas || [])
                .find((r) => r.ejercicios && r.ejercicios.id === card.dataset.ejercicioId);
            if (fila) abrirModalEjercicio(fila.ejercicios, fila.id);
        };
        // Todos los controles que viven DENTRO de la tarjeta se manejan aquí y
        // NO abren el detalle. El resto de la tarjeta sí lo abre.
        rutinaLista.addEventListener('click', (e) => {
            const huella = e.target.closest('.huella-btn');
            if (huella) { registrarEntrenoRapido(huella); return; }
            const escAv = e.target.closest('.esc-avanzar');
            if (escAv) { e.stopPropagation(); escaleraAvanzar(escAv.dataset.asignadoId); return; }
            const escAtras = e.target.closest('.esc-atras');
            if (escAtras) { e.stopPropagation(); escaleraRetroceder(escAtras.dataset.asignadoId); return; }
            const escVer = e.target.closest('.esc-vermas');
            if (escVer) {
                e.stopPropagation();
                const lista = escVer.nextElementSibling;
                if (lista) {
                    const oculta = lista.hasAttribute('hidden');
                    lista.toggleAttribute('hidden', !oculta);
                    const esc = _escaleraCache.get(escVer.dataset.asignadoId);
                    escVer.textContent = oculta ? 'Ocultar los pasos' : `Ver los ${esc ? esc.total : ''} pasos`;
                }
                return;
            }
            if (e.target.closest('.esc-lista, .esc-paso')) { e.stopPropagation(); return; }
            const hecho = e.target.closest('.hecho-btn');
            if (hecho) { onCheckHecho(hecho); return; }
            const tengo = e.target.closest('.tengo__btn');
            if (tengo) { onTengoBtn(tengo); return; }
            const usoBtn = e.target.closest('.uso-btn, .uso-grande');
            if (usoBtn) { registrarUso(usoBtn.dataset.asignadoId, usoBtn); return; }
            const quitarFoto = e.target.closest('.foto-slot__x');
            if (quitarFoto) {
                e.stopPropagation();
                quitarFotoCliente(quitarFoto.dataset.asignadoId, Number(quitarFoto.dataset.idx));
                return;
            }
            const reintentar = e.target.closest('.fotoscli__reintentar');
            if (reintentar) {
                e.stopPropagation();
                const id = reintentar.dataset.asignadoId;
                const file = _fotoEstado.get(String(id))?.file;
                if (file) subirFotoCliente(id, file);
                return;
            }
            const slot = e.target.closest('button.foto-slot');
            if (slot) { pedirFotoCliente(slot.dataset.asignadoId); return; }
            // Una foto ya subida no abre el detalle (evita saltos al mirarla).
            if (e.target.closest('.foto-slot--full')) return;
            abrirDesdeCard(e.target.closest('.rutina-card'));
        });
        rutinaLista.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            // Cada botón de dentro maneja su propia activación.
            if (e.target.closest('.huella-btn, .hecho-btn, .tengo__btn, .uso-btn, .uso-grande, .foto-slot, .foto-slot__x, .esc-avanzar, .esc-atras, .esc-vermas, .fotoscli__reintentar')) return;
            e.preventDefault();
            abrirDesdeCard(e.target.closest('.rutina-card'));
        });
    }

    // Tira de acceso rápido de los recursos que se usan en el momento.
    const tiraUso = document.getElementById('tira-uso');
    if (tiraUso) {
        tiraUso.addEventListener('click', (e) => {
            const b = e.target.closest('.tira-uso__b');
            if (b) registrarUso(b.dataset.asignadoId, b);
        });
    }

    // Swipe horizontal entre tabs principales (bottom-nav)
    initSwipeTabs({
        container: document.querySelector('.app-main'),
        tabs: ['rutina', 'reservar', 'mis-citas', 'salud'],
        getCurrent: () => state.currentTab,
        onChange: (newTab) => showTab(newTab),
    });

    // Swipe horizontal entre sub-tabs de Rutina
    initSwipeTabs({
        container: document.getElementById('tab-rutina'),
        tabs: ['ejercicio', 'cambio_rutina', 'tarea', 'herramienta'],
        getCurrent: () => state.rutinaCategoriaActiva,
        onChange: (cat) => {
            state.rutinaCategoriaActiva = cat;
            document.querySelectorAll('.rutina-subtab').forEach((b) => {
                const isActive = b.dataset.cat === cat;
                b.classList.toggle('is-active', isActive);
                b.setAttribute('aria-selected', isActive ? 'true' : 'false');
            });
            renderRutinaPerroSeleccionado();
        },
    });

    initTemaHome();
}

// ===================== Login =====================
//
// Acceso por código de 6 dígitos (OTP por email), NO por enlace mágico.
//
// En iOS el enlace mágico abre siempre en Safari, mientras la clienta
// usa la PWA instalada — son almacenamientos separados y la sesión queda
// en el contexto equivocado. Con el código, la persona lo escribe DENTRO
// de la app: la sesión nace en el contexto correcto.
//
// Flujo: login (email) → signInWithOtp → login-sent (código) →
// verifyOtp → onAuthStateChange(SIGNED_IN) → onSesionLista.

/**
 * Paso 1: la clienta escribe su email. Pedimos el código a Supabase
 * (signInWithOtp manda el código de 6 dígitos según la plantilla de
 * email) y pasamos a la pantalla de ingreso de código.
 */
async function enviarCodigo(e) {
    e.preventDefault();
    const input = document.getElementById('login-email');
    const errEl = document.getElementById('login-error');
    const btn = document.getElementById('login-submit');

    const email = input.value.trim().toLowerCase();
    errEl.hidden = true;
    errEl.textContent = '';

    if (!EMAIL_RE.test(email)) {
        errEl.textContent = 'Email inválido.';
        errEl.hidden = false;
        return;
    }

    btn.disabled = true;
    btn.textContent = 'Enviando…';

    try {
        const { error } = await supabase.auth.signInWithOtp({ email });
        if (error) throw error;

        emailEnVerificacion = email;
        document.getElementById('email-enviado').textContent = email;

        // Dejamos la pantalla de código limpia antes de mostrarla.
        const codigoInput = document.getElementById('codigo-input');
        if (codigoInput) codigoInput.value = '';
        ocultarMensaje('codigo-error');
        ocultarMensaje('codigo-aviso');

        showScreen('login-sent');
        if (codigoInput) codigoInput.focus();
        // Acabamos de mandar un código: el botón "Reenviar" arranca en
        // cooldown para que nadie pida otro antes de que llegue el primero.
        iniciarCooldownReenvio();
    } catch (err) {
        console.error('[app] envío de código error:', err);
        errEl.textContent = mensajeErrorEnvio(err);
        errEl.hidden = false;
    } finally {
        btn.disabled = false;
        btn.textContent = 'Enviar código';
    }
}

/**
 * Paso 2: la clienta escribe el código de 6 dígitos. Lo verificamos con
 * verifyOtp. Si crea sesión, onAuthStateChange (SIGNED_IN) toma el control
 * y arranca onSesionLista() — no tocamos la pantalla acá. Si el código es
 * incorrecto o caducó, mostramos el error y dejamos reintentar sin recargar.
 */
async function verificarCodigo(e) {
    e.preventDefault();
    const input = document.getElementById('codigo-input');
    const errEl = document.getElementById('codigo-error');
    const btn = document.getElementById('codigo-submit');

    const token = (input.value || '').replace(/\D/g, '');
    ocultarMensaje('codigo-error');
    ocultarMensaje('codigo-aviso');

    if (token.length !== 6) {
        errEl.textContent = 'El código tiene 6 dígitos.';
        errEl.hidden = false;
        return;
    }
    if (!emailEnVerificacion) {
        errEl.textContent = 'Vuelve a introducir tu email para pedir un código nuevo.';
        errEl.hidden = false;
        return;
    }

    btn.disabled = true;
    btn.textContent = 'Entrando…';

    try {
        const { error } = await supabase.auth.verifyOtp({
            email: emailEnVerificacion,
            token,
            type: 'email',
        });
        if (error) throw error;
        // Sesión creada: onAuthStateChange (SIGNED_IN) → onSesionLista().
        // No reseteamos el botón: la pantalla cambia sola.
    } catch (err) {
        console.error('[app] verificación de código error:', err);
        errEl.textContent = mensajeErrorCodigo(err);
        errEl.hidden = false;
        btn.disabled = false;
        btn.textContent = 'Entrar';
        input.focus();
        input.select();
    }
}

/**
 * Botón "Pegar código": lee el portapapeles y, si encuentra un código de
 * 6 dígitos, lo carga en el campo. navigator.clipboard puede fallar (el
 * navegador lo bloquea, iOS pide permiso, etc.) — si pasa, no rompe nada:
 * el cliente escribe el código a mano como siempre. El pegado normal del
 * teclado sobre el input sigue funcionando aparte de este botón.
 */
async function pegarCodigo() {
    const input = document.getElementById('codigo-input');
    if (!input) return;
    ocultarMensaje('codigo-aviso');
    try {
        const texto = await navigator.clipboard.readText();
        const digitos = (texto || '').replace(/\D/g, '');
        if (digitos.length === 6) {
            input.value = digitos;
            input.focus();
            ocultarMensaje('codigo-error');
        } else {
            avisarCodigo('No encontramos un código de 6 dígitos. Escríbelo a mano.');
        }
    } catch (_e) {
        avisarCodigo('Pega el código en la casilla o escríbelo a mano.');
    }
}

// Muestra un aviso suave en la pantalla de código (no es un error).
function avisarCodigo(mensaje) {
    const avisoEl = document.getElementById('codigo-aviso');
    if (avisoEl) { avisoEl.textContent = mensaje; avisoEl.hidden = false; }
}

/**
 * "Reenviar código": vuelve a pedir un código a Supabase. Esto dispara un
 * correo y el SMTP tiene rate-limit — si responde 429, avisamos que espere.
 */
async function reenviarCodigo() {
    const errEl = document.getElementById('codigo-error');
    const avisoEl = document.getElementById('codigo-aviso');
    const btn = document.getElementById('codigo-reenviar');

    ocultarMensaje('codigo-error');
    ocultarMensaje('codigo-aviso');

    if (!emailEnVerificacion) {
        showScreen('login');
        return;
    }

    btn.disabled = true;
    btn.textContent = 'Enviando…';

    try {
        const { error } = await supabase.auth.signInWithOtp({ email: emailEnVerificacion });
        if (error) throw error;

        avisoEl.textContent = 'Te hemos enviado un código nuevo. Revisa tu correo.';
        avisoEl.hidden = false;
        const input = document.getElementById('codigo-input');
        if (input) { input.value = ''; input.focus(); }
        // Código nuevo en camino: el botón vuelve a quedar en cooldown.
        iniciarCooldownReenvio();
    } catch (err) {
        console.error('[app] reenvío de código error:', err);
        errEl.textContent = mensajeErrorEnvio(err);
        errEl.hidden = false;
        // El envío falló: dejamos reintentar de inmediato, sin cooldown.
        btn.disabled = false;
        btn.textContent = 'Reenviar código';
    }
}

// Cooldown del botón "Reenviar código". Cada reenvío dispara un correo y
// el SMTP tiene rate-limit; 30s da tiempo a que llegue el primer código
// antes de tentar otro. El botón queda deshabilitado mostrando la cuenta
// regresiva ("Reenviar código (30s)") hasta volver a su estado normal.
const REENVIO_COOLDOWN_S = 30;
let _reenvioTimer = null;

function iniciarCooldownReenvio() {
    const btn = document.getElementById('codigo-reenviar');
    if (!btn) return;
    if (_reenvioTimer) clearInterval(_reenvioTimer);

    let restante = REENVIO_COOLDOWN_S;
    btn.disabled = true;
    btn.textContent = `Reenviar código (${restante}s)`;

    _reenvioTimer = setInterval(() => {
        restante -= 1;
        if (restante <= 0) {
            clearInterval(_reenvioTimer);
            _reenvioTimer = null;
            btn.disabled = false;
            btn.textContent = 'Reenviar código';
        } else {
            btn.textContent = `Reenviar código (${restante}s)`;
        }
    }, 1000);
}

// Lee ?invite=<email> de la URL (el enlace del correo de invitación) y lo
// borra de la barra de direcciones para que no quede pegado. Devuelve el
// email validado, o null si no viene o no parece un email.
function leerYlimpiarInvite() {
    let email = null;
    try {
        const params = new URLSearchParams(window.location.search);
        const raw = params.get('invite');
        if (raw) {
            email = raw.trim().toLowerCase();
            params.delete('invite');
            const qs = params.toString();
            const nuevaUrl = window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash;
            history.replaceState(null, '', nuevaUrl);
        }
    } catch (_e) { /* URL rara: seguimos sin invite */ }
    return (email && EMAIL_RE.test(email)) ? email : null;
}

// Flujo de invitación: el cliente llega con el código YA enviado por la
// edge function. Lo dejamos directo en la pantalla de código con el email
// cargado, sin llamar a signInWithOtp. El cooldown del botón "Reenviar"
// arranca igual que en enviarCodigo: evita que un toque por reflejo pida
// otro código y, con eso, invalide el de la invitación.
function mostrarPantallaCodigoInvitacion(email) {
    emailEnVerificacion = email;
    const emailEl = document.getElementById('email-enviado');
    if (emailEl) emailEl.textContent = email;

    const codigoInput = document.getElementById('codigo-input');
    if (codigoInput) codigoInput.value = '';
    ocultarMensaje('codigo-error');
    ocultarMensaje('codigo-aviso');

    showScreen('login-sent');
    if (codigoInput) codigoInput.focus();
    iniciarCooldownReenvio();
}

// ───────── Instalar primero en iPhone (30/11/2026) ─────────
// En iPhone, Safari y la app instalada guardan sus datos por separado: quien
// entraba en Safari y después instalaba, al abrir el icono tenía que pedir
// OTRO código y volver al correo. Ahora, si llega desde el correo de
// invitación con un iPhone, primero instala y pega el código una sola vez,
// ya dentro de la app. Android no cambia: allí la sesión sí se conserva.

const INVITE_COOKIE = 'pdli_invite';
let _inviteInstalarIOS = null;

// Desde iOS 17.2, al añadir una web a la pantalla de inicio el sistema copia
// las cookies del navegador a la app instalada (localStorage NO). Guardamos el
// correo de la invitación en una cookie corta para que la app recién instalada
// arranque directa en la pantalla del código. No lleva ningún secreto: es el
// mismo correo que ya viaja en el enlace. Si el iPhone no la copia, no pasa
// nada: en el login queda el enlace "Ya tengo mi código".
function guardarInviteCookie(email) {
    try {
        document.cookie = `${INVITE_COOKIE}=${encodeURIComponent(email)}; Max-Age=172800; Path=/clases/; SameSite=Lax; Secure`;
    } catch (_e) { /* sin cookies: seguimos igual */ }
}

function leerInviteCookie() {
    try {
        const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${INVITE_COOKIE}=([^;]*)`));
        if (!m) return null;
        const email = decodeURIComponent(m[1]).trim().toLowerCase();
        return EMAIL_RE.test(email) ? email : null;
    } catch (_e) { return null; }
}

function borrarInviteCookie() {
    try {
        document.cookie = `${INVITE_COOKIE}=; Max-Age=0; Path=/clases/; SameSite=Lax; Secure`;
    } catch (_e) { /* nada */ }
}

// Qué navegador de iPhone tenemos delante, para dar los pasos que tocan:
//   'safari'  → Safari (o la vista de Safari que abre Gmail): se puede instalar.
//   'chrome'  → Chrome para iPhone: se puede, pero Compartir está en otro sitio.
//   'interno' → el navegador de dentro de otra app: ahí NO existe "Añadir a
//               pantalla de inicio" y hay que salir a Safari.
//   'otro'    → cualquier otro (Firefox, Edge…): pasos genéricos.
function navegadorIOS() {
    const ua = navigator.userAgent || '';
    if (/FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|MicroMessenger|Line\/|GSA\/|Twitter|TikTok|musical_ly|Snapchat|Pinterest/i.test(ua)) return 'interno';
    if (/CriOS/i.test(ua)) return 'chrome';
    if (/FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo/i.test(ua)) return 'otro';
    // Un navegador de verdad lleva "Safari/" en su identificación; el
    // navegador incrustado en otra app, normalmente no.
    if (!/Safari\//i.test(ua)) return 'interno';
    return 'safari';
}

// Texto del paso 1 ("Compartir") según el navegador. Desde iOS 26 Safari
// esconde Compartir detrás de los tres puntos en su diseño por defecto.
function textoPasoCompartirIOS() {
    const nav = navegadorIOS();
    if (nav === 'chrome') {
        return 'Toca el icono <strong>Compartir</strong>, en la barra donde aparece la dirección de la página.';
    }
    if (nav === 'otro') {
        return 'Abre el menú de tu navegador y toca <strong>Compartir</strong>.';
    }
    return 'Toca el icono <strong>Compartir</strong>. Si no lo ves, toca antes los tres puntos <strong>···</strong> de la barra de Safari.';
}

function enlaceInvitacion(email) {
    return `${window.location.origin}/clases/?invite=${encodeURIComponent(email)}`;
}

function verVistaInstalarIOS(vista) {
    const pasos = document.getElementById('instalar-ios-pasos');
    const otro = document.getElementById('instalar-ios-otro');
    if (pasos) pasos.hidden = vista !== 'pasos';
    if (otro) otro.hidden = vista !== 'otro';
    window.scrollTo(0, 0);
}

function mostrarInstalarPrimeroIOS(email) {
    _inviteInstalarIOS = email;
    guardarInviteCookie(email);

    const paso1 = document.getElementById('instalar-ios-paso1');
    if (paso1) paso1.innerHTML = textoPasoCompartirIOS();

    // x-safari-https:// abre el enlace en Safari desde el navegador de otra
    // app (iOS 17+). Si el iPhone no lo admite, el botón no hace nada y queda
    // la indicación del menú y el "Copiar el enlace".
    const abrir = document.getElementById('instalar-ios-abrir-safari');
    if (abrir) abrir.href = `x-safari-${enlaceInvitacion(email)}`;

    ocultarMensaje('codigo-error');
    const copiado = document.getElementById('instalar-ios-copiado');
    if (copiado) copiado.hidden = true;

    verVistaInstalarIOS(navegadorIOS() === 'interno' ? 'otro' : 'pasos');
    showScreen('instalar-ios');
    ocultarBannerInstall();   // por si el cartel de instalar ya había asomado
}

function bindInstalarPrimeroIOS() {
    const seguir = document.getElementById('instalar-ios-seguir');
    if (seguir) seguir.addEventListener('click', () => {
        // El flujo de siempre: pega el código aquí mismo, en el navegador.
        if (_inviteInstalarIOS) mostrarPantallaCodigoInvitacion(_inviteInstalarIOS);
        else showScreen('login');
    });

    const noAparece = document.getElementById('instalar-ios-no-aparece');
    if (noAparece) noAparece.addEventListener('click', () => verVistaInstalarIOS('otro'));

    const copiar = document.getElementById('instalar-ios-copiar');
    if (copiar) copiar.addEventListener('click', async () => {
        const aviso = document.getElementById('instalar-ios-copiado');
        if (!_inviteInstalarIOS || !aviso) return;
        try {
            await navigator.clipboard.writeText(enlaceInvitacion(_inviteInstalarIOS));
            aviso.textContent = 'Enlace copiado. Pégalo en Safari; después tendrás que volver a copiar tu código del correo.';
        } catch (_e) {
            aviso.textContent = 'No se pudo copiar. Vuelve al correo y abre el enlace desde Safari.';
        }
        aviso.hidden = false;
    });
}

// Login dentro de la app instalada en iPhone: "Ya tengo mi código". Va a la
// pantalla del código con el correo escrito, SIN pedir un código nuevo.
function irACodigoQueYaTengo() {
    const input = document.getElementById('login-email');
    const errEl = document.getElementById('login-error');
    const email = (input?.value || '').trim().toLowerCase();
    if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
    if (!EMAIL_RE.test(email)) {
        if (errEl) {
            errEl.textContent = 'Escribe primero tu correo, el mismo en el que recibiste el código.';
            errEl.hidden = false;
        }
        if (input) input.focus();
        return;
    }
    mostrarPantallaCodigoInvitacion(email);
}

// ¿El error de Supabase es un rate-limit de envío de emails? El SMTP tiene
// cupo limitado; cuando se agota, signInWithOtp responde 429.
function esRateLimit(err) {
    if (!err) return false;
    if (err.status === 429) return true;
    const txt = `${err.code || ''} ${err.message || ''}`.toLowerCase();
    return /rate.?limit|too many|429/.test(txt);
}

function mensajeErrorEnvio(err) {
    if (esRateLimit(err)) {
        return 'Has pedido varios códigos seguidos. Espera un minuto antes de volver a intentarlo.';
    }
    return err?.message
        ? `No se pudo enviar el código: ${err.message}`
        : 'No se pudo enviar el código. Inténtalo de nuevo.';
}

function mensajeErrorCodigo(err) {
    const txt = `${err?.code || ''} ${err?.message || ''}`.toLowerCase();
    if (txt.includes('expired') || txt.includes('invalid') || txt.includes('token')) {
        return 'El código no es correcto o ha caducado. Pide uno nuevo.';
    }
    return err?.message
        ? `No se pudo verificar el código: ${err.message}`
        : 'No se pudo verificar el código. Inténtalo de nuevo.';
}

function ocultarMensaje(id) {
    const el = document.getElementById(id);
    if (el) { el.hidden = true; el.textContent = ''; }
}

async function cerrarSesion() {
    try {
        await supabase.auth.signOut();
    } catch (err) {
        console.error('[app] signOut error:', err);
    }
    cerrarMenuAvatar();
    showScreen('login');
    if (window.PdliFotos?.hay()) location.reload(); // que no quede nada de la Manada para quien entre después
}

function toggleMenuAvatar() {
    const menu = document.getElementById('avatar-menu');
    const btn = document.getElementById('avatar-btn');
    const open = menu.hasAttribute('hidden');
    if (open) {
        menu.removeAttribute('hidden');
        btn.setAttribute('aria-expanded', 'true');
    } else {
        cerrarMenuAvatar();
    }
}

function cerrarMenuAvatar() {
    const menu = document.getElementById('avatar-menu');
    const btn = document.getElementById('avatar-btn');
    menu?.setAttribute('hidden', '');
    btn?.setAttribute('aria-expanded', 'false');
}

// Acción de un ítem del menú del avatar por id (la invocan los handlers
// delegados de pointerdown/click). abrirModalFamilia ya cierra el menú.
function ejecutarItemAvatar(id) {
    if (id === 'familia-btn') abrirModalFamilia();
    else if (id === 'logout-btn') cerrarSesion();
    else if (id === 'privacidad-btn') { cerrarMenuAvatar(); window.PdliPrivacidad?.abre(); }
    else if (id === 'tutorial-btn') { cerrarMenuAvatar(); window.PdliTutoriales?.abre(); }
    else if (id === 'grabacion-btn') { cerrarMenuAvatar(); abrirModalGrabacion(); }
    // Tema y "editar mis datos" ahora viven dentro del menú del avatar
    // (hero despejado). Se manejan acá para no duplicar con bindings directos.
    else if (id === 'theme-toggle') {
        const cur = document.getElementById('screen-app')?.getAttribute('data-theme');
        aplicarTemaHome(cur === 'oscuro' ? 'claro' : 'oscuro');
        // No cerramos el menú: deja alternar y ver el cambio al toque.
    }
    else if (id === 'hero-editar-manada') { cerrarMenuAvatar(); abrirModalEditarMisDatos(); }
    else if (id === 'avisos-btn') alternarAvisos();
    else if (id === 'manada-perfil-btn') { cerrarMenuAvatar(); window.PdliFotos?.perfil(); }
}

// ── Avisos: un solo sitio ────────────────────────────────────────────
// Los avisos se piden UNA vez, en la franja del inicio. Aquí, dentro del
// menú del avatar, viven de forma permanente como ajuste: quien cerró la
// franja puede activarlos, y quien los tiene puestos puede quitarlos.
// Antes había una segunda invitación dentro de Salud > Su salud que no
// respetaba el "ahora no" de la franja: se le pedía al cliente dos veces
// lo mismo. Se quitó el 30/09/2026 a petición de Charly.

let _avisosOcupado = false;

async function pintarEntradaAvisos() {
    const btn = document.getElementById('avisos-btn');
    const lbl = document.getElementById('avisos-btn-lbl');
    if (!btn || !lbl) return;
    let estado;
    try { estado = await estadoNotificaciones(); } catch (_e) { estado = 'no-soportado'; }
    // En un navegador que no los admite (iOS sin instalar la app) no se
    // enseña la opción: no lleva a ninguna parte.
    if (estado === 'no-soportado') { btn.hidden = true; return; }
    btn.hidden = false;
    btn.dataset.estado = estado;
    lbl.textContent = estado === 'activo'     ? 'Avisos activados'
                    : estado === 'bloqueado'  ? 'Avisos bloqueados'
                    :                           'Activar avisos';
}

async function alternarAvisos() {
    if (_avisosOcupado) return;
    const btn = document.getElementById('avisos-btn');
    const lbl = document.getElementById('avisos-btn-lbl');
    if (!btn || !lbl) return;
    const estado = btn.dataset.estado;

    if (estado === 'bloqueado') {
        cerrarMenuAvatar();
        toast('Los avisos están bloqueados para este sitio. Actívalos desde los ajustes de tu navegador, en el candado junto a la dirección.', 'error', 6000);
        return;
    }

    _avisosOcupado = true;
    const antes = lbl.textContent;
    lbl.textContent = estado === 'activo' ? 'Quitando…' : 'Activando…';
    try {
        if (estado === 'activo') {
            await desactivarNotificaciones();
            toast('Avisos desactivados', 'ok');
        } else {
            await activarNotificaciones();
            toast('Avisos activados', 'ok');
            // Si la franja del inicio seguía puesta, ya no hace falta.
            const franja = document.getElementById('aviso-push-inicio');
            if (franja) franja.hidden = true;
        }
    } catch (err) {
        console.error('[push-cliente] desde el menú:', err);
        lbl.textContent = antes;
        toast(clasificarErrorPush(err) === 'denied'
            ? 'Has bloqueado los avisos para este sitio. Actívalos en los ajustes de tu navegador.'
            : 'No se pudieron activar. Inténtalo otra vez en un momento.', 'error', 6000);
    } finally {
        _avisosOcupado = false;
        pintarEntradaAvisos();
    }
}

// ===================== Mi familia (cliente principal) =====================

function esPrincipal() {
    return state.usuarioCliente?.rol === 'principal';
}

async function abrirModalFamilia() {
    cerrarMenuAvatar();
    await cargarYRenderMiembros();
    abrirModal('modal-familia');
}

async function cargarYRenderMiembros() {
    const cont = document.getElementById('familia-lista');
    if (!cont) return;
    // 06/10/2026 — Solo los que han entrado alguna vez. La invitacion crea la
    // cuenta al enviarla, asi que una invitacion que nunca se uso aparecia aqui
    // como un miembro mas: a una clienta le salieron tres veces su propio
    // nombre porque el correo no le llegaba y se reintento. Ver la vista
    // public.miembros_cliente.
    const { data, error } = await supabase
        .from('miembros_cliente')
        .select('id, nombre, rol')
        .eq('cliente_id', state.usuarioCliente.cliente_id)
        .eq('ha_entrado', true)
        .order('rol', { ascending: true })   // 'principal' antes que 'secundario'
        .order('creado_en', { ascending: true });
    if (error) {
        console.error('[familia] error cargando miembros:', error);
        cont.innerHTML = '<p class="error-message">No se pudieron cargar los familiares.</p>';
        return;
    }
    cont.innerHTML = (data || []).map((m) => {
        const filaPrincipal = m.rol === 'principal';
        const etiqueta = filaPrincipal ? 'Principal' : 'Familiar';
        const quitar = filaPrincipal ? '' :
            `<button type="button" class="familia-fila__quitar" data-id="${escapeHTML(m.id)}" data-nombre="${escapeHTML(m.nombre)}">Quitar</button>`;
        // El lápiz sale solo en TU fila: cada uno corrige su propio nombre.
        const esMiFila = (m.id === state.usuarioCliente?.id);
        const lapiz = esMiFila
            ? `<button type="button" class="familia-fila__editar" id="familia-editar-mi-nombre" aria-label="Cambiar mi nombre" title="Cambiar mi nombre"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>`
            : '';
        return `<div class="familia-fila">
            <div class="familia-fila__info">
                <span class="familia-fila__nombre-wrap"><span class="familia-fila__nombre">${escapeHTML(m.nombre)}</span>${lapiz}</span>
                <span class="familia-fila__rol">${etiqueta}</span>
            </div>
            ${quitar}
        </div>`;
    }).join('');

    cont.querySelector('#familia-editar-mi-nombre')
        ?.addEventListener('click', () => abrirModalMiNombre());
}

async function enviarInvitacionFamiliar() {
    const nombreEl = document.getElementById('familia-inv-nombre');
    const emailEl = document.getElementById('familia-inv-email');
    const errEl = document.getElementById('familia-inv-error');
    const btn = document.getElementById('familia-invitar');

    const nombre = (nombreEl.value || '').trim();
    const email = (emailEl.value || '').trim().toLowerCase();
    errEl.hidden = true;
    errEl.textContent = '';

    if (!nombre) { errEl.textContent = 'Escribe el nombre del familiar.'; errEl.hidden = false; return; }
    if (!EMAIL_RE.test(email)) { errEl.textContent = 'Email inválido.'; errEl.hidden = false; return; }

    // Cupo. El guardia de verdad sigue siendo la edge function; esto es para
    // que el aviso diga el número que le toca a ESTE cliente. El texto de la
    // función está escrito a fuego en 3 y no sirve para quien tiene más
    // (clientes.max_familiares, 04/11/2026).
    const tope = Number(state.cliente?.max_familiares) || 3;
    try {
        const { count, error: errCount } = await supabase
            .from('usuarios_cliente')
            .select('id', { count: 'exact', head: true })
            .eq('cliente_id', state.usuarioCliente.cliente_id)
            .eq('rol', 'secundario');
        if (errCount) throw errCount;
        if ((count ?? 0) >= tope) {
            errEl.textContent = `Has alcanzado el máximo de ${tope} familiares en tu cuenta.`;
            errEl.hidden = false;
            return;
        }
    } catch (e) {
        // Si no se puede contar, se deja pasar: la edge function lo frena igual.
        console.error('[familia] no se pudo comprobar el cupo:', e);
    }

    btn.disabled = true;
    btn.textContent = 'Enviando…';

    const { data, error } = await supabase.functions.invoke('invitar-familiar', {
        body: { email, nombre },
    });

    // Mismo manejo que admin/cliente.js: si la función responde 4xx/5xx,
    // el cuerpo { ok, error } viene en error.context.
    let resultado = data;
    if (error?.context && typeof error.context.json === 'function') {
        resultado = await error.context.json().catch(() => null);
    }

    if (!resultado?.ok) {
        let detalle = resultado?.error || error?.message || 'No se pudo enviar la invitación.';
        // La edge function dice siempre "máximo de 3": se cambia por el de
        // este cliente, que es el que de verdad se le aplica.
        if (/m[áa]ximo de 3 familiares/i.test(detalle) && tope !== 3) {
            detalle = `Has alcanzado el máximo de ${tope} familiares en tu cuenta.`;
        }
        console.error('[familia] invitar-familiar falló:', { detalle, error });
        errEl.textContent = detalle;
        errEl.hidden = false;
        btn.disabled = false;
        btn.textContent = 'Invitar familiar';
        return;
    }

    nombreEl.value = '';
    emailEl.value = '';
    toast(`Invitación enviada a ${nombre}`, 'info');
    await cargarYRenderMiembros();

    btn.disabled = false;
    btn.textContent = 'Invitar familiar';
}

async function quitarFamiliar(id, nombre) {
    if (!id) return;
    if (!confirm(`¿Quitar a ${nombre} de tu familia? Perderá el acceso a la app.`)) return;
    const { error } = await supabase
        .from('usuarios_cliente')
        .delete()
        .eq('id', id);
    if (error) {
        console.error('[familia] error al quitar familiar:', error);
        toast('No se pudo quitar al familiar', 'error');
        return;
    }
    toast(`${nombre} ya no tiene acceso`, 'info');
    await cargarYRenderMiembros();
}

// ===================== Datos =====================

async function cargarUsuarioCliente(authUserId) {
    for (let intento = 0; intento < 2; intento++) {
        const { data, error } = await supabase
            .from('usuarios_cliente')
            .select('*')
            .eq('auth_user_id', authUserId)
            .maybeSingle();
        if (!error) return data || null;
        // 401 / JWT vencido en el primer intento: refrescamos y reintentamos.
        const esAuth = error.code === 'PGRST301'
            || error.status === 401
            || /jwt|token|401/i.test(error.message || '');
        if (esAuth && intento === 0) {
            await supabase.auth.refreshSession().catch(() => {});
            continue;
        }
        console.error('[app] error cargando usuario_cliente:', error);
        throw error;
    }
    return null;
}

async function cargarPerros() {
    // RLS filtra al cliente_id propio del usuario logueado.
    const { data, error } = await supabase
        .from('perros')
        .select('*')
        .order('prioridad', { ascending: true })
        .order('created_at', { ascending: true });
    if (error) {
        console.error('[app] error cargando perros:', error);
        throw error;
    }
    return data || [];
}

async function cargarCliente(clienteId) {
    if (!clienteId) return null;
    // Campos editables (modal "Mis datos") + pack_actual (para el hero).
    const { data, error } = await supabase
        .from('clientes')
        .select('id, nombre, apellido1, apellido2, telefono, email, direccion, ubicacion_maps, zona, pack_actual, clase_extra_habilitada, estado, grabacion_estado, grabacion_actualizado_en, podio_oculto, max_familiares')
        .eq('id', clienteId)
        .maybeSingle();
    if (error) {
        console.error('[app] error cargando cliente:', error);
        return null;
    }
    return data || null;
}

async function cargarCitasCliente() {
    if (!state.usuarioCliente?.cliente_id) return [];
    // RLS filtra a citas del cliente propio.
    const { data, error } = await supabase
        .from('citas')
        .select('*')
        .order('fecha', { ascending: true })
        .order('hora', { ascending: true });
    if (error) {
        console.error('[app] error cargando citas:', error);
        return [];
    }
    return data || [];
}

async function cargarRutinaDelPerro(perroId) {
    const { data, error } = await supabase
        .from('ejercicios_asignados')
        .select('id, ejercicio_id, asignado_en, posicion_rutina, progresa_de, min_semanal, max_diario, valor_comida, valor_comida_nombre, nota_cliente, parametros, dificultad, objetivo_seg, objetivo_distancia, reps_sugeridas_min, reps_sugeridas_max, grupo_protocolo, ejercicios (id, codigo, nombre, descripcion, categoria, como_se_hace, instrucciones, video_url, es_escalera)')
        .eq('perro_id', perroId)
        .eq('activo', true)
        .order('posicion_rutina', { ascending: true });
    if (error) {
        console.error('[app] error cargando rutina:', error);
        throw error;
    }
    return data || [];
}

// ───────────────────────────────────────────────────────────
// Cumplimiento de targets (Paso 6 — parte 1)
// ───────────────────────────────────────────────────────────

// Cache de la RPC get_progreso_perro: { ejercicio_asignado_id → row }
const _progresoCache = new Map();
let _progresoDia = '';   // día en que se leyó: al pasar de día hay que releerlo

// Con la app abierta de un día para otro, "Hecho hoy" y la semana se quedaban
// en los de ayer. Al volver a mirarla, si ha cambiado el día, se vuelve a leer.
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !_progresoDia || !state.perroSeleccionadoId) return;
    if (_progresoDia !== formatearFechaLocal(new Date())) renderRutinaPerroSeleccionado();
});

// Cache de la RPC get_racha_perro: { ejercicio_asignado_id → racha_semanas }
const _rachaCache = new Map();

// Cache del historial semanal por ejercicio, calculado 100% en el frontend
// (sin RPC nueva): { ejercicio_asignado_id → [{ idx, count, estado, actual }] }.
// Semana 0 = la de asignación; cada semana va de lunes a domingo. El color de cada semana usa la MISMA lógica que el chip.
const _historialCache = new Map();

// Lunes 00:00:00 local en ISO (UTC). Si hoy es domingo, retrocede 6 días.
function inicioSemanaLocalIso() {
    const d = new Date();
    const dia = d.getDay();                  // 0=domingo, 1=lunes, ..., 6=sábado
    const offset = (dia === 0) ? 6 : (dia - 1);
    const lunes = new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset, 0, 0, 0, 0);
    return lunes.toISOString();
}

// 'YYYY-MM-DD' del lunes local de esta semana (para registros_tarea.semana_inicio).
// Usa formatearFechaLocal (NO toISOString) para no correr el día en Madrid UTC+2.
function inicioSemanaLocalFecha() {
    const d = new Date();
    const dia = d.getDay();
    const offset = (dia === 0) ? 6 : (dia - 1);
    const lunes = new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset, 0, 0, 0, 0);
    return formatearFechaLocal(lunes);
}

// 00:00:00 local de hoy en ISO (UTC).
function inicioDiaLocalIso() {
    const d = new Date();
    const inicio = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
    return inicio.toISOString();
}

// 'YYYY-MM-DD' del día LOCAL (sin toISOString, que correría el día en
// Madrid UTC+2). Mismo criterio que el formatearFechaLocal del admin.
function formatearFechaLocal(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

// ───────────────────────────────────────────────────────────
// Asistente India (Fase 1, sin IA). Botón flotante + burbuja con UN aviso.
// India está callada (Charly, 29/12/2026: «está todo el tiempo con algún
// mensaje»): si tiene algo que decir trae algo en la boca (zapatilla: algo
// pendiente; hueso: buena noticia) y la burbuja se abre solo al tocarla. La única que se abre sola es la bienvenida,
// una vez en la vida, y la invitación a los vídeos del tutorial, otra.
// ───────────────────────────────────────────────────────────
const JAIME_BIENVENIDA_KEY = 'jaime_bienvenida_vista';
let _jaimeAvisoActual = null;   // { texto, ctaLabel, ctaAccion } o null

// ── Los avisos de India: lo que trae en la boca («marca») ──
//   · Como mucho un aviso al día. Los `urgente` (el plazo del pack que se
//     acaba, una cita de salud, un cumpleaños, el permiso de grabación) no esperan a mañana.
//   · Lo que ya se abrió no vuelve a marcar hasta pasados `cada` días (sin
//     `cada`, nunca). Tocando a India se puede releer mientras siga vigente.
//   · Un aviso cuenta como visto al ABRIRLO, no al ponerse la marca. Si en tres
//     días distintos no lo abren, se da por visto para que no tape a los demás.
const INDIA_AVISOS_KEY = 'pdli_india_avisos';
let _jaimePendiente = null;     // el que está detrás de la marca
let _jaimeRespaldo = null;      // lo que cuenta si la tocan sin marca
let _jaimeTurno = 0;
let _jaimePerroAviso = null;
let _indiaMemo = null;
function indiaMemo() {
    if (_indiaMemo) return _indiaMemo;
    try { _indiaMemo = JSON.parse(localStorage.getItem(INDIA_AVISOS_KEY)); } catch (_e) { /* modo privado */ }
    if (!_indiaMemo || typeof _indiaMemo !== 'object') _indiaMemo = {};
    _indiaMemo.v = _indiaMemo.v || {};   // id → último día que se abrió
    _indiaMemo.m = _indiaMemo.m || {};   // id → días que estuvo marcado sin abrir
    return _indiaMemo;
}
function indiaGuarda() {
    try { localStorage.setItem(INDIA_AVISOS_KEY, JSON.stringify(indiaMemo())); } catch (_e) { /* vale para esta sesión */ }
}
function indiaPintaMarca() {
    const p = _jaimePendiente;
    window.PdliIndiaTrae = p ? (p.alegre ? 'hueso' : 'zapatilla') : null;
    window.PdliIndia?.trae(window.PdliIndiaTrae);
    document.getElementById('jaime-fab')?.setAttribute('aria-label', p ? 'India tiene un aviso para ti' : 'Abrir asistente India');
}
// aviso: { id, texto, ctaLabel, ctaAccion, unBoton, cada, urgente, alegre, soloSiToca, alVer, fijo, insiste, sinTope }
// sinTope: marca aunque hoy ya hubiera otro aviso (una respuesta de Carlos se espera).
// insiste: sigue marcando cada día hasta que la abran (no caduca a los tres días).
// fijo: la marca sigue puesta hasta que se haga lo que pide, y al tocar a India se va
// directo a ello, sin globo (la charla de la semana).
function indiaOfrece(aviso) {
    if (aviso.fijo) {
        if (_jaimePendiente?.turno === _jaimeTurno) return false;
        _jaimePendiente = { ...aviso, turno: _jaimeTurno };
        indiaPintaMarca();
        return true;
    }
    if (!_jaimeRespaldo || _jaimeRespaldo.turno !== _jaimeTurno) _jaimeRespaldo = { ...aviso, turno: _jaimeTurno };
    if (aviso.soloSiToca) return false;
    const m = indiaMemo(), hoy = formatearFechaLocal(new Date());
    const visto = m.v[aviso.id];
    if (visto && Math.round((Date.parse(hoy) - Date.parse(visto)) / 86400000) < (aviso.cada || Infinity)) return false;
    const marcado = m.m[aviso.id] || [];
    if (!aviso.insiste && marcado.length >= 3 && !marcado.includes(hoy)) {
        m.v[aviso.id] = marcado[marcado.length - 1]; delete m.m[aviso.id]; indiaGuarda();
        return false;
    }
    if (!aviso.urgente && ((m.dia === hoy && !aviso.sinTope) || _jaimePendiente?.turno === _jaimeTurno)) return false;
    if (_jaimePendiente?.turno === _jaimeTurno && _jaimePendiente.urgente) return false;
    if (!aviso.insiste && !marcado.includes(hoy)) { m.m[aviso.id] = [...marcado, hoy]; indiaGuarda(); }
    _jaimePendiente = { ...aviso, turno: _jaimeTurno };
    indiaPintaMarca();
    return true;
}
// Fin de una vuelta de avisos: si nadie puso marca en ella, se quita la vieja.
function indiaCierraTurno() {
    if (_jaimePendiente && _jaimePendiente.turno !== _jaimeTurno) _jaimePendiente = null;
    if (_jaimeRespaldo && _jaimeRespaldo.turno !== _jaimeTurno) _jaimeRespaldo = null;
    indiaPintaMarca();
}
function indiaAbre() {
    const p = _jaimePendiente;
    if (p?.fijo) { p.ctaAccion(); return; }
    _jaimeAvisoActual = p || _jaimeRespaldo;
    _jaimeAvisoActual?.prepara?.(_jaimeAvisoActual);
    if (p) {
        const m = indiaMemo();
        m.dia = formatearFechaLocal(new Date());
        m.v[p.id] = m.dia; delete m.m[p.id];
        indiaGuarda();
        _jaimePendiente = null;
        indiaPintaMarca();
        p.alVer?.();
    }
    abrirBurbujaJaime();
}

function jaimeBienvenidaVista() {
    try { return localStorage.getItem(JAIME_BIENVENIDA_KEY) === '1'; } catch (_e) { return false; }
}
function marcarBienvenidaJaimeVista() {
    try { localStorage.setItem(JAIME_BIENVENIDA_KEY, '1'); } catch (_e) {}
}

// Novedad puntual: al cambiar cómo se registra el entreno (cartel de
// confirmación + pausa de la huella) queremos avisar UNA sola vez a los
// tutores que YA venían usando la versión anterior. Los tutores nuevos no
// la ven: al mostrarles la bienvenida marcamos la novedad como vista.
const JAIME_NOVEDAD_KEY = 'pdli_novedad_registro_v2';
function novedadRegistroVista() {
    // Si localStorage falla, devolvemos true para no molestar con el aviso.
    try { return localStorage.getItem(JAIME_NOVEDAD_KEY) === '1'; } catch (_e) { return true; }
}
function marcarNovedadRegistroVista() {
    try { localStorage.setItem(JAIME_NOVEDAD_KEY, '1'); } catch (_e) {}
}
function mostrarNovedadRegistro() {
    const nom = primerNombreTutor();
    const hola = nom ? `¡Hola, ${nom}!` : '¡Hola!';
    indiaOfrece({
        id: 'novedad_registro', alVer: marcarNovedadRegistroVista,
        texto: `${hola} Hemos cambiado cómo se registra la rutina. Los cambios de rutina ya se marcan con la huella, igual que los ejercicios. Las herramientas se contestan desde la propia tarjeta y puedes mandarnos una foto. Y lo que no se entrena sino que se usa cuando tu perro lo necesita, lo tienes arriba del todo para anotarlo de un toque.`,
    });
}
// Primer nombre del tutor (la primera palabra de usuarioCliente.nombre).
function primerNombreTutor() {
    const n = state.usuarioCliente?.nombre;
    if (!n) return '';
    return String(n).trim().split(/\s+/)[0] || '';
}

// Burbuja de bienvenida (primera vez). Auto-abierta, con prioridad sobre el
// aviso normal. Botones: "Ver el tutorial" (los cinco vídeos, js/tutoriales.js) y "Hablar con India".
function mostrarBienvenidaJaime(perro) {
    const nom = primerNombreTutor();
    const nombrePerro = perro?.nombre || 'tu perro';
    const saludo = nom ? `¡Hola, ${nom}!` : '¡Hola!';
    const texto = `${saludo} Soy India, la asistente de Perros de la Isla. Estoy aquí para ayudarte con la app y con la rutina de ${nombrePerro}: pregúntame lo que necesites, como registrar una clase o ver el progreso. ¿Te enseño cómo funciona la app?`;
    _jaimeAvisoActual = { texto, ctaLabel: 'Ver el tutorial', ctaAccion: () => window.PdliTutoriales?.abre() };
    // Tutor nuevo: la novedad del registro no aplica (ya estrena la versión
    // nueva), y las escaleras que tenga se las explica Charly en la clase.
    marcarNovedadRegistroVista();
    _escaleraCache.forEach((esc, id) => marcarEscaleraPresentada(id));
    // Se abre sola esta única vez, y es el aviso de hoy. Ya ofrece el tutorial.
    marcarBienvenidaJaimeVista();
    marcarInvitacionTutorialVista();
    indiaMemo().dia = formatearFechaLocal(new Date());
    indiaGuarda();
    abrirBurbujaJaime();
}

// Los cinco vídeos del tutorial (Charly, 31/12/2026: «un aviso en India, así los
// manda al tutorial la primera vez que entran»). Se abre sola una vez por
// aparato, a quien ya usaba la app. Si ya abrió el tutorial por su cuenta
// (js/tutoriales.js guarda la misma clave), no sale.
const TUTORIAL_INVITA_KEY = 'pdli_tutorial_invitado';
let _tutorialInvitado = false, _tutorialEspera = false;
var _edadLista;   // la pregunta de mayores de 18 (js/privacidad.js), pedida cuando la app ya está a la vista
function invitacionTutorialVista() {
    // Si localStorage falla, devolvemos true para no repetirla en cada entrada.
    try { return _tutorialInvitado || localStorage.getItem(TUTORIAL_INVITA_KEY) === '1'; } catch (_e) { return true; }
}
function marcarInvitacionTutorialVista() {
    _tutorialInvitado = true;
    try { localStorage.setItem(TUTORIAL_INVITA_KEY, '1'); } catch (_e) { /* vale para esta sesión */ }
}
async function mostrarInvitacionTutorial() {
    if (_tutorialEspera) return;
    _tutorialEspera = true;
    // Nunca debajo de la pantalla de mayores de 18: al tocarla, la burbuja se
    // cierra sola y la invitación se perdería. Se espera a que contesten.
    while (!_edadLista) await new Promise((ok) => setTimeout(ok, 400));   // la rutina se pinta antes de que se vea la app
    try { await Promise.race([_edadLista, new Promise((ok) => setTimeout(ok, 6000))]); } catch (_e) { /* igual */ }
    while (document.getElementById('pv-edad')) await new Promise((ok) => setTimeout(ok, 400));
    _tutorialEspera = false;
    // Si ya están en otra cosa, no se da por vista: sale en la próxima vuelta.
    if (invitacionTutorialVista() || !document.getElementById('jaime-burbuja')?.hasAttribute('hidden')
        || document.querySelector('.modal-pdli:not([hidden]), #tu-marco, #pv-marco, #gu-marco, #eg') || !document.getElementById('tab-rutina')?.offsetParent) return;
    const nom = primerNombreTutor();
    _jaimeAvisoActual = {
        texto: `${nom ? `¡Hola, ${nom}!` : '¡Hola!'} ¿Sabéis todo lo que podéis hacer en la app? Os lo enseñamos en cinco vídeos cortos. Los tendréis siempre en el menú de vuestra inicial, arriba a la derecha.`,
        ctaLabel: 'Ver los vídeos', ctaAccion: () => window.PdliTutoriales?.abre(),
    };
    marcarInvitacionTutorialVista();
    abrirBurbujaJaime();
}

function pintarBurbujaJaime() {
    const textoEl = document.getElementById('jaime-burbuja__texto');
    const ctaEl = document.getElementById('jaime-burbuja__cta');
    const a = _jaimeAvisoActual;
    const texto = a ? a.texto : 'Por hoy no hay novedades. ¡Seguimos!';
    if (textoEl) textoEl.textContent = texto;
    const chatEl = document.getElementById('jaime-burbuja__chat');
    if (chatEl) chatEl.style.display = a?.unBoton ? 'none' : '';
    // Botón de escuchar la burbuja (si el navegador soporta TTS).
    const speakEl = document.getElementById('jaime-burbuja__speak');
    if (speakEl) {
        if ('speechSynthesis' in window) {
            speakEl.hidden = false;
            speakEl.onclick = (e) => { e.stopPropagation(); hablarJaime(texto, speakEl); };
        } else {
            speakEl.hidden = true;
        }
    }
    if (ctaEl) {
        if (a && a.ctaLabel && a.ctaAccion) {
            ctaEl.textContent = a.ctaLabel;
            // La burbuja se cierra: si no, tapa justo la pantalla a la que lleva.
            ctaEl.onclick = () => { cerrarBurbujaJaime(); a.ctaAccion(); };
            ctaEl.hidden = false;
        } else {
            ctaEl.onclick = null;
            ctaEl.hidden = true;
        }
    }
}

// Registra que este usuario ya vio un comunicado "una_vez". Nunca rompe la app:
// si falla, el comunicado simplemente volverá a salir la próxima vez.
async function marcarComunicadoVisto(comunicadoId) {
    const uid = state.usuarioCliente?.id;
    if (!comunicadoId || !uid) return;
    try {
        const { error } = await supabase
            .from('comunicados_vistos')
            .upsert({ comunicado_id: comunicadoId, usuario_cliente_id: uid }, { onConflict: 'comunicado_id,usuario_cliente_id', ignoreDuplicates: true });
        if (error) throw error;
    } catch (e) {
        console.error('[jaime] no se pudo marcar el comunicado como visto:', e);
    }
}

function abrirBurbujaJaime() {
    pintarBurbujaJaime();
    document.getElementById('jaime-burbuja')?.removeAttribute('hidden');
    // Anclamos en un doble rAF: recién quitado el hidden, la burbuja aún no tiene
    // layout recalculado y offsetWidth daría 0/valor viejo → left = fab.right -
    // offsetWidth la descolocaría a la izquierda. El doble rAF garantiza que corra
    // tras el pintado, con offsetWidth real.
    requestAnimationFrame(() => requestAnimationFrame(() => anclarBurbujaAlFab()));
}

function cerrarBurbujaJaime() {
    detenerJaimeVoz();
    document.getElementById('jaime-burbuja')?.setAttribute('hidden', '');
}

// Deep-link desde un aviso de India: lleva a Rutina, activa el subtab de la
// categoría y abre la card puntual del item (por su ejercicio_asignado_id).
// Si no se encuentra la card, se queda en Rutina (comportamiento neutro).
function irAItemRutina(asignadoId, categoria) {
    showTab('rutina');

    // Activar el subtab de la categoría (mismo mecanismo que el handler de
    // .rutina-subtab y el swipe de sub-pestañas).
    if (categoria && categoria !== state.rutinaCategoriaActiva) {
        state.rutinaCategoriaActiva = categoria;
        document.querySelectorAll('.rutina-subtab').forEach((b) => {
            const isActive = b.dataset.cat === categoria;
            b.classList.toggle('is-active', isActive);
            b.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
        renderRutinaPerroSeleccionado();
    }

    if (!asignadoId) return;

    // Doble rAF: esperar a que el re-render de la rutina haya pintado el DOM.
    requestAnimationFrame(() => requestAnimationFrame(() => {
        const card = document.querySelector(
            `.rutina-card[data-asignado-id="${CSS.escape(String(asignadoId))}"]`
        );
        if (!card) return; // caso borde: nos quedamos en Rutina.
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Mismo efecto que tocar la card (cf. abrirDesdeCard, clausura local):
        // buscar la fila por su ejercicio-id y abrir el modal.
        const fila = (state.rutinaFilas || [])
            .find((r) => r.ejercicios && r.ejercicios.id === card.dataset.ejercicioId);
        if (fila) abrirModalEjercicio(fila.ejercicios, fila.id);
    }));
}

// ─────────────────── FAB de India: arrastrable + persistencia ───────────────────
// Calca el patrón probado del admin (admin/jaime.js): TAP corto (<250ms, sin
// desplazarse) → togglea la burbuja como siempre; mantener ~250ms o mover >8px
// → arrastre (el FAB sigue al dedo por transform, sin reflow). Al soltar, snap
// al borde lateral más cercano conservando la altura, y se guarda { lado, y } en
// una clave separada de la del admin.
const JAIME_FAB_POS_KEY = 'pdli_jaime_fab_pos_cliente';
const JAIME_FAB_MARGEN = 14;
const JAIME_FAB_UMBRAL = 8;
const JAIME_FAB_LONGPRESS_MS = 250;

let _jfabX = 0, _jfabY = 0;         // top-left aplicado vía transform
let _jfabArrastrando = false;
let _jfabSupressClick = false;      // ignora el click sintético tras arrastrar
let _jfabTransformActivo = false;   // false = conserva su posición CSS por defecto
let _jfabDragBound = false;

function _jfabGet() { return document.getElementById('jaime-fab'); }

function jfabAsegurarTransform() {
    const fab = _jfabGet();
    if (!fab || _jfabTransformActivo) return;
    const r = fab.getBoundingClientRect();
    _jfabX = r.left; _jfabY = r.top;
    // Por si algún día el FAB tuviera animación de entrada con fill: la cortamos
    // para que no pise el transform inline (lección 1344f4f).
    fab.style.animation = 'none';
    // Reanclaje a top-left (0,0) VÍA CLASE (no inline): así translate(_jfabX,_jfabY)
    // con coords de viewport posiciona bien, en vez de sumarse sobre el right/bottom
    // del CSS por defecto y salirse de pantalla. El clamp de jfabBounds/jfabXYdesdeLado
    // ya trabaja en coords absolutas de viewport, que encajan con esta base (0,0).
    fab.classList.add('jaime-fab--libre');
    _jfabTransformActivo = true;
    jfabAplicarTransform();
}

// Lee las safe-areas de iOS resolviendo env(...) sobre un elemento probe.
function jfabSafeAreas() {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    const sa = { top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0, bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0 };
    probe.remove();
    return sa;
}

// Límites válidos para el top-left del FAB: dentro del viewport con margen, sin
// invadir safe-areas ni la barra de tabs inferior del cliente (.bottom-nav).
function jfabBounds() {
    const fab = _jfabGet();
    const w = (fab && fab.offsetWidth) || 92;
    const h = (fab && fab.offsetHeight) || 80;
    const vw = window.innerWidth, vh = window.innerHeight;
    const sa = jfabSafeAreas();
    let bottomReserve = 0;
    const nav = document.querySelector('.bottom-nav');
    if (nav) {
        const cs = getComputedStyle(nav);
        if (cs.display !== 'none' && cs.visibility !== 'hidden') {
            const r = nav.getBoundingClientRect();
            // Barra fija pegada abajo que ocupa el ancho: reservamos su alto.
            if (r.height > 0 && r.bottom >= vh - 1.5 && r.top >= vh * 0.4) bottomReserve = r.height;
        }
    }
    const minX = sa.left + JAIME_FAB_MARGEN;
    const maxX = vw - w - sa.right - JAIME_FAB_MARGEN;
    const minY = sa.top + JAIME_FAB_MARGEN;
    const maxY = vh - h - sa.bottom - bottomReserve - JAIME_FAB_MARGEN;
    return { w, h, vw, vh, minX: Math.min(minX, maxX), maxX, minY: Math.min(minY, maxY), maxY };
}

function jfabAplicarTransform() {
    const fab = _jfabGet();
    if (!fab) return;
    fab.style.transform = `translate(${Math.round(_jfabX)}px, ${Math.round(_jfabY)}px)` + (_jfabArrastrando ? ' scale(1.08)' : '');
}

function jfabSetPos(x, y, animar) {
    const fab = _jfabGet();
    if (!fab) return;
    _jfabX = x; _jfabY = y;
    if (animar) fab.classList.add('jaime-fab--snap');
    jfabAplicarTransform();
    if (animar) setTimeout(() => { const f = _jfabGet(); if (f) f.classList.remove('jaime-fab--snap'); }, 300);
}

function jfabLeerPos() {
    try {
        const raw = localStorage.getItem(JAIME_FAB_POS_KEY);
        if (!raw) return null;
        const p = JSON.parse(raw);
        if (p && (p.lado === 'left' || p.lado === 'right') && typeof p.y === 'number') return p;
    } catch (e) {}
    return null;
}

function jfabGuardarPos(lado, y) {
    try { localStorage.setItem(JAIME_FAB_POS_KEY, JSON.stringify({ lado, y })); } catch (e) {}
}

function jfabXYdesdeLado(lado, y, b) {
    return { x: lado === 'left' ? b.minX : b.maxX, y: Math.min(Math.max(y, b.minY), b.maxY) };
}

// Ancla la burbuja al FAB SIEMPRE que se muestra: la coloca DEBAJO del FAB, con
// la colita hacia arriba apuntando al botón (esté el FAB movido o en su sitio).
// Si no entra debajo (FAB muy abajo), cae ENCIMA con la colita hacia abajo.
function anclarBurbujaAlFab() {
    const fab = _jfabGet();
    const b = document.getElementById('jaime-burbuja');
    if (!fab || !b || b.hasAttribute('hidden')) return;
    const r = fab.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
        // FAB sin layout (arranque): no calcular con ceros. Volver al anclaje
        // CSS por defecto (abajo-derecha sobre el FAB), que siempre es válido,
        // y reintentar una vez al frame siguiente por si el layout llega tarde.
        b.style.left = ''; b.style.right = ''; b.style.top = ''; b.style.bottom = '';
        b.classList.remove('jaime-burbuja--arriba');
        if (!anclarBurbujaAlFab._reintento) {
            anclarBurbujaAlFab._reintento = true;
            requestAnimationFrame(() => requestAnimationFrame(() => {
                anclarBurbujaAlFab._reintento = false;
                anclarBurbujaAlFab();
            }));
        }
        return;
    }
    anclarBurbujaAlFab._reintento = false;
    const vw = window.innerWidth, vh = window.innerHeight;
    const bw = b.offsetWidth, bh = b.offsetHeight;
    const gap = 8;
    // Preferimos la burbuja DEBAJO del FAB (colita hacia arriba).
    let abajo = true;
    let top = r.bottom + gap;
    if (top + bh > vh - 8) {                 // no entra debajo → fallback: encima
        abajo = false;
        top = Math.max(r.top - bh - gap, 8);
    }
    // Clamp del top a la safe-area superior: la burbuja (y su ✕) nunca deben
    // quedar bajo el notch/barra de estado de iOS.
    const saTop = jfabSafeAreas().top;
    top = Math.max(top, saTop + 8);
    // Alineamos el borde derecho de la burbuja con el del FAB; clamp al viewport.
    let left = r.right - bw;
    left = Math.min(Math.max(left, 8), vw - bw - 8);
    b.style.left = left + 'px'; b.style.right = 'auto';
    b.style.top = top + 'px'; b.style.bottom = 'auto';
    // Colita: hacia arriba si la burbuja quedó debajo del FAB; hacia abajo si encima.
    b.classList.toggle('jaime-burbuja--arriba', abajo);
}

function setupJaimeFabArrastrable() {
    if (_jfabDragBound) return;
    const fab = _jfabGet();
    if (!fab) return;
    _jfabDragBound = true;

    // Restaurar la posición guardada de forma SÍNCRONA (no en rAF): así
    // _jfabTransformActivo y el transform del FAB quedan listos ANTES de que se
    // muestre/ancle cualquier burbuja (mostrarBienvenidaJaime corre justo después
    // del setup). Evita la carrera por la que la bienvenida se pintaba en la
    // esquina por defecto. Si no hay posición guardada, el FAB conserva su anclaje
    // CSS por defecto hasta que se arrastre (caso HOME intacto).
    const saved = jfabLeerPos();
    if (saved) {
        fab.getBoundingClientRect();   // fuerza layout por si offsetWidth diera 0
        jfabAsegurarTransform();
        const b = jfabBounds();
        const p = jfabXYdesdeLado(saved.lado, saved.y, b);
        jfabSetPos(p.x, p.y, false);
    }
    // Fallback: si la burbuja se muestra un instante después, re-anclarla ya
    // sobre la posición restaurada (early-return si está oculta).
    requestAnimationFrame(anclarBurbujaAlFab);

    let pointerId = null, startX = 0, startY = 0, grabDX = 0, grabDY = 0, longTimer = null;

    const entrarArrastre = () => {
        if (_jfabArrastrando) return;
        jfabAsegurarTransform();
        _jfabArrastrando = true;
        fab.classList.add('jaime-fab--drag');
        jfabAplicarTransform();
    };

    // pointerdown se queda en el FAB (arranca el gesto). El seguimiento
    // (pointermove) y el fin (pointerup/cancel) van en DOCUMENT, así el arrastre
    // sigue al cursor aunque el puntero salga del FAB, sin depender de
    // setPointerCapture (frágil según el hijo que reciba el evento).
    fab.addEventListener('pointerdown', (e) => {
        if (pointerId !== null) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        pointerId = e.pointerId;
        startX = e.clientX; startY = e.clientY;
        const r = fab.getBoundingClientRect();
        grabDX = e.clientX - r.left; grabDY = e.clientY - r.top;
        _jfabArrastrando = false;
        longTimer = setTimeout(entrarArrastre, JAIME_FAB_LONGPRESS_MS);
    });

    // Listeners en document: registrados una sola vez (todo setupJaimeFabArrastrable
    // corre una vez, gracias al guard _jfabDragBound). Filtran por pointerId, así
    // que solo actúan durante un arrastre iniciado sobre el FAB.
    document.addEventListener('pointermove', (e) => {
        if (pointerId === null || e.pointerId !== pointerId) return;
        if (!_jfabArrastrando) {
            if (Math.hypot(e.clientX - startX, e.clientY - startY) <= JAIME_FAB_UMBRAL) return;
            clearTimeout(longTimer);
            entrarArrastre();
        }
        const b = jfabBounds();
        _jfabX = Math.min(Math.max(e.clientX - grabDX, b.minX), b.maxX);
        _jfabY = Math.min(Math.max(e.clientY - grabDY, b.minY), b.maxY);
        jfabAplicarTransform();
        e.preventDefault();
    });

    const soltar = (e) => {
        if (pointerId === null || e.pointerId !== pointerId) return;
        clearTimeout(longTimer);
        pointerId = null;
        if (_jfabArrastrando) {
            _jfabArrastrando = false;
            fab.classList.remove('jaime-fab--drag');
            const b = jfabBounds();
            const centro = _jfabX + b.w / 2;
            const lado = centro < b.vw / 2 ? 'left' : 'right';
            const p = jfabXYdesdeLado(lado, _jfabY, b);
            jfabSetPos(p.x, p.y, true);
            jfabGuardarPos(lado, p.y);
            anclarBurbujaAlFab();  // si la burbuja está abierta, la reubica junto al FAB
            // El click que sigue al soltar NO debe togglear la burbuja.
            _jfabSupressClick = true;
            setTimeout(() => { _jfabSupressClick = false; }, 60);
        }
    };
    document.addEventListener('pointerup', soltar);
    document.addEventListener('pointercancel', soltar);

    let resizeTimer = null;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(jfabReclamp, 120);
    });
    // El FAB se coloca antes de que la pantalla sea visible: al aparecer se ajusta.
    if (window.ResizeObserver) new ResizeObserver(() => { if (fab.offsetWidth && !_jfabArrastrando) { jfabReclamp(); anclarBurbujaAlFab(); } }).observe(fab);
}

// Re-clamp en resize/rotación. Si el FAB nunca se movió, no tocamos nada (su
// CSS por defecto ya es responsive).
function jfabReclamp() {
    if (!_jfabTransformActivo) return;
    const b = jfabBounds();
    const saved = jfabLeerPos();
    if (saved) {
        const p = jfabXYdesdeLado(saved.lado, saved.y, b);
        jfabSetPos(p.x, p.y, false);
        if (p.y !== saved.y) jfabGuardarPos(saved.lado, p.y);
    } else {
        jfabSetPos(Math.min(Math.max(_jfabX, b.minX), b.maxX), Math.min(Math.max(_jfabY, b.minY), b.maxY), false);
    }
    anclarBurbujaAlFab();
}

// ─────────────── Permiso de grabación de la clase (RGPD) ───────────────
// El admin (Charly) lo pide desde la ficha del cliente (grabacion_estado =
// 'solicitado'). India se lo muestra al TITULAR con un aviso cuyo CTA abre el
// diálogo. El estado real lo fija el propio cliente vía RPC segura.
function mostrarAvisoGrabacion() {
    indiaOfrece({
        // Solo existe si Charly lo pide desde el panel, y marca una vez por
        // pedido (29/12/2026). Si quiere insistir, lo cancela y lo vuelve a
        // pedir: cambia la fecha y vuelve a marcar.
        id: `grabacion_${state.cliente?.grabacion_actualizado_en || ''}`, urgente: true,
        texto: 'Antes de tu próxima clase necesitamos tu permiso para grabar la clase y prepararte el resumen.',
        ctaLabel: 'Ver permiso',
        ctaAccion: abrirModalGrabacion,
    });
}

// Mientras esté sin contestar, el permiso sigue a mano en el menú del avatar.
function grabacionPendiente() {
    return state.cliente?.grabacion_estado === 'solicitado' && esPrincipal();
}
// Con el permiso dado también se queda en el menú, para poder retirarlo (31/12/2026).
const grabacionDada = () => state.cliente?.grabacion_estado === 'concedido' && esPrincipal();
function pintarMenuGrabacion() {
    const b = document.getElementById('grabacion-btn');
    if (b) b.hidden = !(grabacionPendiente() || grabacionDada());
}

function abrirModalGrabacion() {
    const chk = document.getElementById('grab-check-input');
    const btn = document.getElementById('grab-autorizar');
    if (chk) chk.checked = false;
    if (btn) btn.disabled = true;
    const dado = grabacionDada();
    document.getElementById('grab-pedir').hidden = dado;
    document.getElementById('grab-dado').hidden = !dado;
    abrirModal('modal-grabacion');
}

// Versión del texto que se enseña arriba, en index.html: se guarda con la respuesta. Si el texto cambia, sube.
const GRABACION_TEXTO = 2;
async function responderGrabacion(nuevo) {
    const retira = grabacionDada();
    const btnAut = document.getElementById('grab-autorizar');
    const btnNo = document.getElementById('grab-nogracias');
    if (btnAut) btnAut.disabled = true;
    if (btnNo) btnNo.disabled = true;
    const btnRet = document.getElementById('grab-retirar');
    if (btnRet) btnRet.disabled = true;
    try {
        const { error } = await supabase.rpc('responder_grabacion', { p_si: nuevo === 'concedido', p_version: GRABACION_TEXTO });
        if (error) throw error;
        if (state.cliente) state.cliente.grabacion_estado = nuevo;
        cerrarModal('modal-grabacion');
        cerrarBurbujaJaime();
        cargarAvisoJaime();
        if (nuevo === 'concedido') segToast('¡Gracias! Ya podemos preparar tu resumen después de la clase.');
        else if (retira) segToast('Permiso retirado. Ya no grabaremos tus clases.');
        pintarMenuGrabacion();
    } catch (e) {
        console.error('[grabacion] no se pudo guardar el permiso:', e);
        segToast('No se pudo guardar. Inténtalo de nuevo.');
        if (btnAut) btnAut.disabled = false;
    } finally {
        if (btnNo) btnNo.disabled = false;
        if (btnRet) btnRet.disabled = false;
    }
}

function bindGrabacionCliente() {
    document.getElementById('grab-retirar')?.addEventListener('click', () => responderGrabacion('rechazado'));
    const chk = document.getElementById('grab-check-input');
    const btnAut = document.getElementById('grab-autorizar');
    const btnNo = document.getElementById('grab-nogracias');
    if (chk && btnAut) chk.addEventListener('change', () => { btnAut.disabled = !chk.checked; });
    if (btnAut) btnAut.addEventListener('click', () => responderGrabacion('concedido'));
    if (btnNo) btnNo.addEventListener('click', () => responderGrabacion('rechazado'));
}

// ───────────────────────────────────────────────────────────
// Aviso del plazo del pack (01/09/2026)
//
// Charly quiso que el cliente esté avisado TODO el tiempo, no solo cuando
// está por vencer. Cuatro etapas:
//
//   inicio       · tras la primera clase: se le explica el plazo cuando aún
//                  da igual, para que nadie se entere el día que lo pierde
//   recordatorio · 2 meses sin reservar nada
//   urgente      · quedan 10 días o menos
//   vencido      · se pasó y le quedaban clases
//
// Las dos primeras se enseñan UNA vez (marca por dispositivo): son
// informativas. «urgente» marca a los 10, a los 3 y el último día; «vencido»,
// una vez al mes. El plazo está siempre a la vista bajo «por reservar».
// ───────────────────────────────────────────────────────────

const _PACK_ETAPAS_UNA_VEZ = ['inicio', 'recordatorio'];

function _packAvisoVisto(etapa, caducaEn) {
    // La marca lleva la fecha de caducidad: un pack nuevo vuelve a avisar.
    const k = `pdli_pack_aviso_${etapa}_${caducaEn || 'sf'}`;
    try { return localStorage.getItem(k) === '1'; } catch (_e) { return true; }
}
function _marcarPackAvisoVisto(etapa, caducaEn) {
    try { localStorage.setItem(`pdli_pack_aviso_${etapa}_${caducaEn || 'sf'}`, '1'); } catch (_e) {}
}

function construirAvisoPack(pack) {
    if (!pack || !pack.etapa) return null;
    const etapa = pack.etapa;
    const n = Number(pack.restantes) || 0;
    const dias = Number(pack.dias);
    const meses = Number(pack.meses) || 4;
    const clases = `${n} clase${n === 1 ? '' : 's'}`;
    const fecha = formatearFechaLarga(pack.caduca_en);

    if (_PACK_ETAPAS_UNA_VEZ.includes(etapa)) {
        if (_packAvisoVisto(etapa, pack.caduca_en)) return null;
    }
    const clave = `pack_${etapa}_${pack.caduca_en || 'sf'}`;

    if (etapa === 'inicio') {
        return {
            id: clave, alVer: () => _marcarPackAvisoVisto(etapa, pack.caduca_en),
            texto: `Un apunte para que lo tengas en cuenta: las clases del pack se pueden usar hasta ${meses} meses después de la última que hagas. Mientras vengas cada tanto no tienes que preocuparte, el plazo se renueva con cada clase. Ahora mismo te ${n === 1 ? 'queda' : 'quedan'} ${clases}, hasta el ${fecha}.`,
            ctaLabel: 'Reservar clase',
            ctaAccion: () => showTab('reservar'),
        };
    }
    if (etapa === 'recordatorio') {
        return {
            id: clave, alVer: () => _marcarPackAvisoVisto(etapa, pack.caduca_en),
            texto: `Hace un par de meses que no nos vemos. Te ${n === 1 ? 'queda' : 'quedan'} ${clases} del pack y el plazo termina el ${fecha}. ¿Buscamos hueco?`,
            ctaLabel: 'Reservar clase',
            ctaAccion: () => showTab('reservar'),
        };
    }
    if (etapa === 'urgente') {
        const cuando = dias <= 0 ? 'hoy mismo' : dias === 1 ? 'mañana' : `en ${dias} días`;
        return {
            id: `${clave}_${dias <= 1 ? 1 : dias <= 3 ? 3 : 10}`, urgente: true,
            texto: `Atención: te ${n === 1 ? 'queda' : 'quedan'} ${clases} del pack y el plazo termina ${cuando}, el ${fecha}. Después ya no podrás reservarlas.`,
            ctaLabel: 'Reservar ahora',
            ctaAccion: () => showTab('reservar'),
        };
    }
    // vencido
    return {
        id: clave, cada: 30,
        texto: `Te ${n === 1 ? 'quedaba' : 'quedaban'} ${clases} y el plazo terminó el ${fecha}, así que ya no puedes reservar desde la app. Escríbenos y lo vemos: casi siempre hay una solución.`,
        ctaLabel: 'Escribir al adiestrador',
        ctaAccion: () => showTab('mensajes'),
    };
}


// Presentación de una escalera nueva. NO es automática: solo cuando Charly
// marca "que India se lo cuente" al montarla, que es para cuando la asigna
// fuera de clase. Lo normal es que la explique él en la sesión (03/09/2026).
const JAIME_ESCALERA_KEY = 'pdli_escalera_presentada_';
function escaleraPresentada(id) {
    try { return localStorage.getItem(JAIME_ESCALERA_KEY + id) === '1'; } catch (_e) { return true; }
}
function marcarEscaleraPresentada(id) {
    try { localStorage.setItem(JAIME_ESCALERA_KEY + id, '1'); } catch (_e) {}
}
// La primera escalera del perro que aún no se haya contado.
function escaleraSinPresentar() {
    for (const esc of _escaleraCache.values()) {
        if (esc && esc.asignado_id && esc.avisar && !esc.completa
            && !escaleraPresentada(esc.asignado_id)) return esc;
    }
    return null;
}
// cargarAvisoJaime() corre ANTES de que las escaleras estén cargadas, así que
// la presentación se dispara aquí, cuando ya sabemos que existen. Si ya hay
// otro aviso marcado, indiaOfrece() la deja para otro día.
function presentarEscaleraSiToca(perro) {
    if (!perro || !state.usuarioCliente) return;
    if (!jaimeBienvenidaVista()) return;
    const esc = escaleraSinPresentar();
    if (esc) mostrarNovedadEscalera(esc, perro);
}

function mostrarNovedadEscalera(esc, perro) {
    const nom = primerNombreTutor();
    const hola = nom ? `¡Hola, ${nom}!` : '¡Hola!';
    const nombrePerro = perro?.nombre || 'tu perro';
    const conducta = esc.nombre ? `«${esc.nombre}»` : 'una conducta que le cuesta';
    const min = esc.reps_min, max = esc.reps_max;
    const cuantas = (min != null && max != null) ? `de ${min} a ${max} veces al día`
                  : (min != null ? `${min} o más veces al día` : 'unas cuantas veces al día');
    indiaOfrece({
        id: `escalera_${esc.asignado_id}`, alVer: () => marcarEscaleraPresentada(esc.asignado_id),
        texto: `${hola} Carlos ha añadido algo nuevo a la rutina de ${nombrePerro}: una escalera para ${conducta}. `
             + `La idea es partirlo en ${esc.total} pasos pequeños y subirlos de uno en uno. `
             + `Verás solo el paso en el que estáis: lo practicáis ${cuantas} y, cuando ${nombrePerro} lo lleve tranquilo, tocáis «Paso superado». `
             + `Si un día cuesta, se vuelve un paso y no pasa nada: retroceder es parte del método. Sin prisa, que lo importante es que cada paso quede bien asentado.`,
        ctaLabel: '',
        ctaAccion: null,
    });
}

// ──────────────────────────────────────────────────────────
// CUÁNDO SE CALLA JAIME (21/09/2026)
//
// Vino de un caso real: a Katerina, con el pack terminado y la etiqueta
// INACTIVA en la cara, la app le pedía constancia un lunes a mediodía. Y
// Katerina es de las que más entrena con su perra.
//
// 21/09, más tarde: con la base ya accesible se leyó la RPC y quedó claro
// que el disparador NO era una comparación con su hábito. `get_avisos_jaime_base`
// hace, literalmente, `min_semanal - registros_de_esta_semana > 0`, sin mirar
// qué día es. Con el objetivo de Layla, 7 A LA SEMANA, eso es cierto desde el
// lunes hasta que se registran los siete: casi toda la semana, todas las
// semanas. El texto hablaba de "lo habitual", pero ahí no hay ningún hábito
// con el que comparar. Y los registros de Katerina SÍ estaban: 25 en ese
// ejercicio, el último el día anterior.
//
// Un aviso que le reclama entreno al tutor solo se sostiene si sigue en
// clases y si de verdad va atrasada. Si falla una, India no dice nada: no hay
// ningún mensaje que valga más que la relación con el cliente.
// ──────────────────────────────────────────────────────────

// 1. Que siga en clases. Solo silenciamos a quien sabemos que YA NO lo está;
//    si el estado no viene, se deja pasar (callar a todo el mundo por un dato
//    que falta sería peor que el problema que arreglamos).
function jaimeYaNoEstaEnClases() {
    const est = state.cliente?.estado;
    return est === 'inactivo' || est === 'veterano' || est === 'ex_cliente';
}

// 2. Que vaya atrasada DE VERDAD, no solo por el día que es. La RPC manda
//    `faltan` = lo que queda para el objetivo de la semana, contando desde el
//    lunes. Eso es mayor que cero casi siempre, así que por sí solo no dice
//    nada. Solo avisamos cuando **ya no le da el tiempo**.
//
//    OJO, que aquí estuvo el error: `min_semanal` son veces A LA SEMANA, no
//    días. 7 no es "todos los días": puede hacer tres en una tarde. Lo que
//    limita cuánto puede recuperar es `max_diario`, el tope diario que pone
//    Charly al asignar, y que en 41 de las 43 asignaciones con objetivo 7
//    vale 2. Así que la capacidad que le queda es días_restantes x tope.
//
//    Con 7 a la semana y tope 2: el lunes le caben 14, no salta nunca. El
//    viernes sin nada hecho le caben 6 y necesita 7, ahí sí. El sábado con
//    tres hechos le caben 4 y necesita 4: justo llega, no se le dice nada.
//
//    Sin tope diario puede recuperar cuando quiera, así que la imposibilidad
//    no existe: en ese caso solo el domingo, que es un hecho por sí mismo
//    (se acaba la semana y queda esto).
function jaimeVaRealmenteAtrasado(faltan, maxDiario) {
    const n = Number(faltan);
    if (!Number.isFinite(n) || n <= 0) return false;
    const d = new Date().getDay();              // 0 domingo … 6 sábado
    const diaSemana = (d === 0) ? 7 : d;        // 1 lunes … 7 domingo
    const diasQueQuedan = 7 - diaSemana + 1;    // incluido hoy
    const tope = Number(maxDiario);
    if (!Number.isFinite(tope) || tope <= 0) return diaSemana === 7;
    return n > diasQueQuedan * tope;
}

// El tope diario de esa asignación. La RPC no lo manda, así que se busca en
// la rutina ya cargada y, si el aviso llega antes que ella, se pregunta. Si
// no se puede saber, null → solo el domingo, que es lo prudente.
async function jaimeTopeDiario(asignadoId) {
    if (!asignadoId) return null;
    const fila = (state.rutinaFilas || []).find((f) => f.id === asignadoId);
    if (fila) return (fila.max_diario != null) ? Number(fila.max_diario) : null;
    try {
        const { data, error } = await supabase
            .from('ejercicios_asignados').select('max_diario').eq('id', asignadoId).maybeSingle();
        if (error) throw error;
        return (data && data.max_diario != null) ? Number(data.max_diario) : null;
    } catch (e) {
        console.warn('[jaime] no se pudo leer el tope diario:', e);
        return null;
    }
}

// Qué avisos le reclaman algo al tutor. El check-in tiene dos caras: la de
// "os queda una clase por reservar" es útil siempre y no se toca; la de "hace
// días que no tenemos noticias" sí reclama.
function jaimeAvisoReclama(data) {
    if (!data) return false;
    if (data.tipo === 'flojo' || data.tipo === 'tarea_floja') return true;
    if (data.tipo === 'tarea_pendiente') return true;
    if (data.tipo === 'sin_entrenar') return true;
    if (data.tipo === 'checkin') return !data.sin_agendar;
    return false;
}

// Nota sobre 'tarea_floja': su consulta exige una fila de `registros_tarea` de
// la semana pasada, y esa tabla dejó de alimentarse el 01/09/2026 (4 filas en
// total, la última del 25/08). O sea que ese aviso ya no puede saltar. Si
// algún día las tareas vuelven a guardar historia, habrá que darle su propia
// regla de ritmo, como la de arriba.

// Se cumple cuando la rutina del perro y su progreso ya están leídos.
let _rutinaLista = Promise.resolve();

async function cargarAvisoJaime() {
    const fab = document.getElementById('jaime-fab');
    if (!fab) return;
    setupJaimeFabArrastrable(); // arrastre + persistencia (idempotente)
    pintarMenuGrabacion();

    // Bind del FAB (toggle) y del ✕ — idempotente (onclick reasignado). Si el
    // click viene de soltar un arrastre, se ignora (no togglea la burbuja).
    fab.onclick = () => {
        if (_jfabSupressClick) { _jfabSupressClick = false; return; }
        const b = document.getElementById('jaime-burbuja');
        if (!b) return;
        if (b.hasAttribute('hidden')) indiaAbre();
        else cerrarBurbujaJaime();
    };
    const cerrarEl = document.getElementById('jaime-burbuja__cerrar');
    if (cerrarEl) cerrarEl.onclick = cerrarBurbujaJaime;

    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    if (_jaimePerroAviso !== (perro?.id || null)) {
        // Otro perro: lo que hubiera era del anterior.
        _jaimePerroAviso = perro?.id || null;
        _jaimePendiente = _jaimeRespaldo = _jaimeAvisoActual = null;
        indiaPintaMarca();
        cerrarBurbujaJaime();
    }
    // Esto corre en cada repintado de la rutina: si la están leyendo, no se toca.
    if (!document.getElementById('jaime-burbuja')?.hasAttribute('hidden')) return;
    const yo = ++_jaimeTurno;
    if (!perro) { indiaCierraTurno(); return; }

    // Bienvenida de India (primera vez): prioridad sobre el aviso normal.
    if (state.usuarioCliente && !jaimeBienvenidaVista()) {
        mostrarBienvenidaJaime(perro);
        return;
    }
    // Invitación a los vídeos del tutorial (una vez). No corta: lo que venga
    // detrás solo deja la marca y se lee al cerrar esta burbuja.
    if (state.usuarioCliente && !invitacionTutorialVista()) mostrarInvitacionTutorial();

    // Se ofrecen por orden y gana el primero que pueda marcar; los urgentes
    // pasan por delante. Ninguno corta el paso a los siguientes.
    // · Permiso de grabación pedido desde el panel (solo el titular decide).
    if (grabacionPendiente()) mostrarAvisoGrabacion();
    // · Cumpleaños o aniversario de llegada (js/cumple.js): es de hoy.
    window.PdliCumple?.aviso();
    // · Carlos ha respondido a un entreno: va antes que los demás del día.
    await ofrecerRespuestas(perro, yo);
    if (yo !== _jaimeTurno) return;
    // · Novedad del registro con la huella: solo a quien venía de antes.
    if (state.usuarioCliente && !novedadRegistroVista()) mostrarNovedadRegistro();
    // · Escalera nueva: Charly la monta en el admin y India la presenta.
    const escNueva = escaleraSinPresentar();
    if (escNueva) mostrarNovedadEscalera(escNueva, perro);

    await ofrecerAvisoDeLaBase(perro, yo);
    if (yo !== _jaimeTurno) return;   // hubo otro repintado mientras tanto
    await ofrecerCharla(perro, yo);   // si había un mensaje sin leer y ya lo vieron
    if (yo !== _jaimeTurno) return;
    window.PdliCumple?.ficha();
    indiaCierraTurno();
}

// Respuestas del equipo a un entreno (comentario_admin). Una vez por respuesta y
// por aparato; si la cambian, vuelve a avisar. Varias juntas van en un aviso. Las
// anteriores a esta función no saltan. Lo leído se guarda en el móvil de cada uno.
const RESPUESTAS_DESDE = '2026-12-29T22:00:00Z';
let _respMemo = null, _verRegistroId = null;
const respClave = (r) => { let h = 5381; for (const c of r.comentario_admin) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return `resp_${r.id}_${h.toString(36)}`; };
async function ofrecerRespuestas(perro, yo) {
    if (_respMemo?.perro !== perro.id || Date.now() - _respMemo.t > 60000) {
        try {
            const tope = new Date(Date.now() - 21 * 86400000).toISOString();
            const { data, error } = await supabase.from('registros_ejercicio')
                .select('id, comentario_admin, visto_en, ejercicio_asignado_id, ejercicios_asignados!inner(perro_id, activo, ejercicios(nombre))')
                .eq('ejercicios_asignados.perro_id', perro.id)
                .not('comentario_admin', 'is', null)
                .gte('visto_en', tope > RESPUESTAS_DESDE ? tope : RESPUESTAS_DESDE)
                .order('visto_en', { ascending: false }).limit(20);
            if (error) throw error;
            _respMemo = { perro: perro.id, t: Date.now(), L: (data || []).filter((r) => (r.comentario_admin || '').trim()) };
        } catch (e) { console.warn('[india] sin respuestas:', e?.message || e); return; }
    }
    if (yo !== _jaimeTurno) return;
    const L = _respMemo.L.filter((r) => !indiaMemo().v[respClave(r)]);
    if (!L.length) return;
    const nombre = (r) => r.ejercicios_asignados?.ejercicios?.nombre || 'un ejercicio';
    const cita = (r, n) => { const t = r.comentario_admin.trim().replace(/\s+/g, ' '); return `«${t.length > n ? `${t.slice(0, n).trim()}…` : t}»`; };
    const sigue = L.find((r) => r.ejercicios_asignados?.activo !== false);
    indiaOfrece({
        id: `resp_${L.map(respClave).join('|')}`, alegre: true, insiste: true, sinTope: true, unBoton: !!sigue,
        alVer: () => { const m = indiaMemo(); L.forEach((r) => { m.v[respClave(r)] = m.dia; }); delete m.v[`resp_${L.map(respClave).join('|')}`]; indiaGuarda(); },
        texto: L.length === 1 ? `Carlos te ha respondido sobre ${nombre(L[0])}: ${cita(L[0], sigue ? 240 : 2000)}`
            : `Carlos te ha respondido a ${L.length} entrenos. ${L.slice(0, 3).map((r) => `${nombre(r)}: ${cita(r, 110)}`).join(' ')}${L.length > 3 ? ' Las demás están en cada ejercicio, en «Mis entrenos».' : ''}`,
        ctaLabel: sigue ? 'Ver el entreno' : '',
        ctaAccion: sigue ? () => verEntreno(sigue) : null,
    });
}
// Abre la ficha del ejercicio y baja hasta ese entreno.
async function verEntreno(reg) {
    showTab('rutina');
    await Promise.race([_rutinaLista, new Promise((ok) => setTimeout(ok, 5000))]);
    const fila = (state.rutinaFilas || []).find((f) => f.id === reg.ejercicio_asignado_id);
    if (!fila) { toast('Ese ejercicio ya no está en la rutina'); return; }
    _verRegistroId = reg.id;
    abrirModalEjercicio(fila.ejercicios, fila.id);
}

// La charla de la semana (js/charla.js): la víspera de clase o el domingo. Solo si
// hoy toca se espera a saber qué cambios de rutina tiene el perro.
async function ofrecerCharla(perro, yo) {
    const charla = window.PdliCharla;
    if (!charla) return;
    await charla.carga(perro.id);
    if (yo !== _jaimeTurno || !charla.cuando()) return;
    await Promise.race([_rutinaLista, new Promise((ok) => setTimeout(ok, 5000))]);
    if (yo === _jaimeTurno) charla.aviso();
}

// Lo que calcula la base (get_avisos_jaime): plazo del pack y aviso del día.
async function ofrecerAvisoDeLaBase(perro, yo) {
    let data = null;
    // Estado del pack. Sirve para dos cosas: decidir si el aviso salta (va a la
    // RPC) y decir CUÁNTAS clases quedan por reservar. Antes el texto decía
    // "una clase" siempre, mientras el contador de la portada —que sale de esta
    // misma función— decía 3. El tutor veía las dos cifras a la vez (02/11/2026).
    let _packJaime = null;
    try {
        _packJaime = calcularEstadoPack(state.cliente, state.citas);
        const { data: d, error } = await supabase.rpc('get_avisos_jaime', {
            p_perro_id: perro.id,
            p_inicio_semana: inicioSemanaLocalIso(),
            p_inicio_dia: inicioDiaLocalIso(),
            p_por_reservar: _packJaime?.por_reservar ?? 0,
            p_confirmadas_futuras: _packJaime?.confirmadas_futuras_del_pack ?? 0,
        });
        if (error) throw error;
        data = d;
    } catch (e) {
        console.error('[jaime] no se pudo cargar el aviso:', e);
        return;
    }
    if (yo !== _jaimeTurno) return;
    // El aviso del plazo del pack viaja aparte, en data.pack: puede haberlo
    // aunque no haya aviso normal.
    const avisoPack = construirAvisoPack(data && data.pack);
    if (avisoPack) indiaOfrece(avisoPack);
    // Un mensaje del equipo o un resumen sin leer van antes que la charla; el resto, después.
    if (!['mensaje', 'informe'].includes(data?.tipo)) {
        await ofrecerCharla(perro, yo);
        if (yo !== _jaimeTurno) return;
    }
    if (!data || !data.tipo) return;

    // Las reglas de silencio (ver arriba). Se aplican aquí, después de la RPC y
    // antes de redactar nada: si el aviso no se sostiene, no se redacta.
    if (jaimeAvisoReclama(data)) {
        if (jaimeYaNoEstaEnClases()) return;
        if (data.tipo === 'flojo'
            && !jaimeVaRealmenteAtrasado(data.faltan, await jaimeTopeDiario(data.ejercicio_asignado_id))) return;
        if (yo !== _jaimeTurno) return;
    }

    const nombre = data.perro || perro.nombre || 'tu perro';
    let texto = '';
    let ctaLabel = '';
    let ctaAccion = null;

    switch (data.tipo) {
        case 'informe':
            texto = `Te hemos dejado el resumen de la semana de ${nombre}. ¡Échale un ojo!`;
            ctaLabel = 'Ver resumen';
            ctaAccion = () => showTab('mensajes');
            break;
        case 'mensaje': {
            const n = Number(data.n) || 1;
            texto = n > 1
                ? `Tienes ${n} mensajes nuestros sin leer.`
                : 'Tienes un mensaje nuestro sin leer.';
            ctaLabel = 'Abrir mensajes';
            ctaAccion = () => showTab('mensajes');
            break;
        }
        case 'checkin':
        case 'sin_entrenar':    // compat RPC viejo → tratar como silencio
        case 'agendar_clase': { // compat RPC viejo → tratar como sin agendar
            const silencio   = data.tipo === 'sin_entrenar' ? true : !!data.silencio;
            const sinAgendar = data.tipo === 'agendar_clase' ? true : !!data.sin_agendar;
            // 09/10/2026: 'nunca' = el silencio es de alguien que todavía no ha
            // registrado nada en su vida. A ese no se le puede decir que hace
            // días que no tenemos noticias (nunca las tuvimos): se le pregunta
            // si ha podido empezar. La RPC solo lo marca cuando ya hace >=5 días
            // que tiene rutina asignada; sin rutina no manda nada.
            const nunca = !!data.nunca && silencio;
            // Cuántas clases quedan de verdad. Si por lo que sea no hay número,
            // no se inventa: se cae a los textos que no lo mencionan.
            const porReservar = Number(_packJaime?.por_reservar ?? 0);
            const hayPendientes = sinAgendar && porReservar > 0;
            const clasesPend = porReservar === 1 ? 'una clase' : `${porReservar} clases`;
            const quedan = porReservar === 1 ? 'Os queda' : 'Os quedan';
            if (nunca) {
                texto = hayPendientes
                    ? `¿Habéis podido empezar con la rutina de ${nombre}? ${quedan} además ${clasesPend} por reservar. Si os cuesta arrancar o tenéis dudas, escribidnos: estamos aquí. 🐾`
                    : `¿Habéis podido empezar con la rutina de ${nombre}? Si os cuesta arrancar, tenéis dudas o necesitáis cualquier cosa, escribidnos: estamos aquí. 🐾`;
                ctaLabel = 'Escríbenos';
                ctaAccion = () => showTab('mensajes');
            } else if (silencio && hayPendientes) {
                texto = `Hace unos días que no tenemos noticias de ${nombre}. ¿Va todo bien? ${quedan} además ${clasesPend} por reservar. Si queréis que os echemos una mano con lo que sea, escribidnos. 🐾`;
                ctaLabel = 'Escríbenos';
                ctaAccion = () => showTab('mensajes');
            } else if (hayPendientes) {
                texto = `¿Va todo bien? ${quedan} ${clasesPend} por reservar y todavía no hay ninguna con fecha. Cuando queráis elegís el día desde aquí, y si necesitáis algo, nos escribís. 🐾`;
                ctaLabel = 'Reservar clase';
                ctaAccion = () => showTab('reservar');
            } else if (silencio) {
                texto = `Hace unos días que no tenemos noticias de ${nombre}. ¿Va todo bien? Si os cuesta registrar los entrenos, tenéis dudas o necesitáis cualquier cosa, escribidnos: estamos aquí. 🐾`;
                ctaLabel = 'Escríbenos';
                ctaAccion = () => showTab('mensajes');
            } else {
                // Sin silencio y sin número de clases: no se le dice al tutor
                // que lleva días callado ni cuántas clases le quedan, porque
                // ninguna de las dos cosas consta.
                texto = `¿Va todo bien con ${nombre}? Si tenéis dudas o necesitáis cualquier cosa, escribidnos: estamos aquí. 🐾`;
                ctaLabel = 'Escríbenos';
                ctaAccion = () => showTab('mensajes');
            }
            break;
        }
        case 'flojo':
            // 21/09/2026: el texto abría con un veredicto sobre el tutor ("va
            // con menos práctica de lo habitual") y eso se lee como examen,
            // por muy bien intencionado que esté el final. Ahora pregunta y
            // ofrece: el disparador sigue siendo el mismo, lo que cambia es que
            // la app ya no le dice a nadie lo poco que ha entrenado.
            texto = `¿Cómo lleváis '${data.ejercicio}'? Si se os está atascando o tenéis dudas, escribidnos y lo vemos juntos.`;
            ctaLabel = 'Ir al ejercicio';
            ctaAccion = () => irAItemRutina(data.ejercicio_asignado_id, 'ejercicio');
            break;
        case 'tarea_floja': {
            const tNom = (data.tarea || '').trim();
            // Mismo criterio que 'flojo'. Y de paso deja de afirmar "no hemos
            // visto registros": las tareas no guardan historia semanal desde el
            // 01/09/2026, así que esa frase era cierta para todo el mundo
            // siempre, y sonaba a reproche sin tener con qué sostenerlo.
            texto = tNom
                ? `¿Cómo lleváis '${tNom}'? Si necesitáis una mano con ella, aquí estamos.`
                : `¿Cómo lleváis esta tarea? Si necesitáis una mano, aquí estamos.`;
            ctaLabel = 'Ir a la tarea';
            ctaAccion = () => irAItemRutina(data.ejercicio_asignado_id, 'tarea');
            break;
        }
        case 'tarea_pendiente': {
            // Ofrecimiento, no recordatorio. En plural, como equipo, y sin
            // decirle cuántos días lleva: eso sería pasarle factura.
            const tp = (data.tarea || '').trim();
            texto = tp
                ? `Se nos quedó pendiente '${tp}'. ¿Necesitáis una mano con ella? Escribidnos y la sacamos en un momento.`
                : `Se nos quedó una tarea pendiente. ¿Necesitáis una mano? Escribidnos y la sacamos en un momento.`;
            ctaLabel = 'Ir a la tarea';
            ctaAccion = () => irAItemRutina(data.ejercicio_asignado_id, 'tarea');
            break;
        }
        case 'al_dia':
            // 09/10/2026: este es el cajon de sastre, y por ahi pasan tambien
            // los que todavia no tienen rutina y los que la tienen sin
            // estrenar. Felicitarles por constantes es tan falso como
            // reclamarles silencio, asi que cada situacion dice lo suyo.
            if (data.sin_rutina) {
                texto = `Todavía no hemos activado la rutina de ${nombre}. En cuanto esté lista os avisamos por aquí. Si tenéis cualquier duda, escribidnos.`;
            } else if (data.nunca) {
                texto = `La rutina de ${nombre} ya está lista. Cuando hagáis el primer ejercicio lo registráis aquí y lo vamos siguiendo juntos. Si tenéis dudas, escribidnos.`;
            } else {
                texto = `¡${nombre} viene constante! Seguid así. Cualquier duda, escríbenos.`;
            }
            ctaLabel = '';
            ctaAccion = null;
            break;
        case 'racha': {
            // Felicitación: sin CTA (como 'al_dia'). Si no viene el número, texto neutro.
            const n = Number(data.n) || 0;
            texto = n > 0
                ? `¡${nombre} lleva ${n} semanas seguidas entrenando! Qué constancia, así da gusto.`
                : `¡${nombre} lleva varias semanas seguidas entrenando! Qué constancia, así da gusto.`;
            ctaLabel = '';
            ctaAccion = null;
            break;
        }
        case 'regreso':
            texto = `¡Qué bueno volver a verte con ${nombre}! Retomar es lo más difícil y ya está hecho.`;
            ctaLabel = '';
            ctaAccion = null;
            break;
        case 'semana_redonda':
            texto = `¡${nombre} ya cumplió todas sus metas de esta semana! Genial.`;
            ctaLabel = '';
            ctaAccion = null;
            break;
        case 'cita_salud': {
            // Recordatorio de un evento de salud (vacuna, veterinario, etc.) de hoy o mañana.
            const ETIQUETA_EVENTO = {
                vacuna: 'la vacuna',
                desparasitacion: 'la desparasitación',
                medicacion: 'la medicación',
                cita_vet: 'la cita con el veterinario',
                peluqueria: 'la peluquería',
                paseo: 'el paseo',
            };
            const titulo = (data.titulo || '').trim();
            const hora = data.hora || '';
            const tieneHora = !!hora && hora !== '00:00';
            // 'otro' (o tipo desconocido) no tiene etiqueta fija: el título ES la descripción.
            const et = ETIQUETA_EVENTO[data.tipo_evento] || null;
            const nucleo = et || titulo || 'una cita de salud';
            const detalle = (titulo && et) ? `: ${titulo}` : '';

            if (data.cuando === 'hoy') {
                texto = tieneHora
                    ? `Hoy a las ${hora}, ${nombre} tiene ${nucleo}${detalle}. 🐾`
                    : `Hoy ${nombre} tiene ${nucleo}${detalle}. 🐾`;
            } else {
                texto = tieneHora
                    ? `Mañana a las ${hora}, ${nombre} tiene ${nucleo}${detalle}.`
                    : `Mañana ${nombre} tiene ${nucleo}${detalle}.`;
            }
            ctaLabel = 'Ver en Su salud';
            ctaAccion = () => { showTab('salud'); cambiarSaludModo('susalud'); };
            break;
        }
        case 'comunicado':
            texto = data.texto || '';
            if (data.cta_accion === 'podio') {
                // Comunicado del podio: el botón lleva a Mi progreso, que es
                // donde está el interruptor para quitarse.
                ctaLabel = data.cta_label || 'Ver el podio';
                ctaAccion = () => {
                    cerrarBurbujaJaime();
                    showTab('rutina');
                    cambiarRutinaModo('progreso');
                    setTimeout(() => {
                        document.getElementById('st-card-podio')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }, 300);
                };
            } else if (data.cta_accion === 'chat') {
                // Comunicado que invita a hablar con India: el botón abre su chat.
                ctaLabel = data.cta_label || 'Preguntarle a India';
                ctaAccion = () => { cerrarBurbujaJaime(); abrirChatJaime(); };
            } else if (data.cta_url) {
                ctaLabel = data.cta_label || 'Ver más';
                ctaAccion = () => window.open(data.cta_url, '_blank', 'noopener');
            } else {
                ctaLabel = '';
                ctaAccion = null;
            }
            break;
        default:
            return;
    }

    // Cuándo vuelve a marcar cada uno (ver las reglas arriba, en indiaOfrece).
    const hoy = formatearFechaLocal(new Date()), semana = inicioSemanaLocalFecha();
    const idItem = data.ejercicio_asignado_id || '';
    const REGLA = {
        informe:         { id: `informe_${semana}` },
        mensaje:         { id: `mensaje_${data.n || 1}`, cada: 7 },
        flojo:           { id: `flojo_${idItem}_${semana}` },
        tarea_floja:     { id: `flojo_${idItem}_${semana}` },
        tarea_pendiente: { id: `pendiente_${idItem}` },
        cita_salud:      { id: `salud_${perro.id}_${hoy}_${data.titulo || ''}`, urgente: true },
        comunicado:      { id: `comunicado_${data.id}`, alVer: data.una_vez ? () => marcarComunicadoVisto(data.id) : null },
        al_dia:          { soloSiToca: true },
    };
    // Las felicitaciones, una vez por semana. El "¿va todo bien?", cada 15 días
    // o cuando cambian las clases que quedan.
    const porReservar = _packJaime?.por_reservar ?? 0;
    const regla = REGLA[data.tipo] || (['racha', 'regreso', 'semana_redonda'].includes(data.tipo)
        ? { id: `${data.tipo}_${perro.id}_${semana}`, alegre: true }
        : { id: `checkin_${perro.id}_${data.sin_agendar || data.tipo === 'agendar_clase' ? porReservar : 0}_${data.silencio ? 1 : 0}`, cada: 15 });
    // Mensajes ya leídos: el próximo que llegue vuelve a marcar.
    if (data.tipo !== 'mensaje') {
        const v = indiaMemo().v;
        Object.keys(v).filter((k) => k.startsWith('mensaje_')).forEach((k) => { delete v[k]; });
        indiaGuarda();
    }
    indiaOfrece({ ...regla, texto, ctaLabel, ctaAccion });
}

// ───────────────────────────────────────────────────────────
// India Fase 2 — chat conversacional con IA (edge function asistente-cliente).
// Historial en memoria de sesión (no se persiste). Aditivo sobre la Fase 1.
// ───────────────────────────────────────────────────────────
let _jaimeChatHist = [];   // [{ role:'user'|'assistant', content:string }]
const JAIME_CHAT_ERROR = 'Uy, ahora mismo no puedo responder. Prueba de nuevo en un momento, o escríbele a tu adiestrador desde Mensajes.';

// Estados de la carita de India (solo front: swap del src de la imagen).
const JAIME_CARAS = {
    normal: 'img/india-cara.webp',
    durmiendo: 'img/india-cara-duerme.webp',
    pensando: 'img/india-cara.webp',
};
let _jaimeEstado = 'normal';
let _jaimeInactivTimer = null;

// Precarga de las tres caritas al arrancar: el cambio a "durmiendo" o
// "pensando" ya no depende de la red en ese momento (con señal floja salía el
// icono de imagen rota, 06/09). Y si aun así una falla, se vuelve a la carita
// normal: nunca un hueco.
const _jaimePrecarga = Object.values(JAIME_CARAS).map((src) => { const i = new Image(); i.src = src; return i; });
function _jaimeProtegerImg(img) {
    if (!img || img.dataset.jmFallback) return;
    img.dataset.jmFallback = '1';
    img.addEventListener('error', () => {
        if (img.getAttribute('src') !== JAIME_CARAS.normal) img.setAttribute('src', JAIME_CARAS.normal);
    });
}

// Cambia la carita del FAB y, si el chat está abierto, la de su cabecera.
// Sin parpadeos: solo reescribe el src si cambió. No toca las caritas por
// mensaje del chat (esas son fijas).
function setJaimeCara(estado) {
    if (!JAIME_CARAS[estado]) estado = 'normal';
    _jaimeEstado = estado;
    window.PdliIndia?.estado(estado);
    const src = JAIME_CARAS[estado];
    const fabImg = document.querySelector('#jaime-fab img');
    _jaimeProtegerImg(fabImg);
    if (fabImg && fabImg.getAttribute('src') !== src) fabImg.setAttribute('src', src);
    // El "zzz" flotante solo se ve en estado dormido.
    document.getElementById('jaime-fab')?.classList.toggle('is-durmiendo', estado === 'durmiendo');
    const chat = document.getElementById('jaime-chat');
    if (chat && !chat.hasAttribute('hidden')) {
        const cabImg = chat.querySelector('.jaime-chat__cara');
        _jaimeProtegerImg(cabImg);
        if (cabImg && cabImg.tagName === 'IMG' && cabImg.getAttribute('src') !== src) cabImg.setAttribute('src', src);
    }
}

// Inactividad: 45s sin interacción → 'durmiendo'. Cualquier interacción
// despierta. No duerme con el chat abierto ni mientras está 'pensando'.
function jaimeReiniciarInactividad() {
    if (_jaimeInactivTimer) clearTimeout(_jaimeInactivTimer);
    if (_jaimeEstado === 'durmiendo') setJaimeCara('normal');
    _jaimeInactivTimer = setTimeout(() => {
        const chat = document.getElementById('jaime-chat');
        const chatAbierto = chat && !chat.hasAttribute('hidden');
        if (_jaimeEstado === 'pensando' || chatAbierto) return;
        setJaimeCara('durmiendo');
    }, 45000);
}

function bindJaimeInactividad() {
    ['pointerdown', 'keydown', 'scroll'].forEach((ev) => {
        document.addEventListener(ev, jaimeReiniciarInactividad, { passive: true });
    });
    jaimeReiniciarInactividad();   // arranca el conteo
}

function bindJaimeChat() {
    const abrirBtn = document.getElementById('jaime-burbuja__chat');
    if (abrirBtn) abrirBtn.onclick = () => { cerrarBurbujaJaime(); abrirChatJaime(); };

    const cerrarBtn = document.getElementById('jaime-chat__cerrar');
    if (cerrarBtn) cerrarBtn.onclick = cerrarChatJaime;

    const enviarBtn = document.getElementById('jaime-chat__enviar');
    if (enviarBtn) enviarBtn.onclick = enviarChatJaime;

    const input = document.getElementById('jaime-chat__input');
    if (input) {
        // Enter envía; Shift+Enter = salto de línea. Auto-crece la altura.
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviarChatJaime(); }
        });
        input.addEventListener('input', () => {
            input.style.height = 'auto';
            input.style.height = Math.min(input.scrollHeight, 96) + 'px';
        });
    }

    // Tocar fuera de la burbuja la cierra.
    document.addEventListener('pointerdown', (e) => {
        const b = document.getElementById('jaime-burbuja');
        if (b && !b.hasAttribute('hidden') && !e.target.closest?.('#jaime-burbuja, #jaime-fab')) cerrarBurbujaJaime();
    });
    // Con el teclado abierto, el chat ocupa solo lo que queda a la vista.
    ['resize', 'scroll'].forEach((ev) => window.visualViewport?.addEventListener(ev, ajustarChatJaime));

    // Timer de inactividad de la carita (durmiendo). Una sola vez.
    bindJaimeInactividad();
}

function ajustarChatJaime() {
    const panel = document.getElementById('jaime-chat'), vv = window.visualViewport;
    if (!panel || !vv || panel.hasAttribute('hidden') || vv.scale > 1.05) return;
    const antes = panel.offsetHeight;
    panel.style.top = vv.offsetTop + 'px';
    panel.style.height = vv.height + 'px';
    const cont = document.getElementById('jaime-chat__msgs');
    if (cont && panel.offsetHeight < antes) cont.scrollTop = cont.scrollHeight;
}

async function abrirChatJaime(charla = false) {
    const panel = document.getElementById('jaime-chat');
    if (!panel) return;
    // El FAB se oculta mientras el chat está abierto (como hasta ahora). Ahora
    // que puede estar en cualquier posición, lo ocultamos explícitamente en vez
    // de fiarnos del solapamiento por z-index.
    document.getElementById('jaime-fab')?.setAttribute('hidden', '');
    panel.removeAttribute('hidden');
    // Primera apertura de la sesión (historial vacío) → cargar la conversación
    // guardada del perro. Reapertura (ya hay mensajes) → mostrar lo que hay.
    const historial = _jaimeChatHist.length === 0 ? cargarHistorialJaime(charla === true) : null;
    // Sin abrir el teclado: tapaba media conversación nada más entrar.
    ajustarChatJaime();
    const cont = document.getElementById('jaime-chat__msgs');
    if (cont) cont.scrollTop = cont.scrollHeight;
    await historial;
}

// Botones de respuesta bajo el último mensaje: [[texto, acción]]; null los quita.
function botonesChatJaime(lista) {
    document.getElementById('jaime-chat__chips')?.remove();
    const cont = document.getElementById('jaime-chat__msgs');
    if (!cont || !lista) return;
    const fila = document.createElement('div');
    fila.id = 'jaime-chat__chips';
    fila.className = 'jaime-chat__chips';
    lista.forEach(([texto, accion]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'jaime-chat__chip';
        b.textContent = texto;
        b.addEventListener('click', accion);
        fila.appendChild(b);
    });
    cont.appendChild(fila);
    cont.scrollTop = cont.scrollHeight;
}

// Siembra el saludo/aviso como primer mensaje (comportamiento original).
// Se usa como fallback cuando no hay historial guardado o falla la carga.
function sembrarSaludoJaime() {
    if (_jaimeChatHist.length > 0) return;
    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    const nombre = perro?.nombre || 'tu perro';
    const nomTutor = primerNombreTutor();
    const hola = nomTutor ? `¡Hola, ${nomTutor}!` : '¡Hola!';
    const primer = (_jaimeAvisoActual && _jaimeAvisoActual.texto)
        ? _jaimeAvisoActual.texto
        : `${hola} ¿Te ayudo con la app o con la rutina de ${nombre}?`;
    _jaimeChatHist.push({ role: 'assistant', content: primer });
    pintarMsgJaime('assistant', primer);
    // Chat fresco (saludo, sin historial): ofrecemos chips de preguntas frecuentes.
    mostrarChipsJaime();
}

// Chips de preguntas frecuentes debajo del saludo (solo en chat fresco).
// Tocar uno escribe la pregunta en el input y reusa enviarChatJaime().
function mostrarChipsJaime() {
    const cont = document.getElementById('jaime-chat__msgs');
    if (!cont || document.getElementById('jaime-chat__chips')) return;
    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    const nombre = perro?.nombre || 'mi perro';
    const preguntas = [
        '¿Cómo registro una clase?',
        `¿Cómo viene ${nombre}?`,
        '¿Qué hago esta semana?',
    ];
    const fila = document.createElement('div');
    fila.id = 'jaime-chat__chips';
    fila.className = 'jaime-chat__chips';
    preguntas.forEach((q) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'jaime-chat__chip';
        chip.textContent = q;
        chip.addEventListener('click', () => {
            const input = document.getElementById('jaime-chat__input');
            if (input) input.value = q;
            enviarChatJaime();
        });
        fila.appendChild(chip);
    });
    cont.appendChild(fila);
    cont.scrollTop = cont.scrollHeight;
}

// Carga los últimos 20 mensajes guardados del perro (tabla mensajes_jaime,
// RLS limita a los perros del cliente) y los pinta en orden cronológico.
// Si no hay nada guardado o falla, cae al saludo/aviso de siempre.
let _jaimeHistCargando = false;
async function cargarHistorialJaime(sinSaludo = false) {
    if (_jaimeChatHist.length > 0 || _jaimeHistCargando) return;
    _jaimeHistCargando = true;
    try {
        const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
        let filas = [];
        if (perro) {
            const { data, error } = await supabase
                .from('mensajes_jaime')
                .select('rol, contenido, created_at')
                .eq('perro_id', perro.id)
                .order('created_at', { ascending: false })
                .limit(20);
            if (!error && Array.isArray(data)) filas = data;
        }
        // Si entre medio ya se sembró/cargó algo, no duplicar.
        if (_jaimeChatHist.length > 0) return;

        if (filas.length > 0) {
            // La query trae de más reciente a más viejo: invertimos a orden
            // cronológico (el más viejo arriba) antes de pintar.
            filas.reverse();
            filas.forEach((f) => {
                const role = (f.rol === 'user') ? 'user' : 'assistant';
                const texto = role === 'assistant' ? conNombreDeIndia(f.contenido) : f.contenido;
                _jaimeChatHist.push({ role, content: texto });
                pintarMsgJaime(role, texto, f.created_at);
            });
        } else {
            // Sin historial guardado → saludo/aviso como hoy.
            if (!sinSaludo) sembrarSaludoJaime();
        }
    } catch (e) {
        console.error('[jaime-chat] error cargando historial:', e);
        if (!sinSaludo) sembrarSaludoJaime();
    } finally {
        _jaimeHistCargando = false;
    }
}

function cerrarChatJaime() {
    detenerJaimeVoz();   // corta la voz si estaba leyendo
    // No borra el historial: al reabrir sigue la charla de la sesión.
    document.getElementById('jaime-chat')?.setAttribute('hidden', '');
    // Devolvemos el FAB (conserva su posición arrastrada, guardada en el transform).
    document.getElementById('jaime-fab')?.removeAttribute('hidden');
}

// ───────────────────────────────────────────────────────────
// India habla (TTS). Voz masculina en español elegida por dispositivo
// (Jorge/Pablo/Raúl/Google…), tono joven. Reusa la Web Speech API,
// con la voz del navegador. Si el navegador no soporta TTS, no pasa nada.
// ───────────────────────────────────────────────────────────
const _JAIME_VOZ_MASC = /jorge|pablo|raul|raúl|diego|carlos|juan|enrique|miguel|álvaro|alvaro|male|hombre|masculino/i;
let _jaimeVoz = null;
function _elegirVozJaime() {
    if (!('speechSynthesis' in window)) return;
    const es = speechSynthesis.getVoices().filter((v) => /^es/i.test(v.lang));
    if (!es.length) return;
    _jaimeVoz = es.find((v) => _JAIME_VOZ_MASC.test(v.name))
             || es.find((v) => /es[-_]ES/i.test(v.lang))
             || es[0];
}
if ('speechSynthesis' in window) {
    _elegirVozJaime();
    window.speechSynthesis.addEventListener('voiceschanged', _elegirVozJaime);
}
// Los mensajes guardados de antes (y el asistente, hasta que se actualice en el
// servidor) se presentan como Jaime: se muestra el nombre de ahora.
function conNombreDeIndia(t) { return String(t || '').replace(/\b(soy|llamo) Jaime\b/gi, '$1 India'); }
function hablarJaime(texto, btn) {
    if (!('speechSynthesis' in window) || !texto) return;
    try {
        speechSynthesis.cancel();
        document.querySelectorAll('.jaime-speak--playing').forEach((b) => b.classList.remove('jaime-speak--playing'));
        const u = new SpeechSynthesisUtterance(texto);
        u.lang = 'es-ES';
        if (_jaimeVoz) u.voice = _jaimeVoz;
        u.rate = 1; u.pitch = 1.45;   // "muy joven" (elegido por Charly)
        if (btn) {
            btn.classList.add('jaime-speak--playing');
            const off = () => btn.classList.remove('jaime-speak--playing');
            u.onend = off; u.onerror = off;
        }
        speechSynthesis.speak(u);
    } catch (e) { console.error('[jaime-voz]', e); }
}
function detenerJaimeVoz() {
    if ('speechSynthesis' in window) { try { speechSynthesis.cancel(); } catch (_) {} }
    document.querySelectorAll('.jaime-speak--playing').forEach((b) => b.classList.remove('jaime-speak--playing'));
}
const _JAIME_SPEAK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10v4h4l5 5V5L7 10H3zm13.5 2a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>';
function botonSpeakJaime(texto) {
    if (!('speechSynthesis' in window)) return null;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'jaime-speak';
    b.setAttribute('aria-label', 'Escuchar a India');
    b.innerHTML = _JAIME_SPEAK_SVG;
    b.addEventListener('click', (e) => { e.stopPropagation(); hablarJaime(texto, b); });
    return b;
}

// Un mensaje con la misma forma que los de la pestaña Mensajes (.msj): globo,
// hora abajo y separador al cambiar de día.
function pintarMsgJaime(role, texto, cuando) {
    const cont = document.getElementById('jaime-chat__msgs');
    if (!cont) return;
    const esJaime = (role !== 'user');
    const momento = cuando ? new Date(cuando) : new Date();
    const dia = formatearFechaRelativa(momento);
    if ([...cont.querySelectorAll('.jaime-chat__dia')].pop()?.textContent !== dia) {
        const sep = document.createElement('span');
        sep.className = 'jaime-chat__dia';
        sep.textContent = dia;
        cont.appendChild(sep);
    }
    const fila = document.createElement('div');
    fila.className = 'msj ' + (esJaime ? 'msj--eq jaime-chat__fila--jaime' : 'msj--yo jaime-chat__fila--user');
    const p = document.createElement('p');
    p.textContent = texto;   // textContent: sin inyección de HTML
    fila.appendChild(p);
    const pie = document.createElement('div');
    pie.className = 'jaime-chat__pie';
    // Botón de escuchar en los mensajes de India.
    if (esJaime) {
        const sp = botonSpeakJaime(texto);
        if (sp) pie.appendChild(sp);
    }
    const hora = document.createElement('small');
    hora.textContent = formatearHora(momento);
    pie.appendChild(hora);
    fila.appendChild(pie);
    cont.appendChild(fila);
    cont.scrollTop = cont.scrollHeight;
}

function mostrarEscribiendoJaime() {
    const cont = document.getElementById('jaime-chat__msgs');
    if (!cont || document.getElementById('jaime-chat__typing')) return;
    const fila = document.createElement('div');
    fila.id = 'jaime-chat__typing';
    fila.className = 'msj msj--eq jaime-chat__burb--typing';
    fila.setAttribute('aria-label', 'India está escribiendo');
    fila.innerHTML = '<span></span><span></span><span></span>';
    cont.appendChild(fila);
    cont.scrollTop = cont.scrollHeight;
}

function quitarEscribiendoJaime() {
    document.getElementById('jaime-chat__typing')?.remove();
}

async function enviarChatJaime() {
    const input = document.getElementById('jaime-chat__input');
    const enviarBtn = document.getElementById('jaime-chat__enviar');
    if (!input) return;
    const texto = input.value.trim();
    if (!texto) return;

    // En la charla de la semana, lo escrito puede ser la respuesta a la pregunta.
    if (window.PdliCharla?.escrito(texto)) { input.value = ''; input.style.height = 'auto'; return; }
    const preguntaCharla = window.PdliCharla?.enCurso();
    if (preguntaCharla) _jaimeChatHist.push({ role: 'assistant', content: preguntaCharla });

    // Al primer envío (por chip o escribiendo) quitamos los chips de sugerencias.
    document.getElementById('jaime-chat__chips')?.remove();

    // Mensaje del tutor → UI + historial. Limpiamos input.
    pintarMsgJaime('user', texto);
    _jaimeChatHist.push({ role: 'user', content: texto });
    input.value = '';
    input.style.height = 'auto';

    const escribiendo = document.activeElement === input;
    if (enviarBtn) enviarBtn.disabled = true;
    mostrarEscribiendoJaime();
    setJaimeCara('pensando');

    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    try {
        if (!perro) throw new Error('sin perro seleccionado');
        const { data, error } = await supabase.functions.invoke('asistente-cliente', {
            body: { perro_id: perro.id, mensajes: _jaimeChatHist.slice(-20) },
        });
        if (error) throw error;
        if (data && data.ok && data.reply) {
            const respuesta = conNombreDeIndia(data.reply);
            _jaimeChatHist.push({ role: 'assistant', content: respuesta });
            pintarMsgJaime('assistant', respuesta);
            // India lee su respuesta en voz alta (hay gesto previo del usuario,
            // así que el autoplay está permitido). Si no soporta TTS, no hace nada.
            hablarJaime(respuesta);
        } else {
            // Error de la función: mensaje neutro (NO se agrega al historial).
            pintarMsgJaime('assistant', JAIME_CHAT_ERROR);
        }
    } catch (e) {
        console.error('[jaime-chat] error invocando asistente-cliente:', e);
        pintarMsgJaime('assistant', JAIME_CHAT_ERROR);
    } finally {
        quitarEscribiendoJaime();
        setJaimeCara('normal');
        if (enviarBtn) enviarBtn.disabled = false;
        if (escribiendo) input.focus();
        if (preguntaCharla) window.PdliCharla.sigue();
    }
}

// Evalúa el progreso de un ejercicio asignado usando el helper compartido
// frecuencia.js (mismo lugar que el admin). Devuelve un objeto con la
// forma legacy para no romper consumidores:
//   { tieneTarget, estado, chipTexto, superoTopeDiario }
function evaluarProgresoEjercicio(row) {
    const out = {
        tieneTarget: false,
        estado: 'sin',
        chipTexto: '',
        superoTopeDiario: false,
    };
    if (!row) return out;

    // De lunes a domingo, lo mismo que los círculos de la rutina.
    const van = Number(row.count_semana ?? 0);
    const estado = estadoChipFrecuencia(row.min_semanal, row.max_diario, van);
    if (estado === 'sin') return out;

    out.tieneTarget = true;
    out.estado = estado;
    out.chipTexto = textoChipFrecuencia(row.min_semanal, row.max_diario, van);
    // Útil para el cartel post-guardar cuando el cliente reporta y pasa
    // el tope diario.
    out.superoTopeDiario = (row.max_diario != null && row.max_diario > 0
                            && Number(row.count_dia ?? 0) > row.max_diario);
    return out;
}

// Registros de unos ejercicios, de mil en mil: la base no devuelve más por
// consulta y, sin esto, a partir de mil se perderían los demás sin avisar.
async function traerRegistros(ids, desdeIso) {
    const todos = [];
    if (!ids.length) return todos;
    for (let i = 0; ; i += 1000) {
        let q = supabase.from('registros_ejercicio')
            .select('id, ejercicio_asignado_id, registrado_en, datos_registro')
            .in('ejercicio_asignado_id', ids);
        if (desdeIso) q = q.gte('registrado_en', desdeIso);
        const { data, error } = await q.order('registrado_en', { ascending: true }).order('id', { ascending: true }).range(i, i + 999);
        if (error) throw error;
        todos.push(...(data || []));
        if (!data || data.length < 1000) return todos;
    }
}

async function cargarProgresoPerro(perroId) {
    if (!perroId) {
        _progresoCache.clear();
        return [];
    }
    const { data, error } = await supabase.rpc('get_progreso_perro', {
        p_perro_id: perroId,
        p_inicio_semana: inicioSemanaLocalIso(),
        p_inicio_dia: inicioDiaLocalIso(),
    });
    if (error) {
        console.error('[progreso] error RPC:', error);
        throw error;
    }
    _progresoCache.clear();
    _progresoDia = formatearFechaLocal(new Date());
    (data || []).forEach((row) => _progresoCache.set(row.ejercicio_asignado_id, row));
    return data || [];
}

// Historial semanal por ejercicio, 100% frontend. Lee los registros que el
// RLS ya le permite al cliente (sus propios ejercicios_asignados + registros)
// y los agrupa en semanas de lunes a domingo, las mismas que los círculos y
// la racha; la primera es la semana en que se puso el ejercicio. El color de
// cada semana sale de estadoChipFrecuencia, igual que el chip — misma metodología, sin inventar nada ni tocar la base.
async function cargarHistorialSemanal(perroId) {
    _historialCache.clear();
    if (!perroId) return;

    const { data: asignados, error: errA } = await supabase
        .from('ejercicios_asignados')
        .select('id, asignado_en, min_semanal, max_diario')
        .eq('perro_id', perroId)
        .eq('activo', true);
    if (errA) throw errA;
    if (!asignados || asignados.length === 0) return;

    const ids = asignados.map((a) => a.id);

    const registros = (await traerRegistros(ids)).filter(esEntreno);

    // Agrupo los timestamps de registro por ejercicio asignado.
    const tsPorAsignado = new Map();
    (registros || []).forEach((r) => {
        const t = new Date(r.registrado_en).getTime();
        if (!Number.isFinite(t)) return;
        if (!tsPorAsignado.has(r.ejercicio_asignado_id)) tsPorAsignado.set(r.ejercicio_asignado_id, []);
        tsPorAsignado.get(r.ejercicio_asignado_id).push(t);
    });

    const SEMANA_MS = 7 * 24 * 60 * 60 * 1000;
    const estaSemana = lunesDe();
    // Redondeo entre lunes y lunes: el cambio de hora mueve una hora.
    const semanasEntre = (a, b) => Math.round((b - a) / SEMANA_MS);

    asignados.forEach((a) => {
        const inicio = new Date(a.asignado_en).getTime();
        if (!Number.isFinite(inicio)) return;
        const primera = lunesDe(inicio);
        const totalSemanas = Math.max(1, semanasEntre(primera, estaSemana) + 1);
        const counts = new Array(totalSemanas).fill(0);

        (tsPorAsignado.get(a.id) || []).forEach((t) => {
            const idx = semanasEntre(primera, lunesDe(t));
            if (idx >= 0 && idx < totalSemanas) counts[idx] += 1;
        });

        // Referencia para la altura de la barra: el objetivo de la semana.
        const referencia = (a.min_semanal && a.min_semanal > 0) ? a.min_semanal
                         : (a.max_diario && a.max_diario > 0) ? a.max_diario * 7
                         : 1;
        const semanas = counts.map((count, idx) => {
            // Altura 0 si no hizo nada; si hizo algo, mínimo 14% para que se vea.
            const pct = count === 0 ? 0
                      : Math.max(14, Math.min(100, Math.round((count / referencia) * 100)));
            const estado = estadoChipFrecuencia(a.min_semanal, a.max_diario, count);
            // Una semana sin terminar, o la que empezó con el ejercicio ya
            // entrado el martes o más tarde, no se pinta de rojo.
            const incompleta = idx === totalSemanas - 1 || (idx === 0 && lunesDe(inicio) + 86400000 <= inicio);
            return {
                idx,
                count,
                estado: estado === 'debajo' && incompleta ? 'sin' : estado,
                actual: (idx === totalSemanas - 1),
                pct,
            };
        });
        _historialCache.set(a.id, semanas);
    });
}

// Arma las cadenas de progresión a partir de las filas activas (copiada de
// admin/perro.js). vigente = fila cuyo id no aparece en progresa_de de ninguna
// otra fila. history = filas superadas, del paso más reciente al más viejo.
// En P3.1 el cliente solo usa el vigente; la historia es para P3.2.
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

async function cargarSlotsDisponibles(desdeIso, hastaIso) {
    // Llamada a la RPC compartida con Victoria.
    // p_min_dias_antelacion = 0 porque la regla de antelación entre clases
    // la maneja puede_cliente_reservar() vía puede_reservar_desde.
    const { data, error } = await supabase.rpc('get_available_slots', {
        p_desde: desdeIso,
        p_hasta: hastaIso,
        p_min_dias_antelacion: 0,
    });
    if (error) {
        console.error('[app] error cargando slots disponibles:', error);
        return [];
    }
    return data || [];
}

async function llamarPuedeReservar() {
    const clienteId = state.usuarioCliente?.cliente_id;
    if (!clienteId) return { razon: 'sin_primera_clase' };
    try {
        const { data, error } = await supabase.rpc('puede_cliente_reservar', { p_cliente_id: clienteId });
        if (error) throw error;
        return data || { razon: 'sin_primera_clase' };
    } catch (err) {
        console.error('[app] RPC puede_cliente_reservar falló:', err);
        return { razon: 'sin_primera_clase' };
    }
}

// ===================== Tabs =====================

// 09/10/2026 — La pestaña se guarda para sobrevivir a que Android mate la app.
// sessionStorage no sirve: muere con el proceso. Con localStorage y una
// caducidad corta, volver de WhatsApp te deja donde estabas; abrir la app al
// día siguiente empieza en Rutina, como siempre.
const TAB_KEY      = 'pdli_tab';
const TAB_TS_KEY   = 'pdli_tab_ts';
const TAB_VIVE_MS  = 30 * 60 * 1000;
const TABS_VALIDAS = ['rutina', 'reservar', 'mis-citas', 'salud', 'paseos', 'mensajes'];

function recordarTab(name) {
    try {
        localStorage.setItem(TAB_KEY, name);
        localStorage.setItem(TAB_TS_KEY, String(Date.now()));
    } catch (_e) {}
}

function tabRecordada() {
    try {
        const t = localStorage.getItem(TAB_KEY);
        const ts = Number(localStorage.getItem(TAB_TS_KEY)) || 0;
        if (!t || !TABS_VALIDAS.includes(t)) return null;
        if (Date.now() - ts > TAB_VIVE_MS) return null;
        return t;
    } catch (_e) {
        return null;
    }
}

function showTab(name) {
    if (!name) return;
    if (name === 'reservar' && !esPrincipal()) name = 'rutina';
    if (name === 'paseos' && !window.PdliPaseos?.puede()) name = 'rutina';
    const prev = state.currentTab;
    state.currentTab = name;
    recordarTab(name);
    if (name !== 'mensajes') { const v = document.getElementById('msj-volver'), ta = document.getElementById('mensaje-textarea'); if (v && !v.hidden) { v.hidden = true; if (ta && ta.value === v.dataset.t) { ta.value = ''; ta.style.height = 'auto'; validarComposerMensaje(); } } }

    // Si el usuario sale de Reservar sin completar una modificación,
    // descartamos el estado de modificación.
    if (name !== 'reservar' && state.modificando) {
        state.modificando = null;
    }

    document.querySelectorAll('.tab-panel').forEach((panel) => {
        const match = panel.dataset.tab === name;
        if (match) panel.removeAttribute('hidden');
        else panel.setAttribute('hidden', '');
        panel.classList.toggle('is-active', match);
    });

    // Animación de entrada direccional sobre el panel ya visible: entra desde
    // la derecha (tab posterior) o la izquierda (tab anterior). No anima en el
    // primer load, en la misma tab, ni si la tab está fuera del orden.
    const orden = ['rutina', 'reservar', 'mis-citas', 'salud', 'paseos', 'mensajes'];
    document.querySelectorAll('.tab-panel').forEach((p) =>
        p.classList.remove('tab-enter-right', 'tab-enter-left'));
    const oldIdx = orden.indexOf(prev);
    const newIdx = orden.indexOf(name);
    if (prev && prev !== name && oldIdx !== -1 && newIdx !== -1) {
        const dir = newIdx > oldIdx ? 'right' : 'left';
        const panelNuevo = document.querySelector('.tab-panel[data-tab="' + name + '"]');
        if (panelNuevo) {
            void panelNuevo.offsetWidth; // reflow para reiniciar la animación
            panelNuevo.classList.add('tab-enter-' + dir);
        }
    }

    document.querySelectorAll('.bottom-nav__btn').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.tabTarget === name);
    });

    // Render de cada tab al cambiarse (data fresca)
    if (name === 'reservar') renderTabReservar();
    if (name === 'mis-citas') renderTabMisCitas();
    if (name === 'salud') cargarTabSalud();
    if (name === 'paseos') window.PdliPaseos.abre();
    if (name === 'mensajes') {
        // El composer debe quedar a la vista al entrar. Lo hacemos de inmediato
        // (sin esperar al fetch del feed, que en frío tarda y dejaba el scroll
        // colgado de la red) y de nuevo tras pintar el feed, por si el historial
        // crece y cambia la altura.
        scrollMensajesAlFondo();
        renderFeedMensajes().then(scrollMensajesAlFondo);
        marcarRespuestasLeidasYActualizar();
    }

    // Scroll al inicio del panel para que la transición se sienta limpia.
    // Excepción: Mensajes va al fondo, no arriba (se gestiona aparte).
    if (name !== 'mensajes') {
        window.scrollTo({ top: 0, behavior: 'instant' });
    }
}

// ===================== Bienestar y felicidad → La Isla =====================

// Bloqueo de 20 días entre evaluaciones del mismo perro (decisión de Charly,
// 16/12/2026): en menos tiempo no se aprecian cambios. La traba de fondo está
// en la base (submit_evaluacion_cliente_activo) y La Isla avisa al entrar;
// acá solo lo mostramos antes para que el tutor no abra el test para nada.
// Se cuenta por fecha en hora de Madrid, igual que en la base: si la última
// fue el día D, la siguiente se puede hacer desde el día D + 20.
const EVAL_DIAS_ENTRE = 20;
const _evalDisponiblePorPerro = new Map(); // perroId -> 'YYYY-MM-DD' si está bloqueada, null si no

function evalDisponibleDesde(ultimaIso) {
    if (!ultimaIso) return null;
    const [y, m, d] = susaludMadridYMD(new Date(ultimaIso)).split('-').map(Number);
    const disponible = new Date(Date.UTC(y, m - 1, d + EVAL_DIAS_ENTRE)).toISOString().slice(0, 10);
    return susaludMadridYMD(new Date()) < disponible ? disponible : null;
}

function textoFechaEvaluacion(ymd) {
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12))
        .toLocaleDateString('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

// Guarda el estado del perro a partir de su lista de evaluaciones (la más
// nueva primero, como la devuelve listar_evaluaciones_perro) y lo pinta.
function registrarUltimaEvaluacion(perroId, lista) {
    if (!perroId) return;
    const ultima = (lista && lista.length) ? lista[0].created_at : null;
    _evalDisponiblePorPerro.set(perroId, evalDisponibleDesde(ultima));
    pintarBloqueoEvaluacion(perroId);
}

function pintarBloqueoEvaluacion(perroId) {
    if (!perroId || perroId !== state.perroSeleccionadoId) return;
    const disp = _evalDisponiblePorPerro.get(perroId) || null;

    // Pestaña Salud: botón "Hacer nueva evaluación" + aviso con la fecha.
    const btn = document.getElementById('btn-nueva-evaluacion');
    const nota = document.getElementById('salud-proxima-eval');
    if (btn) btn.disabled = !!disp;
    if (nota) {
        nota.textContent = disp
            ? `La próxima evaluación estará disponible el ${textoFechaEvaluacion(disp)}. Entre una y otra dejamos ${EVAL_DIAS_ENTRE} días para que se puedan apreciar los cambios.`
            : '';
        nota.hidden = !disp;
    }

    // Tarjeta de inicio: el subtítulo pasa a decir cuándo toca la próxima.
    const card = document.getElementById('btn-iniciar-evaluacion');
    const hs = card ? card.querySelector('.hs') : null;
    if (card && hs) {
        if (hs.dataset.original == null) hs.dataset.original = hs.textContent;
        card.classList.toggle('is-bloqueada', !!disp);
        hs.textContent = disp ? `Próxima evaluación: ${textoFechaEvaluacion(disp)}` : hs.dataset.original;
    }
}

async function precargarBloqueoEvaluacion(perroId) {
    try {
        const { data, error } = await supabase.rpc('listar_evaluaciones_perro', { p_perro_id: perroId });
        if (error) throw error;
        registrarUltimaEvaluacion(perroId, data || []);
    } catch (e) {
        // Si falla, no bloqueamos nada: La Isla y la base vuelven a comprobarlo.
        console.error('[salud] no se pudo comprobar la última evaluación:', e);
    }
}

function abrirLaIsla() {
    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    if (!perro || !state.cliente) return;
    const disp = _evalDisponiblePorPerro.get(perro.id);
    if (disp) {
        toast(`La próxima evaluación de ${perro.nombre || 'tu perro'} estará disponible el ${textoFechaEvaluacion(disp)}.`, 'info', 4000);
        return;
    }
    // Directo al dominio propio: pasando por github.io, en Android lo abría la
    // app de Paseos instalada (se queda con todas las direcciones de ese dominio).
    const url = new URL('https://bienestar.perrosdelaisla.es/');
    url.searchParams.set('perro_id', perro.id);
    url.searchParams.set('cliente_id', state.cliente.id);
    url.searchParams.set('origen', 'cliente_activo');
    _enLaIsla = perro.id;
    window.open(url.toString(), '_blank', 'noopener');
}

// La evaluación se hace en una ventana encima: al volver, que ya se vea la nueva.
let _enLaIsla = null;
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !_enLaIsla) return;
    const id = _enLaIsla; _enLaIsla = null;
    if (id !== state.perroSeleccionadoId) return;
    if (state.currentTab === 'salud') cargarTabSalud(); else precargarBloqueoEvaluacion(id);
});

async function cargarTabSalud() {
    // Al (re)entrar al tab Salud, arrancar siempre en Bienestar.
    if (state.saludModo !== 'bienestar') cambiarSaludModo('bienestar');

    const loadingEl = document.getElementById('salud-loading');
    const emptyEl = document.getElementById('salud-empty');
    const contentEl = document.getElementById('salud-content');
    if (!loadingEl || !emptyEl || !contentEl) return;

    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);

    loadingEl.removeAttribute('hidden');
    emptyEl.setAttribute('hidden', '');
    contentEl.setAttribute('hidden', '');

    if (!perro) {
        loadingEl.setAttribute('hidden', '');
        document.getElementById('salud-empty-perro').textContent = 'tu perro';
        emptyEl.removeAttribute('hidden');
        return;
    }

    const { data, error } = await supabase.rpc('listar_evaluaciones_perro', {
        p_perro_id: perro.id,
    });

    loadingEl.setAttribute('hidden', '');

    if (error) {
        console.error('[salud] error cargando:', error);
        document.getElementById('salud-empty-perro').textContent = perro.nombre || 'tu perro';
        emptyEl.removeAttribute('hidden');
        return;
    }

    registrarUltimaEvaluacion(perro.id, data || []);

    if (!data || data.length === 0) {
        document.getElementById('salud-empty-perro').textContent = perro.nombre || 'tu perro';
        emptyEl.removeAttribute('hidden');
        return;
    }

    const ultima = data[0];
    document.getElementById('salud-ultima-fecha').textContent = formatearFechaSalud(ultima.created_at);
    document.getElementById('salud-ultima-total').textContent = ultima.score_total + '/100';
    document.getElementById('salud-ultima-scores').innerHTML = `
        <div class="salud-score-item"><span class="salud-score-num">${ultima.score_fisica}</span><span class="salud-score-label">Física</span></div>
        <div class="salud-score-item"><span class="salud-score-num">${ultima.score_emocional}</span><span class="salud-score-label">Emocional</span></div>
        <div class="salud-score-item"><span class="salud-score-num">${ultima.score_social}</span><span class="salud-score-label">Social</span></div>
        <div class="salud-score-item"><span class="salud-score-num">${ultima.score_cognitiva}</span><span class="salud-score-label">Cognitiva</span></div>
    `;

    document.getElementById('salud-historico-lista').innerHTML = data.map((ev) => `
        <li class="salud-historico-item">
            <span class="salud-historico-fecha">${formatearFechaSalud(ev.created_at)}</span>
            <span class="salud-historico-total">${ev.score_total}/100</span>
        </li>
    `).join('');

    _evsSalud = { perro: perro.id, evs: data };
    ofrecerMejora();
    contentEl.removeAttribute('hidden');
}

// «Compartir la mejora» en la Manada: solo con dos evaluaciones o más, si algo subió y la cuenta puede entrar.
let _evsSalud = null;
function ofrecerMejora() {
    const b = document.getElementById('btn-compartir-mejora');
    if (b) b.hidden = !(_evsSalud?.perro === state.perroSeleccionadoId && window.PdliFotos?.hayMejora?.(_evsSalud.evs));
}

function formatearFechaSalud(iso) {
    const d = new Date(iso);
    const fecha = d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
    const hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    return `${fecha} · ${hora}`;
}

// ===================== Su salud (eventos de salud) =====================
//
// Vista CRUD de eventos de salud del perro (tabla public.salud_eventos).
// Segundo modo del tab Salud, junto a "Bienestar". Usa el cliente supabase
// autenticado normal: la RLS filtra por los perros del cliente.

const SUSALUD_TIPOS = [
    { id: 'vacuna',          label: 'Vacuna' },
    { id: 'desparasitacion', label: 'Desparasitación' },
    { id: 'medicacion',      label: 'Medicación' },
    { id: 'cita_vet',        label: 'Cita veterinaria' },
    { id: 'peluqueria',      label: 'Peluquería' },
    { id: 'paseo',           label: 'Paseo' },
    { id: 'otro',            label: 'Otro' },
];
const SUSALUD_TIPO_LABEL = Object.fromEntries(SUSALUD_TIPOS.map((t) => [t.id, t.label]));

// Iconos SVG outline (Lucide) por tipo. Solo el contenido interno del <svg>.
const SUSALUD_ICONOS = {
    vacuna: '<path d="m18 2 4 4"/><path d="m17 7 3-3"/><path d="M19 9 8.7 19.3c-1 1-2.5 1-3.4 0l-.6-.6c-1-1-1-2.5 0-3.4L15 5"/><path d="m9 11 4 4"/><path d="m5 19-3 3"/><path d="m14 4 6 6"/>',
    desparasitacion: '<path d="m8 2 1.88 1.88"/><path d="M14.12 3.88 16 2"/><path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"/><path d="M12 20v-9"/><path d="M6.53 9C4.6 8.8 3 7.1 3 5"/><path d="M6 13H2"/><path d="M3 21c0-2.1 1.7-3.9 3.8-4"/><path d="M20.97 5c0 2.1-1.6 3.8-3.5 4"/><path d="M22 13h-4"/><path d="M17.2 17c2.1.1 3.8 1.9 3.8 4"/>',
    medicacion: '<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/>',
    cita_vet: '<path d="M11 2v2"/><path d="M5 2v2"/><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>',
    peluqueria: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
    paseo: '<path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z"/><path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z"/><path d="M16 17h4"/><path d="M4 13h4"/>',
    otro: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/>',
};
function susaludIcono(tipo) {
    const inner = SUSALUD_ICONOS[tipo] || SUSALUD_ICONOS.otro;
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

const SUSALUD_AVISOS = [
    { id: 0, label: 'El mismo día' },
    { id: 1, label: '1 día antes' },
    { id: 3, label: '3 días antes' },
    { id: 7, label: '7 días antes' },
];

let _susaludCache = [];
let _susaludEditId = null;     // id del evento en edición, o null (alta)
let _susaludSheetTipo = 'vacuna';
let _susaludSheetAviso = 1;
let _susaludBorrarArmed = false;
let _susaludToastTimer = null;

function susaludEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
}

// --- Fechas en zona Europe/Madrid ---
function susaludMadridYMD(date) {
    // 'YYYY-MM-DD' en Europe/Madrid.
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(date);
}
function susaludHora(date) {
    // 'HH:MM' 24h en Europe/Madrid.
    return new Intl.DateTimeFormat('es-ES', {
        timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(date);
}
function susaludDiasDesdeHoy(iso) {
    const hoy = susaludMadridYMD(new Date());
    const dia = susaludMadridYMD(new Date(iso));
    return Math.round((Date.parse(dia + 'T00:00:00Z') - Date.parse(hoy + 'T00:00:00Z')) / 86400000);
}
function susaludFechaRelativa(iso) {
    const d = susaludDiasDesdeHoy(iso);
    const hora = susaludHora(new Date(iso));
    if (d === 0) return `Hoy · ${hora}`;
    if (d === 1) return `Mañana · ${hora}`;
    if (d >= 2 && d <= 6) return `En ${d} días · ${hora}`;
    if (d === -1) return `Ayer`;
    return susaludFechaAbsoluta(iso);
}
function susaludFechaAbsoluta(iso) {
    const anioHoy = susaludMadridYMD(new Date()).slice(0, 4);
    const anioEv = susaludMadridYMD(new Date(iso)).slice(0, 4);
    return new Intl.DateTimeFormat('es-ES', {
        timeZone: 'Europe/Madrid', day: 'numeric', month: 'short',
        ...(anioEv !== anioHoy ? { year: 'numeric' } : {}),
    }).format(new Date(iso)).replace('.', '');
}
// Componer un timestamptz (ISO/UTC) a partir de fecha+hora en hora de Madrid,
// respetando el offset (CET/CEST) que corresponde a ese día.
function susaludComponerIso(fecha, hora) {
    const [Y, M, D] = fecha.split('-').map(Number);
    const [h, mi] = (hora || '09:00').split(':').map(Number);
    const asUTC = Date.UTC(Y, M - 1, D, h, mi, 0);
    // Hora de pared en Madrid para ese instante candidato → deducir el offset.
    const p = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(new Date(asUTC));
    const g = (t) => Number(p.find((x) => x.type === t).value);
    const madridAsUTC = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), 0);
    const offset = madridAsUTC - asUTC;
    return new Date(asUTC - offset).toISOString();
}

// --- Toggle Bienestar / Su salud ---
function bindSaludModo() {
    document.querySelectorAll('[data-salud-modo]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const modo = btn.dataset.saludModo;
            if (!modo || state.saludModo === modo) return;
            cambiarSaludModo(modo);
        });
    });
}
function cambiarSaludModo(modo) {
    state.saludModo = modo;
    const bienestar = document.getElementById('salud-bienestar-vista');
    const susalud = document.getElementById('salud-susalud-vista');
    if (bienestar) bienestar.hidden = (modo !== 'bienestar');
    if (susalud) susalud.hidden = (modo !== 'susalud');
    document.querySelectorAll('[data-salud-modo]').forEach((b) => {
        const activo = b.dataset.saludModo === modo;
        b.classList.toggle('is-active', activo);
        b.setAttribute('aria-selected', activo ? 'true' : 'false');
    });
    if (modo === 'susalud') {
        cargarSuSalud();
    }
}

// Clasifica el fallo de activarNotificaciones() para elegir el copy de ayuda.
function clasificarErrorPush(err) {
    // Permiso denegado: lo comprobamos por el estado real, no por el mensaje.
    if (typeof Notification !== 'undefined' && Notification.permission === 'denied') return 'denied';
    const name = (err && err.name) || '';
    const msg = (err && err.message) || '';
    if (name === 'AbortError' || /push service|Registration failed/i.test(msg)) return 'blocked_push';
    return 'error';
}

async function cargarSuSalud() {
    const loading = document.getElementById('susalud-loading');
    const empty = document.getElementById('susalud-empty');
    const content = document.getElementById('susalud-content');
    if (!loading || !empty || !content) return;

    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);

    loading.hidden = false;
    empty.hidden = true;
    content.hidden = true;

    if (!perro) {
        loading.hidden = true;
        document.getElementById('susalud-empty-perro').textContent = 'tu perro';
        empty.hidden = false;
        return;
    }

    const { data, error } = await supabase
        .from('salud_eventos')
        .select('*')
        .eq('perro_id', perro.id)
        .order('fecha', { ascending: true });

    loading.hidden = true;

    if (error) {
        console.error('[susalud] error cargando:', error);
        _susaludCache = [];
        document.getElementById('susalud-empty-perro').textContent = perro.nombre || 'tu perro';
        empty.hidden = false;
        return;
    }

    _susaludCache = data || [];
    renderSuSalud(perro);
}

function renderSuSalud(perro) {
    const eventos = _susaludCache;
    const empty = document.getElementById('susalud-empty');
    const content = document.getElementById('susalud-content');

    if (!eventos.length) {
        document.getElementById('susalud-empty-perro').textContent = (perro && perro.nombre) || 'tu perro';
        empty.hidden = false;
        content.hidden = true;
        return;
    }
    empty.hidden = true;
    content.hidden = false;

    const esHoy = (ev) => susaludDiasDesdeHoy(ev.fecha) === 0;

    // HOY: eventos de hoy pendientes, sin medicación (la medicación va aparte).
    const hoy = eventos.filter((e) => !e.realizado && esHoy(e) && e.tipo !== 'medicacion');
    // MEDICACIÓN activa: tomas de hoy pendientes.
    const meds = eventos.filter((e) => !e.realizado && e.tipo === 'medicacion' && esHoy(e));
    // PRÓXIMOS: días futuros, pendientes (excluye hoy, que ya está arriba).
    const proximos = eventos
        .filter((e) => !e.realizado && susaludDiasDesdeHoy(e.fecha) >= 1)
        .sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
    // REALIZADOS: más reciente primero.
    const realizados = eventos
        .filter((e) => e.realizado)
        .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

    // HOY
    const hoySec = document.getElementById('susalud-hoy');
    if (hoy.length) {
        hoySec.hidden = false;
        document.getElementById('susalud-hoy-lista').innerHTML = hoy.map((ev) => `
            <li class="susalud-hoy__item" data-susalud-id="${ev.id}">
                <span class="susalud-row__ic">${susaludIcono(ev.tipo)}</span>
                <span class="susalud-row__main">
                    <span class="susalud-row__titulo">${susaludEsc(ev.titulo || SUSALUD_TIPO_LABEL[ev.tipo])}</span>
                    <span class="susalud-row__fecha">${susaludHora(new Date(ev.fecha))}</span>
                </span>
                <span class="susalud-chip-tipo">${SUSALUD_TIPO_LABEL[ev.tipo] || 'Otro'}</span>
            </li>`).join('');
    } else {
        hoySec.hidden = true;
    }

    // MEDICACIÓN
    const medSec = document.getElementById('susalud-medic');
    if (meds.length) {
        medSec.hidden = false;
        document.getElementById('susalud-medic-lista').innerHTML = meds.map((ev) => `
            <li class="susalud-med" data-susalud-id="${ev.id}">
                <button type="button" class="susalud-check" data-susalud-check="${ev.id}" aria-label="Marcar como dada">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>
                </button>
                <span class="susalud-med__main">
                    <span class="susalud-row__titulo">${susaludEsc(ev.titulo || 'Medicación')}</span>
                    <span class="susalud-row__fecha">${susaludHora(new Date(ev.fecha))}</span>
                </span>
            </li>`).join('');
    } else {
        medSec.hidden = true;
    }

    // PRÓXIMOS
    const proxSec = document.getElementById('susalud-proximos-sec');
    if (proximos.length) {
        proxSec.hidden = false;
        document.getElementById('susalud-proximos-lista').innerHTML = proximos.map((ev) => susaludRowHtml(ev, false)).join('');
    } else {
        proxSec.hidden = true;
    }

    // REALIZADOS
    const realSec = document.getElementById('susalud-realizados');
    if (realizados.length) {
        realSec.hidden = false;
        document.getElementById('susalud-realizados-count').textContent = String(realizados.length);
        document.getElementById('susalud-realizados-lista').innerHTML = realizados.map((ev) => susaludRowHtml(ev, true)).join('');
    } else {
        realSec.hidden = true;
    }
}

function susaludRowHtml(ev, absoluta) {
    const label = SUSALUD_TIPO_LABEL[ev.tipo] || 'Otro';
    const fechaTxt = absoluta ? susaludFechaAbsoluta(ev.fecha) : susaludFechaRelativa(ev.fecha);
    return `<li class="susalud-row" data-susalud-id="${ev.id}">
        <span class="susalud-row__ic">${susaludIcono(ev.tipo)}</span>
        <span class="susalud-row__main">
            <span class="susalud-row__titulo">${susaludEsc(ev.titulo || label)}</span>
            <span class="susalud-row__fecha">${fechaTxt}</span>
        </span>
        <span class="susalud-chip-tipo">${label}</span>
    </li>`;
}

// --- Hoja Nuevo evento / detalle ---
function susaludRenderChips() {
    const tipos = document.getElementById('susalud-sheet-tipos');
    if (tipos) tipos.innerHTML = SUSALUD_TIPOS.map((t) => `
        <button type="button" class="susalud-chip" data-tipo="${t.id}" role="radio" aria-checked="false">
            <span class="susalud-chip__ic">${susaludIcono(t.id)}</span>${t.label}
        </button>`).join('');
    const aviso = document.getElementById('susalud-sheet-aviso');
    if (aviso) aviso.innerHTML = SUSALUD_AVISOS.map((a) => `
        <button type="button" class="susalud-chip susalud-chip--sm" data-aviso="${a.id}" role="radio" aria-checked="false">${a.label}</button>`).join('');
}
function susaludSetTipo(tipo) {
    _susaludSheetTipo = tipo;
    document.querySelectorAll('#susalud-sheet-tipos .susalud-chip').forEach((c) => {
        const on = c.dataset.tipo === tipo;
        c.classList.toggle('is-active', on);
        c.setAttribute('aria-checked', on ? 'true' : 'false');
    });
}
function susaludSetAviso(dias) {
    _susaludSheetAviso = dias;
    document.querySelectorAll('#susalud-sheet-aviso .susalud-chip').forEach((c) => {
        const on = Number(c.dataset.aviso) === dias;
        c.classList.toggle('is-active', on);
        c.setAttribute('aria-checked', on ? 'true' : 'false');
    });
}
function abrirSheetEvento(evento) {
    _susaludEditId = evento ? evento.id : null;
    _susaludBorrarArmed = false;
    const borrarBtn = document.getElementById('susalud-sheet-borrar');
    if (borrarBtn) borrarBtn.textContent = 'Borrar';

    document.getElementById('susalud-sheet-title').textContent = evento ? 'Editar evento' : 'Nuevo evento';
    document.getElementById('susalud-sheet-edit-actions').hidden = !evento;

    const titulo = document.getElementById('susalud-sheet-titulo');
    const fecha = document.getElementById('susalud-sheet-fecha');
    const hora = document.getElementById('susalud-sheet-hora');
    const notas = document.getElementById('susalud-sheet-notas');

    if (evento) {
        susaludSetTipo(evento.tipo || 'otro');
        titulo.value = evento.titulo || '';
        fecha.value = susaludMadridYMD(new Date(evento.fecha));
        hora.value = susaludHora(new Date(evento.fecha));
        notas.value = evento.detalle || '';
        susaludSetAviso(Number(evento.recordatorio_dias_antes) || 0);
        document.getElementById('susalud-sheet-realizado').hidden = !!evento.realizado;
    } else {
        susaludSetTipo('vacuna');
        titulo.value = '';
        fecha.value = susaludMadridYMD(new Date());
        hora.value = '09:00';
        notas.value = '';
        susaludSetAviso(1);
    }
    abrirSusaludSheet();
}
function abrirSusaludSheet() {
    const scrim = document.getElementById('susalud-sheet-scrim');
    const sheet = document.getElementById('susalud-sheet');
    scrim.hidden = false;
    sheet.hidden = false;
    requestAnimationFrame(() => {
        scrim.classList.add('is-open');
        sheet.classList.add('is-open');
    });
    document.body.style.overflow = 'hidden';
}
function cerrarSusaludSheet() {
    const scrim = document.getElementById('susalud-sheet-scrim');
    const sheet = document.getElementById('susalud-sheet');
    scrim.classList.remove('is-open');
    sheet.classList.remove('is-open');
    document.body.style.overflow = '';
    setTimeout(() => { scrim.hidden = true; sheet.hidden = true; }, 260);
}

async function susaludGuardar() {
    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    if (!perro) return;

    const tituloEl = document.getElementById('susalud-sheet-titulo');
    const fechaEl = document.getElementById('susalud-sheet-fecha');
    const horaEl = document.getElementById('susalud-sheet-hora');
    const titulo = tituloEl.value.trim();
    const fecha = fechaEl.value;
    const hora = horaEl.value || '09:00';
    const notas = document.getElementById('susalud-sheet-notas').value.trim();

    if (!titulo) { mostrarToastSusalud('Ponle un título'); tituloEl.focus(); return; }
    if (!fecha) { mostrarToastSusalud('Elige una fecha'); fechaEl.focus(); return; }

    const payload = {
        tipo: _susaludSheetTipo,
        titulo,
        detalle: notas || null,
        fecha: susaludComponerIso(fecha, hora),
        recordatorio_dias_antes: _susaludSheetAviso,
    };

    const guardarBtn = document.getElementById('susalud-sheet-guardar');
    guardarBtn.disabled = true;

    let error;
    if (_susaludEditId) {
        ({ error } = await supabase.from('salud_eventos').update(payload).eq('id', _susaludEditId));
    } else {
        ({ error } = await supabase.from('salud_eventos').insert({
            ...payload, perro_id: perro.id, creado_por: 'cliente', realizado: false,
        }));
    }

    guardarBtn.disabled = false;
    if (error) {
        console.error('[susalud] guardar:', error);
        mostrarToastSusalud('No se pudo guardar');
        return;
    }
    cerrarSusaludSheet();
    await cargarSuSalud();
}

async function susaludMarcarRealizado(id) {
    const { error } = await supabase.from('salud_eventos').update({ realizado: true }).eq('id', id);
    if (error) {
        console.error('[susalud] marcar realizado:', error);
        mostrarToastSusalud('No se pudo actualizar');
        return;
    }
    await cargarSuSalud();
}

async function susaludBorrar() {
    if (!_susaludEditId) return;
    // Confirmación en dos toques (evita borrados accidentales).
    const borrarBtn = document.getElementById('susalud-sheet-borrar');
    if (!_susaludBorrarArmed) {
        _susaludBorrarArmed = true;
        borrarBtn.textContent = '¿Seguro? Pulsa para borrar';
        return;
    }
    const { error } = await supabase.from('salud_eventos').delete().eq('id', _susaludEditId);
    if (error) {
        console.error('[susalud] borrar:', error);
        mostrarToastSusalud('No se pudo borrar');
        return;
    }
    cerrarSusaludSheet();
    await cargarSuSalud();
}

function mostrarToastSusalud(msg) {
    let el = document.getElementById('susalud-toast');
    if (!el) {
        el = document.createElement('div');
        el.id = 'susalud-toast';
        el.className = 'susalud-toast';
        document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('is-open');
    clearTimeout(_susaludToastTimer);
    _susaludToastTimer = setTimeout(() => el.classList.remove('is-open'), 2200);
}


/* =====================================================================
   Avisos: invitación a activar el push (inicio) + franja "voy en camino"
   Añadido 02/09/2026.
   ===================================================================== */

// La invitación vivía SOLO en Salud > Su salud, dos niveles adentro: 4 de 22
// clientes tenían las notificaciones puestas. Ahora se pide en el inicio, y si
// dicen "ahora no" se calla una semana en vez de desaparecer para siempre.
const PUSH_SNOOZE_KEY = 'pdli_push_ahora_no_hasta';
const PUSH_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

function pushSnoozeActivo() {
    try {
        const hasta = Number(localStorage.getItem(PUSH_SNOOZE_KEY) || 0);
        return Number.isFinite(hasta) && Date.now() < hasta;
    } catch (_e) { return false; }
}
function pushSnoozeAplazar() {
    try { localStorage.setItem(PUSH_SNOOZE_KEY, String(Date.now() + PUSH_SNOOZE_MS)); } catch (_e) {}
}

async function actualizarAvisoPushInicio() {
    const aviso = document.getElementById('aviso-push-inicio');
    if (!aviso) return;
    if (pushSnoozeActivo()) { aviso.hidden = true; return; }
    let estado;
    try { estado = await estadoNotificaciones(); } catch (_e) { aviso.hidden = true; return; }
    // 'no-soportado' incluye iOS sin la app instalada: no tiene sentido pedirlo.
    if (estado === 'activo' || estado === 'no-soportado') { aviso.hidden = true; return; }
    if (estado === 'bloqueado') {
        pintarAvisoPushInicio(
            'Los avisos están bloqueados',
            'Actívalos para este sitio en los ajustes de tu navegador y vuelve a entrar.',
            null
        );
    }
    aviso.hidden = false;
}

function pintarAvisoPushInicio(titulo, sub, btnLabel) {
    const t = document.getElementById('aviso-push-titulo');
    const p = document.getElementById('aviso-push-sub');
    const b = document.getElementById('aviso-push-activar');
    if (t) t.textContent = titulo;
    if (p) p.textContent = sub;
    if (b) {
        if (btnLabel === null) b.hidden = true;
        else { b.hidden = false; b.textContent = btnLabel; }
    }
}

function bindAvisoPushInicio() {
    document.getElementById('aviso-push-activar')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
            await activarNotificaciones();
            const aviso = document.getElementById('aviso-push-inicio');
            if (aviso) aviso.hidden = true;
            toast('Avisos activados', 'ok');
            pintarEntradaAvisos();
        } catch (err) {
            console.error('[push-cliente] activar desde inicio:', err);
            const kind = clasificarErrorPush(err);
            if (kind === 'denied') {
                pintarAvisoPushInicio(
                    'Los avisos están bloqueados',
                    'Actívalos para este sitio en los ajustes de tu navegador y vuelve a entrar.',
                    null
                );
            } else {
                pintarAvisoPushInicio(
                    'No se pudieron activar',
                    'Inténtalo otra vez en un momento.',
                    'Reintentar'
                );
            }
        } finally {
            btn.disabled = false;
        }
    });

    document.getElementById('aviso-push-cerrar')?.addEventListener('click', () => {
        pushSnoozeAplazar();
        const aviso = document.getElementById('aviso-push-inicio');
        if (aviso) aviso.hidden = true;
    });
}

// ── Franja "voy en camino" ────────────────────────────────────────────
// Charly marca la salida desde la agenda y elige el tiempo. Aquí solo
// pintamos la cuenta atrás desde en_camino_desde + en_camino_eta_min.
// Se apaga sola: a los 90 min de la hora estimada de llegada, o en cuanto la
// cita deja de estar pendiente (el trigger de la base también limpia los campos).
const CAMINO_MARGEN_MS = 90 * 60 * 1000;
let _caminoTimer = null;

function citaEnCamino() {
    const citas = state.citas || [];
    return citas.find((c) => {
        if (!c.en_camino_desde) return false;
        if (c.estado !== 'pendiente' && c.estado !== 'confirmada') return false;
        const desde = new Date(c.en_camino_desde).getTime();
        if (!Number.isFinite(desde)) return false;
        const eta = Number(c.en_camino_eta_min) || 0;
        return Date.now() < desde + eta * 60000 + CAMINO_MARGEN_MS;
    }) || null;
}

// Cuánto del trayecto lleva hecho, de 0 a 1. Es lo que mueve la moto.
function progresoCamino(cita) {
    const desde = new Date(cita.en_camino_desde).getTime();
    const total = (Number(cita.en_camino_eta_min) || 0) * 60000;
    if (!Number.isFinite(desde) || total <= 0) return 1;
    const pct = (Date.now() - desde) / total;
    return Math.max(0, Math.min(1, pct));
}

// Primera persona del plural, como el resto de la voz de la marca ("salimos
// hacia tu casa"). Si vamos tarde lo decimos: es peor callarlo.
function textoCamino(cita) {
    const desde = new Date(cita.en_camino_desde).getTime();
    const eta = Number(cita.en_camino_eta_min) || 0;
    const faltanMin = Math.round((desde + eta * 60000 - Date.now()) / 60000);
    if (faltanMin > 1) return `Llegamos en unos ${faltanMin} min`;
    if (faltanMin >= -5) return 'Estamos llegando';
    return 'Vamos con algo de retraso';
}

// "Estamos en camino, Katerina". El nombre lo pone la app; si no lo tiene,
// la frase funciona igual sin él.
function tituloCamino() {
    const nom = primerNombreTutor();
    return nom ? `Estamos en camino, ${nom}` : 'Estamos en camino';
}

function renderEnCamino() {
    const barra = document.getElementById('camino-barra');
    if (!barra) return;
    const cita = citaEnCamino();
    if (!cita) {
        barra.hidden = true;
        if (_caminoTimer) { clearInterval(_caminoTimer); _caminoTimer = null; }
        return;
    }
    const tit = document.getElementById('camino-titulo');
    if (tit) tit.textContent = tituloCamino();
    const sub = document.getElementById('camino-sub');
    if (sub) sub.textContent = textoCamino(cita);

    // La moto avanza por la carretera. left + translateX del mismo porcentaje
    // la mantiene siempre dentro: a 0% pegada al margen, a 100% pegada al final
    // sin salirse ni taparse con la casa.
    const moto = document.getElementById('camino-moto');
    if (moto) {
        const pct = progresoCamino(cita) * 100;
        moto.style.left = pct + '%';
        moto.style.transform = 'translateX(-' + pct + '%)';
    }

    barra.hidden = false;
    // Cada 20 s: el texto solo cambia al cambiar el minuto, pero así la moto
    // avanza a pasos cortos y el trayecto se ve fluido.
    if (!_caminoTimer) _caminoTimer = setInterval(renderEnCamino, 20000);
}

// Al volver a la app (push tocado, pestaña recuperada) recargamos las citas:
// el aviso pudo llegar con la app cerrada.
async function refrescarEnCamino() {
    try {
        state.citas = await cargarCitasCliente();
    } catch (_e) { /* sin red: seguimos con lo que hubiera */ }
    renderEnCamino();
}

function bindSuSalud() {
    // bindSaludModo() se llama aparte, desde bindEventos (junto a bindRutinaModo).
    susaludRenderChips();

    // Abrir hoja de alta.
    ['susalud-add', 'susalud-empty-add'].forEach((id) => {
        const btn = document.getElementById(id);
        if (btn) btn.addEventListener('click', () => abrirSheetEvento(null));
    });

    // Cierre de la hoja.
    document.getElementById('susalud-sheet-x')?.addEventListener('click', cerrarSusaludSheet);
    document.getElementById('susalud-sheet-scrim')?.addEventListener('click', cerrarSusaludSheet);

    // Selección de chips (tipo / aviso) por delegación.
    document.getElementById('susalud-sheet-tipos')?.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-tipo]');
        if (chip) susaludSetTipo(chip.dataset.tipo);
    });
    document.getElementById('susalud-sheet-aviso')?.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-aviso]');
        if (chip) susaludSetAviso(Number(chip.dataset.aviso));
    });

    // Guardar / realizado / borrar.
    document.getElementById('susalud-sheet-guardar')?.addEventListener('click', susaludGuardar);
    document.getElementById('susalud-sheet-realizado')?.addEventListener('click', () => {
        if (!_susaludEditId) return;
        const id = _susaludEditId;
        cerrarSusaludSheet();
        susaludMarcarRealizado(id);
    });
    document.getElementById('susalud-sheet-borrar')?.addEventListener('click', susaludBorrar);

    // Filas del contenido: check de medicación o abrir detalle.
    document.getElementById('susalud-content')?.addEventListener('click', (e) => {
        const check = e.target.closest('[data-susalud-check]');
        if (check) { susaludMarcarRealizado(check.dataset.susaludCheck); return; }
        const row = e.target.closest('[data-susalud-id]');
        if (row) {
            const ev = _susaludCache.find((x) => x.id === row.dataset.susaludId);
            if (ev) abrirSheetEvento(ev);
        }
    });

    // Colapsable de realizados.
    document.getElementById('susalud-realizados-toggle')?.addEventListener('click', () => {
        const lista = document.getElementById('susalud-realizados-lista');
        const btn = document.getElementById('susalud-realizados-toggle');
        const abrir = lista.hidden;
        lista.hidden = !abrir;
        btn.setAttribute('aria-expanded', abrir ? 'true' : 'false');
        btn.classList.toggle('is-open', abrir);
    });
}

// ===================== Tab Rutina =====================

function renderHeader() {
    const u = state.usuarioCliente;
    const nombreCompleto = (u?.nombre || u?.nombre_visible || '').trim();

    // Saltear palabras genéricas / de prueba al elegir el "nombre de pila"
    // visible. Evita saludos tipo "Hola, Cliente" cuando el alta vino
    // con un nombre tipo "Cliente Prueba Charly".
    const PALABRAS_GENERICAS = ['cliente', 'prueba', 'test', 'usuario', 'demo'];
    const palabras = nombreCompleto.split(/\s+/).filter(Boolean);
    const primeraReal = palabras.find((p) => !PALABRAS_GENERICAS.includes(p.toLowerCase()));
    const nombrePila = primeraReal || palabras[0] || 'amigo';

    setText('usuario-nombre', nombrePila);
    document.getElementById('avatar-letter').textContent = (nombrePila[0] || 'U').toUpperCase();

    const familiaBtn = document.getElementById('familia-btn');
    if (familiaBtn) {
        if (state.usuarioCliente?.rol === 'principal') familiaBtn.removeAttribute('hidden');
        else familiaBtn.setAttribute('hidden', '');
    }

    document.body.classList.toggle('es-secundario', !esPrincipal());
    document.body.classList.toggle('sin-paseos', !window.PdliPaseos?.puede()); // solo clientes
}

function renderSelectorPerros() {
    const sel = document.getElementById('perro-selector');
    if (!sel) return;
    sel.removeAttribute('hidden');

    const pillsPerros = state.perros.map((p) => {
        const active = p.id === state.perroSeleccionadoId;
        const nombre = p.nombre || 'Perro';
        const ini = escapeHTML(nombre.trim().charAt(0).toUpperCase() || 'P');
        // Foto del perro en el chip (si tiene). La inicial queda de fallback debajo.
        const foto = p.foto_url
            ? `<img class="av__foto" src="${escapeHTML(p.foto_url)}" alt="" aria-hidden="true">`
            : '';
        return `
            <button type="button" class="av${active ? ' is-active' : ''}"
                    data-perro-id="${escapeHTML(p.id)}"
                    aria-pressed="${active ? 'true' : 'false'}"
                    aria-label="${escapeHTML(nombre)}" title="${escapeHTML(nombre)}">
                <span class="ini" aria-hidden="true">${ini}</span>${foto}
            </button>
        `;
    }).join('');

    const pillAgregar = `
        <button type="button" class="add" id="perro-pill-add" aria-label="Añadir un perro" title="Añadir un perro">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        </button>
    `;

    sel.innerHTML = pillsPerros + pillAgregar;

    sel.querySelectorAll('.av').forEach((btn) => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.perroId;
            if (!id || id === state.perroSeleccionadoId) return;
            state.perroSeleccionadoId = id;
            sessionStorage.setItem(STORAGE_PERRO_KEY, id);
            renderSelectorPerros();
            renderRutinaPerroSeleccionado();
            if (esVeterano()) renderManada();
        });
    });

    const btnAdd = document.getElementById('perro-pill-add');
    if (btnAdd) {
        btnAdd.addEventListener('click', abrirModalAgregarPerro);
    }
}

// ═══════════════════════════════════════════════════════════════════
// MANADA VETERANA (Fase 1) — pantalla de club que reemplaza el home del tab
// Rutina para el cliente veterano. El resto de tabs quedan intactos. Activo,
// inactivo y consulta NO ven nada de esto (solo el acceso al modal categorías).
// ═══════════════════════════════════════════════════════════════════

const IC_ARROW    = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>';
const IC_ENTRENO  = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12h2M2 12h2M6.5 6.5l0 11M17.5 6.5l0 11M6.5 12h11"/></svg>';
const IC_BIENESTAR= '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/></svg>';
const IC_RESERVAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h18M7 3v3M17 3v3M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/></svg>';
const IC_GUIAS    = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>';
const IC_COMUNIDAD= '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
const IC_NEWS     = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M22 6l-10 7L2 6"/></svg>';
const IC_ONLINE   = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>';

// Alterna entre la Manada (veterano) y el home clásico (resto). En la Manada el
// hero clásico se colapsa a una barra de controles (clase is-manada): se ocultan
// foto de portada, "Hola, X", raza/edad y cámara; los controles (tema, selector,
// avatar/logout) y el badge/edición discretos siguen en esa barra. Al entrar a
// "Tu entrenamiento" el hero vuelve completo.
function aplicarModoManada() {
    const hero = document.getElementById('perro-hero');
    const manada = document.getElementById('manada-home');
    const clasica = document.getElementById('rutina-clasica');
    const backBar = document.getElementById('rutina-volver-manada');
    if (backBar) backBar.hidden = true;
    if (!manada || !clasica) return;
    if (esVeterano()) {
        renderManada();
        hero?.classList.add('is-manada');
        manada.hidden = false;
        clasica.hidden = true;      // el veterano entra por la Manada
    } else {
        hero?.classList.remove('is-manada');
        manada.hidden = true;
        clasica.hidden = false;
    }
}

// Veterano → abre la rutina clásica completa del perro elegido (hero entero de
// siempre), con vuelta a la Manada.
function entrarRutinaClasica() {
    const hero = document.getElementById('perro-hero');
    const manada = document.getElementById('manada-home');
    const clasica = document.getElementById('rutina-clasica');
    const backBar = document.getElementById('rutina-volver-manada');
    hero?.classList.remove('is-manada');
    if (manada) manada.hidden = true;
    if (clasica) clasica.hidden = false;
    if (backBar) backBar.hidden = !esVeterano();
    renderRutinaPerroSeleccionado();
    window.scrollTo({ top: 0, behavior: 'instant' });
}

function volverAManada() {
    const hero = document.getElementById('perro-hero');
    const manada = document.getElementById('manada-home');
    const clasica = document.getElementById('rutina-clasica');
    const backBar = document.getElementById('rutina-volver-manada');
    if (backBar) backBar.hidden = true;
    if (clasica) clasica.hidden = true;
    hero?.classList.add('is-manada');
    if (manada) { manada.hidden = false; renderManada(); }
    window.scrollTo({ top: 0, behavior: 'instant' });
}

function renderManada() {
    const cont = document.getElementById('manada-home');
    if (!cont) return;
    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId) || state.perros[0] || null;
    const nombrePerro = perro?.nombre || 'tu perro';
    const varios = state.perros.length > 1;

    const chip = (kind) => `
        <button type="button" class="mn-chip" data-mn-chip="${kind}"${varios ? '' : ' data-single="1"'} aria-label="Perro: ${escapeHTML(nombrePerro)}">
            <span class="mn-chip__nom">${escapeHTML(nombrePerro)}</span>${varios ? '<span class="mn-chip__car" aria-hidden="true">▾</span>' : ''}
        </button>`;

    const fotoChapa = perro?.foto_url
        ? `<img class="mn-chapa__foto" src="${escapeHTML(perro.foto_url)}" alt="">`
        : `<span class="mn-chapa__foto mn-chapa__foto--fb" style="--perro-color:${colorParaPerro(perro?.id || '')}">${escapeHTML((nombrePerro[0] || 'P').toUpperCase())}</span>`;

    cont.innerHTML = `
        <header class="mn-head">
            <div class="mn-chapa" role="img" aria-label="${escapeHTML(nombrePerro)}">
                <span class="mn-chapa__hook" aria-hidden="true"></span>
                <span class="mn-chapa__swing">
                    <span class="mn-chapa__disc">
                        ${fotoChapa}
                        <span class="mn-chapa__nombre">${escapeHTML(nombrePerro)}</span>
                    </span>
                </span>
            </div>

            <div class="mn-club">
                <div class="mn-club__t">MANADA</div>
                <div class="mn-club__s">PERROS DE LA ISLA</div>
                <span class="mn-club__u" aria-hidden="true"></span>
            </div>
        </header>

        <div class="mn-cards">
            <div class="mn-card" role="button" tabindex="0" data-mn-card="entreno">
                <span class="mn-card__ic">${IC_ENTRENO}</span>
                <span class="mn-card__tx"><span class="mn-card__t">Tu entrenamiento</span><span class="mn-card__s">Todo lo que trabajasteis juntos</span></span>
                ${chip('entreno')}
            </div>
            <div class="mn-card" role="button" tabindex="0" data-mn-card="bienestar">
                <span class="mn-card__ic">${IC_BIENESTAR}</span>
                <span class="mn-card__tx"><span class="mn-card__t">El bienestar</span><span class="mn-card__s">Cómo está hoy y su evolución</span></span>
                ${chip('bienestar')}
            </div>
            <div class="mn-card mn-card--accion" role="button" tabindex="0" data-mn-card="reservar">
                <span class="mn-card__ic mn-card__ic--rojo">${IC_RESERVAR}</span>
                <span class="mn-card__tx"><span class="mn-card__t">Reservar una clase</span><span class="mn-card__s">Vuelve a entrenar con el equipo</span></span>
                <span class="mn-card__arr" aria-hidden="true">${IC_ARROW}</span>
            </div>
            <div class="mn-card" role="button" tabindex="0" data-mn-card="guias">
                <span class="mn-card__ic">${IC_GUIAS}</span>
                <span class="mn-card__tx"><span class="mn-card__t">Guías para entender a tu perro</span><span class="mn-card__s">${window.PdliManada?.hay() ? window.PdliManada.textoGuias() : 'Las gratuitas, y ventaja de la Manada en el resto'}</span></span>
                <span class="mn-card__arr" aria-hidden="true">${IC_ARROW}</span>
            </div>
        </div>

        ${window.PdliManada?.hay() ? window.PdliManada.bloque() : `<div class="mn-sep"><span class="mn-sep__l"></span><span class="mn-sep__t">Incluido · Acceso de lanzamiento</span><span class="mn-sep__l"></span></div>

        <div class="mn-cards mn-cards--soon">
            <div class="mn-card mn-card--soon">
                <span class="mn-card__ic">${IC_COMUNIDAD}</span>
                <span class="mn-card__tx"><span class="mn-card__t">Manada de la Isla</span><span class="mn-card__s">La comunidad de tutores y perros</span></span>
                <span class="mn-badge mn-badge--soon">PRÓXIMAMENTE</span>
            </div>
            <div class="mn-card mn-card--soon">
                <span class="mn-card__ic">${IC_NEWS}</span>
                <span class="mn-card__tx"><span class="mn-card__t">Tu newsletter mensual</span><span class="mn-card__s">Personalizado para ${escapeHTML(nombrePerro)}</span></span>
                <span class="mn-badge mn-badge--soon">PRÓXIMAMENTE</span>
            </div>
            <div class="mn-card mn-card--soon">
                <span class="mn-card__ic">${IC_ONLINE}</span>
                <span class="mn-card__tx"><span class="mn-card__t">Clase online de mantenimiento</span><span class="mn-card__s">Una cada tres meses, incluida</span></span>
                <span class="mn-badge mn-badge--soon">PRÓXIMAMENTE</span>
            </div>
        </div>`}

        <div class="mn-foot">TU PERRO MERECE SER FELIZ <span class="mn-foot__hoy">HOY</span></div>
    `;

    // Nota: los clicks de tarjetas y de los chips de perro se gestionan con
    // handlers DELEGADOS bound una sola vez sobre #manada-home (ver bindEventos),
    // no aquí — así renderManada puede re-ejecutarse sin acumular listeners ni
    // romper el desplegable.
    window.PdliTitulo?.pinta();
    cont.querySelectorAll('[data-mn-card]').forEach((el) => {
        el.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault();
                if (ev.target.closest('[data-mn-chip]') || ev.target.closest('.mn-chip-menu')) return;
                onManadaCard(el.dataset.mnCard);
            }
        });
    });
}

function onManadaCard(kind) {
    if (window.PdliManada?.CARTAS.includes(kind)) return window.PdliManada.abre(kind);
    if (kind === 'entreno') return entrarRutinaClasica();
    if (kind === 'bienestar') return showTab('salud');
    if (kind === 'reservar') return showTab('reservar');
    if (kind === 'guias') return abrirModal('modal-guias');
}

// Cierra cualquier desplegable de perro abierto en la Manada.
function cerrarMenusManada() {
    document.querySelectorAll('.mn-chip-menu').forEach((m) => m.remove());
}

// Aplica la selección de perro desde el desplegable de la Manada: cierra el
// menú y, si cambió, re-renderiza selector + rutina + Manada (la chapa y los
// chips pasan al perro elegido). La lógica de selección ya estaba verificada.
function seleccionarPerroManada(id) {
    cerrarMenusManada();
    if (!id || id === state.perroSeleccionadoId) return;
    state.perroSeleccionadoId = id;
    sessionStorage.setItem(STORAGE_PERRO_KEY, id);
    renderSelectorPerros();
    renderRutinaPerroSeleccionado();
    renderManada();
}

// Abre el desplegable de perro de un chip (solo construye el menú; la selección
// y el cierre los gobiernan los handlers delegados de bindEventos, calcando el
// patrón del menú del avatar).
function abrirDropdownPerroManada(chipEl) {
    cerrarMenusManada();
    const menu = document.createElement('div');
    menu.className = 'mn-chip-menu';
    menu.innerHTML = state.perros.map((p) => `
        <button type="button" class="mn-chip-menu__it${p.id === state.perroSeleccionadoId ? ' is-active' : ''}" data-perro-id="${escapeHTML(p.id)}">${escapeHTML(p.nombre || 'Perro')}</button>
    `).join('');
    chipEl.parentElement.appendChild(menu);
}

// ── Modal "Tu categoría" (todos los niveles salvo ex cliente) ──
const CATEGORIA_PASOS = [
    { key: 'consulta', t: 'CONSULTAS', s: 'Aún sin clase asignada' },
    { key: 'activo',   t: 'ACTIVO',    s: 'En clases con el equipo' },
    { key: 'inactivo', t: 'INACTIVO',  s: 'Protocolo a medias — se puede retomar' },
    { key: 'veterano', t: 'VETERANO',  s: 'Protocolo completado. Bienvenido a la Manada' },
];
// Con la Manada, «veterano» pasa a verse como el título que se gana (Charly, 27/12). En la base sigue siendo 'veterano'.
const CATEGORIA_TITULO = { t: 'SOY UN PERRO DE LA ISLA', s: 'Al completar las 8 clases' };
const CATEGORIA_LABEL_CLIENTE = { consulta: 'Consulta', activo: 'Activo', inactivo: 'Inactivo', veterano: 'Veterano' };

function abrirModalCategoria() {
    const actual = state.cliente?.estado || 'activo';
    const cont = document.getElementById('modal-categoria-camino');
    if (cont) {
        const hay = window.PdliManada?.hay();
        cont.innerHTML = CATEGORIA_PASOS.map((p) => {
            const on = p.key === actual;
            if (hay && p.key === 'veterano') p = { ...p, ...CATEGORIA_TITULO };
            return `
                <div class="cat-step${on ? ' is-now' : ''}">
                    <span class="cat-step__dot" aria-hidden="true"></span>
                    <span class="cat-step__tx">
                        <span class="cat-step__t">${p.t}${on ? ' <span class="cat-step__now">AHORA</span>' : ''}</span>
                        <span class="cat-step__s">${p.s}</span>${hay ? window.PdliManada.categoria(p.key) : ''}
                    </span>
                </div>`;
        }).join('');
    }
    abrirModal('modal-categoria');
}

// Acceso discreto al modal categorías para activo/inactivo/consulta: chip en el
// hero. El veterano lo abre desde su badge; el ex cliente ni siquiera entra.
function renderCategoriaAcceso() {
    const chip = document.getElementById('hero-categoria-chip');
    if (!chip) return;
    const est = state.cliente?.estado, cats = document.getElementById('hero-cats');
    if (cats) cats.hidden = true;
    if (window.PdliManada?.hay()) {
        chip.hidden = true;
        const insignia = document.getElementById('hero-badge-veterano'); if (insignia) insignia.textContent = CATEGORIA_TITULO.t;
        if (cats) {
            // Quien ya terminó no lleva ninguna encendida: manda el título.
            cats.innerHTML = ['activo', 'inactivo'].map((k) => `<button type="button" data-cat="${k}"${k === est ? ' class="on" aria-current="true"' : ''}>${CATEGORIA_LABEL_CLIENTE[k]}</button>`).join('');
            cats.hidden = false;
        }
        window.PdliTitulo?.pinta();
        return;
    }
    if (esVeterano() || esExCliente() || !est) { chip.hidden = true; return; }
    chip.textContent = CATEGORIA_LABEL_CLIENTE[est] || 'Tu categoría';
    chip.hidden = false;
}

// Días de uso de cada tarea en la semana actual: { ejercicio_asignado_id -> dias }.
// Se recarga al pintar la rutina del perro (registros_tarea de esta semana).

async function renderRutinaPerroSeleccionado() {
    const myToken = ++_renderRutinaToken;

    const hero = document.getElementById('perro-hero');
    const heroNombre = document.getElementById('perro-hero-nombre');
    const heroMeta = document.getElementById('perro-hero-meta');
    const protoBox = document.getElementById('perro-protocolo');
    const protoNombre = document.getElementById('perro-protocolo-nombre');
    const saldoBox = document.getElementById('perro-saldo');
    const saldoPack = document.getElementById('perro-saldo-pack');
    const saldoDetalle = document.getElementById('perro-saldo-detalle');
    const fotoImg = document.getElementById('perro-foto-img');
    const fotoFallback = document.getElementById('perro-foto-fallback');
    const fotoBtn = document.getElementById('perro-foto-btn');
    const lista = document.getElementById('rutina-lista');
    const loading = document.getElementById('rutina-loading');
    const empty = document.getElementById('rutina-empty');
    const sinPerro = document.getElementById('rutina-sin-perro');
    const cardSalud = document.getElementById('card-salud');
    const cardSaludNombre = document.getElementById('card-salud-perro');

    // Reset
    lista.innerHTML = '';
    lista.setAttribute('hidden', '');
    empty.setAttribute('hidden', '');
    sinPerro.setAttribute('hidden', '');
    loading.removeAttribute('hidden');
    protoBox.setAttribute('hidden', '');
    saldoBox.setAttribute('hidden', '');
    cardSalud?.setAttribute('hidden', '');
    document.getElementById('btn-seguimiento')?.setAttribute('hidden', '');
    document.getElementById('btn-guias-clasica')?.setAttribute('hidden', '');
    // Bloque de productos recomendados: solo visible en la sub-pestaña Herramientas
    const cardProductosHerr = document.getElementById('card-productos-herramienta');
    if (cardProductosHerr) cardProductosHerr.hidden = (state.rutinaCategoriaActiva !== 'herramienta');

    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);

    // Aviso del día de India: independiente de la rutina y no bloquea el
    // render. Se ocupa solo de mostrarse/ocultarse (incl. cuando no hay perro).
    let rutinaLista;
    _rutinaLista = new Promise((ok) => { rutinaLista = ok; });
    cargarAvisoJaime();

    if (!perro) {
        loading.setAttribute('hidden', '');
        hero.setAttribute('hidden', '');
        sinPerro.removeAttribute('hidden');
        return;
    }

    // Hero
    hero.removeAttribute('hidden');
    heroNombre.textContent = perro.nombre || 'Tu perro';
    const partesMeta = [perro.raza, formatearEdadPerro(perro), textoConvivencia(perro)]
        .filter(Boolean);
    heroMeta.textContent = partesMeta.join(' · ');

    // Card "Evalúa el bienestar y la felicidad"
    if (cardSalud) {
        if (cardSaludNombre) cardSaludNombre.textContent = perro.nombre || 'tu perro';
        cardSalud.removeAttribute('hidden');
        pintarBloqueoEvaluacion(perro.id);       // lo que ya sepamos de este perro
        precargarBloqueoEvaluacion(perro.id);    // y lo confirmamos sin frenar el render
    }

    // Entrada "Seguimiento de conductas"
    document.getElementById('btn-seguimiento')?.removeAttribute('hidden');

    // Entrada "Guías": accesible para clientes activos y veteranos.
    const est = state.cliente?.estado;
    document.getElementById('btn-guias-clasica')?.toggleAttribute('hidden',
        !(est === 'activo' || est === 'veterano' || window.PdliManada?.hay()));

    // Foto
    if (perro.foto_url) {
        fotoImg.src = perro.foto_url;
        fotoImg.removeAttribute('hidden');
        fotoFallback.setAttribute('hidden', '');
    } else {
        fotoImg.removeAttribute('src');
        fotoImg.setAttribute('hidden', '');
        fotoFallback.removeAttribute('hidden');
        fotoFallback.textContent = (perro.nombre?.[0] || 'P').toUpperCase();
        fotoBtn.style.setProperty('--perro-color', colorParaPerro(perro.id));
    }

    // Protocolo (label cliente + duración estimada)
    const proto = formatearProtocolo(perro);
    if (proto && proto.nombre) {
        protoNombre.textContent = proto.nombre;
        const protoComp = document.getElementById('perro-protocolo-comp');
        if (proto.comp.length > 0) {
            protoComp.textContent = 'También: ' + proto.comp.join(', ');
            protoComp.removeAttribute('hidden');
        } else {
            protoComp.setAttribute('hidden', '');
        }
        protoBox.removeAttribute('hidden');
    }

    // Saldo del pack
    const pack = calcularEstadoPack(state.cliente, state.citas);
    if (pack.pack_actual != null) {
        saldoPack.textContent = pack.pack_actual;
        window.PdliPack?.pinta(pack);
        const _kR = document.getElementById('perro-saldo-realizadas');
        const _kV = document.getElementById('perro-saldo-reservar');
        if (_kR) _kR.textContent = pack.realizadas_del_pack ?? 0;
        if (_kV) _kV.textContent = pack.por_reservar ?? 0;
        if (saldoDetalle) saldoDetalle.textContent = formatearDetallePack(pack);
        saldoBox.removeAttribute('hidden');
    }

    // Ejercicios
    try {
        const filas = await cargarRutinaDelPerro(perro.id);
        state.rutinaFilas = filas;

        // Progreso (targets vs counts). Defensivo: si la RPC falla, la app
        // sigue funcionando sin chips ni anillo — solo log a consola.
        try {
            await cargarProgresoPerro(perro.id);
        } catch (e) {
            console.error('[progreso] continuando sin chips:', e);
        }
        rutinaLista();

        // Escaleras del perro. Si falla, sus tarjetas se pintan como un
        // ejercicio normal en vez de romper la rutina entera.
        if (filas.some(esEscalera)) {
            await cargarEscalerasPerro(perro.id);
            // Una escalera sin peldaños todavía no es nada. Hasta que Charly la
            // monte no se enseña: si no, al tutor le sale un ejercicio suelto
            // llamado "Escalera de desensibilización" que no hace nada.
            // (Mismo array que state.rutinaFilas: se recorta en sitio.)
            for (let i = filas.length - 1; i >= 0; i--) {
                if (esEscalera(filas[i]) && !_escaleraCache.has(filas[i].id)) filas.splice(i, 1);
            }
            presentarEscaleraSiToca(perro);
        } else {
            // Sin esto la cache se queda con las escaleras del perro anterior.
            _escaleraCache.clear();
        }

        // Un año de registros: con esto la pestaña de stats calcula los tres
        // periodos (semana / mes / año) sin volver a consultar. Aditivo: si
        // falla, los gráficos salen en su estado vacío.
        _regsAnio = [];
        _asignadosTodos = [];
        try {
            // También los ejercicios ya retirados: ese día se entrenó igual.
            const { data: todos, error: errTodos } = await supabase
                .from('ejercicios_asignados').select('id, progresa_de, asignado_en, min_semanal, activo').eq('perro_id', perro.id);
            if (errTodos) throw errTodos;
            _asignadosTodos = todos || [];
            const desde = new Date(Date.now() - 366 * 86400000).toISOString();
            _regsAnio = (await traerRegistros((todos || []).map((a) => a.id), desde)).filter(esEntreno);
        } catch (e) {
            console.error('[stats] no se pudieron cargar los registros del año:', e);
        }

        // (Se retiró la lectura de registros_tarea: las pastillas "0-7 días"
        // ya no se muestran. Las filas existentes siguen en la base.)

        // Fase de cada grupo/protocolo (la "llave"). Aditivo: si falla, las
        // llaves se muestran sin el sello de fase.
        _gruposFase = {};
        try {
            const { data: fases, error } = await supabase
                .from('grupos_fase')
                .select('grupo_protocolo, fase')
                .eq('perro_id', perro.id);
            if (error) throw error;
            (fases || []).forEach((f) => { _gruposFase[f.grupo_protocolo] = f.fase; });
        } catch (e) {
            console.error('[fase] no se pudieron cargar las fases:', e);
        }

        if (filas.length === 0) {
            // Si otra llamada ya tomó el control, dejamos que esa pinte.
            if (myToken !== _renderRutinaToken) return;
            loading.setAttribute('hidden', '');
            empty.removeAttribute('hidden');
            renderAnilloSemana();
            return;
        }

        // Cada renglón es una cadena de filas (progresa_de). El filtro de
        // sub-pestaña y el orden se aplican sobre el vigente, pero la historia
        // se conserva: un renglón con pasos superados se pinta como carrusel.
        const cadenasFiltradas = construirCadenas(filas)
            .filter((c) => (c.vigente.ejercicios?.categoria || 'ejercicio') === state.rutinaCategoriaActiva)
            .sort((a, b) => (a.vigente.posicion_rutina ?? 0) - (b.vigente.posicion_rutina ?? 0));

        if (cadenasFiltradas.length === 0) {
            if (myToken !== _renderRutinaToken) return;
            const labelsVacio = {
                ejercicio: 'Aún no hay ejercicios en la rutina.',
                cambio_rutina: 'Aún no hay cambios de rutina.',
                tarea: 'Aún no hay tareas.',
                herramienta: 'Aún no hay herramientas.',
            };
            const pVacio = empty.querySelector('p');
            if (pVacio) {
                pVacio.textContent = labelsVacio[state.rutinaCategoriaActiva]
                    || 'Aún no hay nada en esta categoría.';
            }
            loading.setAttribute('hidden', '');
            lista.setAttribute('hidden', '');
            empty.removeAttribute('hidden');
            renderTiraUso();
        } else {
            if (myToken !== _renderRutinaToken) return;
            loading.setAttribute('hidden', '');
            // Una carpeta por protocolo, con su pestaña de color.
            const agrupado = renderCarpetas(cadenasFiltradas);
            if (agrupado) {
                lista.classList.add('rutina-lista--agrupada');
                lista.innerHTML = agrupado;
            } else {
                lista.classList.remove('rutina-lista--agrupada');
                lista.innerHTML = cadenasFiltradas.map((c) => renderRutinaCard(c)).join('');
            }
            lista.removeAttribute('hidden');
            empty.setAttribute('hidden', '');
            // Las fotos del bucket privado necesitan enlace firmado.
            pintarFotosCliente(lista);
        }

        renderTiraUso();
        renderAnilloSemana();
        window.PdliEntreno?.tarjeta();
        // Si el usuario está mirando "Mi progreso", refrescar también su vista.
        if (state.rutinaModo === 'progreso') {
            renderAnilloProgreso();
            renderListaProgreso();
        }
    } catch (err) {
        if (myToken !== _renderRutinaToken) return;
        loading.setAttribute('hidden', '');
        empty.removeAttribute('hidden');
        toast('No pudimos cargar la rutina. Inténtalo de nuevo.', 'error');
    } finally {
        // Garantizar que el spinner siempre se oculta — evita "Cargando…"
        // colgado si la función se invoca varias veces seguidas o si hay
        // un return temprano en una rama futura.
        loading.setAttribute('hidden', '');
    }
}

// Recibe la cadena {vigente, history} de un renglón.
// Sin historia: una tarjeta simple (igual que siempre).
// Con historia: un carrusel horizontal con scroll-snap nativo, tarjetas en
// orden [paso más viejo … paso más reciente, vigente].
// Fase de cada grupo/protocolo (la "llave"): { slug → 'preparatoria'|... }.
let _gruposFase = {};
// Metadata de las 3 fases: puntitos llenos, color, etiqueta.
const _FASES = {
    preparatoria:        { dots: 1, color: '#D91B1D', label: 'Fase preparatoria' },
    abordaje:            { dots: 2, color: '#E8B62D', label: 'Fase de abordaje' },
    final_mantenimiento: { dots: 3, color: '#6E9E45', label: 'Fase final y mantenimiento' },
};
function renderSelloFase(slug) {
    const f = _FASES[_gruposFase[slug]];
    if (!f) return '';
    let dots = '';
    for (let i = 0; i < 3; i++) dots += `<i class="rutina-fase__dot${i < f.dots ? ' rutina-fase__dot--on' : ''}"></i>`;
    return `<span class="rutina-fase" style="--fase-color:${f.color}"><span class="rutina-fase__dots">${dots}</span>${escapeHTML(f.label)}</span>`;
}

// Pestaña de la carpeta: el protocolo del ejercicio. Sin protocolo asignado,
// dice de qué tipo es (así ninguna carpeta queda sin nombre).
const _TAB_CATEGORIA = { ejercicio: 'General', cambio_rutina: 'Cambio de rutina', tarea: 'Tarea', herramienta: 'Herramienta' };
function _ordenProtocolos() {
    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    const orden = [];
    [perro?.protocolo_principal, ...(perro?.protocolos_complementarios || []), ...(state.rutinaFilas || []).map((f) => f.grupo_protocolo)]
        .forEach((s) => { if (s && !orden.includes(s)) orden.push(s); });
    return orden;
}
const _TAB_COLORES = ['#D91B1D', '#1F4FA8', '#6B7A3A', '#8E6BA8', '#A8552E'];
function pestanaDe(fila) {
    const g = fila.grupo_protocolo;
    if (g) return { nombre: PROTOCOLOS_LABEL[g] || g, color: _TAB_COLORES[_ordenProtocolos().indexOf(g) % _TAB_COLORES.length] };
    return { nombre: _TAB_CATEGORIA[fila.ejercicios?.categoria] || 'General', color: '#6F6A60' };
}
function renderCarpetas(cadenas) {
    const orden = _ordenProtocolos();
    const pos = (c) => { const i = orden.indexOf(c.vigente.grupo_protocolo); return i < 0 ? 99 : i; };
    // Una carpeta por protocolo, con todos sus ejercicios dentro.
    const carpetas = new Map();
    [...cadenas].sort((a, b) => pos(a) - pos(b)).forEach((c) => {
        const t = pestanaDe(c.vigente);
        if (!carpetas.has(t.nombre)) carpetas.set(t.nombre, { ...t, slug: c.vigente.grupo_protocolo, cadenas: [] });
        carpetas.get(t.nombre).cadenas.push(c);
    });
    return [...carpetas.values()].map((k) => `<li class="crp" style="--tab:${k.color}">
        <span class="crp__tab">${escapeHTML(k.nombre)}</span>
        <div class="crp__c">${k.slug ? renderSelloFase(k.slug) : ''}${k.cadenas.map((c) => renderRutinaCard(c, 'article')).join('')}</div>
    </li>`).join('');
}

function renderRutinaCard(cadena, tag = 'li') {
    const { vigente, history } = cadena;
    if (!history || history.length === 0) {
        return rutinaCardHTML(vigente, { tag, superado: false });
    }
    // DOM: vigente PRIMERO, después la historia (de más reciente a más vieja).
    // El track usa flex-direction: row-reverse, así que el vigente queda
    // visualmente a la derecha y la historia a la izquierda — igual que antes.
    // Clave: con row-reverse, scrollLeft = 0 (el estado natural en que el
    // navegador SIEMPRE arranca) ya muestra el primer hijo del DOM = el
    // vigente. No hay que posicionar nada por JS.
    const tarjetas = [rutinaCardHTML(vigente, { tag: 'article', superado: false })]
        .concat(history.map((row) => rutinaCardHTML(row, { tag: 'article', superado: true })))
        .join('');
    return `
        <${tag} class="rutina-renglon">
            <div class="rutina-track" style="flex-direction: row-reverse;">
                ${tarjetas}
            </div>
        </${tag}>
    `;
}

// Markup de una tarjeta de rutina. tag = 'li' para el renglón simple, 'article'
// para las tarjetas dentro de un carrusel. superado = paso anterior (apagado).
let _herramientaAsignadoActual = null;
let _herramientaEstadoCargado = null;

function pintarHerramientaBotones(valor) {
    const sw = document.getElementById('btn-herramienta-switch');
    if (!sw) return;
    // Switch ON solo si la tiene; cualquier otro caso (null) = OFF.
    sw.setAttribute('aria-checked', valor === 'tiene' ? 'true' : 'false');
}

function textoHerramientaDesde(valor, fechaIso) {
    const hint = document.getElementById('herramienta-estado-hint');
    if (!hint) return;
    if (valor === 'tiene') {
        let txt = 'Marcado como que ya la tienes.';
        if (fechaIso) { const f = new Date(fechaIso); if (!isNaN(f.getTime())) txt = 'La tienes desde el ' + f.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) + '.'; }
        hint.textContent = txt; hint.hidden = false;
    } else { hint.hidden = true; }
}

async function renderHerramientaEstado(asignadoId) {
    _herramientaAsignadoActual = asignadoId;
    _herramientaEstadoCargado = null;
    const sw = document.getElementById('btn-herramienta-switch');
    const hint = document.getElementById('herramienta-estado-hint');
    if (hint) hint.hidden = true;
    pintarHerramientaBotones(null);
    // Toggle: si la tiene → apagar (null); si no → encender ('tiene').
    if (sw) sw.onclick = () => {
        const nuevo = (_herramientaEstadoCargado === 'tiene') ? null : 'tiene';
        guardarEstadoHerramienta(asignadoId, nuevo);
    };
    try {
        const { data, error } = await supabase.from('ejercicios_asignados').select('estado_cliente, estado_actualizado_en').eq('id', asignadoId).single();
        if (error) throw error;
        if (_herramientaAsignadoActual !== asignadoId) return;
        _herramientaEstadoCargado = data ? data.estado_cliente : null;
        pintarHerramientaBotones(_herramientaEstadoCargado);
        textoHerramientaDesde(_herramientaEstadoCargado, data ? data.estado_actualizado_en : null);
    } catch (e) { console.error('[herramienta] no se pudo leer estado:', e); }
}

async function guardarEstadoHerramienta(asignadoId, valor) {
    // Guarda contra reescribir el mismo valor (no resetea la fecha en cada render).
    if (valor === _herramientaEstadoCargado) return;
    pintarHerramientaBotones(valor);
    // Solo 'tiene' o null. La fecha "desde cuándo" se setea al encender; al
    // apagar se limpia. Nunca se escribe el valor que el constraint rechaza.
    const fecha = (valor === 'tiene') ? new Date().toISOString() : null;
    try {
        const { error } = await supabase.from('ejercicios_asignados').update({ estado_cliente: valor, estado_actualizado_en: fecha }).eq('id', asignadoId);
        if (error) throw error;
        _herramientaEstadoCargado = valor;
        textoHerramientaDesde(valor, fecha);
    } catch (e) { console.error('[herramienta] no se pudo guardar:', e); if (typeof toast === 'function') toast('No pudimos guardar. Intentalo de nuevo.', 'error'); }
}


/* =====================================================================
   ESCALERA DE DESENSIBILIZACIÓN (03/09/2026)
   Una conducta que le cuesta, partida en peldaños. El tutor ve SOLO el
   peldaño en el que está; los de más adelante no se pueden tocar. Se avanza
   cuando el perro está tranquilo, no cuando pasan los días.
   El estado vive en la base (get_escalera): aquí solo se pinta.
   ===================================================================== */

// { asignado_id → objeto de get_escalera }
const _escaleraCache = new Map();

async function cargarEscalerasPerro(perroId) {
    _escaleraCache.clear();
    if (!perroId) return;
    try {
        const { data, error } = await supabase.rpc('get_escaleras_perro', { p_perro_id: perroId });
        if (error) throw error;
        (data || []).forEach((e) => { if (e && e.asignado_id) _escaleraCache.set(e.asignado_id, e); });
    } catch (e) {
        console.error('[escalera] no se pudieron cargar:', e);
    }
}

function esEscalera(row) {
    return !!(row?.ejercicios?.es_escalera);
}

function escaleraCuerpoHTML(asignadoId) {
    const esc = _escaleraCache.get(asignadoId);
    if (!esc) return '';
    const pasos = esc.pasos || [];
    const actual = esc.paso_actual;

    // Barra de peldaños: superados en oliva, el actual en ámbar.
    const barra = pasos.map((p) => {
        const cls = p.superado ? ' is-ok' : (actual && p.orden === actual.orden ? ' is-now' : '');
        return `<i class="esc-peld${cls}"></i>`;
    }).join('');

    if (esc.completa) {
        return `<div class="esc" data-asignado-id="${escapeHTML(asignadoId)}">
            <div class="esc-barra">${barra}</div>
            <div class="esc-fin">🎉 Escalera completa. ${escapeHTML(esc.nombre || 'La conducta')} ya no es un problema.</div>
            ${escaleraListaHTML(esc)}
            <div class="esc-acciones">
                <button type="button" class="esc-atras" data-asignado-id="${escapeHTML(asignadoId)}">Repasamos el último paso</button>
            </div>
        </div>`;
    }

    const reps = Number(esc.reps_hoy || 0);
    const min = esc.reps_min, max = esc.reps_max;
    const objetivo = (min != null && max != null) ? `de ${min} a ${max} al día`
                   : (min != null ? `${min} o más al día` : 'sin número fijo');
    const dias = Number(esc.dias_en_paso || 1);
    const diasTxt = dias === 1 ? 'Primer día en este paso' : `Llevas ${dias} días en este paso`;

    // Aquí NO se sugiere avanzar de paso (Charly, 06/12/2026): la app no puede
    // saber si el perro está preparado. Lo decide el tutor con "Paso superado".

    return `<div class="esc" data-asignado-id="${escapeHTML(asignadoId)}">
        <div class="esc-barra">${barra}</div>
        <div class="esc-paso">
            <div class="esc-paso__lbl">Paso ${actual.orden} de ${esc.total}</div>
            <div class="esc-paso__txt">${escapeHTML(actual.texto)}</div>
            <div class="esc-paso__obj">${escapeHTML(objetivo)} · ${escapeHTML(diasTxt.toLowerCase())}</div>
        </div>
        <div class="esc-hoy"><span class="esc-hoy__n">${reps}</span> hoy</div>
        ${escaleraListaHTML(esc)}
        <div class="esc-acciones">
            <button type="button" class="esc-atras" data-asignado-id="${escapeHTML(asignadoId)}">Volvemos un paso</button>
            <button type="button" class="esc-avanzar" data-asignado-id="${escapeHTML(asignadoId)}">Paso superado</button>
        </div>
    </div>`;
}

// La lista completa, plegada. Se puede mirar pero no tocar: los peldaños de
// más adelante no son botones a propósito.
function escaleraListaHTML(esc) {
    const actual = esc.paso_actual;
    const filas = (esc.pasos || []).map((p) => {
        const cls = p.superado ? 'ok' : (actual && p.orden === actual.orden ? 'now' : 'pend');
        const mk = p.superado ? '✓' : p.orden;
        return `<div class="esc-lp esc-lp--${cls}"><span class="esc-lp__mk">${mk}</span><span>${escapeHTML(p.texto)}</span></div>`;
    }).join('');
    return `<button type="button" class="esc-vermas" data-asignado-id="${escapeHTML(esc.asignado_id)}">Ver los ${esc.total} pasos</button>
            <div class="esc-lista" hidden>${filas}</div>`;
}

// Repinta solo la escalera de una tarjeta, sin recargar la rutina entera.
async function refrescarEscalera(asignadoId) {
    try {
        const { data, error } = await supabase.rpc('get_escalera', { p_asignado_id: asignadoId });
        if (error) throw error;
        if (data) _escaleraCache.set(asignadoId, data);
    } catch (e) {
        console.error('[escalera] no se pudo refrescar:', e);
        return;
    }
    const card = document.querySelector(`.rutina-card[data-asignado-id="${CSS.escape(asignadoId)}"]`);
    const cont = card && card.querySelector('.esc');
    if (cont) cont.outerHTML = escaleraCuerpoHTML(asignadoId);
}

async function escaleraAvanzar(asignadoId) {
    try {
        const { error } = await supabase.rpc('escalera_avanzar', { p_asignado_id: asignadoId });
        if (error) throw error;
        await refrescarEscalera(asignadoId);
        renderAnilloSemana();   // la palmera nueva tiene que verse ya
        if (state.rutinaModo === 'progreso') renderAnilloProgreso();
        const esc = _escaleraCache.get(asignadoId);
        toast(esc && esc.completa ? '🎉 ¡Escalera completa!' : '🌴 Peldaño superado. ¡Un paso más!');
        if (esc) window.PdliFotos?.paso({ hecho: esc.completa ? esc.total : esc.paso_actual.orden - 1, total: esc.total, completa: !!esc.completa });
    } catch (e) {
        console.error('[escalera] avanzar:', e);
        toast('No hemos podido avanzar. Inténtalo de nuevo.', 'error');
    }
}

async function escaleraRetroceder(asignadoId) {
    try {
        const { error } = await supabase.rpc('escalera_retroceder', { p_asignado_id: asignadoId });
        if (error) throw error;
        await refrescarEscalera(asignadoId);
        toast('Volvemos un paso. Retroceder es parte del método.');
    } catch (e) {
        console.error('[escalera] retroceder:', e);
        toast('No hemos podido volver atrás.', 'error');
    }
}

function rutinaCardHTML(row, { tag, superado }) {
    const ej = row.ejercicios;
    if (!ej) return '';
    const nombre = escapeHTML(ej.nombre || 'Ejercicio');
    const categoria = ej.categoria || 'ejercicio';
    const desc = ej.descripcion && ej.descripcion.trim()
        ? `<p class="rutina-card__desc">${escapeHTML(ej.descripcion)}</p>`
        : '';
    const claseSuperado = superado ? ' rutina-card--superado' : '';

    // ── Modelo de registro (01/09/2026) ────────────────────────────────
    // Dos interruptores independientes por asignación, no categorías:
    //   se_entrena → huella + objetivo semanal + puntitos (cuenta como entreno)
    //   se_usa     → "Anotar uso" con contador aparte (NO cuenta como entreno)
    // Y para las tareas, un tipo: lista | montaje | practica.
    const prog = _progresoCache.get(row.id);

    // Una escalera se pinta distinta: manda el peldaño, no el objetivo semanal.
    // Conserva la huella (cuenta como entreno: es entrenamiento diario).
    if (esEscalera(row) && _escaleraCache.has(row.id)) {
        const esc = _escaleraCache.get(row.id);
        const titulo = escapeHTML(esc.nombre || ej.nombre || 'Escalera');
        const huellaEsc = (!superado && !esc.completa) ? huellaBtnHTML(row.id, categoria) : '';
        return `
        <${tag} class="rutina-card rutina-card--esc${claseSuperado}" data-categoria="${escapeHTML(categoria)}" data-ejercicio-id="${escapeHTML(ej.id)}" data-asignado-id="${escapeHTML(row.id)}" role="button" tabindex="0">
            <div class="rutina-card__head">
                <div class="rutina-card__nombre-wrap">
                    <h3 class="rutina-card__nombre">${titulo}</h3>
                    <p class="rutina-card__objetivo">Desensibilización paso a paso</p>
                </div>
                ${huellaEsc}
            </div>
            ${escaleraCuerpoHTML(row.id)}
        </${tag}>`;
    }

    const esTarea = (categoria === 'tarea');
    const esHerramienta = (categoria === 'herramienta');
    const tipoTarea = prog?.tipo_tarea || (esTarea ? 'practica' : null);
    const esLista = esTarea && tipoTarea === 'lista';
    const esMontaje = esTarea && tipoTarea === 'montaje';
    const seEntrena = (prog?.se_entrena !== false);
    const seUsa = !!prog?.se_usa;
    const hecho = (esLista || esMontaje)
        ? tareaUnaVezHecha(row.id, tipoTarea, prog)
        : (prog?.estado_cliente === 'hecho');
    const tieneHerr = (prog?.estado_cliente === 'tiene');

    // La huella (práctica planificada) va en ejercicios, cambios de rutina y
    // tareas de tipo "práctica", siempre que la asignación se entrene.
    const conHuella = !superado && !esHerramienta && !esLista && !esMontaje && seEntrena;
    const conUso = !superado && !esHerramienta && seUsa;

    // Ni el chip de frecuencia ni el texto de objetivo tienen sentido en algo
    // que no se entrena (herramientas, listas, montajes y recursos de solo uso).
    const sinObjetivo = (superado || esHerramienta || esLista || esMontaje || !seEntrena);
    const chip = (sinObjetivo || esTarea || conHuella) ? '' : renderChipProgreso(row.id);
    const objetivo = sinObjetivo ? '' : renderObjetivoBajoNombre(row.id);
    const enEmpezar = conHuella && categoria !== 'cambio_rutina';
    const huella = conHuella && !enEmpezar ? huellaBtnHTML(row.id, categoria) : '';
    const hoyHecho = conHuella ? hechoHoyHTML(prog) : '';
    const dots = conHuella ? renderDotsSemana(row.id) : '';
    const check = (!superado && (esLista || esMontaje)) ? checkHechoHTML(row.id, hecho, esLista) : '';
    const tengo = (!superado && esHerramienta) ? tengoBotonesHTML(row.id, prog?.estado_cliente) : '';
    const fotos = (!superado && (esMontaje || (esHerramienta && tieneHerr)))
        ? fotosClienteHTML(row.id, esMontaje) : '';
    const uso = conUso ? (seEntrena ? usoLineaHTML(row.id) : usoSoloHTML(row.id)) : '';
    const chevron = (huella || check) ? '' : '<svg class="rutina-card__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>';
    return `
        <${tag} class="rutina-card${claseSuperado}" data-categoria="${escapeHTML(categoria)}" data-ejercicio-id="${escapeHTML(ej.id)}" data-asignado-id="${escapeHTML(row.id)}" role="button" tabindex="0">
            <div class="rutina-card__head">
                <div class="rutina-card__nombre-wrap">
                    <h3 class="rutina-card__nombre">${nombre}</h3>
                    ${objetivo}
                    ${hoyHecho}
                </div>
                ${chevron}${huella}${check}
            </div>
            ${desc}
            ${dots}
            ${tengo}
            ${fotos}
            ${uso}
            ${chip}
        </${tag}>
    `;
}

// Las pastillas "0-7 días que la usaste esta semana" se retiraron el
// 01/09/2026: chocaban con el nuevo registro por tipo de tarea (lista /
// montaje / práctica) y apenas se usaban (4 registros en total). Las filas
// de registros_tarea se conservan en la base, solo dejan de mostrarse.

// Texto del objetivo bajo el nombre del ejercicio.
function renderObjetivoBajoNombre(asignadoId) {
    const row = _progresoCache.get(asignadoId);
    if (!row) return '';
    const t = textoObjetivoBajoNombre(row.min_semanal, row.max_diario);
    if (!t) return '';
    return `<p class="rutina-card__objetivo">${escapeHTML(t)}</p>`;
}

function renderChipProgreso(asignadoId) {
    const row = _progresoCache.get(asignadoId);
    if (!row) return '';
    const ev = evaluarProgresoEjercicio(row);
    if (!ev.tieneTarget) return '';
    const color = COLOR_CHIP_FRECUENCIA[ev.estado] || 'verde';
    return `<span class="rutina-card__progreso rutina-card__progreso--${color}">${escapeHTML(ev.chipTexto)}</span>`;
}


// ───────────────────────────────────────────────────────────
// Registro por tipo (01/09/2026)
//   · ✓ hecho        → tareas de tipo lista y montaje
//   · Ya la tengo    → herramientas, en la propia tarjeta
//   · Fotos          → herramientas "que tiene" y montajes (máx 2, opcionales)
//   · Anotar uso     → recursos que se usan en el momento
// ───────────────────────────────────────────────────────────

const MAX_FOTOS_CLIENTE = 2;

const _SVG_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

// Una tarea de una sola vez está hecha cuando el tutor ya dejó la prueba.
// Decisión de Charly (21/09/2026): escribir la lista YA es hacerla, y una foto
// del montaje también; no hace falta además confirmar con una ✓ que de 24
// tareas no había pulsado nadie. Mismo criterio que `tarea_una_vez_hecha` en
// la base, que es quien alimenta el historial de `tareas_hechas`.
function tareaUnaVezHecha(asignadoId, tipoTarea, prog) {
    if (prog?.estado_cliente === 'hecho') return true;
    if (tipoTarea === 'montaje') {
        return Array.isArray(prog?.fotos_cliente) && prog.fotos_cliente.length > 0;
    }
    if (tipoTarea === 'lista') {
        const fila = (state.rutinaFilas || []).find((f) => f.id === asignadoId);
        const items = fila?.parametros?.items;
        return Array.isArray(items) && items.some((x) => typeof x === 'string' && x.trim() !== '');
    }
    return false;
}

function checkHechoHTML(asignadoId, hecho, esLista) {
    const etiqueta = esLista ? 'Marcar la lista como enviada' : 'Marcar como hecho';
    return `<button type="button" class="hecho-btn${hecho ? ' hecho-btn--on' : ''}" data-asignado-id="${escapeHTML(asignadoId)}" aria-pressed="${hecho ? 'true' : 'false'}" aria-label="${etiqueta}">${_SVG_CHECK}</button>`;
}

function tengoBotonesHTML(asignadoId, estado) {
    const tiene = (estado === 'tiene');
    // "Aún no" es el estado por defecto solo cuando ya contestó que no la tiene;
    // si nunca contestó, ninguno queda marcado y la pregunta se ve pendiente.
    const contestoNo = (estado === null || estado === undefined) ? false : !tiene;
    return `
        <div class="tengo" data-asignado-id="${escapeHTML(asignadoId)}">
            <p class="tengo__q">¿Ya la tienes?</p>
            <div class="tengo__row">
                <button type="button" class="tengo__btn tengo__btn--si${tiene ? ' is-on' : ''}" data-valor="tiene" aria-pressed="${tiene ? 'true' : 'false'}">✓ Ya la tengo</button>
                <button type="button" class="tengo__btn tengo__btn--no${contestoNo ? ' is-on' : ''}" data-valor="no" aria-pressed="${contestoNo ? 'true' : 'false'}">Aún no</button>
            </div>
        </div>`;
}

// Qué pasó con la última foto de cada ejercicio: { tipo: 'subiendo'|'ok'|'error', file }.
const _fotoEstado = new Map();

function estadoFotoHTML(asignadoId) {
    const est = _fotoEstado.get(String(asignadoId));
    if (!est) return '';
    if (est.tipo === 'subiendo') return '<p class="fotoscli__estado" role="status">Subiendo…</p>';
    if (est.tipo === 'ok') return '<p class="fotoscli__estado fotoscli__estado--ok" role="status">Foto guardada ✓</p>';
    return `<p class="fotoscli__estado fotoscli__estado--error" role="alert">No se ha podido guardar la foto. <button type="button" class="fotoscli__reintentar" data-asignado-id="${escapeHTML(asignadoId)}">Reintentar</button></p>`;
}

function fotosClienteHTML(asignadoId, esMontaje) {
    const prog = _progresoCache.get(asignadoId);
    const fotos = Array.isArray(prog?.fotos_cliente) ? prog.fotos_cliente : [];
    let slots = '';
    for (let i = 0; i < MAX_FOTOS_CLIENTE; i++) {
        const path = fotos[i];
        slots += path
            ? `<div class="foto-slot foto-slot--full" data-path="${escapeHTML(path)}"><img alt="" aria-hidden="true" data-foto-path="${escapeHTML(path)}"><button type="button" class="foto-slot__x" data-asignado-id="${escapeHTML(asignadoId)}" data-idx="${i}" aria-label="Quitar esta foto">✕</button></div>`
            : `<button type="button" class="foto-slot" data-asignado-id="${escapeHTML(asignadoId)}" aria-label="Añadir una foto">+</button>`;
    }
    const titulo = esMontaje ? 'Enséñanos cómo quedó' : 'Enséñanos cuál conseguiste';
    const pista = esMontaje
        ? 'Hasta 2 fotos, opcionales. Las ve solo tu adiestrador.'
        : 'Hasta 2 fotos, opcionales. Las ve solo tu adiestrador, para confirmarte que es la correcta.';
    return `
        <div class="fotoscli${_fotoEstado.get(String(asignadoId))?.tipo === 'subiendo' ? ' fotoscli--subiendo' : ''}" data-asignado-id="${escapeHTML(asignadoId)}">
            <p class="fotoscli__t">${titulo}</p>
            <div class="fotoscli__row">${slots}</div>
            ${estadoFotoHTML(asignadoId)}
            <p class="fotoscli__hint">${pista}</p>
        </div>`;
}

function _textoUsos(n) {
    const k = Number(n || 0);
    if (k === 0) return 'Sin usos esta semana';
    return k === 1 ? '1 uso esta semana' : `${k} usos esta semana`;
}

// Línea discreta bajo un ejercicio que además se usa en el momento.
function usoLineaHTML(asignadoId) {
    const prog = _progresoCache.get(asignadoId);
    const n = Number(prog?.count_usos_semana ?? 0);
    return `
        <div class="uso-linea" data-asignado-id="${escapeHTML(asignadoId)}">
            <span class="uso-linea__lbl">¿Recurriste a ello porque lo necesitaba?</span>
            <span class="uso-linea__n"${n > 0 ? '' : ' hidden'}>${escapeHTML(_textoUsos(n))}</span>
            <button type="button" class="uso-btn" data-asignado-id="${escapeHTML(asignadoId)}">+ Anotar uso</button>
        </div>`;
}

// Tarjeta de algo que SOLO se usa: sin huella, sin objetivo, sin puntitos.
function usoSoloHTML(asignadoId) {
    const prog = _progresoCache.get(asignadoId);
    const n = Number(prog?.count_usos_semana ?? 0);
    const ult = prog?.ultimo_uso ? textoUltimoUso(prog.ultimo_uso) : '';
    return `
        <div class="uso-solo" data-asignado-id="${escapeHTML(asignadoId)}">
            <button type="button" class="uso-grande" data-asignado-id="${escapeHTML(asignadoId)}">🤚 Lo acabo de usar</button>
            <div class="uso-solo__meta">
                <span class="uso-linea__n">${escapeHTML(_textoUsos(n))}</span>
                ${ult ? `<span>${escapeHTML(ult)}</span>` : ''}
            </div>
        </div>`;
}

function textoUltimoUso(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const dia = new Date(d); dia.setHours(0, 0, 0, 0);
    const dif = Math.round((hoy - dia) / 86400000);
    if (dif <= 0) return 'Última vez: hoy';
    if (dif === 1) return 'Última vez: ayer';
    if (dif < 7) return `Última vez: hace ${dif} días`;
    return `Última vez: ${d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`;
}

// Tira de acceso rápido: los recursos de uso del perro, a un toque, arriba
// de la lista. Si el perro no tiene ninguno, no se pinta nada.
function renderTiraUso() {
    const cont = document.getElementById('tira-uso');
    if (!cont) return;
    const items = [...(_progresoCache.values() || [])]
        .filter((r) => r.se_usa && r.categoria !== 'herramienta');
    if (items.length === 0) { cont.hidden = true; cont.innerHTML = ''; return; }
    const btns = items.map((r) => {
        const n = Number(r.count_usos_semana ?? 0);
        return `<button type="button" class="tira-uso__b" data-asignado-id="${escapeHTML(r.ejercicio_asignado_id)}">${escapeHTML(r.nombre || 'Recurso')}${n > 0 ? `<i>${n}</i>` : ''}</button>`;
    }).join('');
    cont.innerHTML = `<p class="tira-uso__t">¿Pasó algo ahora mismo?</p><div class="tira-uso__row">${btns}</div>`;
    cont.hidden = false;
}

// ── Acciones ───────────────────────────────────────────────

const _hechoEnCurso = new Set();

async function onCheckHecho(btn) {
    const asignadoId = btn.dataset.asignadoId;
    if (!asignadoId || _hechoEnCurso.has(asignadoId)) return;
    const prog = _progresoCache.get(asignadoId);
    // Si ya está hecha porque escribió la lista o subió la foto, desmarcarla
    // aquí no haría nada visible (la prueba sigue ahí) y el botón parecería
    // roto. Se lo decimos en vez de dejar un clic muerto.
    const _tipoT = prog?.tipo_tarea || null;
    if ((_tipoT === 'lista' || _tipoT === 'montaje')
        && prog?.estado_cliente !== 'hecho'
        && tareaUnaVezHecha(asignadoId, _tipoT, prog)) {
        toast(_tipoT === 'lista'
            ? 'Ya la tienes hecha: tu lista está guardada.'
            : 'Ya la tienes hecha: tu foto está guardada.', 'info', 2600);
        return;
    }
    const eraHecho = (prog?.estado_cliente === 'hecho');
    const nuevo = eraHecho ? null : 'hecho';
    _hechoEnCurso.add(asignadoId);
    // Optimista.
    btn.classList.toggle('hecho-btn--on', !eraHecho);
    btn.setAttribute('aria-pressed', !eraHecho ? 'true' : 'false');
    try {
        const { error } = await supabase
            .from('ejercicios_asignados')
            .update({ estado_cliente: nuevo,
                      estado_actualizado_en: nuevo ? new Date().toISOString() : null })
            .eq('id', asignadoId);
        if (error) throw error;
        if (prog) prog.estado_cliente = nuevo;
        const esLista = (prog?.tipo_tarea === 'lista');
        if (nuevo) {
            animarHuella(btn);
            mostrarConfirmHuella(btn, esLista ? '📋 ¡Lista enviada!' : '✅ ¡Hecho!', true);
        } else {
            toast('Lo hemos desmarcado.', 'info', 2000);
        }
    } catch (e) {
        console.error('[hecho] no se pudo guardar:', e);
        btn.classList.toggle('hecho-btn--on', eraHecho);
        btn.setAttribute('aria-pressed', eraHecho ? 'true' : 'false');
        toast('No hemos podido guardarlo. Inténtalo de nuevo.', 'error');
    } finally {
        _hechoEnCurso.delete(asignadoId);
    }
}

async function onTengoBtn(btn) {
    const caja = btn.closest('.tengo');
    const asignadoId = caja?.dataset.asignadoId;
    if (!asignadoId) return;
    const quiere = (btn.dataset.valor === 'tiene') ? 'tiene' : 'no';
    const prog = _progresoCache.get(asignadoId);
    const actual = prog?.estado_cliente ?? null;
    const nuevo = (quiere === 'tiene') ? 'tiene' : null;
    // Si ya estaba en ese estado y fue contestado, no reescribimos.
    if (nuevo === actual && !(quiere === 'no' && actual === null && !caja.dataset.contestado)) {
        // "Aún no" cuando nunca contestó sí debe marcarse visualmente.
        if (!(quiere === 'no' && actual === null)) return;
    }
    caja.querySelectorAll('.tengo__btn').forEach((b) => {
        const on = (b === btn);
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    caja.dataset.contestado = '1';
    try {
        const { error } = await supabase
            .from('ejercicios_asignados')
            .update({ estado_cliente: nuevo,
                      estado_actualizado_en: nuevo ? new Date().toISOString() : null })
            .eq('id', asignadoId);
        if (error) throw error;
        if (prog) prog.estado_cliente = nuevo;
        // Al decir que sí, aparecen los recuadros de foto (opcionales).
        const card = caja.closest('.rutina-card');
        const yaHayFotos = card?.querySelector('.fotoscli');
        if (nuevo === 'tiene' && !yaHayFotos) {
            caja.insertAdjacentHTML('afterend', fotosClienteHTML(asignadoId, false));
            pintarFotosCliente(card);
        } else if (nuevo !== 'tiene' && yaHayFotos) {
            yaHayFotos.remove();
        }
        toast(nuevo === 'tiene' ? '¡Genial! Queda anotado.' : 'Anotado, te la recordaremos.', 'info', 2200);
    } catch (e) {
        console.error('[herramienta] no se pudo guardar:', e);
        toast('No hemos podido guardarlo. Inténtalo de nuevo.', 'error');
    }
}

const _usoEnCurso = new Set();

// Un uso es un registro normal marcado con datos_registro.tipo = 'uso'.
// La RPC lo excluye del objetivo semanal a propósito.
async function registrarUso(asignadoId, btn) {
    const perroId = state.perroSeleccionadoId;
    if (!asignadoId || !perroId || _usoEnCurso.has(asignadoId)) return;
    _usoEnCurso.add(asignadoId);
    const textoOriginal = btn ? btn.textContent : '';
    if (btn) { btn.classList.add('uso--ok'); btn.textContent = '✓ Uso anotado'; }
    try {
        const practica_id = await obtenerOCrearPracticaHoy(perroId);
        const { error } = await supabase
            .from('registros_ejercicio')
            .insert({
                practica_id,
                ejercicio_asignado_id: asignadoId,
                datos_registro: { v: 2, tipo: 'uso' },
                tranquilidad: null,
                nota: null,
            });
        if (error) throw error;
        try { await cargarProgresoPerro(perroId); } catch (_e) {}
        actualizarUsoEnCard(asignadoId);
        renderTiraUso();
    } catch (e) {
        console.error('[uso] no se pudo registrar:', e);
        toast('No hemos podido anotar el uso. Inténtalo de nuevo.', 'error');
    } finally {
        setTimeout(() => {
            if (btn) { btn.classList.remove('uso--ok'); btn.textContent = textoOriginal; }
            _usoEnCurso.delete(asignadoId);
        }, _HUELLA_PAUSA_MS);
    }
}

function actualizarUsoEnCard(asignadoId) {
    const prog = _progresoCache.get(asignadoId);
    if (!prog) return;
    const sel = `[data-asignado-id="${CSS.escape(String(asignadoId))}"]`;
    document.querySelectorAll(`.uso-linea${sel} .uso-linea__n, .uso-solo${sel} .uso-linea__n`)
        .forEach((el) => {
            el.textContent = _textoUsos(prog.count_usos_semana);
            el.hidden = false;
        });
}

// ── Fotos del cliente (bucket privado fotos-cliente) ───────

const BUCKET_FOTOS = 'fotos-cliente';
const _fotoUrlCache = new Map();

async function urlFirmadaFoto(path) {
    if (_fotoUrlCache.has(path)) return _fotoUrlCache.get(path);
    const { data, error } = await supabase.storage.from(BUCKET_FOTOS).createSignedUrl(path, 3600);
    if (error || !data?.signedUrl) return null;
    _fotoUrlCache.set(path, data.signedUrl);
    return data.signedUrl;
}

// Rellena los <img> de las fotos ya subidas con su enlace firmado.
async function pintarFotosCliente(scope) {
    const raiz = scope || document;
    const imgs = raiz.querySelectorAll('img[data-foto-path]:not([src])');
    for (const img of imgs) {
        const url = await urlFirmadaFoto(img.dataset.fotoPath);
        if (url) img.src = url;
    }
}

let _fotoInput = null;
let _fotoAsignadoId = null;

function pedirFotoCliente(asignadoId) {
    _fotoAsignadoId = asignadoId;
    if (!_fotoInput) {
        _fotoInput = document.createElement('input');
        _fotoInput.type = 'file';
        _fotoInput.accept = 'image/jpeg,image/png,image/webp';
        _fotoInput.style.display = 'none';
        document.body.appendChild(_fotoInput);
        _fotoInput.addEventListener('change', () => {
            const f = _fotoInput.files && _fotoInput.files[0];
            _fotoInput.value = '';
            if (f && _fotoAsignadoId) subirFotoCliente(_fotoAsignadoId, f);
        });
    }
    _fotoInput.click();
}

// Las fotos de los móviles pesan más de lo que admite el almacén (5 MB).
// Si la foto entra, sube tal cual; si no, se achica aquí mismo y sube como JPG.
const FOTO_MAX_BYTES = 5 * 1024 * 1024;

async function ajustarFoto(file) {
    if (file.size <= FOTO_MAX_BYTES) return file;
    const url = URL.createObjectURL(file);
    try {
        const img = new Image();
        await new Promise((ok, mal) => { img.onload = ok; img.onerror = mal; img.src = url; });
        // El navegador ya respeta la orientación de la cámara al dibujar.
        for (const [lado, calidad] of [[3000, 0.9], [2560, 0.85], [2048, 0.82], [1600, 0.8]]) {
            const escala = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.naturalWidth * escala);
            canvas.height = Math.round(img.naturalHeight * escala);
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff';   // un PNG con transparencia no queda en negro
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', calidad));
            canvas.width = canvas.height = 0;   // libera memoria en el móvil
            if (blob && blob.size <= FOTO_MAX_BYTES) return new File([blob], 'foto.jpg', { type: 'image/jpeg' });
        }
        throw new Error('no se pudo reducir la foto');
    } finally {
        URL.revokeObjectURL(url);
    }
}

async function subirFotoCliente(asignadoId, file) {
    const extPorMime = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    if (!extPorMime[file.type]) { toast('Usa una foto JPG, PNG o WEBP.', 'error'); return; }
    const cliente_id = state.usuarioCliente?.cliente_id;
    if (!cliente_id) { toast('No hemos podido identificar tu cuenta. Recarga la app.', 'error'); return; }
    const prog = _progresoCache.get(asignadoId);
    const actuales = Array.isArray(prog?.fotos_cliente) ? prog.fotos_cliente.slice() : [];
    if (actuales.length >= MAX_FOTOS_CLIENTE) { toast('Ya has subido las dos fotos.', 'info'); return; }

    const clave = String(asignadoId);
    _fotoEstado.set(clave, { tipo: 'subiendo' });
    repintarFotosDeCard(asignadoId);
    let subida = null;   // queda en el almacén sin enlazar si falla el guardado
    try {
        const foto = await ajustarFoto(file);
        const path = `${cliente_id}/${crypto.randomUUID()}.${extPorMime[foto.type]}`;
        const { error: upErr } = await supabase.storage
            .from(BUCKET_FOTOS)
            .upload(path, foto, { contentType: foto.type, upsert: false });
        if (upErr) throw upErr;
        subida = path;
        const nuevas = actuales.concat([path]);
        const { data: filas, error } = await supabase
            .from('ejercicios_asignados')
            .update({ fotos_cliente: nuevas })
            .eq('id', asignadoId)
            .select('id');
        if (error) throw error;
        // Sin fila devuelta no se guardó nada, aunque no haya error.
        if (!filas?.length) throw new Error('la base no confirmó el guardado');
        if (prog) prog.fotos_cliente = nuevas;
        _fotoEstado.set(clave, { tipo: 'ok' });
        toast('Foto guardada ✓');
    } catch (e) {
        console.error('[foto] no se pudo subir:', e);
        if (subida) supabase.storage.from(BUCKET_FOTOS).remove([subida]).catch(() => {});
        _fotoEstado.set(clave, { tipo: 'error', file });
        toast('No se ha podido guardar la foto.', 'error');
    }
    repintarFotosDeCard(asignadoId);
}

async function quitarFotoCliente(asignadoId, idx) {
    const prog = _progresoCache.get(asignadoId);
    const actuales = Array.isArray(prog?.fotos_cliente) ? prog.fotos_cliente.slice() : [];
    const path = actuales[idx];
    if (!path) return;
    actuales.splice(idx, 1);
    try {
        const { error } = await supabase
            .from('ejercicios_asignados')
            .update({ fotos_cliente: actuales })
            .eq('id', asignadoId);
        if (error) throw error;
        if (prog) prog.fotos_cliente = actuales;
        // El objeto del bucket se borra en segundo plano; si falla no bloquea.
        supabase.storage.from(BUCKET_FOTOS).remove([path]).catch(() => {});
        _fotoUrlCache.delete(path);
        _fotoEstado.delete(String(asignadoId));
        repintarFotosDeCard(asignadoId);
    } catch (e) {
        console.error('[foto] no se pudo quitar:', e);
        toast('No hemos podido quitar la foto.', 'error');
    }
}

function repintarFotosDeCard(asignadoId) {
    const card = document.querySelector(`.rutina-card[data-asignado-id="${CSS.escape(String(asignadoId))}"]`);
    const caja = card?.querySelector('.fotoscli');
    if (!caja) return;
    const prog = _progresoCache.get(asignadoId);
    const esMontaje = (prog?.tipo_tarea === 'montaje');
    caja.outerHTML = fotosClienteHTML(asignadoId, esMontaje);
    pintarFotosCliente(card);
}

// ───────────────────────────────────────────────────────────
// Registro rápido con la huella (Fase 1 · registro lúdico)
// Un toque en la huella = INSERT en registros_ejercicio con los
// mismos campos que el modal cuando no se completa nada opcional.
// El modal de detalle/reporte completo queda intacto.
// ───────────────────────────────────────────────────────────

const HUELLA_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 12.8c-2.6 0-5.4 2.3-5.4 4.8 0 1.5 1.1 2.5 2.6 2.5 1 0 1.9-.5 2.8-.5s1.8.5 2.8.5c1.5 0 2.6-1 2.6-2.5 0-2.5-2.8-4.8-5.4-4.8zM6.1 8.3c-1.1.3-1.7 1.7-1.4 3 .3 1.3 1.5 2.2 2.6 1.9 1.1-.3 1.7-1.7 1.4-3-.3-1.3-1.5-2.2-2.6-1.9zm11.8 0c-1.1-.3-2.3.6-2.6 1.9-.3 1.3.3 2.7 1.4 3 1.1.3 2.3-.6 2.6-1.9.3-1.3-.3-2.7-1.4-3zM9.7 4c-1.2.2-2 1.6-1.8 3 .2 1.4 1.4 2.4 2.6 2.2 1.2-.2 2-1.6 1.8-3-.2-1.4-1.4-2.4-2.6-2.2zm4.6 0c-1.2-.2-2.4.8-2.6 2.2-.2 1.4.6 2.8 1.8 3 1.2.2 2.4-.8 2.6-2.2.2-1.4-.6-2.8-1.8-3z"/></svg>';

// Tope del día: el mismo en todos los sitios donde se apunta un entreno.
// Los usos no cuentan. Con datos leídos ayer, hoy todavía no hay nada hecho.
const TOPE_TXT = 'Por hoy ya está. Toca descansar.';
function topeHoy(row) {
    return !!(row && row.max_diario > 0 && _progresoDia === formatearFechaLocal(new Date())
              && Number(row.count_dia ?? 0) >= Number(row.max_diario));
}
// Justo antes de guardar se cuenta en la base: puede haber apuntado otra
// persona de la familia desde su móvil. Si no se puede leer, vale lo que hay.
async function topeHoyEnBase(asignadoId) {
    const row = _progresoCache.get(asignadoId);
    if (!row || !(row.max_diario > 0)) return false;
    try {
        const { data, error } = await supabase.from('registros_ejercicio')
            .select('id, datos_registro')
            .eq('ejercicio_asignado_id', asignadoId)
            .gte('registrado_en', inicioDiaLocalIso());
        if (error) throw error;
        return (data || []).filter((r) => r.datos_registro?.tipo !== 'uso').length >= Number(row.max_diario);
    } catch (e) { return topeHoy(row); }
}

function _ejercicioCumplido(row) {
    return !!(row && row.min_semanal != null
              && Number(row.count_semana ?? 0) >= row.min_semanal);
}

// "Hecho hoy" (y cuántas veces, si es más de una). Charly, 26/12.
function hechoHoyHTML(prog) {
    const n = Number(prog?.count_dia) || 0;
    return `<span class="hoy-ok"${n ? '' : ' hidden'}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><b>Hecho hoy${n > 1 ? ` · ${n} veces` : ''}</b></span>`;
}
function huellaBtnHTML(asignadoId, categoria) {
    const done = _ejercicioCumplido(_progresoCache.get(asignadoId));
    const cat = categoria || 'ejercicio';
    const etiqueta = (cat === 'cambio_rutina') ? 'Marcar como hecho' : 'Registrar entreno';
    return `<button type="button" class="huella-btn${done ? ' huella-btn--done' : ''}" data-asignado-id="${escapeHTML(asignadoId)}" data-cat="${escapeHTML(cat)}" aria-label="${etiqueta}">${HUELLA_SVG}</button>`;
}

// Puntos de la semana: uno por cada entreno del mínimo semanal; los que
// superan el mínimo se pintan en rojo. Sustituye al chip en ejercicios.
function renderDotsSemana(asignadoId) {
    const row = _progresoCache.get(asignadoId);
    if (!row || row.min_semanal == null || row.min_semanal <= 0) return '';
    const min = Math.min(Number(row.min_semanal), 14);
    const hechos = Number(row.count_semana ?? 0);
    let dots = '';
    for (let i = 0; i < min; i++) {
        dots += `<span class="rutina-dots__dot${i < hechos ? ' rutina-dots__dot--f' : ''}"></span>`;
    }
    const extras = Math.min(Math.max(hechos - min, 0), 7);
    for (let i = 0; i < extras; i++) dots += '<span class="rutina-dots__dot rutina-dots__dot--extra"></span>';
    // 19/09/2026 (Charly): cuando ya llego al minimo de la semana hay que
    // DECIRSELO, no solo cambiar el color. Refuerza al que cumple y le avisa
    // de que lo de mas es voluntario, que es lo que quita la sensacion de
    // deber infinito. Vive dentro de .rutina-dots a proposito: asi se
    // actualiza sola en cada toque via actualizarCardProgreso.
    const logro = _ejercicioCumplido(row)
        ? '<span class="rutina-dots__logro"><b>Objetivo de la semana cumplido.</b> Buen trabajo: a partir de aqu\u00ed es opcional.</span>'
        : '';
    return `<div class="rutina-dots" aria-label="${hechos} de ${row.min_semanal} esta semana">${dots}${logro}</div>`;
}

// Refresca en su sitio los puntos y el estado de la huella de UNA card,
// sin re-render de la lista (así la animación no se corta).
function actualizarCardProgreso(asignadoId) {
    const card = document.querySelector(
        `.rutina-card[data-asignado-id="${CSS.escape(String(asignadoId))}"]`);
    if (!card) return;
    const dotsEl = card.querySelector('.rutina-dots');
    const nuevo = renderDotsSemana(asignadoId);
    if (dotsEl && nuevo) dotsEl.outerHTML = nuevo;
    else if (!dotsEl && nuevo) card.insertAdjacentHTML('beforeend', nuevo);
    { const ok = card.querySelector('.hoy-ok'); if (ok) ok.outerHTML = hechoHoyHTML(_progresoCache.get(asignadoId)); }
    const btn = card.querySelector('.huella-btn');
    if (btn) btn.classList.toggle('huella-btn--done', _ejercicioCumplido(_progresoCache.get(asignadoId)));
}

// Huella estampada + mini-explosión de huellitas (se apaga con
// prefers-reduced-motion).
// ── Feedback visible del toque (pedido de Charly, 01/09/2026) ──
//   · Cartel fijo "¡Entreno registrado!" en CADA toque, para que el cliente
//     nunca quede pulsando sin saber si quedó.
//   · Celebración solo en el hito real: cuando completa el objetivo semanal
//     de ese ejercicio (pasa de "debajo" a "en zona").
//   · Pausa con relleno: corta el toqueteo en ráfaga.
//   El estallido de huellitas (animarHuella) se mantiene igual.
const _HUELLA_PAUSA_MS = 4000;
const _huellaPausa = new Set();

function mostrarConfirmHuella(btn, texto, esLogro) {
    if (!btn) return;
    const el = document.createElement('span');
    el.className = 'huella-confirm' + (esLogro ? ' huella-confirm--logro' : '');
    el.textContent = texto;
    btn.appendChild(el);
    setTimeout(() => { el.remove(); }, 2100);
}

function pausarHuella(btn, asignadoId) {
    _huellaPausa.add(asignadoId);
    if (btn) {
        btn.classList.add('huella-btn--pausa');
        btn.disabled = true;
    }
    setTimeout(() => {
        _huellaPausa.delete(asignadoId);
        if (btn) {
            btn.classList.remove('huella-btn--pausa');
            btn.disabled = false;
        }
    }, _HUELLA_PAUSA_MS);
}

function animarHuella(btn) {
    btn.classList.remove('huella-btn--pop');
    void btn.offsetWidth;
    btn.classList.add('huella-btn--pop');
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (let i = 0; i < 6; i++) {
        const s = document.createElement('span');
        s.className = 'huella-burst';
        s.innerHTML = HUELLA_SVG;
        const ang = Math.random() * 2 * Math.PI;
        const dist = 40 + Math.random() * 28;
        s.style.setProperty('--dx', `${Math.round(Math.cos(ang) * dist)}px`);
        s.style.setProperty('--dy', `${Math.round(Math.sin(ang) * dist)}px`);
        btn.appendChild(s);
        setTimeout(() => s.remove(), 700);
    }
}

const _huellaEnCurso = new Set();  // anti doble-toque por ejercicio
let _rapidoRegistroId = null;      // último registro creado con la huella
let _rapidoAsignadoId = null;
let _rapidoTranquilidad = null;

async function registrarEntrenoRapido(btn) {
    const asignadoId = btn.dataset.asignadoId;
    const perroId = state.perroSeleccionadoId;
    if (!asignadoId || !perroId || _huellaEnCurso.has(asignadoId)
        || _huellaPausa.has(asignadoId)) return;
    if (topeHoy(_progresoCache.get(asignadoId))) { toast(TOPE_TXT, 'info', 3000); return; }
    _huellaEnCurso.add(asignadoId);
    try {
        if (await topeHoyEnBase(asignadoId)) {
            toast(TOPE_TXT, 'info', 3000);
            try { await cargarProgresoPerro(perroId); actualizarCardProgreso(asignadoId); } catch (_e) {}
            return;
        }
        animarHuella(btn);
        const practica_id = await obtenerOCrearPracticaHoy(perroId);
        // En una escalera dejamos anotado en qué peldaño se hizo: sin eso, el
        // histórico no dice nada el día que se quiera revisar un paso concreto.
        const esc = _escaleraCache.get(asignadoId);
        const datos = { v: 2 };
        if (esc && esc.paso_actual) {
            datos.paso_id = esc.paso_actual.id;
            datos.paso = esc.paso_actual.orden;
        }
        const { data, error } = await supabase
            .from('registros_ejercicio')
            .insert({
                practica_id,
                ejercicio_asignado_id: asignadoId,
                datos_registro: datos,
                tranquilidad: null,
                nota: null,
            })
            .select('id')
            .single();
        if (error) throw error;
        _rapidoRegistroId = data.id;
        _rapidoAsignadoId = asignadoId;

        // Si la semana YA estaba hecha antes de este toque, el cartel lo dice:
        // no es lo mismo cumplir que sumar de mas.
        const cumplidoAntes = _ejercicioCumplido(_progresoCache.get(asignadoId));
        try { await cargarProgresoPerro(perroId); } catch (e) {
            console.error('[huella] no se pudo refrescar progreso:', e);
        }
        const row = _progresoCache.get(asignadoId);

        // El podio cambia con cada entreno nuevo: se tira la cache.
        _podioCache.clear();
        _regsAnio.push({ id: data.id, ejercicio_asignado_id: asignadoId,
                         registrado_en: new Date().toISOString() });
        actualizarCardProgreso(asignadoId);
        if (_escaleraCache.has(asignadoId)) { refrescarEscalera(asignadoId); }
        renderAnilloSemana();
        // La semana va de lunes a domingo, igual que los puntos de la tarjeta.
        const logroSemana = !cumplidoAntes && _ejercicioCumplido(row);
        if (logroSemana) {
            marcarPulsoLogro(asignadoId);
        }
        // Cartel siempre visible en el toque + celebración solo en el hito.
        // Un cambio de rutina no se "entrena" (rellenar un kong, esparcir la
        // comida): para esos el cartel dice "¡Hecho!".
        const esCambio = (btn.dataset.cat === 'cambio_rutina');
        mostrarConfirmHuella(
            btn,
            logroSemana ? '\u{1F389} \u00a1Objetivo de la semana cumplido!'
                        : (esCambio ? '\u{1F43E} \u00a1Hecho!'
                                    : (cumplidoAntes
                                        ? '\u{1F43E} \u00a1Registrado! La semana ya estaba hecha.'
                                        : '\u{1F43E} \u00a1Entreno registrado!')),
            logroSemana);
        pausarHuella(btn, asignadoId);

        const c = row ? Number(row.count_semana ?? 0) : null;
        const m = (row && row.min_semanal != null) ? row.min_semanal : null;
        const detalle = (c != null && m != null) ? ` · ${c}/${m} esta semana` : '';
        toastDeshacer(`${esCambio ? 'Hecho' : 'Entreno registrado'}${detalle}`,
                      _rapidoRegistroId, asignadoId);
        // Hoja opcional de estado emocional, cuando el toast ya se leyó.
        const idSheet = _rapidoRegistroId;
        setTimeout(() => { if (_rapidoRegistroId === idSheet) abrirRapidoSheet(); }, 900);
    } catch (e) {
        console.error('[huella] error registrando:', e);
        toast('No hemos podido registrar el entreno. Inténtalo de nuevo.', 'error');
    } finally {
        _huellaEnCurso.delete(asignadoId);
    }
}

// Toast con acción "Deshacer" (reutiliza #toast; la política RLS permite
// borrar registros propios de menos de 10 minutos).
function toastDeshacer(msg, registroId, asignadoId) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.classList.remove('toast--error');
    el.classList.add('toast--info');
    el.innerHTML = `${escapeHTML(msg)}<button type="button" class="toast__accion" id="toast-deshacer">Deshacer</button>`;
    el.removeAttribute('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.setAttribute('hidden', ''); el.textContent = ''; }, 4200);
    document.getElementById('toast-deshacer')?.addEventListener('click', () => {
        deshacerEntrenoRapido(registroId, asignadoId);
    }, { once: true });
}

async function deshacerEntrenoRapido(registroId, asignadoId) {
    if (!registroId) return;
    if (_rapidoRegistroId === registroId) { _rapidoRegistroId = null; cerrarRapidoSheet(); }
    try {
        const { error } = await supabase
            .from('registros_ejercicio')
            .delete()
            .eq('id', registroId);
        if (error) throw error;
        _podioCache.clear();
        _regsAnio = _regsAnio.filter((r) => r.id !== registroId);
        try { await cargarProgresoPerro(state.perroSeleccionadoId); } catch (e) { /* no bloquea */ }
        actualizarCardProgreso(asignadoId);
        renderAnilloSemana();
        toast('Entreno eliminado');
    } catch (e) {
        console.error('[huella] no se pudo deshacer:', e);
        toast('No hemos podido deshacerlo. Escríbenos por Mensajes y lo quitamos.', 'error', 4000);
    }
}

// Hoja opcional post-registro: solo el estado emocional (1-5). Guardar hace
// UPDATE del registro recién creado; Omitir no escribe nada.
function abrirRapidoSheet() {
    const scrim = document.getElementById('rapido-sheet-scrim');
    const sheet = document.getElementById('rapido-sheet');
    if (!scrim || !sheet || !_rapidoRegistroId) return;

    // En una escalera esta respuesta no es decorativa: es la que decide si el
    // perro está listo para el peldaño siguiente. Por eso el texto lo dice.
    const esc = _escaleraCache.get(_rapidoAsignadoId);
    const tit = document.getElementById('rapido-sheet-title');
    const sub = sheet.querySelector('.rapido-sheet__sub');
    if (esc && esc.paso_actual) {
        if (tit) tit.textContent = '¿Cómo lo ha llevado?';
        if (sub) sub.textContent = 'Con este paso. De ahí sale cuándo pasar al siguiente.';
    } else {
        if (tit) tit.textContent = '¿Cómo ha estado tu perro?';
        if (sub) sub.textContent = 'Opcional — toca una cara y listo.';
    }

    _rapidoTranquilidad = null;
    sheet.querySelectorAll('.reporte-pill').forEach((p) => {
        p.classList.remove('is-active');
        p.setAttribute('aria-checked', 'false');
    });
    scrim.hidden = false;
    sheet.hidden = false;
    requestAnimationFrame(() => {
        scrim.classList.add('is-open');
        sheet.classList.add('is-open');
    });
}

function cerrarRapidoSheet() {
    const scrim = document.getElementById('rapido-sheet-scrim');
    const sheet = document.getElementById('rapido-sheet');
    if (!scrim || !sheet || sheet.hidden) return;
    scrim.classList.remove('is-open');
    sheet.classList.remove('is-open');
    setTimeout(() => { scrim.hidden = true; sheet.hidden = true; }, 260);
}

async function rapidoSheetGuardar() {
    const id = _rapidoRegistroId;
    const asignadoId = _rapidoAsignadoId;
    const trq = _rapidoTranquilidad;
    _rapidoRegistroId = null;
    cerrarRapidoSheet();
    if (!id || trq == null) return;
    try {
        const { error } = await supabase
            .from('registros_ejercicio')
            .update({ tranquilidad: trq })
            .eq('id', id);
        if (error) throw error;
        toast('Guardado');
        // La valoración cambia la racha de días tranquilos: hay que repintar
        // la escalera para que aparezca (o desaparezca) la sugerencia.
        if (_escaleraCache.has(asignadoId)) refrescarEscalera(asignadoId);
        // El aviso de tranquilidad baja, igual que en el modal completo.
        if (trq <= 2) {
            const nombrePerro = state.perros.find((p) => p.id === state.perroSeleccionadoId)?.nombre || 'tu perro';
            const fila = (state.rutinaFilas || []).find((r) => r.id === asignadoId);
            mostrarAvisoTranquilidadBaja(nombrePerro, fila?.ejercicios?.nombre || '');
        }
    } catch (e) {
        console.error('[huella] no se pudo guardar el estado:', e);
        toast('No hemos podido guardarlo. Puedes añadirlo desde la ficha del ejercicio.', 'error', 4000);
    }
}

function bindRapidoSheet() {
    const sheet = document.getElementById('rapido-sheet');
    if (!sheet) return;
    sheet.querySelectorAll('.reporte-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
            const valor = Number(btn.dataset.valor);
            _rapidoTranquilidad = valor;
            sheet.querySelectorAll('.reporte-pill').forEach((p) => {
                const activa = Number(p.dataset.valor) === valor;
                p.classList.toggle('is-active', activa);
                p.setAttribute('aria-checked', activa ? 'true' : 'false');
            });
            // 19/09/2026: UN SOLO TOQUE. Antes hacia falta tocar la cara y
            // ademas "Guardar", con un "Omitir" al lado: mas de la mitad de los
            // entrenos se quedaban sin cara (46% desde el 31/08). La cara
            // guarda y cierra; el boton Guardar queda oculto.
            rapidoSheetGuardar();
        });
    });
    document.getElementById('rapido-sheet-guardar')?.addEventListener('click', rapidoSheetGuardar);
    document.getElementById('rapido-sheet-omitir')?.addEventListener('click', () => {
        _rapidoRegistroId = null;
        cerrarRapidoSheet();
    });
    document.getElementById('rapido-sheet-scrim')?.addEventListener('click', () => {
        _rapidoRegistroId = null;
        cerrarRapidoSheet();
    });
}

// ───────────────────────────────────────────────────────────
// Pestaña de stats ("Mi progreso") — 02/11/2026.
//
// Sustituye a las dos islas. Cuatro círculos comparables en la misma
// pantalla, en el orden de la cadena real:
//   1. lo que estáis trabajando  → asignados activos por categoría
//   2. cuánto entrenáis          → registros vs mínimo semanal
//   3. seguimiento de conductas  → verde / ámbar / rojo
//   4. bienestar y felicidad     → el test de la isla
// Arriba de todo, la fase de cada protocolo.
//
// Los donuts son SVG puro: un círculo de r=15.915 mide 100 de
// circunferencia, así que el stroke-dasharray ES el porcentaje. Sin
// librería de gráficos: no pesa nada y hereda el tema solo.
//
// Periodos: esta semana (lunes a domingo) / 4 semanas / 52 semanas. Todo se calcula en el front
// desde _regsAnio (un año de registros, ya cargado con la rutina), así
// que cambiar de periodo no dispara ninguna consulta.
// ───────────────────────────────────────────────────────────

let _statsPeriodo = '7d';
let _semanaCompleta = false;
let _regsAnio = [];               // registros_ejercicio del último año del perro seleccionado
let _asignadosTodos = [];   // todos los ejercicios del perro, también los retirados
let _condCache = null;            // { segs:[{id,nombre}], regs:[{seguimiento_id,fecha,color}] }
let _bienCache = null;            // evaluaciones del test de bienestar, la más nueva primero

const _ST_DIAS   = { '7d': 7, mes: 28, ano: 364 };
const _ST_TITULO = { '7d': 'ESTA SEMANA', mes: 'ÚLTIMAS 4 SEMANAS', ano: 'ÚLTIMO AÑO' };

const _ST_CAT = {
    ejercicio:     { lb: 'Ejercicios',        tk: '--st-1' },
    cambio_rutina: { lb: 'Cambios de rutina', tk: '--st-2' },
    herramienta:   { lb: 'Herramientas',      tk: '--st-3' },
    tarea:         { lb: 'Tareas',            tk: '--st-4' },
};

// Lee un token del tema desde el panel, así el mismo gráfico sirve en
// claro y en oscuro sin duplicar paletas en el JS.
function stColor(token, fallback) {
    const el = document.getElementById('progreso-vista');
    if (!el) return fallback || '#6B7A3A';
    const v = getComputedStyle(el).getPropertyValue(token).trim();
    return v || fallback || '#6B7A3A';
}

// Días de calendario, hoy incluido: así cuadra con las barras de días y con
// lo que cuenta cualquiera a mano.
function inicioUltimosDias(n) {
    const h = new Date();
    return new Date(h.getFullYear(), h.getMonth(), h.getDate() - (n - 1)).getTime();
}
function stDesdeMs() {
    return _statsPeriodo === '7d' ? lunesDe() : inicioUltimosDias(_ST_DIAS[_statsPeriodo] || 7);
}

// Lo que cuenta para las estadísticas: la rutina activa con su mínimo. Los
// retirados van detrás, solo por si son el paso anterior de uno activo.
function asignadosParaContar() {
    const activos = (state.rutinaFilas || []).map((f) => ({
        id: f.id, nombre: f.ejercicios?.nombre, categoria: f.ejercicios?.categoria || 'ejercicio',
        min_semanal: _progresoCache.get(f.id)?.min_semanal, asignado_en: f.asignado_en, progresa_de: f.progresa_de,
    }));
    return activos.concat(_asignadosTodos.filter((a) => a.activo === false));
}
// La rutina de hoy: sin los pasos que ya tienen uno siguiente.
function rutinaVigente() {
    const sup = pasosSuperados(state.rutinaFilas);
    return (state.rutinaFilas || []).filter((f) => !sup.has(f.id));
}

// segs = [{ v, color }]. Devuelve el SVG del donut (sin el número del centro).
function stDonutSVG(segs, grosor) {
    const total = segs.reduce((a, s) => a + s.v, 0);
    const w = grosor || 5.2;
    const pista = stColor('--st-pista', 'rgba(26,26,26,.13)');
    if (total <= 0) {
        return `<svg viewBox="0 0 42 42" aria-hidden="true"><circle cx="21" cy="21" r="15.915" fill="none" stroke="${pista}" stroke-width="${w}"></circle></svg>`;
    }
    let acc = 0;
    const arcos = segs.filter((s) => s.v > 0).map((s) => {
        const pct = s.v * 100 / total;
        const off = 100 - acc;
        acc += pct;
        return `<circle class="st-donut__arc" cx="21" cy="21" r="15.915" fill="none" stroke="${s.color}" stroke-width="${w}" stroke-dasharray="${pct.toFixed(2)} ${(100 - pct).toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}"></circle>`;
    }).join('');
    return `<svg viewBox="0 0 42 42" aria-hidden="true"><circle cx="21" cy="21" r="15.915" fill="none" stroke="${pista}" stroke-width="${w}"></circle>${arcos}</svg>`;
}

function stDonut(segs, numero, etiqueta) {
    return `<div class="st-donut">${stDonutSVG(segs)}
        <div class="st-donut__mid"><span class="st-donut__n">${escapeHTML(String(numero))}</span><span class="st-donut__lb">${escapeHTML(etiqueta)}</span></div>
    </div>`;
}

// Filas de desglose bajo el donut: punto de color, etiqueta, número y %.
function stFilas(items, total) {
    return `<div class="st-desg">${items.map((it) => `
        <div class="st-row"><span class="st-row__dot" style="background:${it.color}"></span>
        <span class="st-row__lb">${escapeHTML(it.lb)}</span>
        <span class="st-row__n">${it.n}</span>
        <span class="st-row__p">${total > 0 ? (it.n * 100 / total).toFixed(1) : '0.0'}%</span></div>`).join('')}</div>`;
}

function stVacio(texto) {
    return `<p class="st-vacio">${escapeHTML(texto)}</p>`;
}

// ── 0 · fase de cada protocolo ─────────────────────────────
// Regla acordada con Charly (02/11/2026): por TERCIOS de las clases del
// protocolo. Educación (8 clases) → 1-2 preparatoria, 3-5 abordaje, 6-8
// final. Conducta (12) → 1-4, 5-8, 9-12. Sin clases, "sin empezar".
// Si Charly marcó la fase a mano en el admin (grupos_fase), manda la suya.
//
// Ojo: las citas se guardan por cliente, no por perro, así que en un
// cliente con dos perros los dos cuentan las mismas clases. La marca
// manual es lo que corrige esos casos.
function metaClasesProtocolo(perro, slug) {
    if (perro?.clases_meta != null && perro.clases_meta > 0) return perro.clases_meta;
    return _CLASES_PROTOCOLO[slug] ?? _CLASES_DEFAULT;
}

function faseDesdeClases(hechas, meta) {
    if (!hechas || !meta || meta <= 0) return null;
    const tercio = Math.min(Math.ceil((hechas * 3) / meta), 3);
    return ['preparatoria', 'abordaje', 'final_mantenimiento'][tercio - 1];
}

function stFases(perro) {
    const card = document.getElementById('st-card-fases');
    const cont = document.getElementById('st-fases');
    const sub  = document.getElementById('st-fases-sub');
    if (!card || !cont) return;

    const protos = [];
    if (perro?.protocolo_principal) protos.push({ slug: perro.protocolo_principal, rol: 'Principal' });
    (perro?.protocolos_complementarios || []).forEach((s) => {
        if (s && !protos.some((p) => p.slug === s)) protos.push({ slug: s, rol: 'Complementario' });
    });
    if (protos.length === 0) { card.hidden = true; cont.innerHTML = ''; return; }

    const hechas = (state.citas || []).filter((c) => c.estado === 'realizada').length;
    card.hidden = false;
    if (sub) {
        sub.textContent = hechas === 1
            ? '1 clase hecha. Cada protocolo avanza a su ritmo.'
            : `${hechas} clases hechas. Cada protocolo avanza a su ritmo.`;
    }

    cont.innerHTML = protos.map((p) => {
        const meta  = metaClasesProtocolo(perro, p.slug);
        const clave = _gruposFase[p.slug] || faseDesdeClases(hechas, meta);
        const f     = _FASES[clave];
        let dots = '';
        for (let i = 0; i < 3; i++) dots += `<i class="${(f && i < f.dots) ? 'on' : ''}"></i>`;
        const color = f ? f.color : 'var(--c-text-3)';
        return `<div class="st-fase" style="--fase-color:${color}">
            <span class="st-fase__pr">${escapeHTML(PROTOCOLOS_LABEL[p.slug] || p.slug)}<span class="st-fase__rol">${p.rol}</span></span>
            <span class="st-fase__cl">${Math.min(hechas, meta)} de ${meta} clases</span>
            <span class="st-fase__lb"><span class="st-fase__dots">${dots}</span>${escapeHTML(f ? f.label : 'Sin empezar')}</span>
        </div>`;
    }).join('');
}

// ── 1 · lo que estáis trabajando ───────────────────────────
// No depende del periodo: es la foto de lo que el perro tiene hoy.
function stRutina(perro) {
    const cuerpo = document.getElementById('st-rutina-cuerpo');
    const sub    = document.getElementById('st-rutina-sub');
    const tile   = document.getElementById('st-t-rutina');
    if (!cuerpo) return;

    const filas = rutinaVigente();
    const cuenta = {};
    filas.forEach((f) => {
        const cat = f.ejercicios?.categoria || 'ejercicio';
        cuenta[cat] = (cuenta[cat] || 0) + 1;
    });
    const total = filas.length;
    if (tile) tile.textContent = String(total);

    if (total === 0) {
        if (sub) sub.textContent = '';
        cuerpo.innerHTML = stVacio('Todavía no hay nada activo en la rutina.');
        return;
    }

    const nombre = perro?.nombre || 'tu perro';
    const conObjetivo = filas.filter((f) => _progresoCache.get(f.id)?.min_semanal > 0).length;
    if (sub) {
        sub.textContent = conObjetivo > 0
            ? `${total} cosas activas en la rutina de ${nombre}. ${conObjetivo} con objetivo semanal.`
            : `${total} cosas activas en la rutina de ${nombre}.`;
    }

    const items = Object.keys(_ST_CAT)
        .filter((cat) => (cuenta[cat] || 0) > 0)
        .map((cat) => ({ lb: _ST_CAT[cat].lb, n: cuenta[cat], color: stColor(_ST_CAT[cat].tk) }));
    cuerpo.innerHTML = stDonut(items.map((i) => ({ v: i.n, color: i.color })), total, 'activas')
        + stFilas(items, total);
}

// ── 2 · cuánto entrenáis ───────────────────────────────────
// En la semana, lo mismo que los círculos: lo hecho desde el lunes sobre el
// mínimo entero. En el mes y el año, lo explica calcularCumplimiento().
function stEntreno() {
    window.PdliCharla?.progreso();   // cambios de rutina, en su propia tarjeta
    const cuerpo = document.getElementById('st-entreno-cuerpo');
    const sub    = document.getElementById('st-entreno-sub');
    const tile   = document.getElementById('st-t-cumple');
    if (!cuerpo) return;

    const esSemana = _statsPeriodo === '7d';
    const { filas, hecho, pedido, extra, pct } = calcularCumplimiento(asignadosParaContar(), _regsAnio,
        esSemana ? { semana: true } : { desdeMs: stDesdeMs(), dias: _ST_DIAS[_statsPeriodo] });
    filas.sort((a, b) => (a.hecho / a.objetivo) - (b.hecho / b.objetivo));

    if (filas.length === 0) {
        if (tile) tile.textContent = '—';
        if (sub) sub.textContent = '';
        cuerpo.innerHTML = stVacio('Todavía no hay ejercicios con objetivo semanal.');
        _semanaCompleta = false;
        return;
    }

    if (tile) tile.textContent = `${pct}%`;
    if (esSemana) _semanaCompleta = (pct >= 100);
    if (sub) {
        const ej = (n) => (n === 1 ? 'ejercicio' : 'ejercicios');
        if (esSemana) {
            const quedan = 7 - (new Date().getDay() + 6) % 7;   // contando hoy
            const reciente = pct < 100 && rutinaVigente().some((f) =>
                _progresoCache.get(f.id)?.min_semanal > 0 && new Date(f.asignado_en).getTime() >= lunesDe() + 86400000);
            sub.textContent = `Esta semana lleváis ${hecho} de ${pedido} ${ej(pedido)}.`
                + (extra ? ` Y ${extra} más de lo pedido.` : '')
                + (pct >= 100 ? '' : quedan === 1 ? ' Queda hoy.' : ` Quedan ${quedan} días, contando hoy.`)
                + (reciente ? ' Hay ejercicios puestos a mitad de semana: es normal no llegar a todo.' : '');
        } else {
            sub.textContent = (_statsPeriodo === 'ano' ? 'En el último año' : 'En las últimas 4 semanas')
                + ` hicisteis ${hecho} de los ${pedido} ${ej(pedido)} que tocaban.`
                + ' Cada uno cuenta desde que se puso.';
        }
    }

    const verde = stColor('--st-verde');
    const ambar = stColor('--st-ambar');
    const rojo  = stColor('--st-rojo');

    const objHTML = `<div class="st-obj">${filas.map((f) => {
        const w = Math.min(100, (f.hecho * 100) / f.objetivo);
        // Con la semana en curso no hay rojo: todavía están a tiempo.
        const cl = w >= 100 ? 'ok' : (w >= 60 || esSemana ? 'medio' : 'bajo');
        const col = cl === 'ok' ? verde : (cl === 'medio' ? ambar : rojo);
        return `<div class="st-o"><span class="st-o__nm">${escapeHTML(f.nombre)}</span>
            <span class="st-o__ct st-o__ct--${cl}">${f.hecho}/${f.objetivo}</span>
            <span class="st-o__bar"><i style="width:${w.toFixed(1)}%;background:${col}"></i></span></div>`;
    }).join('')}</div>`;

    cuerpo.innerHTML = stDonut(
        [{ v: hecho, color: verde }, { v: Math.max(0, pedido - hecho), color: stColor('--st-pista') }],
        `${pct}%`, 'del objetivo'
    ) + objHTML + stConstancia();
}

// Barras de días con entreno: por día en la semana, por semana en el mes,
// por mes en el año. Es el contexto que le falta al porcentaje.
function stConstancia() {
    const ahora = new Date();
    // Días por su fecha, no restando 24 horas: con el cambio de hora se perdían.
    const hace = (n) => new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - n);
    const diasConEntreno = new Set();
    _regsAnio.forEach((r) => {
        const t = new Date(r.registrado_en);
        if (Number.isFinite(t.getTime())) diasConEntreno.add(formatearFechaLocal(t));
    });
    const hubo = (d) => diasConEntreno.has(formatearFechaLocal(d));
    const hoySem = (ahora.getDay() + 6) % 7;   // 0 = lunes

    let titulo = '';
    const barras = [];
    if (_statsPeriodo === '7d') {
        titulo = 'Días con entreno esta semana';
        ['L', 'M', 'X', 'J', 'V', 'S', 'D'].forEach((x, i) => {
            const n = hoySem - i;   // negativo: ese día no ha llegado
            barras.push({ x, v: n < 0 ? null : (hubo(hace(n)) ? 1 : 0) });
        });
        return stBarras(titulo, barras, 1);
    }
    if (_statsPeriodo === 'mes') {
        titulo = 'Días con entreno, últimas 8 semanas';
        for (let s = 7; s >= 0; s--) {
            let n = 0;
            for (let k = 0; k < 7; k++) if (hubo(hace(s * 7 + hoySem - k))) n++;
            barras.push({ x: String(hace(s * 7 + hoySem).getDate()), v: n });   // el lunes de cada semana
        }
        return stBarras(titulo, barras, 7);
    }
    titulo = 'Días con entreno, por mes';
    const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    for (let i = 11; i >= 0; i--) {
        const d = new Date(ahora.getFullYear(), ahora.getMonth() - i, 1);
        const mes = formatearFechaLocal(d).slice(0, 7);
        const n = [...diasConEntreno].filter((f) => f.startsWith(mes)).length;
        barras.push({ x: MES[d.getMonth()], v: n });
    }
    return stBarras(titulo, barras, 31);
}

function stBarras(titulo, barras, max) {
    const cols = `repeat(${barras.length},1fr)`;
    const tope = Math.max(max, ...barras.map((b) => b.v)) || 1;
    return `<div class="st-sem"><span class="st-sem__t">${escapeHTML(titulo)}</span>
        <div class="st-sem__bb" style="grid-template-columns:${cols}">${barras.map((b) => `
            <div class="st-b"><em>${b.v ?? ''}</em><i style="height:${((b.v * 100) / tope).toFixed(1)}%;background:${b.v > 0 ? 'var(--st-1)' : 'var(--st-pista)'}"></i></div>`).join('')}</div>
        <div class="st-sem__xx" style="grid-template-columns:${cols}">${barras.map((b) => `<span>${escapeHTML(b.x)}</span>`).join('')}</div>
    </div>`;
}

// ── 3 · seguimiento de conductas ───────────────────────────
function stConductas() {
    const cuerpo = document.getElementById('st-conductas-cuerpo');
    const sub    = document.getElementById('st-conductas-sub');
    const tile   = document.getElementById('st-t-verde');
    const tileU  = document.getElementById('st-t-verde-u');
    if (!cuerpo) return;

    if (!_condCache || _condCache.segs.length === 0) {
        if (tile) tile.textContent = '—';
        if (tileU) tileU.textContent = 'en verde';
        if (sub) sub.textContent = '';
        cuerpo.innerHTML = stVacio('Todavía no hay conductas en seguimiento.');
        return;
    }

    const desde = new Date(stDesdeMs());
    const corte = `${desde.getFullYear()}-${String(desde.getMonth() + 1).padStart(2, '0')}-${String(desde.getDate()).padStart(2, '0')}`;
    const regs = _condCache.regs.filter((r) => String(r.fecha) >= corte);

    const tot = { verde: 0, amarillo: 0, rojo: 0 };
    const porSeg = new Map();
    regs.forEach((r) => {
        if (tot[r.color] === undefined) return;
        tot[r.color]++;
        if (!porSeg.has(r.seguimiento_id)) porSeg.set(r.seguimiento_id, { verde: 0, amarillo: 0, rojo: 0 });
        porSeg.get(r.seguimiento_id)[r.color]++;
    });
    const total = tot.verde + tot.amarillo + tot.rojo;

    if (total === 0) {
        if (tile) tile.textContent = '—';
        if (tileU) tileU.textContent = 'sin apuntes';
        if (sub) sub.textContent = '';
        const n = _condCache.segs.length;
        cuerpo.innerHTML = stVacio(n === 1
            ? 'Hay una conducta en seguimiento, pero no hay apuntes en este periodo.'
            : `Hay ${n} conductas en seguimiento, pero no hay apuntes en este periodo.`);
        return;
    }

    if (tile) tile.textContent = `${Math.round((tot.verde * 100) / total)}%`;
    if (tileU) tileU.textContent = `verde de ${total}`;
    const nSeg = porSeg.size;
    if (sub) {
        sub.textContent = `${total} ${total === 1 ? 'día apuntado' : 'días apuntados'} en ${nSeg} ${nSeg === 1 ? 'conducta' : 'conductas'}.`
            + (total < 8 ? ' Son pocos todavía para sacar conclusiones.' : '');
    }

    const cv = stColor('--st-verde'), ca = stColor('--st-ambar'), cr = stColor('--st-rojo');
    const lista = _condCache.segs
        .filter((s) => porSeg.has(s.id))
        .map((s) => ({ nombre: s.nombre, ...porSeg.get(s.id) }))
        .map((s) => ({ ...s, t: s.verde + s.amarillo + s.rojo }))
        .sort((a, b) => b.t - a.t);

    cuerpo.innerHTML = stDonut(
        [{ v: tot.verde, color: cv }, { v: tot.amarillo, color: ca }, { v: tot.rojo, color: cr }],
        total, total === 1 ? 'día apuntado' : 'días apuntados'
    ) + stFilas([
        { lb: 'Verde — bien',     n: tot.verde,     color: cv },
        { lb: 'Ámbar — regular',  n: tot.amarillo,  color: ca },
        { lb: 'Rojo — mal',       n: tot.rojo,      color: cr },
    ], total) + `<div class="st-cond">${lista.map((s) => `
        <div class="st-c"><div class="st-c__nm"><span>${escapeHTML(s.nombre)}</span><b>${s.t} ${s.t === 1 ? 'día' : 'días'}</b></div>
        <div class="st-c__st">
            <i style="width:${(s.verde * 100 / s.t).toFixed(1)}%;background:${cv}"></i>
            <i style="width:${(s.amarillo * 100 / s.t).toFixed(1)}%;background:${ca}"></i>
            <i style="width:${(s.rojo * 100 / s.t).toFixed(1)}%;background:${cr}"></i>
        </div></div>`).join('')}</div>`;
}

// ── 4 · bienestar y felicidad ──────────────────────────────
// El aro grande es siempre el último test, aunque sea de antes del
// periodo: decirle a alguien "no hay datos" cuando sí los hay sería
// esconderle su propio resultado. Lo que sí filtra el periodo es la
// evolución de abajo.
function stBienestar() {
    const cuerpo = document.getElementById('st-bienestar-cuerpo');
    const sub    = document.getElementById('st-bienestar-sub');
    const tile   = document.getElementById('st-t-bien');
    if (!cuerpo) return;

    const evs = _bienCache || [];
    if (evs.length === 0) {
        if (tile) tile.textContent = '—';
        if (sub) sub.textContent = '';
        cuerpo.innerHTML = stVacio('Todavía no habéis hecho el test de bienestar y felicidad.');
        return;
    }

    const ult = evs[0];
    const totalSc = Number(ult.score_total) || 0;
    if (tile) tile.textContent = String(totalSc);
    if (sub) sub.textContent = `Último test del ${formatearFechaSalud(ult.created_at)}.`;

    const oro   = stColor('--st-4');
    const azul  = stColor('--st-2');
    const dims = [
        { lb: 'Física',    n: Number(ult.score_fisica) || 0 },
        { lb: 'Emocional', n: Number(ult.score_emocional) || 0 },
        { lb: 'Social',    n: Number(ult.score_social) || 0 },
        { lb: 'Cognitiva', n: Number(ult.score_cognitiva) || 0 },
    ];

    const aro = `<div class="st-bien__big">${stDonutSVG([
        { v: totalSc, color: oro }, { v: Math.max(0, 100 - totalSc), color: 'transparent' },
    ], 5)}<div class="st-bien__lab"><b>${totalSc}</b><span>de 100</span></div></div>`;

    const aritos = `<div class="st-dims">${dims.map((d) => `
        <div class="st-dim"><span class="st-dim__r">${stDonutSVG([
            { v: d.n, color: azul }, { v: Math.max(0, 100 - d.n), color: 'transparent' },
        ], 4)}<b>${d.n}</b></span><span class="st-dim__tx">${escapeHTML(d.lb)}</span></div>`).join('')}</div>`;

    // Evolución: los tests que caen dentro del periodo, del más viejo al
    // más nuevo. Si no hay ninguno, se dice cuándo fue el último.
    const desde = stDesdeMs();
    const enPeriodo = evs.filter((e) => new Date(e.created_at).getTime() >= desde).slice().reverse();
    let evo;
    if (enPeriodo.length >= 2) {
        evo = `<div class="st-evo"><span class="st-evo__t">${enPeriodo.length} tests</span>${
            enPeriodo.map((e) => `<div class="st-evo__e"><b>${Number(e.score_total) || 0}</b><span>${escapeHTML(formatearFechaSalud(e.created_at))}</span></div>`)
                     .join('<span class="st-evo__ar">→</span>')
        }</div>`;
    } else if (enPeriodo.length === 0) {
        evo = stVacio(`No habéis hecho el test en este periodo. El último fue el ${formatearFechaSalud(ult.created_at)}.`);
    } else {
        evo = '';
    }

    cuerpo.innerHTML = `<div class="st-bien">${aro}${aritos}</div>${evo}`;
}

// ── el podio de la manada ──────────────────────────────────
// Los tres que más DÍAS entrenan en el periodo elegido. Días y no
// registros: contando registros ganaría quien tiene más ejercicios
// asignados, y premiaría apretarlo todo en un día.
//
// Entran activos e inactivos —un inactivo que sigue entrenando merece
// salir, y verse ahí es justo lo que puede traerlo de vuelta— y nunca
// las cuentas de prueba. Quien se quita (clientes.podio_oculto) no
// aparece y su plaza pasa al siguiente.
//
// Todo lo calcula la RPC get_podio, que es SECURITY DEFINER: la app del
// cliente no puede leer las filas de los demás, solo recibe los tres
// nombres y su propia posición.

const _podioCache = new Map();   // periodo, perro y tipo → respuesta de la RPC
let _podioOculto = false;

// Tres podios en la misma tarjeta: entrenos (por perro), ayudas en Paseos (cuentan para
// todos los perros de la casa) y todo junto. Los puntos los suma la base.
let _podioTipo = 'entreno';
const _pdU = (n, u) => `${n} ${n === 1 ? u : u + 's'}`;
const PODIO_TIPOS = {
    entreno: { que: 'Los tres que más días entrenan. Entran todos los perros de la manada, estén dando clases o no.', uni: (n) => _pdU(n, 'día'), en: (n) => `${_pdU(n, 'día')} entrenando. ¡Seguid así!`, falta: (n) => `Con ${n === 1 ? 'un día más' : n + ' días más'} de entreno entráis.` },
    ayuda: { que: 'Un punto por cada ruta que compartís en Paseos y otro por cada peligro que avisáis y otra familia confirma.', uni: (n) => _pdU(n, 'punto'), en: (n) => `${_pdU(n, 'punto')} ayudando a los demás. ¡Gracias!`, falta: (n) => `Con ${n === 1 ? 'un punto más' : n + ' puntos más'} de ayuda entráis.` },
    junto: { que: 'Un punto por cada día que entrenáis, uno por cada ruta que compartís y uno por cada peligro que avisáis y otra familia confirma.', uni: (n) => _pdU(n, 'punto'), en: (n) => `${_pdU(n, 'punto')} entre entrenos y ayudas. ¡Seguid así!`, falta: (n) => `Con ${n === 1 ? 'un punto más' : n + ' puntos más'} entráis.` },
};
document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pd]'); if (!b) return;
    _podioTipo = b.dataset.pd;
    document.querySelectorAll('[data-pd]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    stPodio();
});

const PERRO_SILUETA = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 12.8c-2.6 0-5.4 2.3-5.4 4.8 0 1.5 1.1 2.5 2.6 2.5 1 0 1.9-.5 2.8-.5s1.8.5 2.8.5c1.5 0 2.6-1 2.6-2.5 0-2.5-2.8-4.8-5.4-4.8zM6.1 8.3c-1.1.3-1.7 1.7-1.4 3 .3 1.3 1.5 2.2 2.6 1.9 1.1-.3 1.7-1.7 1.4-3-.3-1.3-1.5-2.2-2.6-1.9zm11.8 0c-1.1-.3-2.3.6-2.6 1.9-.3 1.3.3 2.7 1.4 3 1.1.3 2.3-.6 2.6-1.9.3-1.3-.3-2.7-1.4-3zM9.7 4c-1.2.2-2 1.6-1.8 3 .2 1.4 1.4 2.4 2.6 2.2 1.2-.2 2-1.6 1.8-3-.2-1.4-1.4-2.4-2.6-2.2zm4.6 0c-1.2-.2-2.4.8-2.6 2.2-.2 1.4.6 2.8 1.8 3 1.2.2 2.4-.8 2.6-2.2.2-1.4-.6-2.8-1.8-3z"/></svg>';

const _ST_PODIO_T   = { '7d': 'EL PODIO DE LA SEMANA', mes: 'EL PODIO DEL MES', ano: 'EL PODIO DEL AÑO' };
const _ST_PODIO_PIE = { '7d': 'Cuenta los últimos 7 días.', mes: 'Cuenta los últimos 30 días.', ano: 'Cuenta los últimos 365 días.' };

function stPlaza(pos, d, nombrePerro) {
    const medalla = d ? `<span class="st-plaza__med">${pos}</span>` : '';
    const dentro = (d && d.foto)
        ? `<img src="${escapeHTML(d.foto)}" alt="" loading="lazy">`
        : PERRO_SILUETA;
    const foto = `<span class="st-plaza__foto"><span class="st-plaza__img">${dentro}</span>${medalla}</span>`;
    if (!d) {
        return `<div class="st-plaza st-plaza--${pos} st-plaza--libre">${foto}
            <span class="st-plaza__perro">Plaza libre</span>
            <span class="st-plaza__tutor">&nbsp;</span>
            <span class="st-plaza__dias">Entra tú</span>
            <span class="st-plaza__base">${pos}</span></div>`;
    }
    const dias = Number(d.dias) || 0;
    return `<div class="st-plaza st-plaza--${pos}${d.es_tuyo ? ' st-plaza--tuyo' : ''}">${foto}
        <span class="st-plaza__perro">${escapeHTML(d.perro || nombrePerro || 'Un perro')}</span>
        <span class="st-plaza__tutor">con ${escapeHTML(d.tutor || '')}</span>
        <span class="st-plaza__dias">${PODIO_TIPOS[_podioTipo].uni(dias)}</span>
        <span class="st-plaza__base">${pos}</span></div>`;
}

function stRenderPodio(data, perro) {
    const card = document.getElementById('st-card-podio');
    const cont = document.getElementById('st-podio');
    if (!card || !cont) return;
    if (!data || window.PdliManada?.cerrado()) { card.hidden = true; return; }

    const top = Array.isArray(data.top) ? data.top : [];
    // Nadie ha entrenado todavía en este periodo: un podio vacío del todo no
    // dice nada, así que la tarjeta no se enseña. En ayudas y todo junto sí: si
    // se escondiera, no habría cómo volver a entrenos.
    if (top.length === 0 && _podioTipo === 'entreno') { card.hidden = true; return; }
    const que = document.getElementById('st-podio-s');
    if (que) que.textContent = PODIO_TIPOS[_podioTipo].que;

    card.hidden = false;
    const t = document.getElementById('st-podio-t');
    const pie = document.getElementById('st-podio-pie');
    if (t) t.textContent = _ST_PODIO_T[_statsPeriodo] || _ST_PODIO_T['7d'];
    if (pie) pie.textContent = _ST_PODIO_PIE[_statsPeriodo] || '';

    const porPos = {};
    top.forEach((d) => { porPos[Number(d.pos)] = d; });
    // En pantalla: plata, oro, bronce.
    cont.innerHTML = [2, 1, 3].map((pos) => stPlaza(pos, porPos[pos], perro?.nombre)).join('');

    // La línea del que mira. Es lo que convierte el podio en un incentivo:
    // un podio donde no te ves solo dice que ganan otros.
    const fila = document.getElementById('st-tuyo');
    const yo = data.yo || {};
    const nombre = escapeHTML(perro?.nombre || 'Tu perro');
    const dias = Number(yo.dias) || 0;
    const pos = Number(yo.pos) || 0;
    if (fila) {
        const enPodio = pos > 0 && pos <= 3 && dias > 0;
        const ord = { 1: '1º', 2: '2º', 3: '3º' };
        const titulo = enPodio
            ? `${nombre} está en el podio`
            : `${nombre} todavía no está en el podio`;
        const sub = enPodio ? PODIO_TIPOS[_podioTipo].en(dias) : PODIO_TIPOS[_podioTipo].falta(Number(yo.faltan) || 1);
        fila.innerHTML = `<span class="st-tuyo__av">${PERRO_SILUETA}</span>
            <span class="st-tuyo__tx"><b>${titulo}</b><span>${escapeHTML(sub)}</span></span>
            <span class="st-tuyo__pos">${enPodio ? ord[pos] : ''}</span>`;
        fila.hidden = false;
    }

    _podioOculto = !!data.oculto;
    stPintarInterruptorPodio();
}

function stPintarInterruptorPodio() {
    const tg = document.getElementById('st-podio-tg');
    const sub = document.getElementById('st-permiso-s');
    if (tg) tg.setAttribute('aria-pressed', _podioOculto ? 'false' : 'true');
    if (sub) {
        sub.textContent = _podioOculto
            ? 'Ahora mismo no aparecéis. Seguimos contando vuestros entrenos igual.'
            : 'Si lo apagas no aparecéis. Seguís contando vuestros entrenos igual, pero no os ve nadie.';
    }
}

async function stCargarPodio(perroId) {
    if (!perroId) return null;
    const tipo = _podioTipo, clave = `${_statsPeriodo}|${perroId}|${tipo}`;
    if (_podioCache.has(clave)) return _podioCache.get(clave);
    const args = { p_periodo: _statsPeriodo, p_perro_id: perroId };
    // El de entrenos sigue pidiéndose como siempre; los otros dos llevan el tipo.
    const { data, error } = await supabase.rpc('get_podio', tipo === 'entreno' ? args : { ...args, p_tipo: tipo });
    if (error) throw error;
    _podioCache.set(clave, data || null);
    return data || null;
}

// Aditivo: si el podio falla, la tarjeta se esconde y el resto de la
// pestaña sigue igual.
async function stPodio() {
    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    try {
        const tipo = _podioTipo, data = await stCargarPodio(state.perroSeleccionadoId);
        if (tipo !== _podioTipo) return; // ya ha elegido otro
        stRenderPodio(data, perro);
    } catch (e) {
        console.error('[podio]', e);
        if (_podioTipo !== 'entreno') { toast('No hemos podido cargar este podio. Inténtalo de nuevo.', 'error'); document.querySelector('[data-pd="entreno"]')?.click(); return; }
        const card = document.getElementById('st-card-podio');
        if (card) card.hidden = true;
    }
}

// El interruptor escribe en clientes.podio_oculto. Solo puede la cuenta
// principal (política clientes_user_update_own); si no, se avisa y se deja
// como estaba.
async function stAlternarPodio() {
    const tg = document.getElementById('st-podio-tg');
    if (!tg || !state.cliente?.id) return;
    const nuevo = !_podioOculto;
    tg.disabled = true;
    try {
        const { error } = await supabase
            .from('clientes')
            .update({ podio_oculto: nuevo })
            .eq('id', state.cliente.id);
        if (error) throw error;
        _podioOculto = nuevo;
        state.cliente.podio_oculto = nuevo;
        _podioCache.clear();
        stPintarInterruptorPodio();
        toast(nuevo ? 'Ya no aparecéis en el podio' : 'Volvéis a aparecer en el podio');
        stPodio();
    } catch (e) {
        console.error('[podio] no se pudo guardar:', e);
        toast('No pudimos guardarlo. Inténtalo de nuevo.', 'error');
    } finally {
        tg.disabled = false;
    }
}

// ── carga de los datos que no vienen con la rutina ─────────
// Conductas en seguimiento + su último año de apuntes. Vive aparte de
// cargarDatosStats porque el resumen de Mis citas también las necesita y
// no tiene por qué cargar además el test de bienestar.
async function cargarConductasPerro(perroId) {
    // Aditivo: si falla, quien la use se queda en su estado vacío.
    try {
        const { data: segs, error } = await supabase
            .from('seguimientos_conducta')
            .select('id, nombre')
            .eq('perro_id', perroId)
            .eq('activo', true)
            .order('creado_en', { ascending: true });
        if (error) throw error;
        const ids = (segs || []).map((s) => s.id);
        let regs = [];
        if (ids.length > 0) {
            const d = new Date(Date.now() - 365 * 86400000);
            const corte = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const { data, error: e2 } = await supabase
                .from('registros_conducta')
                .select('seguimiento_id, fecha, color')
                .in('seguimiento_id', ids)
                .gte('fecha', corte);
            if (e2) throw e2;
            regs = data || [];
        }
        _condCache = { segs: segs || [], regs };
    } catch (e) {
        console.error('[stats] conductas:', e);
        _condCache = null;
    }
}

async function cargarDatosStats(perroId) {
    await cargarConductasPerro(perroId);

    // Test de bienestar. Misma RPC que ya usa la pestaña Salud.
    try {
        const { data, error } = await supabase.rpc('listar_evaluaciones_perro', { p_perro_id: perroId });
        if (error) throw error;
        _bienCache = data || [];
        registrarUltimaEvaluacion(perroId, _bienCache);
    } catch (e) {
        console.error('[stats] bienestar:', e);
        _bienCache = null;
    }
}

// Pinta las cinco tarjetas. Cada una va en su try para que un fallo
// suelto no deje la pestaña en blanco.
function renderStats() {
    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    const cab = document.getElementById('st-cabecera');
    if (cab) cab.textContent = `${(perro?.nombre || 'Tu perro').toUpperCase()} · ${_ST_TITULO[_statsPeriodo]}`;
    stPodio();
    [
        () => stFases(perro),
        () => stRutina(perro),
        () => stEntreno(),
        () => stConductas(),
        () => stBienestar(),
    ].forEach((fn) => { try { fn(); } catch (e) { console.error('[stats]', e); } });
    aplicarAmbientalAnillo();
}

function bindStatsPeriodo() {
    document.getElementById('st-podio-tg')?.addEventListener('click', stAlternarPodio);
    const box = document.getElementById('st-periodo');
    if (!box) return;
    box.addEventListener('click', (ev) => {
        const btn = ev.target.closest('.st-periodo__btn');
        if (!btn || !btn.dataset.periodo || btn.dataset.periodo === _statsPeriodo) return;
        _statsPeriodo = btn.dataset.periodo;
        box.querySelectorAll('.st-periodo__btn').forEach((b) => {
            const activo = b.dataset.periodo === _statsPeriodo;
            b.classList.toggle('is-active', activo);
            b.setAttribute('aria-selected', activo ? 'true' : 'false');
        });
        renderStats();
    });
}

// La vista Rutina ya no pinta nada aquí: la isla se fue. Se mantiene el
// nombre porque lo llaman cinco sitios, y sigue siendo el momento bueno
// para refrescar el ambiental de la semana cerrada.
function renderAnilloSemana() {
    if (state.rutinaModo === 'progreso') renderStats();
    else aplicarAmbientalAnillo();
}

// ───────────────────────────────────────────────────────────
// Vista "Mi progreso" — toggle Rutina/Progreso, anillo grande,
// lista con chips + racha por ejercicio.
// ───────────────────────────────────────────────────────────

function bindRutinaModo() {
    document.querySelectorAll('.rutina-modo__btn').forEach((btn) => {
        // El toggle de Salud reusa la clase .rutina-modo__btn pero tiene su
        // propio bind (bindSaludModo). No enganchar sus botones aquí.
        if (btn.closest('.salud-modo')) return;
        btn.addEventListener('click', () => {
            const modo = btn.dataset.modo;
            if (!modo || state.rutinaModo === modo) return;
            cambiarRutinaModo(modo);
        });
    });
}

function cambiarRutinaModo(modo) {
    state.rutinaModo = modo;

    // 1) Pre-render SYNC del panel destino desde caches existentes.
    //    Si no hay cache, cargarVistaProgreso se encarga del loading.
    if (modo === 'progreso' && _progresoCache.size > 0) {
        renderAnilloProgreso();
        renderListaProgreso();
        const loading = document.getElementById('progreso-loading');
        if (loading) loading.hidden = true;
    }

    // 2) Toggle visibilidad de paneles (panel destino ya pintado).
    const rutinaPanel = document.getElementById('rutina-vista');
    const progresoPanel = document.getElementById('progreso-vista');
    if (rutinaPanel) rutinaPanel.hidden = (modo !== 'rutina');
    if (progresoPanel) progresoPanel.hidden = (modo !== 'progreso');

    // 3) Toggle de pills al final, en el mismo frame que el contenido.
    //    Solo los botones del toggle de Rutina (los de Salud comparten clase).
    document.querySelectorAll('.rutina-modo__btn').forEach((b) => {
        if (b.closest('.salud-modo')) return;
        const activo = b.dataset.modo === modo;
        b.classList.toggle('is-active', activo);
        b.setAttribute('aria-selected', activo ? 'true' : 'false');
    });

    if (modo === 'progreso') cargarVistaProgreso();

    aplicarAmbientalAnillo();
}

async function cargarVistaProgreso() {
    const loading = document.getElementById('progreso-loading');
    const empty   = document.getElementById('progreso-empty');
    const lista   = document.getElementById('progreso-lista');
    if (!loading || !empty || !lista) return;

    const perroId = state.perroSeleccionadoId;
    if (!perroId) {
        loading.hidden = true;
        return;
    }

    // Si no hay nada en cache, mostramos loading. Si ya hay (entraste
    // desde Rutina), no tocamos la UI: cambiarRutinaModo ya pintó el
    // estado con el cache, y al volver de la query refrescamos en sitio.
    const teniaCache = _progresoCache.size > 0;
    if (!teniaCache) {
        loading.hidden = false;
        empty.hidden = true;
        lista.hidden = true;
    }

    try {
        if (_progresoCache.size === 0) {
            await cargarProgresoPerro(perroId);
        }

        // Rachas: RPC dedicada. Si falla, seguimos sin rachas.
        try {
            const { data: rachas, error: errR } = await supabase.rpc('get_racha_perro', {
                p_perro_id: perroId,
                p_inicio_semana_actual: inicioSemanaLocalIso(),
            });
            if (errR) throw errR;
            _rachaCache.clear();
            (rachas || []).forEach((r) =>
                _rachaCache.set(r.ejercicio_asignado_id, r.racha_semanas));
        } catch (e) {
            console.error('[progreso] error racha:', e);
            _rachaCache.clear();
        }

        // Historial semanal (frontend puro). Si falla, seguimos sin barras.
        try {
            await cargarHistorialSemanal(perroId);
        } catch (e) {
            console.error('[progreso] error historial:', e);
            _historialCache.clear();
        }

        // Conductas y test de bienestar: solo los necesita esta pestaña.
        await cargarDatosStats(perroId);

        renderAnilloProgreso();
        renderListaProgreso();
        loading.hidden = true;
    } catch (e) {
        console.error('[progreso]', e);
        if (!teniaCache) {
            loading.hidden = true;
            empty.hidden = false;
        }
        // Con cache previo: dejamos el pre-render visible y silenciamos.
    }

    aplicarAmbientalAnillo();
}

// Clases que suele llevar cada protocolo. Es la N con la que la pestaña de
// stats calcula en qué fase va cada uno (por tercios). Ampliable por caso
// desde el admin (perros.clases_meta), que tiene prioridad sobre esta tabla.
const _CLASES_PROTOCOLO = {
    educacion_basica: 8, educacion_cachorro: 8,
    gestion_ansiedad: 12, reactividad_impulsividad: 12, proteccion_recursos: 12,
    depresion: 12, celos: 12, conflictividad_peleas: 12, miedos_fobias: 12,
};
const _CLASES_DEFAULT = 12;
// "Mi progreso" = la pestaña de stats.
function renderAnilloProgreso() {
    renderStats();
}

function renderListaProgreso() {
    const lista = document.getElementById('progreso-lista');
    const empty = document.getElementById('progreso-empty');
    if (!lista || !empty) return;

    const vigentes = new Set(rutinaVigente().map((f) => f.id));
    const items = [..._progresoCache.values()].filter((r) => vigentes.has(r.ejercicio_asignado_id)
        && (r.min_semanal != null || r.max_diario != null));

    if (items.length === 0) {
        lista.hidden = true;
        empty.hidden = false;
        return;
    }
    empty.hidden = true;

    // Orden: incumplidos primero, después por racha desc, después por nombre.
    items.sort((a, b) => {
        const ea = evaluarProgresoEjercicio(a);
        const eb = evaluarProgresoEjercicio(b);
        const cumpleA = ea.estado === 'en_zona' ? 1 : 0;
        const cumpleB = eb.estado === 'en_zona' ? 1 : 0;
        if (cumpleA !== cumpleB) return cumpleA - cumpleB;
        const rA = _rachaCache.get(a.ejercicio_asignado_id) || 0;
        const rB = _rachaCache.get(b.ejercicio_asignado_id) || 0;
        if (rA !== rB) return rB - rA;
        return (a.nombre || '').localeCompare(b.nombre || '');
    });

    lista.innerHTML = items.map(renderProgresoItem).join('');
    // Arrancar el historial mostrando la semana más reciente (a la derecha).
    lista.querySelectorAll('.progreso-historial').forEach((el) => {
        el.scrollLeft = el.scrollWidth;
    });
    lista.hidden = false;
}

// ───────────────────────────────────────────────────────────
// Medallero de la Manada (Fase 3 · registro lúdico). Todos los
// hitos se DERIVAN de los datos que ya existen — sin tabla nueva,
// sin estado que desincronizar. Umbrales de volumen calibrados con
// datos reales (media 15 entrenos/perro, ~6/semana): 10/30/60/120.
// ───────────────────────────────────────────────────────────

// 'YYYY-MM-DD' del lunes de la semana de un timestamp (para agrupar semanas).
function _lunesDe(ts) {
    const d = new Date(ts);
    const dia = d.getDay();
    const offset = (dia === 0) ? 6 : (dia - 1);
    const l = new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset, 0, 0, 0, 0);
    return formatearFechaLocal(l);
}

// Fila de barritas: una por semana desde la asignación, color por estado
// (mismo criterio que el chip). Scrolleable si son muchas semanas.
// Línea de constancia (sparkline legible). Cada punto es una semana desde la
// asignación; la altura es el cumplimiento (0–100% del objetivo semanal), el
// color el estado (verde/rojo/azul), y una línea punteada marca el objetivo.
// La semana en curso va resaltada. Rediseño pedido por Charly (01/09/2026).
function renderHistorialSemanal(asignadoId) {
    const semanas = _historialCache.get(asignadoId);
    if (!semanas || semanas.length === 0) return '';
    const vis = semanas.slice(-12); // últimas 12 semanas: tendencia legible
    const W = 300, H = 54, metaY = 10, baseY = H - 16;
    const n = vis.length;
    const step = n > 1 ? W / (n - 1) : 0;
    const pts = vis.map((s, i) => {
        const x = n > 1 ? i * step : W / 2;
        const y = baseY - (Math.min(Number(s.pct || 0), 100) / 100) * (baseY - metaY);
        return { x, y, s };
    });
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const area = `${d} L${W} ${baseY} L0 ${baseY} Z`;
    const dots = pts.map((p) => {
        const est = p.s.estado === 'debajo' ? 'rojo' : (COLOR_CHIP_FRECUENCIA[p.s.estado] || 'sin');
        const now = p.s.actual;
        const veces = p.s.count === 1 ? 'vez' : 'veces';
        const titulo = `Semana ${p.s.idx + 1}: ${p.s.count} ${veces}${now ? ' (en curso)' : ''}`;
        const halo = now
            ? `<circle class="pk-halo pk--${est}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="7" fill="none" stroke="currentColor"/>`
            : '';
        return `${halo}<circle class="pk-dot pk--${est}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${now ? 4.6 : 2.8}" fill="currentColor"><title>${escapeHTML(titulo)}</title></circle>`;
    }).join('');
    return `<div class="progreso-spark" aria-label="Constancia semana a semana">
            <svg viewBox="0 0 ${W} ${H}" role="img">
              <line class="progreso-spark__meta" x1="0" y1="${metaY}" x2="${W}" y2="${metaY}"/>
              <path class="progreso-spark__area" d="${area}"/>
              <path class="progreso-spark__line" d="${d}"/>
              ${dots}
            </svg>
            <span class="progreso-spark__lbl">objetivo</span>
        </div>`;
}

function renderProgresoItem(row) {
    const ev = evaluarProgresoEjercicio(row);
    const color = COLOR_CHIP_FRECUENCIA[ev.estado] || 'sin';
    const chipHTML = ev.tieneTarget
        ? `<span class="progreso-item__chip progreso-item__chip--${color}">${escapeHTML(ev.chipTexto)}</span>`
        : '';
    const racha = _rachaCache.get(row.ejercicio_asignado_id) || 0;
    const rachaHTML = racha >= 2
        ? `<span class="progreso-item__racha"><strong>${racha}</strong> semanas seguidas</span>`
        : '';

    // Línea compacta de marca, solo si hay objetivo. Informativa: usa la mejor
    // marca histórica (récord) vs el objetivo. No toca constancia/racha.
    let marcaHTML = '';
    if (row.objetivo_seg != null || row.objetivo_distancia != null) {
        let mejor, objetivoTxt, mejorTxt, sufijo, objetivo;
        if (row.objetivo_seg != null) {
            objetivo = Number(row.objetivo_seg);
            mejor = (row.mejor_seg_total != null) ? Number(row.mejor_seg_total) : null;
            mejorTxt = (mejor != null) ? fmtSegToMinSeg(mejor) : '—';
            objetivoTxt = fmtSegToMinSeg(objetivo);
            sufijo = '';
        } else {
            objetivo = Number(row.objetivo_distancia);
            mejor = (row.mejor_pasos_total != null) ? Number(row.mejor_pasos_total) : null;
            mejorTxt = (mejor != null) ? String(mejor) : '—';
            objetivoTxt = String(objetivo);
            sufijo = ' pasos';
        }
        const alcanzado = (mejor != null && objetivo > 0 && mejor >= objetivo);
        const cuerpo = `${mejorTxt} / ${objetivoTxt}${sufijo}`;
        const texto = alcanzado ? `✓ ${cuerpo}` : `Marca: ${cuerpo}`;
        marcaHTML = `<span class="progreso-item__chip progreso-item__chip--sin">${escapeHTML(texto)}</span>`;
    }

    const historialHTML = renderHistorialSemanal(row.ejercicio_asignado_id);
    return `
        <li class="progreso-item">
            <div class="progreso-item__nombre">${escapeHTML(row.nombre || 'Ejercicio')}</div>
            <div class="progreso-item__meta">
                ${chipHTML}
                ${marcaHTML}
                ${rachaHTML}
            </div>
            ${historialHTML}
        </li>
    `;
}

// Ambiental editorial: degradé radial sutil sobre #tab-rutina cuando
// el anillo cerró al 100%. Es estado del logro de la semana — aplica en
// ambas sub-vistas (Rutina / Mi progreso) para no parpadear al cambiar.
function aplicarAmbientalAnillo() {
    // "Semana cerrada" = desde el lunes se cumplió el objetivo entero.
    // Lo calcula stEntreno(); aquí solo se refleja en el fondo del tab.
    const tab = document.getElementById('tab-rutina');
    if (!tab) return;
    tab.classList.toggle('ambiental-cerrado', !!_semanaCompleta);
}

// Mini-progreso dentro del modal de detalle del ejercicio.
//   · Línea "Esta semana": visible si hay min_semanal. Compara count_semana
//     contra el mínimo (no hay tope semanal).
//   · Línea "Hoy":         visible si hay max_diario. Compara count_dia
//     contra el tope diario (no hay mínimo diario).
function renderProgresoEnModal(asignadoId) {
    const cont = document.getElementById('ejercicio-progreso');
    if (!cont) return;
    const lineaSem = document.getElementById('ejercicio-progreso-semana');
    const lineaDia = document.getElementById('ejercicio-progreso-dia');
    const row = _progresoCache.get(asignadoId);
    const ev = evaluarProgresoEjercicio(row);
    // La barra de marca es independiente de la constancia: puede haber
    // objetivo sin min/max. Mostramos el bloque si hay constancia O objetivo.
    const tieneObjetivo = !!(row && (row.objetivo_seg != null || row.objetivo_distancia != null));

    if (!row || (!ev.tieneTarget && !tieneObjetivo)) {
        cont.setAttribute('hidden', '');
        return;
    }
    cont.removeAttribute('hidden');

    // --- línea semanal (sólo mínimo) ---
    if (row.min_semanal != null && row.min_semanal > 0) {
        lineaSem.removeAttribute('hidden');
        const c = Number(row.count_semana ?? 0);
        // Estado de la barra semanal: si todavía no llegó al mínimo, rojo;
        // si llegó o superó, verde. La barra no se pone azul (el tope es
        // diario, no semanal).
        const estadoSem = (c < row.min_semanal) ? 'debajo' : 'en_zona';
        pintarLineaProgreso({
            count: c,
            min: row.min_semanal,
            max: null,
            estado: estadoSem,
            modo: 'semana',
            valorId: 'ej-prog-semana-valor',
            fillId: 'ej-prog-semana-fill',
            marksId: 'ej-prog-semana-marks',
        });
    } else {
        lineaSem.setAttribute('hidden', '');
    }

    // --- línea diaria (sólo tope) ---
    if (row.max_diario != null && row.max_diario > 0) {
        lineaDia.removeAttribute('hidden');
        const c = Number(row.count_dia ?? 0);
        // Estado: verde si está dentro del tope, azul si lo superó.
        const estadoDia = (c > row.max_diario) ? 'encima' : 'en_zona';
        pintarLineaProgreso({
            count: c,
            min: null,
            max: row.max_diario,
            estado: estadoDia,
            modo: 'dia',
            valorId: 'ej-prog-dia-valor',
            fillId: 'ej-prog-dia-fill',
            marksId: 'ej-prog-dia-marks',
        });
    } else {
        lineaDia.setAttribute('hidden', '');
    }

    // --- línea de marca objetivo (informativa, solo si hay objetivo) ---
    const lineaMarca = document.getElementById('ejercicio-progreso-marca');
    if (lineaMarca) {
        if (row.objetivo_seg != null) {
            lineaMarca.removeAttribute('hidden');
            pintarLineaMarca(row, 'tiempo');
        } else if (row.objetivo_distancia != null) {
            lineaMarca.removeAttribute('hidden');
            pintarLineaMarca(row, 'distancia');
        } else {
            lineaMarca.setAttribute('hidden', '');
        }
    }
}

// Barra informativa de cercanía a la marca objetivo. Usa la MEJOR marca
// histórica (récord) contra el objetivo del adiestrador. No toca la
// constancia. Reutiliza las clases de barra/relleno existentes.
function pintarLineaMarca(row, tipo) {
    const valor = document.getElementById('ej-prog-marca-valor');
    const fill = document.getElementById('ej-prog-marca-fill');

    let objetivo, mejor, mejorTxt, objetivoTxt, sufijo;
    if (tipo === 'tiempo') {
        objetivo = Number(row.objetivo_seg);
        mejor = (row.mejor_seg_total != null) ? Number(row.mejor_seg_total) : null;
        mejorTxt = (mejor != null) ? fmtSegToMinSeg(mejor) : '—';
        objetivoTxt = fmtSegToMinSeg(objetivo);
        sufijo = '';
    } else {
        objetivo = Number(row.objetivo_distancia);
        mejor = (row.mejor_pasos_total != null) ? Number(row.mejor_pasos_total) : null;
        mejorTxt = (mejor != null) ? String(mejor) : '—';
        objetivoTxt = String(objetivo);
        sufijo = ' pasos';
    }

    const alcanzado = (mejor != null && objetivo > 0 && mejor >= objetivo);
    if (valor) {
        valor.textContent = alcanzado
            ? `${mejorTxt} / ${objetivoTxt}${sufijo} · ✓ ¡Objetivo alcanzado!`
            : `${mejorTxt} / ${objetivoTxt}${sufijo}`;
    }

    if (fill) {
        // Relleno = min(mejor/objetivo, 1) * 100. Sin marca todavía → 0%.
        const pct = (mejor != null && objetivo > 0)
            ? Math.min(100, Math.max(0, (mejor / objetivo) * 100))
            : 0;
        fill.style.width = `${pct}%`;
    }
}

function pintarLineaProgreso({ count, min, max, estado, modo, valorId, fillId, marksId }) {
    const valor = document.getElementById(valorId);
    const fill = document.getElementById(fillId);
    const marks = document.getElementById(marksId);

    // Texto: la línea semanal muestra "X / Y" contra el mínimo; la diaria
    // muestra "X / Y (tope)" contra el tope.
    let textoValor = '';
    if (modo === 'semana' && min != null)      textoValor = `${count} / ${min}`;
    else if (modo === 'dia' && max != null)    textoValor = `${count} / ${max} (tope)`;
    else                                       textoValor = `${count}`;
    if (valor) valor.textContent = textoValor;

    // Rango de la barra: usamos como referencia el target visible.
    const referencia = (min != null) ? min : (max != null ? max : 1);
    // Al llegar a la cifra, la barra está llena: 3 / 3 se ve completo.
    const rango = Math.max(referencia, count, 1);

    if (fill) {
        const pct = Math.min(100, Math.max(0, (count / rango) * 100));
        fill.style.width = `${pct}%`;
        fill.classList.remove(
            'ejercicio-progreso__bar-fill--rojo',
            'ejercicio-progreso__bar-fill--verde',
            'ejercicio-progreso__bar-fill--azul',
        );
        const color = COLOR_CHIP_FRECUENCIA[estado];
        if (color && color !== 'sin') fill.classList.add(`ejercicio-progreso__bar-fill--${color}`);
    }

    if (marks) {
        const positions = [];
        if (min != null) positions.push(min);
        if (max != null) positions.push(max);
        marks.innerHTML = positions
            .filter((p) => p < rango)
            .map((p) => {
                const left = Math.min(100, (p / rango) * 100);
                return `<span class="mark" style="left:${left}%"></span>`;
            })
            .join('');
    }
}

// Marca una card con la animación de pulso oliva tras alcanzar el mínimo.
// Espera dos rAF para que el re-render de la rutina ya haya pintado el DOM.
function marcarPulsoLogro(asignadoId) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
        const card = document.querySelector(`.rutina-card[data-asignado-id="${CSS.escape(asignadoId)}"]`);
        if (!card) return;
        card.classList.add('is-pulse');
        setTimeout(() => card.classList.remove('is-pulse'), 3500);
    }));
}

// ===================== Pack y protocolo (hero) =====================

// Devuelve el estado del pack del cliente:
//   { pack_actual, realizadas_del_pack, confirmadas_futuras_del_pack,
//     por_reservar, proximo_numero }
// Si el cliente no tiene pack_actual cargado, devuelve {pack_actual: null}.
function calcularEstadoPack(cliente, citasCliente) {
    const pack = cliente?.pack_actual;
    if (pack == null) return { pack_actual: null };

    // Seña para próxima clase: con el flag habilitado, el cliente tiene 1 cupo
    // extra. Solo afecta el window y por_reservar; pack_actual sigue siendo el
    // pack REAL. Flag false → extra=0 → packEf===pack → sin cambios.
    const extra = cliente?.clase_extra_habilitada ? 1 : 0;
    const packEf = pack + extra;

    const hoyIso = new Date().toISOString().slice(0, 10);

    // Citas con numero_clase NOT NULL, orden desc por numero_clase
    const numeradas = (citasCliente || [])
        .filter((c) => c.numero_clase != null)
        .slice()
        .sort((a, b) => b.numero_clase - a.numero_clase);

    // Las N más recientes son "el pack actual"
    const enPack = numeradas.slice(0, packEf);
    const nums = enPack.map((c) => c.numero_clase);
    const rangoMin = nums.length ? Math.min(...nums) : null;
    const rangoMax = nums.length ? Math.max(...nums) : null;

    let realizadas = 0;
    let confirmadasFuturas = 0;
    enPack.forEach((c) => {
        if (c.estado === 'realizada') realizadas++;
        else if (c.estado === 'confirmada' && c.fecha >= hoyIso) confirmadasFuturas++;
    });

    const porReservar = Math.max(0, packEf - realizadas - confirmadasFuturas);

    // proximo_numero: si hay una clase CANCELADA cuyo número no fue repuesto,
    // la próxima reserva REPONE el hueco más bajo (no salta adelante). Si no
    // hay huecos, sigue en max(activos)+1. "Activo" = realizada o confirmada futura.
    const activos = new Set();
    let maxActivo = 0;
    (citasCliente || []).forEach((c) => {
        if (c.numero_clase == null) return;
        const activo = c.estado === 'realizada' || (c.estado === 'confirmada' && c.fecha >= hoyIso);
        if (!activo) return;
        activos.add(c.numero_clase);
        if (c.numero_clase > maxActivo) maxActivo = c.numero_clase;
    });
    const huecos = [];
    (citasCliente || []).forEach((c) => {
        if (c.numero_clase == null) return;
        if (c.estado === 'cancelada' && !activos.has(c.numero_clase)) huecos.push(c.numero_clase);
    });
    const proximoNumero = huecos.length ? Math.min(...huecos) : (maxActivo + 1);

    return {
        pack_actual: pack,
        realizadas_del_pack: realizadas,
        confirmadas_futuras_del_pack: confirmadasFuturas,
        por_reservar: porReservar,
        proximo_numero: proximoNumero,
        rango_min: rangoMin,
        rango_max: rangoMax,
    };
}

// Devuelve { nombre, duracion } o null si no hay protocolo conocido.
// Toma el protocolo de la última cita con numero_clase del cliente.
function formatearProtocolo(perro) {
    if (!perro || !perro.protocolo_principal) return null;
    const nombre = PROTOCOLOS_LABEL[perro.protocolo_principal];
    if (!nombre) return null;

    const comp = (perro.protocolos_complementarios || [])
        .map((slug) => PROTOCOLOS_LABEL[slug])
        .filter(Boolean);

    let duracion;
    if (perro.protocolo_principal === 'educacion_basica' ||
        perro.protocolo_principal === 'educacion_cachorro') {
        duracion = 'Suele llevar 4 clases.';
    } else {
        duracion = perro.caso_complejo
            ? 'Suele llevar entre 4 y 12 clases, hasta 14 en casos como el suyo.'
            : 'Suele llevar entre 4 y 12 clases.';
    }

    return { nombre, comp, duracion };
}

// Formatea "{realizadas} realizada(s) · {futuras} reservada(s) · {por_reservar} por reservar"
// Elimina los segmentos en cero. Cierra con frase distinta si pack ya está
// reservado entero o si aún no hay clases agendadas.
function formatearDetallePack(pack) {
    const partes = [];
    const r = pack.realizadas_del_pack;
    const f = pack.confirmadas_futuras_del_pack;
    const x = pack.por_reservar;

    if (r > 0) partes.push(`${r} realizada${r === 1 ? '' : 's'}`);
    if (f > 0) partes.push(`${f} reservada${f === 1 ? '' : 's'}`);
    if (x > 0) partes.push(`${x} por reservar`);

    if (!partes.length) return 'Aún no hay clases agendadas.';

    let out = partes.join(' · ');
    if (x === 0 && f > 0) out += ' · Pack completo, todas reservadas.';
    return out;
}

// ===================== Tab Reservar =====================

async function renderTabReservar() {
    const sub = document.getElementById('reservar-subtitulo');

    // Modo modificación: si venimos de "Cambiar fecha" en Mis citas,
    // mostramos un banner y la lógica de confirmar va a UPDATE en lugar
    // de INSERT. El cliente puede cancelar y volver a Mis citas.
    const banner = document.getElementById('reservar-banner-modificar');
    const mod = state.modificando;
    if (mod && banner) {
        const fechaVieja = formatearFechaLarga(mod.fecha_vieja);
        const horaVieja = (mod.hora_vieja || '').substring(0, 5);
        document.getElementById('reservar-banner-modificar-texto').textContent =
            `Estás cambiando tu clase ${mod.numero_clase} del ${fechaVieja} · ${horaVieja}. Elige una nueva fecha y hora.`;
        banner.removeAttribute('hidden');
    } else if (banner) {
        banner.setAttribute('hidden', '');
    }

    const mensajeBox = document.getElementById('reservar-mensaje');
    const avisoBox = document.getElementById('reservar-aviso');
    const calMes = document.getElementById('reservar-calendario-mes');
    const diaPanel = document.getElementById('reservar-dia-panel');
    const diaVacio = document.getElementById('reservar-dia-vacio');

    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    const nombrePerro = perro?.nombre || 'tu perro';
    sub.textContent = `Elige cuándo quieres tu próxima clase con ${nombrePerro}`;

    // Reset visual
    avisoBox.setAttribute('hidden', '');
    calMes.setAttribute('hidden', '');
    diaPanel.setAttribute('hidden', '');
    diaVacio.setAttribute('hidden', '');
    mensajeBox.removeAttribute('hidden');
    mensajeBox.innerHTML = '<p>Cargando…</p>';

    try {
    const estado = await llamarPuedeReservar();

    // Casos de bloqueo: mostrar mensaje y salir
    if (estado.razon === 'sin_primera_clase') {
        mensajeBox.innerHTML = `
            <div class="reservar-msg">
                <h3>Aún no tienes tu primera clase reservada</h3>
                <p>La primera clase la coordina el adiestrador contigo. Si tienes dudas, escríbenos al ${TELEFONO_PUBLICO}.</p>
            </div>`;
        return;
    }
    // Pack caducado: las clases del pack tienen un plazo para usarse
    // (acordado el 01/09/2026). No se corta en seco: se explica y se
    // deriva al adiestrador, que decide caso por caso.
    if (estado.razon === 'pack_caducado') {
        const quedan = Number(estado.restantes || 0);
        const fecha = estado.caduco_en ? formatearFechaLarga(estado.caduco_en) : null;
        mensajeBox.innerHTML = `
            <div class="reservar-msg">
                <h3>El plazo de tus clases ha terminado</h3>
                <p>${quedan > 0
                    ? `Te ${quedan === 1 ? 'quedaba' : 'quedaban'} ${quedan} clase${quedan === 1 ? '' : 's'} del pack`
                    : 'Tu pack'}${fecha ? `, y el plazo para usarlas terminó el ${escapeHTML(fecha)}` : ''}.</p>
                <p>Escríbenos al ${TELEFONO_PUBLICO} y lo vemos: casi siempre hay una solución.</p>
            </div>`;
        return;
    }
    if (estado.razon === 'limite_alcanzado') {
        const reservas = estado.reservas_actuales ?? '';
        mensajeBox.innerHTML = `
            <div class="reservar-msg">
                <h3>Ya has reservado ${reservas} clase${reservas === 1 ? '' : 's'} por adelantado</h3>
                <p>Si quieres reservar más, háblalo con el adiestrador en la próxima clase.</p>
            </div>`;
        return;
    }

    const pack = calcularEstadoPack(state.cliente, state.citas);

    if (pack.pack_actual == null) {
        mensajeBox.innerHTML = `
            <div class="reservar-aviso reservar-aviso--cuidado">
                <h3>Tu adiestrador está coordinando tu pack</h3>
                <p>Te avisaremos cuando puedas reservar.</p>
            </div>`;
        return;
    }
    if (pack.por_reservar === 0) {
        // Terminó el pack y no hay seña recibida (flag false) ni clases futuras
        // pendientes del pack → cartelito para pedir la seña de la próxima clase.
        if (!state.cliente?.clase_extra_habilitada && pack.confirmadas_futuras_del_pack === 0) {
            mensajeBox.innerHTML = `
                <div class="reservar-aviso reservar-aviso--cuidado">
                    <h3>Necesitamos la seña de tu próxima clase</h3>
                    <p>Para reservar tu próxima clase necesitamos la seña. Escríbenos desde Mensajes (o por WhatsApp) y te pasamos los datos del Bizum; en cuanto la confirmemos, podrás elegir la fecha de tu próxima clase. 🐾</p>
                </div>`;
            return;
        }
        mensajeBox.innerHTML = `
            <div class="reservar-aviso reservar-aviso--cuidado">
                <h3>Tu pack actual está completo</h3>
                <p>Cuando quieras continuar, háblalo con el adiestrador en la próxima clase.</p>
            </div>`;
        return;
    }

    // Hay slots para mostrar — pintamos el calendario mes
    mensajeBox.setAttribute('hidden', '');

    // Aviso editorial arriba del calendario
    const x = pack.por_reservar;
    const sPlural = x === 1 ? '' : 's';
    const verbo = x === 1 ? 'Te queda' : 'Te quedan';
    document.getElementById('reservar-aviso-titulo').textContent =
        `${verbo} ${x} clase${sPlural} por reservar del pack`;
    document.getElementById('reservar-aviso-sub').textContent =
        `Cuando la reserves, será la clase ${pack.proximo_numero} de ${nombrePerro}.`;
    avisoBox.removeAttribute('hidden');

    // Cargar slots de la ventana 8 semanas
    const hoyIso = new Date().toISOString().slice(0, 10);
    const hastaIso = sumarDiasIso(hoyIso, 8 * 7);
    const minIso = estado.puede_reservar_desde && estado.puede_reservar_desde > hoyIso
        ? estado.puede_reservar_desde
        : hoyIso;

    const [slotsRaw, completos] = await Promise.all([
        cargarSlotsDisponibles(minIso, hastaIso),
        cargarDiasCompletos(minIso, hastaIso),
    ]);
    state.calMes.completos = completos;

    // Filtro 5 días entre clases del cliente (en cliente — RPC global se mantiene).
    // Si estamos modificando, la cita en proceso NO cuenta para la regla
    // de 5 días (es la que estamos moviendo).
    const fechasMiasIso = state.citas
        .filter((c) => c.estado === 'confirmada' || c.estado === 'realizada')
        .filter((c) => !state.modificando || c.id !== state.modificando.id)
        .map((c) => c.fecha);
    const slotsFiltrados = slotsRaw.filter((s) => {
        for (const fMia of fechasMiasIso) {
            const diff = Math.abs(diasEntreIso(s.fecha, fMia));
            if (diff < 5) return false;
        }
        return true;
    });

    // Agrupar por fecha
    state.calMes.slotsPorFecha = {};
    slotsFiltrados.forEach((s) => {
        const hora = typeof s.hora === 'string' ? s.hora.substring(0, 5) : s.hora;
        if (!state.calMes.slotsPorFecha[s.fecha]) state.calMes.slotsPorFecha[s.fecha] = [];
        state.calMes.slotsPorFecha[s.fecha].push(hora);
    });

    state.calMes.numeroProxima = pack.proximo_numero;

    // Anchor inicial: mes del primer día con disponibilidad
    const fechasDisp = Object.keys(state.calMes.slotsPorFecha).sort();
    if (fechasDisp.length === 0) {
        state.calMes.anchorIso = primerDiaDelMes(hoyIso);
        state.calMes.diaSeleccionadoIso = null;
        calMes.removeAttribute('hidden');
        renderCalMes();
        diaVacio.removeAttribute('hidden');
        return;
    }

    const primerDisponible = fechasDisp[0];
    state.calMes.anchorIso = primerDiaDelMes(primerDisponible);
    state.calMes.diaSeleccionadoIso = primerDisponible;

    calMes.removeAttribute('hidden');
    renderCalMes();
    renderDiaPanel();

    // Wire up flechas (idempotente — sobreescribimos handlers)
    document.getElementById('cal-mes-prev').onclick = () => navegarMes(-1);
    document.getElementById('cal-mes-next').onclick = () => navegarMes(1);

    // Wire del botón "Cancelar cambio" del banner de modificación
    const btnCancelarMod = document.getElementById('reservar-banner-modificar-cancelar');
    if (btnCancelarMod) {
        btnCancelarMod.onclick = () => {
            state.modificando = null;
            showTab('mis-citas');
        };
    }
    } catch (err) {
        console.error('[app] renderTabReservar falló:', err);
        avisoBox.setAttribute('hidden', '');
        diaPanel.setAttribute('hidden', '');
        diaVacio.setAttribute('hidden', '');
        mensajeBox.removeAttribute('hidden');
        mensajeBox.innerHTML = `
            <div class="reservar-msg">
                <h3>No hemos podido cargar tu agenda</h3>
                <p>Vuelve a intentarlo en unos segundos. Si el problema persiste, escríbenos por WhatsApp y lo resolvemos.</p>
            </div>`;
    }
}

function abrirModalReservar({ fecha, hora, label }) {
    // Reset a modo confirmar (por si quedó en sugerencia de una iteración previa).
    const modal = document.getElementById('modal-reservar');
    modal.querySelector('[data-modo="confirmar"]').removeAttribute('hidden');
    modal.querySelector('[data-modo="sugerencia"]').setAttribute('hidden', '');

    state.reservandoSlot = { fecha, hora, label };

    // Ajustar copy del modal según si es reserva normal o modificación.
    const titulo = document.getElementById('modal-reservar-titulo');
    const btn = document.getElementById('modal-reservar-confirmar');
    if (state.modificando) {
        titulo.textContent = 'Confirmar cambio';
        btn.textContent = 'Sí, cambiar';
    } else {
        titulo.textContent = 'Confirmar reserva';
        btn.textContent = 'Sí, reservar';
    }

    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    setText('modal-reservar-slot', label || `${formatearFechaLarga(fecha)} · ${hora}`);
    setText('modal-reservar-perro', perro?.nombre || 'tu perro');
    const err = document.getElementById('modal-reservar-error');
    err.textContent = '';
    err.hidden = true;
    btn.disabled = false;
    abrirModal('modal-reservar');
}

async function confirmarReserva() {
    const slot = state.reservandoSlot;
    if (!slot) return;
    const esModif = !!state.modificando;
    const btn = document.getElementById('modal-reservar-confirmar');
    const err = document.getElementById('modal-reservar-error');
    btn.disabled = true;
    btn.textContent = esModif ? 'Cambiando…' : 'Reservando…';
    err.hidden = true;

    const clienteId = state.usuarioCliente?.cliente_id;
    const horaCompleta = slot.hora.length === 5 ? `${slot.hora}:00` : slot.hora;

    try {
        let citaData;

        if (state.modificando) {
            // Modo MODIFICAR: UPDATE de la cita existente + ajuste de bloqueos.
            // numero_clase no se toca: la cita conserva su número.
            const mod = state.modificando;

            // 1) UPDATE cita con nueva fecha/hora
            const { data: upData, error: upErr } = await supabase
                .from('citas')
                .update({
                    fecha: slot.fecha,
                    hora:  horaCompleta,
                })
                .eq('id', mod.id)
                .select()
                .single();
            if (upErr) {
                if (esErrorSlotTomado(upErr)) {
                    toast('Acabamos de ver que ese horario ya no está disponible. Elige otro.', 'error');
                    await renderTabReservar();
                    return;
                }
                throw upErr;
            }
            citaData = upData;

            // 2) DELETE bloqueo viejo "Auto: cita {id}"
            const { error: delErr } = await supabase
                .from('bloqueos')
                .delete()
                .eq('motivo', `Auto: cita ${mod.id}`);
            if (delErr) {
                console.warn('[app] No se pudo borrar el bloqueo viejo en modificar:', delErr);
            }
        } else {
            // Modo RESERVA NORMAL: INSERT cita nueva.
            // La RLS exige numero_clase NOT NULL en INSERT de cliente.

            // Gate previo: re-verificar que el cliente puede reservar.
            // Cubre el caso raro de que el state cambie entre abrir el modal y
            // confirmar (ej: pasaron 5 min y se llegó al límite).
            const gate = await llamarPuedeReservar();
            if (gate.razon === 'limite_alcanzado' || gate.razon === 'sin_primera_clase'
                || gate.razon === 'pack_caducado') {
                const mensajeGate = gate.razon === 'limite_alcanzado'
                    ? `Ya tienes el máximo de reservas activas. Cuando se realice alguna, podrás reservar la siguiente.`
                    : gate.razon === 'pack_caducado'
                    ? `El plazo para usar las clases de tu pack ha terminado. Escríbenos y lo vemos.`
                    : `Tu primera clase la coordinamos directamente. Escríbenos por WhatsApp.`;
                toast(mensajeGate, 'error');
                cerrarModal('modal-reservar');
                await renderTabReservar();
                btn.disabled = false;
                return;
            }
            // muy_pronto NO bloquea — el filtro de slots (slotsFiltrados en
            // renderTabReservar) y minIso=puede_reservar_desde ya garantizan
            // que el slot elegido esté en fecha válida.

            const packPrevio = calcularEstadoPack(state.cliente, state.citas);
            const proximoNumero = packPrevio.proximo_numero || 1;

            const { data: insData, error: citaErr } = await supabase
                .from('citas')
                .insert({
                    cliente_id:    clienteId,
                    fecha:         slot.fecha,
                    hora:          horaCompleta,
                    estado:        'confirmada',
                    confirmada:    true,
                    modalidad:     'presencial',
                    tipo_reserva:  'siguiente',
                    numero_clase:  proximoNumero,
                })
                .select()
                .single();
            if (citaErr) {
                if (esErrorSlotTomado(citaErr)) {
                    toast('Acabamos de ver que ese horario ya no está disponible. Elige otro.', 'error');
                    await renderTabReservar();
                    return;
                }
                throw citaErr;
            }
            citaData = insData;
        }

        // Crear bloqueo "Auto: cita {id}" para el nuevo slot — patrón del admin.
        // Aplica tanto a INSERT como a UPDATE (en UPDATE el bloqueo viejo ya se borró arriba).
        const { error: bloqErr } = await supabase
            .from('bloqueos')
            .insert({
                fecha:  slot.fecha,
                hora:   horaCompleta,
                motivo: `Auto: cita ${citaData.id}`,
            });
        if (bloqErr) {
            // No revertimos — la cita quedó válida. Solo loggeamos.
            console.warn('[app] Cita creada/modificada pero falló crear bloqueo:', bloqErr);
        }

        const eraModificacion = !!state.modificando;
        toast(eraModificacion ? 'Cita modificada' : 'Reserva confirmada');
        const slotReservado = state.reservandoSlot;
        state.reservandoSlot = null;

        // Recargar citas (necesario para que la sugerencia y el filtro 5d
        // estén actualizados con la cita recién creada/modificada).
        state.citas = await cargarCitasCliente();

        // En modificación NO mostramos sugerencia: cerrar y volver a Mis citas.
        if (eraModificacion) {
            state.modificando = null;
            cerrarModal('modal-reservar');
            await renderTabReservar();
            showTab('mis-citas');
            return;
        }

        // Verificar si el cliente puede reservar más
        const estado2 = await llamarPuedeReservar();
        const pack2 = calcularEstadoPack(state.cliente, state.citas);
        const puedeMas = estado2.razon === 'ok' && pack2.por_reservar > 0;

        if (!puedeMas) {
            cerrarModal('modal-reservar');
            // Refrescar tab Reservar para que próxima visita parta limpia.
            await renderTabReservar();
            showTab('mis-citas');
            return;
        }

        // Calcular sugerencia: mismo día de semana, +7 días, misma hora.
        // Si no está libre, la helper busca el slot disponible más cercano.
        const sugerencia = calcularSugerencia(slotReservado);
        mostrarModoSugerencia(slotReservado, sugerencia, pack2.proximo_numero);
    } catch (e) {
        console.error('[app] error reservando/modificando cita:', e);
        err.textContent = esModif
            ? 'No se pudo modificar. Inténtalo de nuevo.'
            : 'No se pudo reservar. Inténtalo de nuevo.';
        err.hidden = false;
    } finally {
        btn.disabled = false;
        btn.textContent = esModif ? 'Sí, cambiar' : 'Sí, reservar';
    }
}

// ===================== Tab Mis citas =====================

// ───────────────────────────────────────────────────────────
// "Cómo empezamos esta clase" — 29/11/2026.
//
// Encabezado de Mis citas: en dos líneas, lo que se ha hecho DESDE LA
// CLASE ANTERIOR hasta ahora. Entrenos hechos sobre los pedidos,
// ejercicios activos en la rutina y apuntes de conducta por color.
// Aparece a partir de la segunda clase (necesita una clase pasada para
// tener desde dónde contar) y también cuando no hay próxima reservada:
// el deber entre clases no depende de que ya hayan reservado.
//
// Todo se calcula en el front con lo que ya está cargado al arrancar
// (_regsAnio, _progresoCache, state.rutinaFilas). Lo
// único que puede faltar son las conductas, que solo las carga la
// pestaña de progreso: se piden una vez y se repinta la tira.
// ───────────────────────────────────────────────────────────

let _rcCondPedidas = false;

// La clase más reciente que YA pasó. Vale 'realizada' y también
// 'confirmada' con fecha pasada: si Charly no la marcó todavía, la clase
// se dio igual y el resumen tiene que contar desde ahí.
function rcUltimaClasePasada(ahora) {
    return (state.citas || [])
        .filter((c) => c.estado !== 'cancelada')
        .filter((c) => _datetimeCita(c) < ahora)
        .sort((a, b) => _compararCitasAsc(b, a))[0] || null;
}

// Objetivo del tramo = mínimo semanal × (días del tramo / 7), contando
// solo desde que se asignó cada ejercicio. Mismo criterio que la tarjeta
// "cuánto entrenáis" de Mi progreso, para que los dos números cuadren.
function rcDatos(desdeMs) {
    const ahora = Date.now();
    const dias = Math.max(0, (ahora - desdeMs) / 86400000);

    // 30/11/2026 — Solo categoría "ejercicio". Antes entraba cualquier cosa
    // con mínimo semanal (hay cambios de rutina y tareas con frecuencia), y
    // entonces el "de N" hablaba de más cosas que el número de ejercicios de
    // al lado. Ahora los dos números hablan de lo mismo.
    const { hecho, pedido, extra, pct } = calcularCumplimiento(asignadosParaContar(), _regsAnio, { desdeMs, ahoraMs: ahora, cuenta: (a) => a.categoria === 'ejercicio' });
    const ejercicios = rutinaVigente().filter((f) => (f.ejercicios?.categoria || 'ejercicio') === 'ejercicio').length;

    const cond = { hay: false, verde: 0, amarillo: 0, rojo: 0, total: 0 };
    if (_condCache && _condCache.segs.length > 0) {
        cond.hay = true;
        const d = new Date(desdeMs);
        const corte = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        _condCache.regs.forEach((r) => {
            if (String(r.fecha) < corte) return;
            if (cond[r.color] === undefined) return;
            cond[r.color]++;
            cond.total++;
        });
    }

    return { dias: Math.round(dias), hecho, pedido, extra, pct, ejercicios, cond };
}

function rcFechaCorta(cita) {
    const [y, m, d] = String(cita.fecha).split('-').map(Number);
    if (!y || !m || !d) return '';
    return `${d} ${SEG_MESES_C[m - 1]}`;
}

// Devuelve el HTML de la tira, o '' si no hay nada que contar.
function rcTiraHTML(ahora) {
    const ultima = rcUltimaClasePasada(ahora);
    if (!ultima) return '';

    const desdeMs = _datetimeCita(ultima).getTime();
    const d = rcDatos(desdeMs);

    const desde = ultima.numero_clase != null
        ? `desde la clase ${ultima.numero_clase} · ${rcFechaCorta(ultima)}`
        : `desde el ${rcFechaCorta(ultima)}`;

    const items = [];

    // Verde al llegar al objetivo, rojo por debajo de la mitad, ámbar en medio.
    const pct = d.pct;
    const nivel = pct == null ? '' : (pct >= 100 ? 'ok' : (pct < 50 && d.dias >= 7 ? 'flojo' : 'medio'));

    if (d.pedido > 0) {
        items.push(`<span class="rc__it"><b class="rc__n--${nivel}">${d.hecho}</b><small>de ${d.pedido} ejercicios</small></span>`);
    } else if (d.hecho > 0) {
        items.push(`<span class="rc__it"><b>${d.hecho}</b><small>${d.hecho === 1 ? 'ejercicio hecho' : 'ejercicios hechos'}</small></span>`);
    }

    if (d.ejercicios > 0) {
        items.push(`<span class="rc__it"><b>${d.ejercicios}</b><small>en la rutina</small></span>`);
    }

    if (d.cond.hay) {
        const dots = d.cond.total > 0
            ? `<span class="rc__dots"><i class="rc__dot rc__dot--v"></i>${d.cond.verde}<i class="rc__dot rc__dot--a"></i>${d.cond.amarillo}<i class="rc__dot rc__dot--r"></i>${d.cond.rojo}</span>`
            : '';
        items.push(`<span class="rc__it"><b>${d.cond.total}</b><small>${d.cond.total === 1 ? 'apunte' : 'apuntes'}</small>${dots}</span>`);
    }

    if (items.length === 0) return '';

    const barra = pct != null
        ? `<span class="rc__bar"><i class="rc__bar--${nivel}" style="width:${pct}%"></i></span>`
        : '';

    return `
        <button type="button" class="rc" id="rc-tira" aria-label="Ver Mi progreso">
            <span class="rc__tit"><span>Cómo empezamos esta clase</span><span class="rc__desde">${escapeHTML(desde)}</span></span>
            <span class="rc__row">${items.join('')}</span>
            ${barra}
        </button>`;
}

// Las conductas solo las carga la pestaña de progreso. Si el cliente
// entra directo a Mis citas, se piden una vez y se repinta.
function rcPedirConductas() {
    if (_rcCondPedidas || _condCache) return;
    const perroId = state.perroSeleccionadoId;
    if (!perroId) return;
    _rcCondPedidas = true;
    cargarConductasPerro(perroId).then(() => {
        const panel = document.getElementById('tab-mis-citas');
        if (panel && !panel.hasAttribute('hidden')) renderTabMisCitas();
    }).catch(() => {});
}


function renderTabMisCitas() {
    const cont = document.getElementById('mis-citas-content');
    if (!cont) return;

    const ahora = new Date();
    const todayIso = ahora.toISOString().slice(0, 10);

    // Próximas (futuras o de hoy con hora futura) confirmadas, ordenadas asc
    const proximas = state.citas
        .filter((c) => c.estado === 'confirmada')
        .filter((c) => {
            if (c.fecha > todayIso) return true;
            if (c.fecha < todayIso) return false;
            // mismo día: comparar hora
            return _datetimeCita(c) >= ahora;
        })
        .sort(_compararCitasAsc);

    // Pasadas o realizadas (historial)
    const historial = state.citas
        .filter((c) => {
            if (c.estado === 'realizada') return true;
            if (c.estado === 'cancelada') return false;
            // confirmada en el pasado
            return _datetimeCita(c) < ahora;
        })
        .sort((a, b) => _compararCitasAsc(b, a));

    if (!proximas.length && !historial.length) {
        cont.innerHTML = `
            <div class="reservar-msg">
                <p>No tienes clases reservadas todavía.</p>
                <button type="button" class="btn-cta" id="ir-reservar-empty">Reservar próxima clase</button>
            </div>
        `;
        const btn = document.getElementById('ir-reservar-empty');
        if (btn) btn.addEventListener('click', () => showTab('reservar'));
        return;
    }

    const [destacada, ...resto] = proximas;
    const html = [];

    // Encabezado: cómo se llega a esta clase desde la anterior.
    const tira = rcTiraHTML(ahora);
    if (tira) html.push(tira);

    if (destacada) {
        html.push(`<h3 class="seccion-titulo">Próxima clase</h3>`);
        html.push(renderCitaDestacada(destacada, ahora));
    }
    if (resto.length) {
        html.push(`<h3 class="seccion-titulo">Próximas clases</h3>`);
        html.push(`<div class="cita-lista">${resto.map((c) => renderCitaItem(c, ahora)).join('')}</div>`);
    }
    if (historial.length) {
        html.push(`
            <details class="historial">
                <summary class="historial__summary">Historial (${historial.length})</summary>
                <div class="cita-lista cita-lista--hist">
                    ${historial.map((c) => renderCitaHistorial(c)).join('')}
                </div>
            </details>
        `);
    }

    cont.innerHTML = html.join('');

    // La tira lleva al detalle: Mi progreso.
    document.getElementById('rc-tira')?.addEventListener('click', () => {
        showTab('rutina');
        cambiarRutinaModo('progreso');
    });
    rcPedirConductas();

    // Wire up botones cancelar
    cont.querySelectorAll('[data-cancelar-cita]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.cancelarCita;
            const cita = state.citas.find((c) => c.id === id);
            if (cita) abrirModalCancelar(cita);
        });
    });

    // Wire up botones modificar
    cont.querySelectorAll('[data-modificar-cita]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const id = btn.dataset.modificarCita;
            const cita = state.citas.find((c) => c.id === id);
            if (cita) iniciarModificarCita(cita);
        });
    });
}

function renderCitaDestacada(cita, ahora) {
    const dt = _datetimeCita(cita);
    const fecha = formatearFechaLarga(cita.fecha).toUpperCase();
    const hora = (cita.hora || '').substring(0, 5);
    const cuanto = cuantoFalta(dt, ahora);
    const horasFaltan = (dt - ahora) / 36e5;
    const cancelable = horasFaltan > 48;
    return `
        <article class="cita-destacada">
            ${cita.numero_clase != null ? `<span class="cita-numero">Clase ${cita.numero_clase}</span>` : ''}
            <p class="cita-destacada__fecha">${escapeHTML(fecha)}</p>
            <p class="cita-destacada__hora">${escapeHTML(hora)}</p>
            <p class="cita-destacada__cuanto">${escapeHTML(cuanto)}</p>
            <span class="badge badge--ok">Confirmada</span>
            ${cancelable
                ? `<div class="cita-destacada__acciones">
                       <button type="button" class="cita-modificar-btn" data-modificar-cita="${escapeHTML(cita.id)}">Cambiar fecha</button>
                       <button type="button" class="cita-cancelar-btn" data-cancelar-cita="${escapeHTML(cita.id)}">Cancelar</button>
                   </div>`
                : `<p class="cita-destacada__nota">Para cambios, escribe al ${TELEFONO_PUBLICO}</p>`}
        </article>
    `;
}

function renderCitaItem(cita, ahora) {
    const dt = _datetimeCita(cita);
    const fecha = formatearFechaLarga(cita.fecha).toUpperCase();
    const hora = (cita.hora || '').substring(0, 5);
    const cuanto = cuantoFalta(dt, ahora);
    const horasFaltan = (dt - ahora) / 36e5;
    const cancelable = horasFaltan > 48;
    return `
        <article class="cita-item">
            <div class="cita-item__main">
                <p class="cita-item__fecha">${cita.numero_clase != null ? `<span class="cita-numero cita-numero--inline">Clase ${cita.numero_clase}</span> · ` : ''}${escapeHTML(fecha)} · ${escapeHTML(hora)}</p>
                <p class="cita-item__cuanto">${escapeHTML(cuanto)}</p>
            </div>
            ${cancelable
                ? `<div class="cita-item__acciones">
                       <button type="button" class="cita-modificar-btn cita-modificar-btn--small" data-modificar-cita="${escapeHTML(cita.id)}">Cambiar</button>
                       <button type="button" class="cita-cancelar-btn cita-cancelar-btn--small" data-cancelar-cita="${escapeHTML(cita.id)}">Cancelar</button>
                   </div>`
                : ''}
        </article>
    `;
}

function renderCitaHistorial(cita) {
    const fecha = formatearFechaLarga(cita.fecha).toUpperCase();
    const hora = (cita.hora || '').substring(0, 5);
    const icono = cita.estado === 'realizada' ? '✅' : cita.estado === 'cancelada' ? '❌' : '·';
    const resumen = (cita.resumen_cliente || '').trim();
    const bloqueResumen = resumen
        ? `<div class="cita-resumen">
               <p class="cita-resumen__titulo">Resumen de la clase</p>
               <button type="button" class="cita-oir" data-oir-resumen>${_JAIME_SPEAK_SVG}<span>Escuchar</span></button>
               <p class="cita-resumen__texto">${escapeHTML(resumen)}</p>
               ${cita.resumen_creado_en
                   ? `<p class="cita-resumen__fecha">Publicado el ${escapeHTML(formatearFechaPublicacion(cita.resumen_creado_en))}</p>`
                   : ''}
           </div>`
        : '';
    return `
        <article class="cita-item cita-item--hist${resumen ? ' cita-item--con-resumen' : ''}">
            <span class="cita-item__icono">${icono}</span>
            <p class="cita-item__fecha">${cita.numero_clase != null ? `<span class="cita-numero cita-numero--hist">Clase ${cita.numero_clase}</span> ` : ''}${escapeHTML(fecha)} · ${escapeHTML(hora)}</p>
            ${bloqueResumen}
        </article>
    `;
}

// 'YYYY-MM-DDTHH:MM:SS+00:00' → '12 de junio de 2026'. Sólo la parte de
// fecha, en español de España, para el sello "Publicado el …".
function formatearFechaPublicacion(iso) {
    if (!iso || typeof iso !== 'string') return '';
    const [y, m, d] = iso.split('T')[0].split('-').map(Number);
    if (!y || !m || !d) return '';
    return `${d} de ${SEG_MESES[m - 1].toLowerCase()} de ${y}`;
}

function abrirModalCancelar(cita) {
    state.citaACancelar = cita;
    const fecha = formatearFechaLarga(cita.fecha).toUpperCase();
    const hora = (cita.hora || '').substring(0, 5);
    setText('modal-cancelar-slot', `${fecha} · ${hora}`);
    const err = document.getElementById('modal-cancelar-error');
    err.textContent = '';
    err.hidden = true;
    abrirModal('modal-cancelar');
}

function extraerYouTubeId(url) {
    if (!url) return null;
    const m = String(url).trim().match(
        /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
    );
    return m ? m[1] : null;
}

// Una ficha puede llevar varios videos: enlaces separados por espacios en
// video_url. Se muestran en ese orden, sin repetir.
function extraerYouTubeIds(texto) {
    const ids = String(texto || '').split(/\s+/).map(extraerYouTubeId).filter(Boolean);
    return [...new Set(ids)];
}

// ────────────────────────────────────────────────────────────
// Tarea-lista: el cliente escribe entre 3 y 6 ítems libres para
// tareas de categoría 'tarea'. Guarda en ejercicios_asignados.parametros
// como { items: [...] }. Autoguardado con debounce 800ms; flush al
// cerrar el modal para no perder lo escrito.
// ────────────────────────────────────────────────────────────

const TAREA_LISTA_MIN = 3;
const TAREA_LISTA_MAX = 6;
const TAREA_LISTA_DEBOUNCE_MS = 800;
const TAREA_LISTA_MAX_CHARS = 200;

const _tareaListaCtx = {
    asignadoId: null,
    items: [],
    saveTimer: null,
    saving: false,
};

function abrirTareaLista(asignadoId, parametros) {
    _tareaListaCtx.asignadoId = asignadoId;
    // Tomamos items del jsonb si vienen como array de strings.
    const raw = (parametros && Array.isArray(parametros.items)) ? parametros.items : [];
    _tareaListaCtx.items = raw.filter((x) => typeof x === 'string').slice(0, TAREA_LISTA_MAX);
    if (_tareaListaCtx.items.length === 0) {
        // Pre-llenar con 3 ítems vacíos para guiar al usuario.
        _tareaListaCtx.items = ['', '', ''];
    }
    document.getElementById('tarea-lista').hidden = false;
    renderTareaLista();
}

function cerrarTareaLista() {
    flushGuardarTareaLista();
    document.getElementById('tarea-lista').hidden = true;
    _tareaListaCtx.asignadoId = null;
    _tareaListaCtx.items = [];
}

function renderTareaLista() {
    const cont = document.getElementById('tarea-lista-items');
    const btnAdd = document.getElementById('tarea-lista-add');
    const estado = document.getElementById('tarea-lista-estado');
    if (!cont || !btnAdd || !estado) return;

    const items = _tareaListaCtx.items;
    const n = items.length;

    cont.innerHTML = items.map((texto, i) => {
        const esPrimero = i === 0;
        const esUltimo  = i === n - 1;
        return `
            <li class="tarea-item" data-index="${i}">
                <span class="tarea-item__num">${i + 1}</span>
                <input
                    class="tarea-item__input"
                    type="text"
                    maxlength="${TAREA_LISTA_MAX_CHARS}"
                    placeholder="Escribe aquí cada ítem"
                    value="${escapeAttr(texto)}"
                    data-action="edit">
                <button type="button" class="tarea-item__btn" data-action="up" aria-label="Subir ítem" ${esPrimero ? 'disabled' : ''}>↑</button>
                <button type="button" class="tarea-item__btn" data-action="down" aria-label="Bajar ítem" ${esUltimo ? 'disabled' : ''}>↓</button>
                <button type="button" class="tarea-item__btn tarea-item__btn--del" data-action="del" aria-label="Borrar ítem">✕</button>
            </li>
        `;
    }).join('');

    btnAdd.disabled = (n >= TAREA_LISTA_MAX);
    btnAdd.textContent = (n >= TAREA_LISTA_MAX) ? `Máximo ${TAREA_LISTA_MAX} ítems` : '+ Agregar ítem';

    const completados = items.filter((s) => s && s.trim().length > 0).length;
    estado.classList.remove('tarea-lista__estado--pendiente', 'tarea-lista__estado--lista', 'tarea-lista__estado--saving');
    if (_tareaListaCtx.saving) {
        estado.textContent = 'Guardando…';
        estado.classList.add('tarea-lista__estado--saving');
    } else if (completados >= TAREA_LISTA_MIN) {
        estado.textContent = `Lista lista (${completados} ítems guardados).`;
        estado.classList.add('tarea-lista__estado--lista');
    } else {
        const faltan = TAREA_LISTA_MIN - completados;
        estado.textContent = `Te faltan ${faltan} ${faltan === 1 ? 'ítem' : 'ítems'} para que la lista quede lista.`;
        estado.classList.add('tarea-lista__estado--pendiente');
    }
}

function escapeAttr(s) {
    return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function bindTareaLista() {
    const sec = document.getElementById('tarea-lista');
    const btnAdd = document.getElementById('tarea-lista-add');
    if (!sec || !btnAdd) return;

    btnAdd.addEventListener('click', () => {
        if (_tareaListaCtx.items.length >= TAREA_LISTA_MAX) return;
        _tareaListaCtx.items.push('');
        renderTareaLista();
        // foco al input recién creado
        const last = sec.querySelector('.tarea-item:last-child .tarea-item__input');
        if (last) last.focus();
        // No guardamos todavía: un ítem vacío no se persiste.
    });

    // Event delegation: editar, subir, bajar, borrar.
    sec.addEventListener('input', (ev) => {
        const inp = ev.target.closest('input[data-action="edit"]');
        if (!inp) return;
        const i = Number(inp.closest('.tarea-item')?.dataset.index);
        if (!Number.isInteger(i)) return;
        _tareaListaCtx.items[i] = inp.value.slice(0, TAREA_LISTA_MAX_CHARS);
        // No re-renderizar acá (perdemos foco del usuario). Solo programar save.
        programarGuardarTareaLista();
    });

    sec.addEventListener('click', (ev) => {
        const btn = ev.target.closest('button[data-action]');
        if (!btn) return;
        const li = btn.closest('.tarea-item');
        if (!li) return;
        const i = Number(li.dataset.index);
        if (!Number.isInteger(i)) return;
        const act = btn.dataset.action;

        if (act === 'up' && i > 0) {
            [_tareaListaCtx.items[i - 1], _tareaListaCtx.items[i]] =
                [_tareaListaCtx.items[i], _tareaListaCtx.items[i - 1]];
            renderTareaLista();
            programarGuardarTareaLista();
        } else if (act === 'down' && i < _tareaListaCtx.items.length - 1) {
            [_tareaListaCtx.items[i + 1], _tareaListaCtx.items[i]] =
                [_tareaListaCtx.items[i], _tareaListaCtx.items[i + 1]];
            renderTareaLista();
            programarGuardarTareaLista();
        } else if (act === 'del') {
            _tareaListaCtx.items.splice(i, 1);
            renderTareaLista();
            programarGuardarTareaLista();
        }
    });
}

function programarGuardarTareaLista() {
    if (_tareaListaCtx.saveTimer) clearTimeout(_tareaListaCtx.saveTimer);
    _tareaListaCtx.saveTimer = setTimeout(guardarTareaLista, TAREA_LISTA_DEBOUNCE_MS);
}

function flushGuardarTareaLista() {
    if (_tareaListaCtx.saveTimer) {
        clearTimeout(_tareaListaCtx.saveTimer);
        _tareaListaCtx.saveTimer = null;
        // Disparar el guardado inmediato (best-effort, sin await aquí porque
        // el cierre del modal no debe bloquear).
        guardarTareaLista().catch((e) => console.error('[tarea-lista] flush err:', e));
    }
}

async function guardarTareaLista() {
    _tareaListaCtx.saveTimer = null;
    const id = _tareaListaCtx.asignadoId;
    if (!id) return;

    // Items normalizados: trimear + filtrar vacíos para la persistencia.
    // En memoria conservamos los vacíos para no perder filas mientras el
    // usuario está editando.
    const limpios = _tareaListaCtx.items
        .map((s) => (typeof s === 'string' ? s.trim() : ''))
        .filter((s) => s.length > 0)
        .slice(0, TAREA_LISTA_MAX);

    const nuevoParametros = (limpios.length === 0)
        ? null
        : { items: limpios };

    _tareaListaCtx.saving = true;
    renderTareaLista();

    try {
        const { error } = await supabase
            .from('ejercicios_asignados')
            .update({ parametros: nuevoParametros })
            .eq('id', id);
        if (error) throw error;
    } catch (e) {
        console.error('[tarea-lista] error guardando:', e);
        toast('No pudimos guardar la lista. Reintentá.', 'error');
    } finally {
        _tareaListaCtx.saving = false;
        // re-render para actualizar el estado visual (sin re-pintar inputs)
        const estado = document.getElementById('tarea-lista-estado');
        if (estado && !estado.classList.contains('tarea-lista__estado--saving')) {
            // pisa "Guardando…" con el texto definitivo
            renderTareaLista();
        }
    }
}

// Trae el row de ejercicios_asignados con su jsonb parametros. Lo usa
// abrirModalEjercicio para inicializar la lista cuando es una tarea.
async function fetchAsignadoParametros(asignadoId) {
    try {
        const { data, error } = await supabase
            .from('ejercicios_asignados')
            .select('parametros')
            .eq('id', asignadoId)
            .maybeSingle();
        if (error) {
            console.error('[tarea-lista] error fetch parametros:', error);
            return null;
        }
        return data?.parametros || null;
    } catch (e) {
        console.error('[tarea-lista] crash fetch parametros:', e);
        return null;
    }
}

// Los entrenos se marcan en un solo sitio: «Empezar» o la huella de la tarjeta.
// La ficha solo añade nota o vídeo a uno de hoy (Charly, 30/12/2026). Lo que no
// se puede marcar en otro lado (un paso anterior, una escalera terminada, o si
// el entreno guiado no ha cargado) devuelve null y se sigue apuntando desde la ficha.
function dondeSeMarca(asignadoId) {
    const filas = state.rutinaFilas || [], fila = filas.find((f) => f.id === asignadoId);
    if (!fila || filas.some((f) => f.progresa_de === asignadoId)) return null;
    const prog = _progresoCache.get(asignadoId);
    if (prog?.se_entrena === false) return prog.se_usa ? 'uso' : null;
    if (esEscalera(fila) && _escaleraCache.has(asignadoId)) return _escaleraCache.get(asignadoId).completa ? null : 'huella';
    if (fila.ejercicios?.categoria === 'cambio_rutina') return 'huella';
    return window.PdliEntreno?.entra(asignadoId) ? 'empezar' : null;
}
const MARCA_TXT = {
    empezar: 'Para marcarlo, toca «Empezar», arriba de la lista. Después podrás añadirle aquí una nota o un vídeo.',
    huella: 'Para marcarlo, toca la huella de su tarjeta. Después podrás añadirle aquí una nota o un vídeo.',
    uso: 'Se anota cuando lo usáis, desde su tarjeta.',
};
// El último de hoy al que todavía le falta la nota o el vídeo.
function entrenoSinCompletar() {
    return (_misEntrenosCache || []).find((r) => esDeHoyLocal(r.registrado_en)
        && r.datos_registro?.tipo !== 'uso' && (!r.nota || !r.video_path)) || null;
}
function pintarBotonReportar(asignadoId) {
    const btn = document.getElementById('btn-reportar-entreno'), aviso = document.getElementById('tope-hoy'), donde = document.getElementById('marca-donde');
    if (!btn || !aviso) return;
    const row = _progresoCache.get(asignadoId), tope = topeHoy(row), modo = dondeSeMarca(asignadoId);
    const hoy = _progresoDia === formatearFechaLocal(new Date()) && Number(row?.count_dia || 0) > 0;
    aviso.hidden = !tope;
    if (donde) { donde.hidden = !modo || hoy || tope; donde.textContent = MARCA_TXT[modo] || ''; }
    btn.classList.toggle('btn-primary', !modo && !tope);
    btn.classList.toggle('btn-secondary', !!modo || tope);
    if (modo || tope) {
        const sinFicha = !modo && ['tarea', 'cambio_rutina'].includes(row?.categoria);
        btn.hidden = modo === 'uso' || sinFicha || !entrenoSinCompletar();
        btn.textContent = 'Añadir nota o vídeo';
    } else {
        btn.hidden = false;
        btn.textContent = hoy ? 'Reportar otro entreno' : 'Reportar entreno';
    }
}

function abrirModalEjercicio(ej, ejercicioAsignadoId) {
    setText('modal-ejercicio-titulo', ej.nombre || 'Ejercicio');
    const desc = document.getElementById('modal-ejercicio-desc');
    if (ej.descripcion && ej.descripcion.trim()) {
        desc.textContent = ej.descripcion;
        desc.removeAttribute('hidden');
    } else {
        desc.setAttribute('hidden', '');
    }
    // "Cómo se hace": instructivo largo del tutor. Solo si tiene texto.
    // textContent escapa el contenido; los saltos de línea se preservan con
    // white-space: pre-line en el CSS de la sección.
    const comoBox = document.getElementById('modal-ejercicio-comosehace');
    const comoCuerpo = document.getElementById('modal-ejercicio-comosehace-cuerpo');
    if (comoBox && comoCuerpo) {
        if (ej.como_se_hace && ej.como_se_hace.trim()) {
            comoCuerpo.textContent = ej.como_se_hace;
            comoBox.removeAttribute('hidden');
        } else {
            comoCuerpo.textContent = '';
            comoBox.setAttribute('hidden', '');
        }
    }
    const videoBox = document.getElementById('modal-ejercicio-video');
    const ytIds = extraerYouTubeIds(ej.video_url);
    const ytVertical = (id) => String(ej.video_url).includes(`shorts/${id}`) ? 'data-vertical="1" ' : '';
    if (ytIds.length) {
        videoBox.innerHTML = ytIds.map((ytId, i) => `<div class="modal-ejercicio__video-marco"><iframe ${ytVertical(ytId)}src="https://www.youtube-nocookie.com/embed/${ytId}?enablejsapi=1" title="Video del ejercicio${i ? ` ${i + 1}` : ''}" loading="${i ? 'lazy' : 'eager'}" frameborder="0" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`).join('');
        videoBox.removeAttribute('hidden');
    } else {
        videoBox.innerHTML = '';
        videoBox.setAttribute('hidden', '');
    }
    const inst = document.getElementById('modal-ejercicio-instrucciones');
    if (ej.instrucciones && ej.instrucciones.trim()) {
        inst.textContent = ej.instrucciones;
        inst.classList.remove('modal-ejercicio__instrucciones--vacio');
    } else {
        inst.textContent = 'Tu adiestrador todavía no ha añadido una explicación detallada para este ejercicio.';
        inst.classList.add('modal-ejercicio__instrucciones--vacio');
    }

    // El tipo manda: solo las tareas de tipo "lista" abren la lista de ítems.
    // Las de tipo "montaje" se resuelven enteras en la tarjeta (✓ y fotos), y
    // las de tipo "práctica" usan el flujo normal.
    const _progModal = _progresoCache.get(ejercicioAsignadoId);
    const _tipoTarea = _progModal?.tipo_tarea
        || ((ej.categoria === 'tarea') ? 'practica' : null);
    const esTarea = (ej.categoria === 'tarea') && (_tipoTarea === 'lista');
    const esMontajeModal = (ej.categoria === 'tarea') && (_tipoTarea === 'montaje');
    const seccionProgreso = document.getElementById('ejercicio-progreso');
    const seccionMisEntrenos = document.getElementById('mientreno');
    const btnReportar = document.getElementById('btn-reportar-entreno');
    const seccionTarea = document.getElementById('tarea-lista');
    const seccionHerramienta = document.getElementById('herramienta-estado');
    const esHerramienta = (ej.categoria === 'herramienta');

    if (seccionHerramienta) seccionHerramienta.hidden = true;
    if (esHerramienta || esMontajeModal) {
        // La pregunta "¿ya la tienes?", el ✓ y las fotos viven ahora en la
        // propia tarjeta: aquí solo queda la explicación del ejercicio.
        if (seccionProgreso) seccionProgreso.hidden = true;
        if (seccionMisEntrenos) seccionMisEntrenos.hidden = true;
        if (btnReportar) btnReportar.hidden = true;
        if (seccionTarea) seccionTarea.hidden = true;
    } else if (esTarea) {
        // Ocultamos progreso / mis entrenos / reportar. Mostramos tarea-lista.
        if (seccionProgreso) seccionProgreso.hidden = true;
        if (seccionMisEntrenos) seccionMisEntrenos.hidden = true;
        if (btnReportar) btnReportar.hidden = true;
        // Cargamos parametros de la DB (no usamos cache de progreso porque
        // ese cache no incluye parametros).
        if (seccionTarea) {
            // Mostramos en estado "cargando" mínimo (placeholder con 3 vacíos)
            // hasta que llegue el fetch.
            abrirTareaLista(ejercicioAsignadoId, null);
            fetchAsignadoParametros(ejercicioAsignadoId).then((params) => {
                if (_tareaListaCtx.asignadoId !== ejercicioAsignadoId) return; // cambió modal
                abrirTareaLista(ejercicioAsignadoId, params);
            });
        }
    } else {
        if (seccionTarea) seccionTarea.hidden = true;
        if (btnReportar) btnReportar.hidden = false;
        _misEntrenosCache = [];
        pintarBotonReportar(ejercicioAsignadoId);
        renderProgresoEnModal(ejercicioAsignadoId);
        cargarMisEntrenos(ejercicioAsignadoId);
    }

    if (esTarea || esMontajeModal || esHerramienta) ['tope-hoy', 'marca-donde'].forEach((id) => { document.getElementById(id).hidden = true; });
    renderPautaEjercicio(ejercicioAsignadoId);
    abrirModal('modal-ejercicio-detalle');
    // Las notas del canal "+ Añadir nota" se quitaron; el cliente deja notas
    // solo al completar un entreno de hoy. Pero el flujo de reporte necesita saber qué
    // ejercicio está abierto, así que conservamos la asignación.
    _ejercicioModalActualId = ejercicioAsignadoId;
}

async function confirmarCancelacion() {
    const cita = state.citaACancelar;
    if (!cita) return;
    const btn = document.getElementById('modal-cancelar-confirmar');
    const err = document.getElementById('modal-cancelar-error');
    btn.disabled = true;
    btn.textContent = 'Cancelando…';
    err.hidden = true;

    try {
        // 1) UPDATE cita estado='cancelada'
        const { error: upErr } = await supabase
            .from('citas')
            .update({ estado: 'cancelada' })
            .eq('id', cita.id);
        if (upErr) throw upErr;

        // 2) DELETE bloqueo "Auto: cita {id}"
        const { error: delErr } = await supabase
            .from('bloqueos')
            .delete()
            .eq('motivo', `Auto: cita ${cita.id}`);
        if (delErr) {
            console.warn('[app] No se pudo borrar el bloqueo Auto: cita ' + cita.id, delErr);
        }

        cerrarModal('modal-cancelar');
        toast('Cita cancelada');
        state.citaACancelar = null;
        state.citas = await cargarCitasCliente();
        renderTabMisCitas();
    } catch (e) {
        console.error('[app] error cancelando cita:', e);
        err.textContent = 'No se pudo cancelar. Inténtalo de nuevo.';
        err.hidden = false;
    } finally {
        btn.disabled = false;
        btn.textContent = 'Sí, cancelar';
    }
}

// ===================== Foto del perro =====================

function abrirModalFoto() {
    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    if (!perro) return;
    setText('modal-foto-nombre', perro.nombre || 'tu perro');
    state.fotoSeleccionada = null;
    const preview = document.getElementById('foto-preview');
    const previewImg = document.getElementById('foto-preview-img');
    const guardar = document.getElementById('foto-guardar');
    const err = document.getElementById('foto-error');
    const input = document.getElementById('foto-input');
    guardar.textContent = 'Guardar foto';
    preview.setAttribute('hidden', '');
    previewImg.removeAttribute('src');
    guardar.disabled = true;
    err.hidden = true;
    err.textContent = '';
    input.value = '';
    abrirModal('modal-foto');
}

function pintarParrafosFicha(contenedorId, texto) {
    const el = document.getElementById(contenedorId);
    if (!el) return;
    el.innerHTML = '';
    (texto || '').split(/\n\n+/).forEach((par) => {
        const t = par.trim();
        if (!t) return;
        const p = document.createElement('p');
        p.textContent = t;
        el.appendChild(p);
    });
}

async function abrirModalFichaProtocolo() {
    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    if (!perro || !perro.protocolo_principal) return;
    const tituloEl = document.getElementById('modal-ficha-titulo');
    tituloEl.textContent = 'Cargando…';
    ['modal-ficha-trabajo','modal-ficha-reconocer','modal-ficha-clases','modal-ficha-consejos']
        .forEach((id) => pintarParrafosFicha(id, ''));
    abrirModal('modal-ficha-protocolo');
    try {
        const { data, error } = await supabase
            .from('protocolos_fichas')
            .select('titulo, que_trabajamos, como_reconocerlo, clases_estimadas, consejos')
            .eq('clave', perro.protocolo_principal)
            .maybeSingle();
        if (error) throw error;
        if (!data) {
            tituloEl.textContent = (PROTOCOLOS_LABEL[perro.protocolo_principal] || 'Tu plan de trabajo');
            pintarParrafosFicha('modal-ficha-trabajo', 'Pronto encontrarás aquí más información sobre este trabajo.');
            return;
        }
        tituloEl.textContent = data.titulo || 'Tu plan de trabajo';
        pintarParrafosFicha('modal-ficha-trabajo', data.que_trabajamos);
        pintarParrafosFicha('modal-ficha-reconocer', data.como_reconocerlo);
        pintarParrafosFicha('modal-ficha-clases', data.clases_estimadas);
        pintarParrafosFicha('modal-ficha-consejos', data.consejos);
    } catch (e) {
        console.error('[ficha protocolo]', e);
        tituloEl.textContent = (PROTOCOLOS_LABEL[perro.protocolo_principal] || 'Tu plan de trabajo');
        pintarParrafosFicha('modal-ficha-trabajo', 'No se pudo cargar la información ahora. Prueba de nuevo dentro de un rato.');
    }
}

// ───────────────────────────────────────────────────────────
// Modal Añadir Perro (Bloque 4: solo UI, sin INSERT todavía)
// ───────────────────────────────────────────────────────────

function abrirModalAgregarPerro() {
    const form = document.getElementById('form-agregar-perro');
    if (form) form.reset();
    // form.reset() vacia los campos pero no vuelve a habilitar los selectores
    // de edad ni repone el rotulo, que dependen de la fecha de nacimiento.
    limitarFechasAHoy();
    sincronizarEdadAprox('agregar-perro');
    const err = document.getElementById('agregar-perro-error');
    if (err) { err.textContent = ''; err.hidden = true; }
    const btn = document.getElementById('agregar-perro-guardar');
    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Guardar';
    }
    abrirModal('modal-agregar-perro');
    setTimeout(() => {
        const primer = document.getElementById('agregar-perro-nombre');
        if (primer) primer.focus();
    }, 50);
}

function validarFormAgregarPerro() {
    const nombre = (document.getElementById('agregar-perro-nombre')?.value || '').trim();
    const raza   = (document.getElementById('agregar-perro-raza')?.value   || '').trim();
    const peso   = document.getElementById('agregar-perro-peso')?.value   || '';
    const nac    = document.getElementById('agregar-perro-nacimiento')?.value || '';
    const aprox  = leerEdadPar('agregar-perro-anios', 'agregar-perro-meses');
    // Vale con una de las dos: la fecha de nacimiento o la edad aproximada.
    const hayEdad = nac !== '' || aprox !== null;
    const ok = nombre.length > 0
            && raza.length > 0
            && hayEdad
            && peso !== '' && parseFloat(peso) > 0;
    const btn = document.getElementById('agregar-perro-guardar');
    if (btn) btn.disabled = !ok;
    return ok;
}

async function onSubmitAgregarPerro(ev) {
    ev.preventDefault();
    if (!validarFormAgregarPerro()) return;

    const clienteId = state.usuarioCliente?.cliente_id;
    const err = document.getElementById('agregar-perro-error');
    const btn = document.getElementById('agregar-perro-guardar');

    if (!clienteId) {
        if (err) {
            err.textContent = 'No hemos podido identificar tu sesión. Vuelve a entrar e inténtalo de nuevo.';
            err.hidden = false;
        }
        return;
    }

    const nombre = document.getElementById('agregar-perro-nombre').value.trim();
    const raza   = document.getElementById('agregar-perro-raza').value.trim();
    const peso   = parseFloat(document.getElementById('agregar-perro-peso').value);
    const nacimiento = document.getElementById('agregar-perro-nacimiento').value || null;
    const adopcion   = document.getElementById('agregar-perro-adopcion').value || null;
    const edadAprox  = nacimiento ? null : leerEdadPar('agregar-perro-anios', 'agregar-perro-meses');

    const proximaPrioridad = (state.perros || []).reduce(
        (max, p) => Math.max(max, p.prioridad || 0),
        0
    ) + 1;

    if (err) { err.textContent = ''; err.hidden = true; }
    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Guardando…';
    }

    try {
        const { data, error } = await supabase
            .from('perros')
            .insert({
                cliente_id: clienteId,
                nombre,
                raza,
                fecha_nacimiento: nacimiento,
                fecha_adopcion: adopcion,
                edad_aprox_meses: edadAprox,
                peso_kg: peso,
                prioridad: proximaPrioridad,
            })
            .select()
            .single();

        if (error) throw error;

        // Refrescar lista local (ya ordenada por prioridad gracias al Bloque 3)
        state.perros = await cargarPerros();

        // Marcar el nuevo perro como seleccionado para que el cliente lo vea
        if (data?.id) {
            state.perroSeleccionadoId = data.id;
            sessionStorage.setItem(STORAGE_PERRO_KEY, data.id);
        }
        renderSelectorPerros();
        await renderRutinaPerroSeleccionado();

        cerrarModal('modal-agregar-perro');
        toast('Perro añadido');
        if (window.PdliFotos?.listo()) window.PdliFotos.presentar();
    } catch (e) {
        console.error('[agregar-perro] error:', e);
        if (err) {
            err.textContent = 'No hemos podido guardar. Inténtalo de nuevo.';
            err.hidden = false;
        }
        if (btn) {
            btn.disabled = false;
            btn.textContent = 'Guardar';
        }
    }
}

function bindFormAgregarPerro() {
    const form = document.getElementById('form-agregar-perro');
    if (!form) return;
    ['agregar-perro-nombre','agregar-perro-raza','agregar-perro-peso',
     'agregar-perro-nacimiento','agregar-perro-adopcion',
     'agregar-perro-anios','agregar-perro-meses']
        .forEach((id) => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener('input', validarFormAgregarPerro);
                el.addEventListener('change', validarFormAgregarPerro);
            }
        });
    document.getElementById('agregar-perro-nacimiento')?.addEventListener('change', () => {
        sincronizarEdadAprox('agregar-perro');
        validarFormAgregarPerro();
    });
    limitarFechasAHoy();
    form.addEventListener('submit', onSubmitAgregarPerro);
}

// ────────────────────────────────────────────────────────────
// Edición de "mis datos" (cliente) y "datos del perro"
// Dos modales independientes con patrón Guardar/Cancelar +
// botón disabled hasta detectar cambios reales (comparación contra
// snapshot inicial). Re-render del saludo o del hero al guardar.
// ────────────────────────────────────────────────────────────

// Snapshots de los valores iniciales para detectar cambios.
let _editCliCtx = { snapshot: null };
let _editPerroCtx = { snapshot: null, perroId: null };

// Campos editables del cliente y sus IDs de input.
const EDIT_CLI_FIELDS = [
    { col: 'nombre',    id: 'edit-cli-nombre',    tipo: 'text' },
    { col: 'apellido1', id: 'edit-cli-apellido1', tipo: 'text' },
    { col: 'apellido2', id: 'edit-cli-apellido2', tipo: 'text' },
    { col: 'telefono',  id: 'edit-cli-telefono',  tipo: 'text' },
    { col: 'email',     id: 'edit-cli-email',     tipo: 'text' },
    { col: 'direccion', id: 'edit-cli-direccion', tipo: 'text' },
    { col: 'ubicacion_maps', id: 'edit-cli-ubicacion-maps', tipo: 'text' },
    { col: 'zona',      id: 'edit-cli-zona',      tipo: 'text' },
];

// Validación suave para enlaces de Maps: si no empieza por http(s), anteponer
// https://. Los links de Maps tienen mil formatos (maps.app.goo.gl,
// google.com/maps, goo.gl/maps) — solo garantizamos que sea abrible.
function normalizarUrlMaps(valor) {
    const s = (valor || '').trim();
    if (!s) return s;
    return /^https?:\/\//i.test(s) ? s : 'https://' + s;
}

// Campos editables del perro.
const EDIT_PERRO_FIELDS = [
    { col: 'nombre',        id: 'edit-perro-nombre',        tipo: 'text' },
    { col: 'raza',          id: 'edit-perro-raza',          tipo: 'text' },
    { col: 'fecha_nacimiento', id: 'edit-perro-nacimiento', tipo: 'date' },
    { col: 'fecha_adopcion',   id: 'edit-perro-adopcion',   tipo: 'date' },
    // Par de selectores años+meses que viaja como un solo entero de meses.
    { col: 'edad_aprox_meses', id: 'edit-perro-anios', tipo: 'edadpar',
      idAnios: 'edit-perro-anios', idMeses: 'edit-perro-meses' },
    { col: 'peso_kg',       id: 'edit-perro-peso',          tipo: 'num' },
    { col: 'es_ppp',        id: 'edit-perro-ppp',           tipo: 'bool' },
    { col: 'problematica',  id: 'edit-perro-problematica',  tipo: 'text' },
    { col: 'descripcion',   id: 'edit-perro-descripcion',   tipo: 'text' },
    { col: 'metodo_previo', id: 'edit-perro-metodo-previo', tipo: 'text' },
];

// Lee un campo del input según su tipo, devuelve valor normalizado
// listo para comparar/persistir. Strings vacíos → null.
function leerCampo(field) {
    if (field.tipo === 'edadpar') return leerEdadPar(field.idAnios, field.idMeses);
    const el = document.getElementById(field.id);
    if (!el) return null;
    if (field.tipo === 'bool') return Boolean(el.checked);
    const raw = (el.value || '').trim();
    if (raw === '') return null;
    if (field.tipo === 'int') {
        const n = Number(raw);
        return (Number.isFinite(n) && Number.isInteger(n)) ? n : null;
    }
    if (field.tipo === 'num') {
        const n = Number(raw);
        return Number.isFinite(n) ? n : null;
    }
    return raw;
}

// Normaliza un valor del row (DB) al formato que devolvería leerCampo,
// para comparar de forma consistente. null/'' → null. booleanos quedan.
function normalizarValor(val, tipo) {
    if (tipo === 'bool') return Boolean(val);
    if (val === null || val === undefined) return null;
    if (tipo === 'date') return String(val).slice(0, 10);
    if (typeof val === 'string') {
        const trimmed = val.trim();
        return trimmed === '' ? null : trimmed;
    }
    if (tipo === 'int' || tipo === 'edadpar') return Number.isInteger(val) ? val : null;
    if (tipo === 'num') return Number.isFinite(Number(val)) ? Number(val) : null;
    return val;
}

// Pre-rellena los inputs del modal con los valores actuales y guarda
// el snapshot para detectar cambios.
function cargarFormulario(fields, fuente, snapshot) {
    fields.forEach((f) => {
        const val = fuente?.[f.col];
        if (f.tipo === 'edadpar') {
            snapshot[f.col] = normalizarValor(val, f.tipo);
            ponerEdadPar(f.idAnios, f.idMeses, snapshot[f.col]);
            return;
        }
        const el = document.getElementById(f.id);
        if (!el) return;
        snapshot[f.col] = normalizarValor(val, f.tipo);
        if (f.tipo === 'bool') {
            el.checked = Boolean(val);
        } else if (val == null) {
            el.value = '';
        } else {
            el.value = String(val);
        }
    });
}

// Compara estado actual del formulario contra snapshot. Devuelve
// objeto con los cambios (solo las claves modificadas) o null si nada.
function detectarCambios(fields, snapshot) {
    const cambios = {};
    let hayCambios = false;
    fields.forEach((f) => {
        const actual = leerCampo(f);
        const previo = snapshot[f.col];
        if (actual !== previo) {
            cambios[f.col] = actual;
            hayCambios = true;
        }
    });
    return hayCambios ? cambios : null;
}

// Habilita/deshabilita el botón Guardar según haya cambios reales.
function refrescarBotonGuardar(fields, snapshot, btnId, nombreObligatorio) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    const cambios = detectarCambios(fields, snapshot);
    let valido = !!cambios;
    if (valido && nombreObligatorio) {
        const nombreVal = leerCampo(fields.find((f) => f.col === 'nombre'));
        if (!nombreVal) valido = false;
    }
    btn.disabled = !valido;
}

// ---------- Modal "Mi nombre" ----------
// Cada miembro cambia SU nombre, principal o familiar. Hasta hoy el nombre
// lo escribía quien invitaba y no había forma de corregirlo: usuarios_cliente
// no tenía ninguna política de UPDATE (04/11/2026).
//
// La política nueva deja tocar solo la fila propia, y el rol y el cliente se
// comparan contra los que ya están guardados, así un familiar no puede
// ascenderse a titular por el camino. Y los permisos de columna solo dejan
// escribir 'nombre'.

function abrirModalMiNombre() {
    const input = document.getElementById('mi-nombre-input');
    const err = document.getElementById('mi-nombre-error');
    if (!input) return;
    input.value = state.usuarioCliente?.nombre || '';
    if (err) { err.textContent = ''; err.hidden = true; }
    abrirModal('modal-mi-nombre');
}

async function onSubmitMiNombre(ev) {
    ev.preventDefault();
    const input = document.getElementById('mi-nombre-input');
    const err = document.getElementById('mi-nombre-error');
    const btn = document.getElementById('mi-nombre-guardar');
    if (!input || !state.usuarioCliente?.id) return;
    if (err) { err.textContent = ''; err.hidden = true; }

    const nombre = (input.value || '').trim().replace(/\s+/g, ' ');
    if (!nombre) {
        if (err) { err.textContent = 'Escribe tu nombre.'; err.hidden = false; }
        return;
    }
    if (nombre === (state.usuarioCliente.nombre || '')) { cerrarModal('modal-mi-nombre'); return; }

    if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }
    try {
        const { error } = await supabase
            .from('usuarios_cliente')
            .update({ nombre })
            .eq('id', state.usuarioCliente.id);
        if (error) throw error;

        state.usuarioCliente.nombre = nombre;
        renderHeader();                       // saludo y letra del avatar
        const listaFamilia = document.getElementById('familia-lista');
        if (listaFamilia && listaFamilia.children.length) cargarYRenderMiembros();
        cerrarModal('modal-mi-nombre');
        toast('Nombre actualizado');
    } catch (e) {
        console.error('[mi-nombre] no se pudo guardar:', e);
        if (err) { err.textContent = 'No pudimos guardarlo. Inténtalo de nuevo.'; err.hidden = false; }
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Guardar'; }
    }
}

// ---------- Modal "Mis datos" ----------

function abrirModalEditarMisDatos() {
    // El familiar no puede guardar los datos de la casa (la política exige
    // soy_principal()). Para él, "mis datos" es su nombre. 04/11/2026.
    if (!esPrincipal()) { abrirModalMiNombre(); return; }
    if (!state.cliente) return;
    _editCliCtx.snapshot = {};
    cargarFormulario(EDIT_CLI_FIELDS, state.cliente, _editCliCtx.snapshot);
    const err = document.getElementById('edit-cli-error');
    if (err) { err.textContent = ''; err.hidden = true; }
    refrescarBotonGuardar(EDIT_CLI_FIELDS, _editCliCtx.snapshot, 'edit-cli-guardar', true);
    abrirModal('modal-editar-mis-datos');
}

async function onSubmitEditarMisDatos(ev) {
    ev.preventDefault();
    const err = document.getElementById('edit-cli-error');
    const btn = document.getElementById('edit-cli-guardar');
    if (err) { err.textContent = ''; err.hidden = true; }

    const cambios = detectarCambios(EDIT_CLI_FIELDS, _editCliCtx.snapshot);
    if (!cambios) { cerrarModal('modal-editar-mis-datos'); return; }

    // Validaciones blandas
    if (cambios.nombre !== undefined && (!cambios.nombre || cambios.nombre.length < 2)) {
        if (err) { err.textContent = 'El nombre no puede quedar vacío.'; err.hidden = false; }
        return;
    }
    if (cambios.email !== undefined && cambios.email !== null && !EMAIL_RE.test(cambios.email)) {
        if (err) { err.textContent = 'El email no parece válido.'; err.hidden = false; }
        return;
    }
    // Enlace de Maps: validación suave (anteponer https:// si hace falta).
    if (cambios.ubicacion_maps) {
        cambios.ubicacion_maps = normalizarUrlMaps(cambios.ubicacion_maps);
    }

    if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }

    try {
        const { error } = await supabase
            .from('clientes')
            .update(cambios)
            .eq('id', state.cliente.id);
        if (error) throw error;

        // Sincronizar state.cliente con los cambios persistidos.
        Object.assign(state.cliente, cambios);

        // Re-render del saludo (el nombre puede haber cambiado).
        renderHeader();

        toast('Datos guardados');
        cerrarModal('modal-editar-mis-datos');
    } catch (e) {
        console.error('[edit-cli] error guardando:', e);
        if (err) { err.textContent = 'No pudimos guardar. Intentalo de nuevo.'; err.hidden = false; }
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Guardar'; }
    }
}

function bindFormEditarMisDatos() {
    document.getElementById('form-mi-nombre')?.addEventListener('submit', onSubmitMiNombre);

    const form = document.getElementById('form-editar-mis-datos');
    if (!form) return;
    EDIT_CLI_FIELDS.forEach((f) => {
        const el = document.getElementById(f.id);
        if (!el) return;
        const handler = () => refrescarBotonGuardar(
            EDIT_CLI_FIELDS, _editCliCtx.snapshot, 'edit-cli-guardar', true,
        );
        el.addEventListener('input', handler);
        el.addEventListener('change', handler);
    });
    form.addEventListener('submit', onSubmitEditarMisDatos);

    document.getElementById('btn-editar-mis-datos')
        ?.addEventListener('click', abrirModalEditarMisDatos);
}

// ---------- Modal "Datos del perro" ----------

function abrirModalEditarPerro() {
    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    if (!perro) return;
    _editPerroCtx.perroId = perro.id;
    _editPerroCtx.snapshot = {};
    cargarFormulario(EDIT_PERRO_FIELDS, perro, _editPerroCtx.snapshot);
    limitarFechasAHoy();
    sincronizarEdadAprox('edit-perro');
    const err = document.getElementById('edit-perro-error');
    if (err) { err.textContent = ''; err.hidden = true; }
    refrescarBotonGuardar(EDIT_PERRO_FIELDS, _editPerroCtx.snapshot, 'edit-perro-guardar', true);
    abrirModal('modal-editar-perro');
}

async function onSubmitEditarPerro(ev) {
    ev.preventDefault();
    const err = document.getElementById('edit-perro-error');
    const btn = document.getElementById('edit-perro-guardar');
    if (err) { err.textContent = ''; err.hidden = true; }

    const cambios = detectarCambios(EDIT_PERRO_FIELDS, _editPerroCtx.snapshot);
    if (!cambios) { cerrarModal('modal-editar-perro'); return; }

    if (cambios.nombre !== undefined && (!cambios.nombre || cambios.nombre.length < 2)) {
        if (err) { err.textContent = 'El nombre no puede quedar vacío.'; err.hidden = false; }
        return;
    }
    if (cambios.edad_aprox_meses !== undefined && cambios.edad_aprox_meses !== null
        && (cambios.edad_aprox_meses < 0 || cambios.edad_aprox_meses > 360)) {
        if (err) { err.textContent = 'La edad no puede pasar de 30 años.'; err.hidden = false; }
        return;
    }
    const hoyISO = new Date().toISOString().slice(0, 10);
    for (const campo of ['fecha_nacimiento', 'fecha_adopcion']) {
        if (cambios[campo] && cambios[campo] > hoyISO) {
            if (err) { err.textContent = 'Esa fecha todavía no ha llegado.'; err.hidden = false; }
            return;
        }
    }
    const nacFinal = cambios.fecha_nacimiento !== undefined
        ? cambios.fecha_nacimiento : _editPerroCtx.snapshot.fecha_nacimiento;
    const adoFinal = cambios.fecha_adopcion !== undefined
        ? cambios.fecha_adopcion : _editPerroCtx.snapshot.fecha_adopcion;
    if (nacFinal && adoFinal && adoFinal < nacFinal) {
        if (err) { err.textContent = 'No pudo llegar a casa antes de nacer.'; err.hidden = false; }
        return;
    }
    if (cambios.peso_kg !== undefined && cambios.peso_kg !== null
        && (cambios.peso_kg <= 0 || cambios.peso_kg > 120)) {
        if (err) { err.textContent = 'El peso debe estar entre 0 y 120 kg.'; err.hidden = false; }
        return;
    }

    // Si se toca la edad, nulleamos el campo legacy `edad` (text) para que las
    // dos representaciones no diverjan.
    if (cambios.edad_aprox_meses !== undefined || cambios.fecha_nacimiento !== undefined) {
        cambios.edad = null;
    }

    if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }

    try {
        // .select() porque `edad_meses` y `edad_aprox_ref` los recalcula el
        // trigger en la base: si copiaramos solo `cambios`, la copia local
        // mostraria la edad vieja hasta el siguiente refresco.
        const { data: fila, error } = await supabase
            .from('perros')
            .update(cambios)
            .eq('id', _editPerroCtx.perroId)
            .select()
            .single();
        if (error) throw error;

        // Sincronizar el row local en state.perros.
        const idx = state.perros.findIndex((p) => p.id === _editPerroCtx.perroId);
        if (idx >= 0) {
            Object.assign(state.perros[idx], fila || cambios);
        }

        // Re-render del hero del perro.
        await renderRutinaPerroSeleccionado();

        toast('Datos del perro guardados');
        cerrarModal('modal-editar-perro');
    } catch (e) {
        console.error('[edit-perro] error guardando:', e);
        if (err) { err.textContent = 'No pudimos guardar. Intentalo de nuevo.'; err.hidden = false; }
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Guardar'; }
    }
}

function bindFormEditarPerro() {
    const form = document.getElementById('form-editar-perro');
    if (!form) return;
    const handler = () => refrescarBotonGuardar(
        EDIT_PERRO_FIELDS, _editPerroCtx.snapshot, 'edit-perro-guardar', true,
    );
    const ids = new Set();
    EDIT_PERRO_FIELDS.forEach((f) => {
        if (f.tipo === 'edadpar') { ids.add(f.idAnios); ids.add(f.idMeses); }
        else ids.add(f.id);
    });
    ids.forEach((id) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', handler);
        el.addEventListener('change', handler);
    });
    document.getElementById('edit-perro-nacimiento')?.addEventListener('change', () => {
        sincronizarEdadAprox('edit-perro');
        handler();
    });
    form.addEventListener('submit', onSubmitEditarPerro);

    document.getElementById('btn-editar-perro')
        ?.addEventListener('click', abrirModalEditarPerro);
}

async function onFotoSeleccionada(e) {
    const input = e.target;
    const file = input.files?.[0];
    const err = document.getElementById('foto-error');
    err.hidden = true;
    err.textContent = '';

    if (!file) return;

    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
        err.textContent = 'Formato no soportado. Usa JPG, PNG o WebP.';
        err.hidden = false;
        input.value = '';
        return;
    }

    let foto;
    const guardar = document.getElementById('foto-guardar');
    state.fotoSeleccionada = null;
    guardar.disabled = true;
    guardar.textContent = 'Preparando la foto…';
    try {
        foto = await ajustarFoto(file);
    } catch (ex) {
        console.error('[app] no se pudo preparar la foto:', ex);
        err.textContent = 'No hemos podido preparar la foto. Prueba con otra.';
        err.hidden = false;
        input.value = '';
        return;
    } finally {
        guardar.textContent = 'Guardar foto';
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
        state.fotoSeleccionada = { file: foto, dataUrl: ev.target.result };
        const previewImg = document.getElementById('foto-preview-img');
        previewImg.src = ev.target.result;
        document.getElementById('foto-preview').removeAttribute('hidden');
        document.getElementById('foto-guardar').disabled = false;
    };
    reader.readAsDataURL(foto);
}

async function guardarFotoPerro() {
    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    if (!perro || !state.fotoSeleccionada) return;
    const { file } = state.fotoSeleccionada;
    const btn = document.getElementById('foto-guardar');
    const err = document.getElementById('foto-error');
    btn.disabled = true;
    btn.textContent = 'Subiendo…';
    err.hidden = true;

    try {
        const ext = file.type === 'image/png' ? 'png'
                  : file.type === 'image/webp' ? 'webp'
                  : 'jpg';
        const path = `${perro.id}/foto.${ext}`;
        const { error: upErr } = await supabase.storage
            .from('perros-fotos')
            .upload(path, file, { upsert: true, contentType: file.type });
        if (upErr) throw upErr;

        const { data: urlData } = supabase.storage
            .from('perros-fotos')
            .getPublicUrl(path);
        const publicUrl = urlData?.publicUrl;
        if (!publicUrl) throw new Error('No se pudo obtener la URL pública');

        // Cache-bust con timestamp para refrescar la foto si era la misma path
        const finalUrl = `${publicUrl}?t=${Date.now()}`;

        const { data: filas, error: updErr } = await supabase
            .from('perros')
            .update({ foto_url: finalUrl })
            .eq('id', perro.id)
            .select('id');
        if (updErr) throw updErr;
        if (!filas?.length) throw new Error('la base no confirmó el guardado');

        // Actualizar estado local
        perro.foto_url = finalUrl;
        btn.textContent = 'Foto guardada ✓';
        await new Promise((ok) => setTimeout(ok, 1200));
        cerrarModal('modal-foto');
        toast('Foto guardada ✓');
        btn.textContent = 'Guardar foto';
        await renderRutinaPerroSeleccionado();
    } catch (e) {
        console.error('[app] error subiendo foto:', e);
        err.textContent = 'No se ha podido guardar la foto. Revisa la conexión y vuelve a intentarlo.';
        err.hidden = false;
        btn.textContent = 'Reintentar';
    } finally {
        btn.disabled = false;
    }
}

// ===================== Modales genéricos =====================

function abrirModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    const yaAbierto = !modal.hasAttribute('hidden');
    modal.removeAttribute('hidden');
    modal.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => modal.classList.add('is-open'));
    document.body.style.overflow = 'hidden';
    // Back navigation: pusheamos una entrada al historial para que el botón
    // atrás físico cierre el modal en lugar de salir de la PWA. Solo cuando
    // recién se abre y no estamos navegando por popstate (re-entrada).
    if (!yaAbierto && !navegandoPorPopstate) {
        history.pushState({ pdli: 'modal', id }, '');
    }
}

function cerrarModal(id) {
    const modal = document.getElementById(id);
    if (!modal || modal.hasAttribute('hidden')) return;

    // Si el dictado está activo sobre un textarea contenido en este modal,
    // cortar el micro para no dejarlo abierto en background.
    if (_voz.activoBtn && _voz.activoTextareaId) {
        const ta = document.getElementById(_voz.activoTextareaId);
        if (ta && modal.contains(ta)) detenerDictado();
    }

    modal.classList.remove('is-open');
    document.body.style.overflow = '';
    if (id === 'modal-ejercicio-detalle') {
        const videoBox = document.getElementById('modal-ejercicio-video');
        if (videoBox) videoBox.innerHTML = '';
        const mientreno = document.getElementById('mientreno');
        if (mientreno) mientreno.hidden = true;
        // Flush + reset de la tarea-lista si estaba abierta.
        if (_tareaListaCtx.asignadoId) cerrarTareaLista();
    }
    // Si el cierre vino de la UI (X, backdrop, Esc, botón Cancelar/Guardar),
    // consumimos la entrada del history que se pusheó al abrir. El handler
    // de popstate detecta cierreUiPendiente y no dispara la lógica de toast.
    if (!navegandoPorPopstate) {
        cierreUiPendiente = true;
        history.back();
    }
    setTimeout(() => {
        modal.setAttribute('hidden', '');
        modal.setAttribute('aria-hidden', 'true');
    }, 200);
}

// ═══════════════════════════════════════════════════════════
// BACK NAVIGATION — botón atrás Android estilo Instagram.
// Patrón: history.pushState + popstate. Mantenemos un "anchor" siempre
// en la historia; abrir un modal suma otra entrada. El handler de
// popstate decide qué hacer según la UI visible.
// Prioridades (descendentes):
//   1) Modal abierto                  → cerrar
//   2) Tab Rutina + Mi progreso       → volver a Rutina principal
//   3) Tab ≠ Rutina                   → volver a Rutina
//   4) Home (Rutina, vista Rutina)    → toast + 2s para confirmar salida
// Flags:
//   · navegandoPorPopstate: evita doble pushState cuando el handler
//     llama a closeModal/cambiarTab durante el procesamiento.
//   · cierreUiPendiente: marca que el back vino de la UI (X/Esc/botón).
//     El handler lo detecta y solo consume + re-ancla, sin toast.
//   · readyToExit + exitTimer: ventana de 2s para confirmar la salida.
//   · bloquearSalida: cuando ya estamos saliendo, el handler deja pasar.
// ═══════════════════════════════════════════════════════════

let navegandoPorPopstate = false;
let cierreUiPendiente = false;
let readyToExit = false;
let exitTimer = null;
let bloquearSalida = true;

function bindBackNavigation() {
    if (window.__backNavBoundCliente) return;
    window.__backNavBoundCliente = true;

    // Anchor inicial: garantiza que el primer back físico dispare popstate
    // en vez de cerrar la PWA directamente. Solo se monta una vez por sesión
    // (la app cliente nunca recarga durante uso normal).
    history.pushState({ pdli: 'anchor' }, '');

    window.addEventListener('popstate', () => {
        if (!bloquearSalida) return; // ya estamos saliendo, dejar pasar

        // Caso especial: el back lo originó cerrarModal() desde UI.
        // Solo consumimos la entrada y re-armamos el guard.
        if (cierreUiPendiente) {
            cierreUiPendiente = false;
            history.pushState({ pdli: 'anchor' }, '');
            return;
        }

        // Prioridad 0: el chat de India ocupa la pantalla → cerrarlo (salvo que
        // haya un modal encima).
        const chatIndia = document.getElementById('jaime-chat');
        if (chatIndia && !chatIndia.hasAttribute('hidden') && !document.querySelector('.modal-pdli:not([hidden])')) {
            history.pushState({ pdli: 'anchor' }, '');
            cerrarChatJaime();
            return;
        }

        // Prioridad 1: modal abierto → cerrar
        const modal = document.querySelector('.modal-pdli:not([hidden])');
        if (modal) {
            history.pushState({ pdli: 'anchor' }, '');
            navegandoPorPopstate = true;
            try { cerrarModal(modal.id); } finally { navegandoPorPopstate = false; }
            return;
        }

        // Prioridad 2: sub-vista "Mi progreso" dentro de Rutina → volver a Rutina principal
        const tabActual = document.querySelector('.tab-panel.is-active')?.dataset.tab;
        if (tabActual === 'rutina' && state.rutinaModo === 'progreso') {
            history.pushState({ pdli: 'anchor' }, '');
            navegandoPorPopstate = true;
            try { cambiarRutinaModo('rutina'); } finally { navegandoPorPopstate = false; }
            return;
        }

        // Paseos cierra primero lo que tenga abierto dentro (ficha, foto, formulario, su propia pestaña).
        if (tabActual === 'paseos' && window.PdliPaseos?.atras()) {
            history.pushState({ pdli: 'anchor' }, '');
            return;
        }

        // Prioridad 3: tab ≠ Rutina → volver a Rutina (siempre arranca en vista 'rutina')
        if (tabActual && tabActual !== 'rutina') {
            history.pushState({ pdli: 'anchor' }, '');
            navegandoPorPopstate = true;
            try { showTab('rutina'); } finally { navegandoPorPopstate = false; }
            return;
        }

        // Prioridad 4: Home (Rutina + vista Rutina) → doble-tap para salir
        if (readyToExit) {
            // Segundo back dentro de los 2s: dejar salir. No re-pushear.
            clearTimeout(exitTimer);
            readyToExit = false;
            bloquearSalida = false;
            history.back(); // si era la última entrada del PWA, el SO la cierra
            return;
        }
        history.pushState({ pdli: 'anchor' }, '');
        toast('Pulsá atrás otra vez para salir');
        readyToExit = true;
        exitTimer = setTimeout(() => { readyToExit = false; }, 2000);
    });
}


// ===================== Helpers =====================

function showScreen(name) {
    Object.entries(SCREENS).forEach(([key, el]) => {
        if (!el) return;
        if (key === name) el.removeAttribute('hidden');
        else el.setAttribute('hidden', '');
    });
    if (name !== 'loading') pararVigilanteDeCarga();
}

/* ───────── Vigilante del arranque (08/09/2026) ─────────
   Una app que se queda en "Cargando…" para siempre deja al usuario sin
   salida: no sabe si esperar, si tiene mala cobertura o si está rota. Pasó
   con una caché a medias en un móvil.

   Esto NO interrumpe nada ni cambia de pantalla: a los 12 s, si seguimos en
   la de carga, destapa un aviso con un botón. Si la carga termina después,
   la pantalla cambia y el aviso se va con ella. Un arranque lento en 3G
   sigue funcionando igual. */
let _vigilanteCarga = null;
let _vigilanteMs = 15000;

/* 14/09/2026 — el reloj cuenta SOLO mientras el usuario esta mirando.
   Antes era un setTimeout a secas: si el movil mandaba la app a segundo plano
   mientras arrancaba (o Android la congelaba), el temporizador quedaba
   pendiente y saltaba de golpe al volver. El usuario tocaba el icono y el
   aviso ya estaba ahi, sin haber esperado nada. Charly lo reporto asi:
   "sale de una, en vez de aparecer a los 10 o mas segundos". */
function arrancarVigilanteDeCarga(ms = 15000) {
    _vigilanteMs = ms;
    clearTimeout(_vigilanteCarga);
    _vigilanteCarga = null;
    if (document.visibilityState !== 'visible') return;   // en segundo plano no corre
    _vigilanteCarga = setTimeout(() => {
        const pantalla = document.getElementById('screen-loading');
        const aviso = document.getElementById('loading-atasco');
        if (pantalla && !pantalla.hidden && aviso) aviso.hidden = false;
    }, _vigilanteMs);
}

function pararVigilanteDeCarga() {
    clearTimeout(_vigilanteCarga);
    _vigilanteCarga = null;
    const aviso = document.getElementById('loading-atasco');
    if (aviso) aviso.hidden = true;
}

/* Al volver de segundo plano el contador empieza de cero. Y mientras la app
   esta oculta no corre: el tiempo que el movil estuvo dormido no es tiempo de
   espera del usuario. */
document.addEventListener('visibilitychange', () => {
    const pantalla = document.getElementById('screen-loading');
    if (!pantalla || pantalla.hidden) return;             // ya no estamos cargando
    if (document.visibilityState === 'visible') {
        const aviso = document.getElementById('loading-atasco');
        if (aviso) aviso.hidden = true;
        arrancarVigilanteDeCarga(_vigilanteMs);
    } else {
        clearTimeout(_vigilanteCarga);
        _vigilanteCarga = null;
    }
});

/* El reintento (vaciar cachés, dar de baja el service worker y recargar) vive
   en index.html, en el bloque SALIDA DE EMERGENCIA. Aquí no, y es deliberado:
   el 17/09 un error de sintaxis en un módulo dejó su propio botón de Reintentar
   muerto. Si desde este archivo hiciera falta lanzarlo: window.__pdliReintentar(). */


function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
}

function escapeHTML(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Detecta si un error de Supabase corresponde a violación del constraint
 * UNIQUE citas_slot_unico (Capa 1, aplicado 22/05/2026).
 */
function esErrorSlotTomado(error) {
    if (!error) return false;
    if (error.code === '23505') return true;
    const msg = typeof error.message === 'string' ? error.message : '';
    return msg.includes('citas_slot_unico') || msg.includes('duplicate key');
}

let toastTimer = null;
function toast(msg, kind = 'info', duracionMs = 2400) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('toast--info', 'toast--error');
    el.classList.add(kind === 'error' ? 'toast--error' : 'toast--info');
    el.removeAttribute('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.setAttribute('hidden', ''), duracionMs);
}

function colorParaPerro(perroId) {
    if (!perroId) return PERRO_COLOR_PALETTE[0];
    let hash = 0;
    for (let i = 0; i < perroId.length; i++) hash = (hash * 31 + perroId.charCodeAt(i)) >>> 0;
    return PERRO_COLOR_PALETTE[hash % PERRO_COLOR_PALETTE.length];
}

/* ───────── Edad del perro (17/09/2026) ─────────
   La edad ya no es un numero congelado el dia del alta. En la base manda
   `fecha_nacimiento`; si no la hay, `edad_aprox_meses` + `edad_aprox_ref`
   (el dia en que el tutor la declaro). `edad_meses` la mantiene al dia un
   trigger y un cron nocturno, asi que aqui solo hay que pintarla. */

// 15 meses son "1 año y 3 meses", nunca "15 meses". Charly, 17/09: "no quiero
// que las edades esten solo en meses, si no estoy sacando cuentas".
function mesesATexto(meses) {
    if (meses == null) return '';
    const n = Number(meses);
    if (!Number.isFinite(n) || n < 0) return '';
    if (n === 0) return 'menos de 1 mes';
    const anios = Math.floor(n / 12);
    const rem = n % 12;
    const parteMeses = `${rem} ${rem === 1 ? 'mes' : 'meses'}`;
    if (anios === 0) return parteMeses;
    const parteAnios = `${anios} ${anios === 1 ? 'año' : 'años'}`;
    return rem === 0 ? parteAnios : `${parteAnios} y ${parteMeses}`;
}

// Con fecha de nacimiento la edad es exacta. Sin ella es una estimacion del
// tutor que corre desde el dia que la dijo, y eso se dice: "unos 3 años".
function formatearEdadPerro(perro) {
    if (!perro) return '';
    if (perro.edad_meses == null) return perro.edad || '';
    const texto = mesesATexto(perro.edad_meses);
    if (!texto) return perro.edad || '';
    if (perro.fecha_nacimiento) return texto;
    if (perro.edad_aprox_ref) {
        return (texto.startsWith('1 ') ? 'alrededor de ' : 'unos ') + texto;
    }
    return texto;
}

// 'YYYY-MM-DD' -> Date local, sin que la zona horaria reste un dia.
function fechaLocalDesdeISO(iso) {
    if (!iso) return null;
    const d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
    return Number.isNaN(d.getTime()) ? null : d;
}

function mesesDesde(fecha) {
    const d = fechaLocalDesdeISO(fecha);
    if (!d) return null;
    const hoy = new Date();
    let m = (hoy.getFullYear() - d.getFullYear()) * 12 + (hoy.getMonth() - d.getMonth());
    if (hoy.getDate() < d.getDate()) m -= 1;
    return m < 0 ? null : m;
}

// "lleva 2 años contigo". Solo si nos dieron la fecha de adopcion.
function textoConvivencia(perro) {
    const m = mesesDesde(perro?.fecha_adopcion);
    if (m == null) return '';
    if (m === 0) return 'recién llegado a casa';
    return `lleva ${mesesATexto(m)} contigo`;
}

// Cuantos años cumple HOY de su llegada a casa (0 = hoy no es el dia).
function aniversarioAdopcionHoy(perro) {
    const d = fechaLocalDesdeISO(perro?.fecha_adopcion);
    if (!d) return 0;
    const hoy = new Date();
    if (d.getDate() !== hoy.getDate() || d.getMonth() !== hoy.getMonth()) return 0;
    const anios = hoy.getFullYear() - d.getFullYear();
    return anios >= 1 ? anios : 0;
}

// Lee/escribe el par de selectores años+meses como un solo numero de meses.
function leerEdadPar(idAnios, idMeses) {
    const a = document.getElementById(idAnios);
    const m = document.getElementById(idMeses);
    const va = (a && a.value !== '') ? parseInt(a.value, 10) : null;
    const vm = (m && m.value !== '') ? parseInt(m.value, 10) : null;
    if (va === null && vm === null) return null;
    return (va || 0) * 12 + (vm || 0);
}

function ponerEdadPar(idAnios, idMeses, meses) {
    const a = document.getElementById(idAnios);
    const m = document.getElementById(idMeses);
    if (meses == null) {
        if (a) a.value = '';
        if (m) m.value = '';
        return;
    }
    if (a) a.value = String(Math.floor(meses / 12));
    if (m) m.value = String(meses % 12);
}

// Con fecha de nacimiento puesta, la edad aproximada sobra: se apaga para que
// el tutor no rellene dos cosas que dicen lo mismo.
function sincronizarEdadAprox(pref) {
    const nac = document.getElementById(pref + '-nacimiento');
    const hayNac = !!(nac && nac.value);
    [pref + '-anios', pref + '-meses'].forEach((id) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.disabled = hayNac;
        if (hayNac) el.value = '';
    });
    const lbl = document.getElementById(pref + '-aprox-label');
    if (lbl) lbl.textContent = hayNac
        ? 'Con la fecha de nacimiento no hace falta nada más'
        : 'Si no la sabes, su edad ahora';
}

// Los <input type="date"> no deberian permitir el futuro.
function limitarFechasAHoy() {
    const hoy = new Date();
    const iso = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    ['agregar-perro-nacimiento', 'agregar-perro-adopcion',
     'edit-perro-nacimiento', 'edit-perro-adopcion'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.max = iso;
    });
}

const DIAS_NOMBRE = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function formatearFechaLarga(iso) {
    // 'YYYY-MM-DD' → 'lunes 13 may'
    // Defensivo: la RPC puede devolver null, undefined, o un timestamptz
    // con sufijo "T00:00:00" en vez de date plano.
    if (!iso || typeof iso !== 'string') return 'pronto';
    // Aceptar tanto "2026-05-27" como "2026-05-27T00:00:00..."
    const fechaParte = iso.split('T')[0];
    const [y, m, d] = fechaParte.split('-').map(Number);
    if (!y || !m || !d) return 'pronto';
    const dt = new Date(y, m - 1, d);
    if (isNaN(dt.getTime())) return 'pronto';
    return `${DIAS_NOMBRE[dt.getDay()].toLowerCase()} ${dt.getDate()} ${MESES_CORTO[dt.getMonth()]}`;
}

function sumarDiasIso(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + n);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function cuantoFalta(dt, ahora) {
    const ms = dt - ahora;
    if (ms < 0) return 'Ya pasó';
    const horas = ms / 36e5;
    if (horas < 1) {
        const mins = Math.round(ms / 60000);
        return `En ${mins} min`;
    }
    if (horas < 24) {
        const h = Math.round(horas);
        return `En ${h} ${h === 1 ? 'hora' : 'horas'}`;
    }
    const dias = Math.floor(horas / 24);
    if (dias === 1) return 'Mañana';
    if (dias < 7) return `En ${dias} días`;
    const semanas = Math.floor(dias / 7);
    if (semanas === 1) return 'En 1 semana';
    return `En ${semanas} semanas`;
}

function _datetimeCita(cita) {
    const [y, m, d] = cita.fecha.split('-').map(Number);
    const [hh, mm] = (cita.hora || '00:00').split(':').map(Number);
    return new Date(y, m - 1, d, hh, mm, 0);
}

function _compararCitasAsc(a, b) {
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
    return (a.hora || '') < (b.hora || '') ? -1 : 1;
}

// ===================== Notas de voz =====================
//
// Web Speech API. Soporta Chrome y Safari (iOS >= 14.5, macOS recientes),
// no Firefox. Estrategia: un único reconocedor compartido entre los
// botones. Si se activa un botón mientras otro está grabando, se
// detiene el primero antes de iniciar el segundo. Si el mismo botón
// se vuelve a tocar, hace toggle off.

const _voz = {
    SR: window.SpeechRecognition || window.webkitSpeechRecognition,
    recognition: null,
    activoBtn: null,
    activoTextareaId: null,
    baseline: '',         // texto que ya había en el textarea al iniciar
    finalAcumulado: '',   // segmentos finales acumulados en esta sesión
};

// Cada textarea con dictado tiene un botón "confirmar" asociado que
// persiste la nota: al detener el dictado lo resaltamos brevemente
// para evitar que el cliente cierre el modal pensando que ya guardó
// (patrón WhatsApp: soltás el mic y se manda; acá no — falta tocar).
const _vozBtnConfirmar = {
    'reporte-nota': 'reporte-guardar',
    'mensaje-textarea': 'mensaje-enviar',
};

function vozSoportada() {
    return !!_voz.SR;
}

function iniciarDictado(textareaId, btn) {
    if (!vozSoportada()) return;

    // Si ya hay otro botón grabando, detenerlo primero.
    if (_voz.activoBtn && _voz.activoBtn !== btn) {
        detenerDictado();
    }
    if (_voz.activoBtn === btn) {
        // Mismo botón = toggle off.
        detenerDictado();
        return;
    }

    const ta = document.getElementById(textareaId);
    if (!ta) return;

    _voz.recognition = new _voz.SR();
    _voz.recognition.lang = 'es-ES';
    _voz.recognition.continuous = true;
    _voz.recognition.interimResults = true;

    _voz.activoBtn = btn;
    _voz.activoTextareaId = textareaId;
    _voz.baseline = ta.value;
    _voz.finalAcumulado = '';

    _voz.recognition.onresult = (e) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
            const res = e.results[i];
            if (res.isFinal) {
                _voz.finalAcumulado += (_voz.finalAcumulado ? ' ' : '') + res[0].transcript.trim();
            } else {
                interim += res[0].transcript;
            }
        }
        const sepBase = _voz.baseline && (_voz.finalAcumulado || interim) ? ' ' : '';
        const sepInterim = interim ? (_voz.finalAcumulado ? ' ' : '') : '';
        ta.value = _voz.baseline + sepBase + _voz.finalAcumulado + sepInterim + interim;
        // Disparar 'input' para que auto-grow/contadores reaccionen.
        ta.dispatchEvent(new Event('input', { bubbles: true }));
    };

    _voz.recognition.onerror = (e) => {
        console.warn('[voz] error:', e.error);
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
            if (typeof toast === 'function') toast('Permiso de micrófono denegado', 'error');
        }
        limpiarDictado();
    };

    _voz.recognition.onend = () => {
        limpiarDictado();
    };

    try {
        _voz.recognition.start();
        btn.classList.add('is-grabando');
        btn.setAttribute('aria-label', 'Detener dictado');
    } catch (err) {
        console.error('[voz] start:', err);
        limpiarDictado();
    }
}

function detenerDictado() {
    if (!_voz.recognition) return;
    try { _voz.recognition.stop(); } catch (_) {}
    // onend dispara limpiarDictado.
}

function limpiarDictado() {
    // Antes de soltar las refs: si quedó texto en el textarea, resaltar
    // el botón de confirmar correspondiente para guiar el siguiente paso.
    if (_voz.activoTextareaId) {
        const ta = document.getElementById(_voz.activoTextareaId);
        const btnConfirmarId = _vozBtnConfirmar[_voz.activoTextareaId];
        if (ta && ta.value.trim() && btnConfirmarId) {
            const btnConfirmar = document.getElementById(btnConfirmarId);
            if (btnConfirmar) resaltarBoton(btnConfirmar);
        }
    }

    if (_voz.activoBtn) {
        _voz.activoBtn.classList.remove('is-grabando');
        _voz.activoBtn.setAttribute('aria-label', 'Dictar nota por voz');
    }
    _voz.activoBtn = null;
    _voz.activoTextareaId = null;
    _voz.baseline = '';
    _voz.finalAcumulado = '';
    _voz.recognition = null;
}

function resaltarBoton(btn) {
    btn.classList.add('is-resaltado-voz');
    setTimeout(() => btn.classList.remove('is-resaltado-voz'), 4200);
}

function bindBotonesDictado() {
    if (!vozSoportada()) return; // sin soporte → todos quedan hidden
    document.querySelectorAll('.textarea-voz__btn[data-voz-target]').forEach((btn) => {
        btn.hidden = false;
        btn.addEventListener('click', () => {
            iniciarDictado(btn.dataset.vozTarget, btn);
        });
    });
}

// ===================== Service Worker =====================

// Una recarga cuando llega una versión nueva del SW está bien. El bucle
// empieza porque el cerrojo que la limita vive SOLO en memoria: la propia
// recarga lo borra, la página nace limpia y vuelve a estar dispuesta a
// recargarse. Si el servidor sigue devolviendo un SW que parece nuevo (pasa
// mientras un despliegue se propaga por GitHub Pages, que no sirve lo mismo
// desde todos sus nodos), eso es un ciclo cada pocos segundos. Y de paso mata
// la SALIDA DE EMERGENCIA, que necesita 15 s de pantalla de carga seguidos
// para aparecer. Por eso el cerrojo pasa a sessionStorage.
const SW_RECARGA_SESION = 'pdli_sw_recargado';
const SW_RECARGA_TS = 'pdli_sw_recargado_ts';
const SW_RECARGA_MIN_MS = 60000;

function puedeRecargarPorSw() {
    try {
        // Una sola recarga por sesión de navegación: si hay versión nueva de
        // verdad, con una basta; si algo va mal, no insistimos.
        if (sessionStorage.getItem(SW_RECARGA_SESION)) return false;
        // Y ni aunque la sesión sea nueva: dos recargas en menos de un minuto
        // son un bucle, no una actualización.
        const ultima = Number(localStorage.getItem(SW_RECARGA_TS)) || 0;
        if (Date.now() - ultima < SW_RECARGA_MIN_MS) return false;
        sessionStorage.setItem(SW_RECARGA_SESION, '1');
        localStorage.setItem(SW_RECARGA_TS, String(Date.now()));
        return true;
    } catch (_e) {
        // Sin storage (modo privado) queda el cerrojo de memoria de siempre:
        // no empeora respecto a como estaba.
        return true;
    }
}

function registrarServiceWorker() {
    return; // copia de prueba: no toca el service worker de la app real
    if (!('serviceWorker' in navigator)) return;

    // Snapshot ANTES del register: si ya había un SW controlando,
    // entonces un futuro controllerchange = "se activó una versión nueva".
    // Si NO había (primera visita), controllerchange es la activación
    // inicial → NO hay que reloadear.
    const habiaSwAntes = !!navigator.serviceWorker.controller;
    let recargandoPorSw = false;
    let reg = null;
    const SW_UPDATE_CADA_MS = 30 * 60 * 1000;
    let _ultimoUpdateSw = Date.now();

    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!habiaSwAntes) return;
        if (recargandoPorSw) return;
        if (!puedeRecargarPorSw()) {
            console.warn('[app] SW nuevo, pero ya recargué por eso hace poco: no insisto.');
            return;
        }
        recargandoPorSw = true;
        window.location.reload();
    });

    // Al volver a la tab (PWA reanudada, vuelta de background) miramos si hay
    // versión nueva, pero NO en cada vuelta: preguntarlo cada vez es lo que
    // alimentaba el ciclo. Con mirarlo cada media hora sobra, y el register()
    // de abajo ya comprueba en cada carga.
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || !reg) return;
        if (Date.now() - _ultimoUpdateSw < SW_UPDATE_CADA_MS) return;
        _ultimoUpdateSw = Date.now();
        reg.update();
    });

    window.addEventListener('load', () => {
        navigator.serviceWorker
            .register('/clases/service-worker.js', { scope: '/clases/', updateViaCache: 'none' })
            .then((registration) => {
                reg = registration;
                console.log('[app] SW Clases registrado, scope:', registration.scope);
            })
            .catch((err) => console.error('[app] SW Clases error:', err));
    });
}

// ===================== Banner instalación PWA =====================

const PWA_DISMISSED_KEY = 'pdli_install_dismissed_until';
const PWA_INSTALLED_KEY = 'pdli_installed';
const PWA_DELAY_MS = 2000;
const PWA_DISMISS_DAYS = 7;

let deferredInstallPrompt = null;
let pwaTimer = null;

function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches
        || window.navigator.standalone === true;
}

function isIOS() {
    return /iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function dismissedActivo() {
    const until = parseInt(localStorage.getItem(PWA_DISMISSED_KEY) || '0', 10);
    return Number.isFinite(until) && Date.now() < until;
}

function bootstrapPwaBanner() {
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        if (!pwaTimer && puedeMostrarseBanner()) intentarMostrarBanner();
    });

    window.addEventListener('appinstalled', () => {
        localStorage.setItem(PWA_INSTALLED_KEY, 'true');
        ocultarBannerInstall();
        deferredInstallPrompt = null;
    });

    bindBannerHandlers();

    if (puedeMostrarseBanner()) {
        pwaTimer = setTimeout(() => {
            pwaTimer = null;
            if (puedeMostrarseBanner()) intentarMostrarBanner();
        }, PWA_DELAY_MS);
    }
}

function puedeMostrarseBanner() {
    if (isStandalone()) return false;
    if (localStorage.getItem(PWA_INSTALLED_KEY) === 'true') return false;
    if (dismissedActivo()) return false;
    // Mientras el welcome editorial esté visible no asomamos el banner —
    // primero el cliente lee el mensaje y aprieta "Empezar", luego decidimos.
    const welcome = document.getElementById('screen-welcome');
    if (welcome && !welcome.hasAttribute('hidden')) return false;
    // La pantalla "Primero, instala la app" ya explica cómo instalar: el
    // cartel encima sería repetir lo mismo y taparía "Seguir sin instalar".
    const instalarIOS = document.getElementById('screen-instalar-ios');
    if (instalarIOS && !instalarIOS.hasAttribute('hidden')) return false;
    if (isIOS()) return true;
    return !!deferredInstallPrompt;
}

function intentarMostrarBanner() {
    const banner = document.getElementById('install-banner');
    if (!banner) return;
    const accept = document.getElementById('install-accept');
    if (isIOS()) accept.textContent = 'Ver cómo';
    else accept.textContent = 'Instalar';
    banner.removeAttribute('hidden');
    requestAnimationFrame(() => banner.classList.add('is-open'));
}

function ocultarBannerInstall() {
    const banner = document.getElementById('install-banner');
    if (!banner || banner.hasAttribute('hidden')) return;
    banner.classList.remove('is-open');
    setTimeout(() => banner.setAttribute('hidden', ''), 350);
}

function dismissBannerPor7Dias() {
    const until = Date.now() + PWA_DISMISS_DAYS * 24 * 60 * 60 * 1000;
    localStorage.setItem(PWA_DISMISSED_KEY, String(until));
    ocultarBannerInstall();
}

function bindBannerHandlers() {
    const accept = document.getElementById('install-accept');
    const dismiss = document.getElementById('install-dismiss');
    if (accept) accept.addEventListener('click', onAceptarInstall);
    if (dismiss) dismiss.addEventListener('click', dismissBannerPor7Dias);

    const modal = document.getElementById('ios-install-modal');
    if (modal) {
        modal.addEventListener('click', (e) => {
            if (e.target.closest('[data-close]')) cerrarModalIOS();
        });
    }

    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const m = document.getElementById('ios-install-modal');
        if (m && !m.hasAttribute('hidden')) cerrarModalIOS();
    });
}

async function onAceptarInstall() {
    if (isIOS()) {
        abrirModalIOS();
        return;
    }
    if (!deferredInstallPrompt) {
        dismissBannerPor7Dias();
        return;
    }
    try {
        deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === 'accepted') {
            localStorage.setItem(PWA_INSTALLED_KEY, 'true');
            ocultarBannerInstall();
        } else {
            dismissBannerPor7Dias();
        }
    } catch (err) {
        console.error('[pwa] error en prompt:', err);
        dismissBannerPor7Dias();
    } finally {
        deferredInstallPrompt = null;
    }
}

function abrirModalIOS() {
    const modal = document.getElementById('ios-install-modal');
    if (!modal) return;
    const paso1 = document.getElementById('ios-modal-paso1');
    if (paso1) paso1.innerHTML = textoPasoCompartirIOS();
    modal.removeAttribute('hidden');
    modal.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => modal.classList.add('is-open'));
    document.body.style.overflow = 'hidden';
}

function cerrarModalIOS() {
    const modal = document.getElementById('ios-install-modal');
    if (!modal || modal.hasAttribute('hidden')) return;
    modal.classList.remove('is-open');
    document.body.style.overflow = '';
    setTimeout(() => {
        modal.setAttribute('hidden', '');
        modal.setAttribute('aria-hidden', 'true');
    }, 250);
}

// ===================== Helpers de fecha (calendario mes) =====================

function primerDiaDelMes(fechaIso) {
    const [y, m] = fechaIso.split('-');
    return `${y}-${m}-01`;
}

function diasEntreIso(aIso, bIso) {
    const a = new Date(aIso + 'T00:00:00');
    const b = new Date(bIso + 'T00:00:00');
    return Math.round((a - b) / 86400000);
}

function nombreMesAnio(fechaIso) {
    const meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio',
                   'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
    const [y, m] = fechaIso.split('-');
    return `${meses[parseInt(m, 10) - 1]} ${y}`;
}

function sumarMesesIso(fechaIso, n) {
    const [y, m] = fechaIso.split('-').map(Number);
    const total = (y * 12 + (m - 1)) + n;
    const ny = Math.floor(total / 12);
    const nm = (total % 12) + 1;
    return `${ny}-${String(nm).padStart(2, '0')}-01`;
}

// ===================== Render del calendario mes =====================

// Días de trabajo sin ningún hueco libre, para pintarlos como «Completo». Si la
// consulta falla, el calendario queda como siempre: esos días, en gris.
async function cargarDiasCompletos(desdeIso, hastaIso) {
    try {
        const { data, error } = await supabase.rpc('dias_completos', { p_desde: desdeIso, p_hasta: hastaIso });
        if (error) throw error;
        return new Set(data || []);
    } catch (e) {
        console.warn('[app] sin días completos:', e?.message || e);
        return null;
    }
}

function renderCalMes() {
    const grid = document.getElementById('cal-mes-grid');
    const titulo = document.getElementById('cal-mes-titulo');
    const prev = document.getElementById('cal-mes-prev');
    const next = document.getElementById('cal-mes-next');
    const anchor = state.calMes.anchorIso;
    if (!grid || !anchor) return;

    titulo.textContent = nombreMesAnio(anchor).toUpperCase();

    // Límites de navegación: hoy → +2 meses (cubre las 8 semanas del fetch).
    const hoy = new Date();
    const hoyMes = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01`;
    const limiteSup = sumarMesesIso(hoyMes, 2);

    prev.disabled = anchor <= hoyMes;
    next.disabled = anchor >= limiteSup;

    // Construir grilla (lunes = 0; getDay() retorna 0=domingo)
    const [y, m] = anchor.split('-').map(Number);
    const primero = new Date(y, m - 1, 1);
    const ultimoDia = new Date(y, m, 0).getDate();
    const diaSemanaInicio = (primero.getDay() + 6) % 7;

    const fechasMias = new Set(state.citas
        .filter((c) => c.estado === 'confirmada' || c.estado === 'realizada')
        .map((c) => c.fecha));

    const hoyIso = new Date().toISOString().slice(0, 10);
    const cells = [];

    for (let i = 0; i < diaSemanaInicio; i++) {
        cells.push('<button type="button" class="cal-dia is-fuera-mes" disabled></button>');
    }

    for (let d = 1; d <= ultimoDia; d++) {
        const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const tieneDispo = !!state.calMes.slotsPorFecha[iso];
        const esMia = fechasMias.has(iso);
        const esSeleccionado = iso === state.calMes.diaSeleccionadoIso;
        const esPasado = iso < hoyIso;

        const clases = ['cal-dia'];
        if (esPasado || !tieneDispo) clases.push('is-deshabilitado');
        if (tieneDispo) clases.push('is-disponible');
        if (esSeleccionado) clases.push('is-seleccionado');
        if (esMia) clases.push('is-mia');
        const lleno = !tieneDispo && !esPasado && !esMia && !!state.calMes.completos?.has(iso);
        if (lleno) clases.push('is-completo');

        const punto = tieneDispo ? '<span class="cal-dia__punto" aria-hidden="true"></span>' : '';
        const disabled = (esPasado || !tieneDispo) ? 'disabled' : '';
        cells.push(`
            <button type="button" class="${clases.join(' ')}" data-fecha="${iso}" ${disabled}${lleno ? ` aria-label="${d}, completo"` : ''}>
                <span>${d}</span>
                ${punto}
            </button>
        `);
    }

    grid.innerHTML = cells.join('');
    // La leyenda y sus colores solo entran si se sabe qué días están completos.
    document.getElementById('reservar-calendario-mes')?.classList.toggle('cal--llenos', !!state.calMes.completos);
    document.getElementById('reservar-dia-panel')?.classList.toggle('cal--llenos', !!state.calMes.completos);

    grid.querySelectorAll('.cal-dia.is-disponible').forEach((btn) => {
        btn.addEventListener('click', () => {
            state.calMes.diaSeleccionadoIso = btn.dataset.fecha;
            renderCalMes();
            renderDiaPanel();
        });
    });
}

function renderDiaPanel() {
    const panel = document.getElementById('reservar-dia-panel');
    const vacio = document.getElementById('reservar-dia-vacio');
    const titulo = document.getElementById('cal-dia-panel-titulo');
    const slots = document.getElementById('cal-dia-panel-slots');

    const iso = state.calMes.diaSeleccionadoIso;
    if (!iso || !state.calMes.slotsPorFecha[iso]) {
        panel.setAttribute('hidden', '');
        vacio.removeAttribute('hidden');
        return;
    }

    vacio.setAttribute('hidden', '');
    titulo.textContent = formatearFechaLarga(iso).toUpperCase();

    const horas = state.calMes.slotsPorFecha[iso];
    slots.innerHTML = horas.map((h) => `
        <button type="button" class="slot-card is-libre"
                data-fecha="${iso}" data-hora="${h}"
                data-label="${escapeHTML(formatearFechaLarga(iso))} · ${h}">
            <span class="slot-card__hora">${h}</span>
        </button>
    `).join('');

    panel.removeAttribute('hidden');

    slots.querySelectorAll('.slot-card.is-libre').forEach((el) => {
        el.addEventListener('click', () => {
            abrirModalReservar({
                fecha: el.dataset.fecha,
                hora: el.dataset.hora,
                label: el.dataset.label,
            });
        });
    });
}

function navegarMes(delta) {
    state.calMes.anchorIso = sumarMesesIso(state.calMes.anchorIso, delta);
    renderCalMes();
}

// ===================== Flujo guiado post-reserva (sugerencia) =====================

function calcularSugerencia(slotReservado) {
    // Sugerencia: mismo día de semana + 7 días, misma hora.
    // Si ese slot exacto no está libre, buscar la fecha disponible más cercana.
    const fechaSug = sumarDiasIso(slotReservado.fecha, 7);
    const hora = slotReservado.hora;

    const slotsDelDia = state.calMes.slotsPorFecha[fechaSug] || [];
    if (slotsDelDia.includes(hora)) {
        return { fecha: fechaSug, hora, label: `${formatearFechaLarga(fechaSug)} · ${hora}`, exacta: true };
    }

    const fechasDisp = Object.keys(state.calMes.slotsPorFecha).sort();
    if (fechasDisp.length === 0) return null;

    let mejor = null;
    let mejorDist = Infinity;
    fechasDisp.forEach((f) => {
        const dist = Math.abs(diasEntreIso(f, fechaSug));
        if (dist < mejorDist) {
            mejorDist = dist;
            mejor = f;
        }
    });
    if (!mejor) return null;
    const hSug = state.calMes.slotsPorFecha[mejor][0];
    return { fecha: mejor, hora: hSug, label: `${formatearFechaLarga(mejor)} · ${hSug}`, exacta: false };
}

function mostrarModoSugerencia(slotReservado, sugerencia, numProxima) {
    const modal = document.getElementById('modal-reservar');
    const modoConfirmar = modal.querySelector('[data-modo="confirmar"]');
    const modoSugerencia = modal.querySelector('[data-modo="sugerencia"]');

    // Sin sugerencia válida: cerrar y mandar a Mis citas.
    if (!sugerencia) {
        cerrarModal('modal-reservar');
        showTab('mis-citas');
        return;
    }

    modoConfirmar.setAttribute('hidden', '');
    modoSugerencia.removeAttribute('hidden');

    setText('modal-sugerencia-confirmada', slotReservado.label);
    setText('modal-sugerencia-num', `clase ${numProxima}`);
    setText('modal-sugerencia-slot', sugerencia.label);
    setText('modal-sugerencia-nota', sugerencia.exacta
        ? 'Mismo día y hora de la semana próxima.'
        : 'La fecha sugerida no estaba libre; te proponemos la más cercana.');

    state.sugerenciaActiva = sugerencia;

    // Wire idempotente (sobreescribimos handlers cada vez)
    document.getElementById('modal-sugerencia-reservar').onclick = () => {
        const sug = state.sugerenciaActiva;
        if (!sug) return;
        // Pasar al modo confirmar con el slot sugerido precargado.
        // El usuario hace un tap consciente en "Sí, reservar" — evita reservas accidentales.
        state.reservandoSlot = sug;
        state.sugerenciaActiva = null;
        modoSugerencia.setAttribute('hidden', '');
        modoConfirmar.removeAttribute('hidden');
        setText('modal-reservar-slot', sug.label);
        const btn = document.getElementById('modal-reservar-confirmar');
        btn.disabled = false;
        btn.textContent = 'Sí, reservar';
        const err = document.getElementById('modal-reservar-error');
        err.textContent = '';
        err.hidden = true;
    };

    document.getElementById('modal-sugerencia-otra').onclick = () => {
        cerrarModal('modal-reservar');
        // Refrescar la tab para que el cliente vea el calendario actualizado.
        renderTabReservar();
    };
}

// ===================== Modificar cita existente =====================

function iniciarModificarCita(cita) {
    // Verificación de seguridad: ventana >48h (la UI ya filtra esto, defensa).
    const dt = _datetimeCita(cita);
    const horasFaltan = (dt - new Date()) / 36e5;
    if (horasFaltan <= 48) {
        toast(`Para cambios a menos de 48h, escribe al ${TELEFONO_PUBLICO}`, 'error');
        return;
    }

    // Guardar el contexto de modificación.
    state.modificando = {
        id: cita.id,
        fecha_vieja: cita.fecha,
        hora_vieja: cita.hora,
        numero_clase: cita.numero_clase,
    };

    // Saltar a Reservar — renderTabReservar detecta state.modificando y se
    // adapta visualmente (banner arriba + lógica de UPDATE al confirmar).
    showTab('reservar');
}

// ───────────────────────────────────────────────────────────
// Mensajes y notas en ejercicio (Bloque A.2)
// ───────────────────────────────────────────────────────────

let _ejercicioModalActualId = null;
let _reporteTranquilidad = null;       // 1..5 o null (estado del pill seleccionado)
let _avisoTrqEjercicio = '';           // nombre del ejercicio del último aviso de tranquilidad baja
let _reporteCampos = [];               // campos activos del ejercicio actual (de la RPC)
let _reporteSpecs = null;              // null o { valorComida, dificultad, objetivoSeg, objetivoDistancia }
let _editandoRegistroId = null;        // null = reporte nuevo (INSERT); id = editando ese registro (UPDATE)
let _misEntrenosCache = [];            // registros de "Mis entrenos" en pantalla (para el botón Editar)
let _reporteVideoFile = null;          // File de video seleccionado para subir (o null)
let _reporteVideoPreviewUrl = null;    // objectURL activo del preview (para revocar)

// Grabación en vivo (Parte 1B).
let _grabStream = null;        // MediaStream activo de la cámara
let _grabRecorder = null;      // MediaRecorder
let _grabChunks = [];          // Blob[] de la grabación
let _grabMimeType = null;      // mimeType elegido para esta grabación
let _grabTimer = null;         // setInterval del countdown
let _grabSegundosRest = 0;

// Límites de video del entreno: 60 MB y 65 s. Si el clip pesa más, la app lo
// comprime en el propio móvil antes de subirlo (los teléfonos graban en 4K y
// medio minuto puede pesar 200 MB).
const VIDEO_MAX_BYTES = 62914560;            // 60 MB — tope duro (el del bucket)
const VIDEO_DIRECTO_MAX_BYTES = 26214400;    // 25 MB — por encima, mejor comprimir
const VIDEO_MAX_SEG = 65;
const VIDEO_COMPRIMIR_MAX_BYTES = 838860800; // 800 MB: por encima ni lo intentamos
const VIDEO_COMPRIMIR_LADO = 1280;           // lado largo del video comprimido
const VIDEO_COMPRIMIR_BPS = 2000000;         // ~2 Mbps → 60 s ≈ 15 MB
const VIDEO_GRABAR_BPS = 2500000;            // tope al grabar en vivo
let _videoGrandePendiente = null;            // File grande esperando a "Preparar video"

// Helpers de fecha
function formatearFechaRelativa(dateStr) {
    const fecha = new Date(dateStr);
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const fechaSinHora = new Date(fecha);
    fechaSinHora.setHours(0, 0, 0, 0);
    const diffMs = hoy - fechaSinHora;
    const diffDias = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffDias === 0) return 'HOY';
    if (diffDias === 1) return 'AYER';
    if (diffDias < 7) return `HACE ${diffDias} DÍAS`;

    const dias = ['DOMINGO','LUNES','MARTES','MIÉRCOLES','JUEVES','VIERNES','SÁBADO'];
    const meses = ['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
    return `${dias[fecha.getDay()]} ${fecha.getDate()} DE ${meses[fecha.getMonth()]}`;
}

function formatearHora(dateStr) {
    const f = new Date(dateStr);
    return f.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });
}

// escapeHTML ya está definida arriba en este archivo — reutilizamos.

// === Mensajes generales (tab Mensajes) ===

async function cargarMensajes() {
    const clienteId = state.usuarioCliente?.cliente_id;
    if (!clienteId) return [];
    const { data, error } = await supabase
        .from('mensajes')
        .select('*')
        .eq('cliente_id', clienteId)
        .is('ejercicio_asignado_id', null)
        .order('created_at', { ascending: true });
    if (error) {
        console.error('[mensajes] error:', error);
        return [];
    }
    return data || [];
}

async function contarRespuestasSinLeer() {
    const clienteId = state.usuarioCliente?.cliente_id;
    if (!clienteId) return 0;
    const { count, error } = await supabase
        .from('mensajes')
        .select('id', { count: 'exact', head: true })
        .eq('cliente_id', clienteId)
        .eq('autor_admin', true)
        .eq('leido_por_cliente', false)
        .is('ejercicio_asignado_id', null);
    if (error) { console.error('[badge-mensajes]', error); return 0; }
    return count || 0;
}

async function actualizarBadgeMensajes() {
    const badge = document.getElementById('nav-badge-mensajes');
    if (!badge) return;
    const n = await contarRespuestasSinLeer();
    badge.hidden = (n === 0);
}

async function marcarRespuestasLeidasYActualizar() {
    try { await supabase.rpc('marcar_respuestas_leidas'); }
    catch (e) { console.error('[marcar-leidas]', e); }
    actualizarBadgeMensajes();
}

async function renderFeedMensajes() {
    const feed = document.getElementById('feed-mensajes');
    if (!feed) return;
    const mensajes = await cargarMensajes();

    if (mensajes.length === 0) {
        feed.innerHTML = `
            <div class="feed-empty">
                <span class="feed-empty__title">Sin mensajes aún</span>
                <p class="feed-empty__text">Aquí aparecerán los mensajes que envíes al adiestrador.</p>
            </div>
        `;
        return;
    }

    // Agrupar por fecha (más reciente arriba)
    const porFecha = {};
    mensajes.forEach((m) => {
        const fecha = formatearFechaRelativa(m.created_at);
        if (!porFecha[fecha]) porFecha[fecha] = [];
        porFecha[fecha].push(m);
    });

    const html = Object.entries(porFecha).map(([fecha, items]) => `
        <div class="feed-date-row">
            <span class="feed-date-label">${escapeHTML(fecha)}</span>
            <span class="feed-date-rule"></span>
        </div>
        <div class="feed-entries">
            ${items.map((m) => {
                const esAdmin = !!m.autor_admin;
                const visto = esAdmin ? '' : (m.leido_por_admin ? ' · Visto' : ' · Enviado');
                return `
                <div class="msj ${esAdmin ? 'msj--eq' : 'msj--yo'}">
                    ${esAdmin ? '<b class="msj__de">El equipo</b>' : '<span class="visually-hidden">Tú: </span>'}
                    <p>${escapeHTML(m.contenido)}</p>
                    <small>${formatearHora(m.created_at)}${visto}</small>
                </div>
                `;
            }).join('')}
        </div>
    `).join('');

    feed.innerHTML = html;
    requestAnimationFrame(() => {
        feed.scrollTop = feed.scrollHeight;
    });
}

// Lleva la pestaña Mensajes al fondo: feed scrolleado a los últimos mensajes y
// composer a la vista. El feed tiene scroll propio (overflow-y), pero con
// muchos mensajes la página también desborda, así que aseguramos ambos.
function scrollMensajesAlFondo() {
    const ejec = () => {
        const feed = document.querySelector('#tab-mensajes .feed-timeline');
        if (feed) feed.scrollTop = feed.scrollHeight;
        const composer = document.getElementById('mensaje-textarea');
        if (composer) composer.scrollIntoView({ block: 'end', behavior: 'instant' });
        // El scroll relevante es el del window, no el del feed.
        window.scrollTo(0, document.body.scrollHeight);
    };
    // Inmediato: cubre llamados con el layout ya listo.
    ejec();
    // Doble rAF: el tab acaba de pasar a display:flex; esperamos al repaint
    // para que el layout tenga altura real.
    requestAnimationFrame(() => requestAnimationFrame(ejec));
    // Fallback para pestañas hidden / PWA en background, donde Chrome throttlea
    // requestAnimationFrame y el doble rAF no llega a correr.
    setTimeout(ejec, 80);
}

async function enviarMensaje() {
    const ta = document.getElementById('mensaje-textarea');
    const btn = document.getElementById('mensaje-enviar');
    const status = document.getElementById('mensaje-status');
    if (!ta || !btn) return;
    const contenido = ta.value.trim();
    if (!contenido) return;

    const clienteId = state.usuarioCliente?.cliente_id;
    const autorId = state.usuarioCliente?.id;
    if (!clienteId) {
        if (status) { status.textContent = 'No hemos podido identificar tu sesión.'; status.classList.add('is-err'); }
        return;
    }

    btn.disabled = true;
    btn.classList.remove('is-ready');
    if (status) { status.textContent = 'Enviando…'; status.classList.remove('is-err'); }

    try {
        const { error } = await supabase
            .from('mensajes')
            .insert({
                cliente_id: clienteId,
                autor_usuario_cliente_id: autorId,
                contenido,
            });
        if (error) throw error;
        ta.value = ''; ta.style.height = 'auto'; ta.scrollTop = 0;
        if (status) { status.textContent = ''; }
        { const v = document.getElementById('msj-volver'); if (v && !v.hidden) { v.textContent = 'Mensaje enviado. Volver a la rutina'; v.classList.add('ok'); } }
        await renderFeedMensajes();
        validarComposerMensaje();
    } catch (e) {
        console.error('[enviar-mensaje] error:', e);
        if (status) { status.textContent = 'No hemos podido enviar. Inténtalo de nuevo.'; status.classList.add('is-err'); }
        btn.disabled = false;
    }
}

function validarComposerMensaje() {
    const ta = document.getElementById('mensaje-textarea');
    const btn = document.getElementById('mensaje-enviar');
    if (!ta || !btn) return;
    const ok = ta.value.trim().length > 0;
    btn.disabled = !ok;
    btn.classList.toggle('is-ready', ok);
}

function bindComposerMensaje() {
    const ta = document.getElementById('mensaje-textarea');
    const btn = document.getElementById('mensaje-enviar');
    if (ta) {
        ta.addEventListener('input', () => {
            validarComposerMensaje();
            ta.style.height = 'auto';
            ta.style.height = Math.min(ta.scrollHeight, 150) + 'px';
        });
    }
    if (btn) btn.addEventListener('click', enviarMensaje);
    document.getElementById('msj-volver')?.addEventListener('click', () => showTab('rutina'));
}

// Aviso "tranquilidad baja": banner no bloqueante que invita a escribirle al
// adiestrador cuando el cliente puntúa tranquilidad <= 2 en un registro.
function mostrarAvisoTranquilidadBaja(nombrePerro, nombreEjercicio) {
    const banner = document.getElementById('aviso-trq-banner');
    if (!banner) return;
    _avisoTrqEjercicio = nombreEjercicio || '';
    const txt = document.getElementById('aviso-trq-texto');
    if (txt) {
        txt.textContent = `¿Le ha costado a ${nombrePerro}? Cuéntaselo a tu adiestrador y lo vemos juntos.`;
    }
    banner.removeAttribute('hidden');
    requestAnimationFrame(() => banner.classList.add('is-open'));
}

function cerrarAvisoTranquilidadBaja() {
    const banner = document.getElementById('aviso-trq-banner');
    if (!banner || banner.hasAttribute('hidden')) return;
    banner.classList.remove('is-open');
    setTimeout(() => banner.setAttribute('hidden', ''), 350);
}

function bindNotasEjercicio() {
    // Bloque B — reporte de entreno por ejercicio.
    document.getElementById('btn-reportar-entreno')
        ?.addEventListener('click', abrirModalReporte);
    document.getElementById('reporte-guardar')
        ?.addEventListener('click', guardarReporteEjercicio);
    document.getElementById('reporte-tarea-hecho')
        ?.addEventListener('click', marcarTareaHecha);

    // "Editar" de cada entreno de hoy (delegado: la lista se repinta por innerHTML).
    document.getElementById('mientreno-lista')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action="editar-entreno"]');
        if (!btn) return;
        const reg = (_misEntrenosCache || []).find((r) => String(r.id) === String(btn.dataset.regId));
        if (reg) abrirModalReporteEdicion(reg);
    });

    // Video del entreno (opcional): subir / cambiar / quitar + validación.
    document.getElementById('reporte-video-btn')
        ?.addEventListener('click', () => document.getElementById('reporte-video-input')?.click());
    document.getElementById('reporte-video-cambiar')
        ?.addEventListener('click', () => document.getElementById('reporte-video-input')?.click());
    document.getElementById('reporte-video-quitar')
        ?.addEventListener('click', quitarVideoSeleccionado);
    document.getElementById('reporte-video-input')
        ?.addEventListener('change', (e) => onVideoSeleccionado(e.target));
    document.getElementById('reporte-video-preparar')
        ?.addEventListener('click', prepararVideoGrande);
    document.getElementById('reporte-video-otro')
        ?.addEventListener('click', () => {
            ocultarVideoGrande();
            document.getElementById('reporte-video-input')?.click();
        });

    // Video del entreno (opcional) — Grabar ahora (Parte 1B).
    document.getElementById('reporte-video-grabar')
        ?.addEventListener('click', iniciarGrabacion);
    document.getElementById('reporte-rec-stop')
        ?.addEventListener('click', detenerGrabacion);
    document.getElementById('reporte-rec-cancel')
        ?.addEventListener('click', cancelarGrabacion);
    aplicarSoporteGrabacion();

    // Aviso de tranquilidad baja: cerrar (X) y "Escribir al adiestrador".
    document.getElementById('aviso-trq-cerrar')
        ?.addEventListener('click', cerrarAvisoTranquilidadBaja);
    document.getElementById('aviso-trq-escribir')
        ?.addEventListener('click', () => {
            cerrarAvisoTranquilidadBaja();
            showTab('mensajes');
            const ta = document.getElementById('mensaje-textarea');
            if (!ta) return;
            // Precargamos solo si el composer está vacío, para no pisar un borrador.
            if (_avisoTrqEjercicio && ta.value.trim() === '') {
                ta.value = `Sobre ${_avisoTrqEjercicio}: `;
                validarComposerMensaje();
            }
            ta.focus();
            try { const n = ta.value.length; ta.setSelectionRange(n, n); } catch (_) {}
            // Aseguramos que el composer quede a la vista (la página puede haber
            // desbordado con el historial de mensajes).
            ta.scrollIntoView({ block: 'end', behavior: 'auto' });
        });

    // Pills de tranquilidad (1..5). Toque sobre el mismo número deselecciona.
    document.querySelectorAll('#reporte-tranquilidad .reporte-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
            const valor = Number(btn.dataset.valor);
            _reporteTranquilidad = (_reporteTranquilidad === valor) ? null : valor;
            document.querySelectorAll('#reporte-tranquilidad .reporte-pill').forEach((p) => {
                const activa = Number(p.dataset.valor) === _reporteTranquilidad;
                p.classList.toggle('is-active', activa);
                p.setAttribute('aria-checked', activa ? 'true' : 'false');
            });
        });
    });

    // El control de marca (un solo input min:seg / pasos / reps) se lee
    // directo del DOM al guardar; no necesita listeners en vivo.
}

// Tipo de control de marca según los campos del ejercicio:
//   tiempo (tiempo_total/parcial) → min:seg · distancia → pasos · resto → reps.
function tipoReporteDeCampos(campos) {
    const cs = campos || [];
    if (cs.includes('tiempo_total') || cs.includes('tiempo_parcial')) return 'tiempo';
    if (cs.includes('distancia')) return 'distancia';
    return 'reps';
}

// Segundos → "M:SS" (para mostrar marca/objetivo de tiempo).
function fmtSegToMinSeg(seg) {
    const s = Math.max(0, Math.floor(Number(seg) || 0));
    const min = Math.floor(s / 60);
    const sec = s % 60;
    return `${min}:${String(sec).padStart(2, '0')}`;
}

// "0:10" para diez segundos no se lee: en las pautas y en la revisión va el
// formato hablado. fmtSegToMinSeg se queda como está para las marcas, que sí
// son un cronómetro.
function fmtSegHumano(seg) {
    const s = Math.max(0, Math.floor(Number(seg) || 0));
    if (s < 60) return s + ' s';
    const m = Math.floor(s / 60);
    const r = s % 60;
    return r ? (m + ' min ' + r + ' s') : (m + ' min');
}

// Las cifras de la revisión, en la unidad de su campo.
function revCifra(n, campo) {
    if (n == null) return '';
    const v = Number(n);
    if (campo === 'objetivo_seg') return fmtSegHumano(v);
    if (campo === 'objetivo_distancia') return v + (v === 1 ? ' paso' : ' pasos');
    if (campo === 'min_semanal') return v + (v === 1 ? ' vez por semana' : ' veces por semana');
    if (campo === 'reps_sugeridas_min') return v + (v === 1 ? ' repetición' : ' repeticiones');
    return String(v);
}

// Qué pasó con el ejercicio, en números. SIN VEREDICTO: nunca decimos
// conseguido ni lo contrario, solo lo que hubo. Decisión de Charly, 19/09/2026.
function revLineaCifras(r) {
    const obj = revCifra(r.objetivo_anterior, r.campo);
    // Las veces por semana no se "alcanzan", se hacen: "llegasteis a 0 veces
    // por semana" no lo diría nadie.
    const esVeces = (r.campo === 'min_semanal');
    const n = (r.alcanzado == null) ? null : Number(r.alcanzado);
    const alc = esVeces
        ? (n == null ? '' : `${n} ${n === 1 ? 'vez' : 'veces'}`)
        : revCifra(r.alcanzado, r.campo);
    const verbo = esVeces ? 'lo hicisteis' : 'llegasteis a';
    if (obj && alc) return `objetivo ${obj}, ${verbo} ${alc}`;
    if (obj) return `objetivo ${obj}`;
    if (alc) return `${verbo} ${alc}`;
    return '';
}

// Ficha abierta ahora mismo, para no pintar la serie de un ejercicio en la
// ficha de otro si el tutor va rápido.
let _serieCtxId = null;

// La revisión de la semana: la última como línea, y la serie entera plegada.
// Solo llegan aquí las que Charly dio por buenas: la RLS no deja salir ni lo
// dudoso ni lo descartado.
async function cargarSerieEjercicio(asignadoId) {
    _serieCtxId = asignadoId;
    const ultEl = document.getElementById('ejercicio-pauta-ultima');
    const serieEl = document.getElementById('ejercicio-serie');
    const listaEl = document.getElementById('ejercicio-serie-lista');
    const cont = document.getElementById('ejercicio-pauta');
    if (!ultEl || !serieEl || !listaEl) return;
    ultEl.hidden = true; ultEl.innerHTML = '';
    serieEl.hidden = true; serieEl.open = false; listaEl.innerHTML = '';

    let filas = [];
    try {
        const { data, error } = await supabase
            .from('revisiones_ejercicio')
            .select('fecha, numero_clase, campo, objetivo_anterior, alcanzado, comentario')
            .eq('asignado_id', asignadoId)
            .order('fecha', { ascending: true })
            .order('creado_en', { ascending: true });
        if (error) throw error;
        filas = data || [];
    } catch (e) {
        console.warn('[serie] no se pudo leer la revisión:', e);
        return;
    }
    if (_serieCtxId !== asignadoId) return;   // cambió de ficha mientras tanto
    if (!filas.length) return;

    // ── La línea: lo último que pasó ──
    const ult = filas[filas.length - 1];
    const cifras = revLineaCifras(ult);
    const com = String(ult.comentario || '').trim();
    const cuerpo = com
        ? escapeHTML(com) + (cifras ? ` <span class="ejercicio-pauta__cifra">(${escapeHTML(cifras)})</span>` : '')
        : (cifras ? escapeHTML(cifras.charAt(0).toUpperCase() + cifras.slice(1)) + '.' : '');
    if (cuerpo) {
        ultEl.innerHTML = '<b>La clase pasada:</b> ' + cuerpo;
        ultEl.hidden = false;
    }

    // ── La serie: solo tiene sentido con dos o más ──
    // Con una sola revisión basta la línea; y si ni siquiera eso salió, el
    // bloque se queda como lo dejó renderPautaEjercicio.
    if (filas.length < 2) { if (cont && !ultEl.hidden) cont.hidden = false; return; }
    const items = filas.map((r) => {
        const cuando = (r.numero_clase != null)
            ? `Clase ${r.numero_clase}`
            : fmtFechaSerie(r.fecha);
        const txt = revLineaCifras(r) || String(r.comentario || '').trim() || '—';
        return `<li><span class="ejercicio-serie__cuando">${escapeHTML(cuando)}</span> ${escapeHTML(txt)}</li>`;
    });
    // Y dónde está el listón ahora, para cerrar la serie con el presente.
    const fila = (state.rutinaFilas || []).find((f) => f.id === asignadoId);
    const campoAhora = ult.campo;
    const ahora = (fila && campoAhora && fila[campoAhora] != null)
        ? revCifra(fila[campoAhora], campoAhora) : '';
    if (ahora) {
        items.push(`<li class="ejercicio-serie__ahora"><span class="ejercicio-serie__cuando">Ahora</span> objetivo ${escapeHTML(ahora)}</li>`);
    }
    listaEl.innerHTML = items.join('');
    serieEl.hidden = false;
    if (cont) cont.hidden = false;
}

function fmtFechaSerie(iso) {
    if (!iso) return '';
    const d = new Date(iso + 'T00:00:00');
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

// Pauta que dejó el adiestrador en la clase, en la propia ficha del ejercicio.
// Es de SOLO LECTURA: la rellena sola la extracción de las escuchas y el tutor
// no carga nada. Si en esa clase no se dijo nada concreto, el bloque no sale.
function renderPautaEjercicio(asignadoId) {
    const cont = document.getElementById('ejercicio-pauta');
    const chipsEl = document.getElementById('ejercicio-pauta-chips');
    const notaEl = document.getElementById('ejercicio-pauta-nota');
    if (!cont || !chipsEl || !notaEl) return;
    const fila = (state.rutinaFilas || []).find((f) => f.id === asignadoId);
    if (!fila) { cont.hidden = true; return; }

    const chips = [];
    if (fila.objetivo_seg != null) chips.push(`Objetivo: ${fmtSegHumano(fila.objetivo_seg)}`);
    if (fila.objetivo_distancia != null) {
        const n = Number(fila.objetivo_distancia);
        chips.push(`Objetivo: ${n} ${n === 1 ? 'paso' : 'pasos'}`);
    }
    // El número de la comida solo se enseña si hizo el ranking: es su posición
    // en él. Sin ranking, el nombre a secas ya sirve.
    if (fila.valor_comida_nombre) {
        chips.push(fila.valor_comida != null
            ? `Comida: ${fila.valor_comida_nombre} (la nº ${Number(fila.valor_comida)} de su ranking)`
            : `Comida: ${fila.valor_comida_nombre}`);
    }
    if (fila.dificultad != null) chips.push(`Dificultad: ${Number(fila.dificultad)}`);
    if (fila.reps_sugeridas_min != null) {
        const rmin = Number(fila.reps_sugeridas_min);
        const rmax = (fila.reps_sugeridas_max != null) ? Number(fila.reps_sugeridas_max) : null;
        chips.push(`Repeticiones: ${(rmax != null && rmax !== rmin) ? `${rmin}-${rmax}` : `${rmin}`}`);
    }
    chipsEl.innerHTML = chips.map((t) => `<span class="reporte-spec">${escapeHTML(t)}</span>`).join('');
    chipsEl.hidden = (chips.length === 0);

    const nota = String(fila.nota_cliente || '').trim();
    notaEl.textContent = nota;
    notaEl.hidden = !nota;

    // La revisión llega por separado (es otra consulta) y puede abrir el
    // bloque aunque hoy no haya ni chips ni nota.
    cont.hidden = (chips.length === 0 && !nota);
    cargarSerieEjercicio(asignadoId);
}

// Pinta el control único de marca + las specs read-only del adiestrador.
// Reutiliza time-ctrl / num-ctrl ya estilados en el modal del cliente.
function renderReporteControl() {
    const cont = document.getElementById('reporte-control');
    if (!cont) return;
    const tipo = tipoReporteDeCampos(_reporteCampos);

    // 19/09/2026: el tutor ya NO carga marcas. Los objetivos los pone Charly en
    // clase y bajan a la ficha como pauta de solo lectura (#reporte-specs).
    // `tipo` se conserva porque las specs de abajo lo siguen usando.
    cont.innerHTML = '';

    // Specs del adiestrador, solo lectura. El objetivo se muestra según el
    // tipo; valor de comida y dificultad si están definidos.
    const specsEl = document.getElementById('reporte-specs');
    if (specsEl) {
        const s = _reporteSpecs || {};
        const chips = [];
        // 19/09/2026: ya NO se filtra por el tipo del catálogo. Cualquier
        // asignación puede llevar cualquier objetivo; se muestra lo que Charly
        // haya dejado relleno en la clase y nada más.
        if (s.objetivoSeg != null) {
            chips.push(`Objetivo: ${fmtSegHumano(s.objetivoSeg)}`);
        }
        if (s.objetivoDistancia != null) {
            const n = Number(s.objetivoDistancia);
            chips.push(`Objetivo: ${n} ${n === 1 ? 'paso' : 'pasos'}`);
        }
        // La comida va por NOMBRE, nunca por número suelto: el 1-5 es la
        // posición en el ranking del perro y solo significa algo si el tutor
        // lo hizo. Decisión de Charly, 19/09/2026.
        if (s.valorComidaNombre) {
            chips.push(s.valorComida != null
                ? `Comida: ${s.valorComidaNombre} (la nº ${Number(s.valorComida)} de su ranking)`
                : `Comida: ${s.valorComidaNombre}`);
        }
        if (s.dificultad != null) chips.push(`Dificultad: ${Number(s.dificultad)}`);
        // Repeticiones sugeridas (guía del adiestrador). Rango si min≠max; un
        // solo número si solo hay min o min===max. Sin min → no se muestra.
        if (s.repsMin != null) {
            const rmin = Number(s.repsMin);
            const rmax = (s.repsMax != null) ? Number(s.repsMax) : null;
            const txt = (rmax != null && rmax !== rmin) ? `${rmin}-${rmax}` : `${rmin}`;
            chips.push(`Repeticiones sugeridas: ${txt}`);
        }
        if (chips.length > 0) {
            specsEl.innerHTML = chips
                .map((t) => `<span class="reporte-spec">${escapeHTML(t)}</span>`)
                .join('');
            specsEl.hidden = false;
        } else {
            specsEl.innerHTML = '';
            specsEl.hidden = true;
        }
    }
}

// ───────────────────────────────────────────────────────────
// Reporte de entreno por ejercicio (Bloque B)
// ───────────────────────────────────────────────────────────

let _completaReg = null;   // entreno de hoy al que se añade nota o vídeo
function abrirModalReporte() {
    if (!_ejercicioModalActualId) {
        toast('Cerrá y reabrí la ficha del ejercicio', 'error');
        return;
    }
    _reporteCampos = _progresoCache.get(_ejercicioModalActualId)?.campos || [];

    // Reporte NUEVO: nunca en modo edición. Título/botón/video en modo "nuevo".
    _editandoRegistroId = null;
    const tituloModal = document.getElementById('modal-reporte-titulo');
    if (tituloModal) tituloModal.textContent = 'Reportar entreno';
    const guardarTxt = document.getElementById('reporte-guardar');
    if (guardarTxt) guardarTxt.textContent = 'Guardar';
    const videoField = document.getElementById('reporte-video-field');
    if (videoField) videoField.hidden = false;

    const nombreEl = document.getElementById('modal-reporte-ejercicio-nombre');
    const tituloOrigen = document.getElementById('modal-ejercicio-titulo');
    if (nombreEl && tituloOrigen) nombreEl.textContent = tituloOrigen.textContent;

    // Reset form
    const notaEl = document.getElementById('reporte-nota');
    if (notaEl) notaEl.value = '';
    const err = document.getElementById('reporte-error');
    if (err) { err.textContent = ''; err.hidden = true; }

    // Se completa uno de hoy, sin crear otro: parte de lo que ya puso.
    const _completa = (dondeSeMarca(_ejercicioModalActualId) || topeHoy(_progresoCache.get(_ejercicioModalActualId))) ? entrenoSinCompletar() : null;
    _completaReg = _completa;
    if (_completa && tituloModal) tituloModal.textContent = 'Añadir nota o vídeo';
    if (_completa && notaEl) notaEl.value = _completa.nota || '';
    if (_completa?.video_path && videoField) videoField.hidden = true;   // el vídeo ya está
    document.getElementById('reporte-trq-op').hidden = !_completa;
    _reporteTranquilidad = _completa?.tranquilidad != null ? Number(_completa.tranquilidad) : null;
    document.querySelectorAll('#reporte-tranquilidad .reporte-pill').forEach((p) => {
        const activa = Number(p.dataset.valor) === _reporteTranquilidad;
        p.classList.toggle('is-active', activa);
        p.setAttribute('aria-checked', activa ? 'true' : 'false');
    });

    // Specs del adiestrador para este ejercicio asignado (read-only) y
    // control de marca según el tipo. Las specs viven en la fila de la rutina.
    const _filaRutina = (state.rutinaFilas || []).find((f) => f.id === _ejercicioModalActualId);
    _reporteSpecs = _filaRutina ? {
        valorComida: _filaRutina.valor_comida ?? null,
        valorComidaNombre: _filaRutina.valor_comida_nombre ?? null,
        dificultad: _filaRutina.dificultad ?? null,
        objetivoSeg: _filaRutina.objetivo_seg ?? null,
        objetivoDistancia: _filaRutina.objetivo_distancia ?? null,
        repsMin: _filaRutina.reps_sugeridas_min ?? null,
        repsMax: _filaRutina.reps_sugeridas_max ?? null,
    } : null;
    renderReporteControl();

    // Reset del video del entreno (estado + preview + errores).
    quitarVideoSeleccionado();
    // Si quedó una grabación a medias (modal cerrado abrupto), liberar cámara.
    liberarRecursosGrabacion();
    document.getElementById('reporte-video-rec')?.setAttribute('hidden', '');

    // Ramificar según categoría: tareas/cambios usan botón "Hecho", no repeticiones.
    const _progActual = _progresoCache.get(_ejercicioModalActualId);
    const _esTareaOCambio = ['tarea', 'cambio_rutina'].includes(_progActual?.categoria);
    const _formEl = document.querySelector('#modal-reporte-ejercicio .reporte-form');
    const _tareaEl = document.getElementById('reporte-tarea');
    const _guardarBtn = document.getElementById('reporte-guardar');
    if (_esTareaOCambio && !_completa) {
        if (_formEl) _formEl.hidden = true;
        if (_guardarBtn) _guardarBtn.hidden = true;
        if (_tareaEl) {
            _tareaEl.hidden = false;
            const hoy = Number(_progActual?.count_dia || 0);
            const hoyEl = document.getElementById('reporte-tarea-hoy');
            if (hoyEl) hoyEl.textContent = `Hoy: ${hoy} ${hoy === 1 ? 'vez' : 'veces'}`;
        }
        abrirModal('modal-reporte-ejercicio');
        return;
    }
    // Ejercicio normal: aseguramos que se vea el form y no la sección tarea.
    if (_formEl) _formEl.hidden = false;
    if (_guardarBtn) _guardarBtn.hidden = false;
    if (_tareaEl) _tareaEl.hidden = true;
    abrirModal('modal-reporte-ejercicio');
}

// Abre el modal en modo EDICIÓN de un entreno ya reportado (solo forma v:2).
// Corrige marca/reps + tranquilidad + nota. El video NO se edita acá.
function abrirModalReporteEdicion(reg) {
    if (!reg?.id || !_ejercicioModalActualId) return;
    _editandoRegistroId = reg.id;
    _completaReg = null;
    document.getElementById('reporte-trq-op').hidden = true;
    _reporteCampos = _progresoCache.get(_ejercicioModalActualId)?.campos || [];

    // Modo "editar": título + botón + ocultar el control de video.
    const tituloModal = document.getElementById('modal-reporte-titulo');
    if (tituloModal) tituloModal.textContent = 'Editar entreno';
    const guardarTxt = document.getElementById('reporte-guardar');
    if (guardarTxt) guardarTxt.textContent = 'Guardar cambios';
    const videoField = document.getElementById('reporte-video-field');
    if (videoField) videoField.hidden = true;

    const nombreEl = document.getElementById('modal-reporte-ejercicio-nombre');
    const tituloOrigen = document.getElementById('modal-ejercicio-titulo');
    if (nombreEl && tituloOrigen) nombreEl.textContent = tituloOrigen.textContent;

    const err = document.getElementById('reporte-error');
    if (err) { err.textContent = ''; err.hidden = true; }

    // Control de marca (mismo tipo que el ejercicio) + specs read-only.
    const _filaRutina = (state.rutinaFilas || []).find((f) => f.id === _ejercicioModalActualId);
    _reporteSpecs = _filaRutina ? {
        valorComida: _filaRutina.valor_comida ?? null,
        valorComidaNombre: _filaRutina.valor_comida_nombre ?? null,
        dificultad: _filaRutina.dificultad ?? null,
        objetivoSeg: _filaRutina.objetivo_seg ?? null,
        objetivoDistancia: _filaRutina.objetivo_distancia ?? null,
        repsMin: _filaRutina.reps_sugeridas_min ?? null,
        repsMax: _filaRutina.reps_sugeridas_max ?? null,
    } : null;
    renderReporteControl();

    // 19/09/2026: ya no hay marca que rellenar. Los registros viejos conservan
    // la suya en datos_registro y se siguen viendo en el historial.

    // Prefill de tranquilidad: activa la pill correspondiente.
    _reporteTranquilidad = (reg.tranquilidad != null) ? Number(reg.tranquilidad) : null;
    document.querySelectorAll('#reporte-tranquilidad .reporte-pill').forEach((p) => {
        const activa = Number(p.dataset.valor) === _reporteTranquilidad;
        p.classList.toggle('is-active', activa);
        p.setAttribute('aria-checked', activa ? 'true' : 'false');
    });

    // Prefill de la nota.
    const notaEl = document.getElementById('reporte-nota');
    if (notaEl) notaEl.value = reg.nota || '';

    // Aseguramos ver el form (no la sección tarea) y el botón de guardar.
    const _formEl = document.querySelector('#modal-reporte-ejercicio .reporte-form');
    const _tareaEl = document.getElementById('reporte-tarea');
    const _guardarBtn = document.getElementById('reporte-guardar');
    if (_formEl) _formEl.hidden = false;
    if (_tareaEl) _tareaEl.hidden = true;
    if (_guardarBtn) _guardarBtn.hidden = false;

    abrirModal('modal-reporte-ejercicio');
}

// Busca la práctica abierta de hoy (LOCAL del cliente) y la devuelve;
// si no existe, la crea. Sin cierre formal — solo necesitamos su id
// para agrupar registros.
async function obtenerOCrearPracticaHoy(perroId) {
    const ahora = new Date();
    const inicio = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), 0, 0, 0, 0);
    const today_start_iso = inicio.toISOString();

    const { data: existentes, error: errSel } = await supabase
        .from('practicas_rutina')
        .select('id')
        .eq('perro_id', perroId)
        .gte('iniciada_en', today_start_iso)
        .is('cerrada_en', null)
        .order('iniciada_en', { ascending: false })
        .limit(1);
    if (errSel) throw errSel;
    if (existentes && existentes.length > 0) return existentes[0].id;

    const { data: creada, error: errIns } = await supabase
        .from('practicas_rutina')
        .insert({
            perro_id: perroId,
            usuario_cliente_id: state.usuarioCliente?.id ?? null,
        })
        .select('id')
        .single();
    if (errIns) throw errIns;
    return creada.id;
}

// ───────────────────────────────────────────────────────────
// Video del entreno (opcional) — Paso 1A
// ───────────────────────────────────────────────────────────

// Lee la duración (en segundos) de un video local. Resuelve null si no se
// puede leer la metadata (validación blanda: el tamaño y el límite del bucket
// siguen protegiendo). Libera el objectURL al terminar.
function leerDuracionVideo(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const v = document.createElement('video');
        v.preload = 'metadata';
        v.onloadedmetadata = () => {
            const d = v.duration;
            URL.revokeObjectURL(url);
            resolve(Number.isFinite(d) ? d : null);
        };
        v.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('No se pudo leer el video'));
        };
        v.src = url;
    });
}

function limpiarVideoPreviewUrl() {
    if (_reporteVideoPreviewUrl) {
        URL.revokeObjectURL(_reporteVideoPreviewUrl);
        _reporteVideoPreviewUrl = null;
    }
}

function setVideoSeleccionado(file) {
    limpiarVideoPreviewUrl();
    _reporteVideoFile = file;
    _reporteVideoPreviewUrl = URL.createObjectURL(file);
    const player = document.getElementById('reporte-video-player');
    const preview = document.getElementById('reporte-video-preview');
    const btn = document.getElementById('reporte-video-btn');
    const grabar = document.getElementById('reporte-video-grabar');
    const hint = document.getElementById('reporte-video-hint');
    if (player) player.src = _reporteVideoPreviewUrl;
    if (preview) preview.hidden = false;
    if (btn) btn.hidden = true;
    if (grabar) grabar.hidden = true;
    if (hint) hint.hidden = true;
}

function quitarVideoSeleccionado() {
    limpiarVideoPreviewUrl();
    ocultarVideoGrande();
    ocultarProgresoVideo();
    _reporteVideoFile = null;
    const player = document.getElementById('reporte-video-player');
    const preview = document.getElementById('reporte-video-preview');
    const btn = document.getElementById('reporte-video-btn');
    const grabar = document.getElementById('reporte-video-grabar');
    const hint = document.getElementById('reporte-video-hint');
    const errEl = document.getElementById('reporte-video-error');
    if (player) player.removeAttribute('src');
    if (preview) preview.hidden = true;
    if (btn) btn.hidden = false;
    if (grabar) grabar.hidden = false;
    if (hint) hint.hidden = false;
    if (errEl) { errEl.textContent = ''; errEl.hidden = true; }
    // Respetar el fallback: si no hay soporte de grabación, ocultar de nuevo.
    aplicarSoporteGrabacion();
}

// Valida un File de video (tipo blando, tamaño, duración) y, si pasa,
// lo deja seleccionado con preview. Reusable: la usa tanto el flujo de
// "Subir video" (onVideoSeleccionado) como "Grabar ahora" (Parte 1B).
async function procesarVideoFile(file, yaComprimido = false) {
    const errEl = document.getElementById('reporte-video-error');
    const showVErr = (m) => { if (errEl) { errEl.textContent = m; errEl.hidden = false; } };
    if (errEl) { errEl.textContent = ''; errEl.hidden = true; }

    if (!file) return;

    // Tipo (chequeo blando).
    if (!file.type || !file.type.startsWith('video/')) {
        showVErr('Ese archivo no parece un video. Usa MP4, MOV o WEBM.');
        return;
    }
    // Duración (blanda) — va primero: si el clip es largo, ese es el aviso útil.
    let dur = null;
    try {
        dur = await leerDuracionVideo(file);
    } catch (_) {
        dur = null; // metadata ilegible → dejamos pasar (validación blanda)
    }
    if (dur != null && dur > VIDEO_MAX_SEG) {
        showVErr('El video dura más de 1 minuto. Elige un clip más corto.');
        return;
    }

    // Tamaño. Hasta 25 MB sube tal cual; por encima le ofrecemos prepararlo
    // (comprimir) en el propio móvil, que además sube mucho más rápido.
    const limite = yaComprimido ? VIDEO_MAX_BYTES : VIDEO_DIRECTO_MAX_BYTES;
    if (file.size > limite) {
        const mb = Math.round(file.size / 1048576);
        if (yaComprimido) {
            showVErr('Incluso preparado, el video pesa ' + mb + ' MB. Prueba con un clip más corto.');
            return;
        }
        if (!soportaCompresionVideo() || file.size > VIDEO_COMPRIMIR_MAX_BYTES) {
            // No podemos comprimirlo aquí: si aun así cabe, que lo suba tal cual.
            if (file.size <= VIDEO_MAX_BYTES) { setVideoSeleccionado(file); return; }
            showVErr('Este video pesa ' + mb + ' MB y el máximo son 60 MB. Usa "Grabar ahora" o elige un clip más corto.');
            return;
        }
        mostrarVideoGrande(file, mb, dur);
        return;
    }

    setVideoSeleccionado(file);
}

// ── Video demasiado grande: prepararlo (comprimir) en el propio móvil ──
// Los teléfonos graban en 4K y medio minuto puede pesar 200 MB. En vez de
// rebotar al tutor, le ofrecemos re-codificar el clip aquí mismo: se reproduce
// en un <video> oculto, cada fotograma se pinta en un canvas de 720p y
// MediaRecorder graba ese canvas. Tarda lo que dura el clip, así que se lo
// avisamos y lo lanza él con un botón (iOS sólo deja reproducir tras un toque).

function soportaCompresionVideo() {
    try {
        if (typeof MediaRecorder === 'undefined') return false;
        const c = document.createElement('canvas');
        return typeof c.captureStream === 'function';
    } catch (_) {
        return false;
    }
}

function mostrarVideoGrande(file, mb, dur) {
    _videoGrandePendiente = file;
    const texto = document.getElementById('reporte-video-grande-texto');
    if (texto) {
        const seg = dur != null ? Math.max(1, Math.round(dur)) : null;
        texto.textContent = 'Este video pesa ' + mb + ' MB. Puedo prepararlo aquí para que '
            + 'ocupe mucho menos y suba rápido'
            + (seg ? ' (tarda unos ' + seg + ' segundos, lo que dura el video).' : ' (tarda lo que dura el video).')
            + ' No cierres la app mientras tanto.';
    }
    document.getElementById('reporte-video-grande')?.removeAttribute('hidden');
    document.getElementById('reporte-video-btn')?.setAttribute('hidden', '');
    document.getElementById('reporte-video-grabar')?.setAttribute('hidden', '');
    document.getElementById('reporte-video-hint')?.setAttribute('hidden', '');
}

function ocultarVideoGrande() {
    _videoGrandePendiente = null;
    document.getElementById('reporte-video-grande')?.setAttribute('hidden', '');
    if (!_reporteVideoFile) {
        document.getElementById('reporte-video-btn')?.removeAttribute('hidden');
        document.getElementById('reporte-video-grabar')?.removeAttribute('hidden');
        document.getElementById('reporte-video-hint')?.removeAttribute('hidden');
        aplicarSoporteGrabacion();
    }
}

function mostrarProgresoVideo(p) {
    const caja = document.getElementById('reporte-video-progreso');
    const barra = document.getElementById('reporte-video-barra');
    const texto = document.getElementById('reporte-video-progreso-texto');
    if (caja) caja.hidden = false;
    const pct = Math.max(0, Math.min(100, Math.round((p || 0) * 100)));
    if (barra) barra.style.width = pct + '%';
    if (texto) texto.textContent = 'Preparando el video… ' + pct + '%';
}

function ocultarProgresoVideo() {
    const caja = document.getElementById('reporte-video-progreso');
    const barra = document.getElementById('reporte-video-barra');
    if (caja) caja.hidden = true;
    if (barra) barra.style.width = '0%';
}

async function prepararVideoGrande() {
    const file = _videoGrandePendiente;
    if (!file) return;
    const errEl = document.getElementById('reporte-video-error');
    if (errEl) { errEl.textContent = ''; errEl.hidden = true; }
    document.getElementById('reporte-video-grande')?.setAttribute('hidden', '');
    mostrarProgresoVideo(0);
    let comprimido = null;
    try {
        comprimido = await comprimirVideo(file, mostrarProgresoVideo);
    } catch (e) {
        console.error('[video] no se pudo preparar el video:', e);
    }
    ocultarProgresoVideo();
    _videoGrandePendiente = null;
    if (!comprimido) {
        if (errEl) {
            errEl.textContent = 'No pude preparar el video en este teléfono. Usa "Grabar ahora" o elige un clip más corto.';
            errEl.hidden = false;
        }
        document.getElementById('reporte-video-btn')?.removeAttribute('hidden');
        document.getElementById('reporte-video-grabar')?.removeAttribute('hidden');
        document.getElementById('reporte-video-hint')?.removeAttribute('hidden');
        aplicarSoporteGrabacion();
        return;
    }
    // Si al comprimir salió más pesado que el original (clip ya ligero), nos
    // quedamos con el que menos pese.
    await procesarVideoFile(comprimido.size < file.size ? comprimido : file, true);
}

async function comprimirVideo(file, onProgreso, maxSeg = VIDEO_MAX_SEG, bps = VIDEO_COMPRIMIR_BPS) {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'auto';
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.src = url;

    // Desbloqueo de reproducción: esta llamada ocurre todavía dentro del toque
    // del tutor (iOS no deja reproducir fuera de un gesto).
    const desbloqueo = video.play().catch(() => {});

    let audioCtx = null;
    let stream = null;
    let rec = null;
    let rafId = null;
    let guardia = null;

    const limpiar = () => {
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
        if (guardia) { clearTimeout(guardia); guardia = null; }
        try { video.pause(); } catch (_) {}
        try { stream?.getTracks().forEach((t) => t.stop()); } catch (_) {}
        try { audioCtx?.close(); } catch (_) {}
        video.removeAttribute('src');
        try { video.load(); } catch (_) {}
        URL.revokeObjectURL(url);
    };

    try {
        await new Promise((res, rej) => {
            if (video.readyState >= 1) return res();
            const t = setTimeout(() => rej(new Error('timeout-metadata')), 20000);
            video.onloadedmetadata = () => { clearTimeout(t); res(); };
            video.onerror = () => { clearTimeout(t); rej(new Error('metadata')); };
        });

        const anchoNat = video.videoWidth;
        const altoNat = video.videoHeight;
        if (!anchoNat || !altoNat) throw new Error('sin-dimensiones');

        await desbloqueo;
        try { video.pause(); } catch (_) {}
        if (video.currentTime > 0.05) {
            await new Promise((res) => {
                const t = setTimeout(res, 3000);
                video.onseeked = () => { clearTimeout(t); res(); };
                video.currentTime = 0;
            });
        }

        const escala = Math.min(1, VIDEO_COMPRIMIR_LADO / Math.max(anchoNat, altoNat));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(2, Math.round((anchoNat * escala) / 2) * 2);
        canvas.height = Math.max(2, Math.round((altoNat * escala) / 2) * 2);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        stream = canvas.captureStream(30);

        // Sonido: lo enrutamos por WebAudio, así queda grabado sin sonar por el
        // altavoz. Si el navegador no lo permite, seguimos sin audio.
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (AC) {
                audioCtx = new AC();
                if (audioCtx.state === 'suspended') { try { await audioCtx.resume(); } catch (_) {} }
                const fuente = audioCtx.createMediaElementSource(video);
                const destino = audioCtx.createMediaStreamDestination();
                fuente.connect(destino);
                const pista = destino.stream.getAudioTracks()[0];
                if (pista) stream.addTrack(pista);
            }
        } catch (_) { /* sin sonido */ }

        // Orden por compatibilidad al reproducir: H.264 en mp4 (lo que da
        // Safari/iOS y abre cualquier cosa), luego webm. Evitamos el
        // 'video/mp4' pelado de Chrome: mete VP9 en mp4 y Safari no lo abre.
        const candidatos = [
            'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
            'video/mp4;codecs=avc1',
            'video/webm;codecs=vp8,opus',
            'video/webm;codecs=vp9,opus',
            'video/webm',
        ];
        const mime = candidatos.find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch (_) { return false; } }) || '';
        const opciones = { videoBitsPerSecond: bps, audioBitsPerSecond: 64000 };
        if (mime) opciones.mimeType = mime;
        rec = new MediaRecorder(stream, opciones);

        const trozos = [];
        rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) trozos.push(e.data); };
        const fin = new Promise((res) => { rec.onstop = res; });
        rec.start(1000);

        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
        const pintar = () => {
            rafId = null;
            if (video.ended) return;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            if (dur && onProgreso) onProgreso(Math.min(0.99, video.currentTime / dur));
            rafId = requestAnimationFrame(pintar);
        };
        video.onended = () => { try { rec.stop(); } catch (_) {} };

        try {
            await video.play();
        } catch (_) {
            video.muted = true;
            await video.play();
        }
        pintar();

        // Red de seguridad: si el video se atasca, cortamos igual.
        guardia = setTimeout(() => { try { rec.stop(); } catch (_) {} }, (maxSeg + 15) * 1000);
        await fin;
        if (onProgreso) onProgreso(1);

        const salida = String(rec.mimeType || mime || 'video/webm').toLowerCase();
        const esMp4 = salida.startsWith('video/mp4');
        const tipo = esMp4 ? 'video/mp4' : 'video/webm';
        const blob = new Blob(trozos, { type: tipo });
        if (!blob.size) throw new Error('salida-vacia');
        return new File([blob], esMp4 ? 'entreno.mp4' : 'entreno.webm', { type: tipo });
    } finally {
        limpiar();
    }
}

// Valida un archivo elegido por el cliente (tamaño, duración, tipo) y, si pasa,
// lo deja seleccionado con preview. No sube nada todavía.
async function onVideoSeleccionado(input) {
    const file = input.files && input.files[0];
    // Permitir volver a elegir el mismo archivo más adelante (reset del input).
    input.value = '';
    if (!file) return;
    await procesarVideoFile(file);
}

// ── Grabar ahora (Parte 1B) ─────────────────────────────────────────────

// Libera la cámara, el recorder y el timer si quedó una grabación a medias.
// Idempotente: se puede llamar siempre sin riesgo.
function liberarRecursosGrabacion() {
    if (_grabTimer) { clearInterval(_grabTimer); _grabTimer = null; }
    if (_grabRecorder && _grabRecorder.state !== 'inactive') {
        try { _grabRecorder.onstop = null; _grabRecorder.stop(); } catch (_) {}
    }
    _grabRecorder = null;
    _grabChunks = [];
    if (_grabStream) {
        _grabStream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
        _grabStream = null;
    }
    const live = document.getElementById('reporte-rec-live');
    if (live) { live.srcObject = null; }
}

function actualizarTimerUI(seg) {
    const el = document.getElementById('reporte-rec-timer');
    if (!el) return;
    const s = Math.max(0, Math.floor(seg));
    const mm = Math.floor(s / 60);
    const ss = String(s % 60).padStart(2, '0');
    el.textContent = `${mm}:${ss}`;
}

async function iniciarGrabacion() {
    // Defensivo: si llegó acá sin soporte (no debería, el fallback oculta el botón).
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        return;
    }

    // Pedir cámara trasera + audio.
    try {
        _grabStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: true,
        });
    } catch (err) {
        const errEl = document.getElementById('reporte-video-error');
        if (errEl) {
            errEl.textContent = 'No se pudo acceder a la cámara. Puedes subir un video en su lugar.';
            errEl.hidden = false;
        }
        return;
    }

    // Conectar al preview-en-vivo.
    const live = document.getElementById('reporte-rec-live');
    if (live) { live.srcObject = _grabStream; await live.play().catch(() => {}); }

    // Toggle UI: entrar a estado "grabando".
    document.getElementById('reporte-video-btn')?.setAttribute('hidden', '');
    document.getElementById('reporte-video-grabar')?.setAttribute('hidden', '');
    document.getElementById('reporte-video-hint')?.setAttribute('hidden', '');
    const errEl = document.getElementById('reporte-video-error');
    if (errEl) { errEl.textContent = ''; errEl.hidden = true; }
    document.getElementById('reporte-video-rec')?.removeAttribute('hidden');

    // Elegir mimeType (primero soportado). Orden por compatibilidad al
    // reproducir: H.264 en mp4 antes que webm; el 'video/mp4' pelado de Chrome
    // mete VP9 dentro de un mp4 y Safari no lo abre.
    const candidatos = [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4;codecs=avc1',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp9,opus',
        'video/webm',
    ];
    _grabMimeType = candidatos.find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch (_) { return false; } }) || '';

    // Instanciar MediaRecorder (bitrate acotado: 60 s no llegan ni a 20 MB).
    const opcionesGrab = { videoBitsPerSecond: VIDEO_GRABAR_BPS, audioBitsPerSecond: 64000 };
    if (_grabMimeType) opcionesGrab.mimeType = _grabMimeType;
    _grabRecorder = new MediaRecorder(_grabStream, opcionesGrab);
    _grabChunks = [];
    _grabRecorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) _grabChunks.push(e.data); };
    _grabRecorder.onstop = onGrabacionDetenida;
    _grabRecorder.start();

    // Countdown visible (60 → 0), corte automático a los 60s.
    _grabSegundosRest = 60;
    actualizarTimerUI(_grabSegundosRest);
    _grabTimer = setInterval(() => {
        _grabSegundosRest -= 1;
        actualizarTimerUI(_grabSegundosRest);
        if (_grabSegundosRest <= 0) {
            clearInterval(_grabTimer);
            _grabTimer = null;
            try { _grabRecorder?.stop(); } catch (_) {}
        }
    }, 1000);
}

async function onGrabacionDetenida() {
    // Limpiar timer.
    if (_grabTimer) { clearInterval(_grabTimer); _grabTimer = null; }

    // Liberar cámara (pero conservamos chunks/recorder hasta armar el File).
    if (_grabStream) {
        _grabStream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
        _grabStream = null;
    }
    const live = document.getElementById('reporte-rec-live');
    if (live) { live.srcObject = null; }

    // Ocultar UI de grabación; procesarVideoFile mostrará el preview después.
    document.getElementById('reporte-video-rec')?.setAttribute('hidden', '');

    // Normalizar MIME real a uno de los 3 que acepta subirVideoEntreno.
    // El mimeType del recorder puede traer codecs (ej. 'video/webm;codecs=vp8').
    const realMime = (_grabRecorder?.mimeType || _grabMimeType || '').toLowerCase();
    let typeNormalizado, ext;
    if (realMime.startsWith('video/mp4')) {
        typeNormalizado = 'video/mp4'; ext = 'mp4';
    } else if (realMime.startsWith('video/webm')) {
        typeNormalizado = 'video/webm'; ext = 'webm';
    } else {
        // Caso raro: no se reconoce. Dejamos al fallback de procesarVideoFile.
        typeNormalizado = realMime || 'video/webm';
        ext = 'webm';
    }
    const blob = new Blob(_grabChunks, { type: typeNormalizado });
    const file = new File([blob], `grabacion.${ext}`, { type: typeNormalizado });
    _grabChunks = [];
    _grabRecorder = null;

    // Pasar al flujo de 1A (valida tamaño/duración/tipo y, si pasa, preview).
    await procesarVideoFile(file);
}

function detenerGrabacion() {
    if (_grabTimer) { clearInterval(_grabTimer); _grabTimer = null; }
    try { _grabRecorder?.stop(); } catch (_) {}
    // onGrabacionDetenida se encarga del resto.
}

function cancelarGrabacion() {
    liberarRecursosGrabacion();
    // Volver al estado inicial: ocultar rec, mostrar btn+grabar+hint, sin error.
    document.getElementById('reporte-video-rec')?.setAttribute('hidden', '');
    document.getElementById('reporte-video-btn')?.removeAttribute('hidden');
    document.getElementById('reporte-video-grabar')?.removeAttribute('hidden');
    document.getElementById('reporte-video-hint')?.removeAttribute('hidden');
    const errEl = document.getElementById('reporte-video-error');
    if (errEl) { errEl.textContent = ''; errEl.hidden = true; }
}

// Si el dispositivo no soporta grabación, esconder "Grabar ahora".
function aplicarSoporteGrabacion() {
    const btn = document.getElementById('reporte-video-grabar');
    if (!btn) return;
    const soportado = !!(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';
    if (!soportado) {
        btn.hidden = true;
    }
}

// Sube el video al bucket privado entrenos-videos en {cliente_id}/{uuid}.{ext}
// y devuelve el path. Lanza si el tipo no es soportado, falta cuenta o falla
// la subida. (Bucket privado: NO se usa getPublicUrl.)
async function subirVideoEntreno(file) {
    const extPorMime = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
    const ext = extPorMime[file.type];
    if (!ext) throw new Error('Tipo de video no soportado. Usa MP4, MOV o WEBM.');
    const cliente_id = state.usuarioCliente?.cliente_id;
    if (!cliente_id) throw new Error('No pude identificar tu cuenta. Recarga la app.');
    const path = `${cliente_id}/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await supabase.storage
        .from('entrenos-videos')
        .upload(path, file, { contentType: file.type, upsert: false });
    if (upErr) throw upErr;
    return path;
}

// Lo que cambia después de que el equipo lo viera vuelve a sus pendientes. Su
// comentario y la fecha en que lo vio se quedan: el panel los usa.
function otraVezPendiente(antes, trq, nota, video = null) {
    const igual = antes && !video && (antes.nota || null) === nota && (antes.tranquilidad ?? null) === trq;
    return igual ? {} : { visto_por_admin: false };
}

async function guardarReporteEjercicio() {
    const errBox = document.getElementById('reporte-error');
    const showErr = (msg) => {
        if (errBox) { errBox.textContent = msg; errBox.hidden = false; }
    };
    if (errBox) { errBox.textContent = ''; errBox.hidden = true; }

    const nota = document.getElementById('reporte-nota').value.trim() || null;
    const trq = _reporteTranquilidad;

    // 19/09/2026: el tutor ya no carga marcas. Solo queda constancia de que lo
    // hizo y de cómo lo pasó el perro.
    const datos_registro = { v: 2 };

    const completa = _editandoRegistroId == null ? _completaReg : null;
    if (completa && !nota && !_reporteVideoFile && (trq == null || trq === Number(completa.tranquilidad))) {
        showErr('Escribe una nota, sube un vídeo o marca cómo lo pasó tu perro.');
        return;
    }
    if (!completa && trq == null) {
        showErr('Marca cómo lo pasó tu perro.');
        return;
    }

    const perroId = state.perroSeleccionadoId;
    if (!perroId) {
        showErr('No hay perro seleccionado.');
        return;
    }

    const btn = document.getElementById('reporte-guardar');
    if (btn) btn.disabled = true;
    const asignadoId = _ejercicioModalActualId;
    const esEdicion = (_editandoRegistroId != null);
    let sumado = false; // el reporte se añadió al entreno que ya estaba marcado hoy

    // Lo de hoy se mira antes de subir nada: si ya está el tope y no hay ninguno
    // por completar, no se apunta otro.
    let marcado = null;
    if (!esEdicion) {
        try {
            const { data: deHoy, error: errHoy } = await supabase
                .from('registros_ejercicio')
                .select('id, nota, video_path, datos_registro')
                .eq('ejercicio_asignado_id', asignadoId)
                .gte('registrado_en', inicioDiaLocalIso())
                .order('registrado_en', { ascending: false });
            if (errHoy) throw errHoy;
            const hechos = (deHoy || []).filter((r) => r.datos_registro?.tipo !== 'uso');
            const max = Number(_progresoCache.get(asignadoId)?.max_diario) || 0;
            const tope = max > 0 && hechos.length >= max;
            // Al completar uno de hoy nunca se crea otro.
            if (completa) marcado = hechos.find((r) => r.id === completa.id) || null;
            if (completa && !marcado) {
                showErr('Ese entreno ya no está. Cierra y vuelve a abrir el ejercicio.');
                if (btn) btn.disabled = false;
                return;
            }
            if (tope && !marcado) {
                showErr('Por hoy ya está: este ejercicio ya tiene todos los entrenos del día.');
                if (btn) btn.disabled = false;
                return;
            }
        } catch (e) {
            console.error('[reporte] no se pudo leer lo de hoy:', e);
            showErr('No pudimos guardar el reporte. Inténtalo de nuevo.');
            if (btn) btn.disabled = false;
            return;
        }
    }

    // Video del entreno (opcional). Solo en reporte NUEVO: al editar no se toca
    // el video. Se sube ANTES del insert para persistir el path; si la subida
    // falla, NO bloquea el guardado.
    let videoPath = null;
    if (!esEdicion && _reporteVideoFile) {
        try {
            videoPath = await subirVideoEntreno(_reporteVideoFile);
        } catch (e) {
            console.error('[reporte] error subiendo video:', e);
            if (completa && !nota && trq == null) { showErr('No hemos podido subir el vídeo. Inténtalo de nuevo.'); if (btn) btn.disabled = false; return; }
            // No bloquear: el video es opcional. Aceptar = guardar sin video;
            // Cancelar = volver (el cliente puede reintentar el guardado).
            const guardarSinVideo = window.confirm(
                'No hemos podido subir el vídeo. ¿Quieres guardar el entreno sin el vídeo? '
                + '(Cancela para volver e intentarlo de nuevo.)');
            if (!guardarSinVideo) { if (btn) btn.disabled = false; return; }
            videoPath = null;
        }
    }

    try {
        if (esEdicion) {
            // EDICIÓN: UPDATE de marca + tranquilidad + nota. NO tocamos
            // practica_id ni video_path.
            const antes = (_misEntrenosCache || []).find((x) => x.id === _editandoRegistroId);
            const { error } = await supabase
                .from('registros_ejercicio')
                .update({ datos_registro, tranquilidad: trq, nota, ...otraVezPendiente(antes, trq, nota) })
                .eq('id', _editandoRegistroId);
            if (error) throw error;
            _editandoRegistroId = null;
        } else {
            // Reporte NUEVO: un INSERT independiente del día.
            const practica_id = await obtenerOCrearPracticaHoy(perroId);
            const insertPayload = {
                practica_id,
                ejercicio_asignado_id: asignadoId,
                datos_registro,
                tranquilidad: trq,
                nota,
            };
            if (videoPath) {
                insertPayload.video_path = videoPath;
                insertPayload.video_subido_en = new Date().toISOString();
            }
            if (marcado) {
                const cambios = { tranquilidad: trq, nota, ...otraVezPendiente(_completaReg || marcado, trq, nota, videoPath) };
                if (videoPath) { cambios.video_path = videoPath; cambios.video_subido_en = new Date().toISOString(); }
                const { error } = await supabase.from('registros_ejercicio').update(cambios).eq('id', marcado.id);
                if (error) throw error;
                sumado = true;
            } else {
                const { error } = await supabase
                    .from('registros_ejercicio')
                    .insert(insertPayload);
                if (error) throw error;
            }
        }

        // "Pulso de logro": con este entreno se completa la semana.
        const cumplidoAntes = _ejercicioCumplido(_progresoCache.get(asignadoId));
        try {
            await cargarProgresoPerro(perroId);
        } catch (e) {
            // No bloquea el flujo: solo dejamos sin refrescar.
            console.error('[reporte] no se pudo refrescar progreso:', e);
        }
        const justoCumplido = !cumplidoAntes && _ejercicioCumplido(_progresoCache.get(asignadoId));

        // Refrescar la lista "Mis entrenos" del modal de detalle que
        // queda debajo, así el cliente ve el registro nuevo al cerrar.
        try {
            if (_ejercicioModalActualId === asignadoId) renderProgresoEnModal(asignadoId);
            await cargarMisEntrenos(asignadoId);
        } catch (e) {
            console.error('[reporte] no se pudo refrescar mis entrenos:', e);
        }

        // Si el cliente está en "Mi progreso", refrescar la racha + lista
        // ahora (la rutina no se ve, pero la vista debajo sí).
        if (state.rutinaModo === 'progreso') {
            cargarVistaProgreso();
        }

        // Tranquilidad del registro recién guardado.
        const trqGuardada = trq;
        // Capturamos nombres antes de cerrar el modal para el aviso posterior.
        const nombrePerroAviso = state.perros.find((p) => p.id === perroId)?.nombre || 'tu perro';
        const nombreEjAviso = document.getElementById('modal-reporte-ejercicio-nombre')
            ?.textContent?.trim() || '';

        cerrarModal('modal-reporte-ejercicio');
        if (sumado) {
            toast('Añadido a vuestro entreno de hoy');
        } else {
            toast(esEdicion ? 'Cambios guardados' : 'Entreno registrado');
        }

        // Si el perro lo pasó mal (tranquilidad <= 2), ofrecemos contárselo
        // al adiestrador. Banner no bloqueante, una vez por registro.
        if (trqGuardada != null && trqGuardada <= 2 && !(completa && Number(completa.tranquilidad) === trqGuardada)) {
            mostrarAvisoTranquilidadBaja(nombrePerroAviso, nombreEjAviso);
        }

        // Re-render de la rutina (chips + anillo) y, si corresponde, pulso.
        await renderRutinaPerroSeleccionado();
        if (justoCumplido) marcarPulsoLogro(asignadoId);
    } catch (e) {
        console.error('[reporte] error:', e);
        const msg = 'No pudimos guardar el reporte. Inténtalo de nuevo.';
        toast(msg, 'error');
        showErr(msg);
    } finally {
        if (btn) btn.disabled = false;
    }
}

async function marcarTareaHecha() {
    const asignadoId = _ejercicioModalActualId;
    const perroId = state.perroSeleccionadoId;
    if (!asignadoId || !perroId) return;
    const btn = document.getElementById('reporte-tarea-hecho');
    if (btn) btn.disabled = true;
    try {
        if (await topeHoyEnBase(asignadoId)) { toast(TOPE_TXT, 'info', 3000); return; }
        const practica_id = await obtenerOCrearPracticaHoy(perroId);
        const { error } = await supabase
            .from('registros_ejercicio')
            .insert({
                practica_id,
                ejercicio_asignado_id: asignadoId,
                datos_registro: {},
                tranquilidad: null,
                nota: null,
            });
        if (error) throw error;
        await cargarProgresoPerro(perroId);
        const prog = _progresoCache.get(asignadoId);
        const hoy = Number(prog?.count_dia || 0);
        const hoyEl = document.getElementById('reporte-tarea-hoy');
        if (hoyEl) hoyEl.textContent = `Hoy: ${hoy} ${hoy === 1 ? 'vez' : 'veces'}`;
        renderProgresoEnModal(asignadoId);
        try { await cargarMisEntrenos(asignadoId); } catch (e) {}
        if (state.rutinaModo === 'progreso') cargarVistaProgreso();
        await renderRutinaPerroSeleccionado();
        toast('¡Hecho!');
    } catch (e) {
        console.error('[tarea-hecha] error:', e);
        toast('No hemos podido guardarlo. Prueba de nuevo.', 'error');
    } finally {
        if (btn) btn.disabled = false;
    }
}

// ───────────────────────────────────────────────────────────
// "Mis entrenos" dentro del modal de detalle del ejercicio
// ───────────────────────────────────────────────────────────

function fmtFechaCliente(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const ayer = new Date(hoy); ayer.setDate(ayer.getDate() - 1);
    const dDia = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    if (dDia.getTime() === hoy.getTime()) return 'Hoy';
    if (dDia.getTime() === ayer.getTime()) return 'Ayer';
    const str = d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
    // "sáb. 23 may." → "Sáb 23 may"
    return str.replace(/\./g, '').replace(/^\w/, (c) => c.toUpperCase());
}

// ¿El registro es de HOY? Comparación por día LOCAL (mismo criterio que
// fmtFechaCliente / obtenerOCrearPracticaHoy). NO usar toISOString: en Madrid
// (UTC+2) eso correría el día y rompería el gate de edición.
function esDeHoyLocal(iso) {
    if (!iso) return false;
    const d = new Date(iso);
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const dDia = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return dDia.getTime() === hoy.getTime();
}

function fmtHoraCliente(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function fmtRepesCliente(datos) {
    if (!datos) return '';
    // Forma NUEVA (v:2): una sola marca por entreno.
    if (datos.v === 2) {
        if (datos.reps != null) {
            const n = Number(datos.reps);
            return `${n} ${n === 1 ? 'repetición' : 'repeticiones'}`;
        }
        if (datos.mejor_seg != null) return `Mejor marca: ${fmtSegToMinSeg(datos.mejor_seg)}`;
        if (datos.mejor_pasos != null) {
            const n = Number(datos.mejor_pasos);
            return `Mejor marca: ${n} ${n === 1 ? 'paso' : 'pasos'}`;
        }
        return '';
    }
    // Forma VIEJA (historial de 104 reportes): lista de repeticiones. No tocar.
    if (!Array.isArray(datos.repeticiones) || datos.repeticiones.length === 0) return '';
    const n = datos.repeticiones.length;
    const totalSeg = Number(datos.tiempo_total_seg) || 0;
    const palabra = n === 1 ? 'rep' : 'reps';
    if (totalSeg === 0) return `${n} ${palabra} · sin duración`;
    const min = Math.floor(totalSeg / 60);
    const sec = totalSeg % 60;
    const dur = sec === 0 ? `${min} min` : `${min} min ${sec}s`;
    return `${n} ${palabra} · ${dur}`;
}

async function cargarMisEntrenos(asignadoId) {
    const cont = document.getElementById('mientreno');
    const loading = document.getElementById('mientreno-loading');
    const empty = document.getElementById('mientreno-empty');
    const lista = document.getElementById('mientreno-lista');
    if (!cont || !loading || !empty || !lista) return;

    if (!asignadoId) {
        cont.hidden = true;
        loading.hidden = true;
        empty.hidden = true;
        lista.hidden = true;
        return;
    }

    cont.hidden = false;
    loading.hidden = false;
    empty.hidden = true;
    lista.hidden = true;
    lista.innerHTML = '';

    try {
        const { data, error } = await supabase
            .from('registros_ejercicio')
            .select('id, registrado_en, datos_registro, tranquilidad, nota, video_path, visto_por_admin, comentario_admin, visto_en')
            .eq('ejercicio_asignado_id', asignadoId)
            .order('registrado_en', { ascending: false })
            .limit(10);
        if (error) throw error;
        if (_ejercicioModalActualId !== asignadoId) return; // ya abrió otra ficha

        loading.hidden = true;
        _misEntrenosCache = data || [];
        pintarBotonReportar(asignadoId);
        if (!data || data.length === 0) {
            empty.hidden = false;
            lista.hidden = true;
            return;
        }
        lista.innerHTML = data.map(renderMiEntrenoItem).join('');
        lista.hidden = false;
        empty.hidden = true;
        if (_verRegistroId) {
            const li = lista.querySelector(`[data-reg="${CSS.escape(_verRegistroId)}"]`); _verRegistroId = null;
            li?.classList.add('is-buscado');
            setTimeout(() => (li || cont).scrollIntoView({ behavior: 'smooth', block: 'center' }), 350);
        }
    } catch (e) {
        console.error('[mientreno] error cargando:', e);
        // Defensivo: ocultar la sección entera para no dejar UI rota.
        cont.hidden = true;
    }
}

function renderMiEntrenoItem(reg) {
    const fecha = fmtFechaCliente(reg.registrado_en);
    const hora = fmtHoraCliente(reg.registrado_en);
    const repesTexto = fmtRepesCliente(reg.datos_registro);
    const tq = (reg.tranquilidad != null) ? Number(reg.tranquilidad) : null;

    const tqChip = (tq != null)
        ? `<span class="mientreno-tq mientreno-tq--${tq}" role="img" aria-label="Cómo lo pasó: ${tq} de 5">${['😟', '🙁', '😐', '🙂', '😄'][tq - 1] || ''}</span>`
        : '';
    const datos = repesTexto
        ? `<p class="mientreno-item__datos">${escapeHTML(repesTexto)}</p>`
        : '';
    const nota = reg.nota
        ? `<p class="mientreno-item__nota">${escapeHTML(reg.nota)}</p>`
        : '';
    // Visto + comentario del adiestrador (solo cuando ya lo revisó).
    const visto = reg.visto_por_admin
        ? '<p class="mientreno-item__visto">✓ Visto por tu adiestrador</p>'
        : '';
    const comentario = reg.comentario_admin
        ? `<div class="mientreno-item__comentario"><span class="mientreno-item__comentario-label">Tu adiestrador:</span> ${escapeHTML(reg.comentario_admin)}</div>`
        : '';

    // Editar: solo entrenos de HOY y con la forma nueva (v:2). Los días
    // anteriores y los registros viejos (v !== 2) quedan fijos.
    const editable = esDeHoyLocal(reg.registrado_en) && reg.datos_registro?.v === 2;
    const editarBtn = editable
        ? `<button type="button" class="mientreno-item__editar" data-action="editar-entreno" data-reg-id="${escapeHTML(reg.id)}">Editar</button>`
        : '';

    return `
        <li class="mientreno-item" data-reg="${escapeHTML(reg.id)}">
            <div class="mientreno-item__cab">
                <span class="mientreno-item__fecha">${escapeHTML(fecha)}</span>
                <span class="mientreno-item__hora">${escapeHTML(hora)}</span>
                ${tqChip}
                ${editarBtn}
            </div>
            ${datos}
            ${nota}
            ${visto}
            ${comentario}
        </li>
    `;
}


// ============================================================
// SEGUIMIENTO DE CONDUCTAS — calendario-semáforo (cliente)
// Portado del handoff de Design (React) a vanilla. Vive en el overlay
// #seguimiento-screen (dentro de #screen-app.home → hereda tokens de tema).
// 3 vistas: lista de seguimientos → calendario de una conducta → hoja
// "marcar un día". Persiste en seguimientos_conducta / registros_conducta.
// Texto de cliente en español de España (tú/puedes).
// ============================================================

const SEG_MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const SEG_MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const SEG_DOW_S = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const SEG_DOW_L = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

// Forma de las celdas con varias marcas. El cliente eligió "horizontales"
// como default (ver handoff); se deja como constante de configuración, no
// por usuario. Valores: 'horizontales' | 'verticales' | 'diagonales'.
const SEG_CELL_SHAPE = 'horizontales';

// Color en DB ('verde'|'amarillo'|'rojo') <-> clave corta de UI ('v'|'a'|'r').
const SEG_COLOR_KEY = { verde: 'v', amarillo: 'a', rojo: 'r' };
const SEG_COLOR_DB = { v: 'verde', a: 'amarillo', r: 'rojo' };
const SEG_SEM = {
    v: { lb: 'Bien', icon: 'check' },
    a: { lb: 'Regular', icon: 'dots' },
    r: { lb: 'Mal', icon: 'x' },
};
const SEG_VAR = { v: 'var(--sem-verde)', a: 'var(--sem-amarillo)', r: 'var(--sem-rojo)' };

const SEG_ICON = {
    left: 'M15 18l-6-6 6-6',
    right: 'M9 18l6-6-6-6',
    chev: 'M9 18l6-6-6-6',
    plus: 'M12 5v14M5 12h14',
    check: 'M20 6L9 17l-5-5',
    x: 'M18 6L6 18M6 6l12 12',
    dots: 'M5 12h.01M12 12h.01M19 12h.01',
    note: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
    trash: 'M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6',
    trend: 'M3 17l6-6 4 4 7-7M14 8h6v6',
};
function segIcon(n) {
    const d = SEG_ICON[n] || '';
    const paths = d.split('M').filter(Boolean).map((seg) => `<path d="M${seg}"/>`).join('');
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

const segState = {
    perro: null,
    vista: 'lista',        // 'lista' | 'cal'
    seguimientos: [],      // [{ id, nombre, descripcion, creado_por_admin, creado_en }]
    countsMes: {},         // { seguimientoId: {v,a,r} } — mes actual, para la lista
    activo: null,          // seguimiento abierto en el calendario
    year: 0,
    month: 0,              // 0-11
    dias: {},              // { diaNum: [ { id, key, nota, orden }, ... ] } del mes activo
    sheetDia: null,        // día abierto en la hoja
    noteEditId: null,      // id de marca con la nota en edición
    newFormOpen: false,
};

// ---------- helpers de fecha ----------
function segHoy() { const n = new Date(); return { y: n.getFullYear(), m: n.getMonth(), d: n.getDate() }; }
function segPad(n) { return n < 10 ? '0' + n : '' + n; }
function segIso(y, m, d) { return `${y}-${segPad(m + 1)}-${segPad(d)}`; }
function segUltimoDia(y, m) { return new Date(y, m + 1, 0).getDate(); }
function segMonthGrid(y, m) {
    const first = new Date(y, m, 1);
    const lead = (first.getDay() + 6) % 7;   // semana empieza en lunes
    const days = segUltimoDia(y, m);
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(null);
    for (let d = 1; d <= days; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
}
function segIsFuture(y, m, d) {
    const t = segHoy();
    if (y !== t.y) return y > t.y;
    if (m !== t.m) return m > t.m;
    return d > t.d;
}
function segCanNext() { const t = segHoy(); return !(segState.year === t.y && segState.month >= t.m); }
function segFechaCorta(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return `${d.getDate()} ${SEG_MESES_C[d.getMonth()]}`;
}

// ---------- pintado de celdas según N marcas ----------
function segCellStyle(marks) {
    if (!marks || !marks.length) return '';
    if (marks.length === 1) return `background:${SEG_VAR[marks[0].key]};`;
    const angle = SEG_CELL_SHAPE === 'horizontales' ? '180deg' : SEG_CELL_SHAPE === 'diagonales' ? '135deg' : '90deg';
    const n = marks.length;
    const stops = marks.map((mk, i) => {
        const a = (i / n * 100).toFixed(2), b = ((i + 1) / n * 100).toFixed(2);
        return `${SEG_VAR[mk.key]} ${a}% ${b}%`;
    }).join(', ');
    return `background:linear-gradient(${angle}, ${stops});`;
}

// ---------- frases (historia / progreso) ----------
function segStory(c) {
    const tot = c.v + c.a + c.r;
    if (!tot) return { pip: 'var(--c-text-3)', text: 'Sin registros aún' };
    if (c.v >= c.a + c.r) return { pip: 'var(--sem-verde)', text: 'Mayoría en verde' };
    if (c.r > c.v + c.a) return { pip: 'var(--sem-rojo)', text: 'Semana a semana' };
    return { pip: 'var(--sem-amarillo)', text: 'Mejorando poco a poco' };
}
function segProgressNote(c) {
    const tot = c.v + c.a + c.r;
    if (!tot) return ['Todavía no has registrado días este mes. ', '', 'Cuando toques un día, empezarás a ver el color del mes.'];
    const pv = c.v / tot;
    if (pv >= 0.5) return ['Este mes ', 'vas mejorando', '. La mayoría de los días salieron bien — sigue por ahí.'];
    if (pv >= 0.3) return ['Hay ', 'avances', '. Cada vez más días en verde; los difíciles también son parte del proceso.'];
    return ['Está costando, y ', 'está bien', '. Lo importante es registrar — el camino se construye poco a poco.'];
}
function segCountMes() {
    const c = { v: 0, a: 0, r: 0 };
    Object.values(segState.dias).forEach((arr) => arr.forEach((mk) => { if (c[mk.key] != null) c[mk.key]++; }));
    return c;
}

// ---------- chrome (eyebrow + título) y cambio de vista ----------
function segActualizarChrome() {
    const eyebrow = document.getElementById('seg-eyebrow');
    const title = document.getElementById('seg-title');
    const p = segState.perro;
    const nombre = p?.nombre || 'Tu perro';
    if (segState.vista === 'cal' && segState.activo) {
        eyebrow.textContent = nombre;
        title.textContent = segState.activo.nombre || 'Conducta';
    } else {
        eyebrow.textContent = [nombre, p?.raza].filter(Boolean).join(' · ');
        title.textContent = 'Seguimientos';
    }
}
function segMostrarVista(v) {
    segState.vista = v;
    document.getElementById('seg-vista-lista').toggleAttribute('hidden', v !== 'lista');
    document.getElementById('seg-vista-cal').toggleAttribute('hidden', v !== 'cal');
    const sc = document.querySelector('#seguimiento-screen .seg-scroll');
    if (sc) sc.scrollTop = 0;
    segActualizarChrome();
}

// ---------- abrir / cerrar el overlay ----------
function abrirSeguimiento() {
    const perro = state.perros.find((p) => p.id === state.perroSeleccionadoId);
    if (!perro) return;
    segState.perro = perro;
    segState.vista = 'lista';
    segState.activo = null;
    segState.newFormOpen = false;
    segCerrarSheet();
    segMostrarVista('lista');
    abrirModal('seguimiento-screen');
    cargarListaSeguimientos();
}

// ---------- pantalla 1: lista de seguimientos ----------
async function cargarListaSeguimientos() {
    const cont = document.getElementById('seg-vista-lista');
    const nombre = escapeHTML(segState.perro?.nombre || 'tu perro');
    cont.innerHTML = `<p class="lead">Registra cómo evoluciona cada conducta de ${nombre}, día a día. Toca un seguimiento para ver su mes.</p><p class="seg-loading">Cargando…</p>`;
    try {
        const { data: segs, error } = await supabase
            .from('seguimientos_conducta')
            .select('id, nombre, descripcion, creado_por_admin, creado_en')
            .eq('perro_id', segState.perro.id)
            .eq('activo', true)
            .order('creado_en', { ascending: true });
        if (error) throw error;
        segState.seguimientos = segs || [];

        // Conteos del mes actual para la mini-barra de cada tarjeta.
        segState.countsMes = {};
        const ids = segState.seguimientos.map((s) => s.id);
        if (ids.length) {
            const t = segHoy();
            const desde = segIso(t.y, t.m, 1);
            const hasta = segIso(t.y, t.m, segUltimoDia(t.y, t.m));
            const { data: regs, error: e2 } = await supabase
                .from('registros_conducta')
                .select('seguimiento_id, color')
                .in('seguimiento_id', ids)
                .gte('fecha', desde)
                .lte('fecha', hasta);
            if (e2) throw e2;
            (regs || []).forEach((r) => {
                const k = SEG_COLOR_KEY[r.color];
                if (!k) return;
                const c = segState.countsMes[r.seguimiento_id] || (segState.countsMes[r.seguimiento_id] = { v: 0, a: 0, r: 0 });
                c[k]++;
            });
        }
        renderSegLista();
    } catch (err) {
        console.error('[seguimiento] cargar lista', err);
        cont.innerHTML = '<p class="lead">No se ha podido cargar el seguimiento. Inténtalo de nuevo.</p>';
    }
}
function renderSegLista() {
    const cont = document.getElementById('seg-vista-lista');
    const nombre = escapeHTML(segState.perro?.nombre || 'tu perro');
    const intro = `<p class="lead">Registra cómo evoluciona cada conducta de ${nombre}, día a día. Toca un seguimiento para ver su mes.</p>`;
    const cards = segState.seguimientos.map((s) => {
        const c = segState.countsMes[s.id] || { v: 0, a: 0, r: 0 };
        const tot = c.v + c.a + c.r;
        const w = (v) => (tot ? (v / tot * 100) : 0);
        const st = segStory(c);
        const meta = (s.descripcion && s.descripcion.trim())
            ? escapeHTML(s.descripcion.trim())
            : `Desde ${segFechaCorta(s.creado_en)}`;
        return `
            <div class="track-wrap">
            <button type="button" class="track-card" data-seg-action="open-track" data-id="${escapeHTML(s.id)}">
                <div class="tc-top">
                    <div class="tc-id">
                        <div class="nm">${escapeHTML(s.nombre || 'Conducta')}</div>
                        <div class="meta">${meta}</div>
                    </div>
                    <span class="tc-chev">${segIcon('chev')}</span>
                </div>
                <div class="mini-bar">
                    <i class="v" style="width:${w(c.v)}%"></i>
                    <i class="a" style="width:${w(c.a)}%"></i>
                    <i class="r" style="width:${w(c.r)}%"></i>
                </div>
                <div class="tc-foot">
                    <span class="story"><span class="pip" style="background:${st.pip}"></span>${st.text}</span>
                    <span class="counts">
                        <span class="ct"><span class="sw" style="background:var(--sem-verde)"></span>${c.v}</span>
                        <span class="ct"><span class="sw" style="background:var(--sem-amarillo)"></span>${c.a}</span>
                        <span class="ct"><span class="sw" style="background:var(--sem-rojo)"></span>${c.r}</span>
                    </span>
                </div>
            </button>
            <button type="button" class="track-del" data-seg-action="del-conducta" data-id="${escapeHTML(s.id)}" aria-label="Eliminar conducta">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
            </button>
            </div>`;
    }).join('');
    const vacio = segState.seguimientos.length
        ? ''
        : '<p class="seg-empty">Aún no hay conductas en seguimiento. Crea la primera con el botón de abajo.</p>';
    const footer = segState.newFormOpen
        ? segNewFormHTML()
        : `<button type="button" class="new-track" data-seg-action="new-open">${segIcon('plus')} Nueva conducta</button>`;
    cont.innerHTML = intro + cards + vacio + footer;
    if (segState.newFormOpen) document.getElementById('seg-new-nombre')?.focus();
}
// Abre la confirmación para eliminar una conducta de seguimiento.
function segPedirEliminar(id) {
    const s = segState.seguimientos.find((x) => x.id === id);
    if (!s) return;
    segState.delId = id;
    const nombre = (s.nombre && s.nombre.trim()) || 'esta conducta';
    const cuerpo = document.getElementById('modal-seg-del-cuerpo');
    // textContent: el nombre es dato del usuario, evitamos inyección de HTML.
    if (cuerpo) cuerpo.textContent = `Se eliminará «${nombre}» y todo su historial de seguimiento. Esta acción no se puede deshacer.`;
    abrirModal('modal-seg-del');
}

// Confirma el borrado. El backend (RLS DELETE del cliente + FK ON DELETE
// CASCADE sobre registros_conducta) se encarga del historial.
async function segEliminarConducta() {
    const id = segState.delId;
    if (!id) return;
    const btn = document.getElementById('modal-seg-del-confirmar');
    if (btn) btn.disabled = true;
    try {
        const { error } = await supabase.from('seguimientos_conducta').delete().eq('id', id);
        if (error) throw error;
        segState.delId = null;
        cerrarModal('modal-seg-del');
        segMostrarVista('lista');       // por si veníamos del calendario
        await cargarListaSeguimientos();  // repuebla la lista sin la conducta
        segToast('Conducta eliminada');
    } catch (err) {
        console.error('[seguimiento] eliminar conducta', err);
        segToast('No se ha podido eliminar');   // no cerramos: puede reintentar
    } finally {
        if (btn) btn.disabled = false;
    }
}

function segNewFormHTML() {
    return `
        <div class="new-form">
            <div class="nf-label">Nueva conducta</div>
            <input type="text" id="seg-new-nombre" maxlength="60" placeholder="Nombre (p. ej. Paseos, Quedarse solo)" autocomplete="off">
            <textarea id="seg-new-desc" maxlength="120" placeholder="Descripción (opcional)"></textarea>
            <div class="nf-foot">
                <button type="button" data-seg-action="new-cancel">Cancelar</button>
                <button type="button" class="save" data-seg-action="new-save">Crear</button>
            </div>
        </div>`;
}
async function segCrearConducta() {
    const inp = document.getElementById('seg-new-nombre');
    const ta = document.getElementById('seg-new-desc');
    const nombre = (inp?.value || '').trim();
    const desc = (ta?.value || '').trim();
    if (!nombre) { inp?.focus(); return; }
    const btn = document.querySelector('#seguimiento-screen [data-seg-action="new-save"]');
    if (btn) btn.disabled = true;
    try {
        const { data, error } = await supabase
            .from('seguimientos_conducta')
            .insert({ perro_id: segState.perro.id, nombre, descripcion: desc || null, creado_por_admin: false })
            .select('id, nombre, descripcion, creado_por_admin, creado_en')
            .single();
        if (error) throw error;
        segState.newFormOpen = false;
        segState.seguimientos.push(data);
        segState.countsMes[data.id] = { v: 0, a: 0, r: 0 };
        renderSegLista();
        segToast('Conducta creada');
    } catch (err) {
        console.error('[seguimiento] crear conducta', err);
        if (btn) btn.disabled = false;
        segToast('No se ha podido crear');
    }
}

// ---------- pantalla 2: calendario de una conducta ----------
async function abrirCalendario(id) {
    const s = segState.seguimientos.find((x) => x.id === id);
    if (!s) return;
    segState.activo = s;
    const t = segHoy();
    segState.year = t.y;
    segState.month = t.m;
    segMostrarVista('cal');
    await cargarMesCalendario();
}
async function cargarMesCalendario() {
    const cont = document.getElementById('seg-vista-cal');
    cont.innerHTML = '<p class="seg-loading">Cargando…</p>';
    segState.dias = {};
    try {
        const y = segState.year, m = segState.month;
        const desde = segIso(y, m, 1);
        const hasta = segIso(y, m, segUltimoDia(y, m));
        const { data, error } = await supabase
            .from('registros_conducta')
            .select('id, fecha, color, orden, nota')
            .eq('seguimiento_id', segState.activo.id)
            .gte('fecha', desde)
            .lte('fecha', hasta)
            .order('fecha', { ascending: true })
            .order('orden', { ascending: true });
        if (error) throw error;
        const dias = {};
        (data || []).forEach((r) => {
            const dia = parseInt(String(r.fecha).slice(8, 10), 10);
            const key = SEG_COLOR_KEY[r.color];
            if (!key || !dia) return;
            (dias[dia] || (dias[dia] = [])).push({ id: r.id, key, nota: r.nota || '', orden: r.orden });
        });
        segState.dias = dias;
        renderSegCal();
    } catch (err) {
        console.error('[seguimiento] cargar mes', err);
        cont.innerHTML = '<p class="seg-empty">No se ha podido cargar el mes. Inténtalo de nuevo.</p>';
    }
}
function renderSegCal() {
    const cont = document.getElementById('seg-vista-cal');
    const y = segState.year, m = segState.month, t = segHoy();
    const cells = segMonthGrid(y, m).map((d) => {
        if (d === null) return '<div class="cell is-pad"></div>';
        const marks = segState.dias[d] || [];
        const fut = segIsFuture(y, m, d);
        const cls = ['cell'];
        cls.push(marks.length ? 'has-marks' : 'is-empty');
        if (y === t.y && m === t.m && d === t.d) cls.push('is-today');
        if (fut) cls.push('is-future');
        const cnt = marks.length >= 2 ? `<span class="cnt">${marks.length}</span>` : '';
        // Días futuros: deshabilitados (no se registra el futuro).
        const attrs = fut ? ' disabled' : ` data-seg-action="open-day" data-dia="${d}"`;
        return `<button type="button" class="${cls.join(' ')}"${attrs} style="${segCellStyle(marks)}"><span class="num">${d}</span>${cnt}</button>`;
    }).join('');
    const week = SEG_DOW_S.map((d) => `<span>${d}</span>`).join('');
    const c = segCountMes();
    const note = segProgressNote(c);
    cont.innerHTML = `
        <div class="month-nav">
            <button type="button" class="mn-btn" data-seg-action="month-prev" aria-label="Mes anterior">${segIcon('left')}</button>
            <div class="mn-label"><div class="mo">${SEG_MESES[m]}</div><div class="yr">${y}</div></div>
            <button type="button" class="mn-btn" data-seg-action="month-next" aria-label="Mes siguiente"${segCanNext() ? '' : ' disabled'}>${segIcon('right')}</button>
        </div>
        <div class="weekrow">${week}</div>
        <div class="calgrid">${cells}</div>
        <div class="legend">
            <span class="lg"><span class="dot" style="background:var(--sem-verde)"></span>Bien</span>
            <span class="sep"></span>
            <span class="lg"><span class="dot" style="background:var(--sem-amarillo)"></span>Regular</span>
            <span class="sep"></span>
            <span class="lg"><span class="dot" style="background:var(--sem-rojo)"></span>Mal</span>
        </div>
        <div class="summary">
            <div class="sm-head">Resumen de ${SEG_MESES[m]}</div>
            <div class="sm-stats">
                <div class="st v"><div class="n">${c.v}</div><div class="t">Bien</div></div>
                <div class="st a"><div class="n">${c.a}</div><div class="t">Regular</div></div>
                <div class="st r"><div class="n">${c.r}</div><div class="t">Mal</div></div>
            </div>
            <div class="sm-prog">
                <span class="ico">${segIcon('trend')}</span>
                <span class="tx">${escapeHTML(note[0])}<b>${escapeHTML(note[1])}</b>${escapeHTML(note[2])}</span>
            </div>
        </div>`;
}
function segMesPrev() {
    let y = segState.year, m = segState.month - 1;
    if (m < 0) { m = 11; y--; }
    segState.year = y; segState.month = m;
    cargarMesCalendario();
}
function segMesNext() {
    if (!segCanNext()) return;
    let y = segState.year, m = segState.month + 1;
    if (m > 11) { m = 0; y++; }
    segState.year = y; segState.month = m;
    cargarMesCalendario();
}

// ---------- pantalla 3: hoja "marcar un día" ----------
function segAbrirSheet(dia) {
    if (dia == null || isNaN(dia)) return;
    segState.sheetDia = dia;
    segState.noteEditId = null;
    renderSegSheet();
    const scrim = document.getElementById('seg-sheet-scrim');
    const sheet = document.getElementById('seg-sheet');
    scrim.classList.add('is-open');
    requestAnimationFrame(() => sheet.classList.add('is-open'));
}
function segCerrarSheet() {
    const scrim = document.getElementById('seg-sheet-scrim');
    const sheet = document.getElementById('seg-sheet');
    if (scrim) scrim.classList.remove('is-open');
    if (sheet) sheet.classList.remove('is-open');
    segState.sheetDia = null;
    segState.noteEditId = null;
}
function renderSegSheet() {
    const dia = segState.sheetDia;
    const body = document.getElementById('seg-sheet-body');
    const dateEl = document.getElementById('seg-sheet-date');
    if (dia == null) { body.innerHTML = ''; return; }
    const y = segState.year, m = segState.month;
    const dow = SEG_DOW_L[new Date(y, m, dia).getDay()];
    dateEl.textContent = `${dow} ${dia} · ${SEG_MESES[m]}`;
    const list = segState.dias[dia] || [];
    const pick = ['v', 'a', 'r'].map((k) => `
        <button type="button" class="sem-btn ${k}" data-seg-action="add-mark" data-color="${k}">
            <span class="disc">${segIcon(SEG_SEM[k].icon)}</span>
            <span class="lb">${SEG_SEM[k].lb}</span>
        </button>`).join('');
    let marksHTML;
    if (!list.length) {
        marksHTML = '<div class="marks-empty">Sin marcas. Toca un color de arriba — puedes sumar varias si hubo más de un paseo.</div>';
    } else {
        marksHTML = '<div class="mark-list">' + list.map((mk) => {
            const editing = segState.noteEditId === mk.id;
            const noteTxt = mk.nota ? escapeHTML(mk.nota) : 'Sin nota';
            const noteCls = mk.nota ? 'note' : 'note is-empty';
            const editor = editing ? `
                <div class="note-edit">
                    <textarea id="seg-note-ta" maxlength="120" placeholder="Nota corta (opcional)…">${escapeHTML(mk.nota || '')}</textarea>
                    <div class="ne-foot">
                        <button type="button" data-seg-action="note-cancel">Cancelar</button>
                        <button type="button" class="save" data-seg-action="note-save" data-id="${escapeHTML(mk.id)}">Guardar nota</button>
                    </div>
                </div>` : '';
            return `
                <div class="mark-row ${mk.key}">
                    <span class="sw">${segIcon(SEG_SEM[mk.key].icon)}</span>
                    <div class="mt">
                        <div class="st">${SEG_SEM[mk.key].lb}</div>
                        <div class="${noteCls}">${noteTxt}</div>
                    </div>
                    <button type="button" class="note-btn" data-seg-action="note-toggle" data-id="${escapeHTML(mk.id)}" aria-label="Nota">${segIcon('note')}</button>
                    <button type="button" class="del" data-seg-action="del-mark" data-id="${escapeHTML(mk.id)}" aria-label="Borrar">${segIcon('trash')}</button>
                </div>${editor}`;
        }).join('') + '</div>';
    }
    body.innerHTML = `
        <div class="sb-label">¿Cómo fue?</div>
        <div class="sem-pick">${pick}</div>
        <div class="marks-block">
            <div class="mb-head">
                <span class="lbl">Marcas del día</span>
                ${list.length ? `<span class="cnt">${list.length} ${list.length === 1 ? 'marca' : 'marcas'}</span>` : ''}
            </div>
            ${marksHTML}
        </div>`;
    if (segState.noteEditId != null) {
        const ta = document.getElementById('seg-note-ta');
        if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    }
}
async function segAddMark(key) {
    const dia = segState.sheetDia;
    if (dia == null || !segState.activo || !SEG_COLOR_DB[key]) return;
    const fecha = segIso(segState.year, segState.month, dia);
    // orden = max(orden del día) + 1 (monotónico; evita choques si se borró
    // una marca intermedia, manteniendo el sentido de "siguiente marca").
    const previas = segState.dias[dia] || [];
    const orden = previas.reduce((mx, mk) => Math.max(mx, mk.orden || 0), 0) + 1;
    try {
        const { data, error } = await supabase
            .from('registros_conducta')
            .insert({ seguimiento_id: segState.activo.id, fecha, color: SEG_COLOR_DB[key], orden })
            .select('id, fecha, color, orden, nota')
            .single();
        if (error) throw error;
        (segState.dias[dia] || (segState.dias[dia] = [])).push({ id: data.id, key, nota: data.nota || '', orden: data.orden });
        renderSegSheet();
        renderSegCal();
        segToast(`${SEG_SEM[key].lb} · marca añadida`);
    } catch (err) {
        console.error('[seguimiento] añadir marca', err);
        segToast('No se ha podido guardar');
    }
}
async function segDelMark(id) {
    const dia = segState.sheetDia;
    try {
        const { error } = await supabase.from('registros_conducta').delete().eq('id', id);
        if (error) throw error;
        if (dia != null && segState.dias[dia]) {
            segState.dias[dia] = segState.dias[dia].filter((mk) => mk.id !== id);
            if (!segState.dias[dia].length) delete segState.dias[dia];
        }
        if (segState.noteEditId === id) segState.noteEditId = null;
        renderSegSheet();
        renderSegCal();
    } catch (err) {
        console.error('[seguimiento] borrar marca', err);
        segToast('No se ha podido borrar');
    }
}
async function segSaveNote(id) {
    const ta = document.getElementById('seg-note-ta');
    const txt = (ta?.value || '').trim();
    const dia = segState.sheetDia;
    try {
        const { error } = await supabase.from('registros_conducta').update({ nota: txt || null }).eq('id', id);
        if (error) throw error;
        if (dia != null && segState.dias[dia]) {
            const mk = segState.dias[dia].find((x) => x.id === id);
            if (mk) mk.nota = txt;
        }
        segState.noteEditId = null;
        renderSegSheet();
    } catch (err) {
        console.error('[seguimiento] guardar nota', err);
        segToast('No se ha podido guardar la nota');
    }
}

// ---------- toast propio del overlay ----------
let _segToastT = null;
function segToast(msg) {
    const el = document.getElementById('seg-toast');
    if (!el) return;
    el.innerHTML = segIcon('check') + escapeHTML(msg);
    el.classList.add('is-on');
    clearTimeout(_segToastT);
    _segToastT = setTimeout(() => el.classList.remove('is-on'), 1600);
}

// ---------- botón "atrás" del appbar (contextual) ----------
function segBack() {
    if (segState.vista === 'cal') {
        segMostrarVista('lista');
        cargarListaSeguimientos();   // refresca conteos del mes por si cambió algo
    } else {
        cerrarModal('seguimiento-screen');
    }
}

// ---------- binding (entrada + delegación en el overlay) ----------
function bindSeguimiento() {
    document.getElementById('btn-seguimiento')?.addEventListener('click', abrirSeguimiento);

    // Modal de confirmación para eliminar una conducta. Se inyecta aquí (que
    // corre dentro de bindEventos, ANTES del cableado genérico de cierre por
    // data-close de las .modal-pdli) para heredar ese cierre y reutilizar el
    // mismo patrón visual que #modal-cancelar.
    if (!document.getElementById('modal-seg-del')) {
        const cont = document.getElementById('modal-cancelar')?.parentElement || document.body;
        const wrap = document.createElement('div');
        wrap.innerHTML = `
            <div class="modal-pdli" id="modal-seg-del" hidden aria-hidden="true">
                <div class="modal-pdli__overlay" data-close></div>
                <div class="modal-pdli__panel" role="dialog" aria-modal="true" aria-labelledby="modal-seg-del-titulo">
                    <button type="button" class="modal-pdli__close" data-close aria-label="Cerrar">
                        <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
                    </button>
                    <h2 id="modal-seg-del-titulo">¿Eliminar esta conducta?</h2>
                    <p class="modal-pdli__lead" id="modal-seg-del-cuerpo"></p>
                    <div class="modal-pdli__actions">
                        <button type="button" class="btn btn-secondary" data-close>No, dejar</button>
                        <button type="button" class="btn btn-primary btn-danger" id="modal-seg-del-confirmar">Sí, eliminar</button>
                    </div>
                </div>
            </div>`;
        cont.appendChild(wrap.firstElementChild);
        document.getElementById('modal-seg-del-confirmar')?.addEventListener('click', segEliminarConducta);
    }

    const overlay = document.getElementById('seguimiento-screen');
    if (!overlay || overlay.__segBound) return;
    overlay.__segBound = true;
    overlay.addEventListener('click', (e) => {
        const t = e.target.closest('[data-seg-action]');
        if (!t || !overlay.contains(t)) return;
        switch (t.dataset.segAction) {
            case 'back': segBack(); break;
            case 'open-track': abrirCalendario(t.dataset.id); break;
            case 'del-conducta': segPedirEliminar(t.dataset.id); break;
            case 'new-open': segState.newFormOpen = true; renderSegLista(); break;
            case 'new-cancel': segState.newFormOpen = false; renderSegLista(); break;
            case 'new-save': segCrearConducta(); break;
            case 'month-prev': segMesPrev(); break;
            case 'month-next': segMesNext(); break;
            case 'open-day': segAbrirSheet(parseInt(t.dataset.dia, 10)); break;
            case 'add-mark': segAddMark(t.dataset.color); break;
            case 'del-mark': segDelMark(t.dataset.id); break;
            case 'note-toggle': segState.noteEditId = (segState.noteEditId === t.dataset.id ? null : t.dataset.id); renderSegSheet(); break;
            case 'note-cancel': segState.noteEditId = null; renderSegSheet(); break;
            case 'note-save': segSaveNote(t.dataset.id); break;
            case 'sheet-close': segCerrarSheet(); break;
        }
    });
}

// Puente para el entrenamiento guiado (js/entreno.js).
window.PdliApp = {
    state, progreso: _progresoCache, huella: HUELLA_SVG, pestana: pestanaDe, fmtSeg: fmtSegHumano, toast,
    videos: extraerYouTubeIds, practicaHoy: obtenerOCrearPracticaHoy, topeHoy, topeHoyEnBase,
    recarga: async () => { _podioCache.clear(); await cargarProgresoPerro(state.perroSeleccionadoId); },
    escribeEquipo: (t) => {
        const ta = document.getElementById('mensaje-textarea'), v = document.getElementById('msj-volver');
        showTab('mensajes');
        v.dataset.t = t; v.classList.remove('ok'); v.textContent = 'Volver a la rutina'; v.hidden = false;
        if (!ta.value.trim()) ta.value = t; // si ya tenía algo escrito, no se pisa
        ta.dispatchEvent(new Event('input')); ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 170) + 'px'; ta.scrollTop = ta.scrollHeight; ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length);
    },
    video: { comprime: comprimirVideo, puede: soportaCompresionVideo, dura: leerDuracionVideo, directo: VIDEO_DIRECTO_MAX_BYTES, tope: VIDEO_COMPRIMIR_MAX_BYTES },
    // Desde Paseos: abre Mi progreso en el podio de ayudas.
    verPodio: (tipo) => {
        if (window.PdliManada?.cerrado()) return toast(window.PdliManada.puede() ? 'El podio se abre al apoyar a la manada o al volver a las clases' : 'El podio se abre al volver a las clases');
        _podioCache.clear(); showTab('rutina'); cambiarRutinaModo('progreso'); document.querySelector(`[data-pd="${tipo}"]`)?.click();
        setTimeout(() => document.getElementById('st-card-podio')?.scrollIntoView({ block: 'center' }), 400);
    },
    // Lo que cambia al saber qué tiene la cuenta en la Manada, sin mover a nadie de donde está.
    categorias: () => { renderCategoriaAcceso(); ofrecerMejora(); if (!document.getElementById('manada-home').hidden) renderManada(); if (state.rutinaModo === 'progreso') stPodio(); }, rutina: entrarRutinaClasica,
    repinta: renderRutinaPerroSeleccionado, irA: showTab, chat: () => abrirChatJaime(), tutor: primerNombreTutor,
    chatIndia: { abre: () => abrirChatJaime(true), pinta: pintarMsgJaime, escribe: mostrarEscribiendoJaime, calla: quitarEscribiendoJaime, botones: botonesChatJaime },
    // Hecha la charla: fuera la zapatilla, y por hoy ningún otro aviso que no sea urgente.
    avisoHecho: () => { indiaMemo().dia = formatearFechaLocal(new Date()); indiaGuarda(); cargarAvisoJaime(); }, estadoPack: () => calcularEstadoPack(state.cliente, state.citas), editarPerro: abrirModalEditarPerro, cierraAviso: cerrarBurbujaJaime, ofreceAviso: indiaOfrece, avisoIndia: (texto, ctaLabel, ctaAccion) => { _jaimeAvisoActual = { texto, ctaLabel, ctaAccion, unBoton: true }; abrirBurbujaJaime(); },
};

document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-oir-resumen]'); if (!b) return; const on = b.classList.contains('on'), s = window.speechSynthesis;
    document.querySelectorAll('.cita-oir.on').forEach((x) => { x.classList.remove('on'); x.lastChild.textContent = 'Escuchar'; }); s?.cancel(); if (on) return;
    if (!s) return toast('Este dispositivo no puede leer en voz alta', 'error');
    const u = new SpeechSynthesisUtterance(b.parentElement.querySelector('.cita-resumen__texto').textContent); u.lang = 'es-ES'; if (_jaimeVoz) u.voice = _jaimeVoz;
    u.onend = u.onerror = () => { b.classList.remove('on'); b.lastChild.textContent = 'Escuchar'; }; b.classList.add('on'); b.lastChild.textContent = 'Parar'; s.speak(u);
});

document.getElementById('sub-i')?.addEventListener('click', (e) => { const x = document.getElementById('sub-info'); x.hidden = !x.hidden; e.currentTarget.setAttribute('aria-expanded', !x.hidden); });
// Al elegir una pestaña, la explicación se recoge para que se vea la lista.
document.querySelector('.rutina-subtabs')?.addEventListener('click', (e) => { if (e.target.closest('.rutina-subtab')) { document.getElementById('sub-info').hidden = true; document.getElementById('sub-i').setAttribute('aria-expanded', 'false'); } });
