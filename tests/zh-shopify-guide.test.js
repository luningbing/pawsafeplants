const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const zh = require('../assets/zh-shopify-checks.js');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const html = read('zh/shopify-ad-attribution-ga4/index.html');

test('Chinese Shopify answers and complete next-step sections are in initial HTML', () => {
  for (const id of ['quick-answers','install','qa-traffic','verify-purchase','campaign-reports','sources','zhShopifyTitle']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  for (const flow of Object.values(zh.paths)) {
    assert.ok(html.includes(flow.label), flow.label);
    for (const step of flow.steps) if (step.href.startsWith('#')) assert.ok(html.includes(`id="${step.href.slice(1)}"`),step.href);
  }
  assert.match(html,/实时报告和 DebugView 不是最终归因证明/);
  assert.match(html,/transaction_id/);
  assert.match(html,/不证明.*归因正确/);
  assert.match(html,/<noscript>/);
});

test('Chinese Shopify initially fails safely and uses root-relative ordered dependencies', () => {
  assert.match(html,/<div id="zhShopifyApp" hidden>/);
  assert.match(html,/<fieldset[^>]*id="zhShopifyPaths"[^>]*disabled/);
  assert.match(html,/<fieldset[^>]*id="zhShopifyAnswers"[^>]*disabled/);
  assert.match(html,/id="zhShopifyFallback"/);
  const scripts = [...html.matchAll(/<script defer src="([^"]+)"/g)].map(m=>m[1]);
  assert.ok(scripts.indexOf('/shopify-ga4-tracking/checks.js')<scripts.indexOf('/assets/zh-shopify-checks.js'));
  assert.ok(scripts.indexOf('/assets/zh-shopify-checks.js')<scripts.indexOf('/assets/zh-shopify-wizard.js'));
  for (const src of scripts) assert.ok(fs.existsSync(path.join(root,src.slice(1))),src);
  assert.doesNotMatch(html,/copyShopify|downloadShopify/);
});

test('Chinese Shopify metadata describes local observations without introducing another URL', () => {
  assert.match(html,/<title>Shopify GA4 中文排查/);
  assert.ok(html.includes('<link rel="alternate" hreflang="en" href="https://whichadgotsale.com/shopify-ga4-tracking">'));
  assert.ok(html.includes('<link rel="alternate" hreflang="x-default" href="https://whichadgotsale.com/shopify-ga4-tracking">'));
  assert.ok(read('shopify-ga4-tracking/index.html').includes('<link rel="alternate" hreflang="zh-CN" href="https://whichadgotsale.com/zh/shopify-ad-attribution-ga4">'));
  const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data.inLanguage, 'zh-CN');
  assert.equal(data.url, 'https://whichadgotsale.com/zh/shopify-ad-attribution-ga4');
  assert.equal(data['@type'],'WebPage');
  assert.match(data.description,/用户观察/);
  assert.match(read('llms.txt'),/Chinese Shopify guided checks/);
  assert.match(read('llms.txt'),/The Chinese wizard does not offer copy or download/);
});

// Small DOM fixture checks event/state integration; actual layout is browser-tested.
function harness(options={}) {
  const nodes = new Map(); const windows = {};
  class Element {
    constructor(id='') { this.id=id; this.hidden=false; this.disabled=false; this.checked=false; this.children=[]; this.listeners={}; this.dataset={}; this.style={}; this._text=''; }
    set textContent(text) { this._text=String(text); this.children=[]; }
    get textContent() { return this._text+this.children.map(c=>c.textContent).join(''); }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this._text=''; this.children=[...children]; }
    addEventListener(type,fn) { this.listeners[type]=fn; }
    fire(type) { this.listeners[type]?.({target:this}); }
    focus() { document.activeElement=this; }
    scrollIntoView() { this.scrolled=true; }
    getBoundingClientRect() { return {height:80}; }
    querySelectorAll() { return [...nodes.values()]; }
  }
  for(const [,id] of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(id,new Element(id));
  const paths=Object.keys(zh.paths).map(value=>Object.assign(new Element(),{value}));
  const answers=Object.keys(zh.labels).map(value=>Object.assign(new Element(),{value}));
  const document={
    activeElement:null,
    getElementById:id=>nodes.get(id), createElement:()=>new Element(),
    querySelector:()=>new Element(),
    querySelectorAll:selector=>selector.includes('zhShopifyPath')?paths:answers
  };
  const original=zh.createSession;
  const api=options.noAdapter?undefined:{...zh,createSession:()=>{
    if(options.throwInit) throw new Error('missing core');
    const s=original();
    if(options.throwTransition) return {...s,answer:()=>{throw new Error('failed');}};
    return s;
  }};
  const window={ZhShopifyChecks:api,addEventListener:(type,fn)=>{windows[type]=fn;}};
  vm.runInNewContext(read('assets/zh-shopify-wizard.js'),{window,document});
  const el=id=>nodes.get('zhShopify'+id);
  const choose=id=>{ paths.forEach(p=>{p.checked=p.value===id;}); paths.find(p=>p.checked).fire('change'); el('Start').fire('click'); };
  const answer=value=>{ answers.forEach(a=>{a.checked=a.value===value;}); answers.find(a=>a.checked).fire('change'); };
  return {el,choose,answer,paths,answers,window,document,pageshow:()=>windows.pageshow({persisted:true})};
}

for(const id of Object.keys(zh.paths)) test(`Chinese UI ${id}: result and guide links stay Chinese`,()=>{
  const h=harness(); assert.equal(h.el('App').hidden,false);
  assert.equal(h.el('Fallback').hidden,true); assert.equal(h.el('Start').disabled,true);
  h.choose(id); assert.equal(h.el('Next').disabled,true);
  for(const value of ['yes','no','unsure']) { h.answer(value); h.el('Next').fire('click'); }
  assert.equal(h.el('Result').hidden,false); assert.equal(h.el('Step').hidden,true);
  assert.equal(h.el('ResultHeading').textContent,zh.paths[id].label);
  assert.equal(h.el('Items').children.length,3);
  assert.equal(h.el('Priority').textContent,zh.paths[id].steps[1].next);
  assert.equal(h.document.activeElement,h.el('ResultHeading'));
  assert.ok(h.el('Items').children.every(li=>li.children.at(-1).href.startsWith('#')||li.children.at(-1).href==='/zh#tool'));
});

test('Chinese UI review edits erase downstream answers and stale results',()=>{
  const h=harness(); h.choose('purchase');
  for(let i=0;i<3;i++){h.answer('yes');h.el('Next').fire('click');}
  h.el('Review').fire('click'); assert.equal(h.el('Result').hidden,true);
  assert.equal(h.el('Items').children.length,0);
  h.el('Back').fire('click');h.answer('no');h.el('Next').fire('click');
  assert.equal(h.el('Next').disabled,true); assert.ok(h.answers.every(a=>!a.checked));
  h.answer('unsure');h.el('Next').fire('click');
  assert.match(h.el('Counts').textContent,/1 项我已确认.*1 项未确认符合.*1 项不确定/);
});

test('Chinese UI reset and persisted-page restore erase choices',()=>{
  const h=harness(); h.choose('attribution');h.answer('yes');h.el('Next').fire('click');
  h.el('Reset').fire('click');
  assert.equal(h.el('Chooser').hidden,false);assert.equal(h.el('Start').disabled,true);
  assert.ok([...h.paths,...h.answers].every(i=>!i.checked));
  h.choose('visits');h.answer('no');h.pageshow();
  assert.equal(h.el('Chooser').hidden,false);assert.equal(h.el('Items').children.length,0);
});

test('Chinese UI missing or failed dependencies leave only a visible static fallback',()=>{
  for(const options of [{noAdapter:true},{throwInit:true}]) {
    const h=harness(options);assert.equal(h.el('App').hidden,true);
    assert.equal(h.el('Fallback').hidden,false);
  }
  const h=harness({throwTransition:true});h.choose('visits');h.answer('yes');
  assert.equal(h.el('App').hidden,true);assert.equal(h.el('Fallback').hidden,false);
  assert.equal(h.el('Items').children.length,0);
});

test('Chinese renderer has no analytics, remote calls, persistence or HTML injection',()=>{
  const source=read('assets/zh-shopify-wizard.js');
  assert.doesNotMatch(source,/innerHTML|localStorage|sessionStorage|document\.cookie|fetch\(|XMLHttpRequest|sendBeacon|gtag\(|dataLayer|ToolActions/);
  const css=read('assets/zh-shopify-wizard.css');
  assert.match(css,/min-height: 44px/);assert.match(css,/\[hidden\]/);
});
