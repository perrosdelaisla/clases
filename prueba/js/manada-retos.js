// Los desafíos de ejercicios de la Manada: qué se hace, cómo se gana y cómo se escribe cada resultado (Charly, 27 al 30/12/2026).
// Lo usan la app de las familias y el panel del equipo. Quién gana lo comprueba además la base (manada_reto_regla): si cambia
// una regla, se cambia en los dos sitios. Los ejercicios sin regla escrita no tienen desafío; no se inventa.
export const clave = (cod, com) => (cod === 'ESPACIO_JUEGO' && com === 'suelta' ? 'SUELTA' : cod);
export const reloj = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const plural = (x, uno, varios) => `${x} ${x === 1 ? uno : varios}`;
const largo = (s) => `${Math.floor(s / 60)} minutos${s % 60 ? ` y ${s % 60} segundos` : ''}`;
// Escalera del No informativo, de la que menos suele gustar a la que más.
export const COMIDA = { pienso: ['Pienso', 'el pienso'], chuche: ['Chuche', 'una chuche'], salchicha: ['Salchicha', 'la salchicha'], pate: ['Paté', 'el paté'], jamon: ['Jamón', 'el jamón'] };
// seg: se gana por tiempo. menos: gana el número más bajo. cu: lo que dice la familia al enviar; el equipo lo comprueba. voto: decide la manada.
export const RETOS = {
    PERM_FORMAL: { t: '¿Cuánto aguanta sentado?', q: 'Graba a tu perro sentado, quieto y a gusto.', g: `Gana el que más tiempo aguanta, con un tope de ${largo(600)}.`, seg: 1, tope: 600, f2: '¿Cuánto más aguanta?',
        re: ['Se queda sentado y quieto todo el rato'] },
    AGUANTA_GANA: { t: '¿Cuánto espera la comida?', q: 'Graba a tu perro de pie, mirando la comida en tu mano, desde que dices "espera" hasta que dices "toma".', g: `Gana el que más tiempo espera, con un tope de ${largo(150)}.`, seg: 1, tope: 150, f2: '¿Cuánto más espera?',
        re: ['Está de pie y no va a por la comida hasta el "toma"'] },
    ESPACIO_JUEGO: { t: '¿Cuánto aguanta sin morder?', c: 'Aguanta sin morder hasta que le dices "toma".', q: 'Mueve el juguete delante de la cara de tu perro, y que se vea en el vídeo. Solo puede morderlo cuando le dices "toma".', g: 'Gana el que más tiempo aguanta hasta el "toma".', seg: 1, f2: '¿Cuánto más aguanta?',
        re: ['Se ve el juguete moviéndose delante de la cara del perro', 'Solo muerde cuando le dices "toma"'] },
    SUELTA: { t: '¿Suelta a la primera?', c: 'Con el juguete bien mordido, déjalo quieto y dile "suelta".', q: 'Juega con tu perro hasta que tenga el juguete bien mordido. Haz un poquito de fuerza, para que se vea que no lo suelta. Después deja el juguete quieto y dile "suelta".', g: 'Gana el que necesita menos "suelta".',
        menos: 1, m: (x) => `${x > 2 ? '3 o más' : x} "suelta"`, cu: ['¿Cuántos "suelta" necesitó?', [[1, 'Uno'], [2, 'Dos'], [3, 'Tres o más']]], f2: '¿Con qué "suelta" lo deja?',
        re: ['Tiene el juguete bien mordido: con un poquito de fuerza no lo suelta', 'Lo suelta con el juguete quieto, sin quitárselo'] },
    DEJALO_ESTAR: { t: (c) => `¿Frena ante ${COMIDA[c]?.[1] || 'la comida'}?`, q: (c) => `Con la correa larga y floja, pon ${COMIDA[c]?.[1] || 'la comida'} a unos metros. Cuando vaya hacia allí mirando la comida, dile "no" con calma: tiene que dejar de mirarla, frenar y volver contento contigo.`, g: 'Primer puesto, con un solo "no". Segundo, con dos. Tercero, con tres o cuatro.',
        menos: 1, m: (x) => `${x > 2 ? '3 o 4' : x} "no"`, cu: ['¿Con cuántos "no" frenó?', [[1, 'Con uno'], [2, 'Con dos'], [3, 'Con tres o cuatro']]], f2: '¿Con qué "no" frena?',
        re: ['Va hacia la comida, mirándola', 'Con el "no", deja de mirarla y frena', 'Vuelve contento contigo'], nota: 'Tampoco vale si estaba mirando para otro lado. Si nunca lo ha hecho con esta comida, empieza por una que le guste menos.' },
    OLFATO_DISPERSO: { t: '¿Cuánto tarda en encontrar las cinco?', c: 'Cinco chuches en el salón, en un cuadrado de 3 por 3 metros, y que las busque solo.', q: 'En el salón, con tu perro fuera, coloca cinco chuches en un cuadrado de 3 por 3 metros: una en cada punta y otra en el centro. Abre la puerta y deja que las busque. Graba desde que entra hasta que encuentra la última.', g: 'Gana el que menos tarda en encontrar las cinco.',
        seg: 1, menos: 1, f2: '¿Cuánto tarda?', re: ['Las cinco chuches están bien colocadas: cuatro en las puntas y una en el centro', 'Las encuentra solo, sin que nadie se las señale'] },
    PULSA_SI_SABES: { t: '¿Espera sin equivocarse?', c: 'Dos minutos de espera, con una palabra que no conoce y una indicación que sí.', q: (w) => `Haz una espera de 2 minutos en total, con cuatro indicaciones: "espera"; "${w}", una palabra que no conoce; una que sí conoce, como "sentado"; y "toma", al final. La palabra "${w}" es la misma para todos.`, g: 'Gana el que menos se equivoca. Cada error se marca con un "ah, ah" tranquilo.',
        menos: 1, minimo: 120, m: (x) => (!x ? 'Sin errores' : x > 2 ? '3 o más errores' : plural(x, 'error', 'errores')), cu: ['¿Cuántas veces se equivocó?', [[0, 'Ninguna'], [1, 'Una'], [2, 'Dos'], [3, 'Tres o más']]], f2: '¿Se equivoca?',
        re: ['Se oyen las cuatro indicaciones', 'Responde rápido a la que conoce', 'La espera dura 2 minutos en total'] },
    PROPIOCEPCION_LURING: { t: '¿Pasa sin tocar los palos?', c: 'Dos palos de escoba en el suelo y cinco pasadas, de un lado al otro.', q: 'Pon dos palos de escoba en el suelo. Guía a tu perro con la mano para que pase por encima, de un lado al otro, cinco veces seguidas.', g: 'Gana el que hace más pasadas sin tocar los palos. Si toca uno, esa pasada no cuenta. Da igual lo que tarde.',
        tope: 5, m: (x) => plural(x, 'pasada limpia', 'pasadas limpias'), cu: ['¿Cuántas pasadas hizo sin tocar los palos?', [[5, 'Cinco'], [4, 'Cuatro'], [3, 'Tres'], [2, 'Dos'], [1, 'Una'], [0, 'Ninguna']]], f2: '¿Toca algún palo?',
        re: ['Los palos están en el suelo, sin levantar', 'Hace las cinco pasadas seguidas'] },
    RESOLVER_KONG: { t: '¿Cuál es el mejor juguete casero?', c: 'Haz un juguete casero con comida dentro y graba cómo lo resuelve.', q: 'Haz un juguete casero con comida dentro, como una botella de plástico con agujeros o una caja de cartón sin grapas ni cintas. Graba cómo lo resuelve tu perro, contigo siempre a su lado.', g: 'Gana el más votado. Un voto por persona, y nadie vota el de su casa.',
        voto: 1, m: (x) => plural(x, 'voto', 'votos'), re: ['El juguete es casero y no lleva grapas ni cintas', 'Hay alguien con el perro todo el rato', 'No se come trozos del juguete'] },
    CAMINO_COMIDA: { t: '¿Frena en las cinco bolitas?', c: 'Cinco bolitas en fila. En cada una, "espera" y después "toma".', q: 'Pon cinco bolitas de pienso en fila en el suelo. En cada una, dile "espera" y después "toma". Tiene que responder rápido las dos veces.', g: 'Gana el que hace más bolitas sin lanzarse.',
        tope: 5, m: (x) => plural(x, 'bolita', 'bolitas'), cu: ['¿Cuántas bolitas hizo sin lanzarse?', [[5, 'Cinco'], [4, 'Cuatro'], [3, 'Tres'], [2, 'Dos'], [1, 'Una'], [0, 'Ninguna']]], f2: '¿Cuántas consigue?',
        re: ['Espera en cada bolita, sin que lo sujetes', 'Responde rápido a "espera" y a "toma"'] },
};
export const COMUNES = ['Está contento', 'Está cómodo', 'No lloriquea', 'No da señales de calma'];
const di = (x, com) => (typeof x === 'function' ? x(com) : x);
// El reto con sus textos ya escritos. d: { codigo, com }.
export const reto = (d) => { const r = RETOS[clave(d.codigo, d.com)] || { t: '', q: '', g: '', re: [] }; return { ...r, t: di(r.t, d.com), q: di(r.q, d.com), c: r.c || di(r.q, d.com) }; };
// El número con el que se compara, con su tope: pasarse no suma.
export const valor = (r, v) => { const x = Number(r.voto ? v.votos : r.seg ? v.s : v.n) || 0; return r.tope ? Math.min(x, r.tope) : x; };
export const marca = (r, v) => (r.seg ? reloj(valor(r, v)) : r.m(valor(r, v)));
export const mejor = (r) => (a, b) => (r.menos ? valor(r, a) - valor(r, b) : valor(r, b) - valor(r, a));
// Los puestos según los resultados: el mismo resultado, el mismo puesto. casa(v) dice de qué familia es: primero entra cada una con su mejor vídeo.
// Si sobra sitio en el podio, lo ocupa el siguiente vídeo de una familia que ya está (Charly, 31/12), siempre detrás de las demás familias.
export function puestos(r, l, casa) {
    const vistas = new Set(), g = [], resto = [];
    [...l].sort(mejor(r)).forEach((v) => { const c = casa(v); if (vistas.has(c)) return resto.push(v); vistas.add(c); const u = g[g.length - 1]; if (u && valor(r, u[0]) === valor(r, v)) u.push(v); else g.push([v]); });
    return rellena(r, g, resto);
}
// g: los puestos que ya hay. resto: los vídeos que esperan sitio.
export function rellena(r, g, resto) {
    const n = g.length;
    [...resto].sort(mejor(r)).forEach((v) => { const u = g[g.length - 1]; if (g.length > n && valor(r, u[0]) === valor(r, v)) u.push(v); else if (g.length < 3) g.push([v]); });
    return g;
}
