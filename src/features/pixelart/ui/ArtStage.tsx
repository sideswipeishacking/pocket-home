/**
 * The editor's canvas: the picture at the largest crisp size that fits, with every stamp a
 * touch target. Drag a stamp to move it (it snaps to whole pixels as it goes), tap one to select
 * it, tap the background to let go. The selected stamp is lifted out of the picture and drawn on
 * its own layer so it can follow the finger on the UI thread.
 */
import { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptic } from '@/components/fx/prefs';
import { PixelCanvas } from '@/sprites/PixelCanvas';
import { colors } from '@/theme';

import { drawArt, SCENE_H, SCENE_W, type PixelArt, type PlacedStamp } from '../art';
import { spriteRects, spriteSize } from '../sprite';
import { stampById } from '../stamps';
import { artUnit } from './ArtView';

type Props = {
  art: PixelArt;
  width: number;
  selected: number | null;
  /** False in preview: no handles, nothing selected. */
  editing: boolean;
  onSelect: (index: number | null) => void;
  onMove: (index: number, x: number, y: number) => void;
};

export function ArtStage({ art, width, selected, editing, onSelect, onMove }: Props) {
  const unit = artUnit(width);
  const lifted = editing ? selected : null;
  const rects = useMemo(() => {
    const rest =
      lifted === null ? art : { ...art, stamps: art.stamps.filter((_, i) => i !== lifted) };
    return drawArt(rest).base;
  }, [art, lifted]);
  return (
    <View style={[styles.stage, { width: SCENE_W * unit, height: SCENE_H * unit }]}>
      <PixelCanvas rects={rects} width={SCENE_W} height={SCENE_H} unit={unit} />
      {editing ? (
        <>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => onSelect(null)}
            accessible={false}
            importantForAccessibility="no"
          />
          {art.stamps.map((stamp, i) => (
            <StampHandle
              key={`${i}:${stamp.id}`}
              stamp={stamp}
              index={i}
              unit={unit}
              selected={i === selected}
              onSelect={onSelect}
              onMove={onMove}
            />
          ))}
        </>
      ) : null}
    </View>
  );
}

function StampHandle({
  stamp,
  index,
  unit,
  selected,
  onSelect,
  onMove,
}: {
  stamp: PlacedStamp;
  index: number;
  unit: number;
  selected: boolean;
  onSelect: (index: number | null) => void;
  onMove: (index: number, x: number, y: number) => void;
}) {
  const def = stampById(stamp.id);
  const { w, h } = def ? spriteSize(def.sprite) : { w: 1, h: 1 };
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  // A new stamp object means the move landed (or was refused): drop the drag offset.
  useEffect(() => {
    tx.set(0);
    ty.set(0);
  }, [stamp, tx, ty]);

  const minX = -stamp.x * unit;
  const maxX = (SCENE_W - w - stamp.x) * unit;
  const minY = -stamp.y * unit;
  const maxY = (SCENE_H - h - stamp.y) * unit;
  const select = () => {
    if (selected) return;
    haptic('selection');
    onSelect(index);
  };
  const drop = (dx: number, dy: number) => {
    if (dx !== 0 || dy !== 0) haptic('light');
    onMove(index, stamp.x + dx, stamp.y + dy);
  };

  const track = (x: number, y: number) => {
    'worklet';
    tx.set(Math.min(maxX, Math.max(minX, x)));
    ty.set(Math.min(maxY, Math.max(minY, y)));
  };
  const pan = usePanGesture({
    minDistance: 3,
    hitSlop: 6,
    onActivate: (e) => {
      'worklet';
      track(e.translationX, e.translationY);
      scheduleOnRN(select);
    },
    onUpdate: (e) => {
      'worklet';
      track(e.translationX, e.translationY);
    },
    onDeactivate: (e) => {
      'worklet';
      // The end event carries the final translation (a quick flick may have sent no update).
      track(e.translationX, e.translationY);
      scheduleOnRN(drop, Math.round(tx.get() / unit), Math.round(ty.get() / unit));
    },
  });
  const tap = useTapGesture({
    hitSlop: 6,
    onActivate: () => {
      'worklet';
      scheduleOnRN(select);
    },
  });
  const gesture = useExclusiveGestures(pan, tap);
  const follow = useAnimatedStyle(() => ({
    transform: [
      { translateX: Math.round(tx.get() / unit) * unit },
      { translateY: Math.round(ty.get() / unit) * unit },
    ],
  }));
  const rects = useMemo(
    () => (def ? spriteRects(def.sprite, 'base', !!stamp.flip) : []),
    [def, stamp.flip],
  );
  if (!def) return null;

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${def.label}${selected ? ', selected' : ''}`}
        accessibilityHint={selected ? 'Move it with the arrow buttons below' : 'Selects it'}
        onAccessibilityTap={() => onSelect(index)}
        testID={`art-stamp-${index}`}
        style={[
          styles.handle,
          { left: stamp.x * unit, top: stamp.y * unit, width: w * unit, height: h * unit },
          selected ? styles.lifted : null,
          follow,
        ]}>
        {selected ? (
          <>
            <PixelCanvas rects={rects} width={w} height={h} unit={unit} />
            <View style={styles.outline} pointerEvents="none" />
          </>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  stage: { overflow: 'hidden' },
  handle: { position: 'absolute' },
  lifted: { zIndex: 2 },
  outline: {
    position: 'absolute',
    left: -3,
    top: -3,
    right: -3,
    bottom: -3,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.accent.cyan,
    borderRadius: 2,
  },
});
