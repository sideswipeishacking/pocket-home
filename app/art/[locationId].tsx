/**
 * Pixel art for a room or a cupboard: start from its ready-made scene, a blank wall or a photo,
 * add furniture stamps, drag them into place, pick wall and floor colours, then save. Saved art
 * shows in the dollhouse, on the room cards and on the room screen.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useReducer, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type HostInstance } from 'react-native';

import { AppText, Button, EmptyState, Screen, Segmented } from '@/components';
import { fx } from '@/components/fx';
import { haptic } from '@/components/fx/prefs';
import { useDbQuery } from '@/db/useDbQuery';
import { queryLocations } from '@/features/inventory/repo';
import {
  blankArt,
  floorStyles,
  wallStyles,
  type FloorStyle,
  type WallStyle,
} from '@/features/pixelart/art';
import { editorReducer, initialEditor } from '@/features/pixelart/editor';
import { ArtTooLargeError, queryArt, resetArt, saveArt } from '@/features/pixelart/repo';
import { defaultArtFor, sceneKind } from '@/features/pixelart/scenes';
import { stampById, type StampGroup } from '@/features/pixelart/stamps';
import { ArtStage } from '@/features/pixelart/ui/ArtStage';
import { Swatches, ToolButton } from '@/features/pixelart/ui/controls';
import { PhotoPanel } from '@/features/pixelart/ui/PhotoPanel';
import { StampTray } from '@/features/pixelart/ui/StampTray';
import { confirmAction } from '@/lib/confirm';
import { stackHeader } from '@/lib/stackHeader';
import { useLayout } from '@/lib/useLayout';
import type { RoomKind } from '@/sprites/rooms';
import { colors, radius, space } from '@/theme';

type Tab = 'furniture' | 'walls' | 'photo';

const WALL_COLOURS = [
  '#C9B8FF',
  '#FFE08A',
  '#FFC9D6',
  '#BDE7FF',
  '#B8F0DA',
  '#FFD3B0',
  '#EDE4D3',
  '#9FB4FF',
  '#F7F3EA',
  '#7FD3C6',
  '#5C6BA8',
  '#33406F',
];
const FLOOR_COLOURS = [
  '#B87A4B',
  '#8F5A38',
  '#D9A577',
  '#E4604F',
  '#7FB3D5',
  '#9AA1C2',
  '#6E9F5C',
  '#C45CDB',
  '#F5E6C8',
  '#4A4A5E',
];
const wallLabels: Record<WallStyle, string> = {
  plain: 'Plain',
  stripes: 'Stripes',
  dots: 'Dots',
  tiles: 'Tiles',
  brick: 'Brick',
};
const floorLabels: Record<FloorStyle, string> = {
  planks: 'Planks',
  tiles: 'Tiles',
  check: 'Check',
  carpet: 'Carpet',
};

const trayFor: Record<RoomKind, StampGroup> = {
  kitchen: 'kitchen',
  pantry: 'storage',
  fridge: 'kitchen',
  freezer: 'kitchen',
  bathroom: 'bath',
  toilet: 'bath',
  utility: 'utility',
  cleaning: 'utility',
  hallway: 'hall',
  living: 'living',
  bedroom: 'bedroom',
  storage: 'storage',
};

export default function ArtEditorScreen() {
  const { locationId } = useLocalSearchParams<{ locationId: string }>();
  const { width, isTabletLayout } = useLayout();
  const data = useDbQuery(
    () => {
      const all = queryLocations();
      const location = all.find((l) => l.id === locationId) ?? null;
      if (!location) return null;
      const room = all.find((l) => l.room === location.room && !l.cabinet && !l.shelf);
      return { location, roomId: room?.id ?? null, saved: queryArt(location.id) };
    },
    ['locations', 'location_art'],
    [locationId],
  );
  const [state, dispatch] = useReducer(editorReducer, null, () =>
    initialEditor(data ? (data.saved ?? defaultArtFor(data.location)) : blankArt()),
  );
  const loadedFor = useRef<string | null>(data ? data.location.id : null);
  // The location can arrive after the first render (deep link while the database opens).
  useEffect(() => {
    if (data && loadedFor.current !== data.location.id) {
      loadedFor.current = data.location.id;
      dispatch({ type: 'load', art: data.saved ?? defaultArtFor(data.location) });
    }
  }, [data]);

  const [tab, setTab] = useState<Tab>('furniture');
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saveRef = useRef<HostInstance>(null);

  if (!data) {
    return (
      <Screen edges={['left', 'right', 'bottom']}>
        <Stack.Screen options={{ ...stackHeader, title: 'Art' }} />
        <EmptyState
          illustration="no-results"
          title="Place not found"
          body="It may have been removed on another device."
        />
      </Screen>
    );
  }

  const { location, saved } = data;
  const name = location.cabinet ?? location.room;
  const { art, selected } = state;
  const current = selected === null ? null : (art.stamps[selected] ?? null);
  const currentDef = current ? stampById(current.id) : null;
  const kind = sceneKind(location);

  const rail = isTabletLayout ? 96 : 0;
  const content = width - rail - space.xl * 2;
  const stageWidth = isTabletLayout
    ? Math.min(720, Math.floor((content - space.xl) * 0.58))
    : Math.min(content, 560);

  const save = async () => {
    setError(null);
    setSaving(true);
    try {
      await saveArt(location.id, art);
      dispatch({ type: 'saved' });
      haptic('success');
      const at = await fx.centreOf(saveRef);
      if (at) fx.burst(at.x, at.y, colors.accent.mint);
      if (router.canGoBack()) router.back();
      else if (data.roomId) router.replace({ pathname: '/room/[id]', params: { id: data.roomId } });
      else router.replace('/home');
    } catch (e) {
      setError(
        e instanceof ArtTooLargeError ? e.message : 'The art could not be saved. Try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    const ok = await confirmAction({
      title: 'Use the ready-made scene?',
      message: `Your art for ${name} is removed and its ready-made scene comes back.`,
      confirmLabel: 'Use ready-made',
      destructive: true,
    });
    if (!ok) return;
    resetArt(location.id);
    dispatch({ type: 'load', art: defaultArtFor(location) });
  };

  const stage = (
    <View style={styles.stageColumn}>
      <View style={styles.frame}>
        <ArtStage
          art={art}
          width={stageWidth - 12}
          selected={selected}
          editing={!preview}
          onSelect={(index) => dispatch({ type: 'select', index })}
          onMove={(index, x, y) => dispatch({ type: 'move', index, x, y })}
        />
      </View>
      <View style={styles.toolbar}>
        <ToolButton
          icon="back"
          label="Undo"
          onPress={() => dispatch({ type: 'undo' })}
          disabled={state.past.length === 0}
          testID="art-undo"
        />
        <ToolButton
          icon="eye"
          label={preview ? 'Edit' : 'Preview'}
          active={preview}
          onPress={() => setPreview((p) => !p)}
          testID="art-preview"
        />
      </View>
      {current && currentDef && !preview ? (
        <View style={styles.selection} testID="art-selection">
          <AppText variant="bodyStrong" numberOfLines={1} style={styles.flex}>
            {currentDef.label}
          </AppText>
          <View style={styles.toolbar}>
            <ToolButton
              icon="back"
              label="Move left"
              showLabel={false}
              onPress={() => dispatch({ type: 'nudge', dx: -1, dy: 0 })}
            />
            <ToolButton
              icon="chevron"
              label="Move up"
              rotate={-90}
              showLabel={false}
              onPress={() => dispatch({ type: 'nudge', dx: 0, dy: -1 })}
            />
            <ToolButton
              icon="chevron"
              label="Move down"
              rotate={90}
              showLabel={false}
              onPress={() => dispatch({ type: 'nudge', dx: 0, dy: 1 })}
            />
            <ToolButton
              icon="chevron"
              label="Move right"
              showLabel={false}
              onPress={() => dispatch({ type: 'nudge', dx: 1, dy: 0 })}
            />
          </View>
          <View style={styles.toolbar}>
            <ToolButton icon="refresh" label="Flip" onPress={() => dispatch({ type: 'flip' })} />
            <ToolButton icon="star" label="To front" onPress={() => dispatch({ type: 'front' })} />
            <ToolButton
              icon="trash"
              label="Remove"
              onPress={() => dispatch({ type: 'remove' })}
              testID="art-remove"
            />
          </View>
        </View>
      ) : (
        <AppText variant="caption" tone="secondary">
          {preview
            ? 'This is how it looks in your house.'
            : 'Drag furniture to move it. Tap a piece to flip, move or remove it.'}
        </AppText>
      )}
    </View>
  );

  const panels = (
    <View style={styles.panels}>
      <Segmented
        label="Edit"
        options={[
          { value: 'furniture', label: 'Furniture' },
          { value: 'walls', label: 'Walls & floor' },
          { value: 'photo', label: 'Photo' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'furniture' ? (
        <StampTray
          initialGroup={kind ? trayFor[kind] : 'storage'}
          onAdd={(id) => {
            dispatch({ type: 'add', id });
            setPreview(false);
          }}
        />
      ) : tab === 'walls' ? (
        <View style={styles.section}>
          <AppText variant="heading">Wall</AppText>
          <Swatches
            label="Wall colour"
            colours={WALL_COLOURS}
            value={art.wall}
            onChange={(colour) => dispatch({ type: 'wall', colour })}
          />
          <Segmented
            label="Wall pattern"
            options={wallStyles.map((s) => ({ value: s, label: wallLabels[s] }))}
            value={art.wallStyle ?? 'plain'}
            onChange={(style) => dispatch({ type: 'wallStyle', style })}
            scrollable
          />
          <AppText variant="heading">Floor</AppText>
          <Swatches
            label="Floor colour"
            colours={FLOOR_COLOURS}
            value={art.floor}
            onChange={(colour) => dispatch({ type: 'floor', colour })}
          />
          <Segmented
            label="Floor pattern"
            options={floorStyles.map((s) => ({ value: s, label: floorLabels[s] }))}
            value={art.floorStyle ?? 'planks'}
            onChange={(style) => dispatch({ type: 'floorStyle', style })}
            scrollable
          />
          {art.pixels ? (
            <AppText variant="caption" tone="secondary">
              A photo covers the walls and floor. Remove it in Photo to see these.
            </AppText>
          ) : null}
          <AppText variant="heading">Start again</AppText>
          <View style={styles.row}>
            <Button
              label="Ready-made scene"
              icon="refresh"
              variant="secondary"
              onPress={() => dispatch({ type: 'replace', art: defaultArtFor(location) })}
              testID="art-start-default"
            />
            <Button
              label="Blank wall"
              icon="box"
              variant="secondary"
              onPress={() =>
                dispatch({
                  type: 'replace',
                  art: blankArt(art.wall, art.floor, art.wallStyle, art.floorStyle),
                })
              }
              testID="art-start-blank"
            />
          </View>
        </View>
      ) : (
        <PhotoPanel
          hasPicture={!!art.pixels}
          onPicture={(picture, record) => {
            dispatch({ type: 'picture', picture, record });
            setPreview(false);
          }}
        />
      )}
      {error ? <AppText tone="danger">{error}</AppText> : null}
      <View ref={saveRef} collapsable={false}>
        <Button
          label="Save art"
          icon="check"
          onPress={() => void save()}
          loading={saving}
          disabled={!state.dirty && !!saved}
          fullWidth
          testID="art-save"
        />
      </View>
      {saved ? (
        <Button
          label="Use the ready-made scene"
          variant="ghost"
          onPress={() => void reset()}
          testID="art-reset"
        />
      ) : null}
    </View>
  );

  return (
    <Screen edges={['left', 'right', 'bottom']} scroll={false} testID="art-editor">
      <Stack.Screen options={{ ...stackHeader, title: `${name} art` }} />
      {isTabletLayout ? (
        <View style={styles.columns}>
          {stage}
          <ScrollView style={styles.flex} contentContainerStyle={styles.scroll}>
            {panels}
          </ScrollView>
        </View>
      ) : (
        <>
          {stage}
          <ScrollView style={styles.flex} contentContainerStyle={styles.scroll}>
            {panels}
          </ScrollView>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  columns: { flex: 1, flexDirection: 'row', gap: space.xl },
  stageColumn: { gap: space.md, alignItems: 'flex-start' },
  frame: {
    padding: 4,
    borderRadius: radius.chip,
    borderWidth: 2,
    borderColor: colors.border.control,
    backgroundColor: colors.bg.sunken,
    alignSelf: 'center',
  },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  selection: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: colors.accent.cyan,
    backgroundColor: colors.bg.raised,
  },
  panels: { gap: space.lg },
  section: { gap: space.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  scroll: { paddingBottom: space.xxl },
});
