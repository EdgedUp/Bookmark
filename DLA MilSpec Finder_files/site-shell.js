(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SiteShell = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var THEME_STORAGE_KEY = 'dla-milspec-theme-v1';

  var SITE_APPS = [
    {
      id: 'finder',
      title: 'DLA Mil-Spec Finder',
      subtitle: '9,000+ standards, tools & workbenches',
      path: 'DLA MilSpec Finder.html',
      group: 'Core & Knowledge'
    },
    {
      id: 'lessons-learned',
      title: 'Lessons Learned',
      subtitle: 'Search .pptx/.pdf/.docx lessons & team baseline',
      path: 'lessons-learned.html',
      group: 'Core & Knowledge'
    },
    {
      id: 'ecad-studio',
      title: 'ECAD Cross-Probe Studio',
      subtitle: 'BOM \u2194 Schematic PDF \u2194 PBA',
      path: 'ecad-cross-probe/index.html',
      group: 'Core & Knowledge'
    },
    {
      id: 'ce-quiz',
      title: 'CE Quiz Arena',
      subtitle: '120 EEE questions & leaderboard',
      path: 'ce-quiz.html',
      group: 'Core & Knowledge'
    },
    {
      id: 'precap-3d',
      title: '3D Pre-Cap Lab',
      subtitle: '4 commodities \u00b7 22 defects & disposition',
      path: 'precap-3d-sim.html',
      group: '3D Inspection Labs'
    },
    {
      id: 'wirebond-3d',
      title: '3D Wire-Bond Lab',
      subtitle: 'TM 2011 pull vectors & ball-shear',
      path: 'wirebond-3d-lab.html',
      group: '3D Inspection Labs'
    },
    {
      id: 'xray-3d',
      title: '3D X-Ray Lab',
      subtitle: 'TM 2012 / IPC-7095 radiography & voiding',
      path: 'xray-3d-lab.html',
      group: '3D Inspection Labs'
    },
    {
      id: 'csam-3d',
      title: '3D C-SAM Lab',
      subtitle: 'J-STD-035 / TM 2030 acoustic & dye penetrant',
      path: 'csam-3d-lab.html',
      group: '3D Inspection Labs'
    },
    {
      id: 'current-density-3d',
      title: '3D Current Density Lab',
      subtitle: 'TM 2018 step coverage, die stack-up & DPA',
      path: 'current-density-3d-lab.html',
      group: '3D Inspection Labs'
    },
    {
      id: 'pcb-3d-viewer',
      title: '3D IPC-2581 PCB Viewer',
      subtitle: 'Client-side WASM PCB, BOM cross-probe, stackup & measure',
      path: 'pcb-3d-viewer/index.html',
      group: '3D Inspection Labs'
    }
  ];

  var SITE_DEEP_LINKS = [
    {
      id: 'tab-tools',
      title: 'Tools & Audit Workbench',
      subtitle: 'PIN decoder, BOM pedigree, PSDA, Radiation & Dossier',
      path: 'DLA MilSpec Finder.html#tab=tools',
      group: 'Finder Workbenches'
    },
    {
      id: 'tab-precap',
      title: 'Pre-Cap Inspection Checklist',
      subtitle: '12-stage optical inspection & 120 criteria plates',
      path: 'DLA MilSpec Finder.html#tab=precap',
      group: 'Finder Workbenches'
    },
    {
      id: 'tab-capmatrix',
      title: 'Cap Datasheet & PDN Studio',
      subtitle: 'Multi-vendor QPL overlay & PDN decoupling WCA',
      path: 'DLA MilSpec Finder.html#tab=capmatrix',
      group: 'Finder Workbenches'
    },
    {
      id: 'tab-resmatrix',
      title: 'MIL-PRF-55342 Resistor Studio',
      subtitle: 'Thin-film/foil QPL, self-heating & divider WCA',
      path: 'DLA MilSpec Finder.html#tab=resmatrix',
      group: 'Finder Workbenches'
    },
    {
      id: 'tab-bomval',
      title: 'BOM Validator & Config Check',
      subtitle: 'PIN validation, 13 board traps & QPL risk alerts',
      path: 'DLA MilSpec Finder.html#tab=bomval',
      group: 'Finder Workbenches'
    },
    {
      id: 'tab-fa',
      title: 'Failure Analysis & 8D MRB Lab',
      subtitle: '14 FA scenarios, I\u2013V / C-SAM / RGA simulators',
      path: 'DLA MilSpec Finder.html#tab=fa',
      group: 'Finder Workbenches'
    },
    {
      id: 'tab-guides',
      title: 'Reference & Screening Guides',
      subtitle: '426 test methods, 17-spec matrices & 25 playbooks',
      path: 'DLA MilSpec Finder.html#tab=guides',
      group: 'Finder Workbenches'
    }
  ];

  function resolveHref(rootPrefix, relPath) {
    var prefix = String(rootPrefix == null ? './' : rootPrefix);
    if (prefix && !prefix.endsWith('/')) prefix += '/';
    var raw = String(relPath || '').replace(/^\/+/, '');
    var hashIdx = raw.indexOf('#');
    var pathPart = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
    var hashPart = hashIdx >= 0 ? raw.slice(hashIdx) : '';
    var encoded = pathPart.split('/').map(function (seg) {
      return encodeURIComponent(seg);
    }).join('/');
    return prefix + encoded + hashPart;
  }

  function filterQuickJumpItems(query, rootPrefix) {
    var q = String(query || '').trim().toLowerCase();
    var all = SITE_APPS.concat(SITE_DEEP_LINKS);
    var out = [];
    for (var i = 0; i < all.length; i += 1) {
      var item = all[i];
      if (!q || (item.title + ' ' + item.subtitle + ' ' + item.group + ' ' + item.id).toLowerCase().indexOf(q) !== -1) {
        out.push({
          id: item.id,
          title: item.title,
          subtitle: item.subtitle,
          group: item.group,
          href: resolveHref(rootPrefix, item.path)
        });
      }
    }
    return out;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function getRootPrefix() {
    if (typeof document === 'undefined') return './';
    var body = document.body;
    if (body && body.getAttribute('data-site-root')) {
      return body.getAttribute('data-site-root');
    }
    var scripts = document.querySelectorAll('script[src]');
    for (var i = 0; i < scripts.length; i += 1) {
      var src = scripts[i].getAttribute('src') || '';
      if (src.indexOf('site-shell.js') !== -1) {
        var idx = src.indexOf('DLA MilSpec Finder_files/');
        if (idx === -1) idx = src.indexOf('DLA%20MilSpec%20Finder_files/');
        if (idx >= 0) return src.slice(0, idx) || './';
      }
    }
    return './';
  }

  function registerServiceWorker(rootPrefix) {
    if (typeof window === 'undefined' || !window.location) return;
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return;
    if (typeof navigator === 'undefined' || !navigator.serviceWorker || window.__DLA_SW_REGISTERED__) return;
    window.__DLA_SW_REGISTERED__ = true;
    navigator.serviceWorker.register(rootPrefix + 'sw.js').catch(function () {
      window.__DLA_SW_REGISTERED__ = false;
    });
  }

  function initSkipLink() {
    if (typeof document === 'undefined' || !document.body) return;
    if (document.querySelector('.site-skip-link')) return;
    var main = document.querySelector('main');
    if (!main) return;
    if (!main.id) main.id = 'siteMainContent';
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
    var link = el('a', 'site-skip-link', 'Skip to main content');
    link.href = '#' + main.id;
    document.body.insertBefore(link, document.body.firstChild);
  }

  function isElementVisible(node) {
    if (!node || typeof node.closest !== 'function') return false;
    if (node.hidden || node.closest('[hidden]')) return false;
    if (node.getAttribute('aria-hidden') === 'true') return false;
    var style = typeof window !== 'undefined' && window.getComputedStyle ? window.getComputedStyle(node) : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
    return true;
  }

  function getOpenDialogs() {
    if (typeof document === 'undefined') return [];
    var candidates = document.querySelectorAll('[role="dialog"], [role="alertdialog"]');
    var open = [];
    for (var i = 0; i < candidates.length; i += 1) {
      if (isElementVisible(candidates[i])) open.push(candidates[i]);
    }
    return open;
  }

  function getFocusableElements(container) {
    var selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    var nodes = container.querySelectorAll(selector);
    var out = [];
    for (var i = 0; i < nodes.length; i += 1) {
      if (isElementVisible(nodes[i])) out.push(nodes[i]);
    }
    return out;
  }

  function initFocusTrap() {
    if (typeof document === 'undefined' || !document.body) return;
    var activeDialogCount = getOpenDialogs().length;
    var lastTriggerEl = null;

    var syncDialogState = function () {
      var dialogs = getOpenDialogs();
      if (dialogs.length > 0 && activeDialogCount === 0) {
        var active = document.activeElement;
        if (active && active !== document.body && !dialogs[dialogs.length - 1].contains(active)) {
          lastTriggerEl = active;
        }
      } else if (dialogs.length === 0 && activeDialogCount > 0) {
        var target = lastTriggerEl;
        lastTriggerEl = null;
        if (target && target.isConnected && isElementVisible(target) &&
          (!document.activeElement || document.activeElement === document.body)) {
          try { target.focus(); } catch (_err) { /* ignore */ }
        }
      }
      activeDialogCount = dialogs.length;
    };

    if (typeof MutationObserver === 'function') {
      var obs = new MutationObserver(syncDialogState);
      obs.observe(document.body, {
        attributes: true,
        attributeFilter: ['hidden', 'class', 'open', 'aria-hidden'],
        childList: true,
        subtree: true
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab') return;
      var dialogs = getOpenDialogs();
      if (!dialogs.length) return;
      var topDialog = dialogs[dialogs.length - 1];
      var focusables = getFocusableElements(topDialog);
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      var current = document.activeElement;
      if (!topDialog.contains(current)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && current === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && current === last) {
        e.preventDefault();
        first.focus();
      }
    });
  }

  function wireMenuArrowNavigation(menuBtn, dropdown, itemSelector) {
    if (!menuBtn || !dropdown) return;
    var getItems = function () {
      return Array.prototype.slice.call(dropdown.querySelectorAll(itemSelector)).filter(isElementVisible);
    };
    dropdown.addEventListener('keydown', function (e) {
      var items = getItems();
      if (!items.length) return;
      var idx = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(idx + 1) % items.length].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(idx <= 0 ? items.length - 1 : idx - 1)].focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        dropdown.hidden = true;
        menuBtn.setAttribute('aria-expanded', 'false');
        menuBtn.focus();
      }
    });
    menuBtn.addEventListener('keydown', function (e) {
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !dropdown.hidden) {
        var items = getItems();
        if (items.length) {
          e.preventDefault();
          (e.key === 'ArrowDown' ? items[0] : items[items.length - 1]).focus();
        }
      }
    });
  }

  function initAppsMenus(rootPrefix) {
    if (typeof document === 'undefined') return;

    // Enhance Finder's existing #labsMenu with arrow-key navigation without changing DOM items
    var finderBtn = document.getElementById('labsMenuBtn');
    var finderDrop = document.getElementById('labsMenuDropdown');
    if (finderBtn && finderDrop) {
      wireMenuArrowNavigation(finderBtn, finderDrop, 'a.labs-menu-item');
    }

    var containers = document.querySelectorAll('[data-site-apps-menu]');
    var hasStandaloneSwitcher = !document.getElementById('commandPalette');

    Array.prototype.forEach.call(containers, function (container, idx) {
      var currentApp = container.getAttribute('data-current-app') || '';
      container.classList.add('site-apps-menu');
      container.replaceChildren();

      var dropdownId = 'siteAppsDropdown' + (idx > 0 ? '-' + idx : '');
      var btn = el('button', 'site-apps-btn', 'Labs & Apps \u25be');
      btn.type = 'button';
      btn.setAttribute('aria-haspopup', 'menu');
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-controls', dropdownId);

      var drop = el('div', 'site-apps-dropdown');
      drop.id = dropdownId;
      drop.setAttribute('role', 'menu');
      drop.hidden = true;

      var lastGroup = '';
      SITE_APPS.forEach(function (app) {
        if (app.group !== lastGroup) {
          if (lastGroup) {
            var sep = el('div', 'site-apps-divider');
            sep.setAttribute('role', 'separator');
            drop.appendChild(sep);
          }
          drop.appendChild(el('div', 'site-apps-group', app.group));
          lastGroup = app.group;
        }
        var isCurrent = app.id === currentApp;
        var a = el('a', 'site-apps-item' + (isCurrent ? ' is-current' : ''));
        a.setAttribute('role', 'menuitem');
        a.href = resolveHref(rootPrefix, app.path);
        if (isCurrent) a.setAttribute('aria-current', 'page');

        var copy = el('span', 'site-apps-copy');
        copy.appendChild(el('strong', '', app.title));
        copy.appendChild(el('small', '', app.subtitle));
        a.appendChild(copy);
        if (isCurrent) {
          a.appendChild(el('span', 'site-apps-badge', 'Active'));
        } else {
          var arrow = el('span', 'site-apps-arrow', '\u2197');
          arrow.setAttribute('aria-hidden', 'true');
          a.appendChild(arrow);
        }
        drop.appendChild(a);
      });

      if (hasStandaloneSwitcher) {
        var hint = el('div', 'site-apps-hint');
        hint.appendChild(el('span', '', 'Quick switch anywhere'));
        hint.appendChild(el('kbd', '', 'Ctrl+K'));
        drop.appendChild(hint);
      }

      container.appendChild(btn);
      container.appendChild(drop);

      var closeMenu = function (returnFocus) {
        drop.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        if (returnFocus) btn.focus();
      };

      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var nextOpen = drop.hidden;
        drop.hidden = !nextOpen;
        btn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      });

      document.addEventListener('click', function (e) {
        if (!drop.hidden && !container.contains(e.target)) {
          closeMenu(false);
        }
      });

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !drop.hidden) {
          closeMenu(true);
        }
      });

      wireMenuArrowNavigation(btn, drop, 'a.site-apps-item');
    });
  }

  function initStandaloneQuickSwitcher(rootPrefix) {
    if (typeof document === 'undefined' || !document.body) return;
    if (document.getElementById('commandPalette') || document.getElementById('siteQuickSwitcher')) return;

    var backdrop = el('div', 'site-switcher-backdrop');
    backdrop.id = 'siteQuickSwitcherBackdrop';
    backdrop.hidden = true;

    var modal = el('div', 'site-switcher-modal');
    modal.id = 'siteQuickSwitcher';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Quick app switcher');

    var head = el('div', 'site-switcher-head');
    var icon = el('span', '', '\u2315');
    icon.setAttribute('aria-hidden', 'true');
    var input = el('input', 'site-switcher-input');
    input.id = 'siteQuickSwitcherInput';
    input.type = 'search';
    input.placeholder = 'Jump to app or Finder workbench\u2026';
    input.setAttribute('aria-label', 'Search apps and workbenches');
    var closeBtn = el('button', 'site-switcher-close', 'Esc');
    closeBtn.type = 'button';
    head.appendChild(icon);
    head.appendChild(input);
    head.appendChild(closeBtn);

    var list = el('div', 'site-switcher-list');
    list.id = 'siteQuickSwitcherList';
    modal.appendChild(head);
    modal.appendChild(list);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    var matches = [];
    var activeIdx = 0;
    var returnFocus = null;

    var render = function () {
      matches = filterQuickJumpItems(input.value, rootPrefix);
      if (activeIdx >= matches.length) activeIdx = Math.max(0, matches.length - 1);
      list.replaceChildren();
      if (!matches.length) {
        list.appendChild(el('div', 'site-switcher-empty', 'No matching apps or workbenches.'));
        return;
      }
      matches.forEach(function (item, idx) {
        var row = el('a', 'site-switcher-row' + (idx === activeIdx ? ' is-active' : ''));
        row.href = item.href;
        var copy = el('div');
        copy.appendChild(el('strong', '', item.title));
        copy.appendChild(el('small', '', item.subtitle));
        row.appendChild(copy);
        row.appendChild(el('span', 'site-switcher-kind', item.group));
        row.addEventListener('mouseenter', function () {
          activeIdx = idx;
          var prev = list.querySelector('.site-switcher-row.is-active');
          if (prev) prev.classList.remove('is-active');
          row.classList.add('is-active');
        });
        list.appendChild(row);
      });
    };

    var open = function () {
      returnFocus = document.activeElement;
      input.value = '';
      activeIdx = 0;
      render();
      backdrop.hidden = false;
      input.focus();
    };

    var close = function () {
      if (backdrop.hidden) return;
      backdrop.hidden = true;
      if (returnFocus && returnFocus.isConnected && typeof returnFocus.focus === 'function') {
        try { returnFocus.focus(); } catch (_err) { /* ignore */ }
      }
    };

    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) close();
    });
    input.addEventListener('input', function () {
      activeIdx = 0;
      render();
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' && matches.length) {
        e.preventDefault();
        activeIdx = (activeIdx + 1) % matches.length;
        render();
        var activeEl = list.querySelector('.site-switcher-row.is-active');
        if (activeEl && activeEl.scrollIntoView) activeEl.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'ArrowUp' && matches.length) {
        e.preventDefault();
        activeIdx = activeIdx <= 0 ? matches.length - 1 : activeIdx - 1;
        render();
        var activeUp = list.querySelector('.site-switcher-row.is-active');
        if (activeUp && activeUp.scrollIntoView) activeUp.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && matches[activeIdx]) {
        e.preventDefault();
        window.location.href = matches[activeIdx].href;
      } else if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    });

    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (backdrop.hidden) open();
        else close();
      } else if (e.key === 'Escape' && !backdrop.hidden) {
        close();
      }
    });
  }

  function initSwUpdatePrompt() {
    if (typeof window === 'undefined' || !window.location || typeof document === 'undefined' || !document.body) return;
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return;
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) return;
    if (window.__DLA_SW_UPDATE_PROMPT_BOUND__) return;
    window.__DLA_SW_UPDATE_PROMPT_BOUND__ = true;

    var hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController) {
        hadController = true;
        return;
      }
      if (document.getElementById('siteSwUpdateToast')) return;
      var toast = el('div', 'site-update-toast');
      toast.id = 'siteSwUpdateToast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      toast.appendChild(el('span', '', 'App updated \u2014 reload to use the latest version.'));
      var reloadBtn = el('button', 'site-update-toast-btn', 'Reload');
      reloadBtn.type = 'button';
      reloadBtn.addEventListener('click', function () { window.location.reload(); });
      var dismissBtn = el('button', 'site-update-toast-dismiss', 'Dismiss');
      dismissBtn.type = 'button';
      dismissBtn.addEventListener('click', function () { toast.remove(); });
      toast.appendChild(reloadBtn);
      toast.appendChild(dismissBtn);
      document.body.appendChild(toast);
    });
  }

  function initSiteShell() {
    if (typeof document === 'undefined') return;
    var rootPrefix = getRootPrefix();
    registerServiceWorker(rootPrefix);
    initSwUpdatePrompt();
    initSkipLink();
    initFocusTrap();
    initAppsMenus(rootPrefix);
    initStandaloneQuickSwitcher(rootPrefix);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initSiteShell);
    } else {
      initSiteShell();
    }
  }

  return {
    THEME_STORAGE_KEY: THEME_STORAGE_KEY,
    SITE_APPS: SITE_APPS,
    SITE_DEEP_LINKS: SITE_DEEP_LINKS,
    resolveHref: resolveHref,
    filterQuickJumpItems: filterQuickJumpItems,
    initSwUpdatePrompt: initSwUpdatePrompt,
    initSiteShell: initSiteShell
  };
}));
