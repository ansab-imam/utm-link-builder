// Pure UTM logic, shared by the browser and the tests.
// Written as a plain script that attaches to globalThis (no import/export) so it
// loads via a classic <script> tag on file:// and can still be imported by Node.
(function (root) {
  'use strict';

  const PARAMS = ['source', 'medium', 'campaign', 'term', 'content'];
  const REQUIRED = ['source', 'medium', 'campaign'];
  const LABELS = { url: 'Website URL', source: 'Source', medium: 'Medium', campaign: 'Campaign', term: 'Term', content: 'Content' };

  // Short forms people type in a hurry. Analytics treats each spelling as a different
  // source, so we flag them rather than silently rewrite what the user typed.
  const SOURCE_ALIASES = {
    fb: 'facebook', ig: 'instagram', insta: 'instagram', li: 'linkedin', lnkd: 'linkedin',
    yt: 'youtube', tw: 'twitter', goog: 'google', gads: 'google', tt: 'tiktok', pin: 'pinterest',
  };

  // Mediums that analytics tools recognise and group into channels out of the box.
  const COMMON_MEDIUMS = [
    'cpc', 'ppc', 'paid-social', 'paid_social', 'paidsocial', 'social', 'organic', 'email',
    'referral', 'display', 'banner', 'cpm', 'affiliate', 'sms', 'push', 'video', 'audio', 'qr', 'print',
  ];

  function isBlank(value) {
    return value === null || value === undefined || String(value).trim() === '';
  }

  // Makes a value safe and consistent: trims, lowercases, turns spaces into the chosen
  // separator, drops characters that don't belong in a tag (&, ?, #, quotes, emoji...).
  //   "Spring Sale 2026!"  ->  "spring-sale-2026"
  function normalizeValue(value, { lowercase = true, separator = '-' } = {}) {
    if (isBlank(value)) return '';
    let v = String(value).trim();
    if (lowercase) v = v.toLowerCase();
    v = v.replace(/\s+/g, separator);
    v = v.replace(/[^\p{L}\p{N}._+-]/gu, '');
    if (separator) {
      const s = separator.replace(/[-_]/g, '\\$&');
      v = v.replace(new RegExp(`${s}{2,}`, 'g'), separator).replace(new RegExp(`^${s}+|${s}+$`, 'g'), '');
    }
    return v;
  }

  function parseUrl(raw) {
    if (isBlank(raw)) throw new RangeError('Website URL is required');
    let text = String(raw).trim();
    if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`;
    let url;
    try { url = new URL(text); } catch { throw new RangeError(`"${raw}" is not a valid URL`); }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new RangeError('URL must start with http:// or https://');
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') throw new RangeError(`"${raw}" is missing a domain like example.com`);
    return url;
  }

  // Builds one tagged link. Keeps the page's existing query string and #anchor,
  // replaces any utm_ tags already on it, and returns the cleaned values plus warnings.
  function buildUtmUrl(input, options = {}) {
    const url = parseUrl(input.url);
    const values = {};
    PARAMS.forEach((p) => { values[p] = normalizeValue(input[p], options); });
    REQUIRED.forEach((p) => {
      if (!values[p]) throw new RangeError(`${LABELS[p]} is required`);
    });

    const warnings = [];
    const replaced = PARAMS.filter((p) => url.searchParams.has(`utm_${p}`));
    if (replaced.length) warnings.push(`Replaced the ${replaced.map((p) => `utm_${p}`).join(', ')} already on the URL`);
    PARAMS.forEach((p) => url.searchParams.delete(`utm_${p}`));
    PARAMS.forEach((p) => { if (values[p]) url.searchParams.set(`utm_${p}`, values[p]); });

    const alias = SOURCE_ALIASES[values.source.toLowerCase()];
    if (alias) warnings.push(`Source "${values.source}" is usually written "${alias}". Pick one spelling and use it everywhere.`);
    if (!COMMON_MEDIUMS.includes(values.medium.toLowerCase())) {
      warnings.push(`Medium "${values.medium}" isn't a common one (cpc, social, email, referral...). Check it matches how your analytics groups traffic.`);
    }
    if (values.source.toLowerCase() === values.medium.toLowerCase()) {
      warnings.push('Source and medium are the same. Source is where (facebook), medium is how (paid-social).');
    }

    return { url: url.toString(), values, warnings };
  }

  // Minimal RFC 4180 CSV parser: commas, quoted fields, "" escapes, CRLF or LF.
  // Returns every record, blank ones included, so record numbers match the sheet.
  function parseCsvRecords(text) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    const s = String(text ?? '').replace(/^﻿/, '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quoted) {
        if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && s[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  const isBlankRow = (r) => r.every((f) => f.trim() === '');

  // Same as parseCsvRecords, without blank rows.
  function parseCsv(text) {
    return parseCsvRecords(text).filter((r) => !isBlankRow(r));
  }

  function csvField(value) {
    const v = String(value ?? '');
    return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  }

  function toCsv(rows) {
    return rows.map((r) => r.map(csvField).join(',')).join('\r\n');
  }

  // Bulk mode. The first row is a header naming any of: url, source, medium, campaign,
  // term, content (a "utm_" prefix is fine). Blank cells, or missing columns, fall back
  // to `defaults`, so a sheet with just "source,medium" reuses the single-link form.
  function buildBulk(csvText, defaults = {}, options = {}) {
    // Keep each row's position in the pasted text so errors point at the right row,
    // even when blank lines sit between rows.
    const table = parseCsvRecords(csvText)
      .map((cells, i) => ({ cells, line: i + 1 }))
      .filter((r) => !isBlankRow(r.cells));
    if (!table.length) return { rows: [], ok: 0, failed: 0 };
    const header = table[0].cells.map((h) => h.trim().toLowerCase().replace(/^utm_/, ''));
    const columns = header.map((h) => (h === 'url' || PARAMS.includes(h) ? h : null));
    if (!columns.some(Boolean)) {
      throw new RangeError('The first row must be a header, for example: url,source,medium,campaign,content');
    }

    const rows = table.slice(1).map(({ cells, line }) => {
      const input = { ...defaults };
      columns.forEach((key, c) => { if (key && !isBlank(cells[c])) input[key] = cells[c].trim(); });
      try {
        const r = buildUtmUrl(input, options);
        return { line, input, values: r.values, url: r.url, warnings: r.warnings, error: '' };
      } catch (err) {
        return { line, input, values: input, url: '', warnings: [], error: err.message };
      }
    });
    const ok = rows.filter((r) => r.url).length;
    return { rows, ok, failed: rows.length - ok };
  }

  function bulkToCsv(rows) {
    const head = ['url', ...PARAMS.map((p) => `utm_${p}`), 'tagged_url', 'error'];
    const body = rows.map((r) => [r.input.url, ...PARAMS.map((p) => r.values[p]), r.url, r.error]);
    return toCsv([head, ...body]);
  }

  root.Utm = { PARAMS, normalizeValue, buildUtmUrl, parseCsv, toCsv, buildBulk, bulkToCsv };
})(typeof globalThis !== 'undefined' ? globalThis : this);
