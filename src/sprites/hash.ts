/** FNV-1a, 32 bit, over the UTF-8 bytes of the input. Returns an unsigned 32-bit integer. */
export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  const bytes = utf8(input);
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i] ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** mulberry32: small, fast, deterministic PRNG. Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [min, max] (inclusive) from a PRNG. */
export function nextInt(random: () => number, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

/**
 * The key a product's sprite is derived from: lower-case name and brand with collapsed spaces,
 * so "Rice " and "rice" look the same but "Rice | Happy Harvest" differs from plain "Rice".
 */
export function normaliseProductKey(name: string, brand?: string | null): string {
  const clean = (value: string) => value.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
  return brand && brand.trim() ? `${clean(name)}|${clean(brand)}` : clean(name);
}

export function spriteSeedFor(name: string, brand?: string | null): number {
  return fnv1a32(normaliseProductKey(name, brand));
}

function utf8(input: string): number[] {
  const out: number[] = [];
  for (const char of input) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000)
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else
      out.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
  }
  return out;
}
