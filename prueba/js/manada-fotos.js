// La Manada: el muro de fotos y momentos, dentro de la pestaña que antes era solo Paseos (tanda 4, 30/12/2026).
// Mientras la base diga que esta cuenta no la tiene (manada_mi_cuenta → «no»), aquí no se dibuja nada y la pestaña
// sigue siendo la de Paseos. Con la Manada, la pestaña lleva dos botones arriba: Fotos y Paseos.
import { caratula } from './caratula.js?v=t4w';
import * as C from './cumple.js?v=t4w';
import * as V from './manada-avisos.js?v=t4w';
import * as M from './manada-momentos.js?v=t4w';
import * as S from './manada-social.js?v=t4w';
import * as Q from './manada-desafios.js?v=t4w';
import * as R from './ver.js?v=t4w';
import { sale, imagen } from './manada-fuera.js?v=t4w';
import { D, esc, dentro, listo, cuenta, carga, cargaMas, una, pon, quita, publica, prepara, portada, MAX_VIDEO, rpc, falla, tira } from './manada-datos.js?v=t4w';
import { hoja } from './manada-hoja.js?v=t4w';
const A = () => window.PdliApp, CARA = './img/india-cara.webp';
let vista = 'fotos', trayendo = null;
const caja = () => document.getElementById('mn-muro');
const hay = () => D.cuenta.nivel !== 'no', muro = () => D.cuenta.nivel === 'muro';
const perro = () => { const s = A().state; return s.perros.find((p) => p.id === s.perroSeleccionadoId) || s.perros[0] || null; };
const miFirma = () => D.yo?.quien || D.nombre;
const cuando = (t) => { const m = Math.round((Date.now() - t) / 6e4); if (m < 2) return 'Ahora mismo'; if (m < 60) return `Hace ${m} min`; const h = Math.round(m / 60); if (h < 24) return `Hace ${h} ${h === 1 ? 'hora' : 'horas'}`; const x = Math.round(h / 24); return x === 1 ? 'Ayer' : `Hace ${x} días`; };

// ── Una publicación ──
const FELIZ = ['¡Felicidades!', '¡Muchos mimos!', '¡Por muchos más!'];
const saludos = (f) => f.cumple ? FELIZ : M.SALUDOS[f.hito?.tipo];
const rotulo = (f) => ({ paso: 'Bien hecho', consejo: 'Gracias' })[f.hito?.tipo];
const gu = (f, r = 'Me gusta') => `<button type="button" class="fm-gu${f.gusta ? ' on' : ''}" data-fm="gusta" aria-pressed="${!!f.gusta}" aria-label="${r}: ${esc(f.perro)}">${A().huella}<b>${f.n || ''}</b><span>${r}</span></button>`;
const pieDe = (f) => f.aviso ? V.pie(f, gu) : !saludos(f) ? gu(f, rotulo(f)) : `${gu(f)}${f.propia ? '' : `<button type="button" class="fm-gu fm-fe" data-fm="felicita" aria-expanded="false">${f.saludos.some((s) => s.mio) ? 'Felicitado' : 'Felicitar'}</button><div class="fm-sal" hidden>${saludos(f).map((s, i) => `<button type="button" data-fm="saluda" data-i="${i}">${s}</button>`).join('')}</div>`}${f.saludos.length ? `<ul class="fm-ss">${f.saludos.map((s) => `<li><b>${esc(s.quien)}</b> ${esc(saludos(f)[s.cual] || '')}</li>`).join('')}</ul>` : ''}`;
const pie = (f) => pieDe(f) + S.comentar(f) + S.quienes(f);
const logro = (f) => { const { n, van, total } = f.prog, ya = total && van >= total; return `<div class="fm-l${ya ? ' fm-l--ya' : ''}">${ya ? M.PAPEL : ''}<pdli-india solo animo="${ya ? 'encantada' : 'orgullosa'}"></pdli-india>
    <h2>${ya ? '¡Semana completa!' : `${n} ${n === 1 ? 'ejercicio' : 'ejercicios'} hoy`}</h2><p>${esc(f.perro)} ${ya ? `ha hecho sus ${total} entrenos de esta semana` : total ? `lleva ${van} de ${total} entrenos esta semana` : 'sigue entrenando'}</p>${total ? `<span class="fm-ba"><i style="width:${Math.min(100, van / total * 100)}%"></i></span>` : ''}</div>`; };
const fiesta = (f) => { const x = { ...f.cumple, perro: f.perro }; return `<div class="fm-l fm-l--ya">${M.PAPEL}<img class="fm-cu" src="${esc(f.src || CARA)}" alt="Foto de ${esc(f.perro)}"><h2>${esc(C.titulo(x))}</h2><p>${esc(C.detalle(x))}</p></div>`; };
const cuerpo = (f) => f.hito ? M.cuerpo(f) : f.aviso ? V.cuerpo(f) : f.cumple ? fiesta(f) : f.prog ? logro(f) : f.rutas[0] && f.video ? `<div class="co">${M.video(f.video, f.src)}</div>` : `<img src="${esc(f.src || CARA)}" alt="Foto de ${esc(f.perro)}" loading="lazy" draggable="false">`;
const tarjeta = (f) => `<article class="fm-c" data-id="${f.id}">
    <header><span class="fm-av" data-so="familia" data-k="${f.autor}"><img src="${esc(f.avatar)}" alt=""></span><span class="fm-q" role="button" tabindex="0" data-so="familia" data-k="${f.autor}"><b>${esc(f.quien)}</b><small>${cuando(f.t)}</small></span>
    <button type="button" class="fm-m" data-fm="menu" aria-label="Opciones de esta publicación" aria-expanded="false"><i></i><i></i><i></i></button></header>
    <div class="fm-op" hidden>${f.propia ? `<button type="button" data-fm="edita">Editar</button>${sale(f) ? '<button type="button" data-fm="saca">Compartir fuera</button>' : ''}<button type="button" data-fm="borra">Borrar</button>` : '<button type="button" data-fm="avisa">Avisar al equipo</button>'}<button type="button" data-so="familia" data-k="${f.autor}">Ver perfil</button></div>
    <div class="fm-f">${cuerpo(f)}</div>
    <footer>${pie(f)}</footer>${f.texto ? `<p>${esc(f.texto)}</p>` : ''}${S.bloque(f)}</article>`;
// El consejo más nuevo va arriba del todo; el resto, por fecha.
const enOrden = () => { const l = D.fotos.filter(V.sigue), c = l.find((f) => f.hito?.tipo === 'consejo'); return c ? [c, ...l.filter((f) => f !== c)] : l; };

// ── La pestaña ──
const NORMAS = ['Con respeto: aquí hay perros y familias en momentos muy distintos.', 'Las fotos y los vídeos, mejor sin otras personas ni el portal de casa. Nada de direcciones ni teléfonos (el tuyo, solo si se pierde tu perro).', 'Sin ventas ni adopciones.', 'Si se pierde tu perro, publícalo con una foto, dónde lo viste por última vez y tu teléfono: la manada te ayuda a buscarlo.', 'Para las dudas de tu perro, escribe al equipo: cada perro lleva su propio plan.', 'Si ves algo que no está bien, toca «Avisar al equipo» y lo revisamos.'];
const normas = () => `<ul class="fm-no">${NORMAS.map((n) => `<li>${n}</li>`).join('')}</ul>`;
const entrada = () => { const n = D.nombre || '', con = A().state.perros.map((p) => p.nombre?.trim().split(' ')[0]).filter(Boolean).join(' y ');
    return `<section class="mv-pa fm-en"><pdli-india class="india-d" animo="encantada"></pdli-india><h2>Bienvenidos a la manada</h2><p>Fotos, vídeos, rutas y avisos de las familias que entrenan con Perros de la Isla. Solo la ven ellas.</p>
        <label for="fm-no">¿Cómo quieres que te llamen?</label><input id="fm-no" maxlength="20" autocomplete="off" value="${esc(n)}"><p class="mv-pa-s">Te verán como <b id="fm-vn">${esc(n)}</b>${con ? ` con ${esc(con)}` : ''}. No hace falta el apellido.</p>
        <h3>Las normas</h3>${normas()}<button type="button" class="eg-btn" data-fm="entrar">Acepto las normas y entro</button><p class="mv-pa-s"><a href="#" data-privacidad>Política de privacidad</a></p></section>`; };
function pinta() {
    const c = caja(), z = document.getElementById('mn-cab'); if (!c || !z || !hay()) return;
    const fuera = document.getElementById('tab-paseos'); fuera.classList.toggle('mn-paseos-on', vista === 'paseos');
    z.innerHTML = `<div class="fm${vista === 'paseos' ? ' fm--p' : ''}"><header class="fm-h"><h1>La manada</h1>${listo() && vista === 'fotos' ? S.botonMenu() : ''}</header><div class="fm-seg" role="group" aria-label="La manada">${[['fotos', 'Feed'], ...(Q.hay() ? [['desafio', 'Desafíos']] : []), ['paseos', 'Paseos']].map(([k, n]) => `<button type="button" data-fm="ver" data-v="${k}" aria-pressed="${vista === k}">${n}${k === 'desafio' && Q.pendientes() ? `<b class="so-n" aria-label="${Q.pendientes()} por jugar">${Q.pendientes()}</b>` : ''}</button>`).join('')}</div></div>`;
    document.getElementById('mn-paseos').hidden = vista !== 'paseos'; c.hidden = vista === 'paseos'; S.marca();
    if (vista === 'paseos') return;
    if (muro()) { c.innerHTML = `<div class="fm">${window.PdliManada.panel()}</div>`; return; }
    if (!D.cuando) { c.innerHTML = '<div class="fm"><p class="fm-fin">Cargando…</p></div>'; return; }
    if (!listo()) { if (!document.getElementById('fm-no')) c.innerHTML = `<div class="fm">${entrada()}</div>`; return; }
    if (vista === 'desafio') return Q.pinta(c);
    // Si alguien está escribiendo un comentario o viendo un vídeo, no se le toca la pantalla.
    if ([...c.querySelectorAll('.so-f input')].some((i) => i.value.trim()) || [...c.querySelectorAll('video')].some((v) => !v.paused)) return;
    const l = enOrden();
    c.innerHTML = `<div class="fm"><input type="file" id="fm-file" accept="image/*,video/*" hidden>${l.map(tarjeta).join('') || '<section class="mv-pa"><h2>Todavía no hay nada</h2><p>Sé la primera familia en compartir algo.</p><button type="button" class="eg-btn" data-fm="sube">Publicar una foto o un vídeo</button></section>'}${D.mas ? '<button type="button" class="eg-btn eg-btn--b" data-fm="mas">Ver más</button>' : ''}<p class="fm-fin">Solo la ven las familias que entrenan con Perros de la Isla.</p></div>`;
    R.repone();
}
// Trae lo último. Lo que ya estaba se ve mientras tanto.
async function trae(forzar) {
    if (vista === 'desafio' && dentro()) { if (forzar || Q.viejo()) try { await Q.trae(); } catch (e) { falla(e); } if (!Q.hay()) vista = 'fotos'; return pinta(); }
    if (!dentro() || (!forzar && D.cuando && Date.now() - D.cuando < 20000)) return pinta();
    trayendo ||= carga().finally(() => { trayendo = null; });
    try { await trayendo; } catch (e) { const c = caja(); if (!D.cuando && c) { c.innerHTML = '<div class="fm"><section class="mv-pa"><p>No hemos podido abrir la manada. Comprueba tu conexión.</p><button type="button" class="eg-btn" data-fm="reintenta">Volver a intentar</button></section></div>'; console.warn('[manada]', e?.message || e); return; } return falla(e); }
    pinta();
}
// Monta la pestaña con sus dos partes. El marco de Paseos vive en la suya y no se recarga al cambiar.
function monta() {
    const t = document.getElementById('tab-paseos'); if (document.getElementById('mn-cab')) return;
    const c = document.createElement('div'), m = document.createElement('div'), p = document.createElement('div'); c.id = 'mn-cab'; m.id = 'mn-muro'; p.id = 'mn-paseos';
    p.append(...t.childNodes); t.append(c, m, p);
    const b = document.querySelector('.bottom-nav__btn[data-tab-target="paseos"]'); b.querySelector('.bottom-nav__label').textContent = 'Manada';
    b.querySelector('.bottom-nav__icon').innerHTML = '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>';
    document.body.classList.add('con-manada');
}
function abre() { monta(); pinta(); if (vista === 'paseos') return window.PdliPaseos.marco(); trae().then(() => entra()); scrollTo({ top: 0 }); }
// Las carátulas animadas (Charly, 27/12) salen la primera vez de cada día en cada parte: todas las veces cansaría.
let sinCaratula = false;
function entra(forzar) {
    if (sinCaratula || (vista !== 'paseos' && !listo())) return;
    const k = `pdli_caratula_${vista}`, hoy = C.diaDeHoy(); try { if (!forzar && localStorage.getItem(k) === hoy) return; localStorage.setItem(k, hoy); } catch (_e) { return; }
    caratula(vista, { fotos: D.fotos.filter((f) => !f.propia && f.tipo === 'foto' && f.src).map((f) => ({ src: f.src, n: f.n })), forzar });
}
function ver(v) { vista = v; monta(); if (A().state.currentTab !== 'paseos') A().irA('paseos'); else abre(); scrollTo({ top: 0 }); }
function irAlMuro(id) { sinCaratula = true; vista = 'fotos'; monta(); if (A().state.currentTab !== 'paseos') A().irA('paseos'); sinCaratula = false; pinta(); scrollTo({ top: 0 }); const c = id && caja().querySelector(`[data-id="${id}"]`); return c; }

// ── Publicar ──
async function comparte(p) { const id = await publica(p); irAlMuro(id)?.classList.add('fm-nueva'); A().toast('Compartido con la manada', 'success'); return id; }
const envio = { get quien() { return miFirma(); }, publica: comparte };
const base = (hito) => { const p = perro(); return { perro: C.corto(p), cara: p?.foto_url || CARA, hito }; };
// Hasta 3 minutos (Charly, 30/12: con uno se quedaba corto). Los largos se preparan con algo menos de calidad para no pasar de unos 45 MB.
const MAX_SEG = 185;
// Un vídeo que pesa mucho se prepara en el propio móvil antes de subirlo, igual que los de los entrenos.
async function aligera(file, h, seg) {
    const V = A().video; if (file.size <= V.directo) return file;
    let r = null; const p = h.querySelector('[role=status]');
    // Tarda lo que dura el vídeo: si se apaga la pantalla, se corta. Sin esperas antes de V.comprime: el iPhone solo deja reproducir justo tras el toque.
    const luz = navigator.wakeLock?.request('screen').catch(() => null);
    if (V.puede() && file.size <= V.tope) try { r = await V.comprime(file, (x) => { p.textContent = `Preparando el vídeo… ${Math.round(x * 100)} %. No cierres la app.`; }, MAX_SEG, Math.min(2e6, 330e6 / (seg || MAX_SEG))); } catch (e) { console.warn('[manada] vídeo:', e?.message || e); }
    luz?.then((l) => l?.release()).catch(() => {}); p.textContent = ''; if (r && r.size < file.size) file = r;
    if (file.size > MAX_VIDEO) throw Object.assign(new Error('Ese vídeo pesa demasiado. Prueba con uno más corto.'), { visible: true });
    return file;
}
function hojaFoto(file, seg) {
    const p = perro(), v = file.type.startsWith('video/'), u = URL.createObjectURL(file); hoja(`<h2 id="fm-ht">Compartir con la manada</h2>
        ${v ? `<div class="av-pv"><div class="co">${M.video(u)}</div></div>` : `<img src="${u}" alt="Tu foto">`}<label>¿Qué estaba haciendo? <em>(si quieres)</em><textarea id="fm-tx" maxlength="200" rows="2" placeholder="Escribe algo corto"></textarea></label>
        <p>${v ? 'Lo' : 'La'} verán otras familias como <b>${esc(miFirma())}</b>. Mejor sin personas ni el portal de casa.</p><p role="status"></p>
        <button type="button" class="eg-btn" data-h="si">Compartir</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Ahora no</button>`,
    async (_b, h) => {
        const x = { tipo: 'foto', perroId: p?.id, texto: h.querySelector('#fm-tx').value.trim() }; if (!v) return comparte({ ...x, foto: file });
        h.querySelector('video')?.pause(); const listo = await aligera(file, h, seg); h.querySelector('[role=status]').textContent = 'Subiendo el vídeo… No cierres la app.';
        try { return await comparte({ ...x, video: listo, foto: await portada(file) }); } finally { h.querySelector('[role=status]').textContent = ''; }
    });
}
async function elegido(f) {
    if (!f.type.startsWith('video/')) { try { hojaFoto(await prepara(f)); } catch (_e) { A().toast('No hemos podido abrir esa foto. Prueba con otra.', 'error'); } return; }
    const s = await A().video.dura(f).catch(() => null); if (s > MAX_SEG) return A().toast('El vídeo dura más de 3 minutos. Elige uno más corto.', 'error');
    hojaFoto(f, s);
}
const CUMPLE = 'pdli_manada_cumple', claveCumple = (x) => `${x.perroId}_${new Date().getFullYear()}_${x.tipo}`;
const cumpleCompartido = (x) => { try { if ((JSON.parse(localStorage.getItem(CUMPLE)) || []).includes(claveCumple(x))) return true; } catch (_e) { /* modo privado */ } return D.fotos.some((f) => f.propia && f.cumple?.tipo === x.tipo && f.perroId === x.perroId && Date.now() - f.t < 864e5); };
// La familia decide si el cumple se publica: primero ve cómo va a quedar.
function compartirCumple(x) {
    if (!listo()) return ver('fotos');
    const p = A().state.perros.find((q) => q.id === x.perroId), apunta = () => { try { localStorage.setItem(CUMPLE, JSON.stringify([...(JSON.parse(localStorage.getItem(CUMPLE)) || []), claveCumple(x)].slice(-20))); } catch (_e) { /* modo privado */ } };
    M.compartir(C.titulo(x), fiesta({ cumple: x, perro: x.perro, src: p?.foto_url }), { tipo: 'cumple', perroId: x.perroId, datos: { tipo: x.tipo, anios: x.anios } },
        { quien: miFirma(), publica: async (y) => { try { await comparte(y); apunta(); } catch (e) { if (e.visible && /ya está compartido/.test(e.message)) apunta(); throw e; } } });
}
function presentar(antes) { if (!listo()) return ver('fotos'); const p = perro(); if (!p) return; M.compartir(`¿Quieres presentar a ${C.corto(p)} a la manada?`, M.cuerpo(base({ tipo: 'hola' })), { tipo: 'hola', perroId: p.id }, { quien: miFirma(), publica: (x) => { antes?.(); return comparte(x); } }); }
function paso(x) { if (listo() && perro()) M.compartir('¿Lo contamos a la manada?', M.cuerpo(base({ tipo: 'paso', ...x })), { tipo: 'paso', perroId: perro().id, datos: x }, envio); }
const progreso = (p) => publica({ tipo: 'progreso', perroId: perro()?.id, datos: p });
const fin = () => (listo() ? M.fin(base({ tipo: 'fin' }), { tipo: 'fin', perroId: perro()?.id }, envio) : ver('fotos'));
// Desde Salud: lo que ha subido el bienestar (Charly, 31/12). Solo se ofrece si algo subió, y nunca se dice lo que no.
const hayMejora = (evs) => dentro() && M.mejorasDe(evs).length > 0;
function mejora(evs) {
    const p = perro(); if (!p) return; if (!listo()) return ver('fotos');
    const otra = D.fotos.some((f) => f.propia && f.tipo === 'mejora' && f.perroId === p.id);
    M.compartir(`¿Compartimos la mejora de ${C.corto(p)}?`, M.cuerpo(base({ tipo: 'mejora', mejoras: M.mejorasDe(evs) })), { tipo: 'mejora', perroId: p.id }, { ...envio, publica: async () => { A().toast('Aquí es solo de prueba: no se ha publicado nada.', 'info', 5000); }, nota: ` Solo sale lo que ha mejorado, sin vuestras respuestas.${otra ? ' Sustituye a la que ya habíais compartido.' : ''}` });
}
// Desde Paseos: un peligro o una ruta que la familia puede compartir.
const compartePaseo = (x) => { if (listo()) V.hoja(x, envio); };
function verEnPaseos(a) { R.cierraTodo(); vista = 'paseos'; pinta(); window.PdliPaseos.marco(); window.PdliPaseos.ensena(a.tipo, a.ref); }

// ── Toques ──
const deId = (id) => D.fotos.find((x) => x.id === id), pieDeNuevo = (f) => { const c = caja().querySelector(`[data-id="${f.id}"]`); if (c) c.querySelector('footer').innerHTML = pie(f); return c; };
function salta(c) { const z = c.querySelector('.fm-f'); z.querySelector('.fm-pum')?.remove(); z.insertAdjacentHTML('beforeend', `<span class="fm-pum" aria-hidden="true">${A().huella}</span>`); setTimeout(() => z.querySelector('.fm-pum')?.remove(), 900); }
async function gusta(id, soloSi) {
    const f = deId(id); if (!f) return; if (soloSi && f.gusta) return salta(caja().querySelector(`[data-id="${id}"]`));
    const pone = (si) => { f.n += si ? 1 : -1; f.gusta = si; return pieDeNuevo(f); }, si = !f.gusta, c = pone(si); c?.querySelector('.fm-gu').focus({ preventScroll: true }); if (si && c) salta(c);
    try { await rpc('manada_gustar', { p_id: id, p_si: si }); } catch (e) { if (f.gusta === si) pone(!si); falla(e); }
}
let ult = 0, ultId = null, espera = 0, ocupado = false;
const HACER = {
    async entrar(_f, _c, b) {
        const n = document.getElementById('fm-no').value.trim(); if (!n) return A().toast('Escribe cómo quieres que te llamen', 'error');
        b.disabled = true; try { await rpc('manada_entrar', { p_nombre: n, p_normas: D.normas }); await carga(); pinta(); scrollTo({ top: 0 }); window.PdliManada.pintaMenu(); entra(); } finally { b.disabled = false; }
        // Hasta aceptar las normas no se sabe qué desafíos tiene: sin esto, la pestaña «Desafíos» no salía hasta volver a abrir la app.
        try { await Q.trae(); if (Q.hay() && A().state.currentTab === 'paseos') pinta(); } catch (e) { console.warn('[desafíos]', e?.message || e); }
    },
    reintenta: () => trae(true),
    async mas(_f, _c, b) { b.disabled = true; b.textContent = 'Cargando…'; try { await cargaMas(); } finally { pinta(); } },
    async vota(f, _c, b) {
        const si = b.dataset.i === 'si'; await window.PdliPaseos.votar(f.aviso.ref, si); const x = await una(f.id).catch(() => null);
        if (x) { pon(x); const c = caja().querySelector(`[data-id="${f.id}"]`); if (c) { c.querySelector('.fm-f').innerHTML = cuerpo(x); pieDeNuevo(x); } } else { quita(f.id); pinta(); }
        A().toast(x ? si ? 'Gracias por confirmar' : 'Gracias por avisar' : 'Ya son tres «Ya no está»: aviso retirado', 'success');
    },
    async saluda(f, c, b) { const i = Number(b.dataset.i); await rpc('manada_saludar', { p_id: f.id, p_cual: i }); f.saludos = [...f.saludos.filter((s) => !s.mio), { de: D.yo.id, quien: miFirma(), cual: i, mio: true }]; pieDeNuevo(f); salta(c); },
    // Sacar la foto propia a Instagram, WhatsApp… (Charly, 30/12). Primero se prepara y se enseña; el menú del móvil
    // se abre con el toque siguiente, porque los móviles solo lo permiten justo después de tocar.
    async saca(f) {
        const { file, texto } = await imagen(f), u = URL.createObjectURL(file), puede = !!navigator.canShare?.({ files: [file] });
        const h = hoja(`<h2 id="fm-ht">Compartir fuera</h2><img src="${u}" alt="Así se verá, con el logo de Perros de la Isla"><p>${puede ? 'Se abre el menú de tu móvil: elige Instagram, WhatsApp o donde quieras.' : 'Guarda la imagen y súbela donde quieras.'}${texto ? ' El texto se copia aparte, para pegarlo.' : ''}</p>
        <button type="button" class="eg-btn" data-h="si">${puede ? 'Elegir dónde' : 'Guardar la imagen'}</button>${texto ? '<button type="button" class="eg-btn eg-btn--b" data-h="texto">Copiar el texto</button>' : ''}<button type="button" class="eg-btn eg-btn--b" data-h="no">Cerrar</button>`, async (q) => {
            if (q === 'texto') { await navigator.clipboard.writeText(texto); A().toast('Texto copiado', 'success'); return false; }
            if (!puede) { const a = document.createElement('a'); a.href = u; a.download = file.name; a.click(); return false; }
            try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') throw e; }
            return false;
        });
        new MutationObserver((_m, o) => { if (!h.isConnected) { o.disconnect(); setTimeout(() => URL.revokeObjectURL(u), 60000); } }).observe(h.parentNode, { childList: true });
    },
    // Solo el texto, como en Instagram: para cambiar la foto se borra y se sube otra (Charly, 30/12).
    edita(f, c) {
        const h = hoja(`<h2 id="fm-ht">Editar</h2><label>Texto<textarea id="fm-tx" maxlength="${f.tipo === 'consejo' ? 400 : 200}" rows="4">${esc(f.texto)}</textarea></label><p>La foto no se puede cambiar: para poner otra, borra la publicación y súbela de nuevo.</p>
        <button type="button" class="eg-btn" data-h="si">Guardar</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Cancelar</button>`, async (_b, x) => {
            const t = x.querySelector('#fm-tx').value.trim(); await rpc('manada_corregir', { p_id: f.id, p_texto: t });
            f.texto = t; const v = deId(f.id); if (v) v.texto = t; if (c.isConnected) c.outerHTML = tarjeta(v || f); R.repone(); A().toast('Guardado', 'success');
        });
        if (f.tipo !== 'foto' && f.tipo !== 'consejo') h.querySelector('p').remove();
    },
    async borra(f) { if (!confirm('¿Borrar esta publicación?')) return; await rpc('manada_borrar', { p_tipo: 'publicacion', p_id: f.id }); tira(f.rutas); quita(f.id); pinta(); A().toast('Borrado', 'success'); },
    async avisa(f) { await rpc('manada_reportar', { p_tipo: 'publicacion', p_id: f.id }); quita(f.id); pinta(); A().toast('Gracias. La revisamos y mientras tanto no la verás', 'success'); },
};
document.addEventListener('click', async (e) => {
    if (!document.getElementById('mn-cab') || !document.getElementById('tab-paseos').contains(e.target)) return;
    const c = e.target.closest('.fm-c'), id = c?.dataset.id, b = e.target.closest('[data-fm]'), q = b?.dataset.fm;
    if (q !== 'menu') caja().querySelectorAll('.fm-op:not([hidden])').forEach((o) => { o.hidden = true; o.parentElement.querySelector('.fm-m').setAttribute('aria-expanded', 'false'); });
    if (q === 'ver') { const antes = vista; vista = b.dataset.v; Q.lista(); pinta(); scrollTo({ top: 0 }); document.querySelector(`#mn-cab [data-v="${vista}"]`).focus({ preventScroll: true }); if (vista === 'paseos') window.PdliPaseos.marco(); else trae(); if (vista !== antes) entra(); return; }
    if (q === 'sube') return document.getElementById('fm-file')?.click();
    if (q === 'gusta') return gusta(id);
    if (q === 'ir') return verEnPaseos(deId(id).aviso);
    if (q === 'felicita') { const o = c.querySelector('.fm-sal'); o.hidden = !o.hidden; b.setAttribute('aria-expanded', String(!o.hidden)); return; }
    if (q === 'menu') { const o = c.querySelector('.fm-op'); o.hidden = !o.hidden; b.setAttribute('aria-expanded', String(!o.hidden)); return; }
    if (HACER[q]) { if (ocupado) return; ocupado = true; try { await HACER[q](deId(id), c, b); } catch (er) { falla(er); } finally { ocupado = false; } return; }
    if (c && e.target.closest('.fm-f') && !e.target.closest('video')) {
        const n = Date.now(), f = deId(id), img = e.target.closest('img'); clearTimeout(espera);
        if (ultId === id && n - ult < 350) { gusta(id, true); ult = 0; } else { ult = n; ultId = id; espera = setTimeout(() => R.toca(c, f.tipo !== 'foto', img), 360); }
    }
});
document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.fm-q[role=button]')) { e.preventDefault(); e.target.click(); } });
document.addEventListener('input', (e) => { if (e.target.id === 'fm-no') document.getElementById('fm-vn').textContent = e.target.value.trim() || '…'; });
document.addEventListener('change', async (e) => {
    if (e.target.id !== 'fm-file') return; const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (!perro()) return A().toast('Primero añade a tu perro en Rutina', 'error');
    elegido(f);
});

// ── En la ficha del perro ── botón discreto para presentarlo y, el día de su fiesta, para compartirla (Charly, 27/12).
{
    const modal = document.getElementById('modal-editar-perro'), ref = document.getElementById('edit-perro-guardar')?.parentElement;
    if (modal && ref) new MutationObserver(() => {
        modal.querySelectorAll('.edit-perro-manada').forEach((x) => x.remove()); if (modal.hidden || !listo()) return;
        const boton = (t, al) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'edit-perro-manada'; b.textContent = t; b.onclick = al; ref.before(b); };
        const cierra = () => modal.querySelector('[data-close]').click(), id = A().state.perroSeleccionadoId;
        C.hoy().filter((x) => x.perroId === id && !cumpleCompartido(x)).forEach((x) => boton(`${C.titulo(x)} Compartirlo en La manada`, () => { cierra(); compartirCumple(x); }));
        boton('Presentar a la manada', () => { presentar(cierra); const h = document.getElementById('fm-hoja'); if (h) h.style.zIndex = 100000; });
    }).observe(modal, { attributes: true, attributeFilter: ['hidden'] });
}
Q.inicia({ repinta: pinta });
S.inicia({ duelo: async (id) => { sinCaratula = true; vista = 'desafio'; monta(); if (A().state.currentTab !== 'paseos') A().irA('paseos'); sinCaratula = false; scrollTo({ top: 0 }); await Q.duelo(id); }, consejo: () => M.consejo({ publica: comparte }), recarga: async () => { await carga(); pinta(); }, normas: () => hoja(`<h2 id="fm-ht">Normas de la manada</h2>${normas()}<button type="button" class="eg-btn eg-btn--b" data-h="no">Cerrar</button>`), ver: (f) => { pon(f); const c = irAlMuro(f.id); if (c) R.toca(c, true); } });

// Al entrar en la app se pregunta una vez qué tiene esta cuenta. Si no contesta, todo queda como estaba.
let yendo = null, deQuien = null;
const arranca = () => (yendo ||= empieza().finally(() => { yendo = null; }));
async function empieza() {
    const u = A().state.usuarioCliente?.auth_user_id || null; if (deQuien && u && deQuien !== u && hay()) return location.reload(); deQuien = u || deQuien;
    try { await cuenta(); } catch (e) { console.warn('[manada] sin respuesta:', e?.message || e); return; }
    window.PdliManada?.pinta(); if (!hay()) return;
    monta(); if (A().state.currentTab === 'paseos') abre();
    if (dentro()) { try { await carga(); } catch (_e) { return; } window.PdliManada?.pintaMenu(); S.marca(); if (A().state.currentTab === 'paseos') pinta(); setTimeout(S.mira, 3500);
        // Los desafíos se piden aparte: si fallan, la Manada sigue igual y la pestaña no sale.
        try { await Q.trae(); if (Q.hay() && A().state.currentTab === 'paseos') pinta(); } catch (e) { console.warn('[desafíos]', e?.message || e); } }
}
// Con la Manada delante se mira cada 12 segundos; en el resto de la app, cada minuto.
let vuelta = 0; setInterval(() => { vuelta += 1; if (!document.hidden && (A().state.currentTab === 'paseos' || vuelta % 5 === 0)) S.mira(); }, 12000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) S.mira(); });
window.PdliFotos = { hay, abre, arranca, atras: () => false, listo, ver, enPaseos: () => vista === 'paseos', perfil: () => (listo() ? S.familia(D.yo.id) : ver('fotos')), compartirCumple, cumpleCompartido, presentar, paso, progreso, fin, hayMejora, mejora, compartePaseo, compartido: (ref) => D.fotos.some((f) => f.propia && f.aviso?.ref === ref), finPuesto: () => D.fotos.some((f) => f.propia && f.hito?.tipo === 'fin' && f.perroId === perro()?.id) };
if (A()?.state.cliente) arranca();
