"""Bounded evidence checks for the exhibition. No remote searches."""
import re
import json
from pathlib import Path

rows = json.loads(Path(__file__).with_name('史料.json').read_text(encoding='utf-8'))
names = [r[0] for r in rows]
pair = [names.index('吴起镇'),names.index('会宁与将台堡')]
aliases = dict(zip(names,[
'瑞金|1934年10月|战略转移','遵义会议|(?<!重返)遵义(?!城)','(?<!二渡)赤水|丙安|四渡','二渡赤水|太平渡|二郎滩','重返遵义|重入遵义',
'皎平|金沙江|地图|龙街|洪门|三个渡口|备选渡口','泸定|大渡河','夹金|雪山|宝兴|硗碛|三次','达维','两河口','沙窝','俄界','腊子口','哈达铺','榜罗','吴起|陕北|1935年10月','会宁|将台堡|三大主力|90周年|1936']))
def mentions(text):
    found=[]
    for i,n in enumerate(names):
        m=re.search(aliases[n],text)
        if m: found.append((m.start(),i))
    ids=[i for _,i in sorted(found)]
    if len(ids)>1 and pair[1] in ids and not re.search('会宁|将台堡|三大主力|90周年|会师',text):
        # 仅凭“1936”命中会宁站、文中却无会师主体时，不应掩盖吴起镇等单站日期冲突。
        ids.remove(pair[1])
    return ids

# 句尾求证后缀只修饰“是否要核对”，否定不了陈述本身；先剥离再核验。
META_TAIL = re.compile(
    r'[，,、\s]*(?:'
    r'(?:请|帮忙|帮我)?(?:判断|核对|核查|辨析|区分|看看|检查一下)(?:一下)?'
    r'(?:这(?:一|句|个|段)?(?:说法|表述|句子|内容))?'
    r'(?:是否(?:准确|正确|错误|有误|属实)|对不对|对吗|是不是|错在哪里|错在何处)?'
    r'|(?:这(?:一|句|个|段)?(?:说法|表述|句子|内容))?'
    r'(?:是否(?:准确|正确|错误|有误|属实)|是不是(?:准确|正确|错误|对的|错的)|对不对|对吗|没错吧|不是吗|不能算错|算不算错|有误吗|错误吗|准确吗|正确吗|属实吗|错了吗|是不是错的|吗|呢|吧)'
    r'|(?:请)?(?:区分|判断)(?:是否|是不是|有无)(?:错误|有误|准确|正确)'
    r')'
)
NEGATION = re.compile(
    r'(?:并非|不是|不在|并未|没有|未曾|不曾|而非|不能说|不应说)[^，。；]{0,10}'
    r'(?:三大主力|中央红军|红军|吴起镇|吴起|会宁|将台堡|泸定桥|金沙江|大渡河|夹金山|瑞金|沙窝|达维|首次|所有|每位|全体|1935|1936)'
)

def strip_meta_query(text):
    """剥离句尾求证后缀；保留原始陈述用于事实核验，不因疑问/否定词关闭规则。"""
    original = str(text or '').strip()
    s = original.rstrip('？?！!。').strip()
    for _ in range(4):
        m = META_TAIL.search(s)
        if not m or m.start() == 0:
            break
        s = s[:m.start()].rstrip('，,、 \t').strip()
    return s or original

def is_negation(text):
    """仅对明确否定错误说法的句子做窄豁免，不豁免「……，是否准确」。"""
    return bool(NEGATION.search(strip_meta_query(text)))

def audit(text):
    notes=[]
    clean=strip_meta_query(text)
    ids=set(mentions(clean))
    for clause in re.split(r'[。！？；\n]',clean):
        hits=mentions(clause)
        if not hits: continue
        dates=re.findall(r'(19\d\d)\s*年(?:\s*(\d{1,2})\s*月)?',clause)
        if len(hits)==1 and not is_negation(clause) and not re.search('纪念|周年|之前|之后',clause):
            for y,m in dates:
                year,month=rows[hits[0]][1].split('.')
                if y!=year or (m and int(m)!=int(month)):
                    notes.append(names[hits[0]]+'的展陈节点为'+year+'年'+str(int(month))+'月，请核对是否指同一事件。')
        if is_negation(clause): continue
        if '瑞金' in clause and re.search(r'所有|全体|全部|各路|每支',clause) and re.search(r'出发|启程|战略转移',clause):
            notes.append('瑞金出发的记录只指中央红军主力，不能推及所有红军同日启程。')
        if '沙窝' in clause and re.search(r'首次|第一次|最先提出',clause):
            notes.append('沙窝会议是重申两河口会议确定的战略方针，不是首次提出。')
        if '三大主力' in clause and ('会师' in clause or '到达' in clause) and ('吴起' in clause or '1935' in clause) and '1936' not in clause:
            ids.update(pair)
            notes.append('三大主力会师对应1936年10月。1935年10月到达吴起镇的是中央红军。')
        if '吴起' in clause and '三大主力' in clause and ('会师' in clause or '到达' in clause) and '1936' in clause and '会宁' not in clause and '将台堡' not in clause:
            ids.update(pair)
            notes.append('吴起镇对应1935年10月中央红军到达；1936年10月三大主力会师在会宁与将台堡。')
        if '泸定桥' in clause and re.search('金沙江上|泸定桥位于金沙江',clause):
            notes.append('泸定桥跨越大渡河，请核对河名。')
        if '夹金山' in clause and re.search('所有|每位|全体',clause) and re.search('三次|3次',clause):
            notes.append('三次翻越的记载仅涉及部分战士，不能推及全体。')
        if '丙安' in clause and re.search('四次|四渡赤水',clause) and not re.search('序幕|开始|拉开|首次|第一次|第一渡|其中一次',clause):
            notes.append('丙安渡口是四渡赤水的序幕；四次渡河并非都在同一渡口。')
        if '达维' in clause and '会师' in clause and not re.search('前锋|先头|前卫',clause):
            notes.append('达维会师的是红一、红四方面军的前锋部队；写“会师”时应保留前锋限定。')
        if '吴起' in clause and '红军' in clause and not re.search('中央红军|红一方面军|三大主力|陕北红军|部分红军|先头',clause):
            notes.append('1935年10月到达陕北吴起镇的是中央红军；只写“红军”会扩大主体范围。')
        if '二渡赤水' in clause and re.search('19日|十九日',clause) and re.search('结束|完成|全部|截止',clause):
            notes.append('19日见于记载，但两文不能共同证明当日全部结束。')
        if '泸定桥' in clause and re.search('泸定桥.*金沙江|金沙江.*泸定桥',clause) and '大渡河' not in clause and '渡过' not in clause:
            notes.append('核对河名。泸定桥对应大渡河。')
    return sorted(ids),list(dict.fromkeys(notes))

def assess(name,text):
    ids,flags=audit(text)
    if name=='analyze_timeline':
        seq=mentions(text)
        ids=sorted(seq) if seq else list(range(len(rows)))
        lines=[rows[i][1]+'　'+names[i]+' · '+rows[i][2] for i in ids]
        if len(seq)>1:
            errors=[names[a]+'与'+names[b] for a,b in zip(seq,seq[1:]) if a>b and rows[a][1]!=rows[b][1]]
            lines.insert(0,'按首次提及顺序，以下节点跨月倒序（倒叙可保留）'+'、'.join(errors) if errors else '所提节点未发现跨月倒序。同月先后请查原文。')
        elif seq: lines.insert(0,'只匹配一站，至少需要两站才能比较。')
        else: lines.insert(0,'未指定可识别节点，列出全展时间线。')
    elif name=='evaluate_draft':
        ids=sorted(set(ids+pair))
        parts=[s.strip() for s in text.splitlines() if s.strip()]
        checks=[
        ('标题与导语分行',len(parts)>1),
        ('1935年、中央红军与吴起镇同句出现',any(all(k in s for k in ('1935','中央红军','吴起')) for s in re.split('[。；\n]',text))),
        ('1936年、三大主力与会师同句出现',any(all(k in s for k in ('1936','三大主力','会师')) for s in re.split('[。；\n]',text))),
        ('交代会宁和将台堡',all(k in text for k in ('会宁','将台堡')))]
        lines=['稿件要素检查（只检查是否提及，不代表史实正确）']+[('已见 · ' if ok else '待补 · ')+k for k,ok in checks]+['待核 · '+x for x in flags]
        lines.append('请逐句核对时间与部队的对应关系，并保留两条出处。')
    else:
        lines=(['发现疑点，请对照原文']+flags if flags else ['匹配到相关记录，未发现预设冲突。其余细节仍需核实。'] if ids else ['展厅资料不足，无法判断。请补充节点名或查阅其他来源。'])
    if name!='analyze_timeline':
        lines.extend(names[i]+' · '+rows[i][3] for i in ids)
    return {'ids':ids,'analysis':'\n'.join(lines),'flags':flags}

tools={'verify_fact':'核对历史陈述中的时间、主体和地点，给出证据与疑点','analyze_timeline':'将提及的节点按年代排列，分析跨月倒序','evaluate_draft':'评价校刊标题与导语的结构、时间、主体及地点，列出待补项'}

