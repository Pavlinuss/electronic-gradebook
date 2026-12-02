"""Inspect report formatting and render through installed Microsoft Word."""
from pathlib import Path
import json
import re
import hashlib
import win32com.client
from docx import Document

root = Path(__file__).resolve().parents[1]
path = root / 'Laba6.docx'
d = Document(path)
bad = [(i, r.text) for i, p in enumerate(d.paragraphs) for r in p.runs
       if re.search('[A-Za-z]', r.text) and not r.italic]
assert not bad, bad
assert '№6' in '\n'.join(p.text for p in d.paragraphs[:43])
assert not any('№2' in p.text for p in d.paragraphs[:43])
for section in d.sections:
    for actual, expected in [(section.left_margin.cm, 3), (section.right_margin.cm, 1.5),
                             (section.top_margin.cm, 2), (section.bottom_margin.cm, 2)]:
        assert abs(actual - expected) < .01

word = win32com.client.Dispatch('Word.Application')
word.Visible = True
word.DisplayAlerts = 0
document = word.Documents.Open(str(path))
document.Repaginate()
document.Fields.Update()
pages = document.ComputeStatistics(2)
document.Save()
document.ExportAsFixedFormat(str(root / 'Laba6.pdf'), 17)
print(json.dumps({'docx': str(path), 'pdf': str(root / 'Laba6.pdf'),
                  'pages': pages, 'figures': len(d.inline_shapes),
                  'latin_italic_violations': len(bad),
                  'original_template_sha256': hashlib.sha256((root / 'laba2.docx').read_bytes()).hexdigest()}, ensure_ascii=True))
