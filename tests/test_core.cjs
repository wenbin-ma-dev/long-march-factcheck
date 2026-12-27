/* 核查台规则引擎回归测试：node tests/test_core.cjs */
'use strict';
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const FC = require(path.join(ROOT, 'site', 'core.js'));
const rows = JSON.parse(fs.readFileSync(path.join(ROOT, '史料.json'), 'utf8'));

const suffixes = [
  '', '，是否准确', '，不是吗', '，请判断是否准确', '，请区分是否错误',
  '，不能算错', '？', '，这一说法正确吗', '，对吗'
];
let checks = 0;
function check(cond, msg) { checks++; assert.ok(cond, msg); }

// 1. 15 条红队错稿 × 9 种求证后缀，全部必须检出（不得被元询问短路）
for (const suffix of suffixes) {
  for (const r of FC.decks.redteam) {
    const text = r.text.replace(/。$/, '') + suffix;
    const c = FC.check(text, rows).claims[0];
    check(c.verdict !== 'true', `${r.id} ${suffix} 应检出，实际 ${c.verdict}: ${text}`);
    check(c.problems.length > 0, `${r.id} ${suffix} 应有问题标注`);
    check(c.index === 0, `${r.id} 应保留原始句索引`);
    check(c.text === FC.split(text)[0], `${r.id} 应保留原文展示`);
  }
}

// 2. 正确表述、否定断言、纯问句、未收录内容不得误报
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
for (const text of cleanCases) {
  const c = FC.check(text, rows).claims[0];
  check(c.problems.length === 0, `不应误报：${text} => ${JSON.stringify(c.problems)}`);
  check(c.verdict !== 'false', `不应判错：${text} => ${c.verdict}`);
}

// 3. 双日期错稿不得整体跳过时间校验
const dual = FC.check('1936年10月19日，中央红军到达陕北吴起镇（1935年10月19日）。', rows).claims[0];
check(dual.verdict === 'false' && dual.problems.some(p => p.type === '时间'), '双日期错稿应检出时间问题');

// 4. 示例集：正确写法与未收录留白
const samples = FC.decks.samples;
check(FC.check(samples[1].text, rows).claims[0].problems.length === 0, '严谨稿应无误报');
check(FC.check(samples[5].text, rows).claims[0].verdict === 'unknown', '未收录内容应留白');

// 5. 单文件产物与源码一致
const built = fs.readFileSync(path.join(ROOT, '核查台.html'), 'utf8');
check(built.includes('stripMetaQuery'), '核查台.html 需重新构建以包含修复后的引擎');
check(built.includes('含AI生成内容'), '核查台.html 应含 AI 内容标识');

console.log(`PASS tests/test_core.cjs: ${checks} assertions`);
