import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { Product } from '@/db/schema';
import { localProductImage, productImageUri } from '@/features/receipts/images';
import { SpriteView } from '@/sprites';
import { colors } from '@/theme';

/** The pack photo when there is one (Open Food Facts or the user's own), otherwise its sprite. */
export function ProductThumb({ product, size }: { product: Product; size: number }) {
  const path = product.front_image_path;
  const local = localProductImage(path);
  // A photo taken on another device: fetch a short-lived link (keyed by path, so stale ones drop).
  const [remote, setRemote] = useState<{ path: string; uri: string | null } | null>(null);
  useEffect(() => {
    if (local || !path) return;
    let live = true;
    void productImageUri(path).then((u) => {
      if (live) setRemote({ path, uri: u });
    });
    return () => {
      live = false;
    };
  }, [path, local]);
  const uri = local ?? (remote && remote.path === path ? remote.uri : null);
  if (uri) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: 8,
          overflow: 'hidden',
          backgroundColor: colors.text.primary,
        }}
        aria-hidden>
        <Image source={{ uri }} style={{ width: size, height: size }} contentFit="contain" />
      </View>
    );
  }
  return <SpriteView product={product} size={size} />;
}
