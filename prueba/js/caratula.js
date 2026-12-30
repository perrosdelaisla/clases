// Carátulas animadas al entrar en Paseos, Desafío y Fotos (Charly, 27/12/2026): cada una
// cuenta para qué sirve la sección. Es la misma India que en "Vamos allá" (corre.js).
// Se quitan solas o tocando la pantalla.

// CUÁNTO DURAN, en segundos. Charly: se prueba con 4 y, si es mucho, se baja a 2.
// Es el único valor que hay que cambiar: todo lo demás se reparte en proporción.
export const DURA = 4;

import { crea, presentacion, E, lim, mezcla, quieta, gira, ANCLA, ALTO, S } from './corre.js?v=t4q';
import { PIEZAS } from './india.js?v=t4q';
const { sin, PI, min, max } = Math;
const ROJO = '#D91B1D', OLIVA = '#6B7A3A', NEGRO = '#1A1A1A', CREMA = '#F5EFE0';
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const tramo = (u, a, b, c = 's') => E[c](lim((u - a) / (b - a)));          // 0 a 1 entre dos momentos
const bota = (u, a, b) => (u <= a ? 0 : E.b(lim((u - a) / (b - a))));       // igual, pasándose un poco
const HUELLA = '<ellipse cx="6" cy="10.500" rx="2" ry="2.700"/><ellipse cx="10" cy="6.500" rx="2" ry="2.800"/><ellipse cx="14.500" cy="6.500" rx="2" ry="2.800"/><ellipse cx="18.500" cy="10.500" rx="2" ry="2.700"/><path d="M12.200 11.500c-3 0-5.700 3.300-5.700 5.700 0 1.800 1.400 2.600 2.900 2.600 1.100 0 1.800-.5 2.800-.5s1.700.5 2.800.5c1.500 0 2.900-.8 2.900-2.600 0-2.400-2.700-5.700-5.700-5.700Z"/>';
const mueveA = (n, v) => n.setAttribute('transform', v);

// Trote: las patas van en diagonal. Un ciclo avanza 520, lo mismo que corre el suelo.
const PASO = 520, DIAG = [0, .5, .5, 0];
function trote(x, avance) {
    const f = avance / PASO, y = -ALTO - 14 * Math.abs(sin(2 * PI * f)), g = 1.6 * sin(4 * PI * f), pie = [];
    const pies = ANCLA.map((h, i) => {
        const u = (((f + DIAG[i]) % 1) + 1) % 1, c = x + gira(...h, g)[0]; if (u < .5) { pie.push(0); return [c + 130 - PASO * u, S]; }
        const v = (u - .5) / .5; pie.push(38 * sin(v * PI)); return [c - 130 + 260 * E.s(v), S - 92 * sin(v * PI)];
    });
    return { x, y, g, pies, pie, f };
}
// Sentada, y con la pata en alto: el final de la presentación de entrenar.
const sentada = (t, pata = 0) => {
    const p = presentacion(5.35), q = presentacion(4.62);
    return { ...p, avance: null, polvo: [], pies: mezcla(p.pies, q.pies, pata), pie: p.pie.map((a, i) => a + (q.pie[i] - a) * pata), cola: 22 + 24 * sin(t * 17), oi: 3 * sin(t * 2.3), od: -3 * sin(t * 2.3), cierra: false };
};

const PIN = (c) => `<g data-pin><path d="M0 0C-40-96-116-150-116-242A116 116 0 0 1 116-242C116-150 40-96 0 0Z" fill="${c}"/><circle cy="-242" r="80" fill="${CREMA}"/><g transform="translate(-61 -305) scale(5)" fill="${c}">${HUELLA}</g></g>`;
const CRESTA = 'M-1700 0L-1500-190L-1330-120L-1090-390L-930-250L-760-460L-560-210L-390-300L-170-120L60-340L250-190L470-430L700-170L880-280L1090-90L1300-330L1500-160L1700-240V0Z';
const V = 1130; // velocidad del trote

const ESCENAS = {
    paseos: {
        t: '¡Nos vamos de paseo!', s: 'Rutas y avisos de otras familias', globo: '¡Cuidado!', donde: [150, -930], desde: .68,
        atras: `<g data-monte>${[-3400, 0, 3400].map((x) => `<g transform="translate(${x} 0)"><path d="${CRESTA}" fill="#DFDDC4"/><path d="M-1700 0L-1400-110L-1050-60L-700-180L-300-70L100-150L560-60L900-170L1300-60L1700-120V0Z" fill="#CDD0AC"/></g>`).join('')}</g>${PIN(OLIVA)}${PIN(ROJO)}`,
        delante: `<path data-ruta d="M-3200 34H3200" stroke="${CREMA}" stroke-width="14" stroke-linecap="round" stroke-dasharray="70 60" fill="none"/>
            <g data-senal><rect x="-15" y="-330" width="30" height="352" rx="10" fill="${NEGRO}"/><g data-tri><path d="M0-190L178 118H-178Z" fill="${CREMA}" stroke="${ROJO}" stroke-width="46" stroke-linejoin="round"/><path d="M-19-92H19L11 26H-11Z" fill="${NEGRO}"/><circle cy="64" r="19" fill="${NEGRO}"/></g></g>`,
        // Trota por la ruta, ve la señal, frena y avisa.
        pinta(u, t, D, z) {
            const a = .54, b = .68, r = lim((u - a) / (b - a)), recorre = (v) => V * D * (min(v, a) + (b - a) * (lim((v - a) / (b - a)) - lim((v - a) / (b - a)) ** 2 / 2));
            const av = recorre(u), fin = recorre(1), k = tramo(u, b - .035, b + .015), x = -1150 + 960 * tramo(u, 0, .17, 'o');
            const p = trote(x, av), q = quieta(x), alerta = tramo(u, b - .02, b + .03), calma = tramo(u, .86, .92);
            z.pon({ ...p, y: p.y * (1 - k) - ALTO * k, g: p.g * (1 - k) - 5 * sin(r * PI), pies: mezcla(p.pies, q, k), pie: p.pie.map((n) => n * (1 - k)), avance: av, nx: 118, ny: -168 - 26 * alerta,
                cab: 11 + 3 * sin(4 * PI * p.f) * (1 - k) - 8 * alerta, oi: (10 + 12 * sin(4 * PI * p.f)) * (1 - k) + 40 * alerta * (1 - calma), od: (-4 + 8 * sin(4 * PI * p.f)) * (1 - k) - 30 * alerta * (1 - calma), cola: 8 + 14 * sin(t * 15) * (1 - alerta * (1 - calma)),
                animo: u > b - .02 && u < .88 ? 'sorprendida' : 'contenta', cierra: false });
            mueveA(z.q('monte'), `translate(${400 - av * .06} 0)`); mueveA(z.q('ruta'), `translate(${-(av % 130)} 0)`);
            z.todo('pin').forEach((n, i) => mueveA(n, `translate(${[.3, .5][i] * V * D + 330 - av} -8) scale(1.25)`));
            mueveA(z.q('senal'), `translate(${520 + fin - av} 0)`); const late = u > b ? 1 + .13 * Math.exp(-(t - b * D) * 3) * sin((t - b * D) * 16) : 1; mueveA(z.q('tri'), `translate(0 -400) scale(${late})`);
        },
    },
    desafio: {
        t: '¡A por el desafío!', s: 'Sube tu vídeo y descubre quién gana', globo: '¡Toma!', donde: [190, -1010], desde: .5, hasta: .62,
        atras: (o) => `<g data-crono><rect x="-34" y="-292" width="68" height="70" rx="14" fill="${NEGRO}"/><circle r="236" fill="${NEGRO}"/><circle r="190" fill="${CREMA}"/><circle data-arco r="213" fill="none" stroke="${ROJO}" stroke-width="46" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90)"/><text data-cifra text-anchor="middle" y="58" font-family="'Bebas Neue',sans-serif" font-size="168" fill="${NEGRO}">0:00</text></g>
            <g data-confeti>${Array.from({ length: 26 }, (_, i) => `<rect x="-16" y="-10" width="32" height="20" fill="${[ROJO, OLIVA, NEGRO, '#E8B62D'][i % 4]}"/>`).join('')}</g>
            <clipPath id="ct-alto"><rect x="-3000" y="-3000" width="6000" height="3000"/></clipPath><g clip-path="url(#ct-alto)">${[[-560, '2'], [560, '3']].map(([x, n], i) => `<g data-lado>${o.fotos[i] ? `<clipPath id="ct-l${i}"><circle cx="${x}" cy="-150" r="128"/></clipPath><circle cx="${x}" cy="-150" r="144" fill="${NEGRO}"/><image href="${esc(o.fotos[i].src)}" x="${x - 128}" y="-278" width="256" height="256" preserveAspectRatio="xMidYMid slice" clip-path="url(#ct-l${i})"/>` : ''}<rect x="${x - 225}" width="450" height="300" fill="#3A3A36"/><text x="${x}" y="104" text-anchor="middle" font-family="'Bebas Neue',sans-serif" font-size="120" fill="${CREMA}">${n}</text></g>`).join('')}
            <g data-uno><rect x="-335" width="670" height="420" fill="${NEGRO}"/><text y="196" text-anchor="middle" font-family="'Bebas Neue',sans-serif" font-size="210" fill="${CREMA}">1</text></g></g>`,
        delante: `<g data-plato><path d="M-120-34H120L92 0H-92Z" fill="${NEGRO}"/></g><g data-comida><path d="M-78 6Q0 40 78 6" fill="none" stroke="#B4552F" stroke-width="50" stroke-linecap="round"/><path d="M-60 0Q0 22 50 2" fill="none" stroke="#D98254" stroke-width="10" stroke-linecap="round"/></g>`,
        // Aguanta mirando la comida mientras corre el tiempo; con el "toma" se la come y sube al podio.
        pinta(u, t, D, z) {
            const toma = .5, come = .57, sube = bota(u, .62, .76), alto = 250 * sube, quieta_ = 1 - tramo(u, toma, toma + .03);
            const p = sentada(t, tramo(u, .76, .8)), tic = quieta_ * sin(t * 9) * tramo(u, .3, .45);
            z.mundo(-60, alto);
            z.pon({ ...p, cola: quieta_ ? 14 + 5 * sin(t * 6) : p.cola, cab: p.cab + 7 * quieta_ + 1.2 * tic - 12 * sin(lim((u - toma) / (come + .03 - toma)) * PI), oi: p.oi + 6 * quieta_, od: p.od - 8 * quieta_,
                animo: u < toma ? 'escucha' : u < .64 ? 'risa' : u < .8 ? 'contenta' : 'encantada', rostro: u < toma ? { gx: 17, gy: u % .22 > .17 && u > .1 ? -8 : 24, mr: 4 } : {} });
            const c = tramo(u, toma, come, 'l'), x0 = 590, y0 = -58, x1 = 330, y1 = -500; const com = z.q('comida');
            mueveA(com, `translate(${x0 + (x1 - x0) * c} ${y0 + (y1 - y0) * c - 230 * sin(c * PI)}) rotate(${-200 * c}) scale(${1 - .45 * c})`); com.style.opacity = c >= 1 ? 0 : 1;
            const pl = z.q('plato'); mueveA(pl, 'translate(590 0)'); pl.style.opacity = 1 - tramo(u, .58, .63);
            const seg = 42 * lim(u / toma), para = u > toma ? 1 + .12 * Math.exp(-(t - toma * D) * 5) * sin((t - toma * D) * 20) : 1;
            mueveA(z.q('crono'), `translate(${-60 - 420 * sube} ${-1385 - 90 * sube}) scale(${para * (1 - .2 * sube)})`); z.q('cifra').textContent = `0:${String(Math.floor(seg)).padStart(2, '0')}`; z.q('arco').setAttribute('stroke-dasharray', `${seg / 60 * 100} 100`);
            mueveA(z.q('uno'), `translate(0 ${-alto})`); z.q('uno').style.opacity = alto ? 1 : 0; [175, 125].forEach((h, i) => { const n = z.todo('lado')[i], s = bota(u, .66 + i * .03, .79 + i * .03); mueveA(n, `translate(0 ${-h * s + 420 * (1 - min(1, s))})`); n.style.opacity = min(1, s * 3); });
            [...z.q('confeti').children].forEach((n, i) => { const v = (t - (.68 + (i % 5) * .012) * D) / (1.5 + (i % 4) * .16); n.style.opacity = v > 0 && v < 1 ? min(1, (1 - v) * 4) : 0; if (v > 0) mueveA(n, `translate(${(i * 337) % 1500 - 750 + 60 * sin(v * 7 + i)} ${-1750 + 1650 * v}) rotate(${i * 47 + v * 420}) scale(1.3 ${1.3 * sin(v * 14 + i)})`); });
        },
    },
    fotos: {
        t: '¡Foto para la manada!', s: 'Comparte la tuya y deja tu huella en las demás', globo: '¡Patata!', donde: [180, -1040], desde: .2, hasta: .4,
        atras: '', delante: `<g data-visor fill="none" stroke="${NEGRO}" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"><path d="M-470-330V-470H-330M330-470H470V-330M470 330V470H330M-330 470H-470V330"/></g>`,
        // Posa, salta el flash y su foto queda con las de los demás, cada una con sus huellas.
        monta(v, o) {
            const marco = (n, dentro) => `<div class="ct-foto"><div>${dentro}</div><b><svg viewBox="2 2 21 20" aria-hidden="true">${HUELLA}</svg>${n}</b></div>`;
            v.querySelector('.ct-india').insertAdjacentHTML('afterend', `${o.fotos.slice(0, 2).map((f) => marco(f.n, `<img src="${esc(f.src)}" alt="">`)).join('')}${marco(12, '<i></i>')}<div class="ct-luz"></div>`);
            const f = [...v.querySelectorAll('.ct-foto')], mia = f.pop(), hueco = mia.querySelector('div'), copia = crea(hueco); return { otras: f, mia, hueco, copia, luz: v.querySelector('.ct-luz') };
        },
        pose: (t, u) => ({ ...sentada(t, tramo(u, .2, .25)), cab: 4 + 9 * (1 - tramo(u, .14, .2)), animo: u < .17 ? 'escucha' : 'risa' }),
        pinta(u, t, D, z) {
            const F = .4, m = z.m, lado = 1000 * z.k, W = lado / .88, cx = -60, cy = -470, dis = u >= F;
            z.mundo(cx, 0); z.pon(this.pose(t, u)); z.raiz.style.opacity = dis ? 0 : 1;
            const vis = z.q('visor'), enf = 1.28 - .28 * tramo(u, .06, .2) + .05 * sin(lim((u - .24) / .1) * PI); mueveA(vis, `translate(0 ${cy}) scale(${enf})`); vis.style.opacity = dis ? 0 : 1; vis.style.stroke = u > .22 ? ROJO : NEGRO;
            m.luz.style.opacity = u < F - .012 ? 0 : u < F ? .9 : .9 * (1 - tramo(u, F + .01, F + .1));
            const r = tramo(u, F + .07, F + .2), pon = (n, x, y, e, g, op) => { n.style.width = `${W}px`; n.style.height = `${W * 1.14}px`; n.style.top = `${z.g + cy * z.k - W * .5}px`; n.style.transform = `translate(-50%,0) translate(${x * W}px,${y * W}px) rotate(${g}deg) scale(${e})`; n.style.opacity = op; };
            pon(m.mia, 0, .1 * r, 1 - .3 * r, -4 * r, dis ? 1 : 0);
            if (m.w !== lado) { m.w = lado; const k = z.k; m.copia.encuadra(lado, lado, lado / 2 - (cy - 25) * k, k); mueveA(m.hueco.querySelector('[data-mundo]'), `translate(${lado / 2 + cx * k} ${lado / 2 - (cy - 25) * k}) scale(${k})`); m.copia.pon(this.pose(F * D, F)); }
            m.otras.forEach((n, i) => { const e = tramo(u, .5 + i * .05, .64 + i * .05, 'o'), s = i ? 1 : -1; pon(n, s * (.33 + 1.1 * (1 - e)), i ? -.2 : -.24, .52, s * (10 + 14 * (1 - e)), e ? 1 : 0); });
            [...m.otras, m.mia].forEach((n, i) => { n.querySelector('b').style.transform = `scale(${(i > 1 || n === m.mia ? 1.35 : 1.75) * bota(u, .7 + i * .035, .77 + i * .035)})`; });
        },
    },
};

let abierta = null;
export function caratula(cual, { fotos = [], forzar = false } = {}) {
    const esc_ = ESCENAS[cual], sitio = document.getElementById('screen-app'); if (!esc_ || !sitio) return; abierta?.(true);
    // Con las animaciones desactivadas en el móvil: el dibujo final, quieto, y la mitad de tiempo.
    const fija = !forzar && matchMedia('(prefers-reduced-motion: reduce)').matches, o = { fotos }, D = DURA, antes = document.activeElement;
    const v = document.createElement('div'); v.className = `ct ct--${cual}${fija ? ' fija' : ''}`; v.setAttribute('role', 'button'); v.setAttribute('aria-label', `${esc_.t} ${esc_.s}. Toca para saltar`); v.tabIndex = 0;
    const capa = (c, h) => `<div class="ct-capa" data-capa="${c}"><svg aria-hidden="true"><g>${typeof h === 'function' ? h(o) : h}</g></svg></div>`;
    v.innerHTML = `<div class="ct-suelo"><p class="ct-t">${esc_.t}</p><p class="ct-s">${esc_.s}</p></div>${capa('atras', esc_.atras)}<div class="ct-india"></div>${capa('delante', esc_.delante)}<span class="ct-globo">${esc_.globo}</span><span class="ct-salta">Toca para saltar</span>`;
    sitio.append(v); v.focus({ preventScroll: true });
    const raiz = v.querySelector('.ct-india'), india = crea(raiz), mundo = raiz.querySelector('[data-mundo]'), capas = [...v.querySelectorAll('.ct-capa svg')], [tit, sub] = v.querySelectorAll('.ct-suelo p'), globo = v.querySelector('.ct-globo');
    const propias = {}; const z = { raiz, pon: india.pon, m: esc_.monta?.(v, o), k: 1, g: 0, w: 0,
        q: (s) => (propias[s] ||= v.querySelector(`.ct-capa [data-${s}]`)), todo: (s) => (propias[`*${s}`] ||= [...v.querySelectorAll(`.ct-capa [data-${s}]`)]),
        mundo: (dx, alto) => mueveA(mundo, `translate(${z.w / 2 + dx * z.k} ${z.g - alto * z.k}) scale(${z.k})`) };
    const mide = () => {
        const w = v.clientWidth || 1, h = v.clientHeight || 1; z.w = w; z.g = h * .62; z.k = min(min(w, 480) / 1000 * .64, (z.g - 12) / 1760); india.encuadra(w, h, z.g, z.k);
        capas.forEach((s) => { s.setAttribute('viewBox', `0 0 ${w} ${h}`); mueveA(s.firstElementChild, `translate(${w / 2} ${z.g}) scale(${z.k})`); });
        globo.style.left = `${min(w / 2 + esc_.donde[0] * z.k, w - globo.offsetWidth - 12)}px`; globo.style.top = `${max(12, z.g + esc_.donde[1] * z.k - 44)}px`;
    };
    const pinta = (t) => {
        const u = min(1, t / D); esc_.pinta(u, t, D, z);
        [[tit, .2], [sub, .26]].forEach(([n, a]) => { const e = bota(u, a, a + .09); n.style.opacity = min(1, e * 1.4); n.style.transform = `translateY(${18 * (1 - e)}px)`; });
        const e = bota(u, esc_.desde, esc_.desde + .08) * (esc_.hasta ? 1 - tramo(u, esc_.hasta - .04, esc_.hasta) : 1); globo.style.transform = `scale(${max(0, e)}) rotate(5deg)`;
    };
    let ido = false, t0 = null, quien = 0;
    const irse = (ya) => {
        if (ido) return; ido = true; clearTimeout(quien); removeEventListener('resize', mide); abierta = null;
        if (v.contains(document.activeElement)) antes?.isConnected ? antes.focus?.({ preventScroll: true }) : v.blur();
        if (ya === true) return v.remove(); v.classList.add('fuera'); setTimeout(() => v.remove(), 420);
    };
    abierta = irse;
    v.addEventListener('click', (e) => { e.stopPropagation(); irse(); });
    v.addEventListener('keydown', (e) => { if (['Enter', ' ', 'Escape'].includes(e.key)) { e.preventDefault(); irse(); } });
    const cuadro = (n) => { if (!v.isConnected || v.quieta) return; t0 ??= n; const t = (n - t0) / 1000; pinta(t); if (t >= D - .4) irse(); requestAnimationFrame(cuadro); };
    v.prueba = (t) => { v.quieta = ido = true; mide(); v.classList.add('ya'); pinta(t); };
    const listo = Promise.all(PIEZAS.map((n) => { const i = new Image(); i.src = `./img/ip-${n}.webp`; return i.decode().catch(() => {}); }));
    Promise.race([listo, new Promise((r) => setTimeout(r, 1200))]).then(() => {
        if (ido) return; addEventListener('resize', mide); mide(); v.classList.add('ya');
        if (fija) { pinta(D); quien = setTimeout(irse, D * 500); } else requestAnimationFrame(cuadro);
    });
}
