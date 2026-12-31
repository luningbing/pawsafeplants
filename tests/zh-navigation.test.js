const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const origin = "https://whichadgotsale.com";
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const pages = ["zh/index.html", ...fs.readdirSync(path.join(root, "zh"), { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => `zh/${entry.name}/index.html`)];
const englishFallbacks = new Set(["/manual-url-setup-service", "/tiktok-shop-profit-planner"]);
const officialReferences = new Set([
  'https://help.shopify.com/en/manual/reports-and-analytics/google-analytics/google-analytics-setup',
  'https://support.google.com/analytics/answer/7201382?hl=en',
  'https://developers.google.com/analytics/devguides/collection/ga4/ecommerce',
  'https://support.google.com/analytics/answer/11080067?hl=en'
]);
const englishVersions = {
  "/zh": "/",
  "/zh/shopify-ad-attribution-ga4": "/shopify-ad-attribution-ga4",
  "/zh/meta-ads-utm-ga4": "/meta-ads-url-parameters-ga4",
  "/zh/tiktok-ad-url-ga4": "/tiktok-ad-url-tracking-ga4"
};
const attrs = markup => Object.fromEntries(
  [...markup.matchAll(/([\w:-]+)=["']([^"']*)["']/g)].map(([, name, value]) => [name, value])
);
const cleanPath = value => value.replace(/\/$/, "") || "/";
const pageFile = pathname => pathname === "/" ? "index.html" : `${pathname.slice(1)}/index.html`;
const anchors = html => [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)]
  .map(([, attributes, content]) => ({
    ...attrs(attributes),
    text: content.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
  }));

for (const file of pages) {
  const html = read(file);
  const route = `/${file.replace(/\/index\.html$/, "")}`;
  const links = anchors(html);

  for (const suffix of ["", "/"]) {
    test(`${route}${suffix}: every navigation target exists and keeps its language`, () => {
      for (const link of links) {
        if (link.href.startsWith('https://')) {
          assert.equal(route, '/zh/shopify-ad-attribution-ga4');
          assert.ok(officialReferences.has(link.href), link.href);
          assert.equal(link.hreflang, 'en');
          assert.match(link.text, /英文原文/);
          continue;
        }
        assert.match(link.href, /^(?:\/(?!\/)|#)/, `${link.text}: use a stable root-relative link`);
        const url = new URL(link.href, `${origin}${route}${suffix}`);
        const destination = cleanPath(url.pathname);
        const target = read(pageFile(destination));
        if (destination === "/zh" || destination.startsWith("/zh/")) {
          assert.match(target, /<html\b[^>]*lang="zh-CN"/);
          assert.ok(!link.hreflang || link.hreflang === "zh-CN", link.text);
        } else {
          assert.match(target, /<html\b[^>]*lang="en"/);
          assert.equal(link.hreflang, "en", `${link.text}: declare the target language`);
          if (link.text === "English") {
            assert.equal(destination, englishVersions[route], "switch to the equivalent English page");
          } else {
            assert.ok(englishFallbacks.has(destination), `${link.text}: unexpected English destination`);
            assert.match(link.text, /（英文版）/, "the visible label must disclose an English-only page");
          }
        }
        if (url.hash) {
          const id = decodeURIComponent(url.hash.slice(1));
          assert.ok([...target.matchAll(/\bid=["']([^"']+)["']/g)].some(([, value]) => value === id),
            `${link.text}: fragment ${id} must exist`);
        }
      }
    });

    test(`${route}${suffix}: local styles, scripts, and images resolve at any URL depth`, () => {
      for (const [, tag] of html.matchAll(/<(?:link|script|img)\b([^>]*)>/g)) {
        const attribute = attrs(tag);
        const value = attribute.src || (attribute.rel === "stylesheet" ? attribute.href : null);
        if (!value) continue;
        assert.ok(value.startsWith("/assets/") || value === "/ad-url-qa-checker/checks.js" ||
          (route === '/zh/shopify-ad-attribution-ga4' && value === '/shopify-ga4-tracking/checks.js'), value);
        const url = new URL(value, `${origin}${route}${suffix}`);
        assert.ok(fs.statSync(path.join(root, url.pathname.slice(1))).isFile(), value);
      }
    });
  }

  test(`${route}: brand and generator stay in Chinese`, () => {
    assert.equal(links.find(link => link.class === "brand").href, "/zh");
    if (route !== "/zh") {
      const generators = links.filter(link => link.href.includes("#tool"));
      assert.ok(generators.length > 0);
      for (const link of generators) assert.equal(link.href, "/zh#tool");
    } else {
      for (const guide of Object.keys(englishVersions).filter(route => route !== "/zh")) {
        assert.ok(links.some(link => link.href === guide), guide);
      }
    }
  });

  test(`${route}: canonical, language alternate, social URL and sitemap agree`, () => {
    const canonical = `${origin}${route}`;
    const tags = [...html.matchAll(/<(?:link|meta)\b([^>]*)>/g)].map(([, tag]) => attrs(tag));
    assert.equal(tags.find(tag => tag.rel === "canonical").href, canonical);
    assert.equal(tags.find(tag => tag.hreflang === "zh-CN").href, canonical);
    assert.equal(tags.find(tag => tag.hreflang === "en").href, `${origin}${englishVersions[route]}`);
    assert.equal(tags.find(tag => tag.property === "og:url").content, canonical);
    assert.equal(tags.find(tag => tag.property === "og:image").content, `${origin}/assets/workflow.png`);
    const entries = [...read("sitemap.xml").matchAll(/<url>([\s\S]*?)<\/url>/g)]
      .map(([, entry]) => entry)
      .filter(entry => entry.includes(`<loc>${canonical}</loc>`));
    assert.equal(entries.length, 1);
    assert.ok(entries[0].includes("<lastmod>2026-12-30</lastmod>"));
    assert.ok(read("llms.txt").split(/\r?\n/).some(line => line.endsWith(canonical)),
      "AI navigation should use the same canonical URL");
  });
}

test("English homepage points to the canonical Chinese homepage", () => {
  const tags = [...read("index.html").matchAll(/<link\b([^>]*)>/g)].map(([, tag]) => attrs(tag));
  assert.equal(tags.find(tag => tag.hreflang === "zh-CN").href, `${origin}/zh`);
  assert.ok(anchors(read("index.html")).some(link => link.text === "中文" && link.href === "/zh"));
});

test("long inline UTM examples can wrap without changing English guide styles", () => {
  assert.match(read("assets/guide-pages.css"), /html\[lang="zh-CN"\] code\s*\{\s*overflow-wrap: anywhere;\s*\}/);
});
