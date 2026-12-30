/**
 * PASEOS — Paseos Seguros dentro de la app, solo para clientes.
 *
 * La pantalla vive en paseos/index.html, en un marco. Este archivo la abre, le da el sitio que
 * queda libre y es el único que habla con la base: con la sesión de cada persona y siempre por
 * funciones (paseos_*). Las tablas no se leen directamente y nadie recibe quién es quién.
 */
import { supabase } from './supabase.js?v=t3a';

const A = () => window.PdliApp, BUCKET = 'paseos-fotos';
const marco = () => document.getElementById('ps-marco');

// Lo que la base escribe para la persona (código P0001) se le enseña tal cual.
async function rpc(nombre, args) {
    const { data, error } = await supabase.rpc(nombre, args);
    if (error) throw Object.assign(new Error(error.message), { visible: error.code === 'P0001', code: error.code });
    return data;
}

const s = document.createElement('style');
s.textContent = `#ps-marco{ display:block; width:calc(100% + 32px); margin:0 -16px; border:0; background:var(--c-bg, #F5EFE0); }
body:has(#tab-paseos:not([hidden])) :is(.jaime-fab, .jaime-burbuja){ display:none !important; }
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
    abre() {
        if (!marco()) document.getElementById('tab-paseos').innerHTML = '<iframe id="ps-marco" src="./paseos/index.html?p=t3a" title="Paseos Seguros" allow="geolocation"></iframe>';
        scrollTo({ top: 0 }); requestAnimationFrame(alto);
    },
    atras: () => { try { return !!marco()?.contentWindow.atras?.(); } catch (_e) { return false; } },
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
