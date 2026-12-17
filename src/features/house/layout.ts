/**
 * Where everything goes in the dollhouse, in art pixels. The whole scene is drawn at one pixel
 * size (`unit` points per art pixel, always a whole number of device pixels), chosen so the house
 * fills the width it is given without getting too tall.
 */
import { SCENE_H, SCENE_W } from '@/features/pixelart/art';

export const ROOM_W = SCENE_W;
export const ROOM_H = SCENE_H;
/** Outside walls, left and right. */
export const WALL = 3;
/** Wall between two rooms. */
export const DIVIDER = 2;
/** Beam between floors (and the foundation under the ground floor). */
export const SLAB = 3;
/** Roof overhang past the walls. */
export const EAVE = 4;
/** Sky above the ridge (sun, moon, clouds, flag). */
export const SKY_TOP = 18;
/** Grass and soil under the house. */
export const GROUND = 13;
/** Garden on each side, at least (tree, mailbox, pond). */
export const SIDE = 20;
/** Half the flat ridge on top of the roof. */
const RIDGE_HALF = 5;

export type Slot = {
  x: number;
  y: number;
  /** 0 = top floor. */
  floor: number;
  column: number;
  /** Index into the rooms list, or null for a filler (stairs). */
  room: number | null;
};

export type HouseLayout = {
  columns: number;
  floors: number;
  /** Points per art pixel. */
  unit: number;
  /** Scene size in art pixels. */
  width: number;
  height: number;
  body: { x: number; y: number; w: number; h: number };
  roof: { y: number; h: number; step: number; x0: number; x1: number };
  groundY: number;
  slots: Slot[];
};

export function bodyWidth(columns: number): number {
  return 2 * WALL + columns * ROOM_W + (columns - 1) * DIVIDER;
}

/** Roof rows step in by `step` pixels each side; wide houses get a flatter roof. */
export function roofShape(columns: number): { h: number; step: number } {
  const half = bodyWidth(columns) / 2 + EAVE;
  const step = Math.max(2, Math.ceil(half / 28));
  return { h: Math.ceil((half - RIDGE_HALF) / step) + 1, step };
}

function sceneHeight(columns: number, floors: number): number {
  return SKY_TOP + roofShape(columns).h + SLAB + floors * (ROOM_H + SLAB) + GROUND;
}

/**
 * Pick columns and pixel size for `count` rooms in `widthPt` points: the biggest pixels that keep
 * the house no taller than `maxHeightPt`, then the fewest floors, then the fewest empty slots.
 */
export function houseLayout(
  count: number,
  widthPt: number,
  pixelRatio: number,
  maxHeightPt: number = Math.max(widthPt * 1.35, 440),
): HouseLayout {
  const rooms = Math.max(1, count);
  type Candidate = { columns: number; floors: number; unitPx: number; heightPt: number };
  const candidates: Candidate[] = [];
  for (let columns = 1; columns <= Math.min(4, rooms); columns += 1) {
    const needed = bodyWidth(columns) + 2 * SIDE;
    const unitPx = Math.min(
      Math.floor(5 * pixelRatio),
      Math.floor((widthPt * pixelRatio) / needed),
    );
    if (unitPx < 1) continue;
    const floors = Math.ceil(rooms / columns);
    candidates.push({
      columns,
      floors,
      unitPx,
      heightPt: (sceneHeight(columns, floors) * unitPx) / pixelRatio,
    });
  }
  if (candidates.length === 0)
    candidates.push({ columns: 1, floors: rooms, unitPx: 1, heightPt: 0 });
  const fitting = candidates.filter((c) => c.heightPt <= maxHeightPt);
  const pool = fitting.length > 0 ? fitting : candidates;
  pool.sort(
    (a, b) =>
      (fitting.length > 0 ? b.unitPx - a.unitPx : a.heightPt - b.heightPt) ||
      a.floors - b.floors ||
      a.columns * a.floors - rooms - (b.columns * b.floors - rooms),
  );
  const best = pool[0]!;
  return layoutFor(rooms, best.columns, best.unitPx / pixelRatio, widthPt);
}

/** The full geometry for a chosen column count and unit. */
export function layoutFor(
  count: number,
  columns: number,
  unit: number,
  widthPt: number,
): HouseLayout {
  const floors = Math.ceil(Math.max(1, count) / columns);
  const width = Math.max(bodyWidth(columns) + 2 * SIDE, Math.floor(widthPt / unit));
  const height = sceneHeight(columns, floors);
  const bodyW = bodyWidth(columns);
  const roof = roofShape(columns);
  const bodyX = Math.floor((width - bodyW) / 2);
  const roofY = SKY_TOP;
  const bodyY = roofY + roof.h;
  const bodyH = SLAB + floors * (ROOM_H + SLAB);
  const slots: Slot[] = [];
  for (let floor = 0; floor < floors; floor += 1) {
    const fromBottom = floors - 1 - floor;
    for (let column = 0; column < columns; column += 1) {
      const index = fromBottom * columns + column;
      slots.push({
        x: bodyX + WALL + column * (ROOM_W + DIVIDER),
        y: bodyY + SLAB + floor * (ROOM_H + SLAB),
        floor,
        column,
        room: index < count ? index : null,
      });
    }
  }
  return {
    columns,
    floors,
    unit,
    width,
    height,
    body: { x: bodyX, y: bodyY, w: bodyW, h: bodyH },
    roof: { y: roofY, h: roof.h, step: roof.step, x0: bodyX - EAVE, x1: bodyX + bodyW + EAVE },
    groundY: bodyY + bodyH,
    slots,
  };
}
