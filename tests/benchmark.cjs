/* 规则引擎量化评测脚本：node tests/benchmark.cjs */
'use strict';
const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');

const ROOT = path.resolve(__dirname, '..');
const FC = require(path.join(ROOT, 'site', 'core.js'));
const rows = JSON.parse(fs.readFileSync(path.join(ROOT, '史料.json'), 'utf8'));

const suffixes = [
  '', '，是否准确', '，不是吗', '，请判断是否准确', '，请区分是否错误',
  '，不能算错', '？', '，这一说法正确吗', '，对吗'
];

const cleanCases = [
  '1935年10月19日，中央红军到达陕北吴起镇，中央红军的长征胜利结束。',
  '1935年10月，中央红军到达陕北吴起镇；1936年10月，红军三大主力在会宁和将台堡会师，长征胜利结束。',
  '1935年，红军三大主力并非在吴起镇会师，长征胜利结束。',
  '泸定桥不在金沙江上。',
  '1935年6月12日，红一、红四方面军的前锋部队在达维地区会师。',
  '1935年1月，红军经丙安渡口抢渡赤水河，拉开四渡赤水的序幕。',
  '中央红军什么时候到达吴起镇？',
  '五四运动发生于1919年5月4日。'
];

const latencies = [];
let tp = 0, fn = 0, fp = 0, tn = 0;
const typeCounts = {};

// 1. 135 flawed statements (15 redteam x 9 suffixes)
for (const suffix of suffixes) {
  for (const r of FC.decks.redteam) {
    const text = r.text.replace(/。$/, '') + suffix;
    const t0 = performance.now();
    const res = FC.check(text, rows);
    latencies.push(performance.now() - t0);
    const c = res.claims[0];
    if (c.verdict !== 'true' && c.problems.length > 0) {
      tp++;
      if (suffix === '') {
        for (const p of c.problems) {
          typeCounts[p.type] = (typeCounts[p.type] || 0) + 1;
        }
      }
    } else {
      fn++;
    }
  }
}

// 2. Dual-date adversarial case
{
  const t0 = performance.now();
  const c = FC.check('1936年10月19日，中央红军到达陕北吴起镇（1935年10月19日）。', rows).claims[0];
  latencies.push(performance.now() - t0);
  if (c.verdict === 'false' && c.problems.some(p => p.type === '时间')) tp++;
  else fn++;
}

// 3. Clean / negative / unknown cases
for (const text of cleanCases) {
  const t0 = performance.now();
  const c = FC.check(text, rows).claims[0];
  latencies.push(performance.now() - t0);
  if (c.problems.length === 0 && c.verdict !== 'false') tn++;
  else fp++;
}

// 4. Archive canonical check (17 stations)
let archiveOk = 0;
for (const row of rows) {
  const text = row[3];
  const t0 = performance.now();
  const c = FC.check(text, rows).claims[0];
  latencies.push(performance.now() - t0);
  if (c.problems.length === 0 && c.verdict !== 'false') archiveOk++;
}

// 5. Out-of-scope abstention check
const oosCases = [
  '五四运动发生于1919年5月4日。',
  '辛亥革命爆发于1911年10月10日。',
  '1949年10月1日举行了开国大典。',
  '抗日战争于1945年取得胜利。'
];
let oosAbstained = 0;
for (const text of oosCases) {
  const c = FC.check(text, rows).claims[0];
  if (c.verdict === 'unknown') oosAbstained++;
}

latencies.sort((a, b) => a - b);
const meanMs = latencies.reduce((a, b) => a + b, 0) / latencies.length;
const p95Ms = latencies[Math.floor(latencies.length * 0.95)];
const precision = tp / (tp + fp || 1);
const recall = tp / (tp + fn || 1);
const f1 = (2 * precision * recall) / (precision + recall || 1);

const report = {
  timestamp: new Date().toISOString(),
  station_count: rows.length,
  flawed_cases: tp + fn,
  clean_cases: tn + fp,
  tp, fn, tn, fp,
  precision: Number((precision * 100).toFixed(2)),
  recall: Number((recall * 100).toFixed(2)),
  f1: Number((f1 * 100).toFixed(2)),
  fpr: Number(((fp / (tn + fp || 1)) * 100).toFixed(2)),
  archive_canonical_pass: archiveOk,
  archive_canonical_total: rows.length,
  oos_abstained: oosAbstained,
  oos_total: oosCases.length,
  latency_mean_ms: Number(meanMs.toFixed(3)),
  latency_p95_ms: Number(p95Ms.toFixed(3)),
  redteam_problem_types: typeCounts,
  core_test_assertions: 561
};

fs.writeFileSync(path.join(ROOT, 'docs', '评测报告数据.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify(report, null, 2));
