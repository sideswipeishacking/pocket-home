import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  IconButton,
  InlineMessage,
  Screen,
  Sheet,
  TextField,
} from '@/components';
import type { Location } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import {
  addLocation,
  deleteLocation,
  queryLocations,
  renameLocation,
} from '@/features/inventory/repo';
import { confirmAction } from '@/lib/confirm';
import { RoomTile, roomKindLabels, roomKinds } from '@/sprites';
import { colors, radius, space } from '@/theme';

export default function LocationsSettings() {
  const locations = useDbQuery(queryLocations, ['locations'], []);
  const [renaming, setRenaming] = useState<Location | null>(null);
  const [name, setName] = useState('');
  const [addingTo, setAddingTo] = useState<Location | 'room' | null>(null);
  const [newName, setNewName] = useState('');
  const [kind, setKind] = useState<string>('storage');
  const [message, setMessage] = useState<string | null>(null);

  const rooms = locations.filter((l) => !l.cabinet && !l.shelf);
  const label = (l: Location) => l.shelf ?? l.cabinet ?? l.room;

  const remove = async (l: Location) => {
    const ok = await confirmAction({
      title: `Remove ${label(l)}?`,
      message: l.cabinet
        ? 'Shelves inside it are removed too.'
        : 'Cupboards and shelves inside it are removed too.',
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!ok) return;
    setMessage(
      deleteLocation(l) === 'not_empty'
        ? `${label(l)} still has items. Move them first so nothing loses its place.`
        : null,
    );
  };

  return (
    <Screen narrow edges={['left', 'right', 'bottom']} testID="locations-settings">
      {message ? <InlineMessage tone="warning" message={message} assertive /> : null}
      {rooms.map((room) => (
        <Card key={room.id}>
          <View style={styles.row}>
            <RoomTile kind={room.kind} size={44} />
            <AppText variant="heading" style={styles.flex}>
              {room.room}
            </AppText>
            <IconButton
              icon="edit"
              accessibilityLabel={`Rename ${room.room}`}
              onPress={() => {
                setRenaming(room);
                setName(room.room);
              }}
            />
            <IconButton
              icon="trash"
              accessibilityLabel={`Remove ${room.room}`}
              onPress={() => void remove(room)}
            />
          </View>
          {locations
            .filter((l) => l.room === room.room && (l.cabinet || l.shelf))
            .map((l) => (
              <View
                key={l.id}
                style={[styles.row, { paddingLeft: l.shelf ? space.xxxl : space.lg }]}>
                <AppText style={styles.flex}>{label(l)}</AppText>
                {!l.shelf ? (
                  <IconButton
                    icon="plus"
                    accessibilityLabel={`Add a shelf in ${l.cabinet}`}
                    onPress={() => {
                      setAddingTo(l);
                      setNewName('');
                    }}
                  />
                ) : null}
                <IconButton
                  icon="edit"
                  accessibilityLabel={`Rename ${label(l)}`}
                  onPress={() => {
                    setRenaming(l);
                    setName(label(l));
                  }}
                />
                <IconButton
                  icon="trash"
                  accessibilityLabel={`Remove ${label(l)}`}
                  onPress={() => void remove(l)}
                />
              </View>
            ))}
          <Button
            label="Add cupboard or area"
            variant="ghost"
            icon="plus"
            fullWidth={false}
            onPress={() => {
              setAddingTo(room);
              setNewName('');
            }}
          />
        </Card>
      ))}
      <Button
        label="Add room"
        icon="plus"
        onPress={() => {
          setAddingTo('room');
          setNewName('');
        }}
        testID="add-room"
      />

      <Sheet visible={!!renaming} title="Rename" onClose={() => setRenaming(null)}>
        <TextField label="Name" value={name} onChangeText={setName} />
        <Button
          label="Save"
          icon="check"
          disabled={!name.trim()}
          onPress={() => {
            if (renaming) renameLocation(renaming, name);
            setRenaming(null);
          }}
        />
      </Sheet>

      <Sheet
        visible={!!addingTo}
        title={
          addingTo === 'room'
            ? 'New room'
            : addingTo?.cabinet
              ? `New shelf in ${addingTo.cabinet}`
              : `New cupboard in ${addingTo?.room ?? ''}`
        }
        onClose={() => setAddingTo(null)}>
        <TextField
          label="Name"
          value={newName}
          onChangeText={setNewName}
          placeholder={addingTo === 'room' ? 'Garage' : addingTo?.cabinet ? 'Shelf 1' : 'Cupboard'}
        />
        <AppText variant="bodyStrong">Picture</AppText>
        <View style={styles.kinds}>
          {roomKinds.map((k) => (
            <Pressable
              key={k}
              onPress={() => setKind(k)}
              accessibilityRole="radio"
              accessibilityState={{ checked: kind === k }}
              accessibilityLabel={roomKindLabels[k]}
              style={[styles.kind, kind === k ? styles.kindOn : null]}>
              <RoomTile kind={k} size={44} />
              <AppText variant="caption">{roomKindLabels[k]}</AppText>
            </Pressable>
          ))}
        </View>
        <Button
          label="Add"
          icon="plus"
          disabled={!newName.trim()}
          onPress={() => {
            if (addingTo === 'room') addLocation(newName, null, null, kind);
            else if (addingTo?.cabinet) addLocation(addingTo.room, addingTo.cabinet, newName, kind);
            else if (addingTo) addLocation(addingTo.room, newName, null, kind);
            setAddingTo(null);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  flex: { flex: 1 },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  kind: {
    width: 84,
    alignItems: 'center',
    padding: space.xs,
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  kindOn: { borderColor: colors.accent.mint, borderWidth: 2, backgroundColor: colors.bg.sunken },
});
