/*
 * Capacitor BOM Dispersion & Consolidation UI Controller
 * Modular offline UMD-lite view controller extracted from cap-datasheet.js.
 */
(function (root) {
  'use strict';

  function getBomVoltClass(v) {
    if (v == null) return 'is-v-unk';
    if (v <= 10) return 'is-v-10';
    if (v <= 16) return 'is-v-16';
    if (v <= 35) return 'is-v-25';
    if (v <= 50) return 'is-v-50';
    return 'is-v-100';
  }

  function createBomUiController(deps) {
    var d = deps || {};
    var uiState = d.uiState;
    var el = d.el;
    var svgEl = d.svgEl;
    var formatPf = d.formatPf;
    var getOrderedCaseColumns = d.getOrderedCaseColumns;
    var analyzeCapacitorBom = d.analyzeCapacitorBom;
    var exportBomConsolidationCsv = d.exportBomConsolidationCsv;
    var buildBomConsolidationPdfBytes = d.buildBomConsolidationPdfBytes;
    var downloadAsset = d.downloadAsset;
    var SAMPLE_CAP_BOM = d.SAMPLE_CAP_BOM || '';
    var renderCapmSubnav = d.renderCapmSubnav || function () {};
    var setCapmSubtab = d.setCapmSubtab || function () {};
    var renderBuilderSection = d.renderBuilderSection || function () {};
    var renderMatrixTable = d.renderMatrixTable || function () {};

    function applyBomTextAndRun(txt, pat) {
      var bomInput = document.getElementById('capmBomInput');
      var bomPattern = document.getElementById('capmBomPattern');
      if (bomInput && txt != null) bomInput.value = txt;
      if (bomPattern && pat != null) bomPattern.value = pat;
      var raw = bomInput ? bomInput.value : (txt || '');
      var patVal = bomPattern ? bomPattern.value : (pat || '');
      uiState.bom.rawText = raw;
      uiState.bom.pattern = patVal;
      uiState.bom.filterKey = '';
      uiState.bom.selectedCellKey = '';
      uiState.bom.appliedOppIds = {};
      uiState.bom.analysis = raw.trim() ? analyzeCapacitorBom(raw, { pattern: patVal }) : null;
      renderBomAnalyzerSection();
    }

    function renderBomAnalyzerSection() {
      var sumEl = document.getElementById('capmBomSummary');
      var tbEl = document.getElementById('capmBomToolbar');
      var inspEl = document.getElementById('capmBomInspector');
      var chartsEl = document.getElementById('capmBomCharts');
      var oppsEl = document.getElementById('capmBomOpportunities');
      var tblWrap = document.getElementById('capmBomTableWrap');
      var tblBody = document.getElementById('capmBomTableBody');
      var expBtn = document.getElementById('capmBomExportCsvBtn');
      var expPdfBtn = document.getElementById('capmBomExportPdfBtn');
      if (!sumEl || !chartsEl || !oppsEl || !tblWrap || !tblBody) return;

      var an = uiState.bom.analysis;
      renderCapmSubnav();
      sumEl.textContent = '';
      if (tbEl) tbEl.textContent = '';
      if (inspEl) {
        inspEl.textContent = '';
        inspEl.hidden = true;
      }
      chartsEl.textContent = '';
      oppsEl.textContent = '';
      tblBody.textContent = '';

      if (!an || !an.entries.length) {
        tblWrap.hidden = true;
        if (expBtn) expBtn.disabled = true;
        if (expPdfBtn) expPdfBtn.disabled = true;
        sumEl.appendChild(el('p', 'precap-empty', 'Paste a capacitor BOM or click Load Sample Flight BOM above to inspect capacitance/voltage/case dispersion and consolidation opportunities.'));
        return;
      }

      if (expBtn) expBtn.disabled = false;
      if (expPdfBtn) expPdfBtn.disabled = false;
      tblWrap.hidden = false;

      // Live What-If consolidation state
      var applied = uiState.bom.appliedOppIds || {};
      var mergedPnMap = {};
      var keptQtyBonus = {};
      var activeSimCount = 0;
      (an.opportunities || []).forEach(function (op) {
        if (!applied[op.id]) return;
        activeSimCount += 1;
        var movedQty = 0;
        (op.affectedPnKeys || []).forEach(function (pk) {
          if (!mergedPnMap[pk]) {
            var srcPn = an.uniquePns.filter(function (u) { return u.pnKey === pk; })[0];
            if (srcPn) movedQty += srcPn.qty;
            mergedPnMap[pk] = { targetPin: op.recommendedPin, oppId: op.id };
          }
        });
        if (op.keepPnKey) {
          keptQtyBonus[op.keepPnKey] = (keptQtyBonus[op.keepPnKey] || 0) + movedQty;
        }
      });
      var simSavedPns = Math.min(Math.max(0, an.uniqueCount - 1), Object.keys(mergedPnMap).length);
      var simActiveUnique = Math.max(0, an.uniqueCount - simSavedPns);
      var redundantCellsList = Object.keys(an.matrix.cells).filter(function (k) { return an.matrix.cells[k].isRedundant; });

      // KPI Cards
      [
        { lbl: 'BOM Lines / Total Qty', val: an.totalLines + ' / ' + an.totalQty + ' pcs' },
        {
          lbl: simSavedPns > 0 ? 'Unique PNs (What-If Active)' : 'Unique Part Numbers',
          val: simSavedPns > 0
            ? (an.uniqueCount + ' → ' + simActiveUnique + ' active (−' + Math.round((simSavedPns / Math.max(1, an.uniqueCount)) * 100) + '%)')
            : (an.uniqueCount + ' (' + an.parsedCount + ' parsed · ' + an.wildcardCount + ' wildcard)')
        },
        { lbl: 'Voltage / Spec Redundant Cells', val: redundantCellsList.length + ' cells (' + an.opportunities.length + ' merge opportunities)' },
        { lbl: 'Max Consolidation Savings', val: 'Save ' + an.uniquePnsSaved + ' PNs (−' + an.consolidationPct + '% → ' + an.postConsolidationPns + ' PNs)' }
      ].forEach(function (kpi) {
        var box = el('div', 'capm-bom-kpi-card');
        box.appendChild(el('span', 'capm-bom-kpi-lbl', kpi.lbl));
        box.appendChild(el('strong', 'capm-bom-kpi-val', kpi.val));
        sumEl.appendChild(box);
      });

      // Interactive BOM Toolbar
      if (tbEl) {
        var leftGrp = el('div', 'capm-toolbar-group');
        leftGrp.appendChild(el('span', 'capm-toolbar-lbl', 'BOM Layout:'));
        [
          { id: 'both', label: 'Matrix + Dispersion (Both)' },
          { id: 'matrix', label: 'BOM Matrix (Case × Cap)' },
          { id: 'visuals', label: 'Dispersion Charts' }
        ].forEach(function (vw) {
          var act = (uiState.bom.viewMode || 'both') === vw.id;
          var vb = el('button', 'precap-stage-btn' + (act ? ' is-active' : ''), vw.label);
          vb.type = 'button';
          vb.setAttribute('data-capm-bom-view', vw.id);
          vb.setAttribute('aria-pressed', act ? 'true' : 'false');
          vb.addEventListener('click', function () {
            uiState.bom.viewMode = vw.id;
            renderBomAnalyzerSection();
          });
          leftGrp.appendChild(vb);
        });
        tbEl.appendChild(leftGrp);

        var rightGrp = el('div', 'capm-toolbar-actions');
        var redBtn = el('button', 'precap-stage-btn' + (uiState.bom.onlyRedundant ? ' is-active' : ''), 'Show Redundant Cells Only (' + redundantCellsList.length + ')');
        redBtn.type = 'button';
        redBtn.id = 'capmBomOnlyRedBtn';
        redBtn.setAttribute('aria-pressed', uiState.bom.onlyRedundant ? 'true' : 'false');
        redBtn.addEventListener('click', function () {
          uiState.bom.onlyRedundant = !uiState.bom.onlyRedundant;
          renderBomAnalyzerSection();
        });
        rightGrp.appendChild(redBtn);

        var simAllBtn = el('button', 'saved-link-add capm-bom-sim-btn', '⚡ Simulate All Voltage/Spec Merges');
        simAllBtn.type = 'button';
        simAllBtn.id = 'capmBomSimAllBtn';
        simAllBtn.disabled = !an.opportunities.some(function (op) { return op.ruleType === 'voltage_spec'; });
        simAllBtn.addEventListener('click', function () {
          uiState.bom.appliedOppIds = {};
          an.opportunities.forEach(function (op) {
            if (op.ruleType === 'voltage_spec') uiState.bom.appliedOppIds[op.id] = true;
          });
          renderBomAnalyzerSection();
        });
        rightGrp.appendChild(simAllBtn);

        var simResetBtn = el('button', 'export-button', 'Reset What-If');
        simResetBtn.type = 'button';
        simResetBtn.id = 'capmBomSimResetBtn';
        simResetBtn.disabled = activeSimCount === 0;
        simResetBtn.addEventListener('click', function () {
          uiState.bom.appliedOppIds = {};
          renderBomAnalyzerSection();
        });
        rightGrp.appendChild(simResetBtn);
        tbEl.appendChild(rightGrp);
      }

      // Inline Cell Inspector
      var selCell = uiState.bom.selectedCellKey ? an.matrix.cells[uiState.bom.selectedCellKey] : null;
      if (inspEl && selCell) {
        inspEl.hidden = false;
        var iHead = el('div', 'capm-bom-insp-head');
        var iTitleWrap = el('div', 'capm-bom-insp-title');
        iTitleWrap.appendChild(el('strong', null, 'Cell Inspector: ' + selCell.caseId + ' · ' + formatPf(selCell.pf) + ' (' + selCell.uniqueCount + ' PN' + (selCell.uniqueCount > 1 ? 's' : '') + ' · ' + selCell.totalQty + ' pcs)'));
        if (selCell.hasVoltageSpread) {
          iTitleWrap.appendChild(el('span', 'capm-bom-spread-pill', 'Voltage Spread: ' + selCell.distinctVoltages.map(function (v) { return v + 'V'; }).join(' / ') + ' → Consolidate to ' + selCell.recommendedVoltage + 'V'));
        } else if (selCell.hasSpecSpread) {
          iTitleWrap.appendChild(el('span', 'capm-bom-spread-pill', 'Multi-Spec Overlap (' + selCell.uniqueCount + ' PNs)'));
        }
        iHead.appendChild(iTitleWrap);

        var iAct = el('div', 'capm-bom-insp-actions');
        if (selCell.oppId) {
          var isMergedCell = Boolean(applied[selCell.oppId]);
          var mBtn = el('button', isMergedCell ? 'export-button' : 'saved-link-add', isMergedCell ? '✓ Merged (Undo)' : '⚡ Simulate Merge Cell');
          mBtn.type = 'button';
          mBtn.addEventListener('click', function () {
            if (applied[selCell.oppId]) delete uiState.bom.appliedOppIds[selCell.oppId];
            else uiState.bom.appliedOppIds[selCell.oppId] = true;
            renderBomAnalyzerSection();
          });
          iAct.appendChild(mBtn);
        }
        if (selCell.recommendedCfg) {
          var bBtn = el('button', 'export-button', 'Load QPL in Builder');
          bBtn.type = 'button';
          bBtn.addEventListener('click', function () {
            Object.assign(uiState.builder, selCell.recommendedCfg);
            uiState.operating.appliedV = Math.round(selCell.recommendedCfg.voltage * 0.5);
            renderBuilderSection();
            renderMatrixTable();
          });
          iAct.appendChild(bBtn);
        }
        var clsBtn = el('button', 'export-button', 'Close ✕');
        clsBtn.type = 'button';
        clsBtn.addEventListener('click', function () {
          uiState.bom.selectedCellKey = '';
          uiState.bom.filterKey = '';
          renderBomAnalyzerSection();
        });
        iAct.appendChild(clsBtn);
        iHead.appendChild(iAct);
        inspEl.appendChild(iHead);

        var iBody = el('div', 'capm-bom-insp-items');
        selCell.items.forEach(function (it) {
          var isOut = Boolean(mergedPnMap[it.pnKey]);
          var chip = el('div', 'capm-bom-vchip ' + getBomVoltClass(it.voltage) + (isOut ? ' is-merged-out' : ''));
          chip.appendChild(el('span', 'capm-bom-vc-v', it.voltage != null ? (it.voltage + 'V') : '?V'));
          chip.appendChild(el('code', null, it.partToken));
          chip.appendChild(el('span', 'capm-bom-vc-meta', it.format + ' · ×' + (it.qty + (keptQtyBonus[it.pnKey] || 0)) + (it.refs.length ? (' (' + it.refs.slice(0, 3).join(', ') + ')') : '')));
          iBody.appendChild(chip);
        });
        inspEl.appendChild(iBody);

        if (selCell.isRedundant && selCell.recommendedPin) {
          var noteTxt = 'Recommended Target: ' + selCell.recommendedPin + '. '
            + (selCell.hasVoltageSpread
              ? ('Using the ' + selCell.recommendedVoltage + 'V part on lower-voltage rails (' + selCell.distinctVoltages.filter(function (v) { return v < selCell.recommendedVoltage; }).map(function (v) { return v + 'V'; }).join(', ') + ') eliminates ' + selCell.pnsSaved + ' BOM line' + (selCell.pnsSaved > 1 ? 's' : '') + ' and reduces X7R DC-bias capacitance loss.')
              : ('Unifying these specs onto a single QPL PIN saves ' + selCell.pnsSaved + ' BOM line' + (selCell.pnsSaved > 1 ? 's' : '') + ' and reduces lot screening overhead.'));
          inspEl.appendChild(el('p', 'capm-bom-insp-note', noteTxt));
        }
      }

      var viewMode = uiState.bom.viewMode || 'both';

      // Section A: BOM Matrix View
      if (viewMode === 'both' || viewMode === 'matrix') {
        var mCard = el('div', 'capm-bom-matrix-card');
        var mHead = el('div', 'capm-bom-chart-head');
        mHead.appendChild(el('h4', 'capm-trade-card-title', 'BOM Case × Capacitance Matrix (Click any cell to inspect · Amber border = voltage/spec consolidation candidate)'));
        if (uiState.bom.filterKey) {
          var clrB = el('button', 'export-button', 'Clear Cell Filter');
          clrB.type = 'button';
          clrB.addEventListener('click', function () {
            uiState.bom.filterKey = '';
            uiState.bom.selectedCellKey = '';
            renderBomAnalyzerSection();
          });
          mHead.appendChild(clrB);
        }
        mCard.appendChild(mHead);

        var mCases = an.matrix.cases;
        var mRows = an.matrix.capRows.filter(function (mr) {
          if (!uiState.bom.onlyRedundant) return true;
          return mr.hasFootprintSplit || mCases.some(function (mc) {
            var cl = an.matrix.cells[mc.id + '_' + mr.pf];
            return cl && cl.isRedundant;
          });
        });

        if (!mCases.length || !mRows.length) {
          mCard.appendChild(el('p', 'precap-empty', 'No matrix cells match the active redundant-only filter.'));
        } else {
          var mScroll = el('div', 'capm-matrix-scroll capm-bom-matrix-wrap');
          var mTbl = el('table', 'capm-matrix-table is-fit-width capm-bom-matrix-table');
          var mThead = document.createElement('thead');
          var trH = document.createElement('tr');
          trH.appendChild(el('th', 'capm-sticky-col capm-th-cap', 'Capacitance'));
          trH.appendChild(el('th', 'capm-sticky-code capm-th-code', 'EIA'));
          mCases.forEach(function (mc) {
            var th = document.createElement('th');
            var famCls = mc.family === 'cwr29' ? ' is-cwr-col' : ' is-mlcc-col';
            th.className = 'capm-th-case' + famCls;
            th.appendChild(el('div', 'capm-th-case-title', mc.label));
            var volLbl = mc.volMm3 ? ((mc.volMm3 < 10 ? mc.volMm3.toFixed(2) : mc.volMm3.toFixed(1)) + ' mm³') : '';
            var mvCount = (an.caseVoltGrid.multiVoltCases && an.caseVoltGrid.multiVoltCases[mc.id]) || 0;
            th.appendChild(el('div', 'capm-th-case-sub', (volLbl ? (volLbl + ' · ') : '') + mvCount + ' WVDC' + (mvCount !== 1 ? 's' : '')));
            trH.appendChild(th);
          });
          mThead.appendChild(trH);
          mTbl.appendChild(mThead);

          var mTbody = document.createElement('tbody');
          mRows.forEach(function (mr) {
            var tr = document.createElement('tr');
            var tdCap = document.createElement('td');
            tdCap.className = 'capm-sticky-col';
            tdCap.appendChild(document.createTextNode(mr.label));
            if (mr.hasFootprintSplit) {
              tdCap.appendChild(el('span', 'capm-bom-row-split-pill', '↔ ' + mr.footprintSplitCases.length + ' cases'));
            }
            tr.appendChild(tdCap);
            tr.appendChild(el('td', 'capm-sticky-code', mr.eia));

            mCases.forEach(function (mc) {
              var cKey = mc.id + '_' + mr.pf;
              var cell = an.matrix.cells[cKey];
              var td = document.createElement('td');
              td.className = 'capm-td-cell capm-bom-cell';
              if (!cell) {
                td.classList.add('is-empty');
                td.textContent = '—';
                tr.appendChild(td);
                return;
              }
              if (cell.isRedundant) td.classList.add('is-redundant-cell');
              if (uiState.bom.selectedCellKey === cKey) td.classList.add('is-selected-cell');
              td.setAttribute('data-bom-cell-key', cKey);
              td.addEventListener('click', function () {
                uiState.bom.selectedCellKey = uiState.bom.selectedCellKey === cKey ? '' : cKey;
                uiState.bom.filterKey = uiState.bom.selectedCellKey ? cKey : '';
                renderBomAnalyzerSection();
              });

              var stack = el('div', 'capm-bom-cell-stack');
              var cellMerged = Boolean(cell.oppId && applied[cell.oppId]);
              cell.items.forEach(function (it) {
                var isOut = Boolean(mergedPnMap[it.pnKey]);
                var isKeep = cellMerged && !isOut;
                var vc = el('div', 'capm-bom-vchip ' + getBomVoltClass(it.voltage) + (isOut ? ' is-merged-out' : '') + (isKeep ? ' is-merged-target' : ''));
                vc.appendChild(el('span', 'capm-bom-vc-v', it.voltage != null ? (it.voltage + 'V') : '?V'));
                vc.appendChild(el('span', 'capm-bom-vc-pn', it.partToken));
                var showQty = isKeep ? (it.qty + (keptQtyBonus[it.pnKey] || 0)) : it.qty;
                vc.appendChild(el('span', 'capm-bom-vc-q', '×' + showQty));
                stack.appendChild(vc);
              });
              if (cell.isRedundant) {
                var calloutTxt = cellMerged
                  ? ('✓ Merged → ' + cell.recommendedVoltage + 'V')
                  : (cell.hasVoltageSpread
                    ? ('⚡ ' + cell.distinctVoltages.map(function (v) { return v + 'V'; }).join(' / ') + ' → ' + cell.recommendedVoltage + 'V (−' + cell.pnsSaved + ')')
                    : ('⚡ ' + cell.uniqueCount + ' specs → Unify (−' + cell.pnsSaved + ')'));
                stack.appendChild(el('div', 'capm-bom-cell-callout' + (cellMerged ? ' is-applied' : ''), calloutTxt));
              }
              td.appendChild(stack);
              tr.appendChild(td);
            });
            mTbody.appendChild(tr);
          });
          mTbl.appendChild(mTbody);
          mScroll.appendChild(mTbl);
          mCard.appendChild(mScroll);
        }
        chartsEl.appendChild(mCard);
      }

      // Section B: Voltage-Dodged Dispersion Map + Case x Voltage Heatmap
      if (viewMode === 'both' || viewMode === 'visuals') {
        var visRow = el('div', 'capm-bom-visuals-grid');

        var scCard = el('div', 'capm-bom-chart-card');
        var scTitleRow = el('div', 'capm-bom-chart-head');
        scTitleRow.appendChild(el('h4', 'capm-trade-card-title', 'Voltage-Dodged Dispersion Map (Amber bridge = same-case/cap voltage split)'));
        scCard.appendChild(scTitleRow);

        var sw = 560;
        var sh = 260;
        var spL = 52;
        var spR = 542;
        var spT = 18;
        var spB = 220;
        var scSvg = svgEl('svg', { viewBox: '0 0 ' + sw + ' ' + sh, class: 'capm-bom-scatter-svg', role: 'img', 'aria-label': 'Voltage-Dodged Capacitor BOM Dispersion Map' });
        var orderCases = getOrderedCaseColumns('bySize').map(function (c) { return c.id; });
        var activeCases = an.byCase.map(function (b) { return b.caseId; }).filter(function (cid) { return cid !== 'Unknown'; });
        if (!activeCases.length) activeCases = orderCases.slice(0, 6);
        var laneW = (spR - spL) / Math.max(1, activeCases.length);
        function scLaneCenter(caseId) {
          var idx = activeCases.indexOf(caseId);
          if (idx === -1) idx = 0;
          return spL + laneW * (idx + 0.5);
        }
        var pfMinLog = 0;
        var pfMaxLog = 8.6;
        function scY(pf) {
          var lg = Math.max(pfMinLog, Math.min(pfMaxLog, Math.log10(Math.max(1, pf))));
          return +(spB - (lg / pfMaxLog) * (spB - spT)).toFixed(1);
        }

        activeCases.forEach(function (cid, idx) {
          var lx = spL + idx * laneW;
          if (idx % 2 === 0) {
            scSvg.appendChild(svgEl('rect', { x: lx.toFixed(1), y: spT, width: laneW.toFixed(1), height: spB - spT, fill: 'rgba(148,163,184,0.06)' }));
          }
          var cxLane = lx + laneW / 2;
          scSvg.appendChild(svgEl('line', { x1: cxLane.toFixed(1), y1: spT, x2: cxLane.toFixed(1), y2: spB, stroke: 'rgba(148,163,184,0.16)', 'stroke-width': '1' }));
          scSvg.appendChild(svgEl('text', { x: cxLane.toFixed(1), y: spB + 16, 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '700', fill: '#94a3b8' }, cid));
        });
        [
          [10, '10 pF'], [1000, '1 nF'], [100000, '100 nF'], [1000000, '1 µF'], [10000000, '10 µF'], [100000000, '100 µF']
        ].forEach(function (tk) {
          var yy = scY(tk[0]);
          scSvg.appendChild(svgEl('line', { x1: spL, y1: yy, x2: spR, y2: yy, stroke: 'rgba(148,163,184,0.22)', 'stroke-width': '1' }));
          scSvg.appendChild(svgEl('text', { x: spL - 6, y: yy + 3.5, 'text-anchor': 'end', 'font-size': '9.5', fill: '#94a3b8' }, tk[1]));
        });
        scSvg.appendChild(svgEl('rect', { x: spL, y: spT, width: spR - spL, height: spB - spT, fill: 'none', stroke: 'rgba(148,163,184,0.4)', 'stroke-width': '1' }));

        function voltColor(v) {
          if (v == null) return '#94a3b8';
          if (v <= 10) return '#06b6d4';
          if (v <= 16) return '#10b981';
          if (v <= 35) return '#3b82f6';
          if (v <= 50) return '#8b5cf6';
          return '#ef4444';
        }

        var groupedPts = {};
        an.scatterPoints.forEach(function (pt) {
          var gk = pt.cellKey || (pt.caseId + '_' + pt.pf);
          if (!groupedPts[gk]) groupedPts[gk] = [];
          groupedPts[gk].push(pt);
        });

        Object.keys(groupedPts).forEach(function (gk) {
          var grp = groupedPts[gk].slice().sort(function (a, b) { return (a.voltage || 0) - (b.voltage || 0); });
          if (uiState.bom.onlyRedundant && !grp[0].hasRedundancy) return;
          var baseCenter = scLaneCenter(grp[0].caseId);
          var cyp = scY(grp[0].pf);
          var spreadStep = Math.min(22, (laneW * 0.68) / Math.max(1, grp.length));
          var coords = grp.map(function (pt, gi) {
            var offset = grp.length > 1 ? ((gi - (grp.length - 1) / 2) * spreadStep) : 0;
            return { pt: pt, x: +(baseCenter + offset).toFixed(1), y: cyp };
          });

          if (coords.length > 1) {
            scSvg.appendChild(svgEl('line', {
              x1: coords[0].x, y1: cyp, x2: coords[coords.length - 1].x, y2: cyp,
              class: 'capm-bom-bridge',
              stroke: '#f59e0b', 'stroke-width': '3', 'stroke-opacity': '0.85'
            }));
          }

          coords.forEach(function (item) {
            var pt = item.pt;
            var rad = Math.max(5.5, Math.min(13, 4.5 + Math.sqrt(pt.qty) * 1.9));
            var colr = voltColor(pt.voltage);
            if (pt.hasRedundancy) {
              scSvg.appendChild(svgEl('circle', {
                cx: item.x, cy: item.y, r: rad + 3.2,
                fill: 'none', stroke: '#f59e0b', 'stroke-width': '1.5', 'stroke-dasharray': '3 2'
              }));
            }
            var dot = svgEl('circle', {
              cx: item.x, cy: item.y, r: rad,
              fill: colr, 'fill-opacity': '0.85',
              stroke: uiState.bom.selectedCellKey === pt.cellKey ? '#ffffff' : colr,
              'stroke-width': uiState.bom.selectedCellKey === pt.cellKey ? '2.2' : '1',
              style: 'cursor:pointer'
            });
            dot.appendChild(svgEl('title', null, pt.caseId + ' · ' + formatPf(pt.pf) + ' · ' + (pt.voltage || '?') + 'V · ' + pt.pnTokens.join(', ') + ' (' + pt.qty + ' pcs)'));
            dot.addEventListener('click', function () {
              uiState.bom.selectedCellKey = pt.cellKey;
              uiState.bom.filterKey = pt.cellKey;
              renderBomAnalyzerSection();
            });
            scSvg.appendChild(dot);
            var vTag = pt.voltage != null ? (pt.voltage + 'V') : '?';
            scSvg.appendChild(svgEl('text', {
              x: item.x, y: +(item.y - rad - 3.5).toFixed(1),
              'text-anchor': 'middle', 'font-size': '8.2', 'font-weight': '700', fill: '#e2e8f0'
            }, vTag));
          });
        });
        scCard.appendChild(scSvg);

        var scLeg = el('div', 'capm-trade-legend');
        [
          { lbl: '≤10V', c: '#06b6d4' },
          { lbl: '15–16V', c: '#10b981' },
          { lbl: '20–35V', c: '#3b82f6' },
          { lbl: '50V', c: '#8b5cf6' },
          { lbl: '≥100V', c: '#ef4444' },
          { lbl: 'Unk V', c: '#94a3b8' }
        ].forEach(function (lg) {
          var li = el('span', 'capm-trade-legend-item');
          var dotEl = el('span', 'capm-trade-dot');
          dotEl.style.backgroundColor = lg.c;
          li.appendChild(dotEl);
          li.appendChild(document.createTextNode(lg.lbl));
          scLeg.appendChild(li);
        });
        scCard.appendChild(scLeg);
        visRow.appendChild(scCard);

        var distCard = el('div', 'capm-bom-chart-card');
        distCard.appendChild(el('h4', 'capm-trade-card-title', 'Case Size × Voltage Heatmap (Click tile to filter BOM rows)'));
        var gridCases = an.caseVoltGrid.cases.slice(0, 8);
        var gridVolts = an.caseVoltGrid.voltages.slice(0, 7);
        var dw = 440;
        var dh = Math.max(210, 48 + gridCases.length * 28);
        var distSvg = svgEl('svg', { viewBox: '0 0 ' + dw + ' ' + dh, class: 'capm-bom-dist-svg', role: 'img', 'aria-label': 'Case Size and Voltage Heatmap' });

        var gLeft = 62;
        var gTop = 26;
        var gRight = 382;
        var colW = (gRight - gLeft) / Math.max(1, gridVolts.length);

        gridVolts.forEach(function (gv, vi) {
          var gx = gLeft + vi * colW + colW / 2;
          distSvg.appendChild(svgEl('text', { x: gx.toFixed(1), y: 16, 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '700', fill: '#cbd5e1' }, gv != null ? (gv + 'V') : 'Unk'));
        });
        distSvg.appendChild(svgEl('text', { x: gRight + 28, y: 16, 'text-anchor': 'middle', 'font-size': '8.8', 'font-weight': '700', fill: '#94a3b8' }, 'Rails'));

        gridCases.forEach(function (gc, ci) {
          var gy = gTop + ci * 27;
          distSvg.appendChild(svgEl('text', { x: gLeft - 6, y: gy + 15, 'text-anchor': 'end', 'font-size': '9.8', 'font-weight': '700', fill: '#cbd5e1' }, gc));
          gridVolts.forEach(function (gv, vi) {
            var vTag = gv != null ? String(gv) : 'u';
            var gCell = an.caseVoltGrid.cells[gc + '_' + vTag];
            var tx = gLeft + vi * colW + 2;
            var tw = Math.max(16, colW - 4);
            var fltKey = 'cv:' + gc + '_' + vTag;
            var isActTile = uiState.bom.filterKey === fltKey;
            if (!gCell) {
              distSvg.appendChild(svgEl('rect', { x: tx.toFixed(1), y: gy + 2, width: tw.toFixed(1), height: 22, rx: '4', fill: 'rgba(148,163,184,0.08)' }));
              return;
            }
            var tileCol = voltColor(gv);
            var tileRect = svgEl('rect', {
              x: tx.toFixed(1), y: gy + 2, width: tw.toFixed(1), height: 22, rx: '4',
              fill: tileCol, 'fill-opacity': '0.26',
              stroke: isActTile ? '#ffffff' : tileCol,
              'stroke-width': isActTile ? '2' : '1',
              style: 'cursor:pointer'
            });
            tileRect.appendChild(svgEl('title', null, gc + ' @ ' + (gv != null ? (gv + 'V') : 'Unk') + ': ' + gCell.uniqueCount + ' PNs (' + gCell.qty + ' pcs) — ' + gCell.caps.join(', ')));
            tileRect.addEventListener('click', function () {
              uiState.bom.filterKey = uiState.bom.filterKey === fltKey ? '' : fltKey;
              uiState.bom.selectedCellKey = '';
              renderBomAnalyzerSection();
            });
            distSvg.appendChild(tileRect);
            distSvg.appendChild(svgEl('text', {
              x: (tx + tw / 2).toFixed(1), y: gy + 16,
              'text-anchor': 'middle', 'font-size': '9.2', 'font-weight': '700', fill: '#f8fafc', style: 'pointer-events:none'
            }, gCell.uniqueCount + '/' + gCell.qty));
          });
          var mv = an.caseVoltGrid.multiVoltCases[gc] || 0;
          distSvg.appendChild(svgEl('text', {
            x: gRight + 28, y: gy + 16,
            'text-anchor': 'middle', 'font-size': '9.2', 'font-weight': '700',
            fill: mv >= 2 ? '#fbbf24' : '#64748b'
          }, mv + 'V'));
        });

        distCard.appendChild(distSvg);
        visRow.appendChild(distCard);
        chartsEl.appendChild(visRow);
      }

      // Consolidation Opportunity Cards
      if (an.opportunities.length) {
        an.opportunities.forEach(function (op) {
          var isApplied = Boolean(applied[op.id]);
          var oCard = el('article', 'capm-bom-opp-card is-' + op.severity + (isApplied ? ' is-applied' : ''));
          var oHead = el('div', 'capm-bom-opp-head');
          oHead.appendChild(el('span', 'capm-legend-pill', op.rule));
          oHead.appendChild(el('span', 'capm-bom-save-pill', isApplied ? ('✓ −' + op.pnsSaved + ' Simulated') : ('Saves ' + op.pnsSaved + ' PN' + (op.pnsSaved > 1 ? 's' : ''))));
          oCard.appendChild(oHead);
          oCard.appendChild(el('strong', 'capm-bom-opp-title', op.title));
          oCard.appendChild(el('p', 'capm-bom-opp-detail', op.detail));
          oCard.appendChild(el('div', 'capm-bom-opp-rec', 'Target Common PN: ' + op.recommendedPin));
          oCard.appendChild(el('div', 'capm-bom-opp-aff', 'Affected: ' + op.affectedPns.join(' · ')));

          var oBtns = el('div', 'capm-bom-opp-btns');
          var simBtn = el('button', isApplied ? 'export-button' : 'saved-link-add', isApplied ? '✓ Merged (Undo)' : 'Simulate Merge');
          simBtn.type = 'button';
          simBtn.setAttribute('data-capm-bom-apply', op.id);
          simBtn.addEventListener('click', function () {
            if (uiState.bom.appliedOppIds[op.id]) delete uiState.bom.appliedOppIds[op.id];
            else uiState.bom.appliedOppIds[op.id] = true;
            renderBomAnalyzerSection();
          });
          oBtns.appendChild(simBtn);

          if (op.clusterKey) {
            var iBtn = el('button', 'export-button', 'Inspect Cell');
            iBtn.type = 'button';
            iBtn.addEventListener('click', function () {
              uiState.bom.selectedCellKey = op.clusterKey;
              uiState.bom.filterKey = op.clusterKey;
              renderBomAnalyzerSection();
            });
            oBtns.appendChild(iBtn);
          }
          if (op.recommendedCfg) {
            var lBtn = el('button', 'export-button capm-bom-load-btn', 'Load QPL');
            lBtn.type = 'button';
            lBtn.addEventListener('click', function () {
              Object.assign(uiState.builder, op.recommendedCfg);
              uiState.operating.appliedV = Math.round(op.recommendedCfg.voltage * 0.5);
              if (uiState.activeSubtab !== 'all' && uiState.activeSubtab !== 'builder') {
                setCapmSubtab('builder');
              }
              renderBuilderSection();
              renderMatrixTable();
            });
            oBtns.appendChild(lBtn);
          }
          oCard.appendChild(oBtns);
          oppsEl.appendChild(oCard);
        });
      } else {
        oppsEl.appendChild(el('p', 'precap-empty', 'No overlapping voltage/spec/footprint redundancies detected in the parsed BOM.'));
      }

      // Parsed BOM Table
      var fKey = uiState.bom.filterKey;
      var rowsToShow = an.entries.filter(function (e) {
        if (!fKey) return true;
        if (fKey.indexOf('cv:') === 0) {
          var cvPart = fKey.slice(3);
          var eVoltTag = e.voltage != null ? String(e.voltage) : 'u';
          return ((e.caseId || 'Unknown') + '_' + eVoltTag) === cvPart;
        }
        return (e.caseId + '_' + e.pf) === fKey;
      });

      rowsToShow.forEach(function (e) {
        var tr = document.createElement('tr');
        var pk = String(e.partToken || '').toUpperCase();
        var mInfo = mergedPnMap[pk];
        if (mInfo) tr.classList.add('is-bom-row-merged');

        tr.appendChild(el('td', null, e.refDes !== '—' ? (e.refDes + ' (L' + e.lineNumber + ')') : ('Line ' + e.lineNumber)));
        var rawTd = document.createElement('td');
        rawTd.appendChild(el('code', null, e.partToken));
        tr.appendChild(rawTd);
        tr.appendChild(el('td', null, e.format + ' (' + e.confidence + ')'));
        tr.appendChild(el('td', null, e.caseId || '—'));
        tr.appendChild(el('td', null, e.pf ? formatPf(e.pf) : '—'));
        tr.appendChild(el('td', null, e.voltage != null ? (e.voltage + 'V') : '—'));
        tr.appendChild(el('td', null, e.dielectric || '—'));
        tr.appendChild(el('td', null, String(e.qty)));
        var stTd = document.createElement('td');
        if (mInfo) {
          stTd.appendChild(el('span', 'capm-op-badge is-pass', 'Merged → ' + mInfo.targetPin));
        } else if (e.qplVerified) {
          stTd.appendChild(el('span', 'capm-op-badge is-pass', 'QPL ' + e.qplSpecs.join('/')));
        } else if (e.confidence === 'wildcard') {
          stTd.appendChild(el('span', 'capm-op-badge is-marginal', 'Wildcard Match'));
        } else if (e.confidence === 'unparsed') {
          stTd.appendChild(el('span', 'capm-op-badge is-fail', 'Unparsed'));
        } else {
          stTd.appendChild(el('span', 'capm-op-badge is-marginal', 'Commercial / Infer'));
        }
        tr.appendChild(stTd);
        tblBody.appendChild(tr);
      });
    }

    function bindBomDomEvents() {
      var bomInput = document.getElementById('capmBomInput');
      var bomPattern = document.getElementById('capmBomPattern');
      var handoffStatus = document.getElementById('capmBomHandoffStatus');
      function wireCapBomHandoff(btnId, target, label) {
        var btn = document.getElementById(btnId);
        if (!btn) return;
        btn.addEventListener('click', function () {
          var h = typeof window !== 'undefined' ? window.MilSpecBomHandoff : null;
          var txt = bomInput ? bomInput.value.trim() : '';
          if (!h || !txt) {
            if (handoffStatus) handoffStatus.textContent = txt ? 'Handoff helper unavailable.' : 'Enter or load a BOM first.';
            return;
          }
          h.sendTo(target, txt, 'cap-bom', 'cap-bom.csv');
          if (handoffStatus) handoffStatus.textContent = 'Sent BOM → ' + label;
        });
      }
      wireCapBomHandoff('capmBomSendPedigreeBtn', 'pedigree', 'Pedigree Audit');
      wireCapBomHandoff('capmBomSendValidatorBtn', 'validator', 'BOM Validator');
      wireCapBomHandoff('capmBomSendEcadBtn', 'ecad', 'ECAD Studio');
      var loadActiveBtn = document.getElementById('capmBomLoadActiveBtn');
      if (loadActiveBtn) {
        loadActiveBtn.addEventListener('click', function () {
          var h = typeof window !== 'undefined' ? window.MilSpecBomHandoff : null;
          var rec = h && h.load ? h.load() : null;
          if (!rec || !rec.text) {
            if (handoffStatus) handoffStatus.textContent = 'No Active Project BOM saved yet.';
            return;
          }
          if (bomInput) bomInput.value = rec.text;
          applyBomTextAndRun(rec.text, bomPattern ? bomPattern.value : '');
          if (handoffStatus) handoffStatus.textContent = 'Loaded Active BOM (' + (rec.source || 'project') + ').';
        });
      }
      function runBomAnalysisFromDom() {
        var txt = bomInput ? bomInput.value : '';
        var pat = bomPattern ? bomPattern.value : '';
        uiState.bom.rawText = txt;
        uiState.bom.pattern = pat;
        uiState.bom.filterKey = '';
        uiState.bom.selectedCellKey = '';
        uiState.bom.appliedOppIds = {};
        uiState.bom.analysis = txt.trim() ? analyzeCapacitorBom(txt, { pattern: pat }) : null;
        renderBomAnalyzerSection();
      }
      var bomSampleBtn = document.getElementById('capmBomSampleBtn');
      if (bomSampleBtn) {
        bomSampleBtn.addEventListener('click', function () {
          if (bomInput) bomInput.value = SAMPLE_CAP_BOM;
          if (bomPattern) bomPattern.value = '';
          runBomAnalysisFromDom();
        });
      }
      var bomAnalyzeBtn = document.getElementById('capmBomAnalyzeBtn');
      if (bomAnalyzeBtn) {
        bomAnalyzeBtn.addEventListener('click', runBomAnalysisFromDom);
      }
      if (bomPattern) {
        bomPattern.addEventListener('input', function () {
          if (bomInput && bomInput.value.trim()) runBomAnalysisFromDom();
        });
      }
      var bomFileBtn = document.getElementById('capmBomFileBtn');
      var bomFileInput = document.getElementById('capmBomFileInput');
      if (bomFileBtn && bomFileInput) {
        bomFileBtn.addEventListener('click', function () { bomFileInput.click(); });
        bomFileInput.addEventListener('change', function () {
          var file = bomFileInput.files && bomFileInput.files[0];
          if (!file || typeof FileReader === 'undefined') return;
          var reader = new FileReader();
          reader.onload = function () {
            if (bomInput) bomInput.value = String(reader.result || '');
            runBomAnalysisFromDom();
          };
          reader.readAsText(file);
        });
      }
      var bomExportCsvBtn = document.getElementById('capmBomExportCsvBtn');
      if (bomExportCsvBtn) {
        bomExportCsvBtn.addEventListener('click', function () {
          if (!uiState.bom.analysis) return;
          var csv = exportBomConsolidationCsv(uiState.bom.analysis, uiState.bom.appliedOppIds);
          downloadAsset(csv, 'text/csv;charset=utf-8;', 'capacitor-bom-consolidation.csv', bomExportCsvBtn, '✓ Exported CSV');
        });
      }
      var bomExportPdfBtn = document.getElementById('capmBomExportPdfBtn');
      if (bomExportPdfBtn) {
        bomExportPdfBtn.addEventListener('click', function () {
          if (!uiState.bom.analysis) return;
          var bytes = buildBomConsolidationPdfBytes(uiState.bom.analysis, uiState.bom.appliedOppIds);
          downloadAsset(bytes, 'application/pdf', 'capacitor-bom-consolidation-report.pdf', bomExportPdfBtn, '✓ Exported PDF');
        });
      }
      var bomClearBtn = document.getElementById('capmBomClearBtn');
      if (bomClearBtn) {
        bomClearBtn.addEventListener('click', function () {
          if (bomInput) bomInput.value = '';
          if (bomPattern) bomPattern.value = '';
          uiState.bom = {
            rawText: '',
            pattern: '',
            analysis: null,
            filterKey: '',
            selectedCellKey: '',
            viewMode: uiState.bom.viewMode || 'both',
            onlyRedundant: false,
            appliedOppIds: {}
          };
          renderBomAnalyzerSection();
        });
      }
    }

    return {
      applyBomTextAndRun: applyBomTextAndRun,
      renderBomAnalyzerSection: renderBomAnalyzerSection,
      bindBomDomEvents: bindBomDomEvents
    };
  }

  var api = {
    getBomVoltClass: getBomVoltClass,
    bomVoltageBandClass: getBomVoltClass,
    createBomUiController: createBomUiController
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.CapBomUi = api;
})(typeof window !== 'undefined' ? window : globalThis);
