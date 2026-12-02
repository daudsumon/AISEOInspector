# AI Search & GEO (Generative Engine Optimization) Inspector

A Chrome Manifest V3 Side Panel extension built for technical SEOs and content strategists to audit AI search visibility across ChatGPT, Perplexity, Claude, and Google AI Overviews.

## Features

1. **Citation & Entity Extractor**
   - Calculates an **LLM Citability Score (0–100)**.
   - Extracts quantitative statistics, percentages, years, and crisp definition sentences (`"X is Y"`).
   - Visualizes on-page highlights for LLM-extractable statistics and definitions.
   - Audits JSON-LD schema for missing `@id`, `sameAs`, `about`/`mentions`, and `author` entity connections.

2. **AI Crawler & `llms.txt` Validator**
   - Checks root `/llms.txt` and `/llms-full.txt` availability and validates Markdown spec compliance (`# H1`, `> Summary`, `## Sections`).
   - Parses `/robots.txt` for directives targeting `GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, `Applebot-Extended`, and `Bytespider`.

3. **AI Overview SERP Scraper**
   - Detects Google AI Overviews on live SERPs.
   - Extracts exact citation order, cited domains, page titles, and brand mentions.
   - Exports results to **CSV** in one click.

## Installation (Developer Mode)

1. Clone this repository:
   ```bash
   git clone https://github.com/daudsumon/ai-seo-inspector.git
   ```
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `ai-seo-inspector` directory.
5. Click the extension icon in your toolbar to open the Side Panel.

## Author

- **Name:** MD. Daud Sumon
- **Email:** md.daudsumon@gmail.com
- **GitHub:** [github.com/daudsumon](https://github.com/daudsumon)
- **Facebook:** [facebook.com/md.daudsumon](https://www.facebook.com/md.daudsumon/)
