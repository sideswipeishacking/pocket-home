import type { PocketVisionNativeModule } from '../../../modules/pocket-vision';
import {
  isBarcodeReaderAvailable,
  isTextReaderAvailable,
  readBarcodes,
  readText,
  setVisionModuleForTests,
  TextReaderUnavailableError,
} from './native';

const fake: PocketVisionNativeModule = {
  readText: jest.fn(async () => ({
    width: 1000,
    height: 2000,
    engine: 'mlkit' as const,
    lines: [
      {
        text: ' Vollmilch ',
        x: 0.1,
        y: 0.2,
        width: 0.3,
        height: 0.05,
        confidence: 0.9,
        angle: 1.5,
        block: 0,
      },
      { text: '', x: 0, y: 0, width: 0, height: 0, confidence: null, angle: null, block: null },
      {
        text: '1 l',
        x: 0.7,
        y: 1.2,
        width: 0.1,
        height: 0.03,
        confidence: null,
        angle: null,
        block: 1,
      },
    ],
  })),
  detectBarcodes: jest.fn(async () => ({
    width: 1000,
    height: 1000,
    barcodes: [
      {
        data: '4006381333931',
        type: 'ean13' as const,
        x: 0.2,
        y: 0.4,
        width: 0.5,
        height: 0.1,
        confidence: 0.98,
      },
      {
        data: '4006381333931',
        type: 'ean13' as const,
        x: 0.2,
        y: 0.6,
        width: 0.5,
        height: 0.1,
        confidence: 0.97,
      },
      {
        data: '4006381333932',
        type: 'ean13' as const,
        x: 0.2,
        y: 0.8,
        width: 0.5,
        height: 0.1,
        confidence: 0.5,
      },
      {
        data: 'ABC-123',
        type: 'code128' as const,
        x: 0,
        y: 0,
        width: 0.2,
        height: 0.1,
        confidence: null,
      },
    ],
  })),
};

afterEach(() => setVisionModuleForTests(undefined));

describe('native readers', () => {
  it('reports unavailable on builds without the module', async () => {
    setVisionModuleForTests(null);
    expect(isTextReaderAvailable()).toBe(false);
    expect(isBarcodeReaderAvailable()).toBe(false);
    await expect(readText('file:///x.jpg')).rejects.toBeInstanceOf(TextReaderUnavailableError);
    await expect(readBarcodes('file:///x.jpg')).rejects.toBeInstanceOf(TextReaderUnavailableError);
  });

  it('is unavailable in the test environment by default (no native module)', () => {
    expect(isTextReaderAvailable()).toBe(false);
  });

  it('maps native lines to OcrResult and drops empty ones', async () => {
    setVisionModuleForTests(fake);
    expect(isTextReaderAvailable()).toBe(true);
    const result = await readText('file:///photo.jpg');
    expect(fake.readText).toHaveBeenCalledWith('file:///photo.jpg');
    expect(result).toEqual({
      width: 1000,
      height: 2000,
      engine: 'mlkit',
      lines: [
        {
          text: 'Vollmilch',
          box: { x: 0.1, y: 0.2, width: 0.3, height: 0.05 },
          confidence: 0.9,
          angle: 1.5,
          block: 0,
        },
        {
          text: '1 l',
          box: { x: 0.7, y: 1, width: 0.1, height: 0.03 },
          confidence: null,
          angle: null,
          block: 1,
        },
      ],
    });
  });

  it('drops barcodes with a wrong check digit and duplicates', async () => {
    setVisionModuleForTests(fake);
    expect(isBarcodeReaderAvailable()).toBe(true);
    const codes = await readBarcodes('file:///photo.jpg');
    expect(codes).toEqual([
      {
        data: '4006381333931',
        type: 'ean13',
        box: { x: 0.2, y: 0.4, width: 0.5, height: 0.1 },
        checksumValid: true,
      },
      {
        data: 'ABC-123',
        type: 'code128',
        box: { x: 0, y: 0, width: 0.2, height: 0.1 },
        checksumValid: null,
      },
    ]);
  });
});
