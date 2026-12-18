import type { TextStyle } from 'react-native';

/**
 * Type scale from the media manifest: display 28/32 (pixel face), title 22/28,
 * heading 17/22, body 15/21, caption 12/16, numeric 15/18 tabular.
 *
 * The pixel face (Silkscreen, SIL OFL, see assets/fonts/OFL.txt) is used for
 * display and title text only. Everything people read in sentences uses the
 * platform sans-serif, which also follows the system text size.
 */
export const fontFamily = {
  pixel: 'Silkscreen-Regular',
  pixelBold: 'Silkscreen-Bold',
} as const;

export const fontAssets = {
  [fontFamily.pixel]: require('../../assets/fonts/Silkscreen-Regular.ttf'),
  [fontFamily.pixelBold]: require('../../assets/fonts/Silkscreen-Bold.ttf'),
} as const;

export type TextVariant =
  'display' | 'amount' | 'title' | 'heading' | 'body' | 'bodyStrong' | 'caption' | 'numeric';

export const textVariants: Record<TextVariant, TextStyle> = {
  display: { fontFamily: fontFamily.pixelBold, fontSize: 28, lineHeight: 32 },
  /** Big money and counts: the pixel face's digits (and its tiny commas) are hard to read. */
  amount: {
    fontSize: 40,
    lineHeight: 46,
    fontWeight: '800',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  title: { fontFamily: fontFamily.pixel, fontSize: 22, lineHeight: 28 },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 21 },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  caption: { fontSize: 12, lineHeight: 16 },
  numeric: { fontSize: 15, lineHeight: 18, fontVariant: ['tabular-nums'] },
};

/**
 * Pixel glyphs get unreadable and break layouts when scaled far past their
 * grid, so display/title stop growing at 1.6x; sentences scale without a cap.
 */
export const maxFontScale: Partial<Record<TextVariant, number>> = {
  display: 1.6,
  amount: 1.4,
  title: 1.6,
};
