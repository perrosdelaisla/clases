// Los podios de puntos de la Manada (tanda 4, 31/12/2026): el general, el de ejercicios y el de preguntas se dibujan igual.
// Por persona y de cero cada mes; en la base, los puntos quedan guardados con su fecha.
import { esc, caraDe } from './manada-datos.js?v=t4w';
import { plural } from './manada-retos.js?v=t4w';
const Z = { timeZone: 'Europe/Madrid' };
export const dia = (t) => new Date(t).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', ...Z }).replace(',', '');
export const hora = (t) => { const h = new Date(t).toLocaleTimeString('es-ES', { hour: 'numeric', minute: '2-digit', ...Z }); return `${dia(t)} a la${/^1:/.test(h) ? '' : 's'} ${h}`; };
export const nomMes = () => new Date().toLocaleDateString('es-ES', { month: 'long', ...Z });
export const pts = (n) => plural(n, 'punto', 'puntos');
export const plaza = (n, g, m, nota) => `<li class="ds-pl ds-pl--${n}${g ? '' : ' ds-pl--no'}">${g ? `<span class="ds-pf">${g.slice(0, 3).map((x) => `<img src="${esc(x.src)}" alt="">`).join('')}${g.length > 3 ? `<i>+${g.length - 3}</i>` : ''}</span><b>${g.slice(0, 3).map((x) => esc(x.quien)).join(', ')}${g.length > 3 ? ` y ${g.length - 3} más` : ''}</b><small>${esc(m(g[0]))}</small>${nota || ''}` : '<small>Libre</small>'}<span class="ds-pb"><span class="ds-oc">Puesto </span>${n}</span></li>`;
// l: [{ quien, foto, cara, puntos, yo }], de más a menos puntos. Quien empata comparte puesto. corto: solo los tres primeros y el propio.
export function cuadro(titulo, l, pie, corto) {
    const g = []; l.forEach((x) => { const u = g[g.length - 1], y = { ...x, src: caraDe(x) }; if (u && u[0].puntos === x.puntos) u.push(y); else g.push([y]); });
    const resto = g.slice(3).flatMap((y, i) => y.map((x) => ({ ...x, p: i + 4 }))).filter((x) => !corto || x.yo);
    return `<section class="ds-rr ds-pd${corto ? ' po-g' : ''}"><h3>${titulo}</h3><ol>${[1, 2, 3].map((n) => plaza(n, g[n - 1], (x) => pts(x.puntos))).join('')}</ol>${resto.length ? `<ul class="ds-pt">${resto.map((x) => `<li class="${x.yo ? 'yo' : ''}"><b>${x.p}</b><span>${esc(x.quien)}</span><b>${x.puntos}</b></li>`).join('')}</ul>` : ''}${pie}</section>`;
}
