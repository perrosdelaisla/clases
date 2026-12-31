// Momentos que la familia puede compartir en la Manada: paso superado, bienvenida, fin de las 8 clases, y el consejo
// de la semana, que solo sube el equipo. Siempre decide la familia, y antes ve cómo va a quedar.
import { supabase } from './supabase.js?v=ap2';
import { esc, prepara, MAX_VIDEO } from './manada-datos.js?v=ap2';
import { hoja } from './manada-hoja.js?v=ap2';
const A = () => window.PdliApp;
export const SALUDOS = { hola: ['¡Bienvenidos!', '¡Qué alegría veros!', '¡A disfrutar!'], fin: ['¡Enhorabuena!', '¡Qué equipo!', '¡Seguid así!'], mejora: ['¡Enhorabuena!', '¡Qué equipo!', '¡Seguid así!'] };
const DIMS = [['fisica', 'Física'], ['emocional', 'Emocional'], ['social', 'Social'], ['cognitiva', 'Cognitiva']];
export const PAPEL = Array.from({ length: 16 }, (_, i) => `<i style="left:${(i * 37 + 5) % 97}%;top:${(i * 23 + 4) % 58}%;--g:${i * 47}deg;--k:${['#E8B62D', '#D91B1D', '#fff', '#F5EFE0'][i % 4]}"></i>`).join('');
// #t=0.1: así el iPhone enseña el primer fotograma y no un cuadro negro.
export const video = (u, portada) => (u ? `<video controls playsinline preload="metadata"${portada ? ` poster="${esc(portada)}"` : ''} src="${esc(u)}#t=0.1"></video>` : '<p class="fm-novideo">El vídeo no se ha podido cargar.</p>');

const suben = (l) => (l?.length ? `<div class="fin-m"><b>Lo que hemos mejorado</b>${l.map(([n, x]) => `<span>${esc(n)} <em>+${esc(x)}</em></span>`).join('')}</div>` : '');
// Lo que subió entre la primera evaluación y la última. «evs» viene de la más nueva a la más vieja.
export const mejorasDe = (evs) => { const u = evs?.[0], p = evs?.[evs.length - 1]; return evs?.length > 1 ? DIMS.map(([k, n]) => [n, Math.round((Number(u[`score_${k}`]) || 0) - (Number(p[`score_${k}`]) || 0))]).filter(([, x]) => x > 0) : []; };
export function cuerpo(f) {
    const h = f.hito, p = esc(f.perro);
    if (h.tipo === 'consejo') return `<div class="co"><span class="co-s">Consejo de la semana</span>${f.video ? video(f.video) : f.src ? `<img src="${esc(f.src)}" alt="Foto del consejo">` : ''}</div>`;
    if (h.tipo === 'paso') { const fin = h.completa; return `<div class="fm-l${fin ? ' fm-l--ya' : ''}">${fin ? PAPEL : ''}<pdli-india solo animo="${fin ? 'encantada' : 'orgullosa'}"></pdli-india><h2>${fin ? '¡Escalera completa!' : '¡Paso superado!'}</h2><p>${p} ha superado ${fin ? `los ${h.total} pasos` : `el paso ${h.hecho} de ${h.total}`}</p><span class="fm-ba"><i style="width:${Math.min(100, h.hecho / (h.total || 1) * 100)}%"></i></span></div>`; }
    if (h.tipo === 'hola') return `<div class="fm-l fm-l--ya">${PAPEL}<img class="fm-cu" src="${esc(f.cara)}" alt="Foto de ${p}"><h2>¡Hola, manada!</h2><p>Os presentamos a ${p}</p></div>`;
    if (h.tipo === 'mejora') return `<div class="fm-l">${PAPEL}<img class="fm-cu" src="${esc(f.cara)}" alt="Foto de ${p}"><h2>¡Mirad cómo mejoramos!</h2><p>El bienestar de ${p}, desde su primera evaluación</p>${suben(h.mejoras)}</div>`;
    return `<div class="fm-l fm-l--ya">${PAPEL}<img class="fm-cu" src="${esc(f.cara)}" alt="Foto de ${p}"><h2>¡Soy un Perro de la Isla!</h2><p>${p} y su familia han completado las 8 clases</p>${suben(h.mejoras)}</div>`;
}
const CAMPO = '<label>Cuenta algo <em>(si quieres)</em><input id="fm-tx" maxlength="90" autocomplete="off" placeholder="Escribe algo corto"></label>';
const BOTONES = '<button type="button" class="eg-btn" data-h="si">Compartir en La manada</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Ahora no</button>';
const texto = (h) => h.querySelector('#fm-tx').value.trim();

// Se ve cómo va a quedar y la familia decide. «vista» es el dibujo; «pub», lo que se guarda.
export function compartir(titulo, vista, pub, { quien, publica, nota = '' }) {
    return hoja(`<h2 id="fm-ht">${esc(titulo)}</h2><div class="av-pv">${vista}</div>${CAMPO}<p>La verán otras familias como <b>${esc(quien)}</b>.${nota}</p>${BOTONES}`,
        (_b, h) => publica({ ...pub, texto: texto(h) }));
}

// Fin de las 8 clases. De las evaluaciones solo sale lo que mejoró entre la primera y la última:
// ni respuestas, ni notas, ni lo que sigue flojo.
export async function fin(f, pub, { quien, publica }) {
    let evs = [];
    try { evs = (await supabase.rpc('listar_evaluaciones_perro', { p_perro_id: pub.perroId })).data || []; } catch (_e) { /* sin evaluaciones */ }
    const mejoras = mejorasDe(evs);
    const ve = (con) => cuerpo({ ...f, hito: { tipo: 'fin', mejoras: con ? mejoras : [] } });
    const h = hoja(`<h2 id="fm-ht">¿Compartimos el título?</h2><div class="av-pv">${ve(true)}</div>
        ${mejoras.length ? '<label class="fin-c"><input type="checkbox" id="fin-ev" checked> Enseñar lo que hemos mejorado</label>' : ''}
        ${CAMPO}<p>La verán otras familias como <b>${esc(quien)}</b>.</p>${BOTONES}`,
    (_b, x) => publica({ ...pub, texto: texto(x), datos: { mejoras: x.querySelector('#fin-ev')?.checked ? mejoras : [] } }));
    const c = h.querySelector('#fin-ev'); if (c) c.onchange = () => { h.querySelector('.av-pv').innerHTML = ve(c.checked); };
}

// Consejo de la semana: foto o vídeo corto y unas líneas. Solo desde la cuenta del equipo (también lo comprueba la base).
export function consejo({ publica }) {
    let file = null;
    const h = hoja(`<h2 id="fm-ht">Consejo de la semana</h2><div class="av-pv"></div>
        <label class="av-mas">Añadir un vídeo o una foto<input type="file" accept="video/*,image/*"></label>
        <label>El consejo<textarea id="co-tx" maxlength="400" rows="4" placeholder="Escribe el consejo"></textarea></label>
        <p>Queda arriba del todo en La manada hasta que subas el siguiente.</p>
        <button type="button" class="eg-btn" data-h="si">Publicar</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Cancelar</button>`, async () => {
        const t = h.querySelector('#co-tx').value.trim(), v = !!file?.type.startsWith('video/');
        if (!t && !file) { A().toast('Escribe el consejo o añade un vídeo', 'error'); return false; }
        return publica({ tipo: 'consejo', texto: t, foto: v ? null : file, video: v ? file : null });
    });
    h.querySelector('input[type=file]').onchange = async (e) => {
        const f = e.target.files[0]; e.target.value = ''; const pv = h.querySelector('.av-pv'); if (!f) return; file = null; pv.innerHTML = '';
        if (f.type.startsWith('video/')) { if (f.size > MAX_VIDEO) return A().toast('Ese vídeo pesa demasiado. Graba uno más corto.', 'error'); file = f; pv.innerHTML = `<div class="co">${video(URL.createObjectURL(f))}</div>`; }
        else try { file = await prepara(f); pv.innerHTML = `<div class="co"><img src="${URL.createObjectURL(file)}" alt="Foto del consejo"></div>`; } catch (_e) { A().toast('No hemos podido abrir esa foto. Prueba con otra.', 'error'); }
    };
}
