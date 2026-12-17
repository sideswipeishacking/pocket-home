/**
 * Download state of the on-device model: absent, downloading (with progress), ready or error.
 * The model is downloaded on demand into the app's documents folder (never bundled), resumes
 * where it stopped, and is verified by size and SHA-256 before use.
 */
import { chooseModel, totalBytes, type LocalModelSpec } from './catalog';
import { DownloadAborted, downloadFile, type FetchFn } from './download';
import { deviceFacts, llamaRuntime, releaseLocalModel } from './runtime';
import { fileSystemStore, type ModelStore } from './store';

export type LocalModelState = {
  status: 'absent' | 'downloading' | 'ready' | 'error';
  /** 0..1 of the whole download (also set for a paused partial download while absent). */
  progress?: number;
  /** Bytes on disk (downloaded so far, or the full size when ready). */
  bytes?: number;
  /** Total bytes of the model files. */
  totalBytes?: number;
  /** The model this phone gets, for the settings screen ("Qwen3-VL 2B Instruct, 1.55 GB"). */
  model?: { id: string; title: string; licence: string };
  error?: string;
};

type Listener = (state: LocalModelState) => void;

let storeOverride: ModelStore | undefined;
let specOverride: LocalModelSpec | null | undefined;
let fetchOverride: FetchFn | undefined;
let defaultStore: ModelStore | undefined;
let active: { promise: Promise<void>; controller: AbortController; bytes: number } | null = null;
let lastError: string | null = null;
const listeners = new Set<Listener>();
const progressListeners = new Set<(p: number) => void>();

export function setModelStoreForTests(
  store: ModelStore | undefined,
  fetchFn?: FetchFn,
  spec?: LocalModelSpec | null,
) {
  storeOverride = store;
  fetchOverride = fetchFn;
  specOverride = spec;
  active = null;
  lastError = null;
}

function store(): ModelStore {
  if (storeOverride) return storeOverride;
  defaultStore ??= fileSystemStore();
  return defaultStore;
}

function networkFetch(): FetchFn {
  if (fetchOverride) return fetchOverride;
  // expo/fetch streams the body natively, so 1.5 GB never sits in JS memory at once.
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded on first use only
  const { fetch } = require('expo/fetch') as typeof import('expo/fetch');
  return (url, init) => fetch(url, { headers: init.headers, signal: init.signal }) as never;
}

/** The model for this phone, or null when it can't run one. */
export function localModelSpec(): LocalModelSpec | null {
  if (specOverride !== undefined) return specOverride;
  const facts = deviceFacts();
  if (!facts.is64Bit) return null;
  return chooseModel(facts.totalMemory);
}

/**
 * True when this build contains the model runtime and the phone has the memory for at least the
 * compact model. False on web and on builds made before the runtime was added.
 */
export function isLocalModelSupported(): boolean {
  return llamaRuntime() != null && localModelSpec() != null;
}

function describe(spec: LocalModelSpec) {
  return { id: spec.id, title: spec.title, licence: spec.licence };
}

export function localModelState(): LocalModelState {
  const spec = localModelSpec();
  if (!spec) return { status: 'absent' };
  const total = totalBytes(spec);
  const model = describe(spec);
  if (active) {
    return {
      status: 'downloading',
      progress: Math.min(1, active.bytes / total),
      bytes: active.bytes,
      totalBytes: total,
      model,
    };
  }
  if (lastError) return { status: 'error', error: lastError, totalBytes: total, model };
  try {
    const s = store();
    if (spec.files.every((f) => s.isReady(spec, f))) {
      return { status: 'ready', progress: 1, bytes: total, totalBytes: total, model };
    }
    const have = spec.files.reduce(
      (sum, f) => sum + (s.isReady(spec, f) ? f.bytes : s.partialBytes(spec, f)),
      0,
    );
    return {
      status: 'absent',
      ...(have > 0 ? { progress: have / total, bytes: have } : {}),
      totalBytes: total,
      model,
    };
  } catch {
    return { status: 'absent', totalBytes: total, model };
  }
}

/** Get told when the state changes (progress included). Returns the unsubscribe function. */
export function onLocalModelStateChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit() {
  const state = localModelState();
  for (const l of listeners) l(state);
  if (state.status === 'downloading' && state.progress != null) {
    for (const l of progressListeners) l(state.progress);
  }
}

/**
 * Download (or resume) the model for this phone. Resolves when it is ready; rejects with the
 * reason when it fails (the partial download is kept for the next try). Calling it while a
 * download runs joins that download.
 */
export async function downloadLocalModel(onProgress?: (progress: number) => void): Promise<void> {
  if (onProgress) progressListeners.add(onProgress);
  try {
    if (active) return await active.promise;
    const spec = localModelSpec();
    if (!spec || !llamaRuntime()) {
      throw new Error('This phone or this build of the app can’t run the on-device model.');
    }
    const s = store();
    const files = spec.files;
    const doneBytes = (upTo: number) => files.slice(0, upTo).reduce((sum, f) => sum + f.bytes, 0);
    const remaining = files.reduce(
      (sum, f) => sum + (s.isReady(spec, f) ? 0 : f.bytes - s.partialBytes(spec, f)),
      0,
    );
    const free = s.availableBytes();
    const margin = 300 * 1024 * 1024;
    if (free != null && free < remaining + margin) {
      const needMb = Math.ceil((remaining + margin - free) / (1024 * 1024));
      throw new Error(`Not enough free space: about ${needMb} MB more is needed for the model.`);
    }

    const controller = new AbortController();
    lastError = null;
    const run = async () => {
      for (let i = 0; i < files.length; i++) {
        const file = files[i]!;
        if (s.isReady(spec, file)) continue;
        await downloadFile({
          url: file.url,
          bytes: file.bytes,
          sha256: file.sha256,
          part: s.part(spec, file),
          fetch: networkFetch(),
          signal: controller.signal,
          onBytes: (onDisk) => {
            if (!active) return;
            active.bytes = doneBytes(i) + onDisk;
            emit();
          },
        });
      }
    };
    const startBytes = files.reduce(
      (sum, f) => sum + (s.isReady(spec, f) ? f.bytes : s.partialBytes(spec, f)),
      0,
    );
    const entry = { controller, bytes: startBytes, promise: Promise.resolve() };
    entry.promise = run();
    active = entry;
    emit();
    try {
      await entry.promise;
    } catch (error) {
      if (!(error instanceof DownloadAborted)) {
        lastError = error instanceof Error ? error.message : String(error);
      }
      throw error;
    } finally {
      active = null;
      emit();
    }
  } finally {
    if (onProgress) progressListeners.delete(onProgress);
  }
}

/** Pause the running download; the next downloadLocalModel() resumes it. */
export function cancelLocalModelDownload(): void {
  active?.controller.abort();
}

/** Delete the downloaded model (and any partial download) to free the space. */
export async function deleteLocalModel(): Promise<void> {
  if (active) {
    const running = active.promise;
    active.controller.abort();
    await running.catch(() => undefined);
  }
  await releaseLocalModel();
  store().removeAll();
  lastError = null;
  emit();
}

/** File URIs of the verified model files, or null when the model isn't ready. */
export function readyModelFiles(): { spec: LocalModelSpec; model: string; mmproj: string } | null {
  const spec = localModelSpec();
  if (!spec) return null;
  const s = store();
  if (!spec.files.every((f) => s.isReady(spec, f))) return null;
  const model = spec.files.find((f) => f.role === 'model');
  const mmproj = spec.files.find((f) => f.role === 'mmproj');
  if (!model || !mmproj) return null;
  return { spec, model: s.uri(spec, model), mmproj: s.uri(spec, mmproj) };
}
