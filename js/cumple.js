// Cumpleaños y aniversario de llegada a casa (Charly, 27/12).
// Con fecha de nacimiento se celebra el cumple; con fecha de llegada, los años en casa;
// con las dos, cada una en su día. India felicita a la familia.
const A = () => window.PdliApp;
const CAMPOS = [['nac', 'fecha_nacimiento'], ['casa', 'fecha_adopcion']];
export const corto = (p) => (p?.nombre || 'tu perro').split(' ')[0];
export const anios = (n) => `${n} ${n === 1 ? 'año' : 'años'}`;
export const titulo = (f) => f.tipo === 'nac' ? `¡${f.perro} cumple ${anios(f.anios)}!` : `¡${anios(f.anios)} en casa!`;
export const detalle = (f) => f.tipo === 'nac' ? 'Hoy es su cumpleaños' : `Hoy hace ${anios(f.anios)} que ${f.perro} llegó a casa`;
export const diaDeHoy = () => new Date().toLocaleDateString('sv');

// Lo que se celebra HOY para un perro. El 29 de febrero, los años normales, se celebra el 28.
export function fiestas(p, hoy = new Date()) {
    const bisiesto = new Date(hoy.getFullYear(), 1, 29).getMonth() === 1;
    return CAMPOS.flatMap(([tipo, col]) => {
        const [a, m, d] = String(p?.[col] || '').slice(0, 10).split('-').map(Number);
        const dia = m === 2 && d === 29 && !bisiesto ? 28 : d, n = hoy.getFullYear() - a;
        return a && m === hoy.getMonth() + 1 && dia === hoy.getDate() && n >= 1 ? [{ tipo, anios: n, perro: corto(p), perroId: p.id }] : [];
    });
}
export const hoy = () => (A()?.state?.perros || []).flatMap((p) => fiestas(p));

// El aviso de India: una vez al año por perro y por fiesta (la memoria de avisos queda en el móvil).
function aviso() {
    hoy().forEach((f) => A().ofreceAviso({
        id: `cumple_${f.perroId}_${new Date().getFullYear()}_${f.tipo}`, urgente: true, alegre: true, unBoton: true, ctaLabel: '', ctaAccion: null,
        // Al abrirlo, y no antes: la Manada puede tardar unos segundos en contestar.
        prepara: (p) => { if (window.PdliFotos?.listo() && !window.PdliFotos.cumpleCompartido(f)) { p.ctaLabel = 'Compartir en La manada'; p.ctaAccion = () => { A().cierraAviso(); window.PdliFotos.compartirCumple(f); }; } },
        texto: f.tipo === 'nac' ? `¡Hoy ${f.perro} cumple ${anios(f.anios)}! Felicidades a toda la casa.`
            : `Hoy hace ${anios(f.anios)} que ${f.perro} llegó a casa. Felicidades: todo lo que habéis construido desde entonces empezó ese día.`,
    }));
}
// Ficha incompleta (Charly, 25/12): India la pide, como mucho una vez cada 30 días por perro.
// Sin fecha de nacimiento basta la edad aproximada: no todo el mundo la sabe.
const junta = (l) => l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l[0];
function ficha() {
    const s = A()?.state, p = s?.perros.find((x) => x.id === s.perroSeleccionadoId); if (!p) return false;
    const falta = [!p.fecha_nacimiento && !p.edad_aprox_meses && 'su edad o fecha de nacimiento', !p.fecha_adopcion && 'cuándo llegó a casa', !p.peso_kg && 'su peso'].filter(Boolean);
    if (!falta.length) return false;
    const porque = !p.fecha_nacimiento || !p.fecha_adopcion ? ' Con las fechas podremos felicitaros en su día.' : '';
    return A().ofreceAviso({ id: `ficha_${p.id}`, cada: 30, unBoton: true, texto: `A la ficha de ${corto(p)} le falta ${junta(falta)}. ¿La completamos?${porque}`, ctaLabel: 'Completar la ficha', ctaAccion: () => A().editarPerro() });
}
window.PdliCumple = { aviso, ficha };
