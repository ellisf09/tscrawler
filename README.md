# TypeScript Web Crawler

A command-line web crawler that starts at a URL, follows links on the same
hostname, and writes extracted page data to a JSON report. Crawling concurrency
and the maximum number of unique pages are configurable.

## Requirements

- Node.js 20 or newer

## Setup

```sh
npm install
```

## Usage

```sh
npm run start -- <URL> <maxConcurrency> <maxPages>
```

For example:

```sh
npm run start -- https://learnwebscraping.dev/practice/ecommerce/ 3 10
```

The crawler prints progress and a page summary, then writes `report.json` in
the current working directory. The report is a JSON array sorted by page URL;
each record contains the page URL, heading, first paragraph, outgoing links,
and image URLs.

## Tests

```sh
npm test
```

## License

This project is available under the MIT License. See [LICENSE](LICENSE).
