/**
 * "Where is it?" reveal: house → room → cupboard → shelf → item glow. Each step appears in turn;
 * Skip (or reduced motion) shows the final state at once. The same information is always in the
 * text breadcrumb and the list below, so nothing depends on the animation.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Rect } from 'react-native-svg';

import { AppText, Button, PixelIcon } from '@/components';
import type { ItemRow } from '@/features/inventory/repo';
import { RoomTile } from '@/sprites';
import { colors, radius, space } from '@/theme';

import { Shelf } from './Shelf';

/** Pixel art: no anti-aliasing where the renderer supports it (web). Native draws whole-point rects. */
const crisp = { shapeRendering: 'crispEdges' } as Record<string, string>;

function MiniHouse({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" {...crisp}>
      <Rect x={3} y={3} width={10} height={1} fill="#7E3426" />
      <Rect x={2} y={4} width={12} height={1} fill="#B5523B" />
      <Rect x={1} y={5} width={14} height={2} fill="#B5523B" />
      <Rect x={2} y={7} width={12} height={8} fill="#3B2A4A" />
      <Rect x={4} y={9} width={3} height={2} fill="#FFD27A" />
      <Rect x={9} y={9} width={3} height={2} fill="#FFD27A" />
      <Rect x={7} y={12} width={2} height={3} fill="#6B4A3A" />
      <Rect x={0} y={15} width={16} height={1} fill="#2F6B4F" />
    </Svg>
  );
}

type Props = {
  target: ItemRow;
  shelfItems: ItemRow[];
  reduceMotion: boolean;
  width: number;
};

const STEP_MS = 520;

export function Reveal({ target, shelfItems, reduceMotion, width }: Props) {
  const [skipped, setSkipped] = useState(reduceMotion);
  const [finished, setFinished] = useState(false);
  const [run, setRun] = useState(0);
  // The card's real inner width (the screen width minus every padding around it).
  const [measured, setMeasured] = useState(0);
  const loc = target.location;
  const steps = [
    { key: 'house', label: 'Home', visual: <MiniHouse size={64} /> },
    {
      key: 'room',
      label: loc?.room ?? 'No place',
      visual: <RoomTile kind={loc?.kind} size={64} />,
    },
    ...(loc?.cabinet
      ? [{ key: 'cabinet', label: loc.cabinet, visual: <RoomTile kind={loc.kind} size={64} /> }]
      : []),
  ];
  const animate = !skipped && !reduceMotion;
  const enter = (i: number) => (animate ? ZoomIn.delay(i * STEP_MS).duration(320) : undefined);

  const glow = useSharedValue(1);
  useEffect(() => {
    glow.value = 1;
    if (animate) glow.value = withRepeat(withTiming(0.35, { duration: 700 }), 6, true);
  }, [animate, glow, run]);
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));

  // Once the shelf is in, the sequence is over: offer Replay instead of Skip.
  useEffect(() => {
    if (!animate) return;
    const timer = setTimeout(() => setFinished(true), steps.length * STEP_MS + 300);
    return () => clearTimeout(timer);
  }, [animate, run, steps.length]);

  return (
    <View
      style={styles.wrap}
      key={`${target.item.id}-${run}-${skipped}`}
      onLayout={(e) => setMeasured(Math.floor(e.nativeEvent.layout.width))}>
      <View
        style={styles.path}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        {steps.map((s, i) => (
          <View key={s.key} style={styles.stepRow}>
            {i > 0 ? (
              <Animated.View entering={enter(i)}>
                <PixelIcon name="chevron" size={16} color={colors.text.secondary} />
              </Animated.View>
            ) : null}
            <Animated.View entering={enter(i)} style={styles.step}>
              {s.visual}
              <AppText variant="caption" numberOfLines={1}>
                {s.label}
              </AppText>
            </Animated.View>
          </View>
        ))}
      </View>
      <Animated.View
        entering={animate ? FadeIn.delay(steps.length * STEP_MS).duration(300) : undefined}>
        <Shelf
          title={
            [loc?.cabinet, loc?.shelf].filter(Boolean).join(' › ') || (loc?.room ?? 'No place')
          }
          items={shelfItems}
          width={measured > 0 ? Math.min(measured, width) : width}
          onOpen={() => undefined}
          highlightId={target.item.id}
        />
        <Animated.View style={[styles.glowBar, glowStyle]} />
      </Animated.View>
      <View style={styles.buttons}>
        {animate && !finished ? (
          <Button
            label="Skip"
            variant="ghost"
            fullWidth={false}
            onPress={() => setSkipped(true)}
            testID="reveal-skip"
          />
        ) : !reduceMotion ? (
          <Button
            label="Replay"
            variant="ghost"
            icon="refresh"
            fullWidth={false}
            onPress={() => {
              setSkipped(false);
              setFinished(false);
              setRun((r) => r + 1);
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  path: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  step: {
    alignItems: 'center',
    gap: space.xs,
    padding: space.sm,
    borderRadius: radius.card,
    backgroundColor: colors.bg.raised,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    maxWidth: 110,
  },
  glowBar: { height: 4, marginTop: space.xs, backgroundColor: colors.accent.mint, borderRadius: 2 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end' },
});
