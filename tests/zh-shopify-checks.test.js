const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const core = require('../shopify-ga4-tracking/checks.js');
const zh = require('../assets/zh-shopify-checks.js');
const source = fs.readFileSync(path.join(__dirname, '../assets/zh-shopify-checks.js'), 'utf8');
const load = engine => {
  const window = { ShopifyChecks: engine };
  vm.runInNewContext(source, { window });
  return window.ZhShopifyChecks;
};

test('Chinese mapping covers exactly the shared engine paths and steps', () => {
  assert.deepEqual(Object.keys(zh.paths), Object.keys(core.paths));
  for (const [id, flow] of Object.entries(zh.paths)) {
    assert.equal(flow.steps.length, core.paths[id].steps.length);
    assert.match(flow.label, /[\u4e00-\u9fff]/);
    assert.match(flow.followUp, /不证明/);
    for (const step of flow.steps) {
      for (const key of ['question','help','next','link']) assert.match(step[key], /[\u4e00-\u9fff]/);
      assert.match(step.href, /^(?:#[a-z-]+|\/zh#tool)$/);
    }
  }
});

for (const id of ['visits','purchase','attribution']) {
  test(`Chinese ${id}: cannot skip and returns fixed Chinese observations`, () => {
    const s = zh.createSession();
    assert.equal(s.choose(id), true);
    assert.equal(s.next(), false);
    assert.equal(s.result(), null);
    for (const value of ['yes','no','unsure']) { assert.equal(s.answer(value), true); assert.equal(s.next(), true); }
    const result = s.result();
    assert.deepEqual(result.counts, { yes:1, no:1, unsure:1 });
    assert.equal(result.priority.answer, 'no');
    assert.equal(result.label, zh.paths[id].label);
    assert.deepEqual(result.items.map(i=>i.status), ['我已确认','未确认符合','不确定']);
    assert.ok(result.items.every(i=>zh.paths[id].steps.some(step=>i.question===step.question)));
    assert.doesNotMatch(JSON.stringify(result), /Confirmed by you|Needs attention|Check the connection/);
    assert.equal(s.next(), false);
  });
}

test('Chinese review edits invalidate completion and downstream answers', () => {
  const s = zh.createSession(); s.choose('purchase');
  for (let i=0; i<3; i++) { s.answer('yes'); s.next(); }
  assert.ok(s.result()); s.back(); assert.equal(s.result(), null);
  s.back(); s.answer('no'); s.next();
  assert.deepEqual(s.state().answers, ['yes','no']);
  assert.equal(s.next(), false);
  s.answer('unsure'); s.next();
  assert.equal(s.result().counts.yes, 1);
});

test('Chinese answers remain isolated by session, path and restart', () => {
  const s = zh.createSession();
  assert.equal(s.choose('__proto__'), false);
  assert.equal(s.choose('constructor'), false);
  s.choose('visits'); assert.equal(s.answer('maybe'), false);
  s.answer('yes'); s.next(); s.choose('attribution');
  assert.deepEqual(s.state().answers, []);
  assert.equal(zh.createSession().state().path, null);
  s.answer('no'); s.restart();
  assert.deepEqual(s.state().answers, []); assert.equal(s.result(), null);
  assert.equal(s.answer('yes'), false);
});

test('Chinese all-yes remains a user observation, uncertainty stays actionable', () => {
  const s = zh.createSession(); s.choose('visits');
  for (let i=0; i<3; i++) { s.answer('yes'); s.next(); }
  assert.equal(s.result().priority, null);
  assert.match(s.result().followUp, /不证明/);
  s.choose('attribution');
  for (const a of ['yes','unsure','yes']) { s.answer(a); s.next(); }
  assert.equal(s.result().priority.answer, 'unsure');
  assert.equal(s.result().priority.next, zh.paths.attribution.steps[1].next);
});

test('Chinese adapter refuses unavailable, changed or throwing dependencies', () => {
  for (const engine of [undefined, {}, { ...core, paths:{} },
    { ...core, paths:{...core.paths, unexpected:{steps:[]}} },
    { ...core, paths:{...core.paths, visits:{steps:[]}} },
    { ...core, createSession:()=>{throw new Error('unavailable');} }]) {
    assert.equal(load(engine).createSession(), null);
  }
  assert.ok(load(core).createSession());
});

test('Chinese adapter contains no persistence, collection, or account integration', () => {
  assert.doesNotMatch(source, /localStorage|sessionStorage|document\.cookie|fetch\(|XMLHttpRequest|sendBeacon|gtag\(|dataLayer|https:\/\//);
});
