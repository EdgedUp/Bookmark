'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const rootDir = path.resolve(__dirname, '..');
const Lessons = require(path.join(rootDir, 'DLA MilSpec Finder_files', 'lessons-learned.js'));

test('LessonsLearned removes SHA-256 APIs and generates deterministic 32-hex FNV-128 IDs', () => {
  assert.equal(Lessons.sha256Bytes, undefined);
  assert.equal(Lessons.computeFileSha256, undefined);
  assert.equal(typeof Lessons.fnv128Hex, 'function');

  const samples = [
    '',
    'hello world',
    'MIL-STD-883 TM 1019 ELDRS bipolar op-amp test fixture 🚀',
    'a'.repeat(512)
  ];
  const seen = new Set();
  for (const s of samples) {
    const id1 = Lessons.fnv128Hex(s);
    const id2 = Lessons.fnv128Hex(s);
    assert.match(id1, /^[0-9a-f]{32}$/);
    assert.equal(id1, id2);
    assert.equal(seen.has(id1), false);
    seen.add(id1);
  }
});

test('LessonsLearned normalizes, searches extracted_text, generates AI prompts, and parses AI JSON responses', () => {
  const aiJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'data', 'lessons_catalog_ai.json'), 'utf8'));
  const jsText = fs.readFileSync(path.join(rootDir, 'data', 'lessons_catalog.js'), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(jsText, sandbox);
  assert.ok(sandbox.window.LESSONS_CATALOG);
  assert.equal(JSON.stringify(sandbox.window.LESSONS_CATALOG.records), JSON.stringify(aiJson.records));

  const cat = Lessons.normalizeCatalog(sandbox.window.LESSONS_CATALOG);
  const all = Object.values(cat.records);
  assert.equal(all.length, 3);
  assert.equal(all.filter((r) => r.status === 'verified').length, 2);
  assert.equal(all.filter((r) => r.status === 'needs_metadata').length, 1);

  // Full-text match inside docx extracted_text
  const pindHits = Lessons.filterLessons(cat.records, { query: 'solder balls' });
  assert.equal(pindHits.length, 1);
  assert.equal(pindHits[0].filename, 'PIND_Loose_Particle_Screening_Note_RevB.docx');
  const snippet = Lessons.findTextSnippet(pindHits[0], 'solder balls');
  assert.ok(snippet);
  assert.equal(snippet.slide_or_page, 2);
  assert.match(snippet.excerpt, /solder balls/i);

  // Multi-facet filtering
  const catHits = Lessons.filterLessons(cat.records, { category: 'Reliability', fileType: 'pdf' });
  assert.equal(catHits.length, 1);
  assert.equal(catHits[0].program_or_system, 'LEO Sun-Sync Payload');

  // Prompt & fenced JSON parsing
  const prompt = Lessons.buildAiPrompt(pindHits[0]);
  assert.match(prompt, /TM 2020/);
  assert.match(prompt, /extracted_text|Slide \/ Page Text/i);

  const parsedAi = Lessons.parseAiMetadataResponse([
    'Here is your enriched metadata:',
    '```json',
    '{',
    '  "title": "Hermetic Hybrid PIND Solder Ball Screening",',
    '  "category": "Test",',
    '  "program_or_system": "Flight DC-DC Converter",',
    '  "topic_or_component": "MIL-STD-883 TM 2020 PIND",',
    '  "root_cause": "Loose Sn63Pb37 solder balls trapped inside hermetic cavity.",',
    '  "key_takeaway": "Run 5-pass PIND with co-test radiography before lid seal qualification.",',
    '  "ai_summary": "Summary text.",',
    '  "tags": ["pind", "tm-2020", "solder-balls", "pind"]',
    '}',
    '```'
  ].join('\n'));
  assert.equal(parsedAi.title, 'Hermetic Hybrid PIND Solder Ball Screening');
  assert.equal(parsedAi.category, 'Test');
  assert.deepEqual(parsedAi.tags, ['pind', 'tm-2020', 'solder-balls']);
  assert.equal(parsedAi.status, 'verified');

  // UNC builder & contribution helpers
  assert.equal(
    Lessons.buildUncPath('\\\\fileserver\\Engineering\\Presentations\\', 'Failure_Analysis/Deck.pptx'),
    '\\\\fileserver\\Engineering\\Presentations\\Failure_Analysis\\Deck.pptx'
  );
  const contribName = Lessons.buildContributionFilename(pindHits[0].file_hash, new Date('2026-12-08T14:55:00Z'));
  assert.equal(contribName, `${pindHits[0].file_hash}_20261208T145500Z.json`);
  const payload = Lessons.buildContributionPayload(pindHits[0], parsedAi);
  assert.equal(payload.file_hash, pindHits[0].file_hash);
  assert.equal(payload.status, 'verified');
});

test('Python lessons_indexer.py extracts reordered PPTX/.rels/DOCX/PDF, syncs relative_path contributions, and routes _processed vs _unmatched', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lessons-indexer-'));
  const srcDir = path.join(tmpRoot, 'Presentations');
  const subFa = path.join(srcDir, 'Failure_Analysis');
  const contribDir = path.join(srcDir, '_contributions');
  const outDir = path.join(tmpRoot, 'data');
  fs.mkdirSync(subFa, { recursive: true });
  fs.mkdirSync(contribDir, { recursive: true });

  const pptxPath = path.join(subFa, 'Sample_Capacitor_Flex.pptx');
  const docxPath = path.join(srcDir, 'Sample_Wirebond_Note.docx');
  const pdfPath = path.join(srcDir, 'Sample_Spec.pdf');
  const lockPath = path.join(subFa, '~$LockedDraft.pptx');

  try {
    // Use Python stdlib zipfile to build valid .pptx (with reordered slides & remapped notes .rels), .docx, and minimal .pdf fixtures
    const pyFixtureScript = `
import sys, zipfile
from pathlib import Path

pptx_path, docx_path, pdf_path, lock_path = [Path(p) for p in sys.argv[1:5]]

with zipfile.ZipFile(pptx_path, "w") as z:
    z.writestr("ppt/presentation.xml", '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="257" r:id="rId2"/><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>')
    z.writestr("ppt/_rels/presentation.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/></Relationships>')
    z.writestr("ppt/slides/slide1.xml", '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Mandate router depaneling under 500 microstrain.</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>')
    z.writestr("ppt/slides/_rels/slide1.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdN1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide9.xml"/></Relationships>')
    z.writestr("ppt/slides/slide2.xml", '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>MLCC Flex Cracking Case Study</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>')
    z.writestr("ppt/notesSlides/notesSlide9.xml", '<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Verify with strain gauge prior to MRB closure.</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>')

with zipfile.ZipFile(docx_path, "w") as z:
    z.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Wirebond Ball Shear Anomaly Report Page 1</w:t></w:r><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:r><w:t>TM 2023 ball shear pass floor reached on Gold-Aluminum intermetallics.</w:t></w:r></w:p></w:body></w:document>')

pdf_path.write_bytes(b"%PDF-1.4\\n1 0 obj\\n<<>>\\nendobj\\ntrailer\\n<<>>\\n%%EOF\\n")
lock_path.write_bytes(b"temp lock file that must be ignored")
`;
    execFileSync('python3', ['-c', pyFixtureScript, pptxPath, docxPath, pdfPath, lockPath], { stdio: 'pipe' });

    const indexerPath = path.join(rootDir, 'scripts', 'lessons_indexer.py');
    const uncBase = '\\\\fileserver\\Engineering\\Presentations';

    // Run #1: fresh index
    execFileSync(
      'python3',
      [indexerPath, '--source', srcDir, '--unc-base', uncBase, '--output-dir', outDir, '--contributions-dir', contribDir],
      { stdio: 'pipe' }
    );

    const cat1 = JSON.parse(fs.readFileSync(path.join(outDir, 'lessons_catalog_ai.json'), 'utf8'));
    assert.equal(Object.keys(cat1.records).length, 3, 'Must index exactly 3 files and skip ~$ lock file');
    const pptxRec1 = Object.values(cat1.records).find((r) => r.filename === 'Sample_Capacitor_Flex.pptx');
    const docxRec1 = Object.values(cat1.records).find((r) => r.filename === 'Sample_Wirebond_Note.docx');
    const pptxHash = pptxRec1.file_hash;

    assert.ok(pptxRec1);
    assert.match(pptxHash, /^[0-9a-f]{32}$/);
    assert.equal(pptxRec1.status, 'needs_metadata');
    assert.equal(pptxRec1.unc_path, '\\\\fileserver\\Engineering\\Presentations\\Failure_Analysis\\Sample_Capacitor_Flex.pptx');
    assert.equal(pptxRec1.extracted_text.length, 2);
    // slide2.xml was placed first in presentation.xml sldIdLst
    assert.equal(pptxRec1.extracted_text[0].slide_or_page, 1);
    assert.match(pptxRec1.extracted_text[0].text, /MLCC Flex Cracking Case Study/);
    // slide1.xml was placed second and maps to notesSlide9.xml via slide1.xml.rels
    assert.equal(pptxRec1.extracted_text[1].slide_or_page, 2);
    assert.match(pptxRec1.extracted_text[1].text, /Mandate router depaneling/);
    assert.match(pptxRec1.extracted_text[1].text, /Speaker Notes.*strain gauge/);

    assert.ok(docxRec1);
    assert.equal(docxRec1.extracted_text.length, 2);
    assert.match(docxRec1.extracted_text[1].text, /TM 2023 ball shear/);

    // Drop browser-fast-ID contribution JSON (different file_hash, matched by relative_path) + unmatched JSON + move/rename PPTX
    const browserFastId = Lessons.computeFastFileId({ name: 'Sample_Wirebond_Note.docx', size: 123, lastModified: 456 }, 'Sample_Wirebond_Note.docx');
    const browserContribFile = path.join(contribDir, `${browserFastId}_20261208T150000Z.json`);
    fs.writeFileSync(browserContribFile, JSON.stringify({
      file_hash: browserFastId,
      filename: 'Sample_Wirebond_Note.docx',
      relative_path: 'Sample_Wirebond_Note.docx',
      title: 'Wirebond Ball Shear Floor',
      category: 'Test',
      severity: 'major',
      affected_specs: ['MIL-STD-883 TM 2023'],
      review_check: 'Verify ball shear Cpk >= 1.33.',
      status: 'verified'
    }, null, 2));

    const pptxContribFile = path.join(contribDir, `${pptxHash}_20261208T150100Z.json`);
    fs.writeFileSync(pptxContribFile, JSON.stringify({
      file_hash: pptxHash,
      title: 'Verified Flex Crack Rule',
      category: 'Failure Analysis',
      program_or_system: 'Avionics Deck',
      key_takeaway: 'Mandate rotary depaneling under 500 microstrain.',
      tags: ['mlcc', 'flex-crack'],
      contributor: 'Eng QA',
      status: 'verified'
    }, null, 2));

    const unmatchedContribFile = path.join(contribDir, 'orphan_12345678.json');
    fs.writeFileSync(unmatchedContribFile, JSON.stringify({
      file_hash: 'deadbeef'.repeat(4),
      filename: 'Deleted_Or_Missing_File.pptx',
      relative_path: 'Missing/Deleted_Or_Missing_File.pptx',
      title: 'Missing Deck',
      status: 'verified'
    }, null, 2));

    const renamedPptx = path.join(srcDir, 'Moved_Capacitor_Flex_Rev2.pptx');
    fs.renameSync(pptxPath, renamedPptx);

    // Run #2: merge contributions, retain metadata across moved/renamed PPTX via text match, and route _processed vs _unmatched
    execFileSync(
      'python3',
      [indexerPath, '--source', srcDir, '--unc-base', uncBase, '--output-dir', outDir, '--contributions-dir', contribDir],
      { stdio: 'pipe' }
    );

    const cat2 = JSON.parse(fs.readFileSync(path.join(outDir, 'lessons_catalog_ai.json'), 'utf8'));
    const pptxRec2 = cat2.records[pptxHash];
    assert.ok(pptxRec2);
    assert.equal(pptxRec2.status, 'verified');
    assert.equal(pptxRec2.title, 'Verified Flex Crack Rule');
    assert.equal(pptxRec2.filename, 'Moved_Capacitor_Flex_Rev2.pptx');
    assert.equal(pptxRec2.relative_path, 'Moved_Capacitor_Flex_Rev2.pptx');
    assert.equal(pptxRec2.unc_path, '\\\\fileserver\\Engineering\\Presentations\\Moved_Capacitor_Flex_Rev2.pptx');
    assert.deepEqual(pptxRec2.tags, ['mlcc', 'flex-crack']);

    const docxRec2 = cat2.records[docxRec1.file_hash];
    assert.ok(docxRec2);
    assert.equal(docxRec2.status, 'verified');
    assert.equal(docxRec2.title, 'Wirebond Ball Shear Floor');
    assert.equal(docxRec2.severity, 'major');
    assert.deepEqual(docxRec2.affected_specs, ['MIL-STD-883 TM 2023']);
    assert.equal(docxRec2.review_check, 'Verify ball shear Cpk >= 1.33.');

    assert.equal(fs.existsSync(pptxContribFile), false);
    assert.equal(fs.existsSync(browserContribFile), false);
    assert.equal(fs.existsSync(unmatchedContribFile), false);
    assert.equal(fs.existsSync(path.join(contribDir, '_processed', path.basename(pptxContribFile))), true);
    assert.equal(fs.existsSync(path.join(contribDir, '_processed', path.basename(browserContribFile))), true);
    assert.equal(fs.existsSync(path.join(contribDir, '_unmatched', path.basename(unmatchedContribFile))), true);

    const jsCompiled = fs.readFileSync(path.join(outDir, 'lessons_catalog.js'), 'utf8');
    const jsSandbox = { window: {} };
    vm.runInNewContext(jsCompiled, jsSandbox);
    assert.equal(jsSandbox.window.LESSONS_CATALOG.records[pptxHash].title, 'Verified Flex Crack Rule');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('LessonsLearned extractRelativePathsFromFileList normalizes subfolder vs drive-root inputs and skips Windows system dirs', () => {
  const subfolderItems = Lessons.extractRelativePathsFromFileList([
    { name: 'Deck.pptx', webkitRelativePath: 'Presentations/FA/Deck.pptx' },
    { name: 'Note.docx', webkitRelativePath: 'Presentations/Note.docx' },
    { name: 'Ignore.txt', webkitRelativePath: 'Presentations/Ignore.txt' },
    { name: '~$Lock.pptx', webkitRelativePath: 'Presentations/FA/~$Lock.pptx' }
  ]);
  assert.deepEqual(
    subfolderItems.map((i) => i.relPath),
    ['FA/Deck.pptx', 'Note.docx']
  );

  const driveRootItems = Lessons.extractRelativePathsFromFileList([
    { name: 'RootDeck.pptx', webkitRelativePath: 'F:\\RootDeck.pptx' },
    { name: 'RootPdf.pdf', webkitRelativePath: 'F:/RootPdf.pdf' },
    { name: 'SubDeck.pptx', webkitRelativePath: 'Failure_Analysis/SubDeck.pptx' },
    { name: 'Trashed.pptx', webkitRelativePath: '$RECYCLE.BIN/Trashed.pptx' },
    { name: 'SysVol.pdf', webkitRelativePath: 'System Volume Information/SysVol.pdf' },
    { name: 'Recycler.pdf', webkitRelativePath: 'RECYCLER/Old.pdf' },
    { name: 'Contrib.pdf', webkitRelativePath: '_contributions/Draft.pdf' },
    { name: '~$Temp.docx', webkitRelativePath: 'Failure_Analysis/~$Temp.docx' }
  ]);
  assert.deepEqual(
    driveRootItems.map((i) => i.relPath),
    ['RootDeck.pptx', 'RootPdf.pdf', 'Failure_Analysis/SubDeck.pptx']
  );
});

test('LessonsLearned buildFileUrl and resolveOpenAction handle UNC, drive letters, HTTP URLs, unsafe URIs, and scan/protocol modes', () => {
  assert.equal(Lessons.getMimeTypeForFileType('pdf'), 'application/pdf');
  assert.equal(
    Lessons.getMimeTypeForFileType('.pptx'),
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  );
  assert.equal(
    Lessons.getMimeTypeForFileType('docx'),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );

  assert.equal(
    Lessons.buildFileUrl('\\\\fileserver\\Engineering\\Presentations\\Folder #1\\Deck 2.pptx'),
    'file://fileserver/Engineering/Presentations/Folder%20%231/Deck%202.pptx'
  );
  assert.equal(
    Lessons.buildFileUrl('f:\\Presentations\\My Deck.pdf'),
    'file:///F:/Presentations/My%20Deck.pdf'
  );
  assert.equal(
    Lessons.buildFileUrl('/mnt/share/Reliability/Guide.pdf'),
    'file:///mnt/share/Reliability/Guide.pdf'
  );
  assert.equal(
    Lessons.buildFileUrl('https://sharepoint.corp.local/sites/EEE/Deck.pptx'),
    'https://sharepoint.corp.local/sites/EEE/Deck.pptx'
  );
  assert.equal(Lessons.buildFileUrl('javascript:alert(1)'), '');
  assert.equal(Lessons.buildFileUrl('data:text/html,<script>'), '');
  assert.equal(Lessons.buildFileUrl('relative/path.pptx'), '');

  const pdfRec = {
    file_hash: 'a'.repeat(64),
    file_type: 'pdf',
    unc_path: '\\\\fileserver\\Engineering\\Presentations\\Guide.pdf'
  };
  assert.equal(
    Lessons.resolveOpenAction(pdfRec, { hasLiveFile: true, pageProtocol: 'https:' }).mode,
    'live_blob'
  );
  assert.equal(
    Lessons.resolveOpenAction(pdfRec, { hasLiveFile: true, pageProtocol: 'https:' }).label,
    'Open PDF ↗'
  );
  assert.equal(
    Lessons.resolveOpenAction(
      { file_type: 'pptx', unc_path: 'https://intranet.example.com/Deck.pptx' },
      { hasLiveFile: false, pageProtocol: 'https:' }
    ).mode,
    'http_url'
  );
  const fileProtoAction = Lessons.resolveOpenAction(pdfRec, { hasLiveFile: false, pageProtocol: 'file:' });
  assert.equal(fileProtoAction.mode, 'file_url');
  assert.equal(fileProtoAction.url, 'file://fileserver/Engineering/Presentations/Guide.pdf');

  const httpUncAction = Lessons.resolveOpenAction(pdfRec, { hasLiveFile: false, pageProtocol: 'https:' });
  assert.equal(httpUncAction.mode, 'copy_guided');
  assert.equal(httpUncAction.label, 'Open File');
});

test('LessonsLearned formatSavedFolderLabel, ensureDirectoryPermission, and createHandleStore work safely across edge cases', async () => {
  assert.equal(Lessons.formatSavedFolderLabel(''), 'Rescan Saved Folder');
  assert.equal(Lessons.formatSavedFolderLabel('FA_Presentations'), 'Rescan "FA_Presentations"');
  assert.equal(Lessons.formatSavedFolderLabel('Very_Long_Share_Folder_Name_Here'), 'Rescan "Very_Long_Share_Folde…"');

  assert.deepEqual(await Lessons.ensureDirectoryPermission(null), { granted: false, mode: 'denied' });
  assert.deepEqual(await Lessons.ensureDirectoryPermission({ name: 'StubDir' }), { granted: true, mode: 'readwrite' });
  assert.deepEqual(
    await Lessons.ensureDirectoryPermission({
      queryPermission: async ({ mode }) => (mode === 'readwrite' ? 'granted' : 'prompt')
    }),
    { granted: true, mode: 'readwrite' }
  );
  assert.deepEqual(
    await Lessons.ensureDirectoryPermission({
      queryPermission: async () => 'prompt',
      requestPermission: async ({ mode }) => (mode === 'readwrite' ? 'granted' : 'denied')
    }),
    { granted: true, mode: 'readwrite' }
  );
  assert.deepEqual(
    await Lessons.ensureDirectoryPermission({
      queryPermission: async () => 'prompt',
      requestPermission: async ({ mode }) => (mode === 'read' ? 'granted' : 'denied')
    }),
    { granted: true, mode: 'read' }
  );
  assert.deepEqual(
    await Lessons.ensureDirectoryPermission({
      queryPermission: async () => { throw new Error('SecurityError'); },
      requestPermission: async () => 'denied'
    }),
    { granted: false, mode: 'denied' }
  );

  // Missing indexedDB degrades safely
  const noopStore = Lessons.createHandleStore(null);
  assert.equal(await noopStore.save({ name: 'X' }), false);
  assert.equal(await noopStore.load(), null);
  assert.equal(await noopStore.clear(), false);

  // Fake IDB supporting save / load / clear
  const memDb = new Map();
  const fakeIdb = {
    open() {
      const req = {};
      queueMicrotask(() => {
        const db = {
          objectStoreNames: { contains: () => true },
          close: () => {},
          transaction() {
            const tx = {};
            const objStore = {
              put(val, key) {
                memDb.set(key, val);
                queueMicrotask(() => tx.oncomplete && tx.oncomplete());
                return {};
              },
              get(key) {
                const gReq = { result: memDb.get(key) };
                queueMicrotask(() => gReq.onsuccess && gReq.onsuccess());
                return gReq;
              },
              delete(key) {
                memDb.delete(key);
                queueMicrotask(() => tx.oncomplete && tx.oncomplete());
                return {};
              }
            };
            tx.objectStore = () => objStore;
            return tx;
          }
        };
        req.result = db;
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
  const store = Lessons.createHandleStore(fakeIdb);
  const fakeHandle = { name: 'Engineering_Decks' };
  assert.equal(await store.save(fakeHandle), true);
  assert.equal(await store.load(), fakeHandle);
  assert.equal(await store.clear(), true);
  assert.equal(await store.load(), null);

  // DataCloneError during put resolves false cleanly
  const cloneFailIdb = {
    open() {
      const req = {};
      queueMicrotask(() => {
        req.result = {
          objectStoreNames: { contains: () => true },
          close: () => {},
          transaction() {
            return {
              objectStore() {
                return {
                  put() { throw new Error('DataCloneError'); }
                };
              }
            };
          }
        };
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
  const failingStore = Lessons.createHandleStore(cloneFailIdb);
  assert.equal(await failingStore.save({ fn: () => {} }), false);
});

function crc32Bytes(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc & 1) ? ((crc >>> 1) ^ 0xedb88320) : (crc >>> 1);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeTestZip(entries) {
  const zlib = require('node:zlib');
  const localChunks = [];
  const cdChunks = [];
  let offset = 0;
  for (const ent of entries) {
    const raw = Buffer.from(ent.content, 'utf8');
    const comp = ent.store ? raw : zlib.deflateRawSync(raw);
    const method = ent.store ? 0 : 8;
    const crc = crc32Bytes(raw);
    const nameBuf = Buffer.from(ent.name, 'utf8');

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(comp.length, 18);
    lfh.writeUInt32LE(raw.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    localChunks.push(lfh, nameBuf, comp);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(comp.length, 20);
    cdh.writeUInt32LE(raw.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt32LE(offset, 42);
    cdChunks.push(cdh, nameBuf);

    offset += 30 + nameBuf.length + comp.length;
  }
  const cdBuf = Buffer.concat(cdChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...localChunks, cdBuf, eocd]));
}

test('LessonsLearned in-browser PPTX & DOCX ZIP/XML extractors handle slides, speaker notes, pages, entities & corrupt bytes', async () => {
  const pptxBytes = makeTestZip([
    {
      name: 'ppt/slides/slide1.xml',
      content: '<p:sld><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Thermal cycling &amp; solder fatigue</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>'
    },
    {
      name: 'ppt/notesSlides/notesSlide1.xml',
      content: '<p:notes><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Keep &lt;500 &#181;strain on MLCC pads.</a:t></a:r></a:p><a:p><a:r><a:t>1</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>'
    },
    {
      name: 'ppt/slides/slide2.xml',
      store: true,
      content: '<p:sld><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Slide Two Findings</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>'
    }
  ]);

  const slides = await Lessons.extractPptxTextFromBytes(pptxBytes);
  assert.equal(slides.length, 2);
  assert.equal(slides[0].slide_or_page, 1);
  assert.match(slides[0].text, /Thermal cycling & solder fatigue/);
  assert.match(slides[0].text, /\[Speaker Notes\] Keep <500 µstrain on MLCC pads\./);
  assert.equal(slides[1].slide_or_page, 2);
  assert.match(slides[1].text, /Slide Two Findings/);

  const docxBytes = makeTestZip([
    {
      name: 'word/document.xml',
      content: '<w:document><w:body><w:p><w:r><w:t>Page 1 PIND Spec</w:t></w:r></w:p><w:br w:type="page"/><w:p><w:r><w:t>Page 2TM 2020 Result</w:t></w:r></w:p></w:body></w:document>'
    }
  ]);
  const docPages = await Lessons.extractDocxTextFromBytes(docxBytes);
  assert.equal(docPages.length, 2);
  assert.match(docPages[0].text, /Page 1 PIND Spec/);
  assert.match(docPages[1].text, /Page 2TM 2020 Result/);

  // Non-ZIP / truncated bytes fail gracefully with []
  assert.deepEqual(await Lessons.extractPptxTextFromBytes(new Uint8Array([1, 2, 3, 4])), []);
  assert.deepEqual(await Lessons.extractDocxTextFromBytes(new Uint8Array([])), []);
});

test('LessonsLearned AI batch parser, planner, placeholder UNC detection, sorting, and CSV/Markdown exports work cleanly', () => {
  assert.equal(Lessons.isPlaceholderUncBase('\\\\fileserver\\Engineering\\Presentations'), true);
  assert.equal(Lessons.isPlaceholderUncBase('\\\\FILESERVER\\Engineering\\Presentations\\'), true);
  assert.equal(Lessons.isPlaceholderUncBase(''), true);
  assert.equal(Lessons.isPlaceholderUncBase('C:\\Users\\Alice\\Downloads'), false);
  assert.equal(Lessons.isPlaceholderUncBase('\\\\corp-nas\\eng\\Presentations'), false);

  const hashA = 'a'.repeat(64);
  const hashB = 'b'.repeat(64);
  const stateMap = {
    [hashA]: Lessons.normalizeRecord({ file_hash: hashA, filename: 'Alpha.pptx', relative_path: 'Alpha.pptx', category: 'Test', modified_date: '2026-01-01T00:00:00Z', status: 'needs_metadata' }),
    [hashB]: Lessons.normalizeRecord({ file_hash: hashB, filename: 'Zulu.pdf', relative_path: 'Sub/Zulu.pdf', category: 'Design', modified_date: '2026-12-01T00:00:00Z', key_takeaway: '=SUM(1,2)', status: 'verified' })
  };

  const rawBatch = '```json\n' + JSON.stringify({
    records: {
      [hashA]: { title: 'Updated Alpha Title', category: 'Reliability', key_takeaway: 'Mandate screening.', tags: ['eldrs', 'tid'] },
      ['f'.repeat(64)]: { title: 'Unknown File', key_takeaway: 'Ignore' }
    }
  }) + '\n```';
  const parsed = Lessons.parseAiBatchResponse(rawBatch);
  assert.equal(parsed.length, 2);
  const plan = Lessons.planAiBatchImport(parsed, stateMap);
  assert.equal(plan.matched.length, 1);
  assert.equal(plan.unmatched.length, 1);
  assert.equal(plan.matched[0].nextRecord.title, 'Updated Alpha Title');
  assert.equal(plan.matched[0].nextRecord.status, 'verified');

  // Array format matching by filename
  const arrParsed = Lessons.parseAiBatchResponse(JSON.stringify([{ filename: 'Zulu.pdf', contributor: 'Eng Team' }]));
  const arrPlan = Lessons.planAiBatchImport(arrParsed, stateMap);
  assert.equal(arrPlan.matched.length, 1);
  assert.equal(arrPlan.matched[0].file_hash, hashB);
  assert.equal(arrPlan.matched[0].nextRecord.contributor, 'Eng Team');

  // Sort orders
  assert.equal(Lessons.filterLessons(stateMap, { sortBy: 'needs_first' })[0].file_hash, hashA);
  assert.equal(Lessons.filterLessons(stateMap, { sortBy: 'verified_first' })[0].file_hash, hashB);
  assert.equal(Lessons.filterLessons(stateMap, { sortBy: 'newest' })[0].file_hash, hashB);
  assert.equal(Lessons.filterLessons(stateMap, { sortBy: 'title_asc' })[0].file_hash, hashA);
  assert.equal(Lessons.filterLessons(stateMap, { sortBy: 'category' })[0].file_hash, hashB);

  // CSV formula-injection neutralization & Markdown export
  const csv = Lessons.buildLessonsCsv([stateMap[hashB]]);
  assert.match(csv, /"'=SUM\(1,2\)"/);
  const md = Lessons.buildLessonsMarkdown([stateMap[hashA], stateMap[hashB]], { exportedAt: '2026-12-08', query: 'mlcc' });
  assert.match(md, /# Engineering Lessons Learned Brief/);
  assert.match(md, /Active Search Filter:\*\* `mlcc`/);
  assert.match(md, /Alpha/);
});

test('LessonsLearned Windows Copilot export bundle excludes verified items, chunks short IDs, parses JSONL/Markdown/CSV/partial replies & matches fuzzily', () => {
  const h1 = '1'.repeat(64);
  const h2 = '2'.repeat(64);
  const h3 = '3'.repeat(64);
  const stateMap = {
    [h1]: Lessons.normalizeRecord({ file_hash: h1, filename: 'Already_Done.pptx', relative_path: 'Already_Done.pptx', status: 'verified', category: 'Test', key_takeaway: 'Keep done.' }),
    [h2]: Lessons.normalizeRecord({ file_hash: h2, filename: 'B_Capacitor_Flex.pptx', relative_path: 'FA/B_Capacitor_Flex.pptx', status: 'needs_metadata', extracted_text: [{ slide_or_page: 1, text: 'X7R ceramic capacitor cracked after V-score snap.' }] }),
    [h3]: Lessons.normalizeRecord({ file_hash: h3, filename: 'C Wirebond Shear Guide Rev2.pdf', relative_path: 'Wirebond/C Wirebond Shear Guide Rev2.pdf', status: 'needs_metadata' })
  };

  // Unverified-only export chunked (1 per batch, page 0 => B_Capacitor_Flex.pptx)
  // Legacy 'onedrive' mode safely falls back to 'direct_attach' with no server path search in Copilot prompt
  const bundle0 = Lessons.buildCopilotExportBundle(stateMap, {
    location: 'OneDrive > Engineering > Flight_Lessons',
    mode: 'onedrive',
    chunkSize: 1,
    chunkIndex: 0
  });
  assert.equal(bundle0.mode, 'direct_attach');
  assert.equal(bundle0.totalUnverified, 2);
  assert.equal(bundle0.totalChunks, 2);
  assert.equal(bundle0.firstId, 'L001');
  assert.equal(bundle0.items.length, 1);
  assert.equal(bundle0.items[0].record.filename, 'B_Capacitor_Flex.pptx');
  assert.match(bundle0.promptText, /attached the 1 presentation file\(s\)/i);
  assert.doesNotMatch(bundle0.promptText, /OneDrive > Engineering > Flight_Lessons/);
  assert.doesNotMatch(bundle0.promptText, /expected_location=/i);
  assert.match(bundle0.promptText, /\[L001\] filename="B_Capacitor_Flex\.pptx" \(PPTX\)/);
  assert.doesNotMatch(bundle0.promptText, /Already_Done\.pptx/);
  assert.match(bundle0.unverifiedCsv, /OneDrive > Engineering > Flight_Lessons/);
  assert.match(bundle0.unverifiedCsv, /L002/);
  assert.doesNotMatch(bundle0.unverifiedCsv, /Already_Done\.pptx/);

  // Embedded text mode clips large slide payloads
  const bundleEmb = Lessons.buildCopilotExportBundle(stateMap, {
    location: 'C:\\Users\\Alice\\Decks',
    mode: 'embedded_text',
    chunkSize: 10,
    chunkIndex: 0,
    maxCharsPerFile: 25
  });
  assert.match(bundleEmb.promptText, /Extracted Text \(L001\)/);
  assert.match(bundleEmb.promptText, /\.\.\. \[truncated\]/);

  // JSONL with surrounding Copilot prose AND a cut-off incomplete final object
  const truncatedJsonl = [
    'Sure, here is what I found in your OneDrive folder:',
    '```json',
    '{"id":"L001","filename":"B_Capacitor_Flex.pptx","title":"Capacitor Flex Mitigation","category":"Failure Analysis","key_takeaway":"Use router depaneling.","tags":["mlcc"]}',
    '{"id":"L002","title":"Cut off before finishing..."',
    '```'
  ].join('\n');
  const parsedJsonl = Lessons.parseAiBatchResponse(truncatedJsonl);
  assert.equal(parsedJsonl.length, 1);
  const planJsonl = Lessons.planAiBatchImport(parsedJsonl, stateMap, bundle0.shortIdMap);
  assert.equal(planJsonl.matched.length, 1);
  assert.equal(planJsonl.matched[0].matchReason, 'short_id');
  assert.equal(planJsonl.matched[0].file_hash, h2);

  // Markdown table + hash prefix + fuzzy filename stem match (no 64-char hash!)
  const mdReply = [
    '| ID | Filename | Category | Key Takeaway | Tags |',
    '| --- | --- | --- | --- | --- |',
    `| ${h2.slice(0, 10)} | | Design | Mandate 5mm keep-out. | pcb, design |`,
    '| | c_wirebond_shear_guide_rev2.docx | Reliability | Verify 3gf ball shear floor. | wirebond |'
  ].join('\n');
  // Replace ID column with hash header vs filename stem
  const mdParsed = Lessons.parseAiBatchResponse(
    '| File Hash | Filename | Category | Key Takeaway | Tags |\n' +
    '| --- | --- | --- | --- | --- |\n' +
    `| ${h2.slice(0, 10)} | | Design | Mandate 5mm keep-out. | pcb, design |\n` +
    '| | c_wirebond_shear_guide_rev2.docx | Reliability | Verify 3gf ball shear floor. | wirebond |'
  );
  const mdPlan = Lessons.planAiBatchImport(mdParsed, stateMap, bundle0.shortIdMap);
  assert.equal(mdPlan.matched.length, 2);
  assert.equal(mdPlan.matched[0].matchReason, 'hash_prefix');
  assert.equal(mdPlan.matched[1].matchReason, 'filename_stem');
  assert.equal(mdPlan.matched[1].file_hash, h3);

  // CSV batch import
  const csvReply = 'id,title,category,key_takeaway\nL001,"CSV Updated Cap",Test,"Screen every lot."';
  const csvPlan = Lessons.planAiBatchImport(Lessons.parseAiBatchResponse(csvReply), stateMap, bundle0.shortIdMap);
  assert.equal(csvPlan.matched.length, 1);
  assert.equal(csvPlan.matched[0].nextRecord.title, 'CSV Updated Cap');
});

test('LessonsLearned in-browser PDF text extractor handles uncompressed and FlateDecode streams cleanly', async () => {
  const zlib = require('node:zlib');
  const s1 = 'BT /F1 12 Tf (Capacitor Flex Crack Prevention on Avionics PCB) Tj ET';
  const s2Raw = Buffer.from('BT /F1 12 Tf [(MIL-STD-883 ) -120 (TM 1019 ELDRS Screening Test)] TJ ET', 'latin1');
  const s2Comp = zlib.deflateSync(s2Raw);

  const fakePdf = Buffer.concat([
    Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length ' + s1.length + ' >>\nstream\n' + s1 + '\nendstream\nendobj\n', 'latin1'),
    Buffer.from('2 0 obj\n<< /Filter /FlateDecode /Length ' + s2Comp.length + ' >>\nstream\n', 'latin1'),
    s2Comp,
    Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1')
  ]);

  const pages = await Lessons.extractPdfTextFromBytes(new Uint8Array(fakePdf));
  assert.equal(pages.length, 2);
  assert.match(pages[0].text, /Capacitor Flex Crack Prevention on Avionics PCB/);
  assert.match(pages[1].text, /MIL-STD-883\s+TM 1019 ELDRS Screening Test/);

  // Non-PDF / garbage returns [] cleanly
  assert.deepEqual(await Lessons.extractPdfTextFromBytes(new Uint8Array([0, 255, 1, 2])), []);
});

test('LessonsLearned prioritizeExtractedText retains Slide 1, high-signal conclusion/root-cause slides, and final slide within budget', () => {
  const slides = [
    { slide_or_page: 1, text: 'Title: QFN Delamination on Payload PCB Revision B' },
    { slide_or_page: 2, text: 'Agenda and team attendee list ' + 'x'.repeat(180) },
    { slide_or_page: 3, text: 'Background test bench photo metadata ' + 'y'.repeat(180) },
    { slide_or_page: 4, text: 'Root Cause and Corrective Action: Moisture absorption exceeded MSL-3 floor life before reflow.' },
    { slide_or_page: 5, text: 'More raw oscilloscope noise traces ' + 'z'.repeat(180) },
    { slide_or_page: 6, text: 'Final Key Takeaway: Bake boards at 125C for 8 hours before assembly.' }
  ];

  const prioritized = Lessons.prioritizeExtractedText(slides, 290);
  assert.match(prioritized, /\[Slide\/Page 1\] Title: QFN Delamination/);
  assert.match(prioritized, /\[Slide\/Page 4\] Root Cause and Corrective Action/);
  assert.match(prioritized, /\[Slide\/Page 6\] Final Key Takeaway/);
  assert.doesNotMatch(prioritized, /Agenda and team attendee list/);
  assert.match(prioritized, /\.\.\. \[truncated\]$/);
});

test('LessonsLearned buildStagedUploadPromptBundle supports direct_attach, digest_packet, embedded_text, chunking & untagged filtering', () => {
  const s1 = 'a1'.padEnd(64, '0');
  const s2 = 'b2'.padEnd(64, '0');
  const s3 = 'c3'.padEnd(64, '0');
  const staged = [
    Lessons.normalizeRecord({
      file_hash: s1,
      filename: '01_Scan_Only.pdf',
      relative_path: '01_Scan_Only.pdf',
      file_type: 'pdf',
      extracted_text: [],
      status: 'needs_metadata'
    }),
    Lessons.normalizeRecord({
      file_hash: s2,
      filename: '02_MLCC_Cracking.pptx',
      relative_path: '02_MLCC_Cracking.pptx',
      file_type: 'pptx',
      extracted_text: [
        { slide_or_page: 1, text: 'MLCC Flex Crack Study' },
        { slide_or_page: 2, text: 'Conclusion: Switch to soft-termination X7R parts.' }
      ],
      status: 'needs_metadata'
    }),
    Lessons.normalizeRecord({
      file_hash: s3,
      filename: '03_Already_Tagged.docx',
      relative_path: '03_Already_Tagged.docx',
      file_type: 'docx',
      extracted_text: [{ slide_or_page: 1, text: 'Verified wirebond pull rule.' }],
      title: 'Wirebond Pull Rule',
      category: 'Test',
      key_takeaway: 'Enforce 5gf pull minimum.',
      status: 'verified'
    })
  ];

  // Default direct_attach skips verified s3 while keeping total/text counts accurate
  const direct = Lessons.buildStagedUploadPromptBundle(staged, { chunkSize: 2, chunkIndex: 0 });
  assert.equal(direct.totalStaged, 3);
  assert.equal(direct.taggedCount, 1);
  assert.equal(direct.untaggedCount, 2);
  assert.equal(direct.withTextCount, 2);
  assert.equal(direct.withoutTextCount, 1);
  assert.equal(direct.pendingCount, 2);
  assert.equal(direct.mode, 'direct_attach');
  assert.equal(direct.totalChunks, 1);
  assert.equal(direct.items.length, 2);
  assert.match(direct.promptText, /attached the 2 presentation file\(s\)/i);
  assert.match(direct.promptText, /\[L001\] filename="01_Scan_Only\.pdf" \(PDF\)/);
  assert.match(direct.promptText, /\[L002\] filename="02_MLCC_Cracking\.pptx" \(PPTX\)/);
  assert.doesNotMatch(direct.promptText, /03_Already_Tagged\.docx/);

  // Digest packet produces ultra-short prompt + complete digestPacketText with empty-text warning
  const digest = Lessons.buildStagedUploadPromptBundle(staged, { mode: 'digest_packet', chunkSize: 1, chunkIndex: 0 });
  assert.equal(digest.mode, 'digest_packet');
  assert.equal(digest.totalChunks, 2);
  assert.match(digest.promptText, /attached ONE combined text packet file/i);
  assert.match(digest.digestPacketText, /01_Scan_Only\.pdf/);
  assert.match(digest.digestPacketText, /No embedded text extracted locally/i);

  const digestPage2 = Lessons.buildStagedUploadPromptBundle(staged, { mode: 'digest_packet', chunkSize: 1, chunkIndex: 1 });
  assert.equal(digestPage2.firstId, 'L002');
  assert.match(digestPage2.digestPacketText, /Switch to soft-termination X7R parts/);

  // Embedded text mode puts prioritized extracted text inline
  const embedded = Lessons.buildStagedUploadPromptBundle(staged, { mode: 'embedded_text', chunkSize: 5 });
  assert.match(embedded.promptText, /--- Extracted Text \(L002\) ---/);
  assert.match(embedded.promptText, /MLCC Flex Crack Study/);

  // Existing buildCopilotExportBundle also supports direct_attach & digest_packet cleanly
  const hubPacket = Lessons.buildCopilotExportBundle(staged, { mode: 'digest_packet', chunkSize: 5 });
  assert.equal(hubPacket.mode, 'digest_packet');
  assert.match(hubPacket.promptText, /copilot_unverified_batch_1_of_1\.txt/);
  assert.match(hubPacket.digestPacketText, /02_MLCC_Cracking\.pptx/);
});

test('LessonsLearned buildTopicFacetSummary, topic/uncategorized filtering & applyRecordDeletion work cleanly', () => {
  const h1 = 'd1'.padEnd(64, '0');
  const h2 = 'd2'.padEnd(64, '0');
  const h3 = 'd3'.padEnd(64, '0');
  const recordsMap = {
    [h1]: Lessons.normalizeRecord({
      file_hash: h1,
      filename: 'Flex_Crack_Report.pptx',
      category: 'Failure Analysis',
      program_or_system: 'Orion PCU',
      topic_or_component: 'X7R MLCC',
      tags: ['mlcc', 'flex-crack'],
      status: 'verified'
    }),
    [h2]: Lessons.normalizeRecord({
      file_hash: h2,
      filename: 'ELDRS_Note.pdf',
      category: 'Failure Analysis',
      program_or_system: 'Orion PCU',
      topic_or_component: 'Bipolar Linear',
      tags: ['eldrs', 'mlcc'],
      status: 'needs_metadata'
    }),
    [h3]: Lessons.normalizeRecord({
      file_hash: h3,
      filename: 'Raw_Uncat_Slide.docx',
      category: '',
      program_or_system: '',
      topic_or_component: '',
      tags: [],
      status: 'needs_metadata'
    })
  };

  const facets = Lessons.buildTopicFacetSummary(recordsMap);
  assert.equal(facets.total, 3);
  assert.equal(facets.verified, 1);
  assert.equal(facets.needs, 2);

  const faCat = facets.categories.find((c) => c.filterValue === 'Failure Analysis');
  assert.ok(faCat);
  assert.equal(faCat.count, 2);
  assert.equal(faCat.verifiedCount, 1);
  assert.equal(faCat.needsCount, 1);
  assert.equal(faCat.tone, 'danger');
  assert.ok(faCat.icon.length > 0);
  assert.ok(faCat.topTopics.includes('Bipolar Linear') && faCat.topTopics.includes('X7R MLCC'));

  const uncat = facets.categories.find((c) => c.filterValue === '__uncategorized__');
  assert.ok(uncat);
  assert.equal(uncat.count, 1);
  assert.equal(uncat.name, 'Uncategorized');

  assert.equal(facets.tags[0].name, 'mlcc');
  assert.equal(facets.tags[0].count, 2);
  assert.equal(facets.programs[0].name, 'Orion PCU');
  assert.equal(facets.programs[0].count, 2);
  assert.equal(facets.topics.length, 2);

  // Filter by topic_or_component & __uncategorized__
  const topicHits = Lessons.filterLessons(recordsMap, { topic: 'x7r mlcc' });
  assert.equal(topicHits.length, 1);
  assert.equal(topicHits[0].file_hash, h1);

  const uncatHits = Lessons.filterLessons(recordsMap, { category: '__uncategorized__' });
  assert.equal(uncatHits.length, 1);
  assert.equal(uncatHits[0].file_hash, h3);

  // applyRecordDeletion immutable behavior & base catalog tombstone
  const delBase = Lessons.applyRecordDeletion(recordsMap, {}, h1, true);
  assert.equal(Boolean(delBase.nextRecords[h1]), false);
  assert.equal(Object.keys(delBase.nextRecords).length, 2);
  assert.equal(delBase.nextDeleted[h1], true);
  assert.equal(delBase.removedRecord.file_hash, h1);
  assert.equal(Boolean(recordsMap[h1]), true); // source unchanged

  const delDraft = Lessons.applyRecordDeletion(delBase.nextRecords, delBase.nextDeleted, h3, false);
  assert.equal(Boolean(delDraft.nextRecords[h3]), false);
  assert.equal(Boolean(delDraft.nextDeleted[h3]), false);
  assert.equal(delDraft.nextDeleted[h1], true);
});

test('LessonsLearned crc32Bytes, sanitizeZipEntryName & buildZipArchive round-trip cleanly via parseZipEntries', async () => {
  const crcCheck = Lessons.crc32Bytes(Buffer.from('123456789', 'ascii'));
  assert.equal(crcCheck, 0xcbf43926);

  const used = {};
  assert.equal(Lessons.sanitizeZipEntryName('C:\\Temp\\..\\Sub\\Alpha.pptx', used), 'Temp/Sub/Alpha.pptx');
  assert.equal(Lessons.sanitizeZipEntryName('Temp\\Sub\\Alpha.pptx', used), 'Temp/Sub/Alpha (2).pptx');
  assert.equal(Lessons.sanitizeZipEntryName('', {}), 'file.bin');

  const sampleText = 'Prompt 1 — Aerospace Lessons Learned & ELDRS';
  const binaryBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x11, 0x22, 0x33, 0x44]);
  const zipBytes = Lessons.buildZipArchive([
    { name: '00_PROMPT_1.txt', data: sampleText },
    { name: 'Alpha_Deck.pptx', data: binaryBytes },
    { name: 'Alpha_Deck.pptx', data: new Uint8Array([1, 2, 3]) }
  ]);
  const parsed = Lessons.parseZipEntries(zipBytes);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].name, '00_PROMPT_1.txt');
  assert.equal(parsed[0].compression, 0);
  assert.equal(Buffer.from(parsed[0].data).toString('utf8'), sampleText);
  assert.equal(parsed[1].name, 'Alpha_Deck.pptx');
  assert.deepEqual(Array.from(parsed[1].data), Array.from(binaryBytes));
  assert.equal(parsed[2].name, 'Alpha_Deck (2).pptx');
  assert.deepEqual(Array.from(parsed[2].data), [1, 2, 3]);
});

test('LessonsLearned removes Copilot server-path lookup while retaining local CSV manifest & sanitized Windows collector .bat script', () => {
  assert.equal(Lessons.buildLocationDiscoveryPrompt, undefined);

  const h1 = 'e1'.padEnd(64, '0');
  const h2 = 'e2'.padEnd(64, '0');
  const h3 = 'e3'.padEnd(64, '0');
  const records = [
    Lessons.normalizeRecord({ file_hash: h1, filename: '01_Flex_Crack.pptx', relative_path: 'FA/01_Flex_Crack.pptx', file_type: 'pptx', status: 'needs_metadata' }),
    Lessons.normalizeRecord({ file_hash: h2, filename: '02_ELDRS_Test.pdf', relative_path: 'Rad/02_ELDRS_Test.pdf', file_type: 'pdf', status: 'needs_metadata' }),
    Lessons.normalizeRecord({ file_hash: h3, filename: '03_PIND_Note.docx', relative_path: 'Test/03_PIND_Note.docx', file_type: 'docx', status: 'needs_metadata' })
  ];

  const staged = Lessons.buildStagedUploadPromptBundle(records, {
    location: '\\\\corp-nas\\Engineering\\Lessons',
    mode: 'location_lookup',
    chunkSize: 2,
    chunkIndex: 0
  });
  assert.equal(staged.mode, 'direct_attach');
  assert.equal(staged.totalChunks, 2);
  assert.equal(staged.items.length, 2);
  assert.equal(staged.zipFileName, 'lessons_staged_batch_1_of_2_L001-L002.zip');
  assert.equal(staged.locatePromptText, undefined);
  assert.equal(staged.combinedPromptText, undefined);
  assert.match(staged.promptText, /EXTRACT ENGINEERING METADATA/);
  assert.doesNotMatch(staged.promptText, /corp-nas/);
  assert.doesNotMatch(staged.promptText, /location=/);
  assert.match(staged.promptText, /\[L001\] filename="01_Flex_Crack\.pptx" \(PPTX\)/);
  assert.doesNotMatch(staged.promptText, /03_PIND_Note\.docx/);
  assert.match(staged.batchCsv, /01_Flex_Crack\.pptx/);
  assert.match(staged.batchCsv, /\\\\corp-nas\\Engineering\\Lessons\\FA\\01_Flex_Crack\.pptx/);
  assert.doesNotMatch(staged.batchCsv, /03_PIND_Note\.docx/);

  const batch = Lessons.buildCopilotExportBundle(records, {
    location: '\\\\corp-nas\\Engineering\\Decks',
    mode: 'direct_attach',
    chunkSize: 2,
    chunkIndex: 1
  });
  assert.equal(batch.firstId, 'L003');
  assert.equal(batch.zipFileName, 'lessons_batch_2_of_2_L003-L003.zip');
  assert.equal(batch.locatePromptText, undefined);
  assert.doesNotMatch(batch.promptText, /corp-nas/);
  assert.match(batch.promptText, /03_PIND_Note\.docx/);
  assert.match(batch.batchCollectorBat, /@echo off/);
  assert.match(batch.batchCollectorBat, /\r\n/);
  assert.match(batch.batchCollectorBat, /explorer "%OUT_DIR%"/);

  // Metacharacter sanitization prevents command injection inside .bat
  const unsafeBat = Lessons.buildWindowsBatchCollectorScript([{
    id: 'L001',
    targetPath: '\\\\server\\share\\foo & calc.exe | dir%PATH%.pptx',
    record: { filename: 'bad&name|test.pptx' }
  }], { location: 'C:\\Decks & Tools', batchNumber: 1, firstId: 'L001', lastId: 'L001' });
  assert.doesNotMatch(unsafeBat, /& calc\.exe/);
  assert.doesNotMatch(unsafeBat, /\| dir/);
  assert.doesNotMatch(unsafeBat, /%PATH%/);
});

test('LessonsLearned createDataStore persists overlays and file blobs safely with size guard & missing-IDB fallback', async () => {
  const noIdb = Lessons.createDataStore(null);
  assert.equal(await noIdb.saveOverlay({ a: {} }), false);
  assert.equal(await noIdb.loadOverlay(), null);
  assert.equal(await noIdb.saveKv('vault', {}), false);
  assert.equal(await noIdb.loadKv('vault'), null);
  assert.equal(await noIdb.putFileBlob('abc', { size: 10 }), false);
  assert.equal(await noIdb.getFileBlob('abc'), null);
  assert.deepEqual(await noIdb.listBlobHashes(), []);

  // Oversized >50MB file rejected cleanly
  const stores = { kv: new Map(), blobs: new Map() };
  const fakeIdb = {
    open() {
      const req = { result: null };
      queueMicrotask(() => {
        const db = {
          objectStoreNames: { contains: (n) => Boolean(stores[n]) },
          close() {},
          transaction(storeName) {
            const m = stores[storeName];
            const tx = {
              oncomplete: null,
              onabort: null,
              onerror: null,
              objectStore() {
                return {
                  put(val, key) {
                    m.set(key, val);
                    const r = { onerror: null };
                    queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
                    return r;
                  },
                  get(key) {
                    const r = { result: m.has(key) ? m.get(key) : undefined, onsuccess: null, onerror: null };
                    queueMicrotask(() => { if (r.onsuccess) r.onsuccess(); });
                    return r;
                  },
                  delete(key) {
                    m.delete(key);
                    const r = { onerror: null };
                    queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
                    return r;
                  },
                  clear() {
                    m.clear();
                    const r = { onerror: null };
                    queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
                    return r;
                  },
                  getAllKeys() {
                    const r = { result: Array.from(m.keys()), onsuccess: null, onerror: null };
                    queueMicrotask(() => { if (r.onsuccess) r.onsuccess(); });
                    return r;
                  }
                };
              }
            };
            return tx;
          }
        };
        req.result = db;
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };

  const store = Lessons.createDataStore(fakeIdb);
  assert.equal(await store.putFileBlob('abc', { size: 60 * 1024 * 1024 }), false);
  const hashKey = 'a'.repeat(64);
  assert.equal(await store.saveOverlay({ [hashKey]: { title: 'Persisted' } }), true);
  assert.equal((await store.loadOverlay())[hashKey].title, 'Persisted');
  assert.equal(await store.saveKv('metadata_vault', { [hashKey]: { category: 'Test' } }), true);
  assert.equal((await store.loadKv('metadata_vault'))[hashKey].category, 'Test');
  assert.equal(await store.deleteKv('metadata_vault'), true);
  assert.equal(await store.loadKv('metadata_vault'), null);
  assert.equal(await store.putFileBlob(hashKey, { size: 128, name: 'Deck.pptx' }, { filename: 'Deck.pptx' }), true);
  assert.deepEqual(await store.listBlobHashes(), [hashKey]);
  assert.equal((await store.getFileBlob(hashKey)).name, 'Deck.pptx');
  assert.equal(await store.deleteFileBlob(hashKey), true);
  assert.deepEqual(await store.listBlobHashes(), []);
  assert.equal(await store.clearOverlay(), true);
  assert.equal(await store.loadOverlay(), null);
});

test('LessonsLearned Metadata Safety Vault preserves redundant upload metadata and restores backups cleanly', () => {
  const h1 = '1a'.padEnd(64, '0');
  const h1ReSaved = '1b'.padEnd(64, '0');
  const h2Deleted = '2a'.padEnd(64, '0');
  const hAmb1 = '3a'.padEnd(64, '0');
  const hAmb2 = '3b'.padEnd(64, '0');

  const uncurated = Lessons.normalizeRecord({
    file_hash: h1,
    filename: 'MLCC_Crack_Study.pptx',
    relative_path: 'Cap/MLCC_Crack_Study.pptx',
    status: 'needs_metadata'
  });
  assert.equal(Lessons.hasCuratedMetadata(uncurated), false);

  const curated = Lessons.normalizeRecord({
    file_hash: h1,
    filename: 'MLCC_Crack_Study.pptx',
    relative_path: 'Cap/MLCC_Crack_Study.pptx',
    title: 'Soft-Term MLCC Prevents Board Flex Cracks',
    category: 'Failure Analysis',
    program_or_system: 'Flight Bus',
    topic_or_component: 'X7R MLCC',
    root_cause: 'Depaneling strain fractured rigid terminations.',
    key_takeaway: 'Mandate flexible terminations and 5mm edge keep-out.',
    tags: ['mlcc', 'flex-crack'],
    contributor: 'J. Doe',
    status: 'verified',
    extracted_text: [{ slide_or_page: 1, text: 'Original deck notes' }]
  });
  assert.equal(Lessons.hasCuratedMetadata(curated), true);

  // Redundant incoming unverified re-upload must retain original metadata
  const redundantIncoming = Lessons.normalizeRecord({
    file_hash: h1ReSaved,
    filename: 'MLCC_Crack_Study.pptx',
    relative_path: 'Cap/MLCC_Crack_Study.pptx',
    modified_date: '2026-12-13T10:00:00Z',
    title: 'MLCC Crack Study',
    status: 'needs_metadata',
    extracted_text: [{ slide_or_page: 1, text: 'Re-saved deck notes' }]
  });
  const merged = Lessons.mergePreservingMetadata(curated, redundantIncoming);
  assert.equal(merged.metadataRetained, true);
  assert.equal(merged.record.file_hash, h1ReSaved);
  assert.equal(merged.record.status, 'verified');
  assert.equal(merged.record.title, 'Soft-Term MLCC Prevents Board Flex Cracks');
  assert.equal(merged.record.category, 'Failure Analysis');
  assert.equal(merged.record.key_takeaway, 'Mandate flexible terminations and 5mm edge keep-out.');
  assert.deepEqual(merged.record.tags, ['mlcc', 'flex-crack']);
  assert.equal(merged.record.extracted_text[0].text, 'Re-saved deck notes');

  // Matching via active, base, vault hash, relative_path, and unique filename (and rejecting ambiguous filename)
  const deletedVaultRec = Lessons.normalizeRecord({
    file_hash: h2Deleted,
    filename: 'Unique_PIND_Protocol.pdf',
    relative_path: 'Test/Unique_PIND_Protocol.pdf',
    category: 'Test',
    key_takeaway: 'Run 5-pass PIND.',
    status: 'verified'
  });
  const stateMap = {
    [h1]: curated,
    [hAmb1]: Lessons.normalizeRecord({ file_hash: hAmb1, filename: 'Summary.pptx', relative_path: '2024/Summary.pptx', category: 'Design', status: 'verified' }),
    [hAmb2]: Lessons.normalizeRecord({ file_hash: hAmb2, filename: 'Summary.pptx', relative_path: '2025/Summary.pptx', category: 'Test', status: 'verified' })
  };
  const vaultMap = { [h2Deleted]: deletedVaultRec };

  const relMatch = Lessons.findExistingMetadataMatch({ file_hash: h1ReSaved, filename: 'MLCC_Crack_Study.pptx', relative_path: 'cap\\MLCC_Crack_Study.pptx' }, stateMap, {}, vaultMap);
  assert.equal(relMatch.reason, 'relative_path');
  assert.equal(relMatch.matchedHash, h1);

  const fnMatch = Lessons.findExistingMetadataMatch({ file_hash: '99'.padEnd(64, '0'), filename: 'Unique_PIND_Protocol.pdf', relative_path: 'Copied/Unique_PIND_Protocol.pdf' }, stateMap, {}, vaultMap);
  assert.equal(fnMatch.reason, 'filename');
  assert.equal(fnMatch.matchedHash, h2Deleted);

  const ambiguous = Lessons.findExistingMetadataMatch({ file_hash: 'aa'.padEnd(64, '0'), filename: 'Summary.pptx', relative_path: '2026/Summary.pptx' }, stateMap, {}, vaultMap);
  assert.equal(ambiguous, null);

  // Full Backup JSON + Portable JS Export/Parse/Restore
  const fullState = Object.assign({}, stateMap, { [h2Deleted]: deletedVaultRec });
  const backupObj = Lessons.buildCatalogBackupPayload(fullState, {
    baseUncPath: '\\\\nas\\Eng\\Lessons',
    metadataVault: vaultMap,
    exportedAt: '2026-12-13T12:00:00Z'
  });
  assert.equal(backupObj.backup_type, 'dla_lessons_learned_backup');
  assert.equal(backupObj.record_count, 4);
  assert.ok(backupObj.metadata_vault[h1]);

  const parsedJsonBackup = Lessons.parseCatalogBackupPayload(JSON.stringify(backupObj));
  assert.equal(parsedJsonBackup.base_unc_path, '\\\\nas\\Eng\\Lessons');
  assert.equal(Object.keys(parsedJsonBackup.records).length, 4);

  const portableJs = Lessons.buildPortableCatalogJs(fullState, {
    baseUncPath: '\\\\nas\\Eng\\Lessons',
    exportedAt: '2026-12-13T12:00:00Z'
  });
  assert.match(portableJs, /window\.LESSONS_CATALOG = /);
  const parsedJsBackup = Lessons.parseCatalogBackupPayload(portableJs);
  assert.equal(Object.keys(parsedJsBackup.records).length, 4);

  // Restore into a degraded state (missing h2Deleted + blanked h1 under new hash h1ReSaved)
  const degradedState = {
    [h1ReSaved]: redundantIncoming,
    [hAmb1]: stateMap[hAmb1]
  };
  const restorePlan = Lessons.planCatalogBackupRestore(parsedJsonBackup, degradedState, {}, { mode: 'merge_preserve' });
  assert.equal(restorePlan.restoredMissingCount, 2); // h2Deleted + hAmb2 restored
  assert.equal(restorePlan.metadataRecoveredCount, 1); // h1ReSaved recovered metadata from h1
  assert.equal(restorePlan.nextRecords[h1ReSaved].status, 'verified');
  assert.equal(restorePlan.nextRecords[h1ReSaved].title, 'Soft-Term MLCC Prevents Board Flex Cracks');
  assert.equal(restorePlan.nextRecords[h2Deleted].key_takeaway, 'Run 5-pass PIND.');

  // Overwrite mode restores backup values onto modified existing record while preserving extracted_text
  const editedBackup = Lessons.parseCatalogBackupPayload(JSON.stringify({
    records: {
      [h1]: Object.assign({}, curated, { title: 'Backup Master Title', key_takeaway: 'Master takeaway rule.' })
    }
  }));
  const overwritePlan = Lessons.planCatalogBackupRestore(editedBackup, {
    [h1ReSaved]: Object.assign({}, curated, { file_hash: h1ReSaved, title: 'Accidentally Edited Title', extracted_text: [{ slide_or_page: 1, text: 'Keep live slide text' }] })
  }, {}, { mode: 'restore_overwrite' });
  assert.equal(overwritePlan.overwrittenCount, 1);
  assert.equal(overwritePlan.nextRecords[h1ReSaved].title, 'Backup Master Title');
  assert.equal(overwritePlan.nextRecords[h1ReSaved].key_takeaway, 'Master takeaway rule.');
  assert.equal(overwritePlan.nextRecords[h1ReSaved].extracted_text[0].text, 'Keep live slide text');
});

test('LessonsLearned fast file ID, auto-extract policy, read-only permissions, file:// picker safety, and classifyDiscoveredFile work cleanly', async () => {
  // 1. computeFastFileId is 32-hex deterministic without reading file bytes
  const unhashableFile = {
    name: 'Big_Flight_Deck.pptx',
    size: 48 * 1024 * 1024,
    lastModified: 1734000000000,
    arrayBuffer() {
      throw new Error('Must NOT read file contents for fast ID');
    }
  };
  const idWinPath = Lessons.computeFastFileId(unhashableFile, '2026\\Big_Flight_Deck.pptx');
  const idPosixPath = Lessons.computeFastFileId(unhashableFile, '2026/Big_Flight_Deck.pptx');
  assert.match(idWinPath, /^[0-9a-f]{32}$/);
  assert.equal(idWinPath, idPosixPath);
  assert.notEqual(
    idWinPath,
    Lessons.computeFastFileId({ name: 'Big_Flight_Deck.pptx', size: 48 * 1024 * 1024 + 1, lastModified: 1734000000000 }, '2026/Big_Flight_Deck.pptx')
  );

  // 2. shouldAutoExtractText guards bulk folder scans and huge files
  assert.equal(Lessons.shouldAutoExtractText(5000, 1, { extractText: false }), false);
  assert.equal(Lessons.shouldAutoExtractText(5000, 1, { extractText: true }), true);
  assert.equal(Lessons.shouldAutoExtractText(30 * 1024 * 1024, 1, { extractText: true }), false);
  assert.equal(Lessons.shouldAutoExtractText(50000, 3, 'auto'), true);
  assert.equal(Lessons.shouldAutoExtractText(3 * 1024 * 1024, 1, 'auto'), false);
  assert.equal(Lessons.shouldAutoExtractText(50000, 6, 'auto'), false);

  // 3. canUseShowDirectoryPicker avoids native Chrome block on file:// while allowing HTTP and mocks
  assert.equal(Lessons.canUseShowDirectoryPicker(null), false);
  assert.equal(Lessons.canUseShowDirectoryPicker({ location: { protocol: 'http:' } }), false);
  assert.equal(Lessons.canUseShowDirectoryPicker({ location: { protocol: 'http:' }, showDirectoryPicker: async () => ({}) }), true);
  assert.equal(Lessons.canUseShowDirectoryPicker({ location: { protocol: 'file:' }, showDirectoryPicker: Math.max }), false);
  assert.equal(Lessons.canUseShowDirectoryPicker({ location: { protocol: 'file:' }, showDirectoryPicker: async () => ({}) }), true);

  // 4. ensureDirectoryPermission(handle, 'read') never prompts for readwrite
  const requestedModes = [];
  const roPerm = await Lessons.ensureDirectoryPermission({
    queryPermission: async ({ mode }) => {
      requestedModes.push('query:' + mode);
      return 'prompt';
    },
    requestPermission: async ({ mode }) => {
      requestedModes.push('req:' + mode);
      return mode === 'read' ? 'granted' : 'denied';
    }
  }, 'read');
  assert.deepEqual(roPerm, { granted: true, mode: 'read' });
  assert.deepEqual(requestedModes, ['query:read', 'req:read']);

  // 5. classifyDiscoveredFile accurately flags accounted_verified, accounted_needs, path_updated, metadata_retained, and new
  const fastMovedId = Lessons.computeFastFileId({ size: 2048, lastModified: 1700000000 }, 'OldDir/Moved_Lesson.pptx');
  const hPyVerified = '11'.repeat(32);
  const hNeeds = '22'.repeat(32);
  const hVaultOnly = '33'.repeat(32);

  const stateMap = {
    [hPyVerified]: Lessons.normalizeRecord({
      file_hash: hPyVerified,
      filename: 'Verified_Deck.pptx',
      relative_path: 'Thermal/Verified_Deck.pptx',
      category: 'Design',
      key_takeaway: 'Check derating.',
      status: 'verified'
    }),
    [hNeeds]: Lessons.normalizeRecord({
      file_hash: hNeeds,
      filename: 'Pending_Deck.pdf',
      relative_path: 'Pending_Deck.pdf',
      status: 'needs_metadata'
    }),
    [fastMovedId]: Lessons.normalizeRecord({
      file_hash: fastMovedId,
      filename: 'Moved_Lesson.pptx',
      relative_path: 'OldDir/Moved_Lesson.pptx',
      category: 'Test',
      key_takeaway: 'Verify bond pull.',
      status: 'verified'
    })
  };
  const vaultMap = {
    [hVaultOnly]: Lessons.normalizeRecord({
      file_hash: hVaultOnly,
      filename: 'Deleted_Then_Rescanned.pdf',
      relative_path: 'Reliability/Deleted_Then_Rescanned.pdf',
      category: 'Reliability',
      key_takeaway: 'Retain vault summary.',
      status: 'verified'
    })
  };

  const cVer = Lessons.classifyDiscoveredFile({
    filename: 'Verified_Deck.pptx',
    relative_path: 'Thermal\\Verified_Deck.pptx',
    size: 5500000,
    lastModified: 1700000001,
    uncBase: '\\\\srv\\Decks'
  }, stateMap, {}, vaultMap);
  assert.equal(cVer.status, 'accounted_verified');
  assert.equal(cVer.locationAccounted, true);
  assert.equal(cVer.metadataAccounted, true);
  assert.equal(cVer.uncPath, '\\\\srv\\Decks\\Thermal\\Verified_Deck.pptx');

  const cNeeds = Lessons.classifyDiscoveredFile({
    filename: 'Pending_Deck.pdf',
    relative_path: 'Pending_Deck.pdf',
    size: 12000,
    lastModified: 1700000002
  }, stateMap, {}, vaultMap);
  assert.equal(cNeeds.status, 'accounted_needs');
  assert.equal(cNeeds.locationAccounted, true);
  assert.equal(cNeeds.metadataAccounted, false);

  const cMoved = Lessons.classifyDiscoveredFile({
    filename: 'Moved_Lesson.pptx',
    relative_path: 'NewDir/Moved_Lesson.pptx',
    size: 2048,
    lastModified: 1700000000,
    arrayBuffer: undefined
  }, Object.assign({}, stateMap, {
    [Lessons.computeFastFileId({ size: 2048, lastModified: 1700000000 }, 'NewDir/Moved_Lesson.pptx')]: stateMap[fastMovedId]
  }), {}, vaultMap);
  assert.equal(cMoved.status, 'path_updated');
  assert.equal(cMoved.locationAccounted, false);

  const cVault = Lessons.classifyDiscoveredFile({
    filename: 'Deleted_Then_Rescanned.pdf',
    relative_path: 'Reliability/Deleted_Then_Rescanned.pdf',
    size: 98000,
    lastModified: 1700000003
  }, stateMap, {}, vaultMap);
  assert.equal(cVault.status, 'metadata_retained');
  assert.equal(cVault.metadataAccounted, true);

  const cNew = Lessons.classifyDiscoveredFile({
    filename: 'Brand_New_Brief.pptx',
    relative_path: '2026/Brand_New_Brief.pptx',
    size: 9000000,
    lastModified: 1700000004
  }, stateMap, {}, vaultMap);
  assert.equal(cNew.status, 'new');
  assert.equal(cNew.locationAccounted, false);
  assert.equal(cNew.metadataAccounted, false);
});

test('LessonsLearned stripOuterQuotes, findExistingRecordMatch, and deduplicateRecordMap prevent duplicate entries across paths and timestamps', () => {
  assert.equal(Lessons.stripOuterQuotes('  "\\\\eng-srv\\Presentations\\Sub"  '), '\\\\eng-srv\\Presentations\\Sub');
  assert.equal(Lessons.stripOuterQuotes(" 'F:\\Lessons\\Deck.pdf' "), 'F:\\Lessons\\Deck.pdf');
  assert.equal(
    Lessons.buildUncPath('"\\\\fileserver\\Eng\\"', '"Sub/File #1.pdf"'),
    '\\\\fileserver\\Eng\\Sub\\File #1.pdf'
  );
  assert.equal(
    Lessons.buildFileUrl('"F:\\Presentations\\Doc #1.pdf"'),
    'file:///F:/Presentations/Doc%20%231.pdf'
  );

  const legacySha = 'a'.repeat(64);
  const fastNewId = 'b'.repeat(64);
  const unverifiedId = 'c'.repeat(64);
  const sub2024Id = 'd'.repeat(64);

  const recordsMap = {
    [legacySha]: Lessons.normalizeRecord({
      file_hash: legacySha,
      filename: 'Verified_Brief.pdf',
      relative_path: 'SubA/Verified_Brief.pdf',
      unc_path: '\\\\srv\\share\\SubA\\Verified_Brief.pdf',
      modified_date: '2025-01-01T00:00:00Z',
      title: 'Verified Thermal Lessons',
      category: 'Design',
      status: 'verified'
    }, legacySha),
    [unverifiedId]: Lessons.normalizeRecord({
      file_hash: unverifiedId,
      filename: 'New_Draft.pptx',
      relative_path: 'SubA/New_Draft.pptx',
      unc_path: '\\\\srv\\share\\SubA\\New_Draft.pptx',
      modified_date: '2025-02-01T00:00:00Z',
      status: 'needs_metadata'
    }, unverifiedId),
    [sub2024Id]: Lessons.normalizeRecord({
      file_hash: sub2024Id,
      filename: 'Summary.pptx',
      relative_path: '2024/Summary.pptx',
      unc_path: '\\\\srv\\share\\2024\\Summary.pptx',
      status: 'needs_metadata'
    }, sub2024Id)
  };

  // Matches legacy SHA-256 record by relative_path even with new fastId & different modified_date
  const hitVerified = Lessons.findExistingRecordMatch({
    file_hash: fastNewId,
    filename: 'Verified_Brief.pdf',
    relative_path: './SubA\\Verified_Brief.pdf',
    unc_path: '\\\\srv\\share\\SubA\\Verified_Brief.pdf'
  }, recordsMap);
  assert.ok(hitVerified);
  assert.equal(hitVerified.hash, legacySha);
  assert.equal(hitVerified.reason, 'relative_path');

  // Also matches needs_metadata records so repeated folder uploads do not duplicate unverified items
  const hitNeeds = Lessons.findExistingRecordMatch({
    file_hash: 'e'.repeat(64),
    filename: 'New_Draft.pptx',
    relative_path: 'subA/new_draft.pptx'
  }, recordsMap);
  assert.ok(hitNeeds);
  assert.equal(hitNeeds.hash, unverifiedId);

  // Never collides distinct subfolders sharing the same filename
  const noCrossFolder = Lessons.findExistingRecordMatch({
    file_hash: 'f'.repeat(64),
    filename: 'Summary.pptx',
    relative_path: '2025/Summary.pptx',
    unc_path: '\\\\srv\\share\\2025\\Summary.pptx'
  }, recordsMap);
  assert.equal(noCrossFolder, null);

  // Losslessly collapses duplicate overlay entries sharing the same relative_path
  const dupMap = Object.assign({}, recordsMap, {
    [fastNewId]: Lessons.normalizeRecord({
      file_hash: fastNewId,
      filename: 'Verified_Brief.pdf',
      relative_path: 'SubA\\Verified_Brief.pdf',
      unc_path: '\\\\srv\\share\\SubA\\Verified_Brief.pdf',
      extracted_text: [{ slide_or_page: 1, text: 'Longer extracted slide text preserved during merge' }],
      tags: ['thermal', 'derating'],
      status: 'needs_metadata'
    }, fastNewId)
  });

  const dedup = Lessons.deduplicateRecordMap(dupMap, {});
  assert.equal(dedup.removedCount, 1);
  assert.deepEqual(dedup.removedHashes, [fastNewId]);
  assert.equal(dedup.mergedInto[fastNewId], legacySha);
  assert.equal(Object.keys(dedup.records).length, 3);
  assert.equal(dedup.records[legacySha].status, 'verified');
  assert.equal(dedup.records[legacySha].title, 'Verified Thermal Lessons');
  assert.equal(dedup.records[legacySha].tags.length >= 2, true);
  assert.ok(dedup.records[legacySha].tags.includes('thermal'));
  assert.equal(dedup.records[legacySha].extracted_text.length, 1);
});

test('extractPptxTextFromBytes honors presentation.xml slide order and .rels speaker notes', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lessons-js-pptx-'));
  try {
    const pptxPath = path.join(tmpDir, 'reordered.pptx');
    const pyScript = `
import sys, zipfile
with zipfile.ZipFile(sys.argv[1], "w") as z:
    z.writestr("ppt/presentation.xml", '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="257" r:id="rId2"/><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>')
    z.writestr("ppt/_rels/presentation.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/></Relationships>')
    z.writestr("ppt/slides/slide1.xml", '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Second Slide Depaneling Limit</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>')
    z.writestr("ppt/slides/_rels/slide1.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdN" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide9.xml"/></Relationships>')
    z.writestr("ppt/slides/slide2.xml", '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>First Slide Cover Overview</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>')
    z.writestr("ppt/notesSlides/notesSlide9.xml", '<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Mapped Note Nine Calibration Check</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>')
`;
    execFileSync('python3', ['-c', pyScript, pptxPath], { stdio: 'pipe' });
    const bytes = new Uint8Array(fs.readFileSync(pptxPath));
    const slides = await Lessons.extractPptxTextFromBytes(bytes);

    assert.equal(slides.length, 2);
    assert.equal(slides[0].slide_or_page, 1);
    assert.match(slides[0].text, /First Slide Cover Overview/);
    assert.ok(!/Speaker Notes/.test(slides[0].text));

    assert.equal(slides[1].slide_or_page, 2);
    assert.match(slides[1].text, /Second Slide Depaneling Limit/);
    assert.match(slides[1].text, /Speaker Notes.*Mapped Note Nine Calibration Check/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('buildCopilotExportBundle and buildStagedUploadPromptBundle omit excludedHashes from prompts and exports', () => {
  const recKeep = Lessons.normalizeRecord({
    file_hash: 'aa'.repeat(16),
    filename: 'Keep_Thermal.pptx',
    relative_path: 'Thermal/Keep_Thermal.pptx',
    file_type: 'pptx',
    status: 'needs_metadata',
    extracted_text: [{ slide_or_page: 1, text: 'Keep thermal resistance data.' }]
  });
  const recDrop = Lessons.normalizeRecord({
    file_hash: 'bb'.repeat(16),
    filename: 'Skip_Unchecked.pptx',
    relative_path: 'Thermal/Skip_Unchecked.pptx',
    file_type: 'pptx',
    status: 'needs_metadata',
    extracted_text: [{ slide_or_page: 1, text: 'Excluded file slide text.' }]
  });
  const excludedHashes = { [recDrop.file_hash]: true };

  const hubBundle = Lessons.buildCopilotExportBundle([recKeep, recDrop], {
    chunkSize: 10,
    mode: 'embedded_text',
    location: '\\\\srv\\share\\Lessons',
    excludedHashes
  });
  assert.equal(hubBundle.items.length, 2);
  assert.equal(hubBundle.activeItems.length, 1);
  assert.equal(hubBundle.selectedCount, 1);
  assert.equal(hubBundle.unverifiedJson.files.length, 1);
  assert.equal(hubBundle.unverifiedJson.files[0].file_hash, recKeep.file_hash);
  assert.ok(hubBundle.promptText.includes('Keep_Thermal.pptx'));
  assert.ok(!hubBundle.promptText.includes('Skip_Unchecked.pptx'));
  assert.ok(!hubBundle.digestPacketText.includes('Skip_Unchecked.pptx'));
  assert.ok(!hubBundle.batchCsv.includes('Skip_Unchecked.pptx'));
  assert.ok(!hubBundle.unverifiedCsv.includes('Skip_Unchecked.pptx'));
  assert.ok(!hubBundle.batchCollectorBat.includes('Skip_Unchecked.pptx'));

  const stagedBundle = Lessons.buildStagedUploadPromptBundle([recKeep, recDrop], {
    chunkSize: 10,
    mode: 'digest_packet',
    location: '\\\\srv\\share\\Lessons',
    excludedHashes
  });
  assert.equal(stagedBundle.items.length, 2);
  assert.equal(stagedBundle.activeItems.length, 1);
  assert.equal(stagedBundle.selectedCount, 1);
  assert.ok(stagedBundle.promptText.includes('Keep_Thermal.pptx'));
  assert.ok(!stagedBundle.promptText.includes('Skip_Unchecked.pptx'));
  assert.ok(!stagedBundle.digestPacketText.includes('Skip_Unchecked.pptx'));
  assert.ok(!stagedBundle.batchCsv.includes('Skip_Unchecked.pptx'));
  assert.ok(!stagedBundle.batchCollectorBat.includes('Skip_Unchecked.pptx'));
});

test('LessonsLearned PDF extractor decodes hex strings and ToUnicode CMap bfchar/bfrange tables', async () => {
  const sampleCmap = [
    'begincmap',
    '2 beginbfchar',
    '<0001> <004D>',
    '<0002> <004C>',
    'endbfchar',
    '1 beginbfrange',
    '<0003> <0005> <0043>',
    'endbfrange',
    'endcmap'
  ].join('\n');
  const cmap = Lessons.parsePdfToUnicodeMap(sampleCmap);
  assert.equal(cmap['0001'], 'M');
  assert.equal(cmap['0002'], 'L');
  assert.equal(cmap['0003'], 'C');
  assert.equal(cmap['0005'], 'E');

  // UTF-16BE BOM decode + mapped glyph codes + literal ASCII hex fallback
  assert.equal(Lessons.decodePdfHexString('FEFF00410042'), 'AB');
  assert.equal(Lessons.decodePdfHexString('0001000200030003', cmap), 'MLCC');
  assert.equal(Lessons.decodePdfHexString('50494E44'), 'PIND');

  const pdfBody = [
    '%PDF-1.4',
    '1 0 obj',
    '<< /Length ' + sampleCmap.length + ' >>',
    'stream',
    sampleCmap,
    'endstream',
    'endobj',
    '2 0 obj',
    '<< /Length 120 >>',
    'stream',
    'BT /F1 12 Tf <0001000200030003> Tj [<FEFF0043006100700061006300690074006F0072> -120 <52454C494142494C495459>] TJ ET',
    'endstream',
    'endobj',
    '%%EOF'
  ].join('\n');
  const pages = await Lessons.extractPdfTextFromBytes(new TextEncoder().encode(pdfBody));
  assert.equal(pages.length, 1);
  assert.match(pages[0].text, /MLCC\s+Capacitor\s+RELIABILITY/);
});

test('LessonsLearned extractOfficeThumbnailFromBytes extracts docProps/thumbnail image as data URI with size limit', async () => {
  const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);
  const zipBytes = Lessons.buildZipArchive([
    { name: 'docProps/thumbnail.png', data: fakePng }
  ]);
  const dataUrl = await Lessons.extractOfficeThumbnailFromBytes(zipBytes, 1024);
  assert.ok(dataUrl.startsWith('data:image/png;base64,'));
  assert.equal(await Lessons.extractOfficeThumbnailFromBytes(zipBytes, 4), '');
});

test('LessonsLearned supports multi-term/quoted/-exclude search, relevance scoring, multi-term snippets, and URL state round-trip', () => {
  const qParsed = Lessons.parseSearchQuery('"flex crack" mlcc -tantalum');
  assert.deepEqual(qParsed.include, ['flex crack', 'mlcc']);
  assert.deepEqual(qParsed.exclude, ['tantalum']);

  const rTitleHit = Lessons.normalizeRecord({
    file_hash: 'aa'.repeat(16),
    title: 'Flex Crack Mitigation in Avionics MLCC Assemblies',
    category: 'Failure Analysis',
    severity: 'critical',
    lifecycle_phase: 'PDR',
    key_takeaway: 'Use soft termination MLCCs and router depaneling.',
    extracted_text: [{ slide_or_page: 1, text: 'Summary overview' }]
  });
  const rExcluded = Lessons.normalizeRecord({
    file_hash: 'bb'.repeat(16),
    title: 'MLCC Flex Crack vs Tantalum Ignition',
    category: 'Design',
    severity: 'high',
    extracted_text: [{ slide_or_page: 1, text: 'Contains tantalum comparison.' }]
  });
  const rBodyOnly = Lessons.normalizeRecord({
    file_hash: 'cc'.repeat(16),
    title: 'General Avionics Power Lesson',
    category: 'Reliability',
    severity: 'medium',
    extracted_text: [
      { slide_or_page: 1, text: 'Intro' },
      { slide_or_page: 2, text: 'Observed MLCC flex crack near mounting screw.' }
    ]
  });

  const sTitle = Lessons.scoreLessonRelevance(rTitleHit, qParsed.include);
  const sBody = Lessons.scoreLessonRelevance(rBodyOnly, qParsed.include);
  assert.ok(sTitle > sBody);

  const res = Lessons.filterLessons([rBodyOnly, rExcluded, rTitleHit], {
    query: '"flex crack" mlcc -tantalum',
    sortBy: 'relevance'
  });
  assert.deepEqual(res.map((r) => r.file_hash), [rTitleHit.file_hash, rBodyOnly.file_hash]);

  const snip = Lessons.findTextSnippet(rBodyOnly, '"flex crack" -tantalum');
  assert.ok(snip);
  assert.equal(snip.slide_or_page, 2);
  assert.match(snip.excerpt, /flex crack/i);

  const serialized = Lessons.serializeLessonsUrlState({
    q: 'mlcc -bipolar',
    cat: 'Failure Analysis',
    sev: 'critical',
    phase: 'PDR',
    pinned: true,
    sort: 'relevance',
    lesson: rTitleHit.file_hash
  });
  const parsedBack = Lessons.parseLessonsUrlState(serialized);
  assert.equal(parsedBack.q, 'mlcc -bipolar');
  assert.equal(parsedBack.cat, 'Failure Analysis');
  assert.equal(parsedBack.sev, 'critical');
  assert.equal(parsedBack.phase, 'PDR');
  assert.equal(parsedBack.pinned, true);
  assert.equal(parsedBack.sort, 'relevance');
  assert.equal(parsedBack.lesson, rTitleHit.file_hash);
});

test('LessonsLearned extracts spec references, builds Finder links, finds related lessons, and exports vector PDF briefing', () => {
  const PdfReport = require(path.join(rootDir, 'DLA MilSpec Finder_files', 'pdf-report.js'));
  const r1 = Lessons.normalizeRecord({
    file_hash: '11'.repeat(16),
    title: 'ELDRS Screening for Bipolar Regulators',
    category: 'Reliability',
    program_or_system: 'LEO Bus',
    severity: 'critical',
    lifecycle_phase: 'PDR',
    affected_specs: ['MIL-STD-883 TM 1019'],
    tags: ['eldrs', 'bipolar', 'radiation'],
    review_check: 'Verify <=10 mrad/s LDR wafer lot report for all linear ICs.',
    key_takeaway: 'Mandate TM 1019 Condition D screening.'
  });
  const r2 = Lessons.normalizeRecord({
    file_hash: '22'.repeat(16),
    title: 'Companion Bipolar Comparator Radiation Guidance',
    category: 'Reliability',
    program_or_system: 'LEO Bus',
    tags: ['radiation', 'bipolar'],
    extracted_text: [{ slide_or_page: 1, text: 'References MIL-STD-883 TM 1019 and NASA-HDBK-4002A.' }]
  });
  const r3 = Lessons.normalizeRecord({
    file_hash: '33'.repeat(16),
    title: 'Unrelated Connector Torque Procedure',
    category: 'Manufacturing',
    tags: ['harness']
  });

  const specs = Lessons.extractSpecReferences(r2);
  assert.ok(specs.includes('MIL-STD-883 TM 1019'));
  assert.ok(specs.includes('NASA-HDBK-4002A'));
  assert.equal(Lessons.buildSpecFinderUrl('MIL-STD-883 TM 1019.9'), './DLA MilSpec Finder.html#tab=methods&q=1019.9');
  assert.equal(Lessons.buildSpecFinderUrl('MIL-PRF-32535'), './DLA MilSpec Finder.html#tab=search&q=MIL-PRF-32535');

  const related = Lessons.findRelatedLessons(r1, { [r1.file_hash]: r1, [r2.file_hash]: r2, [r3.file_hash]: r3 }, 3);
  assert.equal(related.length, 1);
  assert.equal(related[0].file_hash, r2.file_hash);

  const pdfBytes = Lessons.buildLessonsPdfBytes([r1, r2], PdfReport, {
    exportedAt: '2026-12-14',
    query: 'eldrs'
  });
  assert.ok(pdfBytes instanceof Uint8Array && pdfBytes.length > 1200);
  const ascii = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(ascii.startsWith('%PDF-1.4\n'));
  assert.ok(ascii.trimEnd().endsWith('%%EOF'));
  assert.match(ascii, /PDR \/ CDR Design Review Checklist/);
});



