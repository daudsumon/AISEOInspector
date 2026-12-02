/**
 * AI Search & GEO Inspector - Background Service Worker
 * Author: MD. Daud Sumon (md.daudsumon@gmail.com)
 * Repo: https://github.com/daudsumon/ai-seo-inspector
 */

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error("SidePanel Error:", error));

// Listen for network fetch requests from the side panel (bypasses page CORS)
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "FETCH_DOMAIN_FILES") {
    fetchCrawlerFiles(request.origin)
      .then((data) => sendResponse({ success: true, data }))
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true; // Keep message channel open for async response
  }
});

async function fetchCrawlerFiles(origin) {
  const robotsUrl = `${origin}/robots.txt`;
  const llmsUrl = `${origin}/llms.txt`;
  const llmsFullUrl = `${origin}/llms-full.txt`;

  const fetchText = async (url) => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      const contentType = res.headers.get("content-type") || "";
      const text = await res.text();
      // Guard against soft-404 HTML pages returning 200 OK
      const isHtmlFallback =
        contentType.includes("text/html") ||
        text.trim().toLowerCase().startsWith("<!doctype html") ||
        text.trim().toLowerCase().startsWith("<html");

      return {
        ok: res.ok && !isHtmlFallback,
        status: res.status,
        url,
        text: isHtmlFallback ? "" : text,
        isHtmlFallback
      };
    } catch (e) {
      return { ok: false, status: 0, url, text: "", error: e.message };
    }
  };

  const [robots, llms, llmsFull] = await Promise.all([
    fetchText(robotsUrl),
    fetchText(llmsUrl),
    fetchText(llmsFullUrl)
  ]);

  return { robots, llms, llmsFull };
}
