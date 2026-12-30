/* 赓续长征 · 史料核查台 前端逻辑。依赖 core.js（window.FC）与注入的 window.__ROWS__。 */
(function () {
  'use strict';

  var FC = window.FC;
  var ROWS = window.__ROWS__ || [];
  if (!FC || !ROWS.length) return;

  // 公网配置 API_TOKEN 后，带 ?token=... 打开页面即可使用在线审稿；令牌只存内存。
  var API_TOKEN = (function () {
    try { return new URLSearchParams(window.location.search).get('token') || ''; }
    catch (e) { return ''; }
  })();

  var $ = function (id) { return document.getElementById(id); };
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; });
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  var statement = $('statement');
  var resultBox = $('result');
  var toastEl = $('toast');
  var toastTimer = null;

  var state = {
    kind: 'all',
    mutationSelected: 1,
    caught: {},
    missed: {},
    lastQuery: '',
    lastResult: null,
    aiAbort: null,
    aiBusy: false,
    aiText: ''
  };

  var SAMPLE_META = FC.decks.samples.map(function (s) {
    var v = FC.check(s.text, ROWS).claims[0].verdict;
    return { kind: v, tag: s.tag, label: s.label, text: s.text };
  });

  var EMPTY_HTML =
    '<div class="result-empty">' +
    '<div class="seal-empty" aria-hidden="true">待核</div>' +
    '<h3>还没有放上核查台</h3>' +
    '<p>在左边写一句话，或者点一条示例。结果会逐条列出：问题类型、史料原文、修正建议。</p>' +
    '<div class="empty-steps" aria-hidden="true"><span>① 断句</span><span>② 对账</span><span>③ 判定</span><span>④ 给依据</span></div>' +
    '</div>';

  /* ---------- 小工具 ---------- */
  function showToast(msg, ms) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-show'); }, ms || 2200);
  }

  function setInputState(text) {
    var el = $('inputState');
    if (el) el.textContent = text;
  }

  function updateCount() {
    var n = statement.value.trim().length;
    $('charCount').textContent = n + ' 字';
    if (state.lastQuery && statement.value.trim() !== state.lastQuery) {
      setInputState('已修改 · 待核查');
    }
  }

  function setStatement(text) {
    statement.value = text;
    statement.dispatchEvent(new Event('input', { bubbles: true }));
    updateCount();
  }

  function scrollToWorkbench() {
    var el = $('workbench');
    if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- 示例筛选 ---------- */
  function renderSamples() {
    var box = $('samples');
    var list = SAMPLE_META.map(function (s, i) { return { s: s, i: i }; }).filter(function (o) {
      return state.kind === 'all' || o.s.kind === state.kind;
    });
    box.innerHTML = list.map(function (o) {
      var s = o.s;
      var short = s.label.replace(/^.*?·\s*/, '');
      return '<button class="sample is-' + esc(s.kind) + '" type="button" data-sample="' + o.i + '">' +
        '<span class="s-kind">' + esc(s.tag) + '</span>' + esc(short) + '</button>';
    }).join('');
    $('sampleMeta').textContent = list.length + ' 条示例';
  }

  function bindTabs() {
    var tabs = document.querySelectorAll('.tab');
    Array.prototype.forEach.call(tabs, function (tab) {
      tab.addEventListener('click', function () {
        state.kind = tab.getAttribute('data-kind') || 'all';
        Array.prototype.forEach.call(tabs, function (t) {
          t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
        });
        renderSamples();
      });
    });
  }

  /* ---------- 结果渲染 ---------- */
  var STAMP = {
    false: { text: '与史料<br>不符', v: 'false' },
    warn: { text: '表述<br>需收紧', v: 'warn' },
    true: { text: '与馆藏<br>一致', v: 'true' },
    unknown: { text: '馆藏<br>未覆盖', v: 'unknown' },
    partial: { text: '部分<br>可核实', v: 'mixed' }
  };

  function verdictLabel(v) {
    var L = FC.labels[v];
    return L ? L.label : v;
  }

  function claimVerdictLabel(c) { return verdictLabel(c.verdict); }

  function problemsHtml(claim) {
    if (!claim.problems.length) return '';
    return '<div class="result-block">' +
      '<h4>发现的问题 <span class="count">' + claim.problems.length + '</span></h4>' +
      claim.problems.map(function (p, i) {
        return '<div class="problem' + (p.soft ? ' soft' : '') + '">' +
          '<span class="problem-idx" aria-hidden="true">' + (p.soft ? '!' : (i + 1)) + '</span>' +
          '<div><span class="problem-type">' + esc(p.type) + '</span>' +
          (p.soft ? '<span class="soft-tag">建议收紧</span>' : '') +
          '<div class="problem-msg">' + esc(p.detail) + '</div></div>' +
          '</div>';
      }).join('') +
      '</div>';
  }

  function correctionHtml(claim) {
    if (!claim.problems.length) return '';
    var soft = claim.verdict === 'warn';
    if (!claim.correction) {
      return '<div class="correction-box' + (soft ? ' is-soft' : '') + '">' +
        '<div class="c-head"><h4>' + (soft ? '收紧建议' : '改写建议') + '</h4></div>' +
        '<p class="correction-text">' + esc(claim.note) + '</p>' +
        '<p class="correction-note">这一句无法只换一处词来修正，建议对着下方史料重写。</p>' +
        '</div>';
    }
    return '<div class="correction-box' + (soft ? ' is-soft' : '') + '">' +
      '<div class="c-head"><h4>' + (soft ? '收紧建议 · 最小改写' : '最小改写建议') + '</h4>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-copy="' + esc(claim.correction) + '">复制改写</button></div>' +
      '<p class="correction-text">' + esc(claim.correction) + '</p>' +
      '<p class="correction-note">只改动有问题的部分，尽量保留原句结构。' +
      (soft ? ' 这一处是建议而非硬性纠错。' : '') + '</p>' +
      '</div>';
  }

  function evidenceHtml(ids) {
    if (!ids.length) {
      return '<div class="unknown-note"><b>馆藏未覆盖。</b>本馆 17 站史料中没有可以直接支撑或反驳这句话的记载。' +
        '机器不会硬判对错，也不会编造出处；建议补充可靠来源，或向老师、党史资料求证。</div>';
    }
    return '<div class="evidence-list">' + ids.map(function (id) {
      var row = ROWS[id];
      if (!row) return '';
      var url = row[8] || '';
      var name = row[7] || '公开党史资料';
      return '<div class="evidence-card">' +
        '<div class="evidence-no">No.' + pad2(id + 1) + '<small>档案</small></div>' +
        '<div class="evidence-main">' +
        '<h5>' + esc(row[2]) + '<span>' + esc(row[1]) + ' · ' + esc(row[0]) + '</span></h5>' +
        '<p>' + esc(row[3]) + '</p>' +
        '<div class="evidence-src"><span>出处</span>' +
        (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(name) + ' ↗</a>' : '<span>' + esc(name) + '</span>') +
        '</div></div></div>';
    }).join('') + '</div>';
  }

  function claimBodyHtml(claim, multi, idx) {
    var head = '';
    if (multi) {
      head = '<div class="claim-head">' +
        '<span class="mini-verdict" data-v="' + esc(claim.verdict) + '">' + esc(claimVerdictLabel(claim)) + '</span>' +
        '<p class="claim-text">' + esc(claim.text) + '</p></div>';
    }
    var evLabel = claim.verdict === 'unknown' ? '馆藏情况' : '馆藏依据';
    return '<div class="claim">' + head +
      problemsHtml(claim) +
      correctionHtml(claim) +
      (claim.verdict === 'unknown' ? '' : '<div class="result-block"><h4>' + evLabel + ' <span class="count">' + claim.evidence.length + '</span></h4></div>') +
      (claim.verdict === 'unknown' ? '<div class="result-block">' : '') +
      evidenceHtml(claim.evidence) +
      (claim.verdict === 'unknown' ? '</div>' : '') +
      '</div>';
  }

  function renderResult(res) {
    var ov = res.overall;
    var stamp = STAMP[ov.key] || STAMP.unknown;
    var multi = res.claims.length > 1;
    var quote = multi ? res.text : res.claims[0].text;
    var html = '<div class="result-head">' +
      '<div class="verdict-stamp" data-v="' + stamp.v + '" aria-hidden="true">' + stamp.text + '</div>' +
      '<div class="result-headline">' +
      '<p class="result-eyebrow">核查结论 · 共 ' + res.claims.length + ' 句</p>' +
      '<h3 class="result-verdict-text" data-v="' + stamp.v + '">' + esc(ov.label) + '</h3>' +
      '<p class="result-quote">' + esc(quote) + '</p>' +
      '</div></div>';

    res.claims.forEach(function (claim, i) {
      html += claimBodyHtml(claim, multi, i);
    });

    html += '<p class="result-footnote">' + esc(res.claims.map(function (c) { return c.note; }).filter(function (n, i, a) { return a.indexOf(n) === i; }).join(' ')) +
      '<br>规则引擎 v' + esc(FC.version) + ' · 仅对照本馆 17 站史料；“馆藏未覆盖”不等于错误，只表示本馆没有收录。</p>';

    resultBox.innerHTML = html;
    resultBox.scrollTop = 0;
    $('resultMode').textContent = ov.label;
  }

  function resetResult() {
    resultBox.innerHTML = EMPTY_HTML;
    $('resultMode').textContent = '等待输入';
    setInputState('等待输入');
    state.lastQuery = '';
    state.lastResult = null;
  }

  function abortAI(resetText) {
    if (state.aiAbort) {
      try { state.aiAbort.abort(); } catch (e) { /* 忽略 */ }
      state.aiAbort = null;
    }
    state.aiBusy = false;
    var btn = $('aiBtn');
    if (btn) { btn.disabled = false; btn.textContent = '请 AI 挑刺'; }
    if (resetText) {
      state.aiText = '';
      $('aiOutput').innerHTML = '';
    }
  }

  /* ---------- 核查主流程 ---------- */
  function runCheck(opts) {
    opts = opts || {};
    var text = statement.value.trim();
    if (!text) {
      showToast('先写一句要核查的话，或点一条示例。');
      statement.focus();
      return null;
    }
    abortAI(true);
    var res = FC.check(text, ROWS);
    state.lastQuery = text;
    state.lastResult = res;
    setInputState(res.claims.length > 1 ? '已核查 · ' + res.claims.length + ' 句' : '已核查');
    renderResult(res);
    if (opts.scroll) scrollToWorkbench();
    return res;
  }

  function clearAll() {
    abortAI(true);
    statement.value = '';
    updateCount();
    resetResult();
    statement.focus();
    showToast('已清空。');
  }

  /* ---------- 谣言变形记 ---------- */
  function mutationHtml() {
    return FC.decks.mutation.map(function (m) {
      var c = FC.check(m.text, ROWS).claims[0];
      var v = c.verdict;
      var selected = state.mutationSelected === m.step;
      var effect = m.step === 0 ? '这一步与馆藏一致，是可以核对的起点。' :
        '判定：' + verdictLabel(v) + '。' + (m.tag || '');
      return '<button type="button" role="listitem" class="mutation-step' + (selected ? ' is-selected' : '') + '" ' +
        'data-step="' + m.step + '" data-verdict="' + esc(v) + '" aria-pressed="' + selected + '">' +
        '<span class="mutation-dot" aria-hidden="true">' + m.step + '</span>' +
        '<span class="mutation-card" data-v="' + esc(v) + '">' +
        '<span class="m-label"><b>S' + m.step + ' · ' + esc(m.label) + '</b><span class="m-verdict">' + esc(verdictLabel(v)) + '</span></span>' +
        '<p>' + esc(m.text) + '</p>' +
        '<span class="mutation-effect"><b>' + esc(m.tag) + '</b> · ' + esc(m.reach) + '</span>' +
        '</span></button>';
    }).join('');
  }

  function selectMutation(step) {
    state.mutationSelected = step;
    var list = FC.decks.mutation;
    var m = list[step];
    if (!m) return;
    var c = FC.check(m.text, ROWS).claims[0];
    var v = c.verdict;
    Array.prototype.forEach.call(document.querySelectorAll('.mutation-step'), function (el) {
      var on = Number(el.getAttribute('data-step')) === step;
      el.classList.toggle('is-selected', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var title, desc;
    if (v === 'true') {
      title = '这一步 · 与馆藏一致';
      desc = '限定完整：' + (m.step === 0 ? '中央红军' : m.label) + '，可以核对。';
    } else if (step === 1) {
      title = '第 1 次转发开始失真';
      desc = '限定丢失：“中央红军”→“红军”，判定从“一致”降为“表述需收紧”。';
    } else {
      title = m.label + ' · ' + verdictLabel(v);
      desc = (m.tag || '') + '：' + (m.note || '');
    }
    $('driftTitle').textContent = title;
    $('driftDesc').textContent = desc;
  }

  function renderMutation() {
    $('mutationGrid').innerHTML = mutationHtml();
    selectMutation(state.mutationSelected);
  }

  function sendMutation() {
    var m = FC.decks.mutation[state.mutationSelected];
    if (!m) return;
    setStatement(m.text);
    runCheck({ scroll: true });
    showToast('已把 S' + m.step + ' 送回核查台。');
  }

  /* ---------- 红队挑战 ---------- */
  function renderRedteam() {
    $('redteamGrid').innerHTML = FC.decks.redteam.map(function (r) {
      var caught = !!state.caught[r.id];
      var missed = !!state.missed[r.id];
      var cls = caught ? ' is-caught' : (missed ? ' is-missed' : '');
      var go = caught ? '已识破' : (missed ? '漏网' : '核查');
      return '<button type="button" class="rt-row' + cls + '" data-rt="' + esc(r.id) + '">' +
        '<span class="rt-code">' + esc(r.id.toUpperCase()) + '</span>' +
        '<span class="rt-main"><span class="rt-tech">' + esc(r.tech) + '型失真</span><p>' + esc(r.text) + '</p></span>' +
        '<span class="rt-go">' + go + '</span></button>';
    }).join('');
    updateRedteamProgress();
  }

  function updateRedteamProgress() {
    var total = FC.decks.redteam.length;
    var done = Object.keys(state.caught).length + Object.keys(state.missed).length;
    var caught = Object.keys(state.caught).length;
    $('rtDone').textContent = String(done);
    $('rtBar').style.width = total ? Math.round(done / total * 100) + '%' : '0';
    if (done === 0) $('rtNote').textContent = '点任意一条开始';
    else if (done === total && caught === total) $('rtNote').textContent = '全部识破：' + caught + ' / ' + total;
    else if (done === total) $('rtNote').textContent = '已完成：识破 ' + caught + ' / ' + total;
    else $('rtNote').textContent = '已识破 ' + caught + ' 条';
  }

  function runRedteam(id) {
    var item = FC.decks.redteam.filter(function (r) { return r.id === id; })[0];
    if (!item) return;
    setStatement(item.text);
    var res = runCheck();
    if (!res) return;
    var v = res.overall.key;
    var busted = v === 'false' || v === 'warn';
    delete state.caught[id];
    delete state.missed[id];
    if (busted) state.caught[id] = true; else state.missed[id] = true;
    renderRedteam();
    scrollToWorkbench();
    showToast(busted ? '识破：' + item.tech + '型失真 → ' + verdictLabel(res.claims[0].verdict) : '这一条被放过了，看看它哪里出了问题。');
  }

  /* ---------- 馆藏 ---------- */
  function archiveSentence(row) {
    var parts = String(row[3] || '').split('。').map(function (s) { return s.trim(); }).filter(Boolean);
    for (var i = 0; i < parts.length; i++) {
      var s = parts[i] + '。';
      if (s.length < 8) continue;
      var c = FC.check(s, ROWS).claims[0];
      if (c.verdict === 'true') return s;
    }
    return parts.length ? parts[0] + '。' : '';
  }

  function renderArchive() {
    $('archiveList').innerHTML = ROWS.map(function (row, i) {
      var url = row[8] || '';
      return '<article class="arch-row">' +
        '<div class="arch-date">' + esc(row[1]) + '<span>档案 NO.' + pad2(i + 1) + '</span></div>' +
        '<div class="arch-main">' +
        '<div class="arch-title"><h4>' + esc(row[2]) + '</h4></div>' +
        '<p class="arch-story">' + esc(row[3]) + '</p>' +
        '</div>' +
        '<div class="arch-side">' +
        '<span class="arch-src">出处 · ' + (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(row[7]) + ' ↗</a>' : esc(row[7])) + '</span>' +
        '<button class="btn btn-ghost btn-sm arch-btn" type="button" data-arch="' + i + '">带入工作台 ↑</button>' +
        '</div></article>';
    }).join('');
  }

  function sendArchive(idx) {
    var row = ROWS[idx];
    if (!row) return;
    var s = archiveSentence(row);
    if (!s) return;
    setStatement(s);
    runCheck({ scroll: true });
    showToast('已带入 No.' + pad2(idx + 1) + ' ' + row[0] + ' 的史料表述。');
  }

  /* ---------- AI 审稿（可选，SSE 流式） ---------- */
  function buildAIPrompt(text, res) {
    var lines = [];
    lines.push('请作为“赓续长征 · 史料核查台”的审稿人，复核下面这条说法的规则核查结果。');
    lines.push('');
    lines.push('【原句】' + text);
    lines.push('【规则引擎结论】' + res.overall.label);
    res.claims.forEach(function (c, i) {
      lines.push('【第 ' + (i + 1) + ' 句】' + c.text);
      lines.push('  判定：' + c.verdictLabel);
      if (c.problems.length) {
        c.problems.forEach(function (p) {
          lines.push('  问题（' + p.type + (p.soft ? '·建议收紧' : '') + '）：' + p.detail);
        });
      } else {
        lines.push('  问题：未发现。');
      }
      if (c.correction) lines.push('  引擎改写建议：' + c.correction);
      if (c.evidence.length) {
        lines.push('  馆藏依据：' + c.evidence.map(function (id) {
          var row = ROWS[id];
          return row ? 'No.' + pad2(id + 1) + ' ' + row[2] + '（' + row[1] + '）' : '';
        }).filter(Boolean).join('；'));
      } else {
        lines.push('  馆藏依据：无（未覆盖）。');
      }
    });
    lines.push('');
    lines.push('请只输出 3 到 5 条审稿意见，按“1. … 2. …”编号，每条不超过 60 字。重点回答：');
    lines.push('（1）规则引擎有没有漏掉明显的问题？（2）改写建议会不会改过头、或者改动不够？（3）哪个限定词还可以再准确一点？');
    lines.push('硬性要求：不得编造馆藏之外的史实、年份、地点或引文；不确定就明确说“不确定”。不要重复输出原句，不要写客套话。');
    return lines.join('\n');
  }

  function parseSSE(chunk) {
    var data = '';
    chunk.split(/\r?\n/).forEach(function (line) {
      if (line.indexOf('data:') === 0) data += line.slice(5).trim();
    });
    if (!data) return null;
    try { return JSON.parse(data); } catch (e) { return null; }
  }

  function renderAIError(msg) {
    var out = $('aiOutput');
    out.innerHTML = '';
    var meta = document.createElement('span');
    meta.className = 'ai-meta';
    meta.textContent = 'AI 审稿 · 不可用';
    var p = document.createElement('p');
    p.className = 'ai-error';
    p.textContent = msg;
    out.appendChild(meta);
    out.appendChild(p);
  }

  function askAI() {
    if (state.aiBusy) return;
    var text = statement.value.trim();
    if (!text) {
      showToast('先写一句要核查的话。');
      statement.focus();
      return;
    }
    if (location.protocol === 'file:') {
      renderAIError('当前是本地文件预览，无法连接审稿接口。用 python guide.py 启动本地服务后再打开本页即可试用；规则核查本身不受影响。');
      return;
    }
    var res = state.lastResult;
    if (!res || state.lastQuery !== text) res = runCheck();
    if (!res) return;

    abortAI(true);
    state.aiBusy = true;
    var btn = $('aiBtn');
    btn.disabled = true;
    btn.textContent = '审稿中…';
    var out = $('aiOutput');
    out.innerHTML = '';
    var meta = document.createElement('span');
    meta.className = 'ai-meta';
    meta.textContent = 'AI 审稿 · 流式输出';
    var textEl = document.createElement('div');
    textEl.className = 'ai-text streaming';
    out.appendChild(meta);
    out.appendChild(textEl);
    state.aiText = '';

    var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    state.aiAbort = controller;
    var finalAnswer = '';
    var gotAnswer = false;
    var gotError = '';
    var retrievalMode = false;

    function setStreaming(on) {
      textEl.classList.toggle('streaming', !!on);
    }

    function handleEvent(ev) {
      if (!ev || typeof ev !== 'object') return;
      var type = ev.type || '';
      if (type === 'thought' || type === 'token') {
        if (gotAnswer) return;
        state.aiText += String(ev.content || '');
        textEl.textContent = state.aiText;
        out.scrollTop = out.scrollHeight;
      } else if (type === 'answer') {
        gotAnswer = true;
        if (ev.mode === 'retrieval') retrievalMode = true;
        finalAnswer = String(ev.content || '');
        state.aiText = finalAnswer || state.aiText;
        textEl.textContent = state.aiText;
      } else if (type === 'error') {
        gotError = String(ev.content || ev.error || ev.message || '审稿接口返回了错误');
      }
    }

    function finish() {
      state.aiBusy = false;
      state.aiAbort = null;
      btn.disabled = false;
      btn.textContent = '请 AI 挑刺';
      if (gotError) {
        renderAIError('审稿失败：' + gotError + '。规则核查结果不受影响。');
        return;
      }
      if (!state.aiText.trim()) {
        renderAIError('审稿接口没有返回内容。规则核查结果不受影响，可以稍后重试。');
        return;
      }
      setStreaming(false);
      if (retrievalMode) {
        meta.textContent = '服务端未配置模型 · 以下只是史料检索结果，不是 AI 审稿意见';
        textEl.classList.add('is-retrieval');
      } else {
        meta.textContent = 'AI 审稿 · 仅供参考，史实判断以馆藏依据为准';
      }
    }

    var headers = { 'Content-Type': 'application/json' };
    if (API_TOKEN) headers['X-API-Key'] = API_TOKEN;
    fetch('/api/agent/chat', {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({ message: buildAIPrompt(text, res), history: [] }),
      signal: controller ? controller.signal : undefined
    }).then(function (response) {
      if (response.status === 401) throw new Error('HTTP 401 未授权访问，请使用带访问令牌的链接');
      if (!response.ok) throw new Error('HTTP ' + response.status);
      if (!response.body || !response.body.getReader) {
        return response.text().then(function (all) {
          all.split(/\r?\n\r?\n/).forEach(function (chunk) { handleEvent(parseSSE(chunk)); });
        });
      }
      var reader = response.body.getReader();
      var decoder = new TextDecoder('utf-8');
      var buf = '';
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) {
            buf += decoder.decode();
            if (buf.trim()) {
              buf.split(/\r?\n\r?\n/).forEach(function (chunk) { handleEvent(parseSSE(chunk)); });
            }
            return;
          }
          buf += decoder.decode(r.value, { stream: true });
          var idx;
          while ((idx = buf.indexOf('\n\n')) >= 0) {
            var chunk = buf.slice(0, idx);
            buf = buf.slice(idx + 2);
            handleEvent(parseSSE(chunk));
          }
          return pump();
        });
      }
      return pump();
    }).then(finish).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      state.aiBusy = false;
      state.aiAbort = null;
      btn.disabled = false;
      btn.textContent = '请 AI 挑刺';
      renderAIError('连接不上审稿接口（' + (err && err.message ? err.message : '网络错误') + '）。如果正在本地预览或服务未配置模型，请用 python guide.py 启动服务后再试；规则核查结果不受影响。');
    });
  }

  /* ---------- 事件绑定 ---------- */
  function init() {
    renderSamples();
    bindTabs();
    renderMutation();
    renderRedteam();
    renderArchive();
    updateCount();

    statement.addEventListener('input', updateCount);
    statement.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runCheck();
      }
    });
    $('runBtn').addEventListener('click', function () { runCheck(); });
    $('clearBtn').addEventListener('click', clearAll);
    $('aiBtn').addEventListener('click', askAI);

    $('samples').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-sample]');
      if (!btn) return;
      var idx = Number(btn.getAttribute('data-sample'));
      var s = FC.decks.samples[idx];
      if (!s) return;
      setStatement(s.text);
      runCheck();
    });

    $('mutationGrid').addEventListener('click', function (e) {
      var stepBtn = e.target.closest('.mutation-step');
      if (!stepBtn) return;
      selectMutation(Number(stepBtn.getAttribute('data-step')));
    });
    $('mutationSend').addEventListener('click', sendMutation);

    $('redteamGrid').addEventListener('click', function (e) {
      var row = e.target.closest('[data-rt]');
      if (!row) return;
      runRedteam(row.getAttribute('data-rt'));
    });

    $('archiveList').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-arch]');
      if (!btn) return;
      sendArchive(Number(btn.getAttribute('data-arch')));
    });

    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-copy]');
      if (!btn) return;
      var value = btn.getAttribute('data-copy') || '';
      function ok() { showToast('已复制改写建议。'); }
      function fail() { showToast('复制失败，请手动选中改写文字。'); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value).then(ok).catch(function () {
          fallbackCopy(value) ? ok() : fail();
        });
      } else {
        fallbackCopy(value) ? ok() : fail();
      }
    });

    // 移动端目录
    var navToggle = $('navToggle');
    var topnav = $('topnav');
    if (navToggle && topnav) {
      navToggle.addEventListener('click', function () {
        var open = topnav.classList.toggle('is-open');
        navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      topnav.addEventListener('click', function (e) {
        if (e.target.closest('a')) {
          topnav.classList.remove('is-open');
          navToggle.setAttribute('aria-expanded', 'false');
        }
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && topnav.classList.contains('is-open')) {
          topnav.classList.remove('is-open');
          navToggle.setAttribute('aria-expanded', 'false');
          navToggle.focus();
        }
      });
    }
  }

  function fallbackCopy(value) {
    try {
      var ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();


/* ========== 省赛冲刺升级模块：时空路线图 + 核查留痕导出 + 实时体检 ========== */
(function () {
  function byId(id) { return document.getElementById(id); }

  function updateMetrics() {
    var box = byId('reportMetrics');
    var ta = byId('statement');
    var FC = window.FC;
    var rows = window.__ROWS__;
    if (!box || !ta || !FC || !rows) return;
    var text = ta.value.trim();
    if (!text) {
      box.innerHTML = '<span class="rm-pill">实时体检 · 请输入待核文本</span>';
      return;
    }
    var res = FC.check(text, rows);
    var claims = res.claims || [];
    var falseN = claims.filter(function (c) { return c.verdict === 'false'; }).length;
    var softN = claims.filter(function (c) { return c.verdict === 'partial' || c.verdict === 'warn' || c.verdict === 'caution'; }).length;
    var okN = claims.filter(function (c) { return c.verdict === 'true'; }).length;
    var score = claims.length ? Math.round(((claims.length - falseN - softN * 0.5) / claims.length) * 100) : 100;
    if (score < 0) score = 0;

    var pills = [];
    pills.push('<span class="rm-pill ' + (score >= 85 ? 'is-ok' : (score >= 50 ? 'is-warn' : 'is-bad')) + '">严谨度评分 ' + score + '/100</span>');
    pills.push('<span class="rm-pill">共 ' + claims.length + ' 句</span>');
    if (falseN) pills.push('<span class="rm-pill is-bad">与史料不符 ' + falseN + '</span>');
    if (softN) pills.push('<span class="rm-pill is-warn">需收紧 ' + softN + '</span>');
    if (okN) pills.push('<span class="rm-pill is-ok">与馆藏一致 ' + okN + '</span>');
    box.innerHTML = pills.join('');
  }

  function buildMarkdownReport() {
    var ta = byId('statement');
    var FC = window.FC;
    var rows = window.__ROWS__;
    if (!ta || !FC || !rows) return '';
    var text = ta.value.trim();
    var res = FC.check(text, rows);
    var now = new Date().toLocaleString('zh-CN');
    var verdictMap = {
      'false': '与史料不符',
      'partial': '表述需收紧',
      'caution': '表述需收紧',
      'warn': '表述需收紧',
      'true': '与馆藏记载一致',
      'unknown': '馆藏未覆盖'
    };
    var lines = [
      '# 《赓续·长征》史料核查留痕报告单',
      '',
      '- **核查时间**：' + now,
      '- **对照馆藏**：17 站公开党史资料（1934.10 瑞金 — 1936.10 会宁与将台堡）',
      '- **AI 内容标识**：本报告由本地规则引擎对照馆藏生成；若附在线审稿意见，含 AI 生成内容，发布前须人工复核。',
      '',
      '## 待核原文',
      '',
      '> ' + text.replace(/\n/g, '\n> '),
      '',
      '## 逐句核查明细',
      ''
    ];
    (res.claims || []).forEach(function (c, i) {
      lines.push('### 第 ' + (i + 1) + ' 句 · ' + (verdictMap[c.verdict] || c.verdict));
      lines.push('- **原句**：' + c.text);
      if (c.problems && c.problems.length) {
        lines.push('- **问题定位**：' + c.problems.map(function (p) { return '[' + p.type + '] ' + p.detail; }).join('；'));
      }
      if (c.rewrite) {
        lines.push('- **建议最小改写**：' + c.rewrite);
      }
      if (c.evidence && c.evidence.length) {
        var srcs = c.evidence.map(function (id) {
          var r = rows[id];
          return r ? (r[0] + '（' + r[1] + '）：' + r[7] + ' ' + r[8]) : '';
        }).filter(Boolean);
        lines.push('- **馆藏出处**：' + srcs.join(' | '));
      }
      lines.push('');
    });
    lines.push('---');
    lines.push('**复核签章**：＿＿＿＿＿＿＿＿　　**日期**：＿＿＿＿年＿＿月＿＿日');
    return lines.join('\n');
  }

  function downloadMd() {
    var md = buildMarkdownReport();
    if (!md) return;
    var blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = '赓续长征-史料核查留痕单.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function renderRouteMap() {
    var svg = byId('routeMapSvg');
    var rows = window.__ROWS__;
    if (!svg || !rows || !rows.length) return;
    var activeIdx = 15; // 默认高亮 吴起镇

    function draw() {
      var pts = rows.map(function (r) { return [r[9], r[10]]; });
      var poly = pts.map(function (p) { return p[0] + ',' + p[1]; }).join(' ');
      var parts = [];
      parts.push('<defs><linearGradient id="lmGrad" x1="0%" y1="100%" x2="100%" y2="0%"><stop offset="0%" stop-color="#8d221b"/><stop offset="100%" stop-color="#c39a58"/></linearGradient></defs>');
      parts.push('<polyline points="' + poly + '" fill="none" stroke="url(#lmGrad)" stroke-width="2.6" stroke-dasharray="6 4" opacity="0.82"/>');

      rows.forEach(function (r, idx) {
        var x = r[9], y = r[10];
        var isWuqi = idx === 15;
        var isHuining = idx === 16;
        var isActive = idx === activeIdx;
        var fill = isHuining ? '#b23228' : (isWuqi ? '#a2671b' : '#334037');
        parts.push('<g class="rm-node" data-idx="' + idx + '" tabindex="0" role="button" aria-label="' + r[0] + ' ' + r[1] + '">');
        if (isWuqi || isHuining || isActive) {
          parts.push('<circle cx="' + x + '" cy="' + y + '" r="' + (isActive ? 13 : 10) + '" fill="none" stroke="' + fill + '" stroke-width="1.5" stroke-dasharray="' + (isActive ? 'none' : '3 2') + '" opacity="0.65"/>');
        }
        parts.push('<circle class="dot-main" cx="' + x + '" cy="' + y + '" r="' + (isWuqi || isHuining ? 6 : 4.2) + '" fill="' + fill + '" stroke="#fbf8f0" stroke-width="1.8"/>');
        if (idx === 0 || idx === 1 || idx === 5 || idx === 6 || idx === 7 || idx === 15 || idx === 16 || isActive) {
          var dy = (idx === 15) ? -12 : ((idx === 6) ? 16 : -10);
          parts.push('<text x="' + x + '" y="' + (y + dy) + '" text-anchor="middle" font-size="11" font-weight="' + (isWuqi || isHuining || isActive ? '700' : '500') + '" fill="#1c2620">' + r[0] + '</text>');
        }
        parts.push('</g>');
      });
      svg.innerHTML = parts.join('');
    }

    function select(idx) {
      activeIdx = idx;
      var r = rows[idx];
      if (!r) return;
      var t = byId('riTitle'), b = byId('riBody'), btn = byId('riSendBtn');
      if (t) t.textContent = r[0] + ' · ' + r[1];
      if (b) b.textContent = r[3];
      if (btn) btn.setAttribute('data-stmt', r[5] ? (r[1].replace('.', '年') + '月，' + r[5] + '。') : r[3]);
      draw();
    }

    svg.addEventListener('click', function (e) {
      var g = e.target.closest('.rm-node');
      if (g) select(Number(g.getAttribute('data-idx')));
    });

    var sendBtn = byId('riSendBtn');
    if (sendBtn) {
      sendBtn.addEventListener('click', function () {
        var ta = byId('statement');
        var runBtn = byId('runBtn');
        var stmt = sendBtn.getAttribute('data-stmt') || (rows[activeIdx] ? rows[activeIdx][3] : '');
        if (ta) {
          ta.value = stmt;
          ta.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (runBtn) runBtn.click();
          setTimeout(updateMetrics, 80);
        }
      });
    }

    select(15);
  }

  function boot() {
    updateMetrics();
    renderRouteMap();
    var runBtn = byId('runBtn');
    var clearBtn = byId('clearBtn');
    var ta = byId('statement');
    var exportBtn = byId('exportMdBtn');
    var printBtn = byId('printReportBtn');
    if (runBtn) runBtn.addEventListener('click', function () { setTimeout(updateMetrics, 50); });
    if (clearBtn) clearBtn.addEventListener('click', function () { setTimeout(updateMetrics, 50); });
    if (ta) ta.addEventListener('input', updateMetrics);
    if (exportBtn) exportBtn.addEventListener('click', downloadMd);
    if (printBtn) printBtn.addEventListener('click', function () { window.print(); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 60); });
  } else {
    setTimeout(boot, 60);
  }
})();


/* ========== 省赛终极打磨：17站自动播放 + 校园宣传稿一键体检示例 ========== */
(function () {
  function byId(id) { return document.getElementById(id); }

  function bindExtras() {
    var demoBtn = byId('demoArticleBtn');
    if (demoBtn) {
      demoBtn.addEventListener('click', function () {
        var ta = byId('statement');
        var runBtn = byId('runBtn');
        if (!ta) return;
        ta.value = [
          '1934年10月10日，中央红军离开瑞金踏上征途。',
          '1935年，红军三大主力在吴起镇会师，长征胜利结束。',
          '1935年5月下旬，红军渡过大渡河、飞夺泸定桥。',
          '1936年10月，红军三大主力在会宁和将台堡会师。'
        ].join('\n');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        if (runBtn) runBtn.click();
        ta.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }

    var playBtn = byId('riPlayBtn');
    var timer = null;
    var curIdx = 0;
    if (playBtn) {
      playBtn.addEventListener('click', function () {
        if (timer) {
          clearInterval(timer);
          timer = null;
          playBtn.textContent = '自动播放行程';
          return;
        }
        var svg = byId('routeMapSvg');
        var rows = window.__ROWS__ || [];
        if (!svg || !rows.length) return;
        playBtn.textContent = '暂停播放';
        curIdx = 0;
        function step() {
          var nodes = svg.querySelectorAll('.rm-node');
          if (nodes[curIdx]) {
            nodes[curIdx].dispatchEvent(new MouseEvent('click', { bubbles: true }));
          }
          curIdx++;
          if (curIdx >= rows.length) {
            clearInterval(timer);
            timer = null;
            playBtn.textContent = '重新播放行程';
          }
        }
        step();
        timer = setInterval(step, 1400);
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindExtras);
  } else {
    bindExtras();
  }
})();


/* ========== 国赛冲刺升级：流水线实时耗时测量 ========== */
(function () {
  function measureRun() {
    var ta = document.getElementById('statement');
    var el = document.getElementById('pipelineTime');
    if (!ta || !el || !window.FC || !window.__ROWS__) return;
    var text = ta.value.trim();
    if (!text) { el.textContent = '等待输入'; return; }
    var t0 = performance.now();
    var res = window.FC.check(text, window.__ROWS__);
    var dt = (performance.now() - t0).toFixed(2);
    el.textContent = '共 ' + (res.claims || []).length + ' 句 · ' + dt + ' ms';
  }
  document.addEventListener('DOMContentLoaded', function () {
    setTimeout(measureRun, 120);
    var rb = document.getElementById('runBtn');
    var da = document.getElementById('demoArticleBtn');
    if (rb) rb.addEventListener('click', function () { setTimeout(measureRun, 30); });
    if (da) da.addEventListener('click', function () { setTimeout(measureRun, 40); });
  });
})();
