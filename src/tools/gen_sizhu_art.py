# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Song Du
"""Line plates for the FM-1. Coordinates in pixels relative to the centre row.
Each plate is a list of shared paths. A move sets bit 7 of y. Opcodes above
the panel width change ink or draw an ellipse or a solid rectangle.
"""
from pathlib import Path
from sizhu_registry import slots, LEGACY_SLOTS, LATER

paths, plates = [], [[] for _ in slots]
FINE, SHADE, INK, GOLD = range(240, 244)


def path(*items):
    data = []
    for item in items:
        if isinstance(item, int):
            data.append(item)
        elif isinstance(item, bytes):
            data.extend(item)
        else:
            assert len(item) % 2 == 0
            for i in range(0, len(item), 2):
                x, y = item[i:i+2]
                assert 0 < x < 240 and -44 <= y <= 44
                data.extend([x, y+64+(128 if i == 0 else 0)])
    data.append(0)
    if data not in paths:
        paths.append(data)
    return paths.index(data) + 1


def oval(x, y, r, h=None):
    return bytes([244, x, y+64, r, h or r])


def box(x, y, w, h):
    return bytes([245, x, y+64, w, h])


def plate(index, *parts):
    assert not plates[index]
    plates[index] = [*parts, 0]


def strings(x, end, offsets):
    return path(SHADE, *((x, y, end, y) for y in offsets))


# Zithers. Movable bridges, pearl markers, the single string's flexible rod.
plate(0, path(INK, (19,-28,203,-32,221,-27,221,27,203,32,19,28,19,-28),
              SHADE, (26,-27,26,27), (202,-31,202,31), GOLD, box(207,-27,3,55)),
      strings(26,202,range(-24,25,6)),
      path(GOLD, *((x-4,y+2,x,y-2,x+4,y+2) for y,x in zip(range(-24,25,6),[149,137,124,115,102,91,83,70,57]))))
plate(4, path(INK,(19,-21,69,-21,76,-17,92,-17,98,-22,175,-22,181,-25,207,-25,217,-20,217,20,
                  207,25,181,25,175,22,98,22,92,17,76,17,69,21,19,21,19,-21),
              GOLD,box(202,-20,3,41),box(27,-16,2,33),
              *(box(x,-18,3 if x==115 else 2,3) for x in [40,48,58,70,86,99,115,131,144,160,172,182,190])),
      strings(29,201,range(-12,13,4)))
plate(32, path(INK,(19,6,219,6,213,22,26,22,19,6),(29,22,29,27,37,27,37,22),(203,22,203,27,211,27,211,22),
               SHADE,(23,14,215,14),oval(54,-3,15,9),GOLD,(54,6,51,-15,41,-34),(50,-8,199,-2,199,6),box(196,-4,6,4)))
# Horizontal lutes. Body at left, bridge, strings, frets and tuning pegs.
def neck(start, end, count):
    return path(INK,(start,-8,end,-8,end,8,start,8),GOLD,box(42,-13,4,27),
                SHADE,*((46,y,end,y) for y in range(1-count,count,2)))
pegs = path(INK,(184,-7,202,-11,217,-6,217,6,202,11,184,7),GOLD,
            box(190,-17,4,8),box(201,-19,4,8),box(190,10,4,8),box(201,11,4,8))
frets = path(SHADE,*((x,-7,x,7) for x in [112,117,123,130,138,147,157,168,180]))
moon = path(INK,oval(65,0,39),SHADE,oval(65,0,35))
pear = path(INK,(114,-8,95,-14,77,-24,63,-30,47,-31,34,-26,24,-14,21,0,24,14,34,26,47,31,63,30,77,24,95,14,114,8),
            SHADE,(78,-20,65,-25,49,-27,36,-22,29,-14),(78,20,65,25,49,27,36,22,29,14))
plate(5,pear,neck(114,184,4),pegs,frets,path(GOLD,(60,-15,67,-12,74,-15),(60,15,67,12,74,15),
       SHADE,*((x,-10,x,10) for x in range(79,110,5))))
plate(6,moon,neck(104,184,4),pegs,frets,path(GOLD,oval(71,-18,6),oval(71,18,6),SHADE,oval(71,-18,3),oval(71,18,3)))
plate(7,path(INK,(106,-8,79,-15,69,-22,51,-24,36,-16,30,0,36,16,51,24,69,22,79,15,106,8),
             GOLD,oval(63,-13,4),oval(63,13,4)),neck(106,184,4),pegs,frets)
plate(8,path(INK,(37,-21,63,-21,76,-13,76,13,63,21,37,21,24,13,24,-13,37,-21),
             SHADE,oval(50,0,20,17),(194,-7,221,-4,221,4,194,7),GOLD,box(198,-20,5,14),box(206,6,5,12),box(215,-17,5,12)),
      neck(76,194,3))
plate(9,moon,neck(104,165,4),path(INK,(165,-8,194,-13,207,0,194,13,165,8),GOLD,oval(193,0,5),
      box(172,-18,5,9),box(181,11,5,9),SHADE,*((x,-9,x,9) for x in range(69,164,10))))
plate(47,path(INK,oval(46,0,24,23),(68,-8,80,-21,86,-21,82,-12,72,-5),(68,8,80,21,86,21,82,12,72,5),
              SHADE,oval(46,0,20,19)),neck(69,184,5),frets,pegs)
plate(33,path(INK,oval(53,0,32,31),(82,-9,96,-26,103,-27,98,-16,86,-6),(82,9,96,26,103,27,98,16,86,6),
              SHADE,oval(53,0,28,27)),neck(85,184,3),frets,pegs)
plate(10,path(INK,(54,38,54,-37,60,-37,98,-25,126,-25,160,-36,188,-36,167,0,138,27,103,38,54,38),
              GOLD,(61,-34,61,32,103,32,137,22,166,-5,184,-32),
              SHADE,*((x,y,x,b) for x,y,b in zip(range(71,175,9),[-33,-30,-27,-25,-25,-25,-26,-29,-32,-35,-36,-36],
                                                 [32,32,32,32,31,28,25,23,16,8,-1,-14]))))
plate(11,path(INK,(53,-32,187,-32,218,32,22,32,53,-32),GOLD,(74,-27,59,26),(120,-27,120,26),(166,-27,181,26),
              SHADE,*((47-y//2,y,193+y//2,y) for y in range(-24,25,6)),GOLD,(54,-41,100,-13),(186,-41,140,-13)))
# Bowed strings, viewed from the side. Resonator outlines and peg silhouettes.
shaft=path(INK,(23,-4,207,-4,218,-13,214,1,207,4,23,4),GOLD,(36,-19,196,-5),
           box(176,-18,4,28),box(194,-16,4,26),box(173,10,10,4),box(191,10,10,4))
for i,r,h in [(1,30,24),(14,24,20),(15,36,28),(16,29,20),(17,19,16),(39,34,34),(40,32,23),
              (46,40,33),(48,27,25),(49,22,19)]:
    a,b=62-r,62+r
    if i==39:
        body=path(INK,(a,-h,b,-25,b,25,a,h,a,-h),GOLD,(195,-5,202,-27,215,-31,225,-17,212,-18,207,-6),
                  SHADE,(51,-22,44,-16,51,-10),(51,22,44,16,51,10))
    elif i in (14,16,40,48):
        body=path(INK,oval(62,0,r,h),SHADE,oval(60,0,r-5,h-3),GOLD,box(b-5,-10,3,21))
    else:
        body=path(INK,(a,-h+7,a+6,-h,b,-h,b,h,a+6,h,a,h-7,a,-h+7),
                  SHADE,(a+7,-h,a+7,h),(b-6,-h,b-6,h),GOLD,box(b,-h,3,2*h))
    plate(i,body,shaft,path(SHADE,(69,-17,101,21,127,30),(67,-15,99,23,126,32),GOLD,box(121,28,13,5)))
# Winds, reeds, vessels and pipe arrays.
def holes(x, n, step=15):
    return path(GOLD,*(oval(x+i*step,0,3) for i in range(n)))
def tube(a,b,r):
    return path(INK,(a,-r,b,-r,b,r,a,r,a,-r),SHADE,(a+3,r-3,b-3,r-3),GOLD,box(a+4,-r,3,r*2+1),box(b-7,-r,3,r*2+1))
six=holes(94,6)
plate(2,tube(18,222,10),six,path(GOLD,oval(43,0,5,3),oval(71,0,3),box(58,-10,3,21),box(186,-10,3,21),
      SHADE,(202,10,202,27,198,37),(202,22,206,37),box(199,20,7,4)))
plate(18,tube(15,225,7),holes(90,6,18),path(GOLD,box(49,-7,2,15),box(79,-7,2,15),oval(205,0,2)))
plate(19,tube(29,211,9),six,path(INK,(29,-7,17,-4,17,3,29,7),GOLD,box(42,-8,19,6),box(72,-9,2,19)))
plate(20,path(INK,(106,-37,134,-37,152,-19,161,0,160,17,151,29,135,36,105,36,89,29,80,17,79,0,88,-19,106,-37),
              SHADE,oval(120,-37,14,3),(85,17,96,26,111,30,129,30,144,26,155,17),GOLD,
              *(oval(x,y,4) for x,y in [(110,-16),(130,-16),(99,-2),(141,-2),(107,13),(133,13)])))
for i,heights in [(21,[22,25,29,33,38,44,50,56,61,65,69,73,76]),
                  (22,[37,50,69,59,42,55,70,73,66,57,45,51,39]),
                  (35,[42,50,58,66,73,66,58,50,42]),
                  (41,[67,62,55,47,41,35]),
                  (51,[40,47,54,61,67,71,67,61,54,47,40])]:
    base=33 if i==21 else 29
    step=12 if i==21 else 10 if i==35 else 8 if i==51 else 7
    left=120-len(heights)*step//2
    pipes=path(INK,*((x,base if i!=21 else h-39,x,base-h if i!=21 else -39,
                     x+step-3,base-h if i!=21 else -39,x+step-3,base if i!=21 else h-39)
                     for h,x in zip(heights,range(left,220,step))))
    band=path(GOLD,box(left-3,-17 if i==21 else 5,246-left*2,4))
    bowl=path(INK,(left,23,left+15,36,225-left,36,240-left,23,240-left,17,left,17,28,2,28,8,left,23),GOLD,box(left,20,240-left*2,3))
    plate(i,pipes,band,*([bowl] if i!=21 else []))
reed=path(GOLD,(24,-2,54,-2,54,2,24,2,24,-2),box(38,-9,3,19))
plate(23,reed,tube(54,170,9),holes(69,7),path(INK,(170,-9,189,-16,208,-36,208,36,189,16,170,9),
      GOLD,oval(208,0,7,36),SHADE,(183,-6,201,-17),(183,6,201,17)))
plate(24,reed,tube(54,211,13),holes(74,8),path(GOLD,box(195,-13,3,27)))
plate(34,reed,tube(54,194,8),holes(68,7),path(GOLD,(194,-8,210,-14,210,14,194,8),box(207,-15,4,31)))
plate(25,path(INK,oval(78,0,30,31),oval(34,0,15),GOLD,box(47,-9,4,19),box(10,-3,10,7)),
      tube(107,223,7),path(SHADE,(102,-18,173,-18,173,-11,106,-11),(102,18,173,18,173,11,106,11)),
      holes(120,6))
plate(26,tube(25,215,11),holes(92,7),path(GOLD,box(42,-5,27,10),SHADE,box(44,-3,23,6),GOLD,box(77,-11,3,23)))
# Suspended bells and stone chimes.
rack=path(INK,box(22,-36,196,3),box(29,-33,3,70),box(208,-33,3,70),GOLD,box(21,36,19,3),box(200,36,19,3))
for i in [12,13]:
    pieces=[]
    for j,x in enumerate(range(56,201,32)):
        y=25-6*j
        pieces.extend([SHADE,(x,-33,x,-22),GOLD,oval(x,-23,3),INK])
        if i==12:
            pieces.extend([(x-8,-19,x+8,-19,x+13,y,x,y-4,x-13,y,x-8,-19),SHADE,(x-9,-12,x+9,-12),GOLD,box(x-2,-8,4,5)])
        else:
            pieces.extend([(x,-21,x+13,y,x+4,y-1,x-3,-8,x-12,1,x-14,-9,x,-21)])
    plate(i,rack,path(*pieces))
def drum(x,y,r):
    return path(INK,oval(x,y,r),SHADE,oval(x,y,r-4),GOLD,oval(x,y,r//3))
plate(3,*(drum(40+40*j,0,r) for j,r in enumerate([18,12,15,19,14])))
plate(38,*(drum(x,0,r) for x,r in [(51,13),(84,17),(125,21),(174,25)]))
def studs(r):
    from math import sin,cos,pi
    return path(GOLD,*(box(round(119+r*cos(j*pi/8)),round(-1+r*sin(j*pi/8)),3,3) for j in range(16)))
sticks=path(GOLD,(40,-34,100,-5),(200,-34,140,-5),oval(100,-5,3),oval(140,-5,3))
plate(27,drum(120,0,42),studs(35),sticks)
plate(28,drum(120,0,30),path(SHADE,oval(120,0,18),oval(120,0,21)),sticks)
plate(29,path(INK,oval(120,4,48,34),oval(95,-28,11),oval(145,-28,11),
              SHADE,oval(120,4,43,29),GOLD,box(73,4,66,3),oval(139,5,5),(134,-12,197,-37),oval(134,-12,7)))
for i,r in [(30,41),(43,30)]:
    plate(i,drum(120,0,r),path(SHADE,oval(120,0,r-8),oval(120,0,r-11),GOLD,(120+r,0,195,-30),oval(120+r,0,7)))
plate(50,drum(87,0,27),drum(153,0,27),path(SHADE,oval(87,0,14),oval(153,0,14),GOLD,(87,0,71,-6,65,8),(153,0,169,-6,175,8)))
# Yunluo. Ten small gongs hang in a frame with a handle.
plate(45,path(INK,(78,-44,162,-44,162,27,78,27,78,-44),(120,27,120,43),GOLD,box(111,41,19,3)),
      path(INK,oval(120,-34,6),*(oval(x,y,7) for y in (-18,0,18) for x in (92,120,148)),
           GOLD,oval(120,-34,2),*(oval(x,y,2) for y in (-18,0,18) for x in (92,120,148))))
plate(31,drum(77,0,39),drum(163,0,39),path(SHADE,oval(77,0,27),oval(163,0,27),GOLD,(77,0,54,-7,47,9),(163,0,186,-7,193,9)))
plate(36,path(INK,(53,19,68,-20,83,-26,98,-20,113,19,53,19),(127,19,142,-20,157,-26,172,-20,187,19,127,19),
              GOLD,oval(83,19,30,6),oval(157,19,30,6),(83,-26,83,-36,157,-36,157,-26)))
plate(37,path(INK,(45,-27,187,19,184,29,42,-17,45,-27),(52,23,187,-32,193,-18,58,37,52,23),
              SHADE,(45,-22,185,24),(55,30,190,-25),GOLD,oval(55,30,4,7),oval(185,24,3,5)))
plate(42,drum(120,0,37),studs(30),path(INK,(56,37,93,26),(184,37,147,26),(56,-25,84,-4),(184,-25,156,-4)))
plate(44,drum(120,0,36),path(GOLD,*(oval(x,y,5) for x,y in [(80,0),(160,0),(92,-28),(148,-28),(92,28),(148,28)])))
# Sichuan brass kouxian, Wang et al., figs. 1(b) and 2.
# https://web.tuat.ac.jp/~yatabe/papers/wang_2025_9.pdf
# Mirror two frames around the eyelet. The four cut tongues move in ui_sizhu.c.
def kouxian_pair(side):
    def mirror(*xy):
        return tuple(v if i%2 == 0 else v*side for i,v in enumerate(xy))
    return path(INK,
                mirror(50,4,77,10,114,22,155,38,177,41,183,40,189,35,188,30,182,25,157,19,116,13,77,5,50,2),
                mirror(51,1,80,4,122,10,164,18,188,20,195,18,199,13,198,8,192,4,166,1,120,2,79,1,51,0),
                SHADE,
                mirror(121,21,155,36,177,39,183,38),
                mirror(131,10,164,16,188,18,194,16),
                FINE, mirror(116,16,143,21,157,19), mirror(122,6,148,5,166,1))


plate(52,kouxian_pair(-1),kouxian_pair(1),
      path(INK,(52,0,50,-5,44,-6,40,-3,40,3,44,6,50,5,52,0),
           GOLD,oval(46,0,3)))
# A singer in profile. Two ripples leave the lips above the drone.
plate(53,path(INK,(39,38,57,29,58,14,46,0,44,-16,52,-31,66,-39,85,-40,100,-34,106,-25,
                    107,-15,115,-5,107,-3,110,1,106,4,110,7,106,10,105,18,99,21,87,20,87,29,105,38),
              (90,-14,98,-12,102,-14),(91,-19,99,-20,102,-18),
              SHADE,(66,-7,61,-11,57,-9,56,-4,61,4,66,4),(71,36,71,14,78,5,89,3,106,4),
              (80,36,80,17,85,10,99,7,106,6),(119,5,215,5),
              GOLD,oval(75,26,5,4),(122,-1,131,-9,140,-11,158,-10,178,-18,197,-22,212,-21),
              (122,11,131,19,140,21,158,20,178,28,197,32,212,31)))
assert all(plates) and len(paths)<256


def emit(name, rows, later=None):
    offsets, data = [], []
    for row in rows:
        offsets.append(len(data))
        data.extend(row)
    print(name,len(data)+2*len(rows),'bytes')
    hidden = LATER+''.join(f',{v}' for v in offsets[later:])+'\n#endif\n' if later else ''
    return ('static const uint16_t '+name+'_offset[] = {'+','.join(map(str,offsets[:later]))+hidden+'};\n'
            'static const uint8_t '+name+'[] = {\n'+''.join('    '+','.join(map(str,row))+',\n' for row in rows)+'};\n')


(Path(__file__).resolve().parents[1]/'firmware/src/sizhu_art.h').write_text(
    '/* Generated by tools/gen_sizhu_art.py. SPDX-License-Identifier: GPL-3.0-only */\n'
    +emit('sz_plates',plates,LEGACY_SLOTS)+emit('sz_paths',paths))
