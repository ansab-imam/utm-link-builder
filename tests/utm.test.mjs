import test from 'node:test';
import assert from 'node:assert/strict';

// utm.js is a classic script that registers itself on globalThis.
await import('../utm.js');
const { normalizeValue, buildUtmUrl, parseCsv, buildBulk, bulkToCsv } = globalThis.Utm;

const base = { url: 'https://example.com/pricing', source: 'linkedin', medium: 'paid-social', campaign: 'spring-sale' };

test('normalizes values: lowercase, spaces to separator, junk removed', () => {
  assert.equal(normalizeValue('  Spring Sale 2026! '), 'spring-sale-2026');
  assert.equal(normalizeValue('Spring Sale', { separator: '_' }), 'spring_sale');
  assert.equal(normalizeValue('Spring Sale', { lowercase: false }), 'Spring-Sale');
  assert.equal(normalizeValue('Q4 -- Promo & Deals'), 'q4-promo-deals');
  assert.equal(normalizeValue(''), '');
  assert.equal(normalizeValue(undefined), '');
});

test('builds a tagged link in a fixed parameter order', () => {
  const r = buildUtmUrl({ ...base, content: 'Carousel A' });
  assert.equal(r.url, 'https://example.com/pricing?utm_source=linkedin&utm_medium=paid-social&utm_campaign=spring-sale&utm_content=carousel-a');
  assert.deepEqual(r.warnings, []);
});

test('adds https:// when the scheme is missing', () => {
  const r = buildUtmUrl({ ...base, url: 'example.com' });
  assert.ok(r.url.startsWith('https://example.com/?utm_source=linkedin'));
});

test('keeps existing query string and #anchor', () => {
  const r = buildUtmUrl({ ...base, url: 'https://example.com/shop?ref=nav#plans' });
  assert.equal(r.url, 'https://example.com/shop?ref=nav&utm_source=linkedin&utm_medium=paid-social&utm_campaign=spring-sale#plans');
});

test('replaces utm tags already on the URL and says so', () => {
  const r = buildUtmUrl({ ...base, url: 'https://example.com/?utm_source=old&utm_term=x' });
  assert.equal(r.url, 'https://example.com/?utm_source=linkedin&utm_medium=paid-social&utm_campaign=spring-sale');
  assert.match(r.warnings[0], /utm_source, utm_term/);
});

test('warns about short source names, unusual mediums and source = medium', () => {
  assert.match(buildUtmUrl({ ...base, source: 'FB' }).warnings.join(), /usually written "facebook"/);
  assert.match(buildUtmUrl({ ...base, medium: 'Facebook Ads' }).warnings.join(), /isn't a common one/);
  assert.match(buildUtmUrl({ ...base, source: 'email', medium: 'email' }).warnings.join(), /same/);
});

test('rejects missing or invalid input', () => {
  assert.throws(() => buildUtmUrl({ ...base, url: '' }), /URL is required/);
  assert.throws(() => buildUtmUrl({ ...base, url: 'not a url' }), /not a valid URL|missing a domain/);
  assert.throws(() => buildUtmUrl({ ...base, url: 'ftp://example.com' }), /http/);
  assert.throws(() => buildUtmUrl({ ...base, url: 'localhostish' }), /missing a domain/);
  assert.throws(() => buildUtmUrl({ ...base, source: '  ' }), /Source is required/);
  assert.throws(() => buildUtmUrl({ ...base, campaign: '!!!' }), /Campaign is required/);
});

test('parses CSV with quotes, escaped quotes, CRLF and blank lines', () => {
  const rows = parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n1,2');
  assert.deepEqual(rows, [['a', 'b'], ['x, y', 'say "hi"'], ['1', '2']]);
});

test('bulk: columns override defaults, blanks fall back, errors are per row', () => {
  const csv = 'Source,utm_medium,content\nfacebook,paid-social,Video 1\nnewsletter,email,\n,,';
  const out = buildBulk(csv + '\nx,cpc,', { url: 'example.com/offer', campaign: 'Black Friday' });
  assert.equal(out.ok, 3);
  assert.equal(out.rows[0].url, 'https://example.com/offer?utm_source=facebook&utm_medium=paid-social&utm_campaign=black-friday&utm_content=video-1');
  assert.equal(out.rows[1].url, 'https://example.com/offer?utm_source=newsletter&utm_medium=email&utm_campaign=black-friday');

  const bad = buildBulk('source,medium\nfacebook,', { url: 'example.com', campaign: 'c' });
  assert.equal(bad.failed, 1);
  assert.equal(bad.rows[0].error, 'Medium is required');
  assert.equal(bad.rows[0].line, 2);
});

test('bulk: header is required', () => {
  assert.throws(() => buildBulk('facebook,cpc'), /header/);
  assert.deepEqual(buildBulk(''), { rows: [], ok: 0, failed: 0 });
});

test('bulk results export as CSV with cleaned values', () => {
  const out = buildBulk('source,medium\nGoogle,CPC', { url: 'example.com', campaign: 'Spring, Sale' });
  const csv = bulkToCsv(out.rows).split('\r\n');
  assert.equal(csv[0], 'url,utm_source,utm_medium,utm_campaign,utm_term,utm_content,tagged_url,error');
  assert.equal(csv[1], 'example.com,google,cpc,spring-sale,,,https://example.com/?utm_source=google&utm_medium=cpc&utm_campaign=spring-sale,');
});

test('bulk: row numbers stay correct when blank lines sit between rows', () => {
  const csv = '\nsource,medium\nfacebook,cpc\n\n\nlinkedin,\r\n  ,  \nx,"\nemail"\ngoogle,';
  const out = buildBulk(csv, { url: 'example.com', campaign: 'c' });
  assert.deepEqual(out.rows.map((r) => [r.line, r.error]), [
    [3, ''], [6, 'Medium is required'], [8, ''], [9, 'Medium is required'],
  ]);
});
