/**
 * The model runtime (llama.rn, llama.cpp with multimodal support) and the phone facts that decide
 * whether it can run. llama.rn is only loaded after its native module was found, so builds without
 * it (the phones' current builds) and web report "unsupported" instead of crashing.
 */
import { Platform, TurboModuleRegistry } from 'react-native';

export type LlamaCompletionResult = { text: string; content?: string };

/** The part of llama.rn's LlamaContext the app uses. */
export type LlamaContextLike = {
  initMultimodal(options: {
    path: string;
    use_gpu?: boolean;
    image_max_tokens?: number;
  }): Promise<boolean>;
  completion(params: Record<string, unknown>): Promise<LlamaCompletionResult>;
  stopCompletion?(): Promise<void>;
  release(): Promise<void>;
};

export type LlamaRuntime = {
  initLlama(params: Record<string, unknown>): Promise<LlamaContextLike>;
};

export type DeviceFacts = {
  totalMemory: number | null;
  /** The prebuilt llama.cpp libraries are 64-bit only. */
  is64Bit: boolean;
};

let runtimeOverride: LlamaRuntime | null | undefined;
let deviceOverride: DeviceFacts | undefined;

export function setLlamaRuntimeForTests(runtime: LlamaRuntime | null | undefined) {
  runtimeOverride = runtime;
}

export function setDeviceFactsForTests(facts: DeviceFacts | undefined) {
  deviceOverride = facts;
}

let cached: LlamaRuntime | null | undefined;

export function llamaRuntime(): LlamaRuntime | null {
  if (runtimeOverride !== undefined) return runtimeOverride;
  if (cached !== undefined) return cached;
  cached = null;
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return cached;
  try {
    // Checked first: requiring llama.rn is only safe when its native half is in this build.
    if (!TurboModuleRegistry.get('RNLlama')) return cached;
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- guarded optional native module
    const llama = require('llama.rn') as Partial<LlamaRuntime>;
    if (typeof llama.initLlama === 'function') cached = llama as LlamaRuntime;
  } catch {
    cached = null;
  }
  return cached;
}

export function deviceFacts(): DeviceFacts {
  if (deviceOverride) return deviceOverride;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded on first use only
    const Device = require('expo-device') as typeof import('expo-device');
    const archs = Device.supportedCpuArchitectures ?? [];
    const is64Bit = Platform.OS === 'ios' || archs.some((a) => a === 'arm64-v8a' || a === 'x86_64');
    return { totalMemory: Device.totalMemory ?? null, is64Bit };
  } catch {
    return { totalMemory: null, is64Bit: false };
  }
}

let held: LlamaContextLike | null = null;

/** Remember the loaded model so it can be freed from elsewhere (for example before deleting it). */
export function holdContext(context: LlamaContextLike | null) {
  held = context;
}

/** Free the loaded model's memory, if one is loaded. */
export async function releaseLocalModel(): Promise<void> {
  const context = held;
  held = null;
  if (context) await context.release().catch(() => undefined);
}
