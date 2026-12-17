import type { StyleProp, ViewStyle } from 'react-native';

import type { PixelRect } from './rects';

export type PixelCanvasProps = {
  rects: readonly PixelRect[];
  /** Size of the drawing in art pixels. */
  width: number;
  height: number;
  /** Points per art pixel. Whole numbers keep every pixel the same size. */
  unit: number;
  style?: StyleProp<ViewStyle>;
};
