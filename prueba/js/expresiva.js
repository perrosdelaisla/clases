// India expresiva: ojos, párpados, cejas, boca, orejas, cola y pata se mueven por
// separado sobre el dibujo elegido (D3). Uso: <pdli-india animo="piensa">,
// con el atributo "solo" para la cabeza sola. Cambiar "animo" cambia el gesto.
const M = '#3E2217', NG = '#150B07', NAR = '#DE8A40';
const { sin, cos, PI, max, min, random, exp } = Math;
// gx,gy mirada · pu pupila · pl,pr párpado izq./der. (0 abierto, 1 cerrado) · pa inclinación
// pi párpado de abajo · bl,al / br,ar ceja (altura, giro) · mw,mc,mo,mr boca (ancho, curva, abertura, giro)
// cab,cy cabeza · oi,od orejas · co cola (amplitud) · cv velocidad · pt pata
const BASE = { gx: 5, gy: -5, pu: 1, pl: 0, pr: 0, pa: 0, pi: 0, bl: 0, al: 0, br: 0, ar: 0, mw: 86, mc: 40, mo: 82, mr: 0, cab: 0, cy: 0, oi: 0, od: 0, co: 16, cv: 12, pt: 0 };
export const ANIMOS = {
    contenta: {},
    escucha: { gx: -10, gy: 10, pu: 1.06, bl: -16, br: -16, mw: 62, mc: 26, mo: 0, cab: 9, oi: 34, od: -26, co: 9, cv: 7 },
    habla: { mw: 74, mc: 34, mo: 70, bl: -8, br: -8, co: 14 },
    piensa: { gx: 14, gy: -26, bl: -4, al: 10, br: -30, ar: -8, pl: .16, mw: 40, mc: -10, mo: 0, mr: 12, cab: -9, oi: 4, od: -16, co: 5, cv: 4, pt: -34, simbolo: 'puntos' },
    duda: { gx: -24, gy: 2, pl: .4, bl: 12, al: 12, br: -34, ar: -12, mw: 48, mc: -16, mo: 0, mr: -14, cab: 17, cy: 8, oi: -8, od: -34, co: 3, cv: 4, simbolo: 'duda' },
    sorprendida: { pu: .66, bl: -34, br: -34, mw: 32, mc: -34, mo: 96, cab: -4, cy: -14, oi: 48, od: -38, co: 0, simbolo: 'susto' },
    risa: { feliz: 1, bl: -10, br: -10, mw: 94, mc: 46, mo: 104, cab: -5, oi: 12, od: -8, co: 24, cv: 22 },
    guino: { guino: 1, bl: 6, br: -20, mw: 78, mc: 52, mo: 0, mr: -8, cab: 8, oi: 10, od: -14, co: 18, cv: 16 },
    encantada: { ojos: 'corazon', bl: -18, br: -18, mw: 90, mc: 46, mo: 92, cab: -6, oi: 16, od: -12, co: 28, cv: 24, simbolo: 'corazones' },
    orgullosa: { pl: .42, pr: .42, bl: -14, br: -14, mw: 74, mc: 56, mo: 0, cab: -13, cy: -10, oi: 6, od: -4, co: 18, cv: 9 },
    preocupada: { gx: 4, gy: 14, pu: 1.12, pl: .14, pr: .14, pa: -13, bl: -4, al: -26, br: -4, ar: 26, mw: 46, mc: -30, mo: 0, cab: 7, cy: 12, oi: -14, od: 26, co: 3, cv: 3 },
    enfadada: { gx: -4, gy: 6, pu: .82, pl: .4, pr: .4, pa: 25, pi: .14, bl: 34, al: 40, br: 34, ar: -22, mw: 62, mc: -38, mo: 0, cab: 3, cy: 12, oi: -16, od: 30, co: 0, simbolo: 'grr' },
    // Con algo en la boca: solo cuando tiene un aviso sin leer (Charly, 29/12/2026).
    'trae-zapatilla': { gx: -4, gy: 4, pu: 1.12, bl: -20, br: -20, mw: 88, mc: 24, mo: 58, cab: 5, oi: 22, od: -16, co: 24, cv: 18, lleva: 'zapatilla' },
    'trae-hueso': { gx: -4, gy: 4, pu: 1.12, bl: -20, br: -20, mw: 88, mc: 24, mo: 58, cab: 5, oi: 22, od: -16, co: 24, cv: 18, lleva: 'hueso' },
    dormida: { duerme: 1, bl: 6, br: 6, mw: 34, mc: 14, mo: 0, cab: 13, cy: 26, oi: -8, od: 20, co: 0, simbolo: 'zzz' },
};
const ALIAS = { hola: 'contenta', vamos: 'contenta', atenta: 'escucha', salta: 'risa', descansa: 'preocupada' };
const nombre = (a) => ALIAS[a] || (ANIMOS[a] ? a : 'contenta');
const lim = (x) => max(0, min(1, x));

const OJO = [{ x: 705, y: 411, rx: 60, ry: 65, g: 0 }, { x: 906, y: 304, rx: 54, ry: 62, g: -14 }];
const COR = 'M0 34C-58-6-46-52-20-50C-8-50 0-40 0-32C0-40 8-50 20-50C46-52 58-6 0 34Z';
// Lo que trae en la boca, dibujado alrededor del punto donde muerde.
const TRAE = {
    zapatilla: `<g transform="translate(-14 34) scale(1.12)" stroke="${NG}" stroke-width="11" stroke-linejoin="round" stroke-linecap="round"><path d="M-182 62C-192 14-152-2-108-14L-30-66C-14-76 2-70 8-56C26-22 104-26 128-78C168-70 180-20 176 62Z" fill="#D91B1D"/><path d="M-182 62C-192 14-160 0-122-9C-94 10-88 38-90 62Z" fill="#fff"/><path d="M128-78C116-46 134-18 175-14" fill="none"/><path d="M-196 60H184C190 88 178 102 158 102H-166C-190 102-200 86-196 60Z" fill="#fff"/><path d="M-84-28L-58 4M-54-48L-28-14M-22-66L2-32" stroke="#fff" stroke-width="15"/><path d="M-20 40C30 34 70 14 96-14" fill="none" stroke="#fff" stroke-width="17"/></g>`,
    hueso: `<path transform="translate(0 30)" d="M-128-30C-150-84-214-62-200-18C-236 0-222 62-176 52C-164 84-122 72-120 38C-60 28 60 28 120 38C122 72 164 84 176 52C222 62 236 0 200-18C214-62 150-84 128-30C60-22-60-22-128-30Z" fill="#FFF6E0" stroke="${NG}" stroke-width="12" stroke-linejoin="round"/><path transform="translate(0 30)" d="M-176-20C-184-34-172-44-160-38M-96 12C-40 4 30 4 78 10" fill="none" stroke="#D9C79C" stroke-width="11" stroke-linecap="round"/>`,
};
let serie = 0;
// La cara, reutilizable: devuelve el svg y una función que la coloca.
export function cara() {
    const id = `ic${++serie}`;
    const ojo = (o, i) => `<g data-o="${i}" transform="translate(${o.x} ${o.y}) rotate(${o.g})"><clipPath id="${id}${i}"><ellipse rx="${o.rx}" ry="${o.ry}"/></clipPath>
        <g data-abierto clip-path="url(#${id}${i})"><ellipse rx="${o.rx}" ry="${o.ry}" fill="#fff"/><g data-iris><circle r="57" fill="#6B3E26"/><circle r="49" fill="${NG}"/><circle cx="16" cy="-20" r="16" fill="#fff"/><circle cx="-16" cy="20" r="7" fill="#fff" opacity=".75"/></g>
            </g><clipPath id="${id}${i}p"><ellipse rx="${o.rx + 4}" ry="${o.ry + 4}"/></clipPath><g data-parp clip-path="url(#${id}${i}p)"><rect data-arriba x="-110" y="-240" width="220" height="180" fill="${M}"/><rect data-abajo x="-110" y="60" width="220" height="180" fill="${M}"/></g>
        <path data-feliz d="M-50 14Q0-58 50 14" fill="none" stroke="${NG}" stroke-width="15" stroke-linecap="round"/><path data-duerme d="M-48-4Q0 38 48-4" fill="none" stroke="${NG}" stroke-width="13" stroke-linecap="round"/>
        <path data-cor d="${COR}" transform="scale(1.35)" fill="#E3201F"/></g>`;
    const html = `<image href="./img/ip-lisa.webp" width="1200" height="1200"/>${OJO.map(ojo).join('')}
        <g data-ceja="0"><path d="M-50 40C-52-4-6-42 50-28C10-22-26 2-50 40Z" fill="${NAR}"/></g><g data-ceja="1"><path d="M-54 40C-60-10-16-44 18-36C38-32 48-20 56-6C14-20-24-8-54 40Z" fill="${NAR}"/></g>
        <g data-boca transform="translate(884 498) rotate(-16)"><clipPath id="${id}b"><path data-bc/></clipPath><path data-bf fill="#1F0E08"/><g clip-path="url(#${id}b)"><ellipse data-len rx="62" ry="40" fill="#EE7468"/></g><path data-bl fill="none" stroke="${NG}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><clipPath id="${id}t"><path data-tc/></clipPath><g data-tg><g clip-path="url(#${id}t)"><g data-tr></g></g><path data-tl fill="none" stroke="${NG}" stroke-width="13" stroke-linecap="round"/><path data-td fill="#fff" stroke="${NG}" stroke-width="5" stroke-linejoin="round"/></g></g>`;
    let q = null;
    const T = (n, v) => n.setAttribute('transform', v), ver = (n, v) => { n.style.display = v ? '' : 'none'; };
    return { html, pon(raiz, p, a = {}) {
        q ??= { o: [...raiz.querySelectorAll('[data-o]')].map((g) => ({ ab: g.querySelector('[data-abierto]'), iris: g.querySelector('[data-iris]'), up: g.querySelector('[data-arriba]'), dn: g.querySelector('[data-abajo]'), fe: g.querySelector('[data-feliz]'), du: g.querySelector('[data-duerme]'), co: g.querySelector('[data-cor]') })), ce: [...raiz.querySelectorAll('[data-ceja]')], boca: raiz.querySelector('[data-boca]'), bc: raiz.querySelector('[data-bc]'), bf: raiz.querySelector('[data-bf]'), bl: raiz.querySelector('[data-bl]'), len: raiz.querySelector('[data-len]'), tg: raiz.querySelector('[data-tg]'), tc: raiz.querySelector('[data-tc]'), tr: raiz.querySelector('[data-tr]'), tl: raiz.querySelector('[data-tl]'), td: raiz.querySelector('[data-td]') };
        q.o.forEach((o, i) => {
            const H = OJO[i].ry, l = i ? p.pr : p.pl, feliz = a.feliz || (a.guino && i === 0), cor = a.ojos === 'corazon', ab = !feliz && !a.duerme && !cor;
            ver(o.ab, ab); ver(o.up.parentNode, ab); ver(o.fe, feliz); ver(o.du, a.duerme); ver(o.co, cor); if (cor) T(o.co, `scale(${1.32 + .12 * (p.lat || 0)})`);
            if (!ab) return;
            T(o.iris, `translate(${p.gx + (i ? 3 : -3) * -1} ${p.gy}) scale(${p.pu})`);
            const giro = (i ? -1 : 1) * p.pa; T(o.up, `rotate(${giro}) translate(0 ${60 - H + 2 * H * l * 1.02 - (l < .01 ? 26 : 0) + 3})`); T(o.dn, `translate(0 ${H - 60 - 2 * H * p.pi})`);
        });
        T(q.ce[0], `translate(660 ${334 + p.bl}) rotate(${p.al})`); T(q.ce[1], `translate(832 ${194 + p.br}) rotate(${p.ar})`);
        const w = p.mw, c = p.mc, o = max(0, p.mo), arriba = `M${-w} ${-c * .4}Q0 ${c * 1.3} ${w} ${-c * .4}`;
        T(q.boca, `translate(884 ${500 + (o < 12 ? 14 : 0)}) rotate(${-16 + p.mr})`); const cerr = `${arriba}Q${w * .86} ${c * .5 + o} 0 ${c * .5 + o}Q${-w * .86} ${c * .5 + o} ${-w} ${-c * .4}Z`;
        q.bl.setAttribute('d', o > 6 ? cerr : arriba); q.bf.setAttribute('d', o > 6 ? cerr : 'M0 0'); q.bc.setAttribute('d', o > 6 ? cerr : 'M0 0'); q.len.setAttribute('cy', c * .5 + o + 6); q.len.setAttribute('rx', w * .72);
        // El objeto pasa por delante de la cara, salvo donde lo tapa el labio de arriba.
        const x = p.trae; ver(q.tg, !!x); if (!x) return;
        if (q.que !== x.que) { q.que = x.que; q.tr.innerHTML = TRAE[x.que]; }
        T(q.tr, `translate(0 ${520 * x.cae * x.cae}) rotate(${-70 * x.cae}) scale(${x.esc})`); q.tr.style.opacity = 1 - max(0, x.cae - .6) * 2.5;
        q.tc.setAttribute('d', x.cae ? 'M-900-900H900V1500H-900Z' : `M-900-900H${-w}V${-c * .4}Q0 ${c * 1.3} ${w} ${-c * .4}V-900H900V1500H-900Z`);
        ver(q.tl, !x.cae); ver(q.td, !x.cae); q.tl.setAttribute('d', arriba);
        const y = c * .5; q.td.setAttribute('d', `M${-w * .55} ${y * .72}l11 27l12-23M${w * .55} ${y * .72}l-11 27l-12-23`);
    } };
}

const SIMB = {
    puntos: (t) => [0, 1, 2].map((i) => `<circle cx="${i * 62}" cy="${-14 * max(0, sin(t * 5 - i * .9))}" r="20" fill="${M}"/>`).join(''),
    duda: (t) => `<text font-size="230" fill="#D91B1D" transform="rotate(${8 * sin(t * 4)})">?</text>`,
    susto: () => '<text font-size="230" fill="#D91B1D" transform="rotate(10)">!</text>',
    grr: (t) => `<text font-size="150" fill="#D91B1D" transform="translate(${6 * sin(t * 46)} 0) rotate(8)">¡GRR!</text>`,
    zzz: (t) => [0, 1, 2].map((i) => { const u = (t * .45 + i / 3) % 1; return `<text font-size="${70 + 80 * u}" x="${20 + 110 * u}" y="${40 - 200 * u}" opacity="${sin(u * PI)}" fill="${M}">Z</text>`; }).join(''),
    corazones: (t) => [0, 1, 2].map((i) => { const u = (t * .6 + i / 3) % 1; return `<path d="${COR}" fill="#E3201F" opacity="${sin(u * PI)}" transform="translate(${i * 70 - 30 + 18 * sin(u * 7)} ${70 - 230 * u}) scale(${.5 + .4 * u})"/>`; }).join(''),
};

const QUIETO = window.matchMedia?.('(prefers-reduced-motion: reduce)');

class India extends HTMLElement {
    static get observedAttributes() { return ['animo']; }
    connectedCallback() {
        if (!this.firstChild) {
            const im = (n) => `<image href="./img/ip-${n}.webp" width="1200" height="1200"/>`, solo = this.hasAttribute('solo'); this.c = cara();
            this.innerHTML = `<svg viewBox="${solo ? '370 40 790 660' : '0 0 1200 1200'}" role="img" aria-label="India">${solo ? '' : `<g data-k>${im('cola')}</g><g data-p>${im('pata')}</g>${im('cuerpo')}`}<g data-h><g data-i>${im('oi')}</g><g data-d>${im('od')}</g>${this.c.html}</g><g data-s font-family="'Bebas Neue',sans-serif"></g></svg>`;
            const q = (s) => this.querySelector(`[data-${s}]`); this.q = { k: q('k'), p: q('p'), h: q('h'), i: q('i'), d: q('d'), s: q('s') };
        }
        this.vivo = true; this.fija(this.getAttribute('animo')); this.p = { ...BASE, ...this.a }; this.sig = 1 + random() * 2; this.mira = [0, 0]; this.t = random() * 9; this.ult = 0;
        const paso = (n) => { if (!this.vivo) return; const dt = min(.05, (n - (this.ult || n)) / 1000); this.ult = n; this.t += dt; if (this.offsetParent !== null || this.closest('.jaime-fab')) this.dibuja(dt); requestAnimationFrame(paso); };
        this.dibuja(0); requestAnimationFrame(paso);
    }
    disconnectedCallback() { this.vivo = false; }
    attributeChangedCallback(_n, _a, v) { if (this.vivo) { const antes = this.a?.lleva; this.fija(v); if (antes && antes !== this.a.lleva && !QUIETO?.matches) this.suelta = { que: antes, t: this.t }; this.golpe = 1; } }
    fija(v) { this.n = nombre(v); this.a = ANIMOS[this.n]; this.desde = this.t || 0; }
    dibuja(dt) {
        const { a, p, t, n, q } = this, k = 1 - exp(-dt * 11), u = t - this.desde; for (const c in BASE) p[c] += ((a[c] ?? BASE[c]) - p[c]) * k;
        this.golpe = max(0, (this.golpe || 0) - dt * 3.2);
        const v = { ...p, lat: sin(t * 9) }, g = this.golpe;
        // Vida propia: parpadea, mira alrededor y mueve las orejas sola.
        if (t > this.sig) { this.sig = t + 1.8 + random() * 2.6; this.parp = t; this.mira = random() < .45 ? [random() * 26 - 13, random() * 14 - 7] : [0, 0]; this.oreja = random() < .5 ? t : 0; }
        const pq = lim(1 - Math.abs(t - (this.parp || -9) - .09) / .09); v.pl = max(v.pl, pq); v.pr = max(v.pr, pq);
        if (n === 'contenta' || n === 'escucha' || n === 'habla') { v.gx += this.mira[0]; v.gy += this.mira[1]; }
        const or = t - (this.oreja || -9); if (or < .5) { v.oi += 16 * sin(or * 25) * (1 - or * 2); v.od -= 12 * sin(or * 25) * (1 - or * 2); }
        v.cab += 1.6 * sin(t * 1.5); v.cy += 3 * sin(t * 2.1);
        if (n === 'habla') { const s = .5 + .5 * sin(t * 17) * cos(t * 6.3 + 1); v.mo = 10 + 70 * s; v.mw += 14 * sin(t * 9); v.cab += 4 * sin(t * 4.2); v.bl -= 12 * max(0, sin(t * 3.1)); v.br -= 12 * max(0, sin(t * 3.1)); v.pt = -20 * max(0, sin(t * 2.6)); }
        if (n === 'escucha') { v.cab += 5 * sin(t * 1.3); v.oi += 7 * sin(t * 2.4); }
        if (n === 'piensa') { v.gx += 16 * sin(t * 1.2); v.mr += 8 * sin(t * 1.2); v.pt += 5 * sin(t * 7); v.cab += 3 * sin(t * 1.2); }
        if (n === 'duda') { v.gx += u % 2.6 > 1.3 ? 44 : 0; v.cab += u % 2.6 > 1.3 ? -6 : 0; }
        if (n === 'risa') { const s = Math.abs(sin(t * 9)); v.cy -= 16 * s; v.mo -= 24 * s; v.oi += 18 * s; v.od -= 14 * s; }
        if (n === 'encantada') { v.cab += 6 * sin(t * 3); v.pt = -22 * max(0, sin(t * 6)); }
        if (n === 'contenta') { const s = u % 5.2; if (s > 2.4 && s < 4) { v.pt = -16 - 16 * sin((s - 2.4) * 15); v.cab -= 5; } }
        if (n === 'enfadada') { v.cab += 1.8 * sin(t * 40); v.pt = u % 1.5 < .5 ? -16 * Math.abs(sin(u % 1.5 * 12.6)) : 0; }
        if (n === 'sorprendida') v.cy -= 22 * exp(-u * 5) * Math.abs(cos(u * 14));
        if (n === 'dormida') v.cy += 7 * sin(t * 1.7);
        // Al traer algo, lo sacude una vez y se queda quieta; al soltarlo, se le cae.
        if (a.lleva) { const s = QUIETO?.matches ? 1 : min(1, u / 1.1); v.trae = { que: a.lleva, cae: 0, esc: s < 1 ? min(1, .4 + s * 4) : 1 }; if (s < 1) v.cab += 13 * sin(s * PI * 6) * (1 - s); }
        else if (this.suelta) { const c = (t - this.suelta.t) / .55; if (c < 1) v.trae = { que: this.suelta.que, cae: max(.001, c), esc: 1 }; else this.suelta = null; }
        v.cy -= 20 * sin(g * PI); v.oi += 26 * sin(g * PI); v.od -= 18 * sin(g * PI);
        const T = (e, s) => e?.setAttribute('transform', s);
        T(q.k, `rotate(${v.co * sin(t * v.cv) + v.co * .6} 282 1116)`); T(q.p, `rotate(${v.pt} 888 888)`); T(q.h, `translate(0 ${v.cy}) rotate(${v.cab} 820 590)`); T(q.i, `rotate(${v.oi} 588 296)`); T(q.d, `rotate(${v.od} 876 200)`);
        this.c.pon(q.h, v, a); const s = SIMB[a.simbolo], solo = this.hasAttribute('solo'); q.s.innerHTML = s && u > .15 ? s(u) : ''; if (s) T(q.s, solo ? 'translate(400 190) scale(.8)' : a.simbolo === 'grr' ? 'translate(250 190)' : 'translate(330 200)');
    }
}
customElements.define('pdli-india', India);
