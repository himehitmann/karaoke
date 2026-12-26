"""Imports navigateur. Python 3.11+, playwright, reportlab, pypdf et python-docx.
Premier passage avec les deux modules PDF sur le CDN. Pour les tests sans réseau,
PDFJS_FIXTURES doit contenir pdf.min.mjs et pdf.worker.min.mjs dans leur version épinglée.
"""
from io import BytesIO
from pathlib import Path
import base64, os, re, shutil, zipfile
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
from docx import Document
from reportlab.pdfgen.canvas import Canvas
from pypdf import PdfReader, PdfWriter

root=Path(__file__).resolve().parents[1]
script=(root/'read-document.js').read_text(encoding='utf-8')
pdfjs=re.search(r'const PDF = "([^"]+)"',script)[1]
origin='http://127.0.0.1:8517'
fixtures=os.environ.get('PDFJS_FIXTURES')
requests=[]
corrupt=False
def route(handler):
    req=handler.request
    if req.url==origin+'/':
        return handler.fulfill(status=200,content_type='text/html',body='<meta charset=utf-8>')
    requests.append((req.method,req.url,req.post_data))
    if req.url in (pdfjs+'pdf.min.mjs',pdfjs+'pdf.worker.min.mjs'):
        if fixtures:
            body=(Path(fixtures)/req.url.rsplit('/',1)[1]).read_bytes()
        else:
            with urlopen(req.url,timeout=20) as response:
                body=response.read(2*1024*1024)
        if corrupt: body=bytes([0])+body[1:]
        return handler.fulfill(body=body,headers={'Access-Control-Allow-Origin':'*'})
    return handler.abort()

def make_pdf(blank=False):
    data=BytesIO()
    page=Canvas(data)
    if not blank:
        page.drawString(40,710,'Début du refrain.')
        page.drawString(40,680,'Deuxième ligne.')
        page.showPage()
        page.drawString(40,700,'Dernière page.')
    page.showPage()
    page.save()
    return data.getvalue()
def make_docx():
    data=BytesIO()
    doc=Document()
    doc.add_heading('Répétition',level=1)
    p=doc.add_paragraph('Début du ')
    p.add_run('refrain').bold=True
    p.add_run('.')
    p.add_run('Secret ignoré').font.hidden=True
    doc.add_paragraph('音楽\tÉté\nFin')
    doc.save(data)
    return data.getvalue()
def make_zip(text=None):
    data=BytesIO()
    with zipfile.ZipFile(data,'w') as archive:
        archive.writestr('word/document.xml',text or '<!DOCTYPE document><document/>')
    return data.getvalue()

with sync_playwright() as pw:
    chrome=os.environ.get('CHROMIUM') or shutil.which('chromium')
    browser=pw.chromium.launch(executable_path=chrome,args=['--no-sandbox'])
    p=browser.new_page()
    p.route('**/*',route)
    p.on('pageerror',lambda e: print('Page error',e))
    p.goto(origin+'/')
    p.add_script_tag(content=script)
    def read(data,ext='pdf',download=False,cancel=False):
        result=p.evaluate('''async ([b64,ext,allow,cancel])=>{
            const file=new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],"privé."+ext);
            const c=new AbortController();
            if(cancel)c.abort();
            try{return await window.HimeReadDocument(file,c.signal,allow);}
            catch(e){return "!"+e.name+" "+e.message;}
        }''',[base64.b64encode(data).decode('ascii'),ext,download,cancel])
        return result
    doc=make_docx()
    assert read(doc,'DOCX')=='Répétition\nDébut du refrain.\n音楽\tÉté\nFin'
    assert read(doc,'doc').startswith('!Error')
    assert read(doc,'docx',cancel=True).startswith('!AbortError')
    assert 'déclarations XML' in read(make_zip(),'docx')
    assert 'endommagé' in read(doc[:15],'docx')
    pdf=make_pdf()
    assert 'cache' in read(pdf)
    assert 'PDF' in read(doc,'pdf',True)
    assert not requests, requests
    corrupt=True
    assert 'intégrité' in read(pdf,download=True)
    corrupt=False
    requests.clear()
    text=read(pdf,download=True)
    print(repr(text))
    assert text.splitlines()[0]=='Début du refrain.'
    assert 'Deuxième ligne.' in text and text.endswith('Dernière page.')
    assert len(requests)==2 and all(method=='GET' and data is None and url.startswith(pdfjs) for method,url,data in requests),requests
    requests.clear()
    p.context.set_offline(True)
    p.reload()
    p.add_script_tag(content=script)
    assert read(pdf)==text
    assert 'scanné' in read(make_pdf(True))
    encrypted=PdfWriter()
    encrypted.append(PdfReader(BytesIO(pdf)))
    encrypted.encrypt('test')
    data=BytesIO()
    encrypted.write(data)
    assert 'protégé' in read(data.getvalue())
    assert read(pdf,cancel=True).startswith('!AbortError')
    p.evaluate('HimeReadDocument.clearCache()')
    assert 'cache' in read(pdf)
    assert not requests, requests
    browser.close()
    print('OK · DOCX, PDF, intégrité, autorisation, données locales, cache, annulation et refus.')
