const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const pageDir = path.join(root, "shopify-ga4-tracking");
const html = fs.readFileSync(path.join(pageDir, "index.html"), "utf8");
const canonical = "https://whichadgotsale.com/shopify-ga4-tracking";

test("the guide has one heading and consistent canonical metadata", () => {
  assert.equal((html.match(/<h1(?:\s[^>]*)?>/g) || []).length, 1);
  assert.ok(html.includes(`<link rel="canonical" href="${canonical}">`));
  assert.ok(html.includes(`<meta property="og:url" content="${canonical}">`));
  const article = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(article["@type"], "TechArticle");
  assert.equal(article.mainEntityOfPage, canonical);
  assert.equal(article.headline, html.match(/<h1>(.*?)<\/h1>/)[1]);
  assert.ok(html.includes(`<time datetime="${article.dateModified}">`));
  const sitemap = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
  const entry = sitemap.match(/<url>\s*<loc>https:\/\/whichadgotsale\.com\/shopify-ga4-tracking<\/loc>([\s\S]*?)<\/url>/)[1];
  assert.ok(entry.includes(`<lastmod>${article.dateModified}</lastmod>`));
});

test("local assets, internal links and fragment targets exist", () => {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, "duplicate fragment IDs");
  for (const match of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
    const url = match[1];
    if (/^https?:/.test(url)) continue;
    const [relativePath, fragment] = url.split("#");
    const target = relativePath
      ? relativePath.startsWith("/")
        ? path.resolve(root, `.${relativePath}`)
        : path.resolve(pageDir, relativePath)
      : path.join(pageDir, "index.html");
    assert.ok(fs.existsSync(target), `missing local target: ${url}`);
    if (fragment) {
      const targetHtml = fs.statSync(target).isDirectory()
        ? fs.readFileSync(path.join(target, "index.html"), "utf8")
        : fs.readFileSync(target, "utf8");
      assert.ok(targetHtml.includes(`id="${fragment}"`), `missing fragment: ${url}`);
    }
  }
});

test("local assets resolve on both production clean URLs and slash URLs", () => {
  for (const baseUrl of [canonical, `${canonical}/`]) {
    for (const match of html.matchAll(/<(?:link|script|img)\b[^>]*?\b(?:href|src)="([^"]+)"/g)) {
      const reference = match[1];
      if (/^https?:/.test(reference)) continue;
      const resolvedUrl = new URL(reference, baseUrl);
      const target = path.resolve(root, `.${resolvedUrl.pathname}`);
      assert.ok(fs.existsSync(target), `missing runtime asset: ${resolvedUrl.href}`);
      assert.ok(fs.statSync(target).isFile(), `runtime asset is not a file: ${resolvedUrl.href}`);
    }
  }
});

test("the illustrative purchase value excludes separately stated shipping and tax", () => {
  const example = JSON.parse(html.match(/<code id="purchase-example">([\s\S]*?)<\/code>/)[1]);
  const itemValue = example.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  assert.equal(example.value, itemValue);
  assert.notEqual(example.value, itemValue + example.shipping + example.tax);
  assert.ok(example.transaction_id.startsWith("QA-EXAMPLE-"));
  assert.ok(html.includes("Never reuse the example transaction ID in live events."));
  assert.ok(!/<script\b[^>]*>[\s\S]*?gtag\s*\(\s*["']event["']\s*,\s*["']purchase["']/.test(html));
});

test("the guide cites primary references and contains no replacement characters", () => {
  for (const url of [
    "https://help.shopify.com/en/manual/reports-and-analytics/google-analytics/google-analytics-setup",
    "https://support.google.com/analytics/answer/7201382?hl=en",
    "https://developers.google.com/analytics/devguides/collection/ga4/ecommerce",
    "https://support.google.com/analytics/answer/12313109?hl=en"
  ]) {
    assert.ok(html.includes(`href="${url}"`), `missing reference: ${url}`);
  }
  assert.ok(!html.includes("\uFFFD"), "invalid UTF-8 replacement character");
});

test("next steps distinguish the free tool from the scoped manual service", () => {
  const hero = html.match(/<section class="hero">([\s\S]*?)<\/section>/)[1];
  assert.ok(hero.includes('href="../#builder">Build a free campaign link</a>'));
  const cta = html.match(/<section class="cta"[\s\S]*?<\/section>/)[0];
  assert.ok(cta.includes('class="button primary" href="../#builder"'));
  assert.ok(cta.includes('class="button" href="../manual-url-setup-service/"'));
  assert.ok(cta.includes("USD 99"));
  assert.ok(cta.includes("one store, one landing-page flow, and one to two channels"));
  assert.ok(cta.includes("does not install or repair purchase tracking"));
  // The documentation review date must remain distinct from live-store validation.
  assert.ok(html.includes("Official references checked December 30, 2026"));
  assert.ok(html.includes("were checked on December 30, 2026"));
});

test("deduplication guidance does not retain the outdated app-stream exclusion", () => {
  const duplicates = html.match(/<article\b[^>]*id="duplicates"[^>]*>([\s\S]*?)<\/article>/)[1];
  assert.match(duplicates, /Firebase SDK/);
  assert.doesNotMatch(duplicates, /not app streams/);
  assert.match(duplicates, /Empty or reused IDs can also undercount/);
});

test("the primary homepage navigation and the guide link directly to both language versions", () => {
  const home = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const navigation = home.match(/<nav class="top-actions" aria-label="Primary">([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(navigation);
  assert.match(navigation, /<a class="text-link" href="shopify-ga4-tracking">Shopify GA4 guide<\/a>/);
  assert.ok(html.includes('href="../zh/shopify-ad-attribution-ga4" hreflang="zh-CN" lang="zh-CN"'));
});

test("checkout search intent has a crawlable answer and an order-level verification path", () => {
  const quick = html.match(/<article\b[^>]*id="quick-answers"[^>]*>([\s\S]*?)<\/article>/)[1];
  assert.ok(quick.includes("How do I set up GA4 ecommerce tracking on Shopify?"));
  assert.ok(quick.includes("How do I check Shopify checkout tracking in GA4?"));
  const checkout = html.match(/<article\b[^>]*id="checkout"[^>]*>([\s\S]*?)<\/article>/)?.[1];
  assert.ok(checkout);
  for (const term of ["begin_checkout", "purchase", "transaction_id", "currency", "items", "href=\"#campaign-reports\""]) {
    assert.ok(checkout.includes(term), `checkout section missing ${term}`);
  }
  assert.match(checkout, /not a completed order/);
  assert.match(checkout, /Do not add UTMs to internal checkout links/);
  assert.ok(html.includes('href="#checkout">Check Shopify checkout</a>'));
});
