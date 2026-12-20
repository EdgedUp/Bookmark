/*
 * DLA MilSpec Finder — Lessons Learned Export, Batch Collector & AI Reply Parser Engine
 * Pure UMD module depending only on LessonsSync.
 */
(function (root, factory) {
  'use strict';
  var sync = (typeof module !== 'undefined' && module.exports)
    ? require('./lessons-sync.js')
    : (root && root.LessonsSync);
  var api = factory(sync);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LessonsExport = api;
  }
}(typeof window !== 'undefined' ? window : globalThis, function (sync) {
  'use strict';

  var buildUncPath = sync.buildUncPath;
  var normalizeTags = sync.normalizeTags;
  var normalizeSeverity = sync.normalizeSeverity;
  var normalizeAffectedSpecs = sync.normalizeAffectedSpecs;
  var extractSpecReferences = sync.extractSpecReferences;
  var normalizeRecord = sync.normalizeRecord;
  var normalizeFilenameKey = sync.normalizeFilenameKey;
  var normalizeStemKey = sync.normalizeStemKey;

  function sanitizeBatchPatch(obj) {
    var src = obj || {};
    var patch = {};
    if (src.title != null && String(src.title).trim()) patch.title = String(src.title).trim();
    if (src.category != null && String(src.category).trim()) patch.category = String(src.category).trim();
    if (src.program_or_system != null && String(src.program_or_system).trim()) patch.program_or_system = String(src.program_or_system).trim();
    if (src.topic_or_component != null && String(src.topic_or_component).trim()) patch.topic_or_component = String(src.topic_or_component).trim();
    if (src.root_cause != null && String(src.root_cause).trim()) patch.root_cause = String(src.root_cause).trim();
    if (src.key_takeaway != null && String(src.key_takeaway).trim()) patch.key_takeaway = String(src.key_takeaway).trim();
    if (src.ai_summary != null && String(src.ai_summary).trim()) patch.ai_summary = String(src.ai_summary).trim();
    if (src.tags !== undefined) {
      var normTags = normalizeTags(src.tags);
      if (normTags.length) patch.tags = normTags;
    }
    if (src.contributor != null && String(src.contributor).trim()) patch.contributor = String(src.contributor).trim();
    if (src.severity != null && String(src.severity).trim()) {
      var sv = normalizeSeverity(src.severity);
      if (sv) patch.severity = sv;
    }
    if (src.lifecycle_phase != null && String(src.lifecycle_phase).trim()) patch.lifecycle_phase = String(src.lifecycle_phase).trim();
    if (src.affected_specs !== undefined) {
      var normSp = normalizeAffectedSpecs(src.affected_specs);
      if (normSp.length) patch.affected_specs = normSp;
    }
    if (src.incident_date != null && String(src.incident_date).trim()) patch.incident_date = String(src.incident_date).trim();
    if (src.review_check != null && String(src.review_check).trim()) patch.review_check = String(src.review_check).trim();
    if (src.status != null && String(src.status).trim()) {
      var st = String(src.status).trim().toLowerCase();
      patch.status = st === 'needs_metadata' ? 'needs_metadata' : 'verified';
    }
    return patch;
  }

  function formatShortId(indexZeroBased, totalCount) {
    var numStr = String(indexZeroBased + 1);
    var width = Math.max(3, String(Math.max(1, totalCount || 1)).length);
    while (numStr.length < width) numStr = '0' + numStr;
    return 'L' + numStr;
  }

  var HIGH_SIGNAL_SLIDE_RE = /\b(root\s*cause|summary|conclusion|takeaway|lesson|recommend|corrective|action|finding|mitigation|disposition|failure\s*mode|prevent|screening|key\s*point)\b/i;

  function prioritizeExtractedText(extractedText, maxChars) {
    var budget = Number(maxChars) > 0 ? Number(maxChars) : 2200;
    var pages = [];
    if (typeof extractedText === 'string') {
      var trimmed = extractedText.replace(/\s+/g, ' ').trim();
      if (trimmed) pages.push({ slide_or_page: 1, text: trimmed });
    } else if (Array.isArray(extractedText)) {
      extractedText.forEach(function (item, idx) {
        if (typeof item === 'string') {
          var s = item.replace(/\s+/g, ' ').trim();
          if (s) pages.push({ slide_or_page: idx + 1, text: s });
          return;
        }
        if (!item || typeof item !== 'object') return;
        var txt = String(item.text || '').replace(/\s+/g, ' ').trim();
        if (txt) {
          pages.push({
            slide_or_page: Number(item.slide_or_page) || (idx + 1),
            text: txt
          });
        }
      });
    }
    if (!pages.length) return '';

    var formatted = pages.map(function (pg) {
      return '[Slide/Page ' + pg.slide_or_page + '] ' + pg.text;
    });
    var full = formatted.join('\n');
    if (full.length <= budget) return full;

    var priorityIndices = [0];
    for (var i = 1; i < pages.length - 1; i += 1) {
      if (HIGH_SIGNAL_SLIDE_RE.test(pages[i].text)) {
        priorityIndices.push(i);
      }
    }
    if (pages.length > 1) priorityIndices.push(pages.length - 1);
    for (var j = 1; j < pages.length - 1; j += 1) {
      if (priorityIndices.indexOf(j) === -1) {
        priorityIndices.push(j);
      }
    }

    var chosenMap = {};
    var runningLen = 0;
    for (var k = 0; k < priorityIndices.length; k += 1) {
      var idx = priorityIndices[k];
      if (chosenMap[idx]) continue;
      var line = formatted[idx];
      var extraLen = runningLen === 0 ? line.length : (line.length + 1);
      if (runningLen === 0 || runningLen + extraLen <= budget) {
        chosenMap[idx] = true;
        runningLen += extraLen;
      }
    }

    var orderedLines = [];
    var chosenCount = 0;
    for (var p = 0; p < pages.length; p += 1) {
      if (chosenMap[p]) {
        orderedLines.push(formatted[p]);
        chosenCount += 1;
      }
    }

    var combined = orderedLines.join('\n');
    if (combined.length > budget) {
      combined = combined.slice(0, budget).trimEnd();
    }
    if (chosenCount < pages.length || full.length > budget) {
      combined += '\n... [truncated]';
    }
    return combined;
  }

  function sanitizeBatchWinArg(str) {
    return String(str == null ? '' : str)
      .replace(/[\r\n"%!&|<>^;]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function buildBatchCsvText(sliceItems) {
    var csvHeaders = ['ID', 'Filename', 'Relative Path', 'Target Location', 'File Type', 'Status', 'Has Extracted Text', 'File Hash'];
    var csvRows = [csvHeaders.map(csvSafeCell).join(',')];
    (sliceItems || []).forEach(function (entry) {
      var r = (entry && entry.record) || entry || {};
      var target = (entry && entry.targetPath) || r.unc_path || r.relative_path || r.filename || '';
      csvRows.push([
        (entry && entry.id) || '',
        r.filename || '',
        r.relative_path || '',
        target,
        String(r.file_type || '').toUpperCase(),
        r.status || 'needs_metadata',
        (r.extracted_text && r.extracted_text.length) ? 'Yes' : 'No',
        r.file_hash || ''
      ].map(csvSafeCell).join(','));
    });
    return csvRows.join('\r\n') + '\r\n';
  }

  function buildWindowsBatchCollectorScript(sliceItems, options) {
    var opts = options || {};
    var items = Array.isArray(sliceItems) ? sliceItems : [];
    var batchNum = Math.max(1, Number(opts.batchNumber) || 1);
    var firstId = sanitizeBatchWinArg(opts.firstId || (items[0] && items[0].id) || 'L001').replace(/[^A-Za-z0-9_-]/g, '') || 'L001';
    var lastId = sanitizeBatchWinArg(opts.lastId || (items[items.length - 1] && items[items.length - 1].id) || firstId).replace(/[^A-Za-z0-9_-]/g, '') || firstId;
    var locDisplay = sanitizeBatchWinArg(opts.location || 'Configured Presentation Folder');
    var folderName = 'Batch_' + batchNum + '_' + firstId + '-' + lastId;

    var out = [
      '@echo off',
      'setlocal',
      'rem Lessons Learned Batch File Collector (' + firstId + ' - ' + lastId + ')',
      'rem Target Location: ' + locDisplay,
      'set "OUT_DIR=%~dp0' + folderName + '"',
      'if not exist "%OUT_DIR%" mkdir "%OUT_DIR%"',
      'set /a COPIED=0',
      'set /a MISSING=0',
      'echo Collecting ' + items.length + ' file(s) from "' + locDisplay + '" into "%OUT_DIR%"...',
      ''
    ];

    var usedDest = {};
    items.forEach(function (entry) {
      var r = (entry && entry.record) || {};
      var srcRaw = (entry && entry.targetPath) || r.unc_path || r.relative_path || r.filename || '';
      var srcPath = sanitizeBatchWinArg(srcRaw);
      var baseName = sanitizeBatchWinArg(r.filename || ((entry && entry.id) ? (entry.id + '.bin') : 'lesson_file.bin')) || 'lesson_file.bin';
      if (usedDest[baseName.toLowerCase()]) {
        var prefix = sanitizeBatchWinArg((entry && entry.id) || 'item').replace(/[^A-Za-z0-9_-]/g, '') || 'item';
        baseName = prefix + '_' + baseName;
      }
      usedDest[baseName.toLowerCase()] = true;
      if (!srcPath) return;
      out.push('if exist "' + srcPath + '" (');
      out.push('  copy /Y "' + srcPath + '" "%OUT_DIR%\\' + baseName + '" >nul && set /a COPIED+=1');
      out.push(') else (');
      out.push('  echo [MISSING] ' + srcPath);
      out.push('  set /a MISSING+=1');
      out.push(')');
    });

    out.push('');
    out.push('echo Done. Copied %COPIED% file(s), %MISSING% missing.');
    out.push('echo Drag the files inside "%OUT_DIR%" directly into Windows Copilot / AI.');
    out.push('explorer "%OUT_DIR%"');
    out.push('pause');
    return out.join('\r\n') + '\r\n';
  }

  function buildStagedUploadPromptBundle(stagedRecords, options) {
    var opts = options || {};
    var modeRaw = String(opts.mode || 'direct_attach').toLowerCase();
    var mode = (modeRaw === 'digest_packet' || modeRaw === 'embedded_text') ? modeRaw : 'direct_attach';
    var rawChunkSize = opts.chunkSize === undefined ? 5 : Number(opts.chunkSize);
    var chunkSize = !isNaN(rawChunkSize) ? rawChunkSize : 5;
    var onlyUntagged = opts.onlyUntagged !== false;
    var locationStr = String(opts.location || '').trim();
    var defaultMaxChars = mode === 'digest_packet' ? 2600 : 1800;
    var maxCharsPerFile = Number(opts.maxCharsPerFile) > 0 ? Number(opts.maxCharsPerFile) : defaultMaxChars;
    var excludedMap = (opts.excludedHashes && typeof opts.excludedHashes === 'object') ? opts.excludedHashes : {};

    var rawList = Array.isArray(stagedRecords)
      ? stagedRecords.slice()
      : Object.keys(stagedRecords || {}).map(function (k) { return stagedRecords[k]; });
    var allList = rawList
      .map(function (item) { return (item && item.record && !item.file_hash) ? item.record : item; })
      .filter(function (r) { return r && r.file_hash; })
      .sort(function (a, b) {
        return String(a.relative_path || a.filename || '').localeCompare(String(b.relative_path || b.filename || ''))
          || String(a.file_hash || '').localeCompare(String(b.file_hash || ''));
      });

    var totalStaged = allList.length;
    var taggedCount = allList.filter(function (r) { return r.status === 'verified'; }).length;
    var untaggedCount = totalStaged - taggedCount;
    var withTextCount = allList.filter(function (r) { return r.extracted_text && r.extracted_text.length > 0; }).length;
    var withoutTextCount = totalStaged - withTextCount;

    var targets = (onlyUntagged && untaggedCount > 0)
      ? allList.filter(function (r) { return r.status !== 'verified'; })
      : allList.slice();

    var pendingCount = targets.length;
    var effectiveChunkSize = chunkSize <= 0 ? Math.max(1, pendingCount) : Math.max(1, chunkSize);
    var totalChunks = pendingCount > 0 ? Math.ceil(pendingCount / effectiveChunkSize) : 1;
    var safeChunkIdx = Math.max(0, Math.min(Number(opts.chunkIndex) || 0, totalChunks - 1));

    var shortIdMap = {};
    var numberedTargets = targets.map(function (rec, idx) {
      var sid = formatShortId(idx, pendingCount);
      shortIdMap[sid] = rec.file_hash;
      var resolvedLoc = locationStr
        ? buildUncPath(locationStr, rec.relative_path || rec.filename)
        : (rec.unc_path || rec.relative_path || rec.filename || '');
      return {
        id: sid,
        record: rec,
        targetPath: resolvedLoc
      };
    });

    var startIdx = safeChunkIdx * effectiveChunkSize;
    var sliceItems = numberedTargets.slice(startIdx, startIdx + effectiveChunkSize);
    var activeItems = sliceItems.filter(function (entry) {
      return entry && entry.record && !excludedMap[entry.record.file_hash];
    });
    var firstId = sliceItems.length ? sliceItems[0].id : 'L001';
    var lastId = sliceItems.length ? sliceItems[sliceItems.length - 1].id : firstId;
    var activeFirstId = activeItems.length ? activeItems[0].id : firstId;
    var activeLastId = activeItems.length ? activeItems[activeItems.length - 1].id : activeFirstId;
    var packetFileName = 'copilot_text_packet_batch_' + (safeChunkIdx + 1) + '_of_' + totalChunks + '.txt';
    var zipFileName = 'lessons_staged_batch_' + (safeChunkIdx + 1) + '_of_' + totalChunks + '_' + activeFirstId + '-' + activeLastId + '.zip';

    var lines = [];
    if (activeItems.length) {
      lines.push(
        'EXTRACT ENGINEERING METADATA (WINDOWS COPILOT / AI):',
        'You are helping an Aerospace & EEE Parts engineer curate Lessons Learned metadata before uploading these files to our catalog.',
        'Batch ' + (safeChunkIdx + 1) + ' of ' + totalChunks + ' (' + activeFirstId + '–' + activeLastId + ', ' + activeItems.length + ' staged file(s)):'
      );
      lines.push('');
      lines.push('INSTRUCTIONS FOR COPILOT:');
      if (mode === 'direct_attach') {
        lines.push('1. I have attached the ' + activeItems.length + ' presentation file(s) listed below directly to this chat prompt. Open and inspect each attached file carefully (slides, tables, notes, and charts).');
      } else if (mode === 'digest_packet') {
        lines.push('1. I have attached ONE combined text packet file ("' + packetFileName + '") containing extracted slide/page text for the ' + activeItems.length + ' presentation(s) listed below. Read every section carefully.');
      } else {
        lines.push('1. Read the extracted slide/page text included under each file entry below carefully.');
      }
      lines.push('2. Extract accurate engineering metadata ONLY from real content you find. Do NOT fabricate facts — if a file cannot be opened or has no readable content, keep "status": "needs_metadata".');
      lines.push('3. Reply with ONE ```json code block containing JSONL (one JSON object per line, no trailing commas) keeping the EXACT "id" and "filename":');
      lines.push('   {"id":"' + activeFirstId + '","filename":"example.pptx","title":"Concise lesson title","category":"Failure Analysis","program_or_system":"Program or payload","topic_or_component":"Component or spec","root_cause":"1-2 sentences","key_takeaway":"1-2 actionable rules","ai_summary":"2-3 sentence summary","tags":["tag1","tag2"],"severity":"high","lifecycle_phase":"Design","affected_specs":["MIL-PRF-32535"],"review_check":"PDR/CDR check question","status":"verified"}');
      lines.push('');
      lines.push('Allowed values for "category": Design, Manufacturing, Test, Failure Analysis, Process, Reliability');
      lines.push('');
      lines.push(
        mode === 'direct_attach'
          ? 'ATTACHED FILES TO PROCESS:'
          : (mode === 'digest_packet' ? ('FILES INCLUDED IN ' + packetFileName + ':') : 'STAGED FILES TO PROCESS:')
      );
      activeItems.forEach(function (entry) {
        var r = entry.record;
        var typeUpper = String(r.file_type || 'FILE').toUpperCase();
        lines.push('[' + entry.id + '] filename="' + r.filename + '" (' + typeUpper + ')');
        if (mode === 'embedded_text') {
          var excerpt = prioritizeExtractedText(r.extracted_text, maxCharsPerFile);
          if (excerpt) {
            lines.push('--- Extracted Text (' + entry.id + ') ---');
            lines.push(excerpt);
            lines.push('--- End ' + entry.id + ' ---');
          } else {
            lines.push('(No local text extracted for ' + entry.id + ' — attach "' + r.filename + '" directly in Copilot if it is image-only or scanned.)');
          }
        }
      });
    } else if (sliceItems.length) {
      lines.push('No files are checked in this batch — check at least one file above to generate a Copilot prompt.');
    } else {
      lines.push('Select or drop .pptx, .pdf, or .docx files in Step 1 to generate a Windows Copilot prompt.');
    }

    var packetLines = [
      'LESSONS LEARNED DIGEST PACKET · WINDOWS COPILOT',
      'Batch ' + (safeChunkIdx + 1) + ' of ' + totalChunks + ' (' + activeFirstId + '–' + activeLastId + ', ' + activeItems.length + ' file(s))',
      'Output ONE JSONL code block keeping exact "id" (L001...) and "filename".',
      ''
    ];
    activeItems.forEach(function (entry) {
      var r = entry.record;
      var typeUpper = String(r.file_type || 'FILE').toUpperCase();
      packetLines.push('=== [' + entry.id + '] filename="' + r.filename + '" | type="' + typeUpper + '" ===');
      var pktExcerpt = prioritizeExtractedText(r.extracted_text, Number(opts.maxCharsPerFile) > 0 ? Number(opts.maxCharsPerFile) : 2600);
      if (pktExcerpt) {
        packetLines.push(pktExcerpt);
      } else {
        packetLines.push('(No embedded text extracted locally — attach "' + r.filename + '" directly in Copilot for vision/OCR)');
      }
      packetLines.push('');
    });

    var promptText = lines.join('\n');

    return {
      totalStaged: totalStaged,
      pendingCount: pendingCount,
      taggedCount: taggedCount,
      untaggedCount: untaggedCount,
      withTextCount: withTextCount,
      withoutTextCount: withoutTextCount,
      totalChunks: totalChunks,
      chunkIndex: safeChunkIdx,
      chunkSize: effectiveChunkSize,
      firstId: activeFirstId,
      lastId: activeLastId,
      selectedCount: activeItems.length,
      location: locationStr,
      mode: mode,
      items: sliceItems,
      activeItems: activeItems,
      shortIdMap: shortIdMap,
      packetFileName: packetFileName,
      zipFileName: zipFileName,
      promptText: promptText,
      digestPacketText: packetLines.join('\n'),
      batchCsv: buildBatchCsvText(activeItems),
      batchCollectorBat: buildWindowsBatchCollectorScript(activeItems, {
        location: locationStr,
        batchNumber: safeChunkIdx + 1,
        totalChunks: totalChunks,
        firstId: activeFirstId,
        lastId: activeLastId
      })
    };
  }

  function buildCopilotExportBundle(recordsInput, options) {
    var opts = options || {};
    var locationStr = String(opts.location || '').trim() || '\\\\fileserver\\Engineering\\Presentations';
    var rawMode = String(opts.mode || 'direct_attach').toLowerCase();
    var mode = (rawMode === 'embedded_text' || rawMode === 'digest_packet') ? rawMode : 'direct_attach';
    var rawChunkSize = Number(opts.chunkSize);
    var chunkSize = !isNaN(rawChunkSize) ? rawChunkSize : 10;
    var maxCharsPerFile = Number(opts.maxCharsPerFile) > 0 ? Number(opts.maxCharsPerFile) : (mode === 'digest_packet' ? 2600 : 1800);
    var excludedMap = (opts.excludedHashes && typeof opts.excludedHashes === 'object') ? opts.excludedHashes : {};

    var allList = Array.isArray(recordsInput)
      ? recordsInput.slice()
      : Object.keys(recordsInput || {}).map(function (k) { return recordsInput[k]; });
    var unverified = allList
      .filter(function (r) { return r && r.status !== 'verified'; })
      .sort(function (a, b) {
        return String(a.relative_path || a.filename || '').localeCompare(String(b.relative_path || b.filename || ''))
          || String(a.file_hash || '').localeCompare(String(b.file_hash || ''));
      });

    var totalUnverified = unverified.length;
    var effectiveChunkSize = chunkSize <= 0 ? Math.max(1, totalUnverified) : Math.max(1, chunkSize);
    var totalChunks = totalUnverified > 0 ? Math.ceil(totalUnverified / effectiveChunkSize) : 1;
    var safeChunkIdx = Math.max(0, Math.min(Number(opts.chunkIndex) || 0, totalChunks - 1));

    var shortIdMap = {};
    var numberedAll = unverified.map(function (rec, idx) {
      var sid = formatShortId(idx, totalUnverified);
      shortIdMap[sid] = rec.file_hash;
      return {
        id: sid,
        record: rec,
        targetPath: buildUncPath(locationStr, rec.relative_path || rec.filename)
      };
    });

    var startIdx = safeChunkIdx * effectiveChunkSize;
    var sliceItems = numberedAll.slice(startIdx, startIdx + effectiveChunkSize);
    var activeItems = sliceItems.filter(function (entry) {
      return entry && entry.record && !excludedMap[entry.record.file_hash];
    });
    var startNumber = totalUnverified > 0 ? startIdx + 1 : 0;
    var endNumber = totalUnverified > 0 ? startIdx + sliceItems.length : 0;
    var firstId = sliceItems.length ? sliceItems[0].id : 'L001';
    var lastId = sliceItems.length ? sliceItems[sliceItems.length - 1].id : firstId;
    var activeFirstId = activeItems.length ? activeItems[0].id : firstId;
    var activeLastId = activeItems.length ? activeItems[activeItems.length - 1].id : activeFirstId;
    var packetFileName = 'copilot_unverified_batch_' + (safeChunkIdx + 1) + '_of_' + totalChunks + '.txt';
    var zipFileName = 'lessons_batch_' + (safeChunkIdx + 1) + '_of_' + totalChunks + '_' + activeFirstId + '-' + activeLastId + '.zip';

    var step1Instruction = '1. I have attached the ' + activeItems.length + ' presentation file(s) listed below directly to this chat message. Open and inspect each attached file carefully (slides, tables, notes, and charts).';
    if (mode === 'digest_packet') {
      step1Instruction = '1. I have attached "' + packetFileName + '" containing extracted slide/page text for the ' + activeItems.length + ' file(s) listed below. Read each section carefully.';
    } else if (mode === 'embedded_text') {
      step1Instruction = '1. Read the pre-extracted slide/document text provided under each entry below carefully.';
    }

    var lines;
    if (sliceItems.length > 0 && activeItems.length === 0) {
      lines = ['No files are checked in this batch — check at least one file above to generate a Copilot prompt.'];
    } else {
      lines = [
        'EXTRACT ENGINEERING METADATA (WINDOWS COPILOT / AI):',
        'You are helping an Aerospace & EEE Parts engineer curate our Lessons Learned library inside Microsoft Windows Copilot.',
        'Batch ' + (safeChunkIdx + 1) + ' of ' + totalChunks + (activeItems.length ? (' (' + activeFirstId + '–' + activeLastId + ', ' + activeItems.length + ' of ' + totalUnverified + ' unverified files):') : ' (0 unverified files).'),
        '',
        'INSTRUCTIONS FOR COPILOT:',
        step1Instruction,
        '2. Extract accurate engineering metadata ONLY from real content you find. Do NOT fabricate facts — if a file has no readable content, keep "status": "needs_metadata".',
        '3. Reply with ONE ```json code block containing JSONL (one JSON object per line, no trailing commas) keeping the EXACT "id" and "filename":',
        '   {"id":"' + activeFirstId + '","filename":"example.pptx","title":"Concise lesson title","category":"Failure Analysis","program_or_system":"Program or payload","topic_or_component":"Component or spec","root_cause":"1-2 sentences","key_takeaway":"1-2 actionable rules","ai_summary":"2-3 sentence summary","tags":["tag1","tag2"],"severity":"high","lifecycle_phase":"Design","affected_specs":["MIL-PRF-32535"],"review_check":"PDR/CDR check question","status":"verified"}',
        '',
        'Allowed values for "category": Design, Manufacturing, Test, Failure Analysis, Process, Reliability',
        '',
        'FILES TO PROCESS:'
      ];

      activeItems.forEach(function (entry) {
        var r = entry.record;
        lines.push(
          '[' + entry.id + '] filename="' + r.filename + '" (' + String(r.file_type || 'FILE').toUpperCase() + ')'
        );
        if (mode === 'embedded_text') {
          var clipped = prioritizeExtractedText(r.extracted_text, maxCharsPerFile);
          if (clipped) {
            lines.push('--- Extracted Text (' + entry.id + ') ---');
            lines.push(clipped);
            lines.push('--- End ' + entry.id + ' ---');
          } else {
            lines.push('(No local text cached for ' + entry.id + ' — attach "' + r.filename + '" directly in Copilot if needed)');
          }
        }
      });
    }

    var packetLines = [
      'LESSONS LEARNED UNVERIFIED DIGEST PACKET · WINDOWS COPILOT',
      'Batch ' + (safeChunkIdx + 1) + ' of ' + totalChunks + ' (' + activeFirstId + '–' + activeLastId + ', ' + activeItems.length + ' file(s))',
      'Output ONE JSONL code block keeping exact "id" (L001...) and "filename".',
      ''
    ];
    activeItems.forEach(function (entry) {
      var r = entry.record;
      packetLines.push('=== [' + entry.id + '] filename="' + r.filename + '" | type="' + String(r.file_type || 'FILE').toUpperCase() + '" ===');
      var pkt = prioritizeExtractedText(r.extracted_text, Number(opts.maxCharsPerFile) > 0 ? Number(opts.maxCharsPerFile) : 2600);
      packetLines.push(pkt || '(No local text cached — attach "' + r.filename + '" directly in Copilot)');
      packetLines.push('');
    });

    var csvHeaders = ['ID', 'Filename', 'Relative Path', 'Target Location', 'File Type', 'Has Extracted Text', 'File Hash'];
    var csvRows = [csvHeaders.map(csvSafeCell).join(',')];
    numberedAll.forEach(function (entry) {
      var r = entry.record;
      if (excludedMap[r.file_hash]) return;
      csvRows.push([
        entry.id,
        r.filename,
        r.relative_path,
        entry.targetPath,
        (r.file_type || '').toUpperCase(),
        (r.extracted_text && r.extracted_text.length) ? 'Yes' : 'No',
        r.file_hash
      ].map(csvSafeCell).join(','));
    });

    var promptText = lines.join('\n');

    return {
      totalUnverified: totalUnverified,
      totalChunks: totalChunks,
      chunkIndex: safeChunkIdx,
      chunkSize: effectiveChunkSize,
      startNumber: startNumber,
      endNumber: endNumber,
      firstId: activeFirstId,
      lastId: activeLastId,
      selectedCount: activeItems.length,
      location: locationStr,
      mode: mode,
      items: sliceItems,
      activeItems: activeItems,
      shortIdMap: shortIdMap,
      packetFileName: packetFileName,
      zipFileName: zipFileName,
      promptText: promptText,
      digestPacketText: packetLines.join('\n'),
      batchCsv: buildBatchCsvText(activeItems),
      unverifiedCsv: csvRows.join('\r\n') + '\r\n',
      batchCollectorBat: buildWindowsBatchCollectorScript(activeItems, {
        location: locationStr,
        batchNumber: safeChunkIdx + 1,
        totalChunks: totalChunks,
        firstId: activeFirstId,
        lastId: activeLastId
      }),
      unverifiedJson: {
        instructions: 'Return JSONL or JSON array keeping exact id (L001...) or filename.',
        target_location: locationStr,
        mode: mode,
        total_unverified: totalUnverified,
        chunk_index: safeChunkIdx,
        total_chunks: totalChunks,
        files: activeItems.map(function (entry) {
          var recObj = {
            id: entry.id,
            file_hash: entry.record.file_hash,
            filename: entry.record.filename,
            relative_path: entry.record.relative_path,
            expected_location: entry.targetPath,
            file_type: entry.record.file_type
          };
          if ((mode === 'embedded_text' || mode === 'digest_packet') && entry.record.extracted_text && entry.record.extracted_text.length) {
            recObj.extracted_text = entry.record.extracted_text;
          }
          return recObj;
        })
      }
    };
  }

  function normalizeParsedEntry(obj, fallbackKey) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    var fk = String(fallbackKey || '').trim();
    var shortIdRaw = obj.id || obj.short_id || obj.lesson_id || obj.item_id || (/^L\d{1,6}$/i.test(fk) ? fk : '');
    var shortId = String(shortIdRaw || '').trim().toUpperCase();
    var explicitHash = obj.file_hash || (!/^L\d{1,6}$/i.test(fk) && /^[a-f0-9]{8,64}$/i.test(fk) ? fk : '');
    var hash = String(explicitHash || '').trim().toLowerCase();
    var filename = String(obj.filename || obj.file_name || obj.file || '').trim();
    var relPath = String(obj.relative_path || obj.path || obj.filepath || '').trim();
    if (!shortId && !hash && !filename && !relPath) return null;
    return {
      short_id: shortId,
      file_hash: hash,
      filename: filename,
      relative_path: relPath,
      patch: sanitizeBatchPatch(obj)
    };
  }

  function extractJsonObjectsFromText(rawText) {
    var s = String(rawText || '');
    var found = [];
    var depth = 0;
    var start = -1;
    var inStr = false;
    var esc = false;
    for (var i = 0; i < s.length; i += 1) {
      var ch = s.charAt(i);
      if (inStr) {
        if (esc) { esc = false; continue; }
        if (ch === '\\') { esc = true; continue; }
        if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{') {
        if (depth === 0) start = i;
        depth += 1;
      } else if (ch === '}') {
        if (depth > 0) depth -= 1;
        if (depth === 0 && start !== -1) {
          var candidate = s.slice(start, i + 1);
          start = -1;
          try {
            var parsed = JSON.parse(candidate);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              if (parsed.records && typeof parsed.records === 'object') {
                if (Array.isArray(parsed.records)) {
                  parsed.records.forEach(function (it) {
                    var e1 = normalizeParsedEntry(it, '');
                    if (e1) found.push(e1);
                  });
                } else {
                  Object.keys(parsed.records).forEach(function (k) {
                    var e2 = normalizeParsedEntry(parsed.records[k], k);
                    if (e2) found.push(e2);
                  });
                }
              } else {
                var e3 = normalizeParsedEntry(parsed, '');
                if (e3) found.push(e3);
              }
            }
          } catch (_ignoreBadObj) { /* continue scanning */ }
        }
      }
    }
    return found;
  }

  function mapHeaderToField(headerText) {
    var h = String(headerText || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (h === 'id' || h === 'short id' || h === 'lesson id') return 'id';
    if (h === 'file hash' || h === 'hash' || h === 'record id' || h === 'file id' || h === 'lesson key') return 'file_hash';
    if (h === 'filename' || h === 'file name' || h === 'file' || h === 'name') return 'filename';
    if (h === 'relative path' || h === 'path' || h === 'filepath') return 'relative_path';
    if (h === 'title' || h === 'lesson title') return 'title';
    if (h === 'category' || h === 'type') return 'category';
    if (h === 'program' || h === 'program or system' || h === 'program system' || h === 'system') return 'program_or_system';
    if (h === 'topic' || h === 'topic or component' || h === 'component') return 'topic_or_component';
    if (h === 'root cause' || h === 'cause') return 'root_cause';
    if (h === 'key takeaway' || h === 'takeaway' || h === 'rule') return 'key_takeaway';
    if (h === 'ai summary' || h === 'summary') return 'ai_summary';
    if (h === 'tags' || h === 'keywords') return 'tags';
    if (h === 'contributor' || h === 'author') return 'contributor';
    if (h === 'severity' || h === 'criticality' || h === 'impact' || h === 'risk') return 'severity';
    if (h === 'phase' || h === 'lifecycle phase' || h === 'lifecycle') return 'lifecycle_phase';
    if (h === 'specs' || h === 'affected specs' || h === 'standards' || h === 'mil specs') return 'affected_specs';
    if (h === 'incident date' || h === 'date' || h === 'briefing date') return 'incident_date';
    if (h === 'review check' || h === 'checklist' || h === 'pdr cdr check' || h === 'check') return 'review_check';
    if (h === 'status') return 'status';
    return '';
  }

  function parseMarkdownTableBatch(rawText) {
    var lines = String(rawText || '').split(/\r?\n/);
    function splitPipeRow(ln) {
      var trimmed = ln.trim().replace(/^\|/, '').replace(/\|$/, '');
      return trimmed.split('|').map(function (c) { return c.trim(); });
    }
    for (var i = 0; i < lines.length - 2; i += 1) {
      if (lines[i].indexOf('|') === -1 || lines[i + 1].indexOf('|') === -1) continue;
      if (!/^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(lines[i + 1]) && !/^\s*\|(?:\s*:?-{2,}:?\s*\|)+\s*$/.test(lines[i + 1])) {
        continue;
      }
      var headers = splitPipeRow(lines[i]).map(mapHeaderToField);
      if (!headers.some(function (f) { return f === 'id' || f === 'filename' || f === 'file_hash' || f === 'relative_path'; })) {
        continue;
      }
      var items = [];
      for (var r = i + 2; r < lines.length; r += 1) {
        if (lines[r].indexOf('|') === -1 || !lines[r].trim()) break;
        var cells = splitPipeRow(lines[r]);
        var rowObj = {};
        for (var c = 0; c < headers.length; c += 1) {
          if (headers[c] && c < cells.length) {
            rowObj[headers[c]] = cells[c];
          }
        }
        var norm = normalizeParsedEntry(rowObj, '');
        if (norm) items.push(norm);
      }
      if (items.length) return items;
    }
    return [];
  }

  function parseDelimitedLine(line, delim) {
    var cells = [];
    var cur = '';
    var inQ = false;
    for (var i = 0; i < line.length; i += 1) {
      var ch = line.charAt(i);
      if (inQ) {
        if (ch === '"') {
          if (i + 1 < line.length && line.charAt(i + 1) === '"') {
            cur += '"';
            i += 1;
          } else {
            inQ = false;
          }
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQ = true;
      } else if (ch === delim) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  }

  function parseDelimitedBatch(rawText) {
    var lines = String(rawText || '').split(/\r?\n/).filter(function (ln) { return ln.trim().length > 0; });
    if (lines.length < 2) return [];
    var delim = lines[0].indexOf('\t') !== -1 ? '\t' : ',';
    if (lines[0].indexOf(delim) === -1) return [];
    var headers = parseDelimitedLine(lines[0], delim).map(mapHeaderToField);
    if (!headers.some(function (f) { return f === 'id' || f === 'filename' || f === 'file_hash' || f === 'relative_path'; })) {
      return [];
    }
    var items = [];
    for (var r = 1; r < lines.length; r += 1) {
      var cells = parseDelimitedLine(lines[r], delim);
      var rowObj = {};
      for (var c = 0; c < headers.length; c += 1) {
        if (headers[c] && c < cells.length) rowObj[headers[c]] = cells[c];
      }
      var norm = normalizeParsedEntry(rowObj, '');
      if (norm) items.push(norm);
    }
    return items;
  }

  function parseAiBatchResponse(rawText) {
    var txt = String(rawText || '').trim();
    if (!txt) {
      throw new Error('Paste Copilot JSON, JSONL, Markdown table, or CSV reply before previewing.');
    }
    var body = txt;
    var fenceMatch = /```(?:json|jsonl|csv|tsv)?\s*([\s\S]*?)```/i.exec(txt);
    if (fenceMatch) {
      body = fenceMatch[1].trim();
    } else if (/^```/i.test(body)) {
      body = body.replace(/^```(?:json|jsonl|csv|tsv)?\s*/i, '').trim();
    }

    var rawItems = [];
    var trimmedBody = body.trim();
    if (trimmedBody.charAt(0) === '{' || trimmedBody.charAt(0) === '[') {
      try {
        var parsed = JSON.parse(trimmedBody);
        if (Array.isArray(parsed)) {
          parsed.forEach(function (it) {
            var eArr = normalizeParsedEntry(it, '');
            if (eArr) rawItems.push(eArr);
          });
        } else if (parsed && typeof parsed === 'object') {
          if (Array.isArray(parsed.records)) {
            parsed.records.forEach(function (it) {
              var eRecArr = normalizeParsedEntry(it, '');
              if (eRecArr) rawItems.push(eRecArr);
            });
          } else if (parsed.records && typeof parsed.records === 'object') {
            Object.keys(parsed.records).forEach(function (k) {
              var eRecMap = normalizeParsedEntry(parsed.records[k], k);
              if (eRecMap) rawItems.push(eRecMap);
            });
          } else if (parsed.id || parsed.short_id || parsed.file_hash || parsed.filename || parsed.relative_path) {
            var eSingle = normalizeParsedEntry(parsed, '');
            if (eSingle) rawItems.push(eSingle);
          } else {
            Object.keys(parsed).forEach(function (k) {
              if (parsed[k] && typeof parsed[k] === 'object') {
                var eMap = normalizeParsedEntry(parsed[k], k);
                if (eMap) rawItems.push(eMap);
              }
            });
          }
        }
      } catch (_strictJsonErr) { /* fall through to tolerant extractors */ }
    }

    if (!rawItems.length) {
      rawItems = extractJsonObjectsFromText(body);
    }
    if (!rawItems.length && body !== txt) {
      rawItems = extractJsonObjectsFromText(txt);
    }
    if (!rawItems.length) {
      rawItems = parseMarkdownTableBatch(txt);
    }
    if (!rawItems.length) {
      rawItems = parseDelimitedBatch(body);
    }
    if (!rawItems.length) {
      throw new Error('Could not find lesson records. Accepts JSON, JSONL, Markdown table, or CSV with id/filename columns.');
    }
    return rawItems;
  }

  function planAiBatchImport(parsedItems, stateMap, shortIdMap) {
    var map = stateMap || {};
    var idMap = shortIdMap || {};
    var allHashes = Object.keys(map);
    var byRel = {};
    var byNameList = {};
    var byStemList = {};

    allHashes.forEach(function (h) {
      var r = map[h];
      if (!r) return;
      if (r.relative_path) {
        var relKey = r.relative_path.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
        byRel[relKey] = r;
      }
      if (r.filename) {
        var fn = normalizeFilenameKey(r.filename);
        if (fn) {
          if (!byNameList[fn]) byNameList[fn] = [];
          byNameList[fn].push(r);
        }
        var stem = normalizeStemKey(r.filename);
        if (stem) {
          if (!byStemList[stem]) byStemList[stem] = [];
          byStemList[stem].push(r);
        }
      }
    });

    function pickBestCandidate(list) {
      if (!list || !list.length) return null;
      if (list.length === 1) return list[0];
      var unverifiedOnly = list.filter(function (item) { return item.status !== 'verified'; });
      return unverifiedOnly.length === 1 ? unverifiedOnly[0] : null;
    }

    var matched = [];
    var unmatched = [];
    (parsedItems || []).forEach(function (item) {
      var target = null;
      var reason = '';

      if (item.short_id && idMap[item.short_id.toUpperCase()] && map[idMap[item.short_id.toUpperCase()]]) {
        target = map[idMap[item.short_id.toUpperCase()]];
        reason = 'short_id';
      }
      if (!target && item.file_hash && map[item.file_hash]) {
        target = map[item.file_hash];
        reason = 'file_hash';
      }
      if (!target && item.file_hash && /^[a-f0-9]{8,63}$/i.test(item.file_hash)) {
        var prefix = item.file_hash.toLowerCase();
        var prefMatches = allHashes.filter(function (h) { return h.indexOf(prefix) === 0; });
        if (prefMatches.length === 1) {
          target = map[prefMatches[0]];
          reason = 'hash_prefix';
        }
      }
      if (!target && item.relative_path) {
        var normRel = item.relative_path.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
        if (byRel[normRel]) {
          target = byRel[normRel];
          reason = 'relative_path';
        }
      }
      if (!target && item.filename) {
        var fnHit = pickBestCandidate(byNameList[normalizeFilenameKey(item.filename)]);
        if (fnHit) {
          target = fnHit;
          reason = 'filename';
        }
      }
      if (!target && (item.filename || item.relative_path)) {
        var stemHit = pickBestCandidate(byStemList[normalizeStemKey(item.filename || item.relative_path)]);
        if (stemHit) {
          target = stemHit;
          reason = 'filename_stem';
        }
      }

      if (!target) {
        unmatched.push(item);
        return;
      }

      var mergedPatch = Object.assign({}, item.patch);
      if (!mergedPatch.status && (mergedPatch.category || mergedPatch.key_takeaway || mergedPatch.root_cause || mergedPatch.ai_summary || (mergedPatch.tags && mergedPatch.tags.length))) {
        mergedPatch.status = 'verified';
      }
      var nextRec = normalizeRecord(Object.assign({}, target, mergedPatch), target.file_hash);
      matched.push({
        file_hash: target.file_hash,
        matchReason: reason,
        existing: target,
        patch: mergedPatch,
        nextRecord: nextRec
      });
    });
    return { matched: matched, unmatched: unmatched };
  }

  function csvSafeCell(val) {
    var s = String(val == null ? '' : val);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function buildLessonsCsv(records) {
    var headers = [
      'Title',
      'Status',
      'Category',
      'Program/System',
      'Topic/Component',
      'File Type',
      'Key Takeaway',
      'Root Cause',
      'Tags',
      'Contributor',
      'Modified Date',
      'UNC Path',
      'File Hash',
      'Severity',
      'Lifecycle Phase',
      'Affected Specs',
      'Incident Date',
      'PDR/CDR Check'
    ];
    var rows = [headers.map(csvSafeCell).join(',')];
    (records || []).forEach(function (r) {
      if (!r) return;
      rows.push([
        r.title,
        r.status,
        r.category,
        r.program_or_system,
        r.topic_or_component,
        (r.file_type || '').toUpperCase(),
        r.key_takeaway,
        r.root_cause,
        (r.tags || []).join('; '),
        r.contributor,
        r.modified_date,
        r.unc_path,
        r.file_hash,
        r.severity || '',
        r.lifecycle_phase || '',
        (extractSpecReferences(r) || []).join('; '),
        r.incident_date || '',
        r.review_check || ''
      ].map(csvSafeCell).join(','));
    });
    return rows.join('\r\n') + '\r\n';
  }

  function buildLessonsMarkdown(records, meta) {
    var list = records || [];
    var m = meta || {};
    var verified = list.filter(function (r) { return r && r.status === 'verified'; }).length;
    var needs = list.filter(function (r) { return r && r.status === 'needs_metadata'; }).length;
    var lines = [
      '# Engineering Lessons Learned Brief',
      '',
      '- **Exported:** ' + (m.exportedAt || new Date().toISOString().slice(0, 10)),
      '- **Records Included:** ' + list.length + ' (' + verified + ' verified, ' + needs + ' needing metadata)',
      m.query ? ('- **Active Search Filter:** `' + m.query + '`') : '',
      '',
      '| Title | Severity | Category | Program / System | Status | Key Takeaway |',
      '| --- | --- | --- | --- | --- | --- |'
    ].filter(function (ln, idx) { return !(idx === 4 && ln === ''); });

    function mdEsc(v) {
      return String(v || '—').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
    }

    list.forEach(function (r) {
      if (!r) return;
      lines.push(
        '| ' + mdEsc(r.title) + ' | ' + mdEsc(r.severity ? r.severity.toUpperCase() : '—') + ' | ' + mdEsc(r.category || 'Uncategorized') + ' | ' +
        mdEsc(r.program_or_system || '—') + ' | ' + mdEsc(r.status) + ' | ' + mdEsc(r.key_takeaway || 'Pending curation') + ' |'
      );
    });

    lines.push('', '---', '');
    list.forEach(function (r, idx) {
      if (!r) return;
      lines.push('## ' + (idx + 1) + '. ' + (r.title || r.filename));
      lines.push('- **File:** `' + (r.filename || '') + '` (`' + (r.file_type || '').toUpperCase() + '`) · **Status:** `' + r.status + '`' + (r.severity ? (' · **Severity:** `' + r.severity.toUpperCase() + '`') : '') + (r.lifecycle_phase ? (' · **Phase:** `' + r.lifecycle_phase + '`') : ''));
      if (r.category || r.program_or_system || r.topic_or_component) {
        lines.push('- **Classification:** ' + [r.category, r.program_or_system, r.topic_or_component].filter(Boolean).join(' · '));
      }
      var specs = extractSpecReferences(r);
      if (specs.length) lines.push('- **Referenced Specs:** ' + specs.join(', '));
      if (r.incident_date) lines.push('- **Date:** ' + r.incident_date);
      if (r.key_takeaway) lines.push('- **Key Takeaway:** ' + r.key_takeaway);
      if (r.review_check) lines.push('- **PDR/CDR Verification Check:** ' + r.review_check);
      if (r.root_cause) lines.push('- **Root Cause:** ' + r.root_cause);
      if (r.ai_summary) lines.push('- **Summary:** ' + r.ai_summary);
      if (r.tags && r.tags.length) lines.push('- **Tags:** ' + r.tags.map(function (t) { return '`' + t + '`'; }).join(' '));
      if (r.unc_path) lines.push('- **Path:** `' + r.unc_path + '`');
      lines.push('');
    });
    return lines.join('\n');
  }

  function buildLessonsPdfBytes(recordsInput, PdfReportOverride, options) {
    var pdfApi = PdfReportOverride || (typeof PdfReport !== 'undefined' ? PdfReport : (root && root.PdfReport));
    if (!pdfApi || typeof pdfApi.createPdfDoc !== 'function') {
      throw new Error('PdfReport vector PDF generator is not loaded.');
    }
    var list = (Array.isArray(recordsInput) ? recordsInput : []).filter(Boolean);
    var opts = options || {};
    var genDate = String(opts.exportedAt || new Date().toISOString().slice(0, 10));
    var briefTitle = String(opts.title || 'Engineering Lessons Learned Briefing');
    var doc = pdfApi.createPdfDoc({
      continuationTitle: 'LESSONS LEARNED BRIEFING',
      continuationSub: list.length + ' Lesson(s)  |  ' + genDate
    });

    doc.pushPage();
    doc.fillRect(0, 0, doc.PAGE_W, 56, '#0f172a');
    doc.fillRect(0, 56, doc.PAGE_W, 3, '#10b981');
    doc.drawText(briefTitle, doc.MARGIN, 25, 14, 'F2', '#f8fafc', 'left');
    var subText = list.length + ' Lesson(s)  |  Generated ' + genDate + (opts.query ? ('  |  Filter: ' + opts.query) : '');
    doc.drawText(subText, doc.MARGIN, 42, 8.2, 'F1', '#cbd5e1', 'left');
    doc.curY = 72;

    function addWrapped(text, fontKey, fontSize, hexColor, indentX) {
      var xPos = doc.MARGIN + (indentX || 0);
      var maxW = doc.CONTENT_W - (indentX || 0);
      var wrapped = pdfApi.wrapLines(text, maxW, fontSize, fontKey);
      var lineH = fontSize + 3.2;
      wrapped.forEach(function (ln) {
        doc.ensureSpace(lineH + 2);
        doc.drawText(ln, xPos, doc.curY + fontSize, fontSize, fontKey, hexColor || '#1e293b', 'left');
        doc.curY += lineH;
      });
    }

    doc.sectionHeader('1. PDR / CDR Design Review Checklist');
    if (!list.length) {
      addWrapped('No lessons matched the current selection.', 'F1', 8.5, '#475569', 0);
    } else {
      list.slice(0, 50).forEach(function (r, idx) {
        var sevLabel = r.severity ? ('[' + r.severity.toUpperCase() + '] ') : '';
        var checkPrompt = r.review_check || r.key_takeaway || r.title || r.filename;
        addWrapped('[ ] ' + (idx + 1) + '. ' + sevLabel + checkPrompt + ' (' + (r.title || r.filename) + ')', 'F1', 8.1, '#0f172a', 4);
        doc.curY += 1.5;
      });
    }

    doc.curY += 6;
    doc.sectionHeader('2. Detailed Lessons Learned');
    list.forEach(function (r, idx) {
      doc.ensureSpace(48);
      var heading = (idx + 1) + '. ' + (r.title || r.filename || 'Lesson');
      addWrapped(heading, 'F2', 9.2, '#0f172a', 0);

      var specs = extractSpecReferences(r);
      var metaParts = [
        r.category || '',
        r.program_or_system || '',
        r.topic_or_component || '',
        r.severity ? ('Severity: ' + r.severity.toUpperCase()) : '',
        r.lifecycle_phase ? ('Phase: ' + r.lifecycle_phase) : '',
        r.incident_date ? ('Date: ' + r.incident_date) : '',
        specs.length ? ('Specs: ' + specs.slice(0, 6).join(', ')) : ''
      ].filter(Boolean);
      if (metaParts.length) {
        addWrapped(metaParts.join('  |  '), 'F1', 7.6, '#475569', 8);
      }
      if (r.root_cause) {
        addWrapped('Root Cause: ' + r.root_cause, 'F1', 8.0, '#1e293b', 8);
      }
      if (r.key_takeaway) {
        addWrapped('Key Takeaway: ' + r.key_takeaway, 'F2', 8.0, '#0f766e', 8);
      }
      if (r.review_check) {
        addWrapped('Review Check: ' + r.review_check, 'F1', 7.8, '#334155', 8);
      }
      if (r.unc_path || r.relative_path || r.filename) {
        addWrapped('Source: ' + (r.unc_path || r.relative_path || r.filename), 'F3', 7.1, '#64748b', 8);
      }
      doc.curY += 4;
      if (doc.curY < doc.MAX_Y - 8) {
        doc.drawLine(doc.MARGIN, doc.curY, doc.MARGIN + doc.CONTENT_W, doc.curY, '#e2e8f0', 0.5);
      }
      doc.curY += 6;
    });

    doc.stampFooters('DLA Mil-Spec Engineering Suite  |  Lessons Learned Briefing  |  Generated ' + genDate);
    return doc.buildBytes();
  }

  return {
    prioritizeExtractedText: prioritizeExtractedText,
    buildBatchCsvText: buildBatchCsvText,
    buildWindowsBatchCollectorScript: buildWindowsBatchCollectorScript,
    buildStagedUploadPromptBundle: buildStagedUploadPromptBundle,
    buildCopilotExportBundle: buildCopilotExportBundle,
    extractJsonObjectsFromText: extractJsonObjectsFromText,
    parseMarkdownTableBatch: parseMarkdownTableBatch,
    parseDelimitedBatch: parseDelimitedBatch,
    parseAiBatchResponse: parseAiBatchResponse,
    planAiBatchImport: planAiBatchImport,
    csvSafeCell: csvSafeCell,
    buildLessonsCsv: buildLessonsCsv,
    buildLessonsMarkdown: buildLessonsMarkdown,
    buildLessonsPdfBytes: buildLessonsPdfBytes
  };
}));
