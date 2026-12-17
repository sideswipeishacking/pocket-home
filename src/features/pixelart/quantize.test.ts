import {
  boxDownscale,
  coverCrop,
  DETAIL_STEPS,
  enhance,
  mapToPalette,
  medianCut,
  pixelate,
} from './quantize';

/** RGBA image from a function of (x, y). */
function image(w: number, h: number, colour: (x: number, y: number) => [number, number, number]) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [r, g, b] = colour(x, y);
      data.set([r, g, b, 255], (y * w + x) * 4);
    }
  }
  return data;
}

describe('coverCrop', () => {
  it('cuts the sides of a wide photo and the top and bottom of a tall one', () => {
    expect(coverCrop(400, 100, 1.5)).toEqual({ x: 125, y: 0, w: 150, h: 100 });
    expect(coverCrop(300, 400, 1.5)).toEqual({ x: 0, y: 100, w: 300, h: 200 });
    expect(coverCrop(300, 200, 1.5)).toEqual({ x: 0, y: 0, w: 300, h: 200 });
  });
});

describe('boxDownscale', () => {
  it('averages every source pixel of a cell', () => {
    const src = image(4, 2, (x) => (x % 2 === 0 ? [0, 0, 0] : [200, 100, 50]));
    expect(Array.from(boxDownscale(src, 4, 2, 2, 1))).toEqual([100, 50, 25, 100, 50, 25]);
  });

  it('treats transparent pixels as white', () => {
    const src = new Uint8Array([0, 0, 0, 0]);
    expect(Array.from(boxDownscale(src, 1, 1, 1, 1))).toEqual([255, 255, 255]);
  });

  it('handles ratios that are not whole numbers', () => {
    const src = image(5, 5, () => [10, 20, 30]);
    const out = boxDownscale(src, 5, 5, 3, 2);
    expect(out).toHaveLength(3 * 2 * 3);
    expect(Array.from(out.slice(0, 3))).toEqual([10, 20, 30]);
  });
});

describe('enhance', () => {
  it('leaves greys grey and pushes colours away from grey', () => {
    expect(Array.from(enhance(new Uint8Array([128, 128, 128])))).toEqual([128, 128, 128]);
    const [r, g, b] = Array.from(enhance(new Uint8Array([200, 100, 100])));
    expect(r! - g!).toBeGreaterThan(100);
    expect(g).toBe(b);
  });
});

describe('medianCut', () => {
  it('finds the distinct colours of a simple picture', () => {
    const rgb = new Uint8Array([
      255, 0, 0, 255, 0, 0, 0, 0, 255, 0, 0, 255, 10, 10, 10, 10, 10, 10,
    ]);
    const palette = medianCut(rgb, 3);
    expect(palette).toHaveLength(3);
    expect(palette[0]).toEqual([10, 10, 10]); // darkest first
    expect(palette).toContainEqual([255, 0, 0]);
    expect(palette).toContainEqual([0, 0, 255]);
  });

  it('never returns more colours than asked, or than the picture has', () => {
    const gradient = new Uint8Array(256 * 3).map((_, i) => Math.floor(i / 3));
    expect(medianCut(gradient, 8)).toHaveLength(8);
    expect(medianCut(new Uint8Array([5, 5, 5, 5, 5, 5]), 8)).toEqual([[5, 5, 5]]);
    expect(medianCut(new Uint8Array(0), 8)).toEqual([]);
  });
});

describe('mapToPalette', () => {
  it('picks the nearest colour', () => {
    const rgb = new Uint8Array([250, 10, 10, 5, 5, 240, 120, 120, 120]);
    const palette = [
      [255, 0, 0],
      [0, 0, 255],
      [128, 128, 128],
    ];
    expect(Array.from(mapToPalette(rgb, palette))).toEqual([0, 1, 2]);
  });
});

describe('pixelate', () => {
  it('makes a grid of the requested size with at most the requested colours', () => {
    const src = image(192, 128, (x, y) => [x, y * 2, (x + y) % 256]);
    for (const step of DETAIL_STEPS) {
      const out = pixelate(src, 192, 128, step.w, step.h, 6);
      expect(out.w).toBe(step.w);
      expect(out.h).toBe(step.h);
      expect(out.indices).toHaveLength(step.w * step.h);
      expect(out.palette.length).toBeLessThanOrEqual(6);
      expect(Math.max(...out.indices)).toBeLessThan(out.palette.length);
      for (const colour of out.palette) expect(colour).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it('keeps a two-colour photo as two clean areas', () => {
    const src = image(30, 20, (x) => (x < 15 ? [0, 120, 0] : [250, 250, 250]));
    const out = pixelate(src, 30, 20, 6, 4, 4, { vivid: false });
    expect(out.palette).toEqual(['#007800', '#FAFAFA']);
    expect(Array.from(out.indices.slice(0, 6))).toEqual([0, 0, 0, 1, 1, 1]);
  });

  it('crops a tall photo to the middle', () => {
    // Top third red, middle green, bottom blue: the 3:2 crop of 30×45 keeps rows 12..31, which
    // are mostly green with a little red at the top and a little blue at the bottom.
    const src = image(30, 45, (_, y) =>
      y < 15 ? [255, 0, 0] : y < 30 ? [0, 255, 0] : [0, 0, 255],
    );
    const out = pixelate(src, 30, 45, 3, 2, 4, { vivid: false });
    const top = out.palette[out.indices[0]!]!;
    const bottom = out.palette[out.indices[3]!]!;
    expect(top).toBe('#4DB300');
    expect(bottom).toBe('#00CC33');
  });
});
