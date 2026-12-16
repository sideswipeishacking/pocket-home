import type { SpriteSource } from './product-sprite';

export type SpriteGridProps = {
  items: SpriteSource[];
  columns: number;
  /** Cell size in points; sprites are drawn at the largest whole-number scale that fits. */
  cell: number;
  gap?: number;
};
