(function () {
  "use strict";
  const api = window.ShopifyChecks;
  const actions = window.ToolActions;
  if (!api || !actions) return; // The written guide remains available without JS.
  const session = api.createSession();
  const el = id => document.getElementById(id);
  const chooser = el("shopifyChooser");
  const stepPanel = el("shopifyStep");
  const resultPanel = el("shopifyResult");
  const status = el("shopifyCheckStatus");
  const start = el("startShopifyChecks");
  const next = el("nextShopifyCheck");
  const reset = el("resetShopifyChecks");
  const pathInputs = [...document.querySelectorAll('input[name="shopifyPath"]')];
  const answerInputs = [...document.querySelectorAll('input[name="shopifyAnswer"]')];
  const exports = [
    actions.bind({
      button: el("copyShopifyChecks"), status, action: "copyShopifyChecks",
      available: () => Boolean(session.result()), version: () => session.state().revision,
      operation: () => actions.copy(api.summary(session.result())),
      success: "Summary copied. Nothing has been sent to the service.",
      failure: "Copy failed. Try again or download the summary."
    }),
    actions.bind({
      button: el("downloadShopifyChecks"), status, action: "downloadShopifyChecks",
      available: () => Boolean(session.result()), version: () => session.state().revision,
      operation: () => actions.download("shopify-ga4-guided-checks.txt", api.summary(session.result())),
      success: "Download started. Check your browser downloads. Nothing has been sent to the service.",
      failure: "Download failed. Try again or copy the summary."
    })
  ];

  function focusHeading(id) {
    const heading = el(id);
    heading.focus({ preventScroll: true });
    // Match the guide's responsive scroll margin so the sticky header cannot
    // hide the question/result when the previous button was near the page end.
    heading.scrollIntoView({ block: "start", behavior: "instant" });
  }

  function renderResult(result) {
    el("shopifyResultHeading").textContent = result.label;
    el("shopifyCounts").textContent = `${result.counts.yes} confirmed by you · ${result.counts.no} need attention · ${result.counts.unsure} not sure`;
    el("shopifyPriority").textContent = result.priority ? result.priority.next : result.followUp;
    const items = result.items.map(item => {
      const li = document.createElement("li");
      const heading = document.createElement("strong");
      heading.textContent = item.question;
      const badge = document.createElement("span");
      badge.className = "wizard-badge";
      badge.dataset.answer = item.answer;
      badge.textContent = item.status;
      const label = document.createElement("div");
      label.appendChild(badge);
      const note = document.createElement("p");
      note.textContent = item.answer === "yes" ? "Keep the observation in your private QA log." : item.next;
      const link = document.createElement("a");
      link.href = item.href;
      link.textContent = item.link;
      li.append(heading, label, note, link);
      return li;
    });
    el("shopifyReview").replaceChildren(...items);
  }

  function render(focus = false) {
    const state = session.state();
    const result = session.result();
    chooser.hidden = Boolean(state.path);
    stepPanel.hidden = !state.path || Boolean(result);
    resultPanel.hidden = !result;
    reset.hidden = !state.path;
    status.textContent = "";
    if (result) {
      renderResult(result);
      if (focus) focusHeading("shopifyResultHeading");
    } else if (state.path) {
      const flow = api.paths[state.path];
      const step = flow.steps[state.index];
      el("shopifyProgress").textContent = `${flow.label} · Check ${state.index + 1} of ${flow.steps.length}`;
      el("shopifyStepHeading").textContent = `Check ${state.index + 1} of ${flow.steps.length}`;
      el("shopifyQuestion").textContent = step.question;
      el("shopifyStepHelp").textContent = step.help;
      el("shopifyStepGuide").href = step.href;
      el("shopifyStepGuide").textContent = step.link;
      answerInputs.forEach(input => { input.checked = input.value === state.answers[state.index]; });
      next.disabled = !state.answers[state.index];
      next.textContent = state.index === flow.steps.length - 1 ? "See my next steps" : "Next check";
      el("backShopifyCheck").textContent = state.index === 0 ? "Choose a problem" : "Back";
      if (focus) focusHeading("shopifyStepHeading");
    } else if (focus) {
      focusHeading("shopifyChecksTitle");
    }
    exports.forEach(action => action.refresh());
  }

  pathInputs.forEach(input => input.addEventListener("change", () => { start.disabled = !pathInputs.some(radio => radio.checked); }));
  start.addEventListener("click", () => {
    const selected = pathInputs.find(input => input.checked);
    if (selected && session.choose(selected.value)) render(true);
  });
  answerInputs.forEach(input => input.addEventListener("change", () => {
    if (input.checked && session.answer(input.value)) render();
  }));
  next.addEventListener("click", () => {
    if (!session.next()) return;
    render(true);
    if (session.result()) actions.signal("completeShopifyChecks");
  });
  el("backShopifyCheck").addEventListener("click", () => {
    if (session.state().index === 0) session.restart();
    else session.back();
    render(true);
  });
  el("reviewShopifyChecks").addEventListener("click", () => { session.back(); render(true); });
  reset.addEventListener("click", () => {
    session.restart();
    pathInputs.forEach(input => { input.checked = false; });
    start.disabled = true;
    render(true);
  });
  // Avoid browser form restoration presenting stale choices as saved answers.
  pathInputs.forEach(input => { input.checked = false; });
  start.disabled = true;
  el("shopifyWizardApp").hidden = false;
  render();
})();
