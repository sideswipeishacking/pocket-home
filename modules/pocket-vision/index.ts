/**
 * PocketVision: the OS text recognizer (Apple Vision on iOS, ML Kit's bundled Latin model on
 * Android) and barcode reader, as a local Expo module. Everything runs on the phone.
 *
 * Builds made before this module existed don't contain it: `PocketVision` is then null and the
 * app reports "not available" instead of crashing. Use the wrappers in
 * src/features/recognition rather than this file directly.
 */
import { requireOptionalNativeModule } from 'expo';

/** One recognised line. Box normalised to 0..1, top-left origin, photo as the user sees it. */
export type NativeOcrLine = {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** 0..1. Apple Vision reports coarse steps (0.3, 0.5, 1); ML Kit a continuous score. */
  confidence: number | null;
  /** Baseline angle in degrees, clockwise positive. */
  angle: number | null;
  /** ML Kit text block (paragraph) index; null on iOS. */
  block: number | null;
};

export type NativeOcrResult = {
  /** Size in pixels of the upright image that was read. */
  width: number;
  height: number;
  engine: 'apple-vision' | 'mlkit';
  lines: NativeOcrLine[];
};

export type NativeBarcode = {
  data: string;
  type: 'ean13' | 'ean8' | 'upc_a' | 'upc_e' | 'code128' | 'itf' | 'other';
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number | null;
};

export type NativeBarcodeResult = {
  width: number;
  height: number;
  barcodes: NativeBarcode[];
};

export type PocketVisionNativeModule = {
  readText(uri: string): Promise<NativeOcrResult>;
  detectBarcodes(uri: string): Promise<NativeBarcodeResult>;
};

export const PocketVision = requireOptionalNativeModule<PocketVisionNativeModule>('PocketVision');
