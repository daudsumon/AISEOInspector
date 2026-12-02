/**
 * AI Search & GEO Inspector - Side Panel Controller
 * Author: MD. Daud Sumon (md.daudsumon@gmail.com)
 * Repo: https://github.com/daudsumon/ai-seo-inspector
 */

let latestAioData = null;

const AI_BOTS = [
  { agent: "GPTBot", platform: "OpenAI Training" },
  { agent: "OAI-SearchBot", platform: "ChatGPT Search" },
  { agent: "ChatGPT-User", platform: "ChatGPT Live Browsing" },
  { agent: "ClaudeBot", platform: "Anthropic Claude" },
  { agent: "PerplexityBot", platform: "Perplexity AI" },
  { agent: "Google-Extended", platform: "Gemini / Vertex AI" },
  { agent: "Applebot-Extended", platform: "Apple Intelligence" },
  { agent: "Bytespider", platform: "ByteDance / Doubao" }
];

document.addEventListener("DOMContentLoaded", () => {
  initTabs();
  runFullAudit();

  document.getElementById("refresh-btn").addEventListener("click", runFullAudit);

  document.getElementById("toggle-highlights").addEventListener("change", async (e) => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      chrome.tabs.sendMessage(tab.id, {
        action: "TOGGLE_HIGHLIGHTS",
        enable: e.target.checked
      });
    }
  });

  document.getElementById("export-csv-btn").addEventListener("click", exportAioToCsv);
});

// Re-run audit when user switches tabs or navigates
chrome.tabs.onActivated.addListener(runFullAudit);
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.active) {
    runFullAudit();
  }
});

function initTabs() {
  const buttons = document.querySelectorAll(".tab-btn");
  const panels = document.querySelectorAll(".tab-panel");

  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      buttons.forEach((b) => b.classList.remove("active"));
      panels.forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
    });
  });
}

async function runFullAudit() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || tab.url.startsWith("chrome://")) {
    document.getElementById("current-url").textContent = "Unsupported browser page";
    return;
  }

  const parsedUrl = new URL(tab.url);
  document.getElementById("current-url").textContent = parsedUrl.hostname + parsedUrl.pathname;

  // 1. Run On-Page Entity & Citability Audit
  chrome.tabs.sendMessage(tab.id, { action: "ANALYZE_PAGE" }, (res) => {
    if (chrome.runtime.lastError || !res?.success) return;
    renderEntityAudit(res.data);
  });

  // 2. Run Domain AI Crawler & llms.txt Audit
  chrome.runtime.sendMessage(
    { action: "FETCH_DOMAIN_FILES", origin: parsedUrl.origin },
    (res) => {
      if (res?.success) {
        renderCrawlerAudit(res.data);
      }
    }
  );

  // 3. Run Google AI Overview SERP Scraper
  chrome.tabs.sendMessage(tab.id, { action: "SCRAPE_AIO" }, (res) => {
    if (chrome.runtime.lastError || !res?.success) return;
    renderAioAudit(res.data);
  });
}

function renderEntityAudit(data) {
  const scoreEl = document.getElementById("geo-score");
  scoreEl.textContent = data.geoScore;
  scoreEl.style.borderColor =
    data.geoScore >= 70 ? "#10b981" : data.geoScore >= 45 ? "#f59e0b" : "#ef4444";

  // Schema flags
  const flagList = document.getElementById("schema-flags");
  flagList.innerHTML = "";
  if (data.schemaFlags.length === 0) {
    const li = document.createElement("li");
    li.className = "ok";
    li.textContent = "Strong entity schema graph detected (@id, sameAs, and entity links present).";
    flagList.appendChild(li);
  } else {
    data.schemaFlags.forEach((flag) => {
      const li = document.createElement("li");
      li.textContent = flag;
      flagList.appendChild(li);
    });
  }

  // Schema types
  const schemaTypesEl = document.getElementById("schema-types");
  schemaTypesEl.innerHTML = data.schemaTypes
    .map((t) => `<span class="pill">@type: ${escapeHtml(t)}</span>`)
    .join("");

  // Top Entities
  const entitiesEl = document.getElementById("entities-list");
  entitiesEl.innerHTML =
    data.topEntities.length > 0
      ? data.topEntities
          .map((e) => `<span class="pill">${escapeHtml(e.name)} (${e.count})</span>`)
          .join("")
      : `<span class="muted-text">No prominent named entities extracted.</span>`;

  // Statistics
  document.getElementById("stats-count").textContent = data.statsCount;
  const statsEl = document.getElementById("stats-list");
  statsEl.innerHTML =
    data.extractedStats.length > 0
      ? data.extractedStats
          .map(
            (s) => `
          <div class="item-box">
            <div>${escapeHtml(s.snippet)}</div>
            <div style="margin-top:4px;color:#6ee7b7;font-size:11px;">
              Signals: ${escapeHtml(s.triggers.join(", "))}
            </div>
          </div>`
          )
          .join("")
      : `<span class="muted-text">No quantitative stats or citations detected.</span>`;

  // Structured Definition Facts
  const factsEl = document.getElementById("facts-list");
  factsEl.innerHTML =
    data.structuredFacts.length > 0
      ? data.structuredFacts
          .map((f) => `<div class="item-box">${escapeHtml(f)}</div>`)
          .join("")
      : `<span class="muted-text">No explicit "X is Y" definition sentences detected.</span>`;
}

function renderCrawlerAudit({ robots, llms, llmsFull }) {
  // 1. Validate llms.txt
  const llmsBadge = document.getElementById("llms-status-badge");
  const llmsDetails = document.getElementById("llms-details");
  const llmsPreview = document.getElementById("llms-preview");

  if (llms.ok && llms.text.trim().length > 0) {
    const hasH1 = /^#\s+.+/m.test(llms.text);
    const hasBlockquote = /^>\s+.+/m.test(llms.text);
    const hasH2 = /^##\s+.+/m.test(llms.text);
    const validSpec = hasH1 && (hasBlockquote || hasH2);

    llmsBadge.textContent = validSpec ? "Valid llms.txt" : "Found (Format Warning)";
    llmsBadge.className = `status-pill ${validSpec ? "pass" : "fail"}`;
    llmsDetails.textContent = `H1 Title: ${hasH1 ? "Yes" : "Missing"} | Summary (>): ${
      hasBlockquote ? "Yes" : "Missing"
    } | Sections (##): ${hasH2 ? "Yes" : "Missing"}${
      llmsFull.ok ? " | llms-full.txt also present" : ""
    }`;

    llmsPreview.textContent = llms.text.slice(0, 600);
    llmsPreview.classList.remove("hidden");
  } else {
    llmsBadge.textContent = "Missing (404)";
    llmsBadge.className = "status-pill fail";
    llmsDetails.textContent = "No /llms.txt file found at the root domain.";
    llmsPreview.classList.add("hidden");
  }

  // 2. Parse robots.txt for AI crawlers
  const robotsBadge = document.getElementById("robots-status-badge");
  const tbody = document.getElementById("ai-bots-table");
  tbody.innerHTML = "";

  if (!robots.ok) {
    robotsBadge.textContent = "No robots.txt";
    robotsBadge.className = "status-pill";
  } else {
    robotsBadge.textContent = "200 OK";
    robotsBadge.className = "status-pill pass";
  }

  const botRules = parseRobotsForBots(robots.ok ? robots.text : "");
  AI_BOTS.forEach(({ agent, platform }) => {
    const status = botRules[agent] || "Allowed (Default)";
    const isBlocked = status.startsWith("Blocked");
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${agent}</strong></td>
      <td class="muted-text">${platform}</td>
      <td style="color:${isBlocked ? "#fca5a5" : "#6ee7b7"};font-weight:600;">${status}</td>
    `;
    tbody.appendChild(tr);
  });
}

function parseRobotsForBots(robotsText) {
  const lines = robotsText.split(/\r?\n/);
  const rulesByAgent = {};
  let currentAgents = [];

  for (let rawLine of lines) {
    const line = rawLine.split("#")[0].trim();
    if (!line) {
      currentAgents = [];
      continue;
    }
    const [directiveRaw, ...rest] = line.split(":");
    if (!rest.length) continue;
    const directive = directiveRaw.trim().toLowerCase();
    const value = rest.join(":").trim();

    if (directive === "user-agent") {
      currentAgents.push(value);
    } else if (directive === "disallow" && currentAgents.length > 0) {
      currentAgents.forEach((agent) => {
        if (!rulesByAgent[agent]) rulesByAgent[agent] = [];
        rulesByAgent[agent].push(value);
      });
    }
  }

  const wildcardBlocked = (rulesByAgent["*"] || []).includes("/");
  const result = {};

  AI_BOTS.forEach(({ agent }) => {
    const specific = rulesByAgent[agent];
    if (specific) {
      if (specific.includes("/")) {
        result[agent] = "Blocked (Disallow: /)";
      } else if (specific.length > 0 && specific[0] !== "") {
        result[agent] = `Partial (${specific[0]})`;
      } else {
        result[agent] = "Allowed (Explicit)";
      }
    } else if (wildcardBlocked) {
      result[agent] = "Blocked (via *)";
    } else {
      result[agent] = "Allowed";
    }
  });

  return result;
}

function renderAioAudit(data) {
  latestAioData = data;
  const nonSerpEl = document.getElementById("aio-non-serp");
  const resultsEl = document.getElementById("aio-results");

  if (!data.isGoogleSerp) {
    nonSerpEl.innerHTML =
      "<p>Open a <strong>Google Search</strong> results page with an AI Overview to extract citations, brand mentions, and citation order.</p>";
    nonSerpEl.classList.remove("hidden");
    resultsEl.classList.add("hidden");
    return;
  }

  if (!data.detected) {
    nonSerpEl.innerHTML = `<p>No Google AI Overview block detected for query: <strong>"${escapeHtml(
      data.query
    )}"</strong>.</p>`;
    nonSerpEl.classList.remove("hidden");
    resultsEl.classList.add("hidden");
    return;
  }

  nonSerpEl.classList.add("hidden");
  resultsEl.classList.remove("hidden");

  document.getElementById("aio-query").textContent = data.query;
  document.getElementById("aio-citation-count").textContent = data.citations.length;

  const brandsEl = document.getElementById("aio-brands");
  brandsEl.innerHTML =
    data.brandMentions.length > 0
      ? data.brandMentions
          .map((b) => `<span class="pill">${escapeHtml(b.brand)} (${b.count})</span>`)
          .join("")
      : `<span class="muted-text">No distinct brand mentions parsed.</span>`;

  const citationsEl = document.getElementById("aio-citations-list");
  citationsEl.innerHTML =
    data.citations.length > 0
      ? data.citations
          .map(
            (c) => `
          <div class="item-box">
            <div style="font-size:11px;color:#94a3b8;margin-bottom:2px;">
              #${c.order} • ${escapeHtml(c.domain)}
            </div>
            <a href="${escapeHtml(c.url)}" target="_blank">${escapeHtml(c.title)}</a>
          </div>`
          )
          .join("")
      : `<span class="muted-text">AI Overview rendered without external citation links.</span>`;
}

function exportAioToCsv() {
  if (!latestAioData || !latestAioData.detected) return;

  const headers = ["Query", "Citation Order", "Domain", "Page Title", "URL", "Detected Brand Mentions"];
  const brandSummary = latestAioData.brandMentions
    .map((b) => `${b.brand} (${b.count})`)
    .join("; ");

  const rows = latestAioData.citations.map((c) => [
    latestAioData.query,
    c.order,
    c.domain,
    c.title,
    c.url,
    brandSummary
  ]);

  const csvContent = [headers, ...rows]
    .map((row) =>
      row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")
    )
    .join("\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const slug = latestAioData.query.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "serp";

  link.href = downloadUrl;
  link.download = `ai-overview-${slug}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(downloadUrl);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
