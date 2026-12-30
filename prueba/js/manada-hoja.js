// La hoja que sube desde abajo, común a toda la Manada. Los botones llevan data-h; «no» cierra.
// Si lo que hace el botón tarda (subir una foto), la hoja espera y avisa; si falla, no se pierde lo escrito.
import { falla } from './manada-datos.js?v=t4f';
export const cierraHoja = () => document.getElementById('fm-hoja')?.remove();
export function hoja(html, al) {
    cierraHoja();
    const antes = document.activeElement, h = document.createElement('div'); h.id = 'fm-hoja'; let ocupada = false;
    h.innerHTML = `<div class="fm-hj" role="dialog" aria-modal="true" aria-labelledby="fm-ht" tabindex="-1">${html}</div>`;
    h.fuera = () => { if (ocupada) return; h.remove(); if (antes?.isConnected) antes.focus?.({ preventScroll: true }); };
    h.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); h.fuera(); } };
    h.onclick = async (e) => {
        const b = e.target.closest('[data-h]'), q = b?.dataset.h; if (e.target === h || q === 'no') return h.fuera();
        if (!q || !al || ocupada) return;
        ocupada = true; const dice = b.textContent, bs = [...h.querySelectorAll('button')]; bs.forEach((x) => { x.disabled = true; });
        const t = setTimeout(() => { b.textContent = 'Un momento…'; }, 350);
        try { if (await al(q, h) !== false) { ocupada = false; h.remove(); } } catch (er) { falla(er); }
        ocupada = false; clearTimeout(t); b.textContent = dice; bs.forEach((x) => { x.disabled = false; });
    };
    document.getElementById('screen-app').append(h); h.querySelector('.fm-hj').focus({ preventScroll: true });
    return h;
}
