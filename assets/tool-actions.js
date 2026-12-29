/* Local tool actions. Analytics is optional and never receives the output text. */
(function () {
  "use strict";

  async function copy(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const textarea = document.createElement("textarea");
    const previousFocus = document.activeElement;
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    try {
      document.body.appendChild(textarea);
      textarea.select();
      if (!document.execCommand("copy")) throw new Error("Copy was not accepted");
    } finally {
      textarea.remove();
      if (previousFocus && typeof previousFocus.focus === "function") previousFocus.focus();
    }
  }

  function download(filename, content, mimeType = "text/plain;charset=utf-8") {
    let url;
    let link;
    try {
      url = URL.createObjectURL(new Blob([content], { type: mimeType }));
      link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
    } finally {
      if (link) link.remove();
      if (url) URL.revokeObjectURL(url);
    }
  }

  function signal(action) {
    document.dispatchEvent(new CustomEvent("tool:action-success", { detail: { action } }));
  }

  function bind({ button, status, action, operation, available = () => true,
    version = () => "", success, failure = "Action failed. Please try again." }) {
    let pending = false;
    function refresh() {
      button.disabled = pending || !available();
      button.setAttribute("aria-busy", String(pending));
    }
    async function run() {
      if (pending || !available()) return;
      const startedVersion = version();
      pending = true;
      refresh();
      try {
        if (await operation() === false) return;
        // An operation that already started may succeed after an input edit.
        // Count that operation, but do not overwrite the newer input's status.
        if (success && startedVersion === version()) status.textContent = success;
        signal(action);
      } catch (error) {
        if (startedVersion === version()) status.textContent = failure;
      } finally {
        pending = false;
        refresh();
      }
    }
    button.addEventListener("click", run);
    refresh();
    return { refresh };
  }

  window.ToolActions = Object.freeze({ copy, download, signal, bind });
})();
