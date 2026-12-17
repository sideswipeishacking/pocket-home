import { roomScenes } from '@/features/pixelart/scenes';
import { unlockedDecorations } from '@/features/rewards/levels';
import { rectBounds } from '@/sprites/rects';

import { bodyWidth, houseLayout, ROOM_H, ROOM_W } from './layout';
import { badgeHop, layerMotion } from './motion';
import { buildHouse, buildSky, lightFor } from './scene';
import { skyAt, sunTimes } from './sky';

const at = (iso: string) => new Date(iso);

describe('houseLayout', () => {
  it.each([1, 2, 3, 5, 7, 9, 12])('fits %i rooms on a phone, with whole device pixels', (n) => {
    const layout = houseLayout(n, 390, 3);
    expect(layout.width * layout.unit).toBeLessThanOrEqual(390 + 1e-6);
    expect(Number.isInteger(Math.round(layout.unit * 3 * 1e6) / 1e6)).toBe(true);
    expect(layout.slots.filter((s) => s.room !== null)).toHaveLength(n);
    expect(layout.slots).toHaveLength(layout.columns * layout.floors);
    expect(layout.height * layout.unit).toBeLessThanOrEqual(Math.max(390 * 1.35, 440) + 1e-6);
    // Rooms are big enough to tap.
    expect(ROOM_W * layout.unit).toBeGreaterThanOrEqual(80);
  });

  it('puts the first rooms on the ground floor, left to right', () => {
    const layout = houseLayout(5, 390, 3);
    const first = layout.slots.find((s) => s.room === 0)!;
    expect(first.floor).toBe(layout.floors - 1);
    expect(first.column).toBe(0);
  });

  it('keeps rooms inside the house body and apart', () => {
    const layout = houseLayout(7, 560, 2);
    const { body } = layout;
    for (const s of layout.slots) {
      expect(s.x).toBeGreaterThanOrEqual(body.x);
      expect(s.x + ROOM_W).toBeLessThanOrEqual(body.x + body.w);
      expect(s.y + ROOM_H).toBeLessThanOrEqual(layout.groundY);
    }
    expect(body.w).toBe(bodyWidth(layout.columns));
  });

  it('uses bigger pixels when there is more room', () => {
    expect(houseLayout(4, 560, 2).unit).toBeGreaterThan(houseLayout(4, 320, 2).unit);
  });
});

describe('sky', () => {
  it('has longer days in summer than in winter (northern time zones)', () => {
    const summer = sunTimes(at('2026-06-21T12:00:00'));
    const winter = sunTimes(at('2026-12-21T12:00:00'));
    const length = (t: { sunrise: number; sunset: number }) => t.sunset - t.sunrise;
    if (new Date(2026, 0, 1).getTimezoneOffset() >= new Date(2026, 6, 1).getTimezoneOffset()) {
      expect(length(summer)).toBeGreaterThan(length(winter));
    }
  });

  it('goes night → dawn → day → dusk → night', () => {
    const { sunrise, sunset } = sunTimes(at('2026-03-20T12:00:00'));
    const time = (h: number) => {
      const d = at('2026-03-20T00:00:00');
      d.setMinutes(Math.round(h * 60));
      return d;
    };
    expect(skyAt(time(sunrise - 2)).phase).toBe('night');
    expect(skyAt(time(sunrise - 0.5)).phase).toBe('dawn');
    expect(skyAt(time(12.5)).phase).toBe('day');
    expect(skyAt(time(sunset - 0.5)).phase).toBe('dusk');
    expect(skyAt(time(sunset + 2)).phase).toBe('night');
    expect(skyAt(time(12.5)).lights).toBe(0);
    expect(skyAt(time(sunset + 2)).lights).toBe(1);
    expect(skyAt(time(sunset + 2)).stars).toBeGreaterThan(0.9);
    expect(skyAt(time(12.5)).body?.kind).toBe('sun');
    expect(skyAt(time(sunset + 3)).body?.kind).toBe('moon');
  });
});

describe('scene', () => {
  const rooms = ['kitchen', 'bathroom', 'living', 'bedroom', 'utility'] as const;
  const art = rooms.map((k) => roomScenes[k]());
  const layout = houseLayout(art.length, 390, 3);
  const noon = skyAt(at('2026-06-21T12:30:00'));
  const midnight = skyAt(at('2026-06-21T00:30:00'));

  it('draws everything inside the scene', () => {
    for (const sky of [noon, midnight]) {
      const house = buildHouse(layout, art, lightFor(sky), unlockedDecorations(30));
      const skyScene = buildSky(layout, sky, unlockedDecorations(30));
      for (const rects of [house.rects, skyScene.rects]) {
        const b = rectBounds(rects);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.y).toBeGreaterThanOrEqual(0);
        expect(b.x + b.w).toBeLessThanOrEqual(layout.width);
        expect(b.y + b.h).toBeLessThanOrEqual(layout.height);
      }
      expect(house.rects.length).toBeLessThan(9000);
    }
  });

  it('animates the scene in a handful of layers', () => {
    const house = buildHouse(layout, art, lightFor(midnight), unlockedDecorations(30));
    const sky = buildSky(layout, midnight, unlockedDecorations(30));
    const layers = [...house.layers, ...sky.layers];
    expect(layers.length).toBeLessThan(40);
    expect(new Set(layers.map((l) => l.key)).size).toBe(layers.length);
    expect(layers.some((l) => l.key === 'glows')).toBe(true);
    expect(layers.some((l) => l.key.startsWith('firework'))).toBe(true);
  });

  it('only lights lamps and sets off fireworks at night', () => {
    const house = buildHouse(layout, art, lightFor(noon), unlockedDecorations(30));
    const sky = buildSky(layout, noon, unlockedDecorations(30));
    expect(house.layers.some((l) => l.key === 'glows')).toBe(false);
    expect(sky.layers.some((l) => l.key.startsWith('firework'))).toBe(false);
  });

  it('adds decorations as levels unlock them', () => {
    const plain = buildHouse(layout, art, lightFor(noon), unlockedDecorations(1));
    const decorated = buildHouse(layout, art, lightFor(noon), unlockedDecorations(30));
    expect(decorated.rects.length).toBeGreaterThan(plain.rects.length);
    expect(decorated.layers.some((l) => l.key === 'balloons')).toBe(true);
    expect(plain.layers.some((l) => l.key === 'balloons')).toBe(false);
  });
});

describe('motion', () => {
  it('moves in whole art pixels and shows one flip frame at a time', () => {
    for (let t = 0; t < 10; t += 0.37) {
      const a = layerMotion({ kind: 'flip', frame: 0, period: 0.6, offset: 0 }, t, 1);
      const b = layerMotion({ kind: 'flip', frame: 1, period: 0.6, offset: 0 }, t, 1);
      expect(a.o + b.o).toBe(1);
      const cloud = layerMotion(
        { kind: 'drift', start: 0, speed: 1.3, span: 200, width: 14 },
        t,
        1,
      );
      expect(Number.isInteger(cloud.x)).toBe(true);
      const smoke = layerMotion({ kind: 'smoke', index: 1 }, t, 1);
      expect(Number.isInteger(smoke.y)).toBe(true);
    }
  });

  it('keeps badges still at time zero (reduced motion)', () => {
    for (const phase of [0.5, 1.2, 2.3]) expect(badgeHop(0, phase)).toBe(0);
  });
});
