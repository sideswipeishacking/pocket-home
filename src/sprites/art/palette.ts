/**
 * The shared colour key for the product sprite library. Every sprite is a 16x16 grid of these
 * characters, so the whole set is drawn from one palette and reads as one family.
 *
 * Style rules (checked in library.test.ts where they can be):
 * - '.' is clear and the outermost ring of the grid always stays clear (1px margin).
 * - 'o' is the navy outline (theme token). The outer outline is added automatically around the
 *   silhouette, so a grid only draws 'o' where it wants an inner line or a thin detail.
 * - Light comes from the top left: each material uses a highlight, its base and one or two shades.
 * - '1' '2' '3' are a label (highlight, base, shade) whose colour may vary by brand (the seed).
 */
import { colors } from '@/theme/tokens';

export const OUTLINE = colors.outline;

/** Highlight, base and shade of one material. */
export type Ramp = readonly [hi: string, base: string, shade: string];

export const ART_PALETTE: Readonly<Record<string, string>> = {
  o: OUTLINE,
  // Paper, plastic and other whites (cool shade so they read against cream food).
  W: '#FFFFFF',
  w: '#ECE7DD',
  v: '#C2C1D1',
  V: '#8D90AB',
  // Tin, foil and steel.
  M: '#E3E9F3',
  m: '#ABB5C9',
  n: '#78829D',
  N: '#535D79',
  // Red.
  R: '#FF8F80',
  r: '#E64A40',
  q: '#AD2E3B',
  Q: '#76213B',
  // Orange.
  O: '#FFC77E',
  a: '#F58B31',
  z: '#C65E27',
  // Yellow and amber.
  Y: '#FFF4A6',
  y: '#FFD54A',
  u: '#E2A22C',
  U: '#A96B22',
  // Leaf green.
  G: '#B7EC78',
  g: '#63C24D',
  h: '#2F8B47',
  H: '#1F5D3F',
  // Blue.
  B: '#A9DFFF',
  b: '#4C97EB',
  c: '#2F63C0',
  C: '#223F87',
  // Water, ice and glass.
  I: '#E8F8FF',
  i: '#ABDEF6',
  j: '#70AFD8',
  // Purple.
  P: '#E3B8FF',
  p: '#A667DC',
  x: '#6F42A8',
  // Pink.
  K: '#FFCADA',
  k: '#F380A4',
  l: '#C4547D',
  // Bread crust, cardboard and wood.
  T: '#F9D18C',
  t: '#DD9746',
  e: '#A9662E',
  // Chocolate, coffee and dark wood.
  D: '#B88060',
  d: '#82503A',
  s: '#5A3526',
  // Cream, dough, pasta and grain.
  F: '#FFF8E1',
  f: '#F6DF9A',
  E: '#D9AE60',
};

/** Label colours a sprite can vary between by brand. The first one is used for unbranded items. */
export const LABEL_RAMPS = {
  blue: ['#A9DFFF', '#4C97EB', '#2F63C0'],
  red: ['#FF8F80', '#E64A40', '#AD2E3B'],
  green: ['#B7EC78', '#63C24D', '#2F8B47'],
  orange: ['#FFC77E', '#F58B31', '#C65E27'],
  purple: ['#E3B8FF', '#A667DC', '#6F42A8'],
  teal: ['#A6F2DE', '#35BFA0', '#21806F'],
  yellow: ['#FFF4A6', '#FFD54A', '#E2A22C'],
  pink: ['#FFCADA', '#F380A4', '#C4547D'],
  navy: ['#7C8CD6', '#3D4C9E', '#2A3470'],
} as const satisfies Record<string, Ramp>;

export type LabelName = keyof typeof LABEL_RAMPS;

export type SpriteArt = {
  /** Stable id, stored in products.sprite_template and part of the PNG cache key. */
  id: string;
  /** What it depicts, in English (tests, debugging, contact sheets). */
  label: string;
  /** 16 rows of 16 characters from ART_PALETTE (plus this sprite's own `colours`). */
  rows: readonly string[];
  /** Extra or replaced colours for this sprite only. */
  colours?: Readonly<Record<string, string>>;
  /** Label colours ('1' '2' '3') to choose from by seed, so brands of one item differ a little. */
  labels?: readonly LabelName[];
};
