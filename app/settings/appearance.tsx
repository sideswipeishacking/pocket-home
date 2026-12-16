import { AppText, Card, Screen, SectionHeader, Segmented, ToggleRow } from '@/components';
import { useDbQuery } from '@/db/useDbQuery';
import { readSettings } from '@/features/household/context';
import { updateSettings } from '@/features/household/repo';
import { useReduceMotion } from '@/lib/motion';
import { currentUserId } from '@/lib/user';
import { colors } from '@/theme';

export default function AppearanceSettings() {
  const settings = useDbQuery(() => readSettings(currentUserId()), ['household_settings'], []);
  const reduced = useReduceMotion();
  return (
    <Screen narrow edges={['left', 'right', 'bottom']} testID="appearance-settings">
      <Card>
        <SectionHeader title="Motion" icon="star" iconColour={colors.accent.mint} />
        <Segmented
          label="Reduce motion"
          options={[
            { value: 'system', label: 'System' },
            { value: 'always', label: 'Reduce' },
            { value: 'never', label: 'Full' },
          ]}
          value={settings.reduce_motion}
          onChange={(reduce_motion) => updateSettings({ reduce_motion })}
        />
        <AppText
          variant="caption"
          tone="secondary">{`System follows your phone's reduce-motion setting. Now: ${reduced ? 'reduced. The search reveal shows the result straight away.' : 'full animations.'}`}</AppText>
      </Card>
      <Card>
        <ToggleRow
          label="Show XP"
          description="Optional: 10 XP for each task you complete, shown on Today."
          value={settings.xp_enabled}
          onChange={(xp_enabled) => updateSettings({ xp_enabled })}
        />
      </Card>
      <AppText variant="caption" tone="secondary">
        Text follows your system text size. Pixel headings stop growing at 1.6× so they stay
        readable.
      </AppText>
    </Screen>
  );
}
