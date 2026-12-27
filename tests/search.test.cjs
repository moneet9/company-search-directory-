const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseCSV } = require('../csv.js');
const { search, readSearchParams, writeSearchParams, editDistance } = require('../search.js');
const rows = parseCSV(fs.readFileSync(path.join(__dirname, '..', 'companies.csv'), 'utf8'));
const find = (query, options = {}) => search(rows, { query, limit: 600, ...options });
const has = (result, cin, kind) => result.results.some(m => m.record.company_number === cin && m.kind === kind);
const first = 'U63241UP2023PTC100000';

test('exact company numbers ignore spaces and case', () => {
  const result = find('u63241 up 2023 ptc 100000');
  assert.equal(result.results[0].record.company_number, first);
  assert.equal(result.results[0].kind, 'exact-number');
});

test('partial numbers require six characters', () => {
  assert.equal(find('63241').state, 'too-short');
  assert.ok(has(find('u63241'), first, 'partial-number'));
});

test('one wrong character and two swapped positions are suggestions only', () => {
  assert.ok(has(find('U63241UP2023PTC100001'), first, 'did-you-mean'));
  const swapped = first.split('');
  [swapped[2], swapped[15]] = [swapped[15], swapped[2]];
  assert.ok(has(find(swapped.join('')), first, 'did-you-mean'));
});

test('current exact names rank ahead of former exact names', () => {
  const result = find('Harbourly Electricals Private Limited');
  const former = result.results.findIndex(m => m.record.company_number === 'U16488TG1997PTC100685');
  assert.ok(former > 0);
  assert.equal(result.results[former].kind, 'exact-old');
  assert.equal(result.results[0].kind, 'exact-current');
});

test('abbreviations and spacing match without losing suffix preference', () => {
  const result = find('Blue peak Software Pvt Ltd');
  assert.ok(result.results.some(m => m.record.name === 'Bluepeak Software Private Limited'));
  const health = find('Udayan Health Care Limited');
  assert.ok(health.results.length > 0);
  assert.equal(health.results[0].suffixPenalty, 0);
  assert.ok(health.results.some(m => m.record.name === 'Udayan Healthcare Private Limited' && m.suffixPenalty === 1));
});

test('typos match both current and former names', () => {
  assert.ok(has(find('Chandka Textiles'), first, 'typo-current'));
  assert.ok(has(find('Harbourly Electricalz'), 'U16488TG1997PTC100685', 'typo-old'));
  assert.equal(editDistance('ab', 'ba'), 1);
});

test('identical names remain separate, with totals and pagination', () => {
  const result = find('Devgiri Chemicals Private Limited');
  assert.equal(result.results.filter(m => m.kind === 'exact-current').length, 5);
  const page = search(rows, { query: 'Private Limited' });
  const more = search(rows, { query: 'Private Limited', limit: 40 });
  assert.equal(page.results.length, 20);
  assert.equal(more.results.length, 40);
  assert.equal(page.total, more.total);
  assert.equal(page.hasMore, true);
  assert.deepEqual(page.results, more.results.slice(0, 20));
});

test('filters preserve counts and distinguish hidden matches', () => {
  const result = find(first, { state: 'Gujarat' });
  assert.equal(result.state, 'filters-hidden');
  assert.equal(result.total, 0);
  assert.equal(result.unfilteredTotal, 1);
  assert.equal(result.hiddenCount, 1);
  assert.equal(find(first, { state: 'Uttar Pradesh', status: 'Strike Off' }).total, 1);
});

test('empty, short, long and unmatched inputs have distinct states', () => {
  assert.equal(find('  ').state, 'empty');
  assert.equal(find('a').state, 'too-short');
  assert.equal(find('x'.repeat(151)).state, 'too-long');
  assert.equal(find('zzzzzzzzzzzzzzzzzzzz').state, 'no-match');
});

test('URL parameters round-trip query and filters', () => {
  const state = { query: 'Blue peak Software', state: 'Tamil Nadu', status: 'Strike Off' };
  assert.deepEqual(readSearchParams(writeSearchParams(state).toString()), state);
  assert.deepEqual(readSearchParams(''), { query: '', state: '', status: '' });
});

test('expanded current names outrank abbreviated former names', () => {
  const result = find('Harbourly Electricals Pvt Ltd');
  assert.equal(result.results[0].record.company_number, 'U78609RJ2019PTC145210');
  assert.equal(result.results[0].kind, 'exact-current');
  assert.ok(result.results.findIndex(m => m.kind === 'exact-old') > 0);
});

test('equal typo scores prefer fewer name words before company number', () => {
  const result = find('Chandka Textiles');
  const firstIndia = result.results.findIndex(m => m.record.name.includes('India'));
  const firstPlain = result.results.findIndex(m => m.record.name === 'Chandika Textiles Private Limited');
  assert.ok(firstPlain >= 0 && firstIndia >= 0 && firstPlain < firstIndia);
});

test('common-only searches flag the need for a more specific name', () => {
  for (const query of ['Private Limited', 'India', 'Pvt Ltd']) {
    assert.equal(find(query).commonOnly, true);
  }
  for (const query of ['Chandika Textiles', 'India Software', first, '']) {
    assert.equal(find(query).commonOnly, false);
  }
});
