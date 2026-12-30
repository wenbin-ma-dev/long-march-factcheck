/* 独立盲测集（40 条从未出现在 redteam/samples 中的边界用例）：node tests/blind_test.cjs */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const FC = require(path.join(ROOT, 'site', 'core.js'));
const rows = JSON.parse(fs.readFileSync(path.join(ROOT, '史料.json'), 'utf8'));

const cases = [
  // A. 10 条「未知事实 / 夹带私货」陷阱：提及站名但事实未收录，必须判 unknown，绝不判 true！
  { g: 'unknown_trap', text: '1935年，红军在遵义开办了第一所航空学校。', expect: 'unknown' },
  { g: 'unknown_trap', text: '红军在吴起镇缴获了十架飞机。', expect: 'unknown' },
  { g: 'unknown_trap', text: '1935年，遵义天气晴朗适合吃火锅。', expect: 'unknown' },
  { g: 'unknown_trap', text: '瑞金附近在1934年修建了高铁站。', expect: 'unknown' },
  { g: 'unknown_trap', text: '战士们在泸定桥上用手机拍摄视频。', expect: 'unknown' },
  { g: 'unknown_trap', text: '夹金山脚下曾举办过国际足球比赛。', expect: 'unknown' },
  { g: 'unknown_trap', text: '红军在哈达铺开设了电脑培训班。', expect: 'unknown' },
  { g: 'unknown_trap', text: '沙窝附近有座著名的现代电影院。', expect: 'unknown' },
  { g: 'unknown_trap', text: '俄界在历史上以生产高端显卡闻名。', expect: 'unknown' },
  { g: 'unknown_trap', text: '两河口一带冬天常有大型演唱会。', expect: 'unknown' },

  // B. 8 条中文数字日期用例
  { g: 'zh_date', text: '一九三五年十月十九日，中央红军到达陕北吴起镇。', expect: 'true' },
  { g: 'zh_date', text: '一九三六年十月，中央红军到达陕北吴起镇。', expect: 'false' },
  { g: 'zh_date', text: '一九三五年一月十五日至十七日，中共中央政治局在遵义召开扩大会议。', expect: 'true' },
  { g: 'zh_date', text: '一九三六年一月，中共中央政治局在遵义召开扩大会议。', expect: 'false' },
  { g: 'zh_date', text: '一九三四年十月十日，中央红军离开瑞金。', expect: 'true' },
  { g: 'zh_date', text: '一九三五年十月，红军三大主力在会宁会师。', expect: 'false' },
  { g: 'zh_date', text: '一九三五年五月，红军飞夺泸定桥。', expect: 'true' },
  { g: 'zh_date', text: '一九三六年十月，红军三大主力在吴起镇会师。', expect: 'false' },

  // C. 8 条双向否定句用例（正确否定 + 错误否定真史实）
  { g: 'negation', text: '1935年，红军三大主力并非在吴起镇会师。', expect: 'true' },
  { g: 'negation', text: '泸定桥不在金沙江上。', expect: 'true' },
  { g: 'negation', text: '所有红军并没有在1934年10月10日同时从瑞金出发。', expect: 'true' },
  { g: 'negation', text: '中央红军并未在1935年到达吴起镇。', expect: 'false' },
  { g: 'negation', text: '遵义会议不是在遵义召开的。', expect: 'false' },
  { g: 'negation', text: '红军没有飞夺泸定桥。', expect: 'false' },
  { g: 'negation', text: '三大主力并未在会宁和将台堡会师。', expect: 'false' },
  { g: 'negation', text: '中央红军并非1936年在吴起镇会师。', expect: 'true' },

  // D. 6 条多事件复合长句（验证自动拆分）
  { g: 'multi_event', text: '1934年10月10日，中央红军离开瑞金，随后1935年1月遵义召开扩大会议。', expectSplit: 2, expectVerdict: 'true' },
  { g: 'multi_event', text: '1935年10月中央红军到达吴起镇，随后1936年10月红军三大主力在吴起镇会师。', expectSplit: 2, expectVerdict: 'false' },
  { g: 'multi_event', text: '1935年5月红军飞夺泸定桥，接着1935年6月红一方面军翻越夹金山。', expectSplit: 2, expectVerdict: 'true' },
  { g: 'multi_event', text: '1935年9月突破腊子口，此后到达哈达铺。', expectSplit: 2, expectVerdict: 'true' },
  { g: 'multi_event', text: '1935年1月在遵义召开会议，与此同时1935年2月红军重返遵义。', expectSplit: 2, expectVerdict: 'true' },
  { g: 'multi_event', text: '1935年6月12日达维会师，随后1935年6月26日在两河口召开会议。', expectSplit: 2, expectVerdict: 'true' },

  // E. 8 条新增地点错配用例
  { g: 'location', text: '1935年1月，遵义会议在瑞金召开。', expect: 'false' },
  { g: 'location', text: '1935年6月，两河口会议在遵义召开。', expect: 'false' },
  { g: 'location', text: '1935年9月，红军突破贵州的腊子口。', expect: 'false' },
  { g: 'location', text: '1935年10月，中央红军到达甘肃吴起镇。', expect: 'false' },
  { g: 'location', text: '1935年5月，红军在赤水河上飞夺泸定桥。', expect: 'false' },
  { g: 'location', text: '1935年1月，遵义会议在会宁召开。', expect: 'false' },
  { g: 'location', text: '1935年6月，两河口会议在吴起镇召开。', expect: 'false' },
  { g: 'location', text: '1935年5月，红军在长江飞夺泸定桥。', expect: 'false' },
  // F. 10 条「真站名+真动词+未经证明的历史细节」高难度陷阱（无现代违和词，必须判 unknown！）
  { g: 'unverified_detail', text: '1935年，中央红军到达吴起镇后举行了隆重阅兵式。', expect: 'unknown' },
  { g: 'unverified_detail', text: '1935年，中共中央在遵义召开了讨论土地改革法案的秘密会议。', expect: 'unknown' },
  { g: 'unverified_detail', text: '1934年，中央红军离开瑞金时携带了三百门重炮。', expect: 'unknown' },
  { g: 'unverified_detail', text: '红军在夹金山翻越雪山时遭遇猛烈暴风雪并减员两千人。', expect: 'unknown' },
  { g: 'unverified_detail', text: '两河口会议决定立即南下进攻成都平原。', expect: 'unknown' },
  { g: 'unverified_detail', text: '1935年5月，红军飞夺泸定桥时俘虏了五千名守军。', expect: 'unknown' },
  { g: 'unverified_detail', text: '中央红军在榜罗镇召开会议并印发了三万份宣传册。', expect: 'unknown' },
  { g: 'unverified_detail', text: '红军突破腊子口时动用了十二门迫击炮。', expect: 'unknown' },
  { g: 'unverified_detail', text: '1936年10月，三大主力在会宁会师当晚举行了万人文艺晚会。', expect: 'unknown' },
  { g: 'unverified_detail', text: '1935年9月，俄界会议之后部队在当地休整了整整二十天。', expect: 'unknown' }
];

const stats = {};
let passed = 0;
const failures = [];

for (const tc of cases) {
  if (!stats[tc.g]) stats[tc.g] = { pass: 0, total: 0 };
  stats[tc.g].total++;
  const res = FC.check(tc.text, rows);
  let ok = false;
  let actual;
  if (tc.expectSplit) {
    actual = `split=${res.claims.length}, overall=${res.overall.key}`;
    ok = res.claims.length === tc.expectSplit && (tc.expectVerdict === 'false' ? res.overall.key === 'false' : res.overall.key !== 'false');
  } else {
    const c = res.claims[0];
    actual = c ? c.verdict : 'none';
    ok = actual === tc.expect;
  }
  if (ok) { passed++; stats[tc.g].pass++; }
  else failures.push({ group: tc.g, text: tc.text, expect: tc.expect || `split=${tc.expectSplit}`, actual });
}

const report = {
  timestamp: new Date().toISOString(),
  total: cases.length,
  passed,
  pass_rate: Number(((passed / cases.length) * 100).toFixed(2)),
  by_group: stats,
  failures
};
fs.writeFileSync(path.join(ROOT, 'docs', '盲测报告数据.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify(report, null, 2));
if (failures.length) process.exit(1);
