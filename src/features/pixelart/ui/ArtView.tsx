import { memo, useMemo } from 'react';
import { PixelRatio, type StyleProp, type ViewStyle } from 'react-native';

import { PixelCanvas } from '@/sprites/PixelCanvas';

import { drawArt, SCENE_H, SCENE_W, type PixelArt } from '../art';

/** Points per scene pixel that fit `width`, on whole device pixels so every pixel is crisp. */
export function artUnit(width: number): number {
  const ratio = PixelRatio.get();
  return Math.max(1, Math.floor((width * ratio) / SCENE_W)) / ratio;
}

/** A room or cupboard picture (still): 48×32 scene pixels at the largest crisp size in `width`. */
function ArtViewImpl({
  art,
  width,
  night = false,
  style,
}: {
  art: PixelArt;
  width: number;
  night?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const rects = useMemo(() => drawArt(art, { night }).base, [art, night]);
  return (
    <PixelCanvas
      rects={rects}
      width={SCENE_W}
      height={SCENE_H}
      unit={artUnit(width)}
      style={style}
    />
  );
}

export const ArtView = memo(ArtViewImpl);
