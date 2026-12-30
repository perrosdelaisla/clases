// Vídeos de YouTube de los ejercicios: al girar el móvil se ven en horizontal y a
// pantalla completa; al ponerlo derecho vuelven a su sitio (Charly, 30/12/2026).
// La app instalada está fijada en vertical (manifest) y así sigue: aquí se gira solo
// el vídeo. No se mueve ni se recarga: su marco pasa a la capa superior con popover.
//   · Si la pantalla sí gira (navegador, iPhone), llena la pantalla sin más.
//   · Si no gira (app instalada en Android), se mira el sensor y se gira el marco.
// Solo con un vídeo que hayan tocado. Los Shorts son verticales: se quedan como están.
(() => {
    const ORIGEN = 'https://www.youtube-nocookie.com', SEL = `iframe[src^="${ORIGEN}/embed/"]`;
    const mq = matchMedia('(orientation: landscape) and (max-height: 560px)');
    let video = null, marco = null, lado = 0, desde = 0, cand = 0, oye = false, cerrado = false;
    const s = document.createElement('style');
    s.textContent = `.gy{ position:fixed !important; inset:0 !important; box-sizing:border-box !important; width:100vw !important; height:100vh !important; height:100dvh !important; max-width:none !important; max-height:none !important; aspect-ratio:auto !important; margin:0 !important; padding:0 !important; border:0 !important; border-radius:0 !important; overflow:hidden !important; background:#000 !important; z-index:2147483000 !important; }
.gy--r{ inset:50% auto auto 50% !important; width:100vh !important; width:100dvh !important; height:100vw !important; transform:translate(-50%,-50%) rotate(var(--gy)) !important; }
.gy__x{ display:none; } .gy > .gy__x{ position:absolute; top:4px; right:0; z-index:2; display:grid; place-items:center; width:44px; height:44px; padding:0; border:0; background:none; color:#fff; font:400 26px/1 Inter,sans-serif; text-shadow:0 0 4px #000; cursor:pointer; }`;
    document.head.append(s);
    const vertical = (f) => f.dataset.vertical === '1';
    const sale = () => {
        const m = marco; if (!m) return; marco = null;
        m.classList.remove('gy', 'gy--r'); m.style.removeProperty('--gy'); m.querySelector('.gy__x')?.remove();
        try { m.hidePopover(); } catch (_e) { /* ya no está */ } m.removeAttribute('popover');
    };
    const mira = () => {
        const fs = document.fullscreenElement;
        if (fs) {
            // Ya está a pantalla completa con el botón de YouTube. Si el móvil está girado y la
            // pantalla sigue en vertical, se sale de ella y se gira aquí.
            if (lado && !cerrado && innerHeight > innerWidth && fs === video && !vertical(fs)) document.exitFullscreen().catch(() => {});
            return;
        }
        if (video && !video.isConnected) { sale(); video = null; escucha(false); }
        const gira = mq.matches || lado; if (!gira) cerrado = false;
        if (!video || vertical(video) || !gira || cerrado) { sale(); return; }
        if (marco && marco !== video.parentElement) sale();
        if (!marco) {
            marco = video.parentElement;
            const x = Object.assign(document.createElement('button'), { type: 'button', className: 'gy__x', textContent: '✕' });
            x.setAttribute('aria-label', 'Salir de pantalla completa'); x.onclick = (e) => { e.stopPropagation(); cerrado = true; sale(); };
            marco.append(x); marco.classList.add('gy');
            if (marco.showPopover) { marco.setAttribute('popover', 'manual'); try { marco.showPopover(); } catch (_e) { marco.removeAttribute('popover'); } }
        }
        marco.classList.toggle('gy--r', !mq.matches); marco.style.setProperty('--gy', `${90 * lado}deg`);
    };
    // Sensor: x positivo = borde derecho hacia arriba. Tumbado sobre la mesa no cambia nada.
    const mueve = (e) => {
        const a = e.accelerationIncludingGravity; if (!a || a.x == null || a.y == null) return;
        if (video && !video.isConnected) { mira(); return; }
        const n = Math.abs(a.x) > 7 && Math.abs(a.y) < 5 ? Math.sign(a.x) : Math.abs(a.y) > 6 && Math.abs(a.x) < 5 ? 0 : cand;
        const t = Date.now(); if (n !== cand) { cand = n; desde = t; return; }
        if (n !== lado && t - desde > 450) { lado = n; mira(); }
    };
    function escucha(si) {
        if (si === oye) return; oye = si; lado = cand = 0; desde = Date.now();
        // En iPhone, sin permiso, el sensor no avisa y no hace falta: la pantalla gira sola.
        window[si ? 'addEventListener' : 'removeEventListener']('devicemotion', mueve);
    }
    const tocado = (f) => { if (video !== f) { video = f; cerrado = false; } escucha(true); mira(); };
    // Chrome corta el sensor a la app mientras el foco lo tiene una web de fuera, o sea, después
    // de tocar el vídeo. Se le devuelve el foco a la app; el vídeo sigue sonando igual. Tras otro
    // toque se espera un poco, para no cerrarles los ajustes de YouTube en la cara.
    let vuelta = 0;
    const recupera = (ms) => {
        clearTimeout(vuelta);
        vuelta = setTimeout(() => {
            if (!video?.isConnected || document.fullscreenElement || document.activeElement !== video) return;
            const m = video.parentElement; m.tabIndex = -1; m.style.outline = 'none'; m.focus({ preventScroll: true });
        }, ms);
    };
    const tactil = matchMedia('(pointer: coarse)').matches;
    // Se sabe que lo han tocado porque YouTube avisa de que suena o porque el foco pasa a él.
    document.addEventListener('load', (e) => {
        const f = e.target; if (!f.matches?.(SEL)) return;
        let n = 0; const saluda = () => { if (!f.isConnected || f.dataset.oido || n++ > 8) return; f.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), ORIGEN); setTimeout(saluda, 500); }; saluda();
    }, true);
    window.addEventListener('message', (e) => {
        if (e.origin !== ORIGEN) return;
        const f = [...document.querySelectorAll(SEL)].find((x) => x.contentWindow === e.source); if (!f) return;
        let d; try { d = JSON.parse(e.data); } catch (_e) { return; }
        if (d?.event) f.dataset.oido = '1';
        const est = d?.event === 'onStateChange' ? d.info : d?.info?.playerState;
        if (est === 1) { tocado(f); if (tactil) recupera(300); } else if (est === 0 && f === video) { video = null; escucha(false); mira(); }
    });
    window.addEventListener('blur', () => setTimeout(() => { const f = document.activeElement; if (f?.matches?.(SEL)) { tocado(f); if (tactil) recupera(4000); } }));
    // Con el botón de pantalla completa de YouTube, también en horizontal.
    document.addEventListener('fullscreenchange', () => {
        const f = document.fullscreenElement, o = screen.orientation;
        if (f?.matches?.(SEL)) { video = f; cerrado = false; escucha(true); }
        try { if (f?.matches?.(SEL)) { if (!vertical(f)) o?.lock?.('landscape')?.catch?.(() => {}); } else if (!f) o?.unlock?.(); } catch (_e) { /* no deja: queda como siempre */ }
        mira(); if (!f && video && tactil) recupera(300);
    });
    window.addEventListener('popstate', () => setTimeout(mira));
    const cambia = () => { lado = cand = 0; desde = Date.now(); mira(); };
    if (mq.addEventListener) mq.addEventListener('change', cambia); else mq.addListener(cambia);
})();
