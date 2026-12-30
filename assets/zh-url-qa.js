/* Chinese presentation only. All URL rules live in the shared static checker. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("../ad-url-qa-checker/checks.js"));
  } else {
    root.ZhUrlQa = factory(root.UrlQa);
  }
})(typeof window === "object" ? window : globalThis, function (engine) {
  "use strict";

  const fields = new Set(["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "utm_id", "utm_source_platform"]);
  const levels = ["must_fix", "review", "advice"];
  const messages = Object.freeze({
    assumed_https: ["原链接未写明协议，检查时按 HTTPS 理解。", "请确认目标网站支持 HTTPS。"],
    insecure_url: ["链接使用 HTTP，而不是 HTTPS。", "确认目标网页支持 HTTPS，再修改落地页 URL。"],
    url_credentials: ["链接中包含用户名或密码。", "移除登录凭据后再复制或测试链接。"],
    possible_personal_data: ["检测到疑似个人信息或私密字段。", "移除邮箱、手机号、客户信息等内容后再测试；规则不能识别所有敏感信息。"],
    unclassified_identifier: ["非标准参数中存在较长的数字。", "确认它是公开的商品标识，而不是手机号或客户标识。"],
    malformed_encoding: ["查询参数或片段的百分号编码可能不完整。", "核对原链接的编码；不要反复解码或自动改写目标地址。"],
    fragment_utm: ["# 后的片段中包含 UTM 参数。", "把活动参数放在 # 前的查询部分，并保留页面原本需要的片段。"],
    auto_tagging: ["链接带有 Google 点击标识，需要核对自动标记设置。", "在广告账户和 GA4 中确认关联配置，不要盲目增删 UTM 或点击标识。"],
    partial_manual_auto: ["Google 点击标识旁的手动 UTM 不完整。", "与账户负责人确认是否需要手动备用标签，不要直接覆盖自动标记配置。"],
    duplicate_utm: ["同一 UTM 参数出现了多次。", "确认本次广告应使用哪个标签，避免保留互相冲突的值。"],
    utm_key_case: ["UTM 参数名包含非标准大小写。", "使用标准小写参数名，并确认原有标签的含义。"],
    duplicate_other: ["UTM 以外的参数名重复出现。", "确认这是有意重复的筛选条件，不要自动删除合法参数。"],
    unexpanded_macro: ["参数中存在可能尚未展开的广告平台宏参。", "在对应广告平台确认写法并测试实际落地链接；这里不会展开宏参。"],
    optional_content: ["没有填写素材标签。", "需要比较不同素材时再填写 utm_content；它不是必填项。"],
    utm_naming: ["活动标签的值包含大写字母。", "核对大小写命名约定，不要擅自修改历史活动名称。"],
    missing_utm_source: ["缺少非空的来源标签。", "为手动标记的广告设置 utm_source。"],
    missing_utm_medium: ["缺少非空的媒介标签。", "为手动标记的广告设置 utm_medium。"],
    missing_utm_campaign: ["缺少非空的活动标签。", "为手动标记的广告设置 utm_campaign。"]
  });

  function translateFinding(item) {
    const known = Object.prototype.hasOwnProperty.call(messages, item.code);
    const text = known ? messages[item.code] : [
      "有一项检查结果需要人工复核。", "请检查完整原链接，不要仅凭本页提示确认可以投放。"
    ];
    const field = fields.has(item.field) ? item.field : "";
    return {
      code: known ? item.code : "unrecognized_rule",
      level: levels.includes(item.level) ? item.level : "review",
      field,
      message: `${text[0]}${field ? `（${field}）` : ""}`,
      action: text[1]
    };
  }

  function blank(state, title) {
    return { state, title, groups: { must_fix: [], review: [], advice: [], original: [] } };
  }

  function review(originalInput, generatedUrl) {
    if (!engine || typeof engine.checkUrl !== "function") {
      return blank("unavailable", "暂时无法检查：检查工具未加载，请刷新后重试。");
    }
    try {
      const original = engine.checkUrl(originalInput);
      if (!original.valid || !generatedUrl) {
        return blank("invalid", "请输入有效的 HTTP/HTTPS URL（不超过 16,000 字符）后再检查。");
      }
      const generated = engine.checkUrl(generatedUrl);
      if (!generated.valid) {
        return blank("invalid", "生成结果不是有效的 HTTP/HTTPS URL，或超过 16,000 字符，请检查输入。");
      }
      const result = blank("none", "未发现规则覆盖的问题，仍需验证 GA4。");
      for (const item of generated.findings) {
        const translated = translateFinding(item);
        result.groups[translated.level].push(translated);
      }
      // Missing incoming labels are expected: the builder supplies them. Other
      // findings that disappear during generation remain visible as input notes.
      result.groups.original = original.findings.filter(item =>
        !item.code.startsWith("missing_utm_") && item.code !== "optional_content" &&
        !generated.findings.some(current => current.code === item.code && current.field === item.field)
      ).map(translateFinding);
      result.state = levels.find(level => result.groups[level].length) || "none";
      if (result.state !== "must_fix" && result.groups.original.length) result.state = "review";
      result.title = {
        must_fix: "生成链接有必改项，请先处理再测试。",
        review: "存在待复核项，请确认后再测试。",
        advice: "只有可选建议，仍需验证 GA4。",
        none: "未发现规则覆盖的问题，仍需验证 GA4。"
      }[result.state];
      return result;
    } catch (_) {
      return blank("unavailable", "暂时无法检查：请刷新后重试，不要将此状态视为检查通过。");
    }
  }

  return Object.freeze({ review, translateFinding });
});
