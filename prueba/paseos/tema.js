// Paseos vive dentro de la app de clientes: sigue su modo claro u oscuro y cambia con él.
// Abierto suelto no tiene datos, así que lleva a la app.
(() => {
    const H = document.documentElement; let ap = null;
    try { ap = parent !== window && parent.PdliPaseos ? parent.document.getElementById('screen-app') : null; } catch (_e) { ap = null; }
    if (!ap) { location.replace('../'); return; }
    const pon = () => { H.dataset.tema = ap.dataset.theme === 'oscuro' ? 'oscuro' : 'claro'; };
    pon(); new MutationObserver(pon).observe(ap, { attributes: true, attributeFilter: ['data-theme'] });
})();
