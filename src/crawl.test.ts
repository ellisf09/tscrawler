import { afterEach, describe, expect, it, vi } from "vitest";
import {
  crawlSiteAsync,
  getFirstParagraphFromHTML,
  getHeadingFromHTML,
  getImagesFromHTML,
  getURLsFromHTML,
  extractPageData,
  normalizeURL,
} from "./crawl.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const emptyPageRecord = (url: string, outgoing_links: string[] = []) => ({
  url,
  heading: "",
  first_paragraph: "",
  outgoing_links,
  image_urls: [],
});

describe("getHTML", () => {
  it("fetches pages with a User-Agent and extracts discovered links", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const html =
        input.toString() === "https://example.com"
          ? '<a href="/page">Page</a>'
          : "<html></html>";
      return new Response(html, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "log").mockImplementation(() => {});

    await expect(crawlSiteAsync("https://example.com", 1, 10)).resolves.toEqual({
      "example.com": emptyPageRecord("https://example.com", [
        "https://example.com/page",
      ]),
      "example.com/page": emptyPageRecord("https://example.com/page"),
    });
    expect(fetchMock).toHaveBeenCalledWith("https://example.com", {
      headers: { "User-Agent": "BootCrawler/1.0" },
    });
  });

  it("reports HTTP errors and stops crawling that page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 404 })));
    vi.spyOn(console, "log").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(crawlSiteAsync("https://example.com", 3, 10)).resolves.toEqual({
      "example.com": emptyPageRecord("https://example.com"),
    });
    expect(errorSpy).toHaveBeenCalled();
  });

  it("reports non-HTML responses and stops crawling that page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("Not HTML", { headers: { "content-type": "text/plain" } }),
      ),
    );
    vi.spyOn(console, "log").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(crawlSiteAsync("https://example.com", 3, 10)).resolves.toEqual({
      "example.com": emptyPageRecord("https://example.com"),
    });
    expect(errorSpy).toHaveBeenCalled();
  });

  it("catches network errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network failure")));
    vi.spyOn(console, "log").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(crawlSiteAsync("https://example.com", 3, 10)).resolves.toEqual({
      "example.com": emptyPageRecord("https://example.com"),
    });
    expect(errorSpy).toHaveBeenCalled();
  });
});

describe("crawlSiteAsync", () => {
  it("recursively crawls same-domain pages once and stores extracted data", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = input.toString();
      const html =
        url === "https://crawler.example/"
          ? '<a href="/page">Page</a><a href="/page">Page again</a><a href="https://other.example/">External</a>'
          : '<a href="/">Home</a>';
      return new Response(html, {
        headers: { "content-type": "text/html" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "log").mockImplementation(() => {});

    await expect(crawlSiteAsync("https://crawler.example/", 2, 10)).resolves.toEqual({
      "crawler.example": emptyPageRecord("https://crawler.example/", [
        "https://crawler.example/page",
        "https://crawler.example/page",
        "https://other.example/",
      ]),
      "crawler.example/page": emptyPageRecord("https://crawler.example/page", [
        "https://crawler.example/",
      ]),
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not fetch links from another domain", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('<a href="https://other.example/">External</a>', {
        headers: { "content-type": "text/html" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "log").mockImplementation(() => {});

    await expect(crawlSiteAsync("https://crawler.example/", 3, 10)).resolves.toEqual({
      "crawler.example": emptyPageRecord("https://crawler.example/", [
        "https://other.example/",
      ]),
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("limits the number of concurrent requests", async () => {
    let activeRequests = 0;
    let maxActiveRequests = 0;
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = input.toString();
      activeRequests++;
      maxActiveRequests = Math.max(maxActiveRequests, activeRequests);
      await new Promise<void>((resolve) => setTimeout(resolve, 10));
      activeRequests--;

      const html =
        url === "https://crawler.example/"
          ? '<a href="/one"></a><a href="/two"></a>'
          : "<html></html>";
      return new Response(html, {
        headers: { "content-type": "text/html" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "log").mockImplementation(() => {});

    await expect(crawlSiteAsync("https://crawler.example/", 2, 10)).resolves.toEqual({
      "crawler.example": emptyPageRecord("https://crawler.example/", [
        "https://crawler.example/one",
        "https://crawler.example/two",
      ]),
      "crawler.example/one": emptyPageRecord("https://crawler.example/one"),
      "crawler.example/two": emptyPageRecord("https://crawler.example/two"),
    });
    expect(maxActiveRequests).toBe(2);
  });

  it("stops adding unique pages after reaching maxPages", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const html =
        input.toString() === "https://crawler.example/"
          ? '<a href="/one"></a><a href="/two"></a><a href="/three"></a><a href="/four"></a>'
          : "<html></html>";
      return new Response(html, {
        headers: { "content-type": "text/html" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    await expect(crawlSiteAsync("https://crawler.example/", 5, 3)).resolves.toEqual({
      "crawler.example": emptyPageRecord("https://crawler.example/", [
        "https://crawler.example/one",
        "https://crawler.example/two",
        "https://crawler.example/three",
        "https://crawler.example/four",
      ]),
      "crawler.example/one": emptyPageRecord("https://crawler.example/one"),
      "crawler.example/two": emptyPageRecord("https://crawler.example/two"),
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(logSpy).toHaveBeenCalledWith(
      "Reached maximum number of pages to crawl.",
    );
  });
});

describe("normalizeURL", () => {
  it("removes the protocol", () => {
    expect(normalizeURL("https://blog.boot.dev/path")).toBe("blog.boot.dev/path");
  });

  it("removes a trailing slash", () => {
    expect(normalizeURL("https://blog.boot.dev/path/")).toBe("blog.boot.dev/path");
  });

  it("normalizes the hostname and path to lowercase", () => {
    expect(normalizeURL("HTTPS://BLOG.BOOT.DEV/Some/Path")).toBe("blog.boot.dev/some/path");
  });

  it("removes the root path slash", () => {
    expect(normalizeURL("https://blog.boot.dev/")).toBe("blog.boot.dev");
  });

  it("ignores query strings and fragments", () => {
    expect(normalizeURL("https://blog.boot.dev/path?query=1#section")).toBe("blog.boot.dev/path");
  });

  it("throws for an invalid URL", () => {
    expect(() => normalizeURL("not a URL")).toThrow();
  });
});

describe("getHeadingFromHTML", () => {
  it("returns the text content of an h1", () => {
    expect(getHeadingFromHTML("<html><body><h1>Test Title</h1></body></html>")).toBe(
      "Test Title",
    );
  });

  it("uses the h2 when no h1 exists", () => {
    expect(getHeadingFromHTML("<html><body><h2>Fallback Title</h2></body></html>")).toBe(
      "Fallback Title",
    );
  });

  it("returns an empty string when no heading exists", () => {
    expect(getHeadingFromHTML("<html><body><p>Content</p></body></html>")).toBe("");
  });

  it("prefers h1 when both h1 and h2 exist", () => {
    expect(getHeadingFromHTML("<h1>Primary</h1><h2>Secondary</h2>")).toBe("Primary");
  });
});

describe("getFirstParagraphFromHTML", () => {
  it("prefers the first paragraph inside main", () => {
    const html = `
      <html><body>
        <p>Outside paragraph.</p>
        <main><p>Main paragraph.</p></main>
      </body></html>
    `;
    expect(getFirstParagraphFromHTML(html)).toBe("Main paragraph.");
  });

  it("returns the first paragraph when main is absent", () => {
    expect(getFirstParagraphFromHTML("<p>First</p><p>Second</p>")).toBe("First");
  });

  it("returns an empty string when no paragraph exists", () => {
    expect(getFirstParagraphFromHTML("<html><body><main></main></body></html>")).toBe(
      "",
    );
  });

  it("extracts nested text from the first main paragraph", () => {
    expect(getFirstParagraphFromHTML("<main><p>Hello <strong>there</strong>!</p></main>")).toBe(
      "Hello there!",
    );
  });
});

describe("getURLsFromHTML", () => {
  it("converts relative links to absolute URLs", () => {
    const html = '<a href="/path/one"><span>Boot.dev</span></a>';
    expect(getURLsFromHTML(html, "https://crawler-test.com")).toEqual([
      "https://crawler-test.com/path/one",
    ]);
  });

  it("returns all anchor URLs in document order", () => {
    const html = `
      <a href="/first">First</a>
      <a href="https://other.example/second">Second</a>
      <a href="../third">Third</a>
    `;
    expect(getURLsFromHTML(html, "https://crawler-test.com/dir/page")).toEqual([
      "https://crawler-test.com/first",
      "https://other.example/second",
      "https://crawler-test.com/third",
    ]);
  });

  it("skips anchors without an href", () => {
    expect(getURLsFromHTML("<a>Missing link</a><a href='/ok'>OK</a>", "https://example.com")).toEqual([
      "https://example.com/ok",
    ]);
  });
});

describe("getImagesFromHTML", () => {
  it("converts relative image sources to absolute URLs", () => {
    expect(getImagesFromHTML('<img src="/logo.png" alt="Logo">', "https://crawler-test.com")).toEqual([
      "https://crawler-test.com/logo.png",
    ]);
  });

  it("returns all image URLs in document order", () => {
    const html = `
      <img src="images/first.png">
      <img src="https://cdn.example/second.png">
    `;
    expect(getImagesFromHTML(html, "https://crawler-test.com/articles/page")).toEqual([
      "https://crawler-test.com/articles/images/first.png",
      "https://cdn.example/second.png",
    ]);
  });

  it("skips images without a src attribute", () => {
    expect(getImagesFromHTML("<img alt='missing'><img src='/ok.png'>", "https://example.com")).toEqual([
      "https://example.com/ok.png",
    ]);
  });
});

describe("extractPageData", () => {
  it("extracts all page data", () => {
    const pageURL = "https://crawler-test.com";
    const html = `
      <html><body>
        <h1>Test Title</h1>
        <p>This is the first paragraph.</p>
        <a href="/link1">Link 1</a>
        <img src="/image1.jpg" alt="Image 1">
      </body></html>
    `;

    expect(extractPageData(html, pageURL)).toEqual({
      url: "https://crawler-test.com",
      heading: "Test Title",
      first_paragraph: "This is the first paragraph.",
      outgoing_links: ["https://crawler-test.com/link1"],
      image_urls: ["https://crawler-test.com/image1.jpg"],
    });
  });

  it("uses the h2 fallback and main paragraph", () => {
    const html = `
      <h2>Secondary heading</h2>
      <p>Outside paragraph.</p>
      <main><p>Main paragraph.</p></main>
    `;

    expect(extractPageData(html, "https://example.com/page")).toEqual({
      url: "https://example.com/page",
      heading: "Secondary heading",
      first_paragraph: "Main paragraph.",
      outgoing_links: [],
      image_urls: [],
    });
  });

  it("returns empty content and link arrays when the HTML has no page data", () => {
    expect(extractPageData("<html><body></body></html>", "https://example.com")).toEqual({
      url: "https://example.com",
      heading: "",
      first_paragraph: "",
      outgoing_links: [],
      image_urls: [],
    });
  });
});
