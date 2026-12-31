const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const guide = read("shopify-ga4-tracking/index.html");
const canonical = "https://whichadgotsale.com/shopify-ga4-tracking";

test("five setup and troubleshooting answers are in initial HTML, not dependent on the wizard", () => {
  const quick = guide.match(/<article\b[^>]*id="quick-answers"[^>]*>([\s\S]*?)<\/article>/)?.[1];
  assert.ok(quick, "a standalone answer block must exist in the source response");
  assert.ok(!/\bhidden\b|<script\b/i.test(quick));
  for (const question of [
    "How do I set up GA4 ecommerce tracking on Shopify?",
    "How do I check Shopify checkout tracking in GA4?",
    "Why are Shopify visits missing from GA4?",
    "Why does GA4 show Shopify visits but no purchases?",
    "Why do Shopify purchases show the wrong campaign source?"
  ]) assert.ok(quick.includes(question));
  assert.match(quick, /supported test mode/);
  assert.match(quick, /analytics consent/);
  assert.match(quick, /report scope/);
  for (const fragment of ["install", "verify-purchase", "campaign-reports"]) {
    assert.ok(quick.includes(`href="#${fragment}"`));
    assert.ok(guide.includes(`id="${fragment}"`));
  }
  assert.match(quick, /not a diagnosis/);
});

test("article provenance is honest, visible, and consistent with its structured data", () => {
  const article = JSON.parse(guide.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(article["@type"], "TechArticle");
  assert.equal(article.url, canonical);
  assert.equal(article.author["@type"], "Organization");
  assert.equal(article.author.name, "WhichAdGotSale");
  assert.equal(article.author.url, "https://whichadgotsale.com/");
  assert.ok(guide.includes('rel="author">WhichAdGotSale</a>'));
  assert.ok(fs.existsSync(path.join(root, new URL(article.image).pathname.slice(1))));
  assert.ok(guide.includes('src="../assets/workflow-960.jpg"'));
  assert.ok(!article.aggregateRating && !article.review && !article.datePublished);
  assert.ok(guide.includes("Official references checked December 30, 2026"));
  assert.ok(guide.includes("This is a documentation review, not a live-store audit."));
});

test("AI navigation summary describes the current guide and keeps its review scope explicit", () => {
  const text = read("llms.txt");
  assert.ok(text.includes(`Shopify GA4 setup and guided troubleshooting: ${canonical}`));
  assert.ok(text.includes("Overview review date: 2026-09-21"));
  assert.ok(text.includes("Shopify GA4 and URL-tool section updated: 2026-12-31"));
  assert.ok(text.includes(`${canonical}#checkout`));
  assert.ok(text.includes("google-ads-utm-not-showing-in-ga4#gclid-vs-utm"));
  assert.match(text, /five quick answers/);
  assert.match(text, /user-reported observations, not an automatic audit/);
  assert.match(text, /does not connect to Shopify or GA4 accounts/);
  assert.match(text, /does not submit a service request/);
  assert.match(text, /optional navigation aid/);
});

test("search retrieval remains allowed without broadening crawler policy", () => {
  const robots = read("robots.txt");
  for (const agent of ["*", "OAI-SearchBot", "PerplexityBot", "Claude-SearchBot"]) {
    const group = robots.split(/(?:\r?\n){2,}/).find(group => group.includes(`User-agent: ${agent}\n`));
    assert.ok(group, agent);
    assert.match(group, /Allow: \//);
    assert.ok(!/Disallow:\s*\//.test(group));
  }
  assert.ok(robots.includes("Sitemap: https://whichadgotsale.com/sitemap.xml"));
  assert.ok(!/<meta\b[^>]*name=["'](?:robots|googlebot)["'][^>]*content=["'][^"']*(?:noindex|nosnippet)/i.test(guide));
  const config = JSON.parse(read("vercel.json"));
  for (const rule of config.headers || []) {
    assert.ok(!(rule.headers || []).some(header =>
      header.key.toLowerCase() === "x-robots-tag" && /noindex|nosnippet/i.test(header.value)));
  }
});

test("the guide has crawlable entrances from the homepage and Shopify URL guide", () => {
  for (const page of ["index.html", "shopify-utm-builder/index.html"]) {
    const html = read(page);
    assert.match(html, /<a\b[^>]*href="(?:\.\.\/)?shopify-ga4-tracking\/"[^>]*>[\s\S]*?Shopify[\s\S]*?<\/a>/);
  }
  assert.match(read("shopify-utm-builder/index.html"), /<h1>Shopify UTM Builder<\/h1>/);
});

test("modified guide URLs have unique canonical sitemap entries with the actual edit date", () => {
  const sitemap = read("sitemap.xml");
  for (const [route, date] of [
    ["shopify-ga4-tracking", "2026-12-31"],
    ["google-ads-utm-not-showing-in-ga4", "2026-12-30"],
    ["shopify-utm-builder", "2026-12-29"]
  ]) {
    const loc = `https://whichadgotsale.com/${route}`;
    const entries = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)]
      .filter(match => match[1].includes(`<loc>${loc}</loc>`));
    assert.equal(entries.length, 1, loc);
    assert.ok(entries[0][1].includes(`<lastmod>${date}</lastmod>`));
  }
});
