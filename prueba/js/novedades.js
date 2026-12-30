// Aviso de año nuevo y novedades. Banner arriba de Rutina; al tocarlo se abre y adelanta lo que viene.
// Se apaga solo el 1 de febrero de 2027. Tras abrirlo se puede cerrar con la equis.
const CLAVE = 'pdli-novedades-2027', FIN = new Date(2027, 1, 1);
const lee = () => { try { return localStorage.getItem(CLAVE) || ''; } catch (_e) { return ''; } };
const pon = (v) => { try { localStorage.setItem(CLAVE, v); } catch (_e) { /* sin guardar */ } };
const CSS = `.home .dBp .nv + .cover:not(.is-manada){ height:calc(224px * var(--head-scale)); } .home .dBp .nv + .cover:not(.is-manada) .ctop{ padding-top:14px; }
.nv{ position:relative; display:flex; align-items:center; width:100%; min-height:76px; padding:env(safe-area-inset-top) 0 0; background:#D91B1D; color:#fff; overflow:hidden; }
.nv__a{ flex:1; display:flex; align-items:center; gap:12px; min-height:76px; padding:8px 12px 8px 94px; border:0; background:none; color:inherit; text-align:left; cursor:pointer; font:inherit; }
.nv__a:focus-visible,.nv__x:focus-visible{ outline:3px solid #fff; outline-offset:-5px; border-radius:12px; }
.nv b{ display:block; font:400 29px/1 'Bebas Neue',sans-serif; letter-spacing:.5px; text-transform:uppercase; } .nv small{ display:block; margin-top:3px; font:600 15px/1.25 Inter,sans-serif; }
.nv__f{ flex:none; width:36px; height:36px; margin-left:auto; border-radius:50%; background:#fff; color:#D91B1D; display:grid; place-items:center; } .nv__f svg{ width:20px; height:20px; }
.nv__i{ position:absolute; left:16px; bottom:8px; width:60px; height:60px; border-radius:50%; box-shadow:0 0 0 3px #fff; animation:nvlate 3.2s ease-in-out infinite; pointer-events:none; }
.nv__x{ flex:none; width:48px; height:48px; border:0; background:none; color:#fff; font:400 26px/1 Inter,sans-serif; cursor:pointer; } .nv--vista .nv__i{ animation:none; } .nv--vista .nv__f{ display:none; }
@keyframes nvlate{ 0%,60%,100%{ transform:none; } 68%{ transform:rotate(-12deg) scale(1.08); } 76%{ transform:rotate(12deg) scale(1.08); } 84%{ transform:rotate(-6deg); } }
.nvh{ position:fixed; inset:0; z-index:9990; margin:0; width:100%; height:100%; max-width:none; max-height:none; padding:0; border:0; background:rgba(0,0,0,.55); overflow:auto; } .nvh::backdrop{ background:none; }
.nvh__c{ position:relative; box-sizing:border-box; width:100%; max-width:480px; margin:max(24px,8vh) auto 0; padding:0 22px calc(26px + env(safe-area-inset-bottom)); border-radius:26px 26px 0 0; min-height:92vh; background:#F5EFE0; color:#1A1A1A; font:500 17px/1.45 Inter,sans-serif; animation:nvsube .32s ease-out; } @keyframes nvsube{ from{ transform:translateY(60px); opacity:0; } }
.nvh__t{ margin:0 -22px; padding:26px 22px 0; border-radius:26px 26px 0 0; background:#D91B1D; color:#fff; overflow:hidden; display:flex; align-items:flex-end; gap:4px; min-height:150px; } .nvh__t h2{ flex:1; text-transform:uppercase; margin:0; padding-bottom:22px; font:400 62px/.9 'Bebas Neue',sans-serif; color:#fff; } .nvh__t img{ width:104px; height:104px; margin:0 4px 24px 0; border-radius:50%; box-shadow:0 0 0 4px #fff; }
.nvh p{ margin:18px 0 0; } .nvh h3{ text-transform:uppercase; margin:24px 0 0; font:400 32px/1 'Bebas Neue',sans-serif; color:#1A1A1A; } .nvh ul{ list-style:none; margin:14px 0 0; padding:0; display:grid; gap:14px; } .nvh li{ display:grid; grid-template-columns:46px 1fr; gap:14px; align-items:center; } .nvh li>i{ display:grid; place-items:center; width:46px; height:46px; border-radius:14px; background:#6B7A3A; color:#fff; } .nvh li>i svg{ width:26px; height:26px; } .nvh li b{ display:block; } .nvh li span{ color:#4a433a; font-size:16px; }
.nvh__ok{ display:block; width:100%; min-height:56px; margin-top:26px; border:0; border-radius:16px; background:#D91B1D; color:#fff; font:700 18px Inter,sans-serif; box-shadow:0 4px 0 #A31214; cursor:pointer; } .nvh__ok:focus-visible{ outline:3px solid #1A1A1A; outline-offset:3px; } .nvh__e{ color:#4a433a; font-size:15px; }`;
const ic = (d) => `<i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${d}</svg></i>`;
const HOJA = `<div class="nvh__c"><div class="nvh__t"><h2 id="nvh-t">¡Feliz 2027!</h2><img src="./img/logo.png" alt=""></div>
<p>Gracias por este año entrenando con nosotros. Y una caricia a vuestro perro de nuestra parte.</p>
<h3>La app va a cambiar</h3><p style="margin-top:8px">Llevamos tiempo preparándolo. Esto es un adelanto:</p>
<ul><li>${ic('<path d="M8 5v14l11-7z"/>')}<div><b>Entrenar, más fácil</b><span>La app os guía, ejercicio a ejercicio.</span></div></li>
<li>${ic('<rect x="3" y="5" width="13" height="14" rx="3"/><path d="M16 10l5-3v10l-5-3"/>')}<div><b>Vídeos que lo explican</b><span>Para ver cómo se hace antes de empezar.</span></div></li>
<li>${ic('<circle cx="8" cy="9" r="3"/><circle cx="17" cy="10" r="2.500"/><path d="M2.500 19c.5-3.500 2.700-5 5.500-5s5 1.500 5.500 5M15 14.500c3 0 5 1.300 5.500 4"/>')}<div><b>Un sitio para la manada</b><span>Fotos, desafíos y paseos, solo entre familias de Perros de la Isla.</span></div></li>
<li>${ic('<path d="M12 6c-2-1.500-5-2-9-2v14c4 0 7 .5 9 2 2-1.500 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14"/>')}<div><b>Guías con más vida</b><span>Para leer o ver en vídeo, a vuestro ritmo.</span></div></li></ul>
<p><b>Y una sorpresa más</b>, que todavía no os contamos. Estad atentos.</p><button type="button" class="nvh__ok">¡Qué ganas!</button><p class="nvh__e">El equipo de Perros de la Isla</p></div>`;
function abre(barra) {
    const d = document.createElement('dialog'); d.className = 'nvh'; d.setAttribute('aria-labelledby', 'nvh-t'); d.innerHTML = HOJA; document.body.append(d); d.showModal(); d.scrollTop = 0;
    const cierra = () => d.close(); d.querySelector('.nvh__ok').onclick = cierra; d.addEventListener('click', (e) => { if (e.target === d) cierra(); }); d.addEventListener('close', () => d.remove());
    if (!lee()) { pon('vista'); pinta(barra); }
}
function pinta(barra) {
    const v = lee(); barra.classList.toggle('nv--vista', !!v);
    barra.innerHTML = `<img class="nv__i" src="./img/logo.png" alt=""><button type="button" class="nv__a"><span><b>¡Feliz 2027!</b><small>Se viene algo nuevo</small></span><span class="nv__f" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></span></button>${v ? '<button type="button" class="nv__x" aria-label="Quitar este aviso">×</button>' : ''}`;
    barra.querySelector('.nv__a').onclick = () => abre(barra); const x = barra.querySelector('.nv__x'); if (x) x.onclick = () => { pon('quitada'); barra.remove(); };
}
export function novedades() {
    const tab = document.getElementById('tab-rutina'); if (!tab || lee() === 'quitada' || Date.now() >= FIN) return;
    const s = document.createElement('style'); s.textContent = CSS; document.head.append(s);
    const barra = document.createElement('div'); barra.className = 'nv'; tab.prepend(barra); pinta(barra);
}
novedades();
