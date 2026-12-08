'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { findChromeBinary, startStaticServer, launchCdpSession } = require('./helpers/chrome-cdp');

const rootDir = path.resolve(__dirname, '..');
const chromeBin = findChromeBinary();

test('Headless Chrome E2E: Live 3D Wire-Bond Pull & Ball-Shear Mechanics Lab', {
  skip: !chromeBin && 'No Chrome/Chromium binary available'
}, async () => {
  const { server, port } = await startStaticServer(rootDir, { defaultFile: 'wirebond-3d-lab.html' });
  let session = null;
  try {
    session = await launchCdpSession({
      chromeBin,
      url: `http://127.0.0.1:${port}/wirebond-3d-lab.html`,
      targetPredicate: (p) => p.type === 'page' && p.url.includes('wirebond-3d-lab.html'),
      readySelector: '#wb3dCanvas'
    });
    const { evalJs, waitFor, runtimeErrors } = session;

    await waitFor(`(() => { const c = document.getElementById('wb3dCanvas'); return Boolean(c && c.getContext('2d') && document.getElementById('wb3dHookPosSlider')); })()`);

    const result = await evalJs(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const canvas = document.getElementById('wb3dCanvas');
      const sampleCanvasStats = () => {
        const g = canvas.getContext('2d');
        const data = g.getImageData(0, 0, canvas.width, canvas.height).data;
        let nonDark = 0;
        let brightAccent = 0;
        for (let i = 0; i < data.length; i += 16) {
          const r = data[i], gr = data[i + 1], b = data[i + 2];
          if (r > 26 || gr > 26 || b > 34) nonDark += 1;
          if (r > 130 || gr > 130 || b > 150) brightAccent += 1;
        }
        return { total: Math.ceil(data.length / 16), nonDark, brightAccent };
      };
      const initialPixels = sampleCanvasStats();
      const initialKpi = document.getElementById('wb3dKpiGrid')?.textContent || '';
      const initialHook = document.getElementById('wb3dHookPosSlider')?.value || '';

      // Change hook position and verify telemetry & canvas pixels update
      const hookSl = document.getElementById('wb3dHookPosSlider');
      hookSl.value = '75';
      hookSl.dispatchEvent(new Event('input'));
      await sleep(30);
      const offSpecKpi = document.getElementById('wb3dKpiGrid')?.textContent || '';
      const movedPixels = sampleCanvasStats();

      // Reset to MIL-STD-883 default apex
      document.getElementById('wb3dMilDefaultBtn').click();
      await sleep(30);
      const resetHook = document.getElementById('wb3dHookPosSlider')?.value || '';

      // Switch configuration to Heavy Al Power
      const cfgSel = document.getElementById('wb3dConfigSelect');
      cfgSel.value = 'heavy_al_power';
      cfgSel.dispatchEvent(new Event('change'));
      await sleep(40);
      const powerKpi = document.getElementById('wb3dKpiGrid')?.textContent || '';

      // Run animated destructive pull test
      document.getElementById('wb3dRunTestBtn').click();
      await sleep(1450);
      const chartText = document.getElementById('wb3dForceChart')?.textContent || '';
      const hasFbdSvg = Boolean(document.querySelector('#wb3dFbdCard svg'));
      const hasForensicSvg = Boolean(document.querySelector('#wb3dForensicCard svg'));

      // Run 10-wire lot pull (animated ~1.0s) & export MD/CSV
      document.getElementById('wb3dLotBtn').click();
      await sleep(1250);
      const lotText = document.getElementById('wb3dLotBox')?.textContent || '';
      const lotBars = document.querySelectorAll('#wb3dLotBarSvg rect').length;
      document.getElementById('wb3dExportMdBtn').click();
      const expMdTxt = document.getElementById('wb3dExportFeedback')?.textContent || '';
      document.getElementById('wb3dExportCsvBtn').click();
      const expCsvTxt = document.getElementById('wb3dExportFeedback')?.textContent || '';

      // Switch to NDPT TM 2023 mode & run elastic proof test
      document.getElementById('wb3dModeNdptBtn').click();
      await sleep(40);
      document.getElementById('wb3dRunTestBtn').click();
      await sleep(1300);
      const ndptVerdict = document.getElementById('wb3dVerdictBox')?.textContent || '';

      // Trigger Bond Formation animation briefly
      document.getElementById('wb3dFormAnimBtn').click();
      await sleep(120);

      // Toggle Mystery Challenge mode & submit a diagnosis
      document.getElementById('wb3dMysteryBtn').click();
      await sleep(40);
      const scenDisabled = Boolean(document.getElementById('wb3dScenarioSelect')?.disabled);
      document.getElementById('wb3dMysterySubmitBtn').click();
      await sleep(30);
      const mystStatus = document.getElementById('wb3dMysteryStatus')?.textContent || '';
      document.getElementById('wb3dMysteryBtn').click();
      await sleep(30);

      // Select Staggered Dual-Row (PdCu), toggle Die Cutaway, SEM-BSE, Thermal Cycles & Process Tuner
      cfgSel.value = 'staggered_dual_row';
      cfgSel.dispatchEvent(new Event('change'));
      await sleep(30);
      document.getElementById('wb3dCutawayBtn').click();
      document.getElementById('wb3dForensicModeBtn').click();
      await sleep(30);
      const forensicSemText = document.getElementById('wb3dForensicCard')?.textContent || '';

      const tcSl = document.getElementById('wb3dThermalCyclesSlider');
      tcSl.value = '1500';
      tcSl.dispatchEvent(new Event('input'));
      await sleep(20);

      document.getElementById('wb3dTunerToggleBtn').click();
      await sleep(20);
      const usSl = document.getElementById('wb3dUsPowerSlider');
      usSl.value = '130';
      usSl.dispatchEvent(new Event('input'));
      await sleep(30);
      const tunerCraterText = document.getElementById('wb3dTunerStatus')?.textContent || '';

      // Verify SEM & EDS Bond-Lift Forensic Panel & switch to Cu-Al Halogen Corrosion
      const semSel = document.getElementById('wb3dSemModeSelect');
      const hasEdsSvg = Boolean(document.getElementById('wb3dEdsSvg'));
      if (semSel) {
        semSel.value = 'cu_halogen_corrosion';
        semSel.dispatchEvent(new Event('change'));
        await sleep(30);
      }
      const semPanelText = document.getElementById('wb3dSemPanel')?.textContent || '';
      const semMatrixRows = document.querySelectorAll('#wb3dSemPanel tbody tr').length;

      // Switch to Ball Shear mode & test low ram height artifact
      document.getElementById('wb3dModeShearBtn').click();
      await sleep(40);
      const ramSl = document.getElementById('wb3dRamHeightSlider');
      ramSl.value = '1.5';
      ramSl.dispatchEvent(new Event('input'));
      await sleep(30);
      const shearVerdict = document.getElementById('wb3dVerdictBox')?.textContent || '';
      const shearPixels = sampleCanvasStats();

      return {
        canvasOk: Boolean(canvas && canvas.width > 0 && canvas.height > 0),
        initialNonDarkRatio: initialPixels.nonDark / Math.max(1, initialPixels.total),
        initialBrightAccent: initialPixels.brightAccent,
        pixelsChangedOnHookMove: movedPixels.nonDark !== initialPixels.nonDark || movedPixels.brightAccent !== initialPixels.brightAccent,
        shearNonDarkRatio: shearPixels.nonDark / Math.max(1, shearPixels.total),
        initialHook,
        resetHook,
        kpiChanged: initialKpi !== offSpecKpi,
        powerChanged: powerKpi !== initialKpi,
        chartHasRupture: /Rupture:/i.test(chartText),
        hasFbdSvg,
        hasForensicSvg,
        lotHasCpk: /Cpk =/i.test(lotText),
        lotBars,
        expMdTxt,
        expCsvTxt,
        ndptVerdict,
        scenDisabled,
        mystStatus,
        forensicSemText,
        tunerCraterText,
        hasEdsSvg,
        semPanelText,
        semMatrixRows,
        shearInvalid: /INVALID_TEST/i.test(shearVerdict)
      };
    })()`);

    assert.deepEqual(runtimeErrors, [], `Unexpected browser errors: ${runtimeErrors.join('; ')}`);
    assert.equal(result.canvasOk, true);
    assert.ok(result.initialNonDarkRatio > 0.10, `Expected non-blank 3D canvas (>10% rendered), got ${result.initialNonDarkRatio}`);
    assert.ok(result.initialBrightAccent > 400, `Expected bright 3D highlights/vectors, got ${result.initialBrightAccent}`);
    assert.equal(result.pixelsChangedOnHookMove, true);
    assert.ok(result.shearNonDarkRatio > 0.10, `Expected non-blank Ball Shear 3D canvas, got ${result.shearNonDarkRatio}`);
    assert.equal(result.resetHook, result.initialHook);
    assert.equal(result.kpiChanged, true);
    assert.equal(result.powerChanged, true);
    assert.equal(result.chartHasRupture, true);
    assert.equal(result.hasFbdSvg, true);
    assert.equal(result.hasForensicSvg, true);
    assert.equal(result.lotHasCpk, true);
    assert.ok(result.lotBars >= 10, `Expected >= 10 bars in lot SVG, got ${result.lotBars}`);
    assert.match(result.expMdTxt, /Exported MD/);
    assert.match(result.expCsvTxt, /Exported CSV/);
    assert.match(result.ndptVerdict, /TM 2023 NDPT/);
    assert.equal(result.scenDisabled, true);
    assert.ok(result.mystStatus.length > 0);
    assert.match(result.forensicSemText, /SEM-BSE/);
    assert.match(result.tunerCraterText, /Cratering/i);
    assert.equal(result.hasEdsSvg, true);
    assert.match(result.semPanelText, /Cu₉Al₄/);
    assert.match(result.semPanelText, /2\.62/);
    assert.equal(result.semMatrixRows, 8);
    assert.equal(result.shearInvalid, true);

    // Verify global dla-milspec-theme-v1 sync & persistence across reload
    const themeBefore = await evalJs(`document.documentElement.getAttribute('data-theme')`);
    await evalJs(`document.getElementById('wb3dThemeToggle').click()`);
    const expectedTheme = themeBefore === 'dark' ? 'light' : 'dark';
    const themeStored = await evalJs(`localStorage.getItem('dla-milspec-theme-v1')`);
    assert.equal(themeStored, expectedTheme);
    await evalJs(`window._wb3dBeforeReload = true`);
    await session.send('Page.reload', { ignoreCache: true });
    await session.waitFor(`!window._wb3dBeforeReload && Boolean(window._wb3dInstance && document.getElementById('wb3dThemeToggle'))`);
    const themeAfterReload = await evalJs(`document.documentElement.getAttribute('data-theme')`);
    assert.equal(themeAfterReload, expectedTheme);
  } finally {
    if (session) await session.close();
    server.close();
  }
});
