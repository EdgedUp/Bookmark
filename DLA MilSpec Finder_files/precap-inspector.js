(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PrecapInspector = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  var DataMod = (typeof module === 'object' && module.exports)
    ? require('./precap-inspector-data.js')
    : (typeof window !== 'undefined' && window.PrecapInspectorData ? window.PrecapInspectorData : (typeof self !== 'undefined' && self.PrecapInspectorData ? self.PrecapInspectorData : {}));
  var PRECAP_PROFILES = DataMod.PRECAP_PROFILES || [];
  var PRECAP_STAGES = DataMod.PRECAP_STAGES || [];
  var PRECAP_CRITERIA = DataMod.PRECAP_CRITERIA || [];

  function createSvgEl(tag, attrs, textContent) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        el.setAttribute(k, String(attrs[k]));
      });
    }
    if (textContent !== undefined && textContent !== null) {
      el.textContent = String(textContent);
    }
    return el;
  }

  function addText(parent, x, y, text, attrs) {
    var base = Object.assign({
      x: x,
      y: y,
      'font-family': 'system-ui, -apple-system, sans-serif',
      'font-size': '9',
      fill: '#cbd5e1'
    }, attrs || {});
    var el = createSvgEl('text', base, text);
    parent.appendChild(el);
    return el;
  }

  function drawSceneForState(g, diagram, state) {
    // state: 'accept' | 'marginal' | 'fail'
    var isA = state === 'accept';
    var isM = state === 'marginal';
    var isF = state === 'fail';
    var stateColor = isA ? '#22c55e' : (isM ? '#f59e0b' : '#ef4444');

    if (diagram === 'esd_setup') {
      // Grounded mat + wrist strap + ionizer
      g.appendChild(createSvgEl('rect', { x: 18, y: 42, width: 144, height: 64, rx: 4, fill: '#1e293b', stroke: '#475569' }));
      g.appendChild(createSvgEl('rect', { x: 35, y: 54, width: 58, height: 38, rx: 3, fill: '#334155', stroke: '#64748b' }));
      addText(g, 64, 76, 'MAT', { 'text-anchor': 'middle', fill: '#94a3b8', 'font-weight': '700' });
      // Ground wire
      g.appendChild(createSvgEl('path', { d: 'M93 73 L118 73 L118 92', fill: 'none', stroke: isF ? '#ef4444' : '#22c55e', 'stroke-width': 2.2, 'stroke-dasharray': isF ? '3,3' : 'none' }));
      g.appendChild(createSvgEl('circle', { cx: 118, cy: 96, r: 5, fill: stateColor }));
      addText(g, 136, 62, isA ? '<35MΩ' : (isM ? '±42V' : 'OPEN'), { 'text-anchor': 'middle', fill: stateColor, 'font-weight': '700' });
      addText(g, 136, 75, isA ? 'ION OK' : (isM ? 'DRIFT' : 'NO GND'), { 'text-anchor': 'middle', fill: '#94a3b8', 'font-size': '8' });
      return;
    }

    if (diagram === 'microscope_reticle') {
      g.appendChild(createSvgEl('circle', { cx: 90, cy: 65, r: 44, fill: '#0f172a', stroke: '#64748b', 'stroke-width': 1.5 }));
      // Crosshair reticle
      g.appendChild(createSvgEl('line', { x1: 52, y1: 65, x2: 128, y2: 65, stroke: isF ? '#475569' : '#38bdf8', 'stroke-width': 1 }));
      g.appendChild(createSvgEl('line', { x1: 90, y1: 27, x2: 90, y2: 103, stroke: isF ? '#475569' : '#38bdf8', 'stroke-width': 1 }));
      for (var t = 60; t <= 120; t += 10) {
        g.appendChild(createSvgEl('line', { x1: t, y1: 61, x2: t, y2: 69, stroke: '#38bdf8', 'stroke-width': 1 }));
      }
      if (isM) {
        g.appendChild(createSvgEl('circle', { cx: 102, cy: 52, r: 10, fill: 'rgba(245,158,11,0.28)' }));
        addText(g, 90, 95, 'DUST / HAZE', { 'text-anchor': 'middle', fill: '#f59e0b', 'font-size': '8' });
      } else if (isF) {
        addText(g, 90, 56, '50X ONLY', { 'text-anchor': 'middle', fill: '#ef4444', 'font-weight': '700' });
        addText(g, 90, 82, 'UNCALIBRATED', { 'text-anchor': 'middle', fill: '#ef4444', 'font-size': '8' });
      } else {
        addText(g, 90, 95, '200X · 0.1 mil', { 'text-anchor': 'middle', fill: '#22c55e', 'font-size': '8', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'pin1_orientation') {
      g.appendChild(createSvgEl('rect', { x: 40, y: 28, width: 100, height: 74, rx: 4, fill: '#1e293b', stroke: '#64748b' }));
      g.appendChild(createSvgEl('circle', { cx: 50, cy: 38, r: 4, fill: '#facc15' }));
      addText(g, 58, 41, 'PIN 1', { fill: '#facc15', 'font-size': '8', 'font-weight': '700' });
      g.appendChild(createSvgEl('rect', { x: 64, y: 42, width: 52, height: 46, fill: '#334155', stroke: '#94a3b8' }));
      var fidX = isF ? 108 : 72;
      var fidY = isF ? 80 : 50;
      g.appendChild(createSvgEl('circle', { cx: fidX, cy: fidY, r: 3.5, fill: stateColor }));
      addText(g, 90, 68, isA ? 'REV B' : (isM ? 'FAINT' : '180° ROT'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      return;
    }

    if (diagram === 'met_scratch' || diagram === 'met_lifting') {
      // Trace running horizontally
      g.appendChild(createSvgEl('rect', { x: 16, y: 24, width: 148, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 24, y: 46, width: 132, height: 34, fill: '#cbd5e1', stroke: '#94a3b8' }));
      if (diagram === 'met_scratch') {
        var cutH = isA ? 5 : (isM ? 8 : 18);
        g.appendChild(createSvgEl('path', { d: 'M82 46 L94 46 L90 ' + (46 + cutH) + ' L84 ' + (46 + cutH) + ' Z', fill: isF ? '#0f172a' : '#64748b' }));
        addText(g, 90, 96, isA ? '<15% WIDTH' : (isM ? '~24% WIDTH' : '>25% / SiO2'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        if (!isA) {
          g.appendChild(createSvgEl('path', { d: 'M70 46 Q90 ' + (isM ? 43 : 30) + ' 110 46', fill: isF ? '#f8fafc' : '#94a3b8', stroke: stateColor, 'stroke-width': 1.5 }));
        }
        addText(g, 90, 96, isA ? 'FLAT ADHERENT' : (isM ? '<10% EDGE' : 'LIFTED FLAP'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'met_bridging' || diagram === 'step_coverage') {
      g.appendChild(createSvgEl('rect', { x: 16, y: 24, width: 148, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 24, y: 36, width: 132, height: 18, fill: '#cbd5e1' }));
      g.appendChild(createSvgEl('rect', { x: 24, y: 74, width: 132, height: 18, fill: '#cbd5e1' }));
      if (diagram === 'met_bridging') {
        if (isM) {
          g.appendChild(createSvgEl('path', { d: 'M82 54 L94 54 L88 63 Z', fill: '#cbd5e1', stroke: '#f59e0b', 'stroke-width': 1 }));
        } else if (isF) {
          g.appendChild(createSvgEl('rect', { x: 82, y: 54, width: 12, height: 20, fill: '#cbd5e1', stroke: '#ef4444', 'stroke-width': 1.2 }));
        }
        addText(g, 90, 102, isA ? '100% GAP' : (isM ? '~55% GAP' : 'SHORTED'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        // Step coverage contact window
        g.appendChild(createSvgEl('rect', { x: 74, y: 39, width: 32, height: 12, fill: '#334155', stroke: '#38bdf8' }));
        if (isF) {
          g.appendChild(createSvgEl('line', { x1: 74, y1: 36, x2: 74, y2: 54, stroke: '#ef4444', 'stroke-width': 2.5 }));
        }
        addText(g, 90, 102, isA ? 'FULL COVER' : (isM ? '>=50% VIA' : 'STEP CRACK'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'met_corrosion' || diagram === 'oxide_junction') {
      g.appendChild(createSvgEl('rect', { x: 16, y: 24, width: 148, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 30, y: 36, width: 120, height: 50, rx: 3, fill: diagram === 'met_corrosion' ? '#cbd5e1' : '#312e81', stroke: '#64748b' }));
      if (isM) {
        g.appendChild(createSvgEl('circle', { cx: 90, cy: 61, r: 10, fill: 'rgba(245,158,11,0.35)' }));
      } else if (isF) {
        g.appendChild(createSvgEl('circle', { cx: 80, cy: 56, r: 9, fill: '#0f172a', stroke: '#ef4444', 'stroke-width': 1.5 }));
        g.appendChild(createSvgEl('circle', { cx: 105, cy: 66, r: 7, fill: '#0f172a', stroke: '#ef4444', 'stroke-width': 1.5 }));
      }
      addText(g, 90, 101, isA ? 'CLEAN FILM' : (isM ? 'SLIGHT TINT' : (diagram === 'met_corrosion' ? 'CORROSION' : 'PINHOLE')), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      return;
    }

    if (diagram === 'passivation_crack' || diagram === 'pad_window') {
      g.appendChild(createSvgEl('rect', { x: 16, y: 24, width: 148, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 46, y: 36, width: 88, height: 52, fill: '#cbd5e1', stroke: '#94a3b8' }));
      if (diagram === 'passivation_crack') {
        g.appendChild(createSvgEl('rect', { x: 46, y: 36, width: 88, height: 52, fill: 'rgba(56,189,248,0.18)', stroke: '#38bdf8' }));
        if (isM) {
          g.appendChild(createSvgEl('path', { d: 'M24 32 L38 42', stroke: '#f59e0b', 'stroke-width': 1.5, fill: 'none' }));
        } else if (isF) {
          g.appendChild(createSvgEl('path', { d: 'M55 40 L85 62 L115 48 M85 62 L96 84', stroke: '#ef4444', 'stroke-width': 2, fill: 'none' }));
        }
        addText(g, 90, 101, isA ? 'INTACT SiN' : (isM ? 'FIELD ONLY' : 'CRAZED/VOID'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        var winX = isA ? 56 : (isM ? 62 : 76);
        g.appendChild(createSvgEl('rect', { x: winX, y: 44, width: 68, height: 36, fill: '#e2e8f0', stroke: stateColor, 'stroke-width': 1.8 }));
        addText(g, 90, 101, isA ? 'CENTERED' : (isM ? '<10% SHIFT' : '>25% SCUM'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'die_crack_chip' || diagram === 'scribe_sliver') {
      g.appendChild(createSvgEl('rect', { x: 26, y: 26, width: 128, height: 74, fill: '#334155', stroke: '#94a3b8', 'stroke-width': 1.5 }));
      g.appendChild(createSvgEl('rect', { x: 42, y: 38, width: 96, height: 50, fill: '#1e293b', stroke: '#38bdf8', 'stroke-dasharray': '3,2' }));
      if (diagram === 'die_crack_chip') {
        if (isM) {
          g.appendChild(createSvgEl('path', { d: 'M26 52 L34 58 L26 64 Z', fill: '#0f172a', stroke: '#f59e0b' }));
        } else if (isF) {
          g.appendChild(createSvgEl('path', { d: 'M26 48 L56 62 L68 72', stroke: '#ef4444', 'stroke-width': 2.2, fill: 'none' }));
        }
        addText(g, 90, 66, isA ? '>2 mil MARGIN' : (isM ? '1.2 mil CHIP' : 'ACTIVE CRACK'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        if (isF) {
          g.appendChild(createSvgEl('path', { d: 'M154 44 L168 48 L154 58 Z', fill: '#94a3b8', stroke: '#ef4444', 'stroke-width': 1.5 }));
        } else if (isM) {
          g.appendChild(createSvgEl('path', { d: 'M154 50 L158 53 L154 56 Z', fill: '#94a3b8', stroke: '#f59e0b' }));
        }
        addText(g, 90, 66, isA ? 'CLEAN SAW' : (isM ? '<0.3 mil BURR' : 'SLIVER BURR'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'thinfilm_resistor' || diagram === 'laser_trim' || diagram === 'mos_capacitor') {
      g.appendChild(createSvgEl('rect', { x: 16, y: 24, width: 148, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 34, y: 40, width: 112, height: 42, fill: '#0f766e', stroke: '#2dd4bf' }));
      if (diagram === 'laser_trim') {
        g.appendChild(createSvgEl('path', { d: 'M78 82 L78 58 L104 58', fill: 'none', stroke: '#0f172a', 'stroke-width': 5 }));
        if (isF) {
          g.appendChild(createSvgEl('path', { d: 'M104 58 L122 44', stroke: '#ef4444', 'stroke-width': 2 }));
        } else if (isM) {
          g.appendChild(createSvgEl('circle', { cx: 78, cy: 76, r: 2.5, fill: '#f59e0b' }));
        }
        addText(g, 90, 99, isA ? 'CLEAN KERF' : (isM ? 'SLAG @ ENTRY' : 'MICROCRACK'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        if (isM) {
          g.appendChild(createSvgEl('circle', { cx: 88, cy: 52, r: 4, fill: '#1e293b', stroke: '#f59e0b' }));
        } else if (isF) {
          g.appendChild(createSvgEl('circle', { cx: 88, cy: 58, r: 10, fill: '#1e293b', stroke: '#ef4444', 'stroke-width': 1.8 }));
        }
        addText(g, 90, 99, isA ? 'UNIFORM' : (isM ? '<20% VOID' : '>25% / PINHOLE'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'die_attach_fillet' || diagram === 'fillet_height' || diagram === 'epoxy_bleedout' || diagram === 'die_tilt') {
      if (diagram === 'fillet_height' || diagram === 'die_tilt') {
        // Side cross-section
        g.appendChild(createSvgEl('rect', { x: 20, y: 84, width: 140, height: 12, fill: '#475569' }));
        var rot = (diagram === 'die_tilt' && isF) ? 'rotate(-10 90 70)' : ((diagram === 'die_tilt' && isM) ? 'rotate(-3 90 70)' : '');
        g.appendChild(createSvgEl('rect', { x: 46, y: 50, width: 88, height: 30, fill: '#334155', stroke: '#94a3b8', transform: rot }));
        var climbY = (diagram === 'fillet_height' && isF) ? 48 : ((diagram === 'fillet_height' && isM) ? 58 : 68);
        g.appendChild(createSvgEl('path', { d: 'M32 84 Q42 ' + climbY + ' 46 ' + climbY + ' L46 84 Z', fill: stateColor }));
        g.appendChild(createSvgEl('path', { d: 'M148 84 Q138 ' + climbY + ' 134 ' + climbY + ' L134 84 Z', fill: stateColor }));
        addText(g, 90, 38, isA ? (diagram === 'die_tilt' ? '<2° FLAT' : '25-50% FILLET') : (isM ? (diagram === 'die_tilt' ? '3° SKEW' : '65% CLIMB') : (diagram === 'die_tilt' ? '>10° TILT' : 'TOP BRIDGE')), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        // Top view die attach
        g.appendChild(createSvgEl('rect', { x: 26, y: 24, width: 128, height: 80, rx: 4, fill: '#1e293b', stroke: '#475569' }));
        var filletStroke = isA ? '#22c55e' : (isM ? '#f59e0b' : '#ef4444');
        g.appendChild(createSvgEl('rect', { x: 44, y: 36, width: 92, height: 56, rx: 3, fill: isF && diagram === 'die_attach_fillet' ? 'none' : '#94a3b8', stroke: filletStroke, 'stroke-width': 3, 'stroke-dasharray': isF ? '14,14' : 'none' }));
        g.appendChild(createSvgEl('rect', { x: 52, y: 42, width: 76, height: 44, fill: '#334155', stroke: '#cbd5e1' }));
        if (diagram === 'epoxy_bleedout' && !isA) {
          g.appendChild(createSvgEl('rect', { x: 34, y: 28, width: 112, height: 72, rx: 6, fill: 'none', stroke: stateColor, 'stroke-width': 2, 'stroke-dasharray': '4,2' }));
        }
        addText(g, 90, 67, isA ? '100% WET' : (isM ? '75% / <1 mil' : (diagram === 'epoxy_bleedout' ? 'PAD BLEED' : '<50% VOID')), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'ball_size' || diagram === 'ball_placement' || diagram === 'ball_golfclub' || diagram === 'ball_plague_lift') {
      // Bond pad + gold ball
      g.appendChild(createSvgEl('rect', { x: 20, y: 22, width: 140, height: 86, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 46, y: 32, width: 88, height: 60, fill: '#cbd5e1', stroke: '#94a3b8' }));
      var ballR = (diagram === 'ball_size') ? (isA ? 16 : (isM ? 11 : 28)) : 16;
      var ballX = (diagram === 'ball_placement') ? (isA ? 90 : (isM ? 116 : 132)) : 90;
      var ballColor = (diagram === 'ball_plague_lift' && isF) ? '#7e22ce' : '#facc15';
      g.appendChild(createSvgEl('circle', { cx: ballX, cy: 62, r: ballR, fill: ballColor, stroke: stateColor, 'stroke-width': 2 }));
      var wireX = (diagram === 'ball_golfclub' && isF) ? ballX + 14 : ((diagram === 'ball_golfclub' && isM) ? ballX + 5 : ballX);
      g.appendChild(createSvgEl('line', { x1: wireX, y1: 62, x2: 160, y2: 26, stroke: '#fde047', 'stroke-width': 4, 'stroke-linecap': 'round' }));
      var lbl = isA ? '3.2X · 100% PAD' : (isM ? '2.1X / >=75%' : (diagram === 'ball_size' ? '>5.5X SQUASH' : (diagram === 'ball_placement' ? '<50% PAD' : (diagram === 'ball_golfclub' ? 'GOLF CLUB' : 'PLAGUE/LIFT'))));
      addText(g, 90, 102, lbl, { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      return;
    }

    if (diagram === 'wedge_size' || diagram === 'wedge_heel' || diagram === 'wedge_tail') {
      g.appendChild(createSvgEl('rect', { x: 20, y: 24, width: 140, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 38, y: 36, width: 104, height: 50, fill: '#cbd5e1' }));
      var wH = (diagram === 'wedge_size' && isF) ? 28 : 16;
      var tailLen = (diagram === 'wedge_tail') ? (isA ? 10 : (isM ? 18 : 38)) : 10;
      g.appendChild(createSvgEl('rect', { x: 64, y: 61 - wH / 2, width: 34, height: wH, rx: 4, fill: '#94a3b8', stroke: stateColor, 'stroke-width': 1.8 }));
      g.appendChild(createSvgEl('line', { x1: 98, y1: 61, x2: 150, y2: 61, stroke: '#e2e8f0', 'stroke-width': 5 }));
      g.appendChild(createSvgEl('line', { x1: 64 - tailLen, y1: 61, x2: 64, y2: 61, stroke: '#e2e8f0', 'stroke-width': 5 }));
      if (diagram === 'wedge_heel' && !isA) {
        g.appendChild(createSvgEl('line', { x1: 98, y1: 53, x2: 98, y2: 69, stroke: stateColor, 'stroke-width': isF ? 3 : 1.5 }));
      }
      addText(g, 90, 99, isA ? '1.8X · TAIL<=2X' : (isM ? 'NEAR LIMIT' : (diagram === 'wedge_heel' ? 'HEEL CRACK' : (diagram === 'wedge_tail' ? 'TAIL >3X' : 'OVER-SQUASH'))), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      return;
    }

    if (diagram === 'wire_clearance' || diagram === 'wire_crossing' || diagram === 'wire_nick_sag' || diagram === 'wire_rebond') {
      g.appendChild(createSvgEl('rect', { x: 16, y: 24, width: 148, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 28, y: 34, width: 36, height: 58, fill: '#334155', stroke: '#64748b' }));
      g.appendChild(createSvgEl('rect', { x: 124, y: 34, width: 28, height: 58, fill: '#475569' }));
      if (diagram === 'wire_crossing' && isF) {
        g.appendChild(createSvgEl('line', { x1: 48, y1: 42, x2: 136, y2: 80, stroke: '#ef4444', 'stroke-width': 2.5 }));
        g.appendChild(createSvgEl('line', { x1: 48, y1: 80, x2: 136, y2: 42, stroke: '#facc15', 'stroke-width': 2.5 }));
      } else {
        g.appendChild(createSvgEl('path', { d: 'M48 44 Q90 36 136 44', fill: 'none', stroke: '#facc15', 'stroke-width': 2.5 }));
        var y2 = (diagram === 'wire_clearance' && isF) ? 49 : 74;
        var d2 = (diagram === 'wire_nick_sag' && isF) ? 'M48 74 L84 86 L92 70 L136 74' : 'M48 ' + y2 + ' Q90 ' + (y2 - 4) + ' 136 ' + y2;
        g.appendChild(createSvgEl('path', { d: d2, fill: 'none', stroke: stateColor, 'stroke-width': 2.5 }));
        if (diagram === 'wire_rebond' && isF) {
          g.appendChild(createSvgEl('circle', { cx: 48, cy: 74, r: 6, fill: 'none', stroke: '#ef4444', 'stroke-width': 2 }));
        }
      }
      addText(g, 90, 101, isA ? '>=2X CLEAR' : (isM ? '1.5X / COND B' : (diagram === 'wire_crossing' ? 'CROSSING' : (diagram === 'wire_rebond' ? 'DOUBLE BOND' : 'NICK / <1X'))), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      return;
    }

    if (diagram === 'fod_conductive' || diagram === 'fod_nonconductive' || diagram === 'seal_ring' || diagram === 'glass_seal') {
      g.appendChild(createSvgEl('rect', { x: 20, y: 24, width: 140, height: 82, rx: 4, fill: '#1e293b', stroke: diagram === 'seal_ring' ? '#facc15' : '#475569', 'stroke-width': diagram === 'seal_ring' ? 5 : 1.5 }));
      if (diagram === 'seal_ring') {
        if (isF) {
          g.appendChild(createSvgEl('line', { x1: 86, y1: 18, x2: 86, y2: 30, stroke: '#ef4444', 'stroke-width': 3 }));
        } else if (isM) {
          g.appendChild(createSvgEl('line', { x1: 70, y1: 24, x2: 105, y2: 24, stroke: '#f59e0b', 'stroke-width': 1.5 }));
        }
        addText(g, 90, 66, isA ? '360° CLEAN' : (isM ? 'BUFF MARK' : 'RADIAL SCRATCH'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else if (diagram === 'glass_seal') {
        g.appendChild(createSvgEl('circle', { cx: 90, cy: 62, r: 24, fill: '#0ea5e9', 'fill-opacity': 0.35, stroke: '#38bdf8' }));
        g.appendChild(createSvgEl('circle', { cx: 90, cy: 62, r: 7, fill: '#facc15' }));
        if (isF) {
          g.appendChild(createSvgEl('line', { x1: 97, y1: 62, x2: 114, y2: 62, stroke: '#ef4444', 'stroke-width': 2.5 }));
        }
        addText(g, 90, 100, isA ? 'INTACT BEAD' : (isM ? '<25% CHIP' : '>50% CRACK'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        if (isF) {
          g.appendChild(createSvgEl('circle', { cx: 74, cy: 56, r: 6, fill: diagram === 'fod_conductive' ? '#facc15' : '#f8fafc', stroke: '#ef4444', 'stroke-width': 1.5 }));
          g.appendChild(createSvgEl('path', { d: 'M98 46 Q116 62 128 78', fill: 'none', stroke: '#ef4444', 'stroke-width': 2 }));
        } else if (isM) {
          g.appendChild(createSvgEl('circle', { cx: 120, cy: 76, r: 2, fill: '#f59e0b' }));
        }
        addText(g, 90, 99, isA ? 'ZERO FOD' : (isM ? 'SUB-0.5 mil' : (diagram === 'fod_conductive' ? 'Au/SOLDER FOD' : 'FIBER / STAIN')), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'hybrid_substrate' || diagram === 'hybrid_chip_solder' || diagram === 'hybrid_clearance') {
      g.appendChild(createSvgEl('rect', { x: 18, y: 26, width: 144, height: 78, rx: 4, fill: '#1e293b', stroke: '#64748b' }));
      if (diagram === 'hybrid_chip_solder') {
        g.appendChild(createSvgEl('rect', { x: 52, y: 46, width: 76, height: 34, fill: '#78350f', stroke: '#d97706' }));
        g.appendChild(createSvgEl('rect', { x: 46, y: 46, width: 12, height: 34, fill: '#cbd5e1' }));
        g.appendChild(createSvgEl('rect', { x: 122, y: 46, width: 12, height: 34, fill: '#cbd5e1' }));
        if (isA) {
          g.appendChild(createSvgEl('path', { d: 'M36 80 L46 54 L46 80 Z', fill: '#22c55e' }));
          g.appendChild(createSvgEl('path', { d: 'M144 80 L134 54 L134 80 Z', fill: '#22c55e' }));
        } else if (isF) {
          g.appendChild(createSvgEl('rect', { x: 58, y: 78, width: 64, height: 6, fill: '#ef4444' }));
        }
        addText(g, 90, 98, isA ? '25-75% FILLET' : (isM ? '<15% SKEW' : 'BRIDGE / <25%'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        g.appendChild(createSvgEl('line', { x1: 24, y1: 38, x2: 156, y2: 38, stroke: '#facc15', 'stroke-dasharray': '4,3', 'stroke-width': 1.5 }));
        var apex = isF ? 32 : (isM ? 46 : 58);
        g.appendChild(createSvgEl('path', { d: 'M44 84 Q90 ' + apex + ' 136 84', fill: 'none', stroke: stateColor, 'stroke-width': 2.5 }));
        addText(g, 90, 99, isA ? '>=15 mil LID' : (isM ? '10-14 mil' : 'LID SHORT RISK'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'discrete_mesa' || diagram === 'discrete_clip' || diagram === 'passive_leach' || diagram === 'final_signoff') {
      g.appendChild(createSvgEl('rect', { x: 20, y: 24, width: 140, height: 82, rx: 4, fill: '#1e293b', stroke: '#64748b' }));
      if (diagram === 'final_signoff') {
        g.appendChild(createSvgEl('circle', { cx: 90, cy: 56, r: 22, fill: 'none', stroke: stateColor, 'stroke-width': 3 }));
        addText(g, 90, 60, isA ? 'PASS' : (isM ? 'MRB' : 'HOLD'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '11', 'font-weight': '800' });
        addText(g, 90, 96, isA ? '150C BAKE + N2' : (isM ? 'ENG REVIEW' : 'DO NOT LID'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        g.appendChild(createSvgEl('rect', { x: 46, y: 40, width: 88, height: 42, fill: '#475569', stroke: stateColor, 'stroke-width': 2 }));
        if (isF) {
          g.appendChild(createSvgEl('path', { d: 'M50 40 L72 64', stroke: '#ef4444', 'stroke-width': 2.5 }));
        }
        addText(g, 90, 98, isA ? 'INTACT' : (isM ? 'MINOR SCUFF' : 'CRACK / LEACH'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'multilayer_via' || diagram === 'probe_damage' || diagram === 'poly_gate' || diagram === 'bond_over_probe') {
      g.appendChild(createSvgEl('rect', { x: 18, y: 24, width: 144, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 44, y: 34, width: 92, height: 54, fill: '#cbd5e1', stroke: '#64748b' }));
      if (diagram === 'probe_damage' || diagram === 'bond_over_probe') {
        var gougeW = isA ? 14 : (isM ? 22 : 34);
        g.appendChild(createSvgEl('rect', { x: 56, y: 52, width: gougeW, height: 10, rx: 3, fill: isF ? '#0f172a' : '#64748b', stroke: stateColor }));
        if (diagram === 'bond_over_probe') {
          g.appendChild(createSvgEl('circle', { cx: isF ? 76 : 108, cy: 58, r: 14, fill: '#facc15', stroke: stateColor, 'stroke-width': 1.8 }));
        }
        addText(g, 90, 100, isA ? '<15% SCRUB' : (isM ? '15-25% PAD' : 'SiO2 EXPOSED'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else if (diagram === 'multilayer_via') {
        g.appendChild(createSvgEl('circle', { cx: 70, cy: 61, r: 10, fill: '#334155', stroke: '#38bdf8' }));
        g.appendChild(createSvgEl('circle', { cx: 110, cy: 61, r: 10, fill: isF ? '#0f172a' : '#334155', stroke: stateColor, 'stroke-width': isF ? 2 : 1 }));
        addText(g, 90, 100, isA ? 'FULL VIA' : (isM ? '<15% DISH' : 'VIA VOID >25%'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        g.appendChild(createSvgEl('line', { x1: 30, y1: 61, x2: isF ? 80 : 150, y2: 61, stroke: '#38bdf8', 'stroke-width': 4 }));
        if (isF) g.appendChild(createSvgEl('line', { x1: 98, y1: 61, x2: 150, y2: 61, stroke: '#ef4444', 'stroke-width': 4 }));
        addText(g, 90, 100, isA ? 'INTACT POLY' : (isM ? '<15% RIPPLE' : 'OPEN GATE'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'epoxy_stringer' || diagram === 'eutectic_dewet' || diagram === 'flipchip_underfill') {
      g.appendChild(createSvgEl('rect', { x: 20, y: 24, width: 140, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 48, y: 40, width: 84, height: 44, fill: '#334155', stroke: stateColor, 'stroke-width': 2.5 }));
      if (diagram === 'epoxy_stringer' && isF) {
        g.appendChild(createSvgEl('path', { d: 'M132 54 L152 44', stroke: '#ef4444', 'stroke-width': 2.5 }));
        g.appendChild(createSvgEl('circle', { cx: 152, cy: 70, r: 4, fill: '#ef4444' }));
      } else if (diagram === 'eutectic_dewet' && isF) {
        g.appendChild(createSvgEl('rect', { x: 46, y: 38, width: 22, height: 14, fill: '#64748b', stroke: '#ef4444' }));
      } else if (diagram === 'flipchip_underfill' && isF) {
        g.appendChild(createSvgEl('rect', { x: 76, y: 80, width: 28, height: 6, fill: '#0f172a', stroke: '#ef4444' }));
      }
      addText(g, 90, 99, isA ? 'CLEAN FILLET' : (isM ? 'MINOR VAR' : (diagram === 'epoxy_stringer' ? 'STRINGER/BALL' : (diagram === 'eutectic_dewet' ? 'COLD DEWET' : 'UF VOID'))), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      return;
    }

    if (diagram === 'crescent_post' || diagram === 'ribbon_bond' || diagram === 'power_fet_wires' || diagram === 'diode_cbend') {
      g.appendChild(createSvgEl('rect', { x: 18, y: 24, width: 144, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 44, y: 38, width: 92, height: 46, fill: '#475569', stroke: '#94a3b8' }));
      if (diagram === 'crescent_post') {
        var cx = isA ? 90 : (isM ? 104 : 128);
        g.appendChild(createSvgEl('ellipse', { cx: cx, cy: 61, rx: 16, ry: 9, fill: '#facc15', stroke: stateColor, 'stroke-width': 1.8 }));
        addText(g, 90, 100, isA ? '100% ON POST' : (isM ? '>=75% POST' : 'OFF-POST EDGE'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else if (diagram === 'ribbon_bond') {
        g.appendChild(createSvgEl('rect', { x: 34, y: 52, width: 112, height: 18, fill: '#facc15', stroke: stateColor, 'stroke-width': 1.5 }));
        if (isF) g.appendChild(createSvgEl('path', { d: 'M85 52 L92 61 L85 70', stroke: '#ef4444', 'stroke-width': 2.5, fill: 'none' }));
        addText(g, 90, 100, isA ? 'FLAT RIBBON' : (isM ? '<15% SKEW' : 'SPLIT/CRUSH'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else if (diagram === 'power_fet_wires') {
        [46, 61, 76].forEach(function (yy, idx) {
          var broken = isF && idx === 1;
          g.appendChild(createSvgEl('line', { x1: 48, y1: yy, x2: broken ? 90 : 132, y2: yy, stroke: broken ? '#ef4444' : '#e2e8f0', 'stroke-width': 3.5 }));
        });
        addText(g, 90, 100, isA ? 'PARALLEL OK' : (isM ? '<15% ARC VAR' : 'LIFTED WIRE'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        g.appendChild(createSvgEl('path', { d: 'M55 61 L90 46 L125 61', fill: 'none', stroke: stateColor, 'stroke-width': 5 }));
        addText(g, 90, 100, isA ? 'CENTERED' : (isM ? '>=75% PAD' : 'SPLITTER/OFF'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'cavity_plating' || diagram === 'getter_attach' || diagram === 'thickfilm_overglaze' || diagram === 'inductor_winding') {
      g.appendChild(createSvgEl('rect', { x: 18, y: 24, width: 144, height: 82, rx: 4, fill: '#1e293b', stroke: stateColor, 'stroke-width': 1.5 }));
      if (diagram === 'inductor_winding') {
        for (var wx = 44; wx <= 128; wx += 14) {
          g.appendChild(createSvgEl('rect', { x: wx, y: 42, width: 8, height: 38, rx: 3, fill: (isF && wx === 86) ? '#ef4444' : '#d97706' }));
        }
        addText(g, 90, 99, isA ? 'NEAT TURNS' : (isM ? 'UNEVEN GAP' : 'NICKED ENAMEL'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        g.appendChild(createSvgEl('rect', { x: 40, y: 40, width: 100, height: 42, fill: '#334155', stroke: stateColor }));
        if (isF) g.appendChild(createSvgEl('circle', { cx: 90, cy: 61, r: 10, fill: '#ef4444' }));
        addText(g, 90, 99, isA ? 'INTACT' : (isM ? 'MINOR TINT' : 'BLISTER/CRACK'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'gaas_airbridge' || diagram === 'stacked_die' || diagram === 'ndbp_hook') {
      g.appendChild(createSvgEl('rect', { x: 18, y: 24, width: 144, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 28, y: 74, width: 124, height: 14, fill: '#475569' }));
      var archY = isF ? 74 : (isM ? 56 : 40);
      g.appendChild(createSvgEl('path', { d: 'M42 74 Q90 ' + archY + ' 138 74', fill: 'none', stroke: stateColor, 'stroke-width': 3.5 }));
      addText(g, 90, 100, isA ? 'CLEAR ARCH' : (isM ? 'SLIGHT SAG' : (diagram === 'gaas_airbridge' ? 'COLLAPSED' : (diagram === 'stacked_die' ? 'PINCHED WIRE' : 'HOOK NICK'))), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      return;
    }

    if (diagram === 'optical_aperture' || diagram === 'rf_launch' || diagram === 'lid_preform' || diagram === 'tool_wear') {
      g.appendChild(createSvgEl('rect', { x: 18, y: 24, width: 144, height: 82, rx: 4, fill: '#1e293b', stroke: '#475569' }));
      if (diagram === 'optical_aperture') {
        g.appendChild(createSvgEl('circle', { cx: 90, cy: 58, r: 22, fill: '#0ea5e9', 'fill-opacity': 0.28, stroke: stateColor, 'stroke-width': 1.8 }));
        if (isF) g.appendChild(createSvgEl('line', { x1: 68, y1: 58, x2: 112, y2: 58, stroke: '#ef4444', 'stroke-width': 2.5 }));
        addText(g, 90, 99, isA ? 'CLEAR WINDOW' : (isM ? 'HALO >2 mil' : 'SHADOW / FOD'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else if (diagram === 'tool_wear') {
        g.appendChild(createSvgEl('circle', { cx: 90, cy: 58, r: 18, fill: '#facc15', stroke: stateColor, 'stroke-width': 2 }));
        g.appendChild(createSvgEl('circle', { cx: isF ? 96 : 90, cy: 58, r: 9, fill: 'none', stroke: isF ? '#ef4444' : '#0f172a', 'stroke-width': isF ? 2.5 : 1.5 }));
        addText(g, 90, 99, isA ? 'SYMMETRIC' : (isM ? 'FAINT RING' : 'CHIPPED TOOL'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        g.appendChild(createSvgEl('rect', { x: 36, y: 44, width: 108, height: 28, fill: '#334155', stroke: stateColor, 'stroke-width': 2 }));
        if (isF) g.appendChild(createSvgEl('circle', { cx: 90, cy: 58, r: 8, fill: '#ef4444' }));
        addText(g, 90, 99, isA ? 'ALIGNED' : (isM ? '<15% OFFSET' : 'MISALIGNED'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
    }
  }

  function buildCriterionVisualSvg(criterion) {
    var svg = createSvgEl('svg', {
      class: 'precap-diagram-svg',
      viewBox: '0 0 560 124',
      role: 'img',
      'aria-label': criterion.title + ' — Accept, Marginal, and Failure visual comparison'
    });

    var panels = [
      { state: 'accept', title: 'ACCEPTABLE', x: 0, color: '#16a34a', bg: 'rgba(22,163,74,0.08)' },
      { state: 'marginal', title: 'MARGINAL / WATCH', x: 190, color: '#d97706', bg: 'rgba(217,119,6,0.08)' },
      { state: 'fail', title: 'FAILURE / REJECT', x: 380, color: '#dc2626', bg: 'rgba(220,38,38,0.08)' }
    ];

    panels.forEach(function (p) {
      var g = createSvgEl('g', { transform: 'translate(' + p.x + ', 0)' });
      g.appendChild(createSvgEl('rect', {
        x: 2,
        y: 2,
        width: 176,
        height: 118,
        rx: 8,
        fill: p.bg,
        stroke: p.color,
        'stroke-width': 1.4
      }));
      g.appendChild(createSvgEl('rect', {
        x: 2,
        y: 2,
        width: 176,
        height: 18,
        rx: 6,
        fill: p.color
      }));
      addText(g, 90, 14, p.title, {
        'text-anchor': 'middle',
        fill: '#ffffff',
        'font-size': '9.5',
        'font-weight': '800',
        'letter-spacing': '0.04em'
      });
      drawSceneForState(g, criterion.diagram, p.state);
      svg.appendChild(g);
    });

    return svg;
  }

  var PRECAP_COMMODITIES = [
    { id: 'all', label: 'All Commodities' },
    { id: 'die', label: 'Bare Die (IC / Transistor / Diode)' },
    { id: 'resistor', label: 'Resistors & Networks' },
    { id: 'capacitor', label: 'Capacitors (MLCC / Ta / SLC)' },
    { id: 'inductor', label: 'Inductors & Magnetics' },
    { id: 'epoxy', label: 'Epoxies, Adhesives & Spacing' },
    { id: 'wire', label: 'Wires, Ribbons & Bonds' },
    { id: 'package', label: 'Package, Seal Ring & FOD' }
  ];

  function matchesCommodity(c, commodityId) {
    if (!commodityId || commodityId === 'all') return true;
    var text = [c.title, c.ref, c.lookFor, c.condA, c.diagram].join(' ').toLowerCase();
    if (commodityId === 'die') {
      return c.stageId === 'metallization' || c.stageId === 'passivation' || c.stageId === 'discrete' || /\bdie\b|wafer|mosfet|diode|gaas|soi/.test(text);
    }
    if (commodityId === 'resistor') {
      return c.stageId === 'thinfilm' || /resistor|laser-trim|laser trim|overglaze|55342|83401|thick-film/.test(text);
    }
    if (commodityId === 'capacitor') {
      return /capacitor|mlcc|tantalum|55365|slc|single-layer|mos cap|49464/.test(text);
    }
    if (commodityId === 'inductor') {
      return /inductor|transformer|winding|83446|ferrite/.test(text);
    }
    if (commodityId === 'epoxy') {
      return c.stageId === 'dieattach' || /epoxy|bleedout|resin|staking|die-coat|underfill|stringer|eutectic/.test(text);
    }
    if (commodityId === 'wire') {
      return c.stageId === 'ballbond' || c.stageId === 'wedgebond' || c.stageId === 'wirerouting' || /wire|ball bond|wedge|ribbon|crescent|rebond|ndbp/.test(text);
    }
    if (commodityId === 'package') {
      return c.stageId === 'fod' || /fod|seal ring|glass-to-metal|cavity|lid|getter|header|serialization/.test(text);
    }
    return true;
  }

  function getCriteriaForProfile(profileId, stageId, statusFilter, query, dispositions, commodityId) {
    var q = String(query || '').trim().toLowerCase();
    return PRECAP_CRITERIA.filter(function (c) {
      if (profileId && profileId !== 'all' && c.profiles.indexOf(profileId) === -1) return false;
      if (stageId && stageId !== 'all' && c.stageId !== stageId) return false;
      if (commodityId && commodityId !== 'all' && !matchesCommodity(c, commodityId)) return false;
      var disp = (dispositions && dispositions[c.id]) || 'pending';
      if (statusFilter && statusFilter !== 'all' && disp !== statusFilter) return false;
      if (q) {
        var hay = [c.id, c.title, c.ref, c.condA, c.condB, c.lookFor, c.acceptText, c.marginalText, c.failText].join(' ').toLowerCase();
        var terms = q.split(/\s+/);
        for (var i = 0; i < terms.length; i++) {
          if (terms[i] && hay.indexOf(terms[i]) === -1) return false;
        }
      }
      return true;
    });
  }

  function computeChecklistSummary(profileId, dispositions) {
    var applicable = getCriteriaForProfile(profileId, 'all', 'all', '', dispositions);
    var counts = { total: applicable.length, pass: 0, marginal: 0, fail: 0, pending: 0 };
    applicable.forEach(function (c) {
      var st = (dispositions && dispositions[c.id]) || 'pending';
      if (counts[st] !== undefined) counts[st] += 1;
      else counts.pending += 1;
    });
    var completed = counts.pass + counts.marginal + counts.fail;
    var pct = counts.total ? Math.round((completed / counts.total) * 100) : 0;
    var lotStatus = 'IN PROGRESS';
    if (counts.fail > 0) lotStatus = 'REJECT / HOLD';
    else if (counts.marginal > 0 && counts.pending === 0) lotStatus = 'MRB REVIEW';
    else if (counts.total > 0 && counts.pending === 0 && counts.marginal === 0) lotStatus = 'PASS — READY TO SEAL';
    return {
      counts: counts,
      completed: completed,
      pct: pct,
      lotStatus: lotStatus
    };
  }

  var ALL_PROFILES_META = {
    id: 'all',
    label: 'All MIL-STD Profiles (All 120 Criteria)',
    shortLabel: 'All Profiles',
    spec: 'MIL-STD-883 TM 2010 / 2017 / 2032 · MIL-STD-750 · MIL-PRF-38534',
    tier: 'Complete 120-Criterion Master Library',
    summary: 'Showing all 120 inspection criteria across Monolithic ICs (TM 2010), Hybrids/MCMs (TM 2017 & 38534), Discretes (MIL-STD-750), and Passive / Chip Resistor / MLCC Commodities (TM 2032).'
  };

  function getProfileMeta(profileId) {
    if (!profileId || profileId === 'all') return ALL_PROFILES_META;
    return PRECAP_PROFILES.filter(function (p) { return p.id === profileId; })[0] || PRECAP_PROFILES[0];
  }

  function exportPrecapReportMarkdown(profileId, dispositions, notes, lotMeta) {
    var profile = getProfileMeta(profileId);
    var summary = computeChecklistSummary(profileId, dispositions);
    var applicable = getCriteriaForProfile(profileId, 'all', 'all', '', dispositions);
    var lines = [
      '# Pre-Cap Internal Visual Inspection Report',
      '',
      '- **Standard / Assurance Tier:** ' + profile.label,
      '- **Lot / Part / Wafer ID:** ' + ((lotMeta && lotMeta.lotId) || 'N/A'),
      '- **Inspector:** ' + ((lotMeta && lotMeta.inspector) || 'N/A'),
      '- **Completion:** ' + summary.completed + ' / ' + summary.counts.total + ' (' + summary.pct + '%)',
      '- **Lot Disposition:** **' + summary.lotStatus + '**',
      '- **Breakdown:** Pass: ' + summary.counts.pass + ' | Marginal: ' + summary.counts.marginal + ' | Fail: ' + summary.counts.fail + ' | Pending: ' + summary.counts.pending,
      '',
      '| ID | Criterion | MIL-STD Ref | Mag | Disposition | Note |',
      '|---|---|---|---|---|---|'
    ];
    applicable.forEach(function (c) {
      var st = ((dispositions && dispositions[c.id]) || 'pending').toUpperCase();
      var note = ((notes && notes[c.id]) || '').replace(/\|/g, '/').replace(/\n/g, ' ');
      lines.push('| ' + c.id + ' | ' + c.title + ' | ' + c.ref + ' | ' + c.mag + ' | ' + st + ' | ' + note + ' |');
    });
    return lines.join('\n');
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportPrecapCsv(profileId, dispositions, notes) {
    var applicable = getCriteriaForProfile(profileId, 'all', 'all', '', dispositions);
    var rows = [['ID', 'Stage', 'Title', 'MIL-STD Reference', 'Magnification', 'Disposition', 'Note'].map(csvCell).join(',')];
    applicable.forEach(function (c) {
      var st = ((dispositions && dispositions[c.id]) || 'pending').toUpperCase();
      var note = (notes && notes[c.id]) || '';
      rows.push([c.id, c.stageId, c.title, c.ref, c.mag, st, note].map(csvCell).join(','));
    });
    return rows.join('\n');
  }

  // Browser UI controller
  var PRECAP_DRAFT_KEY = 'dla_precap_draft_v1';

  var state = {
    initialized: false,
    profileId: 'all',
    stageId: 'all',
    commodityId: 'all',
    statusFilter: 'all',
    query: '',
    dispositions: {},
    notes: {},
    lotId: '',
    inspector: '',
    wireMil: 1.0,
    suppressDraftSave: false
  };

  function loadPrecapDraft() {
    if (typeof localStorage === 'undefined') return null;
    try {
      var raw = localStorage.getItem(PRECAP_DRAFT_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function savePrecapDraft() {
    if (state.suppressDraftSave || typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(PRECAP_DRAFT_KEY, JSON.stringify({
        version: 1,
        profileId: state.profileId,
        activeStage: state.stageId,
        activeCommodity: state.commodityId,
        activeStatus: state.statusFilter,
        query: state.query,
        dispositions: state.dispositions || {},
        notes: state.notes || {},
        lotId: state.lotId || '',
        inspector: state.inspector || '',
        wireMil: state.wireMil || 1.0,
        updatedAt: new Date().toISOString()
      }));
    } catch (e) { /* quota ignore */ }
  }

  function clearPrecapDraft() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem(PRECAP_DRAFT_KEY);
    } catch (e) { /* ignore */ }
  }

  function getDossierSnapshot() {
    var draft = !state.initialized ? loadPrecapDraft() : null;
    var profId = draft ? (draft.profileId || 'all') : state.profileId;
    var disp = draft ? (draft.dispositions || {}) : (state.dispositions || {});
    var lotId = draft ? (draft.lotId || '') : (state.lotId || '');
    var inspector = draft ? (draft.inspector || '') : (state.inspector || '');
    var notes = draft ? (draft.notes || {}) : (state.notes || {});
    var hasDispositions = Object.keys(disp).length > 0;
    if (!state.initialized && !draft) {
      return { hasData: false };
    }
    if (!hasDispositions && !lotId && !inspector && !draft) {
      return { hasData: false };
    }
    var summary = computeChecklistSummary(profId, disp);
    var profObj = profId === 'all' ? { id: 'all', title: 'All Pre-Cap Profiles' } : getProfileMeta(profId);
    var failedItems = getCriteriaForProfile(profId).filter(function (c) {
      return disp[c.id] === 'fail';
    }).slice(0, 8).map(function (c) {
      return { id: c.id, title: c.title, method: c.method || '', note: notes[c.id] || '' };
    });
    return {
      hasData: true,
      profileId: profId,
      profileLabel: (profObj && (profObj.shortLabel || profObj.title)) || profId,
      lotId: lotId || 'Unspecified',
      inspector: inspector || 'Unspecified',
      summary: summary,
      failedItems: failedItems
    };
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  var PHOTO_BASE = './DLA%20MilSpec%20Finder_files/precap-images/';

  var CRITERION_PHOTO_OVERRIDES = {
    'PC-05': { file: 'precap_pc05_met_bridging_clearance.jpg', caption: 'Optical Microscopy Plate (250X Brightfield): Metallization Bridging & Adjacent Trace Clearance' },
    'PC-07': { file: 'precap_pc07_met_lifting_peeling.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Metallization Adherence, Lifting & Peeling' },
    'PC-16': { file: 'precap_pc16_mos_mim_capacitor.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): On-Die MOS / MIM Capacitor Dielectric & Top Plate' },
    'PC-18': { file: 'precap_pc18_fillet_height_creep.jpg', caption: 'Optical Microscopy Plate (60X Oblique): Die Attach Fillet Height, Creep & Top-Surface Bridging' },
    'PC-22': { file: 'precap_pc22_ball_placement.jpg', caption: 'Optical Microscopy Plate (180X Brightfield): Ball Bond Pad Placement & Bond Area' },
    'PC-24': { file: 'precap_pc24_purple_plague.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Au-Al Intermetallic ("Purple Plague") & Lifted Balls' },
    'PC-27': { file: 'precap_pc27_wedge_tail_length.jpg', caption: 'Optical Microscopy Plate (180X Oblique): Ultrasonic Wedge Bond Tail Length & Loose Tail Clearance' },
    'PC-30': { file: 'precap_pc30_wire_nick_kink_sag.jpg', caption: 'Optical Microscopy Plate (100X Oblique): Wire Nicks, Kinks, Sags & Diameter Reduction' },
    'PC-38': { file: 'precap_pc38_hybrid_lid_z_clearance.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Hybrid Lid Z-Clearance & Multi-Tier Wire Loop Height' },
    'PC-44': { file: 'precap_pc44_wafer_probe_scrub.jpg', caption: 'Optical Microscopy Plate (250X Brightfield): Wafer Probe Marks & Bond Pad Scrubbing Damage' },
    'PC-45': { file: 'precap_pc45_poly_gate_esd_ring.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Poly-Silicon Gate Runners & ESD Clamp Ring Continuity' },
    'PC-46': { file: 'precap_pc46_die_alignment_mask.jpg', caption: 'Optical Microscopy Plate (180X Brightfield): Die Alignment Marks, Mask Revision & Lot ID Legibility' },
    'PC-77': { file: 'precap_pc77_hybrid_thinfilm_adhesion.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Hybrid Thin-Film Resistor / Conductor Adhesion & Etch Undercut' },
    'PC-79': { file: 'precap_pc79_hybrid_mlcc_crack.jpg', caption: 'Optical Microscopy Plate (50X Oblique): Hybrid Chip Component (MLCC / R / L) Cracking & Delamination' },
    'PC-81': { file: 'precap_pc81_thickfilm_bondpad.jpg', caption: 'Optical Microscopy Plate (120X Oblique): Hybrid Wire-Bonding on Thick-Film Au / PdAg Substrate Pads' },
    'PC-87': { file: 'precap_pc87_hybrid_ag_au_epoxy.jpg', caption: 'Optical Microscopy Plate (50X Oblique): Hybrid Conductive Silver / Gold Epoxy on Passives & Substrates' },
    'PC-92': { file: 'precap_pc92_hybrid_epoxy_cure.jpg', caption: 'Optical Microscopy Plate (60X Oblique): Hybrid Epoxy Cure Uniformity, Resin Bleedout & Outgassing Halo' },
    'PC-93': { file: 'precap_pc93_hybrid_transformer.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Hybrid Chip Inductors & Transformers (MIL-PRF-83446 / 981)' },
    'PC-94': { file: 'precap_pc94_conformal_bubble_void.jpg', caption: 'Optical Microscopy Plate (60X Oblique): Hybrid Conformal / Die-Coat Bubble, Void & Delamination Check' },
    'PC-95': { file: 'precap_pc95_hybrid_coplanarity_tilt.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Hybrid Multi-Chip Coplanarity, Tilt & Lid Z-Clearance' },
    'PC-98': { file: 'precap_pc98_mosfet_heavy_al_clip.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Power MOSFET Pre-Cap — Heavy-Al Source/Drain Wire & Clip Attach' },
    'PC-100': { file: 'precap_pc100_rf_matching_moscap.jpg', caption: 'Optical Microscopy Plate (50X Oblique): Microwave / RF Multichip — Internal Matching Networks & MOS Caps' },
    'PC-104': { file: 'precap_pc104_ead_geometry_rha.jpg', caption: 'QA Verification Plate: Element Acquisition Document — Geometry, Metallurgy & RHA Grade' },
    'PC-105': { file: 'precap_pc105_ead_waiver_signoff.jpg', caption: 'QA Verification Plate: Element Acquisition Document — Approved Waivers & Sample Lot Sign-Off' },
    'PC-107': { file: 'precap_pc107_slc_underbody_bridge.jpg', caption: 'Optical Microscopy Plate (100X Oblique): Conductive Epoxy Under-Body Bridging & SLC Sidewall Climb' },
    'PC-108': { file: 'precap_pc108_bare_die_commodity.jpg', caption: 'Optical Microscopy Plate (100X Brightfield): Commodity Visual — Bare Semiconductor Die (IC / Transistor / Diode)' },
    'PC-109': { file: 'precap_pc109_commodity_chip_res.jpg', caption: 'Optical Microscopy Plate (50X Oblique): Commodity Visual — Chip Resistor (MIL-PRF-55342 / TM 2032)' },
    'PC-110': { file: 'precap_pc110_mlcc_tantalum_tm2032.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Commodity Visual — Ceramic MLCC & Tantalum Capacitor (TM 2032)' },
    'PC-114': { file: 'precap_pc114_die_cavity_clearance.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Die-to-Die & Die-to-Cavity-Wall Minimum Placement Clearance' },
    'PC-115': { file: 'precap_pc115_component_marking.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Component Value, Polarity & Serialization Marking Legibility' },
    'PC-118': { file: 'precap_pc118_igbt_channel_stop.jpg', caption: 'Optical Microscopy Plate (150X Brightfield): Bipolar / IGBT Transistor — Channel-Stop Ring & Overlay Alignment' },
    'PC-119': { file: 'precap_pc119_post_clean_reinspect.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Mandatory 100% Re-Inspection After Cleaning, Bake or N2 Blow-Off' },
    'PC-120': { file: 'precap_pc120_preweld_tack_spot.jpg', caption: 'Optical Microscopy Plate (40X Oblique): Pre-Weld Tack-Spot Alignment, Splash & Lid Pin-1 Orientation' }
  };

  function get3dDeepLinkForCriterion(c) {
    if (!c) return '';
    var text = ((c.title || '') + ' ' + (c.category || '') + ' ' + (c.diagram || '')).toLowerCase();
    var rules = [
      { re: /bridg/, comm: 'monolithic', def: 'metal_bridging' },
      { re: /scratch/, comm: 'monolithic', def: 'metal_scratch' },
      { re: /passivation.*crack|passivation.*peel/, comm: 'monolithic', def: 'passivation_crack_peel' },
      { re: /corrosion/, comm: 'monolithic', def: 'passivation_corrosion' },
      { re: /edge crack|die crack|chipping/, comm: 'monolithic', def: 'die_edge_crack' },
      { re: /oversquash|squash/, comm: 'monolithic', def: 'ball_oversquash' },
      { re: /undersiz/, comm: 'monolithic', def: 'undersized_ball' },
      { re: /off.?pad/, comm: 'monolithic', def: 'ball_offpad' },
      { re: /rebond/, comm: 'monolithic', def: 'illegal_rebond' },
      { re: /heel crack|wedge/, comm: 'hybrid', def: 'wedge_heel_crack' },
      { re: /pigtail|tail length/, comm: 'monolithic', def: 'long_pigtail' },
      { re: /missing.*wire|lifted.*wire|bond lift/, comm: 'monolithic', def: 'missing_lifted_wire' },
      { re: /crossing.*wire|cross.?over/, comm: 'monolithic', def: 'crossing_wires' },
      { re: /sag|loop height/, comm: 'monolithic', def: 'sagging_loop' },
      { re: /golf.?club/, comm: 'monolithic', def: 'golf_club_exit' },
      { re: /wire.*neck|nick/, comm: 'monolithic', def: 'wire_neck_nick' },
      { re: /fillet|die attach/, comm: 'monolithic', def: 'insufficient_fillet' },
      { re: /bleedout|bleed.?out/, comm: 'monolithic', def: 'epoxy_bleedout' },
      { re: /fod|foreign object|particle|debris/, comm: 'monolithic', def: 'conductive_fod' },
      { re: /seal ring|weld/, comm: 'monolithic', def: 'seal_ring_contamination' },
      { re: /substrate.*crack/, comm: 'hybrid', def: 'substrate_crack' },
      { re: /trim|kerf|resistor/, comm: 'hybrid', def: 'resistor_trim_overcut' },
      { re: /crystal.*chip|quartz/, comm: 'oscillator', def: 'crystal_blank_chip' },
      { re: /crystal.*clip|tilt/, comm: 'oscillator', def: 'crystal_clip_tilt' },
      { re: /dewet|solder fillet/, comm: 'discrete', def: 'dewetted_solder_fillet' },
      { re: /solder bridge|splash/, comm: 'discrete', def: 'solder_bridge_splash' },
      { re: /meniscus|glass/, comm: 'discrete', def: 'glass_meniscus_crack' },
      { re: /ribbon/, comm: 'discrete', def: 'gold_ribbon_lift' },
      { re: /toroid|staking/, comm: 'discrete', def: 'toroid_staking_crack' },
      { re: /probe.*mark|disturb/, comm: 'monolithic', def: 'excessive_probe_disturbed' }
    ];
    for (var i = 0; i < rules.length; i += 1) {
      if (rules[i].re.test(text)) {
        return './precap-3d-sim.html?commodity=' + encodeURIComponent(rules[i].comm) + '&defect=' + encodeURIComponent(rules[i].def);
      }
    }
    return '';
  }

  function getPhotoForCriterion(c) {
    if (c && CRITERION_PHOTO_OVERRIDES[c.id]) {
      var ov = CRITERION_PHOTO_OVERRIDES[c.id];
      return { usePhoto: true, src: PHOTO_BASE + ov.file, caption: ov.caption };
    }
    var d = c && c.diagram ? c.diagram : '';
    var st = c && c.stageId ? c.stageId : '';
    // Exclusive, tight-matched photorealistic JPG plates (no broad generic reuse)
    if (d === 'slc_rf_cap') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_slc_rf_cap.jpg', caption: 'Optical Microscopy Plate (100X Oblique): Single-Layer RF Capacitor (SLC) Conductive Epoxy Sidewall Creep & Top-Plate Bond' };
    }
    if ((c && c.id === 'PC-89') || /tantalum|55365|cwr/i.test((c && c.title) || '')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_tantalum_cwr.jpg', caption: 'Optical Microscopy Plate (40X Oblique): MIL-PRF-55365 CWR Tantalum Capacitor Polarity, Epoxy Fillet & Riser Weld' };
    }
    if (c && (c.id === 'PC-14' || c.id === 'PC-77')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_thinfilm_resistor_die.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): On-Die / Hybrid Thin-Film NiCr/TaN Serpentine Resistor Width, Voids & Undercut' };
    }
    if (c && c.id === 'PC-117') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_foil_wirewound_resistor.jpg', caption: 'Optical Microscopy Plate (45X Oblique): MIL-STD-883 TM 2032 Precision Bulk Metal Foil & Wire-Wound Resistor' };
    }
    if (d === 'laser_trim') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_laser_trim_kerf.jpg', caption: 'Optical Microscopy Plate (250X Brightfield): Laser-Trim Kerf Cleanout, Slag & Microcracks' };
    }
    if (d === 'thinfilm_resistor') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_chip_resistor.jpg', caption: 'Optical Microscopy Plate (60X Brightfield/Oblique): MIL-PRF-55342 Thin-Film / Thick-Film Chip Resistor, Laser-Trim Kerf & Termination' };
    }
    if (d === 'bond_over_probe') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_bond_over_probe_crater.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Bond-Over-Probe Crater & Pad Metallization Integrity' };
    }
    if (d === 'pad_window' || d === 'probe_damage') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_passivation_probe.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Passivation Window Etch & Wafer Probe Scrubbing Damage' };
    }
    if (d === 'met_corrosion' || d === 'met_lifting') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_metallization_corrosion.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Die Metallization Corrosion, Discoloration & Adherence Lifting' };
    }
    if (d === 'step_coverage') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_oxide_step_coverage.jpg', caption: 'Optical Microscopy Plate (250X Brightfield): Oxide Step Coverage & Contact Window Alignment' };
    }
    if (c && c.id === 'PC-70') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_bimetallic_wire_pad.jpg', caption: 'Optical Microscopy Plate (150X Brightfield): Monometallic vs. Bimetallic Wire/Pad Interface & Kirkendall Voiding' };
    }
    if (d === 'ball_golfclub' || d === 'ball_plague_lift') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_ball_plague_golfclub.jpg', caption: 'Optical Microscopy Plate (150X Brightfield): Golf-Club Ball Bond, Au-Al Intermetallic ("Purple Plague") & Lifted Ball' };
    }
    if (c && c.id === 'PC-51') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_stud_bump_security.jpg', caption: 'Optical Microscopy Plate (180X Oblique): Security / Gold Stud Bump & Bumped-Pad Bonding' };
    }
    if (d === 'ndbp_hook') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_ndbp_hook_test.jpg', caption: 'Optical Microscopy Plate (100X Oblique): Non-Destructive Bond Pull (NDBP) Post-Test Visual & Hook Apex Check' };
    }
    if (d === 'tool_wear') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_capillary_tool_wear.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Bonding Capillary / Ultrasonic Wedge Tool Wear Footprint' };
    }
    if (d === 'wire_crossing' || d === 'wire_nick_sag') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wire_crossing_sag.jpg', caption: 'Optical Microscopy Plate (50X Oblique): Wire Crossing, Loop Height, Nicks, Kinks & Wire Sag' };
    }
    if (d === 'crescent_post') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_crescent_stitch_post.jpg', caption: 'Optical Microscopy Plate (150X Oblique): 2nd-Bond Crescent / Stitch Placement on Package Post & Thick-Film Pad' };
    }
    if (d === 'wire_rebond') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wire_rebond_kink.jpg', caption: 'Optical Microscopy Plate (100X Oblique): Rebonding / Double-Bonding Limits & Post Footprint Integrity' };
    }
    if (d === 'flipchip_underfill') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_flipchip_underfill.jpg', caption: 'Optical Microscopy Plate (60X Oblique): Flip-Chip Solder Bump Standoff & Capillary Underfill Fillet' };
    }
    if (c && c.id === 'PC-106') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_epoxy_pad_spacing.jpg', caption: 'Optical Microscopy Plate (60X Oblique): Conductive Epoxy Minimum Spacing, Bleed & Adjacent-Trace Clearance' };
    }
    if (d === 'epoxy_stringer') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_epoxy_stringers.jpg', caption: 'Optical Microscopy Plate (80X Oblique): Conductive Silver/Gold Epoxy Balling, Stringers & Adjacent-Trace Clearance' };
    }
    if (d === 'die_tilt') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_die_tilt_clearance.jpg', caption: 'Optical Microscopy Plate (40X Oblique): Die Tilt, Placement Alignment & Die-to-Die / Cavity-Wall Clearance' };
    }
    if (c && c.id === 'PC-101') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_rf_flange_eutectic.jpg', caption: 'Optical Microscopy Plate (40X Oblique): Microwave RF Flange AuSn Eutectic, Ground Vias & Ground Straps' };
    }
    if (d === 'eutectic_dewet' || d === 'fillet_height') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_eutectic_flipchip.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Eutectic Au-Si Preform Dewetting, Oxidation & Die-Attach Fillet Height' };
    }
    if (c && c.id === 'PC-103') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_diode_backside_metal.jpg', caption: 'Optical Microscopy Plate (80X Brightfield): MIL-STD-750 TM 2073 Diode Backside Metallization & Wafer-Map Exclude' };
    }
    if (c && c.id === 'PC-72') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_diode_mesa_bevel.jpg', caption: 'Optical Microscopy Plate (80X Oblique): Discrete Glass-Passivated Mesa Bevel & Junction Bead' };
    }
    if (c && c.id === 'PC-102') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_diode_die_tm2073.jpg', caption: 'Optical Microscopy Plate (120X Brightfield): MIL-STD-750 TM 2073 Diode Die Junction, Guard Ring & Top Metal' };
    }
    if (d === 'diode_cbend') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_diode_2073.jpg', caption: 'Optical Microscopy Plate (60X Oblique): MIL-STD-750 TM 2073 Discrete Diode Axial / Dumet Plug & C-Bend Contact' };
    }
    if (d === 'lid_preform') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_lid_weld_preform.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Hermetic Kovar Lid, AuSn Preform Alignment, Tack-Spot Weld & Splash' };
    }
    if (c && c.id === 'PC-84') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_header_brazed_feedthrough.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Hybrid Package Header, Brazed Feedthroughs & Seal-Ring Step' };
    }
    if (d === 'glass_seal') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_glass_metal_lead_seal.jpg', caption: 'Optical Microscopy Plate (50X Oblique): Internal Lead Posts & Glass-to-Metal Hermetic Seals' };
    }
    if (d === 'cavity_plating') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_substrate_braze_lcc.jpg', caption: 'Optical Microscopy Plate (40X Oblique): Package Cavity Floor Plating, Blistering & Pits' };
    }
    if (c && c.id === 'PC-64') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_mems_cavity.jpg', caption: 'Optical Microscopy Plate (150X Brightfield/Oblique): MEMS / Sensor Etched Cavity & Micro-Beam Release Cleanliness' };
    }
    if (d === 'stacked_die') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_stacked_die_3d.jpg', caption: 'Optical Microscopy Plate (60X Oblique): 3D Stacked-Die / Silicon Spacer Adhesion & Inter-Die Wire Clearance' };
    }
    if (d === 'multilayer_via' || d === 'mos_capacitor') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_multilayer_via_plug.jpg', caption: 'Optical Microscopy Plate (250X Brightfield): Multi-Layer / Dual-Level Metallization, Via-Plug Voids & MIM Capacitor' };
    }
    if (d === 'optical_aperture') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_optical_mems_3d.jpg', caption: 'Optical Microscopy Plate (80X Oblique): Optoelectronic / Photodiode Optical Aperture Cleanliness' };
    }
    if (c && c.id === 'PC-61') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_radhard_soi_trench.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Rad-Hard / SOI Isolation Trench & Annular-Gate Continuity' };
    }
    if (d === 'discrete_mesa') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_bipolar_igbt_mesa.jpg', caption: 'Optical Microscopy Plate (150X Brightfield): Discrete Mesa / Bipolar / IGBT Channel-Stop Ring & Junction Bevel' };
    }
    if (d === 'oxide_junction') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_diffusion_junction.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Diffusion Wells, Active Junction Boundaries & Oxide Integrity' };
    }
    if (d === 'poly_gate') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_power_mosfet_2069.jpg', caption: 'Optical Microscopy Plate (100X Brightfield): MIL-STD-750 TM 2069 Power MOSFET Poly Gate Runners, Source Bus & Guard Ring' };
    }
    if (d === 'esd_setup') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_esd_workstation.jpg', caption: 'Cleanroom Verification Plate: ANSI/ESD S20.20 Workstation Mat, Ionization & Wrist-Strap Grounding' };
    }
    if (d === 'fod_nonconductive') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_fod_nonconductive.jpg', caption: 'Optical Microscopy Plate (60X Darkfield/Oblique): Non-Conductive FOD, Lint Fibers & Flux/Chemical Residue' };
    }
    if (c && (c.id === 'PC-42' || c.id === 'PC-119')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_vacuum_bake_n2_seal.jpg', caption: 'Cleanroom Verification Plate: Vacuum Bake Oven Tray, Dry N2 Purge & Post-Clean Re-Inspection' };
    }
    if (c && (c.id === 'PC-85' || c.id === 'PC-104' || c.id === 'PC-105')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_element_eval_ead.jpg', caption: 'QA Traceability Plate: MIL-PRF-38534 Element Evaluation & Element Acquisition Document (EAD / RHA)' };
    }
    if (d === 'final_signoff') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_lot_traveler_signoff.jpg', caption: 'QA Sign-Off Plate: Final Pre-Seal Lot Traveler, Serialization Stamp & Witness Coupon' };
    }
    if (c && (c.id === 'PC-66' || c.id === 'PC-115')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_kelvin_sense_polarity.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Active/Passive Polarity, Kelvin Sense Routing & Value Marking' };
    }
    if (d === 'pin1_orientation') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_pin1_marking.jpg', caption: 'Optical Microscopy Plate (40X Oblique): Die Alignment Marks, Pin-1 Fiducial & Mask Revision Legibility' };
    }
    if (d === 'microscope_reticle') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_esd_reticle_setup.jpg', caption: 'Optical Microscopy Plate (40X): Calibrated Eyepiece Micrometer Reticle & Illumination Verification' };
    }
    if (c && c.id === 'PC-91') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_aln_bn_epoxy_fill.jpg', caption: 'Optical Microscopy Plate (50X Oblique): Hybrid Thermally Conductive / Insulating AlN / BN-Filled Epoxy' };
    }
    if (c && c.id === 'PC-97') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_mosfet_gate_moat.jpg', caption: 'Optical Microscopy Plate (180X Brightfield): Power MOSFET Gate Pad Moat, ESD Zener & Kelvin Source' };
    }
    if (c && c.id === 'PC-111') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_hybrid_resistor_network.jpg', caption: 'Optical Microscopy Plate (45X Oblique): MIL-STD-883 TM 2032 Thin/Thick-Film Resistor & Capacitor Networks' };
    }
    if (c && c.id === 'PC-76') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_hybrid_thickfilm_blisters.jpg', caption: 'Optical Microscopy Plate (80X Brightfield): Hybrid Thick-Film Conductor & Crossover Dielectric Blisters' };
    }
    if (c && c.id === 'PC-80') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_lcc_fillet_hybrid.jpg', caption: 'Optical Microscopy Plate (40X Oblique): Hybrid Discrete Package & Leadless Chip Carrier (LCC) Castellation Fillet' };
    }
    if (c && c.id === 'PC-113') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wire_cavity_wall.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Wire-to-Cavity Wall & Stepped-Tier Shelf Clearance' };
    }
    if (c && c.id === 'PC-53') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wire_unglassivated.jpg', caption: 'Optical Microscopy Plate (120X Oblique): Wire-to-Unglassivated Metallization & Substrate Crossing' };
    }
    if (c && (c.id === 'PC-83' || c.id === 'PC-94')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_die_coat_conformal.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Hybrid Silicone Die-Coat / Conformal Barrier Bubbles, Voids & Delamination' };
    }
    if (d === 'inductor_winding') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_inductor_winding.jpg', caption: 'Optical Microscopy Plate (45X Oblique): MIL-PRF-83446 / 981 Wire-Wound Chip Inductor & Transformer Lead Dress' };
    }
    if (c && (c.id === 'PC-82' || c.id === 'PC-95')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wire_staircase_jumper.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Hybrid Multi-Level Staircase Wire-Bonding, Jumpers & Z-Clearance' };
    }
    if (c && c.id === 'PC-112') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_ceramic_package_cracks.jpg', caption: 'Optical Microscopy Plate (30X Oblique): Ceramic / HTCC Package Body Cracks, Chips & Braze Runout' };
    }
    if (c && c.id === 'PC-78') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_hybrid_via_halo.jpg', caption: 'Optical Microscopy Plate (100X Brightfield): Hybrid Laser-Drilled / Punched Via Fill, Cracking & Haloing' };
    }
    if (d === 'ribbon_bond') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_rf_ribbon_bond.jpg', caption: 'Optical Microscopy Plate (80X Oblique): Gold / Aluminum Ribbon Bonding & Internal RF Matching Networks' };
    }
    if (d === 'rf_launch') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_rf_coax_launch.jpg', caption: 'Optical Microscopy Plate (40X Oblique): RF / Coaxial Feedthrough Pin & 50 Ω Microstrip Launch Gap' };
    }
    if (d === 'scribe_sliver' || (c && c.id === 'PC-108')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_scribe_line_sliver.jpg', caption: 'Optical Microscopy Plate (150X Brightfield): Scribe-Line Residual Silicon, Saw Undercutting & Bare Die Saw Kerf' };
    }
    if (c && c.id === 'PC-116') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_porcelain_rf_cap.jpg', caption: 'Optical Microscopy Plate (50X Oblique): MIL-STD-883 TM 2032 Porcelain / High-Q RF Chip Capacitors' };
    }
    if (c && c.id === 'PC-56') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_getter_rf_absorber.jpg', caption: 'Optical Microscopy Plate (30X Oblique): Moisture Getter / Particle Getter / RF Absorber Staking Attach' };
    }
    if (d === 'getter_attach') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_epoxy_staking.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Hybrid Non-Conductive Structural Staking Epoxy, Cure Uniformity & Pad Clearance' };
    }
    if (d === 'epoxy_bleedout') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_epoxy_bleedout.jpg', caption: 'Optical Microscopy Plate (60X Oblique): Epoxy Resin Bleedout Halo, Conductive Stringers & Bond-Post Contamination' };
    }
    if (c && c.id === 'PC-99') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_rf_submicron_gate.jpg', caption: 'Optical Microscopy Plate (300X Brightfield): Microwave/RF Transistors — Sub-Micron Gate & Interdigitated Fingers' };
    }
    if (d === 'gaas_airbridge' || d === 'ribbon_bond' || d === 'rf_launch') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_mmic_rf.jpg', caption: 'Optical Microscopy Plate (120X Oblique): GaAs MMIC Au Air-Bridges, Ribbon Bonds & 50 Ω Microstrip Launch' };
    }
    if (d === 'hybrid_chip_solder') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_hybrid_passives.jpg', caption: 'Optical Microscopy Plate (40X Oblique): Hybrid MLCC / Chip Resistor / Tantalum Solder & Epoxy Fillets, Skew & Cracks' };
    }
    if (d === 'thickfilm_overglaze') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_thickfilm_overglaze_trim.jpg', caption: 'Optical Microscopy Plate (80X Brightfield): Hybrid Thick-Film Resistor Overglaze & Laser-Trim Kerf' };
    }
    if (d === 'hybrid_substrate') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_hybrid_thickfilm.jpg', caption: 'Optical Microscopy Plate (60X Brightfield): Hybrid Substrate Cracks, Vias & Thick/Thin Film' };
    }
    if (c && c.id === 'PC-73') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_endcap_weld_leaddress.jpg', caption: 'Optical Microscopy Plate (45X Oblique): MIL-STD-883 TM 2032 Passive Element End-Cap Weld & Lead-Dress' };
    }
    if (d === 'passive_leach' || d === 'inductor_winding') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_passive_elements.jpg', caption: 'Optical Microscopy Plate (60X): MIL-STD-883 TM 2032 MLCC Termination Leaching, Flex Cracks & Chip Inductor Windings' };
    }
    if (d === 'discrete_clip') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_discrete_clip_sbend.jpg', caption: 'Optical Microscopy Plate (40X Oblique): MIL-STD-750 Discrete S-Bend / C-Bend Copper Clip & Ribbon Attach' };
    }
    if (d === 'power_fet_wires') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_discrete_power.jpg', caption: 'Optical Microscopy Plate (50X Oblique): MIL-STD-750 Heavy-Al Source Wires, Copper Clip & Mesa Junction Moat' };
    }
    if (d === 'ball_size' || d === 'ball_placement') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_ball_bonds.jpg', caption: 'Optical Microscopy Plate (150X Brightfield): Thermosonic Gold Ball Bond Diameter & Bond Pad Placement' };
    }
    if (d === 'wedge_heel' || d === 'wedge_tail') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wedge_heel_tail.jpg', caption: 'Optical Microscopy Plate (200X Oblique): Ultrasonic Wedge Heel Cracks & Bond Tail Length Clearance' };
    }
    if (d === 'wedge_size') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wedge_bonds.jpg', caption: 'Optical Microscopy Plate (150X): Ultrasonic Wedge / Stitch Width & Length' };
    }
    if (d === 'wire_clearance' || d === 'hybrid_clearance') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wire_routing.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Bond Wire Loop Profile, Adjacent Clearance & Die-Edge Arc' };
    }
    if (c && c.id === 'PC-67') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_substrate_header_braze.jpg', caption: 'Optical Microscopy Plate (30X Oblique): Hybrid Substrate-to-Header Braze / Epoxy & Gold Ground Strap' };
    }
    if (d === 'die_attach_fillet') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_die_attach.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Die Attach Fillet Coverage, Eutectic Wetting & Corner Voids' };
    }
    if (d === 'seal_ring') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_seal_ring_scratches.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Package Seal Ring Cleanliness, Gold Plating & Radial Scratches' };
    }
    if (d === 'fod_conductive') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_fod_sealring.jpg', caption: 'Optical Microscopy Plate (40X Darkfield/Oblique): Cavity Conductive FOD & Solder/Au Balls' };
    }
    if (d === 'die_crack_chip') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_die_edge_crack_chip.jpg', caption: 'Optical Microscopy Plate (150X Brightfield): Die Cracks, Edge Chips & Active Metallization Margin' };
    }
    if (d === 'passivation_crack' || d === 'scribe_sliver') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_passivation_cracks.jpg', caption: 'Optical Microscopy Plate (150X Brightfield/Darkfield): Passivation Crazing, Die Edge Chips, Cracks & Scribe Slivers' };
    }
    if (d === 'met_scratch' || d === 'met_bridging') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_metallization.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Die Metallization Scratches & Adjacent Trace Bridging' };
    }
    return {
      usePhoto: false,
      src: PHOTO_BASE + 'precap_metallization.jpg',
      caption: 'High-Res Optical Microscopy Simulation (' + (c.mag || '100X') + ' · ' + (c.illum || 'Brightfield') + '): ' + c.title
    };
  }

  function buildRealisticMicroscopyCanvas(c) {
    var canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 320;
    canvas.className = 'precap-photo-plate precap-canvas-plate';
    canvas.setAttribute('aria-label', c.title + ' — Optical Microscopy Reference');
    var ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    var d = c.diagram || 'met_corrosion';
    var panels = [
      { state: 'accept', label: 'ACCEPTABLE', x: 0, accent: '#22c55e' },
      { state: 'marginal', label: 'MARGINAL', x: 364, accent: '#f59e0b' },
      { state: 'fail', label: 'FAILURE', x: 728, accent: '#ef4444' }
    ];

    ctx.fillStyle = '#0a0f1c';
    ctx.fillRect(0, 0, 1080, 320);

    function drawBrushedMetal(x, y, w, h, baseA, baseB) {
      var g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, baseA);
      g.addColorStop(0.5, baseB);
      g.addColorStop(1, baseA);
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      for (var yy = y + 3; yy < y + h; yy += 4) {
        ctx.beginPath();
        ctx.moveTo(x, yy);
        ctx.lineTo(x + w, yy);
        ctx.stroke();
      }
    }

    function drawGoldBall(cx, cy, r, plague) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      if (plague) {
        ctx.beginPath();
        ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
        ctx.fillStyle = '#581c87';
        ctx.fill();
      }
      var rg = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
      rg.addColorStop(0, '#fef9c3');
      rg.addColorStop(0.35, '#facc15');
      rg.addColorStop(0.8, '#b45309');
      rg.addColorStop(1, '#713f12');
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = rg;
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(120,53,15,0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    panels.forEach(function (p) {
      var px = p.x;
      var pw = 352;
      var ph = 320;
      var isA = p.state === 'accept';
      var isM = p.state === 'marginal';
      var isF = p.state === 'fail';

      ctx.save();
      ctx.beginPath();
      ctx.rect(px, 0, pw, ph);
      ctx.clip();

      // Silicon / ceramic / gold substrate base
      var isCeramic = /epoxy|crescent|lid|rf|thinfilm|laser|diode|fillet|die_tilt|eutectic/.test(d);
      var isDarkfield = /fod|optical|ndbp|mosfet|poly|oxide/.test(d);
      var bg = ctx.createRadialGradient(px + pw / 2, 175, 20, px + pw / 2, 175, 220);
      if (isCeramic) {
        bg.addColorStop(0, '#ece6da');
        bg.addColorStop(1, '#c8bfa9');
      } else if (isDarkfield) {
        bg.addColorStop(0, '#1e293b');
        bg.addColorStop(1, '#090d16');
      } else {
        bg.addColorStop(0, '#2e3c6e');
        bg.addColorStop(0.6, '#1e284d');
        bg.addColorStop(1, '#111827');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(px, 34, pw, ph - 34);

      // Scene-specific photorealistic optical rendering
      if (d === 'ball_golfclub' || d === 'ball_plague_lift' || d === 'bond_over_probe' || d === 'tool_wear') {
        drawBrushedMetal(px + 66, 72, 220, 196, '#d1d5db', '#f3f4f6');
        ctx.strokeStyle = '#0f766e';
        ctx.lineWidth = 6;
        ctx.strokeRect(px + 66, 72, 220, 196);
        if (d === 'bond_over_probe') {
          ctx.fillStyle = isF ? '#1e293b' : '#9ca3af';
          ctx.fillRect(px + 96, 152, isA ? 26 : (isM ? 44 : 74), 22);
        }
        var bx = px + (isF && d === 'bond_over_probe' ? 148 : 176);
        drawGoldBall(bx, 170, 44, d === 'ball_plague_lift' && isF);
        var wx = (d === 'ball_golfclub' && isF) ? bx + 32 : ((d === 'ball_golfclub' && isM) ? bx + 12 : bx);
        ctx.beginPath();
        ctx.moveTo(wx, 170);
        ctx.quadraticCurveTo(wx + 40, 110, px + pw, 72);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.stroke();
        if (d === 'tool_wear' && isF) {
          ctx.beginPath();
          ctx.arc(bx + 10, 170, 22, 0, Math.PI * 2);
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      } else if (d === 'met_corrosion' || d === 'met_lifting' || d === 'step_coverage' || d === 'multilayer_via') {
        drawBrushedMetal(px + 30, 108, 292, 54, '#cbd5e1', '#f8fafc');
        drawBrushedMetal(px + 30, 194, 292, 54, '#cbd5e1', '#f8fafc');
        if (d === 'met_corrosion' && !isA) {
          ctx.fillStyle = isF ? 'rgba(248,250,252,0.88)' : 'rgba(245,158,11,0.35)';
          ctx.beginPath();
          ctx.arc(px + 176, 135, isF ? 28 : 16, 0, Math.PI * 2);
          ctx.fill();
          if (isF) {
            ctx.fillStyle = '#0f172a';
            ctx.beginPath();
            ctx.arc(px + 176, 135, 10, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (d === 'met_lifting' && isF) {
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.moveTo(px + 120, 108);
          ctx.quadraticCurveTo(px + 176, 60, px + 230, 108);
          ctx.fill();
        } else if (d === 'multilayer_via') {
          [116, 176, 236].forEach(function (vx, idx) {
            ctx.beginPath();
            ctx.arc(px + vx, 135, 14, 0, Math.PI * 2);
            ctx.fillStyle = (isF && idx === 1) ? '#0f172a' : '#64748b';
            ctx.fill();
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2;
            ctx.stroke();
          });
        }
      } else if (d === 'pad_window' || d === 'probe_damage' || d === 'oxide_junction' || d === 'poly_gate') {
        drawBrushedMetal(px + 68, 76, 216, 192, '#d1d5db', '#f3f4f6');
        var winShift = (d === 'pad_window' && isF) ? 38 : ((d === 'pad_window' && isM) ? 16 : 0);
        ctx.strokeStyle = '#0d9488';
        ctx.lineWidth = 10;
        ctx.strokeRect(px + 78 + winShift, 86, 196 - winShift, 172);
        if (d === 'probe_damage' || d === 'pad_window') {
          ctx.fillStyle = isF ? '#0f172a' : '#6b7280';
          ctx.beginPath();
          ctx.ellipse(px + 176, 170, isA ? 16 : (isM ? 28 : 48), isA ? 8 : 14, 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
        if (d === 'poly_gate' && isF) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(px + 162, 150, 28, 44);
        }
      } else if (d === 'thinfilm_resistor' || d === 'laser_trim' || d === 'mos_capacitor') {
        drawBrushedMetal(px + 34, 96, 56, 152, '#facc15', '#fef08a');
        drawBrushedMetal(px + 262, 96, 56, 152, '#facc15', '#fef08a');
        ctx.fillStyle = '#115e59';
        ctx.fillRect(px + 90, 96, 172, 152);
        if (d === 'laser_trim') {
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 12;
          ctx.beginPath();
          ctx.moveTo(px + 160, 248);
          ctx.lineTo(px + 160, 156);
          ctx.lineTo(px + 216, 156);
          ctx.stroke();
          if (isF) {
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(px + 216, 156);
            ctx.lineTo(px + 248, 120);
            ctx.stroke();
          }
        } else if (isF) {
          ctx.beginPath();
          ctx.arc(px + 176, 170, 22, 0, Math.PI * 2);
          ctx.fillStyle = '#0f172a';
          ctx.fill();
        }
      } else if (d === 'fillet_height' || d === 'die_tilt' || d === 'eutectic_dewet' || d === 'flipchip_underfill' || d === 'epoxy_stringer') {
        drawBrushedMetal(px + 28, 226, 296, 26, '#ca8a04', '#facc15');
        ctx.save();
        if (d === 'die_tilt' && isF) {
          ctx.translate(px + 176, 195);
          ctx.rotate(-0.18);
          ctx.translate(-(px + 176), -195);
        }
        drawBrushedMetal(px + 86, 146, 180, 74, '#334155', '#64748b');
        ctx.restore();
        ctx.fillStyle = (d === 'eutectic_dewet' && isF) ? '#64748b' : '#cbd5e1';
        var climb = (d === 'fillet_height' && isF) ? 138 : 186;
        ctx.beginPath();
        ctx.moveTo(px + 54, 226);
        ctx.quadraticCurveTo(px + 78, climb, px + 86, climb);
        ctx.lineTo(px + 86, 226);
        ctx.fill();
        if (d === 'epoxy_stringer' && isF) {
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(px + 266, 210);
          ctx.lineTo(px + 322, 165);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(px + 322, 195, 7, 0, Math.PI * 2);
          ctx.fillStyle = '#cbd5e1';
          ctx.fill();
        }
      } else if (d === 'wire_crossing' || d === 'wire_nick_sag' || d === 'wire_rebond' || d === 'ndbp_hook' || d === 'crescent_post') {
        drawBrushedMetal(px + 34, 96, 72, 160, '#cbd5e1', '#e2e8f0');
        drawBrushedMetal(px + 250, 96, 68, 160, '#ca8a04', '#facc15');
        if (d === 'wire_crossing' && isF) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 6;
          ctx.beginPath(); ctx.moveTo(px + 72, 126); ctx.lineTo(px + 280, 214); ctx.stroke();
          ctx.strokeStyle = '#ef4444';
          ctx.beginPath(); ctx.moveTo(px + 72, 214); ctx.lineTo(px + 280, 126); ctx.stroke();
        } else {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(px + 72, 136);
          ctx.quadraticCurveTo(px + 176, 98, px + 280, 136);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(px + 72, 206);
          if ((d === 'wire_nick_sag' || d === 'ndbp_hook') && isF) {
            ctx.lineTo(px + 168, 240);
            ctx.lineTo(px + 188, 192);
            ctx.lineTo(px + 280, 206);
          } else {
            ctx.quadraticCurveTo(px + 176, 174, px + 280, 206);
          }
          ctx.stroke();
          if (d === 'wire_rebond' && isF) {
            drawGoldBall(px + 72, 206, 16, false);
            drawGoldBall(px + 78, 202, 14, false);
          }
        }
      } else if (d === 'glass_seal' || d === 'cavity_plating' || d === 'lid_preform' || d === 'fod_nonconductive') {
        drawBrushedMetal(px + 36, 70, 280, 200, '#b45309', '#facc15');
        if (d === 'glass_seal') {
          ctx.beginPath();
          ctx.arc(px + 176, 170, 56, 0, Math.PI * 2);
          ctx.fillStyle = '#0369a1';
          ctx.fill();
          drawGoldBall(px + 176, 170, 18, false);
          if (isF) {
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(px + 194, 170); ctx.lineTo(px + 232, 170); ctx.stroke();
          }
        } else if (d === 'fod_nonconductive' && isF) {
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(px + 110, 110); ctx.quadraticCurveTo(px + 176, 190, px + 245, 140); ctx.stroke();
        } else if (isF) {
          ctx.fillStyle = '#0f172a';
          ctx.beginPath(); ctx.arc(px + 176, 170, 24, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        // ESD setup, reticle, Pin-1, optical aperture, discrete mesa, stacked die, final signoff
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px + 176, 170, 74, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(px + 102, 170); ctx.lineTo(px + 250, 170);
        ctx.moveTo(px + 176, 96); ctx.lineTo(px + 176, 244);
        ctx.stroke();
        ctx.fillStyle = p.accent;
        ctx.font = 'bold 16px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(isA ? 'PASS / VERIFIED' : (isM ? 'WATCH / MRB' : 'REJECT / HOLD'), px + 176, 276);
      }

      // Header bar + calibrated scale bar
      ctx.fillStyle = 'rgba(15,23,42,0.88)';
      ctx.fillRect(px, 0, pw, 34);
      ctx.fillStyle = p.accent;
      ctx.fillRect(px, 31, pw, 3);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.label, px + pw / 2, 22);

      // Microscope scale bar
      ctx.fillStyle = 'rgba(15,23,42,0.78)';
      ctx.fillRect(px + pw - 84, ph - 26, 74, 18);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px + pw - 74, ph - 12, 54, 2);
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillText('50 µm', px + pw - 47, ph - 16);

      ctx.restore();
    });

    return canvas;
  }

  function openPrecapLightbox(src, title) {
    var existing = document.getElementById('precapLightbox');
    if (existing) existing.parentNode.removeChild(existing);
    var overlay = el('div', 'precap-lightbox');
    overlay.id = 'precapLightbox';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    var inner = el('div', 'precap-lightbox-inner');
    var topBar = el('div', 'precap-lightbox-head');
    topBar.appendChild(el('strong', null, title));
    var closeBtn = el('button', 'precap-lightbox-close', '× Close (Esc)');
    closeBtn.type = 'button';
    function close() {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      document.removeEventListener('keydown', onKey);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    document.addEventListener('keydown', onKey);
    topBar.appendChild(closeBtn);
    inner.appendChild(topBar);
    var img = document.createElement('img');
    img.src = src;
    img.alt = title;
    img.className = 'precap-lightbox-img';
    inner.appendChild(img);
    overlay.appendChild(inner);
    document.body.appendChild(overlay);
  }

  function renderPrecapModule() {
    var root = document.getElementById('precapModuleRoot');
    if (!root) return;

    var profile = getProfileMeta(state.profileId);
    var summary = computeChecklistSummary(state.profileId, state.dispositions);
    var visible = getCriteriaForProfile(state.profileId, state.stageId, state.statusFilter, state.query, state.dispositions, state.commodityId);

    var profileSelectEl = document.getElementById('precapProfileSelect');
    if (profileSelectEl && profileSelectEl.value !== state.profileId) {
      profileSelectEl.value = state.profileId;
    }

    var profileNav = document.getElementById('precapProfileNav');
    if (profileNav) {
      profileNav.textContent = '';
      [ALL_PROFILES_META].concat(PRECAP_PROFILES).forEach(function (pm) {
        var count = getCriteriaForProfile(pm.id, 'all', 'all', '', state.dispositions).length;
        var pb = el('button', 'precap-stage-btn' + (state.profileId === pm.id ? ' is-active' : ''), pm.shortLabel + ' (' + count + ')');
        pb.type = 'button';
        pb.setAttribute('data-profile', pm.id);
        pb.setAttribute('aria-pressed', state.profileId === pm.id ? 'true' : 'false');
        pb.addEventListener('click', function () {
          state.profileId = pm.id;
          state.stageId = 'all';
          renderPrecapModule();
        });
        profileNav.appendChild(pb);
      });
    }

    // Update KPI strip
    var kpiTotal = document.getElementById('precapKpiTotal');
    var kpiPass = document.getElementById('precapKpiPass');
    var kpiMarg = document.getElementById('precapKpiMarginal');
    var kpiFail = document.getElementById('precapKpiFail');
    var kpiPct = document.getElementById('precapKpiPct');
    var kpiDisp = document.getElementById('precapKpiDisposition');
    if (kpiTotal) kpiTotal.textContent = String(summary.counts.total);
    if (kpiPass) kpiPass.textContent = String(summary.counts.pass);
    if (kpiMarg) kpiMarg.textContent = String(summary.counts.marginal);
    if (kpiFail) kpiFail.textContent = String(summary.counts.fail);
    if (kpiPct) kpiPct.textContent = summary.pct + '%';
    if (kpiDisp) {
      kpiDisp.textContent = summary.lotStatus;
      kpiDisp.className = 'precap-disp-badge ' + (
        summary.counts.fail > 0 ? 'is-fail' :
        (summary.counts.marginal > 0 && summary.counts.pending === 0 ? 'is-marginal' :
        (summary.counts.pending === 0 && summary.counts.total > 0 ? 'is-pass' : 'is-pending'))
      );
    }

    var banner = document.getElementById('precapProfileBanner');
    if (banner) {
      banner.textContent = '';
      banner.appendChild(el('strong', null, profile.spec + ' — ' + profile.tier + ': '));
      banner.appendChild(document.createTextNode(profile.summary));
    }

    // Update stage pills
    var stageNav = document.getElementById('precapStageNav');
    if (stageNav) {
      stageNav.textContent = '';
      var allBtn = el('button', 'precap-stage-btn' + (state.stageId === 'all' ? ' is-active' : ''), 'All Stages (' + summary.counts.total + ')');
      allBtn.type = 'button';
      allBtn.addEventListener('click', function () { state.stageId = 'all'; renderPrecapModule(); });
      stageNav.appendChild(allBtn);

      PRECAP_STAGES.forEach(function (st) {
        var stItems = getCriteriaForProfile(state.profileId, st.id, 'all', '', state.dispositions);
        if (!stItems.length) return;
        var stDone = stItems.filter(function (c) { return (state.dispositions[c.id] || 'pending') !== 'pending'; }).length;
        var b = el('button', 'precap-stage-btn' + (state.stageId === st.id ? ' is-active' : ''), st.shortTitle + ' (' + stDone + '/' + stItems.length + ')');
        b.type = 'button';
        b.addEventListener('click', function () { state.stageId = st.id; renderPrecapModule(); });
        stageNav.appendChild(b);
      });
    }

    // Update commodity filter pills
    var commNav = document.getElementById('precapCommodityNav');
    if (commNav) {
      commNav.textContent = '';
      PRECAP_COMMODITIES.forEach(function (cm) {
        var cmItems = getCriteriaForProfile(state.profileId, 'all', 'all', '', state.dispositions, cm.id);
        if (cm.id !== 'all' && !cmItems.length) return;
        var cb = el('button', 'precap-stage-btn' + (state.commodityId === cm.id ? ' is-active' : ''), cm.label + ' (' + cmItems.length + ')');
        cb.type = 'button';
        cb.setAttribute('data-commodity', cm.id);
        cb.setAttribute('aria-pressed', state.commodityId === cm.id ? 'true' : 'false');
        cb.addEventListener('click', function () { state.commodityId = cm.id; renderPrecapModule(); });
        commNav.appendChild(cb);
      });
    }

    // Render criteria cards
    var listWrap = document.getElementById('precapCriteriaList');
    if (!listWrap) return;
    listWrap.textContent = '';

    if (!visible.length) {
      listWrap.appendChild(el('p', 'precap-empty', 'No pre-cap inspection criteria match the current stage, status, or keyword filter.'));
      return;
    }

    visible.forEach(function (c) {
      var st = state.dispositions[c.id] || 'pending';
      var card = el('article', 'precap-card is-' + st);
      card.setAttribute('data-criterion-id', c.id);

      var head = el('div', 'precap-card-head');
      var titleGroup = el('div', 'precap-card-title-group');
      var metaRow = el('div', 'precap-card-meta');
      metaRow.appendChild(el('span', 'precap-id-badge', c.id));
      metaRow.appendChild(el('span', 'precap-ref-badge', c.ref));
      metaRow.appendChild(el('span', 'precap-mag-badge', c.mag + ' · ' + c.illum));
      titleGroup.appendChild(metaRow);
      titleGroup.appendChild(el('h3', 'precap-card-title', c.title));
      head.appendChild(titleGroup);

      var dispGroup = el('div', 'precap-disp-actions');
      [
        { key: 'pass', label: '✓ Accept' },
        { key: 'marginal', label: '⚠ Marginal' },
        { key: 'fail', label: '✕ Fail' }
      ].forEach(function (opt) {
        var btn = el('button', 'precap-disp-btn is-' + opt.key + (st === opt.key ? ' is-selected' : ''), opt.label);
        btn.type = 'button';
        btn.setAttribute('aria-pressed', st === opt.key ? 'true' : 'false');
        btn.addEventListener('click', function () {
          state.dispositions[c.id] = (state.dispositions[c.id] === opt.key) ? 'pending' : opt.key;
          renderPrecapModule();
        });
        dispGroup.appendChild(btn);
      });
      head.appendChild(dispGroup);
      card.appendChild(head);

      // Photorealistic Optical Microscopy Plate + Quantitative Callout Schematic
      var vizWrap = el('div', 'precap-visual-wrap');
      var photoMeta = getPhotoForCriterion(c);
      if (photoMeta.usePhoto) {
        var photoImg = document.createElement('img');
        photoImg.className = 'precap-photo-plate';
        photoImg.src = photoMeta.src;
        photoImg.alt = c.title + ' — Optical Microscopy Reference (Acceptable / Marginal / Failure)';
        photoImg.loading = 'lazy';
        photoImg.decoding = 'async';
        photoImg.title = 'Click to enlarge optical microscopy plate';
        photoImg.addEventListener('click', function () {
          openPrecapLightbox(photoMeta.src, c.id + ': ' + c.title);
        });
        vizWrap.appendChild(photoImg);
      } else {
        var canvasEl = buildRealisticMicroscopyCanvas(c);
        canvasEl.title = 'Click to enlarge optical microscopy plate';
        canvasEl.addEventListener('click', function () {
          openPrecapLightbox(canvasEl.toDataURL('image/png'), c.id + ': ' + c.title);
        });
        vizWrap.appendChild(canvasEl);
      }

      var caption = el('div', 'precap-photo-caption', photoMeta.caption + ' · Click image to zoom');
      var deepLink = get3dDeepLinkForCriterion(c);
      if (deepLink) {
        var sepNode = document.createTextNode(' · ');
        caption.appendChild(sepNode);
        var link3d = el('a', 'precap-3d-deeplink', 'Inspect in 3D ↗');
        link3d.href = deepLink;
        link3d.target = '_blank';
        link3d.rel = 'noopener';
        link3d.style.color = 'var(--accent, #38bdf8)';
        link3d.style.fontWeight = '600';
        link3d.style.textDecoration = 'none';
        link3d.title = 'Open this defect scenario in the interactive 3D Pre-Cap Lab';
        caption.appendChild(link3d);
      }
      vizWrap.appendChild(caption);

      var schemDetails = el('details', 'precap-schematic-details');
      schemDetails.appendChild(el('summary', null, 'View Quantitative MIL-STD Dimension Callout Schematic'));
      schemDetails.appendChild(buildCriterionVisualSvg(c));
      vizWrap.appendChild(schemDetails);
      card.appendChild(vizWrap);

      // Quantitative thresholds & inspector technique
      var details = el('div', 'precap-details-grid');
      var techBox = el('div', 'precap-detail-box');
      techBox.appendChild(el('strong', null, 'What to Look For (Inspector Technique): '));
      techBox.appendChild(document.createTextNode(c.lookFor));
      details.appendChild(techBox);

      var threshBox = el('div', 'precap-detail-box');
      threshBox.appendChild(el('strong', null, 'Cond A / Space Limit: '));
      threshBox.appendChild(document.createTextNode(c.condA + ' '));
      threshBox.appendChild(el('strong', null, 'Cond B / Mil Limit: '));
      threshBox.appendChild(document.createTextNode(c.condB));
      details.appendChild(threshBox);
      card.appendChild(details);

      // 3-column Accept / Marginal / Fail text rubric
      var rubric = el('div', 'precap-rubric-grid');
      [
        { cls: 'is-accept', label: 'Acceptable', text: c.acceptText },
        { cls: 'is-marginal', label: 'Marginal / Watch', text: c.marginalText },
        { cls: 'is-fail', label: 'Failure / Reject', text: c.failText }
      ].forEach(function (r) {
        var box = el('div', 'precap-rubric-box ' + r.cls);
        box.appendChild(el('span', 'precap-rubric-label', r.label));
        box.appendChild(el('p', null, r.text));
        rubric.appendChild(box);
      });
      card.appendChild(rubric);

      // Inspector note input
      var noteRow = el('div', 'precap-note-row');
      var noteInput = el('input', 'precap-note-input');
      noteInput.type = 'text';
      noteInput.placeholder = 'Optional inspector note / S/N / defect measurement for ' + c.id + '…';
      noteInput.value = state.notes[c.id] || '';
      noteInput.addEventListener('input', function () {
        state.notes[c.id] = noteInput.value;
        savePrecapDraft();
      });
      noteRow.appendChild(noteInput);
      card.appendChild(noteRow);

      listWrap.appendChild(card);
    });
    savePrecapDraft();
  }

  function initPrecapInspector() {
    if (state.initialized) {
      renderPrecapModule();
      return;
    }
    state.initialized = true;

    var draft = loadPrecapDraft();
    if (draft) {
      if (draft.profileId) state.profileId = draft.profileId;
      if (draft.activeStage) state.stageId = draft.activeStage;
      if (draft.activeCommodity) state.commodityId = draft.activeCommodity;
      if (draft.activeStatus) state.statusFilter = draft.activeStatus;
      if (typeof draft.query === 'string') state.query = draft.query;
      if (draft.dispositions && typeof draft.dispositions === 'object') state.dispositions = draft.dispositions;
      if (draft.notes && typeof draft.notes === 'object') state.notes = draft.notes;
      if (typeof draft.lotId === 'string') state.lotId = draft.lotId;
      if (typeof draft.inspector === 'string') state.inspector = draft.inspector;
      if (Number.isFinite(Number(draft.wireMil))) state.wireMil = Number(draft.wireMil);
    }

    var profileSelect = document.getElementById('precapProfileSelect');
    if (profileSelect) {
      profileSelect.textContent = '';
      [ALL_PROFILES_META].concat(PRECAP_PROFILES).forEach(function (p) {
        var opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.label;
        profileSelect.appendChild(opt);
      });
      profileSelect.value = state.profileId;
      profileSelect.addEventListener('change', function () {
        state.profileId = profileSelect.value;
        state.stageId = 'all';
        renderPrecapModule();
      });
    }

    var statusSelect = document.getElementById('precapStatusFilter');
    if (statusSelect) {
      statusSelect.value = state.statusFilter;
      statusSelect.addEventListener('change', function () {
        state.statusFilter = statusSelect.value;
        renderPrecapModule();
      });
    }

    var searchInput = document.getElementById('precapSearchInput');
    if (searchInput) {
      searchInput.value = state.query;
      searchInput.addEventListener('input', function () {
        state.query = searchInput.value;
        renderPrecapModule();
      });
    }

    var lotInput = document.getElementById('precapLotInput');
    if (lotInput) {
      lotInput.value = state.lotId;
      lotInput.addEventListener('input', function () {
        state.lotId = lotInput.value;
        savePrecapDraft();
      });
    }
    var inspInput = document.getElementById('precapInspectorInput');
    if (inspInput) {
      inspInput.value = state.inspector;
      inspInput.addEventListener('input', function () {
        state.inspector = inspInput.value;
        savePrecapDraft();
      });
    }

    var markStageBtn = document.getElementById('precapMarkStagePassBtn');
    if (markStageBtn) {
      markStageBtn.addEventListener('click', function () {
        var visible = getCriteriaForProfile(state.profileId, state.stageId, 'all', state.query, state.dispositions);
        visible.forEach(function (c) {
          if (!state.dispositions[c.id] || state.dispositions[c.id] === 'pending') {
            state.dispositions[c.id] = 'pass';
          }
        });
        renderPrecapModule();
      });
    }

    var resetBtn = document.getElementById('precapResetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        state.suppressDraftSave = true;
        try {
          state.profileId = 'all';
          state.stageId = 'all';
          state.commodityId = 'all';
          state.statusFilter = 'all';
          state.query = '';
          state.dispositions = {};
          state.notes = {};
          state.lotId = '';
          state.inspector = '';
          state.wireMil = 1.0;
          var profEl = document.getElementById('precapProfileSelect');
          var statEl = document.getElementById('precapStatusFilter');
          var lotEl = document.getElementById('precapLotInput');
          var inspEl = document.getElementById('precapInspectorInput');
          var qEl = document.getElementById('precapSearchInput');
          var wireEl = document.getElementById('precapWireDiamSelect');
          if (profEl) profEl.value = 'all';
          if (statEl) statEl.value = 'all';
          if (lotEl) lotEl.value = '';
          if (inspEl) inspEl.value = '';
          if (qEl) qEl.value = '';
          if (wireEl) wireEl.value = '1.0';
          clearPrecapDraft();
          renderPrecapModule();
        } finally {
          state.suppressDraftSave = false;
        }
      });
    }

    var copyMdBtn = document.getElementById('precapCopyMdBtn');
    if (copyMdBtn) {
      copyMdBtn.addEventListener('click', function () {
        var md = exportPrecapReportMarkdown(state.profileId, state.dispositions, state.notes, {
          lotId: state.lotId,
          inspector: state.inspector
        });
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(md);
        }
        copyMdBtn.textContent = 'Copied MD ✓';
        setTimeout(function () { copyMdBtn.textContent = 'Copy Report (MD)'; }, 1800);
      });
    }

    var exportCsvBtn = document.getElementById('precapExportCsvBtn');
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', function () {
        var csv = exportPrecapCsv(state.profileId, state.dispositions, state.notes);
        var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'precap-visual-checklist-' + state.profileId + '.csv';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      });
    }

    var wireSel = document.getElementById('precapWireDiamSelect');
    if (wireSel) {
      if (state.wireMil) wireSel.value = String(state.wireMil);
      wireSel.addEventListener('change', function () {
        state.wireMil = parseFloat(wireSel.value) || 1.0;
        renderWireThresholds(state.wireMil);
        savePrecapDraft();
      });
      renderWireThresholds(parseFloat(wireSel.value) || 1.0);
    }

    renderPrecapModule();
  }

  function computeWireThresholds(wireMil) {
    var d = Math.max(0.5, Number(wireMil) || 1.0);
    function fmt(mult) {
      var m = d * mult;
      return m.toFixed(2) + ' mil (' + (m * 25.4).toFixed(1) + ' µm)';
    }
    return {
      wireMil: d,
      wireUm: +(d * 25.4).toFixed(1),
      ballCondA: fmt(2.0) + ' – ' + fmt(5.0),
      ballCondB: fmt(2.0) + ' – ' + fmt(6.0),
      wedgeWidth: fmt(1.2) + ' – ' + fmt(3.0),
      wedgeLength: fmt(1.5) + ' – ' + fmt(6.0),
      tailCondA: '≤ ' + fmt(2.0),
      tailCondB: '≤ ' + fmt(3.0),
      clearCondA: '≥ ' + fmt(2.0),
      clearCondB: '≥ ' + fmt(1.0),
      fodCondA: 'Reject ≥ 0.50 mil (12.7 µm)',
      fodCondB: 'Reject ≥ 1.00 mil (25.4 µm)'
    };
  }

  function renderWireThresholds(wireMil) {
    var out = document.getElementById('precapWireCalcOut');
    if (!out) return;
    var t = computeWireThresholds(wireMil);
    out.textContent = '';
    [
      ['Wire Ø', t.wireMil.toFixed(2) + ' mil (' + t.wireUm + ' µm)'],
      ['Ball Ø (Cond A)', t.ballCondA],
      ['Ball Ø (Cond B)', t.ballCondB],
      ['Wedge Width', t.wedgeWidth],
      ['Tail Max (A / B)', t.tailCondA + ' / ' + t.tailCondB],
      ['Wire Clear (A / B)', t.clearCondA + ' / ' + t.clearCondB],
      ['Conductive FOD (A / B)', t.fodCondA + ' / ' + t.fodCondB]
    ].forEach(function (pair) {
      var pill = el('div', 'precap-wire-pill');
      pill.appendChild(el('span', null, pair[0]));
      pill.appendChild(el('strong', null, pair[1]));
      out.appendChild(pill);
    });
  }

  var PRECAP_RULEBOOK = [
    {
      title: '1. Magnification, Illumination & Inspection Sequence (TM 2010 §3.1 / TM 2017 §3.1)',
      rows: [
        ['High-Power Die Scan', '100X–200X (Cond A/K) · 75X–150X (Cond B/H)', 'Brightfield + Darkfield/DIC', '100% scan of metallization, contacts, diffusion, poly, passivation, laser trims, and bond pads BEFORE low-power assembly scan.'],
        ['Low-Power Assembly Scan', '30X–60X', 'Oblique + Brightfield + Darkfield', '100% scan of die attach fillet, epoxy bleedout, wire loops, clearances, cavity floor, seal ring, and FOD.'],
        ['Ocular Reticle Calibration', 'Calibrated 0.1 mil (2.5 µm) / 0.5 mil scale', 'Stage Micrometer', 'Verify reticle scale factor against NIST-traceable stage micrometer at shift start and objective change.']
      ]
    },
    {
      title: '2. Rebond, Rework & Repair Authorization Matrix',
      rows: [
        ['Die-Side Rebonding', 'Cond A / Class K: PROHIBITED on die', 'Cond B / Class H: Max 1 on clean pad', 'Never bond over a lifted-ball crater or existing ball; Cond B requires >=50% undisturbed pad & traveler log.'],
        ['Post-Side Rebonding', 'Cond A / Class K: Max 1 on clean post area', 'Cond B / Class H: Max 1–2 on clean post', 'Never bond on top of existing stitch/crescent; maintain >=75% (A) / >=50% (B) on post plating.'],
        ['FOD Blow-Off / Clean', 'Ionized dry N2 (<=20–30 psi)', 'Approved solvent wash ONLY pre-wire', 'After N2 blow-off, re-inspect 100% of wires and cavity for shifted loops or re-deposited FOD.']
      ]
    },
    {
      title: '3. Cross-Referenced Pre-Cap & Post-Seal MIL-STD Methods',
      rows: [
        ['TM 2011 / TM 2023', 'Bond Pull (Destructive / NDBP)', 'TM 2019', 'Die Shear Strength (witness coupon / QCI)'],
        ['TM 2012', 'Radiography (X-Ray voiding <=25–50%)', 'TM 2020', 'PIND (Particle Impact Noise Detection — 100% Class S/K)'],
        ['TM 1014', 'Hermetic Seal (Fine He + Gross Leak)', 'TM 1018', 'Internal Water-Vapor Content (RGA <=5000 ppmv H2O)']
      ]
    }
  ];

  function renderPrecapRulebook() {
    var host = document.getElementById('precapRulebook');
    if (!host) return;
    host.textContent = '';
    PRECAP_RULEBOOK.forEach(function (sec) {
      var box = el('div', 'precap-rule-section');
      box.appendChild(el('h4', 'precap-rule-title', sec.title));
      var tbl = document.createElement('table');
      tbl.className = 'cheat-sheet-table precap-rule-table';
      var tbody = document.createElement('tbody');
      sec.rows.forEach(function (r) {
        var tr = document.createElement('tr');
        r.forEach(function (cell, idx) {
          var td = document.createElement(idx === 0 ? 'th' : 'td');
          td.textContent = cell;
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      box.appendChild(tbl);
      host.appendChild(box);
    });
  }

  var _origInit = initPrecapInspector;
  initPrecapInspector = function () {
    _origInit();
    renderPrecapRulebook();
  };

  return {
    PRECAP_PROFILES: PRECAP_PROFILES,
    PRECAP_STAGES: PRECAP_STAGES,
    PRECAP_CRITERIA: PRECAP_CRITERIA,
    PRECAP_RULEBOOK: PRECAP_RULEBOOK,
    getCriteriaForProfile: getCriteriaForProfile,
    computeChecklistSummary: computeChecklistSummary,
    computeWireThresholds: computeWireThresholds,
    getPhotoForCriterion: getPhotoForCriterion,
    exportPrecapReportMarkdown: exportPrecapReportMarkdown,
    exportPrecapCsv: exportPrecapCsv,
    buildCriterionVisualSvg: buildCriterionVisualSvg,
    getDossierSnapshot: getDossierSnapshot,
    initPrecapInspector: initPrecapInspector
  };
}));
