const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const builderScript = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];
const analyticsScript = fs.readFileSync(path.join(root, "assets/ga4.js"), "utf8");
const actions = {
  copyUrl: "campaign_url_copied",
  copySetupBrief: "ad_setup_brief_copied",
  copyReadinessPlan: "launch_readiness_plan_copied",
  downloadQaReport: "tracking_qa_report_downloaded",
  downloadCsv: "campaign_csv_downloaded",
  downloadChecklist: "ga4_checklist_downloaded"
};

// Execute the actual page scripts without fetching Google tags or sending events.
function createPage(options = {}) {
  const elements = new Map();
  const listeners = new Map();
  const children = new Set();
  const copied = [];
  const downloads = [];
  const revoked = [];
  let document;

  function element(id = "", tagName = "div") {
    const handlers = new Map();
    return {
      id, tagName, value: "", textContent: "", innerHTML: "",
      style: {}, dataset: {}, disabled: false,
      classList: { add() {}, remove() {} },
      setAttribute() {}, select() {}, scrollIntoView() {},
      querySelectorAll() {
        return [...this.innerHTML.matchAll(/<li>([\s\S]*?)<\/li>/g)]
          .map(match => ({ textContent: match[1] }));
      },
      closest(selector) { return selector === "section" ? null : this; },
      matches() { return false; },
      addEventListener(type, handler) { handlers.set(type, handler); },
      click() {
        if (tagName === "a") {
          if (options.failDownloadClick) throw new Error("Download blocked");
          downloads.push({ filename: this.download, href: this.href });
        } else if (!this.disabled) {
          return this.dispatchClick();
        }
      },
      dispatchClick() {
        const event = { type: "click", target: this };
        const result = handlers.get("click")?.(event);
        document.dispatchEvent(event);
        return result;
      }
    };
  }

  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) elements.set(id, element(id));
  for (const [, id, value] of html.matchAll(/<input\b[^>]*id="([^"]+)"[^>]*value="([^"]*)"/g)) {
    elements.get(id).value = value;
  }
  for (const [, id, value] of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>\s*<option value="([^"]*)"/g)) {
    elements.get(id).value = value;
  }

  document = {
    title: "Local builder test",
    head: { appendChild() {} },
    body: {
      appendChild(node) { children.add(node); },
      removeChild(node) { children.delete(node); }
    },
    getElementById(id) { return elements.get(id); },
    createElement(tagName) { return element("", tagName); },
    execCommand() {
      if (options.throwLegacyCopy) throw new Error("Copy blocked");
      return options.legacyCopyResult ?? true;
    },
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(handler);
    },
    dispatchEvent(event) {
      for (const handler of listeners.get(event.type) || []) handler(event);
    }
  };
  const window = {
    dataLayer: [],
    isSecureContext: !options.legacyClipboard,
    location: { pathname: "/", origin: "http://localhost" },
    setTimeout() {}
  };
  class LocalURL extends URL {
    static createObjectURL() {
      if (options.failBlobUrl) throw new Error("Download unavailable");
      return "blob:local-test";
    }
    static revokeObjectURL(url) { revoked.push(url); }
  }
  const context = vm.createContext({
    window, document, dataLayer: window.dataLayer, URL: LocalURL, URLSearchParams, Blob,
    navigator: {
      clipboard: {
        async writeText(text) {
          if (options.clipboardWrite) await options.clipboardWrite(text);
          copied.push(text);
        }
      }
    },
    CustomEvent: class {
      constructor(type, init) { this.type = type; this.detail = init.detail; }
    }
  });
  vm.runInContext(builderScript, context);
  if (!options.analyticsDisabled) vm.runInContext(analyticsScript, context);
  function setUrl(value) {
    elements.get("baseUrl").value = value;
    vm.runInContext("updateBuilder()", context);
  }
  function events() {
    return (window.dataLayer || [])
      .filter(entry => entry[0] === "event")
      .map(entry => ({ name: entry[1], params: entry[2] }));
  }
  return { elements, document, context, setUrl, events, copied, downloads, children, revoked };
}

test("invalid input disables all six output actions and cannot produce success events", async () => {
  const page = createPage();
  for (const value of ["https://", ""]) {
    page.setUrl(value);
    for (const id of Object.keys(actions)) {
      assert.equal(page.elements.get(id).disabled, true, id);
      // Also exercise the handler without the native disabled-button protection.
      await page.elements.get(id).dispatchClick();
    }
  }
  assert.equal(page.copied.length, 0);
  assert.equal(page.downloads.length, 0);
  assert.deepEqual(page.events(), []);
  page.setUrl("https://example.com/products/valid");
  for (const id of Object.keys(actions)) assert.equal(page.elements.get(id).disabled, false);
});

test("copy uses the generated URL, preserving other parameters and the fragment", async () => {
  const page = createPage();
  page.setUrl("https://example.com/product?variant=123&utm_source=old&utm_source=duplicate#details");
  await page.elements.get("copyUrl").click();
  const url = new URL(page.copied[0]);
  assert.equal(url.searchParams.get("variant"), "123");
  assert.deepEqual(url.searchParams.getAll("utm_source"), ["meta"]);
  assert.equal(url.hash, "#details");
  assert.equal(page.elements.get("toast").textContent, "URL copied");
});

for (const [id, eventName] of Object.entries(actions)) {
  test(`${id} records exactly one event after its action succeeds`, async () => {
    const page = createPage();
    await page.elements.get(id).click();
    assert.deepEqual(page.events().map(event => event.name), [eventName]);
    const params = page.events()[0].params;
    assert.equal(params.event_location, "builder");
    assert.equal(params.action_result, id.startsWith("copy") ? "copy_succeeded" : "download_requested");
    assert.equal(page.copied.length + page.downloads.length, 1);
    assert.equal(page.children.size, 0, "temporary elements are removed");
    if (id.startsWith("download")) {
      assert.equal(page.elements.get("toast").textContent, "Download started");
      assert.equal(page.revoked.length, 1);
    }
  });
}

test("clipboard rejection does not record success and allows retry", async () => {
  let reject = true;
  const page = createPage({
    clipboardWrite: async () => { if (reject) throw new Error("Permission denied"); }
  });
  await page.elements.get("copyUrl").click();
  assert.deepEqual(page.events(), []);
  assert.equal(page.elements.get("toast").textContent, "Copy failed");
  assert.equal(page.elements.get("copyUrl").disabled, false);
  reject = false;
  await page.elements.get("copyUrl").click();
  assert.equal(page.events().length, 1);
});

for (const [label, options, success] of [
  ["success", { legacyCopyResult: true }, true],
  ["false return", { legacyCopyResult: false }, false],
  ["exception", { throwLegacyCopy: true }, false]
]) {
  test(`legacy clipboard ${label} has accurate feedback, cleanup, and events`, async () => {
    const page = createPage({ legacyClipboard: true, ...options });
    await page.elements.get("copyUrl").click();
    assert.equal(page.events().length, success ? 1 : 0);
    assert.equal(page.elements.get("toast").textContent, success ? "URL copied" : "Copy failed");
    assert.equal(page.children.size, 0);
  });
}

test("pending copy cannot double-submit or re-enable actions after the URL becomes invalid", async () => {
  let resolveCopy;
  const page = createPage({
    clipboardWrite: () => new Promise(resolve => { resolveCopy = resolve; })
  });
  const pending = page.elements.get("copyUrl").click();
  assert.equal(page.elements.get("copyUrl").disabled, true);
  assert.deepEqual(page.events(), [], "a click alone is not a successful copy");
  await page.elements.get("copyUrl").dispatchClick();
  assert.deepEqual(page.events(), []);
  page.setUrl("https://");
  resolveCopy();
  await pending;
  assert.equal(page.events().length, 1, "only the already-started valid copy succeeded");
  assert.equal(page.elements.get("copyUrl").disabled, true);
});

for (const options of [{ failBlobUrl: true }, { failDownloadClick: true }]) {
  test(`download failure ${JSON.stringify(options)} is not recorded as success`, async () => {
    const page = createPage(options);
    await page.elements.get("downloadCsv").click();
    assert.deepEqual(page.events(), []);
    assert.equal(page.downloads.length, 0);
    assert.equal(page.children.size, 0);
    assert.equal(page.elements.get("downloadCsv").disabled, false);
    assert.match(page.elements.get("toast").textContent, /failed/i);
    if (options.failDownloadClick) assert.equal(page.revoked.length, 1);
  });
}

test("analytics keeps its payload bounded and ignores unknown success actions", async () => {
  const page = createPage();
  page.setUrl("https://private.example/product?secret=not-for-analytics");
  await page.elements.get("copyUrl").click();
  assert.ok(!JSON.stringify(page.events()).includes("private.example"));
  assert.ok(!JSON.stringify(page.events()).includes("not-for-analytics"));
  page.document.dispatchEvent({ type: "builder:action-success", detail: { action: "unknown" } });
  page.document.dispatchEvent({ type: "builder:action-success", detail: { action: "constructor" } });
  assert.equal(page.events().length, 1);
});

test("the builder remains usable when the analytics script is unavailable", async () => {
  const page = createPage({ analyticsDisabled: true });
  await page.elements.get("copyUrl").click();
  await page.elements.get("downloadCsv").click();
  assert.equal(page.copied.length, 1);
  assert.equal(page.downloads.length, 1);
  assert.equal(page.elements.get("copyUrl").disabled, false);
  assert.equal(page.elements.get("downloadCsv").disabled, false);
});

test("migrated tool clicks do not imply success; unrelated click events are retained", async () => {
  const page = createPage();
  for (const id of [
    "generateBulkUrls", "copyBulkCsv", "downloadBulkCsv", "runUrlQa", "copyQaSummary",
    "generateServiceBrief", "copyServiceBrief", "downloadServiceBrief"
  ]) {
    const target = { id, closest() { return this; }, matches() { return false; } };
    page.document.dispatchEvent({ type: "click", target });
  }
  assert.deepEqual(page.events(), []);
  for (const [id, eventName] of [
    ["copyZhUrl", "zh_campaign_url_copied"],
    ["copyTemplate", "manual_intake_copied"],
    ["emailServiceBrief", "manual_setup_email_clicked"]
  ]) {
    const target = { id, closest() { return this; }, matches() { return false; } };
    page.document.dispatchEvent({ type: "click", target });
    assert.equal(page.events().at(-1).name, eventName);
  }
});
