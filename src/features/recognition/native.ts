/**
 * The OS text and barcode readers through the local PocketVision module. Builds made before the
 * module existed (and web) don't have it: the `is…Available` checks return false and the read
 * functions throw a clear error instead of crashing.
 */
import { Platform } from 'react-native';

import {
  PocketVision,
  type NativeBarcodeResult,
  type NativeOcrResult,
  type PocketVisionNativeModule,
} from '../../../modules/pocket-vision';

import { checksumValid } from './barcodes';
import { cleanText } from './text';
import type { BarcodeRead, BarcodeType, OcrResult } from './types';

let override: PocketVisionNativeModule | null | undefined;

/** Tests swap the native module; pass undefined to restore the real one. */
export function setVisionModuleForTests(next: PocketVisionNativeModule | null | undefined) {
  override = next;
}

function vision(): PocketVisionNativeModule | null {
  if (override !== undefined) return override;
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  return PocketVision ?? null;
}

export class TextReaderUnavailableError extends Error {
  constructor() {
    super(
      'The text reader is not in this build of the app. Install an update that includes it, or type the details in.',
    );
    this.name = 'TextReaderUnavailableError';
  }
}

export function isTextReaderAvailable(): boolean {
  return typeof vision()?.readText === 'function';
}

export function isBarcodeReaderAvailable(): boolean {
  return typeof vision()?.detectBarcodes === 'function';
}

const clamp = (n: unknown) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;

export function toOcrResult(native: NativeOcrResult): OcrResult {
  return {
    width: native.width,
    height: native.height,
    engine: native.engine,
    lines: (native.lines ?? [])
      .map((l) => ({
        text: cleanText(String(l.text ?? '')),
        box: { x: clamp(l.x), y: clamp(l.y), width: clamp(l.width), height: clamp(l.height) },
        confidence: typeof l.confidence === 'number' ? clamp(l.confidence) : null,
        angle: typeof l.angle === 'number' && Number.isFinite(l.angle) ? l.angle : null,
        block: typeof l.block === 'number' ? l.block : null,
      }))
      .filter((l) => l.text.length > 0),
  };
}

/** Read the text in a photo stored on the phone (file:// URI). Runs on the device. */
export async function readText(imageUri: string): Promise<OcrResult> {
  const reader = vision();
  if (!reader) throw new TextReaderUnavailableError();
  return toOcrResult(await reader.readText(imageUri));
}

const TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'itf', 'other'];

export function toBarcodeReads(native: NativeBarcodeResult): BarcodeRead[] {
  const seen = new Set<string>();
  const out: BarcodeRead[] = [];
  for (const b of native.barcodes ?? []) {
    const data = String(b.data ?? '').trim();
    const type = TYPES.includes(b.type) ? b.type : 'other';
    if (!data) continue;
    const valid = checksumValid(type, data);
    if (valid === false) continue; // a misread: a wrong product is worse than none
    const key = `${type}:${data}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      data,
      type,
      box: { x: clamp(b.x), y: clamp(b.y), width: clamp(b.width), height: clamp(b.height) },
      checksumValid: valid,
    });
  }
  return out;
}

/**
 * Product barcodes (EAN-13/EAN-8/UPC-A/UPC-E/Code 128/ITF) in a still photo. Reads whose check
 * digit doesn't add up are dropped. iOS reports UPC-A as EAN-13 with a leading 0.
 */
export async function readBarcodes(imageUri: string): Promise<BarcodeRead[]> {
  const reader = vision();
  if (!reader) throw new TextReaderUnavailableError();
  return toBarcodeReads(await reader.detectBarcodes(imageUri));
}
