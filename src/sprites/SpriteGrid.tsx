import { Canvas, Picture, Skia, createPicture } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { View } from 'react-native';

import { integerScale } from './generate';
import { resolveSprite } from './product-sprite';
import type { SpriteGridProps } from './SpriteGrid.types';
import { SPRITE_SIZE } from './templates';

/**
 * Many sprites in one Skia canvas (shelf and stocktake grids), drawn as a single picture.
 * Touch targets and screen-reader labels come from the cells the caller renders on top.
 */
export function SpriteGrid({ items, columns, cell, gap = 0 }: SpriteGridProps) {
  const scale = integerScale(cell);
  const drawn = scale * SPRITE_SIZE;
  const inset = Math.floor((cell - drawn) / 2);
  const rows = Math.ceil(items.length / columns);
  const width = columns * cell + (columns - 1) * gap;
  const height = rows * cell + Math.max(0, rows - 1) * gap;

  const picture = useMemo(
    () =>
      createPicture((canvas) => {
        const paint = Skia.Paint();
        paint.setAntiAlias(false);
        items.forEach((item, index) => {
          const resolved = resolveSprite(item);
          if (!resolved) return;
          const ox = (index % columns) * (cell + gap) + inset;
          const oy = Math.floor(index / columns) * (cell + gap) + inset;
          for (const run of resolved.runs) {
            paint.setColor(Skia.Color(run.colour));
            canvas.drawRect(
              Skia.XYWHRect(ox + run.x * scale, oy + run.y * scale, run.width * scale, scale),
              paint,
            );
          }
        });
      }),
    [items, columns, cell, gap, inset, scale],
  );

  return (
    <View style={{ width, height }} aria-hidden>
      <Canvas style={{ width, height }}>
        <Picture picture={picture} />
      </Canvas>
    </View>
  );
}
