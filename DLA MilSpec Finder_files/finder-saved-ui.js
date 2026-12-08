/*
 * DLA MilSpec Finder — Quick Bookmarks, Personal Saved Links & Workspace Backup UI Controller
 * Extracted from finder.js for modular offline UI architecture.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FinderSavedUi = api;
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function createSavedController(deps) {
    deps = deps || {};
    var Utils = deps.Utils || (typeof window !== 'undefined' && window.DLAUtils) || {};
    var Storage = deps.Storage || (typeof window !== 'undefined' && window.DLAStorage) || {};

    var QUICK_BOOKMARKS_STORAGE_KEY = deps.QUICK_BOOKMARKS_STORAGE_KEY || 'dlaMilspecFinder.quickBookmarks.v1';
    var SAVED_LINKS_STORAGE_KEY = deps.SAVED_LINKS_STORAGE_KEY || 'dlaMilspecFinder.savedLinks.v1';
    var THEME_STORAGE_KEY = deps.THEME_STORAGE_KEY || 'dlaMilspecFinder.theme.v1';
    var DOMAIN_TAB_CONFIG = deps.DOMAIN_TAB_CONFIG || {};

    var getQuickBookmarks = deps.getQuickBookmarks || function () { return []; };
    var setQuickBookmarks = deps.setQuickBookmarks || function () {};
    var getEditingQuickBookmark = deps.getEditingQuickBookmark || function () { return null; };
    var setEditingQuickBookmark = deps.setEditingQuickBookmark || function () {};

    var getSavedLinks = deps.getSavedLinks || function () { return []; };
    var setSavedLinks = deps.setSavedLinks || function () {};
    var getEditingSavedLink = deps.getEditingSavedLink || function () { return null; };
    var setEditingSavedLink = deps.setEditingSavedLink || function () {};
    var getLastSavedLinksMatches = deps.getLastSavedLinksMatches || function () { return []; };
    var setLastSavedLinksMatches = deps.setLastSavedLinksMatches || function () {};

    var getFavorites = deps.getFavorites || function () { return new Set(); };
    var saveFavorites = deps.saveFavorites || function () {};
    var getCurrentThemePreference = deps.getCurrentThemePreference || function () { return 'orbital'; };
    var applyTheme = deps.applyTheme || function () {};

    var getActiveTabId = deps.getActiveTabId || function () { return ''; };
    var isTabInitialized = deps.isTabInitialized || function () { return false; };
    var markGlobalSearchDirty = deps.markGlobalSearchDirty || function () {};
    var activatePrimaryTab = deps.activatePrimaryTab || function () {};
    var renderIpcLibrary = deps.renderIpcLibrary || function () {};
    var renderDlaTable = deps.renderDlaTable || function () {};
    var renderJedecLibrary = deps.renderJedecLibrary || function () {};
    var renderDomainReferences = deps.renderDomainReferences || function () {};
    var renderGlobalSearch = deps.renderGlobalSearch || function () {};
    var syncUrlHash = deps.syncUrlHash || function () {};

    var showToast = deps.showToast || function () {};
    var createLocalPdfButton = deps.createLocalPdfButton || function () { return null; };
    var createCopyCitationButton = deps.createCopyCitationButton || function () { return document.createElement('button'); };
    var bindRecentTracking = deps.bindRecentTracking || function () {};
    var appendHighlightedText = deps.appendHighlightedText || function (el, t) { el.textContent = t; };
    var baseCollator = deps.baseCollator || new Intl.Collator(undefined, { sensitivity: 'base' });

    function getSavedLinksStatusEl() {
      return document.getElementById('savedLinksStatus');
    }

    /* -------------------- Quick Bookmarks Sidebar -------------------- */

    function setQuickBookmarkStatus(message, isError) {
      var status = document.getElementById('quickBookmarksStatus');
      status.textContent = message;
      status.classList.toggle('is-error', Boolean(isError));
    }

    function sortQuickBookmarks(list) {
      return (list || []).slice().sort(function (a, b) {
        var byName = String(a.name || '').localeCompare(String(b.name || ''), undefined, {
          sensitivity: 'base',
          numeric: true
        });
        if (byName !== 0) return byName;
        return String(a.url || '').localeCompare(String(b.url || ''), undefined, { sensitivity: 'base' });
      });
    }

    function persistQuickBookmarks(nextBookmarks) {
      var sortedBookmarks = sortQuickBookmarks(nextBookmarks);
      try {
        window.localStorage.setItem(QUICK_BOOKMARKS_STORAGE_KEY, JSON.stringify(sortedBookmarks));
        setQuickBookmarks(sortedBookmarks);
        return true;
      } catch (error) {
        setQuickBookmarkStatus('Bookmarks could not be saved in this browser. Your current list was not changed.', true);
        return false;
      }
    }

    function resetQuickBookmarkForm() {
      setEditingQuickBookmark(null);
      document.getElementById('quickBookmarkForm').reset();
      document.getElementById('quickBookmarkSubmit').textContent = 'Save bookmark';
      document.getElementById('cancelQuickBookmarkEdit').hidden = true;
    }

    function startQuickBookmarkEdit(bookmark) {
      setEditingQuickBookmark(bookmark);
      var form = document.getElementById('quickBookmarkForm');
      form.hidden = false;
      document.getElementById('toggleBookmarkForm').setAttribute('aria-expanded', 'true');
      document.getElementById('toggleBookmarkForm').textContent = 'Cancel';
      document.getElementById('quickBookmarkName').value = bookmark.name;
      document.getElementById('quickBookmarkUrl').value = bookmark.url;
      document.getElementById('quickBookmarkSubmit').textContent = 'Update bookmark';
      document.getElementById('cancelQuickBookmarkEdit').hidden = false;
      setQuickBookmarkStatus('Editing "' + bookmark.name + '". Save your changes or cancel.');
      document.getElementById('quickBookmarkName').focus();
    }

    function cancelQuickBookmarkEdit() {
      resetQuickBookmarkForm();
      setQuickBookmarkStatus('Bookmark edit cancelled.');
      document.getElementById('quickBookmarkName').focus();
    }

    function renderQuickBookmarks() {
      var list = document.getElementById('quickBookmarkList');
      var quickBookmarks = getQuickBookmarks();
      list.replaceChildren();
      quickBookmarks.forEach(function (bookmark) {
        var item = document.createElement('li');
        item.className = 'quick-bookmark-item';

        var link = document.createElement('a');
        link.href = bookmark.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = bookmark.name;
        link.title = bookmark.name + ' — ' + bookmark.url;

        var actions = document.createElement('div');
        actions.className = 'quick-bookmark-actions';

        var edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'quick-bookmark-action';
        edit.textContent = '✎';
        edit.title = 'Edit ' + bookmark.name;
        edit.setAttribute('aria-label', 'Edit bookmark ' + bookmark.name);
        edit.addEventListener('click', function () { startQuickBookmarkEdit(bookmark); });

        var remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'quick-bookmark-remove';
        remove.textContent = '×';
        remove.title = 'Remove ' + bookmark.name;
        remove.setAttribute('aria-label', 'Remove bookmark ' + bookmark.name);
        remove.addEventListener('click', function () {
          if (getEditingQuickBookmark() === bookmark) resetQuickBookmarkForm();
          var nextBookmarks = getQuickBookmarks().filter(function (entry) { return entry !== bookmark; });
          if (persistQuickBookmarks(nextBookmarks)) {
            renderQuickBookmarks();
            setQuickBookmarkStatus('Removed "' + bookmark.name + '".');
            showToast('Removed "' + bookmark.name + '" from Quick links.', function () {
              if (persistQuickBookmarks(getQuickBookmarks().concat([bookmark]))) {
                renderQuickBookmarks();
                setQuickBookmarkStatus('Restored "' + bookmark.name + '".');
              }
            });
          }
        });

        actions.appendChild(edit);
        actions.appendChild(remove);
        item.appendChild(link);
        item.appendChild(actions);
        list.appendChild(item);
      });
      document.getElementById('quickBookmarkEmpty').hidden = quickBookmarks.length > 0;
      document.getElementById('exportQuickBookmarks').disabled = quickBookmarks.length === 0;
    }

    function loadQuickBookmarks() {
      try {
        var stored = window.localStorage.getItem(QUICK_BOOKMARKS_STORAGE_KEY);
        if (stored) {
          var parsed = JSON.parse(stored);
          if (!Array.isArray(parsed)) throw new Error('Saved bookmarks are not a list.');
          var valid = parsed.map(Utils.normalizeQuickBookmark).filter(Boolean);
          var seenUrls = new Set();
          var loaded = sortQuickBookmarks(valid.filter(function (bookmark) {
            if (seenUrls.has(bookmark.url)) return false;
            seenUrls.add(bookmark.url);
            return true;
          }).slice(0, Utils.MAX_QUICK_BOOKMARKS));
          setQuickBookmarks(loaded);
          if (loaded.length !== parsed.length) {
            setQuickBookmarkStatus('Some invalid, duplicate, or excess bookmarks were skipped.', true);
          }
        }
      } catch (error) {
        setQuickBookmarkStatus('Saved bookmarks could not be loaded from this browser.', true);
      }
      renderQuickBookmarks();
    }

    function addQuickBookmark(event) {
      event.preventDefault();
      var quickBookmarks = getQuickBookmarks();
      var editingQuickBookmark = getEditingQuickBookmark();
      var bookmark = Utils.normalizeQuickBookmark({
        name: document.getElementById('quickBookmarkName').value,
        url: document.getElementById('quickBookmarkUrl').value
      });
      if (!bookmark) {
        setQuickBookmarkStatus('Enter a site name and valid website address, such as www.example.com.', true);
        return;
      }
      if (!editingQuickBookmark && quickBookmarks.length >= Utils.MAX_QUICK_BOOKMARKS) {
        setQuickBookmarkStatus('The quick links bar is limited to 20 bookmarks.', true);
        return;
      }
      if (quickBookmarks.some(function (item) { return item !== editingQuickBookmark && item.url === bookmark.url; })) {
        setQuickBookmarkStatus('That website is already bookmarked.', true);
        return;
      }
      var nextBookmarks = quickBookmarks.slice();
      if (editingQuickBookmark) {
        var index = nextBookmarks.indexOf(editingQuickBookmark);
        if (index === -1) {
          resetQuickBookmarkForm();
          setQuickBookmarkStatus('This bookmark is no longer in Quick links. Reload before editing.', true);
          return;
        }
        nextBookmarks[index] = bookmark;
      } else {
        nextBookmarks.unshift(bookmark);
      }
      if (persistQuickBookmarks(nextBookmarks)) {
        var wasEditing = Boolean(editingQuickBookmark);
        resetQuickBookmarkForm();
        renderQuickBookmarks();
        setQuickBookmarkStatus(wasEditing ? 'Bookmark updated.' : 'Bookmark saved.');
        document.getElementById('quickBookmarkName').focus();
      }
    }

    function exportQuickBookmarks() {
      try {
        var backup = {
          format: 'dla-milspec-quick-bookmarks',
          version: 1,
          exportedAt: new Date().toISOString(),
          bookmarks: getQuickBookmarks()
        };
        Storage.downloadFile('quick-links.json', JSON.stringify(backup, null, 2), 'application/json');
        setQuickBookmarkStatus('Quick links backup downloaded.');
      } catch (error) {
        setQuickBookmarkStatus('The Quick links backup could not be created in this browser.', true);
      }
    }

    function importQuickBookmarks(event) {
      var file = event.target.files && event.target.files[0];
      if (!file) return;
      if (file.size > 1000000) {
        setQuickBookmarkStatus('Import failed: the selected backup exceeds the 1 MB limit.', true);
        event.target.value = '';
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () {
        setQuickBookmarkStatus('The selected JSON file could not be read.', true);
        event.target.value = '';
      };
      reader.onload = function () {
        var backup;
        try {
          backup = JSON.parse(reader.result);
        } catch (error) {
          setQuickBookmarkStatus('Import failed: the selected file is not valid JSON.', true);
          event.target.value = '';
          return;
        }
        if (!backup || backup.format !== 'dla-milspec-quick-bookmarks' ||
          backup.version !== 1 || !Array.isArray(backup.bookmarks)) {
          setQuickBookmarkStatus('Import failed: this is not a supported Quick links backup.', true);
          event.target.value = '';
          return;
        }
        if (backup.bookmarks.length > Utils.MAX_QUICK_BOOKMARKS) {
          setQuickBookmarkStatus('Import failed: a backup cannot contain more than 20 bookmarks.', true);
          event.target.value = '';
          return;
        }
        var imported = backup.bookmarks.map(Utils.normalizeQuickBookmark);
        if (imported.some(function (bookmark) { return !bookmark; })) {
          setQuickBookmarkStatus('Import failed: the backup contains an invalid name or website address. No links were changed.', true);
          event.target.value = '';
          return;
        }
        var quickBookmarks = getQuickBookmarks();
        var knownUrls = new Set(quickBookmarks.map(function (bookmark) { return bookmark.url; }));
        var additions = imported.filter(function (bookmark) {
          if (knownUrls.has(bookmark.url)) return false;
          knownUrls.add(bookmark.url);
          return true;
        });
        if (quickBookmarks.length + additions.length > Utils.MAX_QUICK_BOOKMARKS) {
          setQuickBookmarkStatus('Import failed: Quick links can contain at most 20 bookmarks. Remove some before importing.', true);
          event.target.value = '';
          return;
        }
        if (persistQuickBookmarks(quickBookmarks.concat(additions))) {
          renderQuickBookmarks();
          setQuickBookmarkStatus('Imported ' + additions.length + ' bookmark' + (additions.length === 1 ? '' : 's') +
            (additions.length < imported.length ? '; duplicates were skipped.' : '.'));
        }
        event.target.value = '';
      };
      reader.readAsText(file);
    }

    /* -------------------- Personal Saved Links & Workspace Backup -------------------- */

    function setSavedLinksStatus(message, isError) {
      var el = getSavedLinksStatusEl();
      if (!el) return;
      el.textContent = message;
      el.classList.toggle('is-error', Boolean(isError));
    }

    function resetSavedLinkFormState() {
      setEditingSavedLink(null);
      document.getElementById('savedLinkForm').reset();
      document.getElementById('savedLinkSubmit').textContent = '＋ Save link';
      document.getElementById('cancelSavedLinkEdit').hidden = true;
    }

    function openSavedLinkEditor(standard) {
      activatePrimaryTab('tab-links', false);
      resetSavedLinkFormState();
      document.getElementById('savedLinkStandard').value = standard.number || '';
      document.getElementById('savedLinkTitle').value = standard.number || '';
      setSavedLinksStatus('Add an approved direct URL for ' + standard.number + '. It will open from the standards tab after you save it.');
      document.getElementById('savedLinkUrl').focus();
      document.getElementById('savedLinkForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    function loadSavedLinks() {
      try {
        var stored = window.localStorage.getItem(SAVED_LINKS_STORAGE_KEY);
        if (stored) {
          var parsed = JSON.parse(stored);
          if (!Array.isArray(parsed)) throw new Error('Saved links are not a list.');
          var normalized = parsed.map(Utils.normalizeSavedLink);
          var valid = normalized.filter(Boolean);
          var skipped = normalized.length - valid.length;
          setSavedLinks(valid);
          if (skipped) {
            setSavedLinksStatus(skipped + ' invalid saved link' + (skipped === 1 ? ' was' : 's were') +
              ' skipped while loading. Valid links remain available.', true);
          }
        }
      } catch (error) {
        setSavedLinksStatus('Saved links could not be loaded from this browser. You can restore them by importing a JSON backup.', true);
      }
      markGlobalSearchDirty();
    }

    function persistSavedLinks() {
      try {
        window.localStorage.setItem(SAVED_LINKS_STORAGE_KEY, JSON.stringify(getSavedLinks()));
        return true;
      } catch (error) {
        setSavedLinksStatus('Browser storage is unavailable. Links are currently available in this page only; export a JSON backup before closing it.', true);
        return false;
      }
    }

    function startSavedLinkEdit(item) {
      setEditingSavedLink(item);
      document.getElementById('savedLinkStandard').value = item.standard;
      document.getElementById('savedLinkCollection').value = item.collection === 'Uncategorized' ? '' : item.collection;
      document.getElementById('savedLinkTags').value = item.tags.join(', ');
      document.getElementById('savedLinkTitle').value = item.title;
      document.getElementById('savedLinkUrl').value = item.url;
      document.getElementById('savedLinkNotes').value = item.notes;
      document.getElementById('savedLinkSubmit').textContent = 'Update link';
      document.getElementById('cancelSavedLinkEdit').hidden = false;
      setSavedLinksStatus('Editing ' + item.title + '. Save your changes or cancel.');
      document.getElementById('savedLinkTitle').focus();
      document.getElementById('savedLinkForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    function cancelSavedLinkEdit() {
      resetSavedLinkFormState();
      setSavedLinksStatus('Edit cancelled.');
    }

    function renderSavedLinks() {
      var list = document.getElementById('savedLinksList');
      var collectionFilter = document.getElementById('savedLinksCollectionFilter');
      var selectedCollection = collectionFilter.value || 'all';
      var searchTerms = document.getElementById('savedLinksSearch').value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
      var savedLinks = getSavedLinks();

      var collections = Array.from(new Set(savedLinks.map(function (item) { return item.collection || 'Uncategorized'; })))
        .sort(function (a, b) { return baseCollator.compare(a, b); });

      collectionFilter.replaceChildren();
      var allCollections = document.createElement('option');
      allCollections.value = 'all';
      allCollections.textContent = 'All collections (' + savedLinks.length.toLocaleString() + ')';
      collectionFilter.appendChild(allCollections);
      collections.forEach(function (collection) {
        var option = document.createElement('option');
        option.value = collection;
        option.textContent = collection + ' (' + savedLinks.filter(function (item) {
          return (item.collection || 'Uncategorized') === collection;
        }).length.toLocaleString() + ')';
        collectionFilter.appendChild(option);
      });
      collectionFilter.value = collections.indexOf(selectedCollection) !== -1 ? selectedCollection : 'all';

      var filteredLinks = savedLinks.filter(function (item) {
        if (collectionFilter.value !== 'all' && item.collection !== collectionFilter.value) return false;
        if (!searchTerms.length) return true;
        var searchable = [
          item.standard, item.title, item.url, item.notes, item.collection, (item.tags || []).join(' ')
        ].join(' ').toLocaleLowerCase();
        return searchTerms.every(function (term) { return searchable.indexOf(term) !== -1; });
      }).sort(function (a, b) {
        return baseCollator.compare(a.collection || 'Uncategorized', b.collection || 'Uncategorized') ||
          baseCollator.compare(a.title, b.title);
      });

      list.replaceChildren();
      filteredLinks.forEach(function (item) {
        var row = document.createElement('li');
        row.className = 'saved-link-row';

        var content = document.createElement('div');
        content.className = 'saved-link-content';
        if (item.standard) {
          var standard = document.createElement('span');
          standard.className = 'saved-link-standard';
          standard.textContent = item.standard;
          content.appendChild(standard);
        }
        var collection = document.createElement('span');
        collection.className = 'saved-link-collection';
        collection.textContent = item.collection || 'Uncategorized';
        content.appendChild(collection);

        var link = document.createElement('a');
        link.href = item.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        appendHighlightedText(link, item.title, searchTerms);
        bindRecentTracking(link, item.standard || item.title, item.url, 'Saved');
        content.appendChild(link);

        if (item.notes) {
          var notes = document.createElement('p');
          appendHighlightedText(notes, item.notes, searchTerms);
          content.appendChild(notes);
        }
        if (item.tags && item.tags.length) {
          var tags = document.createElement('div');
          tags.className = 'saved-link-tags';
          item.tags.forEach(function (tag) {
            var label = document.createElement('span');
            label.className = 'saved-link-tag';
            label.textContent = tag;
            tags.appendChild(label);
          });
          content.appendChild(tags);
        }

        var actions = document.createElement('div');
        actions.className = 'saved-link-actions';
        var localSavedPdf = createLocalPdfButton(item.standard || item.title);
        if (localSavedPdf) actions.appendChild(localSavedPdf);
        actions.appendChild(createCopyCitationButton({ number: item.standard, title: item.title, url: item.url }));

        var edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'saved-link-edit';
        edit.textContent = 'Edit';
        edit.setAttribute('aria-label', 'Edit saved link ' + item.title);
        edit.addEventListener('click', function () { startSavedLinkEdit(item); });

        var remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'saved-link-remove';
        remove.textContent = 'Remove';
        remove.setAttribute('aria-label', 'Remove saved link ' + item.title);
        remove.addEventListener('click', function () {
          var currentList = getSavedLinks();
          var removedIndex = currentList.indexOf(item);
          if (getEditingSavedLink() === item) cancelSavedLinkEdit();
          setSavedLinks(currentList.filter(function (savedLink) { return savedLink !== item; }));
          persistSavedLinks();
          markGlobalSearchDirty();
          renderSavedLinks();
          if (isTabInitialized('tab-standards')) renderIpcLibrary();
          var statusEl = getSavedLinksStatusEl();
          if (!statusEl || !statusEl.classList.contains('is-error')) setSavedLinksStatus('Removed "' + item.title + '".');
          showToast('Removed "' + item.title + '" from My saved links.', function () {
            var restoredList = getSavedLinks().slice();
            restoredList.splice(Math.min(removedIndex, restoredList.length), 0, item);
            setSavedLinks(restoredList);
            persistSavedLinks();
            markGlobalSearchDirty();
            renderSavedLinks();
            if (isTabInitialized('tab-standards')) renderIpcLibrary();
            setSavedLinksStatus('Restored "' + item.title + '".');
          });
        });

        actions.appendChild(edit);
        actions.appendChild(remove);
        row.appendChild(content);
        row.appendChild(actions);
        list.appendChild(row);
      });

      setLastSavedLinksMatches(filteredLinks);
      document.getElementById('savedLinksEmpty').hidden = savedLinks.length > 0;
      document.getElementById('savedLinksNoMatches').hidden = filteredLinks.length > 0 || savedLinks.length === 0;
      document.getElementById('savedLinksCount').textContent = savedLinks.length ? '(' + savedLinks.length + ')' : '';
      document.getElementById('exportSavedLinks').disabled = savedLinks.length === 0;
      document.getElementById('exportSavedLinksCsv').disabled = filteredLinks.length === 0;
      document.getElementById('copySavedLinksMarkdown').disabled = filteredLinks.length === 0;
      markGlobalSearchDirty();
      if (getActiveTabId() === 'tab-search') renderGlobalSearch();
      if (getActiveTabId() === 'tab-links') syncUrlHash();
    }

    function addSavedLink(event) {
      event.preventDefault();
      var savedLinks = getSavedLinks();
      var editingSavedLink = getEditingSavedLink();
      var item = Utils.normalizeSavedLink({
        standard: document.getElementById('savedLinkStandard').value,
        collection: document.getElementById('savedLinkCollection').value,
        tags: document.getElementById('savedLinkTags').value,
        title: document.getElementById('savedLinkTitle').value,
        url: document.getElementById('savedLinkUrl').value,
        notes: document.getElementById('savedLinkNotes').value
      });
      if (!item) {
        setSavedLinksStatus('Enter a label and valid HTTP or HTTPS URL. Standard and collection names are limited to 60 characters; use at most 10 tags of 32 characters each.', true);
        return;
      }
      if (savedLinks.some(function (savedLink) {
        if (savedLink === editingSavedLink) return false;
        return savedLink.url === item.url && Utils.standardKey(savedLink.standard) === Utils.standardKey(item.standard);
      })) {
        setSavedLinksStatus('That URL is already saved for this standard.', true);
        return;
      }
      var wasEditing = Boolean(editingSavedLink);
      var nextList = savedLinks.slice();
      if (editingSavedLink) {
        var editedIndex = nextList.indexOf(editingSavedLink);
        if (editedIndex === -1) {
          cancelSavedLinkEdit();
          setSavedLinksStatus('This link is no longer in the library. Reload it before editing.', true);
          return;
        }
        item.id = editingSavedLink.id;
        item.savedAt = editingSavedLink.savedAt;
        nextList[editedIndex] = item;
        setEditingSavedLink(null);
      } else {
        nextList.unshift(item);
      }
      setSavedLinks(nextList);
      document.getElementById('savedLinksSearch').value = '';
      document.getElementById('savedLinksCollectionFilter').value = 'all';
      var persisted = persistSavedLinks();
      markGlobalSearchDirty();
      renderSavedLinks();
      if (isTabInitialized('tab-standards')) renderIpcLibrary();
      if (persisted) {
        if (wasEditing) {
          setSavedLinksStatus('Saved link updated.');
        } else if (item.standard) {
          setSavedLinksStatus('Link saved. ' + item.standard + ' is now clickable in the IPC standards tab.');
        } else {
          setSavedLinksStatus('Link saved in this browser. Export JSON to keep a OneDrive backup.');
        }
      }
      resetSavedLinkFormState();
      document.getElementById('savedLinkTitle').focus();
    }

    function exportSavedLinks() {
      var savedLinks = getSavedLinks();
      if (!savedLinks.length) return;
      try {
        var backup = {
          format: 'dla-milspec-saved-links',
          version: 1,
          exportedAt: new Date().toISOString(),
          links: savedLinks
        };
        Storage.downloadFile('standards-links.json', JSON.stringify(backup, null, 2), 'application/json');
        setSavedLinksStatus('JSON backup downloaded. Save standards-links.json in OneDrive to sync it between devices.');
      } catch (error) {
        setSavedLinksStatus('The JSON backup could not be created in this browser.', true);
      }
    }

    function importSavedLinks(event) {
      var file = event.target.files && event.target.files[0];
      if (!file) return;
      if (file.size > 12000000) {
        setSavedLinksStatus('Import failed: the selected backup exceeds the 12 MB limit.', true);
        event.target.value = '';
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () {
        setSavedLinksStatus('The selected JSON file could not be read.', true);
        event.target.value = '';
      };
      reader.onload = function () {
        var backup;
        try {
          backup = JSON.parse(reader.result);
        } catch (error) {
          setSavedLinksStatus('Import failed: the selected file is not valid JSON.', true);
          event.target.value = '';
          return;
        }
        if (!backup || backup.format !== 'dla-milspec-saved-links' || backup.version !== 1 || !Array.isArray(backup.links)) {
          setSavedLinksStatus('Import failed: this is not a supported standards-links backup.', true);
          event.target.value = '';
          return;
        }
        if (backup.links.length > Utils.MAX_SAVED_LINKS) {
          setSavedLinksStatus('Import failed: a backup cannot contain more than 5,000 saved links.', true);
          event.target.value = '';
          return;
        }
        var imported = backup.links.map(Utils.normalizeSavedLink);
        if (imported.some(function (link) { return !link; })) {
          setSavedLinksStatus('Import failed: the backup contains an invalid label, URL, collection, or tag. No links were changed.', true);
          event.target.value = '';
          return;
        }
        var savedLinks = getSavedLinks();
        var existingKeys = new Set(savedLinks.map(function (link) {
          return Utils.standardKey(link.standard) + '\n' + link.url;
        }));
        var additions = imported.filter(function (link) {
          var key = Utils.standardKey(link.standard) + '\n' + link.url;
          if (existingKeys.has(key)) return false;
          existingKeys.add(key);
          return true;
        });
        setSavedLinks(additions.concat(savedLinks));
        var persisted = persistSavedLinks();
        markGlobalSearchDirty();
        renderSavedLinks();
        if (isTabInitialized('tab-standards')) renderIpcLibrary();
        if (persisted) {
          setSavedLinksStatus('Imported ' + additions.length + ' link' + (additions.length === 1 ? '' : 's') +
            (additions.length < imported.length ? '; existing duplicates were skipped.' : '.'));
        }
        event.target.value = '';
      };
      reader.readAsText(file);
    }

    var DRAFT_STORAGE_MAP = {
      precap: 'dla_precap_draft_v1',
      fa: 'dla_fa_workbench_draft_v1',
      bomval: 'dla_bomval_draft_v1',
      mlcc: 'dla_mlcc_draft_v1',
      psda: 'dla_psda_draft_v1',
      radiation: 'dla_rad_tracker_draft_v1',
      upscreening: 'dla_upscreening_draft_v1',
      dpaMetal: 'dla_dpa_metal_snapshot_v1',
      thermal: 'dla_thermal_snapshot_v1',
      mslBake: 'dla_msl_bake_snapshot_v1'
    };

    function readOptionalStorageJson(key) {
      try {
        var raw = window.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        return null;
      }
    }

    function writeOptionalStorageJson(key, val) {
      if (val === undefined || val === null) return;
      try {
        window.localStorage.setItem(key, JSON.stringify(val));
      } catch (e) { /* quota ignore */ }
    }

    function buildWorkspacePayload() {
      var drafts = {};
      Object.keys(DRAFT_STORAGE_MAP).forEach(function (k) {
        var v = readOptionalStorageJson(DRAFT_STORAGE_MAP[k]);
        if (v !== null) drafts[k] = v;
      });
      var payload = {
        format: 'dla-milspec-workspace-backup',
        version: 1,
        exportedAt: new Date().toISOString(),
        quickBookmarks: getQuickBookmarks(),
        savedLinks: getSavedLinks(),
        favorites: Array.from(getFavorites()),
        theme: getCurrentThemePreference()
      };
      var pdnRails = readOptionalStorageJson('dla_pdn_board_rails_v1');
      if (pdnRails !== null) payload.pdnBoardRails = pdnRails;
      var vaultAdj = readOptionalStorageJson('dla_pdf_vault_adjudications_v1');
      if (vaultAdj !== null) payload.vaultAdjudications = vaultAdj;
      var ceQuiz = readOptionalStorageJson('dla_ce_quiz_v1');
      if (ceQuiz !== null) payload.ceQuizState = ceQuiz;
      var precap3d = readOptionalStorageJson('dla_precap_3d_v1');
      if (precap3d !== null) payload.precap3dState = precap3d;
      var obsNotes = readOptionalStorageJson('dla_part_obsolescence_notes_v1');
      if (obsNotes !== null) payload.obsolescenceNotes = obsNotes;
      var activeBom = readOptionalStorageJson('dla-milspec-active-bom-v1');
      if (activeBom !== null) payload.activeProjectBom = activeBom;
      if (Object.keys(drafts).length) payload.workbenchDrafts = drafts;
      return payload;
    }

    function applyWorkspaceImportData(rawPayload) {
      var validated = Utils.validateWorkspaceBackup(rawPayload);
      var quickBookmarks = getQuickBookmarks();

      var knownBookmarkUrls = new Set(quickBookmarks.map(function (b) { return b.url; }));
      var addedBookmarks = 0;
      var nextQuick = quickBookmarks.slice();
      validated.quickBookmarks.forEach(function (b) {
        if (!knownBookmarkUrls.has(b.url) && nextQuick.length < Utils.MAX_QUICK_BOOKMARKS) {
          knownBookmarkUrls.add(b.url);
          nextQuick.push(b);
          addedBookmarks++;
        }
      });
      persistQuickBookmarks(nextQuick);
      renderQuickBookmarks();

      var savedLinks = getSavedLinks();
      var existingLinkKeys = new Set(savedLinks.map(function (l) {
        return Utils.standardKey(l.standard) + '\n' + l.url;
      }));
      var newLinks = validated.savedLinks.filter(function (l) {
        var key = Utils.standardKey(l.standard) + '\n' + l.url;
        if (existingLinkKeys.has(key)) return false;
        existingLinkKeys.add(key);
        return true;
      });
      setSavedLinks(newLinks.concat(savedLinks));
      persistSavedLinks();

      var favorites = getFavorites();
      var addedFavs = 0;
      validated.favorites.forEach(function (favId) {
        if (!favorites.has(favId)) {
          favorites.add(favId);
          addedFavs++;
        }
      });
      saveFavorites();

      if (validated.theme) {
        applyTheme(validated.theme);
        try { window.localStorage.setItem(THEME_STORAGE_KEY, validated.theme); } catch (e) { /* ignore */ }
      }

      if (validated.pdnBoardRails !== null) writeOptionalStorageJson('dla_pdn_board_rails_v1', validated.pdnBoardRails);
      if (validated.vaultAdjudications !== null) writeOptionalStorageJson('dla_pdf_vault_adjudications_v1', validated.vaultAdjudications);
      if (validated.ceQuizState !== null) writeOptionalStorageJson('dla_ce_quiz_v1', validated.ceQuizState);
      if (validated.precap3dState !== null) writeOptionalStorageJson('dla_precap_3d_v1', validated.precap3dState);
      if (validated.obsolescenceNotes !== null) writeOptionalStorageJson('dla_part_obsolescence_notes_v1', validated.obsolescenceNotes);
      if (validated.activeProjectBom !== null) writeOptionalStorageJson('dla-milspec-active-bom-v1', validated.activeProjectBom);
      if (validated.workbenchDrafts && typeof validated.workbenchDrafts === 'object') {
        Object.keys(DRAFT_STORAGE_MAP).forEach(function (k) {
          if (validated.workbenchDrafts[k] !== undefined && validated.workbenchDrafts[k] !== null) {
            writeOptionalStorageJson(DRAFT_STORAGE_MAP[k], validated.workbenchDrafts[k]);
          }
        });
      }

      markGlobalSearchDirty();
      renderSavedLinks();
      if (isTabInitialized('tab-standards')) renderIpcLibrary();
      if (isTabInitialized('tab-dla')) renderDlaTable();
      if (isTabInitialized('tab-jedec')) renderJedecLibrary();
      Object.keys(DOMAIN_TAB_CONFIG).forEach(function (tabId) {
        if (isTabInitialized(tabId)) renderDomainReferences(tabId);
      });

      return 'Workspace restored: +' + addedBookmarks + ' quick link' + (addedBookmarks === 1 ? '' : 's') +
        ', +' + newLinks.length + ' saved link' + (newLinks.length === 1 ? '' : 's') +
        ', +' + addedFavs + ' favorite' + (addedFavs === 1 ? '' : 's') + '.';
    }

    function exportWorkspaceBackup() {
      try {
        var today = new Date().toISOString().slice(0, 10);
        Storage.downloadFile('milspec-finder-workspace-' + today + '.json', JSON.stringify(buildWorkspacePayload(), null, 2), 'application/json');
        setSavedLinksStatus('Full workspace backup exported (Quick links, My saved links, Favorites, and theme).');
        showToast('Workspace backup downloaded.');
      } catch (error) {
        setSavedLinksStatus('The workspace backup could not be created in this browser.', true);
      }
    }

    function importWorkspaceBackup(event) {
      var file = event.target.files && event.target.files[0];
      if (!file) return;
      if (file.size > 12000000) {
        setSavedLinksStatus('Workspace import failed: file exceeds the 12 MB limit.', true);
        event.target.value = '';
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () {
        setSavedLinksStatus('The selected workspace backup could not be read.', true);
        event.target.value = '';
      };
      reader.onload = function () {
        try {
          var summary = applyWorkspaceImportData(JSON.parse(reader.result));
          setSavedLinksStatus(summary);
          showToast(summary);
        } catch (error) {
          setSavedLinksStatus('Workspace import failed: ' + error.message, true);
        }
        event.target.value = '';
      };
      reader.readAsText(file);
    }

    function syncWorkspaceToLinkedFile() {
      Storage.WorkspaceFileSync.writeJson(buildWorkspacePayload()).then(function (fileName) {
        document.getElementById('workspaceSyncHint').textContent = 'Synced directly to "' + fileName + '". Click again anytime to overwrite with latest changes.';
        setSavedLinksStatus('Workspace synced to "' + fileName + '".');
        showToast('Synced workspace to ' + fileName);
      }).catch(function (error) {
        if (error && error.name === 'AbortError') return;
        setSavedLinksStatus('Direct file sync failed: ' + (error ? error.message : 'unavailable'), true);
      });
    }

    function loadWorkspaceFromLinkedFile() {
      Storage.WorkspaceFileSync.readJson().then(function (result) {
        var summary = applyWorkspaceImportData(result.data);
        document.getElementById('workspaceSyncHint').textContent = 'Linked to "' + result.name + '". ' + summary;
        setSavedLinksStatus('Loaded "' + result.name + '" — ' + summary);
        showToast('Loaded workspace from ' + result.name);
      }).catch(function (error) {
        if (error && error.name === 'AbortError') return;
        setSavedLinksStatus('Direct file load failed: ' + (error ? error.message : 'unavailable'), true);
      });
    }

    function exportSavedLinksCsv() {
      var lastSavedLinksMatches = getLastSavedLinksMatches();
      if (!lastSavedLinksMatches.length) return;
      var headers = ['Standard', 'Collection', 'Label', 'URL', 'Tags', 'Notes'];
      var rows = lastSavedLinksMatches.map(function (l) {
        return [l.standard || '', l.collection || '', l.title, l.url, (l.tags || []).join('; '), l.notes || ''];
      });
      Storage.downloadFile('my-saved-standards-links.csv', Utils.buildCsv(headers, rows), 'text/csv;charset=utf-8');
      showToast('Exported ' + lastSavedLinksMatches.length.toLocaleString() + ' saved links to CSV.');
    }

    function copySavedLinksMarkdown() {
      var lastSavedLinksMatches = getLastSavedLinksMatches();
      if (!lastSavedLinksMatches.length) return;
      var headers = ['Standard', 'Collection', 'Label', 'Tags', 'Link'];
      var rows = lastSavedLinksMatches.map(function (l) {
        return [l.standard || '—', l.collection || '', l.title, (l.tags || []).join(', '), l.url];
      });
      Storage.copyToClipboard(Utils.buildMarkdownTable(headers, rows)).then(function () {
        showToast('Copied Markdown table (' + lastSavedLinksMatches.length.toLocaleString() + ' saved links).');
      }).catch(function () { showToast('Could not copy Markdown table.'); });
    }

    return {
      setQuickBookmarkStatus: setQuickBookmarkStatus,
      resetQuickBookmarkForm: resetQuickBookmarkForm,
      startQuickBookmarkEdit: startQuickBookmarkEdit,
      cancelQuickBookmarkEdit: cancelQuickBookmarkEdit,
      renderQuickBookmarks: renderQuickBookmarks,
      loadQuickBookmarks: loadQuickBookmarks,
      addQuickBookmark: addQuickBookmark,
      exportQuickBookmarks: exportQuickBookmarks,
      importQuickBookmarks: importQuickBookmarks,
      setSavedLinksStatus: setSavedLinksStatus,
      resetSavedLinkFormState: resetSavedLinkFormState,
      openSavedLinkEditor: openSavedLinkEditor,
      loadSavedLinks: loadSavedLinks,
      persistSavedLinks: persistSavedLinks,
      startSavedLinkEdit: startSavedLinkEdit,
      cancelSavedLinkEdit: cancelSavedLinkEdit,
      renderSavedLinks: renderSavedLinks,
      addSavedLink: addSavedLink,
      exportSavedLinks: exportSavedLinks,
      importSavedLinks: importSavedLinks,
      buildWorkspacePayload: buildWorkspacePayload,
      applyWorkspaceImportData: applyWorkspaceImportData,
      exportWorkspaceBackup: exportWorkspaceBackup,
      importWorkspaceBackup: importWorkspaceBackup,
      syncWorkspaceToLinkedFile: syncWorkspaceToLinkedFile,
      loadWorkspaceFromLinkedFile: loadWorkspaceFromLinkedFile,
      exportSavedLinksCsv: exportSavedLinksCsv,
      copySavedLinksMarkdown: copySavedLinksMarkdown
    };
  }

  return {
    createSavedController: createSavedController
  };
}));
