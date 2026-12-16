/**
 * Fetches each image-rule source URL and checks that the catalog quote still appears on the page.
 * Writes image-rules-source-check-report.md on failure. Pass --write-last-checked after a green run to bump dates.
 */

import { readFileSync, writeFileSync, unlinkSync, existsSync } from "node:fs";
import { resolve } from "node:path";

import { allImageRules, type ImageRule } from "@/lib/image-rules/catalog";

const REPORT_PATH = resolve("image-rules-source-check-report.md");
const CATALOG_PATH = resolve("src/lib/image-rules/catalog.ts");
const USER_AGENT =
  "Mozilla/5.0 (compatible; ImageRulesSourceCheck/1.0; +https://github.com/bachelor-project)";

type FetchResult = { ok: true; text: string } | { ok: false; error: string };

type QuoteFailure = {
  ruleId: string;
  sourceUrl: string;
  sourceQuote: string;
  reason: string;
  pageExcerpt: string;
};

function normalizeApostrophes(text: string): string {
  return text.replace(/[\u2018\u2019]/g, "'");
}

/** Google wraps footnotes as `word</strong>.` / `word<sup>n</sup>.`; tag→space would leave `word .`. */
function collapseSpaceBeforePunctuation(text: string): string {
  return text.replace(/\s+([.,;:!?])/g, "$1");
}

function normalizePlainText(text: string): string {
  return collapseSpaceBeforePunctuation(normalizeApostrophes(text).replace(/\s+/g, " ").trim());
}

/** Strip tags to spaces (so adjacent links do not glue words), decode a few entities, collapse whitespace. */
function htmlToPlainText(html: string): string {
  const withoutBlocks = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ");

  const withSpaces = withoutBlocks.replace(/<[^>]+>/g, " ");

  const decoded = withSpaces
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&apos;/gi, "'");

  return normalizePlainText(decoded);
}

/**
 * True when the quote appears on the page. Allows missing spaces between words: Google sometimes puts
 * adjacent link labels in one run (`DigitalSourceTypeTrainedAlgorithmicMedia`) while the catalog keeps a space.
 */
function quoteFoundInPage(plain: string, quote: string): boolean {
  const normalizedQuote = normalizePlainText(quote);
  if (!normalizedQuote) {
    return false;
  }
  if (plain.includes(normalizedQuote)) {
    return true;
  }
  const pattern = normalizedQuote
    .split(/\s+/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s*");
  return new RegExp(pattern).test(plain);
}

async function fetchPage(url: string): Promise<FetchResult> {
  try {
    const response = await fetch(url, {
      headers: {
        "user-agent": USER_AGENT,
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      },
      redirect: "follow",
    });
    if (!response.ok) {
      return { ok: false, error: `HTTP ${response.status} ${response.statusText}` };
    }
    return { ok: true, text: await response.text() };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: message };
  }
}

/** Nearby plain-text when the quote is missing, using the first few words as an anchor when possible. */
function pageExcerpt(plain: string, quote: string): string {
  const needle = normalizePlainText(quote).split(/\s+/).slice(0, 6).join(" ");
  const index = needle.length >= 12 ? plain.indexOf(needle) : -1;
  if (index === -1) {
    return plain.slice(0, 280) + (plain.length > 280 ? "…" : "");
  }
  const start = Math.max(0, index - 80);
  const end = Math.min(plain.length, index + needle.length + 200);
  const slice = plain.slice(start, end);
  return `${start > 0 ? "…" : ""}${slice}${end < plain.length ? "…" : ""}`;
}

function groupRulesByUrl(rules: ImageRule[]): Map<string, ImageRule[]> {
  const byUrl = new Map<string, ImageRule[]>();
  for (const rule of rules) {
    const list = byUrl.get(rule.sourceUrl) ?? [];
    list.push(rule);
    byUrl.set(rule.sourceUrl, list);
  }
  return byUrl;
}

function buildReport(failures: QuoteFailure[], fetchErrors: { url: string; error: string }[]): string {
  const lines: string[] = [
    "# Image rules source check failed",
    "",
    `Checked at: ${new Date().toISOString()}`,
    "",
    "The catalog was **not** changed. A person should read this and decide whether to update quotes or thresholds.",
    "",
  ];

  if (fetchErrors.length > 0) {
    lines.push("## Pages that could not be fetched", "");
    for (const item of fetchErrors) {
      lines.push(`- ${item.url}: ${item.error}`);
    }
    lines.push("");
  }

  if (failures.length > 0) {
    lines.push("## Quotes not found on the page", "");
    for (const failure of failures) {
      lines.push(`### \`${failure.ruleId}\``);
      lines.push(`- Source: ${failure.sourceUrl}`);
      lines.push(`- Reason: ${failure.reason}`);
      lines.push(`- Catalog quote:`, "", "```", failure.sourceQuote, "```", "");
      lines.push(`- Page excerpt:`, "", "```", failure.pageExcerpt || "(empty)", "```", "");
    }
  }

  return lines.join("\n");
}

function writeLastChecked(today: string): void {
  const source = readFileSync(CATALOG_PATH, "utf8");
  const updated = source
    .replace(/const LAST_CHECKED = "\d{4}-\d{2}-\d{2}"/, `const LAST_CHECKED = "${today}"`)
    .replace(/lastChecked: "\d{4}-\d{2}-\d{2}"/g, `lastChecked: "${today}"`);
  writeFileSync(CATALOG_PATH, updated, "utf8");
  console.log(`Updated lastChecked dates in catalog.ts to ${today}`);
}

async function main(): Promise<void> {
  const writeDates = process.argv.includes("--write-last-checked");
  const rules = allImageRules();
  const byUrl = groupRulesByUrl(rules);
  const failures: QuoteFailure[] = [];
  const fetchErrors: { url: string; error: string }[] = [];

  console.log(`Checking ${rules.length} rules across ${byUrl.size} source URLs…`);

  for (const [url, urlRules] of byUrl) {
    const result = await fetchPage(url);
    if (!result.ok) {
      fetchErrors.push({ url, error: result.error });
      for (const rule of urlRules) {
        failures.push({
          ruleId: rule.id,
          sourceUrl: url,
          sourceQuote: rule.sourceQuote,
          reason: `Could not fetch page: ${result.error}`,
          pageExcerpt: "",
        });
      }
      console.log(`FAIL fetch ${url}: ${result.error}`);
      continue;
    }

    const plain = htmlToPlainText(result.text);
    for (const rule of urlRules) {
      const quote = normalizePlainText(rule.sourceQuote);
      if (!quote) {
        failures.push({
          ruleId: rule.id,
          sourceUrl: url,
          sourceQuote: rule.sourceQuote,
          reason: "Catalog quote is empty",
          pageExcerpt: "",
        });
        console.log(`FAIL ${rule.id}: empty quote`);
        continue;
      }
      if (!quoteFoundInPage(plain, rule.sourceQuote)) {
        const excerpt = pageExcerpt(plain, rule.sourceQuote);
        failures.push({
          ruleId: rule.id,
          sourceUrl: url,
          sourceQuote: rule.sourceQuote,
          reason: "Quote not found in page text after HTML strip + normalize",
          pageExcerpt: excerpt,
        });
        console.log(`FAIL ${rule.id}: quote not found`);
      } else {
        console.log(`OK   ${rule.id}`);
      }
    }
  }

  if (failures.length > 0) {
    writeFileSync(REPORT_PATH, buildReport(failures, fetchErrors), "utf8");
    console.error(`\n${failures.length} failure(s). Wrote ${REPORT_PATH}`);
    process.exitCode = 1;
    return;
  }

  if (existsSync(REPORT_PATH)) {
    unlinkSync(REPORT_PATH);
  }

  console.log("\nAll source quotes found.");
  if (writeDates) {
    writeLastChecked(new Date().toISOString().slice(0, 10));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
