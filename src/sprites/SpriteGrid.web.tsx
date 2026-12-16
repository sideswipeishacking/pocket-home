import { View } from 'react-native';

import type { SpriteGridProps } from './SpriteGrid.types';
import { SpriteView } from './SpriteView';

/** Web fallback: Skia needs CanvasKit on web, so draw each sprite with SVG instead. */
export function SpriteGrid({ items, columns, cell, gap = 0 }: SpriteGridProps) {
  return (
    <View
      aria-hidden
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        width: columns * cell + (columns - 1) * gap,
        gap,
      }}>
      {items.map((item, index) => (
        <SpriteView key={`${index}-${item.name}`} product={item} size={cell} />
      ))}
    </View>
  );
}
