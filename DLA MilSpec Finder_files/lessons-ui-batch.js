/*
 * DLA MilSpec Finder — Lessons Learned Batch Download, AI Batch Hub & Upload Staging Controllers
 * Pure UMD module, zero innerHTML sinks, 100% file:// compatible.
 */
(function (root, factory) {
  'use strict';
  var isNode = typeof module !== 'undefined' && module.exports;
  var sync = isNode ? require('./lessons-sync.js') : (root && root.LessonsSync);
  var extractors = isNode ? require('./lessons-extractors.js') : (root && root.LessonsExtractors);
  var exporter = isNode ? require('./lessons-export.js') : (root && root.LessonsExport);
  var api = factory(sync, extractors, exporter);
  if (isNode) module.exports = api;
  if (root) root.LessonsUiBatch = api;
}(typeof window !== 'undefined' ? window : globalThis, function (sync, extractors, exporter) {
  'use strict';

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function createBatchController(ctx) {
    var SUPPORTED_EXT_RE = sync.SUPPORTED_EXT_RE;
    var buildBatchCsvText = exporter.buildBatchCsvText;
    var buildContributionPayload = sync.buildContributionPayload;
    var buildCopilotExportBundle = exporter.buildCopilotExportBundle;
    var buildStagedUploadPromptBundle = exporter.buildStagedUploadPromptBundle;
    var buildUncPath = sync.buildUncPath;
    var buildZipArchive = extractors.buildZipArchive;
    var classifyDiscoveredFile = sync.classifyDiscoveredFile;
    var cleanTitleFromFilename = sync.cleanTitleFromFilename;
    var findExistingMetadataMatch = sync.findExistingMetadataMatch;
    var findExistingRecordMatch = sync.findExistingRecordMatch;
    var getMimeTypeForFileType = sync.getMimeTypeForFileType;
    var hasCuratedMetadata = sync.hasCuratedMetadata;
    var hasDistinctFolderOrigin = sync.hasDistinctFolderOrigin;
    var isDemoSampleHash = sync.isDemoSampleHash;
    var isPlaceholderUncBase = sync.isPlaceholderUncBase;
    var mergePreservingMetadata = sync.mergePreservingMetadata;
    var normRelKey = sync.normRelKey;
    var normalizeRecord = sync.normalizeRecord;
    var parseAiBatchResponse = exporter.parseAiBatchResponse;
    var planAiBatchImport = exporter.planAiBatchImport;
    var shouldAutoExtractText = sync.shouldAutoExtractText;
    var stripOuterQuotes = sync.stripOuterQuotes;

    function downloadSingleRecordFile(rec) {
      if (!rec) return Promise.resolve(false);
      return ctx.getLiveFileObject(rec).then(function (fileObj) {
        if (!fileObj) {
          var targetPath = rec.unc_path || rec.relative_path || rec.filename;
          ctx.copyText(targetPath, 'Local file bytes not cached — copied path. Click "Link / Rescan Folder" or run the Windows Collector (.bat).');
          return false;
        }
        var expectedMime = getMimeTypeForFileType(rec.file_type);
        if (typeof Blob !== 'undefined' && fileObj instanceof Blob) {
          ctx.downloadBlobFile(rec.filename || rec.title || 'lesson.bin', fileObj);
          ctx.showToast('Downloaded "' + (rec.filename || rec.title) + '" for Copilot upload.');
          return true;
        }
        return ctx.fileObjToUint8Array(fileObj).then(function (u8) {
          if (!u8) return false;
          ctx.downloadBlobFile(rec.filename || rec.title || 'lesson.bin', new Blob([u8], { type: expectedMime }));
          ctx.showToast('Downloaded "' + (rec.filename || rec.title) + '" for Copilot upload.');
          return true;
        });
      });
    }

    function downloadBatchAsZip(bundle, excludedMap, stagedSourceMap) {
      var items = (bundle && bundle.items) || [];
      var excluded = excludedMap || {};
      var selectedItems = items.filter(function (entry) {
        return entry && entry.record && !excluded[entry.record.file_hash];
      });
      if (!selectedItems.length) {
        ctx.showToast('Select at least one file in the active batch to download.');
        return Promise.resolve({ includedFilesCount: 0, missingCount: 0 });
      }

      var zipEntries = [
        { name: '00_COPILOT_METADATA_PROMPT.txt', data: (bundle && bundle.promptText) || '' },
        { name: '00_BATCH_MANIFEST.csv', data: buildBatchCsvText(selectedItems) }
      ];
      var includedFilesCount = 0;
      var missingItems = [];

      return selectedItems.reduce(function (chain, entry) {
        return chain.then(function () {
          var rec = entry.record;
          var stagedEnt = stagedSourceMap && stagedSourceMap[rec.file_hash];
          var filePromise = (stagedEnt && stagedEnt.file)
            ? Promise.resolve(stagedEnt.file)
            : ctx.getLiveFileObject(rec);
          return filePromise.then(function (fileObj) {
            if (!fileObj) {
              missingItems.push(entry);
              return;
            }
            return ctx.fileObjToUint8Array(fileObj).then(function (u8) {
              if (!u8) {
                missingItems.push(entry);
                return;
              }
              zipEntries.push({
                name: rec.filename || (entry.id + '.' + (rec.file_type || 'bin')),
                data: u8
              });
              includedFilesCount += 1;
            });
          }).catch(function () {
            missingItems.push(entry);
          });
        });
      }, Promise.resolve()).then(function () {
        if (missingItems.length) {
          var missLines = [
            'FILES REQUIRING LOCAL FOLDER LINK OR WINDOWS COLLECTOR SCRIPT:',
            'These files came from data/lessons_catalog.js without browser-cached file bytes yet.',
            'Option A: Click "Link / Rescan Folder" inside the modal and select your presentation folder once.',
            'Option B: Download and double-click the "Windows Collector (.bat)" script to copy these exact files automatically.',
            ''
          ];
          missingItems.forEach(function (entry) {
            missLines.push('[' + entry.id + '] ' + (entry.record.filename || '') + ' -> ' + (entry.targetPath || entry.record.unc_path || entry.record.relative_path || ''));
          });
          zipEntries.push({ name: '00_MISSING_LOCAL_FILES.txt', data: missLines.join('\r\n') + '\r\n' });
        }

        var zipBytes = buildZipArchive(zipEntries);
        var zipName = (bundle && bundle.zipFileName) || 'lessons_batch.zip';
        ctx.downloadBlobFile(zipName, new Blob([zipBytes], { type: 'application/zip' }));

        if (includedFilesCount === 0) {
          ctx.showToast('Downloaded ' + zipName + ' (Copilot prompt + manifest only). Click "Link / Rescan Folder" or "Windows Collector (.bat)" to include raw files.');
        } else if (missingItems.length > 0) {
          ctx.showToast('Downloaded ' + zipName + ': ' + includedFilesCount + ' file(s) bundled (' + missingItems.length + ' needed folder link) + Copilot prompt.');
        } else {
          ctx.showToast('Downloaded ' + zipName + ': ' + includedFilesCount + ' presentation file(s) + Copilot prompt!');
        }
        return {
          includedFilesCount: includedFilesCount,
          missingCount: missingItems.length,
          zipFileName: zipName,
          totalEntries: zipEntries.length
        };
      });
    }

    function downloadBatchIndividually(bundle, excludedMap, stagedSourceMap) {
      var items = (bundle && bundle.items) || [];
      var excluded = excludedMap || {};
      var selectedItems = items.filter(function (entry) {
        return entry && entry.record && !excluded[entry.record.file_hash];
      });
      if (!selectedItems.length) {
        ctx.showToast('Select at least one file in the active batch to download.');
        return Promise.resolve({ downloaded: 0, missing: 0 });
      }
      var downloadable = [];
      var missingCount = 0;

      return selectedItems.reduce(function (chain, entry) {
        return chain.then(function () {
          var rec = entry.record;
          var stagedEnt = stagedSourceMap && stagedSourceMap[rec.file_hash];
          var filePromise = (stagedEnt && stagedEnt.file)
            ? Promise.resolve(stagedEnt.file)
            : ctx.getLiveFileObject(rec);
          return filePromise.then(function (fileObj) {
            if (!fileObj) {
              missingCount += 1;
              return;
            }
            if (typeof Blob !== 'undefined' && fileObj instanceof Blob) {
              downloadable.push({ filename: rec.filename || 'lesson.bin', blob: fileObj });
              return;
            }
            return ctx.fileObjToUint8Array(fileObj).then(function (u8) {
              if (!u8) {
                missingCount += 1;
                return;
              }
              downloadable.push({
                filename: rec.filename || 'lesson.bin',
                blob: new Blob([u8], { type: getMimeTypeForFileType(rec.file_type) })
              });
            });
          });
        });
      }, Promise.resolve()).then(function () {
        if (!downloadable.length) {
          ctx.showToast('No local file bytes cached for this batch yet — click "Link / Rescan Folder" or use "Windows Collector (.bat)".');
          return { downloaded: 0, missing: missingCount };
        }
        downloadable.forEach(function (item, idx) {
          setTimeout(function () {
            ctx.downloadBlobFile(item.filename, item.blob);
          }, idx * 180);
        });
        ctx.showToast(
          'Downloading ' + downloadable.length + ' individual file(s)' +
          (missingCount ? (' (' + missingCount + ' skipped — link folder to download all)') : '') + '.'
        );
        return { downloaded: downloadable.length, missing: missingCount };
      });
    }

    function getBatchChunkSize(selectId, customInputId, fallbackSize) {
      var customEl = customInputId ? document.getElementById(customInputId) : null;
      if (customEl && customEl.value !== '') {
        var customNum = parseInt(customEl.value, 10);
        if (!isNaN(customNum) && customNum > 0) return customNum;
      }
      var selEl = selectId ? document.getElementById(selectId) : null;
      var val = selEl ? Number(selEl.value) : fallbackSize;
      return !isNaN(val) ? val : fallbackSize;
    }

    function renderCopilotBatchFilesList(bundle) {
      var listEl = document.getElementById('llCopilotBatchFilesList');
      if (!listEl) return;
      listEl.replaceChildren();
      var items = (bundle && bundle.items) || [];
      if (!items.length) {
        listEl.appendChild(el('div', 'll-batch-files-empty', 'All catalog lessons are already verified! Switch to Upload New Files or reset statuses to queue more.'));
        return;
      }
      items.forEach(function (entry) {
        var r = entry.record;
        var hash = r.file_hash;
        var ready = ctx.isFileDownloadable(hash);
        var checked = !ctx.excludedBatchHashes[hash];

        var row = el('div', 'll-batch-file-row' + (ready ? ' is-file-ready' : ' is-file-missing'));

        var checkLabel = el('label', 'll-batch-check-wrap');
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = checked;
        cb.setAttribute('aria-label', 'Include ' + r.filename + ' in batch download');
        cb.addEventListener('change', function () {
          if (cb.checked) delete ctx.excludedBatchHashes[hash];
          else ctx.excludedBatchHashes[hash] = true;
          getCurrentCopilotBundle({ skipListRender: true });
        });
        checkLabel.appendChild(cb);
        checkLabel.appendChild(el('span', 'll-stage-id-chip', entry.id));
        row.appendChild(checkLabel);

        var info = el('div', 'll-batch-file-info');
        var titleLine = el('div', 'll-batch-file-name-row');
        titleLine.appendChild(el('strong', null, r.filename || r.title));
        titleLine.appendChild(el('span', 'll-meta-chip', String(r.file_type || 'FILE').toUpperCase()));
        titleLine.appendChild(el(
          'span',
          'll-file-avail-pill ' + (ready ? 'is-ready' : 'is-missing'),
          ready ? '✓ File Ready' : '⚠ Link Folder'
        ));
        info.appendChild(titleLine);
        var pathLine = el('div', 'll-batch-file-path', entry.targetPath || r.relative_path || r.filename);
        pathLine.title = entry.targetPath || r.relative_path || '';
        info.appendChild(pathLine);
        row.appendChild(info);

        var rowActions = el('div', 'll-batch-file-actions');
        var dlOneBtn = el('button', ready ? 'saved-link-add ll-mini-btn' : 'export-button ll-mini-btn', ready ? '⬇ Download' : '🔗 Locate');
        dlOneBtn.type = 'button';
        dlOneBtn.title = ready ? ('Download ' + r.filename + ' directly') : ('Copy expected path or link folder for ' + r.filename);
        dlOneBtn.addEventListener('click', function () {
          downloadSingleRecordFile(r);
        });
        rowActions.appendChild(dlOneBtn);

        var cpNameBtn = el('button', 'export-button ll-mini-btn', 'Copy Name');
        cpNameBtn.type = 'button';
        cpNameBtn.title = 'Copy filename & expected location';
        cpNameBtn.addEventListener('click', function () {
          ctx.copyText(r.filename, 'Copied "' + r.filename + '" to clipboard.');
        });
        rowActions.appendChild(cpNameBtn);
        row.appendChild(rowActions);
        listEl.appendChild(row);
      });
    }

    function syncBatchDownloadBar(bundle) {
      var items = (bundle && bundle.items) || [];
      var selectedItems = items.filter(function (it) {
        return it && it.record && !ctx.excludedBatchHashes[it.record.file_hash];
      });
      var readyCount = selectedItems.filter(function (it) {
        return ctx.isFileDownloadable(it.record.file_hash);
      }).length;
      var missingCount = selectedItems.length - readyCount;

      var zipBtn = document.getElementById('llDownloadBatchZipBtn');
      var indivBtn = document.getElementById('llDownloadBatchIndividualBtn');
      var batBtn = document.getElementById('llDownloadBatchScriptBtn');
      var copyNamesBtn = document.getElementById('llCopyBatchFilenamesBtn');
      var relinkBtn = document.getElementById('llBatchRelinkFolderBtn');
      var availNote = document.getElementById('llBatchAvailSummary');

      if (zipBtn) {
        zipBtn.disabled = selectedItems.length === 0;
        zipBtn.textContent = selectedItems.length
          ? ('📦 Download Batch Files (.zip · ' + selectedItems.length + ')')
          : '📦 Download Batch Files (.zip)';
      }
      if (indivBtn) {
        indivBtn.disabled = selectedItems.length === 0 || readyCount === 0;
        indivBtn.textContent = '⬇ Download Files (' + readyCount + ')';
      }
      if (batBtn) batBtn.disabled = selectedItems.length === 0;
      if (copyNamesBtn) copyNamesBtn.disabled = selectedItems.length === 0;
      if (relinkBtn) relinkBtn.hidden = missingCount === 0 && items.length > 0;
      if (availNote) {
        if (!items.length) {
          availNote.textContent = 'No unverified files waiting.';
        } else if (!selectedItems.length) {
          availNote.textContent = '0 files checked in this batch — check at least one file above.';
        } else if (missingCount === 0) {
          availNote.textContent = '✓ All ' + readyCount + ' file(s) in this batch are cached locally and ready for 1-click ZIP or individual download.';
        } else {
          availNote.textContent = readyCount + ' ready in browser · ' + missingCount + ' from catalog index (click "Link / Rescan Folder" once or use "Windows Collector (.bat)").';
        }
      }
    }

    function getCurrentCopilotBundle(renderOpts) {
      var opts = renderOpts || {};
      var locEl = document.getElementById('llCopilotLocationInput');
      var modeEl = document.getElementById('llCopilotModeSelect');
      var locVal = (locEl && locEl.value.trim()) || ctx.copilotLocation || ctx.customUncBase;
      var modeVal = (modeEl && modeEl.value) || 'direct_attach';
      var chunkVal = getBatchChunkSize('llCopilotChunkSizeSelect', 'llCopilotCustomChunkInput', 10);
      var bundle = buildCopilotExportBundle(ctx.state, {
        location: locVal,
        mode: modeVal,
        chunkSize: chunkVal,
        chunkIndex: ctx.copilotChunkIndex,
        excludedHashes: ctx.excludedBatchHashes
      });
      ctx.copilotChunkIndex = bundle.chunkIndex;
      ctx.activeShortIdMap = bundle.shortIdMap;

      var allRecs = Object.keys(ctx.state).map(function (k) { return ctx.state[k]; });
      var totalCount = allRecs.length;
      var verifiedCount = allRecs.filter(function (r) { return r && r.status === 'verified'; }).length;
      var progLabel = document.getElementById('llCopilotProgressLabel');
      var progFill = document.getElementById('llCopilotProgressBarFill');
      if (progLabel) {
        progLabel.textContent = verifiedCount + ' of ' + totalCount + ' lessons verified (' + bundle.totalUnverified + ' remaining in queue)';
      }
      if (progFill) {
        progFill.style.width = (totalCount > 0 ? Math.round((verifiedCount / totalCount) * 100) : 100) + '%';
      }

      var summaryEl = document.getElementById('llCopilotQueueSummary');
      if (summaryEl) {
        summaryEl.textContent = bundle.totalUnverified > 0
          ? (bundle.totalUnverified + ' unverified file(s) · Batch ' + (bundle.chunkIndex + 1) + ' of ' + bundle.totalChunks + ' (' + bundle.firstId + '–' + bundle.lastId + ')')
          : '0 unverified files — all verified!';
      }

      if (!opts.skipListRender) {
        var jumpSel = document.getElementById('llCopilotBatchJumpSelect');
        if (jumpSel) {
          jumpSel.replaceChildren();
          for (var bIdx = 0; bIdx < bundle.totalChunks; bIdx += 1) {
            var opt = el('option', null, 'Batch ' + (bIdx + 1) + ' of ' + bundle.totalChunks);
            opt.value = String(bIdx);
            jumpSel.appendChild(opt);
          }
          jumpSel.value = String(bundle.chunkIndex);
          jumpSel.disabled = bundle.totalUnverified === 0;
        }
      }

      var previewEl = document.getElementById('llCopilotPromptPreviewText');
      if (previewEl) {
        previewEl.textContent = bundle.totalUnverified > 0
          ? bundle.promptText
          : 'All indexed presentations are already marked Verified.';
      }
      var prevBtn = document.getElementById('llCopilotPrevChunkBtn');
      var nextBtn = document.getElementById('llCopilotNextChunkBtn');
      if (prevBtn) prevBtn.disabled = bundle.chunkIndex <= 0 || bundle.totalUnverified === 0;
      if (nextBtn) nextBtn.disabled = bundle.chunkIndex >= (bundle.totalChunks - 1) || bundle.totalUnverified === 0;

      var copyBtn = document.getElementById('llCopyCopilotPromptBtn');
      var txtBtn = document.getElementById('llDownloadCopilotTxtBtn');
      var csvBtn = document.getElementById('llDownloadUnverifiedCsvBtn');
      if (copyBtn) copyBtn.disabled = bundle.totalUnverified === 0 || bundle.selectedCount === 0;
      if (txtBtn) txtBtn.disabled = bundle.totalUnverified === 0 || bundle.selectedCount === 0;
      if (csvBtn) csvBtn.disabled = bundle.totalUnverified === 0;

      if (!opts.skipListRender) {
        renderCopilotBatchFilesList(bundle);
      }
      syncBatchDownloadBar(bundle);
      return bundle;
    }

    function renderAiBatchPreview(plan) {
      var statusEl = document.getElementById('llAiBatchStatus');
      var previewBox = document.getElementById('llAiBatchPreviewBox');
      if (!previewBox || !statusEl) return;
      previewBox.replaceChildren();
      if (!plan) {
        previewBox.hidden = true;
        return;
      }
      statusEl.classList.remove('is-error');
      statusEl.textContent = 'Ready: ' + plan.matched.length + ' matched lesson(s)' +
        (plan.unmatched.length ? (', ' + plan.unmatched.length + ' unmatched item(s).') : '.');
      previewBox.hidden = false;
      plan.matched.forEach(function (m) {
        var row = el('div', 'll-batch-preview-item');
        row.appendChild(el('strong', null, '✓ ' + m.nextRecord.title));
        var metaBits = [];
        if (m.nextRecord.category) metaBits.push(m.nextRecord.category);
        if (m.matchReason) metaBits.push('matched via ' + m.matchReason);
        if (m.nextRecord.tags && m.nextRecord.tags.length) metaBits.push('#' + m.nextRecord.tags.slice(0, 4).join(' #'));
        row.appendChild(el('span', null, metaBits.join(' · ') || 'Verified'));
        previewBox.appendChild(row);
      });
      plan.unmatched.forEach(function (u) {
        var row = el('div', 'll-batch-preview-item is-unmatched');
        row.appendChild(el('strong', null, '⚠ Unmatched: ' + (u.filename || u.relative_path || u.short_id || u.file_hash.slice(0, 12))));
        row.appendChild(el('span', null, 'Not in current catalog'));
        previewBox.appendChild(row);
      });
    }

    function openAiBatchModal() {
      var modal = document.getElementById('llAiBatchModal');
      if (!modal) return;
      ctx.pendingAiBatchPlan = null;
      ctx.copilotChunkIndex = 0;
      var locEl = document.getElementById('llCopilotLocationInput');
      if (locEl && !locEl.value.trim()) {
        locEl.value = ctx.copilotLocation || ctx.customUncBase;
      }
      var input = document.getElementById('llAiBatchInput');
      var statusEl = document.getElementById('llAiBatchStatus');
      var previewBox = document.getElementById('llAiBatchPreviewBox');
      if (input) input.value = '';
      if (statusEl) {
        statusEl.textContent = '';
        statusEl.classList.remove('is-error');
      }
      if (previewBox) {
        previewBox.replaceChildren();
        previewBox.hidden = true;
      }
      getCurrentCopilotBundle();
      modal.hidden = false;
      if (locEl) locEl.focus();
    }

    function closeAiBatchModal() {
      var modal = document.getElementById('llAiBatchModal');
      if (modal) modal.hidden = true;
      ctx.pendingAiBatchPlan = null;
    }

    function previewAiBatchText() {
      var input = document.getElementById('llAiBatchInput');
      var statusEl = document.getElementById('llAiBatchStatus');
      try {
        if (!Object.keys(ctx.activeShortIdMap).length) {
          ctx.activeShortIdMap = buildCopilotExportBundle(ctx.state, { location: ctx.copilotLocation || ctx.customUncBase }).shortIdMap;
        }
        var parsed = parseAiBatchResponse(input ? input.value : '');
        ctx.pendingAiBatchPlan = planAiBatchImport(parsed, ctx.state, ctx.activeShortIdMap);
        renderAiBatchPreview(ctx.pendingAiBatchPlan);
        return ctx.pendingAiBatchPlan;
      } catch (err) {
        ctx.pendingAiBatchPlan = null;
        if (statusEl) {
          statusEl.textContent = 'Error parsing Copilot reply: ' + err.message;
          statusEl.classList.add('is-error');
        }
        var previewBox = document.getElementById('llAiBatchPreviewBox');
        if (previewBox) previewBox.hidden = true;
        return null;
      }
    }

    function applyAiBatchImport(keepOpenAndCopyNext) {
      var plan = previewAiBatchText();
      if (!plan) return;
      var statusEl = document.getElementById('llAiBatchStatus');
      if (!plan.matched.length) {
        if (statusEl) {
          statusEl.textContent = 'No matching catalog records found to update.';
          statusEl.classList.add('is-error');
        }
        return;
      }

      var isShared = Boolean(ctx.sharedFolderMeta && ctx.sharedFolderMeta.active);
      var nowIso = new Date().toISOString();
      var contribRecords = {};
      var matchedMap = {};
      plan.matched.forEach(function (m) {
        var prevSrc = ctx.state[m.file_hash] || m.nextRecord;
        var nextRec = normalizeRecord(Object.assign({}, m.nextRecord, {
          source_folder: (prevSrc && prevSrc.source_folder) || '',
          updated_at: nowIso
        }), m.file_hash);
        ctx.state[m.file_hash] = nextRec;
        matchedMap[m.file_hash] = nextRec;
        ctx.recordMetadataSnapshot(nextRec);
        if (isShared) {
          delete ctx.sharedDeletedTombstones[m.file_hash];
          ctx.sharedCatalogRecords[m.file_hash] = nextRec;
        } else {
          if (ctx.baseCatalog && ctx.baseCatalog.deleted_tombstones) {
            delete ctx.baseCatalog.deleted_tombstones[m.file_hash];
          }
          if (ctx.siteApiActive || ctx.siteDataDirHandle) {
            ctx.baseCatalog.records[m.file_hash] = nextRec;
          }
          ctx.localOverlay[m.file_hash] = nextRec;
        }
        contribRecords[m.file_hash] = buildContributionPayload(nextRec, m.patch);
      });
      if (isShared) {
        ctx.sharedFolderMeta.recordCount = Object.keys(ctx.state).length;
        ctx.saveSharedFolderState();
        if (typeof ctx.syncSharedFolderBarUi === 'function') ctx.syncSharedFolderBarUi();
      } else {
        ctx.saveStoredOverlay();
      }
      ctx.renderCards();

      var stamp = nowIso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
      var outFileName = 'ai_batch_' + stamp + '.json';
      var outJson = JSON.stringify({
        schema_version: '1.0',
        submitted_at: nowIso,
        records: contribRecords
      }, null, 2) + '\n';

      var syncedKeys = Object.keys(matchedMap);
      var hasRealMatched = syncedKeys.some(function (k) { return !isDemoSampleHash(k); });
      var siteSyncPromise = (!isShared && (ctx.siteApiActive || ctx.siteDataDirHandle))
        ? ctx.syncSiteBaseline({
            action: 'merge',
            records: matchedMap,
            allow_resurrect: true,
            prefer_incoming_fields: true,
            drop_demo_samples: hasRealMatched
          }, { syncedHashes: syncedKeys })
        : Promise.resolve({ ok: false, skipped: true });

      if (keepOpenAndCopyNext) {
        var input = document.getElementById('llAiBatchInput');
        if (input) input.value = '';
        var previewBox = document.getElementById('llAiBatchPreviewBox');
        if (previewBox) {
          previewBox.replaceChildren();
          previewBox.hidden = true;
        }
        ctx.pendingAiBatchPlan = null;
        ctx.copilotChunkIndex = 0;
        var nextBundle = getCurrentCopilotBundle();
        if (nextBundle.totalUnverified > 0) {
          ctx.copyText(
            nextBundle.promptText,
            'Saved ' + plan.matched.length + ' lesson(s) & copied next batch (' + nextBundle.firstId + '–' + nextBundle.lastId + ') to clipboard!'
          );
          if (statusEl) {
            statusEl.classList.remove('is-error');
            statusEl.textContent = '✓ Saved ' + plan.matched.length + ' lesson(s). Ready on next batch (' + nextBundle.firstId + '–' + nextBundle.lastId + ') — download ZIP or copy Copilot prompt.';
          }
        } else {
          if (statusEl) {
            statusEl.classList.remove('is-error');
            statusEl.textContent = '✓ Saved ' + plan.matched.length + ' lesson(s). All unverified files are now curated!';
          }
          ctx.showToast('All unverified files are now Verified!');
        }
        Promise.all([
          ctx.writeContributionToFolder(outFileName, outJson),
          siteSyncPromise
        ]).then(function (pair) {
          var wroteDirectly = Boolean(pair && pair[0]);
          var siteRes = pair && pair[1];
          var savedToSite = Boolean(siteRes && siteRes.ok);
          if (wroteDirectly && isShared) {
            ctx.syncWriteSharedCatalog();
          } else if (!wroteDirectly && !savedToSite) {
            ctx.downloadTextFile(outFileName, outJson);
          }
        });
        return;
      }

      closeAiBatchModal();
      Promise.all([
        ctx.writeContributionToFolder(outFileName, outJson),
        siteSyncPromise
      ]).then(function (pair) {
        var wroteDirectly = Boolean(pair && pair[0]);
        var siteRes = pair && pair[1];
        var savedToSite = Boolean(siteRes && siteRes.ok);
        if (wroteDirectly && isShared) {
          ctx.syncWriteSharedCatalog();
        }
        if (savedToSite && wroteDirectly) {
          ctx.showToast('Applied AI batch metadata to ' + plan.matched.length + ' lesson(s), saved ' + ctx.siteCatalogFile + ' & _contributions/' + outFileName + '.');
        } else if (savedToSite) {
          ctx.showToast('Applied AI batch metadata to ' + plan.matched.length + ' lesson(s) & saved to ' + ctx.siteCatalogFile + '.');
        } else if (wroteDirectly) {
          ctx.showToast('Applied AI batch metadata to ' + plan.matched.length + ' lesson(s) & saved _contributions/' + outFileName + '.');
        } else {
          ctx.downloadTextFile(outFileName, outJson);
          ctx.showToast('Applied AI batch metadata to ' + plan.matched.length + ' lesson(s) & downloaded ' + outFileName + '.');
        }
      });
    }

    // Pre-Upload Copilot Intake Wizard Controller
    function formatBytesShort(bytes) {
      var b = Number(bytes) || 0;
      if (b < 1024) return b + ' B';
      if (b < 1024 * 1024) return Math.round(b / 1024) + ' KB';
      return (b / (1024 * 1024)).toFixed(1) + ' MB';
    }

    function syncStageFolderUi() {
      var statusEl = document.getElementById('llStageFolderStatus');
      var rescanBtn = document.getElementById('llStageRescanFolderBtn');
      var uncIn = document.getElementById('llStageUncBaseInput');
      var activePath = (uncIn && uncIn.value.trim()) || ctx.customUncBase || '';

      if (rescanBtn) {
        if (ctx.savedDirHandle && ctx.savedDirHandle.name) {
          var shortDir = ctx.savedDirHandle.name.length > 20 ? (ctx.savedDirHandle.name.slice(0, 19) + '…') : ctx.savedDirHandle.name;
          rescanBtn.textContent = '↻ Rescan "' + shortDir + '" for New Files';
        } else {
          rescanBtn.textContent = '↻ Rescan for New Files';
        }
      }
      if (statusEl) {
        var bits = [];
        if (ctx.savedDirHandle && ctx.savedDirHandle.name) {
          bits.push('Linked Folder: "' + ctx.savedDirHandle.name + '"');
        } else {
          bits.push('No folder linked yet — click "Link & Scan Folder…" once');
        }
        if (activePath && !isPlaceholderUncBase(activePath)) {
          bits.push('Path: ' + activePath);
        }
        if (ctx.lastScanMeta && ctx.lastScanMeta.scanned_at) {
          bits.push(
            'Last scan (' + String(ctx.lastScanMeta.scanned_at).slice(0, 16).replace('T', ' ') + 'Z): ' +
            (Number(ctx.lastScanMeta.new_count) || 0) + ' new · ' +
            (Number(ctx.lastScanMeta.total_seen) || 0) + ' total'
          );
        }
        statusEl.textContent = bits.join(' · ');
      }
    }

    function syncStageLocationFromInput() {
      var uncIn = document.getElementById('llStageUncBaseInput');
      var typedVal = (uncIn && uncIn.value.trim()) || '';
      if (typedVal && typedVal !== ctx.customUncBase) {
        ctx.applyBaseUncPath(typedVal);
      }
    }

    function getStagedBundle() {
      var modeEl = document.getElementById('llStageModeSelect');
      var uncIn = document.getElementById('llStageUncBaseInput');
      var locVal = (uncIn && uncIn.value.trim()) || ctx.customUncBase || '';
      var modeVal = (modeEl && modeEl.value) || 'direct_attach';
      var chunkVal = getBatchChunkSize('llStageChunkSizeSelect', 'llStageCustomChunkInput', 5);
      var entries = Object.keys(ctx.stagedFilesMap).map(function (h) { return ctx.stagedFilesMap[h].record; });
      var bundle = buildStagedUploadPromptBundle(entries, {
        mode: modeVal,
        location: locVal,
        chunkSize: chunkVal,
        chunkIndex: ctx.stagedChunkIndex,
        onlyUntagged: true,
        excludedHashes: ctx.excludedStageHashes
      });
      ctx.stagedChunkIndex = bundle.chunkIndex;
      ctx.stagedShortIdMap = bundle.shortIdMap;
      return bundle;
    }

    function syncUploadStageOutputs(bundle) {
      var allHashes = Object.keys(ctx.stagedFilesMap);
      var totalStaged = allHashes.length;
      var activeItems = (bundle && bundle.activeItems) || [];
      var activeCount = activeItems.length;

      var batchBadge = document.getElementById('llStageBatchBadge');
      if (batchBadge) {
        if (!totalStaged) {
          batchBadge.textContent = 'Add files in Step 1';
        } else if (bundle.untaggedCount === 0) {
          batchBadge.textContent = 'All ' + totalStaged + ' file(s) Metadata Ready';
        } else {
          batchBadge.textContent = 'Batch ' + (bundle.chunkIndex + 1) + ' of ' + bundle.totalChunks + ' (' + bundle.firstId + '–' + bundle.lastId + ')';
        }
      }

      var calloutEl = document.getElementById('llStageAttachCallout');
      if (calloutEl) {
        if (!totalStaged) {
          calloutEl.textContent = 'Select files, drop presentations, or rescan a linked folder in Step 1 to build your Windows Copilot metadata prompt.';
        } else if (bundle.items.length > 0 && activeCount === 0) {
          calloutEl.textContent = 'Check at least one file in the staged list above to build your Windows Copilot prompt or Batch ZIP.';
        } else if (bundle.mode === 'direct_attach') {
          var namesList = activeItems.map(function (it) { return it.record.filename; }).join(', ');
          calloutEl.textContent = 'Attach these ' + activeCount + ' file(s) directly inside Windows Copilot (or download the Batch ZIP above), then paste the prompt: ' + namesList;
        } else if (bundle.mode === 'digest_packet') {
          calloutEl.textContent = 'Click "Download Text Packet (.txt)", attach "' + bundle.packetFileName + '" inside Windows Copilot, and paste the short prompt (' + activeCount + ' files in 1 upload' +
            (bundle.withoutTextCount ? ('; ' + bundle.withoutTextCount + ' file(s) had no extractable text') : '') + ').';
        } else {
          calloutEl.textContent = 'Click "Copy Copilot Prompt" and paste directly into Windows Copilot — extracted slide/PDF text is embedded inline.';
        }
      }

      var promptPre = document.getElementById('llStagePromptPreview');
      if (promptPre) promptPre.textContent = bundle.promptText;

      var clearBtn = document.getElementById('llStageClearBtn');
      var dlZipBtn = document.getElementById('llStageDownloadZipBtn');
      var dlIndivBtn = document.getElementById('llStageDownloadIndividualBtn');
      var copyBtn = document.getElementById('llStageCopyPromptBtn');
      var pktBtn = document.getElementById('llStageDownloadPacketBtn');
      var prevBtn = document.getElementById('llStagePrevChunkBtn');
      var nextBtn = document.getElementById('llStageNextChunkBtn');
      var applyBtn = document.getElementById('llStageApplyReplyBtn');
      var applyNextBtn = document.getElementById('llStageApplyNextBtn');
      var verifiedOnlyCheck = document.getElementById('llStageVerifiedOnlyCheck');
      var commitBtn = document.getElementById('llStageCommitBtn');
      var commitHint = document.getElementById('llStageCommitHint');

      if (clearBtn) clearBtn.disabled = totalStaged === 0;
      if (dlZipBtn) {
        dlZipBtn.disabled = activeCount === 0;
        dlZipBtn.textContent = activeCount
          ? ('📦 Download Batch ZIP (' + activeCount + ')')
          : '📦 Download Batch ZIP';
      }
      if (dlIndivBtn) dlIndivBtn.disabled = activeCount === 0;
      if (copyBtn) copyBtn.disabled = activeCount === 0;
      if (pktBtn) pktBtn.disabled = activeCount === 0;
      if (prevBtn) prevBtn.disabled = totalStaged === 0 || bundle.chunkIndex <= 0;
      if (nextBtn) nextBtn.disabled = totalStaged === 0 || bundle.chunkIndex >= (bundle.totalChunks - 1);
      if (applyBtn) applyBtn.disabled = totalStaged === 0;
      if (applyNextBtn) applyNextBtn.disabled = totalStaged === 0;

      var onlyVerified = Boolean(verifiedOnlyCheck && verifiedOnlyCheck.checked);
      var readyToUploadCount = onlyVerified ? bundle.taggedCount : totalStaged;
      if (commitBtn) {
        commitBtn.disabled = readyToUploadCount === 0;
        commitBtn.textContent = 'Upload to Catalog (' + readyToUploadCount + ')';
      }
      if (commitHint) {
        if (!totalStaged) {
          commitHint.textContent = 'Nothing is added to the catalog until you click Upload to Catalog.';
        } else if (onlyVerified) {
          commitHint.textContent = bundle.taggedCount + ' file(s) with Copilot metadata ready to upload (' + bundle.untaggedCount + ' pending will stay staged).';
        } else {
          commitHint.textContent = totalStaged + ' staged file(s) ready to upload (' + bundle.taggedCount + ' Verified, ' + bundle.untaggedCount + ' Needs Metadata).';
        }
      }
    }

    function renderUploadStageUi() {
      var bundle = getStagedBundle();
      var allHashes = Object.keys(ctx.stagedFilesMap);
      var totalStaged = allHashes.length;

      var hashToShort = {};
      Object.keys(bundle.shortIdMap || {}).forEach(function (sid) {
        hashToShort[bundle.shortIdMap[sid]] = sid;
      });
      var inBatchMap = {};
      (bundle.items || []).forEach(function (it) {
        if (it && it.record) inBatchMap[it.record.file_hash] = true;
      });

      var summaryEl = document.getElementById('llStageQueueSummary');
      if (summaryEl) {
        summaryEl.textContent = totalStaged
          ? (totalStaged + ' file' + (totalStaged === 1 ? '' : 's') + ' staged (' + bundle.taggedCount + ' ready, ' + bundle.untaggedCount + ' pending)')
          : '0 files staged';
      }

      var listEl = document.getElementById('llStageFilesList');
      if (listEl) {
        listEl.replaceChildren();
        if (!totalStaged) {
          listEl.hidden = true;
        } else {
          listEl.hidden = false;
          var sortedHashes = allHashes.slice().sort(function (a, b) {
            var ra = ctx.stagedFilesMap[a].record;
            var rb = ctx.stagedFilesMap[b].record;
            return String(ra.relative_path || ra.filename || '').localeCompare(String(rb.relative_path || rb.filename || ''))
              || a.localeCompare(b);
          });
          sortedHashes.forEach(function (h) {
            var item = ctx.stagedFilesMap[h];
            var r = item.record;
            var isReady = Boolean(item.metadataApplied || r.status === 'verified');
            var sid = hashToShort[h] || 'READY';
            var inCurBatch = Boolean(inBatchMap[h]);
            var row = el('div', 'll-stage-file-row' + (isReady ? ' is-ready' : '') + (inCurBatch ? ' is-in-batch' : ''));

            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = !ctx.excludedStageHashes[h];
            cb.setAttribute('aria-label', 'Include ' + r.filename + ' in batch download');
            cb.addEventListener('change', function () {
              if (cb.checked) delete ctx.excludedStageHashes[h];
              else ctx.excludedStageHashes[h] = true;
              syncUploadStageOutputs(getStagedBundle());
            });

            var left = el('div', 'll-stage-file-main');
            var topLine = el('div', 'll-stage-file-title');
            topLine.appendChild(cb);
            topLine.appendChild(el('span', 'll-stage-id-chip', sid));
            if (inCurBatch) {
              topLine.appendChild(el('span', 'll-file-avail-pill is-ready', 'Active Batch'));
            }
            topLine.appendChild(el('strong', null, r.filename));
            topLine.appendChild(el('span', 'll-meta-chip', String(r.file_type || 'FILE').toUpperCase() + ' · ' + formatBytesShort(item.size)));
            if (item.alreadyInCatalog) {
              topLine.appendChild(el('span', 'll-meta-chip', 'In Catalog'));
            }
            if (item.metadataRetained) {
              topLine.appendChild(el(
                'span',
                'll-meta-retained-badge',
                item.metadataRestoredFromVault ? '✓ Restored from Vault' : '✓ Metadata Retained'
              ));
            }
            left.appendChild(topLine);

            var subLine = el('div', 'll-stage-file-sub');
            var slideCnt = r.extracted_text ? r.extracted_text.length : 0;
            var modeElNow = document.getElementById('llStageModeSelect');
            var activeStageMode = (modeElNow && modeElNow.value) || 'direct_attach';
            if (slideCnt > 0) {
              subLine.appendChild(el('span', 'll-stage-extract-badge is-ok', '✓ ' + slideCnt + ' slide/page(s) extracted'));
            } else if (activeStageMode === 'direct_attach') {
              subLine.appendChild(el('span', 'll-stage-extract-badge is-ok', '⚡ Fast-indexed (location & filename ready — attach file to Copilot)'));
            } else {
              subLine.appendChild(el('span', 'll-stage-extract-badge is-warn', '⚠ No extracted text — attach file directly'));
            }
            var statusLabel = isReady
              ? ('✓ Metadata Ready: ' + r.title + (r.category ? (' [' + r.category + ']') : ''))
              : 'Pending Copilot Metadata';
            subLine.appendChild(el('span', 'll-stage-meta-badge' + (isReady ? ' is-ready' : ''), statusLabel));
            left.appendChild(subLine);

            var rowBtns = el('div', 'll-batch-file-actions');
            var hasDlFile = Boolean(item.file || ctx.isFileDownloadable(h));
            var dlBtn = el('button', 'export-button ll-mini-btn', '⬇ File');
            dlBtn.type = 'button';
            dlBtn.disabled = !hasDlFile;
            dlBtn.title = 'Download ' + r.filename + ' directly for AI attachment';
            dlBtn.addEventListener('click', function () {
              if (item.file) {
                ctx.downloadBlobFile(r.filename || 'lesson.bin', item.file instanceof Blob ? item.file : new Blob([item.file]));
                ctx.showToast('Downloaded "' + r.filename + '".');
              } else {
                downloadSingleRecordFile(r);
              }
            });
            rowBtns.appendChild(dlBtn);

            var rmBtn = el('button', 'export-button ll-stage-remove-btn', 'Remove');
            rmBtn.type = 'button';
            rmBtn.title = 'Remove ' + r.filename + ' from staging queue';
            rmBtn.addEventListener('click', function () {
              delete ctx.stagedFilesMap[h];
              delete ctx.excludedStageHashes[h];
              ctx.stagedChunkIndex = 0;
              renderUploadStageUi();
            });
            rowBtns.appendChild(rmBtn);

            row.appendChild(left);
            row.appendChild(rowBtns);
            listEl.appendChild(row);
          });
        }
      }

      syncUploadStageOutputs(bundle);
      return bundle;
    }

    function openUploadStageModal() {
      var modal = document.getElementById('llUploadStageModal');
      if (!modal) return;
      var uncIn = document.getElementById('llStageUncBaseInput');
      if (uncIn && !uncIn.value.trim()) {
        uncIn.value = ctx.customUncBase || ctx.copilotLocation;
      }
      var progEl = document.getElementById('llStageProgressText');
      if (progEl) progEl.hidden = true;
      var statusEl = document.getElementById('llStageReplyStatus');
      if (statusEl) {
        statusEl.textContent = '';
        statusEl.classList.remove('is-error');
      }
      syncStageFolderUi();
      renderUploadStageUi();
      modal.hidden = false;
      var pickBtn = document.getElementById('llStagePickFilesBtn');
      if (pickBtn) pickBtn.focus();
    }

    function closeUploadStageModal() {
      var modal = document.getElementById('llUploadStageModal');
      if (modal) modal.hidden = true;
    }

    function ensureStagedTextExtracted() {
      var pendingKeys = Object.keys(ctx.stagedFilesMap).filter(function (h) {
        var entry = ctx.stagedFilesMap[h];
        if (!entry || !entry.record) return false;
        if (entry.record.extracted_text && entry.record.extracted_text.length) return false;
        var ext = String(entry.record.file_type || '').toLowerCase();
        if (ext !== 'pptx' && ext !== 'docx' && ext !== 'pdf') return false;
        return Boolean(entry.file || entry.handle);
      });
      if (!pendingKeys.length) return Promise.resolve();

      var progEl = document.getElementById('llStageProgressText');
      if (progEl) {
        progEl.hidden = false;
        progEl.classList.remove('is-error');
        progEl.textContent = 'Reading slide/PDF text on demand for ' + pendingKeys.length + ' file(s)…';
      }

      var touchedState = false;
      var runPromise = Promise.all(pendingKeys.map(function (h) {
        var entry = ctx.stagedFilesMap[h];
        if (!entry) return Promise.resolve();
        var filePromise = entry.file
          ? Promise.resolve(entry.file)
          : (entry.handle && typeof entry.handle.getFile === 'function' ? entry.handle.getFile() : Promise.resolve(null));
        return filePromise.then(function (f) {
          if (!f) return null;
          return ctx.fileObjToUint8Array(f);
        }).then(function (u8) {
          if (!u8) return null;
          var ext = String((entry.record && entry.record.file_type) || '').toLowerCase();
          return ctx.extractTextFromBytes(u8, ext);
        }).then(function (slides) {
          if (!slides || !slides.length) return;
          if (ctx.stagedFilesMap[h] && ctx.stagedFilesMap[h].record) {
            ctx.stagedFilesMap[h].record.extracted_text = slides;
          } else if (ctx.state[h]) {
            var updatedRec = normalizeRecord(Object.assign({}, ctx.state[h], { extracted_text: slides }), h);
            ctx.state[h] = updatedRec;
            ctx.localOverlay[h] = updatedRec;
            touchedState = true;
          }
        }).catch(function () { /* skip extraction error */ });
      })).then(function () {
        if (ctx.activeStageExtractPromise === runPromise) {
          ctx.activeStageExtractPromise = null;
        }
        if (progEl) progEl.hidden = true;
        if (touchedState) {
          ctx.saveStoredOverlay();
          ctx.renderCards();
        }
        renderUploadStageUi();
      }, function () {
        if (ctx.activeStageExtractPromise === runPromise) {
          ctx.activeStageExtractPromise = null;
        }
        if (progEl) progEl.hidden = true;
      });

      ctx.activeStageExtractPromise = runPromise;
      return runPromise;
    }

    function stageDiscoveredFiles(fileItems, options) {
      var opts = options || {};
      var newOnly = Boolean(opts.newOnly);
      var isRescan = Boolean(opts.isRescan);
      var isFolderScan = Boolean(opts.isFolderScan);
      var stageSourceFolder = String(opts.folderName || (ctx.savedDirHandle && ctx.savedDirHandle.name) || '').trim();
      var validItems = (fileItems || []).filter(function (item) {
        var f = item && item.file;
        return Boolean(f && f.name && f.name.charAt(0) !== '.' && f.name.indexOf('~$') !== 0 && SUPPORTED_EXT_RE.test(f.name));
      });
      var progEl = document.getElementById('llStageProgressText');

      if (!validItems.length) {
        if (isRescan && progEl) {
          progEl.hidden = false;
          progEl.classList.remove('is-error');
          progEl.textContent = '✓ Rescan complete: 0 presentation files found in the selected folder.';
        }
        if (opts.keepStatusModalOpen) {
          ctx.finishScanStatusModal(
            'Scan Complete — 0 Presentation Files Found',
            'No supported .pptx, .pdf, or .docx files were found inside "' + (opts.folderName || 'selected folder') + '".',
            'is-warn',
            null
          );
        }
        ctx.showToast(isRescan ? 'Rescanned folder — no .pptx, .pdf, or .docx files found.' : 'Select or drop .pptx, .pdf, or .docx files to stage.');
        return Promise.resolve();
      }

      var modeEl = document.getElementById('llStageModeSelect');
      var modeVal = (modeEl && modeEl.value) || 'direct_attach';
      var extractChk = document.getElementById('llStageExtractTextCheck');
      var extractTextFlag = Boolean(extractChk && extractChk.checked) || modeVal === 'digest_packet' || modeVal === 'embedded_text';

      if (!opts.keepStatusModalOpen) {
        ctx.openScanStatusModal({
          targetMode: 'stage',
          title: 'Fast Staging & Metadata Verification',
          heading: 'Checking ' + validItems.length + ' selected file(s)…',
          detail: 'Recording file locations & matching existing Safety Vault metadata (zero full-file encryption).',
          progressLabel: '0 / ' + validItems.length,
          indeterminate: false
        });
      } else {
        if (ctx.scanSession) {
          ctx.scanSession.phase = 'verifying';
          ctx.scanSession.active = true;
        }
        ctx.setScanSwitchManualVisible(false);
        ctx.updateScanPhase(
          'Step 3/3 · Checking ' + validItems.length + ' file(s) against catalog & Safety Vault…',
          'Verifying file locations and whether metadata is already accounted for (Fast Mode — zero encryption)…',
          'is-running'
        );
      }
      if (ctx.scanSession) {
        ctx.ensureScanCatalogSnapshot();
        ctx.scanSession.totalFound = Math.max(ctx.scanSession.totalFound, validItems.length);
        ctx.scanSession.totalToVerify = validItems.length;
      }
      ctx.updateScanModalProgress(0, validItems.length, 'Preparing verification…', false);

      var uncIn = document.getElementById('llStageUncBaseInput');
      var activeStageUnc = (uncIn && stripOuterQuotes(uncIn.value)) || ctx.customUncBase;
      var stagedRecordMap = {};
      Object.keys(ctx.stagedFilesMap).forEach(function (sh) {
        if (ctx.stagedFilesMap[sh] && ctx.stagedFilesMap[sh].record) {
          stagedRecordMap[sh] = ctx.stagedFilesMap[sh].record;
        }
      });

      var added = 0;
      var updated = 0;
      var skippedExistingCount = 0;
      var retainedMetaCount = 0;
      var restoredMetaCount = 0;
      var touchedCatalog = false;
      var failedCount = 0;
      var processedCount = 0;
      var seenRelInBatch = {};
      var failedNames = [];

      return validItems.reduce(function (chain, item, idx) {
        return chain.then(function () {
          if (ctx.scanSession && ctx.scanSession.cancelled) return;
          processedCount = idx + 1;
          var f = item.file;
          var rawRel = String(item.relPath || f.name).trim();
          var rel = rawRel;
          var relKey = normRelKey(rel);
          if (idx === 0 || idx === validItems.length - 1 || (idx + 1) % 5 === 0) {
            if (progEl) {
              progEl.hidden = false;
              progEl.classList.remove('is-error');
              progEl.textContent = (isRescan ? 'Rescanning ' : 'Fast staging ') + (idx + 1) + ' / ' + validItems.length + ': ' + f.name + '…';
            }
            ctx.updateScanModalProgress(idx + 1, validItems.length, 'Verifying: ' + rel, false);
          }

          if (relKey && seenRelInBatch[relKey]) {
            if ((idx + 1) % 10 === 0) return ctx.yieldToUi();
            return;
          }
          if (relKey) seenRelInBatch[relKey] = true;

          var extMatch = /\.([^.]+)$/.exec(f.name);
          var ext = extMatch ? extMatch[1].toLowerCase() : '';
          var fileModIso = f.lastModified ? new Date(f.lastModified).toISOString().replace(/\.\d+Z$/, 'Z') : new Date().toISOString().replace(/\.\d+Z$/, 'Z');
          var targetUnc = buildUncPath(activeStageUnc, rel);
          var clsInfo = classifyDiscoveredFile({
            filename: f.name,
            relative_path: rel,
            size: f.size,
            lastModified: f.lastModified,
            uncBase: activeStageUnc,
            file_type: ext
          }, ctx.state, ctx.baseCatalog.records, ctx.metadataVault);

          if (stageSourceFolder) {
            var stageOwner = ctx.state[clsInfo.fastId] || ctx.baseCatalog.records[clsInfo.fastId];
            if (stageOwner && hasDistinctFolderOrigin({ source_folder: stageSourceFolder }, stageOwner)) {
              rel = stageSourceFolder + '/' + rawRel.replace(/^[\\\/]+/, '');
              targetUnc = buildUncPath(activeStageUnc, rel);
              clsInfo = classifyDiscoveredFile({
                filename: f.name,
                relative_path: rel,
                size: f.size,
                lastModified: f.lastModified,
                uncBase: activeStageUnc,
                file_type: ext
              }, ctx.state, ctx.baseCatalog.records, ctx.metadataVault);
            }
          }

          var catMatch = findExistingRecordMatch({
            file_hash: clsInfo.fastId,
            filename: f.name,
            relative_path: rel,
            source_folder: stageSourceFolder,
            unc_path: targetUnc
          }, ctx.state);

          if (newOnly) {
            var matchedCatRec = (catMatch && catMatch.record && ctx.state[catMatch.hash]) ? ctx.state[catMatch.hash] : null;
            if (matchedCatRec) {
              var catRec = matchedCatRec;
              skippedExistingCount += 1;
              ctx.bindLiveFile(catRec.file_hash, f, item.handle, null, catRec, { persistBlob: false, batchSize: validItems.length });
              var pathUpdated = false;
              if (catRec.relative_path && rel && normRelKey(catRec.relative_path) !== relKey && catRec.file_hash === clsInfo.fastId) {
                var movedRec = normalizeRecord(Object.assign({}, catRec, {
                  filename: f.name,
                  relative_path: rel,
                  source_folder: catRec.source_folder || stageSourceFolder,
                  unc_path: targetUnc,
                  modified_date: fileModIso
                }), catRec.file_hash);
                ctx.state[catRec.file_hash] = movedRec;
                ctx.localOverlay[catRec.file_hash] = movedRec;
                touchedCatalog = true;
                pathUpdated = true;
                catRec = movedRec;
              }
              if (ctx.scanSession) {
                ctx.scanSession.matchedCatalogHashes[catRec.file_hash] = pathUpdated ? 'path_updated' : 'unchanged';
              }
              ctx.appendScanLogEntry({
                status: pathUpdated ? 'path_updated' : (catRec.status === 'verified' ? 'accounted_verified' : 'accounted_needs'),
                filename: f.name,
                location: targetUnc,
                metaNote: pathUpdated
                  ? ('↻ Path Updated (' + (catRec.status === 'verified' ? 'Verified metadata kept' : 'Needs Metadata') + ')')
                  : (catRec.status === 'verified'
                    ? ('✓ Verified & Unchanged · ' + (catRec.title || f.name))
                    : '⚠ Tracked & Unchanged — Needs Metadata')
              });
              if ((idx + 1) % 10 === 0) return ctx.yieldToUi();
              return;
            }
          }

          var stagedHit = findExistingRecordMatch({
            file_hash: clsInfo.fastId,
            filename: f.name,
            relative_path: rel,
            source_folder: stageSourceFolder,
            unc_path: targetUnc
          }, stagedRecordMap);
          var hash = (catMatch && catMatch.record && ctx.state[catMatch.hash])
            ? catMatch.hash
            : (stagedHit ? stagedHit.hash : clsInfo.fastId);
          var prevStaged = ctx.stagedFilesMap[hash];
          var catExisting = ctx.state[hash];
          if (catExisting && ctx.scanSession) {
            ctx.scanSession.matchedCatalogHashes[hash] = 'unchanged';
          }
          var metaMatch = null;
          var existingSource = prevStaged ? prevStaged.record : (catExisting || null);
          var supersededHash = '';
          if (!existingSource || !hasCuratedMetadata(existingSource)) {
            metaMatch = findExistingMetadataMatch(
              { file_hash: hash, filename: f.name, relative_path: rel, source_folder: stageSourceFolder },
              ctx.state,
              ctx.baseCatalog.records,
              ctx.metadataVault
            );
            if (metaMatch && metaMatch.record && hasCuratedMetadata(metaMatch.record)) {
              existingSource = metaMatch.record;
              if (metaMatch.reason === 'relative_path' && metaMatch.matchedHash && metaMatch.matchedHash !== hash &&
                  ctx.state[metaMatch.matchedHash] && !ctx.baseCatalog.records[metaMatch.matchedHash]) {
                supersededHash = metaMatch.matchedHash;
              }
            }
          }

          var doExtract = extractTextFlag && shouldAutoExtractText(f.size, validItems.length, { extractText: true });
          var needsExtract = doExtract && (ext === 'pptx' || ext === 'docx' || ext === 'pdf') &&
            (!existingSource || !existingSource.extracted_text || !existingSource.extracted_text.length);
          var extractPromise = needsExtract
            ? ctx.fileObjToUint8Array(f).then(function (u8) {
                return ctx.extractTextFromBytes(u8, ext).then(function (slides) {
                  return { bytes: u8, slides: slides };
                });
              })
            : Promise.resolve({ bytes: null, slides: null });

          return extractPromise.then(function (extRes) {
            var slides = extRes && extRes.slides;
            var u8Bytes = extRes && extRes.bytes;
            var hasExtracted = Boolean(slides && slides.length);
            var incomingRec = normalizeRecord({
              file_hash: hash,
              filename: f.name,
              relative_path: rel,
              source_folder: (existingSource && existingSource.source_folder) || stageSourceFolder,
              unc_path: targetUnc,
              file_type: ext || (existingSource && existingSource.file_type) || '',
              modified_date: fileModIso,
              extracted_text: hasExtracted ? slides : ((existingSource && existingSource.extracted_text) || []),
              title: cleanTitleFromFilename(f.name),
              status: 'needs_metadata'
            }, hash);

            var mergeRes = existingSource
              ? mergePreservingMetadata(existingSource, incomingRec)
              : { record: incomingRec, metadataRetained: false };
            var finalRec = normalizeRecord(Object.assign({}, mergeRes.record, {
              file_hash: hash,
              source_folder: mergeRes.record.source_folder || stageSourceFolder
            }), hash);

            if (prevStaged || catExisting) {
              updated += 1;
            } else {
              added += 1;
            }
            if (mergeRes.metadataRetained) {
              if ((metaMatch && metaMatch.matchedHash !== hash) || (metaMatch && metaMatch.reason === 'vault_hash')) {
                restoredMetaCount += 1;
              } else {
                retainedMetaCount += 1;
              }
              ctx.appendScanLogEntry({
                status: 'metadata_retained',
                filename: f.name,
                location: targetUnc,
                metaNote: '✓ Metadata Retained (' + (finalRec.title || f.name) + ')'
              });
            } else if (catExisting) {
              ctx.appendScanLogEntry({
                status: catExisting.status === 'verified' ? 'accounted_verified' : 'accounted_needs',
                filename: f.name,
                location: targetUnc,
                metaNote: catExisting.status === 'verified'
                  ? ('✓ Verified & Unchanged · ' + (catExisting.title || f.name))
                  : '⚠ Tracked (Needs Metadata) — Staged for AI'
              });
            } else {
              ctx.appendScanLogEntry({
                status: 'new',
                filename: f.name,
                location: targetUnc,
                metaNote: '★ New File Staged — Ready for Copilot Metadata'
              });
            }

            if (stagedHit && stagedHit.hash !== hash) {
              delete ctx.stagedFilesMap[stagedHit.hash];
            }
            stagedRecordMap[hash] = finalRec;
            ctx.stagedFilesMap[hash] = {
              record: finalRec,
              file: f,
              cachedBytes: u8Bytes,
              handle: item.handle || null,
              folderName: finalRec.source_folder || stageSourceFolder,
              fromFolderScan: Boolean(isFolderScan || item.handle),
              size: Number(f.size) || (u8Bytes ? u8Bytes.length : 0),
              metadataApplied: Boolean((prevStaged && prevStaged.metadataApplied) || finalRec.status === 'verified' || mergeRes.metadataRetained),
              metadataRetained: Boolean(mergeRes.metadataRetained),
              metadataRestoredFromVault: Boolean(metaMatch && (metaMatch.reason === 'vault_hash' || metaMatch.matchedHash !== hash)),
              alreadyInCatalog: Boolean(catExisting),
              supersededHash: supersededHash || (prevStaged && prevStaged.supersededHash) || ''
            };
          }).catch(function (err) {
            failedCount += 1;
            if (failedNames.length < 5) failedNames.push(f.name);
            ctx.appendScanLogEntry({
              status: 'issue',
              filename: f.name,
              location: targetUnc,
              metaNote: 'Skipped during staging',
              detail: err && err.message ? err.message : 'Unreadable file'
            });
          }).then(function () {
            if (doExtract ? ((idx + 1) % 3 === 0) : ((idx + 1) % 10 === 0)) return ctx.yieldToUi();
          });
        });
      }, Promise.resolve()).then(function () {
        if (touchedCatalog) {
          ctx.saveStoredOverlay();
          ctx.renderCards();
        }
        if (isRescan || opts.folderName) {
          ctx.saveLastScanMeta({
            scanned_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
            folder_name: String(opts.folderName || (ctx.savedDirHandle && ctx.savedDirHandle.name) || ''),
            total_seen: validItems.length,
            new_count: added,
            skipped_existing: skippedExistingCount,
            restored_meta: restoredMetaCount
          });
          syncStageFolderUi();
        }

        if (progEl) {
          if (failedCount > 0) {
            progEl.hidden = false;
            progEl.classList.add('is-error');
            progEl.textContent = '⚠ ' + failedCount + ' file(s) could not be read (' + failedNames.join(', ') + '). ' + (added + updated) + ' staged cleanly.';
          } else if (isRescan) {
            progEl.hidden = false;
            progEl.classList.remove('is-error');
            if (added === 0 && updated === 0) {
              progEl.textContent = '✓ Rescan complete: No new files found — all ' + skippedExistingCount + ' catalog file(s) kept with original metadata.';
            } else {
              progEl.textContent = '✓ Rescan complete: ' + added + ' new file(s) staged' +
                (skippedExistingCount ? (' · ' + skippedExistingCount + ' existing skipped') : '') +
                (restoredMetaCount ? (' · ' + restoredMetaCount + ' recovered from Safety Vault') : '') + '.';
            }
          } else {
            progEl.hidden = true;
          }
        }

        ctx.stagedChunkIndex = 0;
        renderUploadStageUi();

        var wasStopped = Boolean(ctx.scanSession && ctx.scanSession.cancelled);
        var elapsedSec = ctx.scanSession && ctx.scanSession.startedAt ? ((Date.now() - ctx.scanSession.startedAt) / 1000).toFixed(2) : '0.00';
        var preservedTotal = retainedMetaCount + restoredMetaCount;
        var stagedCountNow = Object.keys(ctx.stagedFilesMap).length;
        ctx.finishScanStatusModal(
          wasStopped
            ? ('Scan Stopped (' + processedCount + ' of ' + validItems.length + ' checked)')
            : ((isRescan ? 'Folder Rescan Complete' : 'Fast Verification Complete') + ' — ' + validItems.length + ' file(s) checked in ' + elapsedSec + 's'),
          added + ' new staged · ' + skippedExistingCount + ' already accounted for · ' + preservedTotal + ' metadata retained · ' + failedCount + ' skipped/locked.',
          wasStopped ? 'is-warn' : 'is-done',
          stagedCountNow > 0 ? {
            label: 'Review Staged Files (' + stagedCountNow + ') →',
            onClick: ctx.closeScanStatusModal
          } : null
        );

        if (isRescan && added === 0 && updated === 0) {
          ctx.showToast('Rescan complete: No new files found (' + skippedExistingCount + ' existing unchanged).');
        } else {
          ctx.showToast(
            (isRescan ? 'Rescanned folder: ' : 'Staged ') +
            added + ' new' +
            (updated ? (', ' + updated + ' updated') : '') +
            (skippedExistingCount ? (', ' + skippedExistingCount + ' existing skipped') : '') +
            (preservedTotal ? (', ' + preservedTotal + ' metadata retained') : '') +
            (failedCount ? (', ' + failedCount + ' skipped') : '') + '.'
          );
        }
      });
    }

    function applyReplyToStagedQueue(options) {
      var opts = options || {};
      var replyEl = document.getElementById('llStageReplyInput');
      var statusEl = document.getElementById('llStageReplyStatus');
      var raw = replyEl ? replyEl.value : '';
      if (!raw || !raw.trim()) {
        if (opts.silentEmpty) return { ok: true, matchedCount: 0, unmatchedCount: 0 };
        if (statusEl) {
          statusEl.textContent = 'Paste Copilot’s reply above before clicking Apply Reply.';
          statusEl.classList.add('is-error');
        }
        return { ok: false, matchedCount: 0, unmatchedCount: 0 };
      }

      var stagedRecordMap = {};
      Object.keys(ctx.stagedFilesMap).forEach(function (h) {
        stagedRecordMap[h] = ctx.stagedFilesMap[h].record;
      });
      if (!Object.keys(stagedRecordMap).length) {
        if (statusEl) {
          statusEl.textContent = 'Stage files in Step 1 before applying a Copilot reply.';
          statusEl.classList.add('is-error');
        }
        return { ok: false, matchedCount: 0, unmatchedCount: 0 };
      }

      try {
        var parsed = parseAiBatchResponse(raw);
        if (!Object.keys(ctx.stagedShortIdMap).length) {
          getStagedBundle();
        }
        var plan = planAiBatchImport(parsed, stagedRecordMap, ctx.stagedShortIdMap);
        if (!plan.matched.length) {
          if (statusEl) {
            statusEl.textContent = 'No staged files matched that Copilot reply — check the Short IDs (L001…) or filenames.';
            statusEl.classList.add('is-error');
          }
          return { ok: false, matchedCount: 0, unmatchedCount: plan.unmatched.length };
        }

        plan.matched.forEach(function (m) {
          if (ctx.stagedFilesMap[m.file_hash]) {
            ctx.stagedFilesMap[m.file_hash].record = m.nextRecord;
            ctx.stagedFilesMap[m.file_hash].metadataApplied = true;
          }
        });
        if (replyEl) replyEl.value = '';
        ctx.stagedChunkIndex = 0;
        var nextBundle = renderUploadStageUi();
        if (opts.copyNextPrompt && nextBundle.items.length > 0) {
          ctx.copyText(
            nextBundle.promptText,
            'Applied ' + plan.matched.length + ' match(es) & copied next batch (' + nextBundle.firstId + '–' + nextBundle.lastId + ') prompt!'
          );
        }
        if (statusEl) {
          statusEl.classList.remove('is-error');
          statusEl.textContent = '✓ Applied Copilot metadata to ' + plan.matched.length + ' staged file(s)' +
            (plan.unmatched.length ? (' (' + plan.unmatched.length + ' unmatched item(s) ignored)') : '') +
            (nextBundle.untaggedCount > 0 ? (' — ' + nextBundle.untaggedCount + ' pending remain.') : ' — click Upload to Catalog when ready.');
        }
        return { ok: true, matchedCount: plan.matched.length, unmatchedCount: plan.unmatched.length };
      } catch (err) {
        if (statusEl) {
          statusEl.textContent = 'Error parsing Copilot reply: ' + err.message;
          statusEl.classList.add('is-error');
        }
        return { ok: false, matchedCount: 0, unmatchedCount: 0, error: err };
      }
    }

    function loadUnverifiedCatalogIntoStaged() {
      var unverifiedRecs = Object.keys(ctx.state)
        .map(function (h) { return ctx.state[h]; })
        .filter(function (r) { return r && r.status !== 'verified'; });
      if (!unverifiedRecs.length) {
        ctx.showToast('All catalog files are already Verified!');
        return;
      }
      unverifiedRecs.forEach(function (rec) {
        if (!ctx.stagedFilesMap[rec.file_hash]) {
          ctx.stagedFilesMap[rec.file_hash] = {
            record: normalizeRecord(rec, rec.file_hash),
            file: ctx.liveFileMap[rec.file_hash] || null,
            handle: ctx.liveHandleMap[rec.file_hash] || null,
            size: 0,
            metadataApplied: false,
            alreadyInCatalog: true
          };
        }
      });
      ctx.stagedChunkIndex = 0;
      renderUploadStageUi();
      ctx.showToast('Loaded ' + unverifiedRecs.length + ' unverified catalog file(s) into staging queue.');
    }

    function commitStagedUploads() {
      if (ctx.activeStageExtractPromise) {
        var inFlight = ctx.activeStageExtractPromise;
        return inFlight.then(function () {
          return commitStagedUploadsInner();
        });
      }
      return commitStagedUploadsInner();
    }

    function commitStagedUploadsInner() {
      var replyCheck = applyReplyToStagedQueue({ silentEmpty: true });
      if (!replyCheck.ok) return;

      var allHashes = Object.keys(ctx.stagedFilesMap);
      if (!allHashes.length) return;

      var verifiedOnlyCheck = document.getElementById('llStageVerifiedOnlyCheck');
      var onlyVerified = Boolean(verifiedOnlyCheck && verifiedOnlyCheck.checked);
      var statusEl = document.getElementById('llStageReplyStatus');

      var targetHashes = allHashes.filter(function (h) {
        if (!onlyVerified) return true;
        var ent = ctx.stagedFilesMap[h];
        return Boolean(ent && (ent.metadataApplied || ent.record.status === 'verified'));
      });
      if (!targetHashes.length) {
        if (statusEl) {
          statusEl.textContent = 'No staged files have verified Copilot metadata yet — apply a reply in Step 3 or uncheck "Only upload files that have Copilot metadata".';
          statusEl.classList.add('is-error');
        }
        return;
      }

      var uncIn = document.getElementById('llStageUncBaseInput');
      var stageUncVal = (uncIn && stripOuterQuotes(uncIn.value)) || '';
      if (stageUncVal && stageUncVal !== ctx.customUncBase) {
        ctx.customUncBase = stageUncVal;
        ctx.storedUncBase = stageUncVal;
        ctx.saveStoredUnc(ctx.customUncBase);
        ctx.copilotLocation = stageUncVal;
        ctx.saveStoredCopilotLocation(ctx.copilotLocation);
        var mainUncIn = document.getElementById('llUncBaseInput');
        if (mainUncIn) mainUncIn.value = ctx.customUncBase;
        var quickUncIn = document.getElementById('llQuickUncInput');
        if (quickUncIn) quickUncIn.value = ctx.customUncBase;
        var batchLocIn = document.getElementById('llCopilotLocationInput');
        if (batchLocIn) batchLocIn.value = ctx.customUncBase;
        if (!isPlaceholderUncBase(ctx.customUncBase)) {
          ctx.hidePlaceholderUncBanner();
        }
      }

      var isShared = Boolean(ctx.sharedFolderMeta && ctx.sharedFolderMeta.active);
      var nowIso = new Date().toISOString();
      var contribRecords = {};
      var uploadedMap = {};
      var linkedFolderName = String((ctx.savedDirHandle && ctx.savedDirHandle.name) || '').trim();
      var verifiedCount = 0;
      var needsCount = 0;
      var retainedCount = 0;
      var deletedChanged = false;
      var deletedArchiveChanged = false;

      targetHashes.forEach(function (h) {
        var entry = ctx.stagedFilesMap[h];
        var nextRec = normalizeRecord(Object.assign({}, entry.record, {
          source_folder: (entry.record && entry.record.source_folder) || entry.folderName || '',
          unc_path: buildUncPath(ctx.customUncBase, entry.record.relative_path || entry.record.filename),
          updated_at: entry.record.updated_at || nowIso
        }), h);
        if (!linkedFolderName && (nextRec.source_folder || entry.folderName)) {
          linkedFolderName = String(nextRec.source_folder || entry.folderName || '').trim();
        }

        var targetKey = h;
        var dupMatch = !ctx.state[targetKey] ? findExistingRecordMatch(nextRec, ctx.state) : null;
        if (dupMatch && dupMatch.record && ctx.state[dupMatch.hash]) {
          targetKey = dupMatch.hash;
          nextRec = normalizeRecord(Object.assign({}, nextRec, { file_hash: targetKey }), targetKey);
        }

        // Final safety net: never let a redundant unverified upload overwrite curated/verified metadata
        var safetyOrig = ctx.state[targetKey] || null;
        if (!safetyOrig) {
          var safetyHit = findExistingMetadataMatch(nextRec, ctx.state, isShared ? {} : ctx.baseCatalog.records, ctx.metadataVault);
          if (safetyHit && safetyHit.record) {
            safetyOrig = safetyHit.record;
          }
        }
        if (safetyOrig && hasCuratedMetadata(safetyOrig)) {
          var safeMerge = mergePreservingMetadata(safetyOrig, nextRec);
          nextRec = normalizeRecord(Object.assign({}, safeMerge.record, {
            file_hash: targetKey,
            source_folder: safeMerge.record.source_folder || nextRec.source_folder || '',
            updated_at: nowIso
          }), targetKey);
          if (safeMerge.metadataRetained) retainedCount += 1;
        } else if (entry.metadataRetained) {
          retainedCount += 1;
        }

        if (entry.supersededHash && entry.supersededHash !== targetKey && ctx.state[entry.supersededHash] && (isShared || !ctx.baseCatalog.records[entry.supersededHash])) {
          var oldSup = ctx.state[entry.supersededHash];
          if (hasCuratedMetadata(oldSup)) ctx.recordMetadataSnapshot(oldSup);
          delete ctx.state[entry.supersededHash];
          delete ctx.localOverlay[entry.supersededHash];
          if (isShared) delete ctx.sharedCatalogRecords[entry.supersededHash];
          delete ctx.liveFileMap[entry.supersededHash];
          delete ctx.liveHandleMap[entry.supersededHash];
          delete ctx.cachedBlobHashes[entry.supersededHash];
          ctx.dataStore.deleteFileBlob(entry.supersededHash);
        }

        if (ctx.deletedHashes[targetKey]) {
          delete ctx.deletedHashes[targetKey];
          deletedChanged = true;
        }
        if (ctx.deletedArchive[targetKey]) {
          delete ctx.deletedArchive[targetKey];
          deletedArchiveChanged = true;
        }
        if (isShared) {
          delete ctx.sharedDeletedTombstones[targetKey];
          if (nextRec.relative_path) {
            var nRelKey = normRelKey(nextRec.relative_path);
            Object.keys(ctx.sharedDeletedTombstones).forEach(function (tk) {
              var t = ctx.sharedDeletedTombstones[tk];
              if (t && t.relative_path && normRelKey(t.relative_path) === nRelKey && !hasDistinctFolderOrigin(t, nextRec)) {
                delete ctx.sharedDeletedTombstones[tk];
              }
            });
          }
        } else if (ctx.baseCatalog && ctx.baseCatalog.deleted_tombstones) {
          delete ctx.baseCatalog.deleted_tombstones[targetKey];
          if (nextRec.relative_path) {
            var bRelKey = normRelKey(nextRec.relative_path);
            Object.keys(ctx.baseCatalog.deleted_tombstones).forEach(function (tk) {
              var t = ctx.baseCatalog.deleted_tombstones[tk];
              if (t && t.relative_path && normRelKey(t.relative_path) === bRelKey && !hasDistinctFolderOrigin(t, nextRec)) {
                delete ctx.baseCatalog.deleted_tombstones[tk];
              }
            });
          }
        }
        ctx.bindLiveFile(targetKey, entry.file, entry.handle, entry.cachedBytes, nextRec, {
          batchSize: targetHashes.length,
          persistBlob: !entry.fromFolderScan && targetHashes.length <= 20
        });
        ctx.state[targetKey] = nextRec;
        uploadedMap[targetKey] = nextRec;
        if (isShared) {
          ctx.sharedCatalogRecords[targetKey] = nextRec;
        } else {
          if (ctx.siteApiActive || ctx.siteDataDirHandle) {
            ctx.baseCatalog.records[targetKey] = nextRec;
          }
          ctx.localOverlay[targetKey] = nextRec;
        }
        if (hasCuratedMetadata(nextRec)) ctx.recordMetadataSnapshot(nextRec);
        contribRecords[targetKey] = buildContributionPayload(nextRec, nextRec);
        if (nextRec.status === 'verified') verifiedCount += 1;
        else needsCount += 1;
        delete ctx.stagedFilesMap[h];
        delete ctx.excludedStageHashes[h];
      });

      if (deletedChanged) ctx.saveStoredDeleted();
      if (deletedArchiveChanged) ctx.saveDeletedArchive();
      if (isShared) {
        ctx.sharedFolderMeta.recordCount = Object.keys(ctx.state).length;
        ctx.saveSharedFolderState();
        if (typeof ctx.syncSharedFolderBarUi === 'function') ctx.syncSharedFolderBarUi();
      } else {
        ctx.saveStoredOverlay();
      }
      ctx.maybeShowPlaceholderUncBanner();
      syncStageFolderUi();
      ctx.renderCards();

      var stamp = nowIso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
      var outFileName = 'upload_batch_' + stamp + '.json';
      var outJson = JSON.stringify({
        schema_version: '1.0',
        submitted_at: nowIso,
        records: contribRecords
      }, null, 2) + '\n';

      var remainingCount = Object.keys(ctx.stagedFilesMap).length;
      if (remainingCount === 0) {
        closeUploadStageModal();
      } else {
        ctx.stagedChunkIndex = 0;
        renderUploadStageUi();
        if (statusEl) {
          statusEl.classList.remove('is-error');
          statusEl.textContent = '✓ Uploaded ' + targetHashes.length + ' file(s) to catalog. ' + remainingCount + ' pending file(s) remain staged.';
        }
      }

      var uploadedKeys = Object.keys(uploadedMap);
      var hasRealUploaded = uploadedKeys.some(function (k) { return !isDemoSampleHash(k); });
      var siteSyncPromise = (!isShared && (ctx.siteApiActive || ctx.siteDataDirHandle))
        ? ctx.syncSiteBaseline({
            action: 'merge',
            records: uploadedMap,
            linked_folder: linkedFolderName ? {
              folder_name: linkedFolderName,
              unc_base: isPlaceholderUncBase(ctx.customUncBase) ? '' : ctx.customUncBase,
              file_count: uploadedKeys.length
            } : null,
            base_unc_path: isPlaceholderUncBase(ctx.customUncBase) ? '' : ctx.customUncBase,
            allow_resurrect: true,
            prefer_incoming_fields: true,
            drop_demo_samples: hasRealUploaded
          }, { syncedHashes: uploadedKeys })
        : Promise.resolve({ ok: false, skipped: true });

      Promise.all([
        ctx.writeContributionToFolder(outFileName, outJson),
        siteSyncPromise
      ]).then(function (pair) {
        var wroteDirectly = Boolean(pair && pair[0]);
        var siteRes = pair && pair[1];
        var savedToSite = Boolean(siteRes && siteRes.ok);
        if (wroteDirectly && isShared) {
          ctx.syncWriteSharedCatalog();
        }
        if (!wroteDirectly && !savedToSite && verifiedCount > 0) {
          ctx.downloadTextFile(outFileName, outJson);
        }
        ctx.showToast(
          'Uploaded ' + targetHashes.length + ' lesson(s) (' +
          verifiedCount + ' Verified, ' + needsCount + ' Needs Metadata' +
          (retainedCount ? (', ' + retainedCount + ' metadata retained') : '') + ')' +
          (savedToSite ? (' & saved to ' + ctx.siteCatalogFile + '.') : (wroteDirectly ? (' & saved _contributions/' + outFileName + '.') : '.'))
        );
      });
    }

    return {
      applyAiBatchImport: applyAiBatchImport,
      applyReplyToStagedQueue: applyReplyToStagedQueue,
      closeAiBatchModal: closeAiBatchModal,
      closeUploadStageModal: closeUploadStageModal,
      commitStagedUploads: commitStagedUploads,
      commitStagedUploadsInner: commitStagedUploadsInner,
      downloadBatchAsZip: downloadBatchAsZip,
      downloadBatchIndividually: downloadBatchIndividually,
      downloadSingleRecordFile: downloadSingleRecordFile,
      ensureStagedTextExtracted: ensureStagedTextExtracted,
      formatBytesShort: formatBytesShort,
      getBatchChunkSize: getBatchChunkSize,
      getCurrentCopilotBundle: getCurrentCopilotBundle,
      getStagedBundle: getStagedBundle,
      loadUnverifiedCatalogIntoStaged: loadUnverifiedCatalogIntoStaged,
      openAiBatchModal: openAiBatchModal,
      openUploadStageModal: openUploadStageModal,
      previewAiBatchText: previewAiBatchText,
      renderAiBatchPreview: renderAiBatchPreview,
      renderCopilotBatchFilesList: renderCopilotBatchFilesList,
      renderUploadStageUi: renderUploadStageUi,
      stageDiscoveredFiles: stageDiscoveredFiles,
      syncBatchDownloadBar: syncBatchDownloadBar,
      syncStageFolderUi: syncStageFolderUi,
      syncStageLocationFromInput: syncStageLocationFromInput,
      syncUploadStageOutputs: syncUploadStageOutputs
    };
  }

  return { createBatchController: createBatchController };
}));
