import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('crossProbeHandoff.ts is byte-identical in both apps', () => {
  assert.equal(
    read('ecad-studio/src/utils/crossProbeHandoff.ts'),
    read('pcb-3d-studio/src/utils/crossProbeHandoff.ts'),
    'crossProbeHandoff.ts drift: edit both copies identically',
  );
});

test('crossProbeHandoff tests match modulo import path', () => {
  const normalize = (src) => src.replace(
    /from '(?:\.\.\/utils\/crossProbeHandoff|\.\.\/crossProbeHandoff)'/,
    "from '<crossProbeHandoff>'",
  );
  assert.equal(
    normalize(read('ecad-studio/src/utils/__tests__/crossProbeHandoff.test.ts')),
    normalize(read('pcb-3d-studio/src/__tests__/crossProbeHandoff.test.ts')),
    'crossProbeHandoff.test.ts drift beyond import path',
  );
});
