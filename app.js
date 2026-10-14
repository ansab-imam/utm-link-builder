// UI wiring: reads the form, calls Utm.buildUtmUrl / Utm.buildBulk, renders results,
// and remembers inputs in localStorage.
(function () {
  'use strict';

  const STORAGE_KEY = 'utm-link-builder:v1';
  const DEFAULTS = {
    url: 'example.com/pricing', source: 'linkedin', medium: 'paid-social', campaign: 'Spring Sale 2026',
    content: 'Carousel A', term: '', separator: '-', lowercase: true,
    bulk: 'source,medium,content\nfacebook,paid-social,Video 1\ninstagram,paid-social,Story\nnewsletter,email,Header Button\ngoogle,cpc,',
  };
  const TEXT_FIELDS = ['url', 'source', 'medium', 'campaign', 'content', 'term', 'separator'];

  const $ = (id) => document.getElementById(id);
  let lastLink = '';
  let lastBulk = null;

  function load() {
    try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
  }

  function save(state) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
  }

  function readForm() {
    const state = {};
    TEXT_FIELDS.forEach((k) => { state[k] = $(k).value; });
    state.lowercase = $('lowercase').checked;
    state.bulk = $('bulk-input').value;
    return state;
  }

  function writeForm(state) {
    TEXT_FIELDS.forEach((k) => { $(k).value = state[k]; });
    $('lowercase').checked = Boolean(state.lowercase);
    $('bulk-input').value = state.bulk;
  }

  const options = (state) => ({ lowercase: state.lowercase, separator: state.separator });

  function render() {
    const state = readForm();
    save(state);
    $('copy-status').textContent = '';
    try {
      const r = Utm.buildUtmUrl(state, options(state));
      lastLink = r.url;
      $('error').hidden = true;
      $('output').hidden = false;
      $('link').textContent = r.url;
      Utm.PARAMS.forEach((p) => { $(`v-${p}`).textContent = r.values[p] || '–'; });
      const list = $('warnings');
      list.replaceChildren(...r.warnings.map((w) => Object.assign(document.createElement('li'), { textContent: w })));
      list.hidden = r.warnings.length === 0;
    } catch (err) {
      lastLink = '';
      $('error').textContent = err.message;
      $('error').hidden = false;
      $('output').hidden = true;
    }
  }

  function cell(text) {
    return Object.assign(document.createElement('td'), { textContent: text || '–' });
  }

  function buildBulk() {
    const state = readForm();
    save(state);
    const tbody = $('bulk-table').querySelector('tbody');
    try {
      const { campaign, url, term, content, source, medium } = state;
      lastBulk = Utm.buildBulk(state.bulk, { url, source, medium, campaign, term, content }, options(state));
    } catch (err) {
      lastBulk = null;
      $('bulk-table').hidden = true;
      $('bulk-status').textContent = err.message;
      $('bulk-copy').disabled = true;
      $('bulk-download').disabled = true;
      return;
    }

    tbody.replaceChildren(...lastBulk.rows.map((r) => {
      const tr = document.createElement('tr');
      const last = cell(r.url || r.error);
      r.warnings.forEach((w) => last.append(Object.assign(document.createElement('span'), { className: 'row-warn', textContent: w })));
      if (r.error) tr.className = 'row-error';
      tr.append(cell(String(r.line)), cell(r.values.source), cell(r.values.medium), cell(r.values.content), last);
      return tr;
    }));
    const { ok, failed } = lastBulk;
    $('bulk-table').hidden = lastBulk.rows.length === 0;
    $('bulk-status').textContent = lastBulk.rows.length
      ? `${ok} link${ok === 1 ? '' : 's'} built${failed ? `, ${failed} row${failed === 1 ? '' : 's'} with errors` : ''}.`
      : 'No rows found under the header.';
    $('bulk-copy').disabled = ok === 0;
    $('bulk-download').disabled = lastBulk.rows.length === 0;
  }

  async function copy(text, statusId, done) {
    try {
      await navigator.clipboard.writeText(text);
      $(statusId).textContent = done;
    } catch {
      $(statusId).textContent = 'Could not copy. Select the text and copy it manually.';
    }
  }

  function download() {
    const blob = new Blob([Utm.bulkToCsv(lastBulk.rows)], { type: 'text/csv;charset=utf-8' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'utm-links.csv' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  writeForm(load());
  $('utm-form').addEventListener('input', render);
  $('utm-form').addEventListener('submit', (e) => e.preventDefault());
  $('bulk-input').addEventListener('input', () => save(readForm()));
  $('reset').addEventListener('click', () => { writeForm(DEFAULTS); render(); });
  $('copy').addEventListener('click', () => copy(lastLink, 'copy-status', 'Copied.'));
  $('bulk-build').addEventListener('click', buildBulk);
  $('bulk-copy').addEventListener('click', () => copy(lastBulk.rows.filter((r) => r.url).map((r) => r.url).join('\n'), 'bulk-status', 'Copied all links.'));
  $('bulk-download').addEventListener('click', download);
  render();
  buildBulk();
})();
