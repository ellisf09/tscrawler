import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { writeJSONReport } from "./report.js";

describe("writeJSONReport", () => {
  let directory = "";

  afterEach(() => {
    if (directory) {
      rmSync(directory, { recursive: true, force: true });
      directory = "";
    }
  });

  it("writes page data as a sorted, indented JSON array", () => {
    directory = mkdtempSync(join(tmpdir(), "tscrawler-report-"));
    const filename = join(directory, "report.json");
    const pageData = {
      second: {
        url: "https://example.com/z",
        heading: "Second",
        first_paragraph: "",
        outgoing_links: [],
        image_urls: [],
      },
      first: {
        url: "https://example.com/a",
        heading: "First",
        first_paragraph: "First paragraph.",
        outgoing_links: ["https://example.com/z"],
        image_urls: [],
      },
    };

    writeJSONReport(pageData, filename);

    const fileContents = readFileSync(filename, "utf8");
    expect(JSON.parse(fileContents)).toEqual([
      pageData.first,
      pageData.second,
    ]);
    expect(fileContents).toBe(
      JSON.stringify([pageData.first, pageData.second], null, 2),
    );
  });
});
