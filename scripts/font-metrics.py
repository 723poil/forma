"""Regenerate the checked-in advance widths after changing local fonts.
Run from the repository root with Python, fonttools and brotli.
"""
import json
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

fonts = {
    name: f"node_modules/@fontsource-variable/{name}/files/{name}-latin-wght-normal.woff2"
    for name in ("inter", "space-grotesk")
}
fonts["pretendard"] = "assets/pretendard.woff2"
chars = "".join(map(chr, range(32, 127))) + "가“”‘’…·–—"
metrics = {}
for name, path in fonts.items():
    font = TTFont(path)
    if "MVAR" in font:  # Global metrics do not affect horizontal advances.
        del font["MVAR"]
    if name == "pretendard":
        cmap = font.getBestCmap()
        assert len({font["hmtx"][cmap[i]][0] for i in range(0xAC00, 0xD7A4)}) == 1
    part = subset.Subsetter()
    part.populate(text=chars)
    part.subset(font)
    rows = []
    for weight in range(100, 901, 100):
        instance = instantiateVariableFont(font, {"wght": weight})
        glyphs = instance.getBestCmap()
        rows.append([instance["hmtx"][glyphs[ord(c)]][0] if ord(c) in glyphs else 0 for c in chars])
    metrics[name] = {"em": font["head"].unitsPerEm, "rows": rows}

Path("src/font-metrics.json").write_text(
    json.dumps({"chars": chars, **metrics}, ensure_ascii=False, separators=(",", ":")) + "\n"
)
