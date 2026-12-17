import type { Product } from '@/db/schema';

import { quickAmounts } from './ui/UsePanel';

const peanut = { pack_size: '350 g', serving_size: 20 } as unknown as Product;
const keys = (item: { unopened: number; open_fraction: number } | null) =>
  quickAmounts(peanut, item).map((q) => q.key);

describe('quick amounts', () => {
  it('offers every amount while a whole pack is left', () => {
    expect(keys({ unopened: 1, open_fraction: 0.4 })).toEqual([
      'rest',
      'serving',
      'quarter',
      'half',
      'whole',
    ]);
  });

  it('leaves out amounts bigger than what is left', () => {
    expect(keys({ unopened: 0, open_fraction: 0.4 })).toEqual(['rest', 'serving', 'quarter']);
  });

  it('offers everything when the stock reads zero, which may just be unrecorded', () => {
    expect(keys({ unopened: 0, open_fraction: 0 })).toEqual([
      'serving',
      'quarter',
      'half',
      'whole',
    ]);
  });
});
