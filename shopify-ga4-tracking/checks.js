/* Guided observations only: no account access, network calls, or persisted answers. */
(function (root) {
  "use strict";
  const visit = {
    question: "Can you see your controlled storefront visit in the intended GA4 property?",
    help: "Use Realtime, or DebugView with debug mode enabled and the correct device selected. Respect analytics consent.",
    next: "Repeat one controlled visit. Check the destination, consent, and debug setup before changing tags.",
    href: "#install", link: "Check the connection"
  };
  const order = {
    question: "Did a known, authorized QA order produce a purchase event?",
    help: "First confirm that your integration supports the checkout test mode used. Obtain approval before placing any paid order. Do not enter order IDs here.",
    next: "Follow the purchase check with an authorized order in a supported test mode. A missing event alone does not identify the cause.",
    href: "#verify-purchase", link: "Verify a purchase"
  };
  const paths = Object.freeze({
    visits: {
      label: "I cannot see visits",
      steps: [
        {
          question: "Does Shopify's saved GA4 destination match the property and web stream you are viewing?",
          help: "Compare the destination in Google & YouTube with the intended Analytics web stream. Do not add another tag to test this.",
          next: "Confirm the saved Google & YouTube destination and the Analytics property before adding or removing tracking.",
          href: "#install", link: "Review the setup"
        },
        {
          question: "Is the storefront accessible, with analytics consent granted in your test browser where required?",
          help: "A private storefront or a test without analytics consent is a different case from a broken installation. Keep consent controls intact.",
          next: "Check storefront access and the test browser's consent state. Do not bypass consent to make a test pass.",
          href: "#qa-traffic", link: "Prepare a controlled test"
        },
        visit
      ],
      followUp: "Repeat the storefront-to-purchase journey and keep a private QA log. This checklist does not certify collection or attribution."
    },
    purchase: {
      label: "I see visits, but no purchases",
      steps: [
        visit,
        order,
        {
          question: "Do the purchase ID, currency, items, quantities, and value match the known order?",
          help: "Inspect transaction_id, currency, items, and value privately. Compare item price × quantity; do not blindly include separate tax or shipping in value.",
          next: "Compare the purchase payload with the order. If delivery is duplicated, inventory senders before disabling anything.",
          href: "#verify-purchase", link: "Inspect purchase parameters"
        }
      ],
      followUp: "Repeat the order-level check and review duplicate senders if needed. This checklist does not certify complete or duplicate-free purchase tracking."
    },
    attribution: {
      label: "Purchases show the wrong source",
      steps: [
        order,
        {
          question: "For a UTM-tagged test, do the expected campaign labels survive the actual landing-page redirects?",
          help: "Inspect the final address yourself. The URL checker reviews pasted parameters only; it does not follow redirects or verify Google Ads auto-tagging.",
          next: "Inspect the final address after redirects, then run the static URL checker. For Google Ads auto-tagging, review the separate Ads setup too.",
          href: "../ad-url-qa-checker/", link: "Open the URL checker"
        },
        {
          question: "Have you compared the same date range, time zone, and acquisition scope in processed reports?",
          help: "For a session-source question, inspect Traffic acquisition. First-user and event-attribution views answer different questions. Realtime and DebugView are not final attribution evidence.",
          next: "Allow report processing, then compare like-for-like acquisition dimensions and dates. Do not diagnose source accuracy from DebugView alone.",
          href: "#campaign-reports", link: "Review campaign reports"
        }
      ],
      followUp: "Repeat a labeled journey and reconcile like-for-like acquisition reports. These answers do not certify that attribution is correct."
    }
  });
  const labels = Object.freeze({
    yes: "Confirmed by you", no: "Needs attention", unsure: "Not sure"
  });

  function createSession() {
    let path = null;
    let index = 0;
    let answers = [];
    let complete = false;
    let revision = 0;
    const validPath = id => Object.prototype.hasOwnProperty.call(paths, id);
    return {
      state: () => ({ path, index, answers: [...answers], complete, revision }),
      choose(id) {
        if (!validPath(id)) return false;
        path = id; index = 0; answers = []; complete = false; revision++;
        return true;
      },
      answer(value) {
        if (!path || complete || !Object.prototype.hasOwnProperty.call(labels, value)) return false;
        if (answers[index] !== value) answers = answers.slice(0, index);
        answers[index] = value;
        revision++;
        return true;
      },
      next() {
        if (!path || complete || !answers[index]) return false;
        if (index === paths[path].steps.length - 1) complete = true;
        else index++;
        revision++;
        return true;
      },
      back() {
        if (!path) return;
        if (complete) complete = false;
        else index = Math.max(0, index - 1);
        revision++;
      },
      restart() {
        path = null; index = 0; answers = []; complete = false; revision++;
      },
      result() {
        if (!path || !complete) return null;
        const flow = paths[path];
        const items = flow.steps.map((step, i) => ({ ...step, answer: answers[i], status: labels[answers[i]] }));
        return {
          label: flow.label, items, followUp: flow.followUp,
          counts: Object.fromEntries(Object.keys(labels).map(key => [key, answers.filter(answer => answer === key).length])),
          priority: items.find(item => item.answer === "no") || items.find(item => item.answer === "unsure") || null
        };
      }
    };
  }

  function summary(result) {
    if (!result) return "";
    return [
      "Shopify GA4 guided check summary",
      "User-reported observations, not a live audit. No Shopify or GA4 account was accessed.",
      `Problem: ${result.label}`,
      "",
      ...result.items.flatMap((item, i) => [
        `${i + 1}. ${item.question}`, `Status: ${item.status}`,
        `Next step: ${item.answer === "yes" ? "Keep the observation in your private QA log." : item.next}`,
        `Guide: ${new URL(item.href, "https://whichadgotsale.com/shopify-ga4-tracking/").href}`, ""
      ]),
      `First next step: ${result.priority ? result.priority.next : result.followUp}`,
      "",
      "These answers do not prove a root cause or certify that tracking is fixed.",
      "Keep test visits separate from real demand. Do not share credentials or customer/order details.",
      "This summary is generated locally; copying or downloading it does not contact the service."
    ].join("\n");
  }

  const api = Object.freeze({ paths, labels, createSession, summary });
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ShopifyChecks = api;
})(typeof window === "object" ? window : globalThis);
