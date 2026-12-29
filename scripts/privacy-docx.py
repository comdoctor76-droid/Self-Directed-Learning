# 개인정보 문구(auth/privacy-text.js)를 워드 문서로 만든다. node 가 필요하다.
# python3 scripts/privacy-docx.py auth/privacy-text.js 결과.docx
import json, subprocess, sys, zipfile
from xml.sax.saxutils import escape
src, out = sys.argv[1:3]
P = json.loads(subprocess.check_output(['node', '-e', '''global.window={};require(require("path").resolve(process.argv[1]));const P=window.PRIVACY,f=r=>r.map(x=>[x[0],P.fill(x[1])]);
process.stdout.write(JSON.stringify({ver:P.ver,draft:P.draft,items:P.items.map(i=>({req:i.required,title:i.title,check:i.check,rows:f(i.rows)})),more:f(P.more)}))''', src]))
FONT = '<w:rFonts w:ascii="Malgun Gothic" w:hAnsi="Malgun Gothic" w:eastAsia="맑은 고딕" w:cs="Malgun Gothic"/>'
W = 9638; A = 2300
def run(t, b=False, c=None):
    s = ''
    for i, part in enumerate(t.replace(']', '[').split('[')) if '[확인 필요' in t else [(0, t)]:      # 채울 곳은 노란색으로
        hot = '[확인 필요' in t and i % 2 == 1
        if not part: continue
        pr = '<w:b/>' if b or hot else ''
        pr += f'<w:color w:val="{c}"/>' if c else ''
        pr += '<w:highlight w:val="yellow"/>' if hot else ''
        s += f'<w:r><w:rPr>{pr}</w:rPr><w:t xml:space="preserve">{escape("[" + part + "]" if hot else part)}</w:t></w:r>'
    return s
def p(t, style=None, **k):
    return f'<w:p><w:pPr>{f"""<w:pStyle w:val="{style}"/>""" if style else ""}</w:pPr>{run(t, **k)}</w:p>'
def cell(w, t, head):
    fill = '<w:shd w:val="clear" w:color="auto" w:fill="F3EEE7"/>' if head else ''
    return f'<w:tc><w:tcPr><w:tcW w:w="{w}" w:type="dxa"/>{fill}</w:tcPr>' + ''.join(p(x, 'Cell', b=head) for x in t.split('\n')) + '</w:tc>'
def table(rows):
    bd = ''.join(f'<w:{s} w:val="single" w:sz="4" w:space="0" w:color="B9B0A5"/>' for s in ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'])
    return (f'<w:tbl><w:tblPr><w:tblW w:w="{W}" w:type="dxa"/><w:tblBorders>{bd}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr>'
            f'<w:tblGrid><w:gridCol w:w="{A}"/><w:gridCol w:w="{W - A}"/></w:tblGrid>' +
            ''.join(f'<w:tr><w:trPr><w:cantSplit/></w:trPr>{cell(A, a, True)}{cell(W - A, b, False)}</w:tr>' for a, b in rows) + '</w:tbl>')
b = [p('개인정보 수집·이용 동의서와 처리 안내', 'Title'), p('스스로 학습하기, 하이플래너 소득계산기 공통 로그인 · 문구 버전 ' + P['ver'], 'Sub')]
if P['draft']: b.append(p('초안입니다. 노란색 부분은 회사 개인정보 담당 부서의 확인을 받아 채웁니다.', c='C94F0A', b=True))
b.append(p('1. 동의서', 'Heading1'))
b.append(p('처음 로그인할 때 화면에 나오는 내용입니다. [필수] 두 가지에 동의해야 로그인할 수 있고, [선택]은 동의하지 않아도 이용에 차이가 없습니다.'.replace('[', '').replace(']', '')))
for i in P['items']:
    b += [p(('(필수) ' if i['req'] else '(선택) ') + i['title'], 'Heading2'), table(i['rows']), p('□ ' + i['check'] + (' (필수)' if i['req'] else ' (선택)'), 'Check', b=True)]
b += [p('2. 개인정보 처리 안내', 'Heading1'), p('로그인 화면의 ‘개인정보 안내’에서 언제든 볼 수 있는 내용입니다.'), table(P['more'])]
if P['draft']:
    b += [p('담당 부서 확인 사항', 'Heading1'), p('아래 표는 검토용이며, 확정한 문서에서는 뺍니다.'), table([
        ['① 처리자 명칭', '‘개인정보를 처리하는 곳’에 적을 정확한 명칭 (회사, 지역단, 개인 가운데 누구인지)'],
        ['② 보호책임자', '개인정보 보호책임자 또는 담당 부서와 연락처'],
        ['③ 국외 이전', '명단과 기록은 서울에 보관하고 접속 기록(IP 등)만 해외 회사에 남습니다. 이 경우 별도 동의로 받을지, 처리 안내에 알리는 것으로 충분한지 (개인정보 보호법 제28조의8)'],
        ['④ Google 계약 당사자', 'Google Cloud 결제 정보에 나오는 계약 당사자 이름을 그대로 적어야 하는지'],
        ['⑤ 자료 보관 승인', '직원·플래너 명단과 영업지원기준 개정(안) 내용을 Google 서울 서버에 보관하는 것에 대한 승인']])]
def style(i, n, size, extra='', rpr='', base=True):
    return f'<w:style w:type="paragraph" w:styleId="{i}"><w:name w:val="{n}"/>{"""<w:basedOn w:val="Normal"/>""" if base else ""}<w:qFormat/><w:pPr>{extra}</w:pPr><w:rPr>{rpr}<w:sz w:val="{size}"/><w:szCs w:val="{size}"/></w:rPr></w:style>'
INK = '<w:color w:val="1A2744"/>'
styles = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>{FONT}<w:sz w:val="21"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:wordWrap w:val="1"/><w:spacing w:before="0" w:after="100" w:line="300" w:lineRule="auto"/></w:pPr></w:style>''' + \
 style('Title', 'Title', 38, '<w:spacing w:before="0" w:after="60"/>', '<w:b/>' + INK) + style('Sub', 'Subtitle', 20, '<w:spacing w:before="0" w:after="160"/>', '<w:color w:val="6B7078"/>') + \
 style('Heading1', 'heading 1', 28, '<w:keepNext/><w:spacing w:before="320" w:after="100"/><w:outlineLvl w:val="0"/>', '<w:b/>' + INK) + style('Heading2', 'heading 2', 23, '<w:keepNext/><w:spacing w:before="240" w:after="90"/><w:outlineLvl w:val="1"/>', '<w:b/>' + INK) + \
 style('Cell', 'Cell', 20, '<w:spacing w:before="0" w:after="20" w:line="280" w:lineRule="auto"/>') + style('Check', 'Check', 21, '<w:spacing w:before="110" w:after="120"/>') + '</w:styles>'
NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
foot = f'{H}<w:ftr {NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>'
doc = f'{H}<w:document {NS}><w:body>{"".join(b)}<w:sectPr><w:footerReference w:type="default" r:id="rId2"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>'
T = 'application/vnd.openxmlformats-officedocument.wordprocessingml.'; R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'; RN = 'http://schemas.openxmlformats.org/package/2006/relationships'
files = {'[Content_Types].xml': f'{H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="{T}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="{T}styles+xml"/><Override PartName="/word/footer1.xml" ContentType="{T}footer+xml"/></Types>',
 '_rels/.rels': f'{H}<Relationships xmlns="{RN}"><Relationship Id="rId1" Type="{R}officeDocument" Target="word/document.xml"/></Relationships>',
 'word/_rels/document.xml.rels': f'{H}<Relationships xmlns="{RN}"><Relationship Id="rId1" Type="{R}styles" Target="styles.xml"/><Relationship Id="rId2" Type="{R}footer" Target="footer1.xml"/></Relationships>',
 'word/document.xml': doc, 'word/styles.xml': styles, 'word/footer1.xml': foot}
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for k, v in files.items(): z.writestr(zipfile.ZipInfo(k, (2026, 1, 1, 0, 0, 0)), v, zipfile.ZIP_DEFLATED)
print('저장', out)
