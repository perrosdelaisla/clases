// Los vídeos se ven en la app, pero no se ofrece descargarlos (Charly, 30/12/2026): fuera esa opción del menú del reproductor,
// del botón derecho y de mantener pulsado. No impide grabar la pantalla ni abrir el archivo a quien sepa su dirección.
(() => {
    const pon = (v) => { if (v.tagName === 'VIDEO' && v.getAttribute('controlslist') !== 'nodownload') v.setAttribute('controlslist', 'nodownload'); };
    document.head.insertAdjacentHTML('beforeend', '<style>video{-webkit-touch-callout:none}</style>');
    document.addEventListener('contextmenu', (e) => { if (e.target.closest?.('video, .vc')) e.preventDefault(); });
    // Estos avisos no suben por la página, pero sí se oyen al bajar: valen para los vídeos que se añadan después.
    ['loadstart', 'loadedmetadata', 'play'].forEach((n) => document.addEventListener(n, (e) => pon(e.target), true));
    addEventListener('DOMContentLoaded', () => document.querySelectorAll('video').forEach(pon));
})();
