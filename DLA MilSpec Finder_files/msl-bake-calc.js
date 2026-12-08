/*
 * DLA MilSpec Finder — MSL Dry-Pack, Floor-Life & Bake Calculator (J-STD-020E / J-STD-033D)
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.MslBakeCalc = api;
  }
}(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  var MSL_LEVELS = {
    '1':  { id: '1',  label: 'MSL 1 (Unlimited @ ≤30 °C / 85% RH)', baseHr: Infinity },
    '2':  { id: '2',  label: 'MSL 2 (1 Year / 8,760 hr @ ≤30 °C / 60% RH)', baseHr: 8760 },
    '2a': { id: '2a', label: 'MSL 2A (4 Weeks / 672 hr @ ≤30 °C / 60% RH)', baseHr: 672 },
    '3':  { id: '3',  label: 'MSL 3 (168 hr / 7 Days @ ≤30 °C / 60% RH)', baseHr: 168 },
    '4':  { id: '4',  label: 'MSL 4 (72 hr / 3 Days @ ≤30 °C / 60% RH)', baseHr: 72 },
    '5':  { id: '5',  label: 'MSL 5 (48 hr / 2 Days @ ≤30 °C / 60% RH)', baseHr: 48 },
    '5a': { id: '5a', label: 'MSL 5A (24 hr / 1 Day @ ≤30 °C / 60% RH)', baseHr: 24 },
    '6':  { id: '6',  label: 'MSL 6 (0 hr — Mandatory Bake Before Use)', baseHr: 0 }
  };

  // J-STD-033D Table 7-1 representative ambient floor-life derating factors (vs. 30 °C / 60% RH baseline)
  var AMBIENT_FACTORS = {
    '20': { '40': 3.0, '50': 2.5, '60': 1.9, '70': 1.3, '80': 0.85 },
    '25': { '40': 2.3, '50': 1.8, '60': 1.4, '70': 0.95, '80': 0.60 },
    '30': { '40': 1.6, '50': 1.3, '60': 1.0, '70': 0.60, '80': 0.35 },
    '35': { '40': 1.1, '50': 0.9, '60': 0.65, '70': 0.40, '80': 0.25 }
  };

  // J-STD-033D Table 4-1 Bake Times (hours) by MSL -> Thickness -> Carrier Temp
  // Thickness keys: thin (<=1.4 mm), mid (1.4-2.0 mm), thick (2.0-4.5 mm)
  var BAKE_TABLE = {
    '2':  { thin: { '125': 5,  '90': 25, '40': 120 }, mid: { '125': 18, '90': 67, '40': 288 }, thick: { '125': 48, '90': 168, '40': 696 } },
    '2a': { thin: { '125': 7,  '90': 29, '40': 144 }, mid: { '125': 23, '90': 82, '40': 360 }, thick: { '125': 48, '90': 168, '40': 696 } },
    '3':  { thin: { '125': 9,  '90': 33, '40': 168 }, mid: { '125': 19, '90': 67, '40': 288 }, thick: { '125': 48, '90': 168, '40': 696 } },
    '4':  { thin: { '125': 11, '90': 41, '40': 192 }, mid: { '125': 25, '90': 89, '40': 384 }, thick: { '125': 67, '90': 240, '40': 1008 } },
    '5':  { thin: { '125': 12, '90': 46, '40': 216 }, mid: { '125': 31, '90': 110, '40': 480 }, thick: { '125': 79, '90': 288, '40': 1152 } },
    '5a': { thin: { '125': 15, '90': 57, '40': 264 }, mid: { '125': 38, '90': 134, '40': 576 }, thick: { '125': 96, '90': 336, '40': 1392 } }
  };

  function getNearestAmbientFactor(mslId, tempC, rhPct) {
    if (mslId === '1' || mslId === '6') return 1.0;
    var tKeys = [20, 25, 30, 35];
    var rKeys = [40, 50, 60, 70, 80];
    var bestT = tKeys.reduce(function (prev, cur) {
      return Math.abs(cur - tempC) < Math.abs(prev - tempC) ? cur : prev;
    }, 30);
    var bestR = rKeys.reduce(function (prev, cur) {
      return Math.abs(cur - rhPct) < Math.abs(prev - rhPct) ? cur : prev;
    }, 60);
    var row = AMBIENT_FACTORS[String(bestT)] || AMBIENT_FACTORS['30'];
    var factor = row[String(bestR)] || 1.0;
    if (mslId === '2' || mslId === '2a') {
      // MSL 2/2a are less sensitive than 3-5a; clamp extreme stretching
      return Math.min(2.0, factor);
    }
    return factor;
  }

  function computeMslStatus(req) {
    var r = req || {};
    var mslId = MSL_LEVELS[String(r.msl || '3').toLowerCase()] ? String(r.msl || '3').toLowerCase() : '3';
    var mslMeta = MSL_LEVELS[mslId];
    var thickness = (r.thickness === 'thin' || r.thickness === 'thick') ? r.thickness : 'mid';
    var tempC = Number.isFinite(Number(r.ambientTempC)) ? Number(r.ambientTempC) : 25;
    var rhPct = Number.isFinite(Number(r.ambientRhPct)) ? Number(r.ambientRhPct) : 50;
    var exposureHr = Math.max(0, Number(r.exposureHr) || 0);
    var carrierType = (r.carrierType === 'reel' || r.carrierType === 'lowtemp') ? r.carrierType : 'tray';
    var hicStatus = r.hicStatus === 'pink' ? 'pink' : 'blue';
    var priorAirBakeHr = Math.max(0, Number(r.priorAirBakeHr) || 0);

    var ambientFactor = getNearestAmbientFactor(mslId, tempC, rhPct);
    var baseFloorHr = mslMeta.baseHr;
    var effectiveFloorHr = baseFloorHr === Infinity ? Infinity : Math.round(baseFloorHr * ambientFactor * 10) / 10;
    var remainingHr = effectiveFloorHr === Infinity ? Infinity : Math.round((effectiveFloorHr - exposureHr) * 10) / 10;
    var consumedPct = effectiveFloorHr === Infinity
      ? 0
      : effectiveFloorHr === 0
        ? 100
        : Math.min(200, Math.round((exposureHr / effectiveFloorHr) * 1000) / 10);

    var bakeRow = (BAKE_TABLE[mslId] && BAKE_TABLE[mslId][thickness]) || { '125': 19, '90': 67, '40': 288 };
    var bakeTempKey = carrierType === 'reel' ? '40' : (carrierType === 'lowtemp' ? '90' : '125');
    var bakeTempLabel = bakeTempKey === '40'
      ? '40 °C / ≤5% RH (Tape & Reel Safe)'
      : bakeTempKey === '90'
        ? '90 °C / ≤5% RH (Low-Temp Tray)'
        : '125 °C (High-Temp Tray/Tube)';
    var bakeHours = mslId === '1' ? 0 : (mslId === '6' ? 24 : bakeRow[bakeTempKey]);
    var bakeDays = Math.round((bakeHours / 24) * 10) / 10;

    var status = 'SAFE';
    var popcorningRisk = 'LOW';
    var verdictText = '';

    if (mslId === '1') {
      status = 'SAFE';
      popcorningRisk = 'LOW';
      verdictText = 'MSL 1 is unlimited at ≤30 °C / 85% RH — no bake required unless visible moisture/contamination exists.';
    } else if (mslId === '6') {
      status = 'BAKE_REQUIRED';
      popcorningRisk = 'CRITICAL';
      verdictText = 'MSL 6 requires mandatory bake per package label before reflow regardless of exposure time.';
    } else if (hicStatus === 'pink') {
      status = 'HIC_BREACH';
      popcorningRisk = 'CRITICAL';
      verdictText = 'HIC 10% spot is PINK inside dry-pack! Moisture barrier bag is compromised — bake mandatory before SMT reflow.';
    } else if (remainingHr <= 0) {
      status = 'EXPIRED';
      popcorningRisk = 'HIGH';
      verdictText = 'Floor life EXPIRED by ' + Math.abs(remainingHr).toFixed(1) + ' hr! Reflowing now risks steam-driven popcorning/delamination. Bake ' + bakeHours + ' hr @ ' + bakeTempLabel + '.';
    } else if (consumedPct >= 75) {
      status = 'CAUTION';
      popcorningRisk = 'MODERATE';
      verdictText = 'CAUTION: ' + consumedPct.toFixed(0) + '% of floor life consumed (' + remainingHr.toFixed(1) + ' hr left). Complete reflow soon or store in <5% RH dry cabinet to pause/reset clock.';
    } else {
      status = 'SAFE';
      popcorningRisk = 'LOW';
      verdictText = 'SAFE for reflow: ' + remainingHr.toFixed(1) + ' hr remaining (' + consumedPct.toFixed(0) + '% consumed at ' + tempC + ' °C / ' + rhPct + '% RH).';
    }

    var projected125Hr = priorAirBakeHr + (bakeTempKey === '125' ? bakeHours : 0);
    var oxidationWarning = projected125Hr > 96
      ? ('Cumulative 125 °C air bake reaches ' + projected125Hr + ' hr (>96 hr J-STD-033 §4.2.7 limit) — risk of Cu-Sn IMC growth & lead oxidation! Run J-STD-002 solderability test or use N₂ / 40 °C <5% RH bake.')
      : '';

    var dryCabinetResetNote = mslId === '1'
      ? 'Not required for MSL 1.'
      : 'Storing in a ≤5% RH dry cabinet for ≥5× the exposed time (for ≤36 hr exposure on MSL 2a–4) resets the floor-life clock without thermal oxidation.';

    return {
      mslId: mslId,
      mslLabel: mslMeta.label,
      thickness: thickness,
      baseFloorHr: baseFloorHr,
      ambientFactor: ambientFactor,
      effectiveFloorHr: effectiveFloorHr,
      exposureHr: exposureHr,
      remainingHr: remainingHr,
      consumedPct: consumedPct,
      status: status,
      popcorningRisk: popcorningRisk,
      verdictText: verdictText,
      bakeTempKey: bakeTempKey,
      bakeTempLabel: bakeTempLabel,
      bakeHours: bakeHours,
      bakeDays: bakeDays,
      bakeScheduleAll: {
        t125: mslId === '1' ? 0 : (mslId === '6' ? 24 : bakeRow['125']),
        t90: mslId === '1' ? 0 : (mslId === '6' ? 72 : bakeRow['90']),
        t40: mslId === '1' ? 0 : (mslId === '6' ? 288 : bakeRow['40'])
      },
      oxidationWarning: oxidationWarning,
      dryCabinetResetNote: dryCabinetResetNote
    };
  }

  function buildMslTravelerMarkdown(req, res) {
    var r = req || {};
    var out = res || computeMslStatus(r);
    return [
      '# J-STD-020 / J-STD-033 MSL Floor-Life & Bake Traveler',
      '',
      '- **MSL Rating:** ' + out.mslLabel,
      '- **Package Thickness Tier:** ' + out.thickness,
      '- **Factory Ambient:** ' + (r.ambientTempC || 25) + ' °C / ' + (r.ambientRhPct || 50) + '% RH (Derating Factor ' + out.ambientFactor + '×)',
      '- **HIC Status:** ' + (r.hicStatus === 'pink' ? 'PINK (Compromised)' : 'BLUE (Dry)'),
      '- **Effective Floor Life:** ' + (out.effectiveFloorHr === Infinity ? 'Unlimited' : out.effectiveFloorHr + ' hr'),
      '- **Exposed / Remaining:** ' + out.exposureHr + ' hr exposed · ' + (out.remainingHr === Infinity ? 'Unlimited' : out.remainingHr + ' hr remaining') + ' (' + out.consumedPct + '%)',
      '- **Verdict:** **' + out.status + '** (Popcorning Risk: ' + out.popcorningRisk + ')',
      '- **Recommended Bake:** ' + out.bakeHours + ' hr (' + out.bakeDays + ' days) @ ' + out.bakeTempLabel,
      out.oxidationWarning ? ('- **Oxidation Alert:** ' + out.oxidationWarning) : '- **Oxidation Check:** Within ≤96 hr 125 °C air-bake ceiling.'
    ].join('\n');
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function mountMslBakeCalculator(container) {
    if (!container || typeof document === 'undefined') return null;
    if (container.dataset && container.dataset.mslMounted === '1') return null;
    if (container.dataset) container.dataset.mslMounted = '1';
    container.replaceChildren();

    var state = {
      msl: '3',
      thickness: 'mid',
      ambientTempC: 25,
      ambientRhPct: 55,
      exposureHr: 48,
      carrierType: 'tray',
      hicStatus: 'blue',
      priorAirBakeHr: 0
    };

    var card = el('div', 'dpam-calc-card');
    var head = el('div', 'capm-finder-head-bar');
    var hText = el('div');
    hText.appendChild(el('h4', null, 'Interactive MSL Dry-Pack, Floor-Life & Bake Calculator (J-STD-020E / J-STD-033D)'));
    hText.appendChild(el('span', null, 'Calculate ambient floor-life derating, popcorning risk, reel-safe 40 °C vs. 125 °C tray bake hours, and 96-hr lead-oxidation alerts.'));
    head.appendChild(hText);
    card.appendChild(head);

    var ctrlGrid = el('div', 'capm-finder-controls');

    function addSelect(id, label, options, key) {
      var lbl = el('label', 'precap-field');
      lbl.appendChild(el('span', null, label));
      var sel = document.createElement('select');
      sel.id = id;
      options.forEach(function (o) {
        var op = document.createElement('option');
        op.value = o.v;
        op.textContent = o.t;
        if (String(state[key]) === String(o.v)) op.selected = true;
        sel.appendChild(op);
      });
      sel.addEventListener('change', function () {
        state[key] = sel.value;
        update();
      });
      lbl.appendChild(sel);
      ctrlGrid.appendChild(lbl);
    }

    function addNumber(id, label, key, minVal, maxVal, stepVal) {
      var lbl = el('label', 'precap-field');
      lbl.appendChild(el('span', null, label));
      var inp = document.createElement('input');
      inp.id = id;
      inp.type = 'number';
      if (minVal !== undefined) inp.min = String(minVal);
      if (maxVal !== undefined) inp.max = String(maxVal);
      inp.step = String(stepVal || 1);
      inp.value = String(state[key]);
      inp.addEventListener('input', function () {
        var v = parseFloat(inp.value);
        if (Number.isFinite(v)) {
          state[key] = v;
          update();
        }
      });
      lbl.appendChild(inp);
      ctrlGrid.appendChild(lbl);
    }

    addSelect('mslLevelSelect', 'MSL Rating (J-STD-020)', [
      { v: '1', t: 'MSL 1 (Unlimited)' },
      { v: '2', t: 'MSL 2 (1 Year)' },
      { v: '2a', t: 'MSL 2A (4 Weeks)' },
      { v: '3', t: 'MSL 3 (168 hr)' },
      { v: '4', t: 'MSL 4 (72 hr)' },
      { v: '5', t: 'MSL 5 (48 hr)' },
      { v: '5a', t: 'MSL 5A (24 hr)' },
      { v: '6', t: 'MSL 6 (Bake Before Use)' }
    ], 'msl');

    addSelect('mslThickSelect', 'Package Thickness', [
      { v: 'thin', t: '≤ 1.4 mm (Thin QFN/TSSOP)' },
      { v: 'mid', t: '1.4 – 2.0 mm (Standard)' },
      { v: 'thick', t: '2.0 – 4.5 mm (Thick BGA/QFP)' }
    ], 'thickness');

    addSelect('mslCarrierSelect', 'Bake Carrier / Temp', [
      { v: 'tray', t: '125 °C High-Temp Tray/Tube' },
      { v: 'lowtemp', t: '90 °C / ≤5% RH Low-Temp Tray' },
      { v: 'reel', t: '40 °C / ≤5% RH (Tape & Reel)' }
    ], 'carrierType');

    addSelect('mslHicSelect', 'Dry-Pack HIC 10% Spot', [
      { v: 'blue', t: 'Blue (Dry Barrier Intact)' },
      { v: 'pink', t: 'Pink (Moisture Breach!)' }
    ], 'hicStatus');

    addNumber('mslTempInput', 'Floor Temp (°C)', 'ambientTempC', 15, 40, 1);
    addNumber('mslRhInput', 'Floor RH (%)', 'ambientRhPct', 20, 90, 5);
    addNumber('mslExpInput', 'Out-of-Bag Exposure (hr)', 'exposureHr', 0, 10000, 1);
    addNumber('mslPriorBakeInput', 'Prior 125 °C Air Bake (hr)', 'priorAirBakeHr', 0, 200, 1);

    card.appendChild(ctrlGrid);

    var kpiStrip = el('div', 'mlcc-kpi-strip');
    var verdictBox = el('div', 'dpam-rationale-box');
    var oxBox = el('div', 'dpam-rationale-box is-fail');
    var svgWrap = el('div', 'dpam-visual-card');
    var schedBox = el('div', 'dpam-rationale-box');
    var copyBtn = el('button', 'export-button', 'Copy Bake Traveler (Markdown)');
    copyBtn.id = 'mslCopyTravelerBtn';
    copyBtn.type = 'button';
    copyBtn.style.marginTop = '10px';
    copyBtn.addEventListener('click', function () {
      var res = computeMslStatus(state);
      var md = buildMslTravelerMarkdown(state, res);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(md);
      }
      copyBtn.textContent = 'Copied!';
      window.setTimeout(function () { copyBtn.textContent = 'Copy Bake Traveler (Markdown)'; }, 1400);
    });

    card.appendChild(kpiStrip);
    card.appendChild(verdictBox);
    card.appendChild(oxBox);
    card.appendChild(svgWrap);
    card.appendChild(schedBox);
    card.appendChild(copyBtn);
    container.appendChild(card);

    function renderSvg(res) {
      svgWrap.replaceChildren();
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 640 120');
      svg.setAttribute('class', 'dpam-step-svg');

      var bg = document.createElementNS(SVG_NS, 'rect');
      bg.setAttribute('x', '0');
      bg.setAttribute('y', '0');
      bg.setAttribute('width', '640');
      bg.setAttribute('height', '120');
      bg.setAttribute('rx', '6');
      bg.setAttribute('fill', '#0f172a');
      svg.appendChild(bg);

      var title = document.createElementNS(SVG_NS, 'text');
      title.setAttribute('x', '16');
      title.setAttribute('y', '24');
      title.setAttribute('font-size', '12');
      title.setAttribute('font-weight', '700');
      title.setAttribute('fill', '#e2e8f0');
      title.textContent = 'Floor-Life Consumption Gauge (' + res.mslLabel.split('(')[0].trim() + ' · ' + res.ambientFactor + '× Ambient Factor)';
      svg.appendChild(title);

      var track = document.createElementNS(SVG_NS, 'rect');
      track.setAttribute('x', '16');
      track.setAttribute('y', '42');
      track.setAttribute('width', '608');
      track.setAttribute('height', '26');
      track.setAttribute('rx', '6');
      track.setAttribute('fill', '#1e293b');
      svg.appendChild(track);

      var pct = Math.min(100, Math.max(0, res.consumedPct));
      var fillW = Math.max(4, (pct / 100) * 608);
      var barColor = res.status === 'SAFE' ? '#10b981' : (res.status === 'CAUTION' ? '#f59e0b' : '#ef4444');
      var fill = document.createElementNS(SVG_NS, 'rect');
      fill.setAttribute('x', '16');
      fill.setAttribute('y', '42');
      fill.setAttribute('width', fillW.toFixed(1));
      fill.setAttribute('height', '26');
      fill.setAttribute('rx', '6');
      fill.setAttribute('fill', barColor);
      svg.appendChild(fill);

      var foot = document.createElementNS(SVG_NS, 'text');
      foot.setAttribute('x', '16');
      foot.setAttribute('y', '94');
      foot.setAttribute('font-size', '11');
      foot.setAttribute('font-weight', '600');
      foot.setAttribute('fill', '#cbd5e1');
      foot.textContent = 'Consumed: ' + res.consumedPct + '%  |  Popcorning Risk: ' + res.popcorningRisk + '  |  125 °C Bake: ' + res.bakeScheduleAll.t125 + ' hr  |  40 °C Reel Bake: ' + res.bakeScheduleAll.t40 + ' hr';
      svg.appendChild(foot);

      svgWrap.appendChild(svg);
    }

    function update() {
      var res = computeMslStatus(state);
      saveMslSnapshot(state, res);
      kpiStrip.replaceChildren();
      [
        { k: 'Effective Floor Life', v: res.effectiveFloorHr === Infinity ? 'Unlimited' : (res.effectiveFloorHr + ' hr'), cls: '' },
        { k: 'Remaining Floor Life', v: res.remainingHr === Infinity ? 'Unlimited' : (res.remainingHr + ' hr'), cls: res.status === 'SAFE' ? 'is-pass' : (res.status === 'CAUTION' ? '' : 'is-fail') },
        { k: 'Recommended Bake', v: res.bakeHours + ' hr (' + res.bakeDays + ' d)', cls: '' },
        { k: 'Status / Risk', v: res.status + ' (' + res.popcorningRisk + ')', cls: res.status === 'SAFE' ? 'is-pass' : 'is-fail' }
      ].forEach(function (c) {
        var box = el('div', 'mlcc-kpi');
        box.appendChild(el('span', null, c.k));
        var st = el('strong', c.cls, c.v);
        box.appendChild(st);
        kpiStrip.appendChild(box);
      });

      verdictBox.className = 'dpam-rationale-box ' + (res.status === 'SAFE' ? 'is-pass' : (res.status === 'CAUTION' ? 'is-marginal' : 'is-fail'));
      verdictBox.textContent = '';
      verdictBox.appendChild(el('strong', null, res.status + ': '));
      verdictBox.appendChild(document.createTextNode(res.verdictText));

      if (res.oxidationWarning) {
        oxBox.hidden = false;
        oxBox.textContent = '';
        oxBox.appendChild(el('strong', null, 'Lead Oxidation / IMC Alert: '));
        oxBox.appendChild(document.createTextNode(res.oxidationWarning));
      } else {
        oxBox.hidden = true;
      }

      schedBox.textContent = '';
      schedBox.appendChild(el('strong', null, 'J-STD-033 Bake Options: '));
      schedBox.appendChild(document.createTextNode('125 °C Tray = ' + res.bakeScheduleAll.t125 + ' hr · 90 °C/<5% RH = ' + res.bakeScheduleAll.t90 + ' hr · 40 °C/<5% RH Reel = ' + res.bakeScheduleAll.t40 + ' hr. ' + res.dryCabinetResetNote));

      renderSvg(res);
    }

    update();
    return { update: update };
  }

  var MSL_SNAPSHOT_KEY = 'dla_msl_bake_snapshot_v1';
  var latestMslSnapshot = null;

  function saveMslSnapshot(st, res) {
    var snap = {
      hasData: true,
      msl: st.msl || '3',
      thickness: st.thickness || 'mid',
      carrierType: st.carrierType || 'tray',
      hicStatus: st.hicStatus || 'blue',
      exposureHr: st.exposureHr,
      effectiveFloorHr: res.effectiveFloorHr === Infinity ? 'Unlimited' : res.effectiveFloorHr,
      remainingHr: res.remainingHr === Infinity ? 'Unlimited' : res.remainingHr,
      bakeHours: res.bakeHours,
      status: res.status,
      popcorningRisk: res.popcorningRisk,
      bakeScheduleAll: res.bakeScheduleAll,
      updatedAt: new Date().toISOString()
    };
    latestMslSnapshot = snap;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(MSL_SNAPSHOT_KEY, JSON.stringify(snap));
      } catch (e) { /* quota ignore */ }
    }
    return snap;
  }

  function getDossierSnapshot() {
    if (latestMslSnapshot) return latestMslSnapshot;
    if (typeof localStorage !== 'undefined') {
      try {
        var raw = localStorage.getItem(MSL_SNAPSHOT_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && parsed.hasData) return parsed;
        }
      } catch (e) { /* ignore */ }
    }
    return { hasData: false };
  }

  return {
    MSL_LEVELS: MSL_LEVELS,
    AMBIENT_FACTORS: AMBIENT_FACTORS,
    BAKE_TABLE: BAKE_TABLE,
    computeMslStatus: computeMslStatus,
    buildMslTravelerMarkdown: buildMslTravelerMarkdown,
    getDossierSnapshot: getDossierSnapshot,
    mountMslBakeCalculator: mountMslBakeCalculator
  };
}));
