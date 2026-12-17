import { memo, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { decorationArt, decorationRuns } from '../decorationArt';
import type { HouseDecoration } from '../levels';

/** No anti-aliasing where the renderer supports it (web); native draws whole-point rects. */
const crisp = { shapeRendering: 'crispEdges' } as Record<string, string>;

/** A house decoration as pixel art. Decorative: the label is always shown next to it. */
export const DecorationSprite = memo(function DecorationSprite({
  id,
  size = 48,
}: {
  id: HouseDecoration;
  size?: number;
}) {
  const runs = useMemo(() => decorationRuns(decorationArt[id]), [id]);
  return (
    <View aria-hidden style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 12 12" {...crisp}>
        {runs.map((r) => (
          <Rect key={`${r.x}-${r.y}`} x={r.x} y={r.y} width={r.width} height={1} fill={r.colour} />
        ))}
      </Svg>
    </View>
  );
});
