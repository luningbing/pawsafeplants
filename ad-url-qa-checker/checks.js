/* Static observations only. No destination requests, input repair, or input values in results. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.UrlQa = api;
})(typeof window === "object" ? window : globalThis, function () {
  "use strict";

  const levels = Object.freeze({
    must_fix: "Must fix",
    review: "Needs review",
    advice: "Optional advice",
    none: "No issues detected"
  });
  const fields = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "utm_id", "utm_source_platform"];
  const core = fields.slice(0, 3);
  const clickIds = new Set(["gclid", "dclid", "gbraid", "wbraid"]);
  const publicIds = new Set(["variant", "variant_id", "product_id", "productid", "sku", "sku_id", "fbclid", "ttclid", "msclkid"]);
  const personalKeys = /^(?:e?mail(?:address)?|phone(?:number)?|tel(?:ephone)?|mobile(?:number)?|(?:first|last|full)?name|address(?:line[12]?)?|street|order(?:id|number|notes?)?|customer(?:id|name|email|phone)?|birthday|birthdate|dob|zipcode|postal(?:code)?|(?:billing|shipping)(?:name|email|phone|address|postcode)|password|passwd|access(?:token|key)|auth(?:token)?|session(?:id|token))$/i;
  const email = /[^\s/@?&=]+@[^\s/@?&=]+\.[^\s/@?&=]+/;
  const macro = /\{\{[^{}]+\}\}|\{[_a-z][^{}]*\}|\[[a-z][^\]]*\]/i;

  function decode(value) {
    let text = value;
    for (let count = 0; count < 2; count++) {
      try {
        const next = decodeURIComponent(text);
        if (next === text) break;
        text = next;
      } catch (_) { break; }
    }
    return text;
  }

  function looksLikePhone(value) {
    const text = value.trim();
    const digits = text.replace(/\D/g, "");
    return /^\+?\d[\d\s().-]+\d$/.test(text) &&
      digits.length >= 10 && digits.length <= 15 && /[+\s().-]/.test(text);
  }

  function invalid(note) {
    return {
      valid: false, level: "must_fix", title: "Enter a valid web URL", note,
      findings: [], parameters: []
    };
  }

  function checkUrl(input) {
    const raw = String(input ?? "").trim();
    if (!raw) return invalid("Paste a full public landing page URL.");
    if (raw.length > 16000) return invalid("Use a URL of 16,000 characters or fewer.");
    const hasScheme = /^https?:\/\//i.test(raw);
    // A dotted hostname or localhost followed by a numeric port is not a URI scheme.
    const isHostPort = /^(?:localhost|[a-z0-9-]+(?:\.[a-z0-9-]+)+):\d+(?:[/?#]|$)/i.test(raw);
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !hasScheme && !isHostPort) {
      return invalid("Only HTTP and HTTPS landing page URLs are supported.");
    }
    let url;
    try {
      url = new URL(hasScheme ? raw : `https://${raw.replace(/^\/\//, "")}`);
      if (!url.hostname || !["https:", "http:"].includes(url.protocol)) throw new Error();
    } catch (_) {
      return invalid("Paste a valid HTTP or HTTPS landing page URL.");
    }

    const findings = [];
    const add = (code, level, message, action, field) => {
      if (!findings.some(item => item.code === code && item.field === field)) {
        findings.push({ code, level, message, action, ...(field ? { field } : {}) });
      }
    };
    const groups = new Map();
    const personalFields = new Set();
    let personal = false;
    let ambiguousId = false;
    let otherDuplicates = false;
    let otherMacro = false;
    for (const [key, value] of url.searchParams) {
      const lower = key.toLowerCase();
      if (!groups.has(lower)) groups.set(lower, []);
      groups.get(lower).push({ key, value });
      const decodedKey = decode(key);
      const decodedValue = decode(value);
      if (personalKeys.test(decodedKey.replace(/[^a-z0-9]/gi, "")) ||
          email.test(decodedKey) || email.test(decodedValue) ||
          looksLikePhone(decodedValue)) {
        personal = true;
        personalFields.add(lower);
      }
      if (!fields.includes(lower) && !clickIds.has(lower) && !publicIds.has(lower) &&
          /^\d{10,15}$/.test(decodedValue.trim())) ambiguousId = true;
      if (!fields.includes(lower) && macro.test(decodedValue)) otherMacro = true;
    }
    const decodedLocation = decode(url.pathname + url.hash);
    if (email.test(decodedLocation) ||
        decodedLocation.split(/[/?#=&]/).some(looksLikePhone)) personal = true;

    if (!hasScheme) add("assumed_https", "review",
      "HTTPS was assumed because no scheme was supplied.",
      "Confirm the destination supports HTTPS; the pasted input has not been rewritten.");
    if (url.protocol !== "https:") add("insecure_url", "must_fix",
      "The supplied web URL uses HTTP rather than HTTPS.",
      "Confirm an HTTPS destination and update the original ad link yourself.");
    if (url.username || url.password) add("url_credentials", "must_fix",
      "The URL includes credentials.",
      "Remove credentials before using or sharing a campaign link.");
    if (personal) add("possible_personal_data", "must_fix",
      "Possible personal data or a private field was detected.",
      "Remove personal/private fields from the original link before a test click. Detection is heuristic, not proof of complete privacy.");
    if (ambiguousId) add("unclassified_identifier", "review",
      "An unclassified parameter contains a long numeric value.",
      "Confirm it is a public product identifier, not a phone number or customer identifier.");
    try { decodeURIComponent(url.search + url.hash); }
    catch (_) {
      add("malformed_encoding", "review",
        "A query or fragment has malformed percent encoding.",
        "Check the original encoding. Do not repeatedly decode or rewrite the destination automatically.");
    }
    if (/(?:^|[?&#])utm_[a-z_]+=/i.test(url.hash.slice(1))) {
      add("fragment_utm", "must_fix",
        "UTM-like fields were found after the # fragment marker.",
        "Place campaign parameters in the query before #, and preserve the destination's intended fragment.");
    }

    const autoTagged = [...clickIds].some(key =>
      (groups.get(key) || []).some(item => item.key === key && item.value.trim()));
    const manualTagged = [...groups.keys()].some(key => key.startsWith("utm_"));
    if (autoTagged) {
      add("auto_tagging", "review",
        "A Google click identifier is present; account setup is not checked.",
        "Review auto-tagging and the linked account/integration in GA4. Do not add or remove UTMs or click identifiers blindly.");
      if (manualTagged && core.some(key => !(groups.get(key) || []).some(item => item.key === key && item.value.trim()))) {
        add("partial_manual_auto", "review",
          "The click identifier is accompanied by incomplete manual campaign tags.",
          "Review the intended manual fallback with the account owner. Partial UTMs can leave reporting fields unset when the click identifier cannot be used.");
      }
    }

    for (const [key, entries] of groups) {
      if (!key.startsWith("utm_")) {
        if (entries.length > 1) otherDuplicates = true;
        continue;
      }
      // Only standard, fixed field labels may appear in a result or copied report.
      const field = fields.includes(key) ? key : undefined;
      if (entries.length > 1) add("duplicate_utm", "must_fix",
        field ? `Duplicate parameter: ${field} has more than one value.` : "Duplicate parameter: a UTM field appears more than once.",
        "Choose exactly one intended value with the campaign owner; do not automatically keep the first or last.", field);
      if (entries.some(item => item.key !== key)) add("utm_key_case", "must_fix",
        field ? `Use the standard lowercase key ${field}.` : "A UTM parameter key has nonstandard capitalization.",
        "Use the documented lowercase UTM key; review existing values without changing their meaning.", field);
    }
    if (otherDuplicates) add("duplicate_other", "review",
      "Duplicate parameter keys outside the UTM fields were found.",
      "Confirm repeated filters are intentional. They may be legitimate; do not remove them automatically.");
    if (otherMacro) add("unexpanded_macro", "review",
      "A query parameter contains a possible unexpanded platform macro.",
      "Verify the exact token in the ad platform and test its expanded destination; this checker cannot expand it.");

    const parameters = [];
    for (const field of fields) {
      const entries = groups.get(field) || [];
      const values = entries.filter(item => item.key === field).map(item => item.value);
      let observation = "Not supplied";
      let suggestion = "Optional: use only when needed for this campaign.";
      if (entries.length > 1) {
        observation = "Multiple entries; values omitted";
        suggestion = "Keep exactly one intended value. Resolve conflicts with the campaign owner.";
      } else if (entries.length && !values.length) {
        observation = "Nonstandard key capitalization";
        suggestion = `Use ${field} as the key; do not automatically rewrite its value.`;
      } else if (values.length && !values[0].trim()) {
        observation = "Empty or whitespace-only value";
        suggestion = "Enter the intended non-empty campaign label.";
      } else if (values.length) {
        observation = "One non-empty value";
        suggestion = "Keep the intended label; its value is omitted from the report.";
      }
      if (core.includes(field) && !values.some(value => value.trim()) && !autoTagged) {
        add(`missing_${field}`, "must_fix", `Missing ${field} or its value is blank.`,
          `Set a non-empty ${field} for a manually tagged campaign.`, field);
        if (!entries.length) suggestion = `Add ${field} for a manually tagged campaign.`;
      } else if (core.includes(field) && !values.some(value => value.trim()) && autoTagged) {
        suggestion = "Review auto-tagging/integration first; do not add a manual fallback blindly.";
      }
      if (field === "utm_content" && !values.some(value => value.trim())) {
        add("optional_content", "advice", "An optional creative label is not supplied.",
          "Add utm_content only if creative-level comparison is useful.", field);
      }
      if (values.some(value => macro.test(decode(value)))) {
        add("unexpanded_macro", "review", `${field} contains a possible unexpanded platform macro.`,
          "Test token expansion in the ad platform; a pasted template does not prove expansion has failed.", field);
        if (entries.length === 1) suggestion = "Test the expanded destination in the ad platform.";
      } else if (values.some(value => /[A-Z]/.test(value))) {
        add("utm_naming", "review", `${field} contains uppercase characters.`,
          "UTM values are case-sensitive. Confirm the naming convention; do not change historical campaign names automatically.", field);
        if (entries.length === 1) suggestion = "Confirm case-sensitive naming before changing the label.";
      }
      if (personalFields.has(field)) {
        observation = entries.length > 1
          ? "Multiple entries; possible personal data; values omitted"
          : "Possible personal data; values omitted";
        suggestion = entries.length > 1
          ? "Remove personal data, then choose exactly one intended non-personal value."
          : "Remove personal data; use a non-personal campaign label instead.";
      }
      parameters.push({ field, observation, suggestion });
    }
    const priority = ["must_fix", "review", "advice"];
    findings.sort((a, b) => priority.indexOf(a.level) - priority.indexOf(b.level));
    const level = priority.find(value => findings.some(item => item.level === value)) || "none";
    const title = {
      must_fix: "Fix the flagged issues before a test click",
      review: "Review the flagged items before testing",
      advice: "Optional improvements; verification still needed",
      none: "No issues detected by these static checks"
    }[level];
    return {
      valid: true, level, title,
      note: "This does not verify destination access, redirects, consent, GA4 collection, or purchase attribution. No issue detected is not proof of correct tracking.",
      findings, parameters
    };
  }

  function buildSummary(result) {
    if (!result?.valid) return "";
    const lines = [
      "Ad URL QA Summary", "",
      `Status: ${levels[result.level]}`,
      result.title, result.note, "",
      "Privacy: all pasted URL values, destination details, fragments, and nonstandard parameter names are omitted.",
      "The original input is unchanged; this checker does not rewrite or repair it.", ""
    ];
    for (const level of ["must_fix", "review", "advice"]) {
      const group = result.findings.filter(item => item.level === level);
      if (!group.length) continue;
      lines.push(`${levels[level]}:`);
      for (const item of group) lines.push(`- ${item.message}`, `  Next edit: ${item.action}`);
      lines.push("");
    }
    lines.push("Parameter observations (values omitted):");
    for (const row of result.parameters) lines.push(`- ${row.field}: ${row.observation}. ${row.suggestion}`);
    lines.push("", "Manual follow-up:",
      "- After resolving required edits and reviews, check the intended destination and redirect behavior yourself.",
      "- Verify the visit and campaign fields in the appropriate GA4 report; verify purchase collection separately.",
      "- Personal-data detection is heuristic. Review the whole original URL privately before using or sharing it.");
    return lines.join("\n");
  }

  return Object.freeze({ checkUrl, buildSummary });
});
