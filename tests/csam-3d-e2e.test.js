'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { findChromeBinary, startStaticServer, launchCdpSession } = require('./helpers/chrome-cdp');

const rootDir = path.resolve(__dirname, '..');
const chromeBin = findChromeBinary();

test('Headless Chrome E2E: Live 3D C-SAM Acoustic Microscopy & Dye-Penetrant Confirmation Lab', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'csam-3d-lab.html' });
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/csam-3d-lab.html`,
      targetPredicate: (p) => p.type === 'page' && p.url.includes('csam-3d-lab.html'),
      readySelector: '#cs3dCanvas'
    });
    const { evalJs, waitFor, runtimeErrors } = session;

    await waitFor(`(() => { const c = document.getElementById('cs3dCanvas'); return Boolean(c && c.getContext('2d') && document.getElementById('cs3dModeSelect')); })()`);

    const result = await evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const canvas = document.getElementById('cs3dCanvas');
      const getPixelSig = () => {
        const g = canvas.getContext('2d');
        const d = g.getImageData(0, 0, canvas.width, canvas.height).data;
        let sum = 0;
        let nonUniform = 0;
        for (let i = 0; i < d.length; i += 24) {
          sum += d[i] + d[i + 1] + d[i + 2];
          if (d[i] > 18 || d[i + 1] > 28 || d[i + 2] > 42) nonUniform += 1;
        }
        return { sum, nonUniform };
      };

      const sig3d = getPixelSig();
      const ascanDefectBadge = document.getElementById('cs3dAScanBadge')?.textContent || '';
      const ascanDefectPts = document.querySelector('#cs3dAScanSvg polyline')?.getAttribute('points') || '';

      // Probe Clean Bonded Reference vs Suspect Defect & verify live A-Scan phase badge switch
      document.getElementById('cs3dProbeBondedBtn').click();
      await sleep(25);
      const ascanBondedBadge = document.getElementById('cs3dAScanBadge')?.textContent || '';
      const ascanBondedPts = document.querySelector('#cs3dAScanSvg polyline')?.getAttribute('points') || '';

      document.getElementById('cs3dProbeDefectBtn').click();
      await sleep(25);

      // Cycle across all 5 view modes (3d_tank -> c_scan -> t_scan -> b_scan -> dye_confirm)
      document.getElementById('cs3dViewCScan').click(); await sleep(30); const sigCScan = getPixelSig();
      document.getElementById('cs3dViewTScan').click(); await sleep(30); const sigTScan = getPixelSig();
      document.getElementById('cs3dViewBScan').click(); await sleep(30); const sigBScan = getPixelSig();
      document.getElementById('cs3dViewDyeConfirm').click(); await sleep(30); const sigDye = getPixelSig();

      // Test Backside Flip 180 deg trap on QFP Popcorn Crack
      const commSel = document.getElementById('cs3dCommoditySelect');
      const modeSel = document.getElementById('cs3dModeSelect');
      modeSel.value = 'qfp_backside_popcorn';
      modeSel.dispatchEvent(new Event('change'));
      await sleep(25);
      document.getElementById('cs3dSideTopBtn').click();
      await sleep(25);
      const popcornTopVerdict = document.getElementById('cs3dVerdictBox')?.textContent || '';
      document.getElementById('cs3dSideBackBtn').click();
      await sleep(25);
      const popcornBackBadge = document.getElementById('cs3dAScanBadge')?.textContent || '';

      // Cycle remaining 6 commodities & confirm non-blank canvas rendering
      document.getElementById('cs3dViewCScan').click();
      await sleep(20);
      const commIds = ['qfn_epad', 'pbga_lga', 'flipchip', 'power_die', 'mlcc_cer', 'hermetic_lid'];
      const commSigs = {};
      for (const cid of commIds) {
        commSel.value = cid;
        commSel.dispatchEvent(new Event('change'));
        await sleep(30);
        commSigs[cid] = getPixelSig().nonUniform;
      }

      // Test TM 2030 Quadrants toggle, UV Lamp Full mode, LUT change & Exports
      document.getElementById('cs3dQuadrantBtn').click();
      await sleep(20);
      const quadSig = getPixelSig();
      document.getElementById('cs3dUvToggleBtn').click();
      await sleep(25);
      const uvSig = getPixelSig();

      document.getElementById('cs3dExportMdBtn').click();
      document.getElementById('cs3dExportCsvBtn').click();

      // Exercise all 6 Engineering Mastery Hub tabs
      document.getElementById('cs3dTabBtnEquipment').click(); await sleep(20);
      const equipCards = document.querySelectorAll('#cs3dGuidePanel .cs3d-tut-card').length;

      document.getElementById('cs3dTabBtnDye').click(); await sleep(20);
      const dyeStepsCount = document.querySelectorAll('#cs3dGuidePanel .cs3d-dye-stepper button').length;
      const dyeSvgOk = Boolean(document.querySelector('#cs3dGuidePanel svg.cs3d-dye-svg'));
      const dyeTruthRows = document.querySelectorAll('#cs3dGuidePanel tbody tr').length;

      document.getElementById('cs3dTabBtnCalc').click(); await sleep(20);
      const calcCards = document.querySelectorAll('#cs3dGuidePanel .cs3d-calc-card').length;

      document.getElementById('cs3dTabBtnSpecs').click(); await sleep(20);
      const specInp = document.getElementById('cs3dSpecSearch');
      specInp.value = '2030';
      specInp.dispatchEvent(new Event('input'));
      await sleep(20);
      const filteredSpecRows = document.querySelectorAll('#cs3dGuidePanel tbody tr').length;

      document.getElementById('cs3dTabBtnArtifacts').click(); await sleep(20);
      const artCards = document.querySelectorAll('#cs3dGuidePanel .cs3d-tut-card').length;

      // Exercise hyper-realistic upgrades: Realism tiers, Split Golden Wipe, Soak, Bubbles, Loupe, Caliper, Golden Ref, FFT, Warpage, Dye Chem
      commSel.value = 'qfp_soic';
      commSel.dispatchEvent(new Event('change'));
      await sleep(25);
      modeSel.value = 'qfp_active_die_delam';
      modeSel.dispatchEvent(new Event('change'));
      document.getElementById('cs3dViewCScan').click();
      await sleep(25);

      document.getElementById('cs3dRealismObvious').click(); await sleep(25);
      const sigObvious = getPixelSig();
      document.getElementById('cs3dRealismExpert').click(); await sleep(25);
      const sigExpert = getPixelSig();
      document.getElementById('cs3dRealismRealistic').click(); await sleep(25);

      const sigBeforeCompare = getPixelSig();
      document.getElementById('cs3dCompareBtn').click(); await sleep(25);
      const compareBarVisible = getComputedStyle(document.getElementById('cs3dCompareBar')).display !== 'none';
      const cmpSlider = document.getElementById('cs3dCompareSlider');
      cmpSlider.value = '75';
      cmpSlider.dispatchEvent(new Event('input'));
      await sleep(25);
      const sigAfterCompare = getPixelSig();
      document.getElementById('cs3dCompareBtn').click(); await sleep(20);

      modeSel.value = 'qfp_leadframe_surface';
      modeSel.dispatchEvent(new Event('change'));
      document.getElementById('cs3dAutoTuneBtn').click();
      await sleep(25);
      const sigDrySurface = getPixelSig();
      const soakSl = document.getElementById('cs3dSoakSlider');
      soakSl.value = '40';
      soakSl.dispatchEvent(new Event('input'));
      await sleep(25);
      const sigSoak40 = getPixelSig();
      soakSl.value = '0';
      soakSl.dispatchEvent(new Event('input'));
      await sleep(20);

      const sigPreBubble = getPixelSig();
      document.getElementById('cs3dBubblesBtn').click(); await sleep(25);
      const sigBubbles = getPixelSig();
      document.getElementById('cs3dBubblesBtn').click(); await sleep(20);

      const sigPreLoupe = getPixelSig();
      document.getElementById('cs3dLoupeBtn').click(); await sleep(25);
      const sigLoupe = getPixelSig();
      document.getElementById('cs3dLoupeBtn').click(); await sleep(20);

      const sigPreCaliper = getPixelSig();
      document.getElementById('cs3dCaliperBtn').click(); await sleep(25);
      const sigCaliper = getPixelSig();
      document.getElementById('cs3dCaliperBtn').click(); await sleep(20);

      document.getElementById('cs3dGoldenRefBtn').click(); await sleep(20);
      const goldenPolyCount = document.querySelectorAll('#cs3dAScanSvg polyline').length;
      document.getElementById('cs3dGoldenRefBtn').click(); await sleep(20);

      document.getElementById('cs3dOscModeFft').click(); await sleep(20);
      const fftBadge = document.getElementById('cs3dAScanBadge')?.textContent || '';
      const fftPolyCount = document.querySelectorAll('#cs3dAScanSvg polyline').length;
      document.getElementById('cs3dOscModeRf').click(); await sleep(20);

      document.getElementById('cs3dViewBScan').click(); await sleep(25);
      const sigFlatBScan = getPixelSig();
      document.getElementById('cs3dWarpBtn').click(); await sleep(25);
      const sigWarpedBScan = getPixelSig();
      document.getElementById('cs3dWarpBtn').click(); await sleep(20);

      document.getElementById('cs3dViewDyeConfirm').click(); await sleep(25);
      const sigDyeGreen = getPixelSig();
      document.getElementById('cs3dDyeChemBtn').click(); await sleep(25);
      const sigDyeRed = getPixelSig();

      // Test Blind Audit workflow
      document.getElementById('cs3dBlindBtn').click();
      await sleep(25);
      const modeDisabledInBlind = Boolean(modeSel.disabled);
      document.getElementById('cs3dBlindRejectBtn').click();
      await sleep(25);
      const blindStatus = document.getElementById('cs3dBlindStatus')?.textContent || '';

      const pageText = document.getElementById('csam3dRoot')?.textContent || '';
      const hasUndefined = /\bundefined\b/i.test(pageText);

      return {
        canvasOk: Boolean(canvas && canvas.width > 0 && canvas.height > 0),
        nonUniform3d: sig3d.nonUniform,
        ascanDefectInv: /180°/.test(ascanDefectBadge),
        ascanBondedPos: /POSITIVE/i.test(ascanBondedBadge),
        ascanChanged: ascanDefectPts !== ascanBondedPts,
        viewsDistinct: sigCScan.sum !== sig3d.sum && sigTScan.sum !== sigCScan.sum && sigBScan.sum !== sigTScan.sum && sigDye.sum !== sigBScan.sum,
        popcornShadowFlag: /BACKSIDE/i.test(popcornTopVerdict),
        popcornBackInv: /180°/.test(popcornBackBadge),
        commSigs,
        quadSigSum: quadSig.sum,
        uvSigSum: uvSig.sum,
        equipCards,
        dyeStepsCount,
        dyeSvgOk,
        dyeTruthRows,
        calcCards,
        filteredSpecRows,
        artCards,
        realismChanged: sigObvious.sum !== sigExpert.sum,
        compareBarVisible,
        compareChanged: sigAfterCompare.sum !== sigBeforeCompare.sum,
        soakChanged: sigSoak40.sum !== sigDrySurface.sum,
        bubblesChanged: sigBubbles.sum !== sigPreBubble.sum,
        loupeChanged: sigLoupe.sum !== sigPreLoupe.sum,
        caliperChanged: sigCaliper.sum !== sigPreCaliper.sum,
        goldenPolyCount,
        fftBadgeOk: /FFT/i.test(fftBadge),
        fftPolyCount,
        warpChanged: sigWarpedBScan.sum !== sigFlatBScan.sum,
        dyeChemChanged: sigDyeRed.sum !== sigDyeGreen.sum,
        modeDisabledInBlind,
        blindStatusLen: blindStatus.length,
        hasUndefined
      };
    })()`);

    assert.deepEqual(runtimeErrors, [], `Unexpected browser errors: ${runtimeErrors.join('; ')}`);
    assert.equal(result.canvasOk, true);
    assert.ok(result.nonUniform3d > 500, `Expected non-blank 3D C-SAM tank canvas, got ${result.nonUniform3d}`);
    assert.equal(result.ascanDefectInv, true);
    assert.equal(result.ascanBondedPos, true);
    assert.equal(result.ascanChanged, true);
    assert.equal(result.viewsDistinct, true);
    assert.equal(result.popcornShadowFlag, true);
    assert.equal(result.popcornBackInv, true);
    Object.entries(result.commSigs).forEach(([cid, cnt]) => {
      assert.ok(cnt > 250, `Expected non-blank C-Scan canvas for ${cid}, got ${cnt}`);
    });
    assert.ok(result.quadSigSum > 0 && result.uvSigSum > 0);
    assert.equal(result.equipCards, 6);
    assert.equal(result.dyeStepsCount, 6);
    assert.equal(result.dyeSvgOk, true);
    assert.equal(result.dyeTruthRows, 4);
    assert.equal(result.calcCards, 6);
    assert.ok(result.filteredSpecRows >= 3 && result.filteredSpecRows < 15);
    assert.equal(result.artCards, 7);
    assert.equal(result.realismChanged, true);
    assert.equal(result.compareBarVisible, true);
    assert.equal(result.compareChanged, true);
    assert.equal(result.soakChanged, true);
    assert.equal(result.bubblesChanged, true);
    assert.equal(result.loupeChanged, true);
    assert.equal(result.caliperChanged, true);
    assert.ok(result.goldenPolyCount >= 2);
    assert.equal(result.fftBadgeOk, true);
    assert.equal(result.fftPolyCount, 2);
    assert.equal(result.warpChanged, true);
    assert.equal(result.dyeChemChanged, true);
    assert.equal(result.modeDisabledInBlind, true);
    assert.ok(result.blindStatusLen > 0);
    assert.equal(result.hasUndefined, false);

    const csTheme = await evalJs(`(() => {
      const before = document.documentElement.getAttribute('data-theme');
      document.getElementById('cs3dThemeToggle').click();
      return {
        before,
        after: document.documentElement.getAttribute('data-theme'),
        stored: localStorage.getItem('dla-milspec-theme-v1')
      };
    })()`);
    assert.equal(csTheme.after, csTheme.before === 'dark' ? 'light' : 'dark');
    assert.equal(csTheme.stored, csTheme.after);
  } finally {
    if (session) await session.close();
    server.close();
  }
});
