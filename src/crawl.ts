import { JSDOM } from "jsdom";
import pLimit from "p-limit";

export interface ExtractedPageData {
  url: string;
  heading: string;
  first_paragraph: string;
  outgoing_links: string[];
  image_urls: string[];
}

export class ConcurrentCrawler {
  private readonly baseURL: string;
  private readonly pages: Record<string, ExtractedPageData>;
  private readonly limit: ReturnType<typeof pLimit>;
  private readonly maxPages: number;
  private shouldStop: boolean;
  private readonly allTasks: Set<Promise<void>>;
  private readonly visited: Set<string>;

  constructor(baseURL: string, maxConcurrency: number, maxPages: number) {
    this.baseURL = baseURL;
    this.pages = {};
    this.limit = pLimit(maxConcurrency);
    this.maxPages = maxPages;
    this.shouldStop = false;
    this.allTasks = new Set();
    this.visited = new Set();
  }

  private addPageVisit(normalizedURL: string): boolean {
    if (this.shouldStop) {
      return false;
    }

    if (this.visited.has(normalizedURL)) {
      return false;
    }

    if (this.visited.size >= this.maxPages) {
      this.shouldStop = true;
      console.log("Reached maximum number of pages to crawl.");
      return false;
    }

    this.visited.add(normalizedURL);
    return true;
  }

  private async getHTML(currentURL: string): Promise<string> {
    return await this.limit(async () => {
      try {
        const response = await fetch(currentURL, {
          headers: { "User-Agent": "BootCrawler/1.0" },
        });

        if (response.status >= 400) {
          console.error(
            `Error fetching ${currentURL}: HTTP status ${response.status}`,
          );
          return "";
        }

        const contentType = response.headers.get("content-type");
        if (!contentType?.toLowerCase().includes("text/html")) {
          console.error(`Error fetching ${currentURL}: response is not HTML`);
          return "";
        }

        return await response.text();
      } catch (error) {
        console.error(`Error fetching ${currentURL}:`, error);
        return "";
      }
    });
  }

  private async crawlPage(currentURL: string): Promise<void> {
    if (this.shouldStop) {
      return;
    }

    const baseURLObj = new URL(this.baseURL);
    const currentURLObj = new URL(currentURL);
    if (baseURLObj.hostname !== currentURLObj.hostname) {
      return;
    }

    const normalizedCurrentURL = normalizeURL(currentURL);
    if (!this.addPageVisit(normalizedCurrentURL)) {
      return;
    }

    console.log(`actively crawling ${currentURL}`);
    const html = await this.getHTML(currentURL);
    const data = extractPageData(html, currentURL);
    this.pages[normalizedCurrentURL] = data;
    const tasks = data.outgoing_links.map((nextURL) => {
      const task = this.crawlPage(nextURL);
      this.allTasks.add(task);
      return task.finally(() => {
        this.allTasks.delete(task);
      });
    });
    await Promise.all(tasks);
  }

  async crawl(): Promise<Record<string, ExtractedPageData>> {
    await this.crawlPage(this.baseURL);
    await Promise.all(this.allTasks);
    return this.pages;
  }
}

export async function crawlSiteAsync(
  baseURL: string,
  maxConcurrency: number,
  maxPages: number,
): Promise<Record<string, ExtractedPageData>> {
  const crawler = new ConcurrentCrawler(baseURL, maxConcurrency, maxPages);
  return await crawler.crawl();
}

export function normalizeURL(url: string): string {
  const parsedURL = new URL(url);
  const hostPath = `${parsedURL.hostname}${parsedURL.pathname}`.toLowerCase();
  return hostPath.endsWith("/") ? hostPath.slice(0, -1) : hostPath;
}

export function getHeadingFromHTML(html: string): string {
  const document = new JSDOM(html).window.document;
  const heading = document.querySelector("h1") ?? document.querySelector("h2");
  return heading?.textContent ?? "";
}

export function getFirstParagraphFromHTML(html: string): string {
  const document = new JSDOM(html).window.document;
  const paragraph =
    document.querySelector("main p") ?? document.querySelector("p");
  return paragraph?.textContent ?? "";
}

export function getURLsFromHTML(html: string, baseURL: string): string[] {
  const document = new JSDOM(html).window.document;
  return Array.from(document.querySelectorAll("a"))
    .map((anchor) => anchor.getAttribute("href"))
    .filter((href): href is string => href !== null)
    .map((href) => new URL(href, baseURL).href);
}

export function getImagesFromHTML(html: string, baseURL: string): string[] {
  const document = new JSDOM(html).window.document;
  return Array.from(document.querySelectorAll("img"))
    .map((image) => image.getAttribute("src"))
    .filter((src): src is string => src !== null)
    .map((src) => new URL(src, baseURL).href);
}

export function extractPageData(
  html: string,
  pageURL: string,
): ExtractedPageData {
  return {
    url: pageURL,
    heading: getHeadingFromHTML(html),
    first_paragraph: getFirstParagraphFromHTML(html),
    outgoing_links: getURLsFromHTML(html, pageURL),
    image_urls: getImagesFromHTML(html, pageURL),
  };
}
