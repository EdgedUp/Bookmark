'use strict';

const CACHE_NAME = 'dla-milspec-finder-v42';
const ASSETS = [
  './',
  './index.html',
  './DLA%20MilSpec%20Finder.html',
  './manifest.json',
  './DLA%20MilSpec%20Finder_files/icon.svg',
  './DLA%20MilSpec%20Finder_files/finder.css',
  './DLA%20MilSpec%20Finder_files/catalog-data.js',
  './DLA%20MilSpec%20Finder_files/jedec-catalog-data.js',
  './DLA%20MilSpec%20Finder_files/nasa-catalog-data.js',
  './DLA%20MilSpec%20Finder_files/reference-data.js',
  './DLA%20MilSpec%20Finder_files/test-methods-data.js',
  './DLA%20MilSpec%20Finder_files/catalog-utils.js',
  './DLA%20MilSpec%20Finder_files/engineering-tools.js',
  './DLA%20MilSpec%20Finder_files/storage.js',
  './DLA%20MilSpec%20Finder_files/mlcc-designer.js',
  './DLA%20MilSpec%20Finder_files/precap-inspector.js',
  './DLA%20MilSpec%20Finder_files/finder.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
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

  // Network-first for HTML/JS/CSS with instant cache fallback when offline.
  event.respondWith(
    fetch(event.request).then((response) => {
      if (response && response.ok) {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
      }
      return response;
    }).catch(() => caches.match(event.request))
  );
});
