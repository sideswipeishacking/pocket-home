/**
 * Short sound effects (assets/sounds, made by scripts/generate-sfx.mjs).
 *
 * expo-audio is optional: builds that don't contain its native module (and web) stay silent,
 * and every call here is a no-op. Nothing is imported from the package at build time, so the
 * app bundles whether or not it is installed. The user can turn sounds off in Appearance
 * (meta key 'sfx_enabled', on by default).
 */
import { requireOptionalNativeModule } from 'expo-modules-core';

import { readMeta, writeMeta } from '@/db/sync';

export type SoundName = 'tick' | 'combo' | 'xp' | 'levelUp' | 'allDone' | 'undo';

/** The little of expo-audio used here (the package's own types aren't available). */
type Player = {
  play(): void;
  seekTo(seconds: number): Promise<void> | void;
  volume: number;
  remove?: () => void;
};
type ExpoAudio = {
  createAudioPlayer(source: number): Player;
  setAudioModeAsync?: (mode: {
    playsInSilentMode?: boolean;
    interruptionMode?: 'mixWithOthers' | 'duckOthers' | 'doNotMix';
  }) => Promise<void>;
};

const VOLUME: Record<SoundName, number> = {
  tick: 0.55,
  combo: 0.55,
  xp: 0.5,
  levelUp: 0.7,
  allDone: 0.7,
  undo: 0.4,
};

const META_KEY = 'sfx_enabled';

let audio: ExpoAudio | null | undefined;
const players = new Map<SoundName, Player>();
let enabled: boolean | null = null;

function source(name: SoundName): number {
  // Literal requires so the bundler includes each file.
  switch (name) {
    case 'tick':
      return require('../../../assets/sounds/tick.wav');
    case 'combo':
      return require('../../../assets/sounds/combo.wav');
    case 'xp':
      return require('../../../assets/sounds/xp.wav');
    case 'levelUp':
      return require('../../../assets/sounds/level-up.wav');
    case 'allDone':
      return require('../../../assets/sounds/all-done.wav');
    case 'undo':
      return require('../../../assets/sounds/undo.wav');
  }
}

function loadAudio(): ExpoAudio | null {
  if (audio !== undefined) return audio;
  audio = null;
  try {
    if (!requireOptionalNativeModule('ExpoAudio')) return null;
    // Optional dependency: Metro allows a require that fails inside try/catch.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    audio = require('expo-audio') as ExpoAudio;
    // Mix with the user's music and respect the iOS silent switch: these are UI sounds.
    void audio
      .setAudioModeAsync?.({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' })
      .catch(() => undefined);
  } catch {
    audio = null;
  }
  return audio;
}

/** True when this build can play sounds at all. */
export function sfxAvailable(): boolean {
  return loadAudio() !== null;
}

export function isSfxEnabled(): boolean {
  if (enabled === null) {
    try {
      enabled = readMeta(META_KEY) !== '0';
    } catch {
      enabled = true;
    }
  }
  return enabled;
}

export function setSfxEnabled(on: boolean): void {
  enabled = on;
  try {
    writeMeta(META_KEY, on ? '1' : '0');
  } catch {
    // No database (signed out): the choice still holds for this session.
  }
}

/** Reads the stored choice again (e.g. after the local data was reset). */
export function resetSfxCache(): void {
  enabled = null;
}

export function playSfx(name: SoundName): void {
  if (!isSfxEnabled()) return;
  const mod = loadAudio();
  if (!mod) return;
  try {
    let player = players.get(name);
    if (!player) {
      player = mod.createAudioPlayer(source(name));
      player.volume = VOLUME[name];
      players.set(name, player);
    }
    // Rewind and play straight away (as in the expo-audio docs): waiting for the seek adds lag.
    void Promise.resolve(player.seekTo(0)).catch(() => undefined);
    player.play();
  } catch {
    // A sound must never break the action it decorates.
  }
}

/** Releases the players (e.g. on sign-out). They are created again on the next sound. */
export function releaseSfx(): void {
  for (const p of players.values()) {
    try {
      p.remove?.();
    } catch {
      // ignore
    }
  }
  players.clear();
}
