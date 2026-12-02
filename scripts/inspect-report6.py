from pathlib import Path
import json
import pymupdf
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
pdf = pymupdf.open(root / 'Laba6.pdf')
thumbs = []
stats = []
for i, page in enumerate(pdf):
    pix = page.get_pixmap(matrix=pymupdf.Matrix(.55, .55))
    image = Image.frombytes('RGB', [pix.width, pix.height], pix.samples)
    canvas = Image.new('RGB', (350, 500), 'white')
    image.thumbnail((330, 470))
    canvas.paste(image, (10, 20))
    ImageDraw.Draw(canvas).text((10, 3), f'Page {i+1}', fill='black')
    thumbs.append(canvas)
    text = page.get_text()
    stats.append({'page': i+1, 'characters': len(text.strip()),
                  'images': len(page.get_images()), 'tail': text[-100:]})
sheet = Image.new('RGB', (350*4, 500*((len(thumbs)+3)//4)), '#bbbbbb')
for i, image in enumerate(thumbs):
    sheet.paste(image, ((i % 4)*350, (i//4)*500))
sheet.save(root / 'screens' / 'lab6' / 'report-contact-sheet.png')
print(json.dumps(stats, ensure_ascii=True))
