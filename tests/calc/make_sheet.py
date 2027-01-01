# Writes tests/calc/engine.json's grid and formulas as a .xlsx with no results in it, for a standard spreadsheet engine to work
# out (its answers, read back as CSV, are the engine list in engine.json): python3 make_sheet.py engine.json out.xlsx
import json, zipfile, sys
d = json.load(open(sys.argv[1])); out = sys.argv[2]
def col(n):
    s=''; n+=1
    while n: n,k=divmod(n-1,26); s=chr(65+k)+s
    return s
def esc(v): return v.replace('&','&amp;').replace('<','&lt;').replace('>','&gt;').replace('"','&quot;')
rows=[]
G=d['grid']; F=d['formulas']
for r in range(max(len(G), len(F))):
    cells=''
    if r < len(G):
        for c,v in enumerate(G[r]):
            if v=='': continue
            try: float(v); cells+=f'<c r="{col(c)}{r+1}"><v>{v}</v></c>'
            except ValueError: cells+=f'<c r="{col(c)}{r+1}" t="inlineStr"><is><t>{esc(v)}</t></is></c>'
    if r < len(F): cells+=f'<c r="F{r+1}"><f>{esc(F[r][1:].replace("CONCAT(","_xlfn.CONCAT("))}</f></c>'
    rows.append(f'<row r="{r+1}">{cells}</row>')
ws='<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+''.join(rows)+'</sheetData></worksheet>'
z=zipfile.ZipFile(out,'w')
z.writestr('[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
z.writestr('_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
z.writestr('xl/workbook.xml','<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets><calcPr fullCalcOnLoad="1"/></workbook>')
z.writestr('xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
z.writestr('xl/worksheets/sheet1.xml', ws); z.close()
