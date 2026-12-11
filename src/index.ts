import { crawlSiteAsync } from "./crawl.js";
import { writeJSONReport } from "./report.js";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length !== 3) {
    console.error(
      "Usage: npm run start <URL> <maxConcurrency> <maxPages>",
    );
    process.exit(1);
  }

  const [baseURL, maxConcurrencyArg, maxPagesArg] = args;
  const maxConcurrency = Number(maxConcurrencyArg);
  const maxPages = Number(maxPagesArg);
  if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1) {
    console.error("Error: maxConcurrency must be a positive integer.");
    process.exit(1);
  }
  if (!Number.isInteger(maxPages) || maxPages < 0) {
    console.error("Error: maxPages must be a non-negative integer.");
    process.exit(1);
  }

  console.log(`Starting crawl at: ${baseURL}`);
  const pages = await crawlSiteAsync(baseURL, maxConcurrency, maxPages);
  writeJSONReport(pages, "report.json");
  console.log(pages);
  console.log("Finished crawling.");
  const firstPage = Object.values(pages)[0];
  if (firstPage) {
    console.log(
      `First page record: ${firstPage["url"]} - ${firstPage["heading"]}`,
    );
  }
}

main();
