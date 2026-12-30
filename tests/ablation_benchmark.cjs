/* 真实消融实验与批量吞吐评测：node tests/ablation_benchmark.cjs */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { performance } = require('perf_hooks');

const ROOT = path.resolve(__dirname, '..');
const coreSrc = fs.readFileSync(path.join(ROOT, 'site', 'core.js'), 'utf8');
const rows = JSON.parse(fs.readFileSync(path.join(ROOT, '史料.json'), 'utf8'));

// Load full engine
const FC_FULL = require(path.join(ROOT, 'site', 'core.js'));

// Build ablated engine where stripMetaQuery becomes a no-op (simulating pre-fix behavior)
const ablatedSrc = coreSrc.replace(
  /function stripMetaQuery\(text\)\s*\{/,
  'function stripMetaQuery(text) { return String(text || "").trim(); } function _unused_orig_strip(text) {'
);
const sandbox = { module: { exports: {} }, exports: {}, globalThis: {} };
vm.createContext(sandbox);
vm.runInContext(ablatedSrc, sandbox);
const FC_NO_STRIP = sandbox.module.exports;

const suffixes = [
  '', '，是否准确', '，不是吗', '，请判断是否准确', '，请区分是否错误',
  '，不能算错', '？', '，这一说法正确吗', '，对吗'
];

function evalRedteam(FC) {
  let caught = 0, total = 0;
  const bySuffix = {};
  for (const suffix of suffixes) {
    let sc = 0, st = 0;
    for (const r of FC.decks.redteam) {
      const text = r.text.replace(/。$/, '') + suffix;
      const c = FC.check(text, rows).claims[0];
      total++; st++;
      if (c.verdict !== 'true' && c.problems.length > 0) { caught++; sc++; }
    }
    bySuffix[suffix || '(无后缀)'] = { caught: sc, total: st, rate: Number(((sc / st) * 100).toFixed(1)) };
  }
  return { caught, total, rate: Number(((caught / total) * 100).toFixed(2)), bySuffix };
}

// Measure full vs ablated
const fullRes = evalRedteam(FC_FULL);
const ablatedRes = evalRedteam(FC_NO_STRIP);

// Measure batch throughput (100 mixed sentences in a single draft)
const mixedUnit = [
  '1934年10月10日，中央红军离开瑞金。',
  '1935年，红军三大主力在吴起镇会师，长征胜利结束。',
  '1935年5月下旬，红军渡过大渡河、飞夺泸定桥。',
  '1936年10月，红军三大主力在会宁和将台堡会师。',
  '五四运动发生于1919年5月4日。'
];
const batch100 = [];
for (let i = 0; i < 20; i++) batch100.push(...mixedUnit);
const batchText = batch100.join('\n');

const t0 = performance.now();
const batchOut = FC_FULL.check(batchText, rows);
const batchMs = performance.now() - t0;

const result = {
  timestamp: new Date().toISOString(),
  station_count: rows.length,
  full_with_stripMetaQuery: fullRes,
  ablated_without_stripMetaQuery: ablatedRes,
  recall_gain_pp: Number((fullRes.rate - ablatedRes.rate).toFixed(2)),
  batch_100_sentences: {
    sentence_count: batchOut.claims.length,
    total_ms: Number(batchMs.toFixed(3)),
    per_sentence_ms: Number((batchMs / batchOut.claims.length).toFixed(4)),
    throughput_per_sec: Math.round((batchOut.claims.length / batchMs) * 1000)
  }
};

fs.writeFileSync(path.join(ROOT, 'docs', '消融实验数据.json'), JSON.stringify(result, null, 2), 'utf8');
console.log(JSON.stringify(result, null, 2));
