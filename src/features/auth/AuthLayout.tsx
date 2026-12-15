import type { ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { AppText, Screen } from '@/components';
import { useLayout } from '@/lib/useLayout';
import { colors, space } from '@/theme';

const banner = require('../../../assets/brand/wordmark-banner.png');
const splashArt = require('../../../assets/brand/splash.png');

type Props = {
  title: string;
  subtitle: string;
  children: ReactNode;
};

/**
 * Phones: the wordmark banner above the form. Tablets: the full splash artwork in its own column
 * beside the form, so the large screen isn't a stretched phone layout.
 */
export function AuthLayout({ title, subtitle, children }: Props) {
  const { isTabletLayout, isLandscape } = useLayout();
  const sideBySide = isTabletLayout && isLandscape;

  const form = (
    <View style={styles.form}>
      <View style={styles.heading}>
        <AppText variant="display">{title}</AppText>
        <AppText variant="body" tone="secondary">
          {subtitle}
        </AppText>
      </View>
      {children}
    </View>
  );

  if (sideBySide) {
    return (
      <View style={styles.row}>
        <View style={styles.artColumn}>
          <Image
            source={splashArt}
            style={styles.fill}
            resizeMode="contain"
            accessibilityLabel="Pocket Home: your house, in your pocket"
          />
        </View>
        <View style={styles.formColumn}>
          <Screen narrow center edges={['top', 'right', 'bottom']}>
            {form}
          </Screen>
        </View>
      </View>
    );
  }

  return (
    <Screen narrow center={isTabletLayout} edges={['top', 'left', 'right', 'bottom']}>
      {/* A fixed-ratio frame: an Image loaded with require() otherwise takes the file's own
          height (1152 px) and ignores aspectRatio. */}
      <View style={[styles.bannerFrame, isTabletLayout ? styles.bannerFrameTablet : null]}>
        <Image
          source={banner}
          style={styles.fill}
          resizeMode="contain"
          accessibilityLabel="Pocket Home: your house, in your pocket"
        />
      </View>
      {form}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', backgroundColor: colors.bg.base },
  artColumn: {
    flex: 1,
    backgroundColor: colors.bg.base,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formColumn: { flex: 1, borderLeftWidth: 2, borderLeftColor: colors.border.subtle },
  bannerFrame: { width: '100%', aspectRatio: 16 / 9, borderRadius: 12, overflow: 'hidden' },
  bannerFrameTablet: { width: 480, alignSelf: 'center' },
  fill: { width: '100%', height: '100%' },
  form: { gap: space.xl },
  heading: { gap: space.sm },
});
