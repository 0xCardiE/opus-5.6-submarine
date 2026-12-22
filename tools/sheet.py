# python3 tools/sheet.py out.png cols a.png b.png ...  (contact sheet for reviews)
import sys; from PIL import Image
out, cols, fs = sys.argv[1], int(sys.argv[2]), sys.argv[3:]; ims = [Image.open(f).convert('RGB') for f in fs]; w = 1920 // cols; h = int(w * ims[0].height / ims[0].width)
s = Image.new('RGB', (w * cols, h * -(-len(ims) // cols)))
for i, m in enumerate(ims): s.paste(m.resize((w, h), Image.LANCZOS), (i % cols * w, i // cols * h))
s.save(out)
