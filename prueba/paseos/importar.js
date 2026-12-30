// Traer una ruta hecha con otra app. Entra por el mismo formulario que "Trazar".
// Se recortan 200 m al principio y al final para que no se
// vea dónde vive quien la comparte.
const IMP_CORTE = 200, IMP_MAX = 80;
// Quita lo que queda a menos de 200 m de la salida y de la llegada. null si no queda nada que enseñar.
function recorta(p) {
    const m = (a, b) => getDistance(a.lat, a.lng, b.lat, b.lng) * 1000, ac = [0]; for (let i = 1; i < p.length; i++) ac.push(ac[i - 1] + m(p[i - 1], p[i])); const tot = ac[ac.length - 1], casa = [p[0], p[p.length - 1]];
    // Entre el primer y el último punto que ya quedan lejos de la salida y la llegada.
    const lejos = (i) => ac[i] >= IMP_CORTE && tot - ac[i] >= IMP_CORTE && casa.every((c) => m(c, p[i]) >= IMP_CORTE), v = p.filter((_q, i) => lejos(i));
    return tot < IMP_CORTE * 3 || v.length < 2 ? null : v;
}
// Las trazadas a mano tienen pocos puntos y muy separados: antes de recortar se rellenan cada 20 m.
function recortaTrazado(p) {
    const d = [p[0]];
    for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], n = Math.max(1, Math.ceil(getDistance(a.lat, a.lng, b.lat, b.lng) * 50)); for (let k = 1; k <= n; k++) d.push({ lat: a.lat + (b.lat - a.lat) * k / n, lng: a.lng + (b.lng - a.lng) * k / n }); }
    const v = recorta(d); if (!v) return null;
    const paso = Math.ceil(v.length / IMP_MAX);
    return v.filter((_q, i) => i % paso === 0 || i === v.length - 1).map((q) => ({ lat: +q.lat.toFixed(5), lng: +q.lng.toFixed(5) }));
}
function leeRecorrido(txt) {
    const x = new DOMParser().parseFromString(txt, 'application/xml'); if (x.querySelector('parsererror')) return null;
    let n = [...x.getElementsByTagNameNS('*', 'trkpt')]; if (!n.length) n = [...x.getElementsByTagNameNS('*', 'rtept')];
    const p = n.map((e) => ({ lat: parseFloat(e.getAttribute('lat')), lng: parseFloat(e.getAttribute('lon')) })).filter((q) => Number.isFinite(q.lat) && Number.isFinite(q.lng)); if (p.length < 2) return null;
    const v = recorta(p); if (!v) return { corto: true };
    const paso = Math.ceil(v.length / IMP_MAX), de = (t) => [...x.getElementsByTagNameNS('*', t)].map((e) => [...e.children].find((c) => c.localName === 'name')?.textContent.trim()).find(Boolean);
    return { p: v.filter((_q, i) => i % paso === 0 || i === v.length - 1).map((q) => ({ lat: +q.lat.toFixed(5), lng: +q.lng.toFixed(5) })), nombre: (de('trk') || de('rte') || de('metadata') || '').slice(0, 60) };
}
function abrirImportar() { document.getElementById('impError').textContent = ''; document.getElementById('importModal').classList.add('open'); }
function cerrarImportar() { document.getElementById('importModal').classList.remove('open'); }
async function importarArchivo(ev) {
    const f = ev.target.files[0], er = document.getElementById('impError'); ev.target.value = ''; er.textContent = ''; if (!f) return;
    if (f.size > 15e6) { er.textContent = 'Ese archivo pesa demasiado para ser una ruta.'; return; }
    const r = leeRecorrido(await f.text());
    if (!r) { er.textContent = 'Ese archivo no trae un recorrido. Busca el que termina en .gpx.'; return; }
    if (r.corto) { er.textContent = 'La ruta es muy corta para compartirla sin enseñar de dónde salís.'; return; }
    cerrarImportar(); closeRutaModal(); window.rutaRecortada = true;
    traceWaypoints = r.p; selectedLat = r.p[0].lat; selectedLng = r.p[0].lng;
    const ll = r.p.map((w) => [w.lat, w.lng]), ic = (c, t) => L.divIcon({ html: `<div class="${c}">${t}</div>`, iconSize: [22, 22], iconAnchor: [11, 11], className: '' });
    tracePolyline = L.polyline(ll, { color: '#2980b9', weight: 4, opacity: 0.8 }).addTo(window.map); traceMarkers = [L.marker(ll[0], { icon: ic('wp-start', 'A') }).addTo(window.map), L.marker(ll[ll.length - 1], { icon: ic('wp-end', 'B') }).addTo(window.map)]; window.map.fitBounds(ll, { padding: [24, 24] });
    const km = calcWaypointsDistance(r.p), s = document.getElementById('ruta-distancia'); s.value = km < 2 ? 'Corta (< 2 km)' : km <= 5 ? 'Media (2-5 km)' : 'Larga (> 5 km)';
    document.getElementById('ruta-nombre').value = r.nombre; document.getElementById('rutaModal').classList.add('open'); showToast('Ruta traída. Quitamos el principio y el final para no mostrar dónde vivís.', 'success');
}
