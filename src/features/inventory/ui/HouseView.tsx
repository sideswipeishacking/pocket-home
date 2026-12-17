/**
 * The "home world": a living pixel dollhouse. Each of the user's rooms is a cutaway showing its
 * own art (custom or ready-made), under a sky that follows the clock: sunrise, day, sunset and a
 * starry night when the lights come on. Rooms that need attention wear a hopping badge; tapping a
 * room zooms into it and opens it. Decorations unlock with the household's level.
 *
 * Drawing lives in src/features/house (pure scene builder, Skia on native, SVG on web); this
 * component wires data, the clock, the tap targets and the zoom.
 */
import { useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useMemo, useRef } from 'react';
import { PixelRatio, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AppText } from '@/components';
import { EASE_OUT } from '@/components/fx/motion';
import { haptic } from '@/components/fx/prefs';
import { useDbQuery } from '@/db/useDbQuery';
import { xpFromHistory } from '@/features/chores/repo';
import { useSceneClock } from '@/features/house/clock';
import { HouseCanvas } from '@/features/house/HouseCanvas';
import { houseLayout, ROOM_H, ROOM_W } from '@/features/house/layout';
import { badgeHop } from '@/features/house/motion';
import { buildHouse, buildSky, lightFor } from '@/features/house/scene';
import { skyAt } from '@/features/house/sky';
import { readSettings } from '@/features/household/context';
import type { RoomSummary } from '@/features/inventory/repo';
import { artFor, useArtMap } from '@/features/pixelart/repo';
import { XP_TABLES } from '@/features/rewards/history';
import { nextUnlock, unlockedDecorations } from '@/features/rewards/levels';
import { useReduceMotion } from '@/lib/motion';
import { useNow } from '@/lib/useNow';
import { currentUserId } from '@/lib/user';
import { colors, radius, space } from '@/theme';

type Props = {
  rooms: RoomSummary[];
  width: number;
  onOpen: (roomId: string) => void;
  /** Edge to edge (phones): no card corners or border. */
  bleed?: boolean;
};

const ZOOM_MS = 280;

export function roomLabel(r: RoomSummary): string {
  const short = r.lowCount + r.outCount;
  return `${r.room.room}: ${r.itemCount} ${r.itemCount === 1 ? 'item' : 'items'}${short ? `, ${short} low or out` : ''}`;
}

export function HouseView({ rooms, width, onOpen, bleed = false }: Props) {
  const reduceMotion = useReduceMotion();
  const focused = useIsFocused();
  const now = useNow(60_000);
  const artMap = useArtMap();
  const progress = useDbQuery(
    () => {
      const enabled = readSettings(currentUserId()).xp_enabled;
      return { level: xpFromHistory().level, enabled };
    },
    [...XP_TABLES, 'household_settings'],
    [],
  );
  const level = progress.level;

  const ratio = PixelRatio.get();
  const layout = useMemo(
    () => houseLayout(rooms.length, width, ratio),
    [rooms.length, width, ratio],
  );
  const sky = useMemo(() => skyAt(now), [now]);
  const light = lightFor(sky);
  const lightKey = `${light.dark}:${light.lights}`;
  const decorations = useMemo(() => unlockedDecorations(level), [level]);
  const arts = useMemo(() => rooms.map((r) => artFor(r.room, artMap)), [rooms, artMap]);
  const house = useMemo(
    () => buildHouse(layout, arts, light, decorations),
    // light is rebuilt every minute; the house only when its quantised value changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout, arts, lightKey, decorations],
  );
  const skyScene = useMemo(() => buildSky(layout, sky, decorations), [layout, sky, decorations]);

  const time = useSceneClock(focused && !reduceMotion);
  const { unit } = layout;
  const sceneW = layout.width * unit;
  const sceneH = layout.height * unit;

  // Tap: zoom toward the room, then open it. Reset when the screen comes back.
  const zoom = useSharedValue(0);
  const target = useSharedValue({ x: 0, y: 0, scale: 1 });
  const busy = useRef(false);
  useFocusEffect(
    useCallback(() => {
      busy.current = false;
      zoom.set(0);
    }, [zoom]),
  );
  const open = useCallback(
    (roomId: string) => {
      onOpen(roomId);
    },
    [onOpen],
  );
  const press = (slotX: number, slotY: number, roomId: string) => {
    if (busy.current) return;
    haptic('selection');
    if (reduceMotion) {
      open(roomId);
      return;
    }
    busy.current = true;
    const roomW = ROOM_W * unit;
    const roomH = ROOM_H * unit;
    target.set({
      x: slotX * unit + roomW / 2 - sceneW / 2,
      y: slotY * unit + roomH / 2 - sceneH / 2,
      scale: Math.min(2.4, (sceneW * 0.92) / roomW),
    });
    zoom.set(
      withTiming(1, { duration: ZOOM_MS, easing: EASE_OUT }, (finished) => {
        if (finished) scheduleOnRN(open, roomId);
      }),
    );
  };
  const zoomStyle = useAnimatedStyle(() => {
    const p = zoom.get();
    const t = target.get();
    const s = 1 + (t.scale - 1) * p;
    return {
      transform: [{ translateX: -t.x * s * p }, { translateY: -t.y * s * p }, { scale: s }],
    };
  });

  const next = nextUnlock(level);

  return (
    <View style={[styles.frame, { width }, bleed ? styles.bleed : styles.card]}>
      <View style={[styles.window, { width, height: sceneH }]}>
        <Animated.View style={[{ width: sceneW, height: sceneH }, zoomStyle]}>
          <HouseCanvas layout={layout} sky={skyScene} house={house} time={time} />
          {layout.slots.map((slot, i) => {
            const r = slot.room === null ? null : rooms[slot.room];
            if (!r) return null;
            return (
              <RoomHotspot
                key={r.room.id}
                summary={r}
                left={slot.x * unit}
                top={slot.y * unit}
                width={ROOM_W * unit}
                height={ROOM_H * unit}
                phase={0.5 + ((i * 0.53) % 1.8)}
                time={time}
                onPress={() => press(slot.x, slot.y, r.room.id)}
              />
            );
          })}
        </Animated.View>
      </View>
      {progress.enabled ? (
        <View style={styles.footer}>
          <View style={styles.level}>
            <AppText variant="caption" tone="onAccent" style={styles.levelText}>
              LV {level}
            </AppText>
          </View>
          <AppText variant="caption" tone="secondary" style={styles.flex} numberOfLines={2}>
            {next
              ? `Next for your house: ${next.label} at level ${next.level}`
              : 'Every decoration unlocked. What a house!'}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

function RoomHotspot({
  summary,
  left,
  top,
  width,
  height,
  phase,
  time,
  onPress,
}: {
  summary: RoomSummary;
  left: number;
  top: number;
  width: number;
  height: number;
  phase: number;
  time: SharedValue<number>;
  onPress: () => void;
}) {
  const short = summary.lowCount + summary.outCount;
  // Small rooms (a big household on a narrow column) get a smaller plaque and badge so the name
  // still fits beside the badge.
  const compact = width < 100;
  const hop = useAnimatedStyle(() => ({
    transform: [{ translateY: badgeHop(time.get(), phase) }],
  }));
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={roomLabel(summary)}
      accessibilityHint="Opens the room"
      testID={`house-room-${summary.room.room}`}
      style={({ pressed }) => [
        styles.room,
        { left, top, width, height },
        pressed ? styles.roomPressed : null,
      ]}>
      <View
        style={[
          styles.plaque,
          compact ? styles.plaqueCompact : null,
          { maxWidth: width - (short ? (compact ? 24 : 30) : 8) },
        ]}>
        <AppText
          variant="caption"
          style={[styles.plaqueText, compact ? styles.textCompact : null]}
          numberOfLines={1}>
          {summary.room.room}
        </AppText>
      </View>
      {short > 0 ? (
        <Animated.View
          style={[
            styles.badge,
            compact ? styles.badgeCompact : null,
            { backgroundColor: summary.outCount ? colors.accent.danger : colors.accent.peach },
            hop,
          ]}>
          <AppText
            variant="caption"
            tone="onAccent"
            style={[styles.badgeText, compact ? styles.textCompact : null]}>
            {short > 99 ? '99+' : short}
          </AppText>
        </Animated.View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden', backgroundColor: colors.bg.sunken },
  card: { borderRadius: radius.sheet, borderWidth: 2, borderColor: colors.border.subtle },
  bleed: {},
  window: { overflow: 'hidden', alignItems: 'center' },
  room: { position: 'absolute', borderWidth: 2, borderColor: 'transparent' },
  roomPressed: { borderColor: colors.accent.mint },
  plaque: {
    position: 'absolute',
    left: 3,
    top: 3,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: 'rgba(14, 20, 48, 0.78)',
  },
  plaqueCompact: { left: 2, top: 2, paddingHorizontal: 3 },
  plaqueText: { color: colors.text.primary, fontWeight: '700', fontSize: 11, lineHeight: 14 },
  textCompact: { fontSize: 9, lineHeight: 12 },
  badge: {
    position: 'absolute',
    right: 3,
    top: 2,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeCompact: { right: 2, minWidth: 18, height: 18, paddingHorizontal: 3, borderRadius: 9 },
  badgeText: { fontWeight: '800', fontSize: 11, lineHeight: 14 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    backgroundColor: colors.bg.raised,
  },
  level: {
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.chip,
    backgroundColor: colors.accent.lilac,
  },
  levelText: { fontWeight: '800' },
  flex: { flex: 1 },
});
