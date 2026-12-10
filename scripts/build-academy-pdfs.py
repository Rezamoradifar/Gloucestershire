#!/usr/bin/env python3
"""Build original Academy PDFs with no external media downloads."""
from pathlib import Path
import json,sys,html,io
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph
from reportlab.lib.utils import ImageReader
from PIL import Image, ImageOps

root=Path(__file__).resolve().parents[1]
data=json.loads((root/'website/src/academy-content.json').read_text())
out=Path(sys.argv[1]) if len(sys.argv)>1 else root/'website/public/downloads'
out.mkdir(parents=True,exist_ok=True)
sources={x['id']:x for x in data['sources']}
W,H=A4; M=52
INK='#152034'; MUTED='#536176'; BLUE='#174fc8'; PAPER='#f7f8fb'
def paragraph(c,text,x,y,w,font='Helvetica',size=11,leading=16,color=INK):
    style=ParagraphStyle('copy',fontName=font,fontSize=size,leading=leading,textColor=HexColor(color),spaceBefore=0,spaceAfter=0)
    p=Paragraph(html.escape(text),style)
    _,height=p.wrap(w,H)
    if y-height<55: raise RuntimeError('PDF text overflow: '+text[:70])
    p.drawOn(c,x,y-height)
    return y-height
def line(c,x1,y,x2,color='#d1d8e4'):
    c.setStrokeColor(HexColor(color));c.setLineWidth(.65);c.line(x1,y,x2,y)
def footer(c,n,total,title,dark=False):
    col='#a8b7d0' if dark else MUTED
    line(c,M,47,W-M,'#293c65' if dark else '#cdd5e3')
    c.setFillColor(HexColor(col));c.setFont('Helvetica',8)
    c.drawString(M,32,'GLOBAL DROP TRADE  /  ACADEMY  /  '+data['edition'])
    c.drawRightString(W-M,32,f'{n:02d} / {total:02d}')
def page(c,book,number,kicker,title):
    c.setFillColor(HexColor(PAPER));c.rect(0,0,W,H,fill=1,stroke=0)
    c.setFillColor(HexColor(BLUE));c.rect(0,H-8,W,8,fill=1,stroke=0)
    y=paragraph(c,'GLOBAL / ACADEMY    '+kicker,M,H-45,W-2*M,'Helvetica-Bold',9,12,BLUE)-14
    y=paragraph(c,title,M,y,W-2*M,'Times-Bold',27,31,INK)-16
    line(c,M,y,W-M);return y-20
for b in data['books']:
    path=out/(b['id']+'.pdf')
    c=canvas.Canvas(str(path),pagesize=A4,pageCompression=1,invariant=1)
    c.setTitle(b['title']+' | Global Drop Trade Academy')
    c.setAuthor('Global Drop Trade Academy')
    c.setSubject('Original educational field guide; illustrative examples only')
    c.setFillColor(HexColor('#080e1a'));c.rect(0,0,W,H,fill=1,stroke=0)
    c.setFillColor(HexColor('#2365e7'));c.rect(M,H-59,46,5,fill=1,stroke=0)
    y=paragraph(c,'GLOBAL DROP TRADE   /   ORIGINAL LEARNING SERIES',M,H-82,W-2*M,'Helvetica-Bold',10,14,'#adc6ff')-28
    y=paragraph(c,b['title'],M,y,W-2*M,'Times-Bold',42,45,'#ffffff')-14
    y=paragraph(c,b['description'],M,y,W-2*M,'Helvetica',14,20,'#d7e1f3')-20
    # Cover photography is existing concept imagery, never business evidence.
    pic=Image.open(root/'website/public/assets'/(b['image']+'-640.webp')).convert('RGB')
    pic=ImageOps.fit(pic,(1000,430),centering=(.5,.5))
    pic=ImageOps.colorize(ImageOps.grayscale(pic),'#081424','#dce9ff')
    buf=io.BytesIO();pic.save(buf,format='JPEG',quality=84);buf.seek(0)
    c.drawImage(ImageReader(buf),M,y-200,W-2*M,200,mask=None)
    y-=214
    y=paragraph(c,'CONCEPT IMAGERY / '+b['level'].upper()+' / 4 PAGES / ENGLISH',M,y,W-2*M,'Helvetica-Bold',9,12,'#adc6ff')-20
    y=paragraph(c,'Inside: '+b['chapters'][0]['title'].split(' / ')[-1]+'; '+b['chapters'][1]['title'].split(' / ')[-1]+'; practical worksheet and official reference links.',M,y,W-2*M,'Helvetica',12,17,'#e1e8f4')-12
    paragraph(c,'Educational guide only. No earnings guarantee, business certification, or claim of operating results.',M,y,W-2*M,'Helvetica',10,14,'#a8b7d0')
    footer(c,1,4,b['title'],True);c.showPage()
    for i,chapter in enumerate(b['chapters'],2):
        y=page(c,b,i,'FIELD GUIDE / CHAPTER '+str(i-1),chapter['title'])
        for j,s in enumerate(chapter['sections'],1):
            y=paragraph(c,f'{j:02d}  {s["heading"]}',M,y,W-2*M,'Helvetica-Bold',14,19,BLUE)-9
            y=paragraph(c,s['text'],M,y,W-2*M,'Helvetica',11.3,17,INK)-23
        footer(c,i,4,b['title']);c.showPage()
    y=page(c,b,4,'WORKSHEET / REFERENCES','Put it into practice.')
    for e in b['exercise']:
        c.setStrokeColor(HexColor(BLUE));c.rect(M,y-11,9,9,fill=0,stroke=1)
        y=paragraph(c,e,M+20,y,W-2*M-20,'Helvetica',11,15,INK)-7
        line(c,M+20,y,W-M);y-=17
    y=paragraph(c,'Official reference links',M,y-4,W-2*M,'Helvetica-Bold',15,19,BLUE)-9
    for rid in b['refs']:
        r=sources[rid]
        ny=paragraph(c,r['name']+' / '+r['description'],M,y,W-2*M,'Helvetica',9.4,13,INK)
        c.linkURL(r['url'],(M,ny,W-M,y),relative=0,thickness=0)
        y=ny-7
    paragraph(c,'Select a reference above to open its official page. Sources reviewed '+data['edition']+'. Rules, prices and API access can change. Verify current requirements before acting.',M,y-7,W-2*M,'Helvetica',9,13,MUTED)
    footer(c,4,4,b['title']);c.showPage();c.save()
    print(path.name)
