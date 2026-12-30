const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const helper = fs.readFileSync(path.join(root, "assets/tool-actions.js"), "utf8");
const analytics = fs.readFileSync(path.join(root, "assets/ga4.js"), "utf8");

function page(route, options = {}) {
  const html = fs.readFileSync(path.join(root, route, "index.html"), "utf8");
  const elements = new Map();
  const listeners = new Map();
  const children = new Set();
  const copied = [];
  const downloads = [];
  const blobs = [];
  const revoked = [];
  const element = (id = "", tag = "div") => {
    const handlers = new Map();
    return {
      id, value: "", textContent: "", innerHTML: "", disabled: false, hidden: false,
      style: {}, dataset: {}, attributes: {}, childNodes: [],
      setAttribute(key, value) { this.attributes[key] = value; },
      removeAttribute(key) { delete this.attributes[key]; },
      replaceChildren(...nodes) { this.childNodes = nodes; },
      appendChild(node) { this.childNodes.push(node); },
      select() {}, focus() {}, scrollIntoView() {},
      remove() { children.delete(this); },
      closest(selector) { return selector === "section" ? null : this; },
      matches() { return false; },
      addEventListener(type, handler) { handlers.set(type, handler); },
      fire(type = "click") { return handlers.get(type)?.({ target: this, preventDefault() {} }); },
      click() {
        if (tag === "a") {
          if (options.failDownload) throw new Error("blocked");
          downloads.push(this.download);
        } else if (!this.disabled) return this.fire();
      }
    };
  };
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) elements.set(id, element(id));
  for (const [, id] of html.matchAll(/<button\b[^>]*id="([^"]+)"[^>]*\bdisabled\b/g)) {
    elements.get(id).disabled = true;
  }
  for (const [, id, value] of html.matchAll(/<input\b[^>]*id="([^"]+)"[^>]*value="([^"]*)"/g)) {
    elements.get(id).value = value;
  }
  for (const [, id, value] of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>\s*<option value="([^"]*)"/g)) {
    elements.get(id).value = value;
  }
  for (const [, id, value] of html.matchAll(/<textarea\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/textarea>/g)) {
    elements.get(id).value = value;
  }
  const document = {
    title: "Test",
    body: {
      appendChild(node) { children.add(node); },
      removeChild(node) { children.delete(node); }
    },
    head: { appendChild() {} },
    getElementById(id) { return elements.get(id); },
    createElement(tag) { return element("", tag); },
    execCommand() {
      if (options.throwLegacy) throw new Error("blocked");
      return options.legacyResult ?? true;
    },
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(handler);
    },
    dispatchEvent(event) { for (const handler of listeners.get(event.type) || []) handler(event); }
  };
  class LocalURL extends URL {
    static createObjectURL(blob) {
      if (options.failBlob) throw new Error("blocked");
      blobs.push(blob);
      return "blob:test";
    }
    static revokeObjectURL(url) { revoked.push(url); }
  }
  const window = {
    isSecureContext: !options.legacy,
    dataLayer: [],
    location: { origin: "http://localhost", pathname: `/${route}` }
  };
  const context = vm.createContext({
    window, document, dataLayer: window.dataLayer, URL: LocalURL, URLSearchParams, Blob,
    navigator: { clipboard: { async writeText(text) {
      if (options.write) await options.write(text);
      copied.push(text);
    } } },
    CustomEvent: class {
      constructor(type, init) { this.type = type; this.detail = init.detail; }
    }
  });
  if (!options.noHelper) vm.runInContext(helper, context);
  if (route === "ad-url-qa-checker") {
    vm.runInContext(fs.readFileSync(path.join(root, route, "checks.js"), "utf8"), context);
  }
  if (route === "zh") {
    if (!options.noQaEngine) {
      vm.runInContext(fs.readFileSync(path.join(root, "ad-url-qa-checker/checks.js"), "utf8"), context);
    }
    if (options.qaThrows) window.UrlQa = { checkUrl() { throw new Error("unavailable"); } };
    if (!options.noZhQa) {
      vm.runInContext(fs.readFileSync(path.join(root, "assets/zh-url-qa.js"), "utf8"), context);
    }
  }
  vm.runInContext([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1], context);
  if (!options.noAnalytics) vm.runInContext(analytics, context);
  return {
    elements, document, context, children, copied, downloads, blobs, revoked,
    events: () => window.dataLayer.filter(item => item[0] === "event").map(item => ({
      name: item[1], params: item[2]
    })),
    change(id, value, type = "input") {
      elements.get(id).value = value;
      return elements.get(id).fire(type);
    }
  };
}

const targets = [
  ["bulk-utm-builder", "copyBulkCsv", "bulkStatus", "bulk_csv_copied"],
  ["ad-url-qa-checker", "copyQaSummary", "qaStatus", "ad_url_qa_summary_copied"],
  ["manual-url-setup-service", "copyServiceBrief", "briefStatus", "manual_setup_brief_copied"]
];

function changeZh(p, id, value) {
  p.change(id, value);
  p.elements.get("zhBuilderForm").fire("input");
}

for (const [id, name] of [
  ["copyZhUrl", "zh_campaign_url_copied"],
  ["copyZhChecklist", "zh_ga4_checklist_copied"]
]) {
  test(`zh ${id}: invalid URL disables output and cannot copy a blank-link checklist`, async () => {
    const p = page("zh");
    for (const input of ["", "https://"]) {
      changeZh(p, "zhBaseUrl", input);
      assert.equal(p.elements.get(id).disabled, true);
      await p.elements.get(id).fire();
      assert.deepEqual(p.copied, []);
      assert.deepEqual(p.events(), []);
      assert.match(p.elements.get("zhStatus").textContent, /有效.*URL/);
    }
    changeZh(p, "zhBaseUrl", "https://example.com/p");
    assert.equal(p.elements.get(id).disabled, false);
  });

  test(`zh ${id}: success copies the current URL once without input values in analytics`, async () => {
    const p = page("zh");
    changeZh(p, "zhBaseUrl", "https://private-destination.example/private-path?variant=123&utm_source=old&utm_source=duplicate#private-fragment");
    changeZh(p, "zhCampaign", "private-campaign");
    p.document.dispatchEvent({ type: "click", target: p.elements.get(id) });
    assert.deepEqual(p.events(), [], "click alone is not a successful copy");
    await p.elements.get(id).click();
    assert.equal(p.copied.length, 1);
    const expected = p.elements.get("zhFinalUrl").textContent;
    assert.ok(p.copied[0].includes(expected));
    const result = new URL(expected);
    assert.deepEqual(result.searchParams.getAll("utm_source"), ["meta"]);
    assert.equal(result.searchParams.get("variant"), "123");
    assert.equal(result.hash, "#private-fragment");
    assert.match(p.elements.get("zhStatus").textContent, /已复制/);
    assert.deepEqual(p.events().map(event => event.name), [name]);
    assert.equal(p.events()[0].params.action_result, "copy_succeeded");
    assert.equal(p.events()[0].params.event_location, "zh_builder");
    assert.ok(!/private-|variant|example\.com/.test(JSON.stringify(p.events())));
  });

  for (const options of [
    { write: async () => { throw new Error("denied"); } },
    { legacy: true, legacyResult: false },
    { legacy: true, throwLegacy: true }
  ]) {
    test(`zh ${id}: clipboard failure stays retryable and never reports success (${Object.keys(options)})`, async () => {
      const p = page("zh", options);
      p.document.dispatchEvent({ type: "click", target: p.elements.get(id) });
      await p.elements.get(id).click();
      assert.match(p.elements.get("zhStatus").textContent, /复制失败/);
      assert.deepEqual(p.events(), []);
      assert.equal(p.elements.get(id).disabled, false);
      assert.equal(p.children.size, 0);
    });
  }

  test(`zh ${id}: pending copy blocks repeats and cannot overwrite newer invalid input`, async () => {
    let finish;
    let calls = 0;
    const p = page("zh", { write: () => {
      calls++;
      return new Promise(resolve => { finish = resolve; });
    } });
    const pending = p.elements.get(id).click();
    assert.equal(p.elements.get(id).disabled, true);
    await p.elements.get(id).fire();
    assert.equal(calls, 1);
    changeZh(p, "zhBaseUrl", "https://");
    finish();
    await pending;
    assert.equal(p.elements.get(id).disabled, true);
    assert.match(p.elements.get("zhStatus").textContent, /有效.*URL/);
    assert.equal(p.copied.length, 1);
    assert.deepEqual(p.events().map(event => event.name), [name]);
  });

  test(`zh ${id}: legacy copy and absent analytics remain usable`, async () => {
    const p = page("zh", { legacy: true, noAnalytics: true });
    await p.elements.get(id).click();
    assert.match(p.elements.get("zhStatus").textContent, /已复制/);
    assert.equal(p.children.size, 0);
    assert.equal(p.elements.get(id).disabled, false);
    changeZh(p, "zhCampaign", "updated-campaign");
    assert.ok(!p.elements.get("zhStatus").textContent.includes("已复制"));
  });
}

test("zh output controls are initially inactive without JavaScript and use the shared helper", () => {
  const html = fs.readFileSync(path.join(root, "zh/index.html"), "utf8");
  assert.match(html, /<script src="\/assets\/tool-actions\.js"><\/script>/);
  for (const id of ["copyZhUrl", "copyZhChecklist"]) {
    assert.match(html, new RegExp(`<button\\b[^>]*id="${id}"[^>]*\\bdisabled\\b`));
  }
});

test("zh missing shared helper keeps output controls disabled with a recovery message", () => {
  const p = page("zh", { noHelper: true });
  assert.ok(p.elements.get("zhFinalUrl").textContent.startsWith("https://"));
  for (const id of ["copyZhUrl", "copyZhChecklist"]) {
    assert.equal(p.elements.get(id).disabled, true);
  }
  assert.match(p.elements.get("zhStatus").textContent, /加载失败.*刷新/);
  changeZh(p, "zhCampaign", "updated-campaign");
  assert.match(p.elements.get("zhFinalUrl").textContent, /updated-campaign/);
  assert.match(p.elements.get("zhStatus").textContent, /加载失败.*刷新/);
  assert.deepEqual(p.events(), []);
});

test("zh renders local checks in place and automatic updates do not count as usage", () => {
  const p = page("zh");
  assert.equal(p.elements.get("zhQaState").attributes["data-state"], "none");
  assert.match(p.elements.get("zhQaState").textContent, /仍需验证 GA4/);
  changeZh(p, "zhBaseUrl", "https://private.example/p?utm_source=old&utm_source=duplicate#detail");
  assert.equal(p.elements.get("zhQaState").attributes["data-state"], "review");
  assert.equal(p.elements.get("zhQaOriginalGroup").hidden, false);
  assert.match(p.elements.get("zhQaOriginal").childNodes[0].textContent, /出现了多次/);
  assert.equal(p.elements.get("zhQaMustFixGroup").hidden, true);
  assert.equal(p.elements.get("zhBaseUrl").value, "https://private.example/p?utm_source=old&utm_source=duplicate#detail");
  assert.deepEqual(p.events(), []);
});

test("zh discards all old findings as the input changes or becomes invalid", () => {
  const p = page("zh");
  changeZh(p, "zhBaseUrl", "https://example.com/p?email=qa%40example.com");
  assert.equal(p.elements.get("zhQaState").attributes["data-state"], "must_fix");
  assert.match(p.elements.get("zhQaMustFix").childNodes[0].textContent, /疑似个人信息/);
  changeZh(p, "zhBaseUrl", "https://example.com/clean");
  assert.equal(p.elements.get("zhQaState").attributes["data-state"], "none");
  assert.equal(p.elements.get("zhQaMustFix").childNodes.length, 0);
  for (const input of ["", "https://", "ftp://example.com/p", "mailto:qa@example.com"]) {
    changeZh(p, "zhBaseUrl", input);
    assert.equal(p.elements.get("zhQaState").attributes["data-state"], "invalid");
    for (const suffix of ["MustFix", "Review", "Advice", "Original"]) {
      assert.equal(p.elements.get(`zhQa${suffix}Group`).hidden, true);
      assert.equal(p.elements.get(`zhQa${suffix}`).childNodes.length, 0);
    }
    assert.equal(p.elements.get("copyZhUrl").disabled, true);
  }
});

test("zh finding text and event payloads do not echo any private input values", async () => {
  const p = page("zh");
  changeZh(p, "zhBaseUrl", "https://private-destination.example/private-path?private-param=qa%40example.com#private-fragment");
  const content = ["zhQaState", "zhQaMustFix", "zhQaReview", "zhQaAdvice", "zhQaOriginal"]
    .map(id => p.elements.get(id).textContent + p.elements.get(id).childNodes.map(node => node.textContent).join("\n")).join("\n");
  for (const secret of ["private-destination", "private-path", "private-param", "private-fragment", "qa@example.com"]) {
    assert.ok(!content.includes(secret), secret);
  }
  await p.elements.get("copyZhUrl").click();
  assert.equal(p.events().length, 1);
  assert.ok(!JSON.stringify(p.events()).includes("private-"));
});

for (const options of [{ noQaEngine: true }, { noZhQa: true }, { qaThrows: true }]) {
  test(`zh check failure preserves generation and copying without claiming success (${Object.keys(options)})`, async () => {
    const p = page("zh", options);
    assert.equal(p.elements.get("zhQaState").attributes["data-state"], "unavailable");
    assert.match(p.elements.get("zhQaState").textContent, /无法检查/);
    changeZh(p, "zhCampaign", "new-campaign");
    assert.ok(p.elements.get("zhFinalUrl").textContent.includes("new-campaign"));
    await p.elements.get("copyZhUrl").click();
    assert.equal(p.copied.length, 1);
    assert.equal(p.events()[0].name, "zh_campaign_url_copied");
  });
}

for (const [route, id, status, name] of targets) {
  test(`${route}: copy succeeds once; payload excludes user content`, async () => {
    const p = page(route);
    assert.deepEqual(p.events(), [], "sample rendering is not usage");
    await p.elements.get(id).click();
    assert.equal(p.copied.length, 1);
    assert.equal(p.events().length, 1);
    assert.equal(p.events()[0].name, name);
    assert.equal(p.events()[0].params.action_result, "copy_succeeded");
    assert.ok(!JSON.stringify(p.events()).includes("example.com"));
    assert.equal(p.children.size, 0);
    assert.match(p.elements.get(status).textContent, /copied/i);
  });

  for (const options of [
    { write: async () => { throw new Error("denied"); } },
    { legacy: true, legacyResult: false },
    { legacy: true, throwLegacy: true }
  ]) {
    test(`${route}: clipboard failure is recoverable and never success (${Object.keys(options)})`, async () => {
      const p = page(route, options);
      await p.elements.get(id).click();
      assert.deepEqual(p.events(), []);
      assert.equal(p.children.size, 0);
      assert.equal(p.elements.get(id).disabled, false);
      assert.match(p.elements.get(status).textContent, /copy failed/i);
    });
  }

  test(`${route}: legacy success and missing analytics remain usable`, async () => {
    const p = page(route, { legacy: true, noAnalytics: true });
    await p.elements.get(id).click();
    assert.equal(p.children.size, 0);
    assert.match(p.elements.get(status).textContent, /copied/i);
    assert.equal(p.elements.get(id).disabled, false);
  });
}

test("bulk input changes invalidate exports until explicitly regenerated", async () => {
  const p = page("bulk-utm-builder");
  p.change("bulkRows", "");
  for (const id of ["generateBulkUrls", "copyBulkCsv", "downloadBulkCsv"]) {
    assert.equal(p.elements.get(id).disabled, true);
    await p.elements.get(id).fire();
  }
  assert.deepEqual(p.events(), []);
  p.change("bulkRows", "https://");
  await p.elements.get("generateBulkUrls").click();
  assert.equal(p.elements.get("copyBulkCsv").disabled, true);
  assert.deepEqual(p.events(), []);
  p.change("bulkRows", "https://example.com/p?variant=123&utm_source=old&utm_source=dup#details");
  await p.elements.get("generateBulkUrls").click();
  assert.equal(p.events()[0].name, "bulk_urls_generated");
  await p.elements.get("copyBulkCsv").click();
  const csvUrl = new URL(p.copied[0].split("\n")[1].split(",").at(-1));
  assert.deepEqual(csvUrl.searchParams.getAll("utm_source"), ["meta"]);
  assert.equal(csvUrl.searchParams.get("variant"), "123");
  assert.equal(csvUrl.hash, "#details");
  p.change("bulkChannel", "tiktok", "change");
  assert.equal(p.elements.get("copyBulkCsv").disabled, true);
  await p.elements.get("copyBulkCsv").fire();
  assert.equal(p.copied.length, 1);
});

test("QA invalid, stale, and malformed-escape inputs cannot reuse old results", async () => {
  const p = page("ad-url-qa-checker");
  p.change("qaUrl", "");
  assert.equal(p.elements.get("runUrlQa").disabled, true);
  assert.equal(p.elements.get("copyQaSummary").disabled, true);
  p.change("qaUrl", "https://");
  await p.elements.get("runUrlQa").click();
  assert.equal(p.elements.get("copyQaSummary").disabled, true);
  assert.deepEqual(p.events(), []);
  p.change("qaUrl", "https://example.com?%broken=a&%broken=b");
  await p.elements.get("runUrlQa").click();
  assert.equal(p.elements.get("copyQaSummary").disabled, false, "warnings are a valid check result");
  await p.elements.get("copyQaSummary").click();
  assert.equal(p.copied.length, 1);
  assert.equal(p.events().length, 2);
  assert.match(p.copied[0], /Duplicate parameter/);
});

test("QA blocks conflicting UTM approval and copies only fixed-label private observations", async () => {
  const p = page("ad-url-qa-checker");
  const input = "https://private-destination.example/private-path?utm_source=secret-source&utm_source=another&utm_medium=cpc&utm_campaign=secret-campaign&secret-key=qa%40example.com#secret-fragment";
  p.change("qaUrl", input);
  await p.elements.get("runUrlQa").click();
  assert.equal(p.elements.get("qaUrl").value, input, "never rewrite the original");
  assert.equal(p.elements.get("qaResult").attributes["data-level"], "must_fix");
  assert.match(p.elements.get("qaFindings").innerHTML, /Duplicate parameter/);
  await p.elements.get("copyQaSummary").click();
  for (const secret of ["private-destination", "private-path", "secret-source", "secret-campaign", "secret-key", "qa@example.com", "secret-fragment"]) {
    assert.ok(!p.copied[0].includes(secret));
    assert.ok(!JSON.stringify(p.events()).includes(secret));
    for (const id of ["qaFindings", "qaReviews", "qaAdvice", "qaParameters"]) {
      assert.ok(!p.elements.get(id).innerHTML.includes(secret));
    }
  }
  assert.match(p.copied[0], /Status: Must fix/);
  assert.deepEqual(p.events().map(item => item.name), ["ad_url_qa_checked", "ad_url_qa_summary_copied"]);
});

test("QA pending copy stays invalidated after an edit and cannot be double-submitted", async () => {
  let resolve;
  const p = page("ad-url-qa-checker", { write: () => new Promise(done => { resolve = done; }) });
  const pending = p.elements.get("copyQaSummary").click();
  await p.elements.get("copyQaSummary").fire();
  p.change("qaUrl", "https://");
  resolve();
  await pending;
  assert.equal(p.copied.length, 1);
  assert.equal(p.events().length, 1);
  assert.equal(p.elements.get("copyQaSummary").disabled, true);
  assert.match(p.elements.get("qaTitle").textContent, /changed/);
  assert.equal(p.elements.get("qaParameters").innerHTML, "");
});

test("pending copy blocks repeats and cannot revive stale output after inputs change", async () => {
  let resolve;
  const p = page("bulk-utm-builder", { write: () => new Promise(done => { resolve = done; }) });
  const pending = p.elements.get("copyBulkCsv").click();
  await p.elements.get("copyBulkCsv").fire();
  assert.deepEqual(p.events(), []);
  p.change("bulkRows", "");
  resolve();
  await pending;
  assert.equal(p.copied.length, 1);
  assert.equal(p.events().length, 1);
  assert.equal(p.elements.get("copyBulkCsv").disabled, true);
  assert.match(p.elements.get("bulkStatus").textContent, /generate/i);
});

for (const [route, id, filename] of [
  ["bulk-utm-builder", "downloadBulkCsv", "bulk_utm_urls.csv"],
  ["manual-url-setup-service", "downloadServiceBrief", "manual-url-setup-brief.txt"]
]) {
  test(`${route}: download requests have correct content and cleanup`, async () => {
    const p = page(route);
    await p.elements.get(id).click();
    assert.deepEqual(p.downloads, [filename]);
    assert.ok((await p.blobs[0].text()).length > 100);
    assert.equal(p.events()[0].params.action_result, "download_requested");
    assert.equal(p.children.size, 0);
    assert.equal(p.revoked.length, 1);
  });
  for (const options of [{ failBlob: true }, { failDownload: true }]) {
    test(`${route}: failed download does not emit success (${Object.keys(options)})`, async () => {
      const p = page(route, options);
      await p.elements.get(id).click();
      assert.deepEqual(p.events(), []);
      assert.equal(p.children.size, 0);
      assert.equal(p.elements.get(id).disabled, false);
      if (options.failDownload) assert.equal(p.revoked.length, 1);
    });
  }
}

test("service brief uses latest fields; email is a draft request, not a submission", async () => {
  const p = page("manual-url-setup-service");
  p.change("briefQuestion", "private brief not for analytics");
  await p.elements.get("generateServiceBrief").click();
  await p.elements.get("copyServiceBrief").click();
  assert.match(p.copied[0], /private brief not for analytics/);
  assert.match(p.copied[0], /I do not know/);
  await p.elements.get("emailServiceBrief").fire();
  assert.match(p.elements.get("emailServiceBrief").href, /^mailto:/);
  assert.match(p.elements.get("briefStatus").textContent, /cannot confirm delivery/i);
  assert.ok(!JSON.stringify(p.events()).includes("private brief"));
});

test("tool analytics ignores unknown actions and extra event content", () => {
  const p = page("bulk-utm-builder");
  for (const action of ["constructor", "__proto__", "unknown"]) {
    p.document.dispatchEvent({ type: "tool:action-success", detail: { action } });
  }
  assert.deepEqual(p.events(), []);
  p.document.dispatchEvent({
    type: "tool:action-success",
    detail: { action: "copyBulkCsv", url: "https://private.example", answers: ["private-answer"], text: "private-brief" }
  });
  assert.equal(p.events().length, 1);
  assert.ok(!JSON.stringify(p.events()).includes("private"));
});

test("clipboard rejection can be retried successfully", async () => {
  let reject = true;
  const p = page("ad-url-qa-checker", {
    write: async () => { if (reject) throw new Error("denied"); }
  });
  await p.elements.get("copyQaSummary").click();
  assert.deepEqual(p.events(), []);
  reject = false;
  await p.elements.get("copyQaSummary").click();
  assert.equal(p.events().length, 1);
  assert.match(p.elements.get("qaStatus").textContent, /copied/i);
});
