import { Image, StyleSheet, View } from 'react-native';

import { space } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';

/** Mascots sliced from assets/illustrations/empty-states.png by scripts/derive_assets.py. */
const illustrations = {
  idle: require('../../assets/illustrations/empty-states/idle.png'),
  'empty-list': require('../../assets/illustrations/empty-states/empty-list.png'),
  'empty-inventory': require('../../assets/illustrations/empty-states/empty-inventory.png'),
  'nothing-due': require('../../assets/illustrations/empty-states/nothing-due.png'),
  'no-results': require('../../assets/illustrations/empty-states/no-results.png'),
} as const;

export type EmptyIllustration = keyof typeof illustrations;

type Props = {
  illustration: EmptyIllustration;
  title: string;
  body: string;
  action?: { label: string; onPress: () => void };
  testID?: string;
};

export function EmptyState({ illustration, title, body, action, testID }: Props) {
  return (
    <View style={styles.wrap} testID={testID}>
      <Image
        source={illustrations[illustration]}
        style={styles.art}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
        accessible={false}
      />
      <AppText variant="heading" center>
        {title}
      </AppText>
      <AppText variant="body" tone="secondary" center style={styles.body}>
        {body}
      </AppText>
      {action ? <Button label={action.label} onPress={action.onPress} fullWidth={false} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: space.md, paddingVertical: space.xxl },
  art: { width: 144, height: 144 },
  body: { maxWidth: 360 },
});
