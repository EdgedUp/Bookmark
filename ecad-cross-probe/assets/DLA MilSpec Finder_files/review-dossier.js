/*
 * DLA MilSpec Finder — PDR / CDR Review Dossier Exporter
 * Aggregates Capacitor Trade Study, PDN WCA/Monte Carlo, MIL-PRF-55342 Resistor Trade Study,
 * BOM Pedigree Audit, and Spaceflight Derating Worksheet into Markdown and vector PDF artifacts.
 */
(function (root) {
  'use strict';

  function sanitizePlain(val) {
    return String(val == null ? '' : val).replace(/\r?\n/g, ' ').trim();
  }

  function formatOhmsCompact(ohm) {
    var z = Number(ohm);
    if (!isFinite(z) || z <= 0) return '—';
    if (z >= 1) return z.toFixed(3) + ' Ω';
    return (z * 1000).toFixed(2) + ' mΩ';
  }

  function formatCapCompact(pf) {
    var v = Number(pf) || 0;
    if (v >= 1e6) return +(v / 1e6).toFixed(3) + ' µF';
    if (v >= 1e3) return +(v / 1e3).toFixed(3) + ' nF';
    return v + ' pF';
  }

  function collectDossierPayload(sources) {
    var s = sources || {};
    var metaIn = s.meta || {};
    var incIn = s.include || {};
    var include = {
      capTrade: incIn.capTrade !== false,
      pdn: incIn.pdn !== false,
      resTrade: incIn.resTrade !== false,
      bomAudit: incIn.bomAudit !== false,
      derating: incIn.derating !== false
    };

    var capSnap = s.capSnapshot || null;
    var resSnap = s.resSnapshot || null;
    var bomSnap = s.bomSnapshot || null;
    var derSnap = s.deratingSnapshot || null;

    var openRisks = [];
    var includedSections = [];

    if (include.capTrade && capSnap && capSnap.tradeReport) {
      includedSections.push('Capacitor Trade Study');
      var capRep = capSnap.tradeReport;
      if (!capRep.winner) {
        openRisks.push('Capacitor Trade Study: no qualified QPL candidate matched current constraints.');
      } else if (capRep.winner.metrics && capRep.winner.metrics.deratingStatus !== 'PASS') {
        openRisks.push('Capacitor Winner (' + capRep.winner.pin + ') derating is ' + capRep.winner.metrics.deratingStatus + '.');
      }
    }

    if (include.pdn && capSnap && capSnap.pdnResult) {
      includedSections.push('PDN Decoupling & Monte Carlo');
      var pdnW = capSnap.pdnResult.winner;
      if (pdnW && pdnW.curve && !pdnW.curve.compliant) {
        openRisks.push('PDN Winner (' + pdnW.title + ') exceeds Z_target (' + formatOhmsCompact(pdnW.curve.maxInBandZOhm) + ' vs ' + formatOhmsCompact(capSnap.pdnResult.zTargetOhm) + ').');
      }
      if (capSnap.pdnMc && capSnap.pdnMc.passYieldPct < 95) {
        openRisks.push('PDN Monte Carlo yield is ' + capSnap.pdnMc.passYieldPct + '% (<95% target).');
      }
    }

    if (include.resTrade && resSnap) {
      includedSections.push('MIL-PRF-55342 Resistor Trade Study');
      if (!resSnap.winner) {
        openRisks.push('Resistor Trade Study: no MIL-PRF-55342 candidate passed current stress/TCR limits.');
      } else if (resSnap.operatingMetrics && resSnap.operatingMetrics.deratingStatus !== 'PASS') {
        openRisks.push('Resistor PIN (' + resSnap.builderPin + ') operating derating is ' + resSnap.operatingMetrics.deratingStatus + '.');
      }
    }

    if (include.bomAudit && bomSnap && bomSnap.total > 0) {
      includedSections.push('BOM Pedigree Audit');
      if (bomSnap.flag > 0) {
        openRisks.push('BOM Pedigree Audit: ' + bomSnap.flag + ' flagged part(s) require screening waiver or replacement.');
      }
      if (bomSnap.review > 0) {
        openRisks.push('BOM Pedigree Audit: ' + bomSnap.review + ' part(s) marked REVIEW.');
      }
    }

    if (include.derating && derSnap && derSnap.result) {
      includedSections.push('Spaceflight Derating Worksheet');
      if (derSnap.stress && derSnap.stress.overall && derSnap.stress.overall !== 'pass') {
        openRisks.push('Derating Worksheet (' + derSnap.result.commodity + '): applied stress check is ' + derSnap.stress.overall.toUpperCase() + '.');
      }
    }

    var readiness = !includedSections.length
      ? 'EMPTY'
      : (openRisks.length === 0 ? 'READY FOR GATE' : 'ACTION ITEMS OPEN (' + openRisks.length + ')');

    return {
      meta: {
        program: sanitizePlain(metaIn.program) || 'Flight Avionics EEE Parts Review',
        gate: sanitizePlain(metaIn.gate) || 'PDR',
        author: sanitizePlain(metaIn.author) || 'Components / EEE Engineering',
        notes: sanitizePlain(metaIn.notes) || '',
        generatedAt: sanitizePlain(metaIn.generatedAt) || (new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC')
      },
      include: include,
      includedSections: includedSections,
      openRisks: openRisks,
      overallReadiness: readiness,
      capSnapshot: capSnap,
      resSnapshot: resSnap,
      bomSnapshot: bomSnap,
      deratingSnapshot: derSnap
    };
  }

  function mdTable(headers, rows) {
    var lines = [
      '| ' + headers.join(' | ') + ' |',
      '| ' + headers.map(function () { return '---'; }).join(' | ') + ' |'
    ];
    rows.forEach(function (r) {
      lines.push('| ' + r.map(function (c) { return String(c == null ? '' : c).replace(/\|/g, '\\|'); }).join(' | ') + ' |');
    });
    return lines.join('\n');
  }

  function buildReviewDossierMarkdown(payload) {
    var p = payload || collectDossierPayload({});
    var lines = [
      '# ' + p.meta.gate + ' EEE Parts & PDN Review Dossier — ' + p.meta.program,
      '',
      '- **Review Gate:** ' + p.meta.gate,
      '- **Author / Reviewer:** ' + p.meta.author,
      '- **Generated:** ' + p.meta.generatedAt,
      '- **Included Sections:** ' + (p.includedSections.length ? p.includedSections.join(', ') : 'None'),
      '- **Gate Readiness:** **' + p.overallReadiness + '**'
    ];
    if (p.meta.notes) lines.push('- **Program Notes:** ' + p.meta.notes);

    if (p.openRisks.length) {
      lines.push('', '## Executive Risk & Action Items', '');
      p.openRisks.forEach(function (r) { lines.push('- [ ] ' + r); });
    }

    if (p.include.capTrade && p.capSnapshot && p.capSnapshot.tradeReport) {
      var cr = p.capSnapshot.tradeReport;
      lines.push('', '## 1. Capacitor Requirement Matcher & Weighted Trade Study', '');
      lines.push('- **Target Capacitance:** ' + formatCapCompact(cr.request.targetPf) + ' (' + cr.request.matchModeLabel + ')');
      lines.push('- **Rail / Derating Tier:** ' + cr.request.railV + ' VDC · ' + cr.request.tierLabel);
      lines.push('- **Excluded Families:** ' + (cr.request.excludedSpecIds && cr.request.excludedSpecIds.length ? cr.request.excludedSpecIds.join(', ') : 'None (All 6 QPL families enabled)'));
      if (cr.winner) {
        lines.push('- **Selected Winner:** `' + cr.winner.pin + '` (Score ' + cr.winner.trade.totalScore + '/100, ' + (cr.winner.qty || 1) + '× ' + cr.winner.caseId + ')');
      }
      if (cr.candidates && cr.candidates.length) {
        lines.push('', mdTable(
          ['Rank', 'MIL-Spec PIN', 'Spec / Diel', 'Case / Qty', 'C_eff', 'Derating', 'Score'],
          cr.candidates.slice(0, 5).map(function (c) {
            return ['#' + c.rank, '`' + c.pin + '`', c.specId + ' ' + c.dielectric, c.caseId + ' (' + (c.qty || 1) + '×)', formatCapCompact(c.effCapPf), c.metrics ? (c.metrics.deratingPct + '% ' + c.metrics.deratingStatus) : '—', c.trade.totalScore];
          })
        ));
      }
    }

    if (p.include.pdn && p.capSnapshot && p.capSnapshot.pdnResult) {
      var pr = p.capSnapshot.pdnResult;
      var pw = pr.winner;
      lines.push('', '## 2. PDN Decoupling Solution, WCA & Monte Carlo Yield', '');
      lines.push('- **Rail Envelope:** ' + pr.spec.railV + ' V · ' + pr.spec.ripplePct + '% pp · ΔI ' + pr.spec.deltaIA + ' A · Z_target = **' + formatOhmsCompact(pr.zTargetOhm) + '**');
      lines.push('- **Bandwidth / Mount ESL:** ' + pr.spec.fMinKhz + ' kHz – ' + pr.spec.fMaxMhz + ' MHz · ' + pr.spec.mountEslNh + ' nH/part');
      if (pw) {
        lines.push('- **Winning Strategy:** ' + pw.title + ' (Score ' + pw.trade.totalScore + '/100 · ' + pw.totalQty + ' pcs · ' + pw.totalAreaMm2 + ' mm² · ' + (pw.totalMassG || 0) + ' g · Max H ' + (pw.maxHeightMm || 0) + ' mm)');
        lines.push('- **Nominal Max |Z(f)|:** ' + formatOhmsCompact(pw.curve.maxInBandZOhm) + ' (' + (pw.curve.compliant ? 'COMPLIANT' : 'NON-COMPLIANT') + ', margin ' + pw.curve.marginDb + ' dB)');
        if (pw.transient) {
          lines.push('- **Step-Load Droop:** ' + pw.transient.peakToPeakMv + ' mVpp (' + pw.transient.maxDroopPct + '% of rail)');
        }
        if (p.capSnapshot.pdnMc) {
          var mc = p.capSnapshot.pdnMc;
          lines.push('- **Monte Carlo (' + mc.runs + ' runs):** Yield **' + mc.passYieldPct + '%** · P50 ' + formatOhmsCompact(mc.p50MaxZOhm) + ' · P95 ' + formatOhmsCompact(mc.p95MaxZOhm) + ' · P99 ' + formatOhmsCompact(mc.p99MaxZOhm));
        }
        if (pw.bom && pw.bom.length) {
          lines.push('', mdTable(
            ['Role', 'MIL-Spec PIN', 'Spec', 'Case', 'Qty', 'C_eff', 'ESR'],
            pw.bom.map(function (b) {
              return [b.role, '`' + b.pin + '`', b.specId + ' ' + b.dielectric, b.caseId, b.qty + '×', formatCapCompact(b.effCapPf), b.esrMohm + ' mΩ'];
            })
          ));
        }
      }
    }

    if (p.include.resTrade && p.resSnapshot) {
      var rs = p.resSnapshot;
      var rm = rs.operatingMetrics || {};
      lines.push('', '## 3. MIL-PRF-55342 Chip Resistor Trade Study', '');
      lines.push('- **Target Resistance:** ' + rs.request.ohms + ' Ω ±' + rs.request.tolPct + '% · ' + (rm.totalAppliedMw != null ? rm.totalAppliedMw : (rs.request.stressVal || 25)) + ' mW @ ' + rs.request.ambC + ' °C (' + (rs.request.environment || 'vacuum') + ') · Pulse ' + rs.request.pulseMw + ' mW / ' + rs.request.pulseMs + ' ms');
      lines.push('- **Excluded TCRs:** ' + (rs.request.excludedTcrs && rs.request.excludedTcrs.length ? rs.request.excludedTcrs.join(', ') : 'None (E/H/K/M enabled)'));
      lines.push('- **Active PIN Builder:** `' + rs.builderPin + '` (' + rm.deratingStatus + ', T_hot ' + (rm.hotSpotC != null ? rm.hotSpotC : '—') + ' °C, EOL RSS ±' + (rm.eolRssPct != null ? rm.eolRssPct : rm.eolDriftPct) + '% / WC ±' + (rm.eolWorstCasePct != null ? rm.eolWorstCasePct : rm.eolDriftPct) + '%)');
      if (rs.candidates && rs.candidates.length) {
        lines.push('', mdTable(
          ['Rank', 'MIL-Spec PIN', 'Case / Topo', 'P Stress', 'T_hot', 'EOL RSS / WC', 'RF BW', 'Score'],
          rs.candidates.map(function (c) {
            return ['#' + c.rank, '`' + c.pin + '`', c.caseObj.id + ' (' + (c.qty || 1) + '× ' + (c.topology || '1x') + ')', c.metrics.pVsAllowedPct + '%', (c.metrics.hotSpotC != null ? c.metrics.hotSpotC + ' °C' : '—'), '±' + (c.metrics.eolRssPct != null ? c.metrics.eolRssPct : c.metrics.eolDriftPct) + '% / ±' + (c.metrics.eolWorstCasePct != null ? c.metrics.eolWorstCasePct : c.metrics.eolDriftPct) + '%', (c.metrics.rf ? c.metrics.rf.rfBandwidthMhz + ' MHz' : '—'), c.trade.totalScore];
          })
        ));
      }
    }

    if (p.include.bomAudit && p.bomSnapshot) {
      var bs = p.bomSnapshot;
      lines.push('', '## 4. BOM Pedigree Audit Summary', '');
      lines.push('- **Baseline:** ' + (bs.baseline || 'space').toUpperCase() + ' · **Total Unique Parts:** ' + bs.total + ' (`PASS`: ' + bs.pass + ', `REVIEW`: ' + bs.review + ', `FLAG`: ' + bs.flag + ')');
      if (bs.rows && bs.rows.length) {
        lines.push('', mdTable(
          ['Part Number', 'Status', 'Governing Spec', 'Findings'],
          bs.rows.slice(0, 15).map(function (r) {
            return ['`' + r.partNumber + '`', r.status.toUpperCase(), r.governingSpec || '—', r.findings || '—'];
          })
        ));
      }
    }

    if (p.include.derating && p.deratingSnapshot && p.deratingSnapshot.result) {
      var ds = p.deratingSnapshot;
      var dr = ds.result;
      lines.push('', '## 5. Spaceflight Derating Worksheet', '');
      lines.push('- **Commodity:** ' + dr.commodity + ' · **Assurance Level:** ' + (ds.levelLabel || '—'));
      lines.push('- **Limits:** Voltage ' + dr.vRatioPct + '% (' + (dr.maxAllowedVoltage != null ? dr.maxAllowedVoltage + ' V' : '—') + '), Power/Current ' + dr.pRatioPct + '% (' + (dr.maxAllowedPower != null ? dr.maxAllowedPower : '—') + '), Max Temp ' + dr.maxAllowedTempC + ' °C');
      if (ds.stress && ds.stress.checks && ds.stress.checks.length) {
        lines.push('- **Applied Stress Overall:** **' + ds.stress.overall.toUpperCase() + '**');
      }
    }

    lines.push('', '## 6. Gate Sign-Off Checklist', '');
    lines.push('- [ ] All MIL/NASA QPL exclusions & waivers documented for ' + p.meta.gate);
    lines.push('- [ ] PDN WCA (−55/+125 °C EOL) and Monte Carlo P99 impedance margin verified');
    lines.push('- [ ] All flagged BOM pedigree items resolved or granted EEE Parts Control Board approval');
    return lines.join('\n');
  }

  function buildReviewDossierPdfBytes(payload, PdfReport) {
    var Pdf = PdfReport || (typeof globalThis !== 'undefined' && globalThis.PdfReport);
    if (!Pdf || typeof Pdf.createPdfDoc !== 'function') return new Uint8Array(0);
    var p = payload || collectDossierPayload({});
    var doc = Pdf.createPdfDoc({
      continuationTitle: p.meta.gate + ' EEE PARTS & PDN REVIEW DOSSIER',
      continuationSub: p.meta.program + ' | ' + p.meta.generatedAt
    });
    var MARGIN = doc.MARGIN;
    var PAGE_W = doc.PAGE_W;
    var CONTENT_W = doc.CONTENT_W;
    var wrapLines = Pdf.wrapLines;
    var pdfPlain = Pdf.pdfAsciiPlain;

    doc.pushPage();
    doc.fillRect(0, 0, PAGE_W, 68, '#0f172a');
    doc.fillRect(0, 68, PAGE_W, 3, '#10b981');
    doc.drawText(pdfPlain(p.meta.gate + ' EEE PARTS & PDN REVIEW DOSSIER'), MARGIN, 25, 13.5, 'F2', '#ffffff', 'left');
    doc.drawText(pdfPlain(p.meta.program + '  |  Author: ' + p.meta.author), MARGIN, 42, 8.2, 'F1', '#cbd5e1', 'left');
    doc.drawText(pdfPlain('Generated: ' + p.meta.generatedAt + '  |  Status: ' + p.overallReadiness), MARGIN, 56, 7.5, 'F1', '#94a3b8', 'left');
    doc.curY = 82;

    function addTextLines(text, font, size, color) {
      var lines = wrapLines(pdfPlain(text), CONTENT_W - 8, size, font || 'F1');
      doc.ensureSpace(lines.length * (size + 3.2) + 4);
      lines.forEach(function (ln) {
        doc.drawText(ln, MARGIN + 4, doc.curY + size, size, font || 'F1', color || '#1e293b', 'left');
        doc.curY += size + 3.0;
      });
      doc.curY += 2;
    }

    doc.sectionHeader('Executive Gate Summary & Open Action Items');
    addTextLines('Included Sections: ' + (p.includedSections.length ? p.includedSections.join(', ') : 'None'), 'F2', 8.2, '#0f172a');
    if (p.meta.notes) addTextLines('Program Notes: ' + p.meta.notes, 'F1', 8.0, '#334155');
    if (p.openRisks.length) {
      p.openRisks.forEach(function (rk, idx) {
        addTextLines((idx + 1) + '. [ACTION] ' + rk, 'F1', 7.8, '#b91c1c');
      });
    } else {
      addTextLines('No open compliance or derating flags detected across included engineering modules.', 'F1', 8.0, '#047857');
    }

    if (p.include.capTrade && p.capSnapshot && p.capSnapshot.tradeReport) {
      var cr = p.capSnapshot.tradeReport;
      doc.sectionHeader('1. Capacitor Requirement Trade Study');
      addTextLines('Target: ' + formatCapCompact(cr.request.targetPf) + ' @ ' + cr.request.railV + ' VDC (' + cr.request.tierLabel + ')  |  Excluded: ' + (cr.request.excludedSpecIds && cr.request.excludedSpecIds.length ? cr.request.excludedSpecIds.join(', ') : 'None'), 'F1', 7.9);
      if (cr.winner) {
        addTextLines('Winner: ' + cr.winner.pin + ' (Score ' + cr.winner.trade.totalScore + '/100, ' + (cr.winner.qty || 1) + 'x ' + cr.winner.caseId + ', C_eff ' + formatCapCompact(cr.winner.effCapPf) + ')', 'F2', 8.1, '#0f172a');
      }
      (cr.candidates || []).slice(0, 5).forEach(function (c) {
        addTextLines('  #' + c.rank + '  ' + c.pin + '  [' + c.specId + ' ' + c.caseId + ']  Score ' + c.trade.totalScore + '  Derating ' + (c.metrics ? c.metrics.deratingPct + '% ' + c.metrics.deratingStatus : '-'), 'F3', 7.3, '#334155');
      });
    }

    if (p.include.pdn && p.capSnapshot && p.capSnapshot.pdnResult) {
      var pr = p.capSnapshot.pdnResult;
      var pw = pr.winner;
      doc.sectionHeader('2. PDN Decoupling, WCA & Monte Carlo Yield');
      addTextLines('Rail: ' + pr.spec.railV + 'V / ' + pr.spec.ripplePct + '% pp / dI ' + pr.spec.deltaIA + 'A  |  Z_target: ' + formatOhmsCompact(pr.zTargetOhm) + '  |  Band: ' + pr.spec.fMinKhz + ' kHz - ' + pr.spec.fMaxMhz + ' MHz', 'F1', 7.9);
      if (pw) {
        addTextLines('Winner Strategy: ' + pw.title + ' (' + pw.totalQty + ' pcs, ' + pw.totalAreaMm2 + ' mm2, ' + (pw.totalMassG || 0) + ' g, Nom |Z|_max ' + formatOhmsCompact(pw.curve.maxInBandZOhm) + ')', 'F2', 8.1);
        if (p.capSnapshot.pdnMc) {
          var mc = p.capSnapshot.pdnMc;
          addTextLines('Monte Carlo (' + mc.runs + ' runs): Yield ' + mc.passYieldPct + '%  |  P50 ' + formatOhmsCompact(mc.p50MaxZOhm) + '  |  P95 ' + formatOhmsCompact(mc.p95MaxZOhm) + '  |  P99 ' + formatOhmsCompact(mc.p99MaxZOhm), 'F1', 7.8);
        }
        (pw.bom || []).forEach(function (b) {
          addTextLines('  ' + b.qty + 'x  ' + b.pin + '  (' + b.role + ', ' + b.caseId + ', C_eff ' + formatCapCompact(b.effCapPf) + ', ESR ' + b.esrMohm + ' mOhm)', 'F3', 7.3, '#334155');
        });
      }
    }

    if (p.include.resTrade && p.resSnapshot) {
      var rs = p.resSnapshot;
      var rm = rs.operatingMetrics || {};
      doc.sectionHeader('3. MIL-PRF-55342 Resistor Trade Study & PIN Builder');
      addTextLines('Target: ' + rs.request.ohms + ' Ohm +/-' + rs.request.tolPct + '%  |  ' + (rm.totalAppliedMw != null ? rm.totalAppliedMw : (rs.request.stressVal || 25)) + ' mW @ ' + rs.request.ambC + ' deg C (' + (rs.request.environment || 'vacuum') + ')  |  Excluded TCRs: ' + (rs.request.excludedTcrs && rs.request.excludedTcrs.length ? rs.request.excludedTcrs.join(', ') : 'None'), 'F1', 7.9);
      addTextLines('Active Builder PIN: ' + rs.builderPin + '  (' + rm.deratingStatus + ', T_hot ' + (rm.hotSpotC != null ? rm.hotSpotC : '-') + 'C, EOL RSS +/-' + (rm.eolRssPct != null ? rm.eolRssPct : rm.eolDriftPct) + '%)', 'F2', 8.0);
      (rs.candidates || []).slice(0, 5).forEach(function (c) {
        addTextLines('  #' + c.rank + '  ' + c.pin + '  [' + c.caseObj.id + ' ' + (c.qty || 1) + 'x ' + (c.topology || '1x') + ' ' + c.tcrObj.code + ']  P ' + c.metrics.pVsAllowedPct + '%  T_hot ' + (c.metrics.hotSpotC != null ? c.metrics.hotSpotC : '-') + 'C  RSS +/-' + (c.metrics.eolRssPct != null ? c.metrics.eolRssPct : c.metrics.eolDriftPct) + '%  RF ' + (c.metrics.rf ? c.metrics.rf.rfBandwidthMhz : '-') + 'MHz  Score ' + c.trade.totalScore, 'F3', 7.0, '#334155');
      });
    }

    if (p.include.bomAudit && p.bomSnapshot) {
      var bs = p.bomSnapshot;
      doc.sectionHeader('4. BOM Pedigree Audit Summary');
      addTextLines('Baseline: ' + (bs.baseline || 'space').toUpperCase() + '  |  Unique Parts: ' + bs.total + '  (PASS ' + bs.pass + ', REVIEW ' + bs.review + ', FLAG ' + bs.flag + ')', 'F2', 8.0);
      (bs.rows || []).slice(0, 12).forEach(function (r) {
        addTextLines('  [' + r.status.toUpperCase() + ']  ' + r.partNumber + '  -  ' + (r.findings || r.governingSpec || ''), 'F3', 7.2, '#334155');
      });
    }

    if (p.include.derating && p.deratingSnapshot && p.deratingSnapshot.result) {
      var ds = p.deratingSnapshot;
      var dr = ds.result;
      doc.sectionHeader('5. Spaceflight Derating Worksheet');
      addTextLines('Commodity: ' + dr.commodity + '  |  Level: ' + (ds.levelLabel || '-') + '  |  V Limit: ' + dr.vRatioPct + '%  |  P/I Limit: ' + dr.pRatioPct + '%  |  Max Temp: ' + dr.maxAllowedTempC + ' deg C', 'F1', 7.9);
      if (ds.stress && ds.stress.checks && ds.stress.checks.length) {
        addTextLines('Applied Stress Overall Status: ' + ds.stress.overall.toUpperCase(), 'F2', 8.0);
      }
    }

    doc.stampFooters('DLA MilSpec Finder  |  ' + p.meta.gate + ' Review Dossier  |  Generated ' + p.meta.generatedAt);
    return doc.buildBytes();
  }

  var api = {
    collectDossierPayload: collectDossierPayload,
    buildReviewDossierMarkdown: buildReviewDossierMarkdown,
    buildReviewDossierPdfBytes: buildReviewDossierPdfBytes
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.ReviewDossier = api;
})(typeof window !== 'undefined' ? window : globalThis);
