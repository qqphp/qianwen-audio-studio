"""Read supplied Excel workbooks and the official page extraction, without modifying sources."""
import json, pathlib, re, openpyxl
root=pathlib.Path(__file__).resolve().parents[1]
voices=[]
for p in (root/'docs/audio-details').glob('*.xlsx'):
    if p.name.startswith('~'): continue
    model=p.stem
    w=openpyxl.load_workbook(p,data_only=True,read_only=True)
    for r in list(w.active.values)[1:]:
        if len(r)<9 or not r[2]: continue
        voices.append(dict(id=r[2],model=model,name=r[1],gender=r[3],age=r[4],traits=r[5] or '',scene=r[6] or '',language=r[7] or '',category='基础音色',ssml=True,instruction=True,timestamp=True,regions=['cn-beijing','ap-southeast-1'],samples=[dict(path='/samples/base/'+str(r[8]))] if r[8] else []))
page=json.loads((root/'docs/audio-details/system-voices-source.json').read_text(encoding='utf-8'))
categories=['旗舰音色','多语种与方言','精品中文','精品英文','其他系统音色','小语种','旗舰音色','精品音色']
for i,t in enumerate(page['tables']):
    model='qwen-audio-3.1-tts-plus' if i==0 else 'qwen-audio-3.1-tts-flash' if i<6 else 'qwen-audio-3.0-tts-plus' if i==6 else 'qwen-audio-3.0-tts-flash'
    for row in t['rows'][1:]:
        cells=row['cells']; full=' '.join(cells)
        m=re.search(r'voice\s*参数\s*[:：]\s*([a-zA-Z0-9_.\-]+)',full)
        if not m: continue
        vid=m.group(1)
        n=re.search(r'名称\s*[:：]\s*(.+?)(?:本地名称|voice)',full)
        name=n.group(1).strip() if n else vid
        v=dict(id=vid,model=model,name=name,gender=next((x for x in cells if x in ['男','女']),re.search(r'性别[:：](.)',full).group(1) if '性别' in full else ''),traits=cells[2] if i in [2,3,4] else '',scene=cells[3] if i in [2,4] else categories[i],language=cells[1] if i==5 else '英语' if i==3 else '中文、英文' if i in [0,1,6,7] else '中文',category=categories[i],ssml='SSML: 不支持' not in full,instruction='指令控制: 不支持' not in full,timestamp='时间戳: 不支持' not in full,regions=['cn-beijing','ap-southeast-1'] if i in [1,3,5,6,7] else ['cn-beijing'],samples=[dict(url=u,path=f'/samples/system/{model}/{vid}-{j+1}.wav') for j,u in enumerate(row['audio'])])
        if i==0: v['regions']=['cn-beijing','ap-southeast-1']
        voices.append(v)
out=root/'shared';out.mkdir(exist_ok=True)
(out/'voices.json').write_text(json.dumps(voices,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'count':len(voices),'models':{m:sum(v['model']==m for v in voices) for m in sorted(set(v['model'] for v in voices))}}))
