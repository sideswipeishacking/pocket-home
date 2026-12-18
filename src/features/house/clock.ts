import { useEffect } from 'react';
import { useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

/**
 * Pixel art moves in steps, so the scene only needs a new frame about 15 times a second. Every
 * change of the clock redraws the whole house; at the display rate (up to 120 Hz on ProMotion
 * phones) that kept the GPU busy for no visible gain.
 */
const STEP_S = 1 / 15;

/**
 * Scene time in seconds, advanced on the UI thread while `running`, in steps of about 1/15 s.
 * Paused (frozen, not reset) when the screen is hidden or the person prefers reduced motion.
 */
export function useSceneClock(running: boolean): SharedValue<number> {
  const time = useSharedValue(0);
  const pending = useSharedValue(0);
  const frame = useFrameCallback((info) => {
    'worklet';
    const dt = Math.min(info.timeSincePreviousFrame ?? 16, 100) / 1000;
    const total = pending.get() + dt;
    if (total < STEP_S) {
      pending.set(total);
      return;
    }
    pending.set(0);
    time.set(time.get() + total);
  }, false);
  useEffect(() => {
    frame.setActive(running);
    return () => frame.setActive(false);
  }, [frame, running]);
  return time;
}
