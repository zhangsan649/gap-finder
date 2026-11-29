/**
 * test.js — 文献缺口抽取与题目建议 MVP 的独立测试（Test 角色）
 *
 * 只读：require('./pipeline.js')，不修改实现。
 * 运行：node test.js
 * 每个用例打印「命令 / 实际输出摘要 / 结果(通过/失败)」，末尾输出汇总。
 */
'use strict';

const Pipeline = require('./pipeline.js');

let total = 0, passed = 0, failed = 0;
const failures = [];

function summarize(v) {
  let s;
  try { s = JSON.stringify(v); } catch (e) { s = String(v); }
  if (s.length > 200) s = s.slice(0, 200) + '…(截断)';
  return s;
}

function record(name, command, expected, actual, pass) {
  total++;
  if (pass) passed++;
  else { failed++; failures.push(name); }
  console.log('────────────────────────────────────────');
  console.log('用例: ' + name);
  console.log('命令: ' + command);
  console.log('期望: ' + summarize(expected));
  console.log('实际: ' + summarize(actual));
  console.log('结果: ' + (pass ? '通过(PASS)' : '失败(FAIL)'));
}

function assertEq(name, command, expected, actual) {
  record(name, command, expected, actual, JSON.stringify(expected) === JSON.stringify(actual));
}

function assertTrue(name, command, actual, cond) {
  record(name, command, '条件为真', actual, !!cond);
}

/* ============================================================
 * 1) splitSentences
 * ============================================================ */
(function () {
  const cmd = "Pipeline.splitSentences('第一句。第二句！第三句？')";
  const r1 = Pipeline.splitSentences('第一句。第二句！第三句？');
  assertEq('splitSentences-中文句末标点', cmd, ['第一句', '第二句', '第三句'], r1);

  const cmd2 = "Pipeline.splitSentences('First sentence. Second! Third?')";
  const r2 = Pipeline.splitSentences('First sentence. Second! Third?');
  assertEq('splitSentences-英文句末标点', cmd2, ['First sentence', 'Second', 'Third'], r2);

  const cmd3 = "Pipeline.splitSentences('甲；乙\\n丙')";
  const r3 = Pipeline.splitSentences('甲；乙\n丙');
  assertEq('splitSentences-分号与换行', cmd3, ['甲', '乙', '丙'], r3);

  const cmd4 = "Pipeline.splitSentences('   ')";
  const r4 = Pipeline.splitSentences('   ');
  assertEq('splitSentences-空输入', cmd4, [], r4);
})();

/* ============================================================
 * 2) extractEvidence
 * ============================================================ */
(function () {
  const papers = [{ title: '《测试论文》', text: '这是第一句。该方法有局限性，仅在小数据集上验证。' }];
  const cmd = "Pipeline.extractEvidence([{title:'《测试论文》', text:'这是第一句。该方法有局限性，仅在小数据集上验证。'}])";
  const r = Pipeline.extractEvidence(papers);

  const shapeOk = Array.isArray(r) && r.length === 1 &&
    typeof r[0].paperTitle === 'string' &&
    typeof r[0].sentence === 'string' &&
    typeof r[0].index === 'number';
  assertTrue('extractEvidence-抽出局限句且含paperTitle/sentence/index', cmd, r, shapeOk);

  const paperTitleOk = r[0] && r[0].paperTitle === '《测试论文》';
  assertTrue('extractEvidence-paperTitle正确', cmd, r[0] && r[0].paperTitle, paperTitleOk);

  const indexOk = r[0] && r[0].index === 1 && r[0].sentence.indexOf('局限') !== -1;
  assertTrue('extractEvidence-index与命中词正确', cmd, { index: r[0] && r[0].index, sentence: r[0] && r[0].sentence }, indexOk);

  // 假设/未验证 也能被抽出
  const papers2 = [{ title: 'P2', text: '我们假设信道稳定。该方法未验证其有效性。' }];
  const cmd2 = "Pipeline.extractEvidence([{title:'P2', text:'我们假设信道稳定。该方法未验证其有效性。'}])";
  const r2 = Pipeline.extractEvidence(papers2);
  assertTrue('extractEvidence-抽出假设/未验证句', cmd2, r2, Array.isArray(r2) && r2.length === 2);
})();

/* ============================================================
 * 3) classifyGap
 * ============================================================ */
(function () {
  const c1 = "Pipeline.classifyGap('通信链路受限且存在时延和丢包，性能会显著下降')";
  assertEq('classifyGap-通信受限归情境/条件缺口', c1, '情境/条件缺口',
    Pipeline.classifyGap('通信链路受限且存在时延和丢包，性能会显著下降'));

  const c2 = "Pipeline.classifyGap('不同研究的结论完全相反，存在明显冲突')";
  assertEq('classifyGap-结论相反归矛盾缺口', c2, '矛盾缺口',
    Pipeline.classifyGap('不同研究的结论完全相反，存在明显冲突'));

  const c3 = "Pipeline.classifyGap('现有研究缺数据，结论缺乏实证支撑')";
  assertEq('classifyGap-缺数据归证据缺口', c3, '证据缺口',
    Pipeline.classifyGap('现有研究缺数据，结论缺乏实证支撑'));

  // 边界探针：验收标准原文「通信受限/未验证」——若句子同时含「未验证」，
  // 观察其是否仍归情境/条件缺口（证据缺口关键词「未验证」优先级更高）。
  const c4 = "Pipeline.classifyGap('该方法在通信受限场景下未验证')";
  const r4 = Pipeline.classifyGap('该方法在通信受限场景下未验证');
  record('classifyGap-通信受限+未验证(边界探针)', c4, '情境/条件缺口', r4, r4 === '情境/条件缺口');
})();

/* ============================================================
 * 4) suggestTopics
 * ============================================================ */
(function () {
  const gap = { category: '情境/条件缺口', sentence: '通信链路受限且存在时延和丢包，性能会显著下降', paperTitle: '《P》' };
  const cmd = "Pipeline.suggestTopics({category:'情境/条件缺口', sentence:'通信链路受限且存在时延和丢包，性能会显著下降', paperTitle:'《P》'})";
  const topics = Pipeline.suggestTopics(gap);

  const countOk = Array.isArray(topics) && topics.length >= 1 && topics.length <= 3;
  assertTrue('suggestTopics-返回1~3个选题', cmd, topics.length, countOk);

  const fieldsOk = topics.every(function (t) {
    return typeof t.title === 'string' && t.title.length > 0 &&
      Array.isArray(t.pros) && t.pros.length > 0 &&
      Array.isArray(t.cons) && t.cons.length > 0 &&
      t.scores && typeof t.scores['创新'] === 'number' && t.scores['创新'] >= 0 && t.scores['创新'] <= 10 &&
      t.scores && typeof t.scores['可行'] === 'number' && t.scores['可行'] >= 0 && t.scores['可行'] <= 10 &&
      t.scores && typeof t.scores['难度'] === 'number' && t.scores['难度'] >= 0 && t.scores['难度'] <= 10 &&
      typeof t.advice === 'string' && t.advice.length > 0 &&
      t.evidence && t.evidence.paperTitle === '《P》' && t.evidence.sentence === gap.sentence;
  });
  assertTrue('suggestTopics-字段完整(title/pros/cons/scores/advice/evidence)', cmd, topics, fieldsOk);

  // 证据缺口也应有完整字段
  const gap2 = { category: '证据缺口', sentence: '该结论缺数据支撑', paperTitle: '《P2》' };
  const topics2 = Pipeline.suggestTopics(gap2);
  assertTrue('suggestTopics-证据缺口选题字段完整', "Pipeline.suggestTopics({category:'证据缺口', sentence:'该结论缺数据支撑'})",
    topics2, topics2.length >= 1 && topics2.every(function (t) {
      return t.evidence && t.evidence.sentence === '该结论缺数据支撑';
    }));
})();

/* ============================================================
 * 5) runPipeline（端到端 + 带证据回查）
 * ============================================================ */
(function () {
  const papers = [
    { title: '论文A', text: '我们提出一种新算法。该方法仅在仿真环境验证，缺乏真实数据支持。' },
    { title: '论文B', text: '本文研究低时延通信调度。现有方案假设通信链路理想无丢包，未考虑干扰场景。' }
  ];
  const cmd = "Pipeline.runPipeline([论文A(仅在仿真环境验证…), 论文B(通信链路理想无丢包…)])";
  const r = Pipeline.runPipeline(papers);

  assertTrue('runPipeline-gaps非空', cmd, r.gaps.length, Array.isArray(r.gaps) && r.gaps.length > 0);
  assertTrue('runPipeline-topics非空', cmd, r.topics.length, Array.isArray(r.topics) && r.topics.length > 0);

  // 每个 topic 的 evidence.sentence 都能在输入文本里原样找到（防编造）
  const allFindable = r.topics.every(function (t) {
    const s = t.evidence && t.evidence.sentence;
    return papers.some(function (p) { return p.text.indexOf(s) !== -1; });
  });
  assertTrue('runPipeline-每个topic的evidence.sentence都在输入中可回查', cmd,
    { 抽查: r.topics.slice(0, 3).map(function (t) { return t.evidence.sentence; }) }, allFindable);

  // 每个 topic 都带 paperTitle 与 sentence
  const evidenceOk = r.topics.every(function (t) {
    return t.evidence && typeof t.evidence.paperTitle === 'string' && typeof t.evidence.sentence === 'string';
  });
  assertTrue('runPipeline-每个topic.evidence含paperTitle与sentence', cmd, true, evidenceOk);

  // 每个 gap 都带 category/sentence/paperTitle/index
  const gapShapeOk = r.gaps.every(function (g) {
    return typeof g.category === 'string' && typeof g.sentence === 'string' &&
      typeof g.paperTitle === 'string' && typeof g.index === 'number';
  });
  assertTrue('runPipeline-每个gap含category/sentence/paperTitle/index', cmd,
    r.gaps.map(function (g) { return { category: g.category, index: g.index }; }), gapShapeOk);
})();

/* ============================================================
 * 6) convergeGaps 收敛 + 英文关键词（v0.3 新增）
 * ============================================================ */
(function () {
  // 收敛：30 条证据应收敛到 ≤10 条缺口
  var many = [];
  for (var i = 0; i < 30; i++) {
    many.push({ category: '证据缺口', sentence: '第' + i + '条证据句，仅在小数据上验证。', paperTitle: 'P', index: i });
  }
  var conv = Pipeline.convergeGaps(many, 10);
  assertTrue('convergeGaps-30条收敛到不超过10条', "Pipeline.convergeGaps(30条, 10)", conv.length, conv.length <= 10 && conv.length > 0);

  // 英文局限句能被抽取（limited / future work）
  var en = [{ title: 'EN', text: 'This paper studies deep networks. The current analysis is limited to image classification, and future work should test other domains.' }];
  var enEv = Pipeline.extractEvidence(en);
  assertTrue('extractEvidence-英文局限句(limited/future work)', "Pipeline.extractEvidence([EN])", enEv, Array.isArray(enEv) && enEv.length > 0);

  // 纯英文文本端到端非空
  var enR = Pipeline.runPipeline(en);
  assertTrue('runPipeline-纯英文文本非空', "Pipeline.runPipeline([EN])", enR.gaps.length, enR.gaps.length > 0);
})();

/* ============================================================
 * 汇总
 * ============================================================ */
console.log('');
console.log('========================================');
console.log('汇总: 共 ' + total + ' 条用例，通过 ' + passed + '，失败 ' + failed);
if (failed > 0) {
  console.log('失败用例: ' + failures.join('、'));
  process.exitCode = 1;
} else {
  console.log('全部通过。');
}
