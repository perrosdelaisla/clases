// La Manada: de dónde salen y a dónde van sus datos (tanda 4, 30/12/2026).
// Es el único archivo de la Manada que habla con la base, siempre por funciones (manada_*) y con la sesión de cada
// persona. Las tablas no se leen directamente. Las fotos y los vídeos están en un cubo privado: se piden con un
// enlace que caduca y solo se da a quien puede verlos.
import { supabase } from './supabase.js?v=ap1';
const CUBO = 'manada', VIVE = 6 * 3600, CARA = './img/india-cara.webp';
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// cuenta.nivel: 'todo' | 'quincena' (dos semanas) | 'muro' (se ve cerrada) | 'no' (no existe para esta cuenta).
export const D = { cuenta: { nivel: 'no' }, yo: null, nombre: '', normas: 1, fotos: [], mas: false, piden: [], sinLeer: [], duelos: [], cuando: 0 };
export const dentro = () => ['todo', 'quincena'].includes(D.cuenta.nivel);
export const listo = () => dentro() && !!D.yo && D.yo.normas >= D.normas;

// Lo que la base escribe para la persona (código P0001) se le enseña tal cual.
export async function rpc(nombre, args) {
    const { data, error } = await supabase.rpc(nombre, args);
    if (error) throw Object.assign(new Error(error.message), { visible: error.code === 'P0001' });
    return data;
}
export const falla = (e, texto = 'No hemos podido hacerlo. Inténtalo de nuevo.') => {
    if (!e?.visible) console.warn('[manada]', e?.message || e);
    window.PdliApp.toast(e?.visible ? e.message : navigator.onLine === false ? 'No hay conexión. Inténtalo de nuevo.' : texto, 'error');
};

// ── Enlaces de fotos y vídeos ──
const enlaces = new Map();   // ruta → { url, hasta }
const vale = (r) => (enlaces.get(r)?.hasta || 0) > Date.now();
async function firmaDe(cubo, rutas) {
    const l = [...new Set(rutas.filter((r) => r && !vale(r)))];
    for (let i = 0; i < l.length; i += 100) {
        const { data } = await supabase.storage.from(cubo).createSignedUrls(l.slice(i, i + 100), VIVE);
        (data || []).forEach((x) => { if (x.signedUrl) enlaces.set(x.path, { url: x.signedUrl, hasta: Date.now() + (VIVE - 600) * 1000 }); });
    }
}
export const firma = (rutas) => firmaDe(CUBO, rutas).catch((e) => console.warn('[manada] sin fotos:', e?.message || e));
export const url = (r) => (r ? enlaces.get(r)?.url || '' : '');
const urlAviso = (f) => (!f ? '' : f.startsWith('fotos/') ? `./paseos/${f}` : url(f));

const EXT = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
export const MAX_VIDEO = 60e6;
// Sube una foto ya preparada o un vídeo. Devuelve la ruta, que es lo que guarda la base.
export async function sube(file) {
    const video = file.type.startsWith('video/'), ext = video ? EXT[file.type] : 'jpg';
    if (video && !ext) throw Object.assign(new Error('Ese tipo de vídeo no se puede subir. Prueba con otro.'), { visible: true });
    if (file.size > MAX_VIDEO) throw Object.assign(new Error('Ese vídeo pesa demasiado. Graba uno más corto.'), { visible: true });
    const ruta = `${D.yo.id}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from(CUBO).upload(ruta, file, { contentType: video ? file.type : 'image/jpeg', cacheControl: '31536000' });
    if (error) throw Object.assign(new Error('No hemos podido subir el archivo. Revisa la conexión e inténtalo de nuevo.'), { visible: true });
    return ruta;
}
// La foto se vuelve a dibujar más pequeña: pesa poco y pierde los datos ocultos (lugar, móvil).
export async function prepara(file) {
    const u = URL.createObjectURL(file);
    try {
        const i = new Image(); i.src = u; await i.decode();
        const k = Math.min(1, 1280 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height);
        const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', .8)); if (!b) throw new Error('sin imagen');
        return new File([b], 'foto.jpg', { type: 'image/jpeg' });
    } finally { URL.revokeObjectURL(u); }
}
// Lo que se borra o se cambia deja de ocupar sitio. Si alguien lo reportó, la base no lo suelta hasta revisarlo.
// El primer fotograma, para que el vídeo no salga en negro mientras carga. Si el móvil no lo da, va sin él.
export async function portada(file) {
    const v = document.createElement('video'), u = URL.createObjectURL(file); v.muted = true; v.playsInline = true; v.preload = 'auto';
    try {
        const espera = (que) => new Promise((ok, ko) => { v.addEventListener(que, ok, { once: true }); v.addEventListener('error', ko, { once: true }); setTimeout(ko, 6000); });
        const ya = espera('loadeddata'); v.src = u; v.load(); await ya; const en = espera('seeked'); v.currentTime = Math.min(.1, (v.duration || 1) / 2); await en;
        const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'); c.width = v.videoWidth * k; c.height = v.videoHeight * k; c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', .8)); return b && new File([b], 'portada.jpg', { type: 'image/jpeg' });
    } catch (_e) { return null; } finally { v.removeAttribute('src'); URL.revokeObjectURL(u); }
}
export const tira = (...rutas) => { const l = rutas.flat().filter((r) => r?.startsWith(`${D.yo?.id}/`)); if (l.length) supabase.storage.from(CUBO).remove(l).catch(() => {}); };

// ── De la base a lo que se dibuja ──
const n = (x) => Number(x) || 0;
export const caraDe = (p) => url(p?.foto) || p?.cara || CARA;
const rutasDe = (f) => [f.foto, f.video, f.fotoAutor];
export function tarjeta(f) {
    const d = f.datos || {}, x = { id: f.id, autor: f.autor, propia: f.propia, quien: f.quien || 'Una familia', perro: f.perro || 'Su perro', perroId: f.perroId, tipo: f.tipo, texto: f.texto, t: +new Date(f.t), ts: f.t, n: n(f.n), gusta: f.gusta, saludos: f.saludos, coms: (f.comentarios || []).map((c) => ({ ...c, t: +new Date(c.t) })),
        rutas: [f.foto, f.video].filter(Boolean), src: url(f.foto), video: url(f.video), avatar: caraDe({ foto: f.fotoAutor, cara: f.caraAutor }), cara: f.cara || f.caraAutor || CARA };
    if (f.tipo === 'progreso') x.prog = { n: n(d.n), van: n(d.van), total: n(d.total) };
    if (f.tipo === 'cumple') { x.cumple = { tipo: d.tipo === 'casa' ? 'casa' : 'nac', anios: n(d.anios) }; x.src = x.cara; }
    if (f.tipo === 'paso') x.hito = { tipo: 'paso', hecho: n(d.hecho), total: n(d.total), completa: !!d.completa };
    if (f.tipo === 'hola' || f.tipo === 'consejo') x.hito = { tipo: f.tipo };
    if (f.tipo === 'fin' || f.tipo === 'mejora') x.hito = { tipo: f.tipo, mejoras: (d.mejoras || []).map(([k, v]) => [String(k), n(v)]) };
    if (f.aviso) x.aviso = { ...f.aviso, zona: d.zona || 'Mallorca', foto: urlAviso(f.aviso.foto) };
    return x;
}
// Firma lo que haga falta y devuelve las tarjetas listas para dibujar.
export async function tarjetas(l) {
    const av = l.map((f) => f.aviso?.foto).filter((r) => r && !r.startsWith('fotos/'));
    await Promise.all([firma(l.flatMap(rutasDe)), av.length ? firmaDe('paseos-fotos', av).catch(() => {}) : null]);
    return l.map(tarjeta);
}

export const cuenta = async () => { D.cuenta = await rpc('manada_mi_cuenta') || { nivel: 'no' }; return D.cuenta; };
export async function pendientes() { if (!listo()) return; const p = await rpc('manada_pendientes'); D.piden = p.piden || []; D.sinLeer = p.sinLeer || []; D.duelos = p.duelos || []; }
export async function carga() {
    const r = await rpc('manada_datos', { p_antes: null });
    D.cuenta = r.cuenta || { nivel: 'no' }; D.yo = r.yo || null; D.nombre = r.yo?.nombre || r.nombre || ''; D.normas = r.normas || D.normas; D.cuando = Date.now();
    if (!r.yo) { D.fotos = []; return D; }
    D.piden = r.pendientes?.piden || []; D.sinLeer = r.pendientes?.sinLeer || []; D.duelos = r.pendientes?.duelos || [];
    await firma([r.yo.foto, ...D.piden.map((p) => p.foto)]);
    D.fotos = await tarjetas(r.fotos); D.mas = r.mas;
    return D;
}
// Las siguientes, al llegar abajo. El consejo fijo puede ser más viejo que la página: la fecha se toma sin contarlo.
export async function cargaMas() {
    const l = D.fotos.filter((f, i) => !(i === D.fotos.length - 1 && f.hito?.tipo === 'consejo')), ult = l.at(-1); if (!ult || !D.mas) return;
    const r = await rpc('manada_datos', { p_antes: ult.ts });
    const nuevas = (await tarjetas(r.fotos)).filter((f) => !D.fotos.some((x) => x.id === f.id));
    D.fotos = [...D.fotos, ...nuevas].sort((a, b) => b.t - a.t); D.mas = r.mas;
}
export async function una(id) { const f = await rpc('manada_una', { p_id: id }); return f ? (await tarjetas([f]))[0] : null; }
export const pon = (f) => { const i = D.fotos.findIndex((x) => x.id === f.id); if (i < 0) { D.fotos.push(f); D.fotos.sort((a, b) => b.t - a.t); } else D.fotos[i] = f; };
export const quita = (id) => { D.fotos = D.fotos.filter((x) => x.id !== id); };

// Publica: sube primero los archivos y, si la base no lo acepta, no los deja sueltos.
export async function publica({ tipo, texto = '', perroId = null, foto = null, video = null, datos = {}, ref = null }) {
    let f = null, v = null;
    try {
        if (foto) f = await sube(foto); if (video) v = await sube(video);
        const id = await rpc('manada_publicar', { p: { tipo, texto, perro_id: perroId, foto: f, video: v, datos, ref } });
        const x = await una(id).catch(() => null); if (x) pon(x); else await carga();
        if (['fin', 'mejora', 'hola', 'peligro', 'ruta'].includes(tipo)) D.fotos = D.fotos.filter((y) => y.id === id || !(y.propia && y.tipo === tipo && (ref ? y.aviso?.ref === ref : y.perroId === perroId)));
        return id;
    } catch (e) { tira(f, v); throw e; }
}
