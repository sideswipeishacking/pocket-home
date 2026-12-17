/**
 * On-device reading of product packs and receipts. Nothing is sent to an online service: the
 * phone's own text recognizer reads the photo (Apple Vision on iOS, ML Kit's bundled model on
 * Android), rules turn the text into fields, and an optional downloaded vision model fills only
 * the fields the rules couldn't read. No photo reader is fully reliable, so the app always shows
 * the result for a one-time confirmation.
 */
export {
  isBarcodeReaderAvailable,
  isTextReaderAvailable,
  readBarcodes,
  readText,
  TextReaderUnavailableError,
} from './native';
export { parseProductLabel, missingFields, type ParseLabelOptions } from './label';
export { receiptTextFromOcr } from './receiptOcr';
export { detectAllergens } from './allergens';
export {
  cancelLocalModelDownload,
  deleteLocalModel,
  downloadLocalModel,
  isLocalModelSupported,
  localModelState,
  onLocalModelStateChange,
  type LocalModelState,
} from './localModel/state';
export { fillGapsWithLocalModel } from './localModel/fill';
export { releaseLocalModel } from './localModel/runtime';
export { STANDARD_MODEL, COMPACT_MODEL, type LocalModelSpec } from './localModel/catalog';
export * from './types';
