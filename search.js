// Browser: globalThis.FileSureSearch. Node: require('./search.js').
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FileSureSearch = api;
})(globalThis, function () {
  'use strict';

  const PAGE_SIZE = 20;
  const MAX_QUERY_LENGTH = 150;
  const basic = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const numberForm = s => basic(s).replace(/\s/g, '');
  const expanded = s => basic(s).replace(/\bpvt\b/g, 'private').replace(/\bltd\b/g, 'limited');

  function commonWordsOnly(query) {
    const words = expanded(query).replace(/[().,]/g, ' ').trim().split(/\s+/);
    return words.length > 0 && words.every(word => ['private', 'limited', 'india'].includes(word));
  }

  function nameParts(s) {
    let text = basic(s).replace(/[().,]/g, ' ').replace(/\s+/g, ' ').trim()
      .replace(/\bpvt\b/g, 'private').replace(/\bltd\b/g, 'limited');
    let suffix = '';
    if (/\bprivate limited$/.test(text)) {
      suffix = 'private';
      text = text.replace(/\bprivate limited$/, '').trim();
    } else if (/\blimited$/.test(text)) {
      suffix = 'public';
      text = text.replace(/\blimited$/, '').trim();
    }
    return { core: text.replace(/\s/g, ''), suffix, wordCount: text ? text.split(/\s+/).length : 0 };
  }

  // Optimal string alignment distance, including adjacent transpositions.
  function editDistance(a, b) {
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    let beforePrevious = null;
    for (let i = 1; i <= a.length; i++) {
      const current = [i];
      for (let j = 1; j <= b.length; j++) {
        let d = Math.min(current[j - 1] + 1, previous[j] + 1,
          previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          d = Math.min(d, beforePrevious[j - 2] + 1);
        }
        current.push(d);
      }
      beforePrevious = previous;
      previous = current;
    }
    return previous[b.length];
  }

  function fuzzyDistance(query, candidate) {
    const allowance = query.length >= 8 ? 2 : query.length >= 4 ? 1 : 0;
    if (!allowance || !candidate) return Infinity;
    let best = Infinity;
    // Compare against nearby-length substrings so shortened names also tolerate typos.
    for (let length = Math.max(1, query.length - allowance);
      length <= Math.min(candidate.length, query.length + allowance); length++) {
      for (let start = 0; start + length <= candidate.length; start++) {
        const d = editDistance(query, candidate.slice(start, start + length));
        if (d < best) best = d;
        if (best === 0) return 0;
      }
    }
    return best <= allowance ? best : Infinity;
  }

  function isNumberQuery(q) {
    const compact = numberForm(q);
    return (/^[a-z0-9]+$/.test(compact) ||
      (compact.length === 21 && (compact.match(/[^a-z0-9]/g) || []).length === 1)) &&
      (/^\d+$/.test(compact) || (compact.match(/\d/g) || []).length >= 3);
  }

  function singleNumberError(a, b) {
    if (a.length !== b.length) return false;
    const different = [];
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) different.push(i);
    return different.length === 1 || (different.length === 2 &&
      a[different[0]] === b[different[1]] && a[different[1]] === b[different[0]]);
  }

  function matchNumber(record, q) {
    const n = numberForm(record.company_number);
    if (q === n) return { rank: 0, kind: 'exact-number', quality: 0, suffixPenalty: 0 };
    if (q.length >= 6 && n.includes(q)) {
      return { rank: 3, kind: 'partial-number', quality: n.indexOf(q), suffixPenalty: 0 };
    }
    // A full-length substitution or adjacent swap is always a suggestion.
    if (singleNumberError(q, n)) {
      return { rank: 5, kind: 'did-you-mean', quality: 1, suffixPenalty: 0 };
    }
    return null;
  }

  function matchName(value, query, former) {
    if (!value) return null;
    const source = expanded(value);
    const q = expanded(query);
    const a = nameParts(value);
    const b = nameParts(query);
    const suffixPenalty = b.suffix && a.suffix !== b.suffix ? 1 : 0;
    const field = former ? 'old' : 'current';
    if (source === q) {
      return { rank: former ? 2 : 1, kind: 'exact-' + field, field, suffixPenalty, quality: 0 };
    }
    // Suffix-only queries can still find names with that suffix.
    if (!b.core && b.suffix && a.suffix === b.suffix) {
      return { rank: 3, kind: 'partial-' + field, field, suffixPenalty, quality: 2 };
    }
    if (!b.core) return null;
    const pos = a.core.indexOf(b.core);
    if (pos !== -1) {
      const quality = a.core === b.core ? 0 : pos === 0 ? 1 : 2;
      return { rank: 3, kind: 'partial-' + field, field, suffixPenalty, quality };
    }
    const distance = fuzzyDistance(b.core, a.core);
    if (Number.isFinite(distance)) {
      return { rank: 4, kind: 'typo-' + field, field, suffixPenalty, quality: distance, wordCount: a.wordCount };
    }
    return null;
  }

  function compare(a, b) {
    return a.rank - b.rank || a.suffixPenalty - b.suffixPenalty ||
      a.quality - b.quality ||
      (a.rank === 4 && b.rank === 4 ? a.wordCount - b.wordCount : 0) ||
      Number(a.field === 'old') - Number(b.field === 'old') ||
      a.record.company_number.localeCompare(b.record.company_number, 'en');
  }

  function search(records, options = {}) {
    const query = String(options.query || '').trim();
    const limit = Math.max(1, Math.floor(Number(options.limit) || PAGE_SIZE));
    const empty = { results: [], total: 0, unfilteredTotal: 0, hiddenCount: 0, hasMore: false, commonOnly: false };
    if (!query) return { ...empty, state: 'empty' };
    if (query.length > MAX_QUERY_LENGTH) return { ...empty, state: 'too-long' };
    const numeric = isNumberQuery(query);
    const nq = numberForm(query);
    if (numeric ? nq.length < 6 : basic(query).length < 3) return { ...empty, state: 'too-short' };
    const matches = [];
    for (const record of records) {
      let match;
      if (numeric) match = matchNumber(record, nq);
      else {
        const current = matchName(record.name, query, false);
        const former = matchName(record.old_name, query, true);
        const candidates = [current, former].filter(Boolean).map(m => ({ ...m, record }));
        candidates.sort(compare);
        match = candidates[0];
      }
      if (match) matches.push({ ...match, record });
    }
    matches.sort(compare);
    const filtered = matches.filter(({ record }) =>
      (!options.state || record.state === options.state) &&
      (!options.status || record.status === options.status));
    return {
      state: filtered.length ? 'results' : matches.length ? 'filters-hidden' : 'no-match',
      results: filtered.slice(0, limit),
      total: filtered.length,
      unfilteredTotal: matches.length,
      hiddenCount: matches.length - filtered.length,
      hasMore: filtered.length > limit,
      commonOnly: !numeric && commonWordsOnly(query)
    };
  }

  function readSearchParams(input) {
    const p = input instanceof URLSearchParams ? input : new URLSearchParams(input);
    return { query: p.get('q') || '', state: p.get('state') || '', status: p.get('status') || '' };
  }

  function writeSearchParams({ query = '', state = '', status = '' } = {}) {
    const p = new URLSearchParams();
    if (query.trim()) p.set('q', query.trim());
    if (state) p.set('state', state);
    if (status) p.set('status', status);
    return p;
  }

  return { search, readSearchParams, writeSearchParams, editDistance, PAGE_SIZE, MAX_QUERY_LENGTH };
});
