import { Easing } from 'react-native-reanimated';

/** Strong ease-out for anything entering or responding to a touch. */
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** For things moving across the screen. */
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

/** A short springy pop that overshoots a little (check boxes, badges). */
export const POP_SPRING = { duration: 320, dampingRatio: 0.45 } as const;
/** Settle without overshoot. */
export const SETTLE_SPRING = { duration: 280, dampingRatio: 1 } as const;

/** Absolute fill as a plain object (to spread into a StyleSheet entry). */
export const FILL = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;
