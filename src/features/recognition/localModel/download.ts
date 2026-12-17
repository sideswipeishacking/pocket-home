/**
 * Resumable, verified download of one large file. Bytes are appended to a ".part" file; after a
 * dropped connection, an app restart or a cancel, the next attempt asks the server for the rest
 * with an HTTP Range request. The finished file must have the exact size and SHA-256, or it is
 * thrown away. Storage and network are passed in, so this runs (and is tested) without a phone.
 */

export type PartFile = {
  /** Bytes already on disk (0 when there is no partial file). */
  size(): number;
  append(bytes: Uint8Array): Promise<void>;
  /** Remove the partial file. */
  discard(): void;
  /** Lower-case hex SHA-256 of the partial file. */
  sha256(): Promise<string>;
  /** Rename the verified partial file to its final name. */
  promote(): void;
};

export type HttpResponse = {
  status: number;
  headers: { get(name: string): string | null };
  body: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }> } } | null;
};

export type FetchFn = (
  url: string,
  init: { headers: Record<string, string>; signal?: AbortSignal },
) => Promise<HttpResponse>;

export class DownloadError extends Error {
  constructor(
    message: string,
    readonly permanent: boolean,
  ) {
    super(message);
    this.name = 'DownloadError';
  }
}

export class DownloadAborted extends Error {
  constructor() {
    super('Download paused');
    this.name = 'AbortError';
  }
}

export type DownloadFileOptions = {
  url: string;
  bytes: number;
  sha256: string;
  part: PartFile;
  fetch: FetchFn;
  /** Bytes on disk for this file, after every write. */
  onBytes?: (bytesOnDisk: number) => void;
  signal?: AbortSignal;
  /** Attempts after the first one, each resuming where the last stopped. */
  retries?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Writes are batched to this many bytes. */
  flushBytes?: number;
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isAbort(error: unknown, signal?: AbortSignal): boolean {
  return (
    Boolean(signal?.aborted) ||
    error instanceof DownloadAborted ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

/** "bytes 1000-1999/5000" → 1000. */
function rangeStart(header: string | null): number | null {
  const m = header ? /bytes\s+(\d+)-/i.exec(header) : null;
  return m ? Number(m[1]) : null;
}

export async function downloadFile(options: DownloadFileOptions): Promise<void> {
  const { url, bytes, part, signal } = options;
  const retries = options.retries ?? 5;
  const sleep = options.sleep ?? defaultSleep;
  const flushBytes = options.flushBytes ?? 4 * 1024 * 1024;
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) throw new DownloadAborted();
    let have = part.size();
    if (have > bytes) {
      part.discard();
      have = 0;
    }

    if (have < bytes) {
      let buffer: Uint8Array[] = [];
      let buffered = 0;
      const flush = async () => {
        if (!buffered) return;
        const chunk = new Uint8Array(buffered);
        let offset = 0;
        for (const b of buffer) {
          chunk.set(b, offset);
          offset += b.length;
        }
        buffer = [];
        buffered = 0;
        await part.append(chunk);
        have += chunk.length;
        options.onBytes?.(have);
      };

      try {
        const headers: Record<string, string> = have > 0 ? { Range: `bytes=${have}-` } : {};
        const response = await options.fetch(url, { headers, signal });
        if (response.status === 416 && have > 0) {
          // The server says we asked past the end: the partial file is not what we think it is.
          part.discard();
          throw new DownloadError('The partial download did not match; starting over.', false);
        }
        if (response.status !== 200 && response.status !== 206) {
          const permanent =
            response.status >= 400 &&
            response.status < 500 &&
            response.status !== 408 &&
            response.status !== 429;
          throw new DownloadError(`The server answered ${response.status}.`, permanent);
        }
        if (have > 0 && response.status === 200) {
          // The server ignored the Range header and sends the whole file: start again.
          part.discard();
          have = 0;
          options.onBytes?.(0);
        } else if (have > 0 && rangeStart(response.headers.get('content-range')) !== have) {
          part.discard();
          throw new DownloadError('The server resumed at the wrong place; starting over.', false);
        }
        if (!response.body) throw new DownloadError('The server sent no data.', false);

        const reader = response.body.getReader();
        for (;;) {
          if (signal?.aborted) throw new DownloadAborted();
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || !value.length) continue;
          buffer.push(value);
          buffered += value.length;
          if (have + buffered > bytes) {
            part.discard();
            throw new DownloadError('The file is bigger than expected.', true);
          }
          if (buffered >= flushBytes) await flush();
        }
        await flush();
      } catch (error) {
        // Keep what arrived intact so the next attempt can resume after it.
        try {
          if (!(error instanceof DownloadError && error.permanent)) await flush();
        } catch {
          // The write failed too; the next attempt re-reads the size from disk.
        }
        if (isAbort(error, signal)) throw new DownloadAborted();
        if (error instanceof DownloadError && error.permanent) throw error;
        lastError = error;
        if (attempt < retries) await sleep(Math.min(30_000, 1000 * 2 ** attempt));
        continue;
      }
    }

    if (part.size() === bytes) {
      const hash = (await part.sha256()).toLowerCase();
      if (hash === options.sha256.toLowerCase()) {
        part.promote();
        return;
      }
      part.discard();
      lastError = new DownloadError('The downloaded file was damaged (checksum mismatch).', false);
      options.onBytes?.(0);
      if (attempt < retries) await sleep(Math.min(30_000, 1000 * 2 ** attempt));
      continue;
    }
    lastError = new DownloadError('The download stopped early.', false);
    if (attempt < retries) await sleep(Math.min(30_000, 1000 * 2 ** attempt));
  }
  if (lastError instanceof Error) throw lastError;
  throw new DownloadError('The download failed.', false);
}
