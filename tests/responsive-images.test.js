const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const skip = new Set([".git", "assets", "cloudflare", "docs", "node_modules", "outputs", "tests"]);
const htmlFiles = [];

function walk(dir) {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const relative = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(relative);
    else if (entry.name.endsWith(".html")) htmlFiles.push(relative);
  }
}
walk("");

const resolveAsset = (file, reference) => reference.startsWith("/")
  ? path.join(root, reference.slice(1))
  : path.resolve(path.dirname(path.join(root, file)), reference);

test("every workflow hero uses the responsive JPEG candidates instead of the 1 MB PNG", () => {
  let imageCount = 0;
  for (const file of htmlFiles) {
    const html = fs.readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(html, /<img\b[^>]*src="[^"]*workflow\.png"/, file);
    for (const match of html.matchAll(/<img class="workflow-visual" src="([^"]+)" srcset="([^"]+)" sizes="([^"]+)" width="960" height="526" alt="([^"]+)">/g)) {
      imageCount++;
      const [, fallback, srcset, sizes, alt] = match;
      assert.match(fallback, /assets\/workflow-960\.jpg$/, file);
      assert.ok(fs.statSync(resolveAsset(file, fallback)).isFile(), `${file}: ${fallback}`);
      assert.equal(sizes, "(max-width: 980px) calc(100vw - 40px), 420px", file);
      assert.ok(alt.length > 10, file);
      assert.deepEqual(srcset.split(", ").map(candidate => candidate.split(" ")), [
        ["" + fallback.replace("workflow-960.jpg", "workflow-640.jpg"), "640w"],
        [fallback, "960w"],
        [fallback.replace("workflow-960.jpg", "workflow-1200.jpg"), "1200w"]
      ], file);
      for (const [candidate] of srcset.split(", ").map(item => item.split(" "))) {
        assert.ok(fs.statSync(resolveAsset(file, candidate)).isFile(), `${file}: ${candidate}`);
      }
    }
  }
  assert.equal(imageCount, 50);
  for (const size of [640, 960, 1200]) {
    assert.ok(fs.statSync(path.join(root, "assets", `workflow-${size}.jpg`)).size > 10000);
  }
});

test("the original PNG remains available for social cards and structured data", () => {
  assert.ok(fs.statSync(path.join(root, "assets", "workflow.png")).isFile());
  const guide = fs.readFileSync(path.join(root, "shopify-ga4-tracking/index.html"), "utf8");
  assert.match(guide, /<meta property="og:image" content="https:\/\/whichadgotsale\.com\/assets\/workflow\.png">/);
  const article = JSON.parse(guide.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(article.image, "https://whichadgotsale.com/assets/workflow.png");
});

test("workflow width and height attributes cannot override the responsive CSS aspect ratio", () => {
  const home = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const guides = fs.readFileSync(path.join(root, "assets", "guide-pages.css"), "utf8");
  assert.match(home, /\.workflow-visual\s*\{[^}]*width:\s*100%;\s*height:\s*auto;/);
  assert.match(guides, /\.workflow-visual\s*\{[^}]*width:\s*100%;\s*height:\s*auto;/);
});
