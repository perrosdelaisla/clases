// Regalar o intercambiar (Charly, 27/12): juguetes, arneses que quedaron pequeños... Abierto a toda la manada.
// Sin ventas, sin animales y sin collares de castigo, comida ni medicamentos: lo comprueba también la base.
import * as R from './ver.js?v=t4p';
import { D, esc, rpc, falla, firma, url, sube, prepara, tira } from './manada-datos.js?v=t4p';
import { hoja, cierraHoja } from './manada-hoja.js?v=t4p';
const A = () => window.PdliApp, MAX = 4;
let app = {}, L = [];
export function inicia(x) { app = x; }
const cats = ['Juguete', 'Arnés o correa', 'Cama o transportín', 'Ropa o abrigo', 'Otra cosa'];
const icono = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h18v4H3zM5 13v8h14v-8M12 9v12M12 9C9 9 7 7.500 7 5.500S10 3 12 9c2-6 5-5.500 5-3.500S15 9 12 9Z"/></svg>';
const fotos = (c) => (c.fotos || []).map(url).filter(Boolean);
const foto = (c) => fotos(c).length ? `<img src="${esc(fotos(c)[0])}" alt="">` : `<span class="tq-ic">${icono}</span>`;
const que = (c) => c.trato === 'regalo' ? 'Se regala' : `Se cambia por ${c.por || 'otra cosa'}`;
async function trae() { L = await rpc('manada_lista_anuncios'); await firma(L.flatMap((c) => c.fotos || [])); }
function pinta(x, lista = L) {
    x.innerHTML = `<div class="so-pg"><header><button type="button" data-so="vuelve" aria-label="Volver">‹</button><b>Regalar o intercambiar</b></header>
        <p>Solo regalo o cambio, sin ventas. No se admiten animales, collares de castigo, comida ni medicamentos.</p>
        <button type="button" class="eg-btn tq-mas" data-tq="nueva">Ofrecer algo</button>
        <ul class="tq-l">${lista ? lista.map((c) => `<li><button type="button" data-tq="ver" data-id="${c.id}">${foto(c)}<span><b>${esc(c.titulo)}</b><small>${esc(que(c))}</small><small>${c.mia ? 'Lo ofreces tú' : esc(c.de.quien)} · ${esc(c.zona)}</small></span></button></li>`).join('') || '<li>Todavía no hay nada.</li>' : '<li>Cargando…</li>'}</ul></div>`;
}
async function repinta() { const x = document.getElementById('tq-pg'); try { await trae(); } catch (e) { return falla(e); } if (x) pinta(x); }
export async function abrir() { const x = document.createElement('div'); x.id = 'tq-pg'; x.className = 'so-pagina'; pinta(x, null); R.pagina(x); await repinta(); }
export async function entrega(id) { await rpc('manada_entregar', { p_id: id }); await repinta(); A().toast('Marcado como entregado', 'success'); }
// Las fotos se pasan con el dedo, como en Instagram; al tocar una se ve a pantalla completa.
const carrusel = (c) => { const l = fotos(c); return !l.length ? '' : `<div class="tq-car"><div class="tq-tira">${l.map((f, i) => `<button type="button" data-tq="amplia" data-id="${c.id}" data-i="${i}" aria-label="Ver la foto ${i + 1} a pantalla completa"><img src="${esc(f)}" alt="Foto ${i + 1} de ${esc(c.titulo)}"></button>`).join('')}</div>${l.length > 1 ? `<span class="tq-num">1/${l.length}</span><div class="tq-pts" aria-hidden="true">${l.map((_f, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</div>` : ''}</div>`; };
function sigue(h) {
    const t = h.querySelector('.tq-tira'); if (!t) return;
    t.onscroll = () => { const i = Math.round(t.scrollLeft / t.clientWidth), n = h.querySelector('.tq-num'); if (!n) return; n.textContent = `${i + 1}/${t.children.length}`; h.querySelectorAll('.tq-pts i').forEach((p, j) => p.classList.toggle('on', i === j)); };
}
async function ver(id) {
    let c = L.find((q) => q.id === id); if (!c || c.mia) { await trae(); c = L.find((q) => q.id === id); }   // en lo propio, puede haber alguien nuevo interesado
    if (!c) return A().toast('Este anuncio ya no está disponible', 'error');
    const charla = (q, t) => `<button type="button" class="eg-btn" data-tq="charla" data-q="${q}">${t}</button>`;
    const h = hoja(`<h2 id="fm-ht">${esc(c.titulo)}</h2>${carrusel(c)}
        <p><b>${esc(que(c))}</b><br>${esc(c.cat)} · ${esc(c.zona)}${c.texto ? `<br>${esc(c.texto)}` : ''}</p>
        ${c.mia ? '' : `<p>Lo ofrece: <button type="button" class="so-q" data-so="familia" data-k="${c.de.id}">${esc(c.de.quien)}</button></p>`}
        ${c.mia ? (c.charlas.map((q) => charla(q.id, `Escribir a ${esc(q.quien)}`)).join('') || '<p>Todavía nadie ha dicho que le interesa.</p>') : c.charlas.length ? charla(c.charlas[0].id, 'Ver la conversación') : `<button type="button" class="eg-btn" data-tq="interesa" data-id="${c.id}">Me interesa</button>`}
        ${c.mia ? `<button type="button" class="eg-btn eg-btn--b" data-tq="entregado" data-id="${c.id}">Marcar como entregado</button><button type="button" class="so-eq" data-tq="borra" data-id="${c.id}">Borrar el anuncio</button>` : `<button type="button" class="so-eq" data-tq="avisa" data-id="${c.id}">Avisar al equipo</button>`}
        <button type="button" class="eg-btn eg-btn--b" data-h="no">Cerrar</button>`);
    sigue(h);
}
function nueva() {
    const fs = [];   // { file, src }
    const h = hoja(`<h2 id="fm-ht">Ofrecer algo</h2><ul class="tq-mini"></ul><label class="so-fi">Añadir fotos (hasta ${MAX})<input type="file" accept="image/*" multiple></label>
        <label>Qué es<input id="tq-ti" maxlength="40" autocomplete="off" placeholder="Arnés talla M"></label>
        <label>Tipo<select id="tq-ca">${cats.map((c) => `<option>${c}</option>`).join('')}</select></label>
        <label>Cómo<select id="tq-tr"><option value="regalo">Lo regalo</option><option value="cambio">Lo cambio</option></select></label>
        <label id="tq-pl" hidden>¿Por qué lo cambias? <em>(si quieres)</em><input id="tq-po" maxlength="40" autocomplete="off" placeholder="Una alfombra olfativa"></label>
        <label>Municipio<input id="tq-zo" maxlength="30" autocomplete="off" value="Palma"></label>
        <label>Cuenta algo <em>(si quieres)</em><input id="tq-tx" maxlength="90" autocomplete="off"></label>
        <p>Solo se muestra el municipio. En las fotos, mejor sin personas ni el portal de casa.</p>
        <button type="button" class="eg-btn" data-h="si">Publicar</button><button type="button" class="eg-btn eg-btn--b" data-h="no">Cancelar</button>`, async () => {
        const v = (i) => h.querySelector(i).value.trim(); if (!v('#tq-ti')) { A().toast('Escribe qué es', 'error'); return false; }
        const rutas = [];
        try {
            for (const f of fs) rutas.push(await sube(f.file));
            await rpc('manada_ofrecer', { p: { titulo: v('#tq-ti'), cat: v('#tq-ca'), trato: v('#tq-tr'), por: v('#tq-po'), zona: v('#tq-zo'), texto: v('#tq-tx'), fotos: rutas } });
        } catch (e) { tira(rutas); throw e; }
        await repinta(); A().toast('Publicado', 'success');
    });
    h.querySelector('#tq-tr').onchange = (e) => { h.querySelector('#tq-pl').hidden = e.target.value !== 'cambio'; };
    const inp = h.querySelector('input[type=file]'), minis = () => {
        h.querySelector('.tq-mini').innerHTML = fs.map((f, i) => `<li><img src="${f.src}" alt="Foto ${i + 1}"><button type="button" data-tq="sacafoto" data-i="${i}" aria-label="Quitar la foto ${i + 1}">×</button></li>`).join('');
        h.querySelector('.so-fi').hidden = fs.length >= MAX;
    };
    h.saca = (i) => { fs.splice(i, 1); minis(); };
    inp.onchange = async () => {
        const l = [...inp.files]; inp.value = ''; if (l.length > MAX - fs.length) A().toast(`Como mucho ${MAX} fotos por anuncio`, 'error');
        for (const f of l.slice(0, MAX - fs.length)) try { const p = await prepara(f); if (fs.length < MAX) fs.push({ file: p, src: URL.createObjectURL(p) }); } catch (_e) { A().toast('No hemos podido abrir esa foto. Prueba con otra.', 'error'); }
        minis();
    };
}
let haciendo = false;
document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-tq]'); if (!b || !D.yo) return;
    const { tq: q, id } = b.dataset, c = L.find((x) => x.id === id);
    if (q === 'amplia') return c && R.galeria(fotos(c), Number(b.dataset.i), `Foto de ${c.titulo}`);
    if (q === 'sacafoto') return document.getElementById('fm-hoja')?.saca?.(Number(b.dataset.i));
    if (q === 'nueva') return nueva();
    if (haciendo) return; haciendo = true;
    try {
        if (q === 'ver' || q === 'anuncio') await ver(id);
        if (q === 'charla') await app.chat(b.dataset.q);
        if (q === 'interesa') await app.abrirCharla(null, id);
        if (q === 'entregado') { await entrega(id); cierraHoja(); }
        if (q === 'borra' && confirm('¿Borrar este anuncio y sus conversaciones?')) { await rpc('manada_borrar', { p_tipo: 'anuncio', p_id: id }); tira(c?.fotos || []); cierraHoja(); await repinta(); A().toast('Borrado', 'success'); }
        if (q === 'avisa') { await rpc('manada_reportar', { p_tipo: 'anuncio', p_id: id }); cierraHoja(); await repinta(); A().toast('Gracias. Lo revisamos y mientras tanto no lo verás', 'success'); }
    } catch (er) { falla(er); } finally { haciendo = false; }
});
