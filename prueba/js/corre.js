// India con esqueleto: cuatro patas articuladas (cadera, rodilla y pie), cuello,
// cola, orejas y cabeza. La cabeza es la del dibujo elegido (D3); el cuerpo de
// perfil se dibuja aquí con los mismos colores. Todo sale de pose(t).
const M = '#3E2217', MO = '#301A11', N = '#DE8A40', R = '#E3201F';
const { sin, cos, PI, hypot, acos, atan2, min, max } = Math;
const lim = (x, a = 0, b = 1) => min(b, max(a, x));
const E = { l: (x) => x, s: (x) => x * x * (3 - 2 * x), o: (x) => 1 - (1 - x) ** 3, i: (x) => x * x, b: (x) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2 };
// pista: [[t, valor, curva hasta aquí], …]
const pista = (K) => (t) => { if (t <= K[0][0]) return K[0][1]; for (let i = 1; i < K.length; i++) if (t < K[i][0]) { const [a, v] = K[i - 1], [b, w, e = 's'] = K[i]; return v + (w - v) * E[e]((t - a) / (b - a)); } return K[K.length - 1][1]; };
const gira = (x, y, g) => { const a = g * PI / 180; return [x * cos(a) - y * sin(a), x * sin(a) + y * cos(a)]; };
const LARGO = 350, L1 = 158, L2 = 158, ALTO = 292;
// orden: delantera cercana, delantera lejana, trasera cercana, trasera lejana
const ANCLA = [[-18, 48], [52, 44], [-LARGO + 8, 40], [-LARGO + 66, 36]];

import { cara, ANIMOS } from './expresiva.js?v=t1a';
const GESTO = { gx: 5, gy: -5, pu: 1, pl: 0, pr: 0, pa: 0, pi: 0, bl: 0, al: 0, br: 0, ar: 0, mw: 86, mc: 40, mo: 82, mr: 0 };

export function crea(sitio) {
    const rostro = cara();
    const im = (n) => `<image href="./img/ip-${n}.webp" width="1200" height="1200"/>`;
    const pata = (c) => `<g><path fill="none" stroke="${c}" stroke-width="104" stroke-linecap="round" stroke-linejoin="round"/><ellipse rx="70" ry="46" fill="${c}"/></g>`;
    sitio.innerHTML = `<svg class="ic" aria-hidden="true"><g data-mundo><g data-mata fill="#6B7A3A"></g><g data-piso fill="#A31214"></g><ellipse data-sombra cy="8" rx="300" ry="26" fill="#1A1A1A"/><g data-polvo fill="#fff"></g>
        <g data-l>${pata(MO)}${pata(MO)}</g>
        <path data-cola d="M14 34C-60 46-150 6-206-74C-216-92-196-108-178-96C-120-52-60-34 6-36Z" fill="${M}"/>
        <path data-cuello fill="none" stroke="${M}" stroke-width="226" stroke-linecap="round"/>
        <g data-cuerpo><path d="M8-134C110-130 146-62 138 6C130 88 66 132-10 134C-110 128-220 112-330 128C-424 128-478 66-476-8C-472-92-408-128-330-126C-220-120-110-140 8-134Z" fill="${M}"/>
            <g fill="${N}"><path d="M-300-92C-250-112-200-104-150-114C-190-76-250-62-318-58C-318-74-312-86-300-92Z"/><path d="M-446 14C-434-34-396-58-340-60C-384-32-412 0-434 58C-448 48-450 30-446 14Z"/></g>
            <path d="M-88-134C-126-60-126 60-84 130" fill="none" stroke="${R}" stroke-width="50"/><path d="M-108 0C-40 34 60 22 128-52" fill="none" stroke="${R}" stroke-width="50"/></g>
        <g data-c>${pata(M)}${pata(M)}</g>
        <path data-pecho d="M0-46C26-28 38 4 34 48C2 34-22 0-18-44C-12-52-6-50 0-46Z" fill="${N}"/>
        <g data-cabeza><g transform="translate(-820 -590)"><g data-oi>${im('oi')}</g><g data-od>${im('od')}</g>${rostro.html}
</g></g></g></g></svg>`;
    const q = (s) => sitio.querySelector(`[data-${s}]`), svg = sitio.firstElementChild, mundo = q('mundo');
    const P = [...q('c').children, ...q('l').children]; const patas = [P[0], P[2], P[1], P[3]];
    q('polvo').innerHTML = '<circle/>'.repeat(10); const bolas = [...q('polvo').children];
    const mata = q('mata'), piso = q('piso');
    const T = (n, v) => n.setAttribute('transform', v);
    return {
        encuadra(w, h, suelo, escala) { svg.setAttribute('viewBox', `0 0 ${w} ${h}`); T(mundo, `translate(${w / 2} ${suelo}) scale(${escala})`); },
        pon(p) {
            const [rx, ry] = gira(-LARGO, 0, p.g), rad = [p.x + rx, p.y + ry];
            T(q('cuerpo'), `translate(${p.x} ${p.y}) rotate(${p.g})`);
            T(q('cola'), `translate(${rad[0] + gira(-104, -34, p.g)[0]} ${rad[1] + gira(-104, -34, p.g)[1]}) rotate(${p.cola})`);
            const [nx, ny] = gira(p.nx, p.ny, p.g * .35), c = [p.x + nx, p.y + ny], [ax, ay] = gira(16, -22, p.g);
            q('cuello').setAttribute('d', `M${p.x + ax} ${p.y + ay}L${c[0]} ${c[1]}`);
            T(q('pecho'), `translate(${(p.x + c[0]) / 2 + 26} ${(p.y + c[1]) / 2 + 30}) rotate(${p.g * .4 - 6})`);
            T(q('cabeza'), `translate(${c[0]} ${c[1]}) rotate(${p.cab})`); T(q('oi'), `rotate(${p.oi} 588 296)`); T(q('od'), `rotate(${p.od} 876 200)`);
            const a = ANIMOS[p.animo || (p.cierra ? 'risa' : 'contenta')]; rostro.pon(q('cabeza'), { ...GESTO, ...a, ...p.rostro }, a);
            patas.forEach((n, i) => {
                const [hx0, hy0] = gira(...ANCLA[i], p.g), hx = p.x + hx0, hy = p.y + hy0; let [fx, fy] = p.pies[i];
                let d = hypot(fx - hx, fy - hy); const D = L1 + L2 - 2; if (d > D) { fx = hx + (fx - hx) * D / d; fy = hy + (fy - hy) * D / d; d = D; }
                const s = i < 2 ? 1 : -1, a = atan2(fy - hy, fx - hx) + s * acos(lim((L1 * L1 + d * d - L2 * L2) / (2 * L1 * max(d, 1)), -1, 1)), kx = hx + L1 * cos(a), ky = hy + L1 * sin(a);
                n.children[0].setAttribute('d', `M${hx} ${hy}Q${kx} ${ky} ${fx} ${fy - 6}`);
                T(n.children[1], `translate(${fx + 20 * cos(p.pie[i] * PI / 180)} ${fy + 20 * sin(p.pie[i] * PI / 180)}) rotate(${p.pie[i]})`);
            });
            const alto = lim(-(p.y + ALTO) / 900); T(q('sombra'), `translate(${p.x - LARGO / 2 + 30} 0) scale(${1 - alto * .55} 1)`); q('sombra').style.opacity = .2 - alto * .12;
            if (p.avance != null) {
                if (!mata.children.length) { mata.innerHTML = '<path/>'.repeat(9); piso.innerHTML = '<rect height="20" rx="10"/>'.repeat(12); [...mata.children].forEach((n, i) => { const h = [150, 95, 210][i % 3]; n.setAttribute('d', `M-${h} 2C-${h} -${h * .7} -${h * .45} -${h * .75} -${h * .4} -${h * .6}C-${h * .3} -${h * 1.15} ${h * .35} -${h * 1.15} ${h * .4} -${h * .55}C${h * .8} -${h * .7} ${h} -${h * .4} ${h} 2Z`); }); [...piso.children].forEach((n, i) => n.setAttribute('width', [150, 70, 220, 100][i % 4])); }
                const vuelta = (x, L) => ((x % L) + L) % L - L / 2;
                [...mata.children].forEach((n, i) => T(n, `translate(${vuelta(i * 640 + (i % 3) * 130 - p.avance * .62, 5760)} 0)`)); [...piso.children].forEach((n, i) => T(n, `translate(${vuelta(i * 480 - p.avance, 5760)} ${[64, 120, 88, 150][i % 4]})`));
            }
            bolas.forEach((b, i) => { const k = p.polvo?.[i]; if (!k || k[2] <= 0) { b.setAttribute('r', 0); return; } b.setAttribute('cx', k[0]); b.setAttribute('cy', k[1]); b.setAttribute('r', k[2]); b.style.opacity = k[3]; });
        },
    };
}

const mezcla = (A, B, k) => A.map((a, i) => [a[0] + (B[i][0] - a[0]) * k, a[1] + (B[i][1] - a[1]) * k]);
const S = -46; // altura del pie apoyado
// Galope: apoyo hacia atrás, vuelo hacia delante con la pata recogida.
const FASE = [.52, .66, 0, .14];
const galope = (x, y, g, f) => ANCLA.map((h, i) => { const u = (f + FASE[i]) % 1, [hx] = gira(...h, g), c = x + hx; if (u < .42) return [c + 190 - 400 * (u / .42), S]; const v = (u - .42) / .58; return [c - 210 + 400 * E.s(v), S - 140 * sin(v * PI)]; });
const quieta = (x) => ANCLA.map((h, i) => [x + h[0] + (i < 2 ? 12 : -4), S]);
const rel = (x, y, g, L) => L.map(([a, b], i) => { const [hx, hy] = gira(...ANCLA[i], g), [dx, dy] = gira(a, b, g); return [x + hx + dx, y + hy + dy]; });

// ── Presentación: corre, salta, vuela, cae, se sienta y saluda ──
export const DURA = 5.4;
const T0 = .22, X = pista([[T0, -1150], [.62, -40, 'o'], [1.12, 0, 'l'], [1.32, -20], [1.7, 40, 'l'], [2.12, 90, 'l'], [2.42, 130, 'l'], [2.6, 160, 'o'], [2.95, 175]]);
const Y = pista([[1.1, 0], [1.3, 96], [1.4, -40, 'i'], [1.74, -850, 'o'], [1.92, -790], [2.1, -850], [2.4, 0, 'i'], [2.5, 88, 'o'], [2.66, -8], [2.7, 0], [2.94, -62]]);
const G = pista([[1.08, 0], [1.3, 9], [1.42, -30], [1.74, -12], [2.08, -4], [2.36, 22], [2.5, 8], [2.66, 0], [2.98, -40]]);
const CARRERA = .95;
export function presentacion(real) {
    const t = real < 1.1 + CARRERA ? min(real, 1.1) : real - CARRERA, f = (real - T0) / .29;
    const corre = real < 1.14 + CARRERA, x = X(t), aire = t > 1.36 && t < 2.42;
    const g = G(t) + (corre ? 7 * sin(2 * PI * f + .6) : 0), y = -ALTO + Y(t) - (corre ? 34 * max(0, sin(2 * PI * f + 2.2)) : 0);
    let pies = galope(x, y, g, f); const nada = 34 * sin(t * 30);
    const vuela = rel(x, y, g, [[205 + nada * .5, 62 + nada], [232 - nada * .5, 34 - nada], [-218 - nada * .5, 78 - nada], [-190 + nada * .5, 104 + nada]]);
    pies = mezcla(pies, quieta(-20), E.s(lim((t - 1.1) / .12)));
    pies = mezcla(pies, vuela, E.s(lim((t - 1.4) / .14)));
    pies = mezcla(pies, quieta(160), E.s(lim((t - 2.26) / .16)));
    const k = E.s(lim((t - 2.68) / .28)), sx = x + gira(-LARGO, 0, g)[0];
    const saluda = E.s(lim((t - 2.98) / .16)) * (1 - E.s(lim((t - 4.1) / .16)));
    const sent = [[x + 8, S], [x + 84, S], [sx + 158, S], [sx + 214, S]]; pies = mezcla(pies, sent, k);
    if (t > 2.68 && t < 2.96) { pies[2][1] -= 26 * sin(k * PI); pies[0][1] -= 30 * sin(k * PI); }
    const mano = [x + 262 + 34 * sin((t - 3) * 21), y + 20 - 46 * sin((t - 3) * 21 + .5)]; pies[1] = [pies[1][0] + (mano[0] - pies[1][0]) * saluda, pies[1][1] + (mano[1] - pies[1][1]) * saluda];
    const alas = sin(t * 27), cae = E.s(lim((t - 2.4) / .12)), vib = t > 2.4 ? 34 * Math.exp(-(t - 2.4) * 5.5) * cos((t - 2.4) * 19) : 0;
    const oi = corre || t < 1.4 ? 26 + 16 * sin(2 * PI * f + 1) : (36 + 28 * alas) * (1 - cae) + vib, od = corre || t < 1.4 ? -6 + 12 * sin(2 * PI * f) : (-14 - 26 * alas) * (1 - cae) - vib * .6;
    const pie = [0, 1, 2, 3].map((i) => { if (aire) return i < 2 ? g + 4 : g + 62; if (i === 1) return -52 * saluda; if (corre) { const u = (f + FASE[i]) % 1; return u < .42 ? 0 : 46 * sin((u - .42) / .58 * PI); } return 0; });
    const polvo = []; [[1.38, -190, 1], [2.42, 60, 1.25]].forEach(([a, px, m]) => { for (let i = 0; i < 5; i++) { const u = (t - a) / .5, s = i - 2; polvo.push(u > 0 && u < 1 ? [px + s * (70 + 190 * E.o(u)) * m, -20 - 60 * E.o(u) * (1 - Math.abs(s) * .25), 38 * m * (1 - u) + 6, .85 * (1 - u)] : [0, 0, 0, 0]); } });
    const sen = E.s(lim((t - 2.68) / .28));
    const avance = 1750 * min(max(real - T0, 0), 1 + CARRERA) + (real > T0 + 1 + CARRERA ? 620 * E.o(lim((real - T0 - 1 - CARRERA) / 1.25)) : 0);
    return { x, y, g, pies, pie, polvo, avance, oi, od, nx: 118 - 84 * sen, ny: -168 - 40 * sen, cab: 13 + (corre ? 5 * sin(2 * PI * f + 1.4) : 0) + g * (aire ? .45 : 0) - 9 * sen - 9 * E.s(lim((t - 3.0) / .2)) * (1 - E.s(lim((t - 3.75) / .25))), cola: 6 + (sen > .5 ? 26 * sin(t * 24) + 8 : 15 * sin(t * 22)) + g * .5, cierra: (t > 1.6 && t < 2.2) || (t > 3.42 && t < 3.54) };
}
// Las piezas que comparten las carátulas de la manada (caratula.js).
export { E, lim, mezcla, quieta, gira, ANCLA, ALTO, S };
// Celebración en el sitio: saltitos seguidos.
export function celebra(t) {
    const u = (t % .86) / .86, v = lim((u - .26) / .56), a = sin(v * PI), ag = u < .26 ? sin(u / .26 * PI) : u > .82 ? .6 * sin((u - .82) / .18 * PI) : 0, x = 130, g = -14 * sin(v * 2 * PI + .5) * (a > 0 ? 1 : 0), y = -ALTO + 78 * ag - 330 * a;
    const n = 26 * sin(t * 26), k = E.s(lim(a * 2.4));
    const pies = mezcla(quieta(x), rel(x, y, g, [[150 + n, 130 + n], [180 - n, 96 - n], [-140 - n, 130 - n], [-110 + n, 150 + n]]), k);
    return { x, y, g, pies, pie: [10 * k, 10 * k, 50 * k, 50 * k], oi: 18 + 34 * a + 12 * sin(t * 24) * a, od: -8 - 26 * a, nx: 90, ny: -190, cab: 8 + g * .3, cola: 10 + 28 * sin(t * 24), cierra: a > .55 };
}
export function mueve(sitio, pose, { hasta = Infinity, encuadre }) {
    const p = crea(sitio), ajusta = () => encuadre(p, sitio.clientWidth || 1, sitio.clientHeight || 1); ajusta(); addEventListener('resize', ajusta);
    let t0 = null, fin = false; const paso = (n) => { if (fin || !sitio.isConnected) { removeEventListener('resize', ajusta); return; } t0 ??= n; const t = (n - t0) / 1000; p.pon(pose(min(t, hasta))); requestAnimationFrame(paso); };
    p.pon(pose(0)); requestAnimationFrame(paso); return { para: () => { fin = true; }, pon: (t) => { fin = true; p.pon(pose(t)); } };
}
