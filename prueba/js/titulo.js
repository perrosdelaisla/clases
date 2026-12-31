// El título «Soy un Perro de la Isla» (Charly, 27/12/2026): se gana al completar las 8 clases del protocolo. No es una
// categoría aparte. Se ve cuánto falta desde la primera clase, sin avisos al abrir. Solo se dibuja con la Manada abierta.
import { indiaHTML } from './india.js?v=ap2';
const META = 8, A = () => window.PdliApp, F = () => window.PdliFotos;
const esc = (t) => String(t ?? '').replace(/[<>&"]/g, '');
const hechas = () => Math.min(META, (A().state.citas || []).filter((c) => c.estado === 'realizada').length);
const ganado = () => A().state.cliente?.estado === 'veterano' || hechas() >= META;
const nombre = () => esc((A().state.perros.find((p) => p.id === A().state.perroSeleccionadoId)?.nombre || 'Tu perro').trim().split(' ')[0]);
const marcas = (n) => `<span class="tp-b" aria-hidden="true">${Array.from({ length: META }, (_, i) => `<i${i < n ? ' class="on"' : ''}></i>`).join('')}</span>`;

// En la portada va en la misma línea que Activo e Inactivo.
const boton = () => { const n = hechas(), si = ganado(); return `<button type="button" id="tp-home" class="tpc${si ? ' tpc--si tpc--fin' : window.PdliManada.apoya() ? ' tpc--si' : ''}" data-tp aria-label="Soy un Perro de la Isla${si ? '' : `: ${n} de ${META} clases`}"><b>Soy un Perro de la Isla</b>${si ? '' : `<span>${marcas(n)}<em>${n}/${META}</em></span>`}</button>`; };
// En la pantalla de quien terminó, una tarjeta bajo la cabecera.
const tarjeta = () => `<button type="button" class="tp tp--si" data-tp><img src="./img/india-d3.webp" alt=""><span><b>Soy un Perro de la Isla</b><small>${nombre()} ha completado las ${META} clases</small></span></button>`;
function pinta() {
    const s = A()?.state; document.getElementById('tp-home')?.remove(); document.getElementById('tp-manada')?.remove();
    if (!s?.cliente || !window.PdliManada?.hay()) return;
    document.getElementById('hero-cats')?.insertAdjacentHTML('beforeend', boton());
    if (ganado()) document.querySelector('#manada-home .mn-head')?.insertAdjacentHTML('afterend', `<div id="tp-manada" class="tp-caja">${tarjeta()}</div>`);
}
// India entrega el título. La familia decide si lo cuenta en La manada.
function entrega() {
    document.getElementById('mv')?.remove(); const antes = document.activeElement, contar = F()?.listo() && !F().finPuesto();
    const d = document.createElement('div'); d.id = 'mv';
    d.innerHTML = `<div class="mv-h" role="dialog" aria-modal="true" aria-labelledby="tp-t" tabindex="-1"><div class="mv-top">${indiaHTML('encantada')}<h2 id="tp-t">¡Soy un Perro de la Isla!</h2></div>
        <p class="tp-tx">${nombre()} y su familia han completado las ${META} clases. El título es vuestro para siempre.</p>
        ${contar ? '<button type="button" class="eg-btn" data-tp-h="si">Compartir en La manada</button><button type="button" class="eg-btn eg-btn--b" data-tp-h="no">Ahora no</button>' : '<button type="button" class="eg-btn" data-tp-h="no">Cerrar</button>'}</div>`;
    const fuera = () => { d.remove(); antes?.focus?.({ preventScroll: true }); };
    d.onclick = (e) => { const b = e.target.closest('[data-tp-h]')?.dataset.tpH; if (b === 'si') { d.remove(); return F().fin(); } if (b || e.target === d) fuera(); };
    d.onkeydown = (e) => { if (e.key === 'Escape') fuera(); };
    document.getElementById('screen-app').append(d); d.querySelector('.mv-h').focus({ preventScroll: true });
}
document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-tp]')) return;
    if (ganado()) return entrega();
    const n = hechas(); A().avisoIndia(`${window.PdliManada.apoya() ? 'Apoyáis a la manada, y eso ya os hace Perros de la Isla. ' : ''}El título «Soy un Perro de la Isla» se gana al completar las ${META} clases. ${n ? `Con ${nombre()} ya lleváis ${n}.` : 'Se empieza con la primera.'}`, 'Entendido', () => A().cierraAviso());
});
window.PdliTitulo = { pinta, ganado };
