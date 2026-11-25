(function () {
  'use strict';

  var PAGE_SIZE = 50;
  var IPC_STAGES = [
    {
      id: 'design',
      step: '01',
      title: 'Design & layout',
      intro: 'Define board structure, technology, and component footprints.',
      standards: [
        ['IPC-2221', 'Generic printed board design', 'Use as the broad starting point for electrical, mechanical, thermal, and layout design requirements.'],
        ['IPC-2222', 'Sectional design standard for rigid organic boards', 'Use for design requirements specific to rigid organic printed boards.'],
        ['IPC-2223', 'Sectional design standard for flexible and rigid-flex boards', 'Use when defining flex construction, bend areas, and rigid-flex design details.'],
        ['IPC-2225', 'Sectional design standard for organic multichip modules', 'Use for organic multichip module substrate design.'],
        ['IPC-2226', 'Sectional design standard for high-density interconnect boards', 'Use for HDI structures such as microvias, build-up layers, and fine-feature routing.'],
        ['IPC-2152', 'Current-carrying capacity in printed board design', 'Use to estimate conductor current capacity and temperature rise during board design.'],
        ['IPC-7351', 'Surface-mount land pattern requirements', 'Use to select or define component footprints for surface-mount assembly.'],
        ['IPC-2581', 'Intelligent design-to-manufacturing data exchange', 'Use to transfer PCB design and manufacturing information in a structured digital format.'],
        ['IPC-2615', 'Printed board dimensions and tolerances', 'Use to communicate board dimensions, tolerances, and drawing conventions.']
      ]
    },
    {
      id: 'fabrication',
      step: '02',
      title: 'Materials & board build',
      intro: 'Choose materials, fabrication requirements, and board finishes.',
      standards: [
        ['IPC-4101', 'Base materials for rigid and multilayer boards', 'Use to specify laminate and prepreg materials for rigid and multilayer constructions.'],
        ['IPC-4202', 'Flexible base dielectric materials', 'Use to specify dielectric films used in flexible printed circuitry.'],
        ['IPC-4203', 'Flexible metal-clad dielectric materials', 'Use when selecting metal-clad dielectric materials for flexible circuitry.'],
        ['IPC-6011', 'Generic printed board performance requirements', 'Use as the general performance framework; pair it with the relevant sectional specification.'],
        ['IPC-6012', 'Rigid printed board qualification and performance', 'Use to define qualification and performance requirements for rigid boards.'],
        ['IPC-6013', 'Flexible and rigid-flex printed board qualification', 'Use to define performance requirements for flexible and rigid-flex boards.'],
        ['IPC-6018', 'High-frequency printed board qualification', 'Use when qualifying printed boards intended for high-frequency applications.'],
        ['IPC-4552', 'Electroless nickel / immersion gold (ENIG)', 'Use to specify requirements for the ENIG surface finish.'],
        ['IPC-4553', 'Immersion silver surface finish', 'Use to specify requirements for immersion-silver-finished printed boards.'],
        ['IPC-4556', 'Electroless nickel / electroless palladium / immersion gold', 'Use to specify requirements for the ENEPIG surface finish.'],
        ['IPC-4562', 'Metal foils for printed wiring applications', 'Use to specify copper and other metal foils used in printed wiring boards.'],
        ['IPC-CC-830', 'Electrical insulating compounds for printed wiring assemblies', 'Use to qualify conformal coating materials and their performance.']
      ]
    },
    {
      id: 'assembly',
      step: '03',
      title: 'Assembly & soldering',
      intro: 'Set process requirements for soldered electronic assemblies.',
      standards: [
        ['J-STD-001', 'Requirements for soldered electrical and electronic assemblies', 'Use to set soldering process and acceptance requirements for electronic assemblies.'],
        ['J-STD-004', 'Requirements for soldering fluxes', 'Use to classify and specify soldering flux materials.'],
        ['J-STD-005', 'Requirements for soldering pastes', 'Use to specify solder paste material properties and classification.'],
        ['J-STD-006', 'Requirements for electronic-grade solder alloys', 'Use to specify solder alloy composition and related material requirements.'],
        ['J-STD-020', 'Moisture / reflow sensitivity classification for SMDs', 'Use to determine moisture sensitivity classification and handling floor-life controls.'],
        ['J-STD-033', 'Handling, packing, shipping, and use of moisture-sensitive devices', 'Use to define storage, dry-pack, exposure, and bake controls for moisture-sensitive components.'],
        ['IPC-7093', 'Bottom-termination component design and assembly', 'Use for process and implementation guidance for bottom-termination components such as QFNs.'],
        ['IPC-7095', 'Ball-grid array design and assembly', 'Use for BGA design, assembly process, inspection, and reliability considerations.'],
        ['IPC-7525', 'Stencil design guidelines', 'Use to design solder paste stencils and manage aperture choices.'],
        ['IPC-7530', 'Temperature profiling for mass soldering processes', 'Use to establish and evaluate thermal profiles for reflow and wave soldering.']
      ]
    },
    {
      id: 'inspection',
      step: '04',
      title: 'Inspection & acceptance',
      intro: 'Evaluate bare boards, completed assemblies, and cable harnesses.',
      standards: [
        ['IPC-A-600', 'Acceptability of printed boards', 'Use as a visual acceptance reference for bare printed boards; align the class with the procurement requirement.'],
        ['IPC-A-610', 'Acceptability of electronic assemblies', 'Use for visual acceptance criteria for assembled electronic products.'],
        ['IPC/WHMA-A-620', 'Cable and wire harness requirements and acceptance', 'Use to set workmanship and acceptance criteria for cable and wire-harness assemblies.'],
        ['IPC-A-630', 'Manufacture, inspection, and testing of electronic enclosures', 'Use for workmanship and acceptance of electronic enclosures.'],
        ['IPC-9252', 'Electrical testing of unpopulated printed boards', 'Use to define electrical test requirements for unpopulated boards.']
      ]
    },
    {
      id: 'test-repair',
      step: '05',
      title: 'Test, repair & handling',
      intro: 'Find test methods, reliability guidance, and repair references.',
      standards: [
        ['IPC-TM-650', 'Test methods manual', 'Use to locate standardized test methods for printed boards and related materials.'],
        ['IPC-9701', 'Performance testing of surface-mount solder attachments', 'Use for solder-attachment reliability testing and qualification planning.'],
        ['IPC-7711/7721', 'Rework, modification, and repair of electronic assemblies', 'Use for controlled procedures to rework, modify, or repair electronic assemblies and printed boards.'],
        ['IPC-1602', 'Printed board handling and storage', 'Use to manage handling, packaging, storage, and moisture-related risks for bare boards.']
      ]
    }
  ];
  var RELATED_STANDARDS = {
    'IPC-2221': ['IPC-2222', 'IPC-2223', 'IPC-2226', 'IPC-7351'],
    'IPC-2222': ['IPC-2221', 'IPC-6012'],
    'IPC-2223': ['IPC-2221', 'IPC-6013'],
    'IPC-2226': ['IPC-2221', 'IPC-6012'],
    'IPC-6011': ['IPC-6012', 'IPC-6013', 'IPC-6018'],
    'IPC-6012': ['IPC-6011', 'IPC-A-600', 'IPC-2222'],
    'IPC-6013': ['IPC-6011', 'IPC-A-600', 'IPC-2223'],
    'IPC-6018': ['IPC-6011', 'IPC-A-600'],
    'IPC-A-600': ['IPC-6011', 'IPC-6012', 'IPC-6013', 'IPC-6018'],
    'J-STD-001': ['IPC-A-610', 'J-STD-004', 'J-STD-005', 'J-STD-006'],
    'IPC-A-610': ['J-STD-001', 'IPC-7711/7721'],
    'IPC-7711/7721': ['IPC-A-610', 'J-STD-001'],
    'J-STD-020': ['J-STD-033'],
    'J-STD-033': ['J-STD-020'],
    'J-STD-020F': ['J-STD-033D'],
    'J-STD-033D': ['J-STD-020F']
  };
  var NASA_STANDARDS_CATALOG = Array.isArray(window.NASA_STANDARDS_CATALOG) ? window.NASA_STANDARDS_CATALOG : [];
  var NASA_STANDARDS_CATALOG_SNAPSHOT_DATE = window.NASA_STANDARDS_CATALOG_SNAPSHOT_DATE || '';
  var NASA_STANDARDS_CATALOG_SNAPSHOT = window.NASA_STANDARDS_CATALOG_SNAPSHOT || null;
  if (NASA_STANDARDS_CATALOG_SNAPSHOT) {
    var nasaUniqueNumbers = new Set(NASA_STANDARDS_CATALOG.map(function (standard) { return standard.number; }));
    if (nasaUniqueNumbers.size !== NASA_STANDARDS_CATALOG.length ||
      NASA_STANDARDS_CATALOG.length !== NASA_STANDARDS_CATALOG_SNAPSHOT.recordCount ||
      NASA_STANDARDS_CATALOG_SNAPSHOT.format !== 'nasa-all-standards-snapshot') {
      setCatalogUpdateStatus('The NASA snapshot is incomplete or inconsistent. The remaining catalog tabs remain available.', true);
    }
  }
  var NASA_STANDARD_REFERENCES = NASA_STANDARDS_CATALOG.map(function (standard) {
    var kind = standard.number.indexOf('NASA-HDBK-') === 0 ? 'NASA Handbook'
      : standard.number.indexOf('NASA-SPEC-') === 0 ? 'NASA Specification'
        : 'NASA Standard';
    var revision = [
      'Version ' + standard.version,
      standard.documentDate ? 'Document date ' + standard.documentDate : '',
      standard.changeNumber ? 'Change ' + standard.changeNumber +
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
      keywords: standard.number + ' ' + standard.version + ' ' + standard.title,
      url: standard.url
    };
  });
  var INDUSTRY_CATEGORIES = ['NASA Standards', 'NASA & space', 'Automotive', 'ESD & workmanship'];
  var INDUSTRY_REFERENCES = NASA_STANDARD_REFERENCES.concat([
    {
      number: 'NASA NEPP',
      title: 'Electronic Parts and Packaging Program',
      summary: 'NASA technical publications and guidance on EEE-part reliability, testing, failure mechanisms, and supply-chain quality.',
      publisher: 'NASA',
      kind: 'Technical reference program',
      category: 'NASA & space',
      revision: 'Publication collection · Check NEPP for current material',
      keywords: 'EEE electronic components reliability parts packaging radiation failure analysis',
      url: 'https://nepp.nasa.gov/'
    },
    {
      number: 'AEC-Q100',
      title: 'Failure Mechanism Based Stress Test Qualification for Integrated Circuits',
      summary: 'Automotive IC qualification reference organized around stress tests and failure mechanisms.',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Component qualification reference',
      category: 'Automotive',
      revision: 'Consult AEC for the current revision and document access',
      keywords: 'automotive semiconductor integrated circuit IC qualification stress testing',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'AEC-Q101',
      title: 'Stress Test Qualification for Discrete Semiconductors',
      summary: 'Automotive qualification reference for discrete semiconductor components.',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Component qualification reference',
      category: 'Automotive',
      revision: 'Consult AEC for the current revision and document access',
      keywords: 'automotive semiconductor discrete components qualification stress testing',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'AEC-Q200',
      title: 'Stress Test Qualification for Passive Components',
      summary: 'Automotive qualification reference for passive electronic components.',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Component qualification reference',
      category: 'Automotive',
      revision: 'Consult AEC for the current revision and document access',
      keywords: 'automotive passive capacitor resistor inductor qualification stress testing',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'IATF 16949:2016',
      title: 'Automotive Quality Management System Requirements',
      summary: 'Automotive-sector quality management system requirements used with applicable customer-specific requirements.',
      publisher: 'International Automotive Task Force (IATF)',
      kind: 'Quality management standard',
      category: 'Automotive',
      revision: '2016 edition · Check IATF for current rules and access',
      keywords: 'automotive quality QMS production service parts',
      url: 'https://www.iatfglobaloversight.org/iatf-169492016/'
    },
    {
      number: 'AIAG Core Tools',
      title: 'APQP, PPAP, FMEA, MSA, SPC, and CQI manuals',
      summary: 'Automotive quality planning, production approval, risk analysis, measurement, process control, and special-process references.',
      publisher: 'Automotive Industry Action Group (AIAG)',
      kind: 'Licensed manuals and guidance',
      category: 'Automotive',
      revision: 'Manual editions and access terms vary',
      keywords: 'automotive APQP PPAP FMEA MSA SPC CQI quality core tools',
      url: 'https://www.aiag.org/training-and-resources/manuals'
    },
    {
      number: 'ANSI/ESD S20.20-2021',
      title: 'ESD Control Program Standard',
      summary: 'Requirements and guidance for establishing, implementing, and maintaining an electrostatic discharge control program.',
      publisher: 'EOS/ESD Association, Inc. (ESDA)',
      kind: 'Industry standard',
      category: 'ESD & workmanship',
      revision: '2021 edition reference · Verify current edition and access at ESDA',
      keywords: 'electrostatic discharge ESD control program ANSI standard',
      url: 'https://www.esda.org/standards/'
    },
    {
      number: 'ESDA Standards & Technical Reports',
      title: 'ESD standards, technical reports, and adoption information',
      summary: 'Publisher index for ESD control, device testing, process assessment, and standards adoption information.',
      publisher: 'EOS/ESD Association, Inc. (ESDA)',
      kind: 'Standards catalog',
      category: 'ESD & workmanship',
      revision: 'Catalog; check ESDA for latest status',
      keywords: 'ESD HBM CDM system-level testing standards technical reports',
      url: 'https://www.esda.org/standards/'
    }
  ]);
  var JEDEC_SNAPSHOT_DATE = '2026-11-19';
  var JEDEC_QUICK_REFERENCES = [
    {
      family: 'JESD',
      number: 'JESD79-5D',
      title: 'DDR5 SDRAM',
      use: 'Reference for DDR5 SDRAM device and interface requirements.',
      url: 'https://www.jedec.org/standards-documents/docs/jesd79-5d'
    },
    {
      family: 'JESD',
      number: 'JESD238B.01',
      title: 'High Bandwidth Memory (HBM3) DRAM',
      use: 'Reference for HBM3 memory devices and their interface requirements.',
      url: 'https://www.jedec.org/standards-documents/docs/jesd238b01'
    },
    {
      family: 'JESD',
      number: 'JESD22-A110E.01',
      title: 'Highly accelerated temperature and humidity stress test (HAST)',
      use: 'Use for accelerated temperature-and-humidity stress testing in reliability evaluation.',
      url: 'https://www.jedec.org/standards-documents/docs/jesd-22-a110c'
    },
    {
      family: 'JESD',
      number: 'JESD22-A113J',
      title: 'Preconditioning of nonhermetic surface-mount devices',
      use: 'Use to precondition nonhermetic surface-mount devices before reliability testing.',
      url: 'https://www.jedec.org/node/8493'
    },
    {
      family: 'JESD',
      number: 'JESD22-A104F.01',
      title: 'Temperature cycling',
      use: 'Use to assess device robustness under repeated temperature transitions.',
      url: 'https://www.jedec.org/standards-documents/docs/jesd-22-a104e'
    },
    {
      family: 'JESD',
      number: 'JESD22-A108G',
      title: 'Temperature, bias, and operating life',
      use: 'Use for life testing under specified temperature and electrical bias conditions.',
      url: 'https://www.jedec.org/standards-documents/docs/jesd-22-a108c'
    },
    {
      family: 'J-STD',
      number: 'J-STD-033D',
      title: 'Handling, packing, shipping, and use of moisture/reflow-sensitive devices',
      use: 'Use to control storage, floor life, dry packing, and handling of moisture-sensitive devices.',
      url: 'https://www.jedec.org/standards-documents/docs/j-std-033c'
    },
    {
      family: 'J-STD',
      number: 'J-STD-020F',
      title: 'Moisture/reflow sensitivity classification for nonhermetic surface-mount devices',
      use: 'Use to classify moisture/reflow sensitivity and inform component handling controls.',
      url: 'https://www.jedec.org/standards-documents/docs/j-std-020e'
    },
    {
      family: 'JS',
      number: 'JS-002-2025',
      title: 'Charged device model (CDM) electrostatic discharge sensitivity test',
      use: 'Use for device-level CDM ESD sensitivity testing.',
      url: 'https://www.jedec.org/standards-documents/docs/js002-2014'
    },
    {
      family: 'MO',
      number: 'MO-153I',
      title: 'Plastic dual small-outline, rectangular family package',
      use: 'Use as the registered package outline reference for this small-outline package family.',
      url: 'https://www.jedec.org/standards-documents/docs/mo-153-f'
    }
  ];
  var JEDEC_CATALOG = Array.isArray(window.JEDEC_CATALOG) ? window.JEDEC_CATALOG : [];
  var JEDEC_DOCUMENTS = buildJedecDocuments(JEDEC_CATALOG);
  var JEDEC_FAMILIES = Array.isArray(window.JEDEC_FAMILIES) ? window.JEDEC_FAMILIES : [];
  var JEDEC_FAMILY_LABELS = buildJedecFamilyLabels(JEDEC_FAMILIES);
  var JEDEC_PAGE_SIZE = 50;
  var documents = Array.isArray(window.DLA_CATALOG) ? window.DLA_CATALOG : [];
  var CATALOG_OVERRIDES_STORAGE_KEY = 'dla-milspec-catalog-overrides-v1';
  var DEFAULT_DLA_SNAPSHOT_DATE = document.getElementById('dlaSnapshotNote').getAttribute('data-snapshot-date');
  var DEFAULT_JEDEC_SNAPSHOT_DATE = document.getElementById('jedecSnapshotNote').getAttribute('data-snapshot-date');
  var DLA_SNAPSHOT_DATE = DEFAULT_DLA_SNAPSHOT_DATE;
  JEDEC_SNAPSHOT_DATE = DEFAULT_JEDEC_SNAPSHOT_DATE || JEDEC_SNAPSHOT_DATE;
  var catalogOverrides = {};
  var catalogUpdateCandidate = null;
  var favorites = new Set();
  var showFavorites = false;
  var visibleLimit = PAGE_SIZE;
  var visibleJedecLimit = JEDEC_PAGE_SIZE;
  var activeIpcStage = IPC_STAGES[0].id;
  var jedecSearchInput = document.getElementById('jedecSearchInput');
  var jedecTypeFilter = document.getElementById('jedecTypeFilter');
  var jedecLoadMore = document.getElementById('jedecLoadMore');
  var primaryTabs = Array.prototype.slice.call(document.querySelectorAll('.primary-tab'));
  var searchInput = document.getElementById('searchInput');
  var typeFilter = document.getElementById('typeFilter');
  var fscFilter = document.getElementById('fscFilter');
  var sortFilter = document.getElementById('sortFilter');
  var resultsBody = document.getElementById('resultsBody');
  var resultCount = document.getElementById('resultCount');
  var shownCount = document.getElementById('shownCount');
  var statusMessage = document.getElementById('statusMessage');
  var loadMore = document.getElementById('loadMore');
  var emptyState = document.getElementById('emptyState');
  var savedLinks = [];
  var editingSavedLink = null;
  var savedLinksStatus = document.getElementById('savedLinksStatus');
  var savedLinksStorageKey = 'dla-milspec-saved-links-v1';
  var quickBookmarks = [];
  var editingQuickBookmark = null;
  var draggedQuickBookmark = null;
  var quickBookmarksStorageKey = 'dla-milspec-quick-bookmarks-v1';
  var globalSearchInput = document.getElementById('globalSearchInput');
  var globalSourceFilter = document.getElementById('globalSourceFilter');
  var industrySearchInput = document.getElementById('industrySearchInput');
  var industryCategoryFilter = document.getElementById('industryCategoryFilter');
  var globalSearchIndex = [];
  var globalVisibleLimit = PAGE_SIZE;

  function buildJedecDocuments(catalog) {
    return catalog.map(function (record) {
      var quickReference = JEDEC_QUICK_REFERENCES.find(function (item) {
        return item.number === record.number;
      });
      var merged = Object.assign({}, record);
      if (quickReference) {
        merged.use = quickReference.use;
        merged.url = quickReference.url;
        merged.direct = true;
      }
      return merged;
    }).concat(JEDEC_QUICK_REFERENCES.filter(function (item) {
      return !catalog.some(function (record) { return record.number === item.number; });
    }));
  }

  function buildJedecFamilyLabels(families) {
    return families.reduce(function (labels, family) {
      labels[family.id] = family.label;
      return labels;
    }, {});
  }

  function displayDate(value) {
    return value || '—';
  }

  function makeCell(text, className) {
    var cell = document.createElement('td');
    if (className) cell.className = className;
    cell.textContent = text || '—';
    return cell;
  }

  function makeSvg(pathData) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', pathData);
    svg.appendChild(path);
    return svg;
  }

  function documentId(doc) {
    return doc.code + ':' + doc.number;
  }

  function loadFavorites() {
    try {
      var stored = window.localStorage.getItem('dla-milspec-favorites');
      if (stored) {
        var parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          parsed.forEach(function (item) { favorites.add(item); });
        }
      }
    } catch (error) {
      statusMessage.textContent = 'Browser storage is unavailable; favorites will be kept only until this page is closed.';
    }
    updateFavoriteCount();
  }

  function saveFavorites() {
    try {
      window.localStorage.setItem('dla-milspec-favorites', JSON.stringify(Array.from(favorites)));
    } catch (error) {
      statusMessage.textContent = 'Browser storage is unavailable; favorites will be kept only until this page is closed.';
    }
    updateFavoriteCount();
  }

  function setSavedLinksStatus(message, isError) {
    savedLinksStatus.textContent = message;
    savedLinksStatus.classList.toggle('is-error', Boolean(isError));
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
      return list.findIndex(function (item) { return item.toLocaleLowerCase() === tag.toLocaleLowerCase(); }) === index;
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

  function isWebUrl(value) {
    try {
      var url = new URL(value);
      return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password;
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

  function setQuickBookmarkStatus(message, isError) {
    var status = document.getElementById('quickBookmarksStatus');
    status.textContent = message;
    status.classList.toggle('is-error', Boolean(isError));
  }

  function persistQuickBookmarks(nextBookmarks) {
    try {
      window.localStorage.setItem(quickBookmarksStorageKey, JSON.stringify(nextBookmarks));
      quickBookmarks = nextBookmarks;
      return true;
    } catch (error) {
      setQuickBookmarkStatus('Bookmarks could not be saved in this browser. Your current list was not changed.', true);
      return false;
    }
  }

  function resetQuickBookmarkForm() {
    editingQuickBookmark = null;
    document.getElementById('quickBookmarkForm').reset();
    document.getElementById('quickBookmarkSubmit').textContent = 'Save bookmark';
    document.getElementById('cancelQuickBookmarkEdit').hidden = true;
  }

  function startQuickBookmarkEdit(bookmark) {
    editingQuickBookmark = bookmark;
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

  function moveQuickBookmark(bookmark, offset) {
    var currentIndex = quickBookmarks.indexOf(bookmark);
    var nextIndex = currentIndex + offset;
    if (currentIndex === -1 || nextIndex < 0 || nextIndex >= quickBookmarks.length) return;
    var nextBookmarks = quickBookmarks.slice();
    nextBookmarks.splice(currentIndex, 1);
    nextBookmarks.splice(nextIndex, 0, bookmark);
    if (persistQuickBookmarks(nextBookmarks)) {
      renderQuickBookmarks();
      setQuickBookmarkStatus('Bookmark order updated.');
    }
  }

  function reorderQuickBookmark(dragged, target) {
    var draggedIndex = quickBookmarks.indexOf(dragged);
    var targetIndex = quickBookmarks.indexOf(target);
    if (draggedIndex === -1 || targetIndex === -1 || draggedIndex === targetIndex) return;
    var nextBookmarks = quickBookmarks.slice();
    nextBookmarks.splice(draggedIndex, 1);
    targetIndex = nextBookmarks.indexOf(target);
    nextBookmarks.splice(targetIndex, 0, dragged);
    if (persistQuickBookmarks(nextBookmarks)) {
      renderQuickBookmarks();
      setQuickBookmarkStatus('Bookmark order updated.');
    }
  }

  function renderQuickBookmarks() {
    var list = document.getElementById('quickBookmarkList');
    list.replaceChildren();
    quickBookmarks.forEach(function (bookmark) {
      var item = document.createElement('li');
      item.className = 'quick-bookmark-item';
      item.draggable = true;
      item.addEventListener('dragstart', function (event) {
        draggedQuickBookmark = bookmark;
        item.classList.add('is-dragging');
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', bookmark.url);
      });
      item.addEventListener('dragend', function () {
        draggedQuickBookmark = null;
        item.classList.remove('is-dragging');
        Array.prototype.forEach.call(list.children, function (child) { child.classList.remove('is-drop-target'); });
      });
      item.addEventListener('dragover', function (event) {
        if (!draggedQuickBookmark || draggedQuickBookmark === bookmark) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        item.classList.add('is-drop-target');
      });
      item.addEventListener('dragleave', function () {
        item.classList.remove('is-drop-target');
      });
      item.addEventListener('drop', function (event) {
        event.preventDefault();
        item.classList.remove('is-drop-target');
        if (draggedQuickBookmark && draggedQuickBookmark !== bookmark) {
          reorderQuickBookmark(draggedQuickBookmark, bookmark);
        }
        draggedQuickBookmark = null;
      });
      var link = document.createElement('a');
      link.href = bookmark.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = bookmark.name;
      link.title = bookmark.url;
      var actions = document.createElement('div');
      actions.className = 'quick-bookmark-actions';
      var moveUp = document.createElement('button');
      moveUp.type = 'button';
      moveUp.className = 'quick-bookmark-action';
      moveUp.textContent = '↑';
      moveUp.disabled = quickBookmarks.indexOf(bookmark) === 0;
      moveUp.setAttribute('aria-label', 'Move ' + bookmark.name + ' up');
      moveUp.addEventListener('click', function () { moveQuickBookmark(bookmark, -1); });
      var moveDown = document.createElement('button');
      moveDown.type = 'button';
      moveDown.className = 'quick-bookmark-action';
      moveDown.textContent = '↓';
      moveDown.disabled = quickBookmarks.indexOf(bookmark) === quickBookmarks.length - 1;
      moveDown.setAttribute('aria-label', 'Move ' + bookmark.name + ' down');
      moveDown.addEventListener('click', function () { moveQuickBookmark(bookmark, 1); });
      var edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'quick-bookmark-action';
      edit.textContent = '✎';
      edit.setAttribute('aria-label', 'Edit bookmark ' + bookmark.name);
      edit.addEventListener('click', function () { startQuickBookmarkEdit(bookmark); });
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'quick-bookmark-remove';
      remove.textContent = '×';
      remove.setAttribute('aria-label', 'Remove bookmark ' + bookmark.name);
      remove.addEventListener('click', function () {
        if (!window.confirm('Remove "' + bookmark.name + '" from Quick links? This only removes the saved shortcut from this browser.')) return;
        if (editingQuickBookmark === bookmark) resetQuickBookmarkForm();
        var nextBookmarks = quickBookmarks.filter(function (entry) { return entry !== bookmark; });
        if (persistQuickBookmarks(nextBookmarks)) {
          renderQuickBookmarks();
          setQuickBookmarkStatus('Bookmark removed.');
        }
      });
      actions.appendChild(moveUp);
      actions.appendChild(moveDown);
      actions.appendChild(edit);
      item.appendChild(link);
      actions.appendChild(remove);
      item.appendChild(actions);
      list.appendChild(item);
    });
    document.getElementById('quickBookmarkEmpty').hidden = quickBookmarks.length > 0;
    document.getElementById('exportQuickBookmarks').disabled = quickBookmarks.length === 0;
  }

  function loadQuickBookmarks() {
    try {
      var stored = window.localStorage.getItem(quickBookmarksStorageKey);
      if (stored) {
        var parsed = JSON.parse(stored);
        if (!Array.isArray(parsed)) throw new Error('Saved bookmarks are not a list.');
        var normalized = parsed.map(normalizeQuickBookmark);
        var valid = normalized.filter(function (bookmark) { return Boolean(bookmark); });
        var seenUrls = new Set();
        quickBookmarks = valid.filter(function (bookmark) {
          if (seenUrls.has(bookmark.url)) return false;
          seenUrls.add(bookmark.url);
          return true;
        }).slice(0, 20);
        if (quickBookmarks.length !== parsed.length) {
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
    var bookmark = normalizeQuickBookmark({
      name: document.getElementById('quickBookmarkName').value,
      url: document.getElementById('quickBookmarkUrl').value
    });
    if (!bookmark) {
      setQuickBookmarkStatus('Enter a site name and valid website address, such as www.example.com.', true);
      return;
    }
    if (!editingQuickBookmark && quickBookmarks.length >= 20) {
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
        bookmarks: quickBookmarks
      };
      var blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      var downloadUrl = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = downloadUrl;
      link.download = 'quick-links.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(function () { URL.revokeObjectURL(downloadUrl); }, 1000);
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
      if (backup.bookmarks.length > 20) {
        setQuickBookmarkStatus('Import failed: a backup cannot contain more than 20 bookmarks.', true);
        event.target.value = '';
        return;
      }
      var imported = backup.bookmarks.map(normalizeQuickBookmark);
      if (imported.some(function (bookmark) { return !bookmark; })) {
        setQuickBookmarkStatus('Import failed: the backup contains an invalid name or website address. No links were changed.', true);
        event.target.value = '';
        return;
      }
      var knownUrls = new Set(quickBookmarks.map(function (bookmark) { return bookmark.url; }));
      var additions = imported.filter(function (bookmark) {
        if (knownUrls.has(bookmark.url)) return false;
        knownUrls.add(bookmark.url);
        return true;
      });
      if (quickBookmarks.length + additions.length > 20) {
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

  function standardKey(value) {
    return String(value || '').trim().toLocaleUpperCase().replace(/\s+/g, '');
  }

  function setCatalogUpdateStatus(message, isError) {
    var status = document.getElementById('catalogUpdateStatus');
    status.textContent = message;
    status.classList.toggle('is-error', Boolean(isError));
  }

  function isCatalogUrl(value, source) {
    try {
      var url = new URL(value);
      var hostname = url.hostname.toLocaleLowerCase();
      var trustedHost = source === 'DLA'
        ? hostname === 'weaponssupportapps.dla.mil'
        : hostname === 'jedec.org' || hostname.slice(-10) === '.jedec.org';
      return url.protocol === 'https:' && trustedHost && !url.username && !url.password;
    } catch (error) {
      return false;
    }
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

  function validateCatalogSnapshot(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      payload.format !== 'dla-milspec-catalog-snapshot' || payload.version !== 1 ||
      (payload.source !== 'DLA' && payload.source !== 'JEDEC')) {
      throw new Error('Unsupported snapshot format or source.');
    }
    var snapshotDate = typeof payload.snapshotDate === 'string'
      ? new Date(payload.snapshotDate + 'T00:00:00Z')
      : new Date(NaN);
    if (typeof payload.snapshotDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(payload.snapshotDate) ||
      isNaN(snapshotDate.getTime()) ||
      snapshotDate.toISOString().slice(0, 10) !== payload.snapshotDate) {
      throw new Error('The snapshot date must use YYYY-MM-DD.');
    }
    if (!Array.isArray(payload.records) || payload.records.length < 1 || payload.records.length > 50000) {
      throw new Error('A snapshot must contain between 1 and 50,000 records.');
    }
    var records = payload.records.map(function (record) {
      return payload.source === 'DLA'
        ? normalizeDlaCatalogRecord(record)
        : normalizeJedecCatalogRecord(record);
    });
    var invalidIndex = records.findIndex(function (record) { return !record; });
    if (invalidIndex !== -1) {
      throw new Error('Record ' + (invalidIndex + 1) + ' has missing, oversized, or unsupported fields.');
    }
    var families = [];
    if (payload.source === 'JEDEC') {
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
      format: 'dla-milspec-catalog-snapshot',
      version: 1,
      source: payload.source,
      snapshotDate: payload.snapshotDate,
      records: records,
      families: families
    };
  }

  function getCurrentCatalogSnapshot(source) {
    return {
      format: 'dla-milspec-catalog-snapshot',
      version: 1,
      source: source,
      snapshotDate: source === 'DLA' ? DLA_SNAPSHOT_DATE : JEDEC_SNAPSHOT_DATE,
      records: source === 'DLA' ? documents : JEDEC_CATALOG,
      families: source === 'JEDEC' ? JEDEC_FAMILIES : []
    };
  }

  function compareCatalogRecords(source, incoming) {
    var currentRecords = source === 'DLA' ? documents : JEDEC_CATALOG;
    var normalize = source === 'DLA' ? normalizeDlaCatalogRecord : normalizeJedecCatalogRecord;
    function key(record) {
      return source === 'DLA' ? record.code + ':' + record.number : record.number;
    }
    function signature(record) {
      var normalized = normalize(record);
      return JSON.stringify(normalized || record);
    }
    var existing = new Map();
    var next = new Map();
    currentRecords.forEach(function (record) { existing.set(key(record), signature(record)); });
    incoming.forEach(function (record) { next.set(key(record), signature(record)); });
    var added = 0;
    var changed = 0;
    next.forEach(function (record, id) {
      if (!existing.has(id)) added++;
      else if (existing.get(id) !== record) changed++;
    });
    var removed = 0;
    existing.forEach(function (record, id) {
      if (!next.has(id)) removed++;
    });
    return { added: added, changed: changed, removed: removed };
  }

  function formatSnapshotDate(value) {
    var date = new Date(value + 'T00:00:00Z');
    return date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC'
    });
  }

  function updateSnapshotDate(source, value) {
    var note = document.getElementById(source === 'DLA' ? 'dlaSnapshotNote' : 'jedecSnapshotNote');
    note.setAttribute('data-snapshot-date', value);
    if (source === 'DLA') {
      DLA_SNAPSHOT_DATE = value;
      document.getElementById('dlaSnapshotLabel').textContent =
        'DLA Weapons Support catalog snapshot: ' + formatSnapshotDate(value) + '.';
    } else {
      JEDEC_SNAPSHOT_DATE = value;
      document.getElementById('jedecSnapshotLabel').textContent =
        'JEDEC catalog snapshot: ' + formatSnapshotDate(value) + '.';
    }
  }

  function renderAfterCatalogUpdate() {
    visibleLimit = PAGE_SIZE;
    visibleJedecLimit = JEDEC_PAGE_SIZE;
    globalVisibleLimit = PAGE_SIZE;
    populateTypeFilter();
    populateFscFilter();
    document.getElementById('searchHelp').textContent =
      'Search all ' + documents.length.toLocaleString() + ' indexed documents by number, description, FSC, revision, or file name.';
    render();
    populateJedecFamilyFilters();
    renderJedecLibrary();
    renderGlobalSearchFreshness();
    rebuildGlobalSearchIndex();
  }

  function setCatalogSnapshotInMemory(snapshot) {
    if (snapshot.source === 'DLA') {
      documents = snapshot.records;
    } else {
      JEDEC_CATALOG = snapshot.records;
      JEDEC_DOCUMENTS = buildJedecDocuments(JEDEC_CATALOG);
      JEDEC_FAMILIES = snapshot.families;
      JEDEC_FAMILY_LABELS = buildJedecFamilyLabels(JEDEC_FAMILIES);
    }
    updateSnapshotDate(snapshot.source, snapshot.snapshotDate);
  }

  function loadCatalogOverrides() {
    var stored;
    try {
      var raw = window.localStorage.getItem(CATALOG_OVERRIDES_STORAGE_KEY);
      if (!raw) return;
      stored = JSON.parse(raw);
    } catch (error) {
      setCatalogUpdateStatus('A saved catalog update could not be read. The built-in catalogs remain active.', true);
      return;
    }
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
      setCatalogUpdateStatus('Saved catalog updates are invalid. The built-in catalogs remain active.', true);
      return;
    }
    ['DLA', 'JEDEC'].forEach(function (source) {
      if (!stored[source]) return;
      try {
        var snapshot = validateCatalogSnapshot(stored[source]);
        if (snapshot.source !== source) throw new Error('The saved snapshot source does not match.');
        catalogOverrides[source] = snapshot;
        setCatalogSnapshotInMemory(snapshot);
      } catch (error) {
        setCatalogUpdateStatus('A saved ' + source + ' update is invalid; its built-in catalog remains active.', true);
      }
    });
  }

  function previewCatalogUpdate(event) {
    event.preventDefault();
    var file = document.getElementById('catalogUpdateFile').files[0];
    var applyButton = document.getElementById('applyCatalogUpdate');
    catalogUpdateCandidate = null;
    applyButton.hidden = true;
    if (!file) {
      setCatalogUpdateStatus('Choose a catalog snapshot JSON file first.', true);
      return;
    }
    if (file.size > 12000000) {
      setCatalogUpdateStatus('The selected snapshot exceeds the 12 MB import limit.', true);
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () {
      setCatalogUpdateStatus('The selected catalog snapshot could not be read.', true);
    };
    reader.onload = function () {
      try {
        var snapshot = validateCatalogSnapshot(JSON.parse(reader.result));
        var differences = compareCatalogRecords(snapshot.source, snapshot.records);
        catalogUpdateCandidate = snapshot;
        applyButton.hidden = false;
        setCatalogUpdateStatus(
          snapshot.source + ' snapshot dated ' + formatSnapshotDate(snapshot.snapshotDate) +
          ': ' + snapshot.records.length.toLocaleString() + ' record' + (snapshot.records.length === 1 ? '' : 's') + '; ' +
          differences.added.toLocaleString() + ' added, ' +
          differences.changed.toLocaleString() + ' changed, ' +
          differences.removed.toLocaleString() + ' removed. Applying replaces this source\'s local catalog.',
          false
        );
      } catch (error) {
        setCatalogUpdateStatus('Import preview failed: ' + error.message, true);
      }
    };
    reader.readAsText(file);
  }

  function applyCatalogUpdate() {
    if (!catalogUpdateCandidate) {
      setCatalogUpdateStatus('Review a valid snapshot before applying it.', true);
      return;
    }
    var nextOverrides = Object.assign({}, catalogOverrides);
    nextOverrides[catalogUpdateCandidate.source] = catalogUpdateCandidate;
    try {
      window.localStorage.setItem(CATALOG_OVERRIDES_STORAGE_KEY, JSON.stringify(nextOverrides));
    } catch (error) {
      setCatalogUpdateStatus('The update could not be saved in browser storage. The active catalog was not changed; export the snapshot and free browser storage before retrying.', true);
      return;
    }
    catalogOverrides = nextOverrides;
    setCatalogSnapshotInMemory(catalogUpdateCandidate);
    renderAfterCatalogUpdate();
    setCatalogUpdateStatus(catalogUpdateCandidate.source + ' snapshot applied and saved in this browser.', false);
    catalogUpdateCandidate = null;
    document.getElementById('catalogUpdateForm').reset();
    document.getElementById('applyCatalogUpdate').hidden = true;
  }

  function downloadCatalogSnapshot(source) {
    try {
      var snapshot = getCurrentCatalogSnapshot(source);
      var blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      var downloadUrl = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = downloadUrl;
      link.download = source.toLocaleLowerCase() + '-catalog-snapshot-' + snapshot.snapshotDate + '.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(function () { URL.revokeObjectURL(downloadUrl); }, 1000);
      setCatalogUpdateStatus(source + ' snapshot exported. Keep the JSON as a backup or use it as the starting point for a verified update.', false);
    } catch (error) {
      setCatalogUpdateStatus('The ' + source + ' snapshot could not be exported in this browser.', true);
    }
  }

  function downloadNasaCatalogSnapshot() {
    try {
      var snapshot = Object.assign({}, NASA_STANDARDS_CATALOG_SNAPSHOT, {
        snapshotDate: NASA_STANDARDS_CATALOG_SNAPSHOT_DATE,
        recordCount: NASA_STANDARDS_CATALOG.length,
        records: NASA_STANDARDS_CATALOG
      });
      var blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      var downloadUrl = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = downloadUrl;
      link.download = 'nasa-all-standards-snapshot-' + NASA_STANDARDS_CATALOG_SNAPSHOT_DATE + '.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(function () { URL.revokeObjectURL(downloadUrl); }, 1000);
      setCatalogUpdateStatus('NASA snapshot exported with ' + NASA_STANDARDS_CATALOG.length +
        ' entries and official source metadata.', false);
    } catch (error) {
      setCatalogUpdateStatus('The NASA snapshot could not be exported in this browser.', true);
    }
  }

  function restoreBuiltinCatalogs() {
    if (!window.confirm('Restore both shipped catalog snapshots? This removes local catalog updates but keeps your saved links.')) return;
    try {
      window.localStorage.removeItem(CATALOG_OVERRIDES_STORAGE_KEY);
    } catch (error) {
      setCatalogUpdateStatus('Saved catalog overrides could not be removed from browser storage.', true);
      return;
    }
    catalogOverrides = {};
    documents = Array.isArray(window.DLA_CATALOG) ? window.DLA_CATALOG : [];
    JEDEC_CATALOG = Array.isArray(window.JEDEC_CATALOG) ? window.JEDEC_CATALOG : [];
    JEDEC_DOCUMENTS = buildJedecDocuments(JEDEC_CATALOG);
    JEDEC_FAMILIES = Array.isArray(window.JEDEC_FAMILIES) ? window.JEDEC_FAMILIES : [];
    JEDEC_FAMILY_LABELS = buildJedecFamilyLabels(JEDEC_FAMILIES);
    updateSnapshotDate('DLA', DEFAULT_DLA_SNAPSHOT_DATE);
    updateSnapshotDate('JEDEC', DEFAULT_JEDEC_SNAPSHOT_DATE);
    renderAfterCatalogUpdate();
    setCatalogUpdateStatus('Built-in DLA and JEDEC catalogs restored. Saved links were kept.', false);
  }

  function findSavedStandardLink(number) {
    var key = standardKey(number);
    return savedLinks.find(function (link) {
      var linkedNumber = standardKey(link.standard);
      if (linkedNumber === key) return true;
      if (linkedNumber) return false;
      return standardKey(link.title) === key;
    });
  }

  function activatePrimaryTab(tabId, focusTab) {
    primaryTabs.forEach(function (tab) {
      var selected = tab.id === tabId;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
      if (selected && focusTab) tab.focus();
    });
  }

  function activateIpcStage(stageId, focusTab) {
    activeIpcStage = stageId;
    var tabs = document.querySelectorAll('.ipc-stage-tab');
    Array.prototype.forEach.call(tabs, function (tab) {
      var selected = tab.getAttribute('aria-controls') === 'ipc-panel-' + stageId;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
      if (selected && focusTab) tab.focus();
    });
  }

  function appendRelatedStandards(container, relatedNumbers) {
    if (!relatedNumbers || !relatedNumbers.length) return;
    var related = document.createElement('div');
    related.className = 'related-standards';
    var label = document.createElement('span');
    label.textContent = 'Often used with';
    related.appendChild(label);
    relatedNumbers.forEach(function (number) {
      var link = document.createElement('button');
      link.type = 'button';
      link.className = 'related-standard-link';
      link.textContent = number;
      link.addEventListener('click', function () { openUnifiedSearch(number); });
      related.appendChild(link);
    });
    container.appendChild(related);
  }

  function renderIpcLibrary() {
    var tabs = document.getElementById('ipcStageTabs');
    var panels = document.getElementById('ipcStagePanels');
    tabs.replaceChildren();
    panels.replaceChildren();

    IPC_STAGES.forEach(function (stage) {
      var tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'ipc-stage-tab';
      tab.id = 'ipc-tab-' + stage.id;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', 'ipc-panel-' + stage.id);
      tab.textContent = stage.step + '  ' + stage.title;
      tab.addEventListener('click', function () { activateIpcStage(stage.id, false); });
      tab.addEventListener('keydown', function (event) {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        var currentIndex = IPC_STAGES.findIndex(function (item) { return item.id === stage.id; });
        var offset = event.key === 'ArrowRight' ? 1 : -1;
        var next = IPC_STAGES[(currentIndex + offset + IPC_STAGES.length) % IPC_STAGES.length];
        activateIpcStage(next.id, true);
      });
      tabs.appendChild(tab);

      var panel = document.createElement('section');
      panel.id = 'ipc-panel-' + stage.id;
      panel.className = 'ipc-stage-panel';
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', tab.id);
      var heading = document.createElement('div');
      heading.className = 'ipc-stage-summary';
      var stageLabel = document.createElement('span');
      stageLabel.textContent = 'LIFECYCLE STEP ' + stage.step;
      var title = document.createElement('h3');
      title.textContent = stage.title;
      var intro = document.createElement('p');
      intro.textContent = stage.intro;
      heading.appendChild(stageLabel);
      heading.appendChild(title);
      heading.appendChild(intro);
      panel.appendChild(heading);

      var list = document.createElement('div');
      list.className = 'ipc-standard-grid';
      stage.standards.forEach(function (details) {
        var standard = { number: details[0], description: details[1], use: details[2] };
        var savedLink = findSavedStandardLink(standard.number);
        var card = document.createElement(savedLink ? 'a' : 'button');
        card.className = 'ipc-standard';
        card.setAttribute('data-standard', standard.number);
        if (savedLink) {
          card.href = savedLink.url;
          card.target = '_blank';
          card.rel = 'noopener noreferrer';
          card.title = 'Open saved direct link for ' + standard.number;
        } else {
          card.type = 'button';
          card.title = 'Add a direct link for ' + standard.number;
          card.addEventListener('click', function () { openSavedLinkEditor(standard); });
        }
        var number = document.createElement('strong');
        number.textContent = standard.number;
        var description = document.createElement('span');
        description.textContent = standard.description;
        var utility = document.createElement('p');
        utility.className = 'ipc-standard-use';
        utility.textContent = standard.use;
        var action = document.createElement('small');
        action.textContent = savedLink ? 'Open saved link ↗' : 'Add direct link +';
        card.appendChild(number);
        card.appendChild(description);
        card.appendChild(utility);
        card.appendChild(action);
        var entry = document.createElement('article');
        entry.className = 'ipc-standard-entry';
        entry.appendChild(card);
        appendRelatedStandards(entry, RELATED_STANDARDS[standard.number]);
        list.appendChild(entry);
      });
      panel.appendChild(list);
      panels.appendChild(panel);
    });

    activateIpcStage(activeIpcStage, false);
  }

  function renderJedecLibrary() {
    var query = jedecSearchInput.value.trim().toLocaleLowerCase();
    var family = jedecTypeFilter.value;
    var matches = JEDEC_DOCUMENTS.filter(function (documentInfo) {
      var families = Array.isArray(documentInfo.families) && documentInfo.families.length
        ? documentInfo.families
        : [documentInfo.family];
      var familyNames = families.map(function (item) {
        return JEDEC_FAMILY_LABELS[item] || item;
      });
      if (family !== 'all' && families.indexOf(family) === -1) return false;
      if (!query) return true;
      return [
        families.join(' '),
        familyNames.join(' '),
        documentInfo.number,
        documentInfo.title,
        documentInfo.date,
        documentInfo.status,
        documentInfo.comments,
        documentInfo.use
      ].join(' ').toLocaleLowerCase().indexOf(query) !== -1;
    });
    var shown = matches.slice(0, visibleJedecLimit);
    var list = document.getElementById('jedecDocumentList');
    list.replaceChildren();

    shown.forEach(function (documentInfo) {
      var card = document.createElement('article');
      card.className = 'jedec-document-card';
      var familyLabel = document.createElement('span');
      familyLabel.className = 'jedec-family';
      var families = Array.isArray(documentInfo.families) && documentInfo.families.length
        ? documentInfo.families
        : [documentInfo.family];
      familyLabel.textContent = families.map(function (item) {
        return JEDEC_FAMILY_LABELS[item] || item;
      }).join(' · ');
      var heading = document.createElement('h3');
      var numberLink = document.createElement('a');
      numberLink.href = documentInfo.url;
      numberLink.target = '_blank';
      numberLink.rel = 'noopener noreferrer';
      numberLink.textContent = documentInfo.number;
      numberLink.title = documentInfo.direct === false
        ? 'Open the JEDEC catalog; search for ' + documentInfo.number
        : 'Open the official JEDEC record for ' + documentInfo.number;
      heading.appendChild(numberLink);
      var title = document.createElement('p');
      title.className = 'jedec-document-title';
      title.textContent = documentInfo.title;
      var metadata = [];
      if (documentInfo.date) metadata.push('Published ' + documentInfo.date);
      if (documentInfo.status) metadata.push(documentInfo.status.replace(/^Status:\s*/i, ''));
      if (documentInfo.comments) metadata.push(documentInfo.comments);
      var meta = document.createElement('p');
      meta.className = 'jedec-document-meta';
      meta.textContent = metadata.join(' · ');
      var openLink = document.createElement('a');
      openLink.className = 'jedec-open-link';
      openLink.href = documentInfo.url;
      openLink.target = '_blank';
      openLink.rel = 'noopener noreferrer';
      openLink.textContent = documentInfo.direct === false
        ? 'Search in official catalog ↗'
        : 'Open official record ↗';
      card.appendChild(familyLabel);
      card.appendChild(heading);
      card.appendChild(title);
      if (documentInfo.use) {
        var use = document.createElement('p');
        use.className = 'jedec-document-use';
        use.textContent = documentInfo.use;
        card.appendChild(use);
      }
      if (meta.textContent) card.appendChild(meta);
      appendRelatedStandards(card, RELATED_STANDARDS[documentInfo.number]);
      card.appendChild(openLink);
      list.appendChild(card);
    });

    document.getElementById('jedecResultCount').textContent =
      'Showing ' + shown.length + ' of ' + matches.length + ' matching records (' + JEDEC_DOCUMENTS.length + ' total indexed)';
    document.getElementById('jedecEmpty').hidden = matches.length > 0;
    jedecLoadMore.hidden = shown.length >= matches.length;
  }

  function populateJedecFamilyFilters() {
    var counts = document.getElementById('jedecCatalogCounts');
    var familyTotal = 0;
    var allOption = jedecTypeFilter.querySelector('option[value="all"]');
    jedecTypeFilter.replaceChildren();
    if (allOption) {
      jedecTypeFilter.appendChild(allOption);
    } else {
      var defaultOption = document.createElement('option');
      defaultOption.value = 'all';
      defaultOption.textContent = 'All JEDEC categories';
      jedecTypeFilter.appendChild(defaultOption);
    }
    counts.replaceChildren();
    JEDEC_FAMILIES.forEach(function (family) {
      familyTotal += family.count;
      var option = document.createElement('option');
      option.value = family.id;
      option.textContent = family.id + ' — ' + family.label + ' (' + family.count.toLocaleString() + ')';
      jedecTypeFilter.appendChild(option);

      var button = document.createElement('button');
      button.className = 'jedec-family-count';
      button.type = 'button';
      button.textContent = family.id + ' · ' + family.label + ' (' + family.count.toLocaleString() + ')';
      button.setAttribute(
        'aria-label',
        'Filter by ' + family.label + ', ' + family.count +
          (family.count === 1 ? ' catalog entry' : ' catalog entries')
      );
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', function () {
        jedecTypeFilter.value = family.id;
        jedecTypeFilter.dispatchEvent(new Event('change'));
        jedecTypeFilter.focus();
      });
      counts.appendChild(button);
    });
    document.getElementById('jedecFamilySummary').textContent =
      'Browse all ' + JEDEC_FAMILIES.length + ' categories · ' + familyTotal.toLocaleString() + ' catalog listings';
  }

  function populateIndustryCategories() {
    industryCategoryFilter.replaceChildren();
    var allOption = document.createElement('option');
    allOption.value = 'all';
    allOption.textContent = 'All topics';
    industryCategoryFilter.appendChild(allOption);
    INDUSTRY_CATEGORIES.forEach(function (category) {
      var option = document.createElement('option');
      option.value = category;
      option.textContent = category + ' (' + INDUSTRY_REFERENCES.filter(function (reference) {
        return reference.category === category;
      }).length + ')';
      industryCategoryFilter.appendChild(option);
    });
  }

  function renderIndustryReferences() {
    var list = document.getElementById('industryReferenceList');
    var count = document.getElementById('industryResultCount');
    var empty = document.getElementById('industryEmpty');
    var query = industrySearchInput.value.trim().toLocaleLowerCase();
    var terms = query.split(/\s+/).filter(Boolean);
    var category = industryCategoryFilter.value;
    var matches = INDUSTRY_REFERENCES.filter(function (reference) {
      if (category !== 'all' && reference.category !== category) return false;
      var searchable = [
        reference.number, reference.title, reference.summary, reference.publisher,
        reference.kind, reference.category, reference.revision, reference.keywords
      ].join(' ').toLocaleLowerCase();
      return terms.every(function (term) { return searchable.indexOf(term) !== -1; });
    });
    list.replaceChildren();
    matches.forEach(function (reference) {
      var card = document.createElement('article');
      card.className = 'industry-reference-card';
      var badges = document.createElement('div');
      badges.className = 'industry-reference-badges';
      var categoryBadge = document.createElement('span');
      categoryBadge.className = 'industry-reference-category';
      categoryBadge.textContent = reference.category;
      badges.appendChild(categoryBadge);
      var kindBadge = document.createElement('span');
      kindBadge.className = 'industry-reference-kind';
      kindBadge.textContent = reference.kind;
      badges.appendChild(kindBadge);
      card.appendChild(badges);

      var heading = document.createElement('h3');
      var link = document.createElement('a');
      link.href = reference.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = reference.number;
      heading.appendChild(link);
      card.appendChild(heading);

      var title = document.createElement('p');
      title.className = 'industry-reference-title';
      title.textContent = reference.title;
      card.appendChild(title);

      var summary = document.createElement('p');
      summary.className = 'industry-reference-summary';
      summary.textContent = reference.summary;
      card.appendChild(summary);

      var metadata = document.createElement('p');
      metadata.className = 'industry-reference-meta';
      metadata.textContent = reference.publisher + ' · ' + reference.revision;
      card.appendChild(metadata);

      var openLink = document.createElement('a');
      openLink.className = 'industry-reference-open';
      openLink.href = reference.url;
      openLink.target = '_blank';
      openLink.rel = 'noopener noreferrer';
      openLink.textContent = 'Open official source ↗';
      card.appendChild(openLink);
      list.appendChild(card);
    });
    count.textContent = 'Showing ' + matches.length + ' of ' + INDUSTRY_REFERENCES.length +
      ' references · NASA index: ' + NASA_STANDARDS_CATALOG.length + ' entries captured ' +
      NASA_STANDARDS_CATALOG_SNAPSHOT_DATE;
    empty.hidden = matches.length > 0;
  }

  function normalizeUnifiedSearchText(value) {
    return String(value || '').toLocaleLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function buildUnifiedSearchIndex() {
    var index = [];
    documents.forEach(function (doc) {
      var metadata = [
        doc.typeLabel || doc.type,
        doc.fsc ? 'FSC ' + doc.fsc : '',
        doc.revision ? 'Revision ' + doc.revision : '',
        doc.date
      ].filter(Boolean).join(' · ');
      index.push({
        source: 'DLA',
        number: doc.number,
        title: doc.description || 'Description not provided',
        metadata: metadata,
        searchText: [
          doc.number, doc.description, doc.fsc, doc.revision, doc.date, doc.file,
          doc.type, doc.typeLabel, doc.typeShort, 'DLA'
        ].join(' '),
        url: doc.url,
        actionLabel: doc.linkType === 'pdf' ? 'Open DLA PDF ↗' : 'View DLA documents ↗'
      });
    });

    JEDEC_DOCUMENTS.forEach(function (doc) {
      var families = Array.isArray(doc.families) && doc.families.length ? doc.families : [doc.family];
      var familyLabels = families.map(function (family) { return JEDEC_FAMILY_LABELS[family] || family; });
      var status = doc.status
        ? doc.status.replace(/^Status:\s*/i, '')
        : 'Status not listed by JEDEC';
      index.push({
        source: 'JEDEC',
        number: doc.number,
        title: doc.title,
        subtitle: doc.use || '',
        metadata: [familyLabels.join(' · '), doc.date ? 'Published ' + doc.date : '', status, doc.comments]
          .filter(Boolean).join(' · '),
        searchText: [
          doc.number, doc.title, doc.date, doc.status, doc.comments, doc.use,
          families.join(' '), familyLabels.join(' '), 'JEDEC'
        ].join(' '),
        url: doc.url,
        actionLabel: doc.direct === false ? 'Open JEDEC search landing page ↗' : 'Open JEDEC record ↗',
        related: RELATED_STANDARDS[doc.number] || []
      });
    });

    IPC_STAGES.forEach(function (stage) {
      stage.standards.forEach(function (details) {
        var standard = { number: details[0], description: details[1], use: details[2] };
        var savedLink = findSavedStandardLink(standard.number);
        index.push({
          source: 'IPC',
          number: standard.number,
          title: standard.description,
          subtitle: standard.use,
          metadata: stage.title + ' · Curated guide; revision/status not tracked',
          searchText: [
            standard.number, standard.description, standard.use, stage.title, stage.intro, 'IPC'
          ].join(' '),
          url: savedLink ? savedLink.url : '',
          actionLabel: savedLink ? 'Open saved direct link ↗' : 'Add a direct link',
          related: RELATED_STANDARDS[standard.number] || []
        });
      });
    });

    INDUSTRY_REFERENCES.forEach(function (reference) {
      index.push({
        source: 'Industry',
        number: reference.number,
        title: reference.title,
        subtitle: reference.summary,
        metadata: [reference.publisher, reference.category, reference.kind, reference.revision].filter(Boolean).join(' · '),
        searchText: [
          reference.number, reference.title, reference.summary, reference.publisher,
          reference.kind, reference.category, reference.revision, reference.keywords
        ].join(' '),
        url: reference.url,
        actionLabel: 'Open official source ↗'
      });
    });

    savedLinks.forEach(function (link) {
      index.push({
        source: 'Saved',
        number: link.standard,
        title: link.title,
        subtitle: link.notes,
        metadata: [link.collection, 'My saved links'].filter(Boolean).join(' · '),
        searchText: [link.standard, link.title, link.notes, link.url, link.collection, (link.tags || []).join(' '), 'saved link'].join(' '),
        url: link.url,
        actionLabel: 'Open saved link ↗'
      });
    });
    return index;
  }

  function renderGlobalSearchFreshness() {
    function formatDate(value) {
      var date = new Date(value + 'T00:00:00Z');
      if (isNaN(date.getTime())) return { label: 'date not recorded', stale: true };
      return {
        label: date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }),
        stale: (Date.now() - date.getTime()) / 86400000 > 180
      };
    }
    var dla = formatDate(document.getElementById('dlaSnapshotNote').getAttribute('data-snapshot-date'));
    var jedec = formatDate(document.getElementById('jedecSnapshotNote').getAttribute('data-snapshot-date') || JEDEC_SNAPSHOT_DATE);
    var nasa = formatDate(NASA_STANDARDS_CATALOG_SNAPSHOT_DATE);
    var status = document.getElementById('globalSearchFreshness');
    status.textContent = 'Catalog snapshots: DLA ' + dla.label + (dla.stale ? ' (refresh recommended)' : '') +
      ' · JEDEC ' + jedec.label + (jedec.stale ? ' (refresh recommended)' : '') +
      ' · NASA All Standards: ' + NASA_STANDARDS_CATALOG.length.toLocaleString() + ' entries, ' + nasa.label +
      (nasa.stale ? ' (refresh recommended)' : '') +
      ' · IPC and other industry links are curated; verify publisher status and revisions.';
    status.classList.toggle('is-stale', dla.stale || jedec.stale || nasa.stale);
  }

  function renderGlobalSearch() {
    var query = globalSearchInput.value.trim();
    var results = document.getElementById('globalSearchResults');
    var count = document.getElementById('globalSearchCount');
    var empty = document.getElementById('globalSearchEmpty');
    var loadMoreButton = document.getElementById('globalSearchLoadMore');
    results.replaceChildren();
    if (!query) {
      count.textContent = 'Enter a number or keyword to search all indexed sources.';
      empty.hidden = true;
      loadMoreButton.hidden = true;
      return;
    }

    var terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    var compactQuery = normalizeUnifiedSearchText(query);
    var source = globalSourceFilter.value;
    var matches = globalSearchIndex.filter(function (record) {
      if (source !== 'all' && record.source !== source) return false;
      var searchable = String(record.searchText || '').toLocaleLowerCase();
      var compactSearchable = normalizeUnifiedSearchText(searchable);
      return terms.every(function (term) {
        return searchable.indexOf(term) !== -1 ||
          compactSearchable.indexOf(normalizeUnifiedSearchText(term)) !== -1;
      });
    }).map(function (record) {
      var compactNumber = normalizeUnifiedSearchText(record.number);
      var score = 0;
      if (terms.length === 1 && compactQuery) {
        if (compactNumber === compactQuery) score = 100;
        else if (compactNumber.indexOf(compactQuery) === 0) score = 50;
        else if (compactNumber.indexOf(compactQuery) !== -1) score = 25;
      }
      return { record: record, score: score };
    }).sort(function (a, b) {
      return b.score - a.score ||
        String(a.record.number || a.record.title).localeCompare(String(b.record.number || b.record.title), undefined, { numeric: true }) ||
        a.record.source.localeCompare(b.record.source);
    });

    var shown = matches.slice(0, globalVisibleLimit);
    shown.forEach(function (match) {
      var record = match.record;
      var card = document.createElement('article');
      card.className = 'global-search-card';
      var heading = document.createElement('div');
      heading.className = 'global-search-card-heading';
      var sourceLabel = document.createElement('span');
      sourceLabel.className = 'global-source-chip source-' + record.source.toLocaleLowerCase();
      sourceLabel.textContent = record.source === 'Saved' ? 'Saved link' : record.source;
      heading.appendChild(sourceLabel);
      var number = document.createElement('h3');
      number.textContent = record.number || record.title;
      heading.appendChild(number);
      card.appendChild(heading);

      if (record.number && record.title && record.number !== record.title) {
        var title = document.createElement('p');
        title.className = 'global-search-title';
        title.textContent = record.title;
        card.appendChild(title);
      }
      if (record.subtitle) {
        var subtitle = document.createElement('p');
        subtitle.className = 'global-search-subtitle';
        subtitle.textContent = record.subtitle;
        card.appendChild(subtitle);
      }
      if (record.metadata) {
        var metadata = document.createElement('p');
        metadata.className = 'global-search-metadata';
        metadata.textContent = record.metadata;
        card.appendChild(metadata);
      }
      appendRelatedStandards(card, record.related);

      if (record.url) {
        var openLink = document.createElement('a');
        openLink.className = 'global-search-open';
        openLink.href = record.url;
        openLink.target = '_blank';
        openLink.rel = 'noopener noreferrer';
        openLink.textContent = record.actionLabel;
        card.appendChild(openLink);
      } else {
        var addLink = document.createElement('button');
        addLink.className = 'global-search-open global-search-add-link';
        addLink.type = 'button';
        addLink.textContent = record.actionLabel;
        addLink.addEventListener('click', function () { openSavedLinkEditor({ number: record.number }); });
        card.appendChild(addLink);
      }
      results.appendChild(card);
    });

    count.textContent = 'Showing ' + shown.length.toLocaleString() + ' of ' + matches.length.toLocaleString() +
      ' matches' + (source === 'all' ? ' across all sources' : ' in ' + source);
    empty.hidden = matches.length > 0;
    loadMoreButton.hidden = shown.length >= matches.length;
  }

  function rebuildGlobalSearchIndex() {
    globalSearchIndex = buildUnifiedSearchIndex();
    renderGlobalSearch();
  }

  function openUnifiedSearch(query) {
    activatePrimaryTab('tab-search', false);
    globalSearchInput.value = query;
    globalSourceFilter.value = 'all';
    globalVisibleLimit = PAGE_SIZE;
    renderGlobalSearch();
    globalSearchInput.focus();
  }

  function openSavedLinkEditor(standard) {
    activatePrimaryTab('tab-links', false);
    document.getElementById('savedLinkStandard').value = standard.number;
    document.getElementById('savedLinkTitle').value = standard.number;
    document.getElementById('savedLinkCollection').value = '';
    document.getElementById('savedLinkTags').value = '';
    setSavedLinksStatus('Add an approved direct URL for ' + standard.number + '. It will open from the standards tab after you save it.');
    document.getElementById('savedLinkUrl').focus();
    document.getElementById('savedLinkForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function loadSavedLinks() {
    try {
      var stored = window.localStorage.getItem(savedLinksStorageKey);
      if (stored) {
        var parsed = JSON.parse(stored);
        if (!Array.isArray(parsed)) throw new Error('Saved links are not a list.');
        var normalized = parsed.map(normalizeSavedLink);
        var valid = normalized.filter(function (link) { return Boolean(link); });
        var skipped = normalized.length - valid.length;
        savedLinks = valid;
        if (skipped) {
          setSavedLinksStatus(skipped + ' invalid saved link' + (skipped === 1 ? ' was' : 's were') +
            ' skipped while loading. Valid links remain available.', true);
        }
      }
    } catch (error) {
      setSavedLinksStatus('Saved links could not be loaded from this browser. You can restore them by importing a JSON backup.', true);
    }
    renderSavedLinks();
  }

  function persistSavedLinks() {
    try {
      window.localStorage.setItem(savedLinksStorageKey, JSON.stringify(savedLinks));
      return true;
    } catch (error) {
      setSavedLinksStatus('Browser storage is unavailable. Links are currently available in this page only; export a JSON backup before closing it.', true);
      return false;
    }
  }

  function startSavedLinkEdit(item) {
    editingSavedLink = item;
    document.getElementById('savedLinkStandard').value = item.standard;
    document.getElementById('savedLinkCollection').value = item.collection;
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
    editingSavedLink = null;
    document.getElementById('savedLinkForm').reset();
    document.getElementById('savedLinkSubmit').textContent = '＋ Save link';
    document.getElementById('cancelSavedLinkEdit').hidden = true;
    setSavedLinksStatus('Edit cancelled.');
  }

  function renderSavedLinks() {
    var list = document.getElementById('savedLinksList');
    var collectionFilter = document.getElementById('savedLinksCollectionFilter');
    var selectedCollection = collectionFilter.value || 'all';
    var searchTerms = document.getElementById('savedLinksSearch').value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    var collections = Array.from(new Set(savedLinks.map(function (item) { return item.collection || 'Uncategorized'; })))
      .sort(function (a, b) { return a.localeCompare(b, undefined, { sensitivity: 'base' }); });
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
      var searchable = [
        item.standard, item.title, item.url, item.notes, item.collection, (item.tags || []).join(' ')
      ].join(' ').toLocaleLowerCase();
      return searchTerms.every(function (term) { return searchable.indexOf(term) !== -1; });
    }).sort(function (a, b) {
      return (a.collection || 'Uncategorized').localeCompare(b.collection || 'Uncategorized', undefined, { sensitivity: 'base' }) ||
        a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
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
      link.textContent = item.title;
      content.appendChild(link);
      if (item.notes) {
        var notes = document.createElement('p');
        notes.textContent = item.notes;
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
        if (editingSavedLink === item) cancelSavedLinkEdit();
        savedLinks = savedLinks.filter(function (savedLink) { return savedLink !== item; });
        persistSavedLinks();
        renderSavedLinks();
        renderIpcLibrary();
        if (!savedLinksStatus.classList.contains('is-error')) setSavedLinksStatus('Saved link removed.');
      });
      row.appendChild(content);
      actions.appendChild(edit);
      actions.appendChild(remove);
      row.appendChild(actions);
      list.appendChild(row);
    });
    document.getElementById('savedLinksEmpty').hidden = savedLinks.length > 0;
    document.getElementById('savedLinksNoMatches').hidden = filteredLinks.length > 0 || savedLinks.length === 0;
    document.getElementById('savedLinksCount').textContent = savedLinks.length ? '(' + savedLinks.length + ')' : '';
    document.getElementById('exportSavedLinks').disabled = savedLinks.length === 0;
    rebuildGlobalSearchIndex();
  }

  function addSavedLink(event) {
    event.preventDefault();
    var item = normalizeSavedLink({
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
      return savedLink.url === item.url && standardKey(savedLink.standard) === standardKey(item.standard);
    })) {
      setSavedLinksStatus('That URL is already saved for this standard.', true);
      return;
    }
    var wasEditing = Boolean(editingSavedLink);
    if (editingSavedLink) {
      var editedIndex = savedLinks.indexOf(editingSavedLink);
      if (editedIndex === -1) {
        cancelSavedLinkEdit();
        setSavedLinksStatus('This link is no longer in the library. Reload it before editing.', true);
        return;
      }
      item.id = editingSavedLink.id;
      item.savedAt = editingSavedLink.savedAt;
      savedLinks[editedIndex] = item;
      editingSavedLink = null;
    } else {
      savedLinks.unshift(item);
    }
    document.getElementById('savedLinksSearch').value = '';
    document.getElementById('savedLinksCollectionFilter').value = 'all';
    var persisted = persistSavedLinks();
    renderSavedLinks();
    renderIpcLibrary();
    if (persisted) setSavedLinksStatus('Link saved in this browser. Export JSON to keep a OneDrive backup.');
    if (item.standard && persisted) {
      setSavedLinksStatus('Link saved. ' + item.standard + ' is now clickable in the IPC standards tab. Export JSON to keep a OneDrive backup.');
    }
    if (wasEditing && persisted) setSavedLinksStatus('Saved link updated.');
    document.getElementById('savedLinkForm').reset();
    document.getElementById('savedLinkSubmit').textContent = '＋ Save link';
    document.getElementById('cancelSavedLinkEdit').hidden = true;
    document.getElementById('savedLinkTitle').focus();
  }

  function exportSavedLinks() {
    if (!savedLinks.length) return;
    try {
      var backup = {
        format: 'dla-milspec-saved-links',
        version: 1,
        exportedAt: new Date().toISOString(),
        links: savedLinks
      };
      var blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      var downloadUrl = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = downloadUrl;
      link.download = 'standards-links.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(function () { URL.revokeObjectURL(downloadUrl); }, 1000);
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
      if (backup.links.length > 5000) {
        setSavedLinksStatus('Import failed: a backup cannot contain more than 5,000 saved links.', true);
        event.target.value = '';
        return;
      }
      var imported = backup.links.map(normalizeSavedLink);
      if (imported.some(function (link) { return !link; })) {
        setSavedLinksStatus('Import failed: the backup contains an invalid label, URL, collection, or tag. No links were changed.', true);
        event.target.value = '';
        return;
      }
      var existingKeys = new Set(savedLinks.map(function (link) {
        return standardKey(link.standard) + '\n' + link.url;
      }));
      var additions = imported.filter(function (link) {
        var key = standardKey(link.standard) + '\n' + link.url;
        if (existingKeys.has(key)) return false;
        existingKeys.add(key);
        return true;
      });
      savedLinks = additions.concat(savedLinks);
      var persisted = persistSavedLinks();
      renderSavedLinks();
      renderIpcLibrary();
      if (persisted) {
        setSavedLinksStatus('Imported ' + additions.length + ' link' + (additions.length === 1 ? '' : 's') + (additions.length < imported.length ? '; existing duplicates were skipped.' : '.'));
      }
      event.target.value = '';
    };
    reader.readAsText(file);
  }

  function updateFavoriteCount() {
    document.getElementById('favoriteCount').textContent = favorites.size;
  }

  function populateTypeFilter() {
    typeFilter.replaceChildren();
    var allTypes = document.createElement('option');
    allTypes.value = 'all';
    allTypes.textContent = 'All catalog categories';
    typeFilter.appendChild(allTypes);
    var counts = new Map();
    documents.forEach(function (doc) {
      var type = counts.get(doc.type) || { label: doc.typeLabel || doc.type, count: 0 };
      type.count++;
      counts.set(doc.type, type);
    });
    Array.from(counts.entries()).sort(function (a, b) {
      return a[1].label.localeCompare(b[1].label, undefined, { sensitivity: 'base' });
    }).forEach(function (entry) {
      var option = document.createElement('option');
      option.value = entry[0];
      option.textContent = entry[1].label + ' (' + entry[1].count.toLocaleString() + ')';
      typeFilter.appendChild(option);
    });
  }

  function populateFscFilter() {
    fscFilter.replaceChildren();
    var allClasses = document.createElement('option');
    allClasses.value = 'all';
    allClasses.textContent = 'All FSCs';
    fscFilter.appendChild(allClasses);
    var classes = new Set();
    documents.forEach(function (doc) {
      if (doc.fsc) classes.add(doc.fsc);
    });
    Array.from(classes).sort(function (a, b) {
      return a.localeCompare(b, undefined, { numeric: true });
    }).forEach(function (fsc) {
      var option = document.createElement('option');
      option.value = fsc;
      option.textContent = fsc;
      fscFilter.appendChild(option);
    });
  }

  function getFilteredDocuments() {
    var query = searchInput.value.trim().toLocaleLowerCase();
    var terms = query ? query.split(/\s+/) : [];
    var selectedType = typeFilter.value;
    var selectedFsc = fscFilter.value;
    var filtered = documents.filter(function (doc) {
      if (selectedType !== 'all' && doc.type !== selectedType) return false;
      if (selectedFsc !== 'all' && doc.fsc !== selectedFsc) return false;
      if (showFavorites && !favorites.has(documentId(doc))) return false;
      if (!terms.length) return true;

      var searchable = [
        doc.number, doc.description, doc.fsc, doc.revision, doc.date, doc.file,
        doc.type, doc.typeLabel, doc.typeShort
      ].join(' ').toLocaleLowerCase();
      return terms.every(function (term) { return searchable.indexOf(term) !== -1; });
    });

    if (sortFilter.value === 'description') {
      filtered.sort(function (a, b) {
        return a.description.localeCompare(b.description, undefined, { sensitivity: 'base' });
      });
    } else if (sortFilter.value === 'updated') {
      filtered.sort(function (a, b) {
        var dateA = Date.parse(a.date) || 0;
        var dateB = Date.parse(b.date) || 0;
        return dateB - dateA || a.number.localeCompare(b.number, undefined, { numeric: true });
      });
    } else {
      filtered.sort(function (a, b) {
        return a.number.localeCompare(b.number, undefined, { numeric: true }) ||
          a.type.localeCompare(b.type);
      });
    }
    return filtered;
  }

  function createRow(doc) {
    var row = document.createElement('tr');
    var docCell = document.createElement('td');
    docCell.className = 'document-cell';

    var numberLink = document.createElement('a');
    numberLink.className = 'document-number';
    numberLink.href = doc.url;
    numberLink.target = '_blank';
    numberLink.rel = 'noopener noreferrer';
    numberLink.textContent = doc.number;
    numberLink.title = doc.linkType === 'pdf'
      ? 'Open ' + doc.number + ' PDF on the DLA website'
      : 'Open the DLA document page for ' + doc.number;

    var description = document.createElement('div');
    description.className = 'document-description';
    description.textContent = doc.description || 'Description not provided';

    var type = document.createElement('span');
    type.className = 'type-chip ' + (doc.type === 'SMD' ? 'smd' : doc.type === 'Drawing' ? 'drawing' : 'standard');
    type.textContent = doc.typeShort || doc.typeLabel || doc.type;

    docCell.appendChild(numberLink);
    docCell.appendChild(description);
    docCell.appendChild(type);
    row.appendChild(docCell);
    row.appendChild(makeCell(doc.fsc));
    row.appendChild(makeCell(doc.revision));
    row.appendChild(makeCell(displayDate(doc.date)));
    row.appendChild(makeCell(doc.size));

    var actionCell = document.createElement('td');
    var actions = document.createElement('div');
    actions.className = 'row-actions';
    var documentLink = document.createElement('a');
    documentLink.className = 'open-pdf';
    documentLink.href = doc.url;
    documentLink.target = '_blank';
    documentLink.rel = 'noopener noreferrer';
    documentLink.title = doc.linkType === 'pdf' ? 'Open PDF' : 'Open the DLA page with available documents';
    documentLink.appendChild(makeSvg('M11 2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6M11 2v5h5M11 2l5 5m-8 7h6'));
    var documentLabel = document.createElement('span');
    documentLabel.textContent = doc.linkType === 'pdf' ? 'Open PDF' : 'View docs';
    documentLink.appendChild(documentLabel);

    var favoriteButton = document.createElement('button');
    var key = documentId(doc);
    var isFavorite = favorites.has(key);
    favoriteButton.className = 'favorite-button' + (isFavorite ? ' is-favorite' : '');
    favoriteButton.type = 'button';
    favoriteButton.textContent = isFavorite ? '★' : '☆';
    favoriteButton.setAttribute('aria-label', (isFavorite ? 'Remove ' : 'Add ') + doc.number + (isFavorite ? ' from' : ' to') + ' favorites');
    favoriteButton.setAttribute('aria-pressed', isFavorite ? 'true' : 'false');
    favoriteButton.addEventListener('click', function () {
      if (favorites.has(key)) favorites.delete(key);
      else favorites.add(key);
      saveFavorites();
      render();
    });

    actions.appendChild(documentLink);
    actions.appendChild(favoriteButton);
    actionCell.appendChild(actions);
    row.appendChild(actionCell);
    return row;
  }

  function render() {
    var filtered = getFilteredDocuments();
    var shown = filtered.slice(0, visibleLimit);
    resultsBody.replaceChildren();
    shown.forEach(function (doc) { resultsBody.appendChild(createRow(doc)); });

    resultCount.textContent = '(' + filtered.length.toLocaleString() + ')';
    shownCount.textContent = filtered.length
      ? 'Showing ' + shown.length.toLocaleString() + ' of ' + filtered.length.toLocaleString() + ' documents'
      : '';
    loadMore.hidden = shown.length >= filtered.length;
    emptyState.hidden = filtered.length > 0;
    document.getElementById('exportButton').disabled = filtered.length === 0;
    document.getElementById('clearSearch').hidden = searchInput.value.length === 0;
    document.getElementById('favoritesToggle').setAttribute('aria-pressed', showFavorites ? 'true' : 'false');

    if (!documents.length) {
      statusMessage.textContent = 'The catalog index did not load. Reopen this page with its companion DLA MilSpec Finder_files folder in the same location.';
      return;
    }
    if (showFavorites && !favorites.size) {
      statusMessage.textContent = 'No favorites saved yet. Select the star beside a document to add it here.';
    } else if (statusMessage.textContent.indexOf('Browser storage is unavailable') !== 0) {
      statusMessage.textContent = '';
    }
  }

  function csvValue(value) {
    return '"' + String(value || '').replace(/"/g, '""') + '"';
  }

  function exportResults() {
    var filtered = getFilteredDocuments();
    var headings = ['Document type', 'Document number', 'Description', 'FSC', 'Revision', 'Date', 'File name', 'File size', 'DLA PDF'];
    var lines = [headings.map(csvValue).join(',')];
    filtered.forEach(function (doc) {
      lines.push([
        doc.type, doc.number, doc.description, doc.fsc, doc.revision,
        doc.date, doc.file, doc.size, doc.url
      ].map(csvValue).join(','));
    });
    var blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var link = document.createElement('a');
    var downloadUrl = URL.createObjectURL(blob);
    link.href = downloadUrl;
    link.download = 'dla-milspec-search-results.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(downloadUrl); }, 1000);
  }

  function resetFilters() {
    searchInput.value = '';
    typeFilter.value = 'all';
    fscFilter.value = 'all';
    sortFilter.value = 'number';
    showFavorites = false;
    visibleLimit = PAGE_SIZE;
    render();
    searchInput.focus();
  }

  primaryTabs.forEach(function (tab) {
    tab.addEventListener('click', function () { activatePrimaryTab(tab.id, false); });
    tab.addEventListener('keydown', function (event) {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') return;
      event.preventDefault();
      var index = primaryTabs.indexOf(tab);
      if (event.key === 'Home') index = 0;
      else if (event.key === 'End') index = primaryTabs.length - 1;
      else index = (index + (event.key === 'ArrowRight' ? 1 : -1) + primaryTabs.length) % primaryTabs.length;
      activatePrimaryTab(primaryTabs[index].id, true);
    });
  });

  searchInput.addEventListener('input', function () {
    visibleLimit = PAGE_SIZE;
    render();
  });
  globalSearchInput.addEventListener('input', function () {
    globalVisibleLimit = PAGE_SIZE;
    renderGlobalSearch();
  });
  globalSourceFilter.addEventListener('change', function () {
    globalVisibleLimit = PAGE_SIZE;
    renderGlobalSearch();
  });
  document.getElementById('globalSearchLoadMore').addEventListener('click', function () {
    globalVisibleLimit += PAGE_SIZE;
    renderGlobalSearch();
  });
  jedecSearchInput.addEventListener('input', function () {
    visibleJedecLimit = JEDEC_PAGE_SIZE;
    renderJedecLibrary();
  });
  industrySearchInput.addEventListener('input', renderIndustryReferences);
  industryCategoryFilter.addEventListener('change', renderIndustryReferences);
  jedecTypeFilter.addEventListener('change', function () {
    visibleJedecLimit = JEDEC_PAGE_SIZE;
    renderJedecLibrary();
    Array.prototype.forEach.call(document.querySelectorAll('.jedec-family-count'), function (button) {
      button.setAttribute('aria-pressed', button.textContent.indexOf(jedecTypeFilter.value + ' ·') === 0 ? 'true' : 'false');
    });
  });
  jedecLoadMore.addEventListener('click', function () {
    visibleJedecLimit += JEDEC_PAGE_SIZE;
    renderJedecLibrary();
  });
  typeFilter.addEventListener('change', function () { visibleLimit = PAGE_SIZE; render(); });
  fscFilter.addEventListener('change', function () { visibleLimit = PAGE_SIZE; render(); });
  sortFilter.addEventListener('change', function () { visibleLimit = PAGE_SIZE; render(); });
  document.getElementById('clearSearch').addEventListener('click', function () {
    searchInput.value = '';
    visibleLimit = PAGE_SIZE;
    render();
    searchInput.focus();
  });
  document.getElementById('favoritesToggle').addEventListener('click', function () {
    showFavorites = !showFavorites;
    visibleLimit = PAGE_SIZE;
    render();
  });
  document.getElementById('exportButton').addEventListener('click', exportResults);
  document.getElementById('resetFilters').addEventListener('click', resetFilters);
  document.getElementById('savedLinkForm').addEventListener('submit', addSavedLink);
  document.getElementById('quickBookmarkForm').addEventListener('submit', addQuickBookmark);
  document.getElementById('toggleBookmarkForm').addEventListener('click', function () {
    var form = document.getElementById('quickBookmarkForm');
    var toggle = document.getElementById('toggleBookmarkForm');
    form.hidden = !form.hidden;
    toggle.setAttribute('aria-expanded', form.hidden ? 'false' : 'true');
    toggle.textContent = form.hidden ? '＋ Add site' : 'Cancel';
    if (form.hidden) {
      resetQuickBookmarkForm();
    } else {
      document.getElementById('quickBookmarkName').focus();
    }
  });
  document.getElementById('cancelQuickBookmarkEdit').addEventListener('click', cancelQuickBookmarkEdit);
  document.getElementById('exportQuickBookmarks').addEventListener('click', exportQuickBookmarks);
  document.getElementById('importQuickBookmarksButton').addEventListener('click', function () {
    document.getElementById('importQuickBookmarksFile').click();
  });
  document.getElementById('importQuickBookmarksFile').addEventListener('change', importQuickBookmarks);
  document.getElementById('cancelSavedLinkEdit').addEventListener('click', cancelSavedLinkEdit);
  document.getElementById('savedLinksSearch').addEventListener('input', renderSavedLinks);
  document.getElementById('savedLinksCollectionFilter').addEventListener('change', renderSavedLinks);
  document.getElementById('exportSavedLinks').addEventListener('click', exportSavedLinks);
  document.getElementById('importSavedLinksButton').addEventListener('click', function () {
    document.getElementById('importSavedLinksFile').click();
  });
  document.getElementById('importSavedLinksFile').addEventListener('change', importSavedLinks);
  document.getElementById('catalogUpdateForm').addEventListener('submit', previewCatalogUpdate);
  document.getElementById('catalogUpdateFile').addEventListener('change', function () {
    catalogUpdateCandidate = null;
    document.getElementById('applyCatalogUpdate').hidden = true;
    setCatalogUpdateStatus('', false);
  });
  document.getElementById('applyCatalogUpdate').addEventListener('click', applyCatalogUpdate);
  document.getElementById('exportDlaCatalog').addEventListener('click', function () { downloadCatalogSnapshot('DLA'); });
  document.getElementById('exportJedecCatalog').addEventListener('click', function () { downloadCatalogSnapshot('JEDEC'); });
  document.getElementById('exportNasaCatalog').addEventListener('click', downloadNasaCatalogSnapshot);
  document.getElementById('restoreBuiltinCatalogs').addEventListener('click', restoreBuiltinCatalogs);
  loadMore.addEventListener('click', function () {
    visibleLimit += PAGE_SIZE;
    render();
  });
  document.addEventListener('keydown', function (event) {
    var activeElement = document.activeElement;
    var activeTag = activeElement.tagName;
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey &&
      activeTag !== 'INPUT' && activeTag !== 'TEXTAREA' && activeTag !== 'SELECT' && !activeElement.isContentEditable) {
      event.preventDefault();
      var selectedTab = primaryTabs.find(function (tab) { return tab.getAttribute('aria-selected') === 'true'; });
      if (selectedTab && selectedTab.id === 'tab-dla') searchInput.focus();
      else if (selectedTab && selectedTab.id === 'tab-jedec') jedecSearchInput.focus();
      else if (selectedTab && selectedTab.id === 'tab-industry') industrySearchInput.focus();
      else {
        activatePrimaryTab('tab-search', false);
        globalSearchInput.focus();
      }
    } else if (event.key === 'Escape' && activeElement === globalSearchInput) {
      globalSearchInput.value = '';
      globalVisibleLimit = PAGE_SIZE;
      renderGlobalSearch();
    } else if (event.key === 'Escape' && activeElement === searchInput) {
      searchInput.value = '';
      visibleLimit = PAGE_SIZE;
      render();
    } else if (event.key === 'Escape' && activeElement === jedecSearchInput) {
      jedecSearchInput.value = '';
      visibleJedecLimit = JEDEC_PAGE_SIZE;
      renderJedecLibrary();
    } else if (event.key === 'Escape' && activeElement === industrySearchInput) {
      industrySearchInput.value = '';
      renderIndustryReferences();
    }
  });

  loadCatalogOverrides();
  if (documents.length) {
    document.getElementById('searchHelp').textContent =
      'Search all ' + documents.length.toLocaleString() + ' indexed documents by number, description, FSC, revision, or file name.';
    populateTypeFilter();
    populateFscFilter();
  }
  loadFavorites();
  loadQuickBookmarks();
  loadSavedLinks();
  renderIpcLibrary();
  populateJedecFamilyFilters();
  document.getElementById('industryCatalogNote').textContent =
    'NASA Standards includes all ' + NASA_STANDARDS_CATALOG.length.toLocaleString() +
    ' entries in NASA\'s All Standards index captured ' + NASA_STANDARDS_CATALOG_SNAPSHOT_DATE +
    '. This is a local snapshot, not an auto-refreshing feed; open each NTSS record for scope, status, and access. ' +
    'NEPP publications are technical guidance, not necessarily normative standards. Other industry links are selected, not exhaustive; AIAG/IATF documents may require purchase or licensing.';
  populateIndustryCategories();
  renderIndustryReferences();
  renderGlobalSearchFreshness();
  rebuildGlobalSearchIndex();
  renderJedecLibrary();
  render();
})();
