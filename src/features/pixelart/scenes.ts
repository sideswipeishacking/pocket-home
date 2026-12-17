/**
 * Ready-made scenes for every room kind and for cupboards, composed from furniture stamps, so the
 * house looks lived-in before anyone draws anything. Custom art (location_art) replaces them.
 */
import type { Location } from '@/db/schema';
import type { RoomKind } from '@/sprites/rooms';

import { SCENE_H, type FloorStyle, type PixelArt, type PlacedStamp, type WallStyle } from './art';
import { spriteSize } from './sprite';
import { stampById } from './stamps';

/** Bottom row of floor-standing furniture. */
const STAND = 27;

/** A stamp standing on the floor with its left edge at x. */
function onFloor(id: string, x: number, flip = false): PlacedStamp {
  const def = stampById(id);
  const h = def ? spriteSize(def.sprite).h : 0;
  return { id, x, y: STAND + 1 - h, ...(flip ? { flip } : {}) };
}

function at(id: string, x: number, y: number, flip = false): PlacedStamp {
  return { id, x, y, ...(flip ? { flip } : {}) };
}

function scene(
  wall: string,
  wallStyle: WallStyle,
  floor: string,
  floorStyle: FloorStyle,
  stamps: PlacedStamp[],
): PixelArt {
  return {
    v: 1,
    w: 48,
    h: SCENE_H,
    palette: [],
    pixels: null,
    stamps,
    wall,
    floor,
    wallStyle,
    floorStyle,
  };
}

const fridgeInside = (): PixelArt =>
  scene('#EAF6FF', 'tiles', '#BFE3F5', 'tiles', [
    at('board', 0, 10),
    at('board', 24, 10),
    at('board', 0, 21),
    at('board', 24, 21),
    at('bottles', 2, 1),
    at('jars', 14, 4),
    at('cans', 34, 2),
    at('jars', 4, 15),
    at('cans', 23, 13),
    at('bottles', 36, 12),
  ]);

const freezerInside = (): PixelArt =>
  scene('#CDEBFF', 'tiles', '#9DCFEA', 'tiles', [
    at('board', 3, 8),
    at('cans', 6, 0),
    at('jars', 15, 2),
    onFloor('freezer', 2),
    onFloor('boxes', 30),
  ]);

export const roomScenes: Record<RoomKind, () => PixelArt> = {
  kitchen: () =>
    scene('#FFE08A', 'stripes', '#E4604F', 'check', [
      at('window', 33, 1),
      at('wall-cabinet', 14, 3),
      onFloor('fridge', 1),
      onFloor('sink', 14),
      onFloor('stove', 32),
    ]),
  pantry: () =>
    scene('#F7D59C', 'brick', '#9C6B4A', 'planks', [
      at('ceiling-light', 20, 0),
      onFloor('pantry', 2),
      onFloor('boxes', 16),
      onFloor('pantry', 30),
    ]),
  fridge: fridgeInside,
  freezer: freezerInside,
  bathroom: () =>
    scene('#8FD8FF', 'tiles', '#6FB7E8', 'check', [
      at('shower', 3, 4),
      onFloor('bathtub', 1),
      at('towel-rail', 26, 3),
      at('mirror', 38, 4),
      onFloor('toilet', 26),
      onFloor('plant', 37),
    ]),
  toilet: () =>
    scene('#B9F0D8', 'tiles', '#C9B8F2', 'check', [
      at('towel-rail', 6, 7),
      at('picture', 33, 5),
      onFloor('toilet', 19),
      onFloor('plant', 33),
    ]),
  utility: () =>
    scene('#C8B6FF', 'brick', '#8E8FA8', 'tiles', [
      at('jar-shelf', 3, 3),
      at('board', 24, 10),
      at('toolbox', 28, 3),
      onFloor('washer', 2),
      onFloor('washer', 15, true),
      onFloor('laundry', 28),
      onFloor('broom', 41),
    ]),
  cleaning: () =>
    scene('#9BE8D0', 'tiles', '#6E7FA0', 'tiles', [
      at('board', 24, 10),
      at('bottles', 24, 1),
      at('cans', 36, 2),
      onFloor('mop', 4),
      onFloor('broom', 16),
      onFloor('laundry', 27),
    ]),
  hallway: () =>
    scene('#FFC7A1', 'stripes', '#A86A42', 'planks', [
      at('mirror', 17, 5),
      at('picture', 29, 6),
      at('clock', 39, 3),
      at('rug', 13, 26),
      onFloor('coat-rack', 3),
      onFloor('shoe-rack', 14),
      onFloor('plant', 36),
    ]),
  living: () =>
    scene('#FFA9C6', 'stripes', '#B5743F', 'planks', [
      at('window', 12, 1),
      at('picture', 27, 2),
      at('rug', 13, 26),
      onFloor('lamp', 1),
      onFloor('sofa', 9),
      onFloor('tv', 33),
    ]),
  bedroom: () =>
    scene('#B7A3FF', 'dots', '#C08552', 'planks', [
      at('window', 9, 2),
      onFloor('bed', 2),
      onFloor('nightstand', 26),
      at('table-lamp', 27, 13),
      onFloor('wardrobe', 34),
    ]),
  storage: () =>
    scene('#D9C6A5', 'brick', '#8A6E52', 'planks', [
      at('board', 2, 8),
      at('cans', 2, 0),
      at('jars', 10, 2),
      onFloor('boxes', 2),
      onFloor('boxes', 17, true),
      onFloor('bookshelf', 32),
    ]),
};

/** The inside of a cupboard: one shelf and a floor full of supplies. */
export function cupboardScene(): PixelArt {
  return scene('#9C6B45', 'plain', '#7A5236', 'planks', [
    at('board', 0, 11),
    at('board', 24, 11),
    at('jars', 2, 5),
    at('cereal', 20, 2),
    at('bottles', 28, 2),
    at('cans', 38, 3),
    onFloor('boxes', 1),
    onFloor('bottles', 16),
    onFloor('cans', 26),
    onFloor('cereal', 36),
  ]);
}

function guessKind(place: string): RoomKind | null {
  const name = place.toLowerCase();
  if (/freez|gefrier|tiefk/.test(name)) return 'freezer';
  if (/fridge|kühl|kuehl/.test(name)) return 'fridge';
  if (/pantry|vorrat|speis/.test(name)) return 'pantry';
  if (/kitchen|küche|kueche/.test(name)) return 'kitchen';
  if (/bath|bad/.test(name)) return 'bathroom';
  if (/toilet|wc|klo/.test(name)) return 'toilet';
  if (/clean|putz/.test(name)) return 'cleaning';
  if (/utility|laundry|wasch|keller|hwr/.test(name)) return 'utility';
  if (/hall|flur|diele|eingang/.test(name)) return 'hallway';
  if (/living|lounge|wohn/.test(name)) return 'living';
  if (/bed|schlaf|kinder/.test(name)) return 'bedroom';
  if (/storage|abstell|lager|garage|attic|dachboden/.test(name)) return 'storage';
  return null;
}

/**
 * Scene kind of a place. A room uses its stored kind (or a guess from its name); a cupboard is
 * named for what it is ("Kühlschrank" is a fridge) before it inherits its room's kind.
 */
export function sceneKind(location: Pick<Location, 'kind' | 'room' | 'cabinet'>): RoomKind | null {
  const stored = location.kind && location.kind in roomScenes ? (location.kind as RoomKind) : null;
  if (location.cabinet) return guessKind(location.cabinet) ?? stored;
  return stored ?? guessKind(location.room);
}

/**
 * The ready-made art for a place: a room shows its kind's scene, a cupboard shows its inside
 * (fridge and freezer cupboards show theirs).
 */
export function defaultArtFor(location: Pick<Location, 'kind' | 'room' | 'cabinet'>): PixelArt {
  const kind = sceneKind(location);
  if (location.cabinet) {
    if (kind === 'fridge') return fridgeInside();
    if (kind === 'freezer') return freezerInside();
    if (kind === 'cleaning') return roomScenes.cleaning();
    return cupboardScene();
  }
  return roomScenes[kind ?? 'storage']();
}
