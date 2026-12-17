/**
 * 12×12 pixel art for each house decoration, shown in the level-up celebration. Each character is
 * one pixel: '.' is empty, every other letter is a colour from DECORATION_PALETTE.
 */
import type { HouseDecoration } from './levels';

export const DECORATION_PALETTE: Record<string, string> = {
  g: '#3FA66B', // leaf
  G: '#2F6B4F', // dark leaf
  p: '#FF8FB1', // pink
  y: '#FFD27A', // yellow
  r: '#E5533D', // red
  R: '#B5523B', // dark red
  b: '#8A5A3C', // wood
  B: '#6B4A3A', // dark wood
  w: '#FFF3E2', // cream
  k: '#26305C', // shadow navy
  c: '#57C8F2', // water / glass
  C: '#2E7FB0', // deep water
  l: '#B79CFF', // lilac
  o: '#FFB27A', // orange
  O: '#D9824E', // dark orange
  s: '#A9B2D6', // steel
  m: '#6FE3C4', // mint
};

export const decorationArt: Record<HouseDecoration, readonly string[]> = {
  flowers: [
    '............',
    '..p.....l...',
    '.pyp...lyl..',
    '..p..o..l...',
    '..g.oyo.g...',
    '..g..o..g...',
    '.gg..g..gg..',
    '..g..g..g...',
    'bbbbbbbbbbbb',
    '.BBBBBBBBBB.',
    '.bbbbbbbbbb.',
    '............',
  ],
  mailbox: [
    '............',
    '...rrrrr....',
    '..rrrrrrr.y.',
    '..rwwwwwr.yy',
    '..rrrrrrr.y.',
    '..RRRRRRR.y.',
    '.....b......',
    '.....b......',
    '.....b......',
    '.....b......',
    '....bbb.....',
    '..gggggggg..',
  ],
  cat: [
    '............',
    '..o.....o...',
    '..oo...oo...',
    '..ooooooo...',
    '..ogoooog...',
    '..ooopooo...',
    '...ooooo....',
    '..oOoOoOo..o',
    '..ooooooo..o',
    '..oOoOoOo.o.',
    '..oo.o.oo...',
    '............',
  ],
  'string-lights': [
    's..........s',
    '.s........s.',
    '..ss....ss..',
    '..y.ssss.c..',
    '.yyy.p..ccc.',
    '..y.ppp..c..',
    '.....p......',
    's..........s',
    '.ss......ss.',
    '..mssssssl..',
    '.mmm.oo.lll.',
    '..m..oo..l..',
  ],
  tree: [
    '.....gg.....',
    '....gggg....',
    '...gggggg...',
    '..ggGgggGg..',
    '..gggggggg..',
    '.gggGggggGg.',
    '.gggggggggg.',
    '..ggggrggg..',
    '....gGGg....',
    '.....bb.....',
    '.....bb.....',
    '....bbbb....',
  ],
  'bird-house': [
    '.....RR.....',
    '....RRRR....',
    '...RRRRRR...',
    '..RRRRRRRR..',
    '...bbbbbb...',
    '...bbkkbb...',
    '...bbkkbb...',
    '...bbbbbb...',
    '.BBBbbbbb...',
    '.....bb.....',
    '.....bb.....',
    '.....bb.....',
  ],
  flag: [
    '..s.........',
    '..srrrrrr...',
    '..srrwrrrrr.',
    '..srrrrrrrr.',
    '..srrrrr....',
    '..s.........',
    '..s.........',
    '..s.........',
    '..s.........',
    '..s.........',
    '.sss........',
    'RRRRRRRRRRRR',
  ],
  pond: [
    '............',
    '............',
    '...g........',
    '..gGg.......',
    '...g........',
    '..cccccccc..',
    '.ccwccccccc.',
    'ccccccccwccc',
    'cccCCCcccccc',
    '.ccccccoocc.',
    '..cccccccc..',
    '............',
  ],
  'solar-panels': [
    '.y.y.y......',
    '..yyy.......',
    '.yyyyy......',
    '..yyy.......',
    '.y.y.y......',
    '.......ckckc',
    '......ckckc.',
    '.....ckckc..',
    '....ckckc...',
    '...sssssss..',
    '...s.....s..',
    'RRRRRRRRRRRR',
  ],
  balloons: [
    '..rr....cc..',
    '.rrrr..cccc.',
    '.rwrr..cwcc.',
    '.rrrr.l.cc..',
    '..rr.lll.s..',
    '...s.lwl.s..',
    '...s..l..s..',
    '....s.s.s...',
    '.....sss....',
    '......s.....',
    '......s.....',
    '............',
  ],
  telescope: [
    '..........w.',
    '...w...ssc..',
    '.....ssss...',
    '...sssss....',
    '..ssss......',
    '.sss.b......',
    '..s..b......',
    '....b.b.....',
    '...b...b....',
    '..b.....b...',
    '............',
    'RRRRRRRRRRRR',
  ],
  fireworks: [
    '.....y......',
    '..y..y..y...',
    '...y.y.y....',
    '....yyy.....',
    'yyyy.w.yyyy.',
    '....yyy.....',
    '...y.y.y..p.',
    '..y..y..yppp',
    '.....y....p.',
    '.l..........',
    'lll.....c...',
    '.l.....ccc..',
  ],
};

export type ColourRun = { x: number; y: number; width: number; colour: string };

/** Horizontal runs of one colour, so a sprite draws with few rectangles. */
export function decorationRuns(pattern: readonly string[]): ColourRun[] {
  const runs: ColourRun[] = [];
  pattern.forEach((row, y) => {
    let start = -1;
    let current = '';
    for (let x = 0; x <= row.length; x += 1) {
      const ch = row[x] ?? '.';
      if (ch !== current) {
        const colour = DECORATION_PALETTE[current];
        if (start >= 0 && colour) runs.push({ x: start, y, width: x - start, colour });
        start = x;
        current = ch;
      }
    }
  });
  return runs;
}
