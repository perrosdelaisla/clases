// =====================================================================
// frecuencia.js — Helper compartido entre admin/perro.js y js/app.js.
//
// Encapsula la nueva semántica de frecuencia de ejercicios:
//   · min_semanal: objetivo mínimo de veces por semana.
//   · max_diario:  tope por día.
//
// La fuente de verdad para el chip de progreso es:
//   · total_semana = registros desde el lunes (count_semana), igual que los círculos.
//   · tope_semanal = max_diario * 7  (cuando hay tope diario).
//
// Estado del chip (3 colores + sin):
//   · 'sin'      → no hay ningún target (chip oculto en consumidores).
//   · 'debajo'   (sin color: la semana está en curso) → min_semanal definido y total_semana < min_semanal.
//   · 'en_zona'  🟢 → entre min_semanal y tope_semanal inclusive
//                     (o ≥ min_semanal si no hay max_diario).
//   · 'encima'   🔵 → total_semana > tope_semanal (sólo aplica si hay max_diario).
//
// Notas de borde:
//   · Si min_semanal es null, no hay rojo posible: arranca en verde y
//     pasa a azul si supera el tope_semanal.
//   · Si max_diario es null, no hay azul posible: rojo o verde según
//     min_semanal.
//   · Si ambos son null, devolvemos 'sin' (el chip no se pinta).
//
// =====================================================================

/**
 * Devuelve el estado del chip para un ejercicio asignado.
 * @param {number|null} min_semanal
 * @param {number|null} max_diario
 * @param {number|null} count_semana
 * @returns {'sin'|'debajo'|'en_zona'|'encima'}
 */
export function estadoChipFrecuencia(min_semanal, max_diario, count_semana) {
    const tieneMin = (min_semanal != null && min_semanal > 0);
    const tieneMax = (max_diario != null && max_diario > 0);
    if (!tieneMin && !tieneMax) return 'sin';

    const total = Number(count_semana) || 0;
    const topeSemanal = tieneMax ? (max_diario * 7) : null;

    if (tieneMax && total > topeSemanal) return 'encima';
    if (tieneMin && total < min_semanal) return 'debajo';
    return 'en_zona';
}

/**
 * Mapea el estado a la clase CSS / color del chip.
 */
export const COLOR_CHIP_FRECUENCIA = {
    sin:     'sin',
    debajo:  'sin',
    en_zona: 'verde',
    encima:  'azul',
};

/**
 * Texto que va DEBAJO DEL NOMBRE de un ejercicio en la app cliente.
 * Variantes según qué targets tenga:
 *   · ambos:        "4 veces por semana (máx 2 por día)"
 *   · sólo min:     "4 veces por semana"
 *   · sólo max:     "máx 2 por día"
 *   · ninguno:      ""  (consumidores lo deben omitir)
 *
 * @param {number|null} min_semanal
 * @param {number|null} max_diario
 * @returns {string}
 */
export function textoObjetivoBajoNombre(min_semanal, max_diario) {
    const tieneMin = (min_semanal != null && min_semanal > 0);
    const tieneMax = (max_diario != null && max_diario > 0);
    const veces = `${min_semanal} ${Number(min_semanal) === 1 ? 'vez' : 'veces'} por semana`;
    if (tieneMin && tieneMax) return `${veces} (máx ${max_diario} por día)`;
    if (tieneMin)             return veces;
    if (tieneMax)             return `máx ${max_diario} por día`;
    return '';
}

/**
 * Texto compacto para el chip mismo (lo que se muestra ADENTRO del chip).
 * El chip vive en la card de rutina y muestra cuántos esta semana
 * frente al objetivo / tope. Ejemplos:
 *   · ambos:    "3/4 esta semana"      (verde desde 4, azul si >14, sin color si <4)
 *   · sólo min: "3/4 esta semana"
 *   · sólo max: "5 esta semana"      (verde si ≤14, azul si >14)
 *
 * @param {number|null} min_semanal
 * @param {number|null} max_diario
 * @param {number|null} count_semana
 * @returns {string}
 */
export function textoChipFrecuencia(min_semanal, max_diario, count_semana) {
    const tieneMin = (min_semanal != null && min_semanal > 0);
    const tieneMax = (max_diario != null && max_diario > 0);
    const total = Number(count_semana) || 0;
    if (tieneMin) return `${total}/${min_semanal} esta semana`;
    if (tieneMax) return `${total} esta semana`;
    return '';
}

/**
 * Validación blanda para el admin: si el mínimo semanal supera lo que
 * el cliente podría llegar a hacer respetando el tope diario.
 *
 * Devuelve un string con el warning si aplica, o null si no hay nada
 * que decir. El admin puede ignorarlo (es informativo).
 *
 * @param {number|null} min_semanal
 * @param {number|null} max_diario
 * @returns {string|null}
 */
export function warningMinSupeaTope(min_semanal, max_diario) {
    if (min_semanal == null || max_diario == null) return null;
    if (min_semanal <= 0 || max_diario <= 0) return null;
    if (min_semanal > max_diario * 7) {
        return `Con un máximo de ${max_diario} por día, el cliente no podría llegar al mínimo de ${min_semanal} por semana (tope alcanzable: ${max_diario * 7}).`;
    }
    return null;
}

// ── Cuentas de entrenos (29/12/2026) ─────────────────────────────────
// Un solo sitio para la app y el panel, así los números no se separan.

/** Un "uso" (recurrir a algo porque lo necesitaba) no es un entreno. */
export const esEntreno = (r) => r?.datos_registro?.tipo !== 'uso';

/**
 * Ejercicios que ya tienen un paso siguiente activo: { id → ms en que se
 * asignó ese paso }. Desde ese momento dejan de pedirse.
 */
export function pasosSuperados(asignados) {
    const m = new Map();
    (asignados || []).forEach((a) => {
        if (!a.progresa_de) return;
        const t = new Date(a.asignado_en).getTime();
        if (!m.has(a.progresa_de) || t < m.get(a.progresa_de)) m.set(a.progresa_de, t);
    });
    return m;
}

/** Lunes a las 00:00 de la semana de un momento dado (hora local). */
export function lunesDe(ms = Date.now()) {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
}

// Días de calendario ya terminados desde una fecha hasta hoy (hoy no cuenta).
function diasCompletos(desdeMs, ahoraMs) {
    const a = new Date(desdeMs), b = new Date(ahoraMs);
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
}

/**
 * Cuánto se ha cumplido de lo pedido. Un renglón por ejercicio vigente.
 *   · semana: true → de lunes a domingo, como los círculos: se pide el mínimo
 *     entero de cada ejercicio y cuenta lo hecho desde el lunes.
 *   · Si no, desde `desdeMs`: mínimo semanal × días / 7, desde que se puso el
 *     ejercicio y nunca menos que una semana entera (a uno puesto hoy se le
 *     pedía 1 y con dos entrenos salía 100 %: Charly, 29/12/2026).
 *     `dias` es el largo del periodo; sin él, los días terminados desde
 *     `desdeMs`.
 *   · Los pasos de una progresión son un mismo renglón: cada tramo pide el
 *     mínimo del paso que tocaba y suman los entrenos de todos los pasos.
 *   · Lo que pasa de lo pedido en un ejercicio no tapa lo que falta en otro:
 *     va aparte, en `extra`.
 * @param {Array} asignados { id, nombre, min_semanal, asignado_en, progresa_de, activo }
 *        Los de activo === false solo se usan como pasos anteriores.
 * @param {Array} registros { ejercicio_asignado_id, registrado_en, datos_registro }
 */
export function calcularCumplimiento(asignados, registros, { semana = false, desdeMs, dias, ahoraMs = Date.now(), cuenta = () => true } = {}) {
    const todos = asignados || [];
    const porId = new Map(todos.map((a) => [a.id, a]));
    const activos = todos.filter((a) => a.activo !== false);
    const superados = pasosSuperados(activos);
    const inicio = semana ? lunesDe(ahoraMs) : desdeMs;
    const ventana = dias || diasCompletos(inicio, ahoraMs);
    const usados = new Set(activos.filter((a) => !superados.has(a.id)).map((a) => a.id));

    const filas = activos.filter((a) => !superados.has(a.id) && Number(a.min_semanal) > 0 && cuenta(a)).map((a) => {
        const cadena = [a];
        if (!semana) {
            for (let p = porId.get(a.progresa_de); p && !usados.has(p.id); p = porId.get(p.progresa_de)) {
                usados.add(p.id);
                cadena.push(p);
            }
        }
        const min = Number(a.min_semanal);
        let pedido = min;
        if (!semana) {
            const puesto = new Date(cadena[cadena.length - 1].asignado_en).getTime();
            const total = Number.isFinite(puesto) && puesto > inicio ? Math.min(ventana, diasCompletos(puesto, ahoraMs)) : ventana;
            if (total >= 7) {
                let resto = total, suma = 0;
                cadena.forEach((p, i) => {
                    const d = i === cadena.length - 1 ? resto : Math.min(resto, diasCompletos(new Date(p.asignado_en).getTime(), ahoraMs));
                    suma += (Number(p.min_semanal) || min) * d;
                    resto -= d;
                });
                pedido = Math.max(1, Math.floor(suma / 7));
            }
        }
        const ids = new Set(cadena.map((p) => p.id));
        const hecho = (registros || []).filter((r) => ids.has(r.ejercicio_asignado_id) && esEntreno(r)
            && new Date(r.registrado_en).getTime() >= inicio).length;
        return { id: a.id, nombre: a.nombre || 'Ejercicio', hecho, objetivo: pedido };
    });
    const pedido = filas.reduce((n, f) => n + f.objetivo, 0);
    const hecho = filas.reduce((n, f) => n + Math.min(f.hecho, f.objetivo), 0);
    const extra = filas.reduce((n, f) => n + Math.max(0, f.hecho - f.objetivo), 0);
    // El 100 % solo sale cuando de verdad está todo hecho.
    const pct = !pedido ? null : hecho >= pedido ? 100 : Math.min(99, Math.round((hecho * 100) / pedido));
    return { filas, pedido, hecho, extra, pct };
}
