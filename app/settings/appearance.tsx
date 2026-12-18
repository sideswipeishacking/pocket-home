import { AppText, Card, Screen, SectionHeader, Segmented, ToggleRow } from '@/components';
import { readMeta, writeMeta } from '@/db/sync';
import { useDbQuery } from '@/db/useDbQuery';
import { readSettings } from '@/features/household/context';
import { updateSettings } from '@/features/household/repo';
import { playSfx, setSfxEnabled, sfxAvailable } from '@/features/rewards/sfx';
import { XP_RULES } from '@/features/rewards/xp';
import { useReduceMotion } from '@/lib/motion';
import { currentUserId } from '@/lib/user';
import { colors } from '@/theme';

export default function AppearanceSettings() {
  const settings = useDbQuery(() => readSettings(currentUserId()), ['household_settings'], []);
  // The choice lives in the meta table; re-read it whenever that table changes.
  const sounds = useDbQuery(() => readMeta('sfx_enabled') !== '0', ['meta'], []);
  const openScanner = useDbQuery(() => readMeta('open_scanner') === '1', ['meta'], []);
  const reduced = useReduceMotion();
  const canPlay = sfxAvailable();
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
          tone="secondary">{`System follows your phone's reduce-motion setting. Now: ${reduced ? 'reduced. Celebrations fade instead of moving, with no particles.' : 'full animations.'}`}</AppText>
      </Card>
      <Card>
        <ToggleRow
          label="Sounds"
          description={
            canPlay
              ? 'Short chimes when you tick things off and level up.'
              : 'Short chimes when you tick things off. This version of the app has no sound yet, so it stays quiet.'
          }
          value={sounds}
          onChange={(on) => {
            setSfxEnabled(on);
            if (on) playSfx('tick');
          }}
          testID="appearance-sounds"
        />
      </Card>
      <Card>
        <ToggleRow
          label="Open on the scanner"
          description="Start straight in the barcode scanner (and again after 10 minutes away). Back takes you to Today."
          value={openScanner}
          onChange={(on) => writeMeta('open_scanner', on ? '1' : '0')}
          testID="appearance-open-scanner"
        />
      </Card>
      <Card>
        <ToggleRow
          label="Show XP"
          description="Earn XP for what you finish and level up to decorate your house. Shown on Today."
          value={settings.xp_enabled}
          onChange={(xp_enabled) => updateSettings({ xp_enabled })}
          testID="appearance-xp"
        />
        <AppText variant="caption" tone="secondary">
          {`XP comes only from what you record: a finished task ${XP_RULES.task}, a weekend prep step ${XP_RULES.checklistStep}, a meal ${XP_RULES.meal}, a food ${XP_RULES.food}, a confirmed receipt ${XP_RULES.receipt}, a new product ${XP_RULES.product}. Meals, food, receipts and products count up to a daily limit. Undo something and its XP goes too.`}
        </AppText>
      </Card>
      <AppText variant="caption" tone="secondary">
        Text follows your system text size. Pixel headings stop growing at 1.6× so they stay
        readable.
      </AppText>
    </Screen>
  );
}
