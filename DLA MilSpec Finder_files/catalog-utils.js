(function (root) {
  'use strict';

  var MAX_QUICK_BOOKMARKS = 20;
  var MAX_SAVED_LINKS = 5000;
  var MAX_CATALOG_RECORDS = 50000;

  function standardKey(value) {
    return String(value || '').trim().toLocaleUpperCase().replace(/\s+/g, '');
  }

  function normalizeUnifiedSearchText(value) {
    return String(value || '').toLocaleLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function isWebUrl(value) {
    try {
      var url = new URL(value);
      return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password;
    } catch (error) {
      return false;
    }
  }

  function isCatalogUrl(value, source) {
    try {
      var url = new URL(value);
      var hostname = url.hostname.toLocaleLowerCase();
      var trustedHost = false;
      if (source === 'DLA') {
        trustedHost = hostname === 'weaponssupportapps.dla.mil';
      } else if (source === 'JEDEC') {
        trustedHost = hostname === 'jedec.org' || hostname.slice(-10) === '.jedec.org';
      } else if (source === 'NASA') {
        trustedHost = hostname === 'standards.nasa.gov';
      }
      return url.protocol === 'https:' && trustedHost && !url.username && !url.password;
    } catch (error) {
      return false;
    }
  }

  function normalizeQuickBookmark(bookmark) {
    if (!bookmark || typeof bookmark !== 'object' || Array.isArray(bookmark)) return null;
    var name = typeof bookmark.name === 'string' ? bookmark.name.trim() : '';
    var url = typeof bookmark.url === 'string' ? bookmark.url.trim() : '';
    if (!/^https?:\/\//i.test(url)) {
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ||
        (/^[a-z][a-z0-9+.-]*:/i.test(url) && !/^[^/?#]+:\d+(?:[/?#]|$)/.test(url))) return null;
      url = 'https://' + url;
    }
    if (!name || name.length > 120 || url.length > 2048 || !isWebUrl(url)) return null;
    return { name: name, url: new URL(url).href };
  }

  function normalizeSavedLink(link) {
    if (!link || typeof link !== 'object' || Array.isArray(link)) return null;
    var standard = typeof link.standard === 'string' ? link.standard.trim() : '';
    var collection = typeof link.collection === 'string' ? link.collection.trim() : '';
    var title = typeof link.title === 'string' ? link.title.trim() : '';
    var url = typeof link.url === 'string' ? link.url.trim() : '';
    var notes = typeof link.notes === 'string' ? link.notes.trim() : '';
    var tags = Array.isArray(link.tags)
      ? link.tags
      : (typeof link.tags === 'string' ? link.tags.split(',') : []);
    tags = tags.map(function (tag) {
      return typeof tag === 'string' ? tag.trim().replace(/\s+/g, ' ') : '';
    }).filter(Boolean).filter(function (tag, index, list) {
      return list.findIndex(function (item) {
        return item.toLocaleLowerCase() === tag.toLocaleLowerCase();
      }) === index;
    });
    if (standard.length > 60 || collection.length > 60 || !title || title.length > 120 ||
      url.length > 2048 || notes.length > 240 || tags.length > 10 ||
      tags.some(function (tag) { return tag.length > 32; }) || !isWebUrl(url)) return null;
    return {
      id: typeof link.id === 'string' && link.id ? link.id : 'saved-' + Date.now() + '-' + Math.random().toString(36).slice(2),
      standard: standard,
      collection: collection || 'Uncategorized',
      tags: tags,
      title: title,
      url: new URL(url).href,
      notes: notes,
      savedAt: typeof link.savedAt === 'string' ? link.savedAt : new Date().toISOString()
    };
  }

  function normalizeDlaCatalogRecord(record) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
    var fields = ['type', 'code', 'typeLabel', 'linkType', 'number', 'description', 'fsc', 'revision', 'date', 'file', 'size', 'url'];
    var limits = { type: 80, code: 80, typeLabel: 120, linkType: 20, number: 120, description: 1000, fsc: 20, revision: 40, date: 80, file: 200, size: 40, url: 2048 };
    var normalized = {};
    for (var index = 0; index < fields.length; index++) {
      var field = fields[index];
      var value = record[field] === undefined || record[field] === null ? '' : record[field];
      if (typeof value !== 'string' || value.length > limits[field]) return null;
      normalized[field] = value;
    }
    if (!normalized.type || !normalized.code || !normalized.number ||
      !isCatalogUrl(normalized.url, 'DLA')) return null;
    return normalized;
  }

  function normalizeJedecCatalogRecord(record) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
    var fields = ['number', 'title', 'date', 'status', 'comments', 'url', 'use'];
    var limits = { number: 160, title: 1000, date: 80, status: 300, comments: 1000, url: 2048, use: 1000 };
    var normalized = {};
    for (var index = 0; index < fields.length; index++) {
      var field = fields[index];
      var value = record[field] === undefined || record[field] === null ? '' : record[field];
      if (typeof value !== 'string' || value.length > limits[field]) return null;
      normalized[field] = value;
    }
    var families = Array.isArray(record.families)
      ? record.families
      : (typeof record.family === 'string' ? [record.family] : []);
    if (families.some(function (family) {
      return typeof family !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9/_-]*$/.test(family) || family.length > 40;
    })) return null;
    families = families.filter(function (family, index, list) {
      return list.indexOf(family) === index;
    });
    var occurrences = record.catalogOccurrences === undefined || record.catalogOccurrences === null
      ? 1
      : Number(record.catalogOccurrences);
    if (!normalized.number || !normalized.title || !families.length ||
      !isCatalogUrl(normalized.url, 'JEDEC') || !isFinite(occurrences) ||
      occurrences < 1 || Math.floor(occurrences) !== occurrences ||
      (record.direct !== undefined && typeof record.direct !== 'boolean')) return null;
    normalized.family = typeof record.family === 'string' && families.indexOf(record.family) !== -1
      ? record.family
      : families[0];
    normalized.families = families;
    normalized.direct = record.direct !== false;
    normalized.catalogOccurrences = occurrences;
    return normalized;
  }

  function normalizeNasaCatalogRecord(record) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
    var fields = ['number', 'version', 'title', 'documentDate', 'changeNumber', 'changeDate', 'revalidationDate', 'url'];
    var limits = { number: 120, version: 80, title: 1000, documentDate: 40, changeNumber: 40, changeDate: 40, revalidationDate: 40, url: 2048 };
    var normalized = {};
    for (var index = 0; index < fields.length; index++) {
      var field = fields[index];
      var value = record[field] === undefined || record[field] === null ? '' : record[field];
      if (typeof value !== 'string' || value.length > limits[field]) return null;
      normalized[field] = value;
    }
    if (!normalized.number || !normalized.title || !isCatalogUrl(normalized.url, 'NASA')) return null;
    return normalized;
  }

  function validateSnapshotDate(value) {
    var parsed = typeof value === 'string' ? new Date(value + 'T00:00:00Z') : new Date(NaN);
    if (typeof value !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== value) {
      throw new Error('The snapshot date must use YYYY-MM-DD.');
    }
  }

  function validateCatalogSnapshot(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || payload.version !== 1) {
      throw new Error('Unsupported snapshot format or version.');
    }
    var isStandardFormat = payload.format === 'dla-milspec-catalog-snapshot';
    var isNasaFormat = payload.format === 'nasa-all-standards-snapshot';
    var source = payload.source;
    if (isStandardFormat) {
      if (source !== 'DLA' && source !== 'JEDEC' && source !== 'NASA') {
        throw new Error('Unsupported snapshot source.');
      }
    } else if (isNasaFormat && source === 'NASA') {
      source = 'NASA';
    } else {
      throw new Error('Unsupported snapshot format or source.');
    }

    validateSnapshotDate(payload.snapshotDate);

    if (!Array.isArray(payload.records) || payload.records.length < 1 || payload.records.length > MAX_CATALOG_RECORDS) {
      throw new Error('A snapshot must contain between 1 and 50,000 records.');
    }

    var normalizer = source === 'DLA'
      ? normalizeDlaCatalogRecord
      : source === 'JEDEC'
        ? normalizeJedecCatalogRecord
        : normalizeNasaCatalogRecord;

    var records = payload.records.map(normalizer);
    var invalidIndex = records.findIndex(function (record) { return !record; });
    if (invalidIndex !== -1) {
      throw new Error('Record ' + (invalidIndex + 1) + ' has missing, oversized, or unsupported fields.');
    }

    var families = [];
    if (source === 'JEDEC') {
      if (!Array.isArray(payload.families) || !payload.families.length) {
        throw new Error('A JEDEC snapshot must include its category list.');
      }
      families = payload.families.map(function (family) {
        if (!family || typeof family.id !== 'string' || !family.id ||
          family.id.length > 40 || !/^[A-Za-z0-9][A-Za-z0-9/_-]*$/.test(family.id) ||
          typeof family.label !== 'string' || !family.label ||
          family.label.length > 120 || !Number.isInteger(Number(family.count)) ||
          Number(family.count) < 1) return null;
        return { id: family.id, label: family.label, count: Number(family.count) };
      });
      if (families.some(function (family) { return !family; })) {
        throw new Error('The JEDEC category list contains an invalid entry.');
      }
      if (new Set(families.map(function (family) { return family.id; })).size !== families.length) {
        throw new Error('The JEDEC category list contains duplicate IDs.');
      }
      var familyIds = new Set(families.map(function (family) { return family.id; }));
      if (records.some(function (record) {
        return record.families.some(function (family) { return !familyIds.has(family); });
      })) {
        throw new Error('Every JEDEC record category must be present in the category list.');
      }
    }

    return {
      format: source === 'NASA' ? 'nasa-all-standards-snapshot' : 'dla-milspec-catalog-snapshot',
      version: 1,
      source: source,
      snapshotDate: payload.snapshotDate,
      records: records,
      families: families
    };
  }

  function compareCatalogRecords(source, currentRecords, incomingRecords) {
    var normalize = source === 'DLA'
      ? normalizeDlaCatalogRecord
      : source === 'JEDEC'
        ? normalizeJedecCatalogRecord
        : normalizeNasaCatalogRecord;

    function key(record) {
      if (source === 'DLA') return record.code + ':' + record.number;
      if (source === 'JEDEC') return record.number + '|' + record.url;
      return record.number;
    }

    function signature(record) {
      var normalized = normalize(record);
      return JSON.stringify(normalized || record);
    }

    var existing = new Map();
    var next = new Map();
    (currentRecords || []).forEach(function (record) { existing.set(key(record), signature(record)); });
    (incomingRecords || []).forEach(function (record) { next.set(key(record), signature(record)); });

    var added = 0;
    var changed = 0;
    next.forEach(function (sig, id) {
      if (!existing.has(id)) added++;
      else if (existing.get(id) !== sig) changed++;
    });
    var removed = 0;
    existing.forEach(function (sig, id) {
      if (!next.has(id)) removed++;
    });
    return { added: added, changed: changed, removed: removed };
  }

  function buildJedecDocuments(catalog, quickReferences) {
    var quickMap = new Map();
    (quickReferences || []).forEach(function (item) {
      quickMap.set(item.number, item);
    });
    var seenNumbers = new Set();
    var mergedList = (catalog || []).map(function (record) {
      seenNumbers.add(record.number);
      var quickReference = quickMap.get(record.number);
      if (!quickReference) return Object.assign({}, record);
      var merged = Object.assign({}, record);
      merged.use = quickReference.use;
      // Only fall back to the quick-reference URL when the catalog entry does not have a direct record page.
      if (record.direct === false && quickReference.url) {
        merged.url = quickReference.url;
        merged.direct = true;
      }
      return merged;
    });
    (quickReferences || []).forEach(function (item) {
      if (!seenNumbers.has(item.number)) {
        mergedList.push(Object.assign({
          families: [item.family],
          direct: true,
          catalogOccurrences: 1
        }, item));
      }
    });
    return mergedList;
  }

  function buildNasaReferences(nasaCatalog) {
    return (nasaCatalog || []).map(function (standard) {
      var kind = standard.number.indexOf('NASA-HDBK-') === 0 ? 'NASA Handbook'
        : standard.number.indexOf('NASA-SPEC-') === 0 ? 'NASA Specification'
          : 'NASA Standard';
      var revision = [
        standard.version ? 'Version ' + standard.version : '',
        standard.documentDate ? 'Document date ' + standard.documentDate : '',
        standard.changeNumber && standard.changeNumber !== '0' ? 'Change ' + standard.changeNumber +
          (standard.changeDate ? ' (' + standard.changeDate + ')' : '') : '',
        standard.revalidationDate ? 'Revalidated ' + standard.revalidationDate : ''
      ].filter(Boolean).join(' · ');
      return {
        number: standard.number,
        title: standard.title,
        summary: 'Official NASA all-standards index entry. Open the NTSS record for scope, status, and document access.',
        publisher: 'NASA',
        kind: kind,
        category: 'NASA Standards',
        revision: revision,
        keywords: standard.number + ' ' + (standard.version || '') + ' ' + standard.title,
        url: standard.url
      };
    });
  }

  function reorderArray(list, draggedIndex, targetIndex) {
    if (!Array.isArray(list)) return [];
    if (draggedIndex < 0 || draggedIndex >= list.length ||
      targetIndex < 0 || targetIndex >= list.length ||
      draggedIndex === targetIndex) {
      return list.slice();
    }
    var next = list.slice();
    var moved = next.splice(draggedIndex, 1)[0];
    next.splice(targetIndex, 0, moved);
    return next;
  }

  function csvValue(value) {
    var text = String(value === undefined || value === null ? '' : value);
    // Neutralize Excel/Sheets formula injection on cells beginning with =, +, -, @, tab, or CR.
    if (/^[=+\-@\t\r]/.test(text)) {
      text = "'" + text;
    }
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function scoreSearchMatch(record, terms, compactTerms, compactQuery) {
    var compactNumber = record.numberCompact || normalizeUnifiedSearchText(record.number);
    var numberLower = record.numberLower || String(record.number || '').toLocaleLowerCase();
    var titleLower = record.titleLower || String(record.title || '').toLocaleLowerCase();
    var score = 0;

    if (compactQuery && compactNumber) {
      if (compactNumber === compactQuery) score += 140;
      else if (compactNumber.indexOf(compactQuery) === 0) score += 80;
      else if (compactNumber.indexOf(compactQuery) !== -1) score += 50;
    }

    var allInNumber = terms.length > 0 && terms.every(function (term, index) {
      var compactTerm = compactTerms[index];
      return numberLower.indexOf(term) !== -1 || (compactTerm && compactNumber.indexOf(compactTerm) !== -1);
    });
    if (allInNumber) score += 45;

    var allInTitle = terms.length > 0 && terms.every(function (term) {
      return titleLower.indexOf(term) !== -1;
    });
    if (allInTitle) score += 25;

    var phrase = terms.join(' ');
    if (terms.length > 1 && phrase && titleLower.indexOf(phrase) !== -1) {
      score += 15;
    }

    var exactTermNumberBonus = false;
    var prefixTermNumberBonus = false;
    for (var i = 0; i < terms.length; i++) {
      var term = terms[i];
      var compactTerm = compactTerms[i];
      if (compactNumber && compactTerm) {
        if (!exactTermNumberBonus && compactNumber === compactTerm) {
          score += 100;
          exactTermNumberBonus = true;
        } else if (!prefixTermNumberBonus && compactTerm.length >= 3 && compactNumber.indexOf(compactTerm) === 0) {
          score += 40;
          prefixTermNumberBonus = true;
        }
      }
      if (numberLower.indexOf(term) !== -1 || (compactTerm && compactNumber.indexOf(compactTerm) !== -1)) {
        score += 15;
      } else if (titleLower.indexOf(term) !== -1) {
        score += 6;
      }
    }

    return score;
  }

  function getHighlightRanges(text, terms) {
    var source = String(text || '');
    if (!source || !terms || !terms.length) return [];
    var lower = source.toLocaleLowerCase();
    var ranges = [];
    for (var i = 0; i < terms.length; i++) {
      var term = String(terms[i] || '').toLocaleLowerCase();
      if (!term || term.length < 2) continue;
      var pos = 0;
      while ((pos = lower.indexOf(term, pos)) !== -1) {
        ranges.push([pos, pos + term.length]);
        pos += term.length;
      }
    }
    if (!ranges.length) return [];
    ranges.sort(function (a, b) { return a[0] - b[0] || b[1] - a[1]; });
    var merged = [ranges[0]];
    for (var j = 1; j < ranges.length; j++) {
      var last = merged[merged.length - 1];
      if (ranges[j][0] <= last[1]) {
        if (ranges[j][1] > last[1]) last[1] = ranges[j][1];
      } else {
        merged.push(ranges[j]);
      }
    }
    return merged;
  }

  function formatCitation(item) {
    if (!item) return '';
    var parts = [];
    var head = item.number || item.title || '';
    if (head) {
      if (item.revision && item.revision !== '-') {
        head += ' Rev ' + item.revision;
      }
      parts.push(head);
    }
    if (item.title && item.title !== item.number) {
      parts.push(item.title);
    }
    var citation = parts.join(' — ');
    if (item.url) {
      citation += ' (' + item.url + ')';
    }
    return citation;
  }

  function validateWorkspaceBackup(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      payload.format !== 'dla-milspec-workspace-backup' || payload.version !== 1) {
      throw new Error('This is not a supported workspace backup file.');
    }

    var rawBookmarks = Array.isArray(payload.quickBookmarks) ? payload.quickBookmarks : [];
    if (rawBookmarks.length > MAX_QUICK_BOOKMARKS) {
      throw new Error('Workspace backup cannot contain more than 20 quick links.');
    }
    var quickBookmarks = rawBookmarks.map(normalizeQuickBookmark);
    if (quickBookmarks.some(function (b) { return !b; })) {
      throw new Error('Workspace backup contains an invalid quick link.');
    }

    var rawLinks = Array.isArray(payload.savedLinks) ? payload.savedLinks : [];
    if (rawLinks.length > MAX_SAVED_LINKS) {
      throw new Error('Workspace backup cannot contain more than 5,000 saved links.');
    }
    var savedLinks = rawLinks.map(normalizeSavedLink);
    if (savedLinks.some(function (l) { return !l; })) {
      throw new Error('Workspace backup contains an invalid saved link.');
    }

    var rawFavorites = Array.isArray(payload.favorites) ? payload.favorites : [];
    var favorites = rawFavorites.filter(function (id) {
      return typeof id === 'string' && id.length > 0 && id.length <= 240;
    });

    var VALID_BACKUP_THEMES = {
      light: true, parchment: true, dark: true, orbital: true, console: true, contrast: true, system: true
    };
    var theme = typeof payload.theme === 'string' && VALID_BACKUP_THEMES[payload.theme]
      ? payload.theme
      : null;

    function pickOptionalState(val) {
      if (val === undefined || val === null) return null;
      if (typeof val !== 'object') {
        throw new Error('Workspace backup contains malformed module state.');
      }
      return val;
    }

    return {
      quickBookmarks: quickBookmarks,
      savedLinks: savedLinks,
      favorites: favorites,
      theme: theme,
      pdnBoardRails: pickOptionalState(payload.pdnBoardRails),
      vaultAdjudications: pickOptionalState(payload.vaultAdjudications),
      ceQuizState: pickOptionalState(payload.ceQuizState),
      precap3dState: pickOptionalState(payload.precap3dState),
      obsolescenceNotes: pickOptionalState(payload.obsolescenceNotes),
      workbenchDrafts: pickOptionalState(payload.workbenchDrafts),
      activeProjectBom: pickOptionalState(payload.activeProjectBom)
    };
  }

  function parseHashState(hash) {
    var clean = String(hash || '').replace(/^#/, '');
    if (!clean) return {};
    var params = new URLSearchParams(clean);
    var state = {};
    params.forEach(function (value, key) {
      state[key] = value;
    });
    return state;
  }

  function serializeHashState(state) {
    var params = new URLSearchParams();
    Object.keys(state || {}).forEach(function (key) {
      var val = state[key];
      if (val !== undefined && val !== null && val !== '' && val !== 'all' && val !== false) {
        params.set(key, String(val));
      }
    });
    var str = params.toString();
    return str ? '#' + str : '';
  }

  function expandQueryTerms(terms, synonymsMap) {
    var map = synonymsMap || {};
    return (terms || []).map(function (term) {
      var lower = String(term || '').toLocaleLowerCase();
      var compact = normalizeUnifiedSearchText(lower);
      var variants = [{ lower: lower, compact: compact }];
      var extras = map[lower] || map[compact];
      if (Array.isArray(extras)) {
        extras.forEach(function (alias) {
          var aliasLower = String(alias).toLocaleLowerCase();
          variants.push({ lower: aliasLower, compact: normalizeUnifiedSearchText(aliasLower) });
        });
      }
      return variants;
    });
  }

  function matchesExpandedTerms(searchLower, searchCompact, expandedGroups) {
    for (var i = 0; i < expandedGroups.length; i++) {
      var group = expandedGroups[i];
      var groupMatched = false;
      for (var j = 0; j < group.length; j++) {
        var variant = group[j];
        if (searchLower.indexOf(variant.lower) !== -1 ||
          (variant.compact && searchCompact.indexOf(variant.compact) !== -1)) {
          groupMatched = true;
          break;
        }
      }
      if (!groupMatched) return false;
    }
    return true;
  }

  function levenshteinDistance(a, b, maxDist) {
    var lenA = a.length;
    var lenB = b.length;
    if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
    if (a === b) return 0;
    if (lenA === 0) return lenB;
    if (lenB === 0) return lenA;

    var prev = new Array(lenB + 1);
    var curr = new Array(lenB + 1);
    for (var j = 0; j <= lenB; j++) prev[j] = j;

    for (var i = 1; i <= lenA; i++) {
      curr[0] = i;
      var rowMin = curr[0];
      var charA = a.charCodeAt(i - 1);
      for (var k = 1; k <= lenB; k++) {
        var cost = charA === b.charCodeAt(k - 1) ? 0 : 1;
        var val = Math.min(prev[k] + 1, curr[k - 1] + 1, prev[k - 1] + cost);
        curr[k] = val;
        if (val < rowMin) rowMin = val;
      }
      if (rowMin > maxDist) return maxDist + 1;
      var tmp = prev;
      prev = curr;
      curr = tmp;
    }
    return prev[lenB];
  }

  function fuzzyMatchScore(record, compactQuery, terms) {
    if (!compactQuery || compactQuery.length < 3) return 0;
    var compactNumber = record.numberCompact || normalizeUnifiedSearchText(record.number);
    var maxDist = compactQuery.length >= 6 ? 2 : 1;
    var bestScore = 0;

    if (compactNumber && compactNumber.length >= 3) {
      var dist = levenshteinDistance(compactQuery, compactNumber, maxDist);
      if (dist <= maxDist) {
        bestScore = Math.max(bestScore, 100 - dist * 25);
      } else if (compactNumber.length > compactQuery.length) {
        // Also compare against same-length prefix of document number (e.g. JESD22A105 vs JESD22A104F01).
        var prefixDist = levenshteinDistance(compactQuery, compactNumber.slice(0, compactQuery.length), maxDist);
        if (prefixDist <= maxDist) {
          bestScore = Math.max(bestScore, 80 - prefixDist * 20);
        }
      }
    }

    if (bestScore === 0 && terms && terms.length) {
      var words = String(record.titleLower || record.title || '').toLocaleLowerCase().split(/[^a-z0-9]+/).filter(function (w) {
        return w.length >= 4;
      });
      var matchedTerms = 0;
      for (var t = 0; t < terms.length; t++) {
        var term = terms[t];
        if (term.length < 3) continue;
        var termMax = term.length >= 6 ? 2 : 1;
        for (var w = 0; w < words.length; w++) {
          if (levenshteinDistance(term, words[w], termMax) <= termMax) {
            matchedTerms++;
            break;
          }
        }
      }
      if (matchedTerms === terms.length && matchedTerms > 0) {
        bestScore = 40;
      }
    }

    return bestScore;
  }

  function parseJedecDate(dateStr) {
    if (!dateStr) return 0;
    var parsed = Date.parse('01 ' + String(dateStr).trim());
    return isNaN(parsed) ? (Date.parse(String(dateStr)) || 0) : parsed;
  }

  function matchesJedecStatus(status, filterValue) {
    if (!filterValue || filterValue === 'all') return true;
    var normalized = String(status || '').replace(/^Status:\s*/i, '').trim();
    var lower = normalized.toLocaleLowerCase();
    if (filterValue === 'active') {
      return lower !== 'rescinded' && lower !== 'superseded' && lower !== 'incorporated';
    }
    if (filterValue === 'other') {
      return Boolean(normalized) && lower !== 'reaffirmed' && lower !== 'rescinded' && lower !== 'superseded';
    }
    return lower === String(filterValue).toLocaleLowerCase();
  }

  function buildCsv(headers, rows) {
    var lines = [headers.map(csvValue).join(',')];
    (rows || []).forEach(function (row) {
      lines.push(row.map(csvValue).join(','));
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  function markdownCell(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/\|/g, '\\|')
      .replace(/\r?\n+/g, ' ')
      .trim();
  }

  function buildMarkdownTable(headers, rows) {
    var headLine = '| ' + headers.map(markdownCell).join(' | ') + ' |';
    var sepLine = '| ' + headers.map(function () { return '---'; }).join(' | ') + ' |';
    var bodyLines = (rows || []).map(function (row) {
      return '| ' + row.map(markdownCell).join(' | ') + ' |';
    });
    return [headLine, sepLine].concat(bodyLines).join('\n');
  }

  function debounce(fn, delayMs) {
    var timer = null;
    return function () {
      var context = this;
      var args = arguments;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        fn.apply(context, args);
      }, delayMs);
    };
  }

  var utils = {
    MAX_QUICK_BOOKMARKS: MAX_QUICK_BOOKMARKS,
    MAX_SAVED_LINKS: MAX_SAVED_LINKS,
    MAX_CATALOG_RECORDS: MAX_CATALOG_RECORDS,
    standardKey: standardKey,
    normalizeUnifiedSearchText: normalizeUnifiedSearchText,
    isWebUrl: isWebUrl,
    isCatalogUrl: isCatalogUrl,
    normalizeQuickBookmark: normalizeQuickBookmark,
    normalizeSavedLink: normalizeSavedLink,
    normalizeDlaCatalogRecord: normalizeDlaCatalogRecord,
    normalizeJedecCatalogRecord: normalizeJedecCatalogRecord,
    normalizeNasaCatalogRecord: normalizeNasaCatalogRecord,
    validateCatalogSnapshot: validateCatalogSnapshot,
    validateWorkspaceBackup: validateWorkspaceBackup,
    compareCatalogRecords: compareCatalogRecords,
    buildJedecDocuments: buildJedecDocuments,
    buildNasaReferences: buildNasaReferences,
    reorderArray: reorderArray,
    csvValue: csvValue,
    buildCsv: buildCsv,
    buildMarkdownTable: buildMarkdownTable,
    scoreSearchMatch: scoreSearchMatch,
    expandQueryTerms: expandQueryTerms,
    matchesExpandedTerms: matchesExpandedTerms,
    levenshteinDistance: levenshteinDistance,
    fuzzyMatchScore: fuzzyMatchScore,
    parseJedecDate: parseJedecDate,
    matchesJedecStatus: matchesJedecStatus,
    getHighlightRanges: getHighlightRanges,
    formatCitation: formatCitation,
    parseHashState: parseHashState,
    serializeHashState: serializeHashState,
    debounce: debounce
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = utils;
  } else {
    root.MilSpecFinderUtils = utils;
  }
})(typeof window !== 'undefined' ? window : globalThis);
