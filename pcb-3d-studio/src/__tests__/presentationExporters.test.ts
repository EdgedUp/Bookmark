import { describe, expect, it } from 'vitest';
import {
  deckAppendixJson,
  deckTablesCsv,
  deckToHtml,
  deckToMarkdown,
  deckToPdf,
  deckToPptx,
  presentationFileName,
  sanitizeSvg,
} from '../plugins/presentation/exporters';
import { DECK_THEMES } from '../plugins/presentation/types';
import type { Deck } from '../plugins/presentation/types';

const JPEG_1X1 = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwcJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPDz/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AvwH/2Q==';
const PNG_1X1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

function fixtureDeck(): Deck {
  return {
    title: 'Widget <Controller> & "Friends"',
    subtitle: 'Engineering review — rev A',
    author: 'Timothy',
    classification: 'Internal Use',
    revision: 'A',
    boardLabel: 'Widget Controller Rev A!',
    dateIso: '2026-12-24T12:00:00.000Z',
    theme: DECK_THEMES['dark-engineering'],
    images: {
      hero: JPEG_1X1,
      shot: PNG_1X1,
      'svg:stack:2': JPEG_1X1,
    },
    redaction: { boardName: false, netNames: true, partNumbers: false, refDes: false },
    provenance: [{ item: 'Thickness', provenance: 'measured', confidence: 0.95, source: 'stackup' }],
    slides: [
      {
        id: 'title', section: 'title', kicker: 'Design review', title: 'Widget <Controller> & "Friends"',
        subtitle: 'A board with <angle> brackets',
        elements: [
          { kind: 'metrics', metrics: [
            { label: 'Layers', value: '12', sub: '8 copper', provenance: 'parsed' },
            { label: 'Thickness', value: '1.60 mm' },
          ] },
          { kind: 'image', imageKey: 'hero', caption: '3D view <top>' },
        ],
        notes: 'Welcome <everyone> & thanks.\nSecond line.',
      },
      {
        id: 'stack', section: 'stackup', kicker: 'Stackup', title: 'Layer stackup',
        elements: [
          { kind: 'bullets', columns: 2, items: ['Impedance controlled', 'Blind vias & buried <vias>', 'ENIG finish', '0.8 mm min drill'] },
          { kind: 'table', caption: 'Layers, "quoted"', columns: ['Layer', 'Type', 'Thickness'], numericCols: [2], rows: [
            ['L1', 'Signal', '0.035'], ['L2', 'Plane, GND', '0.035'], ['L3', 'Signal', '0.018'],
          ] },
          { kind: 'svg', svg: '<svg viewBox="0 0 100 40" onload="alert(1)"><script>alert(2)</script><rect width="100" height="40" fill="#38bdf8"/></svg>', caption: 'Stackup diagram' },
          { kind: 'bars', title: 'Copper coverage', bars: [
            { label: 'L1', value: 62, display: '62%' }, { label: 'L2', value: 88, display: '88%', color: '#34d399' },
          ] },
        ],
        notes: 'Stackup notes here.',
      },
      {
        id: 'risks', section: 'risks', kicker: 'Risks', title: 'Risks & open items', appendix: true,
        elements: [
          { kind: 'callout', tone: 'warn', title: 'Watch <this>', text: 'Thermal margin is thin at 85 °C ambient — see analysis.' },
          { kind: 'columns',
            left: [{ kind: 'bullets', items: ['Left one', 'Left two'] }],
            right: [{ kind: 'table', columns: ['Item', 'Qty'], numericCols: [1], rows: [['Cap, 0402', '120'], ['Res "0603"', '84']] }] },
          { kind: 'image', imageKey: 'shot', caption: 'PNG capture' },
          { kind: 'svg', svg: '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>', caption: 'No raster supplied' },
        ],
        notes: '',
      },
    ],
  };
}

/** Parse stored ZIP local headers -> entry name -> bytes. */
function unzipStored(data: Uint8Array): Map<string, Uint8Array> {
  const entries = new Map<string, Uint8Array>();
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let pos = 0;
  while (pos + 30 <= data.length && dv.getUint32(pos, true) === 0x04034b50) {
    const method = dv.getUint16(pos + 8, true);
    expect(method).toBe(0);
    const size = dv.getUint32(pos + 18, true);
    const nameLen = dv.getUint16(pos + 26, true);
    const extraLen = dv.getUint16(pos + 28, true);
    const name = new TextDecoder().decode(data.slice(pos + 30, pos + 30 + nameLen));
    const start = pos + 30 + nameLen + extraLen;
    entries.set(name, data.slice(start, start + size));
    pos = start + size;
  }
  // Central directory + EOCD follow.
  expect(dv.getUint32(pos, true)).toBe(0x02014b50);
  const eocd = data.length - 22;
  expect(dv.getUint32(eocd, true)).toBe(0x06054b50);
  expect(dv.getUint16(eocd + 10, true)).toBe(entries.size);
  return entries;
}
const text = (b: Uint8Array) => new TextDecoder().decode(b);

describe('presentation exporters', () => {
  it('builds a valid deterministic PPTX with slides, notes, media and escaped XML', () => {
    const deck = fixtureDeck();
    const pptx = deckToPptx(deck);
    expect([...pptx.slice(0, 2)]).toEqual([0x50, 0x4b]); // PK
    expect(deckToPptx(deck)).toEqual(pptx); // deterministic

    const entries = unzipStored(pptx);
    for (const name of [
      '[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml', 'ppt/_rels/presentation.xml.rels',
      'ppt/slideMasters/slideMaster1.xml', 'ppt/slideLayouts/slideLayout1.xml',
      'ppt/notesMasters/notesMaster1.xml', 'ppt/theme/theme1.xml',
      'ppt/slides/slide1.xml', 'ppt/slides/slide2.xml', 'ppt/slides/slide3.xml',
      'ppt/notesSlides/notesSlide1.xml', 'ppt/notesSlides/notesSlide3.xml',
      'docProps/core.xml',
    ]) expect(entries.has(name), name).toBe(true);

    const media = [...entries.keys()].filter((n) => n.startsWith('ppt/media/'));
    expect(media.sort()).toEqual(['ppt/media/image1.jpg', 'ppt/media/image2.png']);

    const slide1 = text(entries.get('ppt/slides/slide1.xml')!);
    expect(slide1).toContain('Widget &lt;Controller&gt; &amp; &quot;Friends&quot;');
    expect(slide1).not.toContain('<Controller>');
    expect(slide1).toContain('INTERNAL USE'); // classification banner/footer
    expect(slide1).toContain('1 / 3');
    expect(slide1).toContain('r:embed=');

    const slide2 = text(entries.get('ppt/slides/slide2.xml')!);
    expect(slide2).toContain('Impedance controlled');
    expect(slide2).toContain('Plane, GND'); // table cell as native text
    expect(slide2).toContain('62%'); // bars
    // svg element index 2 has a raster in images -> embedded picture, no placeholder.
    expect(slide2).not.toContain('vector visual');

    const slide3 = text(entries.get('ppt/slides/slide3.xml')!);
    expect(slide3).toContain('vector visual — see HTML/PDF'); // no raster -> placeholder
    expect(slide3).toContain('Watch &lt;this&gt;');

    const notes1 = text(entries.get('ppt/notesSlides/notesSlide1.xml')!);
    expect(notes1).toContain('Welcome &lt;everyone&gt; &amp; thanks.');
    expect(notes1).toContain('Second line.');

    const pres = text(entries.get('ppt/presentation.xml')!);
    expect(pres).toContain('cx="12192000"'); // 13.33in
    expect(pres).toContain('cy="6858000"'); // 7.5in

    const slide1Rels = text(entries.get('ppt/slides/_rels/slide1.xml.rels')!);
    expect(slide1Rels).toContain('notesSlides/notesSlide1.xml');
    expect(slide1Rels).toContain('media/image1.jpg');
  });

  it('builds a multi-page PDF with correct xref, JPEG embed and escaped strings', () => {
    const deck = fixtureDeck();
    const pdf = deckToPdf(deck);
    expect(deckToPdf(deck)).toEqual(pdf);
    const s = new TextDecoder('latin1').decode(pdf);
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(s.match(/\/Type \/Page[^s]/g)).toHaveLength(3);
    expect(s).toContain('/Count 3');
    expect(s).toContain('/MediaBox [0 0 960 540]');
    expect(s).toContain('/DCTDecode');
    expect(s).toContain('/Helvetica-Bold');
    expect(s).toContain('Widget <Controller>'); // literal text, parens/backslash escaped only
    expect(s).toContain('image \\227 see HTML/PPTX deck'); // PNG placeholder, em dash as WinAnsi octal
    // startxref points at the xref table.
    const m = /startxref\n(\d+)\n%%EOF/.exec(s)!;
    expect(s.slice(Number(m[1]), Number(m[1]) + 4)).toBe('xref');
    // Every xref offset points at its object header.
    const xrefBody = s.slice(Number(m[1]));
    const offsets = [...xrefBody.matchAll(/^(\d{10}) 00000 n/gm)].map((x) => Number(x[1]));
    expect(offsets.length).toBeGreaterThan(8);
    offsets.forEach((off, i) => {
      expect(s.slice(off, off + 12)).toMatch(new RegExp(`^${i + 1} 0 obj`));
    });
  });

  it('builds a self-contained HTML deck with nav, notes toggle and no external refs', () => {
    const html = deckToHtml(fixtureDeck());
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Widget &lt;Controller&gt; &amp; &quot;Friends&quot;');
    expect(html).not.toContain('<Controller>');
    expect(html).not.toContain('http://');
    expect(html).not.toContain('https://');
    expect(html).toContain('data:image/jpeg;base64,');
    expect(html).toContain("k==='ArrowRight'");
    expect(html).toContain("k==='Home'");
    expect(html).toContain("k==='End'");
    expect(html).toContain("k==='n'||k==='N'");
    expect(html).toContain('id="progress"');
    expect(html).toContain('Presenter notes');
    expect(html).toContain('@media print');
    expect(html).toContain('Internal Use');
    // SVG sanitized: script + handler gone, rect kept.
    expect(html).not.toContain('alert(1)');
    expect(html).not.toContain('alert(2)');
    expect(html).not.toContain('onload');
    expect(html).toContain('<rect width="100" height="40"');
    expect(html).toContain('tone-warn');
    expect(html).toContain('bar-fill');
  });

  it('sanitizes hostile SVG', () => {
    const out = sanitizeSvg('<div><svg><a href="javascript:alert(1)"><rect onclick="x()"/></a><foreignObject><body>hi</body></foreignObject></svg></div>');
    expect(out.startsWith('<svg')).toBe(true);
    expect(out).not.toContain('javascript:');
    expect(out).not.toContain('onclick');
    expect(out).not.toContain('foreignObject');
    const entityBypass = sanitizeSvg('<svg><a href="java&Tab;script&colon;alert(1)"><rect/></a></svg>');
    expect(entityBypass).not.toMatch(/javascript/i);
    expect(entityBypass).not.toContain('href=');
    expect(sanitizeSvg('<p>no svg</p>')).toBe('');
  });

  it('fails closed in deckAppendixJson when redaction is enabled', () => {
    const deck = {
      ...fixtureDeck(),
      author: 'Jane Engineer',
      provenance: [{ item: 'sha 0123456789abcdef0123456789abcdef', source: 'file 0123456789abcdef0123456789abcdef', confidence: 'measured' as const, detail: 'ok' }],
      redaction: { boardName: false, netNames: true, partNumbers: true, refDes: false },
    };
    const parsed = JSON.parse(deckAppendixJson(deck, { secretNet: 'KEY_NET' })) as {
      data: unknown;
      deck: { author: string; imageKeys: unknown[]; provenance: Array<{ item: string; source: string }> };
      redactionNote?: string;
    };
    expect(parsed.data).toBeNull();
    expect(parsed.deck.author).toBe('');
    expect(parsed.deck.imageKeys).toEqual([]);
    expect(parsed.deck.provenance[0].item).toContain('[redacted-sha]');
    expect(parsed.deck.provenance[0].item).not.toContain('0123456789abcdef');
    expect(parsed.redactionNote).toMatch(/redaction/i);
  });

  it('renders Markdown, appendix JSON and tables CSV', () => {
    const deck = fixtureDeck();
    const unredactedDeck = {
      ...deck,
      redaction: { boardName: false, netNames: false, partNumbers: false, refDes: false },
    };
    const md = deckToMarkdown(deck);
    expect(md).toContain('# Widget <Controller> & "Friends"');
    expect(md).toContain('| Layers | **12** |');
    expect(md).toContain('| L2 | Plane, GND | 0.035 |');
    expect(md).toContain('- Impedance controlled');
    expect(md).toContain('> **Watch <this>** (warn)');
    expect(md).toContain('Presenter notes');
    expect(md).toContain('| Thickness | measured | 95% | stackup |');

    const json = JSON.parse(deckAppendixJson(unredactedDeck, { layers: 12 })) as {
      deck: { slides: Array<{ elements: unknown[] }>; imageKeys: Array<{ key: string }> };
      data: { layers: number };
    };
    expect(json.data.layers).toBe(12);
    expect(json.deck.slides).toHaveLength(3);
    expect(json.deck.imageKeys.map((k) => k.key)).toContain('svg:stack:2');
    expect(deckAppendixJson(deck)).not.toContain('base64'); // images by reference only

    const csv = deckTablesCsv(deck);
    expect(csv).toContain('Slide 2: Layer stackup');
    expect(csv).toContain('"Layers, ""quoted"""');
    expect(csv).toContain('L2,"Plane, GND",0.035');
    expect(csv).toContain('Slide 3: Risks & open items');
    expect(csv).toContain('"Cap, 0402",120');
    expect(csv).toContain('"Res ""0603""",84');
  });

  it('sanitizes dated filenames', () => {
    const deck = fixtureDeck();
    expect(presentationFileName(deck, 'pptx')).toBe('Widget-Controller-Rev-A_2026-12-24_Rev-A.pptx');
    expect(presentationFileName(deck, '.PDF')).toBe('Widget-Controller-Rev-A_2026-12-24_Rev-A.pdf');
    const bare = { ...deck, boardLabel: '///', title: '', revision: '', dateIso: '' };
    expect(presentationFileName(bare, 'html')).toBe('presentation.html');
  });

  it('overflows gracefully: long tables and bullet lists truncate with a marker', () => {
    const deck = fixtureDeck();
    deck.slides = [{
      id: 'big', section: 'appendix', kicker: 'Appendix', title: 'Huge table',
      elements: [
        { kind: 'table', columns: ['A', 'B'], rows: Array.from({ length: 80 }, (_, i) => [`row-${i}`, `${i}`]) },
        { kind: 'bullets', items: Array.from({ length: 40 }, (_, i) => `bullet ${i} with some extra words to wrap around the line`) },
      ],
      notes: 'n',
    }];
    const entries = unzipStored(deckToPptx(deck));
    const slide = text(entries.get('ppt/slides/slide1.xml')!);
    expect(slide).toMatch(/more rows/);
    expect(deckToPdf(deck).length).toBeGreaterThan(1000);
    // CSV/HTML still carry the full table.
    expect(deckTablesCsv(deck)).toContain('row-79');
    expect(deckToHtml(deck)).toContain('row-79');
  });

  it('handles an empty deck without crashing', () => {
    const deck = { ...fixtureDeck(), slides: [], images: {} };
    expect(deckToPptx(deck).length).toBeGreaterThan(1000);
    const pdf = new TextDecoder('latin1').decode(deckToPdf(deck));
    expect(pdf).toContain('/Count 1');
    expect(deckTablesCsv(deck)).toBe('');
  });
});
