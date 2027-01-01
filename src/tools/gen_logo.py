# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
"""Typeset the logo directly from the two OFL fonts. Run from the project root."""
from pathlib import Path
from hashlib import sha256
from itertools import groupby
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from PIL import ImageFont, Image, ImageDraw

HAN = Path("assets/fonts/MaShanZheng-Regular.ttf")
LATIN = Path("assets/fonts/InterTight[wght].ttf")
assert sha256(HAN.read_bytes()).hexdigest() == "6d2546bb189c732a8ca29af9e22457b152387d158aa459e4ac2ce1e51788b7fb"
OUT = Path("build")
OUT.mkdir(exist_ok=True)
# All placement is by centre of ink. Keep original outlines and proportions.
LOCKUP = [(HAN, "丝", 80, 40, 41), (HAN, "竹", 80, 114, 41)]
LOCKUP += [(LATIN, c, 15, 37+i*20, 96) for i,c in enumerate("SIZHU")]

def vector():
    fonts = {p:TTFont(p) for p in (HAN,LATIN)}
    paths = []
    for file, char, size, cx, cy in LOCKUP:
        font = fonts[file]
        glyphs = font.getGlyphSet(location={"wght":500} if file==LATIN else None)
        glyph = glyphs[font.getBestCmap()[ord(char)]]
        bounds = BoundsPen(glyphs)
        glyph.draw(bounds)
        x0,y0,x1,y1 = bounds.bounds
        pen = SVGPathPen(glyphs)
        glyph.draw(pen)
        k = size / font["head"].unitsPerEm
        matrix = f"translate({cx} {cy}) scale({k} {-k}) translate({-(x0+x1)/2} {-(y0+y1)/2})"
        paths.append(f'  <path transform="{matrix}" d="{pen.getCommands()}"/>')
    Path("assets/sizhu.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 154 110" width="1232" height="880" fill="#092e26">\n'
        '  <title>丝竹 SIZHU</title>\n  <desc>Ma Shan Zheng Regular and Inter Tight Medium, SIL OFL 1.1</desc>\n'
        + "\n".join(paths)+"\n</svg>\n")

def typeset(layout,w,h,scale,color):
    img=Image.new("RGBA",(w*scale,h*scale),color+(0,))
    draw=ImageDraw.Draw(img)
    for path,char,size,x,y in layout:
        font=ImageFont.truetype(str(path),round(size*scale))
        if path==LATIN:
            font.set_variation_by_axes([500])
        x0,y0,x1,y1=font.getmask(char,mode="L").getbbox()
        left,top,*_=font.getbbox(char)
        origin=(round(x*scale-left-(x0+x1)/2), round(y*scale-top-(y0+y1)/2))
        draw.text(origin,char,font=font,fill=color+(255,))
    return img

def device(name,w,h,size,centres):
    # Sample font coverage at 12x, quantise directly to four LCD ink levels.
    ss=12
    layout=[(HAN,c,size,x,h/2) for c,x in zip("丝竹",centres)]
    mask=typeset(layout,w,h,ss,(0,0,0)).getchannel("A")
    assert all(a>0 for a in mask.getbbox()[:2]) and mask.getbbox()[2]<w*ss and mask.getbbox()[3]<h*ss
    coverage=[]
    for y in range(0,h*ss,ss):
        for x in range(0,w*ss,ss):
            a=sum(mask.getpixel((x+i,y+j)) for i in range(ss) for j in range(ss))/(ss*ss*255)
            coverage.append(round(3*a**(0.72 if h==16 else 1)))
    data=[]
    for shade,run in groupby(coverage):
        n=len(list(run))
        while n:
            size=min(64,n)
            data.append((shade<<6)|(size-1))
            n-=size
    assert sum((v&63)+1 for v in data)==w*h
    print(name,len(data),"bytes")
    png=Image.new("RGBA",(w,h))
    png.putdata([(9,46,38,v*85) for v in coverage])
    png.save(OUT/(name+".png"))
    body="".join("    "+",".join(map(str,data[i:i+20]))+",\n" for i in range(0,len(data),20))
    return "static const uint8_t sz_"+name+"[] = {\n"+body+"};\n"

vector()
for name,color in [("Sizhu",(9,46,38)),("Sizhu-light",(231,247,229))]:
    typeset(LOCKUP,154,110,8,color).save(OUT/(name+".png"))
header="""/* Ma Shan Zheng Regular, The MaShanZheng Project Authors, SIL OFL 1.1.
 * Generated with tools/gen_logo.py. See LICENSES/OFL-MaShanZheng.txt. */
"""
header+=device("wordmark",144,72,80,(35,109))
header+=device("status",32,16,17,(8,24))
Path("firmware/src/sizhu_logo.h").write_text(header)
