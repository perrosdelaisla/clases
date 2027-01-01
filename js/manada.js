// Qué puede usar cada categoría (tanda 4, 30/12/2026). Reparto decidido por Charly el 28/12/2026, casilla por casilla.
// Quién es cada cuenta y hasta cuándo lo dice la base (manada_mi_cuenta): aquí solo se traduce a lo que se ve.
// Mientras la base conteste «no», nada de esto se dibuja y la app queda como estaba.
//   Activo: todo; las cuatro guías de pago, a mitad de su valor. Las seis son completas: no llamar así solo a las de pago.
//   Inactivo: Paseos, India, salud, mensajes, sus ejercicios y resúmenes. La manada, dos semanas. Sin podio.
//   Cliente de antes, cargado del 28/12/2026 al 31/01/2027: figura inactivo, con dos meses como si fuera activo.
//   Terminó las 8 clases: la manada y el podio, para siempre.
// Los desafíos y el apoyo a la manada llegan después: hasta entonces no se nombran.
import { indiaHTML } from './india.js';
import { D } from './manada-datos.js';
const A = () => window.PdliApp, c = () => D.cuenta;
const hay = () => c().nivel !== 'no', muro = () => c().nivel === 'muro', bienvenida = () => !!c().bienvenida;
const cerrado = () => hay() && c().estado === 'inactivo' && !bienvenida();
// Quien terminó las 8 clases lee las cuatro guías de pago durante dos meses, sin que pasen a ser suyas.
const prestadas = () => hay() && c().estado === 'veterano' && new Date(c().fin) > new Date();
const dia = (t) => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' });

const FL = '<span class="mn-card__arr" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg></span>';
const ic = (img) => `<span class="mn-card__ic"><img src="./img/${img}.webp" alt=""></span>`, trazo = (d) => `<span class="mn-card__ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg></span>`;
const carta = (k, i, t, s) => `<div class="mn-card mn-card--india" role="button" tabindex="0" data-mn-card="${k}">${i}<span class="mn-card__tx"><span class="mn-card__t">${t}</span><span class="mn-card__s">${s}</span></span>${FL}</div>`;

// Pantalla de quien terminó las 8 clases.
const bloque = () => `<div class="mn-sep"><span class="mn-sep__l"></span><span class="mn-sep__t">Para seguir juntos</span><span class="mn-sep__l"></span></div><div class="mn-cards">
        ${carta('guiado', ic('india-d3'), 'Entrenar con India', 'Ejercicio a ejercicio, con su ayuda')}
        ${carta('progreso', trazo('M4 20V10M12 20V4M20 20v-7'), 'Su progreso', 'Cómo avanza semana a semana')}
        ${carta('jaime', ic('india-cara'), 'Preguntar a India', 'Te explica la app y tus ejercicios, a cualquier hora')}
        ${carta('muro', trazo('M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75'), 'La manada', 'Fotos, vídeos, rutas y avisos de otras familias')}</div>`;
const CARTAS = ['guiado', 'progreso', 'jaime', 'muro'];
function abre(k) {
    if (k === 'jaime') return A().chat();
    if (k === 'muro') return window.PdliFotos.ver('fotos');
    A().rutina();
    if (k === 'progreso') document.querySelector('[data-modo="progreso"]').click();
    if (k === 'guiado') window.PdliEntreno.abrir();
}

// Pasadas las dos semanas, lo que está cerrado no se esconde: se ve y cuenta cómo se abre.
const panel = () => `<section class="mv-pa">${indiaHTML('vamos')}<h2>La manada os espera</h2><p>Las fotos, los comentarios y los mensajes con otras familias siguen aquí. Se abren al volver a las clases.</p><button type="button" class="eg-btn" data-mn-volver>Escribir al equipo</button><p class="mv-pa-s">Paseos, con sus rutas y avisos, sigue abierto para vosotros.</p></section>`;

// ── «Tu categoría»: qué incluye cada una ──
const base = [['Entrenar con India', 'Tus ejercicios, uno a uno y con su ayuda'], ['Tus ejercicios y resúmenes', 'Lo que practicar y lo visto en cada clase'], ['El progreso de tu perro', 'Cómo avanza semana a semana'], ['India', 'Te explica la app y tus ejercicios, a cualquier hora'],
    ['Mensajes con el equipo', 'Para lo que necesites contarnos'], ['Su salud y su bienestar', 'Recordatorios y evaluación'], ['Paseos', 'Rutas y avisos de peligros']];
const MANADA = ['La manada', 'Fotos, vídeos, comentarios y mensajes con otras familias'], PODIO = ['El podio', 'Los perros que más entrenan y las familias que más ayudan'], MITAD = ['Guías', 'Las dos gratuitas, y las otras cuatro a mitad de su valor'];
const incluye = (k) => k === 'inactivo' && bienvenida() ? [['Todo abierto', `Como en clases, hasta el ${dia(c().fin)}`], ...incluye('activo')] : ({
    activo: [...base, MANADA, PODIO, MITAD], veterano: [...base, ['La manada', 'Vuestra para siempre'], PODIO, prestadas() ? ['Guías', `Las seis, abiertas hasta el ${dia(c().fin)}`] : c().estado === 'veterano' ? MITAD : ['Guías', 'Las seis, abiertas durante dos meses']],
    inactivo: [...base, ['La manada', cerrado() ? muro() ? 'Se abre al volver a las clases' : `Abierta hasta el ${dia(c().fin)}` : 'Dos semanas más'], ['Guías', 'Las dos gratuitas. Las otras cuatro se consiguen aparte']],
})[k];
const categoria = (k) => hay() && incluye(k) ? `<details class="cat-ac"><summary>Qué incluye</summary><ul>${incluye(k).map(([a, b]) => `<li><b>${a}</b>${b}</li>`).join('')}</ul></details>` : '';

// ── Guías ── las gratuitas son para todos. La ventaja por ser de la manada, para quien la tiene.
const ENTERO = () => Date.now() < Date.parse('2027-02-01T00:00:00+01:00') ? '5,90 €' : '9,90 €';
function guias() {
    if (!hay()) return;
    document.getElementById('btn-guias-clasica')?.removeAttribute('hidden');
    if (prestadas()) { const s = document.querySelector('#btn-guias-clasica .hs'); if (s) s.textContent = `Las seis, abiertas hasta el ${dia(c().fin)}`; }
    if (!cerrado()) return;
    const s = document.querySelector('#btn-guias-clasica .hs'), t = document.querySelector('#guias-pago .guias-seccion__titulo'); if (s) s.textContent = 'Dos gratuitas y cuatro más'; if (t) t.textContent = 'Las otras cuatro guías';
    document.querySelectorAll('#guias-pago [data-pago]:not([data-mia])').forEach((a) => { a.href = a.href.split('?')[0]; const v = a.closest('.guia-item').querySelector('.guia-item__precio'); if (v) v.innerHTML = `<strong>${ENTERO()}</strong>`; });
}
const pintaMenu = () => document.getElementById('manada-perfil-btn')?.toggleAttribute('hidden', !['todo', 'quincena'].includes(c().nivel));
// Ya se sabe qué tiene esta cuenta: se pone al día lo que ya estaba dibujado.
function pinta() { if (!hay()) return; document.body.classList.add('con-cats'); A().categorias(); guias(); pintaMenu(); }

document.addEventListener('click', (e) => { if (e.target.closest('[data-mn-volver]')) A().escribeEquipo('Hola, nos gustaría volver a las clases. ¿Cuándo podríamos empezar?'); });
window.PdliManada = { hay, prestadas, dia, cerrado, muro, bienvenida, guias, bloque, CARTAS, abre, panel, categoria, pinta, pintaMenu };
