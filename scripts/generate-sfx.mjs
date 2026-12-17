/**
 * Generates Pocket Home's UI sounds: original chiptune-style synthesis, written as 16-bit mono
 * PCM WAV files into assets/sounds. Deterministic (seeded noise), no dependencies.
 *
 *   node scripts/generate-sfx.mjs
 *
 * Each file must stay under 40 KB; the script fails if one doesn't.
 */
import { Buffer } from 'node:buffer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sounds');
const MAX_BYTES = 40 * 1024;

// Small seeded PRNG so the noise (and so the files) are the same on every run.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const note = (name) => {
  const names = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
  const m = /^([A-G])(#?)(\d)$/.exec(name);
  if (!m) throw new Error(`bad note ${name}`);
  const semis = names[m[1]] + (m[2] ? 1 : 0) + (Number(m[3]) - 4) * 12;
  return 440 * 2 ** (semis / 12);
};

/** Band-limited-ish oscillators: a soft square (few odd harmonics) and a triangle. */
const osc = {
  square: (phase, duty = 0.5) => {
    // Pulse from two saws, softened with a little smoothing at the edges.
    const p = phase % 1;
    const edge = 0.02;
    if (p < edge) return p / edge;
    if (p < duty - edge) return 1;
    if (p < duty + edge) return 1 - (2 * (p - duty + edge)) / (2 * edge);
    if (p < 1 - edge) return -1;
    return -1 + (p - (1 - edge)) / edge;
  },
  triangle: (phase) => {
    const p = phase % 1;
    return p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
  },
};

/**
 * Renders a list of tones into a float buffer. Each tone: start/duration in seconds, a frequency
 * (or a [from, to] glide), wave, gain, attack/decay shape and optional vibrato.
 */
function render(sampleRate, length, tones, { noise = [], lowpass = 0.35 } = {}) {
  const n = Math.round(sampleRate * length);
  const out = new Float32Array(n);
  for (const t of tones) {
    const start = Math.round(t.at * sampleRate);
    const len = Math.round(t.dur * sampleRate);
    const [f0, f1] = Array.isArray(t.freq) ? t.freq : [t.freq, t.freq];
    let phase = 0;
    for (let i = 0; i < len && start + i < n; i += 1) {
      const time = i / sampleRate;
      const k = i / len;
      const glide = f0 * (f1 / f0) ** k;
      const vib = t.vibrato ? 1 + t.vibrato * Math.sin(2 * Math.PI * 6 * time) : 1;
      phase += (glide * vib) / sampleRate;
      const attack = Math.min(1, time / (t.attack ?? 0.004));
      const decay = t.sustain
        ? k < 0.7
          ? 1
          : 1 - (k - 0.7) / 0.3
        : Math.exp(-(t.decay ?? 6) * k) * (1 - k ** 8);
      const wave = t.wave === 'triangle' ? osc.triangle(phase) : osc.square(phase, t.duty ?? 0.5);
      out[start + i] += wave * attack * decay * (t.gain ?? 0.3);
    }
  }
  for (const z of noise) {
    const rand = rng(z.seed ?? 7);
    const start = Math.round(z.at * sampleRate);
    const len = Math.round(z.dur * sampleRate);
    for (let i = 0; i < len && start + i < n; i += 1) {
      const k = i / len;
      out[start + i] += (rand() * 2 - 1) * (z.gain ?? 0.1) * (1 - k) ** 3;
    }
  }
  // One-pole low-pass takes the fizz off the square edges.
  let y = 0;
  for (let i = 0; i < n; i += 1) {
    y += lowpass * (out[i] - y);
    out[i] = y;
  }
  // Fade the first 2 ms and the last 6 ms so nothing clicks.
  const head = Math.round(sampleRate * 0.002);
  for (let i = 0; i < head && i < n; i += 1) out[i] *= i / head;
  const tail = Math.round(sampleRate * 0.006);
  for (let i = 0; i < tail && i < n; i += 1) out[n - 1 - i] *= i / tail;
  return out;
}

function toWav(samples, sampleRate, peak = 0.6) {
  let max = 0;
  for (const s of samples) max = Math.max(max, Math.abs(s));
  const scale = max > 0 ? peak / max : 1;
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => {
    const v = Math.max(-1, Math.min(1, s * scale));
    data.writeInt16LE(Math.round(v * 32767), i * 2);
  });
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // byte rate
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const SR = 22050;
const SR_LONG = 16000;

const sounds = {
  // A bright, short blip that glides up: the check box.
  tick: {
    rate: SR,
    peak: 0.5,
    samples: render(
      SR,
      0.11,
      [
        { at: 0, dur: 0.1, freq: [990, 1480], duty: 0.25, gain: 0.32, decay: 5 },
        { at: 0, dur: 0.1, freq: [495, 740], wave: 'triangle', gain: 0.2, decay: 5 },
      ],
      { noise: [{ at: 0, dur: 0.012, gain: 0.25, seed: 3 }] },
    ),
  },
  // Two quick rising notes: ticks in a row.
  combo: {
    rate: SR,
    peak: 0.5,
    samples: render(SR, 0.17, [
      { at: 0, dur: 0.07, freq: note('E6'), duty: 0.25, gain: 0.3, decay: 3 },
      { at: 0.06, dur: 0.11, freq: note('B6'), duty: 0.25, gain: 0.3, decay: 4 },
      { at: 0, dur: 0.17, freq: note('E5'), wave: 'triangle', gain: 0.15, decay: 4 },
    ]),
  },
  // Coin-like pickup: XP.
  xp: {
    rate: SR,
    peak: 0.5,
    samples: render(SR, 0.26, [
      { at: 0, dur: 0.06, freq: note('B5'), duty: 0.5, gain: 0.28, decay: 1 },
      { at: 0.055, dur: 0.2, freq: note('E6'), duty: 0.5, gain: 0.28, decay: 4 },
    ]),
  },
  // Rising arpeggio into a held, shimmering chord: level up.
  levelUp: {
    rate: SR_LONG,
    peak: 0.62,
    samples: render(
      SR_LONG,
      1.15,
      [
        ...['C5', 'E5', 'G5', 'C6', 'E6'].map((n, i) => ({
          at: i * 0.075,
          dur: 0.12,
          freq: note(n),
          duty: 0.25,
          gain: 0.26,
          decay: 3,
        })),
        ...['C6', 'E6', 'G6'].map((n) => ({
          at: 0.4,
          dur: 0.72,
          freq: note(n),
          duty: 0.5,
          gain: 0.14,
          vibrato: 0.006,
          decay: 2.2,
        })),
        { at: 0.4, dur: 0.72, freq: note('C4'), wave: 'triangle', gain: 0.3, decay: 2.5 },
      ],
      { lowpass: 0.3 },
    ),
  },
  // Short "ta-da": everything due today is done.
  allDone: {
    rate: SR_LONG,
    peak: 0.6,
    samples: render(
      SR_LONG,
      0.9,
      [
        { at: 0, dur: 0.09, freq: note('G5'), duty: 0.25, gain: 0.26, decay: 2 },
        { at: 0.09, dur: 0.09, freq: note('A5'), duty: 0.25, gain: 0.26, decay: 2 },
        { at: 0.18, dur: 0.09, freq: note('B5'), duty: 0.25, gain: 0.26, decay: 2 },
        { at: 0.3, dur: 0.55, freq: note('D6'), duty: 0.5, gain: 0.22, vibrato: 0.007, decay: 2.5 },
        { at: 0.3, dur: 0.55, freq: note('G6'), duty: 0.5, gain: 0.12, vibrato: 0.007, decay: 2.5 },
        { at: 0.3, dur: 0.55, freq: note('G4'), wave: 'triangle', gain: 0.3, decay: 2.5 },
      ],
      { lowpass: 0.3 },
    ),
  },
  // Soft falling triangle: un-ticking something.
  undo: {
    rate: SR,
    peak: 0.35,
    samples: render(
      SR,
      0.14,
      [{ at: 0, dur: 0.13, freq: [700, 420], wave: 'triangle', gain: 0.4, decay: 4 }],
      { lowpass: 0.25 },
    ),
  },
};

const files = {
  tick: 'tick.wav',
  combo: 'combo.wav',
  xp: 'xp.wav',
  levelUp: 'level-up.wav',
  allDone: 'all-done.wav',
  undo: 'undo.wav',
};

mkdirSync(OUT, { recursive: true });
for (const [name, sound] of Object.entries(sounds)) {
  const wav = toWav(sound.samples, sound.rate, sound.peak);
  if (wav.length > MAX_BYTES) {
    throw new Error(`${files[name]} is ${wav.length} bytes, over ${MAX_BYTES}`);
  }
  writeFileSync(join(OUT, files[name]), wav);
  console.warn(`${files[name]}: ${(wav.length / 1024).toFixed(1)} KB`);
}
