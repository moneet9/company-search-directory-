(function () {
  'use strict';
  const { parseCSV } = globalThis.FileSureCSV;
  const { search, readSearchParams, writeSearchParams, PAGE_SIZE } = globalThis.FileSureSearch;
  const $ = id => document.getElementById(id);
  const input = $('search-input');
  const stateFilter = $('state-filter');
  const statusFilter = $('status-filter');
  const results = $('results');
  let records = null;
  let limit = PAGE_SIZE;
  let timer;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function copyIcon() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', 'M7 6h9v11H7z M4 13H3V3h9v1');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
    return svg;
  }

  function currency(value) {
    const amount = Number(value);
    const format = n => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n);
    if (amount >= 10000000) return '₹' + format(amount / 10000000) + ' crore';
    if (amount >= 100000) return '₹' + format(amount / 100000) + ' lakh';
    return '₹' + format(amount);
  }

  function dateLabel(value) {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
    }).format(new Date(value));
  }

  async function copyNumber(number, button) {
    const label = button.querySelector('span');
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(number);
    } catch (_) {
      const area = element('textarea');
      area.value = number;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch (_) { /* Selectable fallback below. */ }
      area.remove();
      button.focus();
      if (!copied) {
        label.textContent = 'Copy unavailable';
        setTimeout(() => { label.textContent = 'Copy'; }, 2500);
        return;
      }
    }
    label.textContent = 'Copied';
    setTimeout(() => { label.textContent = 'Copy'; }, 2500);
  }

  function makeCard(record, match) {
    const card = element('article', 'company-card');
    const heading = element('div', 'card-heading');
    heading.append(element('h3', '', record.name));
    const statusClass = {
      'Active': 'active', 'Strike Off': 'strike',
      'Under Liquidation': 'liquidation', 'Amalgamated': 'amalgamated'
    }[record.status] || '';
    heading.append(element('span', 'status ' + statusClass, record.status));
    card.append(heading);
    if (record.old_name) {
      const former = element('p', 'former');
      former.append(element('strong', '', 'Formerly '), document.createTextNode(record.old_name));
      card.append(former);
    }
    const numberLine = element('div', 'number-line');
    numberLine.append(element('span', 'company-number', record.company_number));
    const copy = element('button', 'copy-button');
    copy.type = 'button';
    copy.setAttribute('aria-label', 'Copy company number ' + record.company_number);
    copy.setAttribute('aria-live', 'polite');
    copy.append(copyIcon(), element('span', '', 'Copy'));
    copy.addEventListener('click', () => copyNumber(record.company_number, copy));
    numberLine.append(copy);
    card.append(numberLine);
    const details = element('dl', 'card-details');
    for (const [label, value] of [
      ['State', record.state], ['Incorporated', dateLabel(record.incorporated)],
      ['Paid-up capital', currency(record.paid_up_capital_inr)]
    ]) {
      const pair = element('div');
      pair.append(element('dt', '', label), element('dd', '', value));
      details.append(pair);
    }
    card.append(details);
    if (match && match.field === 'old') card.append(element('p', 'former', 'Matched the former name'));
    if (match && (match.kind === 'did-you-mean' || match.kind.startsWith('typo-'))) {
      const choose = element('button', 'text-button', 'Search this ' +
        (match.kind === 'did-you-mean' ? 'number' : 'name'));
      choose.type = 'button';
      choose.addEventListener('click', () => runExample(match.kind === 'did-you-mean'
        ? record.company_number : match.field === 'old' ? record.old_name : record.name));
      card.append(choose);
    }
    return card;
  }

  function params() {
    return { query: input.value, state: stateFilter.value, status: statusFilter.value };
  }

  function updateURL(mode) {
    const url = new URL(location.href);
    for (const key of ['q', 'state', 'status']) url.searchParams.delete(key);
    for (const [key, value] of writeSearchParams(params())) url.searchParams.set(key, value);
    if (url.href !== location.href) history[mode + 'State'](null, '', url);
  }

  function notice(message) {
    const n = $('notice');
    n.replaceChildren(element('p', 'notice', message));
  }

  function emptyState(title, message, action, handler) {
    const box = element('div', 'empty-card');
    box.append(element('h3', '', title), element('p', '', message));
    if (action) {
      const button = element('button', 'text-button', action);
      button.type = 'button';
      button.addEventListener('click', handler);
      box.append(button);
    }
    results.append(box);
  }

  function resetFilters() {
    stateFilter.value = '';
    statusFilter.value = '';
    refresh('push');
  }

  function render() {
    if (!records) return;
    const options = params();
    const browsing = !options.query.trim();
    let result;
    if (browsing) {
      const filtered = records.filter(r => (!options.state || r.state === options.state) &&
        (!options.status || r.status === options.status));
      result = {
        state: filtered.length ? 'results' : 'filters-hidden',
        results: filtered.slice(0, limit).map(record => ({ record, kind: 'browse' })),
        total: filtered.length, unfilteredTotal: records.length,
        hiddenCount: records.length - filtered.length, hasMore: filtered.length > limit
      };
    } else result = search(records, { ...options, limit });
    $('results-title').textContent = browsing ? 'Browse companies' : 'Search results';
    $('result-count').textContent = result.total + (browsing ? ' companies' : ' results') +
      (result.total ? ' · Showing ' + result.results.length : '');
    $('reset-filters').hidden = !options.state && !options.status;
    $('notice').replaceChildren();
    results.replaceChildren();
    $('show-more').hidden = !result.hasMore;
    if (result.commonOnly) notice('Add more of the company name to narrow these results.');
    if (result.state === 'too-short') {
      emptyState('Search is too short', 'Enter at least 3 characters for a name or 6 for a company number.');
      return;
    }
    if (result.state === 'too-long') {
      emptyState('Search is too long', 'Please use 150 characters or fewer.');
      return;
    }
    if (result.state === 'no-match') {
      emptyState('No companies found', 'Try a shorter name or check the company number.');
      return;
    }
    if (result.state === 'filters-hidden') {
      emptyState('Matches are hidden by filters', result.hiddenCount +
        ' matching records are outside the selected filters.', 'Clear filters', resetFilters);
      return;
    }
    if (result.hiddenCount) notice(result.hiddenCount + ' additional matches are outside the selected filters.');
    const suggestions = result.results.filter(m => m.kind === 'did-you-mean' || m.kind.startsWith('typo-'));
    const normal = result.results.filter(m => !suggestions.includes(m));
    for (const match of normal) results.append(makeCard(match.record, match));
    if (suggestions.length) {
      results.append(element('h3', 'suggestion-title', 'Did you mean'));
      for (const match of suggestions) results.append(makeCard(match.record, match));
    }
  }

  function refresh(mode) {
    clearTimeout(timer);
    limit = PAGE_SIZE;
    if (mode) updateURL(mode);
    render();
  }

  function runExample(query) {
    input.value = query;
    stateFilter.value = '';
    statusFilter.value = '';
    refresh('push');
    input.focus();
  }

  function restoreURL() {
    const p = readSearchParams(location.search);
    input.value = p.query;
    stateFilter.value = Array.from(stateFilter.options).some(o => o.value === p.state) ? p.state : '';
    statusFilter.value = Array.from(statusFilter.options).some(o => o.value === p.status) ? p.status : '';
    refresh();
  }

  function fillFilter(select, values) {
    for (const value of Array.from(new Set(values)).sort((a, b) => a.localeCompare(b, 'en'))) {
      const option = element('option', '', value);
      option.value = value;
      select.append(option);
    }
  }

  async function load() {
    records = null;
    $('result-count').textContent = 'Loading company data…';
    $('notice').replaceChildren();
    results.replaceChildren();
    $('show-more').hidden = true;
    try {
      const response = await fetch('./companies.csv', { cache: 'no-cache' });
      if (!response.ok) throw new Error('CSV request failed');
      records = parseCSV(await response.text());
      stateFilter.options.length = 1;
      statusFilter.options.length = 1;
      fillFilter(stateFilter, records.map(r => r.state));
      fillFilter(statusFilter, records.map(r => r.status));
      restoreURL();
    } catch (_) {
      records = null;
      $('result-count').textContent = 'Company data unavailable';
      emptyState('Company data could not be loaded',
        'Please try again. If you are opening this locally, use an HTTP server.',
        'Retry', load);
    }
  }

  $('search-form').addEventListener('submit', event => {
    event.preventDefault();
    refresh('push');
  });
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => refresh('replace'), 180);
  });
  for (const select of [stateFilter, statusFilter]) select.addEventListener('change', () => refresh('push'));
  $('reset-filters').addEventListener('click', resetFilters);
  document.querySelectorAll('[data-query]').forEach(button =>
    button.addEventListener('click', () => runExample(button.dataset.query)));
  $('show-more').addEventListener('click', () => {
    limit += PAGE_SIZE;
    render();
    if ($('show-more').hidden) {
      $('result-count').tabIndex = -1;
      $('result-count').focus();
    }
  });
  window.addEventListener('popstate', () => { if (records) restoreURL(); });
  load();
})();
