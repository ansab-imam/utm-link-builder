# UTM Link Builder

A small, dependency-free web app for building UTM-tagged campaign links. Enter a page URL, source, medium and campaign and it gives you a clean, consistently formatted link: lowercase, spaces turned into hyphens or underscores, stray characters removed, and any old `utm_` tags on the URL replaced. It warns when something will make your reports messy, like `fb` instead of `facebook` or a medium that analytics won't recognise. It can also build a whole batch of links from a pasted CSV and export them. It is aimed at agencies, marketers and small business owners running ads, emails and social posts who want campaign traffic to show up in one place in analytics instead of split across "Facebook", "facebook" and "fb". Everything runs in the browser; nothing is sent anywhere.

## Screenshot

![Screenshot](docs/screenshot.jpg)

## Features

- Builds links with `utm_source`, `utm_medium`, `utm_campaign` and optional `utm_content` and `utm_term`
- Cleans every value: trims, lowercases (optional), turns spaces into `-` or `_`, removes characters like `&`, `?`, `#` and `!`
- Adds `https://` if you leave it off, keeps existing query strings and `#anchors`, and replaces any `utm_` tags already on the URL
- Warnings for short source names (`fb`, `ig`, `li`, `yt`...), uncommon mediums, and source and medium being the same
- Suggestions for common sources and mediums as you type
- Bulk mode: paste a CSV, get one tagged link per row, copy them all or download a CSV. Blank cells use the values from the form
- Settings saved in your browser (localStorage), a Reset button, and Copy link to clipboard
- Responsive down to 375px, keyboard accessible, no frameworks, no build step

## How to use

Open `index.html` directly in a browser. That's it.

If you prefer serving it locally (for example so the clipboard API is available in every browser), run:

```bash
npx serve .
```

and open the URL it prints.

### Bulk links

Paste rows with a header line into the **Bulk links from CSV** box and press **Build links**. The header can use any of `url, source, medium, campaign, content, term` (a `utm_` prefix is fine). Any column you leave out, and any blank cell, takes its value from the form above. So for one landing page and one campaign across several channels, you only need `source,medium,content`.

## A worked example

Using the defaults: URL `example.com/pricing`, source `linkedin`, medium `paid-social`, campaign `Spring Sale 2026`, content `Carousel A`, with hyphens and lowercase on.

1. **URL.** `example.com/pricing` has no scheme, so it becomes `https://example.com/pricing`
2. **Clean the values.** `Spring Sale 2026` becomes `spring-sale-2026` and `Carousel A` becomes `carousel-a`
3. **Add the tags in a fixed order** (source, medium, campaign, term, content):

```
https://example.com/pricing?utm_source=linkedin&utm_medium=paid-social&utm_campaign=spring-sale-2026&utm_content=carousel-a
```

The default bulk CSV reuses that URL and campaign for four channels:

```
source,medium,content
facebook,paid-social,Video 1
instagram,paid-social,Story
newsletter,email,Header Button
google,cpc,
```

That gives four links. The last row has no content, so it takes `carousel-a` from the form:

```
https://example.com/pricing?utm_source=facebook&utm_medium=paid-social&utm_campaign=spring-sale-2026&utm_content=video-1
https://example.com/pricing?utm_source=instagram&utm_medium=paid-social&utm_campaign=spring-sale-2026&utm_content=story
https://example.com/pricing?utm_source=newsletter&utm_medium=email&utm_campaign=spring-sale-2026&utm_content=header-button
https://example.com/pricing?utm_source=google&utm_medium=cpc&utm_campaign=spring-sale-2026&utm_content=carousel-a
```

If you typed `fb` as the source instead, the link would still be built, with a warning that it is usually written `facebook`. Analytics treats every spelling as a separate source, so pick one and use it everywhere.

## Run tests

Requires Node.js 20 or newer. There are no dependencies to install.

```bash
npm test
```

Tests use Node's built-in `node:test` runner and cover value cleaning, parameter order, adding a missing `https://`, keeping query strings and anchors, replacing existing tags, the warnings, rejection of missing or invalid input, CSV parsing (quotes, escaped quotes, CRLF), bulk fallbacks and per-row errors, and CSV export.

## Project structure

```
.
├── index.html          Page markup
├── styles.css          Styles
├── app.js              UI wiring, localStorage, clipboard, CSV download
├── utm.js              Pure link-building and CSV logic (no DOM)
├── tests/
│   └── utm.test.mjs    Unit tests
├── docs/
│   └── screenshot.jpg  Screenshot used in this README
├── package.json
├── LICENSE
└── README.md
```

`utm.js` is a plain script that registers `globalThis.Utm`. That lets the page load it with a normal `<script>` tag (so it works from `file://`, where ES modules are blocked) while the tests load the same file with `import`.

## License

MIT © 2026 Socialist Fox. See [LICENSE](LICENSE).
