import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** The current time, refreshed every `ms` and when the app comes back to the foreground. */
export function useNow(ms = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), ms);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setNow(new Date());
    });
    return () => {
      clearInterval(tick);
      sub.remove();
    };
  }, [ms]);
  return now;
}
