/*
 * DLA MilSpec Finder — Lessons Learned Modal Controllers (Backup/Server Rollback, Delete, Clear, Preview, Editor)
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
  if (root) root.LessonsUiModals = api;
}(typeof window !== 'undefined' ? window : globalThis, function (sync, extractors, exporter) {
  'use strict';

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function createModalsController(ctx) {
    var DATA_DELETED_ARCHIVE_KEY = sync.DATA_DELETED_ARCHIVE_KEY;
    var DATA_VAULT_KEY = sync.DATA_VAULT_KEY;
    var applyRecordDeletion = sync.applyRecordDeletion;
    var buildAiPrompt = sync.buildAiPrompt;
    var buildDeleteContributionPayload = sync.buildDeleteContributionPayload;
    var buildSpecFinderUrl = sync.buildSpecFinderUrl;
    var extractPptxMediaImagesFromBytes = extractors.extractPptxMediaImagesFromBytes;
    var extractSpecReferences = sync.extractSpecReferences;
    var findRelatedLessons = sync.findRelatedLessons;
    var hasCuratedMetadata = sync.hasCuratedMetadata;
    var normalizeRecord = sync.normalizeRecord;
    var parseAiMetadataResponse = sync.parseAiMetadataResponse;
    var parseSearchQuery = sync.parseSearchQuery;


    function formatBackupBytes(bytes) {
      var n = Number(bytes) || 0;
      if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
      if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
      return n + ' B';
    }

    function restoreServerBackupSnapshot(filename) {
      if (!ctx.siteApiActive || !ctx.siteApiBaseUrl || typeof fetch !== 'function') {
        return Promise.resolve(false);
      }
      var stEl = document.getElementById('llBackupStatus');
      if (stEl) {
        stEl.classList.remove('is-error');
        stEl.textContent = 'Restoring snapshot ' + filename + '…';
      }
      return fetch(ctx.siteApiBaseUrl + '/backups/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Lessons-Client-Id': ctx.siteClientId
        },
        body: JSON.stringify({ filename: filename })
      }).then(function (res) {
        return res.json().then(function (data) {
          if (!res.ok || !data || !data.ok) {
            throw new Error((data && data.error) || ('HTTP ' + res.status));
          }
          if (typeof ctx.applyAuthoritativeSiteCatalog === 'function') {
            ctx.applyAuthoritativeSiteCatalog(data.catalog);
          }
          renderBackupModalUi();
          renderServerBackupsList(data.backups || []);
          if (stEl) {
            stEl.classList.remove('is-error');
            stEl.textContent = '✓ Rolled back server baseline to ' + filename + ' (' + ((data.stats && data.stats.total) || 0) + ' lessons). Pre-restore snapshot saved automatically.';
          }
          ctx.showToast('Restored server snapshot ' + filename + '.');
          return true;
        });
      }).catch(function (err) {
        if (stEl) {
          stEl.classList.add('is-error');
          stEl.textContent = 'Failed to restore snapshot: ' + (err && err.message ? err.message : String(err));
        }
        return false;
      });
    }

    function renderServerBackupsList(backups) {
      var section = document.getElementById('llServerBackupsSection');
      var listEl = document.getElementById('llServerBackupsList');
      if (!section || !listEl) return;
      section.hidden = !ctx.siteApiActive;
      if (!ctx.siteApiActive) return;
      listEl.replaceChildren();
      if (!Array.isArray(backups) || !backups.length) {
        listEl.appendChild(el('div', 'll-batch-files-empty', 'No rolling server snapshots yet. Snapshots are created automatically before every baseline write.'));
        return;
      }
      backups.forEach(function (bk) {
        var row = el('div', 'll-deleted-row');
        var info = el('div', 'll-deleted-info');
        var titleRow = el('div', 'll-batch-file-name-row');
        titleRow.appendChild(el('strong', null, bk.filename));
        if (bk.record_count !== null && bk.record_count !== undefined) {
          titleRow.appendChild(el('span', 'll-meta-chip', bk.record_count + ' lessons'));
        }
        titleRow.appendChild(el('span', 'll-meta-chip', formatBackupBytes(bk.size)));
        info.appendChild(titleRow);
        var ts = bk.created_at ? String(bk.created_at).replace('T', ' ').slice(0, 19) + ' UTC' : '';
        info.appendChild(el('div', 'll-batch-file-path', ts));
        row.appendChild(info);

        var restoreBtn = el('button', 'saved-link-add ll-mini-btn', '↺ Restore Snapshot');
        restoreBtn.type = 'button';
        restoreBtn.addEventListener('click', function () {
          restoreServerBackupSnapshot(bk.filename);
        });
        row.appendChild(restoreBtn);
        listEl.appendChild(row);
      });
    }

    function loadAndRenderServerBackups() {
      var section = document.getElementById('llServerBackupsSection');
      var listEl = document.getElementById('llServerBackupsList');
      if (!section || !listEl) return Promise.resolve([]);
      if (!ctx.siteApiActive || !ctx.siteApiBaseUrl || typeof fetch !== 'function') {
        section.hidden = true;
        return Promise.resolve([]);
      }
      section.hidden = false;
      listEl.replaceChildren(el('div', 'll-batch-files-empty', 'Loading server snapshots…'));
      return fetch(ctx.siteApiBaseUrl + '/backups', { cache: 'no-store' })
        .then(function (res) { return res.json(); })
        .then(function (data) {
          var list = (data && Array.isArray(data.backups)) ? data.backups : [];
          renderServerBackupsList(list);
          return list;
        })
        .catch(function () {
          listEl.replaceChildren(el('div', 'll-batch-files-empty', 'Unable to load server snapshots right now.'));
          return [];
        });
    }


    function renderBackupModalUi() {
      var summaryEl = document.getElementById('llBackupSummaryChip');
      var listEl = document.getElementById('llDeletedRecoveryList');
      var restoreAllBtn = document.getElementById('llBackupRestoreAllDeletedBtn');
      var allRecs = Object.keys(ctx.state).map(function (k) { return ctx.state[k]; });
      var verCount = allRecs.filter(function (r) { return r && r.status === 'verified'; }).length;
      var vaultCount = Object.keys(ctx.metadataVault).length;
      var delHashes = ctx.getAllDeletedHashesList();

      if (summaryEl) {
        summaryEl.textContent = allRecs.length + ' active (' + verCount + ' verified) · ' +
          vaultCount + ' in Safety Vault · ' + delHashes.length + ' deleted recoverable';
      }
      if (restoreAllBtn) {
        restoreAllBtn.disabled = delHashes.length === 0;
        restoreAllBtn.textContent = 'Restore All Deleted (' + delHashes.length + ')';
      }
      if (!listEl) return;
      listEl.replaceChildren();
      if (!delHashes.length) {
        listEl.appendChild(el('div', 'll-batch-files-empty', 'No deleted lessons waiting for recovery. Any deleted lesson automatically archives here with its original metadata intact.'));
        return;
      }

      delHashes.sort(function (a, b) {
        var ta = (ctx.deletedArchive[a] && ctx.deletedArchive[a].deleted_at) ||
          (ctx.sharedDeletedTombstones[a] && ctx.sharedDeletedTombstones[a].deleted_at) ||
          (ctx.baseCatalog && ctx.baseCatalog.deleted_tombstones && ctx.baseCatalog.deleted_tombstones[a] && ctx.baseCatalog.deleted_tombstones[a].deleted_at) || '';
        var tb = (ctx.deletedArchive[b] && ctx.deletedArchive[b].deleted_at) ||
          (ctx.sharedDeletedTombstones[b] && ctx.sharedDeletedTombstones[b].deleted_at) ||
          (ctx.baseCatalog && ctx.baseCatalog.deleted_tombstones && ctx.baseCatalog.deleted_tombstones[b] && ctx.baseCatalog.deleted_tombstones[b].deleted_at) || '';
        return tb.localeCompare(ta);
      });

      delHashes.forEach(function (h) {
        var ent = ctx.deletedArchive[h];
        var tomb = ctx.sharedDeletedTombstones[h] || (ctx.baseCatalog && ctx.baseCatalog.deleted_tombstones && ctx.baseCatalog.deleted_tombstones[h]);
        var rec = (ent && ent.record) || ctx.metadataVault[h] || ctx.baseCatalog.records[h] || tomb;
        if (!rec) return;
        var norm = normalizeRecord(rec, h);
        var row = el('div', 'll-deleted-row');
        var info = el('div', 'll-deleted-info');
        var titleRow = el('div', 'll-batch-file-name-row');
        titleRow.appendChild(el('strong', null, norm.title || norm.filename));
        titleRow.appendChild(el('span', 'll-status-chip ' + (norm.status === 'verified' ? 'is-verified' : 'is-needs'), norm.status === 'verified' ? 'Verified' : 'Needs Metadata'));
        if (norm.category) titleRow.appendChild(el('span', 'll-meta-chip', norm.category));
        info.appendChild(titleRow);

        var delDate = (ent && ent.deleted_at) || (tomb && tomb.deleted_at) || '';
        var subParts = [norm.filename || h.slice(0, 12)];
        if (delDate) subParts.push('Deleted ' + delDate.slice(0, 10));
        if (norm.key_takeaway) subParts.push('Takeaway: ' + norm.key_takeaway);
        var subLine = el('div', 'll-batch-file-path', subParts.join(' · '));
        info.appendChild(subLine);
        row.appendChild(info);

        var recBtn = el('button', 'saved-link-add ll-mini-btn', '↺ Restore');
        recBtn.type = 'button';
        recBtn.addEventListener('click', function () {
          if (ctx.restoreDeletedRecord(h)) {
            ctx.renderCards();
            renderBackupModalUi();
            if (typeof ctx.syncSharedFolderBarUi === 'function') ctx.syncSharedFolderBarUi();
            ctx.showToast('Restored "' + (norm.title || norm.filename) + '" with original metadata.');
          }
        });
        row.appendChild(recBtn);
        listEl.appendChild(row);
      });
    }

    function openBackupModal() {
      var modal = document.getElementById('llBackupModal');
      if (!modal) return;
      var stEl = document.getElementById('llBackupStatus');
      if (stEl) {
        stEl.textContent = '';
        stEl.classList.remove('is-error');
      }
      renderBackupModalUi();
      loadAndRenderServerBackups();
      modal.hidden = false;
      var expBtn = document.getElementById('llBackupExportJsonBtn');
      if (expBtn) expBtn.focus();
    }

    function closeBackupModal() {
      var modal = document.getElementById('llBackupModal');
      if (modal) modal.hidden = true;
    }

    function openDeleteConfirmModal(hashOrHashes) {
      var rawList = Array.isArray(hashOrHashes) ? hashOrHashes : [hashOrHashes];
      var seen = {};
      var validHashes = [];
      rawList.forEach(function (h) {
        var norm = String(h || '').trim().toLowerCase();
        if (norm && !seen[norm] && ctx.state[norm]) {
          seen[norm] = true;
          validHashes.push(norm);
        }
      });
      var modal = document.getElementById('llDeleteConfirmModal');
      if (!validHashes.length || !modal) return;
      ctx.pendingDeleteHashes = validHashes;
      ctx.pendingDeleteHash = validHashes[0];
      var descEl = document.getElementById('llDeleteConfirmDesc');
      if (descEl) {
        if (validHashes.length === 1) {
          var singleRec = ctx.state[validHashes[0]];
          descEl.textContent = 'Are you sure you want to delete "' + (singleRec.title || singleRec.filename) + '" (' + (singleRec.filename || validHashes[0].slice(0, 12)) + ') from the catalog?';
        } else {
          descEl.textContent = 'Are you sure you want to delete ' + validHashes.length + ' selected lessons from the catalog?';
        }
      }
      var metaEl = document.getElementById('llDeleteConfirmMeta');
      if (metaEl) {
        metaEl.textContent = 'Original metadata is automatically preserved in the Safety Vault — restore anytime under Backup / Restore or if the file is re-uploaded.';
      }
      modal.hidden = false;
      var cancelBtn = document.getElementById('llCancelDeleteBtn');
      if (cancelBtn) cancelBtn.focus();
    }

    function closeDeleteConfirmModal() {
      var modal = document.getElementById('llDeleteConfirmModal');
      if (modal) modal.hidden = true;
      ctx.pendingDeleteHash = '';
      ctx.pendingDeleteHashes = [];
    }

    function executeConfirmedDelete() {
      var hashes = (ctx.pendingDeleteHashes && ctx.pendingDeleteHashes.length)
        ? ctx.pendingDeleteHashes.slice()
        : (ctx.pendingDeleteHash ? [ctx.pendingDeleteHash] : []);
      var deletedCount = 0;
      var lastTitle = '';
      var anyBaseDeleted = false;
      var pinnedChanged = false;
      var isShared = Boolean(ctx.sharedFolderMeta && ctx.sharedFolderMeta.active);
      var nowDate = new Date();
      var nowIso = nowDate.toISOString();
      var deletedRecs = [];

      hashes.forEach(function (hash) {
        var rec = ctx.state[hash];
        if (!rec) return;
        deletedCount += 1;
        lastTitle = rec.title || rec.filename;
        var isBase = !isShared && Boolean(ctx.baseCatalog.records[hash]);
        var snapshot = normalizeRecord(rec, hash);
        deletedRecs.push(snapshot);
        if (hasCuratedMetadata(snapshot)) {
          ctx.recordMetadataSnapshot(snapshot);
        }
        ctx.deletedArchive[hash] = {
          record: snapshot,
          deleted_at: nowIso,
          is_base: isBase
        };

        var delRes = applyRecordDeletion(ctx.state, ctx.deletedHashes, hash, isBase);
        ctx.state = delRes.nextRecords;
        ctx.deletedHashes = delRes.nextDeleted;
        if (isBase) anyBaseDeleted = true;
        delete ctx.localOverlay[hash];
        if (isShared) {
          delete ctx.sharedCatalogRecords[hash];
          ctx.sharedDeletedTombstones[hash] = {
            file_hash: hash,
            relative_path: snapshot.relative_path || '',
            filename: snapshot.filename || '',
            title: snapshot.title || snapshot.filename || '',
            source_folder: snapshot.source_folder || '',
            deleted_at: nowIso
          };
        } else if (ctx.siteApiActive || ctx.siteDataDirHandle) {
          delete ctx.baseCatalog.records[hash];
          if (!ctx.baseCatalog.deleted_tombstones) ctx.baseCatalog.deleted_tombstones = {};
          ctx.baseCatalog.deleted_tombstones[hash] = {
            file_hash: hash,
            relative_path: snapshot.relative_path || '',
            filename: snapshot.filename || '',
            title: snapshot.title || snapshot.filename || '',
            source_folder: snapshot.source_folder || '',
            deleted_at: nowIso
          };
        }
        if (ctx.selectedBulkHashes[hash]) delete ctx.selectedBulkHashes[hash];
        if (ctx.pinnedHashes[hash]) {
          delete ctx.pinnedHashes[hash];
          pinnedChanged = true;
        }

        if (ctx.activeBlobUrls[hash]) {
          try { URL.revokeObjectURL(ctx.activeBlobUrls[hash]); } catch (_e) { /* ignore */ }
          delete ctx.activeBlobUrls[hash];
        }
        delete ctx.liveFileMap[hash];
        delete ctx.liveHandleMap[hash];
        delete ctx.cachedBlobHashes[hash];
        ctx.dataStore.deleteFileBlob(hash);
      });

      if (!deletedCount) {
        closeDeleteConfirmModal();
        return;
      }

      ctx.saveDeletedArchive();
      if (anyBaseDeleted) ctx.saveStoredDeleted();
      if (pinnedChanged) ctx.saveStoredPinned();
      if (isShared) {
        ctx.sharedFolderMeta.recordCount = Object.keys(ctx.state).length;
        ctx.saveSharedFolderState();
        if (typeof ctx.syncSharedFolderBarUi === 'function') ctx.syncSharedFolderBarUi();
      } else {
        ctx.saveStoredOverlay();
        if ((ctx.siteApiActive || ctx.siteDataDirHandle) && typeof ctx.syncSharedFolderBarUi === 'function') {
          ctx.syncSharedFolderBarUi();
        }
      }

      var shouldClosePreview = hashes.indexOf(ctx.activePreviewHash) !== -1;
      var shouldCloseEditor = hashes.indexOf(ctx.activeEditingHash) !== -1;
      closeDeleteConfirmModal();
      if (shouldClosePreview) closePreviewModal();
      if (shouldCloseEditor) closeEditorModal();

      ctx.renderCards();
      var bkModal = document.getElementById('llBackupModal');
      if (bkModal && !bkModal.hidden) renderBackupModalUi();

      if (isShared && ctx.activeDirHandle) {
        var delStamp = nowIso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
        var delJson = JSON.stringify(buildDeleteContributionPayload(deletedRecs, nowDate), null, 2) + '\n';
        ctx.writeContributionToFolder('delete_' + delStamp + '.json', delJson).then(function () {
          if (typeof ctx.syncWriteSharedCatalog === 'function') {
            return ctx.syncWriteSharedCatalog();
          }
        });
      } else if (!isShared && (ctx.siteApiActive || ctx.siteDataDirHandle)) {
        ctx.syncSiteBaseline({
          action: 'delete',
          deleted: deletedRecs,
          deleted_at: nowIso
        }, { syncedHashes: hashes });
      }

      ctx.showToast(
        deletedCount === 1
          ? ('Deleted "' + lastTitle + '" (metadata saved in Backup / Restore vault).')
          : ('Deleted ' + deletedCount + ' selected lessons (metadata saved in Backup / Restore vault).')
      );
    }

    function renderPreviewSlides(rec, activeQuery) {
      var slideNav = document.getElementById('llPreviewSlideNav');
      var slidesHost = document.getElementById('llPreviewSlidesHost');
      var pages = (rec && Array.isArray(rec.extracted_text)) ? rec.extracted_text : [];
      if (!slidesHost) return;

      if (!pages.length) {
        if (slideNav) {
          slideNav.hidden = true;
          slideNav.replaceChildren();
        }
        slidesHost.replaceChildren();
        return;
      }

      if (ctx.previewSlideIndex < 0) ctx.previewSlideIndex = 0;
      if (ctx.previewSlideIndex >= pages.length) ctx.previewSlideIndex = pages.length - 1;

      var includeTerms = parseSearchQuery(activeQuery || '').include;
      var hitSet = {};
      if (includeTerms.length) {
        pages.forEach(function (pg, idx) {
          var lower = String((pg && pg.text) || '').toLowerCase();
          var anyHit = includeTerms.some(function (t) { return lower.indexOf(t) !== -1; });
          if (anyHit) hitSet[idx] = true;
        });
      }

      if (slideNav) {
        slideNav.replaceChildren();
        if (pages.length <= 1) {
          slideNav.hidden = true;
        } else {
          slideNav.hidden = false;
          var ctrlRow = el('div', 'll-slide-nav-controls');
          var modeGroup = el('div', 'll-slide-mode-group');
          var allBtn = el('button', 'export-button ll-mini-btn ll-slide-nav-btn' + (ctx.previewSlideMode === 'all' ? ' is-active' : ''), 'All Slides');
          allBtn.type = 'button';
          allBtn.addEventListener('click', function () {
            ctx.previewSlideMode = 'all';
            renderPreviewSlides(rec, activeQuery);
          });
          var singleBtn = el('button', 'export-button ll-mini-btn ll-slide-nav-btn' + (ctx.previewSlideMode === 'single' ? ' is-active' : ''), 'Single Slide');
          singleBtn.type = 'button';
          singleBtn.addEventListener('click', function () {
            ctx.previewSlideMode = 'single';
            renderPreviewSlides(rec, activeQuery);
          });
          modeGroup.appendChild(allBtn);
          modeGroup.appendChild(singleBtn);
          ctrlRow.appendChild(modeGroup);

          if (ctx.previewSlideMode === 'single') {
            var stepGroup = el('div', 'll-slide-step-group');
            var prevBtn = el('button', 'export-button ll-mini-btn ll-slide-nav-btn', '← Prev');
            prevBtn.type = 'button';
            prevBtn.disabled = ctx.previewSlideIndex <= 0;
            prevBtn.addEventListener('click', function () {
              if (ctx.previewSlideIndex > 0) {
                ctx.previewSlideIndex -= 1;
                renderPreviewSlides(rec, activeQuery);
              }
            });
            var posLbl = el('span', 'll-slide-pos-label', 'Slide ' + (ctx.previewSlideIndex + 1) + ' / ' + pages.length);
            var nextBtn = el('button', 'export-button ll-mini-btn ll-slide-nav-btn', 'Next →');
            nextBtn.type = 'button';
            nextBtn.disabled = ctx.previewSlideIndex >= pages.length - 1;
            nextBtn.addEventListener('click', function () {
              if (ctx.previewSlideIndex < pages.length - 1) {
                ctx.previewSlideIndex += 1;
                renderPreviewSlides(rec, activeQuery);
              }
            });
            stepGroup.appendChild(prevBtn);
            stepGroup.appendChild(posLbl);
            stepGroup.appendChild(nextBtn);
            ctrlRow.appendChild(stepGroup);
          }
          slideNav.appendChild(ctrlRow);

          var chipsWrap = el('div', 'll-slide-chips');
          pages.forEach(function (pg, idx) {
            var chipCls = 'll-slide-chip' + (idx === ctx.previewSlideIndex ? ' is-active' : '') + (hitSet[idx] ? ' has-hit' : '');
            var cBtn = el('button', chipCls, 'Slide ' + pg.slide_or_page);
            cBtn.type = 'button';
            cBtn.title = hitSet[idx] ? 'Search term match on Slide/Page ' + pg.slide_or_page : 'Jump to Slide/Page ' + pg.slide_or_page;
            cBtn.addEventListener('click', function () {
              ctx.previewSlideIndex = idx;
              if (ctx.previewSlideMode === 'single') {
                renderPreviewSlides(rec, activeQuery);
              } else {
                Array.prototype.forEach.call(chipsWrap.querySelectorAll('.ll-slide-chip'), function (other, oIdx) {
                  other.classList.toggle('is-active', oIdx === idx);
                });
                var targetPageEl = document.getElementById('llPreviewSlide-' + idx);
                if (targetPageEl && typeof targetPageEl.scrollIntoView === 'function') {
                  targetPageEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
              }
            });
            chipsWrap.appendChild(cBtn);
          });
          slideNav.appendChild(chipsWrap);
        }
      }

      slidesHost.replaceChildren();
      var subset = ctx.previewSlideMode === 'single'
        ? [{ pg: pages[ctx.previewSlideIndex], idx: ctx.previewSlideIndex }]
        : pages.map(function (pg, idx) { return { pg: pg, idx: idx }; });
      subset.forEach(function (itemObj) {
        var pg = itemObj.pg;
        var item = el('div', 'll-extract-page');
        item.id = 'llPreviewSlide-' + itemObj.idx;
        var headingTxt = 'Slide / Page ' + pg.slide_or_page + (hitSet[itemObj.idx] ? ' ★ Search match' : '');
        item.appendChild(el('strong', null, headingTxt));
        ctx.appendHighlightedText(item, pg.text || '', activeQuery);
        slidesHost.appendChild(item);
      });
    }

    // Document / Slide Preview Modal
    function openPreviewModal(fileHash, previewOpts) {
      var rec = ctx.state[fileHash];
      var modal = document.getElementById('llPreviewModal');
      if (!rec || !modal) return;
      ctx.activePreviewHash = fileHash;
      ctx.previewSlideMode = 'all';
      ctx.previewSlideIndex = 0;
      if (!previewOpts || !previewOpts.skipUrlSync) {
        ctx.syncUrlFromState();
      }

      document.getElementById('llPreviewTitle').textContent = rec.title || rec.filename;
      var metaParts = [(rec.file_type || 'FILE').toUpperCase()];
      if (rec.severity) metaParts.push(rec.severity.toUpperCase());
      if (rec.lifecycle_phase) metaParts.push(rec.lifecycle_phase);
      if (rec.incident_date) metaParts.push(rec.incident_date);
      if (rec.extracted_text && rec.extracted_text.length) {
        metaParts.push(rec.extracted_text.length + ' slide/pages');
      }
      if (rec.program_or_system) metaParts.push(rec.program_or_system);
      if (rec.category) metaParts.push(rec.category);
      document.getElementById('llPreviewMeta').textContent = metaParts.join(' · ');

      var previewPinBtn = document.getElementById('llPreviewPinBtn');
      if (previewPinBtn) {
        var isPinned = Boolean(ctx.pinnedHashes[fileHash]);
        previewPinBtn.textContent = isPinned ? '★ Pinned' : '☆ Pin';
        previewPinBtn.setAttribute('aria-pressed', isPinned ? 'true' : 'false');
        previewPinBtn.classList.toggle('is-active', isPinned);
      }

      var ft = String(rec.file_type || '').toLowerCase();
      var canExtractNow = ctx.isFileDownloadable(fileHash) &&
        (ft === 'pptx' || ft === 'docx' || ft === 'pdf') &&
        (!rec.extracted_text || !rec.extracted_text.length);
      var previewExtractBtn = document.getElementById('llPreviewExtractNowBtn');
      if (previewExtractBtn) previewExtractBtn.hidden = !canExtractNow;

      var uncSpan = document.getElementById('llPreviewUncPath');
      var displayPath = rec.unc_path || rec.relative_path || rec.filename;
      uncSpan.textContent = displayPath;
      uncSpan.title = displayPath;

      var openSlot = document.getElementById('llPreviewOpenSlot');
      if (openSlot) {
        openSlot.replaceChildren();
        openSlot.appendChild(ctx.createOpenFileControl(rec, 'll-preview-open-btn'));
      }

      var sumBox = document.getElementById('llPreviewSummaryBox');
      sumBox.replaceChildren();
      var previewSpecs = extractSpecReferences(rec);
      var hasThumb = Boolean(rec.thumbnail_data && String(rec.thumbnail_data).indexOf('data:image/') === 0);
      var hasSummaryRows = Boolean(
        rec.key_takeaway || rec.root_cause || rec.ai_summary || rec.review_check ||
        rec.incident_date || previewSpecs.length || hasThumb
      );
      sumBox.hidden = !hasSummaryRows;
      if (hasThumb) {
        var pThumb = document.createElement('img');
        pThumb.className = 'll-preview-thumb';
        pThumb.src = rec.thumbnail_data;
        pThumb.alt = (rec.title || rec.filename || 'Presentation') + ' cover thumbnail';
        sumBox.appendChild(pThumb);
      }
      if (rec.key_takeaway) {
        var pTake = el('p');
        pTake.appendChild(el('strong', null, 'Key Takeaway: '));
        pTake.appendChild(document.createTextNode(rec.key_takeaway));
        sumBox.appendChild(pTake);
      }
      if (rec.root_cause) {
        var pRoot = el('p');
        pRoot.appendChild(el('strong', null, 'Root Cause: '));
        pRoot.appendChild(document.createTextNode(rec.root_cause));
        sumBox.appendChild(pRoot);
      }
      if (rec.review_check) {
        var pCheck = el('p');
        pCheck.appendChild(el('strong', null, 'Review Check: '));
        pCheck.appendChild(document.createTextNode(rec.review_check));
        sumBox.appendChild(pCheck);
      }
      if (rec.ai_summary) {
        var pSum = el('p');
        pSum.appendChild(el('strong', null, 'Summary: '));
        pSum.appendChild(document.createTextNode(rec.ai_summary));
        sumBox.appendChild(pSum);
      }
      if (rec.incident_date) {
        var pDate = el('p');
        pDate.appendChild(el('strong', null, 'Incident Date: '));
        pDate.appendChild(document.createTextNode(rec.incident_date));
        sumBox.appendChild(pDate);
      }
      if (previewSpecs.length) {
        var specBar = el('div', 'll-specs-row');
        previewSpecs.forEach(function (sp) {
          var spLink = document.createElement('a');
          spLink.className = 'll-spec-link';
          spLink.href = buildSpecFinderUrl(sp);
          spLink.target = '_blank';
          spLink.rel = 'noopener noreferrer';
          spLink.textContent = sp + ' ↗';
          spLink.title = 'Open ' + sp + ' in DLA MilSpec Finder';
          specBar.appendChild(spLink);
        });
        sumBox.appendChild(specBar);
      }

      var contentEl = document.getElementById('llPreviewContent');
      contentEl.replaceChildren();

      var isLivePdf = ft === 'pdf' && ctx.isFileDownloadable(rec.file_hash);
      if (isLivePdf) {
        ctx.getLiveBlobUrl(rec).then(function (blobUrl) {
          if (ctx.activePreviewHash !== rec.file_hash) return;
          if (!blobUrl) {
            if (!rec.extracted_text || !rec.extracted_text.length) {
              var expiredBox = el('div', 'll-preview-empty');
              expiredBox.appendChild(document.createTextNode('Local PDF handle could not be read or expired. Click '));
              expiredBox.appendChild(el('strong', null, 'Browse Drive / Share'));
              expiredBox.appendChild(document.createTextNode(' or re-select the folder to re-link live PDF previews.'));
              contentEl.appendChild(expiredBox);
            }
            return;
          }
          var frame = document.createElement('iframe');
          frame.className = 'll-pdf-frame';
          frame.title = (rec.title || rec.filename || 'PDF') + ' preview';
          frame.src = blobUrl;
          contentEl.insertBefore(frame, contentEl.firstChild);
        });
      } else if (ft === 'pptx' && ctx.isFileDownloadable(rec.file_hash)) {
        ctx.getLiveFileObject(rec).then(function (fileObj) {
          return fileObj ? ctx.fileObjToUint8Array(fileObj) : null;
        }).then(function (u8) {
          return u8 ? extractPptxMediaImagesFromBytes(u8, 4) : [];
        }).then(function (imgs) {
          if (ctx.activePreviewHash !== rec.file_hash || !imgs || !imgs.length) return;
          var strip = el('div', 'll-preview-media-strip');
          imgs.forEach(function (im) {
            if (!im || !im.dataUrl) return;
            var mImg = document.createElement('img');
            mImg.className = 'll-preview-media-img';
            mImg.src = im.dataUrl;
            mImg.alt = (im.name || 'PPTX slide media') + ' preview';
            mImg.title = (im.name || 'Embedded image') + ' (click to zoom)';
            mImg.addEventListener('click', function () {
              mImg.classList.toggle('is-zoomed');
            });
            strip.appendChild(mImg);
          });
          if (strip.children.length) {
            contentEl.insertBefore(strip, contentEl.firstChild);
          }
        }).catch(function () { /* ignore PPTX image preview errors */ });
      }

      var activeQuery = (document.getElementById('llSearchInput') && document.getElementById('llSearchInput').value) || '';
      var slideNav = document.getElementById('llPreviewSlideNav');
      if (rec.extracted_text && rec.extracted_text.length) {
        var slidesHost = el('div', 'll-preview-slides');
        slidesHost.id = 'llPreviewSlidesHost';
        contentEl.appendChild(slidesHost);
        renderPreviewSlides(rec, activeQuery);
      } else {
        if (slideNav) {
          slideNav.hidden = true;
          slideNav.replaceChildren();
        }
        if (!isLivePdf) {
          var emptyBox = el('div', 'll-preview-empty');
          emptyBox.appendChild(document.createTextNode('No cached slide/page text yet. Click '));
          emptyBox.appendChild(el('strong', null, canExtractNow ? '⚡ Extract Slide/Page Text Now' : 'Open File'));
          emptyBox.appendChild(document.createTextNode(' above, or run '));
          emptyBox.appendChild(el('code', null, 'scripts/run_indexer.bat'));
          emptyBox.appendChild(document.createTextNode(' to extract searchable slide/page text.'));
          contentEl.appendChild(emptyBox);
        }
      }

      var relatedBox = document.getElementById('llPreviewRelatedBox');
      if (relatedBox) {
        relatedBox.replaceChildren();
        var related = findRelatedLessons(rec, ctx.state, 3);
        if (!related.length) {
          relatedBox.hidden = true;
        } else {
          relatedBox.hidden = false;
          relatedBox.appendChild(el('div', 'll-related-heading', 'Related Lessons'));
          var relList = el('div', 'll-related-list');
          related.forEach(function (rel) {
            var relBtn = el('button', 'll-related-item');
            relBtn.type = 'button';
            relBtn.appendChild(el('strong', null, rel.title || rel.filename));
            var relSub = [rel.category, rel.severity ? rel.severity.toUpperCase() : '', rel.program_or_system].filter(Boolean).join(' · ');
            if (relSub) relBtn.appendChild(el('span', 'll-related-meta', relSub));
            relBtn.addEventListener('click', function () {
              openPreviewModal(rel.file_hash);
            });
            relList.appendChild(relBtn);
          });
          relatedBox.appendChild(relList);
        }
      }

      modal.hidden = false;
      var closeBtn = document.getElementById('llClosePreviewBtn');
      if (closeBtn) closeBtn.focus();
    }

    function closePreviewModal(closeOpts) {
      var modal = document.getElementById('llPreviewModal');
      if (modal) modal.hidden = true;
      ctx.activePreviewHash = '';
      ctx.previewSlideMode = 'all';
      ctx.previewSlideIndex = 0;
      var contentEl = document.getElementById('llPreviewContent');
      if (contentEl) contentEl.replaceChildren();
      var slideNav = document.getElementById('llPreviewSlideNav');
      if (slideNav) {
        slideNav.hidden = true;
        slideNav.replaceChildren();
      }
      var relatedBox = document.getElementById('llPreviewRelatedBox');
      if (relatedBox) {
        relatedBox.hidden = true;
        relatedBox.replaceChildren();
      }
      if (!closeOpts || !closeOpts.skipUrlSync) {
        ctx.syncUrlFromState();
      }
    }

    // Metadata Editor Modal
    function openEditorModal(fileHash) {
      var rec = ctx.state[fileHash];
      if (!rec) return;
      ctx.activeEditingHash = fileHash;
      var modal = document.getElementById('llEditorModal');
      document.getElementById('llEditorFileName').textContent = rec.filename || rec.title;
      document.getElementById('llEditorFileMeta').textContent = (rec.file_type || 'FILE').toUpperCase() + ' · ' + (rec.extracted_text ? rec.extracted_text.length : 0) + ' slide/pages';
      var editorOpenSlot = document.getElementById('llEditorOpenSlot');
      if (editorOpenSlot) {
        editorOpenSlot.replaceChildren();
        editorOpenSlot.appendChild(ctx.createOpenFileControl(rec, 'll-editor-open-btn'));
      }
      document.getElementById('llEditorHash').textContent = 'Record ID: ' + rec.file_hash;
      document.getElementById('llEditorUncPath').textContent = 'UNC: ' + rec.unc_path;

      var queue = ctx.getSortedUnverifiedQueue();
      var qIdx = queue.findIndex(function (r) { return r.file_hash === fileHash; });
      var hasAnotherUnverified = queue.some(function (r) { return r.file_hash !== fileHash; });
      var qCounter = document.getElementById('llEditorQueueCounter');
      if (qCounter) {
        if (qIdx !== -1 && queue.length > 0) {
          qCounter.textContent = 'Unverified ' + (qIdx + 1) + ' of ' + queue.length;
          qCounter.hidden = false;
        } else if (queue.length > 0) {
          qCounter.textContent = queue.length + ' unverified left';
          qCounter.hidden = false;
        } else {
          qCounter.textContent = '';
          qCounter.hidden = true;
        }
      }
      var saveNextBtn = document.getElementById('llSaveAndNextBtn');
      if (saveNextBtn) saveNextBtn.hidden = !hasAnotherUnverified;

      var ft = String(rec.file_type || '').toLowerCase();
      var canExtractNow = ctx.isFileDownloadable(fileHash) &&
        (ft === 'pptx' || ft === 'docx' || ft === 'pdf') &&
        (!rec.extracted_text || !rec.extracted_text.length);
      var edExtBtn = document.getElementById('llEditorExtractNowBtn');
      if (edExtBtn) edExtBtn.hidden = !canExtractNow;

      document.getElementById('llEditTitle').value = rec.title || '';
      document.getElementById('llEditCategory').value = rec.category || '';
      document.getElementById('llEditProgram').value = rec.program_or_system || '';
      document.getElementById('llEditTopic').value = rec.topic_or_component || '';
      document.getElementById('llEditStatus').value = rec.status || 'needs_metadata';
      document.getElementById('llEditContributor').value = rec.contributor || '';
      document.getElementById('llEditTags').value = (rec.tags || []).join(', ');
      document.getElementById('llEditRootCause').value = rec.root_cause || '';
      document.getElementById('llEditKeyTakeaway').value = rec.key_takeaway || '';
      document.getElementById('llEditAiSummary').value = rec.ai_summary || '';
      var editSev = document.getElementById('llEditSeverity');
      if (editSev) editSev.value = rec.severity || '';
      var editPhase = document.getElementById('llEditPhase');
      if (editPhase) editPhase.value = rec.lifecycle_phase || '';
      var editSpecs = document.getElementById('llEditSpecs');
      if (editSpecs) editSpecs.value = (rec.affected_specs || []).join(', ');
      var editDate = document.getElementById('llEditIncidentDate');
      if (editDate) editDate.value = rec.incident_date || '';
      var editCheck = document.getElementById('llEditReviewCheck');
      if (editCheck) editCheck.value = rec.review_check || '';
      document.getElementById('llAiJsonInput').value = '';

      var parseSt = document.getElementById('llAiParseStatus');
      parseSt.textContent = '';
      parseSt.classList.remove('is-error');

      var extList = document.getElementById('llEditorExtractList');
      extList.replaceChildren();
      if (rec.extracted_text && rec.extracted_text.length) {
        rec.extracted_text.forEach(function (pg) {
          var item = el('div', 'll-extract-page');
          item.appendChild(el('strong', null, 'Slide / Page ' + pg.slide_or_page));
          item.appendChild(document.createTextNode(pg.text || ''));
          extList.appendChild(item);
        });
      } else {
        extList.appendChild(el('div', 'll-extract-page', 'No extracted text cached yet. Click ⚡ Extract Slide/Page Text Now above or run Python indexer (scripts/run_indexer.bat) to populate slide/page text.'));
      }

      modal.hidden = false;
      document.getElementById('llEditTitle').focus();
    }

    function closeEditorModal() {
      var modal = document.getElementById('llEditorModal');
      if (modal) modal.hidden = true;
      ctx.activeEditingHash = '';
    }

    function handleCopyAiPrompt() {
      var rec = ctx.state[ctx.activeEditingHash];
      if (!rec) return;
      var prompt = buildAiPrompt(rec);
      ctx.copyText(prompt, 'Copied AI prompt with extracted slide/page text & schema to clipboard.');
      var st = document.getElementById('llAiParseStatus');
      if (st) {
        st.textContent = '✓ Copied prompt to clipboard — run in your LLM and paste JSON below.';
        st.classList.remove('is-error');
      }
    }

    function handleApplyAiJson() {
      var raw = document.getElementById('llAiJsonInput').value;
      var st = document.getElementById('llAiParseStatus');
      try {
        var parsed = parseAiMetadataResponse(raw);
        if (parsed.title) document.getElementById('llEditTitle').value = parsed.title;
        if (parsed.category) document.getElementById('llEditCategory').value = parsed.category;
        if (parsed.program_or_system) document.getElementById('llEditProgram').value = parsed.program_or_system;
        if (parsed.topic_or_component) document.getElementById('llEditTopic').value = parsed.topic_or_component;
        if (parsed.root_cause) document.getElementById('llEditRootCause').value = parsed.root_cause;
        if (parsed.key_takeaway) document.getElementById('llEditKeyTakeaway').value = parsed.key_takeaway;
        if (parsed.ai_summary) document.getElementById('llEditAiSummary').value = parsed.ai_summary;
        if (parsed.tags && parsed.tags.length) document.getElementById('llEditTags').value = parsed.tags.join(', ');
        if (parsed.contributor) document.getElementById('llEditContributor').value = parsed.contributor;
        if (parsed.severity && document.getElementById('llEditSeverity')) {
          document.getElementById('llEditSeverity').value = parsed.severity;
        }
        if (parsed.lifecycle_phase && document.getElementById('llEditPhase')) {
          document.getElementById('llEditPhase').value = parsed.lifecycle_phase;
        }
        if (parsed.affected_specs && parsed.affected_specs.length && document.getElementById('llEditSpecs')) {
          document.getElementById('llEditSpecs').value = parsed.affected_specs.join(', ');
        }
        if (parsed.incident_date && document.getElementById('llEditIncidentDate')) {
          document.getElementById('llEditIncidentDate').value = parsed.incident_date;
        }
        if (parsed.review_check && document.getElementById('llEditReviewCheck')) {
          document.getElementById('llEditReviewCheck').value = parsed.review_check;
        }
        document.getElementById('llEditStatus').value = parsed.status || 'verified';
        st.textContent = '✓ Applied AI metadata fields — review and click Save Metadata.';
        st.classList.remove('is-error');
      } catch (err) {
        st.textContent = 'Error parsing AI JSON: ' + err.message;
        st.classList.add('is-error');
      }
    }

    function openClearConfirmModal(purgeVault) {
      var modal = document.getElementById('llClearConfirmModal');
      var vaultCheck = document.getElementById('llClearAlsoVaultCheck');
      var titleEl = document.getElementById('llClearConfirmTitle');
      var confirmBtn = document.getElementById('llConfirmClearOverlayBtn');
      if (!modal) return;
      var wantVault = Boolean(purgeVault);
      if (vaultCheck) vaultCheck.checked = wantVault;
      if (titleEl) {
        titleEl.textContent = wantVault
          ? 'Permanently purge Safety Vault & scan drafts?'
          : 'Clear browser scan drafts?';
      }
      if (confirmBtn) {
        confirmBtn.textContent = wantVault ? 'Yes, Purge Vault & Drafts' : 'Yes, Clear Drafts';
      }
      modal.hidden = false;
      var cancelBtn = document.getElementById('llCancelClearOverlayBtn');
      if (cancelBtn) cancelBtn.focus();
    }

    function closeClearConfirmModal() {
      var modal = document.getElementById('llClearConfirmModal');
      if (modal) modal.hidden = true;
    }

    function executeConfirmedClearLocalOverlay() {
      var vaultCheck = document.getElementById('llClearAlsoVaultCheck');
      var alsoVault = Boolean(vaultCheck && vaultCheck.checked);
      ctx.localOverlay = {};
      ctx.deletedHashes = {};
      ctx.lastScanMeta = null;
      ctx.cachedBlobHashes = {};
      ctx.liveFileMap = {};
      ctx.liveHandleMap = {};
      ctx.saveStoredDeleted();
      ctx.saveLastScanMeta(null);
      ctx.saveStoredOverlay();
      ctx.dataStore.clearOverlay();
      ctx.dataStore.clearBlobs();
      if (alsoVault) {
        ctx.deletedArchive = {};
        ctx.metadataVault = {};
        ctx.saveDeletedArchive();
        ctx.saveMetadataVault();
        ctx.dataStore.deleteKv(DATA_VAULT_KEY);
        ctx.dataStore.deleteKv(DATA_DELETED_ARCHIVE_KEY);
      }
      closeClearConfirmModal();
      ctx.state = ctx.buildLiveRecords();
      ctx.syncStageFolderUi();
      ctx.renderCards();
      var bkModal = document.getElementById('llBackupModal');
      if (bkModal && !bkModal.hidden) renderBackupModalUi();
      ctx.showToast(
        alsoVault
          ? 'Cleared browser-scanned drafts and purged Safety Vault & deleted archive.'
          : 'Cleared browser-scanned drafts & restored catalog items (Safety Vault preserved).'
      );
    }

    return {
      closeBackupModal: closeBackupModal,
      closeClearConfirmModal: closeClearConfirmModal,
      closeDeleteConfirmModal: closeDeleteConfirmModal,
      closeEditorModal: closeEditorModal,
      closePreviewModal: closePreviewModal,
      executeConfirmedClearLocalOverlay: executeConfirmedClearLocalOverlay,
      executeConfirmedDelete: executeConfirmedDelete,
      handleApplyAiJson: handleApplyAiJson,
      handleCopyAiPrompt: handleCopyAiPrompt,
      loadAndRenderServerBackups: loadAndRenderServerBackups,
      openBackupModal: openBackupModal,
      openClearConfirmModal: openClearConfirmModal,
      openDeleteConfirmModal: openDeleteConfirmModal,
      openEditorModal: openEditorModal,
      openPreviewModal: openPreviewModal,
      renderBackupModalUi: renderBackupModalUi,
      renderPreviewSlides: renderPreviewSlides,
      restoreServerBackupSnapshot: restoreServerBackupSnapshot
    };
  }

  return { createModalsController: createModalsController };
}));
