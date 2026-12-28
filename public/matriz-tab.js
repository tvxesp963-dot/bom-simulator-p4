/* matriz-tab.js — pone la pestaña "🧩 Matriz de envío" al lado de Plan Forecast en el BOM Simulator.
   Solo muestra matriz-envio.html (página independiente). No cambia ninguna función del simulador. v2026.12.23-r1 */
(function () {
  'use strict';
  var TX = { es: '🧩 Matriz de envío', en: '🧩 Shipping matrix', ko: '🧩 출하 매트릭스' };
  function lang() { try { return localStorage.getItem('autoChkLang') || 'es'; } catch (e) { return 'es'; } }
  function poner() {
    var admin = document.getElementById('tab-admin');
    if (document.getElementById('tab-matriz') || !admin || !admin.parentNode || typeof window.goTab !== 'function') return;
    var fc = document.getElementById('tab-fcst'), tab = document.createElement('div'), pag = document.createElement('div'), ref = document.getElementById('page-admin');
    tab.className = 'tab'; tab.id = 'tab-matriz'; tab.textContent = TX[lang()] || TX.es; tab.onclick = function () { window.goTab('matriz'); };
    admin.parentNode.insertBefore(tab, fc ? fc.nextSibling : admin);
    pag.className = 'page'; pag.id = 'page-matriz'; pag.style.padding = '0';
    if (ref && ref.parentNode) ref.parentNode.insertBefore(pag, ref); else document.body.appendChild(pag);
    var og = window.goTab;
    window.goTab = function (n) {
      var r = og.apply(this, arguments);
      // La página se carga hasta que se abre la pestaña y se quita al salir: así no gasta lecturas de Firebase cuando no se usa
      if (n === 'matriz' && window.puedeVerModulo('matriz')) { if (!pag.firstChild) pag.innerHTML = '<iframe src="matriz-envio.html" title="Matriz de envío" allow="clipboard-write; web-share" style="border:0;width:100%;height:calc(100vh - 110px);display:block;background:#eef1f6"></iframe>'; }
      else if (pag.firstChild) pag.innerHTML = '';
      return r;
    };
    var ocultar = function () { tab.style.display = window.puedeVerModulo('matriz') ? '' : 'none'; };
    ocultar();
    if (typeof window.activarModoSoloSimulador === 'function') { var oa = window.activarModoSoloSimulador; window.activarModoSoloSimulador = function () { var r = oa.apply(this, arguments); ocultar(); return r; }; }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', poner); else poner();
})();
