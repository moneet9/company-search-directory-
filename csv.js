// Browser: globalThis.FileSureCSV. Node: require('./csv.js').
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FileSureCSV = api;
})(globalThis, function () {
  'use strict';

  const REQUIRED = ['company_number', 'name', 'old_name', 'state', 'incorporated', 'status', 'paid_up_capital_inr'];

  function parseRows(text) {
    if (typeof text !== 'string') throw new TypeError('CSV must be text.');
    text = text.replace(/^\uFEFF/, '');
    const rows = [];
    let row = [], field = '', quoted = false, closed = false;
    const endField = () => { row.push(field); field = ''; closed = false; };
    const endRow = () => { endField(); rows.push(row); row = []; };
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else { quoted = false; closed = true; }
        } else field += c;
      } else if (c === ',') endField();
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        endRow();
      } else if (c === '"') {
        if (field || closed) throw new Error('Unexpected quote in CSV.');
        quoted = true;
      } else {
        if (closed) throw new Error('Unexpected text after a CSV quote.');
        field += c;
      }
    }
    if (quoted) throw new Error('Unclosed CSV quote.');
    if (field || closed || row.length) endRow();
    return rows;
  }

  function parseCSV(text) {
    const rows = parseRows(text);
    if (!rows.length) throw new Error('CSV is empty.');
    const headers = rows.shift().map(s => s.trim());
    if (new Set(headers).size !== headers.length) throw new Error('Duplicate CSV headers.');
    for (const key of REQUIRED) if (!headers.includes(key)) throw new Error(`Missing CSV column: ${key}`);
    const seen = new Set();
    const records = [];
    rows.forEach((values, index) => {
      if (values.length === 1 && values[0] === '') return;
      const line = index + 2;
      if (values.length !== headers.length) throw new Error(`CSV row ${line} has the wrong number of fields.`);
      const record = Object.fromEntries(headers.map((key, i) => [key, values[i].trim()]));
      for (const key of REQUIRED) {
        if (key !== 'old_name' && !record[key]) throw new Error(`CSV row ${line} is missing ${key}.`);
      }
      if (!/^[UL]\d{5}[A-Z]{2}\d{4}(PTC|PLC)\d{6}$/.test(record.company_number)) {
        throw new Error(`CSV row ${line} has an invalid company number.`);
      }
      if (seen.has(record.company_number)) throw new Error(`Duplicate company number at CSV row ${line}.`);
      seen.add(record.company_number);
      const date = record.incorporated;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
          new Date(date).toISOString().slice(0, 10) !== date) {
        throw new Error(`CSV row ${line} has an invalid incorporation date.`);
      }
      if (!/^\d+$/.test(record.paid_up_capital_inr) || !Number.isSafeInteger(Number(record.paid_up_capital_inr))) {
        throw new Error(`CSV row ${line} has invalid paid-up capital.`);
      }
      records.push(record);
    });
    if (!records.length) throw new Error('CSV contains no company records.');
    return records;
  }

  return { parseRows, parseCSV };
});
