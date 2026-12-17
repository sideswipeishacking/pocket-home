import { roomKinds } from '@/sprites/rooms';

import { artBytes, drawArt, FLOOR_Y, parseArt, SCENE_H, SCENE_W, serialiseArt } from './art';
import { cupboardScene, defaultArtFor, roomScenes, sceneKind } from './scenes';
import { SPRITE_PALETTE, spriteSize, type Sprite } from './sprite';
import { STAMPS, stampById } from './stamps';

function checkGrid(name: string, grid: readonly string[], width: number) {
  grid.forEach((row, y) => {
    if (row.length !== width)
      throw new Error(`${name} row ${y} is ${row.length} wide, not ${width}`);
    for (const ch of row) {
      if (ch !== '.' && !SPRITE_PALETTE[ch]) throw new Error(`${name} uses unknown colour '${ch}'`);
    }
  });
}

function checkSprite(name: string, sprite: Sprite) {
  const { w, h } = spriteSize(sprite);
  expect(w).toBeGreaterThan(0);
  checkGrid(name, sprite.grid, w);
  for (const frame of [sprite.alt, sprite.night]) {
    if (!frame) continue;
    expect(frame).toHaveLength(h);
    checkGrid(name, frame, w);
  }
}

describe('stamp library', () => {
  it('has about thirty stamps with unique ids', () => {
    expect(STAMPS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(STAMPS.map((s) => s.id)).size).toBe(STAMPS.length);
  });

  it('draws every stamp as a rectangular grid in palette colours that fits a scene', () => {
    for (const stamp of STAMPS) {
      checkSprite(stamp.id, stamp.sprite);
      const { w, h } = spriteSize(stamp.sprite);
      expect(w).toBeLessThanOrEqual(SCENE_W);
      expect(h).toBeLessThanOrEqual(SCENE_H);
      if (stamp.glow) {
        expect(stamp.glow.x).toBeLessThan(w);
        expect(stamp.glow.y).toBeLessThan(h);
      }
    }
  });
});

describe('ready-made scenes', () => {
  const scenes = [
    ...roomKinds.map((kind) => [kind, roomScenes[kind]()] as const),
    ['cupboard', cupboardScene()] as const,
  ];

  it.each(scenes)('%s uses known stamps, inside the scene', (_, art) => {
    expect(art.stamps.length).toBeGreaterThanOrEqual(3);
    for (const placed of art.stamps) {
      const def = stampById(placed.id);
      expect(def).not.toBeNull();
      const { w, h } = spriteSize(def!.sprite);
      expect(placed.x).toBeGreaterThanOrEqual(0);
      expect(placed.y).toBeGreaterThanOrEqual(0);
      expect(placed.x + w).toBeLessThanOrEqual(SCENE_W);
      expect(placed.y + h).toBeLessThanOrEqual(SCENE_H);
      if (def!.mount === 'floor') expect(placed.y + h).toBeGreaterThan(FLOOR_Y);
    }
  });

  it.each(scenes)('%s survives a save and load and stays small', (_, art) => {
    expect(parseArt(serialiseArt(art))).toEqual(art);
    expect(artBytes(art)).toBeLessThan(2000);
    expect(drawArt(art).base.length).toBeGreaterThan(20);
  });

  it('gives each room kind its own look', () => {
    const walls = new Set(roomKinds.map((kind) => roomScenes[kind]().wall));
    expect(walls.size).toBeGreaterThanOrEqual(roomKinds.length - 1);
  });
});

describe('defaultArtFor', () => {
  const place = (kind: string | null, room: string, cabinet: string | null = null) => ({
    kind,
    room,
    cabinet,
  });

  it('uses the room kind, or guesses it from the name', () => {
    expect(defaultArtFor(place('bathroom', 'Upstairs'))).toEqual(roomScenes.bathroom());
    expect(defaultArtFor(place(null, 'Küche'))).toEqual(roomScenes.kitchen());
    expect(defaultArtFor(place(null, 'Somewhere'))).toEqual(roomScenes.storage());
  });

  it('shows a cupboard inside, or a fridge or freezer when the cupboard is one', () => {
    expect(defaultArtFor(place('kitchen', 'Kitchen', 'Pantry'))).toEqual(cupboardScene());
    expect(defaultArtFor(place('kitchen', 'Kitchen', 'Fridge'))).toEqual(roomScenes.fridge());
    expect(defaultArtFor(place('kitchen', 'Kitchen', 'Gefrierschrank'))).toEqual(
      roomScenes.freezer(),
    );
    expect(sceneKind(place('kitchen', 'Kitchen', 'Top drawer'))).toBe('kitchen');
  });
});
