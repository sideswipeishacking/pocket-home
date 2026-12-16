import { memo } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { categoryFor } from '@/features/inventory/categories';

import { integerScale } from './generate';
import { resolveSprite, type SpriteSource } from './product-sprite';
import { RoomTile } from './RoomTile';
import { SPRITE_SIZE } from './templates';

/** Pixel art: no anti-aliasing where the renderer supports it (web). Native draws whole-point rects. */
const crisp = { shapeRendering: 'crispEdges' } as Record<string, string>;

type Props = {
  product: SpriteSource;
  /** Box size in points. The sprite is drawn at the largest whole-number scale that fits. */
  size: number;
  /** Spoken label. Omit when the product name is shown next to the sprite. */
  label?: string;
  style?: StyleProp<ViewStyle>;
};

function SpriteViewImpl({ product, size, label, style }: Props) {
  const resolved = resolveSprite(product);
  const a11y = {
    accessible: !!label,
    role: label ? ('img' as const) : undefined,
    'aria-label': label,
    'aria-hidden': !label,
  };
  if (!resolved) {
    // Generation failed: show the category's room tile as its glyph.
    return (
      <View style={[{ width: size, height: size }, style]} {...a11y}>
        <RoomTile kind={categoryFor(product.category).fallbackTile} size={size} />
      </View>
    );
  }
  const drawn = integerScale(size) * SPRITE_SIZE;
  return (
    <View
      style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}
      {...a11y}>
      <Svg width={drawn} height={drawn} viewBox="0 0 16 16" {...crisp}>
        {resolved.runs.map((run) => (
          <Rect
            key={`${run.x}-${run.y}`}
            x={run.x}
            y={run.y}
            width={run.width}
            height={1}
            fill={run.colour}
          />
        ))}
      </Svg>
    </View>
  );
}

/** A product sprite rendered with SVG rects. Memoised per product sprite and size. */
export const SpriteView = memo(
  SpriteViewImpl,
  (a, b) =>
    a.size === b.size &&
    a.label === b.label &&
    a.style === b.style &&
    a.product.name === b.product.name &&
    a.product.brand === b.product.brand &&
    a.product.category === b.product.category &&
    a.product.sprite_seed === b.product.sprite_seed &&
    a.product.sprite_template === b.product.sprite_template,
);
