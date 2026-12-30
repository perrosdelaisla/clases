// Vídeo a pantalla completa al girar el teléfono; al volver a ponerlo derecho, sigue en su sitio (Charly, 27/12/2026).
// El vídeo no se mueve ni se recarga: pasa a la capa superior con popover, así no se corta.
(() => {
    const mq = matchMedia('(orientation: landscape) and (max-height: 560px)'); let ultimo = null, dentro = null;
    const s = document.createElement('style');
    s.textContent = 'video.gira-ya{ position:fixed !important; inset:0 !important; width:100vw !important; height:100vh !important; height:100dvh !important; max-width:none !important; max-height:none !important; aspect-ratio:auto !important; margin:0 !important; padding:0 !important; border:0 !important; border-radius:0 !important; object-fit:contain !important; background:#000 !important; z-index:2147483000 !important; }';
    document.head.append(s);
    const sale = () => { const v = dentro; if (!v) return; dentro = null; v.classList.remove('gira-ya'); try { v.hidePopover(); } catch (_e) { /* sin popover */ } v.removeAttribute('popover'); };
    const entra = () => {
        const v = ultimo; if (!mq.matches || dentro || !v || !v.isConnected || v.ended || v.muted && v.loop || v.videoWidth <= v.videoHeight) return;
        dentro = v; v.classList.add('gira-ya'); if (v.showPopover) { v.setAttribute('popover', 'manual'); try { v.showPopover(); } catch (_e) { v.removeAttribute('popover'); } }
    };
    const mira = () => { if (mq.matches) entra(); else sale(); };
    document.addEventListener('play', (e) => { if (e.target.tagName === 'VIDEO') { ultimo = e.target; mira(); } }, true);
    document.addEventListener('loadedmetadata', (e) => { if (e.target === ultimo) mira(); }, true);
    document.addEventListener('ended', (e) => { if (e.target === dentro) sale(); }, true);
    if (mq.addEventListener) mq.addEventListener('change', mira); else mq.addListener(mira);
})();
