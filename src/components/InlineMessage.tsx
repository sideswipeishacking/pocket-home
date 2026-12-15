import { StyleSheet, View } from 'react-native';

import { colors, radius, space, tone as toneColors, type Tone } from '@/theme';

import { AppText } from './AppText';
import { PixelIcon } from './PixelIcon';
import type { PixelIconName } from './pixelIcons';

type MessageTone = Extract<Tone, 'success' | 'info' | 'warning' | 'danger'>;

const toneIcon: Record<MessageTone, PixelIconName> = {
  success: 'check',
  info: 'info',
  warning: 'warning',
  danger: 'warning',
};

/** Spoken prefix so state is never carried by colour alone. */
const toneLabel: Record<MessageTone, string> = {
  success: 'Done',
  info: 'Note',
  warning: 'Warning',
  danger: 'Error',
};

type Props = {
  tone: MessageTone;
  message: string;
  title?: string;
  /** Announce immediately to screen readers (use for errors after an action). */
  assertive?: boolean;
  testID?: string;
};

export function InlineMessage({ tone, message, title, assertive = false, testID }: Props) {
  const color = toneColors[tone];
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole={assertive ? 'alert' : 'text'}
      accessibilityLiveRegion={assertive ? 'assertive' : 'polite'}
      accessibilityLabel={`${toneLabel[tone]}: ${title ? `${title}. ` : ''}${message}`}
      style={[styles.box, { borderColor: color }]}>
      <PixelIcon name={toneIcon[tone]} size={18} color={color} />
      <View style={styles.text}>
        {title ? (
          <AppText variant="bodyStrong" style={{ color }}>
            {title}
          </AppText>
        ) : null}
        <AppText variant="body">{message}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.chip,
    borderWidth: 2,
    backgroundColor: colors.bg.sunken,
  },
  text: { flex: 1, gap: space.xs },
});
