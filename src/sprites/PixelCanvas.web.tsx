import { memo } from 'react';
import { View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import type { PixelCanvasProps } from './PixelCanvas.types';

/** Pixel art: no anti-aliasing where the renderer supports it (web). */
const crisp = { shapeRendering: 'crispEdges' } as Record<string, string>;

/** Web fallback: Skia needs CanvasKit on web, so the same draw list becomes SVG rects. */
function PixelCanvasImpl({ rects, width, height, unit, style }: PixelCanvasProps) {
  const size = { width: width * unit, height: height * unit };
  return (
    <View style={[size, style]} aria-hidden pointerEvents="none">
      <Svg
        width={size.width}
        height={size.height}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        {...crisp}>
        {rects.map((r, i) => (
          <Rect
            key={i}
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            fill={r.c}
            fillOpacity={r.a ?? 1}
          />
        ))}
      </Svg>
    </View>
  );
}

export const PixelCanvas = memo(PixelCanvasImpl);
