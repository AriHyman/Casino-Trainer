"""Inline the CSS and JS into one self-contained file: dist/casino-trainer.html"""
import pathlib
import re

root = pathlib.Path(__file__).parent
html = (root / "index.html").read_text()
css = (root / "css/style.css").read_text()
html = html.replace('<link rel="stylesheet" href="css/style.css">', "<style>\n" + css + "</style>")


def inline_js(m):
    src = (root / m.group(1)).read_text()
    return "<script>\n" + src + "</script>"


html = re.sub(r'<script src="([^"]+)"></script>', inline_js, html)
out = root / "dist" / "casino-trainer.html"
out.parent.mkdir(exist_ok=True)
out.write_text(html)
print("wrote", out, len(html), "bytes")
