/**
 * Original pixel art for the garden and roof decorations the household unlocks by levelling up,
 * on the shared sprite palette. Two-frame sprites animate in the dollhouse (sway, wave, peek).
 */
import type { Sprite } from '@/features/pixelart/sprite';

const repeat = (row: string, times: number): string[] => Array.from({ length: times }, () => row);

export const flowersSprite: Sprite = {
  grid: ['.r.....v..', 'rYr.y.vYv.', '.r.yoy.v..', '.l..l..l..', 'Ll.lL.lL..', 'LlLlLlLlL.'],
  alt: ['..r.....v.', '.rYr.y.vYv', '..r.yoy.v.', '.l..l..l..', 'Ll.lL.lL..', 'LlLlLlLlL.'],
};

export const mailboxSprite: Sprite = {
  grid: [
    '.kkkkk..',
    'krrrrrkk',
    'krwwwrky',
    'krrrrrky',
    'kRRRRRk.',
    '.kkkkk..',
    ...repeat('...kBk..', 4),
    '..kkkkk.',
  ],
};

export const catSprite: Sprite = {
  grid: [
    '.k...k....',
    'kok.kok...',
    'koooook..k',
    'kokokok.ko',
    'kooYook.ko',
    '.kooooookk',
    '.koooooook',
    '.kkkkkkkk.',
  ],
  alt: [
    '.k...k....',
    'kok.kok...',
    'koooook...',
    'kokokok.kk',
    'kooYook.ko',
    '.kooooookk',
    '.koooooook',
    '.kkkkkkkk.',
  ],
};

export const treeSprite: Sprite = {
  grid: [
    '.....kkkkk.....',
    '...kkllllLkk...',
    '..kllLllllllk..',
    '.kllllllLlllLk.',
    '.klLlllllllllk.',
    'kllllLlllrlllLk',
    'klllllllllllllk',
    'kLllrlllllLlllk',
    'klLlllllLllllLk',
    'kLLllllllllLLLk',
    '.kLLlllLllLLLk.',
    '.kLLLLLLLLLLLk.',
    '..kkLLLLLLLkk..',
    '....kkkkkkk....',
    ...repeat('......kBk......', 7),
    '.....kBBBk.....',
    '.....kkkkk.....',
  ],
  alt: [
    '......kkkkk....',
    '....kkllllLkk..',
    '...kllLllllllk.',
    '.kllllllLlllLk.',
    '.klLlllllllllk.',
    'kllllLlllrlllLk',
    'klllllllllllllk',
    'kLllrlllllLlllk',
    'klLlllllLllllLk',
    'kLLllllllllLLLk',
    '.kLLlllLllLLLk.',
    '.kLLLLLLLLLLLk.',
    '..kkLLLLLLLkk..',
    '....kkkkkkk....',
    ...repeat('......kBk......', 7),
    '.....kBBBk.....',
    '.....kkkkk.....',
  ],
};

export const birdHouseSprite: Sprite = {
  grid: [
    '...k...',
    '..kRk..',
    '.kRRRk.',
    'kRRRRRk',
    'kkkkkkk',
    '.kbbbk.',
    '.kbkbk.',
    '.kbbbk.',
    '.kkkkk.',
  ],
  alt: [
    '...k...',
    '..kRk..',
    '.kRRRk.',
    'kRRRRRk',
    'kkkkkkk',
    '.kbbbk.',
    '.kbybk.',
    '.kbbbk.',
    '.kkkkk.',
  ],
};

export const flagSprite: Sprite = {
  grid: [
    'kk.......',
    'kGkkkkk..',
    'kGcccyck.',
    'kGccyyyck',
    'kGcccyck.',
    'kGkkkkk..',
    ...repeat('kG.......', 4),
    'kk.......',
  ],
  alt: [
    'kk.......',
    'kGkkkk...',
    'kGcccykk.',
    'kGccyyyck',
    'kGcccyckk',
    'kGkkkkkk.',
    ...repeat('kG.......', 4),
    'kk.......',
  ],
};

export const pondSprite: Sprite = {
  grid: [
    '...kkkkkkkkkkkkkk...',
    '.kkCCcCClCCCCcCCCkk.',
    'kCCCCCCwcCCCCCCCwCCk',
    '.kkCCCCCCCCCCCCCCkk.',
    '...kkkkkkkkkkkkkk...',
  ],
  alt: [
    '...kkkkkkkkkkkkkk...',
    '.kkCCCCClCcCCCCCCkk.',
    'kCCCCwCCCCCCwcCCCCCk',
    '.kkCCCCCCCCCCCCCCkk.',
    '...kkkkkkkkkkkkkk...',
  ],
};

export const balloonsSprite: Sprite = {
  grid: [
    '.kkk.......',
    'krrrk..kkk.',
    'krwrk.kcwck',
    'krrrk.kccck',
    '.kkk..kccck',
    '..k....kkk.',
    '..k.....k..',
    '...k...k...',
    '....k.k....',
    '.....k.....',
    '.....k.....',
    '.....k.....',
  ],
};

export const telescopeSprite: Sprite = {
  grid: [
    '......kkk',
    '....kkGck',
    '..kkGGGk.',
    'kkGGGkk..',
    'kGGkk....',
    '.kkkk....',
    '...kkk...',
    '..k.k.k..',
    '.k..k..k.',
  ],
};
