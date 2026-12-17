import { useEffect } from 'react';
import { useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

/**
 * Scene time in seconds, advanced on the UI thread every frame while `running`. Paused (frozen,
 * not reset) when the screen is hidden or the person prefers reduced motion.
 */
export function useSceneClock(running: boolean): SharedValue<number> {
  const time = useSharedValue(0);
  const frame = useFrameCallback((info) => {
    'worklet';
    const dt = info.timeSincePreviousFrame ?? 16;
    time.set(time.get() + Math.min(dt, 100) / 1000);
  }, false);
  useEffect(() => {
    frame.setActive(running);
    return () => frame.setActive(false);
  }, [frame, running]);
  return time;
}
