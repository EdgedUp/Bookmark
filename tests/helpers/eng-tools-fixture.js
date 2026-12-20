'use strict';

const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

const filesDir = path.resolve(__dirname, '..', '..', 'DLA MilSpec Finder_files');
const Tools = require(path.join(filesDir, 'engineering-tools.js'));
const Utils = require(path.join(filesDir, 'catalog-utils.js'));
const Data = require(path.join(filesDir, 'reference-data.js'));

function loadBrowserScript(filename) {
  const sandbox = { window: {} };
  const code = fs.readFileSync(path.join(filesDir, filename), 'utf8');
  vm.runInNewContext(code, sandbox);
  return sandbox.window;
}

const sampleIndex = [
  {
    source: 'DLA',
    number: '5962-04215',
    numberCompact: Utils.normalizeUnifiedSearchText('5962-04215'),
    revision: 'D',
    title: 'Microcircuit, Radiation Hardened',
    metadata: 'SMD · FSC 5962 · Revision D',
    url: 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/SMD/5962-04215.pdf'
  },
  {
    source: 'DLA',
    number: 'MIL-PRF-38535',
    numberCompact: Utils.normalizeUnifiedSearchText('MIL-PRF-38535'),
    revision: 'M',
    title: 'Integrated Circuits (Microcircuits) Manufacturing',
    metadata: 'Performance Specification · Revision M',
    url: 'https://weaponssupportapps.dla.mil/Programs/MilSpec/ListDocs.aspx?BasicDoc=MIL-PRF-38535'
  },
  {
    source: 'JEDEC',
    number: 'J-STD-020F',
    numberCompact: Utils.normalizeUnifiedSearchText('J-STD-020F'),
    title: 'Moisture/reflow sensitivity classification',
    metadata: 'J-STD · Published Dec 2022',
    url: 'https://www.jedec.org/node/8433'
  },
  {
    source: 'JEDEC',
    number: 'JESD22-A104F.01',
    numberCompact: Utils.normalizeUnifiedSearchText('JESD22-A104F.01'),
    title: 'Temperature cycling',
    metadata: 'JESD · Published Apr 2023',
    url: 'https://www.jedec.org/node/8430'
  },
  {
    source: 'JEDEC',
    number: 'JESD1-OLD',
    numberCompact: Utils.normalizeUnifiedSearchText('JESD1-OLD'),
    title: 'Legacy Standard',
    metadata: 'JESD · Rescinded',
    url: 'https://www.jedec.org/node/1'
  },
  {
    source: 'IPC',
    number: 'IPC-A-610',
    numberCompact: Utils.normalizeUnifiedSearchText('IPC-A-610'),
    title: 'Acceptability of electronic assemblies',
    metadata: 'Inspection & acceptance',
    url: ''
  },
  {
    source: 'Industry',
    number: 'NASA-STD-8739.1',
    numberCompact: Utils.normalizeUnifiedSearchText('NASA-STD-8739.1'),
    title: 'Workmanship Standard for Polymeric Application',
    metadata: 'NASA · Version B',
    url: 'https://standards.nasa.gov/standard/NASA/NASA-STD-87391'
  }
];


module.exports = { filesDir, Tools, Utils, Data, loadBrowserScript, sampleIndex };
