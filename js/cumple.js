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

// El aviso de India: una vez al año por perro y por fiesta (la marca queda en el móvil).
const sesion = new Set();
const clave = (f) => `pdli_cumple_${f.perroId}_${new Date().getFullYear()}_${f.tipo}`;
const visto = (k) => { try { return localStorage.getItem(k) === '1'; } catch (_e) { return false; } };
document.addEventListener('click', (e) => { if (e.target.closest('#jaime-burbuja__cerrar, #jaime-burbuja__cta')) sesion.clear(); }, true);
function aviso() {
    const f = hoy().find((x) => sesion.has(clave(x)) || !visto(clave(x))); if (!f) return false;
    sesion.add(clave(f)); try { localStorage.setItem(clave(f), '1'); } catch (_e) { /* modo privado */ }
    const texto = f.tipo === 'nac' ? `¡Hoy ${f.perro} cumple ${anios(f.anios)}! Felicidades a toda la casa.`
        : `Hoy hace ${anios(f.anios)} que ${f.perro} llegó a casa. Felicidades: todo lo que habéis construido desde entonces empezó ese día.`;
    A().avisoIndia(texto, '', null);
    return true;
}
// Ficha incompleta (Charly, 25/12): India la pide, como mucho una vez cada 30 días por perro.
// Sin fecha de nacimiento basta la edad aproximada: no todo el mundo la sabe.
const junta = (l) => l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l[0];
function ficha() {
    const s = A()?.state, p = s?.perros.find((x) => x.id === s.perroSeleccionadoId); if (!p) return false;
    const falta = [!p.fecha_nacimiento && !p.edad_aprox_meses && 'su edad o fecha de nacimiento', !p.fecha_adopcion && 'cuándo llegó a casa', !p.peso_kg && 'su peso'].filter(Boolean);
    if (!falta.length) return false;
    const k = `pdli_ficha_${p.id}`; let antes = 0; try { antes = +localStorage.getItem(k) || 0; } catch (_e) { /* modo privado */ }
    if (!sesion.has(k) && Date.now() - antes < 30 * 864e5) return false;
    if (!sesion.has(k)) { sesion.add(k); try { localStorage.setItem(k, Date.now()); } catch (_e) { /* igual */ } }
    const porque = !p.fecha_nacimiento || !p.fecha_adopcion ? ' Con las fechas podremos felicitaros en su día.' : '';
    A().avisoIndia(`A la ficha de ${corto(p)} le falta ${junta(falta)}. ¿La completamos?${porque}`, 'Completar la ficha', () => { A().cierraAviso(); A().editarPerro(); });
    return true;
}
window.PdliCumple = { aviso, ficha };
