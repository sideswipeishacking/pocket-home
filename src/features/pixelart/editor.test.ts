import { blankArt, MAX_STAMPS, SCENE_H, SCENE_W } from './art';
import {
  editorReducer,
  initialEditor,
  MAX_UNDO,
  type EditorAction,
  type EditorState,
} from './editor';
import { spriteSize } from './sprite';
import { stampById } from './stamps';

const run = (state: EditorState, ...actions: EditorAction[]) =>
  actions.reduce(editorReducer, state);
const start = () => initialEditor(blankArt('#C9B8FF', '#B87A4B'));

describe('editorReducer', () => {
  it('adds a stamp where it belongs and selects it', () => {
    const s = run(start(), { type: 'add', id: 'sofa' });
    expect(s.art.stamps).toEqual([{ id: 'sofa', x: 13, y: 17 }]);
    expect(s.selected).toBe(0);
    expect(s.dirty).toBe(true);
  });

  it('steps a second copy aside instead of stacking it', () => {
    const s = run(start(), { type: 'add', id: 'plant' }, { type: 'add', id: 'plant' });
    expect(s.art.stamps[0]!.x).not.toBe(s.art.stamps[1]!.x);
  });

  it('ignores unknown stamps and stops at the stamp limit', () => {
    expect(run(start(), { type: 'add', id: 'nope' }).art.stamps).toHaveLength(0);
    let s = start();
    for (let i = 0; i < MAX_STAMPS + 5; i += 1) s = editorReducer(s, { type: 'add', id: 'clock' });
    expect(s.art.stamps).toHaveLength(MAX_STAMPS);
  });

  it('moves and nudges inside the scene only', () => {
    const { w, h } = spriteSize(stampById('sofa')!.sprite);
    let s = run(start(), { type: 'add', id: 'sofa' }, { type: 'move', index: 0, x: 500, y: -9 });
    expect(s.art.stamps[0]).toMatchObject({ x: SCENE_W - w, y: 0 });
    s = run(s, { type: 'nudge', dx: 0, dy: 1 }, { type: 'nudge', dx: 0, dy: 1 });
    expect(s.art.stamps[0]!.y).toBe(2);
    s = run(s, { type: 'move', index: 0, x: 0, y: SCENE_H });
    expect(s.art.stamps[0]).toMatchObject({ x: 0, y: SCENE_H - h });
  });

  it('flips, brings to front and removes the selected stamp', () => {
    let s = run(start(), { type: 'add', id: 'lamp' }, { type: 'add', id: 'plant' });
    s = run(s, { type: 'select', index: 0 }, { type: 'flip' });
    expect(s.art.stamps[0]!.flip).toBe(true);
    s = run(s, { type: 'flip' });
    expect('flip' in s.art.stamps[0]!).toBe(false);
    s = run(s, { type: 'front' });
    expect(s.art.stamps.map((x) => x.id)).toEqual(['plant', 'lamp']);
    expect(s.selected).toBe(1);
    s = run(s, { type: 'remove' });
    expect(s.art.stamps.map((x) => x.id)).toEqual(['plant']);
    expect(s.selected).toBeNull();
  });

  it('undoes step by step, and only so far', () => {
    let s = run(
      start(),
      { type: 'wall', colour: '#FFE08A' },
      { type: 'add', id: 'tv' },
      { type: 'floorStyle', style: 'check' },
    );
    s = run(s, { type: 'undo' });
    expect(s.art.floorStyle).toBe('planks');
    expect(s.art.stamps).toHaveLength(1);
    s = run(s, { type: 'undo' }, { type: 'undo' }, { type: 'undo' });
    expect(s.art.wall).toBe('#C9B8FF');
    expect(s.past).toHaveLength(0);
    let many = start();
    for (let i = 0; i < MAX_UNDO + 10; i += 1) {
      many = editorReducer(many, { type: 'wall', colour: i % 2 ? '#111111' : '#222222' });
    }
    expect(many.past).toHaveLength(MAX_UNDO);
  });

  it('does not record a no-op', () => {
    const s = run(start(), { type: 'wall', colour: '#C9B8FF' });
    expect(s.past).toHaveLength(0);
    expect(s.dirty).toBe(false);
  });

  it('adjusts a photo without filling the undo history', () => {
    const picture = { w: 2, h: 1, palette: ['#000000', '#FFFFFF'], indices: [0, 1] };
    let s = run(start(), { type: 'picture', picture, record: true });
    s = run(s, { type: 'picture', picture: { ...picture, indices: [1, 0] }, record: false });
    expect(s.past).toHaveLength(1);
    expect(s.art.pixels).toBe('10');
    s = run(s, { type: 'undo' });
    expect(s.art.pixels).toBeNull();
  });
});
