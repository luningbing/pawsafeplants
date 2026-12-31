const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const config = JSON.parse(read("vercel.json"));
const inventory = JSON.parse(read("tests/fixtures/legacy-search-urls.json"));
const redirects = config.redirects || [];
const normalizedPath = url => new URL(url, "https://whichadgotsale.com").pathname.replace(/\/$/, "");

test("every observed legacy path has an explicit permanent redirect", () => {
  assert.equal(inventory.urls.length, 35);
  const paths = new Set(inventory.urls.map(normalizedPath));
  assert.equal(paths.size, 19);
  for (const source of paths) {
    const matches = redirects.filter(rule => rule.source === source);
    assert.equal(matches.length, 1, `missing or duplicate legacy route: ${source}`);
    assert.equal(matches[0].permanent, true, source);
  }
});

test("redirects lead directly to real canonical content, not another redirect or homepage", () => {
  const sources = new Set(redirects.map(rule => rule.source));
  assert.equal(sources.size, redirects.length);
  for (const { source, destination } of redirects) {
    assert.ok(!/[()*?:]/.test(source), `no broad pattern should hide unknown 404s: ${source}`);
    // Relative targets keep www traffic on www in production; target the canonical host explicitly.
    assert.ok(destination.startsWith("https://whichadgotsale.com/"));
    const url = new URL(destination, "https://whichadgotsale.com");
    assert.equal(url.origin, "https://whichadgotsale.com");
    assert.notEqual(url.pathname, "/", source);
    assert.equal(url.search, "", "leave campaign query parameters to Vercel's pass-through");
    assert.ok(!sources.has(url.pathname), `redirect chain: ${source}`);
    const page = read(`${url.pathname.slice(1)}/index.html`);
    assert.ok(page.includes(`rel="canonical" href="${url.origin}${url.pathname}"`), destination);
    if (url.hash) assert.ok(page.includes(`id="${url.hash.slice(1)}"`), destination);
    assert.ok(!/<meta\b[^>]*name="robots"[^>]*content="[^"]*noindex/.test(page), destination);
  }
});

test("specific recovery routes preserve language and user intent", () => {
  const routes = new Map(redirects.map(rule => {
    const destination = new URL(rule.destination);
    return [rule.source, destination.pathname + destination.hash];
  }));
  assert.equal(routes.get("/zh/meta-clicks-no-ga4-session"), "/zh/meta-ads-utm-ga4");
  assert.equal(routes.get("/google-ads-gclid-vs-utm-ga4"), "/google-ads-utm-not-showing-in-ga4#gclid-vs-utm");
  assert.equal(routes.get("/shopify-checkout-source-direct"), "/shopify-ga4-tracking#checkout");
  assert.equal(routes.get("/ga4-utm-tracking-audit"), "/campaign-url-qa-checklist");
  assert.equal(routes.get("/shopify-ad-attribution-ga4"), "/shopify-ga4-tracking");
  assert.equal(routes.get("/shopify-order-utm-campaign-missing"), "/shopify-ga4-tracking");
  assert.equal(routes.get("/meta-url-parameters-not-working"), "/meta-ads-url-parameters-ga4");
  for (const source of ["/bulk-final-url-generator", "/csv-to-utm-links", "/import-url-list-to-utm", "/shopify-bulk-utm-builder", "/google-ads-bulk-final-url-builder", "/meta-ads-bulk-utm-generator"]) {
    assert.equal(routes.get(source), "/bulk-utm-builder#bulk-tool", source);
  }
});

test("legacy paths stay out of canonical sitemap and AI navigation", () => {
  const sitemap = read("sitemap.xml");
  const llms = read("llms.txt");
  for (const { source } of redirects) {
    const url = `https://whichadgotsale.com${source}`;
    assert.ok(!sitemap.includes(`<loc>${url}</loc>`), source);
    assert.ok(!llms.split(/\s+/).some(token => token === url || token === `${url}/`), source);
  }
});

test("the GCLID recovery target explains auto-tagging without recommending that it be disabled", () => {
  const page = read("google-ads-utm-not-showing-in-ga4/index.html");
  const section = page.match(/<article\b[^>]*id="gclid-vs-utm"[^>]*>([\s\S]*?)<\/article>/)?.[1];
  assert.ok(section);
  assert.match(section, /auto-tagging/);
  assert.match(section, /do not disable/i);
  assert.ok(section.includes('href="https://support.google.com/analytics/answer/10723328"'));
  assert.match(section, /redirects/);
});

test("the GCLID deep link reserves space for the fixed header at desktop and mobile widths", () => {
  const page = read("google-ads-utm-not-showing-in-ga4/index.html");
  assert.ok(page.includes('href="/google-ads-utm-not-showing-in-ga4/guide.css"'));
  const css = read("google-ads-utm-not-showing-in-ga4/guide.css");
  assert.match(css, /#gclid-vs-utm\s*\{\s*scroll-margin-top:\s*100px/);
  assert.match(css, /@media\s*\(max-width:\s*640px\)[\s\S]*#gclid-vs-utm\s*\{\s*scroll-margin-top:\s*200px/);
});
