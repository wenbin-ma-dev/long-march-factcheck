"""Editorial comparison cards, indexed by event name. All notes are paraphrases."""
import re
from research import names, rows, pair, audit, strip_meta_query, is_negation, normalize_zh_dates, false_negation_flags

sources = {
 '史':('工信部网站 · 遵义会议和红军长征的胜利','https://www.miit.gov.cn/ztzl/rdzt/dsxxjyzl/xxzl/art/2021/art_a43d76bc5e694806889c07fc36ec6adc.html'),
 '黔':('上海党史网 · 中央红军长征在贵州','https://www.ccphistory.org.cn/shds/dsxx/content/6d5388e8-3ad2-4bb1-b8f2-356634fd37aa.html'),
 '瑞':('国防部 · 瑞金红星','https://www.mod.gov.cn/gfbw/gfjy_index/16436531.html'),
 '沙':('国防部 · “长征”一词的由来与定型','https://www.mod.gov.cn/gfbw/gfjy_index/16491659.html')
}
# Article, second account, shared scope, limitations, shared days for the event
cards={
 '瑞金':('瑞','中央红军主力于1934年10月10日从瑞金出发，开始战略转移。','1934年10月10日，瑞金与中央红军出发相关。','不能推及全部红军同日启程。',[10]),
 '遵义':('史','1935年1月15日至17日在遵义举行政治局扩大会议。','遵义会议在1935年1月15日至17日举行。','同城2月的战事需另查重返遵义。',[15,16,17]),
 '赤水':('黔','1月29日，主力从元厚、土城等处向川南渡河。','1935年1月发生首次渡赤水行动。','两文所举渡口不同。不能把某一处说成唯一渡口。',[]),
 '二渡赤水':('黔','文章具体记述了2月18、19日从九溪口、太平渡、二郎滩等地渡河。','1935年2月，太平渡、二郎滩与二渡赤水有关。','一文记18至21日，另一文详记18、19日。两者记述跨度不同，不能据此认定19日结束。',[18,19]),
 '重返遵义':('黔','2月28日重新占领遵义城，并控制周围高地。','1935年2月28日重返遵义。','不能把重返时间写成会议召开时间。',[28]),
 '皎平渡':('史','红军在5月上旬向北渡过金沙江。','1935年5月上旬渡金沙江。','皎平渡、备选渡口和具体日程来自第一篇，第二篇只支持月份和河名。',[]),
 '泸定桥':('史','1935年5月下旬，红军强渡大渡河并飞夺泸定桥。','1935年5月下旬，大渡河与飞夺泸定桥。','勿将此前渡金沙江的地点移到泸定桥。',[]),
 '夹金山':('史','渡大渡河后翻越长征途中的第一座大雪山夹金山。','夹金山是这段长征历程中翻越的第一座大雪山。','第二篇未给出三次翻越的人数范围，不能推及全体。',[]),
 '达维':('史','6月12日中央红军先头部队在达维与红四方面军部队会合。','1935年6月12日，两支队伍在达维会合。','注意前锋部队的范围，勿与1936年三大主力会师混淆。',[12]),
 '两河口':('史','6月26日在两河口召开政治局会议。','1935年6月26日，会议地点为两河口。','开会日期不代表会议只持续一天。',[26]),
 '沙窝':('沙','1935年8月4日至6日在沙窝开会，讨论两军会合后的形势与任务。','1935年8月上旬举行沙窝会议。','具体起止日由第二篇补充；沙窝会议为重申两河口方针，勿写成首次提出。',[]),
 '俄界':('史','9月12日中共中央政治局在甘肃迭部俄界召开扩大会议。','1935年9月12日在甘肃迭部俄界开会。','后续部队行程需另查腊子口等站。',[12]),
 '腊子口':('史','文章将突破腊子口记在9月17日，随后行军至哈达铺。','1935年9月突破腊子口，在到达哈达铺之前。','精确日期来自第二篇。',[]),
 '哈达铺':('史','突破腊子口后，文章接着记载了占领哈达铺。','1935年9月，腊子口在前，哈达铺在后。','不能把先头部队日期直接当成全军到达日。',[]),
 '榜罗镇':('史','9月27日在榜罗镇开会，决定前往陕北。','1935年9月下旬，榜罗镇会议决定向陕北发展。','作出决定和到达陕北是两件事。',[]),
 '吴起镇':('史','1935年10月19日，陕甘支队抵达陕北吴起镇。','1935年10月19日抵达吴起镇。','两文分别用中央红军和陕甘支队指称相关部队，不能改写成三大主力在此会师。',[19]),
 '会宁与将台堡':('史','1936年10月红四方面军在会宁与红一方面军会合，22日红二方面军指挥部在将台堡与红一方面军会合。','1936年10月，红军在会宁、将台堡等地先后会师。','22日对应将台堡，不能用一个日期或一处地点概括全部会师。',[22])
}

def card(i):
    row=rows[i]
    key,second,shared,limit,days=cards[row[0]]
    articles=[dict(title=t,url=u,note=n) for t,u,n in
              [(row[7],row[8],row[3]),(*sources[key],second)]]
    articles=list({a['url']:a for a in articles}.values())
    return dict(id=i,name=row[0],articles=articles,shared=shared if len(articles)>1 else '仅有一篇可用资料',limit=limit)

def target_ids(text):
    # Avoid inferring a location from a year, river, generic word or number alone.
    text=re.sub(r'19\d\d年?\s*(?:\d{1,2}月)?','',text)
    pats=['瑞金','(?<!重返)(?<!重入)遵义','(?<!二渡)赤水|丙安','二渡赤水|太平渡|二郎滩','重返遵义|重入遵义',
          '皎平渡|金沙江','泸定|大渡河','夹金山','达维','两河口','沙窝','俄界','腊子口','哈达铺','榜罗','吴起','会宁|将台堡|三大主力']
    matches=[(m.start(),i) for i,p in enumerate(pats) if (m:=re.search(p,text))]
    if re.search('泸定桥',text) and '皎平' not in text and '渡过金沙江' not in text:
        matches=[m for m in matches if m[1]!=5]
    return [i for _,i in sorted(matches)]

def split_claims(text):
    """与前端 core.js v5.2 对齐：拆句并拆分连接词引导的复合多事件句。"""
    base = [s.strip() for s in re.split(r'[。；！？!?;\n]+', str(text or '')) if s.strip()]
    out = []
    conn = re.compile(r'[，,、]?\s*(?:随后|接着|而后|此后|与此同时|并随后)')
    for seg in base:
        parts = [re.sub(r'^[，,、\s]+|[，,、\s]+$', '', p).strip() for p in conn.split(seg)]
        parts = [p for p in parts if p]
        if len(parts) > 1 and all(target_ids(p) or re.search(r'(?:\d{4}年|[一二三四五六七八九零〇]{4}年)', p) for p in parts):
            out.extend(parts)
        else:
            out.append(seg)
    return out

def _has_substantive_support(claim, ids, neg, false_neg):
    """与前端 core.js v5.2 一致的 Fail-Closed 严格证据蕴含门禁。"""
    if not ids:
        return False
    if neg and not false_neg:
        return True
    combined = normalize_zh_dates(' '.join(
        ' '.join(str(x) for x in (rows[i][0], rows[i][1], rows[i][2], rows[i][3], rows[i][5] if len(rows[i]) > 5 else ''))
        for i in ids
    ))
    qty_re = re.compile(r'([一二三四五六七八九十百千万两\d]+(?:架|门|辆|艘|挺|支|发|枚|人|名|位|万|千|百|天|夜|次|倍|公里|里))')
    for q in qty_re.findall(claim):
        if q not in combined and not re.match(r'^(?:一次|首次|三次|二次|四次|两次|第一)', q):
            return False
    def _strip_bg(s):
        s = re.sub(r'\d{4}年|\d{1,2}月|\d{1,2}日|上旬|中旬|下旬', '', s)
        s = re.sub(r'[，。；、：？！“”‘’（）()《》\s]+', '', s)
        return re.sub(r'(?:的|了|着|过|在|于|从|到|向|往|与|和|及|并|是|为|有|被|把|将|也|又|仍|再|正|已|曾|就|都|而|之|其|此|后|前|时|处|等|中|上|下|里|外|所|个|座|条|支|段|次|这|那|这里|那里|至)', '', s)
    stripped = _strip_bg(claim)
    combined_bg = _strip_bg(combined)
    if len(stripped) < 4:
        return False
    bigrams = [stripped[k:k+2] for k in range(len(stripped) - 1)]
    hit = sum(1 for bg in bigrams if bg in combined or bg in combined_bg)
    coverage = (hit / len(bigrams)) if bigrams else 0.0
    anchors = ('离开','出发','会议','开会','召开','扩大会议','抢渡','渡过','再渡','重入','重返','金沙江','大渡河','飞夺','翻越','雪山','会师','会合','北上','突破','到达','抵达','占领','方针','重申','落脚','胜利结束','长征')
    has_anchor = any(a in claim and a in combined for a in anchors)
    return has_anchor and coverage >= 0.72

def compare_fields(sentence,ids):
    claim=normalize_zh_dates(strip_meta_query(sentence))
    if len(ids)!=1 or is_negation(claim):
        return []
    i=ids[0]
    event=names[i]
    values=[]
    for year,month,day in re.findall(r'(19\d\d)\s*年(?:\s*(\d{1,2})\s*月(?:\s*(\d{1,2})\s*日)?)?',claim):
        y,m=rows[i][1].split('.')
        if year!=y or month and int(month)!=int(m):
            values.append('年月与该站不符')
        elif day and int(day) not in cards[event][4]:
            values.append('具体日未获两文共同确认')
        elif event=='夹金山':
            values.append('月份只见于第一篇')
        else:
            values.append('年月与该站相符' if not day else '该日见于两篇相关记载')
    return list(dict.fromkeys(values))

def crosscheck(text):
    parts=split_claims(text)
    if len(parts)>12: raise ValueError('请将材料分为每次不超过12句。')
    results=[]
    for sentence in parts:
        claim=normalize_zh_dates(strip_meta_query(sentence))
        ids=target_ids(claim)
        flags=[]
        neg=is_negation(claim)
        false_neg=False
        if re.search('1935.*1936|1936.*1935',claim) and not ids and '长征' in claim:
            ids=pair.copy()
        if '三大主力' in claim and '会师' in claim and ('1935' in claim or '吴起' in claim) and '达维' not in claim:
            ids=sorted(set(ids+pair))
        if ids and neg:
            fn_flags, fn_ids = false_negation_flags(claim)
            if fn_flags:
                flags.extend(fn_flags)
                ids=sorted(set(ids+fn_ids))
                false_neg=True
        if ids and not neg:
            au_ids, au_flags = audit(claim)
            flags=[f for f in au_flags if '展陈节点' not in f]
            ids=sorted(set(ids+au_ids))
            dates=re.findall(r'(19\d\d)\s*年(?:\s*(\d{1,2})\s*月(?:\s*(\d{1,2})\s*日)?)?',claim)
            if len(ids)==1:
                i=ids[0];year,month=map(int,rows[i][1].split('.'))
                days=cards[names[i]][4]
                for y,m,d in dates:
                    if int(y)!=year or (m and int(m)!=month):
                        flags.append(f'{names[i]}本展事件为{year}年{month}月，请核实事件和年月。')
                    elif d and days and int(d) not in days and i not in (3,16):
                        flags.append('所写日期与该站共同记载的日期不同，请核实是否同一事件。')
            if not any('河名' in f or '跨越大渡河' in f for f in flags) and re.search('泸定桥.*金沙江|金沙江.*泸定桥',claim) and '大渡河' not in claim and '渡过' not in claim:
                flags.append('核对河名。泸定桥对应大渡河。')
            if '吴起' in claim and '三大主力' in claim and '会师' in claim and '1936' not in claim and not flags:
                flags.append('请区分吴起镇与三大主力会师地点。')
            if '二渡赤水' in claim and re.search('19日|十九日',claim) and re.search('结束|完成|全部|截止',claim):
                flags.append('19日见于记载，但两文不能共同证明当日全部结束。')
            if '吴起' in claim and '1936' in claim and '1935' not in claim and '会师' in claim and '会宁' not in claim and '将台堡' not in claim:
                flags.append('吴起镇记录对应1935年，1936年会师须核对会宁、将台堡。')
            if '达维' in claim and '三大主力' in claim and '会师' in claim:
                flags.append('达维是前锋部队会合，不能写成三大主力会师。')
            if re.search('先.*(再|后|然后)|→',claim):
                if any(rows[x][1]>rows[y][1] for x,y in zip(ids,ids[1:])):
                    flags.append('所述先后关系与展厅记载的月份不符。')
        flags=list(dict.fromkeys(flags))
        if flags:
            soft_only = all(('不应省略' in f or '应保留前锋限定' in f or '只写“红军”' in f or '序幕' in f) for f in flags)
            status='表述需收紧' if soft_only else '待纠正或复核'
        elif ids and _has_substantive_support(claim, ids, neg, false_neg):
            status='与馆藏记载一致'
        else:
            status='证据不足 · 馆藏未覆盖'
        results.append(dict(text=sentence,ids=ids,fields=compare_fields(sentence,ids),flags=flags,status=status))
    ids=sorted({i for c in results for i in c['ids']})
    return dict(ids=ids,claims=results,evidence=[card(i) for i in ids])

