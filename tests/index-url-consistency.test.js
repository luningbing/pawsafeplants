const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("every sitemap URL is an extensionless canonical that Vercel serves without a trailing-slash redirect", () => {
  const sitemap = read("sitemap.xml");
  const entries = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)];
  assert.equal(entries.length, 60);

  for (const [, entry] of entries) {
    const loc = entry.match(/<loc>([^<]+)<\/loc>/)?.[1];
    assert.ok(loc, "sitemap entry must have a URL");
    const { origin, pathname } = new URL(loc);
    assert.equal(origin, "https://whichadgotsale.com");
    if (pathname !== "/") assert.ok(!pathname.endsWith("/"), `${loc} would redirect to a no-slash URL`);

    const source = pathname === "/" ? "index.html" : `${pathname.slice(1)}/index.html`;
    const canonical = read(source).match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/)?.[1];
    assert.equal(canonical, loc, `${source} canonical must match sitemap`);
  }
});

test("privacy page canonical, social URL, sitemap and actual no-slash route agree", () => {
  const expected = "https://whichadgotsale.com/privacy";
  const privacy = read("privacy/index.html");
  assert.ok(privacy.includes(`<link rel="canonical" href="${expected}">`));
  assert.ok(privacy.includes(`<meta property="og:url" content="${expected}">`));
  assert.ok(read("sitemap.xml").includes(`<loc>${expected}</loc>`));
  assert.ok(!read("sitemap.xml").includes(`<loc>${expected}/</loc>`));
});

test("homepage sitemap date reflects the current primary-navigation edit", () => {
  const sitemap = read("sitemap.xml");
  const entry = sitemap.match(/<url>\s*<loc>https:\/\/whichadgotsale\.com\/<\/loc>\s*<lastmod>([^<]+)<\/lastmod>\s*<\/url>/);
  assert.ok(entry);
  assert.equal(entry[1], "2026-12-31");
});
