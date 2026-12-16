import { Platform } from 'react-native';

/**
 * Design tokens: the single source of truth for colour, spacing and shape.
 * Values come from the media manifest (docs/media-manifest.docx, section 2).
 * Components must read colours from here, never hard-code them.
 */

export const colors = {
  bg: {
    base: '#0E1430',
    raised: '#161E42',
    sunken: '#0A1026',
  },
  border: {
    /** Decorative hairlines and card outlines (not used to identify controls). */
    subtle: '#26305C',
    /**
     * Outline of interactive controls such as text fields. Added on top of the
     * manifest because border.subtle is only ~1.3:1 against surfaces and WCAG
     * 1.4.11 asks 3:1 for the boundary of a control. Verified in tokens.test.ts.
     */
    control: '#6672A8',
  },
  text: {
    primary: '#FFF3E2',
    secondary: '#A9B2D6',
    /** Text placed on a filled accent (buttons, badges). */
    onAccent: '#0E1430',
  },
  accent: {
    mint: '#6FE3C4',
    cyan: '#57C8F2',
    lilac: '#B79CFF',
    peach: '#FFB27A',
    danger: '#FF7A8A',
  },
  category: {
    food: '#6FE3C4',
    cleaning: '#57C8F2',
    household: '#B79CFF',
    frozen: '#8FD3FF',
  },
  /** Navy used for sprite outlines and the 1px pixel shadow. */
  outline: '#0E1430',
} as const;

/** Semantic roles. Every role is also paired with an icon and a label in UI. */
export const tone = {
  success: colors.accent.mint,
  info: colors.accent.cyan,
  planning: colors.accent.lilac,
  warning: colors.accent.peach,
  danger: colors.accent.danger,
} as const;

export type Tone = keyof typeof tone;

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
} as const;

export const radius = {
  chip: 8,
  card: 12,
  sheet: 16,
} as const;

/** Minimum touch target: 44 pt on iOS (Apple HIG), 48 dp on Android (Material, TalkBack). */
export const touchTarget = Platform.OS === 'android' ? 48 : 44;

/** Width at which layouts switch from phone to tablet arrangements. */
export const breakpoints = {
  tablet: 768,
  wide: 1100,
} as const;

/** Readable line length for forms and text columns on large screens. */
export const maxContentWidth = 560;
