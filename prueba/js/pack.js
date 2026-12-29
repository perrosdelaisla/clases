// Plazo del pack en la misma línea de "8 clases · 3 realizadas · 4 por reservar"
// (29/12/2026): una línea pequeña bajo "por reservar". Al tocarla, India cuenta el detalle.
// El plazo NO se calcula aquí: lo da estado_pack_cliente, la misma función de la
// base que usan el bloqueo de reservas, los avisos y el admin.
import { supabase } from './supabase.js?v=t1i';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const App = () => window.PdliApp, larga = (f) => `${Number(f.slice(8))} de ${MESES[f.slice(5, 7) - 1]} de ${f.slice(0, 4)}`, corta = (f) => `${Number(f.slice(8))} ${MESES[f.slice(5, 7) - 1].slice(0, 3)}`;
let turno = 0;
async function pinta(pack) {
    const c = document.getElementById('pk'); if (!c) return; const yo = ++turno;
    const r = document.querySelector('#perro-saldo .is-oliva .t'); if (r) r.textContent = pack.realizadas_del_pack === 1 ? 'Realizada' : 'Realizadas';
    const { data: P } = await supabase.rpc('estado_pack_cliente', { p_cliente_id: App().state.cliente.id }); if (yo !== turno) return;
    // Sin clases por usar, o solo con la seña: no hay plazo que enseñar.
    if (!P?.caduca_en || !(P.restantes > 0)) { c.hidden = true; return; }
    const d = P.dias_restantes, fin = P.caducado && !P.clase_extra; if (P.caducado && P.clase_extra) { c.hidden = true; return; }
    c.hidden = false; c.className = `pk pk--${fin || d <= 10 ? 'rojo' : d <= 30 ? 'oro' : 'oliva'}`;
    c.textContent = fin ? 'plazo terminado' : d > 30 ? `hasta el ${corta(P.caduca_en)}` : d <= 0 ? 'último día' : d === 1 ? 'queda 1 día' : `quedan ${d} días`;
    const n = P.restantes, msg = fin ? `El plazo para usar tus clases terminó el ${larga(P.caduca_en)}. Escríbenos y lo vemos juntos.` : `Te ${n === 1 ? 'queda 1 clase' : `quedan ${n} clases`} y puedes usarlas hasta el ${larga(P.caduca_en)}. Con cada clase, el plazo vuelve a empezar: ${P.meses_validez} meses más.`;
    c.setAttribute('aria-label', msg); c.onclick = () => App().avisoIndia(msg, fin ? 'Escribir al equipo' : 'Reservar clase', () => { App().cierraAviso(); App().irA(fin ? 'mensajes' : 'reservar'); });
}
window.PdliPack = { pinta };
if (App()?.state.cliente) pinta(App().estadoPack());
