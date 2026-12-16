import { useReducedMotion } from 'react-native-reanimated';

import { useDbQuery } from '@/db/useDbQuery';
import { readSettings } from '@/features/household/context';
import { currentUserId } from '@/lib/user';

/** The system setting, unless the user chose "always" or "never" in Appearance. */
export function useReduceMotion(): boolean {
  const system = useReducedMotion();
  const setting = useDbQuery(
    () => readSettings(currentUserId()).reduce_motion,
    ['household_settings'],
    [],
  );
  if (setting === 'always') return true;
  if (setting === 'never') return false;
  return system;
}
