import { Canvas, Group, Picture } from '@shopify/react-native-skia';
import { memo, useMemo } from 'react';
import { View } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { pixelPicture } from '@/sprites/PixelCanvas';

import type { HouseCanvasProps } from './HouseCanvas.types';
import { layerMotion } from './motion';
import type { SceneLayer } from './scene';

/**
 * The dollhouse on Skia: the sky and the house are recorded once as pictures; each animated
 * layer is a small picture in a Group whose opacity and offset are derived from the scene clock
 * on the UI thread, so the house animates without React rendering a frame.
 */
function HouseCanvasImpl({ layout, sky, house, time }: HouseCanvasProps) {
  const { unit } = layout;
  const skyPicture = useMemo(() => pixelPicture(sky.rects, unit), [sky.rects, unit]);
  const housePicture = useMemo(() => pixelPicture(house.rects, unit), [house.rects, unit]);
  const size = { width: layout.width * unit, height: layout.height * unit };
  return (
    <View style={size} pointerEvents="none" aria-hidden>
      <Canvas style={size}>
        <Picture picture={skyPicture} />
        {sky.layers.map((layer) => (
          <MovingLayer key={layer.key} layer={layer} unit={unit} time={time} />
        ))}
        <Picture picture={housePicture} />
        {house.layers.map((layer) => (
          <MovingLayer key={layer.key} layer={layer} unit={unit} time={time} />
        ))}
      </Canvas>
    </View>
  );
}

function MovingLayer({
  layer,
  unit,
  time,
}: {
  layer: SceneLayer;
  unit: number;
  time: SharedValue<number>;
}) {
  const picture = useMemo(() => pixelPicture(layer.rects, unit), [layer.rects, unit]);
  const { motion, strength } = layer;
  const opacity = useDerivedValue(() => layerMotion(motion, time.get(), strength).o);
  const transform = useDerivedValue(() => {
    const m = layerMotion(motion, time.get(), strength);
    return [{ translateX: m.x * unit }, { translateY: m.y * unit }];
  });
  return (
    <Group opacity={opacity} transform={transform}>
      <Picture picture={picture} />
    </Group>
  );
}

export const HouseCanvas = memo(HouseCanvasImpl);
