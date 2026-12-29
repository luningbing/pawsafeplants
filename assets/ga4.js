window.dataLayer = window.dataLayer || [];

function gtag() {
  dataLayer.push(arguments);
}

gtag("js", new Date());
gtag("config", "G-NWHFZH1Z7E");

const gaScript = document.createElement("script");
gaScript.async = true;
gaScript.src = "https://www.googletagmanager.com/gtag/js?id=G-NWHFZH1Z7E";
document.head.appendChild(gaScript);

function getFieldValue(id) {
  const field = document.getElementById(id);
  return field && "value" in field ? field.value : undefined;
}

function getSectionLabel(element) {
  const section = element.closest("section");
  return section ? section.getAttribute("aria-label") || section.id || "page" : "page";
}

function getLinkPath(link) {
  if (!link || !link.href) return undefined;
  if (link.href.startsWith("mailto:")) return "mailto";

  try {
    const url = new URL(link.href);
    return url.origin === window.location.origin ? url.pathname : url.hostname;
  } catch (error) {
    return undefined;
  }
}

function builderContext(extra = {}) {
  return {
    page_path: window.location.pathname,
    page_title: document.title,
    channel: getFieldValue("channel"),
    store_platform: getFieldValue("platform"),
    setup_mode: getFieldValue("setupMode"),
    ga4_status: getFieldValue("ga4Status"),
    transport_type: "beacon",
    ...extra
  };
}

function sendTrackingEvent(eventName, params = {}) {
  if (typeof gtag !== "function") return;
  gtag("event", eventName, builderContext(params));
}

function isProfitPlannerPage() {
  return window.location.pathname.includes("/tiktok-shop-profit-planner");
}

function sendProfitPlannerEvent(eventName, params = {}) {
  sendTrackingEvent(eventName, {
    event_location: "tiktok_shop_profit_planner",
    ...params
  });
}

// These homepage actions report only after the page confirms the operation.
// Keep the established event names, but distinguish a download request from a saved file.
const builderActionEvents = new Map([
  ["copyUrl", "campaign_url_copied"],
  ["copySetupBrief", "ad_setup_brief_copied"],
  ["copyReadinessPlan", "launch_readiness_plan_copied"],
  ["downloadQaReport", "tracking_qa_report_downloaded"],
  ["downloadCsv", "campaign_csv_downloaded"],
  ["downloadChecklist", "ga4_checklist_downloaded"]
]);

document.addEventListener("builder:action-success", event => {
  const action = event.detail?.action;
  const eventName = builderActionEvents.get(action);
  if (!eventName) return;
  sendTrackingEvent(eventName, {
    event_location: "builder",
    action_result: action.startsWith("copy") ? "copy_succeeded" : "download_requested"
  });
});

// A static allowlist: never forward tool text, URLs, brief fields, or answers.
const toolActionEvents = new Map([
  ["generateBulkUrls", ["bulk_urls_generated", "bulk_builder", "generated"]],
  ["copyBulkCsv", ["bulk_csv_copied", "bulk_builder", "copy_succeeded"]],
  ["downloadBulkCsv", ["bulk_csv_downloaded", "bulk_builder", "download_requested"]],
  ["runUrlQa", ["ad_url_qa_checked", "url_qa_checker", "checked"]],
  ["copyQaSummary", ["ad_url_qa_summary_copied", "url_qa_checker", "copy_succeeded"]],
  ["generateServiceBrief", ["manual_setup_brief_generated", "manual_setup_service", "generated"]],
  ["copyServiceBrief", ["manual_setup_brief_copied", "manual_setup_service", "copy_succeeded"]],
  ["downloadServiceBrief", ["manual_setup_brief_downloaded", "manual_setup_service", "download_requested"]],
  ["completeShopifyChecks", ["shopify_ga4_checklist_completed", "shopify_troubleshooter", "self_report_completed"]],
  ["copyShopifyChecks", ["shopify_ga4_summary_copied", "shopify_troubleshooter", "copy_succeeded"]],
  ["downloadShopifyChecks", ["shopify_ga4_summary_downloaded", "shopify_troubleshooter", "download_requested"]]
]);

document.addEventListener("tool:action-success", event => {
  const entry = toolActionEvents.get(event.detail?.action);
  if (!entry) return;
  const [name, location, result] = entry;
  sendTrackingEvent(name, { event_location: location, action_result: result });
});

document.addEventListener("click", event => {
  const target = event.target.closest("a, button, label");
  if (!target) return;

  if (isProfitPlannerPage()) {
    const plannerEvents = {
      loadSample: "profit_planner_sample_loaded",
      loadAnomaly: "profit_planner_anomaly_loaded",
      downloadTemplate: "profit_planner_template_downloaded",
      downloadReport: "profit_planner_report_downloaded",
      ordersFile: "profit_planner_orders_import_started",
      financeFile: "profit_planner_finance_import_started",
      csvFile: "profit_planner_normalized_import_started"
    };
    const plannerTargetId = target.id || target.getAttribute("for");
    if (plannerEvents[plannerTargetId]) {
      sendProfitPlannerEvent(plannerEvents[plannerTargetId]);
      return;
    }
    if (target.dataset.feedbackType) {
      sendProfitPlannerEvent("profit_planner_feedback_clicked", {
        feedback_type: target.dataset.feedbackType
      });
      return;
    }
    if (target.matches("a[href*='tiktok-utm-builder'], a[href*='tiktok-ad-url-tracking-ga4'], a[href*='ga4-realtime-checklist'], a[href*='manual-url-setup-service']")) {
      sendProfitPlannerEvent("profit_planner_related_link_clicked", {
        link_path: getLinkPath(target)
      });
      return;
    }
  }

  if (target.id === "loadSampleHero" || target.id === "loadSampleBuilder") {
    sendTrackingEvent("sample_builder_loaded", {
      event_location: getSectionLabel(target)
    });
    return;
  }

  if (target.id === "loadZhSample") {
    sendTrackingEvent("zh_sample_builder_loaded", {
      event_location: getSectionLabel(target)
    });
    return;
  }

  if (target.id === "copyZhUrl") {
    sendTrackingEvent("zh_campaign_url_copied", { event_location: "zh_builder" });
    return;
  }

  if (target.id === "copyZhChecklist") {
    sendTrackingEvent("zh_ga4_checklist_copied", { event_location: "zh_builder" });
    return;
  }

  if (target.id === "copyTemplate") {
    sendTrackingEvent("manual_intake_copied", { event_location: "manual_setup_service" });
    return;
  }

  if (target.id === "downloadTemplate") {
    sendTrackingEvent("manual_intake_downloaded", { event_location: "manual_setup_service" });
    return;
  }

  if (target.id === "emailServiceBrief") {
    sendTrackingEvent("manual_setup_brief_email_clicked", { event_location: "manual_setup_service" });
    sendTrackingEvent("manual_setup_email_clicked", {
      event_location: "manual_setup_service",
      link_path: "mailto"
    });
    return;
  }

  if (target.matches("a[href^='mailto:']")) {
    sendTrackingEvent("manual_setup_email_clicked", {
      event_location: getSectionLabel(target),
      link_path: "mailto"
    });
    return;
  }

  if (target.id === "resultManualSetupCta") {
    sendTrackingEvent("result_manual_setup_cta_clicked", {
      event_location: "generated_output",
      link_path: getLinkPath(target)
    });
    sendTrackingEvent("manual_setup_cta_clicked", {
      event_location: "generated_output",
      link_path: getLinkPath(target)
    });
    return;
  }

  if (target.matches("a[href*='manual-url-setup-service']")) {
    sendTrackingEvent("manual_setup_cta_clicked", {
      event_location: getSectionLabel(target),
      link_path: getLinkPath(target)
    });
    return;
  }

  if (target.matches("a[href*='sample-tracking-qa-report']")) {
    sendTrackingEvent("sample_report_cta_clicked", {
      event_location: getSectionLabel(target),
      link_path: getLinkPath(target)
    });
    return;
  }

  if (target.matches("a[href*='bulk-utm-builder']")) {
    sendTrackingEvent("bulk_builder_cta_clicked", {
      event_location: getSectionLabel(target),
      link_path: getLinkPath(target)
    });
    return;
  }

  if (target.matches("a[href*='ad-url-qa-checker']")) {
    sendTrackingEvent("ad_url_qa_checker_cta_clicked", {
      event_location: getSectionLabel(target),
      link_path: getLinkPath(target)
    });
    return;
  }

  if (target.matches("a[href$='#builder'], a[href='../#builder'], a[href='/#builder'], a[href$='#tool'], a[href='../#tool'], a[href='/#tool']")) {
    sendTrackingEvent("builder_cta_clicked", {
      event_location: getSectionLabel(target),
      link_path: getLinkPath(target)
    });
  }
});
