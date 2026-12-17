/**
 * Where model files live: <documents>/models/<model id>/<file>. A file only gets its final name
 * after its size and SHA-256 were checked, so "final file with the right size" means verified.
 */
import type { LocalModelSpec, ModelFile } from './catalog';
import type { PartFile } from './download';

export type ModelStore = {
  /** True when the verified file is on disk. */
  isReady(spec: LocalModelSpec, file: ModelFile): boolean;
  /** Bytes of a partial download (0 when none). */
  partialBytes(spec: LocalModelSpec, file: ModelFile): number;
  part(spec: LocalModelSpec, file: ModelFile): PartFile;
  /** file:// URI of the verified file. */
  uri(spec: LocalModelSpec, file: ModelFile): string;
  /** Delete every downloaded model and partial download. */
  removeAll(): void;
  /** Free space on the phone in bytes, or null when unknown. */
  availableBytes(): number | null;
};

/** The real store on expo-file-system (loaded lazily so tests and web never touch it). */
export function fileSystemStore(): ModelStore {
  const { Directory, File, Paths } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded on first use only
    require('expo-file-system') as typeof import('expo-file-system');
  const root = () => new Directory(Paths.document, 'models');
  const dir = (spec: LocalModelSpec) => {
    const d = new Directory(root(), spec.id);
    if (!d.exists) d.create({ intermediates: true, idempotent: true });
    return d;
  };
  const finalFile = (spec: LocalModelSpec, file: ModelFile) => new File(dir(spec), file.name);
  const partFile = (spec: LocalModelSpec, file: ModelFile) =>
    new File(dir(spec), `${file.name}.part`);

  return {
    isReady(spec, file) {
      const f = finalFile(spec, file);
      return f.exists && f.size === file.bytes;
    },
    partialBytes(spec, file) {
      const f = partFile(spec, file);
      return f.exists ? f.size : 0;
    },
    part(spec, file) {
      const f = partFile(spec, file);
      return {
        size: () => (f.exists ? f.size : 0),
        append: async (bytes) => {
          if (!f.exists) f.create();
          await f.write(bytes, { append: true });
        },
        discard: () => {
          if (f.exists) f.delete();
        },
        sha256: () => f.digest('SHA-256'),
        promote: () => {
          const target = finalFile(spec, file);
          if (target.exists) target.delete();
          f.rename(file.name);
        },
      };
    },
    uri(spec, file) {
      return finalFile(spec, file).uri;
    },
    removeAll() {
      const r = root();
      if (r.exists) r.delete();
    },
    availableBytes() {
      try {
        const free = Paths.availableDiskSpace;
        return Number.isFinite(free) ? free : null;
      } catch {
        return null;
      }
    },
  };
}
