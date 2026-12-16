/** Choose a place (room › cabinet › shelf), or add one on the spot. */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Button, ListRow, Sheet, TextField } from '@/components';
import type { Location } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { addLocation, breadcrumb, queryLocations } from '@/features/inventory/repo';
import { RoomTile } from '@/sprites';
import { colors, space } from '@/theme';

type Props = {
  visible: boolean;
  title?: string;
  selectedId: string | null;
  onSelect: (location: Location) => void;
  onClose: () => void;
};

export function LocationPicker({
  visible,
  title = 'Where is it kept?',
  selectedId,
  onSelect,
  onClose,
}: Props) {
  const locations = useDbQuery(queryLocations, ['locations'], []);
  const [adding, setAdding] = useState(false);
  const [room, setRoom] = useState('');
  const [cabinet, setCabinet] = useState('');
  const [shelf, setShelf] = useState('');

  const rooms = locations.filter((l) => !l.cabinet && !l.shelf);
  const save = () => {
    if (!room.trim()) return;
    const known = rooms.find((r) => r.room.toLowerCase() === room.trim().toLowerCase());
    if (!known) addLocation(room, null, null, null);
    if (cabinet.trim()) {
      const hasCabinet = locations.some(
        (l) => l.room === (known?.room ?? room.trim()) && l.cabinet === cabinet.trim() && !l.shelf,
      );
      if (!hasCabinet) addLocation(known?.room ?? room, cabinet, null, known?.kind ?? null);
    }
    const id = addLocation(
      known?.room ?? room,
      cabinet || null,
      shelf || null,
      known?.kind ?? null,
    );
    const created = queryLocations().find((l) => l.id === id);
    setAdding(false);
    setRoom('');
    setCabinet('');
    setShelf('');
    if (created) onSelect(created);
  };

  return (
    <Sheet visible={visible} title={title} onClose={onClose} testID="location-picker">
      {rooms.map((r) => (
        <View key={r.id} style={styles.group}>
          {locations
            .filter((l) => l.room === r.room)
            .map((l) => {
              const depth = l.shelf ? 2 : l.cabinet ? 1 : 0;
              const selected = l.id === selectedId;
              return (
                <View key={l.id} style={{ paddingLeft: depth * space.xl }}>
                  <ListRow
                    title={breadcrumb(l).slice(depth).join(' › ')}
                    subtitle={depth > 0 ? breadcrumb(l).slice(0, depth).join(' › ') : null}
                    leading={depth === 0 ? <RoomTile kind={l.kind} size={36} /> : null}
                    trailing={selected ? <AppText tone="success">Selected</AppText> : null}
                    onPress={() => onSelect(l)}
                    chevron={false}
                    accessibilityLabel={`${breadcrumb(l).join(', ')}${selected ? ', selected' : ''}`}
                  />
                </View>
              );
            })}
        </View>
      ))}
      {adding ? (
        <View style={styles.add}>
          <TextField
            label="Room"
            value={room}
            onChangeText={setRoom}
            placeholder="Kitchen"
            autoCapitalize="sentences"
          />
          <TextField
            label="Cabinet or area"
            optional
            value={cabinet}
            onChangeText={setCabinet}
            placeholder="Pantry"
          />
          <TextField
            label="Shelf"
            optional
            value={shelf}
            onChangeText={setShelf}
            placeholder="Shelf 2"
          />
          <Button label="Add place" icon="plus" onPress={save} disabled={!room.trim()} />
        </View>
      ) : (
        <Button
          label="Add a new place"
          variant="secondary"
          icon="plus"
          onPress={() => setAdding(true)}
        />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  group: { borderBottomWidth: 1, borderBottomColor: colors.border.subtle, paddingBottom: space.xs },
  add: { gap: space.md },
});
