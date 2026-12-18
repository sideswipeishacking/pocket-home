import { StyleSheet, View } from 'react-native';

import { AppText, Card, PixelIcon, Screen, SectionHeader, ToggleRow } from '@/components';
import type { PixelIconName } from '@/components/pixelIcons';
import {
  CORE,
  FEATURES,
  FEATURE_GROUPS,
  featureDef,
  type FeatureDef,
  type FeatureGroup,
  type FeatureId,
} from '@/features/modules/features';
import { KcalLimitControl, NutrientPicker } from '@/features/modules/ui/NutritionChoices';
import { setFeature, useFeatures } from '@/features/modules/useFeatures';
import { playSfx } from '@/features/rewards/sfx';
import { XP_RULES } from '@/features/rewards/xp';
import { colors, space } from '@/theme';

const GROUP_ICON: Record<FeatureGroup, { icon: PixelIconName; colour: string }> = {
  pages: { icon: 'list', colour: colors.accent.cyan },
  today: { icon: 'today', colour: colors.accent.mint },
  tasks: { icon: 'calendar', colour: colors.accent.lilac },
  home: { icon: 'home', colour: colors.accent.peach },
  scan: { icon: 'barcode', colour: colors.accent.cyan },
  food: { icon: 'food', colour: colors.accent.peach },
  money: { icon: 'money', colour: colors.accent.mint },
  feel: { icon: 'star', colour: colors.accent.lilac },
};

/** Drawn by its own control below the switches. */
const CUSTOM_ROWS = new Set<FeatureId>(['food.kcal_limit']);

export default function FeatureSettings() {
  const state = useFeatures();
  const all = FEATURES as readonly FeatureDef[];

  return (
    <Screen narrow edges={['left', 'right', 'bottom']} testID="feature-settings">
      <AppText tone="secondary">
        Turn off what you don’t use and it leaves every page, reminder and widget. Nothing you
        recorded is deleted: turn it back on and it’s all there.
      </AppText>

      <Card>
        <SectionHeader title="Always on" icon="lock" iconColour={colors.text.secondary} />
        {CORE.map((c) => (
          <View
            key={c.label}
            style={styles.core}
            accessible
            accessibilityLabel={`${c.label}, always on. ${c.description}`}>
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{c.label}</AppText>
              <AppText variant="caption" tone="secondary">
                {c.description}
              </AppText>
            </View>
            <PixelIcon name="lock" size={16} color={colors.text.secondary} />
          </View>
        ))}
      </Card>

      {FEATURE_GROUPS.map((group) => {
        const items = all.filter((f) => f.group === group.key);
        // A switch shows while what it belongs to is on; the rest wait for their parent.
        const shown = items.filter((f) => !f.parent || state.on[f.parent as FeatureId]);
        const waitingFor = items
          .filter((f) => f.parent && !state.on[f.parent as FeatureId])
          .map((f) => featureDef(f.parent as FeatureId))
          .filter((p) => p.group !== group.key);
        const { icon, colour } = GROUP_ICON[group.key];
        return (
          <Card key={group.key}>
            <SectionHeader title={group.title} icon={icon} iconColour={colour} />
            {group.hint ? (
              <AppText variant="caption" tone="secondary">
                {group.hint}
              </AppText>
            ) : null}
            {shown.map((f) =>
              CUSTOM_ROWS.has(f.id) ? null : (
                <View
                  key={f.id}
                  style={
                    f.parent && featureDef(f.parent as FeatureId).group === group.key
                      ? styles.child
                      : null
                  }>
                  <ToggleRow
                    label={f.label}
                    description={f.description}
                    value={state.own[f.id]}
                    onChange={(on) => {
                      setFeature(f.id, on);
                      if (f.id === 'sounds' && on) playSfx('tick');
                    }}
                    testID={`feature-${f.id}`}
                  />
                </View>
              ),
            )}
            {group.key === 'food' && state.on['food.nutrition'] ? (
              <View style={styles.child}>
                <KcalLimitControl state={state} />
                <NutrientPicker chosen={state.nutrients} />
              </View>
            ) : null}
            {group.key === 'feel' && state.on.xp ? (
              <AppText variant="caption" tone="secondary">
                {`XP comes only from what you record: a finished task ${XP_RULES.task}, a weekend prep step ${XP_RULES.checklistStep}, a meal ${XP_RULES.meal}, a food ${XP_RULES.food}, a confirmed receipt ${XP_RULES.receipt}, a new product ${XP_RULES.product}. Undo something and its XP goes too.`}
              </AppText>
            ) : null}
            {shown.length === 0 && waitingFor.length > 0 ? (
              <AppText variant="caption" tone="secondary">
                {`Turn on ${[...new Set(waitingFor.map((p) => p.label))].join(' and ')} under Pages to choose these.`}
              </AppText>
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  core: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 48,
  },
  child: {
    marginLeft: space.md,
    paddingLeft: space.md,
    borderLeftWidth: 2,
    borderLeftColor: colors.border.subtle,
    gap: space.md,
  },
});
