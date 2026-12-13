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

      // #1/#2/#3 E2E Checks: VRM Planes, Detection Modes, Surface Follower, Focus Z, ROI Quantifier, Reflow Delta, Upload Scan, Polish Scrubber, BGA Grader
      commSel.value = 'qfp_soic';
      commSel.dispatchEvent(new Event('change'));
      await sleep(20);
      modeSel.value = 'qfp_active_die_delam';
      modeSel.dispatchEvent(new Event('change'));
      document.getElementById('cs3dViewCScan').click();
      await sleep(25);

      document.getElementById('cs3dVrmWiresBtn').click(); await sleep(25);
      const sigVrmWires = getPixelSig();
      document.getElementById('cs3dVrmAttachBtn').click(); await sleep(25);
      const sigVrmAttach = getPixelSig();
      document.getElementById('cs3dVrmDieBtn').click(); await sleep(20);

      document.getElementById('cs3dDetPhaseBtn').click(); await sleep(20);
      const sigDetPhase = getPixelSig();
      document.getElementById('cs3dDetAmpBtn').click(); await sleep(20);
      const sigDetAmp = getPixelSig();
      document.getElementById('cs3dDetPosBtn').click(); await sleep(20);
      const sigDetPos = getPixelSig();
      document.getElementById('cs3dDetNegBtn').click(); await sleep(20);
      const sigDetNeg = getPixelSig();
      document.getElementById('cs3dDetPhaseBtn').click(); await sleep(20);

      // Surface Follower on warped package in C-Scan and B-Scan
      document.getElementById('cs3dWarpBtn').click(); await sleep(25);
      const sigWarpNoFollow = getPixelSig();
      document.getElementById('cs3dSurfFollowBtn').click(); await sleep(25);
      const sigWarpFollowed = getPixelSig();
      document.getElementById('cs3dViewBScan').click(); await sleep(25);
      const sigBScanFollowed = getPixelSig();
      document.getElementById('cs3dSurfFollowBtn').click(); await sleep(25);
      const sigBScanClipped = getPixelSig();
      document.getElementById('cs3dWarpBtn').click(); await sleep(20);

      // Z-Axis Focus Sweep across C-Scan & 3D Tank
      document.getElementById('cs3dViewCScan').click(); await sleep(20);
      const sigFocus0 = getPixelSig();
      const focusSl = document.getElementById('cs3dFocusZSlider');
      focusSl.value = '1.1';
      focusSl.dispatchEvent(new Event('input'));
      await sleep(25);
      const sigFocus1 = getPixelSig();
      document.getElementById('cs3dView3dTank').click(); await sleep(25);
      const sig3dFocus1 = getPixelSig();
      focusSl.value = '0';
      focusSl.dispatchEvent(new Event('input'));
      await sleep(25);
      const sig3dFocus0 = getPixelSig();

      // J-STD-020F T0->T1 Reflow Delta overlay
      document.getElementById('cs3dViewCScan').click(); await sleep(20);
      const sigBeforeDelta = getPixelSig();
      document.getElementById('cs3dReflowDeltaBtn').click(); await sleep(25);
      const sigAfterDelta = getPixelSig();
      document.getElementById('cs3dReflowDeltaBtn').click(); await sleep(20);

      // Interactive ROI Void % Quantifier & Threshold change
      document.getElementById('cs3dRoiBtn').click(); await sleep(25);
      const roiSl = document.getElementById('cs3dRoiThreshSlider');
      roiSl.value = '20'; roiSl.dispatchEvent(new Event('input')); await sleep(25);
      const roiReadout20 = document.getElementById('cs3dRoiReadout')?.textContent || '';
      roiSl.value = '75'; roiSl.dispatchEvent(new Event('input')); await sleep(25);
      const roiReadout75 = document.getElementById('cs3dRoiReadout')?.textContent || '';
      const sigRoiActive = getPixelSig();

      // Custom Real Lab Scan Image Upload (offline File / DataTransfer) & Scale Bar calibration
      const tmpC = document.createElement('canvas');
      tmpC.width = 64; tmpC.height = 64;
      const tCtx2 = tmpC.getContext('2d');
      tCtx2.fillStyle = '#0f172a'; tCtx2.fillRect(0, 0, 64, 64);
      tCtx2.fillStyle = '#e11d48'; tCtx2.fillRect(18, 18, 28, 28);
      const blob = await new Promise((res) => tmpC.toBlob(res, 'image/png'));
      const file = new File([blob], 'lab-scan-test.png', { type: 'image/png' });
      const dt = new DataTransfer();
      dt.items.add(file);
      const upInp = document.getElementById('cs3dUploadImgInput');
      upInp.files = dt.files;
      upInp.dispatchEvent(new Event('change'));
      for (let w = 0; w < 20; w += 1) {
        if (getComputedStyle(document.getElementById('cs3dClearUploadBtn')).display !== 'none') break;
        await sleep(25);
      }
      const clearBtnVisible = getComputedStyle(document.getElementById('cs3dClearUploadBtn')).display !== 'none';
      const sigUploadedScan = getPixelSig();
      const scaleInp = document.getElementById('cs3dScaleUmInput');
      scaleInp.value = '2500';
      scaleInp.dispatchEvent(new Event('input'));
      await sleep(25);
      const sigUploadedScaled = getPixelSig();
      document.getElementById('cs3dClearUploadBtn').click(); await sleep(25);
      const clearBtnHiddenAfter = getComputedStyle(document.getElementById('cs3dClearUploadBtn')).display === 'none';
      document.getElementById('cs3dRoiBtn').click(); await sleep(20);

      // Metallographic Polish-Plane Scrubber on Dye Confirmation
      document.getElementById('cs3dViewDyeConfirm').click(); await sleep(25);
      const polSl = document.getElementById('cs3dPolishSlider');
      polSl.value = '10'; polSl.dispatchEvent(new Event('input')); await sleep(25);
      const sigPol10 = getPixelSig();
      polSl.value = '50'; polSl.dispatchEvent(new Event('input')); await sleep(25);
      const sigPol50 = getPixelSig();
      polSl.value = '92'; polSl.dispatchEvent(new Event('input')); await sleep(25);
      const sigPol92 = getPixelSig();

      // Interactive IPC-TM-650 2.4.53 BGA Dye & Pull Fracture Grader
      commSel.value = 'pbga_lga';
      commSel.dispatchEvent(new Event('change'));
      await sleep(20);
      modeSel.value = 'pbga_dye_and_pull_crater';
      modeSel.dispatchEvent(new Event('change'));
      await sleep(25);
      const bgaBarVisible = getComputedStyle(document.getElementById('cs3dBgaGraderBar')).display !== 'none';
      const sigBgaBefore = getPixelSig();
      const bgaSummaryBefore = document.getElementById('cs3dBgaSummary')?.textContent || '';
      const bgaType = document.getElementById('cs3dBgaTypeSelect');
      const bgaCov = document.getElementById('cs3dBgaCovSelect');
      bgaType.value = '5'; bgaType.dispatchEvent(new Event('change'));
      bgaCov.value = '25'; bgaCov.dispatchEvent(new Event('change'));
      await sleep(25);
      const sigBgaAfter = getPixelSig();
      const bgaSummaryAfter = document.getElementById('cs3dBgaSummary')?.textContent || '';

      // Slider Tooltip Popover, Live Frequency Impact (20 vs 220 MHz), Rainbow Palette, FA Preset Loader, Line Profile & Export PNG
      commSel.value = 'qfp_soic';
      commSel.dispatchEvent(new Event('change'));
      await sleep(20);
      modeSel.value = 'qfp_active_die_delam';
      modeSel.dispatchEvent(new Event('change'));
      document.getElementById('cs3dViewCScan').click();
      await sleep(25);

      document.getElementById('cs3dTipBtn_freqMhz').click();
      await sleep(20);
      const tipPop = document.getElementById('cs3dTooltipPopover');
      const tooltipVisible = Boolean(tipPop && getComputedStyle(tipPop).display !== 'none');
      const tipTextInitial = tipPop?.textContent || '';

      const freqSl = document.getElementById('cs3dFreqSlider');
      freqSl.value = '20'; freqSl.dispatchEvent(new Event('input')); await sleep(25);
      const sigFreq20 = getPixelSig();
      const hint20 = document.getElementById('cs3dFreqTradeHint')?.textContent || '';
      const tipText20 = tipPop?.textContent || '';

      freqSl.value = '220'; freqSl.dispatchEvent(new Event('input')); await sleep(25);
      const sigFreq220 = getPixelSig();
      const hint220 = document.getElementById('cs3dFreqTradeHint')?.textContent || '';
      const tipText220 = tipPop?.textContent || '';
      document.getElementById('cs3dTipBtn_freqMhz').click(); // unpin close
      await sleep(20);

      const palSel = document.getElementById('cs3dPaletteSelect');
      palSel.value = 'sonoscan_rainbow'; palSel.dispatchEvent(new Event('change')); await sleep(25);
      const sigRainbow = getPixelSig();
      palSel.value = 'phase_red'; palSel.dispatchEvent(new Event('change')); await sleep(20);

      const presetSel = document.getElementById('cs3dPresetSelect');
      presetSel.value = 'preset_fc_bumps';
      presetSel.dispatchEvent(new Event('change'));
      await sleep(25);
      const presetComm = commSel.value;
      const presetMode = modeSel.value;

      document.getElementById('cs3dOscModeProfile').click();
      await sleep(25);
      const profileBadge = document.getElementById('cs3dAScanBadge')?.textContent || '';
      const profilePolyPts = document.querySelector('#cs3dAScanSvg polyline')?.getAttribute('points') || '';
      document.getElementById('cs3dOscModeRf').click();
      await sleep(20);

      document.getElementById('cs3dExportPngBtn').click();
      await sleep(20);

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
        vrmDistinct: sigVrmWires.sum !== sigVrmAttach.sum,
        detModesDistinct: sigDetPhase.sum !== sigDetAmp.sum && sigDetAmp.sum !== sigDetPos.sum && sigDetPos.sum !== sigDetNeg.sum,
        surfFollowerChanged: sigWarpFollowed.sum !== sigWarpNoFollow.sum && sigBScanFollowed.sum !== sigBScanClipped.sum,
        focusChanged: sigFocus1.sum !== sigFocus0.sum && sig3dFocus1.sum !== sig3dFocus0.sum,
        reflowDeltaChanged: sigAfterDelta.sum !== sigBeforeDelta.sum,
        roiHasPct: /%/.test(roiReadout20),
        roiThreshChanged: roiReadout20 !== roiReadout75 && sigRoiActive.sum > 0,
        customUploadWorked: clearBtnVisible && sigUploadedScan.sum !== sigRoiActive.sum && sigUploadedScaled.sum !== sigUploadedScan.sum && clearBtnHiddenAfter,
        polishDistinct: sigPol10.sum !== sigPol50.sum && sigPol50.sum !== sigPol92.sum,
        bgaGraderWorked: bgaBarVisible && sigBgaAfter.sum !== sigBgaBefore.sum && bgaSummaryAfter !== bgaSummaryBefore,
        tooltipWorked: tooltipVisible && /Pros/i.test(tipTextInitial) && /Cons/i.test(tipTextInitial) && tipText20 !== tipText220,
        freqSweepWorked: sigFreq20.sum !== sigFreq220.sum && hint20 !== hint220,
        rainbowChanged: sigRainbow.sum !== sigFreq220.sum,
        presetWorked: presetComm === 'flipchip' && presetMode === 'fc_bump_void_bridging',
        profileWorked: /PROFILE/i.test(profileBadge) && profilePolyPts.length > 20,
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
    assert.equal(result.vrmDistinct, true);
    assert.equal(result.detModesDistinct, true);
    assert.equal(result.surfFollowerChanged, true);
    assert.equal(result.focusChanged, true);
    assert.equal(result.reflowDeltaChanged, true);
    assert.equal(result.roiHasPct, true);
    assert.equal(result.roiThreshChanged, true);
    assert.equal(result.customUploadWorked, true);
    assert.equal(result.polishDistinct, true);
    assert.equal(result.bgaGraderWorked, true);
    assert.equal(result.tooltipWorked, true);
    assert.equal(result.freqSweepWorked, true);
    assert.equal(result.rainbowChanged, true);
    assert.equal(result.presetWorked, true);
    assert.equal(result.profileWorked, true);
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
