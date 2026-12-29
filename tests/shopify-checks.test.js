const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { paths, createSession, summary } = require("../shopify-ga4-tracking/checks.js");

for (const id of ["visits", "purchase", "attribution"]) {
  test(`${id}: three answered checks produce a clearly self-reported summary`, () => {
    const session = createSession();
    assert.equal(session.choose(id), true);
    assert.equal(paths[id].steps.length, 3);
    assert.equal(session.next(), false, "cannot skip a question");
    assert.equal(session.result(), null);
    for (const answer of ["yes", "no", "unsure"]) {
      assert.equal(session.answer(answer), true);
      assert.equal(session.next(), true);
    }
    const result = session.result();
    assert.equal(result.items.length, 3);
    assert.equal(result.priority.answer, "no");
    assert.deepEqual(result.counts, { yes: 1, no: 1, unsure: 1 });
    const text = summary(result);
    assert.match(text, /User-reported observations, not a live audit/);
    assert.match(text, /Confirmed by you/);
    assert.match(text, /Needs attention/);
    assert.match(text, /Not sure/);
    assert.match(text, /Next step:/);
    assert.match(text, /These answers do not prove a root cause or certify that tracking is fixed\./);
    assert.ok(!/^(?:Result|Status):.*(?:tracking is fixed|attribution is correct|submitted)/im.test(text));
    assert.equal(session.next(), false, "cannot complete twice from a double click");
  });
}

test("reviewing and editing clears completion and invalidates later answers", () => {
  const session = createSession();
  session.choose("purchase");
  for (let i = 0; i < 3; i++) { session.answer("yes"); session.next(); }
  assert.ok(session.result());
  session.back();
  assert.equal(session.result(), null);
  session.back();
  const revision = session.state().revision;
  session.answer("unsure");
  assert.ok(session.state().revision > revision);
  assert.deepEqual(session.state().answers, ["yes", "unsure"]);
  session.next();
  assert.equal(session.next(), false, "later answer must be confirmed again after an edit");
  session.answer("no");
  session.next();
  assert.equal(session.result().counts.yes, 1);
});

test("changing path or restarting cannot leak answers from a prior path", () => {
  const session = createSession();
  assert.equal(session.choose("constructor"), false);
  assert.equal(session.choose("__proto__"), false);
  session.choose("visits");
  assert.equal(session.answer("maybe"), false);
  session.answer("no");
  session.next();
  session.choose("attribution");
  assert.deepEqual(session.state().answers, []);
  assert.equal(session.state().index, 0);
  session.restart();
  assert.equal(session.state().path, null);
  assert.equal(session.answer("yes"), false);
  assert.equal(session.next(), false);
  assert.equal(session.result(), null);
});

test("uncertainty is actionable, and all-yes never certifies tracking", () => {
  const session = createSession();
  session.choose("attribution");
  for (const answer of ["yes", "unsure", "yes"]) { session.answer(answer); session.next(); }
  assert.equal(session.result().priority.answer, "unsure");
  assert.match(summary(session.result()), /not a live audit/);
  session.choose("visits");
  for (let i = 0; i < 3; i++) { session.answer("yes"); session.next(); }
  assert.equal(session.result().priority, null);
  assert.match(summary(session.result()), /does not certify/i);
});

test("every recommended guide fragment or local tool exists", () => {
  const root = path.resolve(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "shopify-ga4-tracking/index.html"), "utf8");
  for (const flow of Object.values(paths)) {
    for (const step of flow.steps) {
      assert.ok(step.help && step.next && step.href);
      if (step.href.startsWith("#")) {
        assert.ok(html.includes(`id="${step.href.slice(1)}"`), step.href);
      } else {
        const target = path.resolve(root, "shopify-ga4-tracking", step.href, "index.html");
        assert.ok(fs.existsSync(target), target);
      }
    }
  }
  assert.match(html, /id="troubleshooter"/);
  assert.match(html, /<noscript>/);
});
