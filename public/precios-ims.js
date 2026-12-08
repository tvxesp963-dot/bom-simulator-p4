/* =====================================================================
   💲 Precios IMS (Admin del BOM Simulator) — 2026-12-03
   1) Descargar plantilla: todos los renglones de IMS P4 (planta4_inventario) e IMS P3 (planta3_inventario)
      con su PN y Descripción exactos + precio actual + (opcional) precio sugerido del listado SEA.
   2) El usuario llena "PRECIO NUEVO" solo donde quiere cambiar.
   3) Cargar plantilla llena: se busca cada renglón por Planta + ID del documento (y se valida que el PN cuadre),
      vista previa y, al confirmar, se escribe solo el campo precio. Lo vacío no se toca.
   Módulo aparte: no modifica ninguna función existente del BOM Simulator.
   ===================================================================== */
(function () {
  'use strict';
  var COLS = { P4: 'planta4_inventario', P3: 'planta3_inventario' };
  var lang = 'es';
  try { lang = localStorage.getItem('preciosImsLang') || 'es'; } catch (e) {}
  var TX = {
    es: { tit: '💲 Precios IMS (P4 y P3)', desc: 'Descarga la plantilla con los renglones exactos del IMS P4 y P3, llena la columna PRECIO NUEVO solo donde quieras cambiar y cárgala aquí. Lo que dejes vacío no se modifica.',
      sea: '1) Listado SEA (opcional, solo para precio sugerido)', seaBtn: '📎 Cargar listado SEA', seaOk: 'Listado SEA cargado: {n} números de parte',
      descBtn: '📥 Descargar plantilla', cargBtn: '📤 Cargar plantilla llena', leyendo: '⏳ Leyendo IMS P4 y P3...', listo: '✓ Plantilla descargada: {n} renglones',
      prev: 'Vista previa', cambia: 'Cambian', igual: 'Sin cambio', noEx: 'No existe en el IMS', noPn: 'PN no cuadra', inval: 'Precio inválido', aplicar: '✓ Aplicar {n} precios', cancelar: 'Cancelar',
      aplicando: '⏳ Guardando precios...', hecho: '✓ {n} precios guardados en el IMS · P4: {p4} · P3: {p3}', err: '❌ Error', sinCols: 'El archivo no es la plantilla (faltan columnas ID, Planta, PN o PRECIO NUEVO).', nada: 'No hay precios nuevos para aplicar.',
      conf: '¿Guardar {n} precios en el IMS?\n\nIMS P4: {p4}\nIMS P3: {p3}', planta: 'Planta', pn: 'PN', descr: 'Descripción', antes: 'Precio actual', nuevo: 'Precio nuevo', estado: 'Estado', mas: '... y {n} más', soloAdmin: 'Solo el administrador puede cambiar precios.' },
    en: { tit: '💲 IMS prices (P4 & P3)', desc: 'Download the template with the exact IMS P4 and P3 rows, fill NEW PRICE only where you want to change it and upload it here. Empty cells are not modified.',
      sea: '1) SEA list (optional, only for suggested price)', seaBtn: '📎 Load SEA list', seaOk: 'SEA list loaded: {n} part numbers',
      descBtn: '📥 Download template', cargBtn: '📤 Upload filled template', leyendo: '⏳ Reading IMS P4 and P3...', listo: '✓ Template downloaded: {n} rows',
      prev: 'Preview', cambia: 'Changing', igual: 'No change', noEx: 'Not in IMS', noPn: 'PN mismatch', inval: 'Invalid price', aplicar: '✓ Apply {n} prices', cancelar: 'Cancel',
      aplicando: '⏳ Saving prices...', hecho: '✓ {n} prices saved in IMS · P4: {p4} · P3: {p3}', err: '❌ Error', sinCols: 'The file is not the template (missing ID, Planta, PN or PRECIO NUEVO columns).', nada: 'No new prices to apply.',
      conf: 'Save {n} prices to IMS?\n\nIMS P4: {p4}\nIMS P3: {p3}', planta: 'Plant', pn: 'PN', descr: 'Description', antes: 'Current price', nuevo: 'New price', estado: 'Status', mas: '... and {n} more', soloAdmin: 'Only the administrator can change prices.' },
    ko: { tit: '💲 IMS 단가 (P4 및 P3)', desc: 'IMS P4/P3의 정확한 행이 담긴 템플릿을 다운로드하고, 변경할 곳에만 PRECIO NUEVO(새 단가)를 입력한 뒤 여기에 업로드하세요. 빈 칸은 변경되지 않습니다.',
      sea: '1) SEA 목록 (선택, 추천 단가용)', seaBtn: '📎 SEA 목록 불러오기', seaOk: 'SEA 목록 로드: 품번 {n}개',
      descBtn: '📥 템플릿 다운로드', cargBtn: '📤 작성한 템플릿 업로드', leyendo: '⏳ IMS P4 및 P3 읽는 중...', listo: '✓ 템플릿 다운로드: {n}행',
      prev: '미리보기', cambia: '변경', igual: '변경 없음', noEx: 'IMS에 없음', noPn: '품번 불일치', inval: '잘못된 단가', aplicar: '✓ 단가 {n}개 적용', cancelar: '취소',
      aplicando: '⏳ 단가 저장 중...', hecho: '✓ IMS에 단가 {n}개 저장됨 · P4: {p4} · P3: {p3}', err: '❌ 오류', sinCols: '템플릿 파일이 아닙니다 (ID, Planta, PN, PRECIO NUEVO 열 없음).', nada: '적용할 새 단가가 없습니다.',
      conf: 'IMS에 단가 {n}개를 저장하시겠습니까?\n\nIMS P4: {p4}\nIMS P3: {p3}', planta: '공장', pn: '품번', descr: '설명', antes: '현재 단가', nuevo: '새 단가', estado: '상태', mas: '... 외 {n}개', soloAdmin: '관리자만 단가를 변경할 수 있습니다.' }
  };
  function t(k, v) { var s = (TX[lang] && TX[lang][k]) || TX.es[k] || k; if (v) Object.keys(v).forEach(function (x) { s = s.replace('{' + x + '}', v[x]); }); return s; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nPN(s) { return String(s || '').trim().toUpperCase(); }
  function precioDe(i) { var v = i.precio != null ? i.precio : (i.precioUSD != null ? i.precioUSD : i.price); v = Number(v); return isNaN(v) ? null : v; }
  function f4(v) { return (v == null || v === '') ? '—' : '$' + Number(v).toFixed(4); }
  function num(v) { if (v === null || v === undefined || v === '') return null; if (typeof v === 'number') return v; var n = parseFloat(String(v).replace(/[$\s,]/g, '')); return isNaN(n) ? NaN : n; }

  var seaMap = null;      // PN → [{tipo, precio}]
  var pendiente = null;   // cambios listos para aplicar

  // ---------- Listado SEA (formato "Modelos activos SEA"): Main PN / Sub P/N / Type / Price ----------
  function leerSEA(file) {
    var rd = new FileReader();
    rd.onload = function (e) {
      try {
        var wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
        var map = {};
        wb.SheetNames.forEach(function (sn) {
          var r = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '' });
          var h = -1;
          for (var i = 0; i < Math.min(r.length, 10); i++) { var low = r[i].map(function (x) { return String(x).trim().toLowerCase(); }); if (low.indexOf('main pn') >= 0 && low.indexOf('price') >= 0) { h = i; break; } }
          if (h < 0) return;
          var hd = r[h].map(function (x) { return String(x).trim().toLowerCase(); });
          var cMain = hd.indexOf('main pn'), cSub = hd.indexOf('sub p/n'), cPr = hd.indexOf('price');
          var cT1 = hd.indexOf('type'), cT2 = hd.indexOf('type', cT1 + 1);
          for (var j = h + 1; j < r.length; j++) {
            var row = r[j], main = String(row[cMain] || '').trim(), sub = cSub >= 0 ? String(row[cSub] || '').trim() : '-', t2 = cT2 >= 0 ? String(row[cT2] || '').trim() : '-';
            var pr = num(row[cPr]); if (pr === null || isNaN(pr)) continue;
            var pn, tipo;
            if (sub === '' || sub === '-') { if (t2 && t2 !== '-') continue; pn = main; tipo = String(row[cT1] || '').trim(); }
            else if (/^PENDING$/i.test(sub)) continue;
            else { pn = sub; tipo = t2; }
            if (!pn) continue;
            var k = nPN(pn); map[k] = map[k] || [];
            var p4 = Math.round(pr * 10000) / 10000;
            if (!map[k].some(function (x) { return x.precio === p4 && x.tipo.toLowerCase() === tipo.toLowerCase(); })) map[k].push({ tipo: tipo, precio: p4 });
          }
        });
        seaMap = map;
        estado(t('seaOk', { n: Object.keys(map).length.toLocaleString('en-US') }), 'ok');
      } catch (err) { estado(t('err') + ': ' + err.message, 'err'); }
    };
    rd.readAsArrayBuffer(file);
  }
  function sugerido(pn) {
    var l = seaMap && seaMap[nPN(pn)]; if (!l || !l.length) return '';
    var precios = l.map(function (x) { return x.precio; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    if (precios.length === 1) return Number(precios[0].toFixed(4));
    var g = {}, ord = [];
    l.forEach(function (x) { var k = x.tipo.trim().toLowerCase(); if (!g[k]) { g[k] = { tipo: x.tipo.trim(), p: [] }; ord.push(k); } if (g[k].p.indexOf(x.precio) < 0) g[k].p.push(x.precio); });
    return '⚠ ' + ord.map(function (k) { var p = g[k].p.sort(function (a, b) { return a - b; }); return g[k].tipo + ' $' + p[0].toFixed(4) + (p.length > 1 ? '–' + p[p.length - 1].toFixed(4) + ' (' + p.length + ')' : ''); }).join(' / ');
  }

  // ---------- Leer IMS ----------
  async function leerIMS() {
    var out = [];
    for (var pl in COLS) {
      var snap = await db.collection(COLS[pl]).get();
      snap.forEach(function (d) { var x = d.data() || {}; out.push({ planta: pl, id: d.id, pn: x.pn || '', desc: x.desc || '', familia: x.familia || '', precio: precioDe(x) }); });
    }
    return out;
  }

  // ---------- Descargar plantilla ----------
  async function descargar() {
    if (!adminOk()) return;
    try {
      estado(t('leyendo'), 'run');
      var rows = await leerIMS();
      rows.sort(function (a, b) { return a.planta < b.planta ? 1 : a.planta > b.planta ? -1 : (nPN(a.pn) < nPN(b.pn) ? -1 : nPN(a.pn) > nPN(b.pn) ? 1 : (a.desc < b.desc ? -1 : 1)); });
      var head = ['Planta', 'PN', 'Descripción', 'Familia', 'Precio actual', 'Precio SEA sugerido', 'PRECIO NUEVO', 'ID (no modificar)'];
      var aoa = [head].concat(rows.map(function (r) { return [r.planta, r.pn, r.desc, r.familia, r.precio == null ? '' : r.precio, sugerido(r.pn), '', r.id]; }));
      var ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [{ wch: 7 }, { wch: 16 }, { wch: 34 }, { wch: 9 }, { wch: 13 }, { wch: 40 }, { wch: 15 }, { wch: 40 }];
      ws['!autofilter'] = { ref: 'A1:H' + aoa.length };
      var bd = { style: 'thin', color: { rgb: '999999' } }, borde = { top: bd, bottom: bd, left: bd, right: bd };
      for (var c = 0; c < head.length; c++) {
        var ref = XLSX.utils.encode_cell({ r: 0, c: c });
        ws[ref].s = { font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: c === 6 ? 'B45F06' : '1F3864' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, border: borde };
      }
      for (var r = 1; r < aoa.length; r++) {
        for (var c2 = 0; c2 < head.length; c2++) {
          var rf = XLSX.utils.encode_cell({ r: r, c: c2 });
          if (!ws[rf]) ws[rf] = { t: 's', v: '' };
          var st = { border: borde, alignment: { vertical: 'top' } };
          if (c2 === 4 || c2 === 6) ws[rf].z = '$0.0000';
          if (c2 === 5 && typeof ws[rf].v === 'number') ws[rf].z = '$0.0000';
          if (c2 === 6) st.fill = { fgColor: { rgb: 'FFF2CC' } };
          if (c2 === 7) st.font = { color: { rgb: '999999' }, sz: 8 };
          ws[rf].s = st;
        }
      }
      var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Precios IMS');
      XLSX.writeFile(wb, 'Plantilla_Precios_IMS_' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '.xlsx');
      estado(t('listo', { n: rows.length.toLocaleString('en-US') }), 'ok');
    } catch (err) { estado(t('err') + ': ' + err.message, 'err'); }
  }

  // ---------- Cargar plantilla llena ----------
  function cargar(file) {
    if (!adminOk()) return;
    var rd = new FileReader();
    rd.onload = async function (e) {
      try {
        var wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
        var r = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
        var hd = (r[0] || []).map(function (x) { return String(x).trim().toUpperCase(); });
        var cPl = hd.indexOf('PLANTA'), cPn = hd.indexOf('PN'), cNu = hd.indexOf('PRECIO NUEVO'), cId = -1;
        hd.forEach(function (h, i) { if (h.indexOf('ID') === 0) cId = i; });
        if (cPl < 0 || cPn < 0 || cNu < 0 || cId < 0) { estado(t('sinCols'), 'err'); return; }
        estado(t('leyendo'), 'run');
        var ims = await leerIMS(), porId = {};
        ims.forEach(function (x) { porId[x.planta + '|' + x.id] = x; });
        var res = { cambia: [], igual: 0, noEx: [], noPn: [], inval: [] };
        for (var i = 1; i < r.length; i++) {
          var row = r[i], v = num(row[cNu]);
          if (v === null) continue;
          var pl = String(row[cPl]).trim().toUpperCase(), id = String(row[cId]).trim(), pn = String(row[cPn]).trim();
          if (isNaN(v) || v < 0) { res.inval.push({ planta: pl, pn: pn, txt: String(row[cNu]) }); continue; }
          v = Math.round(v * 1000000) / 1000000;
          var it = porId[pl + '|' + id];
          if (!it) { res.noEx.push({ planta: pl, pn: pn }); continue; }
          if (nPN(it.pn) !== nPN(pn)) { res.noPn.push({ planta: pl, pn: pn, ims: it.pn }); continue; }
          if (it.precio != null && Math.abs(it.precio - v) < 0.000001) { res.igual++; continue; }
          res.cambia.push({ planta: pl, id: id, pn: it.pn, desc: it.desc, antes: it.precio, nuevo: v });
        }
        pendiente = res.cambia;
        mostrarPrevia(res);
      } catch (err) { estado(t('err') + ': ' + err.message, 'err'); }
    };
    rd.readAsArrayBuffer(file);
  }

  function mostrarPrevia(res) {
    var box = document.getElementById('pimsPrev'); if (!box) return;
    var kp = function (l, n, c) { return '<div style="flex:1;min-width:110px;background:rgba(255,255,255,.04);border:1px solid var(--border);border-radius:8px;padding:.5rem;text-align:center"><div style="font-size:10px;color:var(--text2)">' + l + '</div><div style="font-size:20px;font-weight:800;color:' + c + '">' + n.toLocaleString('en-US') + '</div></div>'; };
    var h = '<div style="font-weight:700;margin:.6rem 0 .4rem">' + t('prev') + '</div><div style="display:flex;gap:.5rem;flex-wrap:wrap;margin-bottom:.6rem">' +
      kp(t('cambia'), res.cambia.length, '#00e676') + kp(t('igual'), res.igual, 'var(--text2)') + kp(t('noEx'), res.noEx.length, '#ffb84d') + kp(t('noPn'), res.noPn.length, '#ff5252') + kp(t('inval'), res.inval.length, '#ff5252') + '</div>';
    var th = 'style="text-align:left;padding:4px 6px;border:1px solid var(--border);background:rgba(255,255,255,.06);font-size:11px"', td = 'style="padding:4px 6px;border:1px solid var(--border);font-size:11px"';
    if (res.cambia.length) {
      h += '<div style="max-height:300px;overflow:auto"><table style="border-collapse:collapse;width:100%"><tr><th ' + th + '>' + t('planta') + '</th><th ' + th + '>' + t('pn') + '</th><th ' + th + '>' + t('descr') + '</th><th ' + th + '>' + t('antes') + '</th><th ' + th + '>' + t('nuevo') + '</th></tr>' +
        res.cambia.slice(0, 200).map(function (c) { return '<tr><td ' + td + '>' + c.planta + '</td><td ' + td + '><b>' + esc(c.pn) + '</b></td><td ' + td + '>' + esc(c.desc) + '</td><td ' + td + '>' + f4(c.antes) + '</td><td ' + td + ' ><b style="color:#00e676">' + f4(c.nuevo) + '</b></td></tr>'; }).join('') + '</table></div>';
      if (res.cambia.length > 200) h += '<div style="font-size:11px;color:var(--text2)">' + t('mas', { n: res.cambia.length - 200 }) + '</div>';
    }
    var lst = function (titulo, l, fn) { return l.length ? '<div style="margin-top:.5rem;font-size:11px;color:#ffb84d"><b>' + titulo + ':</b> ' + l.slice(0, 30).map(fn).join(', ') + (l.length > 30 ? ' ' + t('mas', { n: l.length - 30 }) : '') + '</div>' : ''; };
    h += lst(t('noEx'), res.noEx, function (x) { return x.planta + ' ' + esc(x.pn); });
    h += lst(t('noPn'), res.noPn, function (x) { return x.planta + ' ' + esc(x.pn) + '≠' + esc(x.ims); });
    h += lst(t('inval'), res.inval, function (x) { return x.planta + ' ' + esc(x.pn) + ' (' + esc(x.txt) + ')'; });
    if (res.cambia.length) h += '<div style="margin-top:.7rem;display:flex;gap:.5rem"><button class="btn btn-primary btn-sm" id="pimsAplicar">' + t('aplicar', { n: res.cambia.length.toLocaleString('en-US') }) + '</button><button class="btn btn-secondary btn-sm" id="pimsCancelar">' + t('cancelar') + '</button></div>';
    else h += '<div style="margin-top:.5rem;font-size:12px;color:var(--text2)">' + t('nada') + '</div>';
    box.innerHTML = h;
    var ba = document.getElementById('pimsAplicar'); if (ba) ba.onclick = aplicar;
    var bc = document.getElementById('pimsCancelar'); if (bc) bc.onclick = function () { pendiente = null; box.innerHTML = ''; estado('', ''); };
    estado('', '');
  }

  async function aplicar() {
    if (!adminOk() || !pendiente || !pendiente.length) return;
    var cP4 = pendiente.filter(function (x) { return x.planta === 'P4'; }).length, cP3 = pendiente.filter(function (x) { return x.planta === 'P3'; }).length;
    if (!confirm(t('conf', { n: pendiente.length.toLocaleString('en-US'), p4: cP4.toLocaleString('en-US'), p3: cP3.toLocaleString('en-US') }))) return;
    var btn = document.getElementById('pimsAplicar'); if (btn) btn.disabled = true;
    try {
      estado(t('aplicando'), 'run');
      var u = (firebase.auth && firebase.auth().currentUser) ? firebase.auth().currentUser.email : 'admin', ts = new Date().toISOString();
      var batch = db.batch(), n = 0, total = 0, gP4 = 0, gP3 = 0;
      for (var i = 0; i < pendiente.length; i++) {
        var c = pendiente[i];
        batch.update(db.collection(COLS[c.planta]).doc(c.id), { precio: c.nuevo, precioActualizado: ts, precioPor: u });
        n++; total++; if (c.planta === 'P3') gP3++; else gP4++;
        if (n === 400) { await batch.commit(); batch = db.batch(); n = 0; }
      }
      if (n) await batch.commit();
      pendiente = null;
      document.getElementById('pimsPrev').innerHTML = '';
      estado(t('hecho', { n: total.toLocaleString('en-US'), p4: gP4.toLocaleString('en-US'), p3: gP3.toLocaleString('en-US') }), 'ok');
      alert(t('hecho', { n: total.toLocaleString('en-US'), p4: gP4.toLocaleString('en-US'), p3: gP3.toLocaleString('en-US') }));
    } catch (err) { estado(t('err') + ': ' + err.message, 'err'); if (btn) btn.disabled = false; }
  }

  function adminOk() {
    if (typeof adminAuthed !== 'undefined' && adminAuthed && typeof db !== 'undefined' && db) return true;
    alert(t('soloAdmin')); return false;
  }
  function estado(msg, tipo) {
    var el = document.getElementById('pimsEstado'); if (!el) return;
    el.style.color = tipo === 'err' ? '#ff5252' : (tipo === 'ok' ? '#00e676' : 'var(--text2)');
    el.textContent = msg || '';
  }

  // ---------- Tarjeta en Admin ----------
  function pintarCard() {
    var card = document.getElementById('pimsCard'); if (!card) return;
    var flag = function (l, c) { return '<img src="https://flagcdn.com/w40/' + c + '.png" data-l="' + l + '" title="' + l.toUpperCase() + '" style="width:28px;height:20px;border-radius:3px;cursor:pointer;object-fit:cover;' + (lang === l ? 'outline:2px solid #ffd666;opacity:1' : 'opacity:.45') + '">'; };
    card.innerHTML =
      '<div class="card-title" style="color:#ffd666;display:flex;align-items:center;gap:.5rem">' + t('tit') + '<span style="margin-left:auto;display:flex;gap:6px">' + flag('es', 'mx') + flag('en', 'us') + flag('ko', 'kr') + '</span></div>' +
      '<div style="font-size:11px;color:var(--text2);line-height:1.6;margin-bottom:.75rem">' + t('desc') + '</div>' +
      '<div style="font-size:11px;color:var(--text2);margin-bottom:.35rem">' + t('sea') + '</div>' +
      '<input type="file" id="pimsSeaIn" accept=".xlsx,.xls" style="display:none">' +
      '<input type="file" id="pimsTplIn" accept=".xlsx,.xls" style="display:none">' +
      '<div style="display:flex;gap:.5rem;flex-wrap:wrap">' +
        '<button class="btn btn-secondary btn-sm" id="pimsSeaBtn">' + t('seaBtn') + '</button>' +
        '<button class="btn btn-primary btn-sm" id="pimsDescBtn">' + t('descBtn') + '</button>' +
        '<button class="btn btn-primary btn-sm" id="pimsCargBtn">' + t('cargBtn') + '</button>' +
      '</div>' +
      '<div id="pimsEstado" style="margin-top:.6rem;font-size:12px"></div><div id="pimsPrev"></div>';
    card.querySelectorAll('img[data-l]').forEach(function (im) { im.onclick = function () { lang = im.getAttribute('data-l'); try { localStorage.setItem('preciosImsLang', lang); } catch (e) {} pintarCard(); }; });
    document.getElementById('pimsSeaBtn').onclick = function () { var i = document.getElementById('pimsSeaIn'); i.value = ''; i.click(); };
    document.getElementById('pimsSeaIn').onchange = function () { if (this.files[0]) leerSEA(this.files[0]); };
    document.getElementById('pimsDescBtn').onclick = descargar;
    document.getElementById('pimsCargBtn').onclick = function () { var i = document.getElementById('pimsTplIn'); i.value = ''; i.click(); };
    document.getElementById('pimsTplIn').onchange = function () { if (this.files[0]) cargar(this.files[0]); };
    if (seaMap) estado(t('seaOk', { n: Object.keys(seaMap).length.toLocaleString('en-US') }), 'ok');
  }
  function montar() {
    var panel = document.getElementById('adminPanel');
    if (!panel || document.getElementById('pimsCard')) return;
    var card = document.createElement('div');
    card.className = 'card'; card.id = 'pimsCard';
    card.style.cssText = 'margin-top:1rem;background:rgba(255,214,102,.05);border-color:rgba(255,214,102,.3)';
    panel.appendChild(card);
    pintarCard();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
  window.preciosIMS = { descargar: descargar, montar: montar };
})();
