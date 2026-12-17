/**
 * An invented supermarket receipt as the phone's text reader returns it: item names on the left,
 * prices right-aligned (sometimes with the tax letter as a separate box), rows slightly uneven,
 * the photo a little askew and the lines out of order.
 */
import { ocr, shuffle, table, tilt } from './build';

export const receiptRows: string[][] = [
  ['MARKT AM ECK', '', ''],
  ['Musterstraße 1, 1010 Wien', '', ''],
  ['', 'EUR', ''],
  ['Teebutter 250g', '2,79', 'A'],
  ['Joghurt Natur 0,59 x 2', '1,18', 'A'],
  ['Bananen', '', ''],
  ['1,234 kg x 1,99 EUR/kg', '2,46', 'A'],
  ['Aktion Gouda', '1,99', 'A'],
  ['Rabatt', '0,50-', ''],
  ['Mineralwasser 6 x 1,5 l', '3,54', 'B'],
  ['Pfand 6 x 0,25', '1,50', 'B'],
  ['SUMME EUR', '12,96', ''],
  ['Bankomat', '12,96', ''],
  ['Datum: 02.05.2027 18:11', '', ''],
];

export const receiptPhoto = shuffle(
  tilt(
    ocr(table(receiptRows, { x: [0.06, 0.7, 0.86], y: 0.05, h: 0.018, gap: 0.6, jitter: 0.18 }), {
      width: 800,
      height: 1600,
    }),
    -3,
  ),
  11,
);
