/**
 * Fetches each image-rule source URL and checks that the catalog quote still appears on the page.
 * Also diffs Google Merchant article text against committed baselines (new/changed rules).
 * Writes image-rules-source-check-report.md on failure. Pass --write-last-checked after a green
 * run to bump dates; --write-snapshots to refresh Google page baselines after a human review.
 */

import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { allImageRules, type ImageRule } from "@/lib/image-rules/catalog";

const REPORT_PATH = resolve("image-rules-source-check-report.md");
const CATALOG_PATH = resolve("src/lib/image-rules/catalog.ts");
const SNAPSHOTS_DIR = resolve("scripts/image-rules-snapshots");
const USER_AGENT =
  "Mozilla/5.0 (compatible; ImageRulesSourceCheck/1.0; +https://github.com/bachelor-project)";

/** Google's own list of Merchant Center announcements — catches new rules on pages we do not cite yet. */
const GOOGLE_ANNOUNCEMENTS_URL = "https://support.google.com/merchants/announcements/6192467";

type FetchResult = { ok: true; text: string } | { ok: false; error: string };

type QuoteFailure = {
  ruleId: string;
  sourceUrl: string;
  sourceQuote: string;
  reason: string;
  pageExcerpt: string;
};

type SnapshotFailure = {
  url: string;
  snapshotFile: string;
  reason: string;
  added: string[];
  removed: string[];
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

function isGoogleMerchantUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname === "support.google.com" && parsed.pathname.startsWith("/merchants/");
  } catch {
    return false;
  }
}

/** One baseline file per Google Merchant answer or announcements page. */
function snapshotFileName(url: string): string {
  const match = new URL(url).pathname.match(/\/merchants\/(answer|announcements)\/(\d+)/);
  if (!match) {
    throw new Error(`Cannot derive snapshot file name from URL: ${url}`);
  }
  return `${match[1]}-${match[2]}.txt`;
}

function snapshotUrls(): string[] {
  const fromCatalog = allImageRules()
    .map((rule) => rule.sourceUrl)
    .filter(isGoogleMerchantUrl);
  return [...new Set([...fromCatalog, GOOGLE_ANNOUNCEMENTS_URL])].sort();
}

/**
 * Google Help puts the article in `<article class="article page">`. Missing that means a redesign
 * or an error page — fail loudly so we do not silently stop watching.
 */
function extractArticleHtml(html: string): string | null {
  const match = html.match(/<article\b[^>]*\bclass="[^"]*\barticle\b[^"]*"[^>]*>[\s\S]*?<\/article>/i);
  return match?.[0] ?? null;
}

/** Turn article HTML into stable lines (one paragraph / list item style block per line). */
function articleToLines(articleHtml: string): string[] {
  const withoutNoise = articleHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ");

  const withBreaks = withoutNoise
    .replace(/<\/(p|li|h[1-6]|tr|div|section|blockquote)>/gi, "\n")
    .replace(/<(br|hr)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const decoded = withBreaks
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&apos;/gi, "'");

  return decoded
    .split("\n")
    .map((line) => normalizePlainText(line))
    .filter((line) => line.length > 0);
}

function linesToSnapshotText(lines: string[]): string {
  return `${lines.join("\n")}\n`;
}

function diffLines(baseline: string[], current: string[]): { added: string[]; removed: string[] } {
  const baselineSet = new Set(baseline);
  const currentSet = new Set(current);
  const added = current.filter((line) => !baselineSet.has(line));
  const removed = baseline.filter((line) => !currentSet.has(line));
  return { added, removed };
}

function buildReport(
  failures: QuoteFailure[],
  fetchErrors: { url: string; error: string }[],
  snapshotFailures: SnapshotFailure[],
): string {
  const lines: string[] = [
    "# Image rules source check failed",
    "",
    `Checked at: ${new Date().toISOString()}`,
    "",
    "The catalog was **not** changed. A person should read this and decide whether to update quotes, thresholds, or baselines (`--write-snapshots`).",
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

  if (snapshotFailures.length > 0) {
    lines.push("## Page text changed (possible new or changed rules)", "");
    for (const failure of snapshotFailures) {
      lines.push(`### ${failure.url}`);
      lines.push(`- Baseline: \`${failure.snapshotFile}\``);
      lines.push(`- Reason: ${failure.reason}`);
      if (failure.added.length > 0) {
        lines.push(`- Added lines (${failure.added.length}):`, "", "```");
        lines.push(...failure.added.slice(0, 40));
        if (failure.added.length > 40) {
          lines.push(`… and ${failure.added.length - 40} more`);
        }
        lines.push("```", "");
      }
      if (failure.removed.length > 0) {
        lines.push(`- Removed lines (${failure.removed.length}):`, "", "```");
        lines.push(...failure.removed.slice(0, 40));
        if (failure.removed.length > 40) {
          lines.push(`… and ${failure.removed.length - 40} more`);
        }
        lines.push("```", "");
      }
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

function writeSnapshots(pages: Map<string, string>): void {
  mkdirSync(SNAPSHOTS_DIR, { recursive: true });
  for (const [url, html] of pages) {
    const article = extractArticleHtml(html);
    if (!article) {
      throw new Error(`No <article class="article …"> on ${url}; cannot write snapshot`);
    }
    const fileName = snapshotFileName(url);
    const path = resolve(SNAPSHOTS_DIR, fileName);
    writeFileSync(path, linesToSnapshotText(articleToLines(article)), "utf8");
    console.log(`Wrote ${fileName} (${url})`);
  }
}

async function main(): Promise<void> {
  const writeDates = process.argv.includes("--write-last-checked");
  const writeSnap = process.argv.includes("--write-snapshots");
  const rules = allImageRules();
  const byUrl = groupRulesByUrl(rules);
  const watchUrls = snapshotUrls();
  const urlsToFetch = [...new Set([...byUrl.keys(), ...watchUrls])];

  const fetched = new Map<string, FetchResult>();
  console.log(`Fetching ${urlsToFetch.length} URLs (${rules.length} rules, ${watchUrls.length} Google snapshots)…`);
  for (const url of urlsToFetch) {
    fetched.set(url, await fetchPage(url));
  }

  if (writeSnap) {
    const okPages = new Map<string, string>();
    for (const url of watchUrls) {
      const result = fetched.get(url);
      if (!result?.ok) {
        const error = result && !result.ok ? result.error : "not fetched";
        throw new Error(`Cannot write snapshots; failed to fetch ${url}: ${error}`);
      }
      okPages.set(url, result.text);
    }
    writeSnapshots(okPages);
    console.log("\nSnapshots updated. Review the diff, then commit when the catalog matches.");
    return;
  }

  const failures: QuoteFailure[] = [];
  const fetchErrors: { url: string; error: string }[] = [];
  const snapshotFailures: SnapshotFailure[] = [];
  const seenFetchError = new Set<string>();

  console.log(`Checking ${rules.length} rules across ${byUrl.size} source URLs…`);

  for (const [url, urlRules] of byUrl) {
    const result = fetched.get(url);
    if (!result || !result.ok) {
      const error = result && !result.ok ? result.error : "not fetched";
      if (!seenFetchError.has(url)) {
        fetchErrors.push({ url, error });
        seenFetchError.add(url);
      }
      for (const rule of urlRules) {
        failures.push({
          ruleId: rule.id,
          sourceUrl: url,
          sourceQuote: rule.sourceQuote,
          reason: `Could not fetch page: ${error}`,
          pageExcerpt: "",
        });
      }
      console.log(`FAIL fetch ${url}: ${error}`);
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

  console.log(`\nChecking ${watchUrls.length} Google page snapshots…`);
  for (const url of watchUrls) {
    const fileName = snapshotFileName(url);
    const snapshotPath = resolve(SNAPSHOTS_DIR, fileName);
    const result = fetched.get(url);

    if (!result || !result.ok) {
      const error = result && !result.ok ? result.error : "not fetched";
      if (!seenFetchError.has(url)) {
        fetchErrors.push({ url, error });
        seenFetchError.add(url);
      }
      snapshotFailures.push({
        url,
        snapshotFile: fileName,
        reason: `Could not fetch page: ${error}`,
        added: [],
        removed: [],
      });
      console.log(`FAIL snapshot fetch ${url}: ${error}`);
      continue;
    }

    const article = extractArticleHtml(result.text);
    if (!article) {
      snapshotFailures.push({
        url,
        snapshotFile: fileName,
        reason: 'Page has no <article class="article …"> — redesign or error page; update the checker',
        added: [],
        removed: [],
      });
      console.log(`FAIL snapshot ${fileName}: no article element`);
      continue;
    }

    if (!existsSync(snapshotPath)) {
      snapshotFailures.push({
        url,
        snapshotFile: fileName,
        reason: "Baseline file missing — run with --write-snapshots once and commit it",
        added: articleToLines(article),
        removed: [],
      });
      console.log(`FAIL snapshot ${fileName}: missing baseline`);
      continue;
    }

    const baseline = readFileSync(snapshotPath, "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const current = articleToLines(article);
    const { added, removed } = diffLines(baseline, current);

    if (added.length > 0 || removed.length > 0) {
      snapshotFailures.push({
        url,
        snapshotFile: fileName,
        reason: "Article text differs from committed baseline",
        added,
        removed,
      });
      console.log(`FAIL snapshot ${fileName}: +${added.length} / -${removed.length}`);
    } else {
      console.log(`OK   snapshot ${fileName}`);
    }
  }

  if (failures.length > 0 || snapshotFailures.length > 0) {
    writeFileSync(REPORT_PATH, buildReport(failures, fetchErrors, snapshotFailures), "utf8");
    console.error(
      `\n${failures.length} quote failure(s), ${snapshotFailures.length} snapshot failure(s). Wrote ${REPORT_PATH}`,
    );
    process.exitCode = 1;
    return;
  }

  if (existsSync(REPORT_PATH)) {
    unlinkSync(REPORT_PATH);
  }

  console.log("\nAll source quotes and Google page snapshots match.");
  if (writeDates) {
    writeLastChecked(new Date().toISOString().slice(0, 10));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
