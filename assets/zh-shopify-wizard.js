(function () {
  'use strict';
  const el = suffix => document.getElementById('zhShopify' + suffix);
  const app = el('App');
  const fallback = el('Fallback');
  if (!app || !fallback) return;
  const pathInputs = [...document.querySelectorAll('input[name="zhShopifyPath"]')];
  const answerInputs = [...document.querySelectorAll('input[name="zhShopifyAnswer"]')];
  let session;

  function fail() {
    app.hidden = true;
    fallback.hidden = false;
    el('Paths').disabled = true;
    el('Answers').disabled = true;
    el('Start').disabled = true;
    el('Next').disabled = true;
    el('Items').replaceChildren();
    el('Priority').textContent = '';
    el('Counts').textContent = '';
    el('Result').hidden = true;
    session = null;
  }
  function guarded(operation) {
    return () => {
      if (!session) return;
      try { operation(); } catch (_) { fail(); }
    };
  }
  function focus(suffix) {
    const header = document.querySelector('.topbar');
    el(suffix).style.scrollMarginTop = ((header ? header.getBoundingClientRect().height : 0) + 20) + 'px';
    el(suffix).focus({ preventScroll:true });
    el(suffix).scrollIntoView({ block:'start', behavior:'instant' });
  }
  function clearChoices() {
    [...pathInputs, ...answerInputs].forEach(input => { input.checked = false; });
    el('Start').disabled = true;
  }
  function render(moveFocus = false) {
    const state = session.state();
    const result = session.result();
    el('Chooser').hidden = Boolean(state.path);
    el('Paths').disabled = Boolean(state.path);
    el('Step').hidden = !state.path || Boolean(result);
    el('Answers').disabled = !state.path || Boolean(result);
    el('Result').hidden = !result;
    el('Reset').hidden = !state.path;
    el('Items').replaceChildren();
    el('Priority').textContent = '';
    el('Counts').textContent = '';
    if (result) {
      el('ResultHeading').textContent = result.label;
      el('Counts').textContent = `${result.counts.yes} 项我已确认 · ${result.counts.no} 项未确认符合 · ${result.counts.unsure} 项不确定`;
      el('Priority').textContent = result.priority ? result.priority.next : result.followUp;
      el('Items').replaceChildren(...result.items.map(item => {
        const li = document.createElement('li');
        const heading = document.createElement('strong'); heading.textContent = item.question;
        const badge = document.createElement('span'); badge.className = 'zh-shopify-badge';
        badge.dataset.answer = item.answer; badge.textContent = item.status;
        const note = document.createElement('p');
        note.textContent = item.answer === 'yes' ? '请在自己的私密测试记录中保留观察；本页没有验证该结论。' : item.next;
        const link = document.createElement('a'); link.href = item.href; link.textContent = item.link;
        li.append(heading, badge, note, link);
        return li;
      }));
      if (moveFocus) focus('ResultHeading');
    } else if (state.path) {
      const flow = window.ZhShopifyChecks.paths[state.path];
      const step = flow.steps[state.index];
      el('Progress').textContent = flow.label;
      el('StepHeading').textContent = `第 ${state.index + 1} / ${flow.steps.length} 项检查`;
      el('Question').textContent = step.question;
      el('Help').textContent = step.help;
      el('Guide').href = step.href; el('Guide').textContent = step.link;
      answerInputs.forEach(input => { input.checked = input.value === state.answers[state.index]; });
      el('Next').disabled = !state.answers[state.index];
      el('Next').textContent = state.index === flow.steps.length - 1 ? '查看下一步' : '下一项';
      el('Back').textContent = state.index === 0 ? '重新选择问题' : '上一项';
      if (moveFocus) focus('StepHeading');
    } else {
      el('Next').disabled = true;
      if (moveFocus) focus('Title');
    }
  }

  try {
    session = window.ZhShopifyChecks?.createSession();
    if (!session) { fail(); return; }
    pathInputs.forEach(input => input.addEventListener('change', guarded(() => {
      el('Start').disabled = !pathInputs.some(radio => radio.checked);
    })));
    el('Start').addEventListener('click', guarded(() => {
      const choice = pathInputs.find(input => input.checked);
      if (choice && session.choose(choice.value)) render(true);
    }));
    answerInputs.forEach(input => input.addEventListener('change', guarded(() => {
      if (input.checked && session.answer(input.value)) render();
    })));
    el('Next').addEventListener('click', guarded(() => { if (session.next()) render(true); }));
    el('Back').addEventListener('click', guarded(() => {
      if (session.state().index === 0) { session.restart(); clearChoices(); }
      else session.back();
      render(true);
    }));
    el('Review').addEventListener('click', guarded(() => { session.back(); render(true); }));
    el('Reset').addEventListener('click', guarded(() => { session.restart(); clearChoices(); render(true); }));
    window.addEventListener('pageshow', event => {
      if (event.persisted) guarded(() => { session.restart(); clearChoices(); render(); })();
    });
    clearChoices();
    render();
    app.hidden = false;
    fallback.hidden = true;
  } catch (_) { fail(); }
})();
