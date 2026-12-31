// Calendario de seguimiento de una guía. Mismos colores y mismas reglas que «Seguimiento de conductas» de la app.
// Dentro de la app guarda en el seguimiento del perro; fuera, en este navegador.
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const COL = ['verde', 'amarillo', 'rojo'];
const ICO = { verde: 'M20 6L9 17l-5-5', amarillo: 'M5 12h14', rojo: 'M18 6L6 18M6 6l12 12' };
const ico = (c) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICO[c]}"/></svg>`;
const p2 = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${p2(m + 1)}-${p2(d)}`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function enEsteMovil(clave) {
    const lee = () => { try { return JSON.parse(localStorage.getItem(clave)) || []; } catch (_e) { return []; } };
    const pon = (l) => localStorage.setItem(clave, JSON.stringify(l));
    return {
        perro: null,
        async lista(a, b) { return lee().filter((r) => r.fecha >= a && r.fecha <= b); },
        async suma(fecha, color, orden) { const r = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, fecha, color, orden, nota: null }; pon([...lee(), r]); return r; },
        async nota(id, nota) { pon(lee().map((r) => (r.id === id ? { ...r, nota: nota || null } : r))); },
        async quita(id) { pon(lee().filter((r) => r.id !== id)); },
    };
}
function almacen({ clave, nombre, descripcion }) {
    try { if (new URLSearchParams(location.search).has('app') && parent !== window && parent.PdliGuias?.seguimiento) return parent.PdliGuias.seguimiento(nombre, descripcion); } catch (_e) { /* fuera de la app */ }
    return enEsteMovil(clave);
}

// op: { clave, nombre, descripcion, colores: { verde: [título, detalle], … }, consejo(cuenta) }
export function calendario(caja, op) {
    const A = almacen(op), h = new Date(), hoy = iso(h.getFullYear(), h.getMonth(), h.getDate());
    let y = h.getFullYear(), m = h.getMonth(), dia = hoy, R = [], aviso = '', nota = null;
    const del = (f) => R.filter((r) => r.fecha === f).sort((a, b) => a.orden - b.orden);
    const texto = (f) => { const d = new Date(`${f}T12:00`); return `${f === hoy ? 'Hoy, ' : ''}${DIA[d.getDay()]} ${d.getDate()} de ${MES[d.getMonth()]}`; };
    const fondo = (l) => (l.length ? `background:linear-gradient(${l.map((r, i) => `var(--s-${r.color}) ${i / l.length * 100}% ${(i + 1) / l.length * 100}%`).join(',')})` : '');
    function pinta(foco) {
        const L = del(dia), n = new Date(y, m + 1, 0).getDate(), hueco = (new Date(y, m, 1).getDay() + 6) % 7, c = Object.fromEntries(COL.map((k) => [k, R.filter((r) => r.color === k).length]));
        const ult = y === h.getFullYear() && m === h.getMonth();
        caja.innerHTML = `<div class="k-dia"><b class="k-f">${texto(dia)}</b><p>¿Cómo ha ido? Puedes sumar varias marcas en un mismo día.</p>
<div class="k-bo">${COL.map((k) => `<button data-k="suma" data-v="${k}" class="${k}"><i class="${k}">${ico(k)}</i><span><b>${op.colores[k][0]}</b>${op.colores[k][1]}</span></button>`).join('')}</div>
${L.length ? `<ul class="k-ma">${L.map((r) => `<li><div><i class="${r.color}">${ico(r.color)}</i><span>${op.colores[r.color][0]}${r.nota && nota !== r.id ? `<small>${esc(r.nota)}</small>` : ''}</span><button data-k="nota" data-v="${r.id}">${r.nota ? 'Cambiar nota' : 'Añadir nota'}</button><button data-k="quita" data-v="${r.id}">Borrar</button></div>${nota === r.id ? `<div class="k-no"><input id="k-nota" maxlength="120" aria-label="Nota" placeholder="Opcional: hora, sitio…" value="${esc(r.nota)}"><button data-k="guarda" data-v="${r.id}">Guardar</button></div>` : ''}</li>`).join('')}</ul>` : ''}
<p class="k-av" role="status">${aviso}</p></div>
<div class="k-me"><div class="k-na"><button data-k="mes" data-v="-1" aria-label="Mes anterior">‹</button><b>${MES[m]} ${y}</b><button data-k="mes" data-v="1" aria-label="Mes siguiente" ${ult ? 'disabled' : ''}>›</button></div>
<div class="k-re">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((x) => `<span aria-hidden="true">${x}</span>`).join('')}${'<span></span>'.repeat(hueco)}${Array.from({ length: n }, (_, i) => { const f = iso(y, m, i + 1), l = del(f); return `<button data-k="dia" data-v="${f}" ${f > hoy ? 'disabled' : ''} class="${l.length ? 'con' : ''}${f === hoy ? ' hoy' : ''}" aria-pressed="${f === dia}" aria-label="${texto(f)}: ${l.length ? l.map((r) => r.color).join(', ') : 'sin marcas'}" style="${fondo(l)}">${i + 1}</button>`; }).join('')}</div>
<div class="k-cu">${COL.map((k) => `<span><i class="${k}">${ico(k)}</i>${c[k]}</span>`).join('')}</div>${R.length ? `<p class="k-co">${op.consejo(c)}</p>` : '<p class="k-co">Este mes todavía no tiene marcas.</p>'}</div>
<p class="k-gu">${A.perro ? `Se guarda en «Seguimiento de conductas» de ${esc(A.perro)}, dentro de la app. Ahí aparece como «${op.nombre}».` : window.PDLI_NOTAS ? 'Se guarda con tu compra. Lo verás también en tus otros aparatos.' : 'Se guarda en este móvil, sin registrarte. Si borras los datos del navegador o cambias de móvil, se pierde.'}</p>`;
        if (foco) caja.querySelector(foco)?.focus({ preventScroll: true });
    }
    async function carga(foco) { R = await A.lista(iso(y, m, 1), iso(y, m, 31)); if (caja.isConnected) pinta(foco); }
    const falla = () => { aviso = 'No se ha podido guardar. Inténtalo de nuevo.'; pinta(); };
    let ocupado = false;
    caja.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-k]'); if (!b || ocupado) return; const { k, v } = b.dataset; ocupado = true;
        try {
            if (k === 'dia') { dia = v; aviso = ''; nota = null; pinta(`[data-v="${v}"]`); caja.querySelector('.k-dia').scrollIntoView({ block: 'nearest' }); }
            if (k === 'mes') { const d = new Date(y, m + +v, 1); y = d.getFullYear(); m = d.getMonth(); await carga(`[data-k="mes"][data-v="${v}"]`); }
            if (k === 'suma') { R.push(await A.suma(dia, v, del(dia).reduce((x, r) => Math.max(x, r.orden || 0), 0) + 1)); aviso = 'Guardado.'; pinta(`.k-bo .${v}`); }
            if (k === 'quita') { await A.quita(v); R = R.filter((r) => r.id !== v); aviso = 'Marca borrada.'; pinta('.k-bo button'); }
            if (k === 'nota') { nota = v; aviso = ''; pinta('#k-nota'); }
            if (k === 'guarda') { const t = caja.querySelector('#k-nota').value.trim(); await A.nota(v, t); R.find((r) => r.id === v).nota = t; nota = null; aviso = 'Nota guardada.'; pinta('[data-k="nota"]'); }
        } catch (_e) { falla(); } finally { ocupado = false; }
    });
    caja.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'k-nota') caja.querySelector('[data-k="guarda"]').click(); });
    caja.innerHTML = '<p class="k-co">Cargando…</p>'; carga().catch(() => { caja.innerHTML = '<p class="k-co">No se ha podido abrir el calendario. Cierra la guía y vuelve a entrar.</p>'; });
}
