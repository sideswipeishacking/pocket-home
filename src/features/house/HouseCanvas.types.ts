import type { SharedValue } from 'react-native-reanimated';

import type { HouseLayout } from './layout';
import type { HouseScene, SkyScene } from './scene';

export type HouseCanvasProps = {
  layout: HouseLayout;
  sky: SkyScene;
  house: HouseScene;
  /** Scene clock in seconds (see clock.ts). */
  time: SharedValue<number>;
};
