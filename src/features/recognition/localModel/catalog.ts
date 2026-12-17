/**
 * The on-device vision-language models the app can download. Both are Apache-2.0 GGUF files run
 * by llama.cpp (through llama.rn), pinned to a Hugging Face commit and checked against the
 * published SHA-256 after download. They are never bundled with the app.
 */
export type ModelFile = {
  role: 'model' | 'mmproj';
  name: string;
  url: string;
  bytes: number;
  /** SHA-256 of the file (the Git LFS object id on Hugging Face). */
  sha256: string;
};

export type LocalModelSpec = {
  id: string;
  title: string;
  licence: string;
  homepage: string;
  files: ModelFile[];
  /** Phones with less RAM than this get the next smaller model (or none). */
  minMemoryBytes: number;
  contextTokens: number;
  /** Cap on the tokens one photo may use; lower is faster and needs less memory. */
  imageMaxTokens: number;
};

const hf = (repo: string, revision: string, file: string) =>
  `https://huggingface.co/${repo}/resolve/${revision}/${file}`;

/** Qwen3-VL 2B Instruct, Q4_K_M + Q8_0 projector: 1.55 GB. Reads small print and German well. */
export const STANDARD_MODEL: LocalModelSpec = {
  id: 'qwen3-vl-2b-instruct-q4km',
  title: 'Qwen3-VL 2B Instruct',
  licence: 'Apache-2.0',
  homepage: 'https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF',
  files: [
    {
      role: 'model',
      name: 'Qwen3VL-2B-Instruct-Q4_K_M.gguf',
      url: hf(
        'Qwen/Qwen3-VL-2B-Instruct-GGUF',
        '52d6c8ffea26cc873ac5ad116f8631268d7eb503',
        'Qwen3VL-2B-Instruct-Q4_K_M.gguf',
      ),
      bytes: 1107409952,
      sha256: '089d75c52f4b7ffc56ba998ffc50aae89fcafc755f9e7208aacca281dca6c2ae',
    },
    {
      role: 'mmproj',
      name: 'mmproj-Qwen3VL-2B-Instruct-Q8_0.gguf',
      url: hf(
        'Qwen/Qwen3-VL-2B-Instruct-GGUF',
        '52d6c8ffea26cc873ac5ad116f8631268d7eb503',
        'mmproj-Qwen3VL-2B-Instruct-Q8_0.gguf',
      ),
      bytes: 445053216,
      sha256: 'f9a68fabba69c3b81e153367b2c7521030b0fa8bb0de400c9599c8e6725f9c82',
    },
  ],
  minMemoryBytes: 5_000_000_000, // "6 GB" phones report about 5.5 GB
  contextTokens: 4096,
  imageMaxTokens: 1024,
};

/** SmolVLM2 500M Video Instruct, Q8_0 + Q8_0 projector: 0.55 GB. For phones with 3 to 5 GB RAM. */
export const COMPACT_MODEL: LocalModelSpec = {
  id: 'smolvlm2-500m-video-instruct-q8',
  title: 'SmolVLM2 500M',
  licence: 'Apache-2.0',
  homepage: 'https://huggingface.co/ggml-org/SmolVLM2-500M-Video-Instruct-GGUF',
  files: [
    {
      role: 'model',
      name: 'SmolVLM2-500M-Video-Instruct-Q8_0.gguf',
      url: hf(
        'ggml-org/SmolVLM2-500M-Video-Instruct-GGUF',
        'ccd7aae53bcb1997355c2f094959e72b3642ce17',
        'SmolVLM2-500M-Video-Instruct-Q8_0.gguf',
      ),
      bytes: 436808704,
      sha256: '6f67b8036b2469fcd71728702720c6b51aebd759b78137a8120733b4d66438bc',
    },
    {
      role: 'mmproj',
      name: 'mmproj-SmolVLM2-500M-Video-Instruct-Q8_0.gguf',
      url: hf(
        'ggml-org/SmolVLM2-500M-Video-Instruct-GGUF',
        'ccd7aae53bcb1997355c2f094959e72b3642ce17',
        'mmproj-SmolVLM2-500M-Video-Instruct-Q8_0.gguf',
      ),
      bytes: 108785184,
      sha256: '921dc7e259f308e5b027111fa185efcbf33db13f6e35749ddf7f5cdb60ef520b',
    },
  ],
  minMemoryBytes: 2_500_000_000,
  contextTokens: 4096,
  imageMaxTokens: 1024,
};

export const MODELS = [STANDARD_MODEL, COMPACT_MODEL];

/** The biggest model this phone's memory allows, or null when even the compact one is too big. */
export function chooseModel(totalMemoryBytes: number | null): LocalModelSpec | null {
  if (totalMemoryBytes == null || !Number.isFinite(totalMemoryBytes)) return null;
  return MODELS.find((m) => totalMemoryBytes >= m.minMemoryBytes) ?? null;
}

export function totalBytes(spec: LocalModelSpec): number {
  return spec.files.reduce((s, f) => s + f.bytes, 0);
}
