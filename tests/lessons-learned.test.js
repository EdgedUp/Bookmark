'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const rootDir = path.resolve(__dirname, '..');
const Lessons = require(path.join(rootDir, 'DLA MilSpec Finder_files', 'lessons-learned.js'));

test('LessonsLearned pure-JS SHA-256 matches Node crypto across inputs', () => {
  const samples = [
    '',
    'hello world',
    'MIL-STD-883 TM 1019 ELDRS bipolar op-amp test fixture 🚀',
    'a'.repeat(512)
  ];
  for (const s of samples) {
    const buf = Buffer.from(s, 'utf8');
    const expected = crypto.createHash('sha256').update(buf).digest('hex');
    const actual = Lessons.sha256Bytes(new Uint8Array(buf));
    assert.equal(actual, expected);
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

test('Python lessons_indexer.py extracts PPTX/DOCX/PDF text, merges _contributions, archives, and tracks renames by SHA-256', () => {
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
    // Use Python stdlib zipfile to build valid .pptx, .docx, and minimal .pdf test fixtures
    const pyFixtureScript = `
import sys, zipfile
from pathlib import Path

pptx_path, docx_path, pdf_path, lock_path = [Path(p) for p in sys.argv[1:5]]

with zipfile.ZipFile(pptx_path, "w") as z:
    z.writestr("ppt/slides/slide1.xml", '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>MLCC Flex Cracking Case Study</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>')
    z.writestr("ppt/slides/slide2.xml", '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Mandate router depaneling under 500 microstrain.</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>')
    z.writestr("ppt/notesSlides/notesSlide2.xml", '<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Verify with strain gauge prior to MRB closure.</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>')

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
    const pptxHash = crypto.createHash('sha256').update(fs.readFileSync(pptxPath)).digest('hex');
    const docxHash = crypto.createHash('sha256').update(fs.readFileSync(docxPath)).digest('hex');
    const pptxRec1 = cat1.records[pptxHash];
    const docxRec1 = cat1.records[docxHash];

    assert.ok(pptxRec1);
    assert.equal(pptxRec1.status, 'needs_metadata');
    assert.equal(pptxRec1.unc_path, '\\\\fileserver\\Engineering\\Presentations\\Failure_Analysis\\Sample_Capacitor_Flex.pptx');
    assert.equal(pptxRec1.extracted_text.length, 2);
    assert.match(pptxRec1.extracted_text[0].text, /MLCC Flex Cracking Case Study/);
    assert.match(pptxRec1.extracted_text[1].text, /Speaker Notes.*strain gauge/);

    assert.ok(docxRec1);
    assert.equal(docxRec1.extracted_text.length, 2);
    assert.match(docxRec1.extracted_text[1].text, /TM 2023 ball shear/);

    // Drop contribution JSON into _contributions/ and rename the PPTX file
    const contribFile = path.join(contribDir, `${pptxHash}_20261208T150000Z.json`);
    fs.writeFileSync(contribFile, JSON.stringify({
      file_hash: pptxHash,
      title: 'Verified Flex Crack Rule',
      category: 'Failure Analysis',
      program_or_system: 'Avionics Deck',
      key_takeaway: 'Mandate rotary depaneling under 500 microstrain.',
      tags: ['mlcc', 'flex-crack'],
      contributor: 'Eng QA',
      status: 'verified'
    }, null, 2));

    const renamedPptx = path.join(srcDir, 'Moved_Capacitor_Flex_Rev2.pptx');
    fs.renameSync(pptxPath, renamedPptx);

    // Run #2: merge contribution, archive it, and retain verified metadata under moved path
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

    assert.equal(fs.existsSync(contribFile), false, 'Processed contribution must move out of _contributions root');
    assert.equal(
      fs.existsSync(path.join(contribDir, '_processed', path.basename(contribFile))),
      true,
      'Processed contribution must be archived in _contributions/_processed/'
    );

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


