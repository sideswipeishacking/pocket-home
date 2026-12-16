import { StyleSheet, View } from 'react-native';

import type { StockState } from '@/db/schema';
import { stockStateLabel } from '@/features/inventory/stock-state';
import { colors, radius, space } from '@/theme';

import { AppText } from './AppText';
import { PixelIcon } from './PixelIcon';
import type { PixelIconName } from './pixelIcons';

const look: Record<StockState, { colour: string; icon: PixelIconName }> = {
  in_stock: { colour: colors.accent.mint, icon: 'check' },
  low: { colour: colors.accent.peach, icon: 'warning' },
  out: { colour: colors.accent.danger, icon: 'close' },
  unknown: { colour: colors.text.secondary, icon: 'info' },
};

/** Stock state as icon + word + colour, never colour alone. */
export function StateBadge({ state, compact = false }: { state: StockState; compact?: boolean }) {
  const { colour, icon } = look[state];
  return (
    <View
      style={[styles.badge, { borderColor: colour }, compact ? styles.compact : null]}
      accessible
      accessibilityLabel={stockStateLabel[state]}>
      <PixelIcon name={icon} size={compact ? 12 : 14} color={colour} />
      <AppText variant="caption" style={{ color: colour }}>
        {stockStateLabel[state]}
      </AppText>
    </View>
  );
}

/** A small filled tag, e.g. "Estimate", "Needs review". */
export function Tag({
  label,
  tone = 'info',
}: {
  label: string;
  tone?: 'info' | 'warning' | 'danger' | 'success' | 'planning';
}) {
  const colour = {
    info: colors.accent.cyan,
    warning: colors.accent.peach,
    danger: colors.accent.danger,
    success: colors.accent.mint,
    planning: colors.accent.lilac,
  }[tone];
  return (
    <View style={[styles.tag, { backgroundColor: colour }]}>
      <AppText variant="caption" tone="onAccent" style={styles.tagText}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    borderWidth: 1.5,
    borderRadius: radius.chip,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  compact: { paddingHorizontal: space.xs, paddingVertical: 0 },
  tag: {
    borderRadius: 6,
    paddingHorizontal: space.sm,
    paddingVertical: 1,
    alignSelf: 'flex-start',
  },
  tagText: { fontWeight: '700' },
});
