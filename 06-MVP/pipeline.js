/**
 * pipeline.js — 文献缺口抽取与带证据题目建议 MVP
 * 版本：v0.3
 *
 * UMD 写法：浏览器里挂 window.Pipeline，Node 里 module.exports，
 * 这样测试可以用 require 直接跑。
 *
 * 完整链路：
 *   输入文献(papers) → 抽取证据(extractEvidence) → 找到缺口(classifyGap)
 *   → 给出带证据的题目建议(suggestTopics) → runPipeline 串联。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Pipeline = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ============================================================
   * 关键词表
   * ============================================================ */

  // 七类研究缺口的关键词表（顺序即判定优先级，先命中先归类）
  var GAP_CATEGORIES = [
    {
      name: '证据缺口',
      keywords: ['仿真', '未实测', '缺数据', '缺乏', '未验证', '仅', 'benchmark', 'lack of data', 'only']
    },
    {
      name: '方法缺口',
      keywords: ['方法', '算法', '未考虑', '不适用', '仅适用', '局限性', 'assum', 'not applicable', 'assume']
    },
    {
      name: '理论/概念缺口',
      keywords: ['概念', '定义', '界定', '框架', '理论', 'taxonomy', 'definition']
    },
    {
      name: '情境/条件缺口',
      keywords: ['通信', '环境', '场景', '条件', '时延', '丢包', '干扰', '受限', 'delay', 'constrained', 'constraint']
    },
    {
      name: '时间缺口',
      keywords: ['截至', '过时', '综述', '未纳入', '尚未', '近年', 'review', 'outdated']
    },
    {
      name: '矛盾缺口',
      keywords: ['矛盾', '相反', '冲突', '不一致', '争议', 'contradict', 'conflict', 'opposite']
    },
    {
      name: '对象缺口',
      keywords: ['人群', '群体', '对象', '未覆盖', 'population', 'cohort']
    }
  ];

  // 核心局限词（证据句的「局限/不足/未解决/假设/仅」类关键词）
  var CORE_EVIDENCE_KEYWORDS = [
    // 中文核心局限词
    '局限', '局限性', '不足', '未解决', '尚未解决', '假设', '仅', '缺乏', '未验证', '未考虑',
    '未来', '进一步', '后续', '下一步', '有待', '尚未', '亟需', '仍需', '缺陷', '挑战', '难点', '瓶颈',
    // 英文核心局限 / 未来工作词
    'limitation', 'future work', 'future research', 'not yet', 'remains', 'open problem', 'open question',
    'insufficient', 'rarely', 'few studies', 'little is known', 'lack', 'challenge', 'unclear', 'unknown',
    'further', 'further research', 'further investigation', 'to the best of our knowledge', 'limited'
  ];

  // 证据句关键词 = 核心局限词 ∪ 七类缺口全部关键词。
  // 这样凡能被归入七类任一类的句子都会先被抽成证据，
  // 保证「找缺口」的七个类别在真实文本里都能真正触达，而不是只命中核心词。
  var EVIDENCE_KEYWORDS = (function () {
    var set = {};
    CORE_EVIDENCE_KEYWORDS.forEach(function (k) { set[k] = true; });
    GAP_CATEGORIES.forEach(function (cat) {
      cat.keywords.forEach(function (k) { set[k] = true; });
    });
    return Object.keys(set);
  })();

  // 各缺口类别的默认评分与题目模板（每类 2 个候选选题，落在 1–3 个之间）
  var CATEGORY_PROFILES = {
    '证据缺口': {
      scores: { '创新': 6, '可行': 4, '难度': 6 },
      titles: ['针对「{snip}」的实证验证研究', '「{snip}」的数据补全与评测研究'],
      pros: [
        ['选题直接锚定原文证据，问题具体可查', '便于设计对照实验验证已有结论'],
        ['聚焦数据缺失环节，边界清晰', '可与已有仿真/理论结果形成闭环']
      ],
      cons: [
        ['依赖真实数据可得性，收集成本高', '验证失败风险较大'],
        ['需自建评测集，工作量偏大', '数据源不可得则难以推进']
      ],
      advices: [
        '围绕证据句所指缺口设计可复现的实证方案，优先补足真实数据并给出可量化指标。',
        '先确认数据可得性，再定指标与基准，避免“先有结论再找数据”。'
      ]
    },
    '方法缺口': {
      scores: { '创新': 6, '可行': 5, '难度': 6 },
      titles: ['面向「{snip}」的方法改进研究', '突破「{snip}」局限性的新方法设计'],
      pros: [
        ['在现有方法上增量改进，风险可控', '问题边界由原文限定，易收敛'],
        ['针对明确局限做替换，创新点清晰', '可复用已有数据集对比验证']
      ],
      cons: [
        ['改进幅度可能有限，创新性一般', '需深入理解原方法细节'],
        ['新方法需自证有效性，论证成本高', '可能与已有工作重复']
      ],
      advices: [
        '先复现原文方法并定位局限，再做针对性替换，用对照实验证明改进有效。',
        '明确“原方法为何不行”，新方法的每一处改动都要对应一个被解决的局限。'
      ]
    },
    '理论/概念缺口': {
      scores: { '创新': 7, '可行': 5, '难度': 5 },
      titles: ['「{snip}」的概念界定与理论框架研究', '面向「{snip}」的分类体系构建'],
      pros: [
        ['概念梳理是基础性工作，引用潜力大', '可从多学科文献交叉印证'],
        ['分类体系便于后续实证，延展性好', '门槛相对友好，适合起步']
      ],
      cons: [
        ['难以量化评价，易被批“空泛”', '需大量文献综述支撑'],
        ['分类标准难以穷尽，易有争议', '与既有分类可能重复']
      ],
      advices: [
        '先把证据句中模糊概念拆解为可操作定义，再给出判别标准与边界案例。',
        '用“定义—维度—示例”三层结构呈现框架，并明确与已有框架的差异。'
      ]
    },
    '情境/条件缺口': {
      scores: { '创新': 5, '可行': 4, '难度': 7 },
      titles: ['「{snip}」在受限条件下的适用性研究', '面向「{snip}」复杂情境的鲁棒性验证'],
      pros: [
        ['贴近真实工程约束，实用价值高', '受限条件易于构造实验场景'],
        ['鲁棒性验证是热点，成果易被引用', '可迁移到多个应用场景']
      ],
      cons: [
        ['受限条件难复现，实验成本高', '结论可能只适用于特定场景'],
        ['对软硬件环境要求高', '需处理大量干扰变量']
      ],
      advices: [
        '明确要研究的具体条件边界（如时延、丢包范围），并给每个条件设多档位测试。',
        '先做单因素实验再逐步叠加，避免一次性引入过多变量导致归因困难。'
      ]
    },
    '时间缺口': {
      scores: { '创新': 4, '可行': 7, '难度': 4 },
      titles: ['「{snip}」的最新进展梳理与更新综述', '「{snip}」近年的演进与趋势研究'],
      pros: [
        ['资料相对充足，可行性强', '综述型选题工作量可控'],
        ['时效性强，容易发现新空白', '适合快速成文']
      ],
      cons: [
        ['创新性有限，易与已有综述重复', '需大量文献筛选与去重'],
        ['趋势判断主观，结论易被挑战', '依赖数据库覆盖度']
      ],
      advices: [
        '把证据句中“截至/尚未”的时间点作为综述起止界，重点覆盖近年新增文献。',
        '用文献计量或逐年统计支撑“过时”判断，而非仅凭印象。'
      ]
    },
    '矛盾缺口': {
      scores: { '创新': 8, '可行': 4, '难度': 7 },
      titles: ['「{snip}」矛盾结论的再检验与调和研究', '解释「{snip}」研究不一致来源的机制研究'],
      pros: [
        ['直面争议点，创新性与话题性强', '调和矛盾常产生高影响力结论'],
        ['可设计直接检验双方结论的实验', '有明确的对话对象']
      ],
      cons: [
        ['需要同时吃透对立双方工作', '实验设计要求高，易翻车'],
        ['矛盾来源可能难以归因', '结论可能仍留争议']
      ],
      advices: [
        '先把矛盾双方的前提、方法与数据逐项对齐，定位分歧真正来源，再设计仲裁实验。',
        '不要把“矛盾”简单归为“一方错了”，要给出可证伪的解释机制。'
      ]
    },
    '对象缺口': {
      scores: { '创新': 6, '可行': 5, '难度': 5 },
      titles: ['「{snip}」在不同人群/群体上的适用性研究', '扩展「{snip}」到未覆盖对象的研究'],
      pros: [
        ['对象边界明确，可操作性强', '扩展对象是常见且稳健的选题'],
        ['便于取样与对照组设计', '可复用已有方法快速展开']
      ],
      cons: [
        ['若差异不显著，结论平淡', '特定群体取样可能受限'],
        ['扩展逻辑需论证，易被批“换对象”', '需处理群体异质性']
      ],
      advices: [
        '明确“未覆盖对象”是谁、为何重要，并说明其与已研究对象的本质差异。',
        '用分组对照呈现对象间差异，避免只做描述性统计。'
      ]
    }
  };

  /* ============================================================
   * 纯函数实现
   * ============================================================ */

  // 转义正则特殊字符（用于把英文关键词转成安全的正则）
  function escapeRegExp(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // 判断关键词是否命中句子：英文词用词边界前缀匹配（assum 可匹配 assumption），中文用子串匹配
  function keywordMatch(sentence, keyword) {
    if (/^[A-Za-z][A-Za-z0-9 \-]*$/.test(keyword)) {
      return new RegExp('\\b' + escapeRegExp(keyword), 'i').test(sentence);
    }
    return sentence.indexOf(keyword) !== -1;
  }

  // 截取证据句前 n 个字符作为标题里的「话题片段」
  function shortSnippet(sentence, n) {
    n = n || 18;
    var s = String(sentence || '').replace(/[。．.!?！？;；\s]+$/g, '').trim();
    if (s.length > n) return s.slice(0, n) + '…';
    return s;
  }

  /**
   * splitSentences(text)
   * 把正文按句号/分号/换行/中英文句末标点分句，返回去空白的句子数组。
   */
  function splitSentences(text) {
    if (!text) return [];
    return String(text)
      .split(/[。．\.!?！？;；\n\r]+/)
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return s.length > 0; });
  }

  /**
   * extractEvidence(papers)
   * 对每篇文献分句，命中证据关键词的句子判为证据，
   * 返回 [{ paperTitle, sentence, index }]（index 为该句在正文中的序号）。
   */
  function extractEvidence(papers) {
    var out = [];
    if (!Array.isArray(papers)) return out;
    papers.forEach(function (paper) {
      var title = paper && paper.title ? paper.title : '(未命名文献)';
      var text = paper && paper.text ? paper.text : '';
      var sentences = splitSentences(text);
      sentences.forEach(function (sentence, index) {
        var hit = EVIDENCE_KEYWORDS.some(function (kw) {
          return keywordMatch(sentence, kw);
        });
        if (hit) {
          out.push({ paperTitle: title, sentence: sentence, index: index });
        }
      });
    });
    return out;
  }

  // 取出「证据缺口」与「情境/条件缺口」的关键词表，用于处理「证据词 + 情境/条件词」
  // 同时出现时的优先级冲突：此时语义更强的「情境/条件缺口」应优先于「证据缺口」，
  // 避免「通信受限 + 未验证」这类复合句被证据词抢先归类。
  function keywordsOf(categoryName) {
    for (var i = 0; i < GAP_CATEGORIES.length; i++) {
      if (GAP_CATEGORIES[i].name === categoryName) return GAP_CATEGORIES[i].keywords;
    }
    return [];
  }
  var EVIDENCE_GAP_KEYWORDS = keywordsOf('证据缺口');
  var SITUATIONAL_KEYWORDS = keywordsOf('情境/条件缺口');

  /**
   * classifyGap(sentence)
   * 按七类关键词把证据句归类，命中即返回类别名；都不命中归「证据缺口」。
   *
   * 优先级规则：句子同时命中「证据缺口」关键词（未验证/仅/缺乏/仿真/缺数据等）
   * 与「情境/条件缺口」关键词（通信/环境/场景/条件/时延/丢包/受限/干扰等）时，
   * 优先归「情境/条件缺口」。
   */
  function classifyGap(sentence) {
    if (!sentence) return '证据缺口';
    var hasEvidence = EVIDENCE_GAP_KEYWORDS.some(function (kw) { return keywordMatch(sentence, kw); });
    var hasSituational = SITUATIONAL_KEYWORDS.some(function (kw) { return keywordMatch(sentence, kw); });
    if (hasEvidence && hasSituational) return '情境/条件缺口';
    for (var i = 0; i < GAP_CATEGORIES.length; i++) {
      var cat = GAP_CATEGORIES[i];
      for (var j = 0; j < cat.keywords.length; j++) {
        if (keywordMatch(sentence, cat.keywords[j])) {
          return cat.name;
        }
      }
    }
    return '证据缺口';
  }

  /**
   * suggestTopics(gap)
   * 每个缺口生成 2 个候选选题（1–3 范围内），
   * 每个选题含 title/pros/cons/scores/advice/evidence。
   * title、优缺点、advice 用模板围绕证据句生成；评分按缺口类别给默认值。
   */
  function suggestTopics(gap) {
    var category = gap && gap.category ? gap.category : '证据缺口';
    var sentence = gap && gap.sentence
      ? gap.sentence
      : (gap && gap.evidenceSentence ? gap.evidenceSentence : '');
    var paperTitle = gap && gap.paperTitle ? gap.paperTitle : '(未命名文献)';
    var profile = CATEGORY_PROFILES[category] || CATEGORY_PROFILES['证据缺口'];
    var snip = shortSnippet(sentence, 18);

    var topics = [];
    for (var i = 0; i < profile.titles.length; i++) {
      topics.push({
        title: profile.titles[i].replace('{snip}', snip),
        pros: profile.pros[i].slice(),
        cons: profile.cons[i].slice(),
        scores: profile.scores,
        advice: profile.advices[i],
        // 证据：原证据句与出处 —— 满足「带证据的题目建议」
        evidence: { paperTitle: paperTitle, sentence: sentence }
      });
    }
    return topics;
  }

  /**
   * convergeGaps(gaps, limit)
   * 把大量证据句收敛成少量代表性缺口（默认 ≤10 条）：
   * 按类别分组(固定顺序) → 组内去重(相同/互为子串) → 先每类取 1 条保证类别覆盖，再轮流补齐到 limit。
   */
  function convergeGaps(gaps, limit) {
    limit = limit || 10;
    if (!Array.isArray(gaps) || gaps.length === 0) return [];
    var order = GAP_CATEGORIES.map(function (c) { return c.name; });
    var groups = {};
    order.forEach(function (name) { groups[name] = []; });
    gaps.forEach(function (g) {
      var cat = g.category || '证据缺口';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(g);
    });
    function dedup(arr) {
      var kept = [];
      arr.forEach(function (g) {
        var dup = kept.some(function (k) {
          if (g.sentence === k.sentence) return true;
          if (g.sentence.indexOf(k.sentence) !== -1 || k.sentence.indexOf(g.sentence) !== -1) return true;
          return false;
        });
        if (!dup) kept.push(g);
      });
      return kept;
    }
    order.forEach(function (name) { groups[name] = dedup(groups[name]); });

    var result = [];
    for (var i = 0; i < order.length && result.length < limit; i++) {
      if (groups[order[i]].length > 0) result.push(groups[order[i]][0]);
    }
    for (var round = 1; result.length < limit; round++) {
      var added = false;
      for (var j = 0; j < order.length && result.length < limit; j++) {
        var arr = groups[order[j]];
        if (arr.length > round) { result.push(arr[round]); added = true; }
      }
      if (!added) break;
    }
    return result;
  }

  /**
   * runPipeline(papers)
   * 串联抽取→归类→收敛(≤10条)→每个缺口给出 1 个带证据的题目建议。
   */
  function runPipeline(papers) {
    var evidence = extractEvidence(papers);
    var allGaps = evidence.map(function (e) {
      return {
        category: classifyGap(e.sentence),
        sentence: e.sentence,
        paperTitle: e.paperTitle,
        evidenceSentence: e.sentence,
        index: e.index
      };
    });
    var gaps = convergeGaps(allGaps, 10);
    var topics = [];
    gaps.forEach(function (g) {
      var t = suggestTopics(g)[0];
      if (t) topics.push(t);
    });
    return { gaps: gaps, topics: topics, totalEvidence: allGaps.length };
  }

  // 暴露函数；额外暴露关键词表供 index.html 做命中关键词高亮
  return {
    splitSentences: splitSentences,
    extractEvidence: extractEvidence,
    classifyGap: classifyGap,
    suggestTopics: suggestTopics,
    convergeGaps: convergeGaps,
    runPipeline: runPipeline,
    GAP_CATEGORIES: GAP_CATEGORIES,
    EVIDENCE_KEYWORDS: EVIDENCE_KEYWORDS
  };
}));
