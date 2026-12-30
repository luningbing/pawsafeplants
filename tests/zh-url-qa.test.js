const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { review, translateFinding } = require("../assets/zh-url-qa.js");

const clean = "https://example.com/p?utm_source=meta&utm_medium=paid_social&utm_campaign=spring&utm_content=video";
const texts = result => JSON.stringify(result);

test("zh QA reviews the generated URL without treating missing source tags as unresolved", () => {
  const result = review("https://example.com/p", clean);
  assert.equal(result.state, "none");
  assert.equal(result.groups.original.length, 0);
  assert.match(result.title, /仍需验证/);
  assert.ok(!/GA4.*(?:已收到|已验证)|100%|评分/.test(result.title));
});

test("zh QA retains original duplicate warnings after the builder replaces tags", () => {
  const original = "https://example.com/p?utm_source=old&utm_source=duplicate";
  const result = review(original, clean);
  assert.equal(result.state, "review");
  assert.ok(result.groups.original.some(item => item.code === "duplicate_utm"));
  assert.equal(result.groups.must_fix.length, 0, "the final URL has no duplicate");
  assert.equal(result.groups.review.length, 0);
});

test("zh QA prioritizes final issues and never doubles them as original-only findings", () => {
  const input = clean + "&email=qa%40example.com";
  const result = review(input, input);
  assert.equal(result.state, "must_fix");
  assert.ok(result.groups.must_fix.some(item => item.code === "possible_personal_data"));
  assert.equal(result.groups.original.length, 0);
  assert.match(texts(result), /疑似个人信息/);
});

test("zh QA supports optional advice, macros, and auto-tagging in Chinese", () => {
  const optional = clean.replace("&utm_content=video", "");
  assert.equal(review(optional, optional).state, "advice");
  const macro = clean.replace("spring", "{{campaign.name}}");
  assert.match(texts(review(macro, macro)), /宏参/);
  const auto = clean + "&gclid=private-click-id";
  const result = review(auto, auto);
  assert.match(texts(result), /自动标记/);
  assert.ok(!texts(result).includes("private-click-id"));
});

test("zh QA never reflects destinations, raw values, fragments or unknown parameter names", () => {
  const input = "https://private-destination.example/private-path?utm_source=private-source&utm_source=another&utm_medium=cpc&utm_campaign=private-campaign&private-param=qa%40example.com#private-fragment";
  const result = review(input, input);
  for (const secret of ["private-destination", "private-path", "private-source", "private-campaign", "private-param", "private-fragment", "qa@example.com"]) {
    assert.ok(!texts(result).includes(secret), secret);
  }
});

test("zh QA exposes no stale findings for invalid or oversized input", () => {
  for (const input of ["", "https://", "ftp://example.com/p", "mailto:qa@example.com", clean + "a".repeat(16000)]) {
    const result = review(input, clean);
    assert.equal(result.state, "invalid", input.slice(0, 30));
    assert.ok(Object.values(result.groups).every(items => items.length === 0));
    assert.match(result.title, /有效.*URL/);
  }
});

test("zh QA maps every shared rule code and only includes fixed standard field labels", () => {
  const source = fs.readFileSync(path.join(__dirname, "../ad-url-qa-checker/checks.js"), "utf8");
  const codes = [...source.matchAll(/add\("([a-z_]+)"/g)].map(match => match[1]);
  codes.push("missing_utm_source", "missing_utm_medium", "missing_utm_campaign");
  for (const code of new Set(codes)) {
    const item = translateFinding({ code, level: "review", field: "private-param", message: "secret-message", action: "secret-action" });
    assert.equal(item.code, code, `shared rule must have a specific Chinese translation: ${code}`);
    assert.match(item.message, /[\u4e00-\u9fff]/, code);
    assert.ok(!item.message.includes("无法识别"), code);
    assert.ok(!JSON.stringify(item).includes("private-param"));
    assert.ok(!JSON.stringify(item).includes("secret-"));
  }
  assert.match(translateFinding({ code: "duplicate_utm", level: "must_fix", field: "utm_source" }).message, /utm_source/);
  const unknown = translateFinding({ code: "future-rule-secret", level: "review" });
  assert.match(unknown.message, /人工复核/);
  assert.ok(!JSON.stringify(unknown).includes("future-rule-secret"));
});

test("zh QA fails clearly when the engine is missing or throws", () => {
  const source = fs.readFileSync(path.join(__dirname, "../assets/zh-url-qa.js"), "utf8");
  for (const engine of [undefined, { checkUrl() { throw new Error("secret-error"); } }]) {
    const window = { UrlQa: engine };
    vm.runInNewContext(source, { window });
    const result = window.ZhUrlQa.review(clean, clean);
    assert.equal(result.state, "unavailable");
    assert.match(result.title, /无法检查/);
    assert.ok(Object.values(result.groups).every(items => items.length === 0));
    assert.ok(!texts(result).includes("secret-error"));
  }
});

test("zh static HTML explains checks, privacy and manual verification without JavaScript", () => {
  const html = fs.readFileSync(path.join(__dirname, "../zh/index.html"), "utf8");
  const faq = html.match(/<section class="section zh-qa-faq"[\s\S]*?<\/section>/)?.[0];
  assert.ok(faq && !/hidden|<script/.test(faq));
  for (const text of ["原链接", "重复", "疑似敏感信息", "不是", "GA4", "不把输入链接"]) {
    assert.ok(faq.includes(text), text);
  }
  assert.match(html, /href="\/zh\/shopify-ad-attribution-ga4"/);
  assert.ok(html.indexOf('src="/ad-url-qa-checker/checks.js"') < html.indexOf('src="/assets/zh-url-qa.js"'));
  assert.match(html, /zhForm\.addEventListener\("submit", event => event\.preventDefault\(\)\)/,
    "the local-only form must not navigate with named input values");
});
