// Paseos Seguros dentro de la app de clientes. Los datos llegan por datos.js (que habla con la app);
// aquí no hay claves, ni direcciones de la base, ni usuarios.
// Visibilidad de reportes en la lista (días). Subir/bajar según volumen
// de usuarios activos. Con pocos usuarios → más alto. Con muchos → más bajo.
const DIAS_VISIBILIDAD_REPORTES = 90;
// Procesionaria (Charly, 27/12/2026): dura hasta que empieza la temporada siguiente, no 90 días.
// Para cambiar la fecha basta con tocar esta línea (mes 1 = enero).
const INICIO_TEMPORADA_PROCESIONARIA = {mes:1, dia:1}; // enero a marzo, según el Ayuntamiento de Palma
function previewPhotos(event){
  const files=Array.from(event.target.files||[]);
  const currentTotal=(editMode?existingPhotos.length:0)+selectedPhotos.length;
  const slots=4-currentTotal;
  if(slots<=0){showToast('Máximo 4 fotos','error');return;}
  const toAdd=files.slice(0,slots);
  if(files.length>slots) showToast(`Solo se añaden ${slots} foto${slots>1?'s':''}`,'error');
  selectedPhotos.push(...toAdd);
  renderPhotoPreviews();
  event.target.value='';
}

function renderPhotoPreviews(){
  const list=document.getElementById('previewList');
  const wrap=document.getElementById('previewWrap');
  const counter=document.getElementById('photoCount');
  if(!list||!wrap||!counter) return;
  const totalCount=(editMode?existingPhotos.length:0)+selectedPhotos.length;
  counter.textContent=totalCount;
  if(totalCount===0){wrap.style.display='none';list.innerHTML='';return;}
  wrap.style.display='block';
  list.innerHTML='';
  // Fotos ya subidas (solo en modo edición)
  if(editMode){
    existingPhotos.forEach((url,idx)=>{
      const div=document.createElement('div');
      div.className='preview-thumb';
      div.innerHTML=`<img src="${url}" class="clickable-img" onclick="openImage('${url}')"><button class="remove" onclick="removeExistingPhoto(${idx})" type="button">✕</button>`;
      list.appendChild(div);
    });
  }
  // Fotos nuevas (File objects)
  selectedPhotos.forEach((file,idx)=>{
    const reader=new FileReader();
    reader.onload=function(e){
      const div=document.createElement('div');
      div.className='preview-thumb';
      div.innerHTML=`<img src="${e.target.result}" class="clickable-img" onclick="openImage('${e.target.result}')"><button class="remove" onclick="removePhoto(${idx})" type="button">✕</button>`;
      list.appendChild(div);
    };
    reader.readAsDataURL(file);
  });
}

function removePhoto(idx){
  selectedPhotos.splice(idx,1);
  renderPhotoPreviews();
}

function removeExistingPhoto(idx){
  existingPhotos.splice(idx,1);
  renderPhotoPreviews();
}
function abrirCamara(){const input=document.getElementById('foto');input.setAttribute('capture','environment');input.click();}
function abrirGaleria(){const input=document.getElementById('foto');input.removeAttribute('capture');input.click();}
// TIPO DE PELIGRO
const PELIGRO_ICONS={Procesionaria:'🐛',Garrapatas:'🕷️',Cristales:'🔪',Veneno:'☠️',Otro:'⚠️'};
const PELIGRO_COLORS={Procesionaria:'#D91B1D',Garrapatas:'#8e44ad',Cristales:'#e67e22',Veneno:'#2c3e50',Otro:'#7f8c8d'};
function getPeligroIcon(tipo){return PELIGRO_ICONS[tipo]||'⚠️';}
function getPeligroTablerIcon(tipo){const map={'Procesionaria':'ti-line-dashed','Garrapatas':'ti-bug','Cristales':'ti-triangles','Veneno':'ti-skull','Otro':'ti-alert-triangle'};return map[tipo]||'ti-alert-triangle';}
function getPeligroColor(tipo){return PELIGRO_COLORS[tipo]||'#D91B1D';}
function updateRiesgoOptions(){const tipo=document.getElementById('inp-tipo').value;const otroGroup=document.getElementById('otro-peligro-group');otroGroup.style.display=tipo==='Otro'?'block':'none';}

let selectedPhotos=[]; // Array de File objects para el reporte actual (máx 4)
let editMode=false;
let editingId=null;
let editingOriginalLat=null;
let editingOriginalLng=null;
let existingPhotos=[]; // URLs de fotos ya subidas que se mantienen al editar
// PERFIL
function getProfile(){return PS.yo;}

document.addEventListener('DOMContentLoaded',()=>{
  document.body.classList.add('tab-inicio');
  loadInicio();
  setTimeout(cargarClimaInicio,800);
  setTimeout(renderAlertaHero,50);
  setTimeout(renderAlertaMeses,50);

  const im=document.getElementById('imgModal');
  if(im){
    im.addEventListener('click',(e)=>{
      if(e.target.id==='imgModal'||e.target.id==='imgModalWrap') closeImage();
    });
  }
  const imContent=document.getElementById('imgModalContent');
  if(imContent){
    let lastTap=0;
    imContent.addEventListener('click',(e)=>{
      e.stopPropagation();
      const now=Date.now();
      if(now-lastTap<350){imContent.classList.toggle('zoomed');}
      lastTap=now;
    });
  }
  document.addEventListener('keydown',(e)=>{
    if(e.key==='Escape'){
      const im=document.getElementById('imgModal');
      if(im&&im.style.display==='flex') closeImage();
    }
  });
});

function updateProfileBtn(){
  const btn=document.getElementById('headerProfileBtn'),p=getProfile();if(!p) return;
  btn.classList.add('has-profile');
  btn.innerHTML=p.foto?`<img src="${escapeHtml(p.foto)}" alt="">`:escapeHtml(p.nombre.charAt(0).toUpperCase());
}

function openProfile(){
  const p=getProfile();if(!p) return;
  const avatar=document.getElementById('prof-avatar');
  if(p.foto){avatar.innerHTML=`<img src="${escapeHtml(p.foto)}" alt="" class="clickable-img">`;avatar.classList.add('clickable');avatar.onclick=()=>openImage(p.foto);}
  else{avatar.textContent=p.nombre.charAt(0).toUpperCase();avatar.classList.remove('clickable');avatar.onclick=null;}
  document.getElementById('prof-name').textContent=p.nombre;
  document.getElementById('prof-dog').textContent=p.perro;
  const mios=PS.avisos.filter(a=>a.mio);
  document.getElementById('prof-reports').textContent=mios.length;
  document.getElementById('mis-reportes-count').textContent=`(${mios.length})`;
  document.getElementById('prof-confirms').textContent=PS.avisos.filter(a=>a.mi_voto).length;
  document.getElementById('prof-rutas').textContent=PS.rutas.filter(x=>x.mio).length;
  document.getElementById('prof-visible').checked=p.visible;
  pintaFirma();
  document.getElementById('profileModal').classList.add('open');
}
function pintaFirma(){const p=getProfile();document.getElementById('prof-firma').textContent=p.visible?`Los demás ven: ${p.firma}`:'Los demás ven: Una familia de Perros de la Isla';}
async function cambiaFirma(el){
  el.disabled=true;
  try{await PS.firmar(el.checked);pintaFirma();showToast(el.checked?'Tus avisos y rutas llevan tu nombre':'Tus avisos y rutas ya no llevan tu nombre','success');}
  catch(e){el.checked=!el.checked;showToast(PS.error(e,'No hemos podido guardarlo. Inténtalo de nuevo.'),'error');}
  finally{el.disabled=false;}
}

function closeProfile(){document.getElementById('profileModal').classList.remove('open');}

// ===== MIS REPORTES =====
async function openMisReportes(){
  const modal = document.getElementById('misReportesModal');
  const container = document.getElementById('mis-reportes-container');
  modal.classList.add('open');
  container.innerHTML = '<p class="mis-reportes-loading">Cargando...</p>';
  try {
    const data = (await PS.cargar()).avisos.filter(a=>a.mio);
    if(data.length === 0){
      container.innerHTML = '<div class="empty-state"><span class="empty-state-emoji">🌿</span><div class="empty-state-text">Tu zona está tranquila, ¡bien por ti! Cuando veas algo, repórtalo desde el mapa.</div></div>';
      return;
    }
    renderMisReportes(data);
  } catch(e){
    container.innerHTML = '<p class="mis-reportes-loading" style="color:var(--pdli-coral)"><i class="ti ti-alert-circle"></i> Error al cargar tus reportes</p>';
  }
}

function editarDesdeMisReportes(a){
  closeMisReportes();
  closeProfile();
  const navBtns = document.querySelectorAll('.nav button');
  const mapaBtnIdx = TABS.indexOf('mapa');
  if(mapaBtnIdx >= 0 && navBtns[mapaBtnIdx]){
    showTab('mapa', navBtns[mapaBtnIdx]);
  }
  const intentar = () => {
    if(window.map){
      openEditModal(a);
    } else {
      setTimeout(intentar, 100);
    }
  };
  setTimeout(intentar, 200);
}

function renderMisReportes(data){
  const container = document.getElementById('mis-reportes-container');
  container.innerHTML = data.map(a => {
    const archivado = a.status !== 'activo' || !vigente(a);
    const tipo = a.tipo_peligro || 'Procesionaria';
    const tipoIcon = getPeligroTablerIcon(tipo);
    const tipoLabel = tipo === 'Otro' && a.otro_peligro ? a.otro_peligro : tipo;
    const fotoArr = (a.fotos && Array.isArray(a.fotos) && a.fotos.length > 0) ? a.fotos : (a.foto ? [a.foto] : []);
    const thumb = fotoArr.length > 0 ? `<img src="${fotoArr[0]}" class="mis-rep-thumb" onclick="event.stopPropagation();openImage('${fotoArr[0]}')">` : '';
    const accion = archivado
      ? `<button class="btn-reactivar" onclick="reactivarReporte('${a.id}')"><i class="ti ti-refresh"></i> REACTIVAR</button>`
      : `<button class="btn-edit-own" onclick="editarDesdeMisReportes(PS.aviso('${a.id}'))"><i class="ti ti-pencil"></i> EDITAR</button>`;
    const badgeArchivado = archivado ? ' · <span class="mis-rep-badge"><i class="ti ti-archive"></i> ARCHIVADO</span>' : '';
    return `
      <div class="mis-rep-item ${archivado ? 'archivado' : ''}">
        ${thumb}
        <div class="mis-rep-body">
          <div class="mis-rep-tipo"><i class="ti ${tipoIcon}"></i>${escapeHtml(tipoLabel)}</div>
          <div class="mis-rep-ubic">${escapeHtml(a.ubicacion || 'Sin ubicación')}</div>
          <div class="mis-rep-meta"><i class="ti ti-clock"></i>${timeAgo(a.created_at)}${badgeArchivado}</div>
          ${accion}
        </div>
      </div>`;
  }).join('');
}

async function reactivarReporte(id){
  const ok = await pregunta('¿Reactivar este reporte?\n\nVolverá a aparecer en el mapa y la lista para todas las familias.');
  if(!ok) return;
  try {
    await PS.estado(id,'activo');
    showToast('✅ Reporte reactivado','success');
    openMisReportes();
    await loadAvistamientos();
  } catch(e){showToast(PS.error(e,'Error al reactivar'),'error');}
}

function closeMisReportes(){
  document.getElementById('misReportesModal').classList.remove('open');
}

// HELPERS
function escapeHtml(t){if(t===null||t===undefined) return '';return String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');}
function getDistance(lat1,lng1,lat2,lng2){const R=6371,dLat=(lat2-lat1)*Math.PI/180,dLng=(lng2-lng1)*Math.PI/180;const a=Math.sin(dLat/2)**2+Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLng/2)**2;return R*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));}
function timeAgo(d){if(!d) return 'Fecha desconocida';const m=Math.floor((Date.now()-new Date(d).getTime())/60000);if(m<1) return 'Ahora mismo';if(m<60) return `Hace ${m} min`;const h=Math.floor(m/60);if(h<24) return `Hace ${h} h`;const dd=Math.floor(h/24);if(dd<30) return `Hace ${dd} día${dd>1?'s':''}`;const mm=Math.floor(dd/30);return `Hace ${mm} mes${mm>1?'es':''}`;}
function renovada(a){return Math.max(...[a.created_at,a.last_confirmed_at,a.visible_desde].filter(Boolean).map(x=>new Date(x).getTime()));}
function esProcesionaria(a){return (a.tipo_peligro||'Procesionaria')==='Procesionaria';}
// Si faltan menos de 90 días para que empiece la temporada, el aviso ya es de esa temporada y dura hasta la otra:
// así uno de diciembre no desaparece el 1 de enero.
function vence(a){const minimo=renovada(a)+DIAS_VISIBILIDAD_REPORTES*86400000;if(!esProcesionaria(a)) return minimo;const {mes,dia}=INICIO_TEMPORADA_PROCESIONARIA;const y=new Date(minimo).getFullYear();const t=new Date(y,mes-1,dia).getTime();return t>=minimo?t:new Date(y+1,mes-1,dia).getTime();}
function vigente(a){return !a.created_at||vence(a)>Date.now();}
function textoVence(a){const v=new Date(vence(a)),d=Math.ceil((v-Date.now())/86400000);if(d<=14) return `Se retira en ${d} ${d===1?'día':'días'} si nadie la confirma`;if(esProcesionaria(a)) return `Visible hasta ${v.toLocaleDateString('es-ES',{month:'long',year:'numeric'})}`;return `Visible hasta el ${v.toLocaleDateString('es-ES',{day:'numeric',month:'long'})}`;}
// Lo viejo dice su fecha: nadie tiene que tomarlo por un aviso de hoy.
function cuando(a){return isHistorico(a.last_confirmed_at||a.created_at)?`Histórico · ${new Date(a.created_at).toLocaleDateString('es-ES',{day:'numeric',month:'long',year:'numeric'})}`:timeAgo(a.created_at);}
function isHistorico(d){if(!d) return false;return(Date.now()-new Date(d).getTime())/86400000>30;}
function colorForRisk(a){const now=Date.now();if(a.denials&&a.denials>=2) return '#27ae60';if(a.last_confirmed_at){const ch=(now-new Date(a.last_confirmed_at).getTime())/3600000;if(ch<=48) return '#D91B1D';}if(a.created_at){const ah=(now-new Date(a.created_at).getTime())/3600000;if(ah<=48) return '#e67e22';if(ah<=168) return '#f1c40f';}return '#7f8c8d';}
function createRiskIcon(color,faded){const o=faded?0.5:1;return L.divIcon({html:`<div style="background:${color};width:13px;height:13px;border-radius:50%;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.6);opacity:${o}"></div>`,iconSize:[13,13],iconAnchor:[6,6],className:''});}
function createRutaIcon(verificada){return L.divIcon({html:`<div class="ruta-marker ${verificada?'verificada-marker':'pendiente-marker'}">${verificada?'✅':'🐕'}</div>`,iconSize:[28,28],iconAnchor:[14,14],className:''});}

// BUG 4 FIX: toast z-index subido en CSS (6500) y duración 4500ms
function showToast(msg,type){const t=document.getElementById('toast');t.textContent=msg;t.className='toast show '+(type||'success');setTimeout(()=>t.classList.remove('show'),4500);}

function checkHotZone(){const box=document.getElementById('hotZoneBox'),text=document.getElementById('hotZoneText');if(!box||!text) return;box.classList.remove('hotZoneBox--hot','hotZoneBox--warning','hotZoneBox--ok');if(!userLat||!userLng){box.style.display='none';return;}const items=document.querySelectorAll('.avist-item');if(items.length===0){box.style.display='none';return;}if(items.length>=3){box.style.display='flex';box.classList.add('hotZoneBox--hot');text.textContent='Zona caliente: varios reportes cerca';return;}if(items.length>=1){box.style.display='flex';box.classList.add('hotZoneBox--warning');text.textContent='Precaución: hay reportes cercanos';return;}box.style.display='flex';box.classList.add('hotZoneBox--ok');text.textContent='Sin actividad cercana';}
function calcWaypointsDistance(wps){if(!wps||wps.length<2) return null;let total=0;for(let i=1;i<wps.length;i++){total+=getDistance(wps[i-1].lat,wps[i-1].lng,wps[i].lat,wps[i].lng);}return total;}

// VETS
const vets=[{name:"Veterinary Hospital Canis",addr:"C/ Agnès de Pacs 12, Palma",phone:"+34971732100",rating:4.3,reviews:3123,h24:true,zone:"palma",lat:39.5956,lng:2.6529,maps:"https://maps.google.com/?q=39.5956,2.6529"},{name:"AniCura Aragó Hospital Veterinari",addr:"C/ Son Morro 4, Palma",phone:"+34971479354",rating:4.1,reviews:1612,h24:true,zone:"palma",lat:39.5741,lng:2.6872,maps:"https://maps.google.com/?q=39.5741,2.6872"},{name:"Hospital Veterinari Ciutat d'Inca",addr:"C/ dels Pagesos 14, Inca",phone:"+34971505483",rating:4.1,reviews:759,h24:true,zone:"inca",lat:39.7123,lng:2.9122,maps:"https://maps.google.com/?q=39.7123,2.9122"},{name:"MiVet Hospital Veterinario",addr:"Ctra. Palma-Artà km 47, Manacor",phone:"+34971845047",rating:3.9,reviews:331,h24:true,zone:"manacor",lat:39.5723,lng:3.1937,maps:"https://maps.google.com/?q=39.5723,3.1937"},{name:"Veterclinic Son Servera",addr:"Av. de la Constitució 19, Son Servera",phone:"+34971567474",rating:4.6,reviews:484,h24:true,zone:"manacor",lat:39.6183,lng:3.3633,maps:"https://maps.google.com/?q=39.6183,3.3633"}];
function renderVets(list){
  document.getElementById('vet-list').innerHTML=list.map(v=>{
    const statusClass = v.h24 ? '' : ' vet-card-status--alert';
    const statusText  = v.h24 ? 'Abierto 24 horas' : 'Llamar para confirmar urgencia';
    const badge       = v.h24 ? '<div class="vet-card-badge bebas">24H</div>' : '';
    return `<div class="vet-card">
  <div class="vet-card-top">
    <div class="vet-card-icon"><i class="ti ti-stethoscope"></i></div>
    <div class="vet-card-info">
      <div class="vet-card-name">${v.name}</div>
      <div class="vet-card-addr">${v.addr}</div>
    </div>
    ${badge}
  </div>
  <div class="vet-card-meta">
    <div class="vet-card-status${statusClass}"><i class="ti ti-circle-filled"></i><span>${statusText}</span></div>
    <div class="vet-card-rating"><i class="ti ti-star-filled"></i><span><strong>${v.rating}</strong> <span class="vet-card-reviews">(${v.reviews.toLocaleString()})</span></span></div>
  </div>
  <div class="vet-card-actions">
    <a href="tel:${v.phone}" class="vet-action vet-action-primary bebas"><i class="ti ti-phone"></i>LLAMAR</a>
    <button onclick="window.open('${v.maps}')" class="vet-action vet-action-secondary bebas"><i class="ti ti-compass"></i>CÓMO LLEGAR</button>
  </div>
</div>`;
  }).join('');
}
function filterVets(zone,btn){document.querySelectorAll('.filtro').forEach(b=>b.classList.remove('active'));btn.classList.add('active');renderVets(zone==='all'?vets:zone==='24h'?vets.filter(v=>v.h24):vets.filter(v=>v.zone===zone));}
renderVets(vets);

// NAV
function showTab(id,btn){document.querySelectorAll('.section').forEach(s=>s.classList.remove('active'));document.querySelectorAll('.nav button').forEach(b=>b.classList.remove('active'));document.getElementById(id).classList.add('active');btn.classList.add('active');document.body.classList.remove('tab-inicio','tab-info','tab-mapa','tab-vets','tab-adiestramiento');document.body.classList.add('tab-'+id);if(id==='mapa') setTimeout(()=>{initMap();if(window.map) window.map.invalidateSize();},100);if(id==='inicio'&&typeof loadInicio==='function') loadInicio();window.scrollTo({top:0,behavior:'smooth'});}

// MAP MODE TOGGLE
let currentMapMode='avistamientos';
let rutasLayer,avistamientosLayer;
let cachedAvistamientos=[];
function switchMapMode(mode,btn){currentMapMode=mode;document.querySelectorAll('.map-toggle button').forEach(b=>b.classList.remove('active'));btn.classList.add('active');const ac=document.getElementById('avistamientos-content');const rc=document.getElementById('rutas-content');if(mode==='avistamientos'){ac.classList.add('active');rc.classList.remove('active');if(rutasLayer) rutasLayer.clearLayers();loadAvistamientos();}else{rc.classList.add('active');ac.classList.remove('active');if(markersLayer) markersLayer.clearLayers();loadRutas();}if(window.map) window.map.invalidateSize();}

// MAP
let markersLayer,selectedLat=null,selectedLng=null,tempMarker=null,mapInit=false;
let reportMode=false,userLat=null,userLng=null,userMarker=null,isSubmitting=false;

// TRACING STATE
let traceMode=false,traceWaypoints=[],traceMarkers=[],tracePolyline=null;

// Capas de mapa: 2 estados alternables (callejero ↔ satélite). Toggle 🗺️/🛰️
const MAP_LAYERS_ORDER=['street','satellite'];
const MAP_LAYER_NEXT_LABELS={street:'<i class="ti ti-satellite"></i>',satellite:'<i class="ti ti-map-2"></i>'};

function initMap(){
  if(mapInit) return;mapInit=true;
  markersLayer=L.layerGroup();rutasLayer=L.layerGroup();

  // CAMBIO 4 PASO 2: maxZoom:19 en el mapa
  window.map=L.map('map',{zoomControl:false,maxZoom:19}).setView([39.65,2.95],9);
  markersLayer.addTo(window.map);rutasLayer.addTo(window.map);

  // 2 capas del Instituto Geográfico Nacional (CC BY 4.0): callejero y foto aérea con calles y nombres.
  window.streetLayer=PS.capa('street');
  window.satelliteLayer=PS.capa('satellite');

  // Capa inicial: callejero. El botón muestra el icono de la capa siguiente.
  window.currentLayer='street';
  window.streetLayer.addTo(window.map);
  document.getElementById('layerToggleBtn').innerHTML='<i class="ti ti-satellite"></i>';

  window.rIcon=createRiskIcon('#D91B1D');
  const bIcon=L.divIcon({html:'<div style="background:#2980b9;width:13px;height:13px;border-radius:50%;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.6)"></div>',iconSize:[13,13],iconAnchor:[6,6],className:''});

  window.map.on('click',function(e){
    if(traceMode){
      const pt={lat:e.latlng.lat,lng:e.latlng.lng};
      traceWaypoints.push(pt);
      updateTraceUI();
      const idx=traceWaypoints.length;
      let icon;
      if(idx===1){icon=L.divIcon({html:'<div class="wp-start">A</div>',iconSize:[22,22],iconAnchor:[11,11],className:''});}
      else{icon=L.divIcon({html:'<div class="wp-mid"></div>',iconSize:[14,14],iconAnchor:[7,7],className:''});}
      const mk=L.marker([pt.lat,pt.lng],{icon}).addTo(window.map);
      traceMarkers.push(mk);
      if(idx>=3){traceMarkers[idx-2].setIcon(L.divIcon({html:'<div class="wp-mid"></div>',iconSize:[14,14],iconAnchor:[7,7],className:''}));}
      if(idx>=2){traceMarkers[idx-1].setIcon(L.divIcon({html:'<div class="wp-end">B</div>',iconSize:[22,22],iconAnchor:[11,11],className:''}));}
      const latlngs=traceWaypoints.map(w=>[w.lat,w.lng]);
      if(tracePolyline){tracePolyline.setLatLngs(latlngs);}else{tracePolyline=L.polyline(latlngs,{color:'#2980b9',weight:4,opacity:0.8,dashArray:'8,6'}).addTo(window.map);}
      return;
    }
    if(!reportMode && !editMode) return;
    selectedLat=e.latlng.lat;selectedLng=e.latlng.lng;checkHotZone();
    if(tempMarker) window.map.removeLayer(tempMarker);
    const draggable=editMode;
    tempMarker=L.marker([selectedLat,selectedLng],{icon:window.rIcon,draggable}).addTo(window.map);
    if(draggable){
      tempMarker.on('dragend',ev=>{const ll=ev.target.getLatLng();selectedLat=ll.lat;selectedLng=ll.lng;});
    } else {
      tempMarker.bindPopup("📍 Ubicación seleccionada").openPopup();
    }
    // Actualizar input de ubicación con reverse geocoding
    setTimeout(()=>{{const lugar=PS.municipio(selectedLat,selectedLng);document.getElementById('inp-ubicacion').value=lugar+" ("+selectedLat.toFixed(5)+", "+selectedLng.toFixed(5)+")";}},100);
    // Solo en modo reportar, abrir modal (en modo edición ya está abierto)
    if(reportMode && !editMode){
      openModal();
      reportMode=false;
    }
  });

  vets.forEach(v=>{L.marker([v.lat,v.lng],{icon:bIcon}).addTo(window.map).bindPopup(`<div style="font-size:13px">🏥 <b>${v.name}</b><br><small>${v.addr}</small><br><br><a href="tel:${v.phone}" style="display:block;margin-bottom:6px;background:#D91B1D;color:#fff;padding:6px;border-radius:6px;text-align:center;text-decoration:none">📞 Llamar</a><a href="${v.maps}" target="_blank" style="display:block;background:#3498db;color:#fff;padding:6px;border-radius:6px;text-align:center;text-decoration:none">🧭 Cómo llegar</a></div>`);});
  loadAvistamientos();
}

// Alterna entre callejero y satélite (2 capas)
function toggleMapLayer(e){
  if(e){e.stopPropagation();e.preventDefault();}
  const btn=document.getElementById('layerToggleBtn');
  if(window.currentLayer==='street') window.map.removeLayer(window.streetLayer);
  else if(window.currentLayer==='satellite') window.map.removeLayer(window.satelliteLayer);
  const idx=MAP_LAYERS_ORDER.indexOf(window.currentLayer);
  const next=MAP_LAYERS_ORDER[(idx+1)%MAP_LAYERS_ORDER.length];
  window.currentLayer=next;
  if(next==='street') window.streetLayer.addTo(window.map);
  else if(next==='satellite') window.satelliteLayer.addTo(window.map);
  btn.innerHTML=MAP_LAYER_NEXT_LABELS[next];
}

// TRACING FUNCTIONS
function updateTraceUI(){const n=traceWaypoints.length;document.getElementById('traceCount').textContent=n+' punto'+(n!==1?'s':'');document.getElementById('btnTraceUndo').disabled=n===0;document.getElementById('btnTraceDone').disabled=n<2;const hint=document.getElementById('traceHint');if(n===0) hint.innerHTML='<strong>Toca el mapa</strong> para marcar el punto de inicio de tu ruta.';else if(n===1) hint.innerHTML='Punto de inicio marcado. <strong>Toca el mapa</strong> para añadir el siguiente punto.';else hint.innerHTML=`Ruta con <strong>${n} puntos</strong> · ${calcTraceDistance()} · Sigue añadiendo o pulsa <strong>Listo</strong>.`;}
function calcTraceDistance(){if(traceWaypoints.length<2) return '0 m';let total=0;for(let i=1;i<traceWaypoints.length;i++){total+=getDistance(traceWaypoints[i-1].lat,traceWaypoints[i-1].lng,traceWaypoints[i].lat,traceWaypoints[i].lng);}if(total<1) return Math.round(total*1000)+' m';return total.toFixed(1)+' km';}
function traceUndo(){if(traceWaypoints.length===0) return;traceWaypoints.pop();const mk=traceMarkers.pop();if(mk) window.map.removeLayer(mk);if(traceWaypoints.length>=2){tracePolyline.setLatLngs(traceWaypoints.map(w=>[w.lat,w.lng]));traceMarkers[traceMarkers.length-1].setIcon(L.divIcon({html:'<div class="wp-end">B</div>',iconSize:[22,22],iconAnchor:[11,11],className:''}));}else if(traceWaypoints.length===1){if(tracePolyline){window.map.removeLayer(tracePolyline);tracePolyline=null;}traceMarkers[0].setIcon(L.divIcon({html:'<div class="wp-start">A</div>',iconSize:[22,22],iconAnchor:[11,11],className:''}));}else{if(tracePolyline){window.map.removeLayer(tracePolyline);tracePolyline=null;}}updateTraceUI();}
function traceCancel(){traceMarkers.forEach(mk=>window.map.removeLayer(mk));traceMarkers=[];traceWaypoints=[];if(tracePolyline){window.map.removeLayer(tracePolyline);tracePolyline=null;}traceMode=false;document.getElementById('traceToolbar').classList.remove('active');showToast('Trazado cancelado','error');}
function traceDone(){if(traceWaypoints.length<2){showToast('Marca al menos 2 puntos','error');return;}traceMode=false;document.getElementById('traceToolbar').classList.remove('active');selectedLat=traceWaypoints[0].lat;selectedLng=traceWaypoints[0].lng;document.getElementById('rutaModal').classList.add('open');const distKm=calcWaypointsDistance(traceWaypoints);if(distKm!==null){const sel=document.getElementById('ruta-distancia');if(distKm<2) sel.value='Corta (< 2 km)';else if(distKm<=5) sel.value='Media (2-5 km)';else sel.value='Larga (> 5 km)';}setTimeout(()=>{{const lugar=PS.municipio(selectedLat,selectedLng);document.getElementById('ruta-nombre').placeholder=lugar+' — nombre de la ruta';}},100);}

// AVISTAMIENTOS
// CAMBIO A: helpers para navegación bidireccional mapa ↔ tarjeta
let markersById={};

function goToMapMarker(id,lat,lng){
  if(!window.map){showToast('El mapa no está listo','error');return;}
  const mapEl=document.getElementById('map');
  if(!mapEl) return;
  mapEl.scrollIntoView({behavior:'smooth',block:'start'});
  setTimeout(()=>{
    window.map.invalidateSize();
    window.map.setView([parseFloat(lat),parseFloat(lng)],16);
    const mk=markersById[id];
    if(mk){
      try{mk.openPopup();}catch(e){}
      const iconEl=mk._icon;
      if(iconEl){
        iconEl.classList.remove('highlight-pulse');
        void iconEl.offsetWidth;
        iconEl.classList.add('highlight-pulse');
        setTimeout(()=>iconEl.classList.remove('highlight-pulse'),2700);
      }
    }
  },350);
}

function goToCard(id,cardSelector){
  if(window.map) window.map.closePopup();
  const card=document.querySelector(`${cardSelector}[data-id="${id}"]`);
  if(!card){showToast('No se encontró la tarjeta','error');return;}
  card.scrollIntoView({behavior:'smooth',block:'center'});
  card.classList.remove('highlight-pulse');
  void card.offsetWidth;
  card.classList.add('highlight-pulse');
  setTimeout(()=>card.classList.remove('highlight-pulse'),2700);
}

const SKELETON_FEED_HTML='<div class="skeleton-feed"><div class="skeleton-card"><div class="skeleton-icon"></div><div class="skeleton-body"><div class="skeleton-bar skeleton-title"></div><div class="skeleton-bar skeleton-desc"></div></div></div><div class="skeleton-card"><div class="skeleton-icon"></div><div class="skeleton-body"><div class="skeleton-bar skeleton-title"></div><div class="skeleton-bar skeleton-desc"></div></div></div><div class="skeleton-card"><div class="skeleton-icon"></div><div class="skeleton-body"><div class="skeleton-bar skeleton-title"></div><div class="skeleton-bar skeleton-desc"></div></div></div></div>';

async function loadAvistamientos(){
  const _avistEl=document.getElementById('avist-container');
  if(_avistEl) _avistEl.innerHTML=SKELETON_FEED_HTML;
  try{let data=(await PS.cargar()).avisos.filter(a=>a.status==='activo'&&vigente(a));cachedAvistamientos=data;if(userLat&&userLng){data=data.map(a=>({...a,distance:(a.lat&&a.lng)?getDistance(userLat,userLng,parseFloat(a.lat),parseFloat(a.lng)):null}));data.sort((a,b)=>{if(a.distance===null) return 1;if(b.distance===null) return -1;return a.distance-b.distance;});}
  if(currentMapMode==='avistamientos'){
  markersLayer.clearLayers();
  markersById={};
  data.forEach(a=>{
    const lat=parseFloat(a.lat),lng=parseFloat(a.lng);
    if(isNaN(lat)||isNaN(lng)) return;
    const icon=createRiskIcon('#D91B1D',isHistorico(a.last_confirmed_at||a.created_at));
    const tipo=a.tipo_peligro||'Procesionaria';
    const popupHtml=`<div class="popup-clickable" onclick="goToCard('${a.id}','.avist-item')"><div style="font-size:13px"><i class="ti ${getPeligroTablerIcon(tipo)}"></i> <b>${escapeHtml(a.ubicacion||'Sin ubicación')}</b><br><span style="color:#666;font-size:11px">${cuando(a)}</span><br>${escapeHtml(tipo)} · ${escapeHtml(a.riesgo||'')}</div><span class="popup-hint"><i class="ti ti-eye"></i> Ver detalles ↓</span></div>`;
    const mk=L.marker([lat,lng],{icon}).addTo(markersLayer).bindPopup(popupHtml);
    markersById[a.id]=mk;
  });
}
  const container=document.getElementById('avist-container');if(data.length===0){container.innerHTML='<div class="empty-state"><span class="empty-state-emoji"><i class="ti ti-mood-smile"></i></span><div class="empty-state-text">Todo tranquilo por aquí. Te avisaremos si algo cambia.</div></div>';return;}
  container.innerHTML=data.map(a=>{const riesgo=a.riesgo||'Sin especificar';const clase=riesgo.toLowerCase().includes('medio')?'medio':riesgo.toLowerCase().includes('bajo')?'bajo':'alto';const hist=isHistorico(a.last_confirmed_at||a.created_at);const conf=a.confirmations||0;const ya=a.mi_voto;const reporterName=a.autor||'';const tipo=a.tipo_peligro||'Procesionaria';const tipoLabel=tipo==='Otro'&&a.otro_peligro?a.otro_peligro:tipo;return `<div class="avist-item ${hist?'historico':''}" data-id="${a.id}"><div class="avist-icon"><i class="ti ${getPeligroTablerIcon(tipo)}"></i></div><div class="avist-info"><h4 class="clickable-location" onclick="goToMapMarker('${a.id}','${a.lat}','${a.lng}')">${escapeHtml(a.ubicacion||'Ubicación desconocida')}</h4><div style="font-size:11px;font-weight:700;color:${tipo==='Veneno'?'var(--text-primary)':getPeligroColor(tipo)};margin:3px 0;text-transform:uppercase;letter-spacing:.5px"><i class="ti ${getPeligroTablerIcon(tipo)}"></i> ${escapeHtml(tipoLabel)}</div>${(()=>{const arr=(a.fotos&&Array.isArray(a.fotos)&&a.fotos.length>0)?a.fotos:(a.foto?[a.foto]:[]);if(arr.length===0) return '';if(arr.length===1) return `<img src="${arr[0]}" alt="Alerta" onclick="openImage('${arr[0]}')" class="avist-img">`;return `<div class="gallery-scroll">${arr.map(u=>`<img src="${u}" onclick="openImage('${u}')" class="gallery-img">`).join('')}</div><div class="gallery-dots">${arr.length} fotos · desliza →</div>`;})()}<p>${escapeHtml(a.descripcion||'Sin descripción')}</p><div class="avist-meta"><span><i class="ti ti-clock"></i> ${hist?new Date(a.created_at).toLocaleDateString('es-ES',{day:'numeric',month:'long',year:'numeric'}):timeAgo(a.created_at)}</span>${a.edited_at?'<span class="edited-mark">(editado)</span>':''}${a.distance?`<span class="dot-sep">·</span><span><i class="ti ti-map-pin"></i> A ${a.distance.toFixed(1)} km</span>`:''}<span class="dot-sep">·</span><span class="badge ${clase}">${riesgo}</span>${hist?'<span class="badge historico">Histórico</span>':''}</div>${reporterName?`<p class="avist-reporter">${a.autor_foto?`<img src="${escapeHtml(a.autor_foto)}" alt="" onclick="event.stopPropagation();abrirMiniPerfil(${Number(a.autor_n)})" class="clickable-img" style="width:20px;height:20px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:4px">`:''}Reportado por ${escapeHtml(reporterName)}</p>`:''}${conf>0?`<p class="confirm-count"><i class="ti ti-circle-check"></i> ${conf} ${conf>1?'personas confirmaron':'persona confirmó'} ${hist?'esta alerta en su día':'que sigue ahí'}</p>`:''}${a.created_at?`<p class="avist-vence"><i class="ti ti-refresh"></i> ${textoVence(a)}</p>`:''}<div class="confirm-actions"><button class="btn-confirm" onclick="confirmSighting('${a.id}',true)" ${ya?'disabled':''}>${ya==='confirm'?'<i class="ti ti-circle-check"></i>CONFIRMADO':'<i class="ti ti-eye"></i>SIGUE AHÍ'}</button><button class="btn-deny" onclick="confirmSighting('${a.id}',false)" ${ya?'disabled':''}>${ya==='deny'?'<i class="ti ti-x"></i>DESMENTIDO':'<i class="ti ti-circle-x"></i>YA NO ESTÁ'}</button></div>${a.mio?`<button class="btn-edit-own" onclick="openEditModal(PS.aviso('${a.id}'))"><i class="ti ti-pencil"></i>EDITAR MI REPORTE</button>`:''}${botonManada('peligro',a)}${PS.yo.equipo&&!a.mio?`<button class="btn-edit-own" onclick="retirar('aviso','${a.id}')"><i class="ti ti-archive"></i>RETIRAR (EQUIPO)</button>`:''}</div></div>`;}).join('');checkHotZone();}catch(err){console.error("Error:",err);document.getElementById('avist-container').innerHTML=PS.fallo(err);}
}

// RUTAS
let allRutas=[];
async function loadRutas(){try{const d=await PS.cargar();allRutas=d.rutas.filter(x=>x.status==='activo').sort((x,y)=>(y.verificada-x.verificada)||(x.created_at<y.created_at?1:-1));cachedAvistamientos=d.avisos.filter(a=>a.status==='activo'&&vigente(a));renderRutasList(allRutas);renderRutasOnMap(allRutas);}catch(err){console.error('Error rutas:',err);document.getElementById('rutas-container').innerHTML=PS.fallo(err);}}

function getNearbyAlerts(lat,lng,radiusKm,waypoints){if(!lat||!lng) return [];radiusKm=radiusKm||1.5;const recentAlerts=cachedAvistamientos.filter(a=>{if(!a.created_at) return true;return(Date.now()-new Date(a.created_at).getTime())/86400000<=14;});if(waypoints&&waypoints.length>=2){return recentAlerts.filter(a=>{if(!a.lat||!a.lng) return false;const aLat=parseFloat(a.lat),aLng=parseFloat(a.lng);for(const wp of waypoints){if(getDistance(wp.lat,wp.lng,aLat,aLng)<=radiusKm) return true;}return false;});}return recentAlerts.filter(a=>{if(!a.lat||!a.lng) return false;return getDistance(parseFloat(lat),parseFloat(lng),parseFloat(a.lat),parseFloat(a.lng))<=radiusKm;});}

function renderRutasOnMap(rutas){
  rutasLayer.clearLayers();
  markersById={};
  cachedAvistamientos.forEach(a=>{
    const lat=parseFloat(a.lat),lng=parseFloat(a.lng);
    if(isNaN(lat)||isNaN(lng)) return;
    const icon=createRiskIcon('#D91B1D',true);
    const tipo=a.tipo_peligro||'Procesionaria';
    const tipoIcon=getPeligroIcon(tipo);
    const tipoLabel=tipo==='Otro'&&a.otro_peligro?a.otro_peligro:tipo;
    const riesgo=a.riesgo||'';
    const popupHtml=`<div style="font-size:12px"><i class="ti ${getPeligroTablerIcon(tipo)}"></i> <b>${escapeHtml(tipoLabel)}</b>${riesgo?' · '+escapeHtml(riesgo):''}<br>${escapeHtml(a.ubicacion||'')}<br><span style="color:#888;font-size:11px">${timeAgo(a.created_at)}</span></div>`;
    L.marker([lat,lng],{icon}).addTo(rutasLayer).bindPopup(popupHtml);
  });
  rutas.forEach(r=>{
    const wps=r.waypoints;
    const isVer=!!r.verificada;
    const lineColor=isVer?'#27ae60':'#b7950b';
    if(wps&&wps.length>=2){
      const latlngs=wps.map(w=>[w.lat,w.lng]);
      const polyOpts={color:lineColor,weight:isVer?4:3,opacity:isVer?0.85:0.6};
      if(!isVer) polyOpts.dashArray='8,6';
      L.polyline(latlngs,polyOpts).addTo(rutasLayer);
      const startPopup=`<div class="popup-clickable" onclick="goToCard('${r.id}','.ruta-card')"><div style="font-size:13px">${isVer?'<i class="ti ti-circle-check"></i>':'<i class="ti ti-paw"></i>'} <b>${escapeHtml(r.nombre)}</b><br><span style="color:#27ae60;font-size:11px">INICIO</span>${isVer?'<br><span style="color:#27ae60;font-size:11px;font-weight:700">VERIFICADA</span>':''}</div><span class="popup-hint"><i class="ti ti-eye"></i> Ver detalles ↓</span></div>`;
      const mkStart=L.marker([wps[0].lat,wps[0].lng],{icon:L.divIcon({html:'<div class="wp-start">A</div>',iconSize:[22,22],iconAnchor:[11,11],className:''})}).addTo(rutasLayer).bindPopup(startPopup);
      markersById[r.id]=mkStart;
      const lastWp=wps[wps.length-1];
      L.marker([lastWp.lat,lastWp.lng],{icon:L.divIcon({html:'<div class="wp-end">B</div>',iconSize:[22,22],iconAnchor:[11,11],className:''})}).addTo(rutasLayer).bindPopup(`<div style="font-size:13px">${isVer?'<i class="ti ti-circle-check"></i>':'<i class="ti ti-paw"></i>'} <b>${escapeHtml(r.nombre)}</b><br><span style="color:#D91B1D;font-size:11px">FINAL</span></div>`);
    } else {
      const lat=parseFloat(r.lat),lng=parseFloat(r.lng);
      if(isNaN(lat)||isNaN(lng)) return;
      const singlePopup=`<div class="popup-clickable" onclick="goToCard('${r.id}','.ruta-card')"><div style="font-size:13px">${isVer?'<i class="ti ti-circle-check"></i>':'<i class="ti ti-paw"></i>'} <b>${escapeHtml(r.nombre)}</b><br><span style="color:#888;font-size:11px">${escapeHtml(r.distancia||'')} · ${escapeHtml(r.dificultad||'')}</span>${isVer?'<br><span style="color:#27ae60;font-size:11px;font-weight:700">VERIFICADA</span>':''}</div><span class="popup-hint"><i class="ti ti-eye"></i> Ver detalles ↓</span></div>`;
      const mk=L.marker([lat,lng],{icon:createRutaIcon(isVer)}).addTo(rutasLayer).bindPopup(singlePopup);
      markersById[r.id]=mk;
    }
  });
}

function renderRutasList(rutas){const container=document.getElementById('rutas-container');if(rutas.length===0){container.innerHTML='<div class="empty-state"><span class="empty-state-emoji"><i class="ti ti-shoe"></i></span><div class="empty-state-text">¡La aventura espera! Sé el primero en compartir una ruta segura.</div></div>';return;}
container.innerHTML=rutas.map(r=>{const nearby=getNearbyAlerts(r.lat,r.lng,1.5,r.waypoints);const reporterName=r.autor||'';const mapsUrl=r.waypoints&&r.waypoints.length>=2?`https://www.google.com/maps/dir/${r.waypoints.map(w=>w.lat+','+w.lng).join('/')}`:`https://maps.google.com/?q=${r.lat},${r.lng}`;const wpDist=calcWaypointsDistance(r.waypoints);let distHtml='';if(wpDist!==null){distHtml=`<div class="ruta-distance-calc"><i class="ti ti-ruler"></i> Distancia real: <strong>${wpDist<1?Math.round(wpDist*1000)+' m':wpDist.toFixed(1)+' km'}</strong> · ${r.waypoints.length} puntos</div>`;}let tags='';if(r.distancia) tags+=`<span class="ruta-tag"><i class="ti ti-ruler-2"></i>${escapeHtml(r.distancia)}</span>`;if(r.dificultad) tags+=`<span class="ruta-tag"><i class="ti ti-mountain"></i>${escapeHtml(r.dificultad)}</span>`;if(r.suelo) tags+=`<span class="ruta-tag"><i class="ti ti-shoe"></i>${escapeHtml(r.suelo)}</span>`;if(r.sombra) tags+=`<span class="ruta-tag"><i class="ti ti-tree"></i>Sombra: ${escapeHtml(r.sombra)}</span>`;if(r.agua&&r.agua!=='No') tags+=`<span class="ruta-tag"><i class="ti ti-droplet"></i>${escapeHtml(r.agua)}</span>`;if(r.tipo_perro&&r.tipo_perro!=='Todos') tags+=`<span class="ruta-tag"><i class="ti ti-paw"></i>${escapeHtml(r.tipo_perro)}</span>`;let alertasHtml='';if(nearby.length>0){alertasHtml=`<div class="ruta-alertas"><div class="ruta-alertas-title"><i class="ti ti-alert-triangle"></i>${nearby.length} alerta${nearby.length>1?'s':''} de peligro cerca</div>${nearby.slice(0,3).map(a=>`<div class="ruta-alerta-item"><i class="ti ${getPeligroTablerIcon(a.tipo_peligro||'Procesionaria')}"></i>${escapeHtml(a.ubicacion||'Zona cercana')} — ${escapeHtml(a.tipo_peligro||'Procesionaria')} · ${timeAgo(a.created_at)}</div>`).join('')}${nearby.length>3?`<div class="ruta-alerta-item" style="color:#888">...y ${nearby.length-3} más</div>`:''}</div>`;}else{alertasHtml='<div class="ruta-safe"><i class="ti ti-circle-check"></i>Sin alertas de peligro recientes en esta zona</div>';}let notasHtml='';if(r.notas_carlos){notasHtml=`<div class="ruta-notas-carlos"><div class="ruta-notas-carlos-title">🐾 Nota de Perros de la Isla</div><p>${escapeHtml(r.notas_carlos)}</p></div>`;}const sello=r.verificada?`<span class="sello-verificada"><i class="ti ti-circle-check-filled"></i>Verificada</span>`:`<span class="sello-pendiente"><i class="ti ti-clock"></i>Pendiente</span>`;return `<div class="ruta-card" data-id="${r.id}"><div class="ruta-card-body"><div class="ruta-card-header"><h4 class="clickable-location" onclick="goToMapMarker('${r.id}','${(r.waypoints&&r.waypoints[0])?r.waypoints[0].lat:r.lat}','${(r.waypoints&&r.waypoints[0])?r.waypoints[0].lng:r.lng}')">${escapeHtml(r.nombre)}</h4>${sello}</div><p class="ruta-desc">${escapeHtml(r.descripcion||'Sin descripción')}</p>${distHtml}<div class="ruta-tags">${tags}</div>${alertasHtml}${notasHtml}<div class="ruta-meta"><span><i class="ti ti-clock"></i> ${timeAgo(r.created_at)}</span>${reporterName?`<span class="dot-sep">·</span><span>Sugerida por ${escapeHtml(reporterName)}</span>`:''}</div><div class="ruta-actions"><button class="btn-ruta-nav" onclick="window.open('${mapsUrl}')"><i class="ti ti-compass"></i>CÓMO LLEGAR</button>${r.mio?`<button class="btn-ruta-nav" onclick="quitarRuta('${r.id}')"><i class="ti ti-trash"></i>QUITAR MI RUTA</button>`:''}${botonManada('ruta',r)}${PS.yo.equipo?`<button class="btn-ruta-nav" onclick="verificar('${r.id}',${!r.verificada})"><i class="ti ti-circle-check"></i>${r.verificada?'QUITAR SELLO':'VERIFICAR (EQUIPO)'}</button>${r.mio?'':`<button class="btn-ruta-nav" onclick="retirar('ruta','${r.id}')"><i class="ti ti-archive"></i>RETIRAR (EQUIPO)</button>`}`:''}</div></div></div>`;}).join('');}

function filterRutas(filter,btn){document.querySelectorAll('.rutas-filtro').forEach(b=>b.classList.remove('active'));btn.classList.add('active');let filtered=allRutas;if(filter==='verificada') filtered=allRutas.filter(r=>r.verificada);else if(filter==='corta') filtered=allRutas.filter(r=>r.distancia&&r.distancia.toLowerCase().includes('corta'));else if(filter==='media') filtered=allRutas.filter(r=>r.distancia&&r.distancia.toLowerCase().includes('media'));else if(filter==='larga') filtered=allRutas.filter(r=>r.distancia&&r.distancia.toLowerCase().includes('larga'));else if(filter==='facil') filtered=allRutas.filter(r=>r.dificultad&&r.dificultad.toLowerCase().includes('fácil'));renderRutasList(filtered);renderRutasOnMap(filtered);}

// RUTA MODAL
function openRutaModal(){if(!window.map){showToast('Abre primero el mapa','error');return;}reportMode=false;traceMode=true;window.rutaRecortada=false;traceWaypoints=[];traceMarkers.forEach(mk=>window.map.removeLayer(mk));traceMarkers=[];if(tracePolyline){window.map.removeLayer(tracePolyline);tracePolyline=null;}updateTraceUI();document.getElementById('traceToolbar').classList.add('active');showToast('Toca el mapa para ir trazando la ruta','success');}

function closeRutaModal(){document.getElementById('rutaModal').classList.remove('open');traceMarkers.forEach(mk=>window.map.removeLayer(mk));traceMarkers=[];if(tracePolyline){window.map.removeLayer(tracePolyline);tracePolyline=null;}traceWaypoints=[];traceMode=false;window.rutaRecortada=false;selectedLat=null;selectedLng=null;document.getElementById('traceToolbar').classList.remove('active');document.getElementById('ruta-nombre').value='';document.getElementById('ruta-descripcion').value='';}

async function submitRuta(){if(isSubmitting) return;isSubmitting=true;const btn=document.getElementById('btn-submit-ruta');const nombre=document.getElementById('ruta-nombre').value.trim();const descripcion=document.getElementById('ruta-descripcion').value.trim();const distancia=document.getElementById('ruta-distancia').value;const dificultad=document.getElementById('ruta-dificultad').value;const suelo=document.getElementById('ruta-suelo').value;const sombra=document.getElementById('ruta-sombra').value;const agua=document.getElementById('ruta-agua').value;const tipo_perro=document.getElementById('ruta-tipo-perro').value;if(traceWaypoints.length<2){showToast('La ruta necesita al menos 2 puntos','error');isSubmitting=false;return;}if(!nombre){showToast('Escribe el nombre de la ruta','error');isSubmitting=false;return;}const wps=window.rutaRecortada?traceWaypoints:recortaTrazado(traceWaypoints);if(!wps){showToast('La ruta es muy corta para compartirla sin enseñar de dónde salís.','error');isSubmitting=false;return;}btn.disabled=true;btn.innerHTML='<span class="spinner"></span>ENVIANDO...';try{const nueva=await PS.guardarRuta({nombre,descripcion,distancia,dificultad,suelo,sombra,agua,tipo_perro,waypoints:wps});closeRutaModal();await loadRutas();showToast('🐕 ¡Ruta sugerida! Perros de la Isla la revisará pronto. No mostramos el principio ni el final.','success');aLaManada('ruta',nueva);}catch(err){showToast(PS.error(err,'Error al guardar la ruta.'),'error');}finally{isSubmitting=false;btn.disabled=false;btn.innerHTML='<i class="ti ti-send"></i> ENVIAR SUGERENCIA';}}

// LA MANADA: lo propio se puede contar en el muro de fotos. Decide la familia; sin la Manada, aquí no sale nada.
const manada=()=>{try{return parent!==window&&parent.PdliFotos?.listo()?parent.PdliFotos:null;}catch(_e){return null;}};
function botonManada(tipo,x){
  const M=x.mio&&manada();if(!M) return '';
  const ya=M.compartido(x.id);
  return `<button class="${tipo==='ruta'?'btn-ruta-nav':'btn-edit-own'}" ${ya?'disabled':`onclick="aLaManada('${tipo}','${x.id}')"`}><i class="ti ti-users"></i>${ya?'YA ESTÁ EN LA MANADA':'COMPARTIR EN LA MANADA'}</button>`;
}
// Al volver a Paseos desde las fotos, los botones de lo ya compartido se ponen al día.
window.alVolver=()=>{if(document.querySelector('#mapa.active')&&manada()) currentMapMode==='rutas'?loadRutas():loadAvistamientos();};
function aLaManada(tipo,id){
  const M=manada();if(!M||!id) return;
  const x=tipo==='ruta'?allRutas.find(r=>r.id===id):PS.aviso(id);if(!x) return;
  const p=tipo==='ruta'&&x.waypoints&&x.waypoints[0]||x;
  M.compartePaseo({tipo,ref:id,zona:PS.municipio(parseFloat(p.lat),parseFloat(p.lng)),texto:x.descripcion||'',
    ...(tipo==='ruta'?{nombre:x.nombre,tags:[x.distancia,x.dificultad,x.sombra&&'Sombra: '+x.sombra].filter(Boolean)}
      :{peligro:x.tipo_peligro==='Otro'&&x.otro_peligro?x.otro_peligro:x.tipo_peligro,foto:(x.fotos&&x.fotos[0])||''})});
}

// AVISTAMIENTOS ACTIONS
async function confirmSighting(id,isConfirm){
  const a=PS.aviso(id);if(!a) return;
  if(isConfirm&&a.casa){showToast('Tu aviso lo tiene que confirmar otra familia','error');return;}
  if(a.mi_voto){showToast('Ya has votado en este avistamiento','error');return;}
  try{await PS.votar(id,isConfirm);await loadAvistamientos();showToast(isConfirm?'✅ Gracias por confirmar':PS.aviso(id)?'🚫 Gracias por avisar':'✅ Ya son tres «Ya no está»: aviso retirado','success');}
  catch(e){if(!await siYaNoEsta(e)) showToast(PS.error(e,'Error al votar'),'error');}
}
// El reporte se retiró mientras alguien lo tenía delante: se avisa y se pone la lista al día.
async function siYaNoEsta(e){
  if(!e?.visible||!/^Este aviso ya no /.test(e.message)) return false;
  if(editMode) closeEditModal();
  await loadAvistamientos();
  showToast('Este reporte ya no está. La lista está actualizada.','error');
  return true;
}
async function quitarRuta(id){
  if(!await pregunta('¿Quitar tu ruta?\n\nDejará de aparecer en el mapa y en la lista.')) return;
  try{await PS.quitarRuta(id);await loadRutas();showToast('✅ Ruta quitada','success');}catch(e){showToast(PS.error(e,'Error al quitar la ruta'),'error');}
}
// Solo el equipo de Perros de la Isla (lo comprueba la base).
async function retirar(que,id){
  if(!await pregunta(que==='ruta'?'¿Retirar esta ruta para todas las familias?':'¿Retirar este aviso para todas las familias?')) return;
  try{await PS.equipo(que,id,'retirar');await (que==='ruta'?loadRutas():loadAvistamientos());showToast('✅ Retirado','success');}catch(e){showToast(PS.error(e,'No se ha podido retirar'),'error');}
}
async function verificar(id,si){try{await PS.equipo('ruta',id,si?'verificar':'sin_sello');await loadRutas();showToast(si?'✅ Ruta verificada':'✅ Sello quitado','success');}catch(e){showToast(PS.error(e,'No se ha podido guardar'),'error');}}
function activateReportMode(){if(!window.map){showToast('Abre primero el mapa','error');return;}reportMode=true;traceMode=false;selectedLat=null;selectedLng=null;if(tempMarker){window.map.removeLayer(tempMarker);tempMarker=null;}showToast('Toca el mapa para marcar la ubicación','success');}
function openModal(){if(!selectedLat||!selectedLng){showToast('Primero toca el mapa o usa tu ubicación','error');return;}document.getElementById('modal').classList.add('open');}
function closeModal(){
  if(editMode){closeEditModal();return;}
  document.getElementById('modal').classList.remove('open');
  if(tempMarker){window.map.removeLayer(tempMarker);tempMarker=null;}
  selectedLat=null;selectedLng=null;reportMode=false;
  document.getElementById('inp-tipo').value='Procesionaria';
  document.getElementById('inp-otro-peligro').value='';
  document.getElementById('otro-peligro-group').style.display='none';
  document.getElementById('inp-ubicacion').value='';
  document.getElementById('inp-descripcion').value='';
  document.getElementById('foto').value='';
  // Limpiar fotos múltiples (Cambio 2)
  selectedPhotos=[];
  const wrap=document.getElementById('previewWrap');
  if(wrap) wrap.style.display='none';
  const list=document.getElementById('previewList');
  if(list) list.innerHTML='';
  const counter=document.getElementById('photoCount');
  if(counter) counter.textContent='0';
}

function openEditModal(a){
  if(!a||!a.mio){showToast('Solo puedes editar tus reportes','error');return;}
  if(a.status!=='activo'){showToast('Este reporte ya no se puede editar','error');return;}
  if(!window.map){showToast('Abre primero el mapa','error');return;}
  editMode=true;
  editingId=a.id;
  editingOriginalLat=parseFloat(a.lat);
  editingOriginalLng=parseFloat(a.lng);
  selectedLat=editingOriginalLat;
  selectedLng=editingOriginalLng;
  existingPhotos=[...(a.fotos||[])];
  selectedPhotos=[];
  document.getElementById('inp-tipo').value=a.tipo_peligro||'Procesionaria';
  document.getElementById('inp-otro-peligro').value=a.otro_peligro||'';
  updateRiesgoOptions();
  document.getElementById('inp-ubicacion').value=a.ubicacion||'';
  document.getElementById('inp-riesgo').value=a.riesgo||'Alto';
  document.getElementById('inp-descripcion').value=a.descripcion||'';
  document.querySelector('#modal .modal-box h2').innerHTML='<i class="ti ti-pencil"></i> EDITAR REPORTE';
  document.getElementById('btn-submit').innerHTML='<i class="ti ti-device-floppy"></i> GUARDAR CAMBIOS';
  if(tempMarker) window.map.removeLayer(tempMarker);
  tempMarker=L.marker([selectedLat,selectedLng],{icon:window.rIcon,draggable:true}).addTo(window.map);
  tempMarker.on('dragend',ev=>{const ll=ev.target.getLatLng();selectedLat=ll.lat;selectedLng=ll.lng;});
  window.map.setView([selectedLat,selectedLng],16);
  renderPhotoPreviews();
  const btnDelete=document.getElementById('btn-delete-own');
  if(btnDelete){btnDelete.style.display='block';btnDelete.disabled=false;btnDelete.textContent='🗑️ Eliminar reporte';}
  const inpUbi=document.getElementById('inp-ubicacion');
  if(inpUbi){
    inpUbi.classList.add('location-clickable');
    inpUbi.readOnly=true;
    inpUbi.onclick=startLocationPicker;
    inpUbi.title='Toca para cambiar la ubicación en el mapa';
  }
  document.getElementById('modal').classList.add('open');
  showToast('Toca el mapa o arrastra el marcador para mover la ubicación','success');
}

function closeEditModal(){
  document.getElementById('modal').classList.remove('open');
  const inpUbi=document.getElementById('inp-ubicacion');
  if(inpUbi){
    inpUbi.classList.remove('location-clickable');
    inpUbi.readOnly=false;
    inpUbi.onclick=null;
    inpUbi.removeAttribute('title');
  }
  const lpToolbar=document.getElementById('locationPickerToolbar');
  if(lpToolbar) lpToolbar.classList.remove('active');
  const lpModal=document.getElementById('modal');
  if(lpModal) lpModal.classList.remove('hidden-temporarily');
  if(tempMarker){window.map.removeLayer(tempMarker);tempMarker=null;}
  selectedLat=null;selectedLng=null;
  reportMode=false;editMode=false;editingId=null;
  editingOriginalLat=null;editingOriginalLng=null;
  existingPhotos=[];selectedPhotos=[];
  const title=document.querySelector('#modal .modal-box h2');
  if(title) title.textContent='Marca un punto en el mapa';
  document.getElementById('btn-submit').innerHTML='<i class="ti ti-send"></i> ENVIAR ALERTA';
  const btnDelete=document.getElementById('btn-delete-own');
  if(btnDelete){btnDelete.style.display='none';}
  document.getElementById('inp-tipo').value='Procesionaria';
  document.getElementById('inp-otro-peligro').value='';
  document.getElementById('otro-peligro-group').style.display='none';
  document.getElementById('inp-ubicacion').value='';
  document.getElementById('inp-descripcion').value='';
  document.getElementById('foto').value='';
  const wrap=document.getElementById('previewWrap');
  if(wrap) wrap.style.display='none';
  const list=document.getElementById('previewList');
  if(list) list.innerHTML='';
  const counter=document.getElementById('photoCount');
  if(counter) counter.textContent='0';
}

function startLocationPicker(){
  if(!editMode) return;
  const modal=document.getElementById('modal');
  if(modal) modal.classList.add('hidden-temporarily');
  const toolbar=document.getElementById('locationPickerToolbar');
  if(toolbar) toolbar.classList.add('active');
  if(window.map) window.map.invalidateSize();
}

function finishLocationPicker(){
  const toolbar=document.getElementById('locationPickerToolbar');
  if(toolbar) toolbar.classList.remove('active');
  const modal=document.getElementById('modal');
  if(modal) modal.classList.remove('hidden-temporarily');
  if(selectedLat && selectedLng){
    {const lugar=PS.municipio(selectedLat,selectedLng);
        const inp=document.getElementById('inp-ubicacion');
        if(inp) inp.value=lugar+" ("+selectedLat.toFixed(5)+", "+selectedLng.toFixed(5)+")";
      }
  }
}

async function compressImage(file,maxW,q){maxW=maxW||1200;q=q||0.75;return new Promise((res,rej)=>{const r=new FileReader();r.onload=e=>{const img=new Image();img.onload=()=>{const c=document.createElement('canvas');let w=img.width,h=img.height;if(w>maxW){h=(maxW/w)*h;w=maxW;}c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h);c.toBlob(b=>res(b),'image/jpeg',q);};img.onerror=rej;img.src=e.target.result;};r.onerror=rej;r.readAsDataURL(file);});}

function dispatchSubmit(){
  if(editMode) submitEdit();
  else submitReport();
}

async function submitReport(){
  if(isSubmitting) return;
  isSubmitting=true;
  const btn=document.getElementById('btn-submit');
  const tipo_peligro=document.getElementById('inp-tipo').value;
  const otro_peligro=tipo_peligro==='Otro'?document.getElementById('inp-otro-peligro').value.trim():null;
  const ubicacion=document.getElementById('inp-ubicacion').value.trim();
  const riesgo=document.getElementById('inp-riesgo').value;
  const descripcion=document.getElementById('inp-descripcion').value.trim();
  if(!selectedLat||!selectedLng){showToast('Toca el mapa para marcar la ubicación exacta','error');isSubmitting=false;return;}
  if(!ubicacion){showToast('Escribe la ubicación','error');isSubmitting=false;return;}
  if(tipo_peligro==='Otro'&&!otro_peligro){showToast('Describe el tipo de peligro','error');isSubmitting=false;return;}
  btn.disabled=true;
  btn.innerHTML='<span class="spinner"></span>ENVIANDO...';
  try{
    // Subir todas las fotos seleccionadas (Cambio 2)
    const imageUrls=[];
    for(const file of selectedPhotos) imageUrls.push(await PS.subirFoto(await compressImage(file)));
    const nuevo=await PS.avisar({ubicacion,descripcion,riesgo,lat:selectedLat,lng:selectedLng,fotos:imageUrls,tipo_peligro,otro_peligro});
    userLat=selectedLat;userLng=selectedLng;
    closeModal();
    await loadAvistamientos();
    showToast('✅ Avistamiento reportado. ¡Gracias!','success');
    aLaManada('peligro',nuevo);
  }catch(err){showToast(PS.error(err,'Error al guardar.'),'error');}
  finally{isSubmitting=false;btn.disabled=false;btn.innerHTML='<i class="ti ti-send"></i> ENVIAR ALERTA';}
}

async function submitEdit(){
  if(isSubmitting) return;
  const btn=document.getElementById('btn-submit');
  const tipo_peligro=document.getElementById('inp-tipo').value;
  const otro_peligro=tipo_peligro==='Otro'?document.getElementById('inp-otro-peligro').value.trim():null;
  const ubicacion=document.getElementById('inp-ubicacion').value.trim();
  const riesgo=document.getElementById('inp-riesgo').value;
  const descripcion=document.getElementById('inp-descripcion').value.trim();
  if(!ubicacion){showToast('Escribe la ubicación','error');return;}
  if(tipo_peligro==='Otro'&&!otro_peligro){showToast('Describe el tipo de peligro','error');return;}
  const distMovedKm=getDistance(editingOriginalLat,editingOriginalLng,selectedLat,selectedLng);
  const distMovedM=distMovedKm*1000;
  const bigMove=distMovedM>=50;
  if(bigMove){
    const ok= await pregunta('Has movido la ubicación más de 50 metros. Esto reiniciará las confirmaciones porque el reporte ya no corresponde al punto original.\n\n¿Quieres continuar?');
    if(!ok) return;
  }
  isSubmitting=true;
  btn.disabled=true;
  btn.innerHTML='<span class="spinner"></span>GUARDANDO...';
  try{
    const newUrls=[];
    for(const file of selectedPhotos) newUrls.push(await PS.subirFoto(await compressImage(file)));
    const finalPhotos=[...existingPhotos,...newUrls];
    await PS.editar(editingId,{ubicacion,descripcion,riesgo,lat:selectedLat,lng:selectedLng,fotos:finalPhotos,tipo_peligro,otro_peligro});
    closeEditModal();
    await loadAvistamientos();
    showToast(bigMove?'✅ Reporte actualizado (votos reiniciados)':'✅ Reporte actualizado','success');
  }catch(err){
    if(!await siYaNoEsta(err)) showToast(PS.error(err,'Error al guardar los cambios'),'error');
  }finally{
    isSubmitting=false;
    btn.disabled=false;
    btn.innerHTML='<i class="ti ti-device-floppy"></i> GUARDAR CAMBIOS';
  }
}

async function deleteOwnReport(){
  if(!editMode || !editingId){
    showToast('No hay reporte en edición','error');
    return;
  }
  const ok = await pregunta('¿Eliminar este reporte?\n\nDejará de aparecer en el mapa y en la lista. Lo tendrás en Mis reportes por si quieres reactivarlo.');
  if(!ok) return;
  const btn = document.getElementById('btn-delete-own');
  if(btn){btn.disabled = true; btn.textContent = 'Eliminando...';}
  try {
    await PS.estado(editingId,'archivado');
    closeEditModal();
    await loadAvistamientos();
    showToast('✅ Reporte eliminado','success');
  } catch(err){
    if(await siYaNoEsta(err)) return;
    showToast(PS.error(err,'Error al eliminar el reporte'),'error');
    if(btn){btn.disabled = false; btn.textContent = '🗑️ Eliminar reporte';}
  }
}

function goToUserLocation(){if(!navigator.geolocation){showToast('Tu dispositivo no soporta geolocalización','error');return;}navigator.geolocation.getCurrentPosition(pos=>{const lat=pos.coords.latitude,lng=pos.coords.longitude;window.map.setView([lat,lng],15);if(userMarker) window.map.removeLayer(userMarker);userMarker=L.marker([lat,lng],{icon:L.divIcon({html:'<div style="background:#3498db;width:14px;height:14px;border-radius:50%;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.6)"></div>',className:''})}).addTo(window.map).bindPopup("📍 Estás aquí").openPopup();selectedLat=lat;selectedLng=lng;userLat=lat;userLng=lng;if(currentMapMode==='avistamientos') loadAvistamientos(); else loadRutas();checkHotZone();setTimeout(()=>{{const lugar=PS.municipio(lat,lng);document.getElementById('inp-ubicacion').value=lugar+" ("+lat.toFixed(5)+", "+lng.toFixed(5)+")";}},100);},err=>{if(err.code===1) showToast('Permiso de ubicación bloqueado','error');else if(err.code===2) showToast('No se pudo detectar tu ubicación','error');else if(err.code===3) showToast('La ubicación tardó demasiado','error');else showToast('Error al obtener ubicación','error');},{enableHighAccuracy:false,timeout:5000,maximumAge:60000});}

function toggleMapFull(e){if(e){e.stopPropagation();e.preventDefault();}const m=document.getElementById('map'),b=document.getElementById('exitFullBtn');const f=m.classList.toggle('fullscreen');b.style.display=f?'flex':'none';setTimeout(()=>{if(window.map) window.map.invalidateSize();},200);}

// IMAGEN MODAL
function openImage(src){
  if(!src) return;
  const img=document.getElementById('imgModalContent');
  img.classList.remove('zoomed');
  img.src=src;
  document.getElementById('imgModal').style.display='flex';
  document.body.style.overflow='hidden';
}
function closeImage(){
  document.getElementById('imgModal').style.display='none';
  document.getElementById('imgModalContent').classList.remove('zoomed');
  document.body.style.overflow='';
}

// ===== SWIPE ENTRE PESTAÑAS (siguiendo el dedo) =====
// TABS se construye dinámicamente desde la nav para evitar desfases con los ids reales
let TABS=[];
function buildTabsList(){
  TABS=Array.from(document.querySelectorAll('.nav button'))
            .map(b=>{
              const m=(b.getAttribute('onclick')||'').match(/showTab\(['"]([^'"]+)['"]/);
              return m?m[1]:null;
            })
            .filter(Boolean);
  // Fallback: si los onclick no coinciden con el patrón, usar los ids de las secciones
  if(TABS.length===0){
    TABS=Array.from(document.querySelectorAll('.section'))
              .map(s=>s.id)
              .filter(Boolean);
  }
  if(DEBUG_SWIPE) console.log('[swipe] TABS detectados:',TABS);
}
document.addEventListener('DOMContentLoaded',buildTabsList);

const SWIPE_THRESHOLD_PCT=0.15;
const SWIPE_VELOCITY_THRESHOLD=0.25; // px/ms, sobre dx CRUDO
const SWIPE_MIN_HORIZ=8;
const DEBUG_SWIPE=false; // logs de diagnóstico del swipe; activar a true para debug

let swipeStartX=0,swipeStartY=0,swipeBlocked=false,swipeStarted=false;
let swipePreviewSection=null,swipeDirection=0;
let swipeRawDx=0,swipeAppliedDx=0;
let swipeStartTime=0,swipeLastTime=0,swipeLastRawDx=0,swipeLastVelocity=0;

function shouldInterceptSwipe(target){
  if(!target||!target.closest) return false;
  // Mapa Leaflet
  if(target.closest('#map')||target.closest('.leaflet-container')) return false;
  // Carruseles horizontales marcados explícitamente
  if(target.closest('[data-horizontal-scroll]')) return false;
  // Tab bar (nav) — el tap normal debe funcionar sin swipe.
  // Antes bloqueábamos también 'header', pero el header es una franja pequeña
  // y el bloqueo causaba que el swipe solo se activara en zonas muy específicas.
  if(target.closest('.nav')) return false;
  // Toolbars del mapa (trace, gps, location picker)
  if(target.closest('#traceToolbar')||target.closest('#locationPickerToolbar')) return false;
  // Modales abiertos
  if(document.querySelector('.modal.open,.profile-modal.open,#misReportesModal.open')) return false;
  const mp=document.getElementById('miniPerfilModal');
  if(mp&&mp.classList.contains('open')) return false;
  const im=document.getElementById('imgModal');
  if(im&&im.style.display==='flex') return false;
  // Cualquier elemento con scroll horizontal real
  let el=target;
  while(el&&el!==document.body){
    const style=getComputedStyle(el);
    if((style.overflowX==='auto'||style.overflowX==='scroll')&&el.scrollWidth>el.clientWidth) return false;
    el=el.parentElement;
  }
  return true;
}

function getActiveSection(){return document.querySelector('.section.active');}

function setupSwipePreview(direction){
  const active=getActiveSection();
  if(!active) return false;
  const activeIdx=TABS.indexOf(active.id);
  if(activeIdx<0){
    console.warn('[swipe] pestaña activa no está en TABS:',active.id,TABS);
    return false;
  }
  const nextIdx=activeIdx+direction;
  if(nextIdx<0||nextIdx>=TABS.length) return false;
  const nextSection=document.getElementById(TABS[nextIdx]);
  if(!nextSection) return false;
  swipePreviewSection=nextSection;
  swipeDirection=direction;
  nextSection.style.display='block';
  nextSection.style.position='absolute';
  nextSection.style.top='0';
  nextSection.style.left=direction>0?'100%':'-100%';
  nextSection.style.width='100%';
  nextSection.style.zIndex='1';
  nextSection.style.transition='none';
  active.style.transition='none';
  return true;
}

function applySwipeTransform(dx){
  const active=getActiveSection();
  if(active) active.style.transform=`translateX(${dx}px)`;
  if(swipePreviewSection) swipePreviewSection.style.transform=`translateX(${dx}px)`;
}

function clearSwipeStyles(section){
  if(!section) return;
  section.style.transition='';
  section.style.transform='';
  section.style.position='';
  section.style.top='';
  section.style.left='';
  section.style.width='';
  section.style.zIndex='';
  section.style.display='';
}

function completeSwipe(toIdx){
  const active=getActiveSection();
  const preview=swipePreviewSection;
  const target=swipeDirection>0?-window.innerWidth:window.innerWidth;
  if(active){active.style.transition='transform 250ms ease-out';active.style.transform=`translateX(${target}px)`;}
  if(preview){preview.style.transition='transform 250ms ease-out';preview.style.transform=`translateX(${target}px)`;}
  setTimeout(()=>{
    clearSwipeStyles(active);
    clearSwipeStyles(preview);
    swipePreviewSection=null;
    swipeDirection=0;
    const navBtns=document.querySelectorAll('.nav button');
    showTab(TABS[toIdx],navBtns[toIdx]);
  },260);
}

function cancelSwipe(){
  const active=getActiveSection();
  const preview=swipePreviewSection;
  if(active){active.style.transition='transform 250ms ease-out';active.style.transform='translateX(0)';}
  if(preview){preview.style.transition='transform 250ms ease-out';preview.style.transform='translateX(0)';}
  setTimeout(()=>{
    clearSwipeStyles(active);
    clearSwipeStyles(preview);
    swipePreviewSection=null;
    swipeDirection=0;
  },260);
}

document.addEventListener('touchstart',e=>{
  // Multi-touch (pinch zoom): no es swipe, dejar el gesto al elemento (mapa Leaflet, etc.)
  if(e.touches.length>1){swipeBlocked=true;swipeStarted=false;return;}
  swipeStartX=e.touches[0].clientX;
  swipeStartY=e.touches[0].clientY;
  swipeStarted=false;
  swipeRawDx=0;
  swipeAppliedDx=0;
  swipeStartTime=Date.now();
  swipeLastTime=swipeStartTime;
  swipeLastRawDx=0;
  swipeLastVelocity=0;
  swipeBlocked=!shouldInterceptSwipe(e.target);
  if(DEBUG_SWIPE&&!swipeBlocked) console.log('[swipe] start',{x:swipeStartX,y:swipeStartY,target:e.target.tagName});
},{passive:true});

document.addEventListener('touchmove',e=>{
  // Si aparece un segundo dedo a media animación: cancelar swipe en curso y bloquear.
  if(e.touches.length>1){
    if(swipeStarted) cancelSwipe();
    swipeBlocked=true;
    swipeStarted=false;
    return;
  }
  if(swipeBlocked) return;
  const t=e.touches[0];
  const dx=t.clientX-swipeStartX;
  const dy=t.clientY-swipeStartY;
  if(!swipeStarted){
    if(Math.abs(dy)>Math.abs(dx)){swipeBlocked=true;return;}
    if(Math.abs(dx)<SWIPE_MIN_HORIZ) return;
    const direction=dx<0?1:-1;
    const setupOk=setupSwipePreview(direction);
    if(!setupOk){swipeBlocked=true;return;}
    swipeStarted=true;
  }
  // dx CRUDO para velocidad (= dx aplicado: si llegamos aquí, swipePreviewSection siempre existe)
  swipeRawDx=dx;
  swipeAppliedDx=dx;
  // Velocidad calculada sobre dx CRUDO (un flick en el borde sigue siendo rápido)
  const nowTime=Date.now();
  const dtTime=nowTime-swipeLastTime;
  if(dtTime>0){
    swipeLastVelocity=(swipeRawDx-swipeLastRawDx)/dtTime;
    swipeLastTime=nowTime;
    swipeLastRawDx=swipeRawDx;
  }
  applySwipeTransform(dx);
},{passive:true});

document.addEventListener('touchend',e=>{
  // Si quedan dedos en pantalla (saliendo de un pinch), no resetear nada:
  // swipeStartX pertenece al dedo que acaba de levantarse; el dedo que sigue
  // dispararía un swipe falso con dx artificialmente grande.
  if(e.touches.length>0) return;
  if(!swipeStarted){swipeBlocked=false;return;}
  const width=window.innerWidth||380;
  const threshold=width*SWIPE_THRESHOLD_PCT;
  const active=getActiveSection();
  const activeIdx=active?TABS.indexOf(active.id):-1;
  const passedDistance=Math.abs(swipeAppliedDx)>threshold;
  const flickConsistent=(swipeDirection===1&&swipeLastVelocity<-SWIPE_VELOCITY_THRESHOLD)||(swipeDirection===-1&&swipeLastVelocity>SWIPE_VELOCITY_THRESHOLD);
  if(DEBUG_SWIPE) console.log('[swipe] end',{
    rawDx:Math.round(swipeRawDx),
    appliedDx:Math.round(swipeAppliedDx),
    vel:swipeLastVelocity.toFixed(3),
    threshold:Math.round(threshold),
    passedDistance,
    flickConsistent,
    direction:swipeDirection,
    activeIdx
  });
  if(swipePreviewSection&&(passedDistance||flickConsistent)){
    if(DEBUG_SWIPE) console.log('[swipe] -> completeSwipe to',TABS[activeIdx+swipeDirection]);
    completeSwipe(activeIdx+swipeDirection);
  }else{
    if(DEBUG_SWIPE) console.log('[swipe] -> cancelSwipe');
    cancelSwipe();
  }
  swipeStarted=false;
  swipeBlocked=false;
},{passive:true});

// ===== BOTÓN ATRÁS =====
// La app pregunta primero aquí: true si había algo que cerrar; false si le toca a ella.
window.atras=()=>{
  if(window.cerrarVideo&&cerrarVideo()) return true;
  if(document.getElementById('miniPerfilModal').classList.contains('open')){cerrarMiniPerfil();return true;}
  if(document.getElementById('imgModal').style.display==='flex'){closeImage();return true;}
  const preg=document.querySelector('.pregunta');if(preg){preg.click();return true;}
  if(document.getElementById('locationPickerToolbar').classList.contains('active')){finishLocationPicker();return true;}
  if(document.getElementById('modal').classList.contains('open')){closeModal();return true;}
  if(document.getElementById('rutaModal').classList.contains('open')){closeRutaModal();return true;}
  if(document.getElementById('importModal').classList.contains('open')){cerrarImportar();return true;}
  if(document.getElementById('misReportesModal').classList.contains('open')){closeMisReportes();return true;}
  if(document.querySelector('.profile-modal.open')){closeProfile();return true;}
  if(traceMode){traceCancel();return true;}
  if(document.getElementById('map').classList.contains('fullscreen')){toggleMapFull();return true;}
  const s=document.querySelector('.section.active');
  if(s&&s.id!=='inicio'){showTabByName('inicio');return true;}
  return false;
};

// ===== MINI PERFIL PÚBLICO =====
function abrirMiniPerfil(n) {
  const x=[...PS.avisos,...PS.rutas].find(y=>y.autor_n===n);if(!x) return;
  const suyos=l=>l.filter(y=>y.autor_n===n&&y.status==='activo').length;
  document.getElementById('miniPerfilContent').innerHTML=`<div class="mini-perfil-card">
    <button class="mini-perfil-close" onclick="cerrarMiniPerfil()" aria-label="Cerrar"><i class="ti ti-x"></i></button>
    <div class="mini-perfil-foto" style="background-image:url('${escapeHtml(encodeURI(x.autor_foto||'assets/logo-paseos-seguros-icon.png')).replaceAll('&#39;','%27')}')"></div>
    <div class="mini-perfil-body"><div class="mini-perfil-eyebrow">PERFIL</div><div class="mini-perfil-nombre">${escapeHtml(x.autor)}</div>
      <div class="mini-perfil-stats">
        <div class="mini-stat"><i class="ti ti-alert-triangle"></i><span class="mini-stat-num">${suyos(PS.avisos.filter(vigente))}</span><span class="mini-stat-label">Alertas</span></div>
        <div class="mini-stat"><i class="ti ti-route"></i><span class="mini-stat-num">${suyos(PS.rutas)}</span><span class="mini-stat-label">Rutas</span></div>
      </div></div></div>`;
  document.getElementById('miniPerfilModal').classList.add('open');
}

function cerrarMiniPerfil() {
  document.getElementById('miniPerfilModal').classList.remove('open');
}

// ===== INICIO HOME =====
function showTabByName(id){
  const idx=TABS.indexOf(id);
  if(idx<0) return;
  const btn=document.querySelectorAll('.nav button')[idx];
  if(btn) showTab(id,btn);
}
function switchMapModeByName(mode){
  const btn=document.querySelector(mode==='rutas'?'.toggle-rutas':'.toggle-avistamientos');
  if(btn) switchMapMode(mode,btn);
}
function toggleMapFabMenu(e){
  if(e){e.stopPropagation();}
  const menu=document.getElementById('mapFabMenu');
  if(menu) menu.classList.toggle('open');
}
function closeMapFabMenu(){
  const menu=document.getElementById('mapFabMenu');
  if(menu) menu.classList.remove('open');
}
document.addEventListener('click',e=>{
  const menu=document.getElementById('mapFabMenu');
  if(!menu||!menu.classList.contains('open')) return;
  if(!e.target.closest('.map-fab-stack')) closeMapFabMenu();
});

async function loadInicio(){
  const subEl=document.getElementById('iniCtaMapaSub');
  try{await PS.cargar();}catch(e){console.error('[paseos]',e);if(subEl) subEl.textContent='Ver toda la isla';return;}
  const p=getProfile();
  updateProfileBtn();
  document.getElementById('iniHola').textContent=`Hola ${p.nombre}`;
  document.getElementById('iniPregunta').textContent=`¿qué hacemos hoy con ${p.perro}?`;
  const fotoEl=document.getElementById('iniPerfilFoto');
  if(p.foto){fotoEl.innerHTML=`<img src="${escapeHtml(p.foto)}" alt="">`;fotoEl.classList.add('ini-perfil-clickable');fotoEl.onclick=()=>openImage(p.foto);}
  else{fotoEl.innerHTML=`<span class="ini-perfil-inicial">${escapeHtml(p.nombre.charAt(0).toUpperCase())}</span>`;fotoEl.classList.add('ini-perfil-fallback');}
  const n=PS.avisos.filter(a=>a.status==='activo'&&vigente(a)).length;
  if(subEl) subEl.textContent=n===0?'Todo tranquilo':`${n} reporte${n===1?'':'s'} activo${n===1?'':'s'}`;
}

// === Clima inline (MET Norway) — Fase 2B ===
async function cargarClimaInicio() {
  const CLIMA_CACHE_KEY = 'pdli_clima_cache_v2';
  const CACHE_MS = 60 * 60 * 1000; // una hora

  // Coordenadas de Palma (centro de la isla, suficiente)
  const LAT = 39.57;
  const LON = 2.65;

  let cached = null;
  try {
    const raw = localStorage.getItem(CLIMA_CACHE_KEY);
    if (raw) {
      const obj = JSON.parse(raw);
      if (Date.now() - obj.ts < CACHE_MS) cached = obj.data;
    }
  } catch(_) {}

  let data = cached;
  if (!data) {
    try {
      // MET Norway (CC BY 4.0): da el tiempo por horas; se coge la hora de ahora.
      const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${LAT}&lon=${LON}`);
      if (!r.ok) throw new Error('weather fetch failed');
      const s = (await r.json()).properties.timeseries, x = s.filter((h) => new Date(h.time) <= Date.now()).pop() || s[0], d = x.data;
      data = { temp: d.instant.details.air_temperature, uv: d.instant.details.ultraviolet_index_clear_sky, cielo: (d.next_1_hours || d.next_6_hours).summary.symbol_code };
      try {
        localStorage.setItem(CLIMA_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
      } catch(_) {}
    } catch(e) {
      console.warn('Clima no disponible:', e);
      return; // Si falla, el bloque queda display:none
    }
  }

  const temp = Math.round(data.temp), c = data.cielo || '', uv = data.uv === undefined ? null : Math.round(data.uv);
  let icon = 'ti-cloud-filled', desc = 'Nublado';
  if (c.includes('thunder')) { icon = 'ti-bolt'; desc = 'Tormenta'; }
  else if (c.includes('snow') || c.includes('sleet')) { icon = 'ti-snowflake'; desc = 'Nieve'; }
  else if (c.includes('showers')) { icon = 'ti-cloud-storm'; desc = 'Chubascos'; }
  else if (c.includes('rain')) { icon = 'ti-cloud-rain'; desc = 'Lluvia'; }
  else if (c.startsWith('fog')) { icon = 'ti-mist'; desc = 'Niebla'; }
  else if (c.startsWith('clearsky')) { icon = 'ti-sun-filled'; desc = 'Despejado'; }
  else if (c.startsWith('fair') || c.startsWith('partly')) { desc = 'Parcialmente nublado'; }

  // Color UV
  let uvColor = 'var(--pdli-oliva)';
  if (uv !== null) {
    if (uv >= 8) uvColor = 'var(--pdli-rojo)';
    else if (uv >= 6) uvColor = 'var(--pdli-coral)';
    else if (uv >= 3) uvColor = 'var(--pdli-amarillo)';
  }

  const elBlock = document.getElementById('iniClima');
  const elIcon = document.querySelector('.ini-clima-icon');
  const elTemp = document.getElementById('iniClimaTemp');
  const elDesc = document.getElementById('iniClimaDesc');
  const elUVNum = document.getElementById('iniClimaUVNum');
  const elUV = document.querySelector('.ini-clima-uv-num');

  if (!elBlock) return;
  if (elIcon) elIcon.className = 'ti ' + icon + ' ini-clima-icon';
  if (elTemp) elTemp.textContent = temp + '°';
  if (elDesc) elDesc.textContent = desc + ' · Palma';
  if (elUVNum) elUVNum.textContent = uv !== null ? uv : '--';
  if (elUV) elUV.style.color = uvColor;
  elBlock.style.display = 'flex';
}

// === Hero dinámico de Alerta por estado de temporada — Fase 2C ===
function renderAlertaHero() {
  const heroEl = document.getElementById('alertaHero');
  const titleEl = document.getElementById('alertaHeroTitle');
  const textEl = document.getElementById('alertaHeroText');
  const footerEl = document.getElementById('alertaHeroFooter');
  if (!heroEl || !titleEl || !textEl || !footerEl) return;

  const mes = new Date().getMonth(); // 0 = Enero, 11 = Diciembre

  // Alto: Ene, Feb, Mar (Sanidad del Ayuntamiento de Palma: precaución de enero a marzo; el calor puede adelantarla)
  // Moderado: Abr, May, Oct, Nov, Dic · Bajo: Jun-Sep
  let state, title, text, footer;
  if ([0, 1, 2].includes(mes)) {
    state = 'alto';
    title = 'TEMPORADA DE<br>ALTO RIESGO';
    text = 'La oruga procesionaria del pino desciende de los nidos. Mantén a tu perro con correa corta y evita pinares.';
    footer = 'VIGENTE · ENERO – MARZO';
  } else if (mes === 11) {
    state = 'moderado';
    title = 'SE ACERCA LA<br>PROCESIONARIA';
    text = 'La época de más riesgo va de enero a marzo, pero puede adelantarse si hace calor. Fíjate en si hay bolsones en los pinos y mantén a tu perro lejos de ellos.';
    footer = 'MÁS RIESGO · ENERO – MARZO';
  } else if ([3, 4, 9, 10].includes(mes)) {
    state = 'moderado';
    title = 'ATENCIÓN<br>EN PASEOS';
    text = 'La procesionaria baja de actividad pero los bolsones siguen activos. Mantente alerta a otros peligros del paseo: cristales, garrapatas, veneno y comida tóxica.';
    footer = 'TODO EL AÑO · MÚLTIPLES PELIGROS';
  } else {
    state = 'bajo';
    title = 'PELIGROS<br>DEL VERANO';
    text = 'Procesionaria inactiva, pero el verano trae sus propios riesgos: garrapatas, calor extremo, cristales en playas y comida envenenada. La app cubre todo el año.';
    footer = 'VIGENTE TODO EL AÑO';
  }

  heroEl.setAttribute('data-state', state);
  titleEl.innerHTML = title;
  textEl.textContent = text;
  footerEl.textContent = footer;
}

// === Calendario meses con destaque mes actual — Fase 2C ===
function renderAlertaMeses() {
  const meses = ['E','F','M','A','M','J','J','A','S','O','N','D'];
  const riesgos = ['alto','alto','alto','mod','mod','bajo','bajo','bajo','bajo','mod','mod','mod'];
  const nombres = ['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
  const mesActual = new Date().getMonth();

  const cont = document.getElementById('alertaMeses');
  const tag = document.getElementById('alertaMesActualLabel');
  if (!cont || !tag) return;

  cont.innerHTML = '';
  meses.forEach((letra, i) => {
    const cell = document.createElement('div');
    cell.className = 'mes mes-' + riesgos[i];
    if (i === mesActual) cell.classList.add('mes-current');
    cell.textContent = letra;
    cont.appendChild(cell);
  });

  tag.textContent = 'HOY · ' + nombres[mesActual];
}


