// De dónde salen y a dónde van los datos de Paseos. La app (js/paseos.js) es la que habla con la base,
// con la sesión de cada persona; aquí solo se ordenan para pintarlos.
(() => {
    const P = parent.PdliPaseos; if (!P) return;
    let cuando = 0, enCurso = null, rutasFoto = {};
    const PS = window.PS = {
        yo: null, avisos: [], rutas: [],
        aviso: (id) => PS.avisos.find((a) => a.id === id),
        // Los avisos que da la base en español se enseñan tal cual; el resto, con el texto de la pantalla.
        error: (e, texto) => e?.visible ? e.message : navigator.onLine === false ? 'No hay conexión. Inténtalo de nuevo.' : texto,
        fallo: (e) => `<p style="color:var(--rojo-t);font-size:14px;padding:8px 0">${escapeHtml(PS.error(e, 'No hemos podido cargarlo. Revisa tu conexión y vuelve a entrar.'))}</p>`,
        async cargar() {
            if (enCurso) return enCurso;
            if (PS.yo && Date.now() - cuando < 15000) return PS;
            enCurso = (async () => {
                const d = await P.datos();
                rutasFoto = {}; const u = (f) => { const x = d.fotos?.[f] || (f.startsWith('fotos/') ? f : ''); if (x) rutasFoto[x] = f; return x; };
                PS.yo = d.yo; PS.rutas = d.rutas || [];
                PS.avisos = (d.avisos || []).map((a) => { const fotos = (a.fotos || []).map(u).filter(Boolean); return { ...a, fotos, foto: fotos[0] || null }; });
                cuando = Date.now(); return PS;
            })();
            try { return await enCurso; } finally { enCurso = null; }
        },
        subirFoto: (blob) => P.subirFoto(blob),
        avisar: (x) => hecho(P.avisar(x)),
        editar: (id, x) => hecho(P.editar(id, { ...x, fotos: x.fotos.map((f) => rutasFoto[f] || f) })),
        estado: (id, estado) => hecho(P.estado(id, estado)),
        votar: (id, sigue) => hecho(P.votar(id, sigue)),
        guardarRuta: (x) => hecho(P.guardarRuta(x)),
        quitarRuta: (id) => hecho(P.quitarRuta(id)),
        equipo: (que, id, accion) => hecho(P.equipo(que, id, accion)),
        firmar: async (visible) => { await hecho(P.firmar(visible)); PS.yo.visible = visible; },
        // Municipio por el contorno que ya trae la app: el punto no se manda a ningún servicio de fuera.
        municipio(la, lo) {
            const dentro = (r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][0] > la) !== (r[j][0] > la) && lo < (r[j][1] - r[i][1]) * (la - r[i][0]) / (r[j][0] - r[i][0]) + r[i][1]) c = !c; return c; };
            return window.MALLORCA.find(([, rs]) => rs.some(dentro))?.[0] || 'Mallorca';
        },
        capa(tipo) {
            const ign = (s, capa, f, x) => L.tileLayer(`https://www.ign.es/wmts/${s}?service=WMTS&request=GetTile&version=1.0.0&format=image/${f}&layer=${capa}&style=default&tilematrixset=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}`, { maxZoom: 19, attribution: 'Mapa: IGN España, CC BY 4.0 scne.es', ...x });
            const c = tipo === 'street' ? ign('ign-base', 'IGNBaseTodo', 'jpeg', { className: 'capa-calle' })
                : L.layerGroup([ign('pnoa-ma', 'OI.OrthoimageCoverage', 'jpeg'), ign('ign-base', 'IGNBaseOrto', 'png')]);
            // Si no llega ninguna imagen, se dibuja el contorno. «load» cubre los mapas bajos, que piden menos de cuatro.
            const vigila = (t) => { let ok = 0, mal = 0, hecho = false; const mira = () => { if (!hecho && mal && !ok) { hecho = true; contorno(); } }; t.on('tileload', () => { ok++; }); t.on('tileerror', () => { if (++mal === 4) mira(); }); t.on('load', mira); };
            if (tipo === 'street') vigila(c); else vigila(c.getLayers()[0]);
            return c;
        },
    };
    // También si falla: puede ser porque lo que se ve aquí ya cambió.
    const hecho = async (p) => { try { return await p; } finally { cuando = 0; } };
    // Si el mapa no llega (sin cobertura o el servicio caído), queda el dibujo de la isla para orientarse.
    let puesto = false;
    function contorno() {
        if (puesto || !window.map) return; puesto = true;
        const p = window.map.createPane('contorno'); p.style.zIndex = 150; const r = L.svg({ pane: 'contorno' });
        window.MALLORCA.forEach(([, rs]) => L.polygon(rs, { pane: 'contorno', renderer: r, interactive: false, weight: 1, color: '#8A867E', fillColor: '#8A867E', fillOpacity: .18 }).addTo(window.map));
        showToast('El mapa tarda en cargar. Los avisos y las rutas sí están al día.', 'error');
    }
    // Preguntas de confirmación dentro de la página.
    window.pregunta = (t) => new Promise((k) => {
        const antes = document.activeElement, d = document.createElement('div'); d.className = 'modal open pregunta'; d.style.setProperty('z-index', '10050', 'important');
        d.innerHTML = '<div class="modal-box" role="alertdialog" aria-modal="true"><p style="white-space:pre-line;line-height:1.5;margin-bottom:18px"></p><div style="display:flex;gap:10px"><button class="btn-cancel" style="flex:1">CANCELAR</button><button class="btn-submit" style="flex:1">ACEPTAR</button></div></div>';
        d.querySelector('p').textContent = t;
        d.onclick = (e) => { const b = e.target.closest('button'); if (b || e.target === d) { d.remove(); antes?.focus?.(); k(!!b?.classList.contains('btn-submit')); } };
        document.body.append(d); d.querySelector('.btn-submit').focus();
    });
})();
