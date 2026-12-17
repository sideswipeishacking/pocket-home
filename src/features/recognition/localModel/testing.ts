/**
 * Test doubles for the model download: an in-memory file store and a fake HTTP server that
 * supports Range requests, drops connections on cue and can ignore Range like some proxies do.
 */
import { createHash } from 'node:crypto';

import type { LocalModelSpec, ModelFile } from './catalog';
import type { FetchFn, PartFile } from './download';
import type { ModelStore } from './store';

export const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export function bytes(length: number, seed = 1): Uint8Array {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) out[i] = (i * 31 + seed * 7) % 251;
  return out;
}

export function memoryPart(initial = new Uint8Array(0)) {
  const state = { data: initial, promoted: null as Uint8Array | null, discards: 0 };
  const part: PartFile = {
    size: () => state.data.length,
    append: async (chunk) => {
      const next = new Uint8Array(state.data.length + chunk.length);
      next.set(state.data);
      next.set(chunk, state.data.length);
      state.data = next;
    },
    discard: () => {
      state.data = new Uint8Array(0);
      state.discards++;
    },
    sha256: async () => sha256(state.data),
    promote: () => {
      state.promoted = state.data;
      state.data = new Uint8Array(0);
    },
  };
  return { part, state };
}

export type ServerOptions = {
  /** Per request: drop the connection after this many body bytes. */
  failAfter?: (number | null)[];
  ignoreRange?: boolean;
  status?: number;
  chunk?: number;
};

export function fakeServer(files: Record<string, Uint8Array>, options: ServerOptions = {}) {
  const requests: { url: string; range: string | undefined }[] = [];
  const fetch: FetchFn = async (url, init) => {
    const index = requests.length;
    requests.push({ url, range: init.headers.Range });
    if (options.status) {
      return { status: options.status, headers: { get: () => null }, body: null };
    }
    const content = files[url];
    if (!content) return { status: 404, headers: { get: () => null }, body: null };
    let start = 0;
    let status = 200;
    let contentRange: string | null = null;
    const range = init.headers.Range;
    if (range && !options.ignoreRange) {
      start = Number(/bytes=(\d+)-/.exec(range)![1]);
      if (start >= content.length) return { status: 416, headers: { get: () => null }, body: null };
      status = 206;
      contentRange = `bytes ${start}-${content.length - 1}/${content.length}`;
    }
    const body = content.slice(start);
    const failAt = options.failAfter?.[index] ?? null;
    const chunk = options.chunk ?? 7;
    let offset = 0;
    return {
      status,
      headers: {
        get: (name: string) => (name.toLowerCase() === 'content-range' ? contentRange : null),
      },
      body: {
        getReader: () => ({
          read: async () => {
            if (init.signal?.aborted)
              throw Object.assign(new Error('aborted'), { name: 'AbortError' });
            if (failAt != null && offset >= failAt) throw new Error('Network connection lost');
            if (offset >= body.length) return { done: true };
            const value = body.slice(offset, offset + chunk);
            offset += value.length;
            return { done: false, value };
          },
        }),
      },
    };
  };
  return { fetch, requests };
}

/** A tiny two-file "model" with real checksums. */
export function tinySpec(): { spec: LocalModelSpec; contents: Record<string, Uint8Array> } {
  const model = bytes(60, 1);
  const mmproj = bytes(25, 2);
  const file = (role: ModelFile['role'], name: string, data: Uint8Array): ModelFile => ({
    role,
    name,
    url: `https://example.test/${name}`,
    bytes: data.length,
    sha256: sha256(data),
  });
  return {
    spec: {
      id: 'tiny',
      title: 'Tiny',
      licence: 'Apache-2.0',
      homepage: 'https://example.test',
      files: [file('model', 'model.gguf', model), file('mmproj', 'mmproj.gguf', mmproj)],
      minMemoryBytes: 0,
      contextTokens: 512,
      imageMaxTokens: 64,
    },
    contents: {
      'https://example.test/model.gguf': model,
      'https://example.test/mmproj.gguf': mmproj,
    },
  };
}

export function memoryStore(free: number | null = 10 ** 12) {
  const finals = new Map<string, Uint8Array>();
  const parts = new Map<string, ReturnType<typeof memoryPart>>();
  const key = (spec: LocalModelSpec, file: ModelFile) => `${spec.id}/${file.name}`;
  const store: ModelStore = {
    isReady: (spec, file) => finals.get(key(spec, file))?.length === file.bytes,
    partialBytes: (spec, file) => parts.get(key(spec, file))?.state.data.length ?? 0,
    part: (spec, file) => {
      const k = key(spec, file);
      let p = parts.get(k);
      if (!p) {
        p = memoryPart();
        parts.set(k, p);
      }
      const inner = p;
      return {
        ...inner.part,
        promote: () => {
          inner.part.promote();
          finals.set(k, inner.state.promoted!);
          parts.delete(k);
        },
      };
    },
    uri: (spec, file) => `file:///documents/models/${key(spec, file)}`,
    removeAll: () => {
      finals.clear();
      parts.clear();
    },
    availableBytes: () => free,
  };
  return { store, finals, parts };
}
