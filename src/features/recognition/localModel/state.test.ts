import { chooseModel, COMPACT_MODEL, STANDARD_MODEL, totalBytes } from './catalog';
import { setDeviceFactsForTests, setLlamaRuntimeForTests, type LlamaRuntime } from './runtime';
import {
  deleteLocalModel,
  downloadLocalModel,
  isLocalModelSupported,
  localModelState,
  onLocalModelStateChange,
  readyModelFiles,
  setModelStoreForTests,
} from './state';
import { fakeServer, memoryStore, tinySpec } from './testing';

const runtime: LlamaRuntime = { initLlama: jest.fn() };

afterEach(() => {
  setModelStoreForTests(undefined);
  setLlamaRuntimeForTests(undefined);
  setDeviceFactsForTests(undefined);
});

describe('model catalog', () => {
  it('picks the model by phone memory', () => {
    expect(chooseModel(8e9)).toBe(STANDARD_MODEL);
    expect(chooseModel(5.5e9)).toBe(STANDARD_MODEL);
    expect(chooseModel(3.7e9)).toBe(COMPACT_MODEL);
    expect(chooseModel(2e9)).toBeNull();
    expect(chooseModel(null)).toBeNull();
  });

  it('keeps the downloads within the size budget', () => {
    expect(totalBytes(STANDARD_MODEL)).toBeLessThan(1.6e9);
    expect(totalBytes(COMPACT_MODEL)).toBeLessThan(0.6e9);
    for (const spec of [STANDARD_MODEL, COMPACT_MODEL]) {
      expect(spec.licence).toBe('Apache-2.0');
      for (const file of spec.files) {
        expect(file.url).toMatch(/^https:\/\/huggingface\.co\/.+\/resolve\/[0-9a-f]{40}\//);
        expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
      }
    }
  });
});

describe('local model state', () => {
  it('is unsupported without the runtime (current builds, tests, web)', () => {
    setDeviceFactsForTests({ totalMemory: 8e9, is64Bit: true });
    expect(isLocalModelSupported()).toBe(false);
    setLlamaRuntimeForTests(runtime);
    expect(isLocalModelSupported()).toBe(true);
    setDeviceFactsForTests({ totalMemory: 8e9, is64Bit: false });
    expect(isLocalModelSupported()).toBe(false);
    setDeviceFactsForTests({ totalMemory: 1.5e9, is64Bit: true });
    expect(isLocalModelSupported()).toBe(false);
    expect(localModelState()).toEqual({ status: 'absent' });
  });

  it('downloads both files with progress, then reports ready', async () => {
    const { spec, contents } = tinySpec();
    const { store } = memoryStore();
    const server = fakeServer(contents, { failAfter: [30] });
    setModelStoreForTests(store, server.fetch, spec);
    setLlamaRuntimeForTests(runtime);

    expect(localModelState()).toMatchObject({ status: 'absent', totalBytes: 85 });
    const states: string[] = [];
    const off = onLocalModelStateChange((s) => states.push(s.status));
    const progress: number[] = [];
    await downloadLocalModel((p) => progress.push(p));
    off();

    expect(localModelState()).toMatchObject({ status: 'ready', progress: 1, bytes: 85 });
    expect(states[0]).toBe('downloading');
    expect(states[states.length - 1]).toBe('ready');
    expect(progress[progress.length - 1]).toBe(1);
    expect(server.requests.map((r) => r.range)).toEqual([undefined, 'bytes=35-', undefined]);
    expect(readyModelFiles()).toEqual({
      spec,
      model: 'file:///documents/models/tiny/model.gguf',
      mmproj: 'file:///documents/models/tiny/mmproj.gguf',
    });
  });

  it('refuses to start without enough free space', async () => {
    const { spec, contents } = tinySpec();
    const { store } = memoryStore(1000);
    setModelStoreForTests(store, fakeServer(contents).fetch, spec);
    setLlamaRuntimeForTests(runtime);
    await expect(downloadLocalModel()).rejects.toThrow(/Not enough free space/);
    expect(localModelState().status).toBe('absent');
  });

  it('reports an error state', async () => {
    const { spec, contents } = tinySpec();
    const { store } = memoryStore();
    setModelStoreForTests(store, fakeServer(contents, { status: 403 }).fetch, spec);
    setLlamaRuntimeForTests(runtime);
    await expect(downloadLocalModel()).rejects.toThrow('403');
    expect(localModelState()).toMatchObject({ status: 'error', error: 'The server answered 403.' });
  });

  it('deletes the downloaded files', async () => {
    const { spec, contents } = tinySpec();
    const { store, finals } = memoryStore();
    setModelStoreForTests(store, fakeServer(contents).fetch, spec);
    setLlamaRuntimeForTests(runtime);
    await downloadLocalModel();
    expect(finals.size).toBe(2);
    await deleteLocalModel();
    expect(finals.size).toBe(0);
    expect(localModelState().status).toBe('absent');
    expect(readyModelFiles()).toBeNull();
  });

  it('refuses to download where the model cannot run', async () => {
    setDeviceFactsForTests({ totalMemory: 8e9, is64Bit: true });
    await expect(downloadLocalModel()).rejects.toThrow(/can.t run the on-device model/);
  });
});
