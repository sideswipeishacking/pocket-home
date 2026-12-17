import * as F from '../fixtures/labels';
import { parseProductLabel } from '../label';
import {
  buildPrompt,
  fillGapsWithLocalModel,
  mergeModelAnswer,
  MODEL_CONFIDENCE,
  parseModelJson,
  schemaFor,
} from './fill';
import {
  setDeviceFactsForTests,
  setLlamaRuntimeForTests,
  type LlamaContextLike,
  type LlamaRuntime,
} from './runtime';
import { downloadLocalModel, setModelStoreForTests } from './state';
import { fakeServer, memoryStore, tinySpec } from './testing';

/** The pasta front alone: names and quantity read, the back (nutrition, ingredients) missing. */
const frontOnly = () => parseProductLabel(F.pastaFront, null);

describe('model answer validation', () => {
  it('asks only for the missing fields, with a strict schema', () => {
    const { schema } = schemaFor(['brand', 'nutrition.fat', 'netQuantity']);
    expect(schema).toEqual({
      type: 'object',
      properties: {
        brand: { type: ['string', 'null'] },
        fat: { type: ['number', 'null'] },
        net_quantity: { type: ['number', 'null'] },
        net_unit: { type: ['string', 'null'], enum: ['g', 'ml', 'pcs', null] },
      },
      required: ['brand', 'fat', 'net_quantity', 'net_unit'],
      additionalProperties: false,
    });
    const prompt = buildPrompt(frontOnly(), ['nutrition.fat']);
    expect(prompt).toMatch(/- fat: fat per 100 g or 100 ml/);
    expect(prompt).toMatch(/answer null/);
    expect(prompt).not.toMatch(/- brand:/);
  });

  it('parses JSON even inside a code fence, and nothing else', () => {
    expect(parseModelJson('```json\n{"fat": 1.5}\n```')).toEqual({ fat: 1.5 });
    expect(parseModelJson('Sure! {"fat": 1.5}')).toEqual({ fat: 1.5 });
    expect(parseModelJson('[1,2]')).toBeNull();
    expect(parseModelJson('no idea')).toBeNull();
    expect(parseModelJson('{"fat": }')).toBeNull();
  });

  it('fills only missing fields, marks them as model-filled with lower confidence', () => {
    const draft = frontOnly();
    expect(draft.missing).toContain('nutrition.fat');
    const merged = mergeModelAnswer(draft, {
      fat: 1.5,
      carbs: '71',
      protein: 13,
      salt: 0.01,
      sugars: 3.5,
      saturated_fat: 0.3,
      energy_kj: 1521,
      energy_kcal: 359,
      fiber: null,
      ingredients: 'Zutaten: Hartweizengrieß',
      allergens: ['gluten', 'gold'],
      brand: 'Other Brand', // already read: ignored
      short_name: 'Nudeln', // already read: ignored
    });
    expect(merged.brand).toBe('Nonna Rosa');
    expect(merged.shortName).toBe('Spaghetti');
    expect(merged.nutrition).toMatchObject({ fat: 1.5, carbs: 71, protein: 13, energy_kcal: 359 });
    expect(merged.nutrition.fiber).toBeUndefined();
    expect(merged.ingredients).toBe('Hartweizengrieß');
    expect(merged.allergens).toEqual(['gluten']);
    expect(merged.source['nutrition.fat']).toBe('model');
    expect(merged.confidence['nutrition.fat']).toBe(MODEL_CONFIDENCE.notSeen);
    expect(merged.source.brand).toBe('ocr');
    expect(merged.missing).toContain('nutrition.fiber');
    expect(merged.missing).not.toContain('nutrition.fat');
    expect(merged.warnings.join(' ')).toMatch(
      /Filled in by the on-device model, please check: .*fat/,
    );
    // The input draft is not changed.
    expect(draft.nutrition).toEqual({});
  });

  it('drops wrong types, impossible values and contradictions', () => {
    const merged = mergeModelAnswer(frontOnly(), {
      fat: 'viel',
      carbs: 250,
      protein: -3,
      saturated_fat: 9,
      sugars: 2,
      energy_kj: 3000,
      energy_kcal: 359,
      salt: 'n/a',
      ingredients: 'unknown',
      serving_size: 80,
      serving_unit: 'cups',
    });
    expect(merged.nutrition).toEqual({ saturated_fat: 9, sugars: 2, energy_kcal: 359 });
    expect(merged.ingredients).toBeNull();
    expect(merged.servingSize).toBeNull();
  });

  it('drops a model value that contradicts one read from the text', () => {
    const draft = parseProductLabel(F.pastaFront, F.pastaBack);
    delete draft.nutrition.saturated_fat;
    draft.missing = ['nutrition.saturated_fat'];
    const merged = mergeModelAnswer(draft, { saturated_fat: 12 }); // more than the 1,5 g fat read
    expect(merged.nutrition.saturated_fat).toBeUndefined();
    expect(merged.nutrition.fat).toBe(1.5);
    expect(merged.missing).toEqual(['nutrition.saturated_fat']);
  });

  it('gives values that appear in the photo text a little more confidence', () => {
    const draft = parseProductLabel(F.pastaFront, F.pastaBack);
    delete draft.nutrition.fat;
    draft.missing = ['nutrition.fat'];
    const merged = mergeModelAnswer(draft, { fat: 1.5 });
    expect(merged.confidence['nutrition.fat']).toBe(MODEL_CONFIDENCE.seenInText);
  });
});

describe('fillGapsWithLocalModel', () => {
  afterEach(() => {
    setModelStoreForTests(undefined);
    setLlamaRuntimeForTests(undefined);
    setDeviceFactsForTests(undefined);
  });

  const readyModel = async (answer: string | Error) => {
    const { spec, contents } = tinySpec();
    const { store } = memoryStore();
    const context: LlamaContextLike = {
      initMultimodal: jest.fn(async () => true),
      completion: jest.fn(async () => {
        if (answer instanceof Error) throw answer;
        return { text: answer };
      }),
      release: jest.fn(async () => undefined),
    };
    const runtime: LlamaRuntime = { initLlama: jest.fn(async () => context) };
    setLlamaRuntimeForTests(runtime);
    setModelStoreForTests(store, fakeServer(contents).fetch, spec);
    await downloadLocalModel();
    return { context, runtime };
  };

  it('returns the draft unchanged with a note when the model is not available', async () => {
    const draft = frontOnly();
    const result = await fillGapsWithLocalModel(['file:///front.jpg'], draft);
    expect(result.nutrition).toEqual({});
    expect(result.missing).toEqual(draft.missing);
    expect(result.warnings).toContain('The on-device model is not downloaded.');
  });

  it('asks the model about the photos and merges its checked answer', async () => {
    const { context, runtime } = await readyModel('{"fat": 1.5, "carbs": 71, "brand": "X"}');
    const draft = frontOnly();
    const result = await fillGapsWithLocalModel(['file:///front.jpg', 'file:///back.jpg'], draft);
    expect(result.nutrition).toEqual({ fat: 1.5, carbs: 71 });
    expect(result.brand).toBe('Nonna Rosa');
    expect(runtime.initLlama).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'file:///documents/models/tiny/model.gguf',
        ctx_shift: false,
      }),
    );
    expect(context.initMultimodal).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'file:///documents/models/tiny/mmproj.gguf' }),
    );
    const params = (context.completion as jest.Mock).mock.calls[0][0];
    expect(params.temperature).toBe(0);
    expect(params.response_format.type).toBe('json_schema');
    expect(params.messages[0].content).toHaveLength(3);
    // The model is freed straight after.
    expect(context.release).toHaveBeenCalled();
  });

  it('keeps the draft when the answer is not JSON or the model fails', async () => {
    const draft = frontOnly();
    await readyModel('I cannot read this');
    const garbled = await fillGapsWithLocalModel(['file:///front.jpg'], draft);
    expect(garbled.nutrition).toEqual({});
    expect(garbled.warnings).toContain('The on-device model gave no usable answer.');

    const { context } = await readyModel(new Error('out of memory'));
    const failed = await fillGapsWithLocalModel(['file:///front.jpg'], draft);
    expect(failed.warnings).toContain('On-device model: out of memory');
    expect(context.release).toHaveBeenCalled();
  });

  it('does nothing when nothing is missing', async () => {
    const { runtime } = await readyModel('{}');
    const draft = { ...frontOnly(), missing: [] };
    expect(await fillGapsWithLocalModel(['file:///a.jpg'], draft)).toBe(draft);
    expect(runtime.initLlama).not.toHaveBeenCalled();
  });
});
