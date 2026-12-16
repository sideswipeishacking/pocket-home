import { Image } from 'expo-image';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { roomTileFor } from './rooms';

type Props = {
  kind: string | null | undefined;
  size: number;
  /** Spoken name. Omit when a visible label next to the tile already says it. */
  label?: string;
  style?: StyleProp<ViewStyle>;
};

/** One isometric room tile from the atlas. Pixel art, so scaled without smoothing. */
export function RoomTile({ kind, size, label, style }: Props) {
  return (
    <View
      style={[{ width: size, height: size }, style]}
      accessible={!!label}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={!label}>
      <Image
        source={roomTileFor(kind)}
        style={{ width: size, height: size }}
        contentFit="contain"
        transition={0}
      />
    </View>
  );
}
