/**
 * The art editor's state: the picture being edited, an undo history and the selected stamp.
 * A plain reducer (no React) so every edit is tested directly.
 */
import {
  dropPosition,
  MAX_STAMPS,
  SCENE_H,
  SCENE_W,
  withPicture,
  type FloorStyle,
  type PixelArt,
  type PlacedStamp,
  type WallStyle,
} from './art';
import { spriteSize } from './sprite';
import { stampById } from './stamps';

export const MAX_UNDO = 50;

export type EditorState = {
  art: PixelArt;
  past: PixelArt[];
  selected: number | null;
  /** True once anything changed since loading or saving. */
  dirty: boolean;
};

export type EditorAction =
  | { type: 'load'; art: PixelArt }
  | { type: 'saved' }
  | { type: 'replace'; art: PixelArt }
  | { type: 'add'; id: string }
  | { type: 'select'; index: number | null }
  | { type: 'move'; index: number; x: number; y: number }
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'flip' }
  | { type: 'front' }
  | { type: 'remove' }
  | { type: 'clearStamps' }
  | { type: 'wall'; colour: string }
  | { type: 'floor'; colour: string }
  | { type: 'wallStyle'; style: WallStyle }
  | { type: 'floorStyle'; style: FloorStyle }
  /** A photo picture (or null to remove it). `record: false` replaces it without an undo step. */
  | {
      type: 'picture';
      picture: { w: number; h: number; palette: string[]; indices: ArrayLike<number> } | null;
      record: boolean;
    }
  | { type: 'undo' };

export function initialEditor(art: PixelArt): EditorState {
  return { art, past: [], selected: null, dirty: false };
}

/** Keep a stamp fully inside the scene. */
export function clampStamp(stamp: PlacedStamp): PlacedStamp {
  const def = stampById(stamp.id);
  const { w, h } = def ? spriteSize(def.sprite) : { w: 1, h: 1 };
  return {
    ...stamp,
    x: Math.min(Math.max(0, Math.round(stamp.x)), SCENE_W - w),
    y: Math.min(Math.max(0, Math.round(stamp.y)), SCENE_H - h),
  };
}

function record(state: EditorState, art: PixelArt, selected = state.selected): EditorState {
  return {
    art,
    past: [...state.past, state.art].slice(-MAX_UNDO),
    selected,
    dirty: true,
  };
}

function withStamps(art: PixelArt, stamps: PlacedStamp[]): PixelArt {
  return { ...art, stamps };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const { art, selected } = state;
  const current = selected === null ? null : (art.stamps[selected] ?? null);
  switch (action.type) {
    case 'load':
      return initialEditor(action.art);
    case 'saved':
      return { ...state, dirty: false };
    case 'replace':
      return record(state, action.art, null);
    case 'add': {
      if (art.stamps.length >= MAX_STAMPS || !stampById(action.id)) return state;
      // Drop where it belongs (floor, wall, ceiling); step aside if the spot is taken.
      const drop = dropPosition(action.id);
      let stamp = clampStamp({ id: action.id, ...drop });
      for (let i = 1; art.stamps.some((s) => s.x === stamp.x && s.y === stamp.y) && i < 8; i += 1) {
        stamp = clampStamp({ ...stamp, x: drop.x + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 6 });
      }
      return record(state, withStamps(art, [...art.stamps, stamp]), art.stamps.length);
    }
    case 'select': {
      const index =
        action.index !== null && action.index >= 0 && action.index < art.stamps.length
          ? action.index
          : null;
      return index === selected ? state : { ...state, selected: index };
    }
    case 'move': {
      const stamp = art.stamps[action.index];
      if (!stamp) return state;
      const moved = clampStamp({ ...stamp, x: action.x, y: action.y });
      const stamps = art.stamps.map((s, i) => (i === action.index ? moved : s));
      if (moved.x === stamp.x && moved.y === stamp.y) {
        // Nothing moved: no undo step, but a new object so a dragged view snaps back.
        return { ...state, art: withStamps(art, stamps), selected: action.index };
      }
      return record(state, withStamps(art, stamps), action.index);
    }
    case 'nudge': {
      if (!current || selected === null) return state;
      return editorReducer(state, {
        type: 'move',
        index: selected,
        x: current.x + action.dx,
        y: current.y + action.dy,
      });
    }
    case 'flip': {
      if (!current) return state;
      const stamps = art.stamps.map((s, i) => {
        if (i !== selected) return s;
        return s.flip ? { id: s.id, x: s.x, y: s.y } : { ...s, flip: true };
      });
      return record(state, withStamps(art, stamps));
    }
    case 'front': {
      if (!current || selected === art.stamps.length - 1) return state;
      const stamps = [...art.stamps.filter((_, i) => i !== selected), current];
      return record(state, withStamps(art, stamps), stamps.length - 1);
    }
    case 'remove': {
      if (!current) return state;
      return record(
        state,
        withStamps(
          art,
          art.stamps.filter((_, i) => i !== selected),
        ),
        null,
      );
    }
    case 'clearStamps':
      if (art.stamps.length === 0) return state;
      return record(state, withStamps(art, []), null);
    case 'wall':
      return art.wall === action.colour ? state : record(state, { ...art, wall: action.colour });
    case 'floor':
      return art.floor === action.colour ? state : record(state, { ...art, floor: action.colour });
    case 'wallStyle':
      return art.wallStyle === action.style
        ? state
        : record(state, { ...art, wallStyle: action.style });
    case 'floorStyle':
      return art.floorStyle === action.style
        ? state
        : record(state, { ...art, floorStyle: action.style });
    case 'picture': {
      const next = withPicture(art, action.picture);
      return action.record ? record(state, next) : { ...state, art: next, dirty: true };
    }
    case 'undo': {
      const previous = state.past[state.past.length - 1];
      if (!previous) return state;
      return {
        art: previous,
        past: state.past.slice(0, -1),
        selected: selected !== null && selected < previous.stamps.length ? selected : null,
        dirty: true,
      };
    }
    default:
      return state;
  }
}
