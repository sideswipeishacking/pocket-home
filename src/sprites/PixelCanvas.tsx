import {
  Canvas,
  Picture,
  Skia,
  createPicture,
  type SkCanvas,
  type SkColor,
  type SkPicture,
} from '@shopify/react-native-skia';
import { memo, useEffect, useMemo, useState } from 'react';
import { PixelRatio, Platform, View } from 'react-native';

import type { PixelCanvasProps } from './PixelCanvas.types';
import type { PixelRect } from './rects';

const colourCache = new Map<string, SkColor>();
function skColour(hex: string): SkColor {
  let colour = colourCache.get(hex);
  if (!colour) {
    colour = Skia.Color(hex);
    colourCache.set(hex, colour);
  }
  return colour;
}

/**
 * Draw a list of art-pixel rectangles at `unit` points per pixel, anti-aliasing off. Edges are
 * snapped to device pixels, so a fractional unit still gives hard edges (never a blurred seam).
 */
export function drawPixelRects(
  canvas: SkCanvas,
  rects: readonly PixelRect[],
  unit: number,
  ox = 0,
  oy = 0,
): void {
  const ratio = PixelRatio.get();
  const snap = (v: number) => Math.round(v * ratio) / ratio;
  const paint = Skia.Paint();
  paint.setAntiAlias(false);
  for (const r of rects) {
    const x0 = snap(ox + r.x * unit);
    const y0 = snap(oy + r.y * unit);
    const x1 = snap(ox + (r.x + r.w) * unit);
    const y1 = snap(oy + (r.y + r.h) * unit);
    if (x1 <= x0 || y1 <= y0) continue;
    paint.setColor(skColour(r.c));
    paint.setAlphaf(r.a ?? 1);
    canvas.drawRect(Skia.XYWHRect(x0, y0, x1 - x0, y1 - y0), paint);
  }
}

/** A recorded picture of a draw list, for canvases that animate around it. */
export function pixelPicture(rects: readonly PixelRect[], unit: number): SkPicture {
  return createPicture((canvas) => drawPixelRects(canvas, rects, unit));
}

/**
 * On Android a canvas on a screen that is still sliding in can draw its first frame before its
 * view is attached to the window ("SurfaceTexture is not attached"). That frame is partly lost,
 * and a still picture is never drawn again, so half the art stays blank. Draw once more after
 * the screen has settled.
 */
const SETTLE_MS = 450;
function useSettledRedraw(): number {
  const [pass, setPass] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const timer = setTimeout(() => setPass(1), SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);
  return pass;
}

/** One static piece of pixel art in its own Skia canvas (recorded once as a picture). */
function PixelCanvasImpl({ rects, width, height, unit, style }: PixelCanvasProps) {
  const picture = useMemo(() => pixelPicture(rects, unit), [rects, unit]);
  const pass = useSettledRedraw();
  const size = { width: width * unit, height: height * unit };
  return (
    <View style={[size, style]} aria-hidden pointerEvents="none">
      <Canvas style={size}>
        <Picture key={pass} picture={picture} />
      </Canvas>
    </View>
  );
}

export const PixelCanvas = memo(PixelCanvasImpl);
