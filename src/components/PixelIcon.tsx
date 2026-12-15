import { memo, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { colors } from '@/theme';

import { pixelIcons, toRuns, type PixelIconName } from './pixelIcons';

type Props = {
  name: PixelIconName;
  /** Rendered size in points. Multiples of 12 keep every pixel on the grid. */
  size?: number;
  color?: string;
  /** Leave empty for decorative icons that sit next to a visible label. */
  accessibilityLabel?: string;
};

function PixelIconBase({
  name,
  size = 24,
  color = colors.text.primary,
  accessibilityLabel,
}: Props) {
  const pattern = pixelIcons[name];
  const runs = useMemo(() => toRuns(pattern), [pattern]);
  const grid = pattern.length;
  const decorative = !accessibilityLabel;

  // Accessibility props live on a View: an <svg> element on web doesn't understand the native ones,
  // and aria-hidden maps to accessibilityElementsHidden / no-hide-descendants on iOS / Android.
  return (
    <View
      accessible={!decorative}
      role={decorative ? undefined : 'img'}
      aria-label={accessibilityLabel}
      aria-hidden={decorative}
      style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox={`0 0 ${grid} ${grid}`}>
        {runs.map((run) => (
          <Rect
            key={`${run.x}-${run.y}`}
            x={run.x}
            y={run.y}
            width={run.width}
            height={1}
            fill={color}
          />
        ))}
      </Svg>
    </View>
  );
}

export const PixelIcon = memo(PixelIconBase);
