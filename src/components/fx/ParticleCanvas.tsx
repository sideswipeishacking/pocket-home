import { Canvas, Picture, Skia, createPicture } from '@shopify/react-native-skia';
import { StyleSheet, View } from 'react-native';
import { useDerivedValue } from 'react-native-reanimated';

import { colors } from '@/theme';

import {
  CAPACITY,
  STRIDE,
  colourIndexOf,
  particleState,
  rgbaOf,
  type ParticlePool,
} from './particles';
import { FILL } from './motion';

const OUTLINE = colors.outline;

/**
 * Native: every live particle drawn into one Skia picture, rebuilt on the UI thread each frame
 * while the pool's clock runs (and not at all when nothing is alive).
 *
 * Everything in the worklet below runs on the UI thread, where only worklets and Skia's native
 * objects can be called. Colours are converted with `rgbaOf` and rectangles are plain objects:
 * Skia.Color here crashed the app on launch in release builds.
 */
export function ParticleCanvas({ pool, clock, palette }: ParticlePool) {
  const picture = useDerivedValue(() => {
    const arr = pool.get();
    const now = clock.get();
    const table = palette.get();
    const fills: Float32Array[] = [];
    for (let i = 0; i < table.length; i += 1) fills.push(rgbaOf(table[i] ?? ''));
    const shadow = rgbaOf(OUTLINE);
    const fallback = fills[0] ?? rgbaOf('');
    return createPicture((canvas) => {
      const paint = Skia.Paint();
      paint.setAntiAlias(false);
      const out = [0, 0, 0, 0];
      for (let i = 0; i < CAPACITY; i += 1) {
        const base = i * STRIDE;
        if (!particleState(arr, base, now, out)) continue;
        const x = out[0] ?? 0;
        const y = out[1] ?? 0;
        const size = out[2] ?? 0;
        const alpha = out[3] ?? 0;
        const left = x - size / 2;
        const top = y - size / 2;
        // A hard navy drop pixel keeps light particles readable on light content.
        paint.setColor(shadow);
        paint.setAlphaf(alpha * 0.55);
        canvas.drawRect({ x: left + 2, y: top + 2, width: size, height: size }, paint);
        paint.setColor(fills[colourIndexOf(arr, base)] ?? fallback);
        paint.setAlphaf(alpha);
        canvas.drawRect({ x: left, y: top, width: size, height: size }, paint);
      }
    });
  });

  return (
    <View style={styles.fill}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Picture picture={picture} />
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...FILL, pointerEvents: 'none' },
});
