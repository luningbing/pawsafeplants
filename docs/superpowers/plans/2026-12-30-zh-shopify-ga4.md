# Chinese Shopify Guided Checks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task in this session. Steps use checkbox (`- [ ]`) syntax for tracking. No subagents, remote writes or deployment are needed.

**Goal:** 在既有中文 Shopify 指南内交付三条可回看修改的排查路径，并保留无需 JavaScript 的中文答案。

**Architecture:** 既有 `shopify-ga4-tracking/checks.js` 原样提供状态机；新增 `assets/zh-shopify-checks.js` 只将固定路径内容和结果本地化，新增 `assets/zh-shopify-wizard.js` 渲染中文交互。中文 CSS、静态说明和搜索导航单独修改，不影响英文指南、统计脚本或其他工具。

**Tech Stack:** Static HTML/CSS, browser JavaScript, Node built-in test/vm/assert modules, agent-browser 0.45.1.

---

## Evidence and boundaries

User approved `docs/superpowers/specs/2026-12-30-zh-shopify-ga4-design.md`; no further product decision is outstanding. Reuse the existing isolated worktree `whichadgotsale-seo-recovery`, branch `codex/zh-shopify-guide-20261230`; preserve untracked outputs. Baseline: 173/173 tests. Keep final changes local and provide a preview, not a PR.

Primary references: Shopify GA4 setup (`help.shopify.com/en/manual/reports-and-analytics/google-analytics/google-analytics-setup`), Google DebugView (`support.google.com/analytics/answer/7201382`), acquisition scopes (`support.google.com/analytics/answer/11080067`), and ecommerce (`developers.google.com/analytics/devguides/collection/ga4/ecommerce`). Verification correction: early web calls returned no readable evidence, so they did not establish a completed source review. Direct access to Shopify returned a connection-verification page; its current account UI is not verified. Google source readback is recorded in the final QA receipt. No account access, tag configuration changes or orders.

## Task 1: Localized state adapter

**Files:** Create `tests/zh-shopify-checks.test.js`, `assets/zh-shopify-checks.js`.

- [x] Write tests using `require('../assets/zh-shopify-checks.js')` and the existing engine. The adapter must export `{ paths, labels, createSession }`; `createSession()` exposes `{state, choose, answer, next, back, restart, result}`. Exercise each path with `['yes','no','unsure']`, require counts `{yes:1,no:1,unsure:1}`, priority `no`, and Chinese question/status/link text. Test back/edit invalidation, path/reset isolation, all-yes non-certification, unknown paths/answers, and absent/mismatched/throwing engine via a VM browser context.
- [x] Run `node --test tests/zh-shopify-checks.test.js`; expect module-not-found failure before creating the module.
- [x] Create a UMD wrapper following `assets/zh-url-qa.js`, requiring the English engine in Node and reading `window.ShopifyChecks` in browsers. Define fixed Chinese `visits`, `purchase`, `attribution` dictionaries with exactly three steps each and same ordered keys as the engine. Every step contains `question,help,next,href,link`; `href` must be a local Chinese anchor or `/zh#tool`.
- [x] Implement `createSession()` to reject unavailable or incompatible dependencies before exposing controls. Forward state transitions to the existing session. Implement `result()` by reading only `base.state()`, translating fixed step content and accepted answers, recounting statuses and choosing first `no`, then first `unsure`; never render English engine strings. Return `null` until complete.
- [x] Run the focused tests and existing `tests/shopify-checks.test.js`; expect zero failures. Commit only the two adapter files once passing.

## Task 2: Progressive-enhancement UI and static guide

**Files:** Create `assets/zh-shopify-wizard.js`, `assets/zh-shopify-wizard.css`, `tests/zh-shopify-guide.test.js`; modify `zh/shopify-ad-attribution-ga4/index.html`, `tests/zh-navigation.test.js`, `llms.txt`.

- [x] Write page contracts before markup: static sections `quick-answers,install,qa-traffic,verify-purchase,campaign-reports,sources` must exist; all local adapter step fragments must resolve. Add VM DOM integration tests for initialization, three completed paths, result invalidation, reset, dependency failure and absence of analytics/storage calls. Expect failures before page/UI creation.
- [x] Add root-relative stylesheet and deferred scripts in dependency order: English state engine, Chinese adapter, Chinese renderer. Initial HTML contains visible fallback text, hidden app and disabled path/answer fieldsets. Mark English core as the sole additional asset exception in Chinese navigation tests; allow only the four exact official reference URLs as external links, while retaining all internal-language/fragment checks.
- [x] Build chooser, single-step panel, result list, review/back/reset controls with native radios and type=button. Use `textContent` and `replaceChildren`, never interpolate external text into HTML. No copy/download controls. Render the returned Chinese steps/results, clear old DOM when not complete, restore current answer on back, reset radio restoration on startup, focus the visible heading after navigation, and reset in-memory answers on persisted-page restore.
- [x] Guard renderer initialization and every transition: if a dependency is missing or throws, hide/disable the app, show the static fallback and clear the result. On success hide fallback and enable only currently applicable controls. No ToolActions dependency, no signals, no input collection/storage/network APIs.
- [x] Add three direct answers plus connection, consent-aware controlled visit, authorized purchase payload and processed-report scope instructions to initial HTML. Correct earlier Realtime wording to avoid treating it as final attribution evidence. Link primary references with Chinese labels and `hreflang=en`; record the Shopify readback limitation. Keep existing guide content, canonical and English equivalent link.
- [x] Add Chinese-scoped responsive styles for the wizard: hidden panels use display:none, labels/buttons >=44px, min-width:0 and wrapping, focus outline and header-aware scroll margins. Do not load the broad English guide stylesheet or alter existing shared styles.
- [x] Update title/description/OG and a small matching WebPage JSON-LD block. Add an accurately scoped Chinese guide paragraph to `llms.txt` with no copy/download claims. Existing sitemap date is already `2026-12-30`; retain exactly one canonical entry and that date.
- [x] Run `node --test tests/*.test.js`, `npm run build`, `git diff --check`; expect all existing and new tests passing. Confirm `git diff --name-only` has no shared-core/statistics/English-page changes. Commit only the listed source and test files after verification. Result: 192/192; local source commit `008fc89`, adapter commit `1c6fd80`.

## Task 3: Isolated local browser QA and handoff

**Files:** Task-scoped QA script/report under `outputs/`, not part of a deploy commit.

- [x] Read agent-browser core and commands reference. Use `agent-browser session id --scope worktree --prefix zh-shopify` and explicit unique session names; preserve existing user previews. Reuse the existing 4391 server if its HEAD/path matches this worktree.
- [x] Install Google loader/collection abort routes before first navigation. Navigate `/zh/shopify-ad-attribution-ga4/`, inspect snapshot refs, complete all three paths and check Chinese results/next links. Check back/edit invalidates later answers, reset and refresh erase choices, all-yes result retains the self-reported disclaimer, and no completion events were queued.
- [x] Test both slash URL forms at 320/390/768/1440 widths. Require no horizontal overflow, controls inside viewport and >=44px, visible focused heading below header, and normal guide-to-`/zh#tool` navigation. Check keyboard navigation in the real browser.
- [x] In separate fresh sessions abort core, adapter and renderer individually before first load; require actual blocked network records, fallback still readable, no usable misleading app, then unroute/reload and confirm recovery. Also block all scripts and confirm static answers stay visible.
- [x] Read page errors and network records. Require no unexpected page errors, no Google collection or external account/destination requests, and no persisted answers. Capture structured evidence; distinguish browser automation success from actual platform tracking.
- [x] Open a blank placeholder, close task tabs, relist and verify their IDs are absent, then close only the task session. Keep the existing preview for live user review.
- [x] Use finishing-a-development-branch to verify final tests; keep the local branch/worktree per the already-approved local-preview scope. Update the design completion checkbox and this plan, save a concise QA receipt, and deliver the preview with explicit “未发布”. Result: 21 browser check groups passed; local QA receipt is `outputs/zh-shopify-ga4-qa-20261230.md`. Retain the existing worktree and preview server, with no remote operations.

## Self-review

All approved requirements map to tasks: states/privacy in Task 1, progressive enhancement/static SEO/Chinese links in Task 2, runtime/responsive/cleanup evidence in Task 3. Primary-source readback and its limitations are recorded separately from local product acceptance. No new dependency installation, parallel agents, account mutations or publication are authorized.
