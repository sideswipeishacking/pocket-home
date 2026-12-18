import { rgbaOf } from './particles';

const round = (c: Float32Array) => Array.from(c, (v) => Math.round(v * 255));

describe('rgbaOf', () => {
  it('reads six- and eight-digit colours', () => {
    expect(round(rgbaOf('#0E1430'))).toEqual([14, 20, 48, 255]);
    expect(round(rgbaOf('#6FE3C480'))).toEqual([111, 227, 196, 128]);
  });

  it('reads short colours', () => {
    expect(round(rgbaOf('#f80'))).toEqual([255, 136, 0, 255]);
    expect(round(rgbaOf('#f808'))).toEqual([255, 136, 0, 136]);
  });

  it('falls back to white for anything it cannot read', () => {
    for (const bad of ['', 'red', '#12', '#ZZZZZZ', 'rgb(1,2,3)']) {
      expect(round(rgbaOf(bad))).toEqual([255, 255, 255, 255]);
    }
  });
});
