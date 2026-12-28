#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const swPath = path.join(rootDir, 'sw.js');

function listFilesSorted(dirPath, extFilter) {
  if (!fs.existsSync(dirPath)) return [];
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && extFilter(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en'));
}

function listFilesRecursiveSorted(dirPath, extFilter) {
  if (!fs.existsSync(dirPath)) return [];
  const results = [];
  const walk = (curAbs, curRel) => {
    const entries = fs.readdirSync(curAbs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'));
    for (const entry of entries) {
      const nextAbs = path.join(curAbs, entry.name);
      const nextRel = curRel ? `${curRel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(nextAbs, nextRel);
      else if (entry.isFile() && extFilter(entry.name)) results.push(nextRel);
    }
  };
  walk(dirPath, '');
  return results;
}

export function buildSwSource() {
  const filesDir = path.join(rootDir, 'DLA MilSpec Finder_files');
  const assetsDir = path.join(rootDir, 'assets');
  const precapDir = path.join(filesDir, 'precap-images');

  const ecadDir = path.join(rootDir, 'ecad-cross-probe');
  const ecadAssetsDir = path.join(ecadDir, 'assets');
  const hasEcadIndex = fs.existsSync(path.join(ecadDir, 'index.html'));
  const pcb3dDir = path.join(rootDir, 'pcb-3d-viewer');
  const pcb3dAssetsDir = path.join(pcb3dDir, 'assets');
  const pcb3dSamplesDir = path.join(pcb3dDir, 'samples');
  const hasPcb3dIndex = fs.existsSync(path.join(pcb3dDir, 'index.html'));
  const hasLessonsCatalog = fs.existsSync(path.join(rootDir, 'data', 'lessons_catalog.js'));

  const appFiles = listFilesSorted(filesDir, (n) => /\.(js|css|svg)$/i.test(n));
  const ecadAssets = listFilesSorted(ecadAssetsDir, (n) => /\.(js|css|svg)$/i.test(n));
  const pcb3dAssets = listFilesSorted(pcb3dAssetsDir, (n) => /\.(js|mjs|css|wasm|svg)$/i.test(n));
  // Sample/fixture files above this size stay out of the optional
  // offline pack: they are lazy-loaded on demand (and runtime-cached
  // by the fetch handler after first use), so precaching a 20 MB board
  // fixture would bloat every offline-pack download. The rule is by
  // size, not filename, and applies only to samples — code/wasm assets
  // are exempt because the viewer cannot run offline without them.
  // Excluded samples are also left out of the cache-name hash below,
  // so editing a large fixture does not bust every user's cache.
  const MAX_PRECACHED_SAMPLE_BYTES = 5 * 1024 * 1024;
  const pcb3dSamples = listFilesRecursiveSorted(pcb3dSamplesDir, (n) => /\.(xml|cvg|json|gltf|glb)$/i.test(n))
    .filter((rel) => fs.statSync(path.join(pcb3dSamplesDir, rel)).size <= MAX_PRECACHED_SAMPLE_BYTES);
  const assetJpgs = listFilesSorted(assetsDir, (n) => /\.(?:jpg|svg)$/i.test(n));
  const precapJpgs = listFilesSorted(precapDir, (n) => /\.jpg$/i.test(n));

  const FINDER_CORE_FILES = new Set([
    'icon.svg',
    'site-shell.css',
    'site-shell.js',
    'finder.css',
    'catalog-data.js',
    'jedec-catalog-data.js',
    'nasa-catalog-data.js',
    'reference-data.js',
    'test-methods-data.js',
    'catalog-utils.js',
    'pin-decoder.js',
    'engineering-tools.js',
    'storage.js',
    'finder-packages-3d.js',
    'finder-tools-ui.js',
    'finder-guides-ui.js',
    'finder-search-ui.js',
    'finder-saved-ui.js',
    'finder.js',
  ]);

  const coreAppFiles = appFiles.filter((n) => FINDER_CORE_FILES.has(n));
  const optionalAppFiles = appFiles.filter((n) => !FINDER_CORE_FILES.has(n));

  const coreUrls = [
    './',
    './index.html',
    './DLA%20MilSpec%20Finder.html',
    './manifest.json',
    ...coreAppFiles.map((n) => `./DLA%20MilSpec%20Finder_files/${encodeURIComponent(n)}`),
  ];

  const optionalUrls = [
    './ce-quiz.html',
    './lessons-learned.html',
    './precap-3d-sim.html',
    './wirebond-3d-lab.html',
    './xray-3d-lab.html',
    './csam-3d-lab.html',
    './current-density-3d-lab.html',
    ...optionalAppFiles.map((n) => `./DLA%20MilSpec%20Finder_files/${encodeURIComponent(n)}`),
    ...(hasLessonsCatalog ? ['./data/lessons_catalog.js'] : []),
    ...(hasEcadIndex ? ['./ecad-cross-probe/index.html'] : []),
    ...ecadAssets.map((n) => `./ecad-cross-probe/assets/${encodeURIComponent(n)}`),
    ...(hasPcb3dIndex ? ['./pcb-3d-viewer/index.html'] : []),
    ...pcb3dAssets.map((n) => `./pcb-3d-viewer/assets/${encodeURIComponent(n)}`),
    ...pcb3dSamples.map((rel) => `./pcb-3d-viewer/samples/${rel.split('/').map(encodeURIComponent).join('/')}`),
  ];

  const imageUrls = [
    ...assetJpgs.map((n) => `./assets/${encodeURIComponent(n)}`),
    ...precapJpgs.map((n) => `./DLA%20MilSpec%20Finder_files/precap-images/${encodeURIComponent(n)}`),
  ];

  // Hash all precached files (excluding sw.js itself) for deterministic cache busting
  const hash = crypto.createHash('sha256');
  const diskFilesToHash = [
    'index.html',
    'DLA MilSpec Finder.html',
    'ce-quiz.html',
    'lessons-learned.html',
    'precap-3d-sim.html',
    'wirebond-3d-lab.html',
    'xray-3d-lab.html',
    'csam-3d-lab.html',
    'current-density-3d-lab.html',
    'manifest.json',
    ...appFiles.map((n) => path.join('DLA MilSpec Finder_files', n)),
    ...(hasLessonsCatalog ? [path.join('data', 'lessons_catalog.js')] : []),
    ...(hasEcadIndex ? [path.join('ecad-cross-probe', 'index.html')] : []),
    ...ecadAssets.map((n) => path.join('ecad-cross-probe', 'assets', n)),
    ...(hasPcb3dIndex ? [path.join('pcb-3d-viewer', 'index.html')] : []),
    ...pcb3dAssets.map((n) => path.join('pcb-3d-viewer', 'assets', n)),
    ...pcb3dSamples.map((rel) => path.join('pcb-3d-viewer', 'samples', rel)),
    ...assetJpgs.map((n) => path.join('assets', n)),
    ...precapJpgs.map((n) => path.join('DLA MilSpec Finder_files', 'precap-images', n)),
  ];

  for (const rel of diskFilesToHash) {
    hash.update(rel.replace(/\\/g, '/'));
    hash.update('\0');
    hash.update(fs.readFileSync(path.join(rootDir, rel)));
    hash.update('\0');
  }

  const shortHash = hash.digest('hex').slice(0, 8);
  const cacheName = `dla-milspec-finder-${shortHash}`;
  const coreLines = coreUrls.map((u) => `  '${u}'`).join(',\n');
  const optionalLines = optionalUrls.map((u) => `  '${u}'`).join(',\n');
  const imageLines = imageUrls.map((u) => `  '${u}'`).join(',\n');

  const content = `'use strict';

const CACHE_NAME = '${cacheName}';
const CORE_ASSETS = [
${coreLines}
];
const OPTIONAL_APP_ASSETS = [
${optionalLines}
];
const IMAGE_ASSETS = [
${imageLines}
];

function isResponseCacheable(response) {
  if (!response || !response.ok) return false;
  const cc = (response.headers && response.headers.get('cache-control')) || '';
  return !/no-store/i.test(cc);
}

function isLessonsCatalogPath(pathname) {
  return pathname === '/data/lessons_catalog.js' || pathname.endsWith('/data/lessons_catalog.js');
}

function sanitizeLessonsCatalogForCache(response) {
  return response.text().then((body) => {
    const cleanBody = body.replace(/\\r?\\n?window\\.LESSONS_SITE_API\\s*=\\s*\\{[\\s\\S]*?\\};\\s*$/, '');
    const headers = new Headers(response.headers);
    headers.delete('cache-control');
    headers.delete('pragma');
    headers.delete('content-length');
    headers.set('content-type', 'application/javascript; charset=utf-8');
    return new Response(cleanBody, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.indexOf('/api/lessons/') !== -1) return;

  // Cache-first for image plates (populated on first view); network-first for HTML/JS/CSS shell.
  if (/\\.(?:jpg|jpeg|png|webp|svg)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (isResponseCacheable(response)) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  event.respondWith(
    fetch(event.request).then((response) => {
      if (response && response.ok && isLessonsCatalogPath(url.pathname)) {
        const clone = response.clone();
        sanitizeLessonsCatalogForCache(clone).then((cleanResp) => {
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, cleanResp));
        }).catch(() => {});
      } else if (isResponseCacheable(response)) {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
      }
      return response;
    }).catch(() => caches.match(event.request))
  );
});

function replyToClient(event, payload) {
  if (event && event.source && typeof event.source.postMessage === 'function') {
    event.source.postMessage(payload);
    return Promise.resolve();
  }
  return self.clients.matchAll({ type: 'window' }).then((clients) => {
    clients.forEach((client) => client.postMessage(payload));
  });
}

self.addEventListener('message', (event) => {
  const data = event && event.data;
  if (!data || !data.type) return;

  if (data.type === 'GET_CACHE_STATUS') {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) => Promise.all([
        Promise.all(IMAGE_ASSETS.map((u) => cache.match(u).then((hit) => (hit ? 1 : 0)))),
        Promise.all(OPTIONAL_APP_ASSETS.map((u) => cache.match(u).then((hit) => (hit ? 1 : 0))))
      ])).then(([imgHits, optHits]) => {
        const cachedCount = imgHits.reduce((sum, n) => sum + n, 0);
        const optionalCachedCount = optHits.reduce((sum, n) => sum + n, 0);
        return replyToClient(event, {
          type: 'CACHE_STATUS',
          cachedCount,
          totalCount: IMAGE_ASSETS.length,
          optionalCachedCount,
          optionalTotalCount: OPTIONAL_APP_ASSETS.length,
          fullCachedCount: optionalCachedCount + cachedCount,
          fullTotalCount: OPTIONAL_APP_ASSETS.length + IMAGE_ASSETS.length,
          coreCount: CORE_ASSETS.length,
          cacheName: CACHE_NAME
        });
      })
    );
    return;
  }

  if (data.type === 'PRECACHE_IMAGES' || data.type === 'PRECACHE_OFFLINE_PACK') {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE_NAME);
      const targetUrls = data.scope === 'images' ? IMAGE_ASSETS : OPTIONAL_APP_ASSETS.concat(IMAGE_ASSETS);
      const missing = [];
      let cachedCount = 0;
      for (const u of targetUrls) {
        const hit = await cache.match(u);
        if (hit) cachedCount += 1;
        else missing.push(u);
      }
      let done = cachedCount;
      let failedCount = 0;
      const totalCount = targetUrls.length;
      const BATCH_SIZE = 6;
      for (let i = 0; i < missing.length; i += BATCH_SIZE) {
        const batch = missing.slice(i, i + BATCH_SIZE);
        await Promise.all(batch.map(async (u) => {
          try {
            const isCatalog = isLessonsCatalogPath(u);
            const resp = await fetch(u, isCatalog ? { cache: 'no-store' } : undefined);
            if (resp && resp.ok) {
              if (isCatalog) {
                const cleanResp = await sanitizeLessonsCatalogForCache(resp);
                await cache.put(u, cleanResp);
              } else {
                await cache.put(u, resp);
              }
              cachedCount += 1;
            } else {
              failedCount += 1;
            }
          } catch {
            failedCount += 1;
          } finally {
            done += 1;
          }
        }));
        await replyToClient(event, {
          type: 'PRECACHE_IMAGES_PROGRESS',
          done,
          cachedCount,
          failedCount,
          totalCount,
          complete: false
        });
      }
      await replyToClient(event, {
        type: 'PRECACHE_IMAGES_PROGRESS',
        done: totalCount,
        cachedCount,
        failedCount,
        totalCount,
        complete: true
      });
    })());
  }
});
`;

  return {
    content,
    cacheName,
    assetCount: coreUrls.length + optionalUrls.length + imageUrls.length,
    coreCount: coreUrls.length,
    optionalCount: optionalUrls.length,
    imageCount: imageUrls.length,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const checkOnly = process.argv.includes('--check');
  const { content, cacheName, assetCount } = buildSwSource();
  const current = fs.existsSync(swPath) ? fs.readFileSync(swPath, 'utf8') : '';
  const normalize = (s) => s.replace(/\r\n/g, '\n');

  if (checkOnly) {
    if (normalize(current) !== normalize(content)) {
      console.error(`sw.js is out of sync (expected ${cacheName} with ${assetCount} assets). Run: node scripts/sync-sw.mjs`);
      process.exit(1);
    }
    console.log(`sw.js is in sync (${cacheName}, ${assetCount} assets).`);
  } else {
    fs.writeFileSync(swPath, content, 'utf8');
    console.log(`Generated sw.js (${cacheName}, ${assetCount} assets).`);
  }
}
