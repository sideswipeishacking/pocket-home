# 0004: Reading packs and receipts on the phone

Date: 2026-12-17. Status: accepted (the owner chose "Both: text reader first, AI model as
backup"; no cloud AI).

## Context

Adding a product means copying its name, pack size, nutrition table, ingredients and allergens off
the package; adding a receipt means copying every line. The owner wants the phone to read photos of
both, without sending them to any online AI service. Barcode lookups on Open Food Facts are allowed
and handled elsewhere (0005); this record covers what happens to photos.

No photo reader is fully reliable. Glare, curved packs, small print, faded receipts and unusual
layouts all cause misreads. The app therefore always shows what was read for a one-time
confirmation, marks what it is unsure about, and leaves fields empty rather than guessing.

## Decision

Three layers, all on the phone:

1. **The operating system's text recognizer** reads the photo into lines with boxes and a
   confidence. iOS: Apple Vision (`VNRecognizeTextRequest`, accurate level, German and English,
   language correction on). Android: Google ML Kit text recognition with the **bundled** Latin
   model (`com.google.mlkit:text-recognition`, not the Play-services variant, so it works offline
   from the first start and on phones without Google services). Both live in a local Expo module,
   `modules/pocket-vision`, which also reads product barcodes from still photos (Vision
   `VNDetectBarcodesRequest`; ML Kit `barcode-scanning`, bundled) because expo-camera's
   `scanFromURLAsync` only reads QR codes on iOS.
2. **Rules** (plain TypeScript in `src/features/recognition`) turn the lines into fields: they use
   the line positions to rebuild table rows and columns, pick the per-100 g/ml column, read the
   portion size, the ingredients paragraph, the EU-14 allergens (and "Kann Spuren von …" separately
   as "may contain"), the net quantity, and brand and names from the size of the print. They cope
   with decimal commas, "<0,5 g", "Spuren", O/0 and l/1 mix-ups, hyphenated line breaks, tilted
   photos and lines returned out of order. Values outside physical limits are dropped; values that
   don't add up (saturated fat above fat, kJ not matching kcal) get a lower confidence and a
   warning. For receipts, `receiptTextFromOcr` rebuilds the printed rows and `parseReceiptText`
   reads Austrian supermarket layouts; lines it isn't sure about are flagged `needsReview` with a
   reason, and rows it can't read are listed, never invented.
3. **An optional downloaded vision model** fills only the fields the rules left empty. It is asked
   for those fields alone, as JSON with a fixed schema and the instruction to answer null when a
   value isn't clearly printed. Its answer is type- and range-checked; impossible values and values
   contradicting what the rules read are dropped. What it fills is marked as model-filled with a
   lower confidence (0.45 when the value also appears in the recognised text, else 0.3) and listed
   in a warning, so the confirmation screen can point at it.

### What runs where

| Step                     | Where                                               | Network                      |
| ------------------------ | --------------------------------------------------- | ---------------------------- |
| Text and barcode reading | On the phone (Apple Vision / ML Kit bundled models) | None                         |
| Label and receipt rules  | On the phone (JavaScript)                           | None                         |
| Model download           | Hugging Face → the app's documents folder           | Only when the user starts it |
| Model answer             | On the phone (llama.cpp through `llama.rn`)         | None                         |
| Barcode → product lookup | Open Food Facts (see 0005)                          | Only the barcode number      |

Photos never leave the phone for reading. The model download sends nothing about the user.

### The model

Runtime: [`llama.rn`](https://github.com/mybigday/llama.rn) 0.13 (MIT; llama.cpp with multimodal
support; requires the New Architecture, which this app uses). It is the only package added, with
its Expo config plugin (`enableEntitlements: false`, so no extra iOS memory entitlements are
requested).

The model is downloaded on demand into `<documents>/models/<id>/`, never bundled. The phone's
memory decides which one is offered (64-bit phones only):

| Phone memory        | Model                                               | Files                                                                                     | Size    | Licence    |
| ------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------- | ---------- |
| about 6 GB and more | Qwen3-VL 2B Instruct (Q4_K_M, projector Q8_0)       | `Qwen3VL-2B-Instruct-Q4_K_M.gguf`, `mmproj-Qwen3VL-2B-Instruct-Q8_0.gguf`                 | 1.55 GB | Apache-2.0 |
| about 3 to 5 GB     | SmolVLM2 500M Video Instruct (Q8_0, projector Q8_0) | `SmolVLM2-500M-Video-Instruct-Q8_0.gguf`, `mmproj-SmolVLM2-500M-Video-Instruct-Q8_0.gguf` | 0.55 GB | Apache-2.0 |
| less                | none: the backup is reported as unsupported         |                                                                                           |         |            |

Sources, pinned to a commit so the files can't change underneath the app:

- `https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF/resolve/52d6c8ffea26cc873ac5ad116f8631268d7eb503/<file>`
- `https://huggingface.co/ggml-org/SmolVLM2-500M-Video-Instruct-GGUF/resolve/ccd7aae53bcb1997355c2f094959e72b3642ce17/<file>`

The download needs about 300 MB of free space beyond the files, resumes with HTTP Range requests
after a dropped connection, an app restart or a pause, retries with back-off, and keeps a file only
when its size and SHA-256 match the values in `src/features/recognition/localModel/catalog.ts`.
Settings can delete it again (`deleteLocalModel`). The model is loaded only while it answers and
freed straight after (it needs 1 to 2 GB of memory while running).

Considered and not chosen: `react-native-executorch` (needs two more native packages for
downloads), MLC LLM (no maintained React Native package for the New Architecture), SmolVLM2 2.2B
(a larger download, 1.7 GB, than Qwen3-VL 2B), cloud OCR or AI services (ruled out by the
owner).

### App size

- ML Kit text recognition adds about 4 MB per CPU architecture to the Android app; the barcode
  model is shared with expo-camera.
- `llama.rn` adds its prebuilt llama.cpp libraries: roughly 30 MB to the Android download for
  arm64 (more for universal APKs), and a similar amount on iOS. These are estimates; check the
  build output.
- `llama.rn`'s `postinstall` downloads its prebuilt native libraries from its GitHub release
  (about 61 MB for Android and 404 MB for iOS, checked by SHA-256) on every `npm install`,
  including EAS builds. `RNLLAMA_SKIP_POSTINSTALL=1` skips that (JavaScript-only work, CI that
  doesn't build); a native build then needs
  `node ./node_modules/llama.rn/install/download-native-artifacts.js` first.

## Accuracy limits

- Text reading is good on flat, sharp, well-lit print and weak on glare, curved bottles,
  condensed fonts, very small print and thermal receipts that have faded.
- Apple Vision reports confidence in coarse steps; ML Kit's is a continuous score. Neither is a
  guarantee.
- The rules know German and English labels (French and Italian headings are recognised only for
  nutrition rows). Unusual table layouts may leave fields empty.
- Allergens are found by keyword. A missing ingredients list, an unusual word or an OCR slip can
  hide one; the user must check the pack when it matters.
- The small model (SmolVLM2 500M) reads small print poorly; on such phones it mostly fills names
  and quantities.
- Receipt lines are only read from text; store-specific abbreviations still need the user's match
  the first time.

## How to test

- `npx jest src/features/recognition src/features/receipts` runs the rules against invented pack
  and receipt fixtures (milk, pasta, yoghurt, cereal, drink, cleaning product, a multilingual label,
  a blurry tilted photo with OCR slips, several receipt layouts), the download with a fake server
  (resume, ignored Range, damaged file, cancel) and the model answer validation with a fake runtime.
- On a phone: a development build is needed (the module and `llama.rn` are native code, so Expo Go
  can't run them). Photograph front and back of a few packs from the cupboard, compare the
  confirmation screen with the pack, and repeat in poor light and at an angle. Download the model
  over Wi-Fi, switch to airplane mode, and check that reading still works.
- Builds without the module (current store builds, web) report `isTextReaderAvailable() === false`
  and `isLocalModelSupported() === false`; the app then offers typing instead.

## Consequences

- Photos and their text stay on the phone.
- Every product and receipt still needs a quick look from the user; the app says which fields it
  is unsure about.
- The app grows by the ML Kit and llama.cpp libraries; the model itself is an optional download.
- New Expo SDKs may change the module API (`modules/pocket-vision`) and `llama.rn` must keep up
  with React Native releases; both are checked when upgrading.
