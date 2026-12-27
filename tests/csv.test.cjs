const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseCSV, parseRows } = require('../csv.js');

const csv = fs.readFileSync(path.join(__dirname, '..', 'companies.csv'), 'utf8');

test('the supplied CSV contains 600 unique company numbers', () => {
  const rows = parseCSV(csv);
  assert.equal(rows.length, 600);
  assert.equal(new Set(rows.map(r => r.company_number)).size, 600);
  assert.equal(rows[0].incorporated, '2023-07-22');
  assert.equal(rows.filter(r => !r.old_name).length, 510);
});

test('quoted commas, escaped quotes, BOM and multiline fields parse', () => {
  assert.deepEqual(parseRows('\uFEFFa,b\r\n"one, two","say ""hi""\nagain"\r\n'),
    [['a', 'b'], ['one, two', 'say "hi"\nagain']]);
});

test('malformed quoting and missing columns are rejected', () => {
  assert.throws(() => parseRows('a,"unfinished'), /Unclosed/);
  assert.throws(() => parseRows('a,"b"x'), /Unexpected text/);
  assert.throws(() => parseCSV('name,state\nA,Delhi'), /Missing CSV column/);
});

test('duplicate identifiers and invalid dates are rejected', () => {
  const lines = csv.trimEnd().split(/\r?\n/);
  assert.throws(() => parseCSV([lines[0], lines[1], lines[1]].join('\n')), /Duplicate company number/);
  assert.throws(() => parseCSV([lines[0], lines[1].replace('2023-07-22', '2023-02-31')].join('\n')), /invalid incorporation date/);
});
