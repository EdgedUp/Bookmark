/*
 * Live 3D Current Density Lab — Web Worker Runner (file:// safe).
 * Offloads heavy PDE, Monte Carlo & Inverse Design tasks to a Blob Web Worker when allowed,
 * with transparent main-thread fallback on file:// or sandboxed origins.
 * Zero dynamic code execution, zero external CDNs.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CurrentDensity3dWorker = api;
  }
}(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  var canUseWorker = (function () {
    if (typeof Worker !== 'function' || typeof Blob !== 'function' || typeof URL !== 'function') return false;
    try {
      // On file:// origins, Workers with importScripts/external URLs are blocked by browsers
      if (root && root.location && root.location.protocol === 'file:') return false;
      return true;
    } catch (_e) {
      return false;
    }
  }());

  var workerInstance = null;
  var workerUrl = null;
  var reqId = 0;
  var pending = Object.create(null);

  function ensureWorker() {
    if (!canUseWorker) return null;
    if (workerInstance) return workerInstance;
    try {
      var baseHref = (root && root.location && root.location.href) ? root.location.href : '';
      var dirHref = baseHref.replace(/\/[^/]*$/, '/');
      var solverUrl = dirHref + 'DLA%20MilSpec%20Finder_files/current-density-3d-solver.js';
      var dataUrl = dirHref + 'DLA%20MilSpec%20Finder_files/current-density-3d-data.js';
      var workerCode = [
        'self.importScripts(' + JSON.stringify(solverUrl) + ', ' + JSON.stringify(dataUrl) + ');',
        'self.onmessage = function(ev) {',
        '  var msg = ev.data || {};',
        '  try {',
        '    var S = self.CurrentDensity3dSolver;',
        '    var D = self.CurrentDensity3dData;',
        '    var res = null;',
        '    if (msg.type === "pde") {',
        '      res = S.solve2DElectroThermal(msg.payload);',
        '    } else if (msg.type === "mc") {',
        '      var bp = msg.payload.baseParams || {};',
        '      res = S.runMonteCarlo(msg.payload.mcParams || {}, function(ov) {',
        '        return D.computeMetrics(Object.assign({}, bp, ov));',
        '      });',
        '    } else if (msg.type === "inverse") {',
        '      res = S.solveInverseDesign(msg.payload.baseParams || {}, msg.payload.targetLifeHrs, function(ov) {',
        '        return D.computeMetrics(ov);',
        '      });',
        '    }',
        '    self.postMessage({ id: msg.id, ok: true, result: res, mode: "worker" });',
        '  } catch (err) {',
        '    self.postMessage({ id: msg.id, ok: false, error: String(err && err.message || err), mode: "worker" });',
        '  }',
        '};'
      ].join('\n');
      var blob = new Blob([workerCode], { type: 'application/javascript' });
      workerUrl = URL.createObjectURL(blob);
      workerInstance = new Worker(workerUrl);
      workerInstance.onmessage = function (ev) {
        var msg = ev.data || {};
        var cb = pending[msg.id];
        if (!cb) return;
        delete pending[msg.id];
        if (msg.ok) cb.resolve({ result: msg.result, mode: msg.mode || 'worker' });
        else cb.reject(new Error(msg.error || 'Worker task failed'));
      };
      workerInstance.onerror = function () {
        // Fallback gracefully if importScripts is blocked by CSP/origin
        terminate();
        canUseWorker = false;
      };
      return workerInstance;
    } catch (_e) {
      canUseWorker = false;
      return null;
    }
  }

  function runMainThread(type, payload) {
    var S = root && root.CurrentDensity3dSolver;
    var D = root && root.CurrentDensity3dData;
    if (!S || !D) return Promise.reject(new Error('Solver/Data not loaded'));
    if (type === 'pde') {
      return Promise.resolve({ result: S.solve2DElectroThermal(payload), mode: 'main-thread' });
    }
    if (type === 'mc') {
      var bp = (payload && payload.baseParams) || {};
      var res = S.runMonteCarlo((payload && payload.mcParams) || {}, function (ov) {
        return D.computeMetrics(Object.assign({}, bp, ov));
      });
      return Promise.resolve({ result: res, mode: 'main-thread' });
    }
    if (type === 'inverse') {
      var inv = S.solveInverseDesign((payload && payload.baseParams) || {}, payload && payload.targetLifeHrs, function (ov) {
        return D.computeMetrics(ov);
      });
      return Promise.resolve({ result: inv, mode: 'main-thread' });
    }
    return Promise.reject(new Error('Unknown solver task: ' + type));
  }

  function runTask(type, payload) {
    var w = ensureWorker();
    if (!w) return runMainThread(type, payload);
    return new Promise(function (resolve, reject) {
      var id = ++reqId;
      pending[id] = { resolve: resolve, reject: reject };
      try {
        w.postMessage({ id: id, type: type, payload: payload });
      } catch (_e) {
        delete pending[id];
        runMainThread(type, payload).then(resolve, reject);
      }
    });
  }

  function terminate() {
    if (workerInstance) {
      try { workerInstance.terminate(); } catch (_e) {}
      workerInstance = null;
    }
    if (workerUrl) {
      try { URL.revokeObjectURL(workerUrl); } catch (_e) {}
      workerUrl = null;
    }
    pending = Object.create(null);
  }

  return {
    isWorkerAvailable: function () { return canUseWorker; },
    runTask: runTask,
    terminate: terminate
  };
}));
