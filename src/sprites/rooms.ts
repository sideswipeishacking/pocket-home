import type { ImageSourcePropType } from 'react-native';

/** Room tiles cut from assets/sprites/room-tile-atlas.png by scripts/derive_assets.py. */
export const roomTiles = {
  kitchen: require('../../assets/rooms/kitchen.png'),
  pantry: require('../../assets/rooms/pantry.png'),
  fridge: require('../../assets/rooms/fridge.png'),
  freezer: require('../../assets/rooms/freezer.png'),
  bathroom: require('../../assets/rooms/bathroom.png'),
  toilet: require('../../assets/rooms/toilet.png'),
  utility: require('../../assets/rooms/utility.png'),
  cleaning: require('../../assets/rooms/cleaning.png'),
  hallway: require('../../assets/rooms/hallway.png'),
  living: require('../../assets/rooms/living.png'),
  bedroom: require('../../assets/rooms/bedroom.png'),
  storage: require('../../assets/rooms/storage.png'),
} satisfies Record<string, ImageSourcePropType>;

export type RoomKind = keyof typeof roomTiles;

export const roomKinds = Object.keys(roomTiles) as RoomKind[];

export const roomKindLabels: Record<RoomKind, string> = {
  kitchen: 'Kitchen',
  pantry: 'Pantry',
  fridge: 'Fridge',
  freezer: 'Freezer',
  bathroom: 'Bathroom',
  toilet: 'Toilet',
  utility: 'Utility',
  cleaning: 'Cleaning cupboard',
  hallway: 'Hallway',
  living: 'Living room',
  bedroom: 'Bedroom',
  storage: 'Storage',
};

export function roomTileFor(kind: string | null | undefined): number {
  return kind && kind in roomTiles ? roomTiles[kind as RoomKind] : roomTiles.storage;
}
