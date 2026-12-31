/**
 * PASEOS — Paseos Seguros dentro de la app, solo para clientes.
 *
 * La pantalla vive en paseos/index.html, en un marco. Este archivo la abre, le da el sitio que
 * queda libre y es el único que habla con la base: con la sesión de cada persona y siempre por
 * funciones (paseos_*). Las tablas no se leen directamente y nadie recibe quién es quién.
 */
import { supabase } from './supabase.js?v=ap2';

const A = () => window.PdliApp, BUCKET = 'paseos-fotos', LEIDO = 'pdli_paseos_privacidad';
const marco = () => document.getElementById('ps-marco');

// Lo que la base escribe para la persona (código P0001) se le enseña tal cual.
async function rpc(nombre, args) {
    const { data, error } = await supabase.rpc(nombre, args);
    if (error) throw Object.assign(new Error(error.message), { visible: error.code === 'P0001', code: error.code });
    return data;
}

const s = document.createElement('style');
s.textContent = `#ps-marco{ display:block; width:calc(100% + 32px); margin:0 -16px; border:0; background:var(--c-bg, #F5EFE0); }
body:not(.con-manada):has(#tab-paseos:not([hidden])) :is(.jaime-fab, .jaime-burbuja), body.con-manada:has(#tab-paseos:not([hidden]) #mn-paseos:not([hidden])) :is(.jaime-fab, .jaime-burbuja){ display:none !important; }
#ps-priv{ margin:0 -16px; padding:12px 16px; background:var(--c-surface, #FBF7EC); color:var(--c-text, #1A1A1A); border-bottom:1px solid var(--c-hair, rgba(26,26,26,.1)); font:400 14px/1.45 Inter, sans-serif; }
#ps-priv p{ margin:0 0 8px; } #ps-priv div{ display:flex; gap:8px; }
#ps-priv button{ flex:1; min-height:44px; padding:8px 12px; border-radius:12px; border:1px solid var(--c-text, #1A1A1A); background:none; color:inherit; font:600 14px Inter, sans-serif; }
#ps-priv button:last-child{ background:#D91B1D; border-color:#D91B1D; color:#fff; }
body.sin-paseos .bottom-nav__btn[data-tab-target="paseos"]{ display:none; }
@media (max-width:420px){ .bottom-nav__btn{ min-width:0; padding-left:1px; padding-right:1px; font-size:10.5px; letter-spacing:0; } }`;
document.head.append(s);

function alto() {
    const m = marco(); if (!m?.offsetParent) return;
    const nav = document.querySelector('.bottom-nav').getBoundingClientRect().height;
    m.style.height = `${Math.max(320, innerHeight - nav - (m.getBoundingClientRect().top + scrollY))}px`;
    m.style.marginBottom = '0';
    m.style.marginBottom = `${Math.min(0, innerHeight - document.scrollingElement.scrollHeight)}px`;
}
addEventListener('resize', alto);

window.PdliPaseos = {
    puede: () => ['activo', 'inactivo', 'veterano'].includes(A()?.state.cliente?.estado),
    // Con la Manada, la pestaña es de las dos: abre la parte que toque (js/manada-fotos.js).
    abre() { if (window.PdliFotos?.hay()) window.PdliFotos.abre(); else this.marco(); },
    marco() {
        if (!marco()) (document.getElementById('mn-paseos') || document.getElementById('tab-paseos')).innerHTML = '<iframe id="ps-marco" src="./paseos/index.html?p=ap2" title="Paseos Seguros" allow="geolocation"></iframe>';
        // La política promete avisar antes de aplicar un cambio importante: se dice aquí, antes de que nadie publique nada.
        if (!localStorage.getItem(LEIDO) && !document.getElementById('ps-priv')) {
            marco().insertAdjacentHTML('beforebegin', '<div id="ps-priv" role="note"><p>Lo que publiques en Paseos lo ven los demás clientes con tu nombre, sin apellidos, y el de tu perro. Puedes ocultarlo en tu perfil de Paseos. Lo hemos sumado a la política de privacidad.</p><div><button type="button" data-privacidad>Leerla</button><button type="button" id="ps-priv-ok">Entendido</button></div></div>');
            document.getElementById('ps-priv-ok').onclick = () => { localStorage.setItem(LEIDO, '1'); document.getElementById('ps-priv').remove(); alto(); };
        }
        else if (window.PdliFotos?.hay()) try { marco().contentWindow.alVolver?.(); } catch (_e) { /* aún cargando */ }
        scrollTo({ top: 0 }); requestAnimationFrame(alto);
    },
    // Desde una publicación de la Manada: lleva a ese aviso o a esa ruta, cuando el marco termina de cargar.
    async ensena(tipo, id) {
        const sel = tipo === 'ruta' ? '.ruta-card' : '.avist-item';
        for (let i = 0, modo = false; i < 60; i++) {
            const w = marco()?.contentWindow, d = w?.document;
            if (d?.readyState === 'complete' && w.showTabByName) {
                if (!d.querySelector('#mapa.active')) w.showTabByName('mapa');
                else if (w.map?.closePopup && !modo) { w.switchMapModeByName(tipo === 'ruta' ? 'rutas' : 'avistamientos'); modo = true; }
                else if (modo && d.querySelector(`${sel}[data-id="${id}"]`)) return w.goToCard(id, sel);
            }
            await new Promise((ok) => setTimeout(ok, 200));
        }
        A().toast('Ese aviso ya no está en Paseos');
    },
    atras: () => { try { return !!marco()?.offsetParent && !!marco().contentWindow.atras?.(); } catch (_e) { return false; } },
    podio: () => A().verPodio('ayuda'),

    async datos() {
        const d = await rpc('paseos_datos');
        const rutas = [...new Set(d.avisos.flatMap((a) => a.fotos || []))].filter((f) => !f.startsWith('fotos/'));
        d.fotos = {};
        if (rutas.length) {
            const { data } = await supabase.storage.from(BUCKET).createSignedUrls(rutas, 21600);
            (data || []).forEach((x) => { if (x.signedUrl) d.fotos[x.path] = x.signedUrl; });
        }
        return d;
    },
    async subirFoto(blob) {
        const ruta = `${crypto.randomUUID()}.jpg`;
        const { error } = await supabase.storage.from(BUCKET).upload(ruta, blob, { contentType: 'image/jpeg' });
        if (error) throw Object.assign(new Error('No hemos podido subir la foto. Inténtalo de nuevo o envía el aviso sin ella.'), { visible: true });
        return ruta;
    },
    avisar: (x) => rpc('paseos_avisar', { p: x }),
    editar: (id, x) => rpc('paseos_editar', { p_id: id, p: x }),
    estado: (id, estado) => rpc('paseos_estado', { p_id: id, p_estado: estado }),
    votar: (id, sigue) => rpc('paseos_votar', { p_id: id, p_sigue: sigue }),
    guardarRuta: (x) => rpc('paseos_guardar_ruta', { p: x }),
    quitarRuta: (id) => rpc('paseos_quitar_ruta', { p_id: id }),
    equipo: (que, id, accion) => rpc('paseos_equipo', { p_que: que, p_id: id, p_accion: accion }),
    firmar: (visible) => rpc('paseos_firmar', { p_visible: visible }),
};
