/* =====================================================================
   BOM Simulator — Selector de color de pantalla (tema)
   Archivo nuevo: no cambia ninguna función existente. Solo cambia las
   variables de color (--bg, --text, --accent…) que ya usa toda la app.
   La elección se guarda en este navegador (localStorage 'bomTema').
   ===================================================================== */
(function () {
  'use strict';
  var TEMA_VERSION = 'v2026.12.14-r1';
  var KEY = 'bomTema';

  var TEMAS = {
    oscuro: { es: 'Oscuro (actual)', en: 'Dark (current)', ko: '다크 (현재)', muestra: '#080c18', vars: null },
    marino: { es: 'Azul marino', en: 'Navy blue', ko: '네이비', muestra: '#0b1f3a',
      vars: { bg: '#0a1830', bg2: '#0f2242', bg3: '#152c52', bg4: '#1c3863', border: '#22406e', border2: '#2b4f85', text: '#e3ecfb', text2: '#8fa6cf', text3: '#4a6390' } },
    grafito: { es: 'Gris grafito', en: 'Graphite gray', ko: '그래파이트', muestra: '#1e2126',
      vars: { bg: '#16181c', bg2: '#1e2126', bg3: '#262a30', bg4: '#30353d', border: '#343a43', border2: '#414955', text: '#e6e8eb', text2: '#9aa3ae', text3: '#5c6470', accent: '#5fb0ff' } },
    verde: { es: 'Verde bosque', en: 'Forest green', ko: '포레스트 그린', muestra: '#0e2019',
      vars: { bg: '#0a1712', bg2: '#0e2019', bg3: '#132a21', bg4: '#1a362b', border: '#1f4033', border2: '#295240', text: '#e0f2ea', text2: '#8fb8a6', text3: '#4c7564' } },
    claro: { es: 'Claro', en: 'Light', ko: '라이트', muestra: '#f4f6fa', claro: true,
      vars: { bg: '#f4f6fa', bg2: '#ffffff', bg3: '#eef1f6', bg4: '#e4e9f1', border: '#d5dce8', border2: '#c3cdde', text: '#1c2433', text2: '#566279', text3: '#8a95a8',
        accent: '#1565c0', accent2: '#1a6fd4', accent3: '#0d4a99', green: '#0a8f4a', green2: '#08753c', red: '#d32f2f', amber: '#b26a00', cyan: '#00838f', purple: '#6a3fc1', teal: '#00838f' } }
  };

  // En el tema Claro, los colores fijos (escritos directo en la pantalla) se ajustan para que se lean sobre blanco
  var CSS_CLARO = [
    '[style*="background:#0d1220"],[style*="background:#1a1f2b"],[style*="background:#1b2436"],[style*="background:#111827"],[style*="background:#0b0e14"],[style*="background:#102238"]{background:var(--bg2)!important}',
    '[style*="background:#0f2a1c"]{background:#e8f5e9!important}',
    '[style*="background:#0f1e2a"]{background:#e3f2fd!important}',
    '[style*="color:#00e676"]{color:#0a8f4a!important}',
    '[style*="color:#4da6ff"]{color:#1565c0!important}',
    '[style*="color:#ffb300"],[style*="color:#ffaa00"]{color:#b26a00!important}',
    '[style*="color:#ff4444"]{color:#d32f2f!important}',
    '[style*="color:#00e5ff"]{color:#00838f!important}',
    '[style*="color:#dde3f5"],[style*="color:#fff;"],[style*="color:#ffffff"]{color:var(--text)!important}',
    '.topbar::after{opacity:.25}',
    'table th{color:var(--text2)}'
  ].join('\n');

  function lang() { try { return localStorage.getItem('autoChkLang') || 'es'; } catch (e) { return 'es'; } }
  var TXT = {
    es: { titulo: 'Color de pantalla', btn: '🎨 Color' },
    en: { titulo: 'Screen color', btn: '🎨 Color' },
    ko: { titulo: '화면 색상', btn: '🎨 색상' }
  };
  function tx(k) { return (TXT[lang()] || TXT.es)[k]; }
  function actual() { var t = 'oscuro'; try { t = localStorage.getItem(KEY) || 'oscuro'; } catch (e) {} return TEMAS[t] ? t : 'oscuro'; }

  function aplicar(id) {
    var T = TEMAS[id] || TEMAS.oscuro, st = document.getElementById('bomTemaCss');
    if (!st) { st = document.createElement('style'); st.id = 'bomTemaCss'; document.head.appendChild(st); }
    var css = '';
    if (T.vars) {
      css += ':root{' + Object.keys(T.vars).map(function (k) { return '--' + k + ':' + T.vars[k]; }).join(';') + '}';
      css += 'body{background:var(--bg);color:var(--text)}';
    }
    if (T.claro) css += '\n' + CSS_CLARO;
    st.textContent = css;
    document.documentElement.setAttribute('data-bom-tema', id);
  }

  function guardar(id) { try { localStorage.setItem(KEY, id); } catch (e) {} aplicar(id); pintarMenu(); }

  function pintarMenu() {
    var m = document.getElementById('bomTemaMenu'); if (!m) return;
    var a = actual(), l = lang();
    m.innerHTML = '<div style="font-size:11px;font-weight:700;color:var(--text2);margin-bottom:6px">' + tx('titulo') + '</div>' +
      Object.keys(TEMAS).map(function (id) {
        var T = TEMAS[id];
        return '<div onclick="bomTema(\'' + id + '\')" style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;cursor:pointer;font-size:12px;' +
          (id === a ? 'background:var(--bg4);font-weight:700' : '') + '"><span style="width:16px;height:16px;border-radius:4px;border:1px solid var(--border2);background:' + T.muestra + '"></span>' +
          (T[l] || T.es) + (id === a ? ' ✓' : '') + '</div>';
      }).join('') +
      '<div style="font-size:10px;color:var(--text3);margin-top:6px;text-align:right">' + TEMA_VERSION + '</div>';
  }

  function ponerBoton() {
    if (document.getElementById('bomTemaBtn')) return;
    var salir = null;
    document.querySelectorAll('.topbar button').forEach(function (b) { if (/doLogoutBom/.test(b.getAttribute('onclick') || '')) salir = b; });
    if (!salir) return;
    var cont = document.createElement('span');
    cont.style.cssText = 'position:relative;display:inline-block';
    cont.innerHTML = '<button id="bomTemaBtn" class="btn btn-secondary btn-sm" type="button" title="' + tx('titulo') + '">' + tx('btn') + '</button>' +
      '<div id="bomTemaMenu" style="display:none;position:absolute;right:0;top:calc(100% + 6px);min-width:190px;background:var(--bg2);border:1px solid var(--border2);border-radius:10px;padding:8px;box-shadow:0 8px 24px rgba(0,0,0,.35);z-index:500;color:var(--text)"></div>';
    salir.parentNode.insertBefore(cont, salir);
    var btn = document.getElementById('bomTemaBtn'), menu = document.getElementById('bomTemaMenu');
    btn.addEventListener('click', function (e) { e.stopPropagation(); btn.textContent = tx('btn'); pintarMenu(); menu.style.display = menu.style.display === 'none' ? 'block' : 'none'; });
    document.addEventListener('click', function (e) { if (!cont.contains(e.target)) menu.style.display = 'none'; });
    // Versión de la app visible junto al logo (regla: toda app muestra su versión)
    var logo = document.querySelector('.tb-logo');
    if (logo && window.BOM_VERSION && !document.getElementById('bomVersionBadge')) {
      var v = document.createElement('span'); v.id = 'bomVersionBadge';
      v.style.cssText = 'font-size:10px;font-weight:600;margin-left:8px;padding:1px 7px;border-radius:10px;border:1px solid var(--border2);color:var(--text2);vertical-align:middle;font-family:DM Sans,sans-serif;letter-spacing:0';
      v.textContent = window.BOM_VERSION; logo.appendChild(v);
    }
  }

  window.bomTema = function (id) { guardar(id); };
  aplicar(actual()); // antes de pintar, para que no parpadee
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ponerBoton); else ponerBoton();
  try { console.log('[Tema] ' + TEMA_VERSION + ' — tema actual: ' + actual()); } catch (e) {}
})();
