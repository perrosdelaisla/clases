// El apoyo mensual a la manada (tanda 4, parte 3, 31/12/2026). Tono de Charly: se apoya a la manada, no se compra material.
// La base dice si esta cuenta puede apoyar (cuenta.puedeApoyar); mientras diga que no, aquí no se dibuja nada.
// El cobro es de Stripe: la app solo lleva hasta su página y vuelve. Nadie escribe su tarjeta aquí.
import { supabase } from './supabase.js?v=ap2';
import { indiaHTML } from './india.js?v=ap2';
import { D, cuenta } from './manada-datos.js?v=ap2';
import { hoja } from './manada-hoja.js?v=ap2';
export const VALOR = '4,99 €';
const A = () => window.PdliApp, c = () => D.cuenta, a = () => c().apoyo || {};
const dia = (t) => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' });
export const puede = () => !!c().puedeApoyar, apoya = () => !!c().apoya;
const SI = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const li = ([t, s]) => `<li>${SI}<div><b>${t}</b><span>${s}</span></div></li>`;
async function pide(que) {
    const { data, error } = await supabase.functions.invoke('apoyo', { body: { que, prueba: location.pathname.includes('/prueba/') } });
    if (error || data?.error) throw Object.assign(new Error(data?.error || error.message), { visible: !!data?.error });
    return data;
}
// Dos veces: la primera puede ser la que ya estaba en marcha, con lo de antes.
async function refresca() { await window.PdliFotos.arranca(); await window.PdliFotos.arranca(); }

const quePasa = () => c().estado === 'veterano' ? [['Las cuatro guías de pago', 'Abiertas mientras apoyéis, junto a las dos gratuitas.']]
    : [['La manada', 'Fotos, vídeos, comentarios y mensajes con otras familias.'], ['Los podios y los desafíos', 'Con vídeo y, desde la cuarta clase, de preguntas.'], ['Las cuatro guías de pago', 'Abiertas mientras apoyéis, junto a las dos gratuitas.']];
const siempre = () => c().estado === 'veterano' ? 'Todo lo demás ya es vuestro para siempre: la manada, los desafíos, los podios, India y vuestros ejercicios.' : 'Sin apoyar seguís teniendo Paseos, India, la salud de tu perro, los mensajes con el equipo y todos vuestros ejercicios y resúmenes.';
export function invita() {
    if (apoya()) return gestiona(); if (!puede()) return;
    hoja(`<div class="mv-top">${indiaHTML('vamos')}<h2 id="fm-ht">Apoya a la manada</h2></div>
        <p class="mv-libre">Con vuestro apoyo cuidamos la comunidad de Perros de la Isla, para cuidarnos entre todos y aprender juntos. Y eso ya os hace Perros de la Isla.</p>
        <p class="mv-libre ap-v"><b>${VALOR}</b> al mes, IVA incluido</p>
        <ul class="mv-l">${quePasa().map(li).join('')}</ul>
        <p class="ap-c">Se renueva cada mes, hasta que lo dejes. Puedes dejarlo cuando quieras desde la app, en el menú de la manada, y lo tendréis abierto hasta que termine el mes pagado. Si cambias de idea en los primeros 14 días, te devolvemos lo que pagaste.</p>
        <button type="button" class="eg-btn" data-h="si">Apoyar por ${VALOR} al mes</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Ahora no</button>
        <p class="ap-c">El pago se hace en la página segura de Stripe, que figura como vendedor con el nombre Link: así saldrá en tu banco y en los recibos. La app es de Carlos Antonio Acevedo, Perros de la Isla. Para cualquier duda o para echarte atrás sin entrar en la app, escribe a clasesperrosdelaisla@gmail.com. ${siempre()}</p>`,
    async () => { location.href = (await pide('empezar')).url; return new Promise(() => {}); });
}
export function gestiona() {
    const x = a(), des = x.mio && new Date(x.desiste) > new Date();
    hoja(`<div class="mv-top">${indiaHTML('encantada')}<h2 id="fm-ht">Tu apoyo a la manada</h2></div>
        <p class="mv-libre">Gracias por cuidar esta comunidad. ${x.pendiente ? 'El último cobro no ha salido bien. Revisa tu tarjeta para no perder el acceso.' : x.termina ? `No se te cobrará más. Lo tenéis todo abierto hasta el ${dia(x.hasta)}.` : `Se renueva el ${dia(x.hasta)}, por ${VALOR}.`}</p>
        ${x.mio ? `${x.termina ? '<button type="button" class="eg-btn" data-h="seguir">Seguir apoyando</button>' : ''}<button type="button" class="eg-btn${x.pendiente ? '' : ' eg-btn--b'}" data-h="tarjeta">Cambiar la tarjeta y ver los recibos</button>
        ${x.termina ? '' : '<button type="button" class="eg-btn eg-btn--b" data-h="dejar">Dejar de apoyar</button>'}${des ? '<button type="button" class="eg-btn eg-btn--b" data-h="desistir">Desistir del contrato aquí</button>' : ''}` : '<p class="ap-c">Lo lleva otra persona de tu familia: solo esa persona puede cambiarlo.</p>'}
        <button type="button" class="eg-btn eg-btn--b" data-h="no">Cerrar</button>`,
    async (q) => {
        if (q === 'tarjeta') { location.href = (await pide(q)).url; return new Promise(() => {}); }
        if (q === 'seguir') { await pide(q); await refresca(); A().toast('Gracias por seguir apoyando a la manada', 'success'); return; }
        setTimeout(() => confirma(q)); 
    });
}
function confirma(q) {
    const des = q === 'desistir';
    hoja(`<h2 id="fm-ht">${des ? 'Desistir del contrato' : '¿Dejas de apoyar?'}</h2><p class="mv-libre">${des ? `Te devolvemos lo que pagaste por el mismo medio y lo que incluye el apoyo se cierra ahora. Te mandamos la confirmación por correo${A().state.session?.user?.email ? ` a ${A().state.session.user.email.replace(/[<>&"]/g, '')}` : ''}.` : `No se te cobrará más. Lo tendréis todo abierto hasta el ${dia(a().hasta)}.`}</p>
        <button type="button" class="eg-btn" data-h="si">${des ? 'Confirmar desistimiento' : 'Dejar de apoyar'}</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Volver</button>`,
    async () => { 
        const r = await pide(q); if (!des) { await refresca(); return A().toast('Hecho. No se te cobrará más.', 'success'); }
        setTimeout(() => hoja(`<h2 id="fm-ht">Hecho</h2><p class="mv-libre">No se te cobrará más y te devolvemos lo que pagaste. ${r.correo ? 'Te hemos mandado la confirmación por correo.' : ''}</p><button type="button" class="eg-btn" data-h="ya">Entendido</button>`, async () => location.reload()));
    });
}
// De vuelta de Stripe. El aviso del cobro puede tardar unos segundos: se espera sin dar nada por hecho.
export async function vuelta() {
    const u = new URL(location.href), q = u.searchParams.get('apoyo'); if (!q) return;
    u.searchParams.delete('apoyo'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); if (q !== 'listo') return;
    for (let i = 0; i < 12 && !apoya(); i++) { if (i) await new Promise((ok) => setTimeout(ok, 2500)); await cuenta().catch(() => {}); }
    if (!apoya()) return A().toast('El pago se está confirmando. En unos minutos lo verás en la app.', 'info', 8000);
    await refresca(); hoja(`<div class="mv-top">${indiaHTML('encantada')}<h2 id="fm-ht">¡Gracias por apoyar a la manada!</h2></div><p class="mv-libre">Ya sois Perros de la Isla. Lo tenéis todo abierto.</p><button type="button" class="eg-btn" data-h="no">Entendido</button>`);
}
document.addEventListener('click', (e) => { if (!e.target.closest('[data-apoya]')) return; const x = document.querySelector('#modal-categoria:not([hidden]) [data-close]'); if (!x) return invita();
    // Cerrar esa ventana gasta su «atrás» un instante después, y eso cerraría también la hoja nueva: se espera a que pase.
    let ya = false; const sigue = () => { if (ya) return; ya = true; setTimeout(invita); }; window.addEventListener('popstate', sigue, { once: true }); setTimeout(sigue, 600); x.click(); });
// Si se vuelve atrás desde la página de pago, el móvil puede devolver la pantalla congelada: se empieza de nuevo.
window.addEventListener('pageshow', (e) => { if (e.persisted && document.querySelector('#fm-hoja [data-h]:disabled')) location.reload(); });
