import { DownloadAborted, DownloadError, downloadFile } from './download';
import { bytes, fakeServer, memoryPart, sha256 } from './testing';

const URL = 'https://example.test/model.gguf';
const content = bytes(100);
const noSleep = jest.fn(async () => undefined);

const options = (
  part: ReturnType<typeof memoryPart>['part'],
  fetch: ReturnType<typeof fakeServer>['fetch'],
) => ({
  url: URL,
  bytes: content.length,
  sha256: sha256(content),
  part,
  fetch,
  sleep: noSleep,
  flushBytes: 16,
});

beforeEach(() => noSleep.mockClear());

describe('downloadFile', () => {
  it('downloads, verifies and renames the file', async () => {
    const { part, state } = memoryPart();
    const server = fakeServer({ [URL]: content });
    const seen: number[] = [];
    await downloadFile({ ...options(part, server.fetch), onBytes: (n) => seen.push(n) });
    expect(state.promoted).toEqual(content);
    expect(server.requests).toEqual([{ url: URL, range: undefined }]);
    expect(seen[seen.length - 1]).toBe(100);
    expect([...seen].sort((a, b) => a - b)).toEqual(seen);
  });

  it('resumes with a Range request after the connection drops', async () => {
    const { part, state } = memoryPart();
    const server = fakeServer({ [URL]: content }, { failAfter: [35, 20] });
    await downloadFile(options(part, server.fetch));
    expect(state.promoted).toEqual(content);
    expect(server.requests.map((r) => r.range)).toEqual([undefined, 'bytes=35-', 'bytes=56-']);
    expect(noSleep).toHaveBeenCalledTimes(2);
  });

  it('resumes a partial file left by an earlier session', async () => {
    const { part, state } = memoryPart(content.slice(0, 40));
    const server = fakeServer({ [URL]: content });
    await downloadFile(options(part, server.fetch));
    expect(server.requests[0]!.range).toBe('bytes=40-');
    expect(state.promoted).toEqual(content);
  });

  it('starts over when the server ignores the Range header', async () => {
    const { part, state } = memoryPart(content.slice(0, 40));
    const server = fakeServer({ [URL]: content }, { ignoreRange: true });
    await downloadFile(options(part, server.fetch));
    expect(state.discards).toBe(1);
    expect(state.promoted).toEqual(content);
  });

  it('throws a damaged download away and tries again', async () => {
    const { part, state } = memoryPart();
    const damaged = content.slice();
    damaged[50] = (damaged[50]! + 1) % 251;
    let served = 0;
    const good = fakeServer({ [URL]: content });
    const bad = fakeServer({ [URL]: damaged });
    await downloadFile({
      ...options(part, (url, init) =>
        served++ === 0 ? bad.fetch(url, init) : good.fetch(url, init),
      ),
    });
    expect(state.discards).toBe(1);
    expect(state.promoted).toEqual(content);
  });

  it('gives up after the retries with the last reason', async () => {
    const { part } = memoryPart();
    const server = fakeServer({ [URL]: content }, { failAfter: [10, 10, 10] });
    await expect(downloadFile({ ...options(part, server.fetch), retries: 2 })).rejects.toThrow(
      'Network connection lost',
    );
    // What arrived is kept for the next try.
    expect(part.size()).toBe(42);
  });

  it('does not retry a missing file', async () => {
    const { part } = memoryPart();
    const server = fakeServer({}, {});
    await expect(downloadFile(options(part, server.fetch))).rejects.toBeInstanceOf(DownloadError);
    expect(server.requests).toHaveLength(1);
  });

  it('stops when cancelled and keeps the partial file', async () => {
    const { part } = memoryPart();
    const controller = new AbortController();
    const server = fakeServer({ [URL]: content });
    await expect(
      downloadFile({
        ...options(part, server.fetch),
        signal: controller.signal,
        onBytes: (n) => {
          if (n >= 32) controller.abort();
        },
      }),
    ).rejects.toBeInstanceOf(DownloadAborted);
    expect(part.size()).toBeGreaterThanOrEqual(32);
    expect(part.size()).toBeLessThan(100);
  });
});
