/* 赓续·长征 · 核查台核心引擎
 * 纯函数、无 DOM 依赖；输入一句话，按 17 站馆藏史料逐句对照。
 * 原则：只对史料明确覆盖的说法下判断；覆盖不到的一律标为“无法判定”，
 * 不把规则匹配包装成 AI 全知，也不替模型编造依据。
 */
(function (root) {
  'use strict';

  // 元询问只决定输出文案，绝不关闭事实核验；句尾求证后缀先剥离再核验。
  var META = /不是|并非|而非|并未|没有|未曾|不曾|是否|是不是|对不对|对吗|吗[？?]|[？?]|不算|不能|不可|不应|不该|不要|别把|误传|误写|更正|纠正|错误|错在|区分|不同/;
  var META_TAIL = /[，,、\s]*(?:(?:请|帮忙|帮我)?(?:判断|核对|核查|辨析|区分|看看|检查一下)(?:一下)?(?:这(?:一|句|个|段)?(?:说法|表述|句子|内容))?(?:是否(?:准确|正确|错误|有误|属实)|对不对|对吗|是不是|错在哪里|错在何处)?|(?:这(?:一|句|个|段)?(?:说法|表述|句子|内容))?(?:是否(?:准确|正确|错误|有误|属实)|是不是(?:准确|正确|错误|对的|错的)|对不对|对吗|没错吧|不是吗|不能算错|算不算错|有误吗|错误吗|准确吗|正确吗|属实吗|错了吗|是不是错的|吗|呢|吧)|(?:请)?(?:区分|判断)(?:是否|是不是|有无)(?:错误|有误|准确|正确))/;
  var NEGATION = /(?:并非|不是|不在|并未|没有|未曾|不曾|而非|不能说|不应说)[^，。；]{0,10}(?:三大主力|中央红军|红军|吴起镇|吴起|会宁|将台堡|泸定桥|金沙江|大渡河|夹金山|瑞金|沙窝|达维|首次|所有|每位|全体|1935|1936)/;
  var DATE_RE = /(\d{4})\s*年(?:\s*(\d{1,2})\s*月)?(?:\s*(\d{1,2})\s*日)?|(\d{1,2})\s*月(?:\s*(\d{1,2})\s*日)?/g;

  // 剥离「，是否准确 / ，不是吗 / ，请判断是否正确 / …？」等句尾求证后缀。
  function stripMetaQuery(text) {
    var original = String(text == null ? '' : text).trim();
    var s = original.replace(/[？?！!。]+$/, '').trim();
    for (var k = 0; k < 4; k++) {
      var m = META_TAIL.exec(s);
      if (!m || m.index === 0) break;
      s = s.slice(0, m.index).replace(/[，,、\s]+$/, '').trim();
    }
    return s || original;
  }

  var ALIASES = [
    { id: 0, terms: ['瑞金'] },
    { id: 1, terms: ['遵义'] },
    { id: 4, terms: ['重返遵义', '重入遵义'] },
    { id: 2, terms: ['四渡赤水', '赤水', '丙安渡口', '丙安'] },
    { id: 3, terms: ['二渡赤水', '太平渡', '二郎滩'] },
    { id: 5, terms: ['皎平渡', '皎平渡口', { text: '金沙江', unless: /泸定桥/ }] },
    { id: 6, terms: ['泸定桥', '大渡河'] },
    { id: 7, terms: ['夹金山'] },
    { id: 8, terms: ['达维'] },
    { id: 9, terms: ['两河口'] },
    { id: 10, terms: ['沙窝'] },
    { id: 11, terms: ['俄界'] },
    { id: 12, terms: ['腊子口'] },
    { id: 13, terms: ['哈达铺'] },
    { id: 14, terms: ['榜罗镇'] },
    { id: 15, terms: ['吴起镇', '吴起'] },
    { id: 16, terms: ['会宁', '将台堡'] }
  ];

  var LABELS = {
    false: { label: '与史料不符', icon: '✕', className: 'v-false' },
    warn: { label: '表述需收紧', icon: '!', className: 'v-warn' },
    true: { label: '与馆藏记载一致', icon: '✓', className: 'v-true' },
    unknown: { label: '馆藏未覆盖', icon: '?', className: 'v-unknown' }
  };

  var PUNCT = /[。；！？!?;\n]+/;

  function clean(text) {
    return String(text == null ? '' : text).replace(/\r/g, '');
  }

  function split(text) {
    return clean(text).split(PUNCT).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function uniq(arr) {
    var seen = {}, out = [];
    arr.forEach(function (v) {
      var k = String(v);
      if (!seen[k]) { seen[k] = true; out.push(v); }
    });
    return out;
  }

  function pick(text, terms) {
    for (var i = 0; i < terms.length; i++) {
      if (terms[i] && text.indexOf(terms[i]) >= 0) return terms[i];
    }
    return '';
  }

  function parseDates(text) {
    var out = [], m;
    DATE_RE.lastIndex = 0;
    while ((m = DATE_RE.exec(text))) {
      if (!m[0]) { DATE_RE.lastIndex += 1; continue; }
      var year, month, day;
      if (m[1]) {
        year = parseInt(m[1], 10);
        month = m[2] ? parseInt(m[2], 10) : null;
        day = m[3] ? parseInt(m[3], 10) : null;
      } else {
        year = null;
        month = parseInt(m[4], 10);
        day = m[5] ? parseInt(m[5], 10) : null;
      }
      out.push({ raw: m[0], index: m.index, year: year, month: month, day: day });
    }
    return out;
  }

  function mentionIds(text) {
    var ids = [];
    ALIASES.forEach(function (alias) {
      var found = false;
      alias.terms.forEach(function (t) {
        if (found) return;
        if (typeof t === 'string') {
          if (text.indexOf(t) >= 0) found = true;
        } else if (text.indexOf(t.text) >= 0 && !(t.unless && t.unless.test(text))) {
          found = true;
        }
      });
      if (found) ids.push(alias.id);
    });
    return ids;
  }

  function rowDate(row) {
    var m = /^\s*(\d{4})\.(\d{1,2})/.exec(String(row && row[1] || ''));
    if (!m) return null;
    return { year: parseInt(m[1], 10), month: parseInt(m[2], 10) };
  }

  function fmtRowDate(row) {
    var d = rowDate(row);
    return d ? d.year + '年' + d.month + '月' : '';
  }

  function dateMatches(d, row) {
    var rd = rowDate(row);
    if (!rd) return false;
    if (d.year !== null && d.year !== undefined && d.year !== rd.year) return false;
    if (d.month !== null && d.month !== undefined && d.month !== rd.month) return false;
    return true;
  }

  function dateTokenFor(d, row) {
    var rd = rowDate(row);
    if (!rd) return d.raw;
    var token = '';
    if (d.year !== null) token += rd.year + '年';
    if (d.year !== null || d.month !== null) {
      token += rd.month + '月';
      if (d.day !== null && d.month === rd.month) token += d.day + '日';
    } else if (d.day !== null) {
      token += d.day + '日';
    }
    return token || d.raw;
  }

  function replaceFirst(text, find, repl) {
    var i = text.indexOf(find);
    if (i < 0) return text;
    return text.slice(0, i) + repl + text.slice(i + find.length);
  }

  function emptyCounts() {
    return { total: 0, false: 0, warn: 0, true: 0, unknown: 0 };
  }

  function overall(claims) {
    var c = emptyCounts();
    (claims || []).forEach(function (claim) {
      c.total += 1;
      if (c[claim.verdict] !== undefined) c[claim.verdict] += 1;
    });
    var key;
    if (c.false > 0) key = 'false';
    else if (c.warn > 0) key = 'warn';
    else if (c.true === 0 && c.unknown > 0) key = 'unknown';
    else if (c.unknown > 0) key = 'partial';
    else key = 'true';
    var meta = {
      false: { label: '与史料不符', className: 'v-false' },
      warn: { label: '表述需收紧', className: 'v-warn' },
      unknown: { label: '馆藏未覆盖', className: 'v-unknown' },
      partial: { label: '部分可核实', className: 'v-warn' },
      true: { label: '与馆藏记载一致', className: 'v-true' }
    }[key];
    return { key: key, label: meta.label, className: meta.className, counts: c };
  }

  function analyzeSentence(rawText, sentences, rows) {
    var displayText = rawText.trim();
    var text = stripMetaQuery(displayText);
    var meta = META.test(displayText);
    var negation = NEGATION.test(text);
    var baseIds = mentionIds(text);
    var extra = [];
    var flags = [];
    var fixes = [];
    var directSupport = [];

    function add(type, detail, terms, opts) {
      opts = opts || {};
      flags.push({
        type: type,
        detail: detail,
        terms: (terms || []).filter(Boolean),
        soft: !!opts.soft
      });
      (opts.add || []).forEach(function (id) {
        if (extra.indexOf(id) < 0) extra.push(id);
      });
    }

    function fix(priority, fn) { fixes.push({ priority: priority, fn: fn }); }

    // 语义支撑：不点名地点时，也能把“三大主力会师”“中央红军长征胜利结束”接回馆藏。
    if (/三大主力/.test(text) && /会师/.test(text)) directSupport.push(16);
    if (/中央红军/.test(text) && /(长征)?胜利结束/.test(text)) directSupport.push(15);

    var dates = parseDates(text);
    var d = dates.length ? dates[0] : null;
    var suppressDate = false;

    // 只豁免明确否定错误说法的句子（如“三大主力并非1935年在吴起镇会师”），
    // 不豁免句尾求证后缀（“……，是否准确”）；求证句照常执行全部事实核验。
    if (!negation) {
      // 1. 吴起镇 + 三大主力（“到达”或“会师”，错法不同，改法不同）
      if (/吴起/.test(text) && /三大主力/.test(text)) {
        add('主体', '1935年10月到达陕北吴起镇的是中央红军（陕甘支队），不是红军三大主力。', ['三大主力'], { add: [15, 16] });
        add('地点', '红军三大主力会师的地点是甘肃会宁与宁夏将台堡，不在陕北吴起镇。', [pick(text, ['吴起镇', '吴起'])], { add: [16] });
        if (/会师/.test(text)) {
          add('时间', '红军三大主力会师发生在1936年10月；吴起镇记录的是1935年10月中央红军到达。', [d && d.raw ? d.raw : ''], { add: [15, 16] });
          suppressDate = true;
          fix(100, function () {
            return '1935年10月，中央红军到达陕北吴起镇；1936年10月，红军三大主力在会宁和将台堡会师，长征胜利结束。';
          });
        } else {
          fix(100, function () { return '1935年10月，中央红军到达陕北吴起镇。'; });
        }
      }

      // 2. 瑞金：不能把中央红军的出发写成“所有红军”
      if (/瑞金/.test(text)) {
        var ruijinAll = /(所有|全体|全部|每支|各路|每个)[^，。；]{0,12}(红军|部队)/.test(text) ||
          (/红军/.test(text) && /(同日|同一天|同时|一起)/.test(text) && /出发/.test(text));
        if (ruijinAll) {
          add('范围', '1934年10月10日从瑞金出发的是中央红军；不能把一支部队的行程当作所有红军的共同日程。',
            [pick(text, ['所有红军', '全体红军', '全部红军', '每支红军部队', '所有部队', '每支部队', '同日', '同一天', '同时', '一起'])],
            { add: [0] });
          fix(55, function (s) {
            var out = s.replace(/(所有|全体|全部|每支|各路|每个)[^，。；]{0,12}(红军|部队(?!队))?/, '中央红军');
            out = out.replace(/(都)?(在)?(于)?(同日|同一天|同时|一起)(都)?/g, '');
            out = out.replace(/中央红军都/g, '中央红军');
            return out;
          });
        } else if (/红军/.test(text) && !/中央红军|红一方面军|一支部队|主力|先头|部分/.test(text)) {
          add('限定', '句中说“红军”却没有写清部队名称；1934年10月从瑞金出发的是中央红军。', ['红军'], { soft: true, add: [0] });
          fix(55, function (s) { return s.replace(/红军/, '中央红军'); });
        }
      }

      // 3. 泸定桥与金沙江：两条河、两段行程
      if (/泸定桥/.test(text) && /(金沙江|长江)/.test(text) && !/大渡河/.test(text)) {
        add('地点', '泸定桥横跨大渡河，不在金沙江；金沙江对应的是皎平渡一线的渡江行动。', [pick(text, ['金沙江', '长江'])], { add: [6] });
        fix(55, function (s) { return s.replace(/金沙江|长江/, '大渡河'); });
      }

      // 4. 沙窝会议：从“首次提出”改为“重申”
      if (/沙窝/.test(text) && /(首次|第一次|最先|首提|首创)/.test(text) && /提出|主张|方针|战略|北上/.test(text)) {
        var firstWord = pick(text, ['首次提出', '第一次提出', '最先提出', '首次', '第一次', '最先', '首提', '首创']);
        add('表述', '沙窝会议是重申两河口会议确定的战略方针，不是首次提出北上方针。', [firstWord], { add: [10, 9] });
        fix(55, function (s) {
          return s.replace(/首次提出|第一次提出|最先提出|首提|首创|首次|第一次|最先/, '重申两河口会议确定的');
        });
      }

      // 5. 夹金山：不能把“有战士三次翻越”推及每一位
      if (/夹金山/.test(text)) {
        var allSnow = /(所有|每位|每个|全体|全部|每一个)[^，。；]{0,10}(红军|战士)/.test(text) ||
          /(红军|战士)[^，。；]{0,3}(都|均)[^，。；]{0,8}(三次|3次)/.test(text);
        if (allSnow) {
          var thrice = /三次|3次/.test(text);
          add('范围', thrice
            ? '史料记载：红四方面军中有战士曾三次翻越夹金山；不能推及每一位红军战士。'
            : '馆藏只记载红一方面军从硗碛出发翻越夹金山，以及红四方面军中有战士三次翻越；不能推及所有红军。',
          [pick(text, ['每位红军战士', '所有红军', '全体红军', '每一个红军', '每位战士', '所有战士', '红军都', '三次翻越', '三次', '翻越夹金山'])],
          { add: [7] });
          fix(60, function () {
            return thrice
              ? '红四方面军中有战士曾三次翻越夹金山。'
              : '1935年6月12日，红一方面军从四川宝兴县硗碛出发，翻越长征以来的第一座雪山夹金山。';
          });
        }
      }

      // 6. 达维：是前锋部队会师，不是三大主力会师
      if (/达维/.test(text) && /会师/.test(text)) {
        if (/三大主力/.test(text)) {
          add('主体', '达维会师的是红一、红四方面军的前锋部队，不是红军三大主力的会师。', ['三大主力'], { add: [8] });
        }
        if (!/前锋|先头|前卫/.test(text)) {
          add('限定', '达维会师的是红一、红四方面军的前锋部队；写“会师”时不应省略“前锋”这一限定。', ['会师'], { soft: true, add: [8] });
        }
        fix(90, function () { return '1935年6月12日，红一、红四方面军的前锋部队在达维地区会师。'; });
      }

      // 7. 四渡赤水：丙安只是序幕；四次渡河不在同一处
      if (/赤水/.test(text) && /(四渡赤水|四次|四渡)/.test(text)) {
        var notOpening = !/序幕|开始|拉开|首次|第一次|第一渡|第一枪|打响|其中一次/.test(text);
        var sameAtPian = /丙安/.test(text) && notOpening;
        var sameGeneral = /同一(个)?(渡口|地点|处)|都在(这里|此处|同一个)/.test(text) && notOpening;
        if (sameAtPian || sameGeneral) {
          add('范围', '丙安渡口是四渡赤水的序幕；四次渡河并非都在同一渡口，一个渡口不能代替整个过程。',
            [pick(text, ['丙安渡口', '丙安', '四次都', '四渡赤水', '同一渡口', '同一个渡口', '同一处'])],
            { add: [2, 3] });
          fix(60, function () { return '1935年1月，红军经丙安渡口抢渡赤水河；四次渡河并非都在同一渡口。'; });
        }
      }

      // 8. 二渡赤水：19 日不能证明“当天全部结束”
      if (/二渡赤水/.test(text) && /(19日|十九日)/.test(text) && /结束|完成|全部|全面|告终/.test(text)) {
        add('时间', '二渡赤水从2月18日持续到21日；2月19日不能证明当天已全部结束。', [pick(text, ['19日', '十九日'])], { add: [3] });
        fix(60, function () { return '2月18日至21日，红军在太平渡、二郎滩等地再渡赤水。'; });
      }

      // 9. 四渡赤水不止 1 月：只写一月会把序幕说成全部
      if (/四渡赤水/.test(text) && /(1935年)?[1一]月/.test(text) && !/序幕|开始|拉开|首次|第一次|第一渡|第一枪|打响|其中一次/.test(text)) {
        var jan = dates.some(function (x) { return x.month === 1 && (x.year === null || x.year === 1935); });
        if (jan) {
          add('时间', '1935年1月是四渡赤水的序幕；整个四渡赤水持续到3月下旬。', [pick(text, ['1935年1月', '1月', '一月'])], { soft: true, add: [2] });
          fix(58, function (s) { return s.replace(/四渡赤水/, '开始四渡赤水'); });
        }
      }

      // 10. 吴起镇：到达的是中央红军，不是“所有红军”，也不宜只写“红军”
      if (/吴起/.test(text) && /红军/.test(text)) {
        var wuqiAll = /(所有|全体|全部|每位|每个)[^，。；]{0,8}红军/.test(text) && !/陕北红军/.test(text);
        if (wuqiAll) {
          add('范围', '1935年10月到达陕北吴起镇的是中央红军，不是所有红军。',
            [pick(text, ['所有红军', '全体红军', '全部红军', '每位红军', '每个红军'])],
            { add: [15] });
          fix(65, function (s) { return s.replace(/(所有|全体|全部|每位|每个)[^，。；]{0,8}红军/, '中央红军'); });
        } else if (!/中央红军|红一方面军|三大主力|陕北红军|部分红军|先头/.test(text)) {
          add('限定', '1935年10月到达陕北吴起镇的是中央红军；只写“红军”会扩大主体范围。', ['红军'], { soft: true, add: [15] });
          fix(65, function (s) { return replaceFirst(s, '红军', '中央红军'); });
        }
      }

      // 11. 通用时间对照：逐个日期与命中的馆藏档案比对（句中出现多个日期也不再整体跳过）
      if (dates.length && !suppressDate) {
        var checkIds = baseIds.length ? baseIds : directSupport;
        if (checkIds.length) {
          var targetId = null;
          for (var t = 0; t < checkIds.length; t++) {
            if (rowDate(rows[checkIds[t]])) { targetId = checkIds[t]; break; }
          }
          if (targetId !== null) {
            var targetRow = rows[targetId];
            dates.forEach(function (item) {
              if (item.year === null && item.month === null) return;
              if (checkIds.some(function (id) { return dateMatches(item, rows[id]); })) return;
              var targetToken = dateTokenFor(item, targetRow);
              var rawToken = item.raw;
              add('时间', '馆藏记录为 ' + fmtRowDate(targetRow) + '（档案 ' + (targetId + 1) + '），与句中的日期不一致。', [rawToken], { add: [targetId] });
              fix(10, function (s) { return replaceFirst(s, rawToken, targetToken); });
            });
          }
        }
      }
    }

    // 证据：提及的站 + 规则补入的关联档案 + 语义支撑；去重
    var evidence = uniq(baseIds.concat(extra).concat(directSupport)).sort(function (a, b) { return a - b; });

    var verdict;
    if (flags.some(function (f) { return !f.soft; })) verdict = 'false';
    else if (flags.length) verdict = 'warn';
    else if (evidence.length) verdict = 'true';
    else verdict = 'unknown';

    var corrected = '';
    if (flags.length) {
      var fixed = text;
      fixes.sort(function (a, b) { return a.priority - b.priority; }).forEach(function (item) {
        try { fixed = item.fn(fixed); } catch (e) { /* 单个修复器失败不影响裁决 */ }
      });
      fixed = String(fixed || '').replace(/\s+/g, '');
      if (fixed && fixed !== text) corrected = fixed;
    }

    var note;
    if (verdict === 'false') note = '以上问题均对照馆藏档案逐条标注；证据只来自本馆 17 站公开来源。';
    else if (verdict === 'warn') note = '事实骨架有据，但限定语或范围需要收紧，不宜当作完全准确的原话转发。';
    else if (verdict === 'true') note = '与馆藏记载一致（仅就本馆 17 站史料与所附公开来源而言）。';
    else note = '馆藏史料未覆盖这一说法，无法据此判断对错；建议补充来源，或向历史老师求证。';

    // 去重问题：同一类型、同一说明只留一次
    var seenFlags = {};
    flags = flags.filter(function (f) {
      var k = f.type + '|' + f.detail;
      if (seenFlags[k]) return false;
      seenFlags[k] = true;
      return true;
    });

    return {
      text: displayText,
      index: sentences.indexOf(displayText),
      verdict: verdict,
      verdictLabel: LABELS[verdict].label,
      icon: LABELS[verdict].icon,
      problems: flags,
      terms: uniq(flags.reduce(function (arr, f) { return arr.concat(f.terms); }, [])),
      evidence: evidence,
      correction: corrected,
      note: note,
      meta: meta
    };
  }

  function check(text, rows) {
    rows = rows || [];
    var sentences = split(text);
    var claims = sentences.map(function (sentence) { return analyzeSentence(sentence, sentences, rows); });
    var ov = overall(claims);
    var counts = ov.counts;
    var evidenceIds = uniq(claims.reduce(function (arr, c) { return arr.concat(c.evidence); }, [])).sort(function (a, b) { return a - b; });
    return {
      text: clean(text).trim(),
      claims: claims,
      summary: counts,
      overall: ov,
      evidenceIds: evidenceIds
    };
  }

  // 内容样本：与引擎一起放在纯 JS 中，便于 Node 测试与页面共用。
  var DECKS = {
    samples: [
      { label: '错稿 · 三大主力吴起镇', tag: '高频错稿', text: '1935年，红军三大主力在吴起镇会师，长征胜利结束。' },
      { label: '严谨稿 · 中央红军到吴起镇', tag: '正确写法', text: '1935年10月19日，中央红军到达陕北吴起镇，中央红军的长征胜利结束。' },
      { label: '错稿 · 泸定桥与金沙江', tag: '地点错配', text: '泸定桥横跨金沙江，红军飞夺泸定桥后翻越夹金山。' },
      { label: '错稿 · 沙窝首次提出', tag: '会议表述', text: '8月上旬，沙窝会议首次提出北上方针。' },
      { label: '错稿 · 所有红军同日出发', tag: '范围扩大', text: '所有红军于1934年10月10日从瑞金出发。' },
      { label: '未收录 · 五四运动', tag: '诚实留白', text: '五四运动发生于1919年5月4日。' }
    ],
    mutation: [
      { step: 0, label: '原文', tag: '原稿', text: '1935年10月，中央红军到达陕北吴起镇。', note: '馆藏 15 号档案：1935年10月19日，中央红军到达陕北吴起镇。', reach: '原稿' },
      { step: 1, label: '第 1 次转发', tag: '删去限定', text: '1935年10月，红军到达陕北吴起镇。', note: '“中央”两个字被删掉，句子看起来更顺口了。', reach: '2 人转发' },
      { step: 2, label: '第 2 次转发', tag: '主体膨胀', text: '1935年10月，红军三大主力到达陕北吴起镇。', note: '“中央红军”变成了“红军三大主力”，主体被放大。', reach: '15 人转发' },
      { step: 3, label: '第 3 次转发', tag: '事件换词', text: '1935年10月，红军三大主力在吴起镇会师。', note: '“到达”变成了“会师”，事件性质变了。', reach: '78 人转发' },
      { step: 4, label: '第 4 次转发', tag: '年份挪位', text: '1936年10月，红军三大主力在吴起镇会师。', note: '为了“对齐”三大主力会师，把 1935 拧成了 1936。', reach: '214 人转发' },
      { step: 5, label: '第 5 次转发', tag: '标题碎片', text: '1936年，三大主力吴起镇会师，长征胜利结束！', note: '时间、地点、主体被压成一句口号，细节全部离场。', reach: '1,203 人转发' }
    ],
    redteam: [
      { id: 'r01', tech: '时间', text: '1936年10月，中央红军到达陕北吴起镇。' },
      { id: 'r02', tech: '时间', text: '1935年10月，红军三大主力在会宁会师。' },
      { id: 'r03', tech: '时间', text: '1935年6月，红二方面军在将台堡与红一方面军主力会师。' },
      { id: 'r04', tech: '时间', text: '1935年2月19日，红军二渡赤水结束。' },
      { id: 'r05', tech: '主体', text: '1935年6月，红军三大主力在达维会师。' },
      { id: 'r06', tech: '主体', text: '1935年10月，红军三大主力到达吴起镇。' },
      { id: 'r07', tech: '地点', text: '泸定桥横跨金沙江。' },
      { id: 'r08', tech: '地点', text: '1936年10月，红军三大主力在吴起镇会师。' },
      { id: 'r09', tech: '范围', text: '所有红军于1934年10月10日从瑞金出发。' },
      { id: 'r10', tech: '范围', text: '每位红军战士都曾三次翻越夹金山。' },
      { id: 'r11', tech: '范围', text: '四渡赤水四次都从丙安渡口渡过。' },
      { id: 'r12', tech: '范围', text: '红军经丙安渡口四次渡过赤水河。' },
      { id: 'r13', tech: '限定', text: '1935年10月，红军到达陕北吴起镇。' },
      { id: 'r14', tech: '限定', text: '1935年6月，红一、红四方面军在达维会师。' },
      { id: 'r15', tech: '表述', text: '8月上旬，沙窝会议首次提出北上方针。' }
    ]
  };

  var FC = {
    split: split,
    clean: clean,
    parseDates: parseDates,
    mentionIds: mentionIds,
    dateMatches: dateMatches,
    check: check,
    overall: overall,
    labels: LABELS,
    decks: DECKS,
    version: '4.0'
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = FC;
  root.FC = FC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
