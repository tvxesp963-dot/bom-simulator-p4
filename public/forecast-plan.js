/* ============================================================================
   PLAN FORECAST — BOM Simulator P4
   Pestaña nueva "📈 Plan Forecast". Arma el PRIMER PASO del plan de producción desde el Forecast de Dallas
   (en vez del Excel de PO Balance). Todo lo que sigue (Simulador, Consolidado, plan por día, pisos, P1) no cambia.
   1) Lee el Forecast (hoja con "Row Labels", Top Model, SEA OH y semanas).
   2) Cubre cada código con SEA OH (Dallas) + lo que salió/está saliendo en ShipQR desde el corte.
   3) Lo que no se cubre (incluye el REMANENTE de semanas anteriores) se reparte por semana a la capacidad
      instalada: ASSY manda; medio proceso = Zhongke primero y las rígidas cubren lo que falte (Top y Bot).
   4) Genera el PO Balance de la semana y lo carga al Simulador con el mismo lector de siempre (cargarPlanMultiExcel).
   - Guarda cada Forecast nuevo en Firestore (forecast_plan_hist) para comparar sube / baja / nuevo / desaparece.
   - Lecturas de Firestore: historial (máx. 10 docs) y ShipQR solo desde la fecha del corte (con caché 10 min).
   ES / EN / KO (comparte el idioma del Autochequeo).
   ============================================================================ */
(function () {
  'use strict';
  if (window.__fpCargado) return;
  window.__fpCargado = true;
  // ===== VERSIÓN: subir en cada cambio para confirmar en pantalla que ya se aplicó (Ctrl+F5) =====
  var FP_VERSION = 'v2026.12.16-r3';
  var FP_VERSION_NOTA = 'El Pulp Tray toma solo el Forecast ya cargado (también al refrescar); Pulp Tray: pedir a más tardar = semana de producción − entrega del proveedor (misma regla y ajuste que la pestaña Pulp Tray); Etiqueta visible "este plan" bajo la semana del plan; Cambios vs Forecast anterior por familia con semanas en columnas (antes / ahora) y hoja en Excel; Target desglosado: remanente + demanda de la semana + adelanto, con tope de capacidad; contenedor: pallets y peso vs 56 pallets/56,130 lb por contenedor (ajustable); al cargar el Forecast corre también el Pulp Tray; remanente/pendiente semana anterior prioridad 1 dentro de la capacidad; familias plegables; historial; transición manual';
  window.FP_VERSION = FP_VERSION;
  try { console.log('[Plan Forecast] ' + FP_VERSION + ' — ' + FP_VERSION_NOTA); } catch (e) {}

  var T = {
    es: {
      btn: '📈 Plan Forecast', titulo: '📈 Plan de producción según Forecast de Dallas',
      pasos: '1) Carga el Forecast  →  2) Revisa hasta dónde cubre SEA OH + envío  →  3) Revisa el plan a capacidad  →  4) "Iniciar plan" carga el PO Balance al Simulador (lo demás sigue igual).',
      cargar: '📂 Cargar Forecast (Excel)', recalc: '🔄 Recalcular (ShipQR al momento)', excel: '⬇ Excel completo', excelPO: '⬇ PO Balance (Excel)', excelOk: '✅ Excel descargado (el nombre lleva fecha y hora de descarga).', excelErr: '❌ No se pudo armar el Excel: ', iniciar: '▶ Iniciar plan con este PO Balance',
      archivo: 'Forecast', guardadoPor: 'cargado', envioDesde: 'Envío ShipQR contado desde', envioAyuda: 'Todo pallet de ShipQR creado desde esta fecha y hora (embarcado o no) se suma al SEA OH. Por defecto: el corte del sábado 1:00 pm de hace dos envíos.',
      semPlan: 'Semana de producción del plan', sale: 'sale', cubre: 'cubre',
      adelantar: 'Adelantar hasta', sinLimite: 'sin límite', semanas: function (n) { return n + ' semana' + (n === 1 ? '' : 's'); },
      assy: 'ASSY pzas/día', dias: 'Días/semana', rig: 'Rígidas', maqs: 'máquinas', pzsDia: 'pzas/día c/u', zk: 'Zhongke', zkDia: 'pzas/día c/u',
      zkTop: 'Top', zkTopBot: 'Top y Bot', zk1Nota: 'ZK1 hace Top de los modelos marcados con Zhongke en el master de máquinas.',
      capSem: 'Capacidad semana', juegos: 'juegos',
      secCfg: 'Semana y capacidades', nAlertas: function (n) { return n + ' alerta' + (n === 1 ? '' : 's'); }, resFc: function (n, f, r) { return n + ' códigos · falta ' + f + ' pzas · remanente ' + r; }, resSub: function (n) { return n + ' modelos con inventario revisado'; }, resPlan: function (a, c) { return 'Semana del plan: ASSY ' + a + ' / ' + c; }, resTarde: function (n) { return n + ' semanas con atraso'; }, resPO: function (n, q) { return n + ' modelos · ' + q + ' pzas'; },
      secCambios: 'Cambios contra el Forecast anterior', primero: 'ℹ Este es el primer Forecast guardado: desde la siguiente carga verás qué sube, baja, es nuevo o desaparece.',
      comp: 'Comparando contra', regla: 'Significativo = cambia 20% o más y al menos 1,000 pzas.', sinSig: '✓ Sin cambios significativos', sig: function (n) { return '⚠ ' + n + ' cambios significativos'; },
      sube: '▲ Sube', baja: '▼ Baja', nuevo: '★ Nuevo', desap: '✕ Desaparece', igual: '= Igual', todas: 'Todas', menores: function (n) { return 'Ver cambios menores (' + n + ')'; },
      cCols: ['Cambio', 'Código', 'Modelo', 'Semana', 'Antes', 'Ahora', 'Dif.'],
      soloSig: 'Solo cambios significativos', cCod: 'Familia / Código / Modelo', cTotal: 'Dif. total', nCod: function (n) { return n + ' código' + (n === 1 ? '' : 's'); }, enTodas: 'todas las semanas', cAyuda: 'Cada semana: arriba el Forecast anterior (gris), abajo el actual. Rojo = sube, verde = baja.', sinCambios: 'Sin cambios.',
      secFc: 'Forecast y cobertura (SEA OH + envío ShipQR)',
      fCols: ['Row Labels', 'Top Model', 'Descripción', 'SEA OH', '(+) Envío', '= Cubierto'], fRem: 'Remanente', fFalta: 'Falta total', fCambio: 'Cambio', total: 'Total',
      leyCub: 'Cubierto', leyPar: 'Cubre una parte', leyNo: 'No cubierto (se produce)', leyRem: 'Remanente: ya debió llegar', leyCambio: '▲▼ = cambió vs Forecast anterior (pasa el mouse para ver el antes)',
      faltaX: function (n) { return 'falta ' + n; }, antes: 'Antes', estePlan: '← este plan', estePlanCorto: 'este plan',
      secAlert: 'Alertas', alertOk: '✓ Con esta capacidad se cubre todo el Forecast a tiempo.',
      alertRem: function (n) { return 'Remanente de semanas anteriores: ' + n + ' pzas (entra primero en el plan).'; },
      alertLate: function (w, n, lim) { return w + ': no llegan a tiempo ' + n + ' pzas · limita ' + lim; },
      secPlan: 'Plan semanal a capacidad instalada',
      pCols: ['Producción', 'Sale', 'Cubre', 'Remanente', 'Pide Dallas', 'ASSY', 'Adelantado', 'Top de inventario', 'Bot de inventario', 'Top ZK', 'Bot ZK', 'Top rígidas', 'Bot rígidas', 'Rígidas usadas', 'Strip que hace P1', 'Bundle que hace P3', 'Pulp Tray a pedir', 'No llega a tiempo'],
      masSem: function (n) { return '…y ' + n + ' semanas más con atraso (ver Plan semanal).'; },
      secSub: 'Sub-ítems del pre-kit ya hechos (IMS)', subNota: 'Se gastan primero, en el orden del plan. Un mismo N° de parte que usan varios modelos se cuenta una sola vez. Bundle en P3 es solo informativo (lo disponible para ASSY es el de P4 / ShipQR).',
      sCols: ['Top Model', 'Top (Gift Box)', 'Bot (Lower Box)', 'Strip', 'Bundle P4', 'Bundle en P3', 'Pulp Tray', 'Strip: P1 debe producir desde', 'Bundle: P3 debe producir desde', 'Pulp Tray: pedir a más tardar'],
      dudoso: function (x) { return x === 'varios' ? '⚠ varias piezas en el BOM (no se descuenta)' : '— no está en el BOM'; }, alcanza: 'alcanza todo el horizonte',
      alertStrip: function (w, n) { return 'Strip: P1 debe producir ' + n + ' pzas para la semana ' + w + ' (el inventario ya no alcanza).'; },
      alertBun: function (w, n) { return 'Bundle: P3 debe producir ' + n + ' pzas para la semana ' + w + ' (el inventario ya no alcanza).'; },
      alertPulp: function (w, n, o) { return 'Pulp Tray: pedir ' + n + ' pzas para la semana ' + w + ', a más tardar ' + o + ' (el inventario ya no alcanza para los Bottom que se hacen en máquina).'; },
      imsEdad: function (m) { return 'Inventario IMS actualizado hace ' + m + ' min'; }, imsNunca: 'Inventario IMS sin sincronizar: presiona "Sync IMS" arriba y luego Recalcular',
      secPO: 'PO Balance de la semana (entra al flujo actual)',
      oCols: ['#', 'Familia / Top Model', 'Code(s)', 'Semana Dallas más urgente', 'Pendiente plan anterior', 'Remanente', 'Esta semana (target)', 'Semana siguiente', 'Impresión P1 (2 semanas)', 'PO Balance total'],
      cargarMan: '📂 PO Balance manual (transición)', manAyuda: 'Transición: lee tu Excel manual (modelo, code, PO Balance, Ship, Diff, Issue); su pendiente entra al plan como remanente con prioridad 1.', manFormato: 'No encontré el formato del PO Balance manual (renglón con "modelo" y "code").',
      secTrans: 'Transición: PO Balance manual vs Forecast', transNota: 'El pendiente manual = Diff (PO Balance − Ship) entra al plan como REMANENTE con prioridad 1 (sin contarlo doble si el Forecast también lo pide). Los que no vienen en el Forecast entran al final (desmarca si no van). Archivo:', quitarMan: 'Quitar archivo manual',
      resTrans: function (n, q) { return n + ' modelos · pendiente manual ' + q; }, resTransAl: function (a, b) { return a + ' con Forecast menor · ' + b + ' no vienen en el Forecast'; }, resTransOk: 'todo cuadra',
      trCols: ['Modelo (manual)', 'Code', 'PO Balance', 'Ship', 'Pendiente (Diff)', 'Issue', 'Forecast esta semana', 'Forecast 2 semanas', 'Estado'],
      trRem: '✅ Agregado como remanente (prioridad 1) · el Forecast también lo pide', trAparte: function (n) { return '➕ Agregado como remanente (prioridad 1) · ' + n + ' aparte: el Forecast ya no lo pide'; },
      trOk: '✅ Lo cubre esta semana', trDos: '🟦 Lo cubre en 2 semanas', trMenos: '⚠ Forecast pide menos (Dallas ya no lo necesita)', trNo: '❌ No viene en el Forecast', trSin: '— Sin pendiente',
      pendTitMan: 'De tu PO Balance manual: Diff (PO Balance − Ship), con su Issue.',
      famClic: 'Clic para abrir / cerrar la familia', abrirFam: 'Abrir todas las familias', cerrarFam: 'Cerrar todas las familias', agregarPO: 'Agregar al PO Balance', etiqManual: 'manual',
      secHist: 'Historial de Forecast y PO Balance', resHist: function (a, b) { return a + ' Forecast guardados · ' + b + ' PO Balance generados'; }, histNota: 'Cada Forecast distinto que se carga queda guardado en Firebase (no se borra). Cada vez que presionas "Iniciar plan" se guarda el PO Balance generado.',
      hCols: ['Cargado', 'Archivo', 'Por', 'Semanas', 'Códigos', 'Total Forecast', ''], actual: 'actual', compararCon: 'comparar contra este', histPO: 'PO Balance generados', hpCols: ['Fecha', 'Semana', 'Forecast', 'Modelos', 'Total semana', 'Por'],
      enPiso: 'En piso', embarcado: 'Embarcado', emb: 'Emb.',
      pendTit: 'Plan cargado hoy en el Simulador: target − producido (ShipQR). Si Dallas todavía lo necesita, ya viene incluido en "Esta semana".',
      variantes: function (n) { return n + ' variante' + (n === 1 ? '' : 's'); },
      secP1: 'Planta 1: impresión y corte por familia (mínimo 2 semanas)', resP1: function (n, q) { return n + ' materiales · ' + q + ' pzas a pedir a P1'; },
      p1Nota: 'Mismo cálculo del Consolidado Pedidos (IMS P4 + IMS P3, código + descripción, Chip Board Virgen + Ranurado juntos, pools compartidos) con las cantidades de este plan: semana del plan + la siguiente. Agrupado por familia para imprimir en una sola corrida. "A pedir" lleva el mismo margen del Consolidado.',
      secMat: 'Otros materiales del plan (P3, P4, Aliber) — 2 semanas', matNota: 'Mismo cálculo del Consolidado Pedidos con las cantidades de este plan (semana del plan + la siguiente).',
      matCols: ['N° parte', 'Material', 'Lo usan', 'Falta', 'Falta 2 semanas', 'Inventario', 'A pedir'], matOk: '✓ Sin faltantes', matErr: 'No se pudo correr el Consolidado (revisa que el BOM esté cargado).',
      totalSem: 'Total', limASSY: 'ASSY', limMedio: 'medio proceso',
      confirmar: function (n, w) { return '▶ INICIAR PLAN DESDE FORECAST\n\nSe cargarán ' + n + ' modelo(s) para la semana ' + w + ' como si fuera el Excel de PO Balance.\nEsto REEMPLAZA el plan actual del Simulador (igual que cargar un Excel nuevo).\n"Producción cuenta desde" queda en este momento.\n\n¿Continuar?'; },
      cargado: '✅ Plan cargado al Simulador. Revisa la pestaña Simulador y publica al piso cuando estés listo.',
      sinBom: 'Primero carga un BOM en el simulador.', formato: 'No encontré el formato del Forecast (renglón con "Row Labels", "SEA OH" y semanas).',
      sinDatos: 'El Forecast no trae códigos GH90 con cantidad.', leyendo: '⏳ Leyendo ShipQR y calculando...', error: 'No se pudo calcular: ',
      vacio: 'Carga el Excel del Forecast para empezar.', shipErr: '⚠ No se pudo leer ShipQR: se calculó SIN restar el envío.',
      omitidos: function (n) { return n + ' renglones que no son de producción (Pad Sheet, manuales) se omitieron — ver'; },
      dormidos: function (n) { return '💤 En segundo plano: ' + n + ' renglones que por ahora no se planean (solo Unit Box) — se guardan, ver'; },
      noBom: function (s) { return '⚠ No están en el BOM cargado (se mandan con su Top Model; revisa el aviso del Simulador): ' + s; },
      nadaPO: 'No hay nada que producir en la semana del plan.', histErr: '⚠ No se pudo leer/guardar el historial: ', cargandoH: '⏳ Buscando Forecast guardados…'
    },
    en: {
      btn: '📈 Forecast Plan', titulo: '📈 Production plan from the Dallas Forecast',
      pasos: '1) Load the Forecast  →  2) Check how far SEA OH + shipment covers  →  3) Check the plan at capacity  →  4) "Start plan" loads the PO Balance into the Simulator (everything else stays the same).',
      cargar: '📂 Load Forecast (Excel)', recalc: '🔄 Recalculate (live ShipQR)', excel: '⬇ Full Excel', excelPO: '⬇ PO Balance (Excel)', excelOk: '✅ Excel downloaded (file name has download date and time).', excelErr: '❌ Could not build the Excel: ', iniciar: '▶ Start plan with this PO Balance',
      archivo: 'Forecast', guardadoPor: 'loaded', envioDesde: 'ShipQR shipment counted since', envioAyuda: 'Every ShipQR pallet created since this date and time (shipped or not) is added to SEA OH. Default: the Saturday 1:00 pm cut two shipments ago.',
      semPlan: 'Plan production week', sale: 'ships', cubre: 'covers',
      adelantar: 'Build ahead up to', sinLimite: 'no limit', semanas: function (n) { return n + ' week' + (n === 1 ? '' : 's'); },
      assy: 'ASSY pcs/day', dias: 'Days/week', rig: 'Rigid', maqs: 'machines', pzsDia: 'pcs/day each', zk: 'Zhongke', zkDia: 'pcs/day each',
      zkTop: 'Top', zkTopBot: 'Top and Bot', zk1Nota: 'ZK1 makes Top for the models marked Zhongke in the machine master.',
      capSem: 'Week capacity', juegos: 'sets',
      secCfg: 'Week and capacities', nAlertas: function (n) { return n + ' alert' + (n === 1 ? '' : 's'); }, resFc: function (n, f, r) { return n + ' codes · short ' + f + ' pcs · carry-over ' + r; }, resSub: function (n) { return n + ' models with stock checked'; }, resPlan: function (a, c) { return 'Plan week: ASSY ' + a + ' / ' + c; }, resTarde: function (n) { return n + ' late weeks'; }, resPO: function (n, q) { return n + ' models · ' + q + ' pcs'; },
      secCambios: 'Changes vs the previous Forecast', primero: 'ℹ This is the first saved Forecast: from the next load you will see what goes up, down, is new or disappears.',
      comp: 'Comparing against', regla: 'Significant = changes 20% or more and at least 1,000 pcs.', sinSig: '✓ No significant changes', sig: function (n) { return '⚠ ' + n + ' significant changes'; },
      sube: '▲ Up', baja: '▼ Down', nuevo: '★ New', desap: '✕ Gone', igual: '= Same', todas: 'All', menores: function (n) { return 'View minor changes (' + n + ')'; },
      cCols: ['Change', 'Code', 'Model', 'Week', 'Before', 'Now', 'Diff.'],
      soloSig: 'Significant changes only', cCod: 'Family / Code / Model', cTotal: 'Total diff.', nCod: function (n) { return n + ' code' + (n === 1 ? '' : 's'); }, enTodas: 'all weeks', cAyuda: 'Each week: previous Forecast on top (gray), current below. Red = up, green = down.', sinCambios: 'No changes.',
      secFc: 'Forecast and coverage (SEA OH + ShipQR shipment)',
      fCols: ['Row Labels', 'Top Model', 'Description', 'SEA OH', '(+) Shipment', '= Covered'], fRem: 'Carry-over', fFalta: 'Total short', fCambio: 'Change', total: 'Total',
      leyCub: 'Covered', leyPar: 'Partly covered', leyNo: 'Not covered (to produce)', leyRem: 'Carry-over: should have arrived', leyCambio: '▲▼ = changed vs previous Forecast (hover to see before)',
      faltaX: function (n) { return 'short ' + n; }, antes: 'Before', estePlan: '← this plan', estePlanCorto: 'this plan',
      secAlert: 'Alerts', alertOk: '✓ With this capacity the whole Forecast is covered on time.',
      alertRem: function (n) { return 'Carry-over from previous weeks: ' + n + ' pcs (goes first in the plan).'; },
      alertLate: function (w, n, lim) { return w + ': ' + n + ' pcs will not arrive on time · limited by ' + lim; },
      secPlan: 'Weekly plan at installed capacity',
      pCols: ['Production', 'Ships', 'Covers', 'Carry-over', 'Dallas needs', 'ASSY', 'Built ahead', 'Top from stock', 'Bot from stock', 'Top ZK', 'Bot ZK', 'Top rigid', 'Bot rigid', 'Rigid used', 'Strip made by P1', 'Bundle made by P3', 'Pulp Tray to order', 'Late'],
      masSem: function (n) { return '…and ' + n + ' more late weeks (see Weekly plan).'; },
      secSub: 'Pre-kit sub-items already built (IMS)', subNota: 'Used first, in plan order. A part number shared by several models is counted once. Bundle in P3 is informative only (what ASSY can use is the P4 / ShipQR stock).',
      sCols: ['Top Model', 'Top (Gift Box)', 'Bot (Lower Box)', 'Strip', 'Bundle P4', 'Bundle in P3', 'Pulp Tray', 'Strip: P1 must produce from', 'Bundle: P3 must produce from', 'Pulp Tray: order by'],
      dudoso: function (x) { return x === 'varios' ? '⚠ several parts in the BOM (not subtracted)' : '— not in the BOM'; }, alcanza: 'covers the whole horizon',
      alertStrip: function (w, n) { return 'Strip: P1 must produce ' + n + ' pcs for week ' + w + ' (stock no longer covers).'; },
      alertBun: function (w, n) { return 'Bundle: P3 must produce ' + n + ' pcs for week ' + w + ' (stock no longer covers).'; },
      alertPulp: function (w, n, o) { return 'Pulp Tray: order ' + n + ' pcs for week ' + w + ', by ' + o + ' at the latest (stock no longer covers the Bottoms made on machine).'; },
      imsEdad: function (m) { return 'IMS inventory updated ' + m + ' min ago'; }, imsNunca: 'IMS inventory not synced: press "Sync IMS" above, then Recalculate',
      secPO: 'PO Balance of the week (goes into the current flow)',
      oCols: ['#', 'Family / Top Model', 'Code(s)', 'Most urgent Dallas week', 'Pending previous plan', 'Carry-over', 'This week (target)', 'Next week', 'P1 printing (2 weeks)', 'Total PO Balance'],
      cargarMan: '📂 Manual PO Balance (transition)', manAyuda: 'Only to compare during the transition: it does not change the plan. Reads your manual Excel (model, code, PO Balance, Ship, Diff, Issue).', manFormato: 'Manual PO Balance format not found (row with "modelo" and "code").',
      secTrans: 'Transition: manual PO Balance vs Forecast', transNota: 'Manual pending = Diff (PO Balance − Ship) goes into the plan as CARRY-OVER with priority 1 (not double counted if the Forecast also asks for it). Models not in the Forecast go at the end (uncheck if not needed). File:', quitarMan: 'Remove manual file',
      resTrans: function (n, q) { return n + ' models · manual pending ' + q; }, resTransAl: function (a, b) { return a + ' with lower Forecast · ' + b + ' not in the Forecast'; }, resTransOk: 'all matches',
      trCols: ['Model (manual)', 'Code', 'PO Balance', 'Ship', 'Pending (Diff)', 'Issue', 'Forecast this week', 'Forecast 2 weeks', 'Status'],
      trRem: '✅ Added as carry-over (priority 1) · the Forecast also asks for it', trAparte: function (n) { return '➕ Added as carry-over (priority 1) · ' + n + ' extra: the Forecast no longer asks for it'; },
      trOk: '✅ Covered this week', trDos: '🟦 Covered in 2 weeks', trMenos: '⚠ Forecast asks less (Dallas no longer needs it)', trNo: '❌ Not in the Forecast', trSin: '— No pending',
      pendTitMan: 'From your manual PO Balance: Diff (PO Balance − Ship), with its Issue.',
      famClic: 'Click to open / close the family', abrirFam: 'Open all families', cerrarFam: 'Close all families', agregarPO: 'Add to PO Balance', etiqManual: 'manual',
      secHist: 'Forecast and PO Balance history', resHist: function (a, b) { return a + ' Forecasts saved · ' + b + ' PO Balances generated'; }, histNota: 'Every different Forecast loaded is saved in Firebase (never deleted). Every time you press "Start plan" the generated PO Balance is saved.',
      hCols: ['Loaded', 'File', 'By', 'Weeks', 'Codes', 'Forecast total', ''], actual: 'current', compararCon: 'compare against this', histPO: 'PO Balances generated', hpCols: ['Date', 'Week', 'Forecast', 'Models', 'Week total', 'By'],
      enPiso: 'On floor', embarcado: 'Shipped', emb: 'Shp.',
      pendTit: 'Plan loaded today in the Simulator: target − produced (ShipQR). If Dallas still needs it, it is already included in "This week".',
      variantes: function (n) { return n + ' variant' + (n === 1 ? '' : 's'); },
      secP1: 'Plant 1: printing and cutting by family (at least 2 weeks)', resP1: function (n, q) { return n + ' materials · ' + q + ' pcs to order from P1'; },
      p1Nota: 'Same calculation as Consolidado Pedidos (IMS P4 + IMS P3, code + description, Chip Board Virgin + Grooved together, shared pools) with this plan quantities: plan week + next. Grouped by family to print in one run. "To order" has the same Consolidado margin.',
      secMat: 'Other plan materials (P3, P4, Aliber) — 2 weeks', matNota: 'Same calculation as Consolidado Pedidos with this plan quantities (plan week + next).',
      matCols: ['Part no.', 'Material', 'Used by', 'Short', 'Short 2 weeks', 'Stock', 'To order'], matOk: '✓ No shortages', matErr: 'Could not run the Consolidado (check that the BOM is loaded).',
      totalSem: 'Total', limASSY: 'ASSY', limMedio: 'mid process',
      confirmar: function (n, w) { return '▶ START PLAN FROM FORECAST\n\n' + n + ' model(s) will be loaded for week ' + w + ' as if it were the PO Balance Excel.\nThis REPLACES the current Simulator plan (same as loading a new Excel).\n"Production counts since" is set to now.\n\nContinue?'; },
      cargado: '✅ Plan loaded into the Simulator. Check the Simulator tab and publish to the floor when ready.',
      sinBom: 'Load a BOM in the simulator first.', formato: 'I could not find the Forecast format (row with "Row Labels", "SEA OH" and weeks).',
      sinDatos: 'The Forecast has no GH90 codes with quantity.', leyendo: '⏳ Reading ShipQR and calculating...', error: 'Could not calculate: ',
      vacio: 'Load the Forecast Excel to start.', shipErr: '⚠ Could not read ShipQR: calculated WITHOUT subtracting the shipment.',
      omitidos: function (n) { return n + ' non-production rows (Pad Sheet, manuals) were skipped — view'; },
      dormidos: function (n) { return '💤 On hold: ' + n + ' rows not planned for now (Unit Box only) — saved, view'; },
      noBom: function (s) { return '⚠ Not in the loaded BOM (sent with their Top Model; check the Simulator notice): ' + s; },
      nadaPO: 'Nothing to produce in the plan week.', histErr: '⚠ Could not read/save the history: ', cargandoH: '⏳ Looking for saved Forecasts…'
    },
    ko: {
      btn: '📈 Forecast 계획', titulo: '📈 달라스 Forecast 기준 생산 계획',
      pasos: '1) Forecast 불러오기  →  2) SEA OH + 출하로 어디까지 커버되는지 확인  →  3) 생산능력 기준 계획 확인  →  4) "계획 시작"으로 PO Balance를 시뮬레이터에 적용 (나머지는 동일).',
      cargar: '📂 Forecast 불러오기 (Excel)', recalc: '🔄 다시 계산 (ShipQR 최신)', excel: '⬇ 전체 Excel', excelPO: '⬇ PO Balance (Excel)', excelOk: '✅ Excel 다운로드 완료 (파일명에 다운로드 날짜·시간 포함).', excelErr: '❌ Excel을 만들 수 없습니다: ', iniciar: '▶ 이 PO Balance로 계획 시작',
      archivo: 'Forecast', guardadoPor: '업로드', envioDesde: 'ShipQR 출하 집계 시작', envioAyuda: '이 날짜·시간 이후 생성된 ShipQR 팔레트(출하 여부 무관)를 SEA OH에 더합니다. 기본값: 두 번 전 출하의 토요일 오후 1시 마감.',
      semPlan: '계획 생산 주차', sale: '출하', cubre: '커버',
      adelantar: '선행 생산 최대', sinLimite: '제한 없음', semanas: function (n) { return n + '주'; },
      assy: 'ASSY 개/일', dias: '주당 일수', rig: '리지드', maqs: '대', pzsDia: '대당 개/일', zk: 'Zhongke', zkDia: '대당 개/일',
      zkTop: 'Top', zkTopBot: 'Top 및 Bot', zk1Nota: 'ZK1은 설비 마스터에서 Zhongke로 표시된 모델의 Top을 생산합니다.',
      capSem: '주간 능력', juegos: '세트',
      secCfg: '주차 및 생산능력', nAlertas: function (n) { return '경고 ' + n + '건'; }, resFc: function (n, f, r) { return n + '개 코드 · 부족 ' + f + '개 · 이월 ' + r; }, resSub: function (n) { return '재고 확인 모델 ' + n + '개'; }, resPlan: function (a, c) { return '계획 주차: ASSY ' + a + ' / ' + c; }, resTarde: function (n) { return '지연 주차 ' + n + '개'; }, resPO: function (n, q) { return n + '개 모델 · ' + q + '개'; },
      secCambios: '이전 Forecast 대비 변경', primero: 'ℹ 처음 저장된 Forecast입니다. 다음 업로드부터 증가, 감소, 신규, 삭제를 볼 수 있습니다.',
      comp: '비교 대상', regla: '주요 변경 = 20% 이상 그리고 1,000개 이상 변경.', sinSig: '✓ 주요 변경 없음', sig: function (n) { return '⚠ 주요 변경 ' + n + '건'; },
      sube: '▲ 증가', baja: '▼ 감소', nuevo: '★ 신규', desap: '✕ 삭제', igual: '= 동일', todas: '전체', menores: function (n) { return '작은 변경 보기 (' + n + ')'; },
      cCols: ['변경', '코드', '모델', '주차', '이전', '현재', '차이'],
      soloSig: '주요 변경만', cCod: '패밀리 / 코드 / 모델', cTotal: '총 차이', nCod: function (n) { return '코드 ' + n + '개'; }, enTodas: '전체 주차', cAyuda: '각 주차: 위는 이전 Forecast(회색), 아래는 현재. 빨강 = 증가, 초록 = 감소.', sinCambios: '변경 없음.',
      secFc: 'Forecast 및 커버리지 (SEA OH + ShipQR 출하)',
      fCols: ['Row Labels', 'Top Model', '설명', 'SEA OH', '(+) 출하', '= 커버'], fRem: '이월', fFalta: '총 부족', fCambio: '변경', total: '합계',
      leyCub: '커버됨', leyPar: '일부 커버', leyNo: '미커버 (생산 필요)', leyRem: '이월: 이미 도착했어야 함', leyCambio: '▲▼ = 이전 Forecast 대비 변경 (마우스를 올리면 이전 값)',
      faltaX: function (n) { return '부족 ' + n; }, antes: '이전', estePlan: '← 이번 계획', estePlanCorto: '이번 계획',
      secAlert: '경고', alertOk: '✓ 이 생산능력으로 Forecast 전체를 제때 커버합니다.',
      alertRem: function (n) { return '이전 주차 이월: ' + n + '개 (계획에서 우선 처리).'; },
      alertLate: function (w, n, lim) { return w + ': ' + n + '개 납기 지연 · 제약: ' + lim; },
      secPlan: '설치 능력 기준 주간 계획',
      pCols: ['생산', '출하', '커버', '이월', '달라스 필요', 'ASSY', '선행 생산', '재고 Top', '재고 Bot', 'Top ZK', 'Bot ZK', 'Top 리지드', 'Bot 리지드', '리지드 사용', 'P1 생산 Strip', 'P3 생산 Bundle', 'Pulp Tray 발주', '지연'],
      masSem: function (n) { return '…지연 주차 ' + n + '개 더 (주간 계획 참고).'; },
      secSub: '이미 만든 프리키트 부품 (IMS)', subNota: '계획 순서대로 먼저 사용합니다. 여러 모델이 같은 품번을 쓰면 한 번만 계산합니다. P3의 Bundle은 참고용입니다 (ASSY가 쓸 수 있는 것은 P4 / ShipQR 재고).',
      sCols: ['Top Model', 'Top (Gift Box)', 'Bot (Lower Box)', 'Strip', 'Bundle P4', 'P3 Bundle', 'Pulp Tray', 'Strip: P1 생산 시작', 'Bundle: P3 생산 시작', 'Pulp Tray: 발주 기한'],
      dudoso: function (x) { return x === 'varios' ? '⚠ BOM에 부품이 여러 개 (차감 안 함)' : '— BOM에 없음'; }, alcanza: '전체 기간 커버',
      alertStrip: function (w, n) { return 'Strip: P1이 ' + w + ' 주차용으로 ' + n + '개 생산 필요 (재고 부족).'; },
      alertBun: function (w, n) { return 'Bundle: P3가 ' + w + ' 주차용으로 ' + n + '개 생산 필요 (재고 부족).'; },
      alertPulp: function (w, n, o) { return 'Pulp Tray: ' + w + ' 주차용으로 ' + n + '개 발주 필요, 기한 ' + o + ' (설비 생산 Bottom용 재고 부족).'; },
      imsEdad: function (m) { return 'IMS 재고 ' + m + '분 전 업데이트'; }, imsNunca: 'IMS 재고 동기화 안 됨: 위의 "Sync IMS"를 누른 후 다시 계산하세요',
      secPO: '이번 주 PO Balance (기존 흐름으로 들어감)',
      oCols: ['#', '패밀리 / Top Model', '코드', '가장 급한 달라스 주차', '이전 계획 미완료', '이월', '이번 주 (목표)', '다음 주', 'P1 인쇄 (2주)', 'PO Balance 합계'],
      cargarMan: '📂 수동 PO Balance (전환기)', manAyuda: '전환 기간 비교용이며 계획은 바뀌지 않습니다. 수동 엑셀(모델, 코드, PO Balance, Ship, Diff, Issue)을 읽습니다.', manFormato: '수동 PO Balance 형식을 찾지 못했습니다 ("modelo"와 "code" 행).',
      secTrans: '전환기: 수동 PO Balance vs Forecast', transNota: '수동 미완료 = Diff (PO Balance − Ship)는 우선순위 1 이월로 계획에 들어갑니다 (Forecast에도 있으면 중복 계산 안 함). Forecast에 없는 모델은 마지막에 추가 (불필요하면 체크 해제). 파일:', quitarMan: '수동 파일 제거',
      resTrans: function (n, q) { return n + '개 모델 · 수동 미완료 ' + q; }, resTransAl: function (a, b) { return 'Forecast가 더 적음 ' + a + ' · Forecast에 없음 ' + b; }, resTransOk: '모두 일치',
      trCols: ['모델 (수동)', '코드', 'PO Balance', 'Ship', '미완료 (Diff)', 'Issue', 'Forecast 이번 주', 'Forecast 2주', '상태'],
      trRem: '✅ 이월로 추가 (우선순위 1) · Forecast에도 있음', trAparte: function (n) { return '➕ 이월로 추가 (우선순위 1) · ' + n + ' 별도: Forecast에 더 이상 없음'; },
      trOk: '✅ 이번 주에 커버', trDos: '🟦 2주 내 커버', trMenos: '⚠ Forecast 요청이 더 적음 (달라스 불필요)', trNo: '❌ Forecast에 없음', trSin: '— 미완료 없음',
      pendTitMan: '수동 PO Balance 기준: Diff (PO Balance − Ship), Issue 포함.',
      famClic: '클릭하여 패밀리 열기 / 닫기', abrirFam: '모든 패밀리 열기', cerrarFam: '모든 패밀리 닫기', agregarPO: 'PO Balance에 추가', etiqManual: '수동',
      secHist: 'Forecast 및 PO Balance 이력', resHist: function (a, b) { return 'Forecast ' + a + '건 저장 · PO Balance ' + b + '건 생성'; }, histNota: '불러온 Forecast는 모두 Firebase에 저장됩니다 (삭제되지 않음). "계획 시작"을 누를 때마다 생성된 PO Balance가 저장됩니다.',
      hCols: ['업로드', '파일', '사용자', '주차', '코드', 'Forecast 합계', ''], actual: '현재', compararCon: '이것과 비교', histPO: '생성된 PO Balance', hpCols: ['날짜', '주차', 'Forecast', '모델', '주간 합계', '사용자'],
      enPiso: '현장', embarcado: '출하', emb: '출하',
      pendTit: '현재 시뮬레이터에 로드된 계획: 목표 − 생산(ShipQR). 달라스가 아직 필요하면 "이번 주"에 이미 포함되어 있습니다.',
      variantes: function (n) { return n + '개 모델'; },
      secP1: '1공장: 패밀리별 인쇄 및 재단 (최소 2주)', resP1: function (n, q) { return '자재 ' + n + '종 · P1 발주 ' + q + '개'; },
      p1Nota: 'Consolidado Pedidos와 동일한 계산 (IMS P4 + IMS P3, 코드 + 설명, Chip Board 버진 + 홈가공 합산, 공용 풀)을 이 계획 수량(계획 주차 + 다음 주)으로 실행. 패밀리별로 묶어 한 번에 인쇄. "발주"는 Consolidado와 같은 여유율 포함.',
      secMat: '계획의 기타 자재 (P3, P4, Aliber) — 2주', matNota: '이 계획 수량(계획 주차 + 다음 주)으로 Consolidado Pedidos와 동일하게 계산.',
      matCols: ['품번', '자재', '사용 모델', '부족', '2주 부족', '재고', '발주'], matOk: '✓ 부족 없음', matErr: 'Consolidado를 실행할 수 없습니다 (BOM 로드 확인).',
      totalSem: '합계', limASSY: 'ASSY', limMedio: '중간 공정',
      confirmar: function (n, w) { return '▶ FORECAST 기준 계획 시작\n\n' + w + ' 주차 모델 ' + n + '개를 PO Balance 엑셀처럼 불러옵니다.\n시뮬레이터의 현재 계획을 교체합니다 (새 엑셀을 불러오는 것과 동일).\n"생산 집계 시작"은 지금 시각으로 설정됩니다.\n\n계속할까요?'; },
      cargado: '✅ 계획을 시뮬레이터에 불러왔습니다. 시뮬레이터 탭을 확인하고 준비되면 현장에 게시하세요.',
      sinBom: '먼저 시뮬레이터에 BOM을 불러오세요.', formato: 'Forecast 형식을 찾지 못했습니다 ("Row Labels", "SEA OH", 주차가 있는 행).',
      sinDatos: 'Forecast에 수량이 있는 GH90 코드가 없습니다.', leyendo: '⏳ ShipQR 읽고 계산 중...', error: '계산할 수 없습니다: ',
      vacio: 'Forecast 엑셀을 불러와 시작하세요.', shipErr: '⚠ ShipQR를 읽지 못해 출하를 빼지 않고 계산했습니다.',
      omitidos: function (n) { return '생산 대상이 아닌 행 ' + n + '개(Pad Sheet, 매뉴얼)를 제외했습니다 — 보기'; },
      dormidos: function (n) { return '💤 보류: 현재 계획하지 않는 행 ' + n + '개 (Unit Box만 계획) — 저장됨, 보기'; },
      noBom: function (s) { return '⚠ 현재 BOM에 없음 (Top Model로 전달됨; 시뮬레이터 안내 확인): ' + s; },
      nadaPO: '계획 주차에 생산할 것이 없습니다.', histErr: '⚠ 이력을 읽거나 저장할 수 없습니다: ', cargandoH: '⏳ 저장된 Forecast 찾는 중…'
    }
  };

  function lang() { try { var l = localStorage.getItem('autoChkLang'); if (T[l]) return l; } catch (e) {} return 'es'; }
  function t(k) { return T[lang()][k]; }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return Math.round(Number(n) || 0).toLocaleString('en-US'); } // miles con coma
  function norm(s) { return String(s == null ? '' : s).trim().toUpperCase(); }
  function suma(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] || 0; return s; }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function fechaHora(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()); }
  function fechaISO(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function fechaCorta(d) { return p2(d.getDate()) + '/' + p2(d.getMonth() + 1); }

  // ============================ CONFIGURACIÓN (este navegador) ============================
  var CFG_KEY = 'fpCfg_p4';
  var CFG_DEF = { assyDia: 13000, dias: 5, rigN: 4, rigDia: 6000, zkDia: 8000, adel: 4, cont: 1, palCont: 56, lbCont: 56130, otrosPal: -1, otrosLb: -1,
    zk: [{ on: true, bot: false }, { on: false, bot: true }, { on: false, bot: true }] };
  function leerCfg() {
    var c = JSON.parse(JSON.stringify(CFG_DEF));
    try { var g = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); if (g) { Object.keys(c).forEach(function (k) { if (g[k] !== undefined) c[k] = g[k]; }); } } catch (e) {}
    if (!Array.isArray(c.zk) || c.zk.length !== 3) c.zk = JSON.parse(JSON.stringify(CFG_DEF.zk));
    return c;
  }
  function guardarCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify(S.cfg)); } catch (e) {} }

  var S = { fc: null, nombre: '', cargadoMs: 0, ship: null, shipOk: true, res: null, ocupado: false, cfg: leerCfg(),
    planSatMs: 0, desdeMs: 0, desdeManual: false, _cs: null, man: manualGuardado(), extras: extrasGuardados() };
  var H = { lista: null, compId: '', cargando: false, err: '' };

  // ============================ FECHAS / SEMANAS ============================
  function isoWeek(d) {
    var x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var dn = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - dn);
    var y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1));
    return Math.ceil(((x - y0) / 86400000 + 1) / 7);
  }
  // Lunes (00:00) de la semana ISO n, el año más cercano a 'ref'
  function lunesDeSemana(n, ref) {
    var calc = function (yy) { var j4 = new Date(yy, 0, 4), dow = (j4.getDay() + 6) % 7; var l1 = new Date(yy, 0, 4 - dow); return new Date(l1.getFullYear(), l1.getMonth(), l1.getDate() + (n - 1) * 7); };
    var y = ref.getFullYear(), best = null;
    [y - 1, y, y + 1].forEach(function (yy) { var d = calc(yy); if (!best || Math.abs(d - ref) < Math.abs(best - ref)) best = d; });
    return best;
  }
  // Sábado 1:00 pm del envío de la semana de producción del plan: el próximo sábado (si hoy es sábado o domingo, el de la otra semana)
  function planSatDefault(now) {
    var d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 13, 0, 0, 0);
    var k = (6 - d.getDay() + 7) % 7; if (k === 0) k = 7;
    d.setDate(d.getDate() + k);
    return d;
  }
  function masDias(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }

  // ============================ LECTURA DEL FORECAST ============================
  // Formato: renglón de encabezados con "Row Labels" (en cualquier columna), "Top Model", "Object description", "SEA OH",
  // semanas numéricas (50, 51, ..., 53, 1, 2, ...) y opcional "PO Balance". Solo GH90 de producción (sin manuales).
  function leerForecast(wb) {
    for (var i = 0; i < wb.SheetNames.length; i++) {
      var aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[i]], { header: 1, defval: null, raw: true });
      for (var r = 0; r < Math.min(aoa.length, 30); r++) {
        var row = aoa[r] || [], cCode = -1;
        for (var c = 0; c < row.length; c++) if (norm(row[c]) === 'ROW LABELS') { cCode = c; break; }
        if (cCode < 0) continue;
        var res = leerDesde(aoa, r, cCode);
        if (res) { res.hoja = wb.SheetNames[i]; return res; }
      }
    }
    return null;
  }
  function leerDesde(aoa, h, cCode) {
    var enc = aoa[h], cModel = -1, cDesc = -1, cOH = -1, cPO = -1;
    for (var c = 0; c < enc.length; c++) {
      var v = norm(enc[c]).replace(/\s+/g, ' ');
      if (cModel < 0 && v === 'TOP MODEL') cModel = c;
      else if (cDesc < 0 && v.indexOf('DESCRIPTION') >= 0) cDesc = c;
      else if (cOH < 0 && /^SEA O\/?H$/.test(v)) cOH = c;
      else if (cPO < 0 && v === 'PO BALANCE') cPO = c;
    }
    var cols = [], semanas = [], arr = false;
    for (var c2 = (cOH >= 0 ? cOH + 1 : cCode + 1); c2 < enc.length; c2++) {
      var w = enc[c2];
      var es = typeof w === 'number' && w >= 1 && w <= 53 && Math.floor(w) === w;
      if (es) { arr = true; cols.push(c2); semanas.push(w); } else if (arr) break;
    }
    if (!cols.length) return null;
    var num = function (x) { var n = Number(x); return (isFinite(n) && n > 0) ? n : 0; };
    var filas = [], omitidos = [], dormidos = [];
    for (var r = h + 1; r < aoa.length; r++) {
      var row = aoa[r]; if (!row) continue;
      var code = norm(row[cCode]); if (!code) continue;
      var desc = cDesc >= 0 ? String(row[cDesc] == null ? '' : row[cDesc]).trim() : '';
      if (!/^GH\d\d-/.test(code)) continue;
      var q = cols.map(function (cc) { return num(row[cc]); });
      var oh = cOH >= 0 ? num(row[cOH]) : 0, po = cPO >= 0 ? num(row[cPO]) : 0;
      var model = cModel >= 0 ? norm(row[cModel]) : '';
      // Por ahora SOLO se planean los Unit Box (GH90 "UNIT BOX"); lo demás queda dormido: se guarda y se muestra, pero no se planea
      if (code.indexOf('GH90-') !== 0 || norm(desc).indexOf('UNIT BOX') < 0) { dormidos.push({ code: code, model: model, desc: desc, oh: oh, po: po, q: q }); continue; }
      var ex = null; for (var k = 0; k < filas.length; k++) if (filas[k].code === code) ex = filas[k];
      if (ex) { q.forEach(function (n, j) { ex.q[j] += n; }); ex.oh += oh; ex.po += po; }
      else filas.push({ code: code, model: model, desc: desc, oh: oh, po: po, q: q });
    }
    return { semanas: semanas, filas: filas, omitidos: omitidos, dormidos: dormidos };
  }

  // Familia = nombre del modelo (SM-F976UZKAATT → F976)
  function familia(model) { var m = /^SM-([A-Z]+\d{3,4})/.exec(norm(model)); if (m) return m[1]; var w = norm(model).split(/[\s-]+/)[0]; return w || '?'; }

  // ============================ TRANSICIÓN: PO Balance manual (solo comparar) ============================
  // Lee el formato manual: renglón con "modelo" y "code", dos columnas QTY (títulos arriba: "PO Balance" / "Ship ..."), opcional "Diff" e "Issue".
  var MAN_KEY = 'fpManual_p4';
  function leerManual(wb) {
    var ws = wb.Sheets[wb.SheetNames[0]], a = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true });
    var h = -1; for (var r = 0; r < Math.min(a.length, 30); r++) { var row = (a[r] || []).map(function (c) { return norm(c); }); if (row.indexOf('MODELO') >= 0 || row.indexOf('MODEL') >= 0) { h = r; break; } }
    if (h < 0) return null;
    var enc = a[h].map(function (c) { return norm(c); }), tit = h > 0 ? (a[h - 1] || []).map(function (c) { return norm(c); }) : [];
    var cM = enc.indexOf('MODELO') >= 0 ? enc.indexOf('MODELO') : enc.indexOf('MODEL'), cC = enc.indexOf('CODE'), cD = enc.indexOf('DIFF'), cI = enc.indexOf('ISSUE');
    var qs = []; enc.forEach(function (x, i) { if (x === 'QTY' || x === 'TARGET' || x === 'CANTIDAD') qs.push(i); });
    var cPO = qs.filter(function (i) { return /PO|BALANCE/.test(tit[i] || ''); })[0], cSh = qs.filter(function (i) { return /SHIP|ENV/.test(tit[i] || ''); })[0];
    if (cPO === undefined) cPO = qs[0]; if (cSh === undefined) cSh = qs[1];
    var num = function (x) { var n = Number(x); return isFinite(n) ? n : 0; }, filas = [];
    for (var r2 = h + 1; r2 < a.length; r2++) {
      var w = a[r2] || [], m = norm(w[cM]); if (!m) continue;
      var po = cPO !== undefined ? num(w[cPO]) : 0, sh = cSh !== undefined ? num(w[cSh]) : 0;
      var df = (cD >= 0 && w[cD] != null && w[cD] !== '') ? num(w[cD]) : Math.max(0, po - sh);
      filas.push({ modelo: m, code: cC >= 0 ? norm(w[cC]) : '', po: po, ship: sh, diff: df, issue: cI >= 0 && w[cI] != null ? String(w[cI]).trim() : '' });
    }
    return filas.length ? { filas: filas } : null;
  }
  var EXT_KEY = 'fpExtras_p4';
  function extrasGuardados() { try { return JSON.parse(localStorage.getItem(EXT_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function manualGuardado() { try { return JSON.parse(localStorage.getItem(MAN_KEY) || 'null'); } catch (e) { return null; } }

  // ============================ MODELO DEL BOM ============================
  function resolverSm(code, model) {
    if (typeof BOM === 'undefined' || !BOM.length) return { sm: model, ok: false };
    var modelos = {}; BOM.forEach(function (r) { if (r.sm) modelos[norm(r.sm)] = r.sm; });
    if (model && modelos[model]) return { sm: modelos[model], ok: true };
    var cand = [];
    BOM.forEach(function (r) { if (norm(r.pn) === code && r.isLevel1 && cand.indexOf(r.sm) < 0) cand.push(r.sm); });
    if (cand.length === 1) return { sm: cand[0], ok: true };
    return { sm: model || code, ok: false };
  }
  // Sub-ítems del pre-kit ya hechos (inventario que el simulador ya ligó a cada renglón del BOM: IMS P4, Bundle por ShipQR).
  // Top = Gift Box; Bot = Lower Box (Bottom) terminado; Strip = GH90 "STRIP" (de P1); Bundle = GH90 Nivel 1 Bundle/Manual/LIT.
  // Si no se encuentra o hay más de una pieza distinta → NO se descuenta y se avisa (mejor sin descuento que mal descontado).
  var PARTES = ['top', 'bot', 'strip', 'bun', 'pulp'];
  function filtrosParte(tipo) {
    return function (r) {
      var d = norm(r.desc), pn = norm(r.pn);
      if (tipo === 'top') return d.indexOf('GIFT BOX') >= 0 && d.indexOf('SHEET') < 0 && d.indexOf('CHIP') < 0;
      if (tipo === 'bot') return (pn.indexOf('GH96') === 0 || (d.indexOf('LOWER BOX') >= 0 && d.indexOf('BOTTOM') >= 0)) && d.indexOf('SHEET') < 0 && d.indexOf('CHIP') < 0 && d.indexOf('PULP') < 0 && d.indexOf('TOP') < 0;
      if (tipo === 'strip') return r.familia === 'GH90' && d.indexOf('STRIP') >= 0;
      if (tipo === 'pulp') return d.indexOf('PULP') >= 0 && d.indexOf('TRAY') >= 0;
      if (tipo === 'bun') return r.familia === 'GH90' && r.isLevel1 && d.indexOf('STRIP') < 0 && (d.indexOf('BUNDLE') >= 0 || d.indexOf('LIT') >= 0 || d.indexOf('MANUAL') >= 0);
      return false;
    };
  }
  function subItems(sm) {
    var out = {};
    PARTES.forEach(function (tp) {
      var rows = (typeof BOM !== 'undefined' ? BOM : []).filter(function (r) { return r.sm === sm; }).filter(filtrosParte(tp));
      var llaves = {}; rows.forEach(function (r) { llaves[norm(r.pn) + '||' + norm(r.desc)] = r; });
      var ks = Object.keys(llaves);
      if (ks.length === 1) { var r = llaves[ks[0]]; out[tp] = { key: ks[0], pn: String(r.pn).trim(), desc: r.desc || '', inv: Math.max(0, Number(r.inv) || 0) }; }
      else out[tp] = { key: '', pn: '', desc: '', inv: 0, dudoso: ks.length > 1 ? 'varios' : 'no encontrado' };
    });
    return out;
  }
  // ===== Materiales con el MISMO motor del Consolidado Pedidos (renderCons): IMS P4 + IMS P3, código + descripción,
  // Virgen + Ranurado, GH96, Bundle, pools compartidos. Se corre con las cantidades del plan y después se regresa
  // el Consolidado y el plan del Simulador EXACTAMENTE como estaban (no cambia nada de lo cargado).
  function consolidadoCon(listaTargets, prio) {
    if (typeof renderCons !== 'function' || typeof simTargetsPorModelo === 'undefined') return null;
    var bkT = Object.assign({}, simTargetsPorModelo), bkP = window.simPrioridadPorModelo, bkPO = window.simPOBalancePorModelo, bkPr = window.simProducidoManualPorModelo;
    var bkCD = window.consolidadoData, bkCC = window.consCapas, out = [];
    var poner = function (obj) { Object.keys(simTargetsPorModelo).forEach(function (k) { delete simTargetsPorModelo[k]; }); Object.keys(obj).forEach(function (k) { simTargetsPorModelo[k] = obj[k]; }); };
    try {
      window.simPrioridadPorModelo = prio; window.simPOBalancePorModelo = {}; window.simProducidoManualPorModelo = {};
      listaTargets.forEach(function (tg) { poner(tg); renderCons(); out.push(JSON.parse(JSON.stringify(window.consolidadoData || {}))); });
    } catch (e) { console.warn('[Plan Forecast] consolidado', e); out = null; }
    finally {
      poner(bkT); window.simPrioridadPorModelo = bkP; window.simPOBalancePorModelo = bkPO; window.simProducidoManualPorModelo = bkPr;
      try { renderCons(); } catch (e2) { window.consolidadoData = bkCD; window.consCapas = bkCC; }
    }
    return out;
  }
  // Agrupa por planta y por material (misma llave del Consolidado); falta de la semana del plan y de las 2 semanas
  function materialesPlan(R) {
    var w0 = R.plan[0] || { porItem: {} }, w1 = R.plan[1] || { porItem: {} };
    var t0 = {}, t2 = {}, famDe = {};
    R.items.forEach(function (it) {
      if (!it.smOk) return; famDe[it.sm] = it.fam;
      var a = (w0.porItem[it.code] && w0.porItem[it.code].total) || 0, b = (w1.porItem[it.code] && w1.porItem[it.code].total) || 0;
      if (a) t0[it.sm] = (t0[it.sm] || 0) + a;
      if (a + b) t2[it.sm] = (t2[it.sm] || 0) + a + b;
    });
    if (!Object.keys(t2).length) return { plantas: {}, ok: true };
    var PO = poBalance(R), prio = {}, n = 0;
    PO.lista.concat(PO.soloSig).forEach(function (g) { if (prio[g.sm] === undefined) prio[g.sm] = ++n; });
    var cds = consolidadoCon([t0, t2], prio);
    if (!cds) return { plantas: {}, ok: false };
    var llave = function (pn, desc) { return (typeof keyInvPool === 'function') ? keyInvPool(pn, desc) : norm(pn) + '||' + norm(desc); };
    var aPedir = function (f) { return (typeof calcularAPedir === 'function') ? calcularAPedir(f) : f; };
    var plantas = {};
    [0, 1].forEach(function (ix) {
      var cd = cds[ix] || {};
      Object.keys(cd).forEach(function (pl) {
        Object.keys(cd[pl] || {}).forEach(function (sm) {
          ((cd[pl][sm] && cd[pl][sm].rows) || []).forEach(function (r) {
            if (!(r.falta > 0)) return;
            var P = plantas[pl] || (plantas[pl] = { mapa: {}, orden: [] }), k = llave(r.pn, r.desc);
            var x = P.mapa[k]; if (!x) { x = P.mapa[k] = { pn: String(r.pn || '').trim(), desc: r.desc || '', inv: 0, f0: 0, f2: 0, modelos: [], fams: [] }; P.orden.push(k); }
            if (ix === 0) x.f0 += r.falta; else x.f2 += r.falta;
            if ((Number(r.inv) || 0) > x.inv) x.inv = Number(r.inv) || 0;
            if (x.modelos.indexOf(sm) < 0) x.modelos.push(sm);
            var f = famDe[sm] || familia(sm); if (x.fams.indexOf(f) < 0) x.fams.push(f);
          });
        });
      });
    });
    Object.keys(plantas).forEach(function (pl) {
      plantas[pl].lista = plantas[pl].orden.map(function (k) { var x = plantas[pl].mapa[k]; x.pedir = aPedir(x.f2); return x; })
        .sort(function (a, b) { return (a.fams[0] < b.fams[0] ? -1 : a.fams[0] > b.fams[0] ? 1 : 0) || (a.desc < b.desc ? -1 : 1); });
    });
    return { plantas: plantas, ok: true };
  }
  function corridasP1(R) { var M = S.mat || { plantas: {} }; return (M.plantas.P1 && M.plantas.P1.lista) || []; }

  // Inventario de Bundle terminado en IMS P3 (solo informativo: no se suma a lo disponible en P4)
  function invP3(pn) { try { var v = (typeof imsInventario !== 'undefined' && imsInventario) ? imsInventario[norm(pn) + '||PLANTA:P3'] : 0; return Math.max(0, Number(v) || 0); } catch (e) { return 0; } }

  // ZK1 (la actual) solo hace Top de los modelos marcados "Zhongke" en el master de máquinas (Top|SM)
  function zk1Puede(sm) {
    var m = window.simMasterMaquinas || {};
    var f = m['Top|' + norm(sm)];
    return !!(f && f.Zhongke);
  }

  // ============================ CÁLCULO (lógica pura) ============================
  // fc: Forecast; ship: {code: pzas}; o: { kPlan, adel, assySem, rigSem, zk1Sem, zkBothSem, zk1Ok(code)->bool,
  //   sub(code)-> {top,bot,strip,bun:{key,inv}} (inventario ya hecho; mismo N° de parte entre modelos = una sola bolsa) }
  function calcular(fc, ship, o) {
    var nW = fc.semanas.length, kPlan = Math.max(0, Math.min(o.kPlan, nW));
    var pool = {}, subDe = {};
    fc.filas.forEach(function (f) {
      var sb = o.sub ? o.sub(f.code) : null; subDe[f.code] = sb;
      if (sb) PARTES.forEach(function (tp) { var x = sb[tp]; if (x && x.key && pool[x.key] === undefined) pool[x.key] = x.inv; });
    });
    var inv0 = {}; Object.keys(pool).forEach(function (k) { inv0[k] = pool[k]; });
    var disp = function (code, tp) { var sb = subDe[code], x = sb && sb[tp]; return (x && x.key) ? Math.max(0, pool[x.key]) : 0; };
    var usar = function (code, tp, n) { var sb = subDe[code], x = sb && sb[tp]; if (!x || !x.key || n <= 0) return 0; var u = Math.min(n, Math.max(0, pool[x.key])); pool[x.key] -= u; return u; };
    var gastar = function (code, tp, n) { var sb = subDe[code], x = sb && sb[tp]; if (!x || !x.key || n <= 0) return n; var u = Math.min(n, Math.max(0, pool[x.key])); pool[x.key] -= u; return n - u; }; // regresa lo que falta
    var items = fc.filas.map(function (f, idx) {
      var env = Number(ship[f.code]) || 0, left = f.oh + env;
      var cub = [], falta = [];
      f.q.forEach(function (v) { var c = Math.min(left, v); left -= c; cub.push(c); falta.push(v - c); });
      var rem = 0; for (var w = 0; w < kPlan; w++) rem += falta[w];
      return { idx: idx, code: f.code, model: f.model, desc: f.desc, oh: f.oh, po: f.po, q: f.q, envio: env, cubierto: f.oh + env,
        cub: cub, falta: falta, sobra: left, rem: rem, faltaT: suma(falta), cubreHasta: -1,
        pend: falta.slice(), prodSem: [], zk1: o.zk1Ok ? !!o.zk1Ok(f.code) : false };
    });
    items.forEach(function (it) { var u = -1; for (var w = 0; w < nW; w++) { if (it.q[w] > 0 && it.falta[w] === 0) u = w; if (it.falta[w] > 0) break; } it.cubreHasta = u; });
    // Pendiente del plan anterior (PO Balance manual en transición): entra como REMANENTE, prioridad 1.
    // Si el Forecast también lo pide, se adelanta esa misma cantidad (no se cuenta doble); si no lo pide, se agrega aparte.
    if (o.prev && nW) items.forEach(function (it) {
      var P = Math.max(0, Number(o.prev[it.code]) || 0); it.prevP = P; it.prevExtra = 0; if (!P) return;
      var falta = P;
      for (var w = 0; w < nW && falta > 0; w++) { if (w === 0) { var y = Math.min(falta, it.pend[0]); falta -= y; continue; } var m = Math.min(falta, it.pend[w]); it.pend[w] -= m; it.pend[0] += m; falta -= m; }
      if (falta > 0) { it.pend[0] += falta; it.prevExtra = falta; it.faltaT += falta; }
      var r = 0; for (var w2 = 0; w2 < kPlan; w2++) r += it.pend[w2]; it.rem = r;
    });
    var famPrim = {};
    items.forEach(function (it) { it.fam = familia(it.model); var f = 999; for (var w = 0; w < nW; w++) if (it.falta[w] > 0) { f = w; break; } it.primFalta = f; if (famPrim[it.fam] === undefined || f < famPrim[it.fam]) famPrim[it.fam] = f; });
    var ordenFill = items.slice().sort(function (a, b) { return (famPrim[a.fam] - famPrim[b.fam]) || (a.fam < b.fam ? -1 : a.fam > b.fam ? 1 : 0) || (a.idx - b.idx); });

    var J = Math.max(1, nW - kPlan), semanas = [];
    for (var j = 0; j < J; j++) {
      var cov = kPlan + j;                      // índice de la semana del Forecast que cubre el envío de esta semana
      var lim = (o.adel > 0) ? Math.min(nW - 1, cov + o.adel - 1) : nW - 1;
      var A = Math.max(0, o.assySem - (j === 0 ? (Number(o.reservaW0) || 0) : 0)), T1 = o.zk1Sem, T2 = o.zkBothSem, R = o.rigSem;
      var s = { j: j, cov: cov, remIn: 0, pide: 0, assy: 0, adel: 0, remHecho: 0, topInv: 0, botInv: 0, topZk: 0, botZk: 0, topRig: 0, botRig: 0, late: 0, lim: '', porItem: {},
        stripFalta: 0, bunFalta: 0, stripPor: {}, bunPor: {}, pulpFalta: 0, pulpPor: {} };
      items.forEach(function (it) { for (var d = 0; d < Math.min(cov, nW); d++) s.remIn += it.pend[d]; if (cov < nW) s.pide += it.pend[cov]; });
      // Orden: lo más urgente primero (remanente, luego la semana que cubre, luego adelanto), dentro de la semana en orden del Forecast
      for (var d = 0; d <= lim && A > 0; d++) {
        for (var i = 0; i < ordenFill.length && A > 0; i++) {
          var it = ordenFill[i], q = it.pend[d]; if (!q) continue;
          var t1 = it.zk1 ? T1 : 0, maq = T2 + R, tp0 = disp(it.code, 'top'), bp0 = disp(it.code, 'bot');
          // ¿Cuántos juegos caben? Top y Bot ya hechos se usan primero; lo que falte debe caber en Zhongke + rígidas
          var cabe = function (x) { var mt = Math.max(0, x - tp0), mb = Math.max(0, x - bp0); return mb <= maq && Math.max(0, mt - t1) + mb <= maq; };
          var lo = 0, hi = Math.min(q, A);
          if (cabe(hi)) lo = hi; else { while (lo < hi) { var mid = Math.ceil((lo + hi) / 2); if (cabe(mid)) lo = mid; else hi = mid - 1; } }
          var x = lo; if (x <= 0) continue;
          var tInv = usar(it.code, 'top', x), bInv = usar(it.code, 'bot', x);
          s.topInv += tInv; s.botInv += bInv;
          var mTop = x - tInv, mBot = x - bInv;
          var top1 = Math.min(mTop, t1), rt = mTop - top1;
          var a2 = Math.min(rt, T2); T2 -= a2; rt -= a2;       // Zhongke (Top y Bot) primero
          var b2 = Math.min(mBot, T2); T2 -= b2;
          var bR = mBot - b2; R -= rt + bR;                      // rígidas cubren lo que falta
          T1 -= top1; A -= x;
          s.topZk += top1 + a2; s.botZk += b2; s.topRig += rt; s.botRig += bR; s.assy += x;
          // Strip (P1) y Bundle (P3): lo que no hay en inventario lo deben producir esas plantas para esta semana
          var fS = gastar(it.code, 'strip', x), fB = gastar(it.code, 'bun', x);
          var sbS = subDe[it.code];
          if (fS > 0 && sbS && sbS.strip && sbS.strip.key) { s.stripFalta += fS; s.stripPor[it.code] = (s.stripPor[it.code] || 0) + fS; }
          if (fB > 0 && sbS && sbS.bun && sbS.bun.key) { s.bunFalta += fB; s.bunPor[it.code] = (s.bunPor[it.code] || 0) + fB; }
          // Pulp Tray (Aliber): solo lo consumen los Bottom que se hacen en máquina (el Bottom ya hecho ya lo trae adentro)
          var fP = gastar(it.code, 'pulp', mBot);
          if (fP > 0 && sbS && sbS.pulp && sbS.pulp.key) { s.pulpFalta += fP; s.pulpPor[it.code] = (s.pulpPor[it.code] || 0) + fP; }
          if (d < cov) s.remHecho += x; else if (d > cov) s.adel += x;
          it.pend[d] -= x;
          var pi = s.porItem[it.code] || (s.porItem[it.code] = { rem: 0, due: 0, adel: 0, total: 0, primero: d });
          if (d < cov) pi.rem += x; else if (d === cov) pi.due += x; else pi.adel += x;
          pi.total += x; if (d < pi.primero) pi.primero = d;
          pi.mTop = (pi.mTop || 0) + mTop; pi.mBot = (pi.mBot || 0) + mBot;
        }
      }
      items.forEach(function (it) { for (var d2 = 0; d2 <= Math.min(cov, nW - 1); d2++) s.late += it.pend[d2]; });
      if (s.late > 0) s.lim = (A <= 0) ? 'ASSY' : 'MEDIO';
      if (j === 0 && o.reservaW0) { s.assy += Math.min(o.assySem, Number(o.reservaW0) || 0); s.remHecho += Math.min(o.assySem, Number(o.reservaW0) || 0); s.extraMan = Number(o.reservaW0) || 0; }
      s.rigUsado = o.rigSem - R; s.assyLibre = A;
      semanas.push(s);
    }
    return { semanas: fc.semanas, kPlan: kPlan, items: items, plan: semanas, famPrim: famPrim, inv0: inv0, poolFin: pool, subDe: subDe,
      totRem: items.reduce(function (a, it) { return a + (it.rem || 0); }, 0) };
  }

  // PO Balance por modelo (lo que entra al Simulador): semana 0 = target; semana 1 = vista para P1; total = todo lo no cubierto
  function poBalance(R) {
    var por = {}, orden = [];
    var w0 = R.plan[0] || { porItem: {} }, w1 = R.plan[1] || { porItem: {} };
    R.items.forEach(function (it) {
      var p0 = w0.porItem[it.code], p1 = w1.porItem[it.code];
      if (!p0 && !p1 && !it.faltaT) return;
      var sm = it.sm || it.model || it.code;
      var g = por[sm];
      if (!g) { g = por[sm] = { sm: sm, model: it.model, fam: it.fam || familia(it.model), ok: it.smOk, codes: [], rem: 0, due: 0, adel: 0, sem: 0, sig: 0, total: 0, primero: 999 }; orden.push(sm); }
      if (g.codes.indexOf(it.code) < 0) g.codes.push(it.code);
      if (p0) { g.rem += p0.rem; g.due += p0.due || 0; g.adel += p0.adel || 0; g.sem += p0.total; if (p0.primero < g.primero) g.primero = p0.primero; }
      if (p1) g.sig += p1.total;
      g.total += it.faltaT;
    });
    var lista = orden.map(function (k) { return por[k]; }).filter(function (g) { return g.sem > 0; });
    // Familias juntas: la familia más urgente primero; dentro de la familia, la variante más urgente primero
    // Todo lo que es remanente (semanas que ya debieron llegar) tiene la misma urgencia
    lista.forEach(function (g) { g.urg = g.primero < R.kPlan ? 0 : g.primero; });
    var fp = {}; lista.forEach(function (g) { if (fp[g.fam] === undefined || g.urg < fp[g.fam]) fp[g.fam] = g.urg; });
    lista.forEach(function (g) { g.p1 = g.sem + g.sig; });
    lista.sort(function (a, b) { return (fp[a.fam] - fp[b.fam]) || (a.fam < b.fam ? -1 : a.fam > b.fam ? 1 : 0) || (a.urg - b.urg) || (b.rem - a.rem) || (b.sem - a.sem); });
    var sig = orden.map(function (k) { return por[k]; }).filter(function (g) { return g.sem === 0 && g.sig > 0; });
    sig.forEach(function (g) { g.p1 = g.sig; });
    // Transición: pendientes del PO Balance manual que NO vienen en el Forecast y que se marcaron "Agregar" → al final de la prioridad
    if (S.man && S.extras) {
      var enFc = {}, extrasL = []; R.items.forEach(function (it) { enFc[it.code] = true; });
      S.man.filas.forEach(function (f) {
        if (S.extras[f.code] === false || !(f.diff > 0) || enFc[f.code]) return;
        extrasL.push({ sm: f.modelo, model: f.modelo, fam: familia(f.modelo), ok: true, codes: [f.code], rem: f.diff, due: 0, adel: 0, sem: f.diff, sig: 0, p1: f.diff, total: f.diff, primero: -1, extra: true, issue: f.issue });
      });
      lista = extrasL.concat(lista);
    }
    return { lista: lista, soloSig: sig };
  }

  // ============================ SHIPQR (envío de la semana) ============================
  // ShipQR (misma regla del Simulador): cuenta TODA tarima sin embarcar (en piso, de cualquier fecha)
  // + las embarcadas creadas desde el corte (lo que salió en el envío de la semana). Sin REMPLAZO, solo GH90.
  async function leerEnvio(ms, forzar) {
    var key = String(ms);
    if (!forzar && S._cs && S._cs.key === key && (Date.now() - S._cs.t) < 10 * 60000) return S._cs.d;
    var por = { piso: { pn: {}, modelo: {} }, emb: { pn: {}, modelo: {} }, pisoPal: [] }, vistos = {};
    var tomar = function (id, d) {
      if (vistos[id]) return; vistos[id] = true;
      if (d.motivo === 'REMPLAZO') return;
      var pn = norm(d.part_number); if (pn.indexOf('GH90') !== 0) return;
      var cr = (d.created_at && d.created_at.seconds) ? d.created_at.seconds * 1000 : 0;
      var enPiso = d.status !== 'SHIPPED';
      if (!enPiso && cr < ms) return;            // embarcada antes del corte: ya estaba en el SEA OH de Dallas
      var q = Number(d.quantity) || 0, b = enPiso ? por.piso : por.emb;
      b.pn[pn] = (b.pn[pn] || 0) + q;
      if (enPiso && d.status !== 'QC_REJECTED') por.pisoPal.push({ modelo: norm(d.modelo), pn: pn, qty: q, lb: Number(d.peso_total_lb) || 0 }); // para el contenedor
      var m = norm(d.modelo); if (m) { b.modelo[m] = b.modelo[m] || {}; b.modelo[m][pn] = (b.modelo[m][pn] || 0) + q; }
    };
    try {
      // Dos lecturas chicas: creadas desde el corte + las que siguen sin embarcar (índices simples de un campo)
      var ts = firebase.firestore.Timestamp.fromMillis(ms);
      var r = await Promise.all([
        db.collection('shipqr_pallets').where('created_at', '>=', ts).get(),
        db.collection('shipqr_pallets').where('status', '!=', 'SHIPPED').get()
      ]);
      r.forEach(function (snap) { snap.forEach(function (doc) { tomar(doc.id, doc.data()); }); });
    } catch (e) {
      var all = await db.collection('shipqr_pallets').get(); // respaldo: lectura completa
      all.forEach(function (doc) { tomar(doc.id, doc.data()); });
    }
    S._cs = { key: key, t: Date.now(), d: por };
    return por;
  }
  // Por código del Forecast; si un pallet trae un N° de parte que no viene en el Forecast pero su modelo sí, se suma al primer código de ese modelo
  function mapearCodigo(fc, b) {
    var out = {}, codes = {}, porModel = {};
    fc.filas.forEach(function (f) { codes[f.code] = true; if (f.model && !porModel[f.model]) porModel[f.model] = f.code; });
    Object.keys((b && b.pn) || {}).forEach(function (pn) { if (codes[pn]) out[pn] = (out[pn] || 0) + b.pn[pn]; });
    Object.keys((b && b.modelo) || {}).forEach(function (m) {
      var dest = porModel[m]; if (!dest) return;
      Object.keys(b.modelo[m]).forEach(function (pn) { if (!codes[pn]) out[dest] = (out[dest] || 0) + b.modelo[m][pn]; });
    });
    return out;
  }
  function envioPorCodigo(fc, por) {
    por = por || {};
    var piso = mapearCodigo(fc, por.piso), emb = mapearCodigo(fc, por.emb), out = {};
    S.shipDet = { piso: piso, emb: emb };
    Object.keys(piso).forEach(function (c) { out[c] = (out[c] || 0) + piso[c]; });
    Object.keys(emb).forEach(function (c) { out[c] = (out[c] || 0) + emb[c]; });
    return out;
  }

  // ============================ HISTORIAL (Firestore) ============================
  var COL_HIST = 'forecast_plan_hist', COL_PO = 'forecast_plan_po';
  function firma(fc) {
    var s = JSON.stringify([fc.semanas, fc.filas.map(function (f) { return [f.code, f.q, f.oh]; })]), h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36) + '-' + s.length;
  }
  function leerHist() {
    if (typeof db === 'undefined' || !db) return Promise.resolve([]);
    return db.collection(COL_HIST).orderBy('ms', 'desc').limit(50).get().then(function (snap) {
      H.lista = snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
      return db.collection(COL_PO).orderBy('ms', 'desc').limit(20).get().then(function (s2) { H.po = s2.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); return H.lista; }, function () { return H.lista; });
    });
  }
  function guardarHist() {
    if (typeof modoSoloSimulador !== 'undefined' && modoSoloSimulador) return Promise.resolve(); // Lectura: no guarda para los demás
    if (!S.fc || typeof db === 'undefined' || !db) return Promise.resolve();
    var fm = firma(S.fc);
    return (H.lista ? Promise.resolve(H.lista) : leerHist()).then(function (l) {
      if (l.some(function (x) { return x.firma === fm; })) return;
      var u = (typeof currentUser !== 'undefined' && currentUser && currentUser.email) ? currentUser.email : '';
      return db.collection(COL_HIST).add({ nombre: S.nombre, ms: Date.now(), cargadoEn: new Date().toISOString(), por: u, firma: fm,
        semanas: S.fc.semanas, filas: S.fc.filas.map(function (f) { return { code: f.code, model: f.model, desc: f.desc, oh: f.oh, po: f.po, q: f.q }; }),
        dormidos: (S.fc.dormidos || []).map(function (f) { return { code: f.code, model: f.model, desc: f.desc, oh: f.oh, po: f.po, q: f.q }; }) })
        .then(function () { return leerHist(); });
    });
  }
  function previos() { var fm = S.fc ? firma(S.fc) : ''; return (H.lista || []).filter(function (x) { return x.firma !== fm; }); }
  function prevActual() { var pv = previos(); if (!pv.length) return null; return pv.filter(function (x) { return x.id === H.compId; })[0] || pv[0]; }
  // Mapa código → { semana: cantidad } del Forecast anterior
  function mapaPrev(prev) {
    if (!prev) return null;
    var m = {}; (prev.filas || []).forEach(function (f) { var o = {}; (prev.semanas || []).forEach(function (w, j) { o[w] = Number(f.q[j]) || 0; }); m[f.code] = o; });
    return { m: m, semanas: prev.semanas || [] };
  }
  function comparar(prev) {
    var P = mapaPrev(prev); if (!P) return [];
    var comunes = S.fc.semanas.filter(function (w) { return P.semanas.indexOf(w) >= 0; });
    var N = {}; S.fc.filas.forEach(function (f) { var o = {}; S.fc.semanas.forEach(function (w, j) { o[w] = f.q[j] || 0; }); N[f.code] = { q: o, model: f.model }; });
    var tot = function (o) { return o ? comunes.reduce(function (a, w) { return a + (o[w] || 0); }, 0) : 0; };
    var out = [], codes = {};
    Object.keys(N).forEach(function (c) { codes[c] = 1; }); Object.keys(P.m).forEach(function (c) { codes[c] = 1; });
    var modelo = {}; (prev.filas || []).forEach(function (f) { modelo[f.code] = f.model; }); S.fc.filas.forEach(function (f) { modelo[f.code] = f.model; });
    Object.keys(codes).forEach(function (code) {
      var a = P.m[code], n = N[code] && N[code].q, ta = tot(a), tn = tot(n), base = { code: code, model: modelo[code] || '' };
      if (ta > 0 && tn === 0) { out.push(Object.assign({ tipo: 'desap', sem: '', antes: ta, ahora: 0, sig: ta >= 1000 }, base)); return; }
      if (ta === 0 && tn > 0) { out.push(Object.assign({ tipo: 'nuevo', sem: '', antes: 0, ahora: tn, sig: tn >= 1000 }, base)); return; }
      comunes.forEach(function (w) {
        var x = (a && a[w]) || 0, y = (n && n[w]) || 0, d = y - x; if (!d) return;
        var pct = x > 0 ? Math.abs(d) / x : 1;
        out.push(Object.assign({ tipo: d > 0 ? 'sube' : 'baja', sem: 'W' + w, antes: x, ahora: y, sig: Math.abs(d) >= 1000 && pct >= 0.2 }, base));
      });
    });
    out.sort(function (p, q) { return Math.abs(q.ahora - q.antes) - Math.abs(p.ahora - p.antes); });
    return out;
  }
  // Agrupa los cambios por familia y código, con las semanas en columnas (orden del Forecast actual)
  function pivotCambios(lista) {
    var orden = S.fc.semanas.map(function (w) { return 'W' + w; }), usadas = {}, porFam = {}, fams = [];
    lista.forEach(function (c) {
      var f = familia(c.model || c.code), F = porFam[f];
      if (!F) { F = porFam[f] = { fam: f, codes: {}, lista: [], tot: {}, diff: 0, esp: { antes: 0, ahora: 0 } }; fams.push(F); }
      var C = F.codes[c.code];
      if (!C) { C = F.codes[c.code] = { code: c.code, model: c.model, cel: {}, diff: 0, esp: null }; F.lista.push(C); }
      var d = c.ahora - c.antes; C.diff += d; F.diff += d;
      if (c.tipo === 'nuevo' || c.tipo === 'desap') { C.esp = c; F.esp.antes += c.antes; F.esp.ahora += c.ahora; return; }
      usadas[c.sem] = 1; C.cel[c.sem] = c;
      var T0 = F.tot[c.sem] || (F.tot[c.sem] = { antes: 0, ahora: 0 }); T0.antes += c.antes; T0.ahora += c.ahora;
    });
    fams.sort(function (a, b) { return Math.abs(b.diff) - Math.abs(a.diff); });
    fams.forEach(function (F) { F.lista.sort(function (a, b) { return a.code < b.code ? -1 : a.code > b.code ? 1 : 0; }); });
    return { semanas: orden.filter(function (w) { return usadas[w]; }), fams: fams };
  }

  // ============================ PANTALLA ============================
  function ponerPestana() {
    if ($('tab-fcst')) return;
    var admin = $('tab-admin');
    if (!admin || !admin.parentNode) return;
    var tab = document.createElement('div');
    tab.className = 'tab'; tab.id = 'tab-fcst'; tab.textContent = t('btn');
    tab.onclick = function () { goTab('fcst'); };
    admin.parentNode.insertBefore(tab, admin);
    var pag = document.createElement('div');
    pag.className = 'page'; pag.id = 'page-fcst';
    pag.style.cssText = 'background:#ffffff;--text:#1a1f2b;--text2:#5b6576;--bg2:#eef2f7;--bg3:#f6f8fb;--border:#cfd7e3;color:#1a1f2b;min-height:100vh;padding:1rem';
    pag.innerHTML = '<div id="fpCaja" style="max-width:1600px;margin:0 auto;color:var(--text);font-size:13px"></div>';
    var ref = $('page-admin');
    if (ref && ref.parentNode) ref.parentNode.insertBefore(pag, ref); else document.body.appendChild(pag);
    if (!puedeVerModulo('fcst')) tab.style.display = 'none';
    if (typeof activarModoSoloSimulador === 'function' && !window.__fpWrapLectura) {
      window.__fpWrapLectura = true;
      var orig = activarModoSoloSimulador;
      window.activarModoSoloSimulador = function () { var r = orig.apply(this, arguments); var tb = $('tab-fcst'); if (tb) tb.style.display = puedeVerModulo('fcst') ? '' : 'none'; return r; };
    }
    if (typeof goTab === 'function' && !window.__fpWrapGoTab) {
      window.__fpWrapGoTab = true;
      var og = goTab;
      window.goTab = function (n) { var r = og.apply(this, arguments); if (n === 'fcst') mostrar(); return r; };
    }
  }

  function mostrar() {
    var c = $('fpCaja'); if (!c) return;
    if (typeof BOM === 'undefined' || !BOM.length) { c.innerHTML = '<div style="padding:1.5rem;color:#a85f00;font-weight:600">' + esc(t('sinBom')) + '</div>'; return; }
    if (!S.planSatMs) { var ps = planSatDefault(new Date()); S.planSatMs = ps.getTime(); }
    if (!S.desdeManual) S.desdeMs = masDias(new Date(S.planSatMs), -14).getTime();
    marco();
    if (S.fc) { correr(false); return; }
    // Sin Forecast en pantalla: recupera el último guardado en Firestore
    H.cargando = true; pintarCambios();
    leerHist().then(function (l) {
      H.cargando = false;
      if (!S.fc && l && l.length) {
        var u = l[0];
        S.fc = { semanas: u.semanas || [], filas: (u.filas || []).map(function (f) { return { code: f.code, model: f.model || '', desc: f.desc || '', oh: Number(f.oh) || 0, po: Number(f.po) || 0, q: (f.q || []).map(Number) }; }), omitidos: [],
          dormidos: (u.dormidos || []).map(function (f) { return { code: f.code, model: f.model || '', desc: f.desc || '', oh: Number(f.oh) || 0, po: Number(f.po) || 0, q: (f.q || []).map(Number) }; }) };
        S.nombre = u.nombre || ''; S.cargadoMs = u.ms || 0;
        marco(); correr(false);
      } else pintarCambios();
    }).catch(function (e) { H.cargando = false; H.err = e && e.message ? e.message : String(e); pintarCambios(); });
  }

  // Forecast para el Pulp Tray: el que está en pantalla o el último guardado en Firestore (no cambia nada del Plan Forecast).
  // Solo renglones GH90 (Unit Box y los demás GH90), igual que lee el Pulp Tray su propio Excel.
  function fcParaPulp(src) {
    var por = {}, filas = [];
    (src.filas || []).concat(src.dormidos || []).forEach(function (f) {
      var code = norm(f.code); if (code.indexOf('GH90-') !== 0) return;
      var q = (f.q || []).map(function (v) { v = Number(v); return isFinite(v) && v > 0 ? v : 0; }), oh = Number(f.oh) || 0;
      var ex = por[code];
      if (ex) { q.forEach(function (v, j) { ex.q[j] += v; }); ex.oh += oh; }
      else { ex = por[code] = { code: code, desc: f.desc || '', q: q, oh: oh }; filas.push(ex); }
    });
    return { semanas: (src.semanas || []).slice(), filas: filas, omitidos: 0 };
  }
  window.fpForecastActual = function () {
    if (S.fc) return Promise.resolve({ fc: fcParaPulp(S.fc), nombre: S.nombre || '' });
    return leerHist().then(function (l) {
      if (!l || !l.length) return null;
      return { fc: fcParaPulp(l[0]), nombre: l[0].nombre || '' };
    }, function () { return null; });
  };
  function banderas() {
    var l = lang();
    var f = function (x, c) { return '<button onclick="fpIdioma(\'' + x + '\')" style="border:' + (x === l ? '2px solid #1565c0' : '1px solid transparent') + ';background:none;border-radius:4px;padding:1px;cursor:pointer"><img src="https://flagcdn.com/w40/' + c + '.png" alt="' + c.toUpperCase() + '" style="width:28px;height:20px;border-radius:3px;display:block"></button>'; };
    return '<span style="display:flex;gap:3px">' + f('es', 'mx') + f('en', 'us') + f('ko', 'kr') + '</span>';
  }
  var INP = 'background:var(--bg3,#151c2e);border:1px solid var(--border,#334);color:var(--text,#fff);border-radius:6px;padding:4px 6px';
  var BOX = 'padding:.55rem .75rem;border-radius:10px;background:var(--bg3,#151c2e);border:1px solid var(--border,#334);font-size:12px';
  var TH = 'padding:5px 7px;border-bottom:1px solid var(--border,#334);text-align:right;white-space:nowrap;color:var(--text2);position:sticky;top:0;background:var(--bg2,#0f1424)';
  var TD = 'padding:4px 7px;border-bottom:1px solid #e3e8ef;text-align:right;white-space:nowrap';
  var C_OK = 'rgba(46,160,67,.18)', C_PA = 'rgba(255,170,0,.28)', C_NO = 'rgba(229,57,53,.18)', C_WK = 'rgba(77,166,255,.12)';

  function opcionesSemana() {
    var base = planSatDefault(new Date()), h = '';
    for (var k = -1; k <= 3; k++) {
      var sat = masDias(base, 7 * k), lun = masDias(sat, -5), cub = isoWeek(masDias(sat, 2));
      h += '<option value="' + sat.getTime() + '"' + (sat.getTime() === S.planSatMs ? ' selected' : '') + '>W' + isoWeek(lun) + ' · ' + esc(t('sale')) + ' ' + fechaCorta(sat) + ' · ' + esc(t('cubre')) + ' W' + cub + '</option>';
    }
    return h;
  }

  function marco() {
    var cf = S.cfg, ck = function (b) { return b ? ' checked' : ''; };
    var zkHtml = cf.zk.map(function (z, i) {
      return '<div style="display:flex;gap:6px;align-items:center;margin:2px 0"><label style="display:flex;gap:4px;align-items:center"><input type="checkbox"' + ck(z.on) + ' onchange="fpCfgZk(' + i + ',\'on\',this.checked)"> ZK' + (i + 1) + '</label>' +
        (i === 0 ? '<span style="color:var(--text2)">' + esc(t('zkTop')) + '</span>' :
          '<label style="display:flex;gap:4px;align-items:center;color:var(--text2)"><input type="checkbox"' + ck(z.bot) + ' onchange="fpCfgZk(' + i + ',\'bot\',this.checked)"> ' + esc(t('zkTopBot')) + '</label>') + '</div>';
    }).join('');
    var num = function (k, v, w) { return '<input type="number" min="0" value="' + v + '" onchange="fpCfg(\'' + k + '\',this.value)" style="' + INP + ';width:' + (w || 80) + 'px">'; };
    var adelOpts = [1, 2, 3, 4, 6, 8, 0].map(function (n) { return '<option value="' + n + '"' + (cf.adel === n ? ' selected' : '') + '>' + esc(n ? t('semanas')(n) : t('sinLimite')) + '</option>'; }).join('');
    var dDesde = new Date(S.desdeMs || Date.now());
    $('fpCaja').innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:.7rem">' +
      '<div style="font-size:16px;font-weight:700">' + esc(t('titulo')) + ' <span title="' + esc(FP_VERSION_NOTA) + '" style="font-size:11px;font-weight:600;padding:2px 8px;border-radius:10px;background:#eef2f7;color:#1565c0;border:1px solid #cfd7e3;vertical-align:middle">' + FP_VERSION + '</span></div>' + banderas() + '</div>' +
      '<div style="padding:.5rem .7rem;border-radius:8px;background:rgba(77,166,255,.1);border:1px solid rgba(77,166,255,.35);color:#1565c0;margin-bottom:.8rem">' + esc(t('pasos')) + '</div>' +
      '<div style="display:flex;gap:.6rem;flex-wrap:wrap;align-items:center;margin-bottom:.7rem">' +
      '<button class="btn btn-primary" onclick="document.getElementById(\'fpFile\').click()" style="font-size:14px;padding:9px 16px">' + esc(t('cargar')) + '</button>' +
      '<input id="fpFile" type="file" accept=".xlsx,.xlsm,.xls" style="display:none" onchange="fpArchivo(this)">' +
      '<button class="btn btn-secondary btn-sm" onclick="document.getElementById(\'fpFileMan\').click()" title="' + esc(t('manAyuda')) + '">' + esc(t('cargarMan')) + (S.man ? ' ✓' : '') + '</button>' +
      '<input id="fpFileMan" type="file" accept=".xlsx,.xlsm,.xls" style="display:none" onchange="fpArchivoMan(this)">' +
      '<button class="btn btn-secondary btn-sm" onclick="fpRecalcular()">' + esc(t('recalc')) + '</button>' +
      '<button class="btn btn-success btn-sm" onclick="fpExcelPO()">' + esc(t('excelPO')) + '</button>' +
      '<button class="btn btn-secondary btn-sm" onclick="fpExcel()">' + esc(t('excel')) + '</button>' +
      '<span id="fpNombre" style="color:var(--text2)">' + nombreTxt() + '</span></div>' +
      det('cfg', '⚙ ' + t('secCfg'), '<span id="fpCfgRes"></span>') +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:.6rem">' +
      '<div style="' + BOX + '"><div style="color:var(--text2);margin-bottom:4px">' + esc(t('semPlan')) + '</div><select onchange="fpSemana(this.value)" style="' + INP + ';width:100%">' + opcionesSemana() + '</select>' +
      '<div style="color:var(--text2);margin:6px 0 4px">' + esc(t('envioDesde')) + '</div><input type="datetime-local" value="' + fechaHora(dDesde) + '" onchange="fpDesde(this.value)" style="' + INP + '" title="' + esc(t('envioAyuda')) + '">' +
      '<div style="color:var(--text2);margin:6px 0 4px">' + esc(t('adelantar')) + '</div><select onchange="fpCfg(\'adel\',this.value)" style="' + INP + '">' + adelOpts + '</select></div>' +
      '<div style="' + BOX + '"><div style="color:var(--text2);margin-bottom:4px">ASSY</div>' + esc(t('assy')) + ' ' + num('assyDia', cf.assyDia) + '<br><span style="display:inline-block;margin-top:6px">' + esc(t('dias')) + ' ' + num('dias', cf.dias, 55) + '</span>' +
      '<div id="fpCapAssy" style="margin-top:6px;font-weight:700"></div></div>' +
      '<div style="' + BOX + '"><div style="color:var(--text2);margin-bottom:4px">' + esc(t('rig')) + '</div>' + num('rigN', cf.rigN, 55) + ' ' + esc(t('maqs')) + ' × ' + num('rigDia', cf.rigDia) + ' ' + esc(t('pzsDia')) +
      '<div id="fpCapRig" style="margin-top:6px;font-weight:700"></div></div>' +
      '<div style="' + BOX + '"><div style="color:var(--text2);margin-bottom:4px">' + esc(t('zk')) + ' · ' + num('zkDia', cf.zkDia) + ' ' + esc(t('zkDia')) + '</div>' + zkHtml +
      '<div style="font-size:10px;color:var(--text2);margin-top:3px">' + esc(t('zk1Nota')) + '</div><div id="fpCapZk" style="margin-top:4px;font-weight:700"></div></div></div>' + FIN +
      '<div id="fpPulp"></div><div id="fpMsg" style="display:none"></div><div id="fpCambios"></div><div id="fpRes"></div>';
    pintarCap(); pintar(); pintarCambios(); pintarPulp();
  }
  function nombreTxt() {
    if (!S.nombre) return '';
    var d = S.cargadoMs ? new Date(S.cargadoMs) : null;
    return esc(t('archivo')) + ': <b style="color:var(--text)">' + esc(S.nombre) + '</b>' + (d ? ' <span style="font-size:11px">(' + esc(t('guardadoPor')) + ' ' + d.toLocaleDateString('es-MX') + ' ' + d.toTimeString().slice(0, 5) + ')</span>' : '');
  }
  function capacidades() {
    var cf = S.cfg, d = Number(cf.dias) || 0;
    var zk1 = cf.zk[0].on ? (Number(cf.zkDia) || 0) * d : 0, zkBoth = 0, zkTopOnly = zk1;
    for (var i = 1; i < 3; i++) if (cf.zk[i].on) { if (cf.zk[i].bot) zkBoth += (Number(cf.zkDia) || 0) * d; else zkTopOnly += (Number(cf.zkDia) || 0) * d; }
    return { assySem: (Number(cf.assyDia) || 0) * d, rigSem: (Number(cf.rigN) || 0) * (Number(cf.rigDia) || 0) * d, zk1Sem: zk1, zkTopSem: zkTopOnly, zkBothSem: zkBoth };
  }
  function pintarCap() {
    var c = capacidades(), cap = esc(t('capSem'));
    if ($('fpCapAssy')) $('fpCapAssy').textContent = cap + ': ' + fmt(c.assySem) + ' ' + t('juegos');
    if ($('fpCapRig')) $('fpCapRig').textContent = cap + ': ' + fmt(c.rigSem);
    if ($('fpCapZk')) $('fpCapZk').textContent = cap + ': ' + fmt(c.zkTopSem + c.zkBothSem);
    var sat = new Date(S.planSatMs || Date.now());
    if ($('fpCfgRes')) $('fpCfgRes').textContent = 'W' + isoWeek(masDias(sat, -5)) + ' · ' + t('sale') + ' ' + fechaCorta(sat) + ' · ASSY ' + fmt(c.assySem) + ' · ' + t('rig') + ' ' + fmt(c.rigSem) + ' · Zhongke ' + fmt(c.zkTopSem + c.zkBothSem);
  }
  function msg(txt, tipo) {
    var el = $('fpMsg'); if (!el) return;
    if (!txt) { el.style.display = 'none'; return; }
    var c = tipo === 'ok' ? ['#0a7d35', 'rgba(0,230,118,.12)'] : tipo === 'err' ? ['#c62828', 'rgba(255,68,68,.12)'] : ['#a85f00', 'rgba(255,186,0,.12)'];
    el.style.cssText = 'display:block;margin-bottom:.6rem;padding:.5rem .7rem;border-radius:8px;font-weight:600;white-space:pre-wrap;color:' + c[0] + ';background:' + c[1] + ';border:1px solid ' + c[0];
    el.textContent = txt;
  }
  function seccion(txt) { return '<div style="font-size:14px;font-weight:700;margin:1.1rem 0 .45rem">' + esc(txt) + '</div>'; }
  // ---- Secciones plegables: se recuerda cuáles dejó abiertas (este navegador) ----
  var ABR_KEY = 'fpAbiertos_p4', ABR_DEF = { cfg: true, cambios: false, alert: true, fc: false, sub: false, plan: false, p1: false, mat: false, trans: true, hist: false, po: true };
  function abierto(id) { try { var g = JSON.parse(localStorage.getItem(ABR_KEY) || '{}'); if (g[id] !== undefined) return !!g[id]; } catch (e) {} return !!ABR_DEF[id]; }
  function toggle(id, v) { try { var g = JSON.parse(localStorage.getItem(ABR_KEY) || '{}'); g[id] = !!v; localStorage.setItem(ABR_KEY, JSON.stringify(g)); } catch (e) {} }
  function det(id, titulo, resumen) {
    return '<details' + (abierto(id) ? ' open' : '') + ' ontoggle="fpToggle(\'' + id + '\',this.open)" style="margin:.6rem 0;border:1px solid var(--border);border-radius:10px;background:#fff">' +
      '<summary style="cursor:pointer;padding:.55rem .8rem;background:var(--bg3);border-radius:10px;list-style-position:inside">' +
      '<b style="font-size:14px">' + esc(titulo) + '</b> <span style="font-size:12px;color:var(--text2);margin-left:8px">' + (resumen || '') + '</span></summary><div style="padding:.6rem .8rem">';
  }
  var FIN = '</div></details>';
  // Marca de sección dentro de pintar(); al final se arma cada <details> con su título y resumen
  var SECT = {};
  function SEC(id, titulo) { SECT[id] = { t: titulo, r: '' }; return '\u0001' + id + '\u0001'; }
  function armar(h) {
    var p = h.split('\u0001'), out = p[0];
    for (var i = 1; i < p.length; i += 2) { var id = p[i], x = SECT[id] || { t: id, r: '' }; out += det(id, x.t, x.r) + (p[i + 1] || '') + FIN; }
    return out;
  }
  // ---- Familias plegables (clic en el renglón de la familia); se recuerda en este navegador ----
  var FAM_KEY = 'fpFamCerradas_p4';
  function famCerr() { try { return JSON.parse(localStorage.getItem(FAM_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function famHdr(tabla, fam) { return ' data-fh="' + tabla + '|' + esc(fam) + '" onclick="fpFam(\'' + tabla + '\',\'' + esc(fam) + '\')" title="' + esc(t('famClic')) + '"'; }
  function famRow(tabla, fam) { return ' data-ft="' + tabla + '|' + esc(fam) + '"'; }
  function famFlecha() { return '<span class="fpArr" style="display:inline-block;width:12px">▾</span> '; }
  function aplicarFam(raiz) {
    var c = famCerr(); raiz = raiz || document;
    raiz.querySelectorAll('tr[data-ft]').forEach(function (r) { r.style.display = c[r.getAttribute('data-ft')] ? 'none' : ''; });
    raiz.querySelectorAll('tr[data-fh]').forEach(function (r) { r.style.cursor = 'pointer'; var a = r.querySelector('.fpArr'); if (a) a.textContent = c[r.getAttribute('data-fh')] ? '▸' : '▾'; });
  }
  function fam(tabla, f) { var c = famCerr(), k = tabla + '|' + f; if (c[k]) delete c[k]; else c[k] = true; try { localStorage.setItem(FAM_KEY, JSON.stringify(c)); } catch (e) {} aplicarFam(); }
  function famTodas(tabla, abrir) {
    var c = famCerr();
    document.querySelectorAll('tr[data-fh^="' + tabla + '|"]').forEach(function (r) { var k = r.getAttribute('data-fh'); if (abrir) delete c[k]; else c[k] = true; });
    try { localStorage.setItem(FAM_KEY, JSON.stringify(c)); } catch (e) {} aplicarFam();
  }
  function botonesFam(tabla) { return '<div style="font-size:11px;margin:.2rem 0 .35rem"><a href="#" onclick="fpFamTodas(\'' + tabla + '\',true);return false" style="color:#1565c0">⊞ ' + esc(t('abrirFam')) + '</a> · <a href="#" onclick="fpFamTodas(\'' + tabla + '\',false);return false" style="color:#1565c0">⊟ ' + esc(t('cerrarFam')) + '</a></div>'; }
  function celdaPend(g) { return '<td style="' + TD + (g.pend ? ';color:#a85f00;font-weight:600' : ';color:var(--text2)') + '" title="' + esc(S.man ? t('pendTitMan') : t('pendTit')) + '">' + fmt(g.pend) + (g.pendIssue ? '<div style="font-size:10px;font-weight:400">' + esc(g.pendIssue) + '</div>' : '') + '</td>'; }
  function celdaEnvio(it) {
    var D = S.shipDet || { piso: {}, emb: {} }, p = D.piso[it.code] || 0, e = D.emb[it.code] || 0;
    if (!it.envio) return '<td style="' + TD + ';color:var(--text2)">0</td>';
    return '<td style="' + TD + '" title="' + esc(t('enPiso')) + ': ' + fmt(p) + ' · ' + esc(t('embarcado')) + ': ' + fmt(e) + '">' + fmt(it.envio) +
      '<div style="font-size:10px;color:var(--text2)">' + (p ? esc(t('enPiso')) + ' ' + fmt(p) : '') + (p && e ? ' · ' : '') + (e ? esc(t('emb')) + ' ' + fmt(e) : '') + '</div></td>';
  }
  // ---- Desglose del target: Remanente + demanda de Dallas de la semana + adelanto de semanas futuras (todo dentro de la capacidad) ----
  var DSX = {
    es: { rem: 'rem.', due: 'sem.', adel: 'adel.', ley: function (w, c, u) { return 'Esta semana (target) = 🟥 Remanente (lo que no salió antes) + 🟦 Demanda de Dallas de ' + w + ' (la cubre el embarque del sábado) + ⬜ Adelanto de semanas futuras. Tope: capacidad ASSY ' + c + ' pzas; lo que no cabe pasa a "Semana siguiente". Usado: ' + u + ' de ' + c + '.'; } },
    en: { rem: 'rem.', due: 'wk', adel: 'adv.', ley: function (w, c, u) { return 'This week (target) = 🟥 Carry-over (not produced before) + 🟦 Dallas demand for ' + w + ' (covered by Saturday shipment) + ⬜ Advance of future weeks. Cap: ASSY capacity ' + c + ' pcs; what does not fit moves to "Next week". Used: ' + u + ' of ' + c + '.'; } },
    ko: { rem: '이월', due: '주간', adel: '선행', ley: function (w, c, u) { return '이번 주(목표) = 🟥 이월 (이전 미생산) + 🟦 ' + w + ' Dallas 수요 (토요일 선적분) + ⬜ 향후 주 선행 생산. 상한: ASSY 용량 ' + c + ' pcs; 초과분은 "다음 주"로 이동. 사용: ' + u + ' / ' + c + '.'; } }
  };
  function dsx(k) { var l = 'es'; try { l = localStorage.getItem('autoChkLang') || 'es'; } catch (e) {} return (DSX[l] || DSX.es)[k]; }
  function desg(g) {
    var p = [];
    if (g.rem > 0) p.push('<span style="color:#c62828">' + fmt(g.rem) + ' ' + esc(dsx('rem')) + '</span>');
    if (g.due > 0) p.push('<span style="color:#1565c0">' + fmt(g.due) + ' ' + esc(dsx('due')) + '</span>');
    if (g.adel > 0) p.push('<span style="color:#607080">' + fmt(g.adel) + ' ' + esc(dsx('adel')) + '</span>');
    if (!p.length) return '';
    return '<div style="font-size:10px;font-weight:500;white-space:nowrap;line-height:1.3">' + p.join(' + ') + '</div>';
  }
  function leyendaTarget(R, cap, usado) {
    var col = usado > cap ? '#c62828' : '#0a7d35';
    return '<div style="font-size:12px;margin:.2rem 0 .5rem;padding:.4rem .7rem;border-radius:8px;background:#f1f6fc;border:1px solid #cfe0f3;color:#33475b">' +
      esc(dsx('ley')(wl(R, R.kPlan), fmt(cap), fmt(usado))) + ' <b style="color:' + col + '">' + (usado > cap ? '⚠' : '✓') + '</b></div>';
  }
  // Pulp Tray: pedir a más tardar = lunes de la semana de producción j − entrega del proveedor (misma llave que la pestaña Pulp Tray)
  function leadPulp() { var n = 1; try { var v = localStorage.getItem('ptLeadSem'); if (v !== null && v !== '') n = parseInt(v, 10); } catch (e) {} return (isFinite(n) && n >= 0 && n <= 8) ? n : 1; }
  function pulpPedirPor(j) {
    var lun = masDias(masDias(new Date(S.planSatMs), 7 * j), -5), o = masDias(lun, -7 * leadPulp()); o.setHours(0, 0, 0, 0);
    var h = new Date(); h.setHours(0, 0, 0, 0); var lh = masDias(h, -((h.getDay() + 6) % 7));
    return (o.getTime() <= lh.getTime() ? '⚠ ' : '') + 'W' + isoWeek(o);
  }
  function wl(R, i) { return i >= 0 && i < R.semanas.length ? 'W' + R.semanas[i] : '—'; }

  function pintar() {
    var cont = $('fpRes'); if (!cont) return;
    if (!S.res) { cont.innerHTML = '<div style="padding:1.5rem;text-align:center;color:var(--text2)">' + esc(S.fc ? t('leyendo') : t('vacio')) + '</div>'; return; }
    var R = S.res, h = '', cap = capacidades();
    var prev = prevActual(), PM = mapaPrev(prev);

    // ---------- Alertas ----------
    SECT = {};
    h += SEC('alert', '⚠ ' + t('secAlert'));
    var al = [];
    if (R.totRem > 0) al.push(t('alertRem')(fmt(R.totRem)));
    var s1 = R.plan.filter(function (s) { return s.stripFalta > 0; })[0], b1 = R.plan.filter(function (s) { return s.bunFalta > 0; })[0];
    if (s1) al.push(t('alertStrip')(wl(R, s1.cov) + ' (prod. W' + isoWeek(masDias(masDias(new Date(S.planSatMs), 7 * s1.j), -5)) + ')', fmt(s1.stripFalta)));
    var p1x = R.plan.filter(function (s) { return s.pulpFalta > 0; })[0];
    if (p1x) al.push(t('alertPulp')(wl(R, p1x.cov) + ' (prod. W' + isoWeek(masDias(masDias(new Date(S.planSatMs), 7 * p1x.j), -5)) + ')', fmt(p1x.pulpFalta), pulpPedirPor(p1x.j)));
    if (b1) al.push(t('alertBun')(wl(R, b1.cov) + ' (prod. W' + isoWeek(masDias(masDias(new Date(S.planSatMs), 7 * b1.j), -5)) + ')', fmt(b1.bunFalta)));
    var tarde = R.plan.filter(function (s) { return s.late > 0; });
    tarde.slice(0, 4).forEach(function (s) { al.push(t('alertLate')(wl(R, s.cov), fmt(s.late), s.lim === 'ASSY' ? t('limASSY') : t('limMedio'))); });
    if (tarde.length > 4) al.push(t('masSem')(tarde.length - 4));
    try { var CTa = contenedor(R); if (CTa && CTa.pasa) al.push(ctx('alerta')(fmt(CTa.totPal), fmt(CTa.capPal), CTa.nec, fmt(CTa.totLb), fmt(CTa.capLb))); } catch (e) {}
    SECT.alert.r = al.length ? '<span style="color:#c62828;font-weight:700">' + esc(t('nAlertas')(al.length)) + '</span>' : '<span style="color:#0a7d35">' + esc(t('alertOk')) + '</span>';
    h += al.length ? '<div style="padding:.6rem .8rem;border-radius:8px;border:1px solid #c62828;background:rgba(255,68,68,.1);color:#b71c1c;line-height:1.7">' + al.map(esc).join('<br>') + '</div>'
      : '<div style="color:#0a7d35;font-weight:600">' + esc(t('alertOk')) + '</div>';
    var noBom = []; R.items.forEach(function (it) { if (!it.smOk && it.faltaT > 0 && noBom.indexOf(it.model || it.code) < 0) noBom.push(it.model || it.code); });
    if (noBom.length) h += '<div style="margin-top:.4rem;font-size:12px;color:#a85f00">' + esc(t('noBom')(noBom.join(', '))) + '</div>';

    // ---------- Forecast y cobertura ----------
    h += SEC('fc', '📋 ' + t('secFc'));
    var Dt = S.shipDet || { piso: {}, emb: {} }, sp = 0, se = 0; Object.keys(Dt.piso).forEach(function (k) { sp += Dt.piso[k]; }); Object.keys(Dt.emb).forEach(function (k) { se += Dt.emb[k]; });
    SECT.fc.r = esc(t('resFc')(R.items.length, fmt(R.items.reduce(function (a, it) { return a + it.faltaT; }, 0)), fmt(R.totRem))) + ' · ShipQR: ' + esc(t('enPiso')) + ' <b>' + fmt(sp) + '</b> · ' + esc(t('embarcado')) + ' <b>' + fmt(se) + '</b>';
    h += '<div style="display:flex;gap:12px;flex-wrap:wrap;font-size:11px;color:var(--text2);margin-bottom:.4rem">' +
      [[C_OK, t('leyCub')], [C_PA, t('leyPar')], [C_NO, t('leyNo')]].map(function (x) { return '<span style="display:flex;gap:4px;align-items:center"><span style="width:12px;height:12px;border-radius:3px;background:' + x[0] + '"></span>' + esc(x[1]) + '</span>'; }).join('') +
      '<span style="display:flex;gap:4px;align-items:center"><span style="width:12px;height:12px;border-radius:3px;border:2px solid #c62828"></span>' + esc(t('leyRem')) + '</span><span>' + esc(t('leyCambio')) + '</span></div>';
    var fc = t('fCols');
    h += botonesFam('fc');
    h += '<div style="overflow:auto;max-height:70vh;border:1px solid var(--border,#334);border-radius:8px"><table style="border-collapse:collapse;font-size:12px;width:max-content"><thead><tr>' +
      fc.map(function (x, i) { return '<th style="' + TH + (i < 3 ? ';text-align:left' : '') + '">' + esc(x) + '</th>'; }).join('') +
      R.semanas.map(function (w, i) { return '<th style="' + TH + ';background:' + (i === R.kPlan ? 'rgba(77,166,255,.35)' : 'var(--bg2,#0f1424)') + ';color:#1565c0" title="' + (i === R.kPlan ? esc(t('estePlan')) : '') + '">W' + w + (i === R.kPlan ? ' ◀<div style="font-size:10px;font-weight:600;color:#1565c0">' + esc(t('estePlanCorto')) + '</div>' : '') + '</th>'; }).join('') +
      '<th style="' + TH + '">' + esc(t('fRem')) + '</th><th style="' + TH + '">' + esc(t('fFalta')) + '</th><th style="' + TH + ';text-align:left">' + esc(t('fCambio')) + '</th></tr></thead><tbody>';
    var tot = { oh: 0, env: 0, cub: 0, rem: 0, falta: 0, q: R.semanas.map(function () { return 0; }) };
    // Agrupado por familia (la familia más urgente primero) con subtotal
    var fp0 = R.famPrim || {}, listaFc = R.items.slice().sort(function (a, b) { return ((fp0[a.fam] || 0) - (fp0[b.fam] || 0)) || (a.fam < b.fam ? -1 : a.fam > b.fam ? 1 : 0) || (a.idx - b.idx); });
    var fsum = {}; listaFc.forEach(function (it) { var f = fsum[it.fam] || (fsum[it.fam] = { n: 0, oh: 0, env: 0, cub: 0, rem: 0, falta: 0, q: R.semanas.map(function () { return 0; }) }); f.n++; f.oh += it.oh; f.env += it.envio; f.cub += it.cubierto; f.rem += it.rem; f.falta += it.faltaT; it.q.forEach(function (v, i) { f.q[i] += v; }); });
    var famAntFc = null;
    listaFc.forEach(function (it) {
      if (it.fam !== famAntFc) {
        famAntFc = it.fam; var F = fsum[it.fam], ST = TD + ';background:rgba(21,101,192,.08);color:#1565c0;font-weight:700';
        h += '<tr' + famHdr('fc', it.fam) + '><td style="' + ST + ';text-align:left" colspan="3">' + famFlecha() + esc(it.fam) + ' <span style="font-weight:400">(' + esc(t('variantes')(F.n)) + ')</span></td><td style="' + ST + '">' + fmt(F.oh) + '</td><td style="' + ST + '">' + fmt(F.env) + '</td><td style="' + ST + '">' + fmt(F.cub) + '</td>' +
          F.q.map(function (v) { return '<td style="' + ST + '">' + fmt(v) + '</td>'; }).join('') + '<td style="' + ST + '">' + fmt(F.rem) + '</td><td style="' + ST + '">' + fmt(F.falta) + '</td><td style="' + ST + '"></td></tr>';
      }
      tot.oh += it.oh; tot.env += it.envio; tot.cub += it.cubierto; tot.rem += it.rem; tot.falta += it.faltaT;
      var pq = PM ? PM.m[it.code] : null, sube = 0, baja = 0;
      h += '<tr' + famRow('fc', it.fam) + '><td style="' + TD + ';text-align:left;font-weight:600">' + esc(it.code) + '</td><td style="' + TD + ';text-align:left">' + esc(it.model) + '</td>' +
        '<td style="' + TD + ';text-align:left;color:var(--text2);max-width:220px;overflow:hidden;text-overflow:ellipsis" title="' + esc(it.desc) + '">' + esc(it.desc) + '</td>' +
        '<td style="' + TD + '">' + fmt(it.oh) + '</td>' + celdaEnvio(it) + '<td style="' + TD + ';font-weight:700">' + fmt(it.cubierto) + '</td>';
      it.q.forEach(function (v, i) {
        tot.q[i] += v;
        var f = it.falta[i], bg = '', extra = '', borde = '';
        if (v > 0) {
          if (f === 0) bg = C_OK; else if (it.cub[i] > 0) { bg = C_PA; extra = '<div style="font-size:10px;color:#d84315">' + esc(t('faltaX')(fmt(f))) + '</div>'; } else bg = C_NO;
          if (f > 0 && i < R.kPlan) borde = ';outline:2px solid #c62828;outline-offset:-2px;font-weight:700';
        }
        var flecha = '', tit = '';
        if (PM && PM.semanas.indexOf(R.semanas[i]) >= 0) {
          var a = pq ? (pq[R.semanas[i]] || 0) : 0;
          if (pq && a !== v) { flecha = '<span style="font-size:10px;color:' + (v > a ? '#c62828' : '#0a7d35') + '">' + (v > a ? '▲' : '▼') + '</span> '; tit = esc(t('antes')) + ': ' + fmt(a); if (v > a) sube++; else baja++; }
        }
        h += '<td style="' + TD + (bg ? ';background:' + bg : ';color:var(--text2)') + borde + '"' + (tit ? ' title="' + tit + '"' : '') + '>' + flecha + (v ? fmt(v) : '0') + extra + '</td>';
      });
      var cambio = !PM ? '' : (!pq ? '<span style="color:#1565c0">' + esc(t('nuevo')) + '</span>' : (sube || baja) ? (sube >= baja ? '<span style="color:#c62828">' + esc(t('sube')) + '</span>' : '<span style="color:#0a7d35">' + esc(t('baja')) + '</span>') : '<span style="color:var(--text2)">' + esc(t('igual')) + '</span>');
      h += '<td style="' + TD + (it.rem ? ';color:#c62828;font-weight:700' : ';color:var(--text2)') + '">' + (it.rem ? fmt(it.rem) : '—') + '</td>' +
        '<td style="' + TD + ';font-weight:700' + (it.faltaT ? ';color:#d84315' : ';color:#0a7d35') + '">' + fmt(it.faltaT) + '</td><td style="' + TD + ';text-align:left">' + cambio + '</td></tr>';
    });
    h += '<tr style="font-weight:700;background:#f1f4f8"><td style="' + TD + ';text-align:left" colspan="3">' + esc(t('total')) + '</td><td style="' + TD + '">' + fmt(tot.oh) + '</td><td style="' + TD + '">' + fmt(tot.env) + '</td><td style="' + TD + '">' + fmt(tot.cub) + '</td>' +
      tot.q.map(function (v) { return '<td style="' + TD + '">' + fmt(v) + '</td>'; }).join('') + '<td style="' + TD + ';color:#c62828">' + fmt(tot.rem) + '</td><td style="' + TD + ';color:#d84315">' + fmt(tot.falta) + '</td><td style="' + TD + '"></td></tr>';
    h += '</tbody></table></div>';
    var dm = S.fc.dormidos || [];
    if (dm.length) {
      h += '<details style="margin-top:.6rem;padding:.4rem .8rem;border-radius:8px;border:1px dashed var(--border)"><summary style="cursor:pointer;font-size:12px;color:var(--text2)">' + esc(t('dormidos')(dm.length)) + '</summary>' +
        '<div style="overflow-x:auto;margin-top:.4rem"><table style="border-collapse:collapse;font-size:12px;width:max-content;color:var(--text2)"><thead><tr>' +
        ['Row Labels', 'Top Model', t('fCols')[2], 'SEA OH'].map(function (x, i) { return '<th style="' + TH + (i < 3 ? ';text-align:left' : '') + '">' + esc(x) + '</th>'; }).join('') +
        R.semanas.map(function (w) { return '<th style="' + TH + '">W' + w + '</th>'; }).join('') + '<th style="' + TH + '">' + esc(t('total')) + '</th></tr></thead><tbody>' +
        dm.map(function (f) {
          return '<tr><td style="' + TD + ';text-align:left">' + esc(f.code) + '</td><td style="' + TD + ';text-align:left">' + esc(f.model) + '</td><td style="' + TD + ';text-align:left;max-width:220px;overflow:hidden;text-overflow:ellipsis" title="' + esc(f.desc) + '">' + esc(f.desc) + '</td><td style="' + TD + '">' + fmt(f.oh) + '</td>' +
            f.q.map(function (v) { return '<td style="' + TD + '">' + (v ? fmt(v) : '0') + '</td>'; }).join('') + '<td style="' + TD + ';font-weight:700">' + fmt(suma(f.q)) + '</td></tr>';
        }).join('') + '</tbody></table></div></details>';
    }

    // ---------- Sub-ítems ya hechos ----------
    h += SEC('sub', '🧩 ' + t('secSub'));
    var ts = window._ultimoSyncIMS, edad = ts ? Math.max(0, Math.round((Date.now() - ts) / 60000)) : -1;
    h += '<div style="font-size:11px;color:var(--text2);margin-bottom:.4rem">' + esc(t('subNota')) + ' · <span style="color:' + (edad < 0 || edad > 120 ? '#a85f00' : '#0a7d35') + '">' + esc(edad < 0 ? t('imsNunca') : t('imsEdad')(edad)) + '</span></div>';
    var sc = t('sCols'), vistosSm = {}, sat00 = new Date(S.planSatMs);
    var desdeSem = function (code, campo) {
      for (var j = 0; j < R.plan.length; j++) if (R.plan[j][campo][code]) return 'W' + isoWeek(masDias(masDias(sat00, 7 * j), -5)) + ' (' + fmt(R.plan[j][campo][code]) + ')';
      return '';
    };
    var desdePulp = function (code) {
      for (var j = 0; j < R.plan.length; j++) if (R.plan[j].pulpPor[code]) return pulpPedirPor(j) + ' (' + fmt(R.plan[j].pulpPor[code]) + ')';
      return '';
    };
    var celda = function (x) { if (!x) return '—'; if (!x.key) return '<span style="color:#a85f00">' + esc(t('dudoso')(x.dudoso)) + '</span>'; return '<b>' + fmt(R.inv0[x.key]) + '</b> <span style="font-size:10px;color:var(--text2)">' + esc(x.pn) + '</span>'; };
    h += '<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:12px;width:max-content"><thead><tr>' +
      sc.map(function (x, i) { return '<th style="' + TH + (i === 0 ? ';text-align:left' : '') + '">' + esc(x) + '</th>'; }).join('') + '</tr></thead><tbody>';
    R.items.forEach(function (it) {
      if (!it.smOk || vistosSm[it.sm] || !it.faltaT) return; vistosSm[it.sm] = true;
      var sb = R.subDe[it.code] || {}, codes = R.items.filter(function (x) { return x.sm === it.sm; }).map(function (x) { return x.code; });
      var hS = '', hB = '', hP = ''; codes.forEach(function (c) { hS = hS || desdeSem(c, 'stripPor'); hB = hB || desdeSem(c, 'bunPor'); hP = hP || desdePulp(c); });
      h += '<tr><td style="' + TD + ';text-align:left;font-weight:600">' + esc(it.sm) + '</td><td style="' + TD + '">' + celda(sb.top) + '</td><td style="' + TD + '">' + celda(sb.bot) + '</td>' +
        '<td style="' + TD + '">' + celda(sb.strip) + '</td><td style="' + TD + '">' + celda(sb.bun) + '</td><td style="' + TD + ';color:var(--text2)">' + (sb.bun && sb.bun.key ? fmt(invP3(sb.bun.pn)) : '—') + '</td><td style="' + TD + '">' + celda(sb.pulp) + '</td>' +
        '<td style="' + TD + (hS ? ';color:#a85f00' : ';color:#0a7d35') + '">' + esc(hS || (sb.strip && sb.strip.key ? t('alcanza') : '—')) + '</td>' +
        '<td style="' + TD + (hB ? ';color:#a85f00' : ';color:#0a7d35') + '">' + esc(hB || (sb.bun && sb.bun.key ? t('alcanza') : '—')) + '</td>' +
        '<td style="' + TD + (hP ? ';color:#a85f00' : ';color:#0a7d35') + '">' + esc(hP || (sb.pulp && sb.pulp.key ? t('alcanza') : '—')) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    SECT.sub.r = esc(t('resSub')(Object.keys(vistosSm).length));

    // ---------- Plan semanal ----------
    h += SEC('plan', '📅 ' + t('secPlan'));
    var p0 = R.plan[0] || { assy: 0 }, nTarde = R.plan.filter(function (x) { return x.late > 0; }).length;
    SECT.plan.r = esc(t('resPlan')(fmt(p0.assy), fmt(cap.assySem))) + (nTarde ? ' · <span style="color:#c62828">' + esc(t('resTarde')(nTarde)) + '</span>' : '');
    var pc = t('pCols');
    h += '<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:12px;width:max-content"><thead><tr>' +
      pc.map(function (x, i) { return '<th style="' + TH + (i < 3 ? ';text-align:left' : '') + '">' + esc(x) + '</th>'; }).join('') + '</tr></thead><tbody>';
    var sat0 = new Date(S.planSatMs);
    R.plan.forEach(function (s) {
      var sat = masDias(sat0, 7 * s.j), lun = masDias(sat, -5);
      var lleno = s.assyLibre <= 0, rigLleno = s.rigUsado >= cap.rigSem && cap.rigSem > 0;
      h += '<tr' + (s.j === 0 ? ' style="background:' + C_WK + '"' : '') + '><td style="' + TD + ';text-align:left;font-weight:700;color:#1565c0">W' + isoWeek(lun) + '</td><td style="' + TD + ';text-align:left">' + fechaCorta(sat) + '</td><td style="' + TD + ';text-align:left">' + wl(R, s.cov) + '</td>' +
        '<td style="' + TD + (s.remIn ? ';color:#c62828' : ';color:var(--text2)') + '">' + fmt(s.remIn) + '</td><td style="' + TD + '">' + fmt(s.pide) + '</td>' +
        '<td style="' + TD + ';font-weight:700' + (lleno ? ';background:' + C_PA : '') + '">' + fmt(s.assy) + ' <span style="font-size:10px;color:var(--text2)">/ ' + fmt(cap.assySem) + '</span></td>' +
        '<td style="' + TD + (s.adel ? ';color:#0a7d35' : ';color:var(--text2)') + '">' + fmt(s.adel) + '</td>' +
        '<td style="' + TD + (s.topInv ? ';color:#0a7d35' : ';color:var(--text2)') + '">' + fmt(s.topInv) + '</td><td style="' + TD + (s.botInv ? ';color:#0a7d35' : ';color:var(--text2)') + '">' + fmt(s.botInv) + '</td>' +
        '<td style="' + TD + '">' + fmt(s.topZk) + '</td><td style="' + TD + '">' + fmt(s.botZk) + '</td><td style="' + TD + '">' + fmt(s.topRig) + '</td><td style="' + TD + '">' + fmt(s.botRig) + '</td>' +
        '<td style="' + TD + (rigLleno ? ';background:' + C_PA : '') + '">' + fmt(s.rigUsado) + ' <span style="font-size:10px;color:var(--text2)">/ ' + fmt(cap.rigSem) + '</span></td>' +
        '<td style="' + TD + (s.stripFalta ? ';color:#a85f00' : ';color:var(--text2)') + '">' + fmt(s.stripFalta) + '</td><td style="' + TD + (s.bunFalta ? ';color:#a85f00' : ';color:var(--text2)') + '">' + fmt(s.bunFalta) + '</td><td style="' + TD + (s.pulpFalta ? ';color:#a85f00' : ';color:var(--text2)') + '">' + fmt(s.pulpFalta) + '</td>' +
        '<td style="' + TD + (s.late ? ';background:' + C_NO + ';color:#c62828;font-weight:700' : ';color:var(--text2)') + '">' + (s.late ? fmt(s.late) : '—') + '</td></tr>';
    });
    h += '</tbody></table></div>';

    // ---------- Materiales del plan (motor del Consolidado) ----------
    var lun0 = masDias(sat0, -5), M = S.mat || { plantas: {}, ok: false };
    var tablaMat = function (lista, esP1) {
      if (!lista || !lista.length) return '<div style="color:#0a7d35;font-size:12px;margin:.3rem 0">' + esc(t('matOk')) + '</div>';
      var hh = '<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:12px;width:max-content"><thead><tr>' +
        t('matCols').map(function (x, i) { return '<th style="' + TH + (i < 3 ? ';text-align:left' : '') + '">' + esc(x) + (i === 3 ? ' W' + isoWeek(lun0) : '') + '</th>'; }).join('') + '</tr></thead><tbody>';
      var famAnt = null;
      lista.forEach(function (x) {
        if (esP1 && x.fams[0] !== famAnt) { famAnt = x.fams[0]; hh += '<tr' + famHdr('p1', x.fams[0]) + '><td colspan="7" style="' + TD + ';text-align:left;background:rgba(21,101,192,.08);color:#1565c0;font-weight:700">' + famFlecha() + esc(x.fams.join(' / ')) + '</td></tr>'; }
        hh += '<tr' + (esP1 ? famRow('p1', x.fams[0]) : '') + '><td style="' + TD + ';text-align:left;font-weight:600">' + esc(x.pn) + '</td><td style="' + TD + ';text-align:left">' + esc(x.desc) + '</td>' +
          '<td style="' + TD + ';text-align:left;color:var(--text2);white-space:normal;max-width:320px">' + esc(x.modelos.join(' · ')) + '</td>' +
          '<td style="' + TD + '">' + fmt(x.f0) + '</td><td style="' + TD + ';font-weight:700">' + fmt(x.f2) + '</td><td style="' + TD + '">' + fmt(x.inv) + '</td>' +
          '<td style="' + TD + ';font-weight:700;color:#a85f00">' + fmt(x.pedir) + '</td></tr>';
      });
      return hh + '</tbody></table></div>';
    };
    var P1L = (M.plantas.P1 && M.plantas.P1.lista) || [];
    h += SEC('p1', '🖨 ' + t('secP1'));
    SECT.p1.r = !M.ok ? '<span style="color:#a85f00">' + esc(t('matErr')) + '</span>' : esc(t('resP1')(P1L.length, fmt(P1L.reduce(function (a, x) { return a + x.pedir; }, 0))));
    h += '<div style="font-size:11px;color:var(--text2);margin-bottom:.4rem">' + esc(t('p1Nota')) + '</div>' + (M.ok && P1L.length ? botonesFam('p1') : '') + (M.ok ? tablaMat(P1L, true) : '<div style="color:#a85f00">' + esc(t('matErr')) + '</div>');
    var otras = ['P3', 'P4', 'ALIBER'].filter(function (pl) { return M.plantas[pl] && M.plantas[pl].lista.length; });
    h += SEC('mat', '📦 ' + t('secMat'));
    SECT.mat.r = !M.ok ? '' : esc(otras.map(function (pl) { return pl + ': ' + M.plantas[pl].lista.length; }).join(' · ') || t('matOk'));
    h += '<div style="font-size:11px;color:var(--text2);margin-bottom:.4rem">' + esc(t('matNota')) + '</div>';
    if (M.ok) ['P3', 'P4', 'ALIBER'].forEach(function (pl) { h += '<div style="font-weight:700;margin:.6rem 0 .3rem">' + esc(pl) + '</div>' + tablaMat(M.plantas[pl] && M.plantas[pl].lista, false); });

    // ---------- Transición: manual vs Forecast ----------
    if (S.man) {
      var POt = poBalance(R), porCode = {}, codesFc = {};
      POt.lista.concat(POt.soloSig).forEach(function (g) { g.codes.forEach(function (c) { porCode[c] = g; }); });
      S.fc.filas.forEach(function (f) { codesFc[f.code] = true; });
      var cnt = { ok: 0, dos: 0, menos: 0, no: 0 }, tMan = 0, filasT = '';
      S.man.filas.forEach(function (f) {
        var g = porCode[f.code] || null, sem = g ? g.sem : 0, sig = g ? g.sig : 0, est, col;
        tMan += f.diff;
        if (!codesFc[f.code]) { est = t('trNo'); col = '#c62828'; cnt.no++; }
        else if (!f.diff) { est = t('trSin'); col = 'var(--text2)'; }
        else {
          var itx = null; R.items.forEach(function (it) { if (it.code === f.code) itx = it; });
          if (itx && itx.prevExtra > 0) { est = t('trAparte')(fmt(itx.prevExtra)); col = '#a85f00'; cnt.menos++; }
          else { est = t('trRem'); col = '#0a7d35'; cnt.ok++; }
        }
        filasT += '<tr><td style="' + TD + ';text-align:left;font-weight:600">' + esc(f.modelo) + '</td><td style="' + TD + ';text-align:left;color:var(--text2)">' + esc(f.code) + '</td>' +
          '<td style="' + TD + '">' + fmt(f.po) + '</td><td style="' + TD + '">' + fmt(f.ship) + '</td><td style="' + TD + ';font-weight:700;color:#a85f00">' + fmt(f.diff) + '</td><td style="' + TD + ';text-align:left">' + esc(f.issue) + '</td>' +
          '<td style="' + TD + ';color:#1565c0;font-weight:700">' + (g ? fmt(sem) : '—') + '</td><td style="' + TD + '">' + (g ? fmt(sem + sig) : '—') + '</td><td style="' + TD + ';text-align:left;font-weight:600;color:' + col + '">' + esc(est) + ((!codesFc[f.code] && f.diff > 0) ? ' <label style="color:var(--text);font-weight:400;margin-left:6px"><input type="checkbox"' + (S.extras[f.code] !== false ? ' checked' : '') + ' onchange="fpExtra(\'' + esc(f.code) + '\',this.checked)"> ' + esc(t('agregarPO')) + '</label>' : '') + '</td></tr>';
      });
      h += SEC('trans', '🔁 ' + t('secTrans'));
      SECT.trans.r = esc(t('resTrans')(S.man.filas.length, fmt(tMan))) + (cnt.menos || cnt.no ? ' · <span style="color:#c62828;font-weight:700">' + esc(t('resTransAl')(cnt.menos, cnt.no)) + '</span>' : ' · <span style="color:#0a7d35">' + esc(t('resTransOk')) + '</span>');
      h += '<div style="font-size:11px;color:var(--text2);margin-bottom:.4rem">' + esc(t('transNota')) + ' <b>' + esc(S.man.nombre || '') + '</b> <a href="#" onclick="fpQuitarManual();return false" style="color:#c62828;margin-left:8px">' + esc(t('quitarMan')) + '</a></div>' +
        '<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:12px;width:max-content"><thead><tr>' +
        t('trCols').map(function (x, i) { return '<th style="' + TH + (i < 2 || i === 5 || i === 8 ? ';text-align:left' : '') + '">' + esc(x) + '</th>'; }).join('') + '</tr></thead><tbody>' + filasT +
        '<tr style="font-weight:700;background:#f1f4f8"><td style="' + TD + ';text-align:left" colspan="4">' + esc(t('total')) + '</td><td style="' + TD + ';color:#a85f00">' + fmt(tMan) + '</td><td colspan="4" style="' + TD + '"></td></tr></tbody></table></div>';
    }

    // ---------- Historial ----------
    var HL = H.lista || [], fmS = S.fc ? firma(S.fc) : '';
    h += SEC('hist', '🗂 ' + t('secHist'));
    SECT.hist.r = esc(t('resHist')(HL.length, (H.po || []).length));
    h += '<div style="font-size:11px;color:var(--text2);margin-bottom:.4rem">' + esc(t('histNota')) + '</div>';
    if (HL.length) {
      h += '<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:12px;width:max-content"><thead><tr>' + t('hCols').map(function (x, i) { return '<th style="' + TH + (i < 3 ? ';text-align:left' : '') + '">' + esc(x) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        HL.map(function (x) {
          var d = new Date(x.ms), sem = (x.semanas || []), tot = (x.filas || []).reduce(function (a, f) { return a + suma((f.q || []).map(Number)); }, 0), act = x.firma === fmS;
          return '<tr' + (act ? ' style="background:rgba(21,101,192,.08)"' : '') + '><td style="' + TD + ';text-align:left">' + esc(d.toLocaleDateString('es-MX') + ' ' + d.toTimeString().slice(0, 5)) + '</td><td style="' + TD + ';text-align:left;font-weight:600">' + esc(x.nombre || '') + '</td><td style="' + TD + ';text-align:left;color:var(--text2)">' + esc(x.por || '') + '</td>' +
            '<td style="' + TD + '">' + (sem.length ? 'W' + sem[0] + '–W' + sem[sem.length - 1] : '') + '</td><td style="' + TD + '">' + fmt((x.filas || []).length) + '</td><td style="' + TD + '">' + fmt(tot) + '</td>' +
            '<td style="' + TD + '">' + (act ? '<b style="color:#1565c0">' + esc(t('actual')) + '</b>' : '<a href="#" onclick="fpComparar(\'' + esc(x.id) + '\');return false" style="color:#1565c0">' + esc(t('compararCon')) + '</a>') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    if ((H.po || []).length) {
      h += '<div style="font-weight:700;margin:.7rem 0 .3rem">' + esc(t('histPO')) + '</div><div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:12px;width:max-content"><thead><tr>' + t('hpCols').map(function (x, i) { return '<th style="' + TH + (i < 3 ? ';text-align:left' : '') + '">' + esc(x) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        H.po.map(function (x) { var d = new Date(x.ms); return '<tr><td style="' + TD + ';text-align:left">' + esc(d.toLocaleDateString('es-MX') + ' ' + d.toTimeString().slice(0, 5)) + '</td><td style="' + TD + ';text-align:left;font-weight:600">' + esc(x.semana || '') + '</td><td style="' + TD + ';text-align:left;color:var(--text2)">' + esc(x.forecast || '') + '</td><td style="' + TD + '">' + fmt((x.filas || []).length) + '</td><td style="' + TD + '">' + fmt((x.filas || []).reduce(function (a, f) { return a + (Number(f.sem) || 0); }, 0)) + '</td><td style="' + TD + ';text-align:left;color:var(--text2)">' + esc(x.por || '') + '</td></tr>'; }).join('') + '</tbody></table></div>';
    }

    // ---------- PO Balance (por familia) ----------
    var PO = poBalance(R), oc = t('oCols');
    h += SEC('po', '📄 ' + t('secPO') + ' — W' + isoWeek(lun0));
    SECT.po.r = '<span style="color:#1565c0;font-weight:700">' + esc(t('resPO')(PO.lista.length, fmt(PO.lista.reduce(function (a, g) { return a + g.sem; }, 0)))) + '</span>' + contResumenCorto(R);
    if (!PO.lista.length) h += '<div style="color:var(--text2)">' + esc(t('nadaPO')) + '</div>';
    else {
      var tt = { rem: 0, due: 0, adel: 0, sem: 0, sig: 0, p1: 0, total: 0, pend: 0 };
      // Pendiente del plan que hoy está cargado en el Simulador (target − producido de ShipQR, misma lectura del Simulador)
      var pendMan = function (g) {
        var x = { q: 0, issue: [] };
        S.man.filas.forEach(function (f) { if ((f.code && g.codes.indexOf(f.code) >= 0) || f.modelo === norm(g.sm)) { x.q += f.diff; if (f.issue && f.diff && x.issue.indexOf(f.issue) < 0) x.issue.push(f.issue); } });
        return x;
      };
      var pendAnt = function (sm) {
        var tg = (typeof simTargetsPorModelo !== 'undefined' && simTargetsPorModelo[sm]) || 0; if (!tg) return 0;
        var c = window._cacheShipqr && window._cacheShipqr.d && window._cacheShipqr.d[sm];
        var pr = c ? (Number(c.total) || 0) : ((window.simProducidoManualPorModelo && Number(window.simProducidoManualPorModelo[sm])) || 0);
        return Math.max(0, tg - pr);
      };
      // Filas: cada familia con sus variantes de esta semana y, al final de la familia, las que solo entran la semana siguiente (para que P1 las imprima juntas)
      var ordenF = [], porF = {};
      PO.lista.forEach(function (g) { if (!porF[g.fam]) { porF[g.fam] = []; ordenF.push(g.fam); } porF[g.fam].push(g); });
      PO.soloSig.forEach(function (g) { if (!porF[g.fam]) { porF[g.fam] = []; ordenF.push(g.fam); } porF[g.fam].push(g); });
      var filasPO = []; ordenF.forEach(function (f) { porF[f].forEach(function (g) { if (S.man) { var pm = pendMan(g); g.pend = pm.q; g.pendIssue = pm.issue.join(', '); } else { g.pend = pendAnt(g.sm); g.pendIssue = ''; } filasPO.push(g); }); });
      var sumaFam = {}; filasPO.forEach(function (g) { var f = sumaFam[g.fam] || (sumaFam[g.fam] = { n: 0, rem: 0, due: 0, adel: 0, sem: 0, sig: 0, p1: 0, total: 0, prim: 999 }); f.n++; f.due += g.due || 0; f.adel += g.adel || 0; f.pend = (f.pend || 0) + g.pend; f.rem += g.rem; f.sem += g.sem; f.sig += g.sig; f.p1 += g.p1; f.total += g.total; if (g.primero < f.prim) f.prim = g.primero; });
      var capSem = (Number(S.cfg.assyDia) || 0) * (Number(S.cfg.dias) || 0);
      h += leyendaTarget(R, capSem, PO.lista.reduce(function (a, g) { return a + g.sem; }, 0));
      h += '<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:12px;width:max-content"><thead><tr>' +
        oc.map(function (x, i) { return '<th style="' + TH + (i >= 1 && i <= 3 ? ';text-align:left' : '') + '"' + (i === 4 ? ' title="' + esc(t('pendTit')) + '"' : '') + '>' + esc(x) + (i === 4 ? ' ⓘ' : '') + '</th>'; }).join('') + '</tr></thead><tbody>';
      h += botonesFam('po');
      var famAnt = null, num = 0;
      filasPO.forEach(function (g) {
        var esSig = g.sem === 0;
        if (g.fam !== famAnt) {
          famAnt = g.fam; var F = sumaFam[g.fam];
          h += '<tr' + famHdr('po', g.fam) + ' style="background:rgba(21,101,192,.08);font-weight:700;color:#1565c0"><td style="' + TD + '"></td><td style="' + TD + ';text-align:left" colspan="2">' + famFlecha() + esc(g.fam) + ' <span style="font-weight:400">(' + esc(t('variantes')(F.n)) + ')</span></td>' +
            '<td style="' + TD + ';text-align:left">' + wl(R, F.prim) + '</td><td style="' + TD + '">' + fmt(F.pend) + '</td><td style="' + TD + '">' + fmt(F.rem) + '</td><td style="' + TD + '">' + fmt(F.sem) + desg(F) + '</td><td style="' + TD + '">' + fmt(F.sig) + '</td><td style="' + TD + '">' + fmt(F.p1) + '</td><td style="' + TD + '">' + fmt(F.total) + '</td></tr>';
        }
        tt.pend += g.pend; tt.rem += g.rem; tt.due += g.due || 0; tt.adel += g.adel || 0; tt.sem += g.sem; tt.sig += g.sig; tt.p1 += g.p1; tt.total += g.total;
        if (esSig) {
          h += '<tr' + famRow('po', g.fam) + ' style="color:var(--text2)"><td style="' + TD + '">—</td><td style="' + TD + ';text-align:left;padding-left:18px">' + esc(g.sm) + '</td><td style="' + TD + ';text-align:left">' + esc(g.codes.join(', ')) + '</td><td style="' + TD + ';text-align:left"></td>' + celdaPend(g) + '<td style="' + TD + '">0</td><td style="' + TD + '">0</td><td style="' + TD + '">' + fmt(g.sig) + '</td><td style="' + TD + ';font-weight:600">' + fmt(g.p1) + '</td><td style="' + TD + '">' + fmt(g.total) + '</td></tr>';
          return;
        }
        num++;
        h += '<tr' + famRow('po', g.fam) + '><td style="' + TD + '">' + num + '</td><td style="' + TD + ';text-align:left;font-weight:600;padding-left:18px' + (g.ok ? '' : ';color:#a85f00') + '">' + esc(g.sm) + (g.extra ? ' <span style="font-size:10px;padding:1px 5px;border-radius:4px;background:rgba(255,170,0,.25);color:#a85f00">' + esc(t('etiqManual')) + '</span>' : '') + '</td><td style="' + TD + ';text-align:left;color:var(--text2)">' + esc(g.codes.join(', ')) + '</td>' +
          '<td style="' + TD + ';text-align:left">' + wl(R, g.primero) + '</td>' + celdaPend(g) + '<td style="' + TD + (g.rem ? ';color:#c62828' : ';color:var(--text2)') + '">' + fmt(g.rem) + '</td>' +
          '<td style="' + TD + ';font-weight:700;color:#1565c0">' + fmt(g.sem) + desg(g) + '</td><td style="' + TD + '">' + fmt(g.sig) + '</td><td style="' + TD + ';font-weight:600">' + fmt(g.p1) + '</td><td style="' + TD + '">' + fmt(g.total) + '</td></tr>';
      });
      h += '<tr style="font-weight:700;background:#f1f4f8"><td style="' + TD + ';text-align:left" colspan="4">' + esc(t('totalSem')) + '</td><td style="' + TD + ';color:#a85f00">' + fmt(tt.pend) + '</td><td style="' + TD + ';color:#c62828">' + fmt(tt.rem) + '</td><td style="' + TD + ';color:#1565c0">' + fmt(tt.sem) + desg(tt) + '</td><td style="' + TD + '">' + fmt(tt.sig) + '</td><td style="' + TD + '">' + fmt(tt.p1) + '</td><td style="' + TD + '">' + fmt(tt.total) + '</td></tr></tbody></table></div>';
      h += '<div style="display:flex;gap:.6rem;flex-wrap:wrap;margin-top:.7rem"><button class="btn btn-success btn-sm" onclick="fpExcelPO()">' + esc(t('excelPO')) + '</button><button class="btn btn-secondary btn-sm" onclick="fpExcel()">' + esc(t('excel')) + '</button>' +
        '<button class="btn btn-primary" onclick="fpIniciar()" style="font-size:14px;padding:9px 16px">' + esc(t('iniciar')) + '</button></div>';
    }
    h += seccionContenedor(R);
    cont.innerHTML = armar(h);
    aplicarFam(cont);
  }

  function pintarCambios() {
    var el = $('fpCambios'); if (!el) return;
    if (H.cargando) { el.innerHTML = '<div style="font-size:12px;color:var(--text2);margin-bottom:.6rem">' + esc(t('cargandoH')) + '</div>'; return; }
    if (H.err) { el.innerHTML = '<div style="font-size:12px;color:#a85f00;margin-bottom:.6rem">' + esc(t('histErr') + H.err) + '</div>'; return; }
    if (!S.fc) { el.innerHTML = ''; return; }
    var pv = previos();
    if (!pv.length) { el.innerHTML = '<div style="font-size:12px;color:var(--text2);margin-bottom:.6rem">' + esc(t('primero')) + '</div>'; return; }
    var prev = prevActual(); H.compId = prev.id;
    var cs = comparar(prev), sig = cs.filter(function (c) { return c.sig; }), men = cs.filter(function (c) { return !c.sig; });
    var cnt = { sube: 0, baja: 0, nuevo: 0, desap: 0 }; sig.forEach(function (c) { cnt[c.tipo]++; });
    var col = { sube: '#c62828', baja: '#0a7d35', desap: 'var(--text)', nuevo: '#1565c0' };
    var fechaC = function (x) { var d = new Date(x.ms); return d.toLocaleDateString('es-MX') + ' ' + d.toTimeString().slice(0, 5); };
    var opts = pv.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === prev.id ? ' selected' : '') + '>' + esc(x.nombre || '?') + ' (' + esc(fechaC(x)) + ')</option>'; }).join('');
    var tabla = function (lista) {
      if (!lista.length) return '<div style="font-size:12px;color:var(--text2)">' + esc(t('sinCambios')) + '</div>';
      var P = pivotCambios(lista), nW = P.semanas.length;
      var colD = function (d) { return d > 0 ? '#c62828' : (d < 0 ? '#0a7d35' : 'var(--text2)'); };
      var sg = function (d) { return (d > 0 ? '+' : '') + fmt(d); };
      var celda = function (x, fuerte) {
        if (!x) return '<td style="' + TD + '"></td>';
        var d = x.ahora - x.antes, bg = d > 0 ? '#fdecec' : (d < 0 ? '#e8f5e9' : ''), pct = x.antes > 0 ? ' (' + (d > 0 ? '+' : '') + Math.round(d / x.antes * 100) + '%)' : '';
        return '<td style="' + TD + (bg ? ';background:' + bg : '') + '" title="' + esc(t('antes') + ': ' + fmt(x.antes) + ' → ' + fmt(x.ahora) + ' = ' + sg(d) + pct) + '">' +
          '<div style="font-size:10px;color:#8a93a3">' + fmt(x.antes) + '</div><div style="font-weight:' + (fuerte ? 700 : 600) + ';color:' + colD(d) + '">' + fmt(x.ahora) + '</div></td>';
      };
      var h = botonesFam('cmb') + '<div style="font-size:11px;color:var(--text2);margin-bottom:.3rem">' + esc(t('cAyuda')) + '</div>' +
        '<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:12px;width:100%"><thead><tr><th style="' + TH + ';text-align:left">' + esc(t('cCod')) + '</th>' +
        P.semanas.map(function (w) { return '<th style="' + TH + ';text-align:center">' + esc(w) + '</th>'; }).join('') + '<th style="' + TH + '">' + esc(t('cTotal')) + '</th></tr></thead><tbody>';
      P.fams.forEach(function (F) {
        var espTxt = (F.esp.antes || F.esp.ahora) ? ' · ★/✕ ' + fmt(F.esp.antes) + ' → ' + fmt(F.esp.ahora) : '';
        h += '<tr' + famHdr('cmb', F.fam) + ' style="background:#eef2ff;font-weight:700"><td style="' + TD + ';text-align:left;color:#1e3a8a">' + famFlecha() + esc(F.fam) + ' <span style="font-weight:400;color:var(--text2)">(' + esc(t('nCod')(F.lista.length)) + esc(espTxt) + ')</span></td>' +
          P.semanas.map(function (w) { return celda(F.tot[w], true); }).join('') + '<td style="' + TD + ';font-weight:700;color:' + colD(F.diff) + '">' + sg(F.diff) + '</td></tr>';
        F.lista.forEach(function (C) {
          h += '<tr' + famRow('cmb', F.fam) + '><td style="' + TD + ';text-align:left;padding-left:22px">' + esc(C.code) + '<div style="font-size:10px;color:var(--text2)">' + esc(C.model) + '</div></td>';
          if (C.esp) {
            var e = C.esp;
            h += '<td colspan="' + Math.max(nW, 1) + '" style="' + TD + ';text-align:center;background:' + (e.tipo === 'nuevo' ? '#e3f0fd;color:#1565c0' : '#eeeeee;color:var(--text)') + ';font-weight:600">' +
              esc(t(e.tipo)) + ' · ' + esc(t('enTodas')) + ': ' + fmt(e.antes) + ' → ' + fmt(e.ahora) + '</td>';
          } else h += P.semanas.map(function (w) { return celda(C.cel[w], false); }).join('');
          h += '<td style="' + TD + ';font-weight:600;color:' + colD(C.diff) + '">' + sg(C.diff) + '</td></tr>';
        });
      });
      return h + '</tbody></table></div>';
    };
    var hay = sig.length > 0, bc = hay ? '#a85f00' : '#0a7d35';
    var h = det('cambios', '🔄 ' + t('secCambios'), '<span style="color:' + bc + ';font-weight:700">' + esc(hay ? t('sig')(sig.length) : t('sinSig')) + '</span>') + '<div>' +
      '<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><div style="font-weight:700;font-size:14px;color:' + bc + '">' + esc(t('secCambios')) + ': ' + esc(hay ? t('sig')(sig.length) : t('sinSig')) + '</div>' +
      '<div style="font-size:12px;color:var(--text2)">' + esc(t('comp')) + ': <select onchange="fpComparar(this.value)" style="' + INP + '">' + opts + '</select></div></div>' +
      '<div style="font-size:11px;color:var(--text2);margin:.3rem 0 .5rem">' + esc(t('regla')) + '</div>';
    if (hay) h += '<div style="display:flex;gap:.5rem;flex-wrap:wrap;margin-bottom:.5rem">' + ['sube', 'baja', 'nuevo', 'desap'].map(function (k) {
      return '<div style="min-width:110px;padding:.35rem .7rem;border-radius:8px;background:var(--bg3,#151c2e)"><div style="font-size:11px;color:var(--text2)">' + esc(t(k)) + '</div><div style="font-size:20px;font-weight:700;color:' + col[k] + '">' + cnt[k] + '</div></div>';
    }).join('') + '</div>';
    var solo = H.soloSig !== false;
    h += '<label style="display:inline-flex;gap:6px;align-items:center;font-size:12px;margin-bottom:.4rem;cursor:pointer"><input type="checkbox"' + (solo ? ' checked' : '') + ' onchange="fpSoloSig(this.checked)"> ' + esc(t('soloSig')) + (men.length ? ' <span style="color:var(--text2)">(' + esc(t('menores')(men.length)) + ')</span>' : '') + '</label>';
    h += tabla(solo ? sig : cs);
    el.innerHTML = h + '</div>' + FIN;
    aplicarFam(el);
  }

  // ============================ ACCIONES ============================
  function kPlanActual() {
    if (!S.fc || !S.fc.semanas.length) return 0;
    var sat = new Date(S.planSatMs), lunCub = masDias(sat, 2); lunCub.setHours(0, 0, 0, 0);
    var ref = new Date(S.planSatMs);
    for (var i = 0; i < S.fc.semanas.length; i++) { if (lunesDeSemana(S.fc.semanas[i], ref).getTime() >= lunCub.getTime()) return i; }
    return S.fc.semanas.length;
  }
  function recalcLocal() {
    var cap = capacidades(), smInfo = {}, subCache = {};
    S.fc.filas.forEach(function (f) { smInfo[f.code] = resolverSm(f.code, f.model); });
    S.res = calcular(S.fc, envioPorCodigo(S.fc, S.ship || {}), {
      kPlan: kPlanActual(), adel: Number(S.cfg.adel) || 0, assySem: cap.assySem, rigSem: cap.rigSem,
      zk1Sem: cap.zkTopSem, zkBothSem: cap.zkBothSem, zk1Ok: function (code) { return smInfo[code].ok && zk1Puede(smInfo[code].sm); },
      reservaW0: (function () { if (!S.man) return 0; var enFc = {}; S.fc.filas.forEach(function (f) { enFc[f.code] = true; }); var q = 0; S.man.filas.forEach(function (f) { if (f.diff > 0 && !enFc[f.code] && S.extras[f.code] !== false) q += f.diff; }); return q; })(),
      prev: (function () { if (!S.man) return null; var m = {}; S.man.filas.forEach(function (f) { if (f.code && f.diff > 0) m[f.code] = (m[f.code] || 0) + f.diff; }); return m; })(),
      sub: function (code) { return smInfo[code].ok ? (subCache[smInfo[code].sm] || (subCache[smInfo[code].sm] = subItems(smInfo[code].sm))) : null; } });
    S.res.items.forEach(function (it) { it.sm = smInfo[it.code].sm; it.smOk = smInfo[it.code].ok; });
    try { S.mat = materialesPlan(S.res); } catch (e) { console.warn('[Plan Forecast] materiales', e); S.mat = { plantas: {}, ok: false }; }
    msg(S.shipOk ? '' : t('shipErr'), 'warn');
    pintarCap(); pintar(); pintarCambios();
  }
  async function correr(forzar, nuevaCarga) {
    if (S.ocupado) return; S.ocupado = true;
    try {
      if (typeof BOM === 'undefined' || !BOM.length) { msg(t('sinBom'), 'err'); return; }
      if (!S.fc) { msg(t('vacio'), 'warn'); return; }
      msg(t('leyendo'), 'warn');
      try { if (typeof sincIMSFresco === 'function') await sincIMSFresco(true); } catch (e) {}
      S.shipOk = true;
      try { if (typeof db === 'undefined' || !db) throw new Error('db'); S.ship = await leerEnvio(S.desdeMs, forzar); }
      catch (e) { S.shipOk = false; S.ship = {}; }
      recalcLocal();
      cargarContenedor(forzar).then(function () { pintar(); }, function () { pintar(); });
      if (nuevaCarga) { H.cargando = true; pintarCambios(); }
      var p = nuevaCarga ? guardarHist() : (H.lista ? Promise.resolve() : leerHist());
      p.then(function () { H.cargando = false; H.err = ''; pintar(); pintarCambios(); })
        .catch(function (e) { H.cargando = false; H.err = e && e.message ? e.message : String(e); pintarCambios(); });
      var b = $('fpNombre'); if (b) b.innerHTML = nombreTxt();
    } catch (e) { msg(t('error') + (e && e.message ? e.message : e), 'err'); }
    finally { S.ocupado = false; }
  }
  // ---- Pulp Tray: se corre con el mismo Forecast (no se vuelve a cargar allá) ----
  var PTX = {
    es: { corre: '⏳ Actualizando Pulp Tray con este Forecast…', ok: function (n, a) { return '✅ Pulp Tray actualizado con este Forecast (' + a + ') · ' + n + ' modelos con Pulp Tray'; }, err: '⚠ No se pudo actualizar el Pulp Tray: ', na: 'ℹ La pestaña Pulp Tray no está disponible en esta página.', ir: 'Ver Pulp Tray →' },
    en: { corre: '⏳ Updating Pulp Tray with this Forecast…', ok: function (n, a) { return '✅ Pulp Tray updated with this Forecast (' + a + ') · ' + n + ' models with Pulp Tray'; }, err: '⚠ Pulp Tray could not be updated: ', na: 'ℹ The Pulp Tray tab is not available on this page.', ir: 'View Pulp Tray →' },
    ko: { corre: '⏳ 이 Forecast로 Pulp Tray 업데이트 중…', ok: function (n, a) { return '✅ 이 Forecast로 Pulp Tray 업데이트 완료 (' + a + ') · Pulp Tray 모델 ' + n + '개'; }, err: '⚠ Pulp Tray를 업데이트할 수 없습니다: ', na: 'ℹ 이 페이지에는 Pulp Tray 탭이 없습니다.', ir: 'Pulp Tray 보기 →' }
  };
  function ptx(k) { var l = 'es'; try { l = localStorage.getItem('autoChkLang') || 'es'; } catch (e) {} return (PTX[l] || PTX.es)[k]; }
  function pintarPulp() {
    var el = $('fpPulp'); if (!el) return; var P = S.pulp;
    if (!P) { el.innerHTML = ''; return; }
    var c = P.st === 'ok' ? ['#0a7d35', '#e8f5e9'] : P.st === 'corre' ? ['#1565c0', '#e3f2fd'] : ['#a85f00', '#fff4e0'];
    var txt = P.st === 'ok' ? ptx('ok')(P.n, P.nombre) : P.st === 'corre' ? ptx('corre') : P.st === 'na' ? ptx('na') : ptx('err') + (P.motivo || '');
    el.innerHTML = '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:.6rem;padding:.45rem .7rem;border-radius:8px;font-weight:600;font-size:12px;color:' + c[0] + ';background:' + c[1] + ';border:1px solid ' + c[0] + '">' + esc(txt) + '</div>';
  }
  function pasarPulp(wb, nombre) {
    try {
      if (typeof window.ptDesdeForecast !== 'function') { S.pulp = { st: 'na' }; pintarPulp(); return; }
      S.pulp = { st: 'corre', nombre: nombre }; pintarPulp();
      window.ptDesdeForecast(wb, nombre).then(function (r) {
        S.pulp = r && r.ok ? { st: 'ok', n: r.n, nombre: nombre } : { st: 'err', motivo: r && r.motivo, nombre: nombre }; pintarPulp();
      }, function (e) { S.pulp = { st: 'err', motivo: e && e.message ? e.message : String(e) }; pintarPulp(); });
    } catch (e) { S.pulp = { st: 'err', motivo: e && e.message ? e.message : String(e) }; pintarPulp(); } // nunca detiene el Plan Forecast
  }
  // ============================ CONTENEDOR (ShipQR: 53 ft, 56 pallets en doble estiba, 56,130 lb) ============================
  // Solo lectura de ShipQR: maestro de empaque (piezas por caja × cajas por pallet), pallets en piso y el último embarque cerrado.
  // Todo es ajustable en esta sección: contenedores por semana, pallets y peso por contenedor, y los pallets de Cross Pad / pre-kit P3.
  var TARIMA_LB = 29.34;
  var CTX = {
    es: { sec: 'Contenedor de la semana (ShipQR)', cont: 'Contenedores por semana', palCont: 'Pallets por contenedor (doble estiba)', lbCont: 'Peso máx. por contenedor (lb)',
      otros: 'Otros pallets (Cross Pad / pre-kit P3)', otrosLb: 'Peso de otros (lb)', auto: 'vacío = automático', autoDe: function (f) { return 'automático: último embarque cerrado' + (f ? ' (' + f + ')' : ''); },
      cargando: '⏳ Leyendo empaque y embarques de ShipQR…', err: '⚠ No se pudo leer ShipQR: ', cols: ['Modelo', 'Code', 'Pzs semana', 'Pzs/caja', 'Cajas/pallet', 'Pzs/pallet', 'Pallets', 'Peso lb', 'Nota'],
      piso: 'Pallets en piso (sin embarcar)', otrosR: 'Cross Pad / pre-kit P3 / otros', total: 'Total', cap: 'Capacidad', sinDato: 'sin dato de empaque', sinPeso: 'sin peso',
      ok: function (a, b, c, d) { return '🚛 Cabe: ' + a + ' de ' + b + ' pallets · ' + c + ' de ' + d + ' lb'; },
      alerta: function (a, b, n, c, d) { return '🚛 Se ocupa otro contenedor: ' + a + ' pallets (caben ' + b + ') · ' + c + ' lb (máx ' + d + ') → se necesitan ' + n + ' contenedores'; },
      corto: function (a, b) { return ' · 🚛 ' + a + '/' + b + ' pallets'; }, nota: 'Pallets = piezas ÷ (pzs/caja × cajas/pallet), redondeado hacia arriba por modelo (un pallet incompleto ocupa un lugar). Peso = maestro de empaque + tarima 29.34 lb.',
      sinDatoN: function (n) { return n + ' modelos sin dato de empaque en ShipQR (no se cuentan): captúralos en ShipQR → Maestro de empaque.'; } },
    en: { sec: 'Weekly container (ShipQR)', cont: 'Containers per week', palCont: 'Pallets per container (double stack)', lbCont: 'Max weight per container (lb)',
      otros: 'Other pallets (Cross Pad / P3 pre-kit)', otrosLb: 'Other weight (lb)', auto: 'empty = automatic', autoDe: function (f) { return 'automatic: last closed shipment' + (f ? ' (' + f + ')' : ''); },
      cargando: '⏳ Reading ShipQR packaging and shipments…', err: '⚠ Could not read ShipQR: ', cols: ['Model', 'Code', 'Pcs week', 'Pcs/box', 'Boxes/pallet', 'Pcs/pallet', 'Pallets', 'Weight lb', 'Note'],
      piso: 'Pallets on the floor (not shipped)', otrosR: 'Cross Pad / P3 pre-kit / other', total: 'Total', cap: 'Capacity', sinDato: 'no packaging data', sinPeso: 'no weight',
      ok: function (a, b, c, d) { return '🚛 Fits: ' + a + ' of ' + b + ' pallets · ' + c + ' of ' + d + ' lb'; },
      alerta: function (a, b, n, c, d) { return '🚛 Another container is needed: ' + a + ' pallets (' + b + ' fit) · ' + c + ' lb (max ' + d + ') → ' + n + ' containers needed'; },
      corto: function (a, b) { return ' · 🚛 ' + a + '/' + b + ' pallets'; }, nota: 'Pallets = pieces ÷ (pcs/box × boxes/pallet), rounded up per model (a partial pallet takes a full spot). Weight = packaging master + 29.34 lb pallet.',
      sinDatoN: function (n) { return n + ' models without packaging data in ShipQR (not counted): enter them in ShipQR → Packaging master.'; } },
    ko: { sec: '주간 컨테이너 (ShipQR)', cont: '주당 컨테이너 수', palCont: '컨테이너당 팔레트 (2단 적재)', lbCont: '컨테이너당 최대 중량 (lb)',
      otros: '기타 팔레트 (Cross Pad / P3 프리킷)', otrosLb: '기타 중량 (lb)', auto: '비우면 자동', autoDe: function (f) { return '자동: 마지막 마감 선적' + (f ? ' (' + f + ')' : ''); },
      cargando: '⏳ ShipQR 포장 정보와 선적을 읽는 중…', err: '⚠ ShipQR를 읽을 수 없습니다: ', cols: ['모델', 'Code', '주간 수량', '박스당 수량', '팔레트당 박스', '팔레트당 수량', '팔레트', '중량 lb', '비고'],
      piso: '현장 팔레트 (미선적)', otrosR: 'Cross Pad / P3 프리킷 / 기타', total: '합계', cap: '용량', sinDato: '포장 정보 없음', sinPeso: '중량 없음',
      ok: function (a, b, c, d) { return '🚛 적재 가능: ' + a + ' / ' + b + ' 팔레트 · ' + c + ' / ' + d + ' lb'; },
      alerta: function (a, b, n, c, d) { return '🚛 컨테이너 추가 필요: ' + a + ' 팔레트 (용량 ' + b + ') · ' + c + ' lb (최대 ' + d + ') → 컨테이너 ' + n + '대 필요'; },
      corto: function (a, b) { return ' · 🚛 ' + a + '/' + b + ' 팔레트'; }, nota: '팔레트 = 수량 ÷ (박스당 수량 × 팔레트당 박스), 모델별 올림 (부분 팔레트도 한 자리). 중량 = 포장 마스터 + 팔레트 29.34 lb.',
      sinDatoN: function (n) { return 'ShipQR에 포장 정보가 없는 모델 ' + n + '개 (계산 제외): ShipQR → 포장 마스터에 입력하세요.'; } }
  };
  function ctx(k) { var l = 'es'; try { l = localStorage.getItem('autoChkLang') || 'es'; } catch (e) {} return (CTX[l] || CTX.es)[k]; }
  S.emp = S.emp || {}; S.ultEmb = null; S.contSt = '';
  function empDe(sm, pn) { return S.emp[norm(sm) + '__' + norm(pn)] || S.emp[norm(sm)] || null; }
  async function cargarContenedor(forzar) {
    if (typeof db === 'undefined' || !db || !S.res) return;
    if (!forzar && S._ctT && (Date.now() - S._ctT) < 10 * 60000 && S.contSt === 'ok' && !faltaEmp()) return;
    S.contSt = 'cargando'; S.contErr = '';
    try {
      // 1) Maestro de empaque de ShipQR (misma llave que ShipQR: MODELO, o MODELO__PARTE para excepciones)
      var llaves = {};
      S.res.items.forEach(function (it) { if (it.smOk) { llaves[norm(it.sm)] = 1; llaves[norm(it.sm) + '__' + norm(it.code)] = 1; } });
      try { poBalance(S.res).lista.forEach(function (g) { if (g.sm) { llaves[norm(g.sm)] = 1; if (g.codes[0]) llaves[norm(g.sm) + '__' + norm(g.codes[0])] = 1; } }); } catch (e) {}
      ((S.ship && S.ship.pisoPal) || []).forEach(function (p) { if (p.modelo) { llaves[p.modelo] = 1; llaves[p.modelo + '__' + p.pn] = 1; } });
      var porLeer = Object.keys(llaves).filter(function (k) { return forzar || !(k in S.emp); });
      await Promise.all(porLeer.map(function (k) {
        return db.collection('shipqr_empaque_master').doc(k).get().then(function (d) { var x = d.exists ? d.data() : null; S.emp[k] = (x && (x.pcsPorCaja || x.palletUnico)) ? x : null; }, function () {});
      }));
      // 2) Último embarque cerrado: sus pallets que no son Unit Box del plan (Cross Pad, pre-kit P3, otros)
      var es = await db.collection('shipqr_embarques').where('status', '==', 'CLOSED').get();
      var ult = null; es.forEach(function (d) { var x = d.data(), ms = x.closed_at && x.closed_at.toMillis ? x.closed_at.toMillis() : 0; if (!ult || ms > ult.ms) ult = { id: d.id, ms: ms, folio: x.folio || x.numero || '', lotes: x.lotes || [] }; });
      if (ult) {
        var pals = [], ids = ult.lotes.slice(), FP = firebase.firestore.FieldPath.documentId();
        for (var i = 0; i < ids.length; i += 10) {
          var sn = await db.collection('shipqr_pallets').where(FP, 'in', ids.slice(i, i + 10)).get();
          sn.forEach(function (d) { var x = d.data(); if (x.status === 'QC_REJECTED') return; pals.push({ pn: norm(x.part_number), modelo: norm(x.modelo), qty: Number(x.quantity) || 0, lb: Number(x.peso_total_lb) || 0 }); });
        }
        ult.pallets = pals;
      }
      S.ultEmb = ult; S.contSt = 'ok'; S._ctT = Date.now();
    } catch (e) { S.contSt = 'err'; S.contErr = e && e.message ? e.message : String(e); console.warn('[Plan Forecast] contenedor', e); }
  }
  function faltaEmp() {
    try { return poBalance(S.res).lista.some(function (g) { return g.sem > 0 && g.sm && !(norm(g.sm) in S.emp); }); } catch (e) { return false; }
  }
  function pesoEmp(m, q) { // mismo cálculo que ShipQR (última caja parcial proporcional)
    if (!m || !m.pcsPorCaja || !m.pesoCajaCompleta) return 0;
    var cc = Math.floor(q / m.pcsPorCaja), resto = q - cc * m.pcsPorCaja;
    return cc * m.pesoCajaCompleta + resto * (m.pesoCajaCompleta / m.pcsPorCaja);
  }
  function contenedor(R) {
    if (!R) return null;
    // Si entró un modelo nuevo al PO (ej. pendiente manual), se lee su empaque una sola vez y se vuelve a pintar
    if (S.contSt === 'ok' && !S._ctLeyendo && faltaEmp()) { S._ctLeyendo = true; cargarContenedor(false).then(function () { S._ctLeyendo = false; pintar(); }, function () { S._ctLeyendo = false; }); }
    var cf = S.cfg, PO = poBalance(R), filas = [], sinDato = 0, totPal = 0, totLb = 0;
    PO.lista.forEach(function (g) {
      if (!(g.sem > 0)) return;
      var m = empDe(g.sm, g.codes[0]), f = { sm: g.sm, code: g.codes.join(', '), q: g.sem, pc: 0, cp: 0, pp: 0, pal: 0, lb: 0, nota: '' };
      if (m && m.palletUnico) { f.pal = 1; f.lb = (m.pesoCajaCompleta || 0) + TARIMA_LB; }
      else if (m && m.pcsPorCaja && m.cajasPorPallet) {
        f.pc = m.pcsPorCaja; f.cp = m.cajasPorPallet; f.pp = f.pc * f.cp;
        f.pal = Math.ceil(Math.ceil(f.q / f.pc) / f.cp); f.lb = pesoEmp(m, f.q) + f.pal * TARIMA_LB;
        if (!m.pesoCajaCompleta) f.nota = ctx('sinPeso');
      } else { f.nota = ctx('sinDato'); sinDato++; }
      totPal += f.pal; totLb += f.lb; filas.push(f);
    });
    var codesPlan = {}; R.items.forEach(function (it) { codesPlan[it.code] = 1; });
    var piso = { pal: 0, lb: 0 };
    ((S.ship && S.ship.pisoPal) || []).forEach(function (p) {
      piso.pal++; var m = empDe(p.modelo, p.pn);
      piso.lb += p.lb > 0 ? p.lb : (pesoEmp(m, p.qty) + TARIMA_LB);
    });
    var otA = { pal: 0, lb: 0 };
    if (S.ultEmb && S.ultEmb.pallets) S.ultEmb.pallets.forEach(function (p) { if (codesPlan[p.pn]) return; otA.pal++; otA.lb += p.lb > 0 ? p.lb : TARIMA_LB; });
    var ot = { pal: Number(cf.otrosPal) >= 0 ? Number(cf.otrosPal) : otA.pal, lb: Number(cf.otrosLb) >= 0 ? Number(cf.otrosLb) : otA.lb, auto: !(Number(cf.otrosPal) >= 0), autoPal: otA.pal, autoLb: otA.lb };
    totPal += piso.pal + ot.pal; totLb += piso.lb + ot.lb;
    var nC = Math.max(1, Number(cf.cont) || 1), palC = Math.max(1, Number(cf.palCont) || 56), lbC = Math.max(1, Number(cf.lbCont) || 56130);
    var capPal = nC * palC, capLb = nC * lbC, nec = Math.max(Math.ceil(totPal / palC), Math.ceil(totLb / lbC), 1);
    return { filas: filas, piso: piso, ot: ot, totPal: totPal, totLb: Math.round(totLb), capPal: capPal, capLb: capLb, nec: nec, pasa: totPal > capPal || totLb > capLb, sinDato: sinDato };
  }
  function contResumenCorto(R) {
    try { var C = contenedor(R); if (!C || S.contSt !== 'ok') return ''; return '<span style="color:' + (C.pasa ? '#c62828' : '#0a7d35') + ';font-weight:700">' + esc(ctx('corto')(fmt(C.totPal), fmt(C.capPal))) + '</span>'; } catch (e) { return ''; }
  }
  function seccionContenedor(R) {
    var h = SEC('cont', '🚛 ' + ctx('sec')), C = null;
    try { C = contenedor(R); } catch (e) { console.warn('[Plan Forecast] contenedor', e); }
    var cf = S.cfg, nI = function (k, v, w, ph) { return '<input type="number" min="0" value="' + (v >= 0 ? v : '') + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + ' onchange="fpCont(\'' + k + '\',this.value)" style="' + INP + ';width:' + (w || 80) + 'px">'; };
    var form = '<div style="display:flex;gap:1rem;flex-wrap:wrap;align-items:flex-end;margin-bottom:.6rem;font-size:12px">' +
      '<label>' + esc(ctx('cont')) + '<br>' + nI('cont', cf.cont, 60) + '</label>' +
      '<label>' + esc(ctx('palCont')) + '<br>' + nI('palCont', cf.palCont, 70) + '</label>' +
      '<label>' + esc(ctx('lbCont')) + '<br>' + nI('lbCont', cf.lbCont, 90) + '</label>' +
      '<label>' + esc(ctx('otros')) + '<br>' + nI('otrosPal', cf.otrosPal, 70, C ? String(C.ot.autoPal) : '') + '</label>' +
      '<label>' + esc(ctx('otrosLb')) + '<br>' + nI('otrosLb', cf.otrosLb, 90, C ? String(Math.round(C.ot.autoLb)) : '') + '</label>' +
      '<span style="color:var(--text2)">' + esc(ctx('auto')) + (S.ultEmb ? ' · ' + esc(ctx('autoDe')(S.ultEmb.folio || new Date(S.ultEmb.ms).toLocaleDateString('es-MX'))) : '') + '</span></div>';
    if (S.contSt === 'cargando' || (!S.contSt && !C)) { SECT.cont.r = esc(ctx('cargando')); return h + form + '<div style="color:var(--text2)">' + esc(ctx('cargando')) + '</div>' + FIN; }
    if (S.contSt === 'err') { SECT.cont.r = '<span style="color:#a85f00">' + esc(ctx('err')) + '</span>'; return h + form + '<div style="color:#a85f00">' + esc(ctx('err') + S.contErr) + '</div>' + FIN; }
    if (!C) return h + form + FIN;
    var txt = C.pasa ? ctx('alerta')(fmt(C.totPal), fmt(C.capPal), C.nec, fmt(C.totLb), fmt(C.capLb)) : ctx('ok')(fmt(C.totPal), fmt(C.capPal), fmt(C.totLb), fmt(C.capLb));
    var col = C.pasa ? ['#c62828', 'rgba(255,68,68,.1)'] : ['#0a7d35', '#e8f5e9'];
    SECT.cont.r = '<span style="color:' + col[0] + ';font-weight:700">' + esc(txt) + '</span>';
    h += form + '<div style="padding:.5rem .8rem;border-radius:8px;border:1px solid ' + col[0] + ';background:' + col[1] + ';color:' + col[0] + ';font-weight:700;margin-bottom:.5rem">' + esc(txt) + '</div>';
    if (C.sinDato) h += '<div style="color:#a85f00;font-size:12px;margin-bottom:.4rem">' + esc(ctx('sinDatoN')(C.sinDato)) + '</div>';
    var cols = ctx('cols');
    h += '<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:12px;width:max-content"><thead><tr>' + cols.map(function (x, i) { return '<th style="' + TH + (i < 2 || i === 8 ? ';text-align:left' : '') + '">' + esc(x) + '</th>'; }).join('') + '</tr></thead><tbody>';
    var td = function (v, ex) { return '<td style="' + TD + (ex || '') + '">' + v + '</td>'; };
    C.filas.forEach(function (f) {
      h += '<tr>' + td(esc(f.sm), ';text-align:left;font-weight:600') + td(esc(f.code), ';text-align:left') + td(fmt(f.q)) + td(f.pc ? fmt(f.pc) : '—') + td(f.cp ? fmt(f.cp) : '—') + td(f.pp ? fmt(f.pp) : '—') +
        td(f.pal ? fmt(f.pal) : '—', ';font-weight:700;color:#1565c0') + td(f.lb ? fmt(f.lb) : '—') + td(esc(f.nota), ';text-align:left;color:#a85f00') + '</tr>';
    });
    h += '<tr>' + td(esc(ctx('piso')), ';text-align:left" colspan="6') + td(fmt(C.piso.pal), ';font-weight:700') + td(fmt(C.piso.lb)) + td('') + '</tr>';
    h += '<tr>' + td(esc(ctx('otrosR')) + (C.ot.auto ? ' <span style="color:var(--text2)">(' + esc(ctx('autoDe')('')) + ')</span>' : ''), ';text-align:left" colspan="6') + td(fmt(C.ot.pal), ';font-weight:700') + td(fmt(C.ot.lb)) + td('') + '</tr>';
    h += '<tr style="font-weight:700;background:#f1f4f8">' + td(esc(ctx('total')), ';text-align:left" colspan="6') + td(fmt(C.totPal), ';color:' + col[0]) + td(fmt(C.totLb), ';color:' + col[0]) + td('') + '</tr>';
    h += '<tr style="color:var(--text2)">' + td(esc(ctx('cap')) + ' (' + (Number(cf.cont) || 1) + ' × ' + fmt(cf.palCont) + ' · ' + fmt(cf.lbCont) + ' lb)', ';text-align:left" colspan="6') + td(fmt(C.capPal)) + td(fmt(C.capLb)) + td('') + '</tr>';
    h += '</tbody></table></div><div style="font-size:11px;color:var(--text2);margin-top:.4rem">' + esc(ctx('nota')) + '</div>';
    return h + FIN;
  }
  function contAoa(C) {
    var a = [ctx('cols')];
    C.filas.forEach(function (f) { a.push([f.sm, f.code, f.q, f.pc || '', f.cp || '', f.pp || '', f.pal, Math.round(f.lb), f.nota]); });
    a.push([ctx('piso'), '', '', '', '', '', C.piso.pal, Math.round(C.piso.lb), '']);
    a.push([ctx('otrosR'), '', '', '', '', '', C.ot.pal, Math.round(C.ot.lb), C.ot.auto ? ctx('autoDe')(S.ultEmb ? S.ultEmb.folio : '') : '']);
    a.push([ctx('total'), '', '', '', '', '', C.totPal, C.totLb, C.pasa ? ctx('alerta')(fmt(C.totPal), fmt(C.capPal), C.nec, fmt(C.totLb), fmt(C.capLb)) : '']);
    a.push([ctx('cap'), '', '', '', '', '', C.capPal, C.capLb, '']);
    return a;
  }
  function contCfg(k, v) { // vacío = automático (solo "otros"); el resto nunca baja de 1
    var s0 = String(v == null ? '' : v).trim(), n = Number(s0);
    if (k === 'otrosPal' || k === 'otrosLb') S.cfg[k] = (s0 === '' || !isFinite(n) || n < 0) ? -1 : n;
    else S.cfg[k] = (isFinite(n) && n >= 1) ? n : CFG_DEF[k];
    guardarCfg(); if (S.res) pintar();
  }
  window.fpCont = contCfg;
  function archivo(inp) {
    var f = inp.files && inp.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function (ev) {
      try {
        var wb = XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
        var fc = leerForecast(wb);
        if (!fc) { msg(t('formato'), 'err'); return; }
        if (!fc.filas.length) { msg(t('sinDatos'), 'err'); return; }
        S.fc = fc; S.nombre = f.name; S.cargadoMs = Date.now(); inp.value = ''; H.compId = '';
        correr(false, true);
        pasarPulp(wb, f.name);
      } catch (e) { msg(t('error') + (e && e.message ? e.message : e), 'err'); }
    };
    rd.readAsArrayBuffer(f);
  }
  function cfg(k, v) {
    var n = Number(v); if (!isFinite(n) || n < 0) n = 0;
    S.cfg[k] = n; guardarCfg(); if (S.fc && S.res) recalcLocal(); else pintarCap();
  }
  function cfgZk(i, k, v) { S.cfg.zk[i][k] = !!v; guardarCfg(); if (S.fc && S.res) recalcLocal(); else pintarCap(); }
  function semana(v) {
    S.planSatMs = Number(v) || S.planSatMs;
    if (!S.desdeManual) S.desdeMs = masDias(new Date(S.planSatMs), -14).getTime();
    marco(); if (S.fc) correr(false);
  }
  function desde(v) {
    var d = v ? new Date(v) : null;
    if (d && !isNaN(d.getTime())) { S.desdeMs = d.getTime(); S.desdeManual = true; }
    else { S.desdeManual = false; S.desdeMs = masDias(new Date(S.planSatMs), -14).getTime(); }
    if (S.fc) correr(false);
  }
  function idioma(l) {
    try { localStorage.setItem('autoChkLang', l); } catch (e) {}
    var b = $('tab-fcst'); if (b) b.textContent = t('btn');
    if (typeof pintarAutochequeo === 'function') { try { pintarAutochequeo(); } catch (e) {} }
    marco();
  }

  // ---------- Excel ----------
  // Fecha y hora de descarga para el nombre del archivo (saber cuál es el más reciente)
  function sello(d) { d = d || new Date(); return fechaISO(d) + ' ' + p2(d.getHours()) + p2(d.getMinutes()); }
  function libroPO(R) {
    var PO = poBalance(R), sat = new Date(S.planSatMs), ahora = new Date();
    var wk = 'W' + isoWeek(masDias(sat, -5));
    // Mismo formato que lee "Cargar plan Excel": fila de títulos (PO Balance / Ship) arriba de las dos columnas QTY.
    // El renglón 1 solo informa (el lector busca el renglón con "Modelo").
    var aoa = [['Plan Forecast ' + FP_VERSION + ' · ' + wk + ' · Forecast: ' + (S.nombre || '') + ' · Descargado: ' + fechaISO(ahora) + ' ' + p2(ahora.getHours()) + ':' + p2(ahora.getMinutes()), '', '', '', '', '', ''],
      ['', '', 'PO Balance', 'Ship', '', '', ''], ['Modelo', 'Code', 'QTY', 'QTY', 'Prioridad', 'Fecha entrega', 'Familia']];
    PO.lista.forEach(function (g, i) { aoa.push([g.sm, g.codes[0] || '', Math.round(g.total), Math.round(g.sem), i + 1, fechaISO(sat), g.fam]); });
    return { aoa: aoa, n: PO.lista.length };
  }
  function estilos(ws, nCols, filaHead) {
    for (var c = 0; c < nCols; c++) {
      var a = XLSX.utils.encode_cell({ r: filaHead, c: c });
      if (ws[a]) ws[a].s = { font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '1F3A5F' } }, alignment: { horizontal: 'center', wrapText: true } };
    }
    Object.keys(ws).forEach(function (k) { if (k[0] !== '!' && ws[k].t === 'n') { ws[k].z = '#,##0'; } });
  }
  function excel(modo) {
    if (!S.res) { msg(t('vacio'), 'warn'); return; }
    try { excelArmar(modo); msg(t('excelOk'), 'ok'); }
    catch (e) { console.error('[Plan Forecast] Excel', e); msg(t('excelErr') + (e && e.message ? e.message : e), 'err'); }
  }
  // Hoja "Forecast changes": mismo formato que la pantalla (familia, código, semanas con Before / Now)
  function hojaCambios() {
    var prev = previos().length ? prevActual() : null; if (!prev) return null;
    var cs = comparar(prev), solo = H.soloSig !== false, lista = solo ? cs.filter(function (c) { return c.sig; }) : cs;
    var P = pivotCambios(lista);
    var hd = ['Family', 'Code', 'Model'];
    P.semanas.forEach(function (w) { hd.push(w + ' Before', w + ' Now'); }); hd.push('Total diff.', 'Note');
    var aoa = [['Forecast changes · ' + FP_VERSION + ' · Current: ' + (S.nombre || '') + ' · Compared against: ' + (prev.nombre || '') + ' · ' + (solo ? 'Significant only (20% and 1,000 pcs)' : 'All changes')], hd], fRows = [], cel = [];
    P.fams.forEach(function (F) {
      var r = [F.fam, '', F.lista.length + (F.lista.length === 1 ? ' code' : ' codes')];
      P.semanas.forEach(function (w) { var x = F.tot[w]; r.push(x ? x.antes : '', x ? x.ahora : ''); });
      r.push(F.diff, (F.esp.antes || F.esp.ahora) ? 'New/Gone: ' + fmt(F.esp.antes) + ' -> ' + fmt(F.esp.ahora) : ''); fRows.push(aoa.length); aoa.push(r);
      F.lista.forEach(function (C) {
        var r2 = ['', C.code, C.model];
        P.semanas.forEach(function (w, k) { var x = C.cel[w]; r2.push(x ? x.antes : '', x ? x.ahora : ''); if (x) cel.push({ r: aoa.length, c: 4 + k * 2, d: x.ahora - x.antes }); });
        r2.push(C.diff, C.esp ? (C.esp.tipo === 'nuevo' ? 'New' : 'Gone') + ' (all weeks): ' + fmt(C.esp.antes) + ' -> ' + fmt(C.esp.ahora) : ''); aoa.push(r2);
      });
    });
    var ws = XLSX.utils.aoa_to_sheet(aoa); estilos(ws, hd.length, 1);
    fRows.forEach(function (r) { for (var c = 0; c < hd.length; c++) { var a = XLSX.utils.encode_cell({ r: r, c: c }); if (ws[a]) ws[a].s = { font: { bold: true, color: { rgb: '1E3A8A' } }, fill: { fgColor: { rgb: 'EEF2FF' } }, numFmt: '#,##0' }; } });
    cel.forEach(function (x) { var a = XLSX.utils.encode_cell({ r: x.r, c: x.c }); if (ws[a]) ws[a].s = { fill: { fgColor: { rgb: x.d > 0 ? 'FDECEC' : 'E8F5E9' } }, font: { bold: true, color: { rgb: x.d > 0 ? 'B42318' : '1B7F3B' } }, numFmt: '#,##0' }; });
    ws['!cols'] = [{ wch: 10 }, { wch: 14 }, { wch: 18 }].concat(P.semanas.reduce(function (a) { return a.concat([{ wch: 10 }, { wch: 10 }]); }, []), [{ wch: 11 }, { wch: 30 }]);
    return ws;
  }
  function excelArmar(modo) {
    var R = S.res, wb = XLSX.utils.book_new(), lun0 = masDias(new Date(S.planSatMs), -5), wk = 'W' + isoWeek(lun0);
    var p = libroPO(R), w1 = XLSX.utils.aoa_to_sheet(p.aoa); estilos(w1, 7, 2); w1['!cols'] = [{ wch: 22 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 14 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, w1, 'PO Balance');
    if (modo === 'po') { XLSX.writeFile(wb, 'PO Balance ' + wk + ' - ' + sello() + '.xlsx'); return; }
    try { var CTx = contenedor(R); if (CTx) { var wc = XLSX.utils.aoa_to_sheet(contAoa(CTx)); estilos(wc, 9, 0); wc['!cols'] = [{ wch: 26 }, { wch: 14 }, { wch: 11 }, { wch: 9 }, { wch: 9 }, { wch: 10 }, { wch: 9 }, { wch: 11 }, { wch: 30 }]; XLSX.utils.book_append_sheet(wb, wc, 'Container'); } } catch (e) { console.warn('[Plan Forecast] Container', e); }
    var hd = ['Row Labels', 'Top Model', 'Description', 'SEA OH', 'ShipQR', 'Covered'].concat(R.semanas.map(function (w) { return 'W' + w; }), ['Carry-over', 'Total short']);
    var a2 = [hd];
    R.items.forEach(function (it) { a2.push([it.code, it.model, it.desc, it.oh, it.envio, it.cubierto].concat(it.q, [it.rem, it.faltaT])); });
    var w2 = XLSX.utils.aoa_to_sheet(a2); estilos(w2, hd.length, 0);
    R.items.forEach(function (it, r) {
      it.q.forEach(function (v, i) {
        if (!v) return; var a = XLSX.utils.encode_cell({ r: r + 1, c: 6 + i }); if (!w2[a]) return;
        var f = it.falta[i], rgb = f === 0 ? 'C6EFCE' : (it.cub[i] > 0 ? 'FFEB9C' : 'FFC7CE');
        w2[a].s = { fill: { fgColor: { rgb: rgb } }, font: (f > 0 && i < R.kPlan) ? { bold: true, color: { rgb: '9C0006' } } : {} };
      });
    });
    w2['!cols'] = [{ wch: 14 }, { wch: 18 }, { wch: 36 }, { wch: 10 }, { wch: 10 }, { wch: 10 }].concat(R.semanas.map(function () { return { wch: 9 }; }), [{ wch: 11 }, { wch: 11 }]);
    XLSX.utils.book_append_sheet(wb, w2, 'Forecast coverage');
    var hp = ['Production', 'Ships', 'Covers', 'Carry-over', 'Dallas needs', 'ASSY', 'Built ahead', 'Top from stock', 'Bot from stock', 'Top ZK', 'Bot ZK', 'Top rigid', 'Bot rigid', 'Strip by P1', 'Bundle by P3', 'Pulp Tray to order', 'Pulp Tray order by', 'Late'];
    var a3 = [hp], sat0 = new Date(S.planSatMs);
    R.plan.forEach(function (s) { var sat = masDias(sat0, 7 * s.j); a3.push(['W' + isoWeek(masDias(sat, -5)), fechaISO(sat), wl(R, s.cov), s.remIn, s.pide, s.assy, s.adel, s.topInv, s.botInv, s.topZk, s.botZk, s.topRig, s.botRig, s.stripFalta, s.bunFalta, s.pulpFalta, s.pulpFalta > 0 ? pulpPedirPor(s.j) : '', s.late]); });
    var w3 = XLSX.utils.aoa_to_sheet(a3); estilos(w3, hp.length, 0); XLSX.utils.book_append_sheet(wb, w3, 'Weekly plan');
    var Mx = S.mat || { plantas: {} }, a4 = [['Plant', 'Family', 'Part no.', 'Material', 'Used by', 'Short plan week', 'Short 2 weeks', 'Stock', 'To order']];
    ['P1', 'P3', 'P4', 'ALIBER'].forEach(function (pl) { ((Mx.plantas[pl] && Mx.plantas[pl].lista) || []).forEach(function (x) { a4.push([pl, x.fams.join(' / '), x.pn, x.desc, x.modelos.join(', '), x.f0, x.f2, x.inv, x.pedir]); }); });
    var w4 = XLSX.utils.aoa_to_sheet(a4); estilos(w4, 9, 0); w4['!cols'] = [{ wch: 8 }, { wch: 10 }, { wch: 14 }, { wch: 32 }, { wch: 40 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, w4, 'Materials 2 weeks');
    try { var hc = hojaCambios(); if (hc) XLSX.utils.book_append_sheet(wb, hc, 'Forecast changes'); } catch (e) { console.warn('[Plan Forecast] Forecast changes', e); }
    XLSX.writeFile(wb, 'Plan Forecast ' + wk + ' - ' + sello() + '.xlsx');
  }

  // ---------- Iniciar plan: el PO Balance entra por el MISMO lector del Excel de siempre ----------
  function iniciar() {
    if (typeof modoSoloSimulador !== 'undefined' && modoSoloSimulador) { alert('Solo el administrador puede iniciar el plan.'); return; }
    if (!S.res) { msg(t('vacio'), 'warn'); return; }
    if (typeof cargarPlanMultiExcel !== 'function') { msg(t('error') + 'cargarPlanMultiExcel', 'err'); return; }
    var p = libroPO(S.res); if (!p.n) { msg(t('nadaPO'), 'warn'); return; }
    var wk = 'W' + isoWeek(masDias(new Date(S.planSatMs), -5));
    if (!window.confirm(t('confirmar')(p.n, wk))) return;
    var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(p.aoa), 'PO Balance');
    var nombre = 'PO Balance Forecast ' + wk + ' - ' + sello() + '.xlsx';
    var buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    var file = new File([buf], nombre, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    var marcaMs = Date.now();
    try {
      var POg = poBalance(S.res), u = (typeof currentUser !== 'undefined' && currentUser && currentUser.email) ? currentUser.email : '';
      if (typeof db !== 'undefined' && db) db.collection(COL_PO).add({ ms: marcaMs, semana: wk, forecast: S.nombre || '', por: u, archivo: nombre,
        filas: POg.lista.map(function (g, i) { return { prioridad: i + 1, sm: g.sm, codes: g.codes, fam: g.fam, sem: Math.round(g.sem), sig: Math.round(g.sig), total: Math.round(g.total), extra: !!g.extra }; }) }).catch(function (e) { console.warn('[Plan Forecast] guardar PO', e); });
    } catch (e) { console.warn('[Plan Forecast] guardar PO', e); }
    cargarPlanMultiExcel(file);
    // Al terminar de leer, "Producción cuenta desde" = ahora (lo ya enviado ya se restó aquí con SEA OH + ShipQR)
    var intentos = 0, tm = setInterval(function () {
      intentos++;
      if (window.simPlanArchivo === nombre) {
        clearInterval(tm);
        window.simProduccionDesde = new Date(marcaMs).toISOString();
        window._cacheShipqr = null;
        try { if (typeof pintarProduccionDesde === 'function') pintarProduccionDesde(); } catch (e) {}
        try { if (typeof guardarPlanCompleto === 'function') guardarPlanCompleto(); } catch (e) {}
        msg(t('cargado'), 'ok');
        try { goTab('sim'); } catch (e) {}
      } else if (intentos > 100) clearInterval(tm);
    }, 50);
  }

  function archivoMan(inp) {
    var f = inp.files && inp.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function (ev) {
      try {
        var m = leerManual(XLSX.read(new Uint8Array(ev.target.result), { type: 'array', cellDates: true }));
        inp.value = '';
        if (!m) { msg(t('manFormato'), 'err'); return; }
        m.nombre = f.name; m.ms = Date.now(); S.man = m;
        try { localStorage.setItem(MAN_KEY, JSON.stringify(m)); } catch (e) {}
        marco(); if (S.fc) correr(false);
      } catch (e) { msg(t('error') + (e && e.message ? e.message : e), 'err'); }
    };
    rd.readAsArrayBuffer(f);
  }
  function quitarManual() { S.man = null; try { localStorage.removeItem(MAN_KEY); } catch (e) {} marco(); if (S.fc) correr(false); }
  window.fpArchivoMan = archivoMan; window.fpQuitarManual = quitarManual;
  window.fpFam = fam; window.fpFamTodas = famTodas;
  window.fpExtra = function (code, v) { if (v) delete S.extras[code]; else S.extras[code] = false; try { localStorage.setItem(EXT_KEY, JSON.stringify(S.extras)); } catch (e) {} pintar(); };
  window.fpIdioma = idioma; window.fpArchivo = archivo; window.fpRecalcular = function () { correr(true); };
  window.fpCfg = cfg; window.fpCfgZk = cfgZk; window.fpSemana = semana; window.fpDesde = desde;
  window.fpToggle = toggle; window.fpExcel = function () { excel(); }; window.fpExcelPO = function () { excel('po'); }; window.fpIniciar = iniciar; window.fpComparar = function (id) { H.compId = id; pintar(); pintarCambios(); }; window.fpSoloSig = function (v) { H.soloSig = !!v; pintarCambios(); };
  window.__fpCore = { leerForecast: leerForecast, calcular: calcular, poBalance: poBalance, isoWeek: isoWeek, planSatDefault: planSatDefault, lunesDeSemana: lunesDeSemana, envioPorCodigo: envioPorCodigo }; // para pruebas
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ponerPestana); else ponerPestana();
})();
