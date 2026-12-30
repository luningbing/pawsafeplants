const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { checkUrl, buildSummary } = require("../ad-url-qa-checker/checks.js");

const clean = "https://example.com/products/demo?utm_source=meta&utm_medium=paid_social&utm_campaign=spring_sale&utm_content=video";
const has = (result, code, level) => result.findings.some(item =>
  item.code === code && (!level || item.level === level));

test("ordinary manual URLs have no numeric score or tracking certification", () => {
  const result = checkUrl(clean);
  assert.equal(result.valid, true);
  assert.equal(result.level, "none");
  assert.ok(!("score" in result));
  assert.match(result.note, /not.*(?:verify|proof|confirm)/i);
  assert.equal(result.parameters.find(row => row.field === "utm_source").observation, "One non-empty value");
});

for (const values of ["meta&utm_source=google", "meta&utm_source=meta", "meta&UTM_SOURCE=google", "meta&%75tm_source=google"]) {
  test(`duplicate UTMs always require correction: ${values}`, () => {
    const result = checkUrl(clean.replace("utm_source=meta", `utm_source=${values}`));
    assert.equal(result.level, "must_fix");
    assert.ok(has(result, "duplicate_utm", "must_fix"));
    assert.match(result.parameters.find(row => row.field === "utm_source").suggestion, /exactly one/i);
    assert.ok(!/looks clean|usable|ready/i.test(result.title));
  });
}

test("missing or whitespace-only manual core values require correction", () => {
  for (const value of ["", "+++", "%20%20", "%09"]) {
    const result = checkUrl(clean.replace("utm_campaign=spring_sale", `utm_campaign=${value}`));
    assert.equal(result.level, "must_fix");
    assert.ok(has(result, "missing_utm_campaign", "must_fix"));
  }
});

test("case-sensitive key mistakes and naming reviews do not silently rewrite input", () => {
  assert.equal(checkUrl(clean.replace("utm_source=", "UTM_Source=")).level, "must_fix");
  const result = checkUrl(clean.replace("spring_sale", "Spring_Sale"));
  assert.equal(result.level, "review");
  assert.ok(has(result, "utm_naming", "review"));
  assert.match(buildSummary(result), /do not.*(?:rewrite|change)|without.*(?:rewriting|changing)/i);
});

test("optional creative labels are advice, not blockers", () => {
  const result = checkUrl(clean.replace("&utm_content=video", ""));
  assert.equal(result.level, "advice");
  assert.ok(has(result, "optional_content", "advice"));
});

for (const tail of [
  "&email=qa%40example.com",
  "&customer%5Bemail%5D=qa%40example.com",
  "&phone=%2B1%20202%20555%200123",
  "&customer_name=Sample",
  "&x=qa%40example.com",
  "&x=qa%2540example.com",
  "&qa%40example.com=anything",
  "&x=%2B1-202-555-0123"
]) {
  test(`likely personal data takes priority over normal fields: ${tail}`, () => {
    const result = checkUrl(clean + tail);
    assert.equal(result.level, "must_fix");
    assert.ok(has(result, "possible_personal_data", "must_fix"));
  });
}

test("email-like data in campaign, path, fragment, and credentials is reviewed conservatively", () => {
  for (const value of [
    clean.replace("spring_sale", "qa%40example.com"),
    clean.replace("/products/demo", "/qa%40example.com"),
    clean + "#qa%40example.com",
    clean.replace("https://", "https://qa:password@")
  ]) assert.equal(checkUrl(value).level, "must_fix", value);
});

test("parameter edits never recommend keeping a value flagged as personal data", () => {
  const result = checkUrl(clean.replace("spring_sale", "qa%40example.com"));
  const row = result.parameters.find(item => item.field === "utm_campaign");
  assert.match(row.observation, /possible personal/i);
  assert.match(row.suggestion, /remove.*personal/i);
  assert.ok(!/keep.*label/i.test(row.suggestion));
});

test("reports and result objects omit every pasted value and arbitrary parameter name", () => {
  const secrets = ["private-destination", "private-path", "private-source", "private-campaign", "private-key", "qa@example.com", "private-fragment"];
  const result = checkUrl("https://private-destination.example/private-path?utm_source=private-source&utm_source=duplicate&utm_medium=cpc&utm_campaign=private-campaign&private-key=qa%40example.com#private-fragment");
  const resultText = JSON.stringify(result);
  const report = buildSummary(result);
  for (const secret of secrets) {
    assert.ok(!resultText.includes(secret), secret);
    assert.ok(!report.includes(secret), secret);
  }
  assert.match(report, /values.*omitted/i);
  assert.match(report, /Must fix/);
  assert.ok(!/Score:|\/100/.test(report));
});

test("product IDs and campaign names are not treated as confirmed personal data", () => {
  const result = checkUrl(clean.replace("spring_sale", "1234567890123") +
    "&variant=12345678901234&product_id=1234567890&campaign_name=launch&hostname=store&fbclid=1234567890123");
  assert.equal(result.level, "none");
  assert.ok(!has(result, "possible_personal_data"));
});

test("an ambiguous long numeric value requires review, not a confirmed PII claim", () => {
  const result = checkUrl(clean + "&unknown=1234567890123");
  assert.ok(has(result, "unclassified_identifier", "review"));
  assert.ok(!has(result, "possible_personal_data"));
});

test("non-UTM duplicates are reviewed without choosing/removing legitimate filter values", () => {
  const result = checkUrl(clean + "&color=red&color=blue");
  assert.equal(result.level, "review");
  assert.ok(has(result, "duplicate_other", "review"));
  assert.match(buildSummary(result), /legitimate|intentional/i);
});

test("unexpanded ad macros require a platform test rather than being declared broken", () => {
  const result = checkUrl(clean.replace("spring_sale", "{{campaign.name}}"));
  assert.equal(result.level, "review");
  assert.ok(has(result, "unexpanded_macro", "review"));
});

test("underscore-prefixed custom macros require review in both UTM and other fields", () => {
  for (const input of [clean.replace("spring_sale", "{_campaign}"), clean + "&label={_label}"]) {
    const result = checkUrl(input);
    assert.equal(result.level, "review");
    assert.ok(has(result, "unexpanded_macro", "review"));
    assert.ok(!buildSummary(result).includes("{_"));
  }
});

test("auto-tagged links without manual UTMs are not told to add UTMs blindly", () => {
  for (const id of ["gclid", "dclid", "gbraid", "wbraid"]) {
    const result = checkUrl(`https://example.com/?${id}=sample-click-identifier`);
    assert.equal(result.level, "review");
    assert.ok(has(result, "auto_tagging", "review"));
    assert.ok(!result.findings.some(item => item.code.startsWith("missing_utm")));
    assert.match(buildSummary(result), /integration|linked account/i);
  }
});

test("partial manual tags beside click IDs get an explicit fallback review", () => {
  const result = checkUrl("https://example.com/?gclid=demo&utm_source=google");
  assert.equal(result.level, "review");
  assert.ok(has(result, "partial_manual_auto", "review"));
});

test("blank manual fields beside click IDs keep the explicit fallback review", () => {
  const result = checkUrl("https://example.com/?gclid=demo&utm_source=google&utm_medium=cpc&utm_campaign=");
  assert.equal(result.level, "review");
  assert.ok(has(result, "partial_manual_auto", "review"));
  assert.ok(!result.findings.some(item => item.code.startsWith("missing_utm")));
});

test("auto-tagging cannot mask duplicate UTMs or possible personal data", () => {
  for (const tail of ["&email=qa%40example.com", "&utm_source=meta&utm_source=google"]) {
    assert.equal(checkUrl("https://example.com/?gclid=demo" + tail).level, "must_fix");
  }
});

test("HTTP links require correction; omitted schemes are explicitly assumed HTTPS", () => {
  assert.equal(checkUrl(clean.replace("https:", "http:")).level, "must_fix");
  const result = checkUrl(clean.replace("https://", ""));
  assert.equal(result.valid, true);
  assert.ok(has(result, "assumed_https", "review"));
});

test("bare domains and local hosts with ports can be reviewed without rewriting input", () => {
  for (const host of ["example.com:8443", "localhost:8080", "127.0.0.1:3000", "[::1]:8443"]) {
    const result = checkUrl(clean.replace("https://example.com", host));
    assert.equal(result.valid, true, host);
    assert.ok(has(result, "assumed_https", "review"), host);
  }
});

for (const input of ["", "https://", "javascript:alert(1)", "javascript:1234", "mailto:qa@example.com", "mailto:1234", "file:///tmp/test", "ftp://example.com/file"]) {
  test(`invalid or unsupported input cannot enable reports: ${input || "(empty)"}`, () => {
    const result = checkUrl(input);
    assert.equal(result.valid, false);
    assert.equal(result.level, "must_fix");
    assert.equal(buildSummary(result), "");
  });
}

test("UTMs in fragments and malformed escapes never become false clean results", () => {
  const fragment = checkUrl("https://example.com/#utm_source=meta&utm_medium=cpc&utm_campaign=test");
  assert.equal(fragment.level, "must_fix");
  assert.ok(has(fragment, "fragment_utm", "must_fix"));
  const malformed = checkUrl(clean + "&%broken=a&%broken=b");
  assert.equal(malformed.valid, true);
  assert.ok(has(malformed, "malformed_encoding", "review"));
  assert.ok(has(malformed, "duplicate_other", "review"));
});

test("oversized inputs stop with an actionable validation result", () => {
  const result = checkUrl(clean + "&x=" + "a".repeat(17000));
  assert.equal(result.valid, false);
  assert.match(result.note, /16,000/);
});

test("static answers, official sources, limits, and local assets are present without JavaScript", () => {
  const root = path.resolve(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "ad-url-qa-checker/index.html"), "utf8");
  assert.ok(!/id="qaScore"|\/100/.test(html));
  assert.match(html, /\.qa-table\s*\{[^}]*min-width:\s*0/, "override the shared table minimum at narrow widths");
  const answers = html.match(/<article\b[^>]*id="quick-answers"[^>]*>([\s\S]*?)<\/article>/)?.[1];
  assert.ok(answers && !/\bhidden\b|<script/.test(answers));
  for (const text of ["duplicate", "personal", "auto-tag", "not", "GA4"]) assert.ok(answers.includes(text));
  for (const id of ["10917952", "11242870", "6366371"]) {
    assert.ok(html.includes(`https://support.google.com/analytics/answer/${id}`));
  }
  assert.match(html, /<link rel="canonical" href="https:\/\/whichadgotsale.com\/ad-url-qa-checker">/);
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  for (const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    const target = match[1];
    if (/^(?:https?:|mailto:)/.test(target)) continue;
    const pathname = new URL(target, "https://whichadgotsale.com/ad-url-qa-checker/").pathname;
    const file = path.join(root, pathname);
    assert.ok(fs.existsSync(file) || fs.existsSync(path.join(file, "index.html")), target);
  }
});
