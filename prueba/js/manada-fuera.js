// Compartir lo propio fuera de la app (Instagram, WhatsApp…). Regla de Charly (30/12/2026): lo suyo sale, lo que enseña
// el equipo no. Aquí se arma la imagen, siempre con el logo y «Perros de la Isla» debajo.
// Los vídeos, todavía no: hay que ponerles el logo antes.
// No salen: consejos, rutas, notas de la evaluación ni nada de otra familia. El peligro sí, con el lugar exacto que se
// marcó en Paseos: es el del peligro, no el de la persona.
import * as C from './cumple.js?v=t4o';
const TIPOS = ['foto', 'cumple', 'hola', 'paso', 'progreso', 'fin', 'peligro'];
export const sale = (f) => !!f.propia && TIPOS.includes(f.tipo) && (f.tipo !== 'foto' || (!!f.src && !f.video && f.rutas?.length === 1));

const ROJO = '#D91B1D', NEGRO = '#1A1A1A', CREMA = '#F5EFE0', W = 1080, H = 1350;
const abre = async (u) => { const i = new Image(); i.src = u; await i.decode(); return i; };
// Se baja con fetch para poder dibujarla y exportarla: una imagen de otro dominio puesta sin más bloquea el lienzo.
async function baja(src, ms = 15000) {
    const r = await fetch(src, { cache: 'no-store', signal: AbortSignal.timeout?.(ms) }); if (!r.ok) throw new Error('imagen ' + r.status);
    const u = URL.createObjectURL(await r.blob()); try { return await abre(u); } finally { URL.revokeObjectURL(u); }
}
const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const letra = (px) => `${px}px 'Bebas Neue', Impact, sans-serif`, texto = (px, g = 600) => `${g} ${px}px Inter, Arial, sans-serif`;
async function archivo(c) {
    const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', .92)); if (!b) throw new Error('sin imagen');
    return new File([b], 'perros-de-la-isla.jpg', { type: 'image/jpeg' });
}
// Parte en líneas que quepan. Una palabra más larga que la línea se deja entera.
function lineas(x, t, ancho) {
    const l = []; let a = '';
    for (const p of String(t).split(/\s+/)) { const b = a ? `${a} ${p}` : p; if (a && x.measureText(b).width > ancho) { l.push(a); a = p; } else a = b; }
    return a ? [...l, a] : l;
}
// Escribe centrado y devuelve dónde termina. Si no cabe en «max» líneas, achica la letra.
function escribe(x, t, y, px, { fuente = letra, ancho = 920, max = 2, alto = 1.08 } = {}) {
    let l; for (;;) { x.font = fuente(px); l = lineas(x, t, ancho); if ((l.length <= max && l.every((s) => x.measureText(s).width <= ancho)) || px < 26) break; px -= 4; }
    l.forEach((s, i) => x.fillText(s, W / 2, y + px * .8 + i * px * alto)); return y + l.length * px * alto;
}
function redonda(x, i, cx, cy, r) {
    const k = Math.max(2 * r / i.naturalWidth, 2 * r / i.naturalHeight), w = i.naturalWidth * k, h = i.naturalHeight * k;
    x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip(); x.fillStyle = CREMA; x.fill(); x.drawImage(i, cx - w / 2, cy - h / 2, w, h); x.restore();
    x.lineWidth = 14; x.strokeStyle = '#fff'; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke();
}
function marca(x, logo, y) {
    // Franja negra: sobre el rojo se perdería el borde rojo del logo.
    x.fillStyle = NEGRO; x.fillRect(0, y - 34, W, H - y + 34); x.drawImage(logo, W / 2 - 62, y, 124, 124); x.fillStyle = '#fff'; x.font = letra(54); x.fillText('PERROS DE LA ISLA', W / 2, y + 180);
}

// La foto tal cual, con el logo pequeño en la esquina.
async function foto(f, logo) {
    const i = await baja(f.src), w = i.naturalWidth, h = i.naturalHeight, [c, x] = lienzo(w, h), m = Math.min(w, h); x.drawImage(i, 0, 0);
    const t = Math.round(m * .052), d = Math.round(m * .13); x.font = letra(t); x.textAlign = 'center';
    const an = Math.max(d, x.measureText('PERROS DE LA ISLA').width), cx = w - m * .035 - an / 2, by = h - m * .035, top = by - t * 1.05 - d;
    // Una sombra suave detrás, para que se lea también sobre una foto clara.
    const g = x.createLinearGradient(0, top - d, 0, h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.45)'); x.fillStyle = g; x.fillRect(0, top - d, w, h);
    x.drawImage(logo, cx - d / 2, top, d, d); x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = t * .25; x.fillStyle = '#fff'; x.fillText('PERROS DE LA ISLA', cx, by);
    return c;
}
function dice(f) {
    const p = f.perro, h = f.hito;
    if (f.cumple) return [C.titulo({ ...f.cumple, perro: p }), f.cumple.tipo === 'nac' ? '' : `${p} llegó a casa hace ${C.anios(f.cumple.anios)}`];
    if (f.prog) { const { n, van, total } = f.prog, ya = total && van >= total; return ya ? ['¡Semana completa!', `${p} ha hecho sus ${total} entrenos de esta semana`] : [`${n} ${n === 1 ? 'ejercicio' : 'ejercicios'} hoy`, total ? `${p} lleva ${van} de ${total} entrenos esta semana` : `${p} sigue entrenando`]; }
    if (h.tipo === 'hola') return [`¡Hola, soy ${p}!`, 'Y ya soy parte de la manada'];
    if (h.tipo === 'paso') return h.completa ? ['¡Escalera completa!', `${p} ha superado los ${h.total} pasos`] : ['¡Paso superado!', `${p} ha superado el paso ${h.hecho} de ${h.total}`];
    return ['¡Soy un Perro de la Isla!', `${p} y su familia han completado las 8 clases`];
}
async function momento(f, logo) {
    const [c, x] = lienzo(W, H), [t, s] = dice(f), i = await baja(f.cara).catch(() => abre('./img/india-cara.webp'));
    x.fillStyle = ROJO; x.fillRect(0, 0, W, H); x.textAlign = 'center';
    for (let k = 0; k < 34; k++) { x.save(); x.translate((k * .618 % 1) * W, 30 + (k * .4142 % 1) * 660); x.rotate(k * .8); x.fillStyle = ['#E8B62D', NEGRO, '#fff', CREMA][k % 4]; x.fillRect(-9, -15, 18, 30); x.restore(); }
    redonda(x, i, W / 2, 390, 270); x.fillStyle = '#fff';
    const y = escribe(x, t.toUpperCase(), 740, 136, { max: 1 }); if (s) escribe(x, s, y + 18, 42, { fuente: texto, max: 2, alto: 1.3 });
    marca(x, logo, 1130); return c;
}
// El mapa del mismo servicio que usa Paseos (IGN). Si no llega, la imagen sale igual, con el lugar escrito.
async function mapa(x, lat, lng, y0, alto) {
    const z = 17, T = 384, n = 2 ** z, px = (lng + 180) / 360 * n * T, r = lat * Math.PI / 180, py = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n * T, x0 = px - W / 2, yy = py - alto / 2, l = [];
    for (let a = Math.floor(x0 / T); a * T < x0 + W; a++) for (let b = Math.floor(yy / T); b * T < yy + alto; b++) l.push([a, b]);
    const im = await Promise.all(l.map(([a, b]) => baja(`https://www.ign.es/wmts/ign-base?service=WMTS&request=GetTile&version=1.0.0&format=image/jpeg&layer=IGNBaseTodo&style=default&tilematrixset=GoogleMapsCompatible&TileMatrix=${z}&TileRow=${b}&TileCol=${a}`, 6000)));
    x.save(); x.beginPath(); x.rect(0, y0, W, alto); x.clip(); im.forEach((i, k) => x.drawImage(i, Math.round(l[k][0] * T - x0), Math.round(y0 + l[k][1] * T - yy), T + 1, T + 1));
    x.textAlign = 'right'; x.font = texto(20); x.fillStyle = 'rgba(255,255,255,.8)'; x.fillRect(W - 390, y0 + alto - 34, 390, 34); x.fillStyle = NEGRO; x.fillText('Mapa: IGN España, CC BY 4.0', W - 12, y0 + alto - 10); x.restore();
}
async function peligro(f, logo, a) {
    const [c, x] = lienzo(W, H), que = a.tipo_peligro === 'Otro' ? a.otro_peligro || 'Peligro' : a.tipo_peligro, M0 = 430, MA = 560;
    x.fillStyle = ROJO; x.fillRect(0, 0, W, H); x.textAlign = 'center'; x.fillStyle = '#fff';
    escribe(x, 'PELIGRO EN EL PASEO', 50, 64); const y = escribe(x, que.toUpperCase(), 125, 150, { max: 1 });
    escribe(x, `${f.aviso.zona} · Aviso del ${new Date(a.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}`, y + 12, 38, { fuente: texto, max: 2, alto: 1.25 });
    x.fillStyle = CREMA; x.fillRect(0, M0, W, MA);
    try { await mapa(x, a.lat, a.lng, M0, MA); } catch (_e) {
        x.fillStyle = CREMA; x.fillRect(0, M0, W, MA); x.fillStyle = NEGRO; x.textAlign = 'center'; escribe(x, a.ubicacion, M0 + 340, 44, { fuente: texto, max: 3, alto: 1.3 });
    }
    // La marca señala el centro exacto.
    const cy = M0 + MA / 2; x.save(); x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 16; x.fillStyle = ROJO; x.strokeStyle = '#fff'; x.lineWidth = 7; x.beginPath(); x.moveTo(W / 2, cy); x.bezierCurveTo(W / 2 - 18, cy - 44, W / 2 - 50, cy - 62, W / 2 - 50, cy - 102); x.arc(W / 2, cy - 102, 50, Math.PI, 0); x.bezierCurveTo(W / 2 + 50, cy - 62, W / 2 + 18, cy - 44, W / 2, cy); x.closePath(); x.fill(); x.shadowBlur = 0; x.stroke(); x.fillStyle = '#fff'; x.beginPath(); x.arc(W / 2, cy - 102, 18, 0, 7); x.fill(); x.restore();
    x.fillStyle = '#fff'; x.textAlign = 'center'; escribe(x, `${a.lat.toFixed(5)}, ${a.lng.toFixed(5)}`, M0 + MA + 30, 38, { fuente: texto, max: 1 }); marca(x, logo, 1130); return c;
}

// Devuelve la imagen lista y el texto para pegar.
export async function imagen(f) {
    const [logo] = await Promise.all([abre('./img/icon-512.png'), ...[letra(40), texto(40)].map((l) => document.fonts.load(l).catch(() => {}))]);
    if (f.tipo === 'foto') return { file: await archivo(await foto(f, logo)), texto: f.texto || '' };
    if (f.tipo !== 'peligro') return { file: await archivo(await momento(f, logo)), texto: f.texto || '' };
    const a = (await window.PdliPaseos.datos()).avisos.find((k) => k.id === f.aviso.ref && k.mio && k.status === 'activo');
    if (!a) throw Object.assign(new Error('Este aviso ya no está en Paseos.'), { visible: true });
    const que = a.tipo_peligro === 'Otro' ? a.otro_peligro || 'Peligro' : a.tipo_peligro;
    return { file: await archivo(await peligro(f, logo, a)), texto: [`Peligro en el paseo: ${que} (${f.aviso.zona}).`, f.texto, `Lugar exacto: https://www.google.com/maps?q=${a.lat.toFixed(6)},${a.lng.toFixed(6)}`, 'Perros de la Isla'].filter(Boolean).join('\n') };
}
