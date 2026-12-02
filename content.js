/**
 * AI Search & GEO Inspector - Content Script
 * Author: MD. Daud Sumon (md.daudsumon@gmail.com)
 * Repo: https://github.com/daudsumon/ai-seo-inspector
 */

(() => {
  let highlightsActive = false;

  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "ANALYZE_PAGE") {
      const analysis = analyzePageForGEO();
      sendResponse({ success: true, data: analysis });
    } else if (request.action === "TOGGLE_HIGHLIGHTS") {
      togglePageHighlights(request.enable);
      sendResponse({ success: true, active: highlightsActive });
    } else if (request.action === "SCRAPE_AIO") {
      const aioData = scrapeGoogleAIOverview();
      sendResponse({ success: true, data: aioData });
    }
    return true;
  });

  function analyzePageForGEO() {
    const url = window.location.href;
    const origin = window.location.origin;
    const title = document.title || "";
    const isGoogleSerp =
      /google\.[a-z.]+\/search/i.test(url);

    // 1. Extract main readable text blocks
    const contentNodes = Array.from(
      document.querySelectorAll("article p, main p, article li, main li, p, li")
    ).filter((el) => {
      const text = el.innerText.trim();
      return text.length > 35 && !el.closest("nav, footer, header");
    });

    // Deduplicate nested elements
    const uniqueBlocks = [];
    const seenText = new Set();
    for (const node of contentNodes) {
      const txt = node.innerText.trim();
      if (!seenText.has(txt)) {
        seenText.add(txt);
        uniqueBlocks.push({ el: node, text: txt });
      }
    }

    // 2. Extract Citability Signals: Statistics, Percentages, Currency, Years, Studies
    const statRegex =
      /(\b\d+(?:\.\d+)?%|\$\d+(?:,\d{3})*(?:\.\d+)?(?:\s?(?:million|billion|trillion))?|\b\d+(?:,\d{3})+\b|\b(?:202[0-9]|199\d)\b|\b\d+x\b|\b(?:study|survey|report|research|according to|data from)\b)/gi;

    const extractedStats = [];
    const structuredFacts = [];

    uniqueBlocks.forEach(({ text }) => {
      const statMatches = text.match(statRegex);
      if (statMatches && statMatches.length > 0) {
        extractedStats.push({
          snippet: text.length > 220 ? text.slice(0, 217) + "..." : text,
          triggers: [...new Set(statMatches.map((m) => m.trim()))].slice(0, 5)
        });
      }

      // Check for crisp LLM-extractable definition patterns ("X is a...", "X refers to...")
      if (
        /^[A-Z][A-Za-z0-9\s-]{2,45}\s+(?:is|are|refers to|means|enables)\s+[^.]{20,180}\./.test(
          text
        )
      ) {
        structuredFacts.push(text.split(".")[0] + ".");
      }
    });

    // 3. Extract Proper Noun / Named Entities (frequency-ranked)
    const fullText = uniqueBlocks.map((b) => b.text).join(" ");
    const entityMatches =
      fullText.match(/\b[A-Z][a-zA-Z0-9]+(?:\s+[A-Z][a-zA-Z0-9]+){0,3}\b/g) || [];
    const stopWords = new Set([
      "The", "This", "That", "These", "Those", "When", "Where", "What", "Why",
      "How", "In", "On", "At", "To", "For", "With", "By", "As", "If", "However",
      "Therefore", "Additionally", "Furthermore", "Finally", "First", "Second",
      "Third", "Here", "There", "You", "Your", "We", "Our", "It", "Its", "They"
    ]);

    const entityCounts = {};
    entityMatches.forEach((raw) => {
      const clean = raw.trim();
      if (clean.length > 2 && !stopWords.has(clean)) {
        entityCounts[clean] = (entityCounts[clean] || 0) + 1;
      }
    });

    const topEntities = Object.entries(entityCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([name, count]) => ({ name, count }));

    // 4. Schema & Entity Graph Connection Audit (JSON-LD)
    const jsonLdScripts = Array.from(
      document.querySelectorAll('script[type="application/ld+json"]')
    );
    const schemaTypes = [];
    const schemaFlags = [];
    let hasSameAs = false;
    let hasAuthor = false;
    let hasAboutOrMentions = false;
    let hasIdLinks = false;

    jsonLdScripts.forEach((script) => {
      try {
        const parsed = JSON.parse(script.textContent);
        const rawStr = JSON.stringify(parsed);
        if (rawStr.includes('"sameAs"')) hasSameAs = true;
        if (rawStr.includes('"author"')) hasAuthor = true;
        if (rawStr.includes('"about"') || rawStr.includes('"mentions"')) {
          hasAboutOrMentions = true;
        }
        if (rawStr.includes('"@id"')) hasIdLinks = true;

        const collectTypes = (obj) => {
          if (!obj || typeof obj !== "object") return;
          if (obj["@type"]) {
            if (Array.isArray(obj["@type"])) schemaTypes.push(...obj["@type"]);
            else schemaTypes.push(obj["@type"]);
          }
          Object.values(obj).forEach((val) => {
            if (Array.isArray(val)) val.forEach(collectTypes);
            else if (typeof val === "object") collectTypes(val);
          });
        };
        collectTypes(parsed);
      } catch (e) {
        schemaFlags.push("Invalid JSON-LD syntax detected on page.");
      }
    });

    if (jsonLdScripts.length === 0) {
      schemaFlags.push("No JSON-LD Schema detected (weak entity disambiguation for LLMs).");
    } else {
      if (!hasSameAs) {
        schemaFlags.push("Missing 'sameAs' links (Wikidata, Wikipedia, LinkedIn) to anchor brand/author entities.");
      }
      if (!hasAboutOrMentions) {
        schemaFlags.push("Missing 'about' or 'mentions' properties connecting content to Knowledge Graph entities.");
      }
      if (!hasIdLinks) {
        schemaFlags.push("Missing '@id' node references to link Organization, Author, and WebPage entities.");
      }
      if (!hasAuthor && !isGoogleSerp) {
        schemaFlags.push("No explicit 'author' schema entity found for E-E-A-T attribution.");
      }
    }

    // 5. Calculate GEO Citability Score (0 - 100)
    let geoScore = 20;
    geoScore += Math.min(25, extractedStats.length * 4);
    geoScore += Math.min(15, structuredFacts.length * 5);
    geoScore += Math.min(15, topEntities.length);
    if (jsonLdScripts.length > 0) geoScore += 10;
    if (hasSameAs) geoScore += 5;
    if (hasAboutOrMentions) geoScore += 5;
    if (hasIdLinks) geoScore += 5;
    geoScore = Math.min(100, geoScore);

    return {
      url,
      origin,
      title,
      isGoogleSerp,
      geoScore,
      statsCount: extractedStats.length,
      extractedStats: extractedStats.slice(0, 15),
      structuredFacts: structuredFacts.slice(0, 10),
      topEntities,
      schemaTypes: [...new Set(schemaTypes)],
      schemaFlags
    };
  }

  function togglePageHighlights(enable) {
    highlightsActive = enable;

    // Remove existing highlights first
    document
      .querySelectorAll(".geo-highlight-stat, .geo-highlight-entity, .geo-highlight-fact")
      .forEach((el) => {
        if (
          el.tagName === "SPAN" &&
          (el.classList.contains("geo-highlight-stat") ||
            el.classList.contains("geo-highlight-entity"))
        ) {
          const parent = el.parentNode;
          parent.replaceChild(document.createTextNode(el.textContent), el);
          parent.normalize();
        } else {
          el.classList.remove("geo-highlight-fact");
        }
      });

    if (!enable) return;

    const blocks = document.querySelectorAll("article p, main p, article li, main li, p");
    const statPattern =
      /(\b\d+(?:\.\d+)?%|\$\d+(?:,\d{3})*(?:\.\d+)?(?:\s?(?:million|billion|trillion))?|\b\d+x\b)/g;

    blocks.forEach((block) => {
      if (block.closest("nav, footer, header") || block.innerText.trim().length < 35) return;

      const text = block.innerText.trim();
      if (/^[A-Z][A-Za-z0-9\s-]{2,45}\s+(?:is|are|refers to|means)\s+/.test(text)) {
        block.classList.add("geo-highlight-fact");
      }

      // Safely highlight stats in text nodes
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, null);
      const textNodes = [];
      let n;
      while ((n = walker.nextNode())) {
        if (statPattern.test(n.nodeValue)) textNodes.push(n);
      }

      textNodes.forEach((textNode) => {
        const frag = document.createDocumentFragment();
        const parts = textNode.nodeValue.split(statPattern);
        parts.forEach((part) => {
          if (statPattern.test(part)) {
            const span = document.createElement("span");
            span.className = "geo-highlight-stat";
            span.title = "LLM-Citable Statistic";
            span.textContent = part;
            frag.appendChild(span);
          } else {
            frag.appendChild(document.createTextNode(part));
          }
        });
        textNode.parentNode.replaceChild(frag, textNode);
      });
    });
  }

  function scrapeGoogleAIOverview() {
    const url = window.location.href;
    const isGoogleSerp = /google\.[a-z.]+\/search/i.test(url);
    const searchParams = new URLSearchParams(window.location.search);
    const query = searchParams.get("q") || "";

    if (!isGoogleSerp) {
      return {
        isGoogleSerp: false,
        query: "",
        detected: false,
        summaryText: "",
        citations: [],
        brandMentions: []
      };
    }

    // Locate Google AI Overview container using resilient structural heuristics
    const candidates = Array.from(document.querySelectorAll("div")).filter((div) => {
      const txt = div.innerText || "";
      return (
        txt.startsWith("AI Overview") &&
        div.querySelectorAll("a[href^='http']").length >= 1 &&
        txt.length > 120 &&
        txt.length < 12000
      );
    });

    // Pick the tightest container holding the AI Overview block
    candidates.sort((a, b) => a.innerText.length - b.innerText.length);
    const aioContainer = candidates[0] || null;

    if (!aioContainer) {
      return {
        isGoogleSerp: true,
        query,
        detected: false,
        summaryText: "",
        citations: [],
        brandMentions: []
      };
    }

    const rawText = aioContainer.innerText.replace(/^AI Overview\s*/i, "").trim();

    // Extract unique cited source links inside the AI Overview block
    const anchors = Array.from(aioContainer.querySelectorAll("a[href^='http']"));
    const seenUrls = new Set();
    const citations = [];

    anchors.forEach((a) => {
      let href = a.href;
      // Unwrap Google redirect URLs if present
      try {
        const u = new URL(href);
        if (u.hostname.includes("google.") && u.pathname === "/url" && u.searchParams.get("q")) {
          href = u.searchParams.get("q");
        }
        const cleanUrl = new URL(href);
        if (cleanUrl.hostname.includes("google.")) return;

        const normalized = cleanUrl.origin + cleanUrl.pathname + cleanUrl.search;
        if (!seenUrls.has(normalized)) {
          seenUrls.add(normalized);
          const linkTitle =
            (a.innerText || a.getAttribute("aria-label") || cleanUrl.hostname)
              .replace(/\s+/g, " ")
              .trim();

          citations.push({
            order: citations.length + 1,
            domain: cleanUrl.hostname.replace(/^www\./, ""),
            title: linkTitle.slice(0, 120) || cleanUrl.hostname,
            url: normalized
          });
        }
      } catch (e) {
        // Ignore malformed URLs
      }
    });

    // Extract capitalized brand/product mentions inside the AI Overview text
    const brandRegex = /\b[A-Z][a-zA-Z0-9]+(?:\s+[A-Z][a-zA-Z0-9]+){0,2}\b/g;
    const ignore = new Set([
      "AI", "Overview", "The", "This", "These", "For", "With", "When", "Here",
      "Key", "Best", "Top", "More", "Show", "Learn", "Search", "Google"
    ]);
    const brandCounts = {};
    (rawText.match(brandRegex) || []).forEach((m) => {
      const clean = m.trim();
      if (clean.length > 2 && !ignore.has(clean)) {
        brandCounts[clean] = (brandCounts[clean] || 0) + 1;
      }
    });

    const brandMentions = Object.entries(brandCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([brand, count]) => ({ brand, count }));

    return {
      isGoogleSerp: true,
      query,
      detected: true,
      summaryText: rawText.slice(0, 1000),
      citations,
      brandMentions
    };
  }
})();
