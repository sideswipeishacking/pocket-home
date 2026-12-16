/**
 * The "home world": a pixel cutaway house whose rooms are the user's own top-level places,
 * drawn with the isometric room tiles. Floors fill bottom-up, three rooms per floor.
 */
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { AppText } from '@/components';
import type { RoomSummary } from '@/features/inventory/repo';
import { RoomTile } from '@/sprites';
import { colors, space } from '@/theme';

/** Pixel art: no anti-aliasing where the renderer supports it (web). Native draws whole-point rects. */
const crisp = { shapeRendering: 'crispEdges' } as Record<string, string>;

type Props = {
  rooms: RoomSummary[];
  width: number;
  onOpen: (roomId: string) => void;
};

const WALL = '#3B2A4A';
const WALL_EDGE = '#24183A';
const ROOF = '#B5523B';
const ROOF_DARK = '#7E3426';
const FLOOR = '#6B4A3A';

/** Stepped pixel roof drawn on a 4px grid. */
function Roof({ width, height }: { width: number; height: number }) {
  const step = 4;
  const rows = Math.floor(height / step);
  const rects = [];
  for (let r = 0; r < rows; r += 1) {
    const inset = Math.round(((rows - r) / rows) * (width / 2 - step * 2));
    rects.push(
      <Rect
        key={`r${r}`}
        x={inset}
        y={r * step}
        width={width - inset * 2}
        height={step}
        fill={r % 3 === 0 ? ROOF_DARK : ROOF}
      />,
    );
  }
  // Chimney
  rects.push(
    <Rect
      key="ch"
      x={width * 0.72}
      y={height * 0.15}
      width={step * 5}
      height={height * 0.6}
      fill={ROOF_DARK}
    />,
  );
  rects.push(
    <Rect
      key="ch2"
      x={width * 0.72 - step}
      y={height * 0.15 - step}
      width={step * 7}
      height={step * 2}
      fill={WALL_EDGE}
    />,
  );
  return (
    <Svg width={width} height={height} {...crisp}>
      {rects}
    </Svg>
  );
}

export function HouseView({ rooms, width, onOpen }: Props) {
  const perFloor = width >= 560 ? 4 : 3;
  const floors: RoomSummary[][] = [];
  for (let i = 0; i < rooms.length; i += perFloor) floors.push(rooms.slice(i, i + perFloor));
  floors.reverse(); // first rooms on the ground floor
  const inner = width - space.lg * 2;
  const cell = Math.floor((inner - (perFloor - 1) * space.xs) / perFloor);
  const tile = Math.min(cell - space.sm, 120);
  const roofHeight = Math.round(width * 0.22);

  return (
    <View style={{ width }} accessibilityRole="none">
      <Roof width={width} height={roofHeight} />
      <View style={styles.body}>
        {floors.map((floor, f) => (
          <View key={f} style={styles.floor}>
            {floor.map((r) => {
              const short = r.lowCount + r.outCount;
              return (
                <Pressable
                  key={r.room.id}
                  onPress={() => onOpen(r.room.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${r.room.room}: ${r.itemCount} items${short ? `, ${short} low or out` : ''}`}
                  style={({ pressed }) => [
                    styles.room,
                    { width: cell },
                    pressed ? styles.pressed : null,
                  ]}
                  testID={`house-room-${r.room.room}`}>
                  <RoomTile kind={r.room.kind} size={tile} />
                  <AppText variant="caption" numberOfLines={1} style={styles.name}>
                    {r.room.room}
                  </AppText>
                  {short > 0 ? (
                    <View style={styles.alert} importantForAccessibility="no">
                      <AppText variant="caption" tone="onAccent" style={styles.alertText}>
                        !{short}
                      </AppText>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ))}
        <View style={styles.ground} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    backgroundColor: WALL,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderColor: WALL_EDGE,
    paddingHorizontal: space.lg - 4,
    paddingTop: space.sm,
    gap: space.xs,
  },
  floor: {
    flexDirection: 'row',
    gap: space.xs,
    borderBottomWidth: 6,
    borderBottomColor: FLOOR,
    paddingBottom: space.xs,
  },
  room: {
    alignItems: 'center',
    backgroundColor: colors.bg.sunken,
    borderRadius: 4,
    paddingVertical: space.xs,
  },
  pressed: { backgroundColor: colors.bg.raised },
  name: { color: colors.text.primary, paddingHorizontal: 2 },
  alert: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: colors.accent.peach,
    borderRadius: 4,
    paddingHorizontal: 4,
  },
  alertText: { fontWeight: '700' },
  ground: { height: 8, marginHorizontal: -(space.lg - 4), backgroundColor: '#2F6B4F' },
});
