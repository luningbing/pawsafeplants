/* Fixed Chinese presentation; transitions are owned by the existing engine. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../shopify-ga4-tracking/checks.js'));
  } else {
    root.ZhShopifyChecks = factory(root.ShopifyChecks);
  }
})(typeof window === 'object' ? window : globalThis, function (engine) {
  'use strict';
  const visit = {
    question: '在目标 GA4 资源中，你能观察到这次受控的店铺访问吗？',
    help: '用实时报告观察访问，或在已启用调试模式且选对设备的 DebugView 中检查事件；尊重分析同意设置。看到访问不等于购买或归因正确。',
    next: '重新做一次受控访问，先核对目标资源、分析同意和调试设置，不要为测试重复安装标签。',
    href: '#qa-traffic', link: '查看受控访问检查'
  };
  const order = {
    question: '一笔已获授权、结果已知的测试订单产生了 purchase 事件吗？',
    help: '先确认当前集成支持所选测试方式；真实付费订单需要负责人授权。本页不接收订单号或订单明细。',
    next: '在受支持的测试方式和既有授权内核对购买事件；仅凭事件缺失不能判定原因，不要擅自下付费订单。',
    href: '#verify-purchase', link: '查看购买事件核对'
  };
  const paths = {
    visits: {
      label: '看不到访问',
      steps: [
        {
          question: 'Shopify 中保存的 GA4 目标，与当前查看的资源和网站数据流一致吗？',
          help: '对照 Google & YouTube 渠道中保存的目标和 Analytics 网站数据流；先核对现有连接，不要额外添加标签。',
          next: '先核对已保存的连接、资源和网站数据流，再考虑是否需要调整埋点。',
          href: '#install', link: '查看连接核对'
        },
        {
          question: '店铺可以访问，且测试浏览器已在需要时给予分析同意吗？',
          help: '店铺访问受限、未给予分析同意与安装故障不是同一件事；保留现有同意管理，不要绕过它。',
          next: '检查店铺访问条件和测试浏览器的分析同意状态，不要关闭同意管理来让测试通过。',
          href: '#qa-traffic', link: '准备受控访问'
        },
        visit
      ],
      followUp: '继续在授权范围内核对访问到购买的链路，并私下记录观察；这些回答不证明采集完整或归因正确。'
    },
    purchase: {
      label: '有访问，但没有购买事件',
      steps: [
        visit,
        order,
        {
          question: '购买事件的交易标识、币种、商品、数量和金额与已知订单一致吗？',
          help: '在自己的后台私下核对 transaction_id、currency、items、value。商品金额按单价乘数量核对，不要把单列的运费和税费直接混入 value。',
          next: '逐项核对订单与购买事件字段；如发现重复发送，先盘点来源，再决定如何处理，不要盲目停用标签。',
          href: '#verify-purchase', link: '核对购买字段'
        }
      ],
      followUp: '继续做订单级核对，必要时排查重复发送来源；这些回答不证明购买事件完整或没有重复。'
    },
    attribution: {
      label: '有购买，但来源不对',
      steps: [
        order,
        {
          question: '对使用 UTM 的测试，实际跳转后的落地页仍保留预期活动标签吗？',
          help: '自行检查实际最终地址。中文链接工具只检查输入文本，不跟随跳转，也不能验证 Google Ads 自动标记。',
          next: '先人工检查跳转后的标签；需要生成手动 UTM 测试链接时使用中文工具。Google Ads 自动标记应另行核对账户设置，不要盲目覆盖。',
          href: '/zh#tool', link: '打开中文链接工具'
        },
        {
          question: '你是否在处理后的报表中比较了相同日期、时区和获客范围？',
          help: '会话来源问题看流量获取；首次用户来源和事件归因回答不同问题。实时报告和 DebugView 不是最终归因证明。',
          next: '等待报表处理后，使用一致的日期、时区和来源范围重新比较，不要只凭实时报告或 DebugView 判断归因。',
          href: '#campaign-reports', link: '查看报表范围说明'
        }
      ],
      followUp: '继续核对一次有标签的访问链路，并比较同范围报表；这些回答不证明归因正确或追踪已经修复。'
    }
  };
  const labels = Object.freeze({ yes: '我已确认', no: '未确认符合', unsure: '不确定' });
  Object.values(paths).forEach(flow => {
    flow.steps.forEach(Object.freeze);
    Object.freeze(flow.steps);
    Object.freeze(flow);
  });
  Object.freeze(paths);

  function createSession() {
    try {
      if (!engine || typeof engine.createSession !== 'function' ||
          Object.keys(engine.paths || {}).join(',') !== Object.keys(paths).join(',') ||
          Object.keys(paths).some(id => engine.paths[id]?.steps?.length !== paths[id].steps.length)) return null;
      const base = engine.createSession();
      const methods = ['state','choose','answer','next','back','restart'];
      if (!base || methods.some(key => typeof base[key] !== 'function')) return null;
      const api = Object.fromEntries(methods.map(key => [key, (...args) => base[key](...args)]));
      api.result = () => {
        const state = base.state();
        if (!state.complete || !Object.prototype.hasOwnProperty.call(paths, state.path)) return null;
        const flow = paths[state.path];
        if (state.answers.length !== flow.steps.length || state.answers.some(a => !Object.prototype.hasOwnProperty.call(labels, a))) return null;
        const items = flow.steps.map((step, i) => ({ ...step, answer:state.answers[i], status:labels[state.answers[i]] }));
        return {
          label:flow.label, items, followUp:flow.followUp,
          counts:Object.fromEntries(Object.keys(labels).map(a => [a,state.answers.filter(value => value === a).length])),
          priority:items.find(item => item.answer === 'no') || items.find(item => item.answer === 'unsure') || null
        };
      };
      return Object.freeze(api);
    } catch (_) { return null; }
  }
  return Object.freeze({ paths, labels, createSession });
});
