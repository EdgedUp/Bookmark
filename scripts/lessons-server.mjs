#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT_DIR = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const Lessons = require('../DLA MilSpec Finder_files/lessons-learned.js');

const MAX_BODY_BYTES = 50 * 1024 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.bat': 'text/plain; charset=utf-8',
  '.py': 'text/x-python; charset=utf-8',
  '.yml': 'text/yaml; charset=utf-8',
  '.yaml': 'text/yaml; charset=utf-8',
  '.wasm': 'application/wasm',
  '.xml': 'application/xml; charset=utf-8',
  '.cvg': 'application/xml; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json'
};

function writeFileAtomicSync(targetPath, content) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const base = path.basename(targetPath);
  const tmpName = `.${base}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  try {
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup error.
    }
    throw err;
  }
}

function readCurrentCatalog(dataDir) {
  const aiJsonPath = path.join(dataDir, 'lessons_catalog_ai.json');
  const jsPath = path.join(dataDir, 'lessons_catalog.js');

  if (fs.existsSync(aiJsonPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(aiJsonPath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        return Lessons.normalizeCatalog(parsed);
      }
    } catch {
      // Fall through to lessons_catalog.js if AI JSON is malformed.
    }
  }

  if (fs.existsSync(jsPath)) {
    try {
      const rawJs = fs.readFileSync(jsPath, 'utf8');
      const parsed = Lessons.parseSharedCatalogPayload(rawJs);
      if (parsed && parsed.ok) {
        return Lessons.normalizeCatalog(parsed);
      }
    } catch {
      // Fall through to empty baseline.
    }
  }

  return Lessons.normalizeCatalog({
    schema_version: '2.0',
    generated_at: new Date().toISOString(),
    base_unc_path: '',
    deleted_tombstones: {},
    linked_folders: [],
    records: {}
  });
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload, null, 2) + '\n';
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    Pragma: 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  });
  res.end(body);
}

function validateWriteRequest(req) {
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  if (secFetchSite === 'cross-site') {
    return { ok: false, status: 403, error: 'Cross-site write rejected.' };
  }
  const originHeader = String(req.headers.origin || '').trim();
  if (originHeader) {
    if (originHeader === 'null') {
      return { ok: false, status: 403, error: 'Cross-origin write rejected.' };
    }
    let originUrl;
    try {
      originUrl = new URL(originHeader);
    } catch {
      return { ok: false, status: 403, error: 'Invalid Origin header.' };
    }
    const hostHeader = String(req.headers.host || '').trim().toLowerCase();
    if (!hostHeader || originUrl.host.toLowerCase() !== hostHeader) {
      return { ok: false, status: 403, error: 'Cross-origin write rejected.' };
    }
  }
  const contentType = String(req.headers['content-type'] || '').trim();
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return { ok: false, status: 415, error: 'Content-Type must be application/json.' };
  }
  return { ok: true };
}

function createRollingBackupSync(dataDir, maxBackups, seqNum) {
  if (!maxBackups || maxBackups <= 0) return null;
  const aiJsonPath = path.join(dataDir, 'lessons_catalog_ai.json');
  if (!fs.existsSync(aiJsonPath)) return null;

  const backupsDir = path.join(dataDir, '.backups');
  fs.mkdirSync(backupsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:.]/g, '');
  const seq = String(seqNum || 0).padStart(4, '0');
  const filename = `lessons_catalog_${stamp}_${seq}.json`;
  const existingBytes = fs.readFileSync(aiJsonPath, 'utf8');
  writeFileAtomicSync(path.join(backupsDir, filename), existingBytes);

  const files = fs
    .readdirSync(backupsDir, { withFileTypes: true })
    .filter((ent) => ent.isFile() && ent.name.endsWith('.json'))
    .map((ent) => ent.name)
    .sort((a, b) => a.localeCompare(b));
  while (files.length > maxBackups) {
    const oldest = files.shift();
    if (!oldest) break;
    try {
      fs.unlinkSync(path.join(backupsDir, oldest));
    } catch {
      // Ignore cleanup race.
    }
  }
  return filename;
}

const BACKUP_FILENAME_RE = /^lessons_catalog_[A-Za-z0-9_]+\.json$/;

function listBackupsSync(dataDir) {
  const backupsDir = path.join(dataDir, '.backups');
  if (!fs.existsSync(backupsDir)) return [];
  return fs
    .readdirSync(backupsDir, { withFileTypes: true })
    .filter((ent) => ent.isFile() && ent.name.endsWith('.json'))
    .map((ent) => {
      const fullPath = path.join(backupsDir, ent.name);
      const st = fs.statSync(fullPath);
      let recordCount = null;
      try {
        const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
        if (parsed && parsed.records && typeof parsed.records === 'object') {
          recordCount = Object.keys(parsed.records).length;
        }
      } catch {
        recordCount = null;
      }
      return {
        filename: ent.name,
        size: st.size,
        record_count: recordCount,
        created_at: st.mtime.toISOString()
      };
    })
    .sort((a, b) => b.filename.localeCompare(a.filename));
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    function fail(statusCode, message) {
      if (settled) return;
      settled = true;
      const err = new Error(message);
      err.statusCode = statusCode;
      reject(err);
    }

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        req.pause();
        fail(413, 'Request body exceeds 50 MB limit.');
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('JSON body must be an object.');
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('Malformed JSON request body.');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      err.statusCode = err.statusCode || 400;
      reject(err);
    });
  });
}

export function createLessonsServer(options = {}) {
  const rootDir = path.resolve(options.rootDir || DEFAULT_ROOT_DIR);
  const dataDir = path.resolve(options.dataDir || path.join(rootDir, 'data'));
  const host = String(options.host || '0.0.0.0');
  const requestedPort = Number.isFinite(Number(options.port)) ? Number(options.port) : 8080;
  const maxBackups = options.maxBackups === undefined ? 20 : Math.max(0, Number(options.maxBackups) || 0);

  let writeQueue = Promise.resolve();
  let backupSeq = 0;
  const sseClients = new Set();

  const sseHeartbeat = setInterval(() => {
    for (const client of Array.from(sseClients)) {
      try {
        client.write(': keepalive\n\n');
      } catch {
        sseClients.delete(client);
      }
    }
  }, 25000);
  if (typeof sseHeartbeat.unref === 'function') sseHeartbeat.unref();

  function broadcastSse(eventName, payload) {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of Array.from(sseClients)) {
      try {
        client.write(frame);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  function enqueueWrite(taskFn) {
    const run = writeQueue.then(taskFn, taskFn);
    writeQueue = run.catch(() => {});
    return run;
  }

  const server = http.createServer(async (req, res) => {
    const method = String(req.method || 'GET').toUpperCase();
    let reqUrl;
    try {
      reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    } catch {
      sendJson(res, 400, { ok: false, error: 'Invalid request URL.' });
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(reqUrl.pathname || '/');
    } catch {
      sendJson(res, 400, { ok: false, error: 'Malformed URL encoding.' });
      return;
    }

    // API endpoints
    if (pathname === '/api/lessons/status') {
      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, { ok: false, error: 'Method Not Allowed' }, { Allow: 'GET, HEAD' });
        return;
      }
      const catalog = readCurrentCatalog(dataDir);
      const keys = Object.keys(catalog.records || {});
      const verified = keys.filter((k) => catalog.records[k] && catalog.records[k].status === 'verified').length;
      const payload = {
        ok: true,
        writable: true,
        catalogFile: 'data/lessons_catalog.js',
        generated_at: catalog.generated_at || '',
        linked_folders: catalog.linked_folders || [],
        stats: {
          total: keys.length,
          verified,
          needs_metadata: keys.length - verified
        }
      };
      if (method === 'HEAD') {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'X-Content-Type-Options': 'nosniff'
        });
        res.end();
        return;
      }
      sendJson(res, 200, payload);
      return;
    }

    if (pathname === '/api/lessons/catalog') {
      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, { ok: false, error: 'Method Not Allowed' }, { Allow: 'GET, HEAD' });
        return;
      }
      const catalog = readCurrentCatalog(dataDir);
      if (method === 'HEAD') {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'X-Content-Type-Options': 'nosniff'
        });
        res.end();
        return;
      }
      sendJson(res, 200, {
        ok: true,
        writable: true,
        catalog
      });
      return;
    }

    if (pathname === '/api/lessons/backups') {
      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, { ok: false, error: 'Method Not Allowed' }, { Allow: 'GET, HEAD' });
        return;
      }
      if (method === 'HEAD') {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'X-Content-Type-Options': 'nosniff'
        });
        res.end();
        return;
      }
      sendJson(res, 200, {
        ok: true,
        maxBackups,
        backups: listBackupsSync(dataDir)
      });
      return;
    }

    if (pathname === '/api/lessons/events') {
      if (method !== 'GET') {
        sendJson(res, 405, { ok: false, error: 'Method Not Allowed' }, { Allow: 'GET' });
        return;
      }
      const catalog = readCurrentCatalog(dataDir);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        Pragma: 'no-cache',
        Connection: 'keep-alive',
        'X-Content-Type-Options': 'nosniff'
      });
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      const readyPayload = {
        generated_at: catalog.generated_at || '',
        total: Object.keys(catalog.records || {}).length
      };
      res.write(`event: ready\ndata: ${JSON.stringify(readyPayload)}\n\n`);
      sseClients.add(res);
      const cleanup = () => { sseClients.delete(res); };
      req.on('close', cleanup);
      res.on('close', cleanup);
      return;
    }

    if (pathname === '/api/lessons/baseline') {
      if (method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'Method Not Allowed' }, { Allow: 'POST' });
        return;
      }
      const writeCheck = validateWriteRequest(req);
      if (!writeCheck.ok) {
        sendJson(res, writeCheck.status, { ok: false, error: writeCheck.error });
        return;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { ok: false, error: err.message || 'Bad Request' });
        return;
      }

      const clientId = String(req.headers['x-lessons-client-id'] || (body && body.client_id) || '').trim();
      try {
        const result = await enqueueWrite(async () => {
          createRollingBackupSync(dataDir, maxBackups, ++backupSeq);
          const current = readCurrentCatalog(dataDir);
          const merged = Lessons.mergeSiteBaselineCatalog(current, body);
          const cat = merged.catalog;
          const aiJsonText = JSON.stringify(cat, null, 2) + '\n';
          const jsText = Lessons.buildPortableCatalogJs(cat.records, {
            baseUncPath: cat.base_unc_path,
            generatedAt: cat.generated_at,
            schema_version: cat.schema_version,
            stats: cat.stats,
            deleted_tombstones: cat.deleted_tombstones,
            linked_folders: cat.linked_folders
          });
          writeFileAtomicSync(path.join(dataDir, 'lessons_catalog_ai.json'), aiJsonText);
          writeFileAtomicSync(path.join(dataDir, 'lessons_catalog.js'), jsText);
          return merged;
        });

        broadcastSse('baseline_updated', {
          generated_at: result.catalog.generated_at || '',
          total: result.stats.total,
          verified: result.stats.verified,
          client_id: clientId
        });

        sendJson(res, 200, {
          ok: true,
          writable: true,
          catalogFile: 'data/lessons_catalog.js',
          catalog: result.catalog,
          stats: result.stats
        });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err.message || 'Failed writing site baseline.' });
      }
      return;
    }

    if (pathname === '/api/lessons/backups/restore') {
      if (method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'Method Not Allowed' }, { Allow: 'POST' });
        return;
      }
      const writeCheck = validateWriteRequest(req);
      if (!writeCheck.ok) {
        sendJson(res, writeCheck.status, { ok: false, error: writeCheck.error });
        return;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { ok: false, error: err.message || 'Bad Request' });
        return;
      }
      const filename = String((body && body.filename) || '').trim();
      if (!BACKUP_FILENAME_RE.test(filename)) {
        sendJson(res, 400, { ok: false, error: 'Invalid backup snapshot filename.' });
        return;
      }
      const backupPath = path.join(dataDir, '.backups', filename);
      if (!fs.existsSync(backupPath)) {
        sendJson(res, 404, { ok: false, error: 'Backup snapshot not found.' });
        return;
      }
      const clientId = String(req.headers['x-lessons-client-id'] || (body && body.client_id) || '').trim();
      try {
        const result = await enqueueWrite(async () => {
          const parsed = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
          createRollingBackupSync(dataDir, maxBackups, ++backupSeq);
          const cat = Lessons.normalizeCatalog(parsed);
          cat.generated_at = new Date().toISOString();
          const recKeys = Object.keys(cat.records || {});
          const verified = recKeys.filter((k) => cat.records[k] && cat.records[k].status === 'verified').length;
          const stats = { total: recKeys.length, verified, needs_metadata: recKeys.length - verified };
          cat.stats = stats;
          const aiJsonText = JSON.stringify(cat, null, 2) + '\n';
          const jsText = Lessons.buildPortableCatalogJs(cat.records, {
            baseUncPath: cat.base_unc_path,
            generatedAt: cat.generated_at,
            schema_version: cat.schema_version,
            stats,
            deleted_tombstones: cat.deleted_tombstones,
            linked_folders: cat.linked_folders
          });
          writeFileAtomicSync(path.join(dataDir, 'lessons_catalog_ai.json'), aiJsonText);
          writeFileAtomicSync(path.join(dataDir, 'lessons_catalog.js'), jsText);
          return { catalog: cat, stats, backups: listBackupsSync(dataDir) };
        });

        broadcastSse('baseline_updated', {
          action: 'restore_backup',
          restored_from: filename,
          generated_at: result.catalog.generated_at || '',
          total: result.stats.total,
          verified: result.stats.verified,
          client_id: clientId
        });

        sendJson(res, 200, {
          ok: true,
          restored_from: filename,
          catalog: result.catalog,
          stats: result.stats,
          backups: result.backups
        });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err.message || 'Failed restoring backup snapshot.' });
      }
      return;
    }

    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
      res.end('Method Not Allowed');
      return;
    }

    // Serve live baseline catalog JS with no-store + HTTP-only LESSONS_SITE_API marker
    if (pathname === '/data/lessons_catalog.js') {
      const diskJsPath = path.join(dataDir, 'lessons_catalog.js');
      let jsContent;
      if (fs.existsSync(diskJsPath)) {
        jsContent = fs.readFileSync(diskJsPath, 'utf8');
      } else {
        const cat = readCurrentCatalog(dataDir);
        jsContent = Lessons.buildPortableCatalogJs(cat.records, {
          baseUncPath: cat.base_unc_path,
          generatedAt: cat.generated_at,
          schema_version: cat.schema_version,
          stats: cat.stats,
          deleted_tombstones: cat.deleted_tombstones,
          linked_folders: cat.linked_folders
        });
      }
      const apiMarker = '\nwindow.LESSONS_SITE_API = { writable: true, baseUrl: "./api/lessons", catalogFile: "data/lessons_catalog.js" };\n';
      const body = jsContent + apiMarker;
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        Pragma: 'no-cache',
        'X-Content-Type-Options': 'nosniff'
      });
      if (method === 'HEAD') res.end();
      else res.end(body);
      return;
    }

    if (pathname === '/data/lessons_catalog_ai.json') {
      const cat = readCurrentCatalog(dataDir);
      const body = fs.existsSync(path.join(dataDir, 'lessons_catalog_ai.json'))
        ? fs.readFileSync(path.join(dataDir, 'lessons_catalog_ai.json'), 'utf8')
        : (JSON.stringify(cat, null, 2) + '\n');
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        Pragma: 'no-cache',
        'X-Content-Type-Options': 'nosniff'
      });
      if (method === 'HEAD') res.end();
      else res.end(body);
      return;
    }

    // Strict static path resolution inside rootDir (block dotfile/dot-directory access too)
    const defaultRel = fs.existsSync(path.join(rootDir, 'DLA MilSpec Finder.html'))
      ? 'DLA MilSpec Finder.html'
      : 'index.html';
    const relPath = pathname === '/' ? defaultRel : pathname.replace(/^\/+/, '');
    if (relPath.split(/[\\/]+/).some((seg) => seg.startsWith('.'))) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }
    const filePath = path.resolve(rootDir, relPath);
    if (!filePath.startsWith(rootDir + path.sep) && filePath !== rootDir) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff'
    });
    if (method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });

  async function start() {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(requestedPort, host, () => {
        server.off('error', reject);
        resolve();
      });
    });
    const addr = server.address();
    return {
      host: (addr && typeof addr === 'object' ? addr.address : host) || host,
      port: (addr && typeof addr === 'object' ? addr.port : requestedPort) || requestedPort
    };
  }

  async function close() {
    clearInterval(sseHeartbeat);
    await writeQueue.catch(() => {});
    for (const client of Array.from(sseClients)) {
      try {
        client.end();
      } catch {
        // Ignore already-closed SSE socket errors.
      }
    }
    sseClients.clear();
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    if (!server.listening) return;
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return {
    server,
    rootDir,
    dataDir,
    start,
    close
  };
}

function getLanIpv4Addresses() {
  const ifaces = os.networkInterfaces();
  const out = [];
  Object.keys(ifaces).forEach((name) => {
    for (const info of ifaces[name] || []) {
      if (info && info.family === 'IPv4' && !info.internal) {
        out.push(info.address);
      }
    }
  });
  return out;
}

function parseCliArgs(argv) {
  const out = { host: '0.0.0.0', port: 8080, dataDir: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port' && argv[i + 1]) {
      out.port = Number(argv[++i]) || 8080;
    } else if (arg === '--host' && argv[i + 1]) {
      out.host = String(argv[++i]);
    } else if (arg === '--data-dir' && argv[i + 1]) {
      out.dataDir = String(argv[++i]);
    }
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opts = parseCliArgs(process.argv.slice(2));
  const srv = createLessonsServer({
    rootDir: DEFAULT_ROOT_DIR,
    dataDir: opts.dataDir || path.join(DEFAULT_ROOT_DIR, 'data'),
    host: opts.host,
    port: opts.port
  });
  srv.start().then(({ port }) => {
    const lanIps = getLanIpv4Addresses();
    console.log('');
    console.log('Lessons Learned & DLA Mil-Spec Site Server running (auto-saving to data/lessons_catalog.js):');
    console.log(`  Local  : http://localhost:${port}/lessons-learned.html`);
    console.log(`  Finder : http://localhost:${port}/DLA%20MilSpec%20Finder.html`);
    for (const ip of lanIps) {
      console.log(`  Team   : http://${ip}:${port}/lessons-learned.html`);
    }
    console.log('');
    console.log('Press Ctrl+C to stop.');
  }).catch((err) => {
    console.error('Failed to start Lessons Learned server:', err);
    process.exit(1);
  });
}
