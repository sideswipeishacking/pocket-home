import { Canvas, Picture, Skia, createPicture } from '@shopify/react-native-skia';
import { StyleSheet, View } from 'react-native';
import { useDerivedValue } from 'react-native-reanimated';

import { colors } from '@/theme';

import { CAPACITY, STRIDE, colourIndexOf, particleState, type ParticlePool } from './particles';
import { FILL } from './motion';

const OUTLINE = colors.outline;

/**
 * Native: every live particle drawn into one Skia picture, rebuilt on the UI thread each frame
 * while the pool's clock runs (and not at all when nothing is alive).
 */
export function ParticleCanvas({ pool, clock, palette }: ParticlePool) {
  const picture = useDerivedValue(() => {
    const arr = pool.get();
    const now = clock.get();
    const table = palette.get();
    return createPicture((canvas) => {
      const paint = Skia.Paint();
      paint.setAntiAlias(false);
      const fills = table.map((c) => Skia.Color(c));
      const shadow = Skia.Color(OUTLINE);
      const out = [0, 0, 0, 0];
      for (let i = 0; i < CAPACITY; i += 1) {
        const base = i * STRIDE;
        if (!particleState(arr, base, now, out)) continue;
        const [x = 0, y = 0, size = 0, alpha = 0] = out;
        const left = x - size / 2;
        const top = y - size / 2;
        // A hard navy drop pixel keeps light particles readable on light content.
        paint.setColor(shadow);
        paint.setAlphaf(alpha * 0.55);
        canvas.drawRect(Skia.XYWHRect(left + 2, top + 2, size, size), paint);
        paint.setColor(fills[colourIndexOf(arr, base)] ?? fills[0]!);
        paint.setAlphaf(alpha);
        canvas.drawRect(Skia.XYWHRect(left, top, size, size), paint);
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
