// Peligros y rutas de Paseos compartidos en la Manada. Al feed solo llega el municipio: ni coordenadas, ni calle, ni
// mapa, para no mostrar dónde vive nadie. «¿Sigue ahí?» se contesta aquí o en Paseos y es el mismo voto.
import { esc, prepara } from './manada-datos.js?v=t4w';
import { hoja as abre } from './manada-hoja.js?v=t4w';
const ICO = {
    peligro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 2.5 20h19L12 3.5Z"/><path d="M12 10v4.500M12 17.500v.01"/></svg>',
    ruta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="18.500" r="2.500"/><circle cx="18" cy="5.500" r="2.500"/><path d="M8.500 18.500H16a3.250 3.250 0 0 0 0-6.500H8a3.250 3.250 0 0 1 0-6.500h7.500"/></svg>',
};
// Sale del feed cuando vence en Paseos: 90 días, o la temporada siguiente si es procesionaria (misma cuenta que paseos/app.js).
const vigente = (x) => {
    if (!x.created_at) return true;
    const min = Math.max(...[x.created_at, x.last_confirmed_at, x.visible_desde].filter(Boolean).map((t) => new Date(t).getTime())) + 90 * 864e5;
    if ((x.tipo_peligro || 'Procesionaria') !== 'Procesionaria') return min > Date.now();
    const y = new Date(min).getFullYear(), ene = new Date(y, 0, 1).getTime();
    return (ene >= min ? ene : new Date(y + 1, 0, 1).getTime()) > Date.now();
};
export const sigue = (f) => !f.aviso || f.aviso.tipo === 'ruta' || vigente(f.aviso);
export function cuerpo(f) {
    const a = f.aviso, p = a.tipo === 'peligro', src = f.src || a.foto, n = p ? Number(a.confirmaciones) || 0 : 0;
    return `<div class="av av--${p ? 'peligro' : 'ruta'}">${src ? `<img src="${esc(src)}" alt="${p ? 'Foto del aviso' : 'Foto de la ruta'}" loading="lazy">` : ''}
        <div class="av-t">${ICO[p ? 'peligro' : 'ruta']}<div><small>${p ? 'Peligro en el paseo' : 'Ruta nueva'} · ${esc(a.zona)}</small><h2>${esc(p ? a.peligro : a.nombre)}</h2></div></div>
        ${p ? (n ? `<p>${n} ${n === 1 ? 'persona confirma' : 'personas confirman'} que sigue ahí</p>` : '') : `<p>${(a.tags || []).filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join('')}</p>`}</div>`;
}
export const pie = (f, gu) => {
    if (f.aviso.tipo !== 'peligro') return `${gu(f, 'Me gusta')}<button type="button" class="fm-gu av-ir" data-fm="ir">Ver la ruta ›</button>`;
    const v = f.aviso.mi_voto, ya = v === true || v === false;
    return `${gu(f, 'Gracias')}<button type="button" class="fm-gu av-ir" data-fm="felicita" aria-expanded="false">${v === true ? 'Has dicho: sigue ahí' : v === false ? 'Has dicho: ya no está' : '¿Sigue ahí?'}</button>
        <div class="fm-sal" hidden>${ya ? '' : `${f.aviso.casa ? '' : '<button type="button" data-fm="vota" data-i="si">Sigue ahí</button>'}<button type="button" data-fm="vota" data-i="no">Ya no está</button>`}<button type="button" class="av-mapa" data-fm="ir">Ver en el mapa ›</button></div>`;
};
// La familia decide si se publica; primero ve cómo va a quedar y puede añadir una foto.
export function hoja(a, { quien, publica }) {
    const p = a.tipo === 'peligro'; let file = null, src = '';
    const h = abre(`<h2 id="fm-ht">${p ? '¿Avisar a la manada?' : '¿Compartir la ruta con la manada?'}</h2>
        <div class="av-pv"></div>
        <label class="av-mas">${p ? 'Añadir una foto' : 'Añadir una foto del sitio'}<input type="file" accept="image/*"></label>
        <label>Cuenta algo <em>(si quieres)</em><input id="fm-tx" maxlength="90" autocomplete="off" value="${esc(String(a.texto || '').slice(0, 90))}" placeholder="Escribe algo corto"></label>
        <p>La verán otras familias como <b>${esc(quien)}</b>. Solo se muestra el municipio. En la foto, mejor sin personas ni el portal de casa.</p>
        <button type="button" class="eg-btn" data-h="si">Compartir en La manada</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Ahora no</button>`,
    () => publica({ tipo: a.tipo, ref: a.ref, foto: file, texto: h.querySelector('#fm-tx').value.trim(), datos: { zona: a.zona } }));
    const ve = () => { h.querySelector('.av-pv').innerHTML = cuerpo({ aviso: a, src }); }; ve();
    h.querySelector('input[type=file]').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { file = await prepara(f); src = URL.createObjectURL(file); ve(); } catch (_e) { window.PdliApp.toast('No hemos podido abrir esa foto. Prueba con otra.', 'error'); } };
}
